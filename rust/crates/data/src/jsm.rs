//! JS 的数值规矩，本 crate 用到的都在这里。超越函数、hypot、Math.round、Math.max / min、toFixed、数转字符串都转给 jsmath
//! （和 V8 逐位一样，一个算法只放一处）；字符串转数、JS 的空白这几样 jsmath 没有，还在这里。

/// Math.cos
pub(crate) fn cos(x: f64) -> f64 {
    jsmath::cos(x)
}

/// Math.sin
pub(crate) fn sin(x: f64) -> f64 {
    jsmath::sin(x)
}

/// `x ** y`、Math.pow
pub(crate) fn pow(x: f64, y: f64) -> f64 {
    jsmath::pow(x, y)
}

/// Math.hypot：V8 的算法（builtins/math.tq 的 MathHypot）：有 ±∞ 得 ∞，再有 NaN 得 NaN，全 0 得 +0；
/// 否则都除以最大的那个、Kahan 求和、开方再乘回去。只用加减乘除和 sqrt，和 std 的 hypot 结果不一样
pub(crate) fn hypot(xs: &[f64]) -> f64 {
    jsmath::hypot(xs)
}

/// Math.round：最近的整数，正好一半往 +∞（-2.5 → -2），(-0.5, -0] 得 -0。照 V8 的 Float64Round：先 ceil，多了 0.5 以上再减 1
pub(crate) fn round(x: f64) -> f64 {
    jsmath::round(x)
}

/// Math.max(a, b)：有 NaN 得 NaN，+0 比 -0 大（f64::max 会跳过 NaN）
pub(crate) fn max(a: f64, b: f64) -> f64 {
    jsmath::max(a, b)
}

/// Math.min(a, b)：有 NaN 得 NaN，-0 比 +0 小
pub(crate) fn min(a: f64, b: f64) -> f64 {
    jsmath::min(a, b)
}

/// Math.max(...xs)：空的得 -∞
pub(crate) fn max_of(xs: impl IntoIterator<Item = f64>) -> f64 {
    let v: Vec<f64> = xs.into_iter().collect();
    jsmath::max_of(&v)
}

/// Math.min(...xs)：空的得 +∞
pub(crate) fn min_of(xs: impl IntoIterator<Item = f64>) -> f64 {
    let v: Vec<f64> = xs.into_iter().collect();
    jsmath::min_of(&v)
}

/// Number.prototype.toFixed(digits)：按 x 的精确十进制值取 digits 位小数，正好一半取绝对值大的那个（Rust 的 {:.N} 是取偶数）
pub(crate) fn to_fixed(x: f64, digits: u32) -> String {
    jsmath::to_fixed(x, digits)
}

/// `+x.toFixed(digits)`：toFixed 再读回成数
pub(crate) fn fixed(x: f64, digits: u32) -> f64 {
    string_to_number(&to_fixed(x, digits))
}

/// Number → String（JS 的 Number::toString）：最短能读回原数的写法，-0 写 "0"，21 位以上和很小的数用 e 记法
pub(crate) fn num_to_string(x: f64) -> String {
    jsmath::number_to_string(x)
}

/// JS 的空白（String.prototype.trim、StringToNumber 去掉的）：比 Rust 的 is_whitespace 多 U+FEFF、少 U+0085
pub(crate) fn is_js_space(c: char) -> bool {
    matches!(
        c,
        '\u{9}' | '\u{a}' | '\u{b}' | '\u{c}' | '\u{d}' | ' ' | '\u{a0}' | '\u{1680}' | '\u{2000}'
            ..='\u{200a}'
                | '\u{2028}'
                | '\u{2029}'
                | '\u{202f}'
                | '\u{205f}'
                | '\u{3000}'
                | '\u{feff}'
    )
}

/// String.prototype.trim
pub(crate) fn trim(s: &str) -> &str {
    s.trim_matches(is_js_space)
}

