//! elevation.rs（src/plan/layout/elevation.js）对拍 JS。标准答案两份（没有就报该跑哪个脚本）：
//! - tools/rust/capture-steps.mjs 抓的 out/rust-golden/calls/steps/：liftLegs（每条线前 10 个排法 earlySorters 关和开各一遍，
//!   另加辅路、blocks 为 null 的）、rampLegs（gm30tN）、estimateLegs（gm30tQ）调用前后的 c；elevAsk 的问答（plan_route.js_elevAsk）
//!   和问的那一刻的 c（preLegElevFloor 的参数）；
//! - tools/rust/capture-elevation.mjs 抓的 out/rust-golden/calls/elevation/：每条线上打开 noLift、quick 的 rampLegs、estimateLegs；
//!   liftLegs 里 elevAsk 答 true（拒）的、capture-steps 那 10 个排法之后才出现新情况的、调用之前改过一段高架的（退回原地升降、两段一模一样、
//!   没有水平部分：样本里没有的几种）；sprayGuards 的直接调用；cellsFor（makeCellsFor）的随机题。
//!
//! 每一次：从 JS 调用之前的 c 建 RouteCtx、跑 Rust 那一步，写回去和 JS 调用之后的 c 逐位比。高架段的 level 另比：JS 里还没分到层的段
//! 没有这个键（liftLegs 被拒时停在中途），Rust 那边要是 UNSET。liftLegs 的 elevAsk 照记下的答：问没问、判死几段、问的那一刻的 c 都要和 JS 一样。
//! sprayGuards、cellsFor：参数读成 model 的段、高架段，返回值逐位比。
use golden::{Opts, Value};
use model::conv::{Cx, FromV};
use model::layout::LabGap;
use model::layout::{Leg, Segment};
use model::Graph;
use plan::ctx::{CtxInputs, RouteCtx, Stage};
use plan::elevation::{
    estimate_legs, lift_legs, ramp_legs, spray_guards, CellsFor, Guards, LegCells, Scratch,
};
use std::collections::HashMap;
use std::path::{Path, PathBuf};

const STEPS_SCRIPT: &str = "tools/rust/capture-steps.mjs";
const ELEV_SCRIPT: &str = "tools/rust/capture-elevation.mjs";
const LIFT: &str = "plan_layout_elevation.js_liftLegs";
const RAMP: &str = "plan_layout_elevation.js_rampLegs";
const ESTIMATE: &str = "plan_layout_elevation.js_estimateLegs";
const ELEV_ASK: &str = "plan_route.js_elevAsk";
const ELEV_FLOOR: &str = "plan_layout_score.js_preLegElevFloor";

/// 两份标准答案：(目录, 脚本)
fn sources() -> [(PathBuf, &'static str); 2] {
    [
        (golden::require("calls/steps", STEPS_SCRIPT), STEPS_SCRIPT),
        (golden::require("calls/elevation", ELEV_SCRIPT), ELEV_SCRIPT),
    ]
}

/// cases.json 里的线名（每份各自的；两份都要有 route() 标准答案的每条线）
fn case_names(dir: &Path, script: &str) -> Vec<String> {
    let f = dir.join("cases.json");
    assert!(
        f.is_file(),
        "找不到 {}：先在仓库根跑 node {script}",
        f.display()
    );
    let v = golden::load(&f);
    let names: Vec<String> = v
        .get("cases")
        .and_then(Value::as_obj)
        .expect("cases.json 没有 cases")
        .keys()
        .cloned()
        .collect();
    for c in golden::route::cases() {
        assert!(
            names.contains(&c.name),
            "{} 里没有 route() 标准答案的线 {}：重跑 node {script}（不带 --cases）",
            f.display(),
            c.name
        );
    }
    names
}

fn graph_of(case: &str) -> Graph {
    let p = golden::route::dir().join(case).join("graph.json");
    Graph::from_v(&golden::load(&p), &Cx::default())
        .unwrap_or_else(|e| panic!("{}：{e}", p.display()))
}

/// 一个 jsonl 文件的每一行（没有这个文件就是这条线没走到这个函数）
fn lines(path: &Path) -> Vec<Value> {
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

/// capture-lib 一行里第 0 个参数调用之前、之后的样子（没变时没有 after）
fn c_in_after(rec: &Value) -> (&Value, &Value) {
    let arg0 = |k: &str| rec.get(k).and_then(Value::as_arr).map(|a| &a[0]);
    let c_in = arg0("in").expect("记录没有 in");
    (c_in, arg0("after").unwrap_or(c_in))
}

/// 差异记在这里：前几处的说明和总数
#[derive(Default)]
struct Bad {
    list: Vec<String>,
    total: usize,
}

impl Bad {
    fn push(&mut self, n: usize, msg: impl FnOnce() -> String) {
        self.total += n;
        if self.list.len() < 10 {
            self.list.push(msg());
        }
    }
    fn diff(&mut self, label: &str, expected: &Value, actual: &Value, opts: &Opts) {
        let r = golden::diff(expected, actual, opts);
        if !r.same() {
            self.push(r.total, || format!("{label}：{}", r.text()));
        }
    }
    /// c 和 JS 的比：level 另比（JS 里还没分到层的段没有这个键，Rust 是 UNSET）
    fn ctx(&mut self, label: &str, expected: &Value, ctx: &RouteCtx) {
        self.diff(
            label,
            expected,
            &ctx.to_v(),
            &Opts::default().ignore("$.legs[*].level"),
        );
        let legs = expected
            .get("legs")
            .and_then(Value::as_arr)
            .expect("c.legs");
        for (i, l) in legs.iter().enumerate() {
            let got = ctx.legs.get(i).map(|l| l.level);
            let same = match (l.get("level"), got) {
                (None, Some(x)) => x.is_nan(),
                (Some(Value::Num(w)), Some(x)) => w.to_bits() == x.to_bits(),
                _ => false,
            };
            if !same {
                self.push(1, || {
                    format!(
                        "{label}：legs[{i}].level 应为 {}，实际 {got:?}",
                        l.get("level").map_or("（没有）".into(), golden::to_text)
                    )
                });
            }
        }
    }
}

#[derive(Clone, Copy, PartialEq)]
enum Step {
    Lift,
    Ramp,
    Estimate,
}

impl Step {
    fn dir(self) -> &'static str {
        match self {
            Step::Lift => LIFT,
            Step::Ramp => RAMP,
            Step::Estimate => ESTIMATE,
        }
    }
}

/// 同一个 meta 的 elevAsk 问答：判死几段、答了什么、问的那一刻的 c（有 preLegElevFloor 的记录时）
struct Ask<'r> {
    n_dead: f64,
    answer: bool,
    seen: Option<&'r Value>,
}

