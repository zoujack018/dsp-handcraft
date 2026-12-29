//! 物流站（src/plan/stations.js）：接站的选项、给供电让位（clearStubs）、翘曲器格（storeWarpers）。接站本身在 attach.rs，寻路在 path.rs。
use super::cells::{k2, k3, HashSet};
use super::coords::{crop_to_content, translate_layout};
use super::path::{
    dir_index, obstacles, port_dir, with_finder, Ask, Grid, Route, Rows, CLIMB, TURN,
};
use super::seats::{holds, Coat, Seat};
use crate::power::PowerOpts;
use crate::shared::{gap_end, zone_ew};
use data::rules::power::{in_disk_band, PowerType};
use data::rules::station::STATION_PORTS;
use data::{disk_reach, power_cells, DiskReach, ItemId, SUBSTATION, WARPER};
use model::ids::{ItemKey, RealItem};
use model::layout::{Cell, Io, Layout, PowerReserve, Site, StationItem, StationRole};
use model::options::{AvoidStation, PowerKind, StationSlots, StationType};
use model::Graph;

/// 一座站几个物品格（stations.js 的 stationSlots）
pub fn station_slots(kind: Option<StationType>) -> usize {
    match kind {
        Some(StationType::Pls) => 4,
        _ => 5,
    }
}

/// 站的槽位安排，加上要留的增产剂（JS 的 { ...station.slots, proItem }）
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Slots {
    pub base: Option<StationSlots>,
    pub pro_item: Option<u32>,
}

/// attachStations 的选项（默认值见 stations.js 的 attachStations0）
#[derive(Clone, Debug)]
pub struct AttachOpts<'a> {
    pub kind: StationType,
    pub stack: f64,
    pub max_width: Option<f64>,
    pub max_height: Option<f64>,
    pub max_level: i32,
    pub site_limit: usize,
    /// 预留的格（source 的坐标）、是哪种设施
    pub reserve: &'a [[f64; 2]],
    pub reserve_item: Option<ItemId>,
    /// 预留的塔位挡住了一座站时，挪开塔位接，接完马上重新选一组。None 不挪
    pub towers: Option<Towers<'a>>,
    pub slots: Slots,
    pub split: bool,
    /// 就近分组、站位散开挑（跨线图的一块，有几百格长）
    pub near: bool,
    /// 绕一圈有几格：跨线的块快占满一圈时，最西边和最东边的站会碰头
    pub ring: Option<f64>,
    pub keep: i32,
    pub heur: bool,
    pub avoid: &'a [AvoidStation],
    pub west: &'a [RealItem],
    /// 哪些带要喷：接过来的线上替喷涂机留位置（ctx.attachCoat）。None 照旧不管
    pub coat: Option<Coat<'a>>,
    /// 换个先后接：0 照旧（近的先接）；别的按它打乱一座站里各口的先后，双数再把几座站的先后也打乱
    pub shuffle: u64,
}

/// 接站中途重新选塔位要的
#[derive(Clone, Copy, Debug)]
pub struct Towers<'a> {
    /// 预留的那一组（source 的坐标）
    pub nodes: &'a [Site],
    pub power: PowerKind,
    pub kind: PowerType,
    pub opts: &'a PowerOpts,
}

/// 接不上时往里记（attachStations 的 fail）
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Stuck {
    pub levels: i32,
    pub wired: bool,
}

/// clearStubs 的选项
#[derive(Clone, Debug, PartialEq)]
pub struct ClearOpts {
    /// 跨线的块：重接的线不许出行数上限（max_height）
    pub fence: bool,
    pub kind: PowerKind,
    pub item_id: ItemId,
    pub keep: usize,
    pub max_level: i32,
    pub max_width: Option<f64>,
    pub max_height: Option<f64>,
}

