//! 读 JS 导出的标准答案（tools/rust/dump-data.mjs），把 Rust 的结果写成同样的 JSON，逐位比。
//! 写法：-0、NaN、±Infinity、undefined 是 {"$": "-0"} 这样；Map 是 {"$map": [[键, 值], …]}；Set 是 {"$set": […]}；抛错是 {"$throw": 消息}。

#![allow(dead_code)]

pub mod js;

use std::path::PathBuf;

use serde_json::{Map, Value};

/// 标准答案的目录：环境变量 DSP_GOLDEN（指到 out/rust-golden 那一层），没设时用仓库根的 out/rust-golden；再往下是 data/
pub fn golden_dir() -> PathBuf {
    let base = match std::env::var_os("DSP_GOLDEN") {
        Some(p) => PathBuf::from(p),
        None => PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../../out/rust-golden"),
    };
    base.join("data")
}

/// 读一份标准答案；没有就报清楚该跑什么，不悄悄算通过
pub fn load(name: &str) -> Value {
    let path = golden_dir().join(name);
    let text = std::fs::read_to_string(&path).unwrap_or_else(|e| {
        panic!("缺标准答案 {}（{e}）：先在仓库根跑 node tools/rust/dump-data.mjs（导到 out/rust-golden/data），或设 DSP_GOLDEN 指到导出的 rust-golden 目录", path.display())
    });
    serde_json::from_str(&text).unwrap_or_else(|e| {
        panic!(
            "标准答案 {} 读不了：{e}；重跑 node tools/rust/dump-data.mjs",
            path.display()
        )
    })
}

// ---------- Rust → JSON（JS 的形状） ----------

pub fn tag(s: &str) -> Value {
    let mut m = Map::new();
    m.insert("$".into(), Value::String(s.into()));
    Value::Object(m)
}

pub fn undef() -> Value {
    tag("undefined")
}

/// JS 的数：-0、NaN、±∞ 写标记
pub fn num(x: f64) -> Value {
    if x.is_nan() {
        tag("NaN")
    } else if x == f64::INFINITY {
        tag("Infinity")
    } else if x == f64::NEG_INFINITY {
        tag("-Infinity")
    } else if x == 0.0 && x.is_sign_negative() {
        tag("-0")
    } else {
        Value::from(x)
    }
}

/// 有可能是 undefined 的数
pub fn opt_num(x: Option<f64>) -> Value {
    x.map_or_else(undef, num)
}

pub fn int(x: u32) -> Value {
    Value::from(x)
}

pub fn boolean(b: bool) -> Value {
    Value::Bool(b)
}

pub fn string(s: &str) -> Value {
    Value::String(s.into())
}

pub fn arr(v: impl IntoIterator<Item = Value>) -> Value {
    Value::Array(v.into_iter().collect())
}

pub fn nums(v: impl IntoIterator<Item = f64>) -> Value {
    arr(v.into_iter().map(num))
}

/// 对象：键按给的顺序
pub fn obj<K: Into<String>>(pairs: impl IntoIterator<Item = (K, Value)>) -> Value {
    let mut m = Map::new();
    for (k, v) in pairs {
        m.insert(k.into(), v);
    }
    Value::Object(m)
}

/// JS 的 Map
pub fn map(entries: impl IntoIterator<Item = (Value, Value)>) -> Value {
    obj([("$map", arr(entries.into_iter().map(|(k, v)| arr([k, v]))))])
}

/// JS 的 Set
pub fn set(items: impl IntoIterator<Item = Value>) -> Value {
    obj([("$set", arr(items))])
}

pub fn throw(msg: impl std::fmt::Display) -> Value {
    obj([("$throw", Value::String(msg.to_string()))])
}

// ---------- JSON → Rust（读参数） ----------

/// 读一个 JS 的数（普通数或标记）
pub fn fnum(v: &Value) -> f64 {
    match v {
        Value::Number(n) => n.as_f64().expect("数"),
        Value::Object(o) => match o.get("$").and_then(|t| t.as_str()) {
            Some("NaN") => f64::NAN,
            Some("Infinity") => f64::INFINITY,
            Some("-Infinity") => f64::NEG_INFINITY,
            Some("-0") => -0.0,
            _ => panic!("不是数：{v}"),
        },
        _ => panic!("不是数：{v}"),
    }
}

pub fn is_undef(v: &Value) -> bool {
    v.get("$").and_then(|t| t.as_str()) == Some("undefined")
}

/// undefined（标记或者没有这一项）→ None
pub fn opt(v: Option<&Value>) -> Option<f64> {
    match v {
        None => None,
        Some(v) if is_undef(v) => None,
        Some(v) => Some(fnum(v)),
    }
}

pub fn uint(v: &Value) -> u32 {
    let x = fnum(v);
    assert!(
        x >= 0.0 && x.fract() == 0.0 && x <= u32::MAX as f64,
        "不是编号：{v}"
    );
    x as u32
}

// ---------- 比较 ----------

/// 逐位比：数按 f64 的位、数组和对象的键按顺序；对不上返回第一处
pub fn diff(path: &str, got: &Value, want: &Value) -> Option<String> {
    match (got, want) {
        (Value::Number(a), Value::Number(b)) => {
            let (x, y) = (a.as_f64().unwrap(), b.as_f64().unwrap());
            (x.to_bits() != y.to_bits()).then(|| format!("{path}：得 {x:?}，JS 是 {y:?}"))
        }
        (Value::Array(a), Value::Array(b)) => {
            if a.len() != b.len() {
                return Some(format!(
                    "{path}：长度得 {}，JS 是 {}（得 {}，JS 是 {}）",
                    a.len(),
                    b.len(),
                    short(got),
                    short(want)
                ));
            }
            a.iter()
                .zip(b)
                .enumerate()
                .find_map(|(i, (x, y))| diff(&format!("{path}[{i}]"), x, y))
        }
        (Value::Object(a), Value::Object(b)) => {
            let ka: Vec<&String> = a.keys().collect();
            let kb: Vec<&String> = b.keys().collect();
            if ka != kb {
                return Some(format!("{path}：键得 {ka:?}，JS 是 {kb:?}"));
            }
            a.iter()
                .zip(b)
                .find_map(|((k, x), (_, y))| diff(&format!("{path}.{k}"), x, y))
        }
        _ => (got != want).then(|| format!("{path}：得 {}，JS 是 {}", short(got), short(want))),
    }
}

fn short(v: &Value) -> String {
    let s = v.to_string();
    if s.chars().count() > 200 {
        format!("{}…", s.chars().take(200).collect::<String>())
    } else {
        s
    }
}
