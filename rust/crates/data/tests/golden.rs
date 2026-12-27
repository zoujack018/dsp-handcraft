//! 和 JS 对拍：常数、函数在密集输入上的结果、addGameData 的场景，逐位一样（标准答案：node tools/rust/dump-data.mjs）

mod common;

use std::collections::BTreeSet;
use std::sync::OnceLock;

use common::js;
use common::*;
use data::rules::{belts, coater, geometry, piler, power, sorter, station};
use data::*;
use indexmap::IndexMap;
use serde_json::Value;

fn calls() -> &'static Vec<Value> {
    static CALLS: OnceLock<Vec<Value>> = OnceLock::new();
    CALLS.get_or_init(|| match load("calls.json") {
        Value::Array(a) => a,
        _ => panic!("calls.json 不是数组"),
    })
}

fn gd() -> &'static GameData {
    static GD: OnceLock<GameData> = OnceLock::new();
    GD.get_or_init(GameData::vanilla)
}

fn res(r: Result<Value, DataError>) -> Value {
    r.unwrap_or_else(throw)
}

fn id(v: &Value) -> ItemId {
    ItemId(uint(v))
}

fn key(v: &Value) -> LatZoneKey {
    LatZoneKey::parse(v.as_str().expect("纬度区 key")).expect("认识的纬度区")
}

/// factory(id, latitude, zone) 的参数（latitude 不是 'high' 都按赤道，zone 是 null / undefined 时不按纬度区）
fn factory_of<'a>(gd: &'a GameData, a: &[Value]) -> Result<&'a Factory, DataError> {
    let lat = if a.get(1).and_then(|v| v.as_str()) == Some("high") {
        Latitude::High
    } else {
        Latitude::Equator
    };
    let zone = a
        .get(2)
        .and_then(|v| v.as_str())
        .map(|s| LatZoneKey::parse(s).expect("纬度区"));
    gd.factory(id(&a[0]), lat, zone)
}

/// 组对象 g 的说明 → GroupGeo（同 dump-data.mjs 的 gOf）
fn group(gd: &GameData, spec: &Value) -> GroupGeo {
    if let Some(fs) = spec.get("factory") {
        let mut g = GroupGeo::raw_factory(factory_of(gd, fs.as_array().unwrap()).unwrap());
        for (k, v) in spec
            .get("set")
            .and_then(|s| s.as_object())
            .into_iter()
            .flatten()
        {
            let x = opt(Some(v));
            match k.as_str() {
                "levels" => g.levels = x,
                "latEw" => g.lat_ew = x,
                "levelZ" => g.level_z = x,
                "factoryId" => g.factory_id = x.map(|x| ItemId(x as u32)),
                "bodyWidth" => g.body_width = x,
                "bodyBelow" => g.body_below = x,
                "bodyAbove" => g.body_above = x,
                _ => panic!("组的说明里不认识 {k}"),
            }
        }
        g
    } else {
        let lit = spec["lit"].as_object().unwrap();
        GroupGeo {
            kind: lit
                .get("kind")
                .and_then(|k| k.as_str())
                .map(|k| FactoryKind::parse(k).unwrap()),
            factory_id: lit.get("factoryId").map(id),
            levels: opt(lit.get("levels")),
            level_z: opt(lit.get("levelZ")),
            lat_ew: opt(lit.get("latEw")),
            body_width: opt(lit.get("bodyWidth")),
            body_below: opt(lit.get("bodyBelow")),
            body_above: opt(lit.get("bodyAbove")),
        }
    }
}

/// widestEW 的 zone 说明：key、{ free: key }、{ cross: [两档], side }
fn zone_of(spec: &Value) -> Zone {
    if spec.is_string() {
        return lat_zone(key(spec));
    }
    if let Some(k) = spec.get("free") {
        return free_zone(key(k)).unwrap();
    }
    let ks: Vec<LatZoneKey> = spec["cross"].as_array().unwrap().iter().map(key).collect();
    let c = cross_bands(&ks).unwrap();
    if spec["side"] == "south" {
        c.south
    } else {
        c.north
    }
}

