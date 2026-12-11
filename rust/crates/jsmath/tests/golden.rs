//! 拿 Node 出的标准答案逐位比（`node tools/rust/jsmath-vectors.mjs` 出到 out/rust-golden/jsmath/）。
//! 浮点比位，NaN 和任何 NaN 算一样；字符串逐字节比。对不上的打出前几条。
//! fdlibm 那几个比的是 `jsmath::fused`（标准答案出自这台 Mac 的 Node），开不开 plain 特性都一样测。

use std::path::PathBuf;

fn golden_dir() -> PathBuf {
    let root = match std::env::var_os("DSP_GOLDEN") {
        Some(p) => PathBuf::from(p),
        None => PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../../out/rust-golden"),
    };
    root.join("jsmath")
}

fn read(name: &str) -> Vec<u8> {
    let path = golden_dir().join(name);
    std::fs::read(&path).unwrap_or_else(|e| {
        panic!(
            "读不到标准答案 {}（{e}）。先在仓库根跑：node tools/rust/jsmath-vectors.mjs",
            path.display()
        )
    })
}

/// 读 <name>.f64，按每条 width 个数切好；少于 min 条也算失败（文件不全）
fn records(name: &str, width: usize, min: usize) -> Vec<f64> {
    let bytes = read(&format!("{name}.f64"));
    assert_eq!(
        bytes.len() % (8 * width),
        0,
        "{name}.f64 长度不是 {width} 个数一条"
    );
    let v: Vec<f64> = bytes
        .chunks_exact(8)
        .map(|c| f64::from_le_bytes(c.try_into().unwrap()))
        .collect();
    assert!(
        v.len() / width >= min,
        "{name}.f64 只有 {} 条，要至少 {min} 条",
        v.len() / width
    );
    v
}

fn same(a: f64, b: f64) -> bool {
    (a.is_nan() && b.is_nan()) || a.to_bits() == b.to_bits()
}

fn show(x: f64) -> String {
    format!("{:016x}({x:e})", x.to_bits())
}

/// 数对不上的条数，打前 10 条，最后断言为 0
struct Tally {
    name: &'static str,
    total: usize,
    bad: usize,
}

impl Tally {
    fn new(name: &'static str) -> Self {
        Tally {
            name,
            total: 0,
            bad: 0,
        }
    }
    fn check(&mut self, ok: bool, what: impl FnOnce() -> String) {
        self.total += 1;
        if !ok {
            self.bad += 1;
            if self.bad <= 10 {
                eprintln!("{}：{}", self.name, what());
            }
        }
    }
    fn done(self) {
        eprintln!("{}：{} 条，对不上 {}", self.name, self.total, self.bad);
        assert_eq!(
            self.bad, 0,
            "{} 有 {} 条和 Node 不一样",
            self.name, self.bad
        );
    }
}

fn unary(name: &'static str, min: usize, f: fn(f64) -> f64) {
    let v = records(name, 2, min);
    let mut t = Tally::new(name);
    for r in v.chunks_exact(2) {
        let got = f(r[0]);
        t.check(same(got, r[1]), || {
            format!("x={} 要 {} 得 {}", show(r[0]), show(r[1]), show(got))
        });
    }
    t.done();
}

fn binary(name: &'static str, min: usize, f: fn(f64, f64) -> f64) {
    let v = records(name, 3, min);
    let mut t = Tally::new(name);
    for r in v.chunks_exact(3) {
        let got = f(r[0], r[1]);
        t.check(same(got, r[2]), || {
            format!(
                "a={} b={} 要 {} 得 {}",
                show(r[0]),
                show(r[1]),
                show(r[2]),
                show(got)
            )
        });
    }
    t.done();
}

fn variadic(name: &'static str, min: usize, f: fn(&[f64]) -> f64) {
    let v = records(name, 8, min);
    let mut t = Tally::new(name);
    for r in v.chunks_exact(8) {
        let args = &r[1..1 + r[0] as usize];
        let got = f(args);
        t.check(same(got, r[7]), || {
            format!("args={args:?} 要 {} 得 {}", show(r[7]), show(got))
        });
    }
    t.done();
}

const MILLION: usize = 1_000_000;

#[test]
fn exp() {
    unary("exp", MILLION, jsmath::fused::exp);
}

#[test]
fn log() {
    unary("log", MILLION, jsmath::fused::log);
}

#[test]
fn pow() {
    binary("pow", MILLION, jsmath::pow);
}

#[test]
fn sin() {
    unary("sin", MILLION, jsmath::fused::sin);
}

