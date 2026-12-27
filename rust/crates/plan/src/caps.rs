//! 退火要用的几样基础，JS 里散在两个文件：
//! - src/plan/graph.js 的 layers（最长路径分层，初始解按层排）；
//! - src/plan/typeset.js 15~153 行的 blockCaps（每块最多几台，运力断块）、unitsOf（分身单元）、stationEstimate（边缘放站大概要几座站），
//!   和 288~308 行的 gapChunk（供电缝每几台一缝）、BAY（站位空出的列数）。typeset.js 别的部分（SPLIT_COST、排版、邻域）不在这里。
//!
//! 对 JS 的测试在 tests/caps.rs（标准答案是 tools/rust/capture-caps.mjs 导到 caps/ 的直接调用）。
//! 和 JS 故意不一样的地方：
//! - unitsOf：JS 按 caps 对象（没给 caps 时按 graph）记在模块级的 WeakMap 里，同一个 caps 只算一次；这里没有全局缓存，
//!   调用方算一次、把 `&Units` 传下去（结果和 JS 每次拿到的那份一样）。
//! - Units::expand：JS 遇到不认识的组号往结果里塞一个 undefined，这里 panic（调用方只传 graph 的组号，传错了是 bug，早报早查）。
//! - layers：组之间有环时 JS 递归到栈溢出（RangeError），这里 panic 说是哪个组（buildGraph 出的图没有环）。
use std::cmp::Ordering;

use model::golden::fast::IndexMap;
use model::graph::{Graph, Group};
use model::ids::{GroupIdx, ItemKey};
use model::options::{Opt, RouteOptions};

use crate::piling::{item_pile_cap, pile_cap_of};
use crate::shared::{reserved_slots, STATION_SLOTS};

/// 站位（边缘放站时才有）：一个站位让第 r、r+1 两行在右端（left 时在左端）空出 BAY 列，给 7×7 的物流站（站离工厂至少隔 1 格）
pub const BAY: f64 = 8.0;

/// BELT_SPEED[belt]：1、2、3 级带每秒几个，别的（JS 读到 undefined）是 NaN（同 route.rs 的 belt_speed_of）
fn belt_speed_of(belt: f64) -> f64 {
    if belt.fract() == 0.0 && (1.0..=3.0).contains(&belt) {
        data::belt_speed(belt as u32).unwrap_or(f64::NAN)
    } else {
        f64::NAN
    }
}

/// JS 的 `x || 1`（数）：没给、0、NaN 按 1
fn or_one(x: Option<f64>) -> f64 {
    match x {
        Some(v) if v != 0.0 && !v.is_nan() => v,
        _ => 1.0,
    }
}

/// layers(graph)（graph.js）：最长路径分层，原料层为 0，配方组的层 = 其输入生产者的最大层 + 1。
/// 先后照 JS 的 Map：按 graph.groups 的先后深度优先，一个组排在它输入的生产者之后（后序）
pub fn layers(graph: &Graph) -> IndexMap<String, u32> {
    fn visit(
        graph: &Graph,
        gi: GroupIdx,
        layer: &mut IndexMap<String, u32>,
        busy: &mut [bool],
    ) -> u32 {
        let g = graph.group(gi);
        if let Some(&l) = layer.get(&g.id) {
            return l;
        }
        let b = &mut busy[gi.0 as usize];
        assert!(!*b, "layers：组 {} 在环上（JS 这里递归到栈溢出）", g.id);
        *b = true;
        let mut l = 0;
        for inp in &g.inputs {
            // graph.items.get(inp)?.producer：inputs 是真号，查的是真号那条带（副产物的号带偏移，查不到）
            let Some(it) = graph.items.get(&ItemKey(inp.0)) else {
                continue;
            };
            let p = it.producer.as_str();
            if !p.is_empty() && p != "RAW" {
                let pi = *graph.by_id.get(p).unwrap_or_else(|| {
                    panic!("layers：物品 {} 的生产组 {p} 不在 graph 里", it.name)
                });
                l = l.max(visit(graph, pi, layer, busy) + 1);
            }
        }
        layer.insert(g.id.clone(), l);
        l
    }
    let mut layer = IndexMap::with_capacity_and_hasher(graph.groups.len(), Default::default());
    let mut busy = vec![false; graph.groups.len()];
    for i in 0..graph.groups.len() {
        visit(graph, GroupIdx(i as u32), &mut layer, &mut busy);
    }
    layer
}

