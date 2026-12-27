//! 工厂几何（gamedata.js 的 FACTORY_GEOMETRY、GEOMETRY_BY_ID、GEOMETRY_HIGH_LATITUDE、ZONE_GEOMETRY…、factory()、slotPoint）。
//! 数和来由照抄 JS（game-rules 第 16~23、32、35 条，那边注释更全）。单位：格；坐标以工厂中心所在格为原点，y 向上。
//! 带名字、速度的 [`Factory`] 由 [`crate::GameData::factory`] 给；这里的几何不看物品表。

use crate::ids::{ItemId, RecipeId};
use crate::lat::LatZoneKey;
use crate::DataError;

/// 工厂种类（JS 的 kind 字符串）
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum FactoryKind {
    Smelter,
    Assembler,
    Chemical,
    Refinery,
    Collider,
    Lab,
}

impl FactoryKind {
    pub fn as_str(self) -> &'static str {
        match self {
            FactoryKind::Smelter => "smelter",
            FactoryKind::Assembler => "assembler",
            FactoryKind::Chemical => "chemical",
            FactoryKind::Refinery => "refinery",
            FactoryKind::Collider => "collider",
            FactoryKind::Lab => "lab",
        }
    }
    pub fn parse(s: &str) -> Option<FactoryKind> {
        Some(match s {
            "smelter" => FactoryKind::Smelter,
            "assembler" => FactoryKind::Assembler,
            "chemical" => FactoryKind::Chemical,
            "refinery" => FactoryKind::Refinery,
            "collider" => FactoryKind::Collider,
            "lab" => FactoryKind::Lab,
            _ => return None,
        })
    }
}

/// 化工厂、量子化工厂、精炼厂用哪套间距（JS 的 latitude：'high' 加宽，别的都按 'equator'）
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Latitude {
    Equator,
    High,
}

impl Latitude {
    pub fn as_str(self) -> &'static str {
        match self {
            Latitude::Equator => "equator",
            Latitude::High => "high",
        }
    }
}

/// 分拣器接工厂的哪一侧（JS 的 'bottom' / 'top'）
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Side {
    Bottom,
    Top,
}

impl Side {
    pub fn as_str(self) -> &'static str {
        match self {
            Side::Bottom => "bottom",
            Side::Top => "top",
        }
    }
}

/// 工厂建筑编号 → 种类（JS 的 FACTORY_KIND，按编号从小到大）
pub const FACTORY_KIND: [(ItemId, FactoryKind); 13] = [
    (ItemId(2302), FactoryKind::Smelter),
    (ItemId(2303), FactoryKind::Assembler),
    (ItemId(2304), FactoryKind::Assembler),
    (ItemId(2305), FactoryKind::Assembler),
    (ItemId(2308), FactoryKind::Refinery),
    (ItemId(2309), FactoryKind::Chemical),
    (ItemId(2310), FactoryKind::Collider),
    (ItemId(2315), FactoryKind::Smelter),
    (ItemId(2317), FactoryKind::Chemical),
    (ItemId(2318), FactoryKind::Assembler),
    (ItemId(2319), FactoryKind::Smelter),
    (ItemId(2901), FactoryKind::Lab),
    (ItemId(2902), FactoryKind::Lab),
];

/// FACTORY_KIND[id]
pub fn factory_kind(id: ItemId) -> Option<FactoryKind> {
    FACTORY_KIND.iter().find(|(k, _)| *k == id).map(|(_, v)| *v)
}

/// 一侧的槽位表：分拣器所在列（相对工厂中心）→ 槽位号。顺序同 JS 的 Object.keys（非负的从小到大，负的按写的顺序在后）
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct SideSlots {
    n: u8,
    at: [(i32, u32); 3],
}

