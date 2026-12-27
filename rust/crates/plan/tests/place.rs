//! place（src/plan/place.js，主干内核和排版内核）对拍 JS：tools/rust/dump-search.mjs 导的 $DSP_GOLDEN/search/（没有就报该跑哪个脚本）。
//! 每条线（驱动真跑的、合成的）三样：
//! - 帮手线程的活（worker.jsonl）：一条线一个 SearchCache，按派活的先后跑 search、cands（同 JS 一个帮手线程做完全部活），
//!   结果和 JS 逐位比（布局、存档的先后、动作和工作量的账都比）；search 另比每一步（起点、每步候选的摘要、收场、代价、
//!   接受没有、随机数抽了几次、route() 调了几次），对不上时报第一处分岔。排版内核（core 'typeset'）的活一样比，另数几份、几步。
//! - 主线程的调用（main.jsonl）：另一个 SearchCache，按先后调 cachedRank、rankCands、adoptCands、precompute、mergeRounds、optimize，
//!   参数里的各轮结果用 JS 交来的（不用 Rust 自己跑的），结果逐位比。
//! - 单个函数（units.json，几条线有）：masterCaps、initialStates 五种参数、neighbor 一批调用（结果、抽了几次随机数、动作）。
//! - 钟（标准答案里都不限时）：timeLimit 加一个假钟，照 JS 每 32 步看一次、过了这一轮的截止就停（工作量的账记 cut）。
//!
//! 一条线一个线程。`cargo test --release -p plan --test place -- --nocapture` 看各线的数。
use std::cell::Cell;
use std::path::{Path, PathBuf};

use golden::{Opts, Value};
use model::conv::{Cx, FromV, ToV};
use model::{Graph, SearchState};
use plan::caps::block_caps;
use plan::place::{
    adopt_cands, cached_rank, initial_states, merge_rounds, move_mix, neighbor, optimize, Spot,
    precompute, rank_cands, run_task, search_rounds, CandsOut, Ctl, Rank, RoundOut, SearchCache,
    SearchOptions, Trace,
};
use plan::rng::Rng;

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
    let text = std::fs::read_to_string(p)
        .unwrap_or_else(|e| panic!("读不了 {}（{e}）：重跑 node {SCRIPT}", p.display()));
    text.lines()
        .filter(|l| !l.is_empty())
        .enumerate()
        .map(|(n, l)| {
            golden::parse(l).unwrap_or_else(|e| panic!("{} 第 {} 行：{e}", p.display(), n + 1))
        })
        .collect()
}

fn graph_of(dir: &Path) -> Graph {
    let p = dir.join("graph.json");
    Graph::from_v(&golden::load(&p), &Cx::default())
        .unwrap_or_else(|e| panic!("{}：{e}", p.display()))
}

fn num(v: &Value) -> f64 {
    v.as_num()
        .unwrap_or_else(|| panic!("要数，实际是 {}", golden::to_text(v)))
}

fn same_num(a: f64, b: f64) -> bool {
    (a.is_nan() && b.is_nan()) || a.to_bits() == b.to_bits()
}

/// 不一样的地方：前几条写下来，总数照数
#[derive(Default)]
struct Bad {
    total: usize,
    list: Vec<String>,
}

impl Bad {
    fn push(&mut self, msg: impl FnOnce() -> String) {
        self.total += 1;
        if self.list.len() < 12 {
            self.list.push(msg());
        }
    }
    fn merge(&mut self, o: Bad) {
        self.total += o.total;
        for m in o.list {
            if self.list.len() < 12 {
                self.list.push(m);
            }
        }
    }
    fn diff(&mut self, label: impl FnOnce() -> String, want: &Value, got: &Value) -> bool {
        let r = golden::diff(want, got, &Opts::default().max(6));
        if !r.same() {
            self.push(|| format!("{}：{}", label(), r.text()));
            return false;
        }
        true
    }
    fn check(self, what: &str) {
        assert!(
            self.total == 0,
            "{what}：{} 处不一样\n{}",
            self.total,
            self.list.join("\n")
        );
    }
}

// ---------- 摘要（同 dump-search.mjs 的 digest） ----------

