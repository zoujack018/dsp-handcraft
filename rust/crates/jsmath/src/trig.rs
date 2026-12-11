//! sin、cos、tan：照抄 V8 src/base/ieee754.cc 的 fdlibm（V8 14.6；Node 的构建没开
//! V8_USE_LIBM_TRIG_FUNCTIONS，sin/cos 走 fdlibm，不是 glibc 那份）。
//! 参数约化 __ieee754_rem_pio2 / __kernel_rem_pio2 也照抄，大参数逐位一样全靠它。

// 常数和写法照抄 V8 源码（十进制常数、x - x 造 NaN、pi 的字面量），不改成 Rust 的惯用写法
#![allow(
    clippy::excessive_precision,
    clippy::approx_constant,
    clippy::eq_op,
    clippy::explicit_counter_loop
)]

use crate::{from_words, hi, lo, ma, set_lo};

/// Math.sin
pub fn sin<const F: bool>(x: f64) -> f64 {
    let ix = hi(x) & 0x7FFF_FFFF;
    if ix <= 0x3FE9_21FB {
        return kernel_sin::<F>(x, 0.0, 0); // |x| ~< pi/4
    }
    if ix >= 0x7FF0_0000 {
        return x - x; // sin(inf 或 NaN) = NaN
    }
    let mut y = [0.0; 2];
    let n = rem_pio2::<F>(x, &mut y);
    match n & 3 {
        0 => kernel_sin::<F>(y[0], y[1], 1),
        1 => kernel_cos::<F>(y[0], y[1]),
        2 => -kernel_sin::<F>(y[0], y[1], 1),
        _ => -kernel_cos::<F>(y[0], y[1]),
    }
}

/// Math.cos
pub fn cos<const F: bool>(x: f64) -> f64 {
    let ix = hi(x) & 0x7FFF_FFFF;
    if ix <= 0x3FE9_21FB {
        return kernel_cos::<F>(x, 0.0);
    }
    if ix >= 0x7FF0_0000 {
        return x - x;
    }
    let mut y = [0.0; 2];
    let n = rem_pio2::<F>(x, &mut y);
    match n & 3 {
        0 => kernel_cos::<F>(y[0], y[1]),
        1 => -kernel_sin::<F>(y[0], y[1], 1),
        2 => -kernel_cos::<F>(y[0], y[1]),
        _ => kernel_sin::<F>(y[0], y[1], 1),
    }
}

/// Math.tan
pub fn tan<const F: bool>(x: f64) -> f64 {
    let ix = hi(x) & 0x7FFF_FFFF;
    if ix <= 0x3FE9_21FB {
        return kernel_tan::<F>(x, 0.0, 1);
    }
    if ix >= 0x7FF0_0000 {
        return x - x;
    }
    let mut y = [0.0; 2];
    let n = rem_pio2::<F>(x, &mut y);
    kernel_tan::<F>(y[0], y[1], 1 - ((n & 1) << 1)) // n 偶数传 1，奇数传 -1
}

/// __kernel_sin：|x| ~< pi/4，y 是 x 的尾巴，iy = 0 表示 y 为 0
fn kernel_sin<const F: bool>(x: f64, y: f64, iy: i32) -> f64 {
    const HALF: f64 = 5.00000000000000000000e-01;
    const S1: f64 = -1.66666666666666324348e-01; // 0xBFC55555 55555549
    const S2: f64 = 8.33333333332248946124e-03; // 0x3F811111 1110F8A6
    const S3: f64 = -1.98412698298579493134e-04; // 0xBF2A01A0 19C161D5
    const S4: f64 = 2.75573137070700676789e-06; // 0x3EC71DE3 57B1FE7D
    const S5: f64 = -2.50507602534068634195e-08; // 0xBE5AE5E6 8A2B9CEB
    const S6: f64 = 1.58969099521155010221e-10; // 0x3DE5D93A 5ACFD57C

    let ix = hi(x) & 0x7FFF_FFFF;
    if ix < 0x3E40_0000 && (x as i32) == 0 {
        return x; // |x| < 2**-27
    }
    let z = x * x;
    let v = z * x;
    let r = ma::<F>(z, ma::<F>(z, ma::<F>(z, ma::<F>(z, S6, S5), S4), S3), S2); // S2 + z * (S3 + z * (S4 + z * (S5 + z * S6)))
    if iy == 0 {
        ma::<F>(v, ma::<F>(z, r, S1), x) // x + v * (S1 + z * r)
    } else {
        // x - ((z * (half * y - v * r) - y) - v * S1)
        x - ma::<F>(-v, S1, ma::<F>(z, ma::<F>(HALF, y, -(v * r)), -y))
    }
}

