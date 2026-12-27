//! plan::typeset 对 JS：tools/rust/capture-typeset.mjs 跑真的排版内核搜索（route() 那批线、指纹的 typeset / typeset-tesla 两种模式、
//! 几种选项）抓的输入，逐位比：状态比到键的先后（seq、W、bays、gaps、rows、blocks、pads、cuts），数逐位，邻域另比抽了几次随机数，
//! 断行的 dp 比数组。dp 只是缓存：每个输入另外不带 dp 再跑一遍，结果要一样。
mod common;

use std::collections::{BTreeMap, HashMap};
use std::path::PathBuf;
use std::sync::Arc;

use common::{num, rec, Tally};
use golden::fast::IndexMap;
use golden::Value;
use model::conv::{Cx, FromV, ToV};
use model::graph::Graph;
use model::state::SearchState;
use plan::caps::BlockCaps;
use plan::rng::Rng;
use plan::typeset::*;

const SCRIPT: &str = "tools/rust/capture-typeset.mjs";

fn dir() -> PathBuf {
    golden::require("typeset", SCRIPT)
}

/// <名字>.jsonl 的每一行
fn lines(name: &str) -> Vec<Value> {
    let p = dir().join(format!("{name}.jsonl"));
    let text = std::fs::read_to_string(&p)
        .unwrap_or_else(|e| panic!("读不了 {}（{e}）：先在仓库根跑 node {SCRIPT}", p.display()));
    text.lines()
        .enumerate()
        .map(|(n, l)| {
            golden::parse(l).unwrap_or_else(|e| panic!("{} 第 {} 行：{e}", p.display(), n + 1))
        })
        .collect()
}

fn get<'v>(v: &'v Value, k: &str) -> &'v Value {
    v.get(k)
        .unwrap_or_else(|| panic!("记录里没有 {k}：{}", short(v)))
}

fn short(v: &Value) -> String {
    let t = golden::to_text(v);
    if t.chars().count() > 200 {
        format!("{}…", t.chars().take(200).collect::<String>())
    } else {
        t
    }
}

fn case(v: &Value) -> &str {
    get(v, "case").as_str().expect("case 是字符串")
}

fn strs(v: &Value) -> Vec<String> {
    v.as_arr()
        .expect("要数组")
        .iter()
        .map(|x| x.as_str().expect("要字符串").to_string())
        .collect()
}

fn opt_num(v: &Value) -> Option<f64> {
    match v {
        Value::Null | Value::Undef => None,
        x => Some(num(x)),
    }
}

/// JS 的 null 或数组（站位、供电缝）
fn opt_bays(v: &Value) -> Option<Vec<Bay>> {
    match v {
        Value::Null | Value::Undef => None,
        x => Some(bays_of(x).expect("bays")),
    }
}

fn opt_strs(v: &Value) -> Option<Vec<String>> {
    match v {
        Value::Null | Value::Undef => None,
        x => Some(strs(x)),
    }
}

/// hot：null 当空的（typeset.js 里 null 和 [] 一样）
fn hot_of(v: &Value) -> Vec<String> {
    match v {
        Value::Null | Value::Undef => Vec::new(),
        x => strs(x),
    }
}

/// 读 caps（{"caps": Map, "beltCap"?}；没有 beltCap 按 NaN，unitsOf 里 undefined 和 NaN 一样不切）
fn read_caps(v: &Value) -> Option<BlockCaps> {
    if let Value::Null = v {
        return None;
    }
    let Some(Value::Map(es)) = v.get("caps") else {
        panic!("caps 要是 Map：{}", short(v));
    };
    let caps: IndexMap<String, f64> = es
        .iter()
        .map(|(k, x)| (k.as_str().expect("组号").to_string(), num(x)))
        .collect();
    Some(BlockCaps {
        caps,
        belt_cap: v.get("beltCap").map_or(f64::NAN, num),
    })
}

/// 标准答案里的图和 setup（caps）
struct Gold {
    graphs: BTreeMap<String, Graph>,
    setups: HashMap<u64, (String, Option<BlockCaps>)>,
}

