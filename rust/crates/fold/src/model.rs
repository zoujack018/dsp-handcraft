//! 叠带用的模型，就是 JS 的 P（各是什么见 src/plan/fold/parse.js 开头）。读图还在 JS，读好的 P 和游戏的表摊成一串数交过来（[`read`]，
//! 写的那头是 src/plan/fold/whole.js 的 pack，先后要一样）。几份底子里不变的放在 [`Base`]，横着挪来挪去的放在 [`Model`]。
//!
//! 位置全是整数格。数不是整数、编号出了界、太大的，回 [`Odd`]：JS 从头照自己的做。
use std::collections::HashMap;
use std::hash::{BuildHasherDefault, Hasher};
use std::rc::Rc;

use data::{power_apart, station_span, ItemId};

use crate::seat::{self, Seats};

/// 这边做不了：数不对，或者走到了不该有的地方
#[derive(Debug)]
pub struct Odd;
pub type Res<T> = Result<T, Odd>;

/// 顺着读 JS 交来的数
pub struct Reader<'a>(pub &'a [f64]);
impl Reader<'_> {
    pub fn num(&mut self) -> Res<f64> {
        let (&v, rest) = self.0.split_first().ok_or(Odd)?;
        self.0 = rest;
        Ok(v)
    }
    pub fn int(&mut self) -> Res<i32> {
        let v = self.num()?;
        if v.fract() == 0.0 && v.abs() <= 1e6 { Ok(v as i32) } else { Err(Odd) }
    }
    pub fn many(&mut self) -> Res<usize> {
        usize::try_from(self.int()?).map_err(|_| Odd)
    }
    pub fn flag(&mut self) -> Res<bool> {
        Ok(self.num()? != 0.0)
    }
    /// 0～n-1 里的一个；-1 是没有
    pub fn maybe(&mut self, n: usize) -> Res<Option<usize>> {
        match self.int()? {
            -1 => Ok(None),
            v if v >= 0 && (v as usize) < n => Ok(Some(v as usize)),
            _ => Err(Odd),
        }
    }
    pub fn nth(&mut self, n: usize) -> Res<usize> {
        self.maybe(n)?.ok_or(Odd)
    }
    /// 先是几个，再一个个读
    pub fn list<T>(&mut self, mut one: impl FnMut(&mut Self) -> Res<T>) -> Res<Vec<T>> {
        let n = self.int()?;
        (0..n).map(|_| one(self)).collect()
    }
    fn array<const N: usize>(&mut self) -> Res<[f64; N]> {
        let mut out = [0.0; N];
        for v in &mut out {
            *v = self.num()?;
        }
        Ok(out)
    }
    fn ints<const N: usize>(&mut self) -> Res<[i32; N]> {
        let mut out = [0; N];
        for v in &mut out {
            *v = self.int()?;
        }
        Ok(out)
    }
}

/// 几个整数当键用的散列。只拿来查，不看先后，撞了也只是慢一点
#[derive(Default, Clone, Copy)]
pub struct Fx(u64);
impl Hasher for Fx {
    fn finish(&self) -> u64 {
        self.0 ^ (self.0 >> 32)
    }
    fn write(&mut self, bytes: &[u8]) {
        let (all, rest) = bytes.as_chunks::<8>();
        all.iter().for_each(|b| self.write_u64(u64::from_le_bytes(*b)));
        if !rest.is_empty() {
            let mut b = [0; 8];
            b[..rest.len()].copy_from_slice(rest);
            self.write_u64(u64::from_le_bytes(b));
        }
    }
    fn write_u64(&mut self, v: u64) {
        self.0 = (self.0.rotate_left(23) ^ v).wrapping_mul(0xf135_7aea_2e62_a9c5);
    }
    fn write_usize(&mut self, v: usize) {
        self.write_u64(v as u64);
    }
}
pub type Table<V> = HashMap<Box<[i32]>, V, BuildHasherDefault<Fx>>;

/// 一个建造盒（gamedata.js 的 GAME_BOXES）
#[derive(Clone, Copy)]
pub struct GameBox {
    pub x0: f64,
    pub x1: f64,
    pub y0: f64,
    pub y1: f64,
    pub z0: f64,
    pub z1: f64,
}
fn boxes(r: &mut Reader) -> Res<Vec<GameBox>> {
    r.list(|r| r.array().map(|[x0, x1, y0, y1, z0, z1]| GameBox { x0, x1, y0, y1, z0, z1 }))
}

