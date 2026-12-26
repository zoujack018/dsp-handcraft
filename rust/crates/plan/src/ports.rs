//! 出入口和物流站（src/plan/layout/ports.js 的 placePorts，route 第四步）：紧凑布局把入口、出口接到左右边缘（同一种原料的几个入口
//! 挨着排成侧边总线），物流站靠左侧时排站、分站口和车道。写高架段的 edge、py、direct、bus、station、stub，段接到边缘时的 a / b / entryX / exitX，
//! 夹带换边时的 dout，c 的 ports、stations、height。
//!
//! JS 的 placePorts 是一个套着 30 个内部函数的大函数，这里是 Ports 结构体（共用的局部变量变字段）加一组方法，方法名照 JS 的内部函数。
//! 和 JS 的对应：
//! - 地面占用表（groundBuf、usedBuf 按代际、戳复用，表外的格子记进数字键的 Set）：这里是 Grid，一格一位、每次清零（缓冲在 Scratch 里，
//!   按线程复用），表的大小、编号、表外的数字键都照 JS，站口方案每试一个清一次。JS 模块顶上按线程复用的数组（SCRATCH、LISTS、PLANS、
//!   CEN_A / CEN_B、rowUsed / rowAvoid）都是先写后读、只读这一次写过的，这里用局部的 Vec，结果一样。
//! - zoneEw(c) 照 shared.js 写在这里（shared.rs 的 zone_ew 收的是 IndexMap<块号, Pos>，RouteCtx 存的是下标）。
//! - 侧边总线的行号戳（整数行进戳数组、别的进 Set）合起来就是按 SameValueZero 比的一个集合，这里就写成集合。
//! - yOf（入口、出口所在的行）：R4 不改段的 y、夹带的 y1，开头每段高架算一次（leg_y）。
//! - 插入排序都照抄（比较函数遇 NaN 时和别的稳定排序排得不一样，行号不会是 NaN，照抄最好对）。
//! - for (x = from; x !== to + step; x += step) 这种走法（shared.js 的 line）：from、to 差的不是整数时 JS 停不下来，这里 panic。
//! - 返回 RouteError 的：靠左侧一个站位也没试（高度不是数，JS 读 chosen.nOrph 抛错）；入口、出口接的段没有 entryX / exitX
//!   （劈开的段：JS 拿 null 当 0 接着算，没照抄；belts.js 不会让入口、出口接劈开的段，样本里也没有）。
//!   高架段接的段号、夹带号不在表里是前几步的毛病（JS 读 undefined 的 y 抛错），直接 panic。
use crate::avoid::{avoid_clash, Clash};
use crate::ctx::{RouteCtx, RouteError, SideStation, Stage};
use crate::shared::{
    keep_free_slot, permutations, station_item_cap, west_edge_items, STATION_SIZE,
};
use data::{station_ew_ratio, STATION_GAP};
use model::golden::fast::IndexMap;
use model::golden::Value;
use model::ids::{ItemKey, RealItem};
use model::layout::{
    Cell, Io, Leg, LegKind, LegStation, PenaltyKind, Port, Segment, StationItem, StationPort,
    StationRole,
};
use model::options::{Opt, StationSlots};
use std::rc::Rc;
use std::sync::OnceLock;

/// 地面占用表在布局四周各留几格（JS 的 GM）
const GM: f64 = 16.0;
/// 同一列相邻两站的中心至少隔 STATION_GAP（向上取整，game-rules 第 10 条）：max(STATION_SIZE + 1, ⌈STATION_GAP⌉)
const PITCH: f64 = {
    let g = STATION_GAP.ceil();
    if STATION_SIZE + 1.0 > g {
        STATION_SIZE + 1.0
    } else {
        g
    }
};
/// 车道的口：往上 0/1/2 号、往下 8/7/6 号（第 i 条车道）
const UP_SLOTS: [u32; 3] = [0, 1, 2];
const DOWN_SLOTS: [u32; 3] = [8, 7, 6];
/// 每座站最多几条带：先按 9 条分，接不全再试 6、4 条
const CAPS: [f64; 3] = [9.0, 6.0, 4.0];

/// 右侧 3 个站口按目标行从低到高试的下中上排列（JS 的 RIGHT_DYS：permutations([-1, 0, 1])，带数 n 时取每种的前 n 项）
fn right_dys() -> &'static [Vec<f64>] {
    static DYS: OnceLock<Vec<Vec<f64>>> = OnceLock::new();
    DYS.get_or_init(|| permutations(&[-1.0, 0.0, 1.0]))
}

/// 右侧站口：上中下（dy = 1、0、−1）→ 11/10/9 号口（JS 的 RIGHT_SLOT）
fn right_slot(dy: f64) -> u32 {
    if dy > 0.0 {
        11
    } else if dy < 0.0 {
        9
    } else {
        10
    }
}

/// JS 的真假（数）：0、-0、NaN 是假
fn truthy(v: f64) -> bool {
    v != 0.0 && !v.is_nan()
}

/// shared.js 的 gk：格子的数字键 (x+16)·4096 + y + 16，照 JS 的浮点算（表外的格子才用，不一定是整数）
fn gk(x: f64, y: f64) -> f64 {
    (x + 16.0) * 4096.0 + y + 16.0
}

/// Set 的比法（SameValueZero）：NaN 等于 NaN，-0 等于 0
fn same_value_zero(a: f64, b: f64) -> bool {
    a == b || (a.is_nan() && b.is_nan())
}

/// for (let x = from; x !== to + step; x += step)，step = to >= from ? 1 : -1（同 shared.js 的 line，不建数组）。
/// from、to 差的不是整数（或有 NaN）时 JS 停不下来，这里 panic
fn span(from: f64, to: f64) -> impl Iterator<Item = f64> {
    let step = if to >= from { 1.0 } else { -1.0 };
    let n = (to + step - from) * step;
    assert!(
        n.is_finite() && n.fract() == 0.0 && n >= 1.0,
        "从 {from} 一格一格走到 {to}：差的不是整数，JS 在这里停不下来"
    );
    (0..n as u64).map(move |i| from + step * i as f64)
}

/// 按 (x, y) 记的格子表（JS 的 groundBuf + far、usedBuf + farUsed）：布局四周各留 GM 格的范围按 (x + GM)·GH + (y + GM) 编号、一格一位；
/// 范围外的记数字键 gk（几乎不会）。编号不是整数的格子（JS 往类型数组的小数下标写是空操作）记不进、也查不到。
/// 地面段是一行一行的：表的宽高都是整数时（总是这样）位图按行排，一段、一行整字整字地写和查；不是整数时编号直接当第几位
#[derive(Clone, Debug, Default)]
struct Grid {
    gw: f64,
    gh: f64,
    /// 格子数（编号到这里为止）
    n: usize,
    /// 按行排时一行几个字，0 是没按行排
    nw: usize,
    bits: Vec<u32>,
    far: Vec<f64>,
}

/// 一格落在表的哪里
enum Slot {
    /// 位图的第几位
    In(usize),
    /// 范围内但编号不是整数：记不进
    Lost,
    /// 范围外：数字键
    Far(f64),
}

/// 位图一行里 [a, b] 这几列（a ≤ b）的各个字和那个字里的位
fn span_words(a: usize, b: usize) -> impl Iterator<Item = (usize, u32)> {
    let (wa, wb) = (a >> 5, b >> 5);
    (wa..=wb).map(move |w| {
        let lo = if w == wa { a & 31 } else { 0 };
        let hi = if w == wb { b & 31 } else { 31 };
        (w, (u32::MAX >> (31 - hi)) & (u32::MAX << lo))
    })
}

