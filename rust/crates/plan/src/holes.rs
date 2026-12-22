//! 物流站的空地估算（src/plan/holes.js，搜索时用）：边缘放站模式下，站是排完生产区之后才放进去的。搜索阶段不真的接线，
//! 只估把每座站放进布局里或贴在边上要多占多少面积、站离它要接的出入口有多远；计入成本后退火会主动在出入口附近留出 7×7 的空地。
//! 位图照 JS 按 32 位一个字存（u32，位运算同 JS 的 Int32Array）；坐标是 JS 的数（f64），下标、移位前照 JS 的 ToInt32 换。
use model::golden::fast::IndexMap;

use data::{station_ew_ratio, station_span, STATION_GAP, STATION_GAP_PLS};
use model::graph::Graph;
use model::ids::RealItem;
use model::layout::{Holes, Io, Leg, Port, Segment, Side, Site};
use model::options::{AvoidStation, StationSlots, StationType};

use crate::avoid::avoid_clash;
use crate::elevation::spray_guards;
use crate::power::zone_ew;
use crate::shared::{keep_free_slot, station_item_cap};
use crate::sorters::{PosView, SorterPlan};

const SIZE: usize = 7;
const HALF: f64 = 3.0;

/// stationGroups 按哪个坐标排：布局宽不小于高时 x
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Axis {
    X,
    Y,
}

/// 一座站里的一种物品（同种物品超过 12 个口时拆成几份）：真号和它的口
#[derive(Clone, Debug, PartialEq)]
pub struct GroupItem<'a> {
    pub item_id: RealItem,
    pub ports: Vec<&'a Port>,
}

/// 一组口的总数
fn port_count(g: &[GroupItem]) -> usize {
    g.iter().fold(0, |n, q| n + q.ports.len())
}

/// stationGroups(ports, axis, slots)：按 stations.js 的装站规则估要几座站、每座站接哪些出入口：每座站最多 stationItemCap 种物品、12 条带，
/// 同种物品不进同一座；增产剂、翘曲器要留的空格整张一起留（keepFreeSlot）。返回的组按口数从多到少（同样多的照装的先后）
pub fn station_groups<'a>(
    ports: &[&'a Port],
    axis: Axis,
    slots: Option<&StationSlots>,
) -> Vec<Vec<GroupItem<'a>>> {
    let cap = station_item_cap(slots);
    // 按真实物品和进出分（JS 的键是 `${真号}${'<' 或 '>'}`，Map 照第一次出现的先后）
    let mut by_item: IndexMap<(RealItem, bool), Vec<&'a Port>> = IndexMap::default();
    for &p in ports {
        by_item
            .entry((p.item_id.real(), p.kind == Io::In))
            .or_default()
            .push(p);
    }
    let mut items: Vec<GroupItem<'a>> = Vec::new();
    for ((item_id, _), ps) in by_item {
        for chunk in ps.chunks(12) {
            items.push(GroupItem {
                item_id,
                ports: chunk.to_vec(),
            });
        }
    }
    // 口的平均坐标从小到大，同样时口多的在前（稳定排序，比较同 JS：mean(a) − mean(b) || 口数差）
    let mean = |it: &GroupItem| {
        let sum = it
            .ports
            .iter()
            .fold(0.0, |n, p| n + if axis == Axis::X { p.x } else { p.y });
        sum / it.ports.len() as f64
    };
    items.sort_by(|a, b| {
        let d = mean(a) - mean(b);
        if d != 0.0 && !d.is_nan() {
            d.partial_cmp(&0.0).expect("不是 NaN")
        } else {
            b.ports.len().cmp(&a.ports.len())
        }
    });
    let mut groups: Vec<Vec<GroupItem<'a>>> = Vec::new();
    for it in items {
        let at = groups.iter().position(|g| {
            (g.len() as f64) < cap
                && port_count(g) + it.ports.len() <= 12
                && !g.iter().any(|q| q.item_id == it.item_id)
        });
        match at {
            Some(i) => groups[i].push(it),
            None => groups.push(vec![it]),
        }
    }
    keep_free_slot(&mut groups, slots);
    groups.sort_by_key(|g| std::cmp::Reverse(port_count(g)));
    groups
}

/// stationHoles 读的布局（route() 的中间结果，score.js 传 { pos, rowCy, segments, legs, ports, sorterList, width, height }）
#[derive(Clone, Copy)]
pub struct HoleView<'a> {
    pub pos: PosView<'a>,
    pub row_cy: &'a [f64],
    pub segments: &'a [Segment],
    pub legs: &'a [Leg],
    pub ports: &'a [Port],
    /// 排好的分拣器（L.sorterList 是它的 sorters）
    pub plan: &'a SorterPlan,
    pub width: f64,
    pub height: f64,
}

