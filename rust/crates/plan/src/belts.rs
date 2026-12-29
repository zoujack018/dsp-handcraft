//! 每种物品的路线（src/plan/layout/belts.js 的 routeItems，route() 第二步）：挂通道（贪心集合覆盖）、定访问顺序和流向、
//! 落实成地面段和高架段。读 placeBlocks 写的字段，写 R2 的 beltCap、chains、legs、pileCap、rawCap、segments、sides、labGaps，
//! 加罚分；竖直列用 ctx.cols 的 bestColumn、addLoad。
//!
//! JS 是一个 1666 行的函数套 36 个内部函数、共用一百多个局部变量（加上模块级为了快复用的池子：事件池、访问池、方案池、暂存数组）。
//! 这里整理成一个结构体 Router：局部变量变字段、内部函数变方法，每次 route_items 新建一个；池子和各种表在 [`Scratch`] 里
//! （route.rs 的 RouteScratch 里一份，跨调用反复用，用之前重置）。JS 只为快记下的两样照留，都是纯缓存、不改结果：
//! 竖直列的结果（COL_SLOTS 那张表，这里按参数原样比键，不会撞）和原料带试算过的方案（plan）。
//! Rust 另外为了快（结果一样）：组号查每次建的小散列表（不用 IndexMap 的 SipHash）；两侧表是按块下标的平表，不建 IndexMap（ctx.rs 的 SideLists）；
//! 一条带的流向不逐个枚举，一层一层展开、下界比手上最好的还贵的不往下算（consider）；取放事件用到时才按块并进排好的（ensure_sorted）；
//! 交给 c 的段、高架段、链照上一次的个数先分配；调用方把用完的结果还回来时（[`Scratch::give_back`]），段的取放表（连着块号字符串）、
//! 链的 parts、两侧表接着用上一次的缓冲（不还就照常新建）。
//!
//! 和 JS 一样的地方（对拍靠它们）：段、高架段、链、罚分的先后；浮点加法的先后（流向逐层展开时的累加、动态规划、代价的式子都照抄）；
//! 稳定排序、比较函数照抄（都是按数比，自洽）。新建的高架段 py、level 先填 UNSET、shadow 空；段的 track 填 -1、y 填 UNSET（ctx.rs）。
// 照 JS 的 !(a < b)（NaN 时也成立）；下标循环照 JS 写，几个数组同一个下标
#![allow(clippy::neg_cmp_op_on_partial_ord, clippy::needless_range_loop)]
use crate::ctx::{
    side_no, RouteCtx, RouteError, SegTaps, SideLists, Stage, TapAt, TRACK_UNSET, UNSET,
};
use crate::piling::{item_pile_cap, product_cap};
use crate::positions::{Column, Columns};
use crate::shared::{track_perms, west_edge_items, west_free_items, CH_PITCH, STATION_COLS, TOL};
use model::golden::Value;
use model::graph::{Graph, ItemFlow};
use model::ids::{ItemKey, RealItem};
use model::layout::{
    Chain, Cont, InLeg, Io, LabGap, LabTap, Leg, LegKind, LegSpray, LinkLeg, OutLeg, Part, Penalty,
    PenaltyKind, Pos, Segment, Side, SprayGap,
};
use model::options::Opt;
use std::cmp::Ordering;

/// 喷增产剂时给喷涂机留的直带空当：入口（原料）或最后一个生产访问的段尾，在 1 格出入口之外再多留这么多格（JS 的注释有来由）
const SPRAY_GAP: f64 = 4.0;
/// 喷涂机骑在高架上时，那截高架的竖直列离段尾至少这么多格（窗口 5 格直带）
const LEG_WINDOW: f64 = 5.0;
/// 进口、出口各归一边时（opt.portSides），成品从右边出多算这么多格：绕得过去就绕，绕不过去（会缺料）的才留在右边
const OUT_ASIDE: f64 = 200.0;
/// 一条带的访问多于这么多个时，各段流向不再逐个枚举 2^k 种组合，改按段做动态规划（consider_chain）。
/// 代价一样；几种流向打平时挑缺口小的，逐个枚举是挑先数到的
const ENUM_K: usize = 10;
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

/// 一块挂通道时要看的几样（每次从 places、组里抄成一排，挨着放；下标同 ctx.places）
#[derive(Clone, Copy, Debug)]
struct Blk {
    /// 能挂的通道是 row..=top（没有上侧口的 top 就是 row）
    row: u32,
    top: u32,
    /// sides 的下标
    si: u32,
    /// 块号在 pos 里查到的那一块（places 的下标）
    at: u32,
    /// 取放料的各列是 tap_x[t0..t1]
    t0: u32,
    t1: u32,
    /// 是最终那几组（opt.sprayTo，吃喷过的料）
    last: bool,
    /// 占位的两端、取放料的列范围
    x0: f64,
    x1: f64,
    tmin: f64,
    tmax: f64,
    col_cap: f64,
}

/// 两个数里小的、大的：b 是 NaN 得 NaN，a 是 NaN 也留着（同 Math.min、Math.max，只差 0 和 −0 并列时给哪个）
fn lower(a: f64, b: f64) -> f64 {
    if b < a || b.is_nan() {
        b
    } else {
        a
    }
}
fn upper(a: f64, b: f64) -> f64 {
    if b > a || b.is_nan() {
        b
    } else {
        a
    }
}

