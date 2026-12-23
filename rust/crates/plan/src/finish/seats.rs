//! 接站时替喷涂机留位置（ctx.attachCoat，只有 Rust 版做）。原料那头没留直带的图（sprayGapOff 'in'），喷涂机要骑在站接过来的带子上，
//! 接站的寻路就要求这条线上有一段骑得上的直带（path.rs 的 find_berth），接好以后把头顶、取料格两侧空着，后面的线、落地的高架都不许占。
//! 到放喷涂机时（coaters.rs）不看这里记的，照旧把整条带能骑的地方都列出来挑。
use super::cells::{k3, HashMap};
use super::lat::LatProbe;
use super::path::{
    abreast, berth_cells, dir_index, Ask, Berth, Finder, Grid, Heur, Mate, Route, Tidy, DIRS,
};
use data::rules::coater::coater_yaw;
use data::ItemId;
use model::ids::ItemKey;
use model::layout::{Cell, Io, Layout, LegKind, Part};
use model::options::StationType;
use model::Graph;
use std::cell::RefCell;

/// 哪些带要喷（addons.rs 的 spray_items、spray_to、coater_ew）
#[derive(Clone, Copy, Debug)]
pub struct Coat<'a> {
    pub items: &'a [ItemKey],
    pub to: &'a [String],
    pub ew: Option<f64>,
    pub tidy: Tidy,
}

/// 一条站线上替喷涂机留的位置：哪段接线、喷涂机中间那格是带上第几格（站口那格是 0，可以数进段里）
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Seat {
    pub leg: u32,
    pub k: usize,
}

impl Seat {
    /// 要空着的格（现在的坐标）；线太短、那里不直了的没有
    pub fn holds(&self, l: &Layout) -> Vec<Cell> {
        let hold = |(mid, d)| berth_cells(mid, d).map(|c| c.map(f64::from)).to_vec();
        self.mate(l).map(hold).unwrap_or_default()
    }
    /// 骑在哪格、带子朝哪边
    fn mate(&self, l: &Layout) -> Option<Mate> {
        let leg = &l.legs[self.leg as usize];
        let stub = leg.stub().unwrap_or(&[]);
        let seg = leg.to().map(|s| &l.segments[s as usize]);
        let at = |k: usize| match stub.get(k) {
            Some(&c) => Some(c),
            None => seg.and_then(|s| {
                let i = (k - stub.len()) as f64;
                Some([s.entry_x? + i * s.dir, s.y, 0.0])
            }),
        };
        let (a, b) = (at(self.k - 1)?, at(self.k)?);
        Some((b.map(|v| v as i32), dir_index(b[0] - a[0], b[1] - a[1])?))
    }
}

/// 找接线时替喷涂机留的位置：中间那格、带子朝哪边、是带上第几格（同 [`Seat`]）
#[derive(Clone, Copy, Debug)]
pub struct Ride {
    pub mid: [i32; 3],
    pub dir: u8,
    pub k: usize,
}

impl Ride {
    /// 要空着的格
    pub fn holds(&self) -> [[i32; 3]; 8] {
        berth_cells(self.mid, self.dir)
    }
}

/// 要替喷涂机留位置的一条接线怎么找
pub struct Rider<'a> {
    /// 从段头往里数第几格是第一个取料口（[`first_tap`]）
    pub tap: i32,
    pub clash: Option<&'a Clash>,
    /// 已经放了的站（连正在试的那座）
    pub stations: Vec<[f64; 2]>,
    /// 已经留好的喷涂机：能和它们并排
    pub mates: &'a [Mate],
    pub tidy: Tidy,
}

impl Rider<'_> {
    /// 找一条留得出位置的路，从站口外第一格（带上第 2 格）到段头
    pub fn find(
        &self,
        finder: &mut Finder,
        g: &Grid,
        mut heur: Option<&mut Heur>,
        ask: &Ask,
    ) -> (Route, Option<Ride>) {
        let mut clash =
            |c: [i32; 3], d: u8| self.clash.is_some_and(|q| q.hits(c, d, &self.stations));
        let [x, y, z] = ask.end;
        // 段头到第一个取料口之间自己就放得下的，照平常找
        let inner = ask.end_dir.and_then(|dir| {
            let dx = DIRS[dir as usize][0];
            let i = (2..=self.tap - 2).find(|&i| {
                let c = [x + i * dx, y, z];
                finder.sits(g, ask.ignore, c, dir, self.mates) && !clash(c, dir)
            })?;
            Some(([x + i * dx, y, z], dir, i as usize))
        });
        // 骑在段里的那种也按离站多远加价，和骑在站线上的比；只比谁短时骑在段里的先用
        let mut lent: Option<(Route, Ride, f64)> = None;
        if let Some((mid, dir, i)) = inner {
            let more = self.tidy.fee(mid, ask.start);
            let less = Ask {
                cut: ask.cut - more,
                ..*ask
            };
            match finder.find(g, heur.as_deref_mut(), &less) {
                Route::Path { cells, cost } => {
                    let k = cells.len() + 1 + i;
                    let ride = Ride { mid, dir, k };
                    let hold = ride.holds();
                    if !cells.iter().any(|c| hold.contains(c)) {
                        let cost = cost + more;
                        lent = Some((Route::Path { cells, cost }, ride, cost));
                    }
                }
                Route::Cut if more > 0.0 => {}
                r => return (r, None),
            }
        }
        if self.tidy == Tidy::OFF {
            if let Some((r, ride, _)) = lent {
                return (r, Some(ride));
            }
        }
        let cut = lent.as_ref().map_or(ask.cut, |q| q.2.min(ask.cut));
        let ask = &Ask {
            cut,
            ..*ask
        };
        let mut b = Berth {
            tap: self.tap,
            clash: &mut clash,
            mates: self.mates,
            tidy: self.tidy,
        };
        let (r, (mid, dir)) = finder.find_berth(g, heur, ask, &mut b);
        let Route::Path { cells, .. } = &r else {
            return match lent {
                Some((r, ride, _)) => (r, Some(ride)),
                None => (r, None),
            };
        };
        // 不在路上的在段里
        let k = cells.iter().position(|&c| c == mid);
        let k = k.unwrap_or_else(|| cells.len() - 1 + mid[0].abs_diff(x) as usize);
        (r, Some(Ride { mid, dir, k: k + 2 }))
    }
}