/// 四边各一个数
#[derive(Clone, Copy)]
pub struct Sides<T> {
    pub left: T,
    pub right: T,
    pub below: T,
    pub above: T,
}

/// 工厂一侧的一个槽：离中心几列、分拣器真实的 x（channels.js 的 slotOffsets）、落点（gamedata.js 的 slotPoint）
#[derive(Clone, Copy)]
struct Slot {
    k: i32,
    off: f64,
    at: (f64, f64),
}

/// 一种工厂（JS 的 g：同一种、同样叠几层、同一个配方的共用一份）。两侧的数：0 下侧、1 上侧
#[derive(Clone)]
pub struct Kind {
    /// 中心到最边上那列几格；本体、分拣器的边在中心往下往上几格
    pub half: i32,
    pub below: i32,
    pub above: i32,
    pub edge: [i32; 2],
    /// 没有准位置的槽，落点在中心往上几格
    face: [f64; 2],
    /// 同种挨着放隔几格；东西向的格宽；和站中心横着差这么多以内就得上下错开（common.js 的 machineStationX）
    pub pitch: i32,
    pub ew: f64,
    pub station_x: f64,
    /// 碰撞体：中心偏多少、宽、高
    pub collider: [f64; 4],
    /// 配电站要让开几格、碰撞体四边的余量（gamedata.js 的 substationPad）
    pub pad: Sides<i32>,
    pub margin: Option<Sides<f64>>,
    pub boxes: Vec<GameBox>,
    /// 占哪几格（离中心）：本体，和比本体大的碰撞体盖到的
    pub body: Vec<(i32, i32)>,
    slots: [Vec<Slot>; 2],
}
impl Kind {
    fn read(r: &mut Reader) -> Res<Kind> {
        let [half, below, above, low, high, pitch] = r.ints()?;
        let [f0, f1, ew, station_x] = r.array()?;
        let collider = r.array()?;
        let [left, right, down, up] = r.ints()?;
        let margin = if r.flag()? { Some(r.array().map(|[left, right, below, above]| Sides { left, right, below, above })?) } else { None };
        let boxes = boxes(r)?;
        let mut slots = || r.list(|r| Ok(Slot { k: r.int()?, off: r.num()?, at: (r.num()?, r.num()?) }));
        let [sx, sy, w, h] = collider;
        let hits = |x: i32, y: i32| (sx - x as f64).abs() < w / 2.0 - 1e-6 && (sy - y as f64).abs() < h / 2.0 - 1e-6; // rules/geometry.js 的 inBox
        let own = |x: i32, y: i32| x.abs() <= half && y >= -below && y <= above;
        let far = 32;
        let body = (-far..=far).flat_map(|y| (-far..=far).map(move |x| (x, y))).filter(|&(x, y)| own(x, y) || hits(x, y)).collect();
        if [half, below, above].iter().any(|v| !(0..far).contains(v)) || w.max(h) + sx.abs().max(sy.abs()) >= far as f64 {
            return Err(Odd);
        }
        Ok(Kind {
            half, below, above, pitch, ew, station_x, collider, margin, boxes, body,
            edge: [low, high],
            face: [f0, f1],
            pad: Sides { left, right, below: down, above: up },
            slots: [slots()?, slots()?],
        })
    }
    /// 分拣器在工厂这头的落点（相对工厂中心），off：接的那格带在中心右边几列
    pub fn slot(&self, top: bool, off: i32) -> (f64, f64) {
        let side = top as usize;
        self.slots[side].iter().find(|s| s.k == off).map_or((off as f64, self.face[side]), |s| s.at)
    }
    /// 原来在 want 那列的分拣器能用哪些槽，近的先试（channels.js 的 seatPrep）
    fn way(&self, top: bool, want: i32, seats: &mut Seats) -> Res<usize> {
        let mut l: Vec<&Slot> = self.slots[top as usize].iter().collect();
        l.sort_by_key(|s| ((s.k - want).abs(), s.k));
        let (k, off): (Vec<f64>, Vec<f64>) = l.iter().map(|s| (s.k as f64, s.off)).unzip();
        seats.way(&k, &off).ok_or(Odd)
    }
}

