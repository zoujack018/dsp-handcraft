//! 带上集装（src/plan/addons.js 的 stackPilers、pilerRoom）：产物带一条运的超过单条带的运力时，沿流向数每分钟占多少格位，
//! 快满了就放一台自动集装机；要放的那格头顶有高架时，把头顶那几截抬高或绕开再放。
use super::addons::{stack_chain, AddonOpts, Env};
use super::cells::{k2, k3, HashMap, HashSet};
use super::path::{dir_index, obstacles, with_finder, Ask, Grid, Obstacles, Route, CLIMB, PATH_BUDGET, TURN};
use super::stations::{body_cells, disk_ring};
use crate::piling::{pile_once, slots_of, take_items, Cargo, STACK_AT};
use crate::shared::zone_ew;
use data::rules::piler::PILER_OVER;
use data::{disk_reach, power_cells, ItemId, SUBSTATION};
use model::ids::ItemKey;
use model::layout::{Cell, Io, Layout, Leg, Part};
use model::Graph;

/// 让位的带子、增产剂带最高走到第 6 层（和接站的线一样）
pub(super) const MAX_Z: i32 = 6;
/// 头顶那条带从压着的那几节往两头各放开几节重走，依次试
const ROOM_SPAN: [usize; 6] = [3, 2, 1, 4, 5, 6];
/// 重走的那一截最多比原来贵这么多
const ROOM_EXTRA: f64 = 30.0;

/// reservePower：先替供电选好的设施位记进障碍（设施占的格全挡，配电站顶盘那一圈里那几层不走带子）
pub(super) fn reserve_power(graph: &Graph, l: &Layout, obs: &mut Obstacles) {
    let Some(r) = &l.power_reserve else { return };
    let item = ItemId(r.item_id.unwrap_or(0));
    let reach = disk_reach(zone_ew(graph, &l.pos).unwrap_or(1.0));
    for n in &r.nodes {
        obs.solid
            .extend(power_cells(item, n.x, n.y).iter().map(|c| k2(c[0], c[1])));
        if item == SUBSTATION {
            disk_ring(n, reach, MAX_Z, |x, y, z| {
                obs.belts.insert(k3(x, y, z));
            });
        }
    }
}

/// 集装一遍的结果
struct Pass {
    /// 放不下的说明（没有是空的）
    short: String,
    chains: HashSet<usize>,
    notes: Vec<String>,
}

/// 带上集装。放不下的返回说明（空的是都放下了）
pub(super) fn stack(
    graph: &Graph,
    l: &mut Layout,
    env: &mut Env,
    o: &AddonOpts,
    notes: &mut Vec<String>,
) -> String {
    let mut res = pass(l, env, o, None);
    // 放不下：多半是头顶一路压着别的高架。挪开再放一遍，只动放不下的那几条链；还是放不下就全撤回去
    if !res.short.is_empty() && o.room && l.feasible && l.no_lift != Some(true) {
        let kept = std::mem::take(&mut env.pilers);
        env.used.clear();
        if l.power_reserve.is_none() {
            if let Some(f) = o.room_reserve {
                f(l);
            }
        }
        let mut room = Room::new(graph, l, res.chains.clone());
        let mut again = pass(l, env, o, Some(&mut room));
        if again.short.is_empty() {
            let (belts, air, moved) = room.delta(l);
            l.belts += belts;
            l.air_belts += air;
            if moved > 0 {
                again.notes.push(format!(
                    "给自动集装机让位：头顶的 {moved} 截高架带抬高一层或绕到旁边了"
                ));
            }
            res = again;
        } else {
            room.rollback(l, env, 0);
            env.used.clear();
            for p in &kept {
                for j in [-1.0, 0.0, 1.0] {
                    env.used.insert(k2(p.x + j * p.dx, p.y + j * p.dy));
                }
            }
            env.pilers = kept;
        }
    }
    notes.append(&mut res.notes);
    res.short
}

