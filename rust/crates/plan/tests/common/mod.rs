//! 读 JS 导出的调用记录（out/rust-golden/calls/misc/），逐位比。两份：
//! - route/<函数>/<线>.jsonl：tools/rust/capture-misc.mjs 在 route() 里抓的真实调用（capture-lib 的格式），graphs/<线>.json 是那条线的 graph；
//! - direct/<函数>.jsonl：tools/rust/dump-misc.mjs 的密集直接调用，读布局的那几个带 file（out/rust-golden/route 下的相对路径）。
//!
//! 找不到数据时报该跑哪个脚本，不悄悄算通过。
#![allow(dead_code)]

use std::collections::BTreeMap;
use std::path::PathBuf;

use golden::{Opts, Value};
use model::conv::{Cx, FromV};
use model::dump::CaseData;
use model::graph::Graph;
use model::layout::Layout;

pub const CAPTURE: &str = "tools/rust/capture-misc.mjs";
pub const DIRECT: &str = "tools/rust/dump-misc.mjs";

fn read_lines(path: &PathBuf, script: &str) -> Vec<Value> {
    let text = std::fs::read_to_string(path).unwrap_or_else(|e| {
        panic!(
            "读不了 {}（{e}）：先在仓库根跑 node {script}",
            path.display()
        )
    });
    text.lines()
        .enumerate()
        .map(|(n, l)| {
            golden::parse(l).unwrap_or_else(|e| panic!("{} 第 {} 行：{e}", path.display(), n + 1))
        })
        .collect()
}

/// route() 里抓的某个函数（目录名照 capture-lib：plan_power.js_powerBands 这种），按线名排：[(线, 这条线的调用)]
pub fn route_calls(fn_dir: &str) -> Vec<(String, Vec<Value>)> {
    let dir = golden::require("calls/misc/route", CAPTURE).join(fn_dir);
    let mut files: Vec<PathBuf> = std::fs::read_dir(&dir)
        .unwrap_or_else(|e| panic!("读不了 {}（{e}）：重跑 node {CAPTURE}", dir.display()))
        .map(|e| e.expect("目录项").path())
        .filter(|p| p.extension().is_some_and(|x| x == "jsonl"))
        .collect();
    files.sort();
    files
        .iter()
        .map(|p| {
            let case = p
                .file_stem()
                .and_then(|s| s.to_str())
                .expect("线名")
                .to_string();
            (case, read_lines(p, CAPTURE))
        })
        .collect()
}

/// 这条线的 graph（capture-misc.mjs 写的 graphs/<线>.json）
pub fn route_graph(case: &str) -> Graph {
    let p = golden::require("calls/misc/route", CAPTURE)
        .join("graphs")
        .join(format!("{case}.json"));
    Graph::from_v(&golden::load(&p), &Cx::default())
        .unwrap_or_else(|e| panic!("{}：{e}", p.display()))
}

/// 直接调的某个函数
pub fn direct_calls(name: &str) -> Vec<Value> {
    read_lines(
        &golden::require("calls/misc/direct", DIRECT).join(format!("{name}.jsonl")),
        DIRECT,
    )
}

/// dump-misc.mjs 写的常数和各模块的导出名
pub fn consts() -> Value {
    golden::load(&golden::require("calls/misc/direct", DIRECT).join("consts.json"))
}

/// JS 模块的导出名（consts.json 的 exports）
pub fn exports(module: &str) -> Vec<String> {
    consts()
        .get("exports")
        .and_then(|e| e.get(module))
        .and_then(Value::as_arr)
        .unwrap_or_else(|| panic!("consts.json 里没有 {module} 的导出：重跑 {DIRECT}"))
        .iter()
        .map(|v| v.as_str().expect("导出名").to_string())
        .collect()
}

/// 一次调用的第 k 个参数（没给的是 undefined）
pub fn arg(v: &Value, k: usize) -> &Value {
    static UNDEF: Value = Value::Undef;
    v.get("in")
        .and_then(Value::as_arr)
        .and_then(|a| a.get(k))
        .unwrap_or(&UNDEF)
}

