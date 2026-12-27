//! 三维走线：src/plan/fold/router.js 的 Router.cutOff、Router.run，图和活（走了几条线、取了几次堆）和 JS 逐字一样；
//! sharp 打开时（要打磨带子的）改用绕开建筑的步数估还有多远，找得快得多，图和 JS 的不一样。打磨（polish、better、shove）JS 没有。
//! 叫的先后：open、每条线 net、（cut_off）、start、照走上一回的 follow、一轮轮 step，成了 straighten、leave_room，path 取走。
//!
//! 一样的前提：价钱的加法先后、堆里同价的先后都照 JS。改了的只是摆法：
//! - 图外面包一圈墙，一格留 8 个高度的位子（0 和 Z+1 往上是墙），找路时不用查出没出界；
//! - 一格要用的数放在一起（[`Cell`]），一次取堆只碰五格；
//! - 取一次堆，四个方向 × 三个高度一口气算完，更便宜的才留下（走不了的是无穷大，自然不会更便宜），分支少，猜错得少；
//! - 一格、一条坡没人用也没撞过时，它的价和 press 无关：每轮只重算碰过的（touched），不用整张重算；
//! - 取堆顶时先一路沉到底、再把末尾那个往上提，落的位置和边沉边比一样。
//!
//! 不越界：格的编号只从 [`Router::own`] 进来，那里查过；墙的价总是无穷大，走不到墙里，墙外那一圈也就碰不到；
//! 堆每取一次最多放 12 个进去，取之前先看位子够不够。
use crate::Clock;

/// 一格留几个高度的位子（1～Z 是真的，别的是墙）
const L: usize = 8;
/// 最多几个高度
pub const MAX_LEVELS: usize = L - 2;
const LEVEL_COST: [f64; MAX_LEVELS] = [1.0, 1.05, 1.5, 1.6, 2.2, 2.4];
pub const SLOPE_COST: f64 = 1.2;
const SLOPE_FREE: f64 = SLOPE_COST + 0.01; // 没人用、没撞过的坡
const TURN_COST: f64 = 0.6;
/// 往终点拉的劲：抢位子时 3，取直用 1
const PULL: f64 = 3.0;
/// 每条线记一份「每格离终点几步」，一共最多记这么多（一个 2 字节）。再多就不开 sharp
const STEPS: usize = 1 << 25;
/// 往终点拉的劲，照绕开建筑的步数估时（sharp）
const PULL_SHARP: f64 = 5.0;
/// 给监测器留位时，最多试几格；为留这一格最多让几条线重走；贴地重走时别人占着的格加几倍的价
const ROOM_TRIES: usize = 6;
const ROOM_MOVES: usize = 4;
const ROOM_PRESS: f64 = 2.0;
/// 线不多过这个数的小图：走一轮便宜，早认输又容易白白大一圈，多走几轮
const FEW: usize = 24;
/// 撞的处数几轮不降就认输；小图的
const STALL: usize = 4;
const STALL_FEW: usize = 8;
/// 第 3 轮起，平均每条线还撞着这么多处就认输（小图不看）。只拦降得太慢的：线多的图头几轮撞上百处很平常，多半后来走得通；
/// 走不通的头几轮撞得反而少，死卡在最后一两处，那是 [`STALL`] 管的
const HOPE: [f64; 10] = [1.8, 0.9, 0.5, 0.4, 0.3, 0.25, 0.22, 0.2, 0.2, 0.15];
/// 取直时的 press
const STRAIGHT: f64 = 1e4;
/// 打磨（trim）时：别人占着的格加几倍的价，一条线最多挤开几条，省不到这么多不算省
const TRIM_PRESS: f64 = 1.0;
const TRIM_MOVES: usize = 4;
const LESS: f64 = 1e-6;
/// 打磨、放喷涂机时往终点拉的劲：比 1 多一点点，差不多贵的先走快到的，少看很多格
const NUDGE: f64 = 1.01;
/// 找路时的零头（坡、站口、终点各加的 0.01）最多算这么多
const SLACK: f64 = 0.5;
const WALL: f64 = f64::INFINITY;
/// 走完的状态，花费记成这个
const DONE: f64 = f64::NEG_INFINITY;
/// 价目表里终点的记号：走进去的价一定比什么都小，留下来再细看（[`Router::enter`]）
const GOAL: f64 = f64::NEG_INFINITY;
/// from 的记号：起点；头一步要平着的起点
const START: u8 = 0x80;
const FLAT: u8 = 0x81;
const NONE: u32 = u32::MAX;
/// 从哪个方向走进来的（行）、再往哪个方向走（列）要加的价：拐弯要钱，不许原地掉头。方向 0 右 1 左 2 上 3 下
const TURN: [[f64; 4]; 4] = [
    [0.0, WALL, TURN_COST, TURN_COST],
    [WALL, 0.0, TURN_COST, TURN_COST],
    [TURN_COST, TURN_COST, 0.0, WALL],
    [TURN_COST, TURN_COST, WALL, 0.0],
];

/// 一格里的数。编号（资源、状态）都是「第几格 × 32 + 段 × 8 + 高度」，见 [`at`]
#[derive(Clone, Copy)]
#[repr(C, align(64))]
struct Cell {
    /// 走进来、走往右的坡、走往上的坡现在要多少钱（坡在这层和上一层之间）
    price: [[f64; L]; 3],
    /// 从哪个方向走到这格哪一层：要多少钱，没走到过是无穷大，走完了是 DONE
    cost: [[f64; L]; 4],
    /// 在第几列第几行（带墙）
    x: u32,
    y: u32,
    _pad: [u64; 3],
    /// 怎么走到的：上一格是从哪个方向进来的（低 2 位）、高度变了几层加 1（再 2 位）
    from: [[u8; L]; 4],
}
const EMPTY_CELL: Cell = Cell { price: [[WALL; L], [SLOPE_FREE; L], [SLOPE_FREE; L]], cost: [[WALL; L]; 4], x: 0, y: 0, _pad: [0; 3], from: [[0; L]; 4] };

/// 编号：第几格、第几段（资源：0 格 1 往右的坡 2 往上的坡；状态：走进来的方向）、高度
#[inline(always)]
const fn id(cell: usize, part: usize, k: usize) -> usize {
    cell << 5 | part << 3 | k
}
/// 编号 → 第几格、第几段、高度
#[inline(always)]
const fn at(id: usize) -> (usize, usize, usize) {
    (id >> 5, id >> 3 & 3, id & 7)
}

/// 一条线的一头可以在哪
#[derive(Clone, Copy, Debug)]
struct End {
    /// 哪一格（自己的编号，见 [`Router::own`]）
    node: u32,
    /// 起点：往哪边出发；终点：只能从哪个方向进来（-1 是都行）
    dir: i32,
    /// 终点：不能从这个方向进来（-1 是没有）
    not: i32,
    /// 头一步（末一步）要平着
    flat: bool,
    cost: f64,
    /// 占的站口（资源的编号，没有是 NONE）
    port: u32,
}

#[derive(Clone, Debug)]
struct Net {
    /// 在 ends 里从第几个到第几个
    src: (u32, u32),
    dst: (u32, u32),
    length: f64,
}

/// 一条线两头的样子（[`Router::tips`]）
pub struct Tips {
    src: (u32, u32),
    dst: (u32, u32),
    a: End,
    z: End,
}

/// 走好的一条：经过的格、占的资源、用了哪个起点和终点（自己那几个里的第几个）、同一格走没走两次
#[derive(Clone, Debug, Default)]
pub struct Path {
    cells: Vec<u32>,
    res: Vec<u32>,
    from: u32,
    to: u32,
    twice: bool,
    /// 走过没有；是不是上一回的原样照搬（已经直了，不用再取直）
    found: bool,
    kept: bool,
}

