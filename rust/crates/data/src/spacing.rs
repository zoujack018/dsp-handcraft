//! 物流站、供电设施的间距和让位（gamedata.js 的 stationSpan、stationEwX、stationEwRatio、powerGap、powerApart、powerCells、
//! powerHugs、substationPad、zonePowerPad、diskReach；game-rules 第 17~21、25、28、32、38、39、41 条）

use std::f64::consts::SQRT_2;
use std::ops::Deref;

use crate::boxes::game_boxes;
use crate::consts::{
    BELT_BALL, CELL_M, LEVEL_M, POLE_M, POLE_PAD, STATION_EW, SUBSTATION_DISK, SUBSTATION_EW,
    SUBSTATION_GAP,
};
use crate::factory::{Factory, FactoryKind};
use crate::ids::ItemId;
use crate::jsm;
use crate::lat::{LatBand, ROW_RAD};

/// 电力感应塔
pub const TESLA: ItemId = ItemId(2201);
/// 卫星配电站
pub const SUBSTATION: ItemId = ItemId(2212);

/// stationSpan：两座站中心偏 (dx, dy) 格（dx 东西）按最窄格宽 ew 折算后的格数，和 STATION_GAP 比。JS 里 ew 默认 STATION_EW_RATIO
pub fn station_span(dx: f64, dy: f64, ew: f64) -> f64 {
    jsm::hypot(&[dx * ew, dy])
}

/// stationEwX：按纬度区排时（ew 东西向最窄的格宽，JS 默认 1）卫星配电站的格子离物流站中心东西向多少列以内不行
pub fn station_ew_x(ew: f64) -> f64 {
    jsm::max(STATION_EW.x, ((3.183 + 2.746) / ew - 1e-9).ceil() - 2.0)
}

/// stationEwRatio：两座物流站按哪个东西向格宽折算：ew 没给（JS 里假值：undefined、0、NaN）或不比 STATION_EW_RATIO 窄时用 STATION_EW_RATIO
pub fn station_ew_ratio(ew: Option<f64>) -> f64 {
    match ew {
        Some(e) if e != 0.0 && e < crate::lat::STATION_EW_RATIO => e,
        _ => crate::lat::STATION_EW_RATIO,
    }
}

/// powerGap：两座供电设施中心的最小直线距离（格）：两座配电站 SUBSTATION_GAP，别的 2√2
pub fn power_gap(a: ItemId, b: ItemId) -> f64 {
    if a == SUBSTATION && b == SUBSTATION {
        SUBSTATION_GAP
    } else {
        SQRT_2 * 2.0
    }
}

/// poleApart：两根电线杆东西隔 dx、南北隔 dy 格（kx、ky 是两维各自一格是赤道一格的几倍，JS 默认 1）够不够 POLE_M（加 POLE_PAD；game-rules 第 41 条）
pub fn pole_apart(dx: f64, dy: f64, kx: f64, ky: f64) -> bool {
    jsm::hypot(&[dx * kx, dy * ky]) * CELL_M >= POLE_M + POLE_PAD - 1e-9
}

/// poleFailDeg：两根电线杆偏 (dx, dy) 格（dx 东西）时，高 rows 行的单区蓝图从赤道往北第一次不够 POLE_M 的纬度（°）：逐条够高的纬度带、
/// 带里逐行看（格宽 cos 纬度 × 1000 ÷ 那条带一圈的格数），都够时 None。bands 在 JS 里默认 LAT_BANDS（只给独立检查用，规划器不读）
pub fn pole_fail_deg(dx: f64, dy: f64, rows: f64, bands: &[LatBand]) -> Option<f64> {
    for b in bands {
        if b.hi - b.lo + 1.0 < jsm::max(rows, dy.abs() + 1.0) {
            continue;
        }
        let mut r = jsm::max(0.0, b.lo);
        while r <= b.hi {
            if !pole_apart(dx, dy, (jsm::cos(r * ROW_RAD) * 1000.0) / b.cells, 1.0) {
                return Some(jsm::fixed(r * 0.36, 1));
            }
            r += 1.0;
        }
    }
    None
}

/// powerApart：两座供电设施中心偏 (dx, dy) 格能不能这样放：两座配电站要南北隔 6 或东西隔 7；别的按直线距离 powerGap，
/// 再按 k = [kx, ky]（[`pole_apart`]，东西向那维是要贴的纬度区最窄的格）够 3.5 m。JS 不给 k（null）时按赤道，和只按 powerGap 一样
pub fn power_apart(a: ItemId, b: ItemId, dx: f64, dy: f64, k: Option<[f64; 2]>) -> bool {
    if a == SUBSTATION && b == SUBSTATION {
        return dy.abs() >= SUBSTATION_GAP || dx.abs() >= SUBSTATION_EW;
    }
    dx * dx + dy * dy >= jsm::pow(power_gap(a, b), 2.0) - 1e-9
        && k.is_none_or(|k| pole_apart(dx, dy, k[0], k[1]))
}

