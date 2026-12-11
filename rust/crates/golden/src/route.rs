//! tools/rust/dump-route.mjs 导的 route() 标准答案（`out/rust-golden/route/`）。目录：
//! - `manifest.json`：每条线 {extra, base, variant, statesTotal, dumped, hash, benchHash}；`route-defaults.json`：route.js 的 DEFAULTS
//! - `<线>/calc-input.json`、`calc.json`、`graph.json`
//! - `<线>/route-options.json`（给 route() 的，earlySorters 钉成 false）、`route-opt.json`（route() 里合好的）
//! - `<线>/states.json`：全部排法；`bench.json`：{hash, tuples}，每个排法 bench.mjs 哈希的那组数
//! - `<线>/route/NNN.json`：前几个排法各一份 {state, layout, floors, floorsEarly}（floors 是带永远不拒的 rejectFloor 时依次被问到的下限，
//!   floorsEarly 是 earlySorters 为 true 时的）
use crate::value::Value;
use std::path::{Path, PathBuf};

/// 导这份标准答案的脚本
pub const SCRIPT: &str = "tools/rust/dump-route.mjs";

/// `out/rust-golden/route`（没有就 panic，说该跑哪个脚本）
pub fn dir() -> PathBuf {
    crate::require("route", SCRIPT)
}

/// 一条线
#[derive(Clone, Debug)]
pub struct Case {
    pub name: String,
    pub dir: PathBuf,
    /// 补充线（换了选项或产物，只为多碰几种字段；不在 bench.mjs 的哈希里）
    pub extra: bool,
    /// 全部排法几个（states.json、bench.json 的条数）
    pub states_total: usize,
    /// 写了整份结果的排法几个（route/ 下的文件数）
    pub dumped: usize,
    /// 全部排法的 bench 哈希（前 12 位十六进制）
    pub hash: String,
    /// bench.mjs 开头写的哈希（补充线没有）
    pub bench_hash: Option<String>,
}

impl Case {
    pub fn file(&self, name: &str) -> PathBuf {
        self.dir.join(name)
    }
    /// route/NNN.json，按排法的先后
    pub fn route_files(&self) -> Vec<PathBuf> {
        let files = crate::json_files(&self.dir.join("route"));
        assert_eq!(
            files.len(),
            self.dumped,
            "{}：route/ 下有 {} 个文件，清单写的是 {}",
            self.name,
            files.len(),
            self.dumped
        );
        files
    }
}

/// 清单里的全部线（先样本线，后补充线，各照清单的先后）
pub fn cases() -> Vec<Case> {
    cases_in(&dir())
}

pub fn cases_in(root: &Path) -> Vec<Case> {
    let m = crate::load(&root.join("manifest.json"));
    let list = m
        .get("cases")
        .and_then(Value::as_obj)
        .unwrap_or_else(|| panic!("{}：清单里没有 cases", root.display()));
    let num = |c: &Value, k: &str| {
        c.get(k)
            .and_then(Value::as_num)
            .unwrap_or_else(|| panic!("清单：缺 {k}")) as usize
    };
    let mut out: Vec<Case> = list
        .iter()
        .map(|(name, c)| Case {
            name: name.clone(),
            dir: root.join(name),
            extra: c.get("extra").and_then(Value::as_bool).unwrap_or(false),
            states_total: num(c, "statesTotal"),
            dumped: num(c, "dumped"),
            hash: c
                .get("hash")
                .and_then(Value::as_str)
                .unwrap_or_default()
                .to_string(),
            bench_hash: c
                .get("benchHash")
                .and_then(Value::as_str)
                .map(str::to_string),
        })
        .collect();
    out.sort_by_key(|c| c.extra);
    out
}
