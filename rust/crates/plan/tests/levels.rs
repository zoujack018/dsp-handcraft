//! levels.rs 对拍 JS：tools/rust/capture-levels.mjs 抓的 src/plan/layout/levels.js 真实调用（out/rust-golden/calls/levels/，没有就报该跑哪个脚本）。
//! - toCsr：调用后的 off、adj 整个缓冲区都比（没写到的尾巴也比），E 不能动。
//! - solveLevels：返回值逐个比；回调 fixedOk(k, L)、onGreedy(nDead) 的先后和参数要和记下的一样，返回值照记下的喂。
//! - 另外两样从记录推出来：onGreedy 答 true 时停在那一问、返回 None；不给 onGreedy 时结果和答 false 一样。
//! - 复用缓冲区的 solve_levels_with、to_csr_with：全部调用共用一份缓冲区（上一次留下的东西不能影响这一次），同样逐个比。
use golden::Value;
use plan::levels::{
    solve_levels, solve_levels_with, to_csr, to_csr_with, Csr, LevelInput, LevelScratch,
};
use std::cell::{Cell, RefCell};
use std::path::PathBuf;
use std::sync::OnceLock;

const SCRIPT: &str = "tools/rust/capture-levels.mjs";
const SOLVE: &str = "plan_layout_levels.js_solveLevels";
const TOCSR: &str = "plan_layout_levels.js_toCsr";
const FIXED: &str = "1.fixedOk";
const HOOK: &str = "1.onGreedy";

/// out/rust-golden/calls/levels（没有就 panic，说该跑哪个脚本）
fn root() -> PathBuf {
    golden::require("calls/levels", SCRIPT)
}

/// cases.json 里的一条线：两个函数各抓了几次
struct CaseInfo {
    name: String,
    solve: usize,
    csr: usize,
}

/// cases.json。route() 标准答案的每条线都要在（不在说明抓的是旧的，或者只抓了几条线）
fn case_list() -> Vec<CaseInfo> {
    let f = root().join("cases.json");
    if !f.is_file() {
        panic!("找不到 {}：先在仓库根跑 node {SCRIPT}", f.display());
    }
    let v = golden::load(&f);
    let cases = v
        .get("cases")
        .and_then(Value::as_obj)
        .expect("cases.json：没有 cases");
    let rec = |c: &Value, k: &str| {
        c.at(&format!(".recorded.{k}"))
            .and_then(Value::as_num)
            .unwrap_or_else(|| panic!("cases.json：缺 recorded.{k}")) as usize
    };
    let list: Vec<CaseInfo> = cases
        .iter()
        .map(|(name, c)| CaseInfo {
            name: name.clone(),
            solve: rec(c, "solveLevels"),
            csr: rec(c, "toCsr"),
        })
        .collect();
    for c in golden::route::cases() {
        assert!(
            list.iter().any(|x| x.name == c.name),
            "cases.json 里没有 route() 标准答案的线 {}：重跑 node {SCRIPT}（不带 --cases）",
            c.name
        );
    }
    list
}

/// 一个函数在一条线上的记录，条数要和 cases.json 写的一样
fn records(func: &str, case: &CaseInfo, want: usize) -> Vec<Value> {
    let p = root().join(func).join(format!("{}.jsonl", case.name));
    if want == 0 {
        assert!(
            !p.exists(),
            "{}：cases.json 说没抓到，却有文件",
            p.display()
        );
        return Vec::new();
    }
    let text = std::fs::read_to_string(&p)
        .unwrap_or_else(|e| panic!("读不了 {}：{e}（先在仓库根跑 node {SCRIPT}）", p.display()));
    let recs: Vec<Value> = text
        .lines()
        .enumerate()
        .map(|(k, l)| {
            golden::parse(l).unwrap_or_else(|e| panic!("{} 第 {} 行：{e}", p.display(), k + 1))
        })
        .collect();
    assert_eq!(
        recs.len(),
        want,
        "{}：{} 条，cases.json 写的是 {want}",
        p.display(),
        recs.len()
    );
    recs
}

