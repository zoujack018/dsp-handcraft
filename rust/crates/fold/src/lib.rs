//! 叠带（src/plan/fold/）里最费的几个紧凑循环，图和活逐字同 JS：
//! - [`route`]：router.js 的 Router.cutOff、Router.run，协商布线整个在这边做，一次进来、每轮出去问一次活干够了没有；
//! - [`seat`]：channels.js 的 channelPlans（段放哪行哪层、分拣器落哪列）和 rows.js 的 slider（排不下时挪上面那行工厂）。
//!
//! 别的步骤还在 JS。一份活里要叫几万次，所以不走 dsp_run 的 JSON，数直接放进一块 f64 数组（crates/wasm 的 fold.rs）。
pub mod route;
pub mod seat;
