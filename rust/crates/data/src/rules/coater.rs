//! 喷涂机（2313，src/rules/coater.js）

/// 喷涂机那一格头顶留多高（比它骑的带子高出的层数；推断，game-rules 第 14、24 条）
pub const COATER_HEADROOM: f64 = 2.0;

/// beltHitsCoater：比喷涂机骑的带子高 dz 层的带子在喷涂机那一格会不会撞：高出 0.3~2 层之间的都撞
pub fn belt_hits_coater(dz: f64) -> bool {
    dz > 0.3 && dz < COATER_HEADROOM - 0.01
}

/// COATER_BEHIND：喷涂机朝向 → 取增产剂那一格相对它的偏移（背后），JS 的 Object.keys 顺序
pub const COATER_BEHIND: [(u32, [f64; 2]); 4] = [
    (0, [0.0, -1.0]),
    (90, [-1.0, 0.0]),
    (180, [0.0, 1.0]),
    (270, [1.0, 0.0]),
];

/// COATER_BEHIND[yaw]（JS 按属性键查：-0 和 0 一样，带小数的查不到）
pub fn coater_behind(yaw: f64) -> Option<[f64; 2]> {
    COATER_BEHIND
        .iter()
        .find(|(k, _)| *k as f64 == yaw)
        .map(|(_, d)| *d)
}

/// coaterYaw：COATER_BEHIND 的逆：取增产剂那一格在 (dx, dy) 处时喷涂机朝向几度；对不上的是 NaN（JS 的 Number(undefined)）
pub fn coater_yaw(dx: f64, dy: f64) -> f64 {
    COATER_BEHIND
        .iter()
        .find(|(_, d)| d[0] == dx && d[1] == dy)
        .map_or(f64::NAN, |(k, _)| *k as f64)
}
