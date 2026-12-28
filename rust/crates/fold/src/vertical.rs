//! 上下定位（src/plan/fold/vertical.js）：给定每条通道几行，算出每行工厂、每座站在第几行；漂在通道里的配电站能放在哪
use crate::model::{Base, Model, Odd, Res};
use crate::seat::bits;

const STATION_HALF: i32 = 3; // 站身 7×7
const MIN_HEIGHT: i32 = 7; // 有站时最矮几行
const STEPS: u32 = 20000;

/// 定好的上下位置：一共几行、每条通道的底、每行工厂的中心、每座站的中心
pub struct Vert {
    pub h: i32,
    pub base: Vec<i32>,
    pub cy: Vec<i32>,
    pub station_y: Vec<i32>,
    edges: Vec<f64>,
}
impl Vert {
    /// 原图的 y → 新的 y：各行工厂的上下沿对上，中间按比例
    pub fn map(&self, b: &Base, v: f64) -> f64 {
        stretch(&b.edges, &self.edges, v)
    }
}
fn stretch(from: &[f64], to: &[f64], v: f64) -> f64 {
    let mut i = 0;
    while i + 2 < from.len() && from[i + 1] < v {
        i += 1;
    }
    let d = from[i + 1] - from[i];
    if d != 0.0 { to[i] + ((v - from[i]) / d) * (to[i + 1] - to[i]) } else { to[i] }
}
/// 站放不下：该加高第几条到第几条通道、还差几行；这时一共几行
pub struct Lack {
    pub from: i32,
    pub to: i32,
    pub need: i32,
    pub h: i32,
}
impl Lack {
    /// 加高哪条都没用
    pub fn hopeless(&self) -> bool {
        self.from > self.to
    }
}

/// 站 k 的中心放第 y 行时，它压着的那几条通道还排不排得下
pub type Ask<'a> = &'a mut dyn FnMut(usize, i32, &[i32]) -> Res<bool>;

/// 一座站的中心能在哪几行（lo～hi），顶住它下沿、上沿的是哪条通道；原来的位置折过来在哪
struct Window {
    lo: i32,
    hi: i32,
    from: i32,
    to: i32,
    want: f64,
}

/// 每条通道的底、每行工厂的中心、一共几行；没有站也算进来的最矮几行
fn stack(b: &Base, heights: &[i32], stations: bool) -> (Vec<i32>, Vec<i32>, i32) {
    let mut base = Vec::with_capacity(heights.len());
    let mut cy = Vec::with_capacity(b.rows.len());
    let mut y = 0;
    for (c, &h) in heights.iter().enumerate() {
        base.push(y);
        y += h;
        if let Some(r) = b.rows.get(c) {
            cy.push(y + r.below);
            y += r.below + r.above + 1;
        }
    }
    (base, cy, if stations { y.max(MIN_HEIGHT) } else { y })
}
fn edges_of(b: &Base, cy: &[i32], h: i32) -> Vec<f64> {
    let mut edges = Vec::with_capacity(b.edges.len());
    edges.push(-0.5);
    edges.extend(b.rows.iter().zip(cy).flat_map(|(r, &y)| [(y - r.below) as f64 - 0.5, (y + r.above) as f64 + 0.5]));
    edges.push(h as f64 - 0.5);
    edges
}
/// 照原图：每条通道、每座站都在原来的位置。对不上是 None
pub fn drawn(b: &Base) -> Option<Vert> {
    let (base, cy, h) = stack(b, &b.heights0, !b.stations.is_empty());
    let same = h == b.h && b.rows.iter().zip(&cy).all(|(r, &y)| r.cy == y);
    let edges = edges_of(b, &cy, h);
    same.then(|| Vert { h, base, cy, station_y: b.stations.iter().map(|s| s.y).collect(), edges })
}

