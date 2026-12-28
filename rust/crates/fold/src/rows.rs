//! 工厂横着挪：整行挪、从某一台起往右挪（src/plan/fold/rows.js）。上下两行对着伸的分拣器在一条矮通道里错不开时，靠它让开
use std::rc::Rc;

use crate::model::{Lane, Model, Node, Table};
use crate::seat::{Block, How, Plan, Row, Want};
use crate::Kit;

/// 一条通道从严到松几种排法：同一行同一层的两段隔 2 格、分拣器不加长；隔 1 格；隔 2 格但分拣器可以加长 1 格，先只加长还够快的，再不行都可以
pub const RELAX: [How; 4] = [How { gap: 2.0, longer: 0.0, slow: false }, How { gap: 1.0, longer: 0.0, slow: false }, How { gap: 2.0, longer: 1.0, slow: false }, How { gap: 2.0, longer: 1.0, slow: true }];

/// 占着的一块：第几列到第几列、第几行到第几行（从通道底数）
pub type Taken = [i32; 4];
pub fn block(&[x0, x1, y0, y1]: &Taken) -> Block {
    Block { x0: x0 as f64, x1: x1 as f64, y0: y0 as f64, y1: y1 as f64 }
}

/// 挪过以后的一份底子：sh 是每台工厂往右几格，all 是整片几格，station_dx 是每座站几格
pub fn shifted(p: &Model, sh: &[i32], all: i32, station_dx: Option<&[i32]>, w: i32) -> Model {
    let b = &*p.base;
    let mut q = p.clone();
    q.w = w;
    for (x, d) in q.cx.iter_mut().zip(sh) {
        *x += d + all;
    }
    for n in &mut q.nodes {
        // 夹在行里的配电站跟着它左边那台走
        let d = n.row.map_or(0, |r| {
            let l = b.rows[r].machines();
            sh[l.clone().rev().find(|&m| p.cx[m] < n.x).unwrap_or(l.start)]
        });
        n.x += d + all;
    }
    for (x, g) in q.gap_x.iter_mut().zip(&b.gaps) {
        *x += sh[b.rows[g.row].first] + all;
    }
    let station = |k: usize| station_dx.map_or(0, |d| d[k]);
    for (k, x) in q.station_x.iter_mut().enumerate() {
        *x += station(k);
    }
    for (x, g) in q.group_x.iter_mut().zip(&b.groups) {
        *x += g.station.map_or(all, station);
    }
    for x in q.piler_x.iter_mut().chain(&mut q.fan_x) {
        *x += all;
    }
    q.ab = (0..b.segs.len()).map(|i| q.span(i, |_| 0)).collect();
    q
}

/// 每台工厂往右几格、每条通道最矮几行
pub struct Fit {
    pub sh: Vec<i32>,
    pub hmin: Vec<i32>,
}

/// 几份底子里同一条通道常常一模一样，只是右边放宽的格数不同：排过的、挪过的都记着
#[derive(Default)]
pub struct Known {
    fits: Table<bool>,
    slides: Table<Old>,
}
/// 挪过的一次：右边最多到哪、有没有挪到过那里不让再挪的、挪成了每台往右几格和结尾在哪
struct Old {
    limit: i32,
    cut: bool,
    got: Option<(Rc<[i32]>, i32)>,
}

/// 每条通道最矮排几行；排不下就把通道上面那行往右挪，最多比现在最靠右的那行多伸 spare 格（负数是不许挪）。
/// blocked(c, h)：这条通道 h 行高时漂着的配电站占着哪里。有一条通道怎么都排不下、或者到点了是 None
pub fn align(kit: &mut Kit, p: &Model, spare: i32, blocked: impl Fn(usize, i32) -> Vec<Taken>) -> Option<Fit> {
    let b = &*p.base;
    let ends = || (0..b.rows.len()).map(|r| p.row_ends(r));
    let left = ends().map(|e| e.0).min()?;
    let limit = ends().map(|e| e.1).max()? + spare;
    let mut sh = vec![0; p.cx.len()];
    let mut hmin = Vec::with_capacity(b.channels());
    for c in 0..b.channels() {
        if kit.late() {
            return None;
        }
        let (h, row) = fit_channel(kit, p, c, &sh, (left, limit), b.inner(c) && spare >= 0, &blocked)?;
        if let Some(row) = row {
            sh[b.rows[c].machines()].copy_from_slice(&row);
        }
        hmin.push(h.max(b.least(c)));
    }
    Some(Fit { sh, hmin })
}

