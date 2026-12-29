//! 约束检查、计数和打分（src/plan/layout/score.js）：scoreLayout 拼 route() 返回的布局（model 的 Layout），
//! preLegFloor、preLegWantFloor、preLegSorterFloor、preLegElevFloor 是 route.js 的 layout() 在高架之前、之中问 rejectFloor 的下限，
//! sorterPlanOf 排分拣器（scoreLayout 和 layout() 提前排时共用）。
//!
//! 下限为什么不超过最终代价、各问的先后，见 JS 的注释；这里照抄算式和加法的先后（提前拒绝的下限是最终代价同序的部分和，
//! 改了先后浮点和可能变大一点点，就不再是下限了）。
//!
//! 和 JS 不一样的地方（结果一样）：
//! - 惩罚文字的缓存（slowMemo、tracksMemo）、每条带长度的缓冲（pathLenBuf）只为快，不移：文字每次照拼，一字不差。
//! - rejectFloor 不在 opt 上，在 `RouteHooks` 里：preLegFloor 只看有没有，scoreLayout 调它。
//! - 分拣器的暂存（sorters::Scratch）由调用方给，留一份反复用。
//! - c.pos 在 RouteCtx 里是下标表；分拣器、估站位、估供电那几个模块收 PosView（sorters.rs），直接借 c 的，不复制。
//! - JS 读不到东西会抛 TypeError 的地方（块号不在 pos 里、物品不在 graph 里、段号越界）是上下文自己对不上，这里 panic；
//!   JS 会正常抛错的（未知分拣器、供电选项读不了）返回 RouteError。
//!
//! route.js 的 layout() 怎么串这几问（移 route() 时照抄；每个下限只在不是 None 时问 rejectFloor，只问一次，被拒就返回 Rejected { cost: 那个下限 }）：
//! 1. placeBlocks → routeItems → placeTracks → placePorts；
//! 2. floorPre = pre_leg_floor(c, hooks)（第一遍被拒时 routeStage = 1）；
//! 3. floorPre 不是 None 才问 pre_leg_want_floor(c, s)（写 c.want_counts；第一遍被拒时 routeStage = 2）；
//! 4. earlySorters（floorPre 不是 None、不是 quick、early_sorters 不是 false，Auto 走 earlyArm 的计时）：c.sorter_plan = Some(sorter_plan_of(c, s))，
//!    再问 pre_leg_sorter_floor(c, 那份)；
//! 5. noLift：c.sorter_plan 没有就用 sorter_plan_of 填上，再 rampLegs；quick：estimateLegs；别的：c.want_counts 有时 c.elev_ask = true，
//!    liftLegs 里的 elevAsk 是 f = pre_leg_elev_floor(c, 判死的段数)，f 不是 None 又被拒就 c.elev_rejected = Some(f)；liftLegs 回来
//!    c.elev_rejected 有就返回 Rejected；
//! 6. score_layout(c, hooks, s)；opt.no_lift 又没被拒时给布局加 no_lift = Some(true)。
// 照抄 JS 的写法：!(a >= b) 遇 NaN 和 a < b 不一样；区间判断照 JS 写两个比较
#![allow(clippy::neg_cmp_op_on_partial_ord, clippy::manual_range_contains)]
use crate::ctx::{side_no, RouteCtx, RouteError, SegTaps, SideLists, SorterPlan};
use crate::elevation::leg_least;
use crate::holes::{station_holes_in, HoleOpts, HoleScratch, HoleView};
use crate::power::{power_bands_in, power_type, PowerOpts, PowerScratch, PowerView};
use crate::roads::{road_stats_in, road_stats_legs, RoadScratch, RoadsAt};
use crate::shared::{is_lanky, lanky_hard_on, tallness, LANKY_RATIO, STATION_COLS, TOL};
use crate::sorters::{
    side_cap, sorter_counts, sorter_plan, speed_at, speed_table, PosView, Scratch, Slow,
    SorterInput, SorterOpts,
};
use crate::spray::spray_gap_cells;
use model::conv::Dict;
use model::golden::fast::HashSet;
use model::golden::fast::IndexMap;
use model::graph::Group;
use model::ids::{ItemKey, RealItem};
use model::layout::{
    Chain, Channel, Cont, HolePlan, Holes, LabGap, Layout, Leg, LegKind, Part, Penalty,
    PenaltyKind, Port, Pos, PowerPlan, Roads, RouteOutcome, Segment, Shape, Side, SprayGap,
    Station, Taste,
};
use model::options::{Opt, PenaltyTable, RouteHooks};
use model::state::{Block, SearchState};

// ---------- 小工具 ----------

/// 成品带没从左边出、口没挨在一处（opt.portSides）：每条、每多一处计这么多。够让退火空出一列绕过去，不够让它把图排大一圈
const OUT_STRAY: f64 = 120.0;

/// 进口（出口）没挨在一处：多分了几处。同一列、中间空不超过 3 行算挨着
fn apart(legs: &[Leg], inward: bool) -> f64 {
    let mut ls: Vec<(f64, f64)> = legs
        .iter()
        .filter(|l| l.seam.is_none() && l.kind_str() == if inward { "in" } else { "out" })
        .map(|l| (l.edge().expect("出入口"), l.py().expect("出入口")))
        .collect();
    ls.sort_by(|a, b| a.0.total_cmp(&b.0).then(a.1.total_cmp(&b.1)));
    ls.windows(2)
        .filter(|w| w[0].0 != w[1].0 || w[1].1 - w[0].1 > 4.0)
        .count() as f64
}

/// 各种成品的出口数超过运力所需的部分（入口的见 shape.entries）。all：没单独定的一条带最多运多少
fn spare_outs(legs: &[Leg], opt: &Opt, all: f64) -> f64 {
    let mut by: Vec<(RealItem, f64, f64)> = Vec::new(); // 哪种、几条、一共出多少
    for leg in legs {
        if !matches!(leg.kind, LegKind::Out(_)) {
            continue;
        }
        let k = leg.item_id.real();
        match by.iter_mut().find(|q| q.0 == k) {
            Some(q) => {
                q.1 += 1.0;
                q.2 += leg.rate;
            }
            None => by.push((k, 1.0, leg.rate)),
        }
    }
    by.iter()
        .map(|&(k, n, rate)| {
            jsmath::max(
                0.0,
                n - (rate / cap_of(opt, all, ItemKey(k.0)) - TOL).ceil(),
            )
        })
        .sum()
}

/// `${x}`：JS 的数转字符串
fn js(x: f64) -> String {
    jsmath::number_to_string(x)
}

/// Math.pow(2, e)：e 是 −1022…1023 的整数时直接拼出 2^e（准确值；平台的 pow 对 2 的整数次方给的也是准确值，
/// 这台 Mac 上 −1074…1023 逐个核过），别的照 jsmath::pow
fn pow2(e: f64) -> f64 {
    if e.fract() == 0.0 && (-1022.0..=1023.0).contains(&e) {
        f64::from_bits(((e as i64 + 1023) as u64) << 52)
    } else {
        jsmath::pow(2.0, e)
    }
}

/// JS 的真假（数）：0、NaN 是假
fn num_truthy(x: f64) -> bool {
    x != 0.0 && !x.is_nan()
}

/// Number.isInteger
fn is_int(x: f64) -> bool {
    x.is_finite() && x.trunc() == x
}

/// 数当 Map / Set 的键（SameValueZero：-0 和 +0 一样，NaN 和 NaN 一样）
fn num_key(x: f64) -> u64 {
    if x.is_nan() {
        f64::NAN.to_bits()
    } else {
        (x + 0.0).to_bits()
    }
}

/// arr[i]：越界是 undefined，参与运算得 NaN
fn at(v: &[f64], i: u32) -> f64 {
    v.get(i as usize).copied().unwrap_or(f64::NAN)
}

/// opt.pileRaw?.includes(itemId)
fn pile_raw_has(opt: &Opt, item: ItemKey) -> bool {
    opt.pile_raw.as_ref().is_some_and(|v| v.contains(&item))
}

/// 这种物品的产物带一条最多运多少（all：没单独定的）
fn cap_of(opt: &Opt, all: f64, item: ItemKey) -> f64 {
    crate::piling::item_pile_cap(
        opt.pile_items.as_deref(),
        belt_speed_of(opt.belt) * 60.0,
        opt.stack,
        opt.sorter_stack,
        item,
        all,
    )
}

/// BELT_SPEED[opt.belt]：不是 1、2、3 时 undefined（NaN）
fn belt_speed_of(belt: f64) -> f64 {
    if belt.fract() == 0.0 && (1.0..=3.0).contains(&belt) {
        data::belt_speed(belt as u32).unwrap_or(f64::NAN)
    } else {
        f64::NAN
    }
}

/// pos.get(bid).g
fn group_of<'a>(c: &RouteCtx<'a>, bid: &str) -> &'a Group {
    let p = c
        .pos_of(bid)
        .unwrap_or_else(|| panic!("pos 里没有块 {bid}"));
    c.graph.group(p.g)
}

/// pos.get(bid)，先猜它是 pos 的第 i 块（按 rows 的先后走时多半是），对不上再按块号查。返回 (第几块, 位置)
fn pos_near<'c>(c: &'c RouteCtx, i: usize, bid: &str) -> (usize, &'c Pos) {
    if let Some((k, &pi)) = c.pos.get_index(i) {
        if k == bid {
            return (i, &c.places[pi]);
        }
    }
    match c.pos.get_full(bid) {
        Some((i, _, &pi)) => (i, &c.places[pi]),
        None => panic!("pos 里没有块 {bid}"),
    }
}

/// graph.items.get(itemId).name
fn item_name<'a>(c: &RouteCtx<'a>, item: ItemKey) -> &'a str {
    &c.graph
        .items
        .get(&item)
        .unwrap_or_else(|| panic!("graph.items 里没有物品 {}", item.0))
        .name
}

/// c.pos 的只读视图（分拣器、估站位、估供电收这个），先后同 pos，不复制
fn pos_view<'c>(c: &'c RouteCtx) -> PosView<'c> {
    PosView::Ctx {
        pos: &c.pos,
        places: &c.places,
    }
}

/// JS 用数当对象的键（o[x]）：ToString(x)，-0 写 "0"
fn js_key(x: f64) -> String {
    jsmath::number_to_string(x)
}

