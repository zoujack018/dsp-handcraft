//! 分拣器落位（src/plan/sorters.js）：给每台工厂每一侧的每种物品分配一列（分拣器那三列的中间一列 -1/0/+1），
//! 算出长度，检查冲突（game-rules 第 1、62 条）和速度（rules/sorter.js 的 SORTER_SPEED）。和 JS 逐位一样：
//! 浮点运算的先后、遍历顺序、动态规划并列时留谁、回溯、断料迭代都照抄。
//!
//! 和 JS 不一样的地方：
//! - 按通道的缓存（JS 的 SC）在 [`Scratch`] 里（`ChanCache`），只影响速度：调用方留一份 Scratch 反复用，排法相近的布局里
//!   一模一样的通道就不再做动态规划。结构照 JS（arena 环形区、哈希 → 槽号、满 4096 条挤掉最早的、命中前逐项比完整的键），
//!   键只拼结果用得着的那几样，不拼列号和段的范围（见 `chan_key`），整排挪过的通道也认得出来。tools/rust/capture-sorters.mjs 核过 JS 开关缓存一字不差
//!   （calls/sorters/cache-check.json），Rust 的测试核开关缓存、Scratch 新建和一直用、缓存改小了挤掉绕回，结果都一样。
//! - JS 模块级的暂存（DP、UP、COL、FACE、POOL）放进 [`Scratch`]，调用方留一份反复用（结果和它的历史无关，同 JS）。
//! - 工厂中心不是整数、一个通道里的工厂跨了 400 万列以上、轨道号离谱（< -1 或 > 255）、一种物品要上百万根：JS 会读到
//!   类型数组外面或者卡住，这里返回 [`SorterError::Unsupported`]（route() 排出来的布局碰不到）。
//! - 按 cx 排工厂时 JS 偶尔走 Array.prototype.sort（备用那条路，route() 排出来的布局走不到），比较函数在同一侧两台 cx 相同时
//!   不自洽，结果取决于 V8 的排序算法。这里用 Rust 自带的稳定排序、比较函数改成自洽的（先 cx、再下方在前，同侧并列保持原先后），
//!   不照抄 V8（用户 12/10：Rust 自带的排序在这种输入上排出不同的顺序正是他希望的）。真实输入上结果和 JS 一样。
//! - 结果里的字（块号、组号、组的产物名、物品名）不是每项一个 String：都拼在 [`SorterPlan`] 的字里，各项只记位置（[`Span`]），
//!   分拣器另记块的组和行（[`PlanSorter`] 的 g、row，估供电、估站位不用再按块号查 pos）。读写 JS 那份、比相等时按字的内容。
// 照抄 JS 的写法：!(a < b) 遇 NaN 和 a >= b 不一样；整数的 c - 1 >= t 留着和 JS 对得上
#![allow(clippy::neg_cmp_op_on_partial_ord, clippy::int_plus_one)]
use crate::ctx::{side_no, SegTaps, SideLists};
use data::rules::sorter::{SORTER_HEADROOM, SORTER_SPEED};
use data::{face_ew, face_too_close_in, SIDE_SLOT};
use model::conv::{Cx, Dict, FromV, Rd, Res, ToV, Wr};
use model::golden::fast::IndexMap;
use model::golden::Value;
use model::graph::{Graph, Group};
use model::layout::{Channel, Io, Layout, Pos, Segment, Side, Sorter};
use model::{record, GroupIdx, ItemKey};
use std::collections::HashMap;
use std::fmt;
use std::hash::{BuildHasherDefault, Hasher};

// ---------- 接口 ----------

/// 块的位置表（JS 的 pos：Map<块号, Pos>，先后同 Map）的只读视图。分拣器、估站位、估供电、挖配电站空位都收它：
/// 布局里的 IndexMap<块号, Pos>，或者 route() 上下文 c 里的那份（块号 → places 的下标，见 ctx.rs），不用每次复制一份
#[derive(Clone, Copy, Debug)]
pub enum PosView<'a> {
    Map(&'a IndexMap<String, Pos>),
    Ctx {
        pos: &'a IndexMap<String, usize>,
        places: &'a [Pos],
    },
}

impl<'a> From<&'a IndexMap<String, Pos>> for PosView<'a> {
    fn from(m: &'a IndexMap<String, Pos>) -> Self {
        PosView::Map(m)
    }
}

impl<'a> PosView<'a> {
    pub fn len(&self) -> usize {
        match self {
            PosView::Map(m) => m.len(),
            PosView::Ctx { pos, .. } => pos.len(),
        }
    }

    pub fn is_empty(&self) -> bool {
        self.len() == 0
    }

    /// 第 i 块（按 Map 的先后）：块号和位置
    #[inline]
    pub fn get_index(&self, i: usize) -> Option<(&'a str, &'a Pos)> {
        match *self {
            PosView::Map(m) => m.get_index(i).map(|(b, p)| (b.as_str(), p)),
            PosView::Ctx { pos, places } => {
                pos.get_index(i).map(|(b, &k)| (b.as_str(), &places[k]))
            }
        }
    }

    /// 块号在 Map 里第几个
    pub fn get_index_of(&self, bid: &str) -> Option<usize> {
        match self {
            PosView::Map(m) => m.get_index_of(bid),
            PosView::Ctx { pos, .. } => pos.get_index_of(bid),
        }
    }

    /// pos.get(bid)
    pub fn get(&self, bid: &str) -> Option<&'a Pos> {
        match *self {
            PosView::Map(m) => m.get(bid),
            PosView::Ctx { pos, places } => pos.get(bid).map(|&k| &places[k]),
        }
    }

    /// pos.values()（先后同 Map）
    pub fn values(self) -> impl Iterator<Item = &'a Pos> {
        (0..self.len()).map(move |i| self.get_index(i).expect("下标在范围里").1)
    }

    /// pos 的 (块号, 位置)（先后同 Map）
    pub fn iter(self) -> impl Iterator<Item = (&'a str, &'a Pos)> {
        (0..self.len()).map(move |i| self.get_index(i).expect("下标在范围里"))
    }
}

/// assignSorters 读的布局（JS 的第 2 个参数 L = { rows, pos, rowCy, rowBelow, rowAbove, channels, segments }，rowCy 没读）
#[derive(Clone, Copy)]
pub struct SorterInput<'a> {
    pub rows: &'a [Vec<String>],
    pub pos: PosView<'a>,
    pub row_below: &'a [f64],
    pub row_above: &'a [f64],
    pub channels: &'a [Channel],
    pub segments: &'a [Segment],
    /// route() 里各段的取放口另放一张表（段自己的 taps 空着），块是 pos 的 places 的下标；布局里的没有
    pub taps: Option<&'a SegTaps>,
    /// 这份缓冲上一次就是给这一份输入数的（sorter_counts，见 [`Scratch::counted`]）：每侧要几根不用再算
    pub counted: bool,
}

impl<'a> SorterInput<'a> {
    /// 第 si 段的取放口接着这一块
    fn seg_has(&self, si: usize, bid: &str) -> bool {
        match (self.taps, self.pos) {
            (Some(taps), PosView::Ctx { places, .. }) => taps
                .of(si)
                .iter()
                .any(|t| same(&places[t.p as usize].bid, bid)),
            _ => self.segments[si].taps.iter().any(|t| same(&t.bid, bid)),
        }
    }

    /// 从排完的布局取（route() 的结果里这几样就是排分拣器时的输入）
    pub fn from_layout(l: &'a Layout) -> Self {
        SorterInput {
            rows: &l.rows,
            pos: PosView::Map(&l.pos),
            row_below: &l.row_below,
            row_above: &l.row_above,
            channels: &l.channels,
            segments: &l.segments,
            taps: None,
            counted: false,
        }
    }
}

/// 第 4 个参数（默认值同 JS 的解构）。score.js 两种调法：sorterPlanOf 给 sorter、headroom、fourthTrack、wideTracks、cache；
/// preLegWantFloor 给 sorter、headroom、cache: false、countOnly: true
#[derive(Clone, Debug, PartialEq)]
pub struct SorterOpts {
    /// 分拣器 2011~2014
    pub sorter: f64,
    pub headroom: f64,
    pub fourth_track: bool,
    pub wide_tracks: bool,
    /// 按通道缓存的开关（Scratch 里的 `ChanCache`）：只影响速度
    pub cache: bool,
    /// 只数够不着、太慢的条数（不排落位）
    pub count_only: bool,
}

impl Default for SorterOpts {
    fn default() -> Self {
        SorterOpts {
            sorter: 2013.0,
            headroom: SORTER_HEADROOM,
            fourth_track: false,
            wide_tracks: false,
            cache: true,
            count_only: false,
        }
    }
}

impl FromV for SorterOpts {
    fn from_v(v: &Value, cx: &Cx) -> Res<Self> {
        let mut r = Rd::new(v, cx, "SorterOpts")?;
        let d = SorterOpts::default();
        let o = SorterOpts {
            sorter: r.opt("sorter")?.unwrap_or(d.sorter),
            headroom: r.opt("headroom")?.unwrap_or(d.headroom),
            fourth_track: r.opt("fourthTrack")?.unwrap_or(d.fourth_track),
            wide_tracks: r.opt("wideTracks")?.unwrap_or(d.wide_tracks),
            cache: r.opt("cache")?.unwrap_or(d.cache),
            count_only: r.opt("countOnly")?.unwrap_or(d.count_only),
        };
        r.end()?;
        Ok(o)
    }
}

impl ToV for SorterOpts {
    fn to_v(&self, cx: &Cx) -> Value {
        let mut w = Wr::new(cx);
        w.req("sorter", &self.sorter);
        w.req("headroom", &self.headroom);
        w.req("fourthTrack", &self.fourth_track);
        w.req("wideTracks", &self.wide_tracks);
        w.req("cache", &self.cache);
        w.req("countOnly", &self.count_only);
        w.done()
    }
}

/// SorterPlan 的字（text）里的一段：字节下标 [a, b)
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Span {
    a: u32,
    b: u32,
}

/// 字接在 text 后面，返回它的位置
fn push_text(text: &mut String, x: &str) -> Span {
    let a = text.len() as u32;
    text.push_str(x);
    Span {
        a,
        b: text.len() as u32,
    }
}

/// 分拣器所在块的行不知道（从 JS 的数据读进来的、或者块号在 pos 里查不到）：用到块的组、行时按块号查 pos（[`SorterPlan::spot`]）
pub const NO_ROW: u32 = u32::MAX;

/// 一根分拣器（JS 的 sorterList 的一项；拼成 model 的 Sorter 见 [`SorterPlan::sorter_list`]）。
/// bid、gid 是块号、组号在 plan 的字里的位置（[`SorterPlan::str`]）；g、row 是这块的组和行（同 pos.get(bid) 的 g、row），
/// 估供电、估站位、喷涂空当直接用，不再按块号查 pos（row 是 [`NO_ROW`] 时不知道）
#[derive(Clone, Copy, Debug)]
pub struct PlanSorter {
    pub bid: Span,
    pub gid: Span,
    pub g: GroupIdx,
    pub row: u32,
    /// 块里第几台
    pub building: u32,
    pub cx: f64,
    pub side: Side,
    pub io: Io,
    pub item_id: ItemKey,
    pub seg_id: Option<u32>,
    pub col: f64,
    pub length: f64,
}

/// 太慢：每台工厂每种物品一条（k 根 length 格长的也不够每台的 rate）。group 是组的产物名（g.item），item 是物品名，bid 是块号
#[derive(Clone, Copy, Debug)]
pub struct Slow {
    pub group: Span,
    pub item: Span,
    pub item_id: ItemKey,
    pub rate: f64,
    pub length: f64,
    pub k: f64,
    pub bid: Span,
}

/// 断料：这台工厂有 count 根取料在所有出料的上游
#[derive(Clone, Copy, Debug)]
pub struct Starved {
    pub group: Span,
    /// 块里第几台
    pub building: u32,
    pub count: f64,
    pub bid: Span,
}

/// 够不着：每块每种物品一条，要伸 length 格（超过 3）
#[derive(Clone, Copy, Debug)]
pub struct TooLong {
    pub group: Span,
    pub item: Span,
    pub item_id: ItemKey,
    pub length: f64,
    pub bid: Span,
}

/// 排好的落位（JS 的返回值 { sorters, clashes, slow, starved, tooLong }）。
/// 各项里的字（块号、组号、组的产物名、物品名）都拼在 text 里，各项只记位置（[`Span`]，取字用 [`SorterPlan::str`]）：
/// 一次排几百根分拣器、上百条太慢，每项复制几个 String、用完再释放，比排落位本身还费。
/// 读写 JS 那份（FromV、ToV）和相等（==）都按字的内容（g、row 不比），同以前每项存 String 的时候
#[derive(Clone, Debug, Default)]
pub struct SorterPlan {
    pub sorters: Vec<PlanSorter>,
    pub clashes: f64,
    pub slow: Vec<Slow>,
    pub starved: Vec<Starved>,
    pub too_long: Vec<TooLong>,
    text: String,
}

/// JS 那份的样子（读写标准答案、比相等时用）
mod js {
    use model::ids::ItemKey;
    use model::record;

    record! {
        pub struct Slow {
            group: String = req "group",
            item: String = req "item",
            item_id: ItemKey = req "itemId",
            rate: f64 = req "rate",
            length: f64 = req "length",
            k: f64 = req "k",
            bid: String = req "bid",
        }
    }

