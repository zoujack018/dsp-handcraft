//! 格子当键用（后处理几个模块共用）。JS 用 "x,y"、"x,y,z" 字符串进 Set / Map；这里拼成一个整数。
//! 坐标可以带半格（偶数宽的工厂本体）、半层（坡道），×4 取整以后拼，差不到四分之一格的不会碰上（JS 那边坐标都是整的或半的）。
//! 只当散列键：JS 里照插入的先后遍历 Set 的地方要另记先后，不能靠它。
pub use model::golden::fast::{HashMap, HashSet, IndexMap};

const OFF: i64 = 1 << 20;

/// `${x},${y}`
#[inline]
pub fn k2(x: f64, y: f64) -> i64 {
    (((x * 4.0) as i64 + OFF) << 21) | ((y * 4.0) as i64 + OFF)
}

/// `${x},${y},${z}`（z 是 0 以上的层）
#[inline]
pub fn k3(x: f64, y: f64, z: f64) -> i64 {
    (k2(x, y) << 8) | (z * 4.0) as i64
}

/// k2 拆回 (x, y)；带小数的 None
#[inline]
pub fn xy_of(k: i64) -> Option<[i32; 2]> {
    let x = (k >> 21) - OFF;
    let y = (k & ((1 << 21) - 1)) - OFF;
    (x & 3 == 0 && y & 3 == 0).then_some([(x >> 2) as i32, (y >> 2) as i32])
}

/// k3 拆回 (x, y, z)；带小数的 None
#[inline]
pub fn xyz_of(k: i64) -> Option<[i32; 3]> {
    let z = k & 255;
    let [x, y] = xy_of(k >> 8)?;
    (z & 3 == 0).then_some([x, y, (z >> 2) as i32])
}
