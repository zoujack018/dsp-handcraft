//! 一条传送带。一格带子 21 小段，一个货物占 10 小段，中心在 c 时占 c−4 ～ c+5。
//!
//! 每帧货物往前走 speed 小段，前面不够空就走到贴住为止。只有「前面一点空都没有」的才停着，
//! 所以整条带分两截：靠出口堵死的一截（still 个，位置由第几个算出来），和其余的一截（每帧一起走，只记和总位移的差）。
//! 走着的一截再按贴在一起的分成一串串，每串只记头一个在哪：从堵着的长队里拿走一个，也只是把后面的切下来另成一串，不用逐个改。
//! 没人动它的时候一帧帧都不用管：走着的走了多远照帧号算，贴上去的等有人来看时再并（catch_up）。
use crate::NEVER;
use std::fmt;
use std::ops::{Deref, DerefMut};

/// 一个货物占几小段
pub const SPAN: i32 = 10;
/// 中心往后（来路）占几小段、往前占几小段
pub const BACK: i32 = 4;
pub const FORE: i32 = 5;
/// 放货时最多往来路找这么远的空当
const REACH: i32 = 2880;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Cargo {
    pub item: u32,
    /// 叠了几个
    pub n: i32,
    /// 带的增产点数（整叠合计）
    pub inc: i32,
}

/// 贴在一起走的一串
#[derive(Clone, Copy, Debug)]
struct Run {
    /// 头一个（靠出口的）的中心，减去总位移
    q: i32,
    n: i32,
    /// 头一个是从出口数第几个
    start: usize,
}

/// 从出口往来路排的一排。加减一个只挪短的那一边；一直连着放，找起来快
#[derive(Clone)]
struct Line<T> {
    v: Vec<T>,
    /// 前面空着几个位子
    lo: usize,
}

impl<T: Copy> Line<T> {
    fn insert(&mut self, i: usize, x: T) {
        let at = self.lo + i;
        if self.lo > 0 && i * 2 < self.len() {
            self.v.copy_within(self.lo..at, self.lo - 1);
            self.lo -= 1;
            self.v[at - 1] = x;
            return;
        }
        if self.v.len() == self.v.capacity() && self.lo * 2 > self.v.len() {
            // 位子用完了，前面空着的比有货的多：挪回去，不另外要地方
            self.v.drain(..self.lo);
            self.lo = 0;
        }
        self.v.insert(self.lo + i, x);
    }

    fn remove(&mut self, i: usize) -> T {
        let at = self.lo + i;
        if i * 2 >= self.len() {
            return self.v.remove(at);
        }
        let x = self.v[at];
        self.v.copy_within(self.lo..at, self.lo + 1);
        self.lo += 1;
        x
    }
}

/// 只写排着的，空位子不算
impl<T: fmt::Debug> fmt::Debug for Line<T> {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        self[..].fmt(f)
    }
}

impl<T> Deref for Line<T> {
    type Target = [T];
    #[inline]
    fn deref(&self) -> &[T] {
        &self.v[self.lo..]
    }
}
impl<T> DerefMut for Line<T> {
    #[inline]
    fn deref_mut(&mut self) -> &mut [T] {
        &mut self.v[self.lo..]
    }
}

/// 在哪：第几串（堵着的那截是 None；比谁都靠来路就是串数）、从出口数第几个、它的中心（没有就是 i32::MIN）
type Spot = (Option<usize>, usize, i32);

/// 摸得到的一个：在第几串、第几个，前后两个的中心（没有就是 i32::MAX、i32::MIN）
#[derive(Clone, Copy, Debug)]
pub struct Grip {
    run: Option<usize>,
    pub i: usize,
    ahead: i32,
    behind: i32,
}

#[derive(Clone, Debug)]
pub struct Belt {
    pub len: i32,
    pub speed: i32,
    /// 算到第几帧开头了，那时一共走了多远
    now: u32,
    moved: i32,
    /// 总位移到了多少，最前面那串就贴上去（没有走着的就是 i32::MAX）
    hit: i32,
    still: usize,
    v: Line<Cargo>,
    /// 走着的
    runs: Line<Run>,
    /// 有货在走、放上来、被拿走就加一：没变的话，上次放不下的这次照样放不下
    pub turn: u32,
    /// 放上来过几次
    pub puts: u32,
    /// 这条带上一直只有这一种货（0 是还没有货，MIXED 是不止一种）
    pub only: u32,
    /// 这条带上刚发生的事，记给睡着的分拣器（用完就清）
    pub news: Vec<News>,
    /// 放这一个时把后面的往来路推过
    shoved: bool,
    /// 带头送货的、喷涂机在等堵着的这一队往前走：拿走一个就要叫
    pub head_jam: bool,
    pub coat_jam: bool,
}