    record! {
        pub struct Starved {
            group: String = req "group",
            building: u32 = req "building",
            count: f64 = req "count",
            bid: String = req "bid",
        }
    }

    record! {
        pub struct TooLong {
            group: String = req "group",
            item: String = req "item",
            item_id: ItemKey = req "itemId",
            length: f64 = req "length",
            bid: String = req "bid",
        }
    }
}

/// 分拣器所在那一侧的 (行的中心 y, 工厂边线 y)：分拣器按列排，一上一下交替着来，两侧各记住上一次的组和行，一样就不用再取。
/// 一份只给一张布局用
pub struct SideY<'a> {
    graph: &'a Graph,
    row_cy: &'a [f64],
    last: [(GroupIdx, u32, f64, f64); 2],
}

impl<'a> SideY<'a> {
    pub fn new(graph: &'a Graph, row_cy: &'a [f64]) -> Self {
        SideY {
            graph,
            row_cy,
            last: [(GroupIdx(u32::MAX), NO_ROW, f64::NAN, f64::NAN); 2],
        }
    }

    #[inline]
    pub fn get(&mut self, g: GroupIdx, row: u32, side: Side) -> (f64, f64) {
        let last = &mut self.last[(side == Side::Top) as usize];
        if last.0 != g || last.1 != row {
            let x = self.graph.group(g);
            let cy = self.row_cy[row as usize];
            let edge = if side == Side::Bottom {
                cy - x.edge_below
            } else {
                cy + x.edge_above
            };
            *last = (g, row, cy, edge);
        }
        (last.2, last.3)
    }
}

impl SorterPlan {
    /// 一段字
    pub fn str(&self, s: Span) -> &str {
        &self.text[s.a as usize..s.b as usize]
    }

    fn push(&mut self, x: &str) -> Span {
        push_text(&mut self.text, x)
    }

    /// 这根分拣器所在块的组和行（pos.get(bid) 的 g、row）：排的时候记下了就直接用，不然（从 JS 的数据读进来的）按块号查 pos
    pub fn spot(&self, s: &PlanSorter, pos: PosView) -> (GroupIdx, u32) {
        if s.row != NO_ROW {
            return (s.g, s.row);
        }
        let bid = self.str(s.bid);
        let p = pos.get(bid).unwrap_or_else(|| panic!("pos 里没有块 {bid}"));
        (p.g, p.row)
    }

    /// 拼成 JS 那份 sorterList（model 的 Sorter）
    pub fn sorter_list(&self) -> Vec<Sorter> {
        self.sorters
            .iter()
            .map(|s| Sorter {
                gid: self.str(s.gid).to_string(),
                bid: self.str(s.bid).to_string(),
                building: s.building,
                cx: s.cx,
                side: s.side,
                io: s.io,
                item_id: s.item_id,
                seg_id: s.seg_id,
                col: s.col,
                length: s.length,
            })
            .collect()
    }

    /// 从 JS 那份 sorterList（model 的 Sorter，比如 route() 结果里的）拼：只有 sorters，别的空着。块的组、行按块号查 pos（查不到的记 NO_ROW）
    pub fn of_list(list: &[Sorter], pos: PosView) -> SorterPlan {
        let mut plan = SorterPlan::default();
        for s in list {
            let (g, row) = pos
                .get(&s.bid)
                .map_or((GroupIdx(u32::MAX), NO_ROW), |p| (p.g, p.row));
            let bid = plan.push(&s.bid);
            let gid = plan.push(&s.gid);
            plan.sorters.push(PlanSorter {
                bid,
                gid,
                g,
                row,
                building: s.building,
                cx: s.cx,
                side: s.side,
                io: s.io,
                item_id: s.item_id,
                seg_id: s.seg_id,
                col: s.col,
                length: s.length,
            });
        }
        plan
    }

    fn slow_js(&self) -> Vec<js::Slow> {
        self.slow
            .iter()
            .map(|x| js::Slow {
                group: self.str(x.group).to_string(),
                item: self.str(x.item).to_string(),
                item_id: x.item_id,
                rate: x.rate,
                length: x.length,
                k: x.k,
                bid: self.str(x.bid).to_string(),
            })
            .collect()
    }

    fn starved_js(&self) -> Vec<js::Starved> {
        self.starved
            .iter()
            .map(|x| js::Starved {
                group: self.str(x.group).to_string(),
                building: x.building,
                count: x.count,
                bid: self.str(x.bid).to_string(),
            })
            .collect()
    }

    fn too_long_js(&self) -> Vec<js::TooLong> {
        self.too_long
            .iter()
            .map(|x| js::TooLong {
                group: self.str(x.group).to_string(),
                item: self.str(x.item).to_string(),
                item_id: x.item_id,
                length: x.length,
                bid: self.str(x.bid).to_string(),
            })
            .collect()
    }
}

impl PartialEq for SorterPlan {
    fn eq(&self, o: &Self) -> bool {
        self.clashes == o.clashes
            && self.sorter_list() == o.sorter_list()
            && self.slow_js() == o.slow_js()
            && self.starved_js() == o.starved_js()
            && self.too_long_js() == o.too_long_js()
    }
}

impl ToV for SorterPlan {
    fn to_v(&self, cx: &Cx) -> Value {
        let mut w = Wr::new(cx);
        w.req("sorters", &self.sorter_list());
        w.req("clashes", &self.clashes);
        w.req("slow", &self.slow_js());
        w.req("starved", &self.starved_js());
        w.req("tooLong", &self.too_long_js());
        w.done()
    }
}

impl FromV for SorterPlan {
    fn from_v(v: &Value, cx: &Cx) -> Res<Self> {
        let mut r = Rd::new(v, cx, "SorterPlan")?;
        let sorters: Vec<Sorter> = r.req("sorters")?;
        let clashes: f64 = r.req("clashes")?;
        let slow: Vec<js::Slow> = r.req("slow")?;
        let starved: Vec<js::Starved> = r.req("starved")?;
        let too_long: Vec<js::TooLong> = r.req("tooLong")?;
        r.end()?;
        // 块的行不知道（没有 pos）：用到时按块号查（SorterPlan::spot）
        let mut plan = SorterPlan::of_list(&sorters, PosView::Map(&IndexMap::default()));
        plan.clashes = clashes;
        for x in &slow {
            let (group, item, bid) = (plan.push(&x.group), plan.push(&x.item), plan.push(&x.bid));
            plan.slow.push(Slow {
                group,
                item,
                item_id: x.item_id,
                rate: x.rate,
                length: x.length,
                k: x.k,
                bid,
            });
        }
        for x in &starved {
            let (group, bid) = (plan.push(&x.group), plan.push(&x.bid));
            plan.starved.push(Starved {
                group,
                building: x.building,
                count: x.count,
                bid,
            });
        }
        for x in &too_long {
            let (group, item, bid) = (plan.push(&x.group), plan.push(&x.item), plan.push(&x.bid));
            plan.too_long.push(TooLong {
                group,
                item,
                item_id: x.item_id,
                length: x.length,
                bid,
            });
        }
        Ok(plan)
    }
}

record! {
    /// countOnly 的返回值：够不着、太慢的条数（和不带 countOnly 时 tooLong、slow 的长度一样）
    pub struct SorterCounts {
        n_too_long: f64 = req "nTooLong",
        n_slow: f64 = req "nSlow",
    }
}

/// assignSorters 的返回值（看 countOnly）
#[derive(Clone, Debug, PartialEq)]
pub enum Assigned {
    Plan(SorterPlan),
    Counts(SorterCounts),
}

impl ToV for Assigned {
    fn to_v(&self, cx: &Cx) -> Value {
        match self {
            Assigned::Plan(p) => p.to_v(cx),
            Assigned::Counts(c) => c.to_v(cx),
        }
    }
}

/// 出错
#[derive(Clone, Debug, PartialEq)]
pub enum SorterError {
    /// JS 同样抛：未知分拣器 ID …
    UnknownSorter(f64),
    /// 输入超出这份移植管的范围（JS 不抛，但会读到类型数组外面、或者卡住）
    Unsupported(String),
}

impl fmt::Display for SorterError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            SorterError::UnknownSorter(x) => {
                write!(f, "未知分拣器 ID {}", jsmath::number_to_string(*x))
            }
            SorterError::Unsupported(s) => write!(f, "{s}"),
        }
    }
}

impl std::error::Error for SorterError {}

fn unsupported<T>(msg: String) -> Result<T, SorterError> {
    Err(SorterError::Unsupported(msg))
}

/// sideCap：工厂一侧能接几根分拣器 = 有槽位的列数（一般 3，对撞机 2）
pub fn side_cap(g: &Group, side: Side) -> f64 {
    slots_of(g, side).len() as f64
}

/// sorterPlanOf：排落位（countOnly 关着）
pub fn sorter_plan(
    s: &mut Scratch,
    graph: &Graph,
    l: &SorterInput,
    side_io: &SideLists,
    o: &SorterOpts,
) -> Result<SorterPlan, SorterError> {
    match assign_sorters(
        s,
        graph,
        l,
        side_io,
        &SorterOpts {
            count_only: false,
            ..o.clone()
        },
    )? {
        Assigned::Plan(p) => Ok(p),
        Assigned::Counts(_) => unreachable!("countOnly 关着"),
    }
}

/// preLegWantFloor 那一次：只数够不着、太慢
pub fn sorter_counts(
    s: &mut Scratch,
    graph: &Graph,
    l: &SorterInput,
    side_io: &SideLists,
    sorter: f64,
    headroom: f64,
) -> Result<SorterCounts, SorterError> {
    let o = SorterOpts {
        sorter,
        headroom,
        cache: false,
        count_only: true,
        ..SorterOpts::default()
    };
    match assign_sorters(s, graph, l, side_io, &o)? {
        Assigned::Counts(c) => Ok(c),
        Assigned::Plan(_) => unreachable!("countOnly 开着"),
    }
}

// ---------- 常数和小工具 ----------

/// 3 列里挑 k 列的全部排列（偏移 -1/0/+1），先后同 JS 的 PERMS（三层循环 a、b、c 依次 -1、0、1）
const PERMS1: [[i8; 3]; 3] = [[-1, 0, 0], [0, 0, 0], [1, 0, 0]];
const PERMS2: [[i8; 3]; 6] = [
    [-1, 0, 0],
    [-1, 1, 0],
    [0, -1, 0],
    [0, 1, 0],
    [1, -1, 0],
    [1, 0, 0],
];
const PERMS3: [[i8; 3]; 6] = [
    [-1, 0, 1],
    [-1, 1, 0],
    [0, -1, 1],
    [0, 1, -1],
    [1, -1, 0],
    [1, 0, -1],
];

/// 动态规划的代价：碰撞、断料
const WCLASH: f64 = 100.0;
const WSTARVE: f64 = 1000.0;

/// JS 的 `x >> s`（s 取低 5 位）
fn sar(x: i32, s: i32) -> i32 {
    x.wrapping_shr(s as u32)
}
/// JS 的 `x << s`
fn shl(x: i32, s: i32) -> i32 {
    x.wrapping_shl(s as u32)
}

fn slots_of(g: &Group, side: Side) -> &Dict<u32> {
    match side {
        Side::Bottom => &g.slots.bottom,
        Side::Top => &g.slots.top,
    }
}

/// JS 用数当对象的键（o[x]）：ToString(x) 交给 f。整数（|x| < 1e15，-0 写 "0"）写在栈上，不分配
fn with_js_key<R>(x: f64, f: impl FnOnce(&str) -> R) -> R {
    if x.fract() == 0.0 && x.abs() < 1e15 {
        let mut buf = [0u8; 20];
        let i = write_digits(&mut buf, x.abs() as u64, x < 0.0);
        f(std::str::from_utf8(&buf[i..]).expect("十进制数字"))
    } else {
        f(&jsmath::number_to_string(x))
    }
}

/// 两个短字（块号、组号，几个字节）一样不一样：就地逐字节比，比叫 memcmp 省
#[inline]
fn same(a: &str, b: &str) -> bool {
    a.len() == b.len() && a.bytes().zip(b.bytes()).all(|(x, y)| x == y)
}

/// 键是 ToString 写出来的整数（"0"，或者可带 - 的、不以 0 开头的 1~15 位数字；"-0"、"01"、"+1" 都不是）时返回它
fn canon_int(k: &str) -> Option<i64> {
    let (neg, d) = match k.strip_prefix('-') {
        Some(d) => (true, d.as_bytes()),
        None => (false, k.as_bytes()),
    };
    if d.is_empty() || d.len() > 15 || (d[0] == b'0' && (d.len() > 1 || neg)) {
        return None;
    }
    let mut n = 0i64;
    for &c in d {
        if !c.is_ascii_digit() {
            return None;
        }
        n = n * 10 + (c - b'0') as i64;
    }
    Some(if neg { -n } else { n })
}

/// 把 n 的十进制（neg 时前面加 -）写在 buf 的末尾，返回起点
fn write_digits(buf: &mut [u8; 20], mut n: u64, neg: bool) -> usize {
    let mut i = buf.len();
    loop {
        i -= 1;
        buf[i] = b'0' + (n % 10) as u8;
        n /= 10;
        if n == 0 {
            break;
        }
    }
    if neg {
        i -= 1;
        buf[i] = b'-';
    }
    i
}

