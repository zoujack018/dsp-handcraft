//! 对拍 src/plan/sorters.js（Rust 版 plan::sorters），要 0 处不一样。数据是 tools/rust/capture-sorters.mjs 抓的
//! （out/rust-golden/calls/sorters/，没有就报该跑什么）：
//! - assignSorters：每次调用（真实的两种调法、选项变体、抛错）的输入 → 返回值或抛的错；参数不能被改。
//!   排序那条路的改动（<线>~sort.jsonl，故意造的、route() 碰不到）只要求不出错：那里 Rust 用自带的排序，和 V8 排出的先后可以不一样
//!   graph 那个参数没写，读 route/<线>/graph.json（抓的时候核过一字不差）。全部调用共用一份 Scratch（同 JS 的模块级暂存）
//! - 分拣器从两边伸到带子（game-rules 第 62 条，faceSetup，12/11 起只按真实距离）：真实槽位上只有真实距离才标出的碰不到，
//!   所以另有造的研究站槽位（<线>~face.jsonl，图是同目录的 <线>~face.graph.json）逐字比；face-stats.json 记了真实、造的输入
//!   各有几次挨得近、几次以前写的错开那条多标、几次只有真实距离才标出来、几次一列一侧记了两台，断言不少于下限（覆盖不能悄悄掉）
//! - sideCap：抓到的调用
//! - JS 开关缓存结果一样（cache-check.json）
//! - Rust 的按通道缓存（ChanCache）只影响速度：抓到的调用开关缓存、Scratch 每次新建和一直用（跨线）、缓存改小了挤掉绕回，结果都一样
//! - route() 标准答案（route/<线>/route/NNN.json）的布局重排一遍，要和它的 sorterList 一样
use golden::fast::IndexMap;
use golden::Value;
use model::conv::{from_value, Cx, FromV, ToV};
use model::graph::Graph;
use model::layout::{Channel, Pos, Segment, Side, Sides};
use model::options::Opt;
use model::{GroupIdx, RouteOutcome};
use plan::ctx::SideLists;
use plan::sorters::*;
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

const SCRIPT: &str = "tools/rust/capture-sorters.mjs";

model::record! {
    /// assignSorters 的第 2 个参数 L（JS 传 { rows, pos, rowCy, rowBelow, rowAbove, channels, segments }）
    pub struct LayoutIn {
        rows: Vec<Vec<String>> = req "rows",
        pos: IndexMap<String, Pos> = req "pos",
        row_cy: Vec<f64> = req "rowCy",
        row_below: Vec<f64> = req "rowBelow",
        row_above: Vec<f64> = req "rowAbove",
        channels: Vec<Channel> = req "channels",
        segments: Vec<Segment> = req "segments",
    }
}

fn calls_dir() -> PathBuf {
    golden::require("calls/sorters", SCRIPT)
}

fn sub_dir(name: &str) -> PathBuf {
    let d = calls_dir().join(name);
    assert!(d.is_dir(), "找不到 {}：重跑 node {SCRIPT}", d.display());
    d
}

/// 目录下的 .jsonl，按文件名排
fn jsonl_files(dir: &Path) -> Vec<PathBuf> {
    let mut out: Vec<PathBuf> = std::fs::read_dir(dir)
        .unwrap_or_else(|e| panic!("读不了 {}：{e}", dir.display()))
        .map(|e| e.expect("目录项").path())
        .filter(|p| p.extension().is_some_and(|x| x == "jsonl"))
        .collect();
    out.sort();
    assert!(
        !out.is_empty(),
        "{} 下没有 .jsonl：重跑 node {SCRIPT}",
        dir.display()
    );
    out
}

fn lines(path: &Path) -> Vec<Value> {
    let text =
        std::fs::read_to_string(path).unwrap_or_else(|e| panic!("读不了 {}：{e}", path.display()));
    text.lines()
        .enumerate()
        .map(|(i, l)| {
            golden::parse(l).unwrap_or_else(|e| panic!("{} 第 {} 行：{e}", path.display(), i + 1))
        })
        .collect()
}

/// 文件名 <线>.jsonl 或 <线>~sort.jsonl 的线名
fn case_of(path: &Path) -> String {
    let stem = path.file_stem().unwrap().to_str().unwrap();
    stem.split('~').next().unwrap().to_string()
}