/// 一条线、一份标准答案上的一步：返回比了几次（elevAsk 问了几次）
fn step_case(step: Step, dir: &Path, case: &str, bad: &mut Bad) -> (usize, usize) {
    let recs = lines(&dir.join(step.dir()).join(format!("{case}.jsonl")));
    if recs.is_empty() {
        return (0, 0);
    }
    let graph = graph_of(case);
    let asks = lines(&dir.join(ELEV_ASK).join(format!("{case}.jsonl")));
    let floors = lines(&dir.join(ELEV_FLOOR).join(format!("{case}.jsonl")));
    let ask_of: HashMap<String, &Value> = asks.iter().map(|r| (meta_text(r), r)).collect();
    let floor_of: HashMap<String, &Value> = floors.iter().map(|r| (meta_text(r), r)).collect();
    if step == Step::Lift {
        assert_eq!(
            ask_of.len(),
            asks.len(),
            "{case}：elevAsk 同一个 meta 记了两次"
        );
    }
    let mut sc = Scratch::default();
    let mut n_ask = 0;
    for rec in &recs {
        let label = format!("{case} {} {}", step.dir(), meta_text(rec));
        assert_eq!(
            rec.get("out"),
            Some(&Value::Undef),
            "{label}：JS 没返回值（抛错了？）"
        );
        let (c_in, c_after) = c_in_after(rec);
        let inputs = CtxInputs::from_v(c_in).unwrap_or_else(|e| panic!("{label}：{e}"));
        let mut ctx =
            RouteCtx::from_v(&graph, &inputs, c_in).unwrap_or_else(|e| panic!("{label}：{e}"));
        assert_eq!(
            ctx.stage,
            Stage::Ported,
            "{label}：调用之前的 c 应该刚排完出入口"
        );
        match step {
            Step::Ramp => {
                ramp_legs(&mut ctx, &mut sc, None);
            }
            Step::Estimate => estimate_legs(&mut ctx),
            Step::Lift => {
                let m = meta_text(rec);
                let ask = ask_of.get(&m).map(|r| {
                    let a = r.get("in").and_then(Value::as_arr).expect("elevAsk 的参数");
                    Ask {
                        n_dead: a[1].as_num().expect("elevAsk 的 nDead"),
                        answer: r
                            .get("out")
                            .and_then(Value::as_bool)
                            .expect("elevAsk 答的真假"),
                        seen: floor_of
                            .get(&m)
                            .and_then(|f| f.get("in"))
                            .and_then(Value::as_arr)
                            .map(|a| &a[0]),
                    }
                });
                let floor = c_after.get("elevRejected").and_then(Value::as_num);
                let mut calls = 0;
                let mut hook_bad = Bad::default();
                let mut hook = |c: &RouteCtx, nd: usize| -> Option<f64> {
                    calls += 1;
                    let Some(a) = &ask else {
                        hook_bad.push(1, || format!("{label}：JS 没问 elevAsk，Rust 问了"));
                        return None;
                    };
                    if nd as f64 != a.n_dead {
                        hook_bad.push(1, || {
                            format!("{label}：elevAsk 判死的段数 JS {}、Rust {nd}", a.n_dead)
                        });
                    }
                    if let Some(seen) = a.seen {
                        hook_bad.ctx(&format!("{label} elevAsk 那一刻的 c"), seen, c);
                    }
                    if a.answer {
                        Some(floor.expect("elevAsk 答 true 时 c.elevRejected 有值"))
                    } else {
                        None
                    }
                };
                lift_legs(&mut ctx, &mut sc, Some(&mut hook))
                    .unwrap_or_else(|e| panic!("{label}：{e}"));
                let want = usize::from(ask.is_some());
                if calls != want {
                    bad.push(1, || {
                        format!("{label}：elevAsk JS 问了 {want} 次、Rust {calls} 次")
                    });
                }
                n_ask += calls;
                bad.total += hook_bad.total;
                for m in hook_bad.list {
                    bad.push(0, || m);
                }
            }
        }
        bad.ctx(&format!("{label} 之后"), c_after, &ctx);
    }
    (recs.len(), n_ask)
}

