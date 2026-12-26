//! route() 的用时（同 tools/perf/bench.mjs）：7 条 perf 样本线各 600 个排法，每条线先热身一遍不计时，再跑 3 遍取最快的，报每次平均毫秒。
//! 热身那一遍顺带核结果：每个排法的 bench 那组数（bench.mjs 哈希的那组，同 tests/route.rs 的 (b)）和标准答案逐位比，不一样就报出来、退出码 1。
//! 两列：「整份」是 route()（每次合选项、拼 JS 那份布局，和 bench.mjs 量的一样）；「搜索用」是 route_lite()（选项每条线合一次，
//! 不拼布局，退火每个候选调的就是它）。一个 RouteScratch 从头用到尾。读 tools/rust/dump-route.mjs 导的 out/rust-golden/route/（graph、选项、排法）。
//!
//!   cd rust && cargo run --release -p plan --example route_bench -- [--js <bench.mjs 的输出>] [--reps 3] [--steps] [--front] [--anneal]
//!
//! - `--js`：bench.mjs 的输出存成的文件（`node tools/perf/bench.mjs . out/perf-corpus.json --reps 3 > js.txt`），并排打出 JS 的数和倍数。
//! - `--lite`：只量「搜索用」那一列（剖析时用）。
//! - `--only <线名>`：只跑这一条线（剖析时用）。
//! - `--steps`：每一步各用了多少（照 route.rs 的 layout() 一步一步调；样本线都没开 powerHoles，没有第二遍）。热身一遍，
//!   再跑 `--reps` 遍，每一步各取最快的那遍。
//! - `--front`：只跑前两步（positions、belts），量这两步的改动、数指令（`/usr/bin/time -l`）时噪声小。
//! - `--no-give-back`：route_lite 的结果用完直接扔（默认还给 RouteScratch：`give_back`，同搜索里的用法，布线的缓冲下一次接着用）。
//! - `--anneal`：比 earlySorters 两臂。600 个排法按样本里的三段退火（每段 200 个）当成依次提出的候选，照 place.js 的 runRound 接受：
//!   每个候选先抽一个随机数，rejectFloor 偷看它（下限超过当前代价、按温度也接受不了就拒）；算完的按同一个随机数判接受。
//!   两臂接受的先后要一模一样（构造上不改结果，这里核），只比用时。
use model::bench::BenchTuple;
use model::conv::{from_value, Cx, ToV};
use model::dump::CaseData;
use model::layout::RouteOutcome;
use model::options::{EarlySorters, Opt, RouteHooks, RouteOptions};
use model::{Graph, SearchState};
use plan::ctx::RouteCtx;
use plan::positions::Columns;
use plan::rng::Rng;
use plan::route::{resolve_options, route, route_lite, RouteScratch, Routed};
use std::collections::HashMap;
use std::time::Instant;

struct Case {
    name: String,
    graph: Graph,
    options: RouteOptions,
    /// 合好的选项（route_lite 用）
    opt: Opt,
    states: Vec<SearchState>,
    /// 每个排法 bench 那组数的标准答案
    bench: Vec<BenchTuple>,
}

/// 读 7 条样本线。full 为假时不读标准答案（bench.json 很大，--front、--steps 用不着；bench 留空）
fn load(full: bool) -> Vec<Case> {
    golden::route::cases()
        .into_iter()
        .filter(|c| !c.extra)
        .map(|c| {
            let (graph, options, states, bench) = if full {
                let d = CaseData::load(&c);
                (d.graph, d.options, d.states, d.bench.tuples)
            } else {
                let read = |name: &str| golden::load(&c.dir.join(name));
                let from = |name: &str| format!("{}/{name}", c.name);
                (
                    from_value(&read("graph.json"))
                        .unwrap_or_else(|e| panic!("{}：{e}", from("graph.json"))),
                    from_value(&read("route-options.json"))
                        .unwrap_or_else(|e| panic!("{}：{e}", from("route-options.json"))),
                    from_value(&read("states.json"))
                        .unwrap_or_else(|e| panic!("{}：{e}", from("states.json"))),
                    Vec::new(),
                )
            };
            // bench.mjs 用样本原样的选项（earlySorters 没钉，'auto'）；不给 rejectFloor 时 earlySorters 不起作用
            let mut options: RouteOptions = options;
            options.early_sorters = None;
            Case {
                name: c.name,
                graph,
                opt: resolve_options(&options),
                options,
                states,
                bench,
            }
        })
        .collect()
}

