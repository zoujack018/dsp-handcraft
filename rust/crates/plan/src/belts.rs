//! 每种物品的路线（src/plan/layout/belts.js 的 routeItems，route() 第二步）：挂通道（贪心集合覆盖）、定访问顺序和流向、
//! 落实成地面段和高架段。读 placeBlocks 写的字段，写 R2 的 beltCap、chains、legs、pileCap、rawCap、segments、sides、labGaps，
//! 加罚分；竖直列用 ctx.cols 的 bestColumn、addLoad。
//!
//! JS 是一个 1666 行的函数套 36 个内部函数、共用一百多个局部变量（加上模块级为了快复用的池子：事件池、访问池、方案池、暂存数组）。
//! 这里整理成一个结构体 Router：局部变量变字段、内部函数变方法，每次 route_items 新建一个；池子和各种表在 [`Scratch`] 里
//! （route.rs 的 RouteScratch 里一份，跨调用反复用，用之前重置）。JS 只为快记下的两样照留，都是纯缓存、不改结果：
//! 竖直列的结果（COL_SLOTS 那张表，这里按参数原样比键，不会撞）和原料带试算过的方案（plan）。
//! Rust 另外为了快（结果一样）：组号查每次建的小散列表（不用 IndexMap 的 SipHash）；两侧表先记在按块的小表里，跑完才建成 IndexMap；
//! 交给 c 的段、高架段、链照上一次的个数先分配；调用方把用完的结果还回来时（[`Scratch::give_back`]），段的取放表（连着块号字符串）、
//! 链的 parts、两侧表接着用上一次的缓冲（不还就照常新建）。
//!
//! 和 JS 一样的地方（对拍靠它们）：段、高架段、链、罚分的先后；浮点加法的先后（流向枚举的前缀表、动态规划、代价的式子都照抄）；
//! 稳定排序、比较函数照抄（都是按数比，自洽）。新建的高架段 py、level 先填 UNSET、shadow 空；段的 track 填 -1、y 填 UNSET（ctx.rs）。
// 照 JS 的 !(a < b)（NaN 时也成立）；下标循环照 JS 写，几个数组同一个下标
#![allow(clippy::neg_cmp_op_on_partial_ord, clippy::needless_range_loop)]
use crate::ctx::{RouteCtx, RouteError, Stage, TRACK_UNSET, UNSET};
use crate::piling::{item_pile_cap, product_cap};
use crate::positions::{Column, Columns};
use crate::shared::{track_perms, west_edge_items, west_free_items, CH_PITCH, STATION_COLS, TOL};
use model::golden::fast::IndexMap;
use model::golden::Value;
use model::graph::{Graph, ItemFlow};
use model::ids::{ItemKey, RealItem};
use model::layout::{
    Chain, Cont, InLeg, Io, LabGap, LabTap, Leg, LegKind, LegSpray, LinkLeg, OutLeg, Part, Penalty,
    PenaltyKind, Pos, Segment, Sides, SprayGap, Tap,
};
use model::options::Opt;
use std::cmp::Ordering;

/// 喷增产剂时给喷涂机留的直带空当：入口（原料）或最后一个生产访问的段尾，在 1 格出入口之外再多留这么多格（JS 的注释有来由）
const SPRAY_GAP: f64 = 4.0;
/// 喷涂机骑在高架上时，那截高架的竖直列离段尾至少这么多格（窗口 5 格直带）
const LEG_WINDOW: f64 = 5.0;
/// 一条带的访问多于这么多个时，各段流向不再逐个枚举 2^k 种组合，改按段做动态规划（consider_chain）
const ENUM_K: usize = 16;
/// 按侧拆段的判断：整段比两行里横向范围短的那一行长出这么多格以上
const SIDE_SPLIT: f64 = 24.0;
const INF: f64 = f64::INFINITY;
/// 下标表里的「没有」
const NO: u32 = u32::MAX;
/// 还回来的缓冲每样至多留这么多份（多了的照常扔）
const POOL_MAX: usize = 1 << 14;

/// 还回来的 parts 清空了接着用（至少留 n 格）
#[cold]
#[inline(never)]
fn refill_parts(mut parts: Vec<Part>, n: usize) -> Vec<Part> {
    parts.clear();
    parts.reserve(n);
    parts
}

/// 取放表的第 i 项写成 (bid, io, rate)：还回来的表里原有这一项就改写（块号的字符串接着用），不然接上一项
fn put_tap(taps: &mut Vec<Tap>, i: usize, bid: &str, io: Io, rate: f64) {
    if let Some(Tap {
        bid: b,
        io: o,
        rate: r,
    }) = taps.get_mut(i)
    {
        if !same_str(b, bid) {
            b.clear();
            b.push_str(bid);
        }
        *o = io;
        *r = rate;
    } else {
        taps.push(Tap {
            bid: bid.to_string(),
            io,
            rate,
        });
    }
}

/// 两个短字符串一样（组号只有几个字节，逐字节比比调 memcmp 快）
fn same_str(a: &str, b: &str) -> bool {
    let (a, b) = (a.as_bytes(), b.as_bytes());
    a.len() == b.len() && a.iter().zip(b).all(|(x, y)| x == y)
}

/// 组号的散列（FNV-1a）：组号很短（g0、g12……），比 IndexMap 用的 SipHash 快得多
fn gid_hash(s: &str) -> u64 {
    let mut h: u64 = 0xcbf2_9ce4_8422_2325;
    for &b in s.as_bytes() {
        h ^= b as u64;
        h = h.wrapping_mul(0x0000_0100_0000_01b3);
    }
    h
}

/// 缓冲至少 n 格长（多出来的、原有的格不清：用的地方先写后读）
fn grow<T: Clone>(v: &mut Vec<T>, n: usize, fill: T) {
    if v.len() < n {
        v.resize(n, fill);
    }
}

/// JS 比较函数的返回值当先后（配稳定排序）：负数在前、正数在后，0 和 NaN 算一样
fn by_num(v: f64) -> Ordering {
    if v < 0.0 {
        Ordering::Less
    } else if v > 0.0 {
        Ordering::Greater
    } else {
        Ordering::Equal
    }
}

/// 一个消费者块（JS 的 {p, d}）：块在 ctx.places 的下标、每台的需求
#[derive(Clone, Copy, Debug)]
struct Cons {
    p: usize,
    d: f64,
}

/// 访问：挂在一个通道上的一组生产者、消费者（只在一条带里用；访问池的格子反复用，见 new_visit）。取放事件是事件池的 [e0, e1)，
/// 按挂上的先后；s 是排好的事件在 sx、sv 里从哪起（None：还没排，JS 的 −1）
#[derive(Clone, Debug, Default)]
struct Visit {
    ch: usize,
    key: usize,
    p: Vec<usize>,
    c: Vec<Cons>,
    e0: usize,
    e1: usize,
    s: Option<usize>,
    tmin: f64,
    tmax: f64,
    total: f64,
    /// cutsOf 的结果（cuts_done 之后才算数）
    cuts: Vec<HeadCut>,
    cuts_done: bool,
}

impl Visit {
    // 原料供给无限时不读取取放事件，seg_of 也省去排序。
    fn sorted_start(&self, raw_skip: bool) -> usize {
        if raw_skip {
            0
        } else {
            self.s.expect("segOf 排过")
        }
    }
}

/// 同一访问、同一切点，向两边的取放顺序不受下一段走法影响。
#[derive(Clone, Copy, Debug)]
struct HeadCut {
    x: f64,
    left: f64,
    right: f64,
    worst: f64,
}

/// 方案里一段的喷涂机空当（JS 的 geo.gap 字符串；Join 是实验开关 offMid 下接成一条但不留空当的 'join'）
#[derive(Clone, Copy, Debug, PartialEq)]
enum Gap {
    In,
    LegIn,
    EdgeIn,
    Mid,
    Join,
    Out,
}

impl Gap {
    fn spray(self) -> Option<SprayGap> {
        match self {
            Gap::In => Some(SprayGap::In),
            Gap::LegIn => Some(SprayGap::LegIn),
            Gap::EdgeIn => Some(SprayGap::EdgeIn),
            Gap::Mid => Some(SprayGap::Mid),
            Gap::Out => Some(SprayGap::Out),
            Gap::Join => None,
        }
    }
}

/// 两段之间那一截（JS 的 cols[i]）：竖直列的 x、没找到（null）、在地面接成一条（JOIN）
#[derive(Clone, Copy, Debug, PartialEq)]
enum Pick {
    X(f64),
    Null,
    Join,
}

/// 方案里的一段（JS 的 geo[i]）
#[derive(Clone, Debug)]
struct Geo {
    /// 第几个访问（Router.visits 的下标）
    v: usize,
    a: f64,
    b: f64,
    d: f64,
    split: Option<f64>,
    cont: Option<Cont>,
    entry_x: Option<f64>,
    exit_x: Option<f64>,
    dout: f64,
    gap: Option<Gap>,
}

/// 一条带的方案（planChain 的结果）
#[derive(Clone, Debug, Default)]
struct Plan {
    cost: f64,
    shortfall: f64,
    bad: f64,
    spray_short: f64,
    geo: Vec<Geo>,
    /// k − 1 截
    cols: Vec<Pick>,
    flow: f64,
}

/// 劈开的第 0 段（consider 里算，成了最好的方案才抄进 b_s*）：两端、劈开的位置、继续往下走的那一半、出口的方向和 x
#[derive(Clone, Copy, Debug)]
struct SplitHead {
    a: f64,
    b: f64,
    m: f64,
    cont: Option<Cont>,
    dout: f64,
    exit_x: Option<f64>,
}

/// splitFlow 分出的一条带
struct FlowPart {
    p: Vec<usize>,
    c: Vec<Cons>,
    out: f64,
    rate: f64,
}

#[derive(Clone, Debug, Default)]
struct Bin {
    p: Vec<usize>,
    c: Vec<Cons>,
    prod: f64,
    need: f64,
    out: f64,
}

/// exactBins 试过的最好的切法
struct ExactBest {
    gap: f64,
    dist: f64,
    bounds: Vec<usize>,
    prod: Vec<f64>,
    at: Vec<usize>,
}

/// 原料带的一组单元（JS 里组的数组本身是试算记录的键，这里给每组一个号）：单元是 RawBufs.gunits[u0..u1]
#[derive(Clone, Copy, Debug)]
struct RawGroup {
    id: usize,
    u0: usize,
    u1: usize,
}

/// 原料带试算过的方案（JS 的 TRV、TRS、TRL、TRB）
#[derive(Default)]
struct Tried {
    group: usize,
    side: i32,
    ver: u64,
    plan: Plan,
}

/// routeFlow 挂通道那一步的表（attach）
#[derive(Default)]
struct AttachBufs {
    /// 这条带的块：生产者在前（eb：places 的下标，ef：sides 的下标）
    eb: Vec<usize>,
    ef: Vec<usize>,
    /// 还没挂上的块（eb 的下标）；rest 是这一轮剩下的
    left: Vec<usize>,
    rest: Vec<usize>,
    /// 每块挂到下方、上方通道时的 colDemand
    dem: Vec<i32>,
    sel: Vec<u8>,
    /// 按通道：能覆盖几块、几个生产者、横向范围、挤爆几处分拣器列
    s_n: Vec<i32>,
    s_prod: Vec<i32>,
    s_lo: Vec<f64>,
    s_hi: Vec<f64>,
    s_cols: Vec<f64>,
}

/// 原料带切单元、分组那一步的表（chain_raw）
#[derive(Default)]
struct RawBufs {
    units: Vec<usize>,
    fresh: Vec<usize>,
    by_x: Vec<Cons>,
    /// 各组的单元（RawGroup 的 u0..u1）
    gunits: Vec<usize>,
    groups: Vec<RawGroup>,
    merged: Vec<RawGroup>,
}

/// 竖直列的结果表（JS 的 COL_SLOTS）：直接映射，按参数的位比键（JS 按参数编的数字键比，整数参数时一样），
/// 代际不是这一次的就当空着，每次 addLoad 换一个代际
const COL_SLOTS: usize = 1024;

#[derive(Clone, Copy)]
struct ColSlot {
    gen: u64,
    key: [u64; 7],
    val: Option<Column>,
}

/// 喷涂空当、实验开关这些按物品不变的设置，和 routeItems 开头算的几个运力
struct Setup<'a> {
    /// 物流站靠左侧：原料段要朝右流、成品段要朝左流
    left_ends: bool,
    /// 只喷这几种物品（真号；JS 的 Set，给了空数组也算有）
    spray_items: Option<Vec<u32>>,
    /// 喷涂机放在这几组取料之前（sprayItems 有时才有，没给是空的）
    spray_to: Option<&'a [String]>,
    /// 别的块用带子送来的原料（非空才有）
    pile_raw: Option<&'a [ItemKey]>,
    /// 不接站的物品（非空才有）
    west_items: Option<Vec<RealItem>>,
    seam_free: Option<Vec<RealItem>>,
    seam_ch: f64,
    seam_cost: f64,
    seam_legs: bool,
    off_in: bool,
    off_mid: bool,
    /// !!opt.freeEnds
    free_ends: bool,
    /// crowdWeight ≥ 0：试算可以按下界提前放弃
    can_prune: bool,
    belt_cap: f64,
    raw_cap: f64,
    /// 正在排的这种物品的产物带一条最多运多少（opt.pileItems 里单独定过的和 pile_all 不一样）
    pile_cap: f64,
    pile_all: f64,
    /// 单条带每分钟的格位
    slot: f64,
}

/// route_items 反复用的缓冲（route.rs 的 RouteScratch 里一份，见 [`route_items_with`]）。只为了快：每次用之前都重置，
/// 结果和它以前装过什么、给哪条线用过无关。竖直列的结果表也在这里：跨调用留着，代际一直往上数，以前记下的自然作废
#[derive(Default)]
pub struct Scratch {
    // ---------- 块 ----------
    /// ctx.places 的下标 → sides 的下标（块号在 pos 里的位置）
    side_of: Vec<usize>,
    /// 每行的块（rows 的先后，pos.get(块号)）
    row_pos: Vec<Vec<usize>>,
    /// faceOf 记下的（按 sides 的下标）：对面一行里横向重叠的块（sides 的下标）是 face_pool 的 [0]..[1]（下面一行的块，
    /// 看它们的上侧）和 [1]..[2]（上面一行的，看下侧）；[0] 是 NO 时还没算
    faces: Vec<[u32; 3]>,
    face_pool: Vec<usize>,
    /// 通道 → 已排下的地面段 (a, b)（估算轨道占用）
    ch_segs: Vec<Vec<(f64, f64)>>,
    /// 两侧表（c.sides）先记在这里：第 2·si 项是块 si 的下侧、2·si + 1 项是上侧，物品按记上的先后（跑完才建成 IndexMap）
    side_items: Vec<Vec<(ItemKey, Io)>>,
    /// 组号的小散列表（每次按 graph.by_id 的键建，开放寻址、至多半满）：格里是 by_id 的下标 + 1，0 是空格
    gid_slots: Vec<u32>,
    /// by_id 的下标 → blocksOf 的下标（NO：这组没有块）
    gid_bo: Vec<u32>,
    /// 每种物品的生产者、各消费者查好的组（graph.items 的先后）：(by_id 的下标, blocksOf 的下标)，查不到是 NO。
    /// 第 t 种物品的生产者是 refs[ref_at[t]]，后面依次是它的消费者（'RAW'、'OUT' 也占一格）
    refs: Vec<(u32, u32)>,
    ref_at: Vec<u32>,
    /// 每种物品的 flex（graph.items 的先后）
    flex: Vec<u8>,
    /// 一种物品的消费者块（item_route）
    cons: Vec<Cons>,

    // ---------- 竖直列 ----------
    /// COL_SLOTS 格，第一次用时建
    col_memo: Vec<ColSlot>,
    col_gen: u64,

    // ---------- 一条带 ----------
    /// 取放事件池（EX、EV）和排好的事件（SX、SV），每条带从头用
    ex: Vec<f64>,
    ev: Vec<f64>,
    sx: Vec<f64>,
    sv: Vec<f64>,
    /// 访问池（前 n_visits 格是这条带的）
    visits: Vec<Visit>,
    /// 试算过的方案（前 n_tried 格是这条带的）
    tried: Vec<Tried>,
    /// 这条带的访问（routeFlow 挂好的先后）
    tv: Vec<usize>,
    attach: AttachBufs,
    raw: RawBufs,
    /// planChain 的结果
    plan: Plan,
    /// cutsOf 的暂存
    xs: Vec<f64>,
    /// 上一次调用的段、高架段、链各有几个：这一次照着先分配（交给 c 的表不再一次次长大、搬家）
    n_out: [usize; 3],

    // ---------- planChain 的表（按访问个数取够长的，用之前写好） ----------
    vis: Vec<usize>,
    ga: Vec<f64>,
    gb: Vec<f64>,
    gh: Vec<i32>,
    gd: Vec<bool>,
    s_acc: Vec<f64>,
    s_worst: Vec<f64>,
    s_len: Vec<f64>,
    s_short: Vec<f64>,
    rest: Vec<f64>,
    m_at: Vec<i64>,
    m_ch: Vec<f64>,
    m_in: Vec<f64>,
    m_out: Vec<f64>,
    m_d: Vec<f64>,
    m_dout: Vec<f64>,
    ta: Vec<usize>,
    ti: Vec<f64>,
    to: Vec<f64>,
    ap: Vec<f64>,
    rt: Vec<f64>,
    picks: Vec<Pick>,
    lk: Vec<Option<Option<Column>>>,
    b_at: Vec<i64>,
    b_j: Vec<usize>,
    b_cols: Vec<Pick>,

