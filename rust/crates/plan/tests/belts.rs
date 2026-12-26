//! belts.rs（src/plan/layout/belts.js 的 routeItems，route() 第二步）对拍 JS：每一次 routeItems 调用，从 JS 调用之前的 c 建 RouteCtx、
//! 跑 Rust 的 route_items，写回去和 JS 调用之后的 c 逐位比（段、高架段、链、两侧表、夹带、运力、罚分）。两批标准答案（没有就报该跑哪个脚本）：
//! 1. tools/rust/capture-steps.mjs 抓的 out/rust-golden/calls/steps/：route() 标准答案那批排法、线本来的选项；
//! 2. tools/rust/capture-belts.mjs 抓的 out/rust-golden/calls/belts/：同一批线换选项、换排法，走到第 1 批走不到的分支
//!    （拆带、原料切段、左右试入口、喷涂的几种空当、接站、块间物品、多于 4 个和 16 个访问、分拣器列挤爆、不剪枝）。
//!
//! addLoad 记下的竖直段不在快照里：每次 addLoad 的列就是一截 link 高架的 xv（两头段的通道），高架段比上了它也就对上了。
//!
//! 缓冲（belts::Scratch）跨调用、跨线反复用：上面两项每条线一个线程、各用线程自己的一份；另有一项两批的全部记录按线轮流、共用一份，
//! 每次比完把布线的结果还回去（give_back，下一次接着用那些缓冲）。另核 route_lite 的结果还给 RouteScratch 时 bench 那组数不变。
use golden::{Opts, Value};
use model::bench::BenchTuple;
use model::conv::{Cx, FromV, ToV};
use model::dump::CaseData;
use model::layout::RouteOutcome;
use model::options::RouteHooks;
use model::Graph;
use plan::belts::{route_items, route_items_with, Scratch};
use plan::ctx::{CtxInputs, RouteCtx, RouteError, Stage};
use plan::positions::place_blocks;
use plan::route::{resolve_options, route_lite, RouteScratch};
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

const STEP: &str = "plan_layout_belts.js_routeItems";

/// 一批标准答案：目录（相对 out/rust-golden）和导它的脚本
struct Batch {
    dir: &'static str,
    script: &'static str,
}

const STEPS: Batch = Batch {
    dir: "calls/steps",
    script: "tools/rust/capture-steps.mjs",
};
const VARIANTS: Batch = Batch {
    dir: "calls/belts",
    script: "tools/rust/capture-belts.mjs",
};

impl Batch {
    fn root(&self) -> PathBuf {
        golden::require(self.dir, self.script)
    }

    /// cases.json 里的线名
    fn cases(&self) -> Vec<String> {
        let m = golden::load(&self.root().join("cases.json"));
        m.get("cases")
            .and_then(Value::as_obj)
            .expect("cases.json 没有 cases")
            .keys()
            .cloned()
            .collect()
    }
}

fn graph_of(case: &str) -> Graph {
    let p = golden::route::dir().join(case).join("graph.json");
    Graph::from_v(&golden::load(&p), &Cx::default())
        .unwrap_or_else(|e| panic!("{}：{e}", p.display()))
}

/// 一个 jsonl 文件的每一行（没有这个文件就是这条线没走到这个函数）
fn lines(path: &Path) -> Vec<Value> {
    raw_lines(path)
        .iter()
        .map(|l| golden::parse(l).unwrap_or_else(|e| panic!("{}：{e}", path.display())))
        .collect()
}

/// 同上，先不解析（全部记录一起留着时省内存）
fn raw_lines(path: &Path) -> Vec<String> {
    let Ok(text) = std::fs::read_to_string(path) else {
        return Vec::new();
    };
    text.lines()
        .filter(|l| !l.is_empty())
        .map(str::to_string)
        .collect()
}

fn meta_text(rec: &Value) -> String {
    rec.get("meta").map(golden::to_text).unwrap_or_default()
}

/// 调用之前 c 里已有几条罚分
fn penalties_in(c: &Value) -> usize {
    c.get("penalties")
        .and_then(Value::as_arr)
        .map_or(0, |a| a.len())
}

/// 一条线的统计：比了几次、其中几次加了罚分、几次 JS 抛错（Rust 也要报错）
#[derive(Default)]
struct Count {
    calls: usize,
    penalized: usize,
    threw: usize,
}