#[test]
fn cos() {
    unary("cos", MILLION, jsmath::fused::cos);
}

#[test]
fn tan() {
    unary("tan", MILLION, jsmath::fused::tan);
}

#[test]
fn asin() {
    unary("asin", MILLION, jsmath::fused::asin);
}

#[test]
fn acos() {
    unary("acos", MILLION, jsmath::fused::acos);
}

#[test]
fn atan() {
    unary("atan", MILLION, jsmath::fused::atan);
}

#[test]
fn atan2() {
    binary("atan2", MILLION, jsmath::fused::atan2);
}

#[test]
fn hypot2() {
    binary("hypot2", MILLION, jsmath::hypot2);
    binary("hypot2", MILLION, |a, b| jsmath::hypot(&[a, b]));
}

#[test]
fn hypot3() {
    let v = records("hypot3", 4, 100_000);
    let mut t = Tally::new("hypot3");
    for r in v.chunks_exact(4) {
        let got = jsmath::hypot3(r[0], r[1], r[2]);
        let got2 = jsmath::hypot(&r[..3]);
        t.check(same(got, r[3]) && same(got2, r[3]), || {
            format!("{:?} 要 {} 得 {}", &r[..3], show(r[3]), show(got))
        });
    }
    t.done();
}

#[test]
fn hypotn() {
    variadic("hypotn", 50_000, jsmath::hypot);
}

#[test]
fn round() {
    unary("round", 100_000, jsmath::round);
}

#[test]
fn sign() {
    unary("sign", 10_000, jsmath::sign);
}

#[test]
fn fround() {
    unary("fround", 100_000, jsmath::fround);
}

#[test]
fn max_min() {
    binary("max", 100_000, jsmath::max);
    binary("min", 100_000, jsmath::min);
    variadic("maxn", 50_000, jsmath::max_of);
    variadic("minn", 50_000, jsmath::min_of);
}

#[test]
fn int32() {
    let v = records("int32", 3, 100_000);
    let mut t = Tally::new("int32");
    for r in v.chunks_exact(3) {
        let (i, u) = (jsmath::to_int32(r[0]), jsmath::to_uint32(r[0]));
        t.check(i as f64 == r[1] && u as f64 == r[2], || {
            format!("x={} 要 {} {} 得 {i} {u}", show(r[0]), r[1], r[2])
        });
    }
    t.done();
}

#[test]
fn imul_clz32() {
    binary("imul", 50_000, |a, b| jsmath::imul(a, b) as f64);
    unary("clz32", 50_000, |x| jsmath::clz32(x) as f64);
}

/// 读 .txt：每行按空格切成几段
fn lines(name: &str, min: usize) -> Vec<Vec<String>> {
    let text = String::from_utf8(read(name)).expect("标准答案不是 UTF-8");
    let v: Vec<Vec<String>> = text
        .lines()
        .filter(|l| !l.is_empty())
        .map(|l| l.split(' ').map(str::to_string).collect())
        .collect();
    assert!(
        v.len() >= min,
        "{name} 只有 {} 行，要至少 {min} 行",
        v.len()
    );
    v
}

fn from_hex(s: &str) -> f64 {
    f64::from_bits(u64::from_str_radix(s, 16).expect("位不是十六进制"))
}

#[test]
fn number_to_string() {
    let mut t = Tally::new("tostring");
    for l in lines("tostring.txt", 200_000) {
        let x = from_hex(&l[0]);
        let got = jsmath::number_to_string(x);
        t.check(got == l[1], || {
            format!("x={} 要 {} 得 {got}", show(x), l[1])
        });
    }
    t.done();
}

#[test]
fn to_fixed() {
    let mut t = Tally::new("tofixed");
    for l in lines("tofixed.txt", 200_000) {
        let x = from_hex(&l[0]);
        let d: u32 = l[1].parse().unwrap();
        let got = jsmath::to_fixed(x, d);
        t.check(got == l[2], || {
            format!("x={} 位数 {d} 要 {} 得 {got}", show(x), l[2])
        });
    }
    t.done();
}

#[test]
fn int_to_string_radix() {
    let mut t = Tally::new("radix");
    for l in lines("radix.txt", 200_000) {
        let x = from_hex(&l[0]);
        let radix: u32 = l[1].parse().unwrap();
        let got = jsmath::int_to_string_radix(x, radix);
        t.check(got == l[2], || {
            format!("x={} 进制 {radix} 要 {} 得 {got}", show(x), l[2])
        });
    }
    t.done();
}
