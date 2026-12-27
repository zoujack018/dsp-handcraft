//! 喷涂机组、自动集装机、四向分流器找地方（src/plan/fold/coaters.js）。原来在哪（跟着行、跟着站挪过去）就先试哪，占着就一圈圈往外找最近的空处。
//!
//! 一台喷涂机骑在一条货带上（高度 k），背后那格高一层（k + 2）横过一条增产剂带。所以货带要直着穿过它：前后各一格都得空，
//! 再往外一格也得走得出去；增产剂那条要从一组的头上直着穿过，两头都得有出口。
use jsmath::round;

use crate::boxes::{Hits, COATER, FAN, PILER};
use crate::build::{Coat, Fail, Pile, Placed, Site};
use crate::model::{Base, Coater, Group, Model};
use crate::vertical::Vert;

const FAR: f64 = 14.0;
const FAN_TALL: i32 = 4; // 分流器四周低两层（4 个半层）都空着
pub const TURNS: [(i32, i32); 4] = [(1, 0), (-1, 0), (0, 1), (0, -1)];

/// 换个放法：跳过前几个能放的；喷涂机还有 flip 增产剂带反着走、lift 先试高处
#[derive(Clone, Copy, Default)]
pub struct Spot {
    pub skip: i32,
    pub flip: bool,
    pub lift: bool,
}
/// 每组喷涂机、每台集装机、每台分流器
#[derive(Clone, Default)]
pub struct Spots {
    pub groups: Vec<Spot>,
    pub pilers: Vec<Spot>,
    pub fans: Vec<Spot>,
}
impl Spots {
    pub fn new(b: &Base) -> Spots {
        let none = |n: usize| vec![Spot::default(); n];
        Spots { groups: none(b.groups.len()), pilers: none(b.pilers.len()), fans: none(b.fans.len()) }
    }
}

/// 从近到远的几格，太远的不要
pub fn around() -> Vec<(i32, i32)> {
    let far = |x: i32, y: i32| x.abs() as f64 + y.abs() as f64 * 1.05;
    let mut l: Vec<(i32, i32)> = (-14..=14).flat_map(|y| (-14..=14).map(move |x| (x, y))).filter(|&(x, y)| far(x, y) <= FAR).collect();
    l.sort_by(|a, b| far(a.0, a.1).total_cmp(&far(b.0, b.1)).then(a.cmp(b)));
    l
}

/// 找地方要看的
pub struct Look<'a> {
    pub p: &'a Model,
    pub v: &'a Vert,
    pub hits: &'a mut Hits,
    pub around: &'a [(i32, i32)],
    pub spots: &'a Spots,
    /// 离站多远也查（打磨时；不打磨要和 JS 一样，不查）
    pub strict: bool,
}