/// 一次调用：从 JS 调用之前的 c 建上下文，用 run 跑 Rust 的 route_items，和 JS 调用之后的 c 比，计数、记下前几处不一样；
/// 比完（没报错时）再把上下文交给 after
#[allow(clippy::too_many_arguments)]
fn check_rec(
    graph: &Graph,
    case: &str,
    rec: &Value,
    run: &mut dyn FnMut(&mut RouteCtx) -> Result<(), RouteError>,
    after: &mut dyn FnMut(&mut RouteCtx),
    n: &mut Count,
    bad: &mut Vec<String>,
    total: &mut usize,
) {
    let label = format!("{case} {}", meta_text(rec));
    let arg0 = |k: &str| rec.get(k).and_then(Value::as_arr).map(|a| &a[0]);
    let c_in = arg0("in").expect("记录没有 in");
    let c_after = arg0("after").unwrap_or(c_in);
    let inputs = CtxInputs::from_v(c_in).unwrap_or_else(|e| panic!("{label}：{e}"));
    let mut ctx = RouteCtx::from_v(graph, &inputs, c_in).unwrap_or_else(|e| panic!("{label}：{e}"));
    assert_eq!(ctx.stage, Stage::Placed, "{label}");
    n.calls += 1;
    let res = run(&mut ctx);
    if let Some(msg) = rec.get("threw") {
        n.threw += 1;
        assert!(
            res.is_err(),
            "{label}：JS 抛错（{}），Rust 没报错",
            golden::to_text(msg)
        );
        return;
    }
    assert_eq!(
        rec.get("out"),
        Some(&Value::Undef),
        "{label}：routeItems 没有返回值"
    );
    res.unwrap_or_else(|e| panic!("{label}：{e}"));
    let r = golden::diff(c_after, &ctx.to_v(), &Opts::default());
    if !r.same() {
        *total += r.total;
        if bad.len() < 10 {
            bad.push(format!("{label} routeItems 之后：{}", r.text()));
        }
    }
    if ctx.penalties.len() > penalties_in(c_in) {
        n.penalized += 1;
    }
    after(&mut ctx);
}

/// 一条线：每一次调用前后对拍，记下前几处不一样
fn route_case(batch: &Batch, case: &str, bad: &mut Vec<String>, total: &mut usize) -> Count {
    let graph = graph_of(case);
    let recs = lines(&batch.root().join(STEP).join(format!("{case}.jsonl")));
    let mut n = Count::default();
    for rec in &recs {
        check_rec(
            &graph,
            case,
            rec,
            &mut route_items,
            &mut |_| {},
            &mut n,
            bad,
            total,
        );
    }
    n
}

/// 一批里每条线一个线程，合起来报
fn run_batch(batch: &Batch) {
    let results: Vec<_> = std::thread::scope(|s| {
        let handles: Vec<_> = batch
            .cases()
            .into_iter()
            .map(|case| {
                s.spawn(move || {
                    let (mut bad, mut total) = (Vec::new(), 0);
                    let n = route_case(batch, &case, &mut bad, &mut total);
                    (case, n, bad, total)
                })
            })
            .collect();
        handles
            .into_iter()
            .map(|h| h.join().expect("线程没 panic"))
            .collect()
    });
    let (mut sum, mut total, mut bad) = (Count::default(), 0, Vec::new());
    for (case, n, b, t) in results {
        println!(
            "{case:<9} routeItems {} 次（{} 次加了罚分，{} 次 JS 抛错）",
            n.calls, n.penalized, n.threw
        );
        sum.calls += n.calls;
        sum.penalized += n.penalized;
        sum.threw += n.threw;
        total += t;
        bad.extend(b);
    }
    println!(
        "合计 routeItems {} 次（{} 次加了罚分，{} 次 JS 抛错），{total} 处不一样",
        sum.calls, sum.penalized, sum.threw
    );
    assert!(sum.calls > 0, "没比到东西");
    assert!(bad.is_empty(), "{total} 处不一样：\n{}", bad.join("\n"));
}

/// route() 标准答案那批排法（capture-steps.mjs）
#[test]
fn route_items_same_as_js() {
    run_batch(&STEPS);
}

/// 换选项、换排法的那批（capture-belts.mjs）
#[test]
fn route_items_option_variants_same_as_js() {
    run_batch(&VARIANTS);
}

