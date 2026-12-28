//! 摆放和走线（src/plan/fold/build.js）：上下位置、每段放哪都定了以后，把建筑和段占的格子标上，给喷涂机找地方，剩下的连接交给 route 走。
use std::borrow::Cow;
use std::rc::Rc;

use jsmath::round;

use crate::boxes::power_too_tight;
use crate::coaters::{turned, Look, Spots, TURNS};
use crate::mend::mend;
use crate::model::{Base, Model, Odd, Part, Res};
use crate::power::{self, Gap};
use crate::route::{Router, Step};
use crate::tips::tips;
use crate::vertical::Vert;
use crate::Kit;

const MONITOR_STATION: f64 = 3.6; // 流速监测器离站中心至少这么远（碰撞体）
const ROUNDS: usize = 60; // 一次走线最多重走几轮
const NEARLY: usize = 8; // 没走通时只剩这么几处撞着，没撞的线下一回照着走，不从头来

/// 一段放在哪：第几行、第几层，最左最右的列，往哪走
#[derive(Clone, Copy)]
pub struct Run {
    pub y: i32,
    pub k: i32,
    pub a: i32,
    pub b: i32,
    pub dir: i32,
}
#[derive(Clone, Copy)]
pub struct GapAt {
    pub x: i32,
    pub y0: i32,
    pub y1: i32,
    pub up: bool,
}
/// 一台喷涂机放在哪、骑在哪个高度、背后那格在哪边
#[derive(Clone, Copy, Default)]
pub struct Coat {
    pub x: i32,
    pub y: i32,
    pub k: i32,
    pub back: (i32, i32),
    /// 放下以前这格有没有分拣器的手臂（Site::arm）
    pub under: u8,
}
/// 一台集装机放在哪、流向
#[derive(Clone, Copy, Default)]
pub struct Pile {
    pub x: i32,
    pub y: i32,
    pub d: (i32, i32),
    /// 占上以前，自己那格有没有手臂
    pub under: u8,
}

/// 哪些格占着。走线时整块交给 route；用完还给 Kit，下一回再用
#[derive(Default)]
pub struct Grids {
    /// 走不了的格：高度 × 一层几格 + 行 × 宽 + 列
    block: Vec<u8>,
    /// 建筑占的格，哪个高度都不能走
    body: Vec<u8>,
    /// 分拣器手臂经过的格：1 接地面带，2 接半层带
    arm: Vec<u8>,
    /// 段放在半层的格
    half: Vec<u8>,
}

/// 工地
pub struct Site {
    pub w: i32,
    pub h: i32,
    pub levels: i32,
    block: Vec<u8>,
    pub body: Vec<u8>,
    arm: Vec<u8>,
    half: Vec<u8>,
    /// 放喷涂机以前，半层哪格走不了（mend 把喷涂机收回来时照它还原）
    low: Vec<u8>,
    pub stations: Vec<(i32, i32)>,
    /// 供电设施
    pub nodes: Vec<(i32, i32)>,
    pub runs: Vec<Run>,
    /// 每根分拣器落在第几列
    pub cols: Vec<i32>,
    pub gaps: Vec<GapAt>,
    /// 每组喷涂机：第一台在哪、骑在哪个高度、增产剂带反着走没有
    pub group_at: Vec<(i32, i32, i32, bool)>,
    /// 每台喷涂机、集装机、分流器
    pub coats: Vec<Coat>,
    pub piles: Vec<Pile>,
    pub fans: Vec<(i32, i32)>,
}
impl Site {
    #[inline]
    pub fn inside(&self, x: i32, y: i32) -> bool {
        x >= 0 && y >= 0 && x < self.w && y < self.h
    }
    #[inline]
    fn at(&self, x: i32, y: i32) -> usize {
        (y * self.w + x) as usize
    }
    fn node(&self, x: i32, y: i32, k: i32) -> usize {
        ((k * self.h + y) * self.w + x) as usize
    }
    /// 图里的 (x, y) 在高度 k 走不走得了
    pub fn blocked(&self, x: i32, y: i32, k: i32) -> bool {
        self.block[self.node(x, y, k)] != 0
    }
    /// (x, y) 从高度 k 起往上 n 个半层都空着
    pub fn free(&self, x: i32, y: i32, k: i32, n: i32) -> bool {
        self.inside(x, y) && (k..(k + n).min(self.levels)).all(|k| !self.blocked(x, y, k))
    }
    pub fn fill(&mut self, x: i32, y: i32, k: i32) {
        self.put(x, y, k, 1);
    }
    /// 图里的 (x, y) 在高度 k 占上（1）、空出来（0）
    pub fn put(&mut self, x: i32, y: i32, k: i32, v: u8) {
        if self.inside(x, y) && k < self.levels {
            let n = self.node(x, y, k);
            self.block[n] = v;
        }
    }
    /// 一格一格看，几个高度全走不了的
    pub fn walls(&self) -> Vec<bool> {
        let area = (self.w * self.h) as usize;
        (0..area).map(|i| (0..self.levels as usize).all(|k| self.block[k * area + i] != 0)).collect()
    }
    pub fn solid(&mut self, x: i32, y: i32) {
        if self.inside(x, y) {
            let n = self.at(x, y);
            self.body[n] = 1;
            (0..self.levels).for_each(|k| self.fill(x, y, k));
        }
    }
    /// 图里的一格
    pub fn arm(&self, x: i32, y: i32) -> u8 {
        self.arm[self.at(x, y)]
    }
    pub fn set_arm(&mut self, x: i32, y: i32, v: u8) {
        let n = self.at(x, y);
        self.arm[n] = v;
    }
    /// 不算喷涂机，这格半层走不走得了
    pub fn low(&self, x: i32, y: i32) -> bool {
        self.low.get(self.at(x, y)).is_some_and(|&b| b != 0)
    }
    pub fn set_low(&mut self, x: i32, y: i32, on: bool) {
        let n = self.at(x, y);
        if let Some(b) = self.low.get_mut(n) {
            *b = on as u8;
        }
    }
    pub fn set_half(&mut self, x: i32, y: i32, on: bool) {
        let n = self.at(x, y);
        self.half[n] = on as u8;
    }
    /// 这格这个高度的编号（JS 的，Router 收的就是它）
    pub fn slot(&self, x: i32, y: i32, k: i32) -> usize {
        self.node(x, y, k)
    }
    pub fn half(&self, x: i32, y: i32) -> bool {
        self.half[self.at(x, y)] != 0
    }
    /// 会挪的各在哪
    pub fn things(&self) -> Vec<(Thing, i32, i32)> {
        let g = self.group_at.iter().enumerate().map(|(i, g)| (Thing::Group(i), g.0, g.1));
        let q = self.piles.iter().enumerate().map(|(i, q)| (Thing::Piler(i), q.x, q.y));
        let f = self.fans.iter().enumerate().map(|(i, f)| (Thing::Fan(i), f.0, f.1));
        g.chain(q).chain(f).collect()
    }
}

