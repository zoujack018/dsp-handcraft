//! plan/layout/shared.js 整个文件对 JS：常数、每个导出函数的密集直接调用（dump-misc.mjs），
//! 加上 route() 里抓的 lankyHardOn、stationItemCap、reservedSlots、keepFreeSlot、portRays（capture-misc.mjs）
mod common;

use common::*;
use golden::Value;
use model::conv::Cx;
use model::layout::Port;
use model::options::{Opt, RouteOptions, StationSlots};
use plan::shared::*;

/// JS 的 slots 参数：null、undefined 是 None
fn slots_of(v: &Value) -> Option<StationSlots> {
    match v {
        Value::Undef | Value::Null => None,
        _ => Some(read(v, &Cx::default(), "slots")),
    }
}

fn b(x: bool) -> Value {
    Value::Bool(x)
}

#[test]
fn consts_same_as_js() {
    let c = consts();
    let m = c
        .get("consts")
        .and_then(|x| x.get("plan/layout/shared.js"))
        .expect("consts.json 里没有 shared.js");
    let mut t = Tally::default();
    for (k, got) in [
        ("TOL", TOL),
        ("LANKY_RATIO", LANKY_RATIO),
        ("LANKY_FREE_LONG", LANKY_FREE_LONG),
        ("STATION_SIZE", STATION_SIZE),
        ("TRUNK", TRUNK),
        ("STATION_COLS", STATION_COLS),
        ("STATION_SLOTS", STATION_SLOTS),
        ("WARPER", WARPER.0 as f64),
        ("CH_PITCH", CH_PITCH),
    ] {
        t.check(|| k.to_string(), m.get(k).expect(k), &Value::Num(got));
    }
    // TRACK_PERMS：JS 是 {0: [[]], 1: …, 4: …}
    let perms = m.get("TRACK_PERMS").expect("TRACK_PERMS");
    for n in 0..=4 {
        let got = Value::Arr(
            track_perms(n)
                .iter()
                .map(|p| nums(p.iter().map(|&x| x as f64)))
                .collect(),
        );
        t.check(
            || format!("TRACK_PERMS[{n}]"),
            perms.get(&n.to_string()).expect("TRACK_PERMS 的键"),
            &got,
        );
    }
    assert_eq!(
        perms.as_obj().map(|o| o.len()),
        Some(5),
        "TRACK_PERMS 只有 0~4"
    );
    t.finish("shared.js 的常数", 14, DIRECT);
}

#[test]
fn every_export_covered() {
    // 常数在 consts_same_as_js，函数在下面各项（WARPER 是 gamedata 的旧路径）
    let tested = [
        "CH_PITCH",
        "LANKY_FREE_LONG",
        "LANKY_RATIO",
        "STATION_COLS",
        "STATION_SIZE",
        "STATION_SLOTS",
        "TOL",
        "TRACK_PERMS",
        "TRUNK",
        "WARPER",
        "gapEnd",
        "gk",
        "isLanky",
        "keepFreeSlot",
        "lankyHardOn",
        "lankyWidth",
        "line",
        "permutations",
        "portRays",
        "reservedSlots",
        "stationItemCap",
        "zoneEw",
        "westEdgeItems",
        "westFreeItems",
    ];
    let missing: Vec<String> = exports("plan/layout/shared.js")
        .into_iter()
        .filter(|e| !tested.contains(&e.as_str()))
        .collect();
    assert!(missing.is_empty(), "shared.js 有没对拍的导出：{missing:?}");
}

