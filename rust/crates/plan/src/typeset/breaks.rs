//! 排版（typeset.js 的 typeset、dpCache、seqInfo、rowTarget、scanRow、breakRows、relaxScan、breakWindow、buildRows）：
//! 队依次铺开（第 k 个单元 count 台、每台占 pitch 列，每段末尾多 trailing 列），每行宽不超过它的目标宽度，
//! 动态规划挑断行的位置（每行空出来的列数平方和 + 每断开一个组 SPLIT_COST，合计最小；只有一台都放不下时那一行照放）。
//! 宽度的累加、代价的加法先后、严格小于和提前停的条件都照抄 JS（scanRow 和 breakRows 里内联的那份），结果逐位一样。
use std::rc::Rc;
use std::sync::Arc;

use model::conv::Dict;
use model::golden::fast::IndexMap;
use model::state::{Block, SearchState};

use super::{dict, Bay, Dp, TsCtx, TsDraft, TypesetOut, SPLIT_COST};
use crate::caps::BAY;
use crate::place::memo::small;

/// 一套行内的几何（seqInfo 的 geos 的一项）。下标 k 是队里的位置
#[derive(Clone, Debug)]
pub struct RowGeo {
    /// 开了供电缝（gaps 里有这组、这组开得了缝）
    pub gap: Vec<bool>,
    /// 一块最多几台：运力（caps）和供电缝（每 gapChunk 台一块）取小的；都没有是 Infinity
    pub cap: Vec<f64>,
    pub pitch: Vec<f64>,
    pub trail: Vec<f64>,
    /// 行内另起一块时加的列数（trailing + 开缝的 1 列）
    pub chunk: Vec<f64>,
}

/// 排版的准备（seqInfo）：队里各单元的几何、一块最多几台、开没开缝、各单元从第几台起、每台属于第几个单元。下标 k 是队里的位置
#[derive(Clone, Debug)]
pub struct SeqInfo {
    /// 第 k 个是哪个单元（下标，同 seq）
    pub us: Vec<u32>,
    /// 单元的组（graph.groups 的下标）
    pub gs: Vec<u32>,
    /// 各套几何：平常只有一套。跨线图的一块挨着线的头几行和后面的行间距不一样，JS 一行一套，这里一样的几行合用一套
    pub geos: Vec<RowGeo>,
    /// 从断行的第 0 行数起，第 t 行用 geos 的第几套（最后一项管它和后面所有的行）；只有一套时是空的
    pub geo_at: Vec<u32>,
    /// 第 k 个单元从第几台起、止于第几台（不含）
    pub start: Vec<usize>,
    pub stop: Vec<usize>,
    /// 一共几台
    pub n: usize,
    /// 每台属于第几个单元（队里的位置）
    pub grp: Vec<u32>,
    /// 各套几何的间距、组尾都是小分数（TsCtx 的 exact）：行宽怎么加都没有舍入，断行可以查表
    pub exact: bool,
    /// cap 都是正整数（安全整数内）或 +Infinity：断行时行内另起一块用倒数计数（和取模一样），否则照 scanRow 取模
    pub steady: bool,
}

impl SeqInfo {
    /// 第 t 行用第几套几何
    #[inline]
    fn geo_index(&self, t: usize) -> usize {
        match self.geo_at.last() {
            None => 0,
            Some(&last) => self.geo_at.get(t).copied().unwrap_or(last) as usize,
        }
    }
    fn geo(&self, t: usize) -> &RowGeo {
        &self.geos[self.geo_index(t)]
    }
}

/// Number.isSafeInteger
fn safe_integer(x: f64) -> bool {
    x.is_finite() && x.fract() == 0.0 && x.abs() <= 9007199254740991.0
}

/// rowTarget(W, bays, r)：第 r 行的目标宽度，站位盖到的行（r 或 r + 1）每个站位少 BAY 列
pub fn row_target(w: f64, bays: Option<&[Bay]>, r: usize) -> f64 {
    let mut w = w;
    for b in bays.unwrap_or(&[]) {
        let br = b.r as usize;
        if r == br || r == br + 1 {
            w -= BAY;
        }
    }
    w
}

