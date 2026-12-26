//! route() 各步共用的常量和小工具（src/plan/layout/shared.js）。整个文件对 JS 的测试在 tests/shared.rs。
//! JS 的数在这里照 model crate 的规矩用 f64；格子键 gk 是整数，用 i64。

use std::sync::OnceLock;

use model::golden::fast::IndexMap;
use model::golden::Value;
use model::graph::Graph;
use model::ids::RealItem;
use model::layout::{LabGap, Leg, LegKind, Port, Pos};
use model::options::{Opt, RouteOptions, StationSlots};

fn free_item(opt: &Opt, item: RealItem) -> bool {
    match &opt.west_free {
        Some(Value::Bool(true)) => true,
        Some(Value::Arr(items)) => items
            .iter()
            .any(|x| matches!(x, Value::Num(n) if *n == item.0 as f64)),
        _ => false,
    }
}

fn cross_items(opt: &Opt, free: bool) -> Option<Vec<RealItem>> {
    let mut items = Vec::new();
    for &it in opt.west_items.as_deref()? {
        if free_item(opt, it) == free && !items.contains(&it) {
            items.push(it);
        }
    }
    (!items.is_empty()).then_some(items)
}

/// 块间物品按口的去向分开，按 JS Set 去重并保留 westItems 的先后。
pub fn west_edge_items(opt: &Opt) -> Option<Vec<RealItem>> {
    cross_items(opt, false)
}

pub fn west_free_items(opt: &Opt) -> Option<Vec<RealItem>> {
    cross_items(opt, true)
}

/// 空间翘曲器（JS 的旧路径：现在在 gamedata.js）
pub use data::WARPER;

/// JS 的真假：undefined、null、0、NaN 是假
fn truthy(v: Option<f64>) -> bool {
    matches!(v, Some(x) if x != 0.0 && !x.is_nan())
}

pub const TOL: f64 = 1e-6;

/// 细长：没设宽、长、长宽比上限时，长边超过短边这么多倍的图
pub const LANKY_RATIO: f64 = 4.0;
/// 小图不算细长：长边不超过这么多格的图
pub const LANKY_FREE_LONG: f64 = 64.0;

/// isLanky：长边超过短边 LANKY_RATIO 倍，又长过 LANKY_FREE_LONG
pub fn is_lanky(w: f64, h: f64) -> bool {
    jsmath::max(w, h) > jsmath::max(LANKY_RATIO * jsmath::min(w, h), LANKY_FREE_LONG)
}

/// 宽到长的这么多倍才算横着
const WIDE: f64 = 1.5;
/// 竖的（长超过宽）再多算这么多倍
const TALL: f64 = 2.0;
/// tallness：要横着的图，这么宽、这么长的不够横，差多少（0 够横，越竖越大；和 src/metrics/shape.js 一样）
pub fn tallness(width: f64, height: f64) -> f64 {
    jsmath::max(0.0, 1.0 - width / (WIDE * height))
        + TALL * jsmath::max(0.0, 1.0 - width / height)
}

/// lankyHardOn(opt)：细长硬罚分开没开（lankyHard 是 true，又没设宽、长、长宽比上限；JS 的 !o.maxWidth：null、0、NaN 都算没设）
pub fn lanky_hard_on(o: &Opt) -> bool {
    o.lanky_hard && !truthy(o.max_width) && !truthy(o.max_height) && !truthy(o.max_aspect)
}

/// lankyHardOn(routeOptions)：调用方给的选项（place.js 传的，没给的键是 undefined）；None 是 JS 的 undefined
pub fn lanky_hard_on_given(o: Option<&RouteOptions>) -> bool {
    o.is_some_and(|o| {
        o.lanky_hard == Some(true)
            && !truthy(o.max_width.flatten())
            && !truthy(o.max_height.flatten())
            && !truthy(o.max_aspect.flatten())
    })
}

