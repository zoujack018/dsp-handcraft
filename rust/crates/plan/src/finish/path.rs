//! 接站、喷涂、给供电让位共用的障碍和寻路（src/plan/stations.js 的 obstacles、obstacleGrid、pathfind、pathfindH、probe、heurContext）。
//!
//! 一条接线：地面优先，升降昂贵，每拐一次弯多付 TURN。水平走一步高度不变，升降都是原地竖直的一节，只在直行的格子里做。
//! 出堆的先后、浮点加法的顺序和 JS 一样，等价的路挑的是同一条。
use super::cells::{k2, k3, xy_of, xyz_of, HashMap, HashSet};
use super::heap::Heap;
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
    pub max: i32,
    pub plane: usize,
    pub solid: Vec<bool>,
    pub ground: Vec<bool>,
    pub belts: Vec<bool>,
}

impl Grid {
    pub fn new(o: &Obstacles, w: i32, h: i32, max: i32) -> Grid {
        let plane = (w * h) as usize;
        let mut g = Grid {
            w,
            h,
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
        x >= 0 && y >= 0 && x < self.w && y < self.h && z >= 0 && z <= self.max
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
    /// 终点之后链继续走的方向：竖直落进终点时要朝它
    pub end_dir: Option<u8>,
    /// 有带子也能走的格（网格下标）
    pub ignore: &'a [usize],
    /// 只有代价小于它的路才有用
    pub cut: f64,
    /// 估计多半找不到有用的路：先用桶队列预判（只影响速度）
    pub pre: bool,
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

#[derive(Clone, Copy)]
struct Node {
    g: f64,
    from: u32,
}
const FAR: Node = Node {
    g: f64::INFINITY,
    from: NONE,
};
const NONE: u32 = u32::MAX;

/// 寻路的工作区（按线程复用，见 [`with_finder`]）
#[derive(Default)]
pub struct Finder {
    node: Vec<Node>,
    touched: Vec<u32>,
    heap: Heap<(f64, u32)>,
    /// 这一次能走的带子格、要绕开的格（戳）
    ignore: Vec<u32>,
    avoid: Vec<u32>,
    stamp: u32,
    probe: Probe,
    /// 骑过喷涂机的状态（node 的下标）→ 喷涂机在哪格（find_berth）
    mids: HashMap<u32, [i32; 3]>,
    /// 哪些终点出堆预算耗完过：再找它们时先预判（只影响速度）
    spent: HashSet<([i32; 3], u8, i32, i32, i32)>,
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
    /// from 被围在一小块里、碰不到 to
    fn enclosed(&self, from: [i32; 3], to: [i32; 3]) -> bool {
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
                if n == to {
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
    fn reachable(&self, start: [i32; 3], [ex, ey, ez]: [i32; 3], end_dir: Option<u8>) -> bool {
        if start[0] == ex && start[1] == ey {
            return true;
        }
        let open = |c: [i32; 3]| self.g.inside(c[0], c[1], c[2]) && (c == start || !self.hit(c));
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
        2 => (y + 1 < g.h).then(|| (x, y + 1, c2 + w, z)),
        3 => (y > 0).then(|| (x, y - 1, c2 - w, z)),
        4 => (z < g.max).then_some((x, y, c2, z + 1)),
        _ => (z > 0).then_some((x, y, c2, z - 1)),
    }
}

impl Finder {
    /// 找一条接线。路径自己压到自己时把重复的格子当障碍再找，最多几次
    pub fn find(&mut self, g: &Grid, mut heur: Option<&mut Heur>, a: &Ask) -> Route {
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
            let r = self.once(g, heur.as_deref_mut(), a, ig);
            let Route::Path { cells, .. } = &r else {
                return r;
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
                return r;
            }
        }
        Route::None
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
        if walls.enclosed(a.end, a.start)
            || walls.enclosed(a.start, a.end)
            || !walls.reachable(a.start, a.end, a.end_dir)
            || self.probe.sealed(&walls, a)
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
            &mut self.heap,
            &mut self.mids,
        );
        let r = match heur {
            None => {
                let h = |_: usize, _: u8, x: i32, y: i32, z: i32| {
                    ((x - ex).abs() + (y - ey).abs() + z * 4) as f64
                };
                let stop = a.cut + ez as f64 * 4.0 + 1e-6;
                astar_berth(&walls, a, b, budget, stop, h, work)
            }
            Some(heur) => {
                let (free, t) = heur.table(g, g.at(ex, ey, ez) as u32);
                let h0 = t.upto(g, free, g.at(sx, sy, sz));
                if h0 == HINF {
                    return none;
                }
                // 同 once：至少要拐的几次另加
                let bend = |d: u8, x: i32, y: i32| a.turn * min_turns(d, ex - x, ey - y) as f64;
                if h0 as f64 * HK + bend(a.start_dir, sx, sy) >= a.cut + 1e-6 {
                    return (Route::Cut, [0; 3], 0);
                }
                let h = |c: usize, d: u8, x: i32, y: i32, _: i32| match t.upto(g, free, c) {
                    HINF => f64::INFINITY,
                    v => v as f64 * HK + bend(d, x, y),
                };
                astar_berth(&walls, a, b, budget, a.cut + 1e-6, h, work)
            }
        };
        for i in self.touched.drain(..) {
            self.node[i as usize] = FAR;
        }
        r
    }

    fn once(&mut self, g: &Grid, heur: Option<&mut Heur>, a: &Ask, stamp: u32) -> Route {
        let ([sx, sy, sz], [ex, ey, ez]) = (a.start, a.end);
        if a.cut != f64::INFINITY
            && straight_floor(a.start_dir, ex - sx, ey - sy) + 4.0 * (ez - sz).abs() as f64
                >= a.cut + 1e-6
        {
            return Route::Cut;
        }
        if !g.inside(sx, sy, sz) || !g.inside(ex, ey, ez) {
            return Route::None;
        }
        let walls = Walls {
            g,
            ignore: &self.ignore,
            avoid: &self.avoid,
            ig: stamp,
            av: stamp,
        };
        if walls.enclosed(a.end, a.start)
            || walls.enclosed(a.start, a.end)
            || !walls.reachable(a.start, a.end, a.end_dir)
            || self.probe.sealed(&walls, a)
        {
            return Route::None;
        }
        let budget = a.budget.min(g.belts.len() * 5);
        let key = (a.end, a.end_dir.unwrap_or(NO_DIR), g.w, g.h, g.max);
        let states = g.belts.len() * 10;
        if self.node.len() < states {
            self.node.resize(states, FAR);
        }
        let (r, left) = match heur {
            None => {
                let pre = a.pre && a.cut != f64::INFINITY;
                if pre || self.spent.contains(&key) {
                    match self.probe.run(&walls, a, budget) {
                        Verdict::Dead => return Route::None,
                        Verdict::Dear => return Route::Cut,
                        Verdict::Unsure => {}
                    }
                }
                let h = |_: usize, _: u8, x: i32, y: i32, z: i32| {
                    ((x - ex).abs() + (y - ey).abs() + z * 4) as f64
                };
                let stop = a.cut + ez as f64 * 4.0 + 1e-6;
                astar(
                    &walls,
                    a,
                    budget,
                    stop,
                    h,
                    &mut self.node,
                    &mut self.touched,
                    &mut self.heap,
                )
            }
            Some(heur) => {
                let (free, t) = heur.table(g, g.at(ex, ey, ez) as u32);
                let h0 = t.upto(g, free, g.at(sx, sy, sz));
                if h0 == HINF {
                    return Route::None;
                }
                // 看得见障碍的距离没算拐弯，至少要拐的几次另加
                let bend = |d: u8, x: i32, y: i32| a.turn * min_turns(d, ex - x, ey - y) as f64;
                if h0 as f64 * HK + bend(a.start_dir, sx, sy) >= a.cut + 1e-6 {
                    return Route::Cut;
                }
                let h = |c: usize, d: u8, x: i32, y: i32, _: i32| match t.upto(g, free, c) {
                    HINF => f64::INFINITY,
                    v => v as f64 * HK + bend(d, x, y),
                };
                astar(
                    &walls,
                    a,
                    budget,
                    a.cut + 1e-6,
                    h,
                    &mut self.node,
                    &mut self.touched,
                    &mut self.heap,
                )
            }
        };
        for i in self.touched.drain(..) {
            self.node[i as usize] = FAR;
        }
        if r == Route::None && left {
            // 预算耗完了：记下这个终点
            if self.spent.len() >= 4096 {
                self.spent.clear();
            }
            self.spent.insert(key);
        }
        r
    }
}

/// 主循环。堆顶的 f 到了 stop 就返回 Cut。第二项：堆里还有没有东西
#[allow(clippy::too_many_arguments)]
fn astar(
    walls: &Walls,
    a: &Ask,
    budget: usize,
    stop: f64,
    mut h: impl FnMut(usize, u8, i32, i32, i32) -> f64,
    node: &mut [Node],
    touched: &mut Vec<u32>,
    heap: &mut Heap<(f64, u32)>,
) -> (Route, bool) {
    let g = walls.g;
    let plane = g.plane;
    let ec = g.at(a.end[0], a.end[1], a.end[2]);
    // 堆里存的编号：平面格 << (zb + 4) | 层 << 4 | 方向 << 1 | 刚升降过；node 的下标是 (格子 × 5 + 方向) × 2 + 刚升降过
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
    let [sx, sy, sz] = a.start;
    let from = pack(g.at(sx, sy, 0), sz, a.start_dir, false);
    heap.clear();
    node[slot(from)] = Node { g: 0.0, from: NONE };
    touched.push(slot(from) as u32);
    let lean = a.lean;
    // 有没有因为比不过 cut 丢掉的
    let mut cut = false;
    let h0 = h(g.at(sx, sy, sz), a.start_dir, sx, sy, sz);
    heap.push(h0 * lean, (0.0, from));
    for _ in 0..budget {
        let Some(f) = heap.top() else {
            return (if cut { Route::Cut } else { Route::None }, false);
        };
        if lean == 1.0 && f >= stop {
            return (Route::Cut, true);
        }
        let (_, (qg, q)) = heap.pop().expect("刚看过");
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
            return (Route::Path { cells, cost: qg }, true);
        }
        let flat = 1.0 + z as f64 * a.climb; // 水平走一步的代价（拐弯再加 a.turn）
        for m in 0..6u8 {
            // 不掉头；升降的那一格不拐弯
            if m < 4 && d < 4 && (m ^ 1 == d || (lifted && m != d)) {
                continue;
            }
            let Some((nx, ny, n2, nz)) = step(g, m, x, y, c2, z) else {
                continue;
            };
            let (nd, cost) = if m < 4 {
                (m, if d < 4 && d != m { flat + a.turn } else { flat })
            } else {
                (d, 4.0)
            };
            let nc = nz as usize * plane + n2;
            if nc != ec && walls.blocked(nc, n2) {
                continue;
            }
            let i = (nc * 5 + nd as usize) * 2 + (m >= 4) as usize;
            let ng = qg + cost;
            let old = node[i].g;
            if ng >= old {
                continue;
            }
            let hn = h(nc, nd, nx, ny, nz);
            if hn == f64::INFINITY {
                continue;
            }
            if lean > 1.0 && ng + hn >= stop {
                cut = true;
                continue;
            }
            if old == f64::INFINITY {
                touched.push(i as u32);
            }
            node[i] = Node { g: ng, from: q };
            heap.push(ng + hn * lean, (ng, pack(n2, nz, nd, m >= 4)));
        }
    }
    (Route::None, !heap.is_empty())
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

type BerthWork<'a> = (
    &'a mut Vec<Node>,
    &'a mut Vec<u32>,
    &'a mut Heap<(f64, u32)>,
    &'a mut HashMap<u32, [i32; 3]>,
);

/// [`astar`] 加一层：每个状态分骑没骑过喷涂机两份，没骑过的能沿直线一口气走完那 5 格、变成骑过的，骑过的到终点才算。
/// 走法、代价和 astar 一样。返回路、喷涂机在哪格、朝哪边
fn astar_berth(
    walls: &Walls,
    a: &Ask,
    b: &mut Berth,
    budget: usize,
    stop: f64,
    mut h: impl FnMut(usize, u8, i32, i32, i32) -> f64,
    (node, touched, heap, mids): BerthWork,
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
    heap.clear();
    node[slot(from)] = Node { g: 0.0, from: NONE };
    touched.push(slot(from) as u32);
    // 还没骑过的，除了到段头的路，喷涂机多半骑得比这里离站还远
    let tidy = b.tidy;
    let wait = |hn: f64, at: [i32; 3]| {
        let far = (at[0] - a.start[0]).abs() + (at[1] - a.start[1]).abs();
        hn + tidy.near * (far - 1).max(0) as f64
    };
    let h0 = wait(h(g.at(sx, sy, sz), a.start_dir, sx, sy, sz), a.start);
    if h0 >= stop {
        return (Route::Cut, [0; 3], 0);
    }
    let lean = a.lean;
    let mut cut = false;
    heap.push(h0 * lean, (0.0, from));
    for _ in 0..budget {
        let Some((f, (qg, q))) = heap.pop() else {
            return if cut { (Route::Cut, [0; 3], 0) } else { none };
        };
        if lean == 1.0 && f >= stop {
            return (Route::Cut, [0; 3], 0);
        }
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
            return berth_path(g, node, mids, q, (zs, zm), slot, qg);
        }
        let flat = 1.0 + z as f64 * a.climb;
        let mut put = |to: u32, nc: usize, at: [i32; 3], cost: f64| {
            let nd = ((to >> 1) & 7) as u8;
            let i = slot(to);
            let ng = qg + cost;
            let old = node[i].g;
            if ng >= old {
                return false;
            }
            let hn = h(nc, nd, at[0], at[1], at[2]);
            if hn == f64::INFINITY {
                return false;
            }
            let hn = if to >> 4 & 1 == 1 { hn } else { wait(hn, at) };
            if lean > 1.0 && ng + hn >= stop {
                cut = true;
                return false;
            }
            if old == f64::INFINITY {
                touched.push(i as u32);
            }
            node[i] = Node { g: ng, from: q };
            heap.push(ng + hn * lean, (ng, to));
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
                (m, if d < 4 && d != m { flat + a.turn } else { flat })
            } else {
                (d, 4.0)
            };
            let nc = nz as usize * plane + n2;
            if nc != ec && walls.blocked(nc, n2) {
                continue;
            }
            put(pack(n2, nz, past, nd, m >= 4), nc, [nx, ny, nz], cost);
            if past || m >= 4 {
                continue;
            }
            // 从这一格起一口气走完骑喷涂机的 5 格（自己算第 1 格）；起点上游的站口那格也能算第 1 格
            let turn = if d < 4 && d != m { a.turn } else { 0.0 };
            let first = q == from && m == a.start_dir;
            for n in if first { 3..=4 } else { 4..=4 } {
                let [dx, dy] = DIRS[m as usize];
                let at = |i: i32| [x + i * dx, y + i * dy, z];
                // 走到第几步进段头：剩下的在段里，要顺着段、在第一个取料口之前
                let mut end = n;
                let ok = (1..=n).all(|i| {
                    let [cx, cy, _] = at(i);
                    if i > end {
                        return true;
                    }
                    if !g.inside(cx, cy, z) {
                        return false;
                    }
                    let c = g.at(cx, cy, z);
                    if c == ec {
                        end = i;
                        return i == n || (a.end_dir == Some(m) && n - i <= b.tap);
                    }
                    !walls.blocked(c, g.at(cx, cy, 0))
                });
                let mid = at(n - 2);
                if !ok || !walls.sits(mid, m, b.mates) || (b.clash)(mid, m) {
                    continue;
                }
                let [tx, ty, _] = at(end);
                let t2 = g.at(tx, ty, 0);
                let to = pack(t2, z, true, m, false);
                let cost = end as f64 * flat
                    + turn
                    + tidy.fee(mid, a.start);
                if put(to, z as usize * plane + t2, [tx, ty, z], cost) {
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

enum Verdict {
    /// A* 一定找不到
    Dead,
    /// 找到的路代价都不小于 cut
    Dear,
    Unsure,
}

/// 桶队列的工作区（stations.js 的 probe）：代价是 A* 的 25 倍，全是整数，按 f 一层层出。
/// 出到第 F 层时 F 以下已经出过预算那么多个状态，或者队列空了，A* 一定找不到
#[derive(Default)]
struct Probe {
    dist: Vec<i32>,
    touched: Vec<u32>,
    /// 状态、代价、同一桶的下一个
    q: Vec<(u32, i32, u32)>,
}

/// 从终点倒着最多淹几个状态
const BACK: usize = 400;

/// 一步 f 最多涨 200，环形桶数要比它大
const RING: usize = 512;

impl Probe {
    fn run(&mut self, walls: &Walls, a: &Ask, budget: usize) -> Verdict {
        let g = walls.g;
        let states = g.belts.len() * 10;
        if self.dist.len() < states {
            self.dist.resize(states, i32::MAX);
        }
        let v = self.go(walls, a, budget);
        for i in self.touched.drain(..) {
            self.dist[i as usize] = i32::MAX;
        }
        v
    }
    /// 从终点倒着走，只碰得到一小块、里面没有起点：一定走不到。格子连得上也可能进不去（不许掉头、升降那格不拐弯、
    /// 落进终点要顺着链的方向），A* 要把起点那边走得到的全走完才知道
    fn sealed(&mut self, walls: &Walls, a: &Ask) -> bool {
        let states = walls.g.belts.len() * 10;
        if self.dist.len() < states {
            self.dist.resize(states, i32::MAX);
        }
        let v = self.back(walls, a);
        for i in self.touched.drain(..) {
            self.dist[i as usize] = i32::MAX;
        }
        v
    }
    fn back(&mut self, walls: &Walls, a: &Ask) -> bool {
        let g = walls.g;
        let ec = g.at(a.end[0], a.end[1], a.end[2]);
        let from = (g.at(a.start[0], a.start[1], a.start[2]) * 5 + a.start_dir as usize) * 2;
        // 没有方向的状态只有起点没方向时才有
        let dirs = if a.start_dir < 4 { 4 } else { 5 };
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
            if i == from {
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
                        if ok(pd, pl) && (!shut || j == from) {
                            add(seen, j);
                        }
                    }
                }
            };
            if lifted {
                prev(4, &|pd, _| pd == d);
                prev(5, &|pd, _| pd == d);
            } else if d < 4 {
                prev(d ^ 1, &|pd, pl| pd == 4 || (pd ^ 1 != d && (!pl || pd == d)));
            }
        }
        true
    }
    fn go(&mut self, walls: &Walls, a: &Ask, budget: usize) -> Verdict {
        let g = walls.g;
        let plane = g.plane;
        let [ex, ey, ez] = a.end;
        let ec = g.at(ex, ey, ez);
        let [sx, sy, sz] = a.start;
        let mut head = [NONE; RING];
        let from = ((g.at(sx, sy, sz) * 5 + a.start_dir as usize) * 2) as u32;
        let mut f = 25 * ((sx - ex).abs() + (sy - ey).abs()) + 100 * sz;
        self.dist[from as usize] = 0;
        self.touched.push(from);
        self.q.clear();
        self.q.push((from, 0, NONE));
        head[f as usize % RING] = 0;
        let mut live = 1;
        let mut below = 0; // f 比当前层小的、出过的状态
        let mut at = 0; // 当前层出过的状态
        let cut_f = if a.cut == f64::INFINITY {
            f64::INFINITY
        } else {
            25.0 * (a.cut + 1e-6) + (100 * ez) as f64
        };
        if f as f64 >= cut_f {
            return Verdict::Dear;
        }
        while live > 0 {
            let b = f as usize % RING;
            let e = head[b];
            if e == NONE {
                f += 1;
                below += at;
                at = 0;
                if below >= budget {
                    return Verdict::Dead;
                }
                if f as f64 >= cut_f {
                    return Verdict::Dear;
                }
                continue;
            }
            let (qi, qg, next) = self.q[e as usize];
            head[b] = next;
            live -= 1;
            if qg != self.dist[qi as usize] {
                continue;
            }
            let lifted = qi & 1 == 1;
            let d = ((qi >> 1) % 5) as u8;
            let c = (qi / 10) as usize;
            if c == ec {
                if lifted && d < 4 && a.end_dir.is_some_and(|e| e != d) {
                    continue;
                }
                return Verdict::Unsure;
            }
            at += 1;
            let z = (c / plane) as i32;
            let c2 = c % plane;
            let y = (c2 / g.w as usize) as i32;
            let x = (c2 % g.w as usize) as i32;
            let flat = 25 + 3 * z;
            for m in 0..6u8 {
                if m < 4 && d < 4 && (m ^ 1 == d || (lifted && m != d)) {
                    continue;
                }
                let Some((nx, ny, n2, nz)) = step(g, m, x, y, c2, z) else {
                    continue;
                };
                let (nd, cost) = if m < 4 {
                    (m, if d < 4 && d != m { flat + 50 } else { flat })
                } else {
                    (d, 100)
                };
                let nc = nz as usize * plane + n2;
                if nc != ec && walls.blocked(nc, n2) {
                    continue;
                }
                let i = (nc * 5 + nd as usize) * 2 + (m >= 4) as usize;
                let ng = qg + cost;
                let old = self.dist[i];
                if ng >= old {
                    continue;
                }
                if old == i32::MAX {
                    self.touched.push(i as u32);
                }
                self.dist[i] = ng;
                let nf = ng + 25 * ((nx - ex).abs() + (ny - ey).abs()) + 100 * nz;
                let b = nf as usize % RING;
                self.q.push((i as u32, ng, head[b]));
                head[b] = self.q.len() as u32 - 1;
                live += 1;
            }
        }
        Verdict::Dead
    }
}

// —— 看得见障碍的启发值 ——

/// 按距离排的桶至少几个
const HRING: usize = 128;
const HINF: i32 = i32::MAX;
/// 换回寻路的代价，乘 (1 − 1e-9) 盖住浮点舍入
const HK: f64 = (1.0 - 1e-9) / 25.0;

/// 一组（一座站）接线用的启发值（stations.js 的 heurContext、heurTable、extendHeur）：放宽的网格上到每个终点的反向最短路，
/// 走多远算多远。这一组各口自己能走的格子当空的，别的照这一组开始时的网格
pub struct Heur {
    free: Vec<bool>,
    tables: HashMap<u32, Table>,
    /// 高一层水平走一步多付多少（× 25）
    up: i32,
}

struct Table {
    d: Vec<i32>,
    /// 等着往外扩的：格子、坐标（x、y 各 12 位，z 8 位）、距离
    ring: Vec<Vec<(u32, u32, i32)>>,
    cur: i32,
    live: usize,
    up: i32,
}

impl Heur {
    /// own：这一组各口自己能走的格（网格下标）；climb 同 [`Ask`] 的
    pub fn new(g: &Grid, own: &[usize], climb: f64) -> Heur {
        let mut free: Vec<bool> = (0..g.belts.len())
            .map(|c| {
                let c2 = c % g.plane;
                !(g.solid[c2] || g.belts[c] || (c == c2 && g.ground[c2]))
            })
            .collect();
        for &c in own {
            let c2 = c % g.plane;
            if !g.solid[c2] && !(c == c2 && g.ground[c2]) {
                free[c] = true;
            }
        }
        Heur {
            free,
            tables: HashMap::default(),
            up: (climb * 25.0 + 1e-6) as i32,
        }
    }
    /// 从 start 朝 dir 走到 end 的代价下限，绕开这一组开始时就有的障碍。走不到是无穷大
    pub fn floor(&mut self, g: &Grid, start: [i32; 3], dir: u8, end: [i32; 3]) -> f64 {
        let [[sx, sy, sz], [ex, ey, ez]] = [start, end];
        if !g.inside(sx, sy, sz) || !g.inside(ex, ey, ez) {
            return f64::INFINITY;
        }
        let (free, t) = self.table(g, g.at(ex, ey, ez) as u32);
        match t.upto(g, free, g.at(sx, sy, sz)) {
            HINF => f64::INFINITY,
            d => d as f64 * HK + TURN * min_turns(dir, ex - sx, ey - sy) as f64,
        }
    }
    /// 两格之间的代价下限（× 25，不算拐弯），绕开开工前的障碍。走不到是 None。两头哪头有算过的表就用哪头的
    pub fn least(&mut self, g: &Grid, a: [i32; 3], b: [i32; 3]) -> Option<i32> {
        let at = |c: [i32; 3]| g.inside(c[0], c[1], c[2]).then(|| g.at(c[0], c[1], c[2]));
        let (mut from, mut to) = (at(a)?, at(b)?);
        if !self.tables.contains_key(&(to as u32)) && self.tables.contains_key(&(from as u32)) {
            std::mem::swap(&mut from, &mut to);
        }
        let (free, t) = self.table(g, to as u32);
        Some(t.upto(g, free, from)).filter(|&d| d != HINF)
    }
    fn table(&mut self, g: &Grid, ec: u32) -> (&[bool], &mut Table) {
        let n = self.free.len();
        // 桶数比最贵的一步大（升降 100、最高一层水平走一步）
        let ring = (26 + self.up as usize * g.max as usize).next_power_of_two();
        let up = self.up;
        let t = self.tables.entry(ec).or_insert_with(|| {
            let mut d = vec![HINF; n];
            d[ec as usize] = 0;
            let mut ring = vec![Vec::new(); ring.max(HRING)];
            let (z, c2) = (ec as usize / g.plane, ec as usize % g.plane);
            let (x, y) = (c2 % g.w as usize, c2 / g.w as usize);
            ring[0].push((ec, (x << 20 | y << 8 | z) as u32, 0));
            Table {
                d,
                ring,
                cur: 0,
                live: 1,
                up,
            }
        });
        (&self.free, t)
    }
}

impl Table {
    /// 第 want 格到终点的代价下限（× 25），走不到是 HINF。距离不大于 cur 的都已经定了，没到的接着算
    #[inline]
    fn upto(&mut self, g: &Grid, free: &[bool], want: usize) -> i32 {
        if self.d[want] > self.cur {
            self.grow(g, free, want);
        }
        self.d[want]
    }
    fn grow(&mut self, g: &Grid, free: &[bool], want: usize) {
        let many = self.ring.len();
        while self.live > 0 && self.d[want] > self.cur {
            let at = self.cur as usize % many;
            let Some((c, at, d)) = self.ring[at].pop() else {
                self.ring[at] = Vec::new(); // 用完的桶还掉内存：大图一份活有几百张表，留着能占到 1 GB 多
                self.cur += 1;
                continue;
            };
            self.live -= 1;
            let c = c as usize;
            if d != self.d[c] {
                continue;
            }
            let [x, y, z] = [at >> 20, at >> 8 & 0xfff, at & 0xff];
            let flat = d + 25 + self.up * z as i32;
            let w = g.w as usize;
            for (ok, u, to, nd) in [
                (x + 1 < g.w as u32, c + 1, at.wrapping_add(1 << 20), flat),
                (x > 0, c.wrapping_sub(1), at.wrapping_sub(1 << 20), flat),
                (y + 1 < g.h as u32, c + w, at.wrapping_add(1 << 8), flat),
                (y > 0, c.wrapping_sub(w), at.wrapping_sub(1 << 8), flat),
                (z < g.max as u32, c + g.plane, at + 1, d + 100),
                (z > 0, c.wrapping_sub(g.plane), at.wrapping_sub(1), d + 100),
            ] {
                if !ok || nd >= self.d[u] {
                    continue;
                }
                self.d[u] = nd;
                if free[u] {
                    self.ring[nd as usize % many].push((u as u32, to, nd));
                    self.live += 1;
                }
            }
        }
        if self.live == 0 {
            self.cur = HINF;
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