/// blockCaps 的结果：JS 返回一个 Map（组号 → 一块最多几台），另在 Map 上挂了 beltCap
#[derive(Clone, Debug, PartialEq)]
pub struct BlockCaps {
    /// 组号 → 一块最多几台（graph.groups 的先后）；是不小于 1 的整数，选项给的带等级不是 1、2、3 时是 NaN（同 JS）
    pub caps: IndexMap<String, f64>,
    /// JS 的 caps.beltCap：max(单条带运力, 集装分拣器叠层的运力)，unitsOf 按它切分身单元（只切产物）
    pub belt_cap: f64,
}

impl BlockCaps {
    /// caps.get(gid)：没有这个组是 None（JS 的 undefined）
    pub fn get(&self, gid: &str) -> Option<f64> {
        self.caps.get(gid).copied()
    }
}

/// blockCaps(graph, ro, piled)（typeset.js）：每组一块最多几台（运力断块）。同一块的产物只上一条带、每种吃料也只从一条带取
/// （layout/belts.js），块的流量超过一条带的运力就记「超运力」，排版时一行里同组的一段超过这个台数就在行内切成几块。
/// ro 是调用方给 route() 的选项（没写的按 DEFAULTS）。piled（只有主干内核传，place.js）：开自动集装机时产物和不是原料的进料
/// 按集装后的运力算（piling.rs 的 pile_cap_of），原料照旧；集装分拣器叠层（sorterStack > 1）时产物带运单条带格位 × 层数，不再算集装机。
/// 原料带按站的集装数（station.stack，没有时 externalStack）算运力；pileRaw 里的原料（别的块用带子送来的）按产物带算
pub fn block_caps(graph: &Graph, ro: &RouteOptions, piled: bool) -> BlockCaps {
    let d = Opt::default();
    let speed = belt_speed_of(ro.belt.unwrap_or(d.belt));
    let belt_cap = speed * ro.stack.unwrap_or(d.stack) * 60.0;
    // ro.station?.stack ?? ro.externalStack ?? DEFAULTS.externalStack
    let st = match &ro.station {
        Some(Some(s)) => s.stack,
        _ => ro.external_stack.unwrap_or(d.external_stack),
    };
    let raw_cap = belt_cap * jsmath::max(1.0, st);
    let ss = or_one(ro.sorter_stack);
    let sorter_cap = speed * 60.0 * ss;
    let item_cap = if ss > 1.0 {
        jsmath::max(belt_cap, sorter_cap)
    } else {
        let pile = if piled && ro.pilers.unwrap_or(d.pilers) {
            jsmath::max(
                belt_cap,
                pile_cap_of(speed * 60.0, ro.pile_model.unwrap_or(d.pile_model)),
            )
        } else {
            belt_cap
        };
        jsmath::max(pile, sorter_cap)
    };
    let own = ro.pile_items.as_deref();
    let cap_of = |id| {
        item_pile_cap(
            own.filter(|_| piled),
            speed * 60.0,
            ro.stack.unwrap_or(d.stack),
            ro.sorter_stack.unwrap_or(d.sorter_stack),
            id,
            item_cap,
        )
    };
    let pile_raw = ro.pile_raw.as_deref().unwrap_or(&[]);
    let mut caps = IndexMap::with_capacity_and_hasher(graph.groups.len(), Default::default());
    for g in &graph.groups {
        let mut n = f64::INFINITY;
        for o in &g.outputs {
            if o.per_factory > 0.0 {
                n = jsmath::min(n, cap_of(o.item_id) / o.per_factory);
            }
        }
        for it in graph.items.values() {
            for c in &it.consumers {
                if c.to == g.id && c.rate > 0.0 {
                    let cap = if it.producer == "RAW" && !pile_raw.contains(&it.item_id) {
                        raw_cap
                    } else {
                        cap_of(it.item_id)
                    };
                    n = jsmath::min(n, cap / (c.rate / g.count));
                }
            }
        }
        caps.insert(g.id.clone(), jsmath::max(1.0, (n + 1e-9).floor()));
    }
    BlockCaps {
        caps,
        belt_cap: jsmath::max(belt_cap, sorter_cap),
    }
}