fn rect_of(v: &Value) -> geometry::Rect {
    geometry::Rect {
        x: fnum(&v["x"]),
        y: fnum(&v["y"]),
        w: fnum(&v["w"]),
        h: fnum(&v["h"]),
    }
}

fn sides_of(v: &Value) -> Sides {
    Sides {
        left: fnum(&v["left"]),
        right: fnum(&v["right"]),
        below: fnum(&v["below"]),
        above: fnum(&v["above"]),
    }
}

/// 跑一次调用，结果写成 JS 的形状
fn run(gd: &GameData, f: &str, a: &[Value]) -> Value {
    let n = |i: usize| fnum(&a[i]);
    match f {
        "gamedata.normName" => string(&norm_name(a[0].as_str().unwrap())),
        "gamedata.item" => match &a[0] {
            Value::String(s) => res(gd.item_by_name(s).map(js::item)),
            v => res(gd.item(id(v)).map(js::item)),
        },
        "gamedata.recipe" => match &a[0] {
            Value::String(s) => res(gd.recipe_by_name(s).map(js::recipe)),
            v => res(gd.recipe(RecipeId(uint(v))).map(js::recipe)),
        },
        "gamedata.recipesProducing" => arr(gd.producer_ids(id(&a[0])).iter().map(|r| int(r.0))),
        "gamedata.defaultRecipe" => gd
            .default_recipe(id(&a[0]))
            .map_or(Value::Null, |r| int(r.id.0)),
        "gamedata.recipeChoices" => arr(gd.recipe_choices(id(&a[0])).iter().map(|r| int(r.id.0))),
        "gamedata.hasHighLatitude" => boolean(has_high_latitude(id(&a[0]))),
        "gamedata.gameReach" => game_reach(id(&a[0]))
            .as_ref()
            .map_or(Value::Null, js::reach),
        "gamedata.latReach" => lat_reach(id(&a[0]), &lat_zone(key(&a[1])))
            .as_ref()
            .map_or(Value::Null, js::lat_reach),
        "gamedata.plannable" => boolean(plannable(RecipeId(uint(&a[0])), id(&a[1]))),
        "gamedata.factory" => res(factory_of(gd, a).map(js::factory)),
        "gamedata.slotPoint" => {
            let f = factory_of(gd, a[0]["factory"].as_array().unwrap()).unwrap();
            let side = if a[1] == "bottom" {
                Side::Bottom
            } else {
                Side::Top
            };
            js::slot_point(&slot_point(f, side, n(2)))
        }
        "gamedata.powerHugs" => boolean(power_hugs(id(&a[0]), &group(gd, &a[1]))),
        "gamedata.substationPad" => js::substation_pad(&substation_pad(&group(gd, &a[0]))),
        "gamedata.zonePowerPad" => zone_power_pad(id(&a[0]), &group(gd, &a[1]))
            .as_ref()
            .map_or(Value::Null, js::zone_pad),
        "gamedata.narrowestEW" => num(narrowest_ew(n(0))),
        "gamedata.latZone" => res(lat_zone_named(a[0].as_str().unwrap()).map(|z| js::zone(&z))),
        "gamedata.freeZone" => res(free_zone_named(a[0].as_str().unwrap()).map(|z| js::zone(&z))),
        "gamedata.crossBands" => {
            let ks: Vec<LatZoneKey> = a[0].as_array().unwrap().iter().map(key).collect();
            cross_bands(&ks).as_ref().map_or(Value::Null, js::cross)
        }
        "gamedata.widestEW" => num(widest_ew(&zone_of(&a[0]), n(1))),
        "gamedata.labSide" => {
            // 不给区（null、undefined）按赤道；别的是 key 或 widestEW 那种说明
            let z = (!a[0].is_null() && !is_undef(&a[0])).then(|| zone_of(&a[0]));
            let r = lab_side(z.as_ref());
            obj([("off", num(r.off)), ("reach", num(r.reach))])
        }
        "gamedata.faceTooClose" => boolean(face_too_close(n(0), n(1), n(2), n(3))),
        "gamedata.stationSpan" => num(station_span(
            n(0),
            n(1),
            opt(a.get(2)).unwrap_or(STATION_EW_RATIO),
        )),
        "gamedata.stationWorstM" => {
            let bands = if is_undef(&a[3]) {
                LAT_BANDS.to_vec()
            } else {
                lat_zone(key(&a[3])).bands
            };
            js::worst(&station_worst_m(n(0), n(1), n(2), &bands))
        }
        "gamedata.stationEwX" => num(station_ew_x(opt(a.first()).unwrap_or(1.0))),
        "gamedata.diskReach" => js::disk_reach(&disk_reach(opt(a.first()).unwrap_or(1.0))),
        "gamedata.stationEwRatio" => num(station_ew_ratio(opt(a.first()))),
        "gamedata.powerGap" => num(power_gap(id(&a[0]), id(&a[1]))),
        "gamedata.powerApart" => {
            // 第 5 个参数 k：[kx, ky] 或者没给、null（按赤道）
            let k = a
                .get(4)
                .and_then(|v| v.as_array())
                .map(|k| [fnum(&k[0]), fnum(&k[1])]);
            boolean(power_apart(id(&a[0]), id(&a[1]), n(2), n(3), k))
        }
        "gamedata.poleApart" => boolean(pole_apart(
            n(0),
            n(1),
            opt(a.get(2)).unwrap_or(1.0),
            opt(a.get(3)).unwrap_or(1.0),
        )),
        "gamedata.poleFailDeg" => {
            let bands = if a.get(3).is_none_or(is_undef) {
                LAT_BANDS.to_vec()
            } else {
                lat_zone(key(&a[3])).bands
            };
            // 都够时 JS 返回 null
            pole_fail_deg(n(0), n(1), n(2), &bands).map_or(Value::Null, num)
        }
        "gamedata.powerCells" => arr(power_cells(id(&a[0]), n(1), n(2)).iter().map(|c| nums(*c))),
        "gamedata.realItem" => int(real_item(ItemKey(uint(&a[0]))).0),
        "gamedata.baseItem" => int(base_item(ItemKey(uint(&a[0]))).0),
        "gamedata.bodyCells" => {
            let mut out = Vec::new();
            body_cells(id(&a[0]), n(1), n(2), opt(a.get(3)), |gx, gy| {
                out.push(nums([gx, gy]))
            });
            arr(out)
        }
        "rules/belts.slopesCross" => boolean(belts::slopes_cross(n(0), n(1), n(2), n(3))),
        "rules/coater.beltHitsCoater" => boolean(coater::belt_hits_coater(n(0))),
        "rules/coater.coaterYaw" => num(coater::coater_yaw(n(0), n(1))),
        "rules/geometry.yawOf" => {
            // b.yaw?.[0]（null 也按没有）
            let y = a[0]
                .get("yaw")
                .and_then(|y| y.as_array())
                .and_then(|y| y.first())
                .filter(|v| !v.is_null());
            num(geometry::yaw_of(opt(y)))
        }
        "rules/geometry.turnYaw" => {
            let d = a[1].as_array().unwrap();
            nums(geometry::turn_yaw(n(0), [fnum(&d[0]), fnum(&d[1])]))
        }
        "rules/geometry.colliderBox" => {
            res(geometry::collider_box(id(&a[0]), n(1), n(2), n(3)).map(|r| js::rect(&r)))
        }
        "rules/geometry.boxesOverlap" => {
            boolean(geometry::boxes_overlap(&rect_of(&a[0]), &rect_of(&a[1])))
        }
        "rules/geometry.inBox" => boolean(geometry::in_box(&rect_of(&a[0]), n(1), n(2))),
        "rules/piler.beltHitsPiler" => boolean(piler::belt_hits_piler(n(0) as i32, n(1))),
        "rules/power.powerReach" => {
            let ty = power::PowerType::parse(a[0].as_str().unwrap()).unwrap();
            let o = power::ReachOpts {
                cell_m: opt(a[1].get("cellM")),
                cover_margin: opt(a[1].get("coverMargin")),
                link_margin: opt(a[1].get("linkMargin")),
            };
            js::power_reach(&power::power_reach(ty, &o))
        }
        "rules/power.beltHitsPower" => boolean(power::belt_hits_power(id(&a[0]), n(1))),
        "rules/power.inDiskBand" => boolean(power::in_disk_band(n(0))),
        "rules/power.padByYaw" => {
            js::bounds(&power::pad_by_yaw(&rect_of(&a[0]), n(1), &sides_of(&a[2])))
        }
        "rules/station.stationSettings" => {
            let x = (!is_undef(&a[0])).then_some(&a[0]);
            let pls = a[1] == "pls" || a[1] == 2103;
            js::settings(&station::station_settings(x, pls))
        }
        _ => panic!("dump-data.mjs 导出了 {f}，这里还没接上"),
    }
}

