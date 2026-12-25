//! 高架（src/plan/layout/elevation.js，route() 的第五步 R5）：每段高架的格子（cellsFor）、逐段分配高度（liftLegs）、
//! 不用原地升降时的坡（rampLegs，noLift）、快速评估（estimateLegs，quick），和喷涂空当的保护区（sprayGuards，后处理也用）。
//! sprayGapCells 在 spray.rs，roadStats 在 roads.rs。对拍在 tests/elevation.rs。
//!
//! 三个分配函数开头都把 stage 改成 Elevated（JS 开头给每段加 shadow）；liftLegs 只给 direct 的段先写 level，
//! 别的段分完层才写，中途（elevAsk 看到的）没写的段 level 还是 UNSET（ctx.rs 开头的说明）。
//!
//! 和 JS 的差别（都不改结果）：
//! - JS 按线程复用的模块级数组（归属表、平面表、约束边、动态规划表）收进 [`Scratch`]，调用方一个线程留一份、每次传进来。
//!   归属表一格一个位表（每层一位，低 32 位是戳，免清零），平面表按戳；rampLegs 的平面表也按戳，只管各段走过的格。
//! - JS 的 cellCache 用 `段号 × 64 + 层` 当键（maxLevel ≥ 40 才会撞），这里用 (段号, 层)。
//! - JS 的格子 [x, y, z] 是共享的小数组（realizeFlat、rampLegs 原地改 z），这里各段各自一份，结果一样。
//!   liftLegs 算出来的各段各层的格子依次放在 Scratch 的格子池里（`Pooled` 记区间），落到段上时才抄成段自己的 Vec。
//! - JS 抛错的地方（高架段太多、格子超出归属表）返回 RouteError；JS 会抛 TypeError 的地方（取空数组的最后一格，走不到）panic。
//! - elevAsk（JS 挂在 c 上，经 solveLevels 的 onGreedy 调）是 [`lift_legs`] 的参数 `hook`。
use model::golden::fast::{HashMap, HashSet};

use crate::ctx::{RouteCtx, RouteError, Stage};
use crate::levels::{solve_levels_with, to_csr_with, Csr, LevelInput, LevelScratch};
use crate::shared::{gk, line};
use crate::spray::spray_gap_cells;
use model::ids::ItemKey;
use model::layout::{Cell, LabGap, Leg, LegKind, PenaltyKind, Port, Segment, Side, SprayGap};
use model::options::Opt;

/// 升降那一叠：地面那一端原地竖直升到第 L − DZ 层（gamedata.js 的 RAMP_MAX_DZ，现在是 0）
const DZ: f64 = data::RAMP_MAX_DZ;
// liftLegs 的 geo 只移了 DZ = 0 的写法（升降那一叠的平面格用第 1 层的影子格）
const _: () = assert!(
    DZ == 0.0,
    "RAMP_MAX_DZ 不是 0：liftLegs 的 geo 要改用第 2 层的影子格（JS 的 cellsAt(l, 2)）"
);

// ---------------------------------------------------------------- 小工具

/// JS 的 `a || b`（a 是数：0、-0、NaN 算假）
fn or(a: f64, b: f64) -> f64 {
    if a == 0.0 || a.is_nan() {
        b
    } else {
        a
    }
}

/// 段的 entryX、exitX 在算术里：JS 的 null 当 0（劈开的段没有 entryX；入口、段间高架不会接到劈开的段，见 belts.js）。
/// 比相等时直接比 Option（JS 的 null === 数 是假）
fn nz(v: Option<f64>) -> f64 {
    v.unwrap_or(0.0)
}

/// JS 的数写成字符串（罚分的说明里）
fn num(x: f64) -> String {
    jsmath::number_to_string(x)
}

/// ToLength（`Array.from({ length: k })` 的长度）：NaN 和负数是 0，小数往下取
fn to_length(k: f64) -> usize {
    if k > 0.0 {
        k.floor() as usize
    } else {
        0
    }
}

/// 两头都是不太大的整数时，从 a 一步 ±1 走到 b（含两头）有几格。这时一步一步加 ±1 每次都是准的，第 i 格（i ≥ 1）就是 a ± i，
/// 可以一次排好（第 0 格照旧用 a 本身，-0 也一样）；别的情况（JS 也是一步一步加）照旧一格一格走
fn int_steps(a: f64, b: f64) -> Option<usize> {
    if a.fract() == 0.0 && b.fract() == 0.0 && a.abs() < 1e15 && b.abs() < 1e15 {
        Some((b - a).abs() as usize + 1)
    } else {
        None
    }
}

/// runX：横着沿方向 d 从 a 走到 b 的格子 [x, y, z] 推进 cells（b 在 a 的反方向时没有）。
/// 两头不是有限数时 JS 会转不停（走不到），这里什么也不推
fn run_x(cells: &mut Vec<Cell>, a: f64, b: f64, d: f64, y: f64, z: f64) {
    if (b - a) * d < 0.0 || !(a.is_finite() && b.is_finite()) {
        return;
    }
    let st = if b >= a { 1.0 } else { -1.0 };
    if let Some(k) = int_steps(a, b) {
        cells.push([a, y, z]);
        cells.extend((1..k).map(|i| [a + st * i as f64, y, z]));
        return;
    }
    let mut x = a;
    while x != b + st {
        cells.push([x, y, z]);
        x += st;
    }
}

/// runY：竖着沿方向 d 从 a 走到 b 的格子（b 在 a 的反方向时没有）
fn run_y(cells: &mut Vec<Cell>, a: f64, b: f64, d: f64, x: f64, z: f64) {
    if (b - a) * d < 0.0 || !(a.is_finite() && b.is_finite()) {
        return;
    }
    let st = if b >= a { 1.0 } else { -1.0 };
    if let Some(k) = int_steps(a, b) {
        cells.push([x, a, z]);
        cells.extend((1..k).map(|i| [x, a + st * i as f64, z]));
        return;
    }
    let mut yy = a;
    while yy != b + st {
        cells.push([x, yy, z]);
        yy += st;
    }
}

/// pastY：line(a, b).slice(1) 的竖直格子，从 a 的下一格走到 b（a == b 时没有）
fn past_y(cells: &mut Vec<Cell>, a: f64, b: f64, x: f64, z: f64) {
    if !(a.is_finite() && b.is_finite()) {
        return;
    }
    let st = if b >= a { 1.0 } else { -1.0 };
    if let Some(k) = int_steps(a, b) {
        // 从 a + st 起（同 JS 的第一格），共 k − 1 格
        cells.extend((1..k).map(|i| [x, a + st * i as f64, z]));
        return;
    }
    let mut yy = a + st;
    while yy != b + st {
        cells.push([x, yy, z]);
        yy += st;
    }
}

fn last(cells: &[Cell]) -> Cell {
    *cells
        .last()
        .expect("高架段的水平部分是空的（JS 在这里取 undefined 的格子会抛 TypeError）")
}

// ---------------------------------------------------------------- sprayGuards

/// sprayGuards 的结果：喷涂机空当（layout/belts.js 的 sprayGap）要护住的格子，别的高架段不许压在候选位置的头顶
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Guards {
    /// 第 1~2 层让开：空当里喷涂机候选压着的格子 [x, y]（喷涂机身子两层高，取料孔在第 2 层）
    pub guard2: Vec<[f64; 2]>,
    /// 第 1 层让开：两个取料格候选左右的邻格 [x, y]（增产剂带要从那里在第 1 层横穿进出）
    pub guard1: Vec<[f64; 2]>,
    /// 高架上的窗口（legOut / legIn）：[x, y, z]，层数按那截高架定下来的层算
    pub guard_z: Vec<Cell>,
}

/// sprayGuards(segments, legs, placing)：跨过保护区的段只能去第 3 层以上（金字塔代价照算）。
/// legs 是 JS 的 null 时 None。placing：正在分层（liftLegs / rampLegs / estimateLegs）时窗口高架的头顶由它们自己管，这里不护；
/// 高架作废了的窗口（layout/ports.js 把段在地面接到了边缘，leg.direct）任何时候都按地面空当护
pub fn spray_guards(segments: &[Segment], legs: Option<&[Leg]>, placing: bool) -> Guards {
    let mut g = Guards::default();
    // 段号 → 骑着这段窗口的高架段（同一段有几个时后面的盖掉前面的，同 JS 的 Map.set）
    let mut win_leg: HashMap<u32, &Leg> = HashMap::default();
    if let Some(legs) = legs {
        for l in legs {
            if let Some(sp) = l.spray() {
                win_leg.insert(sp.seg, l);
            }
        }
    }
    for s in segments {
        let Some(kind) = s.spray_gap else {
            continue;
        };
        let cells = spray_gap_cells(s);
        if matches!(kind, SprayGap::LegOut | SprayGap::LegIn) {
            let Some(l) = legs.and_then(|_| win_leg.get(&s.id)) else {
                continue;
            };
            if !l.direct() {
                if placing {
                    continue;
                }
                // JS 的 l.level ?? 0：没写过 level（UNSET，NaN）的段和 0 一样都不大于 0
                let lv = l.level;
                if lv > 0.0 {
                    for &x in &cells {
                        g.guard_z.push([x, s.y, lv + 1.0]);
                        g.guard_z.push([x, s.y, lv + 2.0]);
                    }
                    for &x in cells.iter().take(2) {
                        g.guard_z.push([x, s.y - 1.0, lv + 1.0]);
                        g.guard_z.push([x, s.y + 1.0, lv + 1.0]);
                    }
                    continue;
                }
            }
            // 高架作废（窗口格成了段里的地面直带）或落在地面的（没分到层）：按地面空当算
        }
        for &x in &cells {
            g.guard2.push([x, s.y]);
        }
        // 取料格候选：流向上最靠前的两格
        for &x in cells.iter().take(2) {
            g.guard1.push([x, s.y - 1.0]);
            g.guard1.push([x, s.y + 1.0]);
        }
    }
    g
}

// ---------------------------------------------------------------- cellsFor

/// cellsFor 的结果。JS 开头就建好全部字段，没有 pre / post 时共用一个空数组；这里 pre / post 至多一格
#[derive(Clone, Debug, Default, PartialEq)]
pub struct LegCells {
    /// 水平部分（第 L 层）
    pub cells: Vec<Cell>,
    /// 升降那一叠的影子格（地面那一端的 1..L−DZ 层）
    pub shadow: Vec<Cell>,
    /// 两头升降的地面格
    pub rise: Option<[f64; 2]>,
    pub drop: Option<[f64; 2]>,
    /// 走廊里多走的那一格地面（入口在前、出口在后）
    pub pre: Option<Cell>,
    pub post: Option<Cell>,
    /// 退回原地升降（格子里有随层数变长的竖直一叠），形状随层变；其余的段换层只是 z 变了
    pub varies: bool,
}

/// ramp：升降那一叠在地面那一端（ground_end 0 是 (x0, y0)，1 是 (x1, y1)）的格子上占 1..L−DZ 层（影子格），
/// 那一格记作 rise（升起）或 drop（落下）
fn ramp(r: &mut LegCells, l: f64, x0: f64, y0: f64, x1: f64, y1: f64, ground_end: u8) {
    let (x, y) = if ground_end == 0 { (x0, y0) } else { (x1, y1) };
    let mut z = 1.0;
    while z <= l - DZ {
        r.shadow.push([x, y, z]);
        z += 1.0;
    }
    if ground_end == 0 {
        r.rise = Some([x, y]);
    } else {
        r.drop = Some([x, y]);
    }
}

/// 段上 cellsFor 要读的几项（JS 直接读段对象；这里抄一份，分层时 c 的别的字段照常能改）
#[derive(Clone, Copy, Debug)]
struct SegEnds {
    entry_x: Option<f64>,
    exit_x: Option<f64>,
    y: f64,
    dir: f64,
    dout: f64,
}

/// makeCellsFor(c)：高架段的格子算法（闭包）和它要的东西。分配高度（liftLegs）、坡（rampLegs）、快速评估（estimateLegs）共用。
/// 段、研究站夹带要读的几项抄一份，建好以后不借 c。liftLegs 的那份放在 [`Scratch`] 里每次重填（留着以前的容量）
#[derive(Debug, Default)]
pub struct CellsFor {
    segs: Vec<SegEnds>,
    /// 研究站夹带（layout/belts.js 的 labGaps）：[x, y1]
    gaps: Vec<[f64; 2]>,
    /// 段 ID → 走廊里多走的那一格地面 [x, y]（只有靠左侧站列时有）
    corridor_step: HashMap<u32, [f64; 2]>,
}

impl CellsFor {
    /// makeCellsFor(c)
    pub fn of(c: &RouteCtx) -> Self {
        let mut s = CellsFor::default();
        s.fill_from(c);
        s
    }

    /// makeCellsFor 读的是 c 的 segments、labGaps、legs、side 这四项
    pub fn new(segments: &[Segment], lab_gaps: &[LabGap], legs: &[Leg], side: bool) -> Self {
        let mut s = CellsFor::default();
        s.fill(segments, lab_gaps, legs, side);
        s
    }

    /// 同 [`CellsFor::of`]，重填这一份
    fn fill_from(&mut self, c: &RouteCtx) {
        self.fill(
            &c.segments,
            c.lab_gaps.as_deref().unwrap_or(&[]),
            &c.legs,
            c.side,
        );
    }

