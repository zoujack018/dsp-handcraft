# Rust 版引擎

许可：本目录（`rust/`）和编出来的 `dsp-engine.wasm` 按 [`LICENSE`](LICENSE)（只许在 https://dspbp.com 上运行和使用）；
仓库的其余部分照旧 GPL-3.0（仓库根目录的 `LICENSE`）。

网页默认用它（左栏「Rust 加速」，用户 2026/12/21 定的默认开），`src/` 的 JS 搜索冻住，当退路和对拍的参照；以后提速只改这边。不必和 JS 逐位一样（用户 12/10）：验收看用时、除带利用率和独立检查；和 JS 对拍是找 bug 的工具。总的计划、分层、移植要照抄的地方见开发仓库的 `docs/rust-port.md`。

## 编 wasm

要 Rust 1.96.0 和 `wasm32-unknown-unknown` 目标（`rust-toolchain.toml` 写好了：装了 rustup 时在本目录里跑 cargo 会自动装），
和仓库根目录的 `data/`（`crates/data` 编译时读 `data/Vanilla.json`，wasm 里用不到、链接时去掉了）。不用 wasm-bindgen、wasm-opt：

```bash
cd rust
node engine-id.mjs --write
cargo build --locked --release --target wasm32-unknown-unknown -p wasm
cp target/wasm32-unknown-unknown/release/dsp_engine.wasm dsp-engine.wasm
```

改过源码要先用 Node 生成接口号，开发仓库的两个 npm 构建命令会自动完成。直接用 Cargo 只读取已有编号。初始内存 128 MB、栈 4 MB 由 `crates/wasm/build.rs` 写进链接参数。`Cargo.lock` 跟着仓库走，同样的工具链编出来同样的依赖。
放到网站根目录（和生成器页面同一层），旁边放 [`dsp-engine.LICENSE.txt`](dsp-engine.LICENSE.txt)；生成器左栏「Rust 加速」开着（默认）就取它。
开发仓库里 `npm run build:wasm` 编完再改一遍二进制（`tools/rust/wasm-post.mjs`：短的抄内存、填内存不跳出 wasm，快一点，结果一样）、抄到 `rust/pkg/`，`npm run build:web` 再连许可说明一起抄进 `web/dist/`。

## 测试

```bash
cd rust
cargo test --release --workspace
cargo clippy --release --workspace --all-targets
```

多数测试拿 JS 导出的标准答案逐位比：环境变量 `DSP_GOLDEN` 指的目录，没设时找仓库根的 `out/rust-golden`；标准答案由开发仓库的
`node tools/rust/regen.mjs` 出（约 1 GB、一两分钟），不进仓库。没有标准答案时这些测试直接报找不到、该跑哪个脚本；`jsmath` 的算法、
`crates/wasm` 的网址判断、分配器这些不要标准答案的照常跑。
标准答案（`out/rust-golden`）和导出、抓调用的脚本（`tools/rust/`）只在开发仓库里，公开的仓库（发布副本）里没有，所以从公开的仓库跑不了这些对拍测试。

## 目录

- `crates/jsmath`：和 V8 逐位一样的数学函数（exp、log、pow、三角、hypot）和 JS 的数值规矩（`Math.round`、ToInt32 / ToUint32、`Math.max` / `min` 遇 NaN、`toFixed`、数转字符串）。
- `crates/data`：游戏数据（`src/gamedata.js`）和游戏规则（`src/rules/`），数据表直接读仓库的 `data/*.json`。
- `crates/model`：布局数据的结构（graph、搜索状态、route 选项、布局 L），和 JS 导出的标准答案互转。
- `crates/golden`：读 JS 导出的标准答案、逐字比、报差在哪。
- `crates/pack`：大图和全球图的拼图（`src/emit/pack/pack.js` 的 Packer）。改哪边都要两边一起改，`test/pack-rust.test.js` 逐格比。
- `crates/plan`：规划器，一个 JS 文件对一个模块，进度见下表。
- `crates/flow`：出图后试跑产量：一帧一帧跑一张蓝图的带子、分拣器、工厂、喷涂机、集装机，量成品一分钟出多少。只有 Rust 这一份，没有 JS 退路；
  网络由 `src/emit/flow-net.js` 从蓝图读，怎么跑、够不够由 `src/plan/flow-check.js` 定。`tests/belt.rs` 拿逐个往前挪的朴素写法对，
  整张图拿用户进游戏看过监测器的七张对（`test/flow-check.test.js`）。规则照游戏的行为自己写，不抄反编译代码（规矩 8）。