fn json_str(out: &mut String, s: &str) {
    out.push('"');
    for c in s.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            '\u{8}' => out.push_str("\\b"),
            '\u{c}' => out.push_str("\\f"),
            c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
            c => out.push(c),
        }
    }
    out.push('"');
}

fn json_num(out: &mut String, x: f64) {
    if x.is_finite() {
        out.push_str(&jsmath::number_to_string(x));
    } else {
        out.push_str("null");
    }
}

/// JSON.stringify([rows, pads, blocks, streets || []]) 的 UTF-16 码元做 32 位 FNV-1a
fn digest(st: &SearchState) -> u32 {
    let mut s = String::from("[[");
    for (i, r) in st.rows.iter().enumerate() {
        if i > 0 {
            s.push(',');
        }
        s.push('[');
        for (j, b) in r.iter().enumerate() {
            if j > 0 {
                s.push(',');
            }
            json_str(&mut s, b);
        }
        s.push(']');
    }
    s.push_str("],{");
    for (i, (k, &v)) in st.pads.iter().enumerate() {
        if i > 0 {
            s.push(',');
        }
        json_str(&mut s, k);
        s.push(':');
        json_num(&mut s, v);
    }
    s.push_str("},");
    match &st.blocks {
        None => s.push_str("null"),
        Some(blocks) => {
            s.push('{');
            for (i, (k, b)) in blocks.iter().enumerate() {
                if i > 0 {
                    s.push(',');
                }
                json_str(&mut s, k);
                s.push_str(":{\"gid\":");
                json_str(&mut s, &b.gid);
                s.push_str(",\"n\":");
                json_num(&mut s, b.n);
                s.push('}');
            }
            s.push('}');
        }
    }
    s.push_str(",[");
    for (i, &v) in st.streets().iter().enumerate() {
        if i > 0 {
            s.push(',');
        }
        json_num(&mut s, v);
    }
    s.push_str("]]");
    let mut h: u32 = 0x811c_9dc5;
    for u in s.encode_utf16() {
        h ^= u as u32;
        h = h.wrapping_mul(0x0100_0193);
    }
    h
}

// ---------- 逐步记录 ----------

/// 一轮的记录：起点 [摘要, 代价, 抽了几次]，每步 [i, 摘要, 收场, 代价, 接受, 抽了几次, route 几次]，收尾 [best 代价, 存档几个]
#[derive(Default, Debug)]
struct RoundTrace {
    s: u32,
    relay: bool,
    start: (u32, f64, u64),
    steps: Vec<(u64, u32, u8, f64, bool, u64, u64)>,
    end: Option<(f64, usize)>,
}

fn js_trace(v: &Value) -> Vec<RoundTrace> {
    v.as_arr()
        .expect("trace 是数组")
        .iter()
        .map(|r| {
            let a = r.get("start").and_then(Value::as_arr).expect("start");
            let steps = r
                .get("steps")
                .and_then(Value::as_arr)
                .expect("steps")
                .iter()
                .map(|x| {
                    let x = x.as_arr().expect("一步");
                    (
                        num(&x[0]) as u64,
                        num(&x[1]) as u32,
                        num(&x[2]) as u8,
                        num(&x[3]),
                        num(&x[4]) != 0.0,
                        num(&x[5]) as u64,
                        num(&x[6]) as u64,
                    )
                })
                .collect();
            let end = r
                .get("end")
                .and_then(Value::as_arr)
                .map(|e| (num(&e[0]), num(&e[1]) as usize));
            RoundTrace {
                s: num(r.get("s").expect("s")) as u32,
                // JS 的 relay 是 warmCand && (…)：没有热启动时是 null
                relay: r.get("relay").and_then(Value::as_bool) == Some(true),
                start: (num(&a[0]) as u32, num(&a[1]), num(&a[2]) as u64),
                steps,
                end,
            }
        })
        .collect()
}

