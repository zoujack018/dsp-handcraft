//! 后处理（src/plan/index.js 的 finishOne、finishTail、powerRoom，和它们叫的几块）：一个搜索候选接上物流站、
//! 高架落地、加喷涂机和集装机、（要的话）重走线、放供电，最后算利用率和最终代价。
//! 不对图做选择（挑哪张、什么时候做在驱动里，还是 JS 的 planFrame）。
//!
//! 输入：JS 每份活里候选是单独克隆过的，组对象（pos 的 g）也跟着各有一份，不是搜索那张图的。JS 的桥把用到的组
//! 收成一串（去重、扔掉 tight），布局里写 {"$group":"#第几个"}；这里拿这一串搭一张只有组的 `Graph`（[`groups_graph`]），
//! 别的函数照旧用 `graph.group(p.g)`。
//!
//! 模块：[`coords`] 平移、裁边；[`space`] 利用率；[`ends`] 段头裁格、出入口伸到图外；[`lat`] 建造盒；[`power`] 放供电；
//! [`attach`] 接站；[`stations`] 供电让位、翘曲器格；[`seats`] 接站时替喷涂机留位置；[`ground`] 高架落地；[`addons`] 喷涂机（coaters）、集装机（pilers）；[`reroute`] 重走线；[`path`] 接站和喷涂的障碍、寻路；[`cells`] 格子的键。
//! 对拍：tools/rust/capture-finish.mjs 抓，tests/finish_*.rs 比。
pub mod addons;
pub mod attach;
pub mod cells;
mod coaters;
pub mod coords;
pub mod ctx;
pub mod ends;
pub mod ground;
mod heap;
mod hurt;
pub mod lat;
pub mod path;
mod pilers;
pub mod power;
pub mod reroute;
pub mod seats;
pub mod space;
pub mod stations;
mod ways;

use seats::{Coat, Seat};

pub use ctx::{group_ids, groups_graph, AttachTry, FinishCtx, FinishError, FinishTask};

use crate::power::{power_type, Ew, PowerOpts};
use data::rules::coater::belt_hits_coater;
use data::{power_cells, ItemId, SPRAY_LEVELS};
use model::golden::Value;
use model::graph::RowSide;
use model::layout::{Cell, Delivery, Layout, Leg, Penalty, PenaltyKind, PowerReserve, Site};
use model::options::{PowerKind, StationSlots, StationType};
use model::Graph;

/// 接不上站再接的那一次，替每个口留着段头头顶的第 1 ~ 几层（index.js 的 ATTACH_KEEP）
const ATTACH_KEEP: f64 = 3.0;
/// powerRoom 最多换几组设施位（index.js 的 ROOM_TRIES）
const ROOM_TRIES: usize = 8;

/// 一个候选做完的结果（JS 的 finishOne 返回 { ...cand, layout, pre? }，cand 别的键由桥拼回去）
#[derive(Clone, Debug, PartialEq)]
pub struct Finished {
    pub layout: Layout,
    /// 供电之前的那份和 other（ctx.keep_pre 时才有）
    pub pre: Option<(Layout, f64)>,
}

/// finishOne 的三种返回
#[derive(Clone, Debug, PartialEq)]
pub enum FinishOut {
    /// 接不上物流站（JS 的 null）
    None,
    /// 带着预留的塔位接不上（JS 的 { attachRetry: true }）
    AttachRetry,
    Done(Box<Finished>),
}

fn reject(l: &mut Layout, kind: PenaltyKind, msg: String) {
    l.feasible = false;
    l.penalties.push(Penalty::finish(kind, msg));
}

/// 接缝口（跨线图）：JS 的 leg.seam != null
pub(crate) fn has_seam(leg: &Leg) -> bool {
    leg.seam
        .as_ref()
        .is_some_and(|v| !matches!(v, Value::Null | Value::Undef))
}

fn num(x: f64) -> String {
    jsmath::number_to_string(x)
}

/// 搜索代价里除了面积和带数以外的部分（index.js 的 searchOther）：l 是后处理之前的候选，aw 是这一段的面积权重
fn search_other(l: &Layout, aw: f64) -> f64 {
    l.cost - (l.area + l.power_plan.as_ref().map_or(0.0, |p| p.extra_area)) * aw - l.belts
}