impl Grid {
    /// 换成 gw × gh 的空表（缓冲接着用）
    fn reset(&mut self, gw: f64, gh: f64) {
        let size = gw * gh;
        let n = if size > 0.0 { size as usize } else { 0 }; // NaN、负数：表是空的（JS 那时范围判断也都不成立）
        self.gw = gw;
        self.gh = gh;
        self.n = n;
        let whole = |v: f64| v.fract() == 0.0 && v > 0.0 && v < 1e6;
        let len = if whole(gw) && whole(gh) {
            self.nw = (gw as usize).div_ceil(32);
            self.nw * gh as usize
        } else {
            self.nw = 0;
            n.div_ceil(32)
        };
        self.bits.clear();
        self.bits.resize(len, 0);
        self.far.clear();
    }
    /// 之前记的都当空着（JS 每试一个站口方案换一个 usedStamp、farUsed 清空）
    fn renew(&mut self) {
        self.bits.fill(0);
        self.far.clear();
    }
    fn slot(&self, x: f64, y: f64) -> Slot {
        let gx = x + GM;
        let gy = y + GM;
        if gx >= 0.0 && gy >= 0.0 && gx < self.gw && gy < self.gh {
            if self.nw > 0 && gx.fract() == 0.0 && gy.fract() == 0.0 {
                return Slot::In(gy as usize * self.nw * 32 + gx as usize);
            }
            let i = gx * self.gh + gy;
            if i.fract() == 0.0 && i < self.n as f64 {
                let i = i as usize;
                if self.nw > 0 {
                    // 同一个编号的那一格（列、行带小数，编号凑巧是整数）
                    let gh = self.gh as usize;
                    Slot::In(i % gh * self.nw * 32 + i / gh)
                } else {
                    Slot::In(i)
                }
            } else {
                Slot::Lost
            }
        } else {
            Slot::Far(gk(x, y))
        }
    }
    fn put(&mut self, x: f64, y: f64) {
        match self.slot(x, y) {
            Slot::In(i) => self.bits[i >> 5] |= 1 << (i & 31),
            Slot::Lost => {}
            Slot::Far(k) => {
                if !self.far.iter().any(|&q| same_value_zero(q, k)) {
                    self.far.push(k);
                }
            }
        }
    }
    fn has(&self, x: f64, y: f64) -> bool {
        match self.slot(x, y) {
            Slot::In(i) => self.bits[i >> 5] & (1 << (i & 31)) != 0,
            Slot::Lost => false,
            Slot::Far(k) => self.far.iter().any(|&q| same_value_zero(q, k)),
        }
    }
    /// 第 y 行的 lo..=hi 列都是范围里的整数格时：位图这一行的字、列号（从 GM 格外算起）。别的情况返回 None，一格一格来
    fn row(&self, lo: f64, hi: f64, y: f64) -> Option<(usize, usize, usize)> {
        let (a, b, gy) = (lo + GM, hi + GM, y + GM);
        let ok = self.nw > 0
            && a.fract() == 0.0
            && b.fract() == 0.0
            && gy.fract() == 0.0
            && a >= 0.0
            && a <= b
            && b < self.gw
            && gy >= 0.0
            && gy < self.gh;
        ok.then(|| (gy as usize * self.nw, a as usize, b as usize))
    }
    /// for (x = a; x <= b; x++) put(x, y)
    fn put_row(&mut self, a: f64, b: f64, y: f64) {
        if let Some((r, lo, hi)) = self.row(a, b, y) {
            for (w, m) in span_words(lo, hi) {
                self.bits[r + w] |= m;
            }
            return;
        }
        let mut x = a;
        while x <= b {
            self.put(x, y);
            x += 1.0;
        }
    }
    /// 第 y 行从 from 一格一格走到 to（含两头，哪边大都行）都空着
    fn row_free(&self, from: f64, to: f64, y: f64) -> bool {
        let (a, b) = if to >= from { (from, to) } else { (to, from) };
        if let Some((r, lo, hi)) = self.row(a, b, y) {
            return span_words(lo, hi).all(|(w, m)| self.bits[r + w] & m == 0);
        }
        span(from, to).all(|x| !self.has(x, y))
    }
}

/// placePorts 按线程复用的缓冲（每次重置，结果和以前装过什么无关）
#[derive(Clone, Debug, Default)]
pub struct Scratch {
    ground: Grid,
    used: Grid,
    leg_y: Vec<f64>,
}

/// 研究站夹带的出口（JS 的 leg.gap，只有 'out' 有）
fn gap_of(leg: &Leg) -> Option<usize> {
    match &leg.kind {
        LegKind::Out(o) => o.gap.map(|g| g as usize),
        _ => None,
    }
}

fn is_in(leg: &Leg) -> bool {
    matches!(leg.kind, LegKind::In(_))
}

/// 出入口的 kind（ports 的 kind 和高架段一样是 'in' | 'out'）
fn io_of(leg: &Leg) -> Io {
    if is_in(leg) {
        Io::In
    } else {
        Io::Out
    }
}

/// 段的端头：入口接段首（entryX），出口接段尾（exitX）。劈开的段没有（JS 是 null，按 0 算；入口、出口不会接劈开的段）
fn end_x(s: &Segment, inward: bool, leg_id: u32) -> Result<f64, RouteError> {
    (if inward { s.entry_x } else { s.exit_x }).ok_or_else(|| {
        RouteError::new(format!(
            "高架段 {leg_id} 接的段 {} 没有 {}（劈开的段）：JS 拿 null 当 0 算，Rust 没照抄",
            s.id,
            if inward { "entryX" } else { "exitX" }
        ))
    })
}

/// 挨着的两个口最多隔几行（中间空 3 行）
const APART: f64 = 4.0;

/// 入口、出口那几个要改的字段
struct EndMut<'x> {
    edge: &'x mut f64,
    py: &'x mut f64,
    direct: &'x mut Option<bool>,
    station: &'x mut Option<LegStation>,
    stub: &'x mut Option<Vec<Cell>>,
}

fn end_mut(leg: &mut Leg) -> EndMut<'_> {
    match &mut leg.kind {
        LegKind::In(l) => EndMut {
            edge: &mut l.edge,
            py: &mut l.py,
            direct: &mut l.direct,
            station: &mut l.station,
            stub: &mut l.stub,
        },
        LegKind::Out(l) => EndMut {
            edge: &mut l.edge,
            py: &mut l.py,
            direct: &mut l.direct,
            station: &mut l.station,
            stub: &mut l.stub,
        },
        LegKind::Link(_) => panic!("高架段 {} 是段到段的，没有出入口", leg.id),
    }
}

/// 靠左侧时按真实物品和进出分的一种（JS sideStations 的 items 的一项）：送出去的、要进的分开
#[derive(Clone, Debug)]
struct SideItem {
    /// 真实物品号
    item_id: ItemKey,
    /// 这种的高架段（legs 的下标，按 legs 的先后）
    legs: Vec<usize>,
    /// 各段入口、出口所在行的平均
    y: f64,
    role: StationRole,
}

/// 装站时的一份：一种物品的 legs[lo..hi]（不超过 9 条时就是整种）
#[derive(Clone, Copy, Debug)]
struct Part {
    item: usize,
    lo: usize,
    hi: usize,
}

/// 一种分组：每座站装哪几份
type Groups = Vec<Vec<Part>>;

/// 站口方案里一条带的口（JS 的 planBuf 同名数组的一项）：车道记 x0、sy、up（往上 1、往下 −1）、nv，右侧口 up 记 0
#[derive(Clone, Copy, Debug)]
struct Rec {
    leg: usize,
    k: usize,
    slot: u32,
    py: f64,
    x0: f64,
    sy: f64,
    up: f64,
    nv: usize,
}

/// 站口方案（JS 的 planBuf）：recs 是分到口的带，orph 是分不到口的；cost、groups、cen（站位）只在选中时写
#[derive(Clone, Debug, Default)]
struct Plan {
    recs: Vec<Rec>,
    orph: Vec<usize>,
    cost: f64,
    groups: Option<Rc<Groups>>,
    cen: Vec<f64>,
}

/// 靠左侧时（sideStations）才用的状态
#[derive(Debug, Default)]
struct SideState {
    items: Vec<SideItem>,
    /// 方案里已占用的地面格（站体、车道、口），每个方案一个戳
    used: Grid,
    /// 两份方案交替用：试算写进 spare 那份，选上了两份对调（JS 的 PLANS、chosen、spare）
    plans: [Plan; 2],
    chosen: Option<usize>,
    spare: usize,
    /// 这个方案写进哪一份（JS 的 T）、目前的代价（JS 的 cost）
    cur: usize,
    cost: f64,
}

/// placePorts 的局部变量
struct Ports<'c, 'a> {
    c: &'c mut RouteCtx<'a>,
    opt: &'a Opt,
    /// 物流站靠左侧时，站叠起来比生产区高，要把布局加高（写回 c.height）
    height: f64,
    /// 地面上已占用的格（段、夹带、口、站、车道）
    ground: Grid,
    /// 每段高架的入口、出口所在的行（JS 的 yOf：夹带是 gapRow，别的是接的那段的 y；段到段的不用，NaN）
    leg_y: Vec<f64>,
    /// 不接站的物品（routeOptions.westItems，空的当没给）
    west: Option<Vec<RealItem>>,
    free_ends: bool,
    ports: Vec<Port>,
    stations: Vec<SideStation>,
    sd: SideState,
}

/// route() 的一步（ports.js 的 placePorts）：读 R1~R3 写的字段，写高架段的口、c 的 ports、stations、height
pub fn place_ports(c: &mut RouteCtx) -> Result<(), RouteError> {
    place_ports_with(c, &mut Scratch::default())
}

/// 同 [`place_ports`]，缓冲用 sc 的（route() 每个线程留一份）
pub fn place_ports_with(c: &mut RouteCtx, sc: &mut Scratch) -> Result<(), RouteError> {
    let mut p = Ports::new(c, sc);
    let res = if !p.c.side {
        p.edge_ports()
    } else {
        p.side_stations()
    };
    let Ports {
        c,
        height,
        ground,
        leg_y,
        ports,
        stations,
        sd,
        ..
    } = p;
    *sc = Scratch {
        ground,
        used: sd.used,
        leg_y,
    };
    res?;
    // 逐个写回 c
    c.ports = ports;
    c.stations = stations;
    c.height = height;
    c.stage = Stage::Ported;
    Ok(())
}

