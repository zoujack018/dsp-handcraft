//! 游戏的建造盒和建筑碰撞框（gamedata.js 的 GAME_BOXES、gameReach、latReach、BUILDING_BODY、bodyCells；game-rules 第 27、28、35 条）

use crate::consts::{store_body, STATION_HALF};
use crate::factory::{factory_kind, geometry, Latitude};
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

const fn bx(x0: f64, x1: f64, y0: f64, y1: f64, z0: f64, z1: f64) -> GameBox {
    GameBox {
        x0,
        x1,
        y0,
        y1,
        z0,
        z1,
    }
}

const SMELTER_BOX: &[GameBox] = &[bx(-1.154, 1.154, -1.154, 1.154, -0.5, 3.7)];
const ASSEMBLER_BOX: &[GameBox] = &[bx(-1.52, 1.52, -1.52, 1.52, -0.32, 4.68)];
const CHEM_BOX: &[GameBox] = &[
    bx(-3.183, -0.796, -1.226, 1.194, 0.0, 6.6),
    bx(-2.268, 3.303, -1.273, 2.228, 0.0, 3.6),
    bx(1.989, 3.422, -0.533, 1.456, 0.0, 3.0),
];
const LAB_BOX: &[GameBox] = &[bx(-2.228, 2.228, -2.228, 2.228, 0.1, 3.9)];
const STATION_BOX: &[GameBox] = &[
    bx(-3.183, 3.183, -2.188, 2.188, 0.0, 26.0),
    bx(-2.188, 2.188, -3.183, 3.183, 0.0, 26.0),
];

/// GAME_BOXES（各建筑模型的建造碰撞盒，同 gamedata.js 的那张表），顺序同 JS 的 Map
#[allow(clippy::approx_constant)] // 0.318 是量出来的，不是 1/π
pub const GAME_BOXES: [(ItemId, &[GameBox]); 25] = [
    (ItemId(2302), SMELTER_BOX),
    (ItemId(2315), SMELTER_BOX),
    (ItemId(2319), SMELTER_BOX),
    (ItemId(2303), ASSEMBLER_BOX),
    (ItemId(2304), ASSEMBLER_BOX),
    (ItemId(2305), ASSEMBLER_BOX),
    (ItemId(2318), ASSEMBLER_BOX),
    (ItemId(2309), CHEM_BOX),
    (ItemId(2317), CHEM_BOX),
    (
        ItemId(2308),
        &[bx(-1.389, 1.401, -3.104, 2.626, -0.55, 10.35)],
    ),
    (
        ItemId(2310),
        &[
            bx(-4.655, 3.541, -2.4, 2.311, 1.37, 13.03),
            bx(-4.138, 3.502, -2.212, 2.212, 0.0, 2.0),
        ],
    ),
    (ItemId(2901), LAB_BOX),
    (ItemId(2902), LAB_BOX),
    (ItemId(2103), STATION_BOX),
    (ItemId(2104), STATION_BOX),
    (
        ItemId(2212),
        &[
            bx(-2.746, 2.746, -2.746, 2.746, 6.0, 7.0),
            bx(-1.05, 1.068, -1.194, 1.194, 0.0, 6.0),
        ],
    ),
    (ItemId(2201), &[bx(-0.239, 0.239, -0.239, 0.239, 0.0, 5.8)]),
    (ItemId(2204), &[bx(-2.109, 1.154, -3.104, 3.502, -0.5, 3.5)]),
    (
        ItemId(2313),
        &[
            bx(-0.279, 0.279, -1.273, 1.512, 0.0, 0.9),
            bx(-0.279, 0.279, -1.273, 0.318, 0.0, 2.5),
        ],
    ),
    (
        ItemId(2040),
        &[
            bx(-0.398, 0.398, -0.139, 1.094, 0.0, 2.52),
            bx(-0.398, 0.398, -1.154, 1.154, 0.0, 1.0),
        ],
    ),
    (ItemId(2101), &[bx(-1.194, 1.194, -1.194, 1.194, 0.1, 2.5)]),
    (
        ItemId(2102),
        &[bx(-2.328, 2.328, -1.552, 1.552, -0.15, 3.75)],
    ),
    (
        ItemId(2106),
        &[
            bx(-1.791, 1.791, -1.194, 1.194, 0.0, 3.93),
            bx(-1.791, 1.791, -1.791, 1.791, 0.0, 1.4),
        ],
    ),
    (
        ItemId(2107),
        &[bx(-1.233, 1.233, -1.313, 1.313, 0.15, 2.05)],
    ),
    // 四向分流器（模型 38，出图都写这个）：十字，臂长 0.947 格、臂宽 0.995 格，离地 0~2.3 m（game-rules 第 48、66 条）。
    // 规划器不读它（独立检查 emit/check.js 用），照 JS 的表抄全，对拍整张表
    (
        ItemId(2020),
        &[
            bx(-0.4974, 0.4974, -0.947, 0.947, 0.0, 2.3),
            bx(-0.947, 0.947, -0.4974, 0.4974, 0.0, 2.3),
        ],
    ),
];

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

