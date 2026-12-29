//! 接站、喷涂、给供电让位共用的障碍和寻路（src/plan/stations.js 的 obstacles、obstacleGrid、pathfind、pathfindH、probe、heurContext）。
//!
//! 一条接线：地面优先，升降昂贵，每拐一次弯多付 TURN。水平走一步高度不变，升降都是原地竖直的一节，只在直行的格子里做。
//! 找到的路和 JS 那份一样省；一样省的有好几条时挑哪条，和 JS 不同。
use super::cells::{k2, k3, xy_of, xyz_of, HashMap, HashSet};
use crate::elevation::{spray_guards, Guards};
use data::rules::station::STATION_PORTS;
use model::layout::{Cell, Io, Layout, Leg, Port, Side};
use model::Graph;

/// 每拐一次弯多付几格的代价
pub const TURN: f64 = 2.0;
/// 高一层水平走一步多付多少
pub const CLIMB: f64 = 0.12;

/// 工厂占多少格算大图，落单照付（[`Tidy::sized`]）
const FULL: f64 = 800.0;

/// 喷涂机和增产剂带走得整不整齐（ctx.sprayTidy），都折成几格带子：搜索里高架叠层、绕路都有罚分，后处理接站、放喷涂机、铺增产剂带时也要有
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Tidy {
    /// 原料的喷涂机离物流站每远一格（中间产物的不看离站多远，只看增产剂带多长）
    pub near: f64,
    /// 喷涂机骑的带子每高一层
    pub tall: f64,
    /// 高一层水平走一步（增产剂带、要喷的图的站线）
    pub climb: f64,
    /// 喷涂机不和已经留好的哪台并排。小图按工厂占地打折（[`Tidy::sized`]）
    pub lone: f64,
    /// 增产剂带每拐一个弯
    pub turn: f64,
    /// 挑图时上面几项按几成算进最终代价（addons.rs 的 mess）
    pub pick: f64,
    /// 找路时估的剩下的路乘几倍（[`Ask::lean`]）
    pub lean: f64,
    /// 铺增产剂带连着几回没变好就不再铺
    pub wait: u32,
    /// 定串法时一条要喷的带最多挑几个位置
    pub seats: usize,
}

impl Tidy {
    /// 工厂一共占 size 格的图：不到 [`FULL`] 格的，落单按比例少付。并排值多少地跟着图走，不然一台落单在小图里就抵好几成的地
    pub fn sized(self, size: f64) -> Tidy {
        Tidy {
            lone: self.lone * (size / FULL).min(1.0),
            ..self
        }
    }
    /// 0、1、2 号种子的全喷题上调的，别的种子上验收（docs/decisions.md「喷涂」）
    pub const ON: Tidy = Tidy {
        near: 0.5,
        tall: 3.0,
        climb: 1.0,
        lone: 200.0,
        turn: 6.0,
        pick: 0.5,
        lean: 2.0,
        wait: 4,
        seats: 24,
    };
    /// 不管整不整齐，只比谁短
    pub const OFF: Tidy = Tidy {
        near: 0.0,
        tall: 0.0,
        climb: CLIMB,
        lone: 0.0,
        turn: 0.0,
        pick: 0.0,
        lean: 1.0,
        wait: u32::MAX,
        seats: 8,
    };
}

/// 已经留好位置的一台喷涂机：骑在哪格、带子朝第几个方向
pub type Mate = ([i32; 3], u8);

/// c 在不在 mates 里哪台的增产剂带横穿的那 3 格上（取料格头顶一层和两侧）、而且那条带子和第 d 个方向平行：
/// 并排的几台共用一条笔直的增产剂带，这几格不算占着
fn in_row(mates: &[Mate], c: [i32; 3], d: u8) -> bool {
    mates.iter().any(|&([x, y, z], e)| {
        let [dx, dy] = DIRS[e as usize];
        let (ox, oy) = (c[0] - (x - dx), c[1] - (y - dy));
        // 横穿的方向和带子垂直：沿带子的那一项是 0，横着最多差一格
        e >> 1 == d >> 1 && c[2] == z + 1 && ox * dx + oy * dy == 0 && ox.abs() + oy.abs() <= 1
    })
}
/// 0 东 1 西 2 北 3 南（两两相反的挨着）
pub const DIRS: [[i32; 2]; 4] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
/// 还没走过
pub const NO_DIR: u8 = 4;
/// 起点或终点四周走不到这么多格就算围死了
pub const POCKET: usize = 64;
/// 每次最多出堆几次：接站的、给集装机让位的
pub const ATTACH_BUDGET: usize = 240_000;
pub const PATH_BUDGET: usize = 60_000;

/// dirIndex：朝哪边，不是四个方向之一时 None
pub fn dir_index(dx: f64, dy: f64) -> Option<u8> {
    DIRS.iter()
        .position(|d| d[0] as f64 == dx && d[1] as f64 == dy)
        .map(|i| i as u8)
}

/// 站口往外的三格地面（站口那节、站身里的一节、站身外的第一格）
pub fn port_stub(x: f64, y: f64, slot: u32) -> [Cell; 3] {
    let q = &STATION_PORTS[slot as usize];
    [0.0, 1.0, 2.0].map(|d| [x + q.dx + q.nx * d, y + q.dy + q.ny * d, 0.0])
}

/// 布局里的障碍（格子的键见 cells.rs）
#[derive(Clone, Debug, Default)]
pub struct Obstacles {
    /// 工厂、物流站，所有高度都不能过
    pub solid: HashSet<i64>,
    /// 分拣器只挡地面
    pub ground: HashSet<i64>,
    pub belts: HashSet<i64>,
    /// 真有带子的格（belts 里还有喷涂空当的保护区）
    pub real: HashSet<i64>,
    pub projection: HashSet<i64>,
    pub guard: Guards,
    /// 物流站别贴着的格：喷涂机的空当
    pub gap_near: HashSet<i64>,
    /// 替增产剂带留的站口外三格里是这样挡上的
    pub pro_hold: Vec<Cell>,
}

fn key3(c: &Cell) -> i64 {
    k3(c[0], c[1], c[2])
}

pub fn obstacles(graph: &Graph, l: &Layout) -> Obstacles {
    let mut o = Obstacles::default();
    for p in l.pos.values() {
        let g = graph.group(p.g);
        let hw = (g.body_width - 1.0) / 2.0;
        let cy = l.row_cy[p.row as usize];
        for &cx in &p.centers {
            let mut x = cx - hw;
            while x <= cx + hw {
                let mut y = cy - g.body_below;
                while y <= cy + g.body_above {
                    o.solid.insert(k2(x, y));
                    y += 1.0;
                }
                x += 1.0;
            }
        }
    }
    for ch in &l.chains {
        let t = l.chain_tiles(ch);
        for path in std::iter::once(&t.main).chain(&t.extra) {
            for c in path {
                o.belts.insert(key3(c));
                o.projection.insert(k2(c[0], c[1]));
            }
        }
    }
    for s in &l.sorter_list {
        let p = &l.pos[&s.bid];
        let g = graph.group(p.g);
        let cy = l.row_cy[p.row as usize];
        let y0 = match s.side {
            Side::Top => cy + g.edge_above,
            Side::Bottom => cy - g.edge_below,
        };
        let y1 = l.segments[s.seg_id.expect("分拣器要有段") as usize].y;
        let mut y = y0.min(y1);
        while y <= y0.max(y1) {
            o.ground.insert(k2(s.col, y));
            y += 1.0;
        }
    }
    // 喷涂机空当的保护区：候选格头顶两层、取料格邻格第 1 层不许别的带子经过
    o.real = o.belts.clone();
    o.guard = spray_guards(&l.segments, Some(&l.legs), false);
    let g = &o.guard;
    for c in &g.guard2 {
        o.belts.insert(k3(c[0], c[1], 1.0));
        o.belts.insert(k3(c[0], c[1], 2.0));
    }
    o.belts.extend(g.guard1.iter().map(|c| k3(c[0], c[1], 1.0)));
    o.belts.extend(g.guard_z.iter().map(key3));
    o.gap_near = g
        .guard2
        .iter()
        .chain(&g.guard1)
        .map(|c| k2(c[0], c[1]))
        .chain(g.guard_z.iter().map(|c| k2(c[0], c[1])))
        .collect();
    o.belts.extend(super::ways::cells(l));
    o.projection.extend(super::ways::spots(l));
    for st in &l.stations {
        let Some(slot) = st.pro_slot else { continue };
        for c in port_stub(st.x, st.y, slot) {
            if o.belts.insert(key3(&c)) {
                o.pro_hold.push(c);
            }
        }
    }
    o
}

/// 障碍的格子版：寻路直接查数组。不在网格里、不是整数的格寻路问不到，不进数组
#[derive(Clone, Debug)]
pub struct Grid {
    pub w: i32,
    pub h: i32,
    /// 带子只许走第 low 行到第 top - 1 行（跨线的块：整张不许高过上限）
    pub low: i32,
    pub top: i32,
    pub max: i32,
    pub plane: usize,
    pub solid: Vec<bool>,
    pub ground: Vec<bool>,
    pub belts: Vec<bool>,
}

/// 跨线的块占着的第 low ~ high 行，整张最多 cap 行：站和接线都不许伸出去
#[derive(Clone, Copy)]
pub struct Rows {
    low: i32,
    high: i32,
    cap: i32,
}

