//! 接边缘站（src/plan/stations.js 的 attachStations）：把要接站的口按物品分成几座站，一座一座放。每座挑几个空得下的站位，
//! 各自把这一组的口都接一遍，挑外框长得少、接线省的那个。选站位、比分的先后和 JS 一样；一个口从最近的几个站口一起找，走最省的那条。
use super::cells::{k2, k3, xy_of, HashMap, HashSet};
use super::coords::{crop_to_content, translate_layout};
use super::path::{
    dir_index, obstacles, pops, port_dir, port_stub, straight_floor, with_finder, Ask, Finder, Grid,
    Heur, Mate, Obstacles, Route, Rows, Tidy, ATTACH_BUDGET, CLIMB, DIRS, POCKET, TURN,
};
use super::power::{fit_placement, place_power_in};
use super::seats::{first_tap, Clash, Ride, Rider, Seat};
use super::stations::{station_slots, AttachOpts, Stuck};
use crate::avoid::avoid_clash;
use crate::shared::{gap_end, keep_free_slot, station_item_cap, zone_ew};
use data::rules::station::{is_guessed_port, STATION_PORTS};
use data::{
    game_boxes, power_cells, station_ew_ratio, station_ew_x, station_span, ItemId, STATION_CLEAR, STATION_EW,
    STATION_GAP, STATION_GAP_PLS, STATION_HALF,
};
use model::ids::{ItemKey, RealItem};
use model::layout::{
    Cell, Io, Layout, LegKind, LegStation, Part, PowerReserve, Site, Station, StationItem, StationPort,
    StationRole,
};
use model::options::{AvoidStation, StationSlots, StationType};
use model::Graph;

/// 留给增产剂带的站口：从口外走得到这么多格才算走得出去
const PRO_OPEN: usize = 200;
/// 跨线的块接一遍站最多出堆几次：接得成的用不了这么多，接不成的会一个站位一个站位地试下去，一张十几秒
const ATTACH_POPS: u64 = 8_000_000;
/// 一座站最多接几个口
const PORTS: usize = 12;

/// 一座站里的一种物品：要用的设为需求，送出去的设为供应
#[derive(Clone, Debug)]
struct Item {
    id: RealItem,
    role: StationRole,
    /// l.ports 的下标
    ports: Vec<usize>,
}

fn count(g: &[Item]) -> usize {
    g.iter().map(|it| it.ports.len()).sum()
}

/// stationGroups：哪几种物品放一座站
fn station_groups(
    l: &Layout,
    slots: &StationSlots,
    west: &[RealItem],
    along_x: bool,
) -> Vec<Vec<Item>> {
    let mut by: Vec<(RealItem, Io, Vec<usize>)> = Vec::new();
    for (i, p) in l.ports.iter().enumerate() {
        let id = p.item_id.real();
        if west.contains(&id) {
            continue; // 不接站的物品
        }
        match by.iter_mut().find(|b| b.0 == id && b.1 == p.kind) {
            Some(b) => b.2.push(i),
            None => by.push((id, p.kind, vec![i])),
        }
    }
    let mut items: Vec<(f64, Item)> = Vec::new();
    for (id, kind, ports) in by {
        for part in ports.chunks(PORTS) {
            let at = |&i: &usize| if along_x { l.ports[i].x } else { l.ports[i].y };
            let mean = part.iter().map(at).sum::<f64>() / part.len() as f64;
            let role = if kind == Io::In {
                StationRole::Demand
            } else {
                StationRole::Supply
            };
            let ports = part.to_vec();
            items.push((mean, Item { id, role, ports }));
        }
    }
    items.sort_by(|a, b| {
        a.0.total_cmp(&b.0)
            .then(b.1.ports.len().cmp(&a.1.ports.len()))
    });
    let cap = station_item_cap(Some(slots));
    let mut groups: Vec<Vec<Item>> = Vec::new();
    for (_, it) in items {
        let g = groups.iter_mut().find(|g| {
            (g.len() as f64) < cap
                && count(g) + it.ports.len() <= PORTS
                && !g.iter().any(|q| q.id == it.id)
        });
        match g {
            Some(g) => g.push(it),
            None => groups.push(vec![it]),
        }
    }
    keep_free_slot(&mut groups, Some(slots));
    groups.sort_by_key(|g| std::cmp::Reverse(count(g)));
    groups
}

/// 一座站另算多少格（7×7 的身子、塔位、站间距），分组时和接线长短一起比
const NEAR_STATION: f64 = 160.0;
/// 两个口差这么多格以内算在一处，一处里同一种物品的排在一起
const NEAR_COL: f64 = 32.0;

/// 就近分组（AttachOpts.near，跨线图的块用）：图有几百格长时，照物品分组会让一座站去接从头到尾的带子。
/// 这里把口从左到右排好，切成一段一段，每段一座站：种数、条数不超，各段的接线（到这一段中间那个口的左右距离）加上站的开销最省
fn near_groups(l: &Layout, slots: &StationSlots, west: &[RealItem]) -> Vec<Vec<Item>> {
    let mut all: Vec<(i64, RealItem, Io, f64, usize)> = (l.ports.iter().enumerate())
        .filter(|(_, p)| !west.contains(&p.item_id.real()))
        .map(|(i, p)| ((p.x / NEAR_COL).floor() as i64, p.item_id.real(), p.kind, p.x, i))
        .collect();
    all.sort_by(|a, b| a.0.cmp(&b.0).then(a.1 .0.cmp(&b.1 .0)).then((a.2 == Io::In).cmp(&(b.2 == Io::In))).then(a.3.total_cmp(&b.3)).then(a.4.cmp(&b.4)));
    let cap = station_item_cap(Some(slots)) as usize;
    let n = all.len();
    // best[k]：前 k 个口最省多少、最后一段从哪个口起
    let mut best = vec![(f64::INFINITY, 0usize); n + 1];
    best[0].0 = 0.0;
    for k in 1..=n {
        let mut kinds: Vec<(RealItem, Io)> = Vec::new();
        for j in (0..k).rev() {
            let q = &all[j];
            if k - j > PORTS {
                break;
            }
            if !kinds.contains(&(q.1, q.2)) {
                // 一座站里同一种物品只能有一格：又进又出的分到两座
                if kinds.len() == cap || kinds.iter().any(|x| x.0 == q.1) {
                    break;
                }
                kinds.push((q.1, q.2));
            }
            let mut xs: Vec<f64> = all[j..k].iter().map(|q| q.3).collect();
            xs.sort_by(f64::total_cmp);
            let mid = xs[xs.len() / 2];
            let cost = best[j].0 + NEAR_STATION + xs.iter().map(|x| (x - mid).abs()).sum::<f64>();
            if cost < best[k].0 {
                best[k] = (cost, j);
            }
        }
    }
    let mut groups: Vec<Vec<Item>> = Vec::new();
    let mut k = n;
    while k > 0 {
        let j = best[k].1;
        let mut g: Vec<Item> = Vec::new();
        for q in &all[j..k] {
            match g.iter_mut().find(|it| it.id == q.1) {
                Some(it) => it.ports.push(q.4),
                None => g.push(Item { id: q.1, role: if q.2 == Io::In { StationRole::Demand } else { StationRole::Supply }, ports: vec![q.4] }),
            }
        }
        groups.push(g);
        k = j;
    }
    keep_free_slot(&mut groups, Some(slots));
    groups.sort_by_key(|g| std::cmp::Reverse(count(g)));
    groups
}

/// splitGroup：接不上的一组拆成两组
fn split_group(l: &Layout, g: &[Item]) -> Option<[Vec<Item>; 2]> {
    if g.len() > 1 {
        let (a, b) = g.split_at(g.len().div_ceil(2));
        return Some([a.to_vec(), b.to_vec()]);
    }
    let it = &g[0];
    if it.ports.len() < 4 {
        return None;
    }
    let at = |i: usize| [l.ports[i].x, l.ports[i].y];
    let span = |k: usize| {
        let v = || it.ports.iter().map(|&i| at(i)[k]);
        v().fold(f64::NEG_INFINITY, f64::max) - v().fold(f64::INFINITY, f64::min)
    };
    let (a, b) = if span(0) >= span(1) { (0, 1) } else { (1, 0) };
    let mut ports = it.ports.clone();
    ports.sort_by(|&p, &q| {
        let (p, q) = (at(p), at(q));
        p[a].total_cmp(&q[a]).then(p[b].total_cmp(&q[b]))
    });
    let tail = ports.split_off(ports.len().div_ceil(2));
    let part = |ports| {
        vec![Item {
            ports,
            ..it.clone()
        }]
    };
    Some([part(ports), part(tail)])
}

/// 站心放在哪不压东西（stationFits）
struct Fits {
    /// 前缀和：(y, x) 左下方挡站身的格数，一行 w + 1 个
    sum: Vec<i32>,
    clash: Vec<bool>,
    w: usize,
}

impl Fits {
    fn new(graph: &Graph, l: &Layout, cells: &[[i32; 2]], w: i32, h: i32) -> Fits {
        let (wu, hu) = (w as usize, h as usize);
        let mut mark = vec![0i32; wu * hu];
        for &[x, y] in cells {
            if x >= 0 && y >= 0 && x < w && y < h {
                mark[y as usize * wu + x as usize] = 1;
            }
        }
        let mut sum = vec![0i32; (wu + 1) * (hu + 1)];
        for y in 0..hu {
            let mut row = 0;
            for x in 0..wu {
                row += mark[y * wu + x];
                sum[(y + 1) * (wu + 1) + x + 1] = sum[y * (wu + 1) + x + 1] + row;
            }
        }
        // 工厂的碰撞体；按纬度区排时东西向还要按建造盒在那区最窄的格上不碰
        let mut clash = vec![false; wu * hu];
        let half = game_boxes(ItemId(2104))
            .expect("物流站有建造盒")
            .iter()
            .fold(f64::NEG_INFINITY, |a, b| a.max(b.x1));
        let st_ew = half / zone_ew(graph, &l.pos).unwrap_or(1.0);
        for p in l.pos.values() {
            let g = graph.group(p.g);
            let [sx, sy] = g.collider_shift.unwrap_or([0.0, 0.0]);
            let ax = STATION_HALF + g.collider[0] / 2.0;
            let ay = STATION_HALF + g.collider[1] / 2.0;
            let fy = l.row_cy[p.row as usize] + sy;
            let zone = g
                .lat_l
                .map(|lat_l| (st_ew + lat_l, st_ew + g.lat_r.unwrap_or(f64::NAN)));
            for &cx in &p.centers {
                let fx = cx + sx;
                let (lo, hi) = match zone {
                    Some((aw, ae)) => (ax.max(aw) + 1.0, ax.max(ae) + 1.0),
                    None => (ax, ax),
                };
                let x0 = (fx - lo).floor().max(0.0) as i32;
                let x1 = ((fx + hi).ceil() as i32).min(w - 1);
                for x in x0..=x1 {
                    let xf = x as f64;
                    let near = (fx - xf).abs() < ax
                        || zone.is_some_and(
                            |(aw, ae)| {
                                if xf < cx {
                                    cx - xf < aw
                                } else {
                                    xf - cx < ae
                                }
                            },
                        );
                    if !near {
                        continue;
                    }
                    let y0 = (fy - ay).floor().max(0.0) as i32;
                    let y1 = ((fy + ay).ceil() as i32).min(h - 1);
                    for y in y0..=y1 {
                        if (fy - y as f64).abs() < ay {
                            clash[y as usize * wu + x as usize] = true;
                        }
                    }
                }
            }
        }
        Fits { sum, clash, w: wu }
    }
    fn ok(&self, x: i32, y: i32) -> bool {
        let w1 = self.w + 1;
        let (x, y) = (x as usize, y as usize);
        let (x0, y0, x1, y1) = (x - 3, y - 3, x + 4, y + 4);
        let s = &self.sum;
        s[y1 * w1 + x1] - s[y0 * w1 + x1] - s[y1 * w1 + x0] + s[y0 * w1 + x0] == 0
            && !self.clash[y * self.w + x]
    }
}