/// 一步在两份标准答案、每条线上（一条线一个线程）
fn step_same_as_js(step: Step) {
    let mut bad = Bad::default();
    let mut sum = (0, 0);
    for (dir, script) in sources() {
        let names = case_names(&dir, script);
        let results: Vec<_> = std::thread::scope(|s| {
            let hs: Vec<_> = names
                .iter()
                .map(|case| {
                    let dir = &dir;
                    s.spawn(move || {
                        let mut b = Bad::default();
                        let n = step_case(step, dir, case, &mut b);
                        (case, n, b)
                    })
                })
                .collect();
            hs.into_iter()
                .map(|h| h.join().expect("线程没 panic"))
                .collect()
        });
        for (case, (n, asks), b) in results {
            if n > 0 {
                println!("{script:<34} {case:<9} {n} 次，elevAsk 问了 {asks} 次");
            }
            sum.0 += n;
            sum.1 += asks;
            bad.total += b.total;
            for m in b.list {
                bad.push(0, || m);
            }
        }
    }
    println!(
        "合计 {} 次（elevAsk {} 次），{} 处不一样",
        sum.0, sum.1, bad.total
    );
    assert!(sum.0 > 0, "没比到东西");
    assert!(
        bad.total == 0,
        "{} 处不一样：\n{}",
        bad.total,
        bad.list.join("\n")
    );
}

#[test]
fn lift_legs_same_as_js() {
    step_same_as_js(Step::Lift);
}

#[test]
fn ramp_legs_same_as_js() {
    step_same_as_js(Step::Ramp);
}

#[test]
fn estimate_legs_same_as_js() {
    step_same_as_js(Step::Estimate);
}

/// Guards 写成 JS 的 { guard2, guard1, guardZ }
fn guards_v(g: &Guards) -> Value {
    let cells = |xs: &mut dyn Iterator<Item = Vec<f64>>| {
        Value::Arr(
            xs.map(|c| Value::Arr(c.into_iter().map(Value::Num).collect()))
                .collect(),
        )
    };
    Value::Rec(
        [
            ("guard2", cells(&mut g.guard2.iter().map(|c| c.to_vec()))),
            ("guard1", cells(&mut g.guard1.iter().map(|c| c.to_vec()))),
            ("guardZ", cells(&mut g.guard_z.iter().map(|c| c.to_vec()))),
        ]
        .into_iter()
        .map(|(k, v)| (k.to_string(), v))
        .collect(),
    )
}

#[test]
fn spray_guards_same_as_js() {
    let dir = golden::require("calls/elevation", ELEV_SCRIPT);
    let mut bad = Bad::default();
    let (mut n, mut nonempty) = (0, 0);
    for case in case_names(&dir, ELEV_SCRIPT) {
        let graph = graph_of(&case);
        let cx = graph.cx();
        let path = dir.join("sprayGuards").join(format!("{case}.jsonl"));
        let recs = lines(&path);
        assert!(
            !recs.is_empty(),
            "{}：没有记录（重跑 node {ELEV_SCRIPT}）",
            path.display()
        );
        for rec in &recs {
            let label = format!("{case} sprayGuards {}", meta_text(rec));
            let a = rec.get("in").and_then(Value::as_arr).expect("参数");
            let segs =
                Vec::<Segment>::from_v(&a[0], &cx).unwrap_or_else(|e| panic!("{label}：{e}"));
            let legs = match &a[1] {
                Value::Null => None,
                v => Some(Vec::<Leg>::from_v(v, &cx).unwrap_or_else(|e| panic!("{label}：{e}"))),
            };
            let placing = a[2].as_bool().expect("placing");
            let g = spray_guards(&segs, legs.as_deref(), placing);
            if !(g.guard2.is_empty() && g.guard1.is_empty() && g.guard_z.is_empty()) {
                nonempty += 1;
            }
            bad.diff(
                &label,
                rec.get("out").expect("返回值"),
                &guards_v(&g),
                &Opts::default(),
            );
            n += 1;
        }
    }
    println!(
        "sprayGuards {n} 次（{nonempty} 次有保护区），{} 处不一样",
        bad.total
    );
    assert!(n > 0 && nonempty > 0, "没比到东西");
    assert!(
        bad.total == 0,
        "{} 处不一样：\n{}",
        bad.total,
        bad.list.join("\n")
    );
}

