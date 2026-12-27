//! src/plan/index.js 里收尾用的几个小步骤：段两头裁掉没用的格（trimSegmentEnds）、数原地升降（liftsLeft）、
//! 普通物流的出入口伸到图外（extendPorts）。
use super::cells::{k2, HashMap, HashSet};
use super::coords::crop_to_content;
use data::power_cells;
use data::rules::belts::slopes_cross;
use data::ItemId;
use model::layout::{Cell, Ext, Layout, LegKind, Part, Site};
use model::Graph;

/// trimSegmentEnds(L)：段两头超出首尾分拣器、又没有东西接着的格子裁掉，返回裁了几格
pub fn trim_segment_ends(graph: &Graph, l: &mut Layout) -> usize {
    if l.sorter_list.is_empty() {
        return 0;
    }
    let mut cols: HashMap<u32, (f64, f64)> = HashMap::default();
    for s in &l.sorter_list {
        let Some(id) = s.seg_id else { continue };
        let c = cols.entry(id).or_insert((s.col, s.col));
        c.0 = c.0.min(s.col);
        c.1 = c.1.max(s.col);
    }
    // 腿接着的段端（段号、列）、出入口所在格
    let mut used: HashSet<(u32, i64)> = HashSet::default();
    let at = |x: f64| k2(x, 0.0);
    for leg in &l.legs {
        for (seg, entry) in [(leg.to(), true), (leg.from(), false)] {
            let Some(i) = seg.filter(|&i| i >= 0 && (i as usize) < l.segments.len()) else {
                continue;
            };
            let s = &l.segments[i as usize];
            if let Some(x) = if entry { s.entry_x } else { s.exit_x } {
                used.insert((i as u32, at(x)));
            }
        }
    }
    let ports: HashSet<i64> = l.ports.iter().map(|p| k2(p.x, p.y)).collect();
    let mut cut = 0;
    let mut edge = false;
    let width = l.width;
    for s in &mut l.segments {
        let Some(&(lo, hi)) = cols.get(&s.id) else {
            continue;
        };
        if s.spray_gap.is_some() || s.split.is_some() {
            continue;
        }
        let free = |x: f64, y: f64| !used.contains(&(s.id, at(x))) && !ports.contains(&k2(x, y));
        loop {
            let mut moved = false;
            if s.a < lo && free(s.a, s.y) {
                edge |= s.a == 0.0;
                for e in [&mut s.entry_x, &mut s.exit_x] {
                    if *e == Some(s.a) {
                        *e = Some(s.a + 1.0);
                    }
                }
                s.a += 1.0;
                cut += 1;
                moved = true;
            }
            if s.b > hi && free(s.b, s.y) {
                edge |= s.b == width - 1.0;
                for e in [&mut s.entry_x, &mut s.exit_x] {
                    if *e == Some(s.b) {
                        *e = Some(s.b - 1.0);
                    }
                }
                s.b -= 1.0;
                cut += 1;
                moved = true;
            }
            if !moved {
                break;
            }
        }
    }
    if cut > 0 {
        if edge {
            crop_to_content(graph, l);
        } else {
            l.belts -= cut as f64;
        }
    }
    cut
}

/// liftsLeft(L)：整张图的带子里有几处原地竖直升降
pub fn lifts_left(l: &Layout) -> usize {
    let scan = |t: &[Cell]| {
        t.windows(2)
            .filter(|w| w[0][0] == w[1][0] && w[0][1] == w[1][1] && w[0][2] != w[1][2])
            .count()
    };
    let mut n = 0;
    for ch in &l.chains {
        let t = l.chain_tiles(ch);
        n += scan(&t.main) + t.extra.iter().map(|e| scan(e)).sum::<usize>();
    }
    n + l
        .pro_lines
        .iter()
        .flatten()
        .map(|p| scan(&p.cells))
        .sum::<usize>()
}

/// 带子是谁的：第几条物品带，或者第几条增产剂带
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Own {
    Chain(usize),
    Pro(usize),
}

#[derive(Default)]
struct GridCell {
    x: f64,
    y: f64,
    /// 有带子以外的东西
    solid: bool,
    belts: Vec<(f64, Own)>,
    lifts: Vec<(f64, f64)>,
}

/// 图上每格有什么，和同一条边上的坡（两头各多高，小格那头在前）
#[derive(Default)]
struct Map {
    cells: HashMap<i64, GridCell>,
    edges: HashMap<(i64, i64), Vec<(f64, f64)>>,
}

