//! 间距表（src/emit/pack/gaps.js 的 Gaps）：用到哪对算哪对。
use crate::Shape;

/// 表里的「没有牵连」
pub const FREE: i32 = -32768;
/// gaps.js 的 FIX：层里的数放大这么多倍
const FIX: i32 = 64;
/// outline.js 的 NEAR_PAD：near 层的第 0 行在下标 1
const NEAR_PAD: i32 = crate::NEAR_PAD;
const SUBSTATION: i32 = 2212;

/// 几张间距表凑一页：形状多的大半对子一次都用不上，用到了才开一页
const PAGE: usize = 64;
const NONE: u32 = u32::MAX;

/// 一层：每行最左、最右占到哪
#[derive(Clone, Debug, Default)]
pub struct Layer {
    pub lo: Vec<i32>,
    pub hi: Vec<i32>,
}

/// 和纬度有关的几张表：南北错开几行时东西最少隔几列
#[derive(Clone, Debug, Default)]
pub struct Steps {
    pub station: Vec<i32>,
    /// 两座供电设施，按 [左是不是配电站][右是不是]
    pub power: [[Vec<i32>; 2]; 2],
    pub ring: Vec<i32>,
}

pub struct Gaps {
    pub h: i32,
    n: usize,
    wide: usize,
    pages: Vec<Vec<i16>>,
    /// 左 a 右 b 是第几张表（a × n + b），没算过的是 NONE
    slot: Vec<u32>,
    made: usize,
    steps: Steps,
    pub work: f64,
    pub most: i32,
}

impl Gaps {
    pub fn new(h: i32, n: usize, steps: Steps) -> Gaps {
        let wide = (2 * h + 1) as usize;
        Gaps {
            h,
            n,
            wide,
            pages: Vec::new(),
            slot: vec![NONE; n * n],
            made: 0,
            steps,
            work: 0.0,
            most: 0,
        }
    }

    /// 左 a 右 b 是第几张表；没算过的先算
    #[inline]
    pub fn at(&mut self, shapes: &[Shape], a: usize, b: usize) -> usize {
        let k = self.slot[a * self.n + b];
        if k == NONE {
            self.make(shapes, a, b)
        } else {
            k as usize
        }
    }

    /// 第 t 张表的第 i 格
    #[inline]
    pub fn cell(&self, t: usize, i: i32) -> i32 {
        self.pages[t / PAGE][t % PAGE * self.wide + i as usize] as i32
    }

    #[inline]
    pub fn table(&self, t: usize) -> &[i16] {
        let from = t % PAGE * self.wide;
        &self.pages[t / PAGE][from..from + self.wide]
    }

    #[cold]
    fn make(&mut self, shapes: &[Shape], a: usize, b: usize) -> usize {
        let mut t = vec![FREE as i16; self.wide];
        self.by_layers(&mut t, &shapes[a], &shapes[b]);
        self.by_spacing(&mut t, &shapes[a], &shapes[b]);
        for &v in &t {
            self.most = self.most.max(v as i32);
        }
        let k = self.made;
        self.made += 1;
        if k.is_multiple_of(PAGE) {
            self.pages.push(Vec::with_capacity(PAGE * self.wide));
        }
        self.pages[k / PAGE].extend_from_slice(&t);
        self.slot[a * self.n + b] = k as u32;
        k
    }

    fn by_layers(&mut self, t: &mut [i16], a: &Shape, b: &Shape) {
        let h = self.h;
        let from = (-h).max(-(h - a.h)).max(-b.h - 3);
        let to = h.min(h - b.h).min(a.h + 3);
        let (at, bt, ad, bd) = (a.has_tall, b.has_tall, a.has_disc, b.has_disc);
        let layers = 3 + 2 * (1 + (ad && bt) as i32 + (at && bd) as i32 + (ad && bd) as i32);
        for d in from..=to {
            let rows = 0.max(a.h.min(b.h + d) - 0.max(d));
            self.work += ((rows * layers) as f64 * 0.5).ceil();
            let mut m = -10_000_000;
            m = widest(&a.belt.hi, &b.belt.lo, d, FIX, m);
            m = widest(&a.belt.hi, &b.near.lo, d - NEAR_PAD, 0, m);
            m = widest(&a.near.hi, &b.belt.lo, d + NEAR_PAD, 0, m);
            m = widest(&a.body.hi, &b.body.lo, 2 * d, 0, m);
            if ad && bt {
                m = widest(&a.disc.hi, &b.tall.lo, 2 * d, 0, m);
            }
            if at && bd {
                m = widest(&a.tall.hi, &b.disc.lo, 2 * d, 0, m);
            }
            if ad && bd {
                m = widest(&a.disc.hi, &b.disc.lo, 2 * d, 0, m);
            }
            if m > -1_000_000 {
                t[(d + h) as usize] = (m as f64 / FIX as f64 - 0.02).ceil() as i32 as i16;
            }
        }
    }

    fn by_spacing(&self, t: &mut [i16], v: &Shape, w: &Shape) {
        let h = self.h;
        let mut pair = |px: f64, py: f64, qx: f64, qy: f64, step: &[i32]| {
            let (dx, dy) = (px - qx, py - qy);
            let n = step.len() as i32;
            for u in 1 - n..n {
                let gap = step[u.unsigned_abs() as usize];
                let d = u as f64 + dy;
                if gap == 0 || d < -h as f64 || d > h as f64 || d.fract() != 0.0 {
                    continue; // JS 里带小数的下标写不进整数数组
                }
                let at = (d as i32 + h) as usize;
                if dx + gap as f64 > t[at] as f64 {
                    t[at] = (dx + gap as f64) as i32 as i16;
                }
            }
        };
        let sub = |id: i32| (id == SUBSTATION) as usize;
        for &(sx, sy) in &v.stations {
            for &(zx, zy) in &w.stations {
                pair(sx, sy, zx, zy, &self.steps.station);
            }
            for &(id, qx, qy) in &w.power {
                if id == SUBSTATION {
                    pair(sx, sy, qx, qy, &self.steps.ring);
                }
            }
        }
        for &(id, px, py) in &v.power {
            for &(jd, qx, qy) in &w.power {
                pair(px, py, qx, qy, &self.steps.power[sub(id)][sub(jd)]);
            }
            if id == SUBSTATION {
                for &(zx, zy) in &w.stations {
                    pair(px, py, zx, zy, &self.steps.ring);
                }
            }
        }
    }
}

/// 右边那块高 d 行时，各行里（左边那块的右沿 − 右边那块的左沿 + add）最大的，和 m 取大
#[inline]
fn widest(right: &[i32], left: &[i32], d: i32, add: i32, mut m: i32) -> i32 {
    let to = (right.len() as i32).min(left.len() as i32 + d);
    let from = d.max(0);
    if from >= to {
        return m;
    }
    let (r, l) = (
        &right[from as usize..to as usize],
        &left[(from - d) as usize..(to - d) as usize],
    );
    for (a, b) in r.iter().zip(l) {
        m = m.max(a.wrapping_sub(*b).wrapping_add(add));
    }
    m
}