    /// 同 [`CellsFor::new`]，重填这一份
    fn fill(&mut self, segments: &[Segment], lab_gaps: &[LabGap], legs: &[Leg], side: bool) {
        self.segs.clear();
        self.segs.extend(segments.iter().map(|s| SegEnds {
            entry_x: s.entry_x,
            exit_x: s.exit_x,
            y: s.y,
            dir: s.dir,
            dout: s.dout,
        }));
        self.gaps.clear();
        self.gaps.extend(lab_gaps.iter().map(|g| [g.x, g.y1]));
        let segs = &self.segs;
        let gaps = &self.gaps;
        // 靠左侧站列时，站的车道从左边水平进到走廊口；口上直接升起去走廊，就是一边转弯一边升降（游戏里会拧成麻花）。
        // 走廊里口的上一格或下一格地面空着时，先在地面拐进走廊走一格，再在那一格直着升起（落下时反过来）。
        // 走廊地面上只有各段的出入口格，按段的顺序先到先得，定下来以后整个分配过程不变。
        let corridor_step = &mut self.corridor_step;
        corridor_step.clear();
        if side {
            let mut used: HashSet<i64> = legs
                .iter()
                .filter_map(|l| Some(gk(l.edge()?, l.py()?)))
                .collect();
            for l in legs {
                if l.direct() {
                    continue;
                }
                // (口的列, 口的行, 是不是入口, 段那一头的列, 段那一行)；研究站夹带当成段尾在夹带那一列、上方通道第一条轨那一行
                let (edge, py, is_in, end_x, sy) = match &l.kind {
                    LegKind::Link(_) => continue,
                    LegKind::In(il) => {
                        let s = &segs[il.to as usize];
                        (il.edge, il.py, true, s.entry_x, s.y)
                    }
                    LegKind::Out(ol) => match ol.gap {
                        Some(gi) => {
                            let g = gaps[gi as usize];
                            (ol.edge, ol.py, false, Some(g[0]), g[1] + 1.0)
                        }
                        None => {
                            let s = &segs[ol.from as usize];
                            (ol.edge, ol.py, false, s.exit_x, s.y)
                        }
                    },
                };
                if end_x == Some(edge) {
                    continue;
                }
                let dy = if is_in {
                    jsmath::sign(sy - py)
                } else {
                    jsmath::sign(py - sy)
                };
                if dy == 0.0 || dy.is_nan() || (sy - py).abs() < 2.0 {
                    continue;
                }
                let y = py + if is_in { dy } else { -dy };
                if !used.insert(gk(edge, y)) {
                    continue;
                }
                corridor_step.insert(l.id, [edge, y]);
            }
        }
    }

    /// 走廊里多走的那一格（没有靠左侧站列时表是空的，不用查）
    fn step_of(&self, id: u32) -> Option<[f64; 2]> {
        if self.corridor_step.is_empty() {
            None
        } else {
            self.corridor_step.get(&id).copied()
        }
    }

    /// cellsFor(leg, L)：段放在第 L 层时水平部分的格子、升降那一叠的影子格和两头的地面格
    pub fn cells_for(&self, leg: &Leg, l: f64) -> LegCells {
        let mut r = LegCells::default();
        self.cells_for_into(leg, l, &mut r);
        r
    }

    /// 同 [`CellsFor::cells_for`]，写进 r（先清空，留着以前的容量）
    pub fn cells_for_into(&self, leg: &Leg, l: f64, r: &mut LegCells) {
        r.cells.clear();
        r.shadow.clear();
        r.rise = None;
        r.drop = None;
        r.pre = None;
        r.post = None;
        r.varies = false;
        if leg.direct() {
            return;
        }
        if leg.seam.is_some() {
            match &leg.kind {
                LegKind::Out(ol) => {
                    let s = self.segs[ol.from as usize];
                    let exit = nz(s.exit_x);
                    run_x(&mut r.cells, exit + s.dout, ol.edge, s.dout, s.y, l);
                    past_y(&mut r.cells, s.y, ol.py, ol.edge, l);
                    let first = r.cells[0];
                    ramp(r, l, exit, s.y, first[0], first[1], 0);
                }
                LegKind::In(il) => {
                    let s = self.segs[il.to as usize];
                    let entry = nz(s.entry_x);
                    run_y(
                        &mut r.cells,
                        il.py,
                        s.y,
                        jsmath::sign(s.y - il.py),
                        il.edge,
                        l,
                    );
                    run_x(&mut r.cells, il.edge + s.dir, entry - s.dir, s.dir, s.y, l);
                    let last = *r.cells.last().expect("通到接缝的高架");
                    ramp(r, l, last[0], last[1], entry, s.y, 1);
                }
                LegKind::Link(_) => unreachable!("接缝口只在输入或输出段"),
            }
            return;
        }
        match &leg.kind {
            LegKind::In(il) => self.cells_in(leg.id, il.edge, il.to, il.py, il.bus, l, r),
            LegKind::Out(ol) => match ol.gap {
                Some(gi) => self.cells_lab(leg.id, ol.edge, gi, ol.py, l, r),
                None => self.cells_out(leg.id, ol.edge, ol.from, ol.py, l, r),
            },
            LegKind::Link(kl) => self.cells_link(kl.from, kl.to, kl.xv, l, r),
        }
    }

    /// 入口
    #[allow(clippy::too_many_arguments)]
    fn cells_in(
        &self,
        id: u32,
        edge: f64,
        to: i32,
        py: f64,
        bus: Option<f64>,
        l: f64,
        r: &mut LegCells,
    ) {
        let s = self.segs[to as usize];
        let entry = nz(s.entry_x);
        let d = or(jsmath::sign(entry - edge), s.dir);
        if py == s.y {
            // 出入口和段在同一行：斜坡升起，沿这一行直走，斜坡落进段首
            run_x(&mut r.cells, edge + d, entry - d, d, s.y, l);
            if r.cells.is_empty() {
                // 段首紧挨边缘、又不能走地面：退回原地升降
                r.varies = true;
                let mut z = 1.0;
                while z <= l {
                    r.cells.push([edge, s.y, z]);
                    z += 1.0;
                }
                let mut z = l;
                while z >= 1.0 {
                    r.cells.push([entry, s.y, z]);
                    z -= 1.0;
                }
                return;
            }
            ramp(r, l, edge, s.y, edge + d, s.y, 0);
        } else if let Some(bus) = bus {
            // 侧边总线（layout/ports.js）：口在右边布局外最外那一列，原地升起往里走到自己那一列，沿这一列竖着走到段那一行，再往里走到段首落下
            let dy = jsmath::sign(s.y - py);
            run_x(&mut r.cells, edge - 1.0, bus, -1.0, py, l);
            run_y(&mut r.cells, py + dy, s.y, dy, bus, l);
            run_x(&mut r.cells, bus + d, entry - d, d, s.y, l);
            ramp(r, l, edge, py, edge - 1.0, py, 0);
        } else if s.entry_x == Some(edge) {
            // 段首就在走廊这一列（最靠左的那台工厂紧挨走廊）：沿走廊升起、走到段首前一格、斜坡落下
            let dy = jsmath::sign(s.y - py);
            run_y(&mut r.cells, py + dy, s.y - dy, dy, edge, l);
            if r.cells.is_empty() {
                return; // 出入口紧挨段首：地面直接接上
            }
            ramp(r, l, edge, py, edge, py + dy, 0);
            let q = last(&r.cells);
            ramp(r, l, q[0], q[1], entry, s.y, 1);
            return;
        } else {
            let dy = jsmath::sign(s.y - py);
            let step = self.step_of(id);
            let k = if step.is_some() { 2.0 } else { 1.0 };
            run_y(&mut r.cells, py + dy * k, s.y, dy, edge, l);
            run_x(&mut r.cells, edge + d, entry - d, d, s.y, l);
            if let Some(step) = step {
                r.pre = Some([step[0], step[1], 0.0]);
                ramp(r, l, step[0], step[1], edge, step[1] + dy, 0);
            } else {
                ramp(r, l, edge, py, edge, py + dy, 0);
            }
        }
        let q = last(&r.cells);
        ramp(r, l, q[0], q[1], entry, s.y, 1);
    }

    /// 研究站夹带的出口：带尾那格（研究站本体最上面一行、两台中间那一列）原地升 L 层，往北一格到上方通道第一条轨头顶，
    /// 再拐向出口：沿这一行走到边缘那一列，竖着走到口那一行落下（走廊里多走一格同普通段尾的写法）
    fn cells_lab(&self, id: u32, edge: f64, gi: u32, py: f64, l: f64, r: &mut LegCells) {
        let [gx, gy1] = self.gaps[gi as usize];
        let y = gy1 + 1.0;
        let d = or(jsmath::sign(edge - gx), 1.0);
        r.cells.push([gx, y, l]);
        let step = if py == y { None } else { self.step_of(id) };
        if py == y {
            run_x(&mut r.cells, gx + d, edge - d, d, y, l);
        } else {
            let dy = jsmath::sign(py - y);
            run_x(&mut r.cells, gx + d, edge, d, y, l);
            let k = if step.is_some() { 2.0 } else { 1.0 };
            run_y(&mut r.cells, y + dy, py - dy * k, dy, edge, l);
        }
        ramp(r, l, gx, gy1, gx, y, 0);
        let q = last(&r.cells);
        if let Some(step) = step {
            ramp(r, l, q[0], q[1], step[0], step[1], 1);
            r.post = Some([step[0], step[1], 0.0]);
        } else {
            ramp(r, l, q[0], q[1], edge, py, 1);
        }
    }

    /// 普通出口
    fn cells_out(&self, id: u32, edge: f64, from: i32, py: f64, l: f64, r: &mut LegCells) {
        let s = self.segs[from as usize];
        let exit = nz(s.exit_x);
        let d = s.dout;
        if py != s.y && s.exit_x == Some(edge) {
            // 段尾就在走廊这一列：沿走廊斜坡升起，走到出入口前一格再落下
            let dy = jsmath::sign(py - s.y);
            run_y(&mut r.cells, s.y + dy, py - dy, dy, edge, l);
            if r.cells.is_empty() {
                return;
            }
            let c0 = r.cells[0];
            ramp(r, l, exit, s.y, c0[0], c0[1], 0);
            let q = last(&r.cells);
            ramp(r, l, q[0], q[1], edge, py, 1);
            return;
        }
        if py == s.y {
            run_x(&mut r.cells, exit + d, edge - d, d, s.y, l);
            if r.cells.is_empty() {
                r.varies = true;
                let mut z = 1.0;
                while z <= l {
                    r.cells.push([exit, s.y, z]);
                    z += 1.0;
                }
                let mut z = l;
                while z >= 1.0 {
                    r.cells.push([edge, s.y, z]);
                    z -= 1.0;
                }
                return;
            }
        } else {
            let dy = jsmath::sign(py - s.y);
            let step = self.step_of(id);
            run_x(&mut r.cells, exit + d, edge, d, s.y, l);
            let k = if step.is_some() { 2.0 } else { 1.0 };
            run_y(&mut r.cells, s.y + dy, py - dy * k, dy, edge, l);
            if let Some(step) = step {
                if !r.cells.is_empty() && !starts_at(&r.cells, s.exit_x, s.y) {
                    let c0 = r.cells[0];
                    ramp(r, l, exit, s.y, c0[0], c0[1], 0);
                    let q = last(&r.cells);
                    ramp(r, l, q[0], q[1], step[0], step[1], 1);
                    r.post = Some([step[0], step[1], 0.0]);
                    return;
                }
            }
        }
        if r.cells.is_empty() || starts_at(&r.cells, s.exit_x, s.y) {
            // 段朝出口的反方向流（搜索里已按走不通重罚，这里只保证几何能生成）：退回原地升降
            r.varies = true;
            r.cells.clear();
            let mut z = 1.0;
            while z <= l {
                r.cells.push([exit, s.y, z]);
                z += 1.0;
            }
            let sx = jsmath::sign(edge - exit);
            if sx != 0.0 && !sx.is_nan() {
                for x in line(exit + sx, edge) {
                    r.cells.push([x, s.y, l]);
                }
            }
            past_y(&mut r.cells, s.y, py, edge, l);
            let mut z = l - 1.0;
            while z >= 1.0 {
                r.cells.push([edge, py, z]);
                z -= 1.0;
            }
            return;
        }
        let c0 = r.cells[0];
        ramp(r, l, exit, s.y, c0[0], c0[1], 0);
        let q = last(&r.cells);
        ramp(r, l, q[0], q[1], edge, py, 1);
    }

    /// 段到段：段尾沿通道上空走到竖直那一列（xv），竖着走到下一段那一行，再走到段首
    fn cells_link(&self, from: i32, to: i32, xv: f64, l: f64, r: &mut LegCells) {
        let s0 = self.segs[from as usize];
        let s1 = self.segs[to as usize];
        run_x(&mut r.cells, nz(s0.exit_x) + s0.dout, xv, s0.dout, s0.y, l);
        past_y(&mut r.cells, s0.y, s1.y, xv, l);
        run_x(
            &mut r.cells,
            xv + s1.dir,
            nz(s1.entry_x) - s1.dir,
            s1.dir,
            s1.y,
            l,
        );
        if r.cells.is_empty() {
            r.cells.push([xv, s0.y, l]);
        }
        let c0 = r.cells[0];
        ramp(r, l, nz(s0.exit_x), s0.y, c0[0], c0[1], 0);
        let q = last(&r.cells);
        ramp(r, l, q[0], q[1], nz(s1.entry_x), s1.y, 1);
    }
}

/// 第一格是不是 (x, y)（JS 的 `cells[0][0] === s.exitX && cells[0][1] === s.y`，exitX 是 null 时不等）
fn starts_at(cells: &[Cell], x: Option<f64>, y: f64) -> bool {
    Some(cells[0][0]) == x && cells[0][1] == y
}

/// cellsFor 结果里两头的几格（落到实处时用）：升降的地面格、走廊里多走的那一格
#[derive(Clone, Copy, Debug, Default)]
struct Ends {
    rise: Option<[f64; 2]>,
    drop: Option<[f64; 2]>,
    pre: Option<Cell>,
    post: Option<Cell>,
}

impl LegCells {
    fn ends(&self) -> Ends {
        Ends {
            rise: self.rise,
            drop: self.drop,
            pre: self.pre,
            post: self.post,
        }
    }
}

/// realizeLeg：升降落到实处，地面那一端先原地竖直升到 L−DZ 层，再水平走；落下时反过来。
/// a 是 cellsFor(l, l.level) 两头的几格，l.cells 是放下时的水平格子
fn realize_leg(l: &mut Leg, a: &Ends) {
    let k = l.level - DZ;
    let kn = to_length(k);
    let mut out = Vec::with_capacity(l.cells.len() + 2 * kn + 2);
    out.extend(a.pre);
    if let Some([x, y]) = a.rise {
        for i in 0..kn {
            out.push([x, y, (i + 1) as f64]);
        }
    }
    out.extend_from_slice(&l.cells);
    if let Some([x, y]) = a.drop {
        for i in 0..kn {
            out.push([x, y, k - i as f64]);
        }
    }
    out.extend(a.post);
    l.cells = out;
    l.shadow = Vec::new();
}

