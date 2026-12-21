// JS 的 Map 用有序行，整数键对象用 BTreeMap。按 f64 读写，保留原有静态数组和查询接口。
// 只写 OUT_DIR。改 JSON 时 Cargo 自动重建，搜索和 wasm 初始化都不需要解码这些表。
use serde::Deserialize;
use std::collections::{BTreeMap, BTreeSet};
use std::fmt::Write;
use std::{env, fs, path::PathBuf};

#[derive(Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE", deny_unknown_fields)]
struct Buildings {
    game_boxes: Vec<(Vec<u32>, Vec<[f64; 6]>)>,
    extra_models: BTreeMap<u32, Vec<u32>>,
    factory_colliders: BTreeMap<String, Collider>,
    station_half: f64,
    store_body: BTreeMap<u32, Store>,
    building_body: Bodies,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Collider {
    collider: [f64; 2],
    collider_shift: Option<[f64; 2]>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Store {
    w: f64,
    h: f64,
    lift: f64,
    cap: Option<f64>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Bodies {
    factories: Vec<u32>,
    stations: Vec<u32>,
    fixed: Vec<(u32, Body)>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Body {
    w: f64,
    h: f64,
    sx: f64,
    sy: f64,
}

fn read<T: serde::de::DeserializeOwned>(name: &str) -> T {
    let file = format!("../../../data/{name}.json");
    println!("cargo:rerun-if-changed={file}");
    serde_json::from_slice(&fs::read(&file).unwrap()).unwrap_or_else(|e| panic!("{file}: {e}"))
}

fn save(file: &str, code: String) {
    let out = PathBuf::from(env::var_os("OUT_DIR").unwrap());
    fs::write(out.join(file), code).unwrap();
}

fn table(name: &str, ty: &str, rows: impl Iterator<Item = String>) -> String {
    let rows: Vec<_> = rows.collect();
    format!(
        "pub const {name}: [{ty}; {}] = [\n{}\n];\n",
        rows.len(),
        rows.join(",\n")
    )
}

fn buildings() {
    let b: Buildings = read("BuildingBoxes");
    let mut boxes = String::new();
    let mut ids = BTreeSet::new();
    let mut rows = Vec::new();
    for (i, (group, coords)) in b.game_boxes.iter().enumerate() {
        assert!(!group.is_empty() && !coords.is_empty());
        writeln!(boxes, "const BOX_{i}: &[GameBox] = &[").unwrap();
        for xyz in coords {
            writeln!(boxes, "bx({xyz:?}),").unwrap();
        }
        boxes.push_str("];\n");
        for id in group {
            assert!(ids.insert(id), "GAME_BOXES 重复 ID {id}");
            rows.push(format!("(ItemId({id}), BOX_{i})"));
        }
    }
    boxes += &table("GAME_BOXES", "(ItemId, &[GameBox])", rows.into_iter());

    let body = b.building_body;
    let mut ids = BTreeSet::new();
    let order = body
        .factories
        .iter()
        .chain(&body.stations)
        .chain(b.store_body.keys())
        .chain(body.fixed.iter().map(|(id, _)| id));
    boxes += &table(
        "BUILDING_BODY_IDS",
        "ItemId",
        order.map(|id| {
            assert!(ids.insert(id), "BUILDING_BODY 重复 ID {id}");
            format!("ItemId({id})")
        }),
    );
    writeln!(boxes, "const FACTORIES: &[u32] = &{:?};", body.factories).unwrap();
    writeln!(boxes, "const STATIONS: &[u32] = &{:?};", body.stations).unwrap();
    boxes += &table(
        "FIXED_BODIES",
        "(ItemId, Body)",
        body.fixed.iter().map(|(id, Body { w, h, sx, sy })| {
            format!("(ItemId({id}), Body {{ w:{w:?}, h:{h:?}, sx:{sx:?}, sy:{sy:?} }})")
        }),
    );
    save("boxes.rs", boxes);

    let mut colliders = String::new();
    for (kind, c) in b.factory_colliders {
        assert!(kind.bytes().all(|x| x.is_ascii_lowercase()));
        let key = kind.to_ascii_uppercase();
        writeln!(colliders, "const {key}: [f64; 2] = {:?};", c.collider).unwrap();
        if let Some(shift) = c.collider_shift {
            writeln!(colliders, "const {key}_SHIFT: [f64; 2] = {shift:?};").unwrap();
        }
    }
    save("colliders.rs", colliders);

    let mut code = format!("pub const STATION_HALF: f64 = {:?};\n", b.station_half);
    code += &table(
        "EXTRA_MODELS",
        "(ItemId, &[u32])",
        b.extra_models.iter().map(|(id, models)| {
            assert!(!models.is_empty(), "EXTRA_MODELS {id} 缺首选模型");
            format!("(ItemId({id}), &{models:?})")
        }),
    );
    code += &table(
        "STORE_BODY",
        "(ItemId, StoreBody)",
        b.store_body.iter().map(|(id, Store { w, h, lift, cap })| {
            format!("(ItemId({id}), StoreBody {{ w:{w:?}, h:{h:?}, lift:{lift:?}, cap:{cap:?} }})")
        }),
    );
    save("buildings.rs", code);
}

#[derive(Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE", deny_unknown_fields)]
struct Tiers {
    belt_ids: BTreeMap<u32, u32>,
    belt_speed: BTreeMap<u32, f64>,
    sorter_speed: BTreeMap<u32, BTreeMap<u32, f64>>,
    spray_levels: Vec<Option<Spray>>,
    pile_sorter_tech: Vec<Tech>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Spray {
    level: u32,
    item: u32,
    name: String,
    extra: f64,
    speed: f64,
    sprays: f64,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Tech {
    out: f64,
    #[serde(rename = "in")]
    input: f64,
    both: bool,
}

fn tiers() {
    let t: Tiers = read("ProductionTiers");
    assert!(
        t.belt_ids.keys().eq(t.belt_speed.keys()),
        "带速和编号的等级不同"
    );
    let mut code = table(
        "BELT_IDS",
        "(u32, ItemId)",
        t.belt_ids.iter().map(|(level, id)| format!("({level}, ItemId({id}))")),
    );
    code += &table(
        "BELT_SPEED",
        "(u32, f64)",
        t.belt_speed.iter().map(|(level, speed)| format!("({level}, {speed:?})")),
    );
    assert!(matches!(t.spray_levels.first(), Some(None)), "增产剂 0 档应为 null");
    code += &table(
        "SPRAY_LEVELS",
        "Option<SprayLevel>",
        t.spray_levels.iter().enumerate().map(|(i, row)| {
            if i == 0 {
                return "None".into();
            }
            let Spray { level, item, name, extra, speed, sprays } = row.as_ref().expect("缺增产剂档位");
            assert_eq!(*level as usize, i, "增产剂等级和下标不同");
            format!("Some(SprayLevel {{ level:{level}, item:ItemId({item}), name:{name:?}, extra:{extra:?}, speed:{speed:?}, sprays:{sprays:?} }})")
        }),
    );
    code += &table(
        "PILE_SORTER_TECH",
        "PileTech",
        t.pile_sorter_tech.iter().map(|Tech { out, input, both }| {
            format!("PileTech {{ out:{out:?}, in_:{input:?}, both:{both} }}")
        }),
    );
    save("tiers.rs", code);

    // plan::sorters::speed_table 按数组位置读长 1、2、3。少档或错号都不能悄悄错位。
    let speeds = table(
        "SORTER_SPEED",
        "(ItemId, [(u32, f64); 3])",
        t.sorter_speed.iter().map(|(id, row)| {
            assert!(row.keys().copied().eq(1..=3), "分拣器 {id} 的长度档位应是 1、2、3");
            let pairs: Vec<_> = row.iter().collect();
            format!("(ItemId({id}), {pairs:?})")
        }),
    );
    save("sorter.rs", speeds);
}

fn main() {
    buildings();
    tiers();
}
