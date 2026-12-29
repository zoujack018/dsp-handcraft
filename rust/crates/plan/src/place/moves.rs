//! 主干内核的邻域（place.js 的 maxPad、blocksOfGroup、rowsWidth、neighborStreets、mergeRows、newId、removeBlock、
//! neighbor、neighborRows）。抽随机数的先后、次数一次不差地照抄 JS（rand 是调用方给的 rand()）。
//!
//! 和 JS 不一样的地方：
//! - JS 的 lastMove 是模块级变量，这里 [`neighbor`] 把这一步真正执行的动作当返回值交回去（退到别的动作时是最后执行的那个，同 JS）。
//! - 排序（mergeRows 按宽度、neighborStreets 按列号）用 Rust 的稳定排序，比较照 JS 的 `a - b`；只在出现 NaN 时可能和 V8 排得不一样
//!   （NaN 排最后；-0 和 0 算相等，同 JS）。
//! - JS 查不到块、组时抛 TypeError；这里假定排法已经查过（search.rs 的 check_state：行里的块都在 blocks 里、组都在图里、至少一块），
//!   邻域的动作只会造出同样合规的排法。
use std::cell::OnceCell;
use std::cmp::Ordering;

use model::golden::fast::IndexMap;
use model::{Block, Dict, Graph, Group, SearchState};

use crate::caps::BlockCaps;

/// 这一步真正执行的是哪种动作（JS 的 lastMove，只给动作的账用）
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Move {
    /// 整排并行
    MergeRows,
    /// 改空列
    Pad,
    /// 拆块
    Split,
    /// 合块
    Merge,
    /// 挪一台
    Shift,
    /// 辅路
    Streets,
    /// neighborRows：挪块到别行
    RowMove,
    /// 交换两块
    Swap,
    /// 整行镜像
    Mirror,
    /// 交换两行
    SwapRows,
}

impl Move {
    /// JS 里的名字
    pub fn as_str(self) -> &'static str {
        match self {
            Move::MergeRows => "mergeRows",
            Move::Pad => "pad",
            Move::Split => "split",
            Move::Merge => "merge",
            Move::Shift => "shift",
            Move::Streets => "streets",
            Move::RowMove => "rowMove",
            Move::Swap => "swap",
            Move::Mirror => "mirror",
            Move::SwapRows => "swapRows",
        }
    }
}

/// 改空列、拆块、合块、挪一台四种动作的累计占比（MOVE_MIX_DEFAULT）：14% / 12% / 8% / 10%，剩下的给 neighborRows
pub const MOVE_MIX_DEFAULT: [f64; 4] = [0.14, 0.26, 0.34, 0.44];

/// 保留 search.rs 的调用签名。旧键在 search_setup 中已拒绝，搜索只用固定配比。
pub fn move_mix(_: Option<&str>) -> Option<[f64; 4]> {
    None
}

/// JS 的真假（undefined、null、0、NaN 是假）
pub(crate) fn truthy(v: Option<f64>) -> bool {
    matches!(v, Some(x) if x != 0.0 && !x.is_nan())
}

/// Math.floor(rand() * n)：n 个里挑一个的下标
fn pick_index(rand: &mut impl FnMut() -> f64, n: usize) -> usize {
    (rand() * n as f64).floor() as usize
}

/// 排序用的键：照 JS 的 `a - b` 比，-0 当 0；NaN 排最后（JS 碰到 NaN 的比较不自洽，这里定一个）
pub(crate) fn num_order(a: f64, b: f64) -> Ordering {
    let k = |x: f64| if x.is_nan() { f64::INFINITY } else { x + 0.0 };
    match k(a).partial_cmp(&k(b)) {
        Some(o) => o,
        None => Ordering::Equal,
    }
    .then_with(|| a.is_nan().cmp(&b.is_nan()))
}

/// 排法的块表（place.js 里一直是对象；check_state 查过）
pub(crate) fn blocks_of(st: &SearchState) -> &Dict<Block> {
    st.blocks.as_ref().expect("排法的 blocks 查过不是 null")
}

/// JS 的 `st.blocks[bid]`（块在不在查过）
fn blk<'b>(blocks: &'b Dict<Block>, bid: &str) -> &'b Block {
    blocks.get(bid).expect("块在 blocks 里（查过）")
}

