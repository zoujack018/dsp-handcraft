//! 后处理重走（src/plan/reroute.js 的 rerouteBelts）：放供电之前把段间高架、站的接线拆了重走，增产剂带、喷涂机、集装机让开。
//!
//! 做法见 reroute.js 开头：每截在（格、高度档、朝向）上做 A*，长的先排，一截截拆了重走。这里逐项照它的先后算
//! （代价的加法顺序、堆的取舍一样，出堆次数对得上）。守门（rerouteWorse、beltStats）在驱动里。
use super::cells::{k2, k3, HashMap, HashSet};
use super::coaters::FAN_REACH;
use super::coords::crop_to_content;
use super::heap::Heap;
use super::power::place_power;
use super::stations::station_slots;
use crate::elevation::spray_guards;
use crate::power::{power_type, PowerOpts};
use crate::shared::port_rays;
use data::rules::station::STATION_PORTS;
use data::{power_cells, ItemId};
use model::golden::Value;
use model::ids::{ItemKey, RealItem};
use model::layout::{
    Cell, Chain, Cont, Io, Layout, LegKind, LegStation, Part, PowerReserve, RerouteStats, Side,
    Site, StationItem, StationPort, StationRole,
};
use model::options::{PowerKind, StationSlots};
use model::Graph;

/// 代价和开关（reroute.js 的 REROUTE；rerouteOptions 出来的一份，键都在）
#[derive(Clone, Debug, PartialEq)]
pub struct RerouteOpts {
    pub a: Vec<f64>,
    pub tau: f64,
    pub steep: f64,
    pub lift: f64,
    pub turn: f64,
    pub slope_turn: f64,
    pub over: f64,
    pub meet: f64,
    pub outer: f64,
    pub ring: f64,
    pub exit: f64,
    pub new_slot: f64,
    pub passes: f64,
    pub max_h: f64,
    pub budget: f64,
    pub pad: f64,
    pub resource: bool,
    pub flip: bool,
    pub power: bool,
    pub trim: bool,
    pub repair: bool,
    pub gate: bool,
}

impl RerouteOpts {
    pub fn from_value(v: &Value) -> Result<RerouteOpts, String> {
        let m = v.as_obj().ok_or("reroute 要是对象")?;
        // mode、tries 是驱动看的
        const KEYS: [&str; 24] = [
            "a",
            "tau",
            "steep",
            "lift",
            "turn",
            "slopeTurn",
            "over",
            "meet",
            "outer",
            "ring",
            "exit",
            "newSlot",
            "passes",
            "maxH",
            "budget",
            "pad",
            "resource",
            "flip",
            "power",
            "trim",
            "mode",
            "repair",
            "gate",
            "tries",
        ];
        if let Some(k) = m.keys().find(|k| !KEYS.contains(&k.as_str())) {
            return Err(format!("reroute 里不认识 {k}"));
        }
        let n = |k: &str| {
            m.get(k)
                .and_then(Value::as_num)
                .ok_or_else(|| format!("reroute.{k} 要是数"))
        };
        let b = |k: &str| {
            m.get(k)
                .and_then(Value::as_bool)
                .ok_or_else(|| format!("reroute.{k} 要是布尔"))
        };
        Ok(RerouteOpts {
            a: m.get("a")
                .and_then(Value::as_arr)
                .and_then(|a| a.iter().map(Value::as_num).collect())
                .ok_or("reroute.a 要是一串数")?,
            tau: n("tau")?,
            steep: n("steep")?,
            lift: n("lift")?,
            turn: n("turn")?,
            slope_turn: n("slopeTurn")?,
            over: n("over")?,
            meet: n("meet")?,
            outer: n("outer")?,
            ring: n("ring")?,
            exit: n("exit")?,
            new_slot: n("newSlot")?,
            passes: n("passes")?,
            max_h: n("maxH")?,
            budget: n("budget")?,
            pad: n("pad")?,
            resource: b("resource")?,
            flip: b("flip")?,
            power: b("power")?,
            trim: b("trim")?,
            repair: b("repair")?,
            gate: b("gate")?,
        })
    }
}

/// 堆按 f 排，f 一样时先出走得远的（g 大的）
const TIE: f64 = 1e-7;
const DX: [i32; 4] = [1, 0, -1, 0];
const DY: [i32; 4] = [0, 1, 0, -1];

/// 一格 [x, y, 高度档]：档 = 层 × 2
type Tile = [i32; 3];
type Xy = [i32; 2];
/// 占的 [格, 位]，拆的时候照着拆
type Marks = Vec<(u32, u32)>;

#[inline]
fn back(d: i32) -> i32 {
    (d + 2) & 3
}

/// 朝哪边（0 东 1 北 2 西 3 南），不动是 −1
fn dir_of(dx: i32, dy: i32) -> i32 {
    match (dx.signum(), dy.signum()) {
        (1, _) => 0,
        (_, 1) => 1,
        (-1, _) => 2,
        (_, -1) => 3,
        _ => -1,
    }
}

/// 朝 d 走（−1：还没定）到相对位置 (dx, dy) 至少拐几次弯
fn min_turns(d: i32, dx: i32, dy: i32) -> i32 {
    if dx == 0 && dy == 0 {
        return 0;
    }
    if d < 0 {
        return (dx != 0 && dy != 0) as i32;
    }
    let d = d as usize;
    let along = dx * DX[d] + dy * DY[d];
    let side = if DX[d] != 0 { dy } else { dx };
    match along.signum() {
        1 => (side != 0) as i32,
        0 => 1,
        _ => 2 + (side == 0) as i32,
    }
}

fn h2(z: f64) -> i32 {
    jsmath::round(z * 2.0) as i32
}

fn bits(lo: i32, hi: i32, hn: usize) -> u32 {
    (lo.max(0)..=hi.min(hn as i32 - 1)).fold(0, |m, h| m | 1 << h)
}

/// 空中各档里最便宜的代价：下标是空着的档（第 1..max_h 位），零号是 0
fn min_air_costs(max_h: usize, costs: &[f64]) -> Vec<f64> {
    let mut t = vec![0.0; 1 << (max_h + 1)];
    for m in (2..t.len()).step_by(2) {
        let c = costs[m.trailing_zeros() as usize];
        let rest = m & (m - 1);
        t[m] = if rest == 0 { c } else { c.min(t[rest]) };
    }
    t
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Kind {
    Link,
    Feed,
    Sink,
    EdgeIn,
    EdgeOut,
}

/// 要重走的一截
#[derive(Clone, Debug)]
struct Net {
    kind: Kind,
    leg: usize,
    port: Option<usize>,
    chain: usize,
    item: ItemKey,
    start: Xy,
    start_dir: i32,
    /// 只能直走出去（站口）
    straight: bool,
    port_cell: Option<Xy>,
    goal: Xy,
    /// 终点后面链接着往哪边走
    goal_out: i32,
    station: Option<LegStation>,
    /// 能翻的那一段
    flip_seg: Option<usize>,
    old: Vec<Tile>,
    route: Vec<Tile>,
    marks: Marks,
    /// 裁段以后的两头和站口
    from: (Xy, Xy, Option<Xy>),
    left: f64,
    cost: f64,
    dead: bool,
    flips: u32,
}

impl Net {
    fn full(&self, route: &[Tile]) -> Vec<Tile> {
        let mut t = Vec::with_capacity(route.len() + 2);
        t.push([self.start[0], self.start[1], 0]);
        t.extend_from_slice(route);
        t.push([self.goal[0], self.goal[1], 0]);
        t
    }
    /// 两头没变（换了站或口、翻过来的接不上原来的路）
    fn same_ends(&self) -> bool {
        self.start == self.from.0
            && self.goal == self.from.1
            && self.flips.is_multiple_of(2)
            && (self.kind != Kind::Feed || self.port_cell == self.from.2)
    }
    fn lifts(&self, route: &[Tile]) -> i32 {
        self.full(route)
            .windows(2)
            .filter(|w| w[0][0] == w[1][0] && w[0][1] == w[1][1] && w[0][2] != w[1][2])
            .count() as i32
    }
}

#[derive(Clone, Copy, Debug)]
struct PortAt {
    k: u32,
    slot: u32,
    cell: Xy,
}

#[derive(Clone, Copy, Debug)]
struct Start {
    c: usize,
    d: i32,
    straight: bool,
    g0: f64,
    port: Option<PortAt>,
}

#[derive(Clone, Copy, Debug)]
struct Goal {
    c: usize,
    at: Xy,
    /// 不能从哪个方向来
    bad: i32,
    out: i32,
    flip: bool,
    reached: u32,
}

/// 找到的路：两头之间的格子
struct Found {
    tiles: Vec<Tile>,
    start: Start,
    goal: Goal,
    cost: f64,
}

/// 一条边上的一条带：小格号那头的档、另一头的档、哪一截（−1 固定）、第几版
#[derive(Clone, Copy)]
struct Edge {
    next: u32,
    a: i32,
    b: i32,
    own: i32,
    ver: u32,
}

/// 网格、占用和 A* 的工作区
struct Board<'a> {
    o: &'a RerouteOpts,
    x0: i32,
    y0: i32,
    gw: i32,
    gh: i32,
    nc: usize,
    hn: usize,
    max_h: i32,
    d_max: i32,
    no_lift: bool,
    ah: Vec<f64>,
    step_cost: Vec<f64>,
    /// 新路不能用的档
    blk: Vec<u32>,
    /// 分拣器手臂底下的地面、半层
    arm: Vec<u32>,
    /// 已经有带子的档
    occ: Vec<u32>,
    outer: Vec<f64>,
    ring: Vec<f64>,
    dxo: Vec<i32>,
    dyo: Vec<i32>,
    exit_w: f64,
    exit_h: f64,
    eh: Vec<u32>,
    edges: Vec<Edge>,
    ver: Vec<u32>,
    // 自己这条链占的位、这一截原来走地面的格（戳）
    owns: Vec<u32>,
    ownb: Vec<u32>,
    own_stamp: u32,
    oldg: Vec<u32>,
    old_stamp: u32,
    goal_at: Vec<i32>,
    goals: Vec<Goal>,
    starts: Vec<Start>,
    air: u32,
    mina: Vec<f64>,
    // A*：状态 = ((格 × hn) + 档) × 4 + 朝向
    g: Vec<f64>,
    pr: Vec<i32>,
    st: Vec<u32>,
    cl: Vec<u32>,
    lf: Vec<bool>,
    stamp: u32,
    heap: Heap<u32>,
    // 启发值的地图：每格地面、空中两层
    md: Vec<f64>,
    ms: Vec<u32>,
    mc: Vec<u32>,
    want: Vec<u32>,
    mstamp: u32,
    mheap: Heap<u32>,
    front: f64,
    pops: f64,
    map_pops: f64,
}