impl Gold {
    fn load() -> Gold {
        let mut graphs = BTreeMap::new();
        let gdir = dir().join("graphs");
        for e in
            std::fs::read_dir(&gdir).unwrap_or_else(|e| panic!("读不了 {}：{e}", gdir.display()))
        {
            let p = e.expect("目录项").path();
            let name = p
                .file_stem()
                .and_then(|s| s.to_str())
                .expect("线名")
                .to_string();
            let g = Graph::from_v(&golden::load(&p), &Cx::default())
                .unwrap_or_else(|e| panic!("{}：{e}", p.display()));
            graphs.insert(name, g);
        }
        let setups = lines("setups")
            .iter()
            .map(|v| {
                let id = num(get(v, "id")) as u64;
                (id, (case(v).to_string(), read_caps(get(v, "caps"))))
            })
            .collect();
        Gold { graphs, setups }
    }

    fn graph(&self, case: &str) -> &Graph {
        self.graphs
            .get(case)
            .unwrap_or_else(|| panic!("没有图 {case}：重跑 {SCRIPT}"))
    }

    /// 记录的 setup（caps）和 params 建 ctx
    fn ctx(&self, v: &Value) -> TsCtx<'_> {
        let id = num(get(v, "setup")) as u64;
        let (c, caps) = self.setups.get(&id).expect("setup");
        assert_eq!(c, case(v), "setup 和记录不是同一条线");
        let params = match v.get("params") {
            Some(p) => TsParams {
                usable: p.get("usable").and_then(opt_num),
                stations: p.get("stations").map_or(0.0, num),
                gaps_on: p.get("gapsOn").and_then(Value::as_bool).unwrap_or(false),
                aspect: p.get("aspect").and_then(opt_num),
                row_width: None,
                lanky: p.get("lanky").and_then(Value::as_bool).unwrap_or(false),
            },
            None => TsParams::default(),
        };
        TsCtx::new(self.graph(c), caps.clone(), params)
    }
}

/// 输入的状态：dp 是规格 {seq, W, bays, gaps, N, S} 时照它重算一份当缓存
fn read_state(v: &Value, ctx: &TsCtx) -> TsState {
    let ss = SearchState::from_v(v, &Cx::default())
        .unwrap_or_else(|e| panic!("状态读不成 SearchState：{e}：{}", short(v)));
    let mut st = TsState::from_search_state(&ss, ctx)
        .unwrap_or_else(|e| panic!("状态读不成 TsState：{e}：{}", short(v)));
    if let Some(spec) = v.get("dp") {
        let seq = ctx.seq_of_ids(&strs(get(spec, "seq"))).expect("dp 的队");
        let bays = opt_bays(get(spec, "bays"));
        let gaps = opt_strs(get(spec, "gaps"));
        let out = ctx.typeset(
            &seq,
            num(get(spec, "W")),
            bays.as_deref(),
            gaps.as_deref(),
            None,
        );
        assert_eq!(out.dp.n as f64, num(get(spec, "N")), "重算的 dp 台数不对");
        assert_eq!(
            out.dp.s as f64,
            num(get(spec, "S")),
            "重算的 dp 行号状态数不对"
        );
        st.dp = Some(out.dp);
    }
    st
}

/// 去掉 dp 的状态（JS 的记录）
fn without_dp(v: &Value) -> Value {
    match v {
        Value::Obj(m) => Value::Obj(
            m.iter()
                .filter(|(k, _)| *k != "dp")
                .map(|(k, x)| (k.clone(), x.clone()))
                .collect(),
        ),
        x => x.clone(),
    }
}

/// 比一个输出的状态：键的先后、数逐位（dp 另比：有没有、是不是原样带着输入那份、台数和行号状态数）
fn check_state(
    t: &mut Tally,
    label: impl Fn() -> String,
    want: &Value,
    got: &TsState,
    ctx: &TsCtx,
    input_dp: Option<&Arc<Dp>>,
) {
    t.check(&label, &without_dp(want), &got.to_value(ctx));
    let dp_ok = match (want.get("dp"), &got.dp) {
        (None, None) => true,
        (Some(w), Some(d)) => {
            let inherited = get(w, "inherited").as_bool().expect("inherited");
            if inherited {
                input_dp.is_some_and(|i| Arc::ptr_eq(i, d))
            } else {
                !input_dp.is_some_and(|i| Arc::ptr_eq(i, d))
                    && d.n as f64 == num(get(w, "N"))
                    && d.s as f64 == num(get(w, "S"))
                    && d.seq == got.seq
                    && d.w.to_bits() == got.w.to_bits()
                    && d.bays == got.bays
                    && d.gaps == got.gaps
            }
        }
        _ => false,
    };
    if !dp_ok {
        t.nbad += 1;
        if t.bad.len() < 8 {
            t.bad.push(format!(
                "{}：dp 不对（JS {}，Rust {:?}）",
                label(),
                want.get("dp").map_or("没有".into(), short),
                got.dp.as_ref().map(|d| (d.n, d.s, d.reused))
            ));
        }
    }
}

