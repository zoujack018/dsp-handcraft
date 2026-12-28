//! 一份底子怎么走通（src/plan/fold/search.js）：从最矮的通道高起，走不通就换花样、再不行加高最挤的通道；走通了再试着压矮、收窄。
//!
//! 底子（P）定了工厂和配电站横着在哪。这里决定的是：每条通道几行、段放哪行哪层、喷涂机放哪、站放哪一行。
use std::borrow::Cow;
use std::rc::Rc;

use jsmath::round;

use crate::build::{build, chain_cells, ends_at, look, Chain, Fail, Layout, Routed, Run, Site, Thing, Try, Walked};
use crate::coaters::{Spot, Spots};
use crate::model::{Base, Lane, Model, Odd, Reader, Res, Table};
use crate::power::{fill, Gap, Random};
use crate::rows::{block, floaters, shifted, Taken, RELAX};
use crate::seat::{Block, Plan, Want};
use crate::vertical::{drawn, float_range, least_height, vertical, Vert};
use crate::Kit;

const TALLEST: i32 = 12; // 一条通道最多几行
const USUAL: f64 = 1500.0; // 这么多格的图，下面三样的回数照写的来，越小的图越多试（times）
const TRIES: f64 = 4.0; // 一份底子在一样的通道高下走几回，不成就加高一行、放回去排队
const LOWER_TRIES: f64 = 2.0; // 压矮走几回
const NARROW_TRIES: f64 = 3.0; // 收窄走几回
/// 换着走法再走一遍（roll）：每条通道几成机会换排法、每组喷涂机几成机会换地方起头（离段头最多几格）；打磨前比起点大过几倍的不打磨
const ROLL_LANES: f64 = 0.7;
const ROLL_COATS: f64 = 0.6;
const ROLL_REACH: f64 = 10.0;
const ROLL_SLACK: f64 = 1.05;
const START_MOST: i32 = 1000; // 起点里挪几格、多高、多几个，都到不了这么大
const ROLL_MOST: usize = 400; // 最多几遍：摆不下的一遍不花活
const DARK: u32 = 3; // 供电补不全时，先占住想放的地方再走，最多几回
const NO_ROOM: i32 = 1_000_000_000;
/// 工厂和站照原来的摆法，最多还能收窄几列（站往工厂里靠）：没细看的底子先按这么多算
pub const SLIM: i32 = 6;
/// 收窄一列的几种挪法：整片、左边的站、右边的站各挪几格
const MOVES: [[i32; 3]; 4] = [[0, 0, -1], [-1, 0, -1], [-1, -1, -1], [0, 0, 0]];
const UNLIT: &str = "供电盖不全";

/// 下多大功夫（index.js 的 FULL、QUICK）：走线最多用几成活，底子至少的面积不到手上的这么多成才值得走，大图走几回按 tries 打底，收窄走不通再从头走一回
#[derive(Clone, Copy)]
pub struct Pains {
    pub walk: f64,
    pub near: f64,
    pub tries: f64,
    pub afresh: bool,
}

/// 一条通道的一种排法，漂着的配电站放在哪（第几座、第几行）
struct Laid {
    plan: Plan,
    nodes: Rc<[(usize, i32)]>,
}
/// 通道定了几行、上下定好的位置；seats 每条通道有哪几座站伸进来。高过了头没细看的只有 h 和图高
pub struct Settled {
    pub h: Vec<i32>,
    height: i32,
    full: Option<(Vert, Vec<Vec<Taken>>)>,
}
/// 走通了的：横着的底子、工地、每条带的格子、供电设施，和怎么走通的（喷涂机从哪种放法起头，先占住的供电，每条通道用第几种排法）
#[derive(Clone)]
pub struct Best {
    pub q: Rc<Model>,
    pub s: Rc<Settled>,
    pub routed: Rc<Routed>,
    pub chains: Rc<[Chain]>,
    pub nodes: Rc<[(i32, i32)]>,
    pub w: i32,
    pub h: i32,
    spots: Spots,
    more: Vec<(i32, i32)>,
    picks: Vec<usize>,
    /// q 比底子挪了几格
    at: At,
    /// 打磨（trim）让带子、分拣器少盖了几格地面
    pub saved: i32,
    /// 占地照原图的那张（still）
    pub same: bool,
    /// 换着走法的起点（task.rs 的 roll）
    pub again: Option<Vec<f64>>,
}
/// 从哪儿起换着走法（roll）：横着挪到哪，怎么走通的；rough、least 是它打磨前后的 price
pub struct Start {
    q: Rc<Model>,
    at: At,
    h: Vec<i32>,
    picks: Vec<usize>,
    spots: Spots,
    more: Vec<(i32, i32)>,
    pub rough: f64,
    pub least: f64,
}
impl Start {
    /// 交给 JS 的一串数，别的帮手拿它接着走（Trial::resume）
    pub fn put(&self, out: &mut Vec<f64>) {
        let At { all, left, right, w } = self.at;
        out.push(self.least); // 头一个数：JS 拿它比哪张好
        out.extend([all, left, right, w].map(f64::from));
        out.push(self.rough);
        out.extend(self.h.iter().map(|&h| h as f64));
        out.extend(self.picks.iter().map(|&p| p as f64));
        for s in self.spots.groups.iter().chain(&self.spots.pilers).chain(&self.spots.fans) {
            out.extend([s.skip as f64, s.flip as u8 as f64, s.lift as u8 as f64]);
        }
        out.push(self.more.len() as f64);
        out.extend(self.more.iter().flat_map(|m| [m.0 as f64, m.1 as f64]));
    }
}
impl Best {
    /// 占地加带子，一个弯再抵 bend 格
    pub fn price(&self, bend: f64) -> f64 {
        let (mut belts, mut bends) = (0, 0);
        for c in self.chains.iter() {
            belts += c.cells.len();
            bends += c.cells.windows(3).filter(|w| (w[1].0 - w[0].0, w[1].1 - w[0].1) != (w[2].0 - w[1].0, w[2].1 - w[1].1)).count();
        }
        self.area() + belts as f64 + bend * bends as f64
    }
    /// 从这张（还没打磨的）起换着走法。rough 是它的 price，least 由调用方填打磨后的
    pub fn start(&self, rough: f64) -> Start {
        Start { q: self.q.clone(), at: self.at, h: self.s.h.clone(), picks: self.picks.clone(), spots: self.spots.clone(), more: self.more.clone(), rough, least: rough }
    }
    pub fn vert(&self) -> Option<&Vert> {
        self.s.full.as_ref().map(|f| &f.0)
    }
    fn area(&self) -> f64 {
        self.w as f64 * self.h as f64
    }
    /// 这张图里 n 节带大约盖住几格地：照现在一节带平均占几格地面算
    pub fn covered(&self, n: i32) -> i32 {
        let cells = || self.chains.iter().flat_map(|c| &c.cells);
        let all = cells().count().max(1);
        let mut on: Vec<(i32, i32)> = cells().filter(|c| c.2 == 0).map(|c| (c.0, c.1)).collect();
        on.sort_unstable();
        on.dedup();
        (n as usize * on.len() / all) as i32
    }
}
/// 地面上的带子、分拣器的手臂一共盖住几格
fn trod(p: &Model, v: &Vert, site: &Site, chains: &[Chain]) -> i32 {
    let mut on = vec![false; (site.w * site.h) as usize];
    let mut put = |x: i32, y: i32| on.get_mut((y * site.w + x) as usize).into_iter().for_each(|c| *c = true);
    chains.iter().flat_map(|c| &c.cells).filter(|c| c.2 == 0).for_each(|c| put(c.0, c.1));
    for (s, run) in p.base.segs.iter().zip(&site.runs) {
        for t in s.sorters() {
            put(site.cols[t], run.y);
            ends_at(p, v, run.y, s.channel, t).for_each(|y| put(site.cols[t], y));
        }
    }
    on.into_iter().filter(|&c| c).count() as i32
}