/// routeFloor：站位 s 上这个口接线得分的下限（不管用哪个站口、找到哪条路）
fn route_floor(s: [i32; 2], target: [i32; 2], port: [i32; 2], own: f64) -> f64 {
    let mut lb = f64::INFINITY;
    for q in &STATION_PORTS {
        let [sx, sy, _] = out_cell(s, q.slot);
        let dir = dir_index(q.nx, q.ny).expect("站口朝四个方向之一");
        let mut v = straight_floor(dir, target[0] - sx, target[1] - sy);
        if target != port {
            v = v.min(straight_floor(dir, port[0] - sx, port[1] - sy) + own);
        }
        lb = lb.min(v + 2.0);
    }
    lb
}

fn int([x, y, z]: Cell) -> [i32; 3] {
    [x as i32, y as i32, z as i32]
}
/// 站口往外的三格
fn stub_of(s: [i32; 2], slot: u32) -> [[i32; 3]; 3] {
    port_stub(s[0] as f64, s[1] as f64, slot).map(int)
}
fn out_cell(s: [i32; 2], slot: u32) -> [i32; 3] {
    stub_of(s, slot)[2]
}

type Free = [bool; PORTS];

/// 站位 s 上还空着、能用的站口：口外三格地面没有带子（pass 里的格不算）、最外那格不是设施和分拣器
fn usable(g: &Grid, s: [i32; 2], free: &Free, pass: Option<&HashSet<usize>>) -> Vec<u32> {
    let ok = |slot: u32| {
        let stub = stub_of(s, slot);
        stub.iter().all(|&[x, y, _]| {
            g.inside(x, y, 0) && {
                let i = g.at(x, y, 0);
                !g.belts[i] || pass.is_some_and(|p| p.contains(&i))
            }
        }) && {
            let i = g.at(stub[2][0], stub[2][1], 0);
            !g.solid[i] && !g.ground[i]
        }
    };
    STATION_PORTS
        .iter()
        .map(|q| q.slot)
        .filter(|&slot| free[slot as usize] && ok(slot))
        .collect()
}

/// 从站口最外那格漫得出去：走不到 PRO_OPEN 格的是死胡同，增产剂带出不去
fn opens(g: &Grid, s: [i32; 2], slot: u32) -> bool {
    let start = out_cell(s, slot);
    let mut seen: HashSet<usize> = HashSet::default();
    seen.insert(g.at(start[0], start[1], 0));
    let mut st = vec![start];
    while let Some([x, y, z]) = st.pop() {
        if seen.len() >= PRO_OPEN {
            break;
        }
        for n in around([x, y, z]) {
            if !g.inside(n[0], n[1], n[2]) {
                continue;
            }
            let i = g.at(n[0], n[1], n[2]);
            let i2 = g.at(n[0], n[1], 0);
            if seen.contains(&i) || g.solid[i2] || g.belts[i] || (n[2] == 0 && g.ground[i2]) {
                continue;
            }
            seen.insert(i);
            st.push(n);
        }
    }
    seen.len() >= PRO_OPEN
}

fn around([x, y, z]: [i32; 3]) -> [[i32; 3]; 6] {
    [
        [x + 1, y, z],
        [x - 1, y, z],
        [x, y + 1, z],
        [x, y - 1, z],
        [x, y, z + 1],
        [x, y, z - 1],
    ]
}

/// 喷涂机并排放在站的哪一侧：几台、用哪几个口。每个口往外直着走 4 格，喷涂机骑在口外第二格
#[derive(Clone, Debug)]
struct Yard {
    n: usize,
    slots: Vec<u32>,
}

/// 站口 slot 往外直着的 4 格、朝哪边
fn lane(s: [i32; 2], slot: u32) -> ([[i32; 3]; 4], u8) {
    let q = &STATION_PORTS[slot as usize];
    let d = dir_index(q.nx, q.ny).expect("站口朝四个方向之一");
    let ([x, y, _], [dx, dy]) = (out_cell(s, slot), DIRS[d as usize]);
    ([0, 1, 2, 3].map(|i| [x + i * dx, y + i * dy, 0]), d)
}

/// 选中的一条接线
#[derive(Clone)]
struct Wire {
    port: usize,
    slot: u32,
    cells: Vec<[i32; 3]>,
    cost: f64,
    direct: bool,
    target: [i32; 2],
    flip: bool,
    /// 替喷涂机留的位置
    seat: Option<Ride>,
}

/// 选中的站位
#[derive(Clone)]
struct Best {
    at: [i32; 2],
    wires: Vec<Wire>,
    /// 接完以后的外框：右、上、左边和下边还空着的
    frame: Frame,
    score: f64,
    /// 对带子集合的增删：是不是删、哪格
    ops: Vec<(bool, i64)>,
    pro: Option<u32>,
    /// 有几台并排
    row: bool,
}

/// 外框：宽、高（从第 0 格算），左边、下边空着没用上的列数、行数
#[derive(Clone, Copy)]
struct Frame {
    w: f64,
    h: f64,
    left: f64,
    low: f64,
}

impl Frame {
    fn area(&self) -> f64 {
        (self.w - self.left) * (self.h - self.low)
    }
    /// 站心放在 (x, y) 以后
    fn with_station(self, [x, y]: [i32; 2]) -> Frame {
        let (x, y) = (x as f64, y as f64);
        Frame {
            w: self.w.max(x + 4.0),
            h: self.h.max(y + 4.0),
            left: self.left.min(x - 3.0),
            low: self.low.min(y - 3.0),
        }
    }
}

/// 网格上的改动记账，试完一个站位照着改回去
#[derive(Default)]
struct Undo(Vec<(bool, usize, bool)>);

impl Undo {
    fn belt(&mut self, g: &mut Grid, i: usize, on: bool) {
        self.0.push((true, i, g.belts[i]));
        g.belts[i] = on;
    }
    fn solid(&mut self, g: &mut Grid, i: usize) {
        self.0.push((false, i, g.solid[i]));
        g.solid[i] = true;
    }
    fn back(&mut self, g: &mut Grid, to: usize) {
        for (belt, i, old) in self.0.drain(to..).rev() {
            if belt {
                g.belts[i] = old;
            } else {
                g.solid[i] = old;
            }
        }
    }
}

struct Attach<'a> {
    graph: &'a Graph,
    o: &'a AttachOpts<'a>,
    l: Layout,
    obs: Obstacles,
    /// 挡站身的整数格
    fit: Vec<[i32; 2]>,
    /// 替每段接线留着的格（keep）
    kept: HashMap<u32, Vec<i64>>,
    /// 只有一段的原料带：流向无所谓，哪头近从哪头进料
    single: HashSet<u32>,
    frame: Frame,
    /// 替喷涂机留的位置（o.coat）；高纬度会碰上工厂、站的地方
    seats: Vec<Seat>,
    clash: Option<Clash>,
    /// 留好的那些骑在哪格、朝哪边：后接的能和它们并排
    mates: Vec<Mate>,
    /// 跨线的块不许高过上限（骨架自己就超的不管）
    rows: Option<Rows>,
    /// 出堆到这么多次就不接了（ATTACH_POPS）
    stop: u64,
}

/// 一个口：自己那截高架（接上以后让出来）、能接的地方
struct Plug {
    port: usize,
    at: [i32; 2],
    /// 自己那截高架和出入口格
    own: Vec<i64>,
    /// 带尾（研究站夹带）或段头
    end: [i32; 2],
    end_dir: Option<u8>,
    /// 能翻的原料段：段尾那一列、翻过来以后的方向
    tail: Option<(i32, Option<u8>)>,
    /// 退回原来的出入口格时链往哪走
    port_dir: Option<u8>,
    /// 喷涂机骑在这截高架上：不直接接段头
    spray: bool,
    /// 有带子也能走的格（网格下标）：直接接段头时 own 和 kept，退回出入口时只有 kept
    ignore: Vec<usize>,
    kept: Vec<usize>,
    /// 要替喷涂机留位置时，从段头往里数第几格是第一个取料口；第二个是翻过来以后的
    taps: [Option<i32>; 2],
}

impl Plug {
    /// 这条线上要替喷涂机留位置
    fn coated(&self) -> bool {
        !self.spray && self.taps[0].is_some()
    }
    /// 不管从哪头进料都要留
    fn rides(&self) -> bool {
        self.coated() && (self.tail.is_none() || self.taps[1].is_some())
    }
    /// 用哪一列当段头：段尾离站横向更近就用段尾
    fn flips(&self, x: i32) -> bool {
        self.tail
            .is_some_and(|(t, _)| (t - x).abs() < (self.at[0] - x).abs())
    }
    fn head(&self, x: i32) -> i32 {
        match self.tail {
            Some((t, _)) if self.flips(x) => t,
            _ => self.at[0],
        }
    }
    fn dist(&self, s: [i32; 2]) -> i32 {
        (self.head(s[0]) - s[0]).abs() + (self.at[1] - s[1]).abs()
    }
    fn floor(&self, s: [i32; 2]) -> f64 {
        let own = self.own.len() as f64;
        let lb = route_floor(s, self.end, self.at, own);
        match self.tail {
            Some((t, _)) => lb.min(route_floor(s, [t, self.end[1]], self.at, own)),
            None => lb,
        }
    }
    /// 同 floor，但绕开这一组开始时就有的障碍，准得多。slots：能用哪几个站口。一个都接不出去是无穷大
    fn reach(&self, g: &Grid, heur: &mut Heur, s: [i32; 2], slots: &[u32]) -> f64 {
        // 从哪个站口出来离 (x, y) 最近；比 most 远的不用算准
        let mut to = |x: i32, y: i32, most: f64| {
            let each = slots.iter().map(|&slot| {
                let q = &STATION_PORTS[slot as usize];
                let dir = dir_index(q.nx, q.ny).expect("站口朝四个方向之一");
                (out_cell(s, slot), dir)
            });
            heur.floor(g, each, [x, y, 0], most)
        };
        let mut lb = f64::INFINITY;
        if !self.spray {
            lb = to(self.end[0], self.end[1], lb);
            if let Some((t, _)) = self.tail.filter(|_| self.flips(s[0])) {
                lb = lb.min(to(t, self.end[1], lb));
            }
        }
        // 直接接不上的会退回原来的出入口格。眼下接得上的也可能被先接的那几条挡住，这一支只按直线估，省得多算一张表
        if self.end != self.at {
            let [x, y] = self.at;
            let back = match lb == f64::INFINITY {
                true => to(x, y, lb),
                false => (slots.iter())
                    .map(|&slot| {
                        let q = &STATION_PORTS[slot as usize];
                        let dir = dir_index(q.nx, q.ny).expect("站口朝四个方向之一");
                        let [ox, oy, _] = out_cell(s, slot);
                        straight_floor(dir, x - ox, y - oy)
                    })
                    .fold(f64::INFINITY, f64::min),
            };
            lb = lb.min(back + self.own.len() as f64);
        }
        lb + 2.0
    }
}

