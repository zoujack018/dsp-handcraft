//! 一条传送带。一格带子 21 小段，一个货物占 10 小段，中心在 c 时占 c−4 ～ c+5。
//!
//! 每帧货物往前走 speed 小段，前面不够空就走到贴住为止。只有「前面一点空都没有」的才停着，
//! 所以整条带分两截：靠出口堵死的一截（still 个，位置由第几个算出来），和其余的一截（每帧一起走，只记和总位移的差）。
//! 这样一帧只看两截交界的那一个，不用逐个挪。
use std::collections::VecDeque;

/// 一个货物占几小段
pub const SPAN: i32 = 10;
/// 中心往后（来路）占几小段、往前占几小段
const BACK: i32 = 4;
const FORE: i32 = 5;
/// 放货时最多往来路找这么远的空当
const REACH: i32 = 2880;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Cargo {
    q: i32,
    pub item: u32,
    /// 叠了几个
    pub n: i32,
    /// 带的增产点数（整叠合计）
    pub inc: i32,
}

#[derive(Clone, Debug)]
pub struct Belt {
    pub len: i32,
    pub speed: i32,
    moved: i32,
    still: usize,
    v: VecDeque<Cargo>, // 从出口往来路排
    /// 有货在走、放上来、被拿走就加一：没变的话，上次放不下的这次照样放不下
    pub turn: u32,
    /// 放上来过几次
    pub puts: u32,
    /// 这条带上一直只有这一种货（0 是还没有货，MIXED 是不止一种）
    pub only: u32,
}

/// 不止一种货
pub const MIXED: u32 = u32::MAX;

impl Belt {
    pub fn new(len: i32, speed: i32) -> Self {
        Belt {
            len,
            speed,
            moved: 0,
            still: 0,
            v: VecDeque::new(),
            turn: 0,
            puts: 0,
            only: 0,
        }
    }

    pub fn count(&self) -> usize {
        self.v.len()
    }

    /// 从出口数第 i 个货物的中心
    pub fn pos(&self, i: usize) -> i32 {
        if i < self.still {
            self.len - 1 - FORE - SPAN * i as i32
        } else {
            self.v[i].q + self.moved
        }
    }

    /// 走一帧
    pub fn advance(&mut self) {
        self.moved += self.speed;
        if self.still < self.v.len() {
            self.turn += 1;
        }
        while self.still < self.v.len() {
            let limit = self.len - 1 - FORE - SPAN * self.still as i32;
            if self.v[self.still].q + self.moved < limit {
                break;
            }
            self.still += 1;
        }
    }

    /// 从出口数，第一个中心 ≤ x 的是第几个（没有就是 count()）
    fn first_at_or_behind(&self, x: i32) -> usize {
        let last = self.len - 1 - FORE;
        if self.still > 0 && x >= last - SPAN * (self.still as i32 - 1) {
            return if x >= last {
                0
            } else {
                ((last - x + SPAN - 1) / SPAN) as usize
            };
        }
        let (mut lo, mut hi) = (self.still, self.v.len());
        while lo < hi {
            let mid = (lo + hi) / 2;
            if self.v[mid].q + self.moved > x {
                lo = mid + 1;
            } else {
                hi = mid;
            }
        }
        lo
    }

    /// 盖着这一小段的货物
    pub fn covering(&self, cell: i32) -> Option<usize> {
        let i = self.first_at_or_behind(cell + BACK);
        (i < self.v.len() && self.pos(i) >= cell - FORE).then_some(i)
    }

    pub fn cargo(&self, i: usize) -> &Cargo {
        &self.v[i]
    }

    pub fn cargo_mut(&mut self, i: usize) -> &mut Cargo {
        &mut self.v[i]
    }

    /// 拿走第 i 个；它后面堵着的那几个从此又能走
    pub fn remove(&mut self, i: usize) -> Cargo {
        self.turn += 1;
        for j in i + 1..self.still {
            self.v[j].q = self.pos(j) - self.moved;
        }
        self.still = self.still.min(i);
        self.v.remove(i).expect("有这个货物")
    }

    /// 分拣器在 at 这一段取货：[from, from + 5) 里碰到的第一个货物。只有中心到来路那 5 小段、和最前面那一小段碰得到。
    /// 碰不到时给 Err：没有新放上来的货的话，至少这么多帧以后才可能碰到
    pub fn reach(&self, from: i32) -> Result<usize, i32> {
        let a = from.max(0);
        let b = (a + 5).min(self.len);
        let k = self.first_at_or_behind(a - FORE - 1);
        if k > 0 {
            let c = self.pos(k - 1);
            let hit = if a <= c { a.max(c - BACK) } else { c + FORE };
            if hit < b {
                return Ok(k - 1);
            }
        }
        // 后面最近的那个，前沿走到 a 才碰得到；它前面那个（在这一段里又碰不到的）下一帧就可能碰到
        if k > 0 && self.pos(k - 1) - BACK < b {
            return Err(1);
        }
        if k == self.v.len() {
            return Err(i32::MAX);
        }
        Err(((a - self.pos(k) - FORE) / self.speed).max(1))
    }