    // ---------- 还回来的布线结果（[`Scratch::give_back`]）：缓冲留给下一次覆盖着写 ----------
    /// 段的取放表（里面的 Tap 连着块号字符串一起留着）
    taps_pool: Vec<Vec<Tap>>,
    /// 链的 parts
    parts_pool: Vec<Vec<Part>>,
    /// 上一次的两侧表（外层，里层的表已经拆进 side_maps）：这一次同一位置的块号一样时接着用那一项
    sides_old: IndexMap<String, Sides>,
    /// 外层退下来的键
    side_keys: Vec<String>,
    /// 里层的表（用之前清空）
    side_maps: Vec<IndexMap<ItemKey, Io>>,
}

impl Scratch {
    /// 用完的布线结果还回来（route.rs 的 RouteScratch::give_back 调；可以不还，结果一样）：段的取放表、链的 parts、
    /// 两侧表的缓冲留给下一次覆盖着写，省得一次次分配、释放
    pub fn give_back(
        &mut self,
        segments: Vec<Segment>,
        chains: Vec<Chain>,
        mut sides: IndexMap<String, Sides>,
    ) {
        // 倒着放：下一次先拿到的是第一段的（同一位置的段多半还是同一种物品、同几块，块号不用重写）
        for sg in segments.into_iter().rev() {
            if self.taps_pool.len() < POOL_MAX {
                self.taps_pool.push(sg.taps);
            }
        }
        for ch in chains {
            if self.parts_pool.len() < POOL_MAX {
                self.parts_pool.push(ch.parts);
            }
        }
        for (_, sd) in sides.iter_mut() {
            for m in [&mut sd.bottom, &mut sd.top] {
                if m.capacity() > 0 && self.side_maps.len() < POOL_MAX {
                    self.side_maps.push(std::mem::take(m));
                }
            }
        }
        if sides.len() <= POOL_MAX {
            self.sides_old = sides;
        }
    }
}

/// routeItems 的全部状态（缓冲在 w 里，跑之前从调用方的 Scratch 拿来、跑完还回去）
struct Router<'r, 'a> {
    c: &'r RouteCtx<'a>,
    graph: &'a Graph,
    opt: &'a Opt,
    places: &'r [Pos],
    /// addLoad、bestColumn 的状态（从 ctx 借出来，跑完还回去）
    cols: Columns,
    s: Setup<'a>,
    w: Scratch,

    // ---------- 写进 c 的（两侧表在 w.side_items） ----------
    segments: Vec<Segment>,
    legs: Vec<Leg>,
    chains: Vec<Chain>,
    lab_gaps: Vec<LabGap>,
    penalties: Vec<Penalty>,

    /// addLoad 调过几次：试算过的方案在这之后没再调过就还能直接用
    load_ver: u64,

    // ---------- 当前这种物品、这条带 ----------
    item: ItemKey,
    name: &'a str,
    per_factory: f64,
    is_raw: bool,
    /// 原料带的入口只许在哪一边（−1 左、1 右、0 不限）
    raw_side: i32,
    out_rate: f64,
    rate: f64,
    self_loop: bool,
    ends_left: bool,
    free_here: bool,
    spray_here: bool,
    leg_spray: bool,
    raw_spray: bool,
    /// 访问池、试算记录用了几格
    n_visits: usize,
    n_tried: usize,

    // ---------- planChain 这一次的状态 ----------
    vk: usize,
    gap_at: i64,
    raw_skip: bool,
    has: bool,
    b_cost: f64,
    b_shortfall: f64,
    b_bad: f64,
    b_spray: f64,
    b_sa: f64,
    b_sb: f64,
    b_sm: Option<f64>,
    b_scont: Option<Cont>,
    b_sdout: f64,
    b_sexit_x: Option<f64>,
}

/// 跑完交回 c 的
struct Output {
    cols: Columns,
    w: Scratch,
    belt_cap: f64,
    pile_cap: f64,
    raw_cap: f64,
    sides: Vec<Sides>,
    segments: Vec<Segment>,
    legs: Vec<Leg>,
    chains: Vec<Chain>,
    lab_gaps: Vec<LabGap>,
    penalties: Vec<Penalty>,
}

thread_local! {
    /// 没给缓冲的 route_items（对拍测试、route_bench 的 --steps）用这个线程自己的一份
    static SCRATCH: std::cell::RefCell<Scratch> = std::cell::RefCell::new(Scratch::default());
}

/// route() 的一步（belts.js 的 routeItems）：读 placeBlocks 写的字段，写 R2 的字段、加罚分（接在 c.penalties 后面），
/// ctx.cols 记下挑中的竖直列。JS 抛错的地方（graph、blocksOf 里找不到组）返回 RouteError。缓冲用这个线程的一份（见 [`route_items_with`]）
pub fn route_items(c: &mut RouteCtx) -> Result<(), RouteError> {
    SCRATCH.with(|sc| route_items_with(c, &mut sc.borrow_mut()))
}

/// 同 [`route_items`]，缓冲用调用方给的（route() 用 RouteScratch 里那份）
pub fn route_items_with(c: &mut RouteCtx, sc: &mut Scratch) -> Result<(), RouteError> {
    let cols = std::mem::take(&mut c.cols);
    let mut r = Router::new(c, cols, std::mem::take(sc));
    let res = r.run();
    let out = r.finish();
    c.cols = out.cols;
    *sc = out.w;
    res?;
    c.penalties.0.extend(out.penalties);
    c.belt_cap = out.belt_cap;
    c.chains = out.chains;
    c.legs = out.legs;
    c.pile_cap = out.pile_cap;
    c.raw_cap = out.raw_cap;
    c.segments = out.segments;
    // c.sides 的键就是 pos 的键（先后也同）
    c.sides = if sc.sides_old.is_empty() {
        c.pos.keys().cloned().zip(out.sides).collect()
    } else {
        sides_reusing(sc, c.pos.keys(), out.sides)
    };
    // 没有夹带的线不写（c 里占着位）
    if !out.lab_gaps.is_empty() {
        c.lab_gaps = Some(out.lab_gaps);
    }
    c.stage = Stage::Routed;
    Ok(())
}

/// 用还回来的上一次那张两侧表拼这一次的：同一位置的块号一样时接着用那一项（不重插、不要新的键），从第一处不一样起退下来、照常插
#[cold]
#[inline(never)]
fn sides_reusing<'k>(
    sc: &mut Scratch,
    keys: impl Iterator<Item = &'k String>,
    sides_new: Vec<Sides>,
) -> IndexMap<String, Sides> {
    let mut sides = std::mem::take(&mut sc.sides_old);
    sides.reserve(sides_new.len().saturating_sub(sides.len()));
    let (mut nk, mut keep) = (0, sides.len());
    for (k, sd) in keys.zip(sides_new) {
        if nk < keep && same_str(sides.get_index(nk).expect("nk < keep").0, k) {
            sides[nk] = sd;
        } else {
            if nk < keep {
                sc.side_keys
                    .extend(sides.drain(nk..keep).map(|(key, _)| key));
                keep = nk;
            }
            let mut key = sc.side_keys.pop().unwrap_or_default();
            key.clear();
            key.push_str(k);
            sides.insert(key, sd);
        }
        nk += 1;
    }
    if nk < keep {
        sc.side_keys
            .extend(sides.drain(nk..keep).map(|(key, _)| key));
    }
    sides
}

/// 新建的高架段：cells、shadow 空，level 等 R5 再写
fn new_leg(item_id: ItemKey, kind: LegKind, rate: f64, id: usize) -> Leg {
    Leg {
        item_id,
        kind,
        rate,
        id: id as u32,
        cells: Vec::new(),
        shadow: Vec::new(),
        level: UNSET,
        broken: None,
        road: None,
        seam: None,
    }
}

impl<'r, 'a> Router<'r, 'a> {
    fn new(c: &'r RouteCtx<'a>, cols: Columns, w: Scratch) -> Self {
        let opt = c.opt;
        let places: &'r [Pos] = &c.places;
        let spray_items: Option<Vec<u32>> = opt
            .spray_items
            .as_ref()
            .map(|v| v.iter().map(|r| r.0).collect());
        let spray_to = spray_items
            .as_ref()
            .map(|_| opt.spray_to.as_deref().unwrap_or(&[]));
        // 实验开关：'in' / 'mid'（可用 + 、逗号连）
        let gap_off: Vec<&str> = match opt.spray_gap_off.as_deref() {
            Some(s) if !s.is_empty() => s.split(['+', ',']).filter(|x| !x.is_empty()).collect(),
            _ => Vec::new(),
        };
        // BELT_SPEED[opt.belt]：只有 1、2、3 有，别的是 undefined（算出来 NaN）
        let speed = if opt.belt.fract() == 0.0 && (1.0..=3.0).contains(&opt.belt) {
            data::belt_speed(opt.belt as u32).unwrap_or(f64::NAN)
        } else {
            f64::NAN
        };
        let belt_cap = speed * opt.stack * 60.0;
        // 物流站输出原料时可以集装，原料带的运力随之翻倍（opt.station?.stack ?? opt.externalStack ?? 1）
        let st = match &opt.station {
            Some(s) => s.stack,
            None => opt.external_stack,
        };
        let raw_cap = belt_cap * jsmath::max(1.0, st);
        let pile_cap = product_cap(
            speed * 60.0,
            opt.stack,
            opt.sorter_stack,
            opt.pilers,
            opt.pile_model,
        );
        let seam_edge = opt.seam_edge.as_ref().and_then(|x| x.as_deref());
        let seam_free = seam_edge
            .filter(|s| !s.is_empty())
            .and_then(|_| west_free_items(opt));
        let seam_legs =
            seam_free.is_some() && opt.seam_legs == Some(true) && !opt.no_lift && !c.side;
        let s = Setup {
            left_ends: c.side,
            spray_items,
            spray_to,
            pile_raw: opt.pile_raw.as_deref().filter(|v| !v.is_empty()),
            west_items: west_edge_items(opt),
            seam_free,
            seam_ch: match seam_edge {
                Some("top") => c.r as f64,
                Some("bottom") => 0.0,
                _ => -1.0,
            },
            seam_cost: opt.seam_cost.flatten().unwrap_or(2.0 * CH_PITCH),
            seam_legs,
            off_in: gap_off.contains(&"in"),
            off_mid: gap_off.contains(&"mid"),
            free_ends: opt.free_ends == Some(true),
            can_prune: opt.crowd_weight >= 0.0,
            belt_cap,
            raw_cap,
            pile_cap,
            pile_all: pile_cap,
            slot: speed * 60.0,
        };
        let mut w = w;
        // placeBlocks 按 rows 的先后放块、记 pos，第 k 块在 pos 的第 k 项：先比一下块号（不用散列），对不上再查
        w.side_of.clear();
        w.side_of.extend(places.iter().enumerate().map(|(k, p)| {
            if c.pos.get_index(k).is_some_and(|(b, _)| same_str(b, &p.bid)) {
                k
            } else {
                c.pos
                    .get_index_of(&p.bid)
                    .expect("placeBlocks 把每一块都放进了 pos")
            }
        }));
        w.row_pos.resize_with(c.rows.len(), Vec::new);
        let mut t = 0;
        for (out, row) in w.row_pos.iter_mut().zip(c.rows) {
            out.clear();
            for bid in row {
                out.push(match c.pos.get_index(t) {
                    Some((b, &k)) if same_str(b, bid) => k,
                    _ => c.pos[bid.as_str()],
                });
                t += 1;
            }
        }
        let n_pos = c.pos.len();
        w.faces.clear();
        w.faces.resize(n_pos, [NO; 3]);
        w.face_pool.clear();
        if w.side_items.len() < 2 * n_pos {
            w.side_items.resize_with(2 * n_pos, Vec::new);
        }
        for l in &mut w.side_items[..2 * n_pos] {
            l.clear();
        }
        w.ch_segs.resize_with(c.r + 1, Vec::new);
        for segs in &mut w.ch_segs {
            segs.clear();
        }
        if w.col_memo.is_empty() {
            w.col_memo = vec![
                ColSlot {
                    gen: 0,
                    key: [0; 7],
                    val: None,
                };
                COL_SLOTS
            ];
        }
        // 上一次记下的竖直列都作废
        w.col_gen += 1;
        let n_out = w.n_out;
        Router {
            c,
            graph: c.graph,
            opt,
            places,
            cols,
            s,
            w,
            segments: Vec::with_capacity(n_out[0]),
            legs: Vec::with_capacity(n_out[1]),
            chains: Vec::with_capacity(n_out[2]),
            lab_gaps: Vec::new(),
            penalties: Vec::new(),
            load_ver: 0,
            item: ItemKey(0),
            name: "",
            per_factory: f64::NAN,
            is_raw: false,
            raw_side: 0,
            out_rate: 0.0,
            rate: 0.0,
            self_loop: false,
            ends_left: false,
            free_here: false,
            spray_here: false,
            leg_spray: false,
            raw_spray: false,
            n_visits: 0,
            n_tried: 0,
            vk: 0,
            gap_at: -1,
            raw_skip: false,
            has: false,
            b_cost: 0.0,
            b_shortfall: 0.0,
            b_bad: 0.0,
            b_spray: 0.0,
            b_sa: 0.0,
            b_sb: 0.0,
            b_sm: None,
            b_scont: None,
            b_sdout: 0.0,
            b_sexit_x: None,
        }
    }

    fn finish(mut self) -> Output {
        self.w.n_out = [self.segments.len(), self.legs.len(), self.chains.len()];
        let n_pos = self.c.pos.len();
        let sides = if self.w.side_maps.is_empty() {
            (0..n_pos)
                .map(|si| Sides {
                    bottom: self.w.side_items[2 * si].iter().copied().collect(),
                    top: self.w.side_items[2 * si + 1].iter().copied().collect(),
                })
                .collect()
        } else {
            self.sides_from_pool(n_pos)
        };
        Output {
            cols: self.cols,
            w: self.w,
            belt_cap: self.s.belt_cap,
            pile_cap: self.s.pile_all,
            raw_cap: self.s.raw_cap,
            sides,
            segments: self.segments,
            legs: self.legs,
            chains: self.chains,
            lab_gaps: self.lab_gaps,
            penalties: self.penalties,
        }
    }

    /// 两侧表用还回来的里层表拼：空的一侧照原样（不分配），有物品的用还回来的表（清空了接着用），用完了才新建
    #[cold]
    #[inline(never)]
    fn sides_from_pool(&mut self, n_pos: usize) -> Vec<Sides> {
        let mut maps = std::mem::take(&mut self.w.side_maps);
        let mut side = |items: &[(ItemKey, Io)]| -> IndexMap<ItemKey, Io> {
            if items.is_empty() {
                return items.iter().copied().collect();
            }
            match maps.pop() {
                Some(mut m) => {
                    m.clear();
                    m.extend(items.iter().copied());
                    m
                }
                None => items.iter().copied().collect(),
            }
        };
        let sides = (0..n_pos)
            .map(|si| Sides {
                bottom: side(&self.w.side_items[2 * si]),
                top: side(&self.w.side_items[2 * si + 1]),
            })
            .collect();
        self.w.side_maps = maps;
        sides
    }

    /// 建组号表（gid_slots、gid_bo）：graph.by_id 的每个键放进散列表，blocksOf 的每个键查一次记下下标
    fn build_gids(&mut self) {
        let by_id = &self.graph.by_id;
        let size = (2 * by_id.len()).next_power_of_two().max(16);
        let mask = size - 1;
        let slots = &mut self.w.gid_slots;
        slots.clear();
        slots.resize(size, 0);
        for (i, k) in by_id.keys().enumerate() {
            let mut j = gid_hash(k) as usize & mask;
            while slots[j] != 0 {
                j = (j + 1) & mask;
            }
            slots[j] = i as u32 + 1;
        }
        let mut bo = std::mem::take(&mut self.w.gid_bo);
        bo.clear();
        bo.resize(by_id.len(), NO);
        for (j, gid) in self.c.blocks_of.keys().enumerate() {
            if let Some(i) = self.gid_index(gid) {
                bo[i] = j as u32;
            }
        }
        self.w.gid_bo = bo;
    }

    /// 组号在 graph.by_id 里的下标（不在就是 None，同 by_id.get_index_of）
    fn gid_index(&self, gid: &str) -> Option<usize> {
        let slots = &self.w.gid_slots;
        let mask = slots.len() - 1;
        let mut j = gid_hash(gid) as usize & mask;
        loop {
            let s = slots[j];
            if s == 0 {
                return None;
            }
            let i = (s - 1) as usize;
            if self
                .graph
                .by_id
                .get_index(i)
                .is_some_and(|(k, _)| same_str(k, gid))
            {
                return Some(i);
            }
            j = (j + 1) & mask;
        }
    }

    /// 组号查好：(by_id 的下标, blocksOf 的下标)，查不到是 NO
    fn resolve(&self, gid: &str) -> (u32, u32) {
        match self.gid_index(gid) {
            Some(i) => (i as u32, self.w.gid_bo[i]),
            None => (NO, NO),
        }
    }

    /// 第 t 种物品的第 slot 个组（0 是生产者，1.. 是消费者）查好的结果
    fn gref(&self, t: usize, slot: usize) -> (u32, u32) {
        self.w.refs[self.w.ref_at[t] as usize + slot]
    }

