//! route.rs（src/plan/route.js）对拍 JS：tools/rust/dump-route.mjs 导的 out/rust-golden/route/（没有就报该跑哪个脚本）。
//! 19 条线（7 条 perf 样本线 + 12 条换了选项、产物的补充线，含高纬度、极地的研究站夹带和分拣器从两边伸到带子的）：
//! - (a) 整份结果：route/NNN.json 的每个排法跑 Rust 的 route()，和 JS 的整份布局逐位比。每个排法跑四遍：不给 rejectFloor；
//!   给一个永远答「不拒」的 rejectFloor，earlySorters 取 false、true、'auto' 各一遍。后三遍另比依次被问到的下限
//!   （JS 记在 floors、floorsEarly 里；'auto' 照 route.rs 的 AUTO_EARLY 那一臂）。
//! - (b) bench 那组数：7 条样本线的全部排法（各 600 个，不给 rejectFloor），BenchTuple 和 bench.json 逐位比。
//!   每条线一个 RouteScratch 从头用到尾（缓冲反复用不改结果）。这一项走 route_lite（搜索用的，不拼布局）再拼成 JS 那份，
//!   另核 route_lite 结果上只看不拼的几样（代价、可行、惩罚的种类和数、hot）和拼出来的布局一样。
//! - (c) 提前拒绝：(a) 那些排法，earlySorters false、true 各一遍，rejectFloor 在第 k 问答「拒」（k 走遍记下的每一问）：
//!   要交回 Rejected、cost 逐位等于记下的第 k 个下限，rejectFloor 正好被问了 k + 1 次。
//!
//! 另有 stackCapOf、productCapOf、sorterStackOf 对几组选项（JS 算的数抄在测试里）。
//! 一条线一个线程，这台 Mac 上调试版约 10 秒、release 约 4 秒（`cargo test --release -p plan --test route -- --nocapture` 看各线的数）。
//! 12/10 的结果：(a) 整份结果 1504 次、问到的下限 1128 串，(b) 4200 个排法，(c) 拒了 4109 次，都 0 处不一样。
use golden::{Opts, Value};
use model::bench::BenchTuple;
use model::conv::{Cx, FromV, ToV};
use model::dump::CaseData;
use model::layout::RouteOutcome;
use model::options::{EarlySorters, RouteHooks, RouteOptions};
use model::{Graph, SearchState};
use plan::route::{
    product_cap_of, resolve_options, route, route_lite, sorter_stack_of, stack_cap_of,
    RouteScratch, Routed, AUTO_EARLY,
};
use std::path::PathBuf;

/// route/NNN.json：排法、JS 的整份结果（原样的 Value，比的时候报路径）、永远不拒时依次问到的下限
struct Doc {
    name: String,
    state: SearchState,
    layout: Value,
    floors: Vec<f64>,
    floors_early: Vec<f64>,
}

fn nums(v: &Value, what: &str) -> Vec<f64> {
    v.as_arr()
        .unwrap_or_else(|| panic!("{what} 要是数组"))
        .iter()
        .map(|x| x.as_num().unwrap_or_else(|| panic!("{what} 里要是数")))
        .collect()
}

fn docs_of(case: &golden::route::Case) -> Vec<Doc> {
    case.route_files()
        .iter()
        .map(|f: &PathBuf| {
            let v = golden::load(f);
            let name = format!(
                "{}/route/{}",
                case.name,
                f.file_name().unwrap().to_string_lossy()
            );
            let get = |k: &str| {
                v.get(k)
                    .unwrap_or_else(|| panic!("{name} 没有 {k}"))
                    .clone()
            };
            Doc {
                state: SearchState::from_v(&get("state"), &Cx::default())
                    .unwrap_or_else(|e| panic!("{name} 的 state：{e}")),
                layout: get("layout"),
                floors: nums(&get("floors"), &name),
                floors_early: nums(&get("floorsEarly"), &name),
                name,
            }
        })
        .collect()
}