/// 供电的选项连同宽长上限（JS 的 { ...powerOptions, maxWidth, maxHeight }）
pub fn power_opts(ctx: &FinishCtx) -> PowerOpts {
    PowerOpts {
        max_width: ctx.max_width,
        max_height: ctx.max_height,
        ..ctx.power_options.clone()
    }
}

/// 一组预留的塔位：占的格和是哪种设施
#[derive(Clone, Debug, Default, PartialEq)]
struct PowerSites {
    reserve: Vec<[f64; 2]>,
    item: Option<ItemId>,
    nodes: Vec<Site>,
}

/// 接好站的布局，和替喷涂机留的位置
type Attached = (Layout, Vec<Seat>);

/// 接站（station.place === 'edge'）：依次试带预留塔位、不带、留着头顶的（index.js 的 finishOne 里那一段）。
/// Err(()) 是要驱动另派「不带预留」的那份活。coat：接过来的线上替喷涂机留位置（seats.rs），一起交出留在哪；
/// only：只做驱动拆出来的那一次；shuffle：换个先后接（AttachOpts）
fn attach(
    graph: &Graph,
    from: &Layout,
    ctx: &FinishCtx,
    coat: Option<Coat>,
    only: Option<AttachTry>,
    shuffle: u64,
) -> Result<Option<Attached>, ()> {
    let st = ctx.station.as_ref().expect("接站要有 station");
    let slots = stations::Slots {
        base: st.slots.clone(),
        pro_item: SPRAY_LEVELS
            .get(ctx.spray as usize)
            .and_then(Option::as_ref)
            .filter(|_| !ctx.spray_to.is_empty())
            .map(|s| s.item.0),
    };
    let opts = stations::AttachOpts {
        kind: st.kind,
        stack: st.stack,
        max_width: ctx.max_width,
        max_height: ctx.max_height,
        max_level: if from.no_lift == Some(true) { 0 } else { 6 },
        site_limit: if ctx.strip { 12 } else { 6 },
        heur: ctx.attach_heur,
        slots,
        avoid: &ctx.avoid_stations,
        west: &ctx.west_items,
        reserve: &[],
        reserve_item: None,
        towers: None,
        split: false,
        near: ctx.strip,
        ring: match ctx.power_options.ew {
            Some(Ew::Cross { cells, .. }) if ctx.strip => Some(cells),
            _ => None,
        },
        keep: 0,
        coat,
        shuffle,
    };
    let po = power_opts(ctx);
    let sites = |from: &Layout| -> PowerSites {
        let Some(power) = ctx.power else {
            return PowerSites::default();
        };
        // 搜索估的站位当成已经放了的站：供电让开、也给它们供电
        let hold: Option<Vec<Site>> = (ctx.hold_holes.unwrap_or(0.0) >= 1.0)
            .then(|| from.holes.as_ref().map(|h| h.sites.clone()))
            .flatten()
            .filter(|s| !s.is_empty());
        let pre = power::place_power_with(graph, from, hold.as_deref(), power_type(power), &po);
        let item = ItemId(pre.item_id);
        PowerSites {
            reserve: pre
                .nodes
                .iter()
                .flat_map(|n| power_cells(item, n.x, n.y).to_vec())
                .collect(),
            item: Some(item),
            nodes: pre.nodes,
        }
    };
    let keep = ctx.attach_keep.unwrap_or(ATTACH_KEEP);
    let bare = stations::AttachOpts {
        split: true,
        ..opts.clone()
    };
    let mut stuck = stations::Stuck {
        levels: keep as i32,
        wired: false,
    };
    let keep_try =
        |sites: Option<&PowerSites>, stuck: &stations::Stuck, own: &dyn Fn() -> PowerSites| {
            if keep == 0.0 || from.no_lift == Some(true) || !stuck.wired {
                return None;
            }
            let now;
            let s = match sites {
                Some(s) => s,
                None => {
                    now = own();
                    &now
                }
            };
            let o = stations::AttachOpts {
                reserve: &s.reserve,
                reserve_item: s.item,
                keep: keep as i32,
                ..bare.clone()
            };
            let mut got = attach::attach_seats(graph, from, &o, None);
            if let Some((l, _)) = &mut got {
                l.attach_kept = Some(keep);
            }
            got
        };
    let own = || sites(from);
    if only == Some(AttachTry::Bare) {
        let got = attach::attach_seats(graph, from, &bare, Some(&mut stuck));
        return Ok(got.or_else(|| keep_try(None, &stuck, &own)));
    }
    let s = own();
    if s.reserve.is_empty() {
        // 没有要预留的塔位时这一次就是不预留的那次
        let got = attach::attach_seats(graph, from, &bare, Some(&mut stuck));
        return Ok(got.or_else(|| keep_try(Some(&s), &stuck, &own)));
    }
    let o = stations::AttachOpts {
        reserve: &s.reserve,
        reserve_item: s.item,
        split: ctx.strip,
        towers: ctx
            .power
            .filter(|_| ctx.strip)
            .map(|p| stations::Towers {
                nodes: &s.nodes,
                power: p,
                kind: power_type(p),
                opts: &po,
            }),
        ..opts.clone()
    };
    if let Some(x) = attach::attach_seats(graph, from, &o, None) {
        return Ok(Some(x));
    }
    if only == Some(AttachTry::Reserve) {
        return Err(());
    }
    // 预留的塔位挡住了所有站位或接线时，不预留再试一次（塔位之后另找）
    let got = attach::attach_seats(graph, from, &bare, Some(&mut stuck));
    Ok(got.or_else(|| keep_try(Some(&s), &stuck, &own)))
}