impl Board<'_> {
    #[inline]
    fn inb(&self, x: i32, y: i32) -> bool {
        x >= self.x0 && y >= self.y0 && x < self.x0 + self.gw && y < self.y0 + self.gh
    }
    #[inline]
    fn cid(&self, x: i32, y: i32) -> usize {
        ((y - self.y0) * self.gw + (x - self.x0)) as usize
    }
    #[inline]
    fn xy(&self, c: usize) -> Xy {
        let c = c as i32;
        [c % self.gw + self.x0, c / self.gw + self.y0]
    }
    fn block(&mut self, x: i32, y: i32, m: u32) {
        if self.inb(x, y) {
            let c = self.cid(x, y);
            self.blk[c] |= m;
        }
    }
    #[inline]
    fn exit_cost(&self, c: usize, c2: usize) -> f64 {
        let dx = self.dxo[c2] - self.dxo[c];
        let dy = self.dyo[c2] - self.dyo[c];
        (if dx > 0 { dx as f64 * self.exit_w } else { 0.0 })
            + (if dy > 0 { dy as f64 * self.exit_h } else { 0.0 })
    }
    /// 相邻两格之间那条边的槽，和「第二格是小格号那头」
    #[inline]
    fn edge_slot(&self, c: usize, c2: usize) -> (usize, bool) {
        if c2 == c + 1 {
            (2 * c, false)
        } else if c2 + 1 == c {
            (2 * c2, true)
        } else if c2 == c + self.gw as usize {
            (2 * c + 1, false)
        } else {
            (2 * c2 + 1, true)
        }
    }
    fn put_edge(&mut self, c: usize, h: i32, c2: usize, h2: i32, own: i32) {
        let (slot, flip) = self.edge_slot(c, c2);
        self.edges.push(Edge {
            next: self.eh[slot],
            a: if flip { h2 } else { h },
            b: if flip { h } else { h2 },
            own,
            ver: if own >= 0 { self.ver[own as usize] } else { 0 },
        });
        self.eh[slot] = self.edges.len() as u32;
    }
    /// 从 h 走到相邻那格的 h2 时，同一条边上别的带子有没有和它上下对调的（没有是 true）
    #[inline]
    fn edge_fits(&self, head: u32, flip: bool, h: i32, h2: i32) -> bool {
        let mut e = head;
        while e != 0 {
            let q = &self.edges[e as usize - 1];
            e = q.next;
            if q.own >= 0 && q.ver != self.ver[q.own as usize] {
                continue;
            }
            let (a, b) = if flip { (q.b, q.a) } else { (q.a, q.b) };
            if (h - a) * (h2 - b) < 0 {
                return false;
            }
        }
        true
    }
    /// 一串格子记进占用（原地升降的中间几档也占），边记进边表。
    /// ends：头尾两格是固定格，它自己那一档已经按固定的记过，不记
    fn lay(&mut self, tiles: &[Tile], own: i32, ends: bool) -> Marks {
        let mut marks = Vec::new();
        for (k, &[x, y, h]) in tiles.iter().enumerate() {
            if !self.inb(x, y) {
                continue;
            }
            let c = self.cid(x, y);
            let mut m = if ends && (k == 0 || k + 1 == tiles.len()) {
                0
            } else {
                1 << h
            };
            let p = k.checked_sub(1).map(|j| tiles[j]);
            if let Some(p) = p.filter(|p| p[0] == x && p[1] == y && p[2] != h) {
                m |= bits(p[2].min(h) + 1, p[2].max(h) - 1, self.hn);
            }
            m &= !self.occ[c];
            if m != 0 {
                self.occ[c] |= m;
                marks.push((c as u32, m));
            }
            if let Some(p) = p.filter(|p| (p[0] != x || p[1] != y) && self.inb(p[0], p[1])) {
                self.put_edge(self.cid(p[0], p[1]), p[2], c, h, own);
            }
        }
        marks
    }
    fn unlay(&mut self, marks: &Marks) {
        for &(c, m) in marks {
            self.occ[c as usize] &= !m;
        }
    }
    fn mark_own<'m>(&mut self, marks: impl Iterator<Item = &'m Marks>) {
        self.own_stamp += 1;
        for &(c, m) in marks.flatten() {
            let c = c as usize;
            if self.owns[c] != self.own_stamp {
                self.owns[c] = self.own_stamp;
                self.ownb[c] = m;
            } else {
                self.ownb[c] |= m;
            }
        }
    }
    fn mark_old(&mut self, old: &[Tile]) {
        self.old_stamp += 1;
        for &[x, y, h] in old {
            if h == 0 && self.inb(x, y) {
                let c = self.cid(x, y);
                self.oldg[c] = self.old_stamp;
            }
        }
    }
    /// 这一格别的链占的档
    #[inline]
    fn others(&self, c: usize) -> u32 {
        if self.owns[c] == self.own_stamp {
            self.occ[c] & !self.ownb[c]
        } else {
            self.occ[c]
        }
    }
    /// 这一截现在不能用的档：原来就走在手臂底下的地面照旧能走
    #[inline]
    fn shut(&self, c: usize) -> u32 {
        let arm = if self.oldg[c] == self.old_stamp {
            self.arm[c] & !1
        } else {
            self.arm[c]
        };
        self.blk[c] | self.occ[c] | arm
    }

    fn add_goal(&mut self, [x, y]: Xy, bad: i32, out: i32, flip: bool) {
        if !self.inb(x, y) {
            return;
        }
        let c = self.cid(x, y);
        if self.goal_at[c] >= 0 {
            return;
        }
        self.goal_at[c] = self.goals.len() as i32;
        self.goals.push(Goal {
            c,
            at: [x, y],
            bad,
            out,
            flip,
            reached: 0,
        });
    }

    /// 启发值的地图：从终点倒着做一遍两层（地面 / 空中）的 Dijkstra。u：只要代价不超过它的路时，只算用得上的格
    fn build_map(&mut self, avoid: Option<&HashSet<u32>>, u: f64) -> u32 {
        self.mstamp += 1;
        let ms = self.mstamp;
        let tau = self.o.tau;
        self.mheap.clear();
        // 起点四周要定下来的格
        let mut pending = 0;
        for i in 0..self.starts.len() {
            let [x, y] = self.xy(self.starts[i].c);
            for d in 0..4 {
                let (nx, ny) = (x + DX[d], y + DY[d]);
                if !self.inb(nx, ny) {
                    continue;
                }
                let c = self.cid(nx, ny);
                if self.want[c] != ms {
                    self.want[c] = ms;
                    pending += 1;
                }
            }
        }
        for q in &self.goals {
            self.md[2 * q.c] = 0.0;
            self.ms[2 * q.c] = ms;
            self.mheap.push(0.0, 2 * q.c as u32);
        }
        let mut cap = f64::INFINITY;
        self.front = 0.0;
        let (over, meet) = (self.o.over, self.o.meet);
        let bound = u != f64::INFINITY;
        let gw = self.gw;
        let (mut bx0, mut bx1, mut by0, mut by1) = (i32::MAX, i32::MIN, i32::MAX, i32::MIN);
        for s in &self.starts {
            let (sx, sy) = (s.c as i32 % gw, s.c as i32 / gw);
            bx0 = bx0.min(sx);
            bx1 = bx1.max(sx);
            by0 = by0.min(sy);
            by1 = by1.max(sy);
        }
        while let Some((dv, v)) = self.mheap.pop() {
            let v = v as usize;
            if self.mc[v] == ms {
                continue;
            }
            self.mc[v] = ms;
            self.map_pops += 1.0;
            self.front = dv;
            if dv > if bound { u } else { cap } {
                break;
            }
            let c2 = v >> 1;
            let up = v & 1 == 1;
            if self.want[c2] == ms {
                self.want[c2] = 0;
                pending -= 1;
                if pending == 0 {
                    cap = dv + 24.0;
                }
            }
            // 走进 (c2, 这一层) 这一步的代价（不含换层）
            let oc = self.others(c2) != 0;
            let is_goal = self.goal_at[c2] >= 0 && !up;
            let edge = self.outer[c2] + self.ring[c2];
            let ov = if oc { over } else { 0.0 };
            let enter = if is_goal {
                1.0 + edge
            } else if !up {
                1.0 + edge + ov
            } else {
                let free = !(self.blk[c2] | self.occ[c2] | self.arm[c2]) & self.air;
                1.0 + self.mina[free as usize] + edge + ov
            };
            let meet_here = if !is_goal && oc { meet } else { 0.0 };
            let (x2, y2) = (c2 as i32 % gw, c2 as i32 / gw);
            // 照 reroute.js 的先后：西、东、南、北
            for (dx, dy) in [(-1, 0), (1, 0), (0, -1), (0, 1)] {
                let (cx, cy) = (x2 + dx, y2 + dy);
                if bound {
                    let far = (bx0 - cx).max(cx - bx1).max(0) as f64;
                    let high = (by0 - cy).max(cy - by1).max(0) as f64;
                    if dv + 1.0 + far + high > u {
                        continue;
                    }
                }
                if cx < 0 || cy < 0 || cx >= gw || cy >= self.gh {
                    continue;
                }
                let c = (cy * gw + cx) as usize;
                if avoid.is_some_and(|a| a.contains(&(c as u32))) {
                    continue;
                }
                let used = self.shut(c);
                let step = enter
                    + if meet_here != 0.0 && self.others(c) == 0 {
                        meet_here
                    } else {
                        0.0
                    }
                    + self.exit_cost(c, c2);
                for (to, free, same) in [
                    (2 * c, used & 1 == 0, !up),
                    (2 * c + 1, !used & self.air != 0, up),
                ] {
                    if !free || self.mc[to] == ms {
                        continue;
                    }
                    let nd = dv + step + if same { 0.0 } else { tau };
                    if self.ms[to] != ms || self.md[to] > nd {
                        self.ms[to] = ms;
                        self.md[to] = nd;
                        self.mheap.push(nd, to as u32);
                    }
                }
            }
        }
        // 都定了，或者只算了 u 以内的：没定的就是走不到（或用不上）
        if bound || (self.mheap.is_empty() && cap == f64::INFINITY) {
            self.front = f64::INFINITY;
        }
        ms
    }

    fn turns_to_goal(&self, x: i32, y: i32, d: i32) -> i32 {
        let mut t = 4;
        for q in &self.goals {
            t = t.min(min_turns(d, q.at[0] - x, q.at[1] - y));
            if t == 0 {
                break;
            }
        }
        t
    }

    #[inline]
    fn heur(&self, ms: u32, c: usize, h: i32, turns: i32) -> f64 {
        let u = 2 * c + (h > 0) as usize;
        let base = if self.mc[u] == ms {
            self.md[u]
        } else {
            self.front
        };
        if base == f64::INFINITY {
            return base;
        }
        base + if h > 0 {
            self.o.tau * (h - 1) as f64
        } else {
            0.0
        } + self.o.turn * turns as f64
    }

    /// 记下一个状态（不比记过的好就不记，返回 false）
    #[inline]
    fn better(&self, s: usize, ng: f64) -> bool {
        self.st[s] != self.stamp || self.g[s] > ng
    }
    #[inline]
    fn set(&mut self, s: usize, ng: f64, from: i32, lifted: bool) {
        self.st[s] = self.stamp;
        self.g[s] = ng;
        self.pr[s] = from;
        self.lf[s] = lifted;
    }

    /// 一截的 A*：starts 到 goals，走不通 None。left：还能出堆几次
    fn search(&mut self, left: &mut f64, avoid: Option<&HashSet<u32>>, u: f64) -> Option<Found> {
        self.stamp += 1;
        let st = self.stamp;
        self.heap.clear();
        let o = self.o;
        let ms = self.build_map(avoid, u);
        let hn = self.hn;
        let all = (1u32 << hn) - 1;
        for k in 0..self.starts.len() {
            let s0 = self.starts[k];
            let s = s0.c * hn * 4 + s0.d.max(0) as usize;
            if !self.better(s, s0.g0) {
                continue;
            }
            self.set(s, s0.g0, -1 - k as i32, false);
            self.heap.push(s0.g0, s as u32);
        }
        while let Some((_, s)) = self.heap.pop() {
            let s = s as usize;
            if self.cl[s] == st {
                continue;
            }
            self.cl[s] = st;
            self.pops += 1.0;
            if o.budget != 0.0 {
                *left -= 1.0;
                if *left < 0.0 {
                    return None;
                }
            }
            let d = (s & 3) as i32;
            let h = ((s >> 2) % hn) as i32;
            let c = (s >> 2) / hn;
            let g = self.g[s];
            let from = self.pr[s];
            if from >= 0 && h == 0 && self.goal_at[c] >= 0 {
                let q = self.goals[self.goal_at[c] as usize];
                if q.reached == st {
                    return Some(self.backtrack(s, q));
                }
            }
            let s0 = (from < 0).then(|| self.starts[(-1 - from) as usize]);
            let straight = s0.is_some_and(|q| q.straight);
            let d_free = s0.is_some_and(|q| q.d < 0); // 链头，没有来路：朝哪都行
            let [x, y] = self.xy(c);
            let oc_here = self.others(c) != 0;
            let (h_lo, h_hi) = ((h - self.d_max).max(0), (h + self.d_max).min(self.max_h));
            for nd in 0..4i32 {
                if (!d_free && nd == back(d)) || (straight && nd != d) {
                    continue;
                }
                let (nx, ny) = (x + DX[nd as usize], y + DY[nd as usize]);
                if !self.inb(nx, ny) {
                    continue;
                }
                let c2 = self.cid(nx, ny);
                let turned = !d_free && nd != d;
                let gi = self.goal_at[c2];
                // 地面终点照终点的规则进入，不看占没占
                let blocked = if avoid.is_some_and(|a| a.contains(&(c2 as u32))) {
                    all
                } else {
                    self.shut(c2)
                };
                if blocked == all && gi < 0 {
                    continue;
                }
                let occupied = self.others(c2) != 0;
                let over = if occupied {
                    o.over + if oc_here { 0.0 } else { o.meet }
                } else {
                    0.0
                };
                let (outside, ring) = (self.outer[c2], self.ring[c2]);
                let exit = self.exit_cost(c, c2);
                let turn_off = if turned { 3 } else { 0 };
                let (slot, flip) = self.edge_slot(c, c2);
                let head = self.eh[slot];
                let mut turns = -1;
                for h2 in h_lo..=h_hi {
                    let goal = gi >= 0 && h2 == 0;
                    if blocked & (1 << h2) != 0 && !goal {
                        continue;
                    }
                    let dh = (h2 - h).unsigned_abs() as usize;
                    let mut cost =
                        self.step_cost[6 * h2 as usize + dh + turn_off] + outside + ring + exit;
                    if goal {
                        self.enter_goal(s, gi as usize, nd, g + cost, [h, 0], (head, flip), false);
                        continue;
                    }
                    if occupied {
                        cost += over;
                    }
                    let s2 = (c2 * hn + h2 as usize) * 4 + nd as usize;
                    let ng = g + cost;
                    if !self.better(s2, ng) || !self.edge_fits(head, flip, h, h2) {
                        continue;
                    }
                    self.set(s2, ng, s as i32, false);
                    if turns < 0 {
                        turns = self.turns_to_goal(nx, ny, nd);
                    }
                    let f = ng + self.heur(ms, c2, h2, turns);
                    if f != f64::INFINITY {
                        self.heap.push(f - TIE * ng, s2 as u32);
                    }
                }
                // 原地竖直升降：在这一格一层层升（降），再直着走到下一格
                if self.no_lift || turned || d_free || straight {
                    continue;
                }
                let here = self.shut(c);
                for step in [2, -2] {
                    let mut extra = 0.0;
                    let mut hl = h + step;
                    while hl >= 0 && hl <= self.max_h {
                        // 只查新跨过的两档。下一格被挡时仍要累加升降代价
                        if here & (3 << if step > 0 { hl - 1 } else { hl }) != 0 {
                            break;
                        }
                        extra += 2.0 * o.tau + o.lift + 1.0 + self.ah[hl as usize];
                        let to = hl;
                        hl += step;
                        let goal = gi >= 0 && to == 0;
                        if blocked & (1 << to) != 0 && !goal {
                            continue;
                        }
                        let cost = 1.0 + self.ah[to as usize] + outside + ring + exit + extra;
                        if goal {
                            let e = (head, flip);
                            self.enter_goal(s, gi as usize, nd, g + cost, [0, 0], e, true);
                            continue;
                        }
                        let s2 = (c2 * hn + to as usize) * 4 + nd as usize;
                        let ng = g + cost + over;
                        if !self.better(s2, ng) || !self.edge_fits(head, flip, to, to) {
                            continue;
                        }
                        self.set(s2, ng, s as i32, true);
                        if turns < 0 {
                            turns = self.turns_to_goal(nx, ny, nd);
                        }
                        let f = ng + self.heur(ms, c2, to, turns);
                        if f != f64::INFINITY {
                            self.heap.push(f - TIE * ng, s2 as u32);
                        }
                    }
                }
            }
        }
        None
    }

    /// 走进地面终点：g 是算上这一步的代价，拐进终点那一格也算一次拐弯
    #[allow(clippy::too_many_arguments)]
    fn enter_goal(
        &mut self,
        s: usize,
        gi: usize,
        nd: i32,
        g: f64,
        [h, h2]: [i32; 2],
        (head, flip): (u32, bool),
        lifted: bool,
    ) {
        let q = self.goals[gi];
        if nd == q.bad || !self.edge_fits(head, flip, h, h2) {
            return;
        }
        let s2 = q.c * self.hn * 4 + nd as usize;
        let ng = g + if q.out >= 0 && nd != q.out {
            self.o.turn
        } else {
            0.0
        };
        if !self.better(s2, ng) {
            return;
        }
        self.set(s2, ng, s as i32, lifted);
        self.goals[gi].reached = self.stamp;
        self.heap.push(ng - TIE * ng, s2 as u32);
    }

    fn backtrack(&self, s: usize, goal: Goal) -> Found {
        let mut states = Vec::new();
        let mut cur = s as i32;
        while cur >= 0 {
            states.push(cur as usize);
            cur = self.pr[cur as usize];
        }
        let start = self.starts[(-1 - cur) as usize];
        states.reverse();
        let at = |s: usize| (self.xy((s >> 2) / self.hn), ((s >> 2) % self.hn) as i32);
        let mut tiles = Vec::new();
        for (k, w) in states.windows(2).enumerate() {
            let (a, ha) = at(w[0]);
            let (b, hb) = at(w[1]);
            if self.lf[w[1]] {
                let step = if hb > ha { 2 } else { -2 };
                let mut h = ha + step;
                while if step > 0 { h <= hb } else { h >= hb } {
                    tiles.push([a[0], a[1], h]);
                    h += step;
                }
            }
            if k + 2 < states.len() {
                tiles.push([b[0], b[1], hb]);
            }
        }
        Found {
            tiles,
            start,
            goal,
            cost: self.g[s],
        }
    }

    /// 路自己压到自己的格（同一格不连着走了两次，或者从两头的固定格上空又走过）
    fn dup_of(&self, r: &Found) -> Vec<u32> {
        let mut seen: HashSet<usize> = HashSet::default();
        seen.insert(r.start.c);
        let mut dup = Vec::new();
        let mut prev = r.start.c;
        for t in &r.tiles {
            let c = self.cid(t[0], t[1]);
            if c != prev && seen.contains(&c) {
                dup.push(c as u32);
            }
            seen.insert(c);
            prev = c;
        }
        if seen.contains(&r.goal.c) {
            dup.push(r.goal.c as u32);
        }
        dup
    }

    /// 这一截换成 route 在现在的占用里行不行：先把它自己拆掉，逐格按 search 的规矩查，查完照原样放回去
    fn fits(&mut self, n: &mut Net, id: usize, route: &[Tile]) -> bool {
        self.unlay(&n.marks);
        self.ver[id] += 1;
        self.mark_old(&n.old);
        let p = n.full(route);
        let ok = (1..p.len()).all(|k| {
            let ([ax, ay, ah], [x, y, h]) = (p[k - 1], p[k]);
            let c = self.cid(x, y);
            let same = ax == x && ay == y;
            let mut m = if k + 1 < p.len() { 1 << h } else { 0 };
            if same && ah != h {
                m |= bits(ah.min(h) + 1, ah.max(h) - 1, self.hn);
            }
            if self.shut(c) & m != 0 {
                return false;
            }
            if same {
                return true;
            }
            let (slot, flip) = self.edge_slot(self.cid(ax, ay), c);
            self.edge_fits(self.eh[slot], flip, ah, h)
        });
        n.marks = self.lay(&n.full(&n.route), id as i32, true);
        ok
    }

    fn relay(&mut self, n: &mut Net, id: usize, route: Vec<Tile>) {
        self.unlay(&n.marks);
        self.ver[id] += 1;
        n.route = route;
        n.marks = self.lay(&n.full(&n.route), id as i32, true);
    }
}