/// 堆里的一个：估的总价、状态。价照 f64 的位当整数存：都不是负的，比大小一样，整数比得快
#[derive(Clone, Copy)]
#[repr(C)]
struct Item {
    f: u64,
    s: u64,
}
/// 四个一排：堆里一个的两个孩子、四个孙子总在同一排里
#[derive(Clone, Copy)]
#[repr(C, align(64))]
struct Four([Item; 4]);
const EMPTY_FOUR: Four = Four([Item { f: 0, s: 0 }; 4]);

/// 一个去处：走到那要多少钱、估的总价、状态、怎么走到的
#[derive(Clone, Copy)]
struct Found {
    c: f64,
    f: f64,
    s: u32,
    from: u32,
}

/// 一轮以后怎么样
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Step {
    /// 第几条线没路
    Dead(usize),
    /// 都不撞了
    Clear,
    /// 老是分不开，算了
    Stuck,
    /// 还撞着，再来一轮（调用方先看活干够了没有）
    More,
}

/// 一次走线的全部东西。大数组留着给下一次用
#[derive(Default)]
pub struct Router {
    w: usize,
    h: usize,
    z: usize,
    /// 带墙的一行几格
    w2: usize,
    cells: Vec<Cell>,
    /// 站口从几号起；一共几样资源
    first_port: usize,
    count: usize,
    /// 每格没人用时的价（同一格一层的编号去掉段），墙是无穷大
    base: Vec<f64>,
    /// 每样资源现在几条线在用、撞过的加价
    used: Vec<u8>,
    history: Vec<f32>,
    /// 这次走线里 used、history 动过的
    touched: Vec<u32>,
    is_touched: Vec<bool>,
    /// 这一次找路写过 cost 的状态，走完照它还原
    wrote: Vec<u32>,
    heap: Vec<Four>,
    /// 每列、每行离终点还有多远（乘过劲）
    far_x: Vec<f64>,
    far_y: Vec<f64>,
    /// 照绕开建筑实际要走几格估（只有 Rust 有，开叠带打磨时用；不开就和 JS 一样照直线估）
    pub sharp: bool,
    /// 每条线的终点离每格几步，量过没有；量的时候排着队的格
    steps: Vec<u16>,
    known: Vec<bool>,
    todo: Vec<u32>,
    ends: Vec<End>,
    nets: Vec<Net>,
    order: Vec<u32>,
    paths: Vec<Path>,
    /// 刚走出来的那条
    fresh: Path,
    /// 一格走没走过、一样资源记没记过，都用号认
    mark: Vec<u32>,
    mark_no: u32,
    press: f64,
    round: usize,
    least: usize,
    stall: usize,
    /// 找路时估的总价过了这个数就不找了（打磨、放喷涂机用；平时是无穷大）
    limit: f64,
    /// 打磨用：换过几回、每回空出来的格在哪列哪行；每条线两种找法各在第几回以后看过（0 是没看过）
    clock: u32,
    freed: Vec<(u32, u32, u32)>,
    seen: [Vec<u32>; 2],
    /// 每格在第几片空地（cut_off），编号同 base
    region: Vec<u32>,
    /// 撞着的资源，按先碰到的先后
    bad: Vec<u32>,
    /// 账：走了几条线、从堆里取了几次
    pub finds: u32,
    pub pops: u32,
}

impl Router {
    /// 大数组超过 most 字节就全还掉，下一张图重新要
    pub fn trim(&mut self, most: usize) {
        fn bytes<T>(v: &Vec<T>) -> usize {
            v.capacity() * std::mem::size_of::<T>()
        }
        let all = bytes(&self.cells) + bytes(&self.base) + bytes(&self.used) + bytes(&self.history) + bytes(&self.is_touched) + bytes(&self.mark) + bytes(&self.region) + bytes(&self.heap) + bytes(&self.steps);
        if all > most {
            *self = Router::default();
        }
    }

    /// 开一张 w×h 格、z 个高度、另有 ports 个站口的图。block 是走不了的格（JS 的编号：高度 × 格数 + 行 × w + 列）。尺寸不对返回 false
    pub fn open(&mut self, w: usize, h: usize, z: usize, ports: usize, block: &[u8]) -> bool {
        if w == 0 || h == 0 || z == 0 || z > MAX_LEVELS || block.len() != w * h * z {
            return false;
        }
        self.sharp = false; // 上一张图开着的别留给这一张
        // 上一张图动过的先还原
        for &r in &self.touched {
            let r = r as usize;
            self.used[r] = 0;
            self.history[r] = 0.0;
            self.is_touched[r] = false;
            if r < self.first_port {
                let (c, part, k) = at(r);
                self.cells[c].price[part][k] = SLOPE_FREE; // 格的价下面整张重填
            }
        }
        self.touched.clear();
        let (w2, h2) = (w + 2, h + 2);
        if (w2, h2) != (self.w2, self.h + 2) {
            self.cells.resize(w2 * h2, EMPTY_CELL);
            for (i, c) in self.cells.iter_mut().enumerate() {
                (c.x, c.y) = ((i % w2) as u32, (i / w2) as u32);
            }
            self.base.resize(w2 * h2 * L, WALL);
        }
        (self.w, self.h, self.z, self.w2) = (w, h, z, w2);
        self.first_port = id(w2 * h2, 0, 0);
        self.count = self.first_port + ports;
        if self.used.len() < self.count {
            self.used.resize(self.count, 0);
            self.history.resize(self.count, 0.0);
            self.is_touched.resize(self.count, false);
            self.mark.resize(self.count, 0);
        }
        self.base.fill(WALL);
        let area = w * h;
        for k in 0..z {
            for y in 0..h {
                let row = &block[k * area + y * w..][..w];
                let first = (y + 1) * w2 + 1;
                for (x, &b) in row.iter().enumerate() {
                    if b == 0 {
                        self.base[(first + x) * L + k + 1] = LEVEL_COST[k];
                    }
                }
            }
        }
        self.price_ground();
        self.ends.clear();
        self.nets.clear();
        true
    }

    /// 格的价都当没人用
    fn price_ground(&mut self) {
        for (c, b) in self.cells.iter_mut().zip(self.base.as_chunks().0) {
            c.price[0] = *b;
        }
    }

    /// JS 的格编号 → 自己的；不在图里是 None
    fn own(&self, node: f64) -> Option<u32> {
        let area = self.w * self.h;
        // 负数、NaN 转成 usize 都是 0，先挡掉
        if !(node >= 0.0) || node as usize >= area * self.z {
            return None;
        }
        let node = node as usize;
        let r = node % area;
        Some(id((r / self.w + 1) * self.w2 + r % self.w + 1, 0, node / area + 1) as u32)
    }

    /// 自己的格编号 → JS 的；坡给它所在那格的地面
    fn node_of(&self, r: u32) -> usize {
        let (c, part, k) = at(r as usize);
        let k = if part == 0 { k - 1 } else { 0 };
        (k * self.h + c / self.w2 - 1) * self.w + c % self.w2 - 1
    }

    /// 加一条线。src、dst 每头 [格, 方向, 不许的方向, 平不平, 加价, 站口]，见 End，没有的给 -1。编号不对返回 false
    pub fn net(&mut self, length: f64, src: &[[f64; 6]], dst: &[[f64; 6]]) -> bool {
        let from = self.ends.len();
        if src.is_empty() || dst.is_empty() {
            return false;
        }
        for v in src.iter().chain(dst) {
            let Some(node) = self.own(v[0]) else {
                return false;
            };
            let port = if v[5] < 0.0 { NONE } else { (self.first_port + v[5] as usize) as u32 };
            if port != NONE && port as usize >= self.count {
                return false;
            }
            self.ends.push(End { node, dir: v[1] as i32, not: v[2] as i32, flat: v[3] != 0.0, cost: v[4], port });
        }
        let mid = from + src.len();
        if self.ends[from..mid].iter().any(|s| !(0..4).contains(&s.dir)) {
            return false;
        }
        self.nets.push(Net { src: (from as u32, mid as u32), dst: (mid as u32, self.ends.len() as u32), length });
        true
    }

