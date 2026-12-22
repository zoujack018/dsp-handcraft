//! 入口的文字层对拍 JS（本机跑，和 wasm 里同一份代码）：tools/rust/dump-search.mjs 导的 $DSP_GOLDEN/search/ 里，
//! 每条线的图按标准 JSON 读进 Engine，帮手线程的每份活（search、cands）原样当文字交给 Engine.run，交回的文字要和 JS 那份结果
//! 写成的标准 JSON 一字不差（键的先后也算：JS 那头解码出来的对象和 JS 自己的一样，才不会改后面的走法）；
//! 单线程驱动的 optimize（main.jsonl 里的）也照样比。对不上时报第一处不一样的地方。
use std::path::{Path, PathBuf};

use dsp_engine::{Engine, RunError};
use golden::Value;

const SCRIPT: &str = "tools/rust/dump-search.mjs";

fn root() -> PathBuf {
    golden::require("search", SCRIPT)
}

fn lines() -> Vec<String> {
    let m = golden::load(&root().join("manifest.json"));
    m.get("lines")
        .and_then(Value::as_obj)
        .unwrap_or_else(|| panic!("search/manifest.json 里没有 lines：重跑 node {SCRIPT}"))
        .keys()
        .cloned()
        .collect()
}

fn jsonl(p: &Path) -> Vec<Value> {
    std::fs::read_to_string(p)
        .unwrap_or_else(|e| panic!("读不了 {}（{e}）：重跑 node {SCRIPT}", p.display()))
        .lines()
        .filter(|l| !l.is_empty())
        .map(|l| golden::parse(l).unwrap_or_else(|e| panic!("{}：{e}", p.display())))
        .collect()
}

/// 两段文字第一处不一样的地方，前后各带一截
fn first_diff(want: &str, got: &str) -> String {
    let at = want
        .bytes()
        .zip(got.bytes())
        .position(|(a, b)| a != b)
        .unwrap_or(want.len().min(got.len()));
    let cut = |s: &str| {
        let mut lo = at.saturating_sub(160);
        while !s.is_char_boundary(lo) {
            lo -= 1;
        }
        let mut hi = (at + 120).min(s.len());
        while !s.is_char_boundary(hi) {
            hi += 1;
        }
        s[lo..hi].to_string()
    };
    format!(
        "第 {at} 字节起（JS 长 {}，Rust 长 {}）\n  JS  …{}…\n  Rust…{}…",
        want.len(),
        got.len(),
        cut(want),
        cut(got)
    )
}

/// 去掉 workStats 的 routeCalls（这一轮实际调了几次 route()）再比：JS 注明它不稳（place.js 的 newRoundWork），
/// 引擎拒得更早时，同一排法再被提出就要重算一次，图和别的数都一样
fn no_route_calls(s: &str) -> String {
    const KEY: &str = "\"routeCalls\":";
    let mut parts = s.split(KEY);
    let mut out = parts.next().unwrap_or("").to_string();
    for p in parts {
        out.push_str(KEY);
        out.push_str(p.trim_start_matches(|c: char| c.is_ascii_digit()));
    }
    out
}

#[derive(Default)]
struct Tally {
    tasks: usize,
    bytes: usize,
    bad: Vec<String>,
}

