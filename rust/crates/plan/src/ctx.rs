//! route() 的上下文 c（src/plan/route.js 的 layout()）：六步依次读写的那一个对象，字段照 JS 的先后、注释写是哪一步写的
//! （R1 positions.js placeBlocks → R2 belts.js routeItems → R3 tracks.js placeTracks → R4 ports.js placePorts
//! → R5 elevation.js liftLegs / rampLegs / estimateLegs → R6 score.js scoreLayout，同 model 的 layout.rs）。
//!
//! 怎么对上 JS：
//! - JS 的 c 一开始就给后面各步的字段占好位（undefined）。这里字段也一开始就在（数先填 UNSET，表先空着），`stage` 记跑到了哪一步：
//!   写成快照（`to_v`）时还没跑到的那一步写的字段写 undefined；读快照（`from_v`）时没有的填占位、按有哪些字段推出 stage。
//!   每一步跑完把 stage 改成自己那一档（R5 是 Elevated，R6 不用改）。
//! - 段、高架段直接用 model 的 Segment、Leg。JS 按步加键：R2 建段，R3 才加 track、y；R2 建高架段，R4 给入口、出口加 py，
//!   R5 开头给每段加 shadow（level 有的段开头就写、有的分完层才写）。还没写的先填占位（track -1，y、py、level UNSET，shadow 空），
//!   stage 没到就不写这几个键。liftLegs 中途（preLegElevFloor、elevAsk 看到的）只有一部分段有 level，读得进来，写回去会多出 level。
//! - placeBlocks 放在 c 上的闭包：纯读的 atPort、entryCol、exitCol、extraTop、extraBottom、itemBids 是 RouteCtx 的方法（positions.rs）；
//!   addLoad、bestColumn 有状态（每行被工厂占的列、每列已有的竖直段），在 `cols`（positions.rs 的 Columns）里，调的时候只借这一个字段。
//! - addPenalty 是 `penalties.add`（也只借这一个字段）。scoreLayout 记的惩罚不拼字，记在 `score_pens`（接在 penalties 后面，
//!   先后同 JS 的 c.penalties），写快照时才拼成字（同 JS）；打分时排的分拣器放在 `score_plan`（JS 没有这一项，拼字要用）。
//! - rejectFloor（c.opt.rejectFloor）不在这里：要问它的几步（preLegFloor 只看有没有，scoreLayout、liftLegs 里的 elevAsk 要调）
//!   多收一个 `&mut model::RouteHooks`（docs/rust-port.md「建议的 Rust 结构」）。elevAsk 挂没挂在 c 上是 `elev_ask`。
//! - JS 抛错的地方返回 `RouteError`。
//!
//! 快照：tools/rust/capture-steps.mjs 抓每一步前后的 c（out/rust-golden/calls/steps/），c.graph 写成 {"$fn":"skipped"}（就是那条线的 graph.json）。
//! 对拍一步：`CtxInputs::from_v(c)` 读输入那几项，`RouteCtx::from_v(&graph, &inputs, c)` 读成上下文，跑 Rust 那一步，
//! `ctx.to_v()` 和 JS 调用之后的 c 用 golden::diff 比（例子见 tests/positions.rs）。
use crate::positions::Columns;
use crate::score::ScorePen;
use model::conv::{Cx, Dict, Error, FromV, Res, ToV};
use model::golden::fast::IndexMap;
use model::golden::{self, Value};
use model::ids::ItemKey;
use model::layout::{
    Chain, Channel, HolePlan, Io, LabGap, Leg, Penalty, PenaltyKind, Port, Pos, Roads, Segment,
    Shape, Side, Sides, StationItem, StationPort, Tap,
};
use model::options::{Opt, PenaltyTable, RouteOptions};
use model::state::{Block, SearchState};
use model::{record, Graph};
use std::fmt;

/// 分拣器的安排和只数不数的结果：和 sorters.rs 的是同一套类型（score.js 的 sorterPlanOf、preLegWantFloor 写进 c.sorterPlan、c.wantCounts）
pub use crate::sorters::{
    Slow as SlowSorter, SorterCounts as WantCounts, SorterPlan, Starved, TooLong,
};

/// 还没写的数（JS 的 undefined）先填它：比大小都是 false、算出来是 NaN，和 undefined 一样
pub const UNSET: f64 = f64::NAN;
/// 段的 track 还没分（R3 之前）时的占位：R3 分轨中途也临时写 -1
pub const TRACK_UNSET: i32 = -1;

/// 跑到了哪一步：决定快照里哪些字段、哪些键是 undefined（见文件开头）
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum Stage {
    /// layout() 刚建好 c
    New,
    /// R1 placeBlocks 之后
    Placed,
    /// R2 routeItems 之后
    Routed,
    /// R3 placeTracks 之后：段有了 track、y
    Tracked,
    /// R4 placePorts 之后：入口、出口段有了 py
    Ported,
    /// R5 开头起：每段高架都有了 shadow、level
    Elevated,
}