/// 给供电让位（index.js 的 powerRoom）：现在够不着、而当站的接线不存在就都够得着时，照那一组设施位把压着它们的接线拆了绕开重接
fn power_room(
    graph: &Graph,
    l: Layout,
    seats: &[Seat],
    power: PowerKind,
    ctx: &FinishCtx,
    max_level: i32,
) -> Layout {
    let ty = power_type(power);
    let po = power_opts(ctx);
    if power::place_power(graph, &l, ty, &po).uncovered == 0.0 {
        return l;
    }
    // 接站时留着的那一组还在，就不用挪
    if l.power_reserve.is_some() {
        return l;
    }
    let mut keep: Vec<u32> = Vec::new();
    for _ in 0..ROOM_TRIES {
        let want = power::place_power(
            graph,
            &l,
            ty,
            &PowerOpts {
                skip_stubs: true,
                keep_stubs: Some(keep.clone()),
                ..po.clone()
            },
        );
        if want.uncovered != 0.0 {
            return l;
        }
        let o = stations::ClearOpts {
            fence: ctx.strip,
            kind: power,
            item_id: ItemId(want.item_id),
            keep: crate::power::STUB_KEEP,
            max_level,
            max_width: ctx.max_width,
            max_height: ctx.max_height,
        };
        match stations::clear_stubs(graph, &l, &want.nodes, &o, seats) {
            None => return l,
            Some(stations::Cleared::Failed(leg)) => keep.push(leg),
            Some(stations::Cleared::Layout(moved)) => {
                // 挪完要真的够得着：现选的一组，或者照着挪的那一组原样能用
                let nodes = &moved
                    .power_reserve
                    .as_ref()
                    .expect("clearStubs 记了设施位")
                    .nodes;
                if power::place_power(graph, &moved, ty, &po).uncovered != 0.0
                    && power::fit_placement(graph, &moved, ty, nodes, &po).is_none()
                {
                    return l;
                }
                return *moved;
            }
        }
    }
    l
}

/// 喷增产剂又要供电时（或者给集装机让位之前）先替供电选好一组设施位，记进 power_reserve（index.js 的 finishOne 里的 reserve）
pub fn hold_power(graph: &Graph, l: &mut Layout, power: PowerKind, po: &PowerOpts) {
    let pp = power::place_power(graph, l, power_type(power), po);
    let e = &pp.extend;
    let inside = e.left == 0.0 && e.right == 0.0 && e.bottom == 0.0 && e.top == 0.0;
    // 跨线图的一块又长又满，常有几处还够不着：够得着的那些照样先占住，不然后面铺的带子把它们也挤没了
    let part = l.power_reserve.is_none() && matches!(po.ew, Some(Ew::Cross { .. }));
    if (pp.uncovered == 0.0 && (inside || l.power_reserve.is_none())) || part {
        l.power_reserve = Some(PowerReserve {
            kind: power.as_str().to_string(),
            item_id: Some(pp.item_id),
            nodes: pp.nodes,
        });
    }
}