/// 问 rejectFloor（没有就不拒）
fn ask(hooks: &mut RouteHooks, floor: f64) -> bool {
    match hooks.reject_floor.as_deref_mut() {
        Some(f) => f(floor),
        None => false,
    }
}

/// 劈开的段按继续走的那一半算（segLen）
fn seg_len(s: &Segment) -> f64 {
    match s.split {
        None => s.b - s.a + 1.0,
        Some(split) => match s.cont {
            Some(Cont::L) => split - s.a,
            Some(Cont::R) => s.b - split + 1.0,
            None => jsmath::max(split - s.a, s.b - split + 1.0),
        },
    }
}

/// 研究站夹带那一列的地面格数（gapLen）
fn gap_len(gp: &LabGap) -> f64 {
    gp.y1 - gp.y0 + 1.0
}

/// 高架段的格数，出入口不是段的端头时多算口那一格（legLen）
fn leg_len(l: &Leg) -> f64 {
    let port = !matches!(l.kind, LegKind::Link(_)) && !l.direct();
    l.cells.len() as f64 + if port { 1.0 } else { 0.0 }
}

/// 一段的地面插头格数（leg.stub?.length ?? 0）
fn stub_len(l: &Leg) -> f64 {
    l.stub().map_or(0, <[_]>::len) as f64
}

/// softKind：不影响可行的惩罚（只是提示或口味）；plan/place.js 判「只因细长不可行」时也用
pub fn soft_kind(k: PenaltyKind) -> bool {
    k.soft()
}

/// opt.penalty 里每一项都 ≥ 0（JS 的 for…in，另给的项也算）
fn penalty_table_nonneg(p: &PenaltyTable) -> bool {
    let base = [
        p.tracks,
        p.slots,
        p.shortfall,
        p.belt,
        p.clash,
        p.slow,
        p.long,
        p.level,
        p.route,
        p.fill,
        p.power,
        p.width,
        p.height,
        p.spray,
        p.lanky,
    ];
    base.iter().chain(p.extra.values()).all(|&v| v >= 0.0)
}

// ---------- 提前拒绝的下限 ----------

/// 提前问的下限能不能算、已经记下的惩罚（最终 penalty 的前缀子集）是多少：没有 rejectFloor、或者进最终代价的权重、惩罚有负的，
/// 返回 None（JS 的 null），调用方照常往下算
fn floor_pen(c: &RouteCtx, hooks: &RouteHooks) -> Option<f64> {
    let opt = c.opt;
    hooks.reject_floor.as_ref()?;
    if !(opt.area_weight >= 0.0
        && opt.sorter_len_weight >= 0.0
        && opt.level_weight >= 0.0
        && opt.single_weight >= 0.0
        && opt.split_weight >= 0.0
        && opt.far_weight >= 0.0
        && opt.entry_weight >= 0.0
        && opt.long_weight >= 0.0
        && opt.pyramid_weight >= 0.0
        && opt.turn_weight >= 0.0
        && opt.lift_weight >= 0.0)
    {
        return None;
    }
    if !penalty_table_nonneg(c.p()) {
        return None;
    }
    if c.penalties.iter().any(|x| !(x.amount >= 0.0)) {
        return None;
    }
    let mut pen = 0.0;
    for x in c.penalties.iter() {
        pen += x.amount;
    }
    // 一段一段定轨时已经知道有几根分拣器够不着（分拣器那一步照样数得出这么多，这里先算上）
    Some(pen + c.p().tracks * c.step_far)
}

/// 各行的高低定了（tracks.rs 的 stack_rows）、轨道还没重排、出入口还没放时的下限（[`early_floor`]），和算它用的几样
pub struct EarlyFloor {
    pub floor: f64,
    width: f64,
    cells: f64,
    pen: f64,
}

/// 不超过后面 [`pre_leg_floor`] 的下限：面积按总高和段的右端算，地面带按段长算；要接到边缘的出入口，段的端头不在边缘列上的，
/// 不管是沿地面接过去还是在边缘列另开一个口，至少多 1 格。物流站靠左侧时站还会加高，不算
pub fn early_floor(c: &RouteCtx, hooks: &RouteHooks) -> Option<EarlyFloor> {
    if c.side {
        return None;
    }
    let pen = floor_pen(c, hooks)?;
    let mut max_x = c.x_r - 1.0;
    let mut cells = 0.0;
    for s in &c.segments {
        max_x = jsmath::max(max_x, s.b);
        cells += s.b - s.a + 1.0;
    }
    if c.opt.free_ends != Some(true) {
        for l in &c.legs {
            if let Some((edge, end, _)) = edge_leg(c, l) {
                max_x = jsmath::max(max_x, edge);
                if !c.at_port(end, edge) {
                    cells += 1.0;
                }
            }
        }
    }
    let width = max_x + 1.0;
    Some(EarlyFloor {
        floor: width * c.height * c.opt.area_weight + cells + pen,
        width,
        cells,
        pen,
    })
}

/// 要接到边缘的出入口：边缘列、段的端头、从端头往边缘走的方向（出口按段的流向）。
/// 夹带的可能换到另一边出，接缝口在哪列另定，都返回 None
fn edge_leg(c: &RouteCtx, l: &Leg) -> Option<(f64, f64, f64)> {
    if l.seam.is_some() {
        return None;
    }
    match &l.kind {
        LegKind::In(x) => {
            let end = c.segments[x.to as usize].entry_x?;
            Some((x.edge, end, jsmath::sign(x.edge - end)))
        }
        LegKind::Out(x) if x.gap.is_none() => {
            let s = &c.segments[x.from as usize];
            Some((x.edge, s.exit_x?, s.dout))
        }
        _ => None,
    }
}

/// 接着 [`early_floor`] 再算紧一点，不超过后面的 [`pre_elev_floor`]（它总会问到，所以只是拒得早）：分拣器位的罚分、结构代价
/// 这时都定了，高架至少有几格也数得出来（段在第几条轨还没定，竖直那截按离得最近的两条轨算）。留 1e-6 盖过舍入
pub fn early_full_floor(c: &mut RouteCtx, e: &EarlyFloor) -> f64 {
    count_shape(c);
    let (opt, p) = (c.opt, c.p());
    let broken = p.route * 4.0;
    let mut legs = 0.0;
    for l in &c.legs {
        if let LegKind::Link(k) = &l.kind {
            // 同 elevation.rs 的 cells_link：段尾到竖直列、竖直那截、竖直列到段首前一格
            let (s0, s1) = (&c.segments[k.from as usize], &c.segments[k.to as usize]);
            let (lo, hi) = (s0.ch.min(s1.ch) as usize, s0.ch.max(s1.ch) as usize);
            let rise = if lo == hi {
                0.0
            } else {
                c.channels[hi].base - (c.channels[lo].base + c.channels[lo].n - 1.0)
            };
            let out = (k.xv - s0.exit_x.unwrap_or(0.0)) * s0.dout;
            let back = (s1.entry_x.unwrap_or(0.0) - k.xv) * s1.dir - 1.0;
            let n = jsmath::max(0.0, out) + rise + jsmath::max(0.0, back);
            legs += jsmath::min(leg_least(opt, n), broken);
        } else if opt.free_ends != Some(true) {
            // 沿地面接到边缘的也要这么多格，有一格算在 e 里了。流向背着边缘的出口最少只有两格，不算
            if let Some((edge, end, d)) = edge_leg(c, l).filter(|x| !c.at_port(x.1, x.0)) {
                legs += jsmath::min(jsmath::max(0.0, (edge - end) * d - 1.0), broken);
            }
        }
    }
    let mut pen = add_slots_pen(c, e.pen);
    pen += fill_pen(c, e.width);
    let shape = shape_cost(c, e.width);
    e.width * c.height * opt.area_weight + e.cells + legs + pen + shape - 1e-6
}

/// preLegFloor(c)：高架之前按最终代价的下限问一次（route.js 的 layout() 在 placePorts 之后调）
pub fn pre_leg_floor(c: &RouteCtx, hooks: &RouteHooks) -> Option<f64> {
    let pen = floor_pen(c, hooks)?;
    Some(pre_leg_base(c) + pen)
}

/// 高架前的下限里不含惩罚的那两项：面积下限 × areaWeight + 地面带，和最终代价开头同一个先后（preLegBase）
fn pre_leg_base(c: &RouteCtx) -> f64 {
    // 面积下限：少了高架格子那一项（最终 maxX 只会更大）
    let mut max_x = c.x_r - 1.0;
    for s in &c.segments {
        max_x = jsmath::max(max_x, s.b);
    }
    for p in &c.ports {
        max_x = jsmath::max(max_x, p.x);
    }
    let area_lb = (max_x + 1.0) * c.height;
    // 地面带（和 scoreLayout 算 groundBelts 同一个算法）
    let mut seg_cells = 0.0;
    for s in &c.segments {
        seg_cells += s.b - s.a + 1.0;
    }
    let mut port_cells = 0.0;
    for p in &c.ports {
        if p.direct != Some(true) {
            port_cells += 1.0;
        }
    }
    let mut stub_cells = 0.0;
    for l in &c.legs {
        stub_cells += stub_len(l);
    }
    area_lb * c.opt.area_weight + (seg_cells + port_cells + stub_cells)
}

/// 分拣器的输入（JS 的 { rows, pos, rowCy, rowBelow, rowAbove, channels, segments }）
fn sorter_input<'a>(c: &'a RouteCtx) -> SorterInput<'a> {
    SorterInput {
        rows: c.rows,
        pos: pos_view(c),
        row_below: &c.row_below,
        row_above: &c.row_above,
        channels: &c.channels,
        segments: &c.segments,
        taps: Some(&c.taps),
        counted: false,
    }
}

fn sorter_err(e: crate::sorters::SorterError) -> RouteError {
    RouteError::new(e.to_string())
}

/// sorterPlanOf(c)：排分拣器（scoreLayout 和 route.js 的 layout() 提前排时共用）
pub fn sorter_plan_of(c: &RouteCtx, s: &mut Scratch) -> Result<SorterPlan, RouteError> {
    let opt = c.opt;
    let o = SorterOpts {
        sorter: opt.sorter,
        headroom: opt.headroom,
        fourth_track: opt.fourth_track,
        wide_tracks: opt.wide_tracks,
        cache: opt.sorter_cache,
        count_only: false,
    };
    let l = SorterInput {
        counted: c.want_no != 0 && c.want_no == s.counted(),
        ..sorter_input(c)
    };
    sorter_plan(s, c.graph, &l, &c.sides, &o).map_err(sorter_err)
}

