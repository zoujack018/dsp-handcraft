//! Rust 的值写成 JS 那边的形状（键名、键的顺序同 JS 对象），给 diff 比

use data::rules::geometry::Rect;
use data::rules::power::{Bounds, PowerReach, PowerSpec};
use data::rules::station::SettingValue;
use data::*;
use serde_json::Value;

use super::*;

pub fn item(it: &Item) -> Value {
    obj([
        ("id", int(it.id.0)),
        ("name", string(&it.name)),
        ("type", it.ty.map_or_else(undef, Value::from)),
        ("speed", opt_num(it.speed)),
        ("power", num(it.power)),
    ])
}

fn stack(s: &Stack) -> Value {
    obj([("id", int(s.id.0)), ("count", num(s.count))])
}

pub fn recipe(r: &Recipe) -> Value {
    obj([
        ("id", int(r.id.0)),
        ("name", string(&r.name)),
        ("type", Value::from(r.ty)),
        ("factories", arr(r.factories.iter().map(|f| int(f.0)))),
        ("inputs", arr(r.inputs.iter().map(stack))),
        ("outputs", arr(r.outputs.iter().map(stack))),
        ("time", num(r.time)),
        ("proliferator", Value::from(r.proliferator)),
    ])
}

fn side_slots(s: &SideSlots) -> Value {
    obj(s.iter().map(|(off, slot)| (off.to_string(), int(slot))))
}

pub fn slots(s: &Slots) -> Value {
    obj([
        ("bottom", side_slots(&s.bottom)),
        ("top", side_slots(&s.top)),
    ])
}

pub fn slot_pos(p: &SlotPos) -> Value {
    obj(p.iter().map(|(s, d)| (s.to_string(), nums(d))))
}

// factory() 结果的键顺序：{ id, name, speed, kind, ...几何, bodyHeight, zone 或 latitude }，几何的顺序同 FACTORY_GEOMETRY 的写法
// （熔炉、制造台先是 BOX3 那几项）；没有的键（tap、slotPos、colliderShift、levelZ）跳过
const BOX3_ORDER: [&str; 16] = [
    "bodyWidth",
    "bodyBelow",
    "bodyAbove",
    "edgeBelow",
    "edgeAbove",
    "edgeShiftBelow",
    "trailing",
    "slots",
    "pitch",
    "center",
    "tap",
    "slotPos",
    "collider",
    "colliderShift",
    "levelZ",
    "supported",
];
const FULL_ORDER: [&str; 16] = [
    "pitch",
    "center",
    "trailing",
    "bodyWidth",
    "bodyBelow",
    "bodyAbove",
    "edgeBelow",
    "edgeAbove",
    "edgeShiftBelow",
    "tap",
    "slots",
    "slotPos",
    "collider",
    "colliderShift",
    "levelZ",
    "supported",
];

fn geo_field(f: &Factory, k: &str) -> Option<Value> {
    Some(match k {
        "pitch" => num(f.pitch),
        "center" => num(f.center),
        "trailing" => num(f.trailing),
        "bodyWidth" => num(f.body_width),
        "bodyBelow" => num(f.body_below),
        "bodyAbove" => num(f.body_above),
        "edgeBelow" => num(f.edge_below),
        "edgeAbove" => num(f.edge_above),
        "edgeShiftBelow" => num(f.edge_shift_below),
        "tap" => num(f.tap?),
        "slots" => slots(&f.slots),
        "slotPos" => slot_pos(f.slot_pos.as_ref()?),
        "collider" => nums(f.collider),
        "colliderShift" => nums(f.collider_shift?),
        "levelZ" => num(f.level_z?),
        "supported" => boolean(f.supported),
        _ => unreachable!(),
    })
}

pub fn factory(f: &Factory) -> Value {
    let mut p: Vec<(&str, Value)> = vec![
        ("id", int(f.id.0)),
        ("name", string(&f.name)),
        ("speed", num(f.speed)),
        ("kind", string(f.kind.as_str())),
    ];
    let order = match f.kind {
        FactoryKind::Smelter | FactoryKind::Assembler => &BOX3_ORDER,
        _ => &FULL_ORDER,
    };
    for k in order {
        if let Some(v) = geo_field(f, k) {
            p.push((k, v));
        }
    }
    p.push(("bodyHeight", num(f.body_height)));
    if let Some(z) = f.zone {
        p.push(("zone", string(z.as_str())));
    } else if let Some(l) = f.latitude {
        p.push(("latitude", string(l.as_str())));
    }
    obj(p)
}

pub fn band(b: &LatBand) -> Value {
    obj([
        ("lo", num(b.lo)),
        ("hi", num(b.hi)),
        ("cells", num(b.cells)),
    ])
}

