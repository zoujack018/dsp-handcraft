//! 编成 wasm 时的链接参数：初始内存（整块交给分配器，之后不 grow）和栈的大小。本机编（测试、clippy）时什么也不加。
//! 初始内存按量的数定（2026/12/10，分配器的账 highWater，tools/rust/wasm-golden.mjs、wasm-e2e.mjs 打的）：
//! 标准答案的全部搜索活在一个实例里跑完用到堆底以上 68.5 MB（最多的一条是 tsBig：引力矩阵 300 排版内核，65.8 MB），
//! 网页默认那条（引力矩阵 60）每个帮手线程 12~19 MB，宇宙矩阵 60 33 MB，引力矩阵 360 排版内核 37 MB，单线程驱动的主线程 47 MB；
//! 堆底（栈 4 MB + 静态数据）约 4.1 MB。给 128 MB，最多的那次也还有将近一倍的余量；帮手线程 8~16 个，每个一份，不再加大。
//! 不够时分配器会 grow（慢，stats 里 grows 记次数、JS 那头打一行）。环境变量 DSP_WASM_INITIAL_MB 可以临时改（量内存时用）。

/// 初始内存（MB）
const INITIAL_MB: u64 = 128;
/// 栈（MB）：std 默认 1 MB
const STACK_MB: u64 = 4;

fn main() {
    let bridge = "../../../src/plan/rust-engine.js";
    println!("cargo:rerun-if-changed={bridge}");
    let js = std::fs::read_to_string(bridge).expect("读取 JS 桥的 ABI");
    let mut versions = js.lines().filter_map(|line| {
        line.strip_prefix("const ABI = ")?.strip_suffix(';')
    });
    let abi: u32 = versions.next().expect("缺少 ABI").parse().expect("ABI 应为整数");
    assert!(versions.next().is_none() && (1..=i32::MAX as u32).contains(&abi));
    let dir = std::path::PathBuf::from(std::env::var_os("OUT_DIR").unwrap());
    std::fs::write(dir.join("abi.rs"), abi.to_string()).unwrap();
    println!("cargo:rerun-if-changed=build.rs");
    println!("cargo:rerun-if-env-changed=DSP_WASM_INITIAL_MB");
    if std::env::var("CARGO_CFG_TARGET_ARCH").as_deref() != Ok("wasm32") {
        return;
    }
    let mb = std::env::var("DSP_WASM_INITIAL_MB")
        .ok()
        .and_then(|s| s.parse::<u64>().ok())
        .unwrap_or(INITIAL_MB);
    println!("cargo:rustc-link-arg-cdylib=--initial-memory={}", mb << 20);
    println!(
        "cargo:rustc-link-arg-cdylib=-zstack-size={}",
        STACK_MB << 20
    );
}