    /// 空着的格连成几片，每格记着是第几片（挡着的是 0）
    fn flood(&mut self) {
        let w2 = self.w2 as isize;
        let region = &mut self.region;
        region.clear();
        region.resize(self.base.len(), 0);
        // 每格还有哪几个高度没走到，一位一个；同一格的几个高度一起往外走
        let mut left: Vec<u8> = self.base.as_chunks::<L>().0.iter().map(|b| (0..L).fold(0, |m, k| m | ((b[k] != WALL) as u8) << k)).collect();
        let mut todo: Vec<(u32, u8)> = Vec::new();
        let mut no = 0;
        let mut reach = |r: usize, mut m: u8, no: u32| {
            while m != 0 {
                region[r * L + m.trailing_zeros() as usize] = no;
                m &= m - 1;
            }
        };
        for s in 0..left.len() {
            while left[s] != 0 {
                let first = left[s] & left[s].wrapping_neg();
                no += 1;
                left[s] ^= first;
                reach(s, first, no);
                todo.push((s as u32, first));
                while let Some((r, m)) = todo.pop() {
                    let near = m | m << 1 | m >> 1; // 一步最多差一层
                    for step in [1, -1, w2, -w2] {
                        let to = (r as isize + step) as usize; // 图外面包着墙，不会出界
                        let new = left[to] & near;
                        if new != 0 {
                            left[to] ^= new;
                            reach(to, new, no);
                            todo.push((to as u32, new));
                        }
                    }
                }
            }
        }
    }

    /// 走线前先挑出没路的线：两头不在同一片空地上。返回第几条
    pub fn cut_off(&mut self) -> Option<usize> {
        self.flood();
        let mut out = Vec::new(); // 起点头一步踩得到的几片空地；挡着的格记它自己：可能正是终点
        (0..self.nets.len()).find(|&i| {
            let net = &self.nets[i];
            let src = &self.ends[net.src.0 as usize..net.src.1 as usize];
            let dst = &self.ends[net.dst.0 as usize..net.dst.1 as usize];
            out.clear();
            for s in src {
                self.around(s, 1, |d| if s.flat { d == s.dir } else { d != s.dir ^ 1 }, |m| {
                    out.push(match self.region[m] {
                        0 => (true, m as u32),
                        no => (false, no),
                    });
                    false
                });
            }
            let cell = |e: &End| {
                let (c, _, k) = at(e.node as usize);
                (c * L + k) as u32
            };
            let reach = |t: &End| {
                let beside = out.contains(&(true, cell(t)));
                self.around(t, -1, |d| (t.dir < 0 || d == t.dir) && d != t.not, |m| {
                    beside || src.iter().any(|s| cell(s) == m as u32) || (self.region[m] != 0 && out.contains(&(false, self.region[m])))
                })
            };
            !dst.iter().any(reach)
        })
    }

    /// 线的一头 e 旁边、头一步（末一步）能踩的几格（base 的编号），一格格问 ask，有一格说行就停。
    /// way 1 是往外走、-1 是往回看，go(d) 说方向 d 行不行
    fn around(&self, e: &End, way: isize, go: impl Fn(i32) -> bool, mut ask: impl FnMut(usize) -> bool) -> bool {
        let (c, _, k) = at(e.node as usize);
        let ks = if e.flat { k..=k } else { (k - 1).max(1)..=(k + 1).min(self.z) };
        for (d, step) in [1, -1, self.w2 as isize, -(self.w2 as isize)].into_iter().enumerate() {
            let to = (c as isize + step * way) as usize;
            let (x, y) = (to % self.w2, to / self.w2);
            let inside = (1..=self.w).contains(&x) && (1..=self.h).contains(&y);
            if inside && go(d as i32) && ks.clone().any(|q| ask(to * L + q)) {
                return true;
            }
        }
        false
    }

    /// 线都加完了，起头。doubt：上一回没路的那条，先走它
    pub fn start(&mut self, doubt: Option<usize>) {
        let n = self.nets.len();
        self.order.clear();
        self.order.extend(0..n as u32);
        let nets = &self.nets;
        self.order.sort_by(|&a, &b| {
            let late = |i: u32| Some(i as usize) != doubt;
            late(a).cmp(&late(b)).then(nets[a as usize].length.total_cmp(&nets[b as usize].length)) // 短的先走
        });
        if self.paths.len() < n {
            self.paths.resize_with(n, Path::default);
        }
        for p in &mut self.paths[..n] {
            p.found = false;
        }
        self.press = 0.6;
        self.round = 0;
        self.least = usize::MAX;
        self.stall = 0;
        self.bad.clear();
        self.finds = 0;
        self.pops = 0;
        self.limit = f64::INFINITY;
        self.clock = 1;
        self.freed.clear();
        for l in &mut self.seen {
            l.clear();
            l.resize(n, 0);
        }
        self.known.clear();
        self.known.resize(n, false);
        let steps = n * self.cells.len();
        self.sharp &= steps <= STEPS;
        if self.sharp && self.steps.len() < steps {
            self.steps.resize(steps, 0);
        }
    }

    /// 第 i 条线的终点离每格至少几步：只有每一层都走不了的格才算挡着
    #[inline(never)]
    fn measure(&mut self, i: usize) {
        self.known[i] = true;
        let size = self.cells.len();
        let far = &mut self.steps[i * size..][..size];
        far.fill(u16::MAX);
        let todo = &mut self.todo;
        todo.clear();
        let side = [1, -1, self.w2 as isize, -(self.w2 as isize)];
        let base = self.base.as_chunks::<L>().0;
        let open = |c: usize| base[c].iter().any(|&v| v != WALL);
        let net = &self.nets[i];
        let dst = &self.ends[net.dst.0 as usize..net.dst.1 as usize];
        for t in dst {
            far[at(t.node as usize).0] = 0;
        }
        for t in dst {
            let c = at(t.node as usize).0;
            for (d, step) in side.into_iter().enumerate() {
                let from = (c as isize - step) as usize;
                if (t.dir < 0 || t.dir == d as i32) && t.not != d as i32 && far[from] == u16::MAX && open(from) {
                    far[from] = 1;
                    todo.push(from as u32);
                }
            }
        }
        let mut next = 0;
        while let Some(&c) = todo.get(next) {
            next += 1;
            let n = far[c as usize] + 1;
            for step in side {
                let to = (c as isize + step) as usize;
                if far[to] == u16::MAX && open(to) {
                    far[to] = n;
                    todo.push(to as u32);
                }
            }
        }
    }

