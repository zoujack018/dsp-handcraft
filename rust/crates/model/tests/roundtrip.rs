//! 拿 JS 导出的标准答案（out/rust-golden/route/，没有就报该跑哪个脚本）核对 model：
//! 每个文件读成 model 再写回去，和读进来的一样（golden::diff：记录不比键的先后，Map、Dict、数组比先后，数逐位）
use golden::{Opts, Value};
use model::bench::BenchTuple;
use model::conv::{Cx, FromV, ToV};
use model::dump::CaseData;
use model::options::Opt;
use std::sync::atomic::{AtomicUsize, Ordering::Relaxed};
use std::sync::Mutex;

/// 读成 T 再写回去，要和原来的一样；返回写回去的文字是不是也一字不差（记录键的先后也一样）
fn roundtrip<T: FromV + ToV>(v: &Value, cx: &Cx, what: &str) -> bool {
    let m = T::from_v(v, cx).unwrap_or_else(|e| panic!("{what} 读不成 model：{e}"));
    let back = m.to_v(cx);
    golden::assert_same(v, &back, &Opts::default(), what);
    let text = golden::to_text(&back);
    let mut direct = String::new();
    m.push_text(cx, &mut direct);
    assert!(direct == text, "{what}：直接写成的字和先拼 Value 再写的不一样");
    golden::to_text(v) == text
}

/// 记录改成普通对象（严格比键的先后时用）
fn strict(v: &Value) -> Value {
    match v {
        Value::Rec(m) | Value::Obj(m) => {
            Value::Obj(m.iter().map(|(k, x)| (k.clone(), strict(x))).collect())
        }
        Value::Arr(a) => Value::Arr(a.iter().map(strict).collect()),
        Value::Map(es) => Value::Map(es.iter().map(|(k, x)| (strict(k), strict(x))).collect()),
        other => other.clone(),
    }
}

/// 路径里的下标、Map 的键换成通配（按记录的种类数）
fn pattern(path: &str) -> String {
    let mut out = String::new();
    let mut skip = None;
    for c in path.chars() {
        match (skip, c) {
            (Some(close), c) if c == close => {
                out.push('*');
                out.push(c);
                skip = None;
            }
            (Some(_), _) => {}
            (None, '[') => {
                out.push('[');
                skip = Some(']');
            }
            (None, '{') => {
                out.push('{');
                skip = Some('}');
            }
            (None, c) => out.push(c),
        }
    }
    out
}

#[test]
fn defaults_same_as_js() {
    let d = golden::load(&golden::route::dir().join("route-defaults.json"));
    // 键的先后也一样（DEFAULTS 照 route.js 的先后）
    let ours = Opt::default().to_v(&Cx::default());
    golden::assert_same(
        &d,
        &strict(&ours),
        &Opts::default(),
        "route-defaults.json 对 Opt::default()",
    );
}

#[test]
fn every_dumped_file_roundtrips() {
    let cases = golden::route::cases();
    assert!(cases.len() >= 7, "清单里至少有 7 条样本线");
    let files = AtomicUsize::new(0);
    let exact = AtomicUsize::new(0);
    let layouts = AtomicUsize::new(0);
    let tuples = AtomicUsize::new(0);
    let reorder: Mutex<std::collections::BTreeMap<String, usize>> = Mutex::default();
    std::thread::scope(|s| {
        for case in &cases {
            let (files, exact, layouts, tuples, reorder) =
                (&files, &exact, &layouts, &tuples, &reorder);
            s.spawn(move || {
                let d = &case.dir;
                let cx = Cx::default();
                let count = |ok: bool| {
                    files.fetch_add(1, Relaxed);
                    if ok {
                        exact.fetch_add(1, Relaxed);
                    }
                };
                let load = |name: &str| golden::load(&d.join(name));
                let what = |name: &str| format!("{}/{name}", case.name);
                count(roundtrip::<model::CalcInput>(
                    &load("calc-input.json"),
                    &cx,
                    &what("calc-input.json"),
                ));
                count(roundtrip::<model::Calc>(
                    &load("calc.json"),
                    &cx,
                    &what("calc.json"),
                ));
                count(roundtrip::<model::Graph>(
                    &load("graph.json"),
                    &cx,
                    &what("graph.json"),
                ));
                count(roundtrip::<model::RouteOptions>(
                    &load("route-options.json"),
                    &cx,
                    &what("route-options.json"),
                ));
                count(roundtrip::<Opt>(
                    &load("route-opt.json"),
                    &cx,
                    &what("route-opt.json"),
                ));
                count(roundtrip::<Vec<model::SearchState>>(
                    &load("states.json"),
                    &cx,
                    &what("states.json"),
                ));
                let bench = load("bench.json");
                count(roundtrip::<model::Bench>(&bench, &cx, &what("bench.json")));
                let data = CaseData::load(case);
                // RouteOptions::resolve 和 JS 合的一样
                golden::assert_same(
                    &load("route-opt.json"),
                    &data.options.resolve().to_v(&cx),
                    &Opts::default(),
                    &what("resolve() 对 route-opt.json"),
                );
                assert_eq!(data.states.len(), case.states_total, "{}", case.name);
                assert_eq!(data.bench.tuples.len(), case.states_total, "{}", case.name);
                tuples.fetch_add(data.bench.tuples.len(), Relaxed);
                let gcx = data.graph.cx();
                for (i, f) in case.route_files().iter().enumerate() {
                    let name = what(&format!(
                        "route/{}",
                        f.file_name().unwrap().to_string_lossy()
                    ));
                    let v = golden::load(f);
                    count(roundtrip::<model::dump::RouteDoc>(&v, &gcx, &name));
                    // 记录键的先后和 JS 不一样的地方，按种类数一数（只报不算错）
                    let doc = data.route_doc(f);
                    let r = golden::diff(
                        &v,
                        &strict(&doc.to_v(&gcx)),
                        &Opts::default().max(usize::MAX),
                    );
                    let mut m = reorder.lock().unwrap();
                    for x in &r.diffs {
                        assert!(
                            x.what.starts_with("键的先后"),
                            "{name}：严格比时只该有键的先后不一样：{} {}",
                            x.path,
                            x.what
                        );
                        *m.entry(pattern(&x.path)).or_default() += 1;
                    }
                    drop(m);
                    // 排法和 states.json 里同一个一样；bench 那组数从布局取出来和 bench.json 一样
                    golden::assert_same(
                        &doc.state.to_v(&cx),
                        &data.states[i].to_v(&cx),
                        &Opts::default(),
                        &format!("{name} 的排法对 states.json"),
                    );
                    golden::assert_same(
                        &data.bench.tuples[i].to_v(&cx),
                        &BenchTuple::of(&doc.layout).to_v(&cx),
                        &Opts::default(),
                        &format!("{name} 的 bench 那组数"),
                    );
                    layouts.fetch_add(1, Relaxed);
                }
            });
        }
    });
    eprintln!(
        "{} 条线、{} 个文件读成 model 再写回去都一样（{} 个连文字都一字不差），{} 份 route() 结果，{} 组 bench 数",
        cases.len(),
        files.into_inner(),
        exact.into_inner(),
        layouts.into_inner(),
        tuples.into_inner()
    );
    for (p, n) in reorder.into_inner().unwrap() {
        eprintln!("  记录键的先后和 JS 不一样（model 按固定先后写）：{p} {n} 处");
    }
}