/// 工作量的账里 route 的次数：Rust 问的下限和 JS 的不一样，再碰到同一个排法时要不要重排也不一样（见 trace_diff），照 JS 的算
fn same_calls(want: &Value, got: &mut Value) {
    match (want, got) {
        (Value::Arr(w), Value::Arr(g)) => w.iter().zip(g).for_each(|(w, g)| same_calls(w, g)),
        (w, Value::Obj(g) | Value::Rec(g)) => {
            let calls = |v: &Value| v.get("routeCalls").and_then(Value::as_num);
            if let (Some(ws), Some(gs)) = (w.get("workStats"), g.get_mut("workStats")) {
                if let (Some(a), Some(b), Value::Obj(m) | Value::Rec(m)) = (calls(ws), calls(gs), gs) {
                    if b != a {
                        m.insert("routeCalls".into(), Value::Num(a));
                    }
                }
            }
        }
        _ => {}
    }
}

/// 两份记录第一处分岔（没有分岔时 None）
fn trace_diff(want: &[RoundTrace], got: &[RoundTrace]) -> Option<String> {
    if want.len() != got.len() {
        return Some(format!("轮数：JS {}，Rust {}", want.len(), got.len()));
    }
    for (w, g) in want.iter().zip(got) {
        if w.s != g.s || w.relay != g.relay {
            return Some(format!(
                "轮：JS s{} relay {}，Rust s{} relay {}",
                w.s, w.relay, g.s, g.relay
            ));
        }
        if w.start.0 != g.start.0 || !same_num(w.start.1, g.start.1) || w.start.2 != g.start.2 {
            return Some(format!(
                "s{} 起点：JS {:?}，Rust {:?}",
                w.s, w.start, g.start
            ));
        }
        for (k, (a, b)) in w.steps.iter().zip(&g.steps).enumerate() {
            if a.0 != b.0
                || a.1 != b.1
                || a.2 != b.2
                // 被拒的步记的是拒绝那一刻的下限：Rust 问得比 JS 早，数会不一样，不参与决定
                || (a.2 != 1 && !same_num(a.3, b.3))
                || a.4 != b.4
                || a.5 != b.5
            {
                // a.6、b.6（route 了几次）不比：记下的下限不一样，再碰到同一个排法时，一边从备忘就判得了，另一边要重排
                return Some(format!(
                    "s{} 第 {k} 步分岔：JS [i {}, 摘要 {}, 收场 {}, 代价 {}, 接受 {}, 抽 {}, route {}]，Rust [i {}, 摘要 {}, 收场 {}, 代价 {}, 接受 {}, 抽 {}, route {}]",
                    w.s, a.0, a.1, a.2, a.3, a.4, a.5, a.6, b.0, b.1, b.2, b.3, b.4, b.5, b.6
                ));
            }
        }
        if w.steps.len() != g.steps.len() {
            return Some(format!(
                "s{} 步数：JS {}，Rust {}",
                w.s,
                w.steps.len(),
                g.steps.len()
            ));
        }
        match (w.end, g.end) {
            (Some(a), Some(b)) if same_num(a.0, b.0) && a.1 == b.1 => {}
            (a, b) => return Some(format!("s{} 收尾：JS {a:?}，Rust {b:?}", w.s)),
        }
    }
    None
}

// ---------- 帮手线程的活 ----------

#[derive(Default)]
struct Count {
    search: usize,
    cands: usize,
    /// 其中排版内核的 search 几份、几步
    typeset: usize,
    ts_steps: usize,
    rounds: usize,
    steps: usize,
}

