//! 配电站、喷涂机和工厂碰不碰（src/plan/fold/boxes.js）：照游戏的建造盒和实测的余量。最后还有独立检查把关，这里先挡掉
use crate::model::{Base, GameBox, Model, Sides};
use crate::vertical::Vert;
use crate::Kit;

const EPS: f64 = 1e-3;
const SLACK: f64 = 0.002; // 东西向最窄的一格再往小里取一点

/// 建筑 b 在建筑 a 的 (dx, dy) 处，两台的建造盒碰不碰
fn clash(a: &[GameBox], b: &[GameBox], dx: f64, dy: f64, ew: f64) -> bool {
    a.iter().any(|p| b.iter().any(|q| p.z1 > q.z0 + EPS && q.z1 > p.z0 + EPS && dy + q.y0 < p.y1 - EPS && dy + q.y1 > p.y0 + EPS && dx * ew + q.x0 < p.x1 - EPS && dx * ew + q.x1 > p.x0 + EPS))
}

/// 工厂的碰撞体四边加上实测的余量，配电站 3×3 不能伸进来
struct Padded {
    x0: f64,
    x1: f64,
    y0: f64,
    y1: f64,
}
impl Padded {
    fn new([sx, sy, w, h]: [f64; 4], cx: f64, cy: f64, m: Sides<f64>) -> Padded {
        let (x, y) = (cx + sx, cy + sy);
        Padded { x0: x - w / 2.0 - m.left, x1: x + w / 2.0 + m.right, y0: y - h / 2.0 - m.below, y1: y + h / 2.0 + m.above }
    }
    /// 3×3 的配电站中心在 (x, y)，伸没伸进来
    fn hit(&self, x: f64, y: f64) -> bool {
        x - 1.5 < self.x1 - 1e-6 && self.x0 < x + 1.5 - 1e-6 && y - 1.5 < self.y1 - 1e-6 && self.y0 < y + 1.5 - 1e-6
    }
}

/// 原来就有的（或开洞放的）供电设施中心在 (x, y)，是不是贴着哪台工厂了
pub fn power_too_tight(p: &Model, v: &Vert, x: i32, y: i32) -> bool {
    let b = &*p.base;
    let Some(power) = &b.power else { return false };
    b.rows.iter().zip(&v.cy).any(|(r, &cy)| {
        (cy - y).abs() <= 9
            && r.machines().any(|m| {
                let (g, cx) = (b.kind(m), p.cx[m]);
                if (cx - x).abs() > 9 {
                    return false;
                }
                let (fx, fy) = (x as f64, y as f64);
                clash(&g.boxes, &power.boxes, fx - cx as f64, fy - cy as f64, b.given) || (power.r > 0 && g.margin.is_some_and(|m| Padded::new(g.collider, cx as f64, cy as f64, m).hit(fx, fy)))
            })
    })
}

const STAMP_X: i32 = 12; // 工厂碍着供电的那一圈不会超过这么多格
const STAMP_Y: i32 = 10;
/// 走完线要补供电设施时用：第 m 台工厂（中心在 (cx, cy)）碍着它周围哪几格。配电站比上面多一条——规划器给它让的那几列也不进
fn stamp(b: &Base, m: usize, cx: i32, cy: i32) -> Vec<(i32, i32)> {
    let Some(power) = &b.power else { return Vec::new() };
    let g = b.kind(m);
    let narrow = b.ew - SLACK;
    let none = Sides { left: 0.0, right: 0.0, below: 0.0, above: 0.0 };
    let pad = Padded::new(g.collider, cx as f64, cy as f64, g.margin.unwrap_or(none));
    let near = |x: i32, y: i32| clash(&g.boxes, &power.boxes, x as f64 - cx as f64, y as f64 - cy as f64, narrow);
    let blocks = |x: i32, y: i32| {
        if power.r == 0 {
            return (cx - x).abs() < 8 && (cy - y).abs() < 6 && near(x, y);
        }
        pad.hit(x as f64, y as f64)
            || (x + 1 >= cx - g.half - g.pad.left && x - 1 <= cx + g.half + g.pad.right && y + 1 > cy - g.below - 1 && y - 1 < cy + g.above + 1)
            || ((cx - x).abs() < 10 && (cy - y).abs() < 8 && near(x, y))
    };
    (-STAMP_Y..=STAMP_Y).flat_map(|dy| (-STAMP_X..=STAMP_X).map(move |dx| (dx, dy))).filter(|&(dx, dy)| blocks(cx + dx, cy + dy)).collect()
}