/// 从哪起头再走：横着挪过的底子（和 P 差多少），喷涂机的放法，先占住的供电，排法，照着走的上一回
struct Go<'a> {
    q: Option<(&'a Rc<Model>, At)>,
    spots: Spots,
    more: Vec<(i32, i32)>,
    picks: Option<Vec<usize>>,
    like: Option<Rc<Walked>>,
}
/// 只差几处没走通的一回：通道多高，怎么摆的，走到哪了。先占住的配电站不留：加高的那行以下都挪了，原来的格子对不上
struct Nearly {
    h: Vec<i32>,
    spots: Spots,
    picks: Vec<usize>,
    walked: Rc<Walked>,
}
/// 通道从 was 改成 h 行：没改的照用原来的排法，改了的从头一种起
fn same_picks(h: &[i32], was: &[i32], picks: &[usize]) -> Option<Vec<usize>> {
    Some((0..h.len()).map(|c| if h[c] == was[c] { picks[c] } else { 0 }).collect())
}
/// 整片、左边的站、右边的站各挪了几格，图宽了几列
#[derive(Clone, Copy, Default)]
struct At {
    all: i32,
    left: i32,
    right: i32,
    w: i32,
}
struct Moved {
    at: At,
    q: Rc<Model>,
    /// 用的哪种挪法
    i: usize,
}
/// 走一回以后：走通了，或者加高以后至少多大
pub enum Stepped {
    Best(Best),
    Size(f64),
}

pub struct Trial {
    p: Rc<Model>,
    /// 每座供电设施留不留
    keep: Rc<[bool]>,
    /// 走线用几个高度；长边最多是短边的几倍
    levels: i32,
    ratio: f64,
    rnd: Random,
    pains: Pains,
    channels: usize,
    floating: Vec<Vec<usize>>,
    /// 有没有能换地方的喷涂机、集装机、分流器
    movable: bool,
    lanes: Vec<Lane>,
    plans: Table<Rc<[Laid]>>,
    /// 只问过排不排得下的；问到通道外面去的（站整条让开时）
    held: Table<bool>,
    outside: [bool; 2],
    /// 照原图摆（as_drawn）
    drawn: bool,
    /// 没横着挪过的 settle 算过的
    settled: Table<Option<Rc<Settled>>>,
    /// 每条通道出过几次事
    heat: Vec<f64>,
    /// 这样的通道高下走不通、但只差几处的：加高以后从它接着走
    nearly: Option<Nearly>,
    /// 最近一次没走通是为什么；一回都没走成是空的
    pub why: Cow<'static, str>,
    hmin: Vec<i32>,
    h: Vec<i32>,
    height: i32,
    w: i32,
    dark: u32,
    rounds: u32,
}

impl Trial {
    pub fn new(p: Rc<Model>, keep: Rc<[bool]>, levels: i32, ratio: f64, rnd: Random, pains: Pains) -> Trial {
        let b = p.base.clone();
        Trial {
            channels: b.channels(),
            floating: floaters(&p, &keep),
            movable: b.groups.len() + b.pilers.len() + b.fans.len() > 0,
            lanes: (0..b.channels()).map(|c| Lane::new(&p, c, |_| 0)).collect(),
            heat: vec![0.0; b.channels()],
            nearly: None,
            plans: Table::default(),
            held: Table::default(),
            outside: [false; 2],
            drawn: false,
            settled: Table::default(),
            why: "".into(),
            hmin: Vec::new(),
            h: Vec::new(),
            height: 0,
            w: 0,
            dark: 0,
            rounds: 0,
            p, keep, levels, ratio, rnd, pains,
        }
    }

