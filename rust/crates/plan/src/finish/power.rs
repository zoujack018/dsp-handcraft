//! 放供电（src/plan/power.js 的 placePower、placeNodes、fitPlacement、addPower，和它们用的 mark、markDisk、markStationSides、
//! poleScale、bandCands、portBlocks）。覆盖半径、东西向的比例、占格的位图、往哪几条边加地（powerBands）用搜索那份（crate::power）。
use super::cells::{k2, k3, HashSet};
use super::coaters::{coater_solid, FAN_REACH};
use super::lat::{solid_of, solids_meet, station_clash_of};
use crate::power::{
    bands_of, power_scale, slot_point, Ew, Grid, PowerOpts, PowerScratch, STUB_KEEP,
};
use crate::shared::{port_rays, zone_ew};
use data::rules::power::{in_disk_band, power_reach, power_spec, PowerSpec, PowerType};
use data::rules::station::STATION_PORTS;
use data::{
    disk_reach, power_apart, power_cells, power_hugs, station_ew_x, substation_pad, zone_power_pad,
    ItemId, STATION_CLEAR, STATION_EW,
};
use model::layout::{
    Cell, Ext, Io, Layout, LegKind, Lonely, Part, Power, PowerOptionsUsed, Side, Site,
};
use model::options::PowerKind;
use model::Graph;

/// 一行 0.36°
pub(super) const ROW_RAD: f64 = (2.0 * std::f64::consts::PI) / 1000.0;
const SUBSTATION: ItemId = ItemId(2212);
const TESLA: ItemId = ItemId(2201);
/// 跨线图的一块挨着分割线几行不放卫星配电站的中心（线南、线北；两座的顶盘分在线两边也会撞）
const SEAM_CLEAR: [f64; 2] = [2.0, 3.0];

/// 布局里的站：位置和替增产剂带留的口
type Stations = Vec<([f64; 2], Option<u32>)>;

fn stations_of(l: &Layout, instead: Option<&[Site]>) -> Stations {
    match instead {
        Some(s) => s.iter().map(|s| ([s.x, s.y], None)).collect(),
        None => l
            .stations
            .iter()
            .map(|s| ([s.x, s.y], s.pro_slot))
            .collect(),
    }
}

/// mark：被占的格子记进 occ，返回需要供电的目标（照 JS 的先后）
fn mark(
    graph: &Graph,
    l: &Layout,
    stations: &Stations,
    power: ItemId,
    opt: &PowerOpts,
    occ: &mut Grid,
) -> Vec<[f64; 2]> {
    let mut t = Vec::new();
    for p in l.pos.values() {
        let g = graph.group(p.g);
        let gg = crate::power::geo(g);
        let cy = l.row_cy[p.row as usize];
        let hw = (g.body_width - 1.0) / 2.0;
        let below = g.body_below;
        let above = g.body_height - 1.0 - below;
        let hug: f64 = if power_hugs(power, &gg) { 0.0 } else { 1.0 };
        let (left, right, sb, sa) = if opt.row_gaps {
            (0.0, 0.0, 0.0, 0.0)
        } else if power == SUBSTATION {
            let s = substation_pad(&gg).pad;
            (s.left, s.right, s.below, s.above)
        } else if let Some(z) = zone_power_pad(power, &gg) {
            (hug.max(z.left), hug.max(z.right), 0.0, 0.0)
        } else {
            (hug, hug, 0.0, 0.0)
        };
        let ends = sb != 0.0 || sa != 0.0;
        let (ex_l, ex_r) = if ends { (left, right) } else { (0.0, 0.0) };
        for &cx in &p.centers {
            let mut y = cy - below;
            while y <= cy + above {
                occ.line(cx - hw - left, cx + hw + right, y);
                y += 1.0;
            }
            for k in 1..=sb as i32 {
                occ.line(cx - hw - ex_l, cx + hw + ex_r, cy - below - k as f64);
            }
            for k in 1..=sa as i32 {
                occ.line(cx - hw - ex_l, cx + hw + ex_r, cy + above + k as f64);
            }
            t.push([cx, cy]);
        }
    }
    for ch in &l.chains {
        for part in &ch.parts {
            match *part {
                Part::Gap(i) => {
                    let gp = &l.lab_gaps.as_ref().expect("链里有研究站夹带")[i as usize];
                    let mut y = gp.y0;
                    while y <= gp.y1 {
                        occ.add(gp.x, y);
                        y += 1.0;
                    }
                }
                Part::Leg(li) => {
                    let leg = &l.legs[li as usize];
                    if !matches!(leg.kind, LegKind::Link(_)) {
                        if let Some(stub) = leg.stub() {
                            let keep = opt.keep_stubs.as_ref().is_some_and(|ks| ks.contains(&li));
                            occ.cells(if opt.skip_stubs && !keep {
                                &stub[..stub.len().min(STUB_KEEP)]
                            } else {
                                stub
                            });
                        }
                        if let LegKind::In(k) = &leg.kind {
                            occ.cells(k.pre.as_deref().unwrap_or(&[]));
                        }
                        let (direct, edge, py) = match &leg.kind {
                            LegKind::In(k) => (k.direct, k.edge, k.py),
                            LegKind::Out(k) => (k.direct, k.edge, k.py),
                            LegKind::Link(_) => unreachable!(),
                        };
                        if direct != Some(true) && !super::has_seam(leg) {
                            occ.add(edge, py);
                        }
                    }
                    occ.cells(&leg.cells);
                }
                Part::Seg(si) => {
                    let s = &l.segments[si as usize];
                    match s.split {
                        None => occ.line(s.a.min(s.b), s.a.max(s.b), s.y),
                        Some(split) => {
                            if split > s.a {
                                occ.line(s.a, split - 1.0, s.y);
                            }
                            occ.line(split.min(s.b), split.max(s.b), s.y);
                        }
                    }
                }
            }
        }
    }
    for w in l.warper_links.iter().flatten() {
        occ.cells(&w.cells);
    }
    for pl in l.pro_lines.iter().flatten() {
        occ.cells(&pl.cells);
        // 分出这条带的四向分流器：十字伸进四邻那几格，供电设施不放在那里（game-rules 第 66 条）
        if let Some([x, y]) = pl.fan {
            occ.cells(&FAN_REACH.map(|[dx, dy]| [x + dx, y + dy, 0.0]));
        }
    }
    // 喷涂机、自动集装机都要通电
    t.extend(l.coaters.iter().flatten().map(|c| [c.x, c.y]));
    t.extend(l.pilers.iter().flatten().map(|p| [p.x, p.y]));
    // 物流站占 7×7，外面还有 1 格碰撞圈（只挡卫星配电站），自己也耗电
    let c = if power == SUBSTATION {
        STATION_CLEAR
    } else {
        3.0
    };
    let kx = station_ew_x(zone_ew(graph, &l.pos).unwrap_or(1.0));
    let sprayed = l.pro_lines.as_ref().is_some_and(|p| !p.is_empty());
    for &([sx, sy], pro) in stations {
        let mut dy = -c;
        while dy <= c {
            occ.line(sx - c, sx + c, sy + dy);
            dy += 1.0;
        }
        if power == SUBSTATION {
            let mut k = STATION_EW.x;
            while k <= kx {
                let mut dy = -STATION_EW.y;
                while dy <= STATION_EW.y {
                    occ.add(sx - k, sy + dy);
                    occ.add(sx + k, sy + dy);
                    dy += 1.0;
                }
                k += 1.0;
            }
        }
        // 接站替增产剂带留的口：增产剂带还没放时，口外两格不放设施
        if let Some(slot) = pro.filter(|_| !sprayed) {
            let q = &STATION_PORTS[slot as usize];
            for d in [2.0, 3.0] {
                occ.add(sx + q.dx + q.nx * d, sy + q.dy + q.ny * d);
            }
        }
        t.push([sx, sy]);
    }
    for s in &l.sorter_list {
        let p = &l.pos[&s.bid];
        let g = graph.group(p.g);
        let ry = l.row_cy[p.row as usize];
        let seg = &l.segments[s.seg_id.expect("分拣器要有段") as usize];
        let edge = if s.side == Side::Bottom {
            ry - g.edge_below
        } else {
            ry + g.edge_above
        };
        let hi = edge.max(seg.y);
        let mut y = edge.min(seg.y) + 1.0;
        while y < hi {
            occ.add(s.col, y);
            y += 1.0;
        }
        // 覆盖按取料端算：进料取带子那头，出料取工厂那头
        let (dx, dy) = slot_point(g, s.side, s.col - s.cx);
        t.push([s.cx + dx, if s.io == Io::In { seg.y } else { ry + dy }]);
    }
    // 研究站夹带的侧面分拣器：取料端是研究站的槽位，不另占格子
    for gp in l.lab_gaps.iter().flatten() {
        let q = &l.pos[&gp.bid];
        let g = graph.group(q.g);
        for tap in &gp.taps {
            let sp = g
                .slot_pos
                .as_ref()
                .and_then(|sp| sp.get(&tap.slot.to_string()))
                .expect("研究站要有槽位的精确位置");
            t.push([tap.cx + sp[0], l.row_cy[q.row as usize] + sp[1]]);
        }
    }
    t
}