impl SideSlots {
    const fn new(at: &[(i32, u32)]) -> SideSlots {
        let mut a = [(0, 0); 3];
        let mut i = 0;
        while i < at.len() {
            a[i] = at[i];
            i += 1;
        }
        SideSlots {
            n: at.len() as u8,
            at: a,
        }
    }
    /// slots[side][off]：off 是 JS 的数，按属性键查，所以 -0 和 0 一样、带小数的查不到
    pub fn get(&self, off: f64) -> Option<u32> {
        self.iter().find(|(o, _)| *o as f64 == off).map(|(_, s)| s)
    }
    /// (列偏移, 槽位号)，JS 的 Object.entries 顺序
    pub fn iter(&self) -> impl Iterator<Item = (i32, u32)> + '_ {
        self.at[..self.n as usize].iter().copied()
    }
    pub fn len(&self) -> usize {
        self.n as usize
    }
    pub fn is_empty(&self) -> bool {
        self.n == 0
    }
}

/// 工厂上下两侧的槽位表
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Slots {
    pub bottom: SideSlots,
    pub top: SideSlots,
}

impl Slots {
    pub fn side(&self, side: Side) -> &SideSlots {
        match side {
            Side::Bottom => &self.bottom,
            Side::Top => &self.top,
        }
    }
}

/// 槽位的精确位置（槽位号 0~11 → [dx, dy]，相对工厂中心）；研究站、对撞机、精炼厂才有
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct SlotPos([Option<[f64; 2]>; 12]);

impl SlotPos {
    const fn new(at: &[(u32, [f64; 2])]) -> SlotPos {
        let mut a = [None; 12];
        let mut i = 0;
        while i < at.len() {
            a[at[i].0 as usize] = Some(at[i].1);
            i += 1;
        }
        SlotPos(a)
    }
    /// slotPos[slot]
    pub fn get(&self, slot: u32) -> Option<[f64; 2]> {
        self.0.get(slot as usize).copied().flatten()
    }
    /// (槽位号, [dx, dy])，槽位号从小到大（JS 的 Object.keys 顺序）
    pub fn iter(&self) -> impl Iterator<Item = (u32, [f64; 2])> + '_ {
        self.0
            .iter()
            .enumerate()
            .filter_map(|(i, p)| p.map(|p| (i as u32, p)))
    }
}

/// 工厂（JS 的 factory() 的结果）：几何字段见 gamedata.js 的 FACTORY_GEOMETRY 注释。
/// JS 里没有的键是 None：tap（对撞机才有）、slot_pos、collider_shift、level_z（研究站）、zone / latitude（见 factory()）
#[derive(Clone, Debug, PartialEq)]
pub struct Factory {
    pub id: ItemId,
    pub name: String,
    pub speed: f64,
    pub kind: FactoryKind,
    pub pitch: f64,
    pub center: f64,
    pub trailing: f64,
    pub body_width: f64,
    pub body_below: f64,
    pub body_above: f64,
    pub edge_below: f64,
    pub edge_above: f64,
    pub edge_shift_below: f64,
    pub slots: Slots,
    pub slot_pos: Option<SlotPos>,
    pub tap: Option<f64>,
    pub collider: [f64; 2],
    pub collider_shift: Option<[f64; 2]>,
    pub level_z: Option<f64>,
    pub supported: bool,
    pub body_height: f64,
    pub zone: Option<LatZoneKey>,
    pub latitude: Option<Latitude>,
}

impl Factory {
    /// slotPoint(this, side, off)
    pub fn slot_point(&self, side: Side, off: f64) -> SlotPoint {
        slot_point(self, side, off)
    }
}

/// 几何部分（不看物品表）
#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct Geo {
    pub pitch: f64,
    pub center: f64,
    pub trailing: f64,
    pub body_width: f64,
    pub body_below: f64,
    pub body_above: f64,
    pub edge_below: f64,
    pub edge_above: f64,
    pub edge_shift_below: f64,
    pub slots: Slots,
    pub slot_pos: Option<SlotPos>,
    pub tap: Option<f64>,
    pub collider: [f64; 2],
    pub collider_shift: Option<[f64; 2]>,
    pub level_z: Option<f64>,
    pub supported: bool,
}