/// 分身单元（unitsOf 的 byId 的值）
#[derive(Clone, Debug, PartialEq)]
pub struct Unit {
    /// 单元号：组只有一个单元时就是组号，几个单元时是 组号#序号
    pub id: String,
    /// 组号
    pub gid: String,
    /// 组在 graph.groups 里的下标（JS 存组对象本身）
    pub g: GroupIdx,
    /// 这个单元几台（研究站是叠数）
    pub count: f64,
}

/// unitsOf 的结果
#[derive(Clone, Debug, PartialEq, Default)]
pub struct Units {
    /// 单元号 → 单元（按组的先后，组内按序号）
    pub by_id: IndexMap<String, Unit>,
    /// 组号 → 这组的单元号（graph.groups 的先后）
    pub of: IndexMap<String, Vec<String>>,
}

impl Units {
    /// expand(gids)：组号的队换成单元号的队（每个组号就地换成它的几个单元）。
    /// 不认识的组号 panic（JS 是往结果里塞一个 undefined）
    pub fn expand(&self, gids: &[String]) -> Vec<String> {
        let mut out = Vec::with_capacity(gids.len());
        for gid in gids {
            let ids = self
                .of
                .get(gid)
                .unwrap_or_else(|| panic!("unitsOf 的 expand：没有组 {gid}"));
            out.extend(ids.iter().cloned());
        }
        out
    }
}

/// 切点集合里加一个（JS 的 Set.add：已有就不加）。切点都是正整数，不会有 NaN
fn add_cut(cuts: &mut [Vec<f64>], g: GroupIdx, n: f64) {
    let s = &mut cuts[g.0 as usize];
    if !s.contains(&n) {
        s.push(n);
    }
}

