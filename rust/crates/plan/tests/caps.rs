//! plan::caps 对 JS：tools/rust/capture-caps.mjs 直接调 graph.js 的 layers、typeset.js 的 blockCaps、unitsOf（连 expand）、stationEstimate、
//! gapChunk（route() 标准答案那批线加几条大流量的线，选项换几十种、caps 另有手写的），逐位比；Map 的先后也比
mod common;

use std::collections::BTreeMap;
use std::path::PathBuf;

use common::{arg, num, out, rec, Tally};
use golden::fast::IndexMap;
use golden::Value;
use model::conv::{Cx, FromV};
use model::graph::Graph;
use model::options::RouteOptions;
use plan::caps::*;

const SCRIPT: &str = "tools/rust/capture-caps.mjs";

fn dir() -> PathBuf {
    golden::require("caps", SCRIPT)
}

/// <名字>.jsonl 的每一行
fn lines(name: &str) -> Vec<Value> {
    let p = dir().join(format!("{name}.jsonl"));
    let text = std::fs::read_to_string(&p)
        .unwrap_or_else(|e| panic!("读不了 {}（{e}）：先在仓库根跑 node {SCRIPT}", p.display()));
    text.lines()
        .enumerate()
        .map(|(n, l)| {
            golden::parse(l).unwrap_or_else(|e| panic!("{} 第 {} 行：{e}", p.display(), n + 1))
        })
        .collect()
}

/// 各条线的 graph（graphs/<线>.json），用到才读
#[derive(Default)]
struct Graphs(BTreeMap<String, Graph>);

impl Graphs {
    fn get(&mut self, case: &str) -> &Graph {
        self.0.entry(case.to_string()).or_insert_with(|| {
            let p = dir().join("graphs").join(format!("{case}.json"));
            Graph::from_v(&golden::load(&p), &Cx::default())
                .unwrap_or_else(|e| panic!("{}：{e}", p.display()))
        })
    }
}

fn case(v: &Value) -> &str {
    v.get("case")
        .and_then(Value::as_str)
        .expect("记录里没有 case")
}

/// 选项：undefined 走 JS 的默认参数 {}
fn options(v: &Value) -> RouteOptions {
    match v {
        Value::Undef => RouteOptions::default(),
        _ => RouteOptions::from_v(v, &Cx::default())
            .unwrap_or_else(|e| panic!("选项读不成 RouteOptions：{e}：{}", golden::to_text(v))),
    }
}

fn caps_value(c: &BlockCaps) -> Value {
    rec([
        (
            "caps",
            Value::Map(
                c.caps
                    .iter()
                    .map(|(k, v)| (Value::Str(k.clone()), Value::Num(*v)))
                    .collect(),
            ),
        ),
        ("beltCap", Value::Num(c.belt_cap)),
    ])
}

/// 记录里的 caps（{"caps": Map, "beltCap"?}）：Map 上没挂 beltCap 的按 NaN（unitsOf 里 undefined 和 NaN 一样不切）
fn read_caps(v: &Value) -> BlockCaps {
    let Some(Value::Map(es)) = v.get("caps") else {
        panic!("caps 要是 Map：{}", golden::to_text(v));
    };
    let caps: IndexMap<String, f64> = es
        .iter()
        .map(|(k, x)| (k.as_str().expect("组号").to_string(), num(x)))
        .collect();
    BlockCaps {
        caps,
        belt_cap: v.get("beltCap").map_or(f64::NAN, num),
    }
}

fn strs(v: &Value) -> Vec<String> {
    v.as_arr()
        .expect("要数组")
        .iter()
        .map(|x| x.as_str().expect("要字符串").to_string())
        .collect()
}

fn str_arr(xs: &[String]) -> Value {
    Value::Arr(xs.iter().map(|s| Value::Str(s.clone())).collect())
}

#[test]
fn bay_and_exports() {
    let c = golden::load(&dir().join("consts.json"));
    let mut t = Tally::default();
    t.check(
        || "BAY".into(),
        c.get("BAY").expect("consts.json 里没有 BAY"),
        &Value::Num(BAY),
    );
    t.finish("BAY", 1, SCRIPT);
    // 这里移的几个导出都还在（JS 改了名字或删了要知道）
    let has = |m: &str, name: &str| {
        c.get("exports")
            .and_then(|e| e.get(m))
            .and_then(Value::as_arr)
            .is_some_and(|a| a.iter().any(|x| x.as_str() == Some(name)))
    };
    for (m, name) in [
        ("plan/graph.js", "layers"),
        ("plan/typeset.js", "blockCaps"),
        ("plan/typeset.js", "unitsOf"),
        ("plan/typeset.js", "stationEstimate"),
        ("plan/typeset.js", "gapChunk"),
        ("plan/typeset.js", "BAY"),
        ("plan/place.js", "rng"),
    ] {
        assert!(has(m, name), "{m} 没有导出 {name}：JS 改了，重新对一遍");
    }
}

#[test]
fn layers_same_as_js() {
    let mut gs = Graphs::default();
    let mut t = Tally::default();
    for v in lines("layers") {
        let g = gs.get(case(&v));
        let got = Value::Map(
            layers(g)
                .into_iter()
                .map(|(k, l)| (Value::Str(k), Value::Num(l as f64)))
                .collect(),
        );
        t.check(|| case(&v).to_string(), out(&v), &got);
    }
    t.finish("layers", 19, SCRIPT);
}

