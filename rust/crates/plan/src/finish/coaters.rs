//! 喷涂机和增产剂带（src/plan/addons.js 的 addAddons 里 eff 那一大段）。每条要喷的带先列出能骑喷涂机的位置，
//! 再从站的空口（或者图的左右边缘）铺增产剂带，在取料格头顶一层横穿过去。
use super::addons::{from_outside, straight, AddonOpts, Env};
use super::cells::{k2, k3, HashMap, HashSet};
use super::lat::LatProbe;
use super::path::{
    dir_index, obstacles, port_stub, with_finder, Ask, Grid, Heur, Obstacles, Route, Tidy, TURN,
};
use super::pilers::{reserve_power, MAX_Z};
use super::stations::{body_cells, station_slots};
use crate::shared::port_rays;
use data::rules::coater::coater_yaw;
use data::rules::piler::PILER_OVER;
use data::rules::station::STATION_PORTS;
use data::{ItemId, SprayLevel};
use model::graph::Graph;
use model::ids::ItemKey;
use model::layout::{
    Cell, Coater, Io, Layout, LegKind, LegStation, Part, Port, ProLine, Station, StationItem,
    StationPort, StationRole,
};
use model::options::StationType;

mod plan;
use plan::{toll, Lay, Planner, Stop};

/// 接一台喷涂机时最多比最近的几个线头
const HOP_TRIES: usize = 4;
/// 一台喷涂机试过这么多线头都接不过去就先放一边
const HOP_GIVE_UP: usize = 8;
/// 从一个线头先试扫到的最近几个位置
const HOP_NEAR: usize = 1;
/// 扫到的步数乘它还不比已有的路省，就不去找了
const HOP_SLACK: f64 = 1.6;
/// 不接站时：一条带最多看几个能骑的位置、最后留几个、试几个源头
const EDGE_OPTIONS: usize = 40;
const EDGE_KEEP: usize = 6;
const EDGE_SOURCES: usize = 8;

type Dir = [f64; 2];

/// 边缘入口往外接出的几节：喷涂机骑在外面
#[derive(Clone, Debug)]
struct Pre {
    leg: usize,
    port: usize,
    cells: Vec<Cell>,
}

/// 能骑喷涂机的一个位置
#[derive(Clone, Debug)]
struct Seat {
    x: f64,
    y: f64,
    z: f64,
    /// 取料格（上游相邻的一格），增产剂带在它头顶一层
    ix: f64,
    iy: f64,
    /// 能横穿取料格的方向、只有一侧空着也能进来的方向
    perps: Vec<Dir>,
    half: Vec<Dir>,
    pre: Option<Pre>,
}

impl Seat {
    fn intake(&self) -> Cell {
        [self.ix, self.iy, self.z + 1.0]
    }
    fn head(&self) -> [Cell; 2] {
        [1.0, 2.0].map(|d| [self.x, self.y, self.z + d])
    }
    /// 沿 d 走能横穿取料格
    fn crosses(&self, d: Dir) -> bool {
        self.perps
            .iter()
            .any(|q| q[0].abs() == d[0].abs() && q[1].abs() == d[1].abs())
    }
    fn far(&self, c: Cell) -> f64 {
        (self.ix - c[0]).abs() + (self.iy - c[1]).abs()
    }
    /// 取料格所在的线：横带上是那一列，竖带上是那一行
    fn line(&self) -> (bool, i64) {
        let tall = self.y == self.iy;
        (tall, if tall { self.ix } else { self.iy } as i64)
    }
    /// 取料格前面那格、过去以后那格
    fn before(&self, d: Dir) -> Cell {
        [self.ix - d[0], self.iy - d[1], self.z + 1.0]
    }
    fn after(&self, d: Dir) -> Cell {
        [self.ix + d[0], self.iy + d[1], self.z + 1.0]
    }
}

/// 一条要喷的带
#[derive(Clone)]
struct Want {
    chain: usize,
    /// 从站里（或者图外）送来的，不是图里做出来的
    raw: bool,
    item: ItemKey,
    rate: f64,
    seats: Vec<Seat>,
}

/// 喷涂机能不能骑在第 k 格：压着的 3 格直的、同一层，再往外各一格也顺着同一方向进出
fn coater_fits(t: &[Cell], k: usize, open_start: bool) -> bool {
    if !straight(t, k) {
        return false;
    }
    let [x, y, z] = t[k];
    let (dx, dy) = (x - t[k - 1][0], y - t[k - 1][1]);
    let ok = |p: Cell, q: Cell, r: Cell| r[2] == z && q[0] - p[0] == dx && q[1] - p[1] == dy;
    let up = match k.checked_sub(2) {
        Some(i) => ok(t[i], t[k - 1], t[i]),
        None => open_start,
    };
    up && t.get(k + 2).is_none_or(|&c| ok(t[k + 1], c, c))
}

/// 第 z 层这一格能走增产剂带：没有带子、不在工厂和物流站身上
fn air(obs: &Obstacles, l: &Layout, x: f64, y: f64, z: f64) -> bool {
    x >= 0.0
        && y >= 0.0
        && x < l.width
        && y < l.height
        && !obs.belts.contains(&k3(x, y, z))
        && !obs.solid.contains(&k2(x, y))
}

/// alignCoaters：挑尽量少的几列（行），让各台喷涂机的取料格对成一条线。每条带的位置按在不在选中的线上、离得多远排，留前几个
fn align(wants: &mut [Want], blocked: impl Fn(f64, f64) -> bool) {
    type Line = (bool, i64);
    let mut left: Vec<usize> = (0..wants.len()).collect();
    let mut chosen: Vec<Line> = Vec::new();
    while !left.is_empty() {
        // 每条线能覆盖哪几条带、各自的取料格在线上哪儿
        let mut cover: Vec<(Line, Vec<usize>, Vec<i64>)> = Vec::new();
        for &w in &left {
            for s in &wants[w].seats {
                let line = s.line();
                let i = cover.iter().position(|c| c.0 == line).unwrap_or_else(|| {
                    cover.push((line, Vec::new(), Vec::new()));
                    cover.len() - 1
                });
                let c = &mut cover[i];
                if !c.1.contains(&w) {
                    c.1.push(w);
                    c.2.push(if line.0 { s.iy } else { s.ix } as i64);
                }
            }
        }
        let mut best: Option<(usize, [i64; 3])> = None;
        for (i, ((tall, at), ws, cells)) in cover.iter().enumerate() {
            let (lo, hi) = (cells.iter().min(), cells.iter().max());
            let (Some(&lo), Some(&hi)) = (lo, hi) else {
                continue;
            };
            let clear = ws.len() >= 2
                && (lo + 1..hi).all(|v| {
                    let (a, v2) = (*at as f64, v as f64);
                    cells.contains(&v)
                        || !if *tall {
                            blocked(a, v2)
                        } else {
                            blocked(v2, a)
                        }
                });
            let near = if chosen.is_empty() {
                0
            } else {
                let d = chosen.iter().filter(|q| q.0 == *tall);
                d.map(|q| (q.1 - at).abs()).min().unwrap_or(99).min(99)
            };
            let score = [ws.len() as i64, clear as i64, -near];
            if best.is_none_or(|b| score > b.1) {
                best = Some((i, score));
            }
        }
        let Some((i, _)) = best else { break };
        let (line, ws, _) = &cover[i];
        chosen.push(*line);
        left.retain(|w| !ws.contains(w));
    }
    let rank = |s: &Seat| {
        let line = s.line();
        let r = chosen.iter().position(|q| *q == line).unwrap_or(usize::MAX);
        let d = chosen.iter().filter(|q| q.0 == line.0);
        let d = d.map(|q| (q.1 - line.1).abs()).min().unwrap_or(99);
        (r, d.min(99))
    };
    for w in wants {
        w.seats.sort_by_key(rank);
        w.seats.truncate(EDGE_KEEP);
    }
}

