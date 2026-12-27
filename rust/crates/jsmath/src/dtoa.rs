//! 数转字符串：Number.prototype.toString()（十进制）、toFixed、整数的 toString(radix)。
//! 和 V8 src/numbers/conversions.cc 的 DoubleToCString、DoubleToFixedCString、
//! DoubleToRadixCString 出一样的字。十进制两种都按精确值算（大整数），不靠 Rust 的格式化。

use crate::big::Big;

/// 有限非负数拆成 m * 2^e（m 是整数）
fn decode(x: f64) -> (u64, i32) {
    let bits = x.to_bits();
    let be = ((bits >> 52) & 0x7FF) as i32;
    let frac = bits & ((1u64 << 52) - 1);
    if be == 0 {
        (frac, -1074)
    } else {
        (frac | (1u64 << 52), be - 1075)
    }
}

fn non_finite(x: f64) -> Option<String> {
    if x.is_nan() {
        Some("NaN".to_string())
    } else if x == f64::INFINITY {
        Some("Infinity".to_string())
    } else if x == f64::NEG_INFINITY {
        Some("-Infinity".to_string())
    } else {
        None
    }
}

/// Number.prototype.toString()（`${x}`、String(x) 一样）：能还原成同一个数的最短数字，
/// 最短的有两个时取离真值近的，一样近取末位偶数（V8 的 Grisu3 + bignum-dtoa）；
/// 再按 JS 的规矩摆小数点和指数（1e21 起、1e-7 起用指数），-0 写 "0"。
pub fn number_to_string(x: f64) -> String {
    if let Some(s) = non_finite(x) {
        return s;
    }
    if x == 0.0 {
        return "0".to_string();
    }
    let mut out = String::new();
    let v = if x < 0.0 {
        out.push('-');
        -x
    } else {
        x
    };
    if v < 9007199254740992.0 && v == v.trunc() {
        // 2^53 以内的整数：最短的就是它自己
        out.push_str(&(v as u64).to_string());
        return out;
    }
    let (digits, n) = shortest(v);
    let k = digits.len() as i32;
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
        out.push('e');
        out.push(if e < 0 { '-' } else { '+' });
        out.push_str(&e.abs().to_string());
    }
    out
}

/// 正有限数的最短十进制：返回数字串 s（末尾没有 0）和 n，值 = 0.s * 10^n
///
/// 在 2^(e-2) 为单位时，x、上界、下界都是整数 X = 4m、H = X + 2、L = X - 2（m 是 2^52
/// 且不是最小正规数时下界近一半，L = X - 1）。都乘上 10^j 使 X' 在 [1e19, 2e20) 之间，
/// 只留整数部分和「是不是精确」，之后全用 u128 算：区间宽至少 80 个单位，够判断。
/// 从个位往上找还能落在区间里的最高一位（和 Steele-White / V8 bignum-dtoa 逐位生成停的地方一样）。
fn shortest(v: f64) -> (String, i32) {
    let (m, e) = decode(v);
    let be = ((v.to_bits() >> 52) & 0x7FF) as i32;
    let even = m & 1 == 0; // 尾数是偶数时，正好落在边界上也读回 x
    let asym = m == 1u64 << 52 && be > 1;
    let xs = 4 * m;
    let ls = if asym { xs - 1 } else { xs - 2 };
    let hs = xs + 2;

    let b = 63 - m.leading_zeros() as i32 + e; // v 在 [2^b, 2^(b+1))
    let est = ((b as i64 * 1_292_913_986) >> 32) as i32; // floor(b * log10(2))
    let j = 19 - est;
    let a = e - 2;
    let [(l, lex), (xq, xex), (h, hex)] = scale3([ls, xs, hs], a, j);

    let lo_ok = |c: u128| if even && lex { c >= l } else { c > l };
    let hi_ok = |c: u128| if even || !hex { c <= h } else { c < h };

    // 个位上一定有候选；往上一位一位试，直到这一位上 X' 两边的整数都不在区间里
    let mut p = 0i32;
    let mut pw = 1u128;
    loop {
        let np = pw * 10;
        let c1 = xq / np * np;
        if !((c1 > 0 && lo_ok(c1)) || hi_ok(c1 + np)) {
            break;
        }
        p += 1;
        pw = np;
    }
    let c1 = xq / pw * pw;
    let c2 = c1 + pw;
    let ok1 = c1 > 0 && lo_ok(c1);
    let ok2 = hi_ok(c2);
    let c = if ok1 && ok2 {
        // 两个都行：取近的。pw 是偶数（p >= 1），所以只看 xq 就能比
        let two_x = 2 * xq;
        let mid = c1 + c2;
        if two_x < mid {
            c1
        } else if two_x > mid || !xex {
            c2
        } else if (c1 / pw).is_multiple_of(2) {
            c1 // 正好在中间：末位取偶数
        } else {
            c2
        }
    } else if ok1 {
        c1
    } else {
        c2
    };
    let mut s = c / pw;
    let mut exp10 = p - j; // 值 = s * 10^exp10
    while s.is_multiple_of(10) {
        s /= 10;
        exp10 += 1;
    }
    let digits = s.to_string();
    let n = digits.len() as i32 + exp10;
    (digits, n)
}