impl TsCtx<'_> {
    /// seqInfo(graph, seq, caps, gaps)：队里是分身单元，台数是单元的，几何是组的
    pub fn seq_info(&self, seq: &[u32], gaps: Option<&[String]>) -> SeqInfo {
        let open = self.open_gaps(gaps);
        let n = seq.len();
        let mut info = SeqInfo {
            us: seq.to_vec(),
            gs: Vec::with_capacity(n),
            geos: Vec::with_capacity(self.geos.len()),
            geo_at: self.geo_at.clone(),
            start: Vec::with_capacity(n),
            stop: Vec::with_capacity(n),
            n: 0,
            grp: Vec::new(),
            exact: self.exact,
            steady: true,
        };
        let mut total = 0usize;
        for &u in seq {
            info.gs.push(self.group_of(u) as u32);
            info.start.push(total);
            total += self.unit_n[u as usize] as usize;
            info.stop.push(total);
        }
        for t in 0..self.geos.len() {
            let mut geo = RowGeo {
                gap: Vec::with_capacity(n),
                cap: Vec::with_capacity(n),
                pitch: Vec::with_capacity(n),
                trail: Vec::with_capacity(n),
                chunk: Vec::with_capacity(n),
            };
            for &gi in &info.gs {
                let gi = gi as usize;
                let g = &self.geos[t][gi];
                let gap = g.gap_on(open[gi]);
                let cap = jsmath::min(self.g_cap[gi], if gap { g.chunk } else { f64::INFINITY });
                geo.gap.push(gap);
                geo.cap.push(cap);
                geo.pitch.push(g.pitch);
                geo.trail.push(g.trail);
                geo.chunk.push(g.trail + if gap { 1.0 } else { 0.0 });
                info.steady &= cap == f64::INFINITY || (safe_integer(cap) && cap >= 1.0);
            }
            info.geos.push(geo);
        }
        info.n = total;
        info.grp = Vec::with_capacity(total);
        for k in 0..n {
            let m = info.stop[k] - info.start[k];
            info.grp.extend(std::iter::repeat_n(k as u32, m));
        }
        info
    }

    /// typeset(graph, seq, W, caps, bays, gaps, prevDp)：排版。bays 盖到的行少 BAY 列，左端的站位再给那行最左一块加 BAY 列空列；
    /// 奇数行反过来铺（蛇形），奇数行最左那块右移半个工厂（制造台 2 列、别的 1 列）。跨线图的一块从挨着分割线的那一行断起
    /// （断行的第 0 行就是它，cuts、bays 的行号都这样数），线南的排完再把行倒过来。prev_dp：上一次断行的 dp，前缀能抄就抄（dpCache）
    pub fn typeset(
        &self,
        seq: &[u32],
        w: f64,
        bays: Option<&[Bay]>,
        gaps: Option<&[String]>,
        prev_dp: Option<&Dp>,
    ) -> TypesetOut {
        let info = self.seq_info(seq, gaps);
        let (cuts, dp) = self.breaks(&info, seq, w, bays, gaps, prev_dp, true);
        TypesetOut {
            plan: self.plan_of(&self.grid(&info, &cuts, bays, gaps)),
            cuts,
            dp: Arc::new(dp),
        }
    }

    /// 同 typeset，排成草稿（不拼字符串，见 TsDraft）；断行只算用得着的格子（见 break_rows）：排出来一样，dp 只有代价不超过 bound 的格子和整张表一样
    pub(super) fn draft(
        &self,
        seq: Vec<u32>,
        w: f64,
        bays: Option<Vec<Bay>>,
        gaps: Option<Vec<String>>,
        prev_dp: Option<&Dp>,
    ) -> TsDraft {
        let (b, g) = (bays.as_deref(), gaps.as_deref());
        let info = self.seq_info(&seq, g);
        let (cuts, dp) = self.breaks(&info, &seq, w, b, g, prev_dp, false);
        TsDraft {
            grid: self.grid(&info, &cuts, b, g),
            seq,
            w,
            bays,
            gaps,
            cuts,
            dp: Some(Arc::new(dp)),
        }
    }

    /// 断行：每行的 [起, 止) 和给下一步当缓存的 dp
    #[allow(clippy::too_many_arguments)]
    fn breaks(
        &self,
        info: &SeqInfo,
        seq: &[u32],
        w: f64,
        bays: Option<&[Bay]>,
        gaps: Option<&[String]>,
        prev_dp: Option<&Dp>,
        full: bool,
    ) -> (Vec<[u32; 2]>, Dp) {
        let p0 = dp_cache(info, w, bays, gaps, seq, prev_dp);
        let Broken {
            cuts,
            cost,
            prev,
            s,
            bound,
        } = break_rows(info, w, bays, prev_dp.zip(p0), full);
        let dp = Dp {
            cost,
            prev,
            bound,
            n: info.n,
            s,
            w,
            bays: bays.map(<[Bay]>::to_vec),
            gaps: gaps.map(<[String]>::to_vec),
            seq: seq.to_vec(),
            reused: p0.unwrap_or(0),
        };
        (cuts, dp)
    }

    /// buildRows(graph, I, cuts, bays, gaps) 的前一半：由断点分块、排行、定空列，不拼块号。每行按单元分段，一段超过一块最多几台再平均切成几块。
    /// 空列：错开、站位、供电缝
    pub(super) fn grid(
        &self,
        info: &SeqInfo,
        cuts: &[[u32; 2]],
        bays: Option<&[Bay]>,
        gaps: Option<&[String]>,
    ) -> Grid {
        let mut pieces: Vec<Piece> = Vec::with_capacity(info.us.len() + cuts.len());
        let mut ends = Vec::with_capacity(cuts.len());
        for (t, &[p, q]) in cuts.iter().enumerate() {
            let cap = &info.geo(t).cap;
            let (mut i, q) = (p as usize, q as usize);
            while i < q {
                let k = info.grp[i] as usize;
                let j = info.stop[k].min(q);
                let m = (j - i) as f64;
                i = j;
                let mut put = |n: f64| {
                    pieces.push(Piece {
                        k: k as u32,
                        u: info.us[k],
                        no: None,
                        n,
                    })
                };
                // 几块：Math.max(1, Math.ceil(m / cap[k]))（cap 是 NaN 时是 NaN，那段一块也不出，同 JS）
                let nb = jsmath::max(1.0, (m / cap[k]).ceil());
                if nb == 1.0 {
                    put(m);
                    continue;
                }
                let mut b = 0.0;
                while b < nb {
                    put((m / nb).floor() + if b < m % nb { 1.0 } else { 0.0 });
                    b += 1.0;
                }
            }
            ends.push(pieces.len());
        }
        // 一个单元的几块挨在一起（队里一个单元只出现一次）：不止一块的才编号
        for same in pieces.chunk_by_mut(|a, b| a.k == b.k) {
            if same.len() > 1 {
                for (i, x) in same.iter_mut().enumerate() {
                    x.no = Some(i as u32);
                }
            }
        }
        // 空列：先放的在前，再加的不挪位置（同 JS 的对象）。slot：每块在 pads 里第几个（从 1 数，0 是还没有）
        let mut pads: Vec<(u32, f64)> = Vec::new();
        let mut slot = vec![0usize; pieces.len()];
        let mut add = |i: usize, v: f64| match slot[i] {
            0 => {
                pads.push((i as u32, v));
                slot[i] = pads.len();
            }
            s => pads[s - 1].1 += v,
        };
        // 第 t 行从左往右第 i 块（奇数行反过来铺）
        let row = |t: usize| if t == 0 { 0 } else { ends[t - 1] }..ends[t];
        let nth = |t: usize, i: usize| {
            let r = row(t);
            if t % 2 == 1 {
                r.end - 1 - i
            } else {
                r.start + i
            }
        };
        for t in (1..ends.len()).step_by(2) {
            if !row(t).is_empty() {
                let i = nth(t, 0);
                let g = &self.graph.groups[self.group_of(pieces[i].u)];
                add(i, if g.pitch == 4.0 { 2.0 } else { 1.0 });
            }
        }
        for b in bays.unwrap_or(&[]).iter().filter(|b| b.left) {
            for t in [b.r as usize, b.r as usize + 1] {
                if t < ends.len() && !row(t).is_empty() {
                    add(nth(t, 0), BAY);
                }
            }
        }
        if gaps.is_some_and(|g| !g.is_empty()) || self.graph.row_tower == Some(true) {
            for t in 0..ends.len() {
                let gap = &info.geo(t).gap;
                let on = |i: usize| gap[pieces[i].k as usize];
                for i in 1..row(t).len() {
                    if on(nth(t, i)) || on(nth(t, i - 1)) {
                        add(nth(t, i), 1.0);
                    }
                }
            }
        }
        Grid { pieces, ends, pads }
    }

    /// 一张排法的键（见 Grid::key）：队、断行、站位、供电缝定了它的 rows、blocks、pads
    pub(crate) fn key_of(
        &self,
        seq: &[u32],
        cuts: &[[u32; 2]],
        bays: Option<&[Bay]>,
        gaps: Option<&[String]>,
    ) -> Option<Rc<[u16]>> {
        self.grid(&self.seq_info(seq, gaps), cuts, bays, gaps).key()
    }

    /// 不带块号的键（同 StateMemo::shape）：有几行、每行到第几块为止，再依次写各块的组、台数、空列。
    /// 同一个 ctx 里这把键一样的两张，每行从左到右各块的组、台数、空列都一样，只是同组的几个单元可能换了位置
    pub(crate) fn shape_key(&self, g: &Grid) -> Option<Rc<[u16]>> {
        let at = 1 + g.ends.len();
        let mut k = Vec::with_capacity(at + 3 * g.pieces.len());
        let mut ok = true;
        let mut code = |v: f64| {
            ok &= small(v);
            v as u16
        };
        k.push(code(g.ends.len() as f64));
        k.extend(g.ends.iter().map(|&to| code(to as f64)));
        for x in &g.pieces {
            k.extend([code(self.group_of(x.u) as f64), code(x.n), 0]);
        }
        for &(i, v) in &g.pads {
            k[at + 3 * i as usize + 2] = code(v);
        }
        ok.then(|| k.into())
    }

    /// buildRows 的后一半：拼成 rows、blocks、pads。一个单元只有一块时块号就是单元号，否则 单元号~t块号（按出现的先后数）；
    /// 奇数行反过来，线南的块把行倒过来
    pub(crate) fn plan_of(&self, g: &Grid) -> SearchState {
        let mut blocks: Dict<Block> = dict();
        let mut pads: Dict<f64> = dict();
        let mut ids: Vec<String> = Vec::with_capacity(g.pieces.len());
        for x in &g.pieces {
            let uid = self.unit_id(x.u);
            let id = match x.no {
                None => uid.to_string(),
                Some(no) => numbered(uid, no),
            };
            let gid = self.graph.groups[self.group_of(x.u)].id.clone();
            blocks.insert(id.clone(), Block { gid, n: x.n });
            ids.push(id);
        }
        for &(i, v) in &g.pads {
            pads.insert(ids[i as usize].clone(), v);
        }
        let mut ids = ids.into_iter();
        let mut from = 0;
        let mut rows: Vec<Vec<String>> = Vec::with_capacity(g.ends.len());
        for (t, &to) in g.ends.iter().enumerate() {
            let mut row: Vec<String> = ids.by_ref().take(to - from).collect();
            from = to;
            if t % 2 == 1 {
                row.reverse();
            }
            rows.push(row);
        }
        if self.south() {
            rows.reverse();
        }
        SearchState {
            rows,
            pads,
            blocks: Some(blocks),
            streets: None,
            extra: IndexMap::default(),
        }
    }
}

