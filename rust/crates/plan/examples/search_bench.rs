//! 搜索（place 的 search_rounds）的用时，同 tools/rust/search-bench.mjs（JS 那头）：同一批活、同样的步数、不限时。
//! 活是 tools/rust/dump-search.mjs 导的 $DSP_GOLDEN/search/<线>/worker.jsonl 里帮手线程的 search 活（默认主干内核的，
//! `--core typeset` 换成排版内核的），按派活的先后跑；
//! 每条线每一遍一个新的 SearchCache（像一个新的帮手线程）。先热身一遍不计时，再跑 --reps 遍，每条线取最快的那遍。
//! 每条线打一个校验（同 JS 那头），和 JS 的不一样就报出来、退出码 1。热身那遍在步数没改时顺带和标准答案逐位比。
//!
//!   cd rust && cargo run --release -p plan --example search_bench -- [--js js.txt] [--reps 3] [--iterations N] [--only 线,线] [--core master|typeset]
//!
//! - `--js`：search-bench.mjs 的输出（`node tools/rust/search-bench.mjs --out js.txt`，同样的 --iterations），并排打出 JS 的数和倍数。
//! - `--iterations N`：每份活的步数改成 N（两头要给一样的）。
//! - `--core typeset`：只跑排版内核的活（两头要给一样的；默认 master）。
use std::collections::HashMap;
use std::time::Instant;

use golden::Value;
use model::conv::{Cx, FromV, ToV};
use model::Graph;
use plan::place::{search_rounds, Ctl, RoundOut, SearchCache, SearchOptions};

struct Task {
    options: SearchOptions,
    rounds: Vec<u32>,
    /// JS 的结果（步数没改时比）
    out: Value,
}

struct Line {
    name: String,
    graph: Graph,
    tasks: Vec<Task>,
    rounds: usize,
    steps: f64,
}

fn arg(name: &str) -> Option<String> {
    let a: Vec<String> = std::env::args().collect();
    a.iter()
        .position(|x| x == name)
        .and_then(|i| a.get(i + 1).cloned())
}

fn load(only: Option<&[String]>, iters: Option<f64>, core: &str) -> Vec<Line> {
    let dir = golden::require("search", "tools/rust/dump-search.mjs");
    let m = golden::load(&dir.join("manifest.json"));
    let names: Vec<String> = m
        .get("lines")
        .and_then(Value::as_obj)
        .expect("manifest 的 lines")
        .keys()
        .cloned()
        .collect();
    let mut out = Vec::new();
    for name in names {
        if only.is_some_and(|o| !o.contains(&name)) {
            continue;
        }
        let d = dir.join(&name);
        let graph = Graph::from_v(&golden::load(&d.join("graph.json")), &Cx::default())
            .unwrap_or_else(|e| panic!("{name} 的 graph：{e}"));
        let cx = graph.cx();
        let text = std::fs::read_to_string(d.join("worker.jsonl")).expect("worker.jsonl");
        let mut tasks = Vec::new();
        for l in text.lines().filter(|l| !l.is_empty()) {
            let e = golden::parse(l).expect("一行标准 JSON");
            if e.get("kind").and_then(Value::as_str) != Some("search")
                || e.get("core").and_then(Value::as_str) != Some(core)
            {
                continue;
            }
            let task = e.get("task").expect("task");
            let mut options = SearchOptions::from_v(task.get("options").expect("options"), &cx)
                .unwrap_or_else(|err| panic!("{name} 的 options：{err}"));
            if let Some(n) = iters {
                options.iterations = n;
            }
            let rounds: Vec<u32> =
                FromV::from_v(task.get("rounds").expect("rounds"), &cx).expect("rounds");
            tasks.push(Task {
                options,
                rounds,
                out: e.get("out").cloned().unwrap_or(Value::Undef),
            });
        }
        if tasks.is_empty() {
            continue;
        }
        let rounds = tasks.iter().map(|t| t.rounds.len()).sum();
        let steps = tasks
            .iter()
            .map(|t| t.rounds.len() as f64 * t.options.iterations)
            .sum();
        out.push(Line {
            name,
            graph,
            tasks,
            rounds,
            steps,
        });
    }
    out
}

/// 校验（同 search-bench.mjs）：各轮最好那张的代价、存档几个、存档各张的代价，写成字、32 位 FNV-1a
fn check(outs: &[Vec<RoundOut>]) -> String {
    let mut s = String::new();
    for out in outs {
        for r in out {
            s.push_str(&jsmath::number_to_string(r.best.layout.cost));
            s.push('|');
            s.push_str(&r.archive.len().to_string());
            s.push('|');
            let costs: Vec<String> = r
                .archive
                .iter()
                .map(|e| jsmath::number_to_string(e.layout.cost))
                .collect();
            s.push_str(&costs.join(","));
            s.push(';');
        }
    }
    let mut h: u32 = 0x811c_9dc5;
    for u in s.encode_utf16() {
        h ^= u as u32;
        h = h.wrapping_mul(0x0100_0193);
    }
    format!("{h:08x}")
}