type Shifted = Option<Rc<[i32]>>;
/// moved：下面几行已经往右挪了几格。返回几行、上面那行要挪的每台几格
fn fit_channel(kit: &mut Kit, p: &Model, c: usize, moved: &[i32], (left, limit): (i32, i32), can_shift: bool, blocked: &impl Fn(usize, i32) -> Vec<Taken>) -> Option<(i32, Shifted)> {
    let b = &*p.base;
    let mut lane = Lane::new(p, c, |m| moved[m]);
    let key = lane.key(b, c);
    let mut known = kit.fits.remove(&key[..]).unwrap_or_default();
    let mut above: Option<Above> = None;
    let mut look = || {
        for (i, how) in RELAX.into_iter().enumerate() {
            let most = if how.gap > 1.0 { 6 } else { b.heights0[c].max(7) };
            for h in b.inner(c) as i32..=most {
                let taken = blocked(c, h);
                let mut key = vec![h, i as i32];
                key.extend(taken.iter().flatten());
                let blocks: Vec<Block> = taken.iter().map(block).collect();
                let old = known.fits.get(&key[..]).copied();
                let fits = old.unwrap_or_else(|| !kit.channel_plans(p, c, h, &mut lane, &blocks, how, Want { most: 1, tries: 200, as_is: false }).is_empty());
                if kit.late() {
                    return None; // 到点了，刚才那次没查完，不能记
                }
                if old.is_none() {
                    known.fits.insert(key[..].into(), fits);
                }
                if fits {
                    return Some((h, None));
                }
                if can_shift {
                    let above = above.get_or_insert_with(|| Above::new(p, c, left));
                    let row = above.slide(kit, p, &mut lane, (h, &blocks, how), limit, &key, &mut known.slides);
                    if row.is_some() {
                        return Some((h, row));
                    }
                }
            }
        }
        None
    };
    let r = look();
    kit.fits.insert(key.into(), known);
    r
}

/// 通道上面那行工厂往右挪（rows.js 的 slider）
struct Above {
    c: usize,
    left: i32,
    /// 不许靠近站的：跟着第几台、在站右边几格、至少离几格。交给 seat 就没了
    near: Option<Vec<(u32, f64, f64)>>,
    /// 认得出是同一回事的键：左边最多到哪、每台在哪、离站多远
    key: Vec<i32>,
}
impl Above {
    fn new(p: &Model, c: usize, left: i32) -> Above {
        let b = &*p.base;
        let r = &b.rows[c];
        let cx = &p.cx[r.machines()];
        // 每台不许靠近的站（原来就挨着的不算）
        let mut near: Vec<(u32, f64, f64)> = Vec::new();
        let beside = |k: usize| (b.stations[k].y - r.cy).abs() <= 14;
        for (i, m) in r.machines().enumerate() {
            let d = b.kind(m).station_x;
            for (k, &x) in p.station_x.iter().enumerate() {
                let at = (cx[i] - x) as f64;
                if beside(k) && at.abs() >= d {
                    near.push((i as u32, at, d));
                }
            }
        }
        // 夹在行里的配电站跟着它左边那台走，一样不许靠近
        let reach = b.power.as_ref().map_or(0, |w| w.station_x);
        for n in p.nodes.iter().filter(|n| n.row == Some(c)) {
            let i = cx.iter().rposition(|&x| x < n.x).unwrap_or(0);
            for (k, &x) in p.station_x.iter().enumerate() {
                if beside(k) && (n.x - x).abs() > reach {
                    near.push((i as u32, (n.x - x) as f64, reach as f64 + 1e-9));
                }
            }
        }
        let mut key = vec![left, near.len() as i32];
        key.extend(cx);
        for &(i, at, d) in &near {
            let d = d.to_bits();
            key.extend([i as i32, at as i32, (d >> 32) as i32, d as i32]);
        }
        Above { c, left, near: Some(near), key }
    }

