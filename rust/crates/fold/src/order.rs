//! 走线以前先理一理每条带：只放料或只取料的段，往左走还是往右走、挨着的几段先走哪段，都不影响产量，挑带子最短的（JS 没有这个）。
//!
//! 平铺的图里这两样常常不是最省的：比如上一段在右头走完，下一段却要从左头进，带子就得白跑一整排。只改先后和方向，别的一样不动；
//! 又放又取的段不动（料要先放后取）。远近照「竖着过一行工厂只能从它左边或者右边绕」估。
use std::rc::Rc;

use crate::model::{Base, Model, Part};

/// 挨着的同一类段多过这么多就不换先后，只挑方向
const MOST: usize = 7;
/// 至少省这么多格才改
const WORTH: i32 = 2;

type At = (i32, i32);

struct Map<'a> {
    p: &'a Model,
    /// 每行工厂：中心行、左边外一格、右边外一格
    rows: Vec<(i32, i32, i32)>,
}
impl Map<'_> {
    /// 从 a 到 b 大约几格
    fn far(&self, a: At, b: At) -> i32 {
        let (lo, hi) = if a.1 <= b.1 { (a, b) } else { (b, a) };
        // 走到这一行时在左边还是右边，各走了几格
        let mut now = [(lo.0, 0), (lo.0, 0)];
        for &(cy, l, r) in self.rows.iter().filter(|r| r.0 > lo.1 && r.0 < hi.1) {
            let _ = cy;
            now = [l, r].map(|x| (x, now.iter().map(|n| n.1 + (n.0 - x).abs()).min().unwrap_or(0)));
        }
        now.iter().map(|n| n.1 + (n.0 - hi.0).abs()).min().unwrap_or(0) + hi.1 - lo.1
    }
    /// 几处到几处，最近的一对
    fn near(&self, a: &[At], b: &[At]) -> i32 {
        a.iter().flat_map(|&a| b.iter().map(move |&b| (a, b))).map(|(a, b)| self.far(a, b)).min().unwrap_or(0)
    }
    /// 一样东西从哪进、从哪出。段照 dir 走
    fn ends(&self, part: Part, dir: i32) -> (Vec<At>, Vec<At>) {
        let (p, b) = (self.p, &*self.p.base);
        let both = |l: Vec<At>| (l.clone(), l);
        match part {
            Part::Seg(i) => {
                let (s, (l, r)) = (&b.segs[i], p.ab[i]);
                let (from, to) = if dir > 0 { (l, r) } else { (r, l) };
                (vec![(from, s.y)], vec![(to, s.y)])
            }
            Part::Station { st, .. } => {
                let (x, y) = (p.station_x[st], b.stations[st].y);
                both(vec![(x - 4, y), (x + 4, y), (x, y - 4), (x, y + 4)])
            }
            Part::Port { side, y, off, .. } => both(vec![(if side == 1 { p.w - 1 } else { 0 }, y + off)]),
            Part::Fan { fan, .. } => both(vec![(p.fan_x[fan], b.fans[fan])]),
            Part::Door { x, top, .. } => both(vec![(x, if top { b.h - 1 } else { 0 })]),
            Part::Pile(i) => both(vec![(p.piler_x[i], b.pilers[i].y)]),
            Part::Gap(i) => {
                let g = &b.gaps[i];
                let (y0, y1) = if g.up { (g.y0, g.y1) } else { (g.y1, g.y0) };
                (vec![(p.gap_x[i], y0)], vec![(p.gap_x[i], y1)])
            }
            Part::Coat(c) => {
                let g = b.group_of[c];
                let (m0, x0) = (&b.groups[g].members[0], p.group_x[g]);
                let c = b.groups[g].members.iter().find(|m| m.id == c).unwrap_or(m0);
                let (x, y) = (x0 + c.x - m0.x, c.y);
                (vec![(x + c.back.0, y + c.back.1)], vec![(x - c.back.0, y - c.back.1)])
            }
            Part::Feeds(g) => {
                let l = &b.groups[g].members;
                let (m0, z) = (&l[0], &l[l.len() - 1]);
                let at = |c: &crate::model::Coater| (p.group_x[g] + c.x - m0.x + c.back.0, c.y + c.back.1);
                (vec![at(m0)], vec![at(z)])
            }
        }
    }
}

/// 只放是 1，只取是 0，又放又取的是 None
fn kind(b: &Base, id: usize) -> Option<bool> {
    let l = &b.sorters[b.segs[id].sorters()];
    l.iter().all(|t| t.out == l[0].out).then_some(l[0].out)
}

