//! 一条通道怎么排（src/plan/fold/channels.js）：段放哪行哪层（[`Lanes`]，JS 的 laneSearch）、分拣器落哪列（[`Seats::seat`]）、
//! 排不下时把通道上面那行工厂往右挪（[`Seats::slide`]，rows.js 的 slider）。排法、挪法、记的活和 JS 逐字一样。
//!
//! 落列是从左到右一根根试，走不通就退到真碍事的那根。JS 一个槽一个槽地试；这里进到一根时把它还能用的槽一次算成一串二进制位，
//! 不能用的顺手记下被谁挡着，试几个、退几步照位数出来，活和 JS 记的一样。两根落在哪两个槽会撞，只和它们的位置有关，算一次留着（[`Line::clash`]），换排法不用重算。
use std::collections::HashMap;
use std::hash::{BuildHasherDefault, Hasher};

/// 一行最多两条带：地面、半层；放半层贵一点
const HALF_COST: f64 = 0.3;
/// 分拣器最长几格
const SORTER_MAX: f64 = 3.0;
/// 一条通道最多几行（[`fits`]，JS 自己做时才管）、几段、几根分拣器，一根最多几个槽：多了交回去让 JS 做
const MAX_ROWS: usize = 32;
pub const MAX_SEGS: usize = 64;
pub const MAX_SORTERS: usize = 4096;
const MAX_SLOTS: usize = 31;
/// [`Line::clash`] 里算过的记号
const KNOWN: u32 = 1 << 31;
const NONE: u32 = u32::MAX;
/// 往右挪：整行先挪这么多格起头；试几种排法；一种最多让几回；落列最多退几步
const STARTS: [f64; 4] = [0.0, -1.0, -2.0, -3.0];
const SLIDE_LANES: usize = 10;
const SLIDE_STEPS: usize = 60;
const SLIDE_LIMIT: u32 = 600;
const SEAT_LIMIT: u32 = 3000;

/// 供电、站占着的一块：第几列到第几列、第几行到第几行（从通道底数）
#[derive(Clone, Copy, Debug)]
pub struct Block {
    pub x0: f64,
    pub x1: f64,
    pub y0: f64,
    pub y1: f64,
}

/// 一段带：最左最右的列、往哪走（1 右 -1 左）、原来在第几行（从通道底数）
#[derive(Clone, Copy, Debug)]
pub struct Seg {
    pub a: f64,
    pub b: f64,
    pub dir: f64,
    pub row: f64,
}

/// 一段上同一侧、同样长、同一种工厂的几根分拣器：工厂边到行边差几格、原来几格长、最长几格还够快、几根
#[derive(Clone, Copy, Debug)]
pub struct Kind {
    pub seg: usize,
    pub top: bool,
    pub edge: f64,
    pub length: f64,
    pub most: f64,
    pub n: f64,
}

/// 一根分拣器：在哪段、接在工厂上侧（top：工厂在通道下面那行，往上伸；不是的在上面那行，往下伸）、往带上放的（out）、工厂中心和它自己在第几列、能用哪些槽（[`Seats::way`] 的编号）
#[derive(Clone, Copy, Debug)]
pub struct Sorter {
    pub seg: usize,
    pub top: bool,
    pub out: bool,
    pub cx: f64,
    pub col: f64,
    pub way: usize,
}

/// 要几种：最多几种、最多试几种；as_is：和原图一样高，原来的排法（全在地面）总归算一种，价定得高，别的都不行才轮到它
#[derive(Clone, Copy, Debug)]
pub struct Want {
    pub most: usize,
    pub tries: usize,
    pub as_is: bool,
}

/// 能不能更松：同一行同一层的两段隔几格、分拣器最多加长几格、不够快的也能加长
#[derive(Clone, Copy, Debug)]
pub struct How {
    pub gap: f64,
    pub longer: f64,
    pub slow: bool,
}

/// 通道上面那行工厂，往右挪时用
#[derive(Clone, Debug, Default)]
pub struct Row {
    /// 每台的中心
    pub cx: Vec<f64>,
    /// 每根分拣器是这行第几台的（不是这行的给 NONE）
    pub mine: Vec<u32>,
    /// 最左那台的左边、最右那台的右边；左边最多到哪、右边最多到哪
    pub left: f64,
    pub right: f64,
    pub min: f64,
    pub max: f64,
    /// 只能整行挪
    pub rigid: bool,
    /// 跟着第几台走的（那台自己、它右边夹着的配电站）、现在在站右边几格、至少离几格
    pub near: Vec<(u32, f64, f64)>,
}
/// 挪好的一行：每台往右几格（怎么都不行是 None）；cut：有没有挪到右边不让再挪的
pub struct Slid {
    pub by: Option<Vec<f64>>,
    pub cut: bool,
}

/// 一条通道：段、分拣器。落列要的东西算过一次留着
#[derive(Default)]
pub struct Channel {
    segs: Vec<Seg>,
    sorters: Vec<Sorter>,
    kinds: Vec<Kind>,
    /// 通道下面那行往上占几格、上面那行往下占几格
    above: f64,
    below: f64,
    row: Row,
    /// 都不挪时：分拣器想落哪；两种先后（upstream 是不是）
    still: Place,
    lines: [Option<Line>; 2],
}