// —— 相遇的账 ——

/// 相遇的账（reroute.js 的 meetLedger）：每条带各格走过几次、每格有哪几条带。一对带共用的格按相邻连成几处就是几次相遇
pub struct Ledger {
    kw: i32,
    cnt: Vec<HashMap<i32, i32>>,
    at: HashMap<i32, Vec<u32>>,
    pub bad: bool,
}

type Pairs = HashMap<(u32, u32), i32>;

fn pair(a: u32, b: u32) -> (u32, u32) {
    (a.min(b), a.max(b))
}

impl Ledger {
    pub fn new(runs: usize, kw: i32) -> Ledger {
        Ledger {
            kw,
            cnt: vec![HashMap::default(); runs],
            at: HashMap::default(),
            bad: false,
        }
    }
    /// 第 r 条带在格 k 多走 d 次（负的是少走）；次数成了负的记 bad
    pub fn put(&mut self, r: u32, k: i32, d: i32) {
        if k < 0 {
            return;
        }
        let m = &mut self.cnt[r as usize];
        let v = m.get(&k).copied().unwrap_or(0) + d;
        if v < 0 {
            self.bad = true;
            return;
        }
        if v > 0 {
            m.insert(k, v);
        } else {
            m.remove(&k);
        }
        if d > 0 && v == 1 {
            self.at.entry(k).or_default().push(r);
        } else if d < 0 && v == 0 {
            if let Some(l) = self.at.get_mut(&k) {
                l.retain(|&x| x != r);
                if l.is_empty() {
                    self.at.remove(&k);
                }
            }
        }
    }
    /// 一组格按相邻连成几处
    fn comps(&self, keys: &[i32]) -> i32 {
        let mut left: HashSet<i32> = keys.iter().copied().collect();
        let mut m = 0;
        let mut q = Vec::new();
        for &k0 in keys {
            if !left.remove(&k0) {
                continue;
            }
            m += 1;
            q.push(k0);
            while let Some(k) = q.pop() {
                for k2 in [k + 1, k - 1, k + self.kw, k - self.kw] {
                    if left.remove(&k2) {
                        q.push(k2);
                    }
                }
            }
        }
        m
    }
    fn pairs(&self) -> Pairs {
        let mut lists: HashMap<(u32, u32), Vec<i32>> = HashMap::default();
        for (&k, rs) in &self.at {
            for (i, &a) in rs.iter().enumerate() {
                for &b in &rs[i + 1..] {
                    lists.entry(pair(a, b)).or_default().push(k);
                }
            }
        }
        lists.iter().map(|(&p, l)| (p, self.comps(l))).collect()
    }
    /// 第 r 条带少走 del、多走 add 以后全图相遇变多少，和变了的那几对（另一条带, 新的相遇）。账不动
    fn swap(&self, pm: &Pairs, r: u32, del: &[i32], add: &[i32]) -> (i32, Vec<(u32, i32)>) {
        let mut a = self.cnt[r as usize].clone();
        for (ks, d) in [(del, -1), (add, 1)] {
            for &k in ks {
                let v = a.get(&k).copied().unwrap_or(0) + d;
                if v > 0 {
                    a.insert(k, v);
                } else {
                    a.remove(&k);
                }
            }
        }
        let mut near: Vec<u32> = del
            .iter()
            .chain(add)
            .filter_map(|k| self.at.get(k))
            .flatten()
            .copied()
            .filter(|&s| s != r)
            .collect();
        near.sort_unstable();
        near.dedup();
        let mut d = 0;
        let mut after = Vec::with_capacity(near.len());
        for s in near {
            let b = &self.cnt[s as usize];
            let (small, big) = if a.len() <= b.len() { (&a, b) } else { (b, &a) };
            let keys: Vec<i32> = small
                .keys()
                .copied()
                .filter(|k| big.contains_key(k))
                .collect();
            let v = self.comps(&keys);
            after.push((s, v));
            d += v - pm.get(&pair(r, s)).copied().unwrap_or(0);
        }
        (d, after)
    }
    /// 照 swap 的结果改账和 pm
    fn commit(&mut self, pm: &mut Pairs, r: u32, del: &[i32], add: &[i32], after: &[(u32, i32)]) {
        for &k in del {
            self.put(r, k, -1);
        }
        for &k in add {
            self.put(r, k, 1);
        }
        for &(s, v) in after {
            if v != 0 {
                pm.insert(pair(r, s), v);
            } else {
                pm.remove(&pair(r, s));
            }
        }
    }
}