impl Look<'_> {
    fn row(&self, y: i32) -> i32 {
        round(self.v.map(&self.p.base, y as f64)) as i32
    }

    /// 给每组喷涂机找地方，占住格子，写进 site.group_at、site.coats。跟着站走的先放
    pub fn coaters(&mut self, site: &mut Site) -> Placed {
        let b = &*self.p.base;
        let mut order: Vec<usize> = (0..b.groups.len()).collect();
        order.sort_by_key(|&i| b.groups[i].station.is_none());
        for i in order {
            let g = &b.groups[i];
            let m0 = &g.members[0];
            let x0 = self.p.group_x[i];
            let y0 = match g.station {
                None => self.row(m0.y),
                Some(k) => self.v.station_y[k] + m0.y - b.stations[k].y,
            };
            let Spot { flip, .. } = self.spots.groups[i];
            let Some((x, y, k)) = self.group_spot(site, i, x0, y0) else {
                return Err(Fail { stuck_group: Some(i), ..Fail::new("喷涂机放不下", vec![(x0 as f64, y0 as f64)]) });
            };
            site.group_at[i] = (x, y, k, flip);
            for c in &g.members {
                let (x, y) = (x + c.x - m0.x, y + c.y - m0.y);
                site.coats[c.id] = Coat { x, y, k, back: c.back, under: site.arm(x, y) };
                claim(site, site.coats[c.id]);
            }
        }
        Ok(())
    }

    fn group_spot(&mut self, site: &Site, i: usize, x0: i32, y0: i32) -> Option<(i32, i32, i32)> {
        let g = &self.p.base.groups[i];
        let Spot { skip, flip, lift } = self.spots.groups[i];
        let mut levels = if g.k >= 2 { [2, 0] } else { [0, 2] }; // 骑地面带，还是骑第 1 层带：先照原来的
        if lift {
            levels.reverse();
        }
        let mut left = skip;
        let mut last = None; // 能放的没那么多，就放最后一处
        for k in levels {
            for &(dx, dy) in self.around {
                if !self.sits(site, g, x0 + dx, y0 + dy, k, flip, 0, g.ends_chain) {
                    continue;
                }
                last = Some((x0 + dx, y0 + dy, k));
                left -= 1;
                if left < 0 {
                    return last;
                }
            }
        }
        last
    }

    /// 一组的第一台放在 (x, y)、骑在高度 k 上、整组转 turn 个 90° 行不行。last：增产剂带到这组就完了
    pub fn sits(&mut self, site: &Site, g: &Group, x: i32, y: i32, k: i32, flip: bool, turn: usize, last: bool) -> bool {
        let m0 = &g.members[0];
        let off = |c: &Coater| turned((c.x - m0.x, c.y - m0.y), turn);
        if !g.members.iter().all(|c| {
            let (dx, dy) = off(c);
            self.coater_sits(site, g, c, x + dx, y + dy, k, turn)
        }) {
            return false;
        }
        // 增产剂带两头：进来的那格要空，后面还要接着走的话出去的那格也要空
        let ((bx, by), (dx, dy)) = (turned(m0.back, turn), turned(g.dir, turn));
        let z = off(&g.members[g.members.len() - 1]);
        let near = (x + bx - dx, y + by - dy);
        let far = (x + z.0 + bx + dx, y + z.1 + by + dy);
        let (enter, leave) = if flip { (far, near) } else { (near, far) };
        site.free(enter.0, enter.1, k + 2, 1) && (last || site.free(leave.0, leave.1, k + 2, 1))
    }

    fn coater_sits(&mut self, site: &Site, g: &Group, c: &Coater, x: i32, y: i32, k: i32, turn: usize) -> bool {
        let (bx, by) = turned(c.back, turn);
        // 高处的喷涂机只怕接半层带的手臂（抬得高），地面的什么手臂都怕
        let under_arm = |x: i32, y: i32| if k >= 2 { site.arm(x, y) == 2 } else { site.arm(x, y) > 0 };
        // 自己那格往上 4 个半层、背后 3 个、前面 2 个都要空
        if [(x, y, 4), (x + bx, y + by, 3), (x - bx, y - by, 2)].into_iter().any(|(x, y, tall)| !site.free(x, y, k, tall) || under_arm(x, y)) {
            return false;
        }
        // 骑在高处时，脚下三格不许有半层带
        if k > 0 && (site.half(x, y) || site.half(x + bx, y + by) || site.half(x - bx, y - by)) {
            return false;
        }
        // 货带进出：再往外一格也得走得通；那格要是站身，得是它自己要接的那座站
        for (x, y, st) in [(x + 2 * bx, y + 2 * by, c.around[0]), (x - 2 * bx, y - 2 * by, c.around[1])] {
            if !site.inside(x, y) {
                return false;
            }
            let own = st.is_some_and(|st| (site.stations[st].0 - x).abs().max((site.stations[st].1 - y).abs()) == 3);
            if site.blocked(x, y, k) && !own {
                return false;
            }
        }
        self.clear(site, COATER + (g.turn + turn) % 4, x, y)
    }

    /// 给每台自动集装机找地方：骑在地面带上，带子直着穿过它，前后各一格是它自己的。先试原来那格、原来的流向，再一圈圈往外找
    /// drawn：工厂、站都没动过，原来那格空着就行
    pub fn pilers(&mut self, site: &mut Site, drawn: bool) -> Placed {
        let b = &*self.p.base;
        for (i, p) in b.pilers.iter().enumerate() {
            let (x0, y0) = (self.p.piler_x[i], self.row(p.y));
            let mut left = self.spots.pilers[i].skip;
            let mut spot = None;
            'found: for &(dx, dy) in self.around {
                for d in std::iter::once(p.dir).chain(TURNS.into_iter().filter(|&d| d != p.dir)) {
                    let same = drawn && (dx, dy) == (0, 0) && d == p.dir && (-1..=1).zip(b.over).all(|(j, tall)| site.free(x0 + j * d.0, y0 + j * d.1, 0, tall));
                    if !same && !self.piler_sits(site, x0 + dx, y0 + dy, d) {
                        continue;
                    }
                    spot = Some(Pile { x: x0 + dx, y: y0 + dy, d, under: site.arm(x0 + dx, y0 + dy) }); // 能放的没那么多，就放最后一处
                    left -= 1;
                    if left < 0 {
                        break 'found;
                    }
                }
            }
            let Some(at) = spot else {
                return Err(Fail::new("自动集装机放不下", vec![(x0 as f64, y0 as f64)]));
            };
            site.piles[i] = at;
            piled(b.over, at).for_each(|(x, y, k)| site.fill(x, y, k));
            site.set_arm(at.x, at.y, 1);
        }
        Ok(())
    }

    pub fn piler_sits(&mut self, site: &Site, x: i32, y: i32, (dx, dy): (i32, i32)) -> bool {
        for (j, tall) in (-1..=1).zip(self.p.base.over) {
            let (x, y) = (x + j * dx, y + j * dy);
            if !site.free(x, y, 0, tall) || site.arm(x, y) > 0 {
                return false;
            }
        }
        // 再往外一格也得走得出去
        if !site.free(x - 2 * dx, y - 2 * dy, 0, 1) || !site.free(x + 2 * dx, y + 2 * dy, 0, 1) {
            return false;
        }
        self.clear(site, PILER + facing((dx, dy)), x, y)
    }

    /// 不碰工厂，也不碰站
    fn clear(&mut self, site: &Site, item: usize, x: i32, y: i32) -> bool {
        !self.hits.any(self.p, self.v, item, x, y) && !(self.strict && self.hits.station(&self.p.base, &site.stations, item, x, y))
    }

    /// 给每台四向分流器找地方：自己那格、上下左右四格都不许有别的带，四面都是口，接哪面走线时再定
    pub fn fans(&mut self, site: &mut Site) -> Placed {
        let b = &*self.p.base;
        for (i, &y) in b.fans.iter().enumerate() {
            let (x0, y0) = (self.p.fan_x[i], self.row(y));
            let mut left = self.spots.fans[i].skip;
            let mut found = None;
            for &(dx, dy) in self.around {
                let (x, y) = (x0 + dx, y0 + dy);
                if self.fan_sits(site, x, y) {
                    left -= 1;
                    if left < 0 {
                        found = Some((x, y));
                        break;
                    }
                }
            }
            let Some((x, y)) = found else {
                return Err(Fail::new("四向分流器放不下", vec![(x0 as f64, y0 as f64)]));
            };
            site.fans[i] = (x, y);
            site.solid(x, y);
            for (dx, dy) in TURNS {
                for k in 0..FAN_TALL {
                    site.fill(x + dx, y + dy, k);
                }
            }
        }
        Ok(())
    }

    fn fan_sits(&mut self, site: &Site, x: i32, y: i32) -> bool {
        if !site.free(x, y, 0, FAN_TALL) || site.arm(x, y) > 0 {
            return false;
        }
        let mut sides = 0;
        for (dx, dy) in TURNS {
            let (x, y) = (x + dx, y + dy);
            if site.inside(x, y) {
                if !site.free(x, y, 0, FAN_TALL) || site.arm(x, y) > 0 {
                    return false;
                }
                sides += 1;
            }
        }
        sides > 2 && !self.hits.any(self.p, self.v, FAN, x, y)
    }
}