/// 这个文件的调用用哪张图：同目录有 <文件名>.graph.json（造的研究站槽位，<线>~face）就用它，记作文件名；不然是 route 那条线的
fn graph_key(path: &Path) -> String {
    let stem = path.file_stem().unwrap().to_str().unwrap();
    if path.with_file_name(format!("{stem}.graph.json")).is_file() {
        stem.to_string()
    } else {
        case_of(path)
    }
}

/// graph_key 给的那张图
fn load_graph(key: &str) -> Graph {
    if !key.contains('~') {
        return graph_of(key);
    }
    let p = sub_dir("plan_sorters.js_assignSorters").join(format!("{key}.graph.json"));
    from_value(&golden::load(&p)).unwrap_or_else(|e| panic!("{}：{e}", p.display()))
}

/// route 标准答案里这条线的 graph
fn graph_of(case: &str) -> Graph {
    let p = golden::require("route", "tools/rust/dump-route.mjs")
        .join(case)
        .join("graph.json");
    assert!(
        p.is_file(),
        "找不到 {}：先跑 node tools/rust/dump-route.mjs",
        p.display()
    );
    from_value(&golden::load(&p)).unwrap_or_else(|e| panic!("{}：{e}", p.display()))
}

fn arg(v: &Value, i: usize) -> &Value {
    &v.get("in").and_then(|x| x.as_arr()).expect("in 是数组")[i]
}

/// JS 的 sideIo（第 3 个参数）按 L.pos 的下标抄成平表
fn side_lists(l: &LayoutIn, v: &Value, cx: &Cx, here: &str) -> SideLists {
    let map = IndexMap::<String, Sides>::from_v(v, cx)
        .unwrap_or_else(|e| panic!("{here} 的 sideIo：{e}"));
    SideLists::from_map(l.pos.keys(), &map)
        .unwrap_or_else(|| panic!("{here}：sideIo 和 pos 的块对不上"))
}

/// 一个文件的结果
#[derive(Default)]
struct Tally {
    calls: usize,
    plans: usize,
    counts: usize,
    threw: usize,
    bad: usize,
    first: Vec<String>,
}

impl Tally {
    fn fail(&mut self, msg: String) {
        self.bad += 1;
        if self.first.len() < 5 {
            self.first.push(msg);
        }
    }
}

fn run_file(path: &Path, s: &mut Scratch) -> Tally {
    let graph = load_graph(&graph_key(path));
    let cx = graph.cx();
    let name = path.file_name().unwrap().to_string_lossy().to_string();
    let mut t = Tally::default();
    for v in lines(path) {
        t.calls += 1;
        let i = v.get("i").and_then(|x| x.as_num()).unwrap_or(-1.0);
        let here = format!("{name} 第 {i} 次");
        if v.get("after").is_some() {
            t.fail(format!("{here}：JS 改了参数（Rust 版不改）"));
        }
        assert!(
            matches!(arg(&v, 0), Value::Fn(_)),
            "{here}：graph 那个参数应该没写"
        );
        let l = LayoutIn::from_v(arg(&v, 1), &cx).unwrap_or_else(|e| panic!("{here} 的 L：{e}"));
        let sides = side_lists(&l, arg(&v, 2), &cx, &here);
        let o =
            SorterOpts::from_v(arg(&v, 3), &cx).unwrap_or_else(|e| panic!("{here} 的选项：{e}"));
        let input = SorterInput {
            rows: &l.rows,
            pos: (&l.pos).into(),
            row_below: &l.row_below,
            row_above: &l.row_above,
            channels: &l.channels,
            segments: &l.segments,
            taps: None,
            counted: false,
        };
        let got = assign_sorters(s, &graph, &input, &sides, &o);
        match (v.get("threw"), got) {
            (Some(msg), Err(e)) => {
                t.threw += 1;
                if msg.as_str() != Some(e.to_string().as_str()) {
                    t.fail(format!(
                        "{here}：JS 抛 {}，Rust 抛 {e}",
                        golden::to_text(msg)
                    ));
                }
            }
            (Some(msg), Ok(_)) => {
                t.fail(format!("{here}：JS 抛 {}，Rust 没抛", golden::to_text(msg)))
            }
            (None, Err(e)) => t.fail(format!("{here}：Rust 出错 {e}")),
            (None, Ok(r)) => {
                match &r {
                    Assigned::Plan(_) => t.plans += 1,
                    Assigned::Counts(_) => t.counts += 1,
                }
                let want = v.get("out").expect("没抛错就有 out");
                let d = golden::diff(want, &r.to_v(&cx), &golden::Opts::default().max(3));
                if !d.same() {
                    t.fail(format!(
                        "{here}（{}）：{}",
                        golden::to_text(arg(&v, 3)),
                        d.text()
                    ));
                }
            }
        }
    }
    t
}

