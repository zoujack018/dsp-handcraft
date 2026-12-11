//! exp、log、asin、acos、atan、atan2：照抄 V8 src/base/ieee754.cc 里的 fdlibm（V8 14.6）。
//! 常数照 V8 源码写十进制，注释里是位；运算的先后、括号一处不改。
//!
//! 每个函数带 `const F: bool`：F = true 时，凡是 clang 会收缩成 FMA 的地方（同一个表达式里
//! 一个乘积直接做加减的操作数，两边都是乘积时取左边那个）用 `ma` 做一次舍入的乘加；
//! F = false 时就是源码原样的先乘后加。见 crate 根的说明。
//! C 里有符号整数可能回绕的地方用 wrapping_*，免得调试版溢出报错。

// 常数和写法照抄 V8 源码（十进制常数、x - x 造 NaN、pi 的字面量），不改成 Rust 的惯用写法
#![allow(clippy::excessive_precision, clippy::approx_constant, clippy::eq_op)]

use crate::{from_words, hi, lo, ma, set_hi, set_lo};

/// Math.exp（ieee754.cc 的 exp，FreeBSD 版 e_exp.c，外加 V8 的 exp(1) = E 特例）
pub fn exp<const F: bool>(x: f64) -> f64 {
    const ONE: f64 = 1.0;
    const HALF: [f64; 2] = [0.5, -0.5];
    const O_THRESHOLD: f64 = 7.09782712893383973096e+02; // 0x40862E42 FEFA39EF
    const U_THRESHOLD: f64 = -7.45133219101941108420e+02; // 0xc0874910 D52D3051
    const LN2HI: [f64; 2] = [
        6.93147180369123816490e-01,  // 0x3fe62e42 fee00000
        -6.93147180369123816490e-01, // 0xbfe62e42 fee00000
    ];
    const LN2LO: [f64; 2] = [
        1.90821492927058770002e-10,  // 0x3dea39ef 35793c76
        -1.90821492927058770002e-10, // 0xbdea39ef 35793c76
    ];
    const INVLN2: f64 = 1.44269504088896338700e+00; // 0x3ff71547 652b82fe
    const P1: f64 = 1.66666666666666019037e-01; // 0x3FC55555 5555553E
    const P2: f64 = -2.77777777770155933842e-03; // 0xBF66C16C 16BEBD93
    const P3: f64 = 6.61375632143793436117e-05; // 0x3F11566A AF25DE2C
    const P4: f64 = -1.65339022054652515390e-06; // 0xBEBBBD41 C5D26BF1
    const P5: f64 = 4.13813679705723846039e-08; // 0x3E663769 72BEA4D0
    const E: f64 = 2.718281828459045; // 0x4005bf0a 8b145769
    const HUGE: f64 = 1.0e+300;
    const TWOM1000: f64 = 9.33263618503218878990e-302; // 2**-1000
    const TWO1023: f64 = 8.988465674311579539e307; // 0x1p1023

    let mut x = x;
    let mut hi_ = 0.0;
    let mut lo_ = 0.0;
    let mut k: i32 = 0;

    let mut hx = hi(x) as u32;
    let xsb = ((hx >> 31) & 1) as usize; // x 的符号位
    hx &= 0x7FFF_FFFF; // |x| 的高字

    // 非有限值、上溢、下溢
    if hx >= 0x4086_2E42 {
        if hx >= 0x7FF0_0000 {
            if ((hx & 0xF_FFFF) | lo(x)) != 0 {
                return x + x; // NaN
            }
            return if xsb == 0 { x } else { 0.0 }; // exp(±inf) = {inf, 0}
        }
        if x > O_THRESHOLD {
            return HUGE * HUGE;
        }
        if x < U_THRESHOLD {
            return TWOM1000 * TWOM1000;
        }
    }

    // 约化参数
    if hx > 0x3FD6_2E42 {
        // |x| > 0.5 ln2
        if hx < 0x3FF0_A2B2 {
            // 且 |x| < 1.5 ln2。V8 特意让 exp(1) 返回 E（按下面算最后一位会错）
            if x == 1.0 {
                return E;
            }
            hi_ = x - LN2HI[xsb];
            lo_ = LN2LO[xsb];
            k = 1 - xsb as i32 - xsb as i32;
        } else {
            k = ma::<F>(INVLN2, x, HALF[xsb]) as i32; // invln2 * x + halF[xsb]
            let t = k as f64;
            hi_ = ma::<F>(-t, LN2HI[0], x); // x - t * ln2HI[0]，乘积是精确的
            lo_ = t * LN2LO[0];
        }
        x = hi_ - lo_;
    } else if hx < 0x3E30_0000 {
        // |x| < 2**-28
        if HUGE + x > ONE {
            return ONE + x;
        }
    } else {
        k = 0;
    }

    // x 已在主区间
    let t = x * x;
    let twopk = if k >= -1021 {
        from_words((0x3FF0_0000 + (k << 20)) as u32, 0)
    } else {
        from_words((0x3FF0_0000 + ((k + 1000) << 20)) as u32, 0)
    };
    // c = x - t * (P1 + t * (P2 + t * (P3 + t * (P4 + t * P5))))
    let c = ma::<F>(
        -t,
        ma::<F>(t, ma::<F>(t, ma::<F>(t, ma::<F>(t, P5, P4), P3), P2), P1),
        x,
    );
    if k == 0 {
        return ONE - ((x * c) / (c - 2.0) - x);
    }
    let y = ONE - ((lo_ - (x * c) / (2.0 - c)) - hi_);
    if k >= -1021 {
        if k == 1024 {
            return y * 2.0 * TWO1023;
        }
        y * twopk
    } else {
        y * twopk * TWOM1000
    }
}