/// 一块（草稿里的）
#[derive(Clone, Copy, Debug)]
struct Piece {
    /// 队里第几个单元
    k: u32,
    /// 哪个单元（下标）
    u: u32,
    /// 这个单元的第几块；只有一块时没有
    no: Option<u32>,
    /// 几台
    n: f64,
}

/// 分好块、排好行、定好空列的排法，还没拼块号
#[derive(Clone, Debug)]
pub(crate) struct Grid {
    /// 各块，按铺的先后（一行接一行，奇数行还没反过来）
    pieces: Vec<Piece>,
    /// 每行到第几块为止（不含）
    ends: Vec<usize>,
    /// 空列：[第几块, 几列]，按放进去的先后
    pads: Vec<(u32, f64)>,
}

impl Grid {
    /// 认排法用的键：同一个 ctx 里两张草稿的键一样 ⇔ 拼出来的 rows、blocks、pads（连键的先后）一样：
    /// 每行有哪几个单元的块、各几台定了块号和 blocks，第几块空几列定了 pads。有放不进 16 位的数时 None
    pub(crate) fn key(&self) -> Option<Rc<[u16]>> {
        let mut k = Vec::with_capacity(1 + self.ends.len() + 2 * (self.pieces.len() + self.pads.len()));
        let mut ok = true;
        let mut put = |v: f64| {
            ok &= small(v);
            k.push(v as u16);
        };
        put(self.ends.len() as f64);
        let mut from = 0;
        for &to in &self.ends {
            put((to - from) as f64);
            for x in &self.pieces[from..to] {
                put(x.u as f64);
                put(x.n);
            }
            from = to;
        }
        for &(i, v) in &self.pads {
            put(i as f64);
            put(v);
        }
        ok.then(|| k.into())
    }
}