/// 上一台集装机之后能放、没放的一格，和到那儿时带上的货物
struct Back {
    k: usize,
    c: Cargo,
    fresh: f64,
    /// 要先把头顶的带挪开
    clear: bool,
}

/// 除了放下的那几台（set：第几格），还缺在哪几处：沿流向走，哪一格一放料就超，就当它上游紧挨着有一台，接着走。
/// 返回的点在那一格上游一格半
fn lacking(m: &[Cell], ev: &HashMap<i64, Vec<f64>>, set: &[usize], cap: f64, layers: f64) -> Vec<[f64; 2]> {
    let mut out = Vec::new();
    let (mut c, mut fresh): (Cargo, f64) = ([0.0; 5], f64::INFINITY);
    for (k, &[x, y, z]) in m.iter().enumerate() {
        if set.contains(&k) {
            (c, fresh) = (pile_once(&c, cap, fresh), 0.0);
        }
        let Some(es) = ev.get(&k2(x, y)).filter(|_| z == 0.0) else { continue };
        let put = |c: &mut Cargo, fresh: &mut f64| {
            for &e in es.iter().filter(|&&e| e > 0.0) {
                c[layers as usize] += e / layers;
                *fresh += e / layers;
            }
            for &e in es.iter().filter(|&&e| e < 0.0) {
                take_items(c, -e);
            }
        };
        let was = (c, fresh);
        put(&mut c, &mut fresh);
        if slots_of(&c) > cap + 1e-6 && k > 0 {
            let (dx, dy) = (x - m[k - 1][0], y - m[k - 1][1]);
            out.push([x - 1.5 * dx, y - 1.5 * dy]);
            (c, fresh) = (pile_once(&was.0, cap, was.1), 0.0);
            put(&mut c, &mut fresh);
        }
    }
    out
}