/// 会挪地方的：第几组喷涂机、第几台集装机、第几台分流器
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Thing {
    Group(usize),
    Piler(usize),
    Fan(usize),
}
/// 没摆成、没走通
pub struct Fail {
    pub why: Cow<'static, str>,
    /// 出事的地方
    pub at: Vec<(f64, f64)>,
    /// 没路的是哪条线，连着哪几样
    pub dead: Option<usize>,
    pub dead_things: Vec<Thing>,
    /// 哪组喷涂机放不下
    pub stuck_group: Option<usize>,
    /// 供电不管带子也补不齐
    pub dark: bool,
    /// 走线前看过供电了，补得齐
    pub probed: bool,
    /// 都摆好了的：会挪的各在哪
    pub things: Vec<(Thing, i32, i32)>,
    /// 只剩几处撞着（NEARLY）：走到一半的线，下一回接着走
    pub walked: Option<Rc<Walked>>,
}
impl Fail {
    pub fn new(why: impl Into<Cow<'static, str>>, at: Vec<(f64, f64)>) -> Fail {
        Fail { why: why.into(), at, dead: None, dead_things: Vec::new(), stuck_group: None, dark: false, probed: false, things: Vec::new(), walked: None }
    }
}
pub type Placed = Result<(), Fail>;

/// 一条线的一头可以在哪：格和高度；起点往哪边出发、终点只能从哪边进来（-1 都行）；终点不能从哪边进来（-1 没有）；头一步要平着；加价；
/// 占的站口（-1 没有）；站、分流器的口号，不接站的图的口在第几行（-1 都没有）；接到建筑里的那格
#[derive(Clone, Copy)]
pub struct End {
    pub x: i32,
    pub y: i32,
    pub k: i32,
    dir: i32,
    not: i32,
    flat: bool,
    cost: f64,
    port: i32,
    slot: i32,
    row: i32,
    wall: (i32, i32, i32),
}
impl End {
    fn new(x: i32, y: i32, k: i32, dir: i32, flat: bool) -> End {
        End { x, y, k, dir, not: -1, flat, cost: 0.0, port: -1, slot: -1, row: -1, wall: (0, 0, 0) }
    }
    /// 顺着走的方向往前（n = 1）、往后（-1）那一格。只问方向定死的
    pub fn beyond(&self, n: i32) -> (i32, i32, i32) {
        let (dx, dy) = TURNS.get(self.dir as usize).copied().unwrap_or((0, 0));
        (self.x + n * dx, self.y + n * dy, self.k)
    }
    /// 交给 Router 的样子
    pub fn row(&self, site: &Site) -> [f64; 6] {
        [site.node(self.x, self.y, self.k) as f64, self.dir as f64, self.not as f64, self.flat as u32 as f64, self.cost, self.port as f64]
    }
}
/// 每条带上挨着的两样东西之间要走的一条线：两头可以在哪，估多长，连着哪几样会挪的
pub struct Net {
    pub src: Vec<End>,
    pub dst: Vec<End>,
    length: i32,
    things: Vec<Thing>,
}
/// 走好的：用了哪个起点、哪个终点，经过的格 (x, y, 高度)
struct Path {
    from: usize,
    to: usize,
    cells: Vec<(i32, i32, i32)>,
}
/// 走过的线，挪过一点还能照着走。straight：走通了、都取直了；没走通的，撞着的那几条是空的
pub struct Walked {
    nets: Vec<Net>,
    paths: Vec<Path>,
    straight: bool,
}
impl Walked {
    /// order：几条带之间换过喂法的，从头数下来各是第几条线
    fn take(router: &Router, site: &Site, nets: Vec<Net>, straight: bool, order: Option<Vec<usize>>) -> Rc<Walked> {
        let (w, area) = (site.w as usize, (site.w * site.h) as usize);
        let path = |i: usize| {
            let (from, to, cells) = router.path(i);
            let cells = if straight || !router.hit(i) { cells.map(|n| ((n % area % w) as i32, (n % area / w) as i32, (n / area) as i32)).collect() } else { Vec::new() };
            Path { from: from as usize, to: to as usize, cells }
        };
        let Some(order) = order else {
            let paths = (0..nets.len()).map(path).collect();
            return Rc::new(Walked { nets, paths, straight });
        };
        let mut nets: Vec<Option<Net>> = nets.into_iter().map(Some).collect();
        let paths = order.iter().map(|&i| path(i)).collect();
        Rc::new(Walked { nets: order.iter().filter_map(|&i| nets[i].take()).collect(), paths, straight })
    }
}
/// 走通了的工地
pub struct Routed {
    pub site: Site,
    pub gap: Gap,
    pub walked: Rc<Walked>,
    /// 改过喂喷涂机的先后的话，每条带现在经过的（mend）
    pub chains: Option<Vec<Vec<Part>>>,
}