/// FNV-1a 64 位（同 capture-typeset.mjs 的 fnv64）
fn fnv64(text: &str) -> String {
    let mut h: u64 = 0xcbf29ce484222325;
    for &b in text.as_bytes() {
        h ^= b as u64;
        h = h.wrapping_mul(0x100000001b3);
    }
    format!("{h:016x}")
}

/// rng(seed) 走 n 步以后的样子（比抽了几次随机数）
fn advanced(seed: f64, n: f64) -> Rng {
    let mut r = Rng::new(seed);
    for _ in 0..n as usize {
        r.next();
    }
    r
}

#[test]
fn consts_and_exports() {
    let c = golden::load(&dir().join("consts.json"));
    assert_eq!(num(get(&c, "SPLIT_COST")), SPLIT_COST, "SPLIT_COST");
    assert_eq!(num(get(&c, "BAY")), plan::caps::BAY, "BAY");
    let hc = get(&c, "hashCheck");
    assert_eq!(
        fnv64(get(hc, "text").as_str().unwrap()),
        get(hc, "hash").as_str().unwrap(),
        "fnv64 和 JS 的不一样"
    );
    let ex = strs(get(&c, "exports"));
    for name in [
        "typeset",
        "typesetStates",
        "typesetNeighbor",
        "polishCandidates",
        "jacobiEigen",
        "spectralOrder",
        "spectralSnake",
        "layeredOrder",
    ] {
        assert!(
            ex.iter().any(|x| x == name),
            "typeset.js 没有导出 {name}：JS 改了，重新对一遍"
        );
    }
}

#[test]
fn eigen_and_orders_same_as_js() {
    let gold = Gold::load();
    let (mut ta, mut tj, mut tl, mut to) = (
        Tally::default(),
        Tally::default(),
        Tally::default(),
        Tally::default(),
    );
    for v in lines("eigen") {
        let g = gold.graph(case(&v));
        let label = || case(&v).to_string();
        let adj = adjacency(g);
        let typed = |xs: &[f64]| Value::Typed("Float64Array".into(), xs.to_vec());
        let rows = |m: &[Vec<f64>]| Value::Arr(m.iter().map(|r| typed(r)).collect());
        let ids = |xs: &[String]| Value::Arr(xs.iter().map(|s| Value::Str(s.clone())).collect());
        ta.check(
            label,
            get(&v, "adjacency"),
            &rec([("ids", ids(&adj.ids)), ("A", rows(&adj.a))]),
        );
        let lap = plan::typeset::laplacian_eigen(g);
        // jacobi 那份：JS 拿同一个拉普拉斯矩阵直接调 jacobiEigen
        let lapm: Vec<Vec<f64>> = adj
            .a
            .iter()
            .enumerate()
            .map(|(i, row)| {
                let mut r: Vec<f64> = row.iter().map(|x| -x).collect();
                r[i] = row.iter().fold(0.0, |s, x| s + x);
                r
            })
            .collect();
        let jac = jacobi_eigen(&lapm);
        tj.check(
            label,
            get(&v, "jacobi"),
            &rec([
                (
                    "values",
                    Value::Arr(jac.values.iter().map(|&x| Value::Num(x)).collect()),
                ),
                ("vectors", rows(&jac.vectors)),
            ]),
        );
        tl.check(
            label,
            get(&v, "lap"),
            &rec([
                ("ids", ids(&lap.ids)),
                ("vectors", rows(&lap.vectors)),
                (
                    "idx",
                    Value::Arr(lap.idx.iter().map(|&i| Value::Num(i as f64)).collect()),
                ),
            ]),
        );
        let ctx = TsCtx::new(g, None, TsParams::default());
        to.check(
            || format!("{} spectralOrder", case(&v)),
            get(&v, "spectralOrder"),
            &ids(&ctx.spectral_order()),
        );
        for s in get(&v, "snake").as_arr().unwrap() {
            let s = s.as_arr().unwrap();
            let r = num(&s[0]);
            to.check(
                || format!("{} spectralSnake R={r}", case(&v)),
                &s[1],
                &ids(&ctx.spectral_snake(r)),
            );
        }
        to.check(
            || format!("{} layeredOrder", case(&v)),
            get(&v, "layered"),
            &ids(&layered_order(g)),
        );
    }
    ta.finish("adjacency", 50, SCRIPT);
    tj.finish("jacobiEigen（拉普拉斯）", 50, SCRIPT);
    tl.finish("laplacianEigen", 50, SCRIPT);
    to.finish("spectralOrder、spectralSnake、layeredOrder", 500, SCRIPT);
}