/// 要试的一个站位
struct Try {
    /// 第几个、站心
    i: usize,
    at: [i32; 2],
    /// 外框撑大了算多少
    grow: f64,
    /// 每个口接线得分的下限：前 sure 个绕着障碍算准了，后面的先按直线估
    floors: Vec<f64>,
    sure: usize,
    /// 合起来的下限
    sum: f64,
    /// 能用的站口（算准第一个口时才看）
    slots: Vec<u32>,
}

/// 几个站位照下限从小到大来：排到前面了才一个口一个口算准，后面那些比不过的不用算
struct Tries {
    /// 这一组接的时候可能让出来的格
    mine: HashSet<usize>,
    wait: Vec<Try>,
    /// 照先后排好的
    done: Vec<Try>,
}

impl Tries {
    /// 第 k 个。一个站口都接不出去的、下限到了 most 的不算
    fn nth(
        &mut self,
        k: usize,
        most: f64,
        g: &Grid,
        mut heur: Option<&mut Heur>,
        asks: &[Plug],
    ) -> Option<&Try> {
        while self.done.len() <= k {
            // 下限一样的，没算准的先算，都准了的照原来的先后
            let key = |t: &Try| (t.sure == asks.len(), t.i);
            let least = |a: &(usize, &Try), b: &(usize, &Try)| {
                (a.1.sum.total_cmp(&b.1.sum)).then_with(|| key(a.1).cmp(&key(b.1)))
            };
            let (at, t) = self.wait.iter().enumerate().min_by(least)?;
            if t.sum >= most {
                return None;
            }
            if t.sure == asks.len() {
                self.done.push(self.wait.swap_remove(at));
                continue;
            }
            let t = &mut self.wait[at];
            if t.sure == 0 {
                t.slots = usable(g, t.at, &[true; PORTS], Some(&self.mine));
            }
            let heur = heur.as_deref_mut().expect("没有启发值的不用算准");
            t.floors[t.sure] = asks[t.sure].reach(g, heur, t.at, &t.slots);
            t.sure += 1;
            t.sum = t.grow + t.floors.iter().sum::<f64>();
        }
        self.done.get(k).filter(|t| t.sum < most)
    }
}

/// attachStations(source, opts)：返回接好站的新布局，接不上 None。搜索估了站位的先照估的接；跨线的块（west 不空）不看估的
pub fn attach_stations(
    graph: &Graph,
    source: &Layout,
    opts: &AttachOpts,
    fail: Option<&mut Stuck>,
) -> Option<Layout> {
    attach_seats(graph, source, opts, fail).map(|x| x.0)
}

/// 同 [`attach_stations`]，另交出替喷涂机留的位置（opts.coat）。要留的线有一条留不出来就算接不上
pub fn attach_seats(
    graph: &Graph,
    source: &Layout,
    opts: &AttachOpts,
    fail: Option<&mut Stuck>,
) -> Option<(Layout, Vec<Seat>)> {
    let sites = source.holes.as_ref().map_or(&[][..], |h| &h.sites);
    if !sites.is_empty() && opts.west.is_empty() && !opts.near {
        let o = AttachOpts {
            split: false,
            ..opts.clone()
        };
        if let (Some(l), _) = run(graph, source, &o, None, Some(sites), false, &mut Memo::default()) {
            return Some(l);
        }
    }
    let mut fail = fail;
    let mut memo = Memo::default();
    match run(graph, source, opts, fail.as_deref_mut(), None, false, &mut memo) {
        (None, true) => run(graph, source, opts, fail, None, true, &mut memo).0,
        (got, _) => got,
    }
}

/// 同一份布局、同样的选项接好几回（换先后、不留增产剂的口），做过的不再做：
/// 整个先后一样的那一回，结果一定一样；开头几组一样的，接到这一组时的样子也一样
#[derive(Default)]
struct Memo {
    /// 没接成的几回：各组的先后（带要不要替增产剂留口），替增产剂带留过口没有，卡在哪一组（一开始就围死的没有）
    runs: Vec<(bool, Vec<Vec<usize>>, bool, Option<Stop>)>,
    steps: HashMap<Step, (Option<Best>, u64)>,
}

/// 卡住的那一组的口，和它们的段头是不是被前面接的线压住了（没要查的是 None）
#[derive(Clone)]
struct Stop {
    ports: Vec<usize>,
    wired: Option<bool>,
}

/// 接到哪一步了：已经接好的几组（各要不要替增产剂留口），眼下这一组，塔位让开了没有
#[derive(PartialEq, Eq, Hash)]
struct Step {
    done: Vec<(bool, Vec<usize>)>,
    ports: Vec<usize>,
    pro: bool,
    moved: bool,
}

/// attachStations0：第二项是这一次有没有替增产剂带留过口
fn run(
    graph: &Graph,
    source: &Layout,
    o: &AttachOpts,
    mut fail: Option<&mut Stuck>,
    est: Option<&[Site]>,
    no_pro: bool,
    memo: &mut Memo,
) -> (Option<(Layout, Vec<Seat>)>, bool) {
    // 就近分组的：有一组被先接的几座堵住时，把这一组排到最前面从头再接（AttachOpts.near），最多 NEAR_TRIES 回
    let mut first: Vec<usize> = Vec::new();
    for left in (0..if o.near { NEAR_TRIES } else { 0 }).rev() {
        let had = first.clone();
        let got = run_once(graph, source, o, fail.as_deref_mut(), est, no_pro, &mut first, memo);
        if got.0.is_some() || first == had || left == 0 {
            return got;
        }
    }
    run_once(graph, source, o, fail, est, no_pro, &mut first, memo)
}

/// 接不上时最多把卡住的那一组提前几回
const NEAR_TRIES: usize = 4;

/// first：先接带着这几个口的组；这一次卡在哪一组，把那一组的口加进去
#[allow(clippy::too_many_arguments)]
fn run_once(
    graph: &Graph,
    source: &Layout,
    o: &AttachOpts,
    fail: Option<&mut Stuck>,
    est: Option<&[Site]>,
    no_pro: bool,
    first: &mut Vec<usize>,
    memo: &mut Memo,
) -> (Option<(Layout, Vec<Seat>)>, bool) {
    let mut l = source.clone();
    // 四周各留 1 格；左边伸出去的段头、出入口也要在网格里
    let mut dx = 1.0f64;
    for s in &l.segments {
        dx = dx.max(-s.a).max(-s.b);
    }
    for p in &l.ports {
        dx = dx.max(-p.x);
    }
    let (mut pad_x, mut pad_y) = (0.0f64, 0.0f64);
    for q in est.unwrap_or(&[]) {
        pad_x = pad_x.max(4.0 - q.x - dx);
        pad_y = pad_y.max(3.0 - q.y);
    }
    dx += pad_x;
    let dy = 1.0 + pad_y;
    translate_layout(&mut l, dx, dy);
    l.width += 1.0 + dx;
    l.height += 1.0 + dy;
    let frame = Frame {
        w: l.width,
        h: l.height,
        left: pad_x,
        low: pad_y,
    };
    let mut obs = obstacles(graph, &l);
    let mut reserve: Vec<[f64; 2]> = o.reserve.iter().map(|p| [p[0] + dx, p[1] + dy]).collect();
    // 塔位新占的格：挪塔位时只放掉这些
    let hold = |solid: &mut HashSet<i64>, reserve: &[[f64; 2]]| -> Vec<i64> {
        let keys = reserve.iter().map(|p| k2(p[0], p[1]));
        keys.filter(|&k| solid.insert(k)).collect()
    };
    let mut held = hold(&mut obs.solid, &reserve);
    let ew = station_ew_ratio(zone_ew(graph, &l.pos));
    let outside: Vec<AvoidStation> = o
        .avoid
        .iter()
        .map(|p| AvoidStation {
            x: p.x + dx,
            y: p.y + dy,
            kind: p.kind,
        })
        .collect();
    let outside = avoid_clash(&outside, Some(o.kind), ew);
    let fit = [&obs.solid, &obs.ground, &obs.projection, &obs.gap_near]
        .into_iter()
        .flatten()
        .filter_map(|&k| xy_of(k))
        .collect();
    l.stations = Vec::new();
    l.station_type = Some(o.kind);
    let gap = if o.kind == StationType::Pls {
        STATION_GAP_PLS
    } else {
        STATION_GAP
    };
    let base_slots = o.slots.base.as_ref();
    let slots = StationSlots {
        warper: base_slots.is_some_and(|s| s.warper),
        shared_warper: base_slots.and_then(|s| s.shared_warper),
        keep_free: base_slots.is_some_and(|s| s.keep_free),
        cap: Some(
            base_slots
                .and_then(|s| s.cap)
                .unwrap_or(station_slots(Some(o.kind)) as f64),
        ),
    };
    // 照估的接时分组要和估的一样（holes 按没留边的布局分）
    let long = if est.is_some() {
        source.width >= source.height
    } else {
        l.width >= l.height
    };
    let mut groups = match o.near {
        true => near_groups(&l, &slots, o.west),
        false => station_groups(&l, &slots, o.west, long),
    };
    let item_cap = station_item_cap(Some(&slots));
    // 同级成品进站的格不能再出料：增产剂从别的站取，都没有空格时另开一座
    let pro_item = o.slots.pro_item.map(RealItem);
    let self_spray = pro_item.filter(|&id| {
        groups
            .iter()
            .flatten()
            .any(|it| it.id == id && it.role == StationRole::Supply)
    });
    let feeds = |g: &[Item]| match self_spray.and_then(|id| g.iter().find(|it| it.id == id)) {
        Some(it) => it.role == StationRole::Demand,
        None => (g.len() as f64) < item_cap,
    };
    let split_pro = self_spray.is_some() && !groups.iter().any(|g| feeds(g));
    if split_pro {
        if let Some(it) = groups.iter_mut().find(|g| g.len() > 1).and_then(Vec::pop) {
            groups.push(vec![it]);
        }
    }
    let mut need_pro = slots.keep_free && !no_pro;
    let mut pro_kept = false;
    let single = l
        .chains
        .iter()
        .filter_map(|c| match c.parts[..] {
            [_, Part::Seg(s)] => Some(s),
            _ => None,
        })
        .collect();
    let clash = o.coat.and_then(|c| Clash::new(graph, &l, &c, o.kind));
    let shuffle = o.shuffle;
    let mut a = Attach {
        graph,
        o,
        l,
        obs,
        fit,
        kept: HashMap::default(),
        single,
        frame,
        seats: Vec::new(),
        clash,
        mates: Vec::new(),
        rows: o
            .max_height
            .filter(|_| o.near || !o.west.is_empty())
            .and_then(|m| Rows::new(dy, source.height, m)),
        stop: match o.west.is_empty() && !o.near {
            true => u64::MAX,
            false => pops() + ATTACH_POPS,
        },
    };
    a.keep_heads(&groups);
    let mut wired: Option<HashSet<i64>> = fail.is_some().then(HashSet::default);
    if a.walled_in(&groups, &reserve) {
        return (None, pro_kept);
    }
    let mut at: Vec<Site> = est
        .unwrap_or(&[])
        .iter()
        .map(|q| Site {
            x: q.x + dx,
            y: q.y + dy,
        })
        .collect();
    if shuffle != 0 && shuffle % 2 == 0 && !split_pro {
        // 照估的站位接时，估的那几个跟着一起换
        if at.len() == groups.len() {
            mix(&mut at, shuffle);
        }
        mix(&mut groups, shuffle);
    }
    if !first.is_empty() {
        // 后加进来的更难接，排得更前
        let rank = |g: &[Item]| g.iter().flat_map(|it| &it.ports).filter_map(|p| first.iter().rposition(|q| q == p)).max().map_or(0, |i| i + 1);
        groups.sort_by_key(|g| std::cmp::Reverse(rank(g)));
    }
    let order: Vec<Vec<usize>> = (groups.iter())
        .map(|g| g.iter().flat_map(|it| it.ports.clone()).collect())
        .collect();
    let mut stuck = |fail: Option<&mut Stuck>, stop: &Stop| {
        first.retain(|q| !stop.ports.contains(q));
        first.extend(&stop.ports);
        if let (Some(f), Some(w)) = (fail, stop.wired) {
            f.wired = w;
        }
    };
    if let Some((_, _, kept, stop)) = memo.runs.iter().find(|r| r.0 == no_pro && r.1 == order) {
        if let Some(stop) = stop {
            stuck(fail, stop);
        }
        return (None, *kept);
    }
    let mut done: Vec<(bool, Vec<usize>)> = Vec::new();
    // 这时留着的那组塔
    let shift = |n: &Site| Site {
        x: n.x + dx,
        y: n.y + dy,
    };
    let towers = o.towers.iter().flat_map(|t| t.nodes);
    let mut nodes: Vec<Site> = towers.map(shift).collect();
    let mut gi = 0;
    while gi < groups.len() {
        let group = groups[gi].clone();
        // 照估的站位接：估的个数对得上时，这一组估的那个也试，后面几组的先留着
        let (mine, later) = if at.len() == groups.len() {
            (Some(&at[gi]), &at[gi + 1..])
        } else {
            (None, &[][..])
        };
        let extra = if split_pro && gi == 1 {
            (gap / ew).ceil()
        } else {
            10.0
        };
        let ports: Vec<usize> = group.iter().flat_map(|it| it.ports.clone()).collect();
        let place = Place {
            extra,
            gap,
            ew,
            ring: o.ring,
            reserve: &reserve,
            outside: &outside,
            mine,
            later,
        };
        let pro = need_pro && feeds(&group);
        let mut pick = |a: &mut Attach, place: &Place, moved: bool| {
            if est.is_some() {
                return with_finder(|f| a.best_site(f, &ports, place, pro));
            }
            let step = Step {
                done: done.clone(),
                ports: ports.clone(),
                pro,
                moved,
            };
            // 出堆的次数照记：剩下的次数不够做完这一步的，照旧从头做，做到哪算哪
            if let Some((best, n)) = memo.steps.get(&step) {
                if pops() + n <= a.stop {
                    a.stop -= n;
                    return best.clone();
                }
            }
            let from = pops();
            let best = with_finder(|f| a.best_site(f, &ports, place, pro));
            if pops() <= a.stop {
                memo.steps.insert(step, (best.clone(), pops() - from));
            }
            best
        };
        let mut best = pick(&mut a, &place, false);
        let mut moved = false;
        if best.is_none() && !held.is_empty() && o.towers.is_some() {
            for k in &held {
                a.obs.solid.remove(k);
            }
            let place = Place {
                reserve: &[],
                ..place
            };
            best = pick(&mut a, &place, true);
            moved = best.is_some();
            if !moved {
                a.obs.solid.extend(held.iter().copied());
            }
        }
        let Some(best) = best else {
            if let Some(parts) = o.split.then(|| split_group(&a.l, &group)).flatten() {
                groups.splice(gi + 1..gi + 1, parts);
                gi += 1;
                continue;
            }
            let wired = (fail.as_deref().zip(wired.as_ref())).map(|(f, w)| {
                let on = |&p: &usize| a.heads(p, f.levels).iter().any(|c| w.contains(c));
                ports.iter().any(on)
            });
            let stop = Stop { ports, wired };
            stuck(fail, &stop);
            if est.is_none() {
                memo.runs.push((no_pro, order, pro_kept, Some(stop)));
            }
            return (None, pro_kept);
        };
        if best.pro.is_some() {
            need_pro = false;
            pro_kept = true;
        }
        done.push((pro, ports));
        a.settle(&group, best, wired.as_mut());
        if let Some(t) = o.towers.filter(|_| moved) {
            // 塔位挪开接的：照现在的样子重新选一组，选不出来这一次就不成
            let (low, high) = match a.rows {
                Some(r) => r.span(),
                None => (dy, dy + source.height - 1.0),
            };
            let half = 2.0;
            let inside = |_: f64, y: f64| y - half >= low && y + half <= high;
            let Some(p) = place_power_in(graph, &a.l, t.kind, t.opts, &inside) else {
                return (None, pro_kept);
            };
            let item = ItemId(p.item_id);
            let cells = p.nodes.iter().flat_map(|n| power_cells(item, n.x, n.y).to_vec());
            reserve = cells.collect();
            nodes = p.nodes;
            held = hold(&mut a.obs.solid, &reserve);
        }
        gi += 1;
    }
    let mut l = a.l;
    l.station_mode = Some("edge".to_string());
    if let Some(t) = o.towers.filter(|t| fit_placement(graph, &l, t.kind, &nodes, t.opts).is_some()) {
        l.power_reserve = Some(PowerReserve {
            kind: t.power.as_str().to_string(),
            item_id: o.reserve_item.map(|i| i.0),
            nodes,
        });
    }
    crop_to_content(graph, &mut l);
    (Some((l, a.seats)), pro_kept)
}