/// markDisk：卫星配电站的顶盘比底座宽，4.18~5.27 层的每节带子周围也记进 occ。
/// skip：站的接线能挪的那截不算（keep_stubs 里的算）
fn mark_disk(graph: &Graph, l: &Layout, occ: &mut Grid, skip: Option<&PowerOpts>) {
    let r = disk_reach(zone_ew(graph, &l.pos).unwrap_or(1.0));
    let (rx, ry) = (r.x - 1.0, r.y - 1.0);
    let mut loose: HashSet<i64> = HashSet::default();
    if let Some(opt) = skip {
        for (li, leg) in l.legs.iter().enumerate() {
            let held = opt
                .keep_stubs
                .as_ref()
                .is_some_and(|k| k.contains(&(li as u32)));
            if let Some(stub) = leg.stub().filter(|_| !held) {
                loose.extend(stub.iter().skip(STUB_KEEP).map(|c| k3(c[0], c[1], c[2])));
            }
        }
    }
    let mut scan = |cells: &[Cell]| {
        for c in cells {
            if in_disk_band(c[2]) && !loose.contains(&k3(c[0], c[1], c[2])) {
                let mut dy = -ry;
                while dy <= ry {
                    occ.line(c[0] - rx, c[0] + rx, c[1] + dy);
                    dy += 1.0;
                }
            }
        }
    };
    for ch in &l.chains {
        let t = l.chain_tiles(ch);
        scan(&t.main);
        for e in &t.extra {
            scan(e);
        }
    }
    for w in l.warper_links.iter().flatten() {
        scan(&w.cells);
    }
    for p in l.pro_lines.iter().flatten() {
        scan(&p.cells);
    }
    // 骑在第 3~5 层的喷涂机，机身也会顶到顶盘（实测，game-rules 第 104 条）
    let ew = zone_ew(graph, &l.pos).unwrap_or(1.0);
    let mast = solid_of(SUBSTATION, 0.0, 0.0).expect("配电站有建造盒");
    for c in l.coaters.iter().flatten() {
        let body = coater_solid(c.x, c.y, c.z, c.ix, c.iy);
        // 往这边最远撞到第几格，减去底座半宽 1
        let reach = |sx: f64, sy: f64| {
            let mut n = 0.0;
            while solids_meet(&body, &mast, sx * n * ew, sy * n) {
                n += 1.0;
            }
            n - 2.0
        };
        let (w, e) = (reach(-1.0, 0.0), reach(1.0, 0.0));
        let (mut dy, n) = (-reach(0.0, -1.0), reach(0.0, 1.0));
        while dy <= n {
            occ.line(c.x - w, c.x + e, c.y + dy);
            dy += 1.0;
        }
    }
}

/// markStationSides：东西向压窄以后，站身外紧邻的两列放塔也可能撞站
fn mark_station_sides(
    graph: &Graph,
    l: &Layout,
    stations: &Stations,
    occ: &mut Grid,
    opt: &PowerOpts,
) {
    if stations.is_empty() {
        return;
    }
    let Some(clash) = station_clash_of(graph, l, opt) else {
        return;
    };
    let pole = solid_of(TESLA, 0.0, 0.0).expect("塔有建造盒");
    for side in [-4.0, 4.0] {
        for d in -3..=3 {
            let d = d as f64;
            let (dx, dy) = if opt.ew_axis_y { (d, side) } else { (side, d) };
            if clash.hits(&pole, dx, dy) {
                for ([x, y], _) in stations {
                    occ.add(x + dx, y + dy);
                }
            }
        }
    }
}