/// 进门时的账，和现在的
struct Tally {
    led: Ledger,
    /// 第几条链的主链是第几条带
    run: Vec<u32>,
    /// 网格的左下角和大小
    frame: [i32; 4],
    pm0: Pairs,
    meet0: i32,
}

impl Tally {
    /// 格的编号：左右各多留一列，±1 不会绕到别的行。不在网格里的（不会）记 bad
    fn key(&mut self, x: i32, y: i32) -> i32 {
        let [x0, y0, w, h] = self.frame;
        if x >= x0 && y >= y0 && x < x0 + w && y < y0 + h {
            return (y - y0 + 1) * (w + 2) + (x - x0 + 1);
        }
        self.led.bad = true;
        -1
    }
    fn keys(&mut self, t: &[Tile]) -> Vec<i32> {
        t.iter().map(|t| self.key(t[0], t[1])).collect()
    }
    fn put(&mut self, r: u32, x: i32, y: i32, d: i32) {
        let k = self.key(x, y);
        self.led.put(r, k, d);
    }
}

/// 每条链按流向的格子，和每一截占第几到第几格（chainSpans）
fn chain_spans(l: &Layout, ch: &Chain) -> (Vec<Cell>, Vec<(Part, usize, usize)>) {
    let mut main: Vec<Cell> = Vec::new();
    let mut spans = Vec::new();
    let run = |main: &mut Vec<Cell>, a: f64, b: f64, y: f64| {
        let step = if a <= b { 1.0 } else { -1.0 };
        let mut x = a;
        while if step > 0.0 { x <= b } else { x >= b } {
            main.push([x, y, 0.0]);
            x += step;
        }
    };
    for part in &ch.parts {
        let i = main.len();
        match *part {
            Part::Gap(k) => {
                let g = &l.lab_gaps.as_ref().expect("链里有研究站夹带")[k as usize];
                let mut y = g.y0;
                while y <= g.y1 {
                    main.push([g.x, y, 0.0]);
                    y += 1.0;
                }
            }
            Part::Leg(k) => {
                let leg = &l.legs[k as usize];
                // 通到线边的口停在高处
                let port = !leg.direct() && !super::has_seam(leg);
                match &leg.kind {
                    LegKind::In(q) => {
                        main.extend(q.stub.iter().flatten());
                        main.extend(q.pre.iter().flatten());
                        if port {
                            main.push([q.edge, q.py, 0.0]);
                        }
                        main.extend(&leg.cells);
                    }
                    LegKind::Out(q) => {
                        main.extend(&leg.cells);
                        if port {
                            main.push([q.edge, q.py, 0.0]);
                        }
                        main.extend(q.stub.iter().flatten().rev());
                    }
                    LegKind::Link(_) => main.extend(&leg.cells),
                }
            }
            Part::Seg(k) => {
                let s = &l.segments[k as usize];
                match (s.split, s.cont) {
                    (None, _) if s.dir > 0.0 => run(&mut main, s.a, s.b, s.y),
                    (None, _) => run(&mut main, s.b, s.a, s.y),
                    (Some(p), Some(Cont::L)) if p > s.a => run(&mut main, p - 1.0, s.a, s.y),
                    (Some(p), Some(Cont::R)) => run(&mut main, p, s.b, s.y),
                    _ => {}
                }
            }
        }
        spans.push((*part, i, main.len()));
    }
    (main, spans)
}

fn xy(c: &Cell) -> Xy {
    [c[0] as i32, c[1] as i32]
}
fn tile(c: &Cell) -> Tile {
    [c[0] as i32, c[1] as i32, h2(c[2])]
}

/// tiles[k] 之前最后一个不在同一格的到 tiles[k] 往哪走
fn dir_into(t: &[Cell], k: usize) -> i32 {
    let b = xy(&t[k]);
    t[..k]
        .iter()
        .rev()
        .map(xy)
        .find(|a| *a != b)
        .map_or(-1, |a| dir_of(b[0] - a[0], b[1] - a[1]))
}
/// tiles[k] 到它之后第一个不在同一格的往哪走
fn dir_out(t: &[Cell], k: usize) -> i32 {
    let a = xy(&t[k]);
    t[k + 1..]
        .iter()
        .map(xy)
        .find(|b| *b != a)
        .map_or(-1, |b| dir_of(b[0] - a[0], b[1] - a[1]))
}

/// 要重走的截，和固定不动的带子（每条一串格子、是第几条链；增产剂带排在物品链后面）
struct Split {
    nets: Vec<Net>,
    fixed: Vec<(usize, Vec<Tile>)>,
    /// 每条链的主链和劈开的几半（记相遇的账用）
    chains: Vec<(Vec<Cell>, Vec<Vec<Cell>>)>,
}