/// __kernel_cos：原版 fdlibm 的写法（|x| >= 0.3 时减掉 qx）
fn kernel_cos<const F: bool>(x: f64, y: f64) -> f64 {
    const ONE: f64 = 1.0;
    const C1: f64 = 4.16666666666666019037e-02; // 0x3FA55555 5555554C
    const C2: f64 = -1.38888888888741095749e-03; // 0xBF56C16C 16C15177
    const C3: f64 = 2.48015872894767294178e-05; // 0x3EFA01A0 19CB1590
    const C4: f64 = -2.75573143513906633035e-07; // 0xBE927E4F 809C52AD
    const C5: f64 = 2.08757232129817482790e-09; // 0x3E21EE9E BDB4B1C4
    const C6: f64 = -1.13596475577881948265e-11; // 0xBDA8FAE9 BE8838D4

    let ix = hi(x) & 0x7FFF_FFFF;
    if ix < 0x3E40_0000 && (x as i32) == 0 {
        return ONE; // |x| < 2**-27
    }
    let z = x * x;
    // z * (C1 + z * (C2 + z * (C3 + z * (C4 + z * (C5 + z * C6)))))
    let r = z * ma::<F>(
        z,
        ma::<F>(z, ma::<F>(z, ma::<F>(z, ma::<F>(z, C6, C5), C4), C3), C2),
        C1,
    );
    let zr_xy = ma::<F>(z, r, -(x * y)); // z * r - x * y
    if ix < 0x3FD3_3333 {
        // |x| < 0.3
        return ONE - ma::<F>(0.5, z, -zr_xy); // one - (0.5 * z - (z * r - x * y))
    }
    let qx = if ix > 0x3FE9_0000 {
        0.28125 // |x| > 0.78125
    } else {
        from_words((ix - 0x0020_0000) as u32, 0) // x/4
    };
    let iz = ma::<F>(0.5, z, -qx); // 0.5 * z - qx
    let a = ONE - qx;
    a - (iz - zr_xy)
}

