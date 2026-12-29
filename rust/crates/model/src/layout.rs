//! route() 出的搜索布局 L（src/plan/layout/score.js 的 scoreLayout 拼，route.js 再加 noLift）。字段的意思、谁写谁读见
//! out/rust-port-1210/contracts.md §5。注释里的 R1~R6 是 route() 的六步（同 contracts.md）：
//! R1 positions.js placeBlocks、R2 belts.js routeItems、R3 tracks.js placeTracks、R4 ports.js placePorts、
//! R5 elevation.js（liftLegs / rampLegs / estimateLegs / roadStats）、R6 score.js scoreLayout。
//! 这几步都读写 route() 的上下文 c；Rust 里那个上下文直接用这里的类型（Pos、Segment、Leg……），最后拼成 Layout。
//! 后处理（plan/src/finish/）加的字段也在这里，都是可以没有的（搜索不写）；不认识的键照旧报错。
use crate::conv::{Cx, Dict, Error, FromV, Rd, Res, ToV, Wr};
use crate::ids::{GroupIdx, ItemKey};
use crate::options::StationType;
use crate::state::Block;
use crate::{record, str_enum};
use golden::fast::IndexMap;
use golden::Value;

/// 格子 [x, y, z]：z 是高架的层（noLift 时有半层）
pub type Cell = [f64; 3];

str_enum! {
    /// 取料还是放料（segments 的 taps、sorterList、sides、站口的 dir）
    pub enum Io { In = "in", Out = "out" }
}

str_enum! {
    /// 块的哪一侧（分拣器在工厂下方还是上方）
    pub enum Side { Bottom = "bottom", Top = "top" }
}

str_enum! {
    /// 劈开的段往哪边继续走
    pub enum Cont { L = "L", R = "R" }
}

str_enum! {
    /// 喷涂机的直带空当留在哪（belts.js）
    pub enum SprayGap { In = "in", Out = "out", Mid = "mid", LegIn = "legIn", LegOut = "legOut", EdgeIn = "edgeIn" }
}

str_enum! {
    /// 高架段走的是哪种路（R5 roadStats）
    pub enum Road { Trunk = "trunk", Ring = "ring", Street = "street", Local = "local" }
}

str_enum! {
    /// 罚分的种类（route.js 的 addPenalty）。软的（不影响可行）：aspect、long、fill、spray（score.js 的 softKind）
    pub enum PenaltyKind {
        Tracks = "tracks", Slots = "slots", Shortfall = "shortfall", Belt = "belt", Clash = "clash", Slow = "slow", Long = "long",
        Level = "level", Route = "route", Fill = "fill", Power = "power", Width = "width", Height = "height", Spray = "spray",
        Lanky = "lanky", Aspect = "aspect", Seam = "seam",
    }
}

impl PenaltyKind {
    /// score.js 的 softKind
    pub fn soft(self) -> bool {
        matches!(
            self,
            PenaltyKind::Aspect
                | PenaltyKind::Long
                | PenaltyKind::Fill
                | PenaltyKind::Spray
                | PenaltyKind::Seam
        )
    }
}

str_enum! {
    /// 物流站里一种物品的角色
    pub enum StationRole { Demand = "demand", Supply = "supply", Warper = "warper" }
}

record! {
    /// 块的位置（R1；挖配电站空位的第二遍会挪 centers、x0、x1、tmin、tmax）
    pub struct Pos {
        bid: String = req "bid",
        gid: String = req "gid",
        /// 组（JS 里是 graph 的组对象本身，标准 JSON 里写 {"$group": 组号}）
        g: GroupIdx = req "g",
        n: f64 = req "n",
        /// 第几行
        row: u32 = req "row",
        x0: f64 = req "x0",
        x1: f64 = req "x1",
        /// 每台工厂的中心列
        centers: Vec<f64> = req "centers",
        /// 取放料的列范围
        tmin: f64 = req "tmin",
        tmax: f64 = req "tmax",
    }
}

record! {
    /// 通道（R3）：tracks 是每条轨道的段尾列
    pub struct Channel {
        /// 第几个通道（0..=行数）
        c: u32 = req "c",
        tracks: Vec<f64> = req "tracks",
        n: f64 = req "n",
        h: f64 = req "h",
        /// 通道第一条轨的 y
        base: f64 = req "base",
        /// 宽通道（wideTracks）重新分过轨
        wide: Option<bool> = opt "wide",
    }
}

record! {
    /// 段上的一个取放口
    pub struct Tap {
        bid: String = req "bid",
        io: Io = req "io",
        rate: f64 = req "rate",
    }
}