/// poleScale(L, opt)：两根电线杆之间 3.5 m 按的格宽 [kx, ky]，东西向那一维是能贴到的最窄的格；照赤道时 None
pub fn pole_scale(graph: &Graph, l: &Layout, opt: &PowerOpts) -> Option<[f64; 2]> {
    let mut ew = zone_ew(graph, &l.pos);
    let more = match (&opt.ew, &opt.zone) {
        (Some(Ew::Cross { line, south, cells }), _) => {
            let h = if opt.ew_axis_y { l.width } else { l.height };
            let at = if *south { *line } else { line + h };
            Some(jsmath::cos(at * ROW_RAD) * 1000.0 / cells)
        }
        (_, Some(z)) => Some(z.ew),
        _ => None,
    };
    if let Some(m) = more {
        ew = Some(ew.map_or(m, |e| e.min(m)));
    }
    let ew = ew?.min(1.0);
    Some(if opt.ew_axis_y { [1.0, ew] } else { [ew, 1.0] })
}

/// portBlocks：出入口正外面那一格、从边缘进出的口往外那一行整条，都不放设施
fn port_blocks(l: &Layout) -> HashSet<i64> {
    let mut b: HashSet<i64> = HashSet::default();
    for p in &l.ports {
        if p.station.is_some() {
            continue;
        }
        if p.x <= 0.0 {
            b.insert(k2(p.x - 1.0, p.y));
        }
        if p.x >= l.width - 1.0 {
            b.insert(k2(p.x + 1.0, p.y));
        }
        if p.y <= 0.0 {
            b.insert(k2(p.x, p.y - 1.0));
        }
        if p.y >= l.height - 1.0 {
            b.insert(k2(p.x, p.y + 1.0));
        }
    }
    b.extend(port_rays(&l.ports, l.width).iter().map(|c| k2(c[0], c[1])));
    b.extend(super::ways::spots(l));
    b
}

/// 选址要的：哪些格能放、目标在哪、怎么算够得着和隔得够
struct Field {
    spec: PowerSpec,
    occ: Grid,
    blocked: HashSet<i64>,
    targets: Vec<[f64; 2]>,
    cover: f64,
    link: f64,
    k: [f64; 2],
    pole: Option<[f64; 2]>,
}

/// 选中的位置，或者能选的位置
#[derive(Clone, Copy, Debug, Default)]
struct Spot {
    x: f64,
    y: f64,
    /// 外沿那几条地里的：哪一边（left、right、bottom、top）、要加几格宽
    side: Option<(usize, f64)>,
}

/// 外框：x ∈ [x0, x1)，y ∈ [y0, y1)
#[derive(Clone, Copy)]
struct Frame {
    x0: f64,
    x1: f64,
    y0: f64,
    y1: f64,
}

impl Field {
    fn new(
        graph: &Graph,
        l: &Layout,
        stations: &Stations,
        ty: PowerType,
        opt: &PowerOpts,
        grow: bool,
    ) -> Field {
        let spec = *power_spec(ty);
        let reach = power_reach(ty, &opt.reach);
        let mut occ = Grid::new(l.width, l.height);
        let targets = mark(graph, l, stations, spec.item_id, opt, &mut occ);
        if spec.item_id == TESLA {
            mark_station_sides(graph, l, stations, &mut occ, opt);
        }
        if spec.item_id == SUBSTATION {
            // fitPlacement 按现在的接线看，不管 skipStubs
            mark_disk(graph, l, &mut occ, (grow && opt.skip_stubs).then_some(opt));
        }
        Field {
            spec,
            occ,
            blocked: port_blocks(l),
            targets,
            cover: reach.cover,
            link: reach.link,
            k: power_scale(ty, l.width, l.height, opt, grow),
            pole: pole_scale(graph, l, opt),
        }
    }
    /// 覆盖、连接按它和半径的平方比
    #[inline]
    fn d2(&self, a: [f64; 2], b: [f64; 2]) -> f64 {
        let dx = self.k[0] * (a[0] - b[0]);
        let dy = self.k[1] * (a[1] - b[1]);
        dx * dx + dy * dy
    }
    fn apart(&self, a: &Spot, b: &Spot) -> bool {
        let id = self.spec.item_id;
        power_apart(id, id, a.x - b.x, a.y - b.y, self.pole)
    }
    /// 设施占的格子都空着
    fn clear(&self, x: f64, y: f64) -> bool {
        power_cells(self.spec.item_id, x, y)
            .iter()
            .all(|c| !self.occ.has(c[0], c[1]) && !self.blocked.contains(&k2(c[0], c[1])))
    }
    /// 设施占的格子都在外框里、都空着
    fn free_in(&self, x: f64, y: f64, b: &Frame) -> bool {
        let r = (self.spec.size - 1.0) / 2.0;
        x - r >= b.x0 && y - r >= b.y0 && x + r < b.x1 && y + r < b.y1 && self.clear(x, y)
    }
}

const BUCKET: f64 = 8.0;

/// 一维上的距离：第 k 个坐标上，每个目标离 v 多远（乘比例再平方）。
/// 目标按 8 格一段分，一个位置只看半径多算 1 格以内碰得到的那几段，别的当无穷远（东西向压窄时够得更远，也只看到这里）
/// 每个 v 一行。第二项：单看这一维还够得着的目标，一位一个，也是每个 v 一行
fn far(f: &Field, k: usize, vs: &[f64]) -> (Vec<f64>, Vec<u64>) {
    let o = (f.targets.iter()).fold(f64::INFINITY, |a, t| a.min(t[k]));
    let at = |v: f64| ((v - o) / BUCKET).floor() as i64;
    let r = f.cover.abs() + 1.0;
    let r2 = f.cover * f.cover;
    let nt = f.targets.len();
    let targets: Vec<(f64, i64)> = f.targets.iter().map(|t| (t[k], at(t[k]))).collect();
    let mut far = Vec::with_capacity(vs.len() * nt);
    let mut near = Vec::with_capacity(vs.len() * nt.div_ceil(64));
    for &v in vs {
        let (lo, hi) = (at(v - r), at(v + r));
        for some in targets.chunks(64) {
            let mut bits = 0;
            for (i, &(t, b)) in some.iter().enumerate() {
                let d = f.k[k] * (t - v);
                let d = if b >= lo && b <= hi {
                    d * d
                } else {
                    f64::INFINITY
                };
                bits |= ((d <= r2) as u64) << i;
                far.push(d);
            }
            near.push(bits);
        }
    }
    (far, near)
}