/// BUILDING_BODY 的键，顺序同 JS 的 Map
pub const BUILDING_BODY_IDS: [ItemId; 31] = [
    ItemId(2302),
    ItemId(2315),
    ItemId(2319),
    ItemId(2303),
    ItemId(2304),
    ItemId(2305),
    ItemId(2318),
    ItemId(2309),
    ItemId(2317),
    ItemId(2901),
    ItemId(2902),
    ItemId(2310),
    ItemId(2103),
    ItemId(2104),
    ItemId(2101),
    ItemId(2102),
    ItemId(2106),
    ItemId(2212),
    ItemId(2204),
    ItemId(2311),
    ItemId(2312),
    ItemId(2208),
    ItemId(2209),
    ItemId(2205),
    ItemId(2211),
    ItemId(2210),
    ItemId(3001),
    ItemId(3002),
    ItemId(3003),
    ItemId(3004),
    ItemId(3005),
];

const fn body(w: f64, h: f64, sx: f64, sy: f64) -> Option<Body> {
    Some(Body { w, h, sx, sy })
}

/// BUILDING_BODY.get(id)：工厂取 factory() 的 collider（精炼厂不在里面），物流站 7×7 按 2 × STATION_HALF，储物仓、储液罐取 STORE_BODY，
/// 火力发电厂 6.5 × 3.5（推断框往上挪半格），弹射器、发射井、接收站、枢纽、太阳能板、聚变、人造恒星、五种炮见 JS 注释
pub fn building_body(id: ItemId) -> Option<Body> {
    match id.0 {
        2302 | 2315 | 2319 | 2303 | 2304 | 2305 | 2318 | 2309 | 2317 | 2901 | 2902 | 2310 => {
            debug_assert!(factory_kind(id).is_some());
            let (_, g, _) = geometry(id, Latitude::Equator, None).ok()?;
            let [sx, sy] = g.collider_shift.unwrap_or([0.0, 0.0]);
            body(g.collider[0], g.collider[1], sx, sy)
        }
        2103 | 2104 => body(2.0 * STATION_HALF, 2.0 * STATION_HALF, 0.0, 0.0),
        2101 | 2102 | 2106 => store_body(id).and_then(|b| body(b.w, b.h, 0.0, 0.0)),
        2212 => body(3.0, 3.0, 0.0, 0.0),
        2204 => body(3.5, 6.5, -0.5, 0.0),
        2311 => body(4.34, 4.34, 0.0, 0.0),
        2312 => body(11.94, 9.07, 0.0, 1.43),
        2208 => body(7.48, 7.48, 0.0, 0.0),
        2209 => body(9.31, 9.31, 0.0, 0.0),
        2205 => body(2.79, 2.79, 0.0, 0.0),
        2211 => body(3.5, 6.5, -0.5, 0.0),
        2210 => body(6.84, 6.84, 0.0, 0.0),
        3001 => body(3.1, 3.1, 0.0, 0.0),
        3002 => body(4.3, 4.3, 0.0, 0.2),
        3003 => body(6.13, 6.72, 0.0, -0.5),
        3004 => body(9.55, 9.55, 0.0, 0.0),
        3005 => body(5.17, 5.17, 0.0, 0.0),
        _ => None,
    }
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