/// 转 n 个 90°（喷涂机朝向 0、90、180、270 的背后是南、西、北、东）
pub fn turned((x, y): (i32, i32), n: usize) -> (i32, i32) {
    match n % 4 {
        0 => (x, y),
        1 => (y, -x),
        2 => (-x, -y),
        _ => (-y, x),
    }
}

/// 放下以后这几格别的带子不许进：自己那格 4 个半层、背后 3 个、前面 2 个；骑在高处时脚下的半层也不许
pub fn claimed(Coat { x, y, k, back: (bx, by), .. }: Coat) -> impl Iterator<Item = (i32, i32, i32)> {
    let up = [(x, y, 4), (x + bx, y + by, 3), (x - bx, y - by, 2)].into_iter().flat_map(move |(x, y, tall)| (0..tall).map(move |q| (x, y, k + q)));
    up.chain((-1..=1).filter(move |_| k > 0).map(move |j| (x + j * bx, y + j * by, 1)))
}
/// 集装机流向的几种，照朝向的编号排
pub const FLOWS: [(i32, i32); 4] = [(0, 1), (1, 0), (0, -1), (-1, 0)];
pub fn facing(d: (i32, i32)) -> usize {
    FLOWS.iter().position(|&q| q == d).unwrap_or(3)
}
/// 集装机放下以后别的带子不许进的格：前后各一格、自己那格，over 是各占几个半层
pub fn piled(over: [i32; 3], Pile { x, y, d, .. }: Pile) -> impl Iterator<Item = (i32, i32, i32)> {
    (-1..=1).zip(over).flat_map(move |(j, tall)| (0..tall).map(move |k| (x + j * d.0, y + j * d.1, k)))
}
fn claim(site: &mut Site, c: Coat) {
    claimed(c).for_each(|(x, y, k)| site.fill(x, y, k));
    site.set_arm(c.x, c.y, 1);
}