/// 各函数的对拍结果：总数、对不上的个数、前几个例子
fn check_calls(only: impl Fn(&str) -> bool) -> IndexMap<String, (usize, usize, Vec<String>)> {
    let gd = gd();
    let mut out: IndexMap<String, (usize, usize, Vec<String>)> = IndexMap::new();
    for c in calls() {
        let f = c["f"].as_str().unwrap();
        if !only(f) {
            continue;
        }
        let a = c["a"].as_array().unwrap();
        let got = run(gd, f, a);
        let e = out.entry(f.to_string()).or_default();
        e.0 += 1;
        if let Some(d) = diff("", &got, &c["r"]) {
            e.1 += 1;
            if e.2.len() < 3 {
                e.2.push(format!(
                    "{f}({})：{d}",
                    a.iter()
                        .map(|v| v.to_string())
                        .collect::<Vec<_>>()
                        .join(", ")
                ));
            }
        }
    }
    out
}

fn report(stats: &IndexMap<String, (usize, usize, Vec<String>)>) -> Vec<String> {
    let mut bad = Vec::new();
    for (f, (n, m, ex)) in stats {
        if *m > 0 {
            bad.push(format!("{f}：{n} 次里 {m} 次对不上\n  {}", ex.join("\n  ")));
        }
    }
    bad
}

