//! 规划器核心的数据结构（和 src/ 的 JS 并行，JS 是参照）：calc、graph、搜索状态、route() 的选项、route() 出的搜索布局，
//! 和 JS 导出的标准答案（golden::Value）互转。字段表见 out/rust-port-1210/contracts.md，换算的规矩见 conv.rs，说明见 README.md
pub mod bench;
pub mod calc;
pub mod chain; // src/model/layout.js 的 chainTiles（第二批补）
pub mod conv;
pub mod dump;
pub mod graph;
pub mod ids;
pub mod layout;
pub mod options;
pub mod state;

/// 宏里用（`$crate::golden::Value`），别的 crate 用 record! 时不用另外依赖 golden
pub use golden;

pub use bench::{Bench, BenchTuple};
pub use calc::{Calc, CalcInput};
pub use chain::{chain_tiles, ChainTiles};
pub use conv::{from_value, to_value, Cx, Dict, FromV, ToV};
pub use graph::{Graph, Group, ItemFlow};
pub use ids::{GroupIdx, ItemKey, RealItem};
pub use layout::{Layout, Leg, LegKind, RouteOutcome};
pub use options::{Opt, RouteHooks, RouteOptions};
pub use state::{Block, SearchState};
