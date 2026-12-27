//! 走通、打磨好以后，一组组喷涂机、一台台自动集装机拆下来，放回最省带子的地方（JS 没有这个）。
//!
//! 走线以前它们照原来的位置放，货带和增产剂带再绕着去凑它，绕的比走的还多。这里反过来：别的都不动，拆下一组，
//! 它要接的几头在哪都知道，放哪儿、朝哪边总路程最短就放哪儿。远近先数步数估（绕开建筑和现在的带子），从估得最近的试起，真走一遍算准；
//! 剩下的估出来都不比手上的省就停。
mod share;

use std::collections::VecDeque;

use crate::build::{ends, Coat, End, Net, Pile, Site};
use crate::coaters::{claimed, facing, piled, turned, Look, Spots, FLOWS};
use crate::model::{Group, Model, Odd, Part, Res};
use crate::route::SLOPE_COST;
use crate::vertical::Vert;
use crate::Kit;

/// 一组最多真走几处；全部的组最多过几遍；至少省这么多才换
const TRIES: usize = 6;
const SWEEPS: usize = 3;
const WORTH: f64 = 0.5;
/// 一条带连着喂的几组，一次最多倒着走、挪过这么长的一截
const SPAN: usize = 16;
/// 地方被别的带子占着的，最多让几条让开重走
const KICK: usize = 3;
const FAR: u16 = u16::MAX;

/// 拆下来的：第几组喷涂机，还是第几台集装机
#[derive(Clone, Copy)]
enum It<'a> {
    Group(usize, &'a Group),
    Piler(usize),
}

/// 一条线：第几条，固定的那头离每格几步、在几层；它在这组的第几台、是货带进、货带出、增产剂进、增产剂出
struct Leg {
    net: usize,
    far: Vec<[u16; 8]>,
    ks: Vec<i32>,
    part: Part,
    out: bool,
}
impl Leg {
    /// 喷涂机骑在 k 上时，这条线在几层：增产剂带高 2 层
    fn level(&self, k: i32) -> i32 {
        k + if matches!(self.part, Part::Feeds(_)) { 2 } else { 0 }
    }
    /// 骑在 k 上时，两头差几层，爬坡至少多少钱
    fn tilt(&self, k: i32) -> f64 {
        let k = self.level(k);
        self.ks.iter().map(|q| (q - k).abs()).min().unwrap_or(0) as f64 * SLOPE_COST
    }
}

/// 放在哪：第一台的格、骑在哪层、增产剂带反着走、转几个 90°（集装机：流向是第几种）
#[derive(Clone, Copy, PartialEq)]
struct Put {
    x: i32,
    y: i32,
    k: i32,
    flip: bool,
    turn: usize,
}

struct Job<'a> {
    kit: &'a mut Kit,
    p: &'a Model,
    v: &'a Vert,
    site: &'a mut Site,
    nets: &'a mut [Net],
    spots: Spots,
    /// 每格每层被几台喷涂机、集装机占着
    held: Vec<u8>,
    /// 每条带经过的，先后可能改过；挨着的两样之间是第几条线
    chains: Vec<Vec<Part>>,
    ids: Vec<Vec<usize>>,
    /// 改过先后没有
    moved: bool,
}
/// 换过地方没有；改过先后的话，每条带现在经过的，还有它们之间从头数下来各是第几条线
pub struct Mended {
    pub any: bool,
    pub chains: Option<(Vec<Vec<Part>>, Vec<usize>)>,
}