impl Rows {
    /// 骨架从第 low 行起、高 height 行；自己就超过 cap 行的不管（None）
    pub fn new(low: f64, height: f64, cap: f64) -> Option<Rows> {
        let r = Rows {
            low: low as i32,
            high: (low + height) as i32 - 1,
            cap: cap as i32,
        };
        (cap > 0.0 && r.fits()).then_some(r)
    }
    /// 占着的头一行、末一行
    pub fn span(&self) -> (f64, f64) {
        (self.low as f64, self.high as f64)
    }
    /// 又占了这几格
    pub fn cover(&mut self, cells: &[[i32; 3]]) {
        for c in cells {
            *self = self.with(c[1], c[1]);
        }
    }
    pub fn with(self, low: i32, high: i32) -> Rows {
        Rows {
            low: self.low.min(low),
            high: self.high.max(high),
            ..self
        }
    }
    pub fn fits(&self) -> bool {
        self.high - self.low < self.cap
    }
    /// 带子还能走哪几行
    pub fn fence(&self, g: &mut Grid) {
        g.low = (self.high + 1 - self.cap).max(0);
        g.top = (self.low + self.cap).min(g.h);
    }
}

impl Grid {
    pub fn new(o: &Obstacles, w: i32, h: i32, max: i32) -> Grid {
        let plane = (w * h) as usize;
        let mut g = Grid {
            w,
            h,
            low: 0,
            top: h,
            max,
            plane,
            solid: vec![false; plane],
            ground: vec![false; plane],
            belts: vec![false; plane * (max as usize + 1)],
        };
        for &k in &o.solid {
            if let Some(i) = g.key2(k) {
                g.solid[i] = true;
            }
        }
        for &k in &o.ground {
            if let Some(i) = g.key2(k) {
                g.ground[i] = true;
            }
        }
        for &k in &o.belts {
            if let Some(i) = g.key3(k) {
                g.belts[i] = true;
            }
        }
        g
    }
    #[inline]
    pub fn inside(&self, x: i32, y: i32, z: i32) -> bool {
        x >= 0 && y >= self.low && x < self.w && y < self.top && z >= 0 && z <= self.max
    }
    #[inline]
    pub fn at(&self, x: i32, y: i32, z: i32) -> usize {
        z as usize * self.plane + (y * self.w + x) as usize
    }
    pub fn key2(&self, k: i64) -> Option<usize> {
        let [x, y] = xy_of(k)?;
        self.inside(x, y, 0).then(|| self.at(x, y, 0))
    }
    /// k3 的键在 belts 里的下标
    pub fn key3(&self, k: i64) -> Option<usize> {
        let [x, y, z] = xyz_of(k)?;
        self.inside(x, y, z).then(|| self.at(x, y, z))
    }
}

/// 从某格朝 d 走到相对位置 (dx, dy) 至少要拐几次弯
fn min_turns(d: u8, dx: i32, dy: i32) -> i32 {
    if dx == 0 && dy == 0 {
        return 0;
    }
    if d == NO_DIR {
        return (dx != 0 && dy != 0) as i32;
    }
    let [hx, hy] = DIRS[d as usize];
    let along = dx * hx + dy * hy;
    let side = if hx != 0 { dy } else { dx };
    match along.signum() {
        1 => (side != 0) as i32,
        0 => 1,
        _ => 2 + (side == 0) as i32,
    }
}

/// 从 (sx, sy) 到 (tx, ty)（都在地面）的代价下限：水平距离加至少要拐的弯
pub fn straight_floor(d: u8, dx: i32, dy: i32) -> f64 {
    (dx.abs() + dy.abs()) as f64 + TURN * min_turns(d, dx, dy) as f64
}

/// 要找的一条路
#[derive(Clone, Copy, Debug)]
pub struct Ask<'a> {
    pub start: [i32; 3],
    pub end: [i32; 3],
    pub start_dir: u8,
    /// 从这几处出发也行，和 start 一起找，走最省的那条（[`Finder::find_berth`] 不看）
    pub also: &'a [([i32; 3], u8)],
    /// 终点之后链继续走的方向：竖直落进终点时要朝它
    pub end_dir: Option<u8>,
    /// 有带子也能走的格（网格下标）
    pub ignore: &'a [usize],
    /// 只有代价小于它的路才有用
    pub cut: f64,
    /// 最多出堆几次
    pub budget: usize,
    /// 高一层水平走一步多付多少（[`CLIMB`]；增产剂带的见 [`Tidy`]）
    pub climb: f64,
    /// 每拐一次弯多付多少，不小于 [`TURN`]（增产剂带的见 [`Tidy`]）
    pub turn: f64,
    /// 估的剩下的路乘几倍来排先后：大于 1 时少看很多格，路可能不是最省的（见 [`Tidy`]）
    pub lean: f64,
}

#[derive(Clone, Debug, PartialEq)]
pub enum Route {
    /// 走不通
    None,
    /// 找到的路代价都不会小于 cut
    Cut,
    Path {
        cells: Vec<[i32; 3]>,
        cost: f64,
    },
}

/// 要求路上有一段能骑喷涂机的直带（[`Finder::find_berth`]）
pub struct Berth<'a> {
    /// 从段头往里数第几格是第一个取料口（段头自己是 0）：喷涂机可以一半骑在段里
    pub tap: i32,
    /// 喷涂机放在这一格、带子朝这边走时碰不碰工厂和站（高纬度格子变窄，隔着格也可能碰）
    pub clash: &'a mut dyn FnMut([i32; 3], u8) -> bool,
    /// 已经留好的，能和它们并排
    pub mates: &'a [Mate],
    pub tidy: Tidy,
}

impl Tidy {
    /// 喷涂机骑在 mid、站口外第一格是 port 时多付多少：最近能骑的是口外第二格
    pub fn fee(&self, mid: [i32; 3], port: [i32; 3]) -> f64 {
        let far = (mid[0] - port[0]).abs() + (mid[1] - port[1]).abs() - 1;
        self.near * far.max(0) as f64 + self.tall * mid[2] as f64
    }
    /// 朝 d 骑在 mid 的这台和谁都不并排时多付多少
    pub fn alone(&self, mid: [i32; 3], d: u8, mates: &[Mate]) -> f64 {
        match mates.iter().any(|&m| abreast(m, (mid, d))) {
            true => 0.0,
            false => self.lone,
        }
    }
}

/// 两台并排：带子平行、同一层、取料格在一条横线上，中间最多空一条带
pub fn abreast(([x, y, z], d): Mate, ([u, v, w], e): Mate) -> bool {
    let ([ax, ay], [bx, by]) = (DIRS[d as usize], DIRS[e as usize]);
    let (ox, oy) = (u - bx - (x - ax), v - by - (y - ay));
    d >> 1 == e >> 1 && z == w && ox * ax + oy * ay == 0 && (1..=2).contains(&(ox.abs() + oy.abs()))
}

/// 找路里的代价都是整数，一格算 50（高一层多付的 0.12 格、喷涂机离站口每远一格的半格都除得尽），
/// 再乘 STARTS：空出来的零头记是从哪处出发的（见 [`astar`]），比不过代价差的最小一档
const CELL: i32 = 50 * STARTS;
/// 最多从几处一起出发
const STARTS: i32 = 4;
const UNIT: f64 = CELL as f64;
fn units(v: f64) -> i32 {
    (v * 50.0).round() as i32 * STARTS
}
/// 代价到了多少就不要了（cut 是无穷大时不设）
fn stop_at(cut: f64) -> i32 {
    let most = (i32::MAX / STARTS) as f64;
    ((cut + 1e-6) * 50.0).ceil().min(most) as i32 * STARTS
}
/// 竖着走一节
const LIFT: i32 = 4 * CELL;

#[derive(Clone, Copy)]
struct Node {
    g: i32,
    from: u32,
}
const FAR: Node = Node {
    g: i32::MAX,
    from: NONE,
};
const NONE: u32 = u32::MAX;

/// 桶队列：f 小的先出，一样的后进先出——沿着一条路走到底，一样贵的别的路就不用看了
#[derive(Default)]
struct Queue {
    /// 第 f − base 桶里最后进来的（items 的下标，NONE 是空的）；哪些桶不空，64 个一组
    head: Vec<u32>,
    live: Vec<u64>,
    /// 代价、状态、同一桶的下一个
    items: Vec<(i32, u32, u32)>,
    base: i32,
    /// 比它小的桶都空着；用到过的最大的一组
    cur: usize,
    top: usize,
}

impl Queue {
    /// 清空。base：f 不会比它小多少（小的都算在最前面那桶）
    fn reset(&mut self, base: i32) {
        for w in 0..self.live.len().min(self.top + 1) {
            while self.live[w] != 0 {
                self.head[w * 64 + self.live[w].trailing_zeros() as usize] = NONE;
                self.live[w] &= self.live[w] - 1;
            }
        }
        self.items.clear();
        (self.base, self.cur, self.top) = (base, 0, 0);
    }
    #[inline]
    fn push(&mut self, f: i32, g: i32, v: u32) {
        let b = (f - self.base).max(0) as usize;
        if b >= self.head.len() {
            let n = (b + 1).next_power_of_two().max(1024);
            self.head.resize(n, NONE);
            self.live.resize(n / 64, 0);
        }
        self.items.push((g, v, self.head[b]));
        self.head[b] = self.items.len() as u32 - 1;
        self.live[b / 64] |= 1 << (b % 64);
        self.cur = self.cur.min(b);
        self.top = self.top.max(b / 64);
    }
    /// 代价和状态
    #[inline]
    fn pop(&mut self) -> Option<(i32, u32)> {
        let mut w = self.cur / 64;
        let mut bits = *self.live.get(w)? & (!0 << (self.cur % 64));
        while bits == 0 {
            w += 1;
            if w > self.top {
                return None;
            }
            bits = self.live[w];
        }
        let b = w * 64 + bits.trailing_zeros() as usize;
        self.cur = b;
        let (g, v, next) = self.items[self.head[b] as usize];
        self.head[b] = next;
        if next == NONE {
            self.live[w] &= !(1 << (b % 64));
        }
        Some((g, v))
    }
}