/// bench.mjs 的输出：每行「名字 600 个排法 x.xxx ms/次 哈希」
fn read_js(path: &str) -> HashMap<String, f64> {
    let text = std::fs::read_to_string(path).unwrap_or_else(|e| panic!("读不了 {path}：{e}"));
    text.lines()
        .filter_map(|l| {
            let w: Vec<&str> = l.split_whitespace().collect();
            let i = w.iter().position(|x| *x == "ms/次")?;
            Some((w.first()?.to_string(), w.get(i - 1)?.parse().ok()?))
        })
        .collect()
}

/// 跑一遍这条线的全部排法：lite 时 route_lite（不拼布局；give 时用完还给 RouteScratch），不然 route()
fn pass(c: &Case, sc: &mut RouteScratch, lite: bool, give: bool) -> f64 {
    let t = Instant::now();
    for s in &c.states {
        let mut hooks = RouteHooks::default();
        if lite {
            let out = route_lite(&c.graph, s, &c.options, &c.opt, &mut hooks, sc).expect("route()");
            let out = std::hint::black_box(out);
            if give {
                sc.give_back(out);
            }
        } else {
            let out = route(&c.graph, s, &c.options, &mut hooks, sc).expect("route()");
            std::hint::black_box(out);
        }
    }
    t.elapsed().as_secs_f64() * 1e3
}

/// 热身那一遍：照样跑一遍，顺带把每个排法 bench 那组数和标准答案逐位比，返回几个不一样（give 时拼一份副本比，原来那份还回去）
fn check_pass(c: &Case, sc: &mut RouteScratch, lite: bool, give: bool) -> usize {
    let cx = Cx::default();
    let mut bad = 0;
    assert_eq!(
        c.states.len(),
        c.bench.len(),
        "{}：排法和标准答案个数不一样",
        c.name
    );
    for (s, want) in c.states.iter().zip(&c.bench) {
        let mut hooks = RouteHooks::default();
        let out = if lite {
            let r = route_lite(&c.graph, s, &c.options, &c.opt, &mut hooks, sc).expect("route()");
            if give {
                let o = r.clone().into_outcome(s);
                sc.give_back(r);
                o
            } else {
                r.into_outcome(s)
            }
        } else {
            route(&c.graph, s, &c.options, &mut hooks, sc).expect("route()")
        };
        let same = match out {
            RouteOutcome::Done(l) => golden::diff(
                &want.to_v(&cx),
                &BenchTuple::of(&l).to_v(&cx),
                &golden::Opts::default(),
            )
            .same(),
            RouteOutcome::Rejected { .. } => false,
        };
        if !same {
            bad += 1;
        }
    }
    bad
}