/// Math.log（ieee754.cc 的 log，fdlibm e_log.c）
pub fn log<const F: bool>(x: f64) -> f64 {
    const LN2_HI: f64 = 6.93147180369123816490e-01; // 3fe62e42 fee00000
    const LN2_LO: f64 = 1.90821492927058770002e-10; // 3dea39ef 35793c76
    const TWO54: f64 = 1.80143985094819840000e+16; // 43500000 00000000
    const LG1: f64 = 6.666666666666735130e-01; // 3FE55555 55555593
    const LG2: f64 = 3.999999999940941908e-01; // 3FD99999 9997FA04
    const LG3: f64 = 2.857142874366239149e-01; // 3FD24924 94229359
    const LG4: f64 = 2.222219843214978396e-01; // 3FCC71C5 1D8E78AF
    const LG5: f64 = 1.818357216161805012e-01; // 3FC74664 96CB03DE
    const LG6: f64 = 1.531383769920937332e-01; // 3FC39A09 D078C69F
    const LG7: f64 = 1.479819860511658591e-01; // 3FC2F112 DF3E5244
    const ZERO: f64 = 0.0;

    let mut x = x;
    let mut hx = hi(x);
    let lx = lo(x);
    let mut k: i32 = 0;

    if hx < 0x0010_0000 {
        // x < 2**-1022
        if ((hx & 0x7FFF_FFFF) as u32 | lx) == 0 {
            return -TWO54 / ZERO; // log(±0) = -inf
        }
        if hx < 0 {
            return (x - x) / ZERO; // log(负数) = NaN
        }
        k -= 54;
        x *= TWO54; // 次正规数先放大
        hx = hi(x);
    }
    if hx >= 0x7FF0_0000 {
        return x + x;
    }
    k += (hx >> 20) - 1023;
    hx &= 0x000F_FFFF;
    let i = (hx + 0x95F64) & 0x10_0000;
    x = set_hi(x, (hx | (i ^ 0x3FF0_0000)) as u32); // 规格化成 x 或 x/2
    k += i >> 20;
    let f = x - 1.0;
    if (0x000F_FFFF & (2 + hx)) < 3 {
        // -2**-20 <= f < 2**-20
        if f == ZERO {
            if k == 0 {
                return ZERO;
            }
            let dk = k as f64;
            return ma::<F>(dk, LN2_HI, dk * LN2_LO); // dk * ln2_hi + dk * ln2_lo
        }
        let r = f * f * ma::<F>(-0.33333333333333333, f, 0.5); // f * f * (0.5 - 0.33333333333333333 * f)
        if k == 0 {
            return f - r;
        }
        let dk = k as f64;
        // dk * ln2_hi - ((R - dk * ln2_lo) - f)
        return ma::<F>(dk, LN2_HI, -(ma::<F>(-dk, LN2_LO, r) - f));
    }
    let s = f / (2.0 + f);
    let dk = k as f64;
    let z = s * s;
    let mut i = hx - 0x6147A;
    let w = z * z;
    let j = 0x6B851 - hx;
    let t1 = w * ma::<F>(w, ma::<F>(w, LG6, LG4), LG2); // w * (Lg2 + w * (Lg4 + w * Lg6))
    let t2 = z * ma::<F>(w, ma::<F>(w, ma::<F>(w, LG7, LG5), LG3), LG1); // z * (Lg1 + w * (Lg3 + w * (Lg5 + w * Lg7)))
    i |= j;
    let r = t2 + t1;
    if i > 0 {
        let hfsq = 0.5 * f * f;
        if k == 0 {
            f - ma::<F>(-s, hfsq + r, hfsq) // f - (hfsq - s * (hfsq + R))
        } else {
            // dk * ln2_hi - ((hfsq - (s * (hfsq + R) + dk * ln2_lo)) - f)
            ma::<F>(
                dk,
                LN2_HI,
                -((hfsq - ma::<F>(s, hfsq + r, dk * LN2_LO)) - f),
            )
        }
    } else if k == 0 {
        ma::<F>(-s, f - r, f) // f - s * (f - R)
    } else {
        // dk * ln2_hi - ((s * (f - R) - dk * ln2_lo) - f)
        ma::<F>(dk, LN2_HI, -(ma::<F>(s, f - r, -(dk * LN2_LO)) - f))
    }
}