/// 全部线的 solveLevels 记录（几项测试共用，只读一遍）
fn solve_records() -> &'static [(String, Vec<Value>)] {
    static DATA: OnceLock<Vec<(String, Vec<Value>)>> = OnceLock::new();
    DATA.get_or_init(|| {
        case_list()
            .iter()
            .map(|c| (c.name.clone(), records(SOLVE, c, c.solve)))
            .collect()
    })
}

fn num(v: &Value, what: &str) -> f64 {
    v.as_num()
        .unwrap_or_else(|| panic!("{what}：要数，是 {}", v.kind()))
}

/// 非负整数（段号、个数、层）
fn uint(v: &Value, what: &str) -> usize {
    let x = num(v, what);
    assert!(
        x >= 0.0 && x.fract() == 0.0 && x < 4294967296.0,
        "{what}：{x} 不是非负整数"
    );
    x as usize
}

/// Int32Array 读成 u32（元素都是段号、偏移，不会是负的）
fn typed_u32(v: &Value, what: &str) -> Vec<u32> {
    match v {
        Value::Typed(kind, xs) if kind == "Int32Array" => xs
            .iter()
            .map(|&x| {
                assert!(
                    x >= 0.0 && x.fract() == 0.0 && x <= i32::MAX as f64,
                    "{what}：元素 {x} 不是非负整数"
                );
                x as u32
            })
            .collect(),
        _ => panic!("{what}：要 Int32Array，是 {}", v.kind()),
    }
}

/// {off, adj}
fn csr_of(v: &Value, what: &str) -> (Vec<u32>, Vec<u32>) {
    let o = v
        .as_obj()
        .unwrap_or_else(|| panic!("{what}：要 {{off, adj}}"));
    assert_eq!(
        o.keys().map(String::as_str).collect::<Vec<_>>(),
        ["off", "adj"],
        "{what}：键不对"
    );
    (
        typed_u32(&o["off"], &format!("{what}.off")),
        typed_u32(&o["adj"], &format!("{what}.adj")),
    )
}

/// solveLevels 一次调用的参数
struct SolveIn {
    n: usize,
    len: Vec<u32>,
    neq: (Vec<u32>, Vec<u32>),
    above: (Vec<u32>, Vec<u32>),
    bad: Vec<bool>,
    max_level: i32,
    top: i32,
    /// onGreedy 给了没有（JS 是函数还是 null）
    hook: bool,
}

impl SolveIn {
    fn read(inp: &Value) -> SolveIn {
        let a = inp.as_arr().expect("in 要是数组");
        assert_eq!(a.len(), 2, "solveLevels 的参数要 2 个");
        let o = a[1].as_obj().expect("第 2 个参数要是对象");
        let keys: Vec<&str> = o.keys().map(String::as_str).collect();
        assert_eq!(
            keys,
            ["len", "neq", "above", "bad", "fixedOk", "maxLevel", "top", "onGreedy", "hookCtx"],
            "参数的键不对"
        );
        assert!(matches!(&o["fixedOk"], Value::Fn(_)), "fixedOk 要是函数");
        assert!(
            matches!(&o["hookCtx"], Value::Fn(s) if s == "skipped"),
            "hookCtx 抓的时候要跳过"
        );
        let hook = match &o["onGreedy"] {
            Value::Fn(_) => true,
            Value::Null => false,
            v => panic!("onGreedy 要是函数或 null，是 {}", v.kind()),
        };
        let n = uint(&a[0], "n");
        let len: Vec<u32> = o["len"]
            .as_arr()
            .expect("len 要是数组")
            .iter()
            .map(|x| uint(x, "len") as u32)
            .collect();
        let bad: Vec<bool> = o["bad"]
            .as_arr()
            .expect("bad 要是数组")
            .iter()
            .map(|x| x.as_bool().expect("bad 要是布尔"))
            .collect();
        assert!(len.len() == n && bad.len() == n, "len、bad 要 n 个");
        SolveIn {
            n,
            len,
            neq: csr_of(&o["neq"], "neq"),
            above: csr_of(&o["above"], "above"),
            bad,
            max_level: uint(&o["maxLevel"], "maxLevel") as i32,
            top: uint(&o["top"], "top") as i32,
            hook,
        }
    }
    fn input(&self) -> LevelInput<'_> {
        LevelInput {
            len: &self.len,
            neq: Csr {
                off: &self.neq.0,
                adj: &self.neq.1,
            },
            above: Csr {
                off: &self.above.0,
                adj: &self.above.1,
            },
            bad: &self.bad,
            max_level: self.max_level,
            top: self.top,
        }
    }
}

