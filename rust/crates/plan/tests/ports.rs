//! ports.rs（src/plan/layout/ports.js 的 placePorts）对拍 JS。标准答案是 tools/rust/capture-steps.mjs 抓的
//! out/rust-golden/calls/steps/（没有就报该跑哪个脚本）：
//! 1. 每一次 placePorts 的调用：从 JS 调用之前的 c 建 RouteCtx、跑 Rust 的 place_ports，写回去和 JS 调用之后的 c 逐位比；
//! 2. 接着跑：从 placeTracks 之前的 c 起，Rust 的 place_tracks、place_ports 连着跑，和 JS placePorts 之后的 c 比（Rust 自己分的轨喂给出入口）。
//!
//! 另一份是 tools/rust/capture-ports.mjs 补的 out/rust-golden/calls/ports/：样本没走到的几支（块外的站、物流站格子、行星内物流站、
//! 靠左侧又有夹带、westItems、夹带换边或找不到口），同样两种比法；合成的那几种（夹带换边、找不到口）在两步之间往 c.segments 里加了段，
//! 连着跑对不上它，改成 placeTracks 单独比。没有允许的差别。
use golden::{Opts, Value};
use model::conv::{Cx, FromV};
use model::Graph;
use plan::ctx::{CtxInputs, RouteCtx, Stage};
use plan::ports::place_ports;
use plan::tracks::place_tracks;
use std::collections::HashMap;
use std::path::{Path, PathBuf};

const SCRIPT: &str = "tools/rust/capture-steps.mjs";
const EXTRA: &str = "tools/rust/capture-ports.mjs";
const TRACKS: &str = "plan_layout_tracks.js_placeTracks";
const PORTS: &str = "plan_layout_ports.js_placePorts";
const JS_ID: &str = "src/plan/layout/ports.js:placePorts";

fn steps_dir() -> PathBuf {
    golden::require("calls/steps", SCRIPT)
}

/// cases.json 里的线和 placePorts 每条线记了几行
fn cases() -> Vec<(String, usize)> {
    let m = golden::load(&steps_dir().join("cases.json"));
    let list = m
        .get("cases")
        .and_then(Value::as_obj)
        .expect("cases.json 没有 cases");
    list.iter()
        .map(|(name, c)| {
            let rows = c
                .get("rows")
                .and_then(|r| r.get(JS_ID))
                .and_then(Value::as_num)
                .unwrap_or_else(|| panic!("cases.json：{name} 没有 {JS_ID} 的行数"));
            (name.clone(), rows as usize)
        })
        .collect()
}

fn graph_of(case: &str) -> Graph {
    let p = golden::route::dir().join(case).join("graph.json");
    Graph::from_v(&golden::load(&p), &Cx::default())
        .unwrap_or_else(|e| panic!("{}：{e}", p.display()))
}

/// 一个 jsonl 文件的每一行（没有这个文件就是这条线没走到这个函数）
fn lines(path: &Path) -> Vec<Value> {
    let Ok(text) = std::fs::read_to_string(path) else {
        return Vec::new();
    };
    text.lines()
        .filter(|l| !l.is_empty())
        .map(|l| golden::parse(l).unwrap_or_else(|e| panic!("{}：{e}", path.display())))
        .collect()
}

/// capture-lib 一行里第 0 个参数调用之前、之后的样子（没变时没有 after）
fn c_in_after(rec: &Value) -> (&Value, &Value) {
    let arg0 = |k: &str| rec.get(k).and_then(Value::as_arr).map(|a| &a[0]);
    let c_in = arg0("in").expect("记录没有 in");
    (c_in, arg0("after").unwrap_or(c_in))
}

fn meta_text(rec: &Value) -> String {
    rec.get("meta").map(golden::to_text).unwrap_or_default()
}

/// 比的结果：比了几次、不一样的处数、前几处差
#[derive(Default)]
struct Tally {
    n: usize,
    total: usize,
    bad: Vec<String>,
}

impl Tally {
    fn check(&mut self, label: &str, want: &Value, got: &Value) {
        self.n += 1;
        let r = golden::diff(want, got, &Opts::default());
        if !r.same() {
            self.total += r.total;
            if self.bad.len() < 5 {
                self.bad.push(format!("{label}：{}", r.text()));
            }
        }
    }
}