/// stationHoles 的选项（JS 的解构默认值：pad = 9、distWeight = 1、type = 'ils'，别的没有）
#[derive(Clone, Copy, Debug)]
pub struct HoleOpts<'a> {
    /// 布局四周多看几格（站可以贴在边上）
    pub pad: f64,
    /// 距离在成本里的权重
    pub dist_weight: f64,
    /// 物流站的额外格子（JS 的 null / undefined 是 None）
    pub slots: Option<&'a StationSlots>,
    /// 块外的站（plan/avoid.js），同这张布局的坐标
    pub avoid: Option<&'a [AvoidStation]>,
    /// 这块自己的站（JS 不写是 'ils'）：两座站要隔多远看它
    pub ty: Option<StationType>,
    /// 不接站的物品（真号，routeOptions.westItems），它们的口不估站（JS 的 west 给了就滤，空数组也滤）
    pub west: Option<&'a [RealItem]>,
}

impl Default for HoleOpts<'_> {
    fn default() -> Self {
        HoleOpts {
            pad: SIZE as f64 + 2.0,
            dist_weight: 1.0,
            slots: None,
            avoid: None,
            ty: None,
            west: None,
        }
    }
}

/// 占用位图：每行 wpr 个 32 位字，网格第 gx 列在第 gx >> 5 个字的第 gx & 31 位
struct Occ<'s> {
    bits: &'s mut [u32],
    wpr: f64,
    x0: f64,
    y0: f64,
    gw: f64,
    gh: f64,
}

impl Occ<'_> {
    /// JS 往类型数组的非整数下标写是不写；下标出界同样不写
    fn or_at(&mut self, idx: f64, v: u32) {
        if idx.fract() == 0.0 && idx >= 0.0 && idx < self.bits.len() as f64 {
            self.bits[idx as usize] |= v;
        }
    }
    /// mark(x, y)：一格
    fn mark(&mut self, x: f64, y: f64) {
        let gx = x - self.x0;
        let gy = y - self.y0;
        if gx >= 0.0 && gy >= 0.0 && gx < self.gw && gy < self.gh {
            let g = jsmath::to_int32(gx);
            self.or_at(gy * self.wpr + (g >> 5) as f64, 1u32 << (g & 31));
        }
    }
    /// markRun(xa, xb, y)：一行里 x 从 xa 到 xb 整段（先裁到网格里），一个字一次
    fn mark_run(&mut self, xa: f64, xb: f64, y: f64) {
        let gy = y - self.y0;
        if gy < 0.0 || gy >= self.gh {
            return;
        }
        let row = gy * self.wpr;
        let b = jsmath::min(self.gw - 1.0, xb - self.x0);
        let mut a = jsmath::max(0.0, xa - self.x0);
        while a <= b {
            let ai = jsmath::to_int32(a);
            let e = jsmath::min(b, (ai | 31) as f64);
            let ei = jsmath::to_int32(e);
            // (-1 >>> (31 - (e & 31))) & (-1 << (a & 31))
            let m = (u32::MAX >> (31 - (ei & 31))) & (u32::MAX << (ai & 31));
            self.or_at(row + (ai >> 5) as f64, m);
            a = e + 1.0;
        }
    }
    /// y 从 ya 起每次加 1 到 yb 的每一行都 markRun(xa, xb, y)。x 那一半和行无关：各个字的位先算好，每行照着或上
    fn mark_rect(&mut self, xa: f64, xb: f64, ya: f64, yb: f64) {
        let b = jsmath::min(self.gw - 1.0, xb - self.x0);
        let mut a = jsmath::max(0.0, xa - self.x0);
        let mut words = [(0.0f64, 0u32); 4];
        let mut n = 0;
        while a <= b {
            if n == words.len() {
                // 跨的字太多（工厂本体不会）：逐行照 markRun
                let mut y = ya;
                while y <= yb {
                    self.mark_run(xa, xb, y);
                    y += 1.0;
                }
                return;
            }
            let ai = jsmath::to_int32(a);
            let e = jsmath::min(b, (ai | 31) as f64);
            let ei = jsmath::to_int32(e);
            words[n] = (
                (ai >> 5) as f64,
                (u32::MAX >> (31 - (ei & 31))) & (u32::MAX << (ai & 31)),
            );
            n += 1;
            a = e + 1.0;
        }
        let mut y = ya;
        while y <= yb {
            let gy = y - self.y0;
            if !(gy < 0.0 || gy >= self.gh) {
                let row = gy * self.wpr;
                for &(wo, m) in &words[..n] {
                    self.or_at(row + wo, m);
                }
            }
            y += 1.0;
        }
    }
    /// y 从 ya 起每次加 1 到 yb 的每一格都 mark(x, y)：x 那一半（在不在网格里、哪个字哪一位）只算一次
    fn mark_col(&mut self, x: f64, ya: f64, yb: f64) {
        let gx = x - self.x0;
        if !(gx >= 0.0 && gx < self.gw) {
            return;
        }
        let g = jsmath::to_int32(gx);
        let (wo, bit) = ((g >> 5) as f64, 1u32 << (g & 31));
        let mut y = ya;
        while y <= yb {
            let gy = y - self.y0;
            if gy >= 0.0 && gy < self.gh {
                self.or_at(gy * self.wpr + wo, bit);
            }
            y += 1.0;
        }
    }
}