/// realizeFlat：只有高度变的段（形状不随层变）落到第 lv 层，cells、shadow、a 是 cellsFor(l, 1) 的。第 lv 层的水平格子就是第 1 层的每格换成 z = lv，
/// 两头升降的地面格、走廊里多走的那一格都和层无关，拼出和 realizeLeg 一样的最终格子
fn realize_flat(l: &mut Leg, cells: &[Cell], shadow: &[Cell], a: &Ends, lv: f64) {
    if cells.is_empty() {
        // 没有水平部分（出入口紧挨段首之类）：不落升降，格子留空（JS 把第 1 层的影子格原样给它）
        l.cells = Vec::new();
        l.shadow = shadow.to_vec();
        return;
    }
    let k = lv - DZ;
    let mut out = Vec::with_capacity(cells.len() + 2 * to_length(k) + 2);
    out.extend(a.pre);
    if let (Some([x, y]), true) = (a.rise, k > 0.0) {
        let mut i = 0.0;
        while i < k {
            out.push([x, y, i + 1.0]);
            i += 1.0;
        }
    }
    if lv != 1.0 {
        out.extend(cells.iter().map(|q| [q[0], q[1], lv]));
    } else {
        out.extend_from_slice(cells);
    }
    if let Some([x, y]) = a.drop {
        let mut i = 0.0;
        while i < k {
            out.push([x, y, k - i]);
            i += 1.0;
        }
    }
    out.extend(a.post);
    l.cells = out;
    l.shadow = Vec::new();
}

// ---------------------------------------------------------------- 罚分

/// graph.items.get(itemId).name
fn item_name<'g>(c: &RouteCtx<'g>, item: ItemKey) -> &'g str {
    let graph = c.graph;
    &graph
        .items
        .get(&item)
        .unwrap_or_else(|| panic!("graph.items 里没有物品 {}", item.0))
        .name
}

/// opt.maxLevel 在说明里（JS 的 null 写成 "null"）
fn cap_text(opt: &Opt) -> String {
    opt.max_level.map_or_else(|| "null".to_string(), num)
}

/// 第 i 段：「… 的高架段和别的高架段撞在一起（cap 层都占满了，升到第 L 层）」，amount 由调用方算（三个函数各有各的算法）
fn level_penalty(c: &mut RouteCtx, i: usize, amount: f64, shown: f64) {
    let (item, id) = (c.legs[i].item_id, c.legs[i].id);
    let msg = format!(
        "{} 的高架段和别的高架段撞在一起（{} 层都占满了，升到第 {} 层）",
        item_name(c, item),
        cap_text(c.opt),
        num(shown)
    );
    let bids = c.item_bids(item);
    c.penalties.add(
        PenaltyKind::Level,
        amount,
        msg,
        Some(bids),
        Some(item),
        Some(id),
        None,
    );
}

/// 第 i 段断开：「… 的高架段无处可放」加 why（rampLegs 的原因，带括号）
fn route_penalty(c: &mut RouteCtx, i: usize, why: Option<&str>) {
    let (item, id) = (c.legs[i].item_id, c.legs[i].id);
    let msg = match why {
        Some(w) => format!("{} 的高架段无处可放（{w}）", item_name(c, item)),
        None => format!("{} 的高架段无处可放", item_name(c, item)),
    };
    let bids = c.item_bids(item);
    let amount = c.p().route * 4.0;
    c.penalties.add(
        PenaltyKind::Route,
        amount,
        msg,
        Some(bids),
        Some(item),
        Some(id),
        None,
    );
}

// ---------------------------------------------------------------- 按线程复用的缓冲区

/// 高架这几步按线程复用的缓冲区（JS 的模块级数组）：liftLegs 的归属表、平面表、约束表、几何；rampLegs 的平面表、边、动态规划表。
/// 只为快：内容不跨调用（每次按代际、戳重置或清零），调用方一个线程留一份，`Scratch::default()` 起步
#[derive(Debug, Default)]
pub struct Scratch {
    /// 归属表：按平面格，每格 mw 个字的位表。最低 32 位是戳（对不上就当整格没人），接着一位记「固定的东西直接占过这一格」（[`FIXED`]），
    /// 再往上一层一位（第 0 层在 [`LEVEL0`]）记有没有人。每格几个字变了就整张清零重来
    occ: Vec<u64>,
    occ_st: u32,
    occ_mw: usize,
    /// 平面格子（按 (x, y) 编号）的临时表：约束表的槽（见 [`Slot`]）、seen 查自己走回头路。戳不同就当没记过
    slots: Vec<Slot>,
    plane_seen: Vec<u32>,
    plane_stamp: u32,
    /// 只有高度变的段的平面格号（水平部分、升降那一叠、碰到固定东西的那几格）依次排在这里，每段只记开头和个数
    geo_buf: Vec<u32>,
    /// 约束表（段多、一个字装不下时）：每个平面格子（按第一次出现编的槽号）上有哪些段的水平部分、升降那一叠（位表，每槽 nw 个字）；
    /// 段不超过 32 时直接记在 slots 里，slot_at 是第几槽在哪个平面格。
    /// 哪些槽上有两段以上（位表，第 k 位是第 k 槽），每段那一行（neq、above）已经有了哪些段（位表）
    slot_h: Vec<u32>,
    slot_s: Vec<u32>,
    slot_at: Vec<u32>,
    slot_multi: Vec<u32>,
    seen_n: Vec<u32>,
    seen_a: Vec<u32>,
    /// 两段之间的约束按加的先后记成边（第 t 条：行 e[2t]、值 e[2t + 1]），加完排成 CSR
    neq_e: Vec<u32>,
    above_e: Vec<u32>,
    neq_off: Vec<u32>,
    neq_adj: Vec<u32>,
    above_off: Vec<u32>,
    above_adj: Vec<u32>,
    /// 排 CSR 时去重的标记表（levels.rs 的 to_csr_with）、solve_levels 的缓冲区
    csr_mark: Vec<u32>,
    levels: LevelScratch,
    /// liftLegs 的格子：CellsFor（每次重填）、算一段格子用的临时表、格子池（各段各层的格子依次排在这里，见 [`Pooled`]）、
    /// 每段第 1 层的格子（按段 ID）、别的层的（段 ID、层、格子；很少，挨个找）
    shapes: CellsFor,
    cell_tmp: LegCells,
    cell_pool: Vec<Cell>,
    cells1: Vec<Option<Pooled>>,
    cells_at: Vec<(u32, i64, Pooled)>,
    /// liftLegs 每段的几何（按段 ID）和别的按段的表（见 [`LiftBufs`]）
    geo_of: Vec<Option<Geo>>,
    bufs: LiftBufs,
    /// rampLegs 的（整份拿出来用、用完还回去）
    ramp: RampBufs,
}

/// rampLegs 平面表的一格。只有各段走过的格（和两头接地面的格）用得到：排之前先把它们清空、盖上这一次的戳，别的格不管
#[derive(Clone, Copy, Debug, Default)]
struct RampCell {
    st: u32,
    /// 固定挡住的半层位、已排的段占的半层位
    blk: u32,
    occ: u32,
    /// 0.5 层留给哪一段（段号 + 1）
    rsv: u32,
    /// 往右、往上两条边上记的段（链表头，条目号 + 1）
    head: [u32; 2],
    /// 哪一段（或者哪一次修）走过这一格
    seen: u32,
}

/// 边上的条目：下一条、哪一次记进来的、这条边小格号那头的半层、另一头的半层
#[derive(Clone, Copy, Debug)]
struct RampEdge {
    next: u32,
    leg: u32,
    a: u8,
    b: u8,
}

/// rampLegs 按线程复用的表。按格的几张（keys、turn、prof）各段依次排，第 t 段的从 t.k0 起、t.n 个
#[derive(Debug, Default)]
struct RampBufs {
    st: u32,
    cells: Vec<RampCell>,
    edges: Vec<RampEdge>,
    todo: Vec<RampLeg>,
    /// 各格的平面格号、在这一格拐不拐弯、定下来的半层
    keys: Vec<u32>,
    turn: Vec<bool>,
    prof: Vec<u8>,
    /// 段（idx）排下了没有
    got: Vec<bool>,
    dead: Vec<bool>,
    failed: Vec<usize>,
    /// 每一次记进来的条目是不是还在（拿掉一段只关它这次的号）；段（idx）→ 它这次的号
    alive: Vec<bool>,
    leg_cid: Vec<usize>,
    /// 动态规划：每格走得通的半层（位表）、从上一格的哪个半层来的
    can: Vec<u32>,
    from: Vec<u8>,
    /// 刚排出来的剖面、修的时候被挪开的那段的
    ks: Vec<u8>,
    ku: Vec<u8>,
}

impl Scratch {
    /// 换一个 c：CellsFor 重填，各段的格子从空的起（缓冲区留着以前的容量）
    fn prepare(&mut self, c: &RouteCtx) {
        self.shapes.fill_from(c);
        self.cell_pool.clear();
        self.cells1.clear();
        self.cells1.resize(c.legs.len(), None);
        self.cells_at.clear();
    }

    /// cellsFor(l, L) 算好，水平部分、影子格接在格子池末尾
    fn compute(&mut self, leg: &Leg, l: f64) -> Pooled {
        self.shapes.cells_for_into(leg, l, &mut self.cell_tmp);
        let t = &self.cell_tmp;
        let c0 = self.cell_pool.len() as u32;
        self.cell_pool.extend_from_slice(&t.cells);
        let c1 = self.cell_pool.len() as u32;
        self.cell_pool.extend_from_slice(&t.shadow);
        Pooled {
            c0,
            c1,
            s1: self.cell_pool.len() as u32,
            ends: t.ends(),
            varies: t.varies,
        }
    }

    /// 段在第 1 层的格子（算过就不再算）
    fn first(&mut self, leg: &Leg) -> Pooled {
        let i = leg.id as usize;
        if let Some(a) = self.cells1[i] {
            return a;
        }
        let a = self.compute(leg, 1.0);
        self.cells1[i] = Some(a);
        a
    }

    /// 归属表至少 size 格、每格 mw 个字，换一个戳（用完了清零重来）
    fn occ_next(&mut self, size: usize, mw: usize) -> u32 {
        if self.occ.len() < size * mw {
            let n = (size * mw).max(self.occ.len() + self.occ.len() / 2);
            self.occ = vec![0; n];
            self.occ_st = 0;
        } else if self.occ_mw != mw || self.occ_st == u32::MAX {
            // 每格换了字数只清零、不加长：最高层不同的图轮着来时，每换一次长一半，内存会被占光
            self.occ.fill(0);
            self.occ_st = 0;
        }
        self.occ_mw = mw;
        self.occ_st += 1;
        self.occ_st
    }

    /// 平面格子的临时表至少 size 格
    fn plane_prepare(&mut self, size: usize) {
        if self.plane_seen.len() < size {
            let n = size.max(self.plane_seen.len() + self.plane_seen.len() / 2);
            self.slots = vec![Slot::default(); n];
            self.plane_seen = vec![0; n];
            self.plane_stamp = 0;
        } else if self.plane_stamp >= 2_000_000_000 {
            self.slots.fill(Slot::default());
            self.plane_seen.fill(0);
            self.plane_stamp = 0;
        }
    }

    fn next_stamp(&mut self) -> u32 {
        self.plane_stamp += 1;
        self.plane_stamp
    }
}

// ---------------------------------------------------------------- liftLegs

/// 归属表一格的位：低 32 位是戳，这一位是「固定的东西（物流站、喷涂保护区、形状随层变的段、喷涂窗口）直接占过」，第 z 层在第 LEVEL0 + z 位
const STAMP: u64 = u32::MAX as u64;
const FIXED: u64 = 1 << 32;
const LEVEL0: usize = 33;
/// 第 0 个字里第 1 层以下的位（高架从第 1 层起）
const LOW: u64 = (1 << (LEVEL0 + 1)) - 1;

/// 约束表的一格（平面格）：戳、槽号（按第一次出现编）、有哪些段的水平部分和升降那一叠（位表，第 k 位是 flat 的第 k 段；段不超过 32 时用）
#[derive(Clone, Copy, Debug, Default)]
struct Slot {
    st: u32,
    id: u32,
    h: u32,
    s: u32,
}

/// 平面格 p 的槽：这一轮（戳 st）第一次出现就编新槽号，已经有别的段（不是 bit 这段）就在 multi 里记成有约束的槽
#[inline]
fn slot_of<'c>(
    c: &'c mut Slot,
    p: usize,
    st: u32,
    bit: u32,
    slot_at: &mut Vec<u32>,
    multi: &mut [u32],
) -> &'c mut Slot {
    if c.st != st {
        *c = Slot {
            st,
            id: slot_at.len() as u32,
            h: 0,
            s: 0,
        };
        slot_at.push(p as u32);
    } else if (c.h | c.s) & !bit != 0 {
        multi[(c.id >> 5) as usize] |= 1 << (c.id & 31);
    }
    c
}

/// 归属表的尺寸：(x, y) 的平面格号 = (y + gm) · w + (x + gx)
#[derive(Clone, Copy, Debug)]
struct Dims {
    gx: f64,
    gm: f64,
    gw: f64,
    gh: f64,
    /// 一行几格、一格几层、一格几个字
    w: usize,
    stride: usize,
    mw: usize,
}

