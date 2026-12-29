//! 布局平移（src/plan/coordinates.js）和裁到内容（stations.js 的 cropToContent）。坐标只在这里改写。
use model::layout::{Cell, Layout, LegKind};
use model::Graph;

fn shift(cells: &mut [Cell], dx: f64, dy: f64) {
    for p in cells {
        p[0] += dx;
        p[1] += dy;
    }
}

fn add(x: &mut Option<f64>, d: f64) {
    if let Some(x) = x {
        *x += d;
    }
}

/// translateLayout(L, dx, dy)。同 JS：高架的影子格（shadow）、出口往外接的几节（post，挑定以后才有）不挪
pub fn translate_layout(l: &mut Layout, dx: f64, dy: f64) {
    for y in &mut l.row_cy {
        *y += dy;
    }
    for p in l.pos.values_mut() {
        p.x0 += dx;
        p.x1 += dx;
        p.tmin += dx;
        p.tmax += dx;
        for c in &mut p.centers {
            *c += dx;
        }
    }
    for c in &mut l.channels {
        c.base += dy;
    }
    for s in &mut l.segments {
        s.a += dx;
        s.b += dx;
        add(&mut s.entry_x, dx);
        add(&mut s.exit_x, dx);
        add(&mut s.split, dx);
        add(&mut s.gap_x, dx);
        s.y += dy;
    }
    for leg in &mut l.legs {
        match &mut leg.kind {
            LegKind::In(k) => {
                k.edge += dx;
                add(&mut k.bus, dx);
                k.py += dy;
                for v in [&mut k.stub, &mut k.pre].into_iter().flatten() {
                    shift(v, dx, dy);
                }
            }
            LegKind::Out(k) => {
                k.edge += dx;
                k.py += dy;
                if let Some(v) = &mut k.stub {
                    shift(v, dx, dy);
                }
            }
            LegKind::Link(k) => k.xv += dx,
        }
        shift(&mut leg.cells, dx, dy);
    }
    for p in &mut l.ports {
        p.x += dx;
        p.y += dy;
    }
    for s in &mut l.sorter_list {
        s.col += dx;
        s.cx += dx;
    }
    for g in l.lab_gaps.iter_mut().flatten() {
        g.x += dx;
        g.y0 += dy;
        g.y1 += dy;
        for t in &mut g.taps {
            t.cx += dx;
            t.y += dy;
        }
    }
    for s in &mut l.stations {
        s.x += dx;
        s.y += dy;
    }
    for n in l.power.iter_mut().flat_map(|p| &mut p.nodes) {
        n.x += dx;
        n.y += dy;
    }
    for n in l.power_reserve.iter_mut().flat_map(|p| &mut p.nodes) {
        n.x += dx;
        n.y += dy;
    }
    // 配电站空位按行号记纵向位置，行的 y 在 row_cy 里已经挪了
    for h in &mut l.power_holes {
        h.x += dx;
    }
    for x in &mut l.streets {
        *x += dx;
    }
    for w in l.warper_links.iter_mut().flatten() {
        shift(&mut w.cells, dx, dy);
    }
    if let Some(v) = &mut l.way_out {
        shift(v, dx, dy);
    }
    for p in l.pilers.iter_mut().flatten() {
        p.x += dx;
        p.y += dy;
    }
    for c in l.coaters.iter_mut().flatten() {
        c.x += dx;
        c.y += dy;
        c.ix += dx;
        c.iy += dy;
    }
    for pl in l.pro_lines.iter_mut().flatten() {
        shift(&mut pl.cells, dx, dy);
        if let Some(e) = &mut pl.edge {
            e[0] += dx;
            e[1] += dy;
        }
        if let Some(f) = &mut pl.fan {
            f[0] += dx;
            f[1] += dy;
        }
    }
}

/// cropToContent(L)：裁到有东西的框，左下角挪到 (0, 0)，宽长、面积、带数、最长的带重算
pub fn crop_to_content(graph: &Graph, l: &mut Layout) {
    let (mut x0, mut y0) = (f64::INFINITY, f64::INFINITY);
    let (mut x1, mut y1) = (f64::NEG_INFINITY, f64::NEG_INFINITY);
    let mut include = |x: f64, y: f64| {
        x0 = x0.min(x);
        y0 = y0.min(y);
        x1 = x1.max(x);
        y1 = y1.max(y);
    };
    for p in l.pos.values() {
        let g = graph.group(p.g);
        let hw = (g.body_width - 1.0) / 2.0;
        let cy = l.row_cy[p.row as usize];
        for &cx in &p.centers {
            include(cx - hw, cy - g.body_below);
            include(cx + hw, cy + g.body_above);
        }
    }
    for st in &l.stations {
        include(st.x - 3.0, st.y - 3.0);
        include(st.x + 3.0, st.y + 3.0);
    }
    let (mut belts, mut air, mut longest) = (0usize, 0usize, 0usize);
    let mut longest_item = l.longest_belt_item;
    for ch in &l.chains {
        let t = l.chain_tiles(ch);
        for path in std::iter::once(&t.main).chain(&t.extra) {
            for c in path {
                include(c[0], c[1]);
            }
            belts += path.len();
            air += path.iter().filter(|c| c[2] > 0.0).count();
            if path.len() > longest {
                longest = path.len();
                longest_item = Some(ch.item_id);
            }
        }
    }
    for pl in l.pro_lines.iter().flatten() {
        for c in &pl.cells {
            include(c[0], c[1]);
        }
        belts += pl.cells.len();
        air += pl.cells.iter().filter(|c| c[2] > 0.0).count();
    }
    for c in l.coaters.iter().flatten() {
        include(c.x, c.y);
        include(c.ix, c.iy);
    }
    for p in l.pilers.iter().flatten() {
        include(p.x, p.y);
    }
    // 集装机那一格拆成两节带子；四向分流器那一格拆成进、出两节，分出去的多一节
    belts += l.pilers.as_ref().map_or(0, Vec::len);
    let fans = l.pro_lines.iter().flatten().filter(|p| p.fan.is_some());
    belts += 2 * fans.count();
    translate_layout(l, -x0, -y0);
    l.width = x1 - x0 + 1.0;
    l.height = y1 - y0 + 1.0;
    l.area = l.width * l.height;
    l.belts = belts as f64;
    l.air_belts = air as f64;
    l.longest_belt = longest as f64;
    l.longest_belt_item = longest_item;
}