fn bench(cases: &[Case], reps: usize, js: &HashMap<String, f64>, lite_only: bool, give: bool) {
    let mut sc = RouteScratch::default();
    // 没量的（--lite 时的整份）是 ∞，写成「—」
    let ratio = |j: Option<f64>, r: f64| match j {
        Some(j) if r.is_finite() => format!("{:.2}×", j / r),
        _ => "—".into(),
    };
    let ms = |x: f64| {
        if x.is_finite() {
            format!("{x:.4}")
        } else {
            "—".into()
        }
    };
    println!(
        "Rust 毫秒/次：整份 = route()（拼 JS 那份布局），搜索用 = route_lite()（不拼，{}）",
        if give {
            "用完还回去"
        } else {
            "用完就扔"
        }
    );
    println!("线         排法     整份   搜索用   JS ms/次   JS/整份   JS/搜索用");
    let (mut tf, mut tl, mut tj, mut n, mut bad) = (0.0, 0.0, 0.0, 0usize, 0usize);
    for c in cases {
        let mut best = [f64::INFINITY; 2];
        for (k, lite) in [false, true].into_iter().enumerate() {
            if lite_only && !lite {
                continue;
            }
            bad += check_pass(c, &mut sc, lite, give); // 热身，顺带核结果
            for _ in 0..reps {
                best[k] = best[k].min(pass(c, &mut sc, lite, give));
            }
        }
        let m = c.states.len() as f64;
        let (full, lite) = (best[0] / m, best[1] / m);
        let j = js.get(&c.name).copied();
        tf += best[0];
        tl += best[1];
        n += c.states.len();
        if let Some(j) = j {
            tj += j * m;
        }
        println!(
            "{:<9} {:>5}   {:>6}   {:>6}   {:>8}   {:>7}   {:>9}",
            c.name,
            c.states.len(),
            ms(full),
            ms(lite),
            j.map_or("—".into(), |j| format!("{j:.3}")),
            ratio(j, full),
            ratio(j, lite),
        );
    }
    let n = n as f64;
    let j = (tj > 0.0).then_some(tj / n);
    println!(
        "合计      {:>5}   {:>6}   {:>6}   {:>8}   {:>7}   {:>9}",
        n,
        ms(tf / n),
        ms(tl / n),
        j.map_or("—".into(), |j| format!("{j:.3}")),
        ratio(j, tf / n),
        ratio(j, tl / n),
    );
    println!("bench 那组数（bench.mjs 哈希的）和标准答案：{bad} 个排法不一样");
    if bad > 0 {
        std::process::exit(1);
    }
}

/// 照 route.rs 的 layout() 一步一步调、各步计时（不给 rejectFloor：几问都不问；分拣器单拿出来先排，scoreLayout 直接用，结果一样）
fn steps(cases: &[Case], reps: usize, give: bool) {
    use plan::{belts, elevation, ports, positions, score, sorters, tracks};
    const NAMES: [&str; 8] = [
        "positions",
        "belts",
        "tracks",
        "ports",
        "elevation",
        "sorters",
        "score",
        "合计",
    ];
    let mut cols = Columns::default();
    let mut ss = sorters::Scratch::default();
    let mut bts = belts::Scratch::default();
    let mut es = elevation::Scratch::default();
    let mut bs = score::ScoreScratch::default();
    println!("各步每次平均毫秒（括号里是占这条线的几成；热身一遍，再跑 {reps} 遍各步取最快的）：");
    println!("{:<9} {}", "线", NAMES.map(|n| format!("{n:>14}")).join(""));
    for c in cases {
        let opt = resolve_options(&c.options);
        let mut t = [f64::INFINITY; 8];
        for rep in 0..=reps {
            let mut tp = [0.0f64; 8];
            for s in &c.states {
                let mut ctx = RouteCtx::new(&c.graph, s, &c.options, &opt, None);
                ctx.cols = std::mem::take(&mut cols);
                let mut hooks = RouteHooks::default();
                let mut lap = Instant::now();
                let mut tick = |k: usize, t: &mut [f64; 8]| {
                    let now = Instant::now();
                    t[k] += (now - lap).as_secs_f64() * 1e3;
                    lap = now;
                };
                positions::place_blocks(&mut ctx).unwrap();
                tick(0, &mut tp);
                belts::route_items_with(&mut ctx, &mut bts).unwrap();
                tick(1, &mut tp);
                tracks::place_tracks(&mut ctx).unwrap();
                tick(2, &mut tp);
                ports::place_ports(&mut ctx).unwrap();
                tick(3, &mut tp);
                assert!(!opt.no_lift && !opt.quick, "样本线都是 liftLegs");
                elevation::lift_legs(&mut ctx, &mut es, None).unwrap();
                tick(4, &mut tp);
                ctx.sorter_plan = Some(score::sorter_plan_of(&ctx, &mut ss).unwrap());
                tick(5, &mut tp);
                let out = score::score_layout_take(&mut ctx, &mut hooks, &mut ss, &mut bs).unwrap();
                let out = std::hint::black_box(out);
                if let (true, Routed::Done(sd)) = (give, out) {
                    bts.give_back(sd.segments, sd.taps, sd.chains, sd.sides);
                }
                tick(6, &mut tp);
                // 同 route.rs 的 layout()：块的位置那几张表留给下一次
                cols = std::mem::take(&mut ctx.cols);
                cols.recycle(&mut ctx);
            }
            if rep > 0 {
                for (a, b) in t.iter_mut().zip(tp).take(7) {
                    *a = a.min(b);
                }
            }
        }
        let n = c.states.len() as f64;
        t[7] = t[..7].iter().sum();
        let row: Vec<String> = t
            .iter()
            .map(|x| format!("{:>7.4}({:>4.0}%)", x / n, 100.0 * x / t[7]))
            .collect();
        println!("{:<9} {}", c.name, row.join(""));
    }
}

