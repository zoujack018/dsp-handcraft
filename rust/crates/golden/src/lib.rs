//! JS 导出的标准答案（`out/rust-golden/`）：读标准 JSON、原样写回、逐位比、报差在哪。
//! 格式见 FORMAT.md（JS 那头是 tools/rust/cjson.mjs），用法和验证见 README.md
pub mod diff;
pub mod fast;
pub mod path;
pub mod read;
pub mod route;
pub mod value;
pub mod write;

pub use diff::{assert_same, diff, Opts, Report};
pub use read::{load, parse};
pub use value::Value;
pub use write::{js_num, to_text};

use std::path::{Path, PathBuf};

/// 标准答案的根目录：环境变量 DSP_GOLDEN，没设时用仓库根的 out/rust-golden（仓库根 = 这个 crate 往上三层）
pub fn dir() -> PathBuf {
    match std::env::var_os("DSP_GOLDEN") {
        Some(p) => PathBuf::from(p),
        None => Path::new(env!("CARGO_MANIFEST_DIR"))
            .ancestors()
            .nth(3)
            .expect("crate 在 rust/crates/ 下")
            .join("out/rust-golden"),
    }
}

/// 某一份标准答案的目录（比如 "route"）。没有就 panic，说清楚该跑哪个脚本：测试不能因为没数据悄悄算通过
pub fn require(name: &str, script: &str) -> PathBuf {
    let d = dir().join(name);
    if !d.is_dir() {
        panic!("找不到标准答案 {}：先在仓库根跑 node {script}（或者设环境变量 DSP_GOLDEN 指到已有的标准答案目录）", d.display());
    }
    d
}

/// 目录下（含子目录）所有 .json 文件，按路径排好
pub fn json_files(dir: &Path) -> Vec<PathBuf> {
    let mut out = Vec::new();
    let mut todo = vec![dir.to_path_buf()];
    while let Some(d) = todo.pop() {
        for e in std::fs::read_dir(&d).unwrap_or_else(|e| panic!("读不了目录 {}：{e}", d.display()))
        {
            let p = e.expect("目录项").path();
            if p.is_dir() {
                todo.push(p);
            } else if p.extension().is_some_and(|x| x == "json") {
                out.push(p);
            }
        }
    }
    out.sort();
    out
}