/// 一条边的键（小格在前）和要不要对调
fn edge_key(a: &Cell, b: &Cell) -> ((i64, i64), bool) {
    let (ka, kb) = (k2(a[0], a[1]), k2(b[0], b[1]));
    if a[0] < b[0] || (a[0] == b[0] && a[1] < b[1]) {
        ((ka, kb), false)
    } else {
        ((kb, ka), true)
    }
}

impl Map {
    fn at(&mut self, x: f64, y: f64) -> &mut GridCell {
        self.cells.entry(k2(x, y)).or_insert_with(|| GridCell {
            x,
            y,
            ..Default::default()
        })
    }
    fn solid(&mut self, x: f64, y: f64) {
        self.at(x, y).solid = true;
    }
    fn seq(&mut self, tiles: &[Cell], own: Own) {
        for (i, t) in tiles.iter().enumerate() {
            let [x, y, z] = *t;
            self.at(x, y).belts.push((z, own));
            let Some(n) = tiles.get(i + 1) else { continue };
            if n[0] == x && n[1] == y {
                self.at(x, y).lifts.push((z.min(n[2]), z.max(n[2])));
            } else if (z > 0.0 || n[2] > 0.0) && (z < 0.5 || n[2] < 0.5) {
                // 新接的每条边都在 0…0.5 层之间，别的边不可能和它对调，不记
                let (k, flip) = edge_key(t, n);
                self.edges
                    .entry(k)
                    .or_default()
                    .push(if flip { (n[2], z) } else { (z, n[2]) });
            }
        }
    }
}

/// extendPorts 的返回：接了几节、几个口接不出去、伸出去以后的宽长
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Extended {
    pub added: usize,
    pub failed: usize,
    pub width: f64,
    pub height: f64,
}

/// 要管的口
struct Out {
    /// 第几个口、它的格
    pi: usize,
    x: f64,
    y: f64,
    input: bool,
    /// 接第几段高架，或者是第几条增产剂带
    leg: Option<usize>,
    own: Own,
    /// 自己那条带从口那一格往哪走
    bx: f64,
    by: f64,
}