/// JS 的 SORTER_SPEED[sorter]（rules/sorter.js）：长度 1/2/3 的速度；不认识的 None（JS 的 undefined）。layout/tracks.js 也这样取
pub fn speed_table(sorter: f64) -> Option<[f64; 3]> {
    SORTER_SPEED
        .iter()
        .find(|(id, _)| id.0 as f64 == sorter)
        .map(|(_, t)| [t[0].1, t[1].1, t[2].1])
}

/// JS 的 speed[length]：按 ToString(length) 取键，只有正好 1、2、3 有（1.5、-0、NaN 都是 undefined → None）
pub fn speed_at(sp: &[f64; 3], length: f64) -> Option<f64> {
    if length == 1.0 {
        Some(sp[0])
    } else if length == 2.0 {
        Some(sp[1])
    } else if length == 3.0 {
        Some(sp[2])
    } else {
        None
    }
}

/// JS 的 `cx < seg.split`：split 是 null 时按 0 比
fn lt_split(cx: f64, split: Option<f64>) -> bool {
    cx < split.unwrap_or(0.0)
}

/// flowDir：带在某台工厂处的流向，+1 向右、-1 向左（劈开的带看工厂中心落在哪半边）；没接段 0
fn flow_dir(seg: Option<&Segment>, cx: f64) -> f64 {
    match seg {
        None => 0.0,
        Some(s) if s.dir != 0.0 => s.dir,
        Some(s) => {
            if lt_split(cx, s.split) {
                -1.0
            } else {
                1.0
            }
        }
    }
}

/// halfIdx：同一段带（劈开的按两半分别算）的编号 = 段号 × 3，劈开的左半 +1、右半 +2
fn half_idx(s: &Segment, cx: f64) -> usize {
    s.id as usize * 3
        + if s.dir != 0.0 {
            0
        } else if lt_split(cx, s.split) {
            1
        } else {
            2
        }
}

/// 一台工厂的合法排列（≤ 6 个，每个是各根的偏移）。k ≥ 4 时只有全 0 那一个（JS 的 zeros(k)），第 4 根起偏移按 0 读
#[derive(Clone, Copy, Debug)]
struct Opts {
    list: [[i8; 3]; 6],
    n: u8,
}

impl Opts {
    const fn zeros() -> Opts {
        Opts {
            list: [[0; 3]; 6],
            n: 1,
        }
    }
    fn off(&self, oi: usize, i: usize) -> i8 {
        if i < 3 {
            self.list[oi][i]
        } else {
            0
        }
    }
}

/// permsFor：k 根（1～3）各自能放哪几列（每根 3 位）→ 按 PERMS 顺序、每根都能放的排列；一个也没有时兜底全 0。
/// 只和 k、这 3k 位有关，编译时全算好（同 JS 的 PERMS_BY_MASK）
fn perms_for(k: usize, masks: u32) -> Opts {
    PERMS_BY_MASK[PERMS_AT[k] + masks as usize]
}

/// PERMS_BY_MASK 里 k 根那一段的起点（k = 1、2、3 各有 2^(3k) 项）
const PERMS_AT: [usize; 4] = [0, 0, 8, 8 + 64];

static PERMS_BY_MASK: [Opts; 8 + 64 + 512] = perms_table();

const fn perms_table() -> [Opts; 8 + 64 + 512] {
    let mut t = [Opts::zeros(); 8 + 64 + 512];
    let mut k = 1;
    while k <= 3 {
        let mut masks = 0;
        while masks < 1 << (3 * k) {
            t[PERMS_AT[k] + masks] = perms_build(k, masks as u32);
            masks += 1;
        }
        k += 1;
    }
    t
}

const fn perms_build(k: usize, masks: u32) -> Opts {
    let all: &[[i8; 3]] = match k {
        1 => &PERMS1,
        2 => &PERMS2,
        _ => &PERMS3,
    };
    let mut out = Opts {
        list: [[0; 3]; 6],
        n: 0,
    };
    let mut pi = 0;
    while pi < all.len() {
        let p = all[pi];
        let mut ok = true;
        let mut i = 0;
        while i < k {
            if (masks >> (3 * i as i32 + p[i] as i32 + 1)) & 1 == 0 {
                ok = false;
            }
            i += 1;
        }
        if ok {
            out.list[out.n as usize] = p;
            out.n += 1;
        }
        pi += 1;
    }
    if out.n == 0 {
        Opts::zeros()
    } else {
        out
    }
}

/// faceHit：新放的一根（below、轨道 t）和相邻那列已有的对面那根（列编码 c）：接到同一行或交错过去记 1；那列上下都有了按撞算
fn face_hit(c: i32, below: bool, t: i32, ab: i32, nt: i32, cmask: i32) -> i32 {
    if c == cmask {
        return 1;
    }
    if below {
        (c >= ab && c < ab + nt && t >= c - ab) as i32
    } else {
        (c >= 1 && c < 1 + nt && c - 1 >= t) as i32
    }
}

/// faceFold：把这一根按同侧记进状态 ns 里 sh 那一列：空着就占上，已有同侧的留更挡路的那条轨道（下方留高的、上方留低的）
fn face_fold(ns: i32, sh: i32, below: bool, t: i32, ab: i32, nt: i32, cmask: i32) -> i32 {
    let cur = sar(ns, sh) & cmask;
    let code = if cur == 0 {
        if below {
            1 + t
        } else {
            ab + t
        }
    } else if below && cur >= 1 && cur < 1 + nt {
        1 + t.max(cur - 1)
    } else if !below && cur >= ab && cur < ab + nt {
        ab + t.min(cur - ab)
    } else {
        return ns;
    };
    (ns & !shl(cmask, sh)) | shl(code, sh)
}

/// 每块每侧每种物品要的分拣器（JS 的 want）
#[derive(Clone, Copy, Debug)]
struct Want {
    item: ItemKey,
    /// item 在 graph.items 里第几个（往 slow、tooLong 里填名字时不再按键查）
    item_i: usize,
    dir: Io,
    /// 接的段（segments 的下标）
    seg: Option<usize>,
    track: i32,
    length: f64,
    rate: f64,
    k: f64,
    slow: bool,
}

/// 一台工厂这一侧（JS 的 unit）
#[derive(Clone, Copy, Debug)]
struct Unit {
    /// L.pos 里第几块，和它的组、行
    pos_i: u32,
    g: GroupIdx,
    row: u32,
    bi: u32,
    /// 分拣器那三列的中间一列（= 工厂中心 + tap）；cxi 是同一个数的整数
    cx: f64,
    cxi: i64,
    /// 工厂中心（出蓝图查槽位用）
    fcx: f64,
    side: Side,
    below: bool,
    /// 各根要的东西：need_idx[needs.0 .. needs.1] 是 wants 的下标（同一块的各台共用一段，同 JS 共用一个数组）
    needs: (u32, u32),
    slot_mask: u32,
    /// 槽位不在整格上时那三列的偏移在 Scratch.fracs 里第几项 + 1（0 是都在整格上，同 JS 的 frac 是 null）
    frac: u16,
    face: [u8; 3],
    /// 选中的排列（各根的偏移，第 4 根起按 0 读，见 [`pick_off`]）：solve 回溯写，或者缓存命中时照记下的写
    pick: [i8; 3],
}

impl Unit {
    /// 根数
    fn k(&self) -> usize {
        (self.needs.1 - self.needs.0) as usize
    }
    /// 第 i 根在 need_idx 里的下标
    fn need(&self, i: usize) -> usize {
        self.needs.0 as usize + i
    }
}

/// 第 i 根选中的偏移（同 JS 的 u.pick[i]；k ≥ 4 时只有全 0 那个排列）
fn pick_off(u: &Unit, i: usize) -> i8 {
    if i < 3 {
        u.pick[i]
    } else {
        0
    }
}

/// 一组工厂一侧的槽位信息（按组、按侧一次调用里只算一次）
#[derive(Clone, Copy, Debug)]
struct SideInfo {
    mask: u32,
    /// fracOf 的结果在 Scratch.fracs 里第几项 + 1（0 是 None）
    frac: u16,
}

/// slotMaskOf：这一侧 tap-1、tap、tap+1 三列有没有槽位，按位记。
/// tap 是整数时扫一遍槽位表的键（就几个）：键是规范的整数（ToString 写出来的样子）且等于 tap + off 才算有，和按 ToString 查一样
fn slot_mask_of(g: &Group, side: Side, tap: f64) -> u32 {
    let o = slots_of(g, side);
    let mut m = 0;
    if tap.fract() == 0.0 && tap.abs() < 1e14 {
        let t = tap as i64;
        for k in o.keys() {
            if let Some(n) = canon_int(k) {
                let off = n - t;
                if (-1..=1).contains(&off) {
                    m |= 1 << (off + 1);
                }
            }
        }
        return m;
    }
    for off in -1i32..=1 {
        if with_js_key(tap + off as f64, |k| o.contains_key(k)) {
            m |= 1 << (off + 1);
        }
    }
    m
}

/// fracOf：槽位不在整格上的工厂（研究站、对撞机……）这一侧三列的分拣器往右偏多少格；都在整格上时 None。
/// 偏移 = slotPoint(g, side, 列).dx − 列（gamedata.js 的 slotPoint：有精确位置的用它的 dx，不然就是列本身）
fn frac_of(g: &Group, side: Side) -> Option<[f64; 3]> {
    let sp = g.slot_pos.as_ref()?;
    let o = slots_of(g, side);
    let tap = g.tap;
    let mut fr = [0.0; 3];
    let mut any = false;
    for off in -1i32..=1 {
        let x = tap + off as f64;
        let Some(&slot) = with_js_key(x, |k| o.get(k)) else {
            continue;
        };
        let mut buf = [0u8; 20];
        let i = write_digits(&mut buf, slot as u64, false);
        let dx = match sp.get(std::str::from_utf8(&buf[i..]).expect("十进制数字")) {
            Some(p) => p[0],
            None => x,
        };
        let d = dx - x;
        if d.abs() > 1e-9 {
            fr[(off + 1) as usize] = d;
            any = true;
        }
    }
    if any {
        Some(fr)
    } else {
        None
    }
}

/// 类型数组扩到至少 n（翻倍，同 JS 的 grown）
fn grow<T: Clone + Default>(v: &mut Vec<T>, n: usize) {
    if v.len() >= n {
        return;
    }
    let mut m = v.len().max(1);
    while m < n {
        m *= 2;
    }
    v.resize(m, T::default());
}

/// 轮次号：用满 32 位时把标记清零重来（同 JS 的 nextEpoch）
fn next_epoch(epoch: &mut u32, stamps: &mut [u32]) -> u32 {
    if *epoch >= 0xffff_fffe {
        stamps.fill(0);
        *epoch = 0;
    }
    *epoch += 1;
    *epoch
}

// ---------- 暂存 ----------

/// 反复用的缓冲区（JS 模块级的 DP、UP、COL、FACE、POOL）和按通道的缓存（JS 的 SC，`ChanCache`，最多 4096 条、arena 最多 8 MB）。
/// 结果和它之前装过什么无关；调用方留一份一直用（缓存跨调用才命中）
#[derive(Default)]
pub struct Scratch {
    // 动态规划（JS 的 DP）：按状态值下标的代价（两层轮换）、本层见过没有、在 keys 里的位置、记住的排列组
    size: usize,
    cost: [Vec<f64>; 2],
    seen: Vec<u32>,
    pos: Vec<i32>,
    memo: Vec<u32>,
    slot: Vec<i32>,
    epoch: u32,
    keys: Vec<i32>,
    back: Vec<i32>,
    layer: Vec<i32>,
    tns: Vec<i32>,
    tcl: Vec<i32>,
    refc: Vec<f64>,
    fd: Vec<f64>,
    tr: Vec<i32>,
    dout: Vec<bool>,
    /// solve 一层里每根的轨道和三个编码（见用的地方）
    lanes: Vec<[i32; 4]>,
    /// 上一次 solve 各台的落位
    picked: Vec<[i8; 3]>,
    base: [f64; 8],
    // 每段带最上游的出料列（JS 的 UP）
    up_col: Vec<f64>,
    up_stamp: Vec<u32>,
    up_epoch: u32,
    // 碰撞统计的逐列计数（JS 的 COL）
    col_stamp: Vec<u32>,
    nb: Vec<i32>,
    na: Vec<i32>,
    min_b: Vec<f64>,
    max_b: Vec<f64>,
    min_a: Vec<f64>,
    max_a: Vec<f64>,
    list: Vec<usize>,
    col_epoch: u32,
    // 相邻两列挨得近的（JS 的 FACE）：每列下方行、上方行各记的那台（[`FaceCol`]），会撞的相邻两列
    face_b: Vec<FaceCol>,
    face_a: Vec<FaceCol>,
    ba: Vec<u8>,
    ab: Vec<u8>,
    // 收集工厂（JS 的 POOL）
    units: Vec<Unit>,
    sorted: Vec<Unit>,
    order: Vec<usize>,
    wants: Vec<Want>,
    need_idx: Vec<usize>,
    /// 只数的时候 wants 里各通道的接着放，这是各侧止于第几个；给同一份输入排落位时直接取，不再收集
    want_end: Vec<usize>,
    /// 只数过几次（见 [`Scratch::counted`]）
    count_no: u64,
    seg_start: Vec<usize>,
    seg_at: Vec<SegAt>,
    info: Vec<[Option<SideInfo>; 2]>,
    /// 一个通道里各物品的第一段（见 assign_sorters 的通道循环）
    seg_head: Vec<(u32, u32)>,
    seg_epoch: u32,
    /// 各物品上次在 graph.items 里查到第几个（按物品号的余数记，只拿来先猜）
    item_at: Vec<u32>,
    /// 本次调用里槽位不在整格上的各组各侧的偏移（SideInfo.frac、Unit.frac 指过来）
    fracs: Vec<[f64; 3]>,
    /// 本通道每台的合法排列（validCols 记住的，排好序以后按台的下标）
    opts: Vec<Option<Opts>>,
    // 每行各块在 L.pos、sideIo 里的下标（每次调用开头查一遍，每块只查一次；没有的记 NONE，用到时再报错）：
    // 第 r 行是 row_ent[row_start[r] .. row_start[r + 1])
    row_start: Vec<usize>,
    row_ent: Vec<usize>,
    // 上一次排落位的 sorters、slow、tooLong 有几条、字有多长（这一次先按它留地方）
    out_len: [usize; 4],
    // 安排里的字（SorterPlan 的 text）：这一次调用里各块（L.pos 的下标）、各物品（graph.items 的下标）的字拼过没有（打戳）、在哪
    name_epoch: u32,
    blk_stamp: Vec<u32>,
    blk_names: Vec<BlockNames>,
    item_stamp: Vec<u32>,
    item_names: Vec<Span>,
    // 按通道的缓存（JS 的 SC）
    cache: ChanCache,
}