#[test]
fn calls_exact() {
    let stats = check_calls(|_| true);
    let total: usize = stats.values().map(|s| s.0).sum();
    let bad = report(&stats);
    assert!(
        bad.is_empty(),
        "和 JS 对不上（共 {total} 次调用）：\n{}",
        bad.join("\n")
    );
    eprintln!("{} 个函数、{total} 次调用逐位一样", stats.len());
}

/// Rust 这边的全部常数，写成 JS 的形状（名字带模块前缀）
fn rust_consts(gd: &GameData) -> Vec<(String, Value)> {
    let g = |k: &str| format!("gamedata.{k}");
    let n = |x: f64| num(x);
    let mut c: Vec<(String, Value)> = vec![
        (
            g("BELT_BALL"),
            obj([("lift", n(BELT_BALL.lift)), ("r", n(BELT_BALL.r))]),
        ),
        (g("BELT_IDS"), js::table(&BELT_IDS, |v| int(v.0))),
        (g("BELT_LINK_M"), n(BELT_LINK_M)),
        (g("BELT_SPEED"), js::table(&BELT_SPEED, |v| n(*v))),
        (
            g("BOX_SLOT"),
            js::table(&BOX_SLOT, |t| js::table(t, |p| nums(*p))),
        ),
        (
            g("BUILDING_BODY"),
            map(BUILDING_BODY_IDS
                .iter()
                .map(|&i| (int(i.0), js::body(&building_body(i).unwrap())))),
        ),
        (g("BYPRODUCT"), int(BYPRODUCT)),
        (g("CELL_M"), n(CELL_M)),
        (
            g("CHEM_TOWER"),
            obj([("x", n(CHEM_TOWER.x)), ("z", n(CHEM_TOWER.z))]),
        ),
        (
            g("DISTRIBUTOR_LIFT"),
            js::table(&DISTRIBUTOR_LIFT, |v| n(*v)),
        ),
        (
            g("EXTRA_MODELS"),
            js::table(&EXTRA_MODELS, |m| arr(m.iter().map(|x| int(*x)))),
        ),
        (g("FLUIDS"), set(FLUIDS.iter().map(|x| int(x.0)))),
        (
            g("FREE_ZONES"),
            obj(FREE_ZONES.iter().map(|(k, d)| {
                (
                    k.as_str(),
                    obj([
                        ("name", string(d.name)),
                        ("from", n(d.from)),
                        ("to", n(d.to)),
                    ]),
                )
            })),
        ),
        (
            g("GAME_BOXES"),
            map(GAME_BOXES
                .iter()
                .map(|(i, b)| (int(i.0), arr(b.iter().map(js::game_box))))),
        ),
        (g("GAME_VERSION"), string(GAME_VERSION)),
        (
            g("ITEMS"),
            map(gd.items().map(|it| (int(it.id.0), js::item(it)))),
        ),
        (
            g("LAB_GAP"),
            obj([("left", int(LAB_GAP.left)), ("right", int(LAB_GAP.right))]),
        ),
        (g("LAT_BANDS"), arr(LAT_BANDS.iter().map(js::band))),
        (
            g("LAT_ZONES"),
            obj(LAT_ZONES.iter().map(|(k, d)| {
                let mut p = vec![
                    ("name", string(d.name)),
                    ("bands", arr(d.bands.iter().map(|b| int(*b as u32)))),
                ];
                if let Some(e) = d.edge {
                    p.push(("edge", n(e)));
                }
                (k.as_str(), obj(p))
            })),
        ),
        (
            g("LAT_ZONE_KEYS"),
            arr(LAT_ZONE_KEYS.iter().map(|k| string(k.as_str()))),
        ),
        (g("LEVEL_M"), n(LEVEL_M)),
        (g("NARROW_EW"), n(NARROW_EW)),
        (g("NO_TECH_MAX_DZ"), n(NO_TECH_MAX_DZ)),
        (g("NO_TECH_SIN"), n(NO_TECH_SIN)),
        (
            g("OVERPASS_IDS"),
            set(OVERPASS_IDS.iter().map(|x| int(x.0))),
        ),
        (g("OVERPASS_Z"), n(OVERPASS_Z)),
        (g("OVERPASS_ZMAX"), n(OVERPASS_ZMAX)),
        (g("OVER_MIN_Z"), js::table(&OVER_MIN_Z, |v| n(*v))),
        (
            g("PILE_SORTER_TECH"),
            arr(PILE_SORTER_TECH.iter().map(|t| {
                obj([
                    ("out", n(t.out)),
                    ("in", n(t.in_)),
                    ("both", boolean(t.both)),
                ])
            })),
        ),
        (g("POWER_OVER_Z"), js::table(&POWER_OVER_Z, |v| n(*v))),
        (g("RAMP_MAX_DZ"), n(RAMP_MAX_DZ)),
        (g("RAMP_STEP"), n(RAMP_STEP)),
        (
            g("RAW_ITEM_IDS"),
            set(gd.raw_item_ids().iter().map(|x| int(x.0))),
        ),
        (
            g("RECIPES"),
            map(gd.recipes().map(|r| (int(r.id.0), js::recipe(r)))),
        ),
        (g("SLOT_DEPTH"), js::table(&SLOT_DEPTH, |v| n(*v))),
        (g("SORTER_FACE_GAP"), n(SORTER_FACE_GAP)),
        (g("SIDE_SLOT"), n(SIDE_SLOT)),
        (g("POLE_M"), n(POLE_M)),
        (g("POLE_PAD"), n(POLE_PAD)),
        (g("ROW_PAD_M"), n(ROW_PAD_M)),
        (g("FACE_EW"), nums(face_ew())),
        (g("SORTER_MAX_TILT"), n(SORTER_MAX_TILT)),
        (g("SORTER_REACH_M"), n(SORTER_REACH_M)),
        (
            g("SPRAY_LEVELS"),
            arr(SPRAY_LEVELS.iter().map(|s| match s {
                None => Value::Null,
                Some(s) => obj([
                    ("level", int(s.level)),
                    ("item", int(s.item.0)),
                    ("name", string(s.name)),
                    ("extra", n(s.extra)),
                    ("speed", n(s.speed)),
                    ("sprays", n(s.sprays)),
                ]),
            })),
        ),
        (g("STATION_CLEAR"), n(STATION_CLEAR)),
        (
            g("STATION_EW"),
            obj([("x", n(STATION_EW.x)), ("y", n(STATION_EW.y))]),
        ),
        (g("STATION_EW_RATIO"), n(STATION_EW_RATIO)),
        (g("STATION_GAP"), n(STATION_GAP)),
        (g("STATION_GAP_PLS"), n(STATION_GAP_PLS)),
        (g("STATION_HALF"), n(STATION_HALF)),
        (g("STATION_M"), n(STATION_M)),
        (g("STATION_PLS_M"), n(STATION_PLS_M)),
        (g("STATION_PORT_M"), n(STATION_PORT_M)),
        (g("STEEP_DZ"), n(STEEP_DZ)),
        (
            g("STORE_BODY"),
            js::table(&STORE_BODY, |b| {
                let mut p = vec![("w", n(b.w)), ("h", n(b.h)), ("lift", n(b.lift))];
                if let Some(cap) = b.cap {
                    p.push(("cap", n(cap)));
                }
                obj(p)
            }),
        ),
        (g("STORE_COPY"), int(STORE_COPY)),
        (g("STORE_OVER_Z"), js::table(&STORE_OVER_Z, |v| n(*v))),
        (
            g("SUBSTATION_DISK"),
            obj([
                ("reach", n(SUBSTATION_DISK.reach)),
                ("lo", n(SUBSTATION_DISK.lo)),
                ("hi", n(SUBSTATION_DISK.hi)),
            ]),
        ),
        (g("SUBSTATION_EW"), n(SUBSTATION_EW)),
        (g("SUBSTATION_GAP"), n(SUBSTATION_GAP)),
        (g("TANK_PORT"), js::table(&TANK_PORT, |p| nums(*p))),
        (g("WARPER"), int(WARPER.0)),
        (
            "rules/coater.COATER_BEHIND".into(),
            js::table(&coater::COATER_BEHIND, |d| nums(*d)),
        ),
        (
            "rules/coater.COATER_HEADROOM".into(),
            n(coater::COATER_HEADROOM),
        ),
        ("rules/geometry.BOX_EPS".into(), n(geometry::BOX_EPS)),
        ("rules/piler.PILER_OVER".into(), nums(piler::PILER_OVER)),
        ("rules/power.COVER_MARGIN".into(), n(power::COVER_MARGIN)),
        ("rules/power.LINK_MARGIN".into(), n(power::LINK_MARGIN)),
        (
            "rules/power.POWER".into(),
            obj(power::POWER
                .iter()
                .map(|(t, s)| (t.as_str(), js::power_spec(s)))),
        ),
        (
            "rules/sorter.SORTER_HEADROOM".into(),
            n(sorter::SORTER_HEADROOM),
        ),
        (
            "rules/sorter.SORTER_SPEED".into(),
            js::table(&sorter::SORTER_SPEED, |t| js::table(t, |v| n(*v))),
        ),
        (
            "rules/station.GUESSED_PORTS".into(),
            set(station::GUESSED_PORTS.iter().map(|x| int(*x))),
        ),
        (
            "rules/station.STATION_PORTS".into(),
            arr(station::STATION_PORTS.iter().map(|p| {
                obj([
                    ("slot", int(p.slot)),
                    ("dx", n(p.dx)),
                    ("dy", n(p.dy)),
                    ("nx", n(p.nx)),
                    ("ny", n(p.ny)),
                ])
            })),
        ),
        (
            "rules/station.STATION_PORT_AT".into(),
            obj(station::STATION_PORTS.iter().map(|p| {
                (
                    p.slot.to_string(),
                    nums(station::station_port_at(p.slot).unwrap()),
                )
            })),
        ),
    ];
    c.sort_by(|a, b| a.0.cmp(&b.0));
    c
}

