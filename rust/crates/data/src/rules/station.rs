//! 物流站（行星内 2103、星际 2104 同一套口位，src/rules/station.js）

use serde_json::Value;

use crate::jsm;

/// 一个站口（站朝向 0）：口那节带子相对站中心的格 (dx, dy)，口往外走的方向 (nx, ny)
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct StationPort {
    pub slot: u32,
    pub dx: f64,
    pub dy: f64,
    pub nx: f64,
    pub ny: f64,
}

const fn port(slot: u32, dx: f64, dy: f64, nx: f64, ny: f64) -> StationPort {
    StationPort {
        slot,
        dx,
        dy,
        nx,
        ny,
    }
}

/// 十二个站口：左右两侧（3/4/5、9/10/11 号）antian 验证过，上下两侧照逆时针编号推的（game-rules 待确认第 1 条）
pub const STATION_PORTS: [StationPort; 12] = [
    port(0, 1.0, 2.0, 0.0, 1.0),
    port(1, 0.0, 2.0, 0.0, 1.0),
    port(2, -1.0, 2.0, 0.0, 1.0),
    port(3, -2.0, 1.0, -1.0, 0.0),
    port(4, -2.0, 0.0, -1.0, 0.0),
    port(5, -2.0, -1.0, -1.0, 0.0),
    port(6, -1.0, -2.0, 0.0, -1.0),
    port(7, 0.0, -2.0, 0.0, -1.0),
    port(8, 1.0, -2.0, 0.0, -1.0),
    port(9, 2.0, -1.0, 1.0, 0.0),
    port(10, 2.0, 0.0, 1.0, 0.0),
    port(11, 2.0, 1.0, 1.0, 0.0),
];

/// STATION_PORT_AT[slot]：口号 → [dx, dy]（站朝向 0）
pub fn station_port_at(slot: u32) -> Option<[f64; 2]> {
    STATION_PORTS
        .iter()
        .find(|p| p.slot == slot)
        .map(|p| [p.dx, p.dy])
}

/// 口位是推断的那几个口（上下两侧；Set，插入顺序）
pub const GUESSED_PORTS: [u32; 6] = [0, 1, 2, 6, 7, 8];

pub fn is_guessed_port(slot: u32) -> bool {
    GUESSED_PORTS.contains(&slot)
}

/// 整站设置的一项：数或真假
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum SettingValue {
    Num(f64),
    Bool(bool),
}

/// 星际站（ils）、行星内物流站（pls）各项设置的范围：键、[最小, 最大]（JS 的 STATION_RANGES，顺序同 Object.entries）
const ILS_RANGES: [(&str, [f64; 2]); 6] = [
    ("workEnergyPerTick", [30.0, 300.0]),
    ("tripRangeOfDrones", [20.0, 180.0]),
    ("tripRangeOfShips", [1.0, 60.0]),
    ("warpEnableDistance", [0.5, 60.0]),
    ("deliveryAmountOfDrones", [1.0, 100.0]),
    ("deliveryAmountOfShips", [1.0, 100.0]),
];
const PLS_RANGES: [(&str, [f64; 2]); 3] = [
    ("workEnergyPerTick", [6.0, 60.0]),
    ("tripRangeOfDrones", [20.0, 180.0]),
    ("deliveryAmountOfDrones", [1.0, 100.0]),
];

/// stationSettings：物流站整站的设置，只留认识的、在游戏范围里的（运输船最远路程 10000 是无限，也留）。
/// x 是 JS 那边的对象（网页记住的设置、解码的蓝图参数），按 JS 的 Number() 换成数；pls 是行星内物流站（JS 的 type 'pls' 或 2103）。
/// 返回 (键, 值)，顺序同 JS 结果的键
pub fn station_settings(x: Option<&Value>, pls: bool) -> Vec<(&'static str, SettingValue)> {
    let obj = x.and_then(|v| v.as_object());
    let get = |k: &str| obj.and_then(|o| o.get(k));
    let mut out = Vec::new();
    let ranges: &[(&'static str, [f64; 2])] = if pls { &PLS_RANGES } else { &ILS_RANGES };
    for &(k, [lo, hi]) in ranges {
        let v = get(k).map_or(f64::NAN, js_number);
        // 运输船最远路程 10000 是无限
        if (k == "tripRangeOfShips" && v == 10000.0) || (v.is_finite() && v >= lo && v <= hi) {
            out.push((k, SettingValue::Num(v)));
        }
    }
    if !pls {
        for k in ["includeOrbitCollector", "warperNecessary"] {
            if let Some(Value::Bool(b)) = get(k) {
                out.push((k, SettingValue::Bool(*b)));
            }
        }
    }
    out
}

/// JS 的 Number(v)（v 是 JSON 的值）：null 0、真假 1/0、字符串按 StringToNumber、空数组 0、一个元素的数组按那个元素的字符串、别的 NaN
fn js_number(v: &Value) -> f64 {
    match v {
        Value::Null => 0.0,
        Value::Bool(b) => f64::from(u8::from(*b)),
        Value::Number(n) => n.as_f64().unwrap_or(f64::NAN),
        Value::String(s) => jsm::string_to_number(s),
        Value::Array(a) => match a.as_slice() {
            [] => 0.0,
            // String([x]) 就是 String(x)（null 写空串）；两个以上带逗号，读不成数
            [e] => match e {
                Value::Null => 0.0,
                Value::Bool(_) | Value::Object(_) => f64::NAN,
                // String(数) 再读回来还是它，-0 变 0
                Value::Number(n) => n.as_f64().map_or(f64::NAN, |x| x + 0.0),
                Value::String(s) => jsm::string_to_number(s),
                Value::Array(_) => js_number(e),
            },
            _ => f64::NAN,
        },
        Value::Object(_) => f64::NAN,
    }
}