/// 「一、要重走的截」。trim 开着时段两头超出首尾分拣器的几格并进相邻那截，段跟着裁（直接改 l）
fn split_nets(l: &mut Layout, o: &RerouteOpts) -> Split {
    let edge_stations = l.station_mode.as_deref() == Some("edge");
    let mut port_of: HashMap<u32, usize> = HashMap::default();
    for (i, p) in l.ports.iter().enumerate() {
        if let Some(k) = p.leg {
            port_of.insert(k, i);
        }
    }
    // 每段被分拣器接的列
    let mut taps: Vec<HashSet<i64>> = vec![HashSet::default(); l.segments.len()];
    for s in &l.sorter_list {
        if let Some(k) = s.seg_id {
            taps[k as usize].insert(k2(s.col, 0.0));
        }
    }
    // 集装机、喷涂机那几格不动：哪截带子经过它们就整截不重走，段也不裁到它们；喷涂机所在的链也不翻
    let mut pin: HashSet<i64> = HashSet::default();
    for p in l.pilers.iter().flatten() {
        for k in [-1.0, 0.0, 1.0] {
            pin.insert(k3(p.x + k * p.dx, p.y + k * p.dy, 0.0));
        }
    }
    let mut coated: HashSet<u32> = HashSet::default();
    for c in l.coaters.iter().flatten() {
        coated.insert(c.chain);
        let (dx, dy) = (jsmath::sign(c.x - c.ix), jsmath::sign(c.y - c.iy));
        for k in -2..=2 {
            let k = k as f64;
            pin.insert(k3(c.x + k * dx, c.y + k * dy, c.z));
        }
    }
    let pinned = |t: &[Cell]| t.iter().any(|t| pin.contains(&k3(t[0], t[1], t[2])));
    let all: Vec<_> = l
        .chains
        .iter()
        .map(|ch| {
            let (main, spans) = chain_spans(l, ch);
            (main, spans, l.chain_tiles(ch).extra)
        })
        .collect();
    let mut nets = Vec::new();
    let mut fixed = Vec::new();
    let mut chains = Vec::new();
    for (ci, (main, spans, extra)) in all.into_iter().enumerate() {
        let mut keep = vec![true; main.len()];
        let parts = l.chains[ci].parts.clone();
        let item = l.chains[ci].item_id;
        for (si, &(part, i, j)) in spans.iter().enumerate() {
            let Part::Leg(li) = part else { continue };
            let leg = &l.legs[li as usize];
            let bus = matches!(&leg.kind, LegKind::In(k) if k.bus.is_some());
            let pre = matches!(&leg.kind, LegKind::In(k) if k.pre.is_some());
            let stub = leg.stub().is_some();
            if leg.broken == Some(true)
                || leg.spray().is_some()
                || pre
                || leg.gap().is_some()
                || super::has_seam(leg)
                || (bus && !stub)
                || (stub && !edge_stations)
            {
                continue;
            }
            let port = port_of.get(&li).copied();
            let ray = match port {
                Some(p) if l.ports[p].x <= (l.width - 1.0) / 2.0 => -1,
                _ => 1,
            };
            // 起点、终点是 main 的第几格，原来的格子是哪几格，站口是第几格；0..n 里要留着的
            let (kind, s, g, body, pc) = match (&leg.kind, stub) {
                (LegKind::Link(_), _) => {
                    if i < 1 || j >= main.len() {
                        continue;
                    }
                    (Kind::Link, i - 1, j, i..j, None)
                }
                (LegKind::In(_), true) => {
                    if j >= main.len() || j - i < 2 {
                        continue;
                    }
                    (Kind::Feed, i + 1, j, i + 2..j, Some(i))
                }
                (LegKind::Out(_), true) => {
                    if i < 1 || j - i < 2 {
                        continue;
                    }
                    (Kind::Sink, i - 1, j - 2, i..j - 2, Some(j - 1))
                }
                (LegKind::In(_), false) => {
                    if leg.direct() || j >= main.len() {
                        continue;
                    }
                    (Kind::EdgeIn, i, j, i + 1..j, None)
                }
                (LegKind::Out(_), false) => {
                    if leg.direct() || i < 1 {
                        continue;
                    }
                    (Kind::EdgeOut, i - 1, j - 1, i..j - 1, None)
                }
            };
            if pinned(&main[body.clone()]) {
                continue;
            }
            // 能翻：只有一段、不喷涂、不劈开、段上全是取料口
            let flip_seg = match parts.as_slice() {
                [_, Part::Seg(q)] if kind == Kind::Feed => Some(*q as usize).filter(|&q| {
                    let sg = &l.segments[q];
                    sg.spray_gap.is_none()
                        && sg.split.is_none()
                        && sg.taps.iter().all(|t| t.io == Io::In)
                        && !coated.contains(&(ci as u32))
                }),
                _ => None,
            };
            let (mut s, mut g, mut body) = (s, g, body);
            let (mut start_dir, mut goal_out) = match kind {
                Kind::EdgeIn => (dir_of(-ray, 0), dir_out(&main, g)),
                Kind::EdgeOut => (dir_into(&main, s), dir_of(ray, 0)),
                _ => (dir_into(&main, s), dir_out(&main, g)),
            };
            let station = leg.station().cloned();
            let trimmable = |l: &Layout, at: Option<&(Part, usize, usize)>| match at {
                Some(&(Part::Seg(q), a, b)) => {
                    let sg = &l.segments[q as usize];
                    (sg.split.is_none()
                        && sg.spray_gap.is_none()
                        && (sg.dir == 1.0 || sg.dir == -1.0)
                        && !taps[q as usize].is_empty())
                    .then_some((q as usize, a, b))
                }
                _ => None,
            };
            if o.trim {
                let has = |q: usize, k: usize| taps[q].contains(&k2(main[k][0], 0.0));
                // 起点那头：最后一根分拣器之后多出来的几格并进这一截
                let prev = si.checked_sub(1).map(|p| &spans[p]);
                if let Some((q, a, b)) = trimmable(l, prev)
                    .filter(|_| matches!(kind, Kind::Link | Kind::Sink | Kind::EdgeOut))
                {
                    let mut k = b - 1;
                    while k > a && !has(q, k) {
                        k -= 1;
                    }
                    if has(q, k) && k < b - 1 && !pinned(&main[k + 1..b]) {
                        keep[k + 1..b].fill(false);
                        body.start = k + 1;
                        s = k;
                        start_dir = dir_into(&main, k);
                        let sg = &mut l.segments[q];
                        let x = main[k][0];
                        if sg.dir > 0.0 {
                            sg.b = x;
                        } else {
                            sg.a = x;
                        }
                        sg.exit_x = Some(x);
                    }
                }
                // 终点那头：第一根分拣器之前多出来的几格并进来
                if let Some((q, a, b)) = trimmable(l, spans.get(si + 1))
                    .filter(|_| matches!(kind, Kind::Link | Kind::Feed | Kind::EdgeIn))
                {
                    let mut k = a;
                    while k + 1 < b && !has(q, k) {
                        k += 1;
                    }
                    if has(q, k) && k > a && !pinned(&main[a..k]) {
                        keep[a..k].fill(false);
                        body.end = k;
                        g = k;
                        goal_out = dir_out(&main, k);
                        let sg = &mut l.segments[q];
                        let x = main[k][0];
                        if sg.dir > 0.0 {
                            sg.a = x;
                        } else {
                            sg.b = x;
                        }
                        sg.entry_x = Some(x);
                    }
                }
            }
            // 两头的固定格（站口、站身边那格、出入口格）照旧算固定
            for k in i..j {
                keep[k] = k == s || k == g || Some(k) == pc;
            }
            let (start, goal, port_cell) = (xy(&main[s]), xy(&main[g]), pc.map(|k| xy(&main[k])));
            nets.push(Net {
                kind,
                leg: li as usize,
                port,
                chain: ci,
                item,
                start,
                start_dir,
                straight: kind == Kind::Feed,
                port_cell,
                goal,
                goal_out,
                station: station.filter(|_| pc.is_some()),
                flip_seg,
                old: main[body].iter().map(tile).collect(),
                route: Vec::new(),
                marks: Vec::new(),
                from: (start, goal, port_cell),
                left: 0.0,
                cost: f64::INFINITY,
                dead: false,
                flips: 0,
            });
        }
        // 固定的那几格按原来的顺序分成几串（相邻的才连着，算边用）
        let mut run: Vec<Tile> = Vec::new();
        for (k, c) in main.iter().enumerate() {
            if keep[k] {
                run.push(tile(c));
            } else if !run.is_empty() {
                fixed.push((ci, std::mem::take(&mut run)));
            }
        }
        if !run.is_empty() {
            fixed.push((ci, run));
        }
        for t in &extra {
            fixed.push((ci, t.iter().map(tile).collect()));
        }
        chains.push((main, extra));
    }
    let n = l.chains.len();
    // 替过线的段头占住的格（ways.rs）：算在头一条链名下，只为不让别的带走
    for c in l.way_out.iter().flatten() {
        fixed.push((0, vec![tile(c)]));
    }
    for (k, pl) in l.pro_lines.iter().flatten().enumerate() {
        fixed.push((n + k, pl.cells.iter().map(tile).collect()));
        // 分出这条带的四向分流器：十字碰得着的格（第 0~1.5 层），别的带不许走（game-rules 第 66 条）
        if let Some([x, y]) = pl.fan {
            for [dx, dy] in FAN_REACH {
                for z in [0.0, 0.5, 1.0, 1.5] {
                    fixed.push((n + k, vec![tile(&[x + dx, y + dy, z])]));
                }
            }
        }
    }
    Split {
        nets,
        fixed,
        chains,
    }
}

/// 外框：逐格撑大
#[derive(Clone, Copy)]
struct Hull([i32; 4]);

impl Hull {
    fn inc(&mut self, x: i32, y: i32) {
        let [x0, x1, y0, y1] = &mut self.0;
        *x0 = (*x0).min(x);
        *x1 = (*x1).max(x);
        *y0 = (*y0).min(y);
        *y1 = (*y1).max(y);
    }
    fn has(&self, x: i32, y: i32) -> bool {
        let [x0, x1, y0, y1] = self.0;
        x >= x0 && x <= x1 && y >= y0 && y <= y1
    }
}

/// 每台工厂的本体：[x0, x1, y0, y1]（含两头）
fn bodies(graph: &Graph, l: &Layout) -> Vec<[i32; 4]> {
    let mut out = Vec::new();
    for p in l.pos.values() {
        let g = graph.group(p.g);
        let hw = (g.body_width - 1.0) / 2.0;
        let cy = l.row_cy[p.row as usize];
        for &cx in &p.centers {
            out.push([
                (cx - hw).ceil() as i32,
                (cx + hw).floor() as i32,
                (cy - g.body_below) as i32,
                (cy + g.body_above) as i32,
            ]);
        }
    }
    out
}