impl Dims {
    /// planeIdx：(x, y) 的平面格号（不含层）；超出表的范围就报错，免得悄悄算错
    #[inline]
    fn plane(&self, x: f64, y: f64) -> Result<usize, RouteError> {
        let px = x + self.gx;
        let py = y + self.gm;
        if !(px >= 0.0 && py >= 0.0 && px < self.gw && py < self.gh) {
            return Err(out_of_grid(x, y));
        }
        Ok(py as usize * self.w + px as usize)
    }
    /// 格 p 的第 z 层在归属表的哪个字、哪一位。z 不查上限，JS 也不查：一格 stride 层，窗口头顶的 L + 2 在最高层时落到 y 大 1 那格的低层上
    #[inline]
    fn at(&self, p: usize, z: usize) -> (usize, usize, u64) {
        let (p, z) = if z >= self.stride {
            (p + self.w, z - self.stride)
        } else {
            (p, z)
        };
        let b = LEVEL0 + z;
        (p, b >> 6, 1 << (b & 63))
    }
}

/// 格子超出归属表的错（拼字的那一截单拿出来，plane 才能内联）
#[cold]
#[inline(never)]
fn out_of_grid(x: f64, y: f64) -> RouteError {
    RouteError::new(format!("高架格 ({},{}) 超出归属表范围", num(x), num(y)))
}

/// 一段高架的平面几何（liftLegs 的 geo）。只有高度变的段（flat）：水平部分各格的平面格号在 geo_buf[pb_off .. + pb_len)，
/// 升降那一叠的（去重，按出现顺序）在 geo_buf[ps_off .. + ps_len)；dup 自己走回头路（水平部分有重复的格子）
#[derive(Clone, Copy, Debug)]
struct Geo {
    flat: bool,
    pb_off: usize,
    pb_len: usize,
    ps_off: usize,
    ps_len: usize,
    dup: bool,
}

/// 一段高架某一层的 cellsFor 结果：水平部分、影子格依次放在 Scratch 的格子池里（[c0, c1)、[c1, s1)），两头的几格、形状随不随层变另记
#[derive(Clone, Copy, Debug)]
struct Pooled {
    c0: u32,
    c1: u32,
    s1: u32,
    ends: Ends,
    varies: bool,
}

impl Pooled {
    /// 水平格数
    fn n_cells(&self) -> usize {
        (self.c1 - self.c0) as usize
    }
}

impl Scratch {
    /// 格子池里 a 的水平部分、影子格
    fn cells_of(&self, a: &Pooled) -> &[Cell] {
        &self.cell_pool[a.c0 as usize..a.c1 as usize]
    }
    fn shadow_of(&self, a: &Pooled) -> &[Cell] {
        &self.cell_pool[a.c1 as usize..a.s1 as usize]
    }
}

/// liftLegs 里按段的几张表（按线程复用：开头整份拿出来，末尾还回去）
#[derive(Debug, Default)]
struct LiftBufs {
    /// 排的次序：(c.legs 的下标, 水平格数)
    todo: Vec<(usize, usize)>,
    /// 只有高度变的段（c.legs 的下标）和它们的几何、怎么都放不下、权重（格子数）
    flat: Vec<usize>,
    geos: Vec<Geo>,
    bad: Vec<bool>,
    lens: Vec<u32>,
    /// fixedOk：flat 的每段放哪几层不碰固定的东西（位表，每段 mw 个字，位的排法同归属表）
    ok: Vec<u64>,
    /// 按段 ID：是不是分好层的 flat 的段
    is_flat: Vec<bool>,
}

/// liftLegs 的局部状态（JS 的一串局部变量和闭包）。不借 c：c 的字段照常能改，elevAsk 能拿到整个 c。
/// 每段的格子（cellsFor(l, 1) 按段 ID 在 sc.cells1；别的层只有形状随层变的段、带窗口的段才用到，在 sc.cells_at）、几何（sc.geo_of）在 sc 里。
///
/// 归属表只记有没有人、不记是谁：只有固定的东西才记进来，问一段能不能放的时候它自己都还没放
struct Lift<'s> {
    sc: &'s mut Scratch,
    dims: Dims,
    st: u32,
    /// 有没有固定的东西：没有时谁都碰不到
    any: bool,
}

impl Lift<'_> {
    /// 归属表的格 p（这一次头一回碰到就清空）
    fn occ_mut(&mut self, p: usize) -> Option<&mut [u64]> {
        let mw = self.dims.mw;
        let c = self.sc.occ.get_mut(p * mw..(p + 1) * mw)?;
        if c[0] as u32 != self.st {
            c.fill(0);
            c[0] = self.st as u64;
        }
        Some(c)
    }
    /// 格 p 的第 z 层有没有人
    fn taken(&self, p: usize, z: usize) -> bool {
        let (p, w, b) = self.dims.at(p, z);
        let mw = self.dims.mw;
        let c = self.sc.occ.get(p * mw..(p + 1) * mw);
        c.is_some_and(|c| c[0] as u32 == self.st && c[w] & b != 0)
    }
    /// 占上格 p 的第 z 层
    fn take(&mut self, p: usize, z: usize) {
        let (p, w, b) = self.dims.at(p, z);
        if let Some(c) = self.occ_mut(p) {
            c[w] |= b;
        }
    }
    /// 记「固定的东西直接占过格 p」
    fn fix(&mut self, p: usize) {
        self.occ_mut(p).expect("平面格在归属表里")[0] |= FIXED;
        self.any = true;
    }

    /// 只有高度变的段放哪几层没人挡：水平部分的格那一层空着、升降那一叠的格 1..=L 层都空着。返回第 w 个字（位的排法同归属表），
    /// 要从第 0 个字依次问，open 起先是 true（记着更低的字里那一叠有没有碰到人）。
    /// fixed 时只看固定的东西直接占过的格（fixedOk：落到下一格低层上的那种不算，同 JS）
    fn levels(&self, g: &Geo, fixed: bool, w: usize, open: &mut bool) -> u64 {
        let (mask, tag) = if fixed {
            (STAMP | FIXED, self.st as u64 | FIXED)
        } else {
            (STAMP, self.st as u64)
        };
        let mw = self.dims.mw;
        let occ = &self.sc.occ[..];
        let or = |off: usize, len: usize| {
            let mut v = 0;
            for &p in &self.sc.geo_buf[off..off + len] {
                let i = p as usize * mw;
                if occ[i] & mask == tag {
                    v |= occ[i + w];
                }
            }
            v
        };
        let (mut h, mut s) = (or(g.pb_off, g.pb_len), or(g.ps_off, g.ps_len));
        if w == 0 {
            h |= LOW;
            s &= !LOW;
        }
        if !*open {
            return 0;
        }
        if s != 0 {
            *open = false;
            // 那一叠最低碰到人的那一层以下
            h |= !((s & s.wrapping_neg()) - 1);
        }
        !h
    }

    /// cellsAt(l, L) 先算好（同一段同一层只算一次：路径不随分配过程变）
    fn ensure(&mut self, leg: &Leg, l: i64) {
        if l == 1 {
            self.sc.first(leg);
        } else if !self
            .sc
            .cells_at
            .iter()
            .any(|&(id, ll, _)| id == leg.id && ll == l)
        {
            let a = self.sc.compute(leg, l as f64);
            self.sc.cells_at.push((leg.id, l, a));
        }
    }
    /// cellsAt(l, L)：要先 ensure
    fn got(&self, id: u32, l: i64) -> Pooled {
        if l == 1 {
            self.sc.cells1[id as usize].expect("cellsAt：先 ensure")
        } else {
            self.sc
                .cells_at
                .iter()
                .find(|&&(i, ll, _)| i == id && ll == l)
                .expect("cellsAt：先 ensure")
                .2
        }
    }

    /// geo(l)：每段只算一次各格的平面格号，查某层时加上层号即可
    fn geo(&mut self, leg: &Leg) -> Result<Geo, RouteError> {
        let id = leg.id as usize;
        if let Some(g) = self.sc.geo_of[id] {
            return Ok(g);
        }
        self.ensure(leg, 1);
        let dims = self.dims;
        let sc = &mut *self.sc;
        let a = sc.cells1[id].expect("刚 ensure 过");
        let g = if !a.varies {
            let buf = &mut sc.geo_buf;
            let pool = &sc.cell_pool;
            let pb_off = buf.len();
            for q in &pool[a.c0 as usize..a.c1 as usize] {
                buf.push(dims.plane(q[0], q[1])? as u32);
            }
            let pb_len = buf.len() - pb_off;
            // 升降那一叠的平面格：第 2 层的叠是第 1 层的每格再往上一格（DZ = 0 时），去重后两者一样，用第 1 层的就行
            // （DZ 不是 0 时 JS 用 cellsAt(l, 2) 的，这里没移，见文件开头的 const 断言）
            let ps_off = buf.len();
            for q in &pool[a.c1 as usize..a.s1 as usize] {
                let p = dims.plane(q[0], q[1])? as u32;
                if !buf[ps_off..].contains(&p) {
                    buf.push(p);
                }
            }
            let ps_len = buf.len() - ps_off;
            // 自己走回头路：水平部分有重复的格子
            let st = sc.next_stamp();
            let mut dup = false;
            for i in pb_off..pb_off + pb_len {
                let p = sc.geo_buf[i] as usize;
                if sc.plane_seen[p] == st {
                    dup = true;
                }
                sc.plane_seen[p] = st;
            }
            Geo {
                flat: true,
                pb_off,
                pb_len,
                ps_off,
                ps_len,
                dup,
            }
        } else {
            Geo {
                flat: false,
                pb_off: 0,
                pb_len: 0,
                ps_off: 0,
                ps_len: 0,
                dup: false,
            }
        };
        self.sc.geo_of[id] = Some(g);
        Ok(g)
    }

    /// 同 geo（只有高度变的段：flat 的第 k 段，k < 32），一边算一边记进约束表（戳 at_st）：走回头路、升降那一叠里重复的格都用自己那一位认
    fn geo_slots(&mut self, leg: &Leg, k: usize, at_st: u32) -> Result<Geo, RouteError> {
        let dims = self.dims;
        let sc = &mut *self.sc;
        let a = sc.cells1[leg.id as usize].expect("第 1 层的格子算过");
        let bit = 1u32 << k;
        let (buf, slot_at, multi) = (&mut sc.geo_buf, &mut sc.slot_at, &mut sc.slot_multi);
        let pool = &sc.cell_pool;
        let pb_off = buf.len();
        let mut dup = false;
        for q in &pool[a.c0 as usize..a.c1 as usize] {
            let p = dims.plane(q[0], q[1])?;
            buf.push(p as u32);
            let c = slot_of(&mut sc.slots[p], p, at_st, bit, slot_at, multi);
            dup |= c.h & bit != 0;
            c.h |= bit;
        }
        let ps_off = buf.len();
        for q in &pool[a.c1 as usize..a.s1 as usize] {
            let p = dims.plane(q[0], q[1])?;
            let c = slot_of(&mut sc.slots[p], p, at_st, bit, slot_at, multi);
            if c.s & bit == 0 {
                c.s |= bit;
                buf.push(p as u32);
            }
        }
        let g = Geo {
            flat: true,
            pb_off,
            pb_len: ps_off - pb_off,
            ps_off,
            ps_len: buf.len() - ps_off,
            dup,
        };
        sc.geo_of[leg.id as usize] = Some(g);
        Ok(g)
    }

    /// conflicts(l, L).who 是空的：格子和升降那一叠没被别人占，同一段也没走回头路（形状随层变的段用）
    fn no_conflicts(&mut self, leg: &Leg, l: i64) -> Result<bool, RouteError> {
        self.ensure(leg, l);
        let a = self.got(leg.id, l);
        let mut free = true;
        // 水平部分和影子格在池里是挨着的
        for q in &self.sc.cell_pool[a.c0 as usize..a.s1 as usize] {
            if self.taken(self.dims.plane(q[0], q[1])?, q[2] as usize) {
                free = false;
            }
        }
        let mut seen = HashSet::default();
        for q in self.sc.cells_of(&a) {
            if !seen.insert((self.dims.plane(q[0], q[1])?, q[2] as usize)) {
                free = false;
            }
        }
        Ok(free)
    }

    /// 没人挡（isFree(l, L)）的最低一层，带喷涂窗口（候选格的 x、y）的还要 winFree；到第 top 层都没有就是 None
    fn lowest(
        &mut self,
        leg: &Leg,
        top: i64,
        win: Option<(&[f64], f64)>,
    ) -> Result<Option<i64>, RouteError> {
        let g = self.geo(leg)?;
        if g.dup {
            return Ok(None);
        }
        if !g.flat {
            for l in 1..=top {
                if self.no_conflicts(leg, l)? && self.win_free(win, l)? {
                    return Ok(Some(l));
                }
            }
            return Ok(None);
        }
        let mut open = true;
        for w in 0..self.dims.mw {
            let mut m = self.levels(&g, false, w, &mut open);
            while m != 0 {
                let l = (w * 64 + m.trailing_zeros() as usize - LEVEL0) as i64;
                m &= m - 1;
                if l > top {
                    return Ok(None);
                }
                if self.win_free(win, l)? {
                    return Ok(Some(l));
                }
            }
        }
        Ok(None)
    }

    /// place：l 放在第 L 层（cellsAt(l, L) 的格子和升降那一叠），占上归属表
    fn place(&mut self, leg: &mut Leg, l: i64) -> Result<(), RouteError> {
        self.ensure(leg, l);
        let a = self.got(leg.id, l);
        // 水平部分和影子格在池里是挨着的（先水平部分后影子格，同 JS）
        for t in a.c0..a.s1 {
            let q = self.sc.cell_pool[t as usize];
            let p = self.dims.plane(q[0], q[1])?;
            self.take(p, q[2] as usize);
            self.fix(p);
        }
        leg.level = l as f64;
        leg.cells = self.sc.cells_of(&a).to_vec();
        leg.shadow = self.sc.shadow_of(&a).to_vec();
        Ok(())
    }

    /// winFree：带喷涂窗口的段放第 L 层时，窗口候选格头顶两层、取料格候选两侧一层没有别的段
    fn win_free(&self, win: Option<(&[f64], f64)>, l: i64) -> Result<bool, RouteError> {
        let Some((cells, y)) = win else {
            return Ok(true);
        };
        let l = l as usize;
        for &x in cells {
            let p = self.dims.plane(x, y)?;
            if self.taken(p, l + 1) || self.taken(p, l + 2) {
                return Ok(false);
            }
        }
        for &x in cells.iter().take(2) {
            for yy in [y - 1.0, y + 1.0] {
                if self.taken(self.dims.plane(x, yy)?, l + 1) {
                    return Ok(false);
                }
            }
        }
        Ok(true)
    }

    /// winPlace：窗口的保护区当成固定的东西占住
    fn win_place(&mut self, cells: &[f64], y: f64, l: i64) -> Result<(), RouteError> {
        let l = l as usize;
        for &x in cells {
            let p = self.dims.plane(x, y)?;
            self.take(p, l + 1);
            self.take(p, l + 2);
            self.fix(p);
        }
        for &x in cells.iter().take(2) {
            for yy in [y - 1.0, y + 1.0] {
                let p = self.dims.plane(x, yy)?;
                self.take(p, l + 1);
                self.fix(p);
            }
        }
        Ok(())
    }
}

