//! 原样重放网页里帮手线程收到的活（tools/rust/capture-tasks.mjs 录的），量用时、对结果。跨线、赤道都能录，比合成的语料更像真的。
//!
//!   cd rust && cargo run --release -p wasm --example replay -- <目录> [--reps 3] [--only 名字的一部分] [--slow 5]
//!
//! 目录里一个文件是一个帮手线程：一行一条，`G <图>` 换图，`T <活> <结果的 FNV-1a，8 位十六进制>` 跑一份。先跑的缓存留给后跑的，同真的线程。
//! 每个文件取最快的那遍；结果和录的不一样就报出来、退出码 1。--slow N 打最慢的 N 份。
use std::time::Instant;

use dsp_engine::Engine;

fn arg(name: &str) -> Option<String> {
    let a: Vec<String> = std::env::args().collect();
    a.iter()
        .position(|x| x == name)
        .and_then(|i| a.get(i + 1).cloned())
}

fn fnv(s: &str) -> String {
    let mut h: u32 = 0x811c_9dc5;
    for b in s.bytes() {
        h ^= b as u32;
        h = h.wrapping_mul(0x0100_0193);
    }
    format!("{h:08x}")
}

/// 活里 "core" 写的是哪个内核（只给分类用）
fn label(task: &str) -> &'static str {
    let search = task.contains("\"kind\":\"search\"");
    match (search, task.contains("\"core\":\"typeset\"")) {
        (true, true) => "搜索·排版",
        (true, false) => "搜索·主干",
        _ => "初始解",
    }
}

fn main() {
    let dir = std::env::args().nth(1).expect("要给目录");
    let reps: usize = arg("--reps").map_or(3, |s| s.parse().expect("--reps 是数"));
    let slow: usize = arg("--slow").map_or(0, |s| s.parse().expect("--slow 是数"));
    let only = arg("--only");
    let mut files: Vec<_> = std::fs::read_dir(&dir)
        .expect("目录")
        .map(|e| e.expect("文件").path())
        .filter(|p| p.extension().is_some_and(|x| x == "tasks"))
        .filter(|p| {
            only.as_ref().is_none_or(|o| {
                p.file_name()
                    .is_some_and(|n| n.to_string_lossy().contains(o))
            })
        })
        .collect();
    files.sort();
    let kinds = ["搜索·排版", "搜索·主干", "初始解"];
    let mut total = [0.0; 3];
    let mut bad = 0;
    for f in &files {
        let text = std::fs::read_to_string(f).expect("读文件");
        let mut best: Vec<f64> = Vec::new();
        let mut labels: Vec<&str> = Vec::new();
        for rep in 0..reps {
            let mut e = Engine::new();
            let mut h = 0;
            let mut n = 0;
            for l in text.lines() {
                if let Some(g) = l.strip_prefix("G ") {
                    if h != 0 {
                        e.drop_graph(h);
                    }
                    h = e.load_graph(g).expect("图");
                    continue;
                }
                let (task, want) = l
                    .strip_prefix("T ")
                    .and_then(|x| x.rsplit_once(' '))
                    .expect("一行活");
                let t0 = Instant::now();
                let out = e.run(h, task, false).unwrap_or_else(|e| panic!("{e}"));
                let ms = t0.elapsed().as_secs_f64() * 1000.0;
                if rep == 0 {
                    best.push(ms);
                    labels.push(label(task));
                    if fnv(&out) != want {
                        bad += 1;
                        eprintln!("{} 第 {n} 份：和录的不一样", f.display());
                    }
                } else {
                    best[n] = best[n].min(ms);
                }
                n += 1;
            }
        }
        let mut sum = [0.0; 3];
        for (ms, l) in best.iter().zip(&labels) {
            sum[kinds.iter().position(|k| k == l).expect("分类")] += ms;
        }
        println!(
            "{:<28} {:>4} 份  排版 {:>8.1}  主干 {:>8.1}  初始解 {:>7.1} 毫秒",
            f.file_stem().unwrap_or_default().to_string_lossy(),
            best.len(),
            sum[0],
            sum[1],
            sum[2]
        );
        let mut order: Vec<usize> = (0..best.len()).collect();
        order.sort_by(|&a, &b| best[b].total_cmp(&best[a]));
        for &i in order.iter().take(slow) {
            println!("    第 {i} 份 {} {:.1} 毫秒", labels[i], best[i]);
        }
        for (a, b) in total.iter_mut().zip(sum) {
            *a += b;
        }
    }
    println!(
        "合计 {:.1} 毫秒：排版 {:.1}、主干 {:.1}、初始解 {:.1}",
        total.iter().sum::<f64>(),
        total[0],
        total[1],
        total[2]
    );
    if bad > 0 {
        eprintln!("{bad} 份不一样");
        std::process::exit(1);
    }
}