/// 「二、网格」和「三、占用和边」里不随重走变的那些
#[allow(clippy::too_many_arguments)]
fn board<'a>(
    graph: &Graph,
    l: &Layout,
    o: &'a RerouteOpts,
    split: &Split,
    power: Option<PowerKind>,
    po: &PowerOpts,
    held: &[[f64; 2]],
) -> Board<'a> {
    let no_lift = l.no_lift == Some(true);
    let d_max = if no_lift { 1 } else { 2 };
    // 接卫星配电站时新路不上 4 层以上：顶盘供电放好以前不知道在哪
    let max_h = (o.max_h as i32).min(if power == Some(PowerKind::Substation) {
        8
    } else {
        14
    });
    let bodies = bodies(graph, l);
    let mut hull = Hull([i32::MAX, i32::MIN, i32::MAX, i32::MIN]);
    for &[x0, x1, y0, y1] in &bodies {
        hull.inc(x0, y0);
        hull.inc(x1, y1);
    }
    for st in &l.stations {
        let (x, y) = (st.x as i32, st.y as i32);
        hull.inc(x - 3, y - 3);
        hull.inc(x + 3, y + 3);
    }
    for t in split.fixed.iter().flat_map(|f| &f.1) {
        hull.inc(t[0], t[1]);
    }
    let core = hull; // 固定的东西围成的框
    for t in split.nets.iter().flat_map(|n| &n.old) {
        hull.inc(t[0], t[1]);
    }
    let [fx0, fx1, fy0, fy1] = hull.0; // 走出去要撑大的那个框
    let (w0, h0) = (l.width as i32, l.height as i32);
    let pad = |lim: Option<f64>, now: i32| match lim.filter(|&v| v != 0.0) {
        Some(v) => ((v - now as f64) / 2.0).floor().max(0.0) as i32,
        None => o.pad as i32,
    };
    let pad_x = pad(po.max_width, w0.max(fx1 - fx0 + 1));
    let pad_y = pad(po.max_height, h0.max(fy1 - fy0 + 1));
    let (x0, y0) = (fx0.min(0) - pad_x, fy0.min(0) - pad_y);
    let gw = fx1.max(w0 - 1) + pad_x - x0 + 1;
    let gh = fy1.max(h0 - 1) + pad_y - y0 + 1;
    let nc = (gw * gh) as usize;
    let top = split
        .nets
        .iter()
        .flat_map(|n| &n.old)
        .chain(split.fixed.iter().flat_map(|f| &f.1))
        .map(|t| t[2])
        .fold(0, i32::max);
    let hn = (o.max_h as i32 + 1).max(1 + top) as usize;
    let all = (1u32 << hn) - 1;
    let ah: Vec<f64> = (0..hn)
        .map(|h| {
            let n = o.a.len();
            o.a.get(h)
                .copied()
                .unwrap_or_else(|| o.a[n - 1] + 2.0 * (h - n + 1) as f64)
        })
        .collect();
    let mut step_cost = vec![0.0; hn * 6];
    for h in 0..=max_h as usize {
        for dh in 0..=d_max as usize {
            let base = 1.0 + ah[h] + o.tau * dh as f64 + if dh == 2 { o.steep } else { 0.0 };
            step_cost[6 * h + dh] = base;
            step_cost[6 * h + dh + 3] = base + o.turn + if dh > 0 { o.slope_turn } else { 0.0 };
        }
    }
    let ns = nc * hn * 4;
    let air = bits(1, max_h, hn);
    let mut b = Board {
        o,
        x0,
        y0,
        gw,
        gh,
        nc,
        hn,
        max_h,
        d_max,
        no_lift,
        mina: min_air_costs(max_h as usize, &ah),
        ah,
        step_cost,
        blk: vec![0; nc],
        arm: vec![0; nc],
        occ: vec![0; nc],
        outer: vec![0.0; nc],
        ring: vec![0.0; nc],
        dxo: vec![0; nc],
        dyo: vec![0; nc],
        exit_w: o.exit * (fy1 - fy0 + 1) as f64,
        exit_h: o.exit * (fx1 - fx0 + 1) as f64,
        eh: vec![0; 2 * nc],
        edges: Vec::with_capacity(1024),
        ver: vec![0; split.nets.len()],
        owns: vec![0; nc],
        ownb: vec![0; nc],
        own_stamp: 0,
        oldg: vec![0; nc],
        old_stamp: 0,
        goal_at: vec![-1; nc],
        goals: Vec::new(),
        starts: Vec::new(),
        air,
        g: vec![0.0; ns],
        pr: vec![0; ns],
        st: vec![0; ns],
        cl: vec![0; ns],
        lf: vec![false; ns],
        stamp: 0,
        heap: Heap::default(),
        md: vec![0.0; 2 * nc],
        ms: vec![0; 2 * nc],
        mc: vec![0; 2 * nc],
        want: vec![0; nc],
        mstamp: 0,
        mheap: Heap::default(),
        front: 0.0,
        pops: 0.0,
        map_pops: 0.0,
    };
    for c in 0..b.nc {
        let [x, y] = b.xy(c);
        if !hull.has(x, y) {
            b.outer[c] = o.outer;
        } else if !core.has(x, y) && (x == fx0 || x == fx1 || y == fy0 || y == fy1) {
            b.ring[c] = o.ring;
        }
        b.dxo[c] = (fx0 - x).max(x - fx1).max(0);
        b.dyo[c] = (fy0 - y).max(y - fy1).max(0);
    }
    // 挡路：工厂、物流站（所有高度）
    for &[bx0, bx1, by0, by1] in &bodies {
        for x in bx0..=bx1 {
            for y in by0..=by1 {
                b.block(x, y, all);
            }
        }
    }
    for st in &l.stations {
        for dx in -3..=3 {
            for dy in -3..=3 {
                b.block(st.x as i32 + dx, st.y as i32 + dy, all);
            }
        }
    }
    // 分拣器：手臂那几格的地面和半层，接的那格的半层
    for s in &l.sorter_list {
        let p = &l.pos[&s.bid];
        let g = graph.group(p.g);
        let cy = l.row_cy[p.row as usize];
        let edge = match s.side {
            Side::Top => cy + g.edge_above,
            Side::Bottom => cy - g.edge_below,
        };
        let belt = l.segments[s.seg_id.expect("分拣器要有段") as usize].y;
        let col = s.col as i32;
        let mut y = edge.min(belt) + 1.0;
        while y < edge.max(belt) {
            if b.inb(col, y as i32) {
                let c = b.cid(col, y as i32);
                b.arm[c] |= 0b11;
            }
            y += 1.0;
        }
        b.block(col, belt as i32, 0b10);
    }
    for g in l.lab_gaps.iter().flatten() {
        for t in &g.taps {
            b.block(g.x as i32, t.y as i32, 0b10);
        }
    }
    // 喷涂空当的保护区：候选格到 2.5 层、取料格两侧的地面到 1.5 层；高架上的窗口按那一层上下各半层
    let gd = spray_guards(&l.segments, Some(&l.legs), false);
    for c in &gd.guard2 {
        b.block(c[0] as i32, c[1] as i32, bits(0, 5, hn));
    }
    for c in &gd.guard1 {
        b.block(c[0] as i32, c[1] as i32, bits(0, 3, hn));
    }
    for c in &gd.guard_z {
        let z = h2(c[2]);
        b.block(c[0] as i32, c[1] as i32, bits(z - 1, z + 1, hn));
    }
    // 边缘出入口往外那一行的地面
    for c in port_rays(&l.ports, l.width) {
        b.block(c[0] as i32, c[1] as i32, 1);
    }
    // 喷涂机、自动集装机：机身那几格新路不走
    for c in l.coaters.iter().flatten() {
        let (dx, dy) = (jsmath::sign(c.x - c.ix), jsmath::sign(c.y - c.iy));
        let z = h2(c.z);
        for k in [-1.0, 0.0, 1.0] {
            let (x, y) = (c.x + k * dx, c.y + k * dy);
            b.block(x as i32, y as i32, bits(z, z + 5, hn));
        }
    }
    for p in l.pilers.iter().flatten() {
        for k in [-1.0, 0.0, 1.0] {
            b.block((p.x + k * p.dx) as i32, (p.y + k * p.dy) as i32, all);
        }
    }
    // 先选好的供电设施位
    for c in held {
        b.block(c[0] as i32, c[1] as i32, all);
    }
    b
}

const FREE: i32 = i32::MIN;

/// 物流站的口、存的东西（原料接线换站用）
struct Depot {
    at: Vec<Xy>,
    /// 每座站每个口给了哪一截（−1 固定，FREE 空着）
    used: Vec<[i32; 12]>,
    /// 不是重走的原料接线带来的那几样
    fixed: Vec<Vec<(RealItem, StationRole)>>,
    /// 物品 → 现在几条原料接线从这里出
    demand: Vec<HashMap<RealItem, i32>>,
    cap: usize,
    /// 要留着的空格
    spare: usize,
}

impl Depot {
    fn new(l: &Layout, nets: &[Net], slots: Option<&StationSlots>) -> Depot {
        let net_of: HashMap<u32, i32> = nets
            .iter()
            .enumerate()
            .map(|(i, n)| (n.leg as u32, i as i32))
            .collect();
        let feeds: HashSet<u32> = nets
            .iter()
            .filter(|n| n.kind == Kind::Feed)
            .map(|n| n.leg as u32)
            .collect();
        let mut used = Vec::new();
        let mut fixed = Vec::new();
        for st in &l.stations {
            let mut u = [FREE; 12];
            for p in &st.ports {
                let who = p.leg.and_then(|k| net_of.get(&k).copied());
                u[p.slot as usize] = who.unwrap_or(-1);
            }
            used.push(u);
            let fed = |p: &&StationPort| p.leg.is_some_and(|k| feeds.contains(&k));
            let has = |it: RealItem, by_feed: bool| {
                st.ports
                    .iter()
                    .any(|p| fed(&p) == by_feed && p.item_id.real() == it)
            };
            fixed.push(
                st.items
                    .iter()
                    .map(|it| (it.item_id.real(), it.role))
                    .filter(|&(it, role)| {
                        role != StationRole::Demand || !has(it, true) || has(it, false)
                    })
                    .collect(),
            );
        }
        let mut demand = vec![HashMap::default(); l.stations.len()];
        for n in nets.iter().filter(|n| n.kind == Kind::Feed) {
            let k = n.station.as_ref().expect("原料接线有站").k as usize;
            *demand[k].entry(n.item.real()).or_insert(0) += 1;
        }
        // 增产剂的空格：喷涂时增产剂已经占上一格了，不用再留
        let sprayed = l
            .stations
            .iter()
            .flat_map(|s| &s.items)
            .any(|it| (1141..=1143).contains(&it.item_id.real().0));
        let keep = slots.is_some_and(|s| s.keep_free) && !sprayed;
        let warper = slots.is_some_and(|s| s.shared_warper == Some(true)) && l.stations.len() > 1;
        Depot {
            at: l
                .stations
                .iter()
                .map(|s| [s.x as i32, s.y as i32])
                .collect(),
            used,
            fixed,
            demand,
            cap: station_slots(l.station_type),
            spare: keep as usize + warper as usize,
        }
    }
    fn count(&self, k: usize) -> usize {
        let mut s: Vec<RealItem> = self.fixed[k].iter().map(|f| f.0).collect();
        s.extend(self.demand[k].iter().filter(|d| *d.1 > 0).map(|d| *d.0));
        s.sort_unstable_by_key(|i| i.0);
        s.dedup();
        s.len()
    }
    fn has(&self, k: usize, it: RealItem, role: StationRole) -> bool {
        self.fixed[k].contains(&(it, role))
            || (role == StationRole::Demand && self.demand[k].get(&it).is_some_and(|&c| c > 0))
    }
    fn free(&self) -> i32 {
        (0..self.at.len())
            .map(|k| self.cap as i32 - self.count(k) as i32)
            .sum()
    }
    /// 一条原料接线拆下来、接上去
    fn turn(&mut self, n: &Net, id: usize, on: bool) {
        let s = n.station.as_ref().expect("原料接线有站");
        let k = s.k as usize;
        self.used[k][s.slot as usize] = if on { id as i32 } else { FREE };
        *self.demand[k].entry(n.item.real()).or_insert(0) += if on { 1 } else { -1 };
    }
}