/// 多大的图才换先后（格）：再大的省不出地，一遍后处理又贵
const TRY_AREA: f64 = 2300.0;

/// 有没有带子贴着喷涂机头顶过（独立检查的 beltHitsCoater，网页会当排坏了）
fn over_coater(l: &Layout) -> bool {
    let coaters = l.coaters.as_deref().unwrap_or(&[]);
    if coaters.is_empty() {
        return false;
    }
    let hit = |c: &Cell| {
        coaters
            .iter()
            .any(|q| q.x == c[0] && q.y == c[1] && belt_hits_coater(c[2] - q.z))
    };
    let lines = l.pro_lines.as_deref().unwrap_or(&[]);
    lines.iter().any(|p| p.cells.iter().any(hit))
        || l.chains.iter().any(|ch| {
            let t = l.chain_tiles(ch);
            std::iter::once(&t.main).chain(&t.extra).flatten().any(hit)
        })
}

/// 换先后的几遍里比谁好：能用的 0，带子贴着喷涂机头顶过的 1，不能用的 2，没做成的 3；同一档比最终代价
pub fn rank(f: &FinishOut) -> (u8, f64) {
    match f {
        FinishOut::Done(f) => {
            let class = match f.layout.feasible {
                true => over_coater(&f.layout) as u8,
                false => 2,
            };
            (class, f.layout.final_cost.unwrap_or(f64::INFINITY))
        }
        _ => (3, f64::INFINITY),
    }
}

/// finishOne：一个搜索候选走完全部后处理。ctx.attach_tries 不是 0 时，2300 格以下的图接站另换这么多种先后各做一遍，
/// 留最终代价最小的能用的；带子贴着喷涂机头顶过的排在后面。要整齐时隔一遍不管整齐地接（finish_once）。
/// 几遍互不相干：ctx.attach_only 只做其中一遍，多线程的驱动自己合（index.js 的 finishOn，挑法要和这里一样）
pub fn finish_one(graph: &Graph, cand: &Layout, ctx: &FinishCtx) -> FinishOut {
    if let Some(i) = ctx.attach_only {
        return finish_once(graph, cand, ctx, i as u64);
    }
    let mut best = finish_once(graph, cand, ctx, 0);
    if ctx.attach_tries == 0 || !ctx.station.as_ref().is_some_and(|s| s.edge) {
        return best;
    }
    let area = match &best {
        // 带预留的接不上：驱动另有不带预留的那份活，换先后在那份里做
        FinishOut::AttachRetry => return best,
        FinishOut::None => cand.area,
        FinishOut::Done(f) => f.layout.area,
    };
    if area >= TRY_AREA {
        return best;
    }
    let mut have = rank(&best);
    for i in 1..=ctx.attach_tries as u64 {
        let got = finish_once(graph, cand, ctx, i);
        let now = rank(&got);
        if now < have {
            (best, have) = (got, now);
        }
    }
    best
}

