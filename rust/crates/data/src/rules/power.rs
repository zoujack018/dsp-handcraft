//! 供电设施（src/rules/power.js）

use crate::consts::{power_over_z, CELL_M, SUBSTATION_DISK};
use crate::ids::ItemId;
use crate::rules::geometry::{turn_yaw, Rect};
use crate::spacing::Sides;

/// 供电设施的种类（JS 的 POWER 的键）
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum PowerType {
    Tesla,
    Substation,
}

impl PowerType {
    pub fn as_str(self) -> &'static str {
        match self {
            PowerType::Tesla => "tesla",
            PowerType::Substation => "substation",
        }
    }
    pub fn parse(s: &str) -> Option<PowerType> {
        match s {
            "tesla" => Some(PowerType::Tesla),
            "substation" => Some(PowerType::Substation),
            _ => None,
        }
    }
}

/// 一种供电设施：cover 覆盖半径、link 连接距离是游戏里的米数（官方数据；按中心点判覆盖是实测，game-rules 第 9 条）
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct PowerSpec {
    pub name: &'static str,
    pub item_id: ItemId,
    pub model: u32,
    pub size: f64,
    pub cover: f64,
    pub link: f64,
}

/// POWER（键的顺序同 JS）
pub const POWER: [(PowerType, PowerSpec); 2] = [
    (
        PowerType::Tesla,
        PowerSpec {
            name: "电力感应塔",
            item_id: ItemId(2201),
            model: 44,
            size: 1.0,
            cover: 10.0,
            link: 22.0,
        },
    ),
    (
        PowerType::Substation,
        PowerSpec {
            name: "卫星配电站",
            item_id: ItemId(2212),
            model: 68,
            size: 3.0,
            cover: 26.0,
            link: 53.0,
        },
    ),
];

/// POWER[type]
pub fn power_spec(ty: PowerType) -> &'static PowerSpec {
    &POWER[ty as usize].1
}

/// 覆盖：已实测，按中心点判，不扣余量
pub const COVER_MARGIN: f64 = 0.0;
/// 连接：实测 17 格通、18 格不通，和 22 m ÷ 1.2566 = 17.5 一致，不扣
pub const LINK_MARGIN: f64 = 0.0;

/// powerReach 的选项：None 用默认（JS 的解构默认值只在 undefined 时生效）
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct ReachOpts {
    pub cell_m: Option<f64>,
    pub cover_margin: Option<f64>,
    pub link_margin: Option<f64>,
}

/// 覆盖半径与连接距离（格）
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct PowerReach {
    pub cover: f64,
    pub link: f64,
}

/// powerReach：米数按赤道一格 CELL_M 折成格
pub fn power_reach(ty: PowerType, opts: &ReachOpts) -> PowerReach {
    let s = power_spec(ty);
    let cell_m = opts.cell_m.unwrap_or(CELL_M);
    PowerReach {
        cover: s.cover / cell_m - opts.cover_margin.unwrap_or(COVER_MARGIN),
        link: s.link / cell_m - opts.link_margin.unwrap_or(LINK_MARGIN),
    }
}

/// beltHitsPower：第 z 层的带子从供电设施 item 占的格头顶过会不会撞：塔 4.5 层、配电站 5.5 层起能过（game-rules 第 38 条），别的多高都撞
pub fn belt_hits_power(item: ItemId, z: f64) -> bool {
    z < power_over_z(item).unwrap_or(f64::INFINITY) - 1e-6
}

/// inDiskBand：第 z 层落在卫星配电站顶盘那一截高度里（4.18~5.27 层，第 38、41 条）
pub fn in_disk_band(z: f64) -> bool {
    z > SUBSTATION_DISK.lo && z < SUBSTATION_DISK.hi
}

/// 框的四边
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Bounds {
    pub x0: f64,
    pub x1: f64,
    pub y0: f64,
    pub y1: f64,
}

/// padByYaw：工厂自己坐标里的左、右、下、上要再隔开的距离 m（substationPad 的 margin）按朝向 yaw 转到蓝图里，加到框 b 的四边上
pub fn pad_by_yaw(b: &Rect, yaw: f64, m: &Sides) -> Bounds {
    let mut r = Bounds {
        x0: b.x - b.w / 2.0,
        x1: b.x + b.w / 2.0,
        y0: b.y - b.h / 2.0,
        y1: b.y + b.h / 2.0,
    };
    for (d, v) in [
        ([-1.0, 0.0], m.left),
        ([1.0, 0.0], m.right),
        ([0.0, -1.0], m.below),
        ([0.0, 1.0], m.above),
    ] {
        let [wx, wy] = turn_yaw(yaw, d);
        if wx < 0.0 {
            r.x0 -= v;
        } else if wx > 0.0 {
            r.x1 += v;
        } else if wy < 0.0 {
            r.y0 -= v;
        } else {
            r.y1 += v;
        }
    }
    r
}
