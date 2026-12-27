# model：规划器核心的数据结构

calc、graph、搜索状态、route() 的选项、route() 出的搜索布局，和 JS 导出的标准答案（`golden::Value`）互转。
字段的意思、谁写谁读见 `out/rust-port-1210/contracts.md`；后处理（接站、供电、附件）加的字段还没有。

## 有什么

| 文件 | 类型 | JS |
| --- | --- | --- |
| `calc.rs` | `CalcInput`、`Calc`（`Unit`、`Flow`……） | `calc/calculator.js` 的输入和结果 |
| `graph.rs` | `Graph`（`Group`、`ItemFlow`） | `plan/graph.js` |
| `state.rs` | `SearchState`、`Block` | `plan/place.js` 的排法 |
| `options.rs` | `RouteOptions`（调用方给的）、`Opt`（合好的，`Opt::default()` 就是 DEFAULTS）、`PenaltyTable`、`RouteHooks`（rejectFloor） | `plan/route.js` 的 DEFAULTS |
| `layout.rs` | `Layout`（`Pos`、`Channel`、`Segment`、`Leg`、`Port`、`Chain`、`Sorter`、`Penalty`、`PowerPlan`、`Station`、`LabGap`……）、`RouteOutcome` | `layout/score.js` 拼的结果 |
| `bench.rs` | `BenchTuple`：`tools/perf/bench.mjs` 哈希的那组数，`BenchTuple::of(&layout)` | |
| `dump.rs` | 按这些类型读标准答案（`CaseData`、`RouteDoc`） | |

## 规矩

- 读写：`FromV` / `ToV`，记录用 `record!` 宏定义（字段写 `名字: 类型 = 方式 "JS 的键"`）。不认识的键报错，不悄悄丢。
- 三种「没有」分开：没有这个键是 `opt`（`Option`），值是 null 是 `nul`，值是 undefined 是 `und`（只有 `Group.colliderShift`）。
- 数：一律 `f64`。只有下标用整数（`u32`，有 -1 占位的用 `i32`：段号、高架段号、行号、通道号、站号、槽号、块里第几台）。
- 编号：`ItemKey`（graph.items 的键，副产物带偏移）和 `RealItem`（真物品号）分开；`GroupIdx` 是组在 graph.groups 里的下标（JS 里 `pos` 的 `g` 是组对象本身）。读写布局要 graph：`Layout::from_v(v, &graph.cx())`。
- 先后：JS 的 Map 用 `IndexMap`（pos、sides、graph.items）；JS 对象当字典用的用 `Dict`（pads、blocks、slots、slotPos、sorterLengths），插入时照 JS 的规矩排（像下标的键按数排在前）。结构体写出来是 `Value::Rec`，比的时候不看键的先后。
- 高架段 `Leg` 是公共字段加 `LegKind::{In, Link, Out}`，各种类的字段不同；`leg.to()`、`leg.py()`、`leg.direct()` 这些照 JS 按字段名读。
- 结构体的 `==` 是 Rust 的（f64 按值比，-0 等于 0；IndexMap 不比先后），只能当粗查。和 JS 对拍一律写成 Value 用 `golden::diff`。

## 怎么验的

`tests/roundtrip.rs`：`out/rust-golden/route/` 的 15 条线（7 条样本线 + 8 条补充线：配电站挖空位、快速评估、不用原地升降、宽通道、物流站靠左侧、研究站夹带两条、纬度区）全部文件读成 model 再写回去，和读进来的一样（数逐位，Map、Dict、数组比先后）：

- 481 个文件，其中 434 个连文字都一字不差；
- 376 份 route() 结果；剩下的只差在 87 段高架的键的先后（JS 按代码路径加键，比如 `broken` 在 `level` 前后都有），测试会列出来；
- 4296 组 bench 数，前几个排法从布局取出来的和 bench.json 一样；
- `RouteOptions::resolve()` 和 JS 合好的 opt 一样，`Opt::default()` 和 JS 的 DEFAULTS 一样（键的先后也一样）。

`tests/rules.rs`：Dict 的键照 JS 排、不认识的键和缺键报错、undefined / null / 没有分得开、往返的比较真能抓到改一点点（一个格子差 1e-12、0 换 -0、多一个键、Map 和 Dict 换先后、组引用换组）。

## 给移 route() 的人

- 布局的字段注释里写了是 route() 哪一步写的（R1 positions → R2 belts → R3 tracks → R4 ports → R5 elevation → R6 score）。这些步骤读写同一个上下文 c，Rust 的上下文直接用这里的 `Pos`、`Segment`、`Leg`……，最后拼成 `Layout`。
  中间那几步的样子（比如 R2 出来的 leg 还没有 `py`、`cells`）标准答案里没有，要逐步对拍得另抓（照 `rust/README.md` 规矩 2 打补丁的副本）。
- 对拍：`golden::assert_same(&标准答案, &layout.to_v(&graph.cx()), &Opts::default(), "…")`。全部 600 个排法比 `BenchTuple::of`。
- 标准答案的 `earlySorters` 钉成 false（不给 rejectFloor 时提前排不排分拣器结果一样，导出时核过）。`floors` 是带一个永远不拒的 rejectFloor 时依次被问到的下限，`floorsEarly` 是 earlySorters 为 true 时的，移提前拒绝时对它。
- route() 返回 `RouteOutcome::{Rejected, Done}`；rejectFloor 不是选项字段，是 `RouteHooks`。

## 跑

```bash
node tools/rust/dump-route.mjs          # 在仓库根，约 10 秒
cd rust && cargo test -p model          # 调试版约 15 秒
```

路径里有方括号时 cargo 展开不了 `members = ["crates/*"]`，见 `crates/golden/README.md`。
