//! 网页和 Node 的 wasm 入口：JS 帮手线程的搜索活（kind 'search'、'cands'）、后处理（'finish'、'reroute'）和单线程驱动的搜索（'optimize'）交给 Rust 跑，
//! 结果照 JS 的样子交回去。JS 那头是 src/plan/rust-engine.js（编码、解码、退回 JS），开关在 src/plan/engine.js，编译用 tools/rust/build-wasm.mjs。
//!
//! 接口是裸的 C ABI（不用 wasm-bindgen）：字符串走线性内存（JS 用 dsp_alloc 要一块、写 UTF-8 进去），进出都是标准 JSON
//! （tools/rust/cjson.mjs 的格式，rust/crates/golden/FORMAT.md：-0、NaN、Infinity、undefined、Map、组引用都打标签）。
//! 结果写在实例自己的输出缓冲里（dsp_out_ptr、dsp_out_len 读），下一次调用会盖掉。
//!
//! - `dsp_graph_load(ptr, len) -> 句柄`：读一张图（JS buildGraph 的结果，同 tools/rust/dump-search.mjs 的 graph.json），留在实例里；
//!   0 是读不成（输出缓冲里是 {"error": …}）。JS 按图缓存句柄，同一个线程里一张图只送一次。`dsp_graph_drop(句柄)` 扔掉。
//! - `dsp_run(句柄, ptr, len) -> 0 | 1 | 2`：跑一份活（{ kind: 'search' | 'cands' | 'optimize', options, rounds | part, parts }），
//!   0 时输出缓冲里是结果（同 JS 的 searchRounds、evalCands、optimize 的返回值，布局 pos 的 g 写成 {"$group": 组号}），
//!   后处理的活（{ kind: 'finish' | 'reroute', groups, layout, ctx, other?, names? }，见 plan 的 finish/ctx.rs）自带用到的组，不看句柄（给 0），
//!   1 时是 {"error": …}（输入不对、route() 出错这类；panic 不在这里，是 trap，消息先经 env.report_panic 交给 JS），
//!   2 时也是 {"error": …}：Rust 版不跑的选项（跨线用的、没移的、不认识的 routeOptions 键，model 的 RouteOptions::unsupported），
//!   JS 那头照 JS 跑、按「option」记一次退回；3 时也是 {"error": …}：这个网址不能用 Rust 引擎（[`site`]），JS 那头按「host」退回。
//! - `dsp_fold_*`：叠带里最费的几个循环（一份活里要叫几万次，数不走 JSON），见 fold.rs。
//! - `dsp_stats() -> 长度`：实例的账写进输出缓冲（活数、各段用时、分配器的账：占着、最多占着、用到的最高地址、grow 了几次）。
//!
//! 一个实例（一个线程）一份 SearchCache（route() 的缓冲和 place.js 模块级的几个记录），一直用同一份，同 JS 的帮手线程。
//! 导入：env.now_ms（Date.now()，搜索的时间上限看它）、env.perf_ms（performance.now()，只给账用）、env.report_panic，
//! env.snapshot（实时预览：options.snapshotMs > 0 时每隔那么久交一次步数和目前最好那张），env.where_am_i（这个线程的 location.href：建引擎时问一次，[`site`] 判能不能跑；判在 wasm 里，改 JS 里的一处判断跑不起来），
//! jsmath.exp / log / pow / sin / cos …（JS 的 Math，见 jsmath：网页里 Rust 和同一个页面的 JS 用同一份超越函数）。
//! 内存：分配器是 [`alloc`] 的 TLSF，一开始就用整块初始内存（build.rs 的 --initial-memory），不 grow。
//!
//! 对拍：tests/golden.rs（本机，文字层逐字比 JS 的结果）；过 JS 的桥整份比是 tools/rust/wasm-golden.mjs，整次规划是 tools/rust/wasm-e2e.mjs。
pub mod alloc;
mod fold;
mod host;
#[cfg(pgo_gen)]
mod pgo;
pub mod site;

use std::cell::RefCell;