#[test]
fn small_functions_same_as_js() {
    let mut t = Tally::default();
    for v in direct_calls("isLanky") {
        t.check(
            || golden::to_text(&v),
            out(&v),
            &b(is_lanky(num(arg(&v, 0)), num(arg(&v, 1)))),
        );
    }
    t.finish("isLanky", 1000, DIRECT);

    let mut t = Tally::default();
    for v in direct_calls("lankyWidth") {
        t.check(
            || golden::to_text(&v),
            out(&v),
            &b(lanky_width(num(arg(&v, 0)), num(arg(&v, 1)))),
        );
    }
    t.finish("lankyWidth", 5000, DIRECT);

    // lankyHardOn：直接调的是调用方给的选项（place.js 那样，键可以没有）
    let mut t = Tally::default();
    for v in direct_calls("lankyHardOn") {
        let o = match arg(&v, 0) {
            Value::Undef => None,
            x => Some(read::<RouteOptions>(x, &Cx::default(), "选项")),
        };
        t.check(
            || golden::to_text(&v),
            out(&v),
            &b(lanky_hard_on_given(o.as_ref())),
        );
    }
    // route() 里的是合好的 opt（score.js）
    for (case, calls) in route_calls("plan_layout_shared.js_lankyHardOn") {
        for v in calls {
            let o: Opt = read(arg(&v, 0), &Cx::default(), "opt");
            t.check(
                || {
                    format!(
                        "{case} {}",
                        v.get("i").map(golden::to_text).unwrap_or_default()
                    )
                },
                out(&v),
                &b(lanky_hard_on(&o)),
            );
        }
    }
    t.finish("lankyHardOn", 1000, DIRECT);

    let mut t = Tally::default();
    for v in direct_calls("gk") {
        t.check(
            || golden::to_text(&v),
            out(&v),
            &Value::Num(gk(num(arg(&v, 0)), num(arg(&v, 1))) as f64),
        );
    }
    t.finish("gk", 1000, DIRECT);

    let mut t = Tally::default();
    for v in direct_calls("line") {
        t.check(
            || golden::to_text(&v),
            out(&v),
            &nums(line(num(arg(&v, 0)), num(arg(&v, 1)))),
        );
    }
    t.finish("line", 300, DIRECT);

    let mut t = Tally::default();
    for v in direct_calls("permutations") {
        let a: Vec<Value> = arg(&v, 0).as_arr().expect("数组").to_vec();
        let got = Value::Arr(permutations(&a).into_iter().map(Value::Arr).collect());
        t.check(|| golden::to_text(&v), out(&v), &got);
    }
    t.finish("permutations", 8, DIRECT);
}

/// stationItemCap、reservedSlots、keepFreeSlot：直接调的加 route() 里抓的（holes.js、ports.js 调）
#[test]
fn station_slots_same_as_js() {
    let route = |name: &str| {
        route_calls(name)
            .into_iter()
            .flat_map(|(_, c)| c)
            .collect::<Vec<_>>()
    };
    let mut t = Tally::default();
    for v in direct_calls("stationItemCap")
        .into_iter()
        .chain(route("plan_layout_shared.js_stationItemCap"))
    {
        t.check(
            || golden::to_text(&v),
            out(&v),
            &Value::Num(station_item_cap(slots_of(arg(&v, 0)).as_ref())),
        );
    }
    t.finish("stationItemCap", 500, CAPTURE);

    let mut t = Tally::default();
    for v in direct_calls("reservedSlots")
        .into_iter()
        .chain(route("plan_layout_shared.js_reservedSlots"))
    {
        t.check(
            || golden::to_text(&v),
            out(&v),
            &Value::Num(reserved_slots(slots_of(arg(&v, 0)).as_ref())),
        );
    }
    t.finish("reservedSlots", 300, CAPTURE);

    // keepFreeSlot：组里的东西原样当 Value 挪；原地改的 groups 和返回值都比
    let mut t = Tally::default();
    let mut moved = 0;
    for v in direct_calls("keepFreeSlot")
        .into_iter()
        .chain(route("plan_layout_shared.js_keepFreeSlot"))
    {
        let mut groups: Vec<Vec<Value>> = arg(&v, 0)
            .as_arr()
            .expect("groups")
            .iter()
            .map(|g| g.as_arr().expect("组").to_vec())
            .collect();
        let before = groups.len();
        keep_free_slot(&mut groups, slots_of(arg(&v, 1)).as_ref());
        moved += usize::from(groups.len() != before);
        let got = Value::Arr(groups.into_iter().map(Value::Arr).collect());
        t.check(
            || format!("{}（改后）", golden::to_text(&v)),
            after(&v, 0),
            &got,
        );
        t.check(|| format!("{}（返回）", golden::to_text(&v)), out(&v), &got);
    }
    assert!(moved > 10, "keepFreeSlot 挪过的只有 {moved} 次");
    t.finish("keepFreeSlot", 1000, CAPTURE);
}