fn pass(l: &mut Layout, env: &mut Env, o: &AddonOpts, mut room: Option<&mut Room>) -> Pass {
    let (cap, layers) = (o.stack_cap, o.sorter_stack);
    let mut seg_chain: HashMap<u32, usize> = HashMap::default();
    for (ci, ch) in l.chains.iter().enumerate() {
        if stack_chain(l, ci, cap * layers) {
            for p in &ch.parts {
                if let Part::Seg(s) = p {
                    seg_chain.insert(*s, ci);
                }
            }
        }
    }
    // 同一台工厂在这一段同一个方向有几根分拣器时平分
    let mut same: HashMap<(u32, &str, u32, Io), f64> = HashMap::default();
    let seg = |s: &model::layout::Sorter| s.seg_id.expect("分拣器要有段");
    for s in &l.sorter_list {
        *same.entry((seg(s), &s.bid, s.building, s.io)).or_default() += 1.0;
    }
    // 要集装的链 → 格 → 放（正）、取（负）
    let mut events: HashMap<usize, HashMap<i64, Vec<f64>>> = HashMap::default();
    for s in &l.sorter_list {
        let Some(&ci) = seg_chain.get(&seg(s)) else {
            continue;
        };
        let sg = &l.segments[seg(s) as usize];
        let Some(tap) = sg.taps.iter().find(|t| t.bid == s.bid && t.io == s.io) else {
            continue;
        };
        let sign = if s.io == Io::Out { 1.0 } else { -1.0 };
        let n = same[&(seg(s), s.bid.as_str(), s.building, s.io)];
        events
            .entry(ci)
            .or_default()
            .entry(k2(s.col, sg.y))
            .or_default()
            .push(sign * tap.rate / n);
    }
    drop(same);
    let mut out = Pass {
        short: String::new(),
        chains: HashSet::default(),
        notes: Vec::new(),
    };
    let mut short = Vec::new();
    let mut count: Vec<(ItemKey, u32)> = Vec::new();
    for ci in 0..env.tiles.len() {
        let Some(ev) = events.get(&ci) else { continue };
        let item = l.chains[ci].item_id;
        let mut peak = 0.0;
        let mut bust: Vec<[f64; 2]> = Vec::new(); // 哪几处没地方放集装机（给局部修补：往上游挪一格半，正好是该拉开的那一侧）
        // 主链和劈开的死胡同那一半各走一遍（让位不动自己这条链）
        let t = &env.tiles[ci];
        let paths: Vec<Vec<Cell>> = std::iter::once(&t.main).chain(&t.extra).cloned().collect();
        for m in &paths {
            let mut c: Cargo = [0.0; 5];
            let mut fresh = f64::INFINITY; // 上一台之后新放上来的单个物品
            let mut want = false;
            let mut backs: Vec<Back> = Vec::new();
            let mut set: Vec<usize> = Vec::new(); // 放下的那几台在第几格
            let mut over = false;
            let mut k = 0;
            while k < m.len() {
                let [x, y, z] = m[k];
                let fits = k >= 1 && k + 1 < m.len() && env.piler_fits(m, k);
                let open = fits
                    && env.free(x, y)
                    && !env.span.contains(&k2(x, y))
                    && env.piler_sides(m, k);
                let clear = fits
                    && !open
                    && room.as_ref().is_some_and(|r| {
                        r.chains.contains(&ci) && env.bare(x, y) && !env.span.contains(&k2(x, y))
                    });
                let mut put =
                    |k: usize, env: &mut Env, l: &mut Layout, room: &mut Option<&mut Room>| {
                        env.add_piler(ci, item, m, k);
                        // 集装机沿流向前后各伸进邻格大半格
                        for c in &m[k - 1..=k + 1] {
                            env.used.insert(k2(c[0], c[1]));
                        }
                        match count.iter_mut().find(|q| q.0 == item) {
                            Some(q) => q.1 += 1,
                            None => count.push((item, 1)),
                        }
                        if let Some(r) = room.as_deref_mut() {
                            r.guard(l, m, k);
                        }
                    };
                if open || clear {
                    let next = want.then(|| pile_once(&c, cap, fresh));
                    let helps = next.is_some_and(|n| slots_of(&c) - slots_of(&n) > cap / 100.0);
                    let placed = helps
                        && (open
                            || room
                                .as_deref_mut()
                                .is_some_and(|r| r.clear(l, env, ci, m, k)));
                    if placed {
                        put(k, env, l, &mut room);
                        set.push(k);
                        (c, fresh, want) = (next.expect("有用才放"), 0.0, false);
                        backs.clear();
                    } else if open || !helps {
                        backs.push(Back { k, c, fresh, clear });
                    }
                }
                if let Some(es) = ev.get(&k2(x, y)).filter(|_| z == 0.0) {
                    // 放料 e 个是 e ÷ layers 个 layers 层的货物
                    for &e in es.iter().filter(|&&e| e > 0.0) {
                        c[layers as usize] += e / layers;
                        fresh += e / layers;
                    }
                    for &e in es.iter().filter(|&&e| e < 0.0) {
                        take_items(&mut c, -e);
                    }
                }
                let slots = slots_of(&c);
                // 超了运力还没等到能放的格：退回上一台之后最近一格能放的，从那儿重走
                if slots > cap + 1e-6 && !backs.is_empty() {
                    let mut at = None;
                    while let Some(b) = backs.pop() {
                        let next = pile_once(&b.c, cap, b.fresh);
                        #[allow(clippy::neg_cmp_op_on_partial_ord)]
                        if !(slots_of(&b.c) - slots_of(&next) > cap / 100.0) {
                            break; // 再往上游更没用
                        }
                        if !b.clear
                            || room
                                .as_deref_mut()
                                .is_some_and(|r| r.clear(l, env, ci, m, b.k))
                        {
                            at = Some((b.k, next));
                            break;
                        }
                    }
                    backs.clear();
                    if let Some((b, next)) = at {
                        put(b, env, l, &mut room);
                        set.push(b);
                        (c, fresh, want) = (next, 0.0, false);
                        k = b + 1;
                        continue;
                    }
                }
                over |= slots > cap + 1e-6;
                if slots > peak {
                    peak = slots;
                }
                if slots > cap * STACK_AT + 1e-6 {
                    want = true;
                }
                k += 1;
            }
            if over {
                bust.extend(lacking(m, ev, &set, cap, layers));
            }
        }
        if peak > cap + 1e-6 {
            super::hurt::note(l, "belt", &bust);
            short.push(format!(
                "{}（有一段单个物品 {}/分）",
                env.names.of(item),
                jsmath::number_to_string(jsmath::round(peak))
            ));
            out.chains.insert(ci);
        }
    }
    if !short.is_empty() {
        out.short = format!(
            "{}带上放不下够用的自动集装机，超过一条带的运力 {}/分",
            short.join("、"),
            jsmath::number_to_string(cap)
        );
    }
    out.notes = count
        .iter()
        .map(|&(id, n)| {
            format!(
                "{}带上放了 {n} 台自动集装机（带运力不够一条带时集装）",
                env.names.of(id)
            )
        })
        .collect();
    out
}