fn worker_line(name: &str) -> (Count, Bad) {
    let dir = root().join(name);
    let graph = graph_of(&dir);
    let cx = graph.cx();
    let mut cache = SearchCache::new();
    let mut c = Count::default();
    let mut bad = Bad::default();
    for e in jsonl(&dir.join("worker.jsonl")) {
        let i = num(e.get("i").expect("i")) as usize;
        let kind = e
            .get("kind")
            .and_then(Value::as_str)
            .expect("kind")
            .to_string();
        let core = e.get("core").and_then(Value::as_str).expect("core");
        let task = e.get("task").expect("task");
        let label = || format!("{name} 帮手第 {i} 份活（{kind}）");
        let typeset = core == "typeset";
        let mut rounds: Vec<RoundTrace> = Vec::new();
        let mut rec = |t: &Trace| match *t {
            Trace::Start {
                s,
                relay,
                st,
                cost,
                draws,
            } => rounds.push(RoundTrace {
                s,
                relay,
                start: (digest(st), cost, draws),
                ..Default::default()
            }),
            Trace::Step {
                i,
                cand,
                code,
                cost,
                accepted,
                draws,
                routes,
            } => rounds.last_mut().expect("先有起点").steps.push((
                i,
                digest(cand),
                code,
                cost,
                accepted,
                draws,
                routes,
            )),
            Trace::End { best_cost, archive } => {
                rounds.last_mut().expect("先有起点").end = Some((best_cost, archive))
            }
        };
        let out = {
            let mut ctl = Ctl {
                now_ms: None,
                trace: Some(&mut rec),
                snap: None,
                by_name: true, // 逐步比 route() 调了几次、在哪儿收场：照 JS 按带块号的键查备忘
            };
            run_task(&mut cache, &graph, task, &mut ctl)
        };
        let mut out = match out {
            Ok(Value::Json(text)) => golden::parse(&text).expect("写出来的是标准 JSON"),
            Ok(v) => panic!("run_task 交回写好的 JSON，这里是{}", v.kind()),
            Err(err) => {
                bad.push(|| format!("{}：Rust 出错 {err}", label()));
                continue;
            }
        };
        if kind == "cands" {
            c.cands += 1;
        } else {
            c.search += 1;
            c.rounds += rounds.len();
            let steps = rounds.iter().map(|r| r.steps.len()).sum::<usize>();
            c.steps += steps;
            if typeset {
                c.typeset += 1;
                c.ts_steps += steps;
            }
            if let Some(d) = e
                .get("trace")
                .map(js_trace)
                .and_then(|w| trace_diff(&w, &rounds))
            {
                bad.push(|| format!("{}：逐步记录 {d}", label()));
            }
        }
        same_calls(e.get("out").expect("out"), &mut out);
        bad.diff(label, e.get("out").expect("out"), &out);
        let _ = &cx;
    }
    (c, bad)
}

#[test]
fn worker_tasks_same_as_js() {
    let names = lines();
    assert!(names.len() >= 10, "search/ 里线太少（重跑 node {SCRIPT}）");
    let results: Vec<(String, Count, Bad)> = std::thread::scope(|s| {
        let hs: Vec<_> = names
            .iter()
            .map(|n| {
                s.spawn(move || {
                    let (c, b) = worker_line(n);
                    (n.clone(), c, b)
                })
            })
            .collect();
        hs.into_iter()
            .map(|h| h.join().expect("线程没 panic"))
            .collect()
    });
    let mut bad = Bad::default();
    let mut tot = Count::default();
    for (name, c, b) in results {
        println!(
            "{name:<11} search {:>2}（{:>2} 轮、{:>5} 步；排版内核 {:>2} 份、{:>4} 步）、cands {:>2}，{} 处不一样",
            c.search, c.rounds, c.steps, c.typeset, c.ts_steps, c.cands, b.total
        );
        tot.search += c.search;
        tot.rounds += c.rounds;
        tot.steps += c.steps;
        tot.cands += c.cands;
        tot.typeset += c.typeset;
        tot.ts_steps += c.ts_steps;
        bad.merge(b);
    }
    println!(
        "帮手线程合计：search {} 份（{} 轮、{} 步；排版内核 {} 份、{} 步）、cands {} 份，{} 处不一样",
        tot.search, tot.rounds, tot.steps, tot.typeset, tot.ts_steps, tot.cands, bad.total
    );
    assert!(tot.steps > 10_000, "比的步数太少（{}）", tot.steps);
    assert!(
        tot.typeset >= 20 && tot.ts_steps >= 3000,
        "排版内核的 search 比得太少（{} 份、{} 步）：重跑 node {SCRIPT}",
        tot.typeset,
        tot.ts_steps
    );
    bad.check("帮手线程的活");
}

// ---------- 主线程的调用 ----------

/// parts 的引用 [活的下标] / [活的下标, 第几个] 换成帮手线程交回来的结果（JS 那份）
fn resolve_part<'a>(worker: &'a [Value], r: &'a Value) -> &'a Value {
    if let Some(v) = r.get("value") {
        return v;
    }
    let a = r.as_arr().expect("parts 的引用是数组");
    let out = worker[num(&a[0]) as usize]
        .get("out")
        .expect("被引用的活有结果");
    match a.get(1) {
        Some(k) => &out.as_arr().expect("search 的结果是数组")[num(k) as usize],
        None => out,
    }
}