/// onGreedy 怎么答
#[derive(Clone, Copy, PartialEq)]
enum Hook {
    /// 照记下的答
    Recorded,
    /// 不给 onGreedy（记录里的那一问跳过）
    Absent,
    /// 不管记下的是什么，一律答 true
    Reject,
}

/// 回放的结果：返回值、用掉了几个回调、第一处对不上
struct Replayed {
    out: Option<Vec<i32>>,
    used: usize,
    err: Option<String>,
}

/// 回放一次：Rust 每调一次回调，就和记录里的下一个比名字、参数，返回值照记下的喂（对不上时记下第一处，答 false 接着跑）。
/// sc 给了时用 solve_levels_with（复用那份缓冲区），不然 solve_levels
fn replay(s: &SolveIn, cbs: &[Value], hook: Hook) -> Replayed {
    replay_in(None, s, cbs, hook)
}

fn replay_in(sc: Option<&mut LevelScratch>, s: &SolveIn, cbs: &[Value], hook: Hook) -> Replayed {
    let cbs: Vec<&Value> = cbs
        .iter()
        .filter(|c| hook != Hook::Absent || c.get("name").and_then(Value::as_str) != Some(HOOK))
        .collect();
    let at = Cell::new(0usize);
    let err: RefCell<Option<String>> = RefCell::new(None);
    // 记录里的下一个要是 name(args)，返回它的 ret
    let next = |name: &str, args: &[Value]| -> bool {
        let k = at.get();
        at.set(k + 1);
        let got = || {
            format!(
                "{name}({})",
                args.iter()
                    .map(golden::to_text)
                    .collect::<Vec<_>>()
                    .join(", ")
            )
        };
        match cbs.get(k) {
            Some(cb)
                if cb.get("name").and_then(Value::as_str) == Some(name)
                    && cb.get("args").and_then(Value::as_arr) == Some(args) =>
            {
                cb.get("ret").and_then(Value::as_bool).unwrap_or_else(|| {
                    panic!("第 {k} 个回调的返回值不是布尔：{}", golden::to_text(cb))
                })
            }
            want => {
                err.borrow_mut().get_or_insert_with(|| {
                    format!(
                        "第 {k} 个回调：Rust 调 {}，JS 记的是 {}",
                        got(),
                        want.map(|c| golden::to_text(c))
                            .unwrap_or("（没有了）".into())
                    )
                });
                false
            }
        }
    };
    let fixed_ok = |k: usize, l: i32| next(FIXED, &[Value::Num(k as f64), Value::Num(l as f64)]);
    // 抓的时候 hookCtx 换成了 null（capture-levels.mjs 的说明 1）
    let mut on_greedy = |nd: usize| {
        let r = next(HOOK, &[Value::Null, Value::Num(nd as f64)]);
        hook == Hook::Reject || r
    };
    let on: Option<&mut dyn FnMut(usize) -> bool> = if s.hook && hook != Hook::Absent {
        Some(&mut on_greedy)
    } else {
        None
    };
    let out = match sc {
        Some(sc) => solve_levels_with(sc, s.n, &s.input(), fixed_ok, on).map(<[i32]>::to_vec),
        None => solve_levels(s.n, &s.input(), fixed_ok, on),
    };
    let used = at.get();
    if used < cbs.len() && hook != Hook::Reject {
        err.borrow_mut()
            .get_or_insert_with(|| format!("JS 调了 {} 次回调，Rust 只调了 {used} 次", cbs.len()));
    }
    Replayed {
        out,
        used,
        err: err.into_inner(),
    }
}