/// 怎么摆：段、分拣器放在哪，留着的供电设施各在第几行（夹在行里的不看），额外要先占住的，走线用几个高度，喷涂机这些怎么放
pub struct Layout<'a> {
    pub p: &'a Model,
    pub v: &'a Vert,
    pub runs: Vec<Run>,
    pub cols: Vec<i32>,
    pub keep: &'a [bool],
    pub floats: Vec<Option<i32>>,
    pub more: &'a [(i32, i32)],
    pub levels: i32,
    pub spots: &'a Spots,
    /// 工厂、站、供电都在原图的位置：它们之间不用再查
    pub drawn: bool,
}
/// probe 走线前先看供电补不补得齐；like 上一回走的（同一份底子，挪过一点），能照走的线照走；doubt 上一回没路的是哪条线，先走它；trim 走通了把带子打磨短；lamps 上一回补好的供电在哪，多半还补在那儿
pub struct Try<'a> {
    pub trim: bool,
    pub probe: bool,
    pub like: Option<&'a Walked>,
    pub doubt: Option<usize>,
    pub lamps: &'a [(i32, i32)],
    /// 打磨时几条增产剂带换不换着喂
    pub swap: bool,
}

/// 只摆不走，看看供电差哪些；摆不下是 None
pub fn look(kit: &mut Kit, l: Layout) -> Res<Option<Gap>> {
    let (p, v) = (l.p, l.v);
    Ok(place(kit, l)?.ok().map(|mut site| {
        let g = power::gap(kit, p, v, &site);
        kit.take_back(&mut site);
        g
    }))
}

/// 摆好、走线
pub fn build(kit: &mut Kit, l: Layout, t: Try) -> Res<Result<Routed, Fail>> {
    let (p, v) = (l.p, l.v);
    let mut site = match place(kit, l)? {
        Ok(site) => site,
        Err(f) => return Ok(Err(f)),
    };
    let r = route(kit, p, v, &mut site, t)?;
    kit.take_back(&mut site);
    Ok(r.map(|(gap, walked, chains)| Routed { site, gap, walked, chains }))
}

impl Kit {
    fn take_back(&mut self, s: &mut Site) {
        self.grids = Grids { block: std::mem::take(&mut s.block), body: std::mem::take(&mut s.body), arm: std::mem::take(&mut s.arm), half: std::mem::take(&mut s.half) };
    }
}

fn place(kit: &mut Kit, l: Layout) -> Res<Result<Site, Fail>> {
    let (p, v, spots) = (l.p, l.v, l.spots);
    let (keep, floats, more, drawn) = (l.keep, l.floats, l.more, l.drawn);
    let mut site = new_site(kit, p, v, l.levels, l.runs, l.cols);
    let mut steps = || -> Res<Placed> {
        if let Err(f) = place_power(p, v, &mut site, keep, &floats, more, drawn)? {
            return Ok(Err(f));
        }
        let mut go = || -> Placed {
            lay_runs(&mut site)?;
            raise_arms(p, v, &mut site)?;
            block_gaps(p, v, &mut site);
            hold_doors(&p.base, &mut site)?;
            let area = (site.w * site.h) as usize;
            site.low.extend_from_slice(site.block.get(area..2 * area).unwrap_or(&[]));
            let mut look = Look { p, v, hits: &mut kit.hits, around: &kit.around, spots, strict: kit.sharp };
            look.coaters(&mut site)?;
            look.pilers(&mut site, drawn)?;
            look.fans(&mut site)
        };
        Ok(go())
    };
    let r = steps();
    if !matches!(r, Ok(Ok(()))) {
        kit.take_back(&mut site);
    }
    Ok(r?.map(|()| site))
}