/// 块所在的组
pub(crate) fn group_of<'g>(graph: &'g Graph, st: &SearchState, bid: &str) -> &'g Group {
    let b = blocks_of(st)
        .get(bid)
        .expect("行里的块在 blocks 里（查过）");
    graph.group_by_id(&b.gid).expect("块的组在图里（查过）")
}

/// JS 的 `st.pads[bid] || 0`
pub(crate) fn pad_of(st: &SearchState, bid: &str) -> f64 {
    match st.pads.get(bid) {
        Some(&v) if v != 0.0 && !v.is_nan() => v,
        _ => 0.0,
    }
}

/// compact：去掉空行
pub(crate) fn compact(rows: Vec<Vec<String>>) -> Vec<Vec<String>> {
    rows.into_iter().filter(|r| !r.is_empty()).collect()
}

/// maxPad：每个块最多空出的列数，min(3, 工厂间距 - 1)
fn max_pad(graph: &Graph, st: &SearchState, bid: &str) -> f64 {
    jsmath::min(3.0, group_of(graph, st, bid).pitch - 1.0)
}

/// maxBlocks：一个组最多拆成几块。限宽时按宽度放开；给了 caps 时至少放到 ⌈台数 ÷ 每块最多几台⌉ + 1
pub(crate) fn max_blocks(
    graph: &Graph,
    gid: &str,
    usable: Option<f64>,
    caps: Option<&BlockCaps>,
) -> f64 {
    let g = graph.group_by_id(gid).expect("块的组在图里（查过）");
    let m = match usable {
        Some(u) if truthy(Some(u)) => jsmath::max(3.0, (g.width / u).ceil() + 1.0),
        _ => 3.0,
    };
    match caps.and_then(|c| c.get(gid)) {
        Some(cap) if truthy(Some(cap)) => jsmath::max(m, (g.count / cap).ceil() + 1.0),
        _ => m,
    }
}

/// 一张排法上挑块用的几样：退火里一张排法要试几十步，换了排法才重算
pub struct Spot {
    /// 和惩罚有关的块（布局的 hot），没有惩罚时是空的
    pub hot: Vec<String>,
    /// 它们在哪几格（第几行、第几个），从下到上、从左到右
    hot_at: OnceCell<Vec<(usize, usize)>>,
    /// 拆得开的块在哪几格
    split: OnceCell<Vec<(usize, usize)>>,
    /// blocksOfGroup 里有两块以上的组，各是 blocks 里第几个（都照 blocks 的先后）
    multi: OnceCell<Vec<Vec<usize>>>,
    /// 各行各块的起点（列），每行末尾多一个行尾
    starts: OnceCell<Vec<Vec<f64>>>,
}

impl Spot {
    pub fn new(hot: Vec<String>) -> Self {
        Spot {
            hot,
            hot_at: OnceCell::new(),
            split: OnceCell::new(),
            multi: OnceCell::new(),
            starts: OnceCell::new(),
        }
    }

    fn starts(&self, graph: &Graph, st: &SearchState) -> &[Vec<f64>] {
        self.starts.get_or_init(|| (0..st.rows.len()).map(|r| starts(graph, st, r)).collect())
    }

    fn hot_at(&self, st: &SearchState) -> &[(usize, usize)] {
        self.hot_at.get_or_init(|| match self.hot[..] {
            [] => Vec::new(),
            _ => cells(&st.rows)
                .filter(|&(ri, gi)| self.hot.contains(&st.rows[ri][gi]))
                .collect(),
        })
    }

    fn split(
        &self,
        graph: &Graph,
        st: &SearchState,
        usable: Option<f64>,
        caps: Option<&BlockCaps>,
    ) -> &[(usize, usize)] {
        self.split.get_or_init(|| {
            let blocks = blocks_of(st);
            // 组号 → 有几块、最多拆成几块
            let mut by_g: IndexMap<&str, (f64, f64)> = IndexMap::default();
            for b in blocks.values() {
                let new = || (0.0, max_blocks(graph, &b.gid, usable, caps));
                by_g.entry(b.gid.as_str()).or_insert_with(new).0 += 1.0;
            }
            cells(&st.rows)
                .filter(|&(ri, gi)| {
                    let b = blk(blocks, &st.rows[ri][gi]);
                    let (n, most) = by_g[b.gid.as_str()];
                    b.n >= 2.0 && n < most
                })
                .collect()
        })
    }