impl<'c, 'a> Ports<'c, 'a> {
    fn new(c: &'c mut RouteCtx<'a>, sc: &mut Scratch) -> Self {
        let opt: &'a Opt = c.opt;
        let height = c.height;
        // ---------- E. 高架段与出入口 ----------
        // 地面上已占用的带子格：按 (x, y) 编号的表，布局四周各留 GM 格；物流站靠左侧时站叠起来可能比生产区高，按最多的站数留够高度
        let gw = c.x_r + 2.0 + 2.0 * GM;
        let gh = (if c.side {
            jsmath::max(height, (c.legs.len() as f64 + 2.0) * PITCH)
        } else {
            height
        }) + 2.0 * GM;
        let mut ground = std::mem::take(&mut sc.ground);
        ground.reset(gw, gh);
        for s in &c.segments {
            ground.put_row(s.a, s.b, s.y);
        }
        // 研究站夹带（layout/belts.js 的 labGaps）：那一列的地面格；它的高架从带尾原地升起、往北一格到上方通道第一条轨头顶（gapRow 那一行）再拐向出口
        if let Some(gaps) = &c.lab_gaps {
            for gp in gaps {
                let mut y = gp.y0;
                while y <= gp.y1 {
                    ground.put(gp.x, y);
                    y += 1.0;
                }
            }
        }
        let mut leg_y = std::mem::take(&mut sc.leg_y);
        leg_y.clear();
        leg_y.extend(c.legs.iter().map(|leg| match &leg.kind {
            LegKind::Link(_) => f64::NAN,
            LegKind::Out(o) if o.gap.is_some() => gap_row(c, leg),
            LegKind::In(_) | LegKind::Out(_) => c.segments[seg_index(c, leg)].y,
        }));
        let mut used = std::mem::take(&mut sc.used);
        if c.side {
            used.reset(gw, gh);
        }
        let sd = SideState {
            used,
            ..SideState::default()
        };
        Ports {
            opt,
            height,
            ground,
            leg_y,
            west: west_edge_items(opt),
            free_ends: opt.free_ends == Some(true),
            ports: Vec::new(),
            stations: Vec::new(),
            sd,
            c,
        }
    }

    /// 不接站的物品里有这一种
    fn west_has(&self, item: ItemKey) -> bool {
        self.west.as_ref().is_some_and(|w| w.contains(&item.real()))
    }

    /// freeEnd：边缘放站时不接到边缘，段的端头就是出入口（不接站的物品除外）
    fn free_end(&self, l: usize) -> bool {
        self.free_ends && !self.west_has(self.c.legs[l].item_id)
    }

    /// portOk：出入口这一格和它竖直方向上斜坡顶那一格的地面都要空着
    fn port_ok(&self, xe: f64, y0: f64, yy: f64) -> bool {
        if yy < 0.0 || yy >= self.height {
            return false;
        }
        let up = (yy != y0).then(|| yy + jsmath::sign(y0 - yy));
        !self.ground.has(xe, yy) && up.is_none_or(|u| !self.ground.has(xe, u))
    }

    /// portY：边缘列上找一个地面空格做出入口，优先与段同一行
    fn port_y(&self, xe: f64, y0: f64) -> f64 {
        // 同一行最好；其次隔 2 行以上（斜坡升到高处先直走再拐）；隔 1 行时斜坡顶就是拐角，放最后
        if self.port_ok(xe, y0, y0) {
            return y0;
        }
        let mut dy = 2.0;
        while dy <= self.height + 1.0 {
            if self.port_ok(xe, y0, y0 - dy) {
                return y0 - dy;
            }
            if self.port_ok(xe, y0, y0 + dy) {
                return y0 + dy;
            }
            dy += 1.0;
        }
        if self.port_ok(xe, y0, y0 - 1.0) {
            return y0 - 1.0;
        }
        if self.port_ok(xe, y0, y0 + 1.0) {
            return y0 + 1.0;
        }
        y0
    }

    /// rowFree：endX + d 到 col（含两端）这一行地面是否都空着
    fn row_free(&self, end_x: f64, d: f64, col: f64, y: f64) -> bool {
        self.ground.row_free(end_x + d, col, y)
    }

    /// 高架段的端头：入口接的段首、出口接的段尾（段、方向、端头的列）
    fn seg_end(&self, l: usize) -> Result<(usize, f64, f64), RouteError> {
        let leg = &self.c.legs[l];
        let si = seg_index(self.c, leg);
        let s = &self.c.segments[si];
        let inward = is_in(leg);
        let end = end_x(s, inward, leg.id)?;
        Ok((si, if inward { -s.dir } else { s.dout }, end))
    }

    /// groundTo：把段的端头沿地面一直接到 col（这一行地面都空着时），返回是否接上了；夹带的高架不落地接（它是竖着进上方通道的）
    fn ground_to(&mut self, l: usize, col: f64) -> Result<bool, RouteError> {
        if gap_of(&self.c.legs[l]).is_some() {
            return Ok(false);
        }
        let (si, d, end) = self.seg_end(l)?;
        if self.c.at_port(end, col) {
            return Ok(true);
        }
        if (col - end) * d <= 0.0 {
            return Ok(false);
        }
        let y = self.c.segments[si].y;
        if !self.row_free(end, d, col, y) {
            return Ok(false);
        }
        self.ground
            .put_row((end + d).min(col), (end + d).max(col), y);
        let inward = is_in(&self.c.legs[l]);
        let s = &mut self.c.segments[si];
        if d > 0.0 {
            s.b = col;
        } else {
            s.a = col;
        }
        if inward {
            s.entry_x = Some(col);
        } else {
            s.exit_x = Some(col);
        }
        Ok(true)
    }

    /// 记一个出入口：位置是高架段现在的 edge、py
    fn push_port(
        &mut self,
        l: usize,
        direct: bool,
        bus: Option<bool>,
        station: Option<(usize, u32)>,
    ) {
        let leg = &self.c.legs[l];
        self.ports.push(Port {
            kind: io_of(leg),
            item_id: leg.item_id,
            x: leg.edge().expect("出入口"),
            y: leg.py().expect("出入口"),
            rate: leg.rate,
            leg: Some(leg.id),
            direct: Some(direct),
            bus,
            seam: None,
            station: station.map(|(k, _)| k as u32),
            slot: station.map(|(_, slot)| slot),
            spray: None,
        });
    }

    /// 紧凑布局：口接到左右边缘（placePorts 里 !side 的那一支）
    fn edge_ports(&mut self) -> Result<(), RouteError> {
        // 侧边总线（opt.groupPorts：同一种原料的几个入口挨在一起；layout/belts.js 让这种原料都从右边进）：
        // 口全放在右边布局外最外那一列、相邻的几行；每条带从口进来原地升起往里走到自己那一列（xR + 1 起，每条一列），
        // 沿这一列竖着走到自己那段的行，再往里走到段首落下（layout/elevation.js）。往上走的、往下走的各排一边，离得近的走里面那列、
        // 口挨着中间：同一种原料的几条带互不交叉，第 1 层就够。几种原料的总线往外一组接一组，口都在最外那一列、各占不相交的几行。
        // 别的从右边进出的口不放总线口那几行（往外接的那一行要穿过总线的口）
        // 进口、出口各归一边（opt.portSides）时换一种排法：见 gather_ports
        if self.opt.port_sides && !self.free_ends {
            self.gather_ports(true, self.c.x_r)?;
            self.gather_ports(false, self.c.x_l)?;
        } else if self.opt.group_ports && !self.free_ends {
            self.group_ports();
        }
        for l in 0..self.c.legs.len() {
            if self.c.legs[l].py().is_some_and(|y| !y.is_nan()) {
                continue; // gather_ports 排好的
            }
            match &self.c.legs[l].kind {
                LegKind::Link(_) => continue,
                LegKind::In(x) if x.bus.is_some() => continue,
                LegKind::Out(x) if x.gap.is_some() => continue, // 夹带的在下面最后排
                _ => {}
            }
            if let Some(Value::Num(x)) = self.c.legs[l].seam {
                let py = if self.opt.seam_edge.as_ref().and_then(|e| e.as_deref()) == Some("top") {
                    self.height - 1.0
                } else {
                    0.0
                };
                let e = end_mut(&mut self.c.legs[l]);
                *e.edge = x;
                *e.py = py;
                self.c.legs[l].seam = Some(Value::Bool(true));
                self.push_port(l, false, None, None);
                self.ports.last_mut().expect("刚加的接缝口").seam = Some(true);
                continue;
            }
            if self.free_end(l) {
                // 边缘放站：不接到边缘，段的端头就是出入口，站排好之后直接用 A* 接到这里
                let (si, _, end) = self.seg_end(l)?;
                let py = self.c.segments[si].y;
                let e = end_mut(&mut self.c.legs[l]);
                *e.direct = Some(true);
                *e.py = py;
                *e.edge = end;
                self.push_port(l, true, None, None);
                continue;
            }
            // 这一行地面一直到边缘都空着：直接用地面带接到边缘，省掉抬升和落下
            let edge = self.c.legs[l].edge().expect("出入口");
            if self.ground_to(l, edge)? {
                // 段的端头已经在边缘列：端头这一格就是出入口
                let (si, _, end) = self.seg_end(l)?;
                let py = self.c.segments[si].y;
                let e = end_mut(&mut self.c.legs[l]);
                *e.direct = Some(true);
                *e.py = py;
                *e.edge = end;
            } else {
                let sy = self.leg_y[l];
                let py = self.port_y(edge, sy);
                *end_mut(&mut self.c.legs[l]).py = py;
                self.ground.put(edge, py);
                // 斜坡顶那一格的地面也留着，别的出入口不放在它下面
                if py != sy {
                    self.ground.put(edge, py + jsmath::sign(sy - py));
                }
            }
            let direct = self.c.legs[l].direct();
            self.push_port(l, direct, None, None);
        }
        // 研究站夹带：边缘放站时出入口就是带尾那格（原地升起那格，站的接线从上方接进来，plan/stations.js），否则在边缘列上找口。
        // 放在别的口后面：它沿上方通道第一条轨那一行走到边缘，先占了口的话，那条轨上本来能沿地面直接接到边缘的段就得升起来，两头互相压着升降叠排不开
        if self.c.lab_gaps.is_some() {
            for l in 0..self.c.legs.len() {
                let Some(g) = gap_of(&self.c.legs[l]) else {
                    continue;
                };
                if self.c.legs[l].py().is_some_and(|y| !y.is_nan()) {
                    continue; // 同上
                }
                if self.free_end(l) {
                    let gp = &self.c.lab_gaps.as_ref().expect("有夹带")[g];
                    let (py, x) = (gp.y1, gp.x);
                    let e = end_mut(&mut self.c.legs[l]);
                    *e.direct = Some(true);
                    *e.py = py;
                    *e.edge = x;
                } else {
                    // 同一行几条夹带都往近的那边出时，那一列边缘可能没有空格了（portY 找不到会退回压在别的口上）：换到另一边试，
                    // 两边都没有就按走不通罚
                    let y = self.leg_y[l];
                    let leg = &self.c.legs[l];
                    let (item, id) = (leg.item_id, leg.id);
                    let mut edge = leg.edge().expect("出入口");
                    let mut py = self.port_y(edge, y);
                    if !self.port_ok(edge, y, py) && !self.west_has(item) {
                        let other = if edge == self.c.x_l {
                            self.c.x_r
                        } else {
                            self.c.x_l
                        };
                        let q = self.port_y(other, y);
                        if self.port_ok(other, y, q) {
                            edge = other;
                            let gp = &mut self.c.lab_gaps.as_mut().expect("有夹带")[g];
                            gp.dout = -gp.dout;
                            py = q;
                        } else {
                            let name = &self
                                .c
                                .graph
                                .items
                                .get(&item)
                                .unwrap_or_else(|| panic!("graph.items 里没有物品 {}", item.0))
                                .name;
                            let msg = format!("{name} 的夹带在边缘找不到出口");
                            let bids = self.c.item_bids(item);
                            let amount = self.c.p().route;
                            self.c.penalties.add(
                                PenaltyKind::Route,
                                amount,
                                msg,
                                Some(bids),
                                Some(item),
                                Some(id),
                                None,
                            );
                        }
                    }
                    let e = end_mut(&mut self.c.legs[l]);
                    *e.edge = edge;
                    *e.py = py;
                    self.ground.put(edge, py);
                    if py != y {
                        self.ground.put(edge, py + jsmath::sign(y - py));
                    }
                }
                let direct = self.c.legs[l].direct();
                self.push_port(l, direct, None, None);
            }
        }
        Ok(())
    }

