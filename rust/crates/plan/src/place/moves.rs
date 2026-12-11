//! 主干内核的邻域（place.js 的 maxPad、blocksOfGroup、rowsWidth、neighborStreets、mergeRows、newId、removeBlock、
//! neighbor（含 MOVE_MIX）、neighborRows）。抽随机数的先后、次数一次不差地照抄 JS（rand 是调用方给的 rand()）。
//!
//! 和 JS 不一样的地方：
//! - JS 的 lastMove 是模块级变量，这里 [`neighbor`] 把这一步真正执行的动作当返回值交回去（退到别的动作时是最后执行的那个，同 JS）。
//! - 排序（mergeRows 按宽度、neighborStreets 按列号）用 Rust 的稳定排序，比较照 JS 的 `a - b`；只在出现 NaN 时可能和 V8 排得不一样
//!   （NaN 排最后；-0 和 0 算相等，同 JS）。
//! - JS 查不到块、组时抛 TypeError；这里假定排法已经查过（search.rs 的 check_state：行里的块都在 blocks 里、组都在图里、至少一块），
//!   邻域的动作只会造出同样合规的排法。
use std::cmp::Ordering;

use indexmap::IndexMap;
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

/// MOVE_MIX[routeOptions.moveMix]：'a'、'b' 两种实验配比，别的（不写）是 None（照默认）
pub fn move_mix(name: Option<&str>) -> Option<[f64; 4]> {
    match name {
        Some("a") => Some([0.19, 0.31, 0.43, 0.6]),
        Some("b") => Some([0.24, 0.32, 0.48, 0.72]),
        _ => None,
    }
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

/// blocksOfGroup：组号 → 这组的块（照 blocks 的先后）
fn blocks_of_group(st: &SearchState) -> IndexMap<&str, Vec<&str>> {
    let mut m: IndexMap<&str, Vec<&str>> = IndexMap::new();
    for (bid, b) in blocks_of(st).iter() {
        m.entry(b.gid.as_str()).or_default().push(bid.as_str());
    }
    m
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

/// 换掉行，别的照抄（JS 的 `{ ...st, rows }`）
fn with_rows(st: &SearchState, rows: Vec<Vec<String>>) -> SearchState {
    SearchState {
        rows,
        pads: st.pads.clone(),
        blocks: st.blocks.clone(),
        streets: st.streets.clone(),
        extra: st.extra.clone(),
    }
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

/// mergeRows：挑两排，合起来不超过最宽的一排（限宽时不超过可用宽度）就并成一排；优先挑窄的排。挑不出来时 None（随机数照样抽掉了）
fn merge_rows(
    graph: &Graph,
    st: &SearchState,
    rand: &mut impl FnMut() -> f64,
    usable: Option<f64>,
) -> Option<SearchState> {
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
        return None;
    }
    let b = fits[pick_index(rand, fits.len())];
    let mut rows = st.rows.clone();
    let into = rows[b.1].clone();
    let moved = rows[a.1].clone();
    rows[b.1] = if rand() < 0.5 {
        [into, moved].concat()
    } else {
        [moved, into].concat()
    };
    rows.remove(a.1);
    Some(with_rows(st, compact(rows)))
}

/// newId：组号~随机的 36 进制数（拆块时新块的 ID）
fn new_id(gid: &str, rand: &mut impl FnMut() -> f64) -> String {
    let x = (rand() * 2f64.powi(31)).floor();
    format!("{gid}~{}", jsmath::int_to_string_radix(x, 36))
}

/// removeBlock：行里、块表、空列表里都去掉这一块（空了的行去掉）
fn remove_block(st: &SearchState, bid: &str) -> SearchState {
    let rows = compact(
        st.rows
            .iter()
            .map(|r| r.iter().filter(|x| *x != bid).cloned().collect())
            .collect(),
    );
    let mut blocks = blocks_of(st).clone();
    blocks.remove(bid);
    let mut pads = st.pads.clone();
    pads.remove(bid);
    SearchState {
        rows,
        pads,
        blocks: Some(blocks),
        streets: st.streets.clone(),
        extra: st.extra.clone(),
    }
}

/// hot 里有没有这一块（JS 的 hot.includes）
fn is_hot(hot: &[String], b: &str) -> bool {
    hot.iter().any(|h| h == b)
}

/// neighbor：主干内核的一步邻域。hot 是当前布局里和惩罚有关的块（有惩罚时一半的动作挑它们下手），caps 是每块最多几台
/// （拆块上限按它放开；cap_moves 时合并、挪台也不让超），mix 是改空列、拆块、合块、挪一台四种动作的累计占比（None 照默认）。
/// 返回新的排法和这一步真正执行的动作。不改交来的排法
#[allow(clippy::too_many_arguments)]
pub fn neighbor(
    graph: &Graph,
    st: &SearchState,
    rand: &mut impl FnMut() -> f64,
    usable: Option<f64>,
    streets: bool,
    hot: Option<&[String]>,
    caps: Option<&BlockCaps>,
    cap_moves: bool,
    mix: Option<&[f64; 4]>,
) -> (SearchState, Move) {
    let [m_pad, m_split, m_merge, m_shift] = *mix.unwrap_or(&MOVE_MIX_DEFAULT);
    let hot = hot.filter(|h| !h.is_empty());
    let mut u = rand();
    let all: Vec<&String> = st.rows.iter().flatten().collect();
    // pickFrom：hot 里有的一半挑 hot 的
    let pick_from = |list: &[&String], rand: &mut dyn FnMut() -> f64| -> String {
        let h: Vec<&String> = match hot {
            Some(hot) => list.iter().copied().filter(|b| is_hot(hot, b)).collect(),
            None => Vec::new(),
        };
        if !h.is_empty() && rand() < 0.5 {
            return h[(rand() * h.len() as f64).floor() as usize].clone();
        }
        list[(rand() * list.len() as f64).floor() as usize].clone()
    };
    let rows_move = |rand: &mut dyn FnMut() -> f64| -> (SearchState, Move) {
        let (rows, mv) = neighbor_rows(&st.rows, rand, hot);
        (with_rows(st, rows), mv)
    };
    if streets {
        // 辅路：加一条、去一条或左右挪一挪（最多 4 条）
        if u < 0.06 {
            let s = neighbor_streets(graph, st, rand);
            let mut next = with_rows(st, st.rows.clone());
            next.streets = Some(s);
            return (next, Move::Streets);
        }
        u = (u - 0.06) / 0.94; // 其余的动作按原来的比例分
    }
    if u < 0.05 && st.rows.len() > 1 {
        // 并行：把一排整排并进另一排（合起来放得下时）
        if let Some(merged) = merge_rows(graph, st, rand, usable) {
            return (merged, Move::MergeRows);
        }
    }
    u = (u - 0.05) / 0.95;
    let blocks = blocks_of(st);
    if u < m_pad {
        // 改一个块左边的空列数
        let bid = pick_from(&all, rand);
        let mut pads = st.pads.clone();
        let v = (rand() * (max_pad(graph, st, &bid) + 1.0)).floor();
        if v != 0.0 && !v.is_nan() {
            pads.insert(bid, v);
        } else {
            pads.remove(&bid);
        }
        let mut next = with_rows(st, st.rows.clone());
        next.pads = pads;
        return (next, Move::Pad);
    }
    if u < m_split {
        // 拆块：切下一部分，优先放到相邻行
        let by_g = blocks_of_group(st);
        let cand: Vec<&String> = all
            .iter()
            .copied()
            .filter(|bid| {
                let b = blk(blocks, bid.as_str());
                b.n >= 2.0
                    && (by_g[b.gid.as_str()].len() as f64) < max_blocks(graph, &b.gid, usable, caps)
            })
            .collect();
        if cand.is_empty() {
            return rows_move(rand);
        }
        let bid = pick_from(&cand, rand);
        let b = blk(blocks, bid.as_str()).clone();
        let k = 1.0 + (rand() * (b.n - 1.0)).floor();
        let nid = new_id(&b.gid, rand);
        let mut nb = blocks.clone();
        nb.insert(
            bid.clone(),
            Block {
                gid: b.gid.clone(),
                n: b.n - k,
            },
        );
        nb.insert(
            nid.clone(),
            Block {
                gid: b.gid.clone(),
                n: k,
            },
        );
        let mut rows = st.rows.clone();
        let ri = rows
            .iter()
            .position(|r| r.contains(&bid))
            .expect("挑的块在行里");
        if rand() < 0.3 {
            let at = rows[ri].iter().position(|x| *x == bid).expect("在这一行")
                + if rand() < 0.5 { 0 } else { 1 };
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
        let mut next = with_rows(st, compact(rows));
        next.blocks = Some(nb);
        return (next, Move::Split);
    }
    if u < m_merge {
        // 合并同组的两块
        let by_g = blocks_of_group(st);
        let multi: Vec<&Vec<&str>> = by_g.values().filter(|l| l.len() >= 2).collect();
        if multi.is_empty() {
            return rows_move(rand);
        }
        let list = multi[pick_index(rand, multi.len())];
        let i = pick_index(rand, list.len());
        let mut j = pick_index(rand, list.len() - 1);
        if j >= i {
            j += 1;
        }
        let keep_id = list[i];
        let gone = list[j];
        let sum = blk(blocks, keep_id).n + blk(blocks, gone).n;
        // 合起来超运力就不合，换成换行
        if cap_moves
            && caps
                .and_then(|c| c.get(&blk(blocks, keep_id).gid))
                .is_some_and(|cap| sum > cap)
        {
            return rows_move(rand);
        }
        let mut next = remove_block(st, gone);
        let kb = Block {
            gid: blk(blocks, keep_id).gid.clone(),
            n: sum,
        };
        next.blocks.as_mut().expect("刚建的").insert(keep_id, kb);
        return (next, Move::Merge);
    }
    if u < m_shift {
        // 同组两块之间挪一台
        let by_g = blocks_of_group(st);
        let multi: Vec<&Vec<&str>> = by_g.values().filter(|l| l.len() >= 2).collect();
        if multi.is_empty() {
            return rows_move(rand);
        }
        let list = multi[pick_index(rand, multi.len())];
        let from: Vec<&str> = list
            .iter()
            .copied()
            .filter(|b| blk(blocks, b).n >= 2.0)
            .collect();
        if from.is_empty() {
            return rows_move(rand);
        }
        let a = from[pick_index(rand, from.len())];
        let others: Vec<&str> = list.iter().copied().filter(|x| *x != a).collect();
        let b = others[pick_index(rand, others.len())];
        if cap_moves
            && caps
                .and_then(|c| c.get(&blk(blocks, b).gid))
                .is_some_and(|cap| blk(blocks, b).n + 1.0 > cap)
        {
            return rows_move(rand); // 同上：挪过去就超运力的不挪
        }
        let mut nb = blocks.clone();
        let ba = Block {
            gid: blk(blocks, a).gid.clone(),
            n: blk(blocks, a).n - 1.0,
        };
        let bb = Block {
            gid: blk(blocks, b).gid.clone(),
            n: blk(blocks, b).n + 1.0,
        };
        nb.insert(a, ba);
        nb.insert(b, bb);
        let mut next = with_rows(st, st.rows.clone());
        next.blocks = Some(nb);
        return (next, Move::Shift);
    }
    rows_move(rand)
}

/// neighborRows：挪块到别行（可能新开一行）、交换两块、整行镜像、交换两行。hot 同 neighbor
pub fn neighbor_rows(
    rows: &[Vec<String>],
    rand: &mut dyn FnMut() -> f64,
    hot: Option<&[String]>,
) -> (Vec<Vec<String>>, Move) {
    let mut next = rows.to_vec();
    let all: Vec<(usize, usize)> = next
        .iter()
        .enumerate()
        .flat_map(|(ri, r)| (0..r.len()).map(move |gi| (ri, gi)))
        .collect();
    let hot_pos: Vec<(usize, usize)> = match hot.filter(|h| !h.is_empty()) {
        Some(hot) => all
            .iter()
            .copied()
            .filter(|&(ri, gi)| is_hot(hot, &next[ri][gi]))
            .collect(),
        None => Vec::new(),
    };
    let pick = |rand: &mut dyn FnMut() -> f64| -> (usize, usize) {
        if !hot_pos.is_empty() && rand() < 0.5 {
            hot_pos[(rand() * hot_pos.len() as f64).floor() as usize]
        } else {
            all[(rand() * all.len() as f64).floor() as usize]
        }
    };
    let u = rand();
    let mv = if u < 0.45 {
        // 把一个块挪到另一行（可能新开一行）的任意位置
        let (ri, gi) = pick(rand);
        let gid = next[ri].remove(gi);
        let k = (rand() * (next.len() + 1) as f64).floor() as usize;
        if rand() < 0.2 || k == next.len() {
            next.insert(k, vec![gid]);
        } else {
            let at = (rand() * (next[k].len() + 1) as f64).floor() as usize;
            next[k].insert(at, gid);
        }
        Move::RowMove
    } else if u < 0.85 {
        // 交换任意两个块
        let (r1, g1) = pick(rand);
        let (r2, g2) = pick(rand);
        let x = next[r1][g1].clone();
        let y = next[r2][g2].clone();
        next[r1][g1] = y;
        next[r2][g2] = x;
        Move::Swap
    } else if u < 0.95 {
        // 整行镜像
        let ri = (rand() * next.len() as f64).floor() as usize;
        next[ri].reverse();
        Move::Mirror
    } else {
        // 交换两行
        let a = (rand() * next.len() as f64).floor() as usize;
        let b = (rand() * next.len() as f64).floor() as usize;
        next.swap(a, b);
        Move::SwapRows
    };
    (compact(next), mv)
}