record! {
    /// 地面取放段（R2 建；R3 写 track、y；R4 可能把 a / b / entryX / exitX 接到边缘）
    pub struct Segment {
        item_id: ItemKey = req "itemId",
        /// 在第几个通道
        ch: u32 = req "ch",
        a: f64 = req "a",
        b: f64 = req "b",
        /// 流向 ±1，0 是劈开的段
        dir: f64 = req "dir",
        dout: f64 = req "dout",
        split: Option<f64> = nul "split",
        cont: Option<Cont> = nul "cont",
        /// 段首有上游送来的料
        fed: bool = req "fed",
        /// 劈开的段没有
        entry_x: Option<f64> = nul "entryX",
        exit_x: Option<f64> = nul "exitX",
        rate: f64 = req "rate",
        spray_gap: Option<SprayGap> = nul "sprayGap",
        gap_x: Option<f64> = nul "gapX",
        taps: Vec<Tap> = req "taps",
        /// 等于它在 segments 里的下标
        id: u32 = req "id",
        /// 喷涂时同一通道里不能同轨的段
        no_track_with: Option<Vec<u32>> = opt "noTrackWith",
        /// 通道里第几条轨（R3；分轨中途会临时写 -1）
        track: i32 = req "track",
        y: f64 = req "y",
    }
}

record! {
    /// 高架段骑着喷涂机（段尾或入口那截）
    pub struct LegSpray {
        seg: u32 = req "seg",
        side: Io = req "side",
    }
}

record! {
    /// 高架段接的站口（靠左侧时，R4）
    pub struct LegStation {
        k: u32 = req "k",
        slot: u32 = req "slot",
    }
}

/// 入口（原料从边缘或站进来，接到 to 那一段）
#[derive(Clone, Debug, PartialEq)]
pub struct InLeg {
    /// 入口列（R2 定边缘，R4 可能改）
    pub edge: f64,
    /// 接到的段（R2 先写 -1 占位，接上时填）
    pub to: i32,
    pub spray: Option<LegSpray>,
    /// 段的端头就是口（R4 才写，只写 true）
    pub direct: Option<bool>,
    /// 口所在的行（R4）
    pub py: f64,
    /// 侧边总线的列（R4，groupPorts）
    pub bus: Option<f64>,
    pub station: Option<LegStation>,
    /// 口到站之间的地面格（靠左侧时 R4 写；接站以后是整条站线，从站口往外）
    pub stub: Option<Vec<Cell>>,
    /// 边缘入口往外接出去的几节，最外头的在前（后处理：喷涂机腾地方、伸到图外）
    pub pre: Option<Vec<Cell>>,
}

/// 段到段
#[derive(Clone, Debug, PartialEq)]
pub struct LinkLeg {
    pub from: i32,
    /// 竖直走的那一列
    pub xv: f64,
    pub to: i32,
    pub spray: Option<LegSpray>,
}

/// 出口（成品从段或研究站夹带出去）
#[derive(Clone, Debug, PartialEq)]
pub struct OutLeg {
    /// 段的下标；研究站夹带是 -1（看 gap）
    pub from: i32,
    pub gap: Option<u32>,
    pub edge: f64,
    pub direct: Option<bool>,
    pub py: f64,
    pub station: Option<LegStation>,
    pub stub: Option<Vec<Cell>>,
    /// 出口往外多接的几节，最外头的在后（后处理：伸到图外）
    pub post: Option<Vec<Cell>>,
}

/// 高架段的种类（JS 里是 kind 字段，字段随种类不同）
#[derive(Clone, Debug, PartialEq)]
pub enum LegKind {
    In(InLeg),
    Link(LinkLeg),
    Out(OutLeg),
}

/// 高架段（R2 建；R4 写口；R5 写 cells、shadow、level、broken、road）
#[derive(Clone, Debug, PartialEq)]
pub struct Leg {
    pub item_id: ItemKey,
    pub kind: LegKind,
    pub rate: f64,
    /// 等于它在 legs 里的下标
    pub id: u32,
    pub cells: Vec<Cell>,
    /// 升降那一叠占的格（R5）
    pub shadow: Vec<Cell>,
    /// 高架的层（noLift 时是半层的数）
    pub level: f64,
    /// 无处可放（R5，只写 true）
    pub broken: Option<bool>,
    /// 走的哪种路（R5 roadStats，只给有格子的段）
    pub road: Option<Road>,
    /// 布线时是竖直列号，定口后为 true；这类口停在高处
    pub seam: Option<Value>,
}