/// Rust 的返回值写成 Value（JS 返回数组或 null）
fn out_value(out: &Option<Vec<i32>>) -> Value {
    match out {
        Some(v) => Value::Arr(v.iter().map(|&x| Value::Num(x as f64)).collect()),
        None => Value::Null,
    }
}

/// 对不上的记下来（只留前几条），最后一起报
#[derive(Default)]
struct Tally {
    calls: usize,
    bad: usize,
    first: Vec<String>,
}

impl Tally {
    fn check(&mut self, ok: bool, msg: impl FnOnce() -> String) {
        self.calls += 1;
        if !ok {
            self.bad += 1;
            if self.first.len() < 10 {
                self.first.push(msg());
            }
        }
    }
    fn finish(self, what: &str) {
        assert!(
            self.calls > 0,
            "{what}：一次调用都没有（先跑 node {SCRIPT}）"
        );
        assert!(
            self.bad == 0,
            "{what}：{} 次调用里 {} 次和 JS 不一样：\n  {}",
            self.calls,
            self.bad,
            self.first.join("\n  ")
        );
        eprintln!("{what}：{} 次调用，0 处不一样", self.calls);
    }
}

#[test]
fn to_csr_same_as_js() {
    to_csr_check(None);
}

/// to_csr_with：全部调用共用一份标记表（开头先塞满不相干的数）
#[test]
fn to_csr_with_reused_mark() {
    let mut mark = vec![7u32; 4096];
    to_csr_check(Some(&mut mark));
}

fn to_csr_check(mut mark: Option<&mut Vec<u32>>) {
    let mut t = Tally::default();
    for c in case_list() {
        let mut calls = 0;
        for (k, r) in records(TOCSR, &c, c.csr).iter().enumerate() {
            let inp = r.get("in").and_then(Value::as_arr).expect("in 要是数组");
            assert_eq!(inp.len(), 5, "toCsr 的参数要 5 个");
            assert!(
                matches!(r.get("out"), Some(Value::Undef)),
                "{} 第 {k} 次：toCsr 没有返回值",
                c.name
            );
            let n = uint(&inp[0], "n");
            let e = typed_u32(&inp[1], "E");
            let m = uint(&inp[2], "m");
            let mut off = typed_u32(&inp[3], "off");
            let mut adj = typed_u32(&inp[4], "adj");
            match mark.as_deref_mut() {
                Some(mark) => to_csr_with(mark, n, &e, m, &mut off, &mut adj),
                None => to_csr(n, &e, m, &mut off, &mut adj),
            }
            // 没有 after 时参数没变（off、adj 本来就是这个结果）
            let after = r.get("after").and_then(Value::as_arr).unwrap_or(inp);
            let got = [
                inp[0].clone(),
                inp[1].clone(),
                inp[2].clone(),
                typed_value(&off),
                typed_value(&adj),
            ];
            let d = golden::diff(
                &Value::Arr(after.to_vec()),
                &Value::Arr(got.to_vec()),
                &golden::Opts::default(),
            );
            t.check(d.same(), || {
                format!("{} 第 {k} 次（n {n}，m {m}）：{}", c.name, d.text())
            });
            calls += 1;
        }
        eprintln!("  {:9} toCsr {calls} 次", c.name);
    }
    t.finish("toCsr");
}

/// u32 写回 Int32Array 的样子
fn typed_value(xs: &[u32]) -> Value {
    Value::Typed("Int32Array".into(), xs.iter().map(|&x| x as f64).collect())
}

#[test]
fn solve_levels_same_as_js() {
    solve_check(None);
}

/// solve_levels_with：全部线、全部调用共用一份缓冲区；带 onGreedy 的调用先按「答 true」跑一遍（中途返回 None 时缓冲区也要还回去），
/// 再照记录跑、和 JS 比
#[test]
fn solve_levels_with_reused_scratch() {
    let mut sc = LevelScratch::default();
    solve_check(Some(&mut sc));
}

