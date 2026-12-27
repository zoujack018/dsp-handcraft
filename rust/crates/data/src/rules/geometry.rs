//! 建筑的朝向和碰撞体（src/rules/geometry.js；数在 factory.rs 的 collider、collider_shift，game-rules 第 35 条）

use crate::factory::{geometry, Latitude};
use crate::ids::ItemId;
use crate::jsm;
use crate::DataError;

/// yawOf：朝向（度，0 北、90 东，顺时针）取整到 0~359。参数是蓝图建筑的 yaw[0]（JS 的 b.yaw?.[0]，没有按 0）
pub fn yaw_of(yaw0: Option<f64>) -> f64 {
    ((jsm::round(yaw0.unwrap_or(0.0)) % 360.0) + 360.0) % 360.0
}

/// turnYaw：建筑自己坐标里的偏移 [dx, dy] 转到蓝图里：转 90° 后是 (dy, −dx)；别的角度原样
pub fn turn_yaw(yaw: f64, [dx, dy]: [f64; 2]) -> [f64; 2] {
    if yaw == 90.0 {
        [dy, -dx]
    } else if yaw == 180.0 {
        [-dx, -dy]
    } else if yaw == 270.0 {
        [-dy, dx]
    } else {
        [dx, dy]
    }
}

/// 碰撞体正好贴着算贴着：中心带小数偏移时相减会差一点点，比较时留这么多
pub const BOX_EPS: f64 = 1e-6;

/// 框：中心 (x, y) 和宽高
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Rect {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

/// colliderBox：工厂 item 的中心在 (x, y)、朝向 yaw 时碰撞体的框（按 factory(item) 的赤道几何）。
/// 碰撞体中心的偏移跟着朝向转，yaw % 180 不为 0 时宽高对调
pub fn collider_box(item: ItemId, yaw: f64, x: f64, y: f64) -> Result<Rect, DataError> {
    let (_, g, _) = geometry(item, Latitude::Equator, None)?;
    let [w, h] = g.collider;
    let [sx, sy] = turn_yaw(yaw, g.collider_shift.unwrap_or([0.0, 0.0]));
    let r = yaw % 180.0;
    Ok(if r != 0.0 && !r.is_nan() {
        Rect {
            x: x + sx,
            y: y + sy,
            w: h,
            h: w,
        }
    } else {
        Rect {
            x: x + sx,
            y: y + sy,
            w,
            h,
        }
    })
}

/// boxesOverlap：两个框重叠（正好贴着不算）
pub fn boxes_overlap(a: &Rect, b: &Rect) -> bool {
    (a.x - b.x).abs() < (a.w + b.w) / 2.0 - BOX_EPS
        && (a.y - b.y).abs() < (a.h + b.h) / 2.0 - BOX_EPS
}

/// inBox：(x, y) 在框里（压在边上不算）
pub fn in_box(b: &Rect, x: f64, y: f64) -> bool {
    (b.x - x).abs() < b.w / 2.0 - BOX_EPS && (b.y - y).abs() < b.h / 2.0 - BOX_EPS
}
