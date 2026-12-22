//! 规划器（src/plan/）的 Rust 版，和 JS 并行；不必和 JS 逐位一样，对拍当找 bug 的工具（约定见 rust/README.md，计划见 docs/rust-port.md）。
//! 一个 JS 文件对一个模块；每个模块拿 tools/rust/capture-lib.mjs 抓的真实调用对拍（tests/ 下一个模块一个文件）。
pub mod avoid; // src/plan/avoid.js
pub mod belts; // src/plan/layout/belts.js（route 第二步：物品挂通道）
pub mod caps; // src/plan/graph.js 的 layers，typeset.js 的 blockCaps、unitsOf、stationEstimate、gapChunk（退火的基础）
pub mod ctx; // route() 的上下文 c（src/plan/route.js 的 layout()）
pub mod elevation; // src/plan/layout/elevation.js（高架：liftLegs、rampLegs、estimateLegs、sprayGuards）
pub mod finish; // 后处理：src/plan/index.js 的 finishOne、finishTail、extendPorts 和它们叫的 stations、power、ground、addons、reroute、coordinates、metrics/
pub mod holes; // src/plan/holes.js
pub mod levels; // src/plan/layout/levels.js
pub mod piling; // src/plan/piling.js
pub mod place; // src/plan/place.js（摆放搜索：模拟退火，主干内核和排版内核）
pub mod ports; // src/plan/layout/ports.js（出入口和物流站）
pub mod positions; // src/plan/layout/positions.js
pub mod power; // src/plan/power.js 里搜索要用的估算（powerScale、powerBands）
pub mod powerholes; // src/plan/layout/powerholes.js（卫星配电站在行里挖空位）
pub mod rng; // src/plan/place.js 的 rng（mulberry32）
pub mod roads; // src/plan/layout/elevation.js 的 roadStats（路网统计，打分用）
pub mod route; // src/plan/route.js（把六步串起来）
pub mod score; // src/plan/layout/score.js（打分和提前拒绝的下限）
pub mod shared; // src/plan/layout/shared.js
pub mod sorters; // src/plan/sorters.js
pub mod spray; // elevation.js 的 sprayGapCells（几处共用）
pub mod tracks; // src/plan/layout/tracks.js（分轨）
pub mod typeset; // src/plan/typeset.js 的排版内核（谱排序、排版、初始解、邻域、定点精修的候选；caps 那几样在 caps.rs）