fn solve_check(mut sc: Option<&mut LevelScratch>) {
    let mut t = Tally::default();
    for (name, recs) in solve_records() {
        let mut ncb = 0;
        for (k, r) in recs.iter().enumerate() {
            assert!(
                r.get("after").is_none(),
                "{name} 第 {k} 次：JS 改了参数（solveLevels 不该改）"
            );
            assert!(r.get("threw").is_none(), "{name} 第 {k} 次：JS 抛错了");
            let s = SolveIn::read(r.get("in").expect("没有 in"));
            let cbs = r.get("cb").and_then(Value::as_arr).unwrap_or(&[]);
            let want = r.get("out").expect("没有 out");
            if let Some(sc) = sc.as_deref_mut() {
                if s.hook {
                    let got = replay_in(Some(sc), &s, cbs, Hook::Reject);
                    t.check(got.out.is_none() && got.err.is_none(), || {
                        format!(
                            "{name} 第 {k} 次：onGreedy 答 true 时要返回 None（{}）",
                            got.err.clone().unwrap_or_default()
                        )
                    });
                }
            }
            let got = replay_in(sc.as_deref_mut(), &s, cbs, Hook::Recorded);
            let d = golden::diff(want, &out_value(&got.out), &golden::Opts::default());
            t.check(got.err.is_none() && d.same(), || {
                format!(
                    "{name} 第 {k} 次（n {}）：{}{}",
                    s.n,
                    got.err.clone().unwrap_or_default(),
                    if d.same() {
                        String::new()
                    } else {
                        format!(" 返回值 {}", d.text())
                    }
                )
            });
            ncb += cbs.len();
        }
        eprintln!("  {name:9} solveLevels {} 次，回调 {ncb} 个", recs.len());
    }
    t.finish("solveLevels");
}

/// onGreedy 答 true：JS 在那一问返回 null。拿每次带 onGreedy 的调用，回调照记录喂到那一问为止，然后答 true
#[test]
fn solve_levels_reject_stops_at_hook() {
    let mut t = Tally::default();
    for (name, recs) in solve_records() {
        for (k, r) in recs.iter().enumerate() {
            let s = SolveIn::read(r.get("in").expect("没有 in"));
            let cbs = r.get("cb").and_then(Value::as_arr).unwrap_or(&[]);
            let Some(at) = cbs
                .iter()
                .position(|c| c.get("name").and_then(Value::as_str) == Some(HOOK))
            else {
                continue;
            };
            let got = replay(&s, cbs, Hook::Reject);
            t.check(
                got.err.is_none() && got.out.is_none() && got.used == at + 1,
                || {
                    format!(
                        "{name} 第 {k} 次：返回 {}，用了 {} 个回调（要 None、{}）{}",
                        golden::to_text(&out_value(&got.out)),
                        got.used,
                        at + 1,
                        got.err.clone().unwrap_or_default()
                    )
                },
            );
        }
    }
    t.finish("onGreedy 答 true");
}

/// 不给 onGreedy：和 onGreedy 答 false 的结果一样（那一问只读）
#[test]
fn solve_levels_without_hook() {
    let mut t = Tally::default();
    for (name, recs) in solve_records() {
        for (k, r) in recs.iter().enumerate() {
            let s = SolveIn::read(r.get("in").expect("没有 in"));
            let cbs = r.get("cb").and_then(Value::as_arr).unwrap_or(&[]);
            let said = cbs
                .iter()
                .find(|c| c.get("name").and_then(Value::as_str) == Some(HOOK));
            if !s.hook || said.and_then(|c| c.get("ret")).and_then(Value::as_bool) != Some(false) {
                continue;
            }
            let want = r.get("out").expect("没有 out");
            let got = replay(&s, cbs, Hook::Absent);
            let d = golden::diff(want, &out_value(&got.out), &golden::Opts::default());
            t.check(got.err.is_none() && d.same(), || {
                format!(
                    "{name} 第 {k} 次：{}{}",
                    got.err.clone().unwrap_or_default(),
                    d.text()
                )
            });
        }
    }
    t.finish("不给 onGreedy");
}