// asin、acos 共用的有理式系数
const PS0: f64 = 1.66666666666666657415e-01; // 0x3FC55555 55555555
const PS1: f64 = -3.25565818622400915405e-01; // 0xBFD4D612 03EB6F7D
const PS2: f64 = 2.01212532134862925881e-01; // 0x3FC9C155 0E884455
const PS3: f64 = -4.00555345006794114027e-02; // 0xBFA48228 B5688F3B
const PS4: f64 = 7.91534994289814532176e-04; // 0x3F49EFE0 7501B288
const PS5: f64 = 3.47933107596021167570e-05; // 0x3F023DE1 0DFDF709
const QS1: f64 = -2.40339491173441421878e+00; // 0xC0033A27 1C8A2D4B
const QS2: f64 = 2.02094576023350569471e+00; // 0x40002AE5 9C598AC8
const QS3: f64 = -6.88283971605453293030e-01; // 0xBFE6066C 1B8D0159
const QS4: f64 = 7.70381505559019352791e-02; // 0x3FB3B8C5 B12E9282
const PIO2_HI: f64 = 1.57079632679489655800e+00; // 0x3FF921FB 54442D18
const PIO2_LO: f64 = 6.12323399573676603587e-17; // 0x3C91A626 33145C07

/// t * (pS0 + t * (pS1 + t * (pS2 + t * (pS3 + t * (pS4 + t * pS5)))))
#[inline(always)]
fn asin_p<const F: bool>(t: f64) -> f64 {
    t * ma::<F>(
        t,
        ma::<F>(
            t,
            ma::<F>(t, ma::<F>(t, ma::<F>(t, PS5, PS4), PS3), PS2),
            PS1,
        ),
        PS0,
    )
}

/// one + t * (qS1 + t * (qS2 + t * (qS3 + t * qS4)))
#[inline(always)]
fn asin_q<const F: bool>(t: f64) -> f64 {
    ma::<F>(
        t,
        ma::<F>(t, ma::<F>(t, ma::<F>(t, QS4, QS3), QS2), QS1),
        1.0,
    )
}