/// elevAsk 的样子：贪心放完层、局部搜索之前问一次（c 是那一刻的上下文，nDead 是到这里判死的段数）。
/// 答 `Some(下限)` 就拒（lift_legs 写 c.elev_rejected、不往下算），`None` 照常算完
pub type ElevAsk<'h> = dyn FnMut(&RouteCtx, usize) -> Option<f64> + 'h;

/// liftLegs（route() 的一步，读写共享的上下文 c）：逐段分配高度。
///
/// 高架段的节点（不含两端的地面格）按流向排列。先按「地面格的下一个节点直接在第 L 层」生成水平部分，
/// 升降的那一叠（地面那一端格子的 1..L 层）记在 shadow 里，分配高度时一并占用；分配完再落成真正的一叠竖直带。
/// 两两之间的约束（同格不能同层、压在别人升降叠上必须比它高）交给 levels.rs 的 solve_levels：长的段尽量低、短的段去高层；
/// maxLevel 层里放不下的放到更高的空层（加罚），再不行就记为断开（重罚），绝不重叠。最高试到 maxLevel + 24 层。
///
/// hook 是 route.js 的 elevAsk：只在 `c.elev_ask` 时问（JS 的 `c.elevAsk ?? null`），答 Some(f) 时 c.elev_rejected = Some(f)、
/// 高架停在那一刻（有的段已经分好、有的还没有，同 JS），route() 看 elev_rejected 作废这次评估。
/// 抛错（段太多、格子超出归属表）同 JS 的 Error
pub fn lift_legs(
    c: &mut RouteCtx,
    sc: &mut Scratch,
    hook: Option<&mut ElevAsk>,
) -> Result<(), RouteError> {
    sc.prepare(c);
    lift_legs_ready(c, sc, hook)
}

/// 同 [`lift_legs`]，刚对同一个 c 问过 [`leg_cost_floor`]（之后段、高架段没动过）：它算好的格子接着用
pub fn lift_legs_ready(
    c: &mut RouteCtx,
    sc: &mut Scratch,
    mut hook: Option<&mut ElevAsk>,
) -> Result<(), RouteError> {
    c.stage = Stage::Elevated;
    let opt = c.opt;
    // JS 的 null 在加减里当 0（调用方给 maxLevel: null、又不靠左侧时）
    let ml = opt.max_level.unwrap_or(0.0);
    // 最高会试到 maxLevel + 24 层，所以每格 maxLevel + 25 层
    let stride = (ml + 25.0) as usize;
    let mw = (LEVEL0 + stride).div_ceil(64);
    let gm = 24.0; // 四周留的余量（高架可能走到布局外一两格）
    let gh = c.height + 2.0 * gm;
    // 右边从最靠外的出入口算起：侧边总线的口在布局外、每条原料带各占一列
    let mut x_out = c.x_r;
    for l in &c.legs {
        if let Some(e) = l.edge() {
            if e > x_out {
                x_out = e;
            }
        }
    }
    let gw = x_out + 2.0 + 2.0 * gm;
    if c.legs.len() + 2 >= 4096 {
        return Err(RouteError::new(format!("高架段太多（{}）", c.legs.len())));
    }
    let w = gw.ceil() as usize;
    let size = w * gh.ceil() as usize;
    let st = sc.occ_next(size, mw);
    sc.plane_prepare(size);
    let n_legs = c.legs.len();
    // 每段的几何从空的起（缓冲区留着以前的容量）
    sc.geo_of.clear();
    sc.geo_of.resize(n_legs, None);
    sc.geo_buf.clear();
    let mut b = std::mem::take(&mut sc.bufs);
    let mut lift = Lift {
        sc,
        dims: Dims {
            gx: gm,
            gm,
            gw,
            gh,
            w,
            stride,
            mw,
        },
        st,
        any: false,
    };
    let top = ml + 24.0;
    let top_i = top as i64;
    for st in &c.stations {
        for dx in -3..=3 {
            for dy in -3..=3 {
                let (x, y) = (st.x + dx as f64, st.y + dy as f64);
                let p = lift.dims.plane(x, y)?;
                lift.fix(p);
                let c = lift.occ_mut(p).expect("平面格在归属表里");
                c[0] |= !LOW;
                c[1..].fill(!0);
            }
        }
    }
    // 喷涂机空当的保护区（喷增产剂时才有）：候选格头顶两层、取料格邻格第 1 层不给高架用
    let guards = spray_guards(&c.segments, Some(&c.legs), true);
    for &[x, y] in &guards.guard2 {
        let p = lift.dims.plane(x, y)?;
        lift.take(p, 1);
        lift.take(p, 2);
        lift.fix(p);
    }
    for &[x, y] in &guards.guard1 {
        let p = lift.dims.plane(x, y)?;
        lift.take(p, 1);
        lift.fix(p);
    }
    for l in c.legs.iter_mut() {
        l.cells = Vec::new();
        l.shadow = Vec::new();
        if l.direct() {
            l.level = 0.0;
        }
    }
    let cap = ml;
    // 形状随层变的段（退回原地升降之类，很少）先按长的先排、放最低的空层，当成固定的；其余（只有高度变）交给 solve_levels。
    // 长的先排：按水平格数从多到少的稳定排序（一样长的保持原来的先后，同 JS 的稳定插入排序；按 (格数从多到少, 下标) 排是一回事）
    let todo = &mut b.todo;
    todo.clear();
    for li in 0..n_legs {
        if c.legs[li].direct() {
            continue;
        }
        lift.ensure(&c.legs[li], 1);
        todo.push((li, lift.got(c.legs[li].id, 1).n_cells()));
    }
    todo.sort_unstable_by_key(|&(li, n)| (std::cmp::Reverse(n), li));
    // 带喷涂窗口的段（喷涂机骑在紧挨段尾的 5 格上）先排（和形状随层变的一起、长的先），放下以后窗口的保护区当成固定的东西占住。
    // 先按排好的次序把每段的几何算出来、挑出只有高度变的段，再排形状随层变的段和带窗口的段
    let flat = &mut b.flat;
    flat.clear();
    // 段不超过 32 时算几何的时候顺手把约束表也记了（见 geo_slots），多的后面再记
    let small = todo.len() <= 32;
    let at_st = lift.sc.next_stamp();
    lift.sc.slot_at.clear();
    lift.sc.slot_multi.clear();
    if small {
        let n = lift.sc.cell_pool.len().div_ceil(32);
        lift.sc.slot_multi.resize(n, 0);
    }
    for &(li, _) in todo.iter() {
        let leg = &c.legs[li];
        let plain = leg.spray().is_none();
        if small && plain && !lift.got(leg.id, 1).varies {
            lift.geo_slots(leg, flat.len(), at_st)?;
            flat.push(li);
        } else if lift.geo(leg)?.flat && plain {
            flat.push(li);
        }
    }
    for &(li, _) in todo.iter() {
        let spray = c.legs[li].spray().map(|s| s.seg as usize);
        if lift.geo(&c.legs[li])?.flat && spray.is_none() {
            continue;
        }
        if let Some(seg) = spray {
            let win = spray_gap_cells(&c.segments[seg]);
            let wy = c.segments[seg].y;
            if let Some(l) = lift.lowest(&c.legs[li], top_i, Some((&win, wy)))? {
                settle(c, &mut lift, li, l, cap)?;
                lift.win_place(&win, wy, l)?;
            } else {
                broken(c, li);
            }
            continue;
        }
        if let Some(l) = lift.lowest(&c.legs[li], top_i, None)? {
            settle(c, &mut lift, li, l, cap)?;
        } else {
            broken(c, li);
        }
    }
    let n = flat.len();
    let geos = &mut b.geos;
    geos.clear();
    geos.extend(
        flat.iter()
            .map(|&li| lift.sc.geo_of[c.legs[li].id as usize].expect("flat 的段算过 geo")),
    );
    let bad = &mut b.bad;
    bad.clear();
    bad.extend(geos.iter().map(|g| g.dup));
    // 两段之间的约束：同一个平面格子上，两段的水平部分不能同层（neq），水平部分压在别的段的升降那一叠上要比它高（above），
    // 两叠升降同格时前一段放不下（bad）。JS 把每格上的段按加入的先后（段的先后，同一段先水平部分后那一叠）两两配对、记成边，
    // 格子按第一次出现的先后走；排成 CSR 时每行按记下的先后去重。这里每格记两个位表（水平部分 h、那一叠 s，第 k 位是 flat 的第 k 段），
    // 格子还按第一次出现的先后走，每格给 h 里的每段 i 依次接上 h、s 里别的段（段号从小到大、这一行以前没有的），和配对、去重以后一样：
    // 同一格里 i 那一行从配对里得到的就是这几段、按段的先后（配对时外层先走到排在 i 前面的段）。
    // 两叠升降同格：JS 比两段 l.cells 的长短、短的（一样长时前一段）放不下，这时 flat 的段都还没放、都是空的，所以总是前一段，
    // 就是 s 里除了段号最大的都放不下。位表按 32 位一个字，段多时一格几个字
    let nw = n.div_ceil(32).max(1);
    let sc = &mut *lift.sc;
    if !small {
        let n_e: usize = geos.iter().map(|g| g.pb_len + g.ps_len).sum();
        let mut n_s = 0usize;
        // 格子最多 n_e 个，每格的位表先清零。哪些槽上有两段以上在加的时候就记下（只有这些槽有约束）
        for v in [&mut sc.slot_h, &mut sc.slot_s] {
            v.clear();
            v.resize(n_e * nw, 0);
        }
        sc.slot_multi.resize(n_e.div_ceil(32), 0);
        for (k, g) in geos.iter().enumerate() {
            let (w, bit) = (k >> 5, 1u32 << (k & 31));
            for (range, horiz) in [
                (g.pb_off..g.pb_off + g.pb_len, true),
                (g.ps_off..g.ps_off + g.ps_len, false),
            ] {
                for i in range {
                    let p = sc.geo_buf[i] as usize;
                    // 这一轮第一次出现的格子编新槽号
                    let at = &mut sc.slots[p];
                    if at.st != at_st {
                        at.st = at_st;
                        at.id = n_s as u32;
                        n_s += 1;
                    }
                    let sl = at.id as usize;
                    // 槽上已经有别的段：记成有约束的槽
                    let base = sl * nw;
                    let mut other = 0u32;
                    for w2 in 0..nw {
                        let me = if w2 == w { bit } else { 0 };
                        other |= (sc.slot_h[base + w2] | sc.slot_s[base + w2]) & !me;
                    }
                    sc.slot_multi[sl >> 5] |= ((other != 0) as u32) << (sl & 31);
                    if horiz {
                        sc.slot_h[base + w] |= bit;
                    } else {
                        sc.slot_s[base + w] |= bit;
                    }
                }
            }
        }
    }
    sc.neq_e.clear();
    sc.above_e.clear();
    for v in [&mut sc.seen_n, &mut sc.seen_a] {
        v.clear();
        v.resize(n * nw, 0);
    }
    // 有约束的槽按槽号从小到大走（同 JS 格子第一次出现的先后）
    for mw in 0..sc.slot_multi.len() {
        let mut mbits = sc.slot_multi[mw];
        while mbits != 0 {
            let sl = mw * 32 + mbits.trailing_zeros() as usize;
            mbits &= mbits - 1;
            let one;
            let (h, s) = if small {
                one = sc.slots[sc.slot_at[sl] as usize];
                (std::slice::from_ref(&one.h), std::slice::from_ref(&one.s))
            } else {
                let at = sl * nw..(sl + 1) * nw;
                (&sc.slot_h[at.clone()], &sc.slot_s[at])
            };
            for (hw, &hword) in h.iter().enumerate() {
                let mut hb = hword;
                while hb != 0 {
                    let i = hw * 32 + hb.trailing_zeros() as usize;
                    hb &= hb - 1;
                    for (rows, edges, add) in [
                        (&mut sc.seen_n, &mut sc.neq_e, h),
                        (&mut sc.seen_a, &mut sc.above_e, s),
                    ] {
                        for (w, &aw) in add.iter().enumerate() {
                            let me = if w == hw { 1u32 << (i & 31) } else { 0 };
                            let seen = &mut rows[i * nw + w];
                            let mut nb = aw & !me & !*seen;
                            *seen |= nb;
                            while nb != 0 {
                                let j = w * 32 + nb.trailing_zeros() as usize;
                                nb &= nb - 1;
                                edges.extend([i as u32, j as u32]);
                            }
                        }
                    }
                }
            }
            let stacks: u32 = s.iter().map(|x| x.count_ones()).sum();
            if stacks >= 2 {
                // s 里段号最大的那一段留着，别的都放不下
                let top = (0..nw)
                    .rev()
                    .find(|&w| s[w] != 0)
                    .map(|w| w * 32 + 31 - s[w].leading_zeros() as usize)
                    .expect("s 里有段");
                for (w, &sw) in s.iter().enumerate() {
                    let mut sb = sw;
                    while sb != 0 {
                        let k = w * 32 + sb.trailing_zeros() as usize;
                        sb &= sb - 1;
                        if k != top {
                            bad[k] = true;
                        }
                    }
                }
            }
        }
    }
    // CSR 的缓冲区先拿出来（solve_levels 借着它们的时候 fixed_ok 要改 lift），用完放回去
    let mut neq_off = std::mem::take(&mut sc.neq_off);
    let mut neq_adj = std::mem::take(&mut sc.neq_adj);
    let mut above_off = std::mem::take(&mut sc.above_off);
    let mut above_adj = std::mem::take(&mut sc.above_adj);
    let neq_top = sc.neq_e.len() / 2;
    let above_top = sc.above_e.len() / 2;
    if neq_off.len() < n + 1 {
        neq_off.resize(n + 1, 0);
    }
    if above_off.len() < n + 1 {
        above_off.resize(n + 1, 0);
    }
    if neq_adj.len() < neq_top {
        neq_adj.resize(neq_top, 0);
    }
    if above_adj.len() < above_top {
        above_adj.resize(above_top, 0);
    }
    to_csr_with(
        &mut sc.csr_mark,
        n,
        &sc.neq_e,
        neq_top,
        &mut neq_off,
        &mut neq_adj,
    );
    to_csr_with(
        &mut sc.csr_mark,
        n,
        &sc.above_e,
        above_top,
        &mut above_off,
        &mut above_adj,
    );
    let lens = &mut b.lens;
    lens.clear();
    lens.extend(geos.iter().map(|g| (g.pb_len + g.ps_len) as u32));
    // fixedOk(k, L)：flat 的第 k 段放第 L 层和固定的东西冲不冲突；自己走回头路的哪一层都不行
    let ok = &mut b.ok;
    ok.clear();
    for g in geos.iter() {
        let mut open = !g.dup;
        for w in 0..mw {
            ok.push(if lift.any {
                lift.levels(g, true, w, &mut open)
            } else if open {
                !0
            } else {
                0
            });
        }
    }
    let fixed_ok = |k: usize, l: i32| {
        let b = LEVEL0 + l as usize;
        ok[k * mw + (b >> 6)] >> (b & 63) & 1 != 0
    };
    let input = LevelInput {
        len: lens,
        neq: Csr {
            off: &neq_off,
            adj: &neq_adj,
        },
        above: Csr {
            off: &above_off,
            adj: &above_adj,
        },
        bad,
        max_level: ml as i32,
        top: top as i32,
    };
    // 局部搜索之前那一问（elevAsk）：只在 c 上挂了的时候问，问的时候 c 就是这一刻的样子。
    // solve_levels 的缓冲区也先拿出来（fixed_ok 借着 lift），分到的层用完放回去
    let mut ls = std::mem::take(&mut lift.sc.levels);
    let mut rejected: Option<f64> = None;
    let lv = {
        let cr: &RouteCtx = c;
        let ask = cr.elev_ask && hook.is_some();
        let mut greedy = |nd: usize| -> bool {
            let h = hook.as_mut().expect("只在给了 hook 时问");
            match h(cr, nd) {
                Some(f) => {
                    rejected = Some(f);
                    true
                }
                None => false,
            }
        };
        let on_greedy: Option<&mut dyn FnMut(usize) -> bool> =
            if ask { Some(&mut greedy) } else { None };
        solve_levels_with(&mut ls, n, &input, fixed_ok, on_greedy)
    };
    {
        let sc = &mut *lift.sc;
        sc.neq_off = neq_off;
        sc.neq_adj = neq_adj;
        sc.above_off = above_off;
        sc.above_adj = above_adj;
    }
    let Some(lv) = lv else {
        // 局部搜索之前那一问拒了：route() 看 c.elev_rejected，这次评估作废
        lift.sc.levels = ls;
        lift.sc.bufs = b;
        c.elev_rejected = rejected;
        return Ok(());
    };
    // 只有高度变的段：直接按第 1 层的格子落到分到的层（见 realize_flat）。之后再没有人查归属表，不用再写
    let is_flat = &mut b.is_flat;
    is_flat.clear();
    is_flat.resize(n_legs, false);
    for k in 0..n {
        let li = flat[k];
        let l = lv[k];
        if l == 0 {
            broken(c, li);
            continue;
        }
        is_flat[c.legs[li].id as usize] = true;
        let lf = l as f64;
        c.legs[li].level = lf;
        if lf > cap {
            level_penalty(c, li, c.p().level * (lf - cap), lf);
        }
    }
    lift.sc.levels = ls;
    for li in 0..n_legs {
        let id = c.legs[li].id;
        if is_flat[id as usize] {
            let a = lift.sc.cells1[id as usize].expect("flat 的段算过第 1 层");
            let lv = c.legs[li].level;
            let sc = &*lift.sc;
            realize_flat(
                &mut c.legs[li],
                sc.cells_of(&a),
                sc.shadow_of(&a),
                &a.ends,
                lv,
            );
            continue;
        }
        let l = &c.legs[li];
        let up = l.level > DZ; // JS 的 !(l.level > RAMP_MAX_DZ)：NaN 也不落
        if l.cells.is_empty() || l.broken == Some(true) || !up {
            continue;
        }
        let lvl = l.level as i64;
        lift.ensure(l, lvl);
        realize_leg(&mut c.legs[li], &lift.got(id, lvl).ends);
    }
    lift.sc.bufs = b;
    Ok(())
}

