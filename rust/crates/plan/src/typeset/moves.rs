//! 邻域（typeset.js 的 bayNeighbor、gapNeighbor、unitOfBlock、verticalPartner、localMove、typesetNeighbor）。
//! 每一步抽几次随机数、按什么先后抽，跟分支和数据有关，照抄 JS（docs/rust-port.md「要照抄 JS 的地方」第 1 条）：
//! 短路的条件（`hot?.length && rand() < 0.5`）不满足时不抽，下标都是 `Math.floor(rand() * 个数)`
use model::state::SearchState;

use super::breaks::break_window;
use super::{block_of, js_sort_strings, Bay, TsCtx, TsDraft, TsState, TsView};

/// typesetNeighbor 这一步走了哪个动作。JS 不分（moveStats 里排版内核的动作都记成 'typeset'），这里只给统计、测试看
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub enum TsMove {
    /// 站位：加一个（行被别的站位挨着时没加上：BayAddBlocked）
    BayAdd,
    BayAddBlocked,
    /// 站位：去一个
    BayRemove,
    /// 站位：上下挪 1~2 行（挨着别的站位或出界时没挪：BayShiftBlocked）
    BayShift,
    BayShiftBlocked,
    /// 站位：换到另一端
    BayFlip,
    /// 供电缝：从惩罚记下的组里挑（GapHot）、从所有开得了缝的组里挑（GapPool）；开（On）或关（Off）
    GapHotOn,
    GapHotOff,
    GapPoolOn,
    GapPoolOff,
    /// 供电缝：没有开得了缝的组，什么也没改
    GapNone,
    /// 局部重排：对调两个、挪一个、反转一段
    LocalSwap,
    LocalMove,
    LocalReverse,
    /// 竖着换（和上下相邻那行里横向重叠的一块对调所在的单元）
    SwapVertical,
    /// 换两组（挑的第一个是惩罚记下的块所在的单元：SwapHot）
    Swap,
    SwapHot,
    /// 把一组挪到别处（挪的是惩罚记下的：MoveHot）
    Move,
    MoveHot,
    /// 反转一段
    Reverse,
    /// 相邻两组对调
    Adjacent,
    /// 行宽加减 1~6 列
    Width,
}

/// localMove 做不成的原因（JS 都是返回 null，接着走全局的动作）
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub enum LocalFail {
    /// 没有 cuts（keep() 过的）或不到 2 行
    Rows,
    /// 窗口里整个落在里面的单元不到 2 个
    Units,
    /// 反转一段抽到同一个位置
    Same,
    /// 窗口里排不下（行数不变排不成）
    Window,
}

/// unitOfBlock(bid)：块号 → 所在的分身单元号（块号是 单元号 或 单元号~t段号；去掉结尾的 `~t` 加数字，JS 的 /~t\d+$/）
pub fn unit_of_block(bid: &str) -> &str {
    let b = bid.as_bytes();
    let mut i = b.len();
    while i > 0 && b[i - 1].is_ascii_digit() {
        i -= 1;
    }
    if i < b.len() && i >= 2 && &b[i - 2..i] == b"~t" {
        &bid[..i - 2]
    } else {
        bid
    }
}

/// verticalPartner(graph, st, bid, rand)：竖着换的对象，块 bid 上面或下面那行里横向和它重叠的一块（按排版的横向位置算：
/// 行从左往右排、带空列）；那一侧没有行就看另一侧。先抽一次定上下（< 0.5 是上），有重叠的块再抽一次挑哪块。
/// 找不到 bid 返回 None、不抽。JS 读 st 的 rows、blocks、pads（这里是 plan）；polishCandidates 传的 rand 是常数 0.1、0.9
pub fn vertical_partner<'s>(
    graph: &model::graph::Graph,
    plan: &'s SearchState,
    bid: &str,
    rand: &mut impl FnMut() -> f64,
) -> Option<&'s str> {
    // 每行每块的横向范围 [x0, x1]
    let n_rows = plan.rows.len();
    let spans_of = |r: usize, row: &'s [String]| -> Vec<(&'s str, f64, f64)> {
        let t = graph.row_from_line(r, n_rows);
        let mut x = 0.0;
        row.iter()
            .map(|b| {
                let bl = block_of(plan, b);
                let gi = *graph
                    .by_id
                    .get(&bl.gid)
                    .unwrap_or_else(|| panic!("verticalPartner：没有组 {}", bl.gid));
                let g = graph.group(graph.row_geo(gi, t));
                x += plan.pads.get(b).copied().map_or(0.0, or_zero);
                let x0 = x;
                let x1 = x + bl.n * g.pitch + g.trailing - 1.0;
                x = x1 + 1.0;
                (b.as_str(), x0, x1)
            })
            .collect()
    };
    // at：bid 那块（有重名时 JS 取最后一个）
    let mut at: Option<(usize, f64, f64)> = None;
    for (r, row) in plan.rows.iter().enumerate() {
        for (b, x0, x1) in spans_of(r, row) {
            if b == bid {
                at = Some((r, x0, x1));
            }
        }
    }
    let (r, x0, x1) = at?;
    let up = rand() < 0.5;
    let pick = |d: isize| -> Option<usize> {
        let i = r as isize + d;
        (i >= 0 && (i as usize) < plan.rows.len()).then_some(i as usize)
    };
    let other = pick(if up { 1 } else { -1 }).or_else(|| pick(if up { -1 } else { 1 }))?;
    let over: Vec<&str> = spans_of(other, &plan.rows[other])
        .into_iter()
        .filter(|&(_, a0, a1)| a1 >= x0 && a0 <= x1)
        .map(|(b, _, _)| b)
        .collect();
    if over.is_empty() {
        return None;
    }
    Some(over[(rand() * over.len() as f64).floor() as usize])
}