/// Math.asin（ieee754.cc 的 asin，fdlibm e_asin.c）
pub fn asin<const F: bool>(x: f64) -> f64 {
    const ONE: f64 = 1.0;
    const HUGE: f64 = 1.000e+300;
    const PIO4_HI: f64 = 7.85398163397448278999e-01; // 0x3FE921FB 54442D18

    let mut t = 0.0;
    let hx = hi(x);
    let ix = hx & 0x7FFF_FFFF;
    if ix >= 0x3FF0_0000 {
        // |x| >= 1
        if ((ix - 0x3FF0_0000) as u32 | lo(x)) == 0 {
            return ma::<F>(x, PIO2_HI, x * PIO2_LO); // asin(±1) = ±pi/2
        }
        return (x - x) / (x - x); // |x| > 1：NaN
    } else if ix < 0x3FE0_0000 {
        // |x| < 0.5
        if ix < 0x3E40_0000 {
            // |x| < 2**-27
            if HUGE + x > ONE {
                return x;
            }
        } else {
            t = x * x;
        }
        let p = asin_p::<F>(t);
        let q = asin_q::<F>(t);
        let w = p / q;
        return ma::<F>(x, w, x); // x + x * w
    }
    // 1 > |x| >= 0.5
    let w = ONE - x.abs();
    t = w * 0.5;
    let mut p = asin_p::<F>(t);
    let mut q = asin_q::<F>(t);
    let s = t.sqrt();
    if ix >= 0x3FEF_3333 {
        // |x| > 0.975
        let w = p / q;
        t = PIO2_HI - ma::<F>(2.0, ma::<F>(s, w, s), -PIO2_LO); // pio2_hi - (2.0 * (s + s * w) - pio2_lo)
    } else {
        let w = set_lo(s, 0);
        let c = ma::<F>(-w, w, t) / (s + w); // (t - w * w) / (s + w)
        let r = p / q;
        p = ma::<F>(2.0 * s, r, -ma::<F>(-2.0, c, PIO2_LO)); // 2.0 * s * r - (pio2_lo - 2.0 * c)
        q = ma::<F>(-2.0, w, PIO4_HI); // pio4_hi - 2.0 * w
        t = PIO4_HI - (p - q);
    }
    if hx > 0 {
        t
    } else {
        -t
    }
}

/// Math.acos（ieee754.cc 的 acos，fdlibm e_acos.c）
pub fn acos<const F: bool>(x: f64) -> f64 {
    const ONE: f64 = 1.0;
    const PI: f64 = 3.14159265358979311600e+00; // 0x400921FB 54442D18

    let hx = hi(x);
    let ix = hx & 0x7FFF_FFFF;
    if ix >= 0x3FF0_0000 {
        // |x| >= 1
        if ((ix - 0x3FF0_0000) as u32 | lo(x)) == 0 {
            // |x| == 1
            if hx > 0 {
                return 0.0; // acos(1) = 0
            }
            return ma::<F>(2.0, PIO2_LO, PI); // acos(-1) = pi + 2.0 * pio2_lo
        }
        return (x - x) / (x - x); // |x| > 1：NaN
    }
    if ix < 0x3FE0_0000 {
        // |x| < 0.5
        if ix <= 0x3C60_0000 {
            return PIO2_HI + PIO2_LO; // |x| < 2**-57
        }
        let z = x * x;
        let p = asin_p::<F>(z);
        let q = asin_q::<F>(z);
        let r = p / q;
        PIO2_HI - (x - ma::<F>(-x, r, PIO2_LO)) // pio2_hi - (x - (pio2_lo - x * r))
    } else if hx < 0 {
        // x < -0.5
        let z = (ONE + x) * 0.5;
        let p = asin_p::<F>(z);
        let q = asin_q::<F>(z);
        let s = z.sqrt();
        let r = p / q;
        let w = ma::<F>(r, s, -PIO2_LO); // r * s - pio2_lo
        ma::<F>(-2.0, s + w, PI) // pi - 2.0 * (s + w)
    } else {
        // x > 0.5
        let z = (ONE - x) * 0.5;
        let s = z.sqrt();
        let df = set_lo(s, 0);
        let c = ma::<F>(-df, df, z) / (s + df); // (z - df * df) / (s + df)
        let p = asin_p::<F>(z);
        let q = asin_q::<F>(z);
        let r = p / q;
        let w = ma::<F>(r, s, c); // r * s + c
        2.0 * (df + w)
    }
}