    fn multi(&self, st: &SearchState) -> &[Vec<usize>] {
        self.multi.get_or_init(|| {
            let mut by_g: IndexMap<&str, Vec<usize>> = IndexMap::default();
            for (i, b) in blocks_of(st).values().enumerate() {
                by_g.entry(b.gid.as_str()).or_default().push(i);
            }
            by_g.into_values().filter(|l| l.len() >= 2).collect()
        })
    }
}

/// 各行的格子（第几行、第几个），从下到上、从左到右
fn cells(rows: &[Vec<String>]) -> impl Iterator<Item = (usize, usize)> + '_ {
    rows.iter()
        .enumerate()
        .flat_map(|(ri, r)| (0..r.len()).map(move |gi| (ri, gi)))
}

/// 随机一格。和惩罚有关的块有一半的时候只在它们里头挑（JS 的 pickFrom、pick）
fn pick_cell(
    rows: &[Vec<String>],
    hot: &[(usize, usize)],
    rand: &mut impl FnMut() -> f64,
) -> (usize, usize) {
    if !hot.is_empty() && rand() < 0.5 {
        return hot[pick_index(rand, hot.len())];
    }
    let mut k = pick_index(rand, rows.iter().map(Vec::len).sum());
    for (ri, r) in rows.iter().enumerate() {
        if k < r.len() {
            return (ri, k);
        }
        k -= r.len();
    }
    unreachable!("行里至少有一块（查过）")
}

/// 一行的列数：块的台数 × 间距 + 尾巴 + 空列，同 JS 从左往右加
fn width_of(graph: &Graph, st: &SearchState, row: &[String]) -> f64 {
    let blocks = blocks_of(st);
    row.iter().fold(0.0, |a, bid| {
        let g = group_of(graph, st, bid);
        a + blocks.get(bid.as_str()).expect("查过").n * g.pitch + g.trailing + pad_of(st, bid)
    })
}

/// rowsWidth：生产区最宽那一行的列数（不算辅路），至少 1
pub(crate) fn rows_width(graph: &Graph, st: &SearchState) -> f64 {
    st.rows
        .iter()
        .fold(1.0, |a, r| jsmath::max(a, width_of(graph, st, r)))
}

/// 照 st 抄一份进 next（借它原来的内存：退火每步都要抄一份，多半抄完就扔）
fn copy_into(next: &mut SearchState, st: &SearchState) {
    next.rows.clone_from(&st.rows);
    next.pads.clone_from(&st.pads);
    next.blocks.clone_from(&st.blocks);
    next.streets.clone_from(&st.streets);
    next.extra.clone_from(&st.extra);
}

/// neighborStreets：辅路加一条、去一条或左右挪一挪（最多 4 条），去重、从小到大排
fn neighbor_streets(graph: &Graph, st: &SearchState, rand: &mut impl FnMut() -> f64) -> Vec<f64> {
    let mut cur: Vec<f64> = st.streets().to_vec();
    let w = rows_width(graph, st);
    let v = rand();
    if cur.is_empty() || (v < 0.4 && cur.len() < 4) {
        cur.push(2.0 + (rand() * jsmath::max(1.0, w - 4.0)).floor());
    } else if v < 0.7 {
        let i = pick_index(rand, cur.len());
        cur.remove(i);
    } else {
        let i = pick_index(rand, cur.len());
        let sign = if rand() < 0.5 { -1.0 } else { 1.0 };
        let d = 1.0 + (rand() * 4.0).floor();
        cur[i] = jsmath::max(1.0, cur[i] + sign * d);
    }
    // [...new Set(cur)]：SameValueZero 去重（NaN 等于 NaN、-0 等于 0），留第一次出现的
    let mut out: Vec<f64> = Vec::with_capacity(cur.len());
    for v in cur {
        if !out.iter().any(|&x| x == v || (x.is_nan() && v.is_nan())) {
            out.push(v);
        }
    }
    out.sort_by(|a, b| num_order(*a, *b));
    out
}