fn with_early(o: &RouteOptions, e: EarlySorters) -> RouteOptions {
    let mut o = o.clone();
    o.early_sorters = Some(e);
    o
}

/// 两串数逐位一样
fn same_bits(a: &[f64], b: &[f64]) -> bool {
    a.len() == b.len() && a.iter().zip(b).all(|(x, y)| x.to_bits() == y.to_bits())
}

/// 跑一遍 route()：reject 是 rejectFloor（None 是不给）
fn run(
    graph: &Graph,
    state: &SearchState,
    options: &RouteOptions,
    reject: Option<&mut dyn FnMut(f64) -> bool>,
    sc: &mut RouteScratch,
) -> RouteOutcome {
    let mut hooks = RouteHooks {
        reject_floor: reject,
        sooner: false,
    };
    route(graph, state, options, &mut hooks, sc).unwrap_or_else(|e| panic!("route() 抛错：{e}"))
}

/// 一处不一样：前几条写下来，总数照数
#[derive(Default)]
struct Bad {
    total: usize,
    list: Vec<String>,
}

impl Bad {
    fn push(&mut self, msg: impl FnOnce() -> String) {
        self.total += 1;
        if self.list.len() < 8 {
            self.list.push(msg());
        }
    }
    fn merge(&mut self, o: Bad) {
        self.total += o.total;
        for m in o.list {
            if self.list.len() < 8 {
                self.list.push(m);
            }
        }
    }
    fn check(self, what: &str) {
        assert!(
            self.total == 0,
            "{what}：{} 处不一样\n{}",
            self.total,
            self.list.join("\n")
        );
    }
}

/// 每条线一个线程跑 f，把各线的结果按清单的先后收回来
fn per_case<T: Send>(
    cases: &[golden::route::Case],
    f: impl Fn(&golden::route::Case) -> T + Sync,
) -> Vec<T> {
    std::thread::scope(|s| {
        let hs: Vec<_> = cases.iter().map(|c| s.spawn(|| f(c))).collect();
        hs.into_iter()
            .map(|h| h.join().expect("线程没 panic"))
            .collect()
    })
}