/// 访问：挂在一个通道上的一组生产者、消费者（只在一条带里用；访问池的格子反复用，见 new_visit）。取放事件是各块每台工厂一个
/// （先生产者、再消费者，都按挂上的先后），用到排好的才列出来：n 是几个，s 是排好的在 sx、sv 里从哪起（None：还没排，JS 的 −1）
#[derive(Clone, Debug, Default)]
struct Visit {
    ch: usize,
    key: usize,
    p: Vec<usize>,
    c: Vec<Cons>,
    n: usize,
    s: Option<usize>,
    tmin: f64,
    tmax: f64,
    total: f64,
    /// 原料访问的取放事件之和（逐个加；None：还没算）
    sum: Option<f64>,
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

/// 一个顺序下前几段定了流向的走法（consider 逐层展开：一层一段，每段两个流向）
#[derive(Clone, Copy, Debug, Default)]
struct Pre {
    /// 末端余量、一路上最低的余量、各段总长、喷涂空当被截短几处（加法的先后和逐个走法从头算时一样）
    acc: f64,
    worst: f64,
    len: f64,
    short: f64,
    /// 缺口以外各项的下界（最后一层连缺口一起，是总代价的下界）：只拿来淘汰，不进结果
    lb: f64,
    /// 第 i 位是第 i 段的流向（1 朝左；劈开的第 0 段恒为 0）
    mask: u32,
}

/// 相邻两段之间那一截在一种流向组合下的代价
#[derive(Clone, Copy, Debug)]
struct Link {
    /// 展开时用的下界（找过竖直列以后也不改：走法的 lb 里加的是它）
    lb: f64,
    /// 真代价和挑中的列，known 之后才算数（走不通的 pick 是 Null，cost 按 5000 记）
    cost: f64,
    pick: Pick,
    known: bool,
}

const NO_LINK: Link = Link {
    lb: 0.0,
    cost: 0.0,
    pick: Pick::Null,
    known: false,
};

/// 顺序里的第 i 段（数组的下标是流向：0 朝右、1 朝左；劈开的第 0 段两格一样）和展开到这一段的走法
#[derive(Clone, Copy, Debug)]
struct Step {
    /// 这条带的第几个访问（w.vis 的下标）
    j: usize,
    /// segOf 的下标（劈开的是 -1）
    at: [i64; 2],
    d: [f64; 2],
    x_in: [f64; 2],
    x_out: [f64; 2],
    len: [f64; 2],
    short: [f64; 2],
    /// 图边那一截（第 0 段是入口、最后一段是出口）的长度，-1 是没有这一截；走不通几处
    end_len: [f64; 2],
    end_bad: [f64; 2],
    ch: f64,
    /// 和上一段之间那一截跨过的通道、四种流向组合的代价（上一段的流向是第 0 位、这一段的是第 1 位）
    ap: f64,
    link: [Link; 4],
    /// 走法是 pre[from..to]，其中 from..mid 是这一段朝右的；都按 mask 从小到大
    from: usize,
    mid: usize,
    to: usize,
}

const NO_STEP: Step = Step {
    j: 0,
    at: [-1; 2],
    d: [0.0; 2],
    x_in: [0.0; 2],
    x_out: [0.0; 2],
    len: [0.0; 2],
    short: [0.0; 2],
    end_len: [-1.0; 2],
    end_bad: [0.0; 2],
    ch: 0.0,
    ap: 0.0,
    link: [NO_LINK; 4],
    from: 0,
    mid: 0,
    to: 0,
};

/// 一个访问按一个流向、从余量 acc 开始走一遍的结果：走完剩多少、途中最低多少（和 0 取小的）。acc 按位比
#[derive(Clone, Copy, Debug)]
struct Pass {
    acc: Option<u64>,
    end: f64,
    low: f64,
}

const NO_PASS: Pass = Pass {
    acc: None,
    end: 0.0,
    low: 0.0,
};

/// 依次加上各个取放事件：(加完是多少, 途中最低多少，和 0 取小的)
fn run_events(acc: f64, evs: &[f64]) -> (f64, f64) {
    let mut end = acc;
    let mut low = 0.0;
    for &v in evs {
        end += v;
        low = if end < low { end } else { low };
    }
    // 同 Math.min：途中有 NaN 就得 NaN（加到哪一步出现的 NaN 都留到最后）；余量从 0 加起，不会是 -0
    (end, if end.is_nan() { end } else { low })
}

/// 上一段 p 和这一段 st 之间那一截，流向组合 c：方向把竖直列夹空了的当场就知道走不通，别的先估下界。
/// xl、xr 是竖直列能用的左右两端，g0min 是列离上一段段尾至少几格
fn link_low(p: &Step, st: &Step, c: usize, xl: f64, xr: f64, g0min: f64) -> Link {
    let (b0, b1) = (c & 1, c >> 1);
    let (xs, xd) = (p.x_out[b0], st.x_in[b1]);
    let (d0, d1) = (p.d[b0], st.d[b1]);
    // 同 col_room（方向都是 ±1）
    let lo = upper(
        if d0 > 0.0 { upper(xl, xs + g0min) } else { xl },
        if d1 < 0.0 { xd + 1.0 } else { xl },
    );
    let hi = lower(
        if d0 < 0.0 { lower(xr, xs - g0min) } else { xr },
        if d1 > 0.0 { xd - 1.0 } else { xr },
    );
    if lo > hi {
        return Link {
            lb: 5000.0,
            cost: 5000.0,
            pick: Pick::Null,
            known: true,
        };
    }
    // bestColumn 的代价至少是两头的横向距离，离哪头不到 2 格就多 3：同向时列夹在两头中间，反向时列在两头的同一边、至少隔 1 格
    let dx = (xd - xs).abs();
    let base = if d0 != d1 {
        dx + 4.0
    } else if dx < 3.0 {
        dx + 6.0
    } else if dx < 4.0 {
        dx + 3.0
    } else {
        dx
    };
    Link {
        lb: lower(5000.0, base + st.ap + 2.0),
        ..NO_LINK
    }
}

/// splitFlow 分出的一条带
struct FlowPart {
    p: Vec<usize>,
    c: Vec<Cons>,
    out: f64,
    rate: f64,
}

/// 跨线两块接起来时，一种料一边最多几个口（crossline.js 的西边主干）
const OUT_LANES: usize = 3;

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

/// 还没挂上通道的一块（attach）
#[derive(Clone, Copy)]
struct Todo {
    /// 这条带的第几块（生产者在前）、ctx.places 的下标
    i: u32,
    p: u32,
    /// 挂到下方、上方通道时的 colDemand
    low: i32,
    high: i32,
    /// 这一轮：0 够不着挑中的通道，1 够得着但会挤爆分拣器列、另一侧还有余地，2 挂上
    sel: u8,
}

/// 一个通道这一轮能覆盖几块、几个生产者、横向范围、挤爆几处分拣器列（attach）
#[derive(Clone, Copy)]
struct Reach {
    n: i32,
    prod: i32,
    lo: f64,
    hi: f64,
    cols: f64,
}

const NO_REACH: Reach = Reach {
    n: 0,
    prod: 0,
    lo: INF,
    hi: -INF,
    cols: 0.0,
};

impl Reach {
    /// 加上一块：这一侧已经要用 dem 种分拣器
    fn add(&mut self, b: &Blk, dem: i32, prod: bool) {
        self.n += 1;
        self.prod += i32::from(prod);
        self.lo = lower(self.lo, b.tmin);
        self.hi = upper(self.hi, b.tmax);
        self.cols += upper(0.0, dem as f64 + 1.0 - b.col_cap);
    }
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
    /// crowdWeight ≥ 0（图宽也是有限的数）：试算可以按下界提前放弃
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
    /// 每块挂通道时要看的（ctx.places 的先后），和它们取放料的各列（每台工厂的中心 + tap，从左到右）
    blks: Vec<Blk>,
    tap_x: Vec<f64>,
    /// 各行的块（rows 的先后，pos.get(块号)）挨着放：(x0, x1, sides 的下标)，第 r 行是 row_at[r]..row_at[r + 1]
    row_blks: Vec<(f64, f64, u32)>,
    row_at: Vec<u32>,
    /// 这一行的 x0 从左到右只增不减
    row_inc: Vec<bool>,
    /// faceOf 记下的（按 sides 的下标）：对面一行里横向重叠的块（sides 的下标）是 face_pool 的 [0]..[1]（下面一行的块，
    /// 看它们的上侧）和 [1]..[2]（上面一行的，看下侧）；[0] 是 NO 时还没算
    faces: Vec<[u32; 3]>,
    face_pool: Vec<u32>,
    /// 通道 → 已排下的地面段 (a, b)（估算轨道占用）
    ch_segs: Vec<Vec<(f64, f64)>>,
    /// 两侧表、各段的取放口：跑的时候记在这里，跑完整张挪给 c；结果还回来时又放回这里，下一次覆盖着写
    sides: SideLists,
    taps: SegTaps,
    /// 组号的小散列表（每次按 graph.by_id 的键建，开放寻址、至多半满）：格里是 by_id 的下标 + 1，0 是空格
    gid_slots: Vec<u32>,
    /// by_id 的下标 → blocksOf 的下标（NO：这组没有块）
    gid_bo: Vec<u32>,
    /// blocksOf 每一组的块在哪几行：(最小, 最大)
    bo_rows: Vec<(i64, i64)>,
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
    /// 排好的取放事件（SX、SV），每条带从头用
    sx: Vec<f64>,
    sv: Vec<f64>,
    /// 访问池（前 n_visits 格是这条带的）
    visits: Vec<Visit>,
    /// 试算过的方案（前 n_tried 格是这条带的）
    tried: Vec<Tried>,
    /// 这条带的访问（routeFlow 挂好的先后）
    tv: Vec<usize>,
    /// attach 的表：还没挂上的块、各通道
    todo: Vec<Todo>,
    reach: Vec<Reach>,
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
    /// 逐层展开用的：各层的走法接在一起、每段一项、这几层照哪个顺序建的、每个访问每个流向最近走过的一遍
    pre: Vec<Pre>,
    steps: Vec<Step>,
    order: Vec<usize>,
    passes: Vec<Pass>,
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
    picks: Vec<Pick>,
    lk: Vec<Option<Option<Column>>>,
    b_at: Vec<i64>,
    b_j: Vec<usize>,
    b_cols: Vec<Pick>,

