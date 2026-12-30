//! 贴边装箱：每份块摆进一条带里的长条，每份从几种形状里挑一种，总宽压到最小。做法和每一步的先后照 src/emit/pack/pack.js 的 Packer，
//! 同样的输入、种子、步数，摆出来一格不差（test/pack-rust.test.js 对着比）。注释只写和 JS 不一样的地方。
//!
//! 进出是 JSON（JS 那头是 pack.js 的 packJob）：轮廓的层已经放大取整，候选已经排好先后；高纬度线北的墙（seam.js 的 Walls）按行算好了一起给。
mod gaps;

use gaps::{Gaps, Layer, Steps, FREE};
use golden::Value;
use jsmath::round;

const SQUEEZE: f64 = 0.006;
const PATIENCE: i32 = 40;
const MAX_SWEEPS: i32 = 400;
const HEAVIER: f64 = 1.35;
const LIGHTER: f64 = 0.97;
const VARY: usize = 6;
const RESHUFFLE: f64 = 0.1;
const CUT: f64 = 0.3;
const VERTICAL: i32 = 2;
const ROW_STEP: i32 = 3;
const WALL: f32 = 3.0;
const NOT_STACKED: i32 = 99;
const STEP_WORK: f64 = 30000.0;
const PER_CELL: f64 = 3.0;
const PER_PAIR: f64 = 7.0;
const PER_DODGE: f64 = 5.0;
const PER_TURN: f64 = 300.0;
pub(crate) const NEAR_PAD: i32 = 2;

/// 一种轮廓
#[derive(Clone, Debug, Default)]
pub struct Shape {
    pub w: i32,
    pub h: i32,
    pub area: f64,
    /// 最下面一行能放在哪几行；given：轮廓自己带着（whole.js），不是整条带都行
    pub low: i32,
    pub high: i32,
    pub given: bool,
    pub belt: Layer,
    pub near: Layer,
    pub body: Layer,
    pub tall: Layer,
    pub disc: Layer,
    pub has_tall: bool,
    pub has_disc: bool,
    pub stations: Vec<(f64, f64)>,
    /// (物品号, x, y)
    pub power: Vec<(i32, f64, f64)>,
}

/// 线那边摆好的挡住哪几段：每种轮廓从 low 起一行一个 [(from, to)]
type Walls = Vec<Vec<Vec<(i32, i32)>>>;

pub struct Job {
    pub h: i32,
    pub shapes: Vec<Shape>,
    pub options: Vec<Vec<usize>>,
    pub by_area: Vec<Vec<usize>>,
    pub steps: Steps,
    pub limit: f64,
    pub seed: f64,
    pub enough: i32,
    pub circle: i32,
    pub walls: Option<Walls>,
    /// 一行最多几段墙
    pub most: usize,
}

pub struct Packed {
    pub w: i32,
    pub size: i32,
    pub shape: Vec<usize>,
    pub x: Vec<i32>,
    pub y: Vec<i32>,
    pub work: f64,
    pub sweeps: i32,
    pub log: Vec<(f64, i32)>,
}

/// pack.js 的 randomFrom
struct Rnd(u32);
impl Rnd {
    fn new(seed: f64) -> Rnd {
        let s = (seed * 2654435761.0) as u64 as u32;
        Rnd(if s == 0 { 1 } else { s })
    }
    #[inline]
    fn next(&mut self) -> f64 {
        let mut s = self.0;
        s ^= s << 13;
        s ^= s >> 17;
        s ^= s << 5;
        self.0 = s;
        s as f64 / 4294967296.0
    }
    #[inline]
    fn pick(&mut self, k: f64) -> i32 {
        (self.next() * k).floor() as i32
    }
}

#[derive(Clone)]
struct Kept {
    w: i32,
    size: i32,
    shape: Vec<usize>,
    x: Vec<i32>,
    y: Vec<i32>,
}

#[derive(Clone, Copy)]
struct Spot {
    cost: f64,
    shape: usize,
    x: i32,
    y: i32,
}
const NONE: usize = usize::MAX;

/// scan 的草稿：挡路的一段 (from, to)、多重、南北要挪几格
#[derive(Clone, Copy, Default)]
struct Block {
    from: i32,
    to: i32,
    heavy: f32,
    deep: i32,
}