impl Kit {
    /// 供电设施中心放哪几格会贴着工厂：w×h 的格子，1 是不行。同一种工厂碍着的那一圈样子都一样，算一次盖章用
    pub fn machine_mask(&mut self, p: &Model, v: &Vert, mask: &mut Vec<u8>) {
        let b = &*p.base;
        let (w, h) = (p.w, v.h);
        mask.clear();
        mask.resize((w * h) as usize, 0);
        self.stamps.resize(b.kinds.len(), None);
        for (r, &cy) in b.rows.iter().zip(&v.cy) {
            for m in r.machines() {
                let cx = p.cx[m];
                for &(dx, dy) in self.stamps[b.kind_of[m]].get_or_insert_with(|| stamp(b, m, cx, cy)).iter() {
                    let (x, y) = (cx + dx, cy + dy);
                    if x >= 0 && y >= 0 && x < w && y < h {
                        mask[(y * w + x) as usize] = 1;
                    }
                }
            }
        }
    }
}

/// 会骑在带上的几样东西：喷涂机、集装机按朝向（÷ 90）各一种，分流器一种
pub const COATER: usize = 0;
pub const PILER: usize = 4;
pub const FAN: usize = 8;
const RX: i32 = 7;
const RY: i32 = 6;
const RW: i32 = 2 * RX + 1;
/// 物流站的建造盒（gamedata.js 的 GAME_BOXES，两种一样），比什么都高
const STATION: [GameBox; 2] = [
    GameBox { x0: -3.183, x1: 3.183, y0: -2.188, y1: 2.188, z0: 0.0, z1: 26.0 },
    GameBox { x0: -2.188, x1: 2.188, y0: -3.183, y1: 3.183, z0: 0.0, z1: 26.0 },
];
/// 这几样东西放在一种工厂（最后一种是物流站）的 (dx, dy) 处碰不碰（boxes.js 的 hitsMachine，不管高度，偏严）。只和差几格有关，用到的算一次
#[derive(Default)]
pub struct Hits(Vec<Option<Box<[bool]>>>);
impl Hits {
    fn table(b: &Base, kind: usize, item: usize) -> Box<[bool]> {
        const GAP: f64 = 0.02;
        let (boxes, ew) = b.kinds.get(kind).map_or((&STATION[..], b.ew), |g| (&g.boxes[..], g.ew));
        let turn = |q: &GameBox| match item % 4 {
            0 => (q.x0, q.x1, q.y0, q.y1),
            1 => (q.y0, q.y1, -q.x1, -q.x0),
            2 => (-q.x1, -q.x0, -q.y1, -q.y0),
            _ => (-q.y1, -q.y0, q.x0, q.x1),
        };
        let hit = |dx: i32, dy: i32| {
            let (dx, dy) = (dx as f64 * (ew - SLACK), dy as f64);
            b.items[item / 4].iter().any(|q| {
                let (x0, x1, y0, y1) = turn(q);
                boxes.iter().any(|a| dx + x0 < a.x1 + GAP && dx + x1 > a.x0 - GAP && dy + y0 < a.y1 + GAP && dy + y1 > a.y0 - GAP)
            })
        };
        (0..RW * (2 * RY + 1)).map(|i| hit(i % RW - RX, i / RW - RY)).collect()
    }
    /// 中心放在 (x, y) 碰不碰哪台工厂
    pub fn any(&mut self, p: &Model, v: &Vert, item: usize, x: i32, y: i32) -> bool {
        let b = &*p.base;
        self.0.resize((b.kinds.len() + 1) * 9, None);
        b.rows.iter().zip(&v.cy).any(|(r, &cy)| {
            (cy - y).abs() <= RY
                && r.machines().any(|m| {
                    let (kind, dx) = (b.kind_of[m], x - p.cx[m]);
                    dx.abs() <= RX && self.0[kind * 9 + item].get_or_insert_with(|| Hits::table(b, kind, item))[((y - cy + RY) * RW + dx + RX) as usize]
                })
        })
    }
    /// 碰不碰哪座站：纬度高了格子变窄，紧挨着站左右两边的会撞。JS 不看这条，等独立检查退回来
    pub fn station(&mut self, b: &Base, stations: &[(i32, i32)], item: usize, x: i32, y: i32) -> bool {
        let kind = b.kinds.len();
        self.0.resize((kind + 1) * 9, None);
        stations.iter().map(|s| (x - s.0, y - s.1)).any(|(dx, dy)| {
            dx.abs() <= RX && dy.abs() <= RY && self.0[kind * 9 + item].get_or_insert_with(|| Hits::table(b, kind, item))[((dy + RY) * RW + dx + RX) as usize]
        })
    }
}