fn finish_once(graph: &Graph, cand: &Layout, ctx: &FinishCtx, shuffle: u64) -> FinishOut {
    let mut l = cand.clone();
    hurt::start(ctx.strip);
    let edge = ctx.station.as_ref().is_some_and(|s| s.edge);
    if let Some(s) = ctx.station.as_ref().filter(|s| !s.edge) {
        l.station_type = Some(s.kind);
    }
    let other = search_other(&l, ctx.aw);
    // 段两头没用上的那一格裁掉，裁在搜索之后，不进代价
    ends::trim_segment_ends(graph, &mut l);
    ways::keep(graph, &mut l, ctx);
    let mut seats = Vec::new();
    if edge {
        // 换先后的几遍里隔一遍不管整齐：非要并排，小图有时得多占一两成的地，两样都接出来，最后连占地带整齐一起比
        let tidy = match shuffle > 0 && shuffle % 2 == 0 {
            true => path::Tidy::OFF,
            false => ctx.spray_tidy,
        };
        // 先要求每条要喷的站线都留得出喷涂机的位置，留不出来再照原来的接
        let coat = (ctx.attach_coat
            && ctx.spray > 0
            && ctx.west_items.is_empty()
            && l.no_lift != Some(true))
        .then_some(Coat {
            items: &ctx.spray_items,
            to: &ctx.spray_to,
            ew: ctx.coater_ew,
            tidy,
        })
        .filter(|c| seats::wanted(&l, c));
        let mut got = attach(graph, &l, ctx, coat, ctx.attach_try, shuffle);
        if coat.is_some() && matches!(got, Ok(None)) {
            got = attach(graph, &l, ctx, None, None, shuffle);
        }
        (l, seats) = match got {
            Err(()) => return FinishOut::AttachRetry,
            Ok(None) => return FinishOut::None,
            Ok(Some(x)) => x,
        };
        if let Some(p) = ctx.power.filter(|_| l.feasible) {
            let max_level = if l.no_lift == Some(true) { 0 } else { 6 };
            l = power_room(graph, l, &seats, p, ctx, max_level);
        }
    }
    // 高架落地的升降是原地竖直的：不用原地升降时不做
    if !ctx.no_grounding && l.feasible && l.no_lift != Some(true) {
        let hold = seats::holds(&l, &seats);
        ground::ground_routes(graph, &mut l, ctx.ground.as_ref(), &hold);
    }
    // 翘曲器每站一格（增产剂之前：增产剂挑有空格的站存）
    let slots: Option<&StationSlots> = ctx.station.as_ref().and_then(|s| s.slots.as_ref());
    let shared = ctx
        .station
        .as_ref()
        .is_some_and(|s| s.kind == StationType::Ils)
        && slots.is_some_and(|s| s.shared_warper == Some(true));
    if !l.stations.is_empty()
        && (slots.is_some_and(|s| s.warper) || (shared && l.stations.len() == 1))
    {
        stations::store_warpers(&mut l);
    }
    let stack = addons::needs_stacking(&l, ctx.stack_cap, ctx.sorter_stack);
    if ctx.spray > 0 || ctx.pile || stack {
        let po = power_opts(ctx);
        if let Some(p) = ctx.power.filter(|_| ctx.spray > 0 && l.feasible) {
            hold_power(graph, &mut l, p, &po);
        }
        // 不喷增产剂时，给集装机让位（挪头顶的高架）之前才记预留位
        let later = |l: &mut Layout| {
            if let Some(p) = ctx.power {
                hold_power(graph, l, p, &po);
            }
        };
        let o = addons::AddonOpts {
            keep_warper: shared && l.stations.len() > 1,
            spray: ctx.spray,
            spray_items: &ctx.spray_items,
            spray_to: &ctx.spray_to,
            coater_ew: ctx.coater_ew,
            pile: ctx.pile,
            stack_cap: if stack { ctx.stack_cap } else { 0.0 },
            sorter_stack: ctx.sorter_stack,
            power_options: &ctx.power_options,
            room: ctx.piler_room,
            room_reserve: (ctx.power.is_some() && ctx.spray == 0).then_some(&later),
            inside: false,
            rows: spare_rows(&l, ctx),
            joined: if ctx.way_out > 0 { &ctx.west_items } else { &[] },
            plan: ctx.spray_plan,
            line_cap: ctx.spray_cap,
            tidy: ctx.spray_tidy,
            pins: &[],
            fan: ctx.spray_fan,
            names: &ctx.names,
        };
        let pins = match ctx.spray_tidy.lone > 0.0 {
            true => seats::rows(&l, &seats),
            false => Vec::new(),
        };
        // 接了站的喷涂图：增产剂带先不许绕到图外面，全喷上了就用它；有喷不上的再放开从头放（跨线的块放开时也不出上限）
        let try_within = ctx.spray > 0
            && !l.stations.is_empty()
            && (!ctx.strip || o.rows.is_some());
        let within = |pins: &[Cell]| {
            let mut l = l.clone();
            let o = addons::AddonOpts {
                inside: true,
                pins,
                ..o
            };
            addons::add_addons(graph, &mut l, &o);
            Some(l).filter(|l| l.spray_missed == Some(0.0) && l.stack_short.is_none())
        };
        // 并排留好的先照留的放，喷不全再随便挑
        let got = match (try_within, pins.is_empty()) {
            (false, _) => None,
            (true, true) => within(&[]),
            (true, false) => within(&pins).or_else(|| within(&[])),
        };
        match got {
            Some(w) => l = w,
            None => addons::add_addons(graph, &mut l, &o),
        }
        if let Some(msg) = l.stack_short.clone().filter(|m| !m.is_empty()) {
            reject(&mut l, PenaltyKind::Belt, msg);
        }
        // 有带子没喷上：没喷到的料进工厂就没有增产效果，按不可行处理
        if let Some(n) = l.spray_missed.filter(|&n| n > 0.0) {
            let notes = l.addon_notes.as_deref().unwrap_or(&[]).join("；");
            reject(
                &mut l,
                PenaltyKind::Spray,
                format!("{} 条进工厂的带没喷上增产剂（{notes}）", num(n)),
            );
        }
    }
    // 有一条增产剂带要运的超过它运得了的：还能用，只是喷不够。同一批里有分得开的就用分得开的
    let lines = l.pro_lines.as_deref().unwrap_or(&[]);
    let other = match lines.iter().any(|q| q.rate > ctx.spray_cap + 1e-6) {
        true => other + OVERLOAD * l.area,
        false => other,
    };
    if ctx.spray_tidy.pick > 0.0 {
        l.spray_mess = Some(ctx.spray_tidy.pick * addons::mess(&l, &ctx.spray_tidy));
    }
    let pre = ctx.keep_pre.then(|| (l.clone(), other));
    finish_tail(graph, &mut l, ctx, other);
    FinishOut::Done(Box::new(Finished { layout: l, pre }))
}