/// 留的位置里和别的并排的那几台骑在哪格
pub fn rows(l: &Layout, seats: &[Seat]) -> Vec<Cell> {
    let all: Vec<Mate> = seats.iter().filter_map(|s| s.mate(l)).collect();
    let row = all.iter().filter(|&&a| all.iter().any(|&b| abreast(a, b)));
    row.map(|a| a.0.map(f64::from)).collect()
}

/// 几条线留的位置合起来要空着的格
pub fn holds(l: &Layout, seats: &[Seat]) -> Vec<Cell> {
    seats.iter().flat_map(|s| s.holds(l)).collect()
}

/// 这个口接过来的线上要不要留：段头往里数第几格是第一个取料口（流向 dir、段头在 head 列）。
/// 不要留的（不喷；段里留了直带；第一个取放口不是吃增产的，喷涂机要放在它后面）None
pub fn first_tap(l: &Layout, coat: &Coat, leg: u32, head: f64, dir: f64) -> Option<i32> {
    let lg = &l.legs[leg as usize];
    if !matches!(lg.kind, LegKind::In(_)) || lg.spray().is_some() {
        return None;
    }
    let ch = l
        .chains
        .iter()
        .find(|c| matches!(c.parts.first(), Some(Part::Leg(i)) if *i == leg))?;
    if !coat.items.iter().any(|i| i.0 == ch.item_id.base()) {
        return None;
    }
    let si = lg.to()? as u32;
    let s = &l.segments[si as usize];
    if s.spray_gap.is_some() || s.split.is_some() {
        return None;
    }
    // 第一个吃增产的取料口之前不许有别的取放口（那样喷涂机放不下，或者要放在段里）
    let (mut first, mut other) = (i32::MAX, i32::MAX);
    for q in &l.sorter_list {
        let seg = q.seg_id.expect("分拣器要有段");
        if !ch
            .parts
            .iter()
            .any(|p| matches!(p, Part::Seg(i) if *i == seg))
        {
            continue;
        }
        let fin = q.io == Io::In && l.pos.get(&q.bid).is_some_and(|p| coat.to.contains(&p.gid));
        if !fin {
            other = 0;
        } else if seg == si {
            first = first.min(((q.col - head) * dir) as i32);
        }
    }
    (other == i32::MAX && first != i32::MAX).then_some(first)
}

/// 有没有哪条接过来的线要留（都留了直带的图不用）
pub fn wanted(l: &Layout, coat: &Coat) -> bool {
    l.legs.iter().any(|g| {
        let s = g.to().map(|s| &l.segments[s as usize]);
        let head = s.and_then(|s| Some((s.entry_x?, s.dir)));
        head.is_some_and(|(x, dir)| first_tap(l, coat, g.id, x, dir).is_some())
    })
}

/// 高纬度格子变窄：喷涂机放在哪格会碰工厂、站（同 coaters.rs 的 hits）。问过的记着
pub struct Clash {
    ew: f64,
    shops: LatProbe,
    /// 站心在 (0, 0) 的一座站
    station: LatProbe,
    seen: RefCell<HashMap<(i64, u8), bool>>,
    near: RefCell<HashMap<(i64, u8), bool>>,
}

const COATER: ItemId = ItemId(2313);

impl Clash {
    /// 不按纬度压窄的 None
    pub fn new(graph: &Graph, l: &Layout, coat: &Coat, kind: StationType) -> Option<Clash> {
        let ew = coat.ew.filter(|&e| e != 0.0)?;
        let mut shops = LatProbe::new(ew);
        shops.add_factories(graph, l);
        let mut station = LatProbe::new(ew);
        let id = if kind == StationType::Pls { 2103 } else { 2104 };
        station.add(ItemId(id), 0.0, 0.0, 0.0);
        Some(Clash {
            ew,
            shops,
            station,
            seen: RefCell::default(),
            near: RefCell::default(),
        })
    }
    /// 喷涂机在 c、带子朝第 d 个方向走时碰不碰工厂和 stations 里的站
    pub fn hits(&self, c: [i32; 3], d: u8, stations: &[[f64; 2]]) -> bool {
        debug_assert!(self.ew > 0.0);
        let [x, y, z] = c.map(f64::from);
        let [dx, dy] = DIRS[d as usize];
        let yaw = coater_yaw(-dx as f64, -dy as f64);
        let shop = *self
            .seen
            .borrow_mut()
            .entry((k3(x, y, z), d))
            .or_insert_with(|| self.shops.hits(COATER, x, y, z, yaw));
        shop || stations.iter().any(|s| {
            let (x, y) = (x - s[0], y - s[1]);
            x.abs() < 10.0
                && y.abs() < 10.0
                && *self
                    .near
                    .borrow_mut()
                    .entry((k3(x, y, z), d))
                    .or_insert_with(|| self.station.hits(COATER, x, y, z, yaw))
        })
    }
}