/// 走通了：供电还缺什么，走好的线，改过的话每条带现在经过的
type Done = (Gap, Rc<Walked>, Option<Vec<Vec<Part>>>);

fn route(kit: &mut Kit, p: &Model, v: &Vert, site: &mut Site, t: Try) -> Res<Result<Done, Fail>> {
    let b = &*p.base;
    let mut nets = nets_of(p, v, site)?;
    // 站口、夹带的出口有好几个高度可选：只走地面的，架着的不算
    nets.iter_mut().flat_map(|n| [&mut n.src, &mut n.dst]).for_each(|l| l.retain(|e| e.k < site.levels));
    if nets.iter().any(|n| n.src.is_empty() || n.dst.is_empty()) {
        return Ok(Err(Fail::new("口全被挡住", Vec::new())));
    }
    let dead = |i: usize, probed: bool| {
        let at = [nets[i].src[0], nets[i].dst[0]].map(|e| (e.x as f64, e.y as f64)).to_vec();
        Ok(Err(Fail { dead: Some(i), dead_things: nets[i].things.clone(), probed, things: site.things(), ..Fail::new("有线没路", at) }))
    };
    let unlit = |g: power::Short| Ok(Err(Fail { dark: true, ..Fail::new("供电盖不全", g.miss) }));

    let ports = b.stations.len() * 12 + if b.edge.is_some() { 2 * site.h as usize } else { 0 } + b.fans.len() * 4;
    kit.router.open(site.w as usize, site.h as usize, site.levels as usize, ports, &site.block).then_some(()).ok_or(Odd)?;
    for n in &nets {
        let [src, dst] = [&n.src, &n.dst].map(|l| l.iter().map(|e| e.row(site)).collect::<Vec<_>>());
        kit.router.net(n.length as f64, &src, &dst).then_some(()).ok_or(Odd)?;
    }
    if let Some(i) = kit.router.cut_off() {
        return dead(i, false);
    }
    let mut gap = t.probe.then(|| power::gap(kit, p, v, site));
    match gap {
        Some(Gap::Short(g)) if g.want.is_none() => return unlit(g), // 走通了也没电，不用走
        _ => (),
    }

    kit.router.sharp = kit.sharp;
    kit.router.start(t.doubt);
    if let Some(old) = t.like {
        for (i, n) in nets.iter().enumerate() {
            if let Some((from, to, cells)) = again(site, n, &old.nets[i], &old.paths[i]) {
                kit.router.follow(i, from, to, &cells, old.straight).then_some(()).ok_or(Odd)?;
            }
        }
    }
    let (finds, pops) = (kit.finds, kit.pops);
    let tally = |kit: &mut Kit| {
        kit.finds = finds + kit.router.finds as f64;
        kit.pops = pops + kit.router.pops as f64;
    };
    let mut how = Step::More;
    for _ in 0..ROUNDS {
        how = kit.router.step();
        tally(kit);
        if how != Step::More || kit.stop() {
            break;
        }
    }
    match how {
        Step::Dead(i) => return dead(i, t.probe),
        Step::More | Step::Stuck => {
            let (n, cells) = kit.router.clashes();
            let at = cells.map(|c| c % (site.w * site.h) as usize).map(|c| ((c % site.w as usize) as f64, (c / site.w as usize) as f64)).collect();
            let n = n.max(1); // 没撞的是有线自己绕回来了，也算一处
            let walked = (n <= NEARLY).then(|| Walked::take(&kit.router, site, nets, false, None));
            return Ok(Err(Fail { probed: t.probe, things: site.things(), walked, ..Fail::new(format!("撞 {n} 处"), at) }));
        }
        Step::Clear => (),
    }
    let (mut chains, mut order) = (None, None);
    if t.trim {
        // 死头往里收，一条条线重走，喷涂机放回最省处
        tips(kit, p, v, site);
        let clock = kit.clock();
        kit.router.polish(clock);
        let m = mend(kit, p, v, site, &mut nets, t.swap)?;
        if m.any {
            kit.router.polish(clock);
        }
        (chains, order) = m.chains.unzip();
    } else {
        kit.router.straighten();
    }
    if let Some((net, fits)) = room_for(p, site, t.lamps) {
        kit.router.leave_room(net, &fits);
    }
    tally(kit);
    let gap = gap.take().unwrap_or_else(|| power::gap(kit, p, v, site));
    match gap {
        Gap::Short(g) if g.want.is_none() => return unlit(g),
        _ => (),
    }
    Ok(Ok((gap, Walked::take(&kit.router, site, nets, true, order), chains)))
}

