//! 和 V8 逐位一样的数学函数和 JS 数值规矩（对拍的是这台 Mac 上的 Node v26.13.1 / V8 14.6.202.34）。
//!
//! - `exp` `log` `sin` `cos` `tan` `asin` `acos` `atan` `atan2`：照抄 V8 的 fdlibm 移植
//!   （src/base/ieee754.cc），运算顺序一步不改。有两种口味，见下面。
//! - `hypot`：照 V8 的 Torque 内建（src/builtins/math.tq 的 FastMathHypot / MathHypot）。
//! - `pow`：V8 先处理几个特例，其余交给平台 C 库的 pow（src/numbers/ieee754.cc，
//!   `--use-std-math-pow` 默认开），这里也一样，见 pow.rs。
//! - JS 规矩：`round` `sign` `max` `min` `to_int32` `to_uint32` `imul` `clz32` `fround`。
//! - 数转字符串：`number_to_string`（toString()）、`to_fixed`、`int_to_string_radix`。
//!
//! 两种口味（只差在 fdlibm 那九个函数）：
//! - [`fused`]：这台 Mac 上 Homebrew 的 Node。V8 的 ieee754.cc 由 clang 编译，默认
//!   `-ffp-contract=on`，同一个表达式里的 `a*b + c` 编成一条 fmadd（只舍入一次），
//!   所以和 fdlibm 原样有千分之几的输入差 1 ulp。这里在同样的地方用 `mul_add`。
//! - [`plain`]：fdlibm 原样先乘后加。Chromium 145 在这台 Mac 上实测，exp、log、tan、asin、
//!   acos、atan、atan2 和它一样；sin、cos 不一样（推断：Chrome 的构建开了
//!   V8_USE_LIBM_TRIG_FUNCTIONS，sin、cos 用的是 glibc 那份，这里没移）。
//!
//! 顶层的 `exp` 等默认是 `fused`（和对拍用的 Node 一样）；开 `plain` 特性时换成 `plain`；编到 wasm 时从宿主导入 JS 的 Math（见 `host`）。
//! 除了 fused 的乘加和 pow 那一处，不用 f64 自带的超越函数，也不用 mul_add；sqrt、abs、
//! floor、ceil、trunc 和加减乘除两边都是正确舍入，直接用。

mod big;
mod dtoa;
mod fdlibm;
mod hypot;
mod num;
mod pow;
mod trig;

pub use dtoa::{int_to_string_radix, number_to_string, to_fixed};
pub use hypot::{hypot, hypot2, hypot3};
pub use num::{clz32, fround, imul, max, max_of, min, min_of, round, sign, to_int32, to_uint32};
pub use pow::pow;

macro_rules! flavor {
    ($fuse:literal) => {
        /// Math.exp
        pub fn exp(x: f64) -> f64 {
            crate::fdlibm::exp::<$fuse>(x)
        }
        /// Math.log
        pub fn log(x: f64) -> f64 {
            crate::fdlibm::log::<$fuse>(x)
        }
        /// Math.sin
        pub fn sin(x: f64) -> f64 {
            crate::trig::sin::<$fuse>(x)
        }
        /// Math.cos
        pub fn cos(x: f64) -> f64 {
            crate::trig::cos::<$fuse>(x)
        }
        /// Math.tan
        pub fn tan(x: f64) -> f64 {
            crate::trig::tan::<$fuse>(x)
        }
        /// Math.asin
        pub fn asin(x: f64) -> f64 {
            crate::fdlibm::asin::<$fuse>(x)
        }
        /// Math.acos
        pub fn acos(x: f64) -> f64 {
            crate::fdlibm::acos::<$fuse>(x)
        }
        /// Math.atan
        pub fn atan(x: f64) -> f64 {
            crate::fdlibm::atan::<$fuse>(x)
        }
        /// Math.atan2(y, x)
        pub fn atan2(y: f64, x: f64) -> f64 {
            crate::fdlibm::atan2::<$fuse>(y, x)
        }
    };
}

/// 收缩版：和 clang 默认编译的 V8 一样（这台 Mac 上 Homebrew 的 Node）
pub mod fused {
    flavor!(true);
}

/// 原样版：fdlibm 先乘后加（Chrome 的 exp、log 等是这个，sin、cos 不是）
pub mod plain {
    flavor!(false);
}

