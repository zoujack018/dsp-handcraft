//! 喷涂机、增产剂带、自动集装机（src/plan/addons.js 的 addAddons）。这里是总流程和两边共用的「这一格能不能放」；
//! 带上集装和给集装机让位在 pilers.rs，喷涂机和增产剂带在 coaters.rs。
use super::cells::{k2, HashMap, HashSet};
use super::coords::translate_layout;
use super::lat::{
    solid_of, solids_meet, station_clash, station_clash_of, LatProbe, Solid, StationClash,
};
use super::path::{abreast, dir_index, Mate, Tidy};
use super::power::ROW_RAD;
use super::{coaters, pilers};
use crate::power::{Ew, PowerOpts};
use crate::spray::spray_gap_cells;
use data::rules::piler::PILER_OVER;
use data::{ItemId, SPRAY_LEVELS};
use model::chain::ChainTiles;
use model::golden::Value;
use model::graph::Graph;
use model::ids::{ItemKey, RealItem};
use model::layout::{Cell, Layout, LegKind, Part, Piler, Side, Station};
use model::options::StationType;

/// addAddons 的选项
#[derive(Clone, Copy)]
pub struct AddonOpts<'a> {
    /// 共享翘曲器、不止一座站：增产剂不去占那一格
    pub keep_warper: bool,
    pub spray: u32,
    pub spray_items: &'a [ItemKey],
    pub spray_to: &'a [String],
    pub coater_ew: Option<f64>,
    pub pile: bool,
    pub stack_cap: f64,
    pub sorter_stack: f64,
    /// 没带宽长上限的那份
    pub power_options: &'a PowerOpts,
    /// 集装机放不下时挪不挪头顶的高架
    pub room: bool,
    /// 挪之前替供电记预留位
    pub room_reserve: Option<&'a dyn Fn(&mut Layout)>,
    /// 增产剂带不许绕到图外面（四周不留空）
    pub inside: bool,
    /// 跨线的块：下面、上面最多各绕出去几行（离上限还差的那几行）。None 照旧各留两行
    pub rows: Option<[f64; 2]>,
    /// 跨线的块：过线的那几种，段头拼的时候才接出去，不知道从哪边来
    pub joined: &'a [RealItem],
    /// 接站的增产剂带先定串法再铺（coaters/plan.rs），最多铺几回；0 是照旧就近接
    pub plan: u32,
    /// 一条增产剂带每分钟最多运几个（没有上限是 ∞）
    pub line_cap: f64,
    /// 喷涂机、增产剂带走得整不整齐
    pub tidy: Tidy,
    /// 接站时并排留好的几台骑在哪格
    pub pins: &'a [Cell],
    /// 不接站时用四向分流器分路，只开一个口（ctx.sprayFan）
    pub fan: bool,
    /// 说明里物品的叫法
    pub names: &'a Names,
}

/// 物品的名字（JS 那边随活带过来：读进来的模组数据里也有物品）
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Names(pub HashMap<RealItem, String>);

impl Names {
    /// { 物品号: 名字 }；没有就是空的
    pub fn from_value(v: Option<&Value>) -> Result<Names, String> {
        let mut out = Names::default();
        for (k, name) in v.and_then(Value::as_obj).into_iter().flatten() {
            let id = k.parse().map_err(|_| format!("names 的键 {k}"))?;
            let name = name.as_str().ok_or_else(|| format!("names 的 {k}"))?;
            out.0.insert(RealItem(id), name.to_string());
        }
        Ok(out)
    }
    pub fn of(&self, id: ItemKey) -> String {
        let real = id.real();
        self.0
            .get(&real)
            .cloned()
            .unwrap_or_else(|| id.0.to_string())
    }
}

/// stackChain(L, ch, cap)：产物带里运的超过单条带运力 cap 的
pub(super) fn stack_chain(l: &Layout, ch: usize, cap: f64) -> bool {
    let parts = &l.chains[ch].parts;
    // 原料：站口出来的是叠好的，不在这里集装
    if let Some(Part::Leg(k)) = parts.first() {
        if matches!(l.legs[*k as usize].kind, LegKind::In(_)) {
            return false;
        }
    }
    let rate = parts
        .iter()
        .filter_map(|p| match p {
            Part::Seg(s) => Some(l.segments[*s as usize].rate),
            Part::Leg(_) | Part::Gap(_) => None,
        })
        .fold(0.0, jsmath::max);
    rate > cap + 1e-6
}

