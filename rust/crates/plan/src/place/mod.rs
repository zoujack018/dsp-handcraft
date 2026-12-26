//! 摆放搜索（src/plan/place.js）：模拟退火决定配方组怎么拆块、每块放第几行、行内排第几、左边空几列，成本由 route() 给。
//! 两种内核都移了：主干内核（routeOptions.core 不是 'typeset'）在这里，排版内核的几个口子在 [`ts`]（接 [`crate::typeset`]，
//! 状态的 seq、W、bays、gaps、cuts 在 SearchState 的 extra 里；定点精修 polish 在 search.rs）。
//! 随机数、lankyWidth、blockCaps、layers 用 [`crate::rng`]、[`crate::shared`]、[`crate::caps`]。
//!
//! 怎么调（同 JS 的 tasks.js、index.js，输入输出都是纯数据，形状见 [`io`]）：
//! - 帮手线程：[`search_rounds`]（kind 'search'，JS 的 searchRounds）、[`eval_cands`]（kind 'cands'，evalCands）；
//!   或者整份活交给 [`run_task`]（{ kind, options, rounds | part, parts } → JS 那样的结果）。
//! - 主线程：[`cached_rank`]、[`rank_cands`]、[`adopt_cands`]、[`precompute`]、[`merge_rounds`]；单线程驱动 [`optimize`]。
//! - 每个线程留一份 [`SearchCache`]（route() 的缓冲和 place.js 模块级的几个记录），一直传同一份：同一条线的几份搜索活
//!   不用每份都评估一遍初始解。缓存里装过什么不改结果。
//! - [`Ctl`]：钟和逐步记录。没给钟就没有时间上限（timeLimit 不起作用）；JS 每 32 步看一次 Date.now()，这里看同样的时机。
//!   实时预览的快照（onSnapshot、snapshotMs）不支持。
//!
//! 和 JS 对拍：tools/rust/dump-search.mjs 导的 search/（真实驱动发的活、主线程的调用、每一步的记录），测试在 tests/place.rs。
//! 有意和 JS 不一样的地方写在各个模块开头（缓存按图的内容认图、邻域返回动作、几处排序的 NaN、热启动在合并时不评估……）。
pub mod init;
pub mod io;
pub mod memo;
pub mod moves;
pub mod near;
pub mod search;
pub mod stats;
pub mod ts;

use std::fmt;

use model::conv::{Cx, FromV, ToV};
use model::golden::Value;
use model::{Graph, SearchState};

use crate::ctx::RouteError;

pub use init::{initial_states, layered_rows, split_over, whole_blocks, wrap_rows};
pub use io::{CandsOut, Concluded, Kept, Rank, RoundOut, SearchOptions, Skeleton};
pub use moves::{move_mix, neighbor, Move, Spot, MOVE_MIX_DEFAULT};
pub use search::{
    adopt_cands, cached_rank, eval_cands, merge_rounds, optimize, precompute, rank_cands,
    search_rounds, SearchCache, Snapshot,
};
pub use stats::{InitWork, MoveCell, MoveStats, RoundWork, SearchWork};

/// 搜索出错
#[derive(Clone, Debug, PartialEq)]
pub enum SearchError {
    /// route() 抛的（JS 抛错的地方）
    Route(RouteError),
    /// 还没移的部分（现在没有：排版内核接上以后不再交回它，留着给以后）
    NotPorted(&'static str),
    /// 输入不对（JS 会抛 TypeError、死循环或者照算出怪结果的）
    BadInput(String),
    /// Rust 版不跑的选项（model 的 RouteOptions::unsupported：跨线用的、没移的、不认识的 routeOptions 键）：调用方照 JS 跑
    Unsupported(String),
}

impl fmt::Display for SearchError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            SearchError::Route(e) => write!(f, "route()：{e}"),
            SearchError::NotPorted(what) => write!(f, "还没移：{what}"),
            SearchError::BadInput(m) => write!(f, "输入不对：{m}"),
            SearchError::Unsupported(m) => write!(f, "Rust 版不跑：{m}"),
        }
    }
}

impl std::error::Error for SearchError {}

impl From<RouteError> for SearchError {
    fn from(e: RouteError) -> Self {
        SearchError::Route(e)
    }
}