#[cfg(all(not(feature = "plain"), not(target_arch = "wasm32")))]
pub use fused::{acos, asin, atan, atan2, cos, exp, log, sin, tan};
#[cfg(target_arch = "wasm32")]
pub use host::{acos, asin, atan, atan2, cos, exp, log, sin, tan};
#[cfg(all(feature = "plain", not(target_arch = "wasm32")))]
pub use plain::{acos, asin, atan, atan2, cos, exp, log, sin, tan};

/// 编到 wasm 时顶层的超越函数从宿主导入（模块名 jsmath，实例化时给 JS 的 Math.exp 等，同 pow.rs）：
/// JS 的结果本来就随浏览器、系统变（见上面两种口味），网页里 Rust 和同一个页面的 JS 用同一个函数才一样。
/// fused、plain 两个模块照旧在（本机对拍用）
#[cfg(target_arch = "wasm32")]
mod host {
    #[link(wasm_import_module = "jsmath")]
    extern "C" {
        #[link_name = "exp"]
        fn host_exp(x: f64) -> f64;
        #[link_name = "log"]
        fn host_log(x: f64) -> f64;
        #[link_name = "sin"]
        fn host_sin(x: f64) -> f64;
        #[link_name = "cos"]
        fn host_cos(x: f64) -> f64;
        #[link_name = "tan"]
        fn host_tan(x: f64) -> f64;
        #[link_name = "asin"]
        fn host_asin(x: f64) -> f64;
        #[link_name = "acos"]
        fn host_acos(x: f64) -> f64;
        #[link_name = "atan"]
        fn host_atan(x: f64) -> f64;
        #[link_name = "atan2"]
        fn host_atan2(y: f64, x: f64) -> f64;
    }
    /// Math.exp
    pub fn exp(x: f64) -> f64 {
        unsafe { host_exp(x) }
    }
    /// Math.log
    pub fn log(x: f64) -> f64 {
        unsafe { host_log(x) }
    }
    /// Math.sin
    pub fn sin(x: f64) -> f64 {
        unsafe { host_sin(x) }
    }
    /// Math.cos
    pub fn cos(x: f64) -> f64 {
        unsafe { host_cos(x) }
    }
    /// Math.tan
    pub fn tan(x: f64) -> f64 {
        unsafe { host_tan(x) }
    }
    /// Math.asin
    pub fn asin(x: f64) -> f64 {
        unsafe { host_asin(x) }
    }
    /// Math.acos
    pub fn acos(x: f64) -> f64 {
        unsafe { host_acos(x) }
    }
    /// Math.atan
    pub fn atan(x: f64) -> f64 {
        unsafe { host_atan(x) }
    }
    /// Math.atan2(y, x)
    pub fn atan2(y: f64, x: f64) -> f64 {
        unsafe { host_atan2(y, x) }
    }
}

/// a*b + c：F 时一次舍入（clang 收缩出的 fmadd），否则先乘后加
#[inline(always)]
pub(crate) fn ma<const F: bool>(a: f64, b: f64, c: f64) -> f64 {
    if F {
        a.mul_add(b, c)
    } else {
        a * b + c
    }
}

/// 取高 32 位（fdlibm 的 GET_HIGH_WORD，有符号）
#[inline(always)]
pub(crate) fn hi(x: f64) -> i32 {
    (x.to_bits() >> 32) as u32 as i32
}

/// 取低 32 位（GET_LOW_WORD）
#[inline(always)]
pub(crate) fn lo(x: f64) -> u32 {
    x.to_bits() as u32
}

/// 高低两个字拼成 f64（INSERT_WORDS）
#[inline(always)]
pub(crate) fn from_words(hi: u32, lo: u32) -> f64 {
    f64::from_bits(((hi as u64) << 32) | lo as u64)
}

/// 换掉低 32 位（SET_LOW_WORD）
#[inline(always)]
pub(crate) fn set_lo(x: f64, lo: u32) -> f64 {
    f64::from_bits((x.to_bits() & 0xFFFF_FFFF_0000_0000) | lo as u64)
}

/// 换掉高 32 位（SET_HIGH_WORD）
#[inline(always)]
pub(crate) fn set_hi(x: f64, hi: u32) -> f64 {
    f64::from_bits((x.to_bits() & 0xFFFF_FFFF) | ((hi as u64) << 32))
}