#[test]
fn jacobi_same_as_js() {
    let mut t = Tally::default();
    for v in lines("jacobi") {
        let m: Vec<Vec<f64>> = get(&v, "in")
            .as_arr()
            .unwrap()
            .iter()
            .map(|r| r.as_arr().unwrap().iter().map(num).collect())
            .collect();
        let e = jacobi_eigen(&m);
        let got = rec([
            (
                "values",
                Value::Arr(e.values.iter().map(|&x| Value::Num(x)).collect()),
            ),
            (
                "vectors",
                Value::Arr(
                    e.vectors
                        .iter()
                        .map(|r| Value::Typed("Float64Array".into(), r.clone()))
                        .collect(),
                ),
            ),
        ]);
        t.check(
            || format!("第 {} 个矩阵", num(get(&v, "i"))),
            get(&v, "out"),
            &got,
        );
    }
    t.finish("jacobiEigen（造的矩阵）", 45, SCRIPT);
}

#[test]
fn width_range_spread_bays_unit_of_block_same_as_js() {
    let gold = Gold::load();
    let mut t = Tally::default();
    for v in lines("widthRange") {
        let a = get(&v, "in").as_arr().unwrap();
        let r = width_range(gold.graph(case(&v)), opt_num(&a[0]), opt_num(&a[1]));
        let target = r.target.map_or(Value::Null, Value::Num);
        let got = rec([
            ("lo", Value::Num(r.lo)),
            ("hi", Value::Num(r.hi)),
            ("total", Value::Num(r.total)),
            ("target", target),
        ]);
        t.check(
            || format!("{} {}", case(&v), short(&v)),
            get(&v, "out"),
            &got,
        );
    }
    t.finish("widthRange", 3000, SCRIPT);
    let mut t = Tally::default();
    for v in lines("spreadBays") {
        let a = get(&v, "in").as_arr().unwrap();
        let got = spread_bays(num(&a[0]) as usize, num(&a[1]), a[2].as_bool().unwrap());
        t.check(|| short(&v), get(&v, "out"), &bays_value(&got));
    }
    t.finish("spreadBays", 400, SCRIPT);
    let mut t = Tally::default();
    for v in lines("unitOfBlock") {
        let s = get(&v, "in").as_str().unwrap();
        t.check(
            || short(&v),
            get(&v, "out"),
            &Value::Str(unit_of_block(s).to_string()),
        );
    }
    t.finish("unitOfBlock", 40, SCRIPT);
}

/// typeset 的结果写成 JS 那样（dp 的数组按类型数组写）
fn typeset_value(out: &TypesetOut) -> Value {
    let cx = Cx::default();
    rec([
        ("rows", out.plan.rows.to_v(&cx)),
        ("blocks", out.plan.blocks.as_ref().unwrap().to_v(&cx)),
        ("pads", out.plan.pads.to_v(&cx)),
        ("cuts", cuts_value(&out.cuts)),
        (
            "dp",
            rec([
                (
                    "cost",
                    Value::Typed("Float64Array".into(), out.dp.cost.clone()),
                ),
                (
                    "prev",
                    Value::Typed(
                        "Int32Array".into(),
                        out.dp.prev.iter().map(|&x| x as f64).collect(),
                    ),
                ),
                ("N", Value::Num(out.dp.n as f64)),
                ("S", Value::Num(out.dp.s as f64)),
            ]),
        ),
    ])
}

