//! plan/avoid.js 对 JS：avoidClash 返回的闭包每被问一次都记了 (x, y, 挡没挡)。直接调的在网格上问（dump-misc.mjs）；
//! route() 里的是 capture-misc.mjs 给几条线加了块外的站，holes.js（估站位）和 layout/ports.js（靠左侧的站列）真问的
mod common;

use common::*;
use golden::Value;
use model::options::{AvoidStation, StationType};
use plan::avoid::avoid_clash;

/// 块外的站：JS 里不写 type 当星际站
fn avoid_list(v: &Value) -> Vec<AvoidStation> {
    v.as_arr()
        .expect("avoid 要是数组")
        .iter()
        .map(|p| AvoidStation {
            x: num(p.get("x").expect("x")),
            y: num(p.get("y").expect("y")),
            kind: match p.get("type").and_then(Value::as_str) {
                Some("pls") => StationType::Pls,
                Some("ils") | None => StationType::Ils,
                Some(s) => panic!("不认识的站 {s}"),
            },
        })
        .collect()
}

fn station_type(v: &Value) -> Option<StationType> {
    match v {
        Value::Undef | Value::Null => None,
        _ => Some(StationType::parse(v.as_str().expect("type 是字符串")).expect("pls 或 ils")),
    }
}

fn check_all(t: &mut Tally, label: &str, calls: &[Value]) -> usize {
    let mut asked = 0;
    for v in calls {
        let f = avoid_clash(
            &avoid_list(arg(v, 0)),
            station_type(arg(v, 1)),
            num(arg(v, 2)),
        );
        for q in v.get("q").and_then(Value::as_arr).expect("q") {
            let q = q.as_arr().expect("[x, y, 挡没挡]");
            let (x, y) = (num(&q[0]), num(&q[1]));
            asked += 1;
            t.check(
                || format!("{label}：{} 问 ({x}, {y})", golden::to_text(arg(v, 0))),
                &q[2],
                &Value::Bool(f.hits(x, y)),
            );
        }
    }
    asked
}

#[test]
fn every_export_covered() {
    let missing: Vec<String> = exports("plan/avoid.js")
        .into_iter()
        .filter(|e| e != "avoidClash")
        .collect();
    assert!(missing.is_empty(), "avoid.js 有没对拍的导出：{missing:?}");
}

#[test]
fn avoid_clash_same_as_js() {
    let mut t = Tally::default();
    check_all(&mut t, "直接调", &direct_calls("avoidClash"));
    let mut route_asked = 0;
    let mut cases = 0;
    for (case, calls) in route_calls("plan_avoid.js_avoidClash") {
        route_asked += check_all(&mut t, &case, &calls);
        cases += 1;
    }
    assert!(
        cases >= 2 && route_asked > 50,
        "route() 里抓的块外的站太少（{cases} 条线、{route_asked} 问）：重跑 node {CAPTURE}"
    );
    t.finish("avoidClash 的闭包", 50_000, DIRECT);
}
