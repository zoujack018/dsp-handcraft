//! graph：buildGraph(calc) 的结果（src/plan/graph.js）。只读、到处共用
use crate::calc::{Latitude, SprayMode};
use crate::conv::{Cx, Dict, FromV, GroupTable, Rd, Res, ToV, Wr};
use crate::ids::{GroupIdx, ItemKey, RealItem};
use crate::{record, str_enum};
use golden::fast::IndexMap;
use golden::Value;

str_enum! {
    /// 工厂种类（gamedata.js 的 factory().kind）
    pub enum FactoryKind {
        Smelter = "smelter",
        Assembler = "assembler",
        Chemical = "chemical",
        Refinery = "refinery",
        Collider = "collider",
        Lab = "lab",
    }
}

str_enum! {
    /// 跨 46.8° 线的图里这一块在线的哪一侧（calc.rowSide）
    pub enum RowSide {
        South = "south",
        North = "north",
    }
}

record! {
    /// 工厂上下两侧的槽位：偏移（"0"、"1"、"-1"、"-2"）→ 槽号。JS 里同一种工厂的几个组共用一个对象
    pub struct Slots {
        bottom: Dict<u32> = req "bottom",
        top: Dict<u32> = req "top",
    }
}

record! {
    /// 组的一种产物：itemId 是 graph.items 的键（副产物带偏移）
    pub struct GroupOutput {
        item_id: ItemKey = req "itemId",
        per_factory: f64 = req "perFactory",
    }
}

record! {
    /// 配方组（graph.js 的 groups，和 calc.units 一一对应、同样先后）
    pub struct Group {
        id: String = req "id",
        /// 'A'…'Z'，之后 'G26'……
        letter: String = req "letter",
        item_id: RealItem = req "itemId",
        item: String = req "item",
        recipe_id: u32 = req "recipeId",
        /// 配方原料（真号）
        inputs: Vec<RealItem> = req "inputs",
        factory_id: u32 = req "factoryId",
        factory: String = req "factory",
        kind: FactoryKind = req "kind",
        pitch: f64 = req "pitch",
        center: f64 = req "center",
        trailing: f64 = req "trailing",
        body_width: f64 = req "bodyWidth",
        body_height: f64 = req "bodyHeight",
        body_below: f64 = req "bodyBelow",
        body_above: f64 = req "bodyAbove",
        edge_below: f64 = req "edgeBelow",
        edge_above: f64 = req "edgeAbove",
        edge_shift_below: f64 = req "edgeShiftBelow",
        slots: Slots = req "slots",
        tap: f64 = req "tap",
        /// 槽号 → 槽的精确位置 [dx, dy]（研究站、对撞机才有）
        slot_pos: Option<Dict<[f64; 2]>> = nul "slotPos",
        collider: [f64; 2] = req "collider",
        /// 键一直在，多数工厂的值是 undefined（graph.js 照抄 f.colliderShift）
        collider_shift: Option<[f64; 2]> = und "colliderShift",
        /// 化工厂、量子化工厂、精炼厂才有
        latitude: Option<Latitude> = opt "latitude",
        /// 按纬度区排时才有
        lat_l: Option<f64> = opt "latL",
        lat_r: Option<f64> = opt "latR",
        lat_ew: Option<f64> = opt "latEw",
        /// 研究站一叠几层（别的 1）
        levels: f64 = req "levels",
        level_z: f64 = req "levelZ",
        col_cap: f64 = req "colCap",
        /// 上侧没有口（精炼厂）
        no_top: Option<bool> = opt "noTop",
        /// 产物从左右两侧出的研究站（宇宙矩阵）：产物的号
        side_item: Option<RealItem> = opt "sideItem",
        /// 有 sideItem 时才有（graph.js，gamedata.js 的 labSide）：夹带那一列离研究站中心几格（窄格的纬度区 4，别的 3）、
        /// 侧面分拣器带子那头离中心几格（只给出蓝图用，搜索不读）
        gap_off: Option<f64> = opt "gapOff",
        gap_reach: Option<f64> = opt "gapReach",
        /// 台数（研究站是叠数）
        count: f64 = req "count",
        width: f64 = req "width",
        per_factory: f64 = req "perFactory",
        outputs: Vec<GroupOutput> = req "outputs",
        crafts: f64 = req "crafts",
        output_rate: f64 = req "outputRate",
        /// 喷了增产剂时这一组在游戏里按哪种效果算（出蓝图写加速开关用，搜索不读）；没喷是 null。
        /// 这个读法是给 Rust 引擎独立写的（rust/ 按 rust/LICENSE 发）：照 JS 图上给的值原样认
        spray_effect: Option<SprayMode> = nul "sprayMode",
        /// 只有排紧那套几何（tight）有：离分割线几行到几行之间放得下（route.rs 的 loose_rows）
        kmin: Option<f64> = opt "kmin",
        kmax: Option<f64> = opt "kmax",
        /// 跨线图的一块：格子够宽的行用的另一套几何（同一个组，间距、中心、建造盒伸出多少不一样）
        tight: Option<Box<Group>> = opt "tight",
        /// 从分割线那头数第几行起（线南）、到第几行为止（线北）排紧
        tight_from: Option<f64> = opt "tightFrom",
    }
}

record! {
    pub struct Consumer {
        /// 组号或 'OUT'
        to: String = req "to",
        rate: f64 = req "rate",
    }
}