#[test]
fn typeset_same_as_js() {
    let gold = Gold::load();
    let mut t = Tally::default();
    let mut tc = Tally::default();
    // 走到的分支：取模那条路（cap 不是正整数）、站位、供电缝、增量断行抄了前缀、一行一台
    let (mut modulo, mut with_bays, mut with_gaps, mut reused, mut prevs) = (0, 0, 0, 0, 0);
    for v in lines("typeset") {
        let ctx = gold.ctx(&v);
        let seq = ctx.seq_of_ids(&strs(get(&v, "seq"))).expect("队");
        let w = num(get(&v, "W"));
        let bays = opt_bays(get(&v, "bays"));
        let gaps = opt_strs(get(&v, "gaps"));
        let label = || format!("{} {}", case(&v), short(&v));
        let prev = match get(&v, "prev") {
            Value::Null => None,
            p => {
                let pseq = ctx.seq_of_ids(&strs(get(p, "seq"))).expect("prev 的队");
                let pb = opt_bays(get(p, "bays"));
                let pg = opt_strs(get(p, "gaps"));
                Some(
                    ctx.typeset(&pseq, num(get(p, "W")), pb.as_deref(), pg.as_deref(), None)
                        .dp,
                )
            }
        };
        let out = ctx.typeset(&seq, w, bays.as_deref(), gaps.as_deref(), prev.as_deref());
        t.check(label, get(&v, "out"), &typeset_value(&out));
        // 增量断行：抄的前缀和 JS 判的一样（JS 按引用比 bays、gaps，这里的记录给的是同一个数组，按值比也一样）；不带 dp 结果一样
        if prev.is_some() {
            prevs += 1;
            let p0 = opt_num(get(&v, "p0")).map_or(0, |x| x as usize);
            tc.check(
                || format!("{} 抄的前缀", label()),
                &Value::Num(p0 as f64),
                &Value::Num(out.dp.reused as f64),
            );
            let fresh = ctx.typeset(&seq, w, bays.as_deref(), gaps.as_deref(), None);
            tc.check(
                || format!("{} 不带 dp", label()),
                &typeset_value(&fresh),
                &typeset_value(&out),
            );
            reused += usize::from(out.dp.reused > 0);
        }
        modulo += usize::from(!ctx.seq_info(&seq, gaps.as_deref()).steady);
        with_bays += usize::from(bays.as_ref().is_some_and(|b| !b.is_empty()));
        with_gaps += usize::from(gaps.as_ref().is_some_and(|g| !g.is_empty()));
    }
    t.finish("typeset", 10_000, SCRIPT);
    tc.finish("typeset 的增量断行", 2_000, SCRIPT);
    eprintln!("typeset：取模 {modulo} 次、站位 {with_bays}、供电缝 {with_gaps}、带 dp {prevs}（抄了前缀 {reused}）");
    assert!(
        modulo > 200 && with_bays > 1500 && with_gaps > 1500 && reused > 800,
        "typeset 的分支没走全：取模 {modulo}、站位 {with_bays}、供电缝 {with_gaps}、抄了前缀 {reused}"
    );
}

/// 同一个 ctx 里乱改队，带上一份的 dp 和不带的排出来一样（Rust 自己的增量断行，不看 JS）
#[test]
fn dp_cache_matches_scratch() {
    let gold = Gold::load();
    let mut rng = Rng::new(99.0);
    let (mut n, mut hit) = (0, 0);
    for v in lines("neighbor").iter().step_by(9) {
        let ctx = gold.ctx(v);
        let st = read_state(get(v, "st"), &ctx);
        let mut seq = st.seq.clone();
        let mut dp = ctx
            .typeset(&seq, st.w, st.bays.as_deref(), st.gaps.as_deref(), None)
            .dp;
        for _ in 0..12 {
            let len = seq.len();
            if len < 2 {
                break;
            }
            let i = (rng.next() * len as f64) as usize;
            let j = (rng.next() * len as f64) as usize;
            seq.swap(i, j);
            let a = ctx.typeset(
                &seq,
                st.w,
                st.bays.as_deref(),
                st.gaps.as_deref(),
                Some(&dp),
            );
            let b = ctx.typeset(&seq, st.w, st.bays.as_deref(), st.gaps.as_deref(), None);
            assert_eq!(
                typeset_value(&a),
                typeset_value(&b),
                "{}：带 dp 和不带的不一样",
                case(v)
            );
            n += 1;
            hit += usize::from(a.dp.reused > 0);
            dp = a.dp;
        }
    }
    eprintln!("增量断行自查：{n} 次，抄了前缀 {hit} 次");
    assert!(
        n > 1000 && hit > 500,
        "增量断行自查太少：{n} 次、抄了 {hit} 次"
    );
}