#[test]
fn assign_sorters_matches_js() {
    let files = jsonl_files(&sub_dir("plan_sorters.js_assignSorters"));
    // 各文件各一个线程，各用一份 Scratch（同一文件里的调用共用）
    let results: Vec<(String, Tally)> = std::thread::scope(|sc| {
        let hs: Vec<_> = files
            .iter()
            .map(|f| {
                sc.spawn(move || {
                    let mut s = Scratch::new();
                    (
                        f.file_name().unwrap().to_string_lossy().to_string(),
                        run_file(f, &mut s),
                    )
                })
            })
            .collect();
        hs.into_iter().map(|h| h.join().expect("线程")).collect()
    });
    let mut total = Tally::default();
    let mut report = String::new();
    let mut seen_case: BTreeMap<String, (usize, usize, usize)> = BTreeMap::new();
    // 排序那条路的改动（~sort）：Rust 用自带的排序，和 V8 排出的先后可以不一样，只记数。造的研究站槽位（~face）照样逐字比
    let mut sort_bad = 0;
    for (name, t) in &results {
        report.push_str(&format!(
            "\n  {name:<22} {:>4} 次：排落位 {:>4}、只数 {:>3}、抛错 {}，不一样 {}",
            t.calls, t.plans, t.counts, t.threw, t.bad
        ));
        for m in &t.first {
            report.push_str(&format!("\n    {m}"));
        }
        let e = seen_case
            .entry(name.split(['~', '.']).next().unwrap().to_string())
            .or_default();
        let sort = name.contains("~sort");
        if !name.contains('~') {
            e.0 += t.plans;
            e.1 += t.counts;
        }
        e.2 += usize::from(sort);
        total.calls += t.calls;
        total.plans += t.plans;
        total.counts += t.counts;
        total.threw += t.threw;
        if sort {
            sort_bad += t.bad;
        } else {
            total.bad += t.bad;
        }
    }
    println!(
        "assignSorters：{} 个文件、{} 次调用（排落位 {}、只数 {}、抛错 {}），不一样 {}{report}",
        results.len(),
        total.calls,
        total.plans,
        total.counts,
        total.threw,
        total.bad
    );
    println!(
        "排序那条路的改动（故意造的）：和 V8 排的不一样 {sort_bad} 次（Rust 用自带的排序，允许）"
    );
    assert_eq!(total.bad, 0, "和 JS 不一样（{SCRIPT} 抓的）：{report}");
    // 两种调法、排序那条路、抛错都要走到
    for (case, (plans, counts, sorts)) in &seen_case {
        assert!(
            *plans > 0 && *counts > 0,
            "{case}：排落位 {plans} 次、只数 {counts} 次，两种调法都要有"
        );
        assert_eq!(*sorts, 1, "{case}：没有 {case}~sort.jsonl");
    }
    assert!(total.threw > 0, "没有抛错的调用");
}

#[test]
fn side_cap_matches_js() {
    let files = jsonl_files(&sub_dir("plan_sorters.js_sideCap"));
    let mut n = 0;
    let mut bad = Vec::new();
    for f in &files {
        let graph = graph_of(&case_of(f));
        let cx = graph.cx();
        for v in lines(f) {
            n += 1;
            let g = GroupIdx::from_v(arg(&v, 0), &cx).expect("组引用");
            let side = Side::from_v(arg(&v, 1), &cx).expect("bottom | top");
            let want = v.get("out").and_then(|x| x.as_num()).expect("out 是数");
            let got = side_cap(graph.group(g), side);
            if got.to_bits() != want.to_bits() {
                bad.push(format!(
                    "{}：{} {}，JS {want}，Rust {got}",
                    f.display(),
                    golden::to_text(arg(&v, 0)),
                    side.as_str()
                ));
            }
        }
    }
    println!("sideCap：{n} 次，不一样 {}", bad.len());
    assert!(n > 0);
    assert!(
        bad.is_empty(),
        "sideCap 和 JS 不一样：\n{}",
        bad[..bad.len().min(10)].join("\n")
    );
}