    /// 侧边总线（见上面调用处）：组按第一次出现的先后，组里的带按 legs 的先后，排序都是稳定的插入排序。
    /// 没有哪种原料有 ≥ 2 条从右边缘进的带时不改任何状态，直接返回。总线在右边：边缘列 xR，总线的列 xR + 1 起往右
    fn group_ports(&mut self) {
        let xe = self.c.x_r; // 右边的边缘列
        let legs = &self.c.legs;
        // 从这一边边缘进的原料带按原料（realItem）分组：第 i 条带在第 of[i] 组（别的带 None），第 j 组的原料是 keys[j]、有 cnt[j] 条
        let mut of: Vec<Option<usize>> = vec![None; legs.len()];
        let mut keys: Vec<RealItem> = Vec::new();
        let mut cnt: Vec<usize> = Vec::new();
        let mut any = false;
        for (i, leg) in legs.iter().enumerate() {
            let LegKind::In(x) = &leg.kind else {
                continue;
            };
            if x.edge != xe {
                continue;
            }
            let k = leg.item_id.real();
            let j = keys.iter().position(|&q| q == k).unwrap_or_else(|| {
                keys.push(k);
                cnt.push(0);
                keys.len() - 1
            });
            of[i] = Some(j);
            cnt[j] += 1;
            if cnt[j] >= 2 {
                any = true;
            }
        }
        if !any {
            return;
        }
        let height = self.height;
        // 总线的口占掉的行（used，加进来的先后另记，后面按这个先后标地面）、别的口要让开的行（avoid）
        let mut used: Vec<f64> = Vec::new();
        let mut avoid: Vec<f64> = Vec::new();
        let has = |set: &[f64], y: f64| set.iter().any(|&q| same_value_zero(q, y));
        // 别的从这一边进出的口多半落在自己那段的行（段本来就伸到边缘列时只能在那一行）：总线的口不放这几行，不然正好挡在它外面
        for (i, leg) in legs.iter().enumerate() {
            let edge = match &leg.kind {
                LegKind::Link(_) => continue,
                LegKind::In(x) => x.edge,
                LegKind::Out(x) => x.edge,
            };
            if edge != xe {
                continue;
            }
            if is_in(leg) && of[i].is_some_and(|j| cnt[j] > 1) {
                continue;
            }
            let y = self.leg_y[i];
            if !has(&avoid, y) {
                avoid.push(y);
            }
        }
        let blocked =
            |used: &[f64], y: f64| y < 0.0 || y >= height || has(used, y) || has(&avoid, y);
        // pick：从 y 起往 dir 那边挑 n 行能放口的（跳过放不了的，连着跳过不超过 3 行：两个口中间空不超过 3 行），依次写进 out；挑不够返回 false
        let pick = |used: &[f64], mut y: f64, dir: f64, n: usize, out: &mut Vec<f64>| -> bool {
            out.clear();
            let mut skip = 0;
            while out.len() < n {
                if y < 0.0 || y >= height {
                    return false;
                }
                if !blocked(used, y) {
                    out.push(y);
                    skip = 0;
                } else {
                    skip += 1;
                    if skip > 3 {
                        return false;
                    }
                }
                y += dir;
            }
            true
        };
        let y_of = |l: usize| self.leg_y[l];
        // 方案：(带, 口的行, 总线的列)
        let mut bus: Vec<(usize, f64, f64)> = Vec::new();
        let mut off = xe; // 下一组总线从哪一列往外排（往右）
        let (mut ru, mut rd) = (Vec::new(), Vec::new());
        for (j, &nj) in cnt.iter().enumerate() {
            if nj < 2 {
                continue;
            }
            let ls: Vec<usize> = (0..legs.len()).filter(|&i| of[i] == Some(j)).collect();
            let n = ls.len();
            // ys：各条带的行从小到大
            let mut ys: Vec<f64> = Vec::with_capacity(n);
            for &l in &ls {
                let y = y_of(l);
                let mut q = ys.len();
                ys.push(y);
                while q > 0 && ys[q - 1] - y > 0.0 {
                    ys[q] = ys[q - 1];
                    q -= 1;
                }
                ys[q] = y;
            }
            let mid = ys[(n - 1) >> 1];
            // up：行不低于中位数的，近的在前；dn：低于中位数的，近的在前
            let mut up: Vec<usize> = Vec::new();
            let mut dn: Vec<usize> = Vec::new();
            for &l in &ls {
                let yl = y_of(l);
                if yl >= mid {
                    let mut q = up.len();
                    up.push(l);
                    while q > 0 && y_of(up[q - 1]) - yl > 0.0 {
                        up[q] = up[q - 1];
                        q -= 1;
                    }
                    up[q] = l;
                }
                if yl < mid {
                    let mut q = dn.len();
                    dn.push(l);
                    while q > 0 && yl - y_of(dn[q - 1]) > 0.0 {
                        dn[q] = dn[q - 1];
                        q -= 1;
                    }
                    dn[q] = l;
                }
            }
            // 往上那组从 at 起往上挑、往下那组从 at − 1 起往下挑；at 从中位数那一行往两边找（k = 0 只试中位数，之后先 mid − k 再 mid + k），
            // 两组之间也不空超过 3 行。往上那组挑不到就不用挑往下那组（pick 不改状态）
            let mut got = false;
            let mut k = 0.0;
            while k <= height && !got {
                for q in 0..(if k != 0.0 { 2 } else { 1 }) {
                    let at = if k != 0.0 {
                        if q == 1 {
                            mid + k
                        } else {
                            mid - k
                        }
                    } else {
                        mid
                    };
                    if !pick(&used, at, 1.0, up.len(), &mut ru) {
                        continue;
                    }
                    if !pick(&used, at - 1.0, -1.0, dn.len(), &mut rd) {
                        continue;
                    }
                    if !ru.is_empty() && !rd.is_empty() && ru[0] - rd[0] - 1.0 > 3.0 {
                        continue;
                    }
                    got = true;
                    break;
                }
                k += 1.0;
            }
            if !got {
                continue; // 放不下：各走各的
            }
            for &y in ru.iter().chain(&rd) {
                if !has(&used, y) {
                    used.push(y);
                }
            }
            for (i, &l) in dn.iter().enumerate() {
                bus.push((l, rd[i], off + 1.0 + i as f64));
            }
            for (i, &l) in up.iter().enumerate() {
                bus.push((l, ru[i], off + 1.0 + i as f64));
            }
            off += up.len().max(dn.len()) as f64;
        }
        for (l, py, col) in bus {
            let LegKind::In(x) = &mut self.c.legs[l].kind else {
                unreachable!("总线上的都是入口");
            };
            x.edge = off + 1.0;
            x.py = py;
            x.bus = Some(col);
            self.push_port(l, false, Some(true), None);
        }
        // 别的口不放这几行，也不直接接到这几行的边缘
        for y in used {
            self.ground.put(xe, y);
        }
    }