/// 每块上下两侧各接哪些物品（JS 的 c.sides：块号 → { bottom, top }，各是 物品 → 取 / 放 的 Map）记成的平表。块用它在 pos 里的
/// 下标 i 认，第 2i 侧是下侧、2i + 1 侧是上侧（[`side_no`]）；一侧的物品按记上的先后串着（就是 Map 的先后）。
/// 布线边挂通道边记、记完整张挪给 c，分拣器和打分直接读；写快照、拼 JS 那份布局时才拼成 Map（[`SideLists::to_map`]）
#[derive(Clone, Debug, Default, PartialEq)]
pub struct SideLists {
    at: Vec<SideAt>,
    items: Vec<SideItem>,
}

/// 一侧：几种物品、第一种在 items 里第几项（没有时 SIDE_END）
#[derive(Clone, Copy, Debug, PartialEq)]
struct SideAt {
    n: u32,
    first: u32,
}

/// 一侧的一种物品，next 是这一侧的下一种（没有时 SIDE_END）
#[derive(Clone, Copy, Debug, PartialEq)]
struct SideItem {
    item: ItemKey,
    io: Io,
    next: u32,
}

const SIDE_END: u32 = u32::MAX;

/// pos 里第 i 块的下侧、上侧在 [`SideLists`] 里是第几侧
#[inline]
pub fn side_no(i: usize, side: Side) -> usize {
    2 * i + usize::from(side == Side::Top)
}

impl SideLists {
    /// n 块的空表（缓冲接着用）
    pub fn reset(&mut self, n: usize) {
        self.items.clear();
        self.at.clear();
        self.at.resize(
            2 * n,
            SideAt {
                n: 0,
                first: SIDE_END,
            },
        );
    }

    /// 几块
    pub fn blocks(&self) -> usize {
        self.at.len() / 2
    }

    /// 第 k 侧有几种物品
    #[inline]
    pub fn len_of(&self, k: usize) -> usize {
        self.at[k].n as usize
    }

    /// 第 k 侧的物品（记上的先后）
    #[inline]
    pub fn items_of(&self, k: usize) -> impl Iterator<Item = (ItemKey, Io)> + '_ {
        let mut j = self.at[k].first;
        std::iter::from_fn(move || {
            let e = self.items.get(j as usize)?;
            j = e.next;
            Some((e.item, e.io))
        })
    }

    /// 第 k 侧记上这种物品（同 Map.set：记过的改值、先后不变）
    pub fn set(&mut self, k: usize, item: ItemKey, io: Io) {
        let mut last = SIDE_END;
        let mut j = self.at[k].first;
        while j != SIDE_END {
            let e = &mut self.items[j as usize];
            if e.item == item {
                e.io = io;
                return;
            }
            last = j;
            j = e.next;
        }
        let new = self.items.len() as u32;
        self.items.push(SideItem {
            item,
            io,
            next: SIDE_END,
        });
        match last {
            SIDE_END => self.at[k].first = new,
            _ => self.items[last as usize].next = new,
        }
        self.at[k].n += 1;
    }

    /// 拼成 JS 那张 Map，bids 是 pos 的键（按 pos 的先后）
    pub fn to_map<'k>(&self, bids: impl Iterator<Item = &'k String>) -> IndexMap<String, Sides> {
        bids.zip(0..self.blocks())
            .map(|(bid, i)| {
                let side = |s| self.items_of(side_no(i, s)).collect();
                let sides = Sides {
                    bottom: side(Side::Bottom),
                    top: side(Side::Top),
                };
                (bid.clone(), sides)
            })
            .collect()
    }

    /// 从 JS 那张 Map 抄（读快照、对拍用）：bids 是 pos 的键。两边的块对不上时返回 None
    pub fn from_map<'k>(
        bids: impl ExactSizeIterator<Item = &'k String>,
        map: &IndexMap<String, Sides>,
    ) -> Option<Self> {
        if map.len() != bids.len() {
            return None;
        }
        let mut l = SideLists::default();
        l.reset(bids.len());
        for (i, bid) in bids.enumerate() {
            let sd = map.get(bid)?;
            for (side, items) in [(Side::Bottom, &sd.bottom), (Side::Top, &sd.top)] {
                for (&item, &io) in items {
                    l.set(side_no(i, side), item, io);
                }
            }
        }
        Some(l)
    }
}

/// 一个取放口（model 的 Tap）：接的块记 places 的下标
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct TapAt {
    pub p: u32,
    pub io: Io,
    pub rate: f64,
}

/// 各段的取放口（JS 的 segments[].taps），一段接一段放在一张表里。搜索一张图几十上百个口，带着块号的字逐个抄很费时间，
/// 所以 segments 里的 taps 先空着，写快照、拼布局时才写（[`SegTaps::fill`]）
#[derive(Clone, Debug, Default, PartialEq)]
pub struct SegTaps {
    list: Vec<TapAt>,
    /// 各段止于 list 的第几项（不含）
    ends: Vec<u32>,
}