fn main_line(name: &str) -> (Vec<(String, usize)>, Bad) {
    let dir = root().join(name);
    let graph = graph_of(&dir);
    let cx = graph.cx();
    let worker = jsonl(&dir.join("worker.jsonl"));
    let mut cache = SearchCache::new();
    let mut bad = Bad::default();
    let mut counts: Vec<(String, usize)> = Vec::new();
    for e in jsonl(&dir.join("main.jsonl")) {
        let i = num(e.get("i").expect("i")) as usize;
        let f = e.get("fn").and_then(Value::as_str).expect("fn").to_string();
        let label = || format!("{name} 主线程第 {i} 次（{f}）");
        let o = match SearchOptions::from_v(e.get("options").expect("options"), &cx) {
            Ok(o) => o,
            Err(err) => {
                bad.push(|| format!("{}：options 读不成 {err}", label()));
                continue;
            }
        };
        match counts.iter_mut().find(|x| x.0 == f) {
            Some(x) => x.1 += 1,
            None => counts.push((f.clone(), 1)),
        }
        let parts = || -> Vec<&Value> {
            e.get("parts")
                .and_then(Value::as_arr)
                .expect("parts")
                .iter()
                .map(|r| resolve_part(&worker, r))
                .collect()
        };
        match f.as_str() {
            "cachedRank" => {
                let got = cached_rank(&mut cache, &graph, &o).map_or(Value::Null, |r| r.to_v(&cx));
                bad.diff(label, e.get("out").expect("out"), &got);
            }
            "rankCands" => {
                let ps: Vec<CandsOut> = parts()
                    .into_iter()
                    .map(|v| CandsOut::from_v(v, &cx).expect("cands 的结果读得成"))
                    .collect();
                let got = rank_cands(&mut cache, &graph, &o, &ps).to_v(&cx);
                bad.diff(label, e.get("out").expect("out"), &got);
            }
            "adoptCands" => {
                let rank = Rank::from_v(e.get("rank").expect("rank"), &cx).expect("名次读得成");
                let r = adopt_cands(&mut cache, &graph, &o, &rank).map(|()| Value::Null);
                if let Err(err) = r {
                    bad.push(|| format!("{}：Rust 出错 {err}", label()));
                }
            }
            "precompute" => {
                let r = precompute(&mut cache, &graph, &o).map(|()| Value::Null);
                if let Err(err) = r {
                    bad.push(|| format!("{}：Rust 出错 {err}", label()));
                }
            }
            "mergeRounds" => {
                let ps: Vec<RoundOut> = parts()
                    .into_iter()
                    .map(|v| {
                        RoundOut::from_v(v, &cx)
                            .unwrap_or_else(|err| panic!("{}：各轮结果读不成 {err}", label()))
                    })
                    .collect();
                match merge_rounds(&mut cache, &graph, &o, ps).map(|c| c.to_v(&cx)) {
                    Ok(got) => {
                        bad.diff(label, e.get("out").expect("out"), &got);
                    }
                    Err(err) => bad.push(|| format!("{}：Rust 出错 {err}", label())),
                }
            }
            "optimize" => {
                match optimize(&mut cache, &graph, &o, &mut Ctl::default()).map(|c| c.to_v(&cx)) {
                    Ok(got) => {
                        bad.diff(label, e.get("out").expect("out"), &got);
                    }
                    Err(err) => bad.push(|| format!("{}：Rust 出错 {err}", label())),
                }
            }
            _ => bad.push(|| format!("{}：不认识的调用", label())),
        }
    }
    (counts, bad)
}

/// 一条线主线程那几样调用各几次、哪里不一样
type MainLine = (String, Vec<(String, usize)>, Bad);