/// 每根分拣器想落哪一列（挪过以后）
#[derive(Default, Clone)]
struct Place {
    want: Vec<f64>,
    cx: Vec<f64>,
    /// 每段想伸到的最左最右
    left: Vec<f64>,
    right: Vec<f64>,
    /// 最左那根想落的列；这些数的散列
    x0: f64,
    hash: u64,
}

/// 从左到右排好的分拣器，和哪几根会互相碍事
#[derive(Default)]
struct Line {
    /// 有上下两根想落同一列、又在同一段上一放一取（先后由带子的流向定）
    tied: bool,
    items: Vec<Placed>,
    /// 第 i 根要看左边哪几根：items[i].links 起
    links: Vec<Link>,
    /// 左边那根落在第 q 槽时，这根哪几个槽不行：links 的 clash + q。0 是还没算，算过的带 KNOWN
    clash: Vec<u32>,
}
#[derive(Clone, Copy)]
struct Placed {
    want: f64,
    cx: f64,
    seg: u32,
    top: bool,
    /// 哪一根（channel.sorters 的编号）；它的槽在 Seats.k、Seats.off 里从哪起、几个
    who: u32,
    slot: u32,
    slots: u32,
    /// 最左、最右能落在第几列
    lo: f64,
    hi: f64,
    links: (u32, u32),
}
#[derive(Clone, Copy)]
struct Link {
    /// 左边第几根
    j: u32,
    clash: u32,
    /// 怎么碍事：同一段上的先后；同一侧（各用各的槽）；上下两边（伸到一起才算，看两段在哪行）
    kind: u8,
}
const ORDER: u8 = 0;
const SAME: u8 = 1;
const ACROSS: u8 = 2;

/// 一种槽的排法：在 Seats.k、Seats.off 里从哪起、几个；最左、最右的槽离工厂中心几列
#[derive(Clone, Copy)]
struct Way {
    first: u32,
    n: u32,
    lo: f64,
    hi: f64,
}

/// 段放在第几行、第几层（0 地面 1 半层）
type Lane = (f64, f64);

/// 落一次列要的：通道几行、每段放哪、占着的地方、同一行同一层的两段隔几格、最多退几步
#[derive(Clone, Copy)]
struct Task<'a> {
    h: usize,
    at: &'a [Lane],
    blocks: &'a [Block],
    gap: f64,
    limit: u32,
}

/// 光这几段（一位一段）照这样放就排不下；说不准是 None
type Core = Option<u64>;
/// 排不下的那次：活、卡在离最左那根多远（没有是 NaN）、先后有没有得选
#[derive(Clone, Copy)]
struct Stuck {
    steps: f64,
    from: f64,
    tied: bool,
    core: Core,
}
/// 这一次没排下：卡在第几列（没有是 NaN）、先后有没有得选
struct Miss {
    col: f64,
    tied: bool,
    core: Core,
}

/// 键已经搅匀了，散列直接用它
#[derive(Default, Clone, Copy)]
struct Same(u64);
impl Hasher for Same {
    fn finish(&self) -> u64 {
        self.0
    }
    fn write(&mut self, _: &[u8]) {
        unreachable!("只收 u64")
    }
    fn write_u64(&mut self, x: u64) {
        self.0 = x;
    }
}

/// 搅进一个数
#[inline(always)]
fn mix(h: u64, v: f64) -> u64 {
    let x = (h.rotate_left(23) ^ v.to_bits()).wrapping_mul(0xf135_7aea_2e62_a9c5);
    x ^ (x >> 29)
}

/// 一种排法：价、每段的行和层、每段最左最右的列、每根分拣器的列（照 channel.sorters 的先后）
#[derive(Clone, Debug, Default)]
pub struct Plan {
    pub cost: f64,
    pub at: Vec<Lane>,
    pub ext: Vec<(f64, f64)>,
    pub cols: Vec<f64>,
}

/// 落列的全部东西，一次叠带用一份
#[derive(Default)]
pub struct Seats {
    /// 工厂并排的最窄、最宽，两根分拣器至少隔多远（gamedata.js 的 FACE_EW、SORTER_FACE_GAP）
    ew: [f64; 2],
    face_gap: f64,
    /// 每种槽的排法；槽离工厂中心几列、槽口的真实位置
    ways: Vec<Way>,
    k: Vec<f64>,
    off: Vec<f64>,
    /// 排不下的记着，同样的一摊事（整片横着挪过也算）不再试第二遍
    memo: HashMap<u64, Stuck, BuildHasherDefault<Same>>,
    /// 落列时每根：还能用哪些槽、试到第几个、落在第几个
    free: Vec<u32>,
    tried: Vec<u32>,
    chosen: Vec<u32>,
    /// 走不通要怪谁：前面哪几根（一位一根，一根占 n/64 个数）、哪几段（一位一段）
    hit: Vec<u64>,
    held: Vec<u64>,
    /// 每根哪几个槽不碰供电、头顶没有半层带；被半层带挡着的：第几根、哪一段、哪几个槽
    clear: Vec<u32>,
    under: Vec<(u32, u32)>,
    under_at: Vec<u32>,
    /// 每根这次真要看的几个 links
    live: Vec<(u32, u32, u8)>,
    live_at: Vec<u32>,
    col: Vec<f64>,
    ext: Vec<(f64, f64)>,
    /// 试了几步（Meter 的 seats）
    pub seats: f64,
}