/// 一座站当前最好的位置：站心、行号、成本、多占的面积、距离、放下以后的外框 [x0, y0, x1, y1]
#[derive(Clone, Copy)]
struct Best {
    x: f64,
    y: f64,
    gy: usize,
    c: f64,
    grow: f64,
    d: f64,
    nb: [f64; 4],
}

/// stationHoles 反复用的缓冲（route() 的 RouteScratch 里留一份）：占用位图、全空位图、各行各列的距离和下界。
/// 每次用之前都重置（同新建的全 0），结果和它以前装过什么无关
#[derive(Default)]
pub struct HoleScratch {
    bits: Vec<u32>,
    free: Vec<u32>,
    col: Vec<u32>,
    dxs: Vec<f64>,
    dys: Vec<f64>,
    rl: Vec<f64>,
    order: Vec<usize>,
    wxs: Vec<f64>,
}

/// v 清成 n 个 x（同 vec![x; n]，借旧的地方）
fn reset<T: Copy>(v: &mut Vec<T>, n: usize, x: T) -> &mut [T] {
    v.clear();
    v.resize(n, x);
    v
}

/// stationHoles(L, opts)：按 stationGroups 分的组一座一座放：每座取「多占的面积 + distWeight × 到它那组口的距离」最小的 7×7 全空的位置
/// （同成本取逐行逐格扫描时最先遇到的），和放过的站、块外的站隔开。放不下时 cost、growth 记 1e6
pub fn station_holes(graph: &Graph, l: &HoleView, o: &HoleOpts) -> Holes {
    station_holes_in(&mut HoleScratch::default(), graph, l, o)
}