#[test]
fn main_calls_same_as_js() {
    let names = lines();
    let results: Vec<MainLine> = std::thread::scope(|s| {
        let hs: Vec<_> = names
            .iter()
            .map(|n| {
                s.spawn(move || {
                    let (c, b) = main_line(n);
                    (n.clone(), c, b)
                })
            })
            .collect();
        hs.into_iter()
            .map(|h| h.join().expect("线程没 panic"))
            .collect()
    });
    let mut bad = Bad::default();
    let mut tot: Vec<(String, usize)> = Vec::new();
    for (name, counts, b) in results {
        println!(
            "{name:<11} {}，{} 处不一样",
            counts
                .iter()
                .map(|(f, n)| format!("{f} {n}"))
                .collect::<Vec<_>>()
                .join("、"),
            b.total
        );
        for (f, n) in counts {
            match tot.iter_mut().find(|x| x.0 == f) {
                Some(x) => x.1 += n,
                None => tot.push((f, n)),
            }
        }
        bad.merge(b);
    }
    println!(
        "主线程合计：{}，{} 处不一样",
        tot.iter()
            .map(|(f, n)| format!("{f} {n}"))
            .collect::<Vec<_>>()
            .join("、"),
        bad.total
    );
    bad.check("主线程的调用");
}

// ---------- 单个函数 ----------

#[test]
fn units_same_as_js() {
    let mut bad = Bad::default();
    let (mut n_init, mut n_nb) = (0, 0);
    for name in lines() {
        let p = root().join(&name).join("units.json");
        if !p.exists() {
            continue;
        }
        let graph = graph_of(&root().join(&name));
        let cx = graph.cx();
        let u = golden::load(&p);
        let ro =
            plan::place::io::route_options_of(u.get("ro").expect("ro"), &cx).expect("ro 读得成");
        let caps = block_caps(&graph, &ro, true);
        // masterCaps
        let mc = u.get("masterCaps").expect("masterCaps");
        let want: Vec<(String, f64)> = mc
            .get("caps")
            .and_then(Value::as_arr)
            .expect("caps")
            .iter()
            .map(|x| {
                let x = x.as_arr().expect("[gid, cap]");
                (x[0].as_str().expect("gid").to_string(), num(&x[1]))
            })
            .collect();
        let got: Vec<(String, f64)> = caps.caps.iter().map(|(k, &v)| (k.clone(), v)).collect();
        if want.len() != got.len()
            || want
                .iter()
                .zip(&got)
                .any(|(a, b)| a.0 != b.0 || !same_num(a.1, b.1))
            || !same_num(num(mc.get("beltCap").expect("beltCap")), caps.belt_cap)
        {
            bad.push(|| format!("{name} masterCaps：JS {want:?}，Rust {got:?}"));
        }
        // initialStates
        for c in u.get("initial").and_then(Value::as_arr).expect("initial") {
            let usable = c.get("usable").and_then(Value::as_num);
            let with_caps = c.get("caps").and_then(Value::as_bool).expect("caps");
            let lanky = c.get("lanky").and_then(Value::as_bool).expect("lanky");
            let states = initial_states(&graph, usable, with_caps.then_some(&caps), lanky);
            let got = Value::Arr(states.iter().map(|s| s.to_v(&cx)).collect());
            bad.diff(
                || {
                    format!(
                        "{name} initialStates(usable {usable:?}, caps {with_caps}, lanky {lanky})"
                    )
                },
                c.get("out").expect("out"),
                &got,
            );
            n_init += 1;
        }
        // neighbor
        for (k, c) in u
            .get("neighbor")
            .and_then(Value::as_arr)
            .expect("neighbor")
            .iter()
            .enumerate()
        {
            let st = SearchState::from_v(c.get("st").expect("st"), &cx).expect("排法读得成");
            let seed = num(c.get("seed").expect("seed"));
            let usable = c.get("usable").and_then(Value::as_num);
            let streets = c.get("streets").and_then(Value::as_bool).expect("streets");
            let hot: Option<Vec<String>> = match c.get("hot") {
                Some(Value::Null) | None => None,
                Some(v) => Some(FromV::from_v(v, &cx).expect("hot")),
            };
            let with_caps = c.get("caps").and_then(Value::as_bool).expect("caps");
            let cap_moves = c
                .get("capMoves")
                .and_then(Value::as_bool)
                .expect("capMoves");
            let mix = move_mix(c.get("mix").and_then(Value::as_str));
            let mut rng = Rng::new(seed);
            let mut calls = 0u64;
            let mut rand = || {
                calls += 1;
                rng.next()
            };
            let (out, mv) = neighbor(
                &graph,
                &st,
                &Spot::new(hot.unwrap_or_default()),
                SearchState::default(),
                &mut rand,
                usable,
                streets,
                with_caps.then_some(&caps),
                cap_moves,
                mix.as_ref(),
            );
            let label = || format!("{name} neighbor 第 {k} 次（种子 {seed}）");
            bad.diff(label, c.get("out").expect("out"), &out.to_v(&cx));
            let want_calls = num(c.get("calls").expect("calls")) as u64;
            if calls != want_calls {
                bad.push(|| format!("{}：抽了 {calls} 次随机数，JS {want_calls} 次", label()));
            }
            let want_mv = c.get("move").and_then(Value::as_str).unwrap_or("");
            if mv.as_str() != want_mv {
                bad.push(|| format!("{}：动作 {}，JS {want_mv}", label(), mv.as_str()));
            }
            n_nb += 1;
        }
    }
    println!(
        "单个函数：initialStates {n_init} 次、neighbor {n_nb} 次，{} 处不一样",
        bad.total
    );
    assert!(
        n_nb >= 500,
        "neighbor 只比了 {n_nb} 次（重跑 node {SCRIPT}）"
    );
    bad.check("单个函数");
}

