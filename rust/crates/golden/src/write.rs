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
    let mut out = String::new();
    if !push_int(&mut out, x) {
        out = sci_text(x);
    }
    out
}

/// 绝对值小于 2^53 的整数直接写十进制（JS 也是这么写，-0 写 "0"）；不是这种数不写、回 false。结果里的数几乎都是它
fn push_int(out: &mut String, x: f64) -> bool {
    if x.abs() >= 9007199254740992.0 || x != x.trunc() {
        return false;
    }
    let mut n = x.abs() as u64;
    let mut buf = [0u8; 17]; // 16 位数字加一个负号
    let mut i = buf.len();
    loop {
        i -= 1;
        buf[i] = b'0' + (n % 10) as u8;
        n /= 10;
        if n == 0 {
            break;
        }
    }
    if x < 0.0 {
        i -= 1;
        buf[i] = b'-';
    }
    out.push_str(std::str::from_utf8(&buf[i..]).expect("只有数字和负号"));
    true
}

/// 不为 0 的有限数：拿最短往返的数字串照 JS 的写法排
fn sci_text(x: f64) -> String {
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
    } else if !push_int(out, x) {
        out.push_str(&sci_text(x));
    }
}

/// 字符串照 JSON.stringify 转义：" \ 和 0x00~0x1F（\b \f \n \r \t 用短写，别的 \u00xx 小写），其余原样
pub fn write_str(out: &mut String, s: &str) {
    out.push('"');
    // 要转义的都是单字节，多字节字符的每个字节都不小于 0x80：按字节找，中间没碰到的整段抄
    let mut from = 0;
    for (i, &c) in s.as_bytes().iter().enumerate() {
        if c >= 0x20 && c != b'"' && c != b'\\' {
            continue;
        }
        out.push_str(&s[from..i]);
        from = i + 1;
        match c {
            b'"' => out.push_str("\\\""),
            b'\\' => out.push_str("\\\\"),
            0x8 => out.push_str("\\b"),
            0xc => out.push_str("\\f"),
            b'\n' => out.push_str("\\n"),
            b'\r' => out.push_str("\\r"),
            b'\t' => out.push_str("\\t"),
            c => {
                let _ = write!(out, "\\u{c:04x}");
            }
        }
    }
    out.push_str(&s[from..]);
    out.push('"');
}

/// 对象的键：以 $ 开头的多加一个 $（和标签分开）
pub fn write_key(out: &mut String, k: &str) {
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
        Value::Json(text) => out.push_str(text),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 逐字符的老写法，当标准
    fn slow_str(s: &str) -> String {
        let mut out = String::from("\"");
        for c in s.chars() {
            match c {
                '"' => out.push_str("\\\""),
                '\\' => out.push_str("\\\\"),
                '\u{8}' => out.push_str("\\b"),
                '\u{c}' => out.push_str("\\f"),
                '\n' => out.push_str("\\n"),
                '\r' => out.push_str("\\r"),
                '\t' => out.push_str("\\t"),
                c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
                c => out.push(c),
            }
        }
        out.push('"');
        out
    }

    #[test]
    fn 整数直接写和拿最短往返数字串排的一样() {
        let top = 9007199254740992u64;
        let mut xs: Vec<u64> = (1..200_000).chain((0..=53).flat_map(|k| [(1u64 << k) - 1, 1 << k, (1 << k) + 1])).collect();
        xs.extend((0..16).flat_map(|k| [10u64.pow(k) - 1, 10u64.pow(k), 10u64.pow(k) + 1]));
        let mut r = 0x9e3779b97f4a7c15u64;
        for i in 0..300_000 {
            r ^= r << 13;
            r ^= r >> 7;
            r ^= r << 17;
            xs.push(r >> (11 + i % 50));
        }
        for n in xs.into_iter().filter(|n| *n > 0 && *n <= top + 1) {
            for x in [n as f64, -(n as f64)] {
                assert_eq!(js_num(x), sci_text(x));
                let mut out = String::new();
                num_text(&mut out, x);
                assert_eq!(out, sci_text(x));
            }
        }
        for (x, want) in [(0.0, "0"), (-0.0, "0"), (0.5, "0.5"), (-1.25, "-1.25"), (1e21, "1e+21"), (9007199254740994.0, "9007199254740994")] {
            assert_eq!(js_num(x), want);
        }
        let mut out = String::new();
        num_text(&mut out, -0.0);
        assert_eq!(out, r#"{"$num":"-0"}"#);
    }

    #[test]
    fn 字符串整段抄和逐字符转义的一样() {
        let all: String = (0u32..0x300).chain([0x4e00, 0x9f99, 0xffff, 0x1f600]).filter_map(char::from_u32).collect();
        let mut cases = vec![String::new(), all.clone(), "\"\"\\\\".into(), "尾巴\n".into(), "\u{0}头".into()];
        cases.extend(all.chars().map(|c| format!("甲{c}b{c}{c}")));
        for s in cases {
            let mut out = String::new();
            write_str(&mut out, &s);
            assert_eq!(out, slow_str(&s));
        }
    }
}