/// needsStacking(L, stackCap, sorterStack)
pub fn needs_stacking(l: &Layout, stack_cap: f64, sorter_stack: f64) -> bool {
    stack_cap > 0.0 && (0..l.chains.len()).any(|i| stack_chain(l, i, stack_cap * sorter_stack))
}

/// 第 k 格和前后两格在一条直线上、同一层
pub(super) fn straight(t: &[Cell], k: usize) -> bool {
    if k == 0 || k + 1 >= t.len() {
        return false;
    }
    let (a, b, c) = (t[k - 1], t[k], t[k + 1]);
    if a[2] != b[2] || c[2] != b[2] {
        return false;
    }
    let (dx, dy) = (b[0] - a[0], b[1] - a[1]);
    dx.abs() + dy.abs() == 1.0 && c[0] - b[0] == dx && c[1] - b[1] == dy
}

/// 图上哪些格放得了喷涂机、集装机
pub(super) struct Env<'a> {
    pub names: &'a Names,
    pub tiles: Vec<ChainTiles>,
    /// 分拣器接带子的格
    pub sorters: HashSet<i64>,
    /// 分拣器横穿的格（整根）
    pub span: HashSet<i64>,
    /// 每格有带子的层（高于地面的）
    pub levels: HashMap<i64, Vec<f64>>,
    pub used: HashSet<i64>,
    /// 喷涂机的空当：集装机不去占
    pub gaps: HashSet<i64>,
    pub stations: Vec<[f64; 2]>,
    clash: Option<StationClash>,
    /// 要放集装机时：工厂、物流站的建造盒，和要按哪几种格宽查。集装机让开它们，也让开别的集装机（game-rules 第 98 条）
    shops: Option<(LatProbe, Widths)>,
    /// 集装机的建造盒，朝东、西、北、南
    boxes: [Solid; 4],
    pub pilers: Vec<Piler>,
}

impl Env<'_> {
    /// 重数每格头顶有哪几层带子
    pub fn scan_air(&mut self) {
        self.levels.clear();
        for t in &self.tiles {
            for c in t.main.iter().chain(t.extra.iter().flatten()) {
                if c[2] > 0.0 {
                    self.levels.entry(k2(c[0], c[1])).or_default().push(c[2]);
                }
            }
        }
    }
    pub fn near_station(&self, x: f64, y: f64) -> bool {
        self.stations
            .iter()
            .any(|s| (s[0] - x).abs() <= 3.0 && (s[1] - y).abs() <= 3.0)
    }
    /// 除了头顶有没有高架，别的都能放
    pub fn bare(&self, x: f64, y: f64) -> bool {
        let k = k2(x, y);
        !self.sorters.contains(&k)
            && !self.near_station(x, y)
            && !self.used.contains(&k)
            && !self.gaps.contains(&k)
    }
    pub fn free(&self, x: f64, y: f64) -> bool {
        self.bare(x, y) && !self.levels.contains_key(&k2(x, y))
    }
    /// 建造盒 b 放在 (x, y) 碰不碰已经放下的集装机
    pub fn meets_piler(&self, b: &Solid, x: f64, y: f64) -> bool {
        let Some((_, widths)) = &self.shops else {
            return false;
        };
        self.pilers.iter().any(|p| {
            let d = dir_index(p.dx, p.dy).expect("直带朝四个方向之一");
            widths.any(y, |[ex, ey]| {
                solids_meet(&self.boxes[d as usize], b, (x - p.x) * ex, (y - p.y) * ey)
            })
        })
    }
    /// 集装机放得进第 k 格：直的，建造盒不碰工厂、物流站和已经放下的集装机，按纬度压窄以后也不碰
    pub fn piler_fits(&self, m: &[Cell], k: usize) -> bool {
        if !straight(m, k) {
            return false;
        }
        let Some((probe, widths)) = &self.shops else {
            return true;
        };
        let [x, y, _] = m[k];
        let d = dir_index(m[k + 1][0] - x, m[k + 1][1] - y).expect("直带朝四个方向之一");
        let b = &self.boxes[d as usize];
        if widths.any(y, |e| probe.meets_at(b, x, y, e)) || self.meets_piler(b, x, y) {
            return false;
        }
        let Some(clash) = &self.clash else {
            return true;
        };
        !self
            .stations
            .iter()
            .any(|s| clash.hits(b, x - s[0], y - s[1]))
    }
    /// 集装机放在第 k 格时，前后那两格头顶的带子够不够高
    pub fn piler_sides(&self, m: &[Cell], k: usize) -> bool {
        [(k - 1, PILER_OVER[0]), (k + 1, PILER_OVER[2])]
            .iter()
            .all(|&(i, over)| {
                let at = self.levels.get(&k2(m[i][0], m[i][1]));
                !at.is_some_and(|v| v.iter().any(|&z| z < over))
            })
    }
    /// 第 k 格放一台集装机，流向第 k + 1 格
    pub fn add_piler(&mut self, chain: usize, item_id: ItemKey, m: &[Cell], k: usize) {
        let [x, y, _] = m[k];
        self.pilers.push(Piler {
            chain: chain as u32,
            x,
            y,
            dx: m[k + 1][0] - x,
            dy: m[k + 1][1] - y,
            item_id,
        });
    }
}

