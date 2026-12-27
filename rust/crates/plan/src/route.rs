//! route() 本身（src/plan/route.js）：合选项、排第一遍（layout() 把六步串起来，中间按下限问 rejectFloor 提前拒绝），
//! 卫星配电站够不着时挖空位排第二遍、两遍取代价低的。另有 stackCapOf、productCapOf、sorterStackOf 三个按选项算数的小函数。
//!
//! 怎么调：
//! - [`route`]：每次都合一遍选项（JS 的 opt）。搜索里同一份选项要调几万次时先 [`resolve_options`] 合好，再调 [`route_lite`]
//!   （或 [`route_resolved`]，要 JS 那份完整结果时）。
//! - 排法是 model 的 [`SearchState`]（rows、pads、blocks、streets；没有 streets 按 [] 算，同 JS 调用方的 `st.streets || []`）。
//! - rejectFloor 在 [`RouteHooks`] 里（JS 挂在选项上）。没有时不提前拒绝，earlySorters 也不起作用（高架之前那一问不问）。
//! - [`RouteScratch`]：每个线程留一份反复用（分拣器、高架、块位置那几步的缓冲，见它的说明）。结果和它以前装过什么无关。
//!   搜索里用完不留的 route_lite 结果可以 [`RouteScratch::give_back`] 还回来：布线写的那几样的缓冲下一次接着用（不还也行，结果一样）。
//! - [`route`]、[`route_resolved`] 返回 [`RouteOutcome`]：排完的布局（JS 那份），或者被 rejectFloor 拒了（cost 是拒的那一刻的下限）。
//!   [`route_lite`] 返回 [`Routed`]：排完的是 [`Scored`]（算的一样，只是惩罚的字、hot、rows 这些先不拼；搜索时每个候选只看代价、
//!   可行、hot，要 JS 那份时 `into_outcome(state)`，拼出来和 route() 的一样）。JS 抛错的地方返回 [`RouteError`]。
//!
//! layout() 里问 rejectFloor 的先后照抄 route.js（每个下限不是 None 才问、只问一次，被拒就返回 Rejected { cost: 那个下限 }）：
//! placeBlocks → routeItems → placeTracks → placePorts → preLegFloor → preLegWantFloor →（earlySorters）sorterPlanOf、preLegSorterFloor
//! → 高架（noLift：rampLegs，quick：estimateLegs，别的：liftLegs，贪心放完层、局部搜索之前问 elevAsk）→ scoreLayout（里面再问两次）。
//!
//! earlySorters 'auto'：JS 两臂赌博机按实测毫秒挑提前不提前排分拣器（earlyArm / noteArm，每条线一份统计）。构造上不改结果：
//! 提前问的下限不超过最终代价，rejectFloor 对下限单调，只是拒得早；但挑哪臂跟电脑快慢、线程里先跑过什么有关，
//! 被拒时交回的下限、rejectFloor 被问到哪几个数都会跟着变。Rust 要每次跑都一样，所以 'auto' 在这里是定死的一臂：
//! [`AUTO_EARLY`]（不提前；理由和量的数写在它的说明里）。true、false 照 JS。
//!
//! 和 JS 不一样的地方（结果一样）：
//! - WORK.route（route() 调了几次）和 routeStage（第一遍在哪一问被拒）是 JS 模块级的计数，这里在 RouteScratch 的 `calls`、`stage`。
//! - 第二遍的 rejectFloor 包一层（下限 ≥ 第一遍的代价就拒，不然问原来的）：JS 不管原来有没有都包，这里照样，所以没给 rejectFloor 时
//!   第二遍也会提前拒（preLegFloor 只看有没有）。
//! - 高架之前多问一次（score.rs 的 pre_elev_floor：面积、带长、罚分、结构代价都算上），noLift 时坡道里断开一段再问一次：
//!   JS 要等 scoreLayout 才问，这时高架已经白算了；轨道重排之前也多问两次（early_floor、early_full_floor），JS 要等 placePorts 完。
//!   只是拒得早，被拒时交回的下限跟着不一样。hooks 的 sooner 开着才问（搜索开着，对拍关着）。
use crate::belts::{self, route_items_with};
use crate::ctx::{RouteCtx, RouteError};
use crate::elevation::{
    self, estimate_legs, leg_cost_floor, lift_legs, lift_legs_ready, ramp_legs, ramp_legs_ready,
};
use crate::piling::product_cap;
use crate::positions::{place_blocks, Columns};
use crate::powerholes::{power_holes, PowerHolesInput};
use crate::score::{
    early_floor, early_full_floor, pre_elev_floor, pre_leg_elev_floor, pre_leg_floor,
    pre_leg_sorter_floor, pre_leg_want_floor, score_layout_take, sorter_plan_of, ScoreScratch,
};
pub use crate::score::{Routed, Scored};
use crate::sorters;
use crate::ports::{self, place_ports_with};
use crate::tracks::{self, settle_tracks, stack_rows};
use model::graph::RowSide;
use model::layout::{HolePlan, RouteOutcome};
use model::options::{EarlySorters, Opt, PowerKind, RouteHooks, RouteOptions};
use model::{Graph, SearchState};

