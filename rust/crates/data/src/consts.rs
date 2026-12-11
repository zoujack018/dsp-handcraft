//! gamedata.js 里的常数和小表（数和来由照抄 JS，那边的注释更全）。
//! JS 里用整数当键的对象（{2302: 3, …}）这里写成 (键, 值) 的数组，顺序同 JS 的 Object.keys（整数键从小到大），查用同名的小写函数。

use crate::ids::ItemId;

/// 蓝图头里写的游戏版本
pub const GAME_VERSION: &str = "0.10.32.25552";
/// 空间翘曲器
pub const WARPER: ItemId = ItemId(1210);

/// 增产剂一级：extra 增产多出的比例、speed 加速的比例、sprays 一个能喷几个原料
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct SprayLevel {
    pub level: u32,
    pub item: ItemId,
    pub name: &'static str,
    pub extra: f64,
    pub speed: f64,
    pub sprays: f64,
}

/// 增产剂 Mk.I~Mk.III（下标 = 等级，0 是 None，同 JS 的 null）
pub const SPRAY_LEVELS: [Option<SprayLevel>; 4] = [
    None,
    Some(SprayLevel {
        level: 1,
        item: ItemId(1141),
        name: "增产剂 Mk.I",
        extra: 0.125,
        speed: 0.25,
        sprays: 12.0,
    }),
    Some(SprayLevel {
        level: 2,
        item: ItemId(1142),
        name: "增产剂 Mk.II",
        extra: 0.2,
        speed: 0.5,
        sprays: 24.0,
    }),
    Some(SprayLevel {
        level: 3,
        item: ItemId(1143),
        name: "增产剂 Mk.III",
        extra: 0.25,
        speed: 1.0,
        sprays: 60.0,
    }),
];

/// 科技「集装分拣器改良」一级给集装分拣器的：out 往带上放货叠几层、in_ 一趟最多取几份（JS 的 in）、both 双向运送（game-rules 第 45 条）
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct PileTech {
    pub out: f64,
    pub in_: f64,
    pub both: bool,
}

/// 下标 = 科技等级，0 是没研究
pub const PILE_SORTER_TECH: [PileTech; 7] = [
    PileTech {
        out: 1.0,
        in_: 2.0,
        both: false,
    },
    PileTech {
        out: 2.0,
        in_: 2.0,
        both: false,
    },
    PileTech {
        out: 2.0,
        in_: 3.0,
        both: false,
    },
    PileTech {
        out: 3.0,
        in_: 3.0,
        both: false,
    },
    PileTech {
        out: 3.0,
        in_: 4.0,
        both: false,
    },
    PileTech {
        out: 4.0,
        in_: 4.0,
        both: false,
    },
    PileTech {
        out: 4.0,
        in_: 4.0,
        both: true,
    },
];

/// 研究站夹带：左边那叠用右侧 11 号槽位，右边那叠用左侧 4 号（game-rules 第 40 条）
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct LabGap {
    pub left: u32,
    pub right: u32,
}
pub const LAB_GAP: LabGap = LabGap { left: 11, right: 4 };

/// 两根电线杆中心之间至少几米（game-rules 第 41 条：游戏贴蓝图时查的，用户 12/11 实测证实）：
/// 电线杆是所有接电网的东西，只有贴蓄电器本身时游戏不查（[`crate::pole_apart`]）
pub const POLE_M: f64 = 3.5;
/// 判的时候多留的余量（m）：实测东西隔 3 在 21° 已贴不上，比按 3.5 m 算的 22.0° 早将近 1°，多留 2 cm 两条实测都对上（推断）
pub const POLE_PAD: f64 = 0.02;

/// 带子至少在第几层才能从熔炉、制造台头顶过（game-rules 第 31 条）
pub const OVERPASS_Z: f64 = 4.0;
/// 只确认到第 7 层
pub const OVERPASS_ZMAX: f64 = 7.0;
/// 能从头顶跨过的工厂（Set，插入顺序）
pub const OVERPASS_IDS: [ItemId; 7] = [
    ItemId(2302),
    ItemId(2315),
    ItemId(2319),
    ItemId(2303),
    ItemId(2304),
    ItemId(2305),
    ItemId(2318),
];