    /// 第 i 条线照上一回的走（start 之后、step 之前）：用第几个起点、第几个终点，经过的格（JS 的编号）；straight 上一回取直过，不用再取。数不对返回 false
    pub fn follow(&mut self, i: usize, from: usize, to: usize, cells: &[f64], straight: bool) -> bool {
        let Some(net) = self.nets.get(i) else {
            return false;
        };
        let (src, dst) = (net.src.0 as usize..net.src.1 as usize, net.dst.0 as usize..net.dst.1 as usize);
        if from >= src.len() || to >= dst.len() || cells.is_empty() {
            return false;
        }
        let ports = [self.ends[src.start + from].port, self.ends[dst.start + to].port];
        let mut p = Path { from: from as u32, to: to as u32, found: true, kept: straight, ..Path::default() };
        for (j, &v) in cells.iter().enumerate() {
            let Some(n) = self.own(v) else {
                return false;
            };
            if j > 0 && j + 1 < cells.len() {
                p.res.push(n);
            }
            if let Some(&last) = p.cells.last() {
                let ((a, _, ka), (b, _, kb)) = (at(last as usize), at(n as usize));
                let step = b as isize - a as isize;
                if (step.abs() != 1 && step.abs() != self.w2 as isize) || ka.abs_diff(kb) > 1 {
                    return false;
                }
                if ka != kb {
                    p.res.push(id(a.min(b), if step.abs() == 1 { 1 } else { 2 }, ka.min(kb)) as u32);
                }
            }
            p.cells.push(n);
        }
        p.res.extend(ports.into_iter().filter(|&x| x != NONE));
        self.paths[i] = p;
        self.take(i, 1);
        true
    }

    pub fn nets(&self) -> usize {
        self.nets.len()
    }
    /// 一层几格
    pub fn area(&self) -> usize {
        self.w * self.h
    }

    fn touch(&mut self, r: u32) {
        if !self.is_touched[r as usize] {
            self.is_touched[r as usize] = true;
            self.touched.push(r);
        }
    }

    /// 格、坡 r 的价照现在的 press、几条线在用、撞过几次重算；站口的价不进表（toll）
    fn set_price(&mut self, r: usize) {
        if r >= self.first_port {
            return;
        }
        let u = self.press * self.used[r] as f64;
        let hot = self.history[r] as f64;
        let (c, part, k) = at(r);
        self.cells[c].price[part][k] = if part > 0 { SLOPE_COST + (0.01 + hot) * (1.0 + u) + u } else { (self.base[c * L + k] + hot) * (1.0 + u) };
    }

    /// 站口的价：越挤越贵
    fn toll(&self, r: u32) -> f64 {
        let u = self.press * self.used[r as usize] as f64;
        (0.01 + self.history[r as usize] as f64) * (1.0 + u) + u
    }

    /// 挤的价（press）或者撞过的加价变了：碰过的重算，别的价没变
    fn reprice(&mut self, press: f64) {
        self.press = press;
        for i in 0..self.touched.len() {
            self.set_price(self.touched[i] as usize);
        }
    }

    /// 撞过的加价不算了，press 换成新的
    fn new_prices(&mut self, press: f64) {
        for &r in &self.touched {
            self.history[r as usize] = 0.0;
        }
        self.reprice(press);
    }

    fn claim(&mut self, path: &Path, n: u8) {
        for &r in &path.res {
            self.touch(r);
            self.used[r as usize] = self.used[r as usize].wrapping_add(n);
            self.set_price(r as usize);
        }
    }
    /// 第 i 条线占上（1）、让开（u8::MAX，就是减一）
    fn take(&mut self, i: usize, n: u8) {
        let p = std::mem::take(&mut self.paths[i]);
        self.claim(&p, n);
        self.paths[i] = p;
    }

    fn next_mark(&mut self) -> u32 {
        if self.mark_no == u32::MAX {
            self.mark.fill(0);
            self.mark_no = 0;
        }
        self.mark_no += 1;
        self.mark_no
    }

    /// 走第 i 条线，走出来的放在 fresh；没路返回 false
    fn find(&mut self, i: usize, pull: f64) -> bool {
        self.finds += 1;
        let net = self.nets[i].clone();
        let dst = net.dst.0 as usize..net.dst.1 as usize;
        let (mut x0, mut x1, mut y0, mut y1) = (usize::MAX, 0, usize::MAX, 0);
        for t in &self.ends[dst.clone()] {
            let (c, _, k) = at(t.node as usize);
            self.cells[c].price[0][k] = GOAL;
            let (x, y) = (c % self.w2, c / self.w2);
            (x0, x1, y0, y1) = (x0.min(x), x1.max(x), y0.min(y), y1.max(y));
        }
        let end = if self.sharp {
            if !self.known[i] {
                self.measure(i);
            }
            // 起点那格多半挡着：照旁边的算
            let far = &mut self.steps[i * self.cells.len()..][..self.cells.len()];
            for s in &self.ends[net.src.0 as usize..net.src.1 as usize] {
                let c = at(s.node as usize).0;
                if far[c] == u16::MAX {
                    far[c] = [c - 1, c + 1, c - self.w2, c + self.w2].map(|q| far[q]).into_iter().min().unwrap_or(0).saturating_add(1);
                }
            }
            self.walk::<true>(&net, i, pull)
        } else {
            // 两边分开乘再加，和先加再乘一样：都是不大的整数
            let far = |n: usize, a: usize, b: usize| (0..n).map(move |v| (a.saturating_sub(v) + v.saturating_sub(b)) as f64 * pull);
            self.far_x.clear();
            self.far_x.extend(far(self.w2, x0, x1));
            self.far_y.clear();
            self.far_y.extend(far(self.h + 2, y0, y1));
            self.walk::<false>(&net, i, pull)
        };
        if let Some(s) = end {
            self.trace(&net, s);
        }
        for s in self.wrote.drain(..) {
            let (c, d, k) = at(s as usize);
            self.cells[c].cost[d][k] = WALL;
        }
        for j in dst {
            self.set_price(self.ends[j].node as usize);
        }
        if end.is_some() && self.fresh.twice {
            // 同一格走了两次：那几格加价
            let p = std::mem::take(&mut self.fresh);
            for &n in &p.cells {
                self.touch(n);
                self.history[n as usize] = (self.history[n as usize] as f64 + 1.0) as f32;
                self.set_price(n as usize);
            }
            self.fresh = p;
        }
        end.is_some()
    }