/// earlySorters 'auto' 在 Rust 里走哪臂（见文件开头）：不提前排。
///
/// 量的（这台 Mac，`cargo run --release -p plan --example route_bench -- --anneal`：7 条样本线的排法按退火的样子依次提出，
/// rejectFloor 照 place.js 偷看随机数；两臂接受的先后一模一样，只比用时）：提前排在 7 条线上都慢。
/// 2026/12/10 第一次量（分拣器还没有按通道的缓存）慢 4%~11%，合计慢约 7%；同天移了缓存、高架和布线提速以后重量两回，
/// 各线慢 3%~16%，合计慢 6%、8%；同天第二轮提速（打分、排分拣器快了约一倍）以后再量两回，各线慢 1%~6%，合计慢 3.8%、3.1%。
/// 原因：提前排要给过了 preLegWantFloor 的每个候选都排一遍分拣器，能因此在高架之前拒掉的很少；不提前时不少候选在高架里（elevAsk）
/// 或高架之后的第一问就被拒，用不着排分拣器（gm30t：过了那一问的 368 个，提前排时 24 个在高架之前被拒；不提前时 126 个没排分拣器就被拒）。
/// 第二轮以后排一遍分拣器比 liftLegs 便宜（gm30t 每次约 0.011 和 0.029 毫秒），可省 24 次高架要多排 126 次分拣器，还是抵不过。
/// 两边的快慢再变时要重量。
pub const AUTO_EARLY: bool = false;

/// 第一遍在哪一问被提前拒绝（JS 的 routeStage：0、1、2）。只给搜索记工作量的账读
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum RouteStage {
    /// 没在下面两问被拒（往后被拒、算完了都是这个）
    #[default]
    Other,
    /// 高架之前那一问（preLegFloor）
    PreLeg,
    /// 补上分拣器位那一问（preLegWantFloor）
    Want,
}

/// route() 每个线程留一份的缓冲：调用方建一份（`RouteScratch::default()`）一直传同一份。
/// 里面只有为了快复用的缓冲，每次用之前都重置，结果和它以前装过什么、给哪条线用过无关。
/// 现在收的是 positions（addLoad、bestColumn 的位图和竖直段表，上一次的块位置表，route_lite 的块位置表要 give_back 才回来）、
/// 布线（belts.rs 的竖直列结果表和 Router 的各种表，give_back 还回来的段、链、两侧表）、
/// 分轨（按通道收段）、出入口（地面占用表）、分拣器（动态规划表、收集工厂的池子）、高架（归属表、平面表、约束表）、打分（估供电的位图和表）七份
#[derive(Default)]
pub struct RouteScratch {
    cols: Columns,
    belts: belts::Scratch,
    sorters: sorters::Scratch,
    tracks: tracks::Scratch,
    ports: ports::Scratch,
    elevation: elevation::Scratch,
    score: ScoreScratch,
    /// JS 的 WORK.route：route() 调了几次（第二遍不另算）
    pub calls: u64,
    /// JS 的 routeStage：最近一次 route() 第一遍在哪一问被拒
    pub stage: RouteStage,
    /// 要记工作量的账：stage 得和 JS 的对得上，分不清是哪一问拒的就不提前问
    pub tally: bool,
}