    // ---------- 还回来的布线结果（[`Scratch::give_back`]）：缓冲留给下一次覆盖着写 ----------
    segs: Vec<Segment>,
    /// 链的 parts
    parts_pool: Vec<Vec<Part>>,
}

impl Scratch {
    /// planChain 的表按访问个数 k 取够长的（用之前都先写好，多出来的不清）
    fn fit(&mut self, k: usize) {
        if self.b_j.len() < k {
            self.ga.resize(2 * k * k, 0.0);
            self.gb.resize(2 * k * k, 0.0);
            self.gh.resize(2 * k * k, 0);
            self.gd.resize(2 * k * k, false);
            self.b_at.resize(k, 0);
            self.b_j.resize(k, 0);
            self.b_cols.resize(k, Pick::Null);
            self.steps.resize(k, NO_STEP);
            self.order.resize(k, 0);
            self.passes.resize(2 * k, NO_PASS);
        }
        if k > ENUM_K && self.lk.len() < 4 * k {
            self.m_at.resize(k, 0);
            self.picks.resize(k, Pick::Null);
            self.m_ch.resize(k, 0.0);
            self.m_in.resize(k, 0.0);
            self.m_out.resize(k, 0.0);
            self.m_d.resize(k, 0.0);
            self.m_dout.resize(k, 0.0);
            self.ta.resize(2 * k, 0);
            self.ti.resize(2 * k, 0.0);
            self.to.resize(2 * k, 0.0);
            self.ap.resize(k, 0.0);
            self.lk.resize(4 * k, None);
        }
    }

    /// 两侧表里块 b 朝着通道 ch 的那一侧记上这种物品（同 Map.set：记过的改值、位置不变）
    fn side_set(&mut self, item: ItemKey, b: &Blk, ch: usize, io: Io) {
        let side = if ch != b.row as usize {
            Side::Top
        } else {
            Side::Bottom
        };
        self.sides.set(side_no(b.si as usize, side), item, io);
    }

    /// 用完的布线结果还回来（route.rs 的 RouteScratch::give_back 调；可以不还，结果一样）：段、取放口、链的 parts、
    /// 两侧表的缓冲留给下一次覆盖着写，省得一次次分配、释放
    pub fn give_back(
        &mut self,
        mut segments: Vec<Segment>,
        taps: SegTaps,
        chains: Vec<Chain>,
        sides: SideLists,
    ) {
        segments.clear();
        self.segs = segments;
        self.taps = taps;
        for ch in chains {
            if self.parts_pool.len() < POOL_MAX {
                self.parts_pool.push(ch.parts);
            }
        }
        self.sides = sides;
    }
}

/// routeItems 的全部状态（缓冲在调用方的 Scratch 里）
struct Router<'r, 'a> {
    c: &'r RouteCtx<'a>,
    graph: &'a Graph,
    opt: &'a Opt,
    places: &'r [Pos],
    /// addLoad、bestColumn 的状态（从 ctx 借出来，跑完还回去）
    cols: &'r mut Columns,
    s: Setup<'a>,
    w: &'r mut Scratch,

    // ---------- 写进 c 的（两侧表在 w.sides） ----------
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
    /// 这种物品的流量都是有限的数
    rates_ok: bool,
    /// 访问池、试算记录用了几格
    n_visits: usize,
    n_tried: usize,