/// 跨线的块离上限还差几行：下面、上面各能给增产剂带让几行（先给不挨接缝的那边，一边最多两行）。不跨线的、没有上限的不管
fn spare_rows(l: &Layout, ctx: &FinishCtx) -> Option<[f64; 2]> {
    let cap = ctx.max_height.filter(|&m| m > 0.0)?;
    let Some(Ew::Cross { south, .. }) = ctx.power_options.ew else {
        return None;
    };
    let left = (cap - l.height).max(0.0);
    let outer = left.min(2.0);
    let inner = (left - outer).min(2.0);
    Some(if south { [outer, inner] } else { [inner, outer] })
}

/// 增产剂带超过运力的布局，代价多算面积的几成
const OVERLOAD: f64 = 0.2;

/// finishTail：供电之前那份布局接着做完（重走线、供电、出入口、尺寸、利用率、最终代价）。直接改 l
pub fn finish_tail(graph: &Graph, l: &mut Layout, ctx: &FinishCtx, other: f64) {
    let side = ctx.station.as_ref().is_some_and(|s| !s.edge);
    if let Some(ro) = ctx
        .reroute
        .as_ref()
        .filter(|_| !ctx.no_grounding && !side && l.feasible)
    {
        let slots = ctx.station.as_ref().and_then(|s| s.slots.as_ref());
        reroute::reroute_belts(graph, l, ro, ctx.power, &power_opts(ctx), slots);
    }
    if let Some(p) = ctx.power {
        let ty = power_type(p);
        let po = power_opts(ctx);
        // 现选的要往外加地或有覆盖不到的，而先选好的那一组原样还能用，就用那一组
        let held = l.power_reserve.take().map(|r| {
            let now = power::place_power(graph, l, ty, &po);
            let e = &now.extend;
            let grows = e.left != 0.0 || e.right != 0.0 || e.bottom != 0.0 || e.top != 0.0;
            if now.uncovered != 0.0 || grows {
                power::fit_placement(graph, l, ty, &r.nodes, &po).unwrap_or_else(|| {
                    if now.uncovered == 0.0 {
                        return now;
                    }
                    match power::mend_placement(graph, l, ty, &r.nodes, &po) {
                        Some(p) if p.uncovered < now.uncovered => p,
                        _ => now,
                    }
                })
            } else {
                now
            }
        });
        power::add_power(graph, l, ty, &po, held);
        let pw = l.power.as_ref().expect("刚放好");
        if pw.uncovered != 0.0 {
            let msg = format!("{} 个工厂/分拣器不在{}范围内", num(pw.uncovered), pw.name);
            let k = pw.ew_scale.unwrap_or([1.0, 1.0]);
            hurt::note_power(l, &power::far_from(graph, l, ty, &po), pw.cover, k);
            reject(l, PenaltyKind::Power, msg);
        }
    }
    if l.no_lift == Some(true) {
        let n = ends::lifts_left(l);
        if n > 0 {
            reject(
                l,
                PenaltyKind::Route,
                format!("选了不用原地升降，还有 {n} 处原地竖直升降（增产剂带等的接线还不会走坡）"),
            );
        }
    }
    // 评分时用真正要交出去的外框和地面格：只在副本上伸口，原候选仍能重走
    let full = ctx.carve && l.feasible;
    let none = ctx.station.is_none();
    let mut grown = (full && none).then(|| l.clone());
    let ext = none.then(|| match &mut grown {
        Some(f) => ends::extend_ports(graph, f, true),
        None => ends::extend_ports(graph, l, false),
    });
    if let Some(n) = ext.map(|e| e.failed).filter(|&n| n > 0) {
        reject(l, PenaltyKind::Route, format!("{n} 个出入口往外接不出去"));
    }
    // 接站、供电外沿加地、出入口往外伸之后再看一次尺寸上限
    let size = |l: &Layout| ext.map_or((l.width, l.height), |e| (e.width, e.height));
    for (kind, lim, word) in [
        (PenaltyKind::Width, ctx.max_width, "宽"),
        (PenaltyKind::Height, ctx.max_height, "长"),
    ] {
        let (w, h) = size(l);
        let v = if kind == PenaltyKind::Width { w } else { h };
        if let Some(lim) = lim.filter(|&lim| lim != 0.0 && v > lim) {
            reject(
                l,
                kind,
                format!(
                    "接站、供电之后{word} {} 格，超过上限 {} 格",
                    num(v),
                    num(lim)
                ),
            );
        }
    }
    // 跨线图的一块：往靠线那边加了地的，排紧的行离线远了，再查一次放不放得下
    if let Some(side) = ctx.row_side {
        if rows_off(graph, l, side) {
            reject(
                l,
                PenaltyKind::Clash,
                "排紧的工厂离分割线的距离变了，格子不够宽".to_string(),
            );
        }
    }
    if let Some(e) = ext.filter(|_| ctx.economy) {
        l.delivery = Some(Delivery {
            area: e.width * e.height,
            belts: l.belts + e.added as f64,
        });
    }
    l.space = Some(if full && l.feasible {
        space::delivered_stats(graph, grown.as_ref().unwrap_or(l), l)
    } else {
        space::space_stats(graph, l)
    });
    l.final_cost = Some(l.area + l.belts + other + l.spray_mess.unwrap_or(0.0));
    l.hurt = hurt::take();
}

/// looseRows({ ...L, graph: { rowSide } }, L.origin?.y ?? 0) 有没有（route.js）：排紧的行离分割线的距离还对不对
fn rows_off(graph: &Graph, l: &Layout, side: RowSide) -> bool {
    let off = l.origin.as_ref().map_or(0.0, |o| o.y);
    l.rows.iter().enumerate().any(|(r, row)| {
        if l.loose.as_ref().is_some_and(|x| x[r]) {
            return false;
        }
        let k = if side == RowSide::South {
            l.height - 1.0 - l.row_cy[r] - off
        } else {
            l.row_cy[r] + off
        };
        row.iter().any(|bid| {
            let g = graph.group(l.pos[bid].g);
            match (g.kmin, g.kmax) {
                (Some(lo), Some(hi)) => !(k >= lo && k <= hi),
                _ => false,
            }
        })
    })
}