/// __kernel_tan：iy = 1 求 tan，iy = -1 求 -1/tan
fn kernel_tan<const F: bool>(x: f64, y: f64, iy: i32) -> f64 {
    const T: [f64; 13] = [
        3.33333333333334091986e-01,  // 3FD55555 55555563
        1.33333333333201242699e-01,  // 3FC11111 1110FE7A
        5.39682539762260521377e-02,  // 3FABA1BA 1BB341FE
        2.18694882948595424599e-02,  // 3F9664F4 8406D637
        8.86323982359930005737e-03,  // 3F8226E3 E96E8493
        3.59207910759131235356e-03,  // 3F6D6D22 C9560328
        1.45620945432529025516e-03,  // 3F57DBC8 FEE08315
        5.88041240820264096874e-04,  // 3F4344D8 F2F26501
        2.46463134818469906812e-04,  // 3F3026F7 1A8D1068
        7.81794442939557092300e-05,  // 3F147E88 A03792A6
        7.14072491382608190305e-05,  // 3F12B80F 32F0A7E9
        -1.85586374855275456654e-05, // BEF375CB DB605373
        2.59073051863633712884e-05,  // 3EFB2A70 74BF7AD4
    ];
    const ONE: f64 = 1.0;
    const PIO4: f64 = 7.85398163397448278999e-01; // 3FE921FB 54442D18
    const PIO4LO: f64 = 3.06161699786838301793e-17; // 3C81A626 33145C07

    let mut x = x;
    let mut y = y;
    let hx = hi(x);
    let ix = hx & 0x7FFF_FFFF;
    if ix < 0x3E30_0000 && (x as i32) == 0 {
        // |x| < 2**-28
        let low = lo(x);
        if ((ix as u32 | low) | (iy + 1) as u32) == 0 {
            return ONE / x.abs();
        }
        if iy == 1 {
            return x;
        }
        // 仔细算 -1/(x+y)
        let w = x + y;
        let z = set_lo(w, 0);
        let v = y - (z - x);
        let a = -ONE / w;
        let t = set_lo(a, 0);
        let s = ma::<F>(t, z, ONE); // one + t * z
        return ma::<F>(a, ma::<F>(t, v, s), t); // t + a * (s + t * v)
    }
    if ix >= 0x3FE5_9428 {
        // |x| >= 0.6744
        if hx < 0 {
            x = -x;
            y = -y;
        }
        let z = PIO4 - x;
        let w = PIO4LO - y;
        x = z + w;
        y = 0.0;
    }
    let z = x * x;
    let w = z * z;
    // x^5 的级数拆成奇偶两半
    // T[1] + w * (T[3] + w * (T[5] + w * (T[7] + w * (T[9] + w * T[11]))))
    let mut r = ma::<F>(
        w,
        ma::<F>(
            w,
            ma::<F>(w, ma::<F>(w, ma::<F>(w, T[11], T[9]), T[7]), T[5]),
            T[3],
        ),
        T[1],
    );
    // z * (T[2] + w * (T[4] + w * (T[6] + w * (T[8] + w * (T[10] + w * T[12])))))
    let mut v = z * ma::<F>(
        w,
        ma::<F>(
            w,
            ma::<F>(w, ma::<F>(w, ma::<F>(w, T[12], T[10]), T[8]), T[6]),
            T[4],
        ),
        T[2],
    );
    let s = z * x;
    r = ma::<F>(z, ma::<F>(s, r + v, y), y); // y + z * (s * (r + v) + y)
    r = ma::<F>(T[0], s, r); // r += T[0] * s
    let w = x + r;
    if ix >= 0x3FE5_9428 {
        v = iy as f64;
        // (1 - ((hx >> 30) & 2)) * (v - 2.0 * (x - (w * w / (w + v) - r)))
        return (1 - ((hx >> 30) & 2)) as f64 * ma::<F>(-2.0, x - (w * w / (w + v) - r), v);
    }
    if iy == 1 {
        return w;
    }
    // 仔细算 -1/(x+r)
    let z = set_lo(w, 0);
    let v = r - (z - x); // z+v = r+x
    let a = -1.0 / w;
    let t = set_lo(a, 0);
    let s = ma::<F>(t, z, 1.0); // 1.0 + t * z
    ma::<F>(a, ma::<F>(t, v, s), t) // t + a * (s + t * v)
}

/// 2/pi 的二进制，每项 24 位，66 项（fdlibm 的 two_over_pi）
const TWO_OVER_PI: [i32; 66] = [
    0xA2F983, 0x6E4E44, 0x1529FC, 0x2757D1, 0xF534DD, 0xC0DB62, 0x95993C, 0x439041, 0xFE5163,
    0xABDEBB, 0xC561B7, 0x246E3A, 0x424DD2, 0xE00649, 0x2EEA09, 0xD1921C, 0xFE1DEB, 0x1CB129,
    0xA73EE8, 0x8235F5, 0x2EBB44, 0x84E99C, 0x7026B4, 0x5F7E41, 0x3991D6, 0x398353, 0x39F49C,
    0x845F8B, 0xBDF928, 0x3B1FF8, 0x97FFDE, 0x05980F, 0xEF2F11, 0x8B5A0A, 0x6D1F6D, 0x367ECF,
    0x27CB09, 0xB74F46, 0x3F669E, 0x5FEA2D, 0x7527BA, 0xC7EBE5, 0xF17B3D, 0x0739F7, 0x8A5292,
    0xEA6BFB, 0x5FB11F, 0x8D5D08, 0x560330, 0x46FC7B, 0x6BABF0, 0xCFBC20, 0x9AF436, 0x1DA9E3,
    0x91615E, 0xE61B08, 0x659985, 0x5F14A0, 0x68408D, 0xFFD880, 0x4D7327, 0x310606, 0x1556CA,
    0x73A8C9, 0x60E27B, 0xC08C6B,
];