/// 覆盖几项（JS 里 { ...base, ...覆盖 }）
#[derive(Clone, Copy, Default)]
struct Ov {
    pitch: Option<f64>,
    center: Option<f64>,
    trailing: Option<f64>,
    body_width: Option<f64>,
    collider: Option<[f64; 2]>,
}

const fn ov(
    pitch: Option<f64>,
    center: Option<f64>,
    trailing: Option<f64>,
    body_width: Option<f64>,
) -> Ov {
    Ov {
        pitch,
        center,
        trailing,
        body_width,
        collider: None,
    }
}

impl Geo {
    fn apply(&mut self, o: Ov) {
        if let Some(v) = o.pitch {
            self.pitch = v;
        }
        if let Some(v) = o.center {
            self.center = v;
        }
        if let Some(v) = o.trailing {
            self.trailing = v;
        }
        if let Some(v) = o.body_width {
            self.body_width = v;
        }
        if let Some(v) = o.collider {
            self.collider = v;
        }
    }
}

// 熔炉、制造台：3×3，槽位下 1→6 0→7 −1→8、上 −1→0 0→1 1→2（antian369 验证过的写法）
const SLOTS_3X3: Slots = Slots {
    bottom: SideSlots::new(&[(0, 7), (1, 6), (-1, 8)]),
    top: SideSlots::new(&[(0, 1), (1, 2), (-1, 0)]),
};

include!(concat!(env!("OUT_DIR"), "/colliders.rs"));

