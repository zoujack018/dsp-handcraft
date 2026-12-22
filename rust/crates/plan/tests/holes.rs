//! plan/holes.js 对 JS：route() 里抓的 stationHoles（score.js 调）、stationGroups（stationHoles 调）（capture-misc.mjs，边缘放站的几条线
//! 和加了块外的站、不接站的物品、翘曲器和增产剂空格的变体），加上直接调的：手写的口分组、route() 标准答案的布局换几种选项估站位（dump-misc.mjs）
mod common;

use common::*;
use golden::fast::IndexMap;
use golden::Value;
use model::conv::{Cx, ToV};
use model::graph::Graph;
use model::ids::RealItem;
use model::layout::{Layout, Leg, Port, Pos, Segment, Sorter};
use model::options::{AvoidStation, StationSlots, StationType};
use plan::holes::*;
use plan::sorters::SorterPlan;

fn slots_of(v: &Value) -> Option<StationSlots> {
    match v {
        Value::Undef | Value::Null => None,
        _ => Some(read(v, &Cx::default(), "slots")),
    }
}

/// stationGroups 的结果写成 JS 的样子：[[{itemId, ports: [口…]}…]…]
fn groups_v(gs: &[Vec<GroupItem>], cx: &Cx) -> Value {
    Value::Arr(
        gs.iter()
            .map(|g| {
                Value::Arr(
                    g.iter()
                        .map(|it| {
                            rec([
                                ("itemId", Value::Num(it.item_id.0 as f64)),
                                (
                                    "ports",
                                    Value::Arr(it.ports.iter().map(|p| p.to_v(cx)).collect()),
                                ),
                            ])
                        })
                        .collect(),
                )
            })
            .collect(),
    )
}

fn axis_of(v: &Value) -> Axis {
    match v.as_str() {
        None => {
            assert!(matches!(v, Value::Undef), "axis 要是 'x'、'y' 或不给");
            Axis::X
        }
        Some("x") => Axis::X,
        Some("y") => Axis::Y,
        Some(s) => panic!("axis {s}"),
    }
}

#[test]
fn every_export_covered() {
    let missing: Vec<String> = exports("plan/holes.js")
        .into_iter()
        .filter(|e| e != "stationGroups" && e != "stationHoles")
        .collect();
    assert!(missing.is_empty(), "holes.js 有没对拍的导出：{missing:?}");
}

#[test]
fn station_groups_same_as_js() {
    let mut t = Tally::default();
    let cx = Cx::default();
    let mut check = |v: &Value, label: &dyn Fn() -> String| {
        let ports: Vec<Port> = read(arg(v, 0), &cx, "ports");
        let refs: Vec<&Port> = ports.iter().collect();
        let gs = station_groups(&refs, axis_of(arg(v, 1)), slots_of(arg(v, 2)).as_ref());
        t.check(label, out(v), &groups_v(&gs, &cx));
    };
    for v in direct_calls("stationGroups") {
        check(&v, &|| golden::to_text(&v));
    }
    for (case, calls) in route_calls("plan_holes.js_stationGroups") {
        for v in calls {
            check(&v, &|| {
                format!("{case} 第 {} 次", golden::to_text(v.get("i").expect("i")))
            });
        }
    }
    t.finish("stationGroups", 600, CAPTURE);
}

/// stationHoles 的选项（JS 的对象：没给的键按默认）
fn hole_opts<'a>(
    v: &Value,
    slots: &'a Option<StationSlots>,
    avoid: &'a Option<Vec<AvoidStation>>,
    west: &'a Option<Vec<RealItem>>,
) -> HoleOpts<'a> {
    let d = HoleOpts::default();
    HoleOpts {
        pad: v.get("pad").map_or(d.pad, num),
        dist_weight: v.get("distWeight").map_or(d.dist_weight, num),
        slots: slots.as_ref(),
        avoid: avoid.as_deref(),
        ty: match v.get("type") {
            None | Some(Value::Undef) => None,
            Some(s) => Some(StationType::parse(s.as_str().expect("type")).expect("pls 或 ils")),
        },
        west: west.as_deref(),
    }
}

/// 块外的站（JS 不写 type 当星际站）
fn avoid_of(v: Option<&Value>) -> Option<Vec<AvoidStation>> {
    let a = v?.as_arr()?;
    Some(
        a.iter()
            .map(|p| AvoidStation {
                x: num(p.get("x").expect("x")),
                y: num(p.get("y").expect("y")),
                kind: match p.get("type").and_then(Value::as_str) {
                    Some("pls") => StationType::Pls,
                    _ => StationType::Ils,
                },
            })
            .collect(),
    )
}

fn west_of(v: Option<&Value>) -> Option<Vec<RealItem>> {
    v.and_then(Value::as_arr)
        .map(|a| a.iter().map(|x| RealItem(num(x) as u32)).collect())
}

fn holes_of(graph: &Graph, l: &HoleView, o: &Value) -> Value {
    let slots = slots_of(o.get("slots").unwrap_or(&Value::Undef));
    let avoid = avoid_of(o.get("avoid"));
    let west = west_of(o.get("west"));
    station_holes(graph, l, &hole_opts(o, &slots, &avoid, &west)).to_v(&graph.cx())
}

#[test]
fn station_holes_same_as_js() {
    let mut t = Tally::default();
    let mut failed = 0;
    for (case, calls) in route_calls("plan_holes.js_stationHoles") {
        let graph = route_graph(&case);
        let cx = graph.cx();
        for v in calls {
            let l = arg(&v, 0);
            let f = |k: &str| l.get(k).unwrap_or_else(|| panic!("布局缺 {k}"));
            let pos: IndexMap<String, Pos> = read(f("pos"), &cx, "pos");
            let row_cy: Vec<f64> = read(f("rowCy"), &cx, "rowCy");
            let segments: Vec<Segment> = read(f("segments"), &cx, "segments");
            let legs: Vec<Leg> = read(f("legs"), &cx, "legs");
            let ports: Vec<Port> = read(f("ports"), &cx, "ports");
            let sorters: Vec<Sorter> = read(f("sorterList"), &cx, "sorterList");
            let plan = SorterPlan::of_list(&sorters, (&pos).into());
            let view = HoleView {
                pos: (&pos).into(),
                row_cy: &row_cy,
                segments: &segments,
                legs: &legs,
                ports: &ports,
                plan: &plan,
                width: num(f("width")),
                height: num(f("height")),
            };
            let got = holes_of(&graph, &view, arg(&v, 1));
            failed += usize::from(num(out(&v).get("cost").expect("cost")) == 1e6);
            t.check(
                || format!("{case} 第 {} 次", golden::to_text(v.get("i").expect("i"))),
                out(&v),
                &got,
            );
        }
    }
    assert!(failed > 0, "放不下站的那条路没碰到");
    // 直接调的：route() 标准答案的布局（同 score.js 传的那几样）换几种选项
    let mut lay = Layouts::new();
    for v in direct_calls("stationHoles") {
        let (graph, l): (&Graph, &Layout) = lay.get(file(&v));
        let plan = SorterPlan::of_list(&l.sorter_list, (&l.pos).into());
        let view = HoleView {
            pos: (&l.pos).into(),
            row_cy: &l.row_cy,
            segments: &l.segments,
            legs: &l.legs,
            ports: &l.ports,
            plan: &plan,
            width: l.width,
            height: l.height,
        };
        let got = holes_of(graph, &view, arg(&v, 0));
        t.check(
            || format!("{} {}", file(&v), golden::to_text(arg(&v, 0))),
            out(&v),
            &got,
        );
    }
    t.finish("stationHoles", 500, CAPTURE);
}