/// clearStubs 的两种返回（JS 的 { layout }、{ failed }；null 是外面的 None）
#[derive(Clone, Debug, PartialEq)]
pub enum Cleared {
    Layout(Box<Layout>),
    Failed(u32),
}

/// clearStubs(source, nodes, opts)：站的接线压着 nodes 这组设施位的，拆了绕开重接。站位、站口、接到带子的哪一头都不变。
/// seats 是接站时替喷涂机留的位置：别的线让开，自己带着留的位置的那条算挪不了
pub fn clear_stubs(
    graph: &Graph,
    source: &Layout,
    nodes: &[Site],
    o: &ClearOpts,
    seats: &[Seat],
) -> Option<Cleared> {
    /// 四周留几格给接线绕（最后裁掉没用到的）
    const PAD: f64 = 4.0;
    let mut l = source.clone();
    translate_layout(&mut l, PAD, PAD);
    l.width += 2.0 * PAD;
    l.height += 2.0 * PAD;
    let sites: Vec<Site> = nodes
        .iter()
        .map(|n| Site {
            x: n.x + PAD,
            y: n.y + PAD,
        })
        .collect();
    // 设施占的格（不分高度）和卫星配电站顶盘那一圈里顶盘那几层
    let mut taken: HashSet<i64> = HashSet::default();
    let mut ring: HashSet<i64> = HashSet::default();
    let r = disk_reach(zone_ew(graph, &l.pos).unwrap_or(1.0));
    for n in &sites {
        taken.extend(
            power_cells(o.item_id, n.x, n.y)
                .iter()
                .map(|c| k2(c[0], c[1])),
        );
        if o.item_id == SUBSTATION {
            disk_ring(n, r, o.max_level, |x, y, z| {
                ring.insert(k3(x, y, z));
            });
        }
    }
    let hits = |c: &Cell| taken.contains(&k2(c[0], c[1])) || ring.contains(&k3(c[0], c[1], c[2]));
    let mut moves: Vec<usize> = Vec::new();
    for (i, leg) in l.legs.iter().enumerate() {
        if let (Some(stub), Some(_)) = (leg.stub(), leg.station()) {
            if stub.iter().skip(o.keep).any(hits) {
                moves.push(i);
            }
        }
    }
    let stub = |l: &Layout, i: usize| l.legs[i].stub().expect("接着站").to_vec();
    // 站口那几格压着设施位的挪不了
    if moves.is_empty()
        || moves
            .iter()
            .any(|&i| stub(&l, i).iter().take(o.keep).any(hits))
    {
        return None;
    }
    let mut obs = obstacles(graph, &l);
    for st in &l.stations {
        body_cells(st.x, st.y, |x, y| {
            obs.solid.insert(k2(x, y));
        });
    }
    obs.solid.extend(&taken);
    obs.belts.extend(&ring);
    obs.belts
        .extend(holds(&l, seats).iter().map(|c| k3(c[0], c[1], c[2])));
    // 要挪的先都拆掉（站口那几格留着），再一条条重接：短的先接
    for &i in &moves {
        for c in stub(&l, i).iter().skip(o.keep) {
            obs.belts.remove(&k3(c[0], c[1], c[2]));
        }
    }
    let mut g = Grid::new(&obs, l.width as i32, l.height as i32, o.max_level);
    let cap = o.max_height.filter(|_| o.fence);
    let mut rows = cap.and_then(|m| Rows::new(PAD, source.height, m));
    moves.sort_by_key(|&i| (stub(&l, i).len(), i));
    for i in moves {
        if seats.iter().any(|s| s.leg == i as u32) {
            return Some(Cleared::Failed(i as u32));
        }
        let leg = &l.legs[i];
        let p = l
            .ports
            .iter()
            .find(|q| q.leg == Some(i as u32))
            .expect("接站的高架有口");
        let q = &STATION_PORTS[leg.station().expect("接着站").slot as usize];
        // 终点和过了终点链往哪走，同接站
        let end_dir = if !leg.direct() {
            port_dir(p, leg)
        } else if leg.gap().is_some() {
            let e = gap_end(l.lab_gaps.as_deref().unwrap_or(&[]), leg);
            dir_index(-e.dx, -e.dy)
        } else {
            let seg = |s: Option<i32>| &l.segments[s.expect("接着段") as usize];
            let d = if p.kind == Io::In {
                seg(leg.to()).dir
            } else {
                -seg(leg.from()).dout
            };
            dir_index(d, 0.0)
        };
        let mut cells = stub(&l, i);
        cells.truncate(o.keep);
        let start = cells.pop().expect("站口那几格").map(|v| v as i32);
        let ask = Ask {
            start,
            end: [p.x as i32, p.y as i32, 0],
            start_dir: dir_index(q.nx, q.ny).expect("站口朝四个方向之一"),
            end_dir,
            ignore: &[g.at(start[0], start[1], start[2])],
            cut: f64::INFINITY,
            also: &[],
            budget: usize::MAX,
            climb: CLIMB,
            turn: TURN,
            lean: 1.0,
        };
        if let Some(r) = &rows {
            r.fence(&mut g);
        }
        let Route::Path { cells: path, .. } = with_finder(|f| f.find(&g, None, &ask)) else {
            return Some(Cleared::Failed(i as u32));
        };
        if let Some(r) = &mut rows {
            r.cover(&path);
        }
        cells.extend(path[..path.len() - 1].iter().map(|c| c.map(|v| v as f64)));
        for c in cells.iter().skip(o.keep) {
            let i = g.at(c[0] as i32, c[1] as i32, c[2] as i32);
            g.belts[i] = true;
        }
        l.legs[i].set_stub(Some(cells));
    }
    l.power_reserve = Some(PowerReserve {
        kind: o.kind.as_str().to_string(),
        item_id: Some(o.item_id.0),
        nodes: sites,
    });
    crop_to_content(graph, &mut l);
    let over = |v: f64, lim: Option<f64>| lim.is_some_and(|m| m != 0.0 && v > m);
    if over(l.width, o.max_width) || over(l.height, o.max_height) {
        return None;
    }
    Some(Cleared::Layout(Box::new(l)))
}