    /// 出口处等着送走的货物
    pub fn front(&self) -> Option<&Cargo> {
        let c = self.v.front()?;
        (self.still > 0 || self.pos(0) == self.len - 1 - FORE).then_some(c)
    }

    pub fn pop_front(&mut self) -> Cargo {
        self.remove(0)
    }

    /// 不查空当，直接放在 at
    pub fn put(&mut self, at: i32, item: u32, n: i32, inc: i32) {
        self.put_as(self.first_at_or_behind(at), at, item, n, inc);
    }

    fn put_as(&mut self, i: usize, at: i32, item: u32, n: i32, inc: i32) {
        self.turn += 1;
        self.puts += 1;
        if self.only != item {
            self.only = if self.only == 0 { item } else { MIXED };
        }
        let q = at - self.moved;
        self.v.insert(i, Cargo { q, item, n, inc });
    }

    /// 想在 at 放一个：能放就返回真正放的位置和从出口数第几个，要挤的话已经把后面的往来路推开了
    fn make_room(&mut self, at: i32) -> Option<(i32, usize)> {
        if at < BACK || at + FORE >= self.len {
            return None;
        }
        // 前沿被占着就往来路退，最多退 4 小段。i 是退完以后紧挨在后面的那个
        let n = self.v.len();
        let mut x = at;
        let mut i = self.first_at_or_behind(at + FORE + BACK);
        while i < n && self.pos(i) >= x {
            x = self.pos(i) - SPAN;
            if x <= at - 5 {
                return None;
            }
            i += 1;
        }
        // 前面 5 小段里有货：贴着它放
        if i > 0 && x + FORE + 6 < self.len {
            let touch = self.pos(i - 1) - SPAN;
            if touch < x + 5 {
                x = touch;
            }
        }
        if x < BACK {
            return None;
        }
        // 后沿被占着：来路上的空加起来够，就把后面的推开
        let need = if i < n { self.pos(i) + SPAN - x } else { 0 };
        if need <= 0 {
            return Some((x, i));
        }
        let floor = (x + FORE - REACH).max(0);
        let gap = |b: &Self, j: usize| {
            let start = b.pos(j) - BACK;
            let end = if j + 1 < n {
                b.pos(j + 1) + FORE + 1
            } else {
                0
            };
            (start - end.max(floor)).max(0)
        };
        let (mut room, mut j) = (0, i);
        while room < need {
            if j >= n || self.pos(j) - BACK <= floor {
                return None;
            }
            room += gap(self, j);
            j += 1;
        }
        let (mut push, mut j) = (need, i);
        while push > 0 {
            let g = gap(self, j);
            self.v[j].q -= push;
            push -= g.min(push);
            j += 1;
        }
        Some((x, i))
    }

    /// 放一叠，放不下返回 false
    pub fn insert(&mut self, at: i32, item: u32, n: i32, inc: i32) -> bool {
        match self.make_room(at) {
            Some((x, i)) => {
                self.put_as(i, x, item, n, inc);
                true
            }
            None => false,
        }
    }

    /// 会叠层的放法：先补前后挨着的同种货物，还有剩的再放一叠新的。n、inc 是手里剩的
    pub fn insert_piled(&mut self, at: i32, item: u32, max: i32, n: &mut i32, inc: &mut i32) {
        for cell in [at + FORE, at - BACK] {
            if cell >= 0 && cell < self.len {
                if let Some(i) = self.covering(cell) {
                    top_up(&mut self.v[i], item, max, n, inc);
                }
            }
            if *n == 0 {
                return;
            }
        }
        if let Some((x, i)) = self.make_room(at) {
            let k = (*n).min(max);
            *n -= k;
            let part = if *n > 0 {
                (*inc as f64 * k as f64 / (*n + k) as f64 + 0.5).floor() as i32
            } else {
                *inc
            };
            *inc -= part;
            self.put_as(i, x, item, k, part);
        }
    }

    /// 最靠带头的那个货物的后沿（没有货就是带长）
    fn head_edge(&self) -> i32 {
        match self.v.len() {
            0 => self.len,
            n => self.pos(n - 1) - BACK,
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