struct Packer<'a> {
    job: &'a Job,
    gaps: Gaps,
    n: usize,
    turn: i32,
    work: f64,
    narrowest: i32,
    shape: Vec<usize>,
    x: Vec<i32>,
    y: Vec<i32>,
    weight: Vec<f32>,
    rnd: Rnd,
    best: Option<Kept>,
    log: Vec<(f64, i32)>,
    sweeps: i32,
    spot: Spot,
    room: usize,
    rows: Vec<Block>,
    blocked: Vec<usize>,
}

impl<'a> Packer<'a> {
    fn new(job: &'a Job) -> Packer<'a> {
        let n = job.options.len();
        let narrowest = job
            .options
            .iter()
            .map(|o| o.iter().map(|&v| job.shapes[v].w).min().unwrap_or(0))
            .max()
            .unwrap_or(0);
        let room = if job.circle != 0 { 3 } else { 1 } * n + job.most;
        Packer {
            gaps: Gaps::new(job.h, job.shapes.len(), job.steps.clone()),
            n,
            turn: 0,
            work: 0.0,
            narrowest,
            shape: vec![0; n],
            x: vec![0; n],
            y: vec![0; n],
            weight: vec![1.0; n * n],
            rnd: Rnd::new(job.seed),
            best: None,
            log: vec![],
            sweeps: 0,
            spot: Spot {
                cost: f64::INFINITY,
                shape: NONE,
                x: 0,
                y: 0,
            },
            room,
            rows: vec![Block::default(); job.h as usize * room],
            blocked: vec![0; job.h as usize],
            job,
        }
    }

    #[inline]
    fn spent(&self) -> bool {
        self.work + self.gaps.work >= self.job.limit
    }
    #[inline]
    fn w(&self, i: usize) -> i32 {
        self.job.shapes[self.shape[i]].w
    }
    #[inline]
    fn gap(&mut self, a: usize, b: usize, i: i32) -> i32 {
        let t = self.gaps.at(&self.job.shapes, a, b);
        self.gaps.cell(t, i)
    }
    fn wall(&self, v: usize, y: i32) -> &'a [(i32, i32)] {
        match &self.job.walls {
            Some(w) => &w[v][(y - self.job.shapes[v].low) as usize],
            None => &[],
        }
    }

    fn keep(&self, w: i32) -> Kept {
        Kept {
            w,
            size: 0,
            shape: self.shape.clone(),
            x: self.x.clone(),
            y: self.y.clone(),
        }
    }
    fn restore(&mut self, s: &Kept) {
        self.shape.copy_from_slice(&s.shape);
        self.x.copy_from_slice(&s.x);
        self.y.copy_from_slice(&s.y);
    }
    fn restore_best(&mut self) {
        let b = self.best.take().unwrap();
        self.restore(&b);
        self.best = Some(b);
    }
    fn best_size(&self) -> i32 {
        self.best.as_ref().unwrap().size
    }

    fn note(&mut self, w: i32) -> bool {
        let size = if self.job.circle != 0 {
            self.ring(w)
        } else {
            w
        };
        if self.best.as_ref().is_some_and(|b| size >= b.size) {
            return false;
        }
        let mut k = self.keep(w);
        k.size = size;
        self.best = Some(k);
        self.log
            .push((round((self.work + self.gaps.work) / STEP_WORK), w));
        true
    }

    fn ring(&mut self, w: i32) -> i32 {
        let mut ring = w;
        for i in 0..self.n {
            for j in 0..self.n {
                let gap = self.gap(
                    self.shape[i],
                    self.shape[j],
                    self.y[j] - self.y[i] + self.job.h,
                );
                if gap != FREE {
                    ring = ring.max(self.x[i] + gap - self.x[j]);
                }
            }
        }
        ring
    }