impl From<model::conv::Error> for SearchError {
    fn from(e: model::conv::Error) -> Self {
        SearchError::BadInput(e.to_string())
    }
}

/// 一轮退火的逐步记录（对拍找分岔用，同 tools/rust/dump-search.mjs 的 trace）
#[derive(Debug)]
pub enum Trace<'a> {
    /// 起点：第 s 轮，接不接力，起点排法（扰动过的），它的代价，到这时抽了几次随机数
    Start {
        s: u32,
        relay: bool,
        st: &'a SearchState,
        cost: f64,
        draws: u64,
    },
    /// 一步：第 i 步，候选排法，怎么收场（0 没改状态、1 注定被拒、2 算了代价），代价（被拒时是拒的那个下限），接受了没，
    /// 这一步完了一共抽了几次随机数，这一轮起点之后调了几次 route()
    Step {
        i: u64,
        cand: &'a SearchState,
        code: u8,
        cost: f64,
        accepted: bool,
        draws: u64,
        routes: u64,
    },
    /// 收尾：这一轮最好的代价，存档几个
    End { best_cost: f64, archive: usize },
}

/// 搜索的钟和逐步记录
#[derive(Default)]
pub struct Ctl<'a> {
    /// 现在几毫秒（同 JS 的 Date.now()，只比先后）。没有时不看时间上限
    pub now_ms: Option<&'a dyn Fn() -> f64>,
    /// 每一步记一条（不给就不记）
    pub trace: Option<&'a mut dyn FnMut(&Trace<'_>)>,
    /// 实时预览：每隔 options.snapshotMs 报一次（不给就不报；要有钟）
    pub snap: Option<&'a mut dyn FnMut(&Snapshot<'_>)>,
    /// 备忘按带块号的键查（同 JS）。平常不带块号：换了块号的同一张排法直接判拒，图一样，route() 少调几次；
    /// 和 JS 逐步对 route() 次数、在哪儿收场时要开。记账（moveStats、workStats）的搜索总是按带块号的查
    pub by_name: bool,
}

/// 线程池里的一份搜索活（JS 的 tasks.js 的 runTask，kind 'search'、'cands'、'neighbors'）：task 是 JS 的样子
/// （{ kind, options, rounds }、{ kind, options, part, parts }，neighbors 的见 [`near`]；calc、seg 不看，图由调用方给），返回 JS 那样的结果（写好的标准 JSON）。
/// work: true（记工作量的账，JS 回 { r, w }）不支持
pub fn run_task(
    cache: &mut SearchCache,
    graph: &Graph,
    task: &Value,
    ctl: &mut Ctl,
) -> Result<Value, SearchError> {
    let cx = graph.cx();
    let get = |k: &str| task.get(k).unwrap_or(&Value::Undef);
    if matches!(get("work"), Value::Bool(true)) {
        return Err(SearchError::BadInput(
            "work: true（工作量的账）不支持".into(),
        ));
    }
    let options = SearchOptions::from_v(get("options"), &cx)?;
    match get("kind").as_str() {
        Some("search") => {
            let rounds: Vec<u32> = FromV::from_v(get("rounds"), &cx)?;
            let out = search_rounds(cache, graph, &options, &rounds, ctl)?;
            if matches!(get("lazy"), Value::Bool(true)) {
                return Ok(Value::Json(io::rounds_apart(&out, &cx)));
            }
            text_of(&out, &cx)
        }
        Some("cands") => {
            let num = |k: &str| -> Result<u32, SearchError> {
                match get(k) {
                    Value::Undef => Ok(if k == "parts" { 1 } else { 0 }),
                    v => Ok(u32::from_v(v, &Cx::default())?),
                }
            };
            text_of(&eval_cands(cache, graph, &options, num("part")?, num("parts")?)?, &cx)
        }
        Some("neighbors") => text_of(&near::near(cache, graph, task)?, &cx),
        k => Err(SearchError::BadInput(format!("不认识的活 {k:?}"))),
    }
}

fn text_of(x: &impl ToV, cx: &Cx) -> Result<Value, SearchError> {
    let mut out = String::new();
    x.push_text(cx, &mut out);
    Ok(Value::Json(out))
}