/// 一块的字在 SorterPlan 的 text 里的位置：块号、组号、组的产物名（g.item）
#[derive(Clone, Copy, Debug, Default)]
struct BlockNames {
    bid: Span,
    gid: Span,
    group: Span,
}

/// 第 pos_i 块的字：这一次调用里第一次要时拼进 text
fn block_names(
    s: &mut Scratch,
    text: &mut String,
    graph: &Graph,
    pos: PosView,
    pos_i: usize,
) -> BlockNames {
    if s.blk_stamp[pos_i] == s.name_epoch {
        return s.blk_names[pos_i];
    }
    let (bid, p) = pos.get_index(pos_i).expect("row_ent 查过");
    let n = BlockNames {
        bid: push_text(text, bid),
        gid: push_text(text, &p.gid),
        group: push_text(text, &graph.group(p.g).item),
    };
    s.blk_stamp[pos_i] = s.name_epoch;
    s.blk_names[pos_i] = n;
    n
}

/// graph.items 第 item_i 个的名字：这一次调用里第一次要时拼进 text
fn item_name(s: &mut Scratch, text: &mut String, graph: &Graph, item_i: usize) -> Span {
    if s.item_stamp[item_i] == s.name_epoch {
        return s.item_names[item_i];
    }
    let n = push_text(text, &graph.items[item_i].name);
    s.item_stamp[item_i] = s.name_epoch;
    s.item_names[item_i] = n;
    n
}

/// Scratch.item_at 记几项
const ITEM_AT: usize = 256;

/// row_ent 里查不到的块
const NONE: usize = usize::MAX;

impl Scratch {
    pub fn new() -> Self {
        Self::default()
    }

    /// wants 里还留着只数那一遍（sorter_counts）的结果时是它的号，不是就是 0。同一份输入接着排落位时靠它认（SorterInput.counted）
    pub fn counted(&self) -> u64 {
        if self.want_end.is_empty() {
            0
        } else {
            self.count_no
        }
    }

    /// 缓存最多 cap 条、arena 最多 arena 项（默认 4096、1 << 20）。只给测试改小了走挤掉、绕回的路（同 JS 的 setSorterCacheLimits）
    pub fn with_cache_limits(cap: usize, arena: usize) -> Self {
        assert!(cap >= 1, "缓存至少 1 条");
        Scratch {
            cache: ChanCache::new(cap, arena),
            ..Self::default()
        }
    }

    /// 缓存的计数（只给测试和工具看）
    pub fn cache_stats(&self) -> CacheStats {
        CacheStats {
            entries: self.cache.count,
            ..self.cache.stats
        }
    }

    /// 清空缓存和计数（只给测试和工具用，同 JS 的 clearSorterCache）
    pub fn clear_cache(&mut self) {
        let c = &mut self.cache;
        c.map.clear();
        c.first = 0;
        c.count = 0;
        c.top = 0;
        c.stats = CacheStats::default();
    }

    /// 查缓存的结构对不对（同 JS 的 sorterCacheCheck）：还在的各条在 arena 里不重叠、按先后排，map 指的都是还在的那条
    pub fn cache_check(&self) -> Result<(), String> {
        self.cache.check()
    }

    /// 动态规划的数组至少 512（同 JS 的初值；大小不影响结果）
    fn dp_ready(&mut self, nu: usize) {
        if self.size == 0 {
            self.dp_grow(0);
        }
        grow(&mut self.keys, 4096);
        grow(&mut self.back, 4096);
        grow(&mut self.layer, nu + 1);
        grow(&mut self.tns, 256);
        grow(&mut self.tcl, 256);
        grow(&mut self.refc, 256);
    }

    /// dpGrow：状态值放得下 ns
    fn dp_grow(&mut self, ns: usize) {
        let mut n = self.size.max(512);
        while n <= ns {
            n *= 2;
        }
        for c in &mut self.cost {
            c.resize(n, 0.0);
        }
        self.seen.resize(n, 0);
        self.pos.resize(n, 0);
        self.memo.resize(n, 0);
        self.slot.resize(n, 0);
        self.size = n;
    }

    /// dpEpoch：每层的轮次号
    fn dp_epoch(&mut self) -> u32 {
        if self.epoch >= 0xffff_fffe {
            self.seen.fill(0);
            self.memo.fill(0);
            self.epoch = 0;
        }
        self.epoch += 1;
        self.epoch
    }

    /// graph.items 里这种物品是第几个（没有是 None）。先猜上次查到的位置：那个位置的键就是它时一定是它（键不重）
    #[inline]
    fn item_index(&mut self, graph: &Graph, item: ItemKey) -> Option<usize> {
        let at = &mut self.item_at[item.0 as usize % ITEM_AT];
        match graph.items.get_index(*at as usize) {
            Some((&k, _)) if k == item => Some(*at as usize),
            _ => {
                let i = graph.items.get_index_of(&item)?;
                *at = i as u32;
                Some(i)
            }
        }
    }

    /// 这一组这一侧的槽位信息
    fn side_info(&mut self, graph: &Graph, gi: GroupIdx, side: Side) -> SideInfo {
        let h = (side == Side::Bottom) as usize;
        if let Some(x) = self.info[gi.0 as usize][h] {
            return x;
        }
        let g = graph.group(gi);
        let frac = match frac_of(g, side) {
            Some(fr) => {
                self.fracs.push(fr);
                self.fracs.len() as u16
            }
            None => 0,
        };
        let x = SideInfo {
            mask: slot_mask_of(g, side, g.tap),
            frac,
        };
        self.info[gi.0 as usize][h] = Some(x);
        x
    }
}

// ---------- 按通道的缓存（JS 的 SC） ----------

/// 缓存的计数：命中、没命中、不缓存（键拼不下）的通道数，命中、没命中的通道里一共几台，挤掉几条、arena 绕回几次；entries 是现有条数
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct CacheStats {
    pub hits: u64,
    pub misses: u64,
    pub skips: u64,
    pub hit_units: u64,
    pub miss_units: u64,
    pub evictions: u64,
    pub wraps: u64,
    pub entries: usize,
}

/// 哈希表的哈希：表的键已经是 `chan_key` 混好的 64 位哈希，原样用
#[derive(Default)]
struct HashIs(u64);

impl Hasher for HashIs {
    fn finish(&self) -> u64 {
        self.0
    }
    fn write(&mut self, b: &[u8]) {
        for &x in b {
            self.0 = (self.0.rotate_left(8) ^ x as u64).wrapping_mul(HK);
        }
    }
    fn write_u64(&mut self, x: u64) {
        self.0 = x;
    }
}

const HK: u64 = 0x9e37_79b9_7f4a_7c15;

/// murmur3 的 fmix64：把各位混匀（哈希表按低位分桶、按高 7 位比）
fn fmix(mut h: u64) -> u64 {
    h ^= h >> 33;
    h = h.wrapping_mul(0xff51_afd7_ed55_8ccd);
    h ^= h >> 33;
    h = h.wrapping_mul(0xc4ce_b9fe_1a85_ec53);
    h ^ (h >> 33)
}

/// 选中的排列编成 6 位：各根偏移 +1 各占 2 位
fn pick_code(p: [i8; 3]) -> u64 {
    ((p[0] + 1) as u64) | ((p[1] + 1) as u64) << 2 | ((p[2] + 1) as u64) << 4
}

fn pick_decode(c: u64) -> [i8; 3] {
    [
        (c & 3) as i8 - 1,
        ((c >> 2) & 3) as i8 - 1,
        ((c >> 4) & 3) as i8 - 1,
    ]
}

/// 按通道记住算过的落位（JS 的 SC）：键（`chan_key`）相同的通道，动态规划、断料、碰撞统计的结果一定相同，命中就照记下的设 pick、
/// 记断料和碰撞数。每条在 arena 里依次放：键、各台的排列（每项 8 台、每台 8 位）、记了断料的再放各台的断料根数（每项 2 台、每台 32 位）。
/// 每条的哈希、位置、长度、台数、记没记断料、碰撞数按槽号放；map 从哈希到槽号，同一个哈希只留最新的一条。
/// 条数到 cap，或者 arena 要写的那截还被占着（写到头了从 0 再来），就挤掉最早的
struct ChanCache {
    cap: usize,
    arena_max: usize,
    arena: Vec<u64>,
    /// arena 里下一条从这里写
    top: usize,
    // 按槽号（0 ~ cap−1，按放进去的先后循环用；第一次放的时候才分配）
    h: Vec<u64>,
    off: Vec<usize>,
    len: Vec<usize>,
    nu: Vec<usize>,
    sv: Vec<bool>,
    clash: Vec<u32>,
    /// 最早那条的槽号、现有条数
    first: usize,
    count: usize,
    map: HashMap<u64, usize, BuildHasherDefault<HashIs>>,
    /// 算键用的缓冲区和算出的哈希
    key: Vec<u64>,
    kh: u64,
    /// 没命中、有断料时：各台的断料根数
    starve: Vec<u32>,
    // 半段带（half_idx）的局部编号：half_stamp 是本轮的才算见过，half_local 是编号
    half_stamp: Vec<u32>,
    half_local: Vec<u32>,
    epoch: u32,
    stats: CacheStats,
}

impl Default for ChanCache {
    fn default() -> Self {
        ChanCache::new(4096, 1 << 20)
    }
}

/// 这根分拣器能落的列（位 0、1、2 是 cx − 1、cx、cx + 1）：有槽位、在所接那段带的范围里（劈开的带还要在所属的半段）
fn want_mask(seg: Option<&Segment>, slot_mask: u32, cx: f64) -> u32 {
    let mut m = slot_mask; // 这一列没有槽位（对撞机只有中心左边两列）
    let Some(sg) = seg else {
        return m;
    };
    for o in -1i32..=1 {
        let col = cx + o as f64;
        if col < sg.a || col > sg.b {
            m &= !(1 << (o + 1));
        } else if let Some(sp) = sg.split {
            // 劈开的带：取料/出料列要和所属半段一致（工厂中心在哪半边就用哪半边）
            if !(if cx < sp { col < sp } else { col >= sp }) {
                m &= !(1 << (o + 1));
            }
        }
    }
    m
}

/// 键里一根分拣器的编码占几位（见 `chan_key`）
const WANT_BITS: u32 = 20;