/// 一条线两头一起挪了几格、中间没有新挡着的，就整条跟着挪。old、was 是上一回的线和走法（空的要重走）。返回用第几个起点、终点，经过的格
fn again(site: &Site, net: &Net, old: &Net, was: &Path) -> Option<(usize, usize, Vec<f64>)> {
    if was.cells.is_empty() {
        return None;
    }
    let same = |list: &[End], before: &[End], i: usize| {
        let s = &before[i];
        if s.slot < 0 && s.row < 0 {
            return (i < list.len()).then_some(i);
        }
        list.iter().position(|q| q.slot == s.slot && q.row == s.row && q.k == s.k)
    };
    let from = same(&net.src, &old.src, was.from)?;
    let to = same(&net.dst, &old.dst, was.to)?;
    let (a, b, c, d) = (&old.src[was.from], &old.dst[was.to], &net.src[from], &net.dst[to]);
    let (dx, dy) = (c.x - a.x, c.y - a.y);
    if dx != d.x - b.x || dy != d.y - b.y || c.k != a.k || d.k != b.k {
        return None;
    }
    let n = was.cells.len();
    let cells = was.cells.iter().enumerate().map(|(i, &(x, y, k))| {
        let (x, y) = (x + dx, y + dy);
        let inner = i > 0 && i + 1 < n;
        (site.inside(x, y) && !(inner && site.blocked(x, y, k))).then(|| site.node(x, y, k) as f64)
    });
    Some((from, to, cells.collect::<Option<_>>()?))
}

/// 流速监测器放在成品进站那条线上：要在供电范围里，离站身够远。返回是第几条线、每格放不放得下；没有这条线就不留
fn room_for(p: &Model, site: &Site, lamps: &[(i32, i32)]) -> Option<(usize, Vec<u8>)> {
    let b = &*p.base;
    let (watch, power) = (b.watch?, b.power.as_ref()?);
    // 每条带的线挨着编号：前面几条带一共几截，再到这条带的最后一截
    let legs = |c: &Vec<Part>| c.len().saturating_sub(1);
    let net = legs(b.chains.get(watch)?).checked_sub(1)? + b.chains[..watch].iter().map(legs).sum::<usize>();
    let cover2 = power.cover * power.cover;
    let lit = |x: i32, y: i32| {
        site.nodes.iter().chain(lamps).any(|n| {
            let (dx, dy) = ((n.0 - x) as f64 * b.ew, (n.1 - y) as f64);
            dx * dx + dy * dy <= cover2
        })
    };
    let beside = |x: i32, y: i32| site.stations.iter().any(|s| (s.0 - x).abs() as f64 * b.ew < MONITOR_STATION && ((s.1 - y).abs() as f64) < MONITOR_STATION);
    let fits = (0..site.h).flat_map(|y| (0..site.w).map(move |x| (x, y))).map(|(x, y)| (lit(x, y) && !beside(x, y)) as u8).collect();
    Some((net, fits))
}

/// 工厂和站先标上
fn new_site(kit: &mut Kit, p: &Model, v: &Vert, levels: i32, runs: Vec<Run>, cols: Vec<i32>) -> Site {
    let b = &*p.base;
    let (w, h) = (p.w, v.h);
    let area = (w * h) as usize;
    let Grids { mut block, mut body, mut arm, mut half } = std::mem::take(&mut kit.grids);
    for g in [&mut body, &mut arm, &mut half] {
        g.clear();
        g.resize(area, 0);
    }
    let mut put = |x: i32, y: i32| {
        if x >= 0 && y >= 0 && x < w && y < h {
            body[(y * w + x) as usize] = 1;
        }
    };
    for (r, &cy) in b.rows.iter().zip(&v.cy) {
        for m in r.machines() {
            b.kind(m).body.iter().for_each(|&(dx, dy)| put(p.cx[m] + dx, cy + dy));
        }
    }
    let stations: Vec<(i32, i32)> = p.station_x.iter().copied().zip(v.station_y.iter().copied()).collect();
    for &(x, y) in &stations {
        square(x, y, 3, &mut put);
    }
    // 不接站的图：开口的那一边最外面一列只放口（口要比别的东西往外多出一格，emit/check.js 的 edgePorts）
    for (side, _) in b.edge.iter().flatten().enumerate().filter(|e| *e.1) {
        (0..h).for_each(|y| put(if side == 1 { w - 1 } else { 0 }, y));
    }
    block.clear();
    (0..levels).for_each(|_| block.extend_from_slice(&body));
    Site {
        w, h, levels, block, body, arm, half, stations, runs, cols,
        low: Vec::new(),
        nodes: Vec::new(),
        gaps: Vec::with_capacity(b.gaps.len()),
        group_at: vec![(0, 0, 0, false); b.groups.len()],
        coats: vec![Coat::default(); b.group_of.len()],
        piles: vec![Pile::default(); b.pilers.len()],
        fans: vec![(0, 0); b.fans.len()],
    }
}

fn square(x: i32, y: i32, reach: i32, mut put: impl FnMut(i32, i32)) {
    for b in -reach..=reach {
        for a in -reach..=reach {
            put(x + a, y + b);
        }
    }
}