/// 寻路的工作区（按线程复用，见 [`with_finder`]）
#[derive(Default)]
pub struct Finder {
    node: Vec<Node>,
    touched: Vec<u32>,
    queue: Queue,
    /// 这一次能走的带子格、要绕开的格（戳）
    ignore: Vec<u32>,
    avoid: Vec<u32>,
    stamp: u32,
    probe: Probe,
    /// 骑过喷涂机的状态（node 的下标）→ 喷涂机在哪格（find_berth）
    mids: HashMap<u32, [i32; 3]>,
}

thread_local! {
    static FINDER: std::cell::RefCell<Finder> = std::cell::RefCell::new(Finder::default());
}

pub fn with_finder<R>(f: impl FnOnce(&mut Finder) -> R) -> R {
    FINDER.with(|x| f(&mut x.borrow_mut()))
}

/// 这一次查挡不挡路要的几样
#[derive(Clone, Copy)]
struct Walls<'a> {
    g: &'a Grid,
    ignore: &'a [u32],
    avoid: &'a [u32],
    ig: u32,
    av: u32,
}

impl Walls<'_> {
    /// 第 c 格（平面格 c2）挡不挡
    #[inline]
    fn blocked(&self, c: usize, c2: usize) -> bool {
        self.g.solid[c2]
            || (self.g.belts[c] && self.ignore[c] != self.ig)
            || (c == c2 && self.g.ground[c2])
            || self.avoid[c] == self.av
    }
    fn hit(&self, [x, y, z]: [i32; 3]) -> bool {
        self.blocked(self.g.at(x, y, z), self.g.at(x, y, 0))
    }
    /// 喷涂机能不能骑在 mid（带子朝第 d 个方向走）：压着的 3 格不在建筑、分拣器下面，头顶两层空着，
    /// 取料格（上游那格）头顶一层两侧都空着（增产剂带横穿过去还能接着喂下一台；只空一侧的是死胡同，常常接不上）。
    /// 直不直、有没有别的带子占着由调用方看
    fn sits(&self, [x, y, z]: [i32; 3], d: u8, mates: &[Mate]) -> bool {
        let g = self.g;
        let clear = |x: i32, y: i32, z: i32| {
            if !g.inside(x, y, 0) || g.solid[g.at(x, y, 0)] {
                return false;
            }
            z > g.max || {
                let c = g.at(x, y, z);
                !g.belts[c] || self.ignore[c] == self.ig || in_row(mates, [x, y, z], d)
            }
        };
        let [dx, dy] = DIRS[d as usize];
        let (ix, iy) = (x - dx, y - dy);
        (-1..=1).all(|i| {
            let (x, y) = (x + i * dx, y + i * dy);
            clear(x, y, z + 1) && clear(x, y, z + 2) && !(z == 0 && g.ground[g.at(x, y, 0)])
        }) && clear(ix + dy, iy + dx, z + 1)
            && clear(ix - dy, iy - dx, z + 1)
    }
    /// from 被围在一小块里、哪个 to 都碰不到
    fn enclosed(&self, from: [i32; 3], to: &[([i32; 3], u8)]) -> bool {
        // 到过的格：开放寻址的小表（最多 POCKET 个）
        const SLOTS: usize = 4 * POCKET;
        let mut table = [u32::MAX; SLOTS];
        let mut add = |c: usize| {
            let mut i = c % SLOTS;
            while table[i] != u32::MAX {
                if table[i] == c as u32 {
                    return false;
                }
                i = (i + 1) % SLOTS;
            }
            table[i] = c as u32;
            true
        };
        add(self.g.at(from[0], from[1], from[2]));
        let mut seen = 1;
        let mut st = vec![from];
        while let Some([x, y, z]) = st.pop() {
            for n in [
                [x + 1, y, z],
                [x - 1, y, z],
                [x, y + 1, z],
                [x, y - 1, z],
                [x, y, z + 1],
                [x, y, z - 1],
            ] {
                if !self.g.inside(n[0], n[1], n[2]) {
                    continue;
                }
                if to.iter().any(|t| t.0 == n) {
                    return false;
                }
                if self.hit(n) || !add(self.g.at(n[0], n[1], n[2])) {
                    continue;
                }
                if seen >= POCKET {
                    return false;
                }
                seen += 1;
                st.push(n);
            }
        }
        true
    }
    /// 终点有没有进路：从同一层的相邻格水平走进，或者从这一列竖直落进
    fn reachable(
        &self,
        from: &[([i32; 3], u8)],
        [ex, ey, ez]: [i32; 3],
        end_dir: Option<u8>,
    ) -> bool {
        if from.iter().any(|&([x, y, _], _)| x == ex && y == ey) {
            return true;
        }
        let open = |c: [i32; 3]| {
            self.g.inside(c[0], c[1], c[2]) && (from.iter().any(|q| q.0 == c) || !self.hit(c))
        };
        if DIRS.iter().any(|d| open([ex - d[0], ey - d[1], ez])) {
            return true;
        }
        for dz in [1, -1] {
            let mut z = ez + dz;
            while open([ex, ey, z]) {
                let ok = end_dir.is_none_or(|d| {
                    let [dx, dy] = DIRS[d as usize];
                    open([ex - dx, ey - dy, z])
                });
                if ok {
                    return true;
                }
                z += dz;
            }
        }
        false
    }
}

/// 走一步：第 m 种走法（0~3 水平，4 上 5 下）从 (x, y, 平面格 c2, z) 到哪，出界或不许的 None
#[inline]
fn step(g: &Grid, m: u8, x: i32, y: i32, c2: usize, z: i32) -> Option<(i32, i32, usize, i32)> {
    let w = g.w as usize;
    match m {
        0 => (x + 1 < g.w).then(|| (x + 1, y, c2 + 1, z)),
        1 => (x > 0).then(|| (x - 1, y, c2 - 1, z)),
        2 => (y + 1 < g.top).then(|| (x, y + 1, c2 + w, z)),
        3 => (y > g.low).then(|| (x, y - 1, c2 - w, z)),
        4 => (z < g.max).then_some((x, y, c2, z + 1)),
        _ => (z > 0).then_some((x, y, c2, z - 1)),
    }
}

impl Finder {
    /// 找一条接线。几处一起找到的那条压到了自己，或者次数用完了还没找到，就改成一处一处找，挑最省的
    pub fn find(&mut self, g: &Grid, mut heur: Option<&mut Heur>, a: &Ask) -> Route {
        if a.also.is_empty() {
            let r = self.clear(g, heur, a, 4);
            return r.unwrap_or(Route::None);
        }
        if let Some(r) = self.clear(g, heur.as_deref_mut(), a, 1) {
            return r;
        }
        let mut best = Route::None;
        let mut cut = a.cut;
        for (start, start_dir) in [(a.start, a.start_dir)].iter().chain(a.also).copied() {
            let one = Ask {
                start,
                start_dir,
                also: &[],
                cut,
                ..*a
            };
            match self.clear(g, heur.as_deref_mut(), &one, 4) {
                Some(Route::Path { cells, cost }) => {
                    // 头一条刚好等于限价也算找到，后面的要更省才换
                    if cost < cut || !matches!(best, Route::Path { .. }) {
                        cut = cost;
                        best = Route::Path { cells, cost };
                    }
                }
                Some(Route::Cut) if best == Route::None => best = Route::Cut,
                _ => {}
            }
        }
        best
    }
    /// 路径自己压到自己时把重复的格子当障碍再找，最多找几次；每次都压到就 None。
    /// 几处一起找、次数用完了的也是 None：多半是其中一处通向一大片死路，说不准别的几处通不通
    fn clear(
        &mut self,
        g: &Grid,
        mut heur: Option<&mut Heur>,
        a: &Ask,
        times: usize,
    ) -> Option<Route> {
        let n = g.belts.len();
        if self.ignore.len() < n {
            self.ignore.resize(n, 0);
            self.avoid.resize(n, 0);
        }
        self.stamp += 1;
        let ig = self.stamp;
        for &c in a.ignore {
            self.ignore[c] = ig;
        }
        for _ in 0..times {
            let (r, spent) = self.once(g, heur.as_deref_mut(), a, ig);
            if spent && !a.also.is_empty() {
                return None;
            }
            let Route::Path { cells, .. } = &r else {
                return Some(r);
            };
            let mut seen: HashSet<usize> = HashSet::default();
            let mut dup = false;
            for c in cells {
                let c = g.at(c[0], c[1], c[2]);
                if !seen.insert(c) {
                    self.avoid[c] = ig;
                    dup = true;
                }
            }
            if !dup {
                return Some(r);
            }
        }
        None
    }

