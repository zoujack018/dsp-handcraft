//! chainTiles 对 JS：tools/rust/dump-misc.mjs 拿 route() 标准答案里的每份布局、每条链调一遍 JS 的 chainTiles
//! （out/rust-golden/calls/misc/direct/chainTiles.jsonl，一行 {file, in: [链的下标], out}），这里读同一份布局算，逐位比
use golden::{Opts, Value};
use model::conv::ToV;
use model::dump::CaseData;
use model::layout::{Cont, Part};
use std::collections::BTreeMap;

const SCRIPT: &str = "tools/rust/dump-misc.mjs";

#[test]
fn chain_tiles_same_as_js() {
    let dir = golden::require("calls/misc/direct", SCRIPT);
    let path = dir.join("chainTiles.jsonl");
    let text = std::fs::read_to_string(&path)
        .unwrap_or_else(|e| panic!("读不了 {}（{e}）：先跑 node {SCRIPT}", path.display()));
    // 按布局文件分好，一份布局读一次
    let mut by_file: BTreeMap<String, Vec<Value>> = BTreeMap::new();
    for (n, line) in text.lines().enumerate() {
        let v = golden::parse(line)
            .unwrap_or_else(|e| panic!("{} 第 {} 行：{e}", path.display(), n + 1));
        let file = v
            .get("file")
            .and_then(Value::as_str)
            .expect("file")
            .to_string();
        by_file.entry(file).or_default().push(v);
    }
    let cases: BTreeMap<String, golden::route::Case> = golden::route::cases()
        .into_iter()
        .map(|c| (c.name.clone(), c))
        .collect();
    let mut data: BTreeMap<String, CaseData> = BTreeMap::new();
    let (mut calls, mut bad, mut parts) = (0usize, Vec::new(), [0usize; 6]);
    for (file, lines) in &by_file {
        let name = file.split('/').next().expect("线名");
        let case = cases.get(name).unwrap_or_else(|| {
            panic!("route 标准答案里没有 {name}：重跑 dump-route.mjs 再跑 {SCRIPT}")
        });
        let cd = data
            .entry(name.to_string())
            .or_insert_with(|| CaseData::load(case));
        let doc = cd.route_doc(&golden::route::dir().join(file));
        let cx = cd.graph.cx();
        for v in lines {
            let k = v
                .get("in")
                .and_then(|a| a.as_arr())
                .and_then(|a| a[0].as_num())
                .expect("in[0]") as usize;
            let chain = &doc.layout.chains[k];
            let got = doc.layout.chain_tiles(chain);
            // 碰到的分支数一数（劈开的段、站口、夹带、直接接段端的口）
            for p in &chain.parts {
                match *p {
                    Part::Gap(_) => parts[0] += 1,
                    Part::Seg(i) => {
                        let s = &doc.layout.segments[i as usize];
                        if s.split.is_some() {
                            parts[match s.cont {
                                None => 1,
                                Some(Cont::L) => 2,
                                Some(Cont::R) => 3,
                            }] += 1;
                        }
                    }
                    Part::Leg(i) => {
                        let l = &doc.layout.legs[i as usize];
                        if l.stub().is_some() {
                            parts[4] += 1;
                        }
                        if l.direct() {
                            parts[5] += 1;
                        }
                    }
                }
            }
            let want = v.get("out").expect("out");
            let r = golden::diff(want, &got.to_v(&cx), &Opts::default().max(3));
            calls += 1;
            if !r.same() && bad.len() < 10 {
                bad.push(format!("{file} 第 {k} 条链：{}", r.text()));
            }
        }
    }
    assert!(calls > 5000, "只比了 {calls} 次：重跑 {SCRIPT}");
    assert!(
        bad.is_empty(),
        "chainTiles 和 JS 不一样（共比 {calls} 次）：\n{}",
        bad.join("\n")
    );
    // 夹带、劈开的段（cont 为 null / L 或 R）、站口、直接接段端的口都要碰到
    assert!(
        parts[0] > 0 && parts[1] + parts[2] + parts[3] > 0 && parts[4] > 0 && parts[5] > 0,
        "分支没碰全：{parts:?}"
    );
    eprintln!(
        "chainTiles：{calls} 次逐位一样（{} 份布局；夹带 {}、劈开的段 {}、站口 {}、直接接段端 {}）",
        by_file.len(),
        parts[0],
        parts[1] + parts[2] + parts[3],
        parts[4],
        parts[5]
    );
}