    /// 从几个起点往终点找，返回走到终点的那个状态。终点的价已经标成 GOAL。SHARP：离终点多远照 steps，不然照 far_x、far_y
    #[inline(never)]
    fn walk<const SHARP: bool>(&mut self, net: &Net, i: usize, pull: f64) -> Option<u32> {
        let mut n = 0usize; // 堆里几个
        let size = self.cells.len();
        let steps = if SHARP { self.steps[i * size..][..size].as_ptr() } else { std::ptr::null() };
        for j in net.src.0..net.src.1 {
            let s = self.ends[j as usize];
            let (c, _, k) = at(s.node as usize);
            let d = s.dir as usize;
            let cost = s.cost + if s.port == NONE { 0.0 } else { self.toll(s.port) };
            self.room_for(n);
            let cell = &mut self.cells[c];
            let old = cell.cost[d][k];
            if old <= cost {
                continue;
            }
            cell.from[d][k] = if s.flat || (old < WALL && cell.from[d][k] == FLAT) { FLAT } else { START };
            cell.cost[d][k] = cost;
            // 安全：c 在图里
            let f = cost + if SHARP { unsafe { *steps.add(c) as f64 * pull } } else { self.far_x[cell.x as usize] + self.far_y[cell.y as usize] };
            let s = id(c, d, k) as u32;
            self.wrote.push(s);
            // 安全：位子刚看过够
            unsafe { push(self.heap.as_mut_ptr() as *mut Item, &mut n, f, s) };
        }
        let mut pops = 0u32;
        let mut end = None;
        let cells = self.cells.as_mut_ptr();
        let (far_x, far_y) = (self.far_x.as_ptr(), self.far_y.as_ptr());
        let row = self.w2 as isize;
        let mut found = [Found { c: 0.0, f: 0.0, s: 0, from: 0 }; 13];
        while n > 0 {
            self.room_for(n);
            let heap = self.heap.as_mut_ptr() as *mut Item;
            // 安全：heap 够放 n + 12 个；状态都是下面推进去的，在图里面（1～w 列、1～h 行、1～Z 层）；墙的价是无穷大，不会推进去，
            // 图里的格往外一步、往上下一层都还在 cells 里
            unsafe {
                if f64::from_bits((*heap.add(1)).f) > self.limit {
                    break;
                }
                let state = pop(heap, &mut n) as usize;
                let (r, came, k) = at(state);
                debug_assert!(r > self.w2 && r + self.w2 < self.cells.len() && (1..=self.z).contains(&k) && n + 12 < self.heap.len() * 4);
                let cell = cells.add(r);
                let c0 = (*cell).cost[came][k];
                if c0 == DONE {
                    continue;
                }
                (*cell).cost[came][k] = DONE;
                pops += 1;
                let from = (*cell).from[came][k];
                if from < START && (*cell).price[0][k] == GOAL {
                    end = Some(state as u32);
                    break;
                }
                let turn = TURN.get_unchecked(came);
                let (hx, hy) = if SHARP { (far_x, far_y) } else { (far_x.add((*cell).x as usize), far_y.add((*cell).y as usize)) };
                let mut m = 0;
                // 往 d 走一格，h 是那格离终点多远，slope 是坡在哪格的第几段
                macro_rules! go {
                    ($d:literal, $step:expr, $h:expr, $slope:expr, $part:literal) => {{
                        let to = cells.offset(r as isize + $step);
                        let c1 = c0 + turn[$d];
                        let h = if SHARP { *steps.offset(r as isize + $step) as f64 * pull } else { $h };
                        let price = (*to).price[0].as_ptr().add(k);
                        let slope = (*$slope(to)).price[$part].as_ptr().add(k);
                        let cost = (*to).cost[$d].as_ptr().add(k);
                        let s = id((r as isize + $step) as usize, $d, k) as u32;
                        // 往下半层、平着、往上半层
                        let mut see = |c: f64, q: isize| {
                            *found.get_unchecked_mut(m) = Found { c, f: c + h, s: s.wrapping_add_signed(q as i32), from: came as u32 | ((q + 1) as u32) << 2 };
                            m += (c < *cost.offset(q)) as usize; // 走不了的是无穷大，走完的是负无穷，都不会更小
                        };
                        see(c1 + *price.sub(1) + *slope.sub(1), -1);
                        see(c1 + *price, 0);
                        see(c1 + *price.add(1) + *slope, 1);
                    }};
                }
                let here = |_: *mut Cell| cell;
                let there = |to: *mut Cell| to;
                go!(0, 1, *hx.add(1) + *hy, here, 1);
                go!(1, -1, *hx.sub(1) + *hy, there, 1);
                go!(2, row, *hx + *hy.add(1), here, 2);
                go!(3, -row, *hx + *hy.sub(1), there, 2);
                debug_assert!(m <= 12);
                for x in found.get_unchecked(..m) {
                    let Found { mut c, mut f, s, from: how } = *x;
                    let (r2, d, k2) = at(s as usize);
                    if from == FLAT && (d != came || k2 != k) {
                        continue;
                    }
                    let to = cells.add(r2);
                    if c == GOAL {
                        // 走进终点：价另算
                        let slope = match k2 as isize - k as isize {
                            0 => 0.0,
                            q => (*if d & 1 == 1 { to } else { cell }).price[1 + (d >> 1)][k.wrapping_add_signed(q.min(0))],
                        };
                        c = self.enter(net, id(r2, 0, k2) as u32, c0 + turn[d], d as i32, k2 != k) + slope;
                        f = c + if SHARP { *steps.add(r2) as f64 * pull } else { *far_x.add((*to).x as usize) + *far_y.add((*to).y as usize) };
                        if (*to).cost[d][k2] <= c {
                            continue;
                        }
                    }
                    (*to).cost[d][k2] = c;
                    (*to).from[d][k2] = how as u8;
                    self.wrote.push(s);
                    push(heap, &mut n, f, s);
                }
            }
        }
        self.pops += pops;
        end
    }

    /// 已经花了 c、再走进终点 node 一共多少，不许这样进的是无穷大。d 往哪走，tilt 高度变没变
    #[cold]
    fn enter(&self, net: &Net, node: u32, c: f64, d: i32, tilt: bool) -> f64 {
        // 同一格有几个终点的，后面的算
        let Some(t) = self.ends[net.dst.0 as usize..net.dst.1 as usize].iter().rfind(|t| t.node == node) else {
            return WALL;
        };
        if (t.dir >= 0 && t.dir != d) || t.not == d || (t.flat && tilt) {
            WALL
        } else if t.port == NONE {
            c + 0.01
        } else {
            c + 0.01 + self.toll(t.port)
        }
    }

    /// 堆里有 n 个时，再放得下 12 个（一次最多放 4 个方向 × 3 个高度）；不够就加一倍
    #[inline(always)]
    fn room_for(&mut self, n: usize) {
        if n + 12 + 1 > self.heap.len() * 4 {
            self.heap.resize((self.heap.len() * 2).max(1 << 12), EMPTY_FOUR);
        }
    }

    /// 从终点倒着找回整条线，放在 fresh
    #[inline(never)]
    fn trace(&mut self, net: &Net, end: u32) {
        let mut p = std::mem::take(&mut self.fresh);
        p.cells.clear();
        p.res.clear();
        (p.twice, p.found, p.kept) = (false, true, false);
        let mark = self.next_mark();
        let mut s = end as usize;
        loop {
            let (c, d, k) = at(s);
            let node = id(c, 0, k);
            p.twice |= self.mark[node] == mark;
            self.mark[node] = mark;
            p.cells.push(node as u32);
            let from = self.cells[c].from[d][k] as usize;
            if from >= START as usize {
                break;
            }
            let c0 = match d {
                0 => c - 1,
                1 => c + 1,
                2 => c - self.w2,
                _ => c + self.w2,
            };
            let k0 = k + 1 - (from >> 2);
            if k0 != k {
                p.res.push(id(if d & 1 == 1 { c } else { c0 }, 1 + (d >> 1), k.min(k0)) as u32);
            }
            s = id(c0, from & 3, k0);
        }
        let last = p.cells[0];
        p.cells.reverse();
        if p.cells.len() > 2 {
            p.res.extend_from_slice(&p.cells[1..p.cells.len() - 1]); // 两头的格是别人的（段、站口），不算
        }
        let src = &self.ends[net.src.0 as usize..net.src.1 as usize];
        let dst = &self.ends[net.dst.0 as usize..net.dst.1 as usize];
        p.from = src.iter().position(|e| e.node == p.cells[0]).unwrap_or(0) as u32;
        p.to = dst.iter().rposition(|e| e.node == last).unwrap_or(0) as u32;
        for port in [src[p.from as usize].port, dst[p.to as usize].port] {
            if port != NONE {
                p.res.push(port);
            }
        }
        self.fresh = p;
    }

    /// 第 i 条线换成刚走出来的那条
    fn keep(&mut self, i: usize) {
        std::mem::swap(&mut self.paths[i], &mut self.fresh);
    }

