//! 游戏建造盒碰不碰（src/emit/latitude.js 的 solidOf、solidsMeet、ballMeets）和接好站以后的纬度补查（stations.js 的 stationClash）。
use crate::power::PowerOpts;
use crate::shared::zone_ew;
use data::rules::geometry::turn_yaw;
use data::{game_boxes, narrowest_ew, GameBox, ItemId, BELT_BALL, CELL_M, LEVEL_M};
use model::layout::Layout;
use model::options::StationType;
use model::Graph;

/// solidOf：一座建筑的建造盒转到蓝图朝向（z 米）
#[derive(Clone, Debug, PartialEq)]
pub struct Solid {
    pub z: f64,
    pub boxes: Vec<GameBox>,
}

/// 蓝图坐标是单精度浮点；正好贴着不算撞
const EPS: f64 = 1e-3;

fn turned(b: &GameBox, yaw: f64) -> GameBox {
    let p = turn_yaw(yaw, [b.x0, b.y0]);
    let q = turn_yaw(yaw, [b.x1, b.y1]);
    GameBox {
        x0: p[0].min(q[0]),
        x1: p[0].max(q[0]),
        y0: p[1].min(q[1]),
        y1: p[1].max(q[1]),
        z0: b.z0,
        z1: b.z1,
    }
}

/// solidOf({ itemId, localOffset: [{ z }], yaw: [yaw] })：没有建造盒的 None。z 是层，yaw 是 0、90、180、270
pub fn solid_of(id: ItemId, z: f64, yaw: f64) -> Option<Solid> {
    Some(Solid {
        z: z * LEVEL_M,
        boxes: game_boxes(id)?.iter().map(|b| turned(b, yaw)).collect(),
    })
}

/// solidsMeet(s, t, dx, dy)：t 比 s 往东 dx、往北 dy（格）时建造盒交不交叠
pub fn solids_meet(s: &Solid, t: &Solid, dx: f64, dy: f64) -> bool {
    s.boxes.iter().any(|a| {
        t.boxes.iter().any(|c| {
            !(s.z + a.z1 <= t.z + c.z0 + EPS
                || t.z + c.z1 <= s.z + a.z0 + EPS
                || a.y1 <= dy + c.y0 + EPS
                || dy + c.y1 <= a.y0 + EPS
                || a.x1 <= dx + c.x0 + EPS
                || dx + c.x1 <= a.x0 + EPS)
        })
    })
}

/// ballMeets(s, dx, dy, z)：带子（第 z 层）的碰撞球碰不碰建筑 s 的建造盒
pub fn ball_meets(s: &Solid, dx: f64, dy: f64, z: f64) -> bool {
    let bz = z * LEVEL_M + BELT_BALL.lift;
    let far = (BELT_BALL.r - 0.01) * (BELT_BALL.r - 0.01);
    s.boxes.iter().any(|a| {
        let ex = (a.x0 - dx).max(0.0).max(dx - a.x1) * CELL_M;
        let ey = (a.y0 - dy).max(0.0).max(dy - a.y1) * CELL_M;
        let ez = (s.z + a.z0 - bz).max(0.0).max(bz - (s.z + a.z1));
        ex * ex + ey * ey + ez * ez < far
    })
}

/// stationClash(L, opt) 返回的那个判断：只补东西向压窄后才撞站的格
pub struct StationClash {
    station: Solid,
    turned: bool,
    k: f64,
}

/// stationClash：没有站、不按纬度区排时 None。竖排时布局的 y 是东西向
pub fn station_clash(graph: &Graph, l: &Layout, opt: &PowerOpts) -> Option<StationClash> {
    if l.stations.is_empty() {
        return None;
    }
    station_clash_of(graph, l, opt)
}