/// 喷涂机和增产剂带。直接改 l，说明写进 notes
pub(super) fn spray(
    graph: &Graph,
    l: &mut Layout,
    env: &mut Env,
    o: &AddonOpts,
    eff: &SprayLevel,
    notes: &mut Vec<String>,
) {
    let mut obs = obstacles(graph, l);
    // 接站时替增产剂带挡着的保护区、留的站口在这里放开；真有带子的格照旧是障碍
    let mut guard: Vec<Cell> = Vec::new();
    for c in &obs.guard.guard2 {
        guard.extend([[c[0], c[1], 1.0], [c[0], c[1], 2.0]]);
    }
    guard.extend(obs.guard.guard1.iter().map(|c| [c[0], c[1], 1.0]));
    guard.extend(&obs.guard.guard_z);
    guard.extend(&obs.pro_hold);
    for c in guard {
        let k = k3(c[0], c[1], c[2]);
        if !obs.real.contains(&k) {
            obs.belts.remove(&k);
        }
    }
    for s in &l.stations {
        body_cells(s.x, s.y, |x, y| {
            obs.solid.insert(k2(x, y));
        });
    }
    reserve_power(graph, l, &mut obs);
    let mut missed: Vec<String> = Vec::new();
    let mut wants = find_wants(graph, l, env, o, eff, &obs, &mut missed);
    let stationed = !l.stations.is_empty();
    if !stationed {
        align(&mut wants, |x, y| !air(&obs, l, x, y, 1.0));
    }
    // 边缘出入口往外那一行的地面、往外接的入口那几节、集装机头顶，增产剂带都不占
    let rays = port_rays(&l.ports, l.width);
    obs.ground.extend(rays.iter().map(|c| k2(c[0], c[1])));
    for p in wants.iter().flat_map(|w| &w.seats).flat_map(|s| &s.pre) {
        obs.belts
            .extend(p.cells.iter().map(|c| k3(c[0], c[1], c[2])));
    }
    for p in &env.pilers {
        obs.belts.extend([1.0, 2.0].map(|z| k3(p.x, p.y, z)));
        let mut z = 1.0;
        while z < PILER_OVER[2] {
            obs.belts.insert(k3(p.x + p.dx, p.y + p.dy, z));
            z += 1.0;
        }
    }
    let g = Grid::new(&obs, l.width as i32, l.height as i32, MAX_Z);
    let mut p = Pave {
        l,
        used: &mut env.used,
        obs,
        g,
        undo: Vec::new(),
        wants,
        item: eff.item,
        coaters: Vec::new(),
        lines: Vec::new(),
        keep_warper: o.keep_warper,
        cap: o.line_cap,
        put_new: Vec::new(),
        used_new: Vec::new(),
        held: Vec::new(),
        heur: None,
        tidy: o.tidy,
    };
    let served = if stationed {
        p.from_stations(o.plan, !o.inside)
    } else {
        p.from_edges()
    };
    let unserved: Vec<String> = (0..p.wants.len())
        .filter(|w| !served.contains(w))
        .map(|w| env.names.of(p.wants[w].item))
        .collect();
    let Pave { coaters, lines, .. } = p;
    l.coaters = Some(coaters);
    l.pro_lines = Some(lines);
    l.spray_missed = Some((missed.len() + unserved.len()) as f64);
    let list = |v: &[String]| {
        let mut out: Vec<&str> = Vec::new();
        for s in v {
            if !out.contains(&s.as_str()) {
                out.push(s);
            }
        }
        out.join("、")
    };
    if !missed.is_empty() {
        notes.push(format!("「{}」那条带没地方放喷涂机，没喷", list(&missed)));
    }
    if !unserved.is_empty() {
        let why = if stationed {
            "物流站的空口、空的物品格不够用，或绕不过去"
        } else {
            "边缘没有空位"
        };
        notes.push(format!(
            "「{}」的喷涂机接不上增产剂带（{why}），没喷",
            list(&unserved)
        ));
    }
}

