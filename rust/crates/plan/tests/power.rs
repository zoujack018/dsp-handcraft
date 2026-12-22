//! plan/power.js 里搜索用的那两个对 JS：powerScale（powerBands 和 layout/powerholes.js 调）、powerBands（score.js 调）。
//! route() 里抓的（capture-misc.mjs：15 条线和换了纬度区、ew、竖排、限宽限长、估的站位让供电、站的接线挪开……的变体），
//! 加上直接调的（dump-misc.mjs）：powerScale 在尺寸 × 纬度区 × ew × 上限的网格上，powerBands 拿 route() 标准答案的布局 × 两种设施 × 几种选项
mod common;

use common::*;
use golden::fast::IndexMap;
use golden::Value;
use model::conv::{Cx, FromV, ToV};
use model::graph::Graph;
use model::layout::{Chain, LabGap, Layout, Leg, Pos, Segment, Sorter};
use model::options::RouteOptions;
use plan::power::*;
use plan::sorters::SorterPlan;

fn ty_of(v: &Value) -> data::rules::power::PowerType {
    data::rules::power::PowerType::parse(v.as_str().expect("供电方式是字符串"))
        .expect("tesla 或 substation")
}

fn opts_of(v: &Value) -> PowerOpts {
    PowerOpts::from_value(v)
        .unwrap_or_else(|e| panic!("供电选项 {} 读不了：{e}", golden::to_text(v)))
}

fn scale_of(v: &Value) -> Value {
    let l = arg(v, 1);
    let grow = match arg(v, 3) {
        Value::Undef => true,
        g => g.as_bool().expect("grow 是布尔"),
    };
    let w = num(l.get("width").expect("width"));
    let h = num(l.get("height").expect("height"));
    nums(power_scale(
        ty_of(arg(v, 0)),
        w,
        h,
        &opts_of(arg(v, 2)),
        grow,
    ))
}

#[test]
fn power_scale_same_as_js() {
    let mut t = Tally::default();
    let mut ellipse = 0;
    for v in direct_calls("powerScale") {
        t.check(|| golden::to_text(&v), out(&v), &scale_of(&v));
    }
    for (case, calls) in route_calls("plan_power.js_powerScale") {
        for v in calls {
            ellipse += usize::from(golden::to_text(out(&v)) != "[1,1]");
            t.check(
                || format!("{case} 第 {} 次", golden::to_text(v.get("i").expect("i"))),
                out(&v),
                &scale_of(&v),
            );
        }
    }
    assert!(
        ellipse > 50,
        "route() 里按椭圆判的只有 {ellipse} 次：重跑 node {CAPTURE}"
    );
    t.finish("powerScale", 10_000, DIRECT);
}

/// 站心：靠左侧的站、估的站位（score.js 的 powerStations，都有 x、y）
fn station_points(v: &Value) -> Vec<[f64; 2]> {
    v.as_arr()
        .expect("stations 是数组")
        .iter()
        .map(|s| [num(s.get("x").expect("x")), num(s.get("y").expect("y"))])
        .collect()
}

