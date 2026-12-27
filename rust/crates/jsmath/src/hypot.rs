//! Math.hypot：照 V8 src/builtins/math.tq。0~3 个参数走 FastMathHypot（2 个、3 个参数的
//! 算法和 4 个以上不一样），4 个以上走 MathHypot 的慢路（除以最大值再做 Kahan 求和）。
//! 不是 libm 的 hypot，也不是 sqrt(a*a + b*b)。

use crate::num::max;

/// Math.hypot(a, b)
pub fn hypot2(a: f64, b: f64) -> f64 {
    let a = a.abs();
    let b = b.abs();
    if a == f64::INFINITY || b == f64::INFINITY {
        return f64::INFINITY; // 有无穷就是无穷，哪怕另一个是 NaN
    }
    let m = max(a, b); // Float64Max：有 NaN 得 NaN
    if m.is_nan() {
        return f64::NAN;
    }
    if m == 0.0 {
        return 0.0;
    }
    ((a / m) * (a / m) + (b / m) * (b / m)).sqrt() * m
}

/// Math.hypot(a, b, c)
pub fn hypot3(a: f64, b: f64, c: f64) -> f64 {
    let a = a.abs();
    let b = b.abs();
    let c = c.abs();
    if a == f64::INFINITY || b == f64::INFINITY || c == f64::INFINITY {
        return f64::INFINITY;
    }
    let m = max(max(a, b), c);
    if m.is_nan() {
        return f64::NAN;
    }
    if m == 0.0 {
        return 0.0;
    }
    let power_a = (a / m) * (a / m);
    let power_b = (b / m) * (b / m);
    let compensation = (power_a + power_b) - power_a - power_b;
    let power_c = (c / m) * (c / m) - compensation;
    (power_a + power_b + power_c).sqrt() * m
}

/// Math.hypot(...args)，任意个参数
pub fn hypot(args: &[f64]) -> f64 {
    match *args {
        [] => 0.0,
        [a] => a.abs(),
        [a, b] => hypot2(a, b),
        [a, b, c] => hypot3(a, b, c),
        _ => hypot_slow(args),
    }
}

/// MathHypot 的慢路（4 个参数以上）
fn hypot_slow(args: &[f64]) -> f64 {
    let mut one_arg_is_nan = false;
    let mut m = 0.0f64;
    for &v in args {
        if v.is_nan() {
            one_arg_is_nan = true;
        } else {
            let a = v.abs();
            if a > m {
                m = a;
            }
        }
    }
    if m == f64::INFINITY {
        return f64::INFINITY;
    } else if one_arg_is_nan {
        return f64::NAN;
    } else if m == 0.0 {
        return 0.0;
    }
    // 除以最大值防上溢，Kahan 求和
    let mut sum = 0.0f64;
    let mut compensation = 0.0f64;
    for &v in args {
        let n = v.abs() / m;
        let summand = n * n - compensation;
        let preliminary = sum + summand;
        compensation = (preliminary - sum) - summand;
        sum = preliminary;
    }
    sum.sqrt() * m
}