fn place_power(p: &Model, v: &Vert, site: &mut Site, keep: &[bool], floats: &[Option<i32>], more: &[(i32, i32)], drawn: bool) -> Res<Placed> {
    let b = &*p.base;
    let Some(power) = &b.power else { return Ok(Ok(())) };
    let r = power.r;
    let put = |site: &mut Site, x: i32, y: i32| {
        site.nodes.push((x, y));
        square(x, y, r, |x, y| site.solid(x, y));
    };
    for (i, n) in p.nodes.iter().enumerate().filter(|n| keep.get(n.0) == Some(&true)) {
        if n.x < r || n.x + r >= site.w {
            return Ok(Err(Fail::new("供电出外框", Vec::new())));
        }
        let mut y = match n.row {
            None => floats.get(i).copied().flatten().ok_or(Odd)?,
            Some(row) => v.cy[row] + n.dy,
        };
        if !drawn && power_too_tight(p, v, n.x, y) {
            // 夹在行里的往上或往下错 1 格试试，不能伸出这行工厂
            let step = n.row.and_then(|row| {
                let (cy, row) = (v.cy[row], &b.rows[row]);
                [1, -1].into_iter().find(|d| y + d - r >= cy - row.below && y + d + r <= cy + row.above && !power_too_tight(p, v, n.x, y + d))
            });
            let Some(d) = step else {
                return Ok(Err(Fail::new("供电贴着工厂", vec![(n.x as f64, y as f64 - 2.0), (n.x as f64, y as f64 + 2.0)])));
            };
            y += d;
        }
        put(site, n.x, y);
    }
    for &(x, y) in more {
        let mut clear = x >= r && y >= r && x + r < site.w && y + r < site.h;
        square(x, y, r, |x, y| clear = clear && site.body[(y * site.w + x) as usize] == 0);
        if clear {
            put(site, x, y);
        }
    }
    let first = if drawn { p.nodes.len() } else { 0 }; // 原图就有的都没动，不用再查
    for (i, a) in site.nodes.iter().enumerate().skip(first) {
        if let Some(b) = site.nodes[..i].iter().find(|b| !power.apart(a.0 - b.0, a.1 - b.1)) {
            return Ok(Err(Fail::new("两座供电挨着", vec![(a.0 as f64, (a.1 + b.1) as f64 / 2.0)])));
        }
    }
    if site.nodes.iter().skip(first).any(|n| site.stations.iter().any(|s| (n.0 - s.0).abs() <= power.station_x && (n.1 - s.1).abs() <= power.station_y)) {
        return Ok(Err(Fail::new("供电贴着站", Vec::new())));
    }
    Ok(Ok(()))
}

/// 取放段照通道的排法铺上
fn lay_runs(site: &mut Site) -> Placed {
    for i in 0..site.runs.len() {
        let Run { y, k, a, b, .. } = site.runs[i];
        for x in a..=b {
            if !site.inside(x, y) || k >= site.levels || site.blocked(x, y, k) {
                return Err(Fail::new("段压在建筑上", vec![(x as f64, y as f64)]));
            }
            site.fill(x, y, k);
            if k == 1 {
                let n = site.at(x, y);
                site.half[n] = 1;
            }
        }
    }
    Ok(())
}

/// 第 t 根分拣器接第 channel 条通道里第 y 行的带，手臂从工厂边到带子路过哪几行
pub fn ends_at(p: &Model, v: &Vert, y: i32, channel: usize, t: usize) -> std::ops::RangeInclusive<i32> {
    let b = &*p.base;
    let t = &b.sorters[t];
    let edge = b.kind(t.machine).edge[t.top as usize];
    if t.top { v.cy[channel - 1] + edge + 1..=y - 1 } else { y + 1..=v.cy[channel] - edge - 1 }
}

/// 分拣器从工厂边伸到带子：路过的格不许有半层带（从头顶过的要第 1 层以上）
fn raise_arms(p: &Model, v: &Vert, site: &mut Site) -> Placed {
    let b = &*p.base;
    for (s, i) in b.segs.iter().zip(0..) {
        let Run { y, k, .. } = site.runs[i];
        let mark = if k > 0 { 2 } else { 1 };
        for t in s.sorters() {
            let (col, path) = (site.cols[t], ends_at(p, v, y, s.channel, t));
            site.set_arm(col, y, mark);
            for y in path {
                site.set_arm(col, y, mark);
                if site.half(col, y) {
                    return Err(Fail::new("手臂碰半层带", vec![(col as f64, y as f64)]));
                }
                site.fill(col, y, 1);
            }
        }
    }
    Ok(())
}

/// 过线的断口：那一格只给它自己那条带
fn hold_doors(b: &Base, site: &mut Site) -> Placed {
    if b.line.is_none() {
        return Ok(());
    }
    for part in b.chains.iter().flat_map(|c| [c.first(), c.last()]).flatten() {
        let Part::Door { x, k, top, .. } = *part else { continue };
        let y = if top { site.h - 1 } else { 0 };
        if !site.free(x, y, k, 1) {
            return Err(Fail::new("过线的口被挡住", vec![(x as f64, y as f64)]));
        }
        site.fill(x, y, k);
    }
    Ok(())
}

/// 夹带那几格跟着行走，头顶也不许过带
fn block_gaps(p: &Model, v: &Vert, site: &mut Site) {
    for (g, &x) in p.base.gaps.iter().zip(&p.gap_x) {
        let dy = v.cy[g.row] - p.base.rows[g.row].cy;
        let q = GapAt { x, y0: g.y0 + dy, y1: g.y1 + dy, up: g.up };
        for y in q.y0..=q.y1 {
            (0..site.levels).for_each(|k| site.fill(x, y, k));
        }
        site.gaps.push(q);
    }
}