    /// 漂着的配电站靠下、靠上各算一遍
    fn sides(&self, c: usize) -> &'static [bool] {
        if self.floating[c].is_empty() { &[false] } else { &[false, true] }
    }
    /// 通道 c 有 h 行时漂着的配电站放哪、占着哪里，靠上（high）还是靠下；有一座放不下是 None
    fn power_in(&self, c: usize, h: i32, high: bool, seats: &[Taken]) -> Option<(Vec<(usize, i32)>, Vec<Block>)> {
        let r = self.p.base.power.as_ref().map_or(0, |w| w.r);
        let mut nodes = Vec::new();
        let mut blocks = Vec::new();
        for &i in &self.floating[c] {
            let (lo, hi) = float_range(&self.p, c, h, i)?;
            let (x, y) = (self.p.nodes[i].x, if high { hi } else { lo });
            nodes.push((i, y));
            blocks.push(block(&[x - r, x + r, y - r, y + r]));
        }
        blocks.extend(seats.iter().map(block));
        Some((nodes, blocks))
    }

    /// 通道 c 排成 h 行的几种排法，便宜的在前。seats：伸进这条通道的站占着哪
    fn plans_of(&mut self, kit: &mut Kit, c: usize, h: i32, seats: &[Taken]) -> Rc<[Laid]> {
        let mut key = vec![c as i32, h];
        key.extend(seats.iter().flat_map(|s| [s[0], s[2], s[3]]));
        if let Some(l) = self.plans.get(&key[..]) {
            return l.clone();
        }
        let mut out: Vec<Laid> = Vec::new();
        for &high in self.sides(c) {
            let Some((nodes, blocks)) = self.power_in(c, h, high, seats) else { continue };
            let nodes: Rc<[_]> = nodes.into();
            for how in RELAX {
                let plans = kit.channel_plans(&self.p, c, h, &mut self.lanes[c], &blocks, how, Want { most: 6, tries: 400, as_is: false });
                if !plans.is_empty() {
                    out.extend(plans.into_iter().map(|plan| Laid { plan, nodes: nodes.clone() }));
                    break;
                }
            }
        }
        out.sort_by(|a, b| a.plan.cost.total_cmp(&b.plan.cost));
        let out: Rc<[Laid]> = out.into();
        self.plans.insert(key.into(), out.clone());
        out
    }

    /// 通道 c 排成 h 行排不排得下。只问行不行，找到一种就停，比 plans_of 省
    fn holds(&mut self, kit: &mut Kit, c: usize, h: i32, seat: Option<&Taken>) -> bool {
        let seats = seat.map_or(&[][..], std::slice::from_ref);
        let all = [c as i32, h, seat.map_or(0, |s| s[0]), seat.map_or(0, |s| s[2]), seat.map_or(0, |s| s[3])];
        let key = &all[..if seat.is_some() { 5 } else { 2 }];
        if let Some(l) = self.plans.get(key) {
            return !l.is_empty();
        }
        if let Some(&ok) = self.held.get(key) {
            return ok;
        }
        let mut ok = false;
        for &high in self.sides(c) {
            let Some((_, blocks)) = self.power_in(c, h, high, seats) else { continue };
            ok = RELAX.into_iter().any(|how| !kit.channel_plans(&self.p, c, h, &mut self.lanes[c], &blocks, how, Want { most: 1, tries: 400, as_is: false }).is_empty());
            if ok {
                break;
            }
        }
        self.held.insert(key.into(), ok);
        ok
    }

    /// 每条通道最矮几行才排得下；有一条怎么都排不下，返回 None、记下原因
    fn lowest(&mut self, kit: &mut Kit) -> Option<Vec<i32>> {
        let mut out = Vec::with_capacity(self.channels);
        for c in 0..self.channels {
            let mut h = self.p.hmin[c].max(self.p.base.least(c));
            while h <= TALLEST && !self.holds(kit, c, h, None) {
                h += 1;
            }
            if h > TALLEST {
                return self.give(format!("通道 {c} 分拣器排不下"));
            }
            out.push(h);
        }
        Some(out)
    }

    /// 站 k（中心在第 y 行）伸进通道 c 的那一块，行从通道底数；那一带没有段就不用管。dx：q 比 P 整片往右挪了几格
    fn station_seat(&self, q: &Model, k: usize, y: i32, c: usize, base: &[i32], h: &[i32], dx: i32) -> Option<Taken> {
        let (y0, y1) = (y - 3 - base[c], y + 3 - base[c]);
        if y1 < 0 || y0 >= h[c] {
            return None;
        }
        let x = q.station_x[k] - dx;
        let near = |&id: &usize| self.p.ab[id].0 <= x + 7 && self.p.ab[id].1 >= x - 7;
        self.p.base.lanes[c].iter().any(near).then(|| [x - 4, x + 4, y0.max(0), y1.min(h[c] - 1)]) // 伸出通道的不算，好认出是同一回事
    }

    /// 站放不下就加高：在顶住它的那几条通道里挑段最挤的，一次一行。加到头还不行是 None。q 是横着挪过的 P（不给就是 P）；高到 most 行还没放下就不加了
    fn settle(&mut self, kit: &mut Kit, q: Option<(&Model, i32)>, heights: &[i32], most: f64) -> Res<Option<Rc<Settled>>> {
        if let Some((q, dx)) = q {
            return self.settle_in(kit, q, dx, heights, most);
        }
        if let Some(s) = self.settled.get(heights) {
            return Ok(s.clone());
        }
        let p = self.p.clone();
        let r = self.settle_in(kit, &p, 0, heights, most)?;
        if r.as_ref().is_none_or(|s| s.full.is_some()) {
            self.settled.insert(heights.into(), r.clone());
        }
        Ok(r)
    }

    fn settle_in(&mut self, kit: &mut Kit, q: &Model, dx: i32, heights: &[i32], most: f64) -> Res<Option<Rc<Settled>>> {
        let mut h = heights.to_vec();
        for _ in 0..40 {
            if most < f64::INFINITY {
                let height = vertical(q, &q.station_x, &h, None, true)?.map_or_else(|l| l.h, |v| v.h);
                if height as f64 >= most {
                    return Ok(Some(Rc::new(Settled { h, height, full: None })));
                }
            }
            let mut fits = |k: usize, y: i32, base: &[i32]| {
                Ok((0..h.len()).all(|c| match self.station_seat(q, k, y, c, base, &h, dx) {
                    Some(seat) => self.holds(kit, c, h[c], Some(&seat)),
                    None => true,
                }))
            };
            let lack = match vertical(q, &q.station_x, &h, Some(&mut fits), false)? {
                Ok(v) => {
                    let seats = (0..h.len()).map(|c| (0..q.station_x.len()).filter_map(|k| self.station_seat(q, k, v.station_y[k], c, &v.base, &h, dx)).collect()).collect();
                    return Ok(Some(Rc::new(Settled { h, height: v.h, full: Some((v, seats)) })));
                }
                Err(l) => l,
            };
            let mut best = None;
            let mut worst = -1.0;
            for c in lack.from..=lack.to {
                let i = match usize::try_from(c) {
                    Ok(i) if i < h.len() => i,
                    _ => {
                        // 站整条让开时会问到通道外面去：JS 当是排不下，头一回照样记四次账
                        if !std::mem::replace(&mut self.outside[(c > 0) as usize], true) {
                            kit.plans += RELAX.len() as f64;
                        }
                        continue;
                    }
                };
                if !self.holds(kit, i, h[i] + 1, None) {
                    continue;
                }
                let crowd = self.crowd(i) / h[i].max(1) as f64 + if c == lack.from || c == lack.to { 0.01 } else { 0.0 };
                if crowd > worst {
                    worst = crowd;
                    best = Some(i);
                }
            }
            let Some(c) = best else { return Ok(None) };
            h[c] += 1;
        }
        Ok(None)
    }
    /// 通道 c 有几段
    fn crowd(&self, c: usize) -> f64 {
        self.p.base.lanes[c].len() as f64
    }

    /// 在这样的通道高下走最多 tries 回，每回不成就在出事的地方换排法、挪喷涂机
    fn attempt(&mut self, kit: &mut Kit, heights: &[i32], tries: f64, go: Go) -> Res<Option<Best>> {
        let own = self.p.clone();
        let (q, at) = go.q.unwrap_or((&own, At::default()));
        let dx = at.all;
        let Some(s) = self.settle(kit, go.q.map(|(q, at)| (&**q, at.all)), heights, f64::INFINITY)? else {
            return Ok(self.give("站放不下"));
        };
        let h = &s.h;
        let (v, seats) = s.full.as_ref().ok_or(Odd)?;
        let mut pick = go.picks.unwrap_or_else(|| vec![0; h.len()]); // 每条通道用第几种排法
        let (mut spots, mut more) = (go.spots, go.more);
        self.heat.fill(0.0);
        let mut dark = 0;
        let mut probe = true;
        let mut doubt = None;
        let mut like = go.like;
        self.nearly = None;
        let mut t = 0.0;
        while t < tries && !kit.stop() {
            let Some(chosen) = self.choose(kit, h, seats, &pick) else {
                return Ok(self.give("通道没有排法"));
            };
            let layout = self.layout(q, v, dx, &chosen, &spots, &more);
            let mut step = 1.0;
            let fail = match build(kit, layout, Try { trim: false, probe, like: like.as_deref(), doubt, lamps: &[], swap: false })? {
                Ok(r) => {
                    doubt = None;
                    let chains = chain_cells(&q.base, &r)?;
                    if let Some(nodes) = fill(q, v, &r.site, chains.iter().flat_map(|c| &c.cells).map(|c| (c.0, c.1)), &r.gap) {
                        return Ok(Some(Best { q: q.clone(), w: q.w, h: v.h, s: s.clone(), routed: Rc::new(r), chains: chains.into(), nodes: nodes.into(), spots, more, picks: pick, at, saved: 0, same: false, again: None }));
                    }
                    self.why = UNLIT.into();
                    let Gap::Short(g) = r.gap else { return Err(Odd) };
                    dark += 1;
                    if dark <= DARK {
                        more.extend(g.want.ok_or(Odd)?); // 知道补在哪了：先占住再走一回
                        t += step;
                        continue;
                    }
                    // 占住了也不行：把没电的那几处记成出事的地方，换一份或者加高
                    if t >= 1.0 {
                        self.hot_at(v, &g.miss, true);
                        return Ok(None);
                    }
                    more = Vec::new();
                    Fail { things: r.site.things(), ..Fail::new("", g.miss) }
                }
                Err(f) => {
                    doubt = f.dead;
                    probe &= !f.probed; // 这样的通道高供电补得齐，看一回就够
                    self.why = f.why.clone();
                    if f.dark {
                        self.hot_at(v, &f.at, true);
                        return Ok(None);
                    }
                    if let Some(walked) = &f.walked {
                        like = Some(walked.clone());
                        self.nearly = Some(Nearly { h: h.clone(), spots: spots.clone(), picks: pick.clone(), walked: walked.clone() });
                    }
                    // 喷涂机没地方、有线没路，多半是喷涂机摆得不好，换个摆法就行，这种回合便宜，只算 0.2 回
                    if self.movable && (f.dead.is_some() || f.stuck_group.is_some()) {
                        step = 0.2;
                    }
                    f
                }
            };
            self.reshuffle(kit, &mut pick, h, v, &fail)?;
            if self.movable {
                self.move_coaters(&mut spots, &fail)?;
            }
            t += step;
        }
        Ok(None)
    }

    /// 每条通道用第 pick[c] 种排法；有一条没有排法是 None
    fn choose(&mut self, kit: &mut Kit, h: &[i32], seats: &[Vec<Taken>], pick: &[usize]) -> Option<Vec<(Rc<[Laid]>, usize)>> {
        let all: Vec<Rc<[Laid]>> = (0..h.len()).map(|c| self.plans_of(kit, c, h[c], &seats[c])).collect();
        let none = all.iter().any(|l| l.is_empty());
        (!none).then(|| all.into_iter().zip(pick).map(|(l, p)| (l.clone(), p % l.len())).collect())
    }

    fn layout<'a>(&'a self, p: &'a Model, v: &'a Vert, dx: i32, chosen: &[(Rc<[Laid]>, usize)], spots: &'a Spots, more: &'a [(i32, i32)]) -> Layout<'a> {
        let b = &*p.base;
        let mut runs = vec![Run { y: 0, k: 0, a: 0, b: 0, dir: 0 }; b.segs.len()];
        let mut cols = vec![0; b.sorters.len()];
        let mut floats = vec![None; p.nodes.len()];
        for (c, (all, i)) in chosen.iter().enumerate() {
            let Laid { plan, nodes } = &all[*i];
            let lane = &self.lanes[c];
            for (j, &id) in lane.segs.iter().enumerate() {
                let ((row, k), (a, z)) = (plan.at[j], plan.ext[j]);
                runs[id] = Run { y: v.base[c] + row as i32, k: k as i32, a: a as i32 + dx, b: z as i32 + dx, dir: b.segs[id].dir };
                b.segs[id].sorters().zip(&plan.cols[lane.first[j]..]).for_each(|(t, &col)| cols[t] = col as i32 + dx);
            }
            nodes.iter().for_each(|&(i, y)| floats[i] = Some(v.base[c] + y));
        }
        Layout { p, v, runs, cols, keep: &self.keep, floats, more, levels: self.levels, spots, drawn: self.drawn }
    }

    /// 通道这样高（不走线，段照头一种排法），还有几处供电盖不到；摆不下、说不准的是无穷大
    fn unlit_at(&mut self, kit: &mut Kit, heights: &[i32]) -> Res<usize> {
        const LOTS: usize = usize::MAX;
        let Some(s) = self.settle(kit, None, heights, f64::INFINITY)? else { return Ok(LOTS) };
        let (v, seats) = s.full.as_ref().ok_or(Odd)?;
        let Some(chosen) = self.choose(kit, &s.h, seats, &vec![0; s.h.len()]) else { return Ok(LOTS) };
        let p = self.p.clone();
        let spots = Spots::new(&p.base);
        Ok(match look(kit, self.layout(&p, v, 0, &chosen, &spots, &[]))? {
            None => LOTS,
            Some(Gap::Short(g)) if g.want.is_none() => g.miss.len(),
            Some(_) => 0,
        })
    }

    /// 出事的地方在哪几条通道，记一笔。dark 是没电的点：在工厂那行里的，上下两条通道都算
    fn hot_at(&mut self, v: &Vert, at: &[(f64, f64)], dark: bool) -> Vec<usize> {
        let rows = &self.p.base.rows;
        let mut hot = Vec::new();
        for &(_, y) in at {
            let c = rows.iter().zip(&v.cy).take_while(|(r, &cy)| ((cy + r.above) as f64) < y).count();
            let both = dark && c < rows.len() && y > (v.cy[c] - rows[c].below) as f64;
            for q in c..=c + both as usize {
                if !hot.contains(&q) {
                    hot.push(q);
                }
                self.heat[q] += 1.0;
            }
        }
        hot
    }

    /// 出事的那几条通道换排法
    fn reshuffle(&mut self, kit: &mut Kit, pick: &mut [usize], h: &[i32], v: &Vert, f: &Fail) -> Res<()> {
        let mut hot = self.hot_at(v, &f.at, false);
        if f.dead.is_some() {
            for c in 0..self.channels {
                if self.rnd.next() < 0.15 && !hot.contains(&c) {
                    hot.push(c);
                }
            }
        }
        let mut change = |me: &mut Self, c: usize| {
            let r = me.rnd.next();
            pick[c] = (r * me.plans_of(kit, c, h[c], &[]).len() as f64) as usize;
        };
        for &c in &hot {
            if self.rnd.next() < 0.7 {
                change(self, c);
            }
        }
        if hot.is_empty() || self.rnd.next() < 0.3 {
            let c = self.one_of(self.channels)?;
            change(self, c);
        }
        Ok(())
    }
    /// 随便挑一个；随机数正好是 1 时 JS 会挑到外面去，交回给它
    fn one_of(&mut self, n: usize) -> Res<usize> {
        Some((self.rnd.next() * n as f64) as usize).filter(|&i| i < n).ok_or(Odd)
    }

    /// 出事的地方旁边的喷涂机、集装机换个放法
    fn move_coaters(&mut self, spots: &mut Spots, f: &Fail) -> Res<()> {
        let p = self.p.clone();
        let b = &*p.base;
        let mut go = |me: &mut Self, id: Thing| {
            let rnd = &mut me.rnd;
            let skip = (rnd.next() * rnd.next() * 24.0) as i32;
            let at = match id {
                Thing::Piler(i) => &mut spots.pilers[i],
                Thing::Fan(i) => &mut spots.fans[i],
                Thing::Group(i) => {
                    let alone = b.groups[i].members.len() == 1;
                    let flip = rnd.next() < 0.3 && (alone || rnd.next() < 0.3);
                    spots.groups[i] = Spot { skip, flip, lift: rnd.next() < 0.25 };
                    return;
                }
            };
            *at = Spot { skip, ..Spot::default() };
        };
        if let Some(stuck) = f.stuck_group {
            // 这组没地方放：别的组让让
            for i in 0..b.groups.len() {
                if i != stuck && self.rnd.next() < 0.5 {
                    go(self, Thing::Group(i));
                }
            }
            return Ok(());
        }
        let mut near: Vec<Thing> = Vec::new();
        let close = |&&(_, x, y): &&(Thing, i32, i32)| f.at.iter().any(|&(a, b)| (a - x as f64).abs() + (b - y as f64).abs() < 6.0);
        for id in f.dead_things.iter().copied().chain(f.things.iter().filter(close).map(|t| t.0)) {
            if !near.contains(&id) {
                near.push(id);
            }
        }
        for &id in &near {
            if self.rnd.next() < 0.7 {
                go(self, id);
            }
        }
        if near.is_empty() && self.rnd.next() < 0.5 {
            let (g, q) = (b.groups.len(), b.pilers.len());
            let i = self.one_of(g + q + b.fans.len())?;
            go(self, if i < g { Thing::Group(i) } else if i < g + q { Thing::Piler(i - g) } else { Thing::Fan(i - g - q) });
        }
        Ok(())
    }

    /// 走几回：小图走一回便宜，多试几回
    fn times(&self, n: f64) -> f64 {
        let area = self.p.w as f64 * self.p.base.h as f64;
        round(n * self.pains.tries.max(USUAL / area).min(3.0)).max(1.0)
    }

    /// 有长宽比上限时，太扁了就把段最挤的通道加高到守得住
    fn stretch(&mut self, kit: &mut Kit, h: &[i32], w: i32) -> Res<Vec<i32>> {
        let mut h = h.to_vec();
        let least = (w as f64 / self.ratio - 1e-9).ceil();
        for _ in 0..40 {
            let Some(s) = self.settle(kit, None, &h, f64::INFINITY)? else { return Ok(h) };
            h.clone_from(&s.h);
            let mut more = least - s.height as f64;
            if more <= 0.0 {
                return Ok(h);
            }
            while more > 0.0 {
                // 差几行一次加够，再看站放不放得下
                let mut order: Vec<usize> = (0..h.len()).collect();
                let crowd = |c: usize| self.crowd(c) / (1 + h[c]) as f64;
                order.sort_by(|&a, &c| crowd(c).total_cmp(&crowd(a)));
                let Some(c) = order.into_iter().find(|&c| self.holds(kit, c, h[c] + 1, None)) else { return Ok(h) };
                h[c] += 1;
                more -= 1.0;
            }
        }
        Ok(h)
    }

    /// 从最矮的通道高起。返回这样至少多大（面积），怎么都放不下、或者不比 cap 小是 None，原因在 why
    pub fn open(&mut self, kit: &mut Kit, cap: f64) -> Res<Option<f64>> {
        let Some(low) = self.lowest(kit) else { return Ok(None) };
        self.hmin = low.clone();
        let w = width_of(&self.p, &self.p.station_x);
        self.w = (w - SLIM).max(1); // 先往窄了估
        match self.settle(kit, None, &low, (cap / self.w as f64).ceil())? {
            None => return Ok(self.give("站放不下")),
            Some(s) if s.full.is_none() => return Ok(self.not_smaller()),
            Some(_) => (),
        }
        self.h = if self.ratio < f64::INFINITY { self.stretch(kit, &low, w)? } else { low };
        self.dark = 0;
        self.rounds = 0;
        let Some(size) = self.size(kit, cap)? else { return Ok(None) };
        if size >= cap {
            return Ok(self.not_smaller());
        }
        let h = self.h.clone();
        self.w = w.min(self.p.w - self.slide(kit, At::default(), &[], &h, self.height)?.len() as i32);
        Ok(Some(self.height as f64 * self.w as f64))
    }

    /// 占地照原图的走一回
    pub fn still(&mut self, kit: &mut Kit) -> Res<Option<Best>> {
        let h = self.p.base.heights0.clone();
        self.as_drawn(&h);
        let mut r = None;
        for drawn in [true, false] {
            if drawn && !self.drawn {
                continue;
            }
            if !drawn && self.levels == 1 {
                break; // 只走地面的不重排：排法会用到半层
            }
            if !drawn {
                // 照原位走不通：通道里的段、站、配电站重新找地方再走
                self.drawn = false;
                self.plans.clear();
                self.settled.clear();
            }
            let go = Go { q: None, picks: None, spots: Spots::new(&self.p.base), more: Vec::new(), like: None };
            r = self.attempt(kit, &h, self.times(TRIES), go)?;
            if r.is_some() {
                break;
            }
        }
        Ok(r.map(|r| Best { same: true, ..r }))
    }

    /// 段、站、配电站都照原图摆。对不上的（多半是图比算出来的高）照旧重摆
    fn as_drawn(&mut self, h: &[i32]) {
        let p = self.p.clone();
        let b = &*p.base;
        let Some(v) = drawn(b) else { return };
        self.drawn = true;
        let mut all = Vec::new();
        for c in 0..self.channels {
            let seats: Vec<Taken> = (0..p.station_x.len()).filter_map(|k| self.station_seat(&p, k, v.station_y[k], c, &v.base, h, 0)).collect();
            let mut key = vec![c as i32, h[c]];
            key.extend(seats.iter().flat_map(|s| [s[0], s[2], s[3]]));
            let lane = &self.lanes[c];
            let plan = Plan {
                cost: 0.0,
                at: lane.segs.iter().map(|&id| ((b.segs[id].y - v.base[c]) as f64, 0.0)).collect(),
                ext: lane.segs.iter().map(|&id| (p.ab[id].0 as f64, p.ab[id].1 as f64)).collect(),
                cols: lane.segs.iter().flat_map(|&id| b.segs[id].sorters()).map(|t| p.col(t) as f64).collect(),
            };
            let nodes = self.floating[c].iter().map(|&i| (i, p.nodes[i].y - v.base[c])).collect();
            self.plans.insert(key.into(), [Laid { plan, nodes }].into());
            all.push(seats);
        }
        self.settled.insert(h.into(), Some(Rc::new(Settled { h: h.to_vec(), height: v.h, full: Some((v, all)) })));
    }

    /// 现在的通道高下整张至少多大
    fn size(&mut self, kit: &mut Kit, cap: f64) -> Res<Option<f64>> {
        let h = std::mem::take(&mut self.h);
        let Some(s) = self.settle(kit, None, &h, (cap / self.w as f64).ceil())? else {
            self.h = h;
            return Ok(self.give("站放不下"));
        };
        self.h = s.h.clone();
        self.height = s.height;
        Ok(Some(s.height as f64 * self.w as f64))
    }

    /// 在现在的通道高下走一回；走不通就把出事最多的通道加高 1 行。cap：面积比这小才要。没指望了是 None，原因在 why
    pub fn step(&mut self, kit: &mut Kit, cap: f64) -> Res<Option<Stepped>> {
        if self.height as f64 * self.w as f64 >= cap {
            return Ok(self.not_smaller());
        }
        let h = self.h.clone();
        let go = match self.nearly.take() {
            Some(n) => Go { q: None, picks: same_picks(&h, &n.h, &n.picks), spots: n.spots, more: Vec::new(), like: Some(n.walked) },
            None => Go { q: None, picks: None, spots: Spots::new(&self.p.base), more: Vec::new(), like: None },
        };
        if let Some(best) = self.attempt(kit, &h, self.times(TRIES), go)? {
            return Ok(Some(Stepped::Best(self.lower(kit, best)?)));
        }
        if kit.stop() || self.tired() {
            return Ok(self.stuck());
        }
        if (self.height + 1) as f64 * self.w as f64 >= cap {
            return Ok(self.not_smaller());
        }
        let unlit = self.why == UNLIT; // 供电设施要一整块空地：加在一条里，别摊开
        let old = |c: Option<usize>| c.and_then(|c| self.heat.get(c)).copied().unwrap_or(0.0);
        let heat: Vec<f64> = (0..h.len()).map(|c| old(Some(c)) + 0.2 * (old(c.checked_sub(1)) + old(Some(c + 1)))).collect(); // 自己加不了，隔壁的也有用
        let mut order: Vec<(usize, f64, f64)> = Vec::with_capacity(h.len());
        for (c, &x) in h.iter().enumerate() {
            let x = x as f64;
            order.push((c, if unlit { heat[c] + x / 100.0 } else { heat[c] / (1.0 + x) }, self.rnd.next()));
        }
        order.sort_by(|a, b| b.1.total_cmp(&a.1).then(a.2.total_cmp(&b.2)));
        order.retain(|o| self.holds(kit, o.0, h[o.0] + 1, None));
        let taller = |i: usize| order.get(i).map(|o| h.iter().enumerate().map(|(c, x)| x + (c == o.0) as i32).collect::<Vec<i32>>());
        let Some(first) = taller(0) else { return Ok(self.stuck()) };
        self.h = match taller(1).filter(|_| unlit) {
            // 缺电的，头两条里加哪条更管用，看一眼就知道
            Some(second) => {
                let less = self.unlit_at(kit, &second)?;
                if less < self.unlit_at(kit, &first)? { second } else { first }
            }
            None => first,
        };
        Ok(self.size(kit, cap)?.map(Stepped::Size))
    }
    /// 走过的回数够了，或者老是缺电
    fn tired(&mut self) -> bool {
        self.rounds += 1;
        self.rounds >= 10 || self.why == UNLIT && {
            self.dark += 1;
            self.dark > 3
        }
    }
    fn stuck<T>(&mut self) -> Option<T> {
        let why = if self.why.is_empty() { "活干够了" } else { &self.why };
        self.give(format!("走不通：{why}"))
    }
    pub fn not_smaller<T>(&mut self) -> Option<T> {
        self.give(if self.why.is_empty() { "不比现有的小".into() } else { format!("不比现有的小（{}）", self.why) })
    }
    fn give<T>(&mut self, why: impl Into<Cow<'static, str>>) -> Option<T> {
        self.why = why.into();
        None
    }

    /// 从走通了的 best 改一点再走：先照它补供电的地方占住；补过供电的不行再不占、让它重新挑。like：照着上一回的线走不走
    fn again(&mut self, kit: &mut Kit, best: &Best, h: &[i32], tries: f64, q: Option<(&Rc<Model>, At)>, like: bool) -> Res<Option<Best>> {
        let go = |more: Vec<(i32, i32)>| Go { q, spots: best.spots.clone(), more, picks: same_picks(h, &best.s.h, &best.picks), like: like.then(|| best.routed.walked.clone()) };
        let r = self.attempt(kit, h, tries, go(best.more.clone()))?;
        if r.is_some() || best.more.is_empty() {
            return Ok(r);
        }
        self.attempt(kit, h, tries, go(Vec::new()))
    }

    /// 走通了，一条条通道试着减 1 行
    fn lower(&mut self, kit: &mut Kit, mut best: Best) -> Res<Best> {
        'again: while !kit.stop() {
            for c in 0..self.channels {
                if best.s.h[c] <= self.hmin[c] {
                    continue;
                }
                let mut h = best.s.h.clone();
                h[c] -= 1;
                let height = self.settle(kit, None, &h, f64::INFINITY)?.map_or(NO_ROOM, |s| s.height);
                if height >= best.h || best.w as f64 > height as f64 * self.ratio + 1e-9 {
                    continue;
                }
                if let Some(r) = self.again(kit, &best, &h, self.times(LOWER_TRIES), None, true)?.filter(|r| r.h < best.h) {
                    best = r;
                    continue 'again;
                }
            }
            break;
        }
        Ok(best)
    }

    /// 照 start 换着走法再走几遍：通道多高不动，段换一种排法、喷涂机换个地方起头，占地加带子加弯最少的留下，连同它自己的起点；没有更少的是 None。
    /// 花到 work 这么多活为止
    pub fn roll(&mut self, kit: &mut Kit, mut start: Start, work: f64, bend: f64) -> Res<Option<(Best, Start)>> {
        let from = kit.used();
        let mut out = None;
        for _ in 0..ROLL_MOST {
            if kit.used() - from >= work || kit.late() {
                break;
            }
            let mut picks = start.picks.clone();
            for (c, pick) in picks.iter_mut().enumerate() {
                if self.rnd.next() < ROLL_LANES {
                    let all = self.plans_of(kit, c, start.h[c], &[]).len();
                    *pick = (self.rnd.next() * all as f64) as usize;
                }
            }
            let mut spots = start.spots.clone();
            for g in &mut spots.groups {
                if self.rnd.next() < ROLL_COATS {
                    let skip = (self.rnd.next() * self.rnd.next() * ROLL_REACH) as i32;
                    *g = Spot { skip, flip: self.rnd.next() < 0.3, lift: self.rnd.next() < 0.25 };
                }
            }
            let q = start.q.clone();
            let go = Go { q: Some((&q, start.at)), spots, more: start.more.clone(), picks: Some(picks), like: None };
            let Some(r) = self.attempt(kit, &start.h, 1.0, go)? else { continue };
            let rough = r.price(bend);
            if rough > start.rough * ROLL_SLACK {
                continue;
            }
            let t = self.trim(kit, r.clone())?;
            let least = t.price(bend);
            if least < start.least {
                start = Start { least, ..r.start(rough) };
                out = Some(t);
            }
        }
        Ok(out.map(|b| (b, start)))
    }
    /// 交出去的起点（Start::put）读回来，照这份底子接着走
    pub fn resume(&self, r: &mut Reader) -> Res<Start> {
        // 坏的起点别拿来开大数组：换着走法的图都不大，哪个数也到不了这么多
        let some = |v: i32| if v.abs() <= START_MOST { Ok(v) } else { Err(Odd) };
        let least = r.num()?;
        let at = At { all: some(r.int()?)?, left: some(r.int()?)?, right: some(r.int()?)?, w: some(r.int()?)? };
        let rough = r.num()?;
        let h = (0..self.channels).map(|_| some(r.int()?).and_then(|h| if h >= 0 { Ok(h) } else { Err(Odd) })).collect::<Res<Vec<_>>>()?;
        let picks = (0..self.channels).map(|_| r.many()).collect::<Res<Vec<_>>>()?;
        let mut spots = Spots::new(&self.p.base);
        for s in spots.groups.iter_mut().chain(&mut spots.pilers).chain(&mut spots.fans) {
            *s = Spot { skip: some(r.int()?)?, flip: r.flag()?, lift: r.flag()? };
        }
        let more = (0..some(r.int()?)?).map(|_| Ok((some(r.int()?)?, some(r.int()?)?))).collect::<Res<Vec<_>>>()?;
        if !r.0.is_empty() || self.p.w + at.w <= 0 {
            return Err(Odd);
        }
        Ok(Start { q: Rc::new(moved(&self.p, at)), at, h, picks, spots, more, rough, least })
    }

    /// 走通了、也收好了，把带子打磨短：占地、摆法不动，照原来的线重走一遍（build.rs 的 route）。供电补不齐就把原来补的钉在原处再来，还不行就还是原来那张
    pub fn trim(&mut self, kit: &mut Kit, best: Best) -> Res<Best> {
        // 几条增产剂带换着喂以后补不上电的，不换再来
        for (pin, swap) in [(false, true), (true, true), (false, false), (true, false)] {
            if !swap && best.q.base.mix.iter().all(Option::is_none) {
                break;
            }
            let r = self.rebuild(kit, &best, pin, swap)?;
            if let Some(r) = r {
                return Ok(r);
            }
        }
        Ok(best)
    }

    /// 照 old 再摆一回、照着它的线走，走通了打磨。pin：供电就钉在 old 补好的那几处
    fn rebuild(&mut self, kit: &mut Kit, old: &Best, pin: bool, swap: bool) -> Res<Option<Best>> {
        let s = old.s.clone();
        let (v, seats) = s.full.as_ref().ok_or(Odd)?;
        let Some(chosen) = self.choose(kit, &s.h, seats, &old.picks) else { return Err(Odd) };
        let q = old.q.clone();
        let mut more = old.more.clone();
        if pin {
            more.extend(old.nodes.iter().skip(old.routed.site.nodes.len()));
        }
        let layout = self.layout(&q, v, old.at.all, &chosen, &old.spots, &more);
        let Ok(mut r) = build(kit, layout, Try { trim: true, probe: false, like: Some(&old.routed.walked), doubt: None, lamps: &old.nodes, swap })? else { return Ok(None) };
        let q = match r.chains.take() {
            Some(chains) => {
                let mut b: Base = (*q.base).clone();
                b.mix.resize(chains.len(), None);
                b.chains = chains;
                Rc::new(Model { base: Rc::new(b), ..(*q).clone() })
            }
            None => q,
        };
        let chains = chain_cells(&q.base, &r)?;
        let Some(nodes) = fill(&q, v, &r.site, chains.iter().flat_map(|c| &c.cells).map(|c| (c.0, c.1)), &r.gap) else { return Ok(None) };
        let saved = trod(&old.q, v, &old.routed.site, &old.chains) - trod(&q, v, &r.site, &chains);
        Ok(Some(Best { q, w: old.w, h: old.h, s: s.clone(), routed: Rc::new(r), chains: chains.into(), nodes: nodes.into(), spots: old.spots.clone(), more, picks: old.picks.clone(), at: old.at, saved, same: old.same, again: None }))
    }

    /// 从 at 起，不用 dead 里的挪法，一列列能收到哪：只看摆不摆得下、高不高过 height，不走线
    fn slide(&mut self, kit: &mut Kit, mut at: At, dead: &[usize], h: &[i32], height: i32) -> Res<Vec<Moved>> {
        let p = self.p.clone();
        let is_left = left_stations(&p);
        let (west, east) = p.rims();
        let r = p.base.power.as_ref().map_or(0, |w| w.r);
        let keep = self.keep.clone();
        let inside = |q: &Model| {
            let within = |a: i32, z: i32| a >= west && z < q.w - east;
            (0..q.base.rows.len()).map(|r| q.row_ends(r)).all(|(a, z)| within(a, z))
                && q.station_x.iter().all(|x| *x >= 3 && x + 3 < q.w)
                && q.nodes.iter().zip(&*keep).all(|(n, &k)| !k || within(n.x - r, n.x + r))
        };
        let mut out = Vec::new();
        let mut off = [false; MOVES.len()];
        dead.iter().for_each(|&i| off[i] = true);
        let mut i = 0;
        while i < MOVES.len() {
            let [all, left, right] = MOVES[i];
            let next = At { all: at.all + all, left: at.left + left, right: at.right + right, w: at.w - 1 };
            if !off[i] {
                let q = shift(&p, &is_left, next);
                if inside(&q) && height as f64 <= q.w as f64 * self.ratio + 1e-9 && self.settle(kit, Some((&q, next.all)), h, f64::INFINITY)?.is_some_and(|s| s.height <= height) {
                    out.push(Moved { at: next, q: Rc::new(q), i });
                    at = next;
                    i = 0;
                    continue;
                }
            }
            off[i] = true;
            i += 1;
        }
        Ok(out)
    }

    /// 收窄：右边的站靠过来；整片工厂连右边的站靠过去；左边的站也跟着；只裁右边的空列。
    /// 先不走线、只看摆不摆得下，一列列挪到头；再从最窄的走起，走不通折半往回退。cap：面积比这小才要，再窄也到不了的不走
    pub fn narrow(&mut self, kit: &mut Kit, mut best: Best, cap: f64) -> Res<Best> {
        let mut dead = Vec::new();
        let mut at = At::default();
        while !kit.stop() {
            let way = self.slide(kit, at, &dead, &best.s.h.clone(), best.h)?;
            let Some(far) = way.iter().position(|m| (m.q.w as f64 * best.h as f64) < cap) else { break }; // 至少收到这一步才有用
            let (mut lo, mut hi) = (0, way.len()); // 收到第几步走得通
            while lo < hi && hi > far && !kit.stop() {
                let mid = if hi == way.len() && lo == 0 { hi } else { (far + 1).max((lo + hi + 1) >> 1) };
                let to = &way[mid - 1];
                let q = Some((&to.q, to.at));
                let h = best.s.h.clone();
                let tries = self.times(NARROW_TRIES);
                let mut r = self.again(kit, &best, &h, tries, q, true)?.filter(|r| r.h <= best.h);
                if r.is_none() && self.pains.afresh {
                    r = self.again(kit, &best, &h, tries, q, false)?.filter(|r| r.h <= best.h); // 照上一回的线改不成，从头走还可能成
                }
                if let Some(r) = r {
                    best = r;
                    at = to.at;
                    lo = mid;
                } else {
                    hi = mid - 1;
                }
            }
            if lo == way.len() {
                continue; // 还能不能再挪，再看一眼
            }
            if lo <= far && best.area() >= cap {
                break;
            }
            dead.push(way[lo].i);
        }
        Ok(best)
    }
}