#[test]
fn typeset_states_same_as_js() {
    let gold = Gold::load();
    let mut t = Tally::default();
    let mut th = Tally::default();
    let (mut real, mut states, mut with_bays, mut with_gaps) = (0, 0, 0, 0);
    for v in lines("states") {
        let ctx = gold.ctx(&v);
        let got = ctx.typeset_states();
        let label = |k: usize| format!("{} {} 第 {k} 个", case(&v), short(get(&v, "params")));
        t.check(
            || label(0) + " 的个数",
            get(&v, "n"),
            &Value::Num(got.len() as f64),
        );
        if let Some(first) = got.first() {
            t.check(
                || label(0),
                &without_dp(get(&v, "first")),
                &first.to_value(&ctx),
            );
        }
        if let Some(full) = get(&v, "out").as_arr() {
            real += 1;
            for (k, (w, g)) in full.iter().zip(&got).enumerate() {
                check_state(&mut t, || label(k), w, g, &ctx, None);
            }
        }
        let hashes = get(&v, "hash").as_arr().unwrap();
        for (k, (h, g)) in hashes.iter().zip(&got).enumerate() {
            let mine = fnv64(&golden::to_text(&g.to_value(&ctx)));
            th.check(|| label(k), h, &Value::Str(mine));
        }
        states += got.len();
        with_bays += got.iter().filter(|s| s.bays.is_some()).count();
        with_gaps += got.iter().filter(|s| s.gaps.is_some()).count();
    }
    t.finish("typesetStates", 140, SCRIPT);
    th.finish("typesetStates 的每个状态（哈希）", 10_000, SCRIPT);
    eprintln!("typesetStates：真实的调用 {real} 次，状态 {states} 个（带站位 {with_bays}、供电缝 {with_gaps}）");
    assert!(
        real >= 50 && with_bays > 3000 && with_gaps > 3000,
        "typesetStates 的分支没走全：真实 {real}、站位 {with_bays}、供电缝 {with_gaps}"
    );
}

/// 重放邻域的一类记录（neighbor、local、bay、gap）：每个输入几个种子，结果和抽了几次随机数都比；另外不带 dp 再跑一遍，结果一样。
/// call 的最后一个参数：是不是带着记录的 dp 的那一遍（数分支只数这一遍）
fn replay(
    name: &str,
    min: usize,
    mut call: impl FnMut(&TsCtx, &TsState, &mut Rng, &[String], Option<f64>, bool) -> Option<TsState>,
) -> usize {
    let gold = Gold::load();
    let mut t = Tally::default();
    let mut td = Tally::default();
    for v in lines(name) {
        let ctx = gold.ctx(&v);
        let st = read_state(get(&v, "st"), &ctx);
        let bare = TsState {
            dp: None,
            ..st.clone()
        };
        let hot = hot_of(get(&v, "hot"));
        let progress = v.get("progress").and_then(opt_num);
        for r in get(&v, "runs").as_arr().unwrap() {
            let seed = num(get(r, "seed"));
            let label = || format!("{name} {} 种子 {seed}", case(&v));
            let mut rand = Rng::new(seed);
            let got = call(&ctx, &st, &mut rand, &hot, progress, true);
            let want = get(r, "out");
            match (&got, want) {
                (None, Value::Null) => t.check(label, &Value::Null, &Value::Null),
                (Some(g), w) if !matches!(w, Value::Null) => {
                    check_state(&mut t, label, w, g, &ctx, st.dp.as_ref())
                }
                _ => t.check(
                    label,
                    want,
                    &got.as_ref().map_or(Value::Null, |g| g.to_value(&ctx)),
                ),
            }
            let draws = num(get(r, "draws"));
            if rand != advanced(seed, draws) {
                t.nbad += 1;
                t.bad
                    .push(format!("{}：随机数抽的次数不是 {draws}", label()));
            }
            let mut rand2 = Rng::new(seed);
            let got2 = call(&ctx, &bare, &mut rand2, &hot, progress, false);
            let a = got.as_ref().map_or(Value::Null, |g| g.to_value(&ctx));
            let b = got2.as_ref().map_or(Value::Null, |g| g.to_value(&ctx));
            td.check(|| format!("{} 不带 dp", label()), &a, &b);
        }
    }
    t.finish(name, min, SCRIPT);
    td.finish(&format!("{name}（不带 dp）"), min, SCRIPT);
    t.n
}

