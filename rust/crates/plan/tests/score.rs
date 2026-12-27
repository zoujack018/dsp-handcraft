//! score.rs（src/plan/layout/score.js）和 roads.rs（elevation.js 的 roadStats，scoreLayout 里调）对拍 JS。标准答案两份：
//! - tools/rust/capture-steps.mjs 的 out/rust-golden/calls/steps/：15 条线，每条前几个排法 earlySorters 关、开各一遍，另加辅路、blocks 为 null 的；
//! - tools/rust/capture-score.mjs 的 out/rust-golden/calls/score/：同一批线换选项的变体（限宽限长、细长、慢分拣器、一级带、估的站位让供电、
//!   块外的站、负的权重、会拒的 rejectFloor、配电站挖空位的第二遍……），碰前一份碰不到的分支。
//!
//! 每一次记下的调用：从调用之前的 c 建 RouteCtx，跑 Rust 那个函数，返回值逐位比；改 c 的（preLegWantFloor 写 wantCounts，
//! scoreLayout 记惩罚、写高架段的 road 和 c.roads）再把 c 写回去，和调用之后的比。
//! scoreLayout 里问 rejectFloor 的下限要和 JS 依次问的逐位一样：这一遍 layout() 的闭包记录里问过的，去掉前面几问
//! （preLegFloor、preLegWantFloor、preLegSorterFloor、preLegElevFloor 不是 null 的各问一次）就是 scoreLayout 问的，答案照 JS 的给。
use golden::{Opts, Value};
use model::conv::{FromV, ToV};
use model::options::RouteHooks;
use model::Graph;
use plan::ctx::{CtxInputs, RouteCtx, SorterPlan};
use plan::score::{
    pre_leg_elev_floor, pre_leg_floor, pre_leg_sorter_floor, pre_leg_want_floor, score_layout,
    sorter_plan_of,
};
use plan::sorters::Scratch;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Mutex;

const STEPS: &str = "tools/rust/capture-steps.mjs";
const SCORE: &str = "tools/rust/capture-score.mjs";

/// score.js 的几个函数（capture-lib 的子目录名的后半）
const FNS: [&str; 6] = [
    "preLegFloor",
    "preLegWantFloor",
    "sorterPlanOf",
    "preLegSorterFloor",
    "preLegElevFloor",
    "scoreLayout",
];

/// 一条线：标准答案在哪个目录、哪个脚本导的、graph 用哪条线的
#[derive(Clone)]
struct Line {
    dir: PathBuf,
    script: &'static str,
    case: String,
    base: String,
}

fn lines_of() -> Vec<Line> {
    let mut out = Vec::new();
    // capture-steps：cases.json 的 cases
    let steps = golden::require("calls/steps", STEPS);
    let m = golden::load(&steps.join("cases.json"));
    for name in m
        .get("cases")
        .and_then(Value::as_obj)
        .expect("steps/cases.json 没有 cases")
        .keys()
    {
        out.push(Line {
            dir: steps.clone(),
            script: STEPS,
            case: name.clone(),
            base: name.clone(),
        });
    }
    // capture-score：cases.json 的 lines，graph 用底线的
    let score = golden::require("calls/score", SCORE);
    let m = golden::load(&score.join("cases.json"));
    for (name, v) in m
        .get("lines")
        .and_then(Value::as_obj)
        .expect("score/cases.json 没有 lines")
    {
        let base = v
            .get("base")
            .and_then(Value::as_str)
            .expect("score/cases.json：base");
        out.push(Line {
            dir: score.clone(),
            script: SCORE,
            case: name.clone(),
            base: base.to_string(),
        });
    }
    out
}

fn graph_of(base: &str) -> Graph {
    let p = golden::route::dir().join(base).join("graph.json");
    Graph::from_v(&golden::load(&p), &model::conv::Cx::default())
        .unwrap_or_else(|e| panic!("{}：{e}", p.display()))
}

/// 一个 jsonl 文件的每一行（没有这个文件就是这条线没走到这个函数）
fn read_lines(path: &Path) -> Vec<Value> {
    let Ok(text) = std::fs::read_to_string(path) else {
        return Vec::new();
    };
    text.lines()
        .filter(|l| !l.is_empty())
        .map(|l| golden::parse(l).unwrap_or_else(|e| panic!("{}：{e}", path.display())))
        .collect()
}

fn meta_text(rec: &Value) -> String {
    rec.get("meta").map(golden::to_text).unwrap_or_default()
}

/// 第 k 个参数调用之前、之后（没变时没有 after）
fn arg_in_after(rec: &Value, k: usize) -> (&Value, &Value) {
    let arg = |key: &str| rec.get(key).and_then(Value::as_arr).map(|a| &a[k]);
    let c_in = arg("in").expect("记录没有 in");
    (c_in, arg("after").unwrap_or(c_in))
}

fn out_of(rec: &Value) -> &Value {
    if let Some(t) = rec.get("threw") {
        panic!(
            "JS 这次抛错了（{}），测试没写抛错的比法",
            golden::to_text(t)
        );
    }
    rec.get("out").expect("记录里没有 out")
}