/// settle：放下、超过 maxLevel 的记 level 罚
fn settle(
    c: &mut RouteCtx,
    lift: &mut Lift,
    li: usize,
    l: i64,
    cap: f64,
) -> Result<(), RouteError> {
    lift.place(&mut c.legs[li], l)?;
    let lf = l as f64;
    if lf > cap {
        level_penalty(c, li, c.p().level * (lf - cap), lf);
    }
    Ok(())
}

/// broken：无处可放
fn broken(c: &mut RouteCtx, li: usize) {
    c.legs[li].broken = Some(true);
    c.legs[li].level = 0.0;
    route_penalty(c, li, None);
}

// ---------------------------------------------------------------- rampLegs

/// 每格每个半层计这么多
const RAMP_CELL: f64 = 0.1;
/// 每变一次高度计这么多
const RAMP_CHANGE: f64 = 1.0;
/// 转弯那格变高度再加这么多
const RAMP_TURN: f64 = 0.5;
/// 一次最多试着修几段排不下的（每段最多和 RAMP_RIVALS 段换先后）：断开很多段的排法本来就不会被选上，修多了只是费时间
const RAMP_REPAIR: usize = 8;
const RAMP_RIVALS: usize = 4;

/// rampLegs 里的一段（JS 的 todo 项）
#[derive(Clone, Copy, Debug)]
struct RampLeg {
    /// c.legs 的下标
    li: usize,
    /// 第 1 层的格子
    r: Pooled,
    /// 水平格数
    n: usize,
    /// 排序之前的先后（got、leg_cid、留 0.5 层用它）
    idx: usize,
    /// 各格的格号、拐弯、剖面从那几张表的第几项起
    k0: usize,
    /// 断开的原因（形状随层变、带喷涂窗口、自己走回头路）
    why: Option<&'static str>,
    /// 两头接地面的格（没有时 -1）
    rise: isize,
    drop: isize,
}

/// rampLegs 的表：平面表、边、动态规划（都在 [`RampBufs`] 里）
struct Ramp<'s> {
    cells: &'s mut [RampCell],
    edges: &'s mut Vec<RampEdge>,
    keys: &'s [u32],
    turn: &'s [bool],
    alive: &'s mut Vec<bool>,
    leg_cid: &'s mut [usize],
    can: &'s mut Vec<u32>,
    from: &'s mut Vec<u8>,
    /// 平面表一行几格（格号一行一行排，+y 一格差 ww）
    ww: usize,
    /// 最高到第几个半层
    k: usize,
}

impl<'s> Ramp<'s> {
    /// 段 t 各格的格号
    fn keys_of(&self, t: &RampLeg) -> &'s [u32] {
        &self.keys[t.k0..t.k0 + t.n]
    }

    /// 从格 p 走到下一格 q 那条边：记在小格号那头的哪条（右 0、上 1），p 是不是大的那头。
    /// 两格不挨着时（段朝口的反方向流，中间那截是空的）算 q 往上那条，同 JS
    fn edge_of(&self, p: usize, q: usize) -> (usize, usize, bool) {
        if q == p + 1 {
            (p, 0, false)
        } else if q + 1 == p {
            (q, 0, true)
        } else if q == p + self.ww {
            (p, 1, false)
        } else {
            (q, 1, true)
        }
    }

    fn put_edge(&mut self, p: usize, kp: u8, q: usize, kq: u8, cid: usize) {
        let (at, dir, flip) = self.edge_of(p, q);
        let head = &mut self.cells[at].head[dir];
        self.edges.push(RampEdge {
            next: *head,
            leg: cid as u32,
            a: if flip { kq } else { kp },
            b: if flip { kp } else { kq },
        });
        *head = self.edges.len() as u32;
    }

    /// 两头接地面那两条边也不能和已排的段对调上下（地面那头在第 0 个半层）
    fn edge_ok(&self, p: usize, q: usize, kp: usize, kq: usize) -> bool {
        let (at, dir, flip) = self.edge_of(p, q);
        let mut e = self.cells[at].head[dir] as usize;
        while e != 0 {
            let x = self.edges[e - 1];
            if self.alive[x.leg as usize] {
                // 别的段在 p 格的半层、在 q 格的
                let (a, b) = if flip { (x.b, x.a) } else { (x.a, x.b) };
                if (kp > a as usize) != (kq > b as usize) {
                    return false;
                }
            }
            e = x.next as usize;
        }
        true
    }

    /// 只看固定的东西（别的段都不算），段 t 有没有一条走得通的剖面
    fn open(&self, t: &RampLeg) -> bool {
        let all = ((1u64 << (self.k + 1)) - 1) as u32;
        let mut r = 0b11u32;
        for (i, &k) in self.keys_of(t).iter().enumerate() {
            if i > 0 {
                r |= r << 1 | r >> 1;
            }
            r &= all & !self.cells[k as usize].blk;
            if r == 0 {
                return false;
            }
        }
        r & 0b11 != 0
    }

    /// 在已排的段之外给段 t 挑剖面（动态规划：走到第 i 格、在第 k 个半层的最小代价）。从地面那一头上来，
    /// 第 0 格只能在地面或 0.5 层；最后一格也一样（落地那一步也算一次变高度）。同一条边上挨着已排的段走时不能和它对调上下。
    /// 剖面写进 ks，排不下返回 false。
    ///
    /// 先用位表来回扫一遍，看每格哪些半层在一条完整的剖面上（不看上下对调，只会放宽）：没有就是排不下，不用算代价；有的话只算这些。
    /// 三种转移从低到高比、一样的留前一个，代价按走的先后加，和逐个试一字不差
    fn solve(&mut self, t: &RampLeg, ks: &mut Vec<u8>) -> bool {
        let (n, kk) = (t.n, self.k);
        let me = (t.idx + 1) as u32;
        let all = ((1u64 << (kk + 1)) - 1) as u32;
        let mut can = std::mem::take(self.can);
        can.clear();
        let mut r = 0b11u32;
        for (i, &k0) in self.keys_of(t).iter().enumerate() {
            let q = &self.cells[k0 as usize];
            let bad = q.blk | q.occ | if q.rsv != 0 && q.rsv != me { 0b10 } else { 0 };
            if i > 0 {
                r |= r << 1 | r >> 1;
            }
            r &= all & !bad;
            if r == 0 {
                break;
            }
            can.push(r);
        }
        if r & 0b11 == 0 {
            *self.can = can;
            return false;
        }
        r = 0b11;
        for (i, m) in can.iter_mut().enumerate().rev() {
            if i + 1 < n {
                r |= r << 1 | r >> 1;
            }
            r &= *m;
            *m = r;
        }
        let got = self.solve_on(t, &can, ks);
        *self.can = can;
        got
    }

    /// solve 的后一半：can 是每格还走得通的半层
    fn solve_on(&mut self, t: &RampLeg, can: &[u32], ks: &mut Vec<u8>) -> bool {
        const W: usize = 32;
        let n = t.n;
        let keys = self.keys_of(t);
        let turn = &self.turn[t.k0..t.k0 + n];
        // 上一格、这一格各半层的代价（两边各垫一格走不到的，省掉边上的判断）
        let mut prev = [f64::INFINITY; W + 2];
        let mut from = std::mem::take(self.from);
        if from.len() < n * W {
            from.resize(n * W * 2, 0);
        }
        for k in 0..=1usize {
            if can[0] & (1 << k) != 0
                && (t.rise < 0 || self.edge_ok(t.rise as usize, keys[0] as usize, 0, k))
            {
                prev[k + 1] = RAMP_CELL * k as f64 + if k != 0 { RAMP_CHANGE } else { 0.0 };
            }
        }
        for i in 1..n {
            let mut next = [f64::INFINITY; W + 2];
            let (at, dir, flip) = self.edge_of(keys[i - 1] as usize, keys[i] as usize);
            let edges = &self.edges[..];
            let step = if turn[i] || turn[i - 1] {
                (RAMP_CHANGE, RAMP_TURN)
            } else {
                (RAMP_CHANGE, 0.0)
            };
            let row: &mut [u8; W] = (&mut from[i * W..(i + 1) * W]).try_into().expect("一行");
            let mut left = can[i];
            // 这条边上还在的段：上一格在 a、这一格在 b。这一格高过 b 的上一格也得高过 a，不高过的也不能高过
            let mut e = self.cells[at].head[dir] as usize;
            while e != 0 && !self.alive[edges[e - 1].leg as usize] {
                e = edges[e - 1].next as usize;
            }
            if e == 0 {
                while left != 0 {
                    let k = left.trailing_zeros() as usize & (W - 1);
                    left &= left - 1;
                    let up = prev[k] + step.0 + step.1;
                    let stay = prev[k + 1];
                    let down = prev[k + 2] + step.0 + step.1;
                    let (mut best, mut arg) = (up, k.wrapping_sub(1));
                    if stay < best {
                        best = stay;
                        arg = k;
                    }
                    if down < best {
                        best = down;
                        arg = k + 1;
                    }
                    next[k + 1] = best + RAMP_CELL * k as f64;
                    row[k] = arg as u8;
                }
            } else {
                // 每个半层 k 能从哪几层来（位表）
                let mut ok = [u32::MAX; W];
                while e != 0 {
                    let x = edges[e - 1];
                    if self.alive[x.leg as usize] {
                        let (a, b) = if flip { (x.b, x.a) } else { (x.a, x.b) };
                        let low = ((2u64 << a) - 1) as u32; // 第 0..=a 个半层
                        for (k, m) in ok.iter_mut().enumerate() {
                            *m &= if k > b as usize { !low } else { low };
                        }
                    }
                    e = x.next as usize;
                }
                while left != 0 {
                    let k = left.trailing_zeros() as usize & (W - 1);
                    left &= left - 1;
                    let mut best = f64::INFINITY;
                    let mut arg = 0usize;
                    for kp in k.saturating_sub(1)..=k + 1 {
                        if kp < W && ok[k] & (1 << kp) == 0 {
                            continue;
                        }
                        let v = prev[kp + 1];
                        let wv = if kp != k { v + step.0 + step.1 } else { v };
                        if wv < best {
                            best = wv;
                            arg = kp;
                        }
                    }
                    next[k + 1] = best + RAMP_CELL * k as f64;
                    row[k] = arg as u8;
                }
            }
            prev = next;
        }
        let mut k_end: Option<usize> = None;
        let mut c_end = f64::INFINITY;
        for k in 0..=1usize {
            if t.drop >= 0 && !self.edge_ok(keys[n - 1] as usize, t.drop as usize, k, 0) {
                continue;
            }
            let v = prev[k + 1] + if k != 0 { RAMP_CHANGE } else { 0.0 };
            if v < c_end {
                c_end = v;
                k_end = Some(k);
            }
        }
        if let Some(k_end) = k_end {
            ks.clear();
            ks.resize(n, 0);
            ks[n - 1] = k_end as u8;
            for i in (1..n).rev() {
                ks[i - 1] = from[i * W + ks[i] as usize];
            }
        }
        *self.from = from;
        k_end.is_some()
    }

    /// commit：段 t 按剖面 ks 记进表（占的半层、走过的边；两头接地面那两条也记，地面那头按第 0 个半层）
    fn commit(&mut self, t: &RampLeg, ks: &[u8]) {
        let (keys, n) = (self.keys_of(t), t.n);
        let cid = self.alive.len();
        self.alive.push(true);
        self.leg_cid[t.idx] = cid;
        if t.rise >= 0 {
            self.put_edge(t.rise as usize, 0, keys[0] as usize, ks[0], cid);
        }
        if t.drop >= 0 {
            self.put_edge(keys[n - 1] as usize, ks[n - 1], t.drop as usize, 0, cid);
        }
        for i in 0..n {
            self.cells[keys[i] as usize].occ |= 1 << ks[i];
            if i > 0 {
                self.put_edge(keys[i - 1] as usize, ks[i - 1], keys[i] as usize, ks[i], cid);
            }
        }
    }

    /// uncommit：把段 t 从表里拿掉（它边上的条目关掉）
    fn uncommit(&mut self, t: &RampLeg, ks: &[u8]) {
        for (&k, &b) in self.keys_of(t).iter().zip(ks) {
            self.cells[k as usize].occ &= !(1u32 << b);
        }
        self.alive[self.leg_cid[t.idx]] = false;
    }

    /// release：两头那一格替它留的 0.5 层放开
    fn release(&mut self, t: &RampLeg) {
        let me = (t.idx + 1) as u32;
        let keys = self.keys_of(t);
        for k in [keys[0], keys[t.n - 1]] {
            let q = &mut self.cells[k as usize];
            if q.rsv == me {
                q.rsv = 0;
            }
        }
    }
}