/// 要到这时就停（performance.now 的钟）；没有上限不看钟
#[derive(Clone, Copy)]
pub struct Clock {
    pub due: f64,
    pub now: fn() -> f64,
}
impl Clock {
    pub fn late(&self) -> bool {
        self.due < f64::INFINITY && (self.now)() > self.due
    }
}

impl Channel {
    pub fn new(segs: Vec<Seg>, sorters: Vec<Sorter>, kinds: Vec<Kind>, above: f64, below: f64) -> Self {
        let still = Place::new(&sorters, segs.len(), |_| 0.0);
        Channel { segs, sorters, kinds, above, below, still, ..Channel::default() }
    }
    pub fn set_row(&mut self, row: Row) -> bool {
        let n = row.cx.len() as u32;
        let ok = n > 0 && row.mine.len() == self.sorters.len() && row.mine.iter().all(|&m| m < n || m == NONE) && row.near.iter().all(|a| a.0 < n);
        if ok {
            self.row = row;
        }
        ok
    }

    /// 第 s 段放在第 y 行的价：分拣器一共多出几格；放不下是 None
    fn row_price(&self, s: usize, h: f64, y: f64, blocks: &[Block], how: How) -> Option<f64> {
        let g = &self.segs[s];
        if blocks.iter().any(|b| g.a <= b.x1 && g.b >= b.x0 && y >= b.y0 && y <= b.y1) {
            return None;
        }
        let mut sum = 0.0;
        for t in self.kinds.iter().filter(|t| t.seg == s) {
            let l = if t.top { y + 1.0 + self.above - t.edge } else { h - y + self.below - t.edge };
            let most = if how.slow { t.length + how.longer } else { (t.length + how.longer).min(t.most) };
            if !(1.0..=SORTER_MAX).contains(&l) || l > t.length.max(most) {
                return None;
            }
            sum += t.n * (l - 1.0);
        }
        Some(sum)
    }
}

impl Place {
    fn new(sorters: &[Sorter], segs: usize, shift: impl Fn(usize) -> f64) -> Self {
        let mut p = Place::default();
        p.set(sorters, segs, shift);
        p
    }
    /// shift：每根跟着工厂往右几格
    fn set(&mut self, sorters: &[Sorter], segs: usize, shift: impl Fn(usize) -> f64) {
        self.want.clear();
        self.cx.clear();
        self.left.clear();
        self.left.resize(segs, 1e9);
        self.right.clear();
        self.right.resize(segs, -1e9);
        self.x0 = 1e9;
        for (i, t) in sorters.iter().enumerate() {
            let d = if t.top { 0.0 } else { shift(i) };
            let w = t.col + d;
            self.cx.push(t.cx + d);
            self.want.push(w);
            self.left[t.seg] = self.left[t.seg].min(w);
            self.right[t.seg] = self.right[t.seg].max(w);
            self.x0 = self.x0.min(w);
        }
        let mut hash = sorters.len() as u64;
        for (t, w) in sorters.iter().zip(&self.want) {
            hash = mix(hash, w - self.x0);
            hash = mix(hash, ((t.way * 2 + t.out as usize) * 4096 + t.seg) as f64);
        }
        self.hash = hash;
    }
}

impl Line {
    /// upstream：挪过以后想落同一列的两根，同一条带的，放的排在上游、取的排在下游
    fn set(&mut self, ch: &Channel, p: &Place, ways: &[Way], upstream: bool) {
        self.tied = false;
        let who = |i: usize| {
            let t = &ch.sorters[i];
            let (w, cx) = (ways[t.way], p.cx[i]);
            Placed { want: p.want[i], cx, seg: t.seg as u32, top: t.top, who: i as u32, slot: w.first, slots: w.n, lo: cx + w.lo, hi: cx + w.hi, links: (0, 0) }
        };
        self.items.clear();
        self.items.extend((0..ch.sorters.len()).map(who));
        self.items.sort_by(|a, b| a.want.total_cmp(&b.want));
        // 想落同一列的：上面那行伸下来的（不是 top）在前；同一段上一放一取的看带子的流向（同 channels.js 的 seatBy）
        for l in self.items.chunk_by_mut(|a, b| a.want == b.want).filter(|l| l.len() > 1) {
            let mut top_first = false;
            for a in l.iter().filter(|a| a.top) {
                let (out, dir) = (ch.sorters[a.who as usize].out, ch.segs[a.seg as usize].dir);
                if upstream && l.iter().any(|b| !b.top && b.seg == a.seg && ch.sorters[b.who as usize].out != out) {
                    self.tied = true;
                    top_first = (if out { -dir } else { dir }) < 0.0;
                }
            }
            l.sort_by_key(|p| p.top != top_first);
        }
        self.links.clear();
        self.clash.clear();
        let mut slots = 0;
        for i in 0..self.items.len() {
            let it = self.items[i];
            let first = self.links.len() as u32;
            let mut link = |j: usize, kind: u8, n: u32| {
                self.links.push(Link { j: j as u32, clash: slots, kind });
                slots += n;
            };
            // 不管落在哪个槽都碰不上的不记
            if let Some(j) = (0..i).rev().find(|&j| self.items[j].seg == it.seg) {
                if it.lo - self.items[j].hi <= 0.0 {
                    link(j, ORDER, self.items[j].slots);
                }
            }
            for j in (0..i).rev() {
                let b = &self.items[j];
                if b.want < it.want - 7.0 {
                    break; // 再往左的离得太远，碰不上
                }
                let apart = (it.lo - b.hi).max(b.lo - it.hi);
                if b.top != it.top && apart <= 1.0 {
                    link(j, ACROSS, b.slots);
                } else if b.top == it.top && apart <= 0.0 {
                    link(j, SAME, b.slots);
                }
            }
            self.items[i].links = (first, self.links.len() as u32);
        }
        self.clash.resize(slots as usize, 0);
    }
}