    #[inline]
    fn depth(&mut self, i: usize, j: usize) -> i32 {
        let h = self.job.h;
        let dy = self.y[j] - self.y[i];
        let (a, b) = (self.shape[i], self.shape[j]);
        let right = self.gap(a, b, dy + h);
        let left = self.gap(b, a, h - dy);
        if right == FREE || left == FREE {
            return 0;
        }
        let mut p = self.x[i] + right - self.x[j];
        let mut q = self.x[j] + left - self.x[i];
        if p <= 0 || q <= 0 {
            if self.turn == 0 {
                return 0;
            }
            let turn = if p <= 0 { self.turn } else { -self.turn };
            p += turn;
            q -= turn;
            if p <= 0 || q <= 0 {
                return 0;
            }
        }
        let shapes = &self.job.shapes;
        let rows =
            (self.y[i] + shapes[a].h).min(self.y[j] + shapes[b].h) - self.y[i].max(self.y[j]);
        p.min(q).min(if rows > 0 {
            rows * VERTICAL
        } else {
            NOT_STACKED
        }) + 1
    }

    fn wall_depth(&self, i: usize) -> i32 {
        let x = self.x[i];
        self.wall(self.shape[i], self.y[i])
            .iter()
            .fold(0, |m, &(from, to)| m.max((x - from).min(to - x)))
    }

    fn valid(&mut self, w: i32) -> bool {
        for i in 0..self.n {
            if self.x[i] < 0 || self.x[i] + self.w(i) > w || self.wall_depth(i) > 0 {
                return false;
            }
            for j in i + 1..self.n {
                if self.depth(i, j) > 0 {
                    return false;
                }
            }
        }
        true
    }

    // ---------- 开头：贪心 ----------

    fn start(&mut self) -> bool {
        for k in 0..6 {
            if k >= 1 && self.work + self.gaps.work >= self.job.limit * 0.9 {
                break;
            }
            let key: Vec<f64> = (0..self.n)
                .map(|i| {
                    let area = self.job.shapes[self.job.by_area[i][0]].area;
                    -area
                        * if k > 0 {
                            0.6 + 0.8 * self.rnd.next()
                        } else {
                            1.0
                        }
                })
                .collect();
            let mut order: Vec<usize> = (0..self.n).collect();
            order.sort_by(|&a, &b| key[a].total_cmp(&key[b]));
            if let Some(w) = self.greedy(&order, if k % 2 == 1 { 4 } else { 12 }) {
                if self.valid(w) {
                    self.note(w);
                }
            }
        }
        if self.best.is_none() {
            return false;
        }
        self.restore_best();
        true
    }

    fn greedy(&mut self, order: &[usize], kinds: usize) -> Option<i32> {
        let mut done: Vec<usize> = vec![];
        let mut wide = 0;
        let job = self.job;
        for &i in order {
            let mut b: Option<(usize, i32, i32, i32)> = None; // 形状、x、y、右沿
            for &v in job.by_area[i].iter().take(kinds) {
                let s = &job.shapes[v];
                for y in s.low..=s.high {
                    let x = self.leftmost(v, y, &done, b.map_or(1_000_000, |b| b.3 - s.w));
                    if x < 0 {
                        continue;
                    }
                    let end = x + s.w;
                    if b.is_none_or(|b| end < b.3 || (end == b.3 && s.h > job.shapes[b.0].h)) {
                        b = Some((v, x, y, end));
                    }
                }
            }
            let (v, x, y, end) = b?;
            self.shape[i] = v;
            self.x[i] = x;
            self.y[i] = y;
            done.push(i);
            wide = wide.max(end);
        }
        Some(wide)
    }

    fn leftmost(&mut self, v: usize, y: i32, done: &[usize], max: i32) -> i32 {
        let h = self.job.h;
        self.work += done.len() as f64 * PER_DODGE;
        let mut list: Vec<(i32, i32)> = Vec::with_capacity(done.len());
        for &j in done {
            let d = self.y[j] - y;
            let right = self.gap(v, self.shape[j], d + h);
            if right == FREE {
                continue;
            }
            let left = self.gap(self.shape[j], v, h - d);
            if left == FREE {
                continue;
            }
            list.push((self.x[j] - right, self.x[j] + left));
        }
        list.extend_from_slice(self.wall(v, y));
        let mut x = 0;
        let mut moved = true;
        while moved {
            moved = false;
            for &(from, to) in &list {
                if x > from && x < to {
                    x = to;
                    moved = true;
                    if x > max {
                        return -1;
                    }
                }
            }
        }
        if x <= max {
            x
        } else {
            -1
        }
    }