/// 传送带相邻两节水平走一格时高度最多变几层（game-rules 第 6 条）
pub const RAMP_MAX_DZ: f64 = 0.0;
/// 不用原地升降时一格升降几层（半层，game-rules 第 38 条）
pub const RAMP_STEP: f64 = 0.5;
/// 解锁超级磁场后一格最多升降几层（game-rules 第 6 条）
pub const STEEP_DZ: f64 = 1.0;
/// 赤道上一格（m）
pub const CELL_M: f64 = 1.2566;
/// 蓝图 z 每 1（m）
pub const LEVEL_M: f64 = 4.0 / 3.0;
/// 相邻两节带子最远（m）：Math.sqrt(5.3)（sqrt 正确舍入，写成数；测试里核对）
pub const BELT_LINK_M: f64 = 2.3021728866442674;
/// 东西向最窄的格（赤道的几分之几，85° 以内）
pub const NARROW_EW: f64 = 0.829;
/// 没解锁超级磁场时相邻两节连线和竖直方向夹角的余弦上限
pub const NO_TECH_SIN: f64 = 0.6;
/// 没解锁时一格最多升降几层：(NO_TECH_SIN / √(1 − NO_TECH_SIN ** 2)) × CELL_M × NARROW_EW / LEVEL_M（测试里核对）
pub const NO_TECH_MAX_DZ: f64 = 0.5859682874999999;

/// 带子从建筑头顶过的最低高度（层，比建筑高出的；game-rules 第 38 条）
pub const OVER_MIN_Z: [(ItemId, f64); 11] = [
    (ItemId(2302), 3.0),
    (ItemId(2303), 3.6),
    (ItemId(2304), 3.6),
    (ItemId(2305), 3.6),
    (ItemId(2309), 3.0),
    (ItemId(2315), 3.0),
    (ItemId(2317), 3.0),
    (ItemId(2318), 3.6),
    (ItemId(2319), 3.0),
    (ItemId(2901), 3.0),
    (ItemId(2902), 3.0),
];
pub fn over_min_z(id: ItemId) -> Option<f64> {
    lookup(&OVER_MIN_Z, id)
}

/// 化工厂左边的塔：建筑自己坐标 x ≤ CHEM_TOWER.x 那几格、高 z 层
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct ChemTower {
    pub x: f64,
    pub z: f64,
}
pub const CHEM_TOWER: ChemTower = ChemTower { x: -0.5, z: 5.0 };

/// 带子从供电设施头顶过的最低高度（game-rules 第 38 条）
pub const POWER_OVER_Z: [(ItemId, f64); 2] = [(ItemId(2201), 4.5), (ItemId(2212), 5.5)];
pub fn power_over_z(id: ItemId) -> Option<f64> {
    lookup(&POWER_OVER_Z, id)
}

/// 卫星配电站顶盘：底下离中心 reach 格那圈、lo~hi 层之间
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct SubstationDisk {
    pub reach: f64,
    pub lo: f64,
    pub hi: f64,
}
pub const SUBSTATION_DISK: SubstationDisk = SubstationDisk {
    reach: 2.0,
    lo: 4.18,
    hi: 5.27,
};

/// 带子从储物仓、储液罐头顶过的最低高度
pub const STORE_OVER_Z: [(ItemId, f64); 3] = [
    (ItemId(2101), 2.0),
    (ItemId(2102), 3.0),
    (ItemId(2106), 3.0),
];
pub fn store_over_z(id: ItemId) -> Option<f64> {
    lookup(&STORE_OVER_Z, id)
}