use golden::Value;
use model::conv::{Cx, FromV, ToV};
use model::golden::fast::IndexMap;
use model::Graph;
use plan::finish::{finish_one, finish_tail, group_ids, rank, FinishError, FinishOut, FinishTask};
use plan::place::{optimize, run_task, Ctl, SearchCache, SearchError, SearchOptions, Snapshot};

/// 从 JS 桥的同一个生成值读取，见 build.rs 和 rust/engine-id.mjs。
pub const ABI: u32 = include!(concat!(env!("OUT_DIR"), "/abi.rs"));

/// 一个实例的账（dsp_stats 报给 JS）
#[derive(Clone, Debug, Default)]
pub struct Stats {
    /// 跑完的活（含交回 {error} 的）
    pub tasks: u64,
    /// 其中交回 {error} 的
    pub errors: u64,
    /// 其中是不跑的选项的（dsp_run 返回 2）
    pub unsupported: u64,
    /// 其中是这个网址不能用的（dsp_run 返回 3）
    pub host_refused: u64,
    /// 读进来几张图
    pub graphs: u64,
    /// 读图、读活、搜索、写结果各用了多少毫秒（performance.now()）
    pub graph_ms: f64,
    pub parse_ms: f64,
    pub run_ms: f64,
    pub write_ms: f64,
    /// 进出的 JSON 一共多少字节
    pub in_bytes: f64,
    pub out_bytes: f64,
}

/// 一个线程的引擎：读进来的图、搜索的缓存、输出缓冲，在哪个网址（建的时候问的，[`site`]）
pub struct Engine {
    cache: SearchCache,
    /// 句柄 = 下标 + 1；扔掉的留 None
    graphs: Vec<Option<Graph>>,
    out: Vec<u8>,
    pub stats: Stats,
    /// 这个线程的 location.href（Node、本机测试是空的）和它能不能跑
    location: String,
    site_ok: bool,
}

impl Default for Engine {
    fn default() -> Self {
        Engine::at(&host::location())
    }
}

/// 一份活跑不成：Unsupported 是 Rust 版不跑的选项、Host 是这个网址不能用（这两种 JS 那头都照 JS 跑），Failed 是出错
#[derive(Clone, Debug, PartialEq)]
pub enum RunError {
    Unsupported(String),
    Host(String),
    Failed(String),
}

impl RunError {
    /// dsp_run 的返回值
    pub fn code(&self) -> u32 {
        match self {
            RunError::Unsupported(_) => 2,
            RunError::Host(_) => 3,
            RunError::Failed(_) => 1,
        }
    }
}

impl std::fmt::Display for RunError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            RunError::Unsupported(m) | RunError::Host(m) | RunError::Failed(m) => f.write_str(m),
        }
    }
}

impl From<String> for RunError {
    fn from(m: String) -> Self {
        RunError::Failed(m)
    }
}

impl From<SearchError> for RunError {
    fn from(e: SearchError) -> Self {
        match e {
            SearchError::Unsupported(_) => RunError::Unsupported(e.to_string()),
            e => RunError::Failed(e.to_string()),
        }
    }
}

/// {"error": msg}
fn error_text(msg: &str) -> String {
    let mut m = IndexMap::default();
    m.insert("error".to_string(), Value::Str(msg.to_string()));
    golden::to_text(&Value::Obj(m))
}

/// 一次快照的标准 JSON：同 place.js 交给 onSnapshot 的那几样，只是没有当前那张的布局，
/// 目前最好那张（best）和上一次报的一样时也不带（JS 那头接着用上一次的）
fn snapshot_text(graph: &Graph, x: &Snapshot, last: &mut Option<(u32, (usize, u64))>) -> String {
    let mut m = IndexMap::default();
    let mut put = |k: &str, v: Value| {
        m.insert(k.to_string(), v);
    };
    put("s", Value::Num(x.s as f64));
    put("i", Value::Num(x.i as f64));
    put("iterations", Value::Num(x.iterations));
    put("T", Value::Num(x.t));
    put("cost", Value::Num(x.cost));
    put("feasible", Value::Bool(x.feasible));
    put("accepted", Value::Num(x.accepted));
    put("bestCost", Value::Num(x.best_cost()));
    let key = Some((x.s, x.best_key()));
    if *last != key {
        *last = key;
        put("best", x.best_layout().to_v(&graph.cx()));
    }
    golden::to_text(&Value::Obj(m))
}