    /// 这条带的口能不能放在第 y 行（段头本来就在边缘列的，自己那一行也行）
    fn port_fits(&self, l: usize, xe: f64, y: f64) -> Result<bool, RouteError> {
        let y0 = self.leg_y[l];
        if self.port_ok(xe, y0, y) {
            return Ok(true);
        }
        if y != y0 || gap_of(&self.c.legs[l]).is_some() {
            return Ok(false);
        }
        let (_, _, end) = self.seg_end(l)?;
        Ok(self.c.at_port(end, xe))
    }

    /// 进口都在右边、出口都在左边，各在一处（opt.portSides；layout/belts.js 让原料都从右边进、成品尽量从左边出）。这里排一边：
    /// 各条带的口往中间那条挪，都在边缘那一列里竖着走、互不重叠，不用往外加列（near_rows）；同一种东西的口挨着。
    /// 右边排不成这样的往外加几列（outer_rows）；左边没有往外加的余地，不管种类、能靠多近算多近
    fn gather_ports(&mut self, inward: bool, xe: f64) -> Result<(), RouteError> {
        let mut ls: Vec<usize> = (0..self.c.legs.len())
            .filter(|&l| {
                let leg = &self.c.legs[l];
                !matches!(leg.kind, LegKind::Link(_))
                    && is_in(leg) == inward
                    && leg.edge() == Some(xe)
                    && leg.seam.is_none()
                    && !self.west_has(leg.item_id)
            })
            .collect();
        if ls.len() < 2 {
            return Ok(());
        }
        ls.sort_by(|&a, &b| self.leg_y[a].total_cmp(&self.leg_y[b]));
        let mut kinds: Vec<(RealItem, Vec<usize>)> = Vec::new();
        for &l in &ls {
            let k = self.c.legs[l].item_id.real();
            match kinds.iter_mut().find(|g| g.0 == k) {
                Some(g) => g.1.push(l),
                None => kinds.push((k, vec![l])),
            }
        }
        let mut groups: Vec<(f64, Vec<usize>)> = kinds
            .into_iter()
            .map(|(_, g)| {
                let sum: f64 = g.iter().fold(0.0, |a, &l| a + self.leg_y[l]);
                (sum / g.len() as f64, g)
            })
            .collect();
        groups.sort_by(|a, b| a.0.total_cmp(&b.0));
        let order: Vec<usize> = groups.iter().flat_map(|g| g.1.iter().copied()).collect();
        if let Some(rows) = self.near_rows(&order, xe, true)? {
            return self.place_rows(&order, &rows, xe);
        }
        if xe != self.c.x_r {
            let rows = self.near_rows(&ls, xe, false)?.expect("松着排总有结果");
            return self.place_rows(&ls, &rows, xe);
        }
        self.outer_rows(&groups, &ls, xe)
    }

    /// 几条带的口定在边缘那一列的这几行（NaN：放不下，在下面照平常找口）
    fn place_rows(&mut self, order: &[usize], rows: &[f64], xe: f64) -> Result<(), RouteError> {
        for (&l, &y) in order.iter().zip(rows) {
            if y.is_nan() {
                continue;
            }
            let y0 = self.leg_y[l];
            if y == y0 && self.ground_to(l, xe)? {
                let (_, _, end) = self.seg_end(l)?;
                let e = end_mut(&mut self.c.legs[l]);
                *e.direct = Some(true);
                *e.edge = end;
            } else {
                self.ground.put(xe, y);
                if y != y0 {
                    self.ground.put(xe, y + jsmath::sign(y0 - y));
                }
            }
            *end_mut(&mut self.c.legs[l]).py = y;
            let direct = self.c.legs[l].direct();
            self.push_port(l, direct, None, None);
        }
        Ok(())
    }

    /// 几条带的口往中间那条挪：竖着走的那截（自己那行到口那行）互不重叠，挨着的两个口隔不超过 APART 行。返回各在哪一行。
    /// 各条带自己的行不是从小到大、挨不到这么近的，tight 时返回 None，不然能靠多近算多近、放不下的写 NaN
    fn near_rows(
        &self,
        ls: &[usize],
        xe: f64,
        tight: bool,
    ) -> Result<Option<Vec<f64>>, RouteError> {
        let from: Vec<f64> = ls.iter().map(|&l| self.leg_y[l]).collect();
        let n = from.len();
        let mut at = vec![f64::NAN; n];
        let mid = (n - 1) >> 1;
        if self.port_fits(ls[mid], xe, from[mid])? {
            at[mid] = from[mid];
        } else if tight {
            return Ok(None);
        }
        for d in [1.0f64, -1.0] {
            let mut last = from[mid]; // 上一条的口、竖着走的那截最远到哪一行
            let mut edge = from[mid];
            let mut i = mid as isize + d as isize;
            while i >= 0 && (i as usize) < n {
                let k = i as usize;
                let lo = edge + d;
                let want = if (lo - (last + APART * d)) * d > 0.0 {
                    lo
                } else {
                    last + APART * d
                };
                let top = if (want - from[k]) * d > 0.0 {
                    from[k]
                } else {
                    want
                };
                let mut y = f64::NAN;
                // 先往里找，再往外找；离自己那行只隔 1 行的（斜坡顶就是拐角）留到最后
                for pass in 0..2 {
                    if !y.is_nan() {
                        break;
                    }
                    let mut q = top;
                    while y.is_nan() && (q - lo) * d >= 0.0 {
                        if (pass == 1 || (q - from[k]).abs() != 1.0)
                            && self.port_fits(ls[k], xe, q)?
                        {
                            y = q;
                        }
                        q -= d;
                    }
                    let mut q = top + d;
                    while y.is_nan() && (from[k] - q) * d >= 0.0 {
                        if (pass == 1 || (q - from[k]).abs() != 1.0)
                            && self.port_fits(ls[k], xe, q)?
                        {
                            y = q;
                        }
                        q += d;
                    }
                }
                if tight && (y.is_nan() || (y - last).abs() > APART) {
                    return Ok(None);
                }
                at[k] = y;
                if !y.is_nan() {
                    last = y;
                }
                if (from[k] - edge) * d > 0.0 {
                    edge = from[k];
                }
                i += d as isize;
            }
        }
        Ok(Some(at))
    }

    /// 口排在右边布局外：一条带占一列竖着走，口都在最外面那一列、挨着的几行。几种东西一种接一种，竖直段碰上了的再往外一列
    fn outer_rows(
        &mut self,
        groups: &[(f64, Vec<usize>)],
        ls: &[usize],
        xe: f64,
    ) -> Result<(), RouteError> {
        let order: Vec<usize> = groups.iter().flat_map(|g| g.1.iter().copied()).collect();
        let mut free: Vec<f64> = Vec::new();
        let mut y = 0.0;
        while y < self.height.trunc() {
            let mut open = !self.ground.has(xe, y);
            for &l in ls {
                if open {
                    break;
                }
                open = self.leg_y[l] == y && self.port_fits(l, xe, y)?;
            }
            if open {
                free.push(y);
            }
            y += 1.0;
        }
        let from: Vec<f64> = order.iter().map(|&l| self.leg_y[l]).collect();
        let Some(at) = out_rows(&from, &free) else {
            return Ok(()); // 空行不够：各走各的
        };
        let mut runs: Vec<(f64, f64, f64)> = Vec::new(); // 已排好的竖直段（列，上下两头的行）
                                                         // 第一列就用边缘那一列；有段头顶到那一列的让出来，从外面一列排起
        let mut first = xe - 1.0;
        for &l in &order {
            if self.c.segments[seg_index(self.c, &self.c.legs[l])].entry_x == Some(xe) {
                first = xe;
            }
        }
        for (_, g) in groups {
            let from: Vec<f64> = g.iter().map(|&l| self.leg_y[l]).collect();
            let to = &at[runs.len()..runs.len() + g.len()];
            let col = out_cols(&from, to);
            let span: Vec<(f64, f64)> = from
                .iter()
                .zip(to)
                .map(|(&a, &b)| (jsmath::min(a, b), jsmath::max(a, b)))
                .collect();
            let mut base = first;
            while span.iter().zip(&col).any(|(s, c)| {
                runs.iter()
                    .any(|r| r.0 == base + c && r.1 <= s.1 && s.0 <= r.2)
            }) {
                base += 1.0;
            }
            for (s, c) in span.iter().zip(&col) {
                runs.push((base + c, s.0, s.1));
            }
        }
        let x = runs
            .iter()
            .fold(f64::NEG_INFINITY, |a, r| jsmath::max(a, r.0))
            + 1.0;
        for (i, &l) in order.iter().enumerate() {
            let LegKind::In(k) = &mut self.c.legs[l].kind else {
                unreachable!("往外排的都是入口");
            };
            k.edge = x;
            k.py = at[i];
            k.bus = Some(runs[i].0);
            self.push_port(l, false, Some(true), None);
            self.ground.put(xe, at[i]);
        }
        Ok(())
    }

    /// cellFree：方案里这一格能走（在布局的高度里，地面空着，这个方案也还没占）
    fn cell_free(&self, x: f64, y: f64) -> bool {
        y >= 0.0 && y < self.height && !self.ground.has(x, y) && !self.sd.used.has(x, y)
    }

