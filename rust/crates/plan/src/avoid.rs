//! 块外的物流站（src/plan/avoid.js）：选站位时（搜索估的空地 holes.rs、靠左侧的站列 layout/ports.js、接站）把它们当成已经放了的站，两站照样要隔开。
//! 跨线蓝图排线北那块时用（plan/crossline.js 的 seamAvoid）。
use data::{station_span, STATION_GAP, STATION_GAP_PLS};
use model::options::{AvoidStation, StationType};

/// avoidClash 返回的那个判断（JS 是闭包 (x, y) => 挡了没）
#[derive(Clone, Debug, PartialEq)]
pub struct Clash {
    /// 每座块外的站：x、y、和它至少要隔的距离
    pts: Vec<(f64, f64, f64)>,
    ew: f64,
}

/// avoidClash(avoid, type, ew)：块外的站挡不挡这块的一座 ty 站。两座都是行星内物流站时要 STATION_GAP_PLS，不然 STATION_GAP；
/// 距离按 stationSpan（东西向乘 ew）。JS 里块外的站不写 type 当星际站，这里 AvoidStation 的 type 必有（没写的读成 Ils）
pub fn avoid_clash(avoid: &[AvoidStation], ty: Option<StationType>, ew: f64) -> Clash {
    let pls = ty == Some(StationType::Pls);
    Clash {
        pts: avoid
            .iter()
            .map(|p| {
                let gap = if pls && p.kind == StationType::Pls {
                    STATION_GAP_PLS
                } else {
                    STATION_GAP
                };
                (p.x, p.y, gap)
            })
            .collect(),
        ew,
    }
}

impl Clash {
    /// 这块的站放在 (x, y) 挡了没（按块外的站的先后查，碰到一座就停，同 JS 的 some）
    pub fn hits(&self, x: f64, y: f64) -> bool {
        self.pts
            .iter()
            .any(|&(px, py, gap)| station_span(px - x, py - y, self.ew) < gap)
    }
}