/// 每条要喷的带挑出能骑喷涂机的位置：压着的 3 格没有分拣器横穿、头顶没有高架，取料格头顶一层至少从一侧进得来
fn find_wants(
    graph: &Graph,
    l: &Layout,
    env: &Env,
    o: &AddonOpts,
    eff: &SprayLevel,
    obs: &Obstacles,
    missed: &mut Vec<String>,
) -> Vec<Want> {
    let mut seg_chain: HashMap<u32, usize> = HashMap::default();
    for (ci, ch) in l.chains.iter().enumerate() {
        for p in &ch.parts {
            if let Part::Seg(s) = p {
                seg_chain.insert(*s, ci);
            }
        }
    }
    let is_final = |bid: &String| l.pos.get(bid).is_some_and(|p| o.spray_to.contains(&p.gid));
    // 每条链上的取放口：在哪、是不是吃到增产的那几组取的
    let mut taps: Vec<Vec<(i64, bool)>> = vec![Vec::new(); l.chains.len()];
    for s in &l.sorter_list {
        let seg = s.seg_id.expect("分拣器要有段");
        if let Some(&ci) = seg_chain.get(&seg) {
            let at = k2(s.col, l.segments[seg as usize].y);
            taps[ci].push((at, s.io == Io::In && is_final(&s.bid)));
        }
    }
    // 高纬度的格子变窄，三格都在占地外也可能撞
    let probe = o.coater_ew.filter(|&e| e != 0.0).map(|ew| {
        let mut p = LatProbe::new(ew);
        let id = if l.station_type == Some(StationType::Pls) {
            2103
        } else {
            2104
        };
        for s in &l.stations {
            p.add(ItemId(id), s.x, s.y, 0.0);
        }
        p.add_factories(graph, l);
        p
    });
    let hits = |c: Cell, i: Cell| {
        let yaw = coater_yaw(i[0] - c[0], i[1] - c[1]);
        probe
            .as_ref()
            .is_some_and(|p| p.hits(ItemId(2313), c[0], c[1], c[2], yaw))
    };
    let head_blocked = |c: &Cell| {
        let at = env.levels.get(&k2(c[0], c[1]));
        at.is_some_and(|v| v.iter().any(|&z| z > c[2] && z <= c[2] + 2.0))
    };
    let cap = if l.stations.is_empty() {
        EDGE_OPTIONS
    } else {
        usize::MAX
    };
    let mut wants = Vec::new();
    for (ci, t) in env.tiles.iter().enumerate() {
        let item = l.chains[ci].item_id;
        if !o.spray_items.iter().any(|i| i.0 == item.base()) || !taps[ci].iter().any(|q| q.1) {
            continue; // 不是吃到增产的那几组的原料，不喷
        }
        let m = &t.main;
        let mut index: HashMap<i64, usize> = HashMap::default();
        for (i, c) in m.iter().enumerate().filter(|(_, c)| c[2] == 0.0) {
            index.entry(k2(c[0], c[1])).or_insert(i);
        }
        // 喷涂机在第一个（最终那几组的）取料口之前、别的取放口之后
        let mut first_in: Option<usize> = None;
        let mut last_out: Option<usize> = None;
        let mut off_main = false;
        for (at, fin) in &taps[ci] {
            match (index.get(at), fin) {
                (None, true) => off_main = true, // 劈开的死胡同那一半：主链上喷不到它
                (None, false) => {}
                (Some(&i), true) => first_in = Some(first_in.map_or(i, |f| f.min(i))),
                (Some(&i), false) => last_out = last_out.max(Some(i)),
            }
        }
        if off_main || last_out.is_some_and(|k| first_in.is_some_and(|f| k >= f)) {
            missed.push(env.names.of(item));
            continue;
        }
        let mut seats: Vec<Seat> = Vec::new();
        let sides = |c: Cell, ax: f64, ay: f64, z: f64| -> (Vec<Dir>, Vec<Dir>) {
            let ds = [[ay, ax], [-ay, -ax]];
            let from = |d: &Dir| air(obs, l, c[0] - d[0], c[1] - d[1], z);
            let to = |d: &Dir| air(obs, l, c[0] + d[0], c[1] + d[1], z);
            (
                ds.into_iter().filter(|d| from(d) && to(d)).collect(),
                ds.into_iter().filter(from).collect(),
            )
        };
        if let Some(end) = first_in {
            let mut k = last_out.map_or(1, |k| (k + 2).max(1));
            while k + 1 < end && seats.len() < cap {
                let at = k;
                k += 1;
                let (c, i) = (m[at], if at > 0 { m[at - 1] } else { continue });
                if !coater_fits(m, at, t.in_station.is_none()) || c[2] > (MAX_Z - 1) as f64 {
                    continue;
                }
                let bad = |q: &Cell| {
                    let k = k2(q[0], q[1]);
                    (c[2] == 0.0 && env.span.contains(&k))
                        || head_blocked(&[q[0], q[1], c[2]])
                        || env.used.contains(&k)
                        || env.near_station(q[0], q[1])
                };
                if m[at - 1..=at + 1].iter().any(bad)
                    || !air(obs, l, i[0], i[1], c[2] + 1.0)
                    || hits(c, i)
                {
                    continue;
                }
                let (ax, ay) = (m[at + 1][0] - c[0], m[at + 1][1] - c[1]);
                let (perps, half) = sides(i, ax, ay, c[2] + 1.0);
                // 半边也算：增产剂带可以从空的那一侧进来、在取料格上终止
                if !half.is_empty() {
                    seats.push(Seat {
                        x: c[0],
                        y: c[1],
                        z: c[2],
                        ix: i[0],
                        iy: i[1],
                        perps,
                        half,
                        pre: None,
                    });
                }
            }
        }
        // 边缘入口一进来就有分拣器取料：把入口往外接出两三节，喷涂机骑在外面
        if seats.is_empty() && t.in_port && t.in_station.is_none() {
            let leg = l.chains[ci].parts.iter().find_map(|p| match p {
                Part::Leg(i) if matches!(l.legs[*i as usize].kind, LegKind::In(_)) => Some(*i),
                _ => None,
            });
            let port = l
                .ports
                .iter()
                .position(|q| q.leg.is_some() && q.leg == leg && q.kind == Io::In);
            let done = leg.is_some_and(
                |i| matches!(&l.legs[i as usize].kind, LegKind::In(q) if q.pre.is_some()),
            );
            if let (Some(leg), Some(port), false) = (leg, port, done) {
                let [x0, y0, _] = m[0];
                let dx = if x0 < l.width / 2.0 { -1.0 } else { 1.0 }; // 往外
                for n in [2, 3] {
                    let pre: Vec<Cell> = (0..n)
                        .map(|i| [x0 + (n - i) as f64 * dx, y0, 0.0])
                        .collect();
                    let clear = |c: &Cell| {
                        air(obs, l, c[0], c[1], 0.0)
                            && !obs.ground.contains(&k2(c[0], c[1]))
                            && air(obs, l, c[0], c[1], 1.0)
                    };
                    let mut run = pre.clone();
                    run.extend(m.iter().take(2));
                    if !pre.iter().all(clear) || !coater_fits(&run, 1, true) || hits(pre[1], pre[0])
                    {
                        continue;
                    }
                    let (perps, half) = sides(pre[0], -dx, 0.0, 1.0);
                    if half.is_empty() {
                        continue;
                    }
                    seats.push(Seat {
                        x: pre[1][0],
                        y: y0,
                        z: 0.0,
                        ix: pre[0][0],
                        iy: y0,
                        perps,
                        half,
                        pre: Some(Pre {
                            leg: leg as usize,
                            port,
                            cells: pre,
                        }),
                    });
                    break;
                }
            }
        }
        if seats.is_empty() {
            missed.push(env.names.of(item));
            continue;
        }
        // 接站时和旁边的并排留好的，就骑在那里
        if let Some(s) = seats.iter().find(|s| o.pins.contains(&[s.x, s.y, s.z])) {
            seats = vec![s.clone()];
        }
        // 过喷涂机的料：最终那几组取的，加上接着送去成品出口的
        let mut rate = 0.0;
        for p in &l.chains[ci].parts {
            match p {
                Part::Seg(s) => {
                    for t in &l.segments[*s as usize].taps {
                        if t.io == Io::In && is_final(&t.bid) {
                            rate += t.rate * l.pos.get(&t.bid).map_or(1.0, |p| p.n);
                        }
                    }
                }
                Part::Leg(i) => {
                    let leg = &l.legs[*i as usize];
                    if matches!(leg.kind, LegKind::Out(_)) {
                        rate += leg.rate;
                    }
                }
                Part::Gap(_) => {}
            }
        }
        wants.push(Want {
            chain: ci,
            raw: from_outside(l, ci),
            item,
            rate: rate / eff.sprays,
            seats,
        });
    }
    wants
}

/// 试接成的一截
struct Hop {
    seat: Seat,
    cells: Vec<Cell>,
    cost: f64,
    dir: Dir,
    /// 停在取料格上，这条带到此为止
    dead: bool,
}

/// 一个能出增产剂的站口
#[derive(Clone)]
struct Source {
    station: LegStation,
    /// 站口那两节、口外第一格
    stub: [Cell; 3],
    dir: Dir,
}

/// 线头的编号（试过接不上的不再试）：已开的第几条带、当时多长，或者第几座站的哪个口
type End = (bool, usize, usize);