/// mergeRows：挑两排，合起来不超过最宽的一排（限宽时不超过可用宽度）就并成一排（改 next 的行，它和 st 一样）；优先挑窄的排。
/// 挑不出来时 false（随机数照样抽掉了）
fn merge_rows(
    graph: &Graph,
    st: &SearchState,
    next: &mut SearchState,
    rand: &mut impl FnMut() -> f64,
    usable: Option<f64>,
) -> bool {
    let ws: Vec<f64> = st.rows.iter().map(|r| width_of(graph, st, r)).collect();
    // usable ?? Math.max(...ws)
    let cap =
        usable.unwrap_or_else(|| ws.iter().fold(f64::NEG_INFINITY, |a, &w| jsmath::max(a, w)));
    let mut order: Vec<(f64, usize)> = ws.iter().enumerate().map(|(i, &w)| (w, i)).collect();
    order.sort_by(|a, b| num_order(a.0, b.0));
    let a = order[pick_index(rand, order.len().min(4))];
    let fits: Vec<(f64, usize)> = order
        .iter()
        .copied()
        .filter(|o| o.1 != a.1 && o.0 + a.0 <= cap)
        .collect();
    if fits.is_empty() {
        return false;
    }
    let b = fits[pick_index(rand, fits.len())];
    let rows = &mut next.rows;
    let mut moved = std::mem::take(&mut rows[a.1]);
    if rand() < 0.5 {
        rows[b.1].append(&mut moved);
    } else {
        moved.append(&mut rows[b.1]);
        rows[b.1] = moved;
    }
    rows.retain(|r| !r.is_empty());
    true
}

/// newId：组号~随机的 36 进制数（拆块时新块的 ID）
fn new_id(gid: &str, rand: &mut impl FnMut() -> f64) -> String {
    let x = (rand() * 2f64.powi(31)).floor();
    format!("{gid}~{}", jsmath::int_to_string_radix(x, 36))
}

/// removeBlock：行里、块表、空列表里都去掉这一块（空了的行去掉）
fn remove_block(st: &mut SearchState, bid: &str) {
    for r in &mut st.rows {
        r.retain(|x| x != bid);
    }
    st.rows.retain(|r| !r.is_empty());
    st.blocks.as_mut().expect("查过").remove(bid);
    st.pads.remove(bid);
}

/// neighbor：主干内核的一步邻域。spot 是 st 上挑块用的几样（有惩罚时一半的动作挑和惩罚有关的块下手），caps 是每块最多几台
/// （拆块上限按它放开；cap_moves 时合并、挪台也不让超），mix 是改空列、拆块、合块、挪一台四种动作的累计占比（None 照默认）。
/// next 是拿来装结果的（里头原来的东西不要了）。返回新的排法和这一步真正执行的动作。不改交来的排法
#[allow(clippy::too_many_arguments)]
pub fn neighbor(
    graph: &Graph,
    st: &SearchState,
    spot: &Spot,
    mut next: SearchState,
    rand: &mut impl FnMut() -> f64,
    usable: Option<f64>,
    streets: bool,
    caps: Option<&BlockCaps>,
    cap_moves: bool,
    mix: Option<&[f64; 4]>,
) -> (SearchState, Move) {
    copy_into(&mut next, st);
    let [m_pad, m_split, m_merge, m_shift] = *mix.unwrap_or(&MOVE_MIX_DEFAULT);
    let hot = spot.hot_at(st);
    let mut u = rand();
    if streets {
        // 辅路：加一条、去一条或左右挪一挪（最多 4 条）
        if u < 0.06 {
            next.streets = Some(neighbor_streets(graph, st, rand));
            return (next, Move::Streets);
        }
        u = (u - 0.06) / 0.94; // 其余的动作按原来的比例分
    }
    // 并行：把一排整排并进另一排（合起来放得下时）
    if u < 0.05 && st.rows.len() > 1 && merge_rows(graph, st, &mut next, rand, usable) {
        return (next, Move::MergeRows);
    }
    u = (u - 0.05) / 0.95;
    let blocks = blocks_of(st);
    if u < m_pad {
        // 改一个块左边的空列数
        let (ri, gi) = pick_cell(&st.rows, hot, rand);
        let bid = &st.rows[ri][gi];
        let v = (rand() * (max_pad(graph, st, bid) + 1.0)).floor();
        if v != 0.0 && !v.is_nan() {
            next.pads.insert(bid.as_str(), v);
        } else {
            next.pads.remove(bid);
        }
        return (next, Move::Pad);
    }
    // 下面几种动作里能动手的块：没有就改挪行
    let moved = if u < m_split {
        split_block(graph, st, spot, &mut next, rand, usable, caps).then_some(Move::Split)
    } else if u < m_shift {
        let multi = spot.multi(st);
        let bid = |i: usize| blocks.as_map().get_index(i).expect("刚数的").0.as_str();
        let n = |i: usize| blocks.as_map()[i].n;
        let cap = |i: usize| caps.and_then(|c| c.get(&blocks.as_map()[i].gid));
        if multi.is_empty() {
            None
        } else if u < m_merge {
            // 合并同组的两块
            let list = &multi[pick_index(rand, multi.len())];
            let i = pick_index(rand, list.len());
            let mut j = pick_index(rand, list.len() - 1);
            if j >= i {
                j += 1;
            }
            let (keep, gone) = (list[i], list[j]);
            let sum = n(keep) + n(gone);
            // 合起来超运力就不合，换成换行
            if cap_moves && cap(keep).is_some_and(|cap| sum > cap) {
                None
            } else {
                remove_block(&mut next, bid(gone));
                set_count(&mut next, bid(keep), sum);
                Some(Move::Merge)
            }
        } else {
            // 同组两块之间挪一台
            let list = &multi[pick_index(rand, multi.len())];
            let from: Vec<usize> = list.iter().copied().filter(|&b| n(b) >= 2.0).collect();
            if from.is_empty() {
                None
            } else {
                let a = from[pick_index(rand, from.len())];
                let others: Vec<usize> = list.iter().copied().filter(|&x| x != a).collect();
                let b = others[pick_index(rand, others.len())];
                // 同上：挪过去就超运力的不挪
                if cap_moves && cap(b).is_some_and(|cap| n(b) + 1.0 > cap) {
                    None
                } else {
                    set_count(&mut next, bid(a), n(a) - 1.0);
                    set_count(&mut next, bid(b), n(b) + 1.0);
                    Some(Move::Shift)
                }
            }
        }
    } else {
        None
    };
    let mv = moved.unwrap_or_else(|| neighbor_rows(&mut next.rows, rand, hot));
    (next, mv)
}