    /// graph.groupById(gid)（gr 是查好的结果）
    fn group_at(&self, gr: (u32, u32)) -> Option<&'a model::graph::Group> {
        let graph = self.graph;
        if gr.0 == NO {
            return None; // 组号表里没有，by_id 里也没有
        }
        let (_, &g) = graph
            .by_id
            .get_index(gr.0 as usize)
            .expect("组号表里的下标");
        Some(graph.group(g))
    }

    /// blocksOf.get(gid)（gr 是查好的结果，没查到的照原样查）：JS 拿不到时接着读 .length 会抛错
    fn blocks_at(&self, gr: (u32, u32), gid: &str) -> Result<&'r [usize], RouteError> {
        let c = self.c;
        if gr.1 != NO {
            return Ok(c.blocks_of[gr.1 as usize].as_slice());
        }
        c.blocks_of
            .get(gid)
            .map(Vec::as_slice)
            .ok_or_else(|| RouteError::new(format!("blocksOf 里没有组 {gid}")))
    }

    fn pos(&self, p: usize) -> &'r Pos {
        &self.places[p]
    }

    /// 块的组
    fn g(&self, p: usize) -> &'a model::graph::Group {
        self.graph.group(self.places[p].g)
    }

    /// 物品按 flex 从小到大排（同一档保持 graph.items 的先后），逐个排路线
    fn run(&mut self) -> Result<(), RouteError> {
        let graph = self.graph;
        self.build_gids();
        // 每种物品的生产者、消费者先查好组（查不到的到用时再照原样查、照原样报错）
        let mut refs = std::mem::take(&mut self.w.refs);
        refs.clear();
        self.w.ref_at.clear();
        for f in graph.items.values() {
            self.w.ref_at.push(refs.len() as u32);
            refs.push(self.resolve(&f.producer));
            for cn in &f.consumers {
                refs.push(self.resolve(&cn.to));
            }
        }
        self.w.refs = refs;
        let mut flex = std::mem::take(&mut self.w.flex);
        flex.clear();
        for (t, f) in graph.items.values().enumerate() {
            flex.push(self.flex(t, f)?);
        }
        for k in 0..=3u8 {
            for (t, f) in graph.items.values().enumerate() {
                if flex[t] == k {
                    self.item_route(t, f)?;
                }
            }
        }
        self.w.flex = flex;
        Ok(())
    }

    /// 排物品的顺序：只能走某一个通道的先排（0），跨得远的其次（1），能二选一的后排（2），原料最后（3）
    fn flex(&self, t: usize, f: &ItemFlow) -> Result<u8, RouteError> {
        if f.producer == "RAW" {
            return Ok(3);
        }
        // 生产者、消费者所在行的跨度：都在同一行时上下两个通道都行，跨两行时只有中间那个，更远一个也没有
        let mut lo = INF;
        let mut hi = -INF;
        for &p in self.blocks_at(self.gref(t, 0), &f.producer)? {
            let row = self.pos(p).row as f64;
            lo = jsmath::min(lo, row);
            hi = jsmath::max(hi, row);
        }
        for (j, cn) in f.consumers.iter().enumerate() {
            if cn.to == "OUT" {
                continue;
            }
            for &p in self.blocks_at(self.gref(t, 1 + j), &cn.to)? {
                let row = self.pos(p).row as f64;
                lo = jsmath::min(lo, row);
                hi = jsmath::max(hi, row);
            }
        }
        let both = if hi == lo {
            2
        } else if hi - lo == 1.0 {
            1
        } else {
            0
        };
        Ok(match both {
            1 => 0,
            0 => 1,
            _ => 2,
        })
    }

    /// 一种物品：定这条带的几个开关，研究站夹带、整条带、拆成几条带三选一
    fn item_route(&mut self, t: usize, f: &'a ItemFlow) -> Result<(), RouteError> {
        self.item = f.item_id;
        self.name = &f.name;
        self.per_factory = f.per_factory.unwrap_or(f64::NAN);
        self.is_raw = f.producer == "RAW";
        self.s.pile_cap = item_pile_cap(
            self.opt.pile_items.as_deref(),
            self.s.slot,
            self.opt.stack,
            self.opt.sorter_stack,
            f.item_id,
            self.s.pile_all,
        );
        let west_here = self
            .s
            .west_items
            .as_ref()
            .is_some_and(|w| w.contains(&f.item_id.real()));
        self.ends_left = self.s.left_ends || west_here;
        self.free_here = self.s.free_ends && !west_here;
        // 消费者里有生产者自己（组号查好了就比下标，没查到的照原样比字）
        let pr = self.gref(t, 0).0;
        self.self_loop = f.consumers.iter().enumerate().any(|(j, cn)| {
            let cr = self.gref(t, 1 + j).0;
            if pr != NO && cr != NO {
                pr == cr
            } else {
                cn.to == f.producer
            }
        });
        let prod_all: &'r [usize] = if self.is_raw {
            &[]
        } else {
            self.blocks_at(self.gref(t, 0), &f.producer)?
        };
        let mut cons = std::mem::take(&mut self.w.cons);
        cons.clear();
        let mut out_all = 0.0;
        for (j, cn) in f.consumers.iter().enumerate() {
            if cn.to == "OUT" {
                out_all += cn.rate;
                continue;
            }
            let gr = self.gref(t, 1 + j);
            let bs = self.blocks_at(gr, &cn.to)?;
            let g = self
                .group_at(gr)
                .ok_or_else(|| RouteError::new(format!("graph 里没有组 {}", cn.to)))?;
            for &p in bs {
                cons.push(Cons {
                    p,
                    d: cn.rate / g.count,
                });
            }
        }
        if !self.is_raw {
            let pg = self
                .group_at(self.gref(t, 0))
                .ok_or_else(|| RouteError::new(format!("graph 里没有组 {}", f.producer)))?;
            if pg.side_item.map(|s| s.0) == Some(f.item_id.0) {
                self.w.cons = cons;
                return self.route_gaps(prod_all, out_all, pg.count);
            }
        }
        let res = if self.is_raw || f.rate <= self.s.pile_cap + TOL {
            self.route_flow(prod_all, &cons, out_all, f.rate)
        } else {
            (|| {
                for part in self.split_flow(prod_all, &cons, out_all, self.per_factory) {
                    self.route_flow(&part.p, &part.c, part.out, part.rate)?;
                }
                Ok(())
            })()
        };
        self.w.cons = cons;
        res
    }

    // ---------------------------------------------------------------- 挂通道

    /// 这个消费者是最终那几组（吃喷过的料）
    fn to_final(&self, cc: &Cons) -> bool {
        let gid = &self.places[cc.p].gid;
        self.s.spray_to.is_some_and(|s| s.iter().any(|g| g == gid))
    }

    /// near：第 fr 行里和块 p 横向重叠的块（sides 的下标），接在 face_pool 后面
    fn near(&mut self, p: &Pos, fr: i64) {
        if fr >= 0 && (fr as usize) < self.c.r {
            for &q in &self.w.row_pos[fr as usize] {
                let qp = &self.places[q];
                if qp.x0 <= p.x1 && qp.x1 >= p.x0 {
                    self.w.face_pool.push(self.w.side_of[q]);
                }
            }
        }
    }

    /// faceOf：块的两侧表和对面一行里重叠的块，按块号只算一次。返回 sides 的下标
    fn face_of(&mut self, p: usize) -> usize {
        let si = self.w.side_of[p];
        if self.w.faces[si][0] == NO {
            let pos = self.pos(p);
            let row = pos.row as i64;
            let start = self.w.face_pool.len() as u32;
            self.near(pos, row - 1);
            let mid = self.w.face_pool.len() as u32;
            self.near(pos, row + 1);
            self.w.faces[si] = [start, mid, self.w.face_pool.len() as u32];
        }
        si
    }

    /// 两侧表：块 si 的下侧（low）或上侧记上的物品
    fn side_list(&self, si: usize, low: bool) -> &[(ItemKey, Io)] {
        &self.w.side_items[2 * si + usize::from(!low)]
    }

    /// 两侧表里块 si 的下侧（low）或上侧记上这种物品（同 Map.set：记过的改值、位置不变）
    fn side_set(&mut self, si: usize, low: bool, io: Io) {
        let item = self.item;
        let l = &mut self.w.side_items[2 * si + usize::from(!low)];
        match l.iter_mut().find(|e| e.0 == item) {
            Some(e) => e.1 = io,
            None => l.push((item, io)),
        }
    }

    /// colDemand：块 si 挂到下方、上方通道时，这一列附近已经要用的分拣器种数（本侧已接的物品数、对面一行重叠块里最多的物品数取大的），
    /// 两侧一起算
    fn col_demands(&self, si: usize) -> (i32, i32) {
        let [start, mid, end] = self.w.faces[si];
        debug_assert!(start != NO, "faceOf 算过");
        let mut low = self.side_list(si, true).len();
        for &q in &self.w.face_pool[start as usize..mid as usize] {
            low = low.max(self.side_list(q, false).len());
        }
        let mut high = self.side_list(si, false).len();
        for &q in &self.w.face_pool[mid as usize..end as usize] {
            high = high.max(self.side_list(q, true).len());
        }
        (low as i32, high as i32)
    }

    /// 通道 k 里已排下的地面段有几段落在 [lo − 1, hi + 1] 里
    fn load_of(&self, k: usize, lo: f64, hi: f64) -> i32 {
        let segs = &self.w.ch_segs[k];
        let hi = hi + 1.0;
        let lo = lo - 1.0;
        let mut load = 0;
        for &(a, b) in segs {
            load += i32::from(a <= hi && b >= lo);
        }
        load
    }

    /// pushCenters：块 p 每台工厂的中间那列（中心 + tap）各记一个事件
    fn push_centers(&mut self, p: usize, val: f64) {
        let cs = &self.places[p].centers;
        let tap = self.g(p).tap;
        self.w.ex.extend(cs.iter().map(|&x| x + tap));
        self.w.ev.extend(std::iter::repeat_n(val, cs.len()));
    }

    /// 访问池里的下一格（成员清空，取放事件从 e0 起、先是空的），返回下标
    fn new_visit(&mut self, ch: usize, key: usize, e0: usize, tmin: f64, tmax: f64) -> usize {
        let n = self.n_visits;
        self.n_visits += 1;
        if n == self.w.visits.len() {
            self.w.visits.push(Visit::default());
        }
        let v = &mut self.w.visits[n];
        v.ch = ch;
        v.key = key;
        v.p.clear();
        v.c.clear();
        v.e0 = e0;
        v.e1 = e0;
        v.s = None;
        v.tmin = tmin;
        v.tmax = tmax;
        v.total = 0.0;
        v.cuts.clear();
        v.cuts_done = false;
        n
    }

    /// makeVisit：访问 src 里 fp 留下的生产者、fc 留下的消费者（先后不变）成一个新访问，取放事件按生产者、消费者的先后
    fn make_visit(
        &mut self,
        ch: usize,
        src: usize,
        fp: impl Fn(&Self, usize) -> bool,
        fc: impl Fn(&Self, &Cons) -> bool,
    ) -> usize {
        let e0 = self.w.ex.len();
        let v = self.new_visit(ch, ch, e0, INF, -INF);
        let mut tmin = INF;
        let mut tmax = -INF;
        for t in 0..self.w.visits[src].p.len() {
            let p = self.w.visits[src].p[t];
            if !fp(self, p) {
                continue;
            }
            self.w.visits[v].p.push(p);
            self.push_centers(p, self.per_factory);
            tmin = jsmath::min(tmin, self.places[p].tmin);
            tmax = jsmath::max(tmax, self.places[p].tmax);
        }
        for t in 0..self.w.visits[src].c.len() {
            let cc = self.w.visits[src].c[t];
            if !fc(self, &cc) {
                continue;
            }
            self.w.visits[v].c.push(cc);
            self.push_centers(cc.p, -cc.d);
            tmin = jsmath::min(tmin, self.places[cc.p].tmin);
            tmax = jsmath::max(tmax, self.places[cc.p].tmax);
        }
        let e1 = self.w.ex.len();
        let nv = &mut self.w.visits[v];
        nv.e1 = e1;
        nv.tmin = tmin;
        nv.tmax = tmax;
        v
    }

    /// sideApart：访问里上下两行都有块，且整段比两行里横向范围短的那一行长出 SIDE_SPLIT 格以上
    fn side_apart(&self, vi: usize) -> bool {
        let v = &self.w.visits[vi];
        let (mut b_lo, mut b_hi, mut a_lo, mut a_hi) = (INF, -INF, INF, -INF);
        let all = v.p.iter().copied().chain(v.c.iter().map(|c| c.p));
        for p in all {
            let p = self.pos(p);
            if p.row as usize != v.ch {
                b_lo = jsmath::min(b_lo, p.tmin);
                b_hi = jsmath::max(b_hi, p.tmax);
            } else {
                a_lo = jsmath::min(a_lo, p.tmin);
                a_hi = jsmath::max(a_hi, p.tmax);
            }
        }
        if b_lo == INF || a_lo == INF {
            return false;
        }
        jsmath::max(a_hi, b_hi) - jsmath::min(a_lo, b_lo) - jsmath::min(a_hi - a_lo, b_hi - b_lo)
            >= SIDE_SPLIT
    }

    /// sideHalf：访问 v 里下方那行（lower）或上方那行接的生产者、消费者，先后不变
    fn side_half(&mut self, vi: usize, lower: bool) -> usize {
        let ch = self.w.visits[vi].ch;
        self.make_visit(
            ch,
            vi,
            |r, p| (r.places[p].row as usize != ch) == lower,
            |r, c| (r.places[c.p].row as usize != ch) == lower,
        )
    }

    /// routeFlow：一条带（一种物品的一组生产者和消费者）：挂通道、定访问顺序和流向、落实成段和高架段
    fn route_flow(
        &mut self,
        prod_blocks: &[usize],
        cons: &[Cons],
        out: f64,
        r: f64,
    ) -> Result<(), RouteError> {
        self.out_rate = out;
        self.rate = r;
        // 这条带喷不喷：要喷的物品、而且这条带上有最终那几组取料
        self.spray_here = false;
        if self
            .s
            .spray_items
            .as_ref()
            .is_some_and(|s| s.contains(&self.item.base()))
        {
            for cc in cons {
                if self.to_final(cc) {
                    self.spray_here = true;
                }
            }
        }
        self.leg_spray = self.spray_here && self.opt.spray_on_legs != Some(false);
        self.w.ex.clear();
        self.w.ev.clear();
        self.w.sx.clear();
        self.w.sv.clear();
        self.n_visits = 0;
        let mut tv = std::mem::take(&mut self.w.tv);
        tv.clear();
        self.attach(prod_blocks, cons, &mut tv);
        // 原料：默认每个通道各开一个入口；产物：一条带串起所有通道
        let res = if self.is_raw {
            let mut rb = std::mem::take(&mut self.w.raw);
            let res = self.chain_raw(&tv, &mut rb);
            self.w.raw = rb;
            res
        } else {
            self.w.vis.clear();
            self.w.vis.extend_from_slice(&tv);
            if self.plan_chain() {
                let best = std::mem::take(&mut self.w.plan);
                self.commit_chain(&best);
                self.w.plan = best;
                Ok(())
            } else {
                Err(RouteError::new(
                    "planChain 没有方案（JS 在 commitChain 读 null 抛错）",
                ))
            }
        };
        self.w.tv = tv;
        res
    }

    /// routeFlow 的第 1 步：每个块挂到上方或下方通道，贪心集合覆盖，让一种物品经过的通道尽量少。挂好的访问按先后记进 tv
    fn attach(&mut self, prod_blocks: &[usize], cons: &[Cons], tv: &mut Vec<usize>) {
        let mut a = std::mem::take(&mut self.w.attach);
        let n_p = prod_blocks.len();
        let n = n_p + cons.len();
        a.eb.clear();
        a.eb.extend_from_slice(prod_blocks);
        a.eb.extend(cons.iter().map(|c| c.p));
        a.ef.clear();
        for i in 0..n {
            let si = self.face_of(a.eb[i]);
            a.ef.push(si);
        }
        a.left.clear();
        a.left.extend(0..n);
        // dem、sel、s_* 只管够长：用到的格每一轮都先写后读
        grow(&mut a.dem, 2 * n, 0);
        grow(&mut a.sel, n, 0);
        let big_r = self.c.r;
        // 这条带的块能挂的通道都在 kLo..kHi 里
        let mut k_lo = big_r;
        let mut k_hi = 0;
        for &p in &a.eb {
            let row = self.pos(p).row as usize;
            if row < k_lo {
                k_lo = row;
            }
            let top = if self.g(p).no_top == Some(true) {
                row
            } else {
                row + 1
            };
            if top > k_hi {
                k_hi = top;
            }
        }
        grow(&mut a.s_n, big_r + 1, 0);
        grow(&mut a.s_prod, big_r + 1, 0);
        grow(&mut a.s_lo, big_r + 1, 0.0);
        grow(&mut a.s_hi, big_r + 1, 0.0);
        grow(&mut a.s_cols, big_r + 1, 0.0);
        while !a.left.is_empty() {
            // 每个通道：能覆盖几个块、其中几个生产者、横向范围，以及挂过来会挤爆几处分拣器列
            for k in k_lo..=k_hi {
                a.s_n[k] = 0;
                a.s_prod[k] = 0;
                a.s_lo[k] = INF;
                a.s_hi[k] = -INF;
                a.s_cols[k] = 0.0;
            }
            for &i in &a.left {
                let p = a.eb[i];
                let pos = self.pos(p);
                let g = self.g(p);
                let r = pos.row as usize;
                let no_top = g.no_top == Some(true);
                let top = if no_top { r } else { r + 1 };
                for ch in r..=top {
                    a.s_n[ch] += 1;
                    if i < n_p {
                        a.s_prod[ch] += 1;
                    }
                    a.s_lo[ch] = jsmath::min(a.s_lo[ch], pos.tmin);
                    a.s_hi[ch] = jsmath::max(a.s_hi[ch], pos.tmax);
                }
                (a.dem[2 * i], a.dem[2 * i + 1]) = self.col_demands(a.ef[i]);
                a.s_cols[r] += jsmath::max(0.0, a.dem[2 * i] as f64 + 1.0 - g.col_cap);
                if !no_top {
                    a.s_cols[r + 1] += jsmath::max(0.0, a.dem[2 * i + 1] as f64 + 1.0 - g.col_cap);
                }
            }
            // 覆盖得多的通道优先；一样多时先挑分拣器列更宽裕的，再挑已有地面段更少的、有生产者的，最后挑通道号大的
            let mut ch: i64 = -1;
            let mut pv = 0.0;
            let mut pc = 0.0;
            let mut pl: i32 = -1;
            let mut pp = 0;
            for k in k_lo..=k_hi {
                if a.s_n[k] == 0 {
                    continue;
                }
                let cols = a.s_cols[k];
                // 会挤爆分拣器列的挂法，宁可多经过一个通道：每挤爆一处按少覆盖两个块算
                let sv = a.s_n[k] as f64 - 2.0 * cols;
                let mut load = -1;
                let better = if ch < 0 || sv > pv {
                    true
                } else if sv != pv {
                    false
                } else if cols != pc {
                    cols < pc
                } else {
                    let cu = ch as usize;
                    if pl < 0 {
                        pl = self.load_of(cu, a.s_lo[cu], a.s_hi[cu]);
                    }
                    load = self.load_of(k, a.s_lo[k], a.s_hi[k]);
                    load < pl
                        || (load == pl
                            && (a.s_prod[k] > pp || (a.s_prod[k] == pp && k as i64 > ch)))
                };
                if better {
                    ch = k as i64;
                    pv = sv;
                    pc = cols;
                    pl = load;
                    pp = a.s_prod[k];
                }
            }
            let ch = ch as usize;
            // 这个块挂过来会挤爆分拣器列、而另一侧还有余地时，先不挂，留给下一轮（一个都挂不上时就不挑了）
            let mut n_fit = 0;
            for (t, &i) in a.left.iter().enumerate() {
                let p = a.eb[i];
                let row = self.pos(p).row as usize;
                let g = self.g(p);
                let no_top = g.no_top == Some(true);
                if !(row == ch || (row + 1 == ch && !no_top)) {
                    a.sel[t] = 0;
                    continue;
                }
                let low = row == ch;
                let other = if low { row + 1 } else { row };
                let (here, there) = if low {
                    (a.dem[2 * i], a.dem[2 * i + 1])
                } else {
                    (a.dem[2 * i + 1], a.dem[2 * i])
                };
                let fit = no_top
                    || !(here as f64 + 1.0 > g.col_cap
                        && there as f64 + 1.0 <= g.col_cap
                        && a.s_n[other] != 0);
                a.sel[t] = if fit { 2 } else { 1 };
                if fit {
                    n_fit += 1;
                }
            }
            let need = if n_fit > 0 { 2 } else { 1 };
            let e0 = self.w.ex.len();
            // 挂上的块直接记进这个访问（建访问之前不会有别的访问）
            let v = self.new_visit(ch, ch, e0, INF, -INF);
            let mut tmin = INF;
            let mut tmax = -INF;
            a.rest.clear();
            for (t, &i) in a.left.iter().enumerate() {
                if a.sel[t] < need {
                    a.rest.push(i);
                    continue;
                }
                let p = a.eb[i];
                let prod = i < n_p;
                let pos = self.pos(p);
                // 立刻记上，后面的块据此判断列是否够用
                self.side_set(
                    a.ef[i],
                    ch == pos.row as usize,
                    if prod { Io::Out } else { Io::In },
                );
                if prod {
                    self.w.visits[v].p.push(p);
                    self.push_centers(p, self.per_factory);
                } else {
                    let cc = cons[i - n_p];
                    self.w.visits[v].c.push(cc);
                    self.push_centers(p, -cc.d);
                }
                tmin = jsmath::min(tmin, pos.tmin);
                tmax = jsmath::max(tmax, pos.tmax);
            }
            std::mem::swap(&mut a.left, &mut a.rest);
            let e1 = self.w.ex.len();
            let nv = &mut self.w.visits[v];
            nv.e1 = e1;
            nv.tmin = tmin;
            nv.tmax = tmax;
            // 喷增产剂时一个访问里生产者、消费者不能交错：拆成先 P 后 C 两个访问；别的消费者和最终那几组也不能交错，再拆
            let (vp_n, vc_n) = (self.w.visits[v].p.len(), self.w.visits[v].c.len());
            if self.spray_here && vc_n > 0 {
                let mut n_f = 0;
                if self.s.spray_to.is_some() {
                    for t in 0..vc_n {
                        if self.to_final(&self.w.visits[v].c[t]) {
                            n_f += 1;
                        }
                    }
                }
                let mix_c = self.s.spray_to.is_some() && n_f > 0 && n_f < vc_n;
                if (!self.is_raw && vp_n > 0) || mix_c {
                    if vp_n > 0 {
                        tv.push(self.make_visit(ch, v, |_, _| true, |_, _| false));
                    }
                    if mix_c {
                        tv.push(self.make_visit(ch, v, |_, _| false, |r, cc| !r.to_final(cc)));
                        tv.push(self.make_visit(ch, v, |_, _| false, |r, cc| r.to_final(cc)));
                    } else {
                        tv.push(self.make_visit(ch, v, |_, _| false, |_, _| true));
                    }
                } else {
                    tv.push(v);
                }
            } else if self.opt.side_split
                && !(self.is_raw
                    && (self.opt.station_holes == Some(true) || self.opt.station.is_some()))
                && self.side_apart(v)
            {
                // 按侧拆段：下方那行接的一段、上方那行接的一段，中间走高架（接物流站时原料不拆：站口会不够用）
                tv.push(self.side_half(v, true));
                tv.push(self.side_half(v, false));
            } else {
                tv.push(v);
            }
        }
        self.w.attach = a;
    }

    /// 原料带：一个通道里原料需求超过单条带运力时按位置切成几段，各开一个入口；能串通道时串与不串都试算，取便宜的
    fn chain_raw(&mut self, tv: &[usize], rb: &mut RawBufs) -> Result<(), RouteError> {
        let piled = self.s.pile_raw.is_some_and(|s| s.contains(&self.item));
        let cap = if piled {
            self.s.pile_cap
        } else {
            self.s.raw_cap
        };
        rb.units.clear();
        rb.fresh.clear(); // 切出来的单元：tmin、tmax 最后再算
        for &vi in tv {
            let mut total = 0.0;
            for cc in &self.w.visits[vi].c {
                total += cc.d * self.places[cc.p].n;
            }
            if total <= cap + TOL {
                self.w.visits[vi].total = total;
                rb.units.push(vi);
                continue;
            }
            rb.by_x.clear();
            rb.by_x.extend_from_slice(&self.w.visits[vi].c);
            rb.by_x
                .sort_by(|p, q| by_num(self.places[p.p].tmin - self.places[q.p].tmin));
            let (ch, key) = (self.w.visits[vi].ch, self.w.visits[vi].key);
            let mut cur: Option<usize> = None;
            for &cc in &rb.by_x {
                let need = cc.d * self.places[cc.p].n;
                let start = match cur {
                    None => true,
                    Some(u) => self.w.visits[u].total + need > cap + TOL,
                };
                if start {
                    let e = self.w.ex.len();
                    let u = self.new_visit(ch, key, e, f64::NAN, f64::NAN);
                    rb.units.push(u);
                    rb.fresh.push(u);
                    cur = Some(u);
                }
                let u = cur.expect("刚建好");
                self.w.visits[u].c.push(cc);
                self.w.visits[u].total += need;
                self.push_centers(cc.p, -cc.d);
                self.w.visits[u].e1 = self.w.ex.len();
            }
        }
        for &u in &rb.fresh {
            let v = &self.w.visits[u];
            // Math.min(...)、Math.max(...)
            let tmin =
                v.c.iter()
                    .fold(INF, |m, c| jsmath::min(m, self.places[c.p].tmin));
            let tmax =
                v.c.iter()
                    .fold(-INF, |m, c| jsmath::max(m, self.places[c.p].tmax));
            self.w.visits[u].tmin = tmin;
            self.w.visits[u].tmax = tmax;
        }
        // 串通道（rawChain > 1）：同一种原料的一条带依次经过相邻的几个通道，入口就少了。串与不串都先试算一遍，取便宜的。
        // 每组的单元是 gunits 的一段：先是一个单元一组（前 n 个），串起来的按通道、位置排好接在后面
        self.n_tried = 0;
        let n_units = rb.units.len();
        rb.gunits.clear();
        rb.gunits.extend_from_slice(&rb.units);
        rb.groups.clear();
        rb.groups.extend((0..n_units).map(|j| RawGroup {
            id: j,
            u0: j,
            u1: j + 1,
        }));
        // 别的块送来的（piled）：不限几个通道、不比代价，能串就串
        if (piled || self.opt.raw_chain > 1.0) && n_units > 1 {
            let base = n_units;
            rb.gunits.extend_from_slice(&rb.units);
            rb.gunits[base..].sort_by(|&a, &b| {
                let (va, vb) = (&self.w.visits[a], &self.w.visits[b]);
                by_num(va.ch as f64 - vb.ch as f64).then_with(|| by_num(va.tmin - vb.tmin))
            });
            rb.merged.clear();
            let mut g0 = 0;
            let mut tot = 0.0;
            for i in 0..n_units {
                let u = rb.gunits[base + i];
                if i == 0
                    || (!piled && (i - g0) as f64 >= self.opt.raw_chain)
                    || tot + self.w.visits[u].total > cap + TOL
                    || (self.spray_here && self.rank_of(u) != self.rank_of(rb.gunits[base + g0]))
                {
                    if i > 0 {
                        rb.merged.push(RawGroup {
                            id: n_units + rb.merged.len(),
                            u0: base + g0,
                            u1: base + i,
                        });
                    }
                    g0 = i;
                    tot = 0.0;
                }
                tot += self.w.visits[u].total;
            }
            rb.merged.push(RawGroup {
                id: n_units + rb.merged.len(),
                u0: base + g0,
                u1: base + n_units,
            });
            if rb.merged.len() < n_units
                && (piled
                    || self.price(&rb.merged, &rb.gunits)? < self.price(&rb.groups, &rb.gunits)?)
            {
                std::mem::swap(&mut rb.groups, &mut rb.merged);
            }
        }
        // 几条带时都从同一边进：左右各试算一遍取便宜的那边（接物流站时不限；开侧边总线时一律从右边进）
        if (self.opt.same_side || self.opt.group_ports)
            && rb.groups.len() > 1
            && !self.c.side
            && !self.s.free_ends
        {
            if self.opt.group_ports {
                self.raw_side = 1;
            } else {
                let mut best: Option<(i32, f64)> = None;
                for sd in [-1, 1] {
                    self.raw_side = sd;
                    let mut cost = 0.0;
                    for &g in &rb.groups {
                        let j = self.plan(g, &rb.gunits)?;
                        cost += self.w.tried[j].plan.cost;
                    }
                    if best.is_none_or(|b| cost < b.1 - TOL) {
                        best = Some((sd, cost));
                    }
                }
                self.raw_side = best.expect("试过两边").0;
            }
        }
        let res = (|| {
            for &g in &rb.groups {
                let j = self.plan(g, &rb.gunits)?;
                let p = std::mem::take(&mut self.w.tried[j].plan);
                self.commit_chain(&p);
                self.w.tried[j].plan = p;
            }
            Ok(())
        })();
        self.raw_side = 0;
        res
    }

    /// 原料带试算过的方案：之后没调过 addLoad 就和重算的一样，直接用（按组和 rawSide 找）。返回 tried 的下标
    fn plan(&mut self, g: RawGroup, gunits: &[usize]) -> Result<usize, RouteError> {
        let j = self.w.tried[..self.n_tried]
            .iter()
            .position(|t| t.group == g.id && t.side == self.raw_side);
        if let Some(j) = j {
            if self.w.tried[j].ver == self.load_ver {
                return Ok(j);
            }
        }
        self.w.vis.clear();
        self.w.vis.extend_from_slice(&gunits[g.u0..g.u1]);
        if !self.plan_chain() {
            return Err(RouteError::new(
                "planChain 没有方案（JS 读 null 的 cost 抛错）",
            ));
        }
        let j = match j {
            Some(j) => j,
            None => {
                let j = self.n_tried;
                self.n_tried += 1;
                if j == self.w.tried.len() {
                    self.w.tried.push(Tried::default());
                }
                let t = &mut self.w.tried[j];
                t.group = g.id;
                t.side = self.raw_side;
                j
            }
        };
        self.w.tried[j].ver = self.load_ver;
        // 方案换进去（换出来的那份留着下次 planChain 写）
        std::mem::swap(&mut self.w.tried[j].plan, &mut self.w.plan);
        Ok(j)
    }

    /// 几组原料带试算的代价合计，每组再加一个入口
    fn price(&mut self, gs: &[RawGroup], gunits: &[usize]) -> Result<f64, RouteError> {
        let mut a = 0.0;
        for &g in gs {
            let j = self.plan(g, gunits)?;
            a = a + self.w.tried[j].plan.cost + self.opt.entry_weight;
        }
        Ok(a)
    }

    // ---------------------------------------------------------------- 拆带

    /// splitFlow：产物流量超过一条带的运力时按位置把生产者分成几组，每组一条带，消费者就近挂到还有余量的那一组，成品出口分到有富余的组
    fn split_flow(&self, prods: &[usize], cons: &[Cons], out: f64, per: f64) -> Vec<FlowPart> {
        let pl = self.places;
        let pile_cap = self.s.pile_cap;
        let sum = prods.iter().fold(0.0, |a, &p| a + pl[p].n * per);
        let item = &self.graph.items[&self.item];
        let lanes = item
            .lane_plan
            .as_ref()
            .filter(|_| item.lane_cap == Some(pile_cap));
        let k = jsmath::max(
            ((sum - TOL) / pile_cap).ceil(),
            lanes.map_or(0, Vec::len) as f64,
        );
        let total = sum;
        let mut sorted = prods.to_vec();
        sorted.sort_by(|&a, &b| {
            by_num(pl[a].row as f64 - pl[b].row as f64).then_with(|| by_num(pl[a].x0 - pl[b].x0))
        });
        let mut bins: Vec<Bin> = Vec::new();
        for &p in &sorted {
            let o = pl[p].n * per;
            let start = match bins.last() {
                None => true,
                Some(cur) => {
                    !cur.p.is_empty()
                        && (cur.prod + o > pile_cap + TOL
                            || (cur.prod >= total / k - TOL && (bins.len() as f64) < k))
                }
            };
            if start {
                bins.push(Bin::default());
            }
            let cur = bins.last_mut().expect("刚放进去");
            cur.p.push(p);
            cur.prod += o;
        }
        // 同一次分带里，生产块的位置和每个终点的用量不随切点改变。
        let rows: Vec<_> = bins
            .iter()
            .map(|b| b.p.iter().fold(0.0, |a, &p| a + pl[p].row as f64) / b.p.len() as f64)
            .collect();
        let mut cs = cons.to_vec();
        cs.sort_by(|a, b| by_num(b.d * pl[b.p].n - a.d * pl[a.p].n));
        for cc in &cs {
            let dem = cc.d * pl[cc.p].n;
            let row = pl[cc.p].row as f64;
            let mut near = None;
            let mut spare = 0;
            let mut distance = INF;
            for (j, bin) in bins.iter().enumerate() {
                if bin.need + dem <= bin.prod + TOL {
                    let d = (rows[j] - row).abs();
                    if d < distance {
                        near = Some(j);
                        distance = d;
                    }
                } else if near.is_none()
                    && bin.prod - bin.need > bins[spare].prod - bins[spare].need
                {
                    spare = j;
                }
            }
            let m = near.unwrap_or(spare);
            bins[m].c.push(*cc);
            bins[m].need += dem;
        }
        // 精确分带：按块分带凑不齐时，换生产者的切法、消费者的分法再找一遍
        if self.opt.exact_split && bins.iter().any(|b| b.need > b.prod + TOL) {
            let gap0 = bins
                .iter()
                .fold(0.0, |a, b| a + jsmath::max(0.0, b.need - b.prod));
            if let Some((better, gap)) = self.exact_bins(&sorted, &cs, per, k) {
                if gap < gap0 - TOL {
                    bins = better;
                }
            }
        }
        if out != 0.0 {
            let mut left = out;
            let mut order: Vec<usize> = (0..bins.len()).collect();
            order.sort_by(|&x, &y| {
                by_num(bins[y].prod - bins[y].need - (bins[x].prod - bins[x].need))
            });
            for &b in &order {
                bins[b].out = jsmath::min(left, jsmath::max(0.0, bins[b].prod - bins[b].need));
                left -= bins[b].out;
            }
            if left > TOL {
                bins[0].out += left;
            }
        }
        bins.into_iter()
            .map(|b| FlowPart {
                p: b.p,
                c: b.c,
                out: b.out,
                rate: b.prod,
            })
            .collect()
    }

    /// exactBins：生产者按位置排好切成连续的 k 段，切点在等分点附近各试前后两块；每种切法把消费者分进各条带再挪一个、换两个压缺口，
    /// 取缺口最小的切法（一样时离得近的）。返回各条带和缺口
    fn exact_bins(&self, ps: &[usize], cs: &[Cons], per: f64, kf: f64) -> Option<(Vec<Bin>, f64)> {
        let pl = self.places;
        let m = ps.len();
        if (m as f64) < kf || kf > 16.0 {
            return None;
        }
        // k 是正整数（拆带时总量超过一条带的运力）；别的（NaN 这种）JS 会在后面抛错
        if !(kf.is_finite() && kf >= 1.0) {
            return None;
        }
        let k = kf as usize;
        let mut pre = vec![0.0];
        for &p in ps {
            let x = pl[p].n * per;
            let last = *pre.last().expect("有 0");
            pre.push(last + x);
        }
        let total = pre[m];
        // 每个切点的候选：前缀和跨过 j·total/k 的位置前后两块
        let mut opts: Vec<Vec<usize>> = Vec::new();
        for j in 1..k {
            let mut at = 1;
            while at < m && pre[at] < (j as f64 * total) / kf {
                at += 1;
            }
            let mut list = Vec::new();
            for d in -2i64..=2 {
                let a = at as i64 + d;
                if a >= 1 && a < m as i64 {
                    list.push(a as usize);
                }
            }
            opts.push(list);
        }
        let dem: Vec<f64> = cs.iter().map(|c| c.d * pl[c.p].n).collect();
        let mut best: Option<ExactBest> = None;
        let mut cuts_now: Vec<usize> = Vec::new();
        let env = ExactEnv {
            pl,
            ps,
            cs,
            sums: std::cell::OnceCell::new(),
            dem: &dem,
            pre: &pre,
            opts: &opts,
            m,
            k,
            pile_cap: self.s.pile_cap,
        };
        // 和 layout/belts.js 一样，每步最多试 512 个切点。
        let mut budget = 512;
        env.rec(0, 0, &mut cuts_now, &mut best, &mut budget);
        let best = best?;
        let mut bins: Vec<Bin> = (0..k)
            .map(|j| Bin {
                p: ps[best.bounds[j]..best.bounds[j + 1]].to_vec(),
                c: Vec::new(),
                prod: best.prod[j],
                need: 0.0,
                out: 0.0,
            })
            .collect();
        for i in 0..cs.len() {
            bins[best.at[i]].c.push(cs[i]);
            bins[best.at[i]].need += dem[i];
        }
        Some((bins, best.gap))
    }

    // ---------------------------------------------------------------- 访问顺序与流向

    /// 访问排在第几档：0 有生产者，1 别的消费者（这条带要喷时），2 其余的消费者
    fn rank_of(&self, vi: usize) -> u8 {
        let v = &self.w.visits[vi];
        if !v.p.is_empty() {
            0
        } else if self.spray_here && !v.c.iter().all(|cc| self.to_final(cc)) {
            1
        } else {
            2
        }
    }

    /// 访问多于 4 个时不全排列，只试两种：按档，同一档按通道号从小到大或从大到小
    fn big_orders(&self) -> Vec<Vec<usize>> {
        let vs = &self.w.vis;
        let ranks: Vec<u8> = vs.iter().map(|&v| self.rank_of(v)).collect();
        [1.0, -1.0]
            .iter()
            .map(|&dir: &f64| {
                let mut idx: Vec<usize> = (0..vs.len()).collect();
                idx.sort_by(|&i, &j| {
                    ranks[i].cmp(&ranks[j]).then_with(|| {
                        by_num(
                            dir * (self.w.visits[vs[i]].ch as f64 - self.w.visits[vs[j]].ch as f64),
                        )
                    })
                });
                idx
            })
            .collect()
    }

    /// cutsOf：劈开第一段的位置（记在访问的 cuts）：生产者分拣器所在的各列（去重、从小到大），去掉最左一列；每个访问只算一次
    fn ensure_cuts(&mut self, vi: usize) {
        if self.w.visits[vi].cuts_done {
            return;
        }
        let mut xs = std::mem::take(&mut self.w.xs);
        xs.clear();
        for &p in &self.w.visits[vi].p {
            let tap = self.g(p).tap;
            for &x in &self.places[p].centers {
                xs.push(x + tap);
            }
        }
        xs.sort_by(f64::total_cmp);
        self.ensure_sorted(vi);
        let v = &mut self.w.visits[vi];
        let n = v.e1 - v.e0;
        let s = v.s.expect("刚排过");
        let (sx, sv) = (&self.w.sx[s..s + 2 * n], &self.w.sv[s..s + 2 * n]);
        v.cuts.clear();
        for i in 1..xs.len() {
            let m = xs[i];
            if m == xs[i - 1] || m == xs[0] {
                continue;
            }
            // 各半仍按自己的流向逐个加，不能用总量减另一边，会改变浮点舍入。
            let mut cut = HeadCut {
                x: m,
                left: 0.0,
                right: 0.0,
                worst: 0.0,
            };
            for (&x, &delta) in sx[n..].iter().zip(&sv[n..]) {
                if x < m {
                    cut.left += delta;
                    cut.worst = jsmath::min(cut.worst, cut.left);
                }
            }
            for (&x, &delta) in sx[..n].iter().zip(&sv[..n]) {
                if x >= m {
                    cut.right += delta;
                    cut.worst = jsmath::min(cut.worst, cut.right);
                }
            }
            v.cuts.push(cut);
        }
        v.cuts_done = true;
        self.w.xs = xs;
    }

    /// sortEv：访问的取放事件按流向排好（每个访问只排一次）：向右流 x 从小到大、同一列先放后取；向左流把向右流的按 x 分组倒过来
    fn ensure_sorted(&mut self, vi: usize) {
        if self.w.visits[vi].s.is_some() {
            return;
        }
        let (e0, e1) = (self.w.visits[vi].e0, self.w.visits[vi].e1);
        let n = e1 - e0;
        let s = self.w.sx.len();
        self.w.visits[vi].s = Some(s);
        let (sx, sv) = (&mut self.w.sx, &mut self.w.sv);
        sx.extend_from_slice(&self.w.ex[e0..e1]);
        sv.extend_from_slice(&self.w.ev[e0..e1]);
        // 插入排序（就地）
        for t in 1..n {
            let x = sx[s + t];
            let val = sv[s + t];
            let mut j = s + t; // 要放的位置（JS 的 j + 1）
            while j > s && (sx[j - 1] > x || (sx[j - 1] == x && sv[j - 1] < val)) {
                sx[j] = sx[j - 1];
                sv[j] = sv[j - 1];
                j -= 1;
            }
            sx[j] = x;
            sv[j] = val;
        }
        let mut i = s + n;
        while i > s {
            let mut j = i - 1;
            while j > s && sx[j - 1] == sx[i - 1] {
                j -= 1;
            }
            for t in j..i {
                let (x, v) = (sx[t], sv[t]);
                sx.push(x);
                sv.push(v);
            }
            i = j;
        }
    }

    /// segOf：第 j 个访问排在第 i 个、流向 back 时的段（各种顺序、各种流向组合共用一份）。返回下标 at = (j·k + i)·2 + back：
    /// 段的两端是 ga[at]、gb[at]，gh[at] 第 0 位是喷涂机的空当被站列截短了、第 1 位 legIn、第 2 位 edgeIn
    fn seg_of(&mut self, j: usize, i: usize, back: usize) -> usize {
        let at = (j * self.vk + i) * 2 + back;
        if self.w.gd[at] {
            return at;
        }
        self.w.gd[at] = true;
        let vi = self.w.vis[j];
        let (tmin, tmax) = (self.w.visits[vi].tmin, self.w.visits[vi].tmax);
        let side = self.c.side;
        let d = if back == 1 { -1.0 } else { 1.0 };
        let entry = self.is_raw || i > 0;
        let exit = i + 1 < self.vk || self.out_rate > 0.0;
        let mut a = tmin;
        let mut b = tmax;
        // 喷涂机的空当：原料在入口那头、中间产物在最后一个生产访问的段尾，各多留 SPRAY_GAP 格直带；中间产物骑高架时段尾不留
        let mut g_in = if self.raw_spray && i == 0 && !self.s.off_in {
            SPRAY_GAP
        } else {
            0.0
        };
        let g_out = if i as i64 == self.gap_at && !self.leg_spray {
            SPRAY_GAP
        } else {
            0.0
        };
        // 原料的喷涂机骑在入口那截高架上（legIn）或入口往外接出的几节上（edgeIn）
        let mut win = 0;
        if g_in != 0.0 && self.leg_spray && !self.s.free_ends {
            let head = if d > 0.0 {
                if side {
                    jsmath::max(tmin - 1.0, STATION_COLS - 1.0)
                } else {
                    tmin - 1.0
                }
            } else {
                tmax + 1.0
            };
            if (head - self.c.entry_col(d)).abs() - 1.0 >= LEG_WINDOW {
                g_in = 0.0;
                win = 2;
            } else if !side {
                g_in = 0.0;
                win = 4;
            }
        }
        if entry {
            if d > 0.0 {
                a -= 1.0 + g_in;
            } else {
                b += 1.0 + g_in;
            }
        }
        if exit {
            if d > 0.0 {
                b += 1.0 + g_out;
            } else {
                a -= 1.0 + g_out;
            }
        }
        // 物流站靠左侧时段不许伸进站列；被截短的空当骑不了喷涂机，按走不通重罚
        let mut short = 0;
        if side && a < STATION_COLS - 1.0 {
            a = STATION_COLS - 1.0;
            if (if d > 0.0 { g_in } else { g_out }) != 0.0 && tmin - a < 1.0 + SPRAY_GAP {
                short = 1;
            }
        }
        if !self.raw_skip {
            self.ensure_sorted(vi);
        }
        self.w.ga[at] = a;
        self.w.gb[at] = b;
        self.w.gh[at] = short | win;
        at
    }

    /// column：两段之间的竖直列（c.bestColumn）。出段、进段的方向把可用的范围夹空了时不用扫列也知道是 null；
    /// 同样的参数在下一次 addLoad 之前记下来
    #[allow(clippy::too_many_arguments)]
    fn column(
        &mut self,
        xs: f64,
        d0: f64,
        xd: f64,
        d1: f64,
        c1: f64,
        c2: f64,
        g0min: f64,
    ) -> Option<Column> {
        let mut lo = self.c.x_l;
        let mut hi = self.c.x_r + 1.0;
        if d0 > 0.0 {
            lo = jsmath::max(lo, xs + g0min);
        } else if d0 < 0.0 {
            hi = jsmath::min(hi, xs - g0min);
        } else {
            return None;
        }
        if d1 > 0.0 {
            hi = jsmath::min(hi, xd - 1.0);
        } else if d1 < 0.0 {
            lo = jsmath::max(lo, xd + 1.0);
        } else {
            return None;
        }
        if lo > hi {
            return None;
        }
        let key = [
            xs.to_bits(),
            d0.to_bits(),
            xd.to_bits(),
            d1.to_bits(),
            c1.to_bits(),
            c2.to_bits(),
            g0min.to_bits(),
        ];
        let mut h: u64 = 0;
        for k in key {
            h = (h ^ k).wrapping_mul(0x9e37_79b9_7f4a_7c15);
        }
        let slot = (h >> 54) as usize;
        let e = self.w.col_memo[slot];
        if e.gen == self.w.col_gen && e.key == key {
            return e.val;
        }
        let r = self.cols.best_column(xs, d0, xd, d1, c1, c2, g0min);
        self.w.col_memo[slot] = ColSlot {
            gen: self.w.col_gen,
            key,
            val: r,
        };
        r
    }

    /// addLoad 之后记下的竖直列都作废
    fn add_load(&mut self, x: f64, c1: f64, c2: f64) {
        self.cols.add_load(x, c1, c2);
        self.w.col_gen += 1;
        self.load_ver += 1;
    }

    /// planChain：访问是 w.vis（原料带是一组单元，产物带是这条带的全部访问）。枚举顺序和流向，取供给缺口最小、带子最短的方案，
    /// 写进 w.plan；没有方案时返回 false（JS 的 null）
    fn plan_chain(&mut self) -> bool {
        let k = self.w.vis.len();
        let mut flow = self.rate;
        if self.is_raw {
            flow = 0.0;
            for &vi in &self.w.vis {
                let v = &self.w.visits[vi];
                let mut t = 0.0;
                for e in v.e0..v.e1 {
                    t += self.w.ev[e];
                }
                flow -= t;
            }
        }
        // 顺序用访问的下标表示
        let owned;
        let orders: &[Vec<usize>] = if k <= 4 {
            track_perms(k)
        } else {
            owned = self.big_orders();
            &owned
        };
        // 喷增产剂：访问排成「生产 → 别的消费者（nN 个）→ 最终那几组」，空当留在第 nP + nN − 1 个访问的段尾；
        // 原料带的空当留在入口那头，只有全是最终那几组取料的才喷
        let mut n_p = 0;
        let mut any_c = false;
        for &vi in &self.w.vis {
            let v = &self.w.visits[vi];
            if !v.p.is_empty() {
                n_p += 1;
            }
            if !v.c.is_empty() {
                any_c = true;
            }
        }
        let mut n_n = 0;
        if self.spray_here {
            any_c = false;
            for &vi in &self.w.vis {
                let v = &self.w.visits[vi];
                if v.p.is_empty() && !v.c.is_empty() {
                    if self.rank_of(vi) == 1 {
                        n_n += 1;
                    } else {
                        any_c = true;
                    }
                }
            }
        }
        self.vk = k;
        self.raw_skip = self.is_raw && flow.is_finite();
        self.gap_at = if self.spray_here && !self.is_raw && any_c {
            (n_p + n_n) as i64 - 1
        } else {
            -1
        };
        self.raw_spray = self.spray_here && self.is_raw && n_n == 0;
        self.has = false;
        // 临时数组按访问个数取够长的
        let ns = (2usize << k.min(ENUM_K)) - 2; // 前缀表只在逐个枚举时用
        let w = &mut self.w;
        grow(&mut w.ga, 2 * k * k, 0.0);
        grow(&mut w.gb, 2 * k * k, 0.0);
        grow(&mut w.gh, 2 * k * k, 0);
        grow(&mut w.gd, 2 * k * k, false);
        grow(&mut w.s_acc, ns, 0.0);
        grow(&mut w.s_worst, ns, 0.0);
        grow(&mut w.s_len, ns, 0.0);
        grow(&mut w.s_short, ns, 0.0);
        grow(&mut w.rest, k, 0.0);
        grow(&mut w.m_at, k, 0);
        grow(&mut w.b_at, k, 0);
        grow(&mut w.b_j, k, 0);
        grow(&mut w.picks, k, Pick::Null);
        grow(&mut w.b_cols, k, Pick::Null);
        grow(&mut w.m_ch, k, 0.0);
        grow(&mut w.m_in, k, 0.0);
        grow(&mut w.m_out, k, 0.0);
        grow(&mut w.m_d, k, 0.0);
        grow(&mut w.m_dout, k, 0.0);
        grow(&mut w.ta, 2 * k, 0);
        grow(&mut w.ti, 2 * k, 0.0);
        grow(&mut w.to, 2 * k, 0.0);
        grow(&mut w.ap, k, 0.0);
        grow(&mut w.rt, 4 * k, 0.0);
        grow(&mut w.lk, 4 * k, None);
        self.w.gd[..2 * k * k].fill(false);
        for ix in orders {
            if !self.is_raw && self.w.visits[self.w.vis[ix[0]]].p.is_empty() {
                continue;
            }
            if self.gap_at >= 0 {
                let ok = (0..k).all(|i| {
                    let want = if i < n_p {
                        0
                    } else if i < n_p + n_n {
                        1
                    } else {
                        2
                    };
                    self.rank_of(self.w.vis[ix[i]]) == want
                });
                if !ok {
                    continue;
                }
            }
            self.consider(ix, None, None);
        }
        // 两个方向都不够时，试试把第一段从生产者中间劈开、两半背向而流（喷增产剂时不劈）
        if !self.spray_here && !self.is_raw && self.has && self.b_shortfall > TOL {
            let mut tails = [f64::NAN; ENUM_K];
            for ix in orders {
                let v0 = self.w.vis[ix[0]];
                if self.w.visits[v0].p.is_empty() {
                    continue;
                }
                self.ensure_cuts(v0);
                // 不接下游的半段即使有余料也送不到终点。其余各段的净供给只和首段是谁有关。
                let tail = if self.s.can_prune && k <= ENUM_K && k > 1 {
                    if tails[ix[0]].is_nan() {
                        tails[ix[0]] = self.tail_upper(v0);
                    }
                    tails[ix[0]]
                } else {
                    INF
                };
                let conts: &[Option<Cont>] = if k > 1 || self.out_rate > 0.0 {
                    &[Some(Cont::L), Some(Cont::R)]
                } else {
                    &[None]
                };
                for t in 0..self.w.visits[v0].cuts.len() {
                    let cut = self.w.visits[v0].cuts[t];
                    for &cont in conts {
                        if tail.is_finite() {
                            let supply = if cont == Some(Cont::L) {
                                cut.left
                            } else {
                                cut.right
                            };
                            // 实际末端余额不会更大，缺口罚分已经输时不必再算各个方向和高架。
                            let upper = supply + tail;
                            let mut deficit = jsmath::max(-cut.worst, -upper);
                            if self.out_rate > 0.0 {
                                deficit += jsmath::max(0.0, self.out_rate - upper);
                            }
                            if deficit * 1000.0 > self.b_cost + 1.0 {
                                continue;
                            }
                        }
                        self.consider(ix, Some(cut), cont);
                    }
                }
            }
        }
        if !self.has {
            return false;
        }
        // 各段：劈开的那段照 consider 记下的建，其余照 segOf 的结果建
        let mut plan = std::mem::take(&mut self.w.plan);
        let geo = &mut plan.geo;
        geo.clear();
        for i in 0..k {
            let at = self.w.b_at[i];
            let v = self.w.vis[self.w.b_j[i]];
            if at < 0 {
                geo.push(Geo {
                    v,
                    a: self.b_sa,
                    b: self.b_sb,
                    d: 0.0,
                    split: self.b_sm,
                    cont: self.b_scont,
                    entry_x: None,
                    exit_x: self.b_sexit_x,
                    dout: self.b_sdout,
                    gap: None,
                });
                continue;
            }
            let at = at as usize;
            let d = if at & 1 == 1 { -1.0 } else { 1.0 };
            let (a, b) = (self.w.ga[at], self.w.gb[at]);
            // gap：喷涂机的空当在哪头；Mid 是这一段和下一个访问在地面接成一条，空当在中间
            let gap = if self.raw_spray && i == 0 {
                if self.s.off_in {
                    None
                } else if self.w.gh[at] & 2 != 0 {
                    Some(Gap::LegIn)
                } else if self.w.gh[at] & 4 != 0 {
                    Some(Gap::EdgeIn)
                } else {
                    Some(Gap::In)
                }
            } else if i as i64 == self.gap_at {
                if self.w.b_cols[i] == Pick::Join {
                    Some(if self.s.off_mid { Gap::Join } else { Gap::Mid })
                } else {
                    Some(Gap::Out)
                }
            } else {
                None
            };
            geo.push(Geo {
                v,
                a,
                b,
                d,
                split: None,
                cont: None,
                entry_x: Some(if d > 0.0 { a } else { b }),
                exit_x: Some(if d > 0.0 { b } else { a }),
                dout: d,
                gap,
            });
        }
        plan.cost = self.b_cost;
        plan.shortfall = self.b_shortfall;
        plan.bad = self.b_bad;
        plan.spray_short = self.b_spray;
        plan.cols.clear();
        plan.cols
            .extend_from_slice(&self.w.b_cols[..k.saturating_sub(1)]);
        plan.flow = flow;
        self.w.plan = plan;
        true
    }

    /// 和目前最好的比，好就记下（consider、considerChain 结尾同一段）
    #[allow(clippy::too_many_arguments)]
    fn keep_if_better(
        &mut self,
        ix: &[usize],
        cost: f64,
        shortfall: f64,
        bad: f64,
        spray_short: f64,
        split: Option<SplitHead>,
    ) {
        let k = self.vk;
        if !self.has || cost < self.b_cost - TOL {
            self.has = true;
            self.b_cost = cost;
            self.b_shortfall = shortfall;
            self.b_bad = bad;
            self.b_spray = spray_short;
            if let Some(SplitHead {
                a: s_a,
                b: s_b,
                m,
                cont,
                dout: s_dout,
                exit_x: s_exit_x,
            }) = split
            {
                self.b_sa = s_a;
                self.b_sb = s_b;
                self.b_sm = Some(m);
                self.b_scont = cont;
                self.b_sdout = s_dout;
                self.b_sexit_x = s_exit_x;
            }
            for i in 0..k {
                self.w.b_at[i] = self.w.m_at[i];
                self.w.b_j[i] = ix[i];
            }
            for i in 0..k.saturating_sub(1) {
                self.w.b_cols[i] = self.w.picks[i];
            }
        }
    }

    /// 只用于淘汰不可能改善的切法。站列截断有可能造成负长度时禁用。
    /// 最多 4096 次加法、每项绝对值不超过 65536，
    /// 中间值绝对值小于 2^29，单次舍入误差不超过 2^-24。两条求和路径合计误差
    /// 小于 2^-10，向上多留 2^-9。超出范围时仍按原顺序完整枚举。
    fn tail_upper(&self, head: usize) -> f64 {
        let mut sum = 0.0;
        let mut n = 0;
        for &vi in &self.w.vis {
            let v = &self.w.visits[vi];
            n += v.e1 - v.e0;
            if n > 4096 || !(v.tmin <= v.tmax) || (self.c.side && v.tmax < STATION_COLS - 1.0) {
                return INF;
            }
            for &x in &self.w.ev[v.e0..v.e1] {
                if !(x.abs() <= 65536.0) {
                    return INF;
                }
                if vi != head {
                    sum += x;
                }
            }
        }
        sum + 1.0 / 512.0
    }

    /// consider：顺序 ix 下枚举各段流向，逐个和最好的比；m 有值时第 0 段从 m 劈开（和流向无关，mask 第 0 位恒为 0），cont 是继续往下走的那一半
    fn consider(&mut self, ix: &[usize], cut: Option<HeadCut>, cont: Option<Cont>) {
        let m = cut.map(|v| v.x);
        let k = self.vk;
        let split = m.is_some();
        let step = if split { 2 } else { 1 };
        let i0 = if split { 1 } else { 0 }; // 劈开时第 0 段在下面单算，其余各段从这里起
        let mut s_a = 0.0;
        let mut s_b = 0.0;
        let mut s_dout = 0.0;
        let mut s_exit_x = None;
        // 这个顺序下第 i 截高架（两段的流向各两种）找到的竖直列：lk[i * 4 + 两段的方向位]
        self.w.lk[..4 * k.saturating_sub(1)].fill(None);
        if let Some(cut) = cut {
            // 劈开：左半 [a, m-1] 向左流，右半 [m, b] 向右流；cont 是继续往下走的那一半，另一半是死胡同
            let vi = self.w.vis[ix[0]];
            let exit = k > 1 || self.out_rate > 0.0;
            let v = &self.w.visits[vi];
            let acc = match cont {
                Some(Cont::L) => cut.left,
                Some(Cont::R) => cut.right,
                None => 0.0,
            };
            let worst = cut.worst;
            let mut len = 0.0;
            let (mut a, mut b) = (v.tmin, v.tmax);
            if exit && cont == Some(Cont::R) {
                b += 1.0;
            }
            if exit && cont == Some(Cont::L) {
                a -= 1.0;
            }
            let dout = match cont {
                Some(Cont::R) => 1.0,
                Some(Cont::L) => -1.0,
                None => 0.0,
            };
            s_a = a;
            s_b = b;
            s_dout = dout;
            s_exit_x = if dout > 0.0 {
                Some(b)
            } else if dout < 0.0 {
                Some(a)
            } else {
                None
            };
            len += b - a + 1.0;
            self.w.s_acc[0] = acc;
            self.w.s_worst[0] = worst;
            self.w.s_len[0] = len;
            self.w.s_short[0] = 0.0;
            self.w.m_at[0] = -1;
            self.w.m_ch[0] = v.ch as f64;
            self.w.m_in[0] = 0.0; // 劈开的段没有进口（只有原料带才看进口，原料带不劈）
            self.w.m_out[0] = if dout != 0.0 {
                s_exit_x.expect("有出口")
            } else {
                0.0
            };
            self.w.m_d[0] = 0.0;
            self.w.m_dout[0] = dout;
            // 下面按方向位查第 0 段出口的地方：劈开的段和流向无关，两格都是它
            self.w.to[0] = self.w.m_out[0];
            self.w.to[1] = self.w.m_out[0];
        }
        let split_info = m.map(|m| SplitHead {
            a: s_a,
            b: s_b,
            m,
            cont,
            dout: s_dout,
            exit_x: s_exit_x,
        });
        // 访问多时按段做动态规划，不建前缀表、不逐个枚举
        if k > ENUM_K {
            self.consider_chain(ix, i0, split_info);
            return;
        }
        // 枚举流向时 mask 的低位变得最快，同一个前缀只算一次（每个量的加法先后和逐个方案从头算时一样）
        for i in i0..k {
            let off = (2usize << i) - 2;
            let prev = (1usize << i).wrapping_sub(2);
            let low = (1usize << i) - 1;
            let j = ix[i];
            let at0 = self.seg_of(j, i, 0);
            let at1 = self.seg_of(j, i, 1);
            self.w.ta[2 * i] = at0;
            self.w.ta[2 * i + 1] = at1;
            self.w.ti[2 * i] = self.w.ga[at0];
            self.w.to[2 * i] = self.w.gb[at0];
            self.w.ti[2 * i + 1] = self.w.gb[at1];
            self.w.to[2 * i + 1] = self.w.ga[at1];
            let vi = self.w.vis[j];
            let v = &self.w.visits[vi];
            self.w.m_ch[i] = v.ch as f64;
            let n = v.e1 - v.e0;
            let s = v.sorted_start(self.raw_skip);
            for back in 0..2usize {
                let at = if back == 1 { at1 } else { at0 };
                let es = if back == 1 { s + n } else { s };
                let dsh = (self.w.gh[at] & 1) as f64;
                let dlen = self.w.gb[at] - self.w.ga[at] + 1.0;
                // 不同的上游走法可能送来完全相同的余量。仅在同一段、同一方向内复用。
                let mut last = None;
                let (mut end, mut low_mark) = (0.0, 0.0);
                let mut p = back << i;
                while p < (back + 1) << i {
                    let mut acc = if self.is_raw { INF } else { 0.0 };
                    let mut worst = 0.0;
                    let mut len = 0.0;
                    let mut sh = 0.0;
                    if i > 0 {
                        let q = prev.wrapping_add(p & low);
                        acc = self.w.s_acc[q];
                        worst = self.w.s_worst[q];
                        len = self.w.s_len[q];
                        sh = self.w.s_short[q];
                    }
                    if !self.raw_skip {
                        if last != Some(acc.to_bits()) {
                            last = Some(acc.to_bits());
                            end = acc;
                            low_mark = 0.0;
                            for &v in &self.w.sv[es..es + n] {
                                end += v;
                                low_mark = jsmath::min(low_mark, end);
                            }
                        }
                        acc = end;
                        worst = jsmath::min(worst, low_mark);
                    }
                    sh += dsh;
                    len += dlen;
                    self.w.s_acc[off + p] = acc;
                    self.w.s_worst[off + p] = worst;
                    self.w.s_len[off + p] = len;
                    self.w.s_short[off + p] = sh;
                    p += step;
                }
            }
        }
        // 第 i 截竖直列跨过的通道；rest 里第 i 截那一项在没找过竖直列时只看两段的方向，按方向位先算好
        for i in 0..k.saturating_sub(1) {
            self.w.ap[i] = (self.w.m_ch[i] - self.w.m_ch[i + 1]).abs() * CH_PITCH;
            let dy = self.w.ap[i] + 2.0;
            for c in 0..4 {
                self.w.rt[i * 4 + c] = jsmath::min(
                    5000.0,
                    jsmath::max(
                        2.0,
                        (self.w.ti[2 * i + 2 + (c >> 1)] - self.w.to[2 * i + (c & 1)]).abs(),
                    ) + dy,
                );
            }
        }
        let top = (1usize << k) - 2;
        let mut pm: Option<usize> = None; // 上一个填过各段的 mask
        for mask in (0..1usize << k).step_by(step) {
            // 原料入口限定在一边：第一段朝右流（mask 最低位 0）的从左边进，朝左流的从右边进
            if self.raw_side != 0 && (mask & 1) != usize::from(self.raw_side > 0) {
                continue;
            }
            let acc = self.w.s_acc[top + mask];
            let worst = self.w.s_worst[top + mask];
            let mut len = self.w.s_len[top + mask];
            let spray_short = self.w.s_short[top + mask];
            // 没有喷涂合段时，其余代价非负。必输的方向不用填各段的进出点。
            if self.s.can_prune
                && self.has
                && k > 1
                && self.gap_at < 0
                && -worst * 1000.0 + len > self.b_cost + 1.0
            {
                continue;
            }
            // 这个方案的各段：只重写和上一个填过的 mask 流向不同的那几段（劈开的第 0 段不在这里写）
            let chg = match pm {
                None => (1usize << k) - 1,
                Some(pm) => mask ^ pm,
            };
            pm = Some(mask);
            let mut i = i0;
            while chg >> i != 0 {
                if (chg >> i) & 1 != 0 {
                    let back = (mask >> i) & 1;
                    let t = 2 * i + back;
                    self.w.m_at[i] = self.w.ta[t] as i64;
                    self.w.m_in[i] = self.w.ti[t];
                    self.w.m_out[i] = self.w.to[t];
                    let d = if back == 1 { -1.0 } else { 1.0 };
                    self.w.m_d[i] = d;
                    self.w.m_dout[i] = d;
                }
                i += 1;
            }
            let mut bad = 0.0;
            // 高架段长度（竖直部分按跨过的通道数估）
            let c0 = self.c.entry_col(self.w.m_d[0]);
            if self.is_raw && !self.free_here && !self.c.at_port(self.w.m_in[0], c0) {
                len += (self.w.m_in[0] - c0).abs() + 2.0;
            }
            // 接物流站：原料段要朝右流；成品要朝左流回走廊
            if self.ends_left && self.is_raw && self.w.m_d[0] != 1.0 {
                bad += 1.0;
            }
            let mut shortfall = -worst;
            if !self.is_raw && self.out_rate > 0.0 {
                shortfall += jsmath::max(0.0, self.out_rate - acc);
            }
            // 到成品出口那一截和中间的竖直列无关：先算出来给下界用，最后才加进 len
            let mut out_bad = 0.0;
            let mut out_len = -1.0;
            if self.out_rate > 0.0 {
                let dl = self.w.m_dout[k - 1];
                if dl == 0.0 {
                    out_bad += 1.0;
                } else {
                    let c1 = self.c.exit_col(dl);
                    if !self.free_here && !self.c.at_port(self.w.m_out[k - 1], c1) {
                        out_len = (c1 - self.w.m_out[k - 1]).abs() + 2.0;
                    }
                    if self.ends_left && dl != -1.0 {
                        out_bad += 1.0;
                    }
                }
            }
            // 喷涂：最后一个生产访问和紧接着的第一个消费访问在同一个通道、同向、隔得够远时，两段在地面接成一条
            let mut can_join = false;
            let mut join_cost = 0.0;
            if self.gap_at >= 0 && (self.gap_at as usize) + 1 < k {
                let g = self.gap_at as usize;
                let vp = &self.w.visits[self.w.vis[ix[g]]];
                let vc = &self.w.visits[self.w.vis[ix[g + 1]]];
                let room = if self.w.m_d[g] > 0.0 {
                    vc.tmin - vp.tmax
                } else {
                    vp.tmin - vc.tmax
                };
                if vp.ch == vc.ch
                    && self.w.m_d[g] == self.w.m_d[g + 1]
                    && room >= (if self.s.off_mid { 1.0 } else { 1.0 + SPRAY_GAP })
                {
                    let ap = self.w.m_at[g] as usize;
                    let ac = self.w.m_at[g + 1] as usize;
                    can_join = true;
                    join_cost = jsmath::max(self.w.gb[ap], self.w.gb[ac])
                        - jsmath::min(self.w.ga[ap], self.w.ga[ac])
                        + 1.0
                        - (self.w.gb[ap] - self.w.ga[ap] + 1.0)
                        - (self.w.gb[ac] - self.w.ga[ac] + 1.0);
                }
            }
            // 还没接的各截高架至少多长（rest[i]：第 i 截起），只在剪枝时算
            let prune = self.s.can_prune && self.has;
            if prune {
                self.w.rest[k - 1] = 0.0;
                for i in (0..k - 1).rev() {
                    if can_join && i as i64 == self.gap_at {
                        self.w.rest[i] = self.w.rest[i + 1] + join_cost;
                        continue;
                    }
                    self.w.rest[i] = self.w.rest[i + 1] + self.w.rt[i * 4 + ((mask >> i) & 3)];
                }
            }
            let mut cut = false;
            for i in 0..k - 1 {
                // 下界剪枝：比最好的好不到 TOL（再留 1 格的余量）就不再找竖直列
                if prune
                    && !(shortfall * 1000.0
                        + (bad + out_bad) * 5000.0
                        + spray_short * 5000.0
                        + len
                        + (if out_len >= 0.0 { out_len } else { 0.0 })
                        + self.w.rest[i]
                        < self.b_cost - TOL + 1.0)
                {
                    cut = true;
                    break;
                }
                if can_join && i as i64 == self.gap_at {
                    self.w.picks[i] = Pick::Join;
                    len += join_cost;
                    continue;
                }
                let li = i * 4 + ((mask >> i) & 3);
                let bc = match self.w.lk[li] {
                    Some(bc) => bc,
                    None => {
                        // 段尾骑喷涂机的那截高架：竖直列离段尾至少 LEG_WINDOW 格
                        let g0min = if self.leg_spray && i as i64 == self.gap_at {
                            LEG_WINDOW
                        } else {
                            1.0
                        };
                        let bc = self.column(
                            self.w.m_out[i],
                            self.w.m_dout[i],
                            self.w.m_in[i + 1],
                            self.w.m_d[i + 1],
                            self.w.m_ch[i],
                            self.w.m_ch[i + 1],
                            g0min,
                        );
                        self.w.lk[li] = Some(bc);
                        // 之后的方案在 rest 里照找到的算
                        self.w.rt[li] = match bc {
                            None => 5000.0,
                            Some(b) => jsmath::min(5000.0, b.cost + (self.w.ap[i] + 2.0)),
                        };
                        bc
                    }
                };
                match bc {
                    None => {
                        self.w.picks[i] = Pick::Null;
                        bad += 1.0;
                    }
                    Some(b) => {
                        self.w.picks[i] = Pick::X(b.x);
                        len += b.cost + self.w.ap[i] + 2.0;
                    }
                }
            }
            if cut {
                continue;
            }
            if out_len >= 0.0 {
                len += out_len;
            }
            bad += out_bad;
            let cost = shortfall * 1000.0 + bad * 5000.0 + spray_short * 5000.0 + len;
            self.keep_if_better(ix, cost, shortfall, bad, spray_short, split_info);
        }
    }

    /// considerChain：consider 的另一种算法（访问多于 ENUM_K 个时用）：同一个代价，不逐个枚举流向。
    /// 缺口只看各段自己那一截在它的流向下最低的累计量（CW）；逐个取 θ，只许 CW ≥ θ 的流向，沿链做动态规划求其余各项之和的最小值，
    /// 挑出来的流向照 consider 里逐个方案的式子、同样的加法先后再算一遍
    fn consider_chain(&mut self, ix: &[usize], i0: usize, split_info: Option<SplitHead>) {
        let k = self.vk;
        let split = split_info.is_some();
        let acc0 = if split {
            self.w.s_acc[0]
        } else if self.is_raw {
            INF
        } else {
            0.0
        };
        let worst0 = if split { self.w.s_worst[0] } else { 0.0 };
        let mut cw = vec![0.0f64; 2 * k];
        let mut uc = vec![0.0f64; 2 * k];
        let mut pc = vec![0.0f64; 4 * k];
        let mut bk = vec![0u8; 2 * k];
        let mut mb = vec![0u8; k];
        // 各段两个流向：segOf 的下标、进口、出口、这一截最低的累计量
        let mut acc = acc0;
        for i in i0..k {
            let j = ix[i];
            let at0 = self.seg_of(j, i, 0);
            let at1 = self.seg_of(j, i, 1);
            self.w.ta[2 * i] = at0;
            self.w.ta[2 * i + 1] = at1;
            self.w.ti[2 * i] = self.w.ga[at0];
            self.w.to[2 * i] = self.w.gb[at0];
            self.w.ti[2 * i + 1] = self.w.gb[at1];
            self.w.to[2 * i + 1] = self.w.ga[at1];
            let v = &self.w.visits[self.w.vis[j]];
            self.w.m_ch[i] = v.ch as f64;
            let n = v.e1 - v.e0;
            let s = v.sorted_start(self.raw_skip);
            let mut next = acc;
            for back in 0..2usize {
                let es = if back == 1 { s + n } else { s };
                let mut h = acc;
                let mut w = INF;
                if !self.raw_skip {
                    for &v in &self.w.sv[es..es + n] {
                        h += v;
                        w = jsmath::min(w, h);
                    }
                }
                cw[2 * i + back] = w;
                if back == 0 {
                    next = h;
                }
            }
            acc = next;
        }
        for i in 0..k - 1 {
            self.w.ap[i] = (self.w.m_ch[i] - self.w.m_ch[i + 1]).abs() * CH_PITCH;
        }
        // 第 0 段的流向：劈开的只有一种，原料入口限定在一边时也只有一种
        let raw_side = self.raw_side;
        let dir_ok = |i: usize, b: usize| {
            i > 0
                || if split {
                    b == 0
                } else {
                    raw_side == 0 || b == usize::from(raw_side > 0)
                }
        };
        for i in i0..k {
            for b in 0..2usize {
                let at = self.w.ta[2 * i + b];
                let d = if b == 1 { -1.0 } else { 1.0 };
                let mut u =
                    self.w.gb[at] - self.w.ga[at] + 1.0 + (self.w.gh[at] & 1) as f64 * 5000.0;
                if i == 0 {
                    let c0 = self.c.entry_col(d);
                    if self.is_raw && !self.free_here && !self.c.at_port(self.w.ti[b], c0) {
                        u += (self.w.ti[b] - c0).abs() + 2.0;
                    }
                    if self.ends_left && self.is_raw && d != 1.0 {
                        u += 5000.0;
                    }
                }
                if i == k - 1 && self.out_rate > 0.0 {
                    let c1 = self.c.exit_col(d);
                    if !self.free_here && !self.c.at_port(self.w.to[2 * i + b], c1) {
                        u += (c1 - self.w.to[2 * i + b]).abs() + 2.0;
                    }
                    if self.ends_left && d != -1.0 {
                        u += 5000.0;
                    }
                }
                uc[2 * i + b] = u;
            }
        }
        // 第 i、i + 1 段之间那一截，两段的流向位是 c & 1、c >> 1
        let join_pair = if self.gap_at >= 0 && (self.gap_at as usize) + 1 < k {
            let g = self.gap_at as usize;
            Some((self.w.vis[ix[g]], self.w.vis[ix[g + 1]]))
        } else {
            None
        };
        let off_mid = self.s.off_mid;
        let joins = |this: &Self, d0: f64, d1: f64| -> bool {
            let Some((vp, vc)) = join_pair else {
                return false;
            };
            let (vp, vc) = (&this.w.visits[vp], &this.w.visits[vc]);
            vp.ch == vc.ch
                && d0 == d1
                && (if d0 > 0.0 {
                    vc.tmin - vp.tmax
                } else {
                    vp.tmin - vc.tmax
                }) >= (if off_mid { 1.0 } else { 1.0 + SPRAY_GAP })
        };
        for i in 0..k - 1 {
            for c in 0..4usize {
                let b0 = c & 1;
                let b1 = c >> 1;
                let head = i == 0 && split; // 劈开的第 0 段：进口、出口、流向在 consider 里定好了
                if head && b0 == 1 {
                    pc[4 * i + c] = INF;
                    continue;
                }
                let at1 = self.w.ta[2 * i + 2 + b1];
                let d0 = if head {
                    0.0
                } else if b0 == 1 {
                    -1.0
                } else {
                    1.0
                };
                let d1 = if b1 == 1 { -1.0 } else { 1.0 };
                // 劈开时不喷（没有 gapAt），不会走到这里
                if !head && i as i64 == self.gap_at && joins(self, d0, d1) {
                    let at0 = self.w.ta[2 * i + b0];
                    pc[4 * i + c] = jsmath::max(self.w.gb[at0], self.w.gb[at1])
                        - jsmath::min(self.w.ga[at0], self.w.ga[at1])
                        + 1.0
                        - (self.w.gb[at0] - self.w.ga[at0] + 1.0)
                        - (self.w.gb[at1] - self.w.ga[at1] + 1.0);
                    continue;
                }
                let li = i * 4 + c;
                let bc = match self.w.lk[li] {
                    Some(bc) => bc,
                    None => {
                        let xs = if head {
                            self.w.m_out[0]
                        } else {
                            self.w.to[2 * i + b0]
                        };
                        let dd0 = if head { self.w.m_dout[0] } else { d0 };
                        let g0min = if self.leg_spray && i as i64 == self.gap_at {
                            LEG_WINDOW
                        } else {
                            1.0
                        };
                        let bc = self.column(
                            xs,
                            dd0,
                            self.w.ti[2 * i + 2 + b1],
                            d1,
                            self.w.m_ch[i],
                            self.w.m_ch[i + 1],
                            g0min,
                        );
                        self.w.lk[li] = Some(bc);
                        bc
                    }
                };
                pc[4 * i + c] = match bc {
                    None => 5000.0,
                    Some(b) => b.cost + self.w.ap[i] + 2.0,
                };
            }
        }
        // 只许 CW ≥ θ 的流向时 UC、PC 之和的最小值；keep 时记下每段的流向（mb）
        let best = |theta: f64, keep: bool, bk: &mut [u8], mb: &mut [u8]| -> f64 {
            let mut f0 = INF;
            let mut f1 = INF;
            for b in 0..2usize {
                if !dir_ok(i0, b) || cw[2 * i0 + b] < theta {
                    continue;
                }
                let f = uc[2 * i0 + b] + if split { pc[b << 1] } else { 0.0 };
                if b == 1 {
                    f1 = f;
                } else {
                    f0 = f;
                }
            }
            for i in i0 + 1..k {
                let p = 4 * (i - 1);
                let mut n0 = INF;
                let mut n1 = INF;
                if cw[2 * i] >= theta {
                    let x = f0 + pc[p];
                    let y = f1 + pc[p + 1];
                    n0 = (if x <= y { x } else { y }) + uc[2 * i];
                    if keep {
                        bk[2 * i] = if x <= y { 0 } else { 1 };
                    }
                }
                if cw[2 * i + 1] >= theta {
                    let x = f0 + pc[p + 2];
                    let y = f1 + pc[p + 3];
                    n1 = (if x <= y { x } else { y }) + uc[2 * i + 1];
                    if keep {
                        bk[2 * i + 1] = if x <= y { 0 } else { 1 };
                    }
                }
                f0 = n0;
                f1 = n1;
            }
            if keep {
                let mut b: u8 = if f0 <= f1 { 0 } else { 1 };
                for i in (i0 + 1..k).rev() {
                    mb[i] = b;
                    b = bk[2 * i + b as usize];
                }
                mb[i0] = b;
                if split {
                    mb[0] = 0;
                }
            }
            if f0 <= f1 {
                f0
            } else {
                f1
            }
        };
        let mut th = vec![worst0];
        for i in i0..k {
            for b in 0..2usize {
                if dir_ok(i, b) && cw[2 * i + b] < worst0 {
                    th.push(cw[2 * i + b]);
                }
            }
        }
        th.sort_by(f64::total_cmp); // 类型数组的排序：按数，-0 在 +0 前
        let nt = th.len();
        let mut best_theta = worst0;
        let mut best_val = INF;
        for q in (0..nt).rev() {
            if q < nt - 1 && th[q] == th[q + 1] {
                continue;
            }
            let val = -th[q] * 1000.0 + best(th[q], false, &mut bk, &mut mb);
            if val < best_val {
                best_val = val;
                best_theta = th[q];
            }
        }
        best(best_theta, true, &mut bk, &mut mb);
        // 照 consider 里 mask 那一圈的式子算这个方案
        let mut worst = worst0;
        let mut len = if split { self.w.s_len[0] } else { 0.0 };
        let mut spray_short = if split { self.w.s_short[0] } else { 0.0 };
        acc = acc0;
        for i in i0..k {
            let b = mb[i] as usize;
            let at = self.w.ta[2 * i + b];
            let v = &self.w.visits[self.w.vis[ix[i]]];
            let n = v.e1 - v.e0;
            let s = v.sorted_start(self.raw_skip);
            let es = if b == 1 { s + n } else { s };
            if !self.raw_skip {
                for &v in &self.w.sv[es..es + n] {
                    acc += v;
                    worst = jsmath::min(worst, acc);
                }
            }
            spray_short += (self.w.gh[at] & 1) as f64;
            len += self.w.gb[at] - self.w.ga[at] + 1.0;
            self.w.m_at[i] = at as i64;
            self.w.m_in[i] = self.w.ti[2 * i + b];
            self.w.m_out[i] = self.w.to[2 * i + b];
            let d = if b == 1 { -1.0 } else { 1.0 };
            self.w.m_d[i] = d;
            self.w.m_dout[i] = d;
        }
        let mut bad = 0.0;
        let c0 = self.c.entry_col(self.w.m_d[0]);
        if self.is_raw && !self.free_here && !self.c.at_port(self.w.m_in[0], c0) {
            len += (self.w.m_in[0] - c0).abs() + 2.0;
        }
        if self.ends_left && self.is_raw && self.w.m_d[0] != 1.0 {
            bad += 1.0;
        }
        let mut shortfall = -worst;
        if !self.is_raw && self.out_rate > 0.0 {
            shortfall += jsmath::max(0.0, self.out_rate - acc);
        }
        let mut out_bad = 0.0;
        let mut out_len = -1.0;
        if self.out_rate > 0.0 {
            let dl = self.w.m_dout[k - 1];
            if dl == 0.0 {
                out_bad += 1.0;
            } else {
                let c1 = self.c.exit_col(dl);
                if !self.free_here && !self.c.at_port(self.w.m_out[k - 1], c1) {
                    out_len = (c1 - self.w.m_out[k - 1]).abs() + 2.0;
                }
                if self.ends_left && dl != -1.0 {
                    out_bad += 1.0;
                }
            }
        }
        let can_join = join_pair.is_some() && {
            let g = self.gap_at as usize;
            joins(self, self.w.m_d[g], self.w.m_d[g + 1])
        };
        for i in 0..k - 1 {
            if can_join && i as i64 == self.gap_at {
                let ap = self.w.m_at[i] as usize;
                let ac = self.w.m_at[i + 1] as usize;
                self.w.picks[i] = Pick::Join;
                len += jsmath::max(self.w.gb[ap], self.w.gb[ac])
                    - jsmath::min(self.w.ga[ap], self.w.ga[ac])
                    + 1.0
                    - (self.w.gb[ap] - self.w.ga[ap] + 1.0)
                    - (self.w.gb[ac] - self.w.ga[ac] + 1.0);
                continue;
            }
            let li = i * 4 + (mb[i] as usize | ((mb[i + 1] as usize) << 1));
            let bc = match self.w.lk[li] {
                Some(bc) => bc,
                None => {
                    let g0min = if self.leg_spray && i as i64 == self.gap_at {
                        LEG_WINDOW
                    } else {
                        1.0
                    };
                    let bc = self.column(
                        self.w.m_out[i],
                        self.w.m_dout[i],
                        self.w.m_in[i + 1],
                        self.w.m_d[i + 1],
                        self.w.m_ch[i],
                        self.w.m_ch[i + 1],
                        g0min,
                    );
                    self.w.lk[li] = Some(bc);
                    bc
                }
            };
            match bc {
                None => {
                    self.w.picks[i] = Pick::Null;
                    bad += 1.0;
                }
                Some(b) => {
                    self.w.picks[i] = Pick::X(b.x);
                    len += b.cost + self.w.ap[i] + 2.0;
                }
            }
        }
        if out_len >= 0.0 {
            len += out_len;
        }
        bad += out_bad;
        let cost = shortfall * 1000.0 + bad * 5000.0 + spray_short * 5000.0 + len;
        self.keep_if_better(ix, cost, shortfall, bad, spray_short, split_info);
    }

    // ---------------------------------------------------------------- 落实

    /// 记一条罚分（bids 是这种物品的生产者、消费者所在的块）
    fn add_penalty(&mut self, kind: PenaltyKind, amount: f64, msg: String) {
        let bids = self.c.item_bids(self.item);
        self.penalties.push(Penalty {
            kind,
            amount,
            msg,
            bids: Some(bids),
            item: Some(self.item),
            leg: None,
            ch: None,
            bare: false,
        });
    }

    /// sides 里块 p 朝着通道 ch 的那一侧记上这种物品
    fn mark_side(&mut self, p: usize, ch: usize, io: Io) {
        let si = self.w.side_of[p];
        self.side_set(si, ch == self.places[p].row as usize, io);
    }

    /// 还回来的取放表改写成这一段的：生产者 ps 放料，再消费者 cs、c2 取料（块号的字符串接着用）。
    /// 不还结果时走不到，放在外面不占 commit_chain 的地方
    #[cold]
    #[inline(never)]
    fn refill_taps(&self, mut taps: Vec<Tap>, ps: &[usize], cs: &[Cons], c2: &[Cons]) -> Vec<Tap> {
        let mut t = 0;
        for &pp in ps {
            put_tap(
                &mut taps,
                t,
                &self.places[pp].bid,
                Io::Out,
                self.per_factory,
            );
            t += 1;
        }
        for cc in cs.iter().chain(c2) {
            put_tap(&mut taps, t, &self.places[cc.p].bid, Io::In, cc.d);
            t += 1;
        }
        taps.truncate(t);
        taps
    }

    fn to_seam(&mut self, leg: usize, ch: f64, x: f64, d: f64) {
        let seam_ch = self.s.seam_ch;
        if ch == seam_ch {
            return;
        }
        match self.column(x, d, x, -d, ch, seam_ch, 1.0) {
            Some(col) => {
                self.legs[leg].seam = Some(Value::Num(col.x));
                self.add_load(col.x, ch, seam_ch);
            }
            None => {
                self.add_penalty(
                    PenaltyKind::Route,
                    self.c.p().route,
                    format!("{} 找不到通到靠线那条边的竖直列", self.name),
                );
                self.penalties.last_mut().expect("刚记的罚分").leg = Some(leg as u32);
            }
        }
    }

    /// commitChain：把方案落实：记惩罚、加地面段和高架段
    fn commit_chain(&mut self, best: &Plan) {
        let flow = best.flow;
        let p = self.c.p();
        if best.shortfall > TOL {
            let msg = format!(
                "{} 带上供给顺序不足 {}/分",
                self.name,
                jsmath::to_fixed(best.shortfall, 1)
            );
            self.add_penalty(PenaltyKind::Shortfall, p.shortfall, msg);
        }
        if best.bad != 0.0 && !best.bad.is_nan() {
            let msg = format!("{} 找不到能竖直穿过的空列", self.name);
            self.add_penalty(PenaltyKind::Route, p.route * best.bad, msg);
        }
        if best.spray_short != 0.0 && !best.spray_short.is_nan() {
            let msg = format!("{} 的带子贴着站列，留不出喷涂机的直带空当", self.name);
            self.add_penalty(PenaltyKind::Spray, p.spray * best.spray_short, msg);
        }
        let seam_item = self
            .s
            .seam_free
            .as_ref()
            .is_some_and(|items| items.contains(&self.item.real()));
        if seam_item {
            let first = self.w.visits[best.geo[0].v].ch as f64;
            let last = self.w.visits[best.geo[best.geo.len() - 1].v].ch as f64;
            let far = if self.is_raw {
                (first - self.s.seam_ch).abs()
            } else {
                0.0
            } + if self.out_rate > 0.0 {
                (last - self.s.seam_ch).abs()
            } else {
                0.0
            };
            if far != 0.0 {
                self.add_penalty(
                    PenaltyKind::Seam,
                    self.s.seam_cost * far,
                    format!("{} 的段头离靠线的那条边隔 {far} 条通道", self.name),
                );
            }
        }
        // 3. 落实：地面段、高架段、出入口
        let geo = &best.geo;
        let k = geo.len();
        for i in 0..k.saturating_sub(1) {
            if let Pick::X(x) = best.cols[i] {
                let (c1, c2) = (self.w.visits[geo[i].v].ch, self.w.visits[geo[i + 1].v].ch);
                self.add_load(x, c1 as f64, c2 as f64);
            }
        }
        // 入口、每段、两段之间、出口各至多一项
        let mut parts = match self.w.parts_pool.pop() {
            Some(parts) => refill_parts(parts, 2 * k + 1),
            None => Vec::with_capacity(2 * k + 1),
        };
        let mut pending: Option<usize> = None; // 等待接到下一段的高架段
        if self.is_raw {
            let id = self.legs.len();
            let edge = self.c.entry_col(geo[0].d);
            self.legs.push(new_leg(
                self.item,
                LegKind::In(InLeg {
                    edge,
                    to: -1,
                    spray: None,
                    direct: None,
                    py: UNSET,
                    bus: None,
                    station: None,
                    stub: None,
                    pre: None,
                }),
                flow,
                id,
            ));
            pending = Some(id);
            parts.push(Part::Leg(id as u32));
        }
        let mut i = 0;
        while i < k {
            let g = &geo[i];
            let vi = g.v;
            // 喷涂时在地面接成一条的放料段 + 取料段：和下一个访问合成一段
            let g2 = if matches!(g.gap, Some(Gap::Mid | Gap::Join)) {
                Some(&geo[i + 1])
            } else {
                None
            };
            let v = &self.w.visits[vi];
            // 取放表：生产者放料，再消费者取料（接成一条的再接下一个访问的消费者）
            let c2: &[Cons] = g2.map_or(&[], |g2| &self.w.visits[g2.v].c);
            let pf = self.per_factory;
            let taps = match self.w.taps_pool.pop() {
                Some(taps) => self.refill_taps(taps, &v.p, &v.c, c2),
                None => {
                    let mut taps = Vec::with_capacity(v.p.len() + v.c.len() + c2.len());
                    for &pp in &v.p {
                        taps.push(Tap {
                            bid: self.places[pp].bid.clone(),
                            io: Io::Out,
                            rate: pf,
                        });
                    }
                    for cc in v.c.iter().chain(c2) {
                        taps.push(Tap {
                            bid: self.places[cc.p].bid.clone(),
                            io: Io::In,
                            rate: cc.d,
                        });
                    }
                    taps
                }
            };
            let a = match g2 {
                Some(g2) => jsmath::min(g.a, g2.a),
                None => g.a,
            };
            let b = match g2 {
                Some(g2) => jsmath::max(g.b, g2.b),
                None => g.b,
            };
            let spray_gap = if g.gap == Some(Gap::Out) && self.leg_spray && g2.is_none() {
                Some(SprayGap::LegOut)
            } else {
                g.gap.and_then(Gap::spray)
            };
            let gap_x = if g2.is_some() {
                Some(if g.d > 0.0 { v.tmax } else { v.tmin })
            } else if g.gap == Some(Gap::Out) && self.leg_spray {
                g.exit_x
            } else if g.gap == Some(Gap::LegIn) {
                g.entry_x
            } else {
                None
            };
            let ch = v.ch;
            let key = v.key;
            let seg_id = self.segments.len();
            self.segments.push(Segment {
                item_id: self.item,
                ch: ch as u32,
                a,
                b,
                dir: g.d,
                dout: g2.map_or(g.dout, |g2| g2.dout),
                split: g.split,
                cont: g.cont,
                fed: self.is_raw || i > 0, // 段首有上游送来的料
                entry_x: g.entry_x,
                exit_x: g2.map_or(g.exit_x, |g2| g2.exit_x),
                rate: flow,
                spray_gap,
                gap_x,
                taps,
                id: seg_id as u32,
                no_track_with: None,
                track: TRACK_UNSET,
                y: UNSET,
            });
            self.w.ch_segs[key].push((a, b));
            // 挂通道时已经按同一侧记过；同一个块又产又耗这种物品时两次记的值可能不同，要按这里的先后再记一遍
            if self.self_loop {
                let v = &self.w.visits[vi];
                let ps = v.p.clone();
                let cs: Vec<usize> = v.c.iter().map(|c| c.p).collect();
                for pp in ps {
                    self.mark_side(pp, ch, Io::Out);
                }
                for pp in cs {
                    self.mark_side(pp, ch, Io::In);
                }
                if let Some(g2) = g2 {
                    let cs2: Vec<usize> = self.w.visits[g2.v].c.iter().map(|c| c.p).collect();
                    for pp in cs2 {
                        self.mark_side(pp, ch, Io::In);
                    }
                }
            }
            if let Some(pl) = pending {
                let mut link_from = None;
                match &mut self.legs[pl].kind {
                    LegKind::In(l) => {
                        l.to = seg_id as i32;
                        // 入口那截高架紧挨段头的 5 格骑喷涂机
                        if spray_gap == Some(SprayGap::LegIn) {
                            l.spray = Some(LegSpray {
                                seg: seg_id as u32,
                                side: Io::In,
                            });
                        }
                    }
                    LegKind::Link(l) => {
                        l.to = seg_id as i32;
                        link_from = Some(l.from as usize);
                    }
                    LegKind::Out(_) => unreachable!("出口不等下一段"),
                }
                if matches!(self.legs[pl].kind, LegKind::In(_))
                    && spray_gap != Some(SprayGap::LegIn)
                    && self.s.seam_legs
                    && seam_item
                {
                    let seg = &self.segments[seg_id];
                    self.to_seam(pl, ch as f64, seg.entry_x.expect("入口段头"), -seg.dir);
                }
                // 同一个通道里前后两段（喷涂时拆开的放料段、取料段，没在地面接成一条）：两段不能同轨
                if let Some(from) = link_from {
                    if self.spray_here && self.segments[from].ch == ch as u32 {
                        self.segments[from]
                            .no_track_with
                            .get_or_insert_with(Vec::new)
                            .push(seg_id as u32);
                        self.segments[seg_id]
                            .no_track_with
                            .get_or_insert_with(Vec::new)
                            .push(from as u32);
                    }
                }
            }
            parts.push(Part::Seg(seg_id as u32));
            pending = None;
            if g2.is_some() {
                i += 1; // 下一个访问已经并进这一段
            }
            if i + 1 < k {
                let xv = match best.cols[i] {
                    Pick::X(x) => x,
                    Pick::Null => {
                        if g.dout > 0.0 {
                            self.c.x_r + 1.0
                        } else {
                            self.c.x_l
                        }
                    }
                    Pick::Join => unreachable!("接成一条的那一截已经并进这一段"),
                };
                let id = self.legs.len();
                // 这截高架紧挨段尾的 5 格骑喷涂机（elevation.js 的 sprayGapCells）
                let spray = (spray_gap == Some(SprayGap::LegOut)).then_some(LegSpray {
                    seg: seg_id as u32,
                    side: Io::Out,
                });
                self.legs.push(new_leg(
                    self.item,
                    LegKind::Link(LinkLeg {
                        from: seg_id as i32,
                        xv,
                        to: -1,
                        spray,
                    }),
                    flow,
                    id,
                ));
                pending = Some(id);
                parts.push(Part::Leg(id as u32));
            } else if self.out_rate > 0.0 {
                let id = self.legs.len();
                let edge = self.c.exit_col(g.dout);
                self.legs.push(new_leg(
                    self.item,
                    LegKind::Out(OutLeg {
                        from: seg_id as i32,
                        gap: None,
                        edge,
                        direct: None,
                        py: UNSET,
                        station: None,
                        stub: None,
                        post: None,
                    }),
                    self.out_rate,
                    id,
                ));
                if self.s.seam_legs && seam_item && spray_gap != Some(SprayGap::LegOut) {
                    let seg = &self.segments[seg_id];
                    self.to_seam(id, ch as f64, seg.exit_x.expect("出口段尾"), seg.dout);
                }
                parts.push(Part::Leg(id as u32));
            }
            i += 1;
        }
        self.chains.push(Chain {
            item_id: self.item,
            parts,
        });
    }

    /// routeGaps：研究站夹带（宇宙矩阵）：产物不挂通道。同一块里紧挨着的两台中间那一列夹一条往北流的带，各自一个 'out' 高架到成品出口
    fn route_gaps(&mut self, prod: &[usize], out: f64, count: f64) -> Result<(), RouteError> {
        for &pi in prod {
            let p = self.pos(pi);
            let g = self.g(pi);
            let cs = &p.centers;
            // 夹带那一列离研究站中心几格（本体右边第一列 3；窄格的纬度区 4，graph.js 的 gapOff）：g.gapOff ?? (g.bodyWidth + 1) / 2
            let off = g.gap_off.unwrap_or((g.body_width + 1.0) / 2.0);
            let dy_of = |slot: u32| -> Result<f64, RouteError> {
                let v = g
                    .slot_pos
                    .as_ref()
                    .and_then(|d| d.get(&slot.to_string()))
                    .ok_or_else(|| {
                        RouteError::new(format!("组 {} 没有 {slot} 号槽的位置（slotPos）", g.id))
                    })?;
                Ok(jsmath::round(v[1]))
            };
            let mut i = 0;
            while i < cs.len() {
                // 右边那台紧挨着（中心隔 6）才两台共用；配电站挖空位挪开了的各用自己右边那一列
                let pair = i + 1 < cs.len() && cs[i + 1] - cs[i] == 2.0 * off;
                let x = cs[i] + off;
                let mut taps = vec![LabTap {
                    bid: p.bid.clone(),
                    building: i as u32,
                    cx: cs[i],
                    slot: data::LAB_GAP.left,
                    dy: dy_of(data::LAB_GAP.left)?,
                    y: 0.0,
                }];
                if pair {
                    taps.push(LabTap {
                        bid: p.bid.clone(),
                        building: (i + 1) as u32,
                        cx: cs[i + 1],
                        slot: data::LAB_GAP.right,
                        dy: dy_of(data::LAB_GAP.right)?,
                        y: 0.0,
                    });
                }
                let dout = if self.ends_left || x - self.c.x_l <= self.c.x_r - x {
                    -1.0
                } else {
                    1.0
                };
                let rate = (out * taps.len() as f64) / count;
                let gi = self.lab_gaps.len();
                self.lab_gaps.push(LabGap {
                    id: gi as u32,
                    item_id: self.item,
                    bid: p.bid.clone(),
                    row: p.row,
                    x,
                    y0: 0.0,
                    y1: 0.0,
                    dout,
                    rate,
                    taps,
                });
                let id = self.legs.len();
                let edge = self.c.exit_col(dout);
                self.legs.push(new_leg(
                    self.item,
                    LegKind::Out(OutLeg {
                        from: -1,
                        gap: Some(gi as u32),
                        edge,
                        direct: None,
                        py: UNSET,
                        station: None,
                        stub: None,
                        post: None,
                    }),
                    rate,
                    id,
                ));
                self.chains.push(Chain {
                    item_id: self.item,
                    parts: vec![Part::Gap(gi as u32), Part::Leg(id as u32)],
                });
                i += if pair { 2 } else { 1 };
            }
        }
        Ok(())
    }
}