    // ---------- 压窄 ----------

    fn best_spot(&mut self, i: usize, list: &[usize], w: i32) {
        self.spot = Spot {
            cost: f64::INFINITY,
            shape: NONE,
            x: 0,
            y: 0,
        };
        for &v in list {
            let y = self.first_row(v);
            if self.scan(i, v, w, y, self.job.h, ROW_STEP) {
                return;
            }
        }
        if self.spot.shape != NONE {
            let Spot { shape: v, y, .. } = self.spot;
            let _ = self.scan(i, v, w, y - ROW_STEP + 1, y - 1, 1)
                || self.scan(i, v, w, y + 1, y + ROW_STEP - 1, 1);
        }
    }

    fn first_row(&mut self, v: usize) -> i32 {
        let s = &self.job.shapes[v];
        let y = s.low + self.rnd.pick(ROW_STEP as f64);
        if s.given {
            y.min(s.high)
        } else {
            y
        }
    }

    fn scan(&mut self, i: usize, v: usize, w: i32, mut y0: i32, mut y1: i32, step: i32) -> bool {
        let job = self.job;
        let s = &job.shapes[v];
        let (h, hv, wide, turn, n) = (job.h, s.h, self.room, self.turn, self.n);
        let wmax = w - s.w;
        if s.high < s.low || wmax < 0 {
            return false;
        }
        y0 = y0.max(s.low);
        y1 = y1.min(s.high);
        let mut y = y0;
        while y <= y1 {
            self.blocked[y as usize] = 0;
            y += step;
        }
        self.work += ((n - 1) as i32 * 0.max((y1 - y0).div_euclid(step) + 1)) as f64 * PER_CELL;
        for j in 0..n {
            if j == i {
                continue;
            }
            let vj = self.shape[j];
            let ta = self.gaps.at(&job.shapes, v, vj);
            let tb = self.gaps.at(&job.shapes, vj, v);
            let (right, left) = (self.gaps.table(ta), self.gaps.table(tb));
            let (xj, yj) = (self.x[j], self.y[j]);
            let top = yj + job.shapes[vj].h;
            let wt = self.weight[i * n + j];
            let most = self.gaps.most;
            let mut x = xj - turn;
            while x <= xj + turn {
                if x == xj || !(x + most <= 0 || x - most >= wmax) {
                    let mut y = y0;
                    while y <= y1 {
                        let a = right[(yj - y + h) as usize] as i32;
                        let b = left[(y - yj + h) as usize] as i32;
                        if a != FREE && b != FREE {
                            let (lo, hi) = (x - a, x + b);
                            if hi > lo && hi > 0 && lo < wmax {
                                let rows = (y + hv).min(top) - y.max(yj);
                                let at = &mut self.blocked[y as usize];
                                self.rows[y as usize * wide + *at] = Block {
                                    from: lo,
                                    to: hi,
                                    heavy: wt,
                                    deep: if rows > 0 {
                                        rows * VERTICAL
                                    } else {
                                        NOT_STACKED
                                    },
                                };
                                *at += 1;
                            }
                        }
                        y += step;
                    }
                }
                x += if turn == 0 { 1 } else { turn };
            }
        }
        if job.walls.is_some() {
            self.add_walls(v, y0, y1, step, wmax);
        }
        let mut y = y0;
        while y <= y1 {
            if self.scan_row(v, y, wmax) {
                return true;
            }
            y += step;
        }
        false
    }

    fn add_walls(&mut self, v: usize, y0: i32, y1: i32, step: i32, wmax: i32) {
        let mut y = y0;
        while y <= y1 {
            for &(from, to) in self.wall(v, y) {
                if to <= 0 || from >= wmax {
                    continue;
                }
                let at = &mut self.blocked[y as usize];
                self.rows[y as usize * self.room + *at] = Block {
                    from,
                    to,
                    heavy: WALL,
                    deep: NOT_STACKED,
                };
                *at += 1;
            }
            y += step;
        }
    }