/// unitsOf(graph, caps)（typeset.js）：分身单元。一组的台数超过一块的运力（caps）时拆成 k = ⌈台数 ÷ 一块最多几台⌉ 个单元（台数平均），
/// 排版的队里各占一个位置、各自挪；要几条带的中间产物（流量超过 caps.beltCap）按带对齐切：生产者每满一条带切一刀，
/// 消费者按出现的先后依次把带装满、跨过一条带的边界就在那台前切开，切点之间的每段再按运力平均切。
/// 没给 caps 或不超的组只有一个单元，单元号就是组号。JS 的缓存这里没有（见文件开头）
#[allow(clippy::neg_cmp_op_on_partial_ord)] // 照 JS 的 !(a > b)：NaN 时也成立
pub fn units_of(graph: &Graph, caps: Option<&BlockCaps>) -> Units {
    // 每组的切点（在第几台前切开）：JS 是组号 → Set，用之前排序，所以插入的先后无所谓，只要去重
    let mut cuts: Vec<Vec<f64>> = vec![Vec::new(); graph.groups.len()];
    let belt_cap = caps.map_or(f64::NAN, |c| c.belt_cap);
    // JS 的 if (beltCap)：没给 caps、0、NaN 都不切
    if belt_cap != 0.0 && !belt_cap.is_nan() {
        for it in graph.items.values() {
            if it.producer == "RAW" || !(it.rate > belt_cap + 1e-6) {
                continue;
            }
            let k = (it.rate / belt_cap - 1e-9).ceil();
            // 多开了带，或共用工厂的分带在均分附近凑不齐时，从预检切点起排。
            if let Some(plan) = it.lane_plan.as_ref().filter(|plan| {
                let lanes = plan.len() as f64;
                it.lane_cap == Some(belt_cap)
                    && (lanes > k || (lanes == k && it.plan_cuts == Some(true)))
            }) {
                let groups =
                    std::iter::once(&it.producer).chain(it.consumers.iter().map(|c| &c.to));
                for (i, id) in groups.enumerate() {
                    let gi = graph.by_id[id.as_str()];
                    let mut at = 0.0;
                    for lane in plan {
                        at += lane[i];
                        if at > 0.0 && at < graph.group(gi).count {
                            add_cut(&mut cuts, gi, at);
                        }
                    }
                }
                continue;
            }
            let bin = it.rate / k;
            // 各条带实际的流量累计到 edges，消费者按 edges 切。生产者切在第几台：等分点前后 4 台里，挑累计流量正好落在
            // 消费者整台边界上的（差最小；一样时离等分点近、台数少的）
            let pi = graph.by_id[it.producer.as_str()];
            let pg = graph.group(pi);
            let p = it.per_factory.unwrap_or(f64::NAN);
            let consumer_gap = |edge: f64| -> f64 {
                let mut t = 0.0;
                for c in &it.consumers {
                    if c.to != "OUT" && c.rate > 0.0 && edge > t + 1e-6 && edge < t + c.rate - 1e-6
                    {
                        let d = c.rate / graph.group(graph.by_id[c.to.as_str()]).count;
                        let x = (edge - t) / d;
                        return (x - jsmath::round(x)).abs() * d;
                    }
                    t += c.rate;
                }
                0.0
            };
            let mut edges: Vec<f64> = Vec::new();
            let mut last_n = 0.0;
            let mut j = 1.0;
            while j < k {
                let eq = (j * bin) / p;
                let mut pick = -1.0;
                let mut pick_gap = f64::INFINITY;
                let hi = jsmath::min(pg.count - 1.0, eq.ceil() + 4.0);
                let mut n = jsmath::max(last_n + 1.0, eq.floor() - 4.0);
                while n <= hi {
                    if !((n - last_n) * p > belt_cap + 1e-6) {
                        let gp = consumer_gap(n * p);
                        if gp < pick_gap - 1e-6
                            || ((gp - pick_gap).abs() <= 1e-6
                                && (n - eq).abs() < (pick - eq).abs() - 1e-9)
                        {
                            pick = n;
                            pick_gap = gp;
                        }
                    }
                    n += 1.0;
                }
                if pick < 0.0 {
                    pick = jsmath::round(eq);
                }
                if pick > last_n && pick < pg.count {
                    add_cut(&mut cuts, pi, pick);
                    edges.push(pick * p);
                    last_n = pick;
                }
                j += 1.0;
            }
            let mut t = 0.0;
            for c in &it.consumers {
                if c.to != "OUT" && c.rate > 0.0 {
                    let gi = graph.by_id[c.to.as_str()];
                    let count = graph.group(gi).count;
                    let d = c.rate / count;
                    for &b in &edges {
                        if b <= t + 1e-6 || b >= t + c.rate - 1e-6 {
                            continue;
                        }
                        let n = jsmath::round((b - t) / d);
                        if n > 0.0 && n < count {
                            add_cut(&mut cuts, gi, n);
                        }
                    }
                }
                t += c.rate;
            }
        }
    }
    let mut by_id = IndexMap::default();
    let mut of = IndexMap::with_capacity_and_hasher(graph.groups.len(), Default::default());
    for (gi, g) in graph.groups.iter().enumerate() {
        let cap = caps.and_then(|c| c.get(&g.id)).unwrap_or(f64::INFINITY);
        let mut sizes: Vec<f64> = Vec::new();
        let mut prev = 0.0;
        let mut ends = std::mem::take(&mut cuts[gi]);
        // JS 的 sort((a, b) => a - b)：切点是各不相同的正整数
        ends.sort_by(|a, b| a.partial_cmp(b).unwrap_or(Ordering::Equal));
        ends.push(g.count);
        for c in ends {
            let m = c - prev;
            let k = jsmath::max(1.0, (m / cap).ceil());
            // for (let i = 0; i < k; i++)：k 是 NaN（caps 是 NaN）时一个也不放，同 JS
            let mut i = 0.0;
            while i < k {
                sizes.push((m / k).floor() + if i < m % k { 1.0 } else { 0.0 });
                i += 1.0;
            }
            prev = c;
        }
        let single = sizes.len() == 1;
        let mut ids = Vec::with_capacity(sizes.len());
        for (i, count) in sizes.into_iter().enumerate() {
            let id = if single {
                g.id.clone()
            } else {
                format!("{}#{i}", g.id)
            };
            by_id.insert(
                id.clone(),
                Unit {
                    id: id.clone(),
                    gid: g.id.clone(),
                    g: GroupIdx(gi as u32),
                    count,
                },
            );
            ids.push(id);
        }
        of.insert(g.id.clone(), ids);
    }
    Units { by_id, of }
}