    /// 喷涂机能不能骑在 mid（[`Walls::sits`]）；ignore 里的带子当没有
    pub fn sits(
        &mut self,
        g: &Grid,
        ignore: &[usize],
        mid: [i32; 3],
        d: u8,
        mates: &[Mate],
    ) -> bool {
        let n = g.belts.len();
        if self.ignore.len() < n {
            self.ignore.resize(n, 0);
            self.avoid.resize(n, 0);
        }
        self.stamp += 1;
        for &c in ignore {
            self.ignore[c] = self.stamp;
        }
        let walls = Walls {
            g,
            ignore: &self.ignore,
            avoid: &self.avoid,
            ig: self.stamp,
            av: self.stamp,
        };
        walls.sits(mid, d, mates)
    }
    /// 同 [`Finder::find`]，路上还要有一段能骑喷涂机的直带：连着 5 格直的、同一层，中间 3 格上能放（[`Walls::sits`]）。
    /// 这 5 格可以从站口外那格的上游起，也可以伸进段里（第一个取料口之前）。找的是满足这条的最省的路；第二项是喷涂机在哪格、带子朝哪边
    pub fn find_berth(
        &mut self,
        g: &Grid,
        mut heur: Option<&mut Heur>,
        a: &Ask,
        b: &mut Berth,
    ) -> (Route, ([i32; 3], u8)) {
        let n = g.belts.len();
        if self.ignore.len() < n {
            self.ignore.resize(n, 0);
            self.avoid.resize(n, 0);
        }
        self.stamp += 1;
        let ig = self.stamp;
        for &c in a.ignore {
            self.ignore[c] = ig;
        }
        for _ in 0..4 {
            let (r, mid, d) = self.once_berth(g, heur.as_deref_mut(), a, b, ig);
            let Route::Path { cells, .. } = &r else {
                return (r, (mid, d));
            };
            // 压到自己、或者从自己那台喷涂机头顶过、把取料格两侧占了的，把那几格当障碍再找
            let guard = berth_cells(mid, d);
            let mut seen: HashSet<usize> = HashSet::default();
            let mut dup = false;
            for c in cells {
                let i = g.at(c[0], c[1], c[2]);
                if !seen.insert(i) || guard.contains(c) {
                    self.avoid[i] = ig;
                    dup = true;
                }
            }
            if !dup {
                return (r, (mid, d));
            }
        }
        (Route::None, ([0; 3], 0))
    }

    fn once_berth(
        &mut self,
        g: &Grid,
        heur: Option<&mut Heur>,
        a: &Ask,
        b: &mut Berth,
        stamp: u32,
    ) -> (Route, [i32; 3], u8) {
        let none = (Route::None, [0; 3], 0);
        let ([sx, sy, sz], [ex, ey, ez]) = (a.start, a.end);
        if !g.inside(sx, sy, sz) || !g.inside(ex, ey, ez) {
            return none;
        }
        let walls = Walls {
            g,
            ignore: &self.ignore,
            avoid: &self.avoid,
            ig: stamp,
            av: stamp,
        };
        let from = [(a.start, a.start_dir)];
        if walls.enclosed(a.end, &from)
            || walls.enclosed(a.start, &[(a.end, 0)])
            || !walls.reachable(&from, a.end, a.end_dir)
            || self.probe.sealed(&walls, a, &from)
        {
            return none;
        }
        // 状态比 once 多一倍，按格数算的预算也多一倍
        let budget = a.budget.min(g.belts.len() * 10);
        let states = g.belts.len() * 20;
        if self.node.len() < states {
            self.node.resize(states, FAR);
        }
        self.mids.clear();
        let work = (
            &mut self.node,
            &mut self.touched,
            &mut self.queue,
            &mut self.mids,
        );
        let stop = stop_at(a.cut);
        let r = match heur {
            None => astar_berth(&walls, a, b, budget, stop, straight(a.end), work),
            Some(heur) => {
                let (step, t) = heur.table(a.end);
                if t.upto(step, step.at(sx, sy, sz)) == HINF {
                    return none;
                }
                // 看得见障碍的距离没算拐弯，至少要拐的几次另加
                let turn = units(a.turn);
                let h = |d: u8, x: i32, y: i32, z: i32| match t.upto(step, step.at(x, y, z)) {
                    HINF => HINF,
                    v => v * FINE + turn * min_turns(d, ex - x, ey - y),
                };
                astar_berth(&walls, a, b, budget, stop, h, work)
            }
        };
        for i in self.touched.drain(..) {
            self.node[i as usize] = FAR;
        }
        r
    }

    /// 第二项：是不是次数用完了还没到
    fn once(&mut self, g: &Grid, heur: Option<&mut Heur>, a: &Ask, stamp: u32) -> (Route, bool) {
        let [ex, ey, ez] = a.end;
        let far = |&([x, y, z], d): &([i32; 3], u8)| {
            straight_floor(d, ex - x, ey - y) + 4.0 * (ez - z).abs() as f64 >= a.cut + 1e-6
        };
        let mut from: Vec<Start> = vec![(a.start, a.start_dir)];
        from.extend(a.also);
        if a.cut != f64::INFINITY && from.iter().all(far) {
            return (Route::Cut, false);
        }
        from.retain(|&([x, y, z], _)| g.inside(x, y, z));
        if from.is_empty() || !g.inside(ex, ey, ez) {
            return (Route::None, false);
        }
        let states = g.belts.len() * 10;
        if self.node.len() < states {
            self.node.resize(states, FAR);
        }
        let walls = Walls {
            g,
            ignore: &self.ignore,
            avoid: &self.avoid,
            ig: stamp,
            av: stamp,
        };
        let probe = &mut self.probe;
        let mut alive = |from: &mut Vec<Start>| probe.alive(&walls, a, from);
        let mut work = (&mut self.node[..], &mut self.touched, &mut self.queue);
        let mut heur = heur;
        // 到这个终点的表有了、几处出发的都算到了：多数路一百来步就找到了，或者走光了也没到，先找，说不准的再查是不是本来就走不到
        let table = heur.as_deref_mut().and_then(|h| h.ready(a.end));
        let ready = table.filter(|(step, t)| {
            let known = |&([x, y, z], _): &Start| t.d[step.at(x, y, z)] as i32 <= t.cur;
            from.iter().all(|q| q.0 != a.end && known(q))
        });
        let late = ready.is_some();
        if let Some((step, t)) = ready {
            // 队列从估得最小的那处排起：那处要是围死的，先去掉
            let turn = units(a.turn);
            let mut far = |&([x, y, z], d): &Start| guess(step, t, turn, a.end, d, [x, y, z]);
            while from.len() > 1 {
                let near = (0..from.len())
                    .min_by_key(|&k| far(&from[k]))
                    .expect("不空");
                if !walls.enclosed(from[near].0, &[(a.end, 0)]) {
                    break;
                }
                from.remove(near);
            }
        } else if !alive(&mut from) {
            return (Route::None, false);
        }
        if late {
            let mut left = None;
            let mut check = || {
                let left = left.get_or_insert_with(|| {
                    let mut v = from.clone();
                    if !alive(&mut v) {
                        v.clear();
                    }
                    v
                });
                left.len() == from.len()
            };
            let r = seek(&walls, a, &from, heur.as_deref_mut(), &mut check, &mut work);
            match left {
                Some(v) if v.is_empty() => return (Route::None, false),
                Some(v) if v.len() < from.len() => from = v,
                _ => return r,
            }
        }
        seek(&walls, a, &from, heur, &mut || true, &mut work)
    }
}

/// 从哪格出发、朝哪边
type Start = ([i32; 3], u8);
type Work<'a> = (&'a mut [Node], &'a mut Vec<u32>, &'a mut Queue);

/// 照障碍算的表估从 at 朝 d 走到 end 还要多少：表没算拐弯，至少要拐的几次另加
#[inline]
fn guess(step: &Steps, t: &mut Table, turn: i32, end: [i32; 3], d: u8, [x, y, z]: [i32; 3]) -> i32 {
    match t.upto(step, step.at(x, y, z)) {
        HINF => HINF,
        v => v * FINE + turn * min_turns(d, end[0] - x, end[1] - y),
    }
}

/// 找一次。check：没那么快找到的，是不是真有可能走得到（见 [`astar`]）
fn seek(
    walls: &Walls,
    a: &Ask,
    from: &[Start],
    heur: Option<&mut Heur>,
    check: &mut dyn FnMut() -> bool,
    work: &mut Work,
) -> (Route, bool) {
    let g = walls.g;
    let stop = stop_at(a.cut);
    let turn = units(a.turn);
    let mut run = |t: Option<(&Steps, &mut Table)>, budget: usize| {
        let r = match t {
            None => astar(walls, a, from, budget, stop, straight(a.end), check, work),
            Some((step, t)) => {
                let h = |d: u8, x: i32, y: i32, z: i32| guess(step, t, turn, a.end, d, [x, y, z]);
                astar(walls, a, from, budget, stop, h, check, work)
            }
        };
        for i in work.1.drain(..) {
            work.0[i as usize] = FAR;
        }
        r
    };
    let budget = a.budget.min(g.belts.len() * 5);
    let Some(heur) = heur else {
        return run(None, budget);
    };
    // 一张表抵得上一格出堆一次。走了一半还没到：表是照开工时的障碍算的，多半有后来铺的带挡在路上，照眼下的另算一张从头找
    // 这个终点还没有表：先不看障碍走几步，出发那头被围死的几步就走完了，不用白建一张表。能去的格走光了还没到，换哪种估价都到不了
    if a.also.is_empty() && a.cut == f64::INFINITY && !heur.has(a.end) {
        if let (Route::None, false) = run(None, budget.min(PEEK)) {
            return (Route::None, false);
        }
    }
    let first = budget.min(g.belts.len() / 2);
    match run(Some(heur.table(a.end)), first) {
        (_, true) if first < budget => {
            let step = Steps::new(g, heur.step.up, |c, c2| !walls.blocked(c, c2));
            let [x, y, z] = a.end;
            let mut t = Table::new(&step, step.at(x, y, z) as u32, z);
            run(Some((&step, &mut t)), budget)
        }
        r => r,
    }
}