/// 两座供电离得再远就不用查了
const NEAR: usize = 16;
/// 供电设施（common.js 的 envOf 里 power 那份）
#[derive(Clone)]
pub struct Power {
    /// 中心往外占几格：配电站 1，感应塔 0
    pub r: i32,
    pub cover: f64,
    pub link: f64,
    /// 离站中心这么多格以内不行
    pub station_x: i32,
    pub station_y: i32,
    pub boxes: Vec<GameBox>,
    /// 偏 (x, y) 格是不是太近
    close: [[bool; NEAR]; NEAR],
}
impl Power {
    fn read(r: &mut Reader, ew: f64) -> Res<Power> {
        let [id, size, station_x, station_y] = r.ints()?;
        let [cover, link] = r.array()?;
        let id = ItemId(u32::try_from(id).map_err(|_| Odd)?);
        let ew = if size > 0 { None } else { Some([ew, 1.0]) };
        let apart = |x: usize, y: usize| power_apart(id, id, x as f64, y as f64, ew);
        if !(0..=1).contains(&size) || !apart(NEAR, 0) || !apart(0, NEAR) {
            return Err(Odd);
        }
        let mut close = [[false; NEAR]; NEAR];
        for (y, row) in close.iter_mut().enumerate() {
            for (x, c) in row.iter_mut().enumerate() {
                *c = !apart(x, y);
            }
        }
        Ok(Power { r: size, cover, link, station_x, station_y, boxes: boxes(r)?, close })
    }
    /// 两座偏 (dx, dy) 格能不能这么近
    #[inline]
    pub fn apart(&self, dx: i32, dy: i32) -> bool {
        let (x, y) = (dx.unsigned_abs() as usize, dy.unsigned_abs() as usize);
        x >= NEAR || y >= NEAR || !self.close[y][x]
    }
}

/// 一行工厂：中心行，中心往下往上几格，头一台的编号、几台（工厂照行、照从左到右编号）
#[derive(Clone)]
pub struct Row {
    pub cy: i32,
    pub below: i32,
    pub above: i32,
    pub first: usize,
    pub n: usize,
    /// 跨线图剪开的一半：中心离线边最少、最多几行。东西向一格越往北越窄，挨得紧的工厂往北挪了会撞
    pub near: i32,
    pub far: i32,
}
impl Row {
    pub fn machines(&self) -> std::ops::Range<usize> {
        self.first..self.first + self.n
    }
}

/// 一段取放段：在哪条通道、原来第几行、往哪走；它的分拣器从第几根起、几根；一样的几根合成一种（seat 用）
#[derive(Clone)]
pub struct Seg {
    pub channel: usize,
    pub y: i32,
    pub dir: i32,
    first: usize,
    n: usize,
    /// 带着是哪种工厂
    kinds: Vec<(seat::Kind, usize)>,
}
impl Seg {
    pub fn sorters(&self) -> std::ops::Range<usize> {
        self.first..self.first + self.n
    }
    /// 分拣器改从第几根起
    pub fn at(&mut self, first: usize) {
        self.first = first;
    }
}
impl Sorter {
    /// 能用哪些槽（Seats::way 的编号）
    pub fn way(&self) -> usize {
        self.way
    }
}
/// 一根分拣器：哪台工厂、接的那格带在它中心右边几列、接不接在工厂上侧（工厂在通道下面那行）、是不是往带上放、能用哪些槽
#[derive(Clone, Copy)]
pub struct Sorter {
    pub machine: usize,
    pub off: i32,
    pub top: bool,
    pub out: bool,
    way: usize,
}