/// 方向的编号：0 右 1 左 2 上 3 下
fn dir_of((dx, dy): (i32, i32)) -> i32 {
    match (dx.signum(), dy > 0) {
        (1, _) => 0,
        (-1, _) => 1,
        (_, true) => 2,
        _ => 3,
    }
}

/// 增产剂带从一组喷涂机背后穿过的那几格，按走的先后；还有往哪走
fn feed_run(b: &Base, site: &Site, group: usize) -> (Vec<(i32, i32, i32)>, i32) {
    let (g, (.., k, flip)) = (&b.groups[group], site.group_at[group]);
    let (bx, by) = site.coats[g.members[0].id].back;
    let mut cells: Vec<_> = g.members.iter().map(|c| (site.coats[c.id].x + bx, site.coats[c.id].y + by, k + 2)).collect();
    if flip {
        cells.reverse();
    }
    let turn = (0..4).find(|&n| turned(g.members[0].back, n) == (bx, by)).unwrap_or(0); // mend 放回去时可能转过
    let (dx, dy) = turned(g.dir, turn);
    (cells, dir_of(if flip { (-dx, -dy) } else { (dx, dy) }))
}

fn nets_of(p: &Model, v: &Vert, site: &Site) -> Res<Vec<Net>> {
    let b = &*p.base;
    let thing = |part: &Part| match *part {
        Part::Pile(i) => Some(Thing::Piler(i)),
        Part::Fan { fan, .. } => Some(Thing::Fan(fan)),
        Part::Feeds(g) => Some(Thing::Group(g)),
        Part::Coat(c) => Some(Thing::Group(b.group_of[c])),
        _ => None,
    };
    let mut nets = Vec::with_capacity(b.chains.iter().map(Vec::len).sum());
    for chain in &b.chains {
        for w in chain.windows(2) {
            let (src, dst) = (ends(p, v, site, w[0], true)?, ends(p, v, site, w[1], false)?);
            let at = |l: &[End]| l.first().map_or((0, 0), |e| (e.x, e.y));
            let (a, z) = (at(&src), at(&dst));
            nets.push(Net { src, dst, length: (a.0 - z.0).abs() + (a.1 - z.1).abs(), things: w.iter().filter_map(thing).collect() });
        }
    }
    Ok(nets)
}

const UP: i32 = 2;
const DOWN: i32 = 3;
const FAN_SLOT: [i32; 4] = [1, 3, 0, 2]; // 分流器朝向 0 时，东、西、北、南四面的口号（game-rules 第 48 条）
/// 从这样东西出来（out），线能从哪开始；进这样东西，线要到哪
pub fn ends(p: &Model, v: &Vert, site: &Site, part: Part, out: bool) -> Res<Vec<End>> {
    let b = &*p.base;
    // 出来的在前面那格、进去的在后面那格
    let side = |v: i32| if out { v } else { -v };
    Ok(match part {
        // 站的哪个口都行，地面、半层两个高度都行；口外两格要在图里
        Part::Station { st, out: way } => {
            let (sx, sy) = site.stations[st];
            let mut l = Vec::with_capacity(24);
            for q in b.ports.iter().filter(|q| q.way.1 == 0 || b.north_south) {
                let (x, y) = (sx + q.at.0 + q.way.0, sy + q.at.1 + q.way.1);
                if !site.inside(x, y) || !site.inside(x + q.way.0, y + q.way.1) {
                    continue;
                }
                let d = dir_of(q.way);
                let port = st as i32 * 12 + q.slot;
                l.extend((0..2).map(|k| End { port, slot: q.slot, wall: (sx + q.at.0, sy + q.at.1, k), ..End::new(x, y, k, if way { d } else { d ^ 1 }, false) }));
            }
            l
        }
        // 不接站的图的口：开口的两边最外一列，一格一条带，哪一行都行；几个口要在一处的整组一起换算，只许离自己那行 reach 行。原来那行附近的排前面（估线长用第一个）
        Part::Port { side, y, into, off, lo, hi, reach } => {
            let y0 = off + (round(v.map(b, y as f64)) as i32).min(site.h - 1 - hi).max(-lo);
            let inward = side as i32;
            let first = (b.stations.len() * 12) as i32 + side as i32 * site.h;
            let x = if side == 1 { site.w - 1 } else { 0 };
            let row = |y: i32| End { row: y, port: first + y, ..End::new(x, y, 0, if into { inward } else { inward ^ 1 }, true) };
            let far = if reach < 0 { site.h } else { (reach + 1).min(site.h) };
            let near = (0..far).flat_map(|d| [y0 - d, y0 + d].into_iter().take(if d > 0 { 2 } else { 1 }));
            near.filter(|&y| y >= 0 && y < site.h).map(row).collect()
        }
        Part::Door { x, k, top, .. } => {
            // 进图的顺着过线的方向走进来，往哪边拐都行；出图的从哪边来都行
            let dir = if !out { -1 } else if top { DOWN } else { UP };
            vec![End::new(x, if top { site.h - 1 } else { 0 }, k, dir, false)]
        }
        // 四向分流器哪一面都行，一面一条带
        Part::Fan { fan, out: way } => {
            let (x, y) = site.fans[fan];
            let first = (b.stations.len() * 12 + fan * 4) as i32 + if b.edge.is_some() { 2 * site.h } else { 0 };
            let sides = TURNS.into_iter().zip(0..).filter(|((dx, dy), _)| site.inside(x + dx, y + dy));
            sides.map(|((dx, dy), d)| End { port: first + d, slot: FAN_SLOT[d as usize], wall: (x, y, 0), ..End::new(x + dx, y + dy, 0, if way { d } else { d ^ 1 }, true) }).collect()
        }
        Part::Pile(i) => {
            let Pile { x, y, d, .. } = site.piles[i];
            vec![End::new(x + side(d.0), y + side(d.1), 0, dir_of(d), true)]
        }
        Part::Gap(i) => {
            let g = &site.gaps[i];
            let dir = if g.up { UP } else { DOWN };
            let y = if g.up == out { g.y1 } else { g.y0 };
            // 夹带到头以后可以原地升半层到一层半（实测，第 97 条的补测），越高越贵
            (0..if out { 4 } else { 1 }).map(|k| End { cost: if k > 0 { 2 + k } else { 0 } as f64, ..End::new(g.x, y, k, dir, false) }).collect()
        }
        Part::Coat(i) => {
            let Coat { x, y, k, back: (bx, by), .. } = site.coats[i];
            vec![End::new(x - side(bx), y - side(by), k, dir_of((-bx, -by)), true)]
        }
        Part::Feeds(g) => {
            let (cells, d) = feed_run(b, site, g);
            let &(x, y, k) = if out { cells.last() } else { cells.first() }.ok_or(Odd)?;
            vec![End::new(x, y, k, d, true)]
        }
        Part::Seg(i) => {
            let r = &site.runs[i];
            let right = r.dir > 0;
            let x = if right == out { r.b } else { r.a };
            let e = End::new(x, r.y, r.k, -1, false);
            vec![if out { End { dir: !right as i32, ..e } } else { End { not: right as i32, ..e } }]
        }
    })
}