/// p 照 at 挪
fn shift(p: &Model, is_left: &[bool], at: At) -> Model {
    let dx: Vec<i32> = is_left.iter().map(|&l| if l { at.left } else { at.right }).collect();
    shifted(p, &vec![0; p.cx.len()], at.all, Some(&dx), p.w + at.w)
}
fn moved(p: &Model, at: At) -> Model {
    shift(p, &left_stations(p), at)
}

/// 哪些站在工厂左边（按各行头尾的平均算中线）
fn left_stations(p: &Model) -> Vec<bool> {
    let rows = &p.base.rows;
    let mid = rows.iter().map(|r| p.cx[r.first] + p.cx[r.first + r.n - 1]).sum::<i32>() as f64 / (2 * rows.len()) as f64;
    p.station_x.iter().map(|&x| (x as f64) < mid).collect()
}

/// 工厂、行里的配电站、站从最左到最右一共几列：收窄最多收到这么宽
pub fn width_of(p: &Model, station_x: &[i32]) -> i32 {
    let r = p.base.power.as_ref().map_or(0, |w| w.r);
    let nodes = p.nodes.iter().filter(|n| n.row.is_some()).map(|n| (n.x - r, n.x + r));
    let rows = (0..p.base.rows.len()).map(|r| p.row_ends(r));
    let ends = nodes.chain(rows).chain(station_x.iter().map(|x| (x - 3, x + 3)));
    let (a, z) = ends.fold((i32::MAX, i32::MIN), |e, (a, z)| (e.0.min(a), e.1.max(z)));
    let (west, east) = p.rims();
    z - a + 1 + west + east
}