#[derive(Clone)]
pub struct Gap {
    pub row: usize,
    pub y0: i32,
    pub y1: i32,
    pub up: bool,
    /// 接在上面的分拣器取料那头：在带子右边几格、比这行工厂的中心高几格
    pub taps: Vec<(f64, f64)>,
}
#[derive(Clone)]
pub struct Station {
    pub y: i32,
    pub pls: bool,
    pub ports: i32,
    /// 跨线图剪开的一半：中心在第 x 列时离线边至少几行（对面那半有站）。空的是不管
    pub clear: Vec<i32>,
}
/// 一台喷涂机：原来的位置、背后那格在哪边、货带前后接着哪座站（没接站是 None）
#[derive(Clone)]
pub struct Coater {
    pub id: usize,
    pub x: i32,
    pub y: i32,
    pub back: (i32, i32),
    pub around: [Option<usize>; 2],
}
#[derive(Clone)]
pub struct Group {
    pub k: i32,
    /// 朝向 ÷ 90
    pub turn: usize,
    pub dir: (i32, i32),
    pub station: Option<usize>,
    pub ends_chain: bool,
    pub members: Vec<Coater>,
    /// 一分钟最多吃几个增产剂
    pub load: f64,
}
#[derive(Clone)]
pub struct Piler {
    pub y: i32,
    pub dir: (i32, i32),
}
/// 一条带经过的一样东西
#[derive(Clone, Copy)]
pub enum Part {
    Station { st: usize, out: bool },
    /// 不接站的图的口：哪一边、原来第几行、是不是进料口。几个口要在一处的一起搬：y 是整组的中间，自己离它 off 行，
    /// 整组从 lo 行到 hi 行；最多挪 reach 行（-1 不限）
    Port { side: usize, y: i32, into: bool, off: i32, lo: i32, hi: i32, reach: i32 },
    Fan { fan: usize, out: bool },
    /// 跨线图剪开的一头：第 x 列、高度 k，在最上一行（top）还是最下一行，是不是从那边进来的。列和高度定死，行跟着图高走
    Door { x: i32, k: i32, top: bool, into: bool },
    Pile(usize),
    Gap(usize),
    Coat(usize),
    /// 给第几组喷涂机供增产剂
    Feeds(usize),
    Seg(usize),
}
/// 站的一个口（rules/station.js 的 STATION_PORTS）
#[derive(Clone)]
pub struct Port {
    pub slot: i32,
    pub at: (i32, i32),
    pub way: (i32, i32),
}

/// 几份底子里都一样的
#[derive(Clone)]
pub struct Base {
    pub h: i32,
    pub north_south: bool,
    pub edge: Option<[bool; 2]>,
    /// 跨线图剪开的一半：线在图的上边（true）还是下边
    pub line: Option<bool>,
    /// 流速监测器放在哪条带上
    pub watch: Option<usize>,
    pub ew: f64,
    pub given: f64,
    /// 图高几行时最宽的那格是标准格的几倍（plan/power.js 的 powerScale），更高的照最后一个
    wide: Vec<f64>,
    pub power: Option<Power>,
    pub ports: Vec<Port>,
    /// 集装机前后三格，头顶最低能过第几个半层的带
    pub over: [i32; 3],
    /// 喷涂机、集装机、分流器的建造盒
    pub items: [Vec<GameBox>; 3],
    pub kinds: Vec<Kind>,
    pub rows: Vec<Row>,
    /// 每台工厂是哪种
    pub kind_of: Vec<usize>,
    pub segs: Vec<Seg>,
    pub sorters: Vec<Sorter>,
    /// 每条通道有哪几段
    pub lanes: Vec<Vec<usize>>,
    pub gaps: Vec<Gap>,
    pub stations: Vec<Station>,
    pub groups: Vec<Group>,
    /// 每台喷涂机是哪组的
    pub group_of: Vec<usize>,
    pub pilers: Vec<Piler>,
    /// 每台分流器原来第几行
    pub fans: Vec<i32>,
    pub chains: Vec<Vec<Part>>,
    /// 有没有过线的带子
    pub doors: bool,
    /// 每条带是第几类增产剂带：同一类的，喂的喷涂机可以换来换去（src/plan/fold/feeds.js）
    pub mix: Vec<Option<usize>>,
    /// 一条增产剂带一分钟送得了几个
    pub feed_most: f64,
    pub heights0: Vec<i32>,
    /// 换到工厂另一侧的是哪几段（flip.rs），原图是空的
    pub turned: Vec<usize>,
    /// 两座站横着差几列时上下至少差几行：都是行星内物流站的在 1，别的在 0；再远的不用错开
    station_dy: [Vec<i32>; 2],
    /// 原图各行工厂的上下沿（vertical.js 的 stretch）
    pub edges: Vec<f64>,
}
impl Base {
    pub fn kind(&self, machine: usize) -> &Kind {
        &self.kinds[self.kind_of[machine]]
    }
    pub fn channels(&self) -> usize {
        self.rows.len() + 1
    }
    /// 第 c 条通道至少几行：有带子过线的，挨着线的那条要留一行
    pub fn least(&self, c: usize) -> i32 {
        (self.doors && self.line.is_some_and(|top| c == if top { self.rows.len() } else { 0 })) as i32
    }
    /// 第 c 条通道在两行工厂中间
    pub fn inner(&self, c: usize) -> bool {
        c > 0 && c < self.rows.len()
    }
    /// 第 id 段换到那行工厂的另一侧（上面换下面）是什么样：段，和它的分拣器。两边的工厂都接着的、那一侧没有口的换不了，是 None
    pub fn turn(&self, id: usize, seats: &mut Seats) -> Res<Option<(Seg, Vec<Sorter>)>> {
        let mut s = self.segs[id].clone();
        let mut l = self.sorters[s.sorters()].to_vec();
        let up = !l[0].top; // 换完是不是在工厂上面
        if l.iter().any(|t| t.top == up || self.kind(t.machine).slots[up as usize].is_empty()) {
            return Ok(None);
        }
        let row = &self.rows[if up { s.channel } else { s.channel - 1 }];
        (s.channel, s.y) = if up { (s.channel + 1, row.cy + row.above + 1) } else { (s.channel - 1, row.cy - row.below - 1) };
        for (k, kind) in &mut s.kinds {
            (k.top, k.edge) = (up, self.kinds[*kind].edge[up as usize] as f64);
        }
        for i in 0..l.len() {
            let like = |t: &Sorter| self.kind_of[t.machine] == self.kind_of[l[i].machine] && t.off == l[i].off;
            let way = match l[..i].iter().find(|t| like(t)) {
                Some(t) => t.way,
                None => self.kind(l[i].machine).way(up, l[i].off, seats)?,
            };
            (l[i].top, l[i].way) = (up, way);
        }
        Ok(Some((s, l)))
    }
    /// 这几段换了边的底子（都换得了的才给）
    pub fn turned(&self, ids: &[usize], seats: &mut Seats) -> Res<Base> {
        let mut b = self.clone();
        for &id in ids {
            let (s, l) = self.turn(id, seats)?.ok_or(Odd)?;
            b.lanes[b.segs[id].channel].retain(|&i| i != id);
            let lane = &mut b.lanes[s.channel];
            lane.insert(lane.partition_point(|&i| i < id), id);
            b.sorters[s.sorters()].copy_from_slice(&l);
            b.segs[id] = s;
        }
        b.turned = ids.to_vec();
        if b.lanes.iter().all(|l| few(l, &b.segs)) { Ok(b) } else { Err(Odd) }
    }
    pub fn scale(&self, h: i32) -> f64 {
        self.wide[(h.max(0) as usize).min(self.wide.len() - 1)]
    }
    pub fn station_dy(&self, i: usize, j: usize, dx: i32) -> i32 {
        let both = self.stations[i].pls && self.stations[j].pls;
        self.station_dy[both as usize].get(dx.unsigned_abs() as usize).copied().unwrap_or(0)
    }
}

