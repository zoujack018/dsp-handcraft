//! plan::rng 对 JS：tools/rust/capture-caps.mjs 拿 place.js 的 rng 跑几十个种子（整数、小数、负数、大于 2³² 的、NaN、±Infinity），
//! 每个几百步、rand() 和 rand.peek() 交替，逐位比
mod common;

use common::{num, Tally};
use golden::Value;
use plan::rng::Rng;

const SCRIPT: &str = "tools/rust/capture-caps.mjs";

#[test]
fn rng_same_as_js() {
    let p = golden::require("caps", SCRIPT).join("rng.jsonl");
    let text = std::fs::read_to_string(&p)
        .unwrap_or_else(|e| panic!("读不了 {}（{e}）：先在仓库根跑 node {SCRIPT}", p.display()));
    let mut t = Tally::default();
    let mut seeds = 0;
    for l in text.lines() {
        let v = golden::parse(l).expect("rng.jsonl 的一行");
        let seed = num(v.get("seed").expect("seed"));
        let ops = v.get("ops").and_then(Value::as_str).expect("ops");
        let want = v.get("out").and_then(Value::as_arr).expect("out");
        assert_eq!(ops.len(), want.len(), "ops 和 out 不一样长");
        let mut r = Rng::new(seed);
        for (k, (op, w)) in ops.chars().zip(want).enumerate() {
            let got = match op {
                'n' => r.next(),
                'p' => r.peek(),
                _ => panic!("不认识的 op {op}"),
            };
            t.check(
                || format!("种子 {seed} 第 {k} 步（{op}）"),
                w,
                &Value::Num(got),
            );
        }
        seeds += 1;
    }
    assert!(seeds >= 30, "只有 {seeds} 个种子：重跑 node {SCRIPT}");
    t.finish("rng", 10_000, SCRIPT);
}

/// peek 不往前走、clone 出来的各走各的
#[test]
fn peek_and_clone() {
    let mut a = Rng::new(1013.0);
    let p = a.peek();
    assert_eq!(p.to_bits(), a.peek().to_bits());
    let mut b = a.clone();
    assert_eq!(p.to_bits(), a.next().to_bits());
    assert_eq!(p.to_bits(), b.next().to_bits());
    assert_eq!(a, b);
}