- `crates/fold`：叠带：读好的图进来（`src/plan/fold/whole.js` 摊成数交过来），攒底子、走线、压矮、收窄，一张张交回走通了的；读蓝图、写蓝图、独立检查在 JS 里。
  JS 那份（`src/plan/fold/`）是退路和参照，改一边另一边要跟着改（换边 `flip.rs` 除外，JS 没有）；对拍是 `test/fold-rust.test.js` 和 `tools/fold/`。
- `crates/wasm`：给网页和 Node 的 wasm 入口（下面「wasm 入口」）。
- JS 那头的导出脚本在 `tools/rust/`：`cjson.mjs` 标准 JSON（格式见 `crates/golden/FORMAT.md`），`dump-route.mjs` 导 route() 的整份结果，`dump-data.mjs` 导游戏数据，`capture-lib.mjs` 按函数边界抓真实调用（拷一份 src、在副本里给函数包一层，记调用前后的参数、返回值和回调的先后；`loadRouteCases()` 读 route() 那份的排法，抓到的调用和 route() 标准答案同一批输入）。

## 规矩

1. 对拍：每个模块都要有拿 JS 导出的数据对拍的测试。先照 JS 移，大多数地方自然就一样；对不上时查清原因，是 bug 就修，是数学函数、排序、遍历顺序这类已知来源就接受，在测试里写明允许的差别和原因。不必为了逐位一样去复刻 JS 引擎的怪脾气。
2. 不动 JS：`src/`、`web/` 一行不改。导出脚本放 `tools/rust/`；要在函数里面抓调用，就把 src 拷一份、补丁打在副本上（照 `out/rust-astar-1209/make-copies.mjs`）。
3. 数学：可以用 f64 自带的 `exp`、`ln`、`powf`、`sin`、`cos` 这些（不再要求和 V8 逐位一样）。`jsmath` 留着：想和 JS 对得更准、或者测试里核对时用。`Math.round`（平局往 +∞）、`Math.max` / `min`（遇 NaN）、ToInt32 这类 JS 规矩影响逻辑的地方照 JS 的意思写（`jsmath` 里有现成的）。
4. 顺序：先照 JS 移时，JS 用 Map、对象、Set 的地方用保插入顺序的 IndexMap / IndexSet，排序用 Rust 自带的稳定排序、比较函数照 JS 抄，这样对拍最好查；比较函数不自洽的地方改成自洽的，不照抄 V8 的排序算法。之后为了快换成别的结构、别的顺序都行，照两个数验收。
5. 依赖：`serde`、`serde_json`、`indexmap`，版本写在 `rust/Cargo.toml` 的 `workspace.dependencies`。别的要先说理由。
6. 标准答案：`node tools/rust/<脚本>.mjs` 导到 `out/rust-golden/<名字>/`（不进仓库，随时能重出）。Rust 测试从环境变量 `DSP_GOLDEN` 指的目录读，没设时用仓库根的 `out/rust-golden`；找不到数据时测试要报清楚该跑哪个脚本，不能悄悄算通过。
7. 提交：只提交自己的 crate 和 `tools/rust/` 里自己的文件；`rust/Cargo.lock` 跟着提交（编出来的 wasm 可复现）。
8. 别人按 GPL 写的 JS 不照抄进来：rust/ 按自己的许可发，照 JS 移时碰到外部贡献者写的那几处（物流站按站型取格数、增产剂模式）另行独立写过；
   游戏数据表从游戏自己导出的表生成（`crates/data/src/fluids.rs` 由 `tools/rust/gen-fluids.mjs` 出）。不放反编译出来的游戏代码，注释里也不抄。

## 跑（开发仓库里）

先重出全部标准答案（约 1 GB、一两分钟，在仓库根），再跑测试：