/// 高架代价的下限：每段放得下就至少有第 1 层那几格水平的（长出来的另计），放不下记的罚分更多。
/// 算好的格子留在 sc 里，接着排高架时用 [`lift_legs_ready`]、[`ramp_legs_ready`] 就不用再算
pub fn leg_cost_floor(c: &RouteCtx, sc: &mut Scratch) -> f64 {
    let broken = c.p().route * 4.0;
    sc.prepare(c);
    let mut sum = 0.0;
    for l in &c.legs {
        if l.direct() {
            continue;
        }
        sum += jsmath::min(leg_least(c.opt, sc.first(l).n_cells()), broken);
    }
    sum
}

/// 放得下的一段至少的代价（n 是第 1 层水平的格数）
fn leg_least(opt: &Opt, n: usize) -> f64 {
    let n = n as f64;
    n + opt.long_weight * jsmath::max(0.0, n - opt.long_from)
}

/// rampLegs（route() 的一步，noLift：没解锁「超级磁场发生器」时蓝图里不能有原地竖直升降）。
///
/// 每段高架的平面路径照旧（cellsFor 第 1 层的格子），高度改成逐格的剖面：相邻两格最多差半层（game-rules 第 38 条）；
/// 中间的格子在 0.5 层以上，或者落在空着的地面上。高度用半层计（第 k 个半层 = z k/2，第 0 个是地面），同一格里两段至少隔一个半层，
/// 这些不能用：物流站 7×7 的所有高度；分拣器手臂那几格的地面和 0.5 层；喷涂空当候选格的地面到 2.5 层、取料格两侧的地面和第 1 层；
/// 地面上已经有东西的格；每段两头那一格的 0.5 层留给它自己。同一格前后两节都和别的段挨着走时，两段的上下不能在这条边上对调。
/// 长的先排，每段做一遍动态规划挑剖面（每格每个半层计 RAMP_CELL、每变一次高度计 RAMP_CHANGE，转弯那格再加 RAMP_TURN）；
/// 排不下的段算断开；最高超过 maxLevel 按超出的层数计 level 罚。形状随层变的段、带喷涂窗口的段、自己走回头路的段也算断开
///
/// ask：断开的段一定下来就问一次（参数是这几段的罚分比 [`leg_cost_floor`] 里算的多出来的），答 true 时这张排法作废、当场返回 true
pub fn ramp_legs(c: &mut RouteCtx, sc: &mut Scratch, ask: Option<&mut dyn FnMut(f64) -> bool>) -> bool {
    sc.prepare(c);
    ramp_legs_ready(c, sc, ask)
}

/// 同 [`ramp_legs`]，刚对同一个 c 问过 [`leg_cost_floor`]（之后段、高架段没动过）：它算好的格子接着用
pub fn ramp_legs_ready(
    c: &mut RouteCtx,
    sc: &mut Scratch,
    ask: Option<&mut dyn FnMut(f64) -> bool>,
) -> bool {
    let mut b = std::mem::take(&mut sc.ramp);
    let gone = ramp_legs_on(c, sc, &mut b, ask);
    sc.ramp = b;
    gone
}

fn ramp_legs_on(
    c: &mut RouteCtx,
    sc: &mut Scratch,
    b: &mut RampBufs,
    ask: Option<&mut dyn FnMut(f64) -> bool>,
) -> bool {
    c.stage = Stage::Elevated;
    let opt = c.opt;
    let (mut ask, mut worse) = (ask, 0.0);
    let broken = c.p().route * 4.0;
    // 又有一段断开定了：记上、问
    let mut lost = |ns: &mut dyn Iterator<Item = usize>| -> bool {
        let Some(ask) = ask.as_deref_mut() else {
            return false;
        };
        let was = worse;
        for n in ns {
            worse += jsmath::max(0.0, broken - leg_least(opt, n));
        }
        worse > was && ask(worse)
    };
    let ml = opt.max_level.unwrap_or(0.0);
    // 最高到第几个半层（再高算无处可放）
    let kk = jsmath::min(30.0, 2.0 * (ml + 2.0)) as usize;
    let all: u32 = ((1u64 << (kk + 1)) - 1) as u32; // 第 0..K 个半层
    let RampBufs {
        st,
        cells,
        edges,
        todo,
        keys,
        turn,
        prof,
        got,
        dead,
        failed,
        alive,
        leg_cid,
        can,
        from,
        ks,
        ku,
    } = b;
    // 排的次序：长的先排（水平格数从多到少，一样长保持原来的先后），同 liftLegs
    todo.clear();
    let mut n_cells = 0;
    for li in 0..c.legs.len() {
        let l = &mut c.legs[li];
        l.cells = Vec::new();
        l.shadow = Vec::new();
        l.level = 0.0;
        if l.direct() {
            continue;
        }
        let r = sc.first(l);
        let n = r.n_cells();
        todo.push(RampLeg {
            li,
            r,
            n,
            idx: todo.len(),
            k0: n_cells,
            why: None,
            rise: -1,
            drop: -1,
        });
        n_cells += n;
    }
    todo.sort_unstable_by_key(|t| (std::cmp::Reverse(t.n), t.idx));
    // 平面表的范围：各段走过的格和两头接地面的格，四周留 1 格
    let (mut x0, mut x1, mut y0, mut y1) = (
        f64::INFINITY,
        f64::NEG_INFINITY,
        f64::INFINITY,
        f64::NEG_INFINITY,
    );
    let mut span = |x: f64, y: f64| {
        if x < x0 {
            x0 = x;
        }
        if x > x1 {
            x1 = x;
        }
        if y < y0 {
            y0 = y;
        }
        if y > y1 {
            y1 = y;
        }
    };
    for t in todo.iter() {
        for q in sc.cells_of(&t.r) {
            span(q[0], q[1]);
        }
        for q in [t.r.ends.rise, t.r.ends.drop].into_iter().flatten() {
            span(q[0], q[1]);
        }
    }
    if x0 > x1 {
        return false;
    }
    x0 -= 1.0;
    y0 -= 1.0;
    x1 += 1.0;
    y1 += 1.0;
    let ww = (x1 - x0 + 1.0) as usize;
    let size = (y1 - y0 + 1.0) as usize * ww;
    if cells.len() < size {
        cells.resize(size, RampCell::default());
    }
    if *st == u32::MAX {
        cells.fill(RampCell::default());
        *st = 0;
    }
    *st += 1;
    let st = *st;
    edges.clear();
    let at = |x: f64, y: f64| -> isize {
        if x < x0 || x > x1 || y < y0 || y > y1 {
            -1
        } else {
            ((y - y0) as usize * ww + (x - x0) as usize) as isize
        }
    };
    // 头一次碰到的格清空（JS 按戳，读之前都 touch 过，一样）
    let touch = |q: &mut RampCell| {
        if q.st != st {
            *q = RampCell {
                st,
                ..RampCell::default()
            };
        }
    };
    // 每段的平面格号、地面那两头；断开的原因
    keys.clear();
    keys.resize(n_cells, 0);
    for t in todo.iter_mut() {
        let me = (t.idx + 1) as u32;
        let mut again = false; // 自己走回头路
        for (k, q) in keys[t.k0..].iter_mut().zip(sc.cells_of(&t.r)) {
            *k = at(q[0], q[1]) as u32;
            let q = &mut cells[*k as usize];
            touch(q);
            again |= q.seen == me;
            q.seen = me;
        }
        let ends = t.r.ends;
        for (i, q) in [(&mut t.rise, ends.rise), (&mut t.drop, ends.drop)] {
            if let Some(q) = q {
                *i = at(q[0], q[1]);
                touch(&mut cells[*i as usize]);
            }
        }
        if t.r.varies {
            t.why = Some("这里只能原地升降");
        } else if c.legs[t.li].spray().is_some() {
            t.why = Some("喷涂机要骑在平的一截高架上");
        } else if again {
            t.why = Some("自己走回头路");
        }
    }
    // 固定挡住的：没有段走过的格不用记
    let block = |q: &mut RampCell, m: u32| {
        if q.st == st {
            q.blk |= m;
        }
    };
    let mut block_at = |x: f64, y: f64, m: u32| {
        let i = at(x, y);
        if i >= 0 {
            block(&mut cells[i as usize], m);
        }
    };
    // 固定挡住的（见上面的说明）；分拣器手臂那几格：下侧的分拣器从带子往上伸到工厂、上侧的往下
    for st in &c.stations {
        for dx in -3..=3 {
            for dy in -3..=3 {
                block_at(st.x + dx as f64, st.y + dy as f64, all);
            }
        }
    }
    let guards = spray_guards(&c.segments, Some(&c.legs), true);
    for &[x, y] in &guards.guard2 {
        block_at(x, y, 0b111111);
    }
    for &[x, y] in &guards.guard1 {
        block_at(x, y, 0b101);
    }
    if let Some(plan) = &c.sorter_plan {
        for s in &plan.sorters {
            // JS 还跳过 s.stub（排分拣器排出来的没有这个字段）
            let Some(seg) = s.seg_id else {
                continue;
            };
            let seg = &c.segments[seg as usize];
            let sg = if s.side == Side::Top { -1.0 } else { 1.0 };
            let mut k = 0.0;
            while k < s.length {
                block_at(s.col, seg.y + sg * k, 0b11);
                k += 1.0;
            }
        }
    }
    // 研究站夹带的地面格
    for gp in c.lab_gaps.iter().flatten() {
        let mut y = gp.y0;
        while y <= gp.y1 {
            block_at(gp.x, y, 1);
            y += 1.0;
        }
    }
    for q in &c.ports {
        block_at(q.x, q.y, 1);
    }
    // 各段两头接地面的那一格、走廊里多走的那一格
    for t in todo.iter() {
        let e = &t.r.ends;
        for q in [e.rise, e.drop].into_iter().flatten() {
            block_at(q[0], q[1], 1);
        }
        for q in [e.pre, e.post].into_iter().flatten() {
            block_at(q[0], q[1], 1);
        }
    }
    // 一行地面 [a, b]（a 起一格一格走）
    let mut block_row = |a: f64, b: f64, y: f64| {
        if !(y >= y0 && y <= y1) {
            return;
        }
        let b = jsmath::min(b, x1);
        if a.fract() == 0.0 && a >= x0 && a <= b {
            let i = at(a, y) as usize;
            for q in &mut cells[i..=i + (b - a) as usize] {
                block(q, 1);
            }
            return;
        }
        let mut x = a;
        while x <= b {
            let i = at(x, y);
            if i >= 0 {
                block(&mut cells[i as usize], 1);
            }
            x += 1.0;
        }
    };
    for s in &c.segments {
        block_row(jsmath::max(s.a, x0), s.b, s.y);
    }
    // 边缘的口往布局外伸的那一行（shared.rs 的 port_rays）：只看平面表范围里的那几格
    let width = c.x_r + 1.0;
    for q in &c.ports {
        let Some((d, end)) = port_ray(q, width) else {
            continue;
        };
        let mut x = q.x + d;
        if d < 0.0 {
            while x >= end && x >= x0 {
                if x <= x1 {
                    block_row(x, x, q.y);
                }
                x += d;
            }
        } else {
            while x < end && x <= x1 {
                if x >= x0 {
                    block_row(x, x, q.y);
                }
                x += d;
            }
        }
    }
    // 转弯的格；两头那一格的 0.5 层先替它留着（坡从这里起；那一格空着的地面它自己也能用）
    turn.clear();
    turn.resize(n_cells, false);
    for t in todo.iter() {
        let n = t.n;
        if n == 0 || t.why.is_some() {
            continue;
        }
        let cs = sc.cells_of(&t.r);
        let bend = |a: [f64; 2], q: &Cell, b: [f64; 2]| {
            q[0] - a[0] != b[0] - q[0] || q[1] - a[1] != b[1] - q[1]
        };
        let xy = |q: &Cell| [q[0], q[1]];
        let turn = &mut turn[t.k0..t.k0 + n];
        for i in 0..n {
            let a = if i > 0 { Some(xy(&cs[i - 1])) } else { t.r.ends.rise };
            let b = if i + 1 < n { Some(xy(&cs[i + 1])) } else { t.r.ends.drop };
            if let (Some(a), Some(b)) = (a, b) {
                turn[i] = bend(a, &cs[i], b);
            }
        }
        for k in [keys[t.k0], keys[t.k0 + n - 1]] {
            let q = &mut cells[k as usize];
            if q.rsv == 0 {
                q.rsv = (t.idx + 1) as u32;
            }
        }
    }
    let n_todo = todo.len();
    alive.clear();
    leg_cid.clear();
    leg_cid.resize(n_todo, 0);
    let mut rp = Ramp {
        cells,
        edges,
        keys,
        turn,
        alive,
        leg_cid,
        can,
        from,
        ww,
        k: kk,
    };
    // 不算别的段、光是固定的东西就挡死了的段：怎么换先后都排不下
    dead.clear();
    dead.extend(
        todo.iter()
            .map(|t| t.n > 0 && (t.why.is_some() || !rp.open(t))),
    );
    if lost(&mut todo.iter().zip(dead.iter()).filter(|x| *x.1).map(|x| x.0.n)) {
        return true;
    }
    // 先按次序一段段排；排不下的再试着和挡它的段换先后（把那段拿掉、先排它、再把那段放回去，两段都排得下才换）
    prof.clear();
    prof.resize(n_cells, 0);
    got.clear();
    got.resize(n_todo, false);
    failed.clear(); // todo 的下标
    for (ti, t) in todo.iter().enumerate() {
        if t.n == 0 || t.why.is_some() {
            continue;
        }
        if !dead[ti] && rp.solve(t, ks) {
            rp.commit(t, ks);
            prof[t.k0..t.k0 + t.n].copy_from_slice(ks);
            got[t.idx] = true;
        } else {
            failed.push(ti);
            // 排不下的太多，后面的不会再修
            if failed.len() > RAMP_REPAIR && !dead[ti] && lost(&mut std::iter::once(t.n)) {
                return true;
            }
        }
    }
    for (f, &ti) in failed.iter().enumerate() {
        let t = &todo[ti];
        if f >= RAMP_REPAIR || dead[ti] {
            rp.release(t);
            continue;
        }
        let mine = (n_todo + 1 + f) as u32;
        for &k in rp.keys_of(t) {
            rp.cells[k as usize].seen = mine;
        }
        let mut tried = 0;
        let mut done = false;
        for u in todo.iter() {
            if tried >= RAMP_RIVALS {
                break;
            }
            if !got[u.idx] {
                continue;
            }
            if !rp.keys_of(u).iter().any(|&k| rp.cells[k as usize].seen == mine) {
                continue;
            }
            tried += 1;
            let ku0 = &mut prof[u.k0..u.k0 + u.n];
            rp.uncommit(u, ku0);
            if rp.solve(t, ks) {
                rp.commit(t, ks);
                if rp.solve(u, ku) {
                    rp.commit(u, ku);
                    ku0.copy_from_slice(ku);
                    prof[t.k0..t.k0 + t.n].copy_from_slice(ks);
                    got[t.idx] = true;
                    done = true;
                    break;
                }
                rp.uncommit(t, ks);
            }
            // 换不成：放回原样（它边上的条目还在，把它那次的号重新打开就是原来那份）
            for (&k, &b) in rp.keys_of(u).iter().zip(ku0.iter()) {
                rp.cells[k as usize].occ |= 1 << b;
            }
            let cid = rp.leg_cid[u.idx];
            rp.alive[cid] = true;
        }
        if !done {
            if lost(&mut std::iter::once(t.n)) {
                return true;
            }
            rp.release(t);
        }
    }
    // 落成最终格子，按排的次序记惩罚
    let cap = ml;
    for t in todo.iter() {
        if t.n == 0 {
            continue;
        }
        let li = t.li;
        if !got[t.idx] {
            c.legs[li].broken = Some(true);
            c.legs[li].level = 0.0;
            route_penalty(c, li, t.why);
            continue;
        }
        let ks = &prof[t.k0..t.k0 + t.n];
        let top = ks.iter().copied().max().unwrap_or(0);
        let level = top as f64 / 2.0;
        let mut cells = Vec::with_capacity(t.n + 2);
        cells.extend(t.r.ends.pre);
        cells.extend(
            sc.cells_of(&t.r)
                .iter()
                .zip(ks)
                .map(|(q, &k)| [q[0], q[1], k as f64 / 2.0]),
        );
        cells.extend(t.r.ends.post);
        let l = &mut c.legs[li];
        l.level = level;
        l.cells = cells;
        if level > cap {
            level_penalty(c, li, c.p().level * (level - cap), level);
        }
    }
    false
}