/// powerCells 的结果：最多 9 格，当切片用
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct PowerCells {
    buf: [[f64; 2]; 9],
    n: usize,
}

impl Deref for PowerCells {
    type Target = [[f64; 2]];
    fn deref(&self) -> &[[f64; 2]] {
        &self.buf[..self.n]
    }
}

/// powerCells：供电设施中心在 (x, y) 时占的格子：卫星配电站 3×3（dx 外层、dy 内层，各 −1、0、1），别的 1 格
pub fn power_cells(item: ItemId, x: f64, y: f64) -> PowerCells {
    let mut c = PowerCells {
        buf: [[0.0; 2]; 9],
        n: 0,
    };
    if item != SUBSTATION {
        c.buf[0] = [x, y];
        c.n = 1;
        return c;
    }
    for dx in [-1.0, 0.0, 1.0] {
        for dy in [-1.0, 0.0, 1.0] {
            c.buf[c.n] = [x + dx, y + dy];
            c.n += 1;
        }
    }
    c
}

/// 供电规则读的组字段（JS 里的 g：graph.js 的组、factory() 的结果，或检查里临时拼的 { kind, levels }）。
/// None = JS 里没有这个键（undefined）
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct GroupGeo {
    pub kind: Option<FactoryKind>,
    pub factory_id: Option<ItemId>,
    /// 研究站一叠几层（g.levels，没有按 1）
    pub levels: Option<f64>,
    /// 研究站每层高几（g.levelZ，假值按 3）
    pub level_z: Option<f64>,
    /// 按纬度区排时那区最窄的格宽（g.latEw，假值 = 不按纬度区）
    pub lat_ew: Option<f64>,
    pub body_width: Option<f64>,
    pub body_below: Option<f64>,
    pub body_above: Option<f64>,
}

impl GroupGeo {
    /// 直接把 factory() 的结果当 g（onetower、检查里这样用）：没有 factoryId、levels、latEw
    pub fn raw_factory(f: &Factory) -> GroupGeo {
        GroupGeo {
            kind: Some(f.kind),
            factory_id: None,
            levels: None,
            level_z: f.level_z,
            lat_ew: None,
            body_width: Some(f.body_width),
            body_below: Some(f.body_below),
            body_above: Some(f.body_above),
        }
    }
    /// graph.js 的组：factoryId、levels（研究站一叠几层，别的 1）、levelZ（f.levelZ ?? 0）、按纬度区排时的 latEw
    pub fn graph_group(f: &Factory, levels: f64, lat_ew: Option<f64>) -> GroupGeo {
        GroupGeo {
            factory_id: Some(f.id),
            levels: Some(levels),
            level_z: Some(f.level_z.unwrap_or(0.0)),
            lat_ew,
            ..GroupGeo::raw_factory(f)
        }
    }
}

/// powerHugs：供电设施能不能紧贴工厂本体放：塔都可以；卫星配电站只紧挨熔炉、制造台、单层研究站
pub fn power_hugs(power: ItemId, g: &GroupGeo) -> bool {
    if power == SUBSTATION {
        return matches!(g.kind, Some(FactoryKind::Smelter | FactoryKind::Assembler))
            || (g.kind == Some(FactoryKind::Lab) && g.levels.unwrap_or(1.0) <= 1.0);
    }
    true
}

/// 四边（工厂自己的左、右、下、上）
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Sides {
    pub left: f64,
    pub right: f64,
    pub below: f64,
    pub above: f64,
}

const fn sides(left: f64, right: f64, below: f64, above: f64) -> Sides {
    Sides {
        left,
        right,
        below,
        above,
    }
}

/// substationPad 的结果：pad 规划器在工厂本体外多算占用的格数，margin 独立检查里配电站和工厂碰撞体之间至少要隔的距离（能贴的是 None）
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct SubstationPad {
    pub pad: Sides,
    pub margin: Option<Sides>,
}

fn substation_pad0(g: &GroupGeo) -> SubstationPad {
    let levels = g.levels.unwrap_or(1.0);
    // 化工厂左边、下沿紧贴撞；叠层研究站四周都留；对撞机左、下按隔 2 留（推断）；精炼厂南边隔 1 行（game-rules 第 25、28、32 条）
    match g.kind {
        Some(FactoryKind::Chemical) => SubstationPad {
            pad: sides(1.0, 0.0, 1.0, 0.0),
            margin: Some(sides(0.5, 0.0, 0.5, 0.0)),
        },
        Some(FactoryKind::Lab) if levels > 1.0 => SubstationPad {
            pad: sides(1.0, 1.0, 1.0, 1.0),
            margin: Some(sides(1.0, 1.0, 1.0, 1.0)),
        },
        Some(FactoryKind::Collider) => SubstationPad {
            pad: sides(2.0, 1.0, 2.0, 1.0),
            margin: Some(sides(1.5, 0.5, 1.5, 0.5)),
        },
        Some(FactoryKind::Refinery) => SubstationPad {
            pad: sides(2.0, 2.0, 1.0, 2.0),
            margin: Some(sides(1.5, 1.5, 1.0, 1.5)),
        },
        Some(FactoryKind::Smelter | FactoryKind::Assembler | FactoryKind::Lab) => SubstationPad {
            pad: sides(0.0, 0.0, 0.0, 0.0),
            margin: None,
        },
        None => SubstationPad {
            pad: sides(1.0, 1.0, 0.0, 0.0),
            margin: None,
        },
    }
}