/// 单元号~t块号
fn numbered(uid: &str, no: u32) -> String {
    let mut digits = [0u8; 10];
    let (mut at, mut x) = (digits.len(), no);
    loop {
        at -= 1;
        digits[at] = b'0' + (x % 10) as u8;
        x /= 10;
        if x == 0 {
            break;
        }
    }
    let mut id = String::with_capacity(uid.len() + 2 + digits.len() - at);
    id.push_str(uid);
    id.push_str("~t");
    id.extend(digits[at..].iter().map(|&d| d as char));
    id
}

/// dpCache(I, W, bays, gaps, seq, dp)：增量断行能不能抄前缀。拿 dp 记着的队比，改动点之前的台（grp[0..P0)）不变；
/// 行宽、站位、供电缝和 dp 记的一样、台数一致时才抄，返回 P0（不能抄是 None）。JS 按引用比 bays、gaps，这里按值比（见 typeset.rs 开头）
pub fn dp_cache(
    info: &SeqInfo,
    w: f64,
    bays: Option<&[Bay]>,
    gaps: Option<&[String]>,
    seq: &[u32],
    dp: Option<&Dp>,
) -> Option<usize> {
    let dp = dp?;
    #[allow(clippy::float_cmp)]
    if dp.w != w || dp.bays.as_deref() != bays || dp.gaps.as_deref() != gaps || dp.n != info.n {
        return None;
    }
    let a = &dp.seq;
    let l = a.len().min(seq.len());
    let mut m = 0;
    while m < l && a[m] == seq[m] {
        m += 1;
    }
    let p0 = if m < info.start.len() {
        info.start[m]
    } else {
        info.n
    };
    (p0 > 0).then_some(p0)
}

/// scanRow(I, p, end, Wt, visit, t)：第 t 行（断行的行号，定用哪套几何），从第 p 台起铺一行（目标宽 Wt），逐台调 visit(q, slack)（这一行铺到第 q 台为止）。
/// 换组加 trailing、开缝的组和邻块之间加 1 列、超过一块的运力或缝距行内另起一块（steady 时倒数计数，不然 run % cap === 0）。
/// 一台都放不下时只报那一台
pub fn scan_row(
    info: &SeqInfo,
    p: usize,
    end: usize,
    wt: f64,
    t: usize,
    mut visit: impl FnMut(usize, f64),
) {
    let geo = info.geo(t);
    let mut width = 0.0;
    let mut last: Option<usize> = None;
    let mut run = 0.0; // 这一行里当前这组已经排了几台（取模那条路用）
    let mut left = 0.0; // 倒数计数：当前这组再排几台就另起一块（steady 时用）
    for q in p + 1..=end {
        let k = info.grp[q - 1] as usize;
        width += geo.pitch[k];
        if last != Some(k) {
            let gapcol = match last {
                Some(l) if geo.gap[k] || geo.gap[l] => 1.0,
                _ => 0.0,
            };
            width += geo.trail[k] + gapcol;
            last = Some(k);
            run = 0.0;
            left = geo.cap[k];
        } else if if info.steady {
            left -= 1.0;
            left == 0.0
        } else {
            run % geo.cap[k] == 0.0
        } {
            width += geo.chunk[k];
            left = geo.cap[k];
        }
        run += 1.0;
        if width > wt && q > p + 1 {
            break;
        }
        visit(q, jsmath::max(0.0, wt - width));
        if width > wt {
            break;
        }
    }
}

