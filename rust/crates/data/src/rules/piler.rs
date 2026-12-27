//! 自动集装机（2040，src/rules/piler.js）

/// 带子从集装机头顶过最低走第几层：[上游那格, 集装机那格, 下游那格]（用户 2026/12/05 实测，game-rules 第 54 条）
pub const PILER_OVER: [f64; 3] = [1.0, 2.0, 2.0];

/// beltHitsPiler：第 z 层的带子在集装机前后第 j 格（−1 上游、0 集装机那格、1 下游）头顶会不会撞：低于 PILER_OVER 那层都撞，
/// 0.3 层以下算地面。j 不在 −1~1 时 JS 取到 undefined，比较是假
pub fn belt_hits_piler(j: i32, z: f64) -> bool {
    let Some(&over) = usize::try_from(1 + j).ok().and_then(|i| PILER_OVER.get(i)) else {
        return false;
    };
    z > 0.3 && z < over - 0.01
}