    fn scan_row(&mut self, v: usize, y: i32, wmax: i32) -> bool {
        let m = self.blocked[y as usize];
        if m == 0 {
            let x = self.rnd.pick((wmax + 1) as f64);
            self.spot = Spot {
                cost: 0.0,
                shape: v,
                x,
                y,
            };
            return true;
        }
        let k0 = y as usize * self.room;
        let row = &self.rows[k0..k0 + m];
        let mut most = self.spot.cost;
        for c in -1..=2 * m as i32 {
            let x = if c < 0 {
                0
            } else if c == 2 * m as i32 {
                wmax
            } else if c & 1 == 1 {
                row[(c >> 1) as usize].to
            } else {
                row[(c >> 1) as usize].from
            };
            if x < 0 || x > wmax {
                continue;
            }
            let mut cost = 0.0f64;
            let mut u = 0;
            while u < m {
                let b = &row[u];
                let e = (x - b.from).min(b.to - x);
                if e > 0 {
                    cost += b.heavy as f64 * (e.min(b.deep) + 1) as f64;
                    if cost >= most {
                        break;
                    }
                }
                u += 1;
            }
            self.work += (u + 2) as f64;
            if cost >= most {
                continue;
            }
            most = cost;
            self.spot = Spot {
                cost,
                shape: v,
                x,
                y,
            };
            if cost == 0.0 {
                return true;
            }
        }
        false
    }

    fn separate(&mut self, w: i32) -> bool {
        let n = self.n;
        if self.job.circle != 0 {
            self.turn = w;
        }
        self.weight.fill(1.0);
        let mut low = f64::INFINITY;
        let mut stale = 0;
        for i in 0..n {
            if self.x[i] + self.w(i) > w {
                self.x[i] = 0.max(w - self.w(i));
            }
        }
        let mut s = 0;
        while s < MAX_SWEEPS && stale < PATIENCE {
            if self.spent() {
                return false;
            }
            self.sweeps += 1;
            self.work += PER_TURN + (n * n * 2) as f64 * PER_PAIR;
            let mut hit = self.colliding(w);
            if hit.is_empty() {
                return true;
            }
            if !self.sweep(&mut hit, w) {
                return false;
            }
            let total = self.reweigh() as f64;
            if total < low - 0.5 {
                low = total;
                stale = 0;
            } else {
                stale += 1;
            }
            s += 1;
        }
        false
    }

    fn colliding(&mut self, w: i32) -> Vec<usize> {
        (0..self.n)
            .filter(|&i| {
                self.x[i] + self.w(i) > w
                    || self.wall_depth(i) > 0
                    || (0..self.n).any(|j| j != i && self.depth(i, j) > 0)
            })
            .collect()
    }

    fn sweep(&mut self, hit: &mut [usize], w: i32) -> bool {
        let n = self.n;
        for k in (1..hit.len()).rev() {
            let e = self.rnd.pick((k + 1) as f64) as usize;
            hit.swap(k, e);
        }
        for &i in hit.iter() {
            let mut cost = self.wall_depth(i) as f64;
            for j in 0..n {
                if j != i {
                    cost += self.weight[i * n + j] as f64 * self.depth(i, j) as f64;
                }
            }
            if cost == 0.0 && self.x[i] + self.w(i) <= w {
                continue;
            }
            self.work += PER_TURN;
            let o = &self.job.options[i];
            if o.len() <= VARY {
                self.best_spot(i, o, w);
            } else {
                let list = self.kinds_to_try(i);
                self.best_spot(i, &list, w);
            }
            if self.spot.shape != NONE {
                self.shape[i] = self.spot.shape;
                self.x[i] = self.spot.x;
                self.y[i] = self.spot.y;
            }
            if self.spent() {
                return false;
            }
        }
        true
    }

    fn kinds_to_try(&mut self, i: usize) -> Vec<usize> {
        let o = &self.job.by_area[i];
        let mut list = vec![self.shape[i]];
        while list.len() < VARY {
            let v = o[self.rnd.pick(o.len() as f64) as usize];
            if !list.contains(&v) {
                list.push(v);
            }
        }
        list
    }