    // ---------- planChain 这一次的状态 ----------
    vk: usize,
    gap_at: i64,
    raw_skip: bool,
    /// 数都是有限的、没有代价是负的那一项：可以按下界淘汰走法
    can_cut: bool,
    /// 有的段站列截完可能是负长度：没展开完的走法不能按下界淘汰
    neg_len: bool,
    /// 照 w.order 建好了几层（下一个顺序前面几个访问一样时接着用）
    built: usize,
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
    belt_cap: f64,
    pile_cap: f64,
    raw_cap: f64,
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
    let mut cols = std::mem::take(&mut c.cols);
    let mut r = Router::new(c, &mut cols, sc);
    let res = r.run();
    let out = r.finish();
    c.cols = cols;
    res?;
    c.penalties.0.extend(out.penalties);
    c.belt_cap = out.belt_cap;
    c.chains = out.chains;
    c.legs = out.legs;
    c.pile_cap = out.pile_cap;
    c.raw_cap = out.raw_cap;
    c.segments = out.segments;
    c.taps = std::mem::take(&mut sc.taps);
    c.sides = std::mem::take(&mut sc.sides);
    // 没有夹带的线不写（c 里占着位）
    if !out.lab_gaps.is_empty() {
        c.lab_gaps = Some(out.lab_gaps);
    }
    c.stage = Stage::Routed;
    Ok(())
}

/// 这几块在哪几行：(最小, 最大)。一块都没有时最小的比最大的大得多
fn rows_of(blks: &[Blk], ps: &[usize]) -> (i64, i64) {
    ps.iter().fold((1 << 40, -1), |(lo, hi), &p| {
        let row = blks[p].row as i64;
        (lo.min(row), hi.max(row))
    })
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
    fn new(c: &'r RouteCtx<'a>, cols: &'r mut Columns, w: &'r mut Scratch) -> Self {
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
            can_prune: opt.crowd_weight >= 0.0 && (c.x_r - c.x_l).is_finite(),
            belt_cap,
            raw_cap,
            pile_cap,
            pile_all: pile_cap,
            slot: speed * 60.0,
        };
        // placeBlocks 按 rows 的先后放块、记 pos，第 k 块在 pos 的第 k 项：先比一下块号（不用散列），对不上再查
        w.blks.clear();
        w.tap_x.clear();
        for (k, p) in places.iter().enumerate() {
            let (si, at) = match c.pos.get_index(k) {
                Some((b, &at)) if same_str(b, &p.bid) => (k, at),
                _ => {
                    let full = c.pos.get_full(&p.bid);
                    let (si, _, &at) = full.expect("placeBlocks 把每一块都放进了 pos");
                    (si, at)
                }
            };
            let g = c.graph.group(p.g);
            let t0 = w.tap_x.len() as u32;
            w.tap_x.extend(p.centers.iter().map(|&x| x + g.tap));
            w.blks.push(Blk {
                row: p.row,
                top: p.row + u32::from(g.no_top != Some(true)),
                si: si as u32,
                at: at as u32,
                t0,
                t1: w.tap_x.len() as u32,
                last: s
                    .spray_to
                    .is_some_and(|to| to.iter().any(|g| same_str(g, &p.gid))),
                x0: p.x0,
                x1: p.x1,
                tmin: p.tmin,
                tmax: p.tmax,
                col_cap: g.col_cap,
            });
        }
        w.row_blks.clear();
        w.row_at.clear();
        w.row_at.push(0);
        w.row_inc.clear();
        let mut t = 0;
        for row in c.rows {
            let (mut inc, mut left) = (true, -INF);
            for bid in row {
                let k = match c.pos.get_index(t) {
                    Some((b, &k)) if same_str(b, bid) => k,
                    _ => c.pos[bid.as_str()],
                };
                let b = &w.blks[k];
                w.row_blks.push((b.x0, b.x1, b.si));
                inc &= b.x0 >= left;
                left = b.x0;
                t += 1;
            }
            w.row_inc.push(inc);
            w.row_at.push(w.row_blks.len() as u32);
        }
        let n_pos = c.pos.len();
        w.faces.clear();
        w.faces.resize(n_pos, [NO; 3]);
        w.face_pool.clear();
        w.sides.reset(n_pos);
        w.taps.clear();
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
        w.fit(4);
        // 上一次记下的竖直列都作废
        w.col_gen += 1;
        let n_out = w.n_out;
        let mut segments = std::mem::take(&mut w.segs);
        segments.reserve(n_out[0]);
        Router {
            c,
            graph: c.graph,
            opt,
            places,
            cols,
            s,
            w,
            segments,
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
            rates_ok: false,
            n_visits: 0,
            n_tried: 0,
            vk: 0,
            gap_at: -1,
            raw_skip: false,
            can_cut: false,
            neg_len: false,
            built: 0,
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

    fn finish(self) -> Output {
        self.w.n_out = [self.segments.len(), self.legs.len(), self.chains.len()];
        Output {
            belt_cap: self.s.belt_cap,
            pile_cap: self.s.pile_all,
            raw_cap: self.s.raw_cap,
            segments: self.segments,
            legs: self.legs,
            chains: self.chains,
            lab_gaps: self.lab_gaps,
            penalties: self.penalties,
        }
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
        let Scratch { bo_rows, blks, .. } = &mut *self.w;
        bo_rows.clear();
        bo_rows.extend(self.c.blocks_of.values().map(|ps| rows_of(blks, ps)));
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
        let rows = |gr: (u32, u32), gid: &str| match gr.1 {
            NO => Ok(rows_of(&self.w.blks, self.blocks_at(gr, gid)?)),
            j => Ok(self.w.bo_rows[j as usize]),
        };
        let (mut lo, mut hi) = rows(self.gref(t, 0), &f.producer)?;
        for (j, cn) in f.consumers.iter().enumerate() {
            if cn.to == "OUT" {
                continue;
            }
            let (a, b) = rows(self.gref(t, 1 + j), &cn.to)?;
            (lo, hi) = (lo.min(a), hi.max(b));
        }
        let both = if hi == lo {
            2
        } else if hi - lo == 1 {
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
        self.rates_ok = self.is_raw || self.per_factory.is_finite();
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
            let d = cn.rate / g.count;
            self.rates_ok &= d.is_finite();
            for &p in bs {
                cons.push(Cons { p, d });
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

    /// 进口、出口各归一边（opt.portSides；ports.rs 的 gather_ports 接着排口）：原料都从右边进，成品尽量从左边出
    fn sides_on(&self) -> bool {
        self.opt.port_sides && !self.c.side && !self.s.free_ends
    }

    // ---------------------------------------------------------------- 挂通道

    /// 这个消费者是最终那几组（吃喷过的料）
    fn to_final(&self, cc: &Cons) -> bool {
        self.w.blks[cc.p].last
    }

    /// near：第 fr 行里和 [x0, x1] 横向重叠的块（sides 的下标），接在 face_pool 后面
    fn near(&mut self, x0: f64, x1: f64, fr: i64) {
        if fr >= 0 && (fr as usize) < self.c.r {
            let w = &mut self.w;
            let row = w.row_at[fr as usize] as usize..w.row_at[fr as usize + 1] as usize;
            let inc = w.row_inc[fr as usize];
            for &(a, b, si) in &w.row_blks[row] {
                if inc && a > x1 {
                    break; // 后面的更靠右
                }
                if a <= x1 && b >= x0 {
                    w.face_pool.push(si);
                }
            }
        }
    }

    /// faceOf：块的两侧表和对面一行里重叠的块，按块号只算一次
    fn face_of(&mut self, p: usize) {
        let b = self.w.blks[p];
        let si = b.si as usize;
        if self.w.faces[si][0] == NO {
            let row = b.row as i64;
            let start = self.w.face_pool.len() as u32;
            self.near(b.x0, b.x1, row - 1);
            let mid = self.w.face_pool.len() as u32;
            self.near(b.x0, b.x1, row + 1);
            self.w.faces[si] = [start, mid, self.w.face_pool.len() as u32];
        }
    }

    /// colDemand：块 si 挂到下方、上方通道时，这一列附近已经要用的分拣器种数（本侧已接的物品数、对面一行重叠块里最多的物品数取大的），
    /// 两侧一起算
    fn col_demands(&self, si: usize) -> (i32, i32) {
        let w = &self.w;
        let [start, mid, end] = w.faces[si];
        debug_assert!(start != NO, "faceOf 算过");
        let n = |i: usize, side: Side| w.sides.len_of(side_no(i, side)) as i32;
        let mut low = n(si, Side::Bottom);
        for &q in &w.face_pool[start as usize..mid as usize] {
            low = low.max(n(q as usize, Side::Top));
        }
        let mut high = n(si, Side::Top);
        for &q in &w.face_pool[mid as usize..end as usize] {
            high = high.max(n(q as usize, Side::Bottom));
        }
        (low, high)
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

    /// 块 p 有几个取放事件（每台工厂一个）
    fn n_taps(&self, p: usize) -> usize {
        let b = &self.w.blks[p];
        (b.t1 - b.t0) as usize
    }

    /// 访问池里的下一格（成员清空），返回下标
    fn new_visit(&mut self, ch: usize, key: usize, tmin: f64, tmax: f64) -> usize {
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
        v.n = 0;
        v.s = None;
        v.tmin = tmin;
        v.tmax = tmax;
        v.total = 0.0;
        v.sum = None;
        v.cuts.clear();
        v.cuts_done = false;
        n
    }

    /// makeVisit：访问 src 里 fp 留下的生产者、fc 留下的消费者（先后不变）成一个新访问
    fn make_visit(
        &mut self,
        ch: usize,
        src: usize,
        fp: impl Fn(&Self, usize) -> bool,
        fc: impl Fn(&Self, &Cons) -> bool,
    ) -> usize {
        let v = self.new_visit(ch, ch, INF, -INF);
        let mut n = 0;
        let mut tmin = INF;
        let mut tmax = -INF;
        for t in 0..self.w.visits[src].p.len() {
            let p = self.w.visits[src].p[t];
            if !fp(self, p) {
                continue;
            }
            self.w.visits[v].p.push(p);
            n += self.n_taps(p);
            tmin = jsmath::min(tmin, self.w.blks[p].tmin);
            tmax = jsmath::max(tmax, self.w.blks[p].tmax);
        }
        for t in 0..self.w.visits[src].c.len() {
            let cc = self.w.visits[src].c[t];
            if !fc(self, &cc) {
                continue;
            }
            self.w.visits[v].c.push(cc);
            n += self.n_taps(cc.p);
            tmin = jsmath::min(tmin, self.w.blks[cc.p].tmin);
            tmax = jsmath::max(tmax, self.w.blks[cc.p].tmax);
        }
        let nv = &mut self.w.visits[v];
        nv.n = n;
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
            let p = &self.w.blks[p];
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
            |r, p| (r.w.blks[p].row as usize != ch) == lower,
            |r, c| (r.w.blks[c.p].row as usize != ch) == lower,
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
        let n_p = prod_blocks.len();
        let mut left = std::mem::take(&mut self.w.todo);
        let mut reach = std::mem::take(&mut self.w.reach);
        left.clear();
        // 这条带的块能挂的通道都在 k_lo..=k_hi 里，reach[k − k_lo] 是通道 k
        let mut k_lo = self.c.r;
        let mut k_hi = 0;
        let all = prod_blocks.iter().copied().chain(cons.iter().map(|c| c.p));
        for (i, p) in all.enumerate() {
            self.face_of(p);
            let b = &self.w.blks[p];
            k_lo = k_lo.min(b.row as usize);
            k_hi = k_hi.max(b.top as usize);
            left.push(Todo {
                i: i as u32,
                p: p as u32,
                low: 0,
                high: 0,
                sel: 0,
            });
        }
        while !left.is_empty() {
            // 每个通道：能覆盖几个块、其中几个生产者、横向范围，以及挂过来会挤爆几处分拣器列
            reach.clear();
            reach.resize(k_hi - k_lo + 1, NO_REACH);
            for t in &mut left {
                let b = &self.w.blks[t.p as usize];
                (t.low, t.high) = self.col_demands(b.si as usize);
                let r = b.row as usize - k_lo;
                let prod = (t.i as usize) < n_p;
                reach[r].add(b, t.low, prod);
                if b.top > b.row {
                    reach[r + 1].add(b, t.high, prod);
                }
            }
            // 覆盖得多的通道优先；一样多时先挑分拣器列更宽裕的，再挑已有地面段更少的、有生产者的，最后挑通道号大的
            let mut best: Option<usize> = None;
            let mut pv = 0.0;
            let mut pl: i32 = -1;
            for (k, q) in reach.iter().enumerate() {
                if q.n == 0 {
                    continue;
                }
                // 会挤爆分拣器列的挂法，宁可多经过一个通道：每挤爆一处按少覆盖两个块算
                let sv = q.n as f64 - 2.0 * q.cols;
                let mut load = -1;
                let better = match best.map(|c| &reach[c]) {
                    None => true,
                    Some(_) if sv > pv => true,
                    Some(_) if sv != pv => false,
                    Some(c) if q.cols != c.cols => q.cols < c.cols,
                    Some(c) => {
                        if pl < 0 {
                            pl = self.load_of(k_lo + best.expect("有挑中的"), c.lo, c.hi);
                        }
                        load = self.load_of(k_lo + k, q.lo, q.hi);
                        load < pl || (load == pl && q.prod >= c.prod)
                    }
                };
                if better {
                    best = Some(k);
                    pv = sv;
                    pl = load;
                }
            }
            let at = best.expect("还有块没挂，总有通道够得着");
            let ch = k_lo + at;
            // 这个块挂过来会挤爆分拣器列、而另一侧还有余地时，先不挂，留给下一轮（一个都挂不上时就不挑了）
            let mut need = 1;
            for t in &mut left {
                let b = &self.w.blks[t.p as usize];
                let (row, top) = (b.row as usize, b.top as usize);
                if row != ch && top != ch {
                    t.sel = 0;
                    continue;
                }
                let (here, there, other) = if row == ch {
                    (t.low, t.high, top)
                } else {
                    (t.high, t.low, row)
                };
                let fit = top == row
                    || !(here as f64 + 1.0 > b.col_cap
                        && there as f64 + 1.0 <= b.col_cap
                        && reach[other - k_lo].n != 0);
                t.sel = 1 + u8::from(fit);
                need = need.max(t.sel);
            }
            let v = self.new_visit(ch, ch, INF, -INF);
            let mut n_ev = 0;
            let mut tmin = INF;
            let mut tmax = -INF;
            let mut kept = 0;
            for t in 0..left.len() {
                let todo = left[t];
                if todo.sel < need {
                    left[kept] = todo;
                    kept += 1;
                    continue;
                }
                let (i, p) = (todo.i as usize, todo.p as usize);
                let prod = i < n_p;
                // 立刻记上，后面的块据此判断列是否够用
                self.mark_side(p, ch, if prod { Io::Out } else { Io::In });
                if prod {
                    self.w.visits[v].p.push(p);
                } else {
                    self.w.visits[v].c.push(cons[i - n_p]);
                }
                let b = &self.w.blks[p];
                n_ev += (b.t1 - b.t0) as usize;
                tmin = lower(tmin, b.tmin);
                tmax = upper(tmax, b.tmax);
            }
            left.truncate(kept);
            let nv = &mut self.w.visits[v];
            nv.n = n_ev;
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
        self.w.todo = left;
        self.w.reach = reach;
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
                    let u = self.new_visit(ch, key, f64::NAN, f64::NAN);
                    rb.units.push(u);
                    rb.fresh.push(u);
                    cur = Some(u);
                }
                let u = cur.expect("刚建好");
                self.w.visits[u].c.push(cc);
                self.w.visits[u].total += need;
                self.w.visits[u].n += self.n_taps(cc.p);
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
        // 几条带时都从同一边进：左右各试算一遍取便宜的那边（接物流站时不限；开侧边总线、进出口各归一边时一律从右边进）
        if self.sides_on() && !self.ends_left {
            self.raw_side = 1;
        } else if (self.opt.same_side || self.opt.group_ports)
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
        if out != 0.0
            && self
                .opt
                .west_items
                .as_ref()
                .is_some_and(|w| w.contains(&self.item.real()))
        {
            self.gather_out(&mut bins, out);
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

    /// gatherOut：跨线的块往对面送的料，一边最多收 OUT_LANES 个口，余量摊在更多条带上的攒到富余最多的那几条上。从这几条带上把消费者
    /// 挪给别的放得下的带（先挪要得多的），挪不动就拿要得多的换别的带上要得少的，到富余够送为止。只在放得下时挪、换，不添缺口
    fn gather_out(&self, bins: &mut [Bin], out: f64) {
        if bins.len() <= OUT_LANES {
            return;
        }
        let pl = self.places;
        let need = |c: &Cons| c.d * pl[c.p].n;
        let room = |b: &Bin| b.prod - b.need;
        let mut order: Vec<usize> = (0..bins.len()).collect();
        order.sort_by(|&x, &y| by_num(room(&bins[y]) - room(&bins[x])));
        let (mut n, mut sum) = (0, 0.0); // 要得多、OUT_LANES 条装不下的，装得下几条就几条
        while n < bins.len() && (n < OUT_LANES || sum < out - TOL) {
            sum += bins[order[n]].prod;
            n += 1;
        }
        if n == bins.len() {
            return;
        }
        let (hubs, rest) = order.split_at(n);
        let mut left = 40;
        while left > 0 && hubs.iter().fold(0.0, |a, &b| a + room(&bins[b])) < out - TOL {
            left -= 1;
            let mut gain = TOL;
            let mut best: Option<(usize, usize, usize, Option<usize>)> = None;
            for &hub in hubs {
                for (i, c) in bins[hub].c.iter().enumerate() {
                    let dem = need(c);
                    if dem <= gain {
                        continue;
                    }
                    for &b in rest {
                        let spare = room(&bins[b]);
                        if dem <= spare + TOL {
                            if dem > gain {
                                gain = dem;
                                best = Some((hub, i, b, None));
                            }
                            continue;
                        }
                        for (j, other) in bins[b].c.iter().enumerate() {
                            let d = dem - need(other);
                            if d > gain && d <= spare + TOL {
                                gain = d;
                                best = Some((hub, i, b, Some(j)));
                            }
                        }
                    }
                }
            }
            let Some((hub, from, to, back)) = best else {
                break;
            };
            let c = bins[hub].c.remove(from);
            if let Some(j) = back {
                let other = bins[to].c.remove(j);
                bins[hub].c.push(other);
            }
            bins[to].c.push(c);
            bins[hub].need -= gain;
            bins[to].need += gain;
        }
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
            let b = &self.w.blks[p];
            xs.extend_from_slice(&self.w.tap_x[b.t0 as usize..b.t1 as usize]);
        }
        xs.sort_by(f64::total_cmp);
        self.ensure_sorted(vi);
        let v = &mut self.w.visits[vi];
        let n = v.n;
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

    /// sortEv：访问的取放事件按流向排好（每个访问只排一次）：向右流 x 从小到大、同一列先放后取；向左流把向右流的按 x 分组倒过来。
    /// 块里各列本来就从左到右，一块一块地并进排好的（和逐个插入排出来的一样，稳定）
    fn ensure_sorted(&mut self, vi: usize) {
        if self.w.visits[vi].s.is_some() {
            return;
        }
        let w = &mut self.w;
        let s = w.sx.len();
        let v = &mut w.visits[vi];
        v.s = Some(s);
        let n = v.n;
        w.sx.resize(s + 2 * n, 0.0);
        w.sv.resize(s + 2 * n, 0.0);
        let (sx, back_x) = w.sx[s..].split_at_mut(n);
        let (sv, back_v) = w.sv[s..].split_at_mut(n);
        let pf = self.per_factory;
        let mut m = 0; // 排好了几个
        let blocks = (v.p.iter().map(|&p| (p, pf))).chain(v.c.iter().map(|c| (c.p, -c.d)));
        for (p, val) in blocks {
            let b = &w.blks[p];
            let xs = &w.tap_x[b.t0 as usize..b.t1 as usize];
            // 从右往左并：排好的里在新的这个右边的（同一列里值更小的也算）往后挪，腾出来的格放新的
            let mut i = m;
            let mut to = m + xs.len();
            m = to;
            for &x in xs.iter().rev() {
                while i > 0 && (sx[i - 1] > x || (sx[i - 1] == x && sv[i - 1] < val)) {
                    i -= 1;
                    to -= 1;
                    sx[to] = sx[i];
                    sv[to] = sv[i];
                }
                to -= 1;
                sx[to] = x;
                sv[to] = val;
            }
        }
        // 倒过来抄一遍，再把同一列的几个换回原来的先后
        for ((bx, bv), (&x, &v)) in back_x
            .iter_mut()
            .zip(&mut *back_v)
            .zip(sx.iter().zip(&*sv).rev())
        {
            (*bx, *bv) = (x, v);
        }
        let mut i = 0;
        while i + 1 < n {
            let mut j = i + 1;
            while j < n && back_x[j] == back_x[i] {
                j += 1;
            }
            if j > i + 1 {
                back_v[i..j].reverse();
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

    /// 出段、进段的方向和图的两边给两段之间的竖直列留了地方没有
    fn col_room(&self, xs: f64, d0: f64, xd: f64, d1: f64, g0min: f64) -> bool {
        let mut lo = self.c.x_l;
        let mut hi = self.c.x_r + 1.0;
        if d0 > 0.0 {
            lo = jsmath::max(lo, xs + g0min);
        } else if d0 < 0.0 {
            hi = jsmath::min(hi, xs - g0min);
        } else {
            return false;
        }
        if d1 > 0.0 {
            hi = jsmath::min(hi, xd - 1.0);
        } else if d1 < 0.0 {
            lo = jsmath::max(lo, xd + 1.0);
        } else {
            return false;
        }
        !(lo > hi)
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
        if !self.col_room(xs, d0, xd, d1, g0min) {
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

    /// 原料访问的取放事件之和：逐台工厂加（原料带只有消费者），记在访问上
    fn raw_sum(&mut self, vi: usize) -> f64 {
        let mut sum = 0.0;
        for cc in &self.w.visits[vi].c {
            for _ in 0..self.n_taps(cc.p) {
                sum += -cc.d;
            }
        }
        self.w.visits[vi].sum = Some(sum);
        sum
    }

    /// planChain：访问是 w.vis（原料带是一组单元，产物带是这条带的全部访问）。枚举顺序和流向，取供给缺口最小、带子最短的方案，
    /// 写进 w.plan；没有方案时返回 false（JS 的 null）
    fn plan_chain(&mut self) -> bool {
        let k = self.w.vis.len();
        let mut flow = self.rate;
        if self.is_raw {
            flow = 0.0;
            for t in 0..k {
                let vi = self.w.vis[t];
                flow -= match self.w.visits[vi].sum {
                    Some(sum) => sum,
                    None => self.raw_sum(vi),
                };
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
        let mut n_n = 0;
        let mut any_c = false;
        if self.spray_here {
            for &vi in &self.w.vis {
                let v = &self.w.visits[vi];
                if !v.p.is_empty() {
                    n_p += 1;
                } else if !v.c.is_empty() {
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
        self.gap_at = if !self.is_raw && any_c {
            (n_p + n_n) as i64 - 1
        } else {
            -1
        };
        self.raw_spray = self.spray_here && self.is_raw && n_n == 0;
        self.has = false;
        self.can_cut = false;
        self.neg_len = false;
        self.built = 0;
        // 只有一个访问时不用逐层展开的那些
        if k > 1 {
            let mut finite = self.s.can_prune && self.rates_ok && self.out_rate.is_finite();
            for &vi in &self.w.vis {
                let v = &self.w.visits[vi];
                finite &= (v.tmax - v.tmin).is_finite();
                self.neg_len |= !(v.tmin <= v.tmax) || (self.c.side && v.tmax < STATION_COLS - 1.0);
            }
            self.can_cut = finite;
            self.w.fit(k);
            if k <= ENUM_K {
                self.w.passes[..2 * k].fill(NO_PASS);
            }
        }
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

    /// 比目前最好的好
    fn better(&self, cost: f64) -> bool {
        !self.has || cost < self.b_cost - TOL
    }

    /// 记成目前最好的（各段的 b_at、b_j、b_cols 由调用的地方写）
    fn keep(
        &mut self,
        cost: f64,
        shortfall: f64,
        bad: f64,
        spray_short: f64,
        split: Option<SplitHead>,
    ) {
        self.has = true;
        self.b_cost = cost;
        self.b_shortfall = shortfall;
        self.b_bad = bad;
        self.b_spray = spray_short;
        if let Some(h) = split {
            self.b_sa = h.a;
            self.b_sb = h.b;
            self.b_sm = Some(h.m);
            self.b_scont = h.cont;
            self.b_sdout = h.dout;
            self.b_sexit_x = h.exit_x;
        }
    }

    /// 和目前最好的比，好就记下（considerChain 的结尾）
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
        if self.better(cost) {
            self.keep(cost, shortfall, bad, spray_short, split);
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
            n += v.n;
            if n > 4096 || !(v.tmin <= v.tmax) || (self.c.side && v.tmax < STATION_COLS - 1.0) {
                return INF;
            }
            let prods = v.p.iter().map(|&p| (p, self.per_factory));
            for (p, x) in prods.chain(v.c.iter().map(|c| (c.p, -c.d))) {
                if !(x.abs() <= 65536.0) {
                    return INF;
                }
                if vi != head {
                    for _ in 0..self.n_taps(p) {
                        sum += x;
                    }
                }
            }
        }
        sum + 1.0 / 512.0
    }

    /// 一段都没走时的走法
    fn root(&self) -> Pre {
        Pre {
            acc: if self.is_raw { INF } else { 0.0 },
            ..Pre::default()
        }
    }

    /// 入口那一截（只有原料带有）：长度（段头已经在口上时没有这一截，记 -1）、走不通几处。d 是第一段的流向
    fn in_end(&self, x: f64, d: f64) -> (f64, f64) {
        if !self.is_raw {
            return (-1.0, 0.0);
        }
        let c0 = self.c.entry_col(d);
        let len = if !self.free_here && !self.c.at_port(x, c0) {
            (x - c0).abs() + 2.0
        } else {
            -1.0
        };
        // 接物流站：原料段要朝右流
        (len, f64::from(self.ends_left && d != 1.0))
    }

    /// 到成品出口那一截，同 in_end。d 是最后一段出口的方向（0 是没有出口）
    fn out_end(&self, x: f64, d: f64) -> (f64, f64) {
        if !(self.out_rate > 0.0) {
            return (-1.0, 0.0);
        }
        if d == 0.0 {
            return (-1.0, 1.0);
        }
        let c1 = self.c.exit_col(d);
        let len = if !self.free_here && !self.c.at_port(x, c1) {
            (c1 - x).abs() + 2.0
        } else {
            -1.0
        };
        let len = if self.sides_on() && d != -1.0 {
            jsmath::max(len, 0.0) + OUT_ASIDE
        } else {
            len
        };
        // 接物流站：成品要朝左流回走廊
        (len, f64::from(self.ends_left && d != -1.0))
    }

    /// 供给缺口：途中最低的余量，再加上到成品出口时差多少
    fn shortfall_of(&self, worst: f64, acc: f64) -> f64 {
        let mut shortfall = -worst;
        if !self.is_raw && self.out_rate > 0.0 {
            shortfall += jsmath::max(0.0, self.out_rate - acc);
        }
        shortfall
    }

    /// 劈开的第 0 段：左半 [a, m-1] 向左流，右半 [m, b] 向右流；cont 是继续往下走的那一半，另一半是死胡同
    fn split_head(&self, vi: usize, cut: HeadCut, cont: Option<Cont>) -> (SplitHead, Pre) {
        let exit = self.vk > 1 || self.out_rate > 0.0;
        let v = &self.w.visits[vi];
        let (mut a, mut b) = (v.tmin, v.tmax);
        if exit && cont == Some(Cont::R) {
            b += 1.0;
        }
        if exit && cont == Some(Cont::L) {
            a -= 1.0;
        }
        let (dout, exit_x, acc) = match cont {
            Some(Cont::R) => (1.0, Some(b), cut.right),
            Some(Cont::L) => (-1.0, Some(a), cut.left),
            None => (0.0, None, 0.0),
        };
        let len = b - a + 1.0;
        (
            SplitHead {
                a,
                b,
                m: cut.x,
                cont,
                dout,
                exit_x,
            },
            Pre {
                acc,
                worst: cut.worst,
                len,
                short: 0.0,
                lb: len,
                mask: 0,
            },
        )
    }

    /// consider：顺序 ix 下枚举各段流向，逐个和最好的比（mask 从小到大，第 i 位是第 i 段的流向）；cut 有值时第 0 段从那里劈开
    /// （和流向无关，mask 第 0 位恒为 0），cont 是继续往下走的那一半。
    ///
    /// 不逐个走法从头算：一层一段地展开，前面几段一样的走法只算一次，上一个顺序开头几个访问一样时那几层接着用。
    /// 每个走法带着代价的下界，比 bound（最好的加 1 格）还高的扔掉、不再往下展开、也不去找竖直列。
    /// 最后一层先把下界最小的那个算出来收紧 bound，再照 mask 的先后逐个比，记下的和全枚举一样：一次 consider 至多 2^16 个走法、
    /// 每个至多让「最好的」少降 TOL，加起来到不了留的 1 格，所以扔掉的走法就算曾经领先，也会在下界最小的那个那里追平
    fn consider(&mut self, ix: &[usize], cut: Option<HeadCut>, cont: Option<Cont>) {
        let k = self.vk;
        let head = cut.map(|c| self.split_head(self.w.vis[ix[0]], c, cont));
        // 访问多时按段做动态规划，不逐个枚举
        if k > ENUM_K {
            self.consider_chain(ix, head);
            return;
        }
        let mut bound = if self.can_cut && self.has {
            self.b_cost + 1.0
        } else {
            INF
        };
        let mut i = 0;
        if let Some((h, pre)) = head {
            self.put_head(ix[0], h, pre);
            i = 1;
        } else {
            if k == 1 {
                self.consider_one();
                return;
            }
            while i < self.built && self.w.order[i] == ix[i] {
                i += 1;
            }
            // 上一个顺序展开到这里就一个走法都不剩了
            if i > 0 && i == self.built && self.w.steps[i - 1].from == self.w.steps[i - 1].to {
                return;
            }
        }
        while i < k {
            self.prep(i, ix[i]);
            // 后面的段可能是负的长度时，中途的下界不作数
            let open = self.neg_len && i + 1 < k;
            self.expand(i, if open { INF } else { bound });
            self.w.order[i] = ix[i];
            i += 1;
            if self.w.steps[i - 1].from == self.w.steps[i - 1].to {
                break;
            }
        }
        self.built = if head.is_some() { 0 } else { i };
        let (from, to) = (self.w.steps[i - 1].from, self.w.steps[i - 1].to);
        if self.can_cut && to - from > 1 {
            let mut q = from;
            for t in from + 1..to {
                if self.w.pre[t].lb < self.w.pre[q].lb {
                    q = t;
                }
            }
            if let Some((cost, ..)) = self.settle(self.w.pre[q], bound) {
                bound = jsmath::min(bound, cost + 1.0);
            }
        }
        for t in from..to {
            let e = self.w.pre[t];
            if e.lb > bound {
                continue;
            }
            let Some((cost, shortfall, bad)) = self.settle(e, bound) else {
                continue;
            };
            if self.better(cost) {
                self.keep(cost, shortfall, bad, e.short, head.map(|h| h.0));
                for i in 0..k {
                    let st = &self.w.steps[i];
                    self.w.b_at[i] = st.at[(e.mask >> i) as usize & 1];
                    self.w.b_j[i] = ix[i];
                    if i > 0 {
                        self.w.b_cols[i - 1] = st.link[(e.mask >> (i - 1)) as usize & 3].pick;
                    }
                }
                if self.can_cut {
                    bound = jsmath::min(bound, cost + 1.0);
                }
            }
        }
    }

    /// 只有一个访问（最常见，原料带多半这样）：两个流向直接算
    fn consider_one(&mut self) {
        for back in 0..2usize {
            // 原料入口限定在一边：朝右流的从左边进，朝左流的从右边进
            if self.raw_side != 0 && back != usize::from(self.raw_side > 0) {
                continue;
            }
            let at = self.seg_of(0, 0, back);
            let (a, b) = (self.w.ga[at], self.w.gb[at]);
            let (x_in, x_out, d) = if back == 1 { (b, a, -1.0) } else { (a, b, 1.0) };
            let mut acc = self.root().acc;
            let mut worst = 0.0;
            if !self.raw_skip {
                let v = &self.w.visits[self.w.vis[0]];
                let n = v.n;
                let es = v.sorted_start(false) + back * n;
                (acc, worst) = run_events(acc, &self.w.sv[es..es + n]);
            }
            let short = (self.w.gh[at] & 1) as f64;
            let mut len = b - a + 1.0;
            let (in_len, in_bad) = self.in_end(x_in, d);
            let (out_len, out_bad) = self.out_end(x_out, d);
            if in_len >= 0.0 {
                len += in_len;
            }
            if out_len >= 0.0 {
                len += out_len;
            }
            let shortfall = self.shortfall_of(worst, acc);
            let bad = in_bad + out_bad;
            let cost = shortfall * 1000.0 + bad * 5000.0 + short * 5000.0 + len;
            if self.better(cost) {
                self.keep(cost, shortfall, bad, short, None);
                self.w.b_at[0] = at as i64;
                self.w.b_j[0] = 0;
            }
        }
    }

    /// 劈开的第 0 段当第 0 层：只有一个走法
    fn put_head(&mut self, j: usize, h: SplitHead, pre: Pre) {
        let x_out = h.exit_x.unwrap_or(0.0);
        let mut st = Step {
            j,
            d: [h.dout; 2],
            x_out: [x_out; 2],
            ch: self.w.visits[self.w.vis[j]].ch as f64,
            from: 1,
            mid: 2,
            to: 2,
            ..NO_STEP
        };
        let mut pre = pre;
        if self.vk == 1 {
            let (len, bad) = self.out_end(x_out, h.dout);
            st.end_len = [len; 2];
            st.end_bad = [bad; 2];
            pre.lb += jsmath::max(0.0, len)
                + bad * 5000.0
                + self.shortfall_of(pre.worst, pre.acc) * 1000.0;
        }
        self.w.steps[0] = st;
        grow(&mut self.w.pre, 2, Pre::default());
        self.w.pre[1] = pre;
    }

    /// 顺序里第 i 个访问是第 j 个：两个流向各是哪一段，和上一段之间四种流向组合的下界
    fn prep(&mut self, i: usize, j: usize) {
        let at = [self.seg_of(j, i, 0), self.seg_of(j, i, 1)];
        let w = &self.w;
        let (a, b) = ([w.ga[at[0]], w.ga[at[1]]], [w.gb[at[0]], w.gb[at[1]]]);
        let short = at.map(|x| (w.gh[x] & 1) as f64);
        let (x_in, x_out) = ([a[0], b[1]], [b[0], a[1]]);
        let ends = if i == 0 {
            [self.in_end(x_in[0], 1.0), self.in_end(x_in[1], -1.0)]
        } else if i + 1 == self.vk {
            [self.out_end(x_out[0], 1.0), self.out_end(x_out[1], -1.0)]
        } else {
            [(-1.0, 0.0); 2]
        };
        let g0min = if i > 0 { self.g0_min(i - 1) } else { 1.0 };
        let Scratch {
            steps,
            visits,
            vis,
            ga,
            gb,
            ..
        } = &mut self.w;
        let (done, rest) = steps.split_at_mut(i);
        let st = &mut rest[0];
        let v = &visits[vis[j]];
        st.j = j;
        st.at = at.map(|x| x as i64);
        st.d = [1.0, -1.0];
        st.x_in = x_in;
        st.x_out = x_out;
        st.len = [b[0] - a[0] + 1.0, b[1] - a[1] + 1.0];
        st.short = short;
        st.end_len = ends.map(|e| e.0);
        st.end_bad = ends.map(|e| e.1);
        st.ch = v.ch as f64;
        let Some(p) = done.last() else {
            st.ap = 0.0;
            st.link = [NO_LINK; 4];
            return;
        };
        st.ap = (p.ch - st.ch).abs() * CH_PITCH;
        for c in 0..4 {
            st.link[c] = link_low(p, st, c, self.c.x_l, self.c.x_r + 1.0, g0min);
        }
        // 喷涂：最后一个生产访问和紧接着的第一个消费访问在同一个通道、同向、隔得够远时，两段在地面接成一条
        if i as i64 - 1 == self.gap_at {
            let vp = &visits[vis[p.j]];
            let room = [v.tmin - vp.tmax, vp.tmin - v.tmax];
            let need = if self.s.off_mid { 1.0 } else { 1.0 + SPRAY_GAP };
            for t in 0..2 {
                if vp.ch == v.ch && room[t] >= need {
                    let q = p.at[t] as usize;
                    // 接起来比两段分开长多少
                    let cost = jsmath::max(gb[q], b[t]) - jsmath::min(ga[q], a[t]) + 1.0
                        - (gb[q] - ga[q] + 1.0)
                        - (b[t] - a[t] + 1.0);
                    st.link[3 * t] = Link {
                        lb: cost,
                        cost,
                        pick: Pick::Join,
                        known: true,
                    };
                }
            }
        }
    }

    /// 段尾骑喷涂机的那截高架（第 i 段后面的）：竖直列离段尾至少 LEG_WINDOW 格
    fn g0_min(&self, i: usize) -> f64 {
        if self.leg_spray && i as i64 == self.gap_at {
            LEG_WINDOW
        } else {
            1.0
        }
    }

    /// 第 i 层：上一层的每个走法接上这一段的两个流向，下界比 bound 高的扔掉
    fn expand(&mut self, i: usize, bound: f64) {
        let last = i + 1 == self.vk;
        let (raw_skip, raw_side) = (self.raw_skip, self.raw_side);
        let need = if last && !self.is_raw && self.out_rate > 0.0 {
            self.out_rate
        } else {
            -INF // 不用交给成品出口：max(0, need − acc) 恒为 0
        };
        // 上一层的走法：pf..pm 上一段朝右、pm..pt 朝左。第 0 层从 root 展开
        let (pf, pm, pt) = if i == 0 {
            (0, 1, 1)
        } else {
            let p = &self.w.steps[i - 1];
            (p.from, p.mid, p.to)
        };
        grow(&mut self.w.pre, pt + 2 * (pt - pf), Pre::default());
        if i == 0 {
            self.w.pre[0] = self.root();
        }
        let w = &mut self.w;
        let st = &mut w.steps[i];
        let v = &w.visits[w.vis[st.j]];
        let n_ev = v.n;
        let s = v.sorted_start(raw_skip);
        let (old, new) = w.pre.split_at_mut(pt);
        let mut n = 0;
        st.from = pt;
        for back in 0..2usize {
            // 原料入口限定在一边：第一段朝右流的从左边进，朝左流的从右边进
            if i == 0 && raw_side != 0 && back != usize::from(raw_side > 0) {
                if back == 0 {
                    st.mid = pt;
                }
                continue;
            }
            let pass = &mut w.passes[2 * st.j + back];
            let own = st.len[back]
                + (st.short[back] + st.end_bad[back]) * 5000.0
                + jsmath::max(0.0, st.end_len[back]);
            for (d0, from) in [&old[pf..pm], &old[pm..pt]].into_iter().enumerate() {
                let add = own + st.link[d0 | (back << 1)].lb;
                for q in from {
                    let mut lb = q.lb + add;
                    let (mut acc, mut worst) = (q.acc, q.worst);
                    if lb - worst * 1000.0 > bound {
                        continue;
                    }
                    if !raw_skip {
                        // 不同的上游走法可能送来完全相同的余量
                        if pass.acc != Some(acc.to_bits()) {
                            let es = s + back * n_ev;
                            pass.acc = Some(acc.to_bits());
                            (pass.end, pass.low) = run_events(acc, &w.sv[es..es + n_ev]);
                        }
                        acc = pass.end;
                        worst = jsmath::min(worst, pass.low);
                    }
                    let full = lb + (jsmath::max(0.0, need - acc) - worst) * 1000.0;
                    if full > bound {
                        continue;
                    }
                    if last {
                        lb = full;
                    }
                    new[n] = Pre {
                        acc,
                        worst,
                        len: q.len + st.len[back],
                        short: q.short + st.short[back],
                        lb,
                        mask: q.mask | (back as u32) << i,
                    };
                    n += 1;
                }
            }
            if back == 0 {
                st.mid = pt + n;
            }
        }
        st.to = pt + n;
    }

    /// 一个定了各段流向的走法：找各截的竖直列，算出 (代价, 缺口, 走不通几处)。下界已经比 bound 高时中途放弃
    fn settle(&mut self, e: Pre, bound: f64) -> Option<(f64, f64, f64)> {
        let k = self.vk;
        let at = |i: usize| (e.mask >> (i - 1)) as usize & 3;
        // 找过的先换成真代价，剩下的边找边换
        let mut lb = e.lb;
        let mut todo = false;
        for i in 1..k {
            let l = &self.w.steps[i].link[at(i)];
            if l.known {
                lb += l.cost - l.lb;
            } else {
                todo = true;
            }
        }
        if lb > bound {
            return None;
        }
        if todo {
            for i in 1..k {
                let c = at(i);
                if self.w.steps[i].link[c].known {
                    continue;
                }
                let (p, st) = (&self.w.steps[i - 1], &self.w.steps[i]);
                let (b0, b1) = (c & 1, c >> 1);
                let (xs, d0, xd, d1) = (p.x_out[b0], p.d[b0], st.x_in[b1], st.d[b1]);
                let (c1, c2, ap) = (p.ch, st.ch, st.ap);
                let bc = self.column(xs, d0, xd, d1, c1, c2, self.g0_min(i - 1));
                let l = &mut self.w.steps[i].link[c];
                l.known = true;
                (l.cost, l.pick) = match bc {
                    None => (5000.0, Pick::Null),
                    Some(b) => (b.cost + ap + 2.0, Pick::X(b.x)),
                };
                lb += l.cost - l.lb;
                if lb > bound {
                    return None;
                }
            }
        }
        // 各项照原来的先后加
        let mut len = e.len;
        let mut bad = 0.0;
        if k > 1 {
            let (st, b) = (&self.w.steps[0], e.mask as usize & 1);
            if st.end_len[b] >= 0.0 {
                len += st.end_len[b];
            }
            bad += st.end_bad[b];
        }
        for i in 1..k {
            let l = &self.w.steps[i].link[at(i)];
            if l.pick == Pick::Null {
                bad += 1.0;
            } else {
                len += l.cost;
            }
        }
        let (st, b) = (&self.w.steps[k - 1], (e.mask >> (k - 1)) as usize & 1);
        if st.end_len[b] >= 0.0 {
            len += st.end_len[b];
        }
        bad += st.end_bad[b];
        let shortfall = self.shortfall_of(e.worst, e.acc);
        let cost = shortfall * 1000.0 + bad * 5000.0 + e.short * 5000.0 + len;
        Some((cost, shortfall, bad))
    }

    /// considerChain：consider 的另一种算法（访问多于 ENUM_K 个时用）：同一个代价，不逐个枚举流向。
    /// 缺口只看各段自己那一截在它的流向下最低的累计量（CW）；逐个取 θ，只许 CW ≥ θ 的流向，沿链做动态规划求其余各项之和的最小值，
    /// 挑出来的流向照 consider 里逐个方案的式子、同样的加法先后再算一遍
    fn consider_chain(&mut self, ix: &[usize], head: Option<(SplitHead, Pre)>) {
        let k = self.vk;
        let split_info = head.map(|h| h.0);
        let split = split_info.is_some();
        let i0 = usize::from(split); // 劈开时第 0 段单算，其余各段从这里起
        let Pre {
            acc: acc0,
            worst: worst0,
            len: len0,
            short: short0,
            ..
        } = head.map_or(self.root(), |h| h.1);
        self.w.lk[..4 * (k - 1)].fill(None);
        if let Some((h, _)) = head {
            self.w.m_at[0] = -1;
            self.w.m_ch[0] = self.w.visits[self.w.vis[ix[0]]].ch as f64;
            self.w.m_in[0] = 0.0; // 劈开的段没有进口（只有原料带才看进口，原料带不劈）
            self.w.m_out[0] = h.exit_x.unwrap_or(0.0);
            self.w.m_d[0] = 0.0;
            self.w.m_dout[0] = h.dout;
        }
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
            let n = v.n;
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
                    if self.sides_on() && d != -1.0 {
                        u += OUT_ASIDE;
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
        let mut len = len0;
        let mut spray_short = short0;
        acc = acc0;
        for i in i0..k {
            let b = mb[i] as usize;
            let at = self.w.ta[2 * i + b];
            let v = &self.w.visits[self.w.vis[ix[i]]];
            let n = v.n;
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
                if self.sides_on() && dl != -1.0 {
                    out_len = jsmath::max(out_len, 0.0) + OUT_ASIDE;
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
        let b = self.w.blks[p];
        self.w.side_set(self.item, &b, ch, io);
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
            for &pp in &v.p {
                self.w.taps.push(TapAt {
                    p: self.w.blks[pp].at,
                    io: Io::Out,
                    rate: pf,
                });
            }
            for cc in v.c.iter().chain(c2) {
                self.w.taps.push(TapAt {
                    p: self.w.blks[cc.p].at,
                    io: Io::In,
                    rate: cc.d,
                });
            }
            self.w.taps.end_seg();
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
                taps: Vec::new(),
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
                let dout = if self.ends_left || self.sides_on() || x - self.c.x_l <= self.c.x_r - x
                {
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