#[test]
fn power_bands_same_as_js() {
    let mut t = Tally::default();
    let (mut lonely, mut unreach) = (0, 0);
    for (case, calls) in route_calls("plan_power.js_powerBands") {
        let graph = route_graph(&case);
        let cx = graph.cx();
        for v in calls {
            let l = arg(&v, 0);
            let f = |k: &str| l.get(k).unwrap_or_else(|| panic!("布局缺 {k}"));
            let pos: IndexMap<String, Pos> = read(f("pos"), &cx, "pos");
            let row_cy: Vec<f64> = read(f("rowCy"), &cx, "rowCy");
            let chains: Vec<Chain> = read(f("chains"), &cx, "chains");
            let legs: Vec<Leg> = read(f("legs"), &cx, "legs");
            let segments: Vec<Segment> = read(f("segments"), &cx, "segments");
            let sorters: Vec<Sorter> = read(f("sorterList"), &cx, "sorterList");
            let stations = station_points(f("stations"));
            let gaps: Option<Vec<LabGap>> = match f("labGaps") {
                Value::Undef => None,
                g => Some(read(g, &cx, "labGaps")),
            };
            let plan = SorterPlan::of_list(&sorters, (&pos).into());
            let view = PowerView {
                pos: (&pos).into(),
                row_cy: &row_cy,
                chains: &chains,
                legs: &legs,
                segments: &segments,
                stations: &stations,
                plan: &plan,
                width: num(f("width")),
                height: num(f("height")),
                lab_gaps: gaps.as_deref(),
            };
            let got = power_bands(&graph, &view, ty_of(arg(&v, 1)), &opts_of(arg(&v, 2)));
            lonely += usize::from(!got.lonely.is_empty());
            unreach += usize::from(got.unreachable > 0.0);
            t.check(
                || format!("{case} 第 {} 次", golden::to_text(v.get("i").expect("i"))),
                out(&v),
                &got.to_v(&cx),
            );
        }
    }
    assert!(
        lonely > 100 && unreach > 50,
        "route() 里落单的太少（{lonely} 次有落单、{unreach} 次够不着）：重跑 node {CAPTURE}"
    );
    // 直接调的：route() 标准答案的布局，两种设施 × 几种选项（站照布局里的）
    let mut lay = Layouts::new();
    for v in direct_calls("powerBands") {
        let (graph, l): (&Graph, &Layout) = lay.get(file(&v));
        let stations: Vec<[f64; 2]> = l.stations.iter().map(|s| [s.x, s.y]).collect();
        let plan = SorterPlan::of_list(&l.sorter_list, (&l.pos).into());
        let view = PowerView {
            pos: (&l.pos).into(),
            row_cy: &l.row_cy,
            chains: &l.chains,
            legs: &l.legs,
            segments: &l.segments,
            stations: &stations,
            plan: &plan,
            width: l.width,
            height: l.height,
            lab_gaps: l.lab_gaps.as_deref(),
        };
        let got = power_bands(graph, &view, ty_of(arg(&v, 0)), &opts_of(arg(&v, 1)));
        t.check(
            || {
                format!(
                    "{} {} {}",
                    file(&v),
                    golden::to_text(arg(&v, 0)),
                    golden::to_text(arg(&v, 1))
                )
            },
            out(&v),
            &got.to_v(&graph.cx()),
        );
    }
    t.finish("powerBands", 1100, CAPTURE);
}

/// occupancy：powerBands 看的那份位图逐格比、目标逐个比（route() 标准答案的布局 × 两种设施 × 几种选项，另有一组多加几座站）
#[test]
fn occupancy_same_as_js() {
    let mut t = Tally::default();
    let mut lay = Layouts::new();
    for v in direct_calls("occupancy") {
        let (graph, l): (&Graph, &Layout) = lay.get(file(&v));
        let mut stations: Vec<[f64; 2]> = l.stations.iter().map(|s| [s.x, s.y]).collect();
        stations.extend(station_points(arg(&v, 2)));
        let plan = SorterPlan::of_list(&l.sorter_list, (&l.pos).into());
        let view = PowerView {
            pos: (&l.pos).into(),
            row_cy: &l.row_cy,
            chains: &l.chains,
            legs: &l.legs,
            segments: &l.segments,
            stations: &stations,
            plan: &plan,
            width: l.width,
            height: l.height,
            lab_gaps: l.lab_gaps.as_deref(),
        };
        let o = occupancy(
            graph,
            &view,
            data::ItemId(num(arg(&v, 0)) as u32),
            &opts_of(arg(&v, 1)),
        );
        let cx = graph.cx();
        let got = rec([
            (
                "cells",
                Value::Arr(o.cells.iter().map(|c| nums(*c)).collect()),
            ),
            (
                "targets",
                Value::Arr(o.targets.iter().map(|x| x.to_v(&cx)).collect()),
            ),
        ]);
        t.check(
            || format!("{} {}", file(&v), golden::to_text(v.get("in").expect("in"))),
            out(&v),
            &got,
        );
    }
    t.finish("occupancy（powerBands 的位图和目标）", 300, DIRECT);
}