/// lankyWidth：初始行宽 w、总宽 total 时注定排成横着太细长的（一行连通道约 6.5 格高，留 1.25 倍余地）
pub fn lanky_width(w: f64, total: f64) -> bool {
    let rows = jsmath::max(1.0, (total / w).ceil());
    w > LANKY_RATIO * 1.25 * 6.5 * rows && w > LANKY_FREE_LONG
}

/// 物流站靠左侧：站占最左 7 列（中心 x=3），紧挨着一列主干走廊（x=7），生产区从第 8 列开始
pub const STATION_SIZE: f64 = 7.0;
/// 主干走廊所在的列
pub const TRUNK: f64 = STATION_SIZE;
/// 站列 + 走廊共占几列
pub const STATION_COLS: f64 = STATION_SIZE + 1.0;
/// 星际物流站的存储格数
pub const STATION_SLOTS: f64 = 5.0;

/// 一座站一共几格存储：站型定的格数（行星内站 4、星际站 5，plan/index.js 按站型写进 slots.cap）；没写时按星际站 STATION_SLOTS。
/// 按站型取格数这一段是给 Rust 引擎独立写的（rust/ 按 rust/LICENSE 发，不照抄 GPL 的 JS）
fn storage_cells(slots: Option<&StationSlots>) -> f64 {
    match slots {
        Some(StationSlots { cap: Some(n), .. }) => *n,
        _ => STATION_SLOTS,
    }
}

/// stationItemCap(slots)：每座站最多放几种产线物品，翘曲器选每站一格时少一种。slots 是 JS 的 null / undefined 时 None
pub fn station_item_cap(slots: Option<&StationSlots>) -> f64 {
    let warper_cell = match slots {
        Some(s) if s.warper => 1.0,
        _ => 0.0,
    };
    storage_cells(slots) - warper_cell
}

/// reservedSlots(slots)：增产剂和共享的翘曲器整张各留一格。每站一格已经从 stationItemCap 里扣了
pub fn reserved_slots(slots: Option<&StationSlots>) -> f64 {
    slots.map_or(0.0, |s| {
        f64::from(s.keep_free) + f64::from(s.shared_warper == Some(true))
    })
}

/// keepFreeSlot(groups, slots)：分完组空格不够留时，从最后一座挪最后一种出来单开一座，直到够（原地改 groups，JS 还返回同一个数组）。
/// 每座最多几种（stationItemCap）小于 1 时 JS 会转不停，调用方不会给；最后一座是空的时 JS 会放进 undefined，调用方的组都不空
pub fn keep_free_slot<T>(groups: &mut Vec<Vec<T>>, slots: Option<&StationSlots>) {
    let per_station = station_item_cap(slots);
    let need = reserved_slots(slots);
    // 各座站还空着的格数加起来（每座按种数上限算；按站型的上限这一段是给 Rust 引擎独立写的）
    let spare = |gs: &[Vec<T>]| {
        let mut total = 0.0;
        for g in gs {
            total = total + per_station - g.len() as f64;
        }
        total
    };
    while !groups.is_empty() && spare(groups) < need {
        let last = groups
            .last_mut()
            .and_then(Vec::pop)
            .expect("keepFreeSlot：最后一座站是空的（JS 会放进 undefined）");
        groups.push(vec![last]);
    }
}

/// 轨道定下来之前，估算竖直方向每跨一个通道大约多少格（通道 + 工厂行）
pub const CH_PITCH: f64 = 6.0;

/// permutations：全部排列，先后同 JS（第 i 个打头、其余递归排，i 从小到大）
pub fn permutations<T: Clone>(arr: &[T]) -> Vec<Vec<T>> {
    if arr.len() <= 1 {
        return vec![arr.to_vec()];
    }
    let mut out = Vec::new();
    for (i, v) in arr.iter().enumerate() {
        let rest: Vec<T> = arr[..i].iter().chain(&arr[i + 1..]).cloned().collect();
        for p in permutations(&rest) {
            let mut q = Vec::with_capacity(arr.len());
            q.push(v.clone());
            q.extend(p);
            out.push(q);
        }
    }
    out
}