/// n*pi/2 的高字，n = 1..32（判断要不要多约化一轮）
const NPIO2_HW: [i32; 32] = [
    0x3FF921FB, 0x400921FB, 0x4012D97C, 0x401921FB, 0x401F6A7A, 0x4022D97C, 0x4025FDBB, 0x402921FB,
    0x402C463A, 0x402F6A7A, 0x4031475C, 0x4032D97C, 0x40346B9C, 0x4035FDBB, 0x40378FDB, 0x403921FB,
    0x403AB41B, 0x403C463A, 0x403DD85A, 0x403F6A7A, 0x40407E4C, 0x4041475C, 0x4042106C, 0x4042D97C,
    0x4043A28C, 0x40446B9C, 0x404534AC, 0x4045FDBB, 0x4046C6CB, 0x40478FDB, 0x404858EB, 0x404921FB,
];

/// __ieee754_rem_pio2：x = n*pi/2 + (y[0] + y[1])，返回 n
fn rem_pio2<const F: bool>(x: f64, y: &mut [f64; 2]) -> i32 {
    const HALF: f64 = 5.00000000000000000000e-01;
    const TWO24: f64 = 1.67772160000000000000e+07; // 0x41700000 00000000
    const INVPIO2: f64 = 6.36619772367581382433e-01; // 0x3FE45F30 6DC9C883
    const PIO2_1: f64 = 1.57079632673412561417e+00; // 0x3FF921FB 54400000
    const PIO2_1T: f64 = 6.07710050650619224932e-11; // 0x3DD0B461 1A626331
    const PIO2_2: f64 = 6.07710050630396597660e-11; // 0x3DD0B461 1A600000
    const PIO2_2T: f64 = 2.02226624879595063154e-21; // 0x3BA3198A 2E037073
    const PIO2_3: f64 = 2.02226624871116645580e-21; // 0x3BA3198A 2E000000
    const PIO2_3T: f64 = 8.47842766036889956997e-32; // 0x397B839A 252049C1

    let hx = hi(x);
    let ix = hx & 0x7FFF_FFFF;
    if ix <= 0x3FE9_21FB {
        // |x| ~<= pi/4，不用约化
        y[0] = x;
        y[1] = 0.0;
        return 0;
    }
    if ix < 0x4002_D97C {
        // |x| < 3pi/4，n = ±1
        if hx > 0 {
            let mut z = x - PIO2_1;
            if ix != 0x3FF9_21FB {
                // 33+53 位的 pi 够用
                y[0] = z - PIO2_1T;
                y[1] = (z - y[0]) - PIO2_1T;
            } else {
                // 贴近 pi/2，用 33+33+53 位
                z -= PIO2_2;
                y[0] = z - PIO2_2T;
                y[1] = (z - y[0]) - PIO2_2T;
            }
            return 1;
        }
        let mut z = x + PIO2_1;
        if ix != 0x3FF9_21FB {
            y[0] = z + PIO2_1T;
            y[1] = (z - y[0]) + PIO2_1T;
        } else {
            z += PIO2_2;
            y[0] = z + PIO2_2T;
            y[1] = (z - y[0]) + PIO2_2T;
        }
        return -1;
    }
    if ix <= 0x4139_21FB {
        // |x| ~<= 2^19*(pi/2)，中等大小
        let mut t = x.abs();
        let n = ma::<F>(t, INVPIO2, HALF) as i32; // t * invpio2 + half
        let fnn = n as f64;
        let mut r = ma::<F>(-fnn, PIO2_1, t); // t - fn * pio2_1
        let mut w = fnn * PIO2_1T; // 第一轮准到 85 位
        if n < 32 && ix != NPIO2_HW[(n - 1) as usize] {
            y[0] = r - w; // 没有抵消，直接用
        } else {
            let j = ix >> 20;
            y[0] = r - w;
            let mut i = j - ((hi(y[0]) >> 20) & 0x7FF);
            if i > 16 {
                // 第二轮，准到 118 位
                t = r;
                w = fnn * PIO2_2;
                r = t - w;
                w = ma::<F>(fnn, PIO2_2T, -((t - r) - w)); // fn * pio2_2t - ((t - r) - w)
                y[0] = r - w;
                i = j - ((hi(y[0]) >> 20) & 0x7FF);
                if i > 49 {
                    // 第三轮，151 位
                    t = r;
                    w = fnn * PIO2_3;
                    r = t - w;
                    w = ma::<F>(fnn, PIO2_3T, -((t - r) - w));
                    y[0] = r - w;
                }
            }
        }
        y[1] = (r - y[0]) - w;
        if hx < 0 {
            y[0] = -y[0];
            y[1] = -y[1];
            return -n;
        }
        return n;
    }
    // 大参数
    if ix >= 0x7FF0_0000 {
        // inf 或 NaN
        y[0] = x - x;
        y[1] = y[0];
        return 0;
    }
    // z = scalbn(|x|, ilogb(x) - 23)
    let e0 = (ix >> 20) - 1046;
    let mut z = from_words((ix - (e0 << 20)) as u32, lo(x));
    let mut tx = [0.0; 3];
    for t in tx.iter_mut().take(2) {
        *t = (z as i32) as f64;
        z = (z - *t) * TWO24;
    }
    tx[2] = z;
    let mut nx = 3;
    while tx[nx - 1] == 0.0 {
        nx -= 1; // 去掉为 0 的项
    }
    let n = kernel_rem_pio2(&tx, y, e0, nx);
    if hx < 0 {
        y[0] = -y[0];
        y[1] = -y[1];
        return -n;
    }
    n
}

