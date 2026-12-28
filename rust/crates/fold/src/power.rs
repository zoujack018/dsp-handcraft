//! 供电（src/plan/fold/power.js）。走线前：把行里的配电站全撤掉、洞合上，再重新挑地方开洞（[`open_holes`]）；走完线：盖不全的在空地上补几座（[`fill`]）
use std::ops::Range;

use crate::build::Site;
use crate::model::{Base, Model, Node, Power, Res, Table};
use crate::rows::{align, shifted};
use crate::vertical::{vertical, Vert};
use crate::Kit;

/// 按这张图能贴到的最宽的格算距离的平方
#[derive(Clone, Copy)]
struct Far(f64);
impl Far {
    #[inline(always)]
    fn far2(self, ax: f64, ay: f64, x: f64, y: f64) -> f64 {
        let (a, b) = (self.0 * (ax - x), ay - y);
        a * a + b * b
    }
}

// ---- 走线前

/// 去掉所有供电设施，行里为它们开的洞合上
pub fn bare(p: &Model) -> Model {
    let b = &*p.base;
    let mut sh = vec![0; p.cx.len()];
    for n in &p.nodes {
        let Some(r) = n.row.filter(|&r| !b.gaps.iter().any(|g| g.row == r)) else { continue };
        let row = b.rows[r].machines();
        let Some(j) = row.clone().find(|&m| p.cx[m] > n.x).filter(|&j| j > row.start) else { continue };
        // 合到多近：照这行里别处同样两种工厂挨着的距离；没有就照同种工厂的间距
        let kinds = |j: usize| (b.kind_of[j - 1], b.kind_of[j]);
        let same = (row.start + 1..row.end).filter(|&i| i != j && kinds(i) == kinds(j)).map(|i| p.cx[i] - p.cx[i - 1]).min();
        let Some(want) = same.or_else(|| (kinds(j).0 == kinds(j).1).then(|| b.kind(j).pitch)) else { continue };
        let extra = p.cx[j] - p.cx[j - 1] - want;
        if extra > 0 {
            sh[j..row.end].iter_mut().for_each(|d| *d -= extra);
        }
    }
    let mut q = shifted(p, &sh, 0, None, p.w);
    q.nodes.clear();
    q
}

fn spot_left(p: &Model, m: usize) -> i32 {
    p.left(m) - p.base.kind(m).pad.left - 2
}
fn spot_right(p: &Model, m: usize) -> i32 {
    p.right(m) + p.base.kind(m).pad.right + 2
}

/// 行里的一个洞：-1 行首，j 在第 j 台左边，几台就是行尾；右边的往右推开几格
type Hole = (i32, i32);

struct HoleRow {
    y: i32,
    /// 有没有夹带（有的只能放行首行尾）、头一台的编号、几台、最右到哪
    gap: bool,
    first: usize,
    n: usize,
    limit: i32,
}
/// 要盖到的点：工厂、分拣器（取料那头，段还没定行，先按通道底算）、站、喷涂机。x 是 cx + dx，of 跟着第几台工厂走（没有是 NONE）
struct Point {
    cx: i32,
    dx: f64,
    of: usize,
}
const NONE: usize = usize::MAX;
/// 开洞要反复试，先把 Q 摊平
struct Holes<'a> {
    q: &'a Model,
    power: &'a Power,
    station_y: &'a [i32],
    far: Far,
    rows: Vec<HoleRow>,
    /// 每台的左沿、右沿，和左边那台中间放得下一座要隔几格，放在它左边、右边时配电站的 x（没开洞时的）
    machine: Vec<[i32; 5]>,
    points: Vec<Point>,
    py: Vec<f64>,
    px: Vec<f64>,
    /// 还没盖到的点
    miss: Vec<(f64, f64)>,
}
/// 开成的一种：每行的洞、配电站 (x, 哪行)、价
struct Opened {
    holes: Vec<Vec<Hole>>,
    nodes: Vec<(i32, usize)>,
    price: i32,
}
struct Try {
    /// 多占一列抵几个点；给分数加的随机
    weight: f64,
    noise: f64,
    left: i32,
}

