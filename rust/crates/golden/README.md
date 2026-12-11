# golden：JS 导出的标准答案

读 JS 导出的标准 JSON、原样写回、逐位比、报差在哪。格式见 `FORMAT.md`。

## 有什么

- `golden::parse`、`golden::load`：读成 `Value`（标签认出来：undefined、-0、NaN、Map、Set、类型数组、组引用、函数）。
- `golden::to_text`：写回去，和 `tools/rust/cjson.mjs` 一字不差（数照 JS 的写法，`golden::js_num`）。
- `golden::diff`、`golden::assert_same`：逐位比，报前几处差的路径；可以给忽略表。
- `golden::dir()`：标准答案的根目录，环境变量 `DSP_GOLDEN`，没设时用仓库根的 `out/rust-golden`。
- `golden::require(名字, 脚本)`：找不到就 panic，说该跑哪个脚本。测试不能因为没数据悄悄算通过。
- `golden::route`：`tools/rust/dump-route.mjs` 导的那份（目录、清单、每条线的文件）。

## 怎么验的

- `tests/format.rs`：数的写法对 node 量的 33 个值（含 -0、1e21、5e-324、最大的数）；标签读写；比的规矩；找不到数据时报脚本名。
- `tests/files.rs`：`out/rust-golden/route/` 下 483 个文件（92 MB）读进来再写回去一字不差；清单里 7 条样本线的哈希和 `tools/perf/bench.mjs` 开头写的一样。

## 跑

```bash
node tools/rust/dump-route.mjs          # 在仓库根，约 10 秒，写 out/rust-golden/route/
cd rust && cargo test -p golden
```

仓库放在带方括号的路径里时，`members = ["crates/*"]` 会被 cargo 当通配符展开失败，所以 `rust/Cargo.toml` 的 members 逐个列出。
