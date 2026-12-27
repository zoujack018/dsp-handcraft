//! 空间利用率（src/metrics/space.js 的 spaceStats、src/metrics/delivered.js 的 deliveredStats）。
use super::cells::{k2, HashMap, HashSet};
use crate::power::slot_point;
use data::rules::geometry::{collider_box, in_box};
use data::{power_cells, ItemId};
use model::layout::{Cell, Layout, Side, Space};
use model::Graph;

/// spaceStats(L)：地面上被任何建筑占用的格子 ÷ 总面积
pub fn space_stats(graph: &Graph, l: &Layout) -> Space {
    let mut ground: HashSet<i64> = HashSet::default();
    let mut factory_cells = 0.0;
    for p in l.pos.values() {
        let g = graph.group(p.g);
        let cy = l.row_cy[p.row as usize];
        factory_cells += p.n * jsmath::min(g.body_width, g.pitch) * g.body_height;
        let hw = (g.body_width - 1.0) / 2.0;
        for &cx in &p.centers {
            let mut x = cx - hw;
            while x <= cx + hw {
                let mut y = cy - g.body_below;
                while y <= cy + g.body_above {
                    ground.insert(k2(x, y));
                    y += 1.0;
                }
                x += 1.0;
            }
        }
    }
    let mut belt = |cells: &[Cell]| {
        for c in cells {
            if c[2] == 0.0 {
                ground.insert(k2(c[0], c[1]));
            }
        }
    };
    for ch in &l.chains {
        let t = l.chain_tiles(ch);
        belt(&t.main);
        for e in &t.extra {
            belt(e);
        }
    }
    for w in l.warper_links.iter().flatten() {
        belt(&w.cells);
    }
    for pl in l.pro_lines.iter().flatten() {
        belt(&pl.cells);
    }
    for s in &l.sorter_list {
        let Some(seg) = s.seg_id.map(|i| &l.segments[i as usize]) else {
            continue;
        };
        let p = &l.pos[&s.bid];
        let g = graph.group(p.g);
        let cy = l.row_cy[p.row as usize];
        let edge = match s.side {
            Side::Bottom => cy - g.edge_below,
            Side::Top => cy + g.edge_above,
        };
        let mut y = edge.min(seg.y);
        while y <= edge.max(seg.y) {
            ground.insert(k2(s.col, y));
            y += 1.0;
        }
    }
    for st in &l.stations {
        for dx in -3..=3 {
            for dy in -3..=3 {
                ground.insert(k2(st.x + dx as f64, st.y + dy as f64));
            }
        }
    }
    if let Some(pw) = &l.power {
        for n in &pw.nodes {
            for c in power_cells(ItemId(pw.item_id), n.x, n.y).iter() {
                ground.insert(k2(c[0], c[1]));
            }
        }
    }
    let area = l.width * l.height;
    let used = ground.len() as f64;
    Space {
        edge_cost: None,
        space: used / area,
        ex_belt: None,
        factory: factory_cells / area,
        rows: l.fill,
        used_cells: used,
        factory_cells,
        area,
    }
}

/// footprint(id)：工厂碰撞体盖住哪几格（相对中心，朝北）
fn footprint(id: u32) -> Vec<[f64; 2]> {
    let b = collider_box(ItemId(id), 0.0, 0.0, 0.0).expect("能排的工厂都有碰撞体");
    let mut cells = Vec::new();
    let mut y = (b.y - b.h / 2.0).floor();
    while y <= b.y + b.h / 2.0 {
        let mut x = (b.x - b.w / 2.0).floor();
        while x <= b.x + b.w / 2.0 {
            if in_box(&b, x, y) {
                cells.push([x, y]);
            }
            x += 1.0;
        }
        y += 1.0;
    }
    cells
}

/// 已经数过的格：框里的用位图，框外的（机身凸出去的）另记
struct Marks {
    w: f64,
    h: f64,
    ox: f64,
    oy: f64,
    ground: Vec<bool>,
    outside: HashSet<i64>,
    used: f64,
    belts: f64,
}