/// 带上发生的一件事
#[derive(Clone, Copy, Debug)]
pub enum News {
    /// 在 at 放上来一叠；shoved：后面的被往来路推过；first：成了最靠出口的
    Put {
        at: i32,
        item: u32,
        n: i32,
        shoved: bool,
        first: bool,
    },
    /// 往已有的一叠上补了几个
    Fill,
    /// 拿走一个，空出一个口子：前面那个的中心（没有就是一直空到出口）、后面那个的中心（没有就是一直空到带头）
    Gone { ahead: i32, behind: i32 },
}

/// 不止一种货
pub const MIXED: u32 = u32::MAX;

impl Belt {
    pub fn new(len: i32, speed: i32) -> Self {
        Belt {
            len,
            speed,
            now: 0,
            moved: 0,
            hit: i32::MAX,
            still: 0,
            v: Line {
                v: Vec::new(),
                lo: 0,
            },
            runs: Line {
                v: Vec::new(),
                lo: 0,
            },
            turn: 0,
            puts: 0,
            only: 0,
            news: Vec::new(),
            shoved: false,
            head_jam: false,
            coat_jam: false,
        }
    }

    /// 带上的货各在哪、是什么，一个数一个数地交给 f（见 cycle.rs）；f 回 false 就停，返回走没走完
    pub fn walk(&self, f: &mut impl FnMut(i64) -> bool) -> bool {
        f(self.still as i64)
            && f(self.runs.len() as i64)
            && f(self.v.len() as i64)
            && f(self.only as i64)
            && self
                .runs
                .iter()
                .all(|r| f((r.q + self.moved) as i64) && f(r.n as i64))
            && self
                .v
                .iter()
                .all(|c| f((c.item as i64) << 32 | (c.n as i64) << 16 | c.inc as i64))
    }

    pub fn count(&self) -> usize {
        self.v.len()
    }

    /// 堵着的第 i 个的中心
    fn slot(&self, i: usize) -> i32 {
        self.len - 1 - FORE - SPAN * i as i32
    }

    /// 第 r 串的头、尾的中心
    fn lead(&self, r: usize) -> i32 {
        self.runs[r].q + self.moved
    }
    fn tail(&self, r: usize) -> i32 {
        let x = &self.runs[r];
        x.q + self.moved - SPAN * (x.n - 1)
    }

    /// 从出口数第 i 个货物的中心
    pub fn pos(&self, i: usize) -> i32 {
        if i < self.still {
            return self.slot(i);
        }
        let r = self.runs.partition_point(|x| x.start + x.n as usize <= i);
        self.lead(r) - SPAN * (i - self.runs[r].start) as i32
    }

    /// 走一帧
    pub fn advance(&mut self) {
        self.catch_up(self.now + 1);
    }

    /// 走到第 now 帧开头（中间没人动过它）。看它、动它之前都要先走到这一帧
    #[inline]
    pub fn catch_up(&mut self, now: u32) {
        let n = now - self.now;
        if n == 0 {
            return;
        }
        self.now = now;
        self.moved += self.speed * n as i32;
        if self.hit != i32::MAX {
            self.turn += n;
            if self.moved >= self.hit {
                self.merge(n);
            }
        }
    }

    /// 这 n 帧里最前面几串贴上去了：并进堵着的一截
    fn merge(&mut self, n: u32) {
        let mut last = self.hit;
        while let Some(x) = self.runs.first() {
            let hit = self.slot(self.still) - x.q;
            if self.moved < hit {
                break;
            }
            last = hit;
            self.still += x.n as usize;
            self.runs.lo += 1;
        }
        self.aim();
        if self.hit == i32::MAX {
            // 都贴上去以后就没有货在走了：turn 只加到那一帧
            self.turn -= (((self.moved - last) / self.speed) as u32).min(n - 1);
        }
    }

    /// 重算最前面那串几时贴上去：堵着的、最前面那串变了就要算
    fn aim(&mut self) {
        self.hit = match self.runs.first() {
            Some(x) => self.slot(self.still) - x.q,
            None => i32::MAX,
        };
    }