#[test]
fn full_results_same_as_js() {
    let cases = golden::route::cases();
    assert!(
        cases.len() >= 19,
        "清单里该有 19 条线（重跑 node {}）",
        golden::route::SCRIPT
    );
    let results = per_case(&cases, |case| {
        let data = CaseData::load(case);
        let graph = &data.graph;
        let gcx = graph.cx();
        let mut sc = RouteScratch::default();
        let mut bad = Bad::default();
        let (mut layouts, mut floor_lists, mut seconds) = (0, 0, 0);
        let arms = [
            ("false", EarlySorters::Fixed(false)),
            ("true", EarlySorters::Fixed(true)),
            ("auto", EarlySorters::Auto),
        ];
        for d in docs_of(case) {
            // 不给 rejectFloor（同 JS 导出这份结果时）
            let calls0 = sc.calls;
            let out = run(graph, &d.state, &data.options, None, &mut sc);
            assert_eq!(sc.calls, calls0 + 1, "{}：calls 每次 route() 加 1", d.name);
            let r = golden::diff(&d.layout, &out.to_v(&gcx), &Opts::default().max(6));
            if !r.same() {
                bad.push(|| format!("{}（不给 rejectFloor）：{}", d.name, r.text()));
            }
            layouts += 1;
            // 第二遍挖了配电站空位的（有 powerHoles 的结果）记个数，确认碰到了
            if d.layout
                .get("powerHoles")
                .and_then(Value::as_arr)
                .is_some_and(|a| !a.is_empty())
            {
                seconds += 1;
            }
            for (arm, e) in arms {
                let o = with_early(&data.options, e);
                let mut asked: Vec<f64> = Vec::new();
                let mut never = |f: f64| {
                    asked.push(f);
                    false
                };
                let out = run(graph, &d.state, &o, Some(&mut never), &mut sc);
                let r = golden::diff(&d.layout, &out.to_v(&gcx), &Opts::default().max(6));
                if !r.same() {
                    bad.push(|| {
                        format!("{}（永远不拒，earlySorters {arm}）：{}", d.name, r.text())
                    });
                }
                layouts += 1;
                let early = match e {
                    EarlySorters::Fixed(b) => b,
                    EarlySorters::Auto => AUTO_EARLY,
                };
                let want = if early { &d.floors_early } else { &d.floors };
                if !same_bits(want, &asked) {
                    bad.push(|| {
                        format!(
                            "{}（earlySorters {arm}）：问到的下限 JS {want:?}，Rust {asked:?}",
                            d.name
                        )
                    });
                }
                floor_lists += 1;
            }
        }
        (case.name.clone(), layouts, floor_lists, seconds, bad)
    });
    let mut bad = Bad::default();
    let (mut n_layouts, mut n_floors) = (0, 0);
    for (name, layouts, floors, seconds, b) in results {
        println!(
            "{name:<9} 整份结果 {layouts:>3} 次、问到的下限 {floors:>3} 串，{} 处不一样{}",
            b.total,
            if seconds > 0 {
                format!("（{seconds} 个排法的结果是挖了配电站空位的第二遍）")
            } else {
                String::new()
            }
        );
        n_layouts += layouts;
        n_floors += floors;
        bad.merge(b);
    }
    println!(
        "(a) 合计：整份结果比了 {n_layouts} 次、问到的下限比了 {n_floors} 串，{} 处不一样",
        bad.total
    );
    bad.check("(a) route() 的整份结果");
}

#[test]
fn bench_tuples_same_as_js() {
    let cases: Vec<_> = golden::route::cases()
        .into_iter()
        .filter(|c| !c.extra)
        .collect();
    assert_eq!(
        cases.len(),
        7,
        "该有 7 条 perf 样本线（重跑 node {}）",
        golden::route::SCRIPT
    );
    let results = per_case(&cases, |case| {
        let data = CaseData::load(case);
        let cx = Cx::default();
        let mut sc = RouteScratch::default();
        let mut bad = Bad::default();
        let opt = resolve_options(&data.options);
        assert_eq!(data.states.len(), data.bench.tuples.len());
        for (i, (s, want)) in data.states.iter().zip(&data.bench.tuples).enumerate() {
            let mut hooks = RouteHooks::default();
            let lite = route_lite(&data.graph, s, &data.options, &opt, &mut hooks, &mut sc)
                .unwrap_or_else(|e| panic!("route() 抛错：{e}"));
            let Routed::Done(sl) = &lite else {
                bad.push(|| format!("{} 第 {i} 个：没给 rejectFloor 却被拒了", case.name));
                continue;
            };
            // 只看不拼的几样，和拼出来的比
            let seen = (
                sl.cost.to_bits(),
                sl.feasible,
                sl.penalties()
                    .map(|(k, a)| (k, a.to_bits()))
                    .collect::<Vec<_>>(),
                sl.hot().iter().map(|b| b.to_string()).collect::<Vec<_>>(),
            );
            let RouteOutcome::Done(l) = lite.into_outcome(s) else {
                unreachable!()
            };
            let full = (
                l.cost.to_bits(),
                l.feasible,
                l.penalties
                    .iter()
                    .map(|p| (p.kind, p.amount.to_bits()))
                    .collect::<Vec<_>>(),
                l.hot.clone(),
            );
            if seen != full {
                bad.push(|| {
                    format!(
                        "{} 第 {i} 个：route_lite 只看的几样和拼出来的不一样",
                        case.name
                    )
                });
            }
            let r = golden::diff(
                &want.to_v(&cx),
                &BenchTuple::of(&l).to_v(&cx),
                &Opts::default().max(4),
            );
            if !r.same() {
                bad.push(|| format!("{} 第 {i} 个：{}", case.name, r.text()));
            }
        }
        (case.name.clone(), data.states.len(), bad)
    });
    let mut bad = Bad::default();
    let mut n = 0;
    for (name, k, b) in results {
        println!("{name:<9} {k} 个排法，bench 那组数 {} 处不一样", b.total);
        n += k;
        bad.merge(b);
    }
    println!("(b) 合计 {n} 个排法，{} 处不一样", bad.total);
    bad.check("(b) bench 那组数");
}