    fn reweigh(&mut self) -> i64 {
        let n = self.n;
        let mut deep = Vec::with_capacity(n * n / 2);
        let (mut total, mut most) = (0i64, 0);
        for i in 0..n {
            for j in i + 1..n {
                let c = self.depth(i, j);
                deep.push(c);
                total += c as i64;
                most = most.max(c);
            }
        }
        let mut k = 0;
        for i in 0..n {
            for j in i + 1..n {
                let c = deep[k];
                k += 1;
                let z = self.weight[i * n + j] as f64;
                let to = if c > 0 {
                    z * (1.0 + (HEAVIER - 1.0) * (0.5 + (0.5 * c as f64) / most as f64))
                } else {
                    (z * LIGHTER).max(1.0)
                } as f32;
                self.weight[i * n + j] = to;
                self.weight[j * n + i] = to;
            }
        }
        total
    }

    /// 推紧以后的宽；一圈推不开是 None（JS 的 Infinity）
    fn push_left(&mut self) -> Option<i32> {
        let (n, h) = (self.n, self.job.h);
        let mut pairs = vec![];
        for i in 0..n {
            for j in 0..n {
                if i == j {
                    continue;
                }
                let gap = self.gap(self.shape[i], self.shape[j], self.y[j] - self.y[i] + h);
                if gap == FREE || self.x[i] + gap > self.x[j] {
                    continue;
                }
                if j < i {
                    let back = self.gap(self.shape[j], self.shape[i], self.y[i] - self.y[j] + h);
                    if self.x[j] + back <= self.x[i] {
                        continue;
                    }
                }
                pairs.push((i, j, gap));
            }
        }
        fn push(x: &mut [i32], list: &[(usize, usize, i32)], turn: i32) -> bool {
            let mut moved = false;
            for &(i, j, gap) in list {
                let v = x[i] + gap - turn;
                if v > x[j] {
                    x[j] = v;
                    moved = true;
                }
            }
            moved
        }
        let ws: Vec<i32> = (0..n).map(|i| self.w(i)).collect();
        let width = |x: &[i32]| x.iter().zip(&ws).fold(0, |m, (x, w)| m.max(x + w));
        self.x.fill(0);
        for _ in 0..4 * n {
            if !push(&mut self.x, &pairs, 0) {
                break;
            }
        }
        let w = width(&self.x);
        if self.turn == 0 {
            return Some(w);
        }
        let mut seam = vec![];
        for i in 0..n {
            for j in 0..n {
                let gap = self.gap(self.shape[i], self.shape[j], self.y[j] - self.y[i] + h);
                if gap != FREE {
                    seam.push((i, j, gap));
                }
            }
        }
        let x = &mut self.x;
        let mut fits = |c: i32| {
            x.fill(0);
            for _ in 0..4 * n {
                let moved = push(x, &pairs, 0);
                if !push(x, &seam, c) && !moved {
                    return width(x) <= c;
                }
                if width(x) > c {
                    return false;
                }
            }
            false
        };
        let (mut lo, mut hi) = (w, self.turn);
        while lo < hi {
            let mid = (lo + hi) >> 1;
            if fits(mid) {
                hi = mid;
            } else {
                lo = mid + 1;
            }
        }
        if !fits(hi) {
            return None;
        }
        self.turn = hi;
        Some(width(&self.x))
    }

    // ---------- 解不开时打乱 ----------

    fn shake(&mut self, fails: i32, goal: i32) {
        let u = self.rnd.next();
        if u < RESHUFFLE {
            return self.scatter(goal);
        }
        self.restore_best();
        if u < RESHUFFLE + CUT {
            self.swap_halves(goal);
        } else {
            let k = (1.0 + fails as f64 / 4.0).min(self.n as f64 / 3.0);
            let times = 1 + self.rnd.pick(k);
            self.swap_pairs(times);
        }
    }

    fn scatter(&mut self, goal: i32) {
        for i in 0..self.n {
            let o = &self.job.by_area[i];
            let v = o[(jsmath::pow(self.rnd.next(), 1.5) * o.len() as f64).floor() as usize];
            let s = &self.job.shapes[v];
            self.shape[i] = v;
            self.x[i] = self.rnd.pick(1.max(goal - s.w) as f64);
            self.y[i] = s.low + self.rnd.pick((s.high - s.low + 1) as f64);
        }
    }

