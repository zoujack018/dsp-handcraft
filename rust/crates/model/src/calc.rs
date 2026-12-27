//! calc：calculate() 的输入和结果（src/calc/calculator.js）。规划器不改它，buildGraph 读它
use crate::conv::{Cx, Dict, Error, FromV, Res, ToV};
use crate::graph::RowSide;
use crate::ids::RealItem;
use crate::{record, str_enum};
use golden::Value;

str_enum! {
    /// 化工厂、精炼厂按哪套间距排（calc.latitude、Group.latitude）
    pub enum Latitude { Equator = "equator", High = "high" }
}

str_enum! {
    /// 喷了增产剂的配方用增产还是加速（Unit.spray.mode、Group.sprayMode）
    pub enum SprayMode { Extra = "extra", Speed = "speed" }
}

/// 物品、配方写名字或编号都行（calculate 的 target、raw、recipes）
#[derive(Clone, Debug, PartialEq)]
pub enum NameOrId {
    Name(String),
    Id(f64),
}

impl FromV for NameOrId {
    fn from_v(v: &Value, _: &Cx) -> Res<Self> {
        match v {
            Value::Str(s) => Ok(NameOrId::Name(s.clone())),
            Value::Num(x) => Ok(NameOrId::Id(*x)),
            _ => Err(Error::new(format!("要名字或编号，实际是{}", v.kind()))),
        }
    }
}
impl ToV for NameOrId {
    fn to_v(&self, _: &Cx) -> Value {
        match self {
            NameOrId::Name(s) => Value::Str(s.clone()),
            NameOrId::Id(x) => Value::Num(*x),
        }
    }
}

record! {
    /// 多目标写法的一项
    pub struct GoalInput {
        target: NameOrId = req "target",
        rate: f64 = req "rate",
    }
}

record! {
    /// calculate() 的输入：只有给了的键（默认值在 calculator.js 的参数表里）
    pub struct CalcInput {
        target: Option<NameOrId> = opt "target",
        rate: Option<f64> = opt "rate",
        targets: Option<Vec<GoalInput>> = opt "targets",
        smelter: Option<f64> = opt "smelter",
        assembler: Option<f64> = opt "assembler",
        chemical: Option<f64> = opt "chemical",
        lab: Option<f64> = opt "lab",
        lab_stack: Option<f64> = opt "labStack",
        lab_sorter: Option<Option<f64>> = opt_nul "labSorter",
        recipes: Option<Dict<NameOrId>> = opt "recipes",
        raw: Option<Vec<NameOrId>> = opt "raw",
        spray: Option<f64> = opt "spray",
        /// 喷增产剂时优先用哪种效果（'extra' 增产、'speed' 加速；calculate 在配方不支持时换另一种）。这个读法是给 Rust 引擎独立写的（rust/ 按 rust/LICENSE 发），只读不算
        spray_effect: Option<SprayMode> = opt "sprayMode",
        spray_for: Option<Option<Vec<f64>>> = opt_nul "sprayFor",
        /// 逐道配方的喷法：游戏配方号 → 'extra' | 'speed' | 'none'（不喷）
        spray_of: Option<Option<Dict<String>>> = opt_nul "sprayOf",
        latitude: Option<String> = opt "latitude",
        zone: Option<Option<String>> = opt_nul "zone",
        zone_cap: Option<bool> = opt "zoneCap",
        /// 跨 46.8° 线的图里这一块在线的哪一侧；rowTower 是同时用电力感应塔
        row_side: Option<RowSide> = opt "rowSide",
        row_tower: Option<bool> = opt "rowTower",
    }
}

record! {
    /// 增产剂（calc.spray）：gamedata.js 的 SPRAY_LEVELS 那一档加用量、喷哪些、哪些组吃到
    pub struct SprayInfo {
        level: f64 = req "level",
        item: RealItem = req "item",
        name: String = req "name",
        extra: f64 = req "extra",
        speed: f64 = req "speed",
        sprays: f64 = req "sprays",
        rate: f64 = req "rate",
        /// 要喷的物品（真号）
        items: Vec<RealItem> = req "items",
        /// 吃到增产的组号
        to: Vec<String> = req "to",
    }
}

record! {
    /// 一道配方实际用的增产模式
    pub struct UnitSpray {
        mode: SprayMode = req "mode",
        out_mul: f64 = req "outMul",
        speed_mul: f64 = req "speedMul",
    }
}

record! {
    /// 配方组（一种配方的一排工厂），按消费者在前的拓扑序
    pub struct Unit {
        /// 'g0'、'g1'……
        id: String = req "id",
        item_id: RealItem = req "itemId",
        item: String = req "item",
        recipe_id: u32 = req "recipeId",
        recipe: String = req "recipe",
        factory_id: u32 = req "factoryId",
        factory: String = req "factory",
        exact: f64 = req "exact",
        /// 台数；研究站是叠数（calculator.js 最后改写）
        count: f64 = req "count",
        output_rate: f64 = req "outputRate",
        spray: Option<UnitSpray> = nul "spray",
        /// 同一道多产物配方一起供产线的别的产物
        shared: Option<Vec<RealItem>> = opt "shared",
        /// 研究站：叠数、每叠层数、总台数
        stacks: Option<f64> = opt "stacks",
        levels: Option<f64> = opt "levels",
        labs: Option<f64> = opt "labs",
        /// plan/splitfit.js 的 fitSplits 加的（网页用），没细分
        spare: Option<Value> = opt "spare",
    }
}

record! {
    pub struct Target {
        item_id: RealItem = req "itemId",
        name: String = req "name",
        rate: f64 = req "rate",
    }
}

record! {
    /// 外部供应的物品
    pub struct RawSupply {
        item_id: RealItem = req "itemId",
        item: String = req "item",
        rate: f64 = req "rate",
    }
}

record! {
    /// 副产物：从 from 那组送到出口
    pub struct Byproduct {
        item_id: RealItem = req "itemId",
        item: String = req "item",
        rate: f64 = req "rate",
        from: String = req "from",
        of: RealItem = req "of",
    }
}

record! {
    /// 物品流：from 是组号或 'RAW'，to 是组号或 'OUT'；graph.items 的先后照这里第一次出现的先后
    pub struct Flow {
        item_id: RealItem = req "itemId",
        from: String = req "from",
        to: String = req "to",
        rate: f64 = req "rate",
        byproduct: Option<bool> = opt "byproduct",
        extra: Option<bool> = opt "extra",
    }
}

record! {
    /// calculate() 的结果
    pub struct Calc {
        spray: Option<SprayInfo> = nul "spray",
        target: String = req "target",
        target_id: RealItem = req "targetId",
        rate: f64 = req "rate",
        targets: Vec<Target> = req "targets",
        label: String = req "label",
        units: Vec<Unit> = req "units",
        raw: Vec<RawSupply> = req "raw",
        byproducts: Vec<Byproduct> = req "byproducts",
        flows: Vec<Flow> = req "flows",
        latitude: Latitude = req "latitude",
        /// 纬度区（给了才有）
        zone: Option<String> = opt "zone",
        /// 只在 false 时有
        zone_cap: Option<bool> = opt "zoneCap",
        /// 跨 46.8° 线的图的一块才有（输入里的原样放进来）
        row_side: Option<RowSide> = opt "rowSide",
        row_tower: Option<bool> = opt "rowTower",
        /// plan/splitfit.js 的 fitSplits 加的（网页用），没细分
        split_fit: Option<Value> = opt "splitFit",
    }
}