/// FACTORY_GEOMETRY[kind]
fn base_geo(kind: FactoryKind) -> Geo {
    // BOX3：熔炉、制造台共用的那几项
    let box3 = |pitch: f64, center: f64, collider: [f64; 2]| Geo {
        pitch,
        center,
        trailing: 0.0,
        body_width: 3.0,
        body_below: 1.0,
        body_above: 1.0,
        edge_below: 1.0,
        edge_above: 1.0,
        edge_shift_below: 0.0,
        slots: SLOTS_3X3,
        slot_pos: None,
        tap: None,
        collider,
        collider_shift: None,
        level_z: None,
        supported: true,
    };
    match kind {
        FactoryKind::Smelter => box3(3.0, 1.0, SMELTER),
        // 制造台碰撞体约 3.2×3.2，3 格间距会重叠，所以取 4
        FactoryKind::Assembler => box3(4.0, 2.0, ASSEMBLER),
        // 化工厂：antian 的模板，下侧落点往上挪 0.284；碰撞体 6.8 × 4、往上偏 0.5（game-rules 第 19 条）
        FactoryKind::Chemical => Geo {
            pitch: 7.0,
            center: 3.0,
            trailing: 0.0,
            body_width: 7.0,
            body_below: 1.0,
            body_above: 2.0,
            edge_below: 1.0,
            edge_above: 2.0,
            edge_shift_below: 0.284,
            slots: Slots {
                bottom: SideSlots::new(&[(0, 5), (1, 4), (-1, 6)]),
                top: SideSlots::new(&[(0, 1), (1, 2), (-1, 0)]),
            },
            slot_pos: None,
            tap: None,
            collider: CHEMICAL,
            collider_shift: Some(CHEMICAL_SHIFT),
            level_z: None,
            supported: true,
        },
        // 原油精炼厂（game-rules 第 32 条）：北边没有口，只接下侧
        FactoryKind::Refinery => Geo {
            pitch: 3.0,
            center: 1.0,
            trailing: 0.0,
            body_width: 3.0,
            body_below: 3.0,
            body_above: 2.0,
            edge_below: 3.0,
            edge_above: 2.0,
            edge_shift_below: 0.0,
            slots: Slots {
                bottom: SideSlots::new(&[(0, 7), (1, 8), (-1, 6)]),
                top: SideSlots::new(&[]),
            },
            slot_pos: Some(SlotPos::new(&[
                (6, [-0.782, -2.866]),
                (7, [0.0, -2.862]),
                (8, [0.782, -2.866]),
                (0, [0.88, -0.799]),
                (1, [0.887, -0.004]),
                (2, [0.895, 0.791]),
                (3, [-0.895, 0.791]),
                (4, [-0.887, -0.004]),
                (5, [-0.88, -0.799]),
            ])),
            tap: None,
            collider: REFINERY,
            collider_shift: Some(REFINERY_SHIFT),
            level_z: None,
            supported: true,
        },
        // 微型粒子对撞机：间距 9、块左边空 1 列，槽位挤在中心左边，只有 x−2、x−1 两列能接（game-rules 第 16、19~21 条）
        FactoryKind::Collider => Geo {
            pitch: 9.0,
            center: 5.0,
            trailing: 1.0,
            body_width: 9.0,
            body_below: 2.0,
            body_above: 2.0,
            edge_below: 2.0,
            edge_above: 2.0,
            edge_shift_below: 0.0,
            slots: Slots {
                bottom: SideSlots::new(&[(-2, 7), (-1, 8)]),
                top: SideSlots::new(&[(-2, 1), (-1, 0)]),
            },
            slot_pos: Some(SlotPos::new(&[
                (0, [-0.803, 1.828]),
                (1, [-1.605, 1.827]),
                (2, [-2.407, 1.826]),
                (6, [-2.401, -1.831]),
                (7, [-1.6, -1.83]),
                (8, [-0.8, -1.829]),
                (3, [-3.849, 0.789]),
                (4, [-3.847, -0.006]),
                (5, [-3.844, -0.801]),
            ])),
            tap: Some(-2.0),
            collider: COLLIDER,
            collider_shift: Some(COLLIDER_SHIFT),
            level_z: None,
            supported: true,
        },
        // 研究站：间距 5（game-rules 第 18 条），上侧 0/1/2 号从右到左；能竖着叠，每层高 3
        FactoryKind::Lab => Geo {
            pitch: 5.0,
            center: 2.0,
            trailing: 0.0,
            body_width: 5.0,
            body_below: 2.0,
            body_above: 2.0,
            edge_below: 2.0,
            edge_above: 2.0,
            edge_shift_below: 0.0,
            slots: Slots {
                bottom: SideSlots::new(&[(0, 7), (1, 8), (-1, 6)]),
                top: SideSlots::new(&[(0, 1), (1, 0), (-1, 2)]),
            },
            slot_pos: Some(SlotPos::new(&[
                (0, [0.803, 1.828]),
                (1, [0.0, 1.829]),
                (2, [-0.803, 1.828]),
                (6, [-0.8, -1.829]),
                (7, [0.0, -1.829]),
                (8, [0.8, -1.829]),
                (3, [-1.844, 0.794]),
                (4, [-1.843, 0.0]),
                (5, [-1.842, -0.796]),
                (9, [1.842, -0.796]),
                (10, [1.843, 0.0]),
                (11, [1.844, 0.794]),
            ])),
            tap: None,
            collider: LAB,
            collider_shift: None,
            level_z: Some(3.0),
            supported: true,
        },
    }
}

const N: Option<f64> = None;
const fn s(v: f64) -> Option<f64> {
    Some(v)
}

/// GEOMETRY_BY_ID：量子化工厂比化工厂宽（game-rules 第 23 条）
fn by_id(id: ItemId) -> Ov {
    match id.0 {
        2317 => Ov {
            collider: Some(QUANTUM),
            ..ov(s(8.0), s(4.0), s(1.0), s(9.0))
        },
        _ => Ov::default(),
    }
}

/// GEOMETRY_HIGH_LATITUDE：化工厂、量子化工厂、精炼厂的高纬度版（每台左右各多留 1 格，game-rules 第 26 条）
fn high_lat(id: ItemId) -> Option<Ov> {
    Some(match id.0 {
        2309 => ov(s(8.0), s(4.0), s(1.0), s(9.0)),
        2317 => ov(s(10.0), s(5.0), s(1.0), s(11.0)),
        2308 => ov(s(4.0), s(2.0), s(1.0), s(5.0)),
        _ => return None,
    })
}