/// 一次试跑：{ net, order } → { rates, share, full, curve }（crates/flow；full 是几分钟满产，没到过的是 null；curve 是每 15 秒送走几个，一种成品一行）。
/// 带 look（另一份 order，开工先后一样）的接着看稳不稳，结果多一项 look；先定下来够的，当场经 env.snapshot 交出去；不够的不看，没有 look
fn flow_text(task: &Value) -> Result<String, RunError> {
    let part = |k: &str| {
        task.get(k)
            .ok_or_else(|| RunError::Failed(format!("缺 {k}")))
    };
    let net = flow::Net::from_v(part("net")?).map_err(RunError::Failed)?;
    let order = |k: &str| flow::Order::from_v(part(k)?).map_err(RunError::Failed);
    let o = order("order")?;
    if task.get("look").is_none() {
        return Ok(golden::to_text(&Value::Obj(answer_obj(&flow::run(&net, &o)))));
    }
    let mut told = |a: &flow::Answer| host::snapshot(&golden::to_text(&Value::Obj(answer_obj(a))));
    let (a, b) = flow::run_both(&net, &o, &order("look")?, &mut told);
    let mut out = answer_obj(&a);
    if let Some(b) = b {
        out.insert("look".to_string(), Value::Obj(answer_obj(&b)));
    }
    Ok(golden::to_text(&Value::Obj(out)))
}

fn answer_obj(a: &flow::Answer) -> IndexMap<String, Value> {
    let row = |v: &Vec<u32>| Value::Arr(v.iter().map(|&n| Value::Num(n as f64)).collect());
    let rows = |v: &Vec<Vec<u32>>| Value::Arr(v.iter().map(row).collect());
    let mut out = vec![
        ("rates", Value::Arr(a.rates.iter().map(|&n| Value::Num(n)).collect())),
        ("share", Value::Num(a.share)),
        ("full", a.full.map_or(Value::Null, Value::Num)),
        ("curve", rows(&a.curve)),
    ];
    if !a.lows.is_empty() {
        out.push(("lows", Value::Arr(a.lows.iter().map(rows).collect())));
        out.push(("idle", rows(&a.idle)));
    }
    out.into_iter().map(|(k, v)| (k.to_string(), v)).collect()
}

/// 一份后处理的活（JS 的 finishOne、rerouteTail）：finish 交回 { layout, pre?: { layout, other } }、{ attachRetry: true } 或 null，reroute 交回布局。
/// 只做换先后的其中一遍时（ctx.attachOnly）前面多一行 { class, cost, area?, retry? }：驱动先看这一行，挑中的那遍才解开后面的
fn finish_text(task: &Value) -> Result<String, RunError> {
    let (graph, task) = FinishTask::from_value(task).map_err(|e| match e {
        FinishError::Unsupported(m) => RunError::Unsupported(m),
        FinishError::Bad(m) => RunError::Failed(m),
    })?;
    let obj = |v: Vec<(&str, Value)>| {
        Value::Obj(v.into_iter().map(|(k, v)| (k.to_string(), v)).collect())
    };
    // 布局的组照交来的写法写回去：「#第几个」
    let ids = group_ids(graph.groups.len());
    let cx = Cx::with_groups(&ids);
    let text = |l: &model::layout::Layout| {
        let mut out = String::new();
        l.push_text(&cx, &mut out);
        Value::Json(out)
    };
    let mut head = String::new();
    let out = match task {
        FinishTask::Finish { layout, ctx } => match {
            let got = finish_one(&graph, &layout, &ctx);
            if ctx.attach_only.is_some() {
                let (class, cost) = rank(&got);
                let mut v = vec![
                    ("class", Value::Num(class as f64)),
                    ("cost", Value::Num(cost)),
                ];
                match &got {
                    FinishOut::Done(f) => v.push(("area", Value::Num(f.layout.area))),
                    FinishOut::AttachRetry => v.push(("retry", Value::Bool(true))),
                    FinishOut::None => {}
                }
                head = golden::to_text(&obj(v)) + "\n";
            }
            got
        } {
            FinishOut::None => Value::Null,
            FinishOut::AttachRetry => obj(vec![("attachRetry", Value::Bool(true))]),
            FinishOut::Done(f) => {
                let mut v = vec![("layout", text(&f.layout))];
                if let Some((l, other)) = &f.pre {
                    let pre = vec![("layout", text(l)), ("other", Value::Num(*other))];
                    v.push(("pre", obj(pre)));
                }
                obj(v)
            }
        },
        FinishTask::Reroute {
            mut layout,
            ctx,
            other,
        } => {
            finish_tail(&graph, &mut layout, &ctx, other);
            text(&layout)
        }
    };
    Ok(head + &golden::to_text(&out))
}