/// substationPad：卫星配电站离各种工厂要留多远（按纬度区排时再和 zonePowerPad 取大的）
pub fn substation_pad(g: &GroupGeo) -> SubstationPad {
    let r = substation_pad0(g);
    let Some(z) = zone_power_pad(SUBSTATION, g) else {
        return r;
    };
    let below = z.below.unwrap_or(0.0);
    let above = z.above.unwrap_or(0.0);
    // ['left', 'right', 'below', 'above'].some((k) => z[k] > r.pad[k])：配电站的 z 四个键都有
    if !(z.left > r.pad.left || z.right > r.pad.right || below > r.pad.below || above > r.pad.above)
    {
        return r;
    }
    SubstationPad {
        pad: sides(
            jsm::max(r.pad.left, z.left),
            jsm::max(r.pad.right, z.right),
            jsm::max(r.pad.below, below),
            jsm::max(r.pad.above, above),
        ),
        margin: r.margin,
    }
}

/// zonePowerPad 的结果：东西向多让几格；卫星配电站另有上下多让的行（塔没有这两个键，None）
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct ZonePad {
    pub left: f64,
    pub right: f64,
    pub below: Option<f64>,
    pub above: Option<f64>,
}

/// JS 的真假：undefined、0、NaN 是假
fn truthy(v: Option<f64>) -> Option<f64> {
    v.filter(|x| *x != 0.0 && !x.is_nan())
}

/// zonePowerPad：按纬度区排时（g.latEw）供电设施 power 离这组工厂东西向还要在本体外多让几格（照游戏建造盒，高度有交叠的才算）；
/// 不按纬度区排、或工厂、设施没有建造盒的数时 None
pub fn zone_power_pad(power: ItemId, g: &GroupGeo) -> Option<ZonePad> {
    let lat_ew = truthy(g.lat_ew)?;
    let fb = game_boxes(g.factory_id?)?;
    let pb = game_boxes(power)?;
    let lift = if g.kind == Some(FactoryKind::Lab) {
        LEVEL_M * truthy(g.level_z).unwrap_or(3.0) * (g.levels.unwrap_or(1.0) - 1.0)
    } else {
        0.0
    };
    let (mut east, mut west, mut north, mut south) = (0.0, 0.0, 0.0, 0.0);
    for b in fb {
        for f in pb {
            if !(b.z0 < f.z1 && f.z0 < b.z1 + lift) {
                continue;
            }
            east = jsm::max(east, (b.x1 - f.x0) / lat_ew);
            west = jsm::max(west, (f.x1 - b.x0) / lat_ew);
            north = jsm::max(north, b.y1 - f.y0);
            south = jsm::max(south, f.y1 - b.y0);
        }
    }
    let hw = (g.body_width.unwrap_or(3.0) - 1.0) / 2.0;
    let near = if power == SUBSTATION { 1.0 } else { 0.0 }; // 设施中心离它占的最近那格几格（配电站 3×3）
    let pad = |k: f64| jsm::max(0.0, (k - 1e-9).ceil() - 1.0 - near - hw);
    // 上下多让的行只占本体那几列加左右让的列（plan/power.js 的 mark），照南北够不着的行数补
    let rows = |k: f64, body: f64| jsm::max(0.0, (k - 1e-9).ceil() - 1.0 - near - body);
    Some(if power == SUBSTATION {
        ZonePad {
            left: pad(west),
            right: pad(east),
            below: Some(rows(south, g.body_below.unwrap_or(1.0))),
            above: Some(rows(north, g.body_above.unwrap_or(1.0))),
        }
    } else {
        ZonePad {
            left: pad(west),
            right: pad(east),
            below: None,
            above: None,
        }
    })
}

/// diskReach 的结果：顶盘那一截高度的带子离配电站中心东西 x、南北 y 格以内不行
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct DiskReach {
    pub x: f64,
    pub y: f64,
}

/// diskReach：赤道上两个方向都是 SUBSTATION_DISK.reach；ew 是东西向最窄的格宽（JS 默认 1），顶盘半宽 2.746 加带子碰撞球 0.23 m
pub fn disk_reach(ew: f64) -> DiskReach {
    DiskReach {
        x: jsm::max(
            SUBSTATION_DISK.reach,
            ((2.746 + BELT_BALL.r / CELL_M) / ew - 1e-9).ceil() - 1.0,
        ),
        y: SUBSTATION_DISK.reach,
    }
}