/// 按种子打乱（xorshift）
fn mix<T>(v: &mut [T], seed: u64) {
    let mut x = seed.wrapping_mul(0x9E37_79B9_7F4A_7C15) | 1;
    for i in (1..v.len()).rev() {
        x ^= x << 13;
        x ^= x >> 7;
        x ^= x << 17;
        v.swap(i, ((x >> 16) % (i as u64 + 1)) as usize);
    }
}

/// 这一组站位怎么挑
struct Place<'a> {
    /// 往外多找几格
    extra: f64,
    gap: f64,
    ew: f64,
    ring: Option<f64>,
    reserve: &'a [[f64; 2]],
    outside: &'a crate::avoid::Clash,
    mine: Option<&'a Site>,
    later: &'a [Site],
}

impl Attach<'_> {
    fn leg_of(&self, port: usize) -> usize {
        self.l.ports[port].leg.expect("接站的口都有高架") as usize
    }
    /// 一个口接的段（研究站夹带没有）
    fn seg_of(&self, port: usize) -> Option<usize> {
        let leg = &self.l.legs[self.leg_of(port)];
        if leg.gap().is_some() {
            return None;
        }
        let s = if self.l.ports[port].kind == Io::In {
            leg.to()
        } else {
            leg.from()
        };
        Some(s.expect("接站的口接着段") as usize)
    }
    /// 段头那一列：原料是进料那头，成品是出料那头
    fn end_x(&self, port: usize, seg: usize) -> f64 {
        let s = &self.l.segments[seg];
        if self.l.ports[port].kind == Io::In {
            s.entry_x
        } else {
            s.exit_x
        }
        .expect("接站的段有段头")
    }
    /// headCells：段头那一列和段头上游那一格的第 1 ~ levels 层
    fn heads(&self, port: usize, levels: i32) -> Vec<i64> {
        let Some(si) = self.seg_of(port) else {
            return Vec::new();
        };
        let s = &self.l.segments[si];
        let x = self.end_x(port, si);
        let back = if self.l.ports[port].kind == Io::In {
            -s.dir
        } else {
            s.dout
        };
        (1..=levels.min(self.o.max_level))
            .flat_map(|z| [k3(x, s.y, z as f64), k3(x + back, s.y, z as f64)])
            .collect()
    }
    /// keep：先替每个口留着头顶那几格。一格只归先留的那个口
    fn keep_heads(&mut self, groups: &[Vec<Item>]) {
        if self.o.keep == 0 || self.o.max_level == 0 {
            return;
        }
        for &p in groups.iter().flatten().flat_map(|it| &it.ports) {
            let mut list = Vec::new();
            for c in self.heads(p, self.o.keep) {
                if self.obs.solid.contains(&(c >> 8)) || !self.obs.belts.insert(c) {
                    continue;
                }
                list.push(c);
            }
            if !list.is_empty() {
                self.kept.insert(self.leg_of(p) as u32, list);
            }
        }
    }
    /// 能翻的原料段的段尾在第几列
    fn tail(&self, port: usize) -> Option<f64> {
        let p = &self.l.ports[port];
        if p.kind != Io::In || p.direct != Some(true) {
            return None;
        }
        let i = self.seg_of(port)?;
        let s = &self.l.segments[i];
        let ok = self.single.contains(&(i as u32))
            && s.spray_gap.is_none()
            && s.split.is_none()
            && s.taps.iter().all(|t| t.io == Io::In);
        ok.then_some(if s.dir > 0.0 { s.b } else { s.a })
    }
    /// 接站前就围死的口：哪条站线也进不来，这一次、下一次都接不上
    fn walled_in(&self, groups: &[Vec<Item>], reserve: &[[f64; 2]]) -> bool {
        let (w, h) = self.room(10.0);
        let mut open: HashSet<i64> = self.kept.values().flatten().copied().collect();
        for p in &self.l.ports {
            let leg = &self.l.legs[p.leg.expect("接站时的口都有高架") as usize];
            open.extend(leg.cells.iter().map(|c| k3(c[0], c[1], c[2])));
            if !leg.direct() && leg.gap().is_none() {
                open.extend(edge_cell(leg));
            }
        }
        let reserved: HashSet<i64> = reserve.iter().map(|p| k2(p[0], p[1])).collect();
        let blocked = |[x, y, z]: [i32; 3]| {
            let (x, y, z) = (x as f64, y as f64, z as f64);
            let k = k2(x, y);
            if self.obs.solid.contains(&k) && !reserved.contains(&k) {
                return true;
            }
            if z == 0.0 && self.obs.ground.contains(&k) {
                return true;
            }
            let c = k3(x, y, z);
            self.obs.belts.contains(&c) && !open.contains(&c)
        };
        let pocket = |x: f64, y: f64| {
            let start = [x as i32, y as i32, 0];
            let mut seen = vec![start];
            let mut st = vec![start];
            while let Some(c) = st.pop() {
                for n in around(c) {
                    let out = n[0] < 0
                        || n[1] < 0
                        || n[0] >= w
                        || n[1] >= h
                        || n[2] < 0
                        || n[2] > self.o.max_level;
                    if out || seen.contains(&n) || blocked(n) {
                        continue;
                    }
                    if seen.len() >= POCKET {
                        return false;
                    }
                    seen.push(n);
                    st.push(n);
                }
            }
            true
        };
        groups
            .iter()
            .flatten()
            .flat_map(|it| &it.ports)
            .any(|&port| {
                let Some(si) = self.seg_of(port) else {
                    return false; // 研究站夹带不查
                };
                let y = self.l.segments[si].y;
                let p = &self.l.ports[port];
                pocket(self.end_x(port, si), y)
                    && pocket(p.x, p.y)
                    && self.tail(port).is_none_or(|t| pocket(t, y))
            })
    }
    /// 网格多大：外框往外 extra 格，限宽限长时站本身不许把外框撑过上限
    fn room(&self, extra: f64) -> (i32, i32) {
        let f = self.frame;
        let one = |size: f64, lim: Option<f64>, pad: f64| match lim.filter(|&m| m != 0.0) {
            Some(m) => size.max((m + 2.0 + pad).min(size + extra)),
            None => size + extra,
        };
        (
            one(f.w, self.o.max_width, f.left) as i32,
            one(f.h, self.o.max_height, f.low) as i32,
        )
    }
    /// 放得下站的位置，按撑大外框多少、离这一组的口多远挑几个（邻近的只留一个）
    fn sites(&self, ports: &[usize], w: i32, h: i32, p: &Place) -> Vec<[i32; 2]> {
        let fits = Fits::new(self.graph, &self.l, &self.fit, w, h);
        let zone = zone_ew(self.graph, &self.l.pos);
        let ew_x = station_ew_x(zone.unwrap_or(1.0));
        let f = self.frame;
        let area = f.area();
        let over = |lim: Option<f64>, size: f64, pad: f64, v: i32| {
            let v = v as f64;
            lim.filter(|&m| m != 0.0)
                .is_some_and(|m| (size - 2.0).max(v + 3.0) - (pad + 1.0).min(v - 3.0) + 1.0 > m)
        };
        // 预留的是卫星配电站时，它的格子不进站身外那 1 格碰撞圈
        let sub = self.o.reserve_item == Some(ItemId(2212));
        let mut out: Vec<(f64, [i32; 2])> = Vec::new();
        for x in 3..w - 3 {
            if over(self.o.max_width, f.w, f.left, x) {
                continue;
            }
            for y in 3..h - 3 {
                if over(self.o.max_height, f.h, f.low, y) || !fits.ok(x, y) {
                    continue;
                }
                let (xf, yf) = (x as f64, y as f64);
                let near = |q: &[f64; 2]| {
                    let (ax, ay) = ((q[0] - xf).abs(), (q[1] - yf).abs());
                    (ax <= STATION_CLEAR && ay <= STATION_CLEAR)
                        || (ax <= ew_x && ay <= STATION_EW.y)
                };
                let close = |qx: f64, qy: f64| {
                    let dx = (qx - xf).abs();
                    let dx = p.ring.map_or(dx, |n| dx.min(n - dx));
                    station_span(dx, qy - yf, p.ew) < p.gap
                };
                if (sub && p.reserve.iter().any(near))
                    || self.l.stations.iter().any(|s| close(s.x, s.y))
                    || p.outside.hits(xf, yf)
                    || p.later.iter().any(|s| close(s.x, s.y))
                {
                    continue;
                }
                let grow = f.with_station([x, y]).area() - area;
                let dist = ports.iter().fold(0.0, |n, &i| {
                    let q = &self.l.ports[i];
                    n + (q.x - xf).abs() + (q.y - yf).abs()
                });
                out.push((grow * 2.0 + dist, [x, y]));
            }
        }
        out.sort_by(|a, b| a.0.total_cmp(&b.0));
        let apart = if self.o.near { 9 } else { 3 };
        let mut picks: Vec<[i32; 2]> = Vec::new();
        for (_, s) in &out {
            if picks
                .iter()
                .all(|q| (q[0] - s[0]).abs() + (q[1] - s[1]).abs() >= apart)
            {
                picks.push(*s);
            }
            if picks.len() >= self.o.site_limit {
                break;
            }
        }
        if let Some(m) = p.mine {
            let m = [m.x as i32, m.y as i32];
            if out.iter().any(|(_, s)| *s == m) && !picks.contains(&m) {
                picks.insert(0, m);
            }
        }
        picks
    }
    /// 一个口接线要的几样
    fn ask(&self, g: &Grid, port: usize) -> Plug {
        let p = &self.l.ports[port];
        let li = self.leg_of(port);
        let leg = &self.l.legs[li];
        let mut own: Vec<i64> = leg.cells.iter().map(|c| k3(c[0], c[1], c[2])).collect();
        if !leg.direct() {
            own.extend(edge_cell(leg));
        }
        let (end, end_dir) = match self.seg_of(port) {
            None => {
                let e = gap_end(self.l.lab_gaps.as_deref().unwrap_or(&[]), leg);
                ([e.x as i32, e.y as i32], dir_index(-e.dx, -e.dy))
            }
            Some(si) => {
                let s = &self.l.segments[si];
                let d = if p.kind == Io::In { s.dir } else { -s.dout };
                let end = [self.end_x(port, si) as i32, s.y as i32];
                (end, dir_index(d, 0.0))
            }
        };
        let tail = self.tail(port).map(|t| {
            let s = &self.l.segments[self.seg_of(port).expect("能翻的有段")];
            (t as i32, dir_index(-s.dir, 0.0))
        });
        let list = |v: &[i64]| -> Vec<usize> { v.iter().filter_map(|&k| g.key3(k)).collect() };
        let kept = self.kept.get(&(li as u32)).map_or(Vec::new(), |v| list(v));
        let mut ignore = list(&own);
        ignore.extend(&kept);
        let first = |head: i32, d: Option<u8>| {
            let dir = DIRS[d? as usize][0] as f64;
            first_tap(&self.l, self.o.coat.as_ref()?, li as u32, head as f64, dir)
        };
        let taps = [first(end[0], end_dir), tail.and_then(|(x, d)| first(x, d))];
        Plug {
            port,
            at: [p.x as i32, p.y as i32],
            own,
            end,
            end_dir,
            tail,
            port_dir: port_dir(p, leg),
            spray: leg.spray().is_some(),
            ignore,
            kept,
            taps,
        }
    }
    /// 给一组口挑站位、接线
    fn best_site(
        &self,
        finder: &mut Finder,
        ports: &[usize],
        place: &Place,
        want_pro: bool,
    ) -> Option<Best> {
        let (mut w, mut h) = self.room(place.extra);
        let mut sites = self.sites(ports, w, h, place);
        // 一处都放不下：产线比两站要隔开的距离小得多，得往外看到那么远
        let far = (place.gap / place.ew).ceil();
        if sites.is_empty() && far > place.extra {
            (w, h) = self.room(far);
            sites = self.sites(ports, w, h, place);
        }
        if sites.is_empty() {
            return None;
        }
        let mut g = Grid::new(&self.obs, w, h, self.o.max_level);
        for q in place.later {
            let (x, y) = (q.x as i32, q.y as i32);
            for y in (y - 3).max(0)..=(y + 3).min(h - 1) {
                for x in (x - 3).max(0)..=(x + 3).min(w - 1) {
                    let i = g.at(x, y, 0);
                    g.solid[i] = true;
                }
            }
        }
        let asks: Vec<Plug> = ports.iter().map(|&p| self.ask(&g, p)).collect();
        let own: Vec<usize> = asks.iter().flat_map(|a| a.ignore.clone()).collect();
        let climb = self.o.coat.map_or(CLIMB, |c| c.tidy.climb);
        let mut heur = self.o.heur.then(|| Heur::new(&g, &own, climb));
        // 先试下限最小的站位，早点有一个好的，别的多半不用接就知道比不过。没有启发值时照原来的先后、用直线距离的下限
        let grow = |s| (self.frame.with_station(s).area() - self.frame.area()) * 2.0;
        let mut tries = Tries {
            mine: own.into_iter().collect(),
            wait: Vec::new(),
            done: Vec::new(),
        };
        for (i, &s) in sites.iter().enumerate() {
            let floors: Vec<f64> = asks.iter().map(|a| a.floor(s)).collect();
            let grow = grow(s);
            let mut t = Try {
                i,
                at: s,
                grow,
                sum: grow + floors.iter().sum::<f64>(),
                floors,
                sure: 0,
                slots: Vec::new(),
            };
            if heur.is_none() {
                (t.sum, t.sure) = (0.0, asks.len());
            }
            tries.wait.push(t);
        }
        let mut best: Option<(usize, Best)> = None;
        // 要留口时每个站位先照留口的要求接一遍，都不行再照原来的接
        let modes: &[bool] = if want_pro { &[true, false] } else { &[false] };
        for &pro in modes {
            if !pro && best.as_ref().is_some_and(|(_, b)| b.pro.is_some()) {
                break;
            }
            for k in 0.. {
                if pops() > self.stop {
                    break;
                }
                // 得分一样时算排在前面的那个站位。连占先的都比不过的，后面的下限更大，都不用看了
                let most = (best.as_ref()).map_or(f64::INFINITY, |(_, b)| b.score.next_up() + 1e-6);
                let Some(t) = tries.nth(k, most, &g, heur.as_mut(), &asks) else {
                    break;
                };
                let (i, s) = (t.i, t.at);
                let limit = best.as_ref().map(|(j, b)| match i < *j {
                    true => b.score.next_up(),
                    false => b.score,
                });
                // 连下限都比不过的不用看能不能并排
                if limit.is_some_and(|m| t.sum >= m + 1e-6) {
                    continue;
                }
                let mut limit = limit;
                for (yard, floors) in self.yards(finder, &g, heur.as_mut(), &asks, s, &t.floors) {
                    // 有能并排的了，别处不并排的不用再试
                    if yard.is_none() && best.as_ref().is_some_and(|(_, b)| b.row) {
                        break;
                    }
                    let row = yard.is_some();
                    let got = self.try_site(
                        finder,
                        &mut g,
                        heur.as_mut(),
                        &asks,
                        &floors,
                        s,
                        pro,
                        limit,
                        yard.as_ref(),
                    );
                    if let Some(mut b) = got {
                        b.row = row;
                        limit = Some(b.score);
                        best = Some((i, b));
                    }
                }
            }
        }
        best.map(|(_, b)| b)
    }
    /// 站位 s 上哪几侧的口前面放得下两台以上并排的喷涂机：要喷的头几条都从那一侧出来，几侧各试一遍，都不行才不指定哪一侧。
    /// 各带每个口接线得分的下限
    fn yards(
        &self,
        finder: &mut Finder,
        g: &Grid,
        heur: Option<&mut Heur>,
        asks: &[Plug],
        s: [i32; 2],
        floors: &[f64],
    ) -> Vec<(Option<Yard>, Vec<f64>)> {
        let mut out = Vec::new();
        let tidy = self.o.coat.map_or(Tidy::OFF, |c| c.tidy);
        let mut near: Vec<usize> = (0..asks.len()).filter(|&i| asks[i].coated()).collect();
        if tidy.lone > 0.0 && near.len() > 1 {
            near.sort_by_key(|&i| asks[i].dist(s));
            let mine: Vec<usize> = asks.iter().flat_map(|a| a.ignore.clone()).collect();
            let stations = self.l.stations.iter().map(|q| [q.x, q.y]);
            let stations: Vec<[f64; 2]> = stations.chain([s.map(f64::from)]).collect();
            let mut open = |slot: &u32| {
                let (c, d) = lane(s, *slot);
                let clear = c.iter().all(|&[x, y, _]| {
                    g.inside(x, y, 0) && {
                        let i = g.at(x, y, 0);
                        !g.solid[i] && !g.ground[i] && (!g.belts[i] || mine.contains(&i))
                    }
                });
                clear
                    && finder.sits(g, &mine, c[1], d, &self.mates)
                    && !(self.clash.as_ref()).is_some_and(|q| q.hits(c[1], d, &stations))
            };
            for side in 0..4 {
                let slots: Vec<u32> = (side * 3..side * 3 + 3).filter(&mut open).collect();
                let n = slots.len().min(near.len());
                if n > 1 {
                    out.push((Some(Yard { n, slots }), floors.to_vec()));
                }
            }
            if let Some(heur) = heur {
                let mine: HashSet<usize> = mine.into_iter().collect();
                let can = usable(g, s, &[true; PORTS], Some(&mine));
                for (y, lb) in &mut out {
                    let y = y.as_ref().expect("都指定了哪一侧");
                    let mut slots = can.clone();
                    slots.retain(|n| y.slots.contains(n));
                    for &i in &near[..y.n] {
                        lb[i] = lb[i].max(asks[i].reach(g, heur, s, &slots));
                    }
                }
                let sum = |lb: &[f64]| lb.iter().sum::<f64>();
                out.retain(|q| sum(&q.1) < f64::INFINITY);
                out.sort_by(|a, b| sum(&a.1).total_cmp(&sum(&b.1)));
            }
        }
        out.push((None, floors.to_vec()));
        out
    }
    /// 在站位 s 上把这一组都接一遍。得分低于 limit 才返回。floors：每个口接线得分的下限
    #[allow(clippy::too_many_arguments)]
    fn try_site(
        &self,
        finder: &mut Finder,
        g: &mut Grid,
        heur: Option<&mut Heur>,
        asks: &[Plug],
        floors: &[f64],
        s: [i32; 2],
        pro: bool,
        limit: Option<f64>,
        yard: Option<&Yard>,
    ) -> Option<Best> {
        let area = self.frame.area();
        let frame = self.frame.with_station(s);
        let floor = (frame.area() - area) * 2.0;
        if limit.is_some_and(|m| floor >= m) {
            return None;
        }
        let mut order: Vec<(&Plug, f64)> = asks.iter().zip(floors.iter().copied()).collect();
        order.sort_by_key(|(a, _)| a.dist(s));
        if self.o.shuffle != 0 {
            let at = (s[0] as u64) << 40 | (s[1] as u64) << 20;
            mix(&mut order, self.o.shuffle ^ at);
        }
        if yard.is_some() {
            // 要喷的先接，最近的三条都从这一侧出来
            order.sort_by_key(|(a, _)| !a.coated());
        }
        // 不并排、也没有能并排的：最先接的那条喷涂机一定落单
        let lone = self.o.coat.map_or(0.0, |c| c.tidy.lone);
        if lone > 0.0 && yard.is_none() && self.mates.is_empty() {
            let first = order.iter_mut().find(|(a, _)| a.coated());
            if let Some((_, lb)) = first.filter(|(a, _)| a.rides()) {
                *lb += lone;
            }
        }
        // rest[k]：第 k 个口及以后还没接的口的得分下限之和
        let mut rest = vec![0.0; order.len() + 1];
        if let Some(m) = limit {
            for k in (0..order.len()).rev() {
                rest[k] = rest[k + 1] + order[k].1;
            }
            if floor + rest[0] >= m + 1e-6 {
                return None;
            }
        }
        let order: Vec<&Plug> = order.into_iter().map(|(a, _)| a).collect();
        let rows = self.rows.map(|r| r.with(s[1] - 3, s[1] + 3));
        if let Some(r) = &rows {
            if !r.fits() {
                return None;
            }
            r.fence(g);
        }
        let mut undo = Undo::default();
        for x in s[0] - 3..=s[0] + 3 {
            for y in s[1] - 3..=s[1] + 3 {
                let i = g.at(x, y, 0);
                undo.solid(g, i);
            }
        }
        let got = self.wire_all(
            finder, g, heur, &mut undo, &order, s, pro, floor, &rest, limit, yard, rows,
        );
        (g.low, g.top) = (0, g.h);
        let pro_slot = got.as_ref().filter(|_| pro).and_then(|t| {
            let mut v = usable(g, s, &t.free, None);
            v.retain(|&n| opens(g, s, n));
            // 从哪个口出来离并排的那几台最近
            let row = |n: u32| {
                let [x, y, _] = out_cell(s, n);
                let near = t.wires.iter().filter_map(|w| w.seat);
                let near = near.map(|q| (q.mid[0] - x).abs() + (q.mid[1] - y).abs());
                yard.and(near.min()).unwrap_or(0)
            };
            v.sort_by_key(|&n| (is_guessed_port(n), row(n)));
            v.first().copied()
        });
        undo.back(g, 0);
        let Trial {
            wires, cost, ops, ..
        } = got?;
        if pro && pro_slot.is_none() {
            return None;
        }
        let mut frame = frame;
        for c in wires.iter().flat_map(|r| &r.cells) {
            let (x, y) = (c[0] as f64, c[1] as f64);
            frame.w = frame.w.max(x + 1.0);
            frame.h = frame.h.max(y + 1.0);
            frame.left = frame.left.min(x);
            frame.low = frame.low.min(y);
        }
        let score = (frame.area() - area) * 2.0 + cost;
        if limit.is_some_and(|m| score >= m) {
            return None;
        }
        Some(Best {
            at: s,
            wires,
            frame,
            score,
            ops,
            pro: pro_slot,
            row: false,
        })
    }
    /// 一个口一个口接。有一个接不上、或者注定选不上，就 None
    #[allow(clippy::too_many_arguments)]
    fn wire_all(
        &self,
        finder: &mut Finder,
        g: &mut Grid,
        mut heur: Option<&mut Heur>,
        undo: &mut Undo,
        order: &[&Plug],
        s: [i32; 2],
        pro: bool,
        floor: f64,
        rest: &[f64],
        limit: Option<f64>,
        yard: Option<&Yard>,
        mut rows: Option<Rows>,
    ) -> Option<Trial> {
        let mut t = Trial {
            wires: Vec::new(),
            cost: 0.0,
            ops: Vec::new(),
            free: [true; PORTS],
        };
        let tidy = self.o.coat.map_or(Tidy::OFF, |c| c.tidy);
        let mut mates = self.mates.clone();
        // 几台并排的那几条直路先都占着，谁也别从别人的路上过
        let mut lanes: Vec<(u32, usize, bool)> = Vec::new();
        for &slot in yard.iter().flat_map(|y| &y.slots) {
            for c in lane(s, slot).0 {
                let i = g.at(c[0], c[1], 0);
                lanes.push((slot, i, g.belts[i]));
                undo.belt(g, i, true);
            }
        }
        for (k, a) in order.iter().enumerate() {
            if let Some(m) = limit {
                if floor + t.cost >= m || floor + t.cost + rest[k] >= m + 1e-6 {
                    return None;
                }
            }
            if yard.is_some_and(|y| k == y.n) {
                // 并排的接完了，没用上的那条直路让出来
                for (slot, i, was) in lanes.drain(..) {
                    if t.free[slot as usize] {
                        undo.belt(g, i, was);
                    }
                }
            }
            // 还能用的站口比没接的口少：一定接不上
            let need = order.len() - k;
            if usable(g, s, &t.free, None).len() < need {
                let own = order[k..].iter().flat_map(|a| a.ignore.clone());
                let pass = own.chain(lanes.iter().map(|q| q.1)).collect();
                if usable(g, s, &t.free, Some(&pass)).len() < need {
                    return None;
                }
            }
            let lim = limit.map_or(f64::INFINITY, |m| m - floor - t.cost - rest[k + 1] + 1e-6);
            let later = pro.then_some(&order[k + 1..]);
            let w = self.wire(
                finder,
                g,
                heur.as_deref_mut(),
                undo,
                a,
                s,
                &t.free,
                lim,
                later,
                &mates,
                yard.filter(|y| k < y.n && a.coated()),
            )?;
            if tidy != Tidy::OFF {
                mates.extend(w.seat.map(|q| (q.mid, q.dir)));
            }
            t.free[w.slot as usize] = false;
            if w.direct {
                for &c in &a.own {
                    t.ops.push((true, c));
                    if let Some(i) = g.key3(c) {
                        undo.belt(g, i, false);
                    }
                }
            }
            for &[x, y, z] in &w.cells {
                t.ops.push((false, k3(x as f64, y as f64, z as f64)));
                let i = g.at(x, y, z);
                undo.belt(g, i, true);
            }
            for c in w.seat.iter().flat_map(Ride::holds) {
                t.ops
                    .push((false, k3(c[0] as f64, c[1] as f64, c[2] as f64)));
                if g.inside(c[0], c[1], c[2]) {
                    let i = g.at(c[0], c[1], c[2]);
                    undo.belt(g, i, true);
                }
            }
            if let Some(r) = &mut rows {
                r.cover(&w.cells);
                r.fence(g);
            }
            t.cost += w.cost;
            t.wires.push(w);
        }
        Some(t)
    }
    /// 接一个口：只试离目标最近的 4 个空站口，挑得分最低的（要低于 need）。
    /// later 是还没接的口（要给增产剂带留口时）：接上以后能用的空口要比它们多一个
    #[allow(clippy::too_many_arguments)]
    fn wire(
        &self,
        finder: &mut Finder,
        g: &mut Grid,
        mut heur: Option<&mut Heur>,
        undo: &mut Undo,
        a: &Plug,
        s: [i32; 2],
        free: &Free,
        need: f64,
        later: Option<&[&Plug]>,
        mates: &[Mate],
        yard: Option<&Yard>,
    ) -> Option<Wire> {
        let own = a.own.len() as f64;
        let mut chosen: Option<Wire> = None;
        // 能翻的原料口：段尾离站近就先接段尾，接不上再接段头
        let flips: &[bool] = if a.flips(s[0]) {
            &[true, false]
        } else {
            &[false]
        };
        for &flip in flips {
            if chosen.is_some() {
                break;
            }
            let (target, target_dir) = match a.tail {
                Some((x, d)) if flip => ([x, a.end[1]], d),
                _ => (a.end, a.end_dir),
            };
            // 这条线上要替喷涂机留位置
            let rider = a.taps[flip as usize].filter(|_| !a.spray).map(|tap| {
                let st = self.l.stations.iter().map(|q| [q.x, q.y]);
                Rider {
                    tap,
                    clash: self.clash.as_ref(),
                    stations: st.chain([s.map(f64::from)]).collect(),
                    mates,
                    tidy: self.o.coat.map_or(Tidy::OFF, |c| c.tidy),
                }
            });
            let px = if flip { target[0] } else { a.at[0] };
            let mut slots: Vec<u32> = STATION_PORTS
                .iter()
                .map(|q| q.slot)
                .filter(|&n| free[n as usize] && yard.is_none_or(|y| y.slots.contains(&n)))
                .collect();
            slots.sort_by_key(|&n| {
                let [x, y, _] = out_cell(s, n);
                (x - px).abs() + (y - a.at[1]).abs()
            });
            slots.truncate(4);
            let shut = |g: &Grid, slot: u32| {
                stub_of(s, slot).iter().any(|&[x, y, _]| {
                    !g.inside(x, y, 0) || {
                        let i = g.at(x, y, 0);
                        g.belts[i] && !a.ignore.contains(&i)
                    }
                })
            };
            // 不留喷涂机位置的：几个口一起找，走最省的那条
            if rider.is_none() && yard.is_none() {
                slots.retain(|&n| {
                    !shut(g, n) && {
                        let [x, y, _] = out_cell(s, n);
                        let i = g.at(x, y, 0);
                        !g.solid[i] && !g.ground[i]
                    }
                });
                while !slots.is_empty() {
                    let from: Vec<([i32; 3], u8)> = slots
                        .iter()
                        .map(|&n| {
                            let q = &STATION_PORTS[n as usize];
                            let d = dir_index(q.nx, q.ny).expect("站口朝四个方向之一");
                            (out_cell(s, n), d)
                        })
                        .collect();
                    let ask = Ask {
                        start: from[0].0,
                        start_dir: from[0].1,
                        also: &from[1..],
                        end: [target[0], target[1], 0],
                        end_dir: target_dir,
                        ignore: &a.ignore,
                        cut: need - 2.0,
                        budget: ATTACH_BUDGET,
                        climb: self.o.coat.map_or(CLIMB, |c| c.tidy.climb),
                        turn: TURN,
                        // 几处一起找，估的一乘大就不一定是最省的那处先到
                        lean: 1.0,
                    };
                    let mut route = match a.spray {
                        true => Route::None,
                        false => finder.find(g, heur.as_deref_mut(), &ask),
                    };
                    let mut direct = true;
                    let which = |c: [i32; 3]| {
                        let k = from.iter().position(|q| q.0 == c);
                        k.expect("从哪个口出来的")
                    };
                    // 直接接不上的口还能退回原来的出入口格：比别的口直接接的还省就走它
                    if !flip && target != a.at {
                        let shut = route == Route::None;
                        let (first, lim) = match &route {
                            Route::Path { cells, cost } => {
                                (Some(which(cells[0])), need.min(cost + 2.0))
                            }
                            _ => (None, need),
                        };
                        let mut rest: Vec<([i32; 3], u8)> = (from.iter().enumerate())
                            .filter(|(k, _)| Some(*k) != first)
                            .map(|(_, &q)| q)
                            .collect();
                        while !rest.is_empty() {
                            let fall = Ask {
                                start: rest[0].0,
                                start_dir: rest[0].1,
                                also: &rest[1..],
                                end: [a.at[0], a.at[1], 0],
                                end_dir: a.port_dir,
                                ignore: &a.kept,
                                cut: lim - 2.0 - own,
                                ..ask
                            };
                            let r = finder.find(g, heur.as_deref_mut(), &fall);
                            let Route::Path { cells, cost } = &r else {
                                break;
                            };
                            let (start, score) = (cells[0], cost + 2.0 + own);
                            // 和直接接的一样省：归排在前面的口，同一个个找
                            let ahead = lim < need && first.is_some_and(|k| which(start) < k);
                            if score > lim || (score == lim && !ahead) {
                                break;
                            }
                            let k = rest.iter().position(|q| q.0 == start);
                            let k = k.expect("从哪个口出来的");
                            let alone = Ask {
                                start,
                                start_dir: rest[k].1,
                                also: &[],
                                cut: f64::INFINITY,
                                ..ask
                            };
                            if !shut && finder.find(g, heur.as_deref_mut(), &alone) != Route::None {
                                rest.remove(k);
                                continue;
                            }
                            (route, direct) = (r, false);
                            break;
                        }
                    }
                    let Route::Path { cells: path, cost } = route else {
                        break;
                    };
                    let k = which(path[0]);
                    let slot = slots[k];
                    let stub = stub_of(s, slot);
                    let mut cells = vec![stub[0], stub[1]];
                    cells.extend(&path[..path.len() - 1]);
                    if !self.leaves_room(g, undo, a, s, free, slot, &cells, later, None) {
                        slots.remove(k);
                        continue;
                    }
                    let score = cost + 2.0 + if direct { 0.0 } else { own };
                    if score < need {
                        chosen = Some(Wire {
                            port: a.port,
                            slot,
                            cells,
                            cost: score,
                            direct,
                            target,
                            flip,
                            seat: None,
                        });
                    }
                    break;
                }
                continue;
            }
            for slot in slots {
                let stub = stub_of(s, slot);
                if yard.is_none() && shut(g, slot) {
                    continue;
                }
                // 并排的：口外 4 格直路已经定了，从第 4 格接着找
                let row = yard.map(|_| lane(s, slot));
                let start = row.map_or(stub[2], |(c, _)| c[3]);
                let i = g.at(start[0], start[1], 0);
                if g.solid[i] || g.ground[i] {
                    continue;
                }
                let q = &STATION_PORTS[slot as usize];
                let far = |t: [i32; 2]| ((start[0] - t[0]).abs() + (start[1] - t[1]).abs()) as f64;
                let lim = chosen.as_ref().map_or(need, |c| c.cost);
                // 没有能并排的：一定要付落单的钱
                let sure = match (yard, &rider) {
                    (None, Some(r)) if mates.is_empty() => r.tidy.lone,
                    _ => 0.0,
                };
                let ask = Ask {
                    start,
                    end: [target[0], target[1], 0],
                    start_dir: dir_index(q.nx, q.ny).expect("站口朝四个方向之一"),
                    also: &[],
                    end_dir: target_dir,
                    ignore: &a.ignore,
                    cut: (lim - 2.0 - sure).max(far(target) + 0.02),
                    budget: ATTACH_BUDGET,
                    climb: self.o.coat.map_or(CLIMB, |c| c.tidy.climb),
                    turn: TURN,
                    lean: self.o.coat.map_or(1.0, |c| c.tidy.lean),
                };
                let (first, seat) = match &rider {
                    Some(_) if row.is_some() => {
                        let (c, dir) = row.expect("刚看过");
                        let ride = Ride {
                            mid: c[1],
                            dir,
                            k: 3,
                        };
                        (finder.find(g, heur.as_deref_mut(), &ask), Some(ride))
                    }
                    Some(r) => r.find(finder, g, heur.as_deref_mut(), &ask),
                    None => (finder.find(g, heur.as_deref_mut(), &ask), None),
                };
                let Route::Path { cells: path, cost } = first else {
                    continue;
                };
                let mut cells = vec![stub[0], stub[1]];
                cells.extend(row.iter().flat_map(|(c, _)| &c[..3]));
                cells.extend(&path[..path.len() - 1]);
                if !self.leaves_room(g, undo, a, s, free, slot, &cells, later, yard) {
                    continue;
                }
                let lone = match (yard, &rider, &seat) {
                    (None, Some(r), Some(q)) => r.tidy.alone(q.mid, q.dir, mates),
                    _ => 0.0,
                };
                let lane = if row.is_some() { 3.0 } else { 0.0 };
                let score = cost + 2.0 + lone + lane;
                if score < lim {
                    chosen = Some(Wire {
                        port: a.port,
                        slot,
                        cells,
                        cost: score,
                        direct: true,
                        target,
                        flip,
                        seat,
                    });
                }
                // 已经是地面最短路，不用再试更远的口
                if lone == 0.0 && cost <= far(target) + 0.01 {
                    break;
                }
            }
        }
        chosen
    }
    /// 要给增产剂带留口时（later 是还没接的口）：这条线从 slot 出来走 cells，还能用的空口要比没接的口多一个
    #[allow(clippy::too_many_arguments)]
    fn leaves_room(
        &self,
        g: &mut Grid,
        undo: &mut Undo,
        a: &Plug,
        s: [i32; 2],
        free: &Free,
        slot: u32,
        cells: &[[i32; 3]],
        later: Option<&[&Plug]>,
        yard: Option<&Yard>,
    ) -> bool {
        let Some(later) = later else { return true };
        let mark = undo.0.len();
        for &[x, y, z] in cells {
            let i = g.at(x, y, z);
            undo.belt(g, i, true);
        }
        let mut left = *free;
        left[slot as usize] = false;
        let own = a.own.iter().filter_map(|&k| g.key3(k));
        let lanes = yard.iter().flat_map(|y| &y.slots).filter(|&&n| n != slot);
        let lanes = lanes.flat_map(|&n| lane(s, n).0);
        let own = own.chain(lanes.map(|c| g.at(c[0], c[1], 0)));
        let pass = own
            .chain(later.iter().flat_map(|a| a.ignore.iter().copied()))
            .collect();
        let enough = usable(g, s, &left, Some(&pass)).len() > later.len();
        undo.back(g, mark);
        enough
    }
    /// 选中的站位落到布局和障碍上
    fn settle(&mut self, group: &[Item], best: Best, wired: Option<&mut HashSet<i64>>) {
        let l = &mut self.l;
        let [x, y] = best.at.map(|v| v as f64);
        let k = l.stations.len() as u32;
        let mut st = Station {
            x,
            y,
            stack: self.o.stack,
            items: group
                .iter()
                .map(|it| StationItem {
                    item_id: ItemKey(it.id.0),
                    role: it.role,
                })
                .collect(),
            ports: Vec::new(),
            pro_slot: best.pro,
        };
        if let Some(slot) = best.pro {
            let stub = port_stub(x, y, slot);
            self.obs.belts.extend(stub.map(|c| k3(c[0], c[1], c[2])));
        }
        for r in &best.wires {
            let li = l.ports[r.port].leg.expect("接站的口都有高架");
            let leg = &mut l.legs[li as usize];
            if r.flip {
                // 接的是段尾：这一段翻过来（只有取料口，分拣器不用动）
                let s = &mut l.segments[leg.to().expect("原料口接着段") as usize];
                s.dir = -s.dir;
                s.dout = -s.dout;
                std::mem::swap(&mut s.entry_x, &mut s.exit_x);
            }
            let stub = r.cells.iter().map(|c| c.map(|v| v as f64)).collect();
            leg.set_stub(Some(stub));
            leg.set_station(Some(LegStation { k, slot: r.slot }));
            let port = l
                .ports
                .iter_mut()
                .find(|q| q.leg == Some(li))
                .expect("就是这个口");
            port.station = Some(k);
            port.slot = Some(r.slot);
            if r.direct {
                // 直接接到段的端头：原来的出入口格和高架作废
                leg.cells = Vec::new();
                leg.shadow = Vec::new();
                leg.level = 0.0;
                leg.set_direct(Some(true));
                let [tx, ty] = r.target.map(|v| v as f64);
                match &mut leg.kind {
                    LegKind::In(q) => (q.edge, q.py) = (tx, ty),
                    LegKind::Out(q) => (q.edge, q.py) = (tx, ty),
                    LegKind::Link(_) => unreachable!("段到段的高架不接站"),
                }
                (port.x, port.y) = (tx, ty);
                port.direct = Some(true);
            }
            st.ports.push(StationPort {
                slot: r.slot,
                leg: Some(li),
                item_id: port.item_id,
                dir: if port.kind == Io::In { Io::Out } else { Io::In },
                spray: None,
                warper: None,
            });
            for c in &r.cells {
                self.obs.projection.insert(k2(c[0] as f64, c[1] as f64));
                self.fit.push([c[0], c[1]]);
            }
            if let Some(q) = r.seat {
                self.seats.push(Seat { leg: li, k: q.k });
                if self.o.coat.is_some_and(|c| c.tidy != Tidy::OFF) {
                    self.mates.push((q.mid, q.dir));
                }
                self.fit.extend(q.holds().map(|c| [c[0], c[1]]));
            }
        }
        l.stations.push(st);
        for dx in -3..=3 {
            for dy in -3..=3 {
                let c = [best.at[0] + dx, best.at[1] + dy];
                self.obs.solid.insert(k2(c[0] as f64, c[1] as f64));
                self.fit.push(c);
            }
        }
        // 替这一组的口留着的格放掉（接线真走了的，下面再记回去）
        for r in &best.wires {
            let li = self.l.ports[r.port].leg.expect("接站的口都有高架");
            for c in self.kept.get(&li).into_iter().flatten() {
                self.obs.belts.remove(c);
            }
        }
        let mut wired = wired;
        for &(del, c) in &best.ops {
            if del {
                self.obs.belts.remove(&c);
            } else {
                self.obs.belts.insert(c);
                if let Some(w) = wired.as_deref_mut() {
                    w.insert(c);
                }
            }
        }
        if let Some(r) = &mut self.rows {
            *r = r.with(best.at[1] - 3, best.at[1] + 3);
            best.wires.iter().for_each(|w| r.cover(&w.cells));
        }
        self.frame = best.frame;
        self.l.width = best.frame.w;
        self.l.height = best.frame.h;
    }
}