/// 布局里各条带逐格
pub(super) fn all_tiles(l: &Layout) -> Vec<ChainTiles> {
    l.chains.iter().map(|ch| l.chain_tiles(ch)).collect()
}

/// 集装机按多宽的格查撞不撞
enum Widths {
    /// 跨线图的一块：第 y 行是从赤道数第几行（加上 y）、一圈几格
    Rows { first: f64, cells: f64 },
    /// 别的图：赤道的格，和压到要贴的那一片最窄的格（x、y 两个方向各几倍，不按纬度排时没有）
    Both(Option<[f64; 2]>),
}

impl Widths {
    /// 第 y 行用得上的格宽里有没有一种让 hit 成立（给它布局的 x、y 两个方向各压到几倍）
    fn any(&self, y: f64, hit: impl Fn([f64; 2]) -> bool) -> bool {
        match *self {
            Widths::Rows { first, cells } => {
                hit([jsmath::cos((first + y) * ROW_RAD) * 1000.0 / cells, 1.0])
            }
            Widths::Both(narrow) => hit([1.0, 1.0]) || narrow.is_some_and(hit),
        }
    }
}

/// 按哪几种格宽查，趁图还没替增产剂带加高时算（同 JS 的 stationSquash）：最窄的格按图高查表，加高了会查到别的档。
/// 跨线图的一块每一行在哪个纬度是定的，独立检查按各行真实的位置查（emit/check.js 的 placedClashes），这里往窄的那边多算一行
fn widths_of(graph: &Graph, l: &Layout, o: &AddonOpts) -> Option<Widths> {
    if !o.pile && o.stack_cap == 0.0 {
        return None;
    }
    Some(match o.power_options.ew {
        Some(Ew::Cross { line, south, cells }) => Widths::Rows {
            first: if south { line - l.height } else { line } + 2.0,
            cells,
        },
        _ => Widths::Both(station_clash_of(graph, l, o.power_options).map(|c| c.narrow())),
    })
}

/// 工厂、物流站的建造盒
fn shop_probe(graph: &Graph, l: &Layout) -> LatProbe {
    let mut p = LatProbe::new(1.0);
    p.add_factories(graph, l);
    let station = if l.station_type == Some(StationType::Pls) {
        ItemId(2103)
    } else {
        ItemId(2104)
    };
    for s in &l.stations {
        p.add(station, s.x, s.y, 0.0);
    }
    p
}