/// 不看障碍的估价：横着竖着各差几格
fn straight([ex, ey, ez]: [i32; 3]) -> impl FnMut(u8, i32, i32, i32) -> i32 {
    move |_, x, y, z| ((x - ex).abs() + (y - ey).abs()) * CELL + (z - ez).abs() * LIFT
}

/// f：走过的加上估的，估的乘 lean 倍
fn f_of(lean: f64) -> impl Fn(i32, i32) -> i32 {
    move |g, h| match lean == 1.0 {
        true => g + h,
        false => g + (h as f64 * lean) as i32,
    }
}

/// 主循环：h 是估的剩下的路（HINF 是走不到），估下来到了 stop 的路不看，因为这个没找到就返回 Cut。
/// 走了 PEEP 步还没到、或者要说 Cut 时问一次 check，它说不可能走得到的就是 None。
/// 第二项：是不是出堆 budget 次还没到
#[allow(clippy::too_many_arguments)]
fn astar(
    walls: &Walls,
    a: &Ask,
    from: &[Start],
    budget: usize,
    stop: i32,
    mut h: impl FnMut(u8, i32, i32, i32) -> i32,
    check: &mut dyn FnMut() -> bool,
    (node, touched, queue): &mut Work,
) -> (Route, bool) {
    let g = walls.g;
    let plane = g.plane;
    let ec = g.at(a.end[0], a.end[1], a.end[2]);
    // 队列里存的编号：平面格 << (zb + 4) | 层 << 4 | 方向 << 1 | 刚升降过；node 的下标是 (格子 × 5 + 方向) × 2 + 刚升降过
    let zb = 32 - (g.max as u32).leading_zeros();
    let zs = zb + 4;
    let zm = (1u32 << zb) - 1;
    let pack = |c2: usize, z: i32, d: u8, lifted: bool| {
        ((c2 as u32) << zb | z as u32) << 4 | (d as u32) << 1 | lifted as u32
    };
    let slot = |v: u32| {
        let c = ((v >> 4) & zm) as usize * plane + (v >> zs) as usize;
        (c * 5 + ((v >> 1) & 7) as usize) * 2 + (v & 1) as usize
    };
    let (climb, turn, f) = (units(a.climb), units(a.turn), f_of(a.lean));
    // 有没有因为比不过 stop 丢掉的
    let mut cut = false;
    let far: Vec<i32> = (from.iter()).map(|&([x, y, z], d)| h(d, x, y, z)).collect();
    queue.reset(far.iter().copied().min().expect("至少一处"));
    // 一样省的走排在前面的那处：第几处记在代价的零头里，只在代价一样时分得出先后，不影响比不比得过 stop
    debug_assert!(from.len() <= STARTS as usize);
    for (k, (&([x, y, z], d), &h0)) in (0..).zip(from.iter().zip(&far)) {
        if h0 >= stop {
            cut |= h0 != HINF;
            continue;
        }
        let v = pack(g.at(x, y, 0), z, d, false);
        node[slot(v)] = Node { g: k, from: NONE };
        touched.push(slot(v) as u32);
        queue.push(f(k, h0), k, v);
    }
    let mut tick = Tick(0);
    for n in 0..budget {
        tick.0 += 1;
        if n == PEEP && !check() {
            return (Route::None, false);
        }
        let Some((qg, q)) = queue.pop() else {
            let cut = cut && check();
            return (if cut { Route::Cut } else { Route::None }, false);
        };
        let lifted = q & 1 == 1;
        let d = ((q >> 1) & 7) as u8;
        let z = ((q >> 4) & zm) as i32;
        let c2 = (q >> zs) as usize;
        let c = z as usize * plane + c2;
        if qg != node[slot(q)].g {
            continue; // 过期的（之后又找到了更近的走法）
        }
        let y = (c2 / g.w as usize) as i32;
        let x = (c2 % g.w as usize) as i32;
        if c == ec {
            // 竖直落进终点、但落下的方向和链接下去的方向不同：不算
            if lifted && d < 4 && a.end_dir.is_some_and(|e| e != d) {
                continue;
            }
            let mut cells = Vec::new();
            let mut v = q;
            while v != NONE {
                let p2 = (v >> zs) as i32;
                cells.push([p2 % g.w, p2 / g.w, ((v >> 4) & zm) as i32]);
                v = node[slot(v)].from;
            }
            cells.reverse();
            let k = from
                .iter()
                .position(|q| q.0 == cells[0])
                .expect("出发的地方");
            let cost = (qg - k as i32) as f64 / UNIT;
            return (Route::Path { cells, cost }, false);
        }
        let flat = CELL + z * climb; // 水平走一步的代价（拐弯再加 turn）
        for m in 0..6u8 {
            // 不掉头；升降的那一格不拐弯
            if m < 4 && d < 4 && (m ^ 1 == d || (lifted && m != d)) {
                continue;
            }
            let Some((nx, ny, n2, nz)) = step(g, m, x, y, c2, z) else {
                continue;
            };
            let (nd, cost) = if m < 4 {
                (m, if d < 4 && d != m { flat + turn } else { flat })
            } else {
                (d, LIFT)
            };
            let nc = nz as usize * plane + n2;
            let i = (nc * 5 + nd as usize) * 2 + (m >= 4) as usize;
            let ng = qg + cost;
            let old = node[i].g;
            // 邻格多半早有不贵的走法了，先比代价再看挡不挡
            if ng >= old || (nc != ec && walls.blocked(nc, n2)) {
                continue;
            }
            let hn = h(nd, nx, ny, nz);
            if hn == HINF {
                continue;
            }
            if ng + hn >= stop {
                cut = true;
                continue;
            }
            if old == i32::MAX {
                touched.push(i as u32);
            }
            node[i] = Node { g: ng, from: q };
            queue.push(f(ng, hn), ng, pack(n2, nz, nd, m >= 4));
        }
    }
    if !check() {
        return (Route::None, false);
    }
    (if cut { Route::Cut } else { Route::None }, true)
}

/// 喷涂机骑在 mid、带子朝第 d 个方向走时替它空着的格：压着的 3 格头顶两层，取料格（上游那格）两侧的头顶一层
pub fn berth_cells([x, y, z]: [i32; 3], d: u8) -> [[i32; 3]; 8] {
    let [dx, dy] = DIRS[d as usize];
    let (ix, iy) = (x - dx, y - dy);
    [
        [ix, iy, z + 1],
        [ix, iy, z + 2],
        [x, y, z + 1],
        [x, y, z + 2],
        [x + dx, y + dy, z + 1],
        [x + dx, y + dy, z + 2],
        [ix + dy, iy + dx, z + 1],
        [ix - dy, iy - dx, z + 1],
    ]
}

thread_local! {
    static POPS: std::cell::Cell<u64> = const { std::cell::Cell::new(0) };
}
/// 这个线程一共出堆几次（接站找路花了多少力气，attach.rs 按它收手）
pub fn pops() -> u64 {
    POPS.with(|p| p.get())
}
/// 记出堆的次数，用完自己加进总数
struct Tick(u64);
impl Drop for Tick {
    fn drop(&mut self) {
        POPS.with(|p| p.set(p.get() + self.0));
    }
}

type BerthWork<'a> = (
    &'a mut Vec<Node>,
    &'a mut Vec<u32>,
    &'a mut Queue,
    &'a mut HashMap<u32, [i32; 3]>,
);