/// x * 2^n。这里 n 总在 [-1022, 1023]，乘出来不舍入
#[inline]
fn scalbn(x: f64, n: i32) -> f64 {
    debug_assert!((-1022..=1023).contains(&n));
    x * f64::from_bits(((0x3FF + n) as u64) << 52)
}

/// __kernel_rem_pio2，双精度（prec = 2）。x 是 |x| 拆成的 24 位一段，e0 是首段的指数
fn kernel_rem_pio2(x: &[f64; 3], y: &mut [f64; 2], e0: i32, nx: usize) -> i32 {
    const PIO2: [f64; 8] = [
        1.57079625129699707031e+00, // 0x3FF921FB 40000000
        7.54978941586159635335e-08, // 0x3E74442D 00000000
        5.39030252995776476554e-15, // 0x3CF84698 80000000
        3.28200341580791294123e-22, // 0x3B78CC51 60000000
        1.27065575308067607349e-29, // 0x39F01B83 80000000
        1.22933308981111328932e-36, // 0x387A2520 40000000
        2.73370053816464559624e-44, // 0x36E38222 80000000
        2.16741683877804819444e-51, // 0x3569F31D 00000000
    ];
    const TWO24: f64 = 1.67772160000000000000e+07; // 0x41700000 00000000
    const TWON24: f64 = 5.96046447753906250000e-08; // 0x3E700000 00000000

    let jk: i32 = 4; // init_jk[prec]
    let jp = jk;

    // jx、jv、q0（q0 < 3）
    let jx = nx as i32 - 1;
    let mut jv = (e0 - 3) / 24; // C 的整数除法，向 0 截断
    if jv < 0 {
        jv = 0;
    }
    let mut q0 = e0 - 24 * (jv + 1);

    let mut f = [0.0f64; 20];
    let mut q = [0.0f64; 20];
    let mut fq = [0.0f64; 20];
    let mut iq = [0i32; 20];

    // f[0..=jx+jk]，f[jx+jk] = ipio2[jv+jk]
    let mut j = jv - jx;
    let m = jx + jk;
    for fi in f.iter_mut().take((m + 1) as usize) {
        *fi = if j < 0 {
            0.0
        } else {
            TWO_OVER_PI[j as usize] as f64
        };
        j += 1;
    }

    // q[0..=jk]
    for i in 0..=jk {
        let mut fw = 0.0;
        for j in 0..=jx {
            fw += x[j as usize] * f[(jx + i - j) as usize];
        }
        q[i as usize] = fw;
    }

    let mut jz = jk;
    let mut z;
    let mut n;
    let mut ih;
    loop {
        // recompute：把 q[] 倒着拆进 iq[]
        let mut i = 0usize;
        let mut j = jz;
        z = q[jz as usize];
        while j > 0 {
            let fw = ((TWON24 * z) as i32) as f64;
            iq[i] = (z - TWO24 * fw) as i32;
            z = q[(j - 1) as usize] + fw;
            i += 1;
            j -= 1;
        }

        // 算 n
        z = scalbn(z, q0); // z 的真值
        z -= 8.0 * (z * 0.125).floor(); // 去掉 >= 8 的整数部分
        n = z as i32;
        z -= n as f64;
        ih = 0;
        if q0 > 0 {
            // 要看 iq[jz-1] 才定得了 n
            let i = iq[(jz - 1) as usize] >> (24 - q0);
            n += i;
            iq[(jz - 1) as usize] -= i << (24 - q0);
            ih = iq[(jz - 1) as usize] >> (23 - q0);
        } else if q0 == 0 {
            ih = iq[(jz - 1) as usize] >> 23;
        } else if z >= 0.5 {
            ih = 2;
        }

        if ih > 0 {
            // q > 0.5
            n += 1;
            let mut carry = 0;
            for v in iq.iter_mut().take(jz as usize) {
                // 算 1 - q
                let j = *v;
                if carry == 0 {
                    if j != 0 {
                        carry = 1;
                        *v = 0x100_0000 - j;
                    }
                } else {
                    *v = 0xFF_FFFF - j;
                }
            }
            if q0 > 0 {
                // 少见：十二分之一
                match q0 {
                    1 => iq[(jz - 1) as usize] &= 0x7F_FFFF,
                    2 => iq[(jz - 1) as usize] &= 0x3F_FFFF,
                    _ => {}
                }
            }
            if ih == 2 {
                z = 1.0 - z;
                if carry != 0 {
                    z -= scalbn(1.0, q0);
                }
            }
        }

        // 要不要多取几项重算
        if z == 0.0 {
            let mut j = 0;
            let mut i = jz - 1;
            while i >= jk {
                j |= iq[i as usize];
                i -= 1;
            }
            if j == 0 {
                let mut k = 1;
                while k <= jk && iq[(jk - k) as usize] == 0 {
                    k += 1; // 还要几项
                }
                for i in (jz + 1)..=(jz + k) {
                    // 补上 q[jz+1..=jz+k]
                    f[(jx + i) as usize] = TWO_OVER_PI[(jv + i) as usize] as f64;
                    let mut fw = 0.0;
                    for j in 0..=jx {
                        fw += x[j as usize] * f[(jx + i - j) as usize];
                    }
                    q[i as usize] = fw;
                }
                jz += k;
                continue;
            }
        }
        break;
    }

    // 去掉为 0 的项
    if z == 0.0 {
        jz -= 1;
        q0 -= 24;
        while iq[jz as usize] == 0 {
            jz -= 1;
            q0 -= 24;
        }
    } else {
        // 需要时把 z 拆成 24 位
        z = scalbn(z, -q0);
        if z >= TWO24 {
            let fw = ((TWON24 * z) as i32) as f64;
            iq[jz as usize] = (z - TWO24 * fw) as i32;
            jz += 1;
            q0 += 24;
            iq[jz as usize] = fw as i32;
        } else {
            iq[jz as usize] = z as i32;
        }
    }

    // 24 位一段转回浮点
    let mut fw = scalbn(1.0, q0);
    let mut i = jz;
    while i >= 0 {
        q[i as usize] = fw * iq[i as usize] as f64;
        fw *= TWON24;
        i -= 1;
    }

    // PIo2[0..=jp] * q[jz..=0]
    let mut i = jz;
    while i >= 0 {
        let mut fw = 0.0;
        let mut k = 0;
        while k <= jp && k <= jz - i {
            fw += PIO2[k as usize] * q[(i + k) as usize];
            k += 1;
        }
        fq[(jz - i) as usize] = fw;
        i -= 1;
    }

    // 压成 y[0] + y[1]（prec 1、2 那支）
    let mut fw = 0.0;
    let mut i = jz;
    while i >= 0 {
        fw += fq[i as usize];
        i -= 1;
    }
    y[0] = if ih == 0 { fw } else { -fw };
    fw = fq[0] - fw;
    for v in fq.iter().take((jz + 1) as usize).skip(1) {
        fw += *v;
    }
    y[1] = if ih == 0 { fw } else { -fw };
    n & 7
}