    /// 这一行每台往右挪几格（结尾最靠左的那种），不行是 None。how 是怎么排的，写成 key
    #[allow(clippy::too_many_arguments)]
    fn slide(&mut self, kit: &mut Kit, p: &Model, lane: &mut Lane, (h, blocks, how): (i32, &[Block], How), limit: i32, key: &[i32], memo: &mut Table<Old>) -> Shifted {
        let key = [&self.key[..], key].concat();
        if let Some(old) = memo.get(&key[..]) {
            if old.got.is_some() || !old.cut || limit <= old.limit {
                return old.got.as_ref().filter(|g| g.1 <= limit).map(|g| g.0.clone());
            }
        }
        let b = &*p.base;
        let (left, right) = p.row_ends(self.c);
        if let Some(near) = self.near.take() {
            let r = &b.rows[self.c];
            let mine = lane.sorters(b).map(|t| if r.machines().contains(&t.machine) { (t.machine - r.first) as u32 } else { u32::MAX }).collect();
            let row = Row {
                cx: p.cx[r.machines()].iter().map(|&x| x as f64).collect(),
                left: left as f64,
                right: right as f64,
                min: self.left as f64,
                max: limit as f64,
                rigid: b.gaps.iter().any(|g| g.row == self.c), // 有夹带的行只能整行挪
                mine, near,
            };
            let ok = lane.channel(b, self.c).set_row(row);
            debug_assert!(ok);
        }
        let clock = kit.clock();
        let r = kit.seats.slide(lane.channel(b, self.c), h as usize, blocks, how, clock);
        let got = r.by.map(|by| {
            let by: Rc<[i32]> = by.iter().map(|&d| d as i32).collect();
            let end = right + by[by.len() - 1];
            (by, end)
        });
        let row = got.as_ref().map(|g| g.0.clone());
        if !kit.late() {
            memo.insert(key.into(), Old { limit, cut: r.cut, got });
        }
        row
    }
}

impl Kit {
    /// 通道 c 排成 h 行的几种排法（channels.js 的 channelPlans），便宜的在前。want.as_is 在这里填：是不是和原图一样高
    #[allow(clippy::too_many_arguments)]
    pub fn channel_plans(&mut self, p: &Model, c: usize, h: i32, lane: &mut Lane, blocks: &[Block], how: How, want: Want) -> Vec<Plan> {
        self.plans += 1.0;
        let b = &*p.base;
        if lane.segs.is_empty() {
            return if h >= b.inner(c) as i32 { vec![Plan::default()] } else { Vec::new() };
        }
        if h < 1 {
            return Vec::new();
        }
        let clock = self.clock();
        self.seats.plans(lane.channel(b, c), h as usize, blocks, how, Want { as_is: b.heights0[c] == h, ..want }, clock)
    }
}

/// 原来的配电站漂在通道里的：通道 → 第几座。keep 是假的不管（vertical.js 的 floaters）
pub fn floaters(p: &Model, keep: &[bool]) -> Vec<Vec<usize>> {
    let b = &*p.base;
    let mut out = vec![Vec::new(); b.channels()];
    for (i, Node { y, row, .. }) in p.nodes.iter().enumerate() {
        if row.is_none() && keep.get(i) == Some(&true) {
            out[b.rows.iter().take_while(|r| r.cy < *y).count()].push(i);
        }
    }
    out
}