impl SegTaps {
    pub fn clear(&mut self) {
        self.list.clear();
        self.ends.clear();
    }
    /// 接在正在写的那一段后面
    pub fn push(&mut self, t: TapAt) {
        self.list.push(t);
    }
    /// 这一段写完了
    pub fn end_seg(&mut self) {
        self.ends.push(self.list.len() as u32);
    }
    /// 第 si 段的（后面几步自己加的段没有）
    pub fn of(&self, si: usize) -> &[TapAt] {
        let Some(&to) = self.ends.get(si) else {
            return &[];
        };
        let from = if si == 0 { 0 } else { self.ends[si - 1] };
        &self.list[from as usize..to as usize]
    }
    /// 写成各段的 taps
    pub fn fill(&self, places: &[Pos], segments: &mut [Segment]) {
        for (si, s) in segments.iter_mut().enumerate().take(self.ends.len()) {
            let tap = |t: &TapAt| Tap {
                bid: places[t.p as usize].bid.clone(),
                io: t.io,
                rate: t.rate,
            };
            s.taps = self.of(si).iter().map(tap).collect();
        }
    }
}

/// route() 里 JS 会抛错的地方（块的台数对不上、未知的组……）：消息照 JS 的意思写
#[derive(Clone, Debug, PartialEq)]
pub struct RouteError(pub String);

impl RouteError {
    pub fn new(msg: impl Into<String>) -> Self {
        RouteError(msg.into())
    }
}

impl fmt::Display for RouteError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.0)
    }
}

impl std::error::Error for RouteError {}

/// c.penalties 和 addPenalty（route.js）：先后算数（提前拒绝的下限是同序的部分和，hot 按它）
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Penalties(pub Vec<Penalty>);

impl Penalties {
    /// addPenalty(kind, amount, msg, bids = null, item = null, leg = null, ch = null)。
    /// bids、item、leg、ch 只给网页标在图上，bids 也决定退火先挪哪几块（hot）
    #[allow(clippy::too_many_arguments)]
    pub fn add(
        &mut self,
        kind: PenaltyKind,
        amount: f64,
        msg: impl Into<String>,
        bids: Option<Vec<String>>,
        item: Option<ItemKey>,
        leg: Option<u32>,
        ch: Option<u32>,
    ) {
        self.0.push(Penalty {
            kind,
            amount,
            msg: msg.into(),
            bids,
            item,
            leg,
            ch,
            bare: false,
        });
    }
}

impl std::ops::Deref for Penalties {
    type Target = Vec<Penalty>;
    fn deref(&self) -> &Vec<Penalty> {
        &self.0
    }
}

record! {
    /// 靠左侧的一个物流站（R4 ports.js 建，c.stations 的一项；score.js 拼结果时再加 stack，成了 model 的 Station）
    pub struct SideStation {
        x: f64 = req "x",
        y: f64 = req "y",
        items: Vec<StationItem> = req "items",
        ports: Vec<StationPort> = req "ports",
    }
}

/// route() 的上下文 c。输入那几项借调用方的（JS 里也是同一批对象），各步写的字段归它自己
#[derive(Clone, Debug)]
pub struct RouteCtx<'a> {
    // ---------- layout() 建 c 时就有 ----------
    pub graph: &'a Graph,
    /// 自下而上每行的块号
    pub rows: &'a [Vec<String>],
    pub pads: &'a Dict<f64>,
    pub blocks: Option<&'a Dict<Block>>,
    /// 辅路（相对生产区第一列）
    pub streets: &'a [f64],
    /// 调用方给的选项（没人读，快照里有）
    pub options: &'a RouteOptions,
    /// 合好的选项（JS 的 opt；P 就是 opt.penalty，见 `p()`）
    pub opt: &'a Opt,
    /// 物流站靠左侧
    pub side: bool,
    /// 行数（JS 的 R）
    pub r: usize,
    pub penalties: Penalties,
    /// 第二遍要挖的配电站空位（layout/powerholes.js），第一遍 None（JS 的 null）
    pub hole_plan: Option<&'a [HolePlan]>,
    /// 跨线图里不排紧的行（route.rs 的 loose_rows），平常 None（JS 的 null）
    pub loose: Option<Vec<bool>>,
    /// 跑到了哪一步（JS 里没有，见文件开头）
    pub stage: Stage,

    // ---------- R1 positions.js ----------
    /// 块的位置，按放块的先后。JS 的 pos（Map<块号, Pos>）和 blocksOf（Map<组号, Pos[]>）引用同一批对象，这里对象放在 places 里、两张表存下标
    pub places: Vec<Pos>,
    /// 块号 → places 的下标（JS 的 pos，先后同 Map）
    pub pos: IndexMap<String, usize>,
    /// 组号 → 这组的块（places 的下标，JS 的 blocksOf）
    pub blocks_of: IndexMap<String, Vec<usize>>,
    /// 主干走廊的列（7）
    pub corridor: f64,
    /// 卫星配电站的空位（JS 的 holePlan ?? []，同一个数组）
    pub power_holes: &'a [HolePlan],
    /// 每行本体在中心上方、下方各占几行
    pub row_above: Vec<f64>,
    pub row_below: Vec<f64>,
    /// 物流站中心列（3）
    pub station_x: f64,
    /// 辅路的绝对列号
    pub street_x: Vec<f64>,
    /// 左边缘（0）、右边缘（工厂右侧第一列）
    pub x_l: f64,
    pub x_r: f64,
    /// addLoad、bestColumn 的状态
    pub cols: Columns,

    // ---------- R2 belts.js ----------
    pub belt_cap: f64,
    pub chains: Vec<Chain>,
    pub legs: Vec<Leg>,
    pub pile_cap: f64,
    pub raw_cap: f64,
    pub segments: Vec<Segment>,
    /// 各段的取放口（segments 里的 taps 空着）
    pub taps: SegTaps,
    /// 每块上下两侧各接哪些物品（按 pos 的下标，不拼成 JS 那张 Map）
    pub sides: SideLists,
    /// 研究站夹带：有才写（JS 没有夹带的线不写，c 里是 undefined）
    pub lab_gaps: Option<Vec<LabGap>>,

    // ---------- R3 tracks.js、R4 ports.js（height 两步都写）----------
    pub channels: Vec<Channel>,
    pub height: f64,
    pub row_cy: Vec<f64>,
    pub ports: Vec<Port>,
    pub stations: Vec<SideStation>,

    // ---------- R6 score.js 的 scoreLayout（路网统计，提前拒绝的两问都过了才写）----------
    pub roads: Option<Roads>,
    // ---------- route.js 的 layout() 和 score.js 的几问 ----------
    /// 高架之前排好的分拣器（earlySorters、noLift），scoreLayout 直接用
    pub sorter_plan: Option<SorterPlan>,
    /// preLegWantFloor 数的够不着、太慢的条数
    pub want_counts: Option<WantCounts>,
    /// 一段一段定轨（tracks.rs 的 step_assign）时已经知道有几根分拣器够不着：下限先算上
    pub step_far: f64,
    /// want_counts 是分拣器那份缓冲第几次数的（sorters::Scratch::counted，只在同一份缓冲里认；0 是没数过）
    pub want_no: u64,
    /// layout() 把 elevAsk 挂到了 c 上（liftLegs 分层的局部搜索之前要问一次）
    pub elev_ask: bool,
    /// elevAsk 拒了时的下限
    pub elev_rejected: Option<f64>,
    // ---------- Rust 才有的（快照里没有这几项）----------
    /// 结构代价的几个数（score.rs 的 count_shape），布完线就定了
    pub shape: Option<Shape>,
    /// scoreLayout 记的惩罚（JS 的 c.penalties 里接在前几步记的后面）：只记数，字到写快照、拼布局时再拼
    pub score_pens: Vec<ScorePen>,
    /// scoreLayout 自己排的分拣器（没有提前排的时候；score_pens 拼字从它取）
    pub score_plan: Option<SorterPlan>,
}