/// JS 里按字段名直接读的那几样（种类没有这个字段时 None，同 JS 的 undefined）
impl Leg {
    /// 'in' | 'link' | 'out'
    pub fn kind_str(&self) -> &'static str {
        match self.kind {
            LegKind::In(_) => "in",
            LegKind::Link(_) => "link",
            LegKind::Out(_) => "out",
        }
    }
    pub fn from(&self) -> Option<i32> {
        match &self.kind {
            LegKind::Link(l) => Some(l.from),
            LegKind::Out(l) => Some(l.from),
            LegKind::In(_) => None,
        }
    }
    pub fn to(&self) -> Option<i32> {
        match &self.kind {
            LegKind::In(l) => Some(l.to),
            LegKind::Link(l) => Some(l.to),
            LegKind::Out(_) => None,
        }
    }
    pub fn edge(&self) -> Option<f64> {
        match &self.kind {
            LegKind::In(l) => Some(l.edge),
            LegKind::Out(l) => Some(l.edge),
            LegKind::Link(_) => None,
        }
    }
    pub fn py(&self) -> Option<f64> {
        match &self.kind {
            LegKind::In(l) => Some(l.py),
            LegKind::Out(l) => Some(l.py),
            LegKind::Link(_) => None,
        }
    }
    /// JS 的 `!!leg.direct`
    pub fn direct(&self) -> bool {
        match &self.kind {
            LegKind::In(l) => l.direct == Some(true),
            LegKind::Out(l) => l.direct == Some(true),
            LegKind::Link(_) => false,
        }
    }
    pub fn spray(&self) -> Option<&LegSpray> {
        match &self.kind {
            LegKind::In(l) => l.spray.as_ref(),
            LegKind::Link(l) => l.spray.as_ref(),
            LegKind::Out(_) => None,
        }
    }
    pub fn stub(&self) -> Option<&[Cell]> {
        match &self.kind {
            LegKind::In(l) => l.stub.as_deref(),
            LegKind::Out(l) => l.stub.as_deref(),
            LegKind::Link(_) => None,
        }
    }
    pub fn station(&self) -> Option<&LegStation> {
        match &self.kind {
            LegKind::In(l) => l.station.as_ref(),
            LegKind::Out(l) => l.station.as_ref(),
            LegKind::Link(_) => None,
        }
    }
    pub fn gap(&self) -> Option<u32> {
        match &self.kind {
            LegKind::Out(l) => l.gap,
            _ => None,
        }
    }
    /// 接站写的四样（JS 的 `l.station = …; l.stub = …; l.direct = …`）：段到段的高架没有
    pub fn set_station(&mut self, station: Option<LegStation>) {
        match &mut self.kind {
            LegKind::In(l) => l.station = station,
            LegKind::Out(l) => l.station = station,
            LegKind::Link(_) => panic!("段到段的高架不接站"),
        }
    }
    pub fn set_stub(&mut self, stub: Option<Vec<Cell>>) {
        match &mut self.kind {
            LegKind::In(l) => l.stub = stub,
            LegKind::Out(l) => l.stub = stub,
            LegKind::Link(_) => panic!("段到段的高架不接站"),
        }
    }
    pub fn stub_mut(&mut self) -> Option<&mut Vec<Cell>> {
        match &mut self.kind {
            LegKind::In(l) => l.stub.as_mut(),
            LegKind::Out(l) => l.stub.as_mut(),
            LegKind::Link(_) => None,
        }
    }
    pub fn set_direct(&mut self, direct: Option<bool>) {
        match &mut self.kind {
            LegKind::In(l) => l.direct = direct,
            LegKind::Out(l) => l.direct = direct,
            LegKind::Link(_) => panic!("段到段的高架没有 direct"),
        }
    }
}

impl FromV for Leg {
    fn from_v(v: &Value, cx: &Cx) -> Res<Self> {
        let mut r = Rd::new(v, cx, "Leg")?;
        let item_id = r.req("itemId")?;
        let kind_s: String = r.req("kind")?;
        let kind = match kind_s.as_str() {
            "in" => LegKind::In(InLeg {
                edge: r.req("edge")?,
                to: r.req("to")?,
                spray: r.opt("spray")?,
                direct: r.opt("direct")?,
                py: r.req("py")?,
                bus: r.opt("bus")?,
                station: r.opt("station")?,
                stub: r.opt("stub")?,
                pre: r.opt("pre")?,
            }),
            "link" => LegKind::Link(LinkLeg {
                from: r.req("from")?,
                xv: r.req("xv")?,
                to: r.req("to")?,
                spray: r.opt("spray")?,
            }),
            "out" => LegKind::Out(OutLeg {
                from: r.req("from")?,
                gap: r.opt("gap")?,
                edge: r.req("edge")?,
                direct: r.opt("direct")?,
                py: r.req("py")?,
                station: r.opt("station")?,
                stub: r.opt("stub")?,
                post: r.opt("post")?,
            }),
            k => {
                return Err(Error::new(format!(
                    "Leg 的 kind 只能是 in | link | out，实际是 {k}"
                )))
            }
        };
        let out = Leg {
            item_id,
            kind,
            rate: r.req("rate")?,
            id: r.req("id")?,
            cells: r.req("cells")?,
            shadow: r.req("shadow")?,
            level: r.req("level")?,
            broken: r.opt("broken")?,
            road: r.opt("road")?,
            // JS 用 leg.seam == null 判断普通口，列号 0 仍是接缝口。
            seam: r.opt_nul("seam")?.flatten(),
        };
        r.end()?;
        Ok(out)
    }
}

