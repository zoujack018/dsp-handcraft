# data：游戏数据和游戏规则

`src/gamedata.js` 和 `src/rules/*.js` 的 Rust 版，和 JS 逐位一样。物品和配方用 `include_str!` 读 `data/Vanilla.json`。建造盒、占地和生产档位分别在 `data/BuildingBoxes.json` 和 `data/ProductionTiers.json`。JS 直接引入，Rust 的 build.rs 用已有的 serde、serde_json 生成静态数组，改 JSON 后 Cargo 会重建。坐标和依据见 `data/BuildingBoxes.md`。分拣器余量单列在 `data/SorterHeadroom.json`，请用带小数点的 JSON 数字，方便不依赖 data 的 model 也能直接 `include!`。

## 怎么用

- 物品、配方在 `GameData` 里：`GameData::vanilla()` 建一份（release 约 0.5 ms，建好可以 `Arc` 共用），`add_game_data(&GameDefs)` 补计算器带来的（同 JS 的 addGameData，改的是这一份，没有全局状态）。
  方法：`item` / `item_by_name`、`recipe` / `recipe_by_name`、`items()` / `recipes()`（登记顺序）、`recipes_producing`、`default_recipe`、`recipe_choices`、`raw_item_ids`、`factory(id, Latitude, Option<LatZoneKey>) -> &Factory`（78 种几何预先算好）。
- 不看物品表的是自由函数，名字照 JS 改成蛇形：`station_span`、`power_apart`、`substation_pad`、`slot_point`、`lat_zone`、`widest_ew`、`body_cells`……规则在 `data::rules::{belts, coater, geometry, piler, power, sorter, station}`。
- 类型：JS 的数一律 f64；物品编号 `ItemId`，生产图里带副产物偏移的键 `ItemKey`（`real()` = realItem、`base()` = baseItem、`ItemKey::byproduct(id, k)`），配方 `RecipeId`；槽位、等级用 u32。JS 里 undefined 的地方是 `Option`。
- 组对象 g（powerHugs、substationPad、zonePowerPad 读的）是 `GroupGeo`：`GroupGeo::graph_group(f, levels, lat_ew)` 同 graph.js 的组，`GroupGeo::raw_factory(f)` 同直接拿 factory() 的结果当 g。
- 抛错的函数返回 `Result<_, DataError>`，`Display` 和 JS 的报错一字不差。

## 对拍

```bash
node tools/rust/dump-data.mjs        # 导到 out/rust-golden/data（几秒）
cd rust && cargo test -p data        # 约 2 秒
```

`tools/rust/dump-data.mjs` 导出：常数和整表（含 ITEMS、RECIPES、GAME_BOXES）、函数在密集输入上的调用（全部物品、配方、工厂 × 两种纬度 × 四个纬度区、东西格宽和坐标网格、偏航角、z 网格……）、addGameData 6 组场景 20 步（每步之后整份表的样子），和 gamedata 用到的每个 cos / sin 参数及 V8 的结果（trig.json）。
测试逐位比（数比 f64 的位、-0 / NaN / ∞ 打标记，Map、Set、对象的键比顺序），`every_export_covered` 逐项检查覆盖。只有 tests/js-only.json 里按完整名字和类型登记的导出可豁免。restack 的导出也要逐项登记。exports.json 用第三列 js-only 标记这些项。consts.json 沿用原范围，保留 SORTER_PORTS。没有标准答案时测试直接报该跑什么。

`npm test` 中的 test/rust-data.test.js 核对导出清单和还在两边分别维护的常数摘要，不需要本地 Rust。摘要有变时，先用当前 JS 重导到独立目录，设 DSP_GOLDEN 指向 data 的父目录，跑过 data 的 consts_exact、every_export_covered、calls_exact 后再更新测试里的摘要。仅 Rust 侧改动要靠上述 Rust 测试查。

注意：仓库放在带方括号的路径里时，cargo 把 `members = ["crates/*"]` 当通配符展开会失败，所以 `rust/Cargo.toml` 的 members 写成明确的列表。

## 数学函数

`src/jsm.rs` 里的 cos、sin、pow、hypot、Math.round、Math.max / min、toFixed、数转字符串都转给 `jsmath`（和这台 Node 的 V8 逐位一样）。
接上以前 std 的 cos / sin 在用到的参数里有约 4% 差最后一位，narrowestEW、latZone、crossBands、widestEW、latReach、stationWorstM 有对不上的；
接上以后全部逐位一样（`calls_exact` 覆盖全部调用）。字符串转数、JS 的空白这两样 jsmath 没有，还在 `jsm.rs`。

`STATION_EW_RATIO`（= narrowestEW(16)）、`BELT_LINK_M`、`SORTER_REACH_M`、`NO_TECH_MAX_DZ` 写成 JS 算出来的数，不等 jsmath。

## 和 JS 不一样的（碰不到的输入）

- 编号是 u32：负的、超过 2^32 的物品和配方编号收不了（JS 会收）。
- 纬度区 key、latitude、side、供电种类是枚举：JS 里拼错的字符串这里写不出来；要从字符串来用 `lat_zone_named` / `free_zone_named`（报错同 JS）。latZone、widestEW 直接收已经算好的对象那条路，这里就是传 `&Zone`。
- addGameData 的配方要有 Type（Vanilla 和网页的 readDefs 整理过的都有）；原料、产物和数量个数对不上时数量记 NaN（JS 是 undefined）。
- stationSettings 的参数按 JSON 收（`serde_json::Value`），按 JS 的 `Number()` 换成数；JSON 写不了的 -0、NaN 不管。