/// addAddons(L, opts)：直接改 l
pub fn add_addons(graph: &Graph, l: &mut Layout, o: &AddonOpts) {
    l.pilers = Some(Vec::new());
    l.coaters = Some(Vec::new());
    l.pro_lines = Some(Vec::new());
    l.addon_notes = Some(Vec::new());
    l.spray_missed = Some(0.0);
    if o.spray == 0 && !o.pile && o.stack_cap == 0.0 {
        return;
    }
    let eff = SPRAY_LEVELS.get(o.spray as usize).and_then(Option::as_ref);
    let clash = if o.pile || o.stack_cap != 0.0 {
        station_clash(graph, l, o.power_options)
    } else {
        None
    };
    let mut widths = widths_of(graph, l, o);
    if eff.is_some() {
        // 四周各留两格给增产剂带绕路（不接站时左右三格，喷涂机骑在入口往外接的几节上），最后裁掉没用到的。
        // 伸到负坐标的直带空当一并挪回来
        let (mut nx, mut ny) = (0.0f64, 0.0f64);
        for t in all_tiles(l) {
            for c in t.main.iter().chain(t.extra.iter().flatten()) {
                nx = nx.min(c[0]);
                ny = ny.min(c[1]);
            }
        }
        let (mx, my) = match (o.inside, l.stations.is_empty()) {
            (true, _) => (0.0, 0.0),
            (false, false) => (2.0, 2.0),
            (false, true) => (3.0, 2.0),
        };
        // 跨线的块离上限还差几行就最多留几行，不许绕到上限外面
        let [low, top] = match (o.inside, o.rows) {
            (false, Some(rows)) => rows,
            _ => [my, my],
        };
        translate_layout(l, mx - nx, low - ny);
        // 线南的顶行挨着分割线，下面加几行都不动它：行号照旧。线北的从底行数起，下面真加了就都往北挪，照加满算
        if let (Some(Widths::Rows { first, .. }), Some(Ew::Cross { south: true, .. })) =
            (&mut widths, &o.power_options.ew)
        {
            *first -= low - ny;
        }
        l.width += 2.0 * mx - nx;
        l.height += low + top - ny;
    }
    let mut env = Env {
        names: o.names,
        tiles: all_tiles(l),
        sorters: HashSet::default(),
        span: HashSet::default(),
        levels: HashMap::default(),
        used: HashSet::default(),
        gaps: HashSet::default(),
        stations: l.stations.iter().map(|s| [s.x, s.y]).collect(),
        clash,
        shops: widths.map(|w| (shop_probe(graph, l), w)),
        boxes: [90.0, 270.0, 0.0, 180.0]
            .map(|yaw| solid_of(ItemId(2040), 0.0, yaw).expect("集装机有建造盒")),
        pilers: Vec::new(),
    };
    for s in &l.sorter_list {
        let p = &l.pos[&s.bid];
        let g = graph.group(p.g);
        let y0 = l.row_cy[p.row as usize]
            + match s.side {
                Side::Top => g.edge_above,
                Side::Bottom => -g.edge_below,
            };
        let y1 = l.segments[s.seg_id.expect("分拣器要有段") as usize].y;
        env.sorters.insert(k2(s.col, y1));
        let mut y = y0.min(y1);
        while y <= y0.max(y1) {
            env.span.insert(k2(s.col, y));
            y += 1.0;
        }
    }
    for g in l.lab_gaps.iter().flatten() {
        env.sorters.extend(g.taps.iter().map(|t| k2(g.x, t.y)));
    }
    env.scan_air();
    if eff.is_some() {
        for s in l.segments.iter().filter(|s| s.spray_gap.is_some()) {
            env.gaps
                .extend(spray_gap_cells(s).into_iter().map(|x| k2(x, s.y)));
        }
    }
    let mut notes: Vec<String> = Vec::new();
    super::hurt::forget(&["belt"]);
    // 运的超过一条带的产物带上集装：先放，出线前的集装机、喷涂机都让开这几格
    if needs_stacking(l, o.stack_cap, o.sorter_stack) {
        let short = pilers::stack(graph, l, &mut env, o, &mut notes);
        if !short.is_empty() {
            notes.push(short.clone());
            l.stack_short = Some(short);
        }
    }
    if o.pile {
        pile_exits(l, &mut env, &mut notes);
    }
    if let Some(eff) = eff {
        coaters::spray(graph, l, &mut env, o, eff, &mut notes);
        l.pilers = Some(env.pilers);
        crop(graph, l);
    } else {
        l.pilers = Some(env.pilers);
    }
    l.addon_notes = Some(notes);
    // 集装机那一格拆成两节带子
    l.belts += l.pilers.as_ref().map_or(0, Vec::len) as f64;
    l.area = l.width * l.height;
}