    /// 走一轮（JS 的 run 里那个循环的一回，stop() 归调用方问）
    pub fn step(&mut self) -> Step {
        let n = self.nets.len();
        self.reprice(self.press);
        let round = self.round;
        self.round += 1;
        let again = |i: usize| if round == 0 { !self.paths[i].found } else { self.hit(i) };
        let todo: Vec<u32> = self.order.iter().copied().filter(|&i| again(i as usize)).collect();
        for &i in &todo {
            let i = i as usize;
            if round > 0 {
                self.take(i, u8::MAX);
            }
            if !self.find(i, if self.sharp { PULL_SHARP } else { PULL }) {
                return Step::Dead(i);
            }
            self.keep(i);
            self.take(i, 1);
        }
        let twice = self.paths[..n].iter().any(|p| p.twice);
        self.bad.clear();
        let mark = self.next_mark();
        for p in &self.paths[..n] {
            for &r in &p.res {
                if self.used[r as usize] > 1 && self.mark[r as usize] != mark {
                    self.mark[r as usize] = mark;
                    self.bad.push(r);
                }
            }
        }
        if self.bad.is_empty() && !twice {
            return Step::Clear;
        }
        for &r in &self.bad {
            let r = r as usize;
            self.history[r] = (self.history[r] as f64 + 0.8 * (self.used[r] as f64 - 1.0)) as f32;
        }
        self.press = (self.press * 1.35).min(60.0);
        let few = n <= FEW;
        if self.bad.len() < self.least {
            self.least = self.bad.len();
            self.stall = 0;
        } else {
            self.stall += 1;
            if self.stall > if few { STALL_FEW } else { STALL } {
                return Step::Stuck;
            }
        }
        if !few && round > 1 && self.least as f64 > HOPE[(round - 2).min(HOPE.len() - 1)] * n as f64 {
            return Step::Stuck;
        }
        Step::More
    }

    /// 第 i 条还撞着，或者自己绕回来了
    pub fn hit(&self, i: usize) -> bool {
        let p = &self.paths[i];
        p.twice || p.res.iter().any(|&r| self.used[r as usize] > 1)
    }

    /// 还撞着几处、在哪几格（JS 的编号，坡是它所在那格的地面，站口不算）
    pub fn clashes(&self) -> (usize, impl Iterator<Item = usize> + '_) {
        (self.bad.len(), self.bad.iter().filter(|&&r| (r as usize) < self.first_port).map(|&r| self.node_of(r)))
    }

    /// 都不撞了，一条条单独重走一遍取直
    pub fn straighten(&mut self) {
        self.new_prices(STRAIGHT);
        for j in 0..self.order.len() {
            let i = self.order[j] as usize;
            if self.paths[i].kept {
                continue; // 上一回已经直了
            }
            self.take(i, u8::MAX);
            if self.find(i, 1.0) && !self.fresh.twice && self.free(&self.fresh) {
                self.keep(i);
            }
            self.take(i, 1);
        }
    }

    /// 只看自己、当没人挡着，走好的第 i 条线多少钱：格、坡、拐弯
    fn worth(&self, i: usize, p: &Path) -> f64 {
        let net = &self.nets[i];
        let (src, dst) = (&self.ends[net.src.0 as usize + p.from as usize], &self.ends[net.dst.0 as usize + p.to as usize]);
        let mut sum = src.cost + dst.cost;
        let mut came = src.dir as usize;
        for (j, w) in p.cells.windows(2).enumerate() {
            let ((a, _, ka), (b, _, kb)) = (at(w[0] as usize), at(w[1] as usize));
            let d = match b as isize - a as isize {
                1 => 0,
                -1 => 1,
                v if v > 0 => 2,
                _ => 3,
            };
            sum += if d == came { 0.0 } else { TURN_COST } + if ka == kb { 0.0 } else { SLOPE_COST };
            if j + 2 < p.cells.len() {
                sum += self.base[b * L + kb];
            }
            came = d;
        }
        sum
    }

    /// 第 i 条线从 old 换走了：空出来的格记下来，挨得着的线再看一眼。它自己刚看过
    fn moved(&mut self, i: usize, old: &Path, both: bool) {
        self.clock += 1;
        self.freed.extend(old.cells.iter().map(|&n| {
            let c = &self.cells[at(n as usize).0];
            (self.clock, c.x, c.y)
        }));
        self.seen[0][i] = self.clock;
        self.seen[1][i] = if both { self.clock } else { 0 };
    }
    /// 第 i 条线照第 way 种找法再找一遍，有没有可能更便宜：没看过的看它是不是已经最短；看过的看后来空出来的格，从那儿绕过去会不会更短
    fn may(&self, way: usize, i: usize) -> bool {
        let net = &self.nets[i];
        let now = self.worth(i, &self.paths[i]) - LESS;
        let spot = |e: &End| {
            let (c, _, k) = at(e.node as usize);
            (self.cells[c].x, self.cells[c].y, k)
        };
        let src = &self.ends[net.src.0 as usize..net.src.1 as usize];
        let dst = &self.ends[net.dst.0 as usize..net.dst.1 as usize];
        let since = self.seen[way][i];
        if since == 0 {
            return src.iter().map(spot).any(|a| {
                dst.iter().map(spot).any(|b| {
                    let (x, y) = (a.0.abs_diff(b.0), a.1.abs_diff(b.1));
                    let turn = if x > 0 && y > 0 { TURN_COST } else { 0.0 };
                    (x + y) as f64 - 1.0 + turn + a.2.abs_diff(b.2) as f64 * SLOPE_COST < now
                })
            });
        }
        self.freed.iter().rev().take_while(|f| f.0 > since).any(|&(_, x, y)| {
            let near = |l: &[End]| l.iter().map(spot).map(|a| a.0.abs_diff(x) + a.1.abs_diff(y)).min().unwrap_or(0);
            (near(src) + near(dst)) as f64 - 1.0 < now
        })
    }
    /// 第 i 条线（让开着的）找一条不比现在贵的
    fn better(&mut self, i: usize) -> bool {
        self.limit = self.worth(i, &self.paths[i]) * NUDGE + SLACK;
        let ok = self.find(i, NUDGE) && !self.fresh.twice;
        self.limit = f64::INFINITY;
        ok
    }

    /// 都不撞了，再打磨：一条条重走，能便宜就换；还绕路的，让挡着它的几条（最多 [`TRIM_MOVES`] 条）让开重走，加起来便宜才换。
    /// 只来一遍，多来几遍省不下来；clock 到点了就停。看过、旁边又没空出格来的不再看
    pub fn polish(&mut self, clock: Clock) {
        self.polish_once(clock);
        self.new_prices(STRAIGHT); // 绕回自己身上的线给那几格加过价，清掉
    }
    fn polish_once(&mut self, clock: Clock) {
        let n = self.nets.len();
        self.new_prices(STRAIGHT);
        for j in 0..n {
            let i = self.order[j] as usize;
            if clock.late() {
                return;
            }
            if !self.may(0, i) {
                continue;
            }
            self.take(i, u8::MAX);
            self.seen[0][i] = self.clock;
            if self.better(i) && self.free(&self.fresh) && self.worth(i, &self.fresh) < self.worth(i, &self.paths[i]) - LESS {
                self.keep(i);
                let old = std::mem::take(&mut self.fresh);
                self.moved(i, &old, false);
                self.fresh = old;
            }
            self.take(i, 1);
        }
        // 别人占着的格只贵一点时，自己想走哪
        self.new_prices(TRIM_PRESS);
        let mut wish: Vec<(f64, usize, Path)> = Vec::new();
        for i in 0..n {
            if clock.late() {
                return;
            }
            if !self.may(1, i) {
                continue;
            }
            self.take(i, u8::MAX);
            self.seen[1][i] = self.clock;
            if self.better(i) {
                let less = self.worth(i, &self.paths[i]) - self.worth(i, &self.fresh);
                if less > LESS {
                    wish.push((less, i, self.fresh.clone()));
                }
            }
            self.take(i, 1);
        }
        wish.sort_by(|a, b| b.0.total_cmp(&a.0).then(a.1.cmp(&b.1)));
        self.new_prices(STRAIGHT);
        for (less, i, p) in wish {
            if clock.late() {
                return;
            }
            self.shove(i, &p, less);
        }
    }