/// 一套几何下，从任意一台起铺一行的宽度，查表得（行宽的几样都是小分数时累加没有舍入，加的先后不影响结果）
struct Spans {
    /// at[q]：从表头那个单元的第一台起一直铺到第 q 台为止有多宽（不折行）
    at: Vec<f64>,
    /// 每个单元：at 里它前面那一截（连和前一个单元之间的缝），减掉就是从这个单元第一台起铺的宽度
    base: Vec<f64>,
}

impl Spans {
    /// 从第 p 台所在的单元建起，更早的台不能查
    fn new(info: &SeqInfo, gi: usize, p: usize) -> Self {
        let geo = &info.geos[gi];
        let mut at = vec![0.0; info.n + 1];
        let mut base = vec![0.0; info.us.len()];
        let mut width = 0.0;
        let mut last: Option<usize> = None;
        for k in info.grp[p] as usize..info.us.len() {
            let (from, to) = (info.start[k], info.stop[k]);
            if from == to {
                continue; // 没有台的单元不算换组（同 scan_widths）
            }
            width += match last {
                Some(l) if geo.gap[k] || geo.gap[l] => 1.0,
                _ => 0.0,
            };
            last = Some(k);
            base[k] = width;
            width += geo.trail[k];
            let mut left = geo.cap[k];
            for (i, a) in at[from + 1..=to].iter_mut().enumerate() {
                width += geo.pitch[k];
                if i > 0 {
                    left -= 1.0;
                    if left == 0.0 {
                        width += geo.chunk[k];
                        left = geo.cap[k];
                    }
                }
                *a = width;
            }
        }
        Spans { at, base }
    }

    /// 从第 p 台起铺一行，铺到第 q 台为止有多宽
    fn from<'s>(&'s self, info: &SeqInfo, p: usize) -> impl Fn(usize) -> f64 + 's {
        let k = info.grp[p] as usize;
        let (start, stop, base) = (info.start[k], info.stop[k], self.base[k]);
        // 出了这个单元以后，和从表头铺的只差一个常数
        let rest = self.at[start + stop - p] - base - self.at[stop];
        move |q| {
            if q <= stop {
                self.at[start + q - p] - base
            } else {
                self.at[q] + rest
            }
        }
    }
}

/// 断行动态规划的结果
pub struct Broken {
    /// 每行的 [起, 止) 台号
    pub cuts: Vec<[u32; 2]>,
    pub cost: Vec<f64>,
    pub prev: Vec<i32>,
    pub s: usize,
    pub bound: f64,
}