/// [`astar`] 加一层：每个状态分骑没骑过喷涂机两份，没骑过的能沿直线一口气走完那 5 格、变成骑过的，骑过的到终点才算。
/// 走法、代价和 astar 一样。返回路、喷涂机在哪格、朝哪边
fn astar_berth(
    walls: &Walls,
    a: &Ask,
    b: &mut Berth,
    budget: usize,
    stop: i32,
    mut h: impl FnMut(u8, i32, i32, i32) -> i32,
    (node, touched, queue, mids): BerthWork,
) -> (Route, [i32; 3], u8) {
    let g = walls.g;
    let plane = g.plane;
    let ec = g.at(a.end[0], a.end[1], a.end[2]);
    // 编号同 astar，最低 5 位是：骑过 << 4 | 方向 << 1 | 刚升降过；node 的下标是 (格子 × 5 + 方向) × 4 + 骑过 × 2 + 刚升降过
    let zb = 32 - (g.max as u32).leading_zeros();
    let zs = zb + 5;
    let zm = (1u32 << zb) - 1;
    let pack = |c2: usize, z: i32, past: bool, d: u8, lifted: bool| {
        ((c2 as u32) << zb | z as u32) << 5 | (past as u32) << 4 | (d as u32) << 1 | lifted as u32
    };
    let slot = |v: u32| {
        let c = ((v >> 5) & zm) as usize * plane + (v >> zs) as usize;
        (c * 5 + ((v >> 1) & 7) as usize) * 4 + ((v >> 3) & 2 | v & 1) as usize
    };
    let none = (Route::None, [0; 3], 0);
    let [sx, sy, sz] = a.start;
    let from = pack(g.at(sx, sy, 0), sz, false, a.start_dir, false);
    // 还没骑过的，除了到段头的路，喷涂机多半骑得比这里离站还远
    let (near, tall) = (units(b.tidy.near), units(b.tidy.tall));
    let off =
        |[x, y, _]: [i32; 3]| near * ((x - a.start[0]).abs() + (y - a.start[1]).abs() - 1).max(0);
    let wait = |hn: i32, at: [i32; 3]| hn + off(at);
    // 同 Tidy::fee：每远一格、每高一层多付的都是整份，不用每次化整
    let fee = |mid: [i32; 3]| off(mid) + tall * mid[2];
    let h0 = wait(h(a.start_dir, sx, sy, sz), a.start);
    if h0 >= stop {
        return (Route::Cut, [0; 3], 0);
    }
    node[slot(from)] = Node { g: 0, from: NONE };
    touched.push(slot(from) as u32);
    let (climb, bend, f) = (units(a.climb), units(a.turn), f_of(a.lean));
    let mut cut = false;
    queue.reset(h0);
    queue.push(f(0, h0), 0, from);
    let mut tick = Tick(0);
    for _ in 0..budget {
        tick.0 += 1;
        let Some((qg, q)) = queue.pop() else {
            return if cut { (Route::Cut, [0; 3], 0) } else { none };
        };
        let lifted = q & 1 == 1;
        let past = q >> 4 & 1 == 1;
        let d = ((q >> 1) & 7) as u8;
        let z = ((q >> 5) & zm) as i32;
        let c2 = (q >> zs) as usize;
        let c = z as usize * plane + c2;
        if qg != node[slot(q)].g || (!past && node[slot(q | 1 << 4)].g <= qg) {
            continue; // 过期的，或者骑过的那份已经不比它贵
        }
        let y = (c2 / g.w as usize) as i32;
        let x = (c2 % g.w as usize) as i32;
        if c == ec {
            if !past || (lifted && d < 4 && a.end_dir.is_some_and(|e| e != d)) {
                continue;
            }
            return berth_path(g, node, mids, q, (zs, zm), slot, qg as f64 / UNIT);
        }
        let flat = CELL + z * climb;
        // 记下从这里到 to 的走法（比记着的便宜才来）
        let mut put = |node: &mut [Node], to: u32, at: [i32; 3], ng: i32| {
            let nd = ((to >> 1) & 7) as u8;
            let i = slot(to);
            let hn = h(nd, at[0], at[1], at[2]);
            if hn == HINF {
                return false;
            }
            let hn = if to >> 4 & 1 == 1 { hn } else { wait(hn, at) };
            if ng + hn >= stop {
                cut = true;
                return false;
            }
            if node[i].g == i32::MAX {
                touched.push(i as u32);
            }
            node[i] = Node { g: ng, from: q };
            queue.push(f(ng, hn), ng, to);
            true
        };
        for m in 0..6u8 {
            if m < 4 && d < 4 && (m ^ 1 == d || (lifted && m != d)) {
                continue;
            }
            let Some((nx, ny, n2, nz)) = step(g, m, x, y, c2, z) else {
                continue;
            };
            let (nd, cost) = if m < 4 {
                (m, if d < 4 && d != m { flat + bend } else { flat })
            } else {
                (d, LIFT)
            };
            let nc = nz as usize * plane + n2;
            let to = pack(n2, nz, past, nd, m >= 4);
            // 邻格多半早有不贵的走法了，先比代价再看挡不挡
            if qg + cost < node[slot(to)].g && (nc == ec || !walls.blocked(nc, n2)) {
                put(node, to, [nx, ny, nz], qg + cost);
            }
            if past || m >= 4 {
                continue;
            }
            // 从这一格起一口气走完骑喷涂机的 5 格（自己算第 1 格）；起点上游的站口那格也能算第 1 格
            let turn = if d < 4 && d != m { bend } else { 0 };
            let first = q == from && m == a.start_dir;
            let [dx, dy] = DIRS[m as usize];
            // 朝这边走到第几步进段头：剩下的在段里，要顺着段、在第一个取料口之前
            let head = (a.end[0] - x) * dx + (a.end[1] - y) * dy;
            let ahead = head > 0 && a.end == [x + head * dx, y + head * dy, z];
            for n in if first { 3..=4 } else { 4..=4 } {
                let at = |i: i32| [x + i * dx, y + i * dy, z];
                let end = if ahead { head.min(n) } else { n };
                let ([tx, ty, _], mid) = (at(end), at(n - 2));
                if !g.inside(tx, ty, z) || (end < n && (a.end_dir != Some(m) || n - end > b.tap)) {
                    continue;
                }
                let t2 = g.at(tx, ty, 0);
                let to = pack(t2, z, true, m, false);
                let ng = qg + end * flat + turn + fee(mid);
                // 已经有不比这更贵的走法，就不用看放不放得下了
                if ng >= node[slot(to)].g {
                    continue;
                }
                let open = (1..=end).all(|i| {
                    let [cx, cy, _] = at(i);
                    let c = g.at(cx, cy, z);
                    c == ec || !walls.blocked(c, g.at(cx, cy, 0))
                });
                if !open || !walls.sits(mid, m, b.mates) || (b.clash)(mid, m) {
                    continue;
                }
                if put(node, to, [tx, ty, z], ng) {
                    mids.insert(slot(to) as u32, mid);
                }
            }
        }
    }
    none
}

/// 从终点的状态倒着找回来
fn berth_path(
    g: &Grid,
    node: &[Node],
    mids: &HashMap<u32, [i32; 3]>,
    end: u32,
    (zs, zm): (u32, u32),
    slot: impl Fn(u32) -> usize,
    cost: f64,
) -> (Route, [i32; 3], u8) {
    let at = |v: u32| {
        let p2 = (v >> zs) as i32;
        [p2 % g.w, p2 / g.w, ((v >> 5) & zm) as i32]
    };
    let mut cells = vec![at(end)];
    let (mut mid, mut dir) = ([0; 3], 0);
    let mut v = end;
    loop {
        let p = node[slot(v)].from;
        if p == NONE {
            break;
        }
        // 骑喷涂机的那一步一次走了几格
        if (v ^ p) >> 4 & 1 == 1 {
            mid = mids[&(slot(v) as u32)];
            dir = ((v >> 1) & 7) as u8;
            let [dx, dy] = DIRS[dir as usize];
            let to = at(p);
            let mut c = at(v);
            loop {
                c = [c[0] - dx, c[1] - dy, c[2]];
                if c == to {
                    break;
                }
                cells.push(c);
            }
        }
        cells.push(at(p));
        v = p;
    }
    cells.reverse();
    (Route::Path { cells, cost }, mid, dir)
}

// —— 预判 ——

/// 倒着淹用的工作区
#[derive(Default)]
struct Probe {
    dist: Vec<i32>,
    touched: Vec<u32>,
}

/// 从终点倒着最多淹几个状态
const BACK: usize = 400;

impl Probe {
    /// 走之前看得出走不到的：终点围死了、没有进路、倒着淹到底。出发的那几处里围死的去掉，都围死的也走不到
    fn alive(&mut self, walls: &Walls, a: &Ask, from: &mut Vec<Start>) -> bool {
        if walls.enclosed(a.end, from)
            || !walls.reachable(from, a.end, a.end_dir)
            || self.sealed(walls, a, from)
        {
            return false;
        }
        from.retain(|q| !walls.enclosed(q.0, &[(a.end, 0)]));
        !from.is_empty()
    }
    /// 从终点倒着走，只碰得到一小块、里面没有起点：一定走不到。格子连得上也可能进不去（不许掉头、升降那格不拐弯、
    /// 落进终点要顺着链的方向），A* 要把起点那边走得到的全走完才知道
    fn sealed(&mut self, walls: &Walls, a: &Ask, from: &[([i32; 3], u8)]) -> bool {
        let states = walls.g.belts.len() * 10;
        if self.dist.len() < states {
            self.dist.resize(states, i32::MAX);
        }
        let v = self.back(walls, a, from);
        for i in self.touched.drain(..) {
            self.dist[i as usize] = i32::MAX;
        }
        v
    }
    fn back(&mut self, walls: &Walls, a: &Ask, from: &[([i32; 3], u8)]) -> bool {
        let g = walls.g;
        let ec = g.at(a.end[0], a.end[1], a.end[2]);
        // 没有方向的状态只有起点没方向时才有
        let dirs = if from.iter().all(|q| q.1 < 4) { 4 } else { 5 };
        let from: Vec<usize> = (from.iter())
            .map(|&([x, y, z], d)| (g.at(x, y, z) * 5 + d as usize) * 2)
            .collect();
        let (dist, seen) = (&mut self.dist, &mut self.touched);
        // 状态记进 seen 就算淹到了，按记的先后一个个往回走
        let mut add = |seen: &mut Vec<u32>, i: usize| {
            if dist[i] == i32::MAX {
                dist[i] = 0;
                seen.push(i as u32);
            }
        };
        for d in 0..dirs {
            add(seen, (ec * 5 + d) * 2);
            if d == 4 || a.end_dir.is_none_or(|e| e as usize == d) {
                add(seen, (ec * 5 + d) * 2 + 1);
            }
        }
        let mut k = 0;
        while k < seen.len() {
            if seen.len() > BACK {
                return false;
            }
            let i = seen[k] as usize;
            k += 1;
            if from.contains(&i) {
                return false;
            }
            let (c, d, lifted) = (i / 10, i / 2 % 5, i & 1 == 1);
            let (z, c2) = ((c / g.plane) as i32, c % g.plane);
            let (x, y) = ((c2 % g.w as usize) as i32, (c2 / g.w as usize) as i32);
            // 上一格的几种状态（起点那格可以有东西；走到终点就停了，不会穿过去）
            let mut prev = |m: usize, ok: &dyn Fn(usize, bool) -> bool| {
                let Some((_, _, p2, pz)) = step(g, m as u8, x, y, c2, z) else {
                    return;
                };
                let p = pz as usize * g.plane + p2;
                if p == ec {
                    return;
                }
                let shut = walls.blocked(p, p2);
                for pd in 0..dirs {
                    for pl in [false, true] {
                        let j = (p * 5 + pd) * 2 + pl as usize;
                        if ok(pd, pl) && (!shut || from.contains(&j)) {
                            add(seen, j);
                        }
                    }
                }
            };
            if lifted {
                prev(4, &|pd, _| pd == d);
                prev(5, &|pd, _| pd == d);
            } else if d < 4 {
                prev(d ^ 1, &|pd, pl| {
                    pd == 4 || (pd ^ 1 != d && (!pl || pd == d))
                });
            }
        }
        true
    }
}