    /// 第 i 条线换成 p（省 less），挡着的几条重走。加起来没省就还原
    fn shove(&mut self, i: usize, p: &Path, less: f64) {
        let mark = self.next_mark();
        for &r in &p.res {
            self.mark[r as usize] = mark;
        }
        let mut others: Vec<usize> = (0..self.nets.len()).filter(|&j| j != i && self.paths[j].res.iter().any(|&r| self.mark[r as usize] == mark)).collect();
        if others.len() > TRIM_MOVES {
            return;
        }
        let was = |me: &Router, j: usize| me.worth(j, &me.paths[j]);
        others.sort_by(|&a, &b| self.nets[b].length.total_cmp(&self.nets[a].length)); // 长的先走
        let mut left = less - LESS + others.iter().map(|&j| was(self, j)).sum::<f64>();
        if was(self, i) - self.worth(i, p) < less - 1e-9 {
            left -= less - (was(self, i) - self.worth(i, p)); // 中间换过了，省得没那么多
        }
        let all: Vec<usize> = std::iter::once(i).chain(others).collect();
        let old: Vec<Path> = all.iter().map(|&j| self.paths[j].clone()).collect();
        for q in &old {
            self.claim(q, u8::MAX);
        }
        self.paths[i] = p.clone();
        self.take(i, 1);
        let mut done = 1;
        for &j in &all[1..] {
            self.limit = left * NUDGE + SLACK;
            let ok = self.find(j, NUDGE) && !self.fresh.twice && self.free(&self.fresh);
            self.limit = f64::INFINITY;
            if !ok {
                break;
            }
            left -= self.worth(j, &self.fresh);
            if left <= 0.0 {
                break;
            }
            self.keep(j);
            self.take(j, 1);
            done += 1;
        }
        if done == all.len() && left > 0.0 {
            for (&j, q) in all.iter().zip(&old) {
                self.moved(j, q, j == i);
            }
            return;
        }
        for &j in &all[..done] {
            self.take(j, u8::MAX);
        }
        for (&j, q) in all.iter().zip(old) {
            self.claim(&q, 1);
            self.paths[j] = q;
        }
    }

    /// 每格（带墙的编号）哪几个高度现在空着，一位一个
    pub fn opens(&self) -> Vec<u8> {
        let l = self.base.as_chunks::<L>().0.iter().zip(self.used.as_chunks::<{ 4 * L }>().0);
        l.map(|(b, u)| (0..L).fold(0, |m, k| m | ((b[k] != WALL && u[k] == 0) as u8) << k)).collect()
    }
    /// 从这几处（列、行、第几个半层）走到每格每层至少几步，只走 open 里空着的，过了 most 步不走了。结果用 [`Router::far`] 查
    pub fn reach(&self, open: &[u8], from: impl Iterator<Item = (i32, i32, i32)>, most: f64) -> Vec<[u16; L]> {
        let mut far = vec![[u16::MAX; L]; open.len()];
        let mut left = open.to_vec();
        let mut now: Vec<(u32, u8)> = Vec::new();
        for (x, y, k) in from {
            let c = (y as usize + 1) * self.w2 + x as usize + 1;
            far[c][k as usize + 1] = 0;
            left[c] &= !(1 << (k + 1));
            now.push((c as u32, 1 << (k + 1)));
        }
        let mut next = Vec::new();
        let mut d = 0;
        while !now.is_empty() && (d as f64) < most {
            d += 1;
            for (c, m) in now.drain(..) {
                let near = m | m << 1 | m >> 1;
                for step in [1, -1, self.w2 as isize, -(self.w2 as isize)] {
                    // 起点可能就在边上，往外一步是墙；墙里不会再往外走
                    let to = (c as isize + step) as usize;
                    let mut new = left[to] & near;
                    if new != 0 {
                        left[to] ^= new;
                        next.push((to as u32, new));
                        while new != 0 {
                            far[to][new.trailing_zeros() as usize] = d;
                            new &= new - 1;
                        }
                    }
                }
            }
            std::mem::swap(&mut now, &mut next);
        }
        far
    }
    /// reach 的结果里，图里 (x, y) 第 k 个半层
    pub fn far(&self, far: &[[u16; L]], x: i32, y: i32, k: i32) -> u16 {
        far[(y as usize + 1) * self.w2 + x as usize + 1][k as usize + 1]
    }

    /// 走过这几格（JS 的编号）的是哪几条线，多过 most 条就不数了
    pub fn over(&mut self, nodes: impl Iterator<Item = usize>, most: usize) -> Option<Vec<usize>> {
        let mark = self.next_mark();
        let mut any = false;
        for n in nodes {
            if let Some(r) = self.own(n as f64).filter(|&r| self.used[r as usize] > 0) {
                self.mark[r as usize] = mark;
                any = true;
            }
        }
        let mut out = Vec::new();
        if any {
            for (j, p) in self.paths[..self.nets.len()].iter().enumerate() {
                if p.res.iter().any(|&r| self.mark[r as usize] == mark) {
                    if out.len() == most {
                        return None;
                    }
                    out.push(j);
                }
            }
        }
        Some(out)
    }
    /// 这格（JS 的编号）没有带子走
    pub fn idle(&self, node: usize) -> bool {
        self.own(node as f64).is_none_or(|r| self.used[r as usize] == 0)
    }
    /// 格（JS 的编号）挡上、放开
    pub fn wall(&mut self, node: usize, on: bool) {
        if let Some(r) = self.own(node as f64) {
            let (c, _, k) = at(r as usize);
            self.base[c * L + k] = if on { WALL } else { LEVEL_COST[k - 1] };
            self.set_price(r as usize);
        }
    }
    /// 第 i 条线的起点（out）、终点换成一处。原来有好几处可选的，也就剩这一处
    pub fn move_end(&mut self, i: usize, out: bool, v: [f64; 6]) -> Option<()> {
        let node = self.own(v[0]).filter(|_| (0.0..4.0).contains(&v[1]))?;
        let net = &mut self.nets[i];
        let side = if out { &mut net.src } else { &mut net.dst };
        let a = side.0;
        side.1 = a + 1;
        self.ends[a as usize] = End { node, dir: v[1] as i32, not: v[2] as i32, flat: v[3] != 0.0, cost: v[4], port: NONE };
        self.known[i] &= out;
        Some(())
    }
    /// 第 i 条线两头现在的样子；换过以后照它还原
    pub fn tips(&self, i: usize) -> Tips {
        let net = &self.nets[i];
        Tips { src: net.src, dst: net.dst, a: self.ends[net.src.0 as usize], z: self.ends[net.dst.0 as usize] }
    }
    pub fn retip(&mut self, i: usize, t: Tips) {
        (self.nets[i].src, self.nets[i].dst) = (t.src, t.dst);
        self.ends[t.src.0 as usize] = t.a;
        self.ends[t.dst.0 as usize] = t.z;
        self.known[i] = false;
    }
    /// 第 i 条线让开，连走法一起拿走；还回去
    pub fn lift(&mut self, i: usize) -> (Path, f64) {
        self.take(i, u8::MAX);
        let p = std::mem::take(&mut self.paths[i]);
        let c = self.worth(i, &p);
        (p, c)
    }
    pub fn lay(&mut self, i: usize, p: Path) {
        self.paths[i] = p;
        self.take(i, 1);
    }
    /// 第 i 条线（让开着的）绕开别人重走，占上，返回多少钱。走不通、贵过 most 是 None，不占
    pub fn seek(&mut self, i: usize, most: f64) -> Option<f64> {
        self.limit = most * NUDGE + SLACK;
        let ok = self.find(i, NUDGE) && !self.fresh.twice && self.free(&self.fresh);
        self.limit = f64::INFINITY;
        if !ok {
            return None;
        }
        self.keep(i);
        self.take(i, 1);
        Some(self.worth(i, &self.paths[i]))
    }