#[test]
fn typeset_neighbor_same_as_js() {
    let mut kinds: BTreeMap<TsMove, usize> = BTreeMap::new();
    let mut fails: BTreeMap<LocalFail, usize> = BTreeMap::new();
    let (mut reused, mut inherited, mut total) = (0, 0, 0);
    replay("neighbor", 6000, |ctx, st, rand, hot, progress, first| {
        let (out, kind, fail) =
            ctx.typeset_neighbor_traced(st.view(), &mut || rand.next(), hot, progress);
        if first {
            *kinds.entry(kind).or_default() += 1;
            if let Some(f) = fail {
                *fails.entry(f).or_default() += 1;
            }
            total += 1;
            if let Some(d) = &out.dp {
                reused += usize::from(d.reused > 0);
                inherited += usize::from(st.dp.as_ref().is_some_and(|i| Arc::ptr_eq(i, d)));
            }
        }
        Some(out)
    });
    eprintln!("typesetNeighbor（{total} 次）：动作 {kinds:?}，局部重排没成 {fails:?}，抄了前缀 {reused}，原样带着祖先的 dp {inherited}");
    let k = |m: TsMove| kinds.get(&m).copied().unwrap_or(0);
    for m in [
        TsMove::BayAdd,
        TsMove::BayRemove,
        TsMove::BayShift,
        TsMove::BayFlip,
        TsMove::LocalSwap,
        TsMove::LocalMove,
        TsMove::LocalReverse,
        TsMove::SwapVertical,
        TsMove::Swap,
        TsMove::SwapHot,
        TsMove::Move,
        TsMove::MoveHot,
        TsMove::Reverse,
        TsMove::Adjacent,
        TsMove::Width,
    ] {
        assert!(k(m) >= 20, "typesetNeighbor 的 {m:?} 只走了 {} 次", k(m));
    }
    assert!(
        k(TsMove::GapPoolOn) + k(TsMove::GapPoolOff) >= 20
            && k(TsMove::GapHotOn) + k(TsMove::GapHotOff) >= 10,
        "供电缝的动作走得太少：{kinds:?}"
    );
    let f = |x: LocalFail| fails.get(&x).copied().unwrap_or(0);
    assert!(
        f(LocalFail::Units) >= 20 && f(LocalFail::Same) >= 20,
        "局部重排做不成的分支走得太少：{fails:?}"
    );
    assert!(
        reused >= 1000 && inherited >= 200,
        "dp 的分支走得太少：抄了前缀 {reused}、带着祖先的 {inherited}"
    );
}

#[test]
fn local_move_same_as_js() {
    let mut fails: BTreeMap<LocalFail, usize> = BTreeMap::new();
    let mut ok = 0;
    replay("local", 4000, |ctx, st, rand, hot, _, first| {
        match ctx.local_move(st.view(), &mut || rand.next(), hot) {
            Ok((out, _)) => {
                ok += usize::from(first);
                Some(out)
            }
            Err(e) => {
                *fails.entry(e).or_default() += usize::from(first);
                None
            }
        }
    });
    eprintln!("localMove：成了 {ok}，没成 {fails:?}");
    let f = |x: LocalFail| fails.get(&x).copied().unwrap_or(0);
    assert!(
        ok >= 2000
            && f(LocalFail::Rows) >= 50
            && f(LocalFail::Units) >= 50
            && f(LocalFail::Same) >= 50
            && f(LocalFail::Window) >= 30,
        "localMove 的分支走得太少：成了 {ok}，没成 {fails:?}"
    );
}

#[test]
fn bay_neighbor_same_as_js() {
    let mut kinds: BTreeMap<TsMove, usize> = BTreeMap::new();
    replay("bay", 400, |ctx, st, rand, _, _, first| {
        let (out, kind) = ctx.bay_neighbor(st.view(), &mut || rand.next());
        *kinds.entry(kind).or_default() += usize::from(first);
        Some(out)
    });
    eprintln!("bayNeighbor：{kinds:?}");
    for m in [
        TsMove::BayAdd,
        TsMove::BayAddBlocked,
        TsMove::BayRemove,
        TsMove::BayShift,
        TsMove::BayShiftBlocked,
        TsMove::BayFlip,
    ] {
        assert!(
            kinds.get(&m).copied().unwrap_or(0) >= 10,
            "bayNeighbor 的 {m:?} 走得太少：{kinds:?}"
        );
    }
}