// 只按完整导出名和类型豁免 JS 出图、预检和独检。旧登记也必须报错。
fn js_only() -> std::collections::BTreeMap<String, String> {
    serde_json::from_str(include_str!("js-only.json")).unwrap()
}

#[test]
fn consts_exact() {
    let want = load("consts.json");
    let want = want.as_object().unwrap();
    let mine = rust_consts(gd());
    let mut bad = Vec::new();
    for (k, v) in &mine {
        match want.get(k) {
            None => bad.push(format!("{k}：JS 没有这个导出")),
            Some(w) => bad.extend(diff(k, v, w)),
        }
    }
    let have: BTreeSet<&str> = mine.iter().map(|(k, _)| k.as_str()).collect();
    let only = js_only();
    for (k, value) in want {
        if only
            .get(k)
            .is_some_and(|t| t == "object" && value.is_object())
        {
            continue;
        }
        if !have.contains(k.as_str()) {
            bad.push(format!("{k}：Rust 没有"));
        }
    }
    assert!(bad.is_empty(), "常数对不上：\n{}", bad.join("\n"));
}

/// 每个导出都对拍到了：常数在 consts.json 里比，函数在 calls.json（或 add.json）里有调用、run 接得上
#[test]
fn every_export_covered() {
    let ex = load("exports.json");
    let consts: BTreeSet<String> = rust_consts(gd()).into_iter().map(|(k, _)| k).collect();
    let called: BTreeSet<&str> = calls()
        .iter()
        .map(|c| c["f"].as_str().unwrap())
        .chain(["gamedata.addGameData"])
        .collect();
    let mut miss = Vec::new();
    let mut only = js_only();
    let (mut nc, mut nf) = (0, 0);
    for (m, list) in ex.as_object().unwrap() {
        for e in list.as_array().unwrap() {
            let name = format!("{m}.{}", e[0].as_str().unwrap());
            let row = e.as_array().expect("导出行");
            if let Some(kind) = only.remove(&name) {
                assert_eq!(row.len(), 3, "{name} 缺 JS 专有标记");
                assert_eq!(e[2], "js-only", "{name} 的归属错误");
                assert_eq!(
                    e[1],
                    if kind == "function" { "fn" } else { "const" },
                    "{name}"
                );
                assert!(
                    !consts.contains(&name) && !called.contains(name.as_str()),
                    "{name} 已有 Rust 对拍"
                );
                continue;
            }
            assert_eq!(row.len(), 2, "{name} 未登记为 JS 专有");
            assert!(e[1] == "fn" || e[1] == "const", "{name} 类型未知");
            if e[1] == "fn" {
                nf += 1;
                if !called.contains(name.as_str()) {
                    miss.push(format!("函数 {name} 没有对拍"));
                }
            } else {
                nc += 1;
                if !consts.contains(&name) {
                    miss.push(format!("常数 {name} 没有对拍"));
                }
            }
        }
    }
    assert!(only.is_empty(), "JS 专有登记过期：{only:?}");
    assert!(miss.is_empty(), "{}", miss.join("\n"));
    eprintln!("共有的 {nc} 个常数、{nf} 个函数都对拍到了");
}