/// 三个数 s 各算 floor(s * 2^a * 10^j) 和是否精确
fn scale3(s: [u64; 3], a: i32, j: i32) -> [(u128, bool); 3] {
    if a >= 0 && j >= 0 {
        // x >= 2^54 且 < 1e20 左右：u128 放得下，都精确
        let p = 10u128.pow(j as u32);
        s.map(|v| (((v as u128) << a) * p, true))
    } else if a >= 0 {
        // 大数：除以 10^-j
        s.map(|v| {
            let mut n = Big::from_u64(v);
            n.shl(a as u32);
            let sticky = n.div_pow10_sticky((-j) as u32);
            (n.to_u128(), !sticky)
        })
    } else {
        // 小数：乘 10^j 再右移（这时 x < 2^55，j 一定 > 0）
        debug_assert!(j >= 0);
        let mut p = Big::from_u64(1);
        p.mul_pow10(j as u32);
        s.map(|v| {
            let mut n = p.mul_u64(v);
            let sticky = n.shr_sticky((-a) as u32);
            (n.to_u128(), !sticky)
        })
    }
}

/// Number.prototype.toFixed(digits)：二进制值的精确十进制，平局往绝对值大的方向进；
/// |x| >= 1e21 时同 toString()。负数（不含 -0）带 "-"，舍成 0 也带（"-0.00"）。
/// digits 超过 100 时 JS 抛 RangeError，这里 panic。
pub fn to_fixed(x: f64, digits: u32) -> String {
    assert!(digits <= 100, "toFixed 的位数只能是 0..=100");
    if let Some(s) = non_finite(x) {
        return s;
    }
    let neg = x < 0.0;
    let v = x.abs();
    if v >= 1e21 {
        return number_to_string(x);
    }
    let (m, e) = decode(v);
    let n = if e >= 0 {
        let mut t = Big::from_u64(m);
        t.shl(e as u32);
        t.mul_pow10(digits);
        t
    } else {
        // floor((m * 10^digits + 2^(-e-1)) / 2^-e)：加半个再截断
        let mut t = Big::from_u64(m);
        t.mul_pow10(digits);
        let mut half = Big::from_u64(1);
        half.shl((-e - 1) as u32);
        t.add(&half);
        t.shr_sticky((-e) as u32);
        t
    };
    let mut s = n.to_decimal();
    let f = digits as usize;
    if f > 0 {
        if s.len() <= f {
            s = "0".repeat(f + 1 - s.len()) + &s;
        }
        s.insert(s.len() - f, '.');
    }
    if neg {
        s.insert(0, '-');
    }
    s
}

/// 整数的 Number.prototype.toString(radix)，radix 2..=36（规划器用
/// `Math.floor(r * 2 ** 31).toString(36)`）。照 V8 DoubleToRadixCString 的整数部分：
/// 商还 >= 2^53 时低位直接写 0，不是精确换算。radix 10 同 toString()。
/// 不是整数时 panic（小数部分的算法没移）。
pub fn int_to_string_radix(x: f64, radix: u32) -> String {
    const CHARS: &[u8; 36] = b"0123456789abcdefghijklmnopqrstuvwxyz";
    assert!((2..=36).contains(&radix), "radix 只能是 2..=36");
    if radix == 10 {
        return number_to_string(x);
    }
    if let Some(s) = non_finite(x) {
        return s;
    }
    assert!(x == x.trunc(), "int_to_string_radix 只管整数");
    let neg = x < 0.0;
    let mut integer = x.abs();
    let r = radix as f64;
    let mut buf = Vec::new(); // 从低位往高位写
    while integer / r >= 9007199254740992.0 {
        integer /= r;
        buf.push(b'0');
    }
    loop {
        let rem = integer % r; // V8 的 Modulo，即 fmod，精确
        buf.push(CHARS[rem as usize]);
        integer = (integer - rem) / r;
        if integer <= 0.0 {
            break;
        }
    }
    if neg {
        buf.push(b'-');
    }
    buf.reverse();
    String::from_utf8(buf).expect("都是 ASCII")
}
