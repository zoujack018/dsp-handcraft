//! positions.rs（src/plan/layout/positions.js 的 placeBlocks）和 ctx.rs 对拍 JS。标准答案是 tools/rust/capture-steps.mjs 抓的
//! out/rust-golden/calls/steps/（没有就报该跑哪个脚本）：每条线前几个排法 earlySorters 关和开各一遍，另加带辅路的、blocks 为 null 的各一遍：
//! 1. place_blocks：从 JS 调用之前的 c 建 RouteCtx、跑 Rust 的 place_blocks，写回去和 JS 调用之后的 c 逐位比（每个数据字段，闭包按名字）；
//! 2. 闭包：接着照 closures/<线>.jsonl 的先后把 JS 之后几步对 addLoad、bestColumn、atPort、entryCol、exitCol、extraTop、extraBottom、
//!    itemBids 的每一次调用喂给 Rust 的方法，返回值逐位比（addLoad 改了状态，bestColumn 要跟着对）；
//! 3. 上下文往返：每一步前后的快照读成 RouteCtx 再写回去，和读进来的一样（下一批对拍 belts、tracks、ports、elevation、score 靠它读快照）。
use golden::{Opts, Value};
use model::conv::{Cx, FromV, ToV};
use model::dump::CaseData;
use model::ids::ItemKey;
use model::layout::Pos;
use model::state::Block;
use model::{Graph, SearchState};
use plan::ctx::{CtxInputs, RouteCtx, RouteError, SorterPlan, Stage};
use plan::positions::{place_blocks, Column, Columns};
use plan::route::resolve_options;
use std::path::{Path, PathBuf};

const SCRIPT: &str = "tools/rust/capture-steps.mjs";

/// 抓到的每个函数（capture-lib 的子目录名）
const STEPS: [&str; 13] = [
    "plan_layout_positions.js_placeBlocks",
    "plan_layout_belts.js_routeItems",
    "plan_layout_tracks.js_placeTracks",
    "plan_layout_ports.js_placePorts",
    "plan_layout_score.js_preLegFloor",
    "plan_layout_score.js_preLegWantFloor",
    "plan_layout_score.js_sorterPlanOf",
    "plan_layout_score.js_preLegSorterFloor",
    "plan_layout_elevation.js_liftLegs",
    "plan_layout_elevation.js_rampLegs",
    "plan_layout_elevation.js_estimateLegs",
    "plan_layout_score.js_preLegElevFloor",
    "plan_layout_score.js_scoreLayout",
];

fn steps_dir() -> PathBuf {
    golden::require("calls/steps", SCRIPT)
}