    fn swap_halves(&mut self, goal: i32) {
        let size = self.best_size();
        let cut = self.rnd.pick(size as f64);
        for i in 0..self.n {
            let (x, w) = (self.x[i], self.w(i));
            let mid = x as f64 + w as f64 / 2.0;
            self.x[i] = 0.max((goal - w).min(if mid < cut as f64 {
                x + size - cut
            } else {
                x - cut
            }));
        }
    }

    fn swap_pairs(&mut self, times: i32) {
        let size = self.best_size();
        for _ in 0..times {
            let i = self.rnd.pick(self.n as f64) as usize;
            let j = self.rnd.pick(self.n as f64) as usize;
            if i == j {
                continue;
            }
            let (xi, yi) = (self.x[i], self.y[i]);
            for (i, to_x, to_y) in [(i, self.x[j], self.y[j]), (j, xi, yi)] {
                let s = &self.job.shapes[self.shape[i]];
                self.x[i] = to_x.min(0.max(size - s.w));
                self.y[i] = s.low.max(to_y.min(s.high));
            }
        }
    }

    fn done(&self) -> bool {
        let Job { circle, enough, .. } = *self.job;
        self.best_size()
            <= self.narrowest.max(if circle != 0 && enough != 0 {
                circle
            } else {
                enough
            })
    }

    fn run(&mut self) -> bool {
        if !self.start() {
            return false;
        }
        let mut fails = 0;
        while !self.spent() && !self.done() {
            let size = self.best_size();
            let less = if fails > 0 {
                0.5f64.powi(3.min(fails >> 1))
            } else {
                1.0
            };
            let goal = size - 1.0f64.max(round(size as f64 * SQUEEZE * less)) as i32;
            if fails > 0 {
                self.shake(fails, goal);
            }
            if !self.separate(goal) {
                fails += 1;
                continue;
            }
            let loose = self.keep(0);
            let mut better = match self.push_left() {
                Some(w) => w <= goal && self.valid(w) && self.note(w),
                None => false,
            };
            if !better {
                self.restore(&loose);
                better = self.note(goal);
            }
            if !better {
                fails += 1;
                continue;
            }
            fails = 0;
            self.restore_best();
        }
        true
    }
}

/// 装一回；一种先后都摆不下是 None
pub fn pack(job: &Job) -> Option<Packed> {
    let mut p = Packer::new(job);
    if !p.run() {
        return None;
    }
    let work = p.work + p.gaps.work;
    let b = p.best?;
    Some(Packed {
        w: b.w,
        size: b.size,
        shape: b.shape,
        x: b.x,
        y: b.y,
        work,
        sweeps: p.sweeps,
        log: p.log,
    })
}

// ---------- 进出 ----------

fn get<'a>(v: &'a Value, key: &str) -> Result<&'a Value, String> {
    v.get(key).ok_or_else(|| format!("装箱缺 {key}"))
}
fn num(v: &Value, key: &str) -> Result<f64, String> {
    get(v, key)?
        .as_num()
        .ok_or_else(|| format!("装箱的 {key} 不是数"))
}
fn arr<'a>(v: &'a Value, key: &str) -> Result<&'a [Value], String> {
    get(v, key)?
        .as_arr()
        .ok_or_else(|| format!("装箱的 {key} 不是数组"))
}
fn nums(v: &Value) -> Vec<f64> {
    v.as_arr()
        .map(|a| a.iter().filter_map(Value::as_num).collect())
        .unwrap_or_default()
}
fn ints(v: &Value) -> Vec<i32> {
    nums(v).into_iter().map(|x| x as i32).collect()
}

