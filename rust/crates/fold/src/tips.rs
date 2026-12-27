//! 走通以后收带子的死头（JS 没有这个）：一条带头一格就有分拣器放、末一格就有分拣器取的，最外那台工厂的分拣器换到靠里的口，带子就短一两格。
//!
//! 口被同一台的另一根占着，就让那根换个口。规矩照落列的（seat.rs）：同一段上先后不变，同一侧不同列，上下两边伸到一起的隔开；
//! 手臂路过的格上不能有半层带、喷涂机、供电。换不成就不动。
use crate::build::{ends_at, Run, Site};
use crate::coaters::claimed;
use crate::model::{Model, Part};
use crate::vertical::Vert;
use crate::Kit;

struct Job<'a> {
    kit: &'a mut Kit,
    p: &'a Model,
    v: &'a Vert,
    site: &'a mut Site,
    /// 每根分拣器在哪段
    seg: Vec<usize>,
}

/// 每条带的死头往里收，site 和路线图里的墙跟着改
pub fn tips(kit: &mut Kit, p: &Model, v: &Vert, site: &mut Site) {
    let b = &*p.base;
    let mut seg = vec![0; b.sorters.len()];
    for (i, s) in b.segs.iter().enumerate() {
        seg[s.sorters()].fill(i);
    }
    let mut j = Job { kit, p, v, site, seg };
    for parts in &b.chains {
        if let Some(&Part::Seg(id)) = parts.first() {
            let way = j.site.runs[id].dir;
            while j.pull(id, way) {}
        }
        if let Some(&Part::Seg(id)) = parts.last() {
            let way = -j.site.runs[id].dir;
            while j.pull(id, way) {}
        }
    }
}