    /// pathFree：右侧口和段同一行时，段的端头沿地面到走廊这一行都空着（夹带不落地接）
    fn path_free(&self, l: usize, col: f64) -> Result<bool, RouteError> {
        if gap_of(&self.c.legs[l]).is_some() {
            return Ok(false);
        }
        let (si, d, end) = self.seg_end(l)?;
        if self.c.at_port(end, col) {
            return Ok(true);
        }
        if (col - end) * d <= 0.0 {
            return Ok(false);
        }
        Ok(self.row_free(end, d, col, self.c.segments[si].y))
    }

    /// E1. 物流站靠左侧（sideStations）
    fn side_stations(&mut self) -> Result<(), RouteError> {
        // 站在最左侧 7 列（中心 x=3），第 7 列是主干走廊，生产区从第 8 列开始。站口：
        //   右侧 11/10/9 号口（中心 +2，上中下）经 +3 接到走廊；
        //   上侧 0/1/2 号口（中心 +2 行，右中左）各引一条地面车道沿站列往上，到目标行右拐接到走廊；
        //   下侧 8/7/6 号口同样往下（上下侧的口号是按逆时针编号推断的，待实测）。
        // 车道右拐不能互相交叉：往上的车道里最靠右的服务最低的行，往左依次更高；往下的同理。
        // 左侧的口朝着蓝图外面，不用。
        // 夹带（labGaps）的高架从带尾升起后在上方通道第一条轨头顶那一行走：当成段尾在那一行（groundTo、pathFree 对它都不落地接）
        let opt = self.opt;
        // 按真实物品和进出分（同 stations.js 的 stationGroups）：送出去的设为供应，要进的设为需求；副产物和产线自己要用的同种物品
        // 各占一格、不进同一座站（下面 groupBy；game-rules 第 37 条）
        let mut by_item: IndexMap<i64, Vec<usize>> = IndexMap::default();
        for (i, l) in self.c.legs.iter().enumerate() {
            let real = l.item_id.real().0 as i64;
            let key = match l.kind {
                LegKind::Link(_) => continue,
                LegKind::In(_) => real,
                LegKind::Out(_) => -1 - real, // 送出去的键取负，和要进的分开
            };
            by_item.entry(key).or_default().push(i);
        }
        let mut items: Vec<SideItem> = Vec::with_capacity(by_item.len());
        for (key, ls) in by_item {
            let mut a = 0.0;
            for &l in &ls {
                a += self.leg_y[l];
            }
            let it = SideItem {
                item_id: ItemKey((if key < 0 { -1 - key } else { key }) as u32),
                y: a / ls.len() as f64,
                role: role_of(&self.c.legs, &ls),
                legs: ls,
            };
            // 按 y 从小到大插入
            let mut j = items.len();
            while j > 0 && items[j - 1].y - it.y > 0.0 {
                j -= 1;
            }
            items.insert(j, it);
        }
        self.sd.items = items;
        let col = self.c.corridor;
        let sx = self.c.station_x;
        // 块外的站（planLine 的 avoidStations，plan/avoid.js）：站列里哪座离它们太近，这组站位不要
        let outside: Option<Clash> =
            opt.avoid_stations
                .as_deref()
                .filter(|a| !a.is_empty())
                .map(|a| {
                    // zoneEw(c)：pos 里第一块的组按纬度区排时东西向最窄的格宽
                    let ew = self
                        .c
                        .pos_iter()
                        .next()
                        .and_then(|(_, p)| self.c.graph.group(p.g).lat_ew);
                    avoid_clash(
                        a,
                        opt.station.as_ref().and_then(|s| s.kind),
                        station_ew_ratio(ew),
                    )
                });
        self.pick(outside.as_ref(), sx, col)?;
        // 怎么挪都离块外的站太近：照旧排，按不可行记
        if self.sd.chosen.is_none() {
            self.pick(None, sx, col)?;
            let amount = self.c.p().route;
            self.c.penalties.add(
                PenaltyKind::Route,
                amount,
                "靠左侧的站列离块外的物流站太近",
                None,
                None,
                None,
                None,
            );
        }
        let ci = self.sd.chosen.ok_or_else(|| {
            RouteError::new(format!(
                "靠左侧的站列一个站位也没试（高度 {}）：JS 读 chosen.nOrph 抛错",
                jsmath::number_to_string(self.height)
            ))
        })?;
        let plan = std::mem::take(&mut self.sd.plans[ci]);
        if !plan.orph.is_empty() {
            let amount = self.c.p().route * plan.orph.len() as f64;
            self.c.penalties.add(
                PenaltyKind::Route,
                amount,
                format!("物流站的站口不够用（{} 条带没接上站）", plan.orph.len()),
                None,
                None,
                None,
                None,
            );
        }
        let groups = plan.groups.clone().expect("选中的方案记了分组");
        for (k, g) in groups.iter().enumerate() {
            let st = SideStation {
                x: sx,
                y: plan.cen[k],
                items: g
                    .iter()
                    .map(|p| {
                        let it = &self.sd.items[p.item];
                        StationItem {
                            item_id: it.item_id,
                            role: it.role,
                        }
                    })
                    .collect(),
                ports: Vec::new(),
            };
            for dx in -3..=3 {
                for dy in -3..=3 {
                    self.ground.put(st.x + dx as f64, st.y + dy as f64);
                }
            }
            self.stations.push(st);
        }
        for rec in &plan.recs {
            let l = rec.leg;
            let sy_leg = self.leg_y[l]; // JS 的 segOf(leg).y
            let py = rec.py;
            // stub：一串 [x, y, 0]
            let mut stub: Vec<Cell> = Vec::new();
            if rec.up == 0.0 {
                stub.push([sx + 2.0, py, 0.0]);
                stub.push([sx + 3.0, py, 0.0]);
            } else {
                let (x0, sy, up) = (rec.x0, rec.sy, rec.up);
                stub.push([x0, sy + 2.0 * up, 0.0]);
                stub.push([x0, sy + 3.0 * up, 0.0]);
                let mut y = sy + 4.0 * up;
                for _ in 0..rec.nv {
                    stub.push([x0, y, 0.0]);
                    y += up;
                }
                stub.push([x0, py, 0.0]);
                for x in span(x0 + 1.0, sx + 3.0) {
                    stub.push([x, py, 0.0]);
                }
            }
            for cell in &stub {
                self.ground.put(cell[0], cell[1]);
            }
            {
                let e = end_mut(&mut self.c.legs[l]);
                *e.edge = col;
                *e.py = py;
                *e.station = Some(LegStation {
                    k: rec.k as u32,
                    slot: rec.slot,
                });
                *e.stub = Some(stub);
            }
            if sy_leg == py && self.ground_to(l, col)? {
                *end_mut(&mut self.c.legs[l]).direct = Some(true);
            } else {
                self.ground.put(col, py);
                let dir = jsmath::sign(sy_leg - py);
                if truthy(dir) {
                    self.ground.put(col, py + dir);
                }
            }
            let leg = &self.c.legs[l];
            self.stations[rec.k].ports.push(StationPort {
                slot: rec.slot,
                leg: Some(leg.id),
                item_id: leg.item_id,
                dir: if is_in(leg) { Io::Out } else { Io::In },
                spray: None,
                warper: None,
            });
            let direct = leg.direct();
            self.push_port(l, direct, None, Some((rec.k, rec.slot)));
        }
        // 实在分不到站口的带：退回成走廊上的普通出入口（已经按不可行重罚，这里只保证几何能生成）
        for &l in &plan.orph {
            let sy_leg = self.leg_y[l];
            let py = self.port_y(col, sy_leg);
            let e = end_mut(&mut self.c.legs[l]);
            *e.edge = col;
            *e.py = py;
            self.ground.put(col, py);
            if py != sy_leg {
                self.ground.put(col, py + jsmath::sign(sy_leg - py));
            }
            self.push_port(l, false, None, None);
        }
        Ok(())
    }

    /// groupBy：按目标行从低到高贪心装站，每座站最多 stationItemCap 种物品、cap 条带（同种物品超过 9 条时拆到下一座站，那座站也存它）
    fn group_by(&self, cap: f64, slots: Option<&StationSlots>) -> Groups {
        let kinds = station_item_cap(slots);
        let items = &self.sd.items;
        let mut groups: Groups = Vec::new();
        let mut n = 0usize;
        for (qi, it) in items.iter().enumerate() {
            let len = it.legs.len();
            let mut i = 0;
            while i < len {
                // 不超过 9 条时这一份就是整种物品
                let part = Part {
                    item: qi,
                    lo: i,
                    hi: if len <= 9 { len } else { (i + 9).min(len) },
                };
                let plen = part.hi - part.lo;
                let fresh = match groups.last() {
                    None => true,
                    Some(cur) => {
                        cur.len() as f64 >= kinds
                            || (n + plen) as f64 > cap
                            || cur.iter().any(|q| {
                                let o = &items[q.item];
                                o.item_id == it.item_id && o.role != it.role
                            })
                    }
                };
                if fresh {
                    groups.push(Vec::new());
                    n = 0;
                }
                groups.last_mut().expect("刚放进去").push(part);
                n += plen;
                i += 9;
            }
        }
        keep_free_slot(&mut groups, slots); // 留够增产剂、翘曲器要的空格
        groups
    }