/// pile：每条成品带出线之前放一台集装机，挑离出口最近能放的那格
fn pile_exits(l: &Layout, env: &mut Env, notes: &mut Vec<String>) {
    let mut missed = Vec::new();
    for ci in 0..env.tiles.len() {
        let t = &env.tiles[ci];
        if t.out_station.is_none() && !t.out_port {
            continue;
        }
        let m = t.main.clone();
        let item = l.chains[ci].item_id;
        let at = (1..m.len().saturating_sub(1)).rev().find(|&k| {
            env.piler_fits(&m, k) && env.free(m[k][0], m[k][1]) && env.piler_sides(&m, k)
        });
        match at {
            Some(k) => {
                env.add_piler(ci, item, &m, k);
                env.used.insert(k2(m[k][0], m[k][1]));
            }
            None => missed.push(env.names.of(item)),
        }
    }
    if !missed.is_empty() {
        notes.push(format!(
            "产物「{}」出线前没有能放自动集装机的直带，没集装",
            missed.join("、")
        ));
    }
}

/// 裁掉没用到的边（带数不重数）
fn crop(graph: &Graph, l: &mut Layout) {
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
        for &c in &p.centers {
            include(c - hw, cy - g.body_below);
            include(c + hw, cy + g.body_above);
        }
    }
    for s in &l.stations {
        include(s.x - 3.0, s.y - 3.0);
        include(s.x + 3.0, s.y + 3.0);
    }
    for t in all_tiles(l) {
        for c in t.main.iter().chain(t.extra.iter().flatten()) {
            include(c[0], c[1]);
        }
    }
    for p in &l.ports {
        include(p.x, p.y);
    }
    for c in l.pro_lines.iter().flatten().flat_map(|p| &p.cells) {
        include(c[0], c[1]);
    }
    translate_layout(l, -x0, -y0);
    l.width = x1 - x0 + 1.0;
    l.height = y1 - y0 + 1.0;
}

/// 第 chain 条链上的东西是不是从站里（或者图外）送来的，不是图里做出来的
pub(super) fn from_outside(l: &Layout, chain: usize) -> bool {
    let first = l.chains[chain].parts.first();
    matches!(first, Some(Part::Leg(i)) if matches!(l.legs[*i as usize].kind, LegKind::In(_)))
}

/// 喷涂机和增产剂带有多不整齐：原料的离最近的站几格、有没有并排的、带子高架几格、拐几个弯，照 [`Tidy`] 各项算
pub fn mess(l: &Layout, t: &Tidy) -> f64 {
    let coaters = l.coaters.as_deref().unwrap_or(&[]);
    let mates: Vec<Mate> = coaters
        .iter()
        .filter_map(|c| {
            let d = dir_index(c.x - c.ix, c.y - c.iy)?;
            Some(([c.x as i32, c.y as i32, c.z as i32], d))
        })
        .collect();
    let mut sum = 0.0;
    for (i, &m) in mates.iter().enumerate() {
        let [x, y, z] = m.0.map(f64::from);
        let far = |s: &Station| ((s.x - x).abs().max((s.y - y).abs()) - 5.0).max(0.0);
        let near = l.stations.iter().map(far).fold(f64::INFINITY, f64::min);
        if near.is_finite() && from_outside(l, coaters[i].chain as usize) {
            sum += t.near * near;
        }
        sum += t.tall * z;
        let row = (0..mates.len()).any(|j| j != i && abreast(mates[j], m));
        if !row {
            sum += t.lone;
        }
    }
    for q in l.pro_lines.as_deref().unwrap_or(&[]) {
        sum += q.cells.iter().map(|c| c[2] * t.climb).sum::<f64>();
        let flat = q.cells.windows(2).filter(|w| w[0][2] == w[1][2]);
        let dirs: Vec<_> = flat.map(|w| [w[1][0] - w[0][0], w[1][1] - w[0][1]]).collect();
        sum += dirs.windows(2).filter(|w| w[0] != w[1]).count() as f64 * t.turn;
    }
    sum
}