/// 物流站口那节带子离站中心不能超过几 m
pub const STATION_PORT_M: f64 = 4.0;
/// 分拣器连线和两头朝向的夹角上限（度）
pub const SORTER_MAX_TILT: f64 = 24.0;
/// 分拣器带子那头离带子节点最远（m）：Math.sqrt(5)（测试里核对）
pub const SORTER_REACH_M: f64 = 2.23606797749979;
/// 两根同向的分拣器从两边伸到带子上、接到同一行或交错过去时，两根中线在游戏里至少隔多远（赤道格，game-rules 第 62 条）：
/// 建造盒半宽 0.26 m，两根 0.52 m，加 2 cm 余量 = 0.54 m（推断）。JS 写 0.54 / 1.2566，Rust 的常数除法也是正确舍入，同一个数。
/// 以前还并上「蓝图里写的错开不到 0.75 格」，用户 12/11 实测写的错开 0.6 能贴，去掉了（只按真实距离，[`crate::face_too_close`]）
pub const SORTER_FACE_GAP: f64 = 0.54 / 1.2566;
/// 制造台、熔炉、化工厂（没有 slotPos 的三列工厂）侧面两个槽离中线多远（赤道格）：游戏导出的蓝图里量的 0.795（约 1.0 m），
/// 不是规划器写的 1 格（推断同一个模型的几种照样算）
pub const SIDE_SLOT: f64 = 0.795;

/// 分拣器在工厂那头贴图时吸到的槽位离中心多远（格，赤道）
pub const SLOT_DEPTH: [(ItemId, f64); 7] = [
    (ItemId(2302), 0.795),
    (ItemId(2303), 0.8745),
    (ItemId(2304), 0.8745),
    (ItemId(2305), 0.8745),
    (ItemId(2315), 0.795),
    (ItemId(2318), 0.8745),
    (ItemId(2319), 0.795),
];
pub fn slot_depth(id: ItemId) -> Option<f64> {
    lookup(&SLOT_DEPTH, id)
}

/// 两座星际物流站中心之间的最小直线距离（格，game-rules 第 10 条）
pub const STATION_GAP: f64 = 24.08;
/// 有星际站的一对站要隔几 m（game-rules 第 41 条）
pub const STATION_M: f64 = 29.0;
/// 两座行星内物流站要隔几 m
pub const STATION_PLS_M: f64 = 15.0;
/// 两座行星内物流站（2103）的最小距离（格）
pub const STATION_GAP_PLS: f64 = 12.94;
/// 站中心到站身外那圈碰撞圈外沿的格数（game-rules 第 17、19 条）
pub const STATION_CLEAR: f64 = 4.0;

/// 卫星配电站离站心东西 x 列、南北 y 行以内不行（game-rules 第 39 条）
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct StationEw {
    pub x: f64,
    pub y: f64,
}
pub const STATION_EW: StationEw = StationEw { x: 5.0, y: 3.0 };
/// 判物流站和工厂碰撞时站身的半宽（格）
pub const STATION_HALF: f64 = 3.4;
/// 两座卫星配电站南北至少隔几行
pub const SUBSTATION_GAP: f64 = 6.0;
/// 两座卫星配电站东西至少隔几列（game-rules 第 41 条）
pub const SUBSTATION_EW: f64 = 7.0;

/// 传送带的碰撞球：带子位置往上 lift m、半径 r m（game-rules 第 35、38 条）
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct BeltBall {
    pub lift: f64,
    pub r: f64,
}
pub const BELT_BALL: BeltBall = BeltBall { lift: 0.2, r: 0.23 };

/// 口号 → [dx, dy] 的表
pub type PortTable = &'static [(u32, [f64; 2])];

/// 储物仓的分拣器口（建筑自己坐标，朝北，口号 → [dx, dy]；game-rules 第 30 条）
pub const BOX_SLOT: [(ItemId, PortTable); 2] = [
    (
        ItemId(2101),
        &[
            (0, [-0.797, 0.795]),
            (1, [0.0, 0.795]),
            (2, [0.797, 0.795]),
            (3, [0.797, 0.795]),
            (4, [0.824, 0.0]),
            (5, [0.797, -0.795]),
            (6, [0.797, -0.795]),
            (7, [0.0, -0.795]),
            (8, [-0.797, -0.795]),
            (9, [-0.797, -0.795]),
            (10, [-0.823, 0.0]),
            (11, [-0.797, 0.795]),
        ],
    ),
    (
        ItemId(2102),
        &[
            (0, [-1.0, 0.874]),
            (1, [0.0, 0.874]),
            (2, [1.0, 0.874]),
            (4, [1.894, 0.0]),
            (6, [1.0, -0.874]),
            (7, [0.0, -0.874]),
            (8, [-1.0, -0.874]),
            (10, [-1.894, 0.0]),
        ],
    ),
];
/// BOX_SLOT[id][slot]
pub fn box_slot(id: ItemId, slot: u32) -> Option<[f64; 2]> {
    let (_, t) = BOX_SLOT.iter().find(|(k, _)| *k == id)?;
    t.iter().find(|(s, _)| *s == slot).map(|(_, p)| *p)
}