/// 能接着铺的线头
struct Attach {
    id: End,
    line: Option<usize>,
    src: Option<Source>,
    cur: Cell,
    dir: Dir,
    /// 要多出站口那两节
    open: f64,
}

/// 已开的一条增产剂带
struct Line {
    cells: Vec<Cell>,
    station: LegStation,
    dir: Dir,
    dead: bool,
    done: Vec<usize>,
}

impl Line {
    fn cur(&self) -> Cell {
        *self.cells.last().expect("带子有格")
    }
}

/// 铺之前的样子
struct Start {
    wants: Vec<Want>,
    stations: Vec<Station>,
    belts: Vec<bool>,
}

/// 铺好的一回
struct Laid {
    /// 几台没接上
    missed: usize,
    /// 一共多长（plan.rs 的单位）
    len: i32,
    lines: Vec<Line>,
    coaters: Vec<Coater>,
    stations: Vec<Station>,
}

/// 铺增产剂带时的状态
struct Pave<'a> {
    l: &'a mut Layout,
    used: &'a mut HashSet<i64>,
    obs: Obstacles,
    g: Grid,
    /// 试接时改过的格、改前的值
    undo: Vec<(usize, bool)>,
    wants: Vec<Want>,
    item: ItemId,
    coaters: Vec<Coater>,
    lines: Vec<ProLine>,
    keep_warper: bool,
    /// 一条增产剂带每分钟最多运几个
    cap: f64,
    /// 真铺时新占的格、喷涂机新占的格（重铺时撤）
    put_new: Vec<i64>,
    used_new: Vec<i64>,
    /// 找路时不许经过的格：定好了还没铺的几条带要出的站口（plan.rs）
    held: Vec<Cell>,
    /// 开工前的障碍算出来的下限（先定串法才用）
    heur: Option<Heur>,
    tidy: Tidy,
}