/// breakRows(I, W, bays, cache)：全局断行（动态规划），返回每行的 [起, 止) 台号，连同 dp 的 cost、prev、S。
/// 行号状态：0..nb−1 是第几行，nb 是第 nb 行及以后（都按 W）；没有站位、各行间距也一样时只有一个状态。cache（dp 和 P0）：q ≤ P0 的 cost、prev 直接抄，
/// 外层从还够得着 P0 的那台起（从 P0 往前累加 pitch 当宽度下界，几套几何时取最窄的）。JS 里抄的前缀和从头算的一样：铺到 q ≤ P0 的行只含前 P0 台，
/// 这些台没变；从更早的台起的行宽度下界已经超过 W（trailing、空列都不小于 0），够不着 P0 以后。
///
/// full 时整张表都算（同 JS）。不然只算代价不超过上界 bound 的格子：每行的代价都不小于 0，代价超过 bound 的格子不会在总代价不超过
/// bound 的排法里，不从它往后铺、往它那儿铺的也不记。这样代价不超过 bound 的格子（cost、prev，连同分时留谁）和整张表的一样，
/// 别的格子记的都比 bound 大；终点的代价不超过 bound，断行就和整张表的一样，超过了就放宽上界重来。
/// 抄前缀时上界用 dp 的那个（它的表只准到那儿）
pub fn break_rows(
    info: &SeqInfo,
    w: f64,
    bays: Option<&[Bay]>,
    cache: Option<(&Dp, usize)>,
    full: bool,
) -> Broken {
    let n = info.n;
    let bays_list = bays.unwrap_or(&[]);
    let nb = bays_list
        .iter()
        .map(|b| b.r as usize + 2)
        .max()
        .unwrap_or(0)
        .max(info.geo_at.len().saturating_sub(1));
    let s = nb + 1;
    let mut wr = vec![w; s];
    for b in bays_list {
        for r in [b.r as usize, b.r as usize + 1] {
            wr[r] -= BAY;
        }
    }
    let cells = (n + 1) * s;
    let (mut cost, mut prev) = (Vec::with_capacity(cells), Vec::with_capacity(cells));
    let mut bound = match cache {
        _ if full => f64::INFINITY,
        Some((dp, _)) => dp.bound,
        None => first_bound(info, &wr),
    };
    if let Some((dp, p0)) = cache.filter(|(dp, _)| dp.bound >= bound) {
        let m = (p0 + 1) * s;
        cost.extend_from_slice(&dp.cost[..m]);
        prev.extend_from_slice(&dp.prev[..m]);
        cost.resize(cells, f64::INFINITY);
        prev.resize(cells, -1);
        let mut acc = 0.0;
        let mut p_start = p0;
        for p in (0..p0).rev() {
            let k = info.grp[p] as usize;
            acc += match &info.geos[..] {
                [g] => g.pitch[k],
                gs => gs
                    .iter()
                    .fold(f64::INFINITY, |a, g| jsmath::min(a, g.pitch[k])),
            };
            if acc > w {
                break;
            }
            p_start = p;
        }
        fill(info, &wr, p_start, p0, bound, &mut cost, &mut prev);
    } else {
        cost.resize(cells, f64::INFINITY);
        prev.resize(cells, -1);
        cost[0] = 0.0;
        fill(info, &wr, 0, 0, bound, &mut cost, &mut prev);
    }
    // 终点：各行号状态里代价最小的（一样时取行号小的）
    let end = loop {
        let mut end = n * s;
        for r in 1..s {
            if cost[n * s + r] < cost[end] {
                end = n * s + r;
            }
        }
        if cost[end] <= bound {
            break end;
        }
        bound = if bound < 1e6 { bound * 4.0 } else { f64::INFINITY };
        cost.fill(f64::INFINITY);
        prev.fill(-1);
        cost[0] = 0.0;
        fill(info, &wr, 0, 0, bound, &mut cost, &mut prev);
    };
    let mut cuts = Vec::new();
    let mut at = end;
    while at >= s {
        let pv = prev[at];
        assert!(
            pv >= 0,
            "排版：断行到不了第 {} 台（行宽 {w} 或几何不是有限数？JS 这里排出乱的断行）",
            at / s
        );
        let pv = pv as usize;
        cuts.push([(pv / s) as u32, (at / s) as u32]);
        at = pv;
    }
    cuts.reverse();
    Broken {
        cuts,
        cost,
        prev,
        s,
        bound,
    }
}

/// 从头断行时先拿多大的上界试：行数最少和多一行时，空列匀到各行的代价取小的，再给参差和断开的组留余量。
/// 只影响快慢：小了要重来，大了多算几格
fn first_bound(info: &SeqInfo, wr: &[f64]) -> f64 {
    let geo = info.geo(usize::MAX);
    let total: f64 = (0..info.us.len())
        .filter(|&k| info.stop[k] > info.start[k])
        .map(|k| {
            let m = (info.stop[k] - info.start[k]) as f64;
            geo.trail[k] + m * geo.pitch[k] + ((m - 1.0) / geo.cap[k]).floor() * geo.chunk[k]
        })
        .sum();
    let last = wr[wr.len() - 1];
    let (mut rows, mut room) = (0usize, 0.0);
    while room < total && rows < info.n {
        room += wr.get(rows).copied().unwrap_or(last);
        rows += 1;
    }
    let r = rows as f64;
    let even = |slack: f64, r: f64| slack * slack / r;
    let more = room + wr.get(rows).copied().unwrap_or(last);
    let least = jsmath::min(even(room - total, r), even(more - total, r + 1.0));
    2.0 * least + 24.0 * r + 100.0
}

/// 填断行的表：第 p_start 台起，每台、每个行号状态各铺一行，更新铺得到的格子。第 copied 台以前的格子已经是对的，不碰。
/// 按 p、r 递增更新，同分保留较早的起点。steady 时宽度查表（exact）或按单元分两层算，不然逐行调 scan_row 取模（relaxScan）
fn fill(
    info: &SeqInfo,
    wr: &[f64],
    p_start: usize,
    copied: usize,
    bound: f64,
    cost: &mut [f64],
    prev: &mut [i32],
) {
    let (n, s, grp) = (info.n, wr.len(), &info.grp);
    if p_start >= n {
        return;
    }
    let spans: Vec<Spans> = if info.steady && info.exact {
        (0..info.geos.len())
            .map(|gi| Spans::new(info, gi, p_start))
            .collect()
    } else {
        Vec::new()
    };
    // 每个行号状态的一行最远铺到第几台：起点往后挪，它只会往后挪
    let mut reach = vec![p_start; s];
    // 每台有哪几个行号状态写过（[起, 止)，抄来的当都写过）：一台多半只有一两个，不用每个都看
    let mut live = vec![(0u32, s as u32); n + 1];
    live[copied + 1..].fill((s as u32, 0));
    let mut widths = Vec::new();
    for p in p_start..n {
        let split = if p > 0 && grp[p] == grp[p - 1] {
            SPLIT_COST
        } else {
            0.0
        };
        let mut have = usize::MAX;
        for r in live[p].0 as usize..live[p].1 as usize {
            let c0 = cost[p * s + r];
            if c0 > bound || c0 == f64::INFINITY {
                continue;
            }
            let to = (r + 1).min(s - 1);
            let wt = wr[r];
            let from = (p * s + r) as i32;
            if !info.steady {
                live[p + 1..].fill((0, s as u32));
                relax_scan(info, p, wt, c0, split, cost, prev, s, to, from, r);
                continue;
            }
            // 铺到第 q 台、代价 c 的一条
            let put = |q: usize, c: f64| {
                let at = q * s + to;
                if c < cost[at] {
                    cost[at] = c;
                    prev[at] = from;
                    let l = &mut live[q];
                    *l = (l.0.min(to as u32), l.1.max(to as u32 + 1));
                }
            };
            let lo = p.max(copied);
            let gi = info.geo_index(r);
            if info.exact {
                let width = spans[gi].from(info, p);
                let mut q = reach[r].max(p);
                while q < n && width(q + 1) <= wt {
                    q += 1;
                }
                reach[r] = q;
                relax_back(p, q, lo, wt, c0, split, bound, width, put);
            } else {
                // 站位只会把可用宽度从 w 变小，用同一套几何的各行号状态取同一张宽度表的前缀即可（同一套的行是连着的，换了才重算）
                if have != gi {
                    have = gi;
                    widths.clear();
                    scan_widths(info, gi, p, wr[s - 1], |width| widths.push(width));
                }
                let q = p + widths.iter().take_while(|&&x| x <= wt).count();
                let width = |q: usize| widths[q - p - 1];
                relax_back(p, q, lo, wt, c0, split, bound, width, put);
            }
        }
    }
}