pub fn zone(z: &Zone) -> Value {
    let mut p = vec![
        ("key", string(&z.key.to_string())),
        ("name", string(&z.name)),
        ("bands", arr(z.bands.iter().map(band))),
        ("rows", num(z.rows)),
        ("cells", num(z.cells)),
        ("ew", num(z.ew)),
        ("from", num(z.from)),
        ("to", num(z.to)),
    ];
    if z.free {
        p.push(("free", boolean(true)));
    }
    obj(p)
}

pub fn cross(c: &CrossBands) -> Value {
    obj([
        ("line", num(c.line)),
        ("south", zone(&c.south)),
        ("north", zone(&c.north)),
        ("southKey", string(c.south_key.as_str())),
        ("northKey", string(c.north_key.as_str())),
    ])
}

pub fn worst(w: &WorstM) -> Value {
    obj([("m", num(w.m)), ("deg", num(w.deg))])
}

pub fn reach(r: &Reach) -> Value {
    obj([("west", num(r.west)), ("east", num(r.east))])
}

pub fn lat_reach(r: &LatReach) -> Value {
    obj([("latL", num(r.lat_l)), ("latR", num(r.lat_r))])
}

pub fn slot_point(p: &SlotPoint) -> Value {
    obj([
        ("slot", p.slot.map_or_else(undef, int)),
        ("dx", num(p.dx)),
        ("dy", num(p.dy)),
    ])
}

pub fn sides(s: &Sides) -> Value {
    obj([
        ("left", num(s.left)),
        ("right", num(s.right)),
        ("below", num(s.below)),
        ("above", num(s.above)),
    ])
}

pub fn substation_pad(p: &SubstationPad) -> Value {
    obj([
        ("pad", sides(&p.pad)),
        ("margin", p.margin.as_ref().map_or(Value::Null, sides)),
    ])
}

pub fn zone_pad(z: &ZonePad) -> Value {
    let mut p = vec![("left", num(z.left)), ("right", num(z.right))];
    if let Some(b) = z.below {
        p.push(("below", num(b)));
    }
    if let Some(a) = z.above {
        p.push(("above", num(a)));
    }
    obj(p)
}

pub fn disk_reach(d: &DiskReach) -> Value {
    obj([("x", num(d.x)), ("y", num(d.y))])
}

pub fn power_reach(r: &PowerReach) -> Value {
    obj([("cover", num(r.cover)), ("link", num(r.link))])
}

pub fn rect(r: &Rect) -> Value {
    obj([
        ("x", num(r.x)),
        ("y", num(r.y)),
        ("w", num(r.w)),
        ("h", num(r.h)),
    ])
}

pub fn bounds(b: &Bounds) -> Value {
    obj([
        ("x0", num(b.x0)),
        ("x1", num(b.x1)),
        ("y0", num(b.y0)),
        ("y1", num(b.y1)),
    ])
}

pub fn body(b: &Body) -> Value {
    obj([
        ("w", num(b.w)),
        ("h", num(b.h)),
        ("sx", num(b.sx)),
        ("sy", num(b.sy)),
    ])
}

pub fn game_box(b: &GameBox) -> Value {
    obj([
        ("x0", num(b.x0)),
        ("x1", num(b.x1)),
        ("y0", num(b.y0)),
        ("y1", num(b.y1)),
        ("z0", num(b.z0)),
        ("z1", num(b.z1)),
    ])
}

pub fn settings(s: &[(&str, SettingValue)]) -> Value {
    obj(s.iter().map(|(k, v)| {
        (
            k.to_string(),
            match v {
                SettingValue::Num(x) => num(*x),
                SettingValue::Bool(b) => boolean(*b),
            },
        )
    }))
}

pub fn added(a: &Added) -> Value {
    obj([
        ("items", arr(a.items.iter().map(|x| int(x.0)))),
        ("recipes", arr(a.recipes.iter().map(|x| int(x.0)))),
        ("replaced", arr(a.replaced.iter().map(|x| int(x.0)))),
    ])
}

pub fn power_spec(s: &PowerSpec) -> Value {
    obj([
        ("name", string(s.name)),
        ("itemId", int(s.item_id.0)),
        ("model", int(s.model)),
        ("size", num(s.size)),
        ("cover", num(s.cover)),
        ("link", num(s.link)),
    ])
}

/// (整数键, 值) 的表 → JS 对象
pub fn table<K: ToString, T>(t: &[(K, T)], f: impl Fn(&T) -> Value) -> Value {
    obj(t.iter().map(|(k, v)| (k.to_string(), f(v))))
}