/// 接线的哪一截
#[derive(Clone, Copy, PartialEq, Eq, Hash)]
enum Half {
    Stub,
    Cells,
}

fn half(leg: &Leg, part: Half) -> &[Cell] {
    match part {
        Half::Stub => leg.stub().unwrap_or(&[]),
        Half::Cells => &leg.cells,
    }
}
fn set_half(leg: &mut Leg, part: Half, v: Vec<Cell>) -> Vec<Cell> {
    match part {
        Half::Stub => std::mem::replace(leg.stub_mut().expect("有站线"), v),
        Half::Cells => std::mem::replace(&mut leg.cells, v),
    }
}

/// 头顶的一节带子
#[derive(Clone, Copy)]
struct Over {
    leg: usize,
    part: Half,
    i: usize,
    z: f64,
}

/// 改动记账，没挪成或者最后还是放不下时倒着撤回去
enum Edit {
    Belt {
        c: i64,
        belt: bool,
        real: bool,
    },
    Leg {
        leg: usize,
        part: Half,
        old: Vec<Cell>,
        level: f64,
    },
}

/// 给集装机让位（pilerRoom）：只挪接线（高架、站线；站口那三节不动），不挪要集装的这条链自己的
struct Room {
    chains: HashSet<usize>,
    obs: Obstacles,
    g: Grid,
    /// 接线 → 它在哪条链上
    chain_of: HashMap<usize, usize>,
    above: HashMap<i64, Vec<Over>>,
    log: Vec<Edit>,
    /// 接线改过、逐格还没跟上的链
    touched: HashSet<usize>,
}

fn flat(a: Cell, b: Cell) -> bool {
    a[2] == b[2] && (a[0] - b[0]).abs() + (a[1] - b[1]).abs() == 1.0
}

/// 一截带子按寻路的算法值多少
fn cost_of(v: &[Cell], a: usize, b: usize) -> f64 {
    let mut cost = 0.0;
    for i in a..b {
        let (p, q) = (v[i], v[i + 1]);
        if p[0] == q[0] && p[1] == q[1] {
            cost += 4.0 * (q[2] - p[2]).abs();
        } else {
            cost += 1.0 + 0.12 * p[2];
        }
        if i > a {
            let o = v[i - 1];
            let turn = p[0] - o[0] != q[0] - p[0] || p[1] - o[1] != q[1] - p[1];
            if flat(o, p) && flat(p, q) && turn {
                cost += 2.0;
            }
        }
    }
    cost
}