impl Leg {
    fn put(&self, w: &mut Wr) {
        // 照 JS 最常见的先后：belts.js 建的字面量，再接 R4、R5 加的
        w.req("itemId", &self.item_id);
        match &self.kind {
            LegKind::In(l) => {
                w.raw("kind", Value::Str("in".into()));
                w.req("edge", &l.edge);
            }
            LegKind::Link(l) => {
                w.raw("kind", Value::Str("link".into()));
                w.req("from", &l.from);
                w.req("xv", &l.xv);
            }
            LegKind::Out(l) => {
                w.raw("kind", Value::Str("out".into()));
                w.req("from", &l.from);
                w.opt("gap", &l.gap);
                w.req("edge", &l.edge);
            }
        }
        w.req("rate", &self.rate);
        w.req("id", &self.id);
        w.req("cells", &self.cells);
        // 靠左侧的站列（ports.js 的 sideStations）先写 py、station、stub，最后才判 direct，所以 direct 排在 stub 后面；
        // 别处 direct 在 py 前面（wasm 入口交回 JS 的对象键的先后要和 JS 一样，见 crates/wasm）
        match &self.kind {
            LegKind::In(l) => {
                w.req("to", &l.to);
                w.opt("spray", &l.spray);
                w.opt("seam", &self.seam);
                if l.station.is_none() {
                    w.opt("direct", &l.direct);
                }
                w.req("py", &l.py);
                w.opt("bus", &l.bus);
                w.opt("station", &l.station);
                w.opt("stub", &l.stub);
                if l.station.is_some() {
                    w.opt("direct", &l.direct);
                }
                w.opt("pre", &l.pre);
            }
            LegKind::Link(l) => {
                w.req("to", &l.to);
                w.opt("spray", &l.spray);
            }
            LegKind::Out(l) => {
                w.opt("seam", &self.seam);
                if l.station.is_none() {
                    w.opt("direct", &l.direct);
                }
                w.req("py", &l.py);
                w.opt("station", &l.station);
                w.opt("stub", &l.stub);
                if l.station.is_some() {
                    w.opt("direct", &l.direct);
                }
                w.opt("post", &l.post);
            }
        }
        w.req("shadow", &self.shadow);
        w.opt("broken", &self.broken);
        w.req("level", &self.level);
        w.opt("road", &self.road);
    }
}
crate::to_v_by_put!(Leg);

record! {
    /// 出入口（R4）
    pub struct Port {
        kind: Io = req "kind",
        item_id: ItemKey = req "itemId",
        x: f64 = req "x",
        y: f64 = req "y",
        rate: f64 = req "rate",
        /// 哪段高架（后处理加的增产剂口没有）
        leg: Option<u32> = opt "leg",
        direct: Option<bool> = opt "direct",
        /// 侧边总线的口（只写 true；legs 上的 bus 是列号）
        bus: Option<bool> = opt "bus",
        seam: Option<bool> = opt "seam",
        /// 靠左侧时：第几个站、哪个槽
        station: Option<u32> = opt "station",
        slot: Option<u32> = opt "slot",
        /// 后处理加的增产剂口（只写 true）
        spray: Option<bool> = opt "spray",
    }
}

/// 一条带按流向的一部分：地面段、高架段、研究站夹带（都是下标）
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Part {
    Seg(u32),
    Leg(u32),
    Gap(u32),
}

impl FromV for Part {
    fn from_v(v: &Value, cx: &Cx) -> Res<Self> {
        let mut r = Rd::new(v, cx, "Part")?;
        let p = if let Some(i) = r.opt("seg")? {
            Part::Seg(i)
        } else if let Some(i) = r.opt("leg")? {
            Part::Leg(i)
        } else if let Some(i) = r.opt("gap")? {
            Part::Gap(i)
        } else {
            return Err(Error::new("Part 要 seg、leg、gap 之一"));
        };
        r.end()?;
        Ok(p)
    }
}
impl Part {
    fn put(&self, w: &mut Wr) {
        match self {
            Part::Seg(i) => w.req("seg", i),
            Part::Leg(i) => w.req("leg", i),
            Part::Gap(i) => w.req("gap", i),
        }
    }
}
crate::to_v_by_put!(Part);