/// TRACK_PERMS[n]：0..n-1 的全部排列（n ≤ 4；JS 里 0~3 是手写的表，和 permutations 出的先后一样）
pub fn track_perms(n: usize) -> &'static [Vec<usize>] {
    static PERMS: OnceLock<Vec<Vec<Vec<usize>>>> = OnceLock::new();
    let all = PERMS.get_or_init(|| {
        (0..=4)
            .map(|k| permutations(&(0..k).collect::<Vec<_>>()))
            .collect()
    });
    assert!(n <= 4, "TRACK_PERMS 只有 0~4");
    &all[n]
}

/// gk：格子的数字键 (x+16)·4096 + y + 16。只在 y ∈ [-16, 4080) 时不撞（docs/rust-port.md「要照抄 JS 的地方」第 11 条）；x、y 是整数格
pub fn gk(x: f64, y: f64) -> i64 {
    debug_assert!(
        x.fract() == 0.0 && y.fract() == 0.0,
        "gk 只收整数格：{x}, {y}"
    );
    (x as i64 + 16) * 4096 + y as i64 + 16
}

/// line：from 到 to（含两端）的整数序列，方向随 to 的大小
pub fn line(from: f64, to: f64) -> Vec<f64> {
    let step = if to >= from { 1.0 } else { -1.0 };
    let mut out = Vec::new();
    let mut v = from;
    while v != to + step {
        out.push(v);
        v += step;
    }
    out
}

/// gapEnd 的结果：寻路终点 (x, y) 和链在那里往哪流 (dx, dy)
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct End {
    pub x: f64,
    pub y: f64,
    pub dx: f64,
    pub dy: f64,
}

/// gapEnd(L, leg)：研究站夹带（layout/belts.js 的 labGaps）的 'out' 高架接着的那一头：带尾那格（原地升起那格），链在那里往北流。
/// leg 要是带 gap 的出口（JS 拿 L.labGaps[leg.gap]，没有 gap 时读 undefined 的 x 会抛错）
pub fn gap_end(lab_gaps: &[LabGap], leg: &Leg) -> End {
    let gap = match &leg.kind {
        LegKind::Out(o) => o.gap,
        _ => None,
    };
    let g = &lab_gaps[gap.expect("gapEnd：要研究站夹带的出口（leg.gap）") as usize];
    End {
        x: g.x,
        y: g.y1,
        dx: 0.0,
        dy: 1.0,
    }
}

/// portRays 往布局外延伸几格
const RAY_OUT: f64 = 64.0;

/// portRays(L)：每个还从边缘进出的口（不接站），所在那一行从口外一格往外到布局外 RAY_OUT 格，这些格的地面留空。
/// 口在左半边（x ≤ (宽 − 1) / 2）往左，否则往右。返回 [x, y]，先后同 JS
pub fn port_rays(ports: &[Port], width: f64) -> Vec<[f64; 2]> {
    let mut out = Vec::new();
    for p in ports {
        if p.station.is_some() || p.seam == Some(true) {
            continue;
        }
        let d = if p.x <= (width - 1.0) / 2.0 {
            -1.0
        } else {
            1.0
        };
        let mut x = p.x + d;
        while if d < 0.0 {
            x >= -RAY_OUT
        } else {
            x < width + RAY_OUT
        } {
            out.push([x, p.y]);
            x += d;
        }
    }
    out
}

/// zoneEw(L)：按纬度区排时东西向最窄的格宽（graph.js 给每组记的 latEw，看 pos 里第一块的组），不按区排时 None（JS 的 null）
pub fn zone_ew(graph: &Graph, pos: &IndexMap<String, Pos>) -> Option<f64> {
    pos.values().next().and_then(|p| graph.group(p.g).lat_ew)
}