/// 还没覆盖的目标，一位一个
struct Need {
    on: Vec<u64>,
    n: usize,
}

/// 照什么先后挑
#[derive(Clone, Copy, PartialEq)]
enum How {
    /// 一次盖得最多的先放
    Most,
    /// 最难盖的先放
    Hardest,
}

/// 选址的现场：所有位置（布局里的在前，外沿的接在后面），用下标认
struct Pick<'a> {
    f: &'a Field,
    spots: Vec<Spot>,
    /// 每个位置覆盖哪些目标：一位一个，words 个字一行
    cov: Vec<u64>,
    words: usize,
}

/// 不是 0 的几个字：第几个、是什么
fn some(v: impl Iterator<Item = u64>) -> Vec<(usize, u64)> {
    v.enumerate().filter(|&(_, b)| b != 0).collect()
}

/// 哪几位是 1，从小到大
fn ones(v: &[u64]) -> impl Iterator<Item = usize> + '_ {
    v.iter().enumerate().flat_map(|(w, &b)| {
        let next = |&b: &u64| Some(b & b.wrapping_sub(1)).filter(|&b| b != 0);
        let all = std::iter::successors(Some(b).filter(|&b| b != 0), next);
        all.map(move |b| w * 64 + b.trailing_zeros() as usize)
    })
}