```bash
node tools/rust/regen.mjs
cd rust && cargo test --release --workspace
```

## 进度

和 JS 逐位对拍过的（测试在各 crate 的 `tests/`，标准答案的脚本在 `tools/rust/`）：

| JS | Rust | 对拍 |
| --- | --- | --- |
| V8 的 Math、JS 数值规矩 | `jsmath` | 超越函数各 100 万组 |
| `src/gamedata.js`、`src/rules/*.js` | `data` | 22.2 万次调用（含 labSide、faceTooClose、poleApart、poleFailDeg） |
| route() 的输入、选项、布局对象 | `model` | 483 个文件读进写出 |
| `src/model/layout.js` 的 chainTiles | `model::chain` | 1 万条带 |
| `layout/positions.js`（route 第一步）、上下文 c | `plan::positions`、`plan::ctx` | 339 次，闭包回放 7.6 万次 |
| `layout/levels.js` | `plan::levels` | 655 次 |
| `sorters.js` | `plan::sorters` | 2984 次：真实输入里照以前写的错开 0.75 那条会多标的 169 次；造的研究站、对撞机槽位（`~face`）512 次，只有真实距离才标出挨得近的 202 次、一列一侧记两台的 233 次（故意改得走备用排序的输入允许和 V8 排得不一样） |
| `power.js` 的 powerScale、powerBands | `plan::power` | 1.5 万次 |
| `holes.js`、`piling.js`、`avoid.js`、`layout/shared.js` | 同名模块 | 9 万次 |
| `layout/belts.js`（route 第二步） | `plan::belts` | 1225 次 |
| `layout/tracks.js`（第三步） | `plan::tracks` | 339 次 |
| `layout/ports.js`（第四步） | `plan::ports` | 411 次 |
| `layout/elevation.js`（第五步） | `plan::elevation` | liftLegs 539、rampLegs 122、estimateLegs 113、sprayGuards 198 次，cellsFor 1.8 万次 |
| `layout/score.js`（第六步和提前拒绝的几问）、roadStats、`layout/powerholes.js` | `plan::score`、`plan::roads`、`plan::powerholes` | scoreLayout 627 次（里面问的下限 1221 个），几问和 sorterPlanOf 2799 次，powerHoles 342 次 |
| elevation.js 的 sprayGapCells | `plan::spray` | 80 段 |
| `route.js`（route()、stackCapOf、productCapOf、sorterStackOf） | `plan::route` | 整份结果 1696 次、问到的下限 1272 串，bench 那组数 4200 个排法，提前拒绝 4637 次；按纬度区排的线 5 条，极地夹带离中心 4 格的 2 条 |
| `place.js` 的 rng、`graph.js` 的 layers、`typeset.js` 的 blockCaps、unitsOf、stationEstimate、gapChunk | `plan::rng`、`plan::caps` | 21 张图：blockCaps 2772、unitsOf 1266、stationEstimate 1134、gapChunk 8088 次，随机数 1.4 万个 |
| `typeset.js`（排版内核：谱排序、排版和增量断行、初始解、邻域、精修的候选） | `plan::typeset` | 邻域重放 9152 次（连抽几次随机数）、typeset 12560 次（连断行缓存）、初始解 1.6 万个、精修候选 7608 个 |
| `place.js`（摆放搜索：初始解、邻域、stateMemo、runRound、定点精修、searchRounds、evalCands、mergeRounds、optimize） | `plan::place` | 驱动真跑出来的和合成的搜索活逐步比：search 185 份 36506 步（排版内核 106 份 7016 步），评估初始解 129 份，主线程的调用 217 次；按纬度区排的线 3 条（极地 1、网页的高纬度 2） |

| 后处理（`index.js` 的 `finishOne`、`finishTail`、`extendPorts`；`stations.js`、`addons.js`、`ground.js`、`reroute.js`、`coordinates.js`、`power.js` 的放塔、`metrics/`） | `plan::finish` | `capture-finish.mjs`：20 条线的 176 份活重放，16 个函数各自比（接站 86、放塔 207、喷涂集装 62、重走 33、整条 133 次……），过桥再整份比（`wasm-finish.mjs`） |