/// 缓冲跨调用、跨线复用不改结果：两批的全部记录按线轮流（每条线一次、再下一条线……）共用一份 Scratch 跑，逐次对拍，
/// 比完把段、链、两侧表还给这份 Scratch（下一次覆盖着写）
#[test]
fn route_items_shared_scratch_same_as_js() {
    let mut all = Vec::new();
    for batch in [&STEPS, &VARIANTS] {
        for case in batch.cases() {
            let recs = raw_lines(&batch.root().join(STEP).join(format!("{case}.jsonl")));
            all.push((graph_of(&case), case, recs));
        }
    }
    let sc = std::cell::RefCell::new(Scratch::default());
    let (mut n, mut bad, mut total) = (Count::default(), Vec::new(), 0);
    let longest = all.iter().map(|x| x.2.len()).max().unwrap_or(0);
    for t in 0..longest {
        for (graph, case, recs) in &all {
            let Some(line) = recs.get(t) else {
                continue;
            };
            let rec = golden::parse(line).unwrap_or_else(|e| panic!("{case}：{e}"));
            let mut run = |c: &mut RouteCtx| route_items_with(c, &mut sc.borrow_mut());
            let mut give = |c: &mut RouteCtx| {
                sc.borrow_mut().give_back(
                    std::mem::take(&mut c.segments),
                    std::mem::take(&mut c.taps),
                    std::mem::take(&mut c.chains),
                    std::mem::take(&mut c.sides),
                )
            };
            check_rec(
                graph, case, &rec, &mut run, &mut give, &mut n, &mut bad, &mut total,
            );
        }
    }
    println!(
        "共用一份缓冲按线轮流：routeItems {} 次（{} 次加了罚分，{} 次 JS 抛错），{total} 处不一样",
        n.calls, n.penalized, n.threw
    );
    assert!(n.calls > 0, "没比到东西");
    assert!(bad.is_empty(), "{total} 处不一样：\n{}", bad.join("\n"));
}

/// route_lite 的结果还给 RouteScratch（give_back）不改结果：7 条样本线的全部排法按线轮流共用一份 RouteScratch，
/// 每个结果拼一份副本、bench 那组数和标准答案逐位比，原来那份还回去
#[test]
fn route_lite_give_back_same_as_js() {
    let cases: Vec<_> = golden::route::cases()
        .into_iter()
        .filter(|c| !c.extra)
        .map(|c| {
            let d = CaseData::load(&c);
            let opt = resolve_options(&d.options);
            (c.name, d, opt)
        })
        .collect();
    assert_eq!(cases.len(), 7, "该有 7 条 perf 样本线");
    let cx = Cx::default();
    let mut sc = RouteScratch::default();
    let (mut n, mut bad) = (0, Vec::new());
    let longest = cases.iter().map(|x| x.1.states.len()).max().unwrap_or(0);
    for t in 0..longest {
        for (name, d, opt) in &cases {
            let (Some(s), Some(want)) = (d.states.get(t), d.bench.tuples.get(t)) else {
                continue;
            };
            let mut hooks = RouteHooks::default();
            let r = route_lite(&d.graph, s, &d.options, opt, &mut hooks, &mut sc)
                .unwrap_or_else(|e| panic!("{name} 第 {t} 个：{e}"));
            let RouteOutcome::Done(l) = r.clone().into_outcome(s) else {
                panic!("{name} 第 {t} 个：没给 rejectFloor 却被拒了");
            };
            let diff = golden::diff(
                &want.to_v(&cx),
                &BenchTuple::of(&l).to_v(&cx),
                &Opts::default().max(4),
            );
            if !diff.same() && bad.len() < 8 {
                bad.push(format!("{name} 第 {t} 个：{}", diff.text()));
            }
            sc.give_back(r);
            n += 1;
        }
    }
    println!(
        "结果还回去、按线轮流：route_lite {n} 次，{} 个不一样",
        bad.len()
    );
    assert!(n > 0, "没比到东西");
    assert!(bad.is_empty(), "{}", bad.join("\n"));
}

/// 用时（不自动跑：cargo test -p plan --release --test belts -- --ignored --nocapture）：route() 标准答案那几条线的全部排法，
/// Rust 的 place_blocks 之后量 route_items，跑三遍取后两遍。JS 那边同样的排法量 routeItems 拿来比
#[test]
#[ignore]
fn route_items_speed() {
    let (mut all, mut all_n) = (Duration::ZERO, 0);
    for case in golden::route::cases() {
        let d = CaseData::load(&case);
        let (mut t, mut n) = (Duration::ZERO, 0);
        for pass in 0..3 {
            for st in &d.states {
                let mut ctx = RouteCtx::new(&d.graph, st, &d.options, &d.opt, None);
                place_blocks(&mut ctx).unwrap_or_else(|e| panic!("{}：{e}", case.name));
                let t0 = Instant::now();
                route_items(&mut ctx).unwrap_or_else(|e| panic!("{}：{e}", case.name));
                if pass > 0 {
                    t += t0.elapsed();
                    n += 1;
                }
            }
        }
        println!(
            "{:<9} {:>4} 个排法  route_items 平均 {:.1} 微秒",
            case.name,
            d.states.len(),
            t.as_secs_f64() * 1e6 / n as f64
        );
        all += t;
        all_n += n;
    }
    println!(
        "合计 {all_n} 次，平均 {:.1} 微秒",
        all.as_secs_f64() * 1e6 / all_n as f64
    );
}