impl Seats {
    /// 换一次叠带：全清掉
    pub fn reset(&mut self, ew: [f64; 2], face_gap: f64) {
        self.ew = ew;
        self.face_gap = face_gap;
        self.ways.clear();
        self.k.clear();
        self.off.clear();
        self.memo.clear();
        self.seats = 0.0;
    }

    /// 加一种槽的排法（先试的在前），返回编号；太多了返回 None
    pub fn way(&mut self, k: &[f64], off: &[f64]) -> Option<usize> {
        if k.len() > MAX_SLOTS || k.len() != off.len() {
            return None;
        }
        let (lo, hi) = k.iter().fold((f64::INFINITY, f64::NEG_INFINITY), |(lo, hi), &k| (lo.min(k), hi.max(k)));
        self.ways.push(Way { first: self.k.len() as u32, n: k.len() as u32, lo, hi });
        self.k.extend(k);
        self.off.extend(off);
        Some(self.ways.len() - 1)
    }
    /// 第 way 种槽：离工厂中心几列、槽口的真实位置
    pub fn slots(&self, way: usize) -> impl Iterator<Item = (f64, f64)> + '_ {
        let Way { first, n, .. } = self.ways[way];
        let l = first as usize..(first + n) as usize;
        self.k[l.clone()].iter().copied().zip(self.off[l].iter().copied())
    }
    /// 上下两边隔一列的两根（工厂中心、槽口的真实位置）碰不碰
    pub fn close(&self, a: (f64, f64), b: (f64, f64)) -> bool {
        let ((x1, o1), (x2, o2)) = if a.0 <= b.0 { (a, b) } else { (b, a) };
        let d = self.ew.map(|ew| (x2 - x1) * ew + o2 - o1);
        (d[0] < 0.0) != (d[1] < 0.0) || d[0].abs().min(d[1].abs()) < self.face_gap
    }
    pub fn ways(&self) -> usize {
        self.ways.len()
    }

    /// 段放在 at 那几行时落列。成了 self.col（照 line 的先后）、self.ext 是结果，返回一共挪了几格、用的哪种先后
    fn seat(&mut self, ch: &Channel, p: &Place, lines: &mut [Option<Line>; 2], task: Task) -> Result<(f64, bool), Miss> {
        match self.seat_by(ch, p, lines, true, task) {
            // 换一种先后再试；两种都排不下，两次牵涉到的段合起来才算数
            Err(a) if a.tied => self.seat_by(ch, p, lines, false, task).map_err(|b| Miss { core: a.core.zip(b.core).map(|(a, b)| a | b), ..b }),
            r => r,
        }
    }

    fn seat_by(&mut self, ch: &Channel, p: &Place, lines: &mut [Option<Line>; 2], upstream: bool, task: Task) -> Result<(f64, bool), Miss> {
        let Task { h, at, blocks, gap, limit } = task;
        let mut key = mix(p.hash, (limit * 2 + upstream as u32) as f64);
        key = mix(key, h as f64 * 8.0 + gap);
        for (l, s) in at.iter().zip(&ch.segs) {
            key = mix(key, (l.0 * 2.0 + l.1) * 4.0 + s.dir);
        }
        for b in blocks {
            for v in [b.x0 - p.x0, b.x1 - p.x0, b.y0, b.y1] {
                key = mix(key, v);
            }
        }
        if let Some(&old) = self.memo.get(&key) {
            self.seats += old.steps;
            return Err(Miss { col: old.from + p.x0, tied: old.tied, core: old.core });
        }
        let line = lines[upstream as usize].get_or_insert_with(Line::default);
        if line.items.is_empty() {
            line.set(ch, p, &self.ways, upstream);
        }
        let r = self.fill(line, p, task);
        let tied = line.tied;
        match r {
            Ok(moved) => Ok((moved, upstream)),
            Err((steps, col, core)) => {
                self.memo.insert(key, Stuck { steps, from: col - p.x0, tied, core });
                Err(Miss { col, tied, core })
            }
        }
    }

    /// 从左到右一根根落。不成返回 (活, 最远卡在哪根：它原来的列，段碰了供电这些是 NaN, 光哪几段就排不下)
    fn fill(&mut self, line: &mut Line, p: &Place, task: Task) -> Result<f64, (f64, f64, Core)> {
        let (n, at) = (line.items.len(), task.at);
        let words = n.div_ceil(64);
        let half: Vec<usize> = (0..at.len()).filter(|&j| at[j].1 == 1.0).collect();
        self.free.resize(n, 0);
        self.tried.resize(n, 0);
        self.chosen.resize(n, 0);
        self.col.resize(n, 0.0);
        self.hit.resize(n * words, 0);
        self.held.resize(n, 0);
        self.live.clear();
        self.live_at.clear();
        self.clear.clear();
        self.under.clear();
        self.under_at.clear();
        let mut steps = 0u32;
        let mut back = 0u32;
        let mut deep = 0;
        let mut i = 0;
        'next: while i < n {
            // 头一回进到第 i 根（i 总是一根根往右的）：先算好和别的分拣器落哪无关的
            if i == self.clear.len() {
                deep = i;
                self.first_look(line, i, p, task, &half);
            }
            // 每个槽只怪头一个挡着它的，先后照 JS：同一段左边那根、供电和半层带、别的分拣器从近到远
            let mut free = (1u32 << line.items[i].slots) - 1;
            let mut held = 0;
            self.hit[i * words..][..words].fill(0);
            let live = self.live_at[i] as usize..self.live_at[i + 1] as usize;
            let mut fixed = false; // 供电和半层带看过没有
            for l in live {
                let (j, clash, kind) = self.live[l];
                if kind != ORDER && !fixed {
                    fixed = true;
                    held = self.fixed(i, &mut free);
                }
                if free == 0 {
                    break;
                }
                let c = (clash + self.chosen[j as usize]) as usize;
                let mut bad = line.clash[c];
                if bad == 0 {
                    bad = self.clash_of(line, i, j as usize, clash, self.chosen[j as usize]);
                    line.clash[c] = bad;
                }
                if free & bad != 0 {
                    self.hit[i * words + j as usize / 64] |= 1 << (j % 64);
                    free &= !bad;
                }
            }
            if !fixed {
                held = self.fixed(i, &mut free);
            }
            self.free[i] = free;
            self.held[i] = held;
            let mut tried = 0;
            loop {
                let it = line.items[i];
                let rest = self.free[i] & (u32::MAX << tried);
                if rest != 0 {
                    let q = rest.trailing_zeros();
                    steps += q - tried + 1;
                    self.tried[i] = q + 1;
                    self.chosen[i] = q;
                    self.col[i] = it.cx + self.k[(it.slot + q) as usize];
                    i += 1;
                    continue 'next;
                }
                // 剩下的槽都不行：退到碍事的里头最靠后的那根，连它也走不通时该怪谁一起带过去
                steps += it.slots - tried + 1;
                self.held[i] |= 1 << it.seg;
                let j = (0..words).rev().find(|&w| self.hit[i * words + w] != 0).map(|w| w * 64 + 63 - self.hit[i * words + w].leading_zeros() as usize);
                back += j.is_some() as u32;
                let Some(j) = j.filter(|_| back <= task.limit) else {
                    let steps = steps as f64 * 3.0;
                    self.seats += steps;
                    return Err((steps, line.items[deep].want, j.is_none().then_some(self.held[i])));
                };
                self.hit[i * words + j / 64] &= !(1 << (j % 64));
                let (a, b) = self.hit.split_at_mut(i * words);
                a[j * words..][..words].iter_mut().zip(b).for_each(|(a, b)| *a |= *b);
                self.held[j] |= self.held[i];
                i = j;
                tried = self.tried[i];
            }
        }
        let steps = steps as f64 * 3.0;
        self.seats += steps;
        self.settle(line, task, &half).ok_or((steps, f64::NAN, None))
    }

    /// 第 i 根去掉碰供电的、头顶有半层带的槽，返回是哪几段的半层带
    fn fixed(&self, i: usize, free: &mut u32) -> u64 {
        let under = &self.under[self.under_at[i] as usize..self.under_at[i + 1] as usize];
        let held = under.iter().filter(|u| *free >> u.0 & 1 == 1).fold(0, |m, u| m | 1u64 << u.1);
        *free &= self.clear[i];
        held
    }

    /// 第 i 根哪几个槽不碰供电、头顶没有半层带（一位一个槽），这次要看左边哪几根
    fn first_look(&mut self, line: &Line, i: usize, p: &Place, Task { h, at, blocks, .. }: Task, half: &[usize]) {
        let it = &line.items[i];
        let y = at[it.seg as usize].0;
        let (y0, y1) = if it.top { (0.0, y) } else { (y, h as f64 - 1.0) };
        if i == 0 {
            self.live_at.push(0);
            self.under_at.push(0);
        }
        let mut ok = 0;
        for q in 0..it.slots {
            let col = it.cx + self.k[(it.slot + q) as usize];
            if blocks.iter().any(|b| col >= b.x0 && col <= b.x1 && y0 <= b.y1 && y1 >= b.y0) {
                continue;
            }
            match half.iter().find(|&&j| (if it.top { at[j].0 < y } else { at[j].0 > y }) && col >= p.left[j] - 1.0 && col <= p.right[j] + 1.0) {
                Some(&j) => self.under.push((q, j as u32)),
                None => ok |= 1 << q,
            }
        }
        self.clear.push(ok);
        self.under_at.push(self.under.len() as u32);
        for l in &line.links[it.links.0 as usize..it.links.1 as usize] {
            let y2 = at[line.items[l.j as usize].seg as usize].0;
            // 一个从下面、一个从上面，中间隔着行，伸不到一起
            if l.kind == ACROSS && (if it.top { y < y2 } else { y2 < y }) {
                continue;
            }
            self.live.push((l.j, l.clash, l.kind));
        }
        self.live_at.push(self.live.len() as u32);
    }

    /// 第 j 根落在第 q 槽时，第 i 根哪几个槽不行
    #[cold]
    fn clash_of(&self, line: &Line, i: usize, j: usize, clash: u32, q: u32) -> u32 {
        let (a, b) = (&line.items[i], &line.items[j]);
        let kind = line.links[a.links.0 as usize..a.links.1 as usize].iter().find(|l| l.clash == clash).map_or(SAME, |l| l.kind);
        let s = (b.slot + q) as usize;
        let (col2, off2) = (b.cx + self.k[s], self.off[s]);
        let mut bad = 0;
        for q in 0..a.slots {
            let s = (a.slot + q) as usize;
            let dc = a.cx + self.k[s] - col2;
            let off = self.off[s];
            let hit = match kind {
                ORDER => dc <= 0.0, // 同一段上的先后不变
                _ if dc.abs() > 1.0 => false,
                _ if dc == 0.0 => true,
                SAME => false,
                _ => {
                    let left = a.cx <= b.cx;
                    let x = if left { b.cx - a.cx } else { a.cx - b.cx };
                    let y = if left { off2 - off } else { off - off2 };
                    let (d0, d1) = (x * self.ew[0] + y, x * self.ew[1] + y);
                    (d0 < 0.0) != (d1 < 0.0) || d0.abs().min(d1.abs()) < self.face_gap
                }
            };
            bad |= (hit as u32) << q;
        }
        bad | KNOWN
    }

    /// 都落下了。槽位挪过以后段会变长：再查一遍碰不碰供电、同行同层的两段隔得够不够、半层带有没有盖到手臂。返回一共挪了几格
    fn settle(&mut self, line: &Line, Task { at, blocks, gap, .. }: Task, half: &[usize]) -> Option<f64> {
        self.ext.clear();
        self.ext.resize(at.len(), (1e9, -1e9));
        let mut moved = 0.0;
        for (it, &col) in line.items.iter().zip(&self.col) {
            let e = &mut self.ext[it.seg as usize];
            *e = (e.0.min(col), e.1.max(col));
            moved += (col - it.want).abs();
        }
        let ext = &self.ext;
        for (e, l) in ext.iter().zip(at) {
            if blocks.iter().any(|b| e.0 <= b.x1 && e.1 >= b.x0 && l.0 >= b.y0 && l.0 <= b.y1) {
                return None;
            }
        }
        for i in 0..at.len() {
            for j in 0..i {
                if at[i] == at[j] && ext[i].0 <= ext[j].1 + gap && ext[j].0 <= ext[i].1 + gap {
                    return None;
                }
            }
        }
        for (it, &col) in line.items.iter().zip(&self.col) {
            let y = at[it.seg as usize].0;
            if half.iter().any(|&j| (if it.top { at[j].0 < y } else { at[j].0 > y }) && col >= ext[j].0 && col <= ext[j].1) {
                return None;
            }
        }
        Some(moved)
    }

    /// 通道排成 h 行，最多给 most 种，便宜的在前（JS 的 channelPlans；没有段、不到一行的在 JS 那头就答了）
    pub fn plans(&mut self, ch: &mut Channel, h: usize, blocks: &[Block], how: How, want: Want, clock: Clock) -> Vec<Plan> {
        let mut out = Vec::new();
        let still = std::mem::take(&mut ch.still);
        let mut lines = std::mem::take(&mut ch.lines);
        let mut add = |me: &mut Self, out: &mut Vec<Plan>, at: &[Lane], gap: f64, cost: f64| {
            let (moved, upstream) = match me.seat(ch, &still, &mut lines, Task { h, at, blocks, gap, limit: SEAT_LIMIT }) {
                Ok(x) => x,
                Err(miss) => return miss.core,
            };
            let line = lines[upstream as usize].as_ref().expect("刚用过");
            let mut cols = vec![0.0; line.items.len()];
            for (it, &c) in line.items.iter().zip(&me.col) {
                cols[it.who as usize] = c;
            }
            out.push(Plan { cost: cost + moved * 0.05, at: at.to_vec(), ext: me.ext.clone(), cols });
            None
        };
        let mut lanes = Lanes::new(ch, h, blocks, how);
        if want.as_is && ch.segs.iter().all(|s| s.row >= 0.0 && s.row < h as f64) {
            let at: Vec<Lane> = ch.segs.iter().map(|s| (s.row, 0.0)).collect();
            add(self, &mut out, &at, how.gap.min(1.0), 50.0);
        }
        for _ in 0..want.tries {
            if out.len() >= want.most || clock.late() {
                break;
            }
            let Some(sum) = lanes.next(&mut self.seats) else {
                break;
            };
            if let Some(core) = add(self, &mut out, &lanes.at, how.gap, sum) {
                lanes.ban(core);
            }
        }
        ch.still = still;
        ch.lines = lines;
        out
    }

    /// 挪通道上面那行（rows.js 的 slider）：这一行每台往右挪几格，结尾最靠左的那种
    pub fn slide(&mut self, ch: &Channel, h: usize, blocks: &[Block], how: How, clock: Clock) -> Slid {
        let row = &ch.row;
        let mut lanes = Lanes::new(ch, h, blocks, how);
        let mut all: Vec<Vec<Lane>> = Vec::new();
        while all.len() < SLIDE_LANES && lanes.next(&mut self.seats).is_some() {
            all.push(lanes.at.clone());
        }
        let near = |by: &[f64]| row.near.iter().any(|&(i, x, d)| (x + by[i as usize]).abs() < d);
        // 跟着这行挪的段：光是别的那几段就排不下的，怎么挪都没用
        let moves = ch.sorters.iter().zip(&row.mine).filter(|(_, &m)| m != NONE).fold(0u64, |s, (t, _)| s | 1 << t.seg);
        let mut cut = false;
        let mut best: Option<(f64, Vec<f64>)> = None;
        let mut place = Place::default();
        let mut lines: [Option<Line>; 2] = [Some(Line::default()), Some(Line::default())];
        for start in STARTS {
            if clock.late() {
                break;
            }
            if row.left + start < row.min {
                continue;
            }
            let mut hopeless: Vec<(u64, Vec<Lane>)> = Vec::new();
            for at in &all {
                let mut by = vec![start; row.cx.len()];
                for _ in 0..SLIDE_STEPS {
                    let end = row.right + by[by.len() - 1];
                    cut |= end > row.max;
                    if end > row.max || best.as_ref().is_some_and(|b| end >= b.0) || near(&by) {
                        break;
                    }
                    place.set(&ch.sorters, ch.segs.len(), |i| if row.mine[i] == NONE { 0.0 } else { by[row.mine[i] as usize] });
                    for l in lines.iter_mut().flatten() {
                        l.items.clear(); // 位置变了，重排
                    }
                    match self.seat(ch, &place, &mut lines, Task { h, at, blocks, gap: how.gap, limit: SLIDE_LIMIT }) {
                        Ok(_) => {
                            best = Some((end, by.clone()));
                            break;
                        }
                        Err(Miss { core: Some(core), .. }) if core & moves == 0 => {
                            hopeless.push((core, at.clone()));
                            break;
                        }
                        Err(Miss { col, .. }) => {
                            // 从卡住的那根分拣器所在的那台起，右边的都再让 1 格；没有卡住的（NaN）就算了
                            let from = (0..by.len()).find(|&i| row.cx[i] + by[i] + 1.0 >= col);
                            let Some(from) = from.filter(|_| !row.rigid) else {
                                break;
                            };
                            by[from..].iter_mut().for_each(|d| *d += 1.0);
                        }
                    }
                }
            }
            all.retain(|at| hopeless.iter().all(|(core, bad)| bits(*core).any(|j| at[j] != bad[j])));
        }
        Slid { by: best.map(|b| b.1), cut }
    }
}