还没移：驱动（`planLine`、`planLineAsync`）、建图（`buildGraph`：现在由 JS 建好传进来）、裁空缝（`carve.js`、`lane-cuts.js`）、跨线拼接（`crossline.js`、`crossplan.js`）、
压高（`height-search.js`）、出蓝图（`emit/`）。独立检查（`emit/check.js`）留在 JS 当裁判。

跟上 master（2026/12/11，发版分支 `release/4.4.0`，合到 master c4a3a61b）：rust/engine 从 221f5d4 分出去以后 master 改的规划器，移了两条分拣器规则——
分拣器从两边伸到带子按真实槽位判（bfd89e79：`data::face_too_close`、`FACE_EW`，`sorters.rs` 的 face_setup 每列每侧记两台；12/11 又去掉了写的错开
0.75 那条，只按真实距离，34246f95），
研究站侧面分拣器在窄格的纬度区多伸一点（6464f24d：graph 的 gapOff、gapReach，`belts.rs` 的夹带那一列、`score.rs` 的侧面分拣器长度；
`data::lab_side` 只给对拍，规划器用 JS 建图时算好的）。真实的研究站、对撞机、精炼厂槽位上碰不到只有真实距离才标的，所以 capture-sorters.mjs
另造槽位（`<线>~face`）逐字比，face-stats.json 记覆盖、测试断言下限。四向分流器的碰撞盒（79852066）、电线杆之间 3.5 m（3c77acd9：
`data::pole_apart`、`pole_fail_deg`，`power_apart` 的格宽 k）只抄进 `data` 对拍：电线杆那条只改后处理放塔，搜索不读。
跨线块的六个 routeOptions（rowWidth、midStreets、seamEdge、seamCost、seamLegs、westFree）现已移入 Rust（ABI 4）。
行宽限制、固定空列、接缝距离代价、通到线边的高架、块间物品的口都按 JS 语义处理；拼两块、后处理、驱动仍在 JS。
不认识的 routeOptions 键仍交回 2，桥按「option」退回 JS；只给驱动和后处理读的键列在 `DRIVER_ONLY_KEYS`。
2026/12/21（ABI 6）补齐了还会整段退回 JS 的三样，现在网页的搜索全在 Rust 里：
- 跨线排紧（JS 5b1ce26c，4.5.8 起默认开）：图的 rowSide、rowPhases、rowTower 和组的 tight、tightFrom；`Graph::row_geo` 给第 t 行用哪套几何，
  `GroupIdx` 加上组数就是那一组的 tight，标准 JSON 写 `{"$tight": 组号}`。断行（`typeset.rs` 的 row_geos）把相邻一样的行并成一套，不跨线时只有一套、走原来那条路；
  排紧的行放不下时放开再排在 `route.rs` 的 loose_rows。