/// 供电设施的中心；row：夹在哪行工厂里，比那行中心高 dy 格；没有的漂在通道里
#[derive(Clone, Copy)]
pub struct Node {
    pub x: i32,
    pub y: i32,
    pub row: Option<usize>,
    pub dy: i32,
}

/// 一份底子：工厂、站、供电横着在哪
#[derive(Clone)]
pub struct Model {
    pub base: Rc<Base>,
    pub w: i32,
    /// 每台工厂的中心
    pub cx: Vec<i32>,
    /// 每段最左最右的列
    pub ab: Vec<(i32, i32)>,
    pub nodes: Vec<Node>,
    pub gap_x: Vec<i32>,
    pub station_x: Vec<i32>,
    pub group_x: Vec<i32>,
    pub piler_x: Vec<i32>,
    pub fan_x: Vec<i32>,
    /// 每条通道最矮几行
    pub hmin: Vec<i32>,
    /// 站整条让开有段的通道（vertical.js 的 P.clear）
    pub clear: bool,
}
impl Model {
    pub fn left(&self, m: usize) -> i32 {
        self.cx[m] - self.base.kind(m).half
    }
    pub fn right(&self, m: usize) -> i32 {
        self.cx[m] + self.base.kind(m).half
    }
    /// 第 r 行最左、最右那台的外沿
    pub fn row_ends(&self, r: usize) -> (i32, i32) {
        let row = &self.base.rows[r];
        (self.left(row.first), self.right(row.first + row.n - 1))
    }
    pub fn right_end(&self) -> i32 {
        (0..self.base.rows.len()).map(|r| self.row_ends(r).1).max().unwrap_or(0)
    }
    /// 第 s 根分拣器接的那格带在第几列
    pub fn col(&self, s: usize) -> i32 {
        let t = &self.base.sorters[s];
        self.cx[t.machine] + t.off
    }
    /// 第 id 段最左最右的列，它的分拣器各跟着自己的工厂再挪 by 格
    pub fn span(&self, id: usize, by: impl Fn(usize) -> i32) -> (i32, i32) {
        self.base.segs[id].sorters().fold((i32::MAX, i32::MIN), |(a, b), t| {
            let col = self.col(t) + by(self.base.sorters[t].machine);
            (a.min(col), b.max(col))
        })
    }
    /// 不接站的图，左右两边各要给口留几列（search.js 的 rims）
    pub fn rims(&self) -> (i32, i32) {
        self.base.edge.map_or((0, 0), |[l, r]| (l as i32, r as i32))
    }
}