#[test]
fn gap_neighbor_same_as_js() {
    let mut kinds: BTreeMap<TsMove, usize> = BTreeMap::new();
    replay("gap", 1500, |ctx, st, rand, hot, _, first| {
        let (out, kind) = ctx.gap_neighbor(st.view(), &mut || rand.next(), hot);
        *kinds.entry(kind).or_default() += usize::from(first);
        Some(out)
    });
    eprintln!("gapNeighbor：{kinds:?}");
    for m in [
        TsMove::GapHotOn,
        TsMove::GapHotOff,
        TsMove::GapPoolOn,
        TsMove::GapPoolOff,
    ] {
        assert!(
            kinds.get(&m).copied().unwrap_or(0) >= 30,
            "gapNeighbor 的 {m:?} 走得太少：{kinds:?}"
        );
    }
}

#[test]
fn vertical_partner_same_as_js() {
    let gold = Gold::load();
    let mut t = Tally::default();
    let mut found = 0;
    for v in lines("partner") {
        let g = gold.graph(case(&v));
        let ss = SearchState::from_v(get(&v, "st"), &Cx::default()).expect("状态");
        for a in get(&v, "asks").as_arr().unwrap() {
            let a = a.as_arr().unwrap();
            let bid = a[0].as_str().unwrap();
            let rs: Vec<f64> = a[1].as_arr().unwrap().iter().map(num).collect();
            let mut n = 0;
            let out = vertical_partner(g, &ss, bid, &mut || {
                n += 1;
                rs[n - 1]
            });
            found += usize::from(out.is_some());
            let got = Value::Arr(vec![
                out.map_or(Value::Null, |s| Value::Str(s.to_string())),
                Value::Num(n as f64),
            ]);
            t.check(
                || format!("{} {bid} {rs:?}", case(&v)),
                &Value::Arr(vec![a[2].clone(), a[3].clone()]),
                &got,
            );
        }
    }
    t.finish("verticalPartner", 22_000, SCRIPT);
    eprintln!("verticalPartner：找到 {found} 次");
    assert!(found > 15_000, "verticalPartner 找到的太少：{found}");
}

#[test]
fn polish_candidates_same_as_js() {
    let gold = Gold::load();
    let mut t = Tally::default();
    let (mut calls, mut more, mut gaps_toggled) = (0, 0, 0);
    for v in lines("polish") {
        let ctx = gold.ctx(&v);
        let st = read_state(get(&v, "st"), &ctx);
        let hot = hot_of(get(&v, "hot"));
        let want = get(&v, "out").as_arr().unwrap();
        let mut it = ctx.polish_candidates(st.view(), &hot);
        for (k, w) in want.iter().enumerate() {
            let label = || format!("{} 第 {k} 个候选", case(&v));
            match it.next() {
                Some(g) => {
                    gaps_toggled += usize::from(g.gaps != st.gaps);
                    check_state(&mut t, label, w, &g, &ctx, None);
                }
                None => t.check(label, w, &Value::Null),
            }
        }
        let has_more = it.next().is_some();
        t.check(
            || format!("{} 还有没有", case(&v)),
            get(&v, "more"),
            &Value::Bool(has_more),
        );
        calls += 1;
        more += usize::from(has_more);
    }
    t.finish("polishCandidates", 5000, SCRIPT);
    eprintln!("polishCandidates：{calls} 次，取到上限还有的 {more} 次，开关供电缝的候选 {gaps_toggled} 个");
    assert!(
        calls >= 60 && more >= 10 && gaps_toggled >= 60,
        "polishCandidates 的分支走得太少：{calls} 次、还有的 {more}、供电缝 {gaps_toggled}"
    );
}

/// 和 SearchState 互转：写出去再读回来一样（dp 不过边界）
#[test]
fn search_state_round_trip() {
    let gold = Gold::load();
    let mut n = 0;
    for v in lines("neighbor").iter().step_by(17) {
        let ctx = gold.ctx(v);
        let st = read_state(get(v, "st"), &ctx);
        let ss = st.to_search_state(&ctx);
        let back = TsState::from_search_state(&ss, &ctx).expect("读回来");
        assert_eq!(
            back.to_value(&ctx),
            st.to_value(&ctx),
            "{} 互转不一样",
            case(v)
        );
        assert!(back.dp.is_none());
        // SearchState 写成 JS 的值再读回来也一样
        let sv = ss.to_v(&Cx::default());
        let ss2 = SearchState::from_v(&sv, &Cx::default()).expect("SearchState 读回来");
        assert_eq!(
            TsState::from_search_state(&ss2, &ctx)
                .expect("再读")
                .to_value(&ctx),
            st.to_value(&ctx)
        );
        n += 1;
    }
    assert!(n > 50, "互转只试了 {n} 个");
}