/// 本通道（units 已排好序）的键写进 c.key、哈希写 c.kh，返回长度；有拼不下的值时 None（不缓存）。
/// 不拼列号和段的范围，只拼动态规划、断料、碰撞统计从它们算出来的那几样（整排左右挪了、带子长了一截但没碍着谁的通道也就认得出来）：
/// - 开头一项是台数、any_frac、wide、bits；
/// - 每台是离前一台几列（满 far 列都记 far：隔这么远的两台落不到同一列、挨不着，只剩谁在左谁在右）、below，和各根的编码；
/// - 每根是流向（flow_dir）、dir、fed、能落的列（[`want_mask`]）、轨道、接的那半段带（half_idx）在本通道里的局部编号
///   （第一次出现时从 1 排，没接段记 0）；
/// - 有槽位不在整格上的工厂时，每台再跟槽位、tap、槽位的偏移（face_setup 按它们比真实距离，两台之间只看中心差几格）。
///
/// 一台一般就一项：不到 4 根、轨道不到 15、局部编号不到 512 的，各根的编码（WANT_BITS 位，流向那两位不是 0，没有的根记 0）拼在一起。
/// 不然先一项记根数（末三位是 7，和前面那种分得开），再每根两项。
/// 别的字段（长度、物品……）只往结果里填，命中时用这一次的 units 现填。段只属于一个通道，UP、COL 每个通道换轮次号，
/// 所以键相同结果就相同
#[allow(clippy::too_many_arguments)]
fn chan_key(
    c: &mut ChanCache,
    units: &[Unit],
    wants: &[Want],
    need_idx: &[usize],
    fracs: &[[f64; 3]],
    segs: &[Segment],
    head: u64,
    any_frac: bool,
) -> Option<usize> {
    let key = &mut c.key;
    key.clear();
    key.push(head);
    let ep = next_epoch(&mut c.epoch, &mut c.half_stamp);
    let mut n_local = 0u32;
    // 一根的编码（轨道、局部编号另给）
    let mut code_of = |u: &Unit, w: &Want| -> Option<(u64, u32)> {
        let seg = w.seg.map(|si| &segs[si]);
        let fd = flow_dir(seg, u.cx);
        let flow = if fd == 0.0 {
            1
        } else if fd == 1.0 {
            2
        } else if fd == -1.0 {
            3
        } else {
            return None;
        };
        let mut code = flow
            | ((w.dir == Io::Out) as u64) << 2
            | (want_mask(seg, u.slot_mask, u.cx) as u64) << 4;
        let mut local = 0;
        if let Some(sg) = seg {
            code |= (sg.fed as u64) << 3;
            let h = half_idx(sg, u.cx);
            if c.half_stamp[h] != ep {
                c.half_stamp[h] = ep;
                n_local += 1;
                c.half_local[h] = n_local;
            }
            local = c.half_local[h];
        }
        Some((code, local))
    };
    // 同一列上才会撞；有槽位不在整格上的，相邻两列也比
    let far = if any_frac { 4 } else { 3 };
    let mut prev = units.first()?.cxi;
    for u in units {
        let d = u.cxi - prev;
        prev = u.cxi;
        if d < 0 || u.slot_mask >= 8 {
            return None;
        }
        let place = d.min(far) as u64 | (u.below as u64) << 3;
        let need = &need_idx[u.needs.0 as usize..u.needs.1 as usize];
        let mut word = place;
        let mut fits = need.len() <= 3;
        // 同一种物品的几根连着，编码一样
        let (mut last, mut code) = (usize::MAX, 0);
        for (i, &j) in need.iter().take(3).enumerate() {
            if j != last {
                last = j;
                let w = &wants[j];
                let (v, local) = code_of(u, w)?;
                fits &= (-1..=14).contains(&w.track) && local < 512;
                code = v | ((w.track + 1) as u64 & 15) << 7 | (local as u64 & 511) << 11;
            }
            word |= code << (4 + WANT_BITS * i as u32);
        }
        if fits {
            key.push(word);
        } else {
            key.push(7 | place << 3 | (need.len() as u64) << 7);
            for &j in need {
                let w = &wants[j];
                let (v, local) = code_of(u, w)?;
                key.push(v);
                key.push(w.track as u32 as u64 | (local as u64) << 32);
            }
        }
        if any_frac {
            // 中心列是 1/8 的整数倍（总是这样），两台中心的差才没有舍入，才能不管整排在哪
            if (u.fcx * 8.0).fract() != 0.0 {
                return None;
            }
            key.push(u.slot_mask as u64 | ((u.frac != 0) as u64) << 3);
            key.push((u.cx - u.fcx).to_bits()); // 同 face_setup 的 tap
            if u.frac != 0 {
                key.extend(fracs[u.frac as usize - 1].map(f64::to_bits));
            }
        }
    }
    // 两路交替着混（两条乘法链互不等，快一倍），最后合起来再混匀
    let (mut h0, mut h1) = (0u64, 0x2545_f491_4f6c_dd1du64);
    let mut it = key.chunks_exact(2);
    for p in &mut it {
        h0 = (h0.rotate_left(5) ^ p[0]).wrapping_mul(HK);
        h1 = (h1.rotate_left(5) ^ p[1]).wrapping_mul(HK);
    }
    if let [v] = it.remainder() {
        h0 = (h0.rotate_left(5) ^ v).wrapping_mul(HK);
    }
    c.kh = fmix(h0 ^ h1.rotate_left(31) ^ key.len() as u64);
    Some(key.len())
}

impl ChanCache {
    fn new(cap: usize, arena_max: usize) -> Self {
        ChanCache {
            cap,
            arena_max,
            arena: Vec::new(),
            top: 0,
            h: Vec::new(),
            off: Vec::new(),
            len: Vec::new(),
            nu: Vec::new(),
            sv: Vec::new(),
            clash: Vec::new(),
            first: 0,
            count: 0,
            map: HashMap::default(),
            key: Vec::new(),
            kh: 0,
            starve: Vec::new(),
            half_stamp: Vec::new(),
            half_local: Vec::new(),
            epoch: 0,
            stats: CacheStats::default(),
        }
    }

    /// 段号放得下 n_seg 个
    fn seg_ready(&mut self, n_seg: usize) {
        if self.half_stamp.len() < 3 * n_seg {
            grow(&mut self.half_stamp, 3 * n_seg);
            grow(&mut self.half_local, 3 * n_seg);
        }
    }

    /// scGet：key 前 n 项的键（哈希 kh）在缓存里有一模一样的就返回它的槽号
    fn get(&self, n: usize) -> Option<usize> {
        let slot = *self.map.get(&self.kh)?;
        if self.len[slot] != n {
            return None;
        }
        let o = self.off[slot];
        // 逐个比：切片的 == 在 wasm 里是一个字节一个字节比
        let mut kv = self.arena[o..o + n].iter().zip(&self.key[..n]);
        kv.all(|(a, b)| a == b).then_some(slot)
    }

    /// 一条在 arena 里占几项
    fn size_of(n: usize, nu: usize, sv: bool) -> usize {
        n + nu.div_ceil(8) + if sv { nu.div_ceil(2) } else { 0 }
    }

    /// scEvict：挤掉最早的一条
    fn evict(&mut self) {
        let s = self.first;
        if self.map.get(&self.h[s]) == Some(&s) {
            self.map.remove(&self.h[s]);
        }
        self.first = if s + 1 == self.cap { 0 } else { s + 1 };
        self.count -= 1;
        self.stats.evictions += 1;
    }

    /// scPut：放进缓存。键是 key 前 n 项，units 已有 pick；sv 时各台的断料根数在 self.starve
    fn put(&mut self, n: usize, units: &[Unit], sv: bool, clash: u32) {
        let nu = units.len();
        let need = Self::size_of(n, nu, sv);
        if need > self.arena_max {
            return;
        }
        if self.h.len() < self.cap {
            let cap = self.cap;
            self.h.resize(cap, 0);
            self.off.resize(cap, 0);
            self.len.resize(cap, 0);
            self.nu.resize(cap, 0);
            self.sv.resize(cap, false);
            self.clash.resize(cap, 0);
        }
        let mut top = self.top;
        if top + need > self.arena.len() && self.arena.len() < self.arena_max {
            // 还没到上限：翻倍（位置不变，只有第一次写到头之前会走到这里）
            let mut m = self.arena.len().max(1 << 12);
            while m < top + need {
                m *= 2;
            }
            self.arena.resize(m.min(self.arena_max), 0);
        }
        if top + need > self.arena.len() {
            // 写到头了从 0 再来：后面那截里还在的都是最早放进去的，先挤掉
            while self.count > 0 && self.off[self.first] >= top {
                self.evict();
            }
            top = 0;
            self.stats.wraps += 1;
        }
        // 要写的那截 [top, top + need) 里还在的（都在上一圈、按位置排就是按先后排）挤掉；条数满了也挤掉最早的
        while self.count > 0
            && (self.count == self.cap
                || (self.off[self.first] >= top && self.off[self.first] < top + need))
        {
            self.evict();
        }
        let slot = (self.first + self.count) % self.cap;
        let arena = &mut self.arena[top..top + need];
        arena[..n].copy_from_slice(&self.key[..n]);
        let mut p = n;
        for ch in units.chunks(8) {
            let mut w = 0u64;
            for (j, u) in ch.iter().enumerate() {
                w |= pick_code(u.pick) << (8 * j);
            }
            arena[p] = w;
            p += 1;
        }
        if sv {
            for ch in self.starve[..nu].chunks(2) {
                arena[p] = ch[0] as u64 | ch.get(1).map_or(0, |&x| (x as u64) << 32);
                p += 1;
            }
        }
        self.h[slot] = self.kh;
        self.off[slot] = top;
        self.len[slot] = n;
        self.nu[slot] = nu;
        self.sv[slot] = sv;
        self.clash[slot] = clash;
        self.top = top + need;
        self.count += 1;
        self.map.insert(self.kh, slot);
    }

    /// 第 slot 条（键长 n）第 ui 台的排列
    fn pick_at(&self, slot: usize, n: usize, ui: usize) -> [i8; 3] {
        pick_decode((self.arena[self.off[slot] + n + ui / 8] >> (8 * (ui % 8))) & 0xff)
    }

    /// 第 slot 条（键长 n）第 ui 台的断料根数（记了断料的才有）
    fn starve_at(&self, slot: usize, n: usize, ui: usize) -> u32 {
        let p = self.off[slot] + n + self.nu[slot].div_ceil(8) + ui / 2;
        (self.arena[p] >> (32 * (ui % 2))) as u32
    }

    /// sorterCacheCheck
    fn check(&self) -> Result<(), String> {
        let mut live = vec![false; self.h.len()];
        let mut prev_end = 0;
        let mut wrapped = false;
        for i in 0..self.count {
            let s = (self.first + i) % self.cap;
            live[s] = true;
            let o = self.off[s];
            let e = o + Self::size_of(self.len[s], self.nu[s], self.sv[s]);
            if e > self.arena.len() {
                return Err(format!("槽 {s} 超出 arena"));
            }
            if i > 0 && o < prev_end {
                // 按先后排位置只能往后走，最多绕回一次，绕回之后的都在最早那条之前
                if wrapped {
                    return Err(format!("槽 {s} 和前一条重叠"));
                }
                wrapped = true;
            }
            if wrapped && e > self.off[self.first] {
                return Err(format!("槽 {s} 和最早那条重叠"));
            }
            prev_end = e;
        }
        if self.count > 0 && prev_end != self.top {
            return Err(format!("top {} 不在最新那条的末尾 {prev_end}", self.top));
        }
        for (&h, &s) in &self.map {
            if !live.get(s).copied().unwrap_or(false) {
                return Err(format!("map 指向不在的槽 {s}"));
            }
            if self.h[s] != h {
                return Err(format!("map 的哈希 {h} 和槽 {s} 的 {} 不一样", self.h[s]));
            }
        }
        Ok(())
    }
}

// ---------- 主体 ----------

/// 一个通道的碰撞规则编码（见 solve）
#[derive(Clone, Copy)]
struct Enc {
    bits: i32,
    cmask: i32,
    /// 上方来的分拣器接第 t 条：编码 ab + t
    ab: i32,
    /// 编码里分得清几条轨道
    nt: i32,
}