impl Engine {
    /// 建引擎：网址问宿主（env.where_am_i；本机是空的，同 Node）
    pub fn new() -> Self {
        Self::default()
    }

    /// 给定网址建引擎（本机测试用；wasm 里由 new 问宿主）
    pub fn at(location: &str) -> Self {
        Engine {
            cache: SearchCache::default(),
            graphs: Vec::new(),
            out: Vec::new(),
            stats: Stats::default(),
            location: location.to_string(),
            site_ok: site::allowed(location),
        }
    }

    /// 读一张图（标准 JSON），返回句柄
    pub fn load_graph(&mut self, text: &str) -> Result<u32, String> {
        let t0 = host::perf_ms();
        self.stats.in_bytes += text.len() as f64;
        let v = golden::parse(text).map_err(|e| format!("图不是标准 JSON：{e}"))?;
        let g = Graph::from_v(&v, &Cx::default()).map_err(|e| format!("图读不成：{e}"))?;
        let slot = match self.graphs.iter().position(Option::is_none) {
            Some(i) => {
                self.graphs[i] = Some(g);
                i
            }
            None => {
                self.graphs.push(Some(g));
                self.graphs.len() - 1
            }
        };
        self.stats.graphs += 1;
        self.stats.graph_ms += host::perf_ms() - t0;
        Ok(slot as u32 + 1)
    }

    /// 扔掉一张图（句柄不对时什么也不做），返回扔没扔
    pub fn drop_graph(&mut self, h: u32) -> bool {
        match self.graphs.get_mut((h as usize).wrapping_sub(1)) {
            Some(g @ Some(_)) => {
                *g = None;
                true
            }
            _ => false,
        }
    }

    /// 现在留着几张图
    pub fn graph_count(&self) -> usize {
        self.graphs.iter().flatten().count()
    }