    /// 第 i 条线从 old 换走了，两头也换过（mend）
    pub fn left(&mut self, i: usize, old: &Path) {
        self.moved(i, old, false);
    }
    /// 这几格（列、行）空出来了（mend）
    pub fn cleared(&mut self, cells: impl Iterator<Item = (i32, i32)>) {
        self.clock += 1;
        let no = self.clock;
        self.freed.extend(cells.map(|(x, y)| (no, x as u32 + 1, y as u32 + 1)));
    }

    /// 这条线要的都没人用
    fn free(&self, p: &Path) -> bool {
        p.res.iter().all(|&r| self.used[r as usize] == 0)
    }

    /// 走好的第 i 条：第几个起点、第几个终点、经过的格（JS 的编号）
    pub fn path(&self, i: usize) -> (u32, u32, impl ExactSizeIterator<Item = usize> + '_) {
        let p = &self.paths[i];
        (p.from, p.to, p.cells.iter().map(|&c| self.node_of(c)))
    }

    /// 给流速监测器留一格（JS 的 leaveRoom）：第 net 条线上要有一格整层的直带，头顶半层空着。fits（每格一个字节，行 × 宽 + 列）说那一格放不放得下。
    /// 先看走好的有没有现成的；没有就让挡在头顶的让开；再不行这条线自己贴地重走，挡着它的让开。都不成就算了
    pub fn leave_room(&mut self, net: usize, fits: &[u8]) {
        if net >= self.nets.len() || fits.len() != self.w * self.h {
            return;
        }
        let mine = self.paths[net].clone();
        let now = self.above(&mine, fits);
        if now.iter().any(|&n| self.used[n as usize] == 0) || now.iter().take(ROOM_TRIES).any(|&n| self.swap(net, &mine, n)) {
            return;
        }
        if !self.whole(net, &mine, fits, false) && self.sharp {
            self.whole(net, &mine, fits, true); // 贪地面便宜绕了圈的，再试只走上面一层
        }
    }
    /// 第 net 条线全走整层（up：也不走地面），挡着它的让开。成了没有
    fn whole(&mut self, net: usize, mine: &Path, fits: &[u8], up: bool) -> bool {
        self.claim(mine, u8::MAX);
        self.new_prices(ROOM_PRESS);
        for c in &mut self.cells {
            for p in c.price[0].iter_mut().step_by(2) {
                *p = WALL; // 半层的（自己的编号里高度加过 1）
            }
            if up {
                c.price[0][1] = WALL;
            }
        }
        let low = self.find(net, 1.0).then(|| self.fresh.clone());
        self.price_ground();
        self.new_prices(STRAIGHT);
        self.claim(mine, 1);
        low.filter(|p| !p.twice).is_some_and(|low| {
            let over = self.above(&low, fits);
            over.iter().take(ROOM_TRIES).any(|&n| self.swap(net, &low, n))
        })
    }

    /// 这条线上能放监测器的几格的头顶，离终点近的在前
    fn above(&self, p: &Path, fits: &[u8]) -> Vec<u32> {
        let mut out = Vec::new();
        for i in (1..p.cells.len().saturating_sub(1)).rev() {
            let [a, b, c] = [p.cells[i - 1], p.cells[i], p.cells[i + 1]].map(|v| v as usize);
            let (r, _, k) = at(b); // k：地面是 1
            if b.wrapping_sub(a) != c.wrapping_sub(b) || k % 2 == 0 || k >= self.z || at(a).2 != k {
                continue;
            }
            if self.base[r * L + k + 1] != WALL && fits[self.node_of(id(r, 0, 1) as u32)] != 0 {
                out.push(b as u32 + 1);
            }
        }
        out
    }

    /// 第 net 条线走 p、over 空出来，挡着的几条重走。有一条走不通就全部还原
    fn swap(&mut self, net: usize, p: &Path, over: u32) -> bool {
        let mark = self.next_mark();
        for &r in &p.res {
            self.mark[r as usize] = mark;
        }
        let hit = |q: &Path| q.cells.contains(&over) || q.res.iter().any(|&r| self.mark[r as usize] == mark);
        let others: Vec<usize> = (0..self.nets.len()).filter(|&j| j != net && hit(&self.paths[j])).collect();
        if others.len() > ROOM_MOVES {
            return false;
        }
        let all: Vec<usize> = std::iter::once(net).chain(others).collect();
        let old: Vec<Path> = all.iter().map(|&j| self.paths[j].clone()).collect();
        for q in &old {
            self.claim(q, u8::MAX);
        }
        let (r, _, k) = at(over as usize);
        self.base[r * L + k] = WALL;
        self.set_price(over as usize);
        self.paths[net] = p.clone();
        self.take(net, 1);
        let mut done = 1;
        for &j in &all[1..] {
            if !self.find(j, 1.0) || self.fresh.twice || self.fresh.cells.contains(&over) || !self.free(&self.fresh) {
                break;
            }
            self.keep(j);
            self.take(j, 1);
            done += 1;
        }
        if done == all.len() {
            return true;
        }
        for &j in &all[..done] {
            self.take(j, u8::MAX);
        }
        self.base[r * L + k] = LEVEL_COST[k - 1];
        self.set_price(over as usize);
        for (&j, q) in all.iter().zip(old) {
            self.claim(&q, 1);
            self.paths[j] = q;
        }
        false
    }
}

/// 放进堆里（同价的，先放的在上）。
///
/// # Safety
/// h 至少放得下 n + 2 个
#[inline(always)]
unsafe fn push(h: *mut Item, n: &mut usize, f: f64, s: u32) {
    let h = h.add(1); // 空一个：两个孩子（2i + 1、2i + 2）、四个孙子（4i + 3 起）都落在同一排
    let f = f.to_bits();
    let mut i = *n;
    *n += 1;
    while i > 0 {
        let q = (i - 1) >> 1;
        let e = *h.add(q);
        if e.f <= f {
            break;
        }
        *h.add(i) = e;
        i = q;
    }
    *h.add(i) = Item { f, s: s as u64 };
}

/// 取走堆顶。先让小的孩子一路顶上来、空位沉到底，再把末尾那个从底下往上提到该在的地方（和边沉边比落在同一处：同价的在它下面）
///
/// # Safety
/// n > 0，h 里有 n 个
#[inline(always)]
unsafe fn pop(h: *mut Item, n: &mut usize) -> u32 {
    let h = h.add(1);
    let top = (*h).s as u32;
    *n -= 1;
    let m = *n;
    let last = *h.add(m);
    let key = |i: usize| (*h.add(i)).f;
    let less = |a: usize, b: usize| (key(a) < key(b)) as usize;
    let mut i = 0;
    // 一次沉两层：两个孩子和四个孙子一起比（一样大的走左边），不猜分支
    while 4 * i + 6 < m {
        let g = 4 * i + 3;
        let right = less(2 * i + 2, 2 * i + 1);
        let (a, b) = (less(g + 1, g), less(g + 3, g + 2));
        let c = 2 * i + 1 + right;
        let g = g + 2 * right + (a ^ ((a ^ b) & right.wrapping_neg()));
        *h.add(i) = *h.add(c);
        *h.add(c) = *h.add(g);
        i = g;
    }
    loop {
        let mut c = 2 * i + 1;
        if c >= m {
            break;
        }
        if c + 1 < m {
            c += less(c + 1, c);
        }
        *h.add(i) = *h.add(c);
        i = c;
    }
    while i > 0 {
        let q = (i - 1) >> 1;
        let e = *h.add(q);
        if e.f < last.f {
            break;
        }
        *h.add(i) = e;
        i = q;
    }
    *h.add(i) = last;
    top
}