// —— 看得见障碍的启发值 ——

/// 按距离排的桶至少几个
const HRING: usize = 128;
/// 等着往外扩的先留几个的地方：多数表用不到这么多
const WAIT: usize = 256;
const HINF: i32 = i32::MAX;
/// 表里的代价记得粗一点（一格算 25），乘这么多才是找路的
const FINE: i32 = CELL / 25;
/// 拐一次弯在表里算多少
const BEND: i32 = (TURN * 25.0) as i32;
/// 表里还没走到的格
const OUT: u16 = u16::MAX;
/// 一格只用两个字节，2600 格以外的都记成这么远：估少了不要紧，不能当走不到
const MOST: i32 = OUT as i32 - 1;
/// 建表之前先不看障碍走几步，看出发那头是不是围死了
const PEEK: usize = 256;
/// 先找再查的走几步还没到就查
const PEEP: usize = 128;
/// 一组的表占到这么多字节，要建新表时先随手扔四分之一，再用到时重算（结果一样）；老表接着往外扩的不拦，量过的一组多占两成。wasm 的内存只涨不退，八个线程一起涨。
/// 别挑最久没用的扔：接喷涂机拿同一批几百个终点一轮轮地问，最久没用的正好马上要用
const TABLES: usize = 128 << 20;

/// 一组（一座站）接线用的启发值（stations.js 的 heurContext、heurTable、extendHeur）：放宽的网格上到每个终点的反向最短路，
/// 走多远算多远。这一组各口自己能走的格子当空的，别的照这一组开始时的网格
pub struct Heur {
    step: Steps,
    tables: HashMap<u32, Table>,
    /// 表占到多少字节就扔
    most: usize,
    /// 满了扔哪几张
    dice: u32,
}

/// 从每格水平走出去要几（× 25），走不进去的格是 0。格子另排一遍：每行、每层后面和最前面都多一格（一行）0 当围栏，往哪边走都不用看出没出界
struct Steps {
    of: Vec<u16>,
    /// 一行、一层多少格（连围栏）
    row: usize,
    plane: usize,
    /// 高一层水平走一步多付多少（× 25）
    up: i32,
}

struct Table {
    /// 下标同 [`Steps`]
    d: Vec<u16>,
    /// 等着往外扩的，按距离对桶数取余分桶：每桶最后进来的一个（wait 的下标），空出来的位置串在 spare 后面
    ring: Vec<u32>,
    /// 格子、同一桶的下一个
    wait: Vec<(u32, u32)>,
    spare: u32,
    cur: i32,
    live: usize,
}

impl Steps {
    /// free：第 c 格（平面格 c2）走不走得进去
    fn new(g: &Grid, up: i32, free: impl Fn(usize, usize) -> bool) -> Steps {
        let row = g.w as usize + 1;
        let plane = row * (g.h as usize + 1);
        let mut s = Steps {
            of: vec![0; row + plane * (g.max as usize + 1)],
            row,
            plane,
            up,
        };
        let mut c = 0;
        for z in 0..=g.max {
            let flat = (CELL / FINE + up * z).min(MOST) as u16;
            for y in 0..g.h {
                let i = s.at(0, y, z);
                for (x, v) in s.of[i..i + g.w as usize].iter_mut().enumerate() {
                    if free(c + x, c + x - z as usize * g.plane) {
                        *v = flat;
                    }
                }
                c += g.w as usize;
            }
        }
        s
    }
    #[inline]
    fn at(&self, x: i32, y: i32, z: i32) -> usize {
        self.row * (y as usize + 1) + self.plane * z as usize + x as usize
    }
}

impl Heur {
    /// own：这一组各口自己能走的格（网格下标）；climb 同 [`Ask`] 的
    pub fn new(g: &Grid, own: &[usize], climb: f64) -> Heur {
        let mut mine = vec![false; if own.is_empty() { 0 } else { g.belts.len() }];
        for &c in own {
            mine[c] = true;
        }
        let up = (climb * 25.0 + 1e-6) as i32;
        let free = |c: usize, c2: usize| {
            !g.solid[c2]
                && !(c == c2 && g.ground[c2])
                && (!g.belts[c] || mine.get(c) == Some(&true))
        };
        Heur {
            step: Steps::new(g, up, free),
            tables: HashMap::default(),
            most: TABLES,
            dice: 1,
        }
    }
    /// 从 from 里最近的那处走到 end 的代价下限（每处带出发的方向），绕开这一组开始时就有的障碍。
    /// 走不到、比 most 大的是无穷大
    pub fn floor(
        &mut self,
        g: &Grid,
        from: impl Iterator<Item = ([i32; 3], u8)>,
        end: [i32; 3],
        most: f64,
    ) -> f64 {
        let [ex, ey, ez] = end;
        if !g.inside(ex, ey, ez) {
            return f64::INFINITY;
        }
        let (step, t) = self.table(end);
        // 直线看着近的先问，问出一处以后，别处只用看有没有更近的
        let from = from.filter(|&([x, y, z], _)| g.inside(x, y, z));
        let mut near: Vec<(i32, i32, usize)> = from
            .map(|([x, y, z], d)| {
                let turns = min_turns(d, ex - x, ey - y);
                let flat = ((x - ex).abs() + (y - ey).abs()) * CELL + (z - ez).abs() * LIFT;
                (flat / FINE + turns * BEND, turns, step.at(x, y, z))
            })
            .collect();
        near.sort_unstable();
        let mut most = match most {
            f64::INFINITY => i32::MAX,
            m => (m * UNIT) as i32 / FINE + 2,
        };
        let mut best = f64::INFINITY;
        for (rough, turns, c) in near {
            if rough > most {
                break;
            }
            let bend = turns * BEND;
            let d = t.within(step, c, most - bend);
            if d != HINF {
                most = most.min(d + bend);
                best = best.min((d * FINE) as f64 / UNIT + TURN * turns as f64);
            }
        }
        best
    }
    /// 两格之间的代价下限（× 25，不算拐弯），绕开开工前的障碍。走不到是 None。两头哪头有算过的表就用哪头的
    pub fn least(&mut self, g: &Grid, a: [i32; 3], b: [i32; 3]) -> Option<i32> {
        if ![a, b].iter().all(|c| g.inside(c[0], c[1], c[2])) {
            return None;
        }
        let (mut from, mut to) = (a, b);
        if !self.has(to) && self.has(from) {
            std::mem::swap(&mut from, &mut to);
        }
        let (step, t) = self.table(to);
        Some(t.upto(step, step.at(from[0], from[1], from[2]))).filter(|&d| d != HINF)
    }
    /// 到 end 的表有没有
    fn has(&self, [x, y, z]: [i32; 3]) -> bool {
        self.tables.contains_key(&(self.step.at(x, y, z) as u32))
    }
    /// 到 end 的表，没有就不建
    fn ready(&mut self, [x, y, z]: [i32; 3]) -> Option<(&Steps, &mut Table)> {
        let t = self.tables.get_mut(&(self.step.at(x, y, z) as u32))?;
        Some((&self.step, t))
    }
    fn table(&mut self, [x, y, z]: [i32; 3]) -> (&Steps, &mut Table) {
        let ec = self.step.at(x, y, z) as u32;
        let new = !self.tables.contains_key(&ec);
        while new && self.tables.len() >= 8 && self.held() > self.most {
            let dice = &mut self.dice;
            self.tables.retain(|_, _| {
                *dice = dice.wrapping_mul(1_103_515_245).wrapping_add(12_345);
                *dice >> 30 > 0
            });
        }
        let t = self.tables.entry(ec);
        let step = &self.step;
        (step, t.or_insert_with(|| Table::new(step, ec, z)))
    }
    /// 现在的表一共占多少字节
    fn held(&self) -> usize {
        let one = |t: &Table| {
            size_of_val(&t.d[..])
                + size_of_val(&t.ring[..])
                + t.wait.capacity() * size_of::<(u32, u32)>()
        };
        self.tables.values().map(one).sum()
    }
}