/// 站身 7×7 的每一格
pub(crate) fn body_cells(x: f64, y: f64, mut f: impl FnMut(f64, f64)) {
    for dx in -3..=3 {
        for dy in -3..=3 {
            f(x + dx as f64, y + dy as f64);
        }
    }
}

/// 卫星配电站的顶盘比底座宽一圈：那一圈里顶盘高度的那几层带子过不去（到第 top 层）
pub(crate) fn disk_ring(n: &Site, r: DiskReach, top: i32, mut f: impl FnMut(f64, f64, f64)) {
    for z in (1..=top).map(f64::from).filter(|&z| in_disk_band(z)) {
        let mut dx = -r.x;
        while dx <= r.x {
            let mut dy = -r.y;
            while dy <= r.y {
                f(n.x + dx, n.y + dy, z);
                dy += 1.0;
            }
            dx += 1.0;
        }
    }
}

/// storeWarpers(L)：每座站存一格空间翘曲器
pub fn store_warpers(l: &mut Layout) {
    let cap = station_slots(l.station_type);
    let mut notes = Vec::new();
    for (k, st) in l.stations.iter_mut().enumerate() {
        if st.items.iter().any(|it| it.item_id == ItemKey(WARPER.0)) {
            continue;
        }
        if st.items.len() < cap {
            st.items.push(StationItem {
                item_id: ItemKey(WARPER.0),
                role: StationRole::Warper,
            });
        } else {
            notes.push(format!(
                "物流站 {} 满了，放不下翘曲器格：它的运输船不用翘曲器（照样能跑，远路慢）",
                k + 1
            ));
        }
    }
    l.warper_notes = Some(notes);
}
