//! 读标准 JSON：serde_json（float_roundtrip，数逐位还原；preserve_order，对象的键照原来的先后）读成 serde_json::Value，再认标签
use crate::fast::IndexMap;
use crate::value::{Value, TYPED_KINDS};
use serde_json::Value as J;

/// 读错时的位置和原因：路径段在往外退的时候从里往外补，读对的时候不花功夫
struct Bad {
    rev: Vec<String>,
    msg: String,
}
fn bad(msg: impl Into<String>) -> Bad {
    Bad {
        rev: Vec::new(),
        msg: msg.into(),
    }
}
fn at<T>(r: Result<T, Bad>, seg: impl FnOnce() -> String) -> Result<T, Bad> {
    r.map_err(|mut e| {
        e.rev.push(seg());
        e
    })
}

/// 读一段标准 JSON
pub fn parse(text: &str) -> Result<Value, String> {
    let j: J = serde_json::from_str(text).map_err(|e| format!("不是 JSON：{e}"))?;
    from_json(&j).map_err(|e| {
        format!(
            "${}：{}",
            e.rev.iter().rev().cloned().collect::<String>(),
            e.msg
        )
    })
}

/// 读一个文件，读不了或格式不对就 panic（测试用）
pub fn load(path: &std::path::Path) -> Value {
    let text =
        std::fs::read_to_string(path).unwrap_or_else(|e| panic!("读不了 {}：{e}", path.display()));
    parse(&text).unwrap_or_else(|e| panic!("{}：{e}", path.display()))
}

fn num(j: &J) -> Result<f64, Bad> {
    match j {
        J::Number(n) => n.as_f64().ok_or_else(|| bad(format!("数 {n} 换不成 f64"))),
        J::Object(m) if m.len() == 1 && m.contains_key("$num") => special(&m["$num"]),
        _ => Err(bad("要数")),
    }
}

/// {"$num": …} 里的那几种
fn special(x: &J) -> Result<f64, Bad> {
    match x.as_str() {
        Some("-0") => Ok(-0.0),
        Some("NaN") => Ok(f64::NAN),
        Some("Infinity") => Ok(f64::INFINITY),
        Some("-Infinity") => Ok(f64::NEG_INFINITY),
        _ => Err(bad("$num 只能是 -0、NaN、Infinity、-Infinity")),
    }
}

fn from_json(j: &J) -> Result<Value, Bad> {
    Ok(match j {
        J::Null => Value::Null,
        J::Bool(b) => Value::Bool(*b),
        J::Number(_) => Value::Num(num(j)?),
        J::String(s) => Value::Str(s.clone()),
        J::Array(a) => {
            let mut out = Vec::with_capacity(a.len());
            for (i, x) in a.iter().enumerate() {
                out.push(at(from_json(x), || format!("[{i}]"))?);
            }
            Value::Arr(out)
        }
        J::Object(m) => {
            if m.len() == 1 {
                let (tag, x) = m.iter().next().expect("有一个键");
                if let Some(v) = at(tagged(tag, x), || format!(".{tag}"))? {
                    return Ok(v);
                }
            }
            let mut out = IndexMap::with_capacity_and_hasher(m.len(), Default::default());
            for (k, x) in m {
                // 真对象里以 $ 开头的键写的时候多加了一个 $；只有一个 $ 的是没认出来的标签
                let key = match k.strip_prefix('$') {
                    Some(rest) if rest.starts_with('$') => rest.to_string(),
                    Some(_) => return Err(bad(format!("不认识的标签 {k}"))),
                    None => k.clone(),
                };
                let v = at(from_json(x), || format!(".{key}"))?;
                out.insert(key, v);
            }
            Value::Obj(out)
        }
    })
}

/// 只有一个键的对象：是标签就读成对应的值，不是标签返回 None（当普通对象读）
fn tagged(tag: &str, x: &J) -> Result<Option<Value>, Bad> {
    Ok(Some(match tag {
        "$undef" => Value::Undef,
        "$num" => Value::Num(special(x)?),
        "$map" => {
            let es = x.as_array().ok_or_else(|| bad("$map 要数组"))?;
            let mut out = Vec::with_capacity(es.len());
            for (i, e) in es.iter().enumerate() {
                let kv = e
                    .as_array()
                    .filter(|kv| kv.len() == 2)
                    .ok_or_else(|| bad(format!("第 {i} 项要 [键, 值]")))?;
                let k = at(from_json(&kv[0]), || format!("<key {i}>"))?;
                let v = at(from_json(&kv[1]), || {
                    format!("{{{}}}", crate::path::map_key(&k))
                })?;
                out.push((k, v));
            }
            Value::Map(out)
        }
        "$set" => {
            let es = x.as_array().ok_or_else(|| bad("$set 要数组"))?;
            let mut out = Vec::with_capacity(es.len());
            for (i, e) in es.iter().enumerate() {
                out.push(at(from_json(e), || format!("<{i}>"))?);
            }
            Value::Set(out)
        }
        "$typed" => {
            let p = x
                .as_array()
                .filter(|p| p.len() == 2)
                .ok_or_else(|| bad("$typed 要 [种类, 元素]"))?;
            let kind = p[0]
                .as_str()
                .filter(|k| TYPED_KINDS.contains(k))
                .ok_or_else(|| bad("$typed 的种类不认识"))?;
            let xs = p[1].as_array().ok_or_else(|| bad("$typed 的元素要数组"))?;
            let mut out = Vec::with_capacity(xs.len());
            for (i, e) in xs.iter().enumerate() {
                out.push(at(num(e), || format!("[{i}]"))?);
            }
            Value::Typed(kind.to_string(), out)
        }
        "$group" => Value::Group(
            x.as_str()
                .ok_or_else(|| bad("$group 要字符串"))?
                .to_string(),
        ),
        "$tight" => Value::Tight(
            x.as_str()
                .ok_or_else(|| bad("$tight 要字符串"))?
                .to_string(),
        ),
        "$fn" => Value::Fn(x.as_str().ok_or_else(|| bad("$fn 要字符串"))?.to_string()),
        _ => return Ok(None),
    }))
}