impl Room {
    fn new(graph: &Graph, l: &Layout, chains: HashSet<usize>) -> Room {
        let mut obs = obstacles(graph, l);
        for s in &l.stations {
            body_cells(s.x, s.y, |x, y| {
                obs.solid.insert(k2(x, y));
            });
        }
        reserve_power(graph, l, &mut obs);
        let g = Grid::new(&obs, l.width as i32, l.height as i32, MAX_Z);
        let mut chain_of = HashMap::default();
        for (ci, ch) in l.chains.iter().enumerate() {
            for p in &ch.parts {
                if let Part::Leg(i) = p {
                    chain_of.insert(*i as usize, ci);
                }
            }
        }
        let mut r = Room {
            chains,
            obs,
            g,
            chain_of,
            above: HashMap::default(),
            log: Vec::new(),
            touched: HashSet::default(),
        };
        r.scan(l);
        r
    }
    fn scan(&mut self, l: &Layout) {
        self.above.clear();
        for (leg, q) in l.legs.iter().enumerate() {
            for part in [Half::Stub, Half::Cells] {
                for (i, c) in half(q, part).iter().enumerate().filter(|(_, c)| c[2] > 0.0) {
                    let at = self.above.entry(k2(c[0], c[1])).or_default();
                    at.push(Over {
                        leg,
                        part,
                        i,
                        z: c[2],
                    });
                }
            }
        }
    }
    fn mark(&mut self, c: i64, on: bool) {
        if on {
            self.obs.belts.insert(c);
        } else {
            self.obs.belts.remove(&c);
        }
        if let Some(i) = self.g.key3(c) {
            self.g.belts[i] = on;
        }
    }
    fn set(&mut self, [x, y, z]: Cell, on: bool, real: bool) {
        let c = k3(x, y, z);
        self.log.push(Edit::Belt {
            c,
            belt: self.obs.belts.contains(&c),
            real: self.obs.real.contains(&c),
        });
        self.mark(c, on);
        if real {
            if on {
                self.obs.real.insert(c);
            } else {
                self.obs.real.remove(&c);
            }
        }
    }
    /// 逐格、每格头顶有哪几层跟上改过的接线
    fn sync(&mut self, l: &Layout, env: &mut Env) {
        if self.touched.is_empty() {
            return;
        }
        self.scan(l);
        for ci in std::mem::take(&mut self.touched) {
            env.tiles[ci] = l.chain_tiles(&l.chains[ci]);
        }
        env.scan_air();
    }
    fn rollback(&mut self, l: &mut Layout, env: &mut Env, to: usize) {
        while self.log.len() > to {
            match self.log.pop().expect("还有") {
                Edit::Leg {
                    leg,
                    part,
                    old,
                    level,
                } => {
                    set_half(&mut l.legs[leg], part, old);
                    l.legs[leg].level = level;
                    self.touched.extend(self.chain_of.get(&leg));
                }
                Edit::Belt { c, belt, real } => {
                    self.mark(c, belt);
                    if real {
                        self.obs.real.insert(c);
                    } else {
                        self.obs.real.remove(&c);
                    }
                }
            }
        }
        self.sync(l, env);
    }
    /// 集装机压着的 3 格（上游、它自己、下游）头顶太低的那几层挡上
    fn guard(&mut self, _l: &Layout, m: &[Cell], k: usize) {
        for (c, over) in m[k - 1..=k + 1].iter().zip(PILER_OVER) {
            let mut z = 1.0;
            while z < over {
                if !self.obs.belts.contains(&k3(c[0], c[1], z)) {
                    self.set([c[0], c[1], z], true, false);
                }
                z += 1.0;
            }
        }
    }
    /// 把 m[k] 前后这 3 格头顶太低的带子挪开。没挪成的不留痕迹
    fn clear(&mut self, l: &mut Layout, env: &mut Env, ci: usize, m: &[Cell], k: usize) -> bool {
        let win = &m[k - 1..=k + 1];
        // 压着的：按接线的哪一截归到一起，记压着的是第几节到第几节
        let mut hits: Vec<(usize, Half, usize, usize)> = Vec::new();
        let mut n = 0i32;
        for (c, over) in win.iter().zip(PILER_OVER) {
            for e in self.above.get(&k2(c[0], c[1])).into_iter().flatten() {
                if e.z >= over {
                    continue;
                }
                if e.z.fract() != 0.0 || self.chain_of.get(&e.leg) == Some(&ci) {
                    return false;
                }
                match hits.iter_mut().find(|h| h.0 == e.leg && h.1 == e.part) {
                    Some(h) => (h.2, h.3) = (h.2.min(e.i), h.3.max(e.i)),
                    None => hits.push((e.leg, e.part, e.i, e.i)),
                }
                n += 1;
            }
            let mut z = 1.0;
            while z < over {
                n -= self.obs.real.contains(&k3(c[0], c[1], z)) as i32;
                z += 1.0;
            }
        }
        if n != 0 {
            return false; // 有不是接线的带子压着
        }
        let mark = self.log.len();
        for (leg, part, i0, i1) in hits {
            if !self.reroute(l, win, leg, part, i0, i1, m, k) {
                self.rollback(l, env, mark);
                return false;
            }
        }
        self.guard(l, m, k);
        self.sync(l, env);
        true
    }
    /// 一截重走：在压着的那几节之外找两个接头，中间拆了另找路
    #[allow(clippy::too_many_arguments)]
    fn reroute(
        &mut self,
        l: &mut Layout,
        win: &[Cell],
        leg: usize,
        part: Half,
        i0: usize,
        i1: usize,
        m: &[Cell],
        k: usize,
    ) -> bool {
        let v = half(&l.legs[leg], part).to_vec();
        let lo = if part == Half::Stub { 3 } else { 1 }; // 站口那三节不动；头一节接着别的东西
        let under = |c: Cell| win.iter().any(|w| w[0] == c[0] && w[1] == c[1]);
        let a = ROOM_SPAN.iter().find_map(|&d| {
            let i = i0.checked_sub(d)?;
            (i >= lo && !under(v[i]) && flat(v[i - 1], v[i])).then_some(i)
        });
        let b = ROOM_SPAN
            .iter()
            .map(|d| i1 + d)
            .find(|&i| i + 2 <= v.len() && !under(v[i]) && flat(v[i], v[i + 1]));
        let (Some(a), Some(b)) = (a, b) else {
            return false;
        };
        for &c in &v[a + 1..b] {
            self.set(c, false, true);
        }
        self.guard(l, m, k);
        let int = |c: Cell| c.map(|q| q as i32);
        let dir = |p: Cell, q: Cell| dir_index(q[0] - p[0], q[1] - p[1]);
        let ask = Ask {
            start: int(v[a]),
            end: int(v[b]),
            start_dir: dir(v[a - 1], v[a]).expect("水平走进接头"),
            end_dir: dir(v[b], v[b + 1]),
            ignore: &[],
            cut: cost_of(&v, a, b) + ROOM_EXTRA,
            also: &[],
            budget: PATH_BUDGET,
            climb: CLIMB,
            turn: TURN,
            lean: 1.0,
        };
        let Route::Path { cells, .. } = with_finder(|f| f.find(&self.g, None, &ask)) else {
            return false;
        };
        let cells: Vec<Cell> = cells.iter().map(|c| c.map(f64::from)).collect();
        let mut now = v[..a].to_vec();
        now.extend(&cells);
        now.extend(&v[b + 1..]);
        let q = &mut l.legs[leg];
        let level = q.level;
        if part == Half::Cells {
            q.level = now.iter().fold(0.0, |z, c| jsmath::max(z, c[2]));
        }
        let old = set_half(q, part, now);
        self.log.push(Edit::Leg {
            leg,
            part,
            old,
            level,
        });
        for &c in &cells[1..cells.len() - 1] {
            self.set(c, true, true);
        }
        self.touched.extend(self.chain_of.get(&leg));
        true
    }
    /// 带子节数变了多少、高架的变了多少、挪了几截
    fn delta(&self, l: &Layout) -> (f64, f64, usize) {
        let air = |v: &[Cell]| v.iter().filter(|c| c[2] > 0.0).count() as f64;
        let mut seen: HashSet<(usize, Half)> = HashSet::default();
        let (mut belts, mut high) = (0.0, 0.0);
        for e in &self.log {
            if let Edit::Leg { leg, part, old, .. } = e {
                if seen.insert((*leg, *part)) {
                    let now = half(&l.legs[*leg], *part);
                    belts += now.len() as f64 - old.len() as f64;
                    high += air(now) - air(old);
                }
            }
        }
        (belts, high, seen.len())
    }
}