/// 一条通道的段，照从左到右排好（channels.js 的 leftFirst，一样的照原来的先后）
pub struct Lane {
    /// 段的编号；每段的分拣器从第几根起；每根分拣器接的工厂现在在第几列
    pub segs: Vec<usize>,
    pub first: Vec<usize>,
    cx: Vec<i32>,
    /// 摊平了交给 seat 的，真要排才做
    ch: Option<seat::Channel>,
}
impl Lane {
    /// by：每台工厂又往右挪了几格
    pub fn new(p: &Model, c: usize, by: impl Fn(usize) -> i32) -> Lane {
        Lane::of(p, &p.base.lanes[c], by)
    }
    /// 就这几段
    pub fn of(p: &Model, ids: &[usize], by: impl Fn(usize) -> i32) -> Lane {
        let b = &*p.base;
        let mut segs: Vec<((i32, i32), usize)> = ids.iter().map(|&id| (p.span(id, &by), id)).collect();
        segs.sort_by_key(|s| s.0);
        let mut l = Lane { segs: segs.iter().map(|s| s.1).collect(), first: Vec::with_capacity(segs.len()), cx: Vec::new(), ch: None };
        for &(_, id) in &segs {
            l.first.push(l.cx.len());
            l.cx.extend(b.segs[id].sorters().map(|t| p.cx[b.sorters[t].machine] + by(b.sorters[t].machine)));
        }
        l
    }
    /// 每根分拣器（照这条通道里的先后）
    pub fn sorters<'a>(&'a self, b: &'a Base) -> impl Iterator<Item = &'a Sorter> + 'a {
        self.segs.iter().flat_map(|&id| &b.sorters[b.segs[id].sorters()])
    }
    /// 认得出是同一回事的键：哪条通道、每段的分拣器各在哪一列
    pub fn key(&self, b: &Base, c: usize) -> Vec<i32> {
        let mut key = Vec::with_capacity(self.cx.len() + self.segs.len() + 1);
        key.push(c as i32 + if b.turned.is_empty() { 0 } else { 1 << 16 }); // 换过边的，一样的列也不是一回事
        let mut cx = self.cx.iter();
        for &id in &self.segs {
            key.extend(b.sorters[b.segs[id].sorters()].iter().zip(&mut cx).map(|(t, x)| x + t.off));
            key.push(i32::MIN);
        }
        key
    }
    pub fn channel(&mut self, b: &Base, c: usize) -> &mut seat::Channel {
        self.ch.get_or_insert_with(|| {
            let bottom = if c > 0 { b.rows[c - 1].cy + b.rows[c - 1].above + 1 } else { 0 };
            let (mut segs, mut sorters, mut kinds) = (Vec::new(), Vec::with_capacity(self.cx.len()), Vec::new());
            for (i, &id) in self.segs.iter().enumerate() {
                let s = &b.segs[id];
                let first = sorters.len();
                sorters.extend(b.sorters[s.sorters()].iter().zip(&self.cx[first..]).map(|(t, &cx)| seat::Sorter { seg: i, top: t.top, out: t.out, cx: cx as f64, col: (cx + t.off) as f64, way: t.way }));
                let cols = sorters[first..].iter().map(|t| t.col);
                segs.push(seat::Seg { a: cols.clone().fold(f64::INFINITY, f64::min), b: cols.fold(f64::NEG_INFINITY, f64::max), dir: s.dir as f64, row: (s.y - bottom) as f64 });
                kinds.extend(s.kinds.iter().map(|k| seat::Kind { seg: i, ..k.0 }));
            }
            let above = if c > 0 { b.rows[c - 1].above } else { 0 };
            let below = b.rows.get(c).map_or(0, |r| r.below);
            seat::Channel::new(segs, sorters, kinds, above as f64, below as f64)
        })
    }
}

/// 一条通道的段、分拣器没有多到 seat 做不了
pub fn few(l: &[usize], segs: &[Seg]) -> bool {
    l.len() <= seat::MAX_SEGS && l.iter().map(|&i| segs[i].n).sum::<usize>() <= seat::MAX_SORTERS
}