record! {
    /// 一种物品的一条带（R2）：按流向排的各部分
    pub struct Chain {
        item_id: ItemKey = req "itemId",
        parts: Vec<Part> = req "parts",
    }
}

record! {
    /// 一块上下两侧各接哪些物品（R2）：物品 → 取 / 放。出了 route() 没人读，但分拣器和打分要用
    pub struct Sides {
        bottom: IndexMap<ItemKey, Io> = req "bottom",
        top: IndexMap<ItemKey, Io> = req "top",
    }
}

record! {
    /// 一根分拣器（R6 排，sorters.js 的 assignSorters）
    pub struct Sorter {
        gid: String = req "gid",
        bid: String = req "bid",
        /// 块里第几台
        building: u32 = req "building",
        cx: f64 = req "cx",
        side: Side = req "side",
        io: Io = req "io",
        item_id: ItemKey = req "itemId",
        seg_id: Option<u32> = nul "segId",
        col: f64 = req "col",
        length: f64 = req "length",
    }
}

/// 一条罚分（route.js 的 addPenalty）。先后算数：提前拒绝的下限是同序的部分和，hot 按它
#[derive(Clone, Debug, PartialEq)]
pub struct Penalty {
    pub kind: PenaltyKind,
    pub amount: f64,
    pub msg: String,
    pub bids: Option<Vec<String>>,
    pub item: Option<ItemKey>,
    pub leg: Option<u32>,
    pub ch: Option<u32>,
    /// 后处理加的（finishOne / finishTail）：JS 只写 kind、amount、msg 三个键
    pub bare: bool,
}

impl Penalty {
    /// 后处理加的一条：amount 0，只有说明
    pub fn finish(kind: PenaltyKind, msg: String) -> Self {
        Penalty {
            kind,
            amount: 0.0,
            msg,
            bids: None,
            item: None,
            leg: None,
            ch: None,
            bare: true,
        }
    }
}

impl FromV for Penalty {
    fn from_v(v: &Value, cx: &Cx) -> Res<Self> {
        let mut r = Rd::new(v, cx, "Penalty")?;
        let kind = r.req("kind")?;
        let amount = r.req("amount")?;
        let msg = r.req("msg")?;
        let bids: Option<Option<Vec<String>>> = r.opt_nul("bids")?;
        let bare = bids.is_none();
        let out = if bare {
            Penalty {
                amount,
                ..Penalty::finish(kind, msg)
            }
        } else {
            Penalty {
                kind,
                amount,
                msg,
                bids: bids.flatten(),
                item: r.nul("item")?,
                leg: r.nul("leg")?,
                ch: r.nul("ch")?,
                bare,
            }
        };
        r.end()?;
        Ok(out)
    }
}

impl Penalty {
    fn put(&self, w: &mut Wr) {
        w.req("kind", &self.kind);
        w.req("amount", &self.amount);
        w.req("msg", &self.msg);
        if !self.bare {
            w.nul("bids", &self.bids);
            w.nul("item", &self.item);
            w.nul("leg", &self.leg);
            w.nul("ch", &self.ch);
        }
    }
}
crate::to_v_by_put!(Penalty);

record! {
    /// 四个方向外沿加的地
    pub struct Ext {
        left: f64 = req "left",
        right: f64 = req "right",
        bottom: f64 = req "bottom",
        top: f64 = req "top",
    }
}

record! {
    /// 附近没地方放供电设施的东西
    pub struct Lonely {
        x: f64 = req "x",
        y: f64 = req "y",
        what: String = req "what",
        bid: Option<String> = opt "bid",
    }
}

record! {
    /// 搜索时的供电估算（power.js 的 powerBands）
    pub struct PowerPlan {
        ext: Ext = req "ext",
        extra_area: f64 = req "extraArea",
        unreachable: f64 = req "unreachable",
        lonely: Vec<Lonely> = req "lonely",
    }
}

record! {
    /// 卫星配电站在行里挖的空位（powerholes.js；R1 第二遍按它挪工厂）
    pub struct HolePlan {
        row: u32 = req "row",
        /// 行里第几台工厂起往右挪
        k: u32 = req "k",
        shift: f64 = req "shift",
        x: f64 = req "x",
    }
}