/// cases.json 里的线（名字、几遍 layout()）
fn cases() -> Vec<(String, usize)> {
    let m = golden::load(&steps_dir().join("cases.json"));
    let list = m
        .get("cases")
        .and_then(Value::as_obj)
        .expect("cases.json 没有 cases");
    list.iter()
        .map(|(name, c)| {
            let passes = c
                .get("passes")
                .and_then(Value::as_obj)
                .expect("cases.json：passes");
            let n = passes
                .values()
                .map(|v| v.as_num().expect("passes 的数") as usize)
                .sum();
            (name.clone(), n)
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

/// 比，不一样时记下前几处（带上是哪条线、哪一遍）
fn check(
    bad: &mut Vec<String>,
    total: &mut usize,
    label: &str,
    expected: &Value,
    actual: &Value,
    opts: &Opts,
) {
    let r = golden::diff(expected, actual, opts);
    if !r.same() {
        *total += r.total;
        if bad.len() < 10 {
            bad.push(format!("{label}：{}", r.text()));
        }
    }
}

fn meta_text(rec: &Value) -> String {
    rec.get("meta").map(golden::to_text).unwrap_or_default()
}

/// 一条线：placeBlocks 前后对拍，再回放闭包。返回（比了几遍 layout()、几次闭包调用）
fn place_case(
    case: &str,
    passes: usize,
    bad: &mut Vec<String>,
    total: &mut usize,
) -> (usize, usize) {
    let dir = steps_dir();
    let graph = graph_of(case);
    let recs = lines(&dir.join(STEPS[0]).join(format!("{case}.jsonl")));
    let closures = lines(&dir.join("closures").join(format!("{case}.jsonl")));
    assert_eq!(
        recs.len(),
        passes,
        "{case}：placeBlocks 记了 {} 遍，cases.json 写的是 {passes}",
        recs.len()
    );
    assert_eq!(
        closures.len(),
        recs.len(),
        "{case}：闭包记录 {} 行，placeBlocks {} 行",
        closures.len(),
        recs.len()
    );
    let opts = Opts::default();
    let mut calls_n = 0;
    for (rec, cl) in recs.iter().zip(&closures) {
        let label = format!("{case} {}", meta_text(rec));
        assert_eq!(
            meta_text(rec),
            meta_text(cl),
            "{case}：闭包记录和 placeBlocks 的先后对不上"
        );
        let (c_in, c_after) = c_in_after(rec);
        assert_eq!(
            rec.get("out"),
            Some(&Value::Undef),
            "{label}：placeBlocks 没有返回值"
        );
        let inputs = CtxInputs::from_v(c_in).unwrap_or_else(|e| panic!("{label}：{e}"));
        let mut ctx =
            RouteCtx::from_v(&graph, &inputs, c_in).unwrap_or_else(|e| panic!("{label}：{e}"));
        assert_eq!(ctx.stage, Stage::New, "{label}");
        check(
            bad,
            total,
            &format!("{label} 调用之前（读进来再写回去）"),
            c_in,
            &ctx.to_v(),
            &opts,
        );
        place_blocks(&mut ctx).unwrap_or_else(|e| panic!("{label}：{e}"));
        check(
            bad,
            total,
            &format!("{label} placeBlocks 之后"),
            c_after,
            &ctx.to_v(),
            &opts,
        );
        // 闭包按 JS 调用的先后喂
        let calls = cl
            .get("calls")
            .and_then(Value::as_arr)
            .expect("闭包记录没有 calls");
        for (i, call) in calls.iter().enumerate() {
            let [name, args, ret] = call.as_arr().expect("一次调用是 [名字, 参数, 返回值]")
            else {
                panic!("{label}：第 {i} 次调用的格式不对");
            };
            let name = name.as_str().expect("名字");
            let a = args.as_arr().expect("参数");
            let n = |j: usize| {
                a.get(j)
                    .and_then(Value::as_num)
                    .unwrap_or_else(|| panic!("{label}：{name} 第 {j} 个参数不是数"))
            };
            let got = match name {
                "addLoad" => {
                    ctx.cols.add_load(n(0), n(1), n(2));
                    Value::Undef
                }
                "bestColumn" => {
                    // g0min 没给（或 undefined）时默认 1
                    let g0min = match a.get(6) {
                        None | Some(Value::Undef) => 1.0,
                        Some(_) => n(6),
                    };
                    match ctx
                        .cols
                        .best_column(n(0), n(1), n(2), n(3), n(4), n(5), g0min)
                    {
                        Some(Column { x, cost }) => Value::Rec(
                            [
                                ("x".to_string(), Value::Num(x)),
                                ("cost".to_string(), Value::Num(cost)),
                            ]
                            .into_iter()
                            .collect(),
                        ),
                        None => Value::Null,
                    }
                }
                "atPort" => Value::Bool(ctx.at_port(n(0), n(1))),
                "entryCol" => Value::Num(ctx.entry_col(n(0))),
                "exitCol" => Value::Num(ctx.exit_col(n(0))),
                "extraTop" | "extraBottom" => {
                    let p = Pos::from_v(&a[0], &graph.cx())
                        .unwrap_or_else(|e| panic!("{label}：{name} 的参数：{e}"));
                    Value::Num(if name == "extraTop" {
                        ctx.extra_top(&p)
                    } else {
                        ctx.extra_bottom(&p)
                    })
                }
                "itemBids" => {
                    let item = ItemKey(n(0) as u32);
                    Value::Arr(ctx.item_bids(item).into_iter().map(Value::Str).collect())
                }
                // c.opt.rejectFloor：不是 placeBlocks 的闭包，给后面几步对拍用
                "rejectFloor" => continue,
                other => panic!("{label}：不认识的闭包 {other}"),
            };
            calls_n += 1;
            check(
                bad,
                total,
                &format!("{label} 第 {i} 次调用 {name}{}", golden::to_text(args)),
                ret,
                &got,
                &opts,
            );
        }
    }
    (recs.len(), calls_n)
}

#[test]
fn place_blocks_and_closures_same_as_js() {
    let mut bad = Vec::new();
    let mut total = 0;
    let mut sum = (0, 0);
    for (case, passes) in cases() {
        let (p, n) = place_case(&case, passes, &mut bad, &mut total);
        println!("{case:<9} placeBlocks {p} 遍，闭包 {n} 次调用");
        sum.0 += p;
        sum.1 += n;
    }
    println!(
        "合计 placeBlocks {} 遍、闭包 {} 次调用，{total} 处不一样",
        sum.0, sum.1
    );
    assert!(sum.0 > 0 && sum.1 > 0, "没比到东西");
    assert!(bad.is_empty(), "{total} 处不一样：\n{}", bad.join("\n"));
}

/// 一条线的快照往返：返回（读写了几份 c、按 stage 各几份）
fn roundtrip_case(case: &str, bad: &mut Vec<String>, total: &mut usize) -> (usize, [usize; 6]) {
    let dir = steps_dir();
    let graph = graph_of(case);
    let mut n = 0;
    let mut by_stage = [0usize; 6];
    for step in STEPS {
        let opts = if step.ends_with("preLegElevFloor") {
            Opts::default().ignore("$.legs[*].level")
        } else {
            Opts::default()
        };
        for rec in lines(&dir.join(step).join(format!("{case}.jsonl"))) {
            let label = format!("{case} {step} {}", meta_text(&rec));
            let (c_in, c_after) = c_in_after(&rec);
            let mut both = vec![("调用之前", c_in)];
            if !std::ptr::eq(c_in, c_after) {
                both.push(("调用之后", c_after));
            }
            for (when, c) in both {
                let inputs = CtxInputs::from_v(c).unwrap_or_else(|e| panic!("{label} {when}：{e}"));
                let ctx = RouteCtx::from_v(&graph, &inputs, c)
                    .unwrap_or_else(|e| panic!("{label} {when}：{e}"));
                by_stage[ctx.stage as usize] += 1;
                check(
                    bad,
                    total,
                    &format!("{label} {when}"),
                    c,
                    &ctx.to_v(),
                    &opts,
                );
                n += 1;
            }
            if step.ends_with("sorterPlanOf") {
                let out = rec.get("out").expect("sorterPlanOf 有返回值");
                let plan =
                    SorterPlan::from_v(out, &graph.cx()).unwrap_or_else(|e| panic!("{label}：{e}"));
                check(
                    bad,
                    total,
                    &format!("{label} 返回值"),
                    out,
                    &plan.to_v(&graph.cx()),
                    &Opts::default(),
                );
            }
        }
    }
    (n, by_stage)
}

/// 每一步前后的快照读成 RouteCtx 再写回去要一样；分拣器的安排（sorterPlanOf 的返回值）读成 SorterPlan 再写回去也一样。
/// 只有 liftLegs 中途（preLegElevFloor 看到的）有的高架段还没有 level，RouteCtx 记不了哪段有，那一项不比。
/// 调试版一条线一个线程（一共约 150 MB 的快照）
#[test]
fn ctx_snapshots_roundtrip() {
    let results: Vec<_> = std::thread::scope(|s| {
        let handles: Vec<_> = cases()
            .into_iter()
            .map(|(case, _)| {
                s.spawn(move || {
                    let (mut bad, mut total) = (Vec::new(), 0);
                    let (n, by_stage) = roundtrip_case(&case, &mut bad, &mut total);
                    (case, n, by_stage, bad, total)
                })
            })
            .collect();
        handles
            .into_iter()
            .map(|h| h.join().expect("线程没 panic"))
            .collect()
    });
    let (mut n, mut total, mut bad) = (0, 0, Vec::new());
    for (case, k, by_stage, b, t) in results {
        println!("{case:<9} 按 stage（New..Elevated）：{by_stage:?}");
        n += k;
        total += t;
        bad.extend(b);
    }
    println!("读写了 {n} 份 c，{total} 处不一样");
    assert!(n > 0, "没比到东西");
    assert!(bad.is_empty(), "{total} 处不一样：\n{}", bad.join("\n"));
}

/// 抓到的全部 placeBlocks 记录按线轮流（每条线一次、再下一条线……）共用一份 Columns 跑，逐次和 JS 比：
/// placeBlocks 留在 Columns 里的上一次的 places、pos、blocksOf（覆盖着写）跨调用、跨线反复用不改结果
#[test]
fn place_blocks_shared_columns_same_as_js() {
    let dir = steps_dir();
    let all: Vec<_> = cases()
        .into_iter()
        .map(|(case, _)| {
            let recs = lines(&dir.join(STEPS[0]).join(format!("{case}.jsonl")));
            (graph_of(&case), case, recs)
        })
        .collect();
    let mut shared = Columns::default();
    let (mut bad, mut total, mut n) = (Vec::new(), 0, 0);
    let longest = all.iter().map(|x| x.2.len()).max().unwrap_or(0);
    for t in 0..longest {
        for (graph, case, recs) in &all {
            let Some(rec) = recs.get(t) else {
                continue;
            };
            let label = format!("{case} {}", meta_text(rec));
            let (c_in, c_after) = c_in_after(rec);
            let inputs = CtxInputs::from_v(c_in).unwrap_or_else(|e| panic!("{label}：{e}"));
            let mut ctx =
                RouteCtx::from_v(graph, &inputs, c_in).unwrap_or_else(|e| panic!("{label}：{e}"));
            ctx.cols = std::mem::take(&mut shared);
            place_blocks(&mut ctx).unwrap_or_else(|e| panic!("{label}：{e}"));
            check(
                &mut bad,
                &mut total,
                &format!("{label} 共用缓冲 placeBlocks 之后"),
                c_after,
                &ctx.to_v(),
                &Opts::default(),
            );
            shared = std::mem::take(&mut ctx.cols);
            shared.recycle(&mut ctx);
            n += 1;
        }
    }
    println!("共用一份 Columns 按线轮流：placeBlocks {n} 遍，{total} 处不一样");
    assert!(n > 0, "没比到东西");
    assert!(bad.is_empty(), "{total} 处不一样：\n{}", bad.join("\n"));
}

/// 改过的排法几种（标准答案里没有的写法）：整个倒过来、块号重复（台数是偶数的一块换成新块号、各半台放两处）、pads 多几项、
/// blocks 为 null、找不到的块号
fn variants(st: &SearchState) -> Vec<(&'static str, SearchState)> {
    let mut out = vec![("原样", st.clone())];
    let mut v = st.clone();
    v.rows.reverse();
    for r in &mut v.rows {
        r.reverse();
    }
    out.push(("倒过来", v));
    if let Some(blocks) = &st.blocks {
        let hit = st.rows.iter().enumerate().find_map(|(r, row)| {
            row.iter().enumerate().find_map(|(i, bid)| {
                let b = blocks.get(bid)?;
                (b.n >= 2.0 && b.n % 2.0 == 0.0).then(|| (r, i, b.clone()))
            })
        });
        if let Some((r, i, b)) = hit {
            let mut v = st.clone();
            let mut nb = v.blocks.take().expect("有 blocks");
            nb.insert(
                "dup~1",
                Block {
                    gid: b.gid.clone(),
                    n: b.n / 2.0,
                },
            );
            v.blocks = Some(nb);
            v.rows[r][i] = "dup~1".to_string();
            v.rows[0].insert(0, "dup~1".to_string());
            out.push(("块号重复", v));
        }
    }
    let mut v = st.clone();
    for (k, bid) in st.rows.iter().flatten().enumerate().take(5) {
        v.pads.insert(bid.clone(), (k % 3) as f64);
    }
    out.push(("pads 多几项", v));
    let mut v = st.clone();
    v.blocks = None;
    out.push(("blocks 为 null", v));
    let mut v = st.clone();
    if let Some(r) = v.rows.first_mut() {
        r.push("没有这一块".to_string());
    }
    out.push(("找不到的块号", v));
    out
}

/// placeBlocks 的结果写成字（报错时是报的错），再接几次 bestColumn 的结果
fn placed_text(ctx: &RouteCtx, res: Result<(), RouteError>) -> String {
    if let Err(e) = res {
        return format!("报错：{e}");
    }
    let mut cols = ctx.cols.clone();
    let probe: Vec<String> = (0..12)
        .map(|i| {
            let x = i as f64 * 3.0;
            format!(
                "{:?}",
                cols.best_column(x, 1.0, x + 20.0, 1.0, 0.0, ctx.r as f64, 1.0)
            )
        })
        .collect();
    format!("{}\n{}", golden::to_text(&ctx.to_v()), probe.join(" "))
}

/// route() 标准答案那批排法（每条线前 60 个）各加几种改动（见 variants），共用一份 Columns 跑的和每次新建的逐项一样（报错也要一样）
#[test]
fn place_blocks_shared_columns_variants() {
    let mut shared = Columns::default();
    let (mut n, mut errs, mut bad) = (0, 0, Vec::new());
    for case in golden::route::cases() {
        let d = CaseData::load(&case);
        let opt = resolve_options(&d.options);
        for (i, st) in d.states.iter().take(60).enumerate() {
            for (what, v) in variants(st) {
                let mut fresh = RouteCtx::new(&d.graph, &v, &d.options, &opt, None);
                let r = place_blocks(&mut fresh);
                let want = placed_text(&fresh, r);
                let mut ctx = RouteCtx::new(&d.graph, &v, &d.options, &opt, None);
                ctx.cols = std::mem::take(&mut shared);
                let r = place_blocks(&mut ctx);
                errs += usize::from(r.is_err());
                let got = placed_text(&ctx, r);
                shared = std::mem::take(&mut ctx.cols);
                shared.recycle(&mut ctx);
                n += 1;
                if got != want && bad.len() < 5 {
                    bad.push(format!(
                        "{} 第 {i} 个排法（{what}）：共用缓冲的和新建的不一样",
                        case.name
                    ));
                }
            }
        }
    }
    println!(
        "改过的排法 {n} 个（其中 {errs} 个报错），共用缓冲的和新建的 {} 个不一样",
        bad.len()
    );
    assert!(n > 0 && errs > 0 && errs < n, "该有报错的也该有没报错的");
    assert!(bad.is_empty(), "{}", bad.join("\n"));
}