/// 一条线（dir 下的 <name>.jsonl，graph 是 route 标准答案里 base 那条线的）：(1) 每次 placePorts 单独比；
/// (2) 从 placeTracks 之前连着跑 Rust 的两步比（chained 为 false 时只跑 place_tracks、和 JS placeTracks 之后的 c 比）
fn ports_case(dir: &Path, case: &str, base: &str, want: usize, chained: bool) -> (Tally, Tally) {
    let graph = graph_of(base);
    let recs = lines(&dir.join(PORTS).join(format!("{case}.jsonl")));
    assert_eq!(
        recs.len(),
        want,
        "{case}：placePorts 记了 {} 行，cases.json 写的是 {want}",
        recs.len()
    );
    let (mut one, mut chain) = (Tally::default(), Tally::default());
    let mut after_of: HashMap<String, &Value> = HashMap::new();
    for rec in &recs {
        let label = format!("{case} {}", meta_text(rec));
        assert_eq!(
            rec.get("out"),
            Some(&Value::Undef),
            "{label}：placePorts 没有返回值"
        );
        let (c_in, c_after) = c_in_after(rec);
        let inputs = CtxInputs::from_v(c_in).unwrap_or_else(|e| panic!("{label}：{e}"));
        let mut ctx =
            RouteCtx::from_v(&graph, &inputs, c_in).unwrap_or_else(|e| panic!("{label}：{e}"));
        assert_eq!(ctx.stage, Stage::Tracked, "{label}");
        place_ports(&mut ctx).unwrap_or_else(|e| panic!("{label}：{e}"));
        assert_eq!(ctx.stage, Stage::Ported, "{label}");
        one.check(&label, c_after, &ctx.to_v());
        // 同一个 meta 下每个函数至多一行（capture-steps.mjs）
        assert!(
            after_of.insert(meta_text(rec), c_after).is_none(),
            "{label}：同一个 meta 有两行"
        );
    }
    // 连着跑：placeTracks 之前的 c → Rust 的 place_tracks → place_ports
    let tracks = lines(&dir.join(TRACKS).join(format!("{case}.jsonl")));
    assert_eq!(
        tracks.len(),
        recs.len(),
        "{case}：placeTracks、placePorts 的行数对不上"
    );
    for rec in &tracks {
        let label = format!("{case} {} 连着跑", meta_text(rec));
        let ports_after = after_of
            .get(&meta_text(rec))
            .unwrap_or_else(|| panic!("{label}：placePorts 没有同一个 meta 的记录"));
        let (c_in, tracks_after) = c_in_after(rec);
        let inputs = CtxInputs::from_v(c_in).unwrap_or_else(|e| panic!("{label}：{e}"));
        let mut ctx =
            RouteCtx::from_v(&graph, &inputs, c_in).unwrap_or_else(|e| panic!("{label}：{e}"));
        assert_eq!(ctx.stage, Stage::Routed, "{label}");
        place_tracks(&mut ctx).unwrap_or_else(|e| panic!("{label}：{e}"));
        if chained {
            place_ports(&mut ctx).unwrap_or_else(|e| panic!("{label}：{e}"));
            chain.check(&label, ports_after, &ctx.to_v());
        } else {
            chain.check(&label, tracks_after, &ctx.to_v());
        }
    }
    (one, chain)
}

/// 每条线一个线程（调试版读快照占大头）
#[test]
fn place_ports_same_as_js() {
    let results: Vec<_> = std::thread::scope(|s| {
        let handles: Vec<_> = cases()
            .into_iter()
            .map(|(case, want)| {
                s.spawn(move || (ports_case(&steps_dir(), &case, &case, want, true), case))
            })
            .collect();
        handles
            .into_iter()
            .map(|h| h.join().expect("线程没 panic"))
            .collect()
    });
    let (mut one, mut chain) = (Tally::default(), Tally::default());
    for ((o, c), case) in results {
        println!("{case:<9} placePorts {} 次，连着跑 {} 次", o.n, c.n);
        for (sum, t) in [(&mut one, o), (&mut chain, c)] {
            sum.n += t.n;
            sum.total += t.total;
            sum.bad.extend(t.bad);
        }
    }
    println!(
        "合计 placePorts {} 次 {} 处不一样；连着跑 tracks + ports {} 次 {} 处不一样",
        one.n, one.total, chain.n, chain.total
    );
    assert!(one.n > 0 && chain.n > 0, "没比到东西");
    assert!(
        one.bad.is_empty() && chain.bad.is_empty(),
        "单独比 {} 处、连着跑 {} 处不一样：\n{}",
        one.total,
        chain.total,
        one.bad
            .iter()
            .chain(&chain.bad)
            .cloned()
            .collect::<Vec<_>>()
            .join("\n")
    );
}

/// capture-ports.mjs 补的几支：每种一个线程，同样两种比法
#[test]
fn extra_branches_same_as_js() {
    let dir = golden::require("calls/ports", EXTRA);
    let m = golden::load(&dir.join("cases.json"));
    let list = m
        .get("variants")
        .and_then(Value::as_obj)
        .expect("cases.json 没有 variants");
    // (名字, 底线, 排法数, 合成的)
    let variants: Vec<(String, String, usize, bool)> = list
        .iter()
        .map(|(name, v)| {
            let base = v.get("base").and_then(Value::as_str).expect("base");
            let n = v.get("states").and_then(Value::as_num).expect("states");
            let synthetic = !matches!(v.get("block"), None | Some(Value::Null));
            (name.clone(), base.to_string(), n as usize, synthetic)
        })
        .collect();
    let results: Vec<_> = std::thread::scope(|s| {
        let handles: Vec<_> = variants
            .into_iter()
            .map(|(name, base, n, synthetic)| {
                let dir = &dir;
                s.spawn(move || {
                    let r = ports_case(dir, &name, &base, n, !synthetic);
                    (r, name, base, synthetic)
                })
            })
            .collect();
        handles
            .into_iter()
            .map(|h| h.join().expect("线程没 panic"))
            .collect()
    });
    let (mut one, mut chain) = (Tally::default(), Tally::default());
    for ((o, c), name, base, synthetic) in results {
        let how = if synthetic {
            "placeTracks 单独比"
        } else {
            "连着跑"
        };
        println!(
            "{name:<10}（{base}）placePorts {} 次，{how} {} 次",
            o.n, c.n
        );
        for (sum, t) in [(&mut one, o), (&mut chain, c)] {
            sum.n += t.n;
            sum.total += t.total;
            sum.bad.extend(t.bad);
        }
    }
    println!(
        "补的几支：placePorts {} 次 {} 处不一样；连着跑 tracks + ports（合成的只跑 tracks）{} 次 {} 处不一样",
        one.n, one.total, chain.n, chain.total
    );
    assert!(one.n > 0 && chain.n > 0, "没比到东西：重跑 node {EXTRA}");
    assert!(
        one.bad.is_empty() && chain.bad.is_empty(),
        "单独比 {} 处、连着跑 {} 处不一样：\n{}",
        one.total,
        chain.total,
        one.bad
            .iter()
            .chain(&chain.bad)
            .cloned()
            .collect::<Vec<_>>()
            .join("\n")
    );
}