/// 分拣器的 clash → shortfall → tracks → slow 逐条加到 pen 上（和 scoreLayout 记的先后一样）
fn add_plan_pen(p: &PenaltyTable, plan: &SorterPlan, mut pen: f64) -> f64 {
    if num_truthy(plan.clashes) {
        pen += p.clash * plan.clashes;
    }
    for _ in &plan.starved {
        pen += p.shortfall;
    }
    for _ in &plan.too_long {
        pen += p.tracks;
    }
    for _ in &plan.slow {
        pen += p.slow;
    }
    pen
}

/// 分拣器长度代价：和 scoreLayout 的 sorterLengths[2]、[3] 一样按 === 数
fn sorter_len_cost(plan: &SorterPlan, weight: f64) -> f64 {
    let (mut n2, mut n3) = (0.0, 0.0);
    for so in &plan.sorters {
        if so.length == 2.0 {
            n2 += 1.0;
        } else if so.length == 3.0 {
            n3 += 1.0;
        }
    }
    (n2 + 2.0 * n3) * weight
}

/// preLegSorterFloor(c, plan)：earlySorters 时分拣器挪到高架之前排，用它的惩罚和长度代价把 preLegFloor 补紧再问一次。
/// 调用方只在 preLegFloor 不是 None 时来；新用到的几项有负的返回 None。不往 c.penalties 里记东西
pub fn pre_leg_sorter_floor(c: &RouteCtx, plan: &SorterPlan) -> Option<f64> {
    let (opt, p) = (c.opt, c.p());
    if !(p.slots >= 0.0
        && p.clash >= 0.0
        && p.shortfall >= 0.0
        && p.tracks >= 0.0
        && p.slow >= 0.0
        && opt.sorter_len_weight >= 0.0)
    {
        return None;
    }
    let pen = add_plan_pen(p, plan, pre_leg_slots_pen(c));
    Some(pre_leg_base(c) + pen + sorter_len_cost(plan, opt.sorter_len_weight))
}

/// 已经记下的惩罚，再加上分拣器位（slots，同 scoreLayout 开头：按块、先下侧后上侧）
fn pre_leg_slots_pen(c: &RouteCtx) -> f64 {
    let mut pen = 0.0;
    for x in c.penalties.iter() {
        pen += x.amount;
    }
    add_slots_pen(c, pen)
}

/// 分拣器位（slots）逐条加到 pen 上
fn add_slots_pen(c: &RouteCtx, mut pen: f64) -> f64 {
    let p = c.p();
    for (i, &pi) in c.pos.values().enumerate() {
        let g = c.graph.group(c.places[pi].g);
        let nb = c.sides.len_of(side_no(i, Side::Bottom)) as f64;
        let cb = side_cap(g, Side::Bottom);
        if nb > cb {
            pen += p.slots * (nb - cb);
        }
        let nt = c.sides.len_of(side_no(i, Side::Top)) as f64;
        let ct = side_cap(g, Side::Top);
        if nt > ct {
            pen += p.slots * (nt - ct);
        }
    }
    pen
}

/// preLegWantFloor(c)：preLegFloor 没拒之后、提前排分拣器之前，补上分拣器位、够不着、太慢再问一次。
/// 只在开了供电或估站位时问（不问返回 None）。把数出来的够不着、太慢写进 c.want_counts（preLegElevFloor 接着用）；不往 c.penalties 里记东西
pub fn pre_leg_want_floor(c: &mut RouteCtx, s: &mut Scratch) -> Result<Option<f64>, RouteError> {
    let (opt, p) = (c.opt, c.p());
    if !(opt.power.is_some() || opt.station_holes == Some(true)) {
        return Ok(None);
    }
    if !(p.slots >= 0.0 && p.tracks >= 0.0 && p.slow >= 0.0) {
        return Ok(None);
    }
    let mut pen = pre_leg_slots_pen(c);
    let counts = sorter_counts(
        s,
        c.graph,
        &sorter_input(c),
        &c.sides,
        opt.sorter,
        opt.headroom,
    )
    .map_err(sorter_err)?;
    pen = add_count_pen(p, counts.n_too_long, counts.n_slow, pen);
    c.want_counts = Some(counts);
    c.want_no = s.counted();
    Ok(Some(pre_leg_base(c) + pen))
}

/// 够不着（每条一个 P.tracks）→ 太慢（每条一个 P.slow）逐条加（JS 的 for (i = 0; i < n; i++)）
fn add_count_pen(p: &PenaltyTable, n_too_long: f64, n_slow: f64, mut pen: f64) -> f64 {
    let mut i = 0.0;
    while i < n_too_long {
        pen += p.tracks;
        i += 1.0;
    }
    let mut i = 0.0;
    while i < n_slow {
        pen += p.slow;
        i += 1.0;
    }
    pen
}

/// preLegElevFloor(c, nDead)：route.js 的 elevAsk 调（liftLegs 贪心放层之后、局部搜索之前），在 preLegWantFloor（或提前排的分拣器）那一问上
/// 补上高架已判死的 nDead 段（每段 P.route × 4）。只在 preLegWantFloor 问过时问（c.want_counts 有），没问过返回 None
pub fn pre_leg_elev_floor(c: &RouteCtx, n_dead: usize) -> Option<f64> {
    let (opt, p) = (c.opt, c.p());
    let counts = c.want_counts.as_ref()?;
    let mut pen = 0.0;
    for x in c.penalties.iter() {
        pen += x.amount;
    }
    for _ in 0..n_dead {
        pen += p.route * 4.0;
    }
    pen = add_slots_pen(c, pen);
    match &c.sorter_plan {
        None => {
            pen = add_count_pen(p, counts.n_too_long, counts.n_slow, pen);
            Some(pre_leg_base(c) + pen)
        }
        // 提前排过分拣器：clash → shortfall → tracks → slow 和长度代价照 preLegSorterFloor
        Some(plan) => {
            pen = add_plan_pen(p, plan, pen);
            Some(pre_leg_base(c) + pen + sorter_len_cost(plan, opt.sorter_len_weight))
        }
    }
}

// ---------- 打分 ----------

/// 估站位的选项（holeOptsOf）：站型、额外格子、块外的站（avoidStations）、不接站的物品（westItems）
fn hole_opts_of(opt: &Opt) -> HoleOpts<'_> {
    let mut o = HoleOpts {
        slots: opt.station_slots.as_ref().and_then(Option::as_ref),
        ty: opt.station_type,
        ..HoleOpts::default()
    };
    if let Some(av) = &opt.avoid_stations {
        o.avoid = Some(av.as_slice());
    }
    if let Some(w) = opt.west_items.as_ref().filter(|w| !w.is_empty()) {
        o.west = Some(w.as_slice());
    }
    o
}

/// scoreLayout 记的一条惩罚（c.score_pens，接在 c.penalties 后面，先后同 JS 的 c.penalties）：先只记种类、数和拼字要的东西，
/// 要字时（c.to_v()、拼 JS 那份布局）再拼（[`ScorePen::to_penalty`]）。慢的、够不着的分拣器每台一条，一张布局几十上百条，
/// 搜索时只看数，当场拼字、复制块号白花时间
#[derive(Clone, Debug, PartialEq)]
pub struct ScorePen {
    pub kind: PenaltyKind,
    pub amount: f64,
    what: PenWhat,
}

/// 拼字要的东西
#[derive(Clone, Debug, PartialEq)]
enum PenWhat {
    /// 少见的几种：字、块号当场拼好
    Text {
        msg: String,
        bids: Option<Vec<String>>,
        item: Option<ItemKey>,
    },
    /// 上下两侧分拣器在同一列的处数
    Clash(f64),
    /// 分拣器安排里的第几条断料、够不着、太慢
    Starved(u32),
    TooLong(u32),
    Slow(u32),
    /// 行利用率和下限
    Fill(f64, f64),
}

impl ScorePen {
    fn text(
        kind: PenaltyKind,
        amount: f64,
        msg: String,
        bids: Option<Vec<String>>,
        item: Option<ItemKey>,
    ) -> Self {
        ScorePen {
            kind,
            amount,
            what: PenWhat::Text { msg, bids, item },
        }
    }

    /// 拼成 JS 那样的一条（字和 scoreLayout 当场拼的一字不差）。plan 是打分用的分拣器安排（断料、够不着、太慢的从这里取）
    pub fn to_penalty(&self, plan: Option<&SorterPlan>) -> Penalty {
        let plan = || plan.expect("分拣器的惩罚要有分拣器的安排");
        let (msg, bids, item) = match &self.what {
            PenWhat::Text { msg, bids, item } => (msg.clone(), bids.clone(), *item),
            PenWhat::Clash(n) => (format!("{} 处上下两侧分拣器在同一列", js(*n)), None, None),
            PenWhat::Starved(i) => {
                let plan = plan();
                let st = &plan.starved[*i as usize];
                (
                    format!(
                        "{}#{} 的取料分拣器在所有出料点上游，拿不到货",
                        plan.str(st.group),
                        st.building
                    ),
                    Some(vec![plan.str(st.bid).to_string()]),
                    None,
                )
            }
            PenWhat::TooLong(i) => {
                let plan = plan();
                let t = &plan.too_long[*i as usize];
                (
                    format!(
                        "{} 的「{}」要伸 {} 格才够得着轨道，超过 3 格",
                        plan.str(t.group),
                        plan.str(t.item),
                        js(t.length)
                    ),
                    Some(vec![plan.str(t.bid).to_string()]),
                    Some(t.item_id),
                )
            }
            PenWhat::Slow(i) => {
                let plan = plan();
                let sl = &plan.slow[*i as usize];
                (
                    slow_msg(plan, sl),
                    Some(vec![plan.str(sl.bid).to_string()]),
                    Some(sl.item_id),
                )
            }
            PenWhat::Fill(fill, min) => (
                format!(
                    "行利用率 {}%，低于 {}%",
                    jsmath::to_fixed(fill * 100.0, 0),
                    jsmath::to_fixed(min * 100.0, 0)
                ),
                None,
                None,
            ),
        };
        Penalty {
            kind: self.kind,
            amount: self.amount,
            msg,
            bids,
            item,
            leg: None,
            ch: None,
            bare: false,
        }
    }