/// station_x：每座站在第几列（多半是 p.station_x）。fits 不给就只看至少留得出一行（估高度用）；rough：只问放不放得下，站随便放哪（station_y 不能用）
pub fn vertical(p: &Model, station_x: &[i32], heights: &[i32], mut fits: Option<Ask>, rough: bool) -> Res<Result<Vert, Lack>> {
    let b = &*p.base;
    if heights.len() != b.channels() {
        return Err(Odd);
    }
    let (base, cy, h) = stack(b, heights, !station_x.is_empty());
    let edges = edges_of(b, &cy, h);

    let all = b.rows.len() as i32;
    if let Some(top) = b.line {
        for (i, (r, &y)) in (1..).zip(b.rows.iter().zip(&cy)) {
            let far = if top { h - 1 - y } else { y };
            if far < r.near {
                return Ok(Err(Lack { from: if top { i } else { 0 }, to: if top { all } else { i - 1 }, need: r.near - far, h }));
            }
            if far > r.far {
                return Ok(Err(Lack { from: 1, to: 0, need: far - r.far, h })); // 矮不下去了：没有该加高的
            }
        }
    }
    let mut windows: Vec<Window> = Vec::with_capacity(station_x.len());
    for (k, &x) in station_x.iter().enumerate() {
        let mut w = window(p, k, x, heights, &base, &cy, h);
        if w.lo > w.hi {
            return Ok(Err(Lack { from: w.from.min(w.to), to: w.from.max(w.to), need: w.lo - w.hi, h }));
        }
        w.want = stretch(&b.edges, &edges, b.stations[k].y as f64).max(w.lo as f64).min(w.hi as f64);
        windows.push(w);
    }
    // 几座站离得太近的，不管通道都放不下，就不用一行行问了
    if windows.len() > 1 && (hopeless(&windows, |i, j| b.station_dy(i, j, station_x[i] - station_x[j])) || fits.is_some() && place(b, station_x, &windows, &mut |_, _| Ok(true), true)?.is_none()) {
        return Ok(Err(Lack { from: 0, to: all, need: 1, h }));
    }
    // 试到哪行才问哪行排不排得下，问过的记着：0 没问过，1 不行，2 行
    let mut firsts = Vec::with_capacity(windows.len());
    let mut n = 0;
    for w in &windows {
        firsts.push(n);
        n += (w.hi - w.lo + 1) as usize;
    }
    let mut asked = vec![0u8; if fits.is_some() { n } else { 0 }];
    let mut can = |k: usize, v: i32| -> Res<bool> {
        let Some(fits) = fits.as_mut() else { return Ok(true) };
        let a = &mut asked[firsts[k] + (v - windows[k].lo) as usize];
        if *a == 0 {
            *a = 1 + fits(k, v, &base)? as u8;
        }
        Ok(*a == 2)
    };
    if let Some(station_y) = place(b, station_x, &windows, &mut can, rough)? {
        return Ok(Ok(Vert { h, base, cy, station_y, edges }));
    }
    // 放不下：有一座哪行都不行的，该加高的就是顶住它的那几条
    for (k, w) in windows.iter().enumerate() {
        let mut some = false;
        for v in w.lo..=w.hi {
            some = can(k, v)?;
            if some {
                break;
            }
        }
        if !some {
            return Ok(Err(Lack { from: w.from.min(w.to), to: w.from.max(w.to), need: 1, h }));
        }
    }
    Ok(Err(Lack { from: 0, to: all, need: 1, h }))
}

/// 横着挨得近的工厂、段、配电站原来在站的哪边，还在哪边
fn window(p: &Model, k: usize, x: i32, heights: &[i32], base: &[i32], cy: &[i32], h: i32) -> Window {
    let b = &*p.base;
    let s = &b.stations[k];
    let lanes = if s.ports > 9 { 2 } else { 0 }; // 站口用得多，上下各多留两行走带
    let mut w = Window { lo: STATION_HALF + lanes, hi: h - 1 - STATION_HALF - lanes, from: 0, to: b.rows.len() as i32, want: 0.0 };
    let above = |w: &mut Window, v: i32, c: usize| {
        if v > w.lo {
            (w.lo, w.from) = (v, c as i32);
        }
    };
    let below = |w: &mut Window, v: i32, c: i32| {
        if v < w.hi {
            (w.hi, w.to) = (v, c);
        }
    };
    if let (Some(top), Some(&clear)) = (b.line, s.clear.get(x.max(0) as usize)) {
        if top { below(&mut w, h - 1 - clear, b.rows.len() as i32) } else { above(&mut w, clear, 0) }
    }
    for (i, r) in b.rows.iter().enumerate() {
        if !r.machines().any(|m| ((p.cx[m] - x).abs() as f64) < b.kind(m).station_x) {
            continue;
        }
        if r.cy < s.y {
            above(&mut w, cy[i] + r.above + 1 + STATION_HALF + lanes, i + 1);
        } else {
            below(&mut w, cy[i] - r.below - 1 - STATION_HALF - lanes, i as i32);
        }
    }
    for (g, &(a, z)) in b.segs.iter().zip(&p.ab) {
        if a > x + 4 || z < x - 4 {
            continue;
        }
        // 站可以伸进这条通道，段在它底下（头上）至少有一行；clear 时整条让开
        let c = g.channel;
        match (g.y < s.y, p.clear) {
            (true, false) => above(&mut w, base[c] + 1 + STATION_HALF, c),
            (true, true) => above(&mut w, base[c] + heights[c] + STATION_HALF, c + 1),
            (false, false) => below(&mut w, base[c] + heights[c] - 2 - STATION_HALF, c as i32),
            (false, true) => below(&mut w, base[c] - 1 - STATION_HALF, c as i32 - 1),
        }
    }
    if let Some(power) = &b.power {
        for n in &p.nodes {
            let Some(r) = n.row.filter(|_| (n.x - x).abs() <= power.station_x) else { continue };
            let y = cy[r] + n.dy;
            if n.y < s.y {
                above(&mut w, y + power.station_y + 1, r + 1);
            } else {
                below(&mut w, y - power.station_y - 1, r as i32);
            }
        }
    }
    w
}

