//! 路网统计（src/plan/layout/elevation.js 的 roadStats）：每段高架的竖直部分走在哪一类「路」上，写各段的 road，返回合计。
//! 只用于显示和统计；score.rs 的 score_layout 在两问提前拒绝都过了以后才算（被拒的评估不算），写进 c.roads。
//!
//! 和 JS 不一样的地方（结果一样）：JS 按线程复用一张按 (x, y) 编号的表数「每格叠了几条竖直高架」，表外的格退回按 gk 键的 Map；
//! 这里格子坐标都是整数、外框不太大时（route() 里总是这样）用一张按外框编号的表（RoadScratch 里留着反复用，按「第几次」打戳，
//! 不用每次清），不然用按 (x, y) 的哈希表。两边数出来一样；只有表外又落在 gk 撞号范围（y < -16 或 ≥ 4080）的格
//! JS 会把两格数成一格，那种格 route() 排不出来。
use crate::ctx::RouteCtx;
use model::golden::fast::HashMap;
use model::layout::{Leg, Road, Roads};

/// 格子坐标当哈希键：-0 和 +0 算一格（JS 的下标算出来一样）
fn coord_key(x: f64) -> u64 {
    (x + 0.0).to_bits()
}

/// 编号表最多几格（再大就用哈希表）
const MAX_TABLE: usize = 1 << 22;

/// 一格：哪一次 roadStats 写的（不是这一次的当没写过）、几条段的竖直部分经过、最后计入的段（下标 + 1，0 是没有）
#[derive(Clone, Copy, Default)]
struct Slot {
    stamp: u32,
    n: u32,
    last: u32,
}

/// roadStats 反复用的缓冲（route() 的 RouteScratch 里留一份）。结果和它以前装过什么无关
#[derive(Default)]
pub struct RoadScratch {
    stamp: u32,
    table: Vec<Slot>,
    vx: Vec<f64>,
}

/// 数格子的两种办法：按外框编号的表，或哈希表
enum Counter<'s> {
    Table {
        table: &'s mut [Slot],
        stamp: u32,
        x0: f64,
        y0: f64,
        w: usize,
    },
    Map(HashMap<(u64, u64), (f64, usize)>),
}

impl Counter<'_> {
    /// 第 li 段经过 (x, y)：同一段经过同一格只算一次。返回这一格现在叠了几条（这一段已经算过时 None）
    fn add(&mut self, x: f64, y: f64, li: usize) -> Option<f64> {
        match self {
            Counter::Table {
                table,
                stamp,
                x0,
                y0,
                w,
            } => {
                let i = (y - *y0) as usize * *w + (x - *x0) as usize;
                let e = &mut table[i];
                if e.stamp != *stamp {
                    *e = Slot {
                        stamp: *stamp,
                        n: 0,
                        last: 0,
                    };
                }
                let id = li as u32 + 1;
                if e.last == id {
                    return None;
                }
                e.n += 1;
                e.last = id;
                Some(e.n as f64)
            }
            Counter::Map(m) => {
                let e = m
                    .entry((coord_key(x), coord_key(y)))
                    .or_insert((0.0, usize::MAX));
                if e.1 == li {
                    return None;
                }
                e.0 += 1.0;
                e.1 = li;
                Some(e.0)
            }
        }
    }
}

/// Number.isInteger
fn is_int(x: f64) -> bool {
    x.is_finite() && x.trunc() == x
}

/// roadStats(c)：主干 = 物流站旁的走廊；外环 = 左右边缘；辅路 = 生产区内部的空列；本通道 = 没有竖直部分（只在通道上空跨过去）。
/// 有格子的段写 road（没有格子的段不动），maxStack 是同一格（不分层）上叠了几条段的竖直部分（同一段经过同一格只算一次）
pub fn road_stats(c: &mut RouteCtx) -> Roads {
    road_stats_in(&mut RoadScratch::default(), c)
}

/// 同 [`road_stats`]，缓冲借 sc 的
pub fn road_stats_in(sc: &mut RoadScratch, c: &mut RouteCtx) -> Roads {
    let at = RoadsAt::of(c);
    road_stats_legs(sc, &mut c.legs, &at)
}