    /// 这条提到的块（同 to_penalty 的 bids，没有时不调），依次交给 f
    fn each_bid<'s>(&'s self, plan: &'s SorterPlan, f: &mut impl FnMut(&'s str)) {
        match &self.what {
            PenWhat::Text { bids, .. } => {
                for b in bids.iter().flatten() {
                    f(b);
                }
            }
            PenWhat::Starved(i) => f(plan.str(plan.starved[*i as usize].bid)),
            PenWhat::TooLong(i) => f(plan.str(plan.too_long[*i as usize].bid)),
            PenWhat::Slow(i) => f(plan.str(plan.slow[*i as usize].bid)),
            PenWhat::Clash(_) | PenWhat::Fill(..) => {}
        }
    }
}

/// score_pens 拼成字接在 out 后面（先后不变）。同一块的各台工厂挨着各记一条太慢、内容一样：和上一条的几个值都相同时
/// 直接用上一条的字（JS 的 slowMemo 也是为这个）
fn pens_out(pens: &[ScorePen], plan: &SorterPlan, out: &mut Vec<Penalty>) {
    let mut last: Option<(&Slow, String)> = None;
    for x in pens {
        let PenWhat::Slow(i) = x.what else {
            out.push(x.to_penalty(Some(plan)));
            continue;
        };
        let sl = &plan.slow[i as usize];
        let msg = match &last {
            Some((l, msg))
                if plan.str(sl.group) == plan.str(l.group)
                    && plan.str(sl.item) == plan.str(l.item)
                    && sl.k == l.k
                    && sl.length == l.length
                    && sl.rate == l.rate =>
            {
                msg.clone()
            }
            _ => {
                let msg = slow_msg(plan, sl);
                last = Some((sl, msg.clone()));
                msg
            }
        };
        out.push(Penalty {
            kind: x.kind,
            amount: x.amount,
            msg,
            bids: Some(vec![plan.str(sl.bid).to_string()]),
            item: Some(sl.item_id),
            leg: None,
            ch: None,
            bare: false,
        });
    }
}

/// 「用 k 根 length 格长的分拣器也不够快」
fn slow_msg(plan: &SorterPlan, sl: &Slow) -> String {
    format!(
        "{} 的「{}」用 {} 根 {} 格长的分拣器也不够快（每台需 {}/分），换更快的分拣器",
        plan.str(sl.group),
        plan.str(sl.item),
        js(sl.k),
        js(sl.length),
        jsmath::to_fixed(sl.rate, 0)
    )
}

/// 工厂本体占的格（喷涂空当那一问）：坐标都是整数、y 在 gk 不撞号的范围里时按矩形判；有别的情况时照 JS 建 gk 键的集合
struct Solid<'p> {
    /// pos 里的块（先后同 pos）和它们的组
    blocks: Vec<(&'p Pos, &'p Group)>,
    row_cy: &'p [f64],
    rect_ok: bool,
    set: Option<HashSet<u64>>,
}

impl Solid<'_> {
    /// gk(x, y)：JS 的数字键 (x + 16)·4096 + y + 16（不是整数时照样算，当 Set 的键）
    fn gk(x: f64, y: f64) -> u64 {
        num_key((x + 16.0) * 4096.0 + y + 16.0)
    }

    fn at(&mut self, qx: f64, qy: f64) -> bool {
        if self.rect_ok && is_int(qx) && is_int(qy) && qy >= -16.0 && qy < 4080.0 {
            for &(p, g) in &self.blocks {
                let cy = at(self.row_cy, p.row);
                if qy < cy - g.body_below || qy > cy + g.body_above {
                    continue;
                }
                let hw = (g.body_width - 1.0) / 2.0;
                if p.centers.iter().any(|&cx| cx - hw <= qx && qx <= cx + hw) {
                    return true;
                }
            }
            return false;
        }
        if self.set.is_none() {
            let mut set = HashSet::default();
            for &(p, g) in &self.blocks {
                let hw = (g.body_width - 1.0) / 2.0;
                let cy = at(self.row_cy, p.row);
                for &cx in &p.centers {
                    let mut x = cx - hw;
                    while x <= cx + hw {
                        let mut y = cy - g.body_below;
                        while y <= cy + g.body_above {
                            set.insert(Self::gk(x, y));
                            y += 1.0;
                        }
                        x += 1.0;
                    }
                }
            }
            self.set = Some(set);
        }
        self.set
            .as_ref()
            .expect("刚建好")
            .contains(&Self::gk(qx, qy))
    }
}

/// scoreLayout(c)：约束检查与计数（分拣器落位、各类惩罚、面积与带数、结构代价、口味）、提前拒绝的两问、估站位和供电，
/// 拼成 route() 返回的布局。往 c 里记惩罚（c.score_pens，先后照 JS 的 c.penalties）、给有格子的高架段写 road、写 c.roads（两问都过了才写）。
/// 被 rejectFloor 拒了返回 Rejected（cost 是当时的下限）。布局里的段、高架段这些是从 c 复制的，c 照 JS 留着（对拍 c 用）
pub fn score_layout(
    c: &mut RouteCtx,
    hooks: &mut RouteHooks,
    s: &mut Scratch,
) -> Result<RouteOutcome, RouteError> {
    Ok(
        match score_impl(c, hooks, s, &mut ScoreScratch::default(), false)? {
            Routed::Rejected { cost } => RouteOutcome::Rejected { cost },
            Routed::Done(l) => {
                RouteOutcome::Done(Box::new(l.into_layout(c.rows, c.pads, c.blocks)))
            }
        },
    )
}

/// route() 搜索时用的 scoreLayout：算的、问的和 [`score_layout`] 一样，只是不拼 JS 那份布局，返回 [`Scored`]
/// （c 的字段挪过去、不复制；惩罚的字、hot、sorterLengths、路网统计要时再拼）。估供电这些的缓冲借 b 的。
/// c 打完分就扔（之后只有 cols 还有用）：被挪走的字段（段、高架段、带、惩罚……）变成空的，c.roads 不写、高架段的 road 拼布局时才写
pub fn score_layout_take(
    c: &mut RouteCtx,
    hooks: &mut RouteHooks,
    s: &mut Scratch,
    b: &mut ScoreScratch,
) -> Result<Routed, RouteError> {
    score_impl(c, hooks, s, b, true)
}

/// 打分反复用的缓冲（route() 的 RouteScratch 里留一份）：估供电（power.rs）、估站位（holes.rs）、路网统计（roads.rs）。
/// 每次用之前都重置，结果和它以前装过什么无关
#[derive(Default)]
pub struct ScoreScratch {
    power: PowerScratch,
    holes: HoleScratch,
    roads: RoadScratch,
}

/// route() 搜索时的结果：被 rejectFloor 拒了（cost 是当时的下限），或者打完分的布局
#[derive(Clone, Debug, PartialEq)]
pub enum Routed {
    Rejected { cost: f64 },
    Done(Box<Scored>),
}

impl Routed {
    /// 拒时的下限或排完的代价
    pub fn cost(&self) -> f64 {
        match self {
            Routed::Rejected { cost } => *cost,
            Routed::Done(l) => l.cost,
        }
    }

    /// 拼成 JS 那份结果（state 是这次 route() 的排法：rows、pads、blocks 从它拿）
    pub fn into_outcome(self, state: &SearchState) -> RouteOutcome {
        match self {
            Routed::Rejected { cost } => RouteOutcome::Rejected { cost },
            Routed::Done(l) => RouteOutcome::Done(Box::new(l.into_layout_of(state))),
        }
    }
}

/// 打完分、还没拼成 JS 那份布局（model 的 Layout）的结果：搜索时每个候选只看代价、可行、hot，用不着惩罚的字。
/// 和 Layout 比：没有 rows、pads、blocks（是排法里的，拼的时候从排法拿）；sorterList 是 plan.sorters；
/// 惩罚、hot、sorterLengths 要时再拼（[`Scored::into_layout`]；[`Scored::penalties`]、[`Scored::hot`] 只看不拼字）；
/// route_lite 出的还没算路网统计（roads，各高架段的 road 也还空着），拼布局时算。别的字段同 Layout
#[derive(Clone, Debug, PartialEq)]
pub struct Scored {
    /// 块的位置：c 的 pos（块号 → places 的下标）和 places 挪过来（[`Scored::pos`] 看；拼布局时拼成 IndexMap<块号, Pos>）
    pos_keys: IndexMap<String, usize>,
    places: Vec<Pos>,
    pub row_cy: Vec<f64>,
    pub row_below: Vec<f64>,
    pub row_above: Vec<f64>,
    pub channels: Vec<Channel>,
    /// 段的 taps 空着，在 taps 里（拼布局时写）
    pub segments: Vec<Segment>,
    pub taps: SegTaps,
    pub legs: Vec<Leg>,
    pub ports: Vec<Port>,
    pub chains: Vec<Chain>,
    /// 每块上下两侧各接哪些物品（按 pos_keys 的下标；拼布局时拼成 IndexMap<块号, Sides>）
    pub sides: SideLists,
    pub width: f64,
    pub height: f64,
    pub area: f64,
    pub fill: f64,
    pub belts: f64,
    pub air_belts: f64,
    pub longest_belt: f64,
    pub longest_belt_item: Option<ItemKey>,
    pub sorters: f64,
    /// 分拣器的安排：sorterList 就是它的 sorters；断料、够不着、太慢的惩罚的字从这里拼
    pub plan: SorterPlan,
    /// 研究站夹带的侧面分拣器根数（sorterLengths 的「1」要加上）
    n_gap_sorters: f64,
    pub factories: f64,
    /// route() 前几步（布线、分轨、出入口、高架）记的惩罚，字已拼好
    pre_pens: Vec<Penalty>,
    /// scoreLayout 记的，接在 pre_pens 后面
    pens: Vec<ScorePen>,
    pub penalty: f64,
    pub feasible: bool,
    pub power_plan: Option<PowerPlan>,
    pub power_holes: Vec<HolePlan>,
    pub streets: Vec<f64>,
    /// 路网统计（roadStats）：route_lite（take）时不算（搜索用不着），拼布局时按 roads_at 算、同时写各高架段的 road。
    /// 只读高架段的格子和那几个数，打完分以后都不变，晚算结果一样
    roads: Option<Roads>,
    roads_at: RoadsAt,
    pub trunk: Option<f64>,
    pub stations: Vec<Station>,
    pub holes: Option<Holes>,
    pub shape: Shape,
    pub cost: f64,
    pub level_cost: f64,
    pub taste: Taste,
    pub quick: bool,
    pub lab_gaps: Option<Vec<LabGap>>,
    /// route.js 在 noLift 时加（只写 true）
    pub no_lift: Option<bool>,
    /// 跨线图的一块放回原来间距的行（route.js 的 looseRows），没有时 None
    pub loose: Option<Vec<bool>>,
}