/// 下限（数或 null）写成 Value
fn floor_v(x: Option<f64>) -> Value {
    x.map_or(Value::Null, Value::Num)
}

/// 每个函数比了几次；scoreLayout 另记被拒的、问到的下限个数
#[derive(Default)]
struct Count {
    by_fn: [usize; 6],
    rejected: usize,
    asks: usize,
    null_floors: usize,
}

struct Bad {
    total: usize,
    msgs: Vec<String>,
}

impl Bad {
    fn check(&mut self, label: impl FnOnce() -> String, want: &Value, got: &Value) {
        let r = golden::diff(want, got, &Opts::default().max(5));
        if !r.same() {
            self.total += r.total;
            if self.msgs.len() < 6 {
                self.msgs.push(format!("{}：{}", label(), r.text()));
            }
        }
    }
    fn note(&mut self, msg: String) {
        self.total += 1;
        if self.msgs.len() < 6 {
            self.msgs.push(msg);
        }
    }
}

/// 读调用之前的 c（CtxInputs 要先读，RouteCtx 借它）
fn inputs_of(c: &Value, label: &str) -> CtxInputs {
    CtxInputs::from_v(c).unwrap_or_else(|e| panic!("{label}：{e}"))
}

/// opt 上有没有 rejectFloor（快照里写成 {"$fn":"rejectFloor"}）
fn has_reject(inputs: &CtxInputs) -> bool {
    matches!(inputs.opt.extra.get("rejectFloor"), Some(Value::Fn(_)))
}

fn run_line(line: &Line, count: &mut Count, bad: &mut Bad) {
    let graph = graph_of(&line.base);
    let cx = graph.cx();
    let file = |f: &str| {
        line.dir
            .join(format!("plan_layout_score.js_{f}"))
            .join(format!("{}.jsonl", line.case))
    };
    // 每遍 layout() 依次问 rejectFloor 的 (下限, 答案)
    let mut asks: HashMap<String, Vec<(f64, bool)>> = HashMap::new();
    for rec in read_lines(
        &line
            .dir
            .join("closures")
            .join(format!("{}.jsonl", line.case)),
    ) {
        let calls = rec.get("calls").and_then(Value::as_arr).expect("calls");
        let list = calls
            .iter()
            .filter_map(|c| {
                let [name, a, r] = c.as_arr()? else {
                    return None;
                };
                (name.as_str() == Some("rejectFloor")).then(|| {
                    let f = a.as_arr().and_then(|a| a[0].as_num()).expect("下限是数");
                    (f, r.as_bool().expect("答案是布尔"))
                })
            })
            .collect();
        let prev = asks.insert(meta_text(&rec), list);
        assert!(prev.is_none(), "{}：闭包记录有两行同一个 meta", line.case);
    }
    // 前面几问用掉了几个下限（按 meta）
    let mut used: HashMap<String, usize> = HashMap::new();
    let mut scratch = Scratch::new();
    for (fi, f) in FNS.iter().enumerate() {
        for rec in read_lines(&file(f)) {
            let meta = meta_text(&rec);
            let label = || format!("{} {f} {meta}", line.case);
            let (c_in, c_after) = arg_in_after(&rec, 0);
            let inputs = inputs_of(c_in, &label());
            let mut ctx = RouteCtx::from_v(&graph, &inputs, c_in)
                .unwrap_or_else(|e| panic!("{}：{e}", label()));
            let want = out_of(&rec);
            count.by_fn[fi] += 1;
            // 四个下限：JS 不是 null 的这一遍 layout() 就问了一次 rejectFloor（按 JS 的数，Rust 算错了也不影响后面对号）
            if fi != 2 && *f != "scoreLayout" {
                if matches!(want, Value::Null) {
                    count.null_floors += 1;
                } else {
                    *used.entry(meta.clone()).or_default() += 1;
                }
            }
            match *f {
                "preLegFloor" => {
                    let mut never = |_: f64| false;
                    let hooks = RouteHooks {
                        sooner: false,
                        reject_floor: if has_reject(&inputs) {
                            Some(&mut never)
                        } else {
                            None
                        },
                    };
                    let got = floor_v(pre_leg_floor(&ctx, &hooks));
                    bad.check(label, want, &got);
                }
                "preLegWantFloor" => {
                    let got = pre_leg_want_floor(&mut ctx, &mut scratch)
                        .unwrap_or_else(|e| panic!("{}：{e}", label()));
                    bad.check(|| format!("{} 返回值", label()), want, &floor_v(got));
                    bad.check(|| format!("{} 之后的 c", label()), c_after, &ctx.to_v());
                }
                "sorterPlanOf" => {
                    let got = sorter_plan_of(&ctx, &mut scratch)
                        .unwrap_or_else(|e| panic!("{}：{e}", label()));
                    bad.check(label, want, &got.to_v(&cx));
                }
                "preLegSorterFloor" => {
                    let plan = SorterPlan::from_v(arg_in_after(&rec, 1).0, &cx)
                        .unwrap_or_else(|e| panic!("{}：{e}", label()));
                    let got = floor_v(pre_leg_sorter_floor(&ctx, &plan));
                    bad.check(label, want, &got);
                }
                "preLegElevFloor" => {
                    let n_dead = arg_in_after(&rec, 1).0.as_num().expect("nDead 是数");
                    assert!(
                        n_dead >= 0.0 && n_dead.fract() == 0.0,
                        "{}：nDead {n_dead}",
                        label()
                    );
                    let got = floor_v(pre_leg_elev_floor(&ctx, n_dead as usize));
                    bad.check(label, want, &got);
                }
                "scoreLayout" => {
                    let all = asks.get(&meta).map(Vec::as_slice).unwrap_or(&[]);
                    let skip = used.get(&meta).copied().unwrap_or(0);
                    let expect = all.get(skip..).unwrap_or_else(|| {
                        panic!(
                            "{}：前面几问用了 {skip} 个下限，闭包记录只有 {} 个",
                            label(),
                            all.len()
                        )
                    });
                    let mut k = 0;
                    let mut wrong: Vec<String> = Vec::new();
                    let mut replay = |x: f64| match expect.get(k) {
                        Some(&(w, ans)) => {
                            if w.to_bits() != x.to_bits() {
                                wrong.push(format!("第 {k} 问的下限 {x}，JS 是 {w}"));
                            }
                            k += 1;
                            ans
                        }
                        None => {
                            wrong.push(format!("多问了一次（{x}）"));
                            k += 1;
                            false
                        }
                    };
                    let mut hooks = RouteHooks {
                        sooner: false,
                        reject_floor: if has_reject(&inputs) {
                            Some(&mut replay)
                        } else {
                            None
                        },
                    };
                    let got = score_layout(&mut ctx, &mut hooks, &mut scratch)
                        .unwrap_or_else(|e| panic!("{}：{e}", label()));
                    if k != expect.len() {
                        wrong.push(format!("问了 {k} 次，JS 问了 {} 次", expect.len()));
                    }
                    for w in wrong {
                        bad.note(format!("{}：{w}", label()));
                    }
                    count.asks += k;
                    if matches!(got, model::RouteOutcome::Rejected { .. }) {
                        count.rejected += 1;
                    }
                    bad.check(|| format!("{} 返回值", label()), want, &got.to_v(&cx));
                    bad.check(|| format!("{} 之后的 c", label()), c_after, &ctx.to_v());
                }
                _ => unreachable!(),
            }
        }
    }
}