record! {
    /// 竖直高架段按路的种类数（R5 roadStats）
    pub struct Roads {
        trunk: f64 = req "trunk",
        ring: f64 = req "ring",
        street: f64 = req "street",
        local: f64 = req "local",
        max_stack: f64 = req "maxStack",
    }
}

record! {
    pub struct StationItem {
        item_id: ItemKey = req "itemId",
        role: StationRole = req "role",
    }
}

record! {
    pub struct StationPort {
        slot: u32 = req "slot",
        /// 接哪段高架（增产剂、翘曲器的口没有）
        leg: Option<u32> = opt "leg",
        item_id: ItemKey = req "itemId",
        /// 站往外送是 out
        dir: Io = req "dir",
        /// 增产剂的口、共享翘曲器的口（只写 true）
        spray: Option<bool> = opt "spray",
        warper: Option<bool> = opt "warper",
    }
}

record! {
    /// 靠左侧的物流站（R4 sideStations；score.js 拼结果时补 stack）
    pub struct Station {
        x: f64 = req "x",
        y: f64 = req "y",
        items: Vec<StationItem> = req "items",
        ports: Vec<StationPort> = req "ports",
        stack: f64 = req "stack",
        /// 替增产剂带留的站口（接站时记）
        pro_slot: Option<u32> = opt "proSlot",
    }
}

record! {
    pub struct Site {
        x: f64 = req "x",
        y: f64 = req "y",
    }
}

record! {
    /// 边缘放站时估的站位（holes.js 的 stationHoles）
    pub struct Holes {
        cost: f64 = req "cost",
        growth: f64 = req "growth",
        dist: f64 = req "dist",
        sites: Vec<Site> = req "sites",
    }
}

record! {
    /// 结构代价
    pub struct Shape {
        single: f64 = req "single",
        split: f64 = req "split",
        far: f64 = req "far",
        entries: f64 = req "entries",
        long: f64 = req "long",
        cost: f64 = req "cost",
    }
}

record! {
    /// 口味代价
    pub struct Taste {
        pyramid: f64 = req "pyramid",
        turns: f64 = req "turns",
        lifts: f64 = req "lifts",
        cost: f64 = req "cost",
    }
}

record! {
    /// 研究站夹带的一个取放口
    pub struct LabTap {
        bid: String = req "bid",
        building: u32 = req "building",
        cx: f64 = req "cx",
        slot: u32 = req "slot",
        dy: f64 = req "dy",
        /// R3 填
        y: f64 = req "y",
    }
}

record! {
    /// 研究站夹带（宇宙矩阵那种组，R2 建；R3 填 y0、y1；R4 可能翻 dout）
    pub struct LabGap {
        id: u32 = req "id",
        item_id: ItemKey = req "itemId",
        bid: String = req "bid",
        row: u32 = req "row",
        x: f64 = req "x",
        y0: f64 = req "y0",
        y1: f64 = req "y1",
        dout: f64 = req "dout",
        rate: f64 = req "rate",
        taps: Vec<LabTap> = req "taps",
    }
}

// ---------- 后处理加的（plan/src/finish/） ----------

record! {
    /// 先选好的一组供电设施位（powerReserve）
    pub struct PowerReserve {
        kind: String = req "type",
        /// 重走时记的没有这个键
        item_id: Option<u32> = opt "itemId",
        nodes: Vec<Site> = req "nodes",
    }
}

record! {
    pub struct PowerOptionsUsed {
        row_gaps: bool = req "rowGaps",
    }
}

record! {
    /// 放好的供电（power.js 的 placePower、fitPlacement）
    pub struct Power {
        options: PowerOptionsUsed = req "options",
        kind: String = req "type",
        name: String = req "name",
        item_id: u32 = req "itemId",
        model: f64 = req "model",
        size: f64 = req "size",
        cover: f64 = req "cover",
        link: f64 = req "link",
        /// 东西向、南北向一格是赤道一格的几倍（都是 1 时没有）
        ew_scale: Option<[f64; 2]> = opt "ewScale",
        /// 设施中心（往左、往下加地时可以是负的）
        nodes: Vec<Site> = req "nodes",
        extend: Ext = req "extend",
        uncovered: f64 = req "uncovered",
        warnings: Vec<String> = req "warnings",
    }
}

record! {
    /// 自动集装机：第几条链、在哪、朝哪
    pub struct Piler {
        chain: u32 = req "chain",
        x: f64 = req "x",
        y: f64 = req "y",
        dx: f64 = req "dx",
        dy: f64 = req "dy",
        item_id: ItemKey = req "itemId",
    }
}