// ---------- 钟 ----------

#[test]
fn clock_cuts_rounds() {
    // synStats 的第一份 search 活（开着工作量的账、每轮 250 步），加 timeLimit 100 和一个每问一次走 10 毫秒的钟：
    // 截止 = 0 + 100；这一轮的截止 = min(100, 10 + (100 - 20) ÷ 1) = 90；第 0、32、…、192 步看钟是 30、40、…、90，
    // 第 224 步是 100 > 90，停
    let dir = root().join("synStats");
    let graph = graph_of(&dir);
    let cx = graph.cx();
    let e = jsonl(&dir.join("worker.jsonl"))
        .into_iter()
        .find(|e| e.get("kind").and_then(Value::as_str) == Some("search"))
        .expect("synStats 有 search 活");
    let task = e.get("task").expect("task");
    let mut o = SearchOptions::from_v(task.get("options").expect("options"), &cx).expect("options");
    assert_eq!(o.iterations, 250.0);
    o.time_limit = Some(100.0);
    let t = Cell::new(0.0);
    let now = || {
        let x = t.get();
        t.set(x + 10.0);
        x
    };
    let mut cache = SearchCache::new();
    let mut ctl = Ctl {
        now_ms: Some(&now),
        ..Ctl::default()
    };
    let out = search_rounds(&mut cache, &graph, &o, &[0], &mut ctl).expect("跑得完");
    let w = out[0].work_stats.as_ref().expect("开着工作量的账");
    assert_eq!((w.cut, w.steps), (1.0, 224.0), "到点停在第 224 步");
    // 没有钟时 timeLimit 不起作用：走满 250 步，和标准答案一样
    let full = search_rounds(&mut cache, &graph, &o, &[0], &mut Ctl::default()).expect("跑得完");
    let w = full[0].work_stats.as_ref().expect("开着工作量的账");
    assert_eq!((w.cut, w.steps), (0.0, 250.0));
    let want = &e.get("out").and_then(Value::as_arr).expect("out")[0];
    let r = golden::diff(want, &full[0].to_v(&cx), &Opts::default().max(3));
    assert!(r.same(), "没有钟时和标准答案不一样：{}", r.text());
}