#[test]
fn block_caps_same_as_js() {
    let mut gs = Graphs::default();
    let mut t = Tally::default();
    let (mut piled_on, mut ss_on, mut nan) = (0, 0, 0);
    for v in lines("blockCaps") {
        let g = gs.get(case(&v));
        let ro = options(arg(&v, 0));
        // piled 不给（undefined）按 false
        let piled = match arg(&v, 1) {
            Value::Undef => false,
            x => x.as_bool().expect("piled 是布尔"),
        };
        let got = block_caps(g, &ro, piled);
        piled_on += usize::from(piled);
        ss_on += usize::from(ro.sorter_stack.is_some_and(|s| s > 1.0));
        nan += usize::from(got.belt_cap.is_nan());
        t.check(
            || format!("{} 第 {} 次", case(&v), num(v.get("i").expect("i"))),
            out(&v),
            &caps_value(&got),
        );
    }
    t.finish("blockCaps", 2000, SCRIPT);
    eprintln!(
        "blockCaps：piled {piled_on} 次、sorterStack > 1 {ss_on} 次、带等级不对（NaN）{nan} 次"
    );
    // 分支都走到：集装后的运力、集装分拣器叠层、带等级不对（NaN）
    assert!(
        piled_on > 500 && ss_on > 200 && nan > 50,
        "blockCaps 的分支没走全：piled {piled_on} 次、sorterStack > 1 {ss_on} 次、NaN {nan} 次"
    );
}

#[test]
fn units_of_same_as_js() {
    let mut gs = Graphs::default();
    let mut t = Tally::default();
    let mut te = Tally::default();
    // 走到的分支：按带切出了单元（单元数比按台数上限切的多）、一组好几个单元
    let (mut cut, mut multi) = (0, 0);
    for v in lines("unitsOf") {
        let g = gs.get(case(&v));
        let caps = match arg(&v, 0) {
            Value::Null => None,
            x => Some(read_caps(x)),
        };
        let units = units_of(g, caps.as_ref());
        let label = || format!("{} 第 {} 次", case(&v), num(v.get("i").expect("i")));
        let by_id = Value::Map(
            units
                .by_id
                .iter()
                .map(|(k, u)| {
                    (
                        Value::Str(k.clone()),
                        rec([
                            ("id", Value::Str(u.id.clone())),
                            ("gid", Value::Str(u.gid.clone())),
                            ("g", Value::Group(g.group(u.g).id.clone())),
                            ("count", Value::Num(u.count)),
                        ]),
                    )
                })
                .collect(),
        );
        let of = Value::Map(
            units
                .of
                .iter()
                .map(|(k, ids)| (Value::Str(k.clone()), str_arr(ids)))
                .collect(),
        );
        t.check(label, out(&v), &rec([("byId", by_id), ("of", of)]));
        for e in v.get("expand").and_then(Value::as_arr).expect("expand") {
            let e = e.as_arr().expect("[组号, 单元号]");
            let got = units.expand(&strs(&e[0]));
            te.check(
                || format!("{} expand {}", label(), golden::to_text(&e[0])),
                &e[1],
                &str_arr(&got),
            );
        }
        if let Some(c) = &caps {
            let by_cap: f64 = g
                .groups
                .iter()
                .map(|gr| {
                    let cap = c.get(&gr.id).unwrap_or(f64::INFINITY);
                    jsmath::max(1.0, (gr.count / cap).ceil())
                })
                .sum();
            cut += usize::from((units.by_id.len() as f64) > by_cap);
        }
        multi += usize::from(units.of.values().any(|ids| ids.len() > 1));
    }
    t.finish("unitsOf", 1000, SCRIPT);
    te.finish("unitsOf 的 expand", 4000, SCRIPT);
    eprintln!("unitsOf：按带切出单元 {cut} 次、有组拆成几个单元 {multi} 次");
    assert!(
        cut > 100 && multi > 300,
        "unitsOf 的分支没走全：按带切 {cut} 次、有组拆成几个单元 {multi} 次"
    );
}

#[test]
fn station_estimate_same_as_js() {
    let mut gs = Graphs::default();
    let mut t = Tally::default();
    for v in lines("stationEstimate") {
        let g = gs.get(case(&v));
        let ro = options(arg(&v, 0));
        t.check(
            || format!("{} 第 {} 次", case(&v), num(v.get("i").expect("i"))),
            out(&v),
            &Value::Num(station_estimate(g, &ro)),
        );
    }
    t.finish("stationEstimate", 1000, SCRIPT);
}

#[test]
fn gap_chunk_same_as_js() {
    let mut gs = Graphs::default();
    let mut t = Tally::default();
    for v in lines("gapChunk") {
        let g = gs.get(case(&v));
        let got = match arg(&v, 0) {
            // 这条线的一组
            Value::Str(id) => gap_chunk(g.group_by_id(id).expect("组号")),
            // 手写的几何，套在这条线第一组上
            x => {
                let mut gr = g.groups[0].clone();
                gr.pitch = num(x.get("pitch").expect("pitch"));
                gr.body_width = num(x.get("bodyWidth").expect("bodyWidth"));
                gr.center = num(x.get("center").expect("center"));
                gr.trailing = num(x.get("trailing").expect("trailing"));
                gap_chunk(&gr)
            }
        };
        t.check(|| golden::to_text(arg(&v, 0)), out(&v), &Value::Num(got));
    }
    t.finish("gapChunk", 8000, SCRIPT);
}