impl Scored {
    /// L.pos（块号 → 位置，先后同 JS 的 Map）
    pub fn pos(&self) -> PosView<'_> {
        PosView::Ctx {
            pos: &self.pos_keys,
            places: &self.places,
        }
    }

    /// 块位置的两张表（块号 → places 的下标、places）挪出来，还给 RouteScratch 的缓冲（挪完 pos() 是空的）
    pub(crate) fn take_pos(&mut self) -> (IndexMap<String, usize>, Vec<Pos>) {
        (
            std::mem::take(&mut self.pos_keys),
            std::mem::take(&mut self.places),
        )
    }

    /// 惩罚的 (种类, 数)，先后同 JS 的 L.penalties
    pub fn penalties(&self) -> impl Iterator<Item = (PenaltyKind, f64)> + '_ {
        self.pre_pens
            .iter()
            .map(|x| (x.kind, x.amount))
            .chain(self.pens.iter().map(|x| (x.kind, x.amount)))
    }

    /// L.hot：和惩罚有关的块，按第一次出现的先后去重
    pub fn hot<'s>(&'s self) -> Vec<&'s str> {
        let mut hot: Vec<&str> = Vec::new();
        let mut seen: HashSet<&str> = HashSet::default();
        let mut add = |b: &'s str| {
            if seen.insert(b) {
                hot.push(b);
            }
        };
        for x in &self.pre_pens {
            for b in x.bids.iter().flatten() {
                add(b);
            }
        }
        for x in &self.pens {
            x.each_bid(&self.plan, &mut add);
        }
        hot
    }

    /// 拼成 JS 那份布局，rows、pads、blocks 从排法拿
    pub fn into_layout_of(self, state: &SearchState) -> Layout {
        self.into_layout(&state.rows, &state.pads, state.blocks.as_ref())
    }

    /// 拼成 JS 那份布局（score.js 结尾的 result）：惩罚拼字、hot、按长度数分拣器
    pub fn into_layout(
        self,
        rows: &[Vec<String>],
        pads: &Dict<f64>,
        blocks: Option<&Dict<Block>>,
    ) -> Layout {
        let mut legs = self.legs;
        let roads = match self.roads {
            Some(r) => r,
            None => road_stats_legs(&mut RoadScratch::default(), &mut legs, &self.roads_at),
        };
        let mut penalties = self.pre_pens;
        pens_out(&self.pens, &self.plan, &mut penalties);
        // 和惩罚有关的块：按第一次出现的先后去重
        let mut hot: Vec<String> = Vec::new();
        let mut seen: HashSet<&str> = HashSet::default();
        for x in &penalties {
            for b in x.bids.iter().flatten() {
                if seen.insert(b.as_str()) {
                    hot.push(b.clone());
                }
            }
        }
        // 分拣器按长度数根数：键 1、2、3 先占好（整数键的先后固定），别的长度照 JS 的对象键加
        let mut sorter_lengths: Dict<f64> = Dict::new();
        for k in ["1", "2", "3"] {
            sorter_lengths.insert(k, 0.0);
        }
        // 别的长度先按第一次出现的先后数好，再一种插一次（和逐根插、每次加 1 的结果一样：键第一次插进去时就定了位置）
        let (mut n1, mut n2, mut n3) = (0.0, 0.0, 0.0);
        let mut other: Vec<(u64, f64, f64)> = Vec::new(); // (键, 长度, 根数)
        for so in &self.plan.sorters {
            let len = so.length;
            if len == 1.0 {
                n1 += 1.0;
            } else if len == 2.0 {
                n2 += 1.0;
            } else if len == 3.0 {
                n3 += 1.0;
            } else {
                let k = num_key(len);
                match other.iter_mut().find(|e| e.0 == k) {
                    Some(e) => e.2 += 1.0,
                    None => other.push((k, len, 1.0)),
                }
            }
        }
        for (_, len, n) in other {
            sorter_lengths.insert(js_key(len), n);
        }
        sorter_lengths.insert("1", n1 + self.n_gap_sorters);
        sorter_lengths.insert("2", n2);
        sorter_lengths.insert("3", n3);
        let places = self.places;
        let mut segments = self.segments;
        self.taps.fill(&places, &mut segments);
        let sides = self.sides.to_map(self.pos_keys.keys());
        let pos = self
            .pos_keys
            .into_iter()
            .map(|(b, i)| (b, places[i].clone()))
            .collect();
        Layout {
            rows: rows.to_vec(),
            pads: pads.clone(),
            blocks: blocks.cloned(),
            pos,
            row_cy: self.row_cy,
            row_below: self.row_below,
            row_above: self.row_above,
            channels: self.channels,
            segments,
            legs,
            ports: self.ports,
            chains: self.chains,
            sides,
            width: self.width,
            height: self.height,
            area: self.area,
            fill: self.fill,
            belts: self.belts,
            air_belts: self.air_belts,
            longest_belt: self.longest_belt,
            longest_belt_item: self.longest_belt_item,
            sorters: self.sorters,
            sorter_list: self.plan.sorter_list(),
            sorter_lengths,
            factories: self.factories,
            penalties,
            penalty: self.penalty,
            hot,
            feasible: self.feasible,
            power_plan: self.power_plan,
            power_holes: self.power_holes,
            streets: self.streets,
            roads,
            trunk: self.trunk,
            stations: self.stations,
            holes: self.holes,
            shape: self.shape,
            cost: self.cost,
            level_cost: self.level_cost,
            taste: self.taste,
            quick: self.quick,
            lab_gaps: self.lab_gaps,
            no_lift: self.no_lift,
            loose: self.loose,
            // 后处理加的（plan/src/finish/），搜索不写
            lane_repair: None,
            station_type: None,
            station_mode: None,
            attach_kept: None,
            power_reserve: None,
            grounded_belts: None,
            warper_notes: None,
            warper_links: None,
            pilers: None,
            coaters: None,
            pro_lines: None,
            addon_notes: None,
            spray_missed: None,
            stack_short: None,
            spray_mess: None,
            way_out: None,
            hurt: None,
            reroute: None,
            power: None,
            origin: None,
            ports_out: None,
            delivery: None,
            space: None,
            final_cost: None,
        }
    }
}

/// take 时挪走、不然复制
fn grab<T: Clone + Default>(take: bool, x: &mut T) -> T {
    if take {
        std::mem::take(x)
    } else {
        x.clone()
    }
}

/// 结构代价里和高架怎么定层无关的几个数：一排一台、无故拆块、隔着行、多开入口（long、cost 留给调用方）
fn shape_counts(c: &RouteCtx) -> Shape {
    let (graph, opt) = (c.graph, c.opt);
    let mut shape = Shape {
        single: 0.0,
        split: 0.0,
        far: 0.0,
        entries: 0.0,
        long: 0.0,
        cost: 0.0,
    };
    let mut gi = 0; // rows 摊平的先后一般就是 pos 的先后：先猜下一块
    for row in c.rows {
        let mut n = 0.0;
        for bid in row {
            let (i, pp) = pos_near(c, gi, bid);
            gi = i + 1;
            n += pp.n;
        }
        if n == 1.0 {
            shape.single += 1.0;
        }
    }
    let usable_w = match opt.max_width.filter(|&x| num_truthy(x)) {
        Some(mw) => mw - if c.side { STATION_COLS + 1.0 } else { 2.0 },
        None => f64::INFINITY,
    };
    for g in &graph.groups {
        // blocksOf.get(g.id)（places 的下标，没有时空的）
        let bl: &[usize] = c.blocks_of.get(&g.id).map_or(&[], Vec::as_slice);
        let need = if usable_w.is_finite() {
            jsmath::max(1.0, (g.width / usable_w).ceil())
        } else {
            1.0
        };
        shape.split += jsmath::max(0.0, bl.len() as f64 - need);
        if bl.len() < 2 {
            continue; // 只有一块的组隔不了行
        }
        // 各块所在的行去重后，相邻两行之间空出的行数之和 = (最大 − 最小) − (行数 − 1)
        let mut lo = f64::INFINITY;
        let mut hi = f64::NEG_INFINITY;
        let mut nr = 0.0;
        for (i, &k) in bl.iter().enumerate() {
            let r = c.places[k].row;
            if bl[..i].iter().any(|&x| c.places[x].row == r) {
                continue;
            }
            nr += 1.0;
            let r = r as f64;
            if r < lo {
                lo = r;
            }
            if r > hi {
                hi = r;
            }
        }
        shape.far += hi - lo - (nr - 1.0);
    }
    // 同一种原料的入口数（按第一次出现的先后）超过运力所需的部分
    for (i, l) in c.legs.iter().enumerate() {
        if !matches!(l.kind, LegKind::In(_)) {
            continue;
        }
        let item = l.item_id;
        let is_in = |m: &Leg| matches!(m.kind, LegKind::In(_)) && m.item_id == item;
        if c.legs[..i].iter().any(is_in) {
            continue;
        }
        let n = 1 + c.legs[i + 1..].iter().filter(|m| is_in(m)).count();
        let cons = &graph
            .items
            .get(&item)
            .unwrap_or_else(|| panic!("graph.items 里没有物品 {}", item.0))
            .consumers;
        let mut total = 0.0;
        for k in cons {
            total += k.rate;
        }
        let cap = if pile_raw_has(opt, item) {
            cap_of(opt, c.pile_cap, item)
        } else {
            c.raw_cap
        };
        shape.entries += jsmath::max(0.0, n as f64 - (total / cap - TOL).ceil());
    }
    shape
}