/// assignSorters(graph, L, sideIo, opts)。countOnly 时只走收集工厂那一段，返回 Counts
pub fn assign_sorters(
    s: &mut Scratch,
    graph: &Graph,
    l: &SorterInput,
    side_io: &SideLists,
    o: &SorterOpts,
) -> Result<Assigned, SorterError> {
    let speed = speed_table(o.sorter).ok_or(SorterError::UnknownSorter(o.sorter))?;
    let headroom = o.headroom;
    let count_only = o.count_only;
    // 结果的几个数组按上一次排落位的长度先留好地方（多留一点），免得一路翻倍搬家；只影响速度
    let room = |n: usize| if count_only { 0 } else { n + n / 8 };
    let mut sorters: Vec<PlanSorter> = Vec::with_capacity(room(s.out_len[0]));
    let mut clashes = 0.0;
    let mut slow: Vec<Slow> = Vec::with_capacity(room(s.out_len[1]));
    let mut starved: Vec<Starved> = Vec::new();
    let mut too_long: Vec<TooLong> = Vec::with_capacity(room(s.out_len[2]));
    let mut text = String::with_capacity(room(s.out_len[3]));
    let mut n_too_long = 0.0;
    let mut n_slow = 0.0;
    if !count_only {
        grow(&mut s.blk_stamp, l.pos.len());
        grow(&mut s.blk_names, l.pos.len());
        grow(&mut s.item_stamp, graph.items.len());
        grow(&mut s.item_names, graph.items.len());
        if s.name_epoch >= 0xffff_fffe {
            s.blk_stamp.fill(0);
            s.item_stamp.fill(0);
            s.name_epoch = 0;
        }
        s.name_epoch += 1;
    }
    s.info.clear();
    s.info.resize(graph.n_geos(), [None, None]);
    s.fracs.clear();
    s.item_at.resize(ITEM_AT, 0);
    if s.seg_head.len() < graph.items.len() {
        s.seg_head.resize(graph.items.len(), (0, 0));
    }

    if !l.counted {
        s.wants.clear();
        s.want_end.clear();
        s.count_no += u64::from(count_only);
    }
    let (mut w_from, mut n_side) = (0, 0);
    // 段按通道分桶：通道 ch 的段是 seg_at[seg_start[ch] .. seg_start[ch + 1])，按 segments 的先后
    let segs = l.segments;
    let mut n_seg = 0usize;
    let mut max_ch: i64 = -1;
    for sg in segs {
        max_ch = max_ch.max(sg.ch as i64);
        n_seg = n_seg.max(sg.id as usize + 1);
    }
    if !l.counted {
        let nch = (max_ch + 3) as usize;
        s.seg_start.clear();
        s.seg_start.resize(nch, 0);
        s.seg_at.clear();
        s.seg_at.resize(segs.len(), SegAt::default());
        for sg in segs {
            s.seg_start[sg.ch as usize + 2] += 1;
        }
        for ch in 2..nch {
            s.seg_start[ch] += s.seg_start[ch - 1];
        }
        for (i, sg) in segs.iter().enumerate() {
            let at = &mut s.seg_start[sg.ch as usize + 1];
            s.seg_at[*at] = SegAt {
                si: i,
                item: sg.item_id.0,
                a: sg.a,
                b: sg.b,
                next: 0,
            };
            *at += 1;
        }
    }
    if s.up_col.len() < 3 * n_seg {
        grow(&mut s.up_col, 3 * n_seg);
        grow(&mut s.up_stamp, 3 * n_seg);
    }
    let cache = o.cache && !count_only;
    if cache {
        s.cache.seg_ready(n_seg);
    }
    if side_io.blocks() != l.pos.len() {
        return unsupported("两侧表和 pos 的块对不上".to_string());
    }
    // L.pos 的先后一般和 rows 摊平以后一样（route() 排出来的都是这样）：先猜上一块的下一个，键对得上就是它，对不上再按键查
    if !l.counted {
        s.row_start.clear();
        s.row_ent.clear();
        let mut gp = 0usize;
        for row in l.rows {
            s.row_start.push(s.row_ent.len());
            for bid in row {
                let pi = match l.pos.get_index(gp) {
                    Some((k, _)) if same(k, bid) => gp,
                    _ => l.pos.get_index_of(bid).unwrap_or(NONE),
                };
                gp = pi.wrapping_add(1);
                s.row_ent.push(pi);
            }
        }
        s.row_start.push(s.row_ent.len());
    }

    for chan in l.channels {
        let c = chan.c as i64;
        // 碰撞规则的编码宽度：4 条轨道（fourthTrack）、宽通道（wideTracks，5~6 条）每列 4 位，3 条以内 3 位
        let wide = o.wide_tracks && chan.n > 4.0;
        let bits = if (o.fourth_track || o.wide_tracks) && chan.n > 3.0 {
            4
        } else {
            3
        };
        let enc = Enc {
            bits,
            cmask: (1 << bits) - 1,
            ab: if wide {
                7
            } else if bits == 4 {
                6
            } else {
                4
            },
            nt: if wide {
                6
            } else if bits == 4 {
                4
            } else {
                3
            },
        };
        // 收集与该通道相邻的工厂侧：下方行 c-1 的上侧，上方行 c 的下侧；前 n_below 台来自下方行
        s.units.clear();
        if !(count_only || l.counted) {
            s.wants.clear();
        }
        s.need_idx.clear();
        let mut n_below = 0;
        let mut any_frac = false;
        // 这个通道里同一种物品的段串起来：seg_head[物品在 graph.items 里第几个] 是 (轮次号, 第一段在 seg_at 里第几项 + 1)，
        // 后面的在 next（0 是没有了）。graph.items 里没有的物品没有工厂要接，不串
        if s.seg_epoch == u32::MAX {
            s.seg_head.fill((0, 0));
            s.seg_epoch = 0;
        }
        s.seg_epoch += 1;
        let ep = s.seg_epoch;
        if !l.counted && (0..=max_ch).contains(&c) {
            for j in (s.seg_start[c as usize]..s.seg_start[c as usize + 1]).rev() {
                if let Some(i) = s.item_index(graph, ItemKey(s.seg_at[j].item)) {
                    let head = &mut s.seg_head[i];
                    s.seg_at[j].next = if head.0 == ep { head.1 } else { 0 };
                    *head = (ep, j as u32 + 1);
                }
            }
        }
        for h in 0..2 {
            let row_idx = if h == 0 { c - 1 } else { c };
            let (side, below) = if h == 0 {
                (Side::Top, true)
            } else {
                (Side::Bottom, false)
            };
            if !below {
                n_below = s.units.len();
            }
            if row_idx < 0 || row_idx >= l.rows.len() as i64 {
                continue;
            }
            let r0 = s.row_start[row_idx as usize];
            for (ri, bid) in l.rows[row_idx as usize].iter().enumerate() {
                let pos_i = s.row_ent[r0 + ri];
                if pos_i == NONE {
                    return unsupported(format!("pos 里没有块 {bid}"));
                }
                let p = l.pos.get_index(pos_i).expect("row_ent 查过").1;
                let g = graph.group(p.g);
                let io = side_no(pos_i, side);
                if side_io.len_of(io) == 0 {
                    continue;
                }
                let tap = g.tap;
                // 这一侧的 wants 是 [w0, w1)。刚数过（sorter_counts）的都还在，按同样的先后取
                let w0 = if l.counted { w_from } else { s.wants.len() };
                if !l.counted {
                    let cx0 = p.centers.first().copied().unwrap_or(f64::NAN) + tap;
                    // 工厂落点到所接轨道的格数：同一行里化工厂比制造台高一行时，制造台上侧要多伸 1 格
                    let fextra = if below {
                        l.row_above
                            .get((c - 1) as usize)
                            .copied()
                            .unwrap_or(f64::NAN)
                            - g.edge_above
                    } else {
                        l.row_below.get(c as usize).copied().unwrap_or(f64::NAN) - g.edge_below
                    };
                    for (item, dir) in side_io.items_of(io) {
                        // wantOf
                        let Some(item_i) = s.item_index(graph, item) else {
                            return unsupported(format!("graph.items 里没有 {}", item.0));
                        };
                        let seg = seg_for(s, l, ep, item_i, cx0, bid);
                        let track = seg.map_or(0, |i| segs[i].track);
                        let length = (if below {
                            track as f64 + 1.0
                        } else {
                            chan.n - track as f64
                        }) + fextra;
                        let it = &graph.items[item_i];
                        // 取料按这一组的消费量（consumers 里第一个是这一组的，没有记 0）
                        let mut total = 0.0;
                        if dir == Io::Out {
                            total = it.rate;
                        } else {
                            for cons in &it.consumers {
                                if same(&cons.to, &p.gid) {
                                    total = cons.rate;
                                    break;
                                }
                            }
                        }
                        let rate = total / g.count;
                        let k = jsmath::max(
                            1.0,
                            ((rate * headroom) / speed_at(&speed, length).unwrap_or(f64::INFINITY)
                                - 1e-9)
                                .ceil(),
                        );
                        if k > 1e6 {
                            return unsupported(format!(
                                "{} 的物品 {} 要 {} 根分拣器",
                                g.item, item.0, k
                            ));
                        }
                        s.wants.push(Want {
                            item,
                            item_i,
                            dir,
                            seg,
                            track,
                            length,
                            rate,
                            k,
                            slow: false,
                        });
                    }
                    let w1 = s.wants.len();
                    let mut total = 0.0;
                    for w in &s.wants[w0..w1] {
                        total += w.k;
                    }
                    let cap = side_cap(g, side);
                    while total > cap {
                        // k 最大（> 1）的里面排在最前的那个减一根
                        let mut best: Option<usize> = None;
                        for j in w0..w1 {
                            if s.wants[j].k > 1.0
                                && best.is_none_or(|b| s.wants[j].k > s.wants[b].k)
                            {
                                best = Some(j);
                            }
                        }
                        let Some(b) = best else { break };
                        s.wants[b].k -= 1.0;
                        total -= 1.0;
                    }
                    for w in &mut s.wants[w0..w1] {
                        w.slow = w.rate * headroom
                            > w.k * speed_at(&speed, w.length).unwrap_or(0.0) + 1e-9;
                    }
                    if count_only {
                        s.want_end.push(w1);
                    }
                }
                let w1 = if l.counted {
                    s.want_end[n_side]
                } else {
                    s.wants.len()
                };
                (w_from, n_side) = (w1, n_side + 1);
                if count_only {
                    for w in &s.wants[w0..w1] {
                        if w.length > 3.0 {
                            n_too_long += 1.0;
                        }
                        if w.slow {
                            n_slow += p.centers.len() as f64;
                        }
                    }
                    continue;
                }
                let info = s.side_info(graph, p.g, side);
                let n0 = s.need_idx.len();
                for j in w0..w1 {
                    let mut t = 0.0;
                    while t < s.wants[j].k {
                        s.need_idx.push(j);
                        t += 1.0;
                    }
                    // 动态规划按 32 位整数拼轨道号：离谱的号 JS 会拼出负的状态、读到类型数组外面
                    let tr = s.wants[j].track;
                    if t > 0.0 && !(-1..=255).contains(&tr) {
                        return unsupported(format!("轨道号 {tr} 不在 -1~255"));
                    }
                }
                let n1 = s.need_idx.len();
                if n1 > u32::MAX as usize {
                    return unsupported(format!("通道 {c} 要排的分拣器超过 2^32 根"));
                }
                // 块号、组号、产物名、够不着和太慢的物品名拼进安排的字里（各项只记位置）
                let nm = block_names(s, &mut text, graph, l.pos, pos_i);
                for j in w0..w1 {
                    let w = s.wants[j];
                    if w.length > 3.0 {
                        too_long.push(TooLong {
                            group: nm.group,
                            item: item_name(s, &mut text, graph, w.item_i),
                            item_id: w.item,
                            length: w.length,
                            bid: nm.bid,
                        });
                    }
                    if w.slow {
                        item_name(s, &mut text, graph, w.item_i);
                    }
                }
                if info.frac != 0 {
                    any_frac = true;
                }
                for (bi, &cx) in p.centers.iter().enumerate() {
                    for w in &s.wants[w0..w1] {
                        if w.slow {
                            slow.push(Slow {
                                group: nm.group,
                                item: s.item_names[w.item_i],
                                item_id: w.item,
                                rate: w.rate,
                                length: w.length,
                                k: w.k,
                                bid: nm.bid,
                            });
                        }
                    }
                    let ucx = cx + tap;
                    if !(ucx.fract() == 0.0 && ucx.abs() <= (1u64 << 30) as f64) {
                        return unsupported(format!("块 {bid} 的分拣器列 {ucx} 不是整数"));
                    }
                    s.units.push(Unit {
                        pos_i: pos_i as u32,
                        g: p.g,
                        row: p.row,
                        bi: bi as u32,
                        cx: ucx,
                        cxi: ucx as i64,
                        fcx: cx,
                        side,
                        below,
                        needs: (n0 as u32, n1 as u32),
                        slot_mask: info.mask,
                        frac: info.frac,
                        face: [0; 3],
                        pick: [0; 3],
                    });
                }
            }
        }
        if count_only {
            continue;
        }
        order_units(s, n_below);
        let nu = s.units.len();
        s.opts.clear();
        s.opts.resize(nu, None);
        if nu > 0 {
            let lo = s.units.iter().map(|u| u.cxi - 1).min().unwrap();
            let hi = s.units.iter().map(|u| u.cxi + 1).max().unwrap();
            if hi - lo + 1 > 1 << 22 {
                return unsupported(format!("通道 {c} 的工厂从第 {lo} 列排到第 {hi} 列，太宽"));
            }
        }
        // 按通道的缓存（ChanCache）：排好序之后算键，命中就照记下的设 pick、记断料和碰撞数，跳过下面的动态规划、断料和碰撞统计
        let mut kn = None; // 键的长度；None 不缓存（关着、通道里没有工厂、或者输入里有拼不下的值）
        let mut hit = None; // 命中的槽号
        if cache && nu > 0 {
            let head =
                (nu as u64) << 16 | (any_frac as u64) << 9 | (wide as u64) << 8 | bits as u64;
            kn = chan_key(
                &mut s.cache,
                &s.units,
                &s.wants,
                &s.need_idx,
                &s.fracs,
                segs,
                head,
                any_frac,
            );
            match kn {
                Some(n) => {
                    hit = s.cache.get(n);
                    let st = &mut s.cache.stats;
                    if hit.is_some() {
                        st.hits += 1;
                        st.hit_units += nu as u64;
                    } else {
                        st.misses += 1;
                        st.miss_units += nu as u64;
                    }
                }
                None => s.cache.stats.skips += 1,
            }
        }
        if let (Some(slot), Some(n)) = (hit, kn) {
            for ui in 0..nu {
                s.units[ui].pick = s.cache.pick_at(slot, n, ui);
            }
            if s.cache.sv[slot] {
                for ui in 0..nu {
                    let c = s.cache.starve_at(slot, n, ui);
                    if c > 0 {
                        let u = &s.units[ui];
                        let nm = s.blk_names[u.pos_i as usize];
                        starved.push(Starved {
                            group: nm.group,
                            building: u.bi,
                            count: c as f64,
                            bid: nm.bid,
                        });
                    }
                }
            }
            // 碰撞数都是整数，逐个加和一次加上一样
            clashes += s.cache.clash[slot] as f64;
        } else {
            // 一上一下落在相邻两列、挨得近的（槽位不在整格上的工厂才有）
            let hz = any_frac && face_setup(s);
            solve(s, segs, enc, hz, false);
            upstream_out(s, segs);
            let mut clean = false; // 没有断料的就不用再逐台数一遍
            for _ in 0..3 {
                let any = (0..nu).any(|ui| {
                    let u = s.units[ui];
                    starved_in(s, segs, &u, |i| pick_off(&u, i)) > 0
                });
                if !any {
                    clean = true;
                    break;
                }
                s.picked.clear();
                s.picked.extend(s.units.iter().map(|u| u.pick));
                solve(s, segs, enc, hz, true);
                // 落位没变：最上游的出料列、断料也都没变，再排几遍还是这样
                if s.units.iter().map(|u| u.pick).eq(s.picked.iter().copied()) {
                    break;
                }
                upstream_out(s, segs);
            }
            // 要放进缓存时记各台的断料根数（全通了不记）
            let sv = !clean && kn.is_some();
            if !clean {
                s.cache.starve.clear();
                for ui in 0..nu {
                    let u = s.units[ui];
                    let n = starved_in(s, segs, &u, |i| pick_off(&u, i));
                    if sv {
                        s.cache.starve.push(n);
                    }
                    if n > 0 {
                        let nm = s.blk_names[u.pos_i as usize];
                        starved.push(Starved {
                            group: nm.group,
                            building: u.bi,
                            count: n as f64,
                            bid: nm.bid,
                        });
                    }
                }
            }
            let clashes0 = clashes;
            clashes = count_clashes(s, hz, clashes);
            if let Some(n) = kn {
                // 本通道的碰撞数（整数，2^31 以内才记）
                let d = clashes - clashes0;
                if (0.0..2147483648.0).contains(&d) && d.fract() == 0.0 && clashes0 + d == clashes {
                    s.cache.put(n, &s.units, sv, d as u32);
                }
            }
        }
        for u in &s.units {
            let nm = s.blk_names[u.pos_i as usize];
            for i in 0..u.k() {
                let w = &s.wants[s.need_idx[u.need(i)]];
                sorters.push(PlanSorter {
                    bid: nm.bid,
                    gid: nm.gid,
                    g: u.g,
                    row: u.row,
                    building: u.bi,
                    cx: u.fcx,
                    side: u.side,
                    io: w.dir,
                    item_id: w.item,
                    seg_id: w.seg.map(|si| segs[si].id),
                    col: u.cx + pick_off(u, i) as f64,
                    length: w.length,
                });
            }
        }
    }
    if count_only {
        return Ok(Assigned::Counts(SorterCounts { n_too_long, n_slow }));
    }
    s.out_len = [sorters.len(), slow.len(), too_long.len(), text.len()];
    Ok(Assigned::Plan(SorterPlan {
        sorters,
        clashes,
        slow,
        starved,
        too_long,
        text,
    }))
}