/// 只跑前两步（positions、belts）：每个排法新建上下文，place_blocks、route_items_with 各计时，热身一遍再跑 reps 遍各取最快的
/// （量这两步的改动、数指令时用：别的步骤不跑，噪声小）。give 时布线写的段、链、两侧表还给 belts 的缓冲，别的（和不还时的这几样）
/// 跟着上下文扔掉，还和扔的时间都算在 belts 里
fn front(cases: &[Case], reps: usize, give: bool) {
    use plan::{belts, positions};
    let mut cols = Columns::default();
    let mut bs = belts::Scratch::default();
    println!("前两步每次平均毫秒（热身一遍，再跑 {reps} 遍各取最快的）：");
    println!("线         positions      belts");
    let (mut sum, mut n) = ([0.0f64; 2], 0usize);
    for c in cases {
        let mut t = [f64::INFINITY; 2];
        for rep in 0..=reps {
            let mut tp = [0.0f64; 2];
            for s in &c.states {
                let mut ctx = RouteCtx::new(&c.graph, s, &c.options, &c.opt, None);
                ctx.cols = std::mem::take(&mut cols);
                let t0 = Instant::now();
                positions::place_blocks(&mut ctx).unwrap();
                let t1 = Instant::now();
                belts::route_items_with(&mut ctx, &mut bs).unwrap();
                cols = std::mem::take(&mut ctx.cols);
                cols.recycle(&mut ctx);
                if give {
                    bs.give_back(
                        std::mem::take(&mut ctx.segments),
                        std::mem::take(&mut ctx.taps),
                        std::mem::take(&mut ctx.chains),
                        std::mem::take(&mut ctx.sides),
                    );
                }
                drop(ctx);
                let t2 = Instant::now();
                tp[0] += (t1 - t0).as_secs_f64() * 1e3;
                tp[1] += (t2 - t1).as_secs_f64() * 1e3;
            }
            if rep > 0 {
                for (a, b) in t.iter_mut().zip(tp) {
                    *a = a.min(b);
                }
            }
        }
        let m = c.states.len() as f64;
        println!("{:<9} {:>10.4} {:>10.4}", c.name, t[0] / m, t[1] / m);
        sum[0] += t[0];
        sum[1] += t[1];
        n += c.states.len();
    }
    let n = n as f64;
    println!("合计      {:>10.4} {:>10.4}", sum[0] / n, sum[1] / n);
}