/// extendPorts(L, { apply })：图边出入口一律通到图外、比别的东西多出一格。apply 时改 l
pub fn extend_ports(graph: &Graph, l: &mut Layout, apply: bool) -> Extended {
    let none = Extended {
        added: 0,
        failed: 0,
        width: l.width,
        height: l.height,
    };
    if l.ports.is_empty() {
        return none;
    }
    let mut map = Map::default();
    let mut chain_of_leg: HashMap<u32, usize> = HashMap::default();
    let mut mains: Vec<Vec<Cell>> = Vec::with_capacity(l.chains.len());
    for (i, ch) in l.chains.iter().enumerate() {
        for q in &ch.parts {
            if let Part::Leg(k) = q {
                chain_of_leg.insert(*k, i);
            }
        }
        let t = l.chain_tiles(ch);
        map.seq(&t.main, Own::Chain(i));
        for e in &t.extra {
            map.seq(e, Own::Chain(i));
        }
        mains.push(t.main);
    }
    for (i, pl) in l.pro_lines.iter().flatten().enumerate() {
        map.seq(&pl.cells, Own::Pro(i));
    }
    for p in l.pos.values() {
        let g = graph.group(p.g);
        let cy = l.row_cy[p.row as usize];
        let hw = (g.body_width - 1.0) / 2.0;
        for &cx in &p.centers {
            let mut x = cx - hw;
            while x <= cx + hw {
                let mut y = cy - g.body_below;
                while y <= cy + g.body_above {
                    map.solid(x, y);
                    y += 1.0;
                }
                x += 1.0;
            }
        }
    }
    for s in &l.sorter_list {
        let Some(seg) = s.seg_id.map(|i| &l.segments[i as usize]) else {
            continue;
        };
        // 从带子那格往工厂那头
        let sg = if l.row_cy[l.pos[&s.bid].row as usize] > seg.y {
            1.0
        } else {
            -1.0
        };
        let mut k = 0.0;
        while k <= s.length {
            map.solid(s.col, seg.y + sg * k);
            k += 1.0;
        }
    }
    for g in l.lab_gaps.iter().flatten() {
        for t in &g.taps {
            let mut x = t.cx.min(g.x);
            while x <= t.cx.max(g.x) {
                map.solid(x, t.y);
                x += 1.0;
            }
        }
    }
    if let Some(pw) = &l.power {
        for n in &pw.nodes {
            for c in power_cells(ItemId(pw.item_id), n.x, n.y).iter() {
                map.solid(c[0], c[1]);
            }
        }
    }
    // 集装机的碰撞体顺着带子伸出前后各一格，喷涂机压着它那格和前后各一格
    for p in l.pilers.iter().flatten() {
        for k in [-1.0, 0.0, 1.0] {
            map.solid(p.x + k * p.dx, p.y + k * p.dy);
        }
    }
    for c in l.coaters.iter().flatten() {
        for k in [-1.0, 0.0, 1.0] {
            map.solid(
                c.x + k * jsmath::sign(c.x - c.ix),
                c.y + k * jsmath::sign(c.y - c.iy),
            );
        }
    }
    let mut ports: Vec<Out> = Vec::new();
    for (pi, port) in l.ports.iter().enumerate() {
        if port.station.is_some() {
            continue;
        }
        let (tiles, own, input, leg): (&[Cell], Own, bool, Option<usize>) =
            if let Some(li) = port.leg {
                let Some(leg) = l.legs.get(li as usize) else {
                    continue;
                };
                if matches!(leg.kind, LegKind::Link(_)) || leg.stub().is_some() {
                    continue;
                }
                let Some(&ci) = chain_of_leg.get(&li) else {
                    continue;
                };
                (
                    &mains[ci],
                    Own::Chain(ci),
                    matches!(leg.kind, LegKind::In(_)),
                    Some(li as usize),
                )
            } else if port.spray == Some(true) {
                let list = l.pro_lines.as_deref().unwrap_or(&[]);
                let Some(li) = list.iter().position(|pl| {
                    pl.station.is_none()
                        && pl
                            .cells
                            .first()
                            .is_some_and(|c| c[0] == port.x && c[1] == port.y)
                }) else {
                    continue;
                };
                (&list[li].cells, Own::Pro(li), true, None)
            } else {
                continue;
            };
        let nth = |i: usize| {
            if input {
                tiles.get(i)
            } else {
                tiles.len().checked_sub(i + 1).map(|j| &tiles[j])
            }
        };
        let Some(end) = nth(0).copied() else { continue };
        if end != [port.x, port.y, 0.0] {
            continue;
        }
        let Some(next) = (0..tiles.len())
            .filter_map(nth)
            .find(|t| t[0] != end[0] || t[1] != end[1])
        else {
            continue;
        };
        ports.push(Out {
            pi,
            x: port.x,
            y: port.y,
            input,
            leg,
            own,
            bx: next[0] - end[0],
            by: next[1] - end[1],
        });
    }
    if ports.is_empty() {
        return none;
    }
    // 别的东西在四个方向上最远到哪：口那一格里口自己那条带的几节不算
    let mine: HashMap<i64, Own> = ports.iter().map(|q| (k2(q.x, q.y), q.own)).collect();
    let (mut left, mut right) = (f64::NEG_INFINITY, f64::NEG_INFINITY);
    let (mut up, mut down) = (f64::NEG_INFINITY, f64::NEG_INFINITY);
    for (k, c) in &map.cells {
        if !c.solid {
            let skip = mine.get(k);
            if c.belts.iter().all(|(_, o)| Some(o) == skip) {
                continue;
            }
        }
        left = left.max(-c.x);
        right = right.max(c.x);
        down = down.max(-c.y);
        up = up.max(c.y);
    }
    let far = |dx: f64, dy: f64| {
        if dx == -1.0 && dy == 0.0 {
            left
        } else if dx == 1.0 && dy == 0.0 {
            right
        } else if dy == -1.0 && dx == 0.0 {
            down
        } else if dy == 1.0 && dx == 0.0 {
            up
        } else {
            f64::NEG_INFINITY
        }
    };
    // 还差几格
    let gap = |q: &Out, dx: f64, dy: f64| far(dx, dy) + 1.0 - (q.x * dx + q.y * dy);
    let (mut added, mut air, mut failed) = (0usize, 0usize, 0usize);
    let (ox, oy) = l.origin.as_ref().map_or((0.0, 0.0), |o| (o.x, o.y));
    let (bx0, by0) = (-ox, -oy);
    let (bx1, by1) = (bx0 + l.width - 1.0, by0 + l.height - 1.0);
    let (mut x0, mut y0, mut x1, mut y1) = (bx0, by0, bx1, by1);
    // 每个口接的格和它最外那格，apply 时照着改
    let mut grown: Vec<(usize, Vec<Cell>)> = Vec::new();
    for (qi, q) in ports.iter().enumerate() {
        // 已经在某个方向（自己那条带的方向不算）上多出一格的不用接
        if [(1.0, 0.0), (-1.0, 0.0), (0.0, 1.0), (0.0, -1.0)]
            .iter()
            .any(|&(dx, dy)| !(dx == q.bx && dy == q.by) && gap(q, dx, dy) <= 0.0)
        {
            continue;
        }
        // 往哪伸：横着离开口的顺着往外；竖着离开的往口在的那一边
        let (dx, dy) = if q.by != 0.0 && q.leg.is_some() {
            (if q.x - bx0 <= bx1 - q.x { -1.0 } else { 1.0 }, 0.0)
        } else {
            (-q.bx, -q.by)
        };
        let need = gap(q, dx, dy);
        if need <= 0.0 {
            continue;
        }
        let mut cells: Vec<Cell> = vec![[q.x, q.y, 0.0]];
        let mut ok = true;
        let mut k = 1.0;
        while k <= need && ok {
            let (x, y) = (q.x + k * dx, q.y + k * dy);
            // 挑地面，地面有别的带子就半层
            let z = match map.cells.get(&k2(x, y)) {
                None => Some(0.0),
                Some(c) if c.solid => None,
                Some(c) => [0.0, 0.5].into_iter().find(|&h| {
                    c.belts.iter().all(|&(bz, _)| (bz - h).abs() >= 0.26)
                        && c.lifts
                            .iter()
                            .all(|&(lo, hi)| !(lo < h - 1e-9 && hi > h + 1e-9))
                }),
            };
            match z {
                Some(z) if k != need || z == 0.0 => {
                    let prev = *cells.last().expect("有口那一格");
                    let (ek, flip) = edge_key(&prev, &[x, y, z]);
                    let (a0, a1) = if flip { (z, prev[2]) } else { (prev[2], z) };
                    ok = !map
                        .edges
                        .get(&ek)
                        .is_some_and(|es| es.iter().any(|&(c0, c1)| slopes_cross(a0, a1, c0, c1)));
                    cells.push([x, y, z]);
                }
                _ => ok = false,
            }
            k += 1.0;
        }
        if !ok {
            failed += 1;
            continue;
        }
        for w in cells.windows(2) {
            map.seq(w, q.own);
        }
        cells.remove(0);
        let tip = *cells.last().expect("至少接一节");
        added += cells.len();
        air += cells.iter().filter(|c| c[2] > 0.0).count();
        x0 = x0.min(tip[0]);
        x1 = x1.max(tip[0]);
        y0 = y0.min(tip[1]);
        y1 = y1.max(tip[1]);
        grown.push((qi, cells));
    }
    let res = Extended {
        added,
        failed,
        width: x1 - x0 + 1.0,
        height: y1 - y0 + 1.0,
    };
    if !apply || added == 0 {
        return res;
    }
    for (qi, cells) in grown {
        let q = &ports[qi];
        let tip = *cells.last().expect("至少接一节");
        let port = &mut l.ports[q.pi];
        port.x = tip[0];
        port.y = tip[1];
        match (q.leg, q.own) {
            (Some(li), _) => match &mut l.legs[li].kind {
                LegKind::In(k) if q.input => {
                    let mut pre: Vec<Cell> = cells.into_iter().rev().collect();
                    pre.extend(k.pre.take().unwrap_or_default());
                    k.pre = Some(pre);
                }
                LegKind::Out(k) => k.post.get_or_insert_default().extend(cells),
                _ => unreachable!("口接的不是段到段的高架"),
            },
            (None, Own::Pro(li)) => {
                let pl = &mut l.pro_lines.as_mut().expect("有增产剂带")[li];
                pl.cells.splice(0..0, cells.into_iter().rev());
                pl.edge = Some([tip[0], tip[1]]);
            }
            (None, Own::Chain(_)) => unreachable!("物品带的口都接着高架"),
        }
    }
    l.belts += added as f64;
    l.air_belts += air as f64;
    // 伸到图外的：图往那边变宽、变长（ports_out 记四边各加了几格，左边、下边的也计进 origin）
    let g = Ext {
        left: bx0 - x0,
        right: x1 - bx1,
        bottom: by0 - y0,
        top: y1 - by1,
    };
    if [g.left, g.right, g.bottom, g.top].iter().any(|&v| v != 0.0) {
        l.origin = Some(Site { x: -x0, y: -y0 });
        l.width = res.width;
        l.height = res.height;
        l.area = l.width * l.height;
        let o = l.ports_out.take().unwrap_or(Ext {
            left: 0.0,
            right: 0.0,
            bottom: 0.0,
            top: 0.0,
        });
        l.ports_out = Some(Ext {
            left: o.left + g.left,
            right: o.right + g.right,
            bottom: o.bottom + g.bottom,
            top: o.top + g.top,
        });
    }
    res
}