/// portRays：手写的口、route() 标准答案里的布局、route() 里抓的（elevation.js 调）
#[test]
fn port_rays_same_as_js() {
    let mut t = Tally::default();
    let rays = |ps: &[Port], w: f64| Value::Arr(port_rays(ps, w).into_iter().map(nums).collect());
    let mut lay = Layouts::new();
    for v in direct_calls("portRays") {
        let got = match v.get("file") {
            Some(_) => {
                let (_, l) = lay.get(file(&v));
                rays(&l.ports, l.width)
            }
            None => {
                let l = arg(&v, 0);
                let ports: Vec<Port> =
                    read(l.get("ports").expect("ports"), &Cx::default(), "ports");
                rays(&ports, num(l.get("width").expect("width")))
            }
        };
        t.check(|| golden::to_text(arg(&v, 0)), out(&v), &got);
    }
    for (case, calls) in route_calls("plan_layout_shared.js_portRays") {
        for v in calls {
            let l = arg(&v, 0);
            let ports: Vec<Port> = read(l.get("ports").expect("ports"), &Cx::default(), "ports");
            t.check(
                || format!("{case} 第 {} 次", golden::to_text(v.get("i").expect("i"))),
                out(&v),
                &rays(&ports, num(l.get("width").expect("width"))),
            );
        }
    }
    t.finish("portRays", 90, DIRECT);
}

/// zoneEw、gapEnd：route() 标准答案里的每份布局
#[test]
fn layout_readers_same_as_js() {
    let mut lay = Layouts::new();
    let mut t = Tally::default();
    for v in direct_calls("zoneEw") {
        let (g, l) = lay.get(file(&v));
        t.check(
            || file(&v).to_string(),
            out(&v),
            &zone_ew(g, &l.pos).map_or(Value::Null, Value::Num),
        );
    }
    t.finish("zoneEw", 300, DIRECT);

    let mut t = Tally::default();
    for v in direct_calls("gapEnd") {
        let (_, l) = lay.get(file(&v));
        let k = num(arg(&v, 0)) as usize;
        let e = gap_end(l.lab_gaps.as_deref().expect("有 labGaps"), &l.legs[k]);
        let got = rec([
            ("x", Value::Num(e.x)),
            ("y", Value::Num(e.y)),
            ("dx", Value::Num(e.dx)),
            ("dy", Value::Num(e.dy)),
        ]);
        t.check(|| format!("{} 第 {k} 段", file(&v)), out(&v), &got);
    }
    t.finish("gapEnd", 20, DIRECT);
}

#[test]
fn cross_item_sets_same_as_js() {
    for (name, fun) in [
        (
            "westEdgeItems",
            west_edge_items as fn(&Opt) -> Option<Vec<model::ids::RealItem>>,
        ),
        (
            "westFreeItems",
            west_free_items as fn(&Opt) -> Option<Vec<model::ids::RealItem>>,
        ),
    ] {
        let mut t = Tally::default();
        for v in direct_calls(name) {
            let o: RouteOptions = read(arg(&v, 0), &Cx::default(), "选项");
            let got = fun(&o.resolve()).map_or(Value::Null, |xs| {
                Value::Set(xs.iter().map(|it| Value::Num(it.0 as f64)).collect())
            });
            t.check(|| golden::to_text(&v), out(&v), &got);
        }
        t.finish(name, 10, DIRECT);
    }
}
