//! 几条增产剂带的喷涂机混在一起重新分：哪条带喂哪几组、先喂谁、每组朝哪边穿过去，挑总路程最短的。
//!
//! 走线以前是照平铺图分的，叠完、喷涂机挪过以后常常一条带喂了东边又绕回西边。这里先把这几条带全拿掉，量好每组的两头互相离几步，
//! 在纸上换到不能再短，再真走一遍；真走也短了才换。并空了的带不要了。
use super::*;

/// 一截最多连着挪几组；纸上最多换几遍
const PIECE: usize = 6;
const PASSES: usize = 8;
/// 走断了最多重来几回
const AGAIN: usize = 8;
/// 走不到的算这么远
const NO_WAY: f64 = 1e6;

/// 一条带喂的几组：第几组、反不反着走
type Route = Vec<(usize, bool)>;

/// 每组两头互相离多远、每条带的头离每组多远
struct Map {
    n: usize,
    /// 从第 s 组（反不反着）出来，走进第 t 组
    hop: Vec<f64>,
    head: Vec<Vec<f64>>,
    load: Vec<f64>,
    most: Vec<f64>,
    /// 空不得的带：从分流器出来的
    keep: Vec<bool>,
}
impl Map {
    fn hop(&self, (s, f): (usize, bool), (t, g): (usize, bool)) -> f64 {
        self.hop[(s * 2 + f as usize) * self.n * 2 + t * 2 + g as usize]
    }
    /// 从第 c 条带的 a 后面（没有就是带头）走进 b
    fn into(&self, c: usize, a: Option<&(usize, bool)>, b: Option<&(usize, bool)>) -> f64 {
        match (a, b) {
            (_, None) => 0.0,
            (Some(&a), Some(&b)) => self.hop(a, b),
            (None, Some(&(t, g))) => self.head[c][t * 2 + g as usize],
        }
    }
    fn cost(&self, c: usize, r: &Route) -> f64 {
        (0..r.len()).map(|i| self.into(c, i.checked_sub(1).map(|j| &r[j]), r.get(i))).sum()
    }
    fn total(&self, l: &[Route]) -> f64 {
        l.iter().enumerate().map(|(c, r)| self.cost(c, r)).sum()
    }
    fn load(&self, r: &[(usize, bool)]) -> f64 {
        r.iter().map(|q| self.load[q.0]).sum()
    }

    /// 换到不能再短
    fn better(&self, l: &mut [Route]) {
        for _ in 0..PASSES {
            let was = self.total(l);
            for a in 0..l.len() {
                self.pieces(l, a);
            }
            for a in 0..l.len() {
                for b in 0..a {
                    self.tails(l, a, b);
                }
            }
            if self.total(l) > was - 1e-6 {
                break;
            }
        }
    }
    /// 第 a 条带上连着的几组，挪到最省的地方去（可以倒过来），原地倒过来也算
    fn pieces(&self, l: &mut [Route], a: usize) {
        let mut i = 0;
        while i < l[a].len() {
            let mut best = (1e-6, None);
            for n in 1..=PIECE.min(l[a].len() - i) {
                let r = &l[a];
                let piece = &r[i..i + n];
                let (before, after) = (i.checked_sub(1).map(|j| &r[j]), r.get(i + n));
                let free = self.into(a, before, piece.first()) + self.into(a, piece.last(), after) - self.into(a, before, after);
                let (first, last) = (piece[0], piece[n - 1]);
                let turned = |q: (usize, bool)| (q.0, !q.1);
                let load = self.load(piece);
                for (b, to) in l.iter().enumerate() {
                    if b != a && (self.load(to) + load > self.most[b] || self.keep[a] && n == r.len()) {
                        continue;
                    }
                    for at in 0..=to.len() {
                        if b == a && at > i && at <= i + n {
                            continue;
                        }
                        let (mut p, mut q) = (at.checked_sub(1).map(|j| &to[j]), to.get(at));
                        if b == a && at == i {
                            (p, q) = (before, after); // 原地倒过来
                        }
                        let gap = self.into(b, p, q);
                        for rev in [false, true] {
                            let (x, y) = if rev { (turned(last), turned(first)) } else { (first, last) };
                            let less = free + gap - self.into(b, p, Some(&x)) - self.into(b, Some(&y), q);
                            if less > best.0 {
                                best = (less, Some((n, b, at, rev)));
                            }
                        }
                    }
                }
            }
            let (_, Some((n, b, at, rev))) = best else {
                i += 1;
                continue;
            };
            let mut piece: Route = l[a].drain(i..i + n).collect();
            if rev {
                piece.reverse();
                piece.iter_mut().for_each(|q| q.1 = !q.1);
            }
            let at = if b == a && at > i { at - n } else { at };
            l[b].splice(at..at, piece);
            if b == a {
                i += 1;
            }
        }
    }
    /// 两条带的后半截对换
    fn tails(&self, l: &mut [Route], a: usize, b: usize) {
        let mut best = (1e-6, None);
        let (r, s) = (&l[a], &l[b]);
        for i in 0..=r.len() {
            for j in 0..=s.len() {
                let (p, q) = (i.checked_sub(1).map(|k| &r[k]), j.checked_sub(1).map(|k| &s[k]));
                let less = self.into(a, p, r.get(i)) + self.into(b, q, s.get(j)) - self.into(a, p, s.get(j)) - self.into(b, q, r.get(i));
                if less <= best.0 || self.keep[a] && i + s.len() == j || self.keep[b] && j + r.len() == i {
                    continue;
                }
                if self.load(&r[..i]) + self.load(&s[j..]) <= self.most[a] && self.load(&s[..j]) + self.load(&r[i..]) <= self.most[b] {
                    best = (less, Some((i, j)));
                }
            }
        }
        if let Some((i, j)) = best.1 {
            let x = l[a].split_off(i);
            let y = l[b].split_off(j);
            l[a].extend(y);
            l[b].extend(x);
        }
    }
}