- 全喷主干接力：热启动那张的 sprayRelay 认了，从它搜出来的候选照 JS 打标记（`place/search.rs` 的 marked）。
- 实时预览：搜索里每 32 步看一次钟，到 snapshotMs 就经导入 `env.snapshot` 交一次步数和目前最好那张；那张没换就不重发布局。
2026/12/22（ABI 7）没有新选项，只是估站位（`holes.rs`）跟着 JS 变了：两站间距按站型（行星站 `STATION_GAP_PLS`），喷涂机空当旁边那几格当占了；跨线的块（west 不空）两样都照旧。旧的 wasm 估得不一样，不能再用。
2026/12/22（ABI 8）后处理也在 Rust 里了：多了 finish、reroute 两种活。活自带用到的组（不看图的句柄），ctx 里不认识的键照样交回 2；说明里的物品名字由桥带进来（`names`，模组的物品也对）。
2026/12/22（ABI 9）后处理认 ctx.attachCoat：接站时替喷涂机留位置（`finish/seats.rs`），JS 收到照旧做，所以两边对拍要去掉这个键。
2026/12/22（ABI 10）后处理认 ctx.sprayPlan：接站的增产剂带先定串法再铺（`finish/coaters/plan.rs`），数字是最多铺几回，没有或 0 照旧就近接。也只有 Rust 做，对拍去掉。
2026/12/22（ABI 11）后处理认 ctx.sprayCap：一条增产剂带每分钟最多运几个，定串法、就近接、顺路接都不超，超了另开一条；站口不够、分开就喷不全的照旧接，代价多算两成面积。和 sprayPlan 一起给，没有就不管。
2026/12/23（ABI 13）后处理认 ctx.attachTries：不到 2300 格的图接站另换几种先后各做一遍，留最终代价最小的能用的，带子贴着喷涂机头顶过的排在后面（`finish/mod.rs` 的 `finish_one`）。也只有 Rust 做，对拍去掉。
2026/12/24（ABI 16）没有新选项：后处理找路换了算法，一样省的路可能和以前不是同一条。
2026/12/24（ABI 18，17 是分支 climb-more 在用）没有新选项：放集装机时让开工厂、物流站和别的集装机的建造盒（game-rules 第 98 条），JS 那份一样改了。
重走自己记的用时（`layout.reroute` 的 mapMs 这些）Rust 都写 0，布局里键的先后和 JS 不一样，别的逐位一样。
跨线 15 题（12 线程，同机交替跑）图全部一样，合计 146.8 → 119.4 秒，每题都快，中位快 24%。
新旧桥和 wasm 必须一起更新。跨线对照测试在 `test/rust-engine.test.js`，完整网页测速工具在 `tools/rust/web-cross.mjs`。

route() 的用时：`cd rust && cargo run --release -p plan --example route_bench -- --js js.txt`（同 `tools/perf/bench.mjs` 的 7 条线各 600 个排法；
js.txt 是紧挨着跑的 `node tools/perf/bench.mjs . out/perf-corpus.json --reps 3` 的输出；`--steps` 各步各用多少，`--lite` 只量搜索用的那列，
`--only <线名>` 只跑一条线）。负载高时 JS、Rust 轮流跑几回，各取最快的再比。
12/10 刚移完时 Rust 约 0.22 毫秒、JS 约 0.18，Rust 慢两成。同天两轮提速以后（第一轮：分拣器按通道的缓存、打分、布线、高架；
第二轮：打分和排分拣器、布线和摆位置），JS、Rust 轮流各跑四回取最快的（负载 8~15）：搜索用的 route_lite 每次 0.074 毫秒、JS 0.194，
快 2.63 倍（四回各自比 2.62~2.68 倍）；拼 JS 那份布局的 route() 快 1.79 倍。大线（gm30t、gm30st、gm30s3、gm60t）快 2.6~2.9 倍，
小线（em90ss、pc60st、sm30t）2.3 倍。大线的 route_lite 里高架约三成、布线和打分各两成多、排分拣器一成；小线打分约四成。
退火（`plan::place`）这样调 route：选项合一次（`resolve_options`），每个线程一份 `RouteScratch`（在 `SearchCache` 里），rejectFloor 走 `RouteHooks`；
算完不留的 route_lite 结果交给 `RouteScratch::give_back`（块位置、段、链、两侧表的缓冲下一次接着用；不还结果一样，只是慢约 7%）；
earlySorters 'auto' 在 Rust 里定成不提前（`route.rs` 的 `AUTO_EARLY` 写了量的数）。

搜索的用时：`node tools/rust/search-bench.mjs [--core typeset] --out js.txt`，再 `cd rust && cargo run --release -p plan --example search_bench -- [--core typeset] --js js.txt`
（同一批抓来的搜索活、同样的步数、不限时；每条线每遍一个新的 SearchCache，像一个新的帮手线程）。12/10 晚 JS、Rust 轮流各跑三回取最快的（负载约 3）：
主干内核 71 份活 28090 步，Rust 1.27 秒、JS 2.80 秒，快 2.20 倍（各线 1.9~2.6 倍）；排版内核 100 份活 6416 步，Rust 1.49 秒、JS 2.48 秒，
快 1.67 倍，其中两条线几乎没快（tsPerturb 0.98 倍、tsShort 1.06 倍）。主干内核约九成时间在 route_lite 里。排版内核每步重新断行，
动态规划约一到两成、分配和释放内存约两成；排版的状态（seq、W、bays、gaps、cuts）现在放在 SearchState 的 extra 里（字符串和 JSON 值），
每步解析一遍，要提速从这几处下手。