impl Marks {
    fn mark(&mut self, x: f64, y: f64, belt: bool) {
        let (x, y) = (x + self.ox, y + self.oy);
        let new = if x < 0.0 || x >= self.w || y < 0.0 || y >= self.h {
            self.outside.insert(k2(x, y))
        } else {
            !std::mem::replace(&mut self.ground[(y * self.w + x) as usize], true)
        };
        if new {
            self.used += 1.0;
            if belt {
                self.belts += 1.0;
            }
        }
    }
    fn line(&mut self, cells: &[Cell]) {
        for c in cells {
            if c[2] < 0.5 {
                self.mark(c[0], c[1], true);
            }
        }
    }
}

/// deliveredStats(L, before)：出入口已经伸到图外的那份布局，按出图坐标数地面格。before 是没伸的那份
pub fn delivered_stats(graph: &Graph, l: &Layout, before: &Layout) -> Space {
    let area = l.width * l.height;
    let mut m = Marks {
        w: l.width,
        h: l.height,
        ox: l.origin.as_ref().map_or(0.0, |o| o.x),
        oy: l.origin.as_ref().map_or(0.0, |o| o.y),
        ground: vec![false; area as usize],
        outside: HashSet::default(),
        used: 0.0,
        belts: 0.0,
    };
    for ch in &l.chains {
        let t = l.chain_tiles(ch);
        m.line(&t.main);
        for e in &t.extra {
            m.line(e);
        }
    }
    for w in l.warper_links.iter().flatten() {
        m.line(&w.cells);
    }
    for pl in l.pro_lines.iter().flatten() {
        m.line(&pl.cells);
    }
    let mut shapes: HashMap<u32, Vec<[f64; 2]>> = HashMap::default();
    let mut factory_cells = 0.0;
    for p in l.pos.values() {
        let g = graph.group(p.g);
        let cy = l.row_cy[p.row as usize];
        let shape = shapes
            .entry(g.factory_id)
            .or_insert_with(|| footprint(g.factory_id));
        for &cx in &p.centers {
            for [dx, dy] in shape.iter() {
                m.mark(cx + dx, cy + dy, false);
            }
        }
        factory_cells += p.n * jsmath::min(g.body_width, g.pitch) * g.body_height;
    }
    for s in &l.sorter_list {
        let Some(seg) = s.seg_id.map(|i| &l.segments[i as usize]) else {
            continue;
        };
        let p = &l.pos[&s.bid];
        let (dx, dy) = slot_point(graph.group(p.g), s.side, s.col - s.cx);
        let x = jsmath::round(s.cx + dx);
        let a = jsmath::round(l.row_cy[p.row as usize] + dy);
        let mut y = a.min(seg.y);
        while y <= a.max(seg.y) {
            m.mark(x, y, false);
            y += 1.0;
        }
    }
    for gap in l.lab_gaps.iter().flatten() {
        for t in &gap.taps {
            let p = &l.pos[&t.bid];
            let g = graph.group(p.g);
            let [dx, dy] = *g
                .slot_pos
                .as_ref()
                .and_then(|s| s.get(&t.slot.to_string()))
                .expect("夹带的研究站有槽位");
            let a = jsmath::round(t.cx + dx);
            let reach = g.gap_reach.unwrap_or((gap.x - t.cx).abs());
            let b = jsmath::round(t.cx + jsmath::sign(gap.x - t.cx) * reach);
            let y = jsmath::round(l.row_cy[p.row as usize] + dy);
            let mut x = a.min(b);
            while x <= a.max(b) {
                m.mark(x, y, false);
                x += 1.0;
            }
        }
    }
    for s in &l.stations {
        for y in -3..=3 {
            for x in -3..=3 {
                m.mark(s.x + x as f64, s.y + y as f64, false);
            }
        }
    }
    if let Some(pw) = &l.power {
        for n in &pw.nodes {
            for c in power_cells(ItemId(pw.item_id), n.x, n.y).iter() {
                m.mark(c[0], c[1], false);
            }
        }
    }
    Space {
        edge_cost: Some(area - before.area + l.belts - before.belts),
        space: m.used / area,
        ex_belt: Some((m.used - m.belts) / area),
        factory: factory_cells / area,
        rows: l.fill,
        used_cells: m.used,
        factory_cells,
        area,
    }
}