/// segFor：同一通道里同一物品可能有几段，优先用把这个块列为接口的那一段；范围按块的第一台工厂 ±1 列
fn seg_for(
    s: &Scratch,
    l: &SorterInput,
    ep: u32,
    item_i: usize,
    cx: f64,
    bid: &str,
) -> Option<usize> {
    let (e, head) = s.seg_head[item_i];
    let mut at = if e == ep { head } else { 0 };
    // 这种物品在这个通道里的段依次看，范围对得上的才算。JS 还看 !s.taps：taps 总是数组（空的也算有）
    let mut hits = std::iter::from_fn(|| {
        while at != 0 {
            let x = &s.seg_at[at as usize - 1];
            at = x.next;
            if x.a <= cx + 1.0 && x.b >= cx - 1.0 {
                return Some(x.si);
            }
        }
        None
    });
    let first = hits.next()?;
    // 只有一段（多半是这样）：列没列这个块都是它
    let Some(second) = hits.next() else {
        return Some(first);
    };
    // 不止一段时取把这个块列为接口的第一段，都没有就取第一段
    [first, second]
        .into_iter()
        .chain(hits)
        .find(|&si| l.seg_has(si, bid))
        .or(Some(first))
}

/// 段按通道分桶后的一项：segments 里第几项，和 segFor 先比的物品、范围（不用每次去翻整个 Segment）
#[derive(Clone, Copy, Default)]
struct SegAt {
    si: usize,
    item: u32,
    /// 同一通道同一物品的下一段（在 seg_at 里第几项 + 1，0 是没有了）
    next: u32,
    a: f64,
    b: f64,
}

/// 按 cx 排序，同一列下方行的在前。两行各自的 cx 都严格递增时直接归并（实际总是这样，和稳定排序的结果一样）；
/// 不然照 JS 用 Array.prototype.sort 和它那个比较函数（同一行 cx 相同时不自洽，结果看 V8 的算法）
fn order_units(s: &mut Scratch, n_below: usize) {
    let nu = s.units.len();
    let u = &s.units;
    let ascending = (1..nu).all(|i| i == n_below || u[i - 1].cx < u[i].cx);
    s.order.clear();
    if ascending {
        if !(n_below > 0 && n_below < nu && !(u[n_below - 1].cx < u[n_below].cx)) {
            return;
        }
        let (mut i, mut j) = (0, n_below);
        for _ in 0..nu {
            if j >= nu || (i < n_below && u[i].cx <= u[j].cx) {
                s.order.push(i);
                i += 1;
            } else {
                s.order.push(j);
                j += 1;
            }
        }
    } else {
        s.order.extend(0..nu);
        // JS：(p, q) => p.cx - q.cx || (p.below ? -1 : 1)，同侧并列时不自洽；这里是它的自洽版本
        s.order.sort_by(|&p, &q| {
            u[p].cx
                .partial_cmp(&u[q].cx)
                .unwrap_or(std::cmp::Ordering::Equal)
                .then_with(|| u[q].below.cmp(&u[p].below))
        });
    }
    s.sorted.clear();
    s.sorted.extend(s.order.iter().map(|&i| s.units[i]));
    std::mem::swap(&mut s.units, &mut s.sorted);
}

/// faceSetup 里一列一侧记的那台（JS 的 FACE 的 cB1/sB1、cB2/sB2、oB，上方那侧是 …A…）：每列每侧最多归一台工厂，
/// 抢一列的最多记两台——第一台，和工厂中心或槽位跟第一台不一样的最后一台。没有记 NaN
#[derive(Clone, Copy, Debug)]
struct FaceCol {
    /// 工厂中心的列
    c: [f64; 2],
    /// 槽位离工厂中心的真实偏移（赤道格）
    s: [f64; 2],
    /// 哪台（记 cx；两台抢的记 NaN）
    o: f64,
}

impl FaceCol {
    const EMPTY: FaceCol = FaceCol {
        c: [f64::NAN; 2],
        s: [f64::NAN; 2],
        o: f64::NAN,
    };
}

impl Default for FaceCol {
    fn default() -> Self {
        FaceCol::EMPTY
    }
}

/// faceAny：左边那列（这一侧记的两份）和右边那列（那一侧的两份）有没有一对挨得近的（NaN 的那份不比）：
/// 贴到游戏里两根中线的真实距离太近（faceTooClose）
fn face_any(ew: [f64; 2], l: &FaceCol, r: &FaceCol) -> bool {
    for i in 0..2 {
        let cl = l.c[i];
        if cl.is_nan() {
            continue;
        }
        for k in 0..2 {
            let cr = r.c[k];
            if cr.is_nan() {
                continue;
            }
            if face_too_close_in(ew, cl, l.s[i], cr, r.s[k]) {
                return true;
            }
        }
    }
    false
}

/// faceSetup：一上一下落在相邻两列、挨得近的（game-rules 第 62 条）：下方行的一根和上方行的一根在相邻两列、贴到游戏里两根中线的真实距离
/// 不到 SORTER_FACE_GAP（data::face_too_close：工厂中心 × 格宽 + 槽位真实偏移，格宽在 FACE_EW 里任取），下方那根的轨道又不比上方那根低
/// 就撞，和同一列一上一下一样（以前还并上「蓝图里写的错开不到 0.75 格」，用户 12/11 实测写的错开 0.6 能贴，去掉了）。
/// 先按列记下两侧那台的工厂中心、槽位真实偏移（[`FaceCol`]），标出会撞的相邻两列：ba[j] 下方在 j 列、上方在 j+1 列；
/// ab[j] 上方在 j 列、下方在 j+1 列（j 是列号减 lo）。一处都没有返回 false。有的话给每台每列记动态规划要做的（unit.face）：
/// 1 左邻那列已有对面的就比；2 右邻那列已有对面的就比；4 右邻那列是对面那台的 −1 列：把这一根按同侧记进右邻那列
fn face_setup(s: &mut Scratch) -> bool {
    let lo = s.units.iter().map(|u| u.cxi - 1).min().unwrap_or(0);
    let hi = s.units.iter().map(|u| u.cxi + 1).max().unwrap_or(0);
    let n = (hi - lo + 1) as usize;
    grow(&mut s.face_b, n + 1);
    grow(&mut s.face_a, n + 1);
    s.face_b[..n + 1].fill(FaceCol::EMPTY);
    s.face_a[..n + 1].fill(FaceCol::EMPTY);
    grow(&mut s.ba, n + 1);
    grow(&mut s.ab, n + 1);
    for u in &s.units {
        // 工厂中心的列（JS 的 u.cx − tap）：cx 是 fcx + tap，都是整数，减回来正好是 fcx；tap 同理（JS 的 g.tap ?? 0）
        let c = u.fcx;
        let tap = u.cx - u.fcx;
        for o in -1i64..=1 {
            if (u.slot_mask >> (o + 1)) & 1 == 0 {
                continue;
            }
            let j = (u.cxi + o - lo) as usize;
            // 槽位离工厂中心的真实偏移（赤道格）：有 slotPos 的照它（tap + o + 写的位置相对这一列往右偏多少），三列工厂的侧面槽在 ±SIDE_SLOT
            let sv = if u.frac != 0 {
                tap + o as f64 + s.fracs[u.frac as usize - 1][(o + 1) as usize]
            } else {
                (tap + o as f64) * SIDE_SLOT
            };
            let col = if u.below {
                &mut s.face_b[j]
            } else {
                &mut s.face_a[j]
            };
            if col.c[0].is_nan() {
                col.c[0] = c;
                col.s[0] = sv;
                col.o = u.cx;
            } else if col.c[0] != c || col.s[0] != sv {
                col.c[1] = c;
                col.s[1] = sv;
                if col.o != u.cx {
                    col.o = f64::NAN;
                }
            }
        }
    }
    let ew = face_ew();
    let mut any = false;
    for j in 0..n {
        s.ba[j] = (j + 1 < n && face_any(ew, &s.face_b[j], &s.face_a[j + 1])) as u8;
        s.ab[j] = (j + 1 < n && face_any(ew, &s.face_a[j], &s.face_b[j + 1])) as u8;
        if s.ba[j] != 0 || s.ab[j] != 0 {
            any = true;
        }
    }
    if !any {
        return false;
    }
    for ui in 0..s.units.len() {
        let u = s.units[ui];
        for o in -1i64..=1 {
            let col = u.cx + o as f64;
            let j = (u.cxi + o - lo) as usize;
            let left = j >= 1 && (if u.below { s.ab[j - 1] } else { s.ba[j - 1] }) != 0;
            let right = (if u.below { s.ba[j] } else { s.ab[j] }) != 0;
            let mut fl = 0u8;
            if o >= 0 && left {
                fl |= 1;
            }
            if o <= 0 && right {
                fl |= 2;
                if (if u.below {
                    s.face_a[j + 1].o
                } else {
                    s.face_b[j + 1].o
                }) == col + 2.0
                {
                    fl |= 4;
                }
            }
            s.units[ui].face[(o + 1) as usize] = fl;
        }
    }
    true
}

/// validCols：合法排列。每根都要落在有槽位的列上、在所接那段带的范围里（劈开的带还要在所属的半段）。按台记住
fn valid_cols(s: &mut Scratch, segs: &[Segment], ui: usize) -> Opts {
    if let Some(o) = s.opts[ui] {
        return o;
    }
    let u = s.units[ui];
    let k = u.k();
    let opts = if (1..=3).contains(&k) {
        let mut masks = 0u32;
        for i in 0..k {
            let w = &s.wants[s.need_idx[u.need(i)]];
            masks |= want_mask(w.seg.map(|si| &segs[si]), u.slot_mask, u.cx) << (3 * i);
        }
        perms_for(k, masks)
    } else {
        // 没有根（PERMS[0] 的空排列）或多于 3 根（全 0 兜底，后面会记为冲突）
        Opts::zeros()
    };
    s.opts[ui] = Some(opts);
    opts
}

/// upstreamOut：每段带（两半分开）最上游的出料列，记在 up_col（本轮 stamp）
fn upstream_out(s: &mut Scratch, segs: &[Segment]) {
    let ep = next_epoch(&mut s.up_epoch, &mut s.up_stamp);
    for ui in 0..s.units.len() {
        let u = s.units[ui];
        for i in 0..u.k() {
            let w = s.wants[s.need_idx[u.need(i)]];
            let Some(si) = w.seg else { continue };
            let sg = &segs[si];
            if w.dir != Io::Out || sg.fed {
                continue;
            }
            let d = flow_dir(Some(sg), u.cx);
            let h = half_idx(sg, u.cx);
            let col = u.cx + pick_off(&u, i) as f64;
            if s.up_stamp[h] != ep {
                s.up_stamp[h] = ep;
                s.up_col[h] = col;
            } else if if d > 0.0 {
                col < s.up_col[h]
            } else {
                col > s.up_col[h]
            } {
                s.up_col[h] = col;
            }
        }
    }
}