impl Pave<'_> {
    /// 网格下标；出界、半层的 None
    fn at(&self, c: Cell) -> Option<usize> {
        if c.iter().any(|v| v.fract() != 0.0) {
            return None;
        }
        let [x, y, z] = c.map(|v| v as i32);
        self.g.inside(x, y, z).then(|| self.g.at(x, y, z))
    }
    /// 试铺（撤得回去）
    fn try_set(&mut self, c: Cell, on: bool) {
        if let Some(i) = self.at(c) {
            self.undo.push((i, self.g.belts[i]));
            self.g.belts[i] = on;
        }
    }
    fn revert(&mut self) {
        for (i, on) in self.undo.drain(..).rev() {
            self.g.belts[i] = on;
        }
    }
    /// 真铺
    fn put(&mut self, c: Cell) {
        let k = k3(c[0], c[1], c[2]);
        if self.obs.belts.insert(k) {
            self.put_new.push(k);
        }
        if let Some(i) = self.at(c) {
            self.g.belts[i] = true;
        }
    }
    fn laid(&self, c: Cell) -> bool {
        self.obs.belts.contains(&k3(c[0], c[1], c[2]))
    }
    fn has(&self, c: Cell) -> bool {
        self.at(c).map_or_else(|| self.laid(c), |i| self.g.belts[i])
    }
    fn solid(&self, c: Cell) -> bool {
        self.at([c[0], c[1], 0.0]).is_some_and(|i| self.g.solid[i])
    }
    fn inside(&self, c: Cell) -> bool {
        self.at([c[0], c[1], 0.0]).is_some()
    }
    /// 喷涂机骑在这里多付多少（plan.rs 的单位）：每高一层；原料的再加离最近的站身每远一格，口外第二格最近，不付
    fn fee(&self, x: f64, y: f64, z: f64, raw: bool) -> i32 {
        let far = |s: &Station| ((s.x - x).abs() - 3.0).max(0.0) + ((s.y - y).abs() - 3.0).max(0.0);
        let d = self.l.stations.iter().map(far).fold(f64::INFINITY, f64::min);
        let d = if raw && d.is_finite() { (d - 2.0).max(0.0) } else { 0.0 };
        ((self.tidy.near * d + self.tidy.tall * z) * 25.0).round() as i32
    }
    /// 开工前的障碍都绕开，从 a 到 b 至少铺多长（plan.rs 的单位）；走不到是 None
    fn least(&mut self, a: Cell, b: Cell) -> Option<i32> {
        let h = self.heur.as_mut()?;
        h.least(&self.g, a.map(|v| v as i32), b.map(|v| v as i32))
    }
    fn find(&mut self, from: Cell, to: Cell, dir: Dir, end: Dir, cut: f64) -> Route {
        if self.at(from).is_none() || self.at(to).is_none() {
            return Route::None;
        }
        let ask = Ask {
            start: from.map(|v| v as i32),
            end: to.map(|v| v as i32),
            start_dir: dir_index(dir[0], dir[1]).expect("朝四个方向之一"),
            end_dir: dir_index(end[0], end[1]),
            ignore: &[],
            cut,
            pre: false,
            budget: usize::MAX, // 一张图只有几台喷涂机，走得到的都找得到
            climb: self.tidy.climb,
            turn: self.tidy.turn.max(TURN),
            lean: self.tidy.lean,
        };
        with_finder(|f| f.find(&self.g, self.heur.as_mut(), &ask))
    }
    /// 放下一台喷涂机：头顶两层以后的带让开；骑在往外接的入口上的，把那几节接上
    fn seat(&mut self, w: usize, s: &Seat) {
        let w = &self.wants[w];
        self.coaters.push(Coater {
            chain: w.chain as u32,
            x: s.x,
            y: s.y,
            z: s.z,
            ix: s.ix,
            iy: s.iy,
            item_id: w.item,
        });
        let k = k2(s.x, s.y);
        if self.used.insert(k) {
            self.used_new.push(k);
        }
        for c in s.head() {
            self.put(c);
        }
        if let Some(p) = &s.pre {
            match &mut self.l.legs[p.leg].kind {
                LegKind::In(q) => q.pre = Some(p.cells.clone()),
                _ => unreachable!("只有入口往外接"),
            }
            self.l.ports[p.port].x = p.cells[0][0];
            self.l.belts += p.cells.len() as f64;
        }
    }
    fn add_line(&mut self, cells: Vec<Cell>, done: &[usize], station: Option<LegStation>) {
        let edge = station.is_none().then(|| [cells[0][0], cells[0][1]]);
        self.l.belts += cells.len() as f64;
        self.l.air_belts += cells.iter().filter(|c| c[2] > 0.0).count() as f64;
        self.lines.push(ProLine {
            station,
            item_id: self.item.0,
            rate: done.iter().fold(0.0, |a, &w| a + self.wants[w].rate),
            edge,
            cells,
        });
    }

    // —— 接物流站：一台一台就近接 ——

    /// 喷涂机头顶两层已经有带子的位置不能再骑
    fn prune(&mut self, todo: &[usize]) {
        for &w in todo {
            let mut seats = std::mem::take(&mut self.wants[w].seats);
            seats.retain(|s| !s.head().iter().any(|&c| self.has(c)));
            self.wants[w].seats = seats;
        }
    }
    /// 现在能用的站口：站里已经存了增产剂或还有空的物品格，口空着，口外三格的地面也空着
    fn sources(&self) -> Vec<Source> {
        let cap = station_slots(self.l.station_type);
        let spare: i64 = self
            .l
            .stations
            .iter()
            .map(|s| cap as i64 - s.items.len() as i64)
            .sum();
        // 只剩共享翘曲器的那一格时，只能从已经存了增产剂的站另开口
        let last = self.keep_warper && spare <= 1;
        let mut out = Vec::new();
        for (k, s) in self.l.stations.iter().enumerate() {
            let pro = s.items.iter().find(|i| i.item_id.real().0 == self.item.0);
            let ok = match pro {
                Some(i) => i.role != StationRole::Supply, // 同级成品进这座站，喷涂机要从别的站取
                None => !last && s.items.len() < cap,
            };
            if !ok {
                continue;
            }
            for q in &STATION_PORTS {
                if s.ports.iter().any(|p| p.slot == q.slot) {
                    continue;
                }
                let stub = port_stub(s.x, s.y, q.slot);
                if stub.iter().any(|&c| !self.inside(c) || self.laid(c)) {
                    continue;
                }
                let i = self.at(stub[2]).expect("在图里");
                if self.g.solid[i] || self.g.ground[i] {
                    continue;
                }
                out.push(Source {
                    station: LegStation {
                        k: k as u32,
                        slot: q.slot,
                    },
                    stub,
                    dir: [q.nx, q.ny],
                });
            }
        }
        out
    }
    /// 这一格是还没接的喷涂机（skip 除外）的取料格；dir 给了的话还要能横穿
    fn wanted(&self, todo: &[usize], c: Cell, dir: Option<Dir>, skip: usize) -> bool {
        todo.iter().any(|&w| {
            w != skip
                && self.wants[w]
                    .seats
                    .iter()
                    .any(|s| s.intake() == c && dir.is_none_or(|d| s.crosses(d)))
        })
    }
    /// 从线头一圈圈往外扫（只看挡不挡），依次碰到 entries 里的哪些格：头 limit 个（同一格的一起给）和带上走了几步
    fn sweep(
        &self,
        from: Cell,
        at: &HashMap<usize, Vec<usize>>,
        limit: usize,
        cut: f64,
    ) -> Vec<(usize, u32)> {
        let g = &self.g;
        // 每格到过没有、是不是 entries 里的
        const SEEN: u8 = 1;
        const GOAL: u8 = 2;
        let mut state = vec![0u8; g.belts.len()];
        for &c in at.keys() {
            state[c] = GOAL;
        }
        let [x, y, z] = from.map(|v| v as i32);
        let c = g.at(x, y, z);
        let mut queue = vec![(x, y, z, c, 0u32, state[c] == GOAL)];
        state[c] = SEEN;
        let mut out = Vec::new();
        let mut h = 0;
        let w = g.w as usize;
        while h < queue.len() && out.len() < limit {
            let (x, y, z, c, d, goal) = queue[h];
            if d as f64 * HOP_SLACK >= cut {
                break; // 再远的比不过已有的路
            }
            h += 1;
            if goal {
                out.extend(at[&c].iter().map(|&e| (e, d)));
            }
            let c2 = c - z as usize * g.plane;
            for (ok, n, i, i2) in [
                (x + 1 < g.w, (x + 1, y, z), c + 1, c2 + 1),
                (x > 0, (x - 1, y, z), c.wrapping_sub(1), c2.wrapping_sub(1)),
                (y + 1 < g.h, (x, y + 1, z), c + w, c2 + w),
                (y > 0, (x, y - 1, z), c.wrapping_sub(w), c2.wrapping_sub(w)),
                (z < g.max, (x, y, z + 1), c + g.plane, c2),
                (z > 0, (x, y, z - 1), c.wrapping_sub(g.plane), c2),
            ] {
                if !ok || state[i] == SEEN {
                    continue;
                }
                if g.solid[i2] || g.belts[i] || (n.2 == 0 && g.ground[i2]) {
                    continue;
                }
                queue.push((n.0, n.1, n.2, i, d + 1, state[i] == GOAL));
                state[i] = SEEN;
            }
        }
        out
    }
    /// 试接一台：从线头 a 找一条路横穿 w 的取料格（cross），或者从空的一侧迈进取料格就停。
    /// 能骑的位置都算，先试扫到的最近那个。只改网格，试完改回去
    fn hop(&mut self, a: &Attach, todo: &[usize], w: usize, cross: bool, cut: f64) -> Option<Hop> {
        if let Some(s) = &a.src {
            for c in s.stub {
                self.try_set(c, true);
            }
        }
        // 还没接到的取料格先当障碍，免得顺路压过去（方向不对）
        let hold: Vec<Cell> = todo
            .iter()
            .flat_map(|&q| self.wants[q].seats.iter().map(Seat::intake))
            .chain(self.held.iter().copied())
            .collect();
        for c in hold {
            self.try_set(c, true);
        }
        let mut entries: Vec<(usize, Dir, Cell, Option<Cell>)> = Vec::new();
        let mut at: HashMap<usize, Vec<usize>> = HashMap::default();
        for (i, s) in self.wants[w].seats.iter().enumerate() {
            for &d in if cross { &s.perps } else { &s.half } {
                if self.laid(s.intake()) {
                    continue;
                }
                let p = s.before(d);
                if self.has(p) || self.solid(p) {
                    continue;
                }
                let b = cross.then(|| s.after(d));
                // 出口那格正好是另一条要喷的带的取料格、而且也是横穿：可以接着穿过去
                if b.is_some_and(|b| {
                    self.solid(b)
                        || self.laid(b)
                        || (self.has(b) && !self.wanted(todo, b, Some(d), w))
                }) {
                    continue;
                }
                if let Some(c) = self.at(p) {
                    at.entry(c).or_default().push(entries.len());
                    entries.push((i, d, p, b));
                }
            }
        }
        let mut got: Option<Hop> = None;
        let mut tried: HashSet<usize> = HashSet::default();
        let mut beaten = false; // 有位置不是走不到、是比不过已有的路
        let mut limit = if entries.is_empty() { 0 } else { HOP_NEAR };
        while limit > 0 {
            let found = self.sweep(a.cur, &at, limit, cut);
            for &(e, d) in &found {
                if tried.contains(&e) {
                    continue;
                }
                let lim = got.as_ref().map_or(cut, |g| g.cost);
                if d as f64 * HOP_SLACK >= lim {
                    beaten = true;
                    break; // 后面的更远
                }
                tried.insert(e);
                let (i, dir, p, b) = entries[e];
                let seat = self.wants[w].seats[i].clone();
                // 这台喷涂机头顶两层、出口那格找路时也不许经过
                let mut hold: Vec<Cell> = Vec::new();
                hold.extend(seat.head().into_iter().filter(|&c| !self.has(c)));
                hold.extend(b.filter(|&b| !self.has(b)));
                for &c in &hold {
                    self.try_set(c, true);
                }
                let path = self.find(a.cur, p, a.dir, dir, lim);
                for &c in &hold {
                    self.try_set(c, false);
                }
                match path {
                    Route::Cut => beaten = true,
                    Route::Path { cells, cost } if cost < lim || got.is_none() => {
                        let mut run: Vec<Cell> =
                            cells[1..].iter().map(|c| c.map(f64::from)).collect();
                        run.push(seat.intake());
                        run.extend(b);
                        got = Some(Hop {
                            seat,
                            cells: run,
                            cost,
                            dir,
                            dead: b.is_none(),
                        });
                    }
                    _ => {}
                }
            }
            // 走不到（不是比不过）、而且还有没扫到的，再把扫得到的都试一遍
            limit = if got.is_some() || beaten || found.len() < limit {
                0
            } else {
                usize::MAX
            };
        }
        self.revert();
        got
    }
    /// 照定好的接一台：w 只剩一个位置，照 stop 的方向进它的取料格，代价到了 cut 就算接不上（同 hop，少了挑位置）
    fn stride(
        &mut self,
        a: &Attach,
        todo: &[usize],
        w: usize,
        stop: &Stop,
        cut: f64,
    ) -> Option<Hop> {
        let seat = self.wants[w].seats.first()?.clone();
        let (dir, p) = (stop.dir, stop.from);
        let b = (!stop.end).then_some(stop.to);
        let shut = b.is_some_and(|b| {
            self.solid(b) || self.laid(b) || (self.has(b) && !self.wanted(todo, b, Some(dir), w))
        });
        if shut || self.laid(seat.intake()) || self.has(p) || self.solid(p) {
            return None;
        }
        let stub = a.src.iter().flat_map(|s| s.stub);
        let intakes = todo
            .iter()
            .flat_map(|&q| self.wants[q].seats.iter().map(Seat::intake));
        let hold: Vec<Cell> = stub.chain(intakes).chain(seat.head()).chain(b).collect();
        for c in hold.into_iter().chain(self.held.clone()) {
            self.try_set(c, true);
        }
        let path = self.find(a.cur, p, a.dir, dir, cut);
        self.revert();
        let Route::Path { cells, cost } = path else {
            return None;
        };
        let mut cells: Vec<Cell> = cells[1..].iter().map(|c| c.map(f64::from)).collect();
        cells.push(seat.intake());
        cells.extend(b);
        Some(Hop {
            seat,
            cells,
            cost,
            dir,
            dead: stop.end,
        })
    }
    /// 这条带再接上 w 还运不运得过来
    fn fits(&self, line: &Line, w: usize) -> bool {
        let load: f64 = line.done.iter().map(|&q| self.wants[q].rate).sum();
        load + self.wants[w].rate <= self.cap + 1e-6
    }
    /// 这条带喂上了 w
    fn serve(&mut self, line: &mut Line, todo: &mut Vec<usize>, w: usize, s: &Seat) {
        line.done.push(w);
        todo.retain(|&q| q != w);
        self.seat(w, s);
    }
    /// 把试接的结果落到实处；a 是站口时先开一条新带
    fn commit(
        &mut self,
        lines: &mut Vec<Line>,
        a: &Attach,
        todo: &mut Vec<usize>,
        w: usize,
        got: Hop,
    ) {
        let i = a.line.unwrap_or_else(|| {
            let src = a.src.as_ref().expect("不是带尾就是站口");
            for c in src.stub {
                self.put(c);
            }
            let s = &mut self.l.stations[src.station.k as usize];
            let item_id = ItemKey(self.item.0);
            if !s.items.iter().any(|i| i.item_id.real().0 == self.item.0) {
                s.items.push(StationItem {
                    item_id,
                    role: StationRole::Demand,
                });
            }
            s.ports.push(StationPort {
                slot: src.station.slot,
                leg: None,
                item_id,
                dir: Io::Out,
                spray: Some(true),
                warper: None,
            });
            lines.push(Line {
                cells: src.stub.to_vec(),
                station: src.station.clone(),
                dir: src.dir,
                dead: false,
                done: Vec::new(),
            });
            lines.len() - 1
        });
        let line = &mut lines[i];
        for &c in &got.cells {
            self.put(c);
        }
        line.cells.extend(&got.cells);
        line.dir = got.dir;
        line.dead = got.dead;
        self.serve(line, todo, w, &got.seat);
        // 顺路：带尾正停在别的要喷的带的取料格上（方向横穿），再往前走一格就把那台也喂上
        while !line.dead {
            self.prune(todo);
            let (cur, d) = (line.cur(), line.dir);
            let on = |s: &&Seat| s.intake() == cur && s.crosses(d);
            let next = todo
                .iter()
                .find_map(|&q| Some((q, self.wants[q].seats.iter().find(on)?.clone())));
            let Some((q, seat)) = next else { break };
            if !self.fits(line, q) {
                break; // 运不过来：那台另找位置、另接一条
            }
            let n = [cur[0] + d[0], cur[1] + d[1], cur[2]];
            // 前面走不通就停在这里供料，不能再绕回来接一次
            if !self.inside(n)
                || self.has(n)
                || self.solid(n)
                || (self.wanted(todo, n, None, q) && !self.wanted(todo, n, Some(d), q))
            {
                self.serve(line, todo, q, &seat);
                line.dead = true;
                break;
            }
            self.put(n);
            line.cells.push(n);
            self.serve(line, todo, q, &seat);
        }
    }
    /// 接物流站：每次在还没接的里挑离线头最近的那台，哪座站近就从哪座站出。接不上的留在 todo 里
    fn nearest(&mut self, todo: &mut Vec<usize>, lines: &mut Vec<Line>) {
        let mut failed: HashSet<(usize, End)> = HashSet::default();
        let mut fails: HashMap<usize, usize> = HashMap::default();
        let mut later: Vec<usize> = Vec::new();
        // 先只接横穿得过去的（带尾还能接着走）；只能当死胡同接的留到第二遍
        for last in [false, true] {
            loop {
                self.prune(todo);
                let mut ends: Vec<Attach> = Vec::new();
                for (i, line) in lines.iter().enumerate().filter(|(_, q)| !q.dead) {
                    ends.push(Attach {
                        id: (true, i, line.cells.len()),
                        line: Some(i),
                        src: None,
                        cur: line.cur(),
                        dir: line.dir,
                        open: 0.0,
                    });
                }
                if !todo.is_empty() {
                    for s in self.sources() {
                        ends.push(Attach {
                            id: (false, s.station.k as usize, s.station.slot as usize),
                            line: None,
                            cur: s.stub[2],
                            dir: s.dir,
                            open: 2.0,
                            src: Some(s),
                        });
                    }
                }
                let mut pick: Option<(usize, Vec<(usize, f64)>)> = None;
                for &w in todo.iter() {
                    let mut near: Vec<(usize, f64)> = Vec::new();
                    for (i, a) in ends.iter().enumerate() {
                        let full = a.line.is_some_and(|q| !self.fits(&lines[q], w));
                        if full || failed.contains(&(w, a.id)) {
                            continue;
                        }
                        let d = self.wants[w]
                            .seats
                            .iter()
                            .fold(f64::INFINITY, |d, s| d.min(s.far(a.cur)));
                        near.push((i, d + a.open));
                    }
                    near.sort_by(|a, b| a.1.total_cmp(&b.1));
                    let Some(first) = near.first() else { continue };
                    if pick.as_ref().is_none_or(|p| first.1 < p.1[0].1) {
                        pick = Some((w, near));
                    }
                }
                // 都接上了，或者剩下的哪个线头都试过了
                let Some((w, mut near)) = pick else { break };
                near.truncate(HOP_TRIES);
                let mut best: Option<(usize, Hop, f64)> = None;
                for &cross in if last { &[true, false][..] } else { &[true] } {
                    for &(i, est) in &near {
                        if best.as_ref().is_some_and(|b| est - 1.0 >= b.2) {
                            break; // 后面的线头更远，比不过了
                        }
                        let a = &ends[i];
                        let cut = best.as_ref().map_or(f64::INFINITY, |b| b.2 - a.open);
                        if let Some(got) = self.hop(a, todo, w, cross, cut) {
                            let total = got.cost + a.open;
                            if best.as_ref().is_none_or(|b| total < b.2) {
                                best = Some((i, got, total));
                            }
                        }
                    }
                    if best.is_some() {
                        break;
                    }
                }
                if let Some((i, got, _)) = best {
                    self.commit(lines, &ends[i], todo, w, got);
                    continue;
                }
                failed.extend(near.iter().map(|q| (w, ends[q.0].id)));
                let n = fails.entry(w).or_default();
                *n += near.len();
                if *n >= HOP_GIVE_UP {
                    todo.retain(|&q| q != w);
                    later.push(w);
                }
            }
            // 第二遍：放一边的、没线头可试的都再来
            todo.append(&mut later);
            failed.clear();
            fails.clear();
        }
    }
    /// 这一回铺的收下来，退回没铺的样子
    fn take(&mut self, todo: &[usize], lines: &mut Vec<Line>, start: &Start) -> Laid {
        let lines = std::mem::take(lines);
        self.wants.clone_from(&start.wants);
        self.g.belts.clone_from(&start.belts);
        for k in self.put_new.drain(..) {
            self.obs.belts.remove(&k);
        }
        for k in self.used_new.drain(..) {
            self.used.remove(&k);
        }
        Laid {
            missed: todo.len(),
            len: lines
                .iter()
                .map(|q| toll(&q.cells, &self.tidy))
                .chain(self.coaters.iter().map(|c| {
                    self.fee(c.x, c.y, c.z, from_outside(self.l, c.chain as usize))
                }))
                .sum(),
            lines,
            coaters: std::mem::take(&mut self.coaters),
            stations: std::mem::replace(&mut self.l.stations, start.stations.clone()),
        }
    }
    /// 接物流站的都铺好，返回喷上的。tries 不是 0 时先定串法再铺（plan.rs），最多铺这么多回，取漏得最少、最短的那回；
    /// 都没喷全的再就近接一回比。over：分开接喷不全时，许不许超过一条带的运力
    fn from_stations(&mut self, tries: u32, over: bool) -> HashSet<usize> {
        let all: Vec<usize> = (0..self.wants.len()).collect();
        let mut todo = all.clone();
        let mut lines: Vec<Line> = Vec::new();
        self.prune(&todo);
        if tries == 0 || self.sources().is_empty() {
            self.nearest(&mut todo, &mut lines);
        } else {
            self.heur = Some(Heur::new(&self.g, &[], self.tidy.climb));
            let start = Start {
                wants: self.wants.clone(),
                stations: self.l.stations.clone(),
                belts: self.g.belts.clone(),
            };
            let mut best: Option<Laid> = None;
            let full = |b: &Option<Laid>| b.as_ref().filter(|b| b.missed == 0).map(|b| b.len);
            // 先照运力分开接。分开就喷不全（站口不够）的，再不管运力从头接一遍，漏得更少才用；
            // 不许绕到图外面的那一遍（over 是 false）不这样做，留给放开以后
            let need: f64 = self.wants.iter().map(|w| w.rate).sum();
            let cap = self.cap;
            for limit in [cap, f64::INFINITY] {
                if limit > cap && (full(&best).is_some() || !over || need <= cap + 1e-6) {
                    break;
                }
                self.cap = limit;
                let mut plan = Planner::new(self, &all);
                // 连着几回没变好
                let mut idle = 0;
                for k in 0..=tries {
                    todo.clone_from(&all);
                    let most = full(&best);
                    if most.is_some() && (k == tries || idle >= self.tidy.wait) {
                        break;
                    }
                    let how = match k < tries {
                        true => plan.lay(self, &mut todo, &mut lines, most),
                        false => Lay::Done,
                    };
                    if matches!(how, Lay::Stop) {
                        break;
                    }
                    let done = matches!(how, Lay::Done);
                    if done {
                        self.nearest(&mut todo, &mut lines);
                    }
                    let now = self.take(&todo, &mut lines, &start);
                    let worse = |b: &Laid| (b.missed, b.len) <= (now.missed, now.len);
                    idle += 1;
                    if done && !best.as_ref().is_some_and(worse) {
                        best = Some(now);
                        idle = 0;
                    }
                }
            }
            self.cap = cap;
            let best = best.expect("至少铺了一回");
            lines = best.lines;
            self.coaters = best.coaters;
            self.l.stations = best.stations;
        }
        let mut served = HashSet::default();
        for line in lines {
            self.add_line(line.cells, &line.done, Some(line.station));
            served.extend(line.done);
        }
        served
    }

    // —— 不接站：一条带从图的左右边缘进来，按就近的顺序把喷涂机串到底，接不过去的再另开一条 ——

    fn from_edges(&mut self) -> HashSet<usize> {
        let mut todo: Vec<usize> = (0..self.wants.len()).collect();
        let (w, h) = (self.g.w, self.g.h);
        while !todo.is_empty() {
            let all: Vec<&Seat> = todo.iter().flat_map(|&q| &self.wants[q].seats).collect();
            let n = all.len().max(1) as f64;
            let cx = all.iter().fold(0.0, |a, s| a + s.ix) / n;
            let cy = all.iter().fold(0.0, |a, s| a + s.iy) / n;
            let mut sources: Vec<(f64, Cell, Dir)> = Vec::new();
            for (x, nx) in [(0.0, 1.0), ((w - 1) as f64, -1.0)] {
                for y in (0..h).map(f64::from) {
                    let k = k2(x, y);
                    if self.laid([x, y, 0.0])
                        || self.obs.solid.contains(&k)
                        || self.obs.ground.contains(&k)
                        || self.laid([x + nx, y, 0.0])
                    {
                        continue;
                    }
                    let d = (x - cx).abs() + (y - cy).abs();
                    sources.push((d, [x, y, 0.0], [nx, 0.0]));
                }
            }
            sources.sort_by(|a, b| a.0.total_cmp(&b.0));
            sources.truncate(EDGE_SOURCES);
            let mut best: Option<Thread> = None;
            for &(_, start, dir) in &sources {
                let got = self.thread(&todo, start, dir, best.as_ref());
                self.revert();
                let Some(got) = got.filter(|g| !g.done.is_empty()) else {
                    continue;
                };
                let better = best.as_ref().is_none_or(|b| {
                    (got.done.len(), b.cells.len()) > (b.done.len(), got.cells.len())
                });
                if better {
                    let whole = got.done.len() == todo.len();
                    best = Some(got);
                    if whole {
                        break;
                    }
                }
            }
            let Some(Thread { cells, done }) = best else {
                break; // 没有源头或一台都串不上
            };
            for (w, s) in &done {
                self.seat(*w, s);
            }
            for &c in &cells {
                self.put(c);
            }
            let ws: Vec<usize> = done.iter().map(|d| d.0).collect();
            let start = cells[0];
            self.add_line(cells, &ws, None);
            self.l.ports.push(Port {
                kind: Io::In,
                item_id: ItemKey(self.item.0),
                x: start[0],
                y: start[1],
                rate: ws.iter().fold(0.0, |a, &w| a + self.wants[w].rate),
                leg: None,
                direct: None,
                bus: None,
                seam: None,
                station: None,
                slot: None,
                spray: Some(true),
            });
            todo.retain(|w| !ws.contains(w));
        }
        (0..self.wants.len())
            .filter(|w| !todo.contains(w))
            .collect()
    }
    /// 从一个源头把喷涂机一台台串下去。串不过已有最好那条的 None
    fn thread(
        &mut self,
        all: &[usize],
        start: Cell,
        dir: Dir,
        best: Option<&Thread>,
    ) -> Option<Thread> {
        self.try_set(start, true);
        // 还没接到的取料格先当障碍；上一条线铺过的不算本次的预留格
        let mut held: HashSet<i64> = HashSet::default();
        let key = |c: Cell| k3(c[0], c[1], c[2]);
        let intakes: Vec<Cell> = all
            .iter()
            .flat_map(|&w| self.wants[w].seats.iter().map(Seat::intake))
            .collect();
        for c in intakes {
            if !self.has(c) {
                held.insert(key(c));
                self.try_set(c, true);
            }
        }
        let mut t = Thread {
            cells: vec![start],
            done: Vec::new(),
        };
        let mut dir = dir;
        let mut todo = all.to_vec();
        while !todo.is_empty() {
            let cur = *t.cells.last().expect("有源头");
            // 剩下的全串上也比不过已有的最好那条
            if best.is_some_and(|b| {
                let n = t.done.len() + todo.len();
                n < b.done.len() || (n == b.done.len() && t.cells.len() >= b.cells.len())
            }) {
                return None;
            }
            let dist = |&w: &usize| {
                let seats = self.wants[w].seats.iter();
                seats.fold(f64::INFINITY, |d, s| d.min(s.far(cur)))
            };
            todo.sort_by(|a, b| dist(a).total_cmp(&dist(b)));
            let w = todo.remove(0);
            // 先横穿；横穿不过去时从空的那一侧进来、在取料格上终止
            let got = self
                .step(&todo, w, cur, dir, true, &held)
                .or_else(|| self.step(&todo, w, cur, dir, false, &held));
            let Some(got) = got else { continue };
            for &c in got.cells.iter().chain(&got.seat.head()) {
                held.remove(&key(c));
            }
            for &c in &got.cells {
                self.try_set(c, true);
            }
            t.cells.extend(&got.cells);
            dir = got.dir;
            t.done.push((w, got.seat));
            let mut dead = got.dead;
            // 顺路：现在停在别的要喷的带的取料格上（方向横穿），再往前走一格就把那台也喂上
            while !dead {
                let cur = *t.cells.last().expect("有格");
                let on = |s: &Seat| s.intake() == cur && s.crosses(dir);
                let Some(i) = todo
                    .iter()
                    .position(|&q| self.wants[q].seats.iter().any(on))
                else {
                    break;
                };
                let q = todo.remove(i);
                let seats = &self.wants[q].seats;
                let seat = seats.iter().find(|s| s.intake() == cur);
                let seat = seat.expect("刚找到").clone();
                for c in seat.head() {
                    held.remove(&key(c));
                    self.try_set(c, true);
                }
                t.done.push((q, seat));
                let n = [cur[0] + dir[0], cur[1] + dir[1], cur[2]];
                if !self.inside(n) || self.has(n) || self.solid(n) {
                    dead = true;
                    break;
                }
                held.remove(&key(n));
                self.try_set(n, true);
                t.cells.push(n);
            }
            if dead {
                break; // 死胡同终点：这条线到头了
            }
        }
        Some(t)
    }
    /// 从 cur 接到 w 能骑的第一个位置。接成的头顶两层留着挡上
    fn step(
        &mut self,
        todo: &[usize],
        w: usize,
        cur: Cell,
        dir: Dir,
        cross: bool,
        held: &HashSet<i64>,
    ) -> Option<Hop> {
        let is_held = |c: Cell| held.contains(&k3(c[0], c[1], c[2]));
        for i in 0..self.wants[w].seats.len() {
            let s = self.wants[w].seats[i].clone();
            if !is_held(s.intake()) {
                continue;
            }
            let head: Vec<Cell> = s.head().into_iter().filter(|&c| !self.has(c)).collect();
            for &c in &head {
                self.try_set(c, true);
            }
            let mut got: Option<Hop> = None;
            for &d in if cross { &s.perps } else { &s.half } {
                let p = s.before(d);
                let b = cross.then(|| s.after(d));
                if self.has(p) || self.solid(p) || b.is_some_and(|b| self.solid(b)) {
                    continue;
                }
                // 出口那格正好是另一条要喷的带的取料格、而且也是横穿：可以接着穿过去
                let through = |b: Cell| is_held(b) && self.wanted(todo, b, Some(d), w);
                if b.is_some_and(|b| self.has(b) && !through(b)) {
                    continue;
                }
                let free = b.filter(|&b| !self.has(b));
                if let Some(b) = free {
                    self.try_set(b, true);
                }
                let lim = got.as_ref().map_or(f64::INFINITY, |g| g.cost);
                let path = self.find(cur, p, dir, d, lim);
                if let Some(b) = free {
                    self.try_set(b, false);
                }
                if let Route::Path { cells, cost } = path {
                    if got.is_none() || cost < lim {
                        let mut run: Vec<Cell> =
                            cells[1..].iter().map(|c| c.map(f64::from)).collect();
                        run.push(s.intake());
                        run.extend(b);
                        got = Some(Hop {
                            seat: s.clone(),
                            cells: run,
                            cost,
                            dir: d,
                            dead: b.is_none(),
                        });
                    }
                }
            }
            self.try_set(s.intake(), true);
            if got.is_some() {
                return got;
            }
            for &c in &head {
                self.try_set(c, false);
            }
        }
        None
    }
}

/// 从一个边缘源头串出来的一条带
struct Thread {
    cells: Vec<Cell>,
    done: Vec<(usize, Seat)>,
}