/// 段放哪行哪层，便宜的先给（最好优先搜索，JS 的 laneSearch）
struct Lanes {
    n: usize,
    h: usize,
    /// 第 i 段在第 y 行的价，放不下是 NaN
    price: Vec<f64>,
    /// 后面几段最少还要多少
    rest: Vec<f64>,
    /// 前面哪几段和第 i 段横着碰得上，不能同行同层
    near: Vec<Vec<usize>>,
    heap: Vec<Node>,
    /// 每一步：上一步是第几个、这一段放在哪（行 × 2 + 层）
    trail: Vec<(u32, u32)>,
    pops: u32,
    /// 这一种每段的行、层
    at: Vec<Lane>,
    /// 这几段照这样放落不了列：带着它们的都不要（一位一段，每段的行 × 2 + 层）
    bans: Vec<(u64, Vec<u32>)>,
}
/// 哪几位是 1
pub(crate) fn bits(mut m: u64) -> impl Iterator<Item = usize> {
    std::iter::from_fn(move || {
        let j = (m != 0).then(|| m.trailing_zeros() as usize)?;
        m &= m - 1;
        Some(j)
    })
}
#[derive(Clone, Copy)]
struct Node {
    f: f64,
    sum: f64,
    i: u32,
    /// 第几个放进来的，也是它在 trail 里的位置
    order: u32,
}
/// 估价小的在前，一样时排得多的在前，再一样先来的在前
fn less(a: &Node, b: &Node) -> bool {
    a.f < b.f - 1e-9 || (a.f < b.f + 1e-9 && (a.i > b.i || (a.i == b.i && a.order < b.order)))
}

