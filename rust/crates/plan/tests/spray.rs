//! 对拍 plan::spray（elevation.js 的 sprayGapCells）：route() 标准答案里每个有喷涂空当的段，数据是 tools/rust/dump-spray.mjs 导的
mod common;
use common::{file, nums, Layouts, Tally};
use plan::spray::spray_gap_cells;

#[test]
fn spray_gap_cells_matches_js() {
    let path = golden::dir().join("calls/spray/spray.jsonl");
    let text = std::fs::read_to_string(&path).unwrap_or_else(|e| {
        panic!(
            "读不了 {}（{e}）：先在仓库根跑 node tools/rust/dump-spray.mjs",
            path.display()
        )
    });
    let mut layouts = Layouts::new();
    let mut t = Tally::default();
    for line in text.lines() {
        let v = golden::parse(line).expect("坏行");
        let f = file(&v).to_string();
        let seg = v.get("seg").and_then(|x| x.as_num()).expect("seg") as usize;
        let (_, layout) = layouts.get(&f);
        let got = nums(spray_gap_cells(&layout.segments[seg]));
        t.check(
            || format!("{f} 第 {seg} 段"),
            v.get("cells").expect("cells"),
            &got,
        );
    }
    t.finish("sprayGapCells", 1, "tools/rust/dump-spray.mjs");
}
