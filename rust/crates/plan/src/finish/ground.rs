//! 高架落地（src/plan/ground.js）：高架只留在要跨过去的地方，沿原来的走线降低。
use super::cells::{k2, k3, HashSet};
use crate::elevation::spray_guards;
use crate::shared::port_rays;
use model::golden::Value;
use model::layout::{Cell, Layout, LegKind, Part, Side};
use model::Graph;

/// 半路落地时，每多造 1 节带至少要换来这么多格落到地面
const GROUND_PER_BELT: i64 = 4;
/// 一段最多记到第几次变层（再往后不考虑：早就不划算）
const TAX_CHANGES: usize = 12;

/// 变层税（ground.js 的 GROUND_TAX；groundTax 没开时整个没有）
#[derive(Clone, Debug, PartialEq)]
pub struct GroundTax {
    pub ground: f64,
    pub mid: f64,
    pub node: f64,
    pub repeat: f64,
    pub air: f64,
    pub height: f64,
}

impl GroundTax {
    /// groundOptions(ro) 的结果：{ groundTax: true, taxGround, taxMid, taxNode, taxRepeat, taxAir, taxHeight }
    pub fn from_value(v: &Value) -> Result<GroundTax, String> {
        let m = v.as_obj().ok_or("ground 要是对象")?;
        const KEYS: [&str; 7] = [
            "groundTax",
            "taxGround",
            "taxMid",
            "taxNode",
            "taxRepeat",
            "taxAir",
            "taxHeight",
        ];
        if let Some(k) = m.keys().find(|k| !KEYS.contains(&k.as_str())) {
            return Err(format!("ground 里不认识 {k}"));
        }
        if m.get("groundTax").and_then(Value::as_bool) != Some(true) {
            return Err("ground.groundTax 要是 true".to_string());
        }
        let n = |k: &str| {
            m.get(k)
                .and_then(Value::as_num)
                .ok_or_else(|| format!("ground.{k} 要是数"))
        };
        Ok(GroundTax {
            ground: n("taxGround")?,
            mid: n("taxMid")?,
            node: n("taxNode")?,
            repeat: n("taxRepeat")?,
            air: n("taxAir")?,
            height: n("taxHeight")?,
        })
    }
}

impl GroundTax {
    /// 水平走进第 z 层的一格（这一格最低能走第 1 层）
    fn step(&self, z: f64) -> f64 {
        if z > 0.0 {
            1.0 + self.air + self.height * (z - 1.0).max(0.0)
        } else {
            1.0
        }
    }
    /// 同一格里从 z 升降到 nz，这是这段第 k 次变层
    fn change(&self, z: f64, nz: f64, k: usize) -> f64 {
        (1.0 + self.node) * (nz - z).abs()
            + if z.min(nz) > 0.0 {
                self.mid
            } else {
                self.ground
            }
            + if k >= 3 {
                self.repeat * (k - 2) as f64
            } else {
                0.0
            }
    }
    /// taxCost：一串格子（头尾是段尾的 before、段首的 after）按变层税的代价。同一格里一段单调的升或降算一次变层
    fn cost(&self, cells: &[Cell]) -> f64 {
        let mut cost = 0.0;
        let mut k = 0;
        let mut run = 0.0; // 正在叠的升降：1 升、−1 降、0 没有
        let mut base = 0.0; // 这一叠从哪一层起
        for w in cells.windows(2) {
            let (a, b) = (w[0], w[1]);
            let flat = a[0] != b[0] || a[1] != b[1];
            let d = if flat { 0.0 } else { jsmath::sign(b[2] - a[2]) };
            if !flat && d == 0.0 {
                continue;
            }
            if run != 0.0 && d != run {
                k += 1;
                cost += self.change(base, a[2], k);
                run = 0.0;
            }
            if flat {
                if a[2] != b[2] {
                    k += 1;
                    cost += self.change(a[2], b[2], k);
                }
                cost += self.step(b[2]);
            } else if run == 0.0 {
                run = d;
                base = a[2];
            }
        }
        if run != 0.0 {
            cost += self.change(base, cells[cells.len() - 1][2], k + 1);
        }
        cost
    }
}