/// 储液罐的口（北 0、东 1、南 2、西 3 → [dx, dy]）
pub const TANK_PORT: [(u32, [f64; 2]); 4] = [
    (0, [0.0, 1.11]),
    (1, [1.15, 0.0]),
    (2, [0.0, -1.11]),
    (3, [-1.15, 0.0]),
];
pub fn tank_port(port: u32) -> Option<[f64; 2]> {
    TANK_PORT.iter().find(|(k, _)| *k == port).map(|(_, p)| *p)
}

/// Buildings.json 里没有的建筑的模型号（出蓝图用第一个）
pub const EXTRA_MODELS: [(ItemId, &[u32]); 9] = [
    (ItemId(2020), &[38, 39, 40]),
    (ItemId(2040), &[257]),
    (ItemId(2102), &[52]),
    (ItemId(2106), &[121]),
    (ItemId(2107), &[371]),
    (ItemId(2204), &[54]),
    (ItemId(2212), &[68]),
    (ItemId(2314), &[119]),
    (ItemId(2401), &[664]),
];
pub fn extra_models(id: ItemId) -> Option<&'static [u32]> {
    EXTRA_MODELS.iter().find(|(k, _)| *k == id).map(|(_, m)| *m)
}

/// 储物仓、储液罐的碰撞体 w × h、叠一层的高度 lift、容量 cap（储液罐没有 cap）
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct StoreBody {
    pub w: f64,
    pub h: f64,
    pub lift: f64,
    pub cap: Option<f64>,
}
pub const STORE_BODY: [(ItemId, StoreBody); 3] = [
    (
        ItemId(2101),
        StoreBody {
            w: 2.4,
            h: 2.4,
            lift: 2.0,
            cap: Some(30.0),
        },
    ),
    (
        ItemId(2102),
        StoreBody {
            w: 4.4,
            h: 2.4,
            lift: 3.0,
            cap: Some(60.0),
        },
    ),
    (
        ItemId(2106),
        StoreBody {
            w: 3.5,
            h: 3.5,
            lift: 3.0,
            cap: None,
        },
    ),
];
pub fn store_body(id: ItemId) -> Option<StoreBody> {
    lookup(&STORE_BODY, id)
}

/// 物流配送器比一叠最上面那个仓高多少
pub const DISTRIBUTOR_LIFT: [(ItemId, f64); 2] = [(ItemId(2101), 1.875), (ItemId(2102), 2.981)];
pub fn distributor_lift(id: ItemId) -> Option<f64> {
    lookup(&DISTRIBUTOR_LIFT, id)
}

/// 是不是液体（[`crate::FLUIDS`]：tools/rust/gen-fluids.mjs 从游戏自己导出的物品表生成的，在 fluids.rs）
pub fn is_fluid(id: ItemId) -> bool {
    crate::FLUIDS.contains(&id)
}

/// 传送带等级 → 物品编号
pub const BELT_IDS: [(u32, ItemId); 3] = [(1, ItemId(2001)), (2, ItemId(2002)), (3, ItemId(2003))];
pub fn belt_id(level: u32) -> Option<ItemId> {
    BELT_IDS.iter().find(|(k, _)| *k == level).map(|(_, v)| *v)
}

/// 单层（不堆叠）传送带运力，个/秒
pub const BELT_SPEED: [(u32, f64); 3] = [(1, 6.0), (2, 12.0), (3, 30.0)];
pub fn belt_speed(level: u32) -> Option<f64> {
    BELT_SPEED
        .iter()
        .find(|(k, _)| *k == level)
        .map(|(_, v)| *v)
}

fn lookup<T: Copy>(t: &[(ItemId, T)], id: ItemId) -> Option<T> {
    t.iter().find(|(k, _)| *k == id).map(|(_, v)| *v)
}