#[test]
fn early_rejection_same_as_js() {
    let cases = golden::route::cases();
    let results = per_case(&cases, |case| {
        let data = CaseData::load(case);
        let mut sc = RouteScratch::default();
        let mut bad = Bad::default();
        let mut n = 0;
        for d in docs_of(case) {
            for (early, floors) in [(false, &d.floors), (true, &d.floors_early)] {
                let o = with_early(&data.options, EarlySorters::Fixed(early));
                for (k, &want) in floors.iter().enumerate() {
                    let mut asks = 0;
                    let mut at_k = |_: f64| {
                        asks += 1;
                        asks == k + 1
                    };
                    let out = run(&data.graph, &d.state, &o, Some(&mut at_k), &mut sc);
                    n += 1;
                    match out {
                        RouteOutcome::Rejected { cost } if cost.to_bits() == want.to_bits() => {}
                        RouteOutcome::Rejected { cost } => bad.push(|| {
                            format!("{}（earlySorters {early}）第 {k} 问拒：交回的下限 JS {want}，Rust {cost}", d.name)
                        }),
                        RouteOutcome::Done(_) => bad.push(|| {
                            format!("{}（earlySorters {early}）第 {k} 问拒：Rust 没被拒", d.name)
                        }),
                    }
                    if asks != k + 1 {
                        bad.push(|| {
                            format!("{}（earlySorters {early}）第 {k} 问拒：rejectFloor 被问了 {asks} 次", d.name)
                        });
                    }
                }
            }
        }
        (case.name.clone(), n, bad)
    });
    let mut bad = Bad::default();
    let mut total = 0;
    for (name, n, b) in results {
        println!("{name:<9} 拒了 {n:>3} 次，{} 处不一样", b.total);
        total += n;
        bad.merge(b);
    }
    println!("(c) 合计拒了 {total} 次，{} 处不一样", bad.total);
    bad.check("(c) 提前拒绝");
}

