//! 排版（typeset.js 的 typeset、dpCache、seqInfo、rowTarget、scanRow、breakRows、relaxScan、breakWindow、buildRows）：
//! 队依次铺开（第 k 个单元 count 台、每台占 pitch 列，每段末尾多 trailing 列），每行宽不超过它的目标宽度，
//! 动态规划挑断行的位置（每行空出来的列数平方和 + 每断开一个组 SPLIT_COST，合计最小；只有一台都放不下时那一行照放）。
//! 宽度的累加、代价的加法先后、严格小于和提前停的条件都照抄 JS（scanRow 和 breakRows 里内联的那份），结果逐位一样。
use std::sync::Arc;

use model::conv::Dict;
use model::golden::fast::IndexMap;
use model::state::{Block, SearchState};

use super::{dict, Bay, Dp, TsCtx, TypesetOut, SPLIT_COST};
use crate::caps::BAY;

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
        let p0 = dp_cache(&info, w, bays, gaps, seq, prev_dp);
        let (cuts, cost, prev, s) = break_rows(&info, w, bays, p0.map(|p| (prev_dp.unwrap(), p)));
        let plan = self.build_rows(&info, &cuts, bays, gaps);
        let dp = Dp {
            cost,
            prev,
            n: info.n,
            s,
            w,
            bays: bays.map(<[Bay]>::to_vec),
            gaps: gaps.map(<[String]>::to_vec),
            seq: seq.to_vec(),
            reused: p0.unwrap_or(0),
        };
        TypesetOut {
            plan,
            cuts,
            dp: Arc::new(dp),
        }
    }

    /// buildRows(graph, I, cuts, bays, gaps)：由断点建行。每行按单元分段，一段超过一块最多几台再平均切成几块；
    /// 一个单元只有一块时块号就是单元号，否则 单元号~t块号（按出现的先后数）。奇数行反过来，空列（错开、站位、供电缝）
    pub fn build_rows(
        &self,
        info: &SeqInfo,
        cuts: &[[u32; 2]],
        bays: Option<&[Bay]>,
        gaps: Option<&[String]>,
    ) -> SearchState {
        // 每行按单元分段 [k, 台数]
        let runs: Vec<Vec<(usize, f64)>> = cuts
            .iter()
            .map(|&[p, q]| {
                let (p, q) = (p as usize, q as usize);
                let mut list = Vec::new();
                let mut i = p;
                while i < q {
                    let k = info.grp[i];
                    let mut j = i;
                    while j < q && info.grp[j] == k {
                        j += 1;
                    }
                    list.push((k as usize, (j - i) as f64));
                    i = j;
                }
                list
            })
            .collect();
        // 每段几块：Math.max(1, Math.ceil(m / cap[k]))（cap 是 NaN 时是 NaN，那段一块也不出，同 JS）
        let n_of = |t: usize, k: usize, m: f64| jsmath::max(1.0, (m / info.geo(t).cap[k]).ceil());
        // 每个单元一共几块（JS 是 Int32Array：+= 以后按 ToInt32 存）
        let mut pieces = vec![0i32; info.us.len()];
        for (t, list) in runs.iter().enumerate() {
            for &(k, m) in list {
                pieces[k] = jsmath::to_int32(pieces[k] as f64 + n_of(t, k, m));
            }
        }
        let mut seen = vec![0i32; info.us.len()];
        let mut rows: Vec<Vec<String>> = Vec::with_capacity(runs.len());
        let mut blocks: Dict<Block> = dict();
        for (t, list) in runs.iter().enumerate() {
            let mut row = Vec::with_capacity(list.len());
            for &(k, m) in list {
                let gid = &self.graph.groups[info.gs[k] as usize].id;
                let uid = self.unit_id(info.us[k]);
                let nb = n_of(t, k, m);
                let mut b = 0.0;
                while b < nb {
                    let bid = if pieces[k] == 1 {
                        uid.to_string()
                    } else {
                        format!("{uid}~t{}", seen[k])
                    };
                    seen[k] += 1;
                    let n = (m / nb).floor() + if b < m % nb { 1.0 } else { 0.0 };
                    blocks.insert(
                        bid.clone(),
                        Block {
                            gid: gid.clone(),
                            n,
                        },
                    );
                    row.push(bid);
                    b += 1.0;
                }
            }
            rows.push(row);
        }
        for (i, r) in rows.iter_mut().enumerate() {
            if i % 2 == 1 {
                r.reverse();
            }
        }
        let mut pads: Dict<f64> = dict();
        let group_of_block = |bid: &str| {
            let gid = &blocks.get(bid).expect("刚建的块").gid;
            self.graph
                .group_by_id(gid)
                .unwrap_or_else(|| panic!("排版：没有组 {gid}"))
        };
        for (i, r) in rows.iter().enumerate() {
            if i % 2 == 1 && !r.is_empty() {
                let pad = if group_of_block(&r[0]).pitch == 4.0 {
                    2.0
                } else {
                    1.0
                };
                pads.insert(r[0].clone(), pad);
            }
        }
        for b in bays.unwrap_or(&[]) {
            if !b.left {
                continue;
            }
            for r in [b.r as usize, b.r as usize + 1] {
                if let Some(first) = rows.get(r).and_then(|row| row.first()) {
                    let old = pads.get(first).copied().unwrap_or(0.0);
                    pads.insert(first.clone(), or_zero(old) + BAY);
                }
            }
        }
        if gaps.is_some_and(|g| !g.is_empty()) || self.graph.row_tower == Some(true) {
            let open = self.open_gaps(gaps);
            for (t, r) in rows.iter().enumerate() {
                let geo = &self.geos[info.geo_index(t)];
                let on = |bid: &str| {
                    let gid = &blocks.get(bid).expect("刚建的块").gid;
                    self.group_index(gid)
                        .is_some_and(|gi| geo[gi].gap_on(open[gi]))
                };
                for i in 1..r.len() {
                    if on(&r[i]) || on(&r[i - 1]) {
                        let old = pads.get(&r[i]).copied().unwrap_or(0.0);
                        pads.insert(r[i].clone(), or_zero(old) + 1.0);
                    }
                }
            }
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

/// JS 的 `x || 0`（数）：0、NaN 当 0
fn or_zero(x: f64) -> f64 {
    if x == 0.0 || x.is_nan() {
        0.0
    } else {
        x
    }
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

/// breakRows(I, W, bays, cache)：全局断行（动态规划），返回每行的 [起, 止) 台号，连同 dp 的 cost、prev、S。
/// 行号状态：0..nb−1 是第几行，nb 是第 nb 行及以后（都按 W）；没有站位、各行间距也一样时只有一个状态。cache（dp 和 P0）：q ≤ P0 的 cost、prev 直接抄，
/// 外层从还够得着 P0 的那台起（从 P0 往前累加 pitch 当宽度下界，几套几何时取最窄的）。JS 里抄的前缀和从头算的一样：铺到 q ≤ P0 的行只含前 P0 台，
/// 这些台没变；从更早的台起的行宽度下界已经超过 W（trailing、空列都不小于 0），够不着 P0 以后。
/// steady 时按单元分两层算每个起点的宽度，不然逐行调 scan_row 取模（relaxScan）
pub fn break_rows(
    info: &SeqInfo,
    w: f64,
    bays: Option<&[Bay]>,
    cache: Option<(&Dp, usize)>,
) -> (Vec<[u32; 2]>, Vec<f64>, Vec<i32>, usize) {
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
    let mut cost = vec![f64::INFINITY; (n + 1) * s];
    let mut prev = vec![-1i32; (n + 1) * s];
    let mut p_start = 0;
    match cache {
        Some((dp, p0)) => {
            let m = (p0 + 1) * s;
            cost[..m].copy_from_slice(&dp.cost[..m]);
            prev[..m].copy_from_slice(&dp.prev[..m]);
            let mut acc = 0.0;
            p_start = p0;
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
        }
        None => cost[0] = 0.0,
    }
    let grp = &info.grp;
    let copied = cache.map_or(0, |(_, p)| p);
    let mut widths = Vec::new();
    for p in p_start..n {
        let split = if p > 0 && grp[p] == grp[p - 1] {
            SPLIT_COST
        } else {
            0.0
        };
        // 没有站位时只有一种行宽（各行几何也一样），直接写入，不需要临时表。
        if s == 1 && info.steady {
            let c0 = cost[p];
            if c0 != f64::INFINITY {
                let mut at = p;
                scan_widths(info, 0, p, w, |width| {
                    at += 1;
                    let slack = jsmath::max(0.0, w - width);
                    let c = c0 + slack * slack + split;
                    if c < cost[at] {
                        cost[at] = c;
                        prev[at] = p as i32;
                    }
                });
            }
            continue;
        }
        // 从同一台开始，运力切块、供电缝和组尾占格只由队列决定。
        // 站位只会把可用宽度从 w 变小，用同一套几何的各行号状态取同一张宽度表的前缀即可（同一套的行是连着的，换了才重算）。
        let mut have = usize::MAX;
        for r in 0..s {
            let c0 = cost[p * s + r];
            if c0 == f64::INFINITY {
                continue;
            }
            let to = (r + 1).min(nb);
            let wt = wr[r];
            let from = (p * s + r) as i32;
            if !info.steady {
                relax_scan(info, p, wt, c0, split, &mut cost, &mut prev, s, to, from, r);
                continue;
            }
            let gi = info.geo_index(r);
            if have != gi {
                have = gi;
                widths.clear();
                scan_widths(info, gi, p, w, |width| widths.push(width));
            }
            // 已抄好的格子不用再次比较。仍按 p、r 递增更新，同分保留较早的起点。
            let skip = copied.saturating_sub(p);
            let mut at = (p + skip) * s + to;
            if skip == 0 && widths[0] > wt {
                let c = c0 + split;
                if c < cost[at + s] {
                    cost[at + s] = c;
                    prev[at + s] = from;
                }
                continue;
            }
            for &width in widths.iter().skip(skip) {
                if width > wt {
                    break;
                }
                at += s;
                let slack = wt - width;
                let c = c0 + slack * slack + split;
                if c < cost[at] {
                    cost[at] = c;
                    prev[at] = from;
                }
            }
        }
    }
    // 终点：各行号状态里代价最小的（一样时取行号小的）
    let mut end = n * s;
    for r in 1..s {
        if cost[n * s + r] < cost[end] {
            end = n * s + r;
        }
    }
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
    (cuts, cost, prev, s)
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
                info.steady = false;
                let (cuts, cost, prev, s) = break_rows(&info, w, bs, None);
                let dp = Dp {
                    cost,
                    prev,
                    s,
                    n: info.n,
                    w,
                    bays: bs.map(<[Bay]>::to_vec),
                    gaps: None,
                    seq: info.us.clone(),
                    reused: 0,
                };
                info.steady = true;
                for p in 0..=info.n {
                    let cache = (p > 0).then_some((&dp, p));
                    let (got, costs, parents, size) = break_rows(&info, w, bs, cache);
                    assert_eq!((&got, &parents, size), (&cuts, &dp.prev, s));
                    assert!(
                        costs
                            .iter()
                            .zip(&dp.cost)
                            .all(|(x, y)| x.to_bits() == y.to_bits()),
                        "w={w}, bays={count}, p={p}"
                    );
                }
            }
        }
    }
}