/// roadStats 除了高架段还读的：主干走廊的列、物流站靠不靠左侧、左右边缘（c.corridor、c.side、c.xL、c.xR）
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct RoadsAt {
    pub corridor: f64,
    pub side: bool,
    pub x_l: f64,
    pub x_r: f64,
}

impl RoadsAt {
    pub fn of(c: &RouteCtx) -> Self {
        RoadsAt {
            corridor: c.corridor,
            side: c.side,
            x_l: c.x_l,
            x_r: c.x_r,
        }
    }
}

/// 同 [`road_stats_in`]，只是高架段和那几个数分开给（route_lite 拼布局时才算，那时 c 已经没了）
pub fn road_stats_legs(sc: &mut RoadScratch, legs: &mut [Leg], at: &RoadsAt) -> Roads {
    let RoadsAt {
        corridor,
        side,
        x_l,
        x_r,
    } = *at;
    let mut roads = Roads {
        trunk: 0.0,
        ring: 0.0,
        street: 0.0,
        local: 0.0,
        max_stack: 0.0,
    };
    // 所有格子的外框（坐标都是整数时按它编号）
    let (mut x0, mut y0, mut x1, mut y1) = (
        f64::INFINITY,
        f64::INFINITY,
        f64::NEG_INFINITY,
        f64::NEG_INFINITY,
    );
    let mut ints = true;
    for l in legs.iter() {
        for q in &l.cells {
            ints &= is_int(q[0]) && is_int(q[1]);
            x0 = x0.min(q[0]);
            x1 = x1.max(q[0]);
            y0 = y0.min(q[1]);
            y1 = y1.max(q[1]);
        }
    }
    let size = if ints && x0 <= x1 {
        let (w, h) = (x1 - x0 + 1.0, y1 - y0 + 1.0);
        (w * h <= MAX_TABLE as f64).then_some((w as usize, h as usize))
    } else {
        None
    };
    let mut counter = match size {
        Some((w, h)) => {
            if sc.table.len() < w * h {
                sc.table.resize(w * h, Slot::default());
            }
            // 打戳：转一圈回到 0 时整张清掉（0 是没写过）
            sc.stamp = sc.stamp.wrapping_add(1);
            if sc.stamp == 0 {
                sc.table.fill(Slot::default());
                sc.stamp = 1;
            }
            Counter::Table {
                table: &mut sc.table,
                stamp: sc.stamp,
                x0,
                y0,
                w,
            }
        }
        None => Counter::Map(HashMap::default()),
    };
    let mut max_stack = 0.0;
    let vx = &mut sc.vx;
    for (li, l) in legs.iter_mut().enumerate() {
        let cells = &l.cells;
        if cells.is_empty() {
            continue;
        }
        // 竖直走过的列（按 === 去重，按出现的先后）：同一列里 y 变了的那一步
        vx.clear();
        for i in 1..cells.len() {
            let (a, b) = (cells[i - 1], cells[i]);
            if a[0] != b[0] || a[1] == b[1] {
                continue;
            }
            let x = a[0];
            if !vx.contains(&x) {
                vx.push(x);
            }
        }
        let (mut trunk, mut ring, mut street) = (false, false, false);
        for &x in vx.iter() {
            if side && x == corridor {
                trunk = true;
            } else if x <= x_l || x >= x_r {
                ring = true;
            } else {
                street = true;
            }
        }
        let road = if trunk {
            Road::Trunk
        } else if ring {
            Road::Ring
        } else if street {
            Road::Street
        } else {
            Road::Local
        };
        l.road = Some(road);
        match road {
            Road::Trunk => roads.trunk += 1.0,
            Road::Ring => roads.ring += 1.0,
            Road::Street => roads.street += 1.0,
            Road::Local => roads.local += 1.0,
        }
        if vx.is_empty() {
            continue;
        }
        // 落在竖直列上的格逐个计数；同一段经过同一格只算一次
        for cl in cells {
            if !vx.contains(&cl[0]) {
                continue;
            }
            if let Some(n) = counter.add(cl[0], cl[1], li) {
                if n > max_stack {
                    max_stack = n;
                }
            }
        }
    }
    roads.max_stack = max_stack;
    roads
}