#[test]
fn option_helpers_same_as_js() {
    // (选项, stackCapOf, productCapOf, sorterStackOf)：JS 算的（src/plan/route.js）
    let table: [(&str, f64, f64, f64); 15] = [
        ("{}", 1800.0, 7200.0, 1.0),
        (r#"{"belt":1}"#, 360.0, 1440.0, 1.0),
        (r#"{"belt":2,"stack":4}"#, 2880.0, 2880.0, 1.0),
        (r#"{"pilers":false}"#, 0.0, 1800.0, 1.0),
        (r#"{"pilers":false,"belt":2,"stack":2}"#, 0.0, 1440.0, 1.0),
        (r#"{"pileModel":3}"#, 1800.0, 4119.152127745434, 1.0),
        (
            r#"{"pileModel":2.7,"belt":1}"#,
            360.0,
            690.2857142857142,
            1.0,
        ),
        (r#"{"pileModel":null}"#, 1800.0, 7200.0, 1.0),
        (r#"{"sorterStack":4}"#, 1800.0, 7200.0, 4.0),
        (r#"{"sorterStack":2.9}"#, 1800.0, 5220.0, 2.0),
        (r#"{"sorterStack":0}"#, 1800.0, 7200.0, 1.0),
        (r#"{"sorterStack":-3}"#, 1800.0, 7200.0, 1.0),
        (
            r#"{"sorterStack":4,"stack":4,"belt":3}"#,
            7200.0,
            7200.0,
            4.0,
        ),
        (r#"{"belt":4}"#, f64::NAN, f64::NAN, 1.0),
        (
            r#"{"stack":4,"pilers":true,"pileModel":1}"#,
            7200.0,
            7200.0,
            1.0,
        ),
    ];
    let same = |a: f64, b: f64| a.to_bits() == b.to_bits() || (a.is_nan() && b.is_nan());
    for (json, stack, product, ss) in table {
        let ro = RouteOptions::from_v(&golden::parse(json).expect("选项"), &Cx::default())
            .unwrap_or_else(|e| panic!("{json}：{e}"));
        assert!(
            same(stack_cap_of(&ro), stack),
            "stackCapOf({json})：{}",
            stack_cap_of(&ro)
        );
        assert!(
            same(product_cap_of(&ro), product),
            "productCapOf({json})：{}",
            product_cap_of(&ro)
        );
        assert!(
            same(sorter_stack_of(&ro), ss),
            "sorterStackOf({json})：{}",
            sorter_stack_of(&ro)
        );
    }
}

/// 高纬度的覆盖（game-rules 第 64 条，gamedata.js 的 labSide）：route 标准答案里要有按纬度区排的线（calc 有 zone），
/// 要有研究站夹带挪到中心外 4 格的线（极地，graph 的 gapOff 4），这几条线的整份结果里要真有离中心 4 格的夹带（labGaps 的 x − 研究站中心）。
/// 上面 (a) 已经逐位比过这些结果；这里断言它们还在，dump-route.mjs 的补充线改了、覆盖掉下去时报出来。
/// 现在的数：按区排的 5 条（pl60z、um60p、um60h、um30z、sm30h），gapOff 4 的 2 条（um60p、um30z）
#[test]
fn high_latitude_covered() {
    let (mut zoned, mut off4, mut gaps4, mut docs4) = (Vec::new(), Vec::new(), 0, 0);
    for case in golden::route::cases() {
        let calc = golden::load(&case.file("calc.json"));
        if calc.get("zone").and_then(Value::as_str).is_some() {
            zoned.push(case.name.clone());
        }
        let graph = golden::load(&case.file("graph.json"));
        let has4 = graph
            .get("groups")
            .and_then(Value::as_arr)
            .expect("graph.groups")
            .iter()
            .any(|g| g.get("gapOff").and_then(Value::as_num) == Some(4.0));
        if !has4 {
            continue;
        }
        off4.push(case.name.clone());
        for d in docs_of(&case) {
            docs4 += 1;
            for gp in d
                .layout
                .get("labGaps")
                .and_then(Value::as_arr)
                .into_iter()
                .flatten()
            {
                let x = gp.get("x").and_then(Value::as_num).expect("labGaps 的 x");
                let taps = gp
                    .get("taps")
                    .and_then(Value::as_arr)
                    .expect("labGaps 的 taps");
                let cx = taps[0]
                    .get("cx")
                    .and_then(Value::as_num)
                    .expect("taps 的 cx");
                if x - cx == 4.0 {
                    gaps4 += 1;
                }
            }
        }
    }
    println!(
        "按纬度区排的线 {}（{}），夹带离中心 4 格的线 {}（{}）：整份结果 {docs4} 个、离中心 4 格的夹带 {gaps4} 条",
        zoned.len(),
        zoned.join("、"),
        off4.len(),
        off4.join("、")
    );
    assert!(zoned.len() >= 5, "按纬度区排的线太少：{zoned:?}");
    assert!(
        off4.len() >= 2,
        "夹带离中心 4 格（gapOff 4）的线太少：{off4:?}"
    );
    assert!(
        docs4 >= 20 && gaps4 >= 20,
        "离中心 4 格的夹带太少：{docs4} 个结果、{gaps4} 条"
    );
}