impl Table {
    /// ec 格（在第 z 层，可以有东西）是终点
    fn new(step: &Steps, ec: u32, z: i32) -> Table {
        // 桶数比最贵的一步大（升降 100、最高一层水平走一步）
        let top = step.of.len() / step.plane;
        let ring = (26 + step.up as usize * top).next_power_of_two();
        let mut t = Table {
            d: vec![OUT; step.of.len()],
            ring: vec![NONE; ring.max(HRING)],
            wait: Vec::with_capacity(WAIT),
            spare: NONE,
            cur: 0,
            live: 0,
        };
        t.d[ec as usize] = 0;
        t.spread(
            step,
            ec as usize,
            (CELL / FINE + step.up * z).min(MOST),
            LIFT / FINE,
        );
        t
    }
    /// 第 want 格到终点的代价下限（× 25），走不到是 HINF。距离不大于 cur 的都已经定了，没到的接着算
    #[inline]
    fn upto(&mut self, step: &Steps, want: usize) -> i32 {
        self.within(step, want, HINF)
    }
    /// 同 [`Table::upto`]，比 most 远的也是 HINF
    #[inline]
    fn within(&mut self, step: &Steps, want: usize, most: i32) -> i32 {
        if self.d[want] as i32 > self.cur && self.cur < most {
            self.grow(step, want, most);
        }
        match self.d[want] as i32 {
            d if d <= self.cur && d != OUT as i32 => d,
            _ => HINF,
        }
    }
    fn grow(&mut self, step: &Steps, want: usize, most: i32) {
        while self.live > 0 && self.cur < most && self.d[want] as i32 > self.cur {
            let d = self.cur;
            let b = d as usize & (self.ring.len() - 1);
            // 桶数比最贵的一步大，这一桶里的都正好是 cur 这么远；后来找到更近的就过期了
            let mut i = std::mem::replace(&mut self.ring[b], NONE);
            if i == NONE {
                self.cur += 1;
                continue;
            }
            while i != NONE {
                let (c, next) = self.wait[i as usize];
                self.wait[i as usize].1 = self.spare;
                self.spare = i;
                self.live -= 1;
                i = next;
                let c = c as usize;
                if self.d[c] as i32 == d {
                    let flat = (d + step.of[c] as i32).min(MOST);
                    self.spread(step, c, flat, (d + LIFT / FINE).min(MOST));
                }
            }
        }
        if self.live == 0 {
            self.cur = HINF;
        }
    }
    /// 从 c 格往六面各走一步：水平的到那里是 flat，升降的是 lift。比记着的近就记下，空格接着往外扩
    #[inline]
    fn spread(&mut self, step: &Steps, c: usize, flat: i32, lift: i32) {
        let n = step.of.len();
        let (d, of) = (&mut self.d[..n], &step.of[..n]);
        let mask = self.ring.len() - 1;
        let mut reach = |u: usize, v: i32| {
            if v >= d[u] as i32 {
                return;
            }
            d[u] = v as u16;
            if of[u] == 0 {
                return;
            }
            let b = v as usize & mask;
            let item = (u as u32, self.ring[b]);
            self.ring[b] = match self.spare {
                NONE => {
                    self.wait.push(item);
                    self.wait.len() as u32 - 1
                }
                i => {
                    self.spare = self.wait[i as usize].1;
                    self.wait[i as usize] = item;
                    i
                }
            };
            self.live += 1;
        };
        for u in [c + 1, c - 1, c + step.row, c - step.row] {
            reach(u, flat);
        }
        if c + step.plane < n {
            reach(c + step.plane, lift);
        }
        if c >= step.plane {
            reach(c - step.plane, lift);
        }
    }
}

/// portDir：接到原来的出入口格时，过了这一格链往哪走（按寻路方向）
pub fn port_dir(p: &Port, leg: &Leg) -> Option<u8> {
    let off = |c: &&Cell| c[0] != p.x || c[1] != p.y;
    let next = if p.kind == Io::In {
        leg.cells.iter().find(off)
    } else {
        leg.cells.iter().rev().find(off)
    }?;
    dir_index(jsmath::sign(next[0] - p.x), jsmath::sign(next[1] - p.y))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 表满了扔几张、再用到时重算：最少只留几张和全留着，问出来的一样
    #[test]
    fn few_tables_same_answers() {
        let (w, h, max) = (24, 18, 3);
        let mut seed = 7u32;
        let mut roll = |n: i32| {
            seed = seed.wrapping_mul(1_103_515_245).wrapping_add(12_345);
            (seed >> 16) as i32 % n
        };
        let mut o = Obstacles::default();
        for _ in 0..500 {
            o.belts
                .insert(k3(roll(w) as f64, roll(h) as f64, roll(max + 1) as f64));
        }
        let g = Grid::new(&o, w, h, max);
        let heur = || Heur::new(&g, &[], CLIMB);
        let (mut all, mut few) = (heur(), heur());
        few.most = 0;
        let ends: Vec<[i32; 3]> = (0..24).map(|_| [roll(w), roll(h), roll(max + 1)]).collect();
        let mut near = 0;
        for _ in 0..600 {
            let (a, b, dir) = (
                ends[roll(24) as usize],
                ends[roll(24) as usize],
                roll(4) as u8,
            );
            assert_eq!(all.least(&g, a, b), few.least(&g, a, b));
            let from = || [(a, dir)].into_iter();
            let most = f64::INFINITY;
            assert_eq!(
                all.floor(&g, from(), b, most),
                few.floor(&g, from(), b, most)
            );
            assert!(few.tables.len() <= 8);
            near += all.least(&g, a, b).is_some() as i32;
        }
        assert!(all.tables.len() > 16 && near > 100, "题太简单");
    }

    /// 走得通、可路长过表里记得下的：下限照样给得出，带着表也找得到，和不带表找到的一样
    #[test]
    fn longer_than_a_table_can_count() {
        // 隔一行一堵墙，缺口一左一右，来回走 2804 步
        let (w, h) = (121, 45);
        let mut o = Obstacles::default();
        for y in (1..h).step_by(2) {
            let gap = if y % 4 == 1 { w - 1 } else { 0 };
            for x in (0..w).filter(|&x| x != gap) {
                o.belts.insert(k3(x as f64, y as f64, 0.0));
            }
        }
        let g = Grid::new(&o, w, h, 0);
        let mut heur = Heur::new(&g, &[], CLIMB);
        let ask = Ask {
            start: [0, 0, 0],
            start_dir: 0,
            also: &[],
            end: [w - 1, h - 1, 0],
            end_dir: None,
            ignore: &[],
            cut: f64::INFINITY,
            budget: ATTACH_BUDGET,
            climb: CLIMB,
            turn: TURN,
            lean: 1.0,
        };
        let mut finder = Finder::default();
        let Route::Path { cost, .. } = finder.find(&g, None, &ask) else {
            panic!("不带表也没找到")
        };
        assert!(cost > 2700.0, "题太简单：{cost}");
        let least = heur.floor(&g, [(ask.start, 0)].into_iter(), ask.end, f64::INFINITY);
        assert!(least > 2600.0 && least <= cost, "下限 {least}，真的 {cost}");
        match finder.find(&g, Some(&mut heur), &ask) {
            Route::Path { cost: c, .. } => assert_eq!(c, cost),
            r => panic!("带着表没找到：{r:?}"),
        }
    }

    /// 几处一起找，一处通向一大片死路、把次数用完：别的那处走得通就要找到
    #[test]
    fn one_dead_end_does_not_starve_the_rest() {
        let (w, h) = (60, 40);
        let mut o = Obstacles::default();
        // 西半边是空场，和终点隔着一堵墙；东边只有一条贴着边的路通到终点
        for y in 0..h {
            for x in 30..w {
                if x == 30 || !(y == 0 || x == w - 1) {
                    o.belts.insert(k3(x as f64, y as f64, 0.0));
                }
            }
        }
        let g = Grid::new(&o, w, h, 0);
        let far = ([w - 1, h - 1, 0], 3);
        let ask = Ask {
            start: [29, 0, 0],
            start_dir: 2,
            also: &[far],
            end: [31, 0, 0],
            end_dir: None,
            ignore: &[],
            cut: f64::INFINITY,
            budget: 500,
            climb: CLIMB,
            turn: TURN,
            lean: 1.0,
        };
        let mut finder = Finder::default();
        let one = Ask {
            start: far.0,
            start_dir: far.1,
            also: &[],
            ..ask
        };
        let want = finder.find(&g, None, &one);
        let Route::Path { cost, .. } = want else {
            panic!("单独也没找到")
        };
        assert_eq!(finder.find(&g, None, &ask), want);
        // 刚好等于限价的也算，和单独找一样；两处一样省的走排在前面的那处
        for also in [&[far][..], &[far, far]] {
            let edge = Ask {
                also,
                cut: cost,
                ..ask
            };
            assert!(finder.clear(&g, None, &edge, 1).is_none(), "次数没用完");
            assert_eq!(finder.find(&g, None, &edge), want);
        }
    }

    /// 三百多台的图上，一组的表最多占 128 MB（八个线程一起涨也受得了），又留得下接喷涂机要轮着问的几百个终点：
    /// 每张都从这头算到那头，连等着往外扩的一起数
    #[test]
    fn tables_fit_a_big_chart() {
        let g = Grid::new(&Obstacles::default(), 220, 140, 6);
        let mut h = Heur::new(&g, &[], CLIMB);
        h.most /= 8;
        let (mut top, mut kept) = (0, 0);
        for i in 0..150 {
            h.least(&g, [219, 139, 0], [i, 0, 0]);
            top = top.max(h.held());
            kept = kept.max(h.tables.len());
        }
        let one = top / kept;
        assert!(kept < 150 && top <= h.most + one, "{kept} 张占 {top} 字节");
        assert!(kept * 8 > 250, "只留得下 {} 张", kept * 8);
    }
}