#[test]
fn js_cache_on_off_same() {
    let p = calls_dir().join("cache-check.json");
    assert!(p.is_file(), "找不到 {}：重跑 node {SCRIPT}", p.display());
    let v = golden::load(&p);
    let num = |path: &str| {
        v.at(path)
            .and_then(|x| x.as_num())
            .unwrap_or_else(|| panic!("cache-check.json 缺 {path}"))
    };
    let (calls, diff, hits) = (num("$.calls"), num("$.diff"), num("$.cacheUse.hits"));
    println!("JS 开关缓存：{calls} 次调用各算两遍，不一样 {diff}；开着时缓存命中 {hits} 个通道");
    assert!(calls > 0.0);
    assert_eq!(
        diff,
        0.0,
        "JS 开关缓存结果不一样：缓存不只影响速度，Rust 照它移的缓存也要查（{}）",
        p.display()
    );
    assert!(
        hits > 0.0,
        "抓的调用里缓存一次都没命中，证明不了开着缓存时结果也一样"
    );
}

/// 一次抓到的调用（读一遍，换着 Scratch 和缓存开关跑几遍）
struct Call {
    case: String,
    l: LayoutIn,
    sides: SideLists,
    o: SorterOpts,
}

type Out = Result<Assigned, SorterError>;

/// 抓到的全部调用（排序那条路的改动也算），按文件名、文件里的先后
fn all_calls() -> (BTreeMap<String, Graph>, Vec<Call>) {
    let files = jsonl_files(&sub_dir("plan_sorters.js_assignSorters"));
    let mut graphs = BTreeMap::new();
    let mut calls = Vec::new();
    for f in &files {
        let case = graph_key(f);
        let graph = graphs
            .entry(case.clone())
            .or_insert_with(|| load_graph(&case));
        let cx = graph.cx();
        for v in lines(f) {
            let here = format!("{} 第 {} 行", f.display(), calls.len());
            let l = LayoutIn::from_v(arg(&v, 1), &cx).unwrap_or_else(|e| panic!("{here}：{e}"));
            calls.push(Call {
                case: case.clone(),
                sides: side_lists(&l, arg(&v, 2), &cx, &here),
                l,
                o: SorterOpts::from_v(arg(&v, 3), &cx).unwrap_or_else(|e| panic!("{here}：{e}")),
            });
        }
    }
    (graphs, calls)
}

/// 依次调一遍：cache 盖掉调用自己的开关；s 是 None 时每次新建 Scratch；check 时每次调完核缓存的结构
fn run_calls(
    graphs: &BTreeMap<String, Graph>,
    calls: &[Call],
    mut s: Option<&mut Scratch>,
    cache: bool,
    check: bool,
) -> Vec<Out> {
    calls
        .iter()
        .enumerate()
        .map(|(i, c)| {
            let input = SorterInput {
                rows: &c.l.rows,
                pos: (&c.l.pos).into(),
                row_below: &c.l.row_below,
                row_above: &c.l.row_above,
                channels: &c.l.channels,
                segments: &c.l.segments,
                taps: None,
                counted: false,
            };
            let o = SorterOpts {
                cache,
                ..c.o.clone()
            };
            let mut fresh = Scratch::new();
            let sc = match s.as_deref_mut() {
                Some(sc) => sc,
                None => &mut fresh,
            };
            let out = assign_sorters(sc, &graphs[&c.case], &input, &c.sides, &o);
            if check {
                if let Err(e) = sc.cache_check() {
                    panic!("第 {i} 次调完缓存的结构不对：{e}");
                }
            }
            out
        })
        .collect()
}