impl Job<'_> {
    /// 第 m 类增产剂带的喷涂机重新分，走起来更短就换。返回换了喂法的是哪几组
    pub(super) fn share(&mut self, m: usize) -> Res<Vec<usize>> {
        let b = &*self.p.base;
        let set: Vec<usize> = (0..self.chains.len()).filter(|&c| b.mix[c] == Some(m) && self.chains[c].len() > 1).collect();
        let feeds = |c: &usize| self.chains[*c][1..].iter().map(|p| if let Part::Feeds(g) = p { *g } else { usize::MAX }).collect::<Vec<_>>();
        let ids: Vec<usize> = set.iter().flat_map(feeds).collect();
        if ids.len() < 2 || ids.contains(&usize::MAX) {
            return Ok(Vec::new());
        }
        // 拿掉这几条带
        let all: Vec<usize> = set.iter().flat_map(|&c| self.ids[c].iter().copied()).collect();
        let mut most = -WORTH;
        let mut old = Vec::with_capacity(all.len());
        for &i in &all {
            let (path, c) = self.kit.router.lift(i);
            most += c;
            old.push(path);
        }
        let mut nos = 0..ids.len();
        let was: Vec<Route> = set.iter().map(|&c| nos.by_ref().take(self.chains[c].len() - 1).map(|i| (i, self.site.group_at[ids[i]].3)).collect()).collect();
        let map = self.map(&set, &ids, &was);
        let mut now = was.clone();
        map.better(&mut now);
        if map.total(&now) <= map.total(&was) - WORTH {
            let ends: Vec<_> = all.iter().map(|&i| (self.kit.router.tips(i), self.nets[i].src.clone(), self.nets[i].dst.clone())).collect();
            let (chains, nos) = (self.chains.clone(), self.ids.clone());
            let order = self.string_all(&set, &ids, &now, &all)?;
            let (order, sum) = self.lay_all(order, most);
            let done = order.len();
            if done == all.len() && sum < most {
                self.moved = true;
                for (&i, path) in all.iter().zip(&old) {
                    self.kit.router.left(i, path);
                }
                return Ok(ids);
            }
            for &i in &order {
                self.kit.router.lift(i);
            }
            for r in was.iter().flatten() {
                self.site.group_at[ids[r.0]].3 = r.1;
            }
            (self.chains, self.ids) = (chains, nos);
            for (&i, (tips, src, dst)) in all.iter().zip(ends) {
                self.kit.router.retip(i, tips);
                (self.nets[i].src, self.nets[i].dst) = (src, dst);
            }
        }
        for (&i, path) in all.iter().zip(old) {
            self.kit.router.lay(i, path);
        }
        Ok(Vec::new())
    }

    /// 照先后一条条走，各条的两头先给它留着。走断了的提到最前面重来。返回走好的是哪几条（没走全的是没走成）、一共多少钱
    fn lay_all(&mut self, mut order: Vec<usize>, most: f64) -> (Vec<usize>, f64) {
        let mut left = AGAIN;
        loop {
            for &i in &order {
                self.hold_ends(i, true);
            }
            let mut sum = 0.0;
            let mut done = 0;
            for &i in &order {
                self.hold_ends(i, false);
                let Some(c) = self.kit.router.seek(i, most - sum) else { break };
                sum += c;
                done += 1;
                if sum >= most {
                    break;
                }
            }
            for &i in order.iter().skip(done) {
                self.hold_ends(i, false);
            }
            left -= 1;
            if done == order.len() || done == 0 || left == 0 || sum >= most || self.kit.late() {
                order.truncate(done);
                return (order, sum);
            }
            for &i in &order[..done] {
                self.kit.router.lift(i);
            }
            order[..=done].rotate_right(1);
        }
    }
    /// 第 i 条线从喷涂机出来、进喷涂机的那一格，别的线许不许走
    fn hold_ends(&mut self, i: usize, on: bool) {
        for (l, out) in [(&self.nets[i].src, 1), (&self.nets[i].dst, -1)] {
            if let [e] = l[..] {
                let q = e.beyond(out);
                if self.site.inside(q.0, q.1) && !self.site.blocked(q.0, q.1, q.2) {
                    self.kit.router.wall(slot(self.site, q), on);
                }
            }
        }
    }

    /// 量好互相离多远
    fn map(&self, set: &[usize], ids: &[usize], was: &[Route]) -> Map {
        let b = &*self.p.base;
        let n = ids.len();
        let router = &self.kit.router;
        let open = router.opens();
        let doors: Vec<(i32, i32, i32)> = ids
            .iter()
            .flat_map(|&g| {
                let (now, group) = (self.now(It::Group(g, &b.groups[g])), &b.groups[g]);
                [false, true].map(|flip| {
                    let (dx, dy) = door(group, Put { flip, ..now }, Part::Feeds(g), false);
                    (now.x + dx, now.y + dy, now.k + 2)
                })
            })
            .collect();
        let far = |from: &[(i32, i32, i32)]| {
            let from = from.iter().filter(|q| self.site.inside(q.0, q.1));
            let steps = router.reach(&open, from.clone().copied(), f64::INFINITY);
            let one = |&(x, y, k): &(i32, i32, i32)| {
                let d = if self.site.inside(x, y) { router.far(&steps, x, y, k) } else { FAR };
                let tilt = from.clone().map(|q| (q.2 - k).abs()).min().unwrap_or(0) as f64 * SLOPE_COST;
                if d == FAR { NO_WAY } else { d as f64 + tilt }
            };
            doors.iter().map(one).collect::<Vec<f64>>()
        };
        // 每头在喷涂机背后的那一格：两组挨着的，一出来就是下一组的，中间没有格
        let tips: Vec<(i32, i32, i32)> = ids
            .iter()
            .flat_map(|&g| {
                let group = &b.groups[g];
                let (dx, dy) = turned(group.dir, self.now(It::Group(g, group)).turn);
                [1, -1].map(|n| (n * dx, n * dy))
            })
            .zip(&doors)
            .map(|((dx, dy), q)| (q.0 + dx, q.1 + dy, q.2))
            .collect();
        // 照着走（false）是从 false 那头进、true 那头出
        let mut hop: Vec<f64> = (0..n).flat_map(|s| [true, false].map(|out| [doors[s * 2 + out as usize]])).flat_map(|d| far(&d)).collect();
        // 出口堵着的（原来在带尾，走到头就行）不能再往下接
        let shut: Vec<bool> = doors.iter().map(|&q| !self.site.inside(q.0, q.1) || self.site.blocked(q.0, q.1, q.2) || !router.idle(slot(self.site, q))).collect();
        for s in 0..n * 2 {
            for t in 0..n * 2 {
                if doors[s ^ 1] == tips[t] && doors[t] == tips[s ^ 1] {
                    hop[s * n * 2 + t] = -1.0;
                } else if shut[s ^ 1] {
                    hop[s * n * 2 + t] = NO_WAY;
                }
            }
        }
        let head = set.iter().map(|&c| far(&self.nets[self.ids[c][0]].src.iter().map(|e| (e.x, e.y, e.k)).collect::<Vec<_>>())).collect();
        let load: Vec<f64> = ids.iter().map(|&g| b.groups[g].load).collect();
        let sum = |r: &Route| r.iter().map(|q| load[q.0]).sum::<f64>();
        let fan = |c: usize| matches!(self.chains[c][0], Part::Fan { .. });
        Map {
            n, hop, head,
            // 从同一根带分出去的，怎么分都是那根带的量
            most: set.iter().zip(was).map(|(&c, r)| if fan(c) { f64::INFINITY } else { b.feed_most.max(sum(r)) }).collect(),
            keep: set.iter().map(|&c| fan(c)).collect(),
            load,
        }
    }

    /// 照 routes 串起来：每条带的头一条线还是它自己的，别的线随便派。返回这些线照先后排
    fn string_all(&mut self, set: &[usize], ids: &[usize], routes: &[Route], all: &[usize]) -> Res<Vec<usize>> {
        let heads: Vec<usize> = set.iter().zip(routes).filter(|r| !r.1.is_empty()).map(|r| self.ids[*r.0][0]).collect();
        let mut spare = all.iter().copied().filter(|i| !heads.contains(i));
        let mut order = Vec::with_capacity(all.len());
        for (&c, r) in set.iter().zip(routes) {
            let first = self.ids[c][0];
            self.chains[c].truncate(1);
            self.ids[c].clear();
            for (j, &(i, flip)) in r.iter().enumerate() {
                self.site.group_at[ids[i]].3 = flip;
                self.chains[c].push(Part::Feeds(ids[i]));
                let net = if j == 0 { first } else { spare.next().ok_or(Odd)? };
                self.ids[c].push(net);
                order.push(net);
            }
        }
        for &c in set {
            for j in 0..self.ids[c].len() {
                let net = self.ids[c][j];
                for (part, out) in [(self.chains[c][j], true), (self.chains[c][j + 1], false)] {
                    if let Part::Feeds(_) = part {
                        self.point(&Leg { net, far: Vec::new(), ks: Vec::new(), part, out })?;
                    }
                }
            }
        }
        Ok(order)
    }
}