/// 一截的起点、终点（原料接线换站、翻段的选项在这里展开）
fn prepare(b: &mut Board, l: &Layout, n: &Net, id: usize, depot: &Depot) {
    b.starts.clear();
    for q in std::mem::take(&mut b.goals) {
        b.goal_at[q.c] = -1;
    }
    if n.kind == Kind::Feed && b.o.resource {
        let it = n.item.real();
        let home = n.station.as_ref().expect("原料接线有站").k as usize;
        // 离开的那座站不能空掉（最后一个口）
        let stay = depot.used[home].iter().all(|&u| u == FREE);
        for (k, &[sx, sy]) in depot.at.iter().enumerate() {
            let own = k == home;
            if stay && !own {
                continue;
            }
            let mut g0 = if own { 0.0 } else { 0.5 };
            if !own && !depot.has(k, it, StationRole::Demand) {
                // 同种物品的供应和需求不进同一座站
                if depot.has(k, it, StationRole::Supply)
                    || depot.count(k) >= depot.cap
                    || depot.free() - 1 < depot.spare as i32
                {
                    continue;
                }
                g0 += b.o.new_slot;
            }
            for q in &STATION_PORTS {
                let u = depot.used[k][q.slot as usize];
                if u != FREE && u != id as i32 {
                    continue;
                }
                let (dx, dy) = (q.dx as i32, q.dy as i32);
                let (nx, ny) = (q.nx as i32, q.ny as i32);
                let (x, y) = (sx + dx + nx, sy + dy + ny);
                if b.inb(x, y) {
                    let c = b.cid(x, y);
                    b.starts.push(Start {
                        c,
                        d: dir_of(nx, ny),
                        straight: true,
                        g0,
                        port: Some(PortAt {
                            k: k as u32,
                            slot: q.slot,
                            cell: [sx + dx, sy + dy],
                        }),
                    });
                }
            }
        }
    } else if b.inb(n.start[0], n.start[1]) {
        let c = b.cid(n.start[0], n.start[1]);
        b.starts.push(Start {
            c,
            d: n.start_dir,
            straight: n.straight,
            g0: 0.0,
            port: None,
        });
    }
    if let Some(q) = n.flip_seg {
        // 段头照原来的方向进；也可以接段尾、整段反着流（进的那一格不能从段里那一格来）
        let sg = &l.segments[q];
        let out = dir_of(sg.dir as i32, 0);
        let (en, ex) = (
            sg.entry_x.expect("没劈开的段有头") as i32,
            sg.exit_x.expect("没劈开的段有尾") as i32,
        );
        let y = sg.y as i32;
        b.add_goal([en, y], back(out), out, false);
        if b.o.flip && ex != en {
            b.add_goal([ex, y], out, back(out), true);
        }
    } else {
        let bad = if n.goal_out >= 0 {
            back(n.goal_out)
        } else {
            -1
        };
        b.add_goal(n.goal, bad, n.goal_out, false);
    }
}

/// 换了站口没有
fn moved_port(n: &Net, r: &Found) -> Option<PortAt> {
    let s = n.station.as_ref()?;
    r.start
        .port
        .filter(|p| n.kind == Kind::Feed && (p.k != s.k || p.slot != s.slot))
}

/// 每截当场验收：换成新路以后全图相遇不超过进门时的数就收下（改账），超了不收
fn admit(b: &Board, t: &mut Tally, pm: &mut Pairs, now: &mut i32, n: &Net, r: &Found) -> bool {
    let port = moved_port(n, r);
    if port.is_none() && r.tiles == n.route {
        return true;
    }
    let mut del = t.keys(&n.route);
    let mut add = t.keys(&r.tiles);
    if let Some(p) = port {
        let pc = n.port_cell.expect("原料接线有站口");
        let s = b.xy(r.start.c);
        del.push(t.key(pc[0], pc[1]));
        del.push(t.key(n.start[0], n.start[1]));
        add.push(t.key(p.cell[0], p.cell[1]));
        add.push(t.key(s[0], s[1]));
    }
    if t.led.bad {
        return true;
    }
    let run = t.run[n.chain];
    let (d, after) = t.led.swap(pm, run, &del, &add);
    if *now + d > t.meet0 {
        return false;
    }
    t.led.commit(pm, run, &del, &add, &after);
    *now += d;
    true
}

/// 「五、相遇修补」：一截截退回原来的路，直到相遇不比进门时多；退不到就一截也不退。
/// 返回 [进门时, 重走完, 修补完（跑了才有）] 和退了几截
fn repair(b: &mut Board, nets: &mut [Net], t: &mut Tally) -> (Option<Vec<f64>>, f64) {
    // 重走完：每截原来的格子换成新路；换了站的原料接线，站口和站身边那格也换
    for n in nets.iter() {
        let r = t.run[n.chain];
        for c in &n.old {
            t.put(r, c[0], c[1], -1);
        }
        for c in &n.route {
            t.put(r, c[0], c[1], 1);
        }
        if n.kind == Kind::Feed {
            let (a, z) = (n.from.2.expect("有站口"), n.port_cell.expect("有站口"));
            t.put(r, a[0], a[1], -1);
            t.put(r, n.from.0[0], n.from.0[1], -1);
            t.put(r, z[0], z[1], 1);
            t.put(r, n.start[0], n.start[1], 1);
        }
    }
    let mut pm = t.led.pairs();
    let meet1: i32 = pm.values().sum();
    if t.led.bad {
        return (None, 0.0);
    }
    let mut meets = vec![t.meet0 as f64, meet1 as f64];
    if meet1 <= t.meet0 {
        return (Some(meets), 0.0);
    }
    let mut undo: Vec<(usize, Vec<Tile>)> = Vec::new();
    let mut now = meet1;
    while now > t.meet0 {
        // 相遇变多的那几对里，新路和对方有共用格的截
        let worse: Vec<(u32, u32)> = pm
            .iter()
            .filter(|(p, v)| **v > t.pm0.get(p).copied().unwrap_or(0))
            .map(|(p, _)| *p)
            .collect();
        struct Best {
            id: usize,
            rank: (i32, i32, i32),
            del: Vec<i32>,
            add: Vec<i32>,
            after: Vec<(u32, i32)>,
        }
        let mut best: Option<Best> = None;
        for id in 0..nets.len() {
            let n = &nets[id];
            let run = t.run[n.chain];
            if n.route == n.old || !n.same_ends() {
                continue;
            }
            let del = t.keys(&n.route);
            let hit = worse.iter().any(|&(x, y)| {
                let other = if x == run {
                    y
                } else if y == run {
                    x
                } else {
                    return false;
                };
                let cnt = &t.led.cnt[other as usize];
                del.iter().any(|k| cnt.contains_key(k))
            });
            if !hit {
                continue;
            }
            let add = t.keys(&n.old);
            let (d, after) = t.led.swap(&pm, run, &del, &add);
            if d >= 0 {
                continue;
            }
            // 退回以后相遇少得最多的，一样多先挑原地升降、带节回来得少的
            let rank = (
                d,
                n.lifts(&n.old) - n.lifts(&n.route),
                n.old.len() as i32 - n.route.len() as i32,
            );
            if best.as_ref().is_some_and(|q| rank >= q.rank) {
                continue;
            }
            let old = n.old.clone();
            if b.fits(&mut nets[id], id, &old) {
                best = Some(Best {
                    id,
                    rank,
                    del,
                    add,
                    after,
                });
            }
        }
        let Some(q) = best else { break };
        let n = &mut nets[q.id];
        undo.push((q.id, n.route.clone()));
        t.led
            .commit(&mut pm, t.run[n.chain], &q.del, &q.add, &q.after);
        let old = n.old.clone();
        b.relay(n, q.id, old);
        now += q.rank.0;
    }
    // 退不到进门时的数，或者退得一截都没变（和原图一样）：都换回新路
    let undone =
        t.led.bad || now > t.meet0 || nets.iter().all(|n| n.route == n.old && n.same_ends());
    let reverted = if undone { 0 } else { undo.len() };
    if undone {
        for (id, route) in undo.into_iter().rev() {
            b.relay(&mut nets[id], id, route);
        }
    }
    meets.push(if undone { meet1 } else { now } as f64);
    (Some(meets), reverted as f64)
}