/// 一个站位上接到哪了
struct Trial {
    wires: Vec<Wire>,
    cost: f64,
    ops: Vec<(bool, i64)>,
    free: Free,
}

/// 出入口格
fn edge_cell(leg: &model::layout::Leg) -> Option<i64> {
    Some(k3(leg.edge()?, leg.py()?, 0.0))
}

#[cfg(test)]
mod tests {
    use super::super::groups_graph;
    use super::super::seats::Coat;
    use super::*;
    use model::conv::{Cx, FromV};

    /// 站心。它占的 7 × 7 格和一圈站口都空着
    const S: [i32; 2] = [6, 6];

    struct Roll(u32);

    impl Roll {
        fn n(&mut self, n: i32) -> i32 {
            self.0 = self.0.wrapping_mul(1_103_515_245).wrapping_add(12_345);
            (self.0 >> 16) as i32 % n
        }
    }

    /// 空布局：一个口一个口接线时，布局里只看 stations
    fn blank() -> Layout {
        let all = |keys: &str, v: &str| -> String {
            let each = keys.split(' ').map(|k| format!("\"{k}\":{v},"));
            each.collect()
        };
        let text = [
            all("rows rowCy rowBelow rowAbove channels segments legs ports chains sorterList penalties hot powerHoles streets stations", "[]"),
            all("width height area fill belts airBelts longestBelt sorters factories penalty cost levelCost", "0"),
            all("blocks longestBeltItem powerPlan trunk holes", "null"),
            all("pads sorterLengths", "{}"),
            all("pos sides", "{\"$map\":[]}"),
            all("feasible quick", "false"),
            all("roads", r#"{"trunk":0,"ring":0,"street":0,"local":0,"maxStack":0}"#),
            all("shape", r#"{"single":0,"split":0,"far":0,"entries":0,"long":0,"cost":0}"#),
            r#""taste":{"pyramid":0,"turns":0,"lifts":0,"cost":0}"#.to_string(),
        ];
        let v = golden::parse(&format!("{{{}}}", text.concat())).expect("写对了");
        Layout::from_v(&v, &Cx::default()).expect("键都有")
    }

    /// 25 × 16 的一块地，随手撒一些带子
    fn field(roll: &mut Roll) -> Grid {
        let mut g = Grid::new(&Obstacles::default(), 25, 16, roll.n(3));
        let dense = 5 + roll.n(40);
        for x in 0..25 {
            for y in 0..16 {
                let near = (1..=11).contains(&x) && (1..=11).contains(&y);
                for z in 0..=g.max {
                    let i = g.at(x, y, z);
                    g.belts[i] = roll.n(100) < if near { dense / 3 } else { dense };
                }
                if (3..=9).contains(&x) && (3..=9).contains(&y) {
                    let i = g.at(x, y, 0);
                    g.belts[i] = false;
                }
            }
        }
        g
    }

    /// 一个口：出入口格在站东边，从那里架一截高架往东到段头
    fn plug(g: &mut Grid, roll: &mut Roll, port: usize) -> Plug {
        let (x, y, n) = (12 + roll.n(6), roll.n(16), 2 + roll.n(5));
        let own: Vec<i64> = (0..n)
            .map(|i| {
                k3(
                    (x + i) as f64,
                    y as f64,
                    (i.min(n - i) as f64 / 2.0).min(1.0),
                )
            })
            .collect();
        let ignore: Vec<usize> = own.iter().filter_map(|&c| g.key3(c)).collect();
        for &i in &ignore {
            g.belts[i] = true;
        }
        // 三成的段头四周堵上，只能退回原来的出入口格
        let walled = roll.n(10) < 3;
        for (dx, dy) in [(0, 0), (1, 0), (0, 1), (0, -1)] {
            if (dx, dy) == (0, 0) || walled {
                for z in 0..=g.max.min(if (dx, dy) == (0, 0) { 0 } else { 9 }) {
                    if g.inside(x + n + dx, y + dy, z) {
                        let i = g.at(x + n + dx, y + dy, z);
                        g.belts[i] = true;
                    }
                }
            }
        }
        Plug {
            port,
            at: [x, y],
            own,
            end: [x + n, y],
            end_dir: Some(0),
            tail: None,
            port_dir: Some(roll.n(4) as u8),
            spray: false,
            ignore,
            kept: Vec::new(),
            taps: [None, None],
        }
    }

    /// 随手摆 rounds 块地、每块 plugs 个口，各拿去查一遍。单数的那些按要喷的图接（估价乘几倍、高架不加价）
    fn each(rounds: u32, plugs: usize, mut f: impl FnMut(&Attach, &mut Roll, Grid, Vec<Plug>)) {
        let graph = groups_graph(Vec::new());
        for seed in 0..rounds {
            let mut roll = Roll(seed);
            let coat = Coat {
                items: &[],
                to: &[],
                ew: None,
                tidy: Tidy::ON,
            };
            let o = AttachOpts {
                kind: StationType::Ils,
                stack: 4.0,
                max_width: None,
                max_height: None,
                max_level: 0,
                site_limit: 6,
                reserve: &[],
                reserve_item: None,
                towers: None,
                slots: Default::default(),
                split: false,
                near: false,
                ring: None,
                keep: 0,
                heur: true,
                avoid: &[],
                west: &[],
                coat: (seed % 2 == 1).then_some(coat),
                shuffle: 0,
            };
            let at = Attach {
                graph: &graph,
                o: &o,
                l: blank(),
                obs: Obstacles::default(),
                fit: Vec::new(),
                kept: HashMap::default(),
                single: HashSet::default(),
                frame: Frame {
                    w: 25.0,
                    h: 16.0,
                    left: 0.0,
                    low: 0.0,
                },
                seats: Vec::new(),
                mates: Vec::new(),
                clash: None,
                rows: None,
                stop: u64::MAX,
            };
            let mut g = field(&mut roll);
            let asks = (0..plugs).map(|k| plug(&mut g, &mut roll, k)).collect();
            f(&at, &mut roll, g, asks);
        }
    }

    fn heur_of(at: &Attach, g: &Grid, asks: &[Plug]) -> Heur {
        let mine: Vec<usize> = asks.iter().flat_map(|a| a.ignore.clone()).collect();
        Heur::new(g, &mine, at.o.coat.map_or(CLIMB, |c| c.tidy.climb))
    }

    /// 几个空口一起找：选中的就是一个个分开找时最省的那个（一样省的归离得近的口），不管上限给多少
    #[test]
    fn ports_together_same_as_one_by_one() {
        // 直接接上的、退回原来出入口格的各几次；换个口才最省的几次
        let mut seen = [0; 3];
        each(1200, 1, |at, roll, mut g, asks| {
            let mut heur = heur_of(at, &g, &asks);
            for x in 3..=9 {
                for y in 3..=9 {
                    let i = g.at(x, y, 0);
                    g.solid[i] = true;
                }
            }
            let mut slots: Vec<u32> = (0..4).map(|k| (k * 3 + roll.n(3)) as u32).collect();
            // 离原来的口近的先找
            slots.sort_by_key(|&n| {
                let ([x, y, _], [px, py]) = (out_cell(S, n), asks[0].at);
                (x - px).abs() + (y - py).abs()
            });
            let mut wire = |slots: &[u32], need: f64| {
                let free: Free = std::array::from_fn(|i| slots.contains(&(i as u32)));
                let (finder, undo) = (&mut Finder::default(), &mut Undo::default());
                let h = Some(&mut heur);
                at.wire(
                    finder,
                    &mut g,
                    h,
                    undo,
                    &asks[0],
                    S,
                    &free,
                    need,
                    None,
                    &[],
                    None,
                )
                .map(|w| (w.cost, w.slot, w.direct))
            };
            let alone: Vec<(f64, u32, bool)> = slots
                .iter()
                .filter_map(|&n| wire(&[n], f64::INFINITY))
                .collect();
            let least = alone.iter().map(|q| q.0).fold(f64::INFINITY, f64::min);
            let best = alone.iter().find(|q| q.0 == least).copied();
            let label = format!("站口 {slots:?}，分开找 {alone:?}");
            for need in [f64::INFINITY, least + 0.005, least + 3.0] {
                assert_eq!(wire(&slots, need), best, "上限 {need}，{label}");
            }
            assert!(wire(&slots, least).is_none(), "{label}");
            if let Some((_, _, direct)) = best {
                seen[!direct as usize] += 1;
                seen[2] += (alone[0].0 > least) as i32;
            }
        });
        assert!(seen.iter().all(|&n| n > 60), "题太简单：{seen:?}");
    }

    /// 近的口退回原来的出入口格、远的口直接接，两样一样省：归近的那个口
    #[test]
    fn ties_go_to_the_nearer_port() {
        each(1, 1, |at, _, _, _| {
            // 站四周只留两条路：东边 11 号口出来绕到原来的格 (14, 7)，北边 0 号口出来绕到段头 (20, 7)
            let mut g = Grid::new(&Obstacles::default(), 25, 16, 0);
            g.belts.fill(true);
            for (xs, ys) in [
                (3..=9, 3..=9),
                (10..=11, 7..=7),
                (11..=11, 4..=7),
                (11..=14, 4..=4),
                (14..=14, 4..=6),
                (7..=7, 10..=11),
                (7..=20, 11..=11),
                (20..=20, 8..=11),
            ] {
                for x in xs {
                    for y in ys.clone() {
                        let i = g.at(x, y, 0);
                        g.belts[i] = false;
                    }
                }
            }
            // 原来的出入口格到段头架了一段坡，直接接就省掉这一段
            let ramp = [0.0, 0.5, 1.0, 1.0, 1.0, 0.5];
            let own: Vec<i64> = (14..).zip(ramp).map(|(x, z)| k3(x as f64, 7.0, z)).collect();
            let ask = Plug {
                port: 0,
                at: [14, 7],
                ignore: own.iter().filter_map(|&c| g.key3(c)).collect(),
                own,
                end: [20, 7],
                end_dir: Some(0),
                tail: None,
                port_dir: Some(0),
                spray: false,
                kept: Vec::new(),
                taps: [None, None],
            };
            let asks = [ask];
            let mut heur = heur_of(at, &g, &asks);
            for x in 3..=9 {
                for y in 3..=9 {
                    let i = g.at(x, y, 0);
                    g.solid[i] = true;
                }
            }
            let mut wire = |slots: &[u32]| {
                let free: Free = std::array::from_fn(|i| slots.contains(&(i as u32)));
                let (finder, undo) = (&mut Finder::default(), &mut Undo::default());
                let (h, most) = (Some(&mut heur), f64::INFINITY);
                at.wire(
                    finder, &mut g, h, undo, &asks[0], S, &free, most, None, &[], None,
                )
                .map(|w| (w.slot, w.direct, w.cost))
            };
            assert_eq!(wire(&[11]), Some((11, false, 24.0)));
            assert_eq!(wire(&[0]), Some((0, true, 24.0)));
            assert_eq!(wire(&[0, 11]), Some((11, false, 24.0)));
        });
    }

    /// 估的下限不比真的高：给上限和不给上限，这个站位接出来一样
    #[test]
    fn site_floor_never_too_high() {
        let mut seen = 0;
        for plugs in [1, 2] {
            each(1200, plugs, |at, _, mut g, asks| {
                let mut heur = heur_of(at, &g, &asks);
                let mine: HashSet<usize> = asks.iter().flat_map(|a| a.ignore.clone()).collect();
                let slots = usable(&g, S, &[true; PORTS], Some(&mine));
                let floors: Vec<f64> = (asks.iter())
                    .map(|a| a.reach(&g, &mut heur, S, &slots))
                    .collect();
                let mut site = |limit: Option<f64>| {
                    let (finder, h) = (&mut Finder::default(), Some(&mut heur));
                    at.try_site(finder, &mut g, h, &asks, &floors, S, false, limit, None)
                        .map(|b| b.score)
                };
                let Some(score) = site(None) else { return };
                assert!(
                    floors.iter().sum::<f64>() <= score + 1e-6,
                    "{floors:?} {score}"
                );
                assert_eq!(site(Some(score + 0.005)), Some(score), "{floors:?}");
                assert_eq!(site(Some(score)), None, "{floors:?}");
                seen += 1;
            });
        }
        assert!(seen > 600, "题太简单：{seen}");
    }
}