/// starvedIn：这台工厂按偏移 off(i) 放时，有几根取料在同一段带所有出料列的上游（拿不到货）
fn starved_in(s: &Scratch, segs: &[Segment], u: &Unit, off: impl Fn(usize) -> i8) -> u32 {
    let ep = s.up_epoch;
    let mut n = 0;
    for i in 0..u.k() {
        let w = &s.wants[s.need_idx[u.need(i)]];
        let Some(si) = w.seg else { continue };
        let sg = &segs[si];
        if w.dir != Io::In || sg.fed {
            continue; // 段首就有上游送来的料，不会断
        }
        let h = half_idx(sg, u.cx);
        if s.up_stamp[h] != ep {
            continue; // 供给来自别的通道
        }
        let up = s.up_col[h];
        let d = flow_dir(Some(sg), u.cx);
        let col = u.cx + off(i) as f64;
        if if d > 0.0 { col < up } else { col > up } {
            n += 1;
        }
    }
    n
}

/// 碰撞规则：同一列最多一上一下两根，且下方那根的轨道号 < 上方那根。按列从左到右做动态规划：每台工厂只用自己 -1/0/+1 三列，
/// 处理到某台时只有那三列的占用会影响后面。每列 bits 位编码：0 空，1+t 下方来的接第 t 条，ab+t 上方来的接第 t 条，cmask 已满。
/// 状态是三列编码拼成的整数（轨道多于编码分得清的会溢出到更高位，同 JS）。每层存「按第一次出现排的状态表」和回溯指针
/// （上一状态 × 64 + 排列序号）；同一个（移位后的）状态走各排列得到的新状态和碰撞数一层只算一次（memo），
/// ref 是这一组比过的最小代价，不比它小的整组跳过（同 JS，结果不变）。with_ups：按当前 up_col 加断料代价。回溯写 unit.pick
fn solve(s: &mut Scratch, segs: &[Segment], e: Enc, hz: bool, with_ups: bool) {
    let nu = s.units.len();
    s.dp_ready(nu);
    let Enc {
        bits,
        cmask,
        ab,
        nt,
    } = e;
    let mut cur = 0usize; // 本层的代价在 cost[cur]
    s.cost[0][0] = 0.0;
    s.keys[0] = 0;
    let (mut ks, mut ke, mut top) = (0usize, 1usize, 1usize);
    let mut may_prev = 0i32; // 上一层各状态的位或起来（多记不漏）
    let mut prev_cx = if nu > 0 { s.units[0].cx } else { 0.0 };
    for ui in 0..nu {
        let u = s.units[ui];
        let d = u.cx - prev_cx;
        prev_cx = u.cx;
        let opts = valid_cols(s, segs, ui);
        let n_o = opts.n as usize;
        let below = u.below;
        let k = u.k();
        // 每种排列的基础代价：顺序偏好 + 断料 + 离中心的距离
        // 每根的流向、轨道、是不是出料（各排列、各状态共用）
        grow(&mut s.fd, k);
        grow(&mut s.tr, k);
        grow(&mut s.dout, k);
        for i in 0..k {
            let w = &s.wants[s.need_idx[u.need(i)]];
            s.fd[i] = flow_dir(w.seg.map(|si| &segs[si]), u.cx);
            s.tr[i] = w.track;
            s.dout[i] = w.dir == Io::Out;
        }
        for oi in 0..n_o {
            // 顺序偏好：出料放在工厂靠上游的一列，取料放在靠下游的一列（0 最好，2 最差）
            let mut oc = 0.0;
            let mut dist = 0.0;
            for i in 0..k {
                let off = opts.off(oi, i) as f64;
                dist += off.abs();
                let fd = s.fd[i];
                if fd == 0.0 || fd.is_nan() {
                    continue;
                }
                oc += if s.dout[i] {
                    off * fd + 1.0
                } else {
                    1.0 - off * fd
                };
            }
            let sv = if with_ups {
                starved_in(s, segs, &u, |i| opts.off(oi, i)) as f64 * WSTARVE
            } else {
                0.0
            };
            s.base[oi] = oc + sv + 1e-3 * dist;
        }
        let nxt = 1 - cur;
        let stamp = s.dp_epoch();
        let start = top;
        s.layer[ui] = start as i32;
        let near = d < 3.0;
        let sh_d = jsmath::to_uint32(bits as f64 * d) as i32;
        // 每根：轨道、落在空列上写的编码、那一列已有对面的一根时哪些编码 [lo, hi) 是错开的
        s.lanes.clear();
        s.lanes.extend(s.tr[..k].iter().map(|&t| {
            if below {
                [t, 1 + t, ab + t + 1, ab + nt]
            } else {
                [t, ab + t, 1, 1 + nt.min(t)]
            }
        }));
        // 这一层新状态里可能有的位：编码都不是负的，下面只有清位和或，所以新状态不会比它大。数组先留够，圈里就不用再看
        let mut may = if near { sar(may_prev, sh_d) } else { 0 };
        for l in &s.lanes {
            for c in 0..=2 + (hz && u.face[2] & 4 != 0) as i32 {
                may |= shl(l[1] | cmask, bits * c);
            }
        }
        if may as usize >= s.size {
            s.dp_grow(may as usize);
        }
        may_prev = may;
        let n_st = ke - ks;
        grow(&mut s.tns, 8 * n_st);
        grow(&mut s.tcl, 8 * n_st);
        grow(&mut s.refc, 8 * n_st);
        grow(&mut s.keys, top + n_st * n_o);
        grow(&mut s.back, top + n_st * n_o);
        let [c0s, c1s] = &mut s.cost;
        let (cost, cost_n) = if cur == 0 { (c0s, c1s) } else { (c1s, c0s) };
        let (cost, cost_n) = (&cost[..], &mut cost_n[..]);
        let (keys, back) = (&mut s.keys[..], &mut s.back[..]);
        let (memo, slot, refc) = (&mut s.memo[..], &mut s.slot[..], &mut s.refc[..]);
        let (seen, pos) = (&mut s.seen[..], &mut s.pos[..]);
        let base = &s.base[..n_o];
        let lanes = &s.lanes[..];
        let mut n_slot = 0usize;
        for ki in ks..ke {
            let st0 = keys[ki];
            let c0 = cost[st0 as usize];
            let st = if near { sar(st0, sh_d) } else { 0 };
            if memo[st as usize] == stamp {
                // 这一组本层算过：新状态都已登记，只剩比代价。本状态代价不比 ref 小时一个都换不下来，整组跳过
                let b = slot[st as usize] as usize;
                if !(c0 < refc[b]) {
                    continue;
                }
                refc[b] = c0;
                let (tns, tcl) = (&s.tns[b..b + n_o], &s.tcl[b..b + n_o]);
                for oi in 0..n_o {
                    let ns = tns[oi] as usize;
                    let c = c0 + tcl[oi] as f64 * WCLASH + base[oi];
                    if c < cost_n[ns] - 1e-9 {
                        cost_n[ns] = c;
                        back[pos[ns] as usize] = st0.wrapping_mul(64).wrapping_add(oi as i32);
                    }
                }
                continue;
            }
            let b8 = 8 * n_slot;
            n_slot += 1;
            memo[st as usize] = stamp;
            slot[st as usize] = b8 as i32;
            refc[b8] = c0;
            let (tns, tcl) = (&mut s.tns[b8..b8 + n_o], &mut s.tcl[b8..b8 + n_o]);
            for oi in 0..n_o {
                let mut ns = st;
                let mut clash = 0i32;
                for (i, &[_, empty, lo, hi]) in lanes.iter().enumerate() {
                    let sh = bits * (opts.off(oi, i) as i32 + 1);
                    let c = sar(ns, sh) & cmask;
                    clash += (c != 0 && !(c >= lo && c < hi)) as i32;
                    let code = if c == 0 { empty } else { cmask };
                    ns = (ns & !shl(cmask, sh)) | shl(code, sh);
                }
                if hz {
                    // 相邻两列挨得近的：左邻、右邻那列已有对面的就比轨道；右邻是对面那台的 −1 列时把这一根记进去
                    let fa = u.face;
                    for (i, &[t, ..]) in lanes.iter().enumerate() {
                        let off = opts.off(oi, i) as i32;
                        let fl = fa[(off + 1) as usize];
                        if fl & 1 != 0 {
                            clash += face_hit(sar(st, bits * off) & cmask, below, t, ab, nt, cmask);
                        }
                        if fl & 2 != 0 {
                            let c = sar(st, bits * (off + 2)) & cmask;
                            clash += face_hit(c, below, t, ab, nt, cmask);
                        }
                    }
                    for (i, &[t, ..]) in lanes.iter().enumerate() {
                        let off = opts.off(oi, i) as i32;
                        if fa[(off + 1) as usize] & 4 != 0 {
                            ns = face_fold(ns, bits * (off + 2), below, t, ab, nt, cmask);
                        }
                    }
                }
                tns[oi] = ns;
                tcl[oi] = clash;
                let c = c0 + clash as f64 * WCLASH + base[oi];
                let bp = st0.wrapping_mul(64).wrapping_add(oi as i32);
                let nsu = ns as usize;
                if seen[nsu] != stamp {
                    seen[nsu] = stamp;
                    pos[nsu] = top as i32;
                    cost_n[nsu] = c;
                    keys[top] = ns;
                    back[top] = bp;
                    top += 1;
                } else if c < cost_n[nsu] - 1e-9 {
                    cost_n[nsu] = c;
                    back[pos[nsu] as usize] = bp;
                }
            }
        }
        ks = start;
        ke = top;
        cur = nxt;
    }
    s.layer[nu] = top as i32;
    // 回溯：最后一层代价最小的（并列取先出现的），顺着指针往回走；找不到时按 0（JS 的 undefined & 63、>> 6）
    let mut bs = 0i32;
    let mut bc = f64::INFINITY;
    for j in ks..ke {
        let st = s.keys[j];
        if s.cost[cur][st as usize] < bc {
            bs = st;
            bc = s.cost[cur][st as usize];
        }
    }
    for ui in (0..nu).rev() {
        let s1 = s.layer[ui + 1] as usize;
        let mut j = s.layer[ui] as usize;
        while j < s1 && s.keys[j] != bs {
            j += 1;
        }
        let v = if j < s1 { s.back[j] } else { 0 };
        let opts = valid_cols(s, segs, ui);
        let pi = (v & 63) as usize;
        assert!(
            pi < opts.n as usize,
            "回溯指到第 {pi} 个排列，只有 {} 个",
            opts.n
        );
        s.units[ui].pick = opts.list[pi];
        bs = v >> 6;
    }
}

/// 统计碰撞：同一列里同一侧多于一根，或者上下两根的轨道没有错开（下方的轨道号必须小于上方的）；
/// 有挨得近的相邻两列时（hz），一上一下在相邻两列、下方那根的轨道不比上方那根低也算一处。返回加上之后的 clashes
fn count_clashes(s: &mut Scratch, hz: bool, mut clashes: f64) -> f64 {
    let nu = s.units.len();
    if nu == 0 {
        return clashes;
    }
    let lo = s.units.iter().map(|u| u.cxi - 1).min().unwrap();
    let hi = s.units.iter().map(|u| u.cxi + 1).max().unwrap();
    let n = (hi - lo + 1) as usize;
    if s.col_stamp.len() < n {
        grow(&mut s.col_stamp, n);
        grow(&mut s.nb, n);
        grow(&mut s.na, n);
        grow(&mut s.min_b, n);
        grow(&mut s.max_b, n);
        grow(&mut s.min_a, n);
        grow(&mut s.max_a, n);
    }
    let ep = next_epoch(&mut s.col_epoch, &mut s.col_stamp);
    s.list.clear();
    for ui in 0..nu {
        let u = s.units[ui];
        for i in 0..u.k() {
            let j = (u.cxi + pick_off(&u, i) as i64 - lo) as usize;
            let t = s.wants[s.need_idx[u.need(i)]].track as f64;
            if s.col_stamp[j] != ep {
                s.col_stamp[j] = ep;
                s.nb[j] = 0;
                s.na[j] = 0;
                s.min_b[j] = f64::INFINITY;
                s.max_b[j] = f64::NEG_INFINITY;
                s.min_a[j] = f64::INFINITY;
                s.max_a[j] = f64::NEG_INFINITY;
                s.list.push(j);
            }
            if u.below {
                s.nb[j] += 1;
                s.min_b[j] = jsmath::min(s.min_b[j], t);
                s.max_b[j] = jsmath::max(s.max_b[j], t);
            } else {
                s.na[j] += 1;
                s.min_a[j] = jsmath::min(s.min_a[j], t);
                s.max_a[j] = jsmath::max(s.max_a[j], t);
            }
        }
    }
    for &j in &s.list {
        clashes += ((s.nb[j] - 1).max(0) + (s.na[j] - 1).max(0)) as f64;
        if s.nb[j] != 0 && s.na[j] != 0 && !(s.min_b[j] < s.max_a[j] && s.max_b[j] < s.min_a[j]) {
            clashes += 1.0;
        }
    }
    if hz {
        // 列号减的是同一个 lo（faceSetup 也这样算）
        for &j in &s.list {
            if j + 1 >= n || s.col_stamp[j + 1] != ep {
                continue;
            }
            if s.ba[j] != 0 && s.nb[j] != 0 && s.na[j + 1] != 0 && !(s.max_b[j] < s.min_a[j + 1]) {
                clashes += 1.0;
            }
            if s.ab[j] != 0 && s.na[j] != 0 && s.nb[j + 1] != 0 && !(s.max_b[j + 1] < s.min_a[j]) {
                clashes += 1.0;
            }
        }
    }
    clashes
}