/// addGameData 之后整份表的样子（同 dump-data.mjs 的 snapshot）
fn snapshot(gd: &GameData) -> Value {
    let ids: Vec<ItemId> = gd.items().map(|it| it.id).collect();
    obj([
        (
            "items",
            map(gd.items().map(|it| (int(it.id.0), js::item(it)))),
        ),
        (
            "recipes",
            map(gd.recipes().map(|r| (int(r.id.0), js::recipe(r)))),
        ),
        ("raw", set(gd.raw_item_ids().iter().map(|x| int(x.0)))),
        (
            "producers",
            arr(ids
                .iter()
                .map(|&i| arr([int(i.0), arr(gd.producer_ids(i).iter().map(|r| int(r.0)))]))),
        ),
        (
            "defaults",
            arr(ids.iter().map(|&i| {
                arr([
                    int(i.0),
                    gd.default_recipe(i).map_or(Value::Null, |r| int(r.id.0)),
                ])
            })),
        ),
        (
            "choices",
            arr(ids.iter().map(|&i| {
                arr([
                    int(i.0),
                    arr(gd.recipe_choices(i).iter().map(|r| int(r.id.0))),
                ])
            })),
        ),
        (
            "byName",
            arr(gd.items().map(|it| {
                arr([
                    string(&it.name),
                    res(gd.item_by_name(&it.name).map(|x| int(x.id.0))),
                ])
            })),
        ),
        (
            "recipeByName",
            arr(gd.recipes().map(|r| {
                arr([
                    string(&r.name),
                    res(gd.recipe_by_name(&r.name).map(|x| int(x.id.0))),
                ])
            })),
        ),
    ])
}