impl<'a> RouteCtx<'a> {
    /// layout() 建 c（route.js）：state 是排法（rows、pads、blocks、streets），hole_plan 只有挖配电站空位的第二遍才有
    pub fn new(
        graph: &'a Graph,
        state: &'a SearchState,
        options: &'a RouteOptions,
        opt: &'a Opt,
        hole_plan: Option<&'a [HolePlan]>,
    ) -> Self {
        RouteCtx {
            graph,
            rows: &state.rows,
            pads: &state.pads,
            blocks: state.blocks.as_ref(),
            streets: state.streets(),
            options,
            opt,
            side: opt.station.is_some(),
            r: state.rows.len(),
            penalties: Penalties::default(),
            hole_plan,
            loose: None,
            stage: Stage::New,
            places: Vec::new(),
            pos: IndexMap::default(),
            blocks_of: IndexMap::default(),
            corridor: UNSET,
            power_holes: &[],
            row_above: Vec::new(),
            row_below: Vec::new(),
            station_x: UNSET,
            street_x: Vec::new(),
            x_l: UNSET,
            x_r: UNSET,
            cols: Columns::default(),
            belt_cap: UNSET,
            chains: Vec::new(),
            legs: Vec::new(),
            pile_cap: UNSET,
            raw_cap: UNSET,
            segments: Vec::new(),
            taps: SegTaps::default(),
            sides: SideLists::default(),
            lab_gaps: None,
            channels: Vec::new(),
            height: UNSET,
            row_cy: Vec::new(),
            ports: Vec::new(),
            stations: Vec::new(),
            roads: None,
            sorter_plan: None,
            want_counts: None,
            step_far: 0.0,
            want_no: 0,
            elev_ask: false,
            elev_rejected: None,
            shape: None,
            score_pens: Vec::new(),
            score_plan: None,
        }
    }