/// 一条带从头到尾的格子 (x, y, 高度)，从站（分流器）的几号口出来、从几号口进（没有是 -1）
pub struct Chain {
    pub cells: Vec<(i32, i32, i32)>,
    pub out: i32,
    pub into: i32,
}
/// 走完线，把每条带从头到尾的格子串起来
pub fn chain_cells(b: &Base, r: &Routed) -> Res<Vec<Chain>> {
    let mut net = 0; // 每条带的线挨着编号
    let chains = b.chains.iter().zip(&b.mix).map(|(parts, mix)| {
        let mut c = Chain { cells: Vec::new(), out: -1, into: -1 };
        if parts.len() == 1 && mix.is_some() {
            return Ok(c); // 喂的全并到别的带上去了，这条不要了
        }
        let port = |part: &Part| matches!(part, Part::Station { .. } | Part::Fan { .. });
        for (i, part) in parts.iter().enumerate() {
            if i > 0 {
                let (n, path) = (&r.walked.nets[net], &r.walked.paths[net]);
                net += 1;
                path.cells.iter().for_each(|&q| c.put(q));
                if port(part) {
                    let to = &n.dst[path.to];
                    c.put(to.wall);
                    c.into = to.slot;
                }
            } else if port(part) {
                if parts.len() < 2 {
                    return Err(Odd);
                }
                let from = &r.walked.nets[net].src[r.walked.paths[net].from];
                c.put(from.wall);
                c.out = from.slot;
            }
            inner_cells(b, &r.site, *part, &mut c);
        }
        Ok(c)
    });
    chains.collect()
}
impl Chain {
    fn put(&mut self, c: (i32, i32, i32)) {
        if self.cells.last() != Some(&c) {
            self.cells.push(c);
        }
    }
}
/// 段、夹带、喷涂机脚下、增产剂穿过的那几格，按走的先后
fn inner_cells(b: &Base, site: &Site, part: Part, c: &mut Chain) {
    match part {
        Part::Seg(i) => {
            let r = site.runs[i];
            let n = r.b - r.a;
            (0..=n).for_each(|j| c.put((if r.dir > 0 { r.a + j } else { r.b - j }, r.y, r.k)));
        }
        Part::Gap(i) => {
            let g = site.gaps[i];
            (0..=g.y1 - g.y0).for_each(|j| c.put((g.x, if g.up { g.y0 + j } else { g.y1 - j }, 0)));
        }
        Part::Coat(i) => {
            let Coat { x, y, k, back: (bx, by), .. } = site.coats[i];
            [1, 0, -1].into_iter().for_each(|j| c.put((x + j * bx, y + j * by, k)));
        }
        Part::Pile(i) => {
            let Pile { x, y, d, .. } = site.piles[i];
            (-1..=1).for_each(|j| c.put((x + j * d.0, y + j * d.1, 0)));
        }
        Part::Feeds(g) => feed_run(b, site, g).0.into_iter().for_each(|q| c.put(q)),
        _ => (),
    }
}