/// ZONE_GEOMETRY：按纬度区排（中纬、高纬、极地）时换的几何（game-rules 第 35 条）
fn zone_geo(id: ItemId) -> Ov {
    match id.0 {
        2309 | 2317 => ov(s(8.0), s(4.0), s(1.0), s(9.0)),
        2308 => ov(s(4.0), s(2.0), s(1.0), s(5.0)),
        2310 => ov(s(10.0), s(6.0), s(2.0), s(11.0)),
        2901 | 2902 => ov(s(6.0), N, N, N),
        _ => Ov::default(),
    }
}

/// ZONE_GEOMETRY_EQUATOR：赤道那区（让开了带边上 15 行）换的
fn zone_geo_equator(id: ItemId) -> Ov {
    match id.0 {
        2309 => ov(s(8.0), N, N, N),
        2308 => ov(s(4.0), N, N, N),
        2310 => ov(s(9.0), s(6.0), s(3.0), s(11.0)),
        _ => Ov::default(),
    }
}

/// POLAR_GEOMETRY：极地再加的，制造台按本体 5 列占格子
fn polar_geo(id: ItemId) -> Ov {
    match id.0 {
        2303 | 2304 | 2305 | 2318 => ov(N, N, s(1.0), s(5.0)),
        _ => Ov::default(),
    }
}

/// hasHighLatitude：这台工厂有没有高纬度版（化工厂、量子化工厂、原油精炼厂）
pub fn has_high_latitude(id: ItemId) -> bool {
    high_lat(id).is_some()
}

/// factory() 的几何部分：(种类, 几何, 用没用高纬度版)。zone 给了就不看 latitude
pub(crate) fn geometry(
    id: ItemId,
    latitude: Latitude,
    zone: Option<LatZoneKey>,
) -> Result<(FactoryKind, Geo, bool), DataError> {
    let kind = factory_kind(id).ok_or(DataError::UnknownFactory(id))?;
    let high = if zone.is_none() && latitude == Latitude::High {
        high_lat(id)
    } else {
        None
    };
    let mut g = base_geo(kind);
    g.apply(by_id(id));
    if let Some(h) = high {
        g.apply(h);
    }
    if let Some(z) = zone {
        g.apply(if z == LatZoneKey::Equator {
            zone_geo_equator(id)
        } else {
            zone_geo(id)
        });
        if z == LatZoneKey::Polar {
            g.apply(polar_geo(id));
        }
    }
    Ok((kind, g, high.is_some()))
}

/// 拼成 factory() 的结果（名字、速度从物品表来）
pub(crate) fn make_factory(
    id: ItemId,
    name: String,
    speed: f64,
    latitude: Latitude,
    zone: Option<LatZoneKey>,
) -> Result<Factory, DataError> {
    let (kind, g, high) = geometry(id, latitude, zone)?;
    Ok(Factory {
        id,
        name,
        speed,
        kind,
        pitch: g.pitch,
        center: g.center,
        trailing: g.trailing,
        body_width: g.body_width,
        body_below: g.body_below,
        body_above: g.body_above,
        edge_below: g.edge_below,
        edge_above: g.edge_above,
        edge_shift_below: g.edge_shift_below,
        slots: g.slots,
        slot_pos: g.slot_pos,
        tap: g.tap,
        collider: g.collider,
        collider_shift: g.collider_shift,
        level_z: g.level_z,
        supported: g.supported,
        // (bodyBelow ?? 1) + (bodyAbove ?? 1) + 1
        body_height: g.body_below + g.body_above + 1.0,
        zone,
        latitude: if zone.is_none() && has_high_latitude(id) {
            Some(if high {
                Latitude::High
            } else {
                Latitude::Equator
            })
        } else {
            None
        },
    })
}