/// 土地利用率：工厂行里被工厂占满的比例；站列那几列本来就不放工厂，不算进分母
fn fill_of(c: &RouteCtx, width: f64) -> f64 {
    let mut factory_cols = 0.0;
    for (_, pp) in c.pos_iter() {
        factory_cols += pp.n * c.graph.group(pp.g).pitch;
    }
    if c.r > 0 {
        factory_cols
            / (c.r as f64 * jsmath::max(1.0, width - if c.side { STATION_COLS } else { 0.0 }))
    } else {
        0.0
    }
}

/// 太空的罚分
fn fill_pen(c: &RouteCtx, width: f64) -> f64 {
    let fill = fill_of(c, width);
    if fill < c.opt.min_fill {
        jsmath::round(c.p().fill * (c.opt.min_fill - fill) * (width * c.height))
    } else {
        0.0
    }
}

/// 结构代价的几个数（shape_counts）和轨道、高架怎么排无关：一张里数一次，留在 c.shape
fn count_shape(c: &mut RouteCtx) {
    if c.shape.is_none() {
        c.shape = Some(shape_counts(c));
    }
}

/// 结构代价里不看高架的几项
fn shape_cost(c: &RouteCtx, width: f64) -> f64 {
    let opt = c.opt;
    let sh = c.shape.as_ref().expect("count_shape 数过");
    sh.single * opt.single_weight * width
        + sh.split * opt.split_weight
        + sh.far * opt.far_weight
        + sh.entries * opt.entry_weight
}

/// 高架定层之前的下限：面积、地面带、结构代价、太空的罚分这时都定了，高架至少有水平那几格（legs 由
/// elevation.rs 的 [`crate::elevation::leg_cost_floor`] 算）。分拣器排好了（c.sorter_plan）就连它的惩罚和长度代价一起算。
/// 只在 preLegFloor 算得了时用（权重、罚分都不是负的）
pub fn pre_elev_floor(c: &mut RouteCtx, legs: f64) -> f64 {
    count_shape(c);
    let (opt, p) = (c.opt, c.p());
    let mut width = c.x_r;
    for s in &c.segments {
        width = jsmath::max(width, s.b + 1.0);
    }
    for q in &c.ports {
        width = jsmath::max(width, q.x + 1.0);
    }
    let mut pen = pre_leg_slots_pen(c);
    let mut len = 0.0;
    if let Some(plan) = &c.sorter_plan {
        pen = add_plan_pen(p, plan, pen);
        len = sorter_len_cost(plan, opt.sorter_len_weight);
    } else if let Some(n) = &c.want_counts {
        pen = add_count_pen(p, n.n_too_long, n.n_slow, pen);
    }
    pen += fill_pen(c, width);
    let shape = shape_cost(c, width);
    pre_leg_base(c) + legs + pen + shape + len
}

/// 已经记下的惩罚的和：c.penalties 再接 c.score_pens（同 JS 的 c.penalties 同序累加）
fn pen_sum(c: &RouteCtx) -> f64 {
    let mut pen = 0.0;
    for x in c.penalties.iter() {
        pen += x.amount;
    }
    for x in &c.score_pens {
        pen += x.amount;
    }
    pen
}