/// 给每组喷涂机、每台集装机重找地方，增产剂带重排先喂哪组后喂哪组；nets、site、路线跟着改。swap：几条增产剂带的换不换着喂
pub fn mend(kit: &mut Kit, p: &Model, v: &Vert, site: &mut Site, nets: &mut [Net], swap: bool) -> Res<Mended> {
    let b = &*p.base;
    if b.groups.is_empty() && b.pilers.is_empty() {
        return Ok(Mended { any: false, chains: None });
    }
    let mut held = vec![0; (site.w * site.h * 8) as usize];
    let taken = site.coats.iter().flat_map(|&c| claimed(c)).chain(site.piles.iter().flat_map(|&q| piled(b.over, q)));
    taken.filter(|c| site.inside(c.0, c.1)).for_each(|c| held[slot(site, c)] += 1);
    let mut nos = 0..;
    let ids = b.chains.iter().map(|c| nos.by_ref().take(c.len().saturating_sub(1)).collect()).collect();
    let mut j = Job { kit, p, v, site, nets, spots: Spots::new(b), held, chains: b.chains.clone(), ids, moved: false };
    let mut any = false;
    let mut todo = vec![true; b.groups.len() + b.pilers.len()]; // 先排各组喷涂机，再排各台集装机。自己没动过、接着的几组也没动过的，不用再看
    let classes = b.mix.iter().flatten().max().map_or(0, |m| m + 1);
    'all: for turn in 0..SWEEPS {
        // 头一遍把喷涂机各放好了再换着喂
        for m in (0..classes).filter(|_| swap && turn > 0) {
            if j.kit.late() {
                break 'all;
            }
            for g in j.share(m)? {
                any = true;
                todo[g] = true;
            }
        }
        for c in 0..j.chains.len() {
            if j.kit.late() {
                break 'all;
            }
            for g in j.reorder(c)? {
                any = true;
                todo[g] = true;
            }
        }
        for i in 0..todo.len() {
            if j.kit.late() {
                break 'all;
            }
            let it = b.groups.get(i).map_or_else(|| It::Piler(i - b.groups.len()), |g| It::Group(i, g));
            if std::mem::take(&mut todo[i]) && j.again(it)? {
                any = true;
                j.beside(i).for_each(|i| todo[i] = true);
            }
        }
    }
    let Job { chains, ids, moved, .. } = j;
    Ok(Mended { any, chains: moved.then(|| (chains, ids.concat())) })
}

fn slot(s: &Site, (x, y, k): (i32, i32, i32)) -> usize {
    ((k * s.h + y) * s.w + x) as usize
}