fn run(l: &Line) -> (f64, Vec<Vec<RoundOut>>) {
    let mut cache = SearchCache::new();
    let t0 = Instant::now();
    let outs: Vec<Vec<RoundOut>> = l
        .tasks
        .iter()
        .map(|t| {
            search_rounds(
                &mut cache,
                &l.graph,
                &t.options,
                &t.rounds,
                &mut Ctl::default(),
            )
            .unwrap_or_else(|e| panic!("{}：{e}", l.name))
        })
        .collect();
    (t0.elapsed().as_secs_f64() * 1000.0, outs)
}

/// search-bench.mjs 的输出：线 → (毫秒, 校验)
fn read_js(path: &str) -> HashMap<String, (f64, String)> {
    let text = std::fs::read_to_string(path).unwrap_or_else(|e| panic!("读不了 {path}：{e}"));
    let mut m = HashMap::new();
    for l in text.lines() {
        let f: Vec<&str> = l.split_whitespace().collect();
        if let (6, Ok(ms)) = (f.len(), f.get(4).map_or("", |x| x).parse::<f64>()) {
            m.insert(f[0].to_string(), (ms, f[5].to_string()));
        }
    }
    m
}

fn main() {
    let reps: usize = arg("--reps").map_or(3, |s| s.parse().expect("--reps 是数"));
    let iters: Option<f64> = arg("--iterations").map(|s| s.parse().expect("--iterations 是数"));
    let only: Option<Vec<String>> =
        arg("--only").map(|s| s.split(',').map(str::to_string).collect());
    let js = arg("--js").map(|p| read_js(&p));
    let core = arg("--core").unwrap_or_else(|| "master".into());
    let lines = load(only.as_deref(), iters, &core);
    let mut bad = 0;
    let mut best: Vec<(f64, String)> = Vec::new();
    // 热身：顺带核结果
    for l in &lines {
        let (_, outs) = run(l);
        if iters.is_none() {
            let cx = l.graph.cx();
            for (t, out) in l.tasks.iter().zip(&outs) {
                let got = Value::Arr(out.iter().map(|r| r.to_v(&cx)).collect());
                let r = golden::diff(&t.out, &got, &golden::Opts::default().max(3));
                if !r.same() {
                    bad += 1;
                    eprintln!("{}：和标准答案不一样 {}", l.name, r.text());
                }
            }
        }
        best.push((f64::INFINITY, check(&outs)));
    }
    for _ in 0..reps {
        for (l, b) in lines.iter().zip(best.iter_mut()) {
            let (ms, outs) = run(l);
            let c = check(&outs);
            assert_eq!(c, b.1, "{}：两遍的校验不一样", l.name);
            b.0 = b.0.min(ms);
        }
    }
    println!(
        "{:<11} {:>4} {:>4} {:>7} {:>10} {:>10} {:>7}  校验",
        "线", "份", "轮", "步", "Rust 毫秒", "JS 毫秒", "JS/Rust"
    );
    let (mut tr, mut tj, mut steps) = (0.0, 0.0, 0.0);
    let mut all_js = js.is_some();
    for (l, (ms, c)) in lines.iter().zip(&best) {
        let j = js.as_ref().and_then(|m| m.get(&l.name));
        let (jms, ratio, note) = match j {
            Some((jm, jc)) => {
                if jc != c {
                    bad += 1;
                }
                (
                    format!("{jm:.1}"),
                    format!("{:.2}", jm / ms),
                    if jc == c {
                        String::new()
                    } else {
                        format!("（JS {jc}）")
                    },
                )
            }
            None => {
                all_js = false;
                ("-".into(), "-".into(), String::new())
            }
        };
        if let Some((jm, _)) = j {
            tj += jm;
        }
        tr += ms;
        steps += l.steps;
        println!(
            "{:<11} {:>4} {:>4} {:>7} {:>10.1} {:>10} {:>7}  {c}{note}",
            l.name,
            l.tasks.len(),
            l.rounds,
            l.steps,
            ms,
            jms,
            ratio
        );
    }
    println!(
        "{:<11} {:>4} {:>4} {:>7} {:>10.1} {:>10} {:>7}",
        "合计",
        lines.iter().map(|l| l.tasks.len()).sum::<usize>(),
        lines.iter().map(|l| l.rounds).sum::<usize>(),
        steps,
        tr,
        if all_js {
            format!("{tj:.1}")
        } else {
            "-".into()
        },
        if all_js {
            format!("{:.2}", tj / tr)
        } else {
            "-".into()
        }
    );
    println!(
        "每步：Rust {:.4} 毫秒{}",
        tr / steps,
        if all_js {
            format!("，JS {:.4} 毫秒", tj / steps)
        } else {
            String::new()
        }
    );
    if bad > 0 {
        eprintln!("{bad} 处不一样");
        std::process::exit(1);
    }
}