    /// 从出口数，第一个中心 ≤ x 的
    fn seek(&self, x: i32) -> Spot {
        if self.still > 0 && x >= self.slot(self.still - 1) {
            let last = self.len - 1 - FORE;
            let i = if x >= last {
                0
            } else {
                ((last - x + SPAN - 1) / SPAN) as usize
            };
            return (None, i, self.slot(i));
        }
        let y = x - self.moved;
        let r = self.runs.partition_point(|a| a.q - SPAN * (a.n - 1) > y);
        let Some(a) = self.runs.get(r) else {
            return (Some(r), self.v.len(), i32::MIN);
        };
        let k = if a.q <= y {
            0
        } else {
            (a.q - y + SPAN - 1) / SPAN
        };
        (Some(r), a.start + k as usize, a.q + self.moved - SPAN * k)
    }

    /// 第 i 个前面那个的中心。i 在第 r 串里（或者就是串数，i 是总个数）、中心是 c
    fn ahead(&self, r: Option<usize>, i: usize, c: i32) -> i32 {
        match r {
            None => c + SPAN,
            Some(r) if r < self.runs.len() && self.runs[r].start < i => c + SPAN,
            Some(r) if r > 0 => self.tail(r - 1),
            Some(_) => self.slot(self.still.wrapping_sub(1)),
        }
    }

    /// 盖着这一小段的货物
    pub fn covering(&self, cell: i32) -> Option<usize> {
        let (_, i, c) = self.seek(cell + BACK);
        (c >= cell - FORE).then_some(i)
    }

    pub fn cargo(&self, i: usize) -> &Cargo {
        &self.v[i]
    }

    pub fn cargo_mut(&mut self, i: usize) -> &mut Cargo {
        &mut self.v[i]
    }

    /// 拿走第 i 个
    pub fn remove(&mut self, i: usize) -> Cargo {
        let run =
            (i >= self.still).then(|| self.runs.partition_point(|x| x.start + x.n as usize <= i));
        self.take(Grip {
            run,
            i,
            ahead: if i > 0 { self.pos(i - 1) } else { i32::MAX },
            behind: if i + 1 < self.v.len() {
                self.pos(i + 1)
            } else {
                i32::MIN
            },
        })
    }

    /// 拿走这一个；它后面堵着的那几个从此又能走
    pub fn take(&mut self, g: Grip) -> Cargo {
        let i = g.i;
        self.turn += 1;
        self.news.push(News::Gone {
            ahead: g.ahead,
            behind: g.behind,
        });
        let from; // 从第几串起，前面少了一个
        if let Some(r) = g.run {
            let x = self.runs[r];
            let k = (i - x.start) as i32;
            let back = Run {
                q: x.q - SPAN * (k + 1),
                n: x.n - k - 1,
                start: i,
            };
            match (k > 0, back.n > 0) {
                (true, true) => {
                    self.runs[r].n = k;
                    self.runs.insert(r + 1, back);
                    from = r + 2;
                }
                (true, false) => {
                    self.runs[r].n = k;
                    from = r + 1;
                }
                (false, true) => {
                    self.runs[r] = back;
                    from = r + 1;
                }
                (false, false) => {
                    self.runs.remove(r);
                    from = r;
                }
            }
        } else {
            let rest = self.still - i - 1;
            self.still = i;
            if rest > 0 {
                let run = Run {
                    q: self.slot(i + 1) - self.moved,
                    n: rest as i32,
                    start: i,
                };
                self.runs.insert(0, run);
            }
            from = (rest > 0) as usize;
        }
        for x in &mut self.runs[from..] {
            x.start -= 1;
        }
        self.aim();
        self.v.remove(i)
    }

    /// 分拣器在 at 这一段取货：[from, from + 5) 里碰到的第一个货物。只有中心到来路那 5 小段、和最前面那一小段碰得到。
    /// 碰不到时给 Err：没有新放上来的货的话，至少这么多帧以后才可能碰到
    pub fn reach(&self, from: i32) -> Result<usize, i32> {
        self.grip(from).map(|g| g.i)
    }