fn line(name: &str) -> Tally {
    let dir = root().join(name);
    let graph_text = std::fs::read_to_string(dir.join("graph.json")).expect("graph.json");
    let mut t = Tally::default();
    // 帮手线程：一个引擎按派活的先后做完全部活（同 JS 的一个帮手线程）
    let mut eng = Engine::new();
    let h = eng
        .load_graph(&graph_text)
        .unwrap_or_else(|e| panic!("{name}：{e}"));
    for e in jsonl(&dir.join("worker.jsonl")) {
        let i = e.get("i").and_then(Value::as_num).expect("i");
        let task = golden::to_text(e.get("task").expect("task"));
        let want = golden::to_text(e.get("out").expect("out"));
        t.tasks += 1;
        t.bytes += want.len();
        match eng.run(h, &task, false) {
            Ok(got) if got == want || no_route_calls(&got) == no_route_calls(&want) => {}
            Ok(got) => t.bad.push(format!(
                "{name} 帮手第 {i} 份活：{}",
                first_diff(&want, &got)
            )),
            Err(err) => t.bad.push(format!("{name} 帮手第 {i} 份活：出错 {err}")),
        }
    }
    // 单线程驱动的 optimize：另一个引擎（主线程）
    let mut main = Engine::new();
    let h = main.load_graph(&graph_text).expect("图");
    for e in jsonl(&dir.join("main.jsonl")) {
        if e.get("fn").and_then(Value::as_str) != Some("optimize") {
            continue;
        }
        let i = e.get("i").and_then(Value::as_num).expect("i");
        let mut task = golden::fast::IndexMap::default();
        task.insert("kind".to_string(), Value::Str("optimize".into()));
        task.insert(
            "options".to_string(),
            e.get("options").expect("options").clone(),
        );
        let want = golden::to_text(e.get("out").expect("out"));
        t.tasks += 1;
        t.bytes += want.len();
        match main.run(h, &golden::to_text(&Value::Obj(task)), false) {
            Ok(got) if got == want || no_route_calls(&got) == no_route_calls(&want) => {}
            Ok(got) => t.bad.push(format!(
                "{name} 主线程第 {i} 次 optimize：{}",
                first_diff(&want, &got)
            )),
            Err(err) => t
                .bad
                .push(format!("{name} 主线程第 {i} 次 optimize：出错 {err}")),
        }
    }
    t
}

#[test]
fn text_same_as_js() {
    let names = lines();
    let results: Vec<(String, Tally)> = std::thread::scope(|s| {
        let hs: Vec<_> = names
            .iter()
            .map(|n| s.spawn(move || (n.clone(), line(n))))
            .collect();
        hs.into_iter()
            .map(|h| h.join().expect("线程没 panic"))
            .collect()
    });
    let (mut tasks, mut bytes, mut bad) = (0, 0, Vec::new());
    for (name, t) in results {
        println!(
            "{name:<11} {:>3} 份活，结果 {:>9} 字节，{} 份不一样",
            t.tasks,
            t.bytes,
            t.bad.len()
        );
        tasks += t.tasks;
        bytes += t.bytes;
        bad.extend(t.bad);
    }
    println!(
        "合计 {tasks} 份活，结果 {bytes} 字节，{} 份不一样",
        bad.len()
    );
    assert!(tasks > 250, "比的活太少（{tasks}）：重跑 node {SCRIPT}");
    assert!(
        bad.is_empty(),
        "{} 份和 JS 不一样：\n{}",
        bad.len(),
        bad.iter().take(8).cloned().collect::<Vec<_>>().join("\n")
    );
}