/// 看几步还没个准就不看了
const PROOF: u32 = 1000;
/// 几座站肯定错不开（apart(i, j)：站 i 和前面的 j 上下至少差几行）。JS 没有这一步，是照 [`place`] 一种种试完 2 万步才说没有；
/// 这里证明得了就不用试，证明不了的照旧试
fn hopeless(windows: &[Window], apart: impl Fn(usize, usize) -> i32) -> bool {
    let n = windows.len();
    if n > MANY {
        return false;
    }
    let mut p = Proof { hi: windows.iter().map(|w| w.hi).collect(), apart: vec![0; n * n], steps: 0 };
    let mut near = [0u64; MANY]; // 和哪几座要错开，一位一座
    for i in 0..n {
        for j in 0..i {
            let dy = apart(i, j);
            if dy > 0 {
                (p.apart[i * n + j], p.apart[j * n + i]) = (dy, dy);
                near[i] |= 1 << j;
                near[j] |= 1 << i;
            }
        }
    }
    let mut low = [0; MANY];
    windows.iter().zip(&mut low).for_each(|(w, l)| *l = w.lo);
    // 互相牵连的一伙一伙看
    let mut left = u64::MAX >> (MANY - n);
    while left != 0 {
        let mut some = left & left.wrapping_neg();
        while let more @ 1.. = bits(some).fold(0, |m, i| m | near[i]) & !some {
            some |= more;
        }
        left &= !some;
        if !p.fits(some, low, (i32::MIN, 0)) {
            return true;
        }
    }
    false
}
const MANY: usize = 64;
struct Proof {
    hi: Vec<i32>,
    /// 站 i 和 j 上下至少差几行：i × 几座 + j
    apart: Vec<i32>,
    steps: u32,
}
impl Proof {
    /// 从下往上一座座放，都往低了放：left 是还没放的（一位一座），各自最低只能在第 low 行；last：刚放的在第几行、是哪座。有没有一种先后全放得下
    fn fits(&mut self, left: u64, low: [i32; MANY], last: (i32, usize)) -> bool {
        self.steps += 1;
        if left == 0 || self.steps > PROOF {
            return true;
        }
        if bits(left).any(|i| low[i] > self.hi[i]) {
            return false;
        }
        bits(left).any(|i| {
            if (low[i], i) < last {
                return false; // 比刚放的还低：先放它的那种先后另外看
            }
            let rest = left & !(1 << i);
            let mut next = low;
            for j in bits(rest) {
                let dy = self.apart[i * self.hi.len() + j];
                if dy > 0 {
                    next[j] = next[j].max(low[i] + dy);
                }
            }
            self.fits(rest, next, (low[i], i))
        })
    }
}