    /// 跑一份活（标准 JSON），返回结果的标准 JSON；Err 是给 JS 看的原因（不跑的选项单分一种）。clock：给不给钟（不给就没有时间上限，本机对拍用）
    pub fn run(&mut self, h: u32, text: &str, clock: bool) -> Result<String, RunError> {
        if !self.site_ok {
            return Err(RunError::Host(format!(
                "这个网址不能用 Rust 引擎：{}",
                self.location
            )));
        }
        let t0 = host::perf_ms();
        self.stats.in_bytes += text.len() as f64;
        let task = golden::parse(text).map_err(|e| format!("活不是标准 JSON：{e}"))?;
        let kind = task.get("kind").and_then(Value::as_str);
        if matches!(kind, Some("finish" | "reroute")) {
            let t1 = host::perf_ms();
            self.stats.parse_ms += t1 - t0;
            let out = finish_text(&task);
            self.stats.run_ms += host::perf_ms() - t1;
            return out;
        }
        // 出图后跑一遍看产量够不够（crates/flow）
        if kind == Some("flow") {
            let t1 = host::perf_ms();
            self.stats.parse_ms += t1 - t0;
            let out = flow_text(&task);
            self.stats.run_ms += host::perf_ms() - t1;
            return out;
        }
        // 几块贴边拼成一张（crates/pack）；一种先后都摆不下的是 null
        if kind == Some("pack") {
            let t1 = host::perf_ms();
            self.stats.parse_ms += t1 - t0;
            let out = pack::Job::from_v(&task).map(|job| {
                pack::pack(&job).map_or_else(|| "null".into(), |p| golden::to_text(&p.to_v()))
            });
            self.stats.run_ms += host::perf_ms() - t1;
            return out.map_err(RunError::Failed);
        }
        let graph = self
            .graphs
            .get((h as usize).wrapping_sub(1))
            .and_then(Option::as_ref)
            .ok_or_else(|| format!("没有句柄 {h} 的图"))?;
        let t1 = host::perf_ms();
        self.stats.parse_ms += t1 - t0;
        let now = host::now_ms;
        let mut last = None;
        let mut snap = |x: &Snapshot| host::snapshot(&snapshot_text(graph, x, &mut last));
        let mut ctl = Ctl {
            now_ms: if clock { Some(&now) } else { None },
            snap: Some(&mut snap),
            ..Ctl::default()
        };
        let out = match kind {
            // 单线程驱动（plan/index.js 的 runRequest 里 search 那一支）：整段搜索 + 收尾
            Some("optimize") => {
                let cx = graph.cx();
                let o = task.get("options").unwrap_or(&Value::Undef);
                SearchOptions::from_v(o, &cx)
                    .map_err(SearchError::from)
                    .and_then(|o| optimize(&mut self.cache, graph, &o, &mut ctl))
                    .map(|c| c.to_v(&cx))
            }
            _ => run_task(&mut self.cache, graph, &task, &mut ctl),
        };
        let t2 = host::perf_ms();
        self.stats.run_ms += t2 - t1;
        let out = out.map(|v| golden::to_text(&v)).map_err(RunError::from);
        self.stats.write_ms += host::perf_ms() - t2;
        out
    }

    /// 账（标准 JSON）
    pub fn stats_text(&self) -> String {
        let s = &self.stats;
        let h = alloc::global_stats();
        let mut m = IndexMap::default();
        let mut put = |k: &str, v: f64| {
            m.insert(k.to_string(), Value::Num(v));
        };
        put("abi", ABI as f64);
        put("tasks", s.tasks as f64);
        put("errors", s.errors as f64);
        put("unsupported", s.unsupported as f64);
        put("hostRefused", s.host_refused as f64);
        put("graphs", s.graphs as f64);
        put("graphsHeld", self.graph_count() as f64);
        put("graphMs", s.graph_ms);
        put("parseMs", s.parse_ms);
        put("runMs", s.run_ms);
        put("writeMs", s.write_ms);
        put("inBytes", s.in_bytes);
        put("outBytes", s.out_bytes);
        put("heapBase", h.base as f64);
        put("poolBytes", h.pool_bytes as f64);
        put("inUse", h.in_use as f64);
        put("peakInUse", h.peak as f64);
        put("highWater", h.high_water as f64);
        put("blocks", h.blocks as f64);
        put("grows", h.grows as f64);
        put("maxBlock", h.max_block as f64);
        golden::to_text(&Value::Obj(m))
    }
}

// ---------- 导出（裸的 C ABI） ----------

thread_local! {
    static ENGINE: RefCell<Option<Engine>> = const { RefCell::new(None) };
}

/// 第一次用时建引擎、装 panic 的钩子（消息交给 JS，随后 trap）
fn with<R>(f: impl FnOnce(&mut Engine) -> R) -> R {
    ENGINE.with(|e| {
        let mut e = e.borrow_mut();
        let eng = e.get_or_insert_with(|| {
            std::panic::set_hook(Box::new(|info| host::report_panic(&info.to_string())));
            Engine::new()
        });
        f(eng)
    })
}

/// 输入的那段内存当成 UTF-8 读
///
/// # Safety
/// [ptr, ptr + len) 是 dsp_alloc 要来、JS 写好的
unsafe fn input<'a>(ptr: *const u8, len: usize) -> Result<&'a str, String> {
    let bytes = if len == 0 {
        &[][..]
    } else {
        std::slice::from_raw_parts(ptr, len)
    };
    std::str::from_utf8(bytes).map_err(|e| format!("输入不是 UTF-8：{e}"))
}