record! {
    /// 喷涂机：第几条链、在哪（z 是带的层）、取料那一格
    pub struct Coater {
        chain: u32 = req "chain",
        x: f64 = req "x",
        y: f64 = req "y",
        z: f64 = req "z",
        ix: f64 = req "ix",
        iy: f64 = req "iy",
        item_id: ItemKey = req "itemId",
    }
}

record! {
    /// 增产剂带。从站来的有 station，从图外来的有 edge（最外头那一格）；从别的增产剂带上的四向分流器分出来的有 fan
    /// （分流器那一格：在另一条带的格子里，地面；这条带的头一格挨着它，game-rules 第 96 条）
    pub struct ProLine {
        cells: Vec<Cell> = req "cells",
        station: Option<LegStation> = nul "station",
        item_id: u32 = req "itemId",
        rate: f64 = req "rate",
        edge: Option<[f64; 2]> = nul "edge",
        fan: Option<[f64; 2]> = opt "fan",
    }
}

record! {
    /// 共享翘曲器的带（跨线拼完才有）
    pub struct WarperLink {
        from: LegStation = req "from",
        to: LegStation = req "to",
        cells: Vec<Cell> = req "cells",
    }
}

record! {
    /// 利用率（metrics/space.js、delivered.js；后一种多两样）
    pub struct Space {
        edge_cost: Option<f64> = opt "edgeCost",
        space: f64 = req "space",
        ex_belt: Option<f64> = opt "exBelt",
        factory: f64 = req "factory",
        rows: f64 = req "rows",
        used_cells: f64 = req "usedCells",
        factory_cells: f64 = req "factoryCells",
        area: f64 = req "area",
    }
}

record! {
    /// 伸到图外以后的面积和带数（只有省带的方案要）
    pub struct Delivery {
        area: f64 = req "area",
        belts: f64 = req "belts",
    }
}

record! {
    /// 重走的账（reroute.js 的 L.reroute）。几个用时在 Rust 里记 0
    pub struct RerouteStats {
        nets: f64 = req "nets",
        passes: f64 = req "passes",
        kept: f64 = req "kept",
        switched: f64 = req "switched",
        flipped: f64 = req "flipped",
        self_fix: f64 = req "selfFix",
        pops: f64 = req "pops",
        map_pops: f64 = req "mapPops",
        map_ms: f64 = req "mapMs",
        pow_ms: f64 = req "powMs",
        setup_ms: f64 = req "setupMs",
        pass_ms: f64 = req "passMs",
        meets: Option<Vec<f64>> = nul "meets",
        reverted: f64 = req "reverted",
        gated: Option<f64> = opt "gated",
        repair_ms: f64 = req "repairMs",
        ms: f64 = req "ms",
    }
}