#[test]
fn add_game_data_scenarios() {
    let add = load("add.json");
    let mut bad = Vec::new();
    let mut steps = 0;
    for sc in add.as_array().unwrap() {
        let name = sc["name"].as_str().unwrap();
        let mut gd = GameData::vanilla();
        for (i, st) in sc["steps"].as_array().unwrap().iter().enumerate() {
            steps += 1;
            let defs: GameDefs = serde_json::from_value(st["defs"].clone()).expect("defs 读不了");
            let r = gd.add_game_data(&defs);
            bad.extend(diff(&format!("{name}[{i}].r"), &js::added(&r), &st["r"]));
            bad.extend(diff(
                &format!("{name}[{i}].after"),
                &snapshot(&gd),
                &st["after"],
            ));
        }
    }
    assert!(bad.is_empty(), "addGameData 对不上：\n{}", bad.join("\n"));
    eprintln!("addGameData {steps} 步都一样");
}

/// 写成数的常数和 JS 的算法一致（JS 那边是算出来的）
#[test]
fn derived_constants() {
    assert_eq!(BELT_LINK_M.to_bits(), 5.3f64.sqrt().to_bits());
    assert_eq!(SORTER_REACH_M.to_bits(), 5f64.sqrt().to_bits());
    // (NO_TECH_SIN / Math.sqrt(1 - NO_TECH_SIN ** 2)) * CELL_M * NARROW_EW / LEVEL_M；0.6 ** 2 在 V8 里就是 0.6 * 0.6
    let dz =
        (NO_TECH_SIN / (1.0 - NO_TECH_SIN * NO_TECH_SIN).sqrt()) * CELL_M * NARROW_EW / LEVEL_M;
    assert_eq!(NO_TECH_MAX_DZ.to_bits(), dz.to_bits());
}