/// 把二进制位（高位在前）按「就近、一半取偶」变成 f64，太大得 ∞（StringToNumber 的 0x / 0o / 0b 用）
fn bits_to_f64(bits: &[u8]) -> f64 {
    let start = bits.iter().position(|&b| b == 1);
    let Some(start) = start else { return 0.0 };
    let bits = &bits[start..];
    let total = bits.len() as i64;
    if total <= 53 {
        let mut m = 0u64;
        for &b in bits {
            m = (m << 1) | b as u64;
        }
        return m as f64;
    }
    let mut m = 0u64;
    for &b in &bits[..53] {
        m = (m << 1) | b as u64;
    }
    let guard = bits[53] == 1;
    let sticky = bits[54..].contains(&1);
    let mut exp = total - 53;
    if guard && (sticky || m & 1 == 1) {
        m += 1;
        if m == 1u64 << 53 {
            m >>= 1;
            exp += 1;
        }
    }
    // m 在 [2^52, 2^53)，值 = m × 2^exp
    if exp + 52 > 1023 {
        return f64::INFINITY;
    }
    let scale = f64::from_bits(((exp + 1023) as u64) << 52);
    m as f64 * scale
}

/// StringToNumber（JS 的 Number(字符串)）：去掉两头空白，空的得 0；十进制、0x / 0o / 0b、±Infinity，别的得 NaN
pub(crate) fn string_to_number(s: &str) -> f64 {
    // TODO(jsmath)：jsmath 有字符串转数的话换成它的
    let t = trim(s);
    if t.is_empty() {
        return 0.0;
    }
    let b = t.as_bytes();
    if b.len() > 2 && b[0] == b'0' {
        let radix = match b[1] {
            b'x' | b'X' => Some(16u32),
            b'o' | b'O' => Some(8),
            b'b' | b'B' => Some(2),
            _ => None,
        };
        if let Some(radix) = radix {
            let per = radix.trailing_zeros() as usize;
            let mut bits = Vec::with_capacity((b.len() - 2) * per);
            for &c in &b[2..] {
                let Some(d) = (c as char).to_digit(radix) else {
                    return f64::NAN;
                };
                for i in (0..per).rev() {
                    bits.push(((d >> i) & 1) as u8);
                }
            }
            return bits_to_f64(&bits);
        }
    }
    let (neg, rest) = match b[0] {
        b'+' => (false, &t[1..]),
        b'-' => (true, &t[1..]),
        _ => (false, t),
    };
    if rest == "Infinity" {
        return if neg {
            f64::NEG_INFINITY
        } else {
            f64::INFINITY
        };
    }
    // 十进制：数字 [. 数字] [e [+-] 数字]，小数点两边至少一边有数字
    let r = rest.as_bytes();
    let mut i = 0;
    let digits = |i: &mut usize| {
        let s = *i;
        while *i < r.len() && r[*i].is_ascii_digit() {
            *i += 1;
        }
        *i - s
    };
    let mut n = digits(&mut i);
    if i < r.len() && r[i] == b'.' {
        i += 1;
        n += digits(&mut i);
    }
    if n == 0 {
        return f64::NAN;
    }
    if i < r.len() && (r[i] == b'e' || r[i] == b'E') {
        i += 1;
        if i < r.len() && (r[i] == b'+' || r[i] == b'-') {
            i += 1;
        }
        if digits(&mut i) == 0 {
            return f64::NAN;
        }
    }
    if i != r.len() {
        return f64::NAN;
    }
    // 格式已经查过，Rust 的解析是正确舍入的，和 JS 一样
    let v: f64 = rest.parse().expect("十进制格式已查过");
    if neg {
        -v
    } else {
        v
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_like_v8() {
        let cases = [
            (-0.3, -0.0),
            (-0.5, -0.0),
            (-0.0, -0.0),
            (0.0, 0.0),
            (0.5, 1.0),
            (-2.5, -2.0),
            (2.5, 3.0),
            (0.49999999999999994, 0.0),
            (-1.5, -1.0),
            (4503599627370497.0, 4503599627370497.0),
        ];
        for (x, want) in cases {
            let got = round(x);
            assert_eq!(got.to_bits(), f64::to_bits(want), "round({x})");
        }
        assert!(round(f64::NAN).is_nan());
        assert_eq!(round(f64::INFINITY), f64::INFINITY);
    }

    #[test]
    fn max_min_zero_nan() {
        assert!(max(0.0, -0.0).is_sign_positive() && max(-0.0, 0.0).is_sign_positive());
        assert!(min(0.0, -0.0).is_sign_negative() && min(-0.0, 0.0).is_sign_negative());
        assert!(max(1.0, f64::NAN).is_nan() && min(f64::NAN, 1.0).is_nan());
        assert_eq!(max_of([]), f64::NEG_INFINITY);
        assert_eq!(min_of([]), f64::INFINITY);
    }

    #[test]
    fn to_fixed_exact() {
        assert_eq!(to_fixed(0.03125, 4), "0.0313");
        assert_eq!(to_fixed(28.799999999999997, 1), "28.8");
        assert_eq!(to_fixed(0.05, 1), "0.1"); // 0.05 比 0.05 大一点
        assert_eq!(to_fixed(0.25, 1), "0.3"); // 正好一半取大的
        assert_eq!(to_fixed(-0.25, 1), "-0.3");
        assert_eq!(to_fixed(-0.0, 1), "0.0");
        assert_eq!(to_fixed(-0.01, 1), "-0.0");
        assert_eq!(to_fixed(1.005, 2), "1.00");
        assert_eq!(to_fixed(123.0, 0), "123");
        assert_eq!(to_fixed(1e21, 2), "1e+21");
        assert!(fixed(-0.01, 1).is_sign_negative());
    }

    #[test]
    fn num_to_string_like_js() {
        let cases = [
            (0.1, "0.1"),
            (-0.0, "0"),
            (1e21, "1e+21"),
            (1e20, "100000000000000000000"),
            (123.456, "123.456"),
            (1e-7, "1e-7"),
            (1.5e-7, "1.5e-7"),
            (0.000001, "0.000001"),
            (2.5e25, "2.5e+25"),
            (-42.0, "-42"),
        ];
        for (x, want) in cases {
            assert_eq!(num_to_string(x), want);
        }
    }

    #[test]
    fn string_to_number_like_js() {
        let cases: [(&str, f64); 14] = [
            ("", 0.0),
            ("  12  ", 12.0),
            ("0x10", 16.0),
            ("0b101", 5.0),
            ("0o17", 15.0),
            ("6e1", 60.0),
            (".5", 0.5),
            ("5.", 5.0),
            ("-Infinity", f64::NEG_INFINITY),
            ("+1.5e-3", 0.0015),
            ("\u{feff}7\u{a0}", 7.0),
            ("1e400", f64::INFINITY),
            ("0x1fffffffffffff1", 144115188075855860.0),
            ("0x20000000000000100", 36893488147419103000.0),
        ];
        for (s, want) in cases {
            assert_eq!(string_to_number(s).to_bits(), want.to_bits(), "{s:?}");
        }
        for s in [
            "inf",
            "nan",
            "1_000",
            "12px",
            "-0x10",
            ".",
            "e5",
            "1e",
            "\u{85}1",
            "Infinityx",
            "0x",
        ] {
            assert!(string_to_number(s).is_nan(), "{s:?}");
        }
        assert!(string_to_number("-0").is_sign_negative());
    }

    #[test]
    fn hypot_like_v8() {
        assert_eq!(hypot(&[3.0, 4.0]), 5.0);
        assert_eq!(hypot(&[]), 0.0);
        assert!(hypot(&[-0.0, -0.0]).is_sign_positive());
        assert_eq!(hypot(&[f64::NAN, f64::INFINITY]), f64::INFINITY);
        assert!(hypot(&[f64::NAN, 1.0]).is_nan());
    }
}