/// 同 [`station_clash`]，不看布局里有没有站（站位由调用方给）
pub fn station_clash_of(graph: &Graph, l: &Layout, opt: &PowerOpts) -> Option<StationClash> {
    let ew = match &opt.zone {
        Some(z) => z.ew,
        None => zone_ew(graph, &l.pos)?,
    };
    if ew == 0.0 {
        return None;
    }
    let turned = opt.ew_axis_y;
    let k = if opt.zone.as_ref().is_some_and(|z| z.free) {
        ew.max(narrowest_ew(if turned { l.width } else { l.height }))
    } else {
        ew
    };
    let id = if l.station_type == Some(StationType::Pls) {
        ItemId(2103)
    } else {
        ItemId(2104)
    };
    Some(StationClash {
        station: solid_of(id, 0.0, 0.0).expect("物流站有建造盒"),
        turned,
        k,
    })
}

impl StationClash {
    /// 压窄以后，布局的 x、y 两个方向各是几倍
    pub fn narrow(&self) -> [f64; 2] {
        if self.turned {
            [1.0, self.k]
        } else {
            [self.k, 1.0]
        }
    }
    /// b 比站往东 dx、往北 dy（布局坐标）时，压窄以后撞、不压不撞
    pub fn hits(&self, b: &Solid, dx: f64, dy: f64) -> bool {
        let (x, y) = if self.turned {
            (dx, dy * self.k)
        } else {
            (dx * self.k, dy)
        };
        solids_meet(&self.station, b, x, y) && !solids_meet(&self.station, b, dx, dy)
    }
}

/// latProbe：东西向压到 ew 倍时，候选位置的建造盒撞不撞已有的建筑
pub struct LatProbe {
    ew: f64,
    at: Vec<([f64; 2], Solid)>,
}

/// JS 按这么大的块分格，只查相邻的几块
const TILE: f64 = 12.0;

impl LatProbe {
    pub fn new(ew: f64) -> LatProbe {
        LatProbe { ew, at: Vec::new() }
    }
    /// 一座朝北的建筑；没有建造盒的不算
    pub fn add(&mut self, id: ItemId, x: f64, y: f64, z: f64) {
        self.at.extend(solid_of(id, z, 0.0).map(|s| ([x, y], s)));
    }
    /// 布局里的工厂（叠着的每层都算）
    pub fn add_factories(&mut self, graph: &Graph, l: &Layout) {
        for q in l.pos.values() {
            let g = graph.group(q.g);
            for &x in &q.centers {
                for lv in 0..(g.levels.max(1.0) as u32) {
                    let y = l.row_cy[q.row as usize];
                    self.add(ItemId(g.factory_id), x, y, lv as f64 * g.level_z);
                }
            }
        }
    }
    pub fn hits(&self, id: ItemId, x: f64, y: f64, z: f64, yaw: f64) -> bool {
        self.meets(&solid_of(id, z, yaw).expect("要有建造盒"), x, y, self.ew)
    }
    /// 建造盒 s 放在 (x, y)、东西向压到 e 倍时撞不撞
    pub fn meets(&self, s: &Solid, x: f64, y: f64, e: f64) -> bool {
        self.meets_at(s, x, y, [e, 1.0])
    }
    /// 同上，布局的 x、y 两个方向各压到几倍（竖排时布局的 y 是东西向）
    pub fn meets_at(&self, s: &Solid, x: f64, y: f64, [ex, ey]: [f64; 2]) -> bool {
        let near = |a: f64, b: f64| ((a / TILE).floor() - (b / TILE).floor()).abs() <= 1.0;
        self.at.iter().any(|([tx, ty], t)| {
            near(x, *tx)
                && near(y, *ty)
                && s.boxes.iter().any(|a| {
                    t.boxes.iter().any(|c| {
                        !(s.z + a.z1 <= t.z + c.z0 + EPS
                            || t.z + c.z1 <= s.z + a.z0 + EPS
                            || y * ey + a.y1 <= ty * ey + c.y0 + EPS
                            || ty * ey + c.y1 <= y * ey + a.y0 + EPS
                            || x * ex + a.x1 <= tx * ex + c.x0 + EPS
                            || tx * ex + c.x1 <= x * ex + a.x0 + EPS)
                    })
                })
        })
    }
}