impl Job<'_> {
    /// 拆下来重放一回，换了地方没有
    fn again(&mut self, it: It) -> Res<bool> {
        let Some(mut legs) = self.legs(it) else { return Ok(false) };
        let was = self.now(it);
        let mut old = Vec::with_capacity(legs.len());
        let mut most = -WORTH;
        for l in &legs {
            let (path, cost) = self.kit.router.lift(l.net);
            most += cost;
            old.push(path);
        }
        self.lift(it);
        let open = self.kit.router.opens();
        for l in &mut legs {
            let from = if l.out { &self.nets[l.net].dst } else { &self.nets[l.net].src };
            l.far = self.kit.router.reach(&open, from.iter().map(|e| (e.x, e.y, e.k)), most);
            l.ks = from.iter().map(|e| e.k).collect();
        }
        let mut best = None;
        let mut tries = 0;
        for (least, to) in self.near(it, &legs, most) {
            if least >= most || tries >= TRIES {
                break;
            }
            if to == was {
                continue;
            }
            let Some(kick) = self.fits(it, to) else { continue };
            tries += 1;
            let mut limit = most;
            let away: Vec<_> = kick.iter().map(|&n| self.kit.router.lift(n)).collect();
            limit += away.iter().map(|a| a.1).sum::<f64>();
            self.place(it, to);
            for l in &legs {
                self.point(l)?;
            }
            let all: Vec<usize> = legs.iter().map(|l| l.net).chain(kick.iter().copied()).collect();
            // 还没走的先照估的算，已经不省了就不走了
            let mut rest: Vec<f64> = legs.iter().map(|l| self.least(it, l, to)).chain(away.iter().map(|_| 0.0)).collect();
            let mut sum = 0.0;
            let mut done = 0;
            for (q, &n) in all.iter().enumerate() {
                rest[q] = 0.0;
                let Some(c) = self.kit.router.seek(n, limit - sum - rest.iter().sum::<f64>()) else { break };
                sum += c;
                done += 1;
                if sum + rest.iter().sum::<f64>() >= limit {
                    break;
                }
            }
            let ok = done == all.len() && sum < limit;
            let paths: Vec<_> = all[..done].iter().map(|&n| self.kit.router.lift(n).0).collect();
            for (&n, a) in kick.iter().zip(away) {
                self.kit.router.lay(n, a.0);
            }
            if ok {
                most -= limit - sum;
                best = Some((to, all, paths));
            }
            self.lift(it);
        }
        let better = best.is_some();
        if better {
            // 换走了：原来占的格空出来，旁边的线打磨时再看
            for (l, path) in legs.iter().zip(&old) {
                self.kit.router.left(l.net, path);
            }
            let at: Vec<(i32, i32)> = match it {
                It::Group(_, g) => members(g, was).map(|(x, y, _)| (x, y)).collect(),
                It::Piler(_) => vec![(was.x, was.y)],
            };
            self.kit.router.cleared(at.into_iter().flat_map(|(x, y)| (0..9).map(move |n| (x + n % 3 - 1, y + n / 3 - 1))));
        }
        let (to, all, paths) = best.unwrap_or_else(|| (was, legs.iter().map(|l| l.net).collect(), old));
        for &n in &all[legs.len()..] {
            let path = self.kit.router.lift(n).0;
            self.kit.router.left(n, &path);
        }
        self.place(it, to);
        for l in &legs {
            self.point(l)?;
        }
        for (n, path) in all.into_iter().zip(paths) {
            self.kit.router.lay(n, path);
        }
        Ok(better)
    }

    /// 第 c 条带上连着喂的几组，换个先后、换个方向走更短就换。换过的是哪几组
    fn reorder(&mut self, c: usize) -> Res<Vec<usize>> {
        let feeds = |p: &Part| matches!(p, Part::Feeds(_));
        let chain = &self.chains[c];
        let Some(a) = chain.iter().position(feeds) else { return Ok(Vec::new()) };
        let z = a + chain[a..].iter().take_while(|p| feeds(p)).count();
        if z - a < 2 {
            return Ok(Vec::new());
        }
        let ids: Vec<usize> = chain[a..z].iter().map(|p| if let Part::Feeds(g) = p { *g } else { 0 }).collect();
        // 每组增产剂带的两头：外面的头一格、走在哪层、从那儿到每格几步
        let walls = self.site.walls();
        let mut two = Vec::with_capacity(ids.len());
        for &g in &ids {
            let (now, group) = (self.now(It::Group(g, &self.p.base.groups[g])), &self.p.base.groups[g]);
            let side = |flip| {
                let (dx, dy) = door(group, Put { flip, ..now }, Part::Feeds(g), false);
                (now.x + dx, now.y + dy)
            };
            two.push(([side(false), side(true)], now.k + 2, now.flip));
        }
        let (w, h) = (self.site.w, self.site.h);
        let far: Vec<[Vec<u16>; 2]> = two.iter().map(|t| t.0.map(|(x, y)| if self.site.inside(x, y) { flood(w, h, &walls, [(x, y)].into_iter()) } else { vec![FAR; (w * h) as usize] })).collect();
        let ends_of = |ends: &[End]| (flood(w, h, &walls, ends.iter().map(|e| (e.x, e.y))), ends.iter().map(|e| e.k).collect::<Vec<_>>());
        let head = (a > 0).then(|| ends_of(&self.nets[self.ids[c][a - 1]].src));
        let tail = (z < chain.len()).then(|| ends_of(&self.nets[self.ids[c][z - 1]].dst));
        let cell = |(x, y): (i32, i32)| if x >= 0 && y >= 0 && x < w && y < h { (y * w + x) as usize } else { 0 };
        let steps = |far: &[u16], to: (i32, i32), up: i32| far[cell(to)] as f64 + up as f64 * SLOPE_COST;
        // 从第 s 组（反不反着）出来，走进第 t 组
        let hop = |(s, f): (usize, bool), (t, g): (usize, bool)| steps(&far[s][!f as usize], two[t].0[g as usize], (two[s].1 - two[t].1).abs());
        let outer = |e: &Option<(Vec<u16>, Vec<i32>)>, at: (i32, i32), k: i32| e.as_ref().map_or(0.0, |(far, ks)| steps(far, at, ks.iter().map(|q| (q - k).abs()).min().unwrap_or(0)));
        let cost = |l: &[(usize, bool)]| {
            let ((s, f), (t, g)) = (l[0], l[l.len() - 1]);
            outer(&head, two[s].0[f as usize], two[s].1) + l.windows(2).map(|w| hop(w[0], w[1])).sum::<f64>() + outer(&tail, two[t].0[!g as usize], two[t].1)
        };
        let was: Vec<(usize, bool)> = two.iter().enumerate().map(|(i, t)| (i, t.2)).collect();
        let mut now = was.clone();
        let (start, mut best) = (cost(&was), cost(&was));
        let n = now.len();
        loop {
            let mut to = None;
            for i in 0..n {
                for j in i..n.min(i + SPAN) {
                    // 一截倒过来走
                    let mut l = now.clone();
                    l[i..=j].reverse();
                    l[i..=j].iter_mut().for_each(|q| q.1 = !q.1);
                    // 一组挪到别处
                    let shift = |a: usize, b: usize, f: bool| {
                        let mut l = now.clone();
                        let (g, was) = l.remove(a);
                        l.insert(b, (g, was != f));
                        l
                    };
                    for l in std::iter::once(l).chain((i < j).then(|| [shift(i, j, false), shift(i, j, true), shift(j, i, false), shift(j, i, true)]).into_iter().flatten()) {
                        let c = cost(&l);
                        if c < best - 1e-6 {
                            best = c;
                            to = Some(l);
                        }
                    }
                }
            }
            match to {
                Some(l) => now = l,
                None => break,
            }
        }
        if best > start - WORTH {
            return Ok(Vec::new());
        }
        // 真走一遍
        let all: Vec<usize> = (a.max(1)..(z + 1).min(self.chains[c].len())).map(|j| self.ids[c][j - 1]).collect();
        let mut most = -WORTH;
        let mut old = Vec::with_capacity(all.len());
        for &i in &all {
            let (path, c) = self.kit.router.lift(i);
            most += c;
            old.push(path);
        }
        self.string(c, a, &ids, &now, &all)?;
        let mut sum = 0.0;
        let mut done = 0;
        for &i in &all {
            let Some(c) = self.kit.router.seek(i, most - sum) else { break };
            sum += c;
            done += 1;
            if sum >= most {
                break;
            }
        }
        if done == all.len() && sum < most {
            self.moved = true;
            for (&i, path) in all.iter().zip(&old) {
                self.kit.router.left(i, path);
            }
            return Ok(ids);
        }
        for &i in &all[..done] {
            self.kit.router.lift(i);
        }
        self.string(c, a, &ids, &was, &all)?;
        for (&i, path) in all.iter().zip(old) {
            self.kit.router.lay(i, path);
        }
        Ok(Vec::new())
    }
    /// 第 c 条带从第 a 样起照 l 的先后和方向喂，all 这几条线的两头跟着换
    fn string(&mut self, c: usize, a: usize, ids: &[usize], l: &[(usize, bool)], all: &[usize]) -> Res<()> {
        for (j, &(i, flip)) in l.iter().enumerate() {
            self.chains[c][a + j] = Part::Feeds(ids[i]);
            self.site.group_at[ids[i]].3 = flip;
        }
        for (j, &net) in (a.max(1)..).zip(all) {
            for (part, out) in [(self.chains[c][j - 1], true), (self.chains[c][j], false)] {
                if let Part::Feeds(_) = part {
                    self.point(&Leg { net, far: Vec::new(), ks: Vec::new(), part, out })?;
                }
            }
        }
        Ok(())
    }

    /// 放在 at，这条线至少多少钱
    fn least(&self, it: It, l: &Leg, at: Put) -> f64 {
        let (dx, dy) = it.door(at, l.part, l.out);
        self.kit.router.far(&l.far, at.x + dx, at.y + dy, l.level(at.k)) as f64 + l.tilt(at.k)
    }
    /// 带子上挨着这样东西的几样
    fn beside(&self, i: usize) -> impl Iterator<Item = usize> + '_ {
        let b = &*self.p.base;
        let group = |p: Part| match p {
            Part::Coat(c) => Some(b.group_of[c]),
            Part::Feeds(g) => Some(g),
            Part::Pile(q) => Some(b.groups.len() + q),
            _ => None,
        };
        self.chains.iter().flat_map(|c| c.windows(2)).filter_map(move |w| match (group(w[0]), group(w[1])) {
            (Some(a), Some(b)) if a == i => Some(b),
            (Some(a), Some(b)) if b == i => Some(a),
            _ => None,
        })
    }

    /// 现在放在哪
    fn now(&self, it: It) -> Put {
        let (i, g) = match it {
            It::Group(i, g) => (i, g),
            It::Piler(i) => {
                let Pile { x, y, d, .. } = self.site.piles[i];
                return Put { x, y, k: 0, flip: false, turn: facing(d) };
            }
        };
        let (x, y, k, flip) = self.site.group_at[i];
        let back = self.site.coats[g.members[0].id].back;
        Put { x, y, k, flip, turn: (0..4).find(|&n| turned(g.members[0].back, n) == back).unwrap_or(0) }
    }

    /// 这组接着的几条线。自己连着自己的不动，是 None
    fn legs(&self, it: It) -> Option<Vec<Leg>> {
        let b = &*self.p.base;
        let mine = |p: Part| match (p, it) {
            (Part::Coat(c), It::Group(i, _)) => b.group_of[c] == i,
            (Part::Feeds(g), It::Group(i, _)) => g == i,
            (Part::Pile(q), It::Piler(i)) => q == i,
            _ => false,
        };
        let mut out = Vec::new();
        for (chain, ids) in self.chains.iter().zip(&self.ids) {
            for (w, &net) in chain.windows(2).zip(ids) {
                let leg = |part, out| Leg { net, far: Vec::new(), ks: Vec::new(), part, out };
                match (mine(w[0]), mine(w[1])) {
                    (true, true) => return None,
                    (true, false) => out.push(leg(w[0], true)),
                    (false, true) => out.push(leg(w[1], false)),
                    _ => (),
                }
            }
        }
        out.sort_by_key(|l| matches!(l.part, Part::Feeds(_))); // 货带先走
        Some(out)
    }

    /// 拆下来：占的格让出来
    fn lift(&mut self, it: It) {
        match it {
            It::Group(_, g) => {
                for c in &g.members {
                    let at = self.site.coats[c.id];
                    self.site.set_arm(at.x, at.y, at.under);
                    claimed(at).for_each(|q| self.let_go(q));
                }
            }
            It::Piler(i) => {
                let at = self.site.piles[i];
                self.site.set_arm(at.x, at.y, at.under);
                piled(self.p.base.over, at).for_each(|q| self.let_go(q));
            }
        }
    }
    fn let_go(&mut self, q: (i32, i32, i32)) {
        if !self.site.inside(q.0, q.1) {
            return;
        }
        let n = slot(self.site, q);
        self.held[n] -= 1;
        // 手臂路过的格半层本来就不许走
        if self.held[n] == 0 && !(q.2 == 1 && self.site.low(q.0, q.1)) {
            self.wall(q, false);
        }
    }
    fn hold(&mut self, q: (i32, i32, i32)) {
        if self.site.inside(q.0, q.1) {
            let n = slot(self.site, q);
            self.held[n] += 1;
            self.wall(q, true);
        }
    }
    fn wall(&mut self, q: (i32, i32, i32), on: bool) {
        if q.2 < self.site.levels {
            self.site.put(q.0, q.1, q.2, on as u8);
            self.kit.router.wall(slot(self.site, q), on);
        }
    }

    /// 放下：占上，写进 site
    fn place(&mut self, it: It, at: Put) {
        let (i, g) = match it {
            It::Group(i, g) => (i, g),
            It::Piler(i) => {
                let q = Pile { x: at.x, y: at.y, d: FLOWS[at.turn], under: self.site.arm(at.x, at.y) };
                self.site.piles[i] = q;
                piled(self.p.base.over, q).for_each(|q| self.hold(q));
                self.site.set_arm(at.x, at.y, 1);
                return;
            }
        };
        self.site.group_at[i] = (at.x, at.y, at.k, at.flip);
        for (x, y, m) in members(g, at) {
            let c = Coat { x, y, k: at.k, back: turned(g.members[m].back, at.turn), under: self.site.arm(x, y) };
            self.site.coats[g.members[m].id] = c;
            claimed(c).for_each(|q| self.hold(q));
            self.site.set_arm(x, y, 1);
        }
    }

    /// 线的这头换到现在放的地方
    fn point(&mut self, l: &Leg) -> Res<()> {
        let to = ends(self.p, self.v, self.site, l.part, l.out)?;
        let [e] = to[..] else { return Err(Odd) };
        self.kit.router.move_end(l.net, l.out, e.row(self.site)).ok_or(Odd)?;
        if l.out {
            self.nets[l.net].src = to;
        } else {
            self.nets[l.net].dst = to;
        }
        Ok(())
    }

    /// 放不放得下（建筑、手臂、别的喷涂机），放得下的话要让开哪几条带子
    fn fits(&mut self, it: It, at: Put) -> Option<Vec<usize>> {
        let (i, g) = match it {
            It::Group(i, g) => (i, g),
            It::Piler(_) => {
                let look = &mut Look { p: self.p, v: self.v, hits: &mut self.kit.hits, around: &[], spots: &self.spots, strict: true };
                if !look.piler_sits(self.site, at.x, at.y, FLOWS[at.turn]) {
                    return None;
                }
                let cells = piled(self.p.base.over, Pile { x: at.x, y: at.y, d: FLOWS[at.turn], under: 0 });
                return self.crossed(cells);
            }
        };
        let last = self.chains.iter().any(|c| matches!(c.last(), Some(&Part::Feeds(q)) if q == i));
        let look = &mut Look { p: self.p, v: self.v, hits: &mut self.kit.hits, around: &[], spots: &self.spots, strict: true };
        if !look.sits(self.site, g, at.x, at.y, at.k, at.flip, at.turn, last) {
            return None;
        }
        self.crossed(members(g, at).flat_map(|(x, y, c)| claimed(Coat { x, y, k: at.k, back: turned(g.members[c].back, at.turn), under: 0 })))
    }
    /// 这几格上现在走着哪几条带子，太多就算了
    fn crossed(&mut self, cells: impl Iterator<Item = (i32, i32, i32)>) -> Option<Vec<usize>> {
        let site = &*self.site;
        self.kit.router.over(cells.filter(|q| site.inside(q.0, q.1) && q.2 < site.levels).map(|q| slot(site, q)), KICK)
    }

    /// 估出来不到 most 的几处，近的在前
    fn near(&self, it: It, legs: &[Leg], most: f64) -> Vec<(f64, Put)> {
        let s = &*self.site;
        let levels = s.levels;
        let mut out = Vec::new();
        let (turns, flips, ks): (&[usize], &[bool], &[i32]) = match it {
            It::Group(_, g) => (if g.members.len() == 1 { &[0, 1, 2, 3] } else { &[0, 2] }, &[false, true], &[0, 2]),
            It::Piler(_) => (&[0, 1, 2, 3], &[false], &[0]),
        };
        for &turn in turns {
            for &flip in flips {
                // 每条线的那头在第一台的哪边：线的头一步踩哪格
                let at = Put { x: 0, y: 0, k: 0, flip, turn };
                let spots: Vec<(&Leg, (i32, i32))> = legs.iter().map(|l| (l, it.door(at, l.part, l.out))).collect();
                for &k in ks {
                    if matches!(it, It::Group(..)) && k + 2 >= levels {
                        continue;
                    }
                    let tilt: f64 = legs.iter().map(|l| l.tilt(k)).sum();
                    for y in 0..s.h {
                        'x: for x in 0..s.w {
                            let mut sum = tilt;
                            for (l, d) in &spots {
                                let (x, y) = (x + d.0, y + d.1);
                                if !s.inside(x, y) {
                                    continue 'x;
                                }
                                let far = self.kit.router.far(&l.far, x, y, l.level(k));
                                if far == FAR {
                                    continue 'x;
                                }
                                sum += far as f64;
                            }
                            if sum < most {
                                out.push((sum, Put { x, y, k, ..at }));
                            }
                        }
                    }
                }
            }
        }
        out.sort_by(|a, b| a.0.total_cmp(&b.0));
        out
    }
}