#[test]
fn clock_cuts_polish() {
    // tsTight 第二段（接力）第 0 轮（开着工作量的账）：退火 60 步看两次钟（第 0、32 步），定点精修每 16 个候选看一次。
    // 加 timeLimit 100 和一个钟：前 5 次问（截止 1 次、这一轮的截止 2 次、退火 2 次）是 0，之后是 1e9。
    // 截止 = 0 + 100，这一轮的截止 = min(100, 0 + 100 ÷ 1) = 100，退火走满；精修每一遍试到第 16 个就停（只评估了 15 个），
    // 工作量的账记 cut；有更好的就再来一遍（最多 3 遍），所以评估的个数是 15 的倍数
    let dir = root().join("tsTight");
    let graph = graph_of(&dir);
    let cx = graph.cx();
    let e = jsonl(&dir.join("worker.jsonl"))
        .into_iter()
        .find(|e| {
            let task = e.get("task").expect("task");
            e.get("kind").and_then(Value::as_str) == Some("search")
                && task
                    .at(".options.warm")
                    .is_some_and(|w| !matches!(w, Value::Null))
                && task.at(".rounds[0]").and_then(Value::as_num) == Some(0.0)
        })
        .expect("tsTight 有接力的第 0 轮");
    let task = e.get("task").expect("task");
    let mut o = SearchOptions::from_v(task.get("options").expect("options"), &cx).expect("options");
    assert_eq!(o.iterations, 60.0);
    o.time_limit = Some(100.0);
    let calls = Cell::new(0u32);
    let now = || {
        let k = calls.get();
        calls.set(k + 1);
        if k < 5 {
            0.0
        } else {
            1e9
        }
    };
    let mut cache = SearchCache::new();
    let mut ctl = Ctl {
        now_ms: Some(&now),
        ..Ctl::default()
    };
    let out = search_rounds(&mut cache, &graph, &o, &[0], &mut ctl).expect("跑得完");
    let w = out[0].work_stats.as_ref().expect("开着工作量的账");
    assert_eq!((w.steps, w.cut), (60.0, 1.0), "退火走满、精修到点停");
    assert!(
        w.polish >= 15.0 && w.polish <= 45.0 && w.polish % 15.0 == 0.0,
        "精修每遍评估 15 个就停，实际 {}",
        w.polish
    );
    // 没有钟时和标准答案一样（JS 那份精修评估了几百个）
    let full = search_rounds(&mut cache, &graph, &o, &[0], &mut Ctl::default()).expect("跑得完");
    let want = &e.get("out").and_then(Value::as_arr).expect("out")[0];
    let r = golden::diff(want, &full[0].to_v(&cx), &Opts::default().max(3));
    assert!(r.same(), "没有钟时和标准答案不一样：{}", r.text());
    assert!(full[0].work_stats.as_ref().expect("账").polish > 300.0);
}

/// 高纬度的覆盖（game-rules 第 62、64 条）：搜索的标准答案里要有按纬度区排的线（输入有 zone），其中要有研究站夹带挪到中心外 4 格的
/// （极地，graph 的 gapOff 4）、照网页高纬度排的（zone 'high'），这几条线的帮手活要有 search（上面 worker_tasks_same_as_js 逐步比过）。
/// 现在：um30zA（极地，研究站、对撞机、制造台挤在通道两边，先排版内核再主干内核）、sm30hA（网页的高纬度，奇异物质）、um60hS（网页的高纬度，边缘放站）
#[test]
fn high_latitude_lines_present() {
    let m = golden::load(&root().join("manifest.json"));
    let lines = m.get("lines").and_then(Value::as_obj).expect("lines");
    let (mut polar4, mut high, mut searches) = (Vec::new(), Vec::new(), 0);
    for (name, l) in lines {
        let zone = l
            .get("input")
            .and_then(|i| i.get("zone"))
            .and_then(Value::as_str);
        let Some(zone) = zone else { continue };
        let dir = root().join(name);
        let gap4 = graph_of(&dir).groups.iter().any(|g| g.gap_off == Some(4.0));
        if gap4 {
            polar4.push(name.clone());
        }
        if zone == "high" {
            high.push(name.clone());
        }
        searches += jsonl(&dir.join("worker.jsonl"))
            .iter()
            .filter(|e| e.get("kind").and_then(Value::as_str) == Some("search"))
            .count();
    }
    println!(
        "按纬度区排的搜索线：夹带离中心 4 格的 {polar4:?}、网页高纬度的 {high:?}，帮手的 search 活 {searches} 份"
    );
    assert!(
        !polar4.is_empty(),
        "没有夹带离中心 4 格（gapOff 4）的搜索线：重跑 node {SCRIPT}"
    );
    assert!(high.len() >= 2, "照网页高纬度排的搜索线太少：{high:?}");
    assert!(
        searches >= 10,
        "按纬度区排的线的 search 活太少（{searches}）"
    );
}