impl<'a> Holes<'a> {
    fn new(q: &'a Model, power: &'a Power, v: &'a Vert, limit: impl Fn(usize) -> i32) -> Holes<'a> {
        let b = &*q.base;
        let rows: Vec<HoleRow> = b.rows.iter().enumerate().map(|(r, row)| HoleRow { y: v.cy[r], gap: b.gaps.iter().any(|g| g.row == r), first: row.first, n: row.n, limit: limit(r) }).collect();
        let mut machine = vec![[0; 5]; q.cx.len()];
        for r in &b.rows {
            for m in r.machines() {
                let need = if m > r.first { 3 + b.kind(m - 1).pad.right + b.kind(m).pad.left } else { 0 };
                machine[m] = [q.left(m), q.right(m), need, spot_left(q, m), spot_right(q, m)];
            }
        }
        let mut points = Vec::with_capacity(q.cx.len() + b.sorters.len() + 16);
        let mut py = Vec::with_capacity(points.capacity());
        let mut add = |cx: i32, y: f64, of: usize, dx: f64| {
            points.push(Point { cx, dx, of });
            py.push(y);
        };
        for (r, &cy) in b.rows.iter().zip(&v.cy) {
            r.machines().for_each(|m| add(q.cx[m], cy as f64, m, 0.0));
        }
        for s in &b.segs {
            for t in &b.sorters[s.sorters()] {
                let row = s.channel - t.top as usize;
                let (dx, dy) = b.kind(t.machine).slot(t.top, t.off);
                add(q.cx[t.machine], if t.out { v.cy[row] as f64 + dy } else { v.base[s.channel] as f64 }, t.machine, dx);
            }
        }
        for (g, &x) in b.gaps.iter().zip(&q.gap_x) {
            g.taps.iter().for_each(|t| add(x, v.cy[g.row] as f64 + t.1, b.rows[g.row].first, t.0));
        }
        q.station_x.iter().zip(&v.station_y).for_each(|(&x, &y)| add(x, y as f64, NONE, 0.0));
        for (g, &x) in b.groups.iter().zip(&q.group_x) {
            for c in &g.members {
                let y = g.station.map_or_else(|| v.map(b, c.y as f64), |k| (v.station_y[k] + c.y - b.stations[k].y) as f64);
                add(x + c.x - g.members[0].x, y, NONE, 0.0);
            }
        }
        Holes { q, power, station_y: &v.station_y, far: Far(b.scale(v.h)), rows, machine, points, py, px: Vec::new(), miss: Vec::new() }
    }

    /// 在没有配电站的 Q 里一座座开洞：每次先看最左边还没盖到的那个点，在够得着它的洞里挑一个「多盖几个点、少占几列」最划算的
    fn open(&mut self, kit: &mut Kit, Try { weight, noise, left }: Try, rnd: &mut Random) -> Option<Opened> {
        const MARGIN: f64 = 0.6; // 行还会挪、段还没定行，覆盖留 0.6 格
        let far = self.far;
        let cover = self.power.cover - MARGIN;
        let cover2 = cover * cover;
        let link2 = (self.power.link - 2.0) * (self.power.link - 2.0);
        let mut d = vec![0; self.machine.len()]; // 每台往右推了几格
        let mut holes: Vec<Vec<Hole>> = vec![Vec::new(); self.rows.len()];
        let mut at: Vec<(f64, f64)> = Vec::new(); // 开了几座，在哪
        let mut moved = true; // 上一座推开了谁没有
        for _ in 0..40 {
            kit.seats.seats += 30.0;
            let spot = |r: &HoleRow, j: i32, d: &[i32]| if j < 0 { self.machine[r.first][3] + d[r.first] } else { self.machine[r.first + j as usize - 1][4] + d[r.first + j as usize - 1] };
            let covered = |n: &(f64, f64), x: f64, y: f64| far.far2(n.0, n.1, x, y) <= cover2;
            if moved {
                at.clear();
                at.extend(self.rows.iter().zip(&holes).flat_map(|(r, l)| l.iter().map(|&(j, _)| (spot(r, j, &d) as f64, r.y as f64))));
                self.px.clear();
                self.px.extend(self.points.iter().map(|t| if t.of == NONE { t.cx as f64 } else { (t.cx + d[t.of]) as f64 + t.dx }));
                self.miss.clear();
                self.miss.extend(self.px.iter().zip(&self.py).map(|(&x, &y)| (x, y)).filter(|&(x, y)| !at.iter().any(|n| covered(n, x, y))));
            } else if let Some(new) = at.last() {
                self.miss.retain(|&(x, y)| !covered(new, x, y)); // 谁都没动，只看新开的这座
            }
            let Some(&first) = self.miss.first() else {
                let nodes: Vec<(i32, usize)> = self.rows.iter().zip(&holes).enumerate().flat_map(|(row, (r, l))| l.iter().map(move |h| (r, h.0, row))).map(|(r, j, row)| (spot(r, j, &d), row)).collect();
                let price = nodes.len() as i32 * 3 + self.rows.iter().map(|r| d[r.first + r.n - 1]).sum::<i32>();
                return Some(Opened { holes, nodes, price });
            };
            let (fx, fy) = self.miss.iter().fold(first, |f, &p| if p.0 < f.0 - 1e-9 { p } else { f });
            let mut best: Option<(f64, usize, i32, i32)> = None;
            for (row, r) in self.rows.iter().enumerate() {
                let y = r.y as f64;
                let n = r.n as i32;
                let end = self.machine[r.first + r.n - 1][1] + d[r.first + r.n - 1];
                let has = |j: i32| holes[row].iter().any(|h| h.0 == j);
                let tail = has(n);
                for j in std::iter::once(-1).chain(1..=n) {
                    let at_x = spot(r, j, &d);
                    let x = at_x as f64;
                    if (x - fx).abs() > self.power.cover || far.far2(x, y, fx, fy) > cover2 || has(j) || has(j - 1) || has(j + 1) {
                        continue;
                    }
                    let mut push = 0;
                    if j < 0 {
                        if at_x - 1 < left {
                            continue;
                        }
                    } else if j == n {
                        if at_x + 1 > r.limit {
                            continue;
                        }
                    } else {
                        if r.gap {
                            continue;
                        }
                        let m = r.first + j as usize;
                        push = (self.machine[m][2] - (self.machine[m][0] + d[m] - (self.machine[m - 1][1] + d[m - 1]) - 1)).max(0);
                        if end + push + if tail { 5 } else { 0 } > r.limit {
                            continue;
                        }
                    }
                    let linked = at.is_empty() || at.iter().any(|n| far.far2(n.0, n.1, x, y) <= link2);
                    if !linked || at.iter().any(|n| (n.0 - x).abs() < 7.0 && (n.1 - y).abs() < 7.0) {
                        continue;
                    }
                    if self.q.station_x.iter().zip(self.station_y).any(|(sx, sy)| (sx - at_x).abs() <= self.power.station_x && (sy - r.y).abs() <= self.power.station_y + 1) {
                        continue;
                    }
                    let gain = self.miss.iter().filter(|p| far.far2(x, y, p.0, p.1) <= cover2).count();
                    let score = (gain as f64 - weight * push as f64) * (1.0 + noise * (rnd.next() - 0.5));
                    if best.is_none_or(|b| score > b.0) {
                        best = Some((score, row, j, push));
                    }
                }
            }
            let (_, row, j, push) = best?;
            let r = &self.rows[row];
            moved = push > 0;
            if !moved {
                at.push((spot(r, j, &d) as f64, r.y as f64));
            } else {
                d[r.first + j as usize..r.first + r.n].iter_mut().for_each(|d| *d += push);
            }
            holes[row].push((j, push));
        }
        None
    }
}

/// 照 holes 真开出来的一份
fn opened(q: &Model, holes: &[Vec<Hole>]) -> Model {
    let b = &*q.base;
    let mut sh = vec![0; q.cx.len()];
    for (r, l) in b.rows.iter().zip(holes) {
        let mut d = 0;
        for j in 1..r.n {
            d += l.iter().find(|h| h.0 == j as i32).map_or(0, |h| h.1);
            sh[r.first + j] = d;
        }
    }
    let mut p = shifted(q, &sh, 0, None, q.w);
    let node = |r: usize, j: i32, p: &Model| {
        let row = &p.base.rows[r];
        let x = if j < 0 { spot_left(p, row.first) } else { spot_right(p, row.first + j as usize - 1) };
        Node { x, y: row.cy, row: Some(r), dy: 0 }
    };
    p.nodes = holes.iter().enumerate().flat_map(|(r, l)| l.iter().map(move |h| (r, h.0))).map(|(r, j)| node(r, j, &p)).collect();
    p
}

/// 合洞 → 估通道高 → 重新开洞（随机多试几遍，挑配电站少的）。spare：比原图最右那行最多多伸几格；station_shift：右边的站先往右让几格。
/// seen：开过的几种洞（前几回的也算），一样的不再要。返回最多 2 份，上下两排还没重新对齐（[`fix`]），带着最右能到哪
pub fn open_holes(kit: &mut Kit, p0: &Model, spare: i32, station_shift: i32, seed: f64, seen: &mut Table<()>) -> Res<Vec<(Model, i32)>> {
    const TRIES: usize = 10;
    const WEIGHTS: [f64; 5] = [6.0, 2.0, 12.0, 0.0, 25.0];
    let Some(power) = &p0.base.power else { return Ok(Vec::new()) };
    let b = &*p0.base;
    let x0 = b.rows.iter().map(|r| p0.cx[r.first]).min().unwrap_or(0);
    let mid = (x0 + p0.right_end()) as f64 / 2.0;
    let far: Vec<i32> = p0.station_x.iter().map(|&x| if x as f64 > mid { station_shift } else { 0 }).collect();
    let q = bare(&shifted(p0, &vec![0; p0.cx.len()], 0, Some(&far), p0.w + station_shift));
    let Some(fit) = align(kit, &q, spare, |_, _| Vec::new()) else { return Ok(Vec::new()) };
    let limit = p0.right_end() + spare;
    let left = (0..b.rows.len()).map(|r| p0.row_ends(r).0).min().unwrap_or(0);
    // 右边有站挡着的行，不能伸进站的碰撞圈
    let limit_of = |r: usize| {
        let row = &b.rows[r];
        let m = row.first + row.n - 1;
        let stops = q.station_x.iter().zip(&b.stations).filter(|&(&x, s)| x as f64 > mid && q.cx[m] < x && (s.y - row.cy).abs() < 9 && x - q.cx[m] < 16 + station_shift);
        stops.map(|(x, _)| x - b.kind(m).station_x.ceil() as i32 + b.kind(m).half).fold(limit, i32::min)
    };
    let mut h = fit.hmin.clone();
    let mut v = vertical(&q, &q.station_x, &h, None, false)?;
    for _ in 0..30 {
        let Err(l) = &v else { break };
        if l.hopeless() {
            break;
        }
        h[((l.from + l.to) >> 1) as usize] += 1;
        v = vertical(&q, &q.station_x, &h, None, false)?;
    }
    let Ok(v) = v else { return Ok(Vec::new()) };

    let mut rnd = Random::new(seed * 31.0 + spare as f64);
    let mut found: Vec<Opened> = Vec::new();
    let mut failed = 0;
    let mut s = Holes::new(&q, power, &v, limit_of);
    for i in 0..TRIES {
        if kit.late() {
            break;
        }
        if let Some(o) = s.open(kit, Try { weight: WEIGHTS[i % 5], noise: if i < 5 { 0.0 } else { 0.6 }, left }, &mut rnd) {
            found.push(o);
        } else {
            failed += 1;
            if failed > 5 && found.is_empty() {
                break;
            }
        }
    }
    found.sort_by_key(|o| o.price);
    found.retain(|o| {
        let mut key: Vec<[i32; 2]> = o.nodes.iter().map(|n| [n.0, n.1 as i32]).collect();
        key.sort_unstable();
        seen.insert([&[station_shift], key.as_flattened()].concat().into(), ()).is_none()
    });
    // 开了洞上下两排又对不齐了，要再挪一遍：费时，等轮到它走线再挪，先照没开洞时的通道高估
    let mut out: Vec<(i32, i32, Model)> = found.iter().map(|o| (opened(&q, &o.holes), o.price)).map(|(p, price)| (p.right_end(), price, roomy(Model { hmin: fit.hmin.clone(), ..p }))).collect();
    out.sort_by_key(|o| (o.0, o.1));
    out.truncate(2);
    Ok(out.drain(..).map(|o| (o.2, limit)).collect()) // into_iter 会就地缩小：wasm 的分配器照新大小挂起来，下次不够原来的用，越挂越多
}
/// 开过洞的一份，上下两排重新对齐；对不齐是 None
pub fn fix(kit: &mut Kit, p: &Model, limit: i32) -> Option<Model> {
    let a = align(kit, p, (limit - p.right_end()).max(3), |_, _| Vec::new())?;
    Some(roomy(Model { hmin: a.hmin, ..shifted(p, &a.sh, 0, None, p.w) }))
}
/// 最右那台、那座配电站外面要留出边来
fn roomy(mut p: Model) -> Model {
    p.w = p.nodes.iter().map(|n| n.x + 2).fold(p.w.max(p.right_end() + 1), i32::max);
    p
}

/// 带种子的随机数，0～1（common.js 的 random）
pub struct Random(i32);
impl Random {
    pub fn new(seed: f64) -> Random {
        Random(jsmath::to_int32(seed))
    }
    #[allow(clippy::should_implement_trait)]
    pub fn next(&mut self) -> f64 {
        self.0 = self.0.wrapping_mul(1103515245).wrapping_add(12345) & 0x7fffffff;
        self.0 as f64 / 0x7fffffff as f64
    }
}

// ---- 走完线

/// 供电差哪些：盖得全、连得成一张网是 Full
pub enum Gap {
    Full,
    Short(Short),
}
/// 没盖到的点；要是不管带子、想在哪几处补（补不齐是 None）；哪些格占着、能放的地方，走完线补的时候接着用
pub struct Short {
    pub miss: Vec<(f64, f64)>,
    pub want: Option<Vec<(i32, i32)>>,
    solid: Vec<u8>,
    spots: Spots,
}

/// 能放供电的几处，从下往上一行行、从左到右
#[derive(Default)]
struct Spots {
    at: Vec<(i32, i32)>,
    /// 图宽；第 y 行第 x 列以前（一行行数过来）一共几处
    w: usize,
    before: Vec<u32>,
}
impl Spots {
    fn new(w: usize, h: usize, at: Vec<(i32, i32)>) -> Spots {
        let mut before = vec![0; w * h + 1];
        for &(x, y) in &at {
            before[y as usize * w + x as usize + 1] = 1;
        }
        let mut n = 0;
        for b in &mut before {
            n += *b;
            *b = n;
        }
        Spots { at, w, before }
    }
    /// 离 (x, y) 不超过 r2（平方）的，一行一截告诉 f
    fn within(&self, far: Far, x: f64, y: f64, r2: f64, mut f: impl FnMut(Range<usize>)) {
        let (Some(&(_, low)), Some(&(_, high))) = (self.at.first(), self.at.last()) else { return };
        let r = r2.sqrt() + 1.0;
        for row in ((y - r).ceil() as i32).max(low)..=((y + r).floor() as i32).min(high) {
            let near = |q: i32| far.far2(q as f64, row as f64, x, y) <= r2;
            let dy = row as f64 - y;
            let half = (r2 - dy * dy).max(0.0).sqrt() / far.0;
            // 先估两头，再照原来的算式一格格对准
            let (mut a, mut z) = ((x - half).ceil() as i32, (x + half).floor() as i32);
            while near(a - 1) {
                a -= 1;
            }
            while a <= z && !near(a) {
                a += 1;
            }
            while near(z + 1) {
                z += 1;
            }
            while z >= a && !near(z) {
                z -= 1;
            }
            let (a, z) = (a.max(0) as usize, (z + 1).clamp(0, self.w as i32) as usize);
            if a < z {
                let at = row as usize * self.w;
                let l = self.before[at + a] as usize..self.before[at + z] as usize;
                if !l.is_empty() {
                    f(l);
                }
            }
        }
    }
}

/// 盖得到、连得上算多近（平方）
struct Reach {
    far: Far,
    cover2: f64,
    link2: f64,
}
impl Reach {
    fn new(b: &Base, power: &Power, h: i32) -> Reach {
        Reach { far: Far(b.scale(h)), cover2: power.cover * power.cover - 1e-6, link2: power.link * power.link - 1e-6 }
    }
    fn covers(&self, n: (i32, i32), (x, y): (f64, f64)) -> bool {
        self.far.far2(n.0 as f64, n.1 as f64, x, y) <= self.cover2
    }
    fn links(&self, a: (i32, i32), b: (i32, i32)) -> bool {
        self.far.far2(a.0 as f64, a.1 as f64, b.0 as f64, b.1 as f64) <= self.link2
    }
    /// 这些设施连成几张网，一张一组
    fn nets(&self, nodes: &[(i32, i32)]) -> Vec<Vec<(i32, i32)>> {
        let mut left = nodes.to_vec();
        let mut out = Vec::new();
        while let Some(first) = left.pop() {
            let mut net = vec![first];
            let mut i = 0;
            while i < net.len() {
                let a = net[i];
                left.retain(|&b| {
                    let on = self.links(a, b);
                    if on {
                        net.push(b);
                    }
                    !on
                });
                i += 1;
            }
            out.push(net);
        }
        out
    }
}

/// 还没走线时先看供电（段、喷涂机都放好了）
pub fn gap(kit: &mut Kit, p: &Model, v: &Vert, site: &Site) -> Gap {
    let b = &*p.base;
    let Some(power) = &b.power else { return Gap::Full };
    let old = &site.nodes;
    let reach = Reach::new(b, power, v.h);
    let mut miss = targets(p, v, site);
    miss.retain(|&t| !old.iter().any(|&n| reach.covers(n, t)));
    if miss.is_empty() && reach.nets(old).len() == 1 {
        return Gap::Full;
    }
    let solid = occupied(p, v, site);
    let (w, h, r) = (site.w, site.h, power.r);
    let mut tight = std::mem::take(&mut kit.tight);
    kit.machine_mask(p, v, &mut tight);
    let mut at = Vec::new();
    for y in r..h - r {
        for x in r..w - r {
            let ok = tight[(y * w + x) as usize] == 0
                && open(&solid, w, x, y, r)
                && !site.stations.iter().any(|s| (s.0 - x).abs() <= power.station_x && (s.1 - y).abs() <= power.station_y)
                && old.iter().all(|n| power.apart(n.0 - x, n.1 - y));
            if ok {
                at.push((x, y));
            }
        }
    }
    kit.tight = tight;
    let spots = Spots::new(w as usize, h as usize, at);
    let want = cover_all(&spots, old, &miss, &reach, power).map(|mut l| l.split_off(old.len()));
    if want.is_none() {
        // 补不齐的，先看有没有哪处都盖不到的点：毛病就在它们旁边
        let lost: Vec<(f64, f64)> = miss.iter().copied().filter(|&t| !spots.at.iter().any(|&s| reach.covers(s, t))).collect();
        if !lost.is_empty() {
            miss = lost;
        }
    }
    Gap::Short(Short { miss, want, solid, spots })
}

/// (x, y) 四周 r 格都空着
fn open(taken: &[u8], w: i32, x: i32, y: i32, r: i32) -> bool {
    (y - r..=y + r).all(|y| taken[(y * w + x - r) as usize..=(y * w + x + r) as usize].iter().all(|&t| t == 0))
}

/// 走完线补供电：在带子（cells 经过的格）占剩的空地上补，每次挑盖得最多的。返回全部供电设施，补不齐是 None
pub fn fill(p: &Model, v: &Vert, site: &Site, cells: impl Iterator<Item = (i32, i32)>, gap: &Gap) -> Option<Vec<(i32, i32)>> {
    let (Gap::Short(gap), Some(power)) = (gap, &p.base.power) else { return Some(site.nodes.clone()) };
    let mut busy = gap.solid.clone();
    cells.for_each(|(x, y)| mark(&mut busy, site.w, x, y));
    let at = gap.spots.at.iter().copied().filter(|&(x, y)| open(&busy, site.w, x, y, power.r)).collect();
    cover_all(&Spots::new(site.w as usize, site.h as usize, at), &site.nodes, &gap.miss, &Reach::new(&p.base, power, v.h), power)
}

/// 在 spots 里挑几处，把 miss 全盖到、连同 old 连成一张网：每次挑新盖得最多的，一样多挑连得上的；盖全了还分成几片的，在两片之间补中继。
/// 返回 old 加新挑的，挑不齐是 None
fn cover_all(spots: &Spots, old: &[(i32, i32)], miss: &[(f64, f64)], reach: &Reach, power: &Power) -> Option<Vec<(i32, i32)>> {
    let mut nodes = old.to_vec();
    let n = spots.at.len();
    let mut gain = vec![0i32; n + 1]; // 每一处新盖得到几个点；先记差，再加起来
    let mut of: Vec<(u32, u32)> = Vec::new(); // 每个点能被哪几处盖到，一截截的
    let mut left: Vec<(usize, usize, usize)> = Vec::with_capacity(miss.len()); // 还没盖到的：第几个点，在 of 里从哪到哪
    for (t, &(x, y)) in miss.iter().enumerate() {
        let first = of.len();
        spots.within(reach.far, x, y, reach.cover2, |l| {
            gain[l.start] += 1;
            gain[l.end] -= 1;
            of.push((l.start as u32, l.end as u32));
        });
        if of.len() == first {
            return None;
        }
        left.push((t, first, of.len()));
    }
    let mut sum = 0;
    for g in &mut gain {
        sum += *g;
        *g = sum;
    }
    let mut free = vec![true; n];
    let mut linked = vec![false; n]; // 连不连得上已经有的
    let link = |linked: &mut [bool], (x, y): (i32, i32)| spots.within(reach.far, x as f64, y as f64, reach.link2, |l| linked[l].fill(true));
    for &node in &nodes {
        link(&mut linked, node);
    }
    let put = |s: usize, nodes: &mut Vec<(i32, i32)>, left: &mut Vec<(usize, usize, usize)>, gain: &mut [i32], free: &mut [bool], linked: &mut [bool]| {
        let at = spots.at[s];
        nodes.push(at);
        link(linked, at);
        left.retain(|&(t, a, z)| {
            let on = reach.covers(at, miss[t]);
            if on {
                for &(a, z) in &of[a..z] {
                    gain[a as usize..z as usize].iter_mut().for_each(|g| *g -= 1);
                }
            }
            !on
        });
        for (q, f) in spots.at.iter().zip(free) {
            *f &= power.apart(q.0 - at.0, q.1 - at.1);
        }
    };
    while !left.is_empty() {
        let mut best = None;
        let mut score = 0; // 盖几个点 × 2，连得上再加 1
        for s in 0..n {
            let v = gain[s] * 2 + linked[s] as i32;
            if v > score && free[s] && gain[s] > 0 {
                score = v;
                best = Some(s);
            }
        }
        put(best?, &mut nodes, &mut left, &mut gain, &mut free, &mut linked);
    }
    if nodes.is_empty() {
        return None;
    }
    // 分成几片的，挑一处能把最多片连起来的
    loop {
        let nets = reach.nets(&nodes);
        if nets.len() < 2 {
            return Some(nodes);
        }
        let mut best = None;
        let mut most = 1;
        for s in (0..n).filter(|&s| free[s] && linked[s]) {
            let joins = nets.iter().filter(|g| g.iter().any(|&a| reach.links(a, spots.at[s]))).count();
            if joins > most {
                most = joins;
                best = Some(s);
            }
        }
        put(best?, &mut nodes, &mut left, &mut gain, &mut free, &mut linked);
    }
}

/// 要接上电的点：工厂、站、喷涂机、集装机、分拣器（取料那头）
fn targets(p: &Model, v: &Vert, site: &Site) -> Vec<(f64, f64)> {
    let b = &*p.base;
    let mut out = Vec::with_capacity(p.cx.len() + b.sorters.len() + 16);
    let at = |&(x, y): &(i32, i32)| (x as f64, y as f64);
    for (r, &cy) in b.rows.iter().zip(&v.cy) {
        out.extend(r.machines().map(|m| at(&(p.cx[m], cy))));
    }
    out.extend(site.stations.iter().map(at));
    out.extend(b.groups.iter().flat_map(|g| &g.members).map(|c| at(&(site.coats[c.id].x, site.coats[c.id].y))));
    out.extend(site.piles.iter().map(|c| at(&(c.x, c.y))));
    for (s, run) in b.segs.iter().zip(&site.runs) {
        for t in s.sorters() {
            let (col, t) = (site.cols[t], &b.sorters[t]);
            let cx = p.cx[t.machine];
            let (dx, dy) = b.kind(t.machine).slot(t.top, col - cx);
            out.push((cx as f64 + dx, if t.out { v.cy[s.channel - t.top as usize] as f64 + dy } else { run.y as f64 }));
        }
    }
    for (g, at) in b.gaps.iter().zip(&site.gaps) {
        out.extend(g.taps.iter().map(|t| (at.x as f64 + t.0, v.cy[g.row] as f64 + t.1)));
    }
    out
}

/// 占上 (x, y) 那格。出了图的照 JS：一行接一行数过去还在图里的就算那格，不在的不管
fn mark(grid: &mut [u8], w: i32, x: i32, y: i32) {
    if let Some(v) = grid.get_mut((y * w + x) as usize) {
        *v = 1;
    }
}

/// 哪些格占着，不算连接用的带子
fn occupied(p: &Model, v: &Vert, site: &Site) -> Vec<u8> {
    let b = &*p.base;
    let (w, h) = (site.w, site.h);
    let mut solid = site.body.clone();
    let mut put = |x: i32, y: i32| mark(&mut solid, w, x, y);
    let inside = |x: i32, y: i32| x >= 0 && y >= 0 && x < w && y < h;
    for r in &site.runs {
        (r.a..=r.b).for_each(|x| put(x, r.y));
    }
    for q in &site.gaps {
        (q.y0..=q.y1).for_each(|y| put(q.x, y));
    }
    for c in &site.coats {
        for j in -2..=2 {
            let (x, y) = (c.x + j * c.back.0, c.y + j * c.back.1);
            if inside(x, y) {
                put(x, y);
            }
        }
    }
    for &(x, y) in &site.fans {
        for (dx, dy) in crate::coaters::TURNS {
            if inside(x + dx, y + dy) {
                put(x + dx, y + dy);
            }
        }
    }
    for c in &site.piles {
        (-1..=1).for_each(|j| put(c.x + j * c.d.0, c.y + j * c.d.1));
    }
    for (s, run) in b.segs.iter().zip(&site.runs) {
        for t in s.sorters() {
            let cy = v.cy[s.channel - b.sorters[t].top as usize];
            (run.y.min(cy)..=run.y.max(cy)).for_each(|y| put(site.cols[t], y));
        }
    }
    solid
}