impl RouteScratch {
    pub fn new() -> Self {
        Self::default()
    }

    /// 用完的 route_lite 结果还回来（可以不还，结果一样）：块的位置表（places、pos）、布线写的段、取放口、链、两侧表的缓冲
    /// 留给下一次覆盖着写，省得一次次分配、释放。搜索里每个候选算完、不留的那份还回来就行（留着当当前解的不用还；
    /// 被 rejectFloor 拒了的不用还，layout() 自己收了）
    pub fn give_back(&mut self, r: Routed) {
        if let Routed::Done(s) = r {
            let mut s = *s;
            let (pos, places) = s.take_pos();
            self.cols.give_back_pos(pos, places);
            self.belts
                .give_back(s.segments, s.taps, s.chains, s.sides);
        }
    }
}

/// route() 开头合选项（JS 的 opt）：DEFAULTS 合上调用方给的、罚分表另合；给了 station、没给 maxLevel（或给的 null）时 maxLevel 改 6
/// （接物流站时进出站的带子都挤在主干走廊里竖直走，多给两层高架）
pub fn resolve_options(options: &RouteOptions) -> Opt {
    let mut opt = options.resolve();
    if matches!(options.station, Some(Some(_))) && matches!(options.max_level, None | Some(None)) {
        opt.max_level = Some(6.0);
    }
    opt
}

/// route(graph, rows, options, pads, blocks, streets)：每次合一遍选项再排（见 [`route_resolved`]）
pub fn route(
    graph: &Graph,
    state: &SearchState,
    options: &RouteOptions,
    hooks: &mut RouteHooks,
    sc: &mut RouteScratch,
) -> Result<RouteOutcome, RouteError> {
    let opt = resolve_options(options);
    route_resolved(graph, state, options, &opt, hooks, sc)
}

/// route() 合好选项以后的部分：opt 要是 `resolve_options(options)`（搜索里合一次反复用）。返回 JS 那份完整结果（[`route_lite`] 再拼）
pub fn route_resolved(
    graph: &Graph,
    state: &SearchState,
    options: &RouteOptions,
    opt: &Opt,
    hooks: &mut RouteHooks,
    sc: &mut RouteScratch,
) -> Result<RouteOutcome, RouteError> {
    Ok(route_lite(graph, state, options, opt, hooks, sc)?.into_outcome(state))
}

/// 搜索用的 route()：同 [`route_resolved`]，只是排完的不拼 JS 那份布局（见 [`Scored`]）。
/// 排第一遍；opt.power 是 substation、开了 powerHoles、第一遍没被拒、估供电有够不着的（powerPlan.lonely 不空）、没有辅路时，
/// 按第一遍的位置挖配电站空位（powerholes.rs）再排一遍，两遍取代价低的。第二遍的下限不低于第一遍的代价时不可能被选上，
/// rejectFloor 包一层提前交回第一遍；被原来的 rejectFloor 拒了、下限又比第一遍低时返回的是被拒的第二遍（照抄 JS）
pub fn route_lite(
    graph: &Graph,
    state: &SearchState,
    options: &RouteOptions,
    opt: &Opt,
    hooks: &mut RouteHooks,
    sc: &mut RouteScratch,
) -> Result<Routed, RouteError> {
    sc.calls += 1;
    let first = layout(graph, state, options, opt, hooks, sc, None, None)?;
    let Routed::Done(fl) = &first else {
        return Ok(first);
    };
    let lonely = fl
        .power_plan
        .as_ref()
        .map_or(&[][..], |p| p.lonely.as_slice());
    if opt.power != Some(PowerKind::Substation)
        || !opt.power_holes
        || lonely.is_empty()
        || !state.streets().is_empty()
    {
        return Ok(first);
    }
    // 同 PowerHolesInput::from_layout（布局的 rows 就是排法的）
    let input = PowerHolesInput {
        rows: &state.rows,
        pos: fl.pos(),
        row_cy: &fl.row_cy,
        width: fl.width,
        height: fl.height,
        lonely,
    };
    let plan = power_holes(graph, &input, opt)?;
    if plan.is_empty() {
        return Ok(first);
    }
    let first_cost = fl.cost;
    let mut orig = hooks.reject_floor.as_deref_mut();
    let mut wrapped = |floor: f64| floor >= first_cost || orig.as_mut().is_some_and(|f| f(floor));
    let mut hooks2 = RouteHooks {
        reject_floor: Some(&mut wrapped),
        sooner: hooks.sooner,
    };
    // 照第一遍放开的行排
    let loose = fl.loose.clone();
    let second = layout(
        graph,
        state,
        options,
        opt,
        &mut hooks2,
        sc,
        Some(&plan),
        loose,
    )?;
    Ok(if second.cost() < first_cost {
        second
    } else {
        first
    })
}