impl Lanes {
    fn new(ch: &Channel, h: usize, blocks: &[Block], how: How) -> Self {
        let n = ch.segs.len();
        let price: Vec<f64> = (0..n).flat_map(|s| (0..h).map(move |y| ch.row_price(s, h as f64, y as f64, blocks, how).unwrap_or(f64::NAN))).collect();
        let mut rest = vec![0.0; n + 1];
        for i in (0..n).rev() {
            let least = price[i * h..][..h].iter().copied().fold(f64::INFINITY, f64::min); // NaN 不算
            rest[i] = rest[i + 1] + least;
        }
        let near = (0..n).map(|i| (0..i).filter(|&j| ch.segs[j].b + how.gap >= ch.segs[i].a).collect()).collect();
        // 有一段哪行都放不下：一种也没有
        let heap = if rest[0] < f64::INFINITY { vec![Node { f: rest[0], sum: 0.0, i: 0, order: 0 }] } else { Vec::new() };
        Lanes { n, h, price, rest, near, heap, trail: vec![(0, 0)], pops: 0, at: Vec::new(), bans: Vec::new() }
    }

    /// 刚给的那种，光 core 这几段就落不了列：带着它们的都别再给
    fn ban(&mut self, core: u64) {
        self.bans.push((core, self.at.iter().map(|l| l.0 as u32 * 2 + l.1 as u32).collect()));
    }

