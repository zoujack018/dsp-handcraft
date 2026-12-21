//! 分拣器（2011~2014，src/rules/sorter.js）

use crate::ids::ItemId;

// 各类分拣器按长度（1/2/3 格）的速度，个/分钟（BWIKI「分拣器」，未升级堆叠，game-rules 第 3 条）
include!(concat!(env!("OUT_DIR"), "/sorter.rs"));

/// SORTER_SPEED[sorter][len]
pub fn sorter_speed(sorter: ItemId, len: u32) -> Option<f64> {
    let (_, t) = SORTER_SPEED.iter().find(|(k, _)| *k == sorter)?;
    t.iter().find(|(l, _)| *l == len).map(|(_, v)| *v)
}

/// 分拣器根数的默认余量。单个 JSON 数字也是合法的 Rust 浮点字面量。
pub const SORTER_HEADROOM: f64 = include!("../../../../../data/SorterHeadroom.json");