/// 一段高架的平面路径和每格每层能不能放带子
struct Lane {
    /// 平面路径（头尾是段尾、段首那一格）
    path: Vec<[f64; 2]>,
    /// 第几格能不能升降（直行）
    straight: Vec<bool>,
    /// 最高第几层
    max: usize,
    /// open[i·(max + 1) + z]
    open: Vec<bool>,
    z0: usize,
    z1: usize,
}

impl Lane {
    fn free(&self, i: usize, z: usize) -> bool {
        self.open[i * (self.max + 1) + z]
    }

    /// taxProfile：按变层税挑高度剖面，返回代价和依次经过的（第几格, 第几层），走不通时 None
    fn by_tax(&self, tax: &GroundTax) -> Option<(f64, Vec<(usize, usize)>)> {
        const K: usize = TAX_CHANGES + 1;
        let n = self.path.len();
        let zs = self.max + 1;
        let w = zs * K;
        let mut arrive = vec![f64::INFINITY; n * w]; // 水平走进第 i 格（还没在这格变层）
        let mut leave = vec![f64::INFINITY; n * w]; // 在第 i 格变完层（或没变），要往下一格走
        let mut from = vec![0u8; n * w]; // leave 状态是从这一格的哪一层变过来的
        arrive[self.z0 * K] = 0.0;
        for i in 0..n {
            let b = i * w;
            leave[b..b + w].copy_from_slice(&arrive[b..b + w]);
            for s in 0..w {
                from[b + s] = (s / K) as u8;
            }
            // 一叠升降：中间每层都要空着；没变层的状态优先（严格更便宜才换）
            if self.straight[i] {
                for z in 0..zs {
                    for k in 0..K - 1 {
                        let c0 = arrive[b + z * K + k];
                        if c0 == f64::INFINITY {
                            continue;
                        }
                        let mut put = |nz: usize| {
                            let c = c0 + tax.change(z as f64, nz as f64, k + 1);
                            let s = b + nz * K + k + 1;
                            if c < leave[s] {
                                leave[s] = c;
                                from[s] = z as u8;
                            }
                        };
                        for nz in (z + 1..zs).take_while(|&nz| self.free(i, nz)) {
                            put(nz);
                        }
                        for nz in (0..z).rev().take_while(|&nz| self.free(i, nz)) {
                            put(nz);
                        }
                    }
                }
            }
            if i + 1 == n {
                break;
            }
            for z in 0..zs {
                if !self.free(i + 1, z) {
                    continue;
                }
                let h = tax.step(z as f64);
                for k in 0..K {
                    arrive[b + w + z * K + k] = leave[b + z * K + k] + h;
                }
            }
        }
        let e = (n - 1) * w + self.z1 * K;
        let mut cost = f64::INFINITY;
        let mut at = None;
        for j in 0..K {
            if leave[e + j] < cost {
                cost = leave[e + j];
                at = Some(j);
            }
        }
        let mut k = at?;
        // 倒着找回来：每格先记变完层的那一层，变过层的再把那一叠一节节记到变层前的那一层
        let mut steps = Vec::new();
        let mut z = self.z1;
        for i in (0..n).rev() {
            steps.push((i, z));
            let fz = from[i * w + z * K + k] as usize;
            while z != fz {
                z = if fz > z { z + 1 } else { z - 1 };
                steps.push((i, z));
                if z == fz {
                    k -= 1;
                }
            }
        }
        steps.reverse();
        Some((cost, steps))
    }

    /// 不加变层税：每格越低越便宜，升降每节 1.1。所有水平移动向前，每一列上下各松弛一次就够
    fn lowest(&self) -> Option<Vec<(usize, usize)>> {
        let n = self.path.len();
        let zs = self.max + 1;
        let mut dist = vec![f64::INFINITY; n * zs];
        let mut prev = vec![usize::MAX; n * zs];
        dist[self.z0] = 0.0;
        for i in 0..n {
            let mut relax = |a: usize, b: usize, cost: f64| {
                if dist[a] + cost < dist[b] {
                    dist[b] = dist[a] + cost;
                    prev[b] = a;
                }
            };
            let o = i * zs;
            if self.straight[i] {
                for nz in 1..zs {
                    if self.free(i, nz) {
                        relax(o + nz - 1, o + nz, 1.1 + nz as f64 * 0.3);
                    }
                }
                for nz in (0..zs - 1).rev() {
                    if self.free(i, nz) {
                        relax(o + nz + 1, o + nz, 1.1 + nz as f64 * 0.3);
                    }
                }
            }
            if i + 1 < n {
                // 不走斜坡：水平走一格高度不变
                for z in 0..zs {
                    if self.free(i + 1, z) {
                        relax(o + z, o + zs + z, 1.0 + z as f64 * 0.3);
                    }
                }
            }
        }
        let end = (n - 1) * zs + self.z1;
        if dist[end] == f64::INFINITY {
            return None;
        }
        let mut out = Vec::new();
        let mut j = end;
        while j != usize::MAX {
            out.push((j / zs, j % zs));
            j = prev[j];
        }
        out.reverse();
        Some(out)
    }
}