/// 改一块的台数
fn set_count(st: &mut SearchState, bid: &str, n: f64) {
    let blocks = st.blocks.as_mut().expect("查过");
    blocks.get_mut(bid).expect("块在 blocks 里（查过）").n = n;
}

/// 拆块：切下一部分，优先放到相邻行。没有拆得开的块时 false
fn split_block(
    graph: &Graph,
    st: &SearchState,
    spot: &Spot,
    next: &mut SearchState,
    rand: &mut impl FnMut() -> f64,
    usable: Option<f64>,
    caps: Option<&BlockCaps>,
) -> bool {
    let cand = spot.split(graph, st, usable, caps);
    if cand.is_empty() {
        return false;
    }
    // 同 pick_cell，在拆得开的里头挑
    let hot: Vec<(usize, usize)> = cand
        .iter()
        .copied()
        .filter(|x| spot.hot_at(st).contains(x))
        .collect();
    let list = if !hot.is_empty() && rand() < 0.5 {
        &hot
    } else {
        cand
    };
    let (ri, gi) = list[pick_index(rand, list.len())];
    let bid = &st.rows[ri][gi];
    let blocks = blocks_of(st);
    let b = blk(blocks, bid);
    let k = 1.0 + (rand() * (b.n - 1.0)).floor();
    let mut nid = new_id(&b.gid, rand);
    // 接着上一段的图退火、种子又一样时会抽到图里已有的号
    while blocks.contains_key(nid.as_str()) {
        nid = new_id(&b.gid, rand);
    }
    set_count(next, bid, b.n - k);
    let nb = Block {
        gid: b.gid.clone(),
        n: k,
    };
    next.blocks.as_mut().expect("查过").insert(nid.clone(), nb);
    let rows = &mut next.rows;
    if rand() < 0.3 {
        let at = gi + if rand() < 0.5 { 0 } else { 1 };
        rows[ri].insert(at, nid);
    } else {
        let r = ri as i64;
        let last = (rand() * (rows.len() + 2) as f64).floor() as i64 - 1;
        let near = [r - 1, r + 1, r - 1, r + 1, last];
        let t = near[pick_index(rand, near.len())];
        if t < 0 {
            rows.insert(0, vec![nid]);
        } else if t as usize >= rows.len() {
            rows.push(vec![nid]);
        } else {
            let t = t as usize;
            let at = pick_index(rand, rows[t].len() + 1);
            rows[t].insert(at, nid);
        }
    }
    true
}