impl Job<'_> {
    /// 第 id 段的一头往 way 那边（1 右 -1 左）收。收了没有
    fn pull(&mut self, id: usize, way: i32) -> bool {
        let Run { a, b, .. } = self.site.runs[id];
        let tip = if way > 0 { a } else { b };
        let Some(t) = self.p.base.segs[id].sorters().find(|&t| self.site.cols[t] == tip) else { return false };
        let mut to: Vec<i32> = self.slots(t).filter(|&c| (c - tip) * way > 0 && c >= a && c <= b).collect();
        to.sort_by_key(|c| -c * way);
        for c in to {
            if !self.orderly(t, c) {
                continue;
            }
            let foes: Vec<usize> = self.foes(t, c).take(2).collect();
            let done = match foes[..] {
                [] => self.alone(t, c),
                [u] => self.swap(t, c, u),
                _ => false,
            };
            if done {
                self.cut(id, way);
                return true;
            }
        }
        false
    }

    /// t 换到第 c 列，没有挡着的分拣器
    fn alone(&mut self, t: usize, c: i32) -> bool {
        self.lift(t);
        let ok = self.clear(t, c);
        if ok {
            self.site.cols[t] = c;
        }
        self.lower(t);
        ok
    }

    /// t 要去第 c 列，挡着的只有 u：u 换到自己那段够得着的别的口
    fn swap(&mut self, t: usize, c: i32, u: usize) -> bool {
        let Run { a, b, .. } = self.site.runs[self.seg[u]];
        let old = self.site.cols[u];
        let mut to: Vec<i32> = self.slots(u).filter(|&x| x != old && x >= a && x <= b && self.orderly(u, x)).collect();
        to.sort_by_key(|x| (x - old).abs());
        if to.is_empty() {
            return false;
        }
        self.lift(t);
        self.lift(u);
        let was = std::mem::replace(&mut self.site.cols[t], c);
        let free = self.clear(t, c);
        let x = to.into_iter().find(|&x| free && self.clear(u, x) && self.foes(u, x).next().is_none());
        match x {
            Some(x) => self.site.cols[u] = x,
            None => self.site.cols[t] = was,
        }
        self.lower(t);
        self.lower(u);
        x.is_some()
    }

    /// 第 t 根分拣器能用的口各在第几列
    fn slots(&self, t: usize) -> impl Iterator<Item = i32> + '_ {
        let s = &self.p.base.sorters[t];
        let cx = self.p.cx[s.machine];
        self.kit.seats.slots(s.way()).map(move |(k, _)| cx + k as i32)
    }

    /// 同一段上的先后不变
    fn orderly(&self, t: usize, c: i32) -> bool {
        let now = self.site.cols[t];
        self.p.base.segs[self.seg[t]].sorters().filter(|&u| u != t).all(|u| {
            let x = self.site.cols[u];
            x != c && (x < now) == (x < c)
        })
    }

    /// 第 t 根落在第 c 列时，和别的段上的哪几根碰
    fn foes(&self, t: usize, c: i32) -> impl Iterator<Item = usize> + '_ {
        let b = &*self.p.base;
        let (id, s) = (self.seg[t], &b.sorters[t]);
        let y = self.site.runs[id].y;
        let at = move |t: usize, c: i32| {
            let cx = self.p.cx[b.sorters[t].machine];
            let off = self.kit.seats.slots(b.sorters[t].way()).find(|q| cx + q.0 as i32 == c).map_or(0.0, |q| q.1);
            (cx as f64, off)
        };
        let me = at(t, c);
        b.lanes[b.segs[id].channel].iter().filter(move |&&q| q != id).flat_map(|&q| b.segs[q].sorters()).filter(move |&u| {
            let (o, x) = (&b.sorters[u], self.site.cols[u]);
            if o.top == s.top {
                return x == c;
            }
            let y2 = self.site.runs[self.seg[u]].y;
            let apart = if s.top { y < y2 } else { y2 < y }; // 一个从下面、一个从上面，中间隔着行，伸不到一起
            !apart && (x == c || (x - c).abs() == 1 && self.kit.seats.close(me, at(u, x)))
        })
    }

    /// 手臂从工厂边到带子路过的几格
    fn arm(&self, t: usize) -> std::ops::RangeInclusive<i32> {
        ends_at(self.p, self.v, self.site.runs[self.seg[t]].y, self.p.base.segs[self.seg[t]].channel, t)
    }

    /// 第 t 根落在第 c 列，路过的格上没有碍事的
    fn clear(&self, t: usize, c: i32) -> bool {
        let site = &*self.site;
        let Run { y, k, .. } = site.runs[self.seg[t]];
        let over = |y: i32| site.coats.iter().any(|&q| claimed(q).any(|q| (q.0, q.1) == (c, y)));
        !(k > 0 && over(y)) && self.arm(t).all(|y| site.inside(c, y) && site.levels > 1 && !site.blocked(c, y, 1) && !over(y) && self.kit.router.idle(site.slot(c, y, 1)))
    }

    /// 第 t 根的手臂收起来、伸出去
    fn lift(&mut self, t: usize) {
        self.reach(t, 0);
    }
    fn lower(&mut self, t: usize) {
        let k = self.site.runs[self.seg[t]].k;
        self.reach(t, if k > 0 { 2 } else { 1 });
    }
    fn reach(&mut self, t: usize, mark: u8) {
        let (x, y) = (self.site.cols[t], self.site.runs[self.seg[t]].y);
        // 架高的喷涂机底下那格：记在它名下，打磨时把它拆走才还得回来
        match self.site.coats.iter_mut().find(|q| (q.x, q.y) == (x, y)) {
            Some(q) => q.under = mark,
            None => self.site.set_arm(x, y, mark),
        }
        for y in self.arm(t) {
            self.site.set_arm(x, y, mark);
            self.low(x, y, mark > 0);
        }
    }
    /// 半层的一格挡上、让开。喷涂机占着的照旧挡着
    fn low(&mut self, x: i32, y: i32, on: bool) {
        self.site.set_low(x, y, on);
        if on || !self.site.coats.iter().any(|&q| claimed(q).any(|q| q == (x, y, 1))) {
            self.site.put(x, y, 1, on as u8);
            self.kit.router.wall(self.site.slot(x, y, 1), on);
        }
    }

    /// 第 id 段收到最外那根分拣器为止，空出来的格让给别的带子
    fn cut(&mut self, id: usize, way: i32) {
        let Run { y, k, a, b, .. } = self.site.runs[id];
        let cols = self.p.base.segs[id].sorters().map(|t| self.site.cols[t]);
        let (from, to) = if way > 0 { (a, cols.min().unwrap_or(a)) } else { (b, cols.max().unwrap_or(b)) };
        let mut x = from;
        while x != to {
            self.site.put(x, y, k, 0);
            self.kit.router.wall(self.site.slot(x, y, k), false);
            if k == 1 {
                self.site.set_low(x, y, false);
                self.site.set_half(x, y, false);
            }
            x += way;
        }
        let r = &mut self.site.runs[id];
        *(if way > 0 { &mut r.a } else { &mut r.b }) = to;
    }
}