impl Pick<'_> {
    /// 添几个位置，算好各覆盖谁。xs、ys：这些位置的横坐标、纵坐标各有哪几个
    fn add(&mut self, spots: Vec<Spot>, xs: &[f64], ys: &[f64]) {
        let nt = self.f.targets.len();
        let r2 = self.f.cover * self.f.cover;
        let ((dx, nx), (dy, ny)) = (far(self.f, 0, xs), far(self.f, 1, ys));
        let row = |vs: &[f64], v: f64| vs.iter().position(|&q| q == v).expect("在里面");
        // 挨着的几个多半同一列
        let (mut x, mut a) = (f64::NAN, 0);
        for s in &spots {
            if s.x != x {
                (x, a) = (s.x, row(xs, s.x));
            }
            let b = row(ys, s.y);
            let (dx, dy) = (&dx[a * nt..][..nt], &dy[b * nt..][..nt]);
            for w in 0..self.words {
                // 两维都够得着的才细算
                let maybe = nx[a * self.words + w] & ny[b * self.words + w];
                let hit = |i: usize| ((dx[w * 64 + i] + dy[w * 64 + i] <= r2) as u64) << i;
                self.cov
                    .push(ones(&[maybe]).fold(0, |bits, i| bits | hit(i)));
            }
        }
        self.spots.extend(spots);
    }
    /// 覆盖谁
    fn cov(&self, c: usize) -> &[u64] {
        &self.cov[c * self.words..][..self.words]
    }
    fn covers(&self, c: usize, i: usize) -> bool {
        self.cov(c)[i / 64] >> (i % 64) & 1 == 1
    }
    fn apart(&self, a: usize, b: usize) -> bool {
        self.f.apart(&self.spots[a], &self.spots[b])
    }
    /// 位置 c 用上了：它覆盖的不用再管
    fn take(&self, need: &mut Need, c: usize) {
        for (on, q) in need.on.iter_mut().zip(self.cov(c)) {
            need.n -= (*on & q).count_ones() as usize;
            *on &= !q;
        }
    }
    /// 贪心：每轮挑能新覆盖最多目标的位置（一样多时挑离已选的更远的，再一样挑靠前的），和 have、已选的都要隔够
    fn greedy(
        &mut self,
        cands: std::ops::Range<usize>,
        need: &mut Need,
        have: &[usize],
    ) -> Vec<usize> {
        let m = cands.len();
        let base = cands.start;
        let mut ok: Vec<bool> = (cands.clone())
            .map(|c| have.iter().all(|&p| self.apart(p, c)))
            .collect();
        let mut sp = vec![f64::INFINITY; m];
        let mut picked = Vec::new();
        // 每个位置还能新覆盖几个：一轮只减掉刚盖上的那些
        let mut gain: Vec<u32> = (cands.clone())
            .map(|c| self.cov(c).iter().zip(&need.on).map(|(a, b)| (a & b).count_ones()).sum())
            .collect();
        while need.n > 0 {
            let mut best = None;
            let mut bn = 0;
            for k in 0..m {
                if !ok[k] {
                    continue;
                }
                let n = gain[k];
                if n > bn || (n == bn && n > 0 && best.is_some_and(|b: usize| sp[k] > sp[b])) {
                    best = Some(k);
                    bn = n;
                }
            }
            let Some(best) = best else { break };
            picked.push(base + best);
            let gone = some(self.cov(base + best).iter().zip(&need.on).map(|(a, b)| a & b));
            self.take(need, base + best);
            let (bx, by) = (self.spots[base + best].x, self.spots[base + best].y);
            for k in 0..m {
                if ok[k] {
                    let cov = self.cov(base + k);
                    gain[k] -= gone.iter().map(|&(w, b)| (cov[w] & b).count_ones()).sum::<u32>();
                }
                let c = &self.spots[base + k];
                if ok[k] && !self.f.apart(&self.spots[base + best], c) {
                    ok[k] = false;
                }
                let dd = (bx - c.x) * (bx - c.x) + (by - c.y) * (by - c.y);
                if dd < sp[k] {
                    sp[k] = dd;
                }
            }
        }
        picked
    }
    /// 先难后易：每轮先找剩下能盖住它的位置最少的那个目标，在能盖它的位置里挑一个（越难盖的目标越值钱），和 have、已选的都要隔够。
    /// 照「一次盖得最多」挑，长长一条图里总有几处被挤得一个位置都不剩
    fn hardest(&mut self, cands: std::ops::Range<usize>, need: &mut Need, have: &[usize]) -> Vec<usize> {
        let base = cands.start;
        let mut ok: Vec<bool> = (cands.clone())
            .map(|c| have.iter().all(|&p| self.apart(p, c)))
            .collect();
        // 每个目标还有几个位置盖得住
        let mut left = vec![0u32; self.f.targets.len()];
        for (k, _) in ok.iter().enumerate().filter(|(_, &on)| on) {
            for i in ones(self.cov(base + k)) {
                left[i] += 1;
            }
        }
        let mut picked = Vec::new();
        while need.n > 0 {
            let Some(t) = ones(&need.on).filter(|&t| left[t] > 0).min_by_key(|&t| left[t]) else { break };
            let mut best: Option<(usize, f64)> = None;
            for k in (0..ok.len()).filter(|&k| ok[k] && self.covers(base + k, t)) {
                let mut w = 0.0;
                for (word, (a, b)) in self.cov(base + k).iter().zip(&need.on).enumerate() {
                    w += ones(&[a & b]).map(|i| 1.0 / left[word * 64 + i] as f64).sum::<f64>();
                }
                if best.is_none_or(|(_, v)| w > v) {
                    best = Some((k, w));
                }
            }
            let (best, _) = best.expect("还有位置盖得住");
            picked.push(base + best);
            self.take(need, base + best);
            for k in 0..ok.len() {
                if ok[k] && !self.f.apart(&self.spots[base + best], &self.spots[base + k]) {
                    ok[k] = false;
                    for i in ones(self.cov(base + k)) {
                        left[i] -= 1;
                    }
                }
            }
        }
        picked
    }
    fn pick(&mut self, how: How, cands: std::ops::Range<usize>, need: &mut Need, have: &[usize]) -> Vec<usize> {
        match how {
            How::Most => self.greedy(cands, need, have),
            How::Hardest => self.hardest(cands, need, have),
        }
    }
    /// 每个目标现在被几座覆盖
    fn count(&self, nodes: &[usize]) -> Vec<i32> {
        let mut cnt = vec![0; self.f.targets.len()];
        for &c in nodes {
            for i in ones(self.cov(c)) {
                cnt[i] += 1;
            }
        }
        cnt
    }
    /// 倒序删掉多余的：它覆盖的目标别的设施都覆盖了（fixed 的不删）
    fn drop_spare(&self, nodes: &mut Vec<usize>, fixed: &[usize], cnt: &mut [i32]) {
        for j in (0..nodes.len()).rev() {
            let c = nodes[j];
            if !fixed.contains(&c) && ones(self.cov(c)).all(|i| cnt[i] > 1) {
                for i in ones(self.cov(c)) {
                    cnt[i] -= 1;
                }
                nodes.remove(j);
            }
        }
    }
    /// 还有够不着的：能盖住它的空位都和已选的某一座挨得太近。把挨着的一两座换成这个空位（它们独占的目标都盖得住才换），换到换不动为止
    fn swap_in(&self, inner: usize, nodes: &mut Vec<usize>, fixed: &[usize], need: &mut Need) {
        let r2 = self.f.cover * self.f.cover;
        let nt = self.f.targets.len();
        let mut cnt = self.count(nodes);
        let mut held = vec![0i32; nt];
        let mut again = true;
        while again && need.n > 0 {
            again = false;
            for t in 0..nt {
                if need.on[t / 64] >> (t % 64) & 1 == 0 {
                    continue;
                }
                // 换进来的位置、挤掉哪几座、多盖几个
                let mut swap: Option<(usize, Vec<usize>, u32)> = None;
                for c in 0..inner {
                    let at = [self.spots[c].x, self.spots[c].y];
                    if self.f.d2(at, self.f.targets[t]) > r2 || nodes.contains(&c) {
                        continue;
                    }
                    let clash: Vec<usize> = nodes
                        .iter()
                        .copied()
                        .filter(|&n| !self.apart(n, c))
                        .collect();
                    if clash.is_empty()
                        || clash.len() > 2
                        || clash.iter().any(|n| fixed.contains(n))
                    {
                        continue;
                    }
                    for &n in &clash {
                        for i in ones(self.cov(n)) {
                            held[i] += 1;
                        }
                    }
                    let ok = clash.iter().all(|&n| {
                        ones(self.cov(n)).all(|i| cnt[i] != held[i] || self.covers(c, i))
                    });
                    for &n in &clash {
                        for i in ones(self.cov(n)) {
                            held[i] = 0;
                        }
                    }
                    if !ok {
                        continue;
                    }
                    let new = self.cov(c).iter().zip(&need.on);
                    let gain: u32 = new.map(|(a, b)| (a & b).count_ones()).sum();
                    if swap.as_ref().is_none_or(|(_, old, g)| {
                        gain > *g || (gain == *g && clash.len() < old.len())
                    }) {
                        swap = Some((c, clash, gain));
                    }
                }
                let Some((c, clash, _)) = swap else { continue };
                for n in clash {
                    for i in ones(self.cov(n)) {
                        cnt[i] -= 1;
                    }
                    nodes.retain(|&x| x != n);
                }
                for i in ones(self.cov(c)) {
                    cnt[i] += 1;
                }
                self.take(need, c);
                nodes.push(c);
                again = true;
            }
        }
    }
    /// 布局里的位置（头 inner 个，一列一列排着，同一列从下往上）：每一列从第几个开始，末尾多一个总数
    fn columns(&self, inner: usize, w: f64) -> Vec<usize> {
        let spots = &self.spots[..inner];
        (0..=w.max(0.0).ceil() as usize).map(|x| spots.partition_point(|s| s.x < x as f64)).collect()
    }
    /// 2 换 1：两座各自独占的目标，如果某个空位能全部覆盖，就换成那一座，做到换不动为止；最后再删一次多余的。
    /// 先看布局里的空位（头 inner 个，columns 是它们的分列），再看已经放在外沿的几座
    fn merge_pairs(&self, inner: usize, columns: &[usize], nodes: &mut Vec<usize>, fixed: &[usize]) {
        let outer: Vec<usize> = nodes.iter().copied().filter(|&n| self.spots[n].side.is_some()).collect();
        // 单看一维，一个位置最远够得着多远；多留 1 格，够不够得着以 cov 为准
        let far = self.f.k.map(|k| self.f.cover.abs() / k.abs() + 1.0);
        let mut cnt = self.count(nodes);
        let reach2 = (2.0 * self.f.cover) * (2.0 * self.f.cover);
        let mut only = vec![0u64; self.words];
        'again: loop {
            for a in 0..nodes.len() {
                for b in a + 1..nodes.len() {
                    let (na, nb) = (nodes[a], nodes[b]);
                    let at = |c: usize| [self.spots[c].x, self.spots[c].y];
                    if fixed.contains(&na)
                        || fixed.contains(&nb)
                        || self.f.d2(at(na), at(nb)) > reach2
                    {
                        continue;
                    }
                    // 只有这两座覆盖的
                    only.fill(0);
                    let (mut lo, mut hi) = ([f64::INFINITY; 2], [f64::NEG_INFINITY; 2]);
                    for c in [na, nb] {
                        for i in ones(self.cov(c)) {
                            let both = self.covers(na, i) as i32 + self.covers(nb, i) as i32;
                            if cnt[i] == both {
                                only[i / 64] |= 1 << (i % 64);
                                let t = self.f.targets[i];
                                lo = [lo[0].min(t[0]), lo[1].min(t[1])];
                                hi = [hi[0].max(t[0]), hi[1].max(t[1])];
                            }
                        }
                    }
                    let must = some(only.iter().copied());
                    let fit = |c: usize| {
                        c != na
                            && c != nb
                            && must.iter().all(|&(w, o)| o & !self.cov(c)[w] == 0)
                            && nodes
                                .iter()
                                .all(|&n| n == na || n == nb || self.apart(n, c))
                    };
                    // 最靠边的几个目标都够得着的位置只在这一小块里。没有独占的目标时哪里都行，从头看
                    let (from, to) = ([hi[0] - far[0], hi[1] - far[1]], [lo[0] + far[0], lo[1] + far[1]]);
                    let near = || {
                        let x = from[0].max(0.0) as usize..(to[0] + 1.0).clamp(0.0, (columns.len() - 1) as f64) as usize;
                        x.flat_map(|x| {
                            let at = columns[x];
                            let col = &self.spots[at..columns[x + 1]];
                            at + col.partition_point(|s| s.y < from[1])..at + col.partition_point(|s| s.y <= to[1])
                        })
                        .find(|&c| fit(c))
                    };
                    let sub = if must.is_empty() { (0..inner).find(|&c| fit(c)) } else { near() };
                    let Some(sub) = sub.or_else(|| outer.iter().copied().find(|&c| fit(c))) else {
                        continue;
                    };
                    for (c, d) in [(na, -1), (nb, -1), (sub, 1)] {
                        for i in ones(self.cov(c)) {
                            cnt[i] += d;
                        }
                    }
                    nodes.remove(b);
                    nodes[a] = sub;
                    continue 'again;
                }
            }
            break;
        }
        self.drop_spare(nodes, fixed, &mut cnt);
    }
}