fn air(cells: &[Cell]) -> i64 {
    cells.iter().filter(|c| c[2] != 0.0).count() as i64
}

/// a 到 b 往哪边走（各维的正负号）
fn dir(a: [f64; 2], b: [f64; 2]) -> [f64; 2] {
    [jsmath::sign(b[0] - a[0]), jsmath::sign(b[1] - a[1])]
}

/// groundRoutes(L, opts)：沿既有走线降低高度，不绕路。直接改 l。hold 是接站时替喷涂机留的格（seats.rs），落下来也不许占
pub fn ground_routes(graph: &Graph, l: &mut Layout, tax: Option<&GroundTax>, hold: &[Cell]) {
    let mut taken: HashSet<i64> = HashSet::default(); // 有带子的格和层
    let mut solid: HashSet<i64> = HashSet::default(); // 工厂、物流站：哪层都不行
    for p in l.pos.values() {
        let g = graph.group(p.g);
        let hw = (g.body_width - 1.0) / 2.0;
        let cy = l.row_cy[p.row as usize];
        for &cx in &p.centers {
            let mut x = cx - hw;
            while x <= cx + hw {
                let mut y = cy - g.body_below;
                while y <= cy + g.body_above {
                    solid.insert(k2(x, y));
                    y += 1.0;
                }
                x += 1.0;
            }
        }
    }
    for st in &l.stations {
        for dx in -3..=3 {
            for dy in -3..=3 {
                solid.insert(k2(st.x + dx as f64, st.y + dy as f64));
            }
        }
    }
    for s in &l.sorter_list {
        let p = &l.pos[&s.bid];
        let g = graph.group(p.g);
        let cy = l.row_cy[p.row as usize];
        let edge = match s.side {
            Side::Top => cy + g.edge_above,
            Side::Bottom => cy - g.edge_below,
        };
        let belt = l.segments[s.seg_id.expect("分拣器要有段") as usize].y;
        let mut y = edge.min(belt) + 1.0;
        while y < edge.max(belt) {
            taken.insert(k3(s.col, y, 0.0));
            y += 1.0;
        }
    }
    for ch in &l.chains {
        let t = l.chain_tiles(ch);
        for path in std::iter::once(&t.main).chain(&t.extra) {
            taken.extend(path.iter().map(|c| k3(c[0], c[1], c[2])));
        }
    }
    // 边缘出入口往外那一行的地面留空：外面的线能沿地面直接接进来
    taken.extend(
        port_rays(&l.ports, l.width)
            .iter()
            .map(|c| k3(c[0], c[1], 0.0)),
    );
    // 喷涂机空当的保护区：落地的带子也不许压到候选格头顶两层、取料格邻格第 1 层
    let g = spray_guards(&l.segments, Some(&l.legs), false);
    for c in &g.guard2 {
        taken.insert(k3(c[0], c[1], 1.0));
        taken.insert(k3(c[0], c[1], 2.0));
    }
    taken.extend(g.guard1.iter().map(|c| k3(c[0], c[1], 1.0)));
    taken.extend(g.guard_z.iter().map(|c| k3(c[0], c[1], c[2])));
    taken.extend(hold.iter().map(|c| k3(c[0], c[1], c[2])));
    taken.extend(super::ways::cells(l));

    let mut chain_of = vec![None; l.legs.len()];
    for (i, ch) in l.chains.iter().enumerate() {
        for p in &ch.parts {
            if let Part::Leg(k) = p {
                chain_of[*k as usize].get_or_insert(i);
            }
        }
    }
    let mut saved = 0;
    for li in 0..l.legs.len() {
        let leg = &l.legs[li];
        // 喷涂机骑在这截高架上的不落地；侧边总线整条留在高架上
        let bus = matches!(&leg.kind, LegKind::In(k) if k.bus.is_some());
        if leg.cells.is_empty() || leg.spray().is_some() || bus {
            continue;
        }
        let Some(ci) = chain_of[li] else { continue };
        let main = l.chain_tiles(&l.chains[ci]).main;
        let n = leg.cells.len();
        let Some(first) = main.iter().position(|c| *c == leg.cells[0]) else {
            continue;
        };
        let (Some(&before), Some(&after)) = (
            first.checked_sub(1).and_then(|i| main.get(i)),
            main.get(first + n),
        ) else {
            continue;
        };
        let mut path: Vec<[f64; 2]> = Vec::with_capacity(n + 2);
        for c in std::iter::once(&before).chain(&leg.cells).chain([&after]) {
            if path.last() != Some(&[c[0], c[1]]) {
                path.push([c[0], c[1]]);
            }
        }
        // 端点为相同平面格的情况保留原接线
        if path.len() < 2 {
            continue;
        }
        // 只在直行的格子里升降；两端的进出方向看链上再往外一格
        let off = |c: &&Cell, r: Cell| c[0] != r[0] || c[1] != r[1];
        let pre = main[..first - 1].iter().rev().find(|c| off(c, before));
        let post = main[first + n + 1..].iter().find(|c| off(c, after));
        let straight = (0..path.len())
            .map(|i| {
                let a = if i > 0 {
                    Some(path[i - 1])
                } else {
                    pre.map(|c| [c[0], c[1]])
                };
                let b = path.get(i + 1).copied().or(post.map(|c| [c[0], c[1]]));
                match (a, b) {
                    (Some(a), Some(b)) => dir(a, path[i]) == dir(path[i], b),
                    _ => true,
                }
            })
            .collect();
        for c in &leg.cells {
            taken.remove(&k3(c[0], c[1], c[2]));
        }
        let max = leg
            .cells
            .iter()
            .chain([&before, &after])
            .fold(0.0f64, |m, c| m.max(c[2])) as usize;
        let last = path.len() - 1;
        let (z0, z1) = (before[2] as usize, after[2] as usize);
        let mut open = Vec::with_capacity(path.len() * (max + 1));
        for (i, c) in path.iter().enumerate() {
            let wall = solid.contains(&k2(c[0], c[1]));
            for z in 0..=max {
                let end = (i == 0 && z == z0) || (i == last && z == z1);
                open.push(end || !(wall || taken.contains(&k3(c[0], c[1], z as f64))));
            }
        }
        let lane = Lane {
            path,
            straight,
            max,
            open,
            z0,
            z1,
        };
        let cells_of = |steps: &[(usize, usize)]| -> Vec<Cell> {
            steps[1..steps.len() - 1]
                .iter()
                .map(|&(i, z)| [lane.path[i][0], lane.path[i][1], z as f64])
                .collect()
        };
        let new = match tax {
            // 按同一套代价算原来那条路，动态规划的结果严格更便宜才换
            Some(tax) => lane.by_tax(tax).and_then(|(cost, steps)| {
                let mut old = vec![before];
                old.extend_from_slice(&leg.cells);
                old.push(after);
                (cost < tax.cost(&old)).then(|| cells_of(&steps))
            }),
            // 半路落地再升起要多 2 节竖直带：每多 1 节至少要换来 GROUND_PER_BELT 格落地
            None => lane.lowest().map(|s| cells_of(&s)).filter(|cells| {
                let extra = cells.len() as i64 - n as i64;
                let low = |c: &[Cell]| c.len() as i64 - air(c);
                extra <= 0 || low(cells) - low(&leg.cells) >= GROUND_PER_BELT * extra
            }),
        };
        let leg = &mut l.legs[li];
        if let Some(cells) = new {
            saved += air(&leg.cells) - air(&cells);
            leg.level = cells.iter().fold(0.0, |m, c| m.max(c[2]));
            leg.cells = cells;
        }
        taken.extend(leg.cells.iter().map(|c| k3(c[0], c[1], c[2])));
    }
    l.grounded_belts = Some(saved as f64);
    let (mut belts, mut up) = (0, 0);
    for ch in &l.chains {
        let t = l.chain_tiles(ch);
        for path in std::iter::once(&t.main).chain(&t.extra) {
            belts += path.len();
            up += air(path);
        }
    }
    l.belts = belts as f64;
    l.air_belts = up as f64;
}