/// 每条线一个活，几个线程分着做（调试版；一共约 160 MB 的快照）
#[test]
fn score_same_as_js() {
    let lines = lines_of();
    let next = AtomicUsize::new(0);
    let results: Mutex<Vec<(String, &'static str, Count, Bad)>> = Mutex::new(Vec::new());
    let threads = std::thread::available_parallelism().map_or(4, |n| n.get().min(8));
    std::thread::scope(|s| {
        for _ in 0..threads {
            s.spawn(|| loop {
                let i = next.fetch_add(1, Ordering::Relaxed);
                let Some(line) = lines.get(i) else { break };
                let mut count = Count::default();
                let mut bad = Bad {
                    total: 0,
                    msgs: Vec::new(),
                };
                run_line(line, &mut count, &mut bad);
                results
                    .lock()
                    .expect("锁")
                    .push((line.case.clone(), line.script, count, bad));
            });
        }
    });
    let mut results = results.into_inner().expect("锁");
    results.sort_by(|a, b| (a.1, &a.0).cmp(&(b.1, &b.0)));
    let mut sum = Count::default();
    let mut total = 0;
    let mut msgs = Vec::new();
    for (case, script, c, b) in &results {
        println!(
            "{case:<16} {}  {:?}  拒 {}",
            if *script == STEPS { "steps" } else { "score" },
            c.by_fn,
            c.rejected
        );
        for k in 0..6 {
            sum.by_fn[k] += c.by_fn[k];
        }
        sum.rejected += c.rejected;
        sum.asks += c.asks;
        sum.null_floors += c.null_floors;
        total += b.total;
        msgs.extend(b.msgs.iter().cloned());
    }
    for (k, f) in FNS.iter().enumerate() {
        println!("{f:<18} {} 次", sum.by_fn[k]);
    }
    println!(
        "scoreLayout 里问了 {} 次 rejectFloor，{} 次被拒；下限是 null 的 {} 次；{total} 处不一样",
        sum.asks, sum.rejected, sum.null_floors
    );
    // 两份标准答案都要比到：每个函数都有几百次，scoreLayout 里有被拒的、下限有 null 的
    for (k, f) in FNS.iter().enumerate() {
        assert!(
            sum.by_fn[k] >= 200,
            "{f} 只比了 {} 次：重跑 node {STEPS} 和 node {SCORE}",
            sum.by_fn[k]
        );
    }
    assert!(
        sum.rejected > 0 && sum.null_floors > 0,
        "没比到被拒的或下限是 null 的：重跑 node {SCORE}"
    );
    assert!(msgs.is_empty(), "{total} 处不一样：\n{}", msgs.join("\n"));
}