    /// centersFor：每座站的中心行，尽量对准它那组带的平均行（mid：取整后的平均行，和平移无关），相邻两站至少隔 PITCH（中间留出车道拐弯的空行）
    fn centers_for(&self, mid: &[f64], shift: f64) -> Vec<f64> {
        let n = mid.len();
        let mut out: Vec<f64> = mid.iter().map(|&m| m + shift).collect();
        fwd_centers(&mut out);
        for k in (0..n).rev() {
            let next = if k + 1 < n {
                out[k + 1] - PITCH
            } else {
                f64::INFINITY
            };
            out[k] = jsmath::min(jsmath::min(out[k], self.height - 4.0), next);
        }
        fwd_centers(&mut out);
        out
    }

    /// pick：按每座站最多几条带（CAPS）一档档试；avoid 给了就让开块外的站（JS 的 respect）
    fn pick(&mut self, avoid: Option<&Clash>, sx: f64, col: f64) -> Result<(), RouteError> {
        let opt = self.opt;
        let slots = opt.station.as_ref().and_then(|s| s.slots.as_ref());
        let mut seen: Vec<Vec<usize>> = Vec::new();
        for cap in CAPS {
            let groups = Rc::new(self.group_by(cap, slots));
            let sig: Vec<usize> = groups.iter().map(Vec::len).collect();
            if seen.contains(&sig) {
                continue; // 同样的分法不用再试
            }
            seen.push(sig);
            let need = groups.len() as f64 * PITCH - 1.0;
            if need > self.height {
                if self.sd.chosen.is_some() {
                    continue; // 只有最少站数的方案才值得为它加高
                }
                self.height = need;
            }
            // 站位：在对准各组平均行的基础上整体上下平移，平移到顶到底为止。每组的带和平均行和平移无关，先算好
            let lss: Vec<Vec<usize>> = groups
                .iter()
                .map(|g| {
                    g.iter()
                        .flat_map(|p| self.sd.items[p.item].legs[p.lo..p.hi].iter().copied())
                        .collect()
                })
                .collect();
            let mid: Vec<f64> = lss
                .iter()
                .map(|ls| {
                    let a = ls.iter().fold(0.0, |a, &l| a + self.leg_y[l]);
                    jsmath::round(a / ls.len() as f64)
                })
                .collect();
            // 平移越大，每座站的中心行都不减（centersFor 里只有取大、取小），所以同样的站位总是连成一段：和上一个比就能去重（NaN 也当相同）
            let mut prev: Option<Vec<f64>> = None;
            let mut shift = -self.height;
            let top = self.height;
            while shift <= top {
                let centers = self.centers_for(&mid, shift);
                shift += 1.0;
                // sameCenters：和上一个一样（NaN 也当相同）
                if prev
                    .as_ref()
                    .is_some_and(|p| p.iter().zip(&centers).all(|(&a, &b)| same_value_zero(a, b)))
                {
                    continue;
                }
                prev = Some(centers.clone());
                if avoid.is_some_and(|o| centers.iter().any(|&y| o.hits(sx, y))) {
                    continue;
                }
                let bound = self
                    .sd
                    .chosen
                    .map_or(f64::INFINITY, |c| self.sd.plans[c].cost);
                let spare = self.sd.spare;
                let p = self.try_plan(&groups, &lss, &centers, bound, spare, sx, col)?;
                if let Some(p) = p {
                    if self.sd.chosen.is_none_or(|c| p < self.sd.plans[c].cost) {
                        self.sd.chosen = Some(spare);
                        self.sd.spare = 1 - spare;
                        let ch = &mut self.sd.plans[spare];
                        ch.cost = p;
                        ch.groups = Some(Rc::clone(&groups));
                        ch.cen = centers;
                    }
                }
            }
            if let Some(c) = self.sd.chosen {
                let ch = &self.sd.plans[c];
                if ch.orph.is_empty() && ch.cost < 1000.0 {
                    break; // 最少站数已经全接上，不再加站
                }
            }
        }
        Ok(())
    }

    /// 方案里记一条带的站口
    fn record(&mut self, rec: Rec) {
        self.sd.plans[self.sd.cur].recs.push(rec);
    }

    /// 分不到口的带
    fn orphan(&mut self, l: usize) {
        self.sd.plans[self.sd.cur].orph.push(l);
    }

    /// tryPlan：给定分组和站位，给每条带分配站口；方案写进 plans[out]，返回代价（不改动别的状态）。
    /// 每座站：离站心 3 行以内的带优先用右侧 3 个口；在站上方的用上侧车道，下方的用下侧车道（各 3 条）。
    /// 车道沿站列竖直走到目标行（被占就再往外挪），右拐接到走廊。分不到口的带记为 orphan，代价 1000。
    /// 代价只增不减（每一项都 ≥ 0，分不到口的最后每条再加 1000）：排完一座站时已经不比 bound 便宜，就不可能被选上，直接返回 None
    #[allow(clippy::too_many_arguments)]
    fn try_plan(
        &mut self,
        groups: &Groups,
        lss: &[Vec<usize>],
        centers: &[f64],
        bound: f64,
        out: usize,
        sx: f64,
        col: f64,
    ) -> Result<Option<f64>, RouteError> {
        self.sd.cur = out;
        let plan = &mut self.sd.plans[out];
        plan.recs.clear();
        plan.orph.clear();
        // 方案里已占用的地面格：先把所有站体占上，车道不能穿过别的站
        self.sd.used.renew();
        for &sy in centers {
            for dx in -3..=3 {
                for dy in -3..=3 {
                    self.sd.used.put(sx + dx as f64, sy + dy as f64);
                }
            }
        }
        // 每座站本身也有代价，不随便多放
        self.sd.cost = groups.len() as f64 * 20.0;
        // 每座站分池用的：near、right、ups、downs、spill
        let (mut near, mut right, mut ups, mut downs, mut spill) =
            (Vec::new(), Vec::new(), Vec::new(), Vec::new(), Vec::new());
        let base_dys = right_dys();
        for (k, ls) in lss.iter().enumerate() {
            let sy = centers[k];
            let y = |l: usize| self.leg_y[l];
            // 分池：近的进右侧，远的按上下进车道；某个池满了，多出来的依次挪到右侧、对面车道，再不行就是 orphan
            // near：离站心 3 行以内的，按离站心从近到远；right 是它的前 3 条
            near.clear();
            for &l in ls {
                if (y(l) - sy).abs() <= 3.0 {
                    let d = (y(l) - sy).abs();
                    let mut j = near.len();
                    near.push(l);
                    while j > 0 && (y(near[j - 1]) - sy).abs() - d > 0.0 {
                        near[j] = near[j - 1];
                        j -= 1;
                    }
                    near[j] = l;
                }
            }
            right.clear();
            right.extend(near.iter().take(3).copied());
            // ups：不在 right 里、在站心或以上的，远的在前；downs：在站心以下的，远的在前
            ups.clear();
            downs.clear();
            for &l in ls {
                if right.contains(&l) {
                    continue;
                }
                let yl = y(l);
                if yl >= sy {
                    let mut j = ups.len();
                    ups.push(l);
                    while j > 0 && yl - y(ups[j - 1]) > 0.0 {
                        ups[j] = ups[j - 1];
                        j -= 1;
                    }
                    ups[j] = l;
                } else if yl < sy {
                    let mut j = downs.len();
                    downs.push(l);
                    while j > 0 && y(downs[j - 1]) - yl > 0.0 {
                        downs[j] = downs[j - 1];
                        j -= 1;
                    }
                    downs[j] = l;
                }
            }
            // spill：ups 第 3 条以后的，接着 downs 第 3 条以后的
            spill.clear();
            spill.extend(ups.iter().skip(3).chain(downs.iter().skip(3)).copied());
            ups.truncate(3);
            downs.truncate(3);
            for &l in &spill {
                if right.len() < 3 {
                    right.push(l);
                } else if ups.len() < 3 {
                    ups.push(l);
                } else if downs.len() < 3 {
                    downs.push(l);
                } else {
                    self.orphan(l);
                }
            }
            self.lanes(&mut ups, 1.0, sy, k, sx, col);
            self.lanes(&mut downs, -1.0, sy, k, sx, col);
            // 右侧 3 个口：按目标行从低到高试下中上的排列，出入口格被占了就换
            let y = |l: usize| self.leg_y[l];
            for i in 1..right.len() {
                let l = right[i];
                let mut j = i;
                while j > 0 && y(right[j - 1]) - y(l) > 0.0 {
                    right[j] = right[j - 1];
                    j -= 1;
                }
                right[j] = l;
            }
            let nr = right.len();
            // 最好的排列是第 bq 种（没有时 None）、代价 bc
            let mut best: Option<(usize, f64)> = None;
            for (q, perm) in base_dys.iter().enumerate() {
                let dys = &perm[..nr];
                let mut cc = 0.0;
                let mut ok = true;
                for (i, &leg) in right.iter().enumerate() {
                    let py = sy + dys[i];
                    let s_y = y(leg);
                    if s_y == py && self.path_free(leg, col)? && self.cell_free(col, py) {
                        continue;
                    }
                    if !self.cell_free(col, py) {
                        ok = false;
                    }
                    let dir = jsmath::sign(s_y - py);
                    let next_is_port = truthy(dir) && dys.iter().any(|&v| v == dys[i] + dir);
                    if truthy(dir) && !self.cell_free(col, py + dir) && !next_is_port {
                        ok = false;
                    }
                    // 走廊里口的下一格是另一个站口时，只能在口上一边转弯一边升起（难看），尽量换个排列
                    if next_is_port {
                        cc += 30.0;
                    }
                    cc += (py - s_y).abs() * 3.0 + if dys[i] == 0.0 { 2.0 } else { 0.0 };
                }
                if !ok {
                    cc += 1000.0;
                }
                if best.is_none_or(|(_, bc)| cc < bc) {
                    best = Some((q, cc));
                }
            }
            match best {
                Some((_, bc)) if bc >= 1000.0 => {
                    self.sd.cost += 1000.0;
                    for &l in &right {
                        self.orphan(l);
                    }
                }
                Some((bq, _)) => {
                    let dys = &base_dys[bq][..nr];
                    for (i, &leg) in right.iter().enumerate() {
                        let dy = dys[i];
                        let py = sy + dy;
                        self.record(Rec {
                            leg,
                            k,
                            slot: right_slot(dy),
                            py,
                            x0: 0.0,
                            sy: 0.0,
                            up: 0.0,
                            nv: 0,
                        });
                        self.sd.used.put(col, py);
                        self.sd.cost += 2.0 + (py - self.leg_y[leg]).abs() * 3.0;
                    }
                    // 只标刚记的这几条右侧口（之前记的都已经用这个戳标过）
                    for (i, &leg) in right.iter().enumerate() {
                        let py = sy + dys[i];
                        let dir = jsmath::sign(self.leg_y[leg] - py);
                        if truthy(dir) {
                            self.sd.used.put(col, py + dir);
                        }
                    }
                }
                None => {}
            }
            let n_orph = self.sd.plans[self.sd.cur].orph.len() as f64;
            if self.sd.cost + n_orph * 1000.0 >= bound {
                return Ok(None);
            }
        }
        let n_orph = self.sd.plans[self.sd.cur].orph.len() as f64;
        self.sd.cost += n_orph * 1000.0;
        Ok(Some(self.sd.cost))
    }