/// neighborRows：挪块到别行（可能新开一行）、交换两块、整行镜像、交换两行。hot 是和惩罚有关的块在哪几格
fn neighbor_rows(
    rows: &mut Vec<Vec<String>>,
    rand: &mut impl FnMut() -> f64,
    hot: &[(usize, usize)],
) -> Move {
    let u = rand();
    if u < 0.45 {
        // 把一个块挪到另一行（可能新开一行）的任意位置
        let (ri, gi) = pick_cell(rows, hot, rand);
        let gid = rows[ri].remove(gi);
        let k = pick_index(rand, rows.len() + 1);
        if rand() < 0.2 || k == rows.len() {
            rows.insert(k, vec![gid]);
        } else {
            let at = pick_index(rand, rows[k].len() + 1);
            rows[k].insert(at, gid);
        }
        rows.retain(|r| !r.is_empty());
        Move::RowMove
    } else if u < 0.85 {
        // 交换任意两个块
        let a = pick_cell(rows, hot, rand);
        let b = pick_cell(rows, hot, rand);
        if a != b {
            let x = std::mem::take(&mut rows[a.0][a.1]);
            let y = std::mem::replace(&mut rows[b.0][b.1], x);
            rows[a.0][a.1] = y;
        }
        Move::Swap
    } else if u < 0.95 {
        // 整行镜像
        let ri = pick_index(rand, rows.len());
        rows[ri].reverse();
        Move::Mirror
    } else {
        // 交换两行
        let a = pick_index(rand, rows.len());
        let b = pick_index(rand, rows.len());
        rows.swap(a, b);
        Move::SwapRows
    }
}

/// 一行从左往右各块的起点（列，不算辅路）：同 positions.rs 的 place，量过排不紧的行（loose）照排紧的算，差几列不要紧
fn starts(graph: &Graph, st: &SearchState, r: usize) -> Vec<f64> {
    let blocks = blocks_of(st);
    let (mut x, mut prev) = (0.0, None::<&Group>);
    let mut out = Vec::with_capacity(st.rows[r].len() + 1);
    for bid in &st.rows[r] {
        let b = blk(blocks, bid);
        let mut g = graph.group_by_id(&b.gid).expect("块的组在图里（查过）");
        if graph.row_side.is_some() {
            g = graph.group(graph.row_geo(graph.by_id[b.gid.as_str()], graph.row_from_line(r, st.rows.len())));
        }
        let least = match (prev.and_then(|p| p.lat_r.map(|l| (p, l))), g.lat_l) {
            (Some((p, r)), Some(l)) => (r + l - (p.pitch + p.trailing - p.center + g.center) - 1e-6).ceil(),
            _ => 0.0,
        };
        x += jsmath::max(least, pad_of(st, bid));
        out.push(x);
        x += b.n * g.pitch + g.trailing;
        prev = Some(g);
    }
    out.push(x);
    out
}

/// 一步动作以后让右边没动过的块留在原地。一行里插一块、抽一块、换两块，照排法的写法右边整段都跟着平移，上下两行原来对好的全错开；
/// 行有几百格宽时几乎没有动作能接受。这里把每行里动过的地方右边第一块的空列改成「补到原来的位置」：腾出来的先空着，挤进来的先吃掉空着的，不够才往右推。
/// stay 为假时照旧平移，只把挪走的块原来带着的大空列去掉
pub fn hold_right(graph: &Graph, old: &SearchState, next: &mut SearchState, stay: bool) {
    fn set(next: &mut SearchState, bid: &str, pad: f64) {
        if pad > 0.0 {
            next.pads.insert(bid, jsmath::min(pad, 9999.0));
        } else {
            next.pads.remove(bid);
        }
    }
    let same = |next: &SearchState, bid: &str| match (blocks_of(old).get(bid), blocks_of(next).get(bid)) {
        (Some(a), Some(b)) => a.n == b.n && a.gid == b.gid,
        _ => false,
    };
    for r in 0..next.rows.len() {
        let b = next.rows[r].clone();
        let Some(o) = old.rows.iter().position(|row| row.last() == b.last() || row.first() == b.first()) else { continue };
        let a = &old.rows[o];
        // 从右往左数、从左往右数，两行一样的各有几块；中间是动过的
        let tail = a.iter().rev().zip(b.iter().rev()).take_while(|(x, y)| x == y && same(next, x)).count();
        let short = a.len().min(b.len()) - tail;
        let head = a.iter().zip(&b).take(short).take_while(|(x, y)| x == y && same(next, x)).count();
        let (ma, mb) = (&a[head..a.len() - tail], &b[head..b.len() - tail]);
        let keep = if ma.is_empty() && mb.is_empty() {
            // 只改了空列：从改过的那块右边起算没动过
            match (1..=tail).find(|&i| pad_of(old, &a[a.len() - i]) != pad_of(next, &b[b.len() - i])) {
                Some(i) => i - 1,
                None => continue,
            }
        } else {
            for (i, bid) in mb.iter().enumerate() {
                if ma.len() == mb.len() {
                    if stay {
                        set(next, bid, pad_of(old, &ma[i])); // 一个换一个：放在原来那块的位置上
                    }
                } else if pad_of(next, bid) > 3.0 && !ma.contains(bid) {
                    set(next, bid, 0.0);
                }
            }
            tail
        };
        if !stay || keep == 0 {
            continue;
        }
        let (at0, at1) = (a.len() - keep, b.len() - keep);
        let (x0, x1) = (starts(graph, old, o)[at0], starts(graph, next, r)[at1]);
        let pad = pad_of(next, &b[at1]) + (x0 - x1).round();
        set(next, &b[at1], pad);
    }
}