    /// JS 的 P（就是 opt.penalty）
    pub fn p(&self) -> &'a PenaltyTable {
        &self.opt.penalty
    }

    /// pos.get(bid)
    pub fn pos_of(&self, bid: &str) -> Option<&Pos> {
        self.pos.get(bid).map(|&i| &self.places[i])
    }

    /// pos 按 Map 的先后（pos.forEach、pos.keys()）
    pub fn pos_iter(&self) -> impl Iterator<Item = (&str, &Pos)> {
        self.pos.iter().map(|(b, &i)| (b.as_str(), &self.places[i]))
    }

    /// blocksOf.get(gid)：这组的块（没有时空的，JS 是 undefined）
    pub fn group_blocks(&self, gid: &str) -> impl Iterator<Item = &Pos> {
        self.blocks_of
            .get(gid)
            .map(Vec::as_slice)
            .unwrap_or(&[])
            .iter()
            .map(|&i| &self.places[i])
    }

    /// 写成快照的样子（同 capture-steps.mjs 抓的 c）：字段照 JS 的先后，闭包写成 {"$fn":"名字"}，graph 写 {"$fn":"skipped"}，
    /// 还没跑到的那一步写的字段写 undefined。结果是记录（Value::Rec），和 JS 比不看键的先后
    pub fn to_v(&self) -> Value {
        let cx = &self.graph.cx();
        let fun = |name: &str| Value::Fn(name.to_string());
        let num = Value::Num;
        let opt_v = |v: Option<Value>| v.unwrap_or(Value::Undef);
        let pos = Value::Map(
            self.pos_iter()
                .map(|(b, p)| (Value::Str(b.to_string()), p.to_v(cx)))
                .collect(),
        );
        let legs = Value::Arr(self.legs.iter().map(|l| self.leg_v(l, cx)).collect());
        let mut segs = self.segments.clone();
        self.taps.fill(&self.places, &mut segs);
        let segments = Value::Arr(segs.iter().map(|s| self.seg_v(s, cx)).collect());
        // (键, 哪一步之后才有, 值)：建 c 时就有的是 New；labGaps 往下是有才写的，也记成 New
        let fields: Vec<(&str, Stage, Value)> = vec![
            ("graph", Stage::New, fun("skipped")),
            ("rows", Stage::New, arr(self.rows, cx)),
            ("pads", Stage::New, self.pads.to_v(cx)),
            (
                "blocks",
                Stage::New,
                self.blocks.map_or(Value::Null, |b| b.to_v(cx)),
            ),
            ("streets", Stage::New, arr(self.streets, cx)),
            ("options", Stage::New, self.options.to_v(cx)),
            ("opt", Stage::New, self.opt.to_v(cx)),
            ("side", Stage::New, Value::Bool(self.side)),
            ("R", Stage::New, num(self.r as f64)),
            ("P", Stage::New, self.opt.penalty.to_v(cx)),
            ("penalties", Stage::New, self.penalties_v(cx)),
            ("addPenalty", Stage::New, fun("addPenalty")),
            (
                "holePlan",
                Stage::New,
                self.hole_plan.map_or(Value::Null, |h| arr(h, cx)),
            ),
            (
                "loose",
                Stage::New,
                self.loose.as_ref().map_or(Value::Null, |l| arr(l, cx)),
            ),
            // R1
            ("addLoad", Stage::Placed, fun("addLoad")),
            ("atPort", Stage::Placed, fun("atPort")),
            ("bestColumn", Stage::Placed, fun("bestColumn")),
            ("blocksOf", Stage::Placed, self.blocks_of_v(cx)),
            ("corridor", Stage::Placed, num(self.corridor)),
            ("entryCol", Stage::Placed, fun("entryCol")),
            ("exitCol", Stage::Placed, fun("exitCol")),
            ("extraBottom", Stage::Placed, fun("extraBottom")),
            ("extraTop", Stage::Placed, fun("extraTop")),
            ("itemBids", Stage::Placed, fun("itemBids")),
            ("pos", Stage::Placed, pos),
            ("powerHoles", Stage::Placed, arr(self.power_holes, cx)),
            ("rowAbove", Stage::Placed, arr(&self.row_above, cx)),
            ("rowBelow", Stage::Placed, arr(&self.row_below, cx)),
            ("stationX", Stage::Placed, num(self.station_x)),
            ("streetX", Stage::Placed, arr(&self.street_x, cx)),
            ("xL", Stage::Placed, num(self.x_l)),
            ("xR", Stage::Placed, num(self.x_r)),
            // R2
            ("beltCap", Stage::Routed, num(self.belt_cap)),
            ("chains", Stage::Routed, arr(&self.chains, cx)),
            ("legs", Stage::Routed, legs),
            ("pileCap", Stage::Routed, num(self.pile_cap)),
            ("rawCap", Stage::Routed, num(self.raw_cap)),
            ("segments", Stage::Routed, segments),
            (
                "sides",
                Stage::Routed,
                self.sides.to_map(self.pos.keys()).to_v(cx),
            ),
            (
                "labGaps",
                Stage::New,
                opt_v(self.lab_gaps.as_ref().map(|g| g.to_v(cx))),
            ),
            // R3、R4
            ("channels", Stage::Tracked, arr(&self.channels, cx)),
            ("height", Stage::Tracked, num(self.height)),
            ("rowCy", Stage::Tracked, arr(&self.row_cy, cx)),
            ("ports", Stage::Ported, arr(&self.ports, cx)),
            ("stations", Stage::Ported, arr(&self.stations, cx)),
            // R6 和 layout() 的几问
            (
                "roads",
                Stage::New,
                opt_v(self.roads.as_ref().map(|r| r.to_v(cx))),
            ),
            (
                "sorterPlan",
                Stage::New,
                opt_v(self.sorter_plan.as_ref().map(|p| p.to_v(cx))),
            ),
            (
                "wantCounts",
                Stage::New,
                opt_v(self.want_counts.as_ref().map(|w| w.to_v(cx))),
            ),
            (
                "elevAsk",
                Stage::New,
                if self.elev_ask {
                    fun("elevAsk")
                } else {
                    Value::Undef
                },
            ),
            (
                "elevRejected",
                Stage::New,
                opt_v(self.elev_rejected.map(num)),
            ),
        ];
        Value::Rec(
            fields
                .into_iter()
                .map(|(k, s, v)| {
                    (
                        k.to_string(),
                        if self.stage >= s { v } else { Value::Undef },
                    )
                })
                .collect(),
        )
    }

    /// c.penalties：前几步记的，再接 scoreLayout 记的（这时拼字）
    fn penalties_v(&self, cx: &Cx) -> Value {
        let plan = self.score_plan.as_ref().or(self.sorter_plan.as_ref());
        let ours = self.score_pens.iter().map(|x| x.to_penalty(plan).to_v(cx));
        Value::Arr(
            self.penalties
                .0
                .iter()
                .map(|x| x.to_v(cx))
                .chain(ours)
                .collect(),
        )
    }

    fn blocks_of_v(&self, cx: &Cx) -> Value {
        Value::Map(
            self.blocks_of
                .iter()
                .map(|(g, list)| {
                    let ps = list.iter().map(|&i| self.places[i].to_v(cx)).collect();
                    (Value::Str(g.clone()), Value::Arr(ps))
                })
                .collect(),
        )
    }

    /// 高架段按 stage 去掉 JS 这时还没有的键（py：R4；shadow、level：R5）
    fn leg_v(&self, l: &Leg, cx: &Cx) -> Value {
        let mut v = l.to_v(cx);
        if let Value::Rec(m) = &mut v {
            if self.stage < Stage::Ported {
                m.shift_remove("py");
            }
            if self.stage < Stage::Elevated {
                m.shift_remove("shadow");
                m.shift_remove("level");
            }
        }
        v
    }

    /// 段按 stage 去掉 JS 这时还没有的键（track、y：R3）
    fn seg_v(&self, s: &Segment, cx: &Cx) -> Value {
        let mut v = s.to_v(cx);
        if let (Value::Rec(m), true) = (&mut v, self.stage < Stage::Tracked) {
            m.shift_remove("track");
            m.shift_remove("y");
        }
        v
    }

    /// 读快照：输入那几项从 inputs 借（先用 `CtxInputs::from_v` 读同一份 c），别的字段从 c 读，stage 按有哪些字段推：
    /// 有 pos 是 Placed，有 segments 是 Routed，有 channels 是 Tracked，有 ports 是 Ported，高架段有 shadow 是 Elevated。
    /// cols 照 pos 重建（竖直段是空的：addLoad 只在 R2 里调，R2 之后的快照里也不再有人用 bestColumn）
    pub fn from_v(graph: &'a Graph, inputs: &'a CtxInputs, c: &Value) -> Res<Self> {
        let cx = graph.cx();
        let cx = &cx;
        let mut ctx = RouteCtx::new(
            graph,
            &inputs.state,
            &inputs.options,
            &inputs.opt,
            inputs.hole_plan.as_deref(),
        );
        // 没有这个键或者是 undefined 都当还没写
        let get = |k: &str| match c.get(k) {
            None | Some(Value::Undef) => None,
            Some(v) => Some(v),
        };
        let need = |k: &str| get(k).ok_or_else(|| Error::new(format!("快照的 c 缺 {k}")));
        let read =
            |k: &str| -> Res<f64> { f64::from_v(need(k)?, cx).map_err(|e| e.at(&format!(".{k}"))) };
        fn rd<T: FromV>(v: &Value, cx: &Cx, k: &str) -> Res<T> {
            T::from_v(v, cx).map_err(|e| e.at(&format!(".{k}")))
        }
        // 建 c 时就有的几项要和输入算出来的一样
        if rd::<bool>(need("side")?, cx, "side")? != ctx.side || read("R")? != ctx.r as f64 {
            return Err(Error::new("快照的 side、R 和 rows、opt 对不上"));
        }
        ctx.penalties = Penalties(rd(need("penalties")?, cx, "penalties")?);
        ctx.loose = match get("loose") {
            None | Some(Value::Null) => None,
            Some(v) => Some(rd(v, cx, "loose")?),
        };
        if let Some(pos) = get("pos") {
            ctx.stage = Stage::Placed;
            let pos: IndexMap<String, Pos> = rd(pos, cx, "pos")?;
            for (bid, p) in pos {
                ctx.pos.insert(bid, ctx.places.len());
                ctx.places.push(p);
            }
            // blocksOf 里的对象就是 pos 里的（JS 同一个对象）；对不上的（同一块号出现两次时被 pos 盖掉的那个）另放一份
            let Value::Map(groups) = need("blocksOf")? else {
                return Err(Error::new("blocksOf 要是 Map"));
            };
            for (g, list) in groups {
                let gid: String = rd(g, cx, "blocksOf")?;
                let list: Vec<Pos> = rd(list, cx, "blocksOf")?;
                let mut ids = Vec::with_capacity(list.len());
                for p in list {
                    let same = ctx.pos.get(&p.bid).copied().filter(|&i| {
                        golden::diff(
                            &ctx.places[i].to_v(cx),
                            &p.to_v(cx),
                            &golden::Opts::default(),
                        )
                        .same()
                    });
                    ids.push(same.unwrap_or_else(|| {
                        ctx.places.push(p);
                        ctx.places.len() - 1
                    }));
                }
                ctx.blocks_of.insert(gid, ids);
            }
            ctx.corridor = read("corridor")?;
            let holes: Vec<HolePlan> = rd(need("powerHoles")?, cx, "powerHoles")?;
            ctx.power_holes = inputs.hole_plan.as_deref().unwrap_or(&[]);
            if holes != ctx.power_holes {
                return Err(Error::new(
                    "powerHoles 和 holePlan 对不上（JS 里是同一个数组）",
                ));
            }
            ctx.row_above = rd(need("rowAbove")?, cx, "rowAbove")?;
            ctx.row_below = rd(need("rowBelow")?, cx, "rowBelow")?;
            ctx.station_x = read("stationX")?;
            ctx.street_x = rd(need("streetX")?, cx, "streetX")?;
            ctx.x_l = read("xL")?;
            ctx.x_r = read("xR")?;
            let mut cols = std::mem::take(&mut ctx.cols);
            cols.reset(&ctx);
            ctx.cols = cols;
        }
        if let Some(segs) = get("segments") {
            ctx.stage = Stage::Routed;
            ctx.belt_cap = read("beltCap")?;
            ctx.chains = rd(need("chains")?, cx, "chains")?;
            ctx.pile_cap = read("pileCap")?;
            ctx.raw_cap = read("rawCap")?;
            ctx.sides = SideLists::from_map(ctx.pos.keys(), &rd(need("sides")?, cx, "sides")?)
                .ok_or_else(|| Error::new("sides 和 pos 的块对不上"))?;
            let segs = segs
                .as_arr()
                .ok_or_else(|| Error::new("segments 要是数组"))?;
            ctx.segments = segs
                .iter()
                .enumerate()
                .map(|(i, s)| read_seg(s, cx).map_err(|e| e.at(&format!(".segments[{i}]"))))
                .collect::<Res<_>>()?;
            for s in &ctx.segments {
                for t in &s.taps {
                    let &p = ctx.pos.get(&t.bid).ok_or_else(|| {
                        Error::new(format!("段的取放口接的块 {} 不在 pos 里", t.bid))
                    })?;
                    ctx.taps.push(TapAt {
                        p: p as u32,
                        io: t.io,
                        rate: t.rate,
                    });
                }
                ctx.taps.end_seg();
            }
            let legs = need("legs")?
                .as_arr()
                .ok_or_else(|| Error::new("legs 要是数组"))?;
            ctx.legs = legs
                .iter()
                .enumerate()
                .map(|(i, l)| read_leg(l, cx).map_err(|e| e.at(&format!(".legs[{i}]"))))
                .collect::<Res<_>>()?;
            if legs.iter().any(|l| l.get("shadow").is_some()) {
                ctx.stage = Stage::Elevated;
            }
        }
        if let Some(g) = get("labGaps") {
            ctx.lab_gaps = Some(rd(g, cx, "labGaps")?);
        }
        if let Some(ch) = get("channels") {
            ctx.stage = ctx.stage.max(Stage::Tracked);
            ctx.channels = rd(ch, cx, "channels")?;
            ctx.height = read("height")?;
            ctx.row_cy = rd(need("rowCy")?, cx, "rowCy")?;
        }
        if let Some(ports) = get("ports") {
            ctx.stage = ctx.stage.max(Stage::Ported);
            ctx.ports = rd(ports, cx, "ports")?;
            ctx.stations = rd(need("stations")?, cx, "stations")?;
        }
        if let Some(v) = get("roads") {
            ctx.roads = Some(rd(v, cx, "roads")?);
        }
        if let Some(v) = get("sorterPlan") {
            ctx.sorter_plan = Some(rd(v, cx, "sorterPlan")?);
        }
        if let Some(v) = get("wantCounts") {
            ctx.want_counts = Some(rd(v, cx, "wantCounts")?);
        }
        ctx.elev_ask = get("elevAsk").is_some();
        if let Some(v) = get("elevRejected") {
            ctx.elev_rejected = Some(rd(v, cx, "elevRejected")?);
        }
        Ok(ctx)
    }
}