record! {
    /// route() 排完的布局（score.js 结尾的 result）。rows、pads、blocks 在 JS 里就是搜索状态的那几个对象
    pub struct Layout {
        rows: Vec<Vec<String>> = req "rows",
        pads: Dict<f64> = req "pads",
        blocks: Option<Dict<Block>> = nul "blocks",
        /// R1
        pos: IndexMap<String, Pos> = req "pos",
        /// R3
        row_cy: Vec<f64> = req "rowCy",
        /// R1
        row_below: Vec<f64> = req "rowBelow",
        row_above: Vec<f64> = req "rowAbove",
        /// R3
        channels: Vec<Channel> = req "channels",
        segments: Vec<Segment> = req "segments",
        legs: Vec<Leg> = req "legs",
        /// R4
        ports: Vec<Port> = req "ports",
        /// R2
        chains: Vec<Chain> = req "chains",
        sides: IndexMap<String, Sides> = req "sides",
        // 下面是 R6 算的
        width: f64 = req "width",
        /// R3、R4 定
        height: f64 = req "height",
        area: f64 = req "area",
        fill: f64 = req "fill",
        belts: f64 = req "belts",
        air_belts: f64 = req "airBelts",
        longest_belt: f64 = req "longestBelt",
        longest_belt_item: Option<ItemKey> = nul "longestBeltItem",
        sorters: f64 = req "sorters",
        sorter_list: Vec<Sorter> = req "sorterList",
        /// 分拣器长度 → 根数（键 "1"、"2"、"3"……，JS 按数排）
        sorter_lengths: Dict<f64> = req "sorterLengths",
        factories: f64 = req "factories",
        penalties: Vec<Penalty> = req "penalties",
        penalty: f64 = req "penalty",
        /// 罚分里提到的块，第一次出现的先后
        hot: Vec<String> = req "hot",
        feasible: bool = req "feasible",
        /// 没开供电时 null
        power_plan: Option<PowerPlan> = nul "powerPlan",
        /// R1（第二遍挖的空位）
        power_holes: Vec<HolePlan> = req "powerHoles",
        /// R1 的辅路，绝对列号（搜索状态里的是相对的）
        streets: Vec<f64> = req "streets",
        /// R5
        roads: Roads = req "roads",
        /// 主干走廊的列（只有靠左侧时）
        trunk: Option<f64> = nul "trunk",
        /// R4（靠左侧时才有站）
        stations: Vec<Station> = req "stations",
        /// 边缘放站时的估算，别的时候 null
        holes: Option<Holes> = nul "holes",
        shape: Shape = req "shape",
        cost: f64 = req "cost",
        level_cost: f64 = req "levelCost",
        taste: Taste = req "taste",
        quick: bool = req "quick",
        /// 有研究站夹带的线才有这个键
        lab_gaps: Option<Vec<LabGap>> = opt "labGaps",
        /// route.js 在 noLift 时加（只写 true）
        no_lift: Option<bool> = opt "noLift",
        /// 跨线图的一块：哪几行离线远了（近了）放回原来的间距（route.js 的 looseRows），没放开过的没有这个键
        loose: Option<Vec<bool>> = opt "loose",
        /// 另切过分带的带着切点（lane-cuts.js；后处理不读，原样留着）
        lane_repair: Option<Value> = opt "laneRepair",
        // 下面是后处理加的（都可以没有）
        station_type: Option<StationType> = opt "stationType",
        /// 站接在边缘时是 'edge'
        station_mode: Option<String> = opt "stationMode",
        attach_kept: Option<f64> = opt "attachKept",
        /// 先选好的供电设施位，放供电时用掉、删掉
        power_reserve: Option<PowerReserve> = opt "powerReserve",
        /// 高架落地省了几节
        grounded_belts: Option<f64> = opt "groundedBelts",
        warper_notes: Option<Vec<String>> = opt "warperNotes",
        warper_links: Option<Vec<WarperLink>> = opt "warperLinks",
        pilers: Option<Vec<Piler>> = opt "pilers",
        coaters: Option<Vec<Coater>> = opt "coaters",
        pro_lines: Option<Vec<ProLine>> = opt "proLines",
        addon_notes: Option<Vec<String>> = opt "addonNotes",
        /// 几条带没喷上
        spray_missed: Option<f64> = opt "sprayMissed",
        /// 集装机放不下时的说明
        stack_short: Option<String> = opt "stackShort",
        /// 喷涂机和增产剂带不整齐，最终代价多算多少（ctx.sprayTidy）
        spray_mess: Option<f64> = opt "sprayMess",
        /// 跨线的块：过线的段头往外的头几格，收尾时别的东西不许占（finish/ways.rs）
        way_out: Option<Vec<Cell>> = opt "wayOut",
        /// 跨线的块：收尾差在哪几处（finish/hurt.rs），从哪几台中间拉开能补上
        hurt: Option<Vec<String>> = opt "hurt",
        reroute: Option<RerouteStats> = opt "reroute",
        power: Option<Power> = opt "power",
        /// 布局坐标加上它是出蓝图的坐标（往左、往下加了地）
        origin: Option<Site> = opt "origin",
        /// 伸到图外四边各加了几格
        ports_out: Option<Ext> = opt "portsOut",
        delivery: Option<Delivery> = opt "delivery",
        space: Option<Space> = opt "space",
        final_cost: Option<f64> = opt "finalCost",
    }
}

/// route() 的返回：排完的布局，或者被 rejectFloor 提前拒了（cost 是当时的下限，route.js / score.js 的 { rejected: true, cost }）
#[derive(Clone, Debug, PartialEq)]
pub enum RouteOutcome {
    Rejected { cost: f64 },
    Done(Box<Layout>),
}

impl FromV for RouteOutcome {
    fn from_v(v: &Value, cx: &Cx) -> Res<Self> {
        if v.get("rejected").is_some() {
            let mut r = Rd::new(v, cx, "Rejected")?;
            let rejected: bool = r.req("rejected")?;
            if !rejected {
                return Err(Error::new("rejected 只会是 true"));
            }
            let cost = r.req("cost")?;
            r.end()?;
            Ok(RouteOutcome::Rejected { cost })
        } else {
            Layout::from_v(v, cx).map(|l| RouteOutcome::Done(Box::new(l)))
        }
    }
}
impl ToV for RouteOutcome {
    fn to_v(&self, cx: &Cx) -> Value {
        match self {
            RouteOutcome::Rejected { cost } => {
                let mut w = Wr::new(cx);
                w.raw("rejected", Value::Bool(true));
                w.req("cost", cost);
                w.done()
            }
            RouteOutcome::Done(l) => l.to_v(cx),
        }
    }
}