/// 问 rejectFloor（没有就不拒）
fn ask(hooks: &mut RouteHooks, floor: f64) -> bool {
    match hooks.reject_floor.as_deref_mut() {
        Some(f) => f(floor),
        None => false,
    }
}

/// looseRows（route.js）：排紧的行里有没有离线的距离不对的（跨线图的一块）：有就返回放开了哪几行（c.loose 加上它们），没有返回 None
fn loose_rows(c: &RouteCtx) -> Option<Vec<bool>> {
    let south = c.graph.row_side == Some(RowSide::South);
    let mut out: Option<Vec<bool>> = None;
    for (r, row) in c.rows.iter().enumerate() {
        if c.loose.as_ref().is_some_and(|l| l[r]) {
            continue;
        }
        let k = if south {
            c.height - 1.0 - c.row_cy[r]
        } else {
            c.row_cy[r]
        };
        let off = row.iter().any(|bid| {
            let g = c.graph.group(c.places[c.pos[bid.as_str()]].g);
            match (g.kmin, g.kmax) {
                (Some(lo), Some(hi)) => !(k >= lo && k <= hi),
                _ => false,
            }
        });
        if off {
            out.get_or_insert_with(|| {
                c.loose.clone().unwrap_or_else(|| vec![false; c.rows.len()])
            })[r] = true;
        }
    }
    out
}

/// steps() 的结果：排完了（或者被拒了），或者有排紧的行要放回原来的间距、整个重排
enum Stepped {
    Out(Routed),
    Loose(Vec<bool>),
}

/// layout()：排一遍。hole_plan 是要挖的配电站空位（第二遍才有），loose 是跨线图里不排紧的行。
/// 行高定了以后量到排紧的行离线不够近（远），就放开那几行重排（JS 是递归；每次至少放开一行，最多排行数那么多遍）
#[allow(clippy::too_many_arguments)]
fn layout(
    graph: &Graph,
    state: &SearchState,
    options: &RouteOptions,
    opt: &Opt,
    hooks: &mut RouteHooks,
    sc: &mut RouteScratch,
    hole_plan: Option<&[HolePlan]>,
    mut loose: Option<Vec<bool>>,
) -> Result<Routed, RouteError> {
    loop {
        match layout_once(graph, state, options, opt, hooks, sc, hole_plan, loose)? {
            Stepped::Out(r) => return Ok(r),
            Stepped::Loose(more) => loose = Some(more),
        }
    }
}

/// layout() 的一趟。positions 的缓冲借给上下文用，用完（出错也一样）还回来
#[allow(clippy::too_many_arguments)]
fn layout_once(
    graph: &Graph,
    state: &SearchState,
    options: &RouteOptions,
    opt: &Opt,
    hooks: &mut RouteHooks,
    sc: &mut RouteScratch,
    hole_plan: Option<&[HolePlan]>,
    loose: Option<Vec<bool>>,
) -> Result<Stepped, RouteError> {
    let mut c = RouteCtx::new(graph, state, options, opt, hole_plan);
    c.loose = loose;
    c.cols = std::mem::take(&mut sc.cols);
    let out = steps(&mut c, hooks, sc);
    let mut cols = std::mem::take(&mut c.cols);
    cols.recycle(&mut c); // 块的位置那几张表留给下一次覆盖着写
    sc.cols = cols;
    // 被提前拒了：布线写的段、链、两侧表还在 c 里，缓冲直接留给下一次（算完的那几样在结果里，调用方用完可以 give_back）
    if let Ok(Stepped::Out(Routed::Rejected { .. }) | Stepped::Loose(_)) = out {
        sc.belts.give_back(
            std::mem::take(&mut c.segments),
            std::mem::take(&mut c.taps),
            std::mem::take(&mut c.chains),
            std::mem::take(&mut c.sides),
        );
    }
    out
}

