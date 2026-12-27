//! 游戏的建造盒和建筑碰撞框（gamedata.js 的 GAME_BOXES、gameReach、latReach、BUILDING_BODY、bodyCells；game-rules 第 27、28、35 条）

use crate::consts::{store_body, STATION_HALF};
use crate::factory::{geometry, Latitude};
use crate::ids::ItemId;
use crate::jsm;
use crate::lat::Zone;

/// 一个建造盒：朝北（yaw 0）时相对建筑位置，x 东、y 北（格），z 高（m，从建筑底座算起）
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct GameBox {
    pub x0: f64,
    pub x1: f64,
    pub y0: f64,
    pub y1: f64,
    pub z0: f64,
    pub z1: f64,
}

const fn bx([x0, x1, y0, y1, z0, z1]: [f64; 6]) -> GameBox {
    GameBox {
        x0,
        x1,
        y0,
        y1,
        z0,
        z1,
    }
}

// 同模型的建筑共用盒数组。顺序、单位、实测来源见 data/BuildingBoxes.md。
include!(concat!(env!("OUT_DIR"), "/boxes.rs"));

/// GAME_BOXES.get(id)
pub fn game_boxes(id: ItemId) -> Option<&'static [GameBox]> {
    GAME_BOXES.iter().find(|(k, _)| *k == id).map(|(_, b)| *b)
}

/// gameReach 的结果：建造盒朝北时往西、往东伸出建筑位置多少格
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Reach {
    pub west: f64,
    pub east: f64,
}

/// gameReach：各框取最远的；没有数的建筑 None
pub fn game_reach(id: ItemId) -> Option<Reach> {
    let boxes = game_boxes(id)?;
    Some(Reach {
        west: jsm::max_of(boxes.iter().map(|b| -b.x0)),
        east: jsm::max_of(boxes.iter().map(|b| b.x1)),
    })
}

/// latReach 的结果（JS 的 { latL, latR }）
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct LatReach {
    pub lat_l: f64,
    pub lat_r: f64,
}

/// latReach：按纬度区排时这台工厂往西、往东要占多少格（游戏建造盒 ÷ 那区最窄的格宽）。JS 的 zone 是 key 或 latZone() 的结果，这里给 Zone
pub fn lat_reach(id: ItemId, zone: &Zone) -> Option<LatReach> {
    let r = game_reach(id)?;
    let e = zone.ew;
    Some(LatReach {
        lat_l: r.west / e,
        lat_r: r.east / e,
    })
}

/// 建筑碰撞框（朝北时）：宽、高、中心相对建筑位置的偏移
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Body {
    pub w: f64,
    pub h: f64,
    pub sx: f64,
    pub sy: f64,
}

/// BUILDING_BODY.get(id)：工厂沿用赤道几何，精炼厂不在占地表里。
pub fn building_body(id: ItemId) -> Option<Body> {
    if FACTORIES.contains(&id.0) {
        let (_, g, _) = geometry(id, Latitude::Equator, None).ok()?;
        let [sx, sy] = g.collider_shift.unwrap_or_default();
        return Some(Body {
            w: g.collider[0],
            h: g.collider[1],
            sx,
            sy,
        });
    }
    let (w, h) = if STATIONS.contains(&id.0) {
        (2.0 * STATION_HALF, 2.0 * STATION_HALF)
    } else if let Some(b) = store_body(id) {
        (b.w, b.h)
    } else {
        return FIXED_BODIES.iter().find(|(i, _)| *i == id).map(|(_, b)| *b);
    };
    Some(Body {
        w,
        h,
        sx: 0.0,
        sy: 0.0,
    })
}

/// bodyCells：建筑 id 摆在 (x, y)、朝向 yaw（JS 里 undefined 按 0）时碰撞框盖住中心的格子，逐个交给 put(gx, gy)；不认识的建筑不算。
/// 格子坐标是 JS 的数（可能是 -0）
pub fn body_cells(id: ItemId, x: f64, y: f64, yaw: Option<f64>, mut put: impl FnMut(f64, f64)) {
    let Some(b) = building_body(id) else { return };
    let t = ((jsm::round(yaw.unwrap_or(0.0)) % 360.0) + 360.0) % 360.0;
    // yaw 0 北、90 东（顺时针）：建筑自己坐标里的 (dx, dy) 转 90° 后是 (dy, −dx)，宽高对调
    let (sx, sy) = if t == 90.0 {
        (b.sy, -b.sx)
    } else if t == 180.0 {
        (-b.sx, -b.sy)
    } else if t == 270.0 {
        (-b.sy, b.sx)
    } else {
        (b.sx, b.sy)
    };
    let r = t % 180.0;
    let (w, h) = if r != 0.0 && !r.is_nan() {
        (b.h, b.w)
    } else {
        (b.w, b.h)
    };
    let cx = x + sx;
    let cy = y + sy;
    const E: f64 = 1e-3; // 蓝图里的坐标是单精度浮点
    let mut gx = (cx - w / 2.0 - E).ceil();
    while gx <= (cx + w / 2.0 + E).floor() {
        let mut gy = (cy - h / 2.0 - E).ceil();
        while gy <= (cy + h / 2.0 + E).floor() {
            put(gx, gy);
            gy += 1.0;
        }
        gx += 1.0;
    }
}