impl Job {
    pub fn from_v(v: &Value) -> Result<Job, String> {
        let layer = |s: &Value, key: &str| -> Result<Layer, String> {
            let l = get(s, key)?;
            Ok(Layer {
                lo: ints(get(l, "lo")?),
                hi: ints(get(l, "hi")?),
            })
        };
        let flag = |s: &Value, key: &str| s.get(key).and_then(Value::as_bool).unwrap_or(false);
        let shapes = arr(v, "shapes")?
            .iter()
            .map(|s| {
                let l = get(s, "layers")?;
                Ok(Shape {
                    w: num(s, "w")? as i32,
                    h: num(s, "h")? as i32,
                    area: num(s, "area")?,
                    low: num(s, "low")? as i32,
                    high: num(s, "high")? as i32,
                    given: flag(s, "given"),
                    belt: layer(l, "belt")?,
                    near: layer(l, "near")?,
                    body: layer(l, "body")?,
                    tall: layer(l, "tall")?,
                    disc: layer(l, "disc")?,
                    has_tall: flag(l, "hasTall"),
                    has_disc: flag(l, "hasDisc"),
                    stations: arr(s, "stations")?
                        .iter()
                        .map(|p| {
                            let a = nums(p);
                            (a[0], a[1])
                        })
                        .collect(),
                    power: arr(s, "power")?
                        .iter()
                        .map(|p| {
                            let a = nums(p);
                            (a[0] as i32, a[1], a[2])
                        })
                        .collect(),
                })
            })
            .collect::<Result<Vec<_>, String>>()?;
        let lists = |key: &str| -> Result<Vec<Vec<usize>>, String> {
            let out: Vec<Vec<usize>> = arr(v, key)?
                .iter()
                .map(|o| nums(o).into_iter().map(|x| x as usize).collect())
                .collect();
            if out.is_empty()
                || out
                    .iter()
                    .any(|o| o.is_empty() || o.iter().any(|&k| k >= shapes.len()))
            {
                return Err(format!("装箱的 {key} 不对"));
            }
            Ok(out)
        };
        let (options, by_area) = (lists("options")?, lists("byArea")?);
        let power = arr(v, "power")?;
        if power.len() != 4 {
            return Err("装箱的 power 不对".into());
        }
        let walls = match v.get("walls") {
            None | Some(Value::Null) => None,
            Some(w) => Some(
                w.as_arr()
                    .ok_or("装箱的 walls 不对")?
                    .iter()
                    .map(|rows| {
                        rows.as_arr()
                            .unwrap_or_default()
                            .iter()
                            .map(|r| ints(r).chunks_exact(2).map(|p| (p[0], p[1])).collect())
                            .collect()
                    })
                    .collect::<Walls>(),
            ),
        };
        if let Some(w) = &walls {
            if w.len() != shapes.len()
                || w.iter()
                    .zip(&shapes)
                    .any(|(r, s)| (r.len() as i32) < s.high - s.low + 1)
            {
                return Err("装箱的 walls 行数不对".into());
            }
        }
        Ok(Job {
            h: num(v, "H")? as i32,
            options,
            by_area,
            steps: Steps {
                station: ints(get(v, "station")?),
                power: [
                    [ints(&power[0]), ints(&power[1])],
                    [ints(&power[2]), ints(&power[3])],
                ],
                ring: ints(get(v, "ring")?),
            },
            limit: num(v, "steps")? * STEP_WORK,
            seed: num(v, "seed")?,
            enough: num(v, "enough")? as i32,
            circle: num(v, "circle")? as i32,
            walls,
            most: num(v, "most")? as usize,
            shapes,
        })
    }
}

impl Packed {
    pub fn to_v(&self) -> Value {
        let row = |a: &mut dyn Iterator<Item = f64>| Value::Arr(a.map(Value::Num).collect());
        Value::Obj(
            [
                ("W", Value::Num(self.w as f64)),
                ("size", Value::Num(self.size as f64)),
                ("shape", row(&mut self.shape.iter().map(|&v| v as f64))),
                ("x", row(&mut self.x.iter().map(|&v| v as f64))),
                ("y", row(&mut self.y.iter().map(|&v| v as f64))),
                ("steps", Value::Num(round(self.work / STEP_WORK))),
                ("sweeps", Value::Num(self.sweeps as f64)),
                (
                    "log",
                    Value::Arr(
                        self.log
                            .iter()
                            .map(|&(a, b)| row(&mut [a, b as f64].into_iter()))
                            .collect(),
                    ),
                ),
            ]
            .into_iter()
            .map(|(k, v)| (k.to_string(), v))
            .collect(),
        )
    }
}