/// 接口的版本（[`ABI`]）
#[no_mangle]
pub extern "C" fn dsp_abi() -> u32 {
    ABI
}

/// 叠带的小调用（[`fold`]）能不能用：同 dsp_run 返回 3 的那条，只许在能跑的网址。先叫它：引擎、panic 的钩子也是这时建的
#[no_mangle]
pub extern "C" fn dsp_fold_allowed() -> u32 {
    with(|e| e.site_ok as u32)
}

/// 要一块 len 字节的内存（JS 往里写输入），对齐 1
#[no_mangle]
pub extern "C" fn dsp_alloc(len: usize) -> *mut u8 {
    // 大小至少 1：Layout 不收 0
    let l = std::alloc::Layout::from_size_align(len.max(1), 1).expect("大小合理");
    unsafe { std::alloc::alloc(l) }
}

/// 还回 dsp_alloc 要的那块
///
/// # Safety
/// ptr、len 和 dsp_alloc 时一样
#[no_mangle]
pub unsafe extern "C" fn dsp_free(ptr: *mut u8, len: usize) {
    if !ptr.is_null() {
        let l = std::alloc::Layout::from_size_align(len.max(1), 1).expect("大小合理");
        std::alloc::dealloc(ptr, l);
    }
}

/// 输出缓冲的地址（最近一次 dsp_graph_load 出错、dsp_run、dsp_stats 写的）
#[no_mangle]
pub extern "C" fn dsp_out_ptr() -> *const u8 {
    with(|e| e.out.as_ptr())
}

/// 输出缓冲的长度
#[no_mangle]
pub extern "C" fn dsp_out_len() -> usize {
    with(|e| e.out.len())
}

/// 读一张图，返回句柄（≥ 1）；0 是读不成，输出缓冲里是 {"error": …}
///
/// # Safety
/// [ptr, ptr + len) 是 dsp_alloc 要来、JS 写好的
#[no_mangle]
pub unsafe extern "C" fn dsp_graph_load(ptr: *const u8, len: usize) -> u32 {
    let text = input(ptr, len);
    with(|e| match text.and_then(|t| e.load_graph(t)) {
        Ok(h) => {
            e.out.clear();
            h
        }
        Err(msg) => {
            e.out = error_text(&msg).into_bytes();
            0
        }
    })
}

/// 扔掉一张图；返回 1 扔了、0 没有这个句柄
#[no_mangle]
pub extern "C" fn dsp_graph_drop(h: u32) -> u32 {
    with(|e| e.drop_graph(h) as u32)
}

/// 跑一份活：0 输出缓冲里是结果，1 是 {"error": …}，2 是不跑的选项、3 是这个网址不能用（也是 {"error": …}）
///
/// # Safety
/// [ptr, ptr + len) 是 dsp_alloc 要来、JS 写好的
#[no_mangle]
pub unsafe extern "C" fn dsp_run(h: u32, ptr: *const u8, len: usize) -> u32 {
    let text = input(ptr, len);
    with(|e| {
        let r = text
            .map_err(RunError::Failed)
            .and_then(|t| e.run(h, t, true));
        e.stats.tasks += 1;
        let (code, out) = match r {
            Ok(s) => (0, s),
            Err(err) => {
                e.stats.errors += 1;
                match err {
                    RunError::Unsupported(_) => e.stats.unsupported += 1,
                    RunError::Host(_) => e.stats.host_refused += 1,
                    RunError::Failed(_) => {}
                }
                (err.code(), error_text(&err.to_string()))
            }
        };
        e.stats.out_bytes += out.len() as f64;
        e.out = out.into_bytes();
        code
    })
}

/// 实例的账写进输出缓冲，返回长度
#[no_mangle]
pub extern "C" fn dsp_stats() -> usize {
    with(|e| {
        e.out = e.stats_text().into_bytes();
        e.out.len()
    })
}

/// 录画像的构建才有：把计数写成 .profraw 放进输出缓冲，返回长度
#[cfg(pgo_gen)]
#[no_mangle]
pub extern "C" fn dsp_prof() -> usize {
    with(|e| {
        e.out = pgo::raw();
        e.out.len()
    })
}