/// 长行的一步邻域（routeOptions.near，跨线图的块用）：动作和 [`neighbor`] 一样，只是都在一处附近做——先挑一块（有毛病时多半挑毛病那几块），
/// 再在它左右 reach 列以内的几行里挑对象。一行几百格宽时，随便挑两块换个位置，十有八九风马牛不相及。
/// 动完右边没动过的块多半留在原地（[`hold_right`]）
#[allow(clippy::too_many_arguments)]
pub fn neighbor_near(
    graph: &Graph,
    st: &SearchState,
    spot: &Spot,
    mut next: SearchState,
    rand: &mut impl FnMut() -> f64,
    usable: Option<f64>,
    caps: Option<&BlockCaps>,
    cap_moves: bool,
) -> (SearchState, Move) {
    copy_into(&mut next, st);
    let xs = spot.starts(graph, st);
    let mid = |ri: usize, gi: usize| (xs[ri][gi] + xs[ri][gi + 1]) / 2.0;
    let blocks = blocks_of(st);
    // 从哪一块下手
    let pick = |list: &mut dyn Iterator<Item = (usize, usize)>, rand: &mut dyn FnMut() -> f64| {
        let list: Vec<(usize, usize)> = list.collect();
        (!list.is_empty()).then(|| list[((rand() * list.len() as f64).floor()) as usize])
    };
    let hot = spot.hot_at(st);
    let from_hot = if !hot.is_empty() && rand() < 0.7 { pick(&mut hot.iter().copied(), rand) } else { None };
    let Some((ri, gi)) = from_hot.or_else(|| pick(&mut cells(&st.rows), rand)) else {
        return (next, Move::Pad);
    };
    let bid = st.rows[ri][gi].clone();
    let b = blk(blocks, &bid).clone();
    let x = mid(ri, gi);
    // 左右看多远：30 到 480 列，对数均匀
    let reach = 30.0 * jsmath::pow(2.0, rand() * 4.0);
    let close: Vec<(usize, usize)> = cells(&st.rows)
        .filter(|&(r, g)| (r, g) != (ri, gi) && {
            let (a, b) = (xs[r][g], xs[r][g + 1]);
            jsmath::max(a - x, x - b) <= reach
        })
        .collect();
    // 第 r 行里离 x 最近的插入位置，偏一点也行
    let slot = |r: usize, rand: &mut dyn FnMut() -> f64| {
        let want = x + (rand() * 2.0 - 1.0) * reach * 0.5;
        let n = st.rows[r].len();
        (0..=n).min_by(|&g, &h| (xs[r][g] - want).abs().total_cmp(&(xs[r][h] - want).abs()))
    };
    let kin: Vec<(usize, usize)> = close.iter().copied().filter(|&(r, g)| blk(blocks, &st.rows[r][g]).gid == b.gid).collect();
    let cap = caps.and_then(|c| c.get(&b.gid));
    let u = rand();
    if u < 0.16 {
        // 改左边的空列：零到三列，或者在左右两边的空地里挪到哪算哪
        let right = st.rows[ri].get(gi + 1).map_or(0.0, |q| pad_of(st, q));
        let room = pad_of(st, &bid) + right;
        let most = max_pad(graph, st, &bid);
        let v = if room > most && rand() < 0.5 { (rand() * (room + 1.0)).floor() } else { (rand() * (most + 1.0)).floor() };
        if v > 0.0 {
            next.pads.insert(bid.as_str(), v);
        } else {
            next.pads.remove(&bid);
        }
        return (next, Move::Pad);
    }
    if u < 0.28 && b.n >= 2.0 {
        // 拆块：切下来的放到上一行、下一行或附近哪一行，对着它
        let same = blocks.values().filter(|q| q.gid == b.gid).count() as f64;
        if same < max_blocks(graph, &b.gid, usable, caps) {
            let k = 1.0 + (rand() * (b.n - 1.0)).floor();
            let mut nid = new_id(&b.gid, rand);
            while blocks.contains_key(nid.as_str()) {
                nid = new_id(&b.gid, rand);
            }
            let r = match (rand() * 5.0).floor() as usize {
                0 | 1 if ri > 0 => ri - 1,
                2 | 3 if ri + 1 < st.rows.len() => ri + 1,
                _ => pick_index(rand, st.rows.len()),
            };
            if let Some(at) = slot(r, rand) {
                set_count(&mut next, &bid, b.n - k);
                next.blocks.as_mut().expect("查过").insert(nid.clone(), Block { gid: b.gid.clone(), n: k });
                next.rows[r].insert(at, nid);
                return (next, Move::Split);
            }
        }
    }
    if u < 0.46 && !kin.is_empty() {
        let (r, g) = kin[pick_index(rand, kin.len())];
        let other = &st.rows[r][g];
        let n = blk(blocks, other).n;
        if u < 0.36 {
            // 合并同组的两块
            if !(cap_moves && cap.is_some_and(|c| b.n + n > c)) {
                next.rows[r].remove(g);
                next.rows.retain(|q| !q.is_empty());
                next.blocks.as_mut().expect("查过").remove(other);
                next.pads.remove(other);
                set_count(&mut next, &bid, b.n + n);
                return (next, Move::Merge);
            }
        } else if b.n >= 2.0 {
            // 挪几台过去：多半一台，偶尔几台
            let k = if rand() < 0.6 { 1.0 } else { 1.0 + (rand() * (b.n - 1.0)).floor() };
            if !(cap_moves && cap.is_some_and(|c| n + k > c)) {
                set_count(&mut next, &bid, b.n - k);
                set_count(&mut next, other, n + k);
                return (next, Move::Shift);
            }
        }
    }
    let v = rand();
    if v < 0.42 {
        // 挪到别行，对着原来的位置
        let r = pick_index(rand, st.rows.len());
        if let Some(mut at) = slot(r, rand) {
            if r == ri && at > gi {
                at -= 1;
            }
            next.rows[ri].remove(gi);
            next.rows[r].insert(at, bid);
            next.rows.retain(|q| !q.is_empty());
            return (next, Move::RowMove);
        }
    }
    if v < 0.85 && !close.is_empty() {
        let (r, g) = close[pick_index(rand, close.len())];
        next.rows[ri][gi] = st.rows[r][g].clone();
        next.rows[r][g] = bid;
        return (next, Move::Swap);
    }
    if v < 0.93 || st.rows.len() < 2 {
        // 这一行里挨着的几块倒过来
        let near: Vec<usize> = close.iter().filter(|c| c.0 == ri).map(|c| c.1).chain([gi]).collect();
        let (a, z) = (*near.iter().min().expect("有自己"), *near.iter().max().expect("有自己"));
        next.rows[ri][a..=z].reverse();
        return (next, Move::Mirror);
    }
    // 两行的这一截对换
    let r = (ri + 1 + pick_index(rand, st.rows.len() - 1)) % st.rows.len();
    let span = |q: usize| {
        let l: Vec<usize> = close.iter().filter(|c| c.0 == q).map(|c| c.1).chain((q == ri).then_some(gi)).collect();
        l.iter().min().copied().zip(l.iter().max().copied())
    };
    if let (Some((a, z)), Some((c, d))) = (span(ri), span(r)) {
        let one: Vec<String> = st.rows[ri][a..=z].to_vec();
        let two: Vec<String> = st.rows[r][c..=d].to_vec();
        next.rows[ri].splice(a..=z, two);
        next.rows[r].splice(c..=d, one);
        return (next, Move::SwapRows);
    }
    (next, Move::Pad)
}