/// 和不开缓存、每次新建 Scratch 的结果逐次比
fn same_as(base: &[Out], got: &[Out], what: &str, calls: &[Call]) {
    assert_eq!(base.len(), got.len());
    let bad: Vec<String> = base
        .iter()
        .zip(got)
        .enumerate()
        .filter(|(_, (a, b))| a != b)
        .map(|(i, _)| format!("第 {i} 次（{}）", calls[i].case))
        .collect();
    assert!(
        bad.is_empty(),
        "{what}：和不开缓存不一样 {} 次，前几次：{}",
        bad.len(),
        bad[..bad.len().min(5)].join("、")
    );
}

#[test]
fn rust_cache_on_off_same() {
    let (graphs, calls) = all_calls();
    let n_plans = calls.iter().filter(|c| !c.o.count_only).count();
    // 基准：不开缓存、每次新建 Scratch
    let base = run_calls(&graphs, &calls, None, false, false);
    assert!(base.iter().any(|r| r.is_err()), "没有抛错的调用");
    // 不开缓存、一份 Scratch 从头用到尾（各条线、各种选项混着）
    let mut s = Scratch::new();
    same_as(
        &base,
        &run_calls(&graphs, &calls, Some(&mut s), false, false),
        "不开缓存、Scratch 一直用",
        &calls,
    );
    assert_eq!(s.cache_stats(), CacheStats::default(), "关着缓存也动了缓存");
    // 开缓存、每次新建 Scratch（缓存从空开始，只有一次调用里的通道能互相命中）
    same_as(
        &base,
        &run_calls(&graphs, &calls, None, true, false),
        "开缓存、每次新建 Scratch",
        &calls,
    );
    // 开缓存、一份 Scratch 跨调用一直用，跑两遍（第二遍几乎都命中）
    let mut s = Scratch::new();
    for pass in 1..=2 {
        let got = run_calls(&graphs, &calls, Some(&mut s), true, true);
        same_as(
            &base,
            &got,
            &format!("开缓存、Scratch 一直用，第 {pass} 遍"),
            &calls,
        );
    }
    let st = s.cache_stats();
    println!(
        "{} 次调用（排落位 {n_plans}），开缓存跑两遍：命中 {} 个通道、没命中 {}、不缓存 {}，现有 {} 条",
        calls.len(),
        st.hits,
        st.misses,
        st.skips,
        st.entries
    );
    assert!(st.hits > st.misses, "第二遍应该几乎都命中：{st:?}");
    // 缓存改小了：按条数挤掉、按 arena 绕回都要走到，每次调完核结构
    for (cap, arena) in [(3, 1 << 20), (4096, 1500), (7, 700)] {
        let mut s = Scratch::with_cache_limits(cap, arena);
        for pass in 1..=2 {
            let got = run_calls(&graphs, &calls, Some(&mut s), true, true);
            same_as(
                &base,
                &got,
                &format!("缓存 {cap} 条、arena {arena} 项，第 {pass} 遍"),
                &calls,
            );
        }
        let st = s.cache_stats();
        println!("缓存 {cap} 条、arena {arena} 项：{st:?}");
        assert!(st.hits > 0 && st.evictions > 0, "没走到命中或挤掉：{st:?}");
        assert!(st.entries <= cap);
        if arena < 1 << 20 {
            assert!(st.wraps > 0, "arena 没绕回：{st:?}");
        }
    }
}

#[test]
fn route_golden_sorter_list() {
    let mut n = 0;
    let mut bad = Vec::new();
    let mut s = Scratch::new();
    for case in golden::route::cases() {
        let graph = graph_of(&case.name);
        let cx = graph.cx();
        let opt: Opt =
            from_value(&golden::load(&case.file("route-opt.json"))).expect("route-opt.json");
        let o = SorterOpts {
            sorter: opt.sorter,
            headroom: opt.headroom,
            fourth_track: opt.fourth_track,
            wide_tracks: opt.wide_tracks,
            cache: opt.sorter_cache,
            count_only: false,
        };
        for f in case.route_files() {
            let v = golden::load(&f);
            let layout = match RouteOutcome::from_v(v.get("layout").expect("layout"), &cx) {
                Ok(RouteOutcome::Done(l)) => l,
                Ok(RouteOutcome::Rejected { .. }) => continue,
                Err(e) => panic!("{}：{e}", f.display()),
            };
            n += 1;
            let plan = sorter_plan(
                &mut s,
                &graph,
                &SorterInput::from_layout(&layout),
                &SideLists::from_map(layout.pos.keys(), &layout.sides)
                    .expect("sides 和 pos 对得上"),
                &o,
            )
            .unwrap_or_else(|e| panic!("{}：{e}", f.display()));
            let d = golden::diff(
                &layout.sorter_list.to_v(&cx),
                &plan.sorter_list().to_v(&cx),
                &golden::Opts::default().max(3),
            );
            if !d.same() {
                bad.push(format!("{}：{}", f.display(), d.text()));
            }
        }
    }
    let st = s.cache_stats();
    println!(
        "route() 标准答案：{n} 个布局重排分拣器（一份 Scratch，缓存命中 {} 个通道、没命中 {}），sorterList 不一样 {}",
        st.hits,
        st.misses,
        bad.len()
    );
    assert!(n > 0);
    assert!(
        bad.is_empty(),
        "和 route() 结果里的 sorterList 不一样：\n{}",
        bad[..bad.len().min(5)].join("\n")
    );
}