/// 某一侧外沿那条地上能放的位置
fn band_spots(f: &Field, w: f64, h: f64, side: usize) -> Vec<Spot> {
    let r = (f.spec.size - 1.0) / 2.0;
    let k = 1.0 + r;
    let ext = k + r;
    let mut out = Vec::new();
    let along = if side < 2 { h } else { w };
    let mut v = r;
    while v < along - r {
        let (x, y) = match side {
            0 => (-k, v),
            1 => (w - 1.0 + k, v),
            2 => (v, -k),
            _ => (v, h - 1.0 + k),
        };
        if f.clear(x, y) {
            out.push(Spot {
                x,
                y,
                side: Some((side, ext)),
            });
        }
        v += 1.0;
    }
    out
}

fn kind_name(ty: PowerType) -> &'static str {
    match ty {
        PowerType::Tesla => PowerKind::Tesla.as_str(),
        PowerType::Substation => PowerKind::Substation.as_str(),
    }
}

/// 结果写成 JS 的样子
fn result(f: &Field, ty: PowerType, opt: &PowerOpts, nodes: Vec<Site>) -> Power {
    Power {
        options: PowerOptionsUsed {
            row_gaps: opt.row_gaps,
        },
        kind: kind_name(ty).to_string(),
        name: f.spec.name.to_string(),
        item_id: f.spec.item_id.0,
        model: f.spec.model as f64,
        size: f.spec.size,
        cover: f.cover,
        link: f.link,
        ew_scale: (f.k != [1.0, 1.0]).then_some(f.k),
        nodes,
        extend: Ext {
            left: 0.0,
            right: 0.0,
            bottom: 0.0,
            top: 0.0,
        },
        uncovered: 0.0,
        warnings: Vec::new(),
    }
}

/// placePower(L, type, opt)
pub fn place_power(graph: &Graph, l: &Layout, ty: PowerType, opt: &PowerOpts) -> Power {
    place_power_with(graph, l, None, ty, opt)
}

/// placePower({ ...L, stations }, type, opt)：stations 给了就当布局里只有这几座站（只看位置）。
/// 跨线图的一块先让开挨着线的几行，放不齐或者要往外加地时再照原样放一遍
pub fn place_power_with(
    graph: &Graph,
    l: &Layout,
    stations: Option<&[Site]>,
    ty: PowerType,
    opt: &PowerOpts,
) -> Power {
    let st = stations_of(l, stations);
    if ty == PowerType::Substation && opt.seam_clear {
        if let Some(Ew::Cross { south, .. }) = opt.ew {
            let h = l.height;
            let ok = |_: f64, y: f64| {
                if south {
                    y < h - SEAM_CLEAR[0]
                } else {
                    y >= SEAM_CLEAR[1]
                }
            };
            let p = place_best(graph, l, &st, ty, opt, Some(&ok));
            if whole(&p) {
                return p;
            }
        }
    }
    place_best(graph, l, &st, ty, opt, None)
}

/// 放一遍；跨线图的一块（又长又满）没放齐时，换「最难盖的先放」再放一遍，拣缺得少的
fn place_best(
    graph: &Graph,
    l: &Layout,
    st: &Stations,
    ty: PowerType,
    opt: &PowerOpts,
    allow: Option<&dyn Fn(f64, f64) -> bool>,
) -> Power {
    let p = place_nodes(graph, l, st, ty, opt, allow, How::Most, &[]);
    if p.uncovered == 0.0 || !matches!(opt.ew, Some(Ew::Cross { .. })) {
        return p;
    }
    let q = place_nodes(graph, l, st, ty, opt, allow, How::Hardest, &[]);
    if q.uncovered < p.uncovered { q } else { p }
}

/// 先选好的那一组有几座放不下了：还放得下的照放，缺的再补（跨线图的一块）
pub fn mend_placement(graph: &Graph, l: &Layout, ty: PowerType, nodes: &[Site], opt: &PowerOpts) -> Option<Power> {
    if !matches!(opt.ew, Some(Ew::Cross { .. })) {
        return None;
    }
    let st = stations_of(l, None);
    [How::Most, How::Hardest]
        .into_iter()
        .map(|how| place_nodes(graph, l, &st, ty, opt, None, how, nodes))
        .min_by(|a, b| a.uncovered.total_cmp(&b.uncovered))
}