/// 一遍「退火」：三段各 200 个候选。返回 (毫秒, 每个候选接受没有, 第 k 问拒的次数, 算完的次数)。
/// give 时算完的结果看完代价就还给 RouteScratch（被拒的 route_lite 自己收了）
fn anneal_pass(
    c: &Case,
    early: bool,
    sc: &mut RouteScratch,
    give: bool,
) -> (f64, Vec<bool>, [usize; 8], usize) {
    let mut options = c.options.clone();
    options.early_sorters = Some(EarlySorters::Fixed(early));
    let opt = resolve_options(&options);
    let per_walk = c.states.len() / 3;
    let mut accepted = Vec::with_capacity(c.states.len());
    let (mut rejected, mut done) = ([0usize; 8], 0);
    let t = Instant::now();
    for (w, walk) in c.states.chunks(per_walk).enumerate() {
        let mut rand = Rng::new((1000 + w) as f64);
        // 第一个候选当起点（算完），t0 照 corpus.mjs：max(20, 代价 × 0.05)，降到 0.5
        let first = route_lite(
            &c.graph,
            &walk[0],
            &options,
            &opt,
            &mut RouteHooks::default(),
            sc,
        )
        .unwrap();
        let Routed::Done(l) = first else {
            unreachable!()
        };
        let mut cur = l.cost;
        let t0 = f64::max(20.0, cur * 0.05);
        for (i, s) in walk.iter().enumerate().skip(1) {
            let temp = t0 * (0.5 / t0).powf(i as f64 / walk.len() as f64);
            let u = rand.next(); // 先抽，rejectFloor 偷看它
            let mut asks = 0usize;
            let mut rejects = |floor: f64| {
                asks += 1;
                floor > cur && (cur - floor) / temp < u.ln() - 1e-9
            };
            let mut hooks = RouteHooks {
                reject_floor: Some(&mut rejects),
                sooner: true,
            };
            let out = route_lite(&c.graph, s, &options, &opt, &mut hooks, sc).unwrap();
            let ok = match out {
                Routed::Rejected { .. } => {
                    rejected[asks.min(7)] += 1;
                    false
                }
                Routed::Done(l) => {
                    done += 1;
                    let ok = l.cost <= cur || u < ((cur - l.cost) / temp).exp();
                    if ok {
                        cur = l.cost;
                    }
                    if give {
                        sc.give_back(Routed::Done(l));
                    }
                    ok
                }
            };
            accepted.push(ok);
        }
    }
    (t.elapsed().as_secs_f64() * 1e3, accepted, rejected, done)
}

fn anneal(cases: &[Case], reps: usize, give: bool) {
    let mut sc = RouteScratch::default();
    println!("earlySorters 两臂（模拟退火的 rejectFloor；每次平均毫秒，best of {reps}）：");
    println!("线         候选   false ms   true ms   true/false   在第 1、2、3……问被拒（false | true）            算完的");
    let (mut sf, mut st) = (0.0, 0.0);
    for c in cases {
        let mut res = Vec::new();
        for early in [false, true] {
            anneal_pass(c, early, &mut sc, give); // 热身
            let mut best = f64::INFINITY;
            let mut last = None;
            for _ in 0..reps {
                let (ms, acc, rej, done) = anneal_pass(c, early, &mut sc, give);
                best = best.min(ms);
                last = Some((acc, rej, done));
            }
            res.push((best, last.unwrap()));
        }
        let (bf, (af, rf, df)) = &res[0];
        let (bt, (at, rt, dt)) = &res[1];
        assert_eq!(af, at, "{}：两臂接受的先后不一样", c.name);
        assert_eq!(df, dt, "{}：两臂算完的个数不一样", c.name);
        let n = c.states.len() as f64;
        sf += bf;
        st += bt;
        let hist = |h: &[usize; 8]| {
            h[1..]
                .iter()
                .map(|x| x.to_string())
                .collect::<Vec<_>>()
                .join(" ")
        };
        println!(
            "{:<9} {:>5}   {:>8.3}  {:>8.3}   {:>9.2}    {:<22} | {:<22} {:>5}",
            c.name,
            c.states.len(),
            bf / n,
            bt / n,
            bt / bf,
            hist(rf),
            hist(rt),
            df
        );
    }
    println!("合计（各线用时相加）true/false = {:.3}", st / sf);
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let flag = |k: &str| {
        args.iter()
            .position(|a| a == k)
            .and_then(|i| args.get(i + 1))
            .cloned()
    };
    let reps: usize = flag("--reps").map_or(3, |r| r.parse().expect("--reps 要是数"));
    let js = flag("--js").map(|p| read_js(&p)).unwrap_or_default();
    let light = args.iter().any(|a| a == "--front" || a == "--steps");
    let give = !args.iter().any(|a| a == "--no-give-back");
    let mut cases = load(!light);
    if let Some(only) = flag("--only") {
        cases.retain(|c| c.name == only);
        assert!(!cases.is_empty(), "没有叫 {only} 的线");
    }
    if args.iter().any(|a| a == "--anneal") {
        anneal(&cases, reps, give);
    } else if args.iter().any(|a| a == "--front") {
        front(&cases, reps, give);
    } else if args.iter().any(|a| a == "--steps") {
        steps(&cases, reps, give);
    } else {
        bench(&cases, reps, &js, args.iter().any(|a| a == "--lite"), give);
    }
}