/// layout() 的六步和中间几问（先后见文件开头）
fn steps(
    c: &mut RouteCtx,
    hooks: &mut RouteHooks,
    sc: &mut RouteScratch,
) -> Result<Stepped, RouteError> {
    let opt = c.opt;
    let first = c.hole_plan.is_none();
    place_blocks(c)?;
    route_items_with(c, &mut sc.belts)?;
    stack_rows(c, &mut sc.tracks);
    if c.graph.row_phases.is_some_and(|n| n > 0.0) {
        if let Some(more) = loose_rows(c) {
            return Ok(Stepped::Loose(more));
        }
    }
    if first {
        sc.stage = RouteStage::Other;
    }
    // 总高、段长定了就先问一次，没拒再加上结构代价、高架至少几格问一次：六成的候选在这里被拒，轨道不用重排、出入口不用放。
    // 第二遍不问：它被拒时交回哪一遍要看下限有没有到第一遍的代价，这里问的比后面那几问低
    if hooks.sooner && first {
        if let Some(e) = early_floor(c, hooks) {
            if ask(hooks, e.floor) {
                sc.stage = RouteStage::PreLeg;
                return Ok(Stepped::Out(Routed::Rejected { cost: e.floor }));
            }
            if !opt.quick && !sc.tally {
                let f = early_full_floor(c, &e);
                if ask(hooks, f) {
                    return Ok(Stepped::Out(Routed::Rejected { cost: f }));
                }
            }
        }
    }
    settle_tracks(c, &mut sc.tracks)?;
    place_ports_with(c, &mut sc.ports)?;
    // 退火提前拒绝：高架之前按最终代价的下限问一次（preLegFloor，算不了时 None；JS 里高架约占 route 一半时间，Rust 里约两成）
    let floor_pre = pre_leg_floor(c, hooks);
    if let Some(f) = floor_pre {
        if ask(hooks, f) {
            if first {
                sc.stage = RouteStage::PreLeg;
            }
            return Ok(Stepped::Out(Routed::Rejected { cost: f }));
        }
        // 再补上分拣器位、够不着、太慢问一次（preLegWantFloor，写 c.want_counts）
        if let Some(f) = pre_leg_want_floor(c, &mut sc.sorters)? {
            if ask(hooks, f) {
                if first {
                    sc.stage = RouteStage::Want;
                }
                return Ok(Stepped::Out(Routed::Rejected { cost: f }));
            }
        }
    }
    // earlySorters：分拣器挪到高架之前排，加上它的惩罚和长度代价再问一次（preLegSorterFloor），没拒就留给 scoreLayout 用
    let early = floor_pre.is_some()
        && !opt.quick
        && match opt.early_sorters {
            EarlySorters::Fixed(b) => b,
            EarlySorters::Auto => AUTO_EARLY,
        };
    if early {
        let plan = sorter_plan_of(c, &mut sc.sorters)?;
        let floor = pre_leg_sorter_floor(c, &plan);
        c.sorter_plan = Some(plan);
        if let Some(f) = floor {
            if ask(hooks, f) {
                return Ok(Stepped::Out(Routed::Rejected { cost: f }));
            }
        }
    }
    // 高架定层是 route 里最贵的一步，之前把已经定了的代价都算上再问一次
    let legs = (hooks.sooner && floor_pre.is_some() && !opt.quick).then(|| leg_cost_floor(c, &mut sc.elevation));
    if let Some(legs) = legs {
        let f = pre_elev_floor(c, legs);
        if ask(hooks, f) {
            return Ok(Stepped::Out(Routed::Rejected { cost: f }));
        }
    }
    if opt.no_lift {
        // 坡的半层不能压分拣器的手臂，要先知道分拣器落在哪（和 scoreLayout 用同一份）
        if c.sorter_plan.is_none() {
            c.sorter_plan = Some(sorter_plan_of(c, &mut sc.sorters)?);
        }
        // 断开一段罚很多，定下来一段就再问一次
        let mut cost = 0.0;
        let gone = if let Some(legs) = legs {
            let f = pre_elev_floor(c, legs);
            if ask(hooks, f) {
                return Ok(Stepped::Out(Routed::Rejected { cost: f }));
            }
            let mut worse = |more: f64| {
                cost = f + more;
                ask(hooks, cost)
            };
            ramp_legs_ready(c, &mut sc.elevation, Some(&mut worse))
        } else {
            ramp_legs(c, &mut sc.elevation, None)
        };
        if gone {
            return Ok(Stepped::Out(Routed::Rejected { cost }));
        }
    } else if opt.quick {
        estimate_legs(c);
    } else {
        // 高架分层的局部搜索之前，按已经判死的段再问一次（elevAsk；只在上面 preLegWantFloor 问过时问）
        if c.want_counts.is_some() {
            c.elev_ask = true;
        }
        let mut elev_ask = |cc: &RouteCtx, n_dead: usize| -> Option<f64> {
            let f = pre_leg_elev_floor(cc, n_dead)?;
            ask(hooks, f).then_some(f)
        };
        if legs.is_some() {
            lift_legs_ready(c, &mut sc.elevation, Some(&mut elev_ask))?;
        } else {
            lift_legs(c, &mut sc.elevation, Some(&mut elev_ask))?;
        }
        if let Some(f) = c.elev_rejected {
            return Ok(Stepped::Out(Routed::Rejected { cost: f }));
        }
    }
    let mut res = score_layout_take(c, hooks, &mut sc.sorters, &mut sc.score)?;
    if let Routed::Done(l) = &mut res {
        if opt.no_lift {
            l.no_lift = Some(true); // 后处理（plan/index.js）、校验（plan/validate.js）认这个
        }
        l.loose = c.loose.take(); // 挖空位的第二遍照第一遍放开的行排
    }
    Ok(Stepped::Out(res))
}