/// Math.atan（ieee754.cc 的 atan，fdlibm s_atan.c）
pub fn atan<const F: bool>(x: f64) -> f64 {
    const ATANHI: [f64; 4] = [
        4.63647609000806093515e-01, // atan(0.5)hi 0x3FDDAC67 0561BB4F
        7.85398163397448278999e-01, // atan(1.0)hi 0x3FE921FB 54442D18
        9.82793723247329054082e-01, // atan(1.5)hi 0x3FEF730B D281F69B
        1.57079632679489655800e+00, // atan(inf)hi 0x3FF921FB 54442D18
    ];
    const ATANLO: [f64; 4] = [
        2.26987774529616870924e-17, // atan(0.5)lo 0x3C7A2B7F 222F65E2
        3.06161699786838301793e-17, // atan(1.0)lo 0x3C81A626 33145C07
        1.39033110312309984516e-17, // atan(1.5)lo 0x3C700788 7AF0CBBD
        6.12323399573676603587e-17, // atan(inf)lo 0x3C91A626 33145C07
    ];
    const AT: [f64; 11] = [
        3.33333333333329318027e-01,  // 0x3FD55555 5555550D
        -1.99999999998764832476e-01, // 0xBFC99999 9998EBC4
        1.42857142725034663711e-01,  // 0x3FC24924 920083FF
        -1.11111104054623557880e-01, // 0xBFBC71C6 FE231671
        9.09088713343650656196e-02,  // 0x3FB745CD C54C206E
        -7.69187620504482999495e-02, // 0xBFB3B0F2 AF749A6D
        6.66107313738753120669e-02,  // 0x3FB10D66 A0D03D51
        -5.83357013379057348645e-02, // 0xBFADDE2D 52DEFD9A
        4.97687799461593236017e-02,  // 0x3FA97B4B 24760DEB
        -3.65315727442169155270e-02, // 0xBFA2B444 2C6A6C2F
        1.62858201153657823623e-02,  // 0x3F90AD3A E322DA11
    ];
    const ONE: f64 = 1.0;
    const HUGE: f64 = 1.0e300;

    let mut x = x;
    let hx = hi(x);
    let ix = hx & 0x7FFF_FFFF;
    let id: i32;
    if ix >= 0x4410_0000 {
        // |x| >= 2^66
        let low = lo(x);
        if ix > 0x7FF0_0000 || (ix == 0x7FF0_0000 && low != 0) {
            return x + x; // NaN
        }
        return if hx > 0 {
            ATANHI[3] + ATANLO[3]
        } else {
            -ATANHI[3] - ATANLO[3]
        };
    }
    if ix < 0x3FDC_0000 {
        // |x| < 0.4375
        if ix < 0x3E40_0000 {
            // |x| < 2^-27
            if HUGE + x > ONE {
                return x;
            }
        }
        id = -1;
    } else {
        x = x.abs();
        if ix < 0x3FF3_0000 {
            // |x| < 1.1875
            if ix < 0x3FE6_0000 {
                // 7/16 <= |x| < 11/16
                id = 0;
                x = ma::<F>(2.0, x, -ONE) / (2.0 + x); // (2.0 * x - one) / (2.0 + x)
            } else {
                // 11/16 <= |x| < 19/16
                id = 1;
                x = (x - ONE) / (x + ONE);
            }
        } else if ix < 0x4003_8000 {
            // |x| < 2.4375
            id = 2;
            x = (x - 1.5) / ma::<F>(1.5, x, ONE); // (x - 1.5) / (one + 1.5 * x)
        } else {
            // 2.4375 <= |x| < 2^66
            id = 3;
            x = -1.0 / x;
        }
    }
    // 约化完
    let z = x * x;
    let w = z * z;
    // 奇偶两半分开求和
    let s1 = z * ma::<F>(
        w,
        ma::<F>(
            w,
            ma::<F>(w, ma::<F>(w, ma::<F>(w, AT[10], AT[8]), AT[6]), AT[4]),
            AT[2],
        ),
        AT[0],
    );
    let s2 = w * ma::<F>(
        w,
        ma::<F>(w, ma::<F>(w, ma::<F>(w, AT[9], AT[7]), AT[5]), AT[3]),
        AT[1],
    );
    if id < 0 {
        return ma::<F>(-x, s1 + s2, x); // x - x * (s1 + s2)
    }
    let id = id as usize;
    // atanhi[id] - ((x * (s1 + s2) - atanlo[id]) - x)
    let z = ATANHI[id] - (ma::<F>(x, s1 + s2, -ATANLO[id]) - x);
    if hx < 0 {
        -z
    } else {
        z
    }
}