record! {
    /// 一种物品的带（graph.items 的值）
    pub struct ItemFlow {
        item_id: ItemKey = req "itemId",
        real: RealItem = req "real",
        byproduct: bool = req "byproduct",
        name: String = req "name",
        /// 'a'…'9'，之后 '?'
        letter: String = req "letter",
        /// 组号或 'RAW'
        producer: String = req "producer",
        consumers: Vec<Consumer> = req "consumers",
        rate: f64 = req "rate",
        /// 每台生产者往带上放多少（外部供应的没有）
        per_factory: Option<f64> = opt "perFactory",
        /// 预检可行的各带分配。每行先记生产台数，再按消费者顺序记用料台数。
        lane_cap: Option<f64> = opt "laneCap",
        lane_plan: Option<Vec<Vec<f64>>> = opt "lanePlan",
        /// 共用工厂的分带在均分附近凑不齐，起排沿用预检切点（graph.js）。
        plan_cuts: Option<bool> = opt "planCuts",
    }
}

/// 生产图。items 的先后（calc.flows 里第一次出现的先后）决定布线的先后，要照抄
#[derive(Clone, Debug, PartialEq)]
pub struct Graph {
    pub groups: Vec<Group>,
    /// 组号 → 下标（JS 的 byId 是 Map<组号, 组对象>）
    pub by_id: IndexMap<String, GroupIdx>,
    pub items: IndexMap<ItemKey, ItemFlow>,
    /// 第一个目标（真号）
    pub target: RealItem,
    /// 跨线图的一块才有（JS 别的图没有这几个键）：在线的哪一侧、各行间距分几档（最大的 tightFrom）、排紧的行要不要给塔留缝
    pub row_side: Option<RowSide>,
    pub row_phases: Option<f64>,
    pub row_tower: Option<bool>,
}

impl Graph {
    /// 下标的组；下标加了组数的是那个组排紧的几何（见 GroupIdx）
    #[inline]
    pub fn group(&self, g: GroupIdx) -> &Group {
        match self.groups.get(g.0 as usize) {
            Some(x) => x,
            None => self.tight_group(g),
        }
    }
    #[cold]
    #[inline(never)]
    fn tight_group(&self, g: GroupIdx) -> &Group {
        self.groups[g.0 as usize - self.groups.len()]
            .tight
            .as_deref()
            .expect("这个组没有排紧的几何")
    }
    /// 按组下标（GroupIdx）开表要多大：有排紧的几何时是两倍
    pub fn n_geos(&self) -> usize {
        self.groups.len() * if self.row_side.is_some() { 2 } else { 1 }
    }
    /// rowGeo（graph.js）：从分割线那头数第 t 行的工厂用哪套几何（不是跨线图时就是组自己）。g 是组的下标，不加组数
    pub fn row_geo(&self, g: GroupIdx, t: usize) -> GroupIdx {
        let x = &self.groups[g.0 as usize];
        if x.tight.is_none() {
            return g;
        }
        let from = x.tight_from.unwrap_or(f64::NAN);
        let tight = if self.row_side == Some(RowSide::South) {
            t as f64 >= from
        } else {
            (t as f64) < from
        };
        if tight {
            GroupIdx(g.0 + self.groups.len() as u32)
        } else {
            g
        }
    }
    /// rowFromLine（graph.js）：第 r 行（自下而上，一共 rows 行）从分割线那头数是第几行
    pub fn row_from_line(&self, r: usize, rows: usize) -> usize {
        if self.row_side == Some(RowSide::South) {
            rows - 1 - r
        } else {
            r
        }
    }
    /// 按组号找
    pub fn group_by_id(&self, id: &str) -> Option<&Group> {
        self.by_id.get(id).map(|&g| self.group(g))
    }
    /// 读写布局时用的上下文（pos 的 g 按这张图换成下标）
    pub fn cx(&self) -> Cx<'_> {
        Cx::with_groups(self)
    }
}

impl GroupTable for Graph {
    fn index_of(&self, id: &str) -> Option<GroupIdx> {
        self.by_id.get(id).copied()
    }
    fn id_of(&self, g: GroupIdx) -> Option<&str> {
        let n = self.groups.len();
        let i = g.0 as usize;
        self.groups
            .get(if i < n { i } else { i - n })
            .map(|x| x.id.as_str())
    }
    fn n_groups(&self) -> usize {
        self.groups.len()
    }
}

impl FromV for Graph {
    fn from_v(v: &Value, cx: &Cx) -> Res<Self> {
        let mut r = Rd::new(v, cx, "Graph")?;
        let groups: Vec<Group> = r.req("groups")?;
        // byId 的值是组引用：按刚读的组号换下标
        let ids: Vec<String> = groups.iter().map(|g| g.id.clone()).collect();
        let own = Cx::with_groups(&ids);
        let by_id = r.req_in("byId", &own)?;
        let items = r.req("items")?;
        let target = r.req("target")?;
        let row_side = r.opt("rowSide")?;
        let row_phases = r.opt("rowPhases")?;
        let row_tower = r.opt("rowTower")?;
        r.end()?;
        Ok(Graph {
            groups,
            by_id,
            items,
            target,
            row_side,
            row_phases,
            row_tower,
        })
    }
}

impl ToV for Graph {
    fn to_v(&self, _: &Cx) -> Value {
        let own = Cx::with_groups(self);
        let mut w = Wr::new(&own);
        w.req("groups", &self.groups);
        w.req("byId", &self.by_id);
        w.req("items", &self.items);
        w.req("target", &self.target);
        w.opt("rowSide", &self.row_side);
        w.opt("rowPhases", &self.row_phases);
        w.opt("rowTower", &self.row_tower);
        w.done()
    }
}