/// 「六、写回」：各截的格子、站的接线和存储
fn write_back(l: &mut Layout, nets: &[Net], resource: bool) -> f64 {
    let mut switched = 0.0;
    let z = |t: &Tile| -> Cell { [t[0] as f64, t[1] as f64, t[2] as f64 / 2.0] };
    let ground = |c: Xy| -> Cell { [c[0] as f64, c[1] as f64, 0.0] };
    for n in nets {
        let r: Vec<Cell> = n.route.iter().map(z).collect();
        let leg = &mut l.legs[n.leg];
        leg.shadow = Vec::new();
        let Some(pc) = n.port_cell else {
            leg.level = r.iter().fold(0.0, |m, c| m.max(c[2]));
            leg.cells = r;
            continue;
        };
        let feed = n.kind == Kind::Feed;
        let (body, target) = if feed {
            (n.start, n.goal)
        } else {
            (n.goal, n.start)
        };
        let mut stub = vec![ground(pc), ground(body)];
        if feed {
            stub.extend(r);
        } else {
            stub.extend(r.into_iter().rev());
        }
        leg.cells = Vec::new();
        leg.level = 0.0;
        leg.set_stub(Some(stub));
        leg.set_direct(Some(true));
        let [x, y] = target.map(|v| v as f64);
        match &mut leg.kind {
            LegKind::In(k) => (k.edge, k.py) = (x, y),
            LegKind::Out(k) => (k.edge, k.py) = (x, y),
            LegKind::Link(_) => unreachable!("段到段的高架不接站"),
        }
        if feed {
            if leg.station() != n.station.as_ref() {
                switched += 1.0;
            }
            leg.set_station(n.station.clone());
        }
        if let Some(p) = n.port.map(|i| &mut l.ports[i]) {
            (p.x, p.y) = (x, y);
            p.direct = Some(true);
            if let Some(s) = n.station.as_ref().filter(|_| feed) {
                p.station = Some(s.k);
                p.slot = Some(s.slot);
            }
        }
    }
    // 站的口和存的东西照最后的接法重排：存储格先留原来还用得上的（顺序不变），再补新加的
    let feeds: Vec<&Net> = nets.iter().filter(|n| n.kind == Kind::Feed).collect();
    if feeds.is_empty() || !resource {
        return switched;
    }
    for (k, st) in l.stations.iter_mut().enumerate() {
        st.ports
            .retain(|p| !feeds.iter().any(|n| p.leg == Some(n.leg as u32)));
        let here = || {
            feeds
                .iter()
                .filter(move |n| n.station.as_ref().is_some_and(|s| s.k as usize == k))
        };
        for n in here() {
            st.ports.push(StationPort {
                slot: n.station.as_ref().expect("原料接线有站").slot,
                leg: Some(n.leg as u32),
                item_id: n.port.map_or(n.item, |i| l.ports[i].item_id),
                dir: Io::Out,
                spray: None,
                warper: None,
            });
        }
        let ports = &st.ports;
        st.items.retain(|it| {
            let real = it.item_id.real();
            it.role != StationRole::Demand
                || ports.iter().any(|p| p.item_id.real() == real)
                || !feeds.iter().any(|n| n.item.real() == real)
        });
        for n in here() {
            let real = n.item.real();
            if !st.items.iter().any(|it| it.item_id.real() == real) {
                st.items.push(StationItem {
                    item_id: ItemKey(real.0),
                    role: StationRole::Demand,
                });
            }
        }
    }
    switched
}

/// rerouteBelts(L, { opts, power, powerOptions, maxWidth, maxHeight, slots })：直接改 l。power_options 带着宽长上限
pub fn reroute_belts(
    graph: &Graph,
    l: &mut Layout,
    opts: &RerouteOpts,
    power: Option<PowerKind>,
    power_options: &PowerOpts,
    slots: Option<&StationSlots>,
) {
    // 先选好供电设施位，新路不占。要在裁段之前选，不然塔会放到裁下来的那几格上、这一截就回不去了
    let mut held: Vec<[f64; 2]> = Vec::new();
    if let Some(p) = power.filter(|_| opts.power) {
        let pre = place_power(graph, l, power_type(p), power_options);
        let e = &pre.extend;
        for n in &pre.nodes {
            held.extend(power_cells(ItemId(pre.item_id), n.x, n.y).iter());
        }
        // 没往外加地、全覆盖到的那一组记下来
        if [pre.uncovered, e.left, e.right, e.bottom, e.top] == [0.0; 5] {
            l.power_reserve = Some(PowerReserve {
                kind: p.as_str().to_string(),
                item_id: None,
                nodes: pre.nodes.iter().map(|n| Site { x: n.x, y: n.y }).collect(),
            });
        }
    }
    // 高得离谱的（第 15 层以上，不会有）：不动
    let high = |t: &[Cell]| t.iter().any(|c| c[2] > 14.5);
    let too_high = l.chains.iter().any(|ch| {
        let t = l.chain_tiles(ch);
        high(&t.main) || t.extra.iter().any(|e| high(e))
    }) || l.pro_lines.iter().flatten().any(|p| high(&p.cells));
    if too_high {
        return;
    }
    let mut split = split_nets(l, opts);
    if split.nets.is_empty() {
        return;
    }
    let mut b = board(graph, l, opts, &split, power, power_options, &held);
    let mut nets = std::mem::take(&mut split.nets);
    // 每条链固定的那几格占的位、有哪几截
    let n_runs = l.chains.len() + l.pro_lines.as_ref().map_or(0, Vec::len);
    let mut chain_marks: Vec<Vec<Marks>> = vec![Vec::new(); n_runs];
    for (ch, t) in &split.fixed {
        let m = b.lay(t, -1, false);
        chain_marks[*ch].push(m);
    }
    for (id, n) in nets.iter_mut().enumerate() {
        n.route = n.old.clone();
        n.marks = b.lay(&n.full(&n.old), id as i32, true);
    }
    let mut depot = Depot::new(l, &nets, slots);
    let mut tally = (opts.repair || opts.gate).then(|| {
        let mut run = Vec::new();
        let mut nr = 0;
        for (_, extra) in &split.chains {
            run.push(nr);
            nr += 1 + extra.len() as u32;
        }
        let pros = l.pro_lines.as_deref().unwrap_or(&[]);
        let mut t = Tally {
            led: Ledger::new(nr as usize + pros.len(), b.gw + 2),
            run,
            frame: [b.x0, b.y0, b.gw, b.gh],
            pm0: Pairs::default(),
            meet0: 0,
        };
        let mut r = 0;
        for (main, extra) in &split.chains {
            for path in std::iter::once(main).chain(extra) {
                for c in path {
                    t.put(r, c[0] as i32, c[1] as i32, 1);
                }
                r += 1;
            }
        }
        for p in pros {
            for c in &p.cells {
                t.put(r, c[0] as i32, c[1] as i32, 1);
            }
            r += 1;
        }
        t.pm0 = t.led.pairs();
        t.meet0 = t.pm0.values().sum();
        t
    });

    let mut order: Vec<usize> = (0..nets.len()).collect();
    order.sort_by_key(|&i| (std::cmp::Reverse(nets[i].old.len()), i));
    let (mut kept, mut self_fix, mut gated, mut passes) = (0.0, 0.0, 0.0, 0.0);
    let budget = if opts.budget > 0.0 {
        opts.budget
    } else {
        f64::INFINITY
    };
    // 当场验收时现在每一对带的相遇、全图合计，跟着收下的新路改
    let mut gate = tally
        .as_ref()
        .filter(|_| opts.gate)
        .map(|t| (t.pm0.clone(), t.meet0));
    for pass in 0..opts.passes as usize {
        passes += 1.0;
        let mut changed = false;
        for &id in &order {
            // 前一遍把展开上限用光也没找到的，后面几遍不再找
            if nets[id].dead {
                continue;
            }
            b.unlay(&nets[id].marks);
            b.ver[id] += 1;
            let feed = nets[id].kind == Kind::Feed;
            if feed {
                depot.turn(&nets[id], id, false);
            }
            prepare(&mut b, l, &nets[id], id, &depot);
            let ci = nets[id].chain;
            b.mark_own(
                chain_marks[ci].iter().chain(
                    nets.iter()
                        .enumerate()
                        .filter(|(i, n)| *i != id && n.chain == ci)
                        .map(|(_, n)| &n.marks),
                ),
            );
            b.mark_old(&nets[id].old);
            // 第二遍起先只找代价不超过上一遍那条 1.1 倍加 5 的路，找不到再整张找
            let cost = nets[id].cost;
            let u = if pass > 0 && cost.is_finite() {
                cost * 1.1 + 5.0
            } else {
                f64::INFINITY
            };
            let mut left = budget;
            let mut r = b.search(&mut left, None, u);
            if r.is_none() && u != f64::INFINITY {
                left = budget;
                r = b.search(&mut left, None, f64::INFINITY);
            }
            // 自己压到自己：把重复的格挡住再找，最多两次，还压着就当没找到
            let mut avoid: HashSet<u32> = HashSet::default();
            for t in 0..3 {
                let Some(q) = &r else { break };
                let dup = b.dup_of(q);
                if dup.is_empty() {
                    break;
                }
                if t == 2 {
                    r = None;
                    break;
                }
                self_fix += 1.0;
                avoid.extend(dup);
                left = budget;
                r = b.search(&mut left, Some(&avoid), f64::INFINITY);
            }
            let n = &mut nets[id];
            n.left = left;
            // 没收下的留着现在这条（后面几遍别的截挪开了再找）
            let refused = match (&r, &mut gate, &mut tally) {
                (Some(q), Some((pm, now)), Some(t)) => !admit(&b, t, pm, now, n, q),
                _ => false,
            };
            let mut flip = None;
            match r.filter(|_| !refused) {
                Some(q) => {
                    if q.tiles != n.route || q.goal.flip || moved_port(n, &q).is_some() {
                        changed = true;
                    }
                    n.cost = q.cost;
                    if let Some(p) = q.start.port.filter(|_| feed) {
                        n.station = Some(LegStation {
                            k: p.k,
                            slot: p.slot,
                        });
                        n.start = b.xy(q.start.c);
                        n.port_cell = Some(p.cell);
                    }
                    n.goal = q.goal.at;
                    n.route = q.tiles;
                    flip = n.flip_seg.filter(|_| q.goal.flip);
                }
                None if refused => gated += 1.0,
                None => {
                    kept += 1.0;
                    n.dead = n.left < 0.0;
                }
            }
            if feed {
                depot.turn(n, id, true);
            }
            n.marks = b.lay(&n.full(&n.route), id as i32, true);
            if let Some(q) = flip {
                // 接的是段尾：这一段翻过来（下一遍再按翻过的段找两头）
                let s = &mut l.segments[q];
                s.dir = -s.dir;
                s.dout = -s.dout;
                std::mem::swap(&mut s.entry_x, &mut s.exit_x);
                n.flips += 1;
            }
        }
        // 这一遍谁都没变：再排一遍也一样
        if !changed {
            break;
        }
    }
    let (meets, reverted) = match (&gate, &mut tally) {
        // 当场验收：账已经是重走完的，相遇不比进门时多，用不着修补
        (Some((_, now)), Some(t)) => ((!t.led.bad).then(|| vec![t.meet0 as f64, *now as f64]), 0.0),
        (None, Some(t)) => repair(&mut b, &mut nets, t),
        _ => (None, 0.0),
    };
    let switched = write_back(l, &nets, opts.resource);
    crop_to_content(graph, l);
    l.reroute = Some(RerouteStats {
        nets: nets.len() as f64,
        passes,
        kept,
        switched,
        flipped: nets.iter().map(|n| (n.flips % 2) as f64).sum(),
        self_fix,
        pops: b.pops,
        map_pops: b.map_pops,
        map_ms: 0.0,
        pow_ms: 0.0,
        setup_ms: 0.0,
        pass_ms: 0.0,
        meets,
        reverted,
        gated: gate.is_some().then_some(gated),
        repair_ms: 0.0,
        ms: 0.0,
    });
}
