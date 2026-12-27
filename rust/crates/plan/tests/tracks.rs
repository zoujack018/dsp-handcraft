//! tracks.rs（src/plan/layout/tracks.js 的 placeTracks）对拍 JS。标准答案是 tools/rust/capture-steps.mjs 抓的
//! out/rust-golden/calls/steps/（没有就报该跑哪个脚本）：每一次 placeTracks 的调用，从 JS 调用之前的 c 建 RouteCtx、跑 Rust 的
//! place_tracks，写回去和 JS 调用之后的 c 逐位比（每个数据字段，闭包按名字）。没有允许的差别。
use golden::{Opts, Value};
use model::conv::{Cx, FromV};
use model::Graph;
use plan::ctx::{CtxInputs, RouteCtx, Stage};
use plan::tracks::place_tracks;
use std::path::{Path, PathBuf};

const SCRIPT: &str = "tools/rust/capture-steps.mjs";
const STEP: &str = "plan_layout_tracks.js_placeTracks";
const JS_ID: &str = "src/plan/layout/tracks.js:placeTracks";

fn steps_dir() -> PathBuf {
    golden::require("calls/steps", SCRIPT)
}

/// cases.json 里的线和这一步每条线记了几行
fn cases() -> Vec<(String, usize)> {
    let m = golden::load(&steps_dir().join("cases.json"));
    let list = m
        .get("cases")
        .and_then(Value::as_obj)
        .expect("cases.json 没有 cases");
    list.iter()
        .map(|(name, c)| {
            let rows = c
                .get("rows")
                .and_then(|r| r.get(JS_ID))
                .and_then(Value::as_num)
                .unwrap_or_else(|| panic!("cases.json：{name} 没有 {JS_ID} 的行数"));
            (name.clone(), rows as usize)
        })
        .collect()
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

/// capture-lib 一行里第 0 个参数调用之前、之后的样子（没变时没有 after）
fn c_in_after(rec: &Value) -> (&Value, &Value) {
    let arg0 = |k: &str| rec.get(k).and_then(Value::as_arr).map(|a| &a[0]);
    let c_in = arg0("in").expect("记录没有 in");
    (c_in, arg0("after").unwrap_or(c_in))
}

fn meta_text(rec: &Value) -> String {
    rec.get("meta").map(golden::to_text).unwrap_or_default()
}

/// 一条线：返回（比了几次、不一样的处数、前几处差）
fn track_case(case: &str, want: usize) -> (usize, usize, Vec<String>) {
    let graph = graph_of(case);
    let recs = lines(&steps_dir().join(STEP).join(format!("{case}.jsonl")));
    assert_eq!(
        recs.len(),
        want,
        "{case}：placeTracks 记了 {} 行，cases.json 写的是 {want}",
        recs.len()
    );
    let (mut total, mut bad) = (0, Vec::new());
    for rec in &recs {
        let label = format!("{case} {}", meta_text(rec));
        assert_eq!(
            rec.get("out"),
            Some(&Value::Undef),
            "{label}：placeTracks 没有返回值"
        );
        let (c_in, c_after) = c_in_after(rec);
        let inputs = CtxInputs::from_v(c_in).unwrap_or_else(|e| panic!("{label}：{e}"));
        let mut ctx =
            RouteCtx::from_v(&graph, &inputs, c_in).unwrap_or_else(|e| panic!("{label}：{e}"));
        assert_eq!(ctx.stage, Stage::Routed, "{label}");
        place_tracks(&mut ctx).unwrap_or_else(|e| panic!("{label}：{e}"));
        assert_eq!(ctx.stage, Stage::Tracked, "{label}");
        let r = golden::diff(c_after, &ctx.to_v(), &Opts::default());
        if !r.same() {
            total += r.total;
            if bad.len() < 5 {
                bad.push(format!("{label}：{}", r.text()));
            }
        }
    }
    (recs.len(), total, bad)
}

/// 每条线一个线程（调试版读快照占大头）
#[test]
fn place_tracks_same_as_js() {
    let results: Vec<_> = std::thread::scope(|s| {
        let handles: Vec<_> = cases()
            .into_iter()
            .map(|(case, want)| s.spawn(move || (track_case(&case, want), case)))
            .collect();
        handles
            .into_iter()
            .map(|h| h.join().expect("线程没 panic"))
            .collect()
    });
    let (mut n, mut total, mut bad) = (0, 0, Vec::new());
    for ((k, t, b), case) in results {
        println!("{case:<9} placeTracks {k} 次");
        n += k;
        total += t;
        bad.extend(b);
    }
    println!("合计 placeTracks {n} 次，{total} 处不一样");
    assert!(n > 0, "没比到东西");
    assert!(bad.is_empty(), "{total} 处不一样：\n{}", bad.join("\n"));
}