/// 快照里 c 的输入那几项（rows、pads、blocks、streets、options、opt、holePlan）：读出来自己存着，RouteCtx 借它们
#[derive(Clone, Debug)]
pub struct CtxInputs {
    pub state: SearchState,
    pub options: RouteOptions,
    pub opt: Opt,
    pub hole_plan: Option<Vec<HolePlan>>,
}

impl CtxInputs {
    pub fn from_v(c: &Value) -> Res<Self> {
        let cx = Cx::default();
        let get = |k: &str| {
            c.get(k)
                .ok_or_else(|| Error::new(format!("快照的 c 缺 {k}")))
        };
        let rd = |k: &str| -> Res<&Value> { get(k) };
        Ok(CtxInputs {
            state: SearchState {
                rows: FromV::from_v(rd("rows")?, &cx).map_err(|e: Error| e.at(".rows"))?,
                pads: FromV::from_v(rd("pads")?, &cx).map_err(|e: Error| e.at(".pads"))?,
                blocks: match rd("blocks")? {
                    Value::Null => None,
                    v => Some(FromV::from_v(v, &cx).map_err(|e: Error| e.at(".blocks"))?),
                },
                streets: Some(
                    FromV::from_v(rd("streets")?, &cx).map_err(|e: Error| e.at(".streets"))?,
                ),
                extra: IndexMap::default(),
            },
            options: FromV::from_v(rd("options")?, &cx).map_err(|e: Error| e.at(".options"))?,
            opt: FromV::from_v(rd("opt")?, &cx).map_err(|e: Error| e.at(".opt"))?,
            hole_plan: match rd("holePlan")? {
                Value::Null => None,
                v => Some(FromV::from_v(v, &cx).map_err(|e: Error| e.at(".holePlan"))?),
            },
        })
    }
}