/// 接站中途重新选塔位：设施中心只能放在 allow 说行的格，都够得着才给
pub fn place_power_in(
    graph: &Graph,
    l: &Layout,
    ty: PowerType,
    opt: &PowerOpts,
    allow: &dyn Fn(f64, f64) -> bool,
) -> Option<Power> {
    let p = place_best(graph, l, &stations_of(l, None), ty, opt, Some(allow));
    whole(&p).then_some(p)
}

/// 都够得着、没有要手动补的、不用往外加地
fn whole(p: &Power) -> bool {
    let e = &p.extend;
    p.uncovered == 0.0
        && p.warnings.is_empty()
        && e.left == 0.0
        && e.right == 0.0
        && e.bottom == 0.0
        && e.top == 0.0
}

/// placeNodes：allow 是布局里哪些格能放设施中心（不给都能）
fn place_nodes(
    graph: &Graph,
    l: &Layout,
    stations: &Stations,
    ty: PowerType,
    opt: &PowerOpts,
    allow: Option<&dyn Fn(f64, f64) -> bool>,
    how: How,
    seed: &[Site],
) -> Power {
    let f = Field::new(graph, l, stations, ty, opt, true);
    let (w, h) = (l.width, l.height);
    let r = (f.spec.size - 1.0) / 2.0;
    let nt = f.targets.len();
    let may = |x: f64, y: f64| allow.is_none_or(|a| a(x, y));
    let b0 = Frame {
        x0: 0.0,
        x1: w,
        y0: 0.0,
        y1: h,
    };
    let mut spots = Vec::new();
    let mut x = 0.0;
    while x < w {
        let mut y = 0.0;
        while y < h {
            if f.free_in(x, y, &b0) && may(x, y) {
                spots.push(Spot {
                    x,
                    y,
                    ..Default::default()
                });
            }
            y += 1.0;
        }
        x += 1.0;
    }
    let inner = spots.len();
    let mut p = Pick {
        f: &f,
        spots: Vec::new(),
        cov: Vec::new(),
        words: nt.div_ceil(64),
    };
    let steps = |n: f64| -> Vec<f64> { (0..n.max(0.0).ceil() as u32).map(f64::from).collect() };
    p.add(spots, &steps(w), &steps(h));
    let mut need = Need {
        on: vec![0; p.words],
        n: nt,
    };
    for i in 0..nt {
        need.on[i / 64] |= 1 << (i % 64);
    }
    // 搜索时在行里挪开工厂挖出来的配电站空位都放上、后面也不删；还没覆盖的再在所有空地里挑
    let mut nodes: Vec<usize> = Vec::new();
    for ph in &l.power_holes {
        if ph.shift <= 0.0 {
            continue;
        }
        let y = l.row_cy[ph.row as usize];
        let Some(c) = (0..inner).find(|&c| p.spots[c].x == ph.x && p.spots[c].y == y) else {
            continue;
        };
        if !nodes.iter().all(|&n| p.apart(n, c)) {
            continue;
        }
        p.take(&mut need, c);
        nodes.push(c);
    }
    let fixed = nodes.clone();
    // 先选好的那一组里还放得下的照放，只补缺的
    for s in seed {
        let Some(c) = (0..inner).find(|&c| p.spots[c].x == s.x && p.spots[c].y == s.y) else { continue };
        if nodes.iter().all(|&n| p.apart(n, c)) {
            p.take(&mut need, c);
            nodes.push(c);
        }
    }
    let got = p.pick(how, 0..inner, &mut need, &nodes);
    nodes.extend(got);
    if need.n > 0 {
        // 布局里够不着的，用估算挑出的那几条边的外沿
        let mut occ = Grid::new(w, h);
        let targets = mark(graph, l, stations, f.spec.item_id, opt, &mut occ);
        let plan = bands_of(
            &mut PowerScratch::default(),
            ty,
            [w, h],
            opt,
            occ,
            targets.len(),
            |i| targets[i],
            |i| Lonely {
                x: targets[i][0],
                y: targets[i][1],
                what: String::new(),
                bid: None,
            },
        );
        let e = plan.ext;
        let on = [e.left, e.right, e.bottom, e.top].map(|v| v != 0.0);
        let add = |p: &mut Pick, need: &mut Need, nodes: &mut Vec<usize>, want: [bool; 4]| {
            let at = p.spots.len();
            for (sd, _) in want.iter().enumerate().filter(|(_, &on)| on) {
                let spots = band_spots(&f, w, h, sd);
                let mut xs: Vec<f64> = spots.iter().map(|s| s.x).collect();
                let mut ys: Vec<f64> = spots.iter().map(|s| s.y).collect();
                xs.dedup();
                ys.dedup();
                p.add(spots, &xs, &ys);
            }
            let got = p.pick(how, at..p.spots.len(), need, nodes);
            nodes.extend(got);
        };
        add(&mut p, &mut need, &mut nodes, on);
        // 估算挑的边上没有空位时再试别的边；限宽 / 限长时不往那个方向加地
        if need.n > 0 {
            let band = 1.0 + r + r;
            let fits = |lim: Option<f64>, v: f64| lim.is_none_or(|m| m == 0.0 || v + band <= m);
            let (fw, fh) = (fits(opt.max_width, w), fits(opt.max_height, h));
            let rest = [!on[0] && fw, !on[1] && fw, !on[2] && fh, !on[3] && fh];
            add(&mut p, &mut need, &mut nodes, rest);
        }
    }
    if need.n > 0 {
        p.swap_in(inner, &mut nodes, &fixed, &mut need);
    }
    let mut cnt = p.count(&nodes);
    p.drop_spare(&mut nodes, &fixed, &mut cnt);
    p.merge_pairs(inner, &p.columns(inner, w), &mut nodes, &fixed);
    let mut ext = [0.0f64; 4];
    for &n in &nodes {
        if let Some((sd, e)) = p.spots[n].side {
            ext[sd] = ext[sd].max(e);
        }
    }
    let mut at: Vec<Spot> = nodes.iter().map(|&n| p.spots[n]).collect();
    let mut out = result(&f, ty, opt, Vec::new());
    out.extend = Ext {
        left: ext[0],
        right: ext[1],
        bottom: ext[2],
        top: ext[3],
    };
    let b1 = Frame {
        x0: -ext[0],
        x1: w + ext[1],
        y0: -ext[2],
        y1: h + ext[3],
    };
    if !connect(&f, &mut at, &b1, &may) {
        out.warnings.push(format!(
            "{}分成了互不相连的几群，找不到放中继的空地，贴好后请手动补一座",
            f.spec.name
        ));
    }
    if need.n > 0 {
        out.warnings.push(format!(
            "有 {} 个工厂/分拣器不在{}范围内",
            need.n, f.spec.name
        ));
    }
    out.uncovered = need.n as f64;
    out.nodes = at.iter().map(|s| Site { x: s.x, y: s.y }).collect();
    out
}