/// 走到这儿时在哪、走了几格、一路怎么走的（段、方向）
#[derive(Clone)]
struct Way {
    at: Vec<At>,
    far: i32,
    took: Vec<(usize, i32)>,
}
fn step(m: &Map, from: &[Way], id: usize, dir: i32) -> Way {
    let (into, out) = m.ends(Part::Seg(id), dir);
    let (far, w) = from.iter().map(|w| (w.far + m.near(&w.at, &into), w)).min_by_key(|w| w.0).unwrap_or((0, &from[0]));
    let mut took = w.took.clone();
    took.push((id, dir));
    Way { at: out, far, took }
}

/// 每条带都理一理。返回理好的、大约少走几格；没有能省的返回 None
pub fn shorten(p: &Model) -> Option<(Model, i32)> {
    let b = &*p.base;
    let rows = (0..b.rows.len()).map(|r| (b.rows[r].cy, p.row_ends(r))).map(|(cy, (l, r))| (cy, l - 1, r + 1)).collect();
    let m = Map { p, rows };
    let mut new: Option<Base> = None;
    let mut less = 0;
    for (i, chain) in b.chains.iter().enumerate() {
        // 从每样东西走到下一样，一样样往后推；头一样哪儿都能起
        let none = Way { at: Vec::new(), far: 0, took: Vec::new() };
        let mut now = vec![none];
        let mut was = 0;
        let mut at: Vec<At> = Vec::new();
        let mut j = 0;
        while j < chain.len() {
            // 现在的走法
            let same = |k: usize| match chain[k] {
                Part::Seg(id) => kind(b, id),
                _ => None,
            };
            let mut z = j + 1;
            if let Some(way) = same(j) {
                while z < chain.len() && same(z) == Some(way) {
                    z += 1;
                }
            }
            for &part in &chain[j..z] {
                let dir = if let Part::Seg(id) = part { b.segs[id].dir } else { 0 };
                let (into, out) = m.ends(part, dir);
                was += m.near(&at, &into);
                at = out;
            }
            now = match (chain[j], same(j)) {
                (Part::Seg(_), Some(_)) => {
                    let ids: Vec<usize> = chain[j..z].iter().map(|q| if let Part::Seg(id) = q { *id } else { 0 }).collect();
                    block(&m, &now, &ids)
                }
                (part, _) => {
                    let dir = if let Part::Seg(id) = part { b.segs[id].dir } else { 0 };
                    let (into, out) = m.ends(part, dir);
                    now.iter().min_by_key(|w| w.far + m.near(&w.at, &into)).map(|w| Way { at: out, far: w.far + m.near(&w.at, &into), took: w.took.clone() }).into_iter().collect()
                }
            };
            j = z;
        }
        let Some(best) = now.into_iter().min_by_key(|w| w.far) else { continue };
        if best.far + WORTH > was {
            continue;
        }
        less += was - best.far;
        let new = new.get_or_insert_with(|| b.clone());
        let mut took = best.took.into_iter();
        for q in &mut new.chains[i] {
            if let Part::Seg(id) = q {
                if kind(b, *id).is_some() {
                    let Some((to, dir)) = took.next() else { return None };
                    *id = to;
                    new.segs[to].dir = dir;
                }
            }
        }
    }
    new.map(|b| (Model { base: Rc::new(b), ..p.clone() }, less))
}

/// 挨着的几段同一类的：先走哪段、每段往哪走都行，每种收尾各留最近的一种
fn block(m: &Map, from: &[Way], ids: &[usize]) -> Vec<Way> {
    let n = ids.len();
    if n > MOST {
        return ids.iter().fold(from.to_vec(), |now, &id| [1, -1].map(|dir| step(m, &now, id, dir)).to_vec());
    }
    // best[走过哪几段][最后一段、方向]
    let mut best: Vec<Vec<Way>> = vec![Vec::new(); 1 << n];
    best[0] = from.to_vec();
    for set in 0..(1usize << n) - 1 {
        let now = std::mem::take(&mut best[set]);
        if now.is_empty() {
            continue;
        }
        for (k, &id) in ids.iter().enumerate().filter(|(k, _)| set >> k & 1 == 0) {
            for dir in [1, -1] {
                best[set | 1 << k].push(step(m, &now, id, dir));
            }
        }
    }
    best.pop().unwrap_or_default()
}