找热点用真实的活：`tools/rust/capture-tasks.mjs` 插在 `tools/rust/web-cross.mjs` 前面，把一次网页生成派给帮手线程的活和结果录成文件；
`cd rust && cargo run --release -p wasm --example replay -- <目录> [--reps 3] [--only 名字]` 原生重放、计时、核结果，挂 `sample` 之类采样。
12/21 跨线 13 题的份额：布线 27%、打分 21%（里面供电 8%）、断行 10%、高架 9%、排分拣器 8%。当天做的三处（图不变）：字典的散列从 SipHash
换成 `golden::fast`、分配器前面加一层按大小分格的空闲链（`crates/wasm/src/alloc.rs` 的 `Binned`）、估供电只看够得着的那一截，合起来搜索快 14.6%（wasm 回放 14.2 → 12.2 秒）。
新写的代码要字典就用 `golden::fast` 的 `IndexMap`、`HashMap`、`HashSet`，别直接用标准库的。

## wasm 入口（`crates/wasm`）和开关

- 编：`npm run build:wasm` 出 `rust/pkg/dsp-engine.wasm`（约 2.7 MB、压缩后 0.9 MB，不进仓库）；`npm run build:web` 有它就抄进 `web/dist/`（不内联进页面，开关开着才取）。
- 开关：Node 里默认 JS（`src/plan/engine.js` 的 `ENGINE_DEFAULT`）。网页：生成器左栏「Rust 加速」（默认开，用户 12/21；存在设置里；关着时不下载 wasm；地址加 `?engine=rust` / `?engine=js` 定开页时开不开；要走 http，`tools/serve.js` 认 .wasm），
  改了下一次生成、继续优化起换（`web/src/worker/threads.js` 的 engineApply：开着的帮手线程也换；wasm 还在下载、编译时那一次照 JS 排、记成退回「loading」，不等它，左栏写「加载中…」）；不在 `site.rs` 名单里的网址不显示这一项（`engine.js` 的 `engineSiteAllowed`，
  `test/rust-engine.test.js` 拿 `site.rs` 对），wasm 取不到或 60 秒没编好时这一项关掉、灰掉、写一行原因；Node：`DSP_ENGINE=rust`
  （`DSP_ENGINE_WASM` 换文件）；考卷比两份代码时另做一份把默认值改成 'rust' 的代码树，别设 `DSP_ENGINE`（两份都会被它改）。
- 交给 wasm 的：出图后试跑（flow，关着 Rust 就不试跑），搜索和后处理，帮手线程的 search、cands、finish、reroute 活，就地执行的 optimize 和后处理（`src/plan/tasks.js` 的 runTask、`index.js` 的 runRequest）；
  驱动、主线程的 mergeRounds 照旧 JS。桥是 `src/plan/rust-engine.js`：图每个线程送一次，进出是 cjson 那套标准 JSON，
  结果解码成和 JS 一模一样的对象（`$group`、`$tight` 换回这个线程的组对象和它排紧的那套几何）；每个线程记账（活数、退回、扩内存、wasm 和转 JSON 的时间），
  页面上 `await dspEngineStats()`、Node 里 `{ kind: 'engineStats' }` 的活看。
- 跑不了的退回 JS（每种原因记账、打一次日志）：wasm 取不到（load）、网页里 wasm 还在下载编译时开排的那一整次（loading，后台线程记一次）、记工作量的账（work: true）、Rust 版不跑的选项（option：
  无效的 westFree 类型、不认识的 routeOptions 键，dsp_run 返回 2）、Rust 报错或陷阱（陷阱后实例重建）。