/// 切片写成数组（ToV 只给 Vec 实现了）
fn arr<T: ToV>(xs: &[T], cx: &Cx) -> Value {
    Value::Arr(xs.iter().map(|x| x.to_v(cx)).collect())
}

/// 读段：R3 之前没有 track、y，先填占位
fn read_seg(v: &Value, cx: &Cx) -> Res<Segment> {
    let Some(m) = v.as_obj() else {
        return Segment::from_v(v, cx);
    };
    if m.contains_key("track") && m.contains_key("y") {
        return Segment::from_v(v, cx);
    }
    let mut m = m.clone();
    m.entry("track".into())
        .or_insert(Value::Num(TRACK_UNSET as f64));
    m.entry("y".into()).or_insert(Value::Num(UNSET));
    Segment::from_v(&Value::Obj(m), cx)
}

/// 读高架段：R4 之前入口、出口没有 py，R5 之前没有 shadow、level（liftLegs 中途有的段有 level、有的没有），先填占位
fn read_leg(v: &Value, cx: &Cx) -> Res<Leg> {
    let Some(m) = v.as_obj() else {
        return Leg::from_v(v, cx);
    };
    let link = m.get("kind").and_then(Value::as_str) == Some("link");
    if (link || m.contains_key("py")) && m.contains_key("shadow") && m.contains_key("level") {
        return Leg::from_v(v, cx);
    }
    let mut m = m.clone();
    if !link {
        m.entry("py".into()).or_insert(Value::Num(UNSET));
    }
    m.entry("shadow".into()).or_insert(Value::Arr(Vec::new()));
    m.entry("level".into()).or_insert(Value::Num(UNSET));
    Leg::from_v(&Value::Obj(m), cx)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 平表和 JS 那张 Map 一样：同一串 set 各做一遍（同一种物品会重复记、改值），块数忽大忽小、缓冲一直接着用
    #[test]
    fn side_lists_same_as_map() {
        let mut l = SideLists::default();
        let mut seed = 1u32;
        let mut rand = |n: usize| {
            seed = seed.wrapping_mul(1_103_515_245).wrapping_add(12345);
            (seed >> 16) as usize % n
        };
        for n in [3, 40, 1, 17, 0, 40, 5] {
            let bids: Vec<String> = (0..n).map(|i| format!("b{i}")).collect();
            let mut map: IndexMap<String, Sides> = IndexMap::default();
            for b in &bids {
                let (bottom, top) = Default::default();
                map.insert(b.clone(), Sides { bottom, top });
            }
            l.reset(n);
            assert_eq!(l.blocks(), n);
            for _ in 0..n * 9 {
                let (i, item) = (rand(n), ItemKey(1000 + rand(6) as u32));
                let side = [Side::Bottom, Side::Top][rand(2)];
                let io = [Io::In, Io::Out][rand(2)];
                l.set(side_no(i, side), item, io);
                let sd = &mut map[i];
                match side {
                    Side::Bottom => sd.bottom.insert(item, io),
                    Side::Top => sd.top.insert(item, io),
                };
            }
            // 先后也要一样：排成一列再比（IndexMap 相等不看先后）
            let flat = |m: &IndexMap<String, Sides>| -> Vec<_> {
                let side = |s: &IndexMap<ItemKey, Io>| s.iter().map(|(&k, &v)| (k, v)).collect();
                m.iter()
                    .map(|(b, s)| -> (_, Vec<_>, Vec<_>) {
                        (b.clone(), side(&s.bottom), side(&s.top))
                    })
                    .collect()
            };
            assert_eq!(flat(&l.to_map(bids.iter())), flat(&map));
            let back = SideLists::from_map(bids.iter(), &map).expect("块对得上");
            assert_eq!(flat(&back.to_map(bids.iter())), flat(&map));
            for (i, sd) in map.values().enumerate() {
                assert_eq!(l.len_of(side_no(i, Side::Bottom)), sd.bottom.len());
                assert_eq!(l.len_of(side_no(i, Side::Top)), sd.top.len());
            }
        }
        let one = [String::from("b0")];
        assert!(SideLists::from_map(one.iter(), &IndexMap::default()).is_none());
    }
}