#[test]
fn errors_come_back_as_text() {
    let mut eng = Engine::new();
    assert!(eng.load_graph("{").unwrap_err().contains("不是标准 JSON"));
    assert!(eng
        .run(7, "{}", false)
        .unwrap_err()
        .to_string()
        .contains("没有句柄"));
    let dir = root().join(lines().first().expect("有线"));
    let h = eng
        .load_graph(&std::fs::read_to_string(dir.join("graph.json")).expect("graph.json"))
        .expect("图");
    assert!(eng
        .run(h, r#"{"kind":"nope"}"#, false)
        .unwrap_err()
        .to_string()
        .contains("不认识的活"));
    // 后处理的活不看句柄
    assert!(eng
        .run(0, r#"{"kind":"finish"}"#, false)
        .unwrap_err()
        .to_string()
        .contains("没有 ctx"));
    assert!(eng
        .run(
            h,
            r#"{"kind":"search","options":{"seed":"x"},"rounds":[0]}"#,
            false
        )
        .is_err());
    assert_eq!(eng.graph_count(), 1);
    assert!(eng.drop_graph(h) && !eng.drop_graph(h));
    assert_eq!(eng.graph_count(), 0);
}

/// Rust 版不跑的选项（无效类型、不认识的 routeOptions 键）：交回 Unsupported（dsp_run 返回 2，JS 那头按「option」退回 JS）；
/// 给了不起作用的值（0、false、null）、只给驱动和后处理读的键照常跑
#[test]
fn unsupported_options_refused() {
    let mut eng = Engine::new();
    let dir = root().join(lines().first().expect("有线"));
    let h = eng
        .load_graph(&std::fs::read_to_string(dir.join("graph.json")).expect("graph.json"))
        .expect("图");
    let task = |ro: &str, kind: &str| match kind {
        "cands" => {
            format!(r#"{{"kind":"cands","options":{{"routeOptions":{ro}}},"part":0,"parts":4}}"#)
        }
        _ => format!(
            r#"{{"kind":"{kind}","options":{{"iterations":20,"restarts":1,"seed":3,"routeOptions":{ro}}},"rounds":[0]}}"#
        ),
    };
    for (ro, why) in [
        (r#"{"power":"tesla","westFree":"invalid"}"#, "westFree"),
        (r#"{"power":"tesla","someNewOption":1}"#, "someNewOption"),
    ] {
        for kind in ["search", "cands", "optimize"] {
            match eng.run(h, &task(ro, kind), false) {
                Err(e @ RunError::Unsupported(_)) => {
                    assert_eq!(e.code(), 2);
                    assert!(e.to_string().contains(why), "{ro} {kind}：{e}");
                }
                other => panic!("{ro} {kind}：应该不跑，实际 {other:?}"),
            }
        }
    }
    for ro in [
        r#"{"power":"tesla","core":"typeset","rowWidth":40}"#,
        r#"{"power":"tesla","midStreets":1,"westItems":[1001,1002],"westFree":true,"seamEdge":"top","seamCost":4,"seamLegs":true}"#,
        r#"{"power":"tesla","rowWidth":0,"midStreets":0,"seamLegs":false,"seamEdge":null,"westFree":false}"#,
        r#"{"power":"tesla","reroute":true,"rrTau":2,"groundTax":true,"taxNode":1,"sideFallback":false,"handoffLeft":true,"bigIters":100,"attachHeur":true,"pileTech":2,"lanes":2,"splitCands":true}"#,
    ] {
        for kind in ["search", "cands", "optimize"] {
            assert!(
                eng.run(h, &task(ro, kind), false).is_ok(),
                "{ro} {kind}：应该照常跑"
            );
        }
    }
}

/// 网址不在能跑的那几个里（site.rs：dspbp.com、本机、file:、Cloudflare 预览、Node）：活一律不跑，交回 Host（dsp_run 返回 3，
/// JS 那头照 JS 跑、按「host」记一次退回）；能跑的网址照常跑。DSQ 嵌的页面也不跑（用户：只在自己的网站上）
#[test]
fn host_check_refuses_other_sites() {
    let dir = root().join(lines().first().expect("有线"));
    let graph = std::fs::read_to_string(dir.join("graph.json")).expect("graph.json");
    let task = r#"{"kind":"search","options":{"iterations":20,"restarts":1,"seed":3,"routeOptions":{"power":"tesla"}},"rounds":[0]}"#;
    for href in [
        "https://example.com/generator.html",
        "blob:https://dspbp.com.evil.example/abc",
        "https://dsq.svlik.com/dsqnew/generator.html",
        "blob:null/abc",
    ] {
        let mut eng = Engine::at(href);
        let h = eng.load_graph(&graph).expect("图照样读得进");
        match eng.run(h, task, false) {
            Err(e @ RunError::Host(_)) => {
                assert_eq!(e.code(), 3);
                assert!(e.to_string().contains(href), "{e}");
            }
            other => panic!("{href}：应该不跑，实际 {other:?}"),
        }
    }
    for href in [
        "",
        "https://dspbp.com/en/generator.html?engine=rust",
        "blob:https://www.dspbp.com/abc",
        "blob:http://127.0.0.1:5173/abc",
        "https://1a2b3c4d.dspbp.pages.dev/",
        "file:///home/someone/web/dist/generator.html",
    ] {
        let mut eng = Engine::at(href);
        let h = eng.load_graph(&graph).expect("图");
        assert!(eng.run(h, task, false).is_ok(), "{href:?}：应该照常跑");
    }
    // 本机建的引擎（没有 location，同 Node）照常跑
    let mut eng = Engine::new();
    let h = eng.load_graph(&graph).expect("图");
    assert!(eng.run(h, task, false).is_ok());
}