type Can<'a> = &'a mut dyn FnMut(usize, i32) -> Res<bool>;
/// 几座站一起挑行：两两离得够远，和原来的位置差得最少。最多试 2 万步。rough：找到一种放法就停
struct Pick<'a> {
    windows: &'a [Window],
    /// 站 i 和 j 上下至少差几行：i × 几座 + j
    apart: Vec<i32>,
    rough: bool,
    steps: u32,
    cur: Vec<i32>,
    best: Option<(f64, Vec<i32>)>,
}
fn place(b: &Base, station_x: &[i32], windows: &[Window], can: Can, rough: bool) -> Res<Option<Vec<i32>>> {
    let n = station_x.len();
    let mut apart = vec![0; n * n];
    for i in 0..n {
        for j in 0..i {
            apart[i * n + j] = b.station_dy(i, j, station_x[i] - station_x[j]);
        }
    }
    let mut p = Pick { windows, apart, rough, steps: 0, cur: Vec::with_capacity(n), best: None };
    p.go(0.0, can)?;
    Ok(p.best.map(|b| b.1))
}
impl Pick<'_> {
    fn go(&mut self, sum: f64, can: Can) -> Res<()> {
        if self.best.as_ref().is_some_and(|b| self.rough || sum >= b.0) {
            return Ok(());
        }
        self.steps += 1;
        if self.steps > STEPS {
            return Ok(());
        }
        let i = self.cur.len();
        let n = self.windows.len();
        if i == n {
            self.best = Some((sum, self.cur.clone()));
            return Ok(());
        }
        // 从离 want 最近的起，一样近的先下面的
        let Window { lo, hi, want, .. } = self.windows[i];
        let mut up = lo.max(want.ceil() as i32);
        let mut down = up - 1;
        loop {
            let far = |v: i32| (v as f64 - want).abs();
            let v = match (down >= lo, up <= hi) {
                (true, true) if far(down) <= far(up) => down,
                (true, false) => down,
                (_, true) => up,
                (false, false) => return Ok(()),
            };
            if v == up {
                up += 1;
            } else {
                down -= 1;
            }
            if self.best.as_ref().is_some_and(|b| sum + far(v) >= b.0) {
                return Ok(()); // 后面的更远
            }
            if self.cur.iter().enumerate().any(|(j, y)| (v - y).abs() < self.apart[i * n + j]) || !can(i, v)? {
                continue;
            }
            self.cur.push(v);
            self.go(sum + far(v), can)?;
            self.cur.pop();
        }
    }
}

/// 漂着的供电设施 i 在 h 行高的通道 c 里，中心最低、最高能在第几行（从通道底数）；放不下是 None。感应塔只占 1 格，哪行都行
pub fn float_range(p: &Model, c: usize, h: i32, i: usize) -> Option<(i32, i32)> {
    let b = &*p.base;
    if b.power.as_ref()?.r == 0 {
        return (h > 0).then_some((0, h - 1));
    }
    let x = p.nodes[i].x;
    // 配电站 3×3 上下正对着的工厂（连它要多隔开的那几列）
    let facing = |r: usize| b.rows[r].machines().filter(move |&m| p.left(m) - b.kind(m).pad.left <= x + 1 && p.right(m) + b.kind(m).pad.right >= x - 1).map(|m| b.kind(m));
    let lo = c.checked_sub(1).and_then(|r| facing(r).map(|g| g.above + g.pad.above + 2 - b.rows[r].above - 1).max()).unwrap_or(1);
    let hi = b.rows.get(c).and_then(|r| facing(c).map(|g| h + r.below - g.below - g.pad.below - 2).min()).unwrap_or(h - 2);
    (lo <= hi).then_some((lo, hi))
}

/// 通道都压到最矮时整张至少多高（search.js 的 leastHeight）：站还放不下的把差的几行加上，也说一声
pub fn least_height(p: &Model, station_x: &[i32]) -> Res<(i32, bool)> {
    Ok(match vertical(p, station_x, &p.hmin, None, true)? {
        Ok(v) => (v.h, false),
        Err(l) => (l.h + l.need, true),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 说肯定错不开的，一种种试完真的没有；反过来，这么几座站也都看得出来
    #[test]
    fn hopeless_is_a_proof() {
        let mut s = 7u64;
        let mut rnd = |n: u64| {
            s ^= s << 13;
            s ^= s >> 7;
            s ^= s << 17;
            ((s >> 11) % n) as i32
        };
        let mut count = [0; 2];
        for _ in 0..4000 {
            let n = 2 + rnd(4) as usize;
            let windows: Vec<Window> = (0..n).map(|_| { let lo = rnd(6); Window { lo, hi: lo + rnd(7), from: 0, to: 0, want: 0.0 } }).collect();
            let apart: Vec<i32> = (0..n * n).map(|_| (rnd(9) - 3).max(0)).collect();
            let fits = |at: &[i32]| (0..at.len()).all(|i| (0..i).all(|j| (at[i] - at[j]).abs() >= apart[i * n + j]));
            let mut some = vec![Vec::new()];
            for w in &windows {
                some = some.iter().flat_map(|at: &Vec<i32>| (w.lo..=w.hi).map(move |y| [&at[..], &[y]].concat())).filter(|at| fits(at)).collect();
            }
            assert_eq!(hopeless(&windows, |i, j| apart[i * n + j]), some.is_empty());
            count[some.is_empty() as usize] += 1;
        }
        assert!(count.iter().all(|&c| c > 500), "两种都要够多：{count:?}");
    }
}
