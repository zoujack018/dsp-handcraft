//! 分拣器（2011~2014，src/rules/sorter.js）

use crate::ids::ItemId;

/// 各类分拣器按长度（1/2/3 格）的速度，个/分钟（BWIKI「分拣器」，未升级堆叠，game-rules 第 3 条）
pub const SORTER_SPEED: [(ItemId, [(u32, f64); 3]); 4] = [
    (ItemId(2011), [(1, 90.0), (2, 45.0), (3, 30.0)]), // 分拣器
    (ItemId(2012), [(1, 180.0), (2, 90.0), (3, 60.0)]), // 高速分拣器
    (ItemId(2013), [(1, 360.0), (2, 180.0), (3, 120.0)]), // 极速分拣器
    (ItemId(2014), [(1, 600.0), (2, 300.0), (3, 150.0)]), // 集装分拣器
];

/// SORTER_SPEED[sorter][len]
pub fn sorter_speed(sorter: ItemId, len: u32) -> Option<f64> {
    let (_, t) = SORTER_SPEED.iter().find(|(k, _)| *k == sorter)?;
    t.iter().find(|(l, _)| *l == len).map(|(_, v)| *v)
}