// ---------- 按选项算数的小函数（参数是调用方给 route() 的选项，没写的按 DEFAULTS） ----------

/// BELT_SPEED[belt]：1、2、3 级带每秒几个，别的（JS 读到 undefined）是 NaN
fn belt_speed_of(belt: f64) -> f64 {
    if belt.fract() == 0.0 && (1.0..=3.0).contains(&belt) {
        data::belt_speed(belt as u32).unwrap_or(f64::NAN)
    } else {
        f64::NAN
    }
}

/// stackCapOf(ro)：自动集装机（pilers）开着时单条带的运力（后处理按它放集装机，plan/addons.js 的 stackPilers），关着时 0
pub fn stack_cap_of(ro: &RouteOptions) -> f64 {
    let d = Opt::default();
    if ro.pilers.unwrap_or(d.pilers) {
        belt_speed_of(ro.belt.unwrap_or(d.belt)) * ro.stack.unwrap_or(d.stack) * 60.0
    } else {
        0.0
    }
}

/// productCapOf(ro)：产物带一条最多运多少（belts.rs 的 pileCap，超了拆带）
pub fn product_cap_of(ro: &RouteOptions) -> f64 {
    let d = Opt::default();
    product_cap(
        belt_speed_of(ro.belt.unwrap_or(d.belt)) * 60.0,
        ro.stack.unwrap_or(d.stack),
        ro.sorter_stack.unwrap_or(d.sorter_stack),
        ro.pilers.unwrap_or(d.pilers),
        ro.pile_model.unwrap_or(d.pile_model),
    )
}

/// sorterStackOf(ro)：集装分拣器往带上叠几层，不小于 1 的整数（Math.max(1, Math.floor(x) || 1)：0、NaN 按 1）
pub fn sorter_stack_of(ro: &RouteOptions) -> f64 {
    let f = ro
        .sorter_stack
        .unwrap_or(Opt::default().sorter_stack)
        .floor();
    let f = if f == 0.0 || f.is_nan() { 1.0 } else { f };
    jsmath::max(1.0, f)
}