    /// lanes：车道，up = 1 往上（0/1/2 号口），up = −1 往下（8/7/6 号口）。离站近的车道用最靠右的口，拐弯不交叉。pool 是这一边的带，sy、k 是这座站。
    /// stub 的格子：竖直那段 sy + 2·up、sy + 3·up、出了站体的第一格 start 起 nv 格、py，再是 x0 + 1 到 sx + 3 那一行；
    /// 这里按这些格子标占用，长度 2 + nv + 1 + 那一行的格数
    fn lanes(&mut self, pool: &mut [usize], up: f64, sy: f64, k: usize, sx: f64, col: f64) {
        // 按 yOf × up 从小到大排（稳定的插入排序）
        for i in 1..pool.len() {
            let l = pool[i];
            let yl = self.leg_y[l];
            let mut j = i;
            while j > 0 && (self.leg_y[pool[j - 1]] - yl) * up > 0.0 {
                pool[j] = pool[j - 1];
                j -= 1;
            }
            pool[j] = l;
        }
        let mut prev = if up > 0.0 {
            f64::NEG_INFINITY
        } else {
            f64::INFINITY
        };
        for (i, &leg) in pool.iter().enumerate() {
            let dx = 1.0 - i as f64;
            let slot = if up > 0.0 { UP_SLOTS[i] } else { DOWN_SLOTS[i] };
            let s_y = self.leg_y[leg];
            let x0 = sx + dx;
            let start = sy + 4.0 * up; // 出了站体的第一格
            let want = if up > 0.0 {
                jsmath::max(jsmath::max(s_y, start), prev + 1.0)
            } else {
                jsmath::min(jsmath::min(s_y, start), prev - 1.0)
            };
            let mut nv = 0; // 竖直那段从 start 起到 py 之前的格数
            let mut py = start;
            let mut ok = false;
            while py >= 0.0 && py < self.height {
                if !self.cell_free(x0, py) {
                    break; // 竖直车道被挡住，再往外也过不去
                }
                if (py - want) * up >= 0.0 {
                    // 右拐那一段（x0 + 1 到 sx + 3）的地面都空着
                    let turn_free = span(x0 + 1.0, sx + 3.0).all(|x| self.cell_free(x, py));
                    let dir = jsmath::sign(s_y - py);
                    if turn_free
                        && self.cell_free(col, py)
                        && (!truthy(dir) || self.cell_free(col, py + dir))
                    {
                        ok = true;
                        break;
                    }
                }
                nv += 1;
                py += up;
            }
            if !ok {
                self.orphan(leg);
                continue;
            }
            prev = py;
            self.record(Rec {
                leg,
                k,
                slot,
                py,
                x0,
                sy,
                up,
                nv,
            });
            let used = &mut self.sd.used;
            used.put(x0, sy + 2.0 * up);
            used.put(x0, sy + 3.0 * up);
            let mut y = start;
            for _ in 0..nv {
                used.put(x0, y);
                y += up;
            }
            used.put(x0, py);
            let mut nt = 0;
            for x in span(x0 + 1.0, sx + 3.0) {
                used.put(x, py);
                nt += 1;
            }
            used.put(col, py);
            let pd = jsmath::sign(s_y - py);
            if truthy(pd) {
                used.put(col, py + pd);
            }
            // nv + 3 + nt 是 stub 的长度
            self.sd.cost += nv as f64 + 3.0 + nt as f64 + (py - s_y).abs() * 3.0;
        }
    }
}

/// fwdCenters：站位里往下推一遍，每座站不低于 3、不低于前一座 + PITCH
fn fwd_centers(c: &mut [f64]) {
    for k in 0..c.len() {
        let prev = if k > 0 {
            c[k - 1] + PITCH
        } else {
            f64::NEG_INFINITY
        };
        c[k] = jsmath::max(jsmath::max(c[k], 3.0), prev);
    }
}

/// roleOf：有送出去的带、且送出的不比要进的少：供应，否则需求
fn role_of(legs: &[Leg], ls: &[usize]) -> StationRole {
    let out = |l: usize| matches!(legs[l].kind, LegKind::Out(_));
    if !ls.iter().any(|&l| out(l)) {
        return StationRole::Demand;
    }
    let mut a = 0.0;
    for &l in ls {
        a += (if out(l) { 1.0 } else { -1.0 }) * legs[l].rate;
    }
    if a >= 0.0 {
        StationRole::Supply
    } else {
        StationRole::Demand
    }
}

/// 高架段接的段（入口的 to、出口的 from）在 segments 里的下标
fn seg_index(c: &RouteCtx, leg: &Leg) -> usize {
    let k = match &leg.kind {
        LegKind::In(x) => x.to,
        LegKind::Out(x) => x.from,
        LegKind::Link(_) => panic!("高架段 {} 是段到段的，没有出入口", leg.id),
    };
    usize::try_from(k)
        .ok()
        .filter(|&k| k < c.segments.len())
        .unwrap_or_else(|| {
            panic!(
                "高架段 {} 接的段 {k} 不在 segments 里（JS 读 undefined 的 y 抛错）",
                leg.id
            )
        })
}

/// gapRow：夹带那段高架水平走的那一行（当段尾所在的行用）
fn gap_row(c: &RouteCtx, leg: &Leg) -> f64 {
    let g = gap_of(leg).expect("夹带的出口");
    let gaps = c
        .lab_gaps
        .as_ref()
        .unwrap_or_else(|| panic!("高架段 {} 接夹带 {g}，c 里没有 labGaps", leg.id));
    gaps.get(g)
        .unwrap_or_else(|| panic!("高架段 {} 接的夹带 {g} 不在 labGaps 里", leg.id))
        .y1
        + 1.0
}

/// 几条带的口放哪几行：from 是各条带自己的行，free 是能放口的行（从小到大）。口的先后和 from 的先后一样，
/// 挨着的两个口隔不超过 APART 行，挑离各自那一行合起来最近的；没有挨得这么近的就放宽，空的行越少越好。空行不够返回 None
fn out_rows(from: &[f64], free: &[f64]) -> Option<Vec<f64>> {
    let mut best: Option<(f64, f64, &[f64])> = None;
    for w in free.windows(from.len()) {
        let mut wide = 0.0;
        for p in w.windows(2) {
            wide += jsmath::max(0.0, p[1] - p[0] - APART);
        }
        let mut far = 0.0;
        for (p, y) in w.iter().zip(from) {
            far += (p - y).abs();
        }
        if best.is_none_or(|b| (wide, far) < (b.0, b.1)) {
            best = Some((wide, far, w));
        }
    }
    best.map(|b| b.2.to_vec())
}

/// 几条带各走第几列（1 起，越大越靠外）：第 i 条从第 from[i] 行竖着走到第 to[i] 行，两样都从小到大。
/// 往上走的，走过后面那条的行，后面那条就要拐得更早（更靠里）；往下走的反过来。这样排互不交叉，列数最少
fn out_cols(from: &[f64], to: &[f64]) -> Vec<f64> {
    let n = from.len();
    let mut col = vec![1.0f64; n];
    for i in (0..n).rev() {
        for j in i + 1..n {
            if to[i] >= from[j] {
                col[i] = jsmath::max(col[i], col[j] + 1.0);
            }
        }
    }
    for j in 0..n {
        for i in 0..j {
            if to[j] <= from[i] {
                col[j] = jsmath::max(col[j], col[i] + 1.0);
            }
        }
    }
    col
}