/// 同 [`station_holes`]，缓冲借 sc 的
pub fn station_holes_in(sc: &mut HoleScratch, graph: &Graph, l: &HoleView, o: &HoleOpts) -> Holes {
    let w = l.width;
    let h = l.height;
    let x0 = -o.pad;
    let y0 = -o.pad;
    let gw = w + 2.0 * o.pad;
    let gh = h + 2.0 * o.pad;
    // 占用按位存（坐标都是整格）
    let wpr_i = jsmath::to_int32(gw + 31.0) >> 5;
    let wpr = wpr_i.max(0) as usize;
    let rows_n = gh.max(0.0) as usize;
    let mut occ = Occ {
        bits: reset(&mut sc.bits, wpr * rows_n, 0),
        wpr: wpr_i as f64,
        x0,
        y0,
        gw,
        gh,
    };
    for p in l.pos.values() {
        let g = graph.group(p.g);
        let hw = (g.body_width - 1.0) / 2.0;
        let cy = l.row_cy[p.row as usize];
        // 工厂四周多留 1 格：站的碰撞体不能贴着工厂
        for &cx in &p.centers {
            occ.mark_rect(
                cx - hw - 1.0,
                cx + hw + 1.0,
                cy - g.body_below - 1.0,
                cy + g.body_above + 1.0,
            );
        }
    }
    for s in l.segments {
        occ.mark_run(s.a, s.b, s.y);
    }
    for p in l.ports {
        occ.mark(p.x, p.y);
    }
    for leg in l.legs {
        for c in &leg.cells {
            occ.mark(c[0], c[1]);
        }
        for c in leg.stub().unwrap_or(&[]) {
            occ.mark(c[0], c[1]);
        }
    }
    for s in &l.plan.sorters {
        // 所在块的组和行（排的时候记下了，不再按块号查 pos）
        let (gi, row) = l.plan.spot(s, l.pos);
        let g = graph.group(gi);
        let e = if s.side == Side::Bottom {
            l.row_cy[row as usize] - g.edge_below
        } else {
            l.row_cy[row as usize] + g.edge_above
        };
        let y1 = l.segments[s.seg_id.expect("分拣器要有段") as usize].y;
        occ.mark_col(s.col, jsmath::min(e, y1), jsmath::max(e, y1));
    }
    // 喷涂机空当旁边那几格站身也不能压（同接站的 gapNear）。跨线的块（west 不空）不管这个、两站照星际站的间距隔开（同 JS）
    let cross = o.west.is_some_and(|w| !w.is_empty());
    if !cross && l.segments.iter().any(|s| s.spray_gap.is_some()) {
        let g = spray_guards(l.segments, Some(l.legs), false);
        for c in g.guard2.iter().chain(&g.guard1) {
            occ.mark(c[0], c[1]);
        }
        for c in &g.guard_z {
            occ.mark(c[0], c[1]);
        }
    }
    // 7×7 全空的左上角，也按位存（行 gy 第 gx 位）：先把 gy 起往下 SIZE 行或起来取反，再把右边 SIZE − 1 列移过来与上。网格外的列当作占着
    let ph = jsmath::max(0.0, gh - SIZE as f64 + 1.0) as usize;
    let free = reset(&mut sc.free, ph * wpr, 0);
    let gw_low = jsmath::to_int32(gw) & 31;
    let tail = if gw_low != 0 {
        (1u32 << gw_low).wrapping_sub(1)
    } else {
        u32::MAX
    };
    let col = reset(&mut sc.col, wpr + 1, 0);
    for gy in 0..ph {
        for (wi, c) in col.iter_mut().take(wpr).enumerate() {
            let mut acc = 0u32;
            for j in 0..SIZE {
                acc |= occ.bits[(gy + j) * wpr + wi];
            }
            *c = !acc & if wi == wpr - 1 { tail } else { u32::MAX };
        }
        for wi in 0..wpr {
            let mut f = col[wi];
            for k in 1..SIZE as u32 {
                f &= (col[wi] >> k) | (col[wi + 1] << (32 - k));
            }
            free[gy * wpr + wi] = f;
        }
    }
    let mut taken: Vec<Site> = Vec::new();
    // 两座站至少隔 gap 格（东西向按最窄格宽折算），自然也就不重叠；两座都是行星内物流站时近得多（同接站的 stationGap）
    let gap = if o.ty == Some(StationType::Pls) && !cross {
        STATION_GAP_PLS
    } else {
        STATION_GAP
    };
    let ew_st = station_ew_ratio(zone_ew(graph, l.pos));
    let outside = match o.avoid {
        Some(a) if !a.is_empty() => Some(avoid_clash(a, o.ty, ew_st)),
        _ => None,
    };
    let clash = |taken: &[Site], x: f64, y: f64| {
        taken
            .iter()
            .any(|t| station_span(t.x - x, t.y - y, ew_st) < gap)
            || outside.as_ref().is_some_and(|c| c.hits(x, y))
    };
    let (mut bx0, mut by0, mut bx1, mut by1) = (0.0, 0.0, w - 1.0, h - 1.0);
    let mut growth = 0.0;
    let mut dist = 0.0;
    // 不接站的物品不占站
    let ports: Vec<&Port> = match o.west {
        Some(west) => l
            .ports
            .iter()
            .filter(|p| !west.contains(&p.item_id.real()))
            .collect(),
        None => l.ports.iter().collect(),
    };
    let groups = station_groups(&ports, if w >= h { Axis::X } else { Axis::Y }, o.slots);
    // 候选站心 (gx, gy)：到出入口的距离按横、竖拆开 d = DX[gx] + DY[gy]；每行有个便宜的成本下界 RL[gy]，
    // 从下界最小的行往两边扫，下界已经比当前最好还大的行整行跳过（选中的和逐格全扫一样）
    let pw = jsmath::max(0.0, gw - SIZE as f64 + 1.0) as usize;
    let dxs = reset(&mut sc.dxs, pw, 0.0);
    let dys = reset(&mut sc.dys, ph, 0.0);
    let rl = reset(&mut sc.rl, ph, 0.0);
    let order = reset(&mut sc.order, ph, 0);
    // 站心在第 gx 列时放下以后外框的宽（每组算一遍；同下面逐格算的 nx1 − nx0 + 1）
    let wxs = reset(&mut sc.wxs, pw, 0.0);
    // 下界只在距离权重是有限非负数时成立；否则按原顺序逐行全扫
    let prune = o.dist_weight.is_finite() && o.dist_weight >= 0.0;
    let dw = o.dist_weight;
    for g in &groups {
        dxs.fill(0.0);
        dys.fill(0.0);
        for it in g {
            for p in &it.ports {
                // 站心 (gx + X0 + HALF, gy + Y0 + HALF) 到出入口：两个方向各自先扣掉站的半宽，再加站口那 2 格
                let px = p.x - x0 - HALF;
                let py = p.y - y0 - HALF;
                for (gx, v) in dxs.iter_mut().enumerate() {
                    *v += jsmath::max(0.0, (px - gx as f64).abs() - HALF);
                }
                for (gy, v) in dys.iter_mut().enumerate() {
                    *v += jsmath::max(0.0, (py - gy as f64).abs() - HALF) + 2.0;
                }
            }
        }
        let mut min_dx = f64::INFINITY;
        for &v in dxs.iter() {
            if v < min_dx {
                min_dx = v;
            }
        }
        let bw = bx1 - bx0 + 1.0;
        let area = bw * (by1 - by0 + 1.0);
        if prune {
            let mut m = 0;
            for gy in 0..ph {
                let y = gy as f64 + y0 + HALF;
                rl[gy] = bw * (jsmath::max(by1, y + HALF) - jsmath::min(by0, y - HALF) + 1.0)
                    - area
                    + dw * (dys[gy] + min_dx);
                if rl[gy] < rl[m] {
                    m = gy;
                }
            }
            // 下界随行号先降后升：从最低的那行起，每次往下界小的一边多扫一行（只管先后）
            let mut lo = m as isize - 1;
            let mut hi = m + 1;
            if ph > 0 {
                order[0] = m;
            }
            for slot in order.iter_mut().skip(1) {
                if hi >= ph || (lo >= 0 && rl[lo as usize] <= rl[hi]) {
                    *slot = lo as usize;
                    lo -= 1;
                } else {
                    *slot = hi;
                    hi += 1;
                }
            }
        } else {
            for (k, slot) in order.iter_mut().enumerate() {
                *slot = k;
            }
        }
        for (gx, v) in wxs.iter_mut().enumerate() {
            let x = gx as f64 + x0 + HALF;
            *v = jsmath::max(bx1, x + HALF) - jsmath::min(bx0, x - HALF) + 1.0;
        }
        let mut best: Option<Best> = None;
        for &gy in order.iter() {
            if prune && best.is_some_and(|b| rl[gy] > b.c) {
                continue;
            }
            let y = gy as f64 + y0 + HALF;
            let ny0 = jsmath::min(by0, y - HALF);
            let ny1 = jsmath::max(by1, y + HALF);
            let hy = ny1 - ny0 + 1.0;
            let dy = dys[gy];
            // 这一行全空的左上角按 gx 从小到大取（每次取最低的那一位）
            for wi in 0..wpr {
                let mut f = free[gy * wpr + wi];
                while f != 0 {
                    let low = f & f.wrapping_neg();
                    f ^= low;
                    let gx = (wi << 5) + 31 - low.leading_zeros() as usize;
                    // 多占的面积：放下以后的外框 − 现在的外框（area 同 (bx1 − bx0 + 1)·(by1 − by0 + 1)，同一个算式）
                    let grow = wxs[gx] * hy - area;
                    let d = dxs[gx] + dy;
                    let c = grow + dw * d;
                    // 同成本时取行号小的（同一行里 gx 递增，先到的已经占着）
                    if let Some(b) = best {
                        if !(c < b.c || (c == b.c && gy < b.gy)) {
                            continue;
                        }
                    }
                    let x = gx as f64 + x0 + HALF;
                    if clash(&taken, x, y) {
                        continue;
                    }
                    let nx0 = jsmath::min(bx0, x - HALF);
                    let nx1 = jsmath::max(bx1, x + HALF);
                    best = Some(Best {
                        x,
                        y,
                        gy,
                        c,
                        grow,
                        d,
                        nb: [nx0, ny0, nx1, ny1],
                    });
                }
            }
        }
        let Some(Best {
            x, y, grow, d, nb, ..
        }) = best
        else {
            return Holes {
                cost: 1e6,
                growth: 1e6,
                dist: 0.0,
                sites: taken,
            };
        };
        taken.push(Site { x, y });
        growth += grow;
        dist += d;
        [bx0, by0, bx1, by1] = nb;
    }
    Holes {
        cost: growth + dw * dist,
        growth,
        dist,
        sites: taken,
    }
}
