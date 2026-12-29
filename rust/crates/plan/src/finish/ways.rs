//! 跨线的块：过线的带子拼的时候才从段头接出去（crossline.js 的 routeMids）。接站、铺增产剂带、放塔都不知道它要走，
//! 常把段头四面围死，两块都得重排。收尾之前先从每个段头往外漫一遍，把出得去的那条路的头几格占住。
use super::cells::{k2, k3};
use super::ctx::FinishCtx;
use super::path::{obstacles, Grid, DIRS};
use crate::power::Ew;
use model::layout::{Cell, Io, Layout, Part};
use model::Graph;

/// 块东边外面也走得过去几列
const EAST: i32 = 2;

/// 记进 l.way_out（obstacles、落地、放塔、重走线都绕开它）。骨架里就出不去的不管
pub fn keep(graph: &Graph, l: &mut Layout, ctx: &FinishCtx) {
    if ctx.way_out == 0 || ctx.west_items.is_empty() {
        return;
    }
    let Some(Ew::Cross { south, .. }) = ctx.power_options.ew else {
        return;
    };
    let (w, h) = (l.width as i32 + EAST, l.height as i32);
    let top = if l.no_lift == Some(true) { 0 } else { 6 };
    let mut g = Grid::new(&obstacles(graph, l), w, h, top);
    let heads: Vec<[i32; 3]> = heads(l, ctx);
    let out = |c: [i32; 3]| {
        c[0] <= 0 || c[0] >= l.width as i32 || if south { c[1] >= h - 2 } else { c[1] <= 1 }
    };
    // 离边近的先占：它的路短，挡不着别的
    let mut ways: Vec<(usize, [i32; 3])> = (heads.iter())
        .map(|&s| (flood(&g, s, &out).map_or(usize::MAX, |p| p.len()), s))
        .collect();
    ways.sort_unstable();
    let mut held: Vec<Cell> = Vec::new();
    for (_, s) in ways {
        let Some(path) = flood(&g, s, &out) else {
            continue;
        };
        for c in path.into_iter().take(ctx.way_out as usize) {
            let i = g.at(c[0], c[1], c[2]);
            g.belts[i] = true;
            held.push(c.map(|v| v as f64));
        }
    }
    if !held.is_empty() {
        l.way_out = Some(held);
    }
}

/// 过线的口所在的那一节：原料是链头，产物是链尾
fn heads(l: &Layout, ctx: &FinishCtx) -> Vec<[i32; 3]> {
    let mut out = Vec::new();
    for p in &l.ports {
        if p.station.is_some() || !ctx.west_items.contains(&p.item_id.real()) {
            continue;
        }
        let Some(li) = p.leg else { continue };
        if l.legs[li as usize].stub().is_some() {
            continue;
        }
        let mine = |q: &Part| matches!(q, Part::Leg(k) if *k == li);
        let Some(ch) = l.chains.iter().find(|ch| ch.parts.iter().any(mine)) else {
            continue;
        };
        let main = l.chain_tiles(ch).main;
        let c = if p.kind == Io::In { main.first() } else { main.last() };
        if let Some(c) = c.filter(|c| c.iter().all(|v| v.fract() == 0.0)) {
            out.push(c.map(|v| v as i32));
        }
    }
    out
}

/// 从 s 漫到 out 说的地方，返回路上的格（不带 s）；走不出去是 None。段头本来就在块外面的（西边、东边多伸出去几列），路是空的
fn flood(g: &Grid, s: [i32; 3], out: &impl Fn([i32; 3]) -> bool) -> Option<Vec<[i32; 3]>> {
    if out(s) || !g.inside(s[0], s[1], s[2]) {
        return Some(Vec::new());
    }
    let mut from = vec![u32::MAX; g.plane * (g.max as usize + 1)];
    let at = |c: [i32; 3]| g.at(c[0], c[1], c[2]);
    let mut todo = vec![s];
    from[at(s)] = at(s) as u32;
    let mut i = 0;
    while i < todo.len() {
        let c = todo[i];
        i += 1;
        let flat = DIRS.iter().map(|d| [c[0] + d[0], c[1] + d[1], c[2]]);
        for n in flat.chain([[c[0], c[1], c[2] + 1], [c[0], c[1], c[2] - 1]]) {
            if !g.inside(n[0], n[1], n[2]) {
                continue;
            }
            let (k, k0) = (at(n), g.at(n[0], n[1], 0));
            if from[k] != u32::MAX || g.solid[k0] || g.belts[k] || (n[2] == 0 && g.ground[k0]) {
                continue;
            }
            from[k] = at(c) as u32;
            if out(n) {
                let mut path = vec![n];
                let mut v = at(c);
                while v != at(s) {
                    let (z, p) = (v / g.plane, v % g.plane);
                    path.push([(p % g.w as usize) as i32, (p / g.w as usize) as i32, z as i32]);
                    v = from[v] as usize;
                }
                path.reverse();
                return Some(path);
            }
            todo.push(n);
        }
    }
    None
}

/// 占住的格，k3 的键
pub fn cells(l: &Layout) -> impl Iterator<Item = i64> + '_ {
    l.way_out.iter().flatten().map(|c| k3(c[0], c[1], c[2]))
}
/// 占住的格，不分层
pub fn spots(l: &Layout) -> impl Iterator<Item = i64> + '_ {
    l.way_out.iter().flatten().map(|c| k2(c[0], c[1]))
}

#[cfg(test)]
mod tests {
    use super::super::path::Obstacles;
    use super::*;

    /// 段头本来就伸在块外面（西边第 −1、−3 列，东边再往外）：路是空的，不越界。围死的走不出去
    #[test]
    fn head_already_outside() {
        let (w, h) = (12, 8);
        let west = |c: [i32; 3]| c[0] <= 0;
        let g = Grid::new(&Obstacles::default(), w, h, 2);
        for x in [-3, -1, w, w + 2] {
            assert_eq!(flood(&g, [x, 0, 0], &west), Some(Vec::new()), "第 {x} 列");
        }
        assert_eq!(flood(&g, [3, 4, 0], &west).map(|p| p.len()), Some(3));
        let mut o = Obstacles::default();
        for (x, y) in [(2, 4), (4, 4), (3, 3), (3, 5)] {
            o.solid.insert(k2(x as f64, y as f64));
        }
        for z in 1..=2 {
            o.belts.insert(k3(3.0, 4.0, z as f64));
        }
        assert_eq!(flood(&Grid::new(&o, w, h, 2), [3, 4, 0], &west), None);
    }
}