/// Math.atan2(y, x)（ieee754.cc 的 atan2，FreeBSD 版 e_atan2.c）
pub fn atan2<const F: bool>(y: f64, x: f64) -> f64 {
    const TINY: f64 = 1.0e-300;
    const ZERO: f64 = 0.0;
    const PI_O_4: f64 = 7.8539816339744827900E-01; // 0x3FE921FB 54442D18
    const PI_O_2: f64 = 1.5707963267948965580E+00; // 0x3FF921FB 54442D18
    const PI: f64 = 3.1415926535897931160E+00; // 0x400921FB 54442D18
    const PI_LO: f64 = 1.2246467991473531772E-16; // 0x3CA1A626 33145C07

    let hx = hi(x);
    let ix = hx & 0x7FFF_FFFF;
    let lx = lo(x);
    let hy = hi(y);
    let iy = hy & 0x7FFF_FFFF;
    let ly = lo(y);
    // (lx | -lx) >> 31：低字非 0 时是 1
    if (ix as u32 | ((lx | lx.wrapping_neg()) >> 31)) > 0x7FF0_0000
        || (iy as u32 | ((ly | ly.wrapping_neg()) >> 31)) > 0x7FF0_0000
    {
        return x + y; // x 或 y 是 NaN
    }
    if (hx.wrapping_sub(0x3FF0_0000) as u32 | lx) == 0 {
        return atan::<F>(y); // x = 1.0
    }
    let mut m = ((hy >> 31) & 1) | ((hx >> 30) & 2); // 2*sign(x) + sign(y)

    // y = 0
    if (iy as u32 | ly) == 0 {
        match m {
            0 | 1 => return y,      // atan(±0, +任何) = ±0
            2 => return PI + TINY,  // atan(+0, -任何) = pi
            _ => return -PI - TINY, // atan(-0, -任何) = -pi
        }
    }
    // x = 0
    if (ix as u32 | lx) == 0 {
        return if hy < 0 {
            -PI_O_2 - TINY
        } else {
            PI_O_2 + TINY
        };
    }
    // x 是无穷
    if ix == 0x7FF0_0000 {
        if iy == 0x7FF0_0000 {
            return match m {
                0 => PI_O_4 + TINY,
                1 => -PI_O_4 - TINY,
                2 => ma::<F>(3.0, PI_O_4, TINY),
                _ => ma::<F>(-3.0, PI_O_4, -TINY),
            };
        }
        return match m {
            0 => ZERO,
            1 => -ZERO,
            2 => PI + TINY,
            _ => -PI - TINY,
        };
    }
    // y 是无穷
    if iy == 0x7FF0_0000 {
        return if hy < 0 {
            -PI_O_2 - TINY
        } else {
            PI_O_2 + TINY
        };
    }

    // 算 y/x
    let k = (iy - ix) >> 20;
    let z = if k > 60 {
        // |y/x| > 2**60
        m &= 1;
        ma::<F>(0.5, PI_LO, PI_O_2) // pi_o_2 + 0.5 * pi_lo
    } else if hx < 0 && k < -60 {
        0.0 // 0 > |y|/x > -2**-60
    } else {
        atan::<F>((y / x).abs())
    };
    match m {
        0 => z,                // atan(+, +)
        1 => -z,               // atan(-, +)
        2 => PI - (z - PI_LO), // atan(+, -)
        _ => (z - PI_LO) - PI, // atan(-, -)
    }
}
