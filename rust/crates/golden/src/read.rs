//! 读标准 JSON：serde_json（float_roundtrip，数逐位还原；preserve_order，对象的键照原来的先后）边读边认标签。
//! 有一处不对就读成 serde_json::Value 再认一遍，好说清楚错在哪
use crate::fast::IndexMap;
use crate::value::{Value, TYPED_KINDS};
use serde::de::{Deserialize, Deserializer, Error, MapAccess, SeqAccess, Visitor};
use serde_json::Value as J;
use std::borrow::Cow;
use std::fmt;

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

/// 边读边认标签：不先拼一棵 serde_json::Value
struct Quick(Value);
struct See;

impl<'de> Deserialize<'de> for Quick {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        d.deserialize_any(See).map(Quick)
    }
}

impl<'de> Visitor<'de> for See {
    type Value = Value;
    fn expecting(&self, f: &mut fmt::Formatter) -> fmt::Result {
        f.write_str("标准 JSON")
    }
    fn visit_unit<E>(self) -> Result<Value, E> {
        Ok(Value::Null)
    }
    fn visit_bool<E>(self, b: bool) -> Result<Value, E> {
        Ok(Value::Bool(b))
    }
    fn visit_u64<E>(self, x: u64) -> Result<Value, E> {
        Ok(Value::Num(x as f64))
    }
    fn visit_i64<E>(self, x: i64) -> Result<Value, E> {
        Ok(Value::Num(x as f64))
    }
    fn visit_f64<E>(self, x: f64) -> Result<Value, E> {
        Ok(Value::Num(x))
    }
    fn visit_str<E>(self, s: &str) -> Result<Value, E> {
        Ok(Value::Str(s.to_string()))
    }
    fn visit_seq<A: SeqAccess<'de>>(self, mut a: A) -> Result<Value, A::Error> {
        let mut out = Vec::new();
        while let Some(Quick(v)) = a.next_element()? {
            out.push(v);
        }
        Ok(Value::Arr(out))
    }
    fn visit_map<A: MapAccess<'de>>(self, mut a: A) -> Result<Value, A::Error> {
        let mut out = IndexMap::with_capacity_and_hasher(8, Default::default());
        while let Some(Key(k)) = a.next_key()? {
            let Quick(v) = a.next_value()?;
            let key = match k.strip_prefix('$') {
                Some(rest) if rest.starts_with('$') => rest.to_string(),
                Some(tag) => {
                    let v = Some(v)
                        .filter(|_| out.is_empty())
                        .and_then(|v| read_tag(tag, v));
                    let alone = v.filter(|_| matches!(a.next_key::<Key>(), Ok(None)));
                    return alone.ok_or_else(|| A::Error::custom("标签不对"));
                }
                None => k.into_owned(),
            };
            out.insert(key, v);
        }
        Ok(Value::Obj(out))
    }
}

/// 对象的键：没有转义的直接借原文
struct Key<'a>(Cow<'a, str>);

impl<'de: 'a, 'a> Deserialize<'de> for Key<'a> {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        struct Read;
        impl<'de> Visitor<'de> for Read {
            type Value = Cow<'de, str>;
            fn expecting(&self, f: &mut fmt::Formatter) -> fmt::Result {
                f.write_str("键")
            }
            fn visit_borrowed_str<E>(self, s: &'de str) -> Result<Self::Value, E> {
                Ok(Cow::Borrowed(s))
            }
            fn visit_str<E>(self, s: &str) -> Result<Self::Value, E> {
                Ok(Cow::Owned(s.to_string()))
            }
        }
        d.deserialize_str(Read).map(Key)
    }
}

/// 标签（去掉了 $）里的 v 换成对应的值，不对是 None
fn read_tag(tag: &str, v: Value) -> Option<Value> {
    let arr = |v: Value| match v {
        Value::Arr(a) => Some(a),
        _ => None,
    };
    let text = |v: Value| match v {
        Value::Str(s) => Some(s),
        _ => None,
    };
    Some(match tag {
        "undef" => Value::Undef,
        "num" => Value::Num(special(v.as_str()).ok()?),
        "map" => {
            let pair = |e: Value| <[Value; 2]>::try_from(arr(e)?).ok().map(|[k, v]| (k, v));
            Value::Map(arr(v)?.into_iter().map(pair).collect::<Option<_>>()?)
        }
        "set" => Value::Set(arr(v)?),
        "typed" => {
            let [kind, xs] = <[Value; 2]>::try_from(arr(v)?).ok()?;
            let kind = text(kind).filter(|k| TYPED_KINDS.contains(&k.as_str()))?;
            let xs = arr(xs)?.iter().map(Value::as_num).collect::<Option<_>>()?;
            Value::Typed(kind, xs)
        }
        "group" => Value::Group(text(v)?),
        "tight" => Value::Tight(text(v)?),
        "fn" => Value::Fn(text(v)?),
        _ => return None,
    })
}

/// 读一段标准 JSON
pub fn parse(text: &str) -> Result<Value, String> {
    match serde_json::from_str(text) {
        Ok(Quick(v)) => Ok(v),
        Err(_) => slow(text),
    }
}

/// 先读成 serde_json::Value 再认标签
fn slow(text: &str) -> Result<Value, String> {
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
        J::Object(m) if m.len() == 1 && m.contains_key("$num") => special(m["$num"].as_str()),
        _ => Err(bad("要数")),
    }
}

/// {"$num": …} 里的那几种
fn special(x: Option<&str>) -> Result<f64, Bad> {
    match x {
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
        "$num" => Value::Num(special(x.as_str())?),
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn 边读边认和先读成树再认的一样() {
        let good = [
            r#"{"a":1,"b":[-0,0,-0.0,1e-7,9007199254740993,18446744073709551615,-9223372036854775808],"a":"后来的"}"#,
            r#"[{"$undef":1},{"$num":"-0"},{"$num":"NaN"},{"\u0024num":"Infinity"},null,true,"\u4e2d\n"]"#,
            r#"{"$map":[[1,{"$set":[{"$num":"-0"}]}],[{"$group":"g3"},{"$tight":"g3"}]]}"#,
            r#"{"$typed":["Float64Array",[1,{"$num":"NaN"},2.5]]}"#,
            r#"{"$$num":"-0","$$$x":{"$fn":"throw"}}"#,
            r#"{"$undef":{"$bad":1}}"#,
            r#"{"$num":"NaN","$num":"-0"}"#,
            "{}",
        ];
        for t in good {
            assert_eq!(parse(t).unwrap(), slow(t).unwrap(), "{t}");
        }
        let bad = [
            r#"{"a":[1,{"$num":5}]}"#,
            r#"{"$num":"-0","x":1}"#,
            r#"{"x":1,"$num":"-0"}"#,
            r#"{"$what":1}"#,
            r#"{"$map":[[1,2],[3]]}"#,
            r#"{"$typed":["Nope",[1]]}"#,
            r#"{"$typed":["Int8Array",[1,"x"]]}"#,
            r#"{"$group":3}"#,
            r#"{"a":1"#,
            "[1] 2",
        ];
        for t in bad {
            assert_eq!(parse(t).unwrap_err(), slow(t).unwrap_err(), "{t}");
        }
    }
}