/// cellsFor 的结果写成 JS 的 { cells, shadow, rise, drop, pre, post, varies }（pre、post 是 0 或 1 格的数组）
fn leg_cells_v(r: &LegCells) -> Value {
    let cell = |c: &[f64]| Value::Arr(c.iter().map(|&x| Value::Num(x)).collect());
    let cells = |cs: &[[f64; 3]]| Value::Arr(cs.iter().map(|c| cell(c)).collect());
    let end = |e: Option<[f64; 2]>| e.map_or(Value::Null, |e| cell(&e));
    let one = |c: Option<[f64; 3]>| Value::Arr(c.iter().map(|c| cell(c)).collect());
    Value::Rec(
        [
            ("cells", cells(&r.cells)),
            ("shadow", cells(&r.shadow)),
            ("rise", end(r.rise)),
            ("drop", end(r.drop)),
            ("pre", one(r.pre)),
            ("post", one(r.post)),
            ("varies", Value::Bool(r.varies)),
        ]
        .into_iter()
        .map(|(k, v)| (k.to_string(), v))
        .collect(),
    )
}

/// cellsFor 的随机题：每条线第 0 个排法排完的段上随机造的高架段（route() 里走不到的几何也在里面），每段第 1、3 层各比一次
#[test]
fn cells_for_same_as_js() {
    let dir = golden::require("calls/elevation", ELEV_SCRIPT);
    let mut bad = Bad::default();
    let (mut n, mut varies) = (0, 0);
    for case in case_names(&dir, ELEV_SCRIPT) {
        let graph = graph_of(&case);
        let cx = graph.cx();
        let path = dir.join("cellsFor").join(format!("{case}.jsonl"));
        let recs = lines(&path);
        assert!(
            recs.len() > 1,
            "{}：没有随机题（重跑 node {ELEV_SCRIPT}）",
            path.display()
        );
        let head = &recs[0];
        let segs = Vec::<Segment>::from_v(head.get("segments").expect("segments"), &cx)
            .unwrap_or_else(|e| panic!("{case} cellsFor 的段：{e}"));
        let gaps = Vec::<LabGap>::from_v(head.get("labGaps").expect("labGaps"), &cx)
            .unwrap_or_else(|e| panic!("{case} cellsFor 的研究站夹带：{e}"));
        for rec in &recs[1..] {
            let set = rec.get("set").map(golden::to_text).unwrap_or_default();
            let label = format!("{case} cellsFor 第 {set} 组");
            let legs = Vec::<Leg>::from_v(rec.get("legs").expect("legs"), &cx)
                .unwrap_or_else(|e| panic!("{label}：{e}"));
            let side = rec.get("side").and_then(Value::as_bool).expect("side");
            let cf = CellsFor::new(&segs, &gaps, &legs, side);
            for call in rec.get("out").and_then(Value::as_arr).expect("out") {
                let [i, lv, want] = call.as_arr().expect("[段, 层, 结果]") else {
                    panic!("{label}：一次调用的格式不对");
                };
                let i = i.as_num().expect("段下标") as usize;
                let lv = lv.as_num().expect("层");
                assert!(
                    want.get("threw").is_none(),
                    "{label}：JS 抛错了，测试没写抛错的比法"
                );
                let got = cf.cells_for(&legs[i], lv);
                if got.varies {
                    varies += 1;
                }
                bad.diff(
                    &format!("{label} 第 {i} 段 第 {lv} 层"),
                    want,
                    &leg_cells_v(&got),
                    &Opts::default(),
                );
                n += 1;
            }
        }
    }
    println!(
        "cellsFor {n} 次（{varies} 次退回原地升降），{} 处不一样",
        bad.total
    );
    assert!(n > 0 && varies > 0, "没比到东西");
    assert!(
        bad.total == 0,
        "{} 处不一样：\n{}",
        bad.total,
        bad.list.join("\n")
    );
}