/// stationEstimate(graph, ro)（typeset.js）：边缘放站时大概要几座站（给站位的初始解定个数）。进出站的物品（原料和送出的产物）
/// 每座最多 STATION_SLOTS 种、12 条带，增产剂和共享的翘曲器各占一种，翘曲器选每站一格时每座少一种；
/// 不接站的物品（westItems，真号）不占站。只是估个数，站位多了少了退火自己加减
#[allow(clippy::neg_cmp_op_on_partial_ord)] // 照 JS 的 !(a > b)：NaN 时也成立
pub fn station_estimate(graph: &Graph, ro: &RouteOptions) -> f64 {
    let d = Opt::default();
    let belt_cap = belt_speed_of(ro.belt.unwrap_or(d.belt)) * ro.stack.unwrap_or(d.stack) * 60.0;
    let raw_cap = belt_cap * jsmath::max(1.0, ro.external_stack.unwrap_or(d.external_stack));
    let slots = ro.station_slots.as_ref().and_then(|s| s.as_ref());
    let west = ro.west_items.as_deref().unwrap_or(&[]);
    let mut items = reserved_slots(slots);
    let mut belts = 0.0;
    for it in graph.items.values() {
        let raw = it.producer == "RAW";
        let rate = if raw {
            it.rate
        } else {
            it.consumers
                .iter()
                .fold(0.0, |a, c| a + if c.to == "OUT" { c.rate } else { 0.0 })
        };
        if !(rate > 0.0) || west.contains(&it.item_id.real()) {
            continue;
        }
        items += 1.0;
        belts += (rate / if raw { raw_cap } else { belt_cap } - 1e-9).ceil();
    }
    let per = STATION_SLOTS
        - if slots.is_some_and(|s| s.warper) {
            1.0
        } else {
            0.0
        };
    jsmath::max_of(&[1.0, (items / per).ceil(), (belts / 12.0).ceil()])
}

/// gapChunk(g)（typeset.js）：供电缝（电力感应塔时才有）每几台留 1 列空列。取最大的 G（不超过 64）：每台中心离两边的缝都不超过 6 格
/// （塔覆盖 7.96 格，留出分拣器上下的余量）。熔炉 4、化工厂 2、对撞机 2、研究站 2；自带空列的组（pitch > bodyWidth）返回 0（不用缝）
pub fn gap_chunk(g: &Group) -> f64 {
    if g.pitch > g.body_width {
        return 0.0;
    }
    let mut best = 1.0;
    for n in 1..=64u32 {
        let big = n as f64;
        let mut worst = 0.0;
        for i in 0..n {
            let c = g.center + i as f64 * g.pitch;
            worst = jsmath::max(worst, jsmath::min(c + 1.0, big * g.pitch + g.trailing - c));
        }
        if worst > 6.0 {
            break;
        }
        best = big;
    }
    best
}