    /// 同上，摸得到的话把在哪一起给，接着拿就不用再找一遍
    pub fn grip(&self, from: i32) -> Result<Grip, i32> {
        let a = from.max(0);
        let b = (a + 5).min(self.len);
        let (r, k, next) = self.seek(a - FORE - 1);
        if k > 0 {
            let c = self.ahead(r, k, next);
            let hit = if a <= c { a.max(c - BACK) } else { c + FORE };
            if hit < b {
                let run = match r {
                    Some(r) if r == self.runs.len() || self.runs[r].start == k => r.checked_sub(1),
                    r => r,
                };
                let i = k - 1;
                return Ok(Grip {
                    run,
                    i,
                    ahead: if i > 0 {
                        self.ahead(run, i, c)
                    } else {
                        i32::MAX
                    },
                    behind: next,
                });
            }
            // 它前面那个（在这一段里又碰不到的）下一帧就可能碰到
            if c - BACK < b {
                return Err(1);
            }
        }
        // 后面最近的那个，前沿走到 a 才碰得到
        if k == self.v.len() {
            return Err(i32::MAX);
        }
        Err(self.frames(a - next - FORE))
    }

    /// 出口处等着送走的货物
    pub fn front(&self) -> Option<&Cargo> {
        let c = self.v.first()?;
        (self.still > 0 || self.lead(0) == self.len - 1 - FORE).then_some(c)
    }

    pub fn pop_front(&mut self) -> Cargo {
        let run = (self.still == 0).then_some(0);
        let behind = match (self.v.len(), run) {
            (1, _) => i32::MIN,
            (_, None) if self.still > 1 => self.slot(1),
            (_, Some(_)) if self.runs[0].n > 1 => self.lead(0) - SPAN,
            _ => self.lead(run.map_or(0, |_| 1)),
        };
        self.take(Grip {
            run,
            i: 0,
            ahead: i32::MAX,
            behind,
        })
    }

    /// 出口几帧以后有货等着（没人再动它的话）；空带是 NEVER
    pub fn front_in(&self) -> u32 {
        if self.still > 0 {
            return 0;
        }
        match self.runs.first() {
            Some(x) => self.ceil(self.slot(0) - x.q - self.moved),
            None => NEVER,
        }
    }

    /// 带头几帧以后空得出一个货物的地方；前面堵着、走到头也不够的是 NEVER，等有货被拿走
    pub fn head_in(&self) -> u32 {
        let edge = self.head_edge();
        if edge >= SPAN {
            0
        } else if self.slot(self.v.len() - 1) - BACK < SPAN {
            NEVER
        } else {
            self.ceil(SPAN - edge)
        }
    }

    /// 下一个（现在还没盖着这一小段的）货物几帧以后盖到它；没有、或者前面堵着走不到的是 NEVER
    pub fn arrive(&self, cell: i32) -> u32 {
        let (_, i, c) = self.seek(cell + BACK);
        let j = if c >= cell - FORE { i + 1 } else { i };
        if j >= self.v.len() || self.slot(j) < cell - FORE {
            return NEVER;
        }
        self.ceil(cell - FORE - self.pos(j))
    }

    /// 走这么远要几帧
    fn ceil(&self, dist: i32) -> u32 {
        if dist <= 0 {
            0
        } else {
            ((dist + self.speed - 1) / self.speed) as u32
        }
    }

    /// 不查空当，直接放在 at
    pub fn put(&mut self, at: i32, item: u32, n: i32, inc: i32) {
        let (r, i) = if at + FORE < self.head_edge() {
            (Some(self.runs.len()), self.v.len()) // 从带头进来的，比谁都靠来路
        } else {
            let (r, i, _) = self.seek(at);
            (r, i)
        };
        self.put_as(r, i, at, item, n, inc);
    }

    /// 放在 at，从出口数是第 i 个，后面那个（要是有）是第 r 串的头一个
    fn put_as(&mut self, r: Option<usize>, i: usize, at: i32, item: u32, n: i32, inc: i32) {
        let r = r.expect("堵着的地方没有口子");
        self.turn += 1;
        self.puts += 1;
        if self.only != item {
            self.only = if self.only == 0 { item } else { MIXED };
        }
        self.v.insert(i, Cargo { item, n, inc });
        for x in &mut self.runs[r..] {
            x.start += 1;
        }
        // 贴着前面那串的并进去，不另起一串；后面被推得贴上来的也并进来
        let q = at - self.moved;
        let k = if r > 0 && self.tail(r - 1) == at + SPAN {
            self.runs[r - 1].n += 1;
            r - 1
        } else {
            self.runs.insert(r, Run { q, n: 1, start: i });
            r
        };
        while k + 1 < self.runs.len() && self.lead(k + 1) + SPAN == self.tail(k) {
            let x = self.runs.remove(k + 1);
            self.runs[k].n += x.n;
        }
        self.aim();
        self.news.push(News::Put {
            at,
            item,
            n,
            shoved: std::mem::take(&mut self.shoved),
            first: i == 0,
        });
    }