/// 边缘的口往布局外延伸几格（同 shared.rs 的 RAY_OUT）
const RAY_OUT: f64 = 64.0;

/// portRays（shared.rs 的 port_rays）里一个口的那一行：往哪边、走到哪为止（往左含、往右不含）；接站的、接缝的口没有
fn port_ray(p: &Port, width: f64) -> Option<(f64, f64)> {
    if p.station.is_some() || p.seam == Some(true) {
        return None;
    }
    Some(if p.x <= (width - 1.0) / 2.0 {
        (-1.0, -RAY_OUT)
    } else {
        (1.0, width + RAY_OUT)
    })
}

// ---------------------------------------------------------------- estimateLegs

/// estimateLegs（route() 的一步，quick 模式）：高度分配只做「长的先排、第一层不冲突就放」的一遍。
/// 冲突按平面格子算（同 levels.rs 开头的规则）。排不进 maxLevel 层的按 level 计罚，两头的约束互相矛盾（必须比对方低又比对方高）
/// 时也按多占一层计罚，一段自己走回头路按无处可放计罚。搜索的全局阶段用它：比 liftLegs 省时间，判断基本一致
pub fn estimate_legs(c: &mut RouteCtx) {
    c.stage = Stage::Elevated;
    let opt = c.opt;
    let ml = opt.max_level.unwrap_or(0.0);
    let shapes = CellsFor::of(c);
    struct Path {
        li: usize,
        r: LegCells,
        /// 占的平面格（gk），先后同 JS 的 Set
        keys: Vec<i64>,
        /// 两头升降的地面格
        ends: HashSet<i64>,
        n: usize,
    }
    let mut paths: Vec<Path> = Vec::new();
    for li in 0..c.legs.len() {
        let l = &mut c.legs[li];
        l.cells = Vec::new();
        l.shadow = Vec::new();
        l.level = 0.0;
        if l.direct() {
            continue;
        }
        let r = shapes.cells_for(&c.legs[li], 1.0);
        if r.cells.is_empty() {
            continue;
        }
        let mut seen: HashSet<i64> = HashSet::default();
        let mut keys: Vec<i64> = Vec::new();
        let mut dup = false;
        for q in &r.cells {
            let k = gk(q[0], q[1]);
            if seen.insert(k) {
                keys.push(k);
            } else {
                dup = true;
            }
        }
        if dup {
            c.legs[li].broken = Some(true);
            route_penalty(c, li, None);
            continue;
        }
        let mut ends: HashSet<i64> = HashSet::default();
        let mut end_list: Vec<i64> = Vec::new();
        for e in [r.rise, r.drop].into_iter().flatten() {
            let k = gk(e[0], e[1]);
            if ends.insert(k) {
                end_list.push(k);
            }
        }
        for e in [r.pre, r.post].into_iter().flatten() {
            let k = gk(e[0], e[1]);
            if seen.insert(k) {
                keys.push(k);
            }
        }
        for k in end_list {
            if seen.insert(k) {
                keys.push(k);
            }
        }
        let n = r.cells.len();
        paths.push(Path {
            li,
            r,
            keys,
            ends,
            n,
        });
    }
    // 长的先排；每段取第一层满足约束的
    paths.sort_by_key(|p| std::cmp::Reverse(p.n));
    // 格上已放下的段：(层, 是不是它的升降叠)
    let mut at: HashMap<i64, Vec<(i64, bool)>> = HashMap::default();
    // 喷涂机空当的保护区：当成已经放着的「叠」，候选格头顶按 2 层、取料格邻格按 1 层算，别的段从上面过要更高
    let guards = spray_guards(&c.segments, Some(&c.legs), true);
    for (h, list) in [(2, &guards.guard2), (1, &guards.guard1)] {
        for &[x, y] in list {
            at.entry(gk(x, y)).or_default().push((h, true));
        }
    }
    // 带喷涂窗口的段：窗口候选格头顶两层、取料格候选两侧一层也不能有别的段（完整算法见 liftLegs 的 winFree）
    struct Win {
        head: Vec<i64>,
        side: Vec<i64>,
    }
    let win_of = |l: &Leg| -> Option<Win> {
        let seg = l.spray()?.seg as usize;
        let s = &c.segments[seg];
        let cells = spray_gap_cells(s);
        Some(Win {
            head: cells.iter().map(|&x| gk(x, s.y)).collect(),
            side: cells
                .iter()
                .take(2)
                .flat_map(|&x| [gk(x, s.y - 1.0), gk(x, s.y + 1.0)])
                .collect(),
        })
    };
    let win_blocked = |at: &HashMap<i64, Vec<(i64, bool)>>, w: &Win, l: i64| -> bool {
        for k in &w.head {
            for &(ol, end) in at.get(k).map(Vec::as_slice).unwrap_or(&[]) {
                if !end && (ol == l + 1 || ol == l + 2) {
                    return true;
                }
            }
        }
        for k in &w.side {
            for &(ol, end) in at.get(k).map(Vec::as_slice).unwrap_or(&[]) {
                if !end && ol == l + 1 {
                    return true;
                }
            }
        }
        false
    };
    let cap = ml;
    let mut penalties: Vec<(usize, f64, i64)> = Vec::new();
    for p in &paths {
        let mut used: HashSet<i64> = HashSet::default();
        let mut lo: i64 = 1;
        let mut hi: f64 = f64::INFINITY;
        for k in &p.keys {
            let Some(ls) = at.get(k) else {
                continue;
            };
            let my_end = p.ends.contains(k);
            for &(ol, end) in ls {
                if end {
                    lo = lo.max(ol + 1); // 从别人的叠上经过：要更高
                }
                if my_end {
                    hi = hi.min((ol - 1) as f64); // 别人从我的叠上经过：我要更低
                }
                if !end && !my_end {
                    used.insert(ol);
                }
            }
        }
        let w = win_of(&c.legs[p.li]);
        let mut l = lo;
        while used.contains(&l) || w.as_ref().is_some_and(|w| win_blocked(&at, w, l)) {
            l += 1;
        }
        let lf = l as f64;
        let mut over = jsmath::max(0.0, lf - cap);
        if lf > hi {
            over += 1.0; // 两头的约束矛盾：按多占一层计
        }
        let leg = &mut c.legs[p.li];
        leg.level = lf;
        leg.cells = p.r.cells.clone();
        realize_leg(leg, &p.r.ends());
        for k in &p.keys {
            at.entry(*k).or_default().push((l, p.ends.contains(k)));
        }
        if let Some(w) = &w {
            // 窗口的保护区当成已经放着的叠：头顶按 L+2 层、两侧按 L+1 层，后排的段从上面过要更高
            for k in &w.head {
                at.entry(*k).or_default().push((l + 2, true));
            }
            for k in &w.side {
                at.entry(*k).or_default().push((l + 1, true));
            }
        }
        if over != 0.0 {
            penalties.push((p.li, over, l));
        }
    }
    // 罚分照 JS 的先后（每段排完当场记；这里排的时候借着 c.segments，排完按同样的先后补上）
    for (li, over, l) in penalties {
        level_penalty(c, li, c.p().level * over, l as f64);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 最高层不同的图在同一个线程里轮着来（每格一个字、两个字来回换）：表不能越换越大，换了以后要清零、换新戳
    #[test]
    fn occ_does_not_grow_when_words_change() {
        let mut s = Scratch::default();
        s.occ_next(1000, 2);
        let n = s.occ.len();
        for i in 0..200 {
            let mw = 1 + i % 2;
            let st = s.occ_next(1000, mw);
            assert_eq!((s.occ.len(), s.occ_mw), (n, mw));
            assert!(st > 0 && s.occ.iter().all(|&x| x == 0));
            s.occ[i] = u64::from(st) << 32 | 1;
        }
        assert_eq!(s.occ_next(1000, 2), s.occ_st);
        s.occ_next(2000, 2);
        assert_eq!(s.occ.len(), 4000);
    }
}