#[test]
fn station_ew_ratio_is_narrowest_16() {
    assert_eq!(STATION_EW_RATIO.to_bits(), narrowest_ew(16.0).to_bits());
}

/// 液体表（data 的 FLUIDS）是 tools/rust/gen-fluids.mjs 从游戏 29659 版自己导出的物品表（IsFluid）生成的，不再用经 dsp2b 来的那份：
/// 生成的和以前那份一样（同样的物品、同样的先后；consts_exact 另和 JS 的 FLUIDS 比）
#[test]
fn fluids_from_game_table_unchanged() {
    assert_eq!(FLUIDS.map(|x| x.0), [1000, 1007, 1114, 1116, 1120, 1121]);
    assert!(is_fluid(ItemId(1121)) && !is_fluid(ItemId(1001)));
}

/// 电线杆之间 3.5 m（game-rules 第 41 条，master 3c77acd9）的对拍够多：poleApart、poleFailDeg（要有贴不上的纬度）、带格宽 k 的 powerApart。
/// 规划器的搜索不读它（只有后处理放塔用），这几样只在 data 里对拍；calls_exact 逐个比过，这里断言覆盖不掉
#[test]
fn pole_spacing_covered() {
    let count = |f: &str, pick: &dyn Fn(&Value) -> bool| {
        calls().iter().filter(|c| c["f"] == f && pick(c)).count()
    };
    let pole = count("gamedata.poleApart", &|_| true);
    let fail = count("gamedata.poleFailDeg", &|_| true);
    let fail_some = count("gamedata.poleFailDeg", &|c| !c["r"].is_null());
    let with_k = count("gamedata.powerApart", &|c| {
        c["a"]
            .as_array()
            .and_then(|a| a.get(4))
            .is_some_and(Value::is_array)
    });
    println!("poleApart {pole} 次、poleFailDeg {fail} 次（有贴不上的 {fail_some}）、带格宽的 powerApart {with_k} 次");
    assert!(pole >= 1000 && fail >= 500 && fail_some >= 50 && with_k >= 1000);
}