/// JS 的 `x || 0`（数）
fn or_zero(x: f64) -> f64 {
    if x == 0.0 || x.is_nan() {
        0.0
    } else {
        x
    }
}

/// Math.floor(rand() * n) 当下标（n > 0）
fn below<R: FnMut() -> f64>(rand: &mut R, n: usize) -> usize {
    (rand() * n as f64).floor() as usize
}

impl TsCtx<'_> {
    /// 块号所在的单元在队里的位置（JS 的 seq.indexOf(unitOfBlock(bid))，没有是 None）
    fn pos_of_block(&self, seq: &[u32], bid: &str) -> Option<usize> {
        let u = self.unit_of_block_index(bid)?;
        seq.iter().position(|&x| x == u)
    }

    /// bayNeighbor(graph, st, rand, caps)：站位的邻域。加一个（三成；没有站位时一定加）、去一个（两成）、上下挪 1~2 行（三成半）、
    /// 换到另一端；和别的站位挨着（隔不到一行）的不动。排好序（按行号，稳定）后从头断行（不用 dp 缓存，同 JS）
    pub fn bay_neighbor<R: FnMut() -> f64>(
        &self,
        st: TsView<'_>,
        rand: &mut R,
    ) -> (TsState, TsMove) {
        let (out, kind) = self.bay_draft(st, rand);
        (self.built(out), kind)
    }

    fn bay_draft<R: FnMut() -> f64>(&self, st: TsView<'_>, rand: &mut R) -> (TsDraft, TsMove) {
        let rows = st.plan.rows.len() as f64;
        let mut bays: Vec<Bay> = st.bays.map(<[Bay]>::to_vec).unwrap_or_default();
        let free = |bays: &[Bay], r: f64, skip: Option<usize>| {
            r >= 0.0
                && r <= jsmath::max(0.0, rows - 2.0)
                && bays
                    .iter()
                    .enumerate()
                    .all(|(j, b)| Some(j) == skip || (b.r as f64 - r).abs() >= 2.0)
        };
        let v = rand();
        let kind;
        if bays.is_empty() || v < 0.3 {
            let r = (rand() * jsmath::max(1.0, rows - 1.0)).floor();
            let left = rand() < 0.5;
            if free(&bays, r, None) {
                bays.push(Bay { r: r as u32, left });
                kind = TsMove::BayAdd;
            } else {
                kind = TsMove::BayAddBlocked;
            }
        } else if v < 0.5 {
            let i = below(rand, bays.len());
            bays.remove(i);
            kind = TsMove::BayRemove;
        } else if v < 0.85 {
            let i = below(rand, bays.len());
            let sign = if rand() < 0.5 { -1.0 } else { 1.0 };
            let r = bays[i].r as f64 + sign * (1.0 + (rand() * 2.0).floor());
            if free(&bays, r, Some(i)) {
                bays[i].r = r as u32;
                kind = TsMove::BayShift;
            } else {
                kind = TsMove::BayShiftBlocked;
            }
        } else {
            let i = below(rand, bays.len());
            bays[i].left = !bays[i].left;
            kind = TsMove::BayFlip;
        }
        bays.sort_by_key(|b| b.r);
        let out = self.draft(
            st.seq.to_vec(),
            st.w,
            Some(bays),
            st.gaps.map(<[String]>::to_vec),
            None,
        );
        (out, kind)
    }

    /// gapNeighbor(graph, st, rand, hot, caps)：供电缝的邻域，开或关一个组的缝。有惩罚时一半挑惩罚记下的块所在的组（hot），
    /// 只在开得了缝的组里挑。结果一定带 gaps（可以是空的）；从头断行（不用 dp 缓存，同 JS）
    pub fn gap_neighbor<H: AsRef<str>, R: FnMut() -> f64>(
        &self,
        st: TsView<'_>,
        rand: &mut R,
        hot: &[H],
    ) -> (TsState, TsMove) {
        let (out, kind) = self.gap_draft(st, rand, hot);
        (self.built(out), kind)
    }

    fn gap_draft<H: AsRef<str>, R: FnMut() -> f64>(
        &self,
        st: TsView<'_>,
        rand: &mut R,
        hot: &[H],
    ) -> (TsDraft, TsMove) {
        // hot 里的块的组：去重（按第一次出现）、只留开得了缝的
        let mut hot_g: Vec<&str> = Vec::new();
        for b in hot {
            if let Some(bl) = st.plan.blocks.as_ref().and_then(|bs| bs.get(b.as_ref())) {
                let gid = bl.gid.as_str();
                if !gid.is_empty() && self.pool.iter().any(|p| p == gid) && !hot_g.contains(&gid) {
                    hot_g.push(gid);
                }
            }
        }
        let from_hot = !hot_g.is_empty() && rand() < 0.5;
        let list: Vec<&str> = if from_hot {
            hot_g
        } else {
            self.pool.iter().map(String::as_str).collect()
        };
        let mut gaps: Vec<String> = st.gaps.map(<[String]>::to_vec).unwrap_or_default();
        let kind = if list.is_empty() {
            TsMove::GapNone
        } else {
            let gid = list[below(rand, list.len())];
            let on = match gaps.iter().position(|g| g == gid) {
                Some(i) => {
                    gaps.remove(i);
                    false
                }
                None => {
                    gaps.push(gid.to_string());
                    true
                }
            };
            js_sort_strings(&mut gaps);
            match (from_hot, on) {
                (true, true) => TsMove::GapHotOn,
                (true, false) => TsMove::GapHotOff,
                (false, true) => TsMove::GapPoolOn,
                (false, false) => TsMove::GapPoolOff,
            }
        };
        let out = self.draft(
            st.seq.to_vec(),
            st.w,
            st.bays.map(<[Bay]>::to_vec),
            Some(gaps),
            None,
        );
        (out, kind)
    }

    /// localMove(graph, st, rand, hot, caps)：局部重排。挑一行（有惩罚时一半挑惩罚记下的块所在的行），连上下各一行共 2~3 行当窗口，
    /// 只重新排列整个落在窗口里的单元（对调两个、挪一个、反转一段），只在窗口里断行、行数不变，窗口外的行一字不动。
    /// 排出来的不是这条队的全局断行，带上 st 的 dp（祖先的），下一个全局动作拿它抄前缀
    pub fn local_move<H: AsRef<str>, R: FnMut() -> f64>(
        &self,
        st: TsView<'_>,
        rand: &mut R,
        hot: &[H],
    ) -> Result<(TsState, TsMove), LocalFail> {
        let (out, kind) = self.local_draft(st, rand, hot)?;
        Ok((self.built(out), kind))
    }

    fn local_draft<H: AsRef<str>, R: FnMut() -> f64>(
        &self,
        st: TsView<'_>,
        rand: &mut R,
        hot: &[H],
    ) -> Result<(TsDraft, TsMove), LocalFail> {
        let cuts = match st.cuts {
            Some(c) if c.len() >= 2 => c,
            _ => return Err(LocalFail::Rows),
        };
        let nr = cuts.len();
        // 锚定的行：惩罚记下的块所在的行（按 rows 找）或随机一行
        let mut r: Option<usize> = None;
        if !hot.is_empty() && rand() < 0.5 {
            let bid = hot[below(rand, hot.len())].as_ref();
            r = st
                .plan
                .rows
                .iter()
                .position(|row| row.iter().any(|b| b == bid))
                .map(|r| self.graph.row_from_line(r, nr));
        }
        let r = match r {
            Some(r) => r,
            None => below(rand, nr),
        };
        let span = if rand() < 0.5 { 2 } else { 3 };
        let back = if span == 3 {
            1
        } else {
            (rand() * 2.0).floor() as usize
        };
        let ra = r.saturating_sub(back);
        let rb = (nr - 1).min(ra + span - 1);
        let ra = (rb + 1).saturating_sub(span);
        let p0 = cuts[ra][0] as usize;
        let p1 = cuts[rb][1] as usize;
        // 整个落在窗口里的单元 [ka, kb]（单元的台是连着的，中间的也都在窗口里）
        let mut start = 0usize;
        let (mut ka, mut kb) = (None, 0);
        for (k, &u) in st.seq.iter().enumerate() {
            let n = self.unit_n[u as usize] as usize;
            if start >= p0 && start + n <= p1 {
                ka.get_or_insert(k);
                kb = k;
            }
            start += n;
        }
        let ka = match ka {
            Some(ka) if kb > ka => ka,
            _ => return Err(LocalFail::Units),
        };
        let mut seq = st.seq.to_vec();
        let n = kb - ka + 1;
        let v = rand();
        let kind = if v < 0.4 {
            let i = ka + below(rand, n);
            let mut j = ka + below(rand, n - 1);
            if j >= i {
                j += 1;
            }
            seq.swap(i, j);
            TsMove::LocalSwap
        } else if v < 0.75 {
            let i = ka + below(rand, n);
            let x = seq.remove(i);
            seq.insert(ka + below(rand, n), x);
            TsMove::LocalMove
        } else {
            let mut i = ka + below(rand, n);
            let mut j = ka + below(rand, n);
            if i > j {
                std::mem::swap(&mut i, &mut j);
            }
            if i == j {
                return Err(LocalFail::Same);
            }
            seq[i..=j].reverse();
            TsMove::LocalReverse
        };
        let info = self.seq_info(&seq, st.gaps);
        let win =
            break_window(&info, st.w, st.bays, p0, p1, ra, rb - ra + 1).ok_or(LocalFail::Window)?;
        let mut cuts2 = Vec::with_capacity(cuts.len());
        cuts2.extend_from_slice(&cuts[..ra]);
        cuts2.extend_from_slice(&win);
        cuts2.extend_from_slice(&cuts[rb + 1..]);
        let out = TsDraft {
            grid: self.grid(&info, &cuts2, st.bays, st.gaps),
            seq,
            w: st.w,
            bays: st.bays.map(<[Bay]>::to_vec),
            gaps: st.gaps.map(<[String]>::to_vec),
            cuts: cuts2,
            dp: st.dp.cloned(),
        };
        Ok((out, kind))
    }

    /// typesetNeighbor(graph, st, rand, hot, usable, caps, stations, gapsOn, aspect, progress)：排版状态的邻域（usable、caps、
    /// stations、gapsOn、aspect 在 ctx 里）。stations > 0 时先抽一个数，一成半改站位（bayNeighbor）；gapsOn 时再抽一个数，5% 开关供电缝
    /// （gapNeighbor）；再抽一个数，一成到六成（随退火进度 progress，没有时四成）先试局部重排（localMove，做不成照常往下走）；
    /// 其余：换两组（三成，其中一半是竖着换）、把一组挪到别处（三成）、反转一段（两成）、相邻两组对调（一成）、行宽加减 1~6 列（一成）。
    /// 有惩罚时（hot：惩罚记下的块）一半挑和惩罚有关的组下手。最后带着 st 的 dp 断行（前缀能抄就抄）
    pub fn typeset_neighbor<H: AsRef<str>, R: FnMut() -> f64>(
        &self,
        st: TsView<'_>,
        rand: &mut R,
        hot: &[H],
        progress: Option<f64>,
    ) -> TsState {
        self.typeset_neighbor_traced(st, rand, hot, progress).0
    }

    /// 同 typeset_neighbor，另交回走了哪个动作、局部重排试了没成的原因（只给统计、测试看）
    pub fn typeset_neighbor_traced<H: AsRef<str>, R: FnMut() -> f64>(
        &self,
        st: TsView<'_>,
        rand: &mut R,
        hot: &[H],
        progress: Option<f64>,
    ) -> (TsState, TsMove, Option<LocalFail>) {
        let (out, kind, fail) = self.neighbor_draft(st, rand, hot, progress);
        (self.built(out), kind, fail)
    }

    /// 同 typeset_neighbor_traced，交回草稿
    pub(crate) fn neighbor_draft<H: AsRef<str>, R: FnMut() -> f64>(
        &self,
        st: TsView<'_>,
        rand: &mut R,
        hot: &[H],
        progress: Option<f64>,
    ) -> (TsDraft, TsMove, Option<LocalFail>) {
        let p = &self.params;
        if p.stations > 0.0 && rand() < 0.15 {
            let (out, kind) = self.bay_draft(st, rand);
            return (out, kind, None);
        }
        if p.gaps_on && rand() < 0.05 {
            let (out, kind) = self.gap_draft(st, rand, hot);
            return (out, kind, None);
        }
        // 局部重排的比例随退火进度从一成升到六成（没有进度时四成）
        let mut local_fail = None;
        if rand() < progress.map_or(0.4, |x| 0.1 + 0.5 * x) {
            match self.local_draft(st, rand, hot) {
                Ok((out, kind)) => return (out, kind, None),
                Err(e) => local_fail = Some(e),
            }
        }
        let mut seq = st.seq.to_vec();
        let mut w = st.w;
        let n = seq.len();
        // pick：一半挑惩罚记下的块所在的单元（块要在 st.blocks 里、单元在队里），不然随机一个；返回 (下标, 是不是挑的 hot)
        let pick = |rand: &mut R, seq: &[u32]| -> (usize, bool) {
            if !hot.is_empty() && rand() < 0.5 {
                let bid = hot[below(rand, hot.len())].as_ref();
                let has = st.plan.blocks.as_ref().is_some_and(|b| b.contains_key(bid));
                if let Some(i) = has.then(|| self.pos_of_block(seq, bid)).flatten() {
                    return (i, true);
                }
            }
            (below(rand, n), false)
        };
        let u = rand();
        let kind;
        if n >= 2 && u < 0.3 {
            let mut ij: Option<(usize, usize)> = None;
            if rand() < 0.5 {
                // 竖着换：挑一块（一半挑惩罚记下的），和上下相邻那行里横向重叠的一块对调所在的单元
                let bid: Option<&str> = if !hot.is_empty() && rand() < 0.5 {
                    Some(hot[below(rand, hot.len())].as_ref())
                } else {
                    let blocks = st.plan.blocks.as_ref();
                    let nb = blocks.map_or(0, |b| b.len());
                    let k = below(rand, nb);
                    blocks
                        .and_then(|b| b.as_map().get_index(k))
                        .map(|(k, _)| k.as_str())
                };
                let has = |b: &str| st.plan.blocks.as_ref().is_some_and(|bs| bs.contains_key(b));
                if let Some(bid) = bid.filter(|b| has(b)) {
                    if let Some(other) = vertical_partner(self.graph, st.plan, bid, rand) {
                        let i = self.pos_of_block(&seq, bid);
                        let j = self.pos_of_block(&seq, other);
                        if let (Some(i), Some(j)) = (i, j) {
                            if i != j {
                                ij = Some((i, j));
                            }
                        }
                    }
                }
            }
            let (i, j) = match ij {
                Some(x) => {
                    kind = TsMove::SwapVertical;
                    x
                }
                None => {
                    let (i, hot_pick) = pick(rand, &seq);
                    let mut j = below(rand, n - 1);
                    if j >= i {
                        j += 1;
                    }
                    kind = if hot_pick {
                        TsMove::SwapHot
                    } else {
                        TsMove::Swap
                    };
                    (i, j)
                }
            };
            seq.swap(i, j);
        } else if n >= 2 && u < 0.6 {
            let (i, hot_pick) = pick(rand, &seq);
            let g = seq.remove(i);
            seq.insert(below(rand, n), g);
            kind = if hot_pick {
                TsMove::MoveHot
            } else {
                TsMove::Move
            };
        } else if n >= 3 && u < 0.8 {
            let mut i = below(rand, n);
            let mut j = below(rand, n);
            if i > j {
                std::mem::swap(&mut i, &mut j);
            }
            seq[i..=j].reverse();
            kind = TsMove::Reverse;
        } else if n >= 2 && u < 0.9 {
            let i = below(rand, n - 1);
            seq.swap(i, i + 1);
            kind = TsMove::Adjacent;
        } else {
            let (lo, hi) = (self.range.lo, self.range.hi);
            let sign = if rand() < 0.5 { -1.0 } else { 1.0 };
            let d = sign * (1.0 + (rand() * 6.0).floor());
            w = jsmath::min(hi, jsmath::max(lo, w + d));
            kind = TsMove::Width;
        }
        // 增量断行：st.dp 是上一次断行的 dp，前缀能抄就抄
        let out = self.draft(
            seq,
            w,
            st.bays.map(<[Bay]>::to_vec),
            st.gaps.map(<[String]>::to_vec),
            st.dp.map(|d| &**d),
        );
        (out, kind, local_fail)
    }
}