/// 从第 p 台起的一行最远放得下第 q 台：从那儿往回，铺到每一台（lo 以后的）各报一条代价。越往回空得越多，超过上界就不用再看。
/// 一台都放不下（q == p）时那一行照放一台
#[allow(clippy::too_many_arguments)]
#[inline(always)]
fn relax_back(
    p: usize,
    q: usize,
    lo: usize,
    wt: f64,
    c0: f64,
    split: f64,
    bound: f64,
    width: impl Fn(usize) -> f64,
    mut put: impl FnMut(usize, f64),
) {
    if q == p && lo == p {
        put(p + 1, c0 + split);
    }
    for q in (lo + 1..=q).rev() {
        let slack = wt - width(q);
        let c = c0 + slack * slack + split;
        if c > bound {
            break;
        }
        put(q, c);
    }
}

/// 枚举从 p 开始的一行（用第 gi 套几何），依次给出每个可选断点的累计宽度。第一台单独放不下时也报一次。
#[inline]
fn scan_widths(info: &SeqInfo, gi: usize, p: usize, wt: f64, mut visit: impl FnMut(f64)) {
    let n = info.n;
    let RowGeo {
        pitch,
        trail,
        chunk,
        gap,
        cap,
    } = &info.geos[gi];
    let (grp, stop) = (&info.grp, &info.stop);
    // 内联 scanRow：外层每个单元一次（换组：加 pitch、trailing + 缝，倒数计数置成 cap[k]），内层同单元的后面几台
    // （加 pitch，倒数到 0 再加 chunk）。没有台的单元（stop[k] < q）跳过，不算换组
    let mut width = 0.0;
    let mut last: Option<usize> = None;

    let mut q = p + 1; // 这一行铺到第 q 台为止（第 q − 1 台刚加上）
    let mut k = grp[p] as usize;
    'scan: while q <= n {
        let e = stop[k];
        if e < q {
            k += 1;
            continue;
        }
        let pk = pitch[k];
        let ck = cap[k];
        width += pk;
        let gapcol = match last {
            Some(l) if gap[k] || gap[l] => 1.0,
            _ => 0.0,
        };
        width += trail[k] + gapcol;
        last = Some(k);
        let mut left = ck;
        loop {
            if width > wt && q > p + 1 {
                break 'scan;
            }
            visit(width);
            if width > wt {
                break 'scan;
            }
            q += 1;
            if q > e {
                break;
            }
            width += pk;
            left -= 1.0;
            if left == 0.0 {
                width += chunk[k];
                left = ck;
            }
        }
        k += 1;
    }
}

/// relaxScan：cap 里有正整数和 +Infinity 以外的值（防万一）时，从第 p 台起的一行照旧用 scan_row 的取模扫
#[allow(clippy::too_many_arguments)]
fn relax_scan(
    info: &SeqInfo,
    p: usize,
    wt: f64,
    c0: f64,
    split: f64,
    cost: &mut [f64],
    prev: &mut [i32],
    s: usize,
    to: usize,
    from: i32,
    t: usize,
) {
    scan_row(info, p, info.n, wt, t, |q, slack| {
        let c = c0 + slack * slack + split;
        let at = q * s + to;
        if c < cost[at] {
            cost[at] = c;
            prev[at] = from;
        }
    });
}