impl It<'_> {
    /// 第一台在 (0, 0) 时，接这样东西的线在外面的头一格
    fn door(self, at: Put, part: Part, out: bool) -> (i32, i32) {
        match self {
            It::Group(_, g) => door(g, at, part, out),
            It::Piler(_) => {
                let (d, n) = (FLOWS[at.turn], if out { 2 } else { -2 });
                (n * d.0, n * d.1)
            }
        }
    }
}

/// 每台放在哪：(x, y, 第几台)
fn members(g: &Group, at: Put) -> impl Iterator<Item = (i32, i32, usize)> + '_ {
    let m0 = &g.members[0];
    g.members.iter().enumerate().map(move |(i, c)| {
        let (dx, dy) = turned((c.x - m0.x, c.y - m0.y), at.turn);
        (at.x + dx, at.y + dy, i)
    })
}

/// 第一台在 (0, 0) 时，接这样东西的线在外面的头一格
fn door(g: &Group, at: Put, part: Part, out: bool) -> (i32, i32) {
    let m0 = &g.members[0];
    let (bx, by) = turned(m0.back, at.turn);
    match part {
        Part::Coat(id) => {
            let c = g.members.iter().find(|c| c.id == id).unwrap_or(m0);
            let (x, y) = turned((c.x - m0.x, c.y - m0.y), at.turn);
            let n = if out { -2 } else { 2 };
            (x + n * bx, y + n * by)
        }
        _ => {
            let z = &g.members[g.members.len() - 1];
            let (zx, zy) = turned((z.x - m0.x, z.y - m0.y), at.turn);
            let (dx, dy) = turned(g.dir, at.turn);
            // 照着走时从头一台那边进、末一台那边出；反着走就换过来
            if out == at.flip { (bx - dx, by - dy) } else { (zx + bx + dx, zy + by + dy) }
        }
    }
}

/// 从这几处走到每格至少几步：只当建筑挡着
fn flood(w: i32, h: i32, walls: &[bool], from: impl Iterator<Item = (i32, i32)>) -> Vec<u16> {
    let mut far = vec![FAR; (w * h) as usize];
    let mut todo = VecDeque::new();
    for (x, y) in from {
        let n = (y * w + x) as usize;
        if far[n] == FAR {
            far[n] = 0;
            todo.push_back((x, y));
        }
    }
    while let Some((x, y)) = todo.pop_front() {
        let d = far[(y * w + x) as usize] + 1;
        for (x, y) in [(x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)] {
            if x < 0 || y < 0 || x >= w || y >= h {
                continue;
            }
            let n = (y * w + x) as usize;
            if far[n] == FAR && !walls[n] {
                far[n] = d;
                todo.push_back((x, y));
            }
        }
    }
    far
}