/// 两座站横着差 0、1、2… 列时上下至少差几行，到不用错开为止
fn station_dy(ew: f64, gap: f64) -> Res<Vec<i32>> {
    if !(ew > 0.1 && gap < 1e3) {
        return Err(Odd);
    }
    let least = |dx: i32| (0..).find(|&dy| !(station_span(dx as f64, dy as f64, ew) < gap)).unwrap_or(0);
    Ok((0..).map(least).take_while(|&dy| dy > 0).collect())
}

/// 图最大几格
const MOST: i64 = 1 << 20;

/// 读进来：先后同 whole.js 的 pack
pub fn read(r: &mut Reader, seats: &mut Seats) -> Res<Model> {
    let [w, h] = r.ints()?;
    if w < 1 || h < 1 || w as i64 * h as i64 > MOST {
        return Err(Odd);
    }
    let north_south = r.flag()?;
    let edge = if r.flag()? { Some([r.flag()?, r.flag()?]) } else { None };
    let line = match r.int()? {
        0 => None,
        v => Some(v == 1),
    };
    let watch = r.maybe(1 << 16)?;
    let [ew, given, station_ew, gap, gap_pls] = r.array()?;
    let wide = r.list(Reader::num)?;
    let power = if r.flag()? { Some(Power::read(r, ew)?) } else { None };
    let ports = r.list(|r| r.ints().map(|[slot, dx, dy, nx, ny]| Port { slot, at: (dx, dy), way: (nx, ny) }))?;
    let over = r.ints()?;
    let items = [boxes(r)?, boxes(r)?, boxes(r)?];
    let kinds = r.list(Kind::read)?;

    let mut cx = Vec::new();
    let mut kind_of = Vec::new();
    let rows = r.list(|r| {
        let [cy, below, above, near, far] = r.ints()?;
        let first = cx.len();
        r.list(|r| {
            cx.push(r.int()?);
            kind_of.push(r.nth(kinds.len())?);
            Ok(())
        })?;
        if cx.len() == first { Err(Odd) } else { Ok(Row { cy, below, above, near, far, first, n: cx.len() - first }) }
    })?;
    if rows.is_empty() || wide.is_empty() {
        return Err(Odd);
    }

    let mut ways: HashMap<(usize, bool, i32), usize> = HashMap::new();
    let mut sorters: Vec<Sorter> = Vec::new();
    let segs = r.list(|r| {
        let channel = r.nth(rows.len() + 1)?;
        let [y, dir] = r.ints()?;
        let first = sorters.len();
        let mut like: Vec<(seat::Kind, usize)> = Vec::new(); // 一样的几根合成一种（channels.js 的 rowPrices），带着是哪种工厂
        r.list(|r| {
            let machine = r.nth(kind_of.len())?;
            let (off, top, out) = (r.int()?, r.flag()?, r.flag()?);
            let [length, most] = r.array()?;
            let kind = kind_of[machine];
            let way = match ways.get(&(kind, top, off)) {
                Some(&w) => w,
                None => {
                    let w = kinds[kind].way(top, off, seats)?;
                    ways.insert((kind, top, off), w);
                    w
                }
            };
            sorters.push(Sorter { machine, off, top, out, way });
            match like.iter_mut().find(|(k, g)| *g == kind && k.top == top && k.length == length && k.most == most) {
                Some((k, _)) => k.n += 1.0,
                None => like.push((seat::Kind { seg: 0, top, edge: kinds[kind].edge[top as usize] as f64, length, most, n: 1.0 }, kind)),
            }
            // 接工厂上侧的，工厂在通道下面那行
            let row = if top { channel.checked_sub(1) } else { Some(channel) };
            row.and_then(|r| rows.get(r)).filter(|r| r.machines().contains(&machine)).map(|_| ()).ok_or(Odd)
        })?;
        if sorters.len() == first {
            return Err(Odd);
        }
        Ok(Seg { channel, y, dir, first, n: sorters.len() - first, kinds: like })
    })?;
    let mut lanes = vec![Vec::new(); rows.len() + 1];
    for (i, s) in segs.iter().enumerate() {
        lanes[s.channel].push(i);
    }
    if !lanes.iter().all(|l| few(l, &segs)) {
        return Err(Odd);
    }

    let mut gap_x = Vec::new();
    let gaps = r.list(|r| {
        let row = r.nth(rows.len())?;
        gap_x.push(r.int()?);
        Ok(Gap { row, y0: r.int()?, y1: r.int()?, up: r.flag()?, taps: r.list(|r| Ok((r.num()?, r.num()?)))? })
    })?;
    let mut station_x = Vec::new();
    let stations = r.list(|r| {
        station_x.push(r.int()?);
        Ok(Station { y: r.int()?, pls: r.flag()?, ports: r.int()?, clear: r.list(Reader::int)? })
    })?;
    let nodes = r.list(|r| Ok(Node { x: r.int()?, y: r.int()?, row: r.maybe(rows.len())?, dy: r.int()? }))?;
    if power.is_none() && !nodes.is_empty() {
        return Err(Odd);
    }
    let coaters = r.int()?.max(0) as usize;
    let mut group_of = vec![usize::MAX; coaters];
    let mut group_x = Vec::new();
    let mut groups = r.list(|r| {
        let (k, turn) = (r.int()?, r.nth(4)?);
        group_x.push(r.int()?);
        let dir = (r.int()?, r.int()?);
        let (station, ends_chain) = (r.maybe(stations.len())?, r.flag()?);
        let members = r.list(|r| {
            let id = r.nth(coaters)?;
            group_of[id] = group_x.len() - 1;
            Ok(Coater { id, x: r.int()?, y: r.int()?, back: (r.int()?, r.int()?), around: [r.maybe(stations.len())?, r.maybe(stations.len())?] })
        })?;
        if members.is_empty() { Err(Odd) } else { Ok(Group { k, turn, dir, station, ends_chain, members, load: 0.0 }) }
    })?;
    if group_of.contains(&usize::MAX) {
        return Err(Odd);
    }
    let mut piler_x = Vec::new();
    let pilers = r.list(|r| {
        piler_x.push(r.int()?);
        Ok(Piler { y: r.int()?, dir: (r.int()?, r.int()?) })
    })?;
    let mut fan_x = Vec::new();
    let fans = r.list(|r| {
        fan_x.push(r.int()?);
        r.int()
    })?;
    let chains = r.list(|r| {
        r.list(|r| {
            Ok(match r.int()? {
                0 => Part::Station { st: r.nth(stations.len())?, out: r.flag()? },
                1 => Part::Port { side: r.nth(2)?, y: r.int()?, into: r.flag()?, off: r.int()?, lo: r.int()?, hi: r.int()?, reach: r.int()? },
                2 => Part::Fan { fan: r.nth(fans.len())?, out: r.flag()? },
                3 => Part::Pile(r.nth(pilers.len())?),
                4 => Part::Gap(r.nth(gaps.len())?),
                5 => Part::Coat(r.nth(coaters)?),
                6 => Part::Feeds(r.nth(groups.len())?),
                7 => Part::Seg(r.nth(segs.len())?),
                8 => Part::Door { x: r.int()?, k: r.int()?, top: r.flag()?, into: r.flag()? },
                _ => return Err(Odd),
            })
        })
    })?;
    let heights0 = r.list(Reader::int)?;
    if heights0.len() != rows.len() + 1 {
        return Err(Odd);
    }

    let feed_most = r.num()?;
    let mix = chains.iter().map(|_| r.maybe(chains.len())).collect::<Res<Vec<_>>>()?;
    groups.iter_mut().try_for_each(|g| r.num().map(|v| g.load = v))?;

    let mut edges = vec![-0.5];
    edges.extend(rows.iter().flat_map(|r| [(r.cy - r.below) as f64 - 0.5, (r.cy + r.above) as f64 + 0.5]));
    edges.push(h as f64 - 0.5);
    let station_dy = if stations.len() > 1 { [station_dy(station_ew, gap)?, station_dy(station_ew, gap_pls)?] } else { Default::default() };
    let doors = chains.iter().flatten().any(|q| matches!(q, Part::Door { .. }));
    let base = Base {
        doors, h, north_south, edge, line, watch, ew, given, wide, power, ports, over, items, kinds, rows, kind_of, segs, sorters, lanes, gaps, stations, groups, group_of, pilers, fans, chains, mix, feed_most, station_dy, edges,
        heights0: heights0.clone(),
        turned: Vec::new(),
    };
    let mut p = Model { base: Rc::new(base), w, cx, ab: Vec::new(), nodes, gap_x, station_x, group_x, piler_x, fan_x, hmin: heights0, clear: false };
    p.ab = (0..p.base.segs.len()).map(|i| p.span(i, |_| 0)).collect();
    Ok(p)
}
