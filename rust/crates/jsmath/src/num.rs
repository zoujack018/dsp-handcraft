//! JS 的数值规矩：Math.round、sign、max、min、ToInt32 / ToUint32、imul、clz32、fround。

/// Math.round：平局往 +∞，保留 -0（Math.round(-0.5) 是 -0，Math.round(-2.5) 是 -2）。
/// 照 V8 的 CSA Float64Round：先向上取整，多了半个以上再减 1。f64::round 是远离 0，不一样。
pub fn round(x: f64) -> f64 {
    let c = x.ceil();
    if c - 0.5 <= x {
        c
    } else {
        c - 1.0
    }
}

/// Math.sign：±0 和 NaN 原样返回（f64::signum 会把 ±0 变成 ±1）
pub fn sign(x: f64) -> f64 {
    if x < 0.0 {
        -1.0
    } else if x > 0.0 {
        1.0
    } else {
        x
    }
}

/// Math.max(a, b)：有 NaN 得 NaN，+0 比 -0 大（f64::max 会忽略 NaN）
pub fn max(a: f64, b: f64) -> f64 {
    if a.is_nan() || b.is_nan() {
        f64::NAN
    } else if a > b {
        a
    } else if b > a {
        b
    } else {
        f64::from_bits(a.to_bits() & b.to_bits()) // 相等：两个都是 -0 才得 -0
    }
}

/// Math.min(a, b)：有 NaN 得 NaN，-0 比 +0 小
pub fn min(a: f64, b: f64) -> f64 {
    if a.is_nan() || b.is_nan() {
        f64::NAN
    } else if a < b {
        a
    } else if b < a {
        b
    } else {
        f64::from_bits(a.to_bits() | b.to_bits()) // 相等：有一个 -0 就得 -0
    }
}

/// Math.max(...xs)：空的得 -Infinity
pub fn max_of(xs: &[f64]) -> f64 {
    xs.iter().fold(f64::NEG_INFINITY, |m, &x| max(m, x))
}

/// Math.min(...xs)：空的得 +Infinity
pub fn min_of(xs: &[f64]) -> f64 {
    xs.iter().fold(f64::INFINITY, |m, &x| min(m, x))
}

/// ECMAScript ToUint32（`x >>> 0`）：NaN、±∞ 得 0，向 0 截断后对 2^32 取模。
/// Rust 的 `as u32` 是饱和的，不一样。
pub fn to_uint32(x: f64) -> u32 {
    let bits = x.to_bits();
    let be = ((bits >> 52) & 0x7FF) as i32;
    if be == 0x7FF || be < 0x3FF {
        return 0; // NaN、±∞，或 |x| < 1
    }
    let m = (bits & ((1u64 << 52) - 1)) | (1u64 << 52);
    let e = be - 1075; // |x| = m * 2^e
    let v = if e >= 32 {
        0 // 低 32 位全是 0
    } else if e >= 0 {
        (m << e) as u32 // 只要低 32 位，高位溢出无所谓
    } else {
        (m >> -e) as u32 // e >= -52
    };
    if bits >> 63 != 0 {
        v.wrapping_neg()
    } else {
        v
    }
}

/// ECMAScript ToInt32（`x | 0`）
pub fn to_int32(x: f64) -> i32 {
    to_uint32(x) as i32
}

/// Math.imul：两边先 ToInt32，乘积对 2^32 回绕
pub fn imul(a: f64, b: f64) -> i32 {
    to_int32(a).wrapping_mul(to_int32(b))
}

/// Math.clz32：ToUint32 后数前导 0
pub fn clz32(x: f64) -> u32 {
    to_uint32(x).leading_zeros()
}

/// Math.fround：就近舍入到 f32 再转回（`as f32` 就是就近偶数舍入）
pub fn fround(x: f64) -> f64 {
    (x as f32) as f64
}