/// exactBins 里递归试切法时共用的只读数据
struct ExactEnv<'e> {
    pl: &'e [Pos],
    /// 按位置排好的生产者
    ps: &'e [usize],
    /// 按需求从大到小排好的消费者
    cs: &'e [Cons],
    sums: std::cell::OnceCell<Vec<f64>>,
    dem: &'e [f64],
    pre: &'e [f64],
    opts: &'e [Vec<usize>],
    m: usize,
    k: usize,
    pile_cap: f64,
}

impl ExactEnv<'_> {
    fn rec(
        &self,
        j: usize,
        lo: usize,
        cuts_now: &mut Vec<usize>,
        best: &mut Option<ExactBest>,
        budget: &mut usize,
    ) {
        if j == self.k - 1 {
            self.try_cuts(cuts_now, best);
            return;
        }
        for &c in &self.opts[j] {
            let left = self.k - j - 1;
            if c <= lo || self.m - c < left {
                continue;
            }
            if self.pre[c] - self.pre[lo] > self.pile_cap + TOL || *budget == 0 {
                break;
            }
            if self.pre[self.m] - self.pre[c] > left as f64 * (self.pile_cap + TOL) {
                continue;
            }
            *budget -= 1;
            cuts_now.push(c);
            self.rec(j + 1, c, cuts_now, best, budget);
            cuts_now.pop();
        }
    }

    /// 一种切法：消费者按需求从大到小放进「放得下里剩得最少」的带（放不下就放剩得最多的），再挪一个、换两个压缺口
    fn try_cuts(&self, cuts_now: &[usize], best: &mut Option<ExactBest>) {
        let (k, pre, dem, pl) = (self.k, self.pre, self.dem, self.pl);
        let n_c = self.cs.len();
        let mut bounds = vec![0];
        bounds.extend_from_slice(cuts_now);
        bounds.push(self.m);
        let mut prod = Vec::with_capacity(k);
        for j in 0..k {
            let v = pre[bounds[j + 1]] - pre[bounds[j]];
            if !(v > 0.0) || v > self.pile_cap + TOL {
                return;
            }
            prod.push(v);
        }
        let mut row_at = Vec::with_capacity(k);
        for j in 0..k {
            let mut r = 0.0;
            for i in bounds[j]..bounds[j + 1] {
                r += pl[self.ps[i]].row as f64;
            }
            row_at.push(r / (bounds[j + 1] - bounds[j]) as f64);
        }
        let mut need = vec![0.0f64; k];
        let mut at = vec![0usize; n_c];
        let gap_of = |need: &[f64]| {
            need.iter()
                .enumerate()
                .fold(0.0, |a, (j, &v)| a + jsmath::max(0.0, v - prod[j]))
        };
        // 两条带、消费块不多时把各种分法都试一遍
        if k == 2 && n_c <= 12 {
            let mut bm = 0;
            let mut bg = INF;
            // 对齐 JS。追加最高位对应的终点，保留从前到后的求和顺序与并列选择。
            let sums = self.sums.get_or_init(|| {
                let mut sums = Vec::with_capacity(1 << n_c);
                sums.push(0.0);
                for &v in dem {
                    for j in 0..sums.len() {
                        sums.push(sums[j] + v);
                    }
                }
                sums
            });
            let tot = sums[sums.len() - 1];
            for (mask, &a) in sums.iter().enumerate() {
                let g = jsmath::max(0.0, a - prod[0]) + jsmath::max(0.0, tot - a - prod[1]);
                if g < bg - TOL {
                    bg = g;
                    bm = mask;
                    if bg <= TOL {
                        break;
                    }
                }
            }
            for i in 0..n_c {
                at[i] = if bm & (1 << i) != 0 { 0 } else { 1 };
                need[at[i]] += dem[i];
            }
        } else {
            for i in 0..n_c {
                let mut pick: Option<usize> = None;
                for j in 0..k {
                    if need[j] + dem[i] <= prod[j] + TOL
                        && pick.is_none_or(|q| prod[j] - need[j] < prod[q] - need[q])
                    {
                        pick = Some(j);
                    }
                }
                if pick.is_none() {
                    for j in 0..k {
                        if pick.is_none_or(|q| prod[j] - need[j] > prod[q] - need[q]) {
                            pick = Some(j);
                        }
                    }
                }
                let q = pick.expect("至少有一条带");
                at[i] = q;
                need[q] += dem[i];
            }
        }
        let mut gap = gap_of(&need);
        // 挪一个、换两个，压缺口（最多 40 步）
        let mut it = 0;
        while it < 40 && gap > TOL {
            let mut best_gain = TOL;
            let mut mv: Option<(usize, usize, Option<usize>)> = None;
            for i in 0..n_c {
                for j in 0..k {
                    if j == at[i] {
                        continue;
                    }
                    let a = at[i];
                    let before =
                        jsmath::max(0.0, need[a] - prod[a]) + jsmath::max(0.0, need[j] - prod[j]);
                    if before <= best_gain {
                        continue;
                    }
                    let after = jsmath::max(0.0, need[a] - dem[i] - prod[a])
                        + jsmath::max(0.0, need[j] + dem[i] - prod[j]);
                    if before - after > best_gain {
                        best_gain = before - after;
                        mv = Some((i, j, None));
                    }
                    if before <= best_gain {
                        continue;
                    }
                    for i2 in 0..n_c {
                        if at[i2] != j {
                            continue;
                        }
                        let after2 = jsmath::max(0.0, need[a] - dem[i] + dem[i2] - prod[a])
                            + jsmath::max(0.0, need[j] + dem[i] - dem[i2] - prod[j]);
                        if before - after2 > best_gain {
                            best_gain = before - after2;
                            mv = Some((i, j, Some(i2)));
                        }
                    }
                }
            }
            // 两条带整个对调（各自的消费换过来）
            let mut swap_all = None;
            for a in 0..k {
                for b in a + 1..k {
                    let before =
                        jsmath::max(0.0, need[a] - prod[a]) + jsmath::max(0.0, need[b] - prod[b]);
                    let after =
                        jsmath::max(0.0, need[b] - prod[a]) + jsmath::max(0.0, need[a] - prod[b]);
                    if before - after > best_gain {
                        best_gain = before - after;
                        swap_all = Some((a, b));
                    }
                }
            }
            if let Some((a, b)) = swap_all {
                for x in at.iter_mut() {
                    *x = if *x == a {
                        b
                    } else if *x == b {
                        a
                    } else {
                        *x
                    };
                }
                need.swap(a, b);
                gap = gap_of(&need);
                it += 1;
                continue;
            }
            let Some((i, j, i2)) = mv else {
                break;
            };
            let a = at[i];
            need[a] -= dem[i];
            need[j] += dem[i];
            at[i] = j;
            if let Some(i2) = i2 {
                need[j] -= dem[i2];
                need[a] += dem[i2];
                at[i2] = a;
            }
            gap = gap_of(&need);
            it += 1;
        }
        let mut dist = 0.0;
        for i in 0..n_c {
            dist += (row_at[at[i]] - pl[self.cs[i].p].row as f64).abs();
        }
        let better = match best {
            None => true,
            Some(b) => gap < b.gap - TOL || ((gap - b.gap).abs() <= TOL && dist < b.dist),
        };
        if better {
            *best = Some(ExactBest {
                gap,
                dist,
                bounds,
                prod,
                at,
            });
        }
    }
}