/// PowerOpts::of_route（score.js、powerholes.js 拼的 { ...opt.powerOptions, maxWidth, maxHeight }）和 route() 里抓到的那份读出来一样
#[test]
fn power_opts_of_route() {
    let root = golden::require("calls/misc/route", CAPTURE);
    let variants = golden::load(&root.join("variants.json"));
    let mut n = 0;
    for (case, calls) in route_calls("plan_power.js_powerBands") {
        // 这条线给 route() 的选项：底线的 route-options.json，变体再盖上换的那几项
        let (base, patch) = match variants.get(&case) {
            Some(x) => (
                x.get("base")
                    .and_then(Value::as_str)
                    .expect("base")
                    .to_string(),
                x.get("options").and_then(Value::as_obj).cloned(),
            ),
            None => (case.clone(), None),
        };
        let mut ro = golden::load(&golden::route::dir().join(&base).join("route-options.json"));
        if let (Value::Obj(m), Some(p)) = (&mut ro, patch) {
            for (k, x) in p {
                m.insert(k, x);
            }
        }
        let opt = RouteOptions::from_v(&ro, &Cx::default())
            .unwrap_or_else(|e| panic!("{case} 的选项：{e}"))
            .resolve();
        let ours = PowerOpts::of_route(&opt).unwrap_or_else(|e| panic!("{case}：{e}"));
        for v in calls.iter().take(3) {
            assert_eq!(
                ours,
                opts_of(arg(v, 2)),
                "{case}：of_route 和抓到的选项不一样"
            );
            n += 1;
        }
    }
    assert!(n > 50, "只比了 {n} 次");
    eprintln!("PowerOpts::of_route：{n} 次一样");
}

/// A broken seam leg has no cells and must not occupy the ordinary ground port.
/// Both entry and exit legs distinguish the old mark implementation from JS.
#[test]
fn broken_seam_does_not_mark_ground_port() {
    let graph = Graph {
        groups: vec![],
        by_id: IndexMap::default(),
        items: IndexMap::default(),
        target: model::ids::RealItem(1001),
        row_side: None,
        row_phases: None,
        row_tower: None,
    };
    let pos: IndexMap<String, Pos> = IndexMap::default();
    let plan = SorterPlan::of_list(&[], (&pos).into());
    for kind in ["in", "out"] {
        let endpoint = if kind == "in" {
            "\"to\":0"
        } else {
            "\"from\":0"
        };
        let parse_leg = |seam: &str| {
            let raw = golden::parse(&format!(
                r#"{{"kind":"{kind}",{endpoint},"edge":7,"py":9,"itemId":1001,"rate":1,"id":0,"cells":[],"shadow":[],"level":1,"broken":true{seam}}}"#
            )).unwrap();
            Leg::from_v(&raw, &graph.cx()).unwrap()
        };
        let ordinary = parse_leg("");
        assert_eq!(parse_leg(r#","seam":null"#), ordinary);
        let chain = Chain::from_v(
            &golden::parse(r#"{"itemId":1001,"parts":[{"leg":0}]}"#).unwrap(),
            &graph.cx(),
        )
        .unwrap();
        // 也覆盖直接构造的 Leg，不依赖读取时已把 null 归为 None。
        for (seam, ground) in [
            (None, true),
            (Some(Value::Null), true),
            (Some(Value::Bool(true)), false),
            (Some(Value::Num(0.0)), false),
        ] {
            let mut leg = ordinary.clone();
            leg.seam = seam.clone();
            let legs = [leg];
            let chains = [chain.clone()];
            let view = PowerView {
                pos: (&pos).into(),
                row_cy: &[],
                chains: &chains,
                legs: &legs,
                segments: &[],
                stations: &[],
                plan: &plan,
                width: 20.0,
                height: 20.0,
                lab_gaps: None,
            };
            let got = occupancy(&graph, &view, data::SUBSTATION, &PowerOpts::default());
            let expected = if ground { vec![[7.0, 9.0]] } else { vec![] };
            assert_eq!(got.cells, expected, "{kind} seam={seam:?}");
        }
    }
}
