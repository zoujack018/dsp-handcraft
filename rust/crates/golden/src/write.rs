//! 把 Value 写成标准 JSON，和 tools/rust/cjson.mjs 一字不差（数照 JS 的 Number.prototype.toString，字符串照 JSON.stringify）
use crate::value::Value;
use std::fmt::Write as _;

/// JS 的 `String(x)`（ECMAScript Number::toString，十进制）：有限数最短往返的数字串，按指数挑写法。
/// Rust 的 `{:e}` 也是最短往返（Grisu，不行退 Dragon），数字串和 V8 一样，只是要换成 JS 的排法。-0 写 "0"（同 JS）
pub fn js_num(x: f64) -> String {
    if x.is_nan() {
        return "NaN".into();
    }
    if x.is_infinite() {
        return if x > 0.0 { "Infinity" } else { "-Infinity" }.into();
    }
    if x == 0.0 {
        return "0".into();
    }
    let sci = format!("{:e}", x.abs());
    let (mant, exp) = sci.split_once('e').expect("{:e} 总有 e");
    let digits: String = mant.chars().filter(|c| *c != '.').collect();
    let k = digits.len() as i32;
    // 值 = 0.d1d2…dk × 10^n
    let n = exp.parse::<i32>().expect("指数是整数") + 1;
    let mut out = String::new();
    if x < 0.0 {
        out.push('-');
    }
    if k <= n && n <= 21 {
        out.push_str(&digits);
        out.extend(std::iter::repeat_n('0', (n - k) as usize));
    } else if 0 < n && n <= 21 {
        out.push_str(&digits[..n as usize]);
        out.push('.');
        out.push_str(&digits[n as usize..]);
    } else if -6 < n && n <= 0 {
        out.push_str("0.");
        out.extend(std::iter::repeat_n('0', (-n) as usize));
        out.push_str(&digits);
    } else {
        let e = n - 1;
        out.push_str(&digits[..1]);
        if k > 1 {
            out.push('.');
            out.push_str(&digits[1..]);
        }
        let _ = write!(out, "e{}{}", if e >= 0 { '+' } else { '-' }, e.abs());
    }
    out
}

/// 数在标准 JSON 里的写法：有限且不是 -0 的照 JS，别的打标签
pub fn num_text(out: &mut String, x: f64) {
    if x == 0.0 && x.is_sign_negative() {
        out.push_str(r#"{"$num":"-0"}"#);
    } else if x.is_nan() {
        out.push_str(r#"{"$num":"NaN"}"#);
    } else if x.is_infinite() {
        out.push_str(if x > 0.0 {
            r#"{"$num":"Infinity"}"#
        } else {
            r#"{"$num":"-Infinity"}"#
        });
    } else {
        out.push_str(&js_num(x));
    }
}

/// 字符串照 JSON.stringify 转义：" \ 和 0x00~0x1F（\b \f \n \r \t 用短写，别的 \u00xx 小写），其余原样
pub fn write_str(out: &mut String, s: &str) {
    out.push('"');
    for c in s.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\u{8}' => out.push_str("\\b"),
            '\u{c}' => out.push_str("\\f"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => {
                let _ = write!(out, "\\u{:04x}", c as u32);
            }
            c => out.push(c),
        }
    }
    out.push('"');
}

/// 对象的键：以 $ 开头的多加一个 $（和标签分开）
fn write_key(out: &mut String, k: &str) {
    if k.starts_with('$') {
        write_str(out, &format!("${k}"));
    } else {
        write_str(out, k);
    }
}

/// 写成标准 JSON（紧凑、没有空白，和 cjson.mjs 一样）
pub fn to_text(v: &Value) -> String {
    let mut out = String::new();
    write_value(&mut out, v);
    out
}

pub fn write_value(out: &mut String, v: &Value) {
    match v {
        Value::Undef => out.push_str(r#"{"$undef":1}"#),
        Value::Null => out.push_str("null"),
        Value::Bool(b) => out.push_str(if *b { "true" } else { "false" }),
        Value::Num(x) => num_text(out, *x),
        Value::Str(s) => write_str(out, s),
        Value::Arr(a) => {
            out.push('[');
            for (i, x) in a.iter().enumerate() {
                if i > 0 {
                    out.push(',');
                }
                write_value(out, x);
            }
            out.push(']');
        }
        Value::Obj(m) | Value::Rec(m) => {
            out.push('{');
            for (i, (k, x)) in m.iter().enumerate() {
                if i > 0 {
                    out.push(',');
                }
                write_key(out, k);
                out.push(':');
                write_value(out, x);
            }
            out.push('}');
        }
        Value::Map(es) => {
            out.push_str(r#"{"$map":["#);
            for (i, (k, x)) in es.iter().enumerate() {
                if i > 0 {
                    out.push(',');
                }
                out.push('[');
                write_value(out, k);
                out.push(',');
                write_value(out, x);
                out.push(']');
            }
            out.push_str("]}");
        }
        Value::Set(xs) => {
            out.push_str(r#"{"$set":["#);
            for (i, x) in xs.iter().enumerate() {
                if i > 0 {
                    out.push(',');
                }
                write_value(out, x);
            }
            out.push_str("]}");
        }
        Value::Typed(kind, xs) => {
            out.push_str(r#"{"$typed":["#);
            write_str(out, kind);
            out.push_str(",[");
            for (i, x) in xs.iter().enumerate() {
                if i > 0 {
                    out.push(',');
                }
                num_text(out, *x);
            }
            out.push_str("]]}");
        }
        Value::Group(id) => {
            out.push_str(r#"{"$group":"#);
            write_str(out, id);
            out.push('}');
        }
        Value::Tight(id) => {
            out.push_str(r#"{"$tight":"#);
            write_str(out, id);
            out.push('}');
        }
        Value::Fn(name) => {
            out.push_str(r#"{"$fn":"#);
            write_str(out, name);
            out.push('}');
        }
    }
}
