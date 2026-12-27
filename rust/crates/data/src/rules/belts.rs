//! 传送带（src/rules/belts.js）

/// slopesCross：两条带挨着走同一条边，一条两头高 a0、a1，另一条 c0、c1：两头高低对调了就在半路交叉（正好一样高的一头不算；game-rules 第 38 条）
pub fn slopes_cross(a0: f64, a1: f64, c0: f64, c1: f64) -> bool {
    (a0 - c0) * (a1 - c1) < -1e-9
}