/// breakWindow(I, W, bays, P0, P1, r0, m)：窗口里断行（局部重排用）：第 P0..P1 台正好排成 m 行（第 r0 行起，目标宽度按行号），
/// 代价同全局。排不下返回 None
pub fn break_window(
    info: &SeqInfo,
    w: f64,
    bays: Option<&[Bay]>,
    p0: usize,
    p1: usize,
    r0: usize,
    m: usize,
) -> Option<Vec<[u32; 2]>> {
    let l = p1 - p0;
    let mut cost = vec![f64::INFINITY; (l + 1) * (m + 1)];
    let mut prev = vec![-1i64; (l + 1) * (m + 1)];
    cost[0] = 0.0;
    for i in 0..l {
        let p = p0 + i;
        let split = if p > 0 && info.grp[p] == info.grp[p - 1] {
            SPLIT_COST
        } else {
            0.0
        };
        for j in 0..m {
            let c0 = cost[i * (m + 1) + j];
            if c0 == f64::INFINITY {
                continue;
            }
            let t = r0 + j;
            scan_row(info, p, p1, row_target(w, bays, t), t, |q, slack| {
                let c = c0 + slack * slack + split;
                let at = (q - p0) * (m + 1) + j + 1;
                if c < cost[at] {
                    cost[at] = c;
                    prev[at] = (i * (m + 1) + j) as i64;
                }
            });
        }
    }
    let mut at = l * (m + 1) + m;
    if cost[at] == f64::INFINITY {
        return None;
    }
    let mut cuts = Vec::with_capacity(m);
    while at > 0 {
        let pv = prev[at];
        assert!(pv >= 0, "breakWindow：断行接不上");
        let pv = pv as usize;
        cuts.push([(p0 + pv / (m + 1)) as u32, (p0 + at / (m + 1)) as u32]);
        at = pv;
    }
    cuts.reverse();
    Some(cuts)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn shared_widths_match_per_row_scan() {
        // 取模路径仍逐行算宽度。两者要在重叠站位、超宽首台、供电缝、空单元、各行几何不同和跨缓存边界时完全一致。
        let wide = RowGeo {
            gap: vec![true, false, false, true],
            cap: vec![2., 1., f64::INFINITY, 1.],
            pitch: vec![4., 3., 3., 4.],
            trail: vec![1., 0., 0., 1.],
            chunk: vec![2., 0., 0., 2.],
        };
        let mut tight = wide.clone();
        tight.pitch = vec![3., 3., 3., 4.];
        tight.trail = vec![0., 0., 0., 1.];
        check_widths(vec![wide.clone()], vec![]);
        check_widths(vec![tight.clone(), wide.clone()], vec![0, 0, 1]);
        check_widths(vec![wide, tight], vec![0, 0, 0, 1]);
    }

    fn check_widths(geos: Vec<RowGeo>, geo_at: Vec<u32>) {
        let mut info = SeqInfo {
            us: vec![0, 1, 2, 3],
            gs: vec![0, 1, 2, 3],
            geos,
            geo_at,
            start: vec![0, 4, 4, 7],
            stop: vec![4, 4, 7, 10],
            n: 10,
            grp: vec![0, 0, 0, 0, 2, 2, 2, 3, 3, 3],
            exact: true,
            steady: true,
        };
        let bays = [
            Bay { r: 0, left: true },
            Bay { r: 1, left: false },
            Bay { r: 1, left: true },
        ];
        for count in 0..=bays.len() {
            let bs = Some(&bays[..count]);
            for w in [4., 5., 9., 16., 24., 28.5, 36., 68.] {
                (info.steady, info.exact) = (false, true);
                let want = break_rows(&info, w, bs, None, true);
                let dp_of = |b: &Broken| Dp {
                    cost: b.cost.clone(),
                    prev: b.prev.clone(),
                    bound: b.bound,
                    s: b.s,
                    n: info.n,
                    w,
                    bays: bs.map(<[Bay]>::to_vec),
                    gaps: None,
                    seq: info.us.clone(),
                    reused: 0,
                };
                let dp = dp_of(&want);
                info.steady = true;
                for exact in [false, true] {
                    info.exact = exact;
                    let part = dp_of(&break_rows(&info, w, bs, None, false));
                    for p in 0..=info.n {
                        let got = break_rows(&info, w, bs, (p > 0).then_some((&dp, p)), true);
                        assert_eq!((&got.cuts, &got.prev, got.s), (&want.cuts, &dp.prev, dp.s));
                        assert!(
                            same_up_to(&got, &want, f64::INFINITY),
                            "w={w}, bays={count}, p={p}, exact={exact}"
                        );
                        // 只算用得着的格子：断行一样，代价不超过上界的格子一样，别的都记得比上界大
                        let got = break_rows(&info, w, bs, (p > 0).then_some((&part, p)), false);
                        assert_eq!(got.cuts, want.cuts);
                        assert!(
                            same_up_to(&got, &want, got.bound),
                            "只算用得着的：w={w}, bays={count}, p={p}, exact={exact}"
                        );
                    }
                }
            }
        }
    }

    /// 代价不超过 bound 的格子 cost、prev 都一样，别的格子都比 bound 大
    fn same_up_to(got: &Broken, want: &Broken, bound: f64) -> bool {
        (0..want.cost.len()).all(|i| {
            if want.cost[i] <= bound {
                got.cost[i].to_bits() == want.cost[i].to_bits() && got.prev[i] == want.prev[i]
            } else {
                got.cost[i] > bound
            }
        })
    }
}