/// 站往外让：左边有站就整片往右 l 格，右边的站再往右 r 格
fn apart(p: &Model, is_left: &[bool], l: i32, r: i32) -> Model {
    let dx: Vec<i32> = is_left.iter().map(|&left| if left { 0 } else { l + r }).collect();
    shifted(p, &vec![0; p.cx.len()], l, Some(&dx), p.w + l + r)
}

/// 给站口的喷涂机腾地方：站（连着旁边的喷涂机）往外让 n 列
pub fn aside(p: &Model, n: i32) -> Model {
    let is_left = left_stations(p);
    let when = |b: bool| if is_left.contains(&b) { n } else { 0 };
    apart(p, &is_left, when(true), when(false))
}

/// 站和工厂上下错不开、把高度撑住了：横着让开几列，换矮几行。挑估出来面积最小的
pub fn unstick(kit: &mut Kit, p: &Model) -> Res<Option<Model>> {
    let is_left = left_stations(p);
    let has = |b: bool| is_left.contains(&b);
    // 站都让开了最矮也有这么高
    let height = match vertical(p, &p.station_x, &p.hmin, None, true)? {
        Ok(v) => v.h,
        Err(l) if l.hopeless() => return Ok(None),
        Err(l) => l.h,
    };
    let mut best: Option<(i32, i32, i32)> = None;
    for l in 0..=6 {
        for r in 0..=6 {
            if (l == 0 && r == 0) || (l > 0 && !has(true)) || (r > 0 && !has(false)) {
                continue;
            }
            // 只看站和工厂隔多远，不用真挪整片
            let x: Vec<i32> = p.station_x.iter().zip(&is_left).map(|(x, &left)| x + if left { -l } else { r }).collect();
            let width = width_of(p, &x);
            if best.is_some_and(|b| height * width >= b.0) {
                continue;
            }
            kit.seats.seats += 300.0;
            let area = least_height(p, &x)?.0 * width;
            if best.is_none_or(|b| area < b.0) {
                best = Some((area, l, r));
            }
        }
    }
    Ok(best.map(|(_, l, r)| apart(p, &is_left, l, r)))
}