/// 精炼厂只排等离子精炼（REFINERY_RECIPES）：X 射线裂解、重整精炼的原料里有自己的产物
const REFINERY_RECIPES: [RecipeId; 1] = [RecipeId(16)];

/// kindOk：这种工厂排得了、精炼厂只认等离子精炼
pub(crate) fn kind_ok(f: ItemId, recipe: RecipeId) -> bool {
    match factory_kind(f) {
        Some(k) => {
            base_geo(k).supported
                && (k != FactoryKind::Refinery || REFINERY_RECIPES.contains(&recipe))
        }
        None => false,
    }
}

/// plannable：这道配方在这种工厂里能不能排（精炼厂只认等离子精炼）
pub fn plannable(recipe: RecipeId, factory: ItemId) -> bool {
    kind_ok(factory, recipe)
}

/// labSide 的结果：夹带那一列离研究站中心几格（off）、侧面分拣器带子那头离中心几格（reach）
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct LabSide {
    pub off: f64,
    pub reach: f64,
}

/// labSide：研究站侧面分拣器（夹带）在纬度区 zone 里怎么写（game-rules 第 64 条，同 gamedata.js 的 labSide）。侧面槽离中心 1.844 格
/// （LAB_GAP.left 那个槽的 x，米数固定），带子那头离中心 reach 格时跨 reach − 1.844 / k 格（k 是那里的东西向格宽），要在这区最窄的格上
/// ≥ 0.9、最宽的格上 ≤ 1.48，长度才一直是 1。中心外 3 格够就 3；中纬、高纬往外多伸一点；极地凑不拢，夹带挪到中心外 4 格（长 2）。
/// zone 是 JS 的 latZone(zone)（没给区时 None：两头都按赤道 1）。规划器的组里记着 JS 算好的 gapOff、gapReach（plan/graph.js），这里给对拍和以后建图用
pub fn lab_side(zone: Option<&crate::lat::Zone>) -> LabSide {
    let side = base_geo(FactoryKind::Lab)
        .slot_pos
        .and_then(|p| p.get(crate::LAB_GAP.left))
        .expect("研究站有 LAB_GAP.left 那个槽")[0]
        .abs();
    let kmin = zone.map_or(1.0, |z| z.ew);
    let kmax = zone.map_or(1.0, |z| crate::lat::widest_ew(z, 1.0));
    let ok = |r: f64| r - side / kmin >= 0.9 && r - side / kmax <= 1.48;
    if ok(3.0) {
        return LabSide {
            off: 3.0,
            reach: 3.0,
        };
    }
    let lo = 0.9 + side / kmin;
    let hi = 1.48 + side / kmax;
    if lo <= hi && hi < 3.45 {
        return LabSide {
            off: 3.0,
            reach: crate::jsm::round(((lo + hi) / 2.0) * 1000.0) / 1000.0,
        };
    }
    LabSide {
        off: 4.0,
        reach: 4.0,
    }
}

/// slotPoint 的结果：槽位号（没有时 None，JS 的 undefined）和落点相对工厂中心的偏移
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct SlotPoint {
    pub slot: Option<u32>,
    pub dx: f64,
    pub dy: f64,
}

/// slotPoint：分拣器在工厂一端的落点（相对工厂中心）。off = 分拣器所在列 − 工厂中心（JS 的数，-0 原样进 dx）。
/// 有 slotPos 的工厂用槽位的精确位置，别的落在本列、y 为 ±edge（下侧再加 edgeShiftBelow）
pub fn slot_point(g: &Factory, side: Side, off: f64) -> SlotPoint {
    let slot = g.slots.side(side).get(off);
    if let Some(p) = slot.and_then(|s| g.slot_pos.as_ref().and_then(|sp| sp.get(s))) {
        return SlotPoint {
            slot,
            dx: p[0],
            dy: p[1],
        };
    }
    let dy = match side {
        Side::Bottom => -g.edge_below + g.edge_shift_below,
        Side::Top => g.edge_above,
    };
    SlotPoint { slot, dx: off, dy }
}
