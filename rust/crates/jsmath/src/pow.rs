//! Math.pow 和 `**`。
//!
//! V8 14.6 的 Math.pow 是 src/numbers/ieee754.cc 的 math::pow：`--use-std-math-pow` 默认开，
//! 先处理下面几个特例（和优化编译器把 x**2、x**0.5 改写成乘法、开方的结果对齐），
//! 其余直接调 C 库的 std::pow。V8 自己那份 fdlibm pow（base::ieee754::legacy::pow）这时不用。
//!
//! 所以 JS 的 Math.pow 本来就随平台变：macOS 是系统 libm 的 pow（不是正确舍入，
//! 约千分之一的输入和正确舍入差 1 ulp，算法不公开，没法照抄），Windows、Linux 又各是各的。
//! 这里是整个 crate 里唯一调平台数学库的地方：本机跑时调同一个 C 库 pow，和同一台机器上的
//! Node 逐位一样；编到 wasm 时从宿主导入 jsmath.pow，宿主要传 JS 的 Math.pow 进来，
//! 这样网页里 Rust 和 JS 用的是同一个函数。

/// Math.pow(x, y)
pub fn pow(x: f64, y: f64) -> f64 {
    if y.is_nan() {
        return f64::NAN; // 指数是 NaN 得 NaN（C 的 pow(1, NaN) 是 1，JS 不是）
    }
    if y.is_infinite() && (x == 1.0 || x == -1.0) {
        return f64::NAN; // ±1 的 ±∞ 次方，JS 是 NaN
    }
    let x = if x.is_nan() { f64::NAN } else { x };
    if y == 2.0 {
        return x * x;
    }
    if y == 0.5 {
        if x.is_infinite() {
            return f64::INFINITY;
        }
        return (x + 0.0).sqrt(); // 加 +0：(-0)**0.5 得 +0
    }
    platform::pow(x, y)
}

#[cfg(not(target_arch = "wasm32"))]
mod platform {
    extern "C" {
        // 平台 C 库的 pow：V8 的 std::pow 调的就是它
        #[link_name = "pow"]
        fn c_pow(x: f64, y: f64) -> f64;
    }

    /// black_box：别让编译器把常数参数的 pow 改写成 exp2、1/x 之类（结果可能差一位）
    #[inline(never)]
    pub fn pow(x: f64, y: f64) -> f64 {
        let x = core::hint::black_box(x);
        let y = core::hint::black_box(y);
        unsafe { c_pow(x, y) }
    }
}

#[cfg(target_arch = "wasm32")]
mod platform {
    #[link(wasm_import_module = "jsmath")]
    extern "C" {
        // 宿主传进来的 Math.pow（实例化时给 { jsmath: { pow: Math.pow } }）
        #[link_name = "pow"]
        fn host_pow(x: f64, y: f64) -> f64;
    }

    pub fn pow(x: f64, y: f64) -> f64 {
        unsafe { host_pow(x, y) }
    }
}