/// 连通：超出连接距离的几群之间补中继（最多 20 座），找不到放中继的空地时返回 false
fn connect(f: &Field, nodes: &mut Vec<Spot>, b: &Frame, may: &dyn Fn(f64, f64) -> bool) -> bool {
    let l2 = f.link * f.link;
    let at = |s: &Spot| [s.x, s.y];
    for _ in 0..20 {
        // 和第一座连着的
        let mut on = vec![false; nodes.len()];
        let mut st = Vec::new();
        if !nodes.is_empty() {
            on[0] = true;
            st.push(0);
        }
        while let Some(a) = st.pop() {
            for c in 0..nodes.len() {
                if !on[c] && f.d2(at(&nodes[a]), at(&nodes[c])) <= l2 {
                    on[c] = true;
                    st.push(c);
                }
            }
        }
        if on.iter().all(|&x| x) {
            return true;
        }
        let mut pair: Option<(usize, usize, f64)> = None;
        for a in (0..nodes.len()).filter(|&a| on[a]) {
            for c in (0..nodes.len()).filter(|&c| !on[c]) {
                let d = f.d2(at(&nodes[a]), at(&nodes[c]));
                if pair.is_none_or(|(_, _, m)| d < m) {
                    pair = Some((a, c, d));
                }
            }
        }
        let (a, c, _) = pair.expect("有两群");
        let mut relay: Option<(f64, f64, f64)> = None;
        let mut x = b.x0;
        while x < b.x1 {
            let mut y = b.y0;
            while y < b.y1 {
                let m = f.d2([x, y], at(&nodes[a])).max(f.d2([x, y], at(&nodes[c])));
                // 先看远近（便宜），再看放不放得下
                if m <= l2 && relay.is_none_or(|(_, _, best)| m < best) && may(x, y) {
                    let s = Spot {
                        x,
                        y,
                        ..Default::default()
                    };
                    if f.free_in(x, y, b) && nodes.iter().all(|n| f.apart(n, &s)) {
                        relay = Some((x, y, m));
                    }
                }
                y += 1.0;
            }
            x += 1.0;
        }
        let Some((x, y, _)) = relay else {
            return false;
        };
        nodes.push(Spot {
            x,
            y,
            ..Default::default()
        });
    }
    true
}

/// fitPlacement(L, type, nodes, opt)：给定的一组设施位在现在的布局上还能不能原样用，不能是 None
pub fn fit_placement(
    graph: &Graph,
    l: &Layout,
    ty: PowerType,
    nodes: &[Site],
    opt: &PowerOpts,
) -> Option<Power> {
    if nodes.is_empty() {
        return None;
    }
    let st = stations_of(l, None);
    let f = Field::new(graph, l, &st, ty, opt, false);
    let frame = Frame {
        x0: 0.0,
        x1: l.width,
        y0: 0.0,
        y1: l.height,
    };
    let at: Vec<Spot> = nodes
        .iter()
        .map(|n| Spot {
            x: n.x,
            y: n.y,
            ..Default::default()
        })
        .collect();
    if !at.iter().all(|s| f.free_in(s.x, s.y, &frame)) {
        return None;
    }
    for (i, a) in at.iter().enumerate() {
        if !at[i + 1..].iter().all(|b| f.apart(a, b)) {
            return None;
        }
    }
    let r2 = f.cover * f.cover;
    if !f
        .targets
        .iter()
        .all(|&t| nodes.iter().any(|n| f.d2([n.x, n.y], t) <= r2))
    {
        return None;
    }
    let l2 = f.link * f.link;
    let mut on = vec![false; nodes.len()];
    on[0] = true;
    let mut todo = vec![0];
    while let Some(a) = todo.pop() {
        for b in 0..nodes.len() {
            if !on[b] && f.d2([nodes[a].x, nodes[a].y], [nodes[b].x, nodes[b].y]) <= l2 {
                on[b] = true;
                todo.push(b);
            }
        }
    }
    on.iter()
        .all(|&x| x)
        .then(|| result(&f, ty, opt, nodes.to_vec()))
}

/// 先替供电选好的那一组够不够得着 (x, y)；没选好的都算够得着
pub fn held_near<'a>(l: &'a Layout, opt: &PowerOpts) -> impl Fn(f64, f64) -> bool + 'a {
    let held = l.power_reserve.as_ref().map(|r| {
        let ty = if r.item_id == Some(SUBSTATION.0) { PowerType::Substation } else { PowerType::Tesla };
        (r, power_reach(ty, &opt.reach).cover, power_scale(ty, l.width, l.height, opt, true))
    });
    move |x, y| {
        held.as_ref().is_none_or(|(r, cover, [kx, ky])| {
            r.nodes.iter().any(|n| {
                let (dx, dy) = (kx * (n.x - x), ky * (n.y - y));
                dx * dx + dy * dy <= cover * cover
            })
        })
    }
}

/// 放好的供电够不着哪几处（布局坐标）
pub fn far_from(graph: &Graph, l: &Layout, ty: PowerType, opt: &PowerOpts) -> Vec<[f64; 2]> {
    let Some(p) = &l.power else { return Vec::new() };
    let f = Field::new(graph, l, &stations_of(l, None), ty, opt, false);
    let r2 = f.cover * f.cover;
    let near = |t: [f64; 2]| p.nodes.iter().any(|n| f.d2([n.x, n.y], t) <= r2);
    f.targets.iter().copied().filter(|&t| !near(t)).collect()
}

/// addPower(L, type, opt, P)：放好供电，外沿加的地计进布局尺寸。p 是已经选好的
pub fn add_power(graph: &Graph, l: &mut Layout, ty: PowerType, opt: &PowerOpts, p: Option<Power>) {
    let p = p.unwrap_or_else(|| place_power(graph, l, ty, opt));
    let e = &p.extend;
    l.origin = Some(Site {
        x: e.left,
        y: e.bottom,
    });
    l.width += e.left + e.right;
    l.height += e.bottom + e.top;
    l.area = l.width * l.height;
    l.power = Some(p);
}