/// 分拣器从两边伸到带子（game-rules 第 62 条）的覆盖：capture-sorters.mjs 记的 face-stats.json（faceSetup 每次调用数的）。
/// 12/11 起只按贴下去的真实距离判，以前那条「写的错开不到 0.75 格」去掉了：真实输入要有挨得近的相邻两列，也要有以前那条多标、
/// 现在不算的（colsOnly：照旧判会多一处冲突）；造的研究站槽位（~face，上面 assign_sorters_matches_js 逐字比过）要有只有真实距离
/// 才标出来的、一列一侧记了两台的。下限比现在的数（真实 880 次里 126 次有、169 次有以前多标的；造的 544 次里 202 次只有真实距离才标、
/// 233 次记两台）低一截，抓的线或造法改了、覆盖掉下去时这里报出来
#[test]
fn face_rule_covered() {
    let p = calls_dir().join("face-stats.json");
    assert!(p.is_file(), "找不到 {}：重跑 node {SCRIPT}", p.display());
    let v = golden::load(&p);
    let cases = match v.get("cases") {
        Some(Value::Obj(m)) | Some(Value::Rec(m)) => m.clone(),
        _ => panic!("face-stats.json 没有 cases"),
    };
    let num = |x: &Value, k: &str| x.get(k).and_then(|n| n.as_num()).unwrap_or(0.0);
    const KEYS: [&str; 5] = ["setups", "any", "realOnly", "colsOnly", "two"];
    let (mut real, mut syn) = ([0.0; 5], [0.0; 5]);
    let mut syn_cases = 0;
    for (name, x) in &cases {
        let t = if name.ends_with("~face") {
            syn_cases += 1;
            &mut syn
        } else if !name.contains('~') {
            &mut real
        } else {
            continue;
        };
        for (i, k) in KEYS.iter().enumerate() {
            t[i] += num(x, k);
        }
    }
    println!(
        "faceSetup：真实输入 {} 次、有挨得近的 {} 次、以前写的错开那条多标的 {} 次；造的研究站槽位 {syn_cases} 条线 {} 次、有挨得近的 {} 次、只有真实距离才标出的 {} 次、一列一侧记两台的 {} 次",
        real[0], real[1], real[3], syn[0], syn[1], syn[2], syn[4]
    );
    assert!(
        real[0] >= 500.0 && real[1] >= 80.0,
        "真实输入里挨得近的太少：{real:?}"
    );
    assert!(real[3] >= 100.0, "真实输入里以前那条多标的太少：{real:?}");
    assert!(syn_cases >= 5, "造的研究站槽位只有 {syn_cases} 条线");
    assert!(syn[2] >= 100.0, "只有真实距离才标出的太少：{syn:?}");
    assert!(syn[4] >= 100.0, "一列一侧记两台的太少：{syn:?}");
    // 造的那几份真有调用记下来、和 JS 逐字比了（assign_sorters_matches_js 里不算宽容的 ~sort）
    let files = jsonl_files(&sub_dir("plan_sorters.js_assignSorters"));
    let n: usize = files
        .iter()
        .filter(|f| f.file_stem().unwrap().to_str().unwrap().ends_with("~face"))
        .map(|f| lines(f).len())
        .sum();
    assert!(n >= 200, "~face 的调用只有 {n} 次");
}