fn score_impl(
    c: &mut RouteCtx,
    hooks: &mut RouteHooks,
    s: &mut Scratch,
    b: &mut ScoreScratch,
    take: bool,
) -> Result<Routed, RouteError> {
    let graph = c.graph;
    let opt = c.opt;
    let p = c.p();
    let height = c.height;

    // ---------- F. 约束检查与计数 ----------
    // 每块上下两侧要接的物品种数不能超过分拣器位
    for (i, (bid, &pi)) in c.pos.iter().enumerate() {
        let g = c.graph.group(c.places[pi].g);
        let nb = c.sides.len_of(side_no(i, Side::Bottom)) as f64;
        let cb = side_cap(g, Side::Bottom);
        if nb > cb {
            let msg = format!(
                "{} 的下侧要接 {} 种物品，超过 {} 个分拣器位",
                g.item,
                js(nb),
                js(cb)
            );
            c.score_pens.push(ScorePen::text(
                PenaltyKind::Slots,
                p.slots * (nb - cb),
                msg,
                Some(vec![bid.clone()]),
                None,
            ));
        }
        let nt = c.sides.len_of(side_no(i, Side::Top)) as f64;
        let ct = side_cap(g, Side::Top);
        if nt > ct {
            let msg = format!(
                "{} 的上侧要接 {} 种物品，超过 {} 个分拣器位",
                g.item,
                js(nt),
                js(ct)
            );
            c.score_pens.push(ScorePen::text(
                PenaltyKind::Slots,
                p.slots * (nt - ct),
                msg,
                Some(vec![bid.clone()]),
                None,
            ));
        }
    }
    // 不依赖分拣器的部分先算；这几项的惩罚先存在 late 里，排在分拣器、喷涂的惩罚之后记
    let mut late: Vec<ScorePen> = Vec::new();
    // 每条带的流量不能超过单条带运力（产物带按 pileCap），按还差几条带罚
    for ch in &c.chains {
        let mut rate = f64::NEG_INFINITY; // 和 Math.max(...各段流量) 一样（没有段时是 −Infinity）
        for part in &ch.parts {
            if let Part::Seg(i) = *part {
                rate = jsmath::max(rate, c.segments[i as usize].rate);
            }
        }
        let it = graph
            .items
            .get(&ch.item_id)
            .unwrap_or_else(|| panic!("graph.items 里没有物品 {}", ch.item_id.0));
        // 别的块用带子送来的原料（opt.pileRaw）按产物带的运力算
        let as_raw = it.producer == "RAW" && !pile_raw_has(opt, ch.item_id);
        let cap = if as_raw {
            c.raw_cap
        } else {
            cap_of(opt, c.pile_cap, ch.item_id)
        };
        if rate > cap + TOL {
            let pile = opt.pile_model.unwrap_or(f64::NAN);
            let how = if cap > c.belt_cap && !as_raw {
                if opt.sorter_stack > 1.0
                    && cap == belt_speed_of(opt.belt) * 60.0 * opt.sorter_stack
                {
                    format!("一条带叠 {} 层的", js(opt.sorter_stack))
                } else if pile > 0.0 {
                    format!("一条带过 {} 台集装机的", js(pile.floor()))
                } else {
                    "一条带叠 4 层的".to_string()
                }
            } else {
                "单条带".to_string()
            };
            let shown = if pile > 0.0 { jsmath::round(cap) } else { cap };
            late.push(ScorePen::text(
                PenaltyKind::Belt,
                p.belt * ((rate / cap - TOL / cap).ceil() - 1.0),
                format!(
                    "{} 流量 {}/分 超过{how}运力 {}/分",
                    it.name,
                    jsmath::to_fixed(rate, 0),
                    js(shown)
                ),
                Some(c.item_bids(ch.item_id)),
                None,
            ));
        }
    }

    let mut max_x = c.x_r - 1.0;
    for sg in &c.segments {
        max_x = jsmath::max(max_x, sg.b);
    }
    for pt in &c.ports {
        max_x = jsmath::max(max_x, pt.x);
    }
    // 高架段扫一遍：最右的格子、高架格数、地面插头格数、超长部分、叠层，以及口味里逐格数的两项（金字塔、拐弯）
    let taste_on = num_truthy(opt.pyramid_weight)
        || num_truthy(opt.turn_weight)
        || num_truthy(opt.lift_weight);
    let mut air_belts = 0.0;
    let mut stub_cells = 0.0;
    let mut long_cells = 0.0;
    let mut lifted = 0.0;
    let mut t_pyramid = 0.0;
    let mut t_turns = 0.0;
    // 最右的格子：照 Math.max 逐格取，遇 NaN 得 NaN。这里先不管 NaN 取大的、另记有没有 NaN（±0 谁大不管：只用来算 maxX + 1）
    let mut mx = max_x;
    let mut nan = max_x.is_nan();
    for l in &c.legs {
        let cs = &l.cells;
        let lv = l.level;
        let mut n_top = 0.0;
        for q in cs {
            if q[0] > mx {
                mx = q[0];
            } else if q[0].is_nan() {
                nan = true;
            }
            if q[2] == lv {
                n_top += 1.0;
            }
        }
        // 升降那几格不算拐弯
        let mut turns = 0.0;
        if taste_on {
            for w in cs.windows(3) {
                let (a, b, q) = (w[0], w[1], w[2]);
                if a[2] == b[2]
                    && b[2] == q[2]
                    && (b[0] - a[0] != q[0] - b[0] || b[1] - a[1] != q[1] - b[1])
                {
                    turns += 1.0;
                }
            }
        }
        air_belts += cs.len() as f64;
        stub_cells += stub_len(l);
        long_cells += jsmath::max(0.0, cs.len() as f64 - opt.long_from);
        lifted += if !cs.is_empty() && lv > 1.0 {
            lv - 1.0
        } else {
            0.0
        };
        if taste_on && !cs.is_empty() {
            // 金字塔：长的段在高层最贵，2 层够多了才值得上 3 层
            if lv > opt.pyramid_from {
                t_pyramid += n_top * (pow2(lv - opt.pyramid_from) - 1.0);
            }
            t_turns += turns;
        }
    }
    let max_x = if nan { f64::NAN } else { mx };
    let width = max_x + 1.0;
    if let Some(mw) = opt.max_width.filter(|&x| num_truthy(x)) {
        if width > mw {
            late.push(ScorePen::text(
                PenaltyKind::Width,
                p.width * (width - mw) * height,
                format!("宽 {} 格，超过上限 {} 格", js(width), js(mw)),
                None,
                None,
            ));
        }
    }
    if let Some(mh) = opt.max_height.filter(|&x| num_truthy(x)) {
        if height > mh {
            late.push(ScorePen::text(
                PenaltyKind::Height,
                p.height * (height - mh) * width,
                format!("长 {} 格，超过上限 {} 格", js(height), js(mh)),
                None,
                None,
            ));
        }
    }
    if let Some(ma) = opt.max_aspect.filter(|&x| num_truthy(x)) {
        let aspect = jsmath::max(width, height) / jsmath::max(1.0, jsmath::min(width, height));
        if aspect > ma {
            late.push(ScorePen::text(
                PenaltyKind::Aspect,
                jsmath::round((aspect - ma) * width * height * 0.5),
                format!(
                    "长宽比 {}:1 超过上限 {}:1",
                    jsmath::to_fixed(aspect, 1),
                    js(ma)
                ),
                None,
                None,
            ));
        }
    }
    // 细长硬罚分（只在没设宽、长、长宽比上限时）：超出的格数（长边 − 4 × 短边）× 短边 × 权重
    if lanky_hard_on(opt) {
        let lo = jsmath::min(width, height);
        let hi = jsmath::max(width, height);
        if is_lanky(width, height) {
            late.push(ScorePen::text(
                PenaltyKind::Lanky,
                p.lanky * (hi - LANKY_RATIO * lo) * lo,
                format!(
                    "{} × {}，长边超过短边 {} 倍（太细长）",
                    js(width),
                    js(height),
                    js(LANKY_RATIO)
                ),
                None,
                None,
            ));
        }
    }
    // 每种物品从带头到带尾的格数（地面段 + 高架段 + 出入口）；劈开的段按继续走的那一半算。最长的取第一条
    let mut path_len: Vec<f64> = Vec::with_capacity(c.chains.len());
    let mut longest_len = 0.0;
    let mut longest_item: Option<ItemKey> = None;
    for ch in &c.chains {
        let mut len = 0.0;
        for part in &ch.parts {
            len += match *part {
                Part::Seg(i) => seg_len(&c.segments[i as usize]),
                Part::Gap(i) => gap_len(
                    &c.lab_gaps
                        .as_ref()
                        .expect("带里有研究站夹带，c 上要有 labGaps")[i as usize],
                ),
                Part::Leg(i) => leg_len(&c.legs[i as usize]),
            };
        }
        path_len.push(len);
        if len > longest_len {
            longest_len = len;
            longest_item = Some(ch.item_id);
        }
    }
    if let Some(mb) = opt.max_belt.filter(|&x| num_truthy(x)) {
        for (ch, &len) in c.chains.iter().zip(&path_len) {
            if len > mb {
                late.push(ScorePen::text(
                    PenaltyKind::Long,
                    p.long * (len - mb),
                    format!(
                        "{}带长 {} 格，超过上限 {} 格",
                        item_name(c, ch.item_id),
                        js(len),
                        js(mb)
                    ),
                    None,
                    None,
                ));
            }
        }
    }
    let mut seg_cells = 0.0;
    for sg in &c.segments {
        seg_cells += sg.b - sg.a + 1.0;
    }
    if let Some(gaps) = &c.lab_gaps {
        for gp in gaps {
            seg_cells += gap_len(gp); // 研究站夹带的地面格
        }
    }
    let mut port_cells = 0.0;
    for pt in &c.ports {
        if pt.direct != Some(true) {
            port_cells += 1.0;
        }
    }
    let ground_belts = seg_cells + port_cells + stub_cells;
    let area = width * height;
    let fill = fill_of(c, width);
    if fill < opt.min_fill {
        late.push(ScorePen {
            kind: PenaltyKind::Fill,
            amount: jsmath::round(p.fill * (opt.min_fill - fill) * area),
            what: PenWhat::Fill(fill, opt.min_fill),
        });
    }
    let mut shape = c.shape.take().unwrap_or_else(|| shape_counts(c));
    shape.long = long_cells;
    shape.cost = shape.single * opt.single_weight * width
        + shape.split * opt.split_weight
        + shape.far * opt.far_weight
        + shape.entries * opt.entry_weight
        + shape.long * opt.long_weight;
    // 高架叠层的代价：第 2 层起每层每段 levelWeight 格
    let level_cost = lifted * opt.level_weight;
    // 口味：太高的高架、拐弯、一条带子反复升降各计一点（权重都为 0 时不算）
    let mut taste = Taste {
        pyramid: 0.0,
        turns: 0.0,
        lifts: 0.0,
        cost: 0.0,
    };
    if taste_on {
        taste.pyramid = t_pyramid;
        taste.turns = t_turns;
        for ch in &c.chains {
            let mut n = 0.0;
            for part in &ch.parts {
                if let Part::Leg(i) = *part {
                    if !c.legs[i as usize].cells.is_empty() {
                        n += 1.0;
                    }
                }
            }
            taste.lifts += jsmath::max(0.0, n - 1.0);
        }
        taste.cost = taste.pyramid * opt.pyramid_weight
            + taste.turns * opt.turn_weight
            + taste.lifts * opt.lift_weight;
    }
    // 要横着的图（opt.aspectTarget ≥ 1）：排成了竖的、方的加代价
    if opt.aspect_target.flatten().is_some_and(|a| a >= 1.0) {
        taste.cost += area * tallness(width, height);
    }
    // 进口、出口各归一边时（opt.portSides），还从右边出的成品带
    if opt.port_sides && !c.side && opt.free_ends != Some(true) {
        for leg in &c.legs {
            if matches!(leg.kind, LegKind::Out(_))
                && leg.seam.is_none()
                && leg.edge().is_some_and(|e| e > 0.0)
            {
                taste.cost += OUT_STRAY;
            }
        }
        taste.cost += (apart(&c.legs, true) + apart(&c.legs, false)) * OUT_STRAY;
        taste.cost += spare_outs(&c.legs, opt, c.pile_cap) * opt.entry_weight;
    }
    // 退火提前拒绝：到这里面积、带数、叠层、结构、口味代价和已经记下的惩罚都定了，没算的都不是负的，
    // 按最终代价同样的次序、把没算的项当 0 加出来的下限不会比最终代价高。分拣器排完再问一次
    let early = hooks.reject_floor.is_some()
        && opt.area_weight >= 0.0
        && opt.sorter_len_weight >= 0.0
        && p.clash >= 0.0
        && p.shortfall >= 0.0
        && p.tracks >= 0.0
        && p.slow >= 0.0
        && p.spray >= 0.0
        && p.power >= 0.0;
    if early {
        let mut pen = pen_sum(c);
        for x in &late {
            pen += x.amount;
        }
        let floor = area * opt.area_weight
            + ground_belts
            + air_belts
            + pen
            + level_cost
            + shape.cost
            + taste.cost;
        if ask(hooks, floor) {
            return Ok(Routed::Rejected { cost: floor });
        }
    }
    // route.js 的 layout() 在高架之前已经排过（earlySorters、noLift）就直接用那一份；没排过的排好放在 c.score_plan
    // （惩罚的字要时从它拼）
    if c.sorter_plan.is_none() {
        c.score_plan = Some(sorter_plan_of(c, s)?);
    }
    let plan: &SorterPlan = c
        .score_plan
        .as_ref()
        .or(c.sorter_plan.as_ref())
        .expect("上面排过");
    // 太慢、够不着的一张布局几十上百条：先留够地方，免得一路翻倍搬家
    c.score_pens
        .reserve(plan.starved.len() + plan.too_long.len() + plan.slow.len() + late.len() + 2);
    if num_truthy(plan.clashes) {
        c.score_pens.push(ScorePen {
            kind: PenaltyKind::Clash,
            amount: p.clash * plan.clashes,
            what: PenWhat::Clash(plan.clashes),
        });
    }
    for i in 0..plan.starved.len() {
        c.score_pens.push(ScorePen {
            kind: PenaltyKind::Shortfall,
            amount: p.shortfall,
            what: PenWhat::Starved(i as u32),
        });
    }
    for i in 0..plan.too_long.len() {
        c.score_pens.push(ScorePen {
            kind: PenaltyKind::Tracks,
            amount: p.tracks,
            what: PenWhat::TooLong(i as u32),
        });
    }
    for i in 0..plan.slow.len() {
        c.score_pens.push(ScorePen {
            kind: PenaltyKind::Slow,
            amount: p.slow,
            what: PenWhat::Slow(i as u32),
        });
    }
    // 研究站夹带的侧面分拣器（每台一根、长 1，窄格的纬度区长 2）：速度不够时只能换更快的分拣器，按太慢罚。
    // 长度按组的 gapOff（夹带离中心 3 格的长 1、4 格的长 2）：SORTER_SPEED[opt.sorter]?.[(g.gapOff ?? 3) - 2] ?? 0
    let mut n_gap_sorters = 0.0;
    if let Some(gaps) = &c.lab_gaps {
        let table = speed_table(opt.sorter);
        for gp in gaps {
            n_gap_sorters += gp.taps.len() as f64;
            let g = group_of(c, &gp.bid);
            let len = g.gap_off.unwrap_or(3.0) - 2.0;
            let sp = table.and_then(|t| speed_at(&t, len)).unwrap_or(0.0);
            if g.per_factory * opt.headroom > sp + 1e-9 {
                let msg = format!(
                    "{} 的「{}」从侧面出，1 根 {} 格长的分拣器不够快（每台需 {}/分），换更快的分拣器",
                    g.item,
                    item_name(c, gp.item_id),
                    jsmath::number_to_string(len),
                    jsmath::to_fixed(g.per_factory, 0)
                );
                for _ in &gp.taps {
                    c.score_pens.push(ScorePen::text(
                        PenaltyKind::Slow,
                        p.slow,
                        msg.clone(),
                        Some(vec![gp.bid.clone()]),
                        Some(gp.item_id),
                    ));
                }
            }
        }
    }
    // 喷涂机的空当要真能骑（喷增产剂时）：压着的 3 格上不能有分拣器横穿，取料格两侧不能都是工厂。两个候选位置都被堵的按走不通罚
    if opt.spray_items.is_some() {
        // 要看的喷涂空当。edgeIn：喷涂机在图外边距里的入口接出段上，图里没有要护的格
        let gaps: Vec<(&Segment, Vec<f64>)> = c
            .segments
            .iter()
            .filter(|sg| !matches!(sg.spray_gap, None | Some(SprayGap::EdgeIn)))
            .map(|sg| (sg, spray_gap_cells(sg)))
            .collect();
        // 这些空当在哪几列（列的键混成 6 位，各占一位）：别的列上的分拣器不会被问到，不用算它横穿哪一截
        let bit = |k: u64| 1u64 << (k.wrapping_mul(0x9e37_79b9_7f4a_7c15) >> 58);
        let cols = gaps
            .iter()
            .flat_map(|(_, cells)| cells)
            .fold(0, |m, &x| m | bit(num_key(x)));
        // 分拣器横穿的 y 区间 (列的键, 下, 上)，按列排好（同一列的几段先后不要紧，只问有没有一段盖住 y）
        let mut spans: Vec<(u64, f64, f64)> = Vec::new();
        for so in &plan.sorters {
            let key = num_key(so.col);
            if cols & bit(key) == 0 {
                continue;
            }
            // 分拣器所在块的组和行（排的时候记下了，不再按块号查 pos）
            let (gi, row) = plan.spot(so, pos_view(c));
            let g = graph.group(gi);
            let y0 = at(&c.row_cy, row)
                + if so.side == Side::Top {
                    g.edge_above
                } else {
                    -g.edge_below
                };
            let seg = so.seg_id.unwrap_or_else(|| {
                panic!(
                    "分拣器（{} 的第 {} 台）没有 segId",
                    plan.str(so.bid),
                    so.building
                )
            });
            let y1 = c.segments[seg as usize].y;
            spans.push((key, jsmath::min(y0, y1), jsmath::max(y0, y1)));
        }
        spans.sort_unstable_by_key(|sp| sp.0);
        let crossed = |x: f64, y: f64| {
            let k = num_key(x);
            let from = spans.partition_point(|sp| sp.0 < k);
            spans[from..]
                .iter()
                .take_while(|sp| sp.0 == k)
                .any(|sp| sp.1 <= y && y <= sp.2)
        };
        let mut solid = Solid {
            blocks: Vec::with_capacity(c.pos.len()),
            row_cy: &c.row_cy,
            rect_ok: true,
            set: None,
        };
        for (_, pp) in c.pos_iter() {
            let g = graph.group(pp.g);
            solid.blocks.push((pp, g));
            let hw = (g.body_width - 1.0) / 2.0;
            let cy = at(&c.row_cy, pp.row);
            let y_lo = cy - g.body_below;
            let y_hi = cy + g.body_above;
            if !(is_int(hw) && is_int(y_lo) && is_int(y_hi) && y_lo >= -16.0 && y_hi < 4080.0) {
                solid.rect_ok = false;
            }
            if !pp.centers.iter().all(|&x| is_int(x)) {
                solid.rect_ok = false;
            }
        }
        // 高架上的窗口（legOut，喷涂机骑在段尾那截高架上）：地面的分拣器碰不到它
        let win_leg: Vec<u32> = c
            .legs
            .iter()
            .filter(|l| !l.direct())
            .filter_map(|l| l.spray().map(|sp| sp.seg))
            .collect();
        let mut blocked: Vec<ItemKey> = Vec::new();
        for (sg, cells) in &gaps {
            let elevated = win_leg.contains(&sg.id);
            let mut ok = |ki: usize| {
                if ki + 2 >= cells.len() {
                    return false; // 空当被站列截短，骑不下
                }
                if !elevated && (ki..=ki + 2).any(|j| crossed(cells[j], sg.y)) {
                    return false;
                }
                !solid.at(cells[ki], sg.y - 1.0) || !solid.at(cells[ki], sg.y + 1.0)
            };
            if !ok(0) && !ok(1) {
                blocked.push(sg.item_id);
            }
        }
        for item in blocked {
            let msg = format!("{} 的喷涂空当被分拣器或工厂堵住", item_name(c, item));
            let bids = c.item_bids(item);
            c.score_pens.push(ScorePen::text(
                PenaltyKind::Spray,
                p.spray,
                msg,
                Some(bids),
                Some(item),
            ));
        }
    }
    // 流量、宽、长、长宽比、带长、行利用率的惩罚记在喷涂之后、供电之前
    c.score_pens.extend(late);
    // 分拣器长度代价（2 格、3 格的按 === 数；按长度数根数的 sorterLengths 拼布局时再数）
    let len_cost = sorter_len_cost(plan, opt.sorter_len_weight);
    if early && (opt.power.is_some() || opt.station_holes == Some(true)) {
        let pen = pen_sum(c); // 只差最后才记的供电惩罚
        let floor = area * opt.area_weight
            + ground_belts
            + air_belts
            + pen
            + len_cost
            + level_cost
            + shape.cost
            + taste.cost;
        if ask(hooks, floor) {
            return Ok(Routed::Rejected { cost: floor });
        }
    }
    // 边缘放站：估算把站放进空地（或贴在边上）要多占的面积和接线长度
    let holes = if opt.station_holes == Some(true) {
        let view = HoleView {
            pos: pos_view(c),
            row_cy: &c.row_cy,
            segments: &c.segments,
            legs: &c.legs,
            ports: &c.ports,
            plan,
            width,
            height,
        };
        Some(station_holes_in(
            &mut b.holes,
            graph,
            &view,
            &hole_opts_of(opt),
        ))
    } else {
        None
    };
    // 供电可行性：附近没有空地插塔的工厂/分拣器只能靠外沿加地。holdHoles 2：估的站位当成已有的站
    let mut power_plan = None;
    if let Some(kind) = opt.power {
        let mut stations: Vec<[f64; 2]> = c.stations.iter().map(|st| [st.x, st.y]).collect();
        if opt.hold_holes >= 2.0 {
            if let Some(h) = holes.as_ref().filter(|h| !h.sites.is_empty()) {
                stations.extend(h.sites.iter().map(|st| [st.x, st.y]));
            }
        }
        let po = PowerOpts::of_route(opt).map_err(RouteError::new)?;
        let view = PowerView {
            pos: pos_view(c),
            row_cy: &c.row_cy,
            chains: &c.chains,
            legs: &c.legs,
            segments: &c.segments,
            stations: &stations,
            plan,
            width,
            height,
            lab_gaps: c.lab_gaps.as_deref(),
        };
        let pp = power_bands_in(&mut b.power, graph, &view, power_type(kind), &po);
        if num_truthy(pp.unreachable) {
            // 有块号的（去掉空的），按第一次出现的先后去重
            let mut seen = HashSet::default();
            let mut last = [""; 2]; // 最近见过的两个（同一块的常常连着，或者和对面那块交替），一样的不用再查 seen
            let bids: Vec<String> = pp
                .lonely
                .iter()
                .filter_map(|t| t.bid.as_deref())
                .filter(|&b| {
                    if b.is_empty() || last.contains(&b) {
                        return false;
                    }
                    last = [b, last[0]];
                    seen.insert(b)
                })
                .map(str::to_string)
                .collect();
            c.score_pens.push(ScorePen::text(
                PenaltyKind::Power,
                p.power * pp.unreachable,
                format!(
                    "{} 个工厂/分拣器离任何能放供电设施的地方都太远",
                    js(pp.unreachable)
                ),
                Some(bids),
                None,
            ));
        }
        power_plan = Some(pp);
    }
    let n_sorters = plan.sorters.len() as f64 + n_gap_sorters;
    let penalty = pen_sum(c);
    // spray（喷涂空当被堵的预警）只是提示，不算不可行
    let feasible = c.penalties.iter().all(|x| soft_kind(x.kind))
        && c.score_pens.iter().all(|x| soft_kind(x.kind));
    // 路网：只进结果，提前拒绝的两问都过了才算。搜索用（take）时不算，拼布局时再算（Scored 的 roads）
    let roads_at = RoadsAt::of(c);
    let roads = if take {
        None
    } else {
        let roads = road_stats_in(&mut b.roads, c);
        c.roads = Some(roads.clone());
        Some(roads)
    };
    let mut factories = 0.0;
    for g in &graph.groups {
        factories += g.count * g.levels;
    }
    let cost = (area + power_plan.as_ref().map_or(0.0, |pp| pp.extra_area)) * opt.area_weight
        + ground_belts
        + air_belts
        + penalty
        + len_cost
        + level_cost
        + shape.cost
        + holes
            .as_ref()
            .map_or(0.0, |h| h.growth * opt.area_weight + h.dist)
        + taste.cost;
    let stack = opt.station.as_ref().map_or(1.0, |st| st.stack);
    // 分拣器的安排：take 时挪走（打分时排的在 c.score_plan，提前排的在 c.sorter_plan），不然复制（c 照 JS 留着）
    let plan = if take {
        c.score_plan.take().or_else(|| c.sorter_plan.take())
    } else {
        c.score_plan.clone().or_else(|| c.sorter_plan.clone())
    }
    .expect("上面排过");
    let stations = if take {
        std::mem::take(&mut c.stations)
            .into_iter()
            .map(|st| Station {
                x: st.x,
                y: st.y,
                items: st.items,
                ports: st.ports,
                stack,
                pro_slot: None,
            })
            .collect()
    } else {
        c.stations
            .iter()
            .map(|st| Station {
                x: st.x,
                y: st.y,
                items: st.items.clone(),
                ports: st.ports.clone(),
                stack,
                pro_slot: None,
            })
            .collect()
    };
    Ok(Routed::Done(Box::new(Scored {
        pos_keys: grab(take, &mut c.pos),
        places: grab(take, &mut c.places),
        row_cy: grab(take, &mut c.row_cy),
        row_below: grab(take, &mut c.row_below),
        row_above: grab(take, &mut c.row_above),
        channels: grab(take, &mut c.channels),
        segments: grab(take, &mut c.segments),
        taps: grab(take, &mut c.taps),
        legs: grab(take, &mut c.legs),
        ports: grab(take, &mut c.ports),
        chains: grab(take, &mut c.chains),
        sides: grab(take, &mut c.sides),
        width,
        height,
        area,
        fill,
        belts: ground_belts + air_belts,
        air_belts,
        longest_belt: longest_len,
        longest_belt_item: longest_item,
        sorters: n_sorters,
        plan,
        n_gap_sorters,
        factories,
        pre_pens: grab(take, &mut c.penalties.0),
        pens: grab(take, &mut c.score_pens),
        penalty,
        feasible,
        power_plan,
        power_holes: c.power_holes.to_vec(),
        streets: grab(take, &mut c.street_x),
        roads,
        roads_at,
        trunk: if c.side { Some(c.corridor) } else { None },
        stations,
        holes,
        shape,
        cost,
        level_cost,
        taste,
        quick: opt.quick,
        lab_gaps: grab(take, &mut c.lab_gaps),
        no_lift: None,
        loose: None,
    })))
}