    /// 想在 at 放一个：能放就返回真正放的位置、从出口数第几个、后面那个在第几串，要挤的话已经把后面的往来路推开了。
    /// near：第一个中心 ≤ at + 9 的在哪
    fn make_room(&mut self, at: i32, near: Spot) -> Option<(i32, usize, Option<usize>)> {
        if at < BACK || at + FORE >= self.len {
            return None;
        }
        // 前沿被占着就往来路退，最多退 4 小段：第一个中心 ≤ at + 9 的在 at ～ at + 5 就放不下，
        // 在 at + 6 ～ at + 9 就贴在它后面，它后面还得有口子。i 是退完以后紧挨在后面的那个
        let n = self.v.len();
        let (mut r, mut i, mut c) = near;
        let mut x = at;
        let mut front = if i > 0 { self.ahead(r, i, c) } else { i32::MAX };
        if c >= at {
            x = c - SPAN;
            if x <= at - 5 {
                return None;
            }
            let a = match r {
                Some(a) if self.runs[a].start + self.runs[a].n as usize == i + 1 => a + 1,
                None if i + 1 == self.still => 0,
                _ => return None, // 后面那个贴着它
            };
            front = c;
            (r, i) = (Some(a), i + 1);
            c = if i < n { self.lead(a) } else { i32::MIN };
            if c >= x {
                return None;
            }
        }
        // 前面 5 小段里有货：贴着它放
        if i > 0 && x + FORE + 6 < self.len {
            let touch = front - SPAN;
            if touch < x + 5 {
                x = touch;
            }
        }
        if x < BACK {
            return None;
        }
        // 后沿被占着：来路上的空加起来够，就把后面的推开
        let need = if i < n { c + SPAN - x } else { 0 };
        if need <= 0 {
            return Some((x, i, r));
        }
        let Some(first) = r else {
            return None; // 后面是堵着的一截：一点空也没有，除非整截后面还有空
        };
        let floor = (x + FORE - REACH).max(0);
        let gap = |b: &Self, j: usize| {
            let start = b.tail(j) - BACK;
            let end = if j + 1 < b.runs.len() {
                b.lead(j + 1) + FORE + 1
            } else {
                0
            };
            (start - end.max(floor)).max(0)
        };
        let (mut room, mut j) = (0, first);
        while room < need {
            if j >= self.runs.len() || self.tail(j) - BACK <= floor {
                return None;
            }
            room += gap(self, j);
            j += 1;
        }
        self.shoved = true;
        let (mut push, mut j) = (need, first);
        while push > 0 {
            let g = gap(self, j);
            self.runs[j].q -= push;
            push -= g.min(push);
            j += 1;
        }
        Some((x, i, r))
    }

    /// 在 at 放不下时，几时才可能放得下：最早几帧以后、前面还得先拿走几个（0 是不用）。只有带上别的货被拿走、有新放上来的才会更早。
    ///
    /// 要放得下，这里得有个口子：前面那个的中心到了 at + 6 以外，它和后面那个没贴着，后面那个的中心还不到 at。
    /// 所以找来路上最近的那个口子（一串的末尾），算它前面那个几时走得到：货物每帧最多走 speed，前面有几个就最多走到第几个的位置。
    /// fill：叠得上去的货（同种、没满）走到 at − 9 也算
    pub fn opening(&self, at: i32, fill: Option<(u32, i32)>) -> (i32, i32) {
        let n = self.v.len();
        let (r, i, c) = self.seek(at + FORE + BACK);
        // 口子就在这里、只是后面挤不出地方：下一帧再看
        if c < at {
            return (1, 0);
        }
        let owed = |to: i32, j: usize| (to - self.slot(j) + SPAN - 1).div_euclid(SPAN).max(0);
        // 这一串的末尾
        let (end, last) = match r {
            None => (self.slot(self.still - 1), self.still - 1),
            Some(r) => (
                self.tail(r),
                self.runs[r].start + self.runs[r].n as usize - 1,
            ),
        };
        let (mut near, mut short) = (at + 6 - end, owed(at + 6, last));
        if let Some((item, max)) = fill {
            // 叠得上去的那个可能更近
            let (mut j, mut c, mut b) = (i, c, r.map_or(0, |r| r + 1));
            while j < n && (at - 9 - c < near || owed(at - 9, j) < short) {
                if self.v[j].item == item && self.v[j].n < max {
                    near = near.min(at - 9 - c);
                    short = short.min(owed(at - 9, j));
                    break;
                }
                j += 1;
                c -= SPAN;
                if j > last && b < self.runs.len() && self.runs[b].start == j {
                    c = self.lead(b);
                    b += 1;
                }
            }
        }
        (self.frames(near), short)
    }