- 只在作者自己的网站上跑（`rust/LICENSE`）：wasm 建引擎时问这个线程的 `location.href`（导入 `env.where_am_i`，帮手线程是 blob: 地址、看里面那个），
  能跑的只有 dspbp.com、www.dspbp.com、本机（localhost、127.0.0.1、[::1]、*.localhost）、file: 页面、Cloudflare Pages 预览（dspbp.pages.dev、
  *.dspbp.pages.dev）和 Node（没有 location）；别处每份活交回 3，桥按「host」退回 JS（DSQ 嵌的页面也是，照旧 JS）。判在 wasm 里（`crates/wasm/src/site.rs`）；
  网页照同一份名单定显不显示左栏那一项（`src/plan/engine.js` 的 `ENGINE_SITES`），改名单两边一起改（`npm test` 拿 site.rs 对）。
- 接口版本 `dsp_abi()` 由 [engine-id.mjs](engine-id.mjs) 生成，JS 和 Rust 共同读取 `src/plan/rust-engine.js` 的 `ABI`。
  桥只认同一个版本：没重编的旧 wasm 排出的图和新的 JS 不一样，对不上就整个退回 JS（load）。
- 裸 C ABI，不加依赖：`dsp_alloc`/`dsp_free`、`dsp_graph_load`/`dsp_graph_drop`、`dsp_run`、`dsp_out_ptr`/`dsp_out_len`、`dsp_stats`；
  从 JS 引入 `env.now_ms`（Date.now，时间上限用）、`env.perf_ms`、`env.report_panic`、`env.where_am_i`、`env.snapshot`（实时预览），wasm32 上 jsmath 的 exp、log、cos、pow 用宿主的 Math，
  所以在哪个浏览器、哪个系统上都和同一线程里 JS 算的逐位一样。
- 内存：V8 的线程里任何 ArrayBuffer 分离（包括 `WebAssembly.Memory.grow`）都会让这个线程所有类型数组慢 3%~30%，退回 JS 的活还在这个线程里跑，
  所以初始内存一次给 128 MB（`crates/wasm/build.rs`），自带 TLSF 分配器整块用、不 grow（不够才应急扩，记账、警告一次）。
  282 份标准答案在一个实例里跑完最高用到 68.5 MB；默认线每个帮手线程 12~19 MB。
- 测速（网页开页测的那段）开着 Rust 也照 JS 跑（`worker/bench.js` 的 timeBench 给 `engine: 'js'`）：预计用时（TIME_MODEL）和排有带的超时都按 JS 定的；
  用 Rust 测会快 2.5~4.7 倍，两样都跟着缩、和 JS 对不齐。Rust 版要不要按它自己的快慢估时，等定怎么上线时再定。
- wasm 取不到时页面改回 JS，上报里「Rust 加速」就成了关着的；这时 ok 事件的 fallbacks 带 `broken: 1`（`web/src/app.js` 的 engineOf），量加载失败有多少看它。

12/10 晚量的（`out/exam-hl-1210/rust-1210/结果.md`，验收线开跑前写在同目录 `prereg.txt`）：网页口径考卷 hl-1210 的 50 道 × 种子 0~2，
三个 Colab 高配会话，两份代码挨着跑（ABBA）：用时合计 JS 1322.5 秒、Rust 628.8 秒，少 52.5%（2.10 倍；大线小线都 2.1 倍）；
除带利用率两边都是 40.60%（150 对蓝图内容哈希全部相同）；达标、可行、检查、出错一样；Rust 那份退回 JS 0 次、扩内存 0 次。
浏览器（这台 MacBook，无头 Chrome，12 个帮手线程）从发出规划到出完图：默认线约 0.88 → 0.59 秒（约 1.5 倍），引力矩阵 150 1.66 → 1.05 秒（1.58 倍），出图一样。

12/11 拿 4.4.0 复测（`out/exam-hl-1210/rust-440/结果.md`，同一份考卷、同样跑法）：148 对用时合计 JS 7110 秒、Rust 6309 秒，只少 11%。
不跨线的 111 对少 33%（赤道 56%，高纬度照常排和压到 50 行 51%，和 12/10 一样）；跨线的 37 对只少 4%：
4.4.0 高纬度高于 50 行的图分两块跨线排，跨线的块带 Rust 没移的选项（当时 model 的 `NOT_PORTED_KEYS`），交回 JS（22087 份活），这些占了 JS 总用时的 75%。
出图 148 对全一样；trap、扩内存、载入失败 0。