/// 调用以后的第 k 个参数（没改就是调用时的）
pub fn after(v: &Value, k: usize) -> &Value {
    v.get("after")
        .and_then(Value::as_arr)
        .and_then(|a| a.get(k))
        .unwrap_or_else(|| arg(v, k))
}

pub fn out(v: &Value) -> &Value {
    if let Some(t) = v.get("threw") {
        panic!(
            "JS 这次抛错了（{}），测试没写抛错的比法",
            golden::to_text(t)
        );
    }
    v.get("out").expect("记录里没有 out")
}

/// 按 model 的类型读
pub fn read<T: FromV>(v: &Value, cx: &Cx, what: &str) -> T {
    T::from_v(v, cx).unwrap_or_else(|e| panic!("{what} 读不成 model：{e}"))
}

pub fn num(v: &Value) -> f64 {
    v.as_num()
        .unwrap_or_else(|| panic!("要数，实际是 {}", golden::to_text(v)))
}

/// JS 的 null、undefined 是 None
pub fn opt_num(v: &Value) -> Option<f64> {
    match v {
        Value::Undef | Value::Null => None,
        _ => Some(num(v)),
    }
}

pub fn nums(xs: impl IntoIterator<Item = f64>) -> Value {
    Value::Arr(xs.into_iter().map(Value::Num).collect())
}

/// 记录（比的时候不看键的先后）
pub fn rec<'a>(kv: impl IntoIterator<Item = (&'a str, Value)>) -> Value {
    Value::Rec(kv.into_iter().map(|(k, v)| (k.to_string(), v)).collect())
}

/// 一个函数的对拍计数：比了几次、几次不一样、前几处差
#[derive(Default)]
pub struct Tally {
    pub n: usize,
    pub nbad: usize,
    pub bad: Vec<String>,
}

impl Tally {
    /// 比一次（数逐位，记录不比键的先后）；label 只在不一样时才拼
    pub fn check(&mut self, label: impl FnOnce() -> String, want: &Value, got: &Value) {
        self.n += 1;
        let r = golden::diff(want, got, &Opts::default().max(3));
        if !r.same() {
            self.nbad += 1;
            if self.bad.len() < 8 {
                self.bad.push(format!("{}：{}", label(), r.text()));
            }
        }
    }
    /// 报数；不一样或者比得太少就失败
    pub fn finish(&self, what: &str, min: usize, script: &str) {
        assert!(
            self.n >= min,
            "{what} 只比了 {} 次（至少 {min}）：重跑 node {script}",
            self.n
        );
        assert!(
            self.nbad == 0,
            "{what} 和 JS 不一样：{} 次里 {} 次\n{}",
            self.n,
            self.nbad,
            self.bad.join("\n")
        );
        eprintln!("{what}：{} 次逐位一样", self.n);
    }
}

/// route() 标准答案里的布局（dump-misc.mjs 的 file 指的那些），一份读一次
#[derive(Default)]
pub struct Layouts {
    cases: BTreeMap<String, golden::route::Case>,
    data: BTreeMap<String, CaseData>,
    docs: BTreeMap<String, Layout>,
}

impl Layouts {
    pub fn new() -> Self {
        Layouts {
            cases: golden::route::cases()
                .into_iter()
                .map(|c| (c.name.clone(), c))
                .collect(),
            ..Default::default()
        }
    }
    /// file（"gm30t/route/000.json"）那份布局和它那条线的 graph
    pub fn get(&mut self, file: &str) -> (&Graph, &Layout) {
        let name = file.split('/').next().expect("线名").to_string();
        if !self.data.contains_key(&name) {
            let case = self.cases.get(&name).unwrap_or_else(|| {
                panic!("route 标准答案里没有 {name}：重跑 dump-route.mjs 再跑 {DIRECT}")
            });
            self.data.insert(name.clone(), CaseData::load(case));
        }
        let cd = &self.data[&name];
        if !self.docs.contains_key(file) {
            let doc = cd.route_doc(&golden::route::dir().join(file));
            self.docs.insert(file.to_string(), doc.layout);
        }
        (&cd.graph, &self.docs[file])
    }
}

/// 一次调用的 file（读布局的那几个）
pub fn file(v: &Value) -> &str {
    v.get("file")
        .and_then(Value::as_str)
        .expect("记录里没有 file")
}