    /// 下一种，放在 at，返回分拣器一共多出几格；没了返回 None
    fn next(&mut self, seats: &mut f64) -> Option<f64> {
        let mut lane = [0u32; MAX_SEGS];
        while !self.heap.is_empty() {
            self.pops += 1;
            if self.pops >= 6000 {
                break;
            }
            let s = self.pop();
            *seats += 8.0;
            let i = s.i as usize;
            let mut t = s.order;
            for l in lane[..i].iter_mut().rev() {
                let (up, at) = self.trail[t as usize];
                *l = at;
                t = up;
            }
            let whole = |core: u64| 63 - core.leading_zeros() < s.i; // 这几段都放好了
            if self.bans.iter().any(|(core, put)| whole(*core) && bits(*core).all(|j| lane[j] == put[j])) {
                continue;
            }
            if i == self.n {
                self.at.clear();
                self.at.extend(lane[..i].iter().map(|l| ((l >> 1) as f64, (l & 1) as f64)));
                return Some(s.sum);
            }
            // 碰得上的那几段占了哪几处：一位一处，行太多放不下的一个个比
            let few = self.h <= MAX_ROWS;
            let taken = if few { self.near[i].iter().fold(0u64, |m, &j| m | 1 << lane[j]) } else { 0 };
            for y in 0..self.h {
                let p = self.price[i * self.h + y];
                if p.is_nan() {
                    continue;
                }
                for z in 0..2 {
                    let l = (y * 2 + z) as u32;
                    if if few { taken >> l & 1 == 1 } else { self.near[i].iter().any(|&j| lane[j] == l) } {
                        continue;
                    }
                    let sum = s.sum + p + if z == 1 { HALF_COST } else { 0.0 };
                    let order = self.trail.len() as u32;
                    self.trail.push((s.order, l));
                    self.push(Node { f: sum + self.rest[i + 1], sum, i: s.i + 1, order });
                }
            }
        }
        None
    }

    fn push(&mut self, v: Node) {
        let mut i = self.heap.len();
        self.heap.push(v);
        while i > 0 {
            let p = (i - 1) >> 1;
            if !less(&v, &self.heap[p]) {
                break;
            }
            self.heap[i] = self.heap[p];
            i = p;
        }
        self.heap[i] = v;
    }

    /// 堆不是空的
    fn pop(&mut self) -> Node {
        let h = &mut self.heap;
        let top = h[0];
        let e = h.pop().expect("不是空的");
        let m = h.len();
        if m == 0 {
            return top;
        }
        let mut i = 0;
        loop {
            let mut k = 2 * i + 1;
            if k >= m {
                break;
            }
            if k + 1 < m && less(&h[k + 1], &h[k]) {
                k += 1;
            }
            if !less(&h[k], &e) {
                break;
            }
            h[i] = h[k];
            i = k;
        }
        h[i] = e;
        top
    }
}

/// 这么大的通道这边做不做：太多的交回 JS
pub fn fits(ch: &Channel, h: usize) -> bool {
    (1..=MAX_SEGS).contains(&ch.segs.len()) && ch.sorters.len() <= MAX_SORTERS && (1..=MAX_ROWS).contains(&h)
}