    /// 往前走这么多小段最少几帧（至少 1）
    pub fn frames(&self, dist: i32) -> i32 {
        ((dist + self.speed - 1) / self.speed).max(1)
    }

    /// 放一叠，放不下返回 false
    pub fn insert(&mut self, at: i32, item: u32, n: i32, inc: i32) -> bool {
        match self.make_room(at, self.seek(at + FORE + BACK)) {
            Some((x, i, r)) => {
                self.put_as(r, i, x, item, n, inc);
                true
            }
            None => false,
        }
    }

    /// 会叠层的放法：先补前后挨着的同种货物，还有剩的再放一叠新的。n、inc 是手里剩的
    pub fn insert_piled(&mut self, at: i32, item: u32, max: i32, n: &mut i32, inc: &mut i32) {
        // 盖着 at + 5 的（中心在 at ～ at + 9）、盖着 at − 4 的（中心在 at − 9 ～ at）
        let near = self.seek(at + FORE + BACK);
        let (_, i, c) = near;
        if c >= at && at + FORE < self.len && self.fill(i, item, max, n, inc) {
            return;
        }
        let (i, c) = if c <= at || i + 1 == self.v.len() {
            (i, c)
        } else {
            (i + 1, self.next(near))
        };
        if (at - FORE - BACK..=at).contains(&c) && at >= BACK && self.fill(i, item, max, n, inc) {
            return;
        }
        if let Some((x, i, r)) = self.make_room(at, near) {
            let k = (*n).min(max);
            *n -= k;
            let part = if *n > 0 && *inc != 0 {
                (*inc as f64 * k as f64 / (*n + k) as f64 + 0.5).floor() as i32
            } else {
                *inc
            };
            *inc -= part;
            self.put_as(r, i, x, item, k, part);
        }
    }

    /// 往第 i 个上补，手里补光了没有
    fn fill(&mut self, i: usize, item: u32, max: i32, n: &mut i32, inc: &mut i32) -> bool {
        let had = *n;
        top_up(&mut self.v[i], item, max, n, inc);
        if *n < had {
            self.news.push(News::Fill);
        }
        *n == 0
    }

    /// 紧跟在这一个后面的中心（后面得有）
    fn next(&self, (r, i, c): Spot) -> i32 {
        let (last, r) = match r {
            None => (self.still, 0),
            Some(r) => (self.runs[r].start + self.runs[r].n as usize, r + 1),
        };
        if i + 1 < last {
            c - SPAN
        } else {
            self.lead(r)
        }
    }

    /// 最靠带头的那个货物的后沿（没有货就是带长）
    fn head_edge(&self) -> i32 {
        match self.runs.len() {
            0 if self.still == 0 => self.len,
            0 => self.slot(self.still - 1) - BACK,
            r => self.tail(r - 1) - BACK,
        }
    }

    /// 带头空着没有、第一个货物前空出几小段（集装机放货用）
    pub fn head_gap(&self) -> Option<i32> {
        match self.head_edge() {
            e if e < SPAN => None,
            e if e < 20 && e < self.len => Some(e - SPAN),
            _ => Some(0),
        }
    }

    /// 从带头送进来（物流站出货、外来的料）：头上空出一个货物的地方就放一个，尽量靠前
    pub fn feed(&mut self, item: u32, n: i32) -> bool {
        let edge = self.head_edge() - 1;
        if edge < SPAN - 1 {
            return false;
        }
        self.put(edge.min(18) - FORE, item, n, 0);
        true
    }
}

/// 往已有的一叠上补，最多补到 max；点数按个数分
fn top_up(c: &mut Cargo, item: u32, max: i32, n: &mut i32, inc: &mut i32) {
    if c.item != item || c.n >= max {
        return;
    }
    let room = max - c.n;
    let (k, part) = if room < *n {
        let each = *inc / *n;
        let odd = *inc - each * *n;
        let extra = (odd - (*n - room)).max(0);
        (room, each * room + extra)
    } else {
        (*n, *inc)
    };
    *n -= k;
    *inc -= part;
    c.n += k;
    c.inc += part;
}
