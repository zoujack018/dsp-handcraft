//! 供电里搜索要用的估算（src/plan/power.js 的 powerScale、powerBands，和它们要的 occupancy 那一截 mark）。
//! 放供电设施（placePower、fitPlacement、addPower、markDisk）是后处理，在 finish/power.rs。
//! mark 只移了搜索时布局里会有的东西：后处理才有的 proLines、coaters、pilers、站的 proSlot 这里没有，finish/power.rs 另有一份全的。
use model::golden::fast::IndexMap;

use data::rules::power::{power_reach, power_spec, PowerType, ReachOpts};
use data::{
    lat_zone_named, power_hugs, station_ew_x, substation_pad, widest_ew, zone_power_pad,
    FactoryKind, GroupGeo, ItemId, LatBand, LatZoneKey, Zone, ZoneTag, STATION_CLEAR, STATION_EW,
    SUBSTATION,
};
use model::conv::Dict;
use model::golden::Value;
use model::graph::{Graph, Group};
use model::ids::GroupIdx;
use model::layout::{Chain, Ext, LabGap, Leg, LegKind, Lonely, Part, PowerPlan, Segment, Side};
use model::options::{Opt, PowerKind};

use crate::sorters::{PosView, SideY, SorterPlan};

/// 一行 0.36°
const ROW_RAD: f64 = (2.0 * std::f64::consts::PI) / 1000.0;

/// model 的供电方式换成 data 的
pub fn power_type(k: PowerKind) -> PowerType {
    match k {
        PowerKind::Tesla => PowerType::Tesla,
        PowerKind::Substation => PowerType::Substation,
    }
}

/// opt.ew：东西向一格是赤道一格的几倍（一个数），或跨线的一块（分割线是第 line 行的北沿，south 时这块顶在线上往南排，那条带一圈 cells 格）
#[derive(Clone, Debug, PartialEq)]
pub enum Ew {
    Num(f64),
    Cross { line: f64, south: bool, cells: f64 },
}

/// 供电的选项：score.js、powerholes.js 传的 { ...opt.powerOptions, maxWidth: opt.maxWidth, maxHeight: opt.maxHeight }。
/// 只留 powerScale、powerReach、powerBands 读的键；JS 的 undefined、null 是 None
#[derive(Clone, Debug, Default, PartialEq)]
pub struct PowerOpts {
    pub ew: Option<Ew>,
    /// 纬度区（latZone / freeZone / crossBands 的带）；JS 里是假值时 None
    pub zone: Option<Zone>,
    /// ewAxis === 'y'：布局排完整张转 90°，东西向是布局的 y、图高是布局的宽
    pub ew_axis_y: bool,
    pub max_width: Option<f64>,
    pub max_height: Option<f64>,
    /// powerReach 的 cellM、coverMargin、linkMargin
    pub reach: ReachOpts,
    /// 工厂本体外一律不多算
    pub row_gaps: bool,
    /// 站的接线（leg.stub）除了站口那 STUB_KEEP 格都当空地
    pub skip_stubs: bool,
    /// 挪不了的接线（L.legs 的下标）
    pub keep_stubs: Option<Vec<u32>>,
    /// 跨线图的一块：挨着分割线几行先不放卫星配电站的中心（只有放供电时看，finish/power.rs）
    pub seam_clear: bool,
}

/// JS 的真假
fn truthy(v: &Value) -> bool {
    match v {
        Value::Undef | Value::Null => false,
        Value::Bool(b) => *b,
        Value::Num(x) => *x != 0.0 && !x.is_nan(),
        Value::Str(s) => !s.is_empty(),
        _ => true,
    }
}

fn num_of(v: &Value, what: &str) -> Result<f64, String> {
    v.as_num()
        .ok_or_else(|| format!("powerOptions.{what} 要是数，实际是{}", v.kind()))
}

/// 选项的表（JS 对象的属性）：键 → 值
trait Lookup {
    fn get(&self, k: &str) -> Option<&Value>;
}

impl Lookup for IndexMap<String, Value> {
    fn get(&self, k: &str) -> Option<&Value> {
        IndexMap::get(self, k)
    }
}

/// route() 给的 { ...opt.powerOptions, maxWidth: opt.maxWidth, maxHeight: opt.maxHeight }：不复制 powerOptions，查的时候先看盖上的两个键
struct RouteEntries<'a> {
    base: &'a Dict<Value>,
    max_width: Value,
    max_height: Value,
}

impl Lookup for RouteEntries<'_> {
    fn get(&self, k: &str) -> Option<&Value> {
        match k {
            "maxWidth" => Some(&self.max_width),
            "maxHeight" => Some(&self.max_height),
            _ => self.base.get(k),
        }
    }
}

/// 没有、undefined、null 是 None，别的要是数
fn opt_num(m: &impl Lookup, k: &str) -> Result<Option<f64>, String> {
    match m.get(k) {
        None | Some(Value::Undef) | Some(Value::Null) => Ok(None),
        Some(v) => num_of(v, k).map(Some),
    }
}

/// powerReach 的解构默认值只在 undefined 时生效：没有、undefined 是 None；null 报错（JS 会拿 null 当 0 去算）
fn reach_num(m: &impl Lookup, k: &str) -> Result<Option<f64>, String> {
    match m.get(k) {
        None | Some(Value::Undef) => Ok(None),
        Some(Value::Null) => Err(format!("powerOptions.{k} 是 null（JS 当 0 算，这里不收）")),
        Some(v) => num_of(v, k).map(Some),
    }
}

/// 纬度区：latZone 的 key，或 latZone / freeZone / crossBands 的带（只读 widestEW 要的几样，别的照抄）
fn zone_of(v: &Value) -> Result<Zone, String> {
    if let Some(k) = v.as_str() {
        return lat_zone_named(k).map_err(|e| e.to_string());
    }
    let m = v
        .as_obj()
        .ok_or_else(|| format!("powerOptions.zone 要是纬度区，实际是{}", v.kind()))?;
    let get = |k: &str| m.get(k).ok_or_else(|| format!("powerOptions.zone 缺 {k}"));
    let num = |k: &str| get(k).and_then(|v| num_of(v, &format!("zone.{k}")));
    let key = get("key")?
        .as_str()
        .ok_or("powerOptions.zone.key 要是字符串")?;
    let key = match LatZoneKey::parse(key) {
        Some(k) => ZoneTag::Zone(k),
        None => ZoneTag::Band(
            key.strip_prefix("band")
                .and_then(|i| i.parse().ok())
                .ok_or_else(|| format!("不认识的纬度区 {key}"))?,
        ),
    };
    let bands = get("bands")?
        .as_arr()
        .ok_or("powerOptions.zone.bands 要是数组")?
        .iter()
        .map(|b| {
            let n = |k: &str| {
                b.get(k)
                    .ok_or_else(|| format!("纬度带缺 {k}"))
                    .and_then(|v| num_of(v, k))
            };
            Ok(LatBand {
                lo: n("lo")?,
                hi: n("hi")?,
                cells: n("cells")?,
            })
        })
        .collect::<Result<Vec<_>, String>>()?;
    Ok(Zone {
        key,
        name: get("name")?.as_str().unwrap_or_default().to_string(),
        bands,
        rows: num("rows")?,
        cells: num("cells")?,
        ew: num("ew")?,
        from: num("from")?,
        to: num("to")?,
        free: m.get("free").is_some_and(truthy),
    })
}

impl PowerOpts {
    /// 从 JS 的对象读（标准答案里的样子）。不认识的键不管（powerScale、powerBands 不读）
    pub fn from_value(v: &Value) -> Result<PowerOpts, String> {
        let m = v
            .as_obj()
            .ok_or_else(|| format!("供电的选项要是对象，实际是{}", v.kind()))?;
        Self::from_entries(m)
    }

    /// route() 的 opt：{ ...opt.powerOptions, maxWidth: opt.maxWidth, maxHeight: opt.maxHeight }
    pub fn of_route(o: &Opt) -> Result<PowerOpts, String> {
        let n = |x: Option<f64>| x.map_or(Value::Null, Value::Num);
        Self::from_entries(&RouteEntries {
            base: &o.power_options,
            max_width: n(o.max_width),
            max_height: n(o.max_height),
        })
    }

    fn from_entries(m: &impl Lookup) -> Result<PowerOpts, String> {
        // opt.ew ?? null：数，或 { line, side, cells }
        let ew = match m.get("ew") {
            None | Some(Value::Undef) | Some(Value::Null) => None,
            Some(Value::Num(x)) => Some(Ew::Num(*x)),
            Some(e @ (Value::Obj(_) | Value::Rec(_))) => {
                let n = |k: &str| {
                    e.get(k)
                        .ok_or_else(|| format!("powerOptions.ew 缺 {k}"))
                        .and_then(|v| num_of(v, &format!("ew.{k}")))
                };
                Some(Ew::Cross {
                    line: n("line")?,
                    south: e.get("side").and_then(Value::as_str) == Some("south"),
                    cells: n("cells")?,
                })
            }
            Some(v) => {
                return Err(format!(
                    "powerOptions.ew 要是数或 {{line, side, cells}}，实际是{}",
                    v.kind()
                ))
            }
        };
        let zone = match m.get("zone") {
            Some(z) if truthy(z) => Some(zone_of(z)?),
            _ => None,
        };
        let keep_stubs = match m.get("keepStubs") {
            None | Some(Value::Undef) | Some(Value::Null) => None,
            Some(Value::Set(xs)) => Some(
                xs.iter()
                    .map(|x| match x.as_num() {
                        Some(n) if n >= 0.0 && n.fract() == 0.0 => Ok(n as u32),
                        _ => Err("powerOptions.keepStubs 要是高架段下标的 Set".to_string()),
                    })
                    .collect::<Result<_, _>>()?,
            ),
            Some(v) => {
                return Err(format!(
                    "powerOptions.keepStubs 要是 Set，实际是{}",
                    v.kind()
                ))
            }
        };
        Ok(PowerOpts {
            ew,
            zone,
            ew_axis_y: m.get("ewAxis").and_then(Value::as_str) == Some("y"),
            max_width: opt_num(m, "maxWidth")?,
            max_height: opt_num(m, "maxHeight")?,
            reach: ReachOpts {
                cell_m: reach_num(m, "cellM")?,
                cover_margin: reach_num(m, "coverMargin")?,
                link_margin: reach_num(m, "linkMargin")?,
            },
            row_gaps: m.get("rowGaps").is_some_and(truthy),
            skip_stubs: m.get("skipStubs").is_some_and(truthy),
            keep_stubs,
            seam_clear: m.get("seamClear").and_then(Value::as_bool) == Some(true),
        })
    }
}

/// powerScale(type, L, opt, grow)：覆盖、连接按 (kx·dx)² + (ky·dy)² ≤ r² 判，返回 [kx, ky]：东西向那一维是 ex（不小于 1），另一维 1。
/// ew 给了按它；没给按纬度区（widestEW，图高的两头各算一次取大的）；都没有是 [1, 1]。
/// 图高按 L（width、height 传进来）；grow 时把供电往外加的地也算上（上下各一条设施边长，限长时不超过上限）。JS 的 grow 默认 true
pub fn power_scale(
    ty: PowerType,
    width: f64,
    height: f64,
    opt: &PowerOpts,
    grow: bool,
) -> [f64; 2] {
    if opt.ew.is_none() && opt.zone.is_none() {
        return [1.0, 1.0];
    }
    let turned = opt.ew_axis_y;
    let h = if turned { width } else { height };
    let cap = if turned {
        opt.max_width
    } else {
        opt.max_height
    };
    let mut top = h;
    if grow {
        top = h + 2.0 * power_spec(ty).size;
        if let Some(c) = cap.filter(|c| *c > 0.0) {
            top = jsmath::max(h, jsmath::min(top, c));
        }
    }
    let ex = match &opt.ew {
        Some(Ew::Num(e)) => *e,
        Some(Ew::Cross { line, south, cells }) => {
            jsmath::cos((if *south { line - top } else { *line }) * ROW_RAD) * 1000.0 / cells
        }
        None => {
            let z = opt.zone.as_ref().expect("没有 ew 时有纬度区");
            jsmath::max(widest_ew(z, h), widest_ew(z, top))
        }
    };
    let ex = jsmath::max(1.0, ex);
    if turned {
        [1.0, ex]
    } else {
        [ex, 1.0]
    }
}

/// 站的接线从站口起的头几格挪不了（给供电让位时也照样算占着）
pub const STUB_KEEP: usize = 3;

/// 布局外四周留的余量（余量外的格一律当空）
const M: f64 = 24.0;

/// 被占格子的位图（不分高度）：第 x 列记在第 x + M 列，第 gy·gw + gx 格是第几位。JS 是 Uint8Array，非整数的下标读写都落空，这里照样
pub(crate) struct Grid {
    /// 每个字 64 格；末尾多一个字，跨字取的时候不用另看出没出界（总是 0）
    bits: Vec<u64>,
    /// 一共几格
    n: usize,
    gw: f64,
    gh: f64,
    /// 图宽、图长是整数时每行几格（总是这样），不然 0：坐标是整数的格不用再按 f64 算下标
    wide: usize,
}

impl Grid {
    pub(crate) fn new(w: f64, h: f64) -> Grid {
        Grid::with(Vec::new(), w, h)
    }
    /// 借一块旧的缓冲（清成全 0 再用）
    fn with(mut bits: Vec<u64>, w: f64, h: f64) -> Grid {
        let gw = w + 2.0 * M;
        let gh = h + 2.0 * M;
        let n = (gw * gh).max(0.0) as usize;
        bits.clear();
        bits.resize(n / 64 + 2, 0);
        let whole = is_int(gw) && is_int(gh) && gw > 0.0 && gh > 0.0;
        Grid {
            bits,
            n,
            gw,
            gh,
            wide: if whole { gw as usize } else { 0 },
        }
    }
    #[inline]
    fn idx(&self, gx: f64, gy: f64) -> Option<usize> {
        let i = gy * self.gw + gx;
        (i.fract() == 0.0 && i >= 0.0 && i < self.n as f64).then_some(i as usize)
    }
    #[inline]
    fn set(&mut self, i: usize) {
        self.bits[i >> 6] |= 1 << (i & 63);
    }
    /// 第 a 格到第 b 格（a ≤ b < n）
    #[inline]
    fn fill(&mut self, a: usize, b: usize) {
        let (wa, wb) = (a >> 6, b >> 6);
        let (lo, hi) = (u64::MAX << (a & 63), u64::MAX >> (63 - (b & 63)));
        if wa == wb {
            self.bits[wa] |= lo & hi;
            return;
        }
        self.bits[wa] |= lo;
        self.bits[wa + 1..wb].fill(u64::MAX);
        self.bits[wb] |= hi;
    }
    /// add(x, y)
    #[inline]
    pub(crate) fn add(&mut self, x: f64, y: f64) {
        let gx = x + M;
        let gy = y + M;
        if gx >= 0.0 && gy >= 0.0 && gx < self.gw && gy < self.gh {
            let (cx, cy) = (gx as usize, gy as usize);
            if self.wide > 0 && cx as f64 == gx && cy as f64 == gy {
                self.set(cy * self.wide + cx);
            } else if let Some(i) = self.idx(gx, gy) {
                self.set(i);
            }
        }
    }
    /// 第 i 格起往后 64 格（第 i 格在最低位；出界的那几格读成 0，同 on 的出界当空）
    #[inline]
    fn word(&self, i: usize) -> u64 {
        let (w, s) = (i >> 6, i & 63);
        let lo = self.bits.get(w).map_or(0, |b| b >> s);
        if s == 0 {
            return lo;
        }
        lo | self.bits.get(w + 1).map_or(0, |b| b << (64 - s))
    }
    /// a..=b 里第一个空格（不是 1 的，出界的也算），没有时 None。一次看 64 格
    fn first_free(&self, a: usize, b: usize) -> Option<usize> {
        let mut i = a;
        while i <= b {
            let free = !self.word(i);
            if free != 0 {
                let j = i + free.trailing_zeros() as usize;
                return (j <= b).then_some(j);
            }
            i += 64;
        }
        None
    }
    /// a..=b 里最后一个空格（a ≤ b），没有时 None
    fn last_free(&self, a: usize, b: usize) -> Option<usize> {
        let mut end = b; // 这一轮看 end − 63 ..= end（不到 a 的部分不算）
        loop {
            let lo = end.saturating_sub(63).max(a);
            let free = !self.word(lo) & (u64::MAX >> (63 - (end - lo)));
            if free != 0 {
                return Some(lo + 63 - free.leading_zeros() as usize);
            }
            if lo == a {
                return None;
            }
            end = lo - 1;
        }
    }
    /// y 从 ya 起每次加 1、小于 yb 的每一格都 add(x, y)：x 那一半的判断只做一次
    fn add_col(&mut self, x: f64, ya: f64, yb: f64) {
        let gx = x + M;
        if !(gx >= 0.0 && gx < self.gw) {
            return;
        }
        if self.wide > 0 && is_int(gx) && is_int(ya) && is_int(yb) {
            let (a, b) = (jsmath::max(ya + M, 0.0), jsmath::min(yb + M, self.gh));
            let mut i = a as usize * self.wide + gx as usize;
            for _ in a as usize..b.max(0.0) as usize {
                self.set(i);
                i += self.wide;
            }
            return;
        }
        let mut y = ya;
        while y < yb {
            let gy = y + M;
            if gy >= 0.0 && gy < self.gh {
                if let Some(i) = self.idx(gx, gy) {
                    self.set(i);
                }
            }
            y += 1.0;
        }
    }
    /// 一串格子 [x, y, …]
    pub(crate) fn cells(&mut self, cs: &[[f64; 3]]) {
        for c in cs {
            self.add(c[0], c[1]);
        }
    }
    /// line(x0, x1, y)：第 y 行 x0..x1 这几格（起点和行号是整数时整段直接写，别的一格一格 add，同 JS）
    pub(crate) fn line(&mut self, x0: f64, x1: f64, y: f64) {
        let gy = y + M;
        if !is_int(x0) || !is_int(gy) {
            let mut x = x0;
            while x <= x1 {
                self.add(x, y);
                x += 1.0;
            }
            return;
        }
        if gy < 0.0 || gy >= self.gh {
            return;
        }
        let o = gy * self.gw;
        let mut gx = jsmath::max(x0 + M, 0.0);
        let b = jsmath::min(x1 + M, self.gw - 1.0);
        // 一格一格写的是 o + gx、o + gx + 1、……、o + ⌊b⌋（gx 是整数）里 < 长度的那些：两头是整数时就是连着的一段
        // （gx > b 时 ia > ib，一格也不写）
        let (ia, ib) = (o + gx, o + b.floor());
        if is_int(ia) && is_int(ib) {
            let last = jsmath::min(ib, self.n as f64 - 1.0);
            if ia <= last {
                self.fill(ia as usize, last as usize);
            }
            return;
        }
        while gx <= b {
            let i = o + gx;
            if i < self.n as f64 {
                self.set(i as usize);
            }
            gx += 1.0;
        }
    }
    /// y 从 ya 起每次加 1 到 yb 的每一行都 line(x0, x1, y)。起点是整数时两头先裁到图里，每行就是连着的一段
    fn rect(&mut self, x0: f64, x1: f64, ya: f64, yb: f64) {
        if self.wide == 0 || !is_int(x0) || !is_int(ya) || !(x1 - x0 < 1e6 && yb - ya < 1e6) {
            let mut y = ya;
            while y <= yb {
                self.line(x0, x1, y);
                y += 1.0;
            }
            return;
        }
        let a = (x0 + M).max(0.0);
        let b = (x1 + M).floor().min(self.gw - 1.0);
        let ga = (ya + M).max(0.0);
        let gb = (yb + M).floor().min(self.gh - 1.0);
        if !(a <= b && ga <= gb) {
            return;
        }
        let (a, len) = (a as usize, (b - a) as usize);
        let mut i = ga as usize * self.wide + a;
        for _ in ga as usize..=gb as usize {
            self.fill(i, i + len);
            i += self.wide;
        }
    }
    /// has(x, y)
    pub(crate) fn has(&self, x: f64, y: f64) -> bool {
        let gx = x + M;
        let gy = y + M;
        gx >= 0.0
            && gy >= 0.0
            && gx < self.gw
            && gy < self.gh
            && self.idx(gx, gy).is_some_and(|i| self.on(i))
    }
    /// 位图第 i 格（i = gy·GW + gx）是 1 吗；出界当空
    #[inline]
    fn on(&self, i: usize) -> bool {
        self.bits
            .get(i >> 6)
            .is_some_and(|b| b >> (i & 63) & 1 != 0)
    }
}

/// Number.isInteger
fn is_int(x: f64) -> bool {
    x.is_finite() && x.trunc() == x
}

/// zoneEW(L)：按纬度区排时那区最窄格的东西向倍数（第一块的组的 latEw，没有时 None；同 shared.rs 的 zone_ew）
pub(crate) fn zone_ew(graph: &Graph, pos: PosView) -> Option<f64> {
    pos.values().next().and_then(|p| graph.group(p.g).lat_ew)
}

/// 需要供电的目标是什么（JS 的 what 和 bid：工厂是组的物品名和块号，分拣器是 '分拣器' 和块号，物流站是 '物流站'、没有 bid 键）。
/// 记下标，落单时才去布局里取字（[`Target::lonely`]）
#[derive(Clone, Copy)]
enum What {
    /// l.pos 的第几块的一台
    Factory(usize),
    /// l.plan.sorters 的第几根
    Sorter(usize),
    /// l.lab_gaps 的第几个夹带的侧面分拣器
    GapSorter(usize),
    Station,
}

struct Target {
    x: f64,
    y: f64,
    what: What,
}

impl Target {
    fn lonely(&self, graph: &Graph, l: &PowerView) -> Lonely {
        let (what, bid) = match self.what {
            What::Factory(i) => {
                let (_, p) = l.pos.get_index(i).expect("目标是 pos 里的块");
                (graph.group(p.g).item.clone(), Some(p.bid.clone()))
            }
            What::Sorter(i) => (
                "分拣器".to_string(),
                Some(l.plan.str(l.plan.sorters[i].bid).to_string()),
            ),
            What::GapSorter(i) => (
                "分拣器".to_string(),
                Some(l.lab_gaps.expect("目标是夹带的分拣器")[i].bid.clone()),
            ),
            What::Station => ("物流站".to_string(), None),
        };
        Lonely {
            x: self.x,
            y: self.y,
            what,
            bid,
        }
    }
}

/// slotPoint 查过的落点。一次 powerBands 里同一组同一侧的偏移就那几个，查过的不再查两张表。
/// off 按位就是 tap − 1、tap、tap + 1 的（分拣器那三列，几乎都是）记在按 (组, 侧, 列) 编号的表里（打戳，每次不用清）；
/// 别的按 (组, 侧) 分桶，每桶记 (off 的位, dx, dy)。off 按位相同才算查过（-0 和 0 分开）
#[derive(Default)]
struct SlotMemo {
    stamp: Vec<u32>,
    val: Vec<(f64, f64)>,
    epoch: u32,
    buckets: Vec<Vec<(u64, f64, f64)>>,
}

impl SlotMemo {
    fn reset(&mut self, n_groups: usize) {
        for b in &mut self.buckets {
            b.clear();
        }
        if self.buckets.len() < 2 * n_groups {
            self.buckets.resize_with(2 * n_groups, Vec::new);
        }
        if self.stamp.len() < 6 * n_groups {
            self.stamp.resize(6 * n_groups, 0);
            self.val.resize(6 * n_groups, (0.0, 0.0));
        }
        if self.epoch == u32::MAX {
            self.stamp.fill(0);
            self.epoch = 0;
        }
        self.epoch += 1;
    }
    /// 同 slot_point(g, side, off)
    fn get(&mut self, graph: &Graph, gi: GroupIdx, side: Side, off: f64) -> (f64, f64) {
        let s = match side {
            Side::Bottom => 0,
            Side::Top => 1,
        };
        let g = graph.group(gi);
        let d = off - g.tap;
        if (d == -1.0 || d == 0.0 || d == 1.0) && (g.tap + d).to_bits() == off.to_bits() {
            let i = (gi.0 as usize * 2 + s) * 3 + (d + 1.0) as usize;
            if self.stamp[i] != self.epoch {
                self.stamp[i] = self.epoch;
                self.val[i] = slot_point(g, side, off);
            }
            return self.val[i];
        }
        let key = off.to_bits();
        let b = &mut self.buckets[gi.0 as usize * 2 + s];
        if let Some(&(_, dx, dy)) = b.iter().find(|e| e.0 == key) {
            return (dx, dy);
        }
        let (dx, dy) = slot_point(graph.group(gi), side, off);
        b.push((key, dx, dy));
        (dx, dy)
    }
}

/// powerBands 反复用的缓冲（route() 的 RouteScratch 里留一份）：位图、目标、配电站那两张表、查过的槽位落点。
/// 每次用之前都重置，结果和它以前装过什么、给哪张图用过无关
/// （seen 不重置，猜的时候当场验）
#[derive(Default)]
pub struct PowerScratch {
    occ: Vec<u64>,
    targets: Vec<Target>,
    prev: Vec<i32>,
    next: Vec<i32>,
    cnt: Vec<i32>,
    /// 配电站按位建的表（build_place）：能放中心的格、每行横着够宽的格、一行的空格
    place: Vec<u64>,
    hz: Vec<u64>,
    fr: Vec<u64>,
    /// 按列再记的那份（RowSets）
    cols: Vec<u64>,
    /// 每一带（4 × 4 格，SEEN 带一轮回）的目标上次找到的那格；只拿来先猜，猜的都重新验
    seen: Vec<[u16; 2]>,
    slots: SlotMemo,
}

/// PowerScratch.seen 横竖各几带
const SEEN: usize = 32;

/// 第 wi 个字的 (F >> d)：第 j 位是 F 的第 64·wi + j + d 位（出界读 0）
fn shr_word(f: &[u64], wi: usize, d: usize) -> u64 {
    let (q, r) = (d / 64, d % 64);
    let lo = f.get(wi + q).copied().unwrap_or(0);
    if r == 0 {
        return lo;
    }
    let hi = f.get(wi + q + 1).copied().unwrap_or(0);
    (lo >> r) | (hi << (64 - r))
}

/// 第 wi 个字的 (F << d)：第 j 位是 F 的第 64·wi + j − d 位（出界读 0）
fn shl_word(f: &[u64], wi: usize, d: usize) -> u64 {
    let (q, r) = (d / 64, d % 64);
    let lo = if wi >= q { f[wi - q] } else { 0 };
    if r == 0 {
        return lo;
    }
    let lo2 = if wi > q { f[wi - q - 1] } else { 0 };
    (lo << r) | (lo2 >> (64 - r))
}

/// 一串位里第 from 位起第一个是 1 的
fn next_bit(row: &[u64], from: usize) -> Option<usize> {
    let mut wi = from >> 6;
    let mut m = *row.get(wi)? & (u64::MAX << (from & 63));
    loop {
        if m != 0 {
            return Some(wi * 64 + m.trailing_zeros() as usize);
        }
        wi += 1;
        m = *row.get(wi)?;
    }
}

/// 一串位里第 to 位及以前最后一个是 1 的
fn prev_bit(row: &[u64], to: usize) -> Option<usize> {
    if row.is_empty() {
        return None;
    }
    let (mut wi, mut m) = if to >> 6 < row.len() {
        (to >> 6, row[to >> 6] & (u64::MAX >> (63 - (to & 63))))
    } else {
        (row.len() - 1, row[row.len() - 1])
    };
    loop {
        if m != 0 {
            return Some(wi * 64 + 63 - m.leading_zeros() as usize);
        }
        if wi == 0 {
            return None;
        }
        wi -= 1;
        m = row[wi];
    }
}

/// 能放配电站中心的格按列再记一份，回答「左右够得着的那 2·reach + 1 列里，哪几行有能放的格」：
/// 先每列按行号存位（每列 yw 个字，左右各垫 span 列空的），再两两或起来，cols[c] 盖住从 c 起的 p 列；
/// 问的时候取两截叠着盖满 span 列（同滑动窗口取最大值的倍增表）
struct RowSets {
    yw: usize,
    span: usize,
    p: usize,
}

impl RowSets {
    fn build(cols: &mut Vec<u64>, place: &[u64], wu: usize, hu: usize, reach: usize) -> RowSets {
        let (wpw, yw, span) = (wu.div_ceil(64), hu.div_ceil(64), 2 * reach + 1);
        cols.clear();
        cols.resize((wu + 2 * span) * yw, 0);
        for (y, row) in place.chunks_exact(wpw.max(1)).enumerate() {
            for (wi, &m) in row.iter().enumerate() {
                let mut m = m;
                while m != 0 {
                    let x = wi * 64 + m.trailing_zeros() as usize;
                    cols[(x + span) * yw + (y >> 6)] |= 1 << (y & 63);
                    m &= m - 1;
                }
            }
        }
        let mut p = 1;
        while 2 * p <= span {
            for i in 0..cols.len() - p * yw {
                cols[i] |= cols[i + p * yw];
            }
            p *= 2;
        }
        RowSets { yw, span, p }
    }
    /// 第 tx − reach 到 tx + reach 列（−reach ≤ tx < 列数 + reach）里有能放的格的行：第 i 位是第 y0 + i 行，只取 all 那几位
    #[inline]
    fn rows(&self, cols: &[u64], tx: i32, y0: usize, all: u64) -> u64 {
        let reach = (self.span / 2) as i32;
        let a = (tx - reach + self.span as i32) as usize * self.yw;
        let b = (tx + reach + 1 + self.span as i32) as usize * self.yw - self.p * self.yw;
        let (w, s) = (y0 >> 6, y0 & 63);
        let mut m = (cols[a + w] | cols[b + w]) >> s;
        if s != 0 && w + 1 < self.yw {
            m |= (cols[a + w + 1] | cols[b + w + 1]) << (64 - s);
        }
        m & all
    }
}

/// 位图里一个目标左右够得着的那一截列（不到 64 列）
struct Window {
    /// 每行几个字
    wpw: usize,
    /// 从第几列起
    x0: usize,
    /// 这一截有几列就有几个 1
    all: u64,
    right: u64,
    left: u64,
}

impl Window {
    /// 第 y 行的这一截：第 i 位是第 x0 + i 列
    #[inline]
    fn row(&self, bits: &[u64], y: usize) -> u64 {
        let row = &bits[y * self.wpw..(y + 1) * self.wpw];
        let (w, b) = (self.x0 >> 6, self.x0 & 63);
        let mut m = row[w] >> b;
        if b != 0 {
            if let Some(&hi) = row.get(w + 1) {
                m |= hi << (64 - b);
            }
        }
        m & self.all
    }
}

/// 配电站能放中心的格，按位（图宽、图长是整数时用，代替 JS 那两张每列往左、往右最近的可放格的表）：
/// place 第 y 行（每行 wpw 个字）第 c 位是以 (c, y) 为中心、边长 2·hh + 1 的方块里都没被占。
/// 同 JS 逐行扫的算法：横着从 c − hh 到 c + hh 都空的记进 hz，竖着连着 2·hh + 1 行都是的才算；离边不到 hh 的行、列都放不下（0）
#[allow(clippy::too_many_arguments)]
fn build_place(
    occ: &Grid,
    place: &mut Vec<u64>,
    hz: &mut Vec<u64>,
    fr: &mut Vec<u64>,
    wu: usize,
    hu: usize,
    gw: usize,
    mu: usize,
    hh: usize,
) {
    let wpw = wu.div_ceil(64);
    place.clear();
    place.resize(hu * wpw, 0);
    if wu < 2 * hh + 1 || hu < 2 * hh + 1 {
        return;
    }
    hz.clear();
    hz.resize(hu * wpw, 0);
    fr.clear();
    fr.resize(wpw, 0);
    for y in 0..hu {
        // 这一行的空格（第 x 位是 (x, y) 空着）
        let g = (y + mu) * gw + mu;
        for (wi, f) in fr.iter_mut().enumerate() {
            *f = !occ.word(g + wi * 64);
        }
        if !wu.is_multiple_of(64) {
            fr[wpw - 1] &= (1u64 << (wu % 64)) - 1;
        }
        // 横着：c − hh 到 c + hh 都空；中心离左右边不到 hh 的去掉
        let row = &mut hz[y * wpw..(y + 1) * wpw];
        for (wi, out) in row.iter_mut().enumerate() {
            let mut a = fr[wi];
            for d in 1..=hh {
                a &= shr_word(fr, wi, d) & shl_word(fr, wi, d);
            }
            let lo = (wi * 64).max(hh).min(wi * 64 + 64) - wi * 64;
            let hi = (wi * 64 + 64).min(wu - hh).max(wi * 64) - wi * 64;
            let keep = if lo >= hi {
                0
            } else {
                (u64::MAX << lo) & (u64::MAX >> (64 - hi))
            };
            *out = a & keep;
        }
    }
    // 竖着：y − hh 到 y + hh 这几行都是
    for y in hh..hu - hh {
        for wi in 0..wpw {
            let mut a = u64::MAX;
            for yy in y - hh..=y + hh {
                a &= hz[yy * wpw + wi];
            }
            place[y * wpw + wi] = a;
        }
    }
}

/// 组的几何换成 data 的 GroupGeo（graph.js 的组：factoryId、levels、levelZ 都有，latEw 按纬度区排时才有）
pub(crate) fn geo(g: &Group) -> GroupGeo {
    GroupGeo {
        kind: FactoryKind::parse(g.kind.as_str()),
        factory_id: Some(ItemId(g.factory_id)),
        levels: Some(g.levels),
        level_z: Some(g.level_z),
        lat_ew: g.lat_ew,
        body_width: Some(g.body_width),
        body_below: Some(g.body_below),
        body_above: Some(g.body_above),
    }
}

/// JS 用数当属性键（ToString(x)，同 jsmath::number_to_string）：2^53 以内的整数直接写进栈上的缓冲，不拼 String
fn with_key<R>(x: f64, f: impl FnOnce(&str) -> R) -> R {
    let v = x.abs();
    if v < 9007199254740992.0 && v == v.trunc() {
        let mut buf = [0u8; 24];
        let mut i = buf.len();
        let mut n = v as u64;
        loop {
            i -= 1;
            buf[i] = b'0' + (n % 10) as u8;
            n /= 10;
            if n == 0 {
                break;
            }
        }
        if x < 0.0 {
            i -= 1;
            buf[i] = b'-'; // -0 不写负号（-0 < 0 不成立）
        }
        f(std::str::from_utf8(&buf[i..]).expect("只有数字和负号"))
    } else {
        f(&jsmath::number_to_string(x))
    }
}

/// JS 的属性键 k 是整数 n 的 ToString（"0"，或者可带 - 的、不以 0 开头的 1~15 位数字；"-0"、"01"、"+1" 都不是）时返回 n
fn key_int(k: &str) -> Option<i64> {
    let (neg, d) = match k.strip_prefix('-') {
        Some(d) => (true, d.as_bytes()),
        None => (false, k.as_bytes()),
    };
    if d.is_empty() || d.len() > 15 || (d[0] == b'0' && (d.len() > 1 || neg)) {
        return None;
    }
    let mut n = 0i64;
    for &c in d {
        if !c.is_ascii_digit() {
            return None;
        }
        n = n * 10 + (c - b'0') as i64;
    }
    Some(if neg { -n } else { n })
}

/// d[ToString(x)]：小表（槽位表都只有几项）、x 是整数时逐项按整数比键，不拼字符串、不算哈希；别的照 JS 的键查
fn dict_get<V>(d: &Dict<V>, x: f64) -> Option<&V> {
    if d.len() <= 8 && x.fract() == 0.0 && x.abs() < 1e15 {
        let n = x as i64; // -0 也是 0（ToString(-0) 是 "0"）
        return d
            .iter()
            .find(|(k, _)| key_int(k) == Some(n))
            .map(|(_, v)| v);
    }
    with_key(x, |k| d.get(k))
}

/// slotPoint(g, side, off)：分拣器在工厂一端的落点（相对工厂中心）：有槽位精确位置的用它，别的落在本列、y 为 ±edge。
/// off 按 JS 的属性键查槽位表（-0 当 0，带小数的查不到）
pub(crate) fn slot_point(g: &Group, side: Side, off: f64) -> (f64, f64) {
    let table = match side {
        Side::Bottom => &g.slots.bottom,
        Side::Top => &g.slots.top,
    };
    let slot = dict_get(table, off).copied();
    let at = |s: u32| dict_get(g.slot_pos.as_ref()?, s as f64).copied();
    if let Some(p) = slot.and_then(at) {
        return (p[0], p[1]);
    }
    let dy = match side {
        Side::Bottom => -g.edge_below + g.edge_shift_below,
        Side::Top => g.edge_above,
    };
    (off, dy)
}

/// powerBands 读的布局（score.js 传的 { pos, rowCy, chains, legs, segments, ports, stations, sorterList, width, height, labGaps }；ports 不读）
#[derive(Clone, Copy)]
pub struct PowerView<'a> {
    pub pos: PosView<'a>,
    pub row_cy: &'a [f64],
    pub chains: &'a [Chain],
    pub legs: &'a [Leg],
    pub segments: &'a [Segment],
    /// 站心：靠左侧的站，holdHoles ≥ 2 时再接上估的站位（score.js 的 powerStations，先后照它）
    pub stations: &'a [[f64; 2]],
    /// 排好的分拣器（L.sorterList 是它的 sorters）
    pub plan: &'a SorterPlan,
    pub width: f64,
    pub height: f64,
    /// layout.labGaps（没有研究站夹带时 None）
    pub lab_gaps: Option<&'a [LabGap]>,
}

/// mark：被占的格子记进 occ，需要供电的目标按顺序记进 t（power.js 的 mark，搜索时有的那几样）。power 是供电设施的物品号
fn mark(
    graph: &Graph,
    l: &PowerView,
    opt: &PowerOpts,
    power: ItemId,
    occ: &mut Grid,
    t: &mut Vec<Target>,
    slots: &mut SlotMemo,
) {
    for (pi, p) in l.pos.values().enumerate() {
        let g = graph.group(p.g);
        let gg = geo(g);
        let cy = l.row_cy[p.row as usize];
        let hw = (g.body_width - 1.0) / 2.0;
        let below = g.body_below;
        let above = g.body_height - 1.0 - below;
        // 本体外多算几格：卫星配电站按 substationPad；别的设施能贴就不多算，不能贴左右各 1 格；按纬度区排时东西向再多让（zonePowerPad）
        let hug = if power_hugs(power, &gg) { 0.0 } else { 1.0 };
        let zp = if power != SUBSTATION {
            zone_power_pad(power, &gg)
        } else {
            None
        };
        let (left, right, sb, sa) = if opt.row_gaps {
            (0.0, 0.0, 0.0, 0.0)
        } else if power == SUBSTATION {
            let s = substation_pad(&gg).pad;
            (s.left, s.right, s.below, s.above)
        } else if let Some(z) = zp {
            (
                jsmath::max(hug, z.left),
                jsmath::max(hug, z.right),
                0.0,
                0.0,
            )
        } else {
            (hug, hug, 0.0, 0.0)
        };
        let on = |v: f64| v != 0.0 && !v.is_nan();
        let ex = on(sb) || on(sa);
        let (ex_l, ex_r) = if ex { (left, right) } else { (0.0, 0.0) };
        for &cx in &p.centers {
            occ.rect(cx - hw - left, cx + hw + right, cy - below, cy + above);
            if ex {
                let (x0, x1) = (cx - hw - ex_l, cx + hw + ex_r);
                occ.rect(x0, x1, cy - below - sb.floor(), cy - below - 1.0);
                occ.rect(x0, x1, cy + above + 1.0, cy + above + sa.floor());
            }
            t.push(Target {
                x: cx,
                y: cy,
                what: What::Factory(pi),
            });
        }
    }
    // 带子占的格子：和 chainTiles 列出来的那些格一样，只是不拼数组
    for ch in l.chains {
        for part in &ch.parts {
            match *part {
                Part::Gap(i) => {
                    let gp = &l.lab_gaps.expect("链里有研究站夹带，要给 labGaps")[i as usize];
                    let mut y = gp.y0;
                    while y <= gp.y1 {
                        occ.add(gp.x, y);
                        y += 1.0;
                    }
                }
                Part::Leg(li) => {
                    let leg = &l.legs[li as usize];
                    let io = match &leg.kind {
                        LegKind::In(k) => Some((k.stub.as_deref(), k.direct, k.edge, k.py)),
                        LegKind::Out(k) => Some((k.stub.as_deref(), k.direct, k.edge, k.py)),
                        LegKind::Link(_) => None,
                    };
                    if let Some((stub, direct, edge, py)) = io {
                        if let Some(stub) = stub {
                            let keep = opt.keep_stubs.as_ref().is_some_and(|ks| ks.contains(&li));
                            occ.cells(if opt.skip_stubs && !keep {
                                &stub[..stub.len().min(STUB_KEEP)]
                            } else {
                                stub
                            });
                        }
                        // 入口往外接出去的几节（leg.pre）是后处理才有的
                        if direct != Some(true) && matches!(leg.seam, None | Some(Value::Null)) {
                            occ.add(edge, py);
                        }
                    }
                    occ.cells(&leg.cells);
                }
                Part::Seg(si) => {
                    let s = &l.segments[si as usize];
                    // 和 chainTiles 的 range 一样从一头走到另一头（两头是整数时就是两头之间整段）；劈开的段两半都算
                    let span = |occ: &mut Grid, from: f64, to: f64| {
                        if is_int(from) && is_int(to) {
                            return occ.line(jsmath::min(from, to), jsmath::max(from, to), s.y);
                        }
                        let step = if from <= to { 1.0 } else { -1.0 };
                        let mut x = from;
                        while if step > 0.0 { x <= to } else { x >= to } {
                            occ.add(x, s.y);
                            x += step;
                        }
                    };
                    match s.split {
                        None => {
                            if s.dir > 0.0 {
                                span(occ, s.a, s.b);
                            } else {
                                span(occ, s.b, s.a);
                            }
                        }
                        Some(split) => {
                            if split > s.a {
                                span(occ, split - 1.0, s.a);
                            }
                            span(occ, split, s.b);
                        }
                    }
                }
            }
        }
    }
    // 物流站占 7×7，外面还有 1 格碰撞圈（只挡卫星配电站，按 9×9 算），自己也耗电
    for &[sx, sy] in l.stations {
        let c = if power == SUBSTATION {
            STATION_CLEAR
        } else {
            3.0
        };
        if occ.wide > 0 {
            occ.rect(sx - c, sx + c, sy - c, sy + c);
        } else {
            // 图宽、图长不是整数时只能一格一格写：add 不写算不出整格的那几格，line 照写
            let mut dx = -c;
            while dx <= c {
                let mut dy = -c;
                while dy <= c {
                    occ.add(sx + dx, sy + dy);
                    dy += 1.0;
                }
                dx += 1.0;
            }
        }
        // 东西向再让一列（STATION_EW）；按纬度区排、那区格子更窄时多让几列（stationEwX）
        if power == SUBSTATION {
            let kx = station_ew_x(zone_ew(graph, l.pos).unwrap_or(1.0));
            let mut k = STATION_EW.x;
            while k <= kx {
                for x in [sx - k, sx + k] {
                    let mut dy = -STATION_EW.y;
                    while dy <= STATION_EW.y {
                        occ.add(x, sy + dy);
                        dy += 1.0;
                    }
                }
                k += 1.0;
            }
        }
        t.push(Target {
            x: sx,
            y: sy,
            what: What::Station,
        });
    }
    let mut side_y = SideY::new(graph, l.row_cy);
    for (si, s) in l.plan.sorters.iter().enumerate() {
        // 所在块的组和行（排的时候记下了，不再按块号查 pos）
        let (gi, row) = l.plan.spot(s, l.pos);
        let (ry, edge) = side_y.get(gi, row, s.side);
        let seg = &l.segments[s.seg_id.expect("分拣器要有段") as usize];
        let lo = jsmath::min(edge, seg.y);
        let hi = jsmath::max(edge, seg.y);
        occ.add_col(s.col, lo + 1.0, hi);
        // 覆盖按取料端算：进料取带子那头，出料取工厂那头
        let (dx, dy) = slots.get(graph, gi, s.side, s.col - s.cx);
        let ty = if s.io == model::layout::Io::In {
            seg.y
        } else {
            ry + dy
        };
        t.push(Target {
            x: s.cx + dx,
            y: ty,
            what: What::Sorter(si),
        });
    }
    // 研究站夹带的侧面分拣器：取料端是研究站的槽位，不另占格子
    if let Some(gaps) = l.lab_gaps {
        for (gi, gp) in gaps.iter().enumerate() {
            let q = l
                .pos
                .get(&gp.bid)
                .unwrap_or_else(|| panic!("pos 里没有块 {}", gp.bid));
            let g = graph.group(q.g);
            for tap in &gp.taps {
                let sp = g
                    .slot_pos
                    .as_ref()
                    .and_then(|sp| sp.get(&tap.slot.to_string()))
                    .expect("研究站要有槽位的精确位置");
                t.push(Target {
                    x: tap.cx + sp[0],
                    y: l.row_cy[q.row as usize] + sp[1],
                    what: What::GapSorter(gi),
                });
            }
        }
    }
}

/// occupancy 的结果：被占的格子（只有布局四周 24 格以内的，按位图从下往上、从左往右）和需要供电的目标（照 mark 的先后）
#[derive(Clone, Debug, PartialEq)]
pub struct Occupancy {
    pub cells: Vec<[f64; 2]>,
    pub targets: Vec<Lonely>,
}

/// occupancy(L, { power, rowGaps, skipStubs, keepStubs })：powerBands 看的那份位图和目标（power 是供电设施的物品号）。
/// 只有搜索时布局里有的那几样（见文件头），给对拍和以后移放供电设施用
pub fn occupancy(graph: &Graph, l: &PowerView, power: ItemId, opt: &PowerOpts) -> Occupancy {
    let mut occ = Grid::new(l.width, l.height);
    let mut t: Vec<Target> = Vec::new();
    let mut slots = SlotMemo::default();
    slots.reset(graph.n_geos());
    mark(graph, l, opt, power, &mut occ, &mut t, &mut slots);
    let gw = occ.gw as usize;
    let cells = (0..occ.n)
        .filter(|&i| occ.on(i))
        .map(|i| [(i % gw) as f64 - M, (i / gw) as f64 - M])
        .collect();
    Occupancy {
        cells,
        targets: t.iter().map(|tg| tg.lonely(graph, l)).collect(),
    }
}

/// powerBands(L, type, opt)：搜索时的快速估算：哪些工厂/分拣器附近没有空地放供电设施（lonely），只能靠外沿加地；
/// 挑四条边里加地后够着的最多、同样多时加地面积最小的组合
pub fn power_bands(graph: &Graph, l: &PowerView, ty: PowerType, opt: &PowerOpts) -> PowerPlan {
    power_bands_in(&mut PowerScratch::default(), graph, l, ty, opt)
}

/// 同 [`power_bands`]，缓冲借 sc 的（反复调时不再每次分配）
pub fn power_bands_in(
    sc: &mut PowerScratch,
    graph: &Graph,
    l: &PowerView,
    ty: PowerType,
    opt: &PowerOpts,
) -> PowerPlan {
    let mut occ = Grid::with(std::mem::take(&mut sc.occ), l.width, l.height);
    let mut t = std::mem::take(&mut sc.targets);
    t.clear();
    sc.slots.reset(graph.n_geos());
    let item = power_spec(ty).item_id;
    mark(graph, l, opt, item, &mut occ, &mut t, &mut sc.slots);
    let plan = bands_of(
        sc,
        ty,
        [l.width, l.height],
        opt,
        occ,
        t.len(),
        |i| [t[i].x, t[i].y],
        |i| t[i].lonely(graph, l),
    );
    sc.targets = t; // 缓冲还回去下次用
    plan
}

/// powerBands 的后半：占格 occ 和 n 个目标（at 第几个在哪）已经数好了，看哪些落单、往哪几条边加地。
/// lonely 只给落单的那几个叫（取名字）
#[allow(clippy::too_many_arguments)]
pub(crate) fn bands_of(
    sc: &mut PowerScratch,
    ty: PowerType,
    [w, hgt]: [f64; 2],
    opt: &PowerOpts,
    occ: Grid,
    n_targets: usize,
    at: impl Fn(usize) -> [f64; 2],
    name: impl Fn(usize) -> Lonely,
) -> PowerPlan {
    let spec = power_spec(ty);
    let cover = power_reach(ty, &opt.reach).cover;
    let [kx, ky] = power_scale(ty, w, hgt, opt, true);
    let h = (spec.size - 1.0) / 2.0;
    let r = h; // ringOf(spec)
    let band = 1.0 + h + r; // 外沿加地的宽度（等于设施边长）
                            // 能放设施中心的格子：塔直接查位图；配电站一行一行往上扫，给每行做两张表：每一列往左（≤ x）、往右（≥ x）最近的可放格，没有记 -1、W
    let wu = w.max(0.0) as usize;
    let hu = hgt.max(0.0) as usize;
    let n = wu * hu;
    let gw = occ.gw as usize;
    let mu = M as usize;
    let table = h > 0.0;
    // 配电站：图宽、图长是整数时（总是这样）按位建能放中心的表；不然照 JS 建每列往左、往右最近的可放格的表
    let bits_table = table && is_int(w) && is_int(hgt) && w >= 0.0 && hgt >= 0.0;
    let wpw = wu.div_ceil(64);
    let prev = &mut sc.prev;
    let next = &mut sc.next;
    prev.clear();
    next.clear();
    if bits_table {
        build_place(
            &occ,
            &mut sc.place,
            &mut sc.hz,
            &mut sc.fr,
            wu,
            hu,
            gw,
            mu,
            h as usize,
        );
    } else if table {
        let hh = h as usize;
        let span = 2 * hh + 1;
        let cnt = &mut sc.cnt;
        cnt.clear();
        cnt.resize(wu, 0);
        prev.resize(n, 0);
        next.resize(n, 0);
        // 上下各 h 行放不下中心
        prev[..n.min(hh * wu)].fill(-1);
        next[..n.min(hh * wu)].fill(wu as i32);
        let from = hu.saturating_sub(hh) * wu;
        prev[from.min(n)..].fill(-1);
        next[from.min(n)..].fill(wu as i32);
        for y in 0..hu {
            let g = (y + mu) * gw + mu;
            let mut k = 0usize;
            for x in 0..wu {
                k = if occ.on(g + x) { 0 } else { k + 1 };
                if x >= 2 * hh {
                    cnt[x - hh] = if k >= span { cnt[x - hh] + 1 } else { 0 };
                }
            }
            if y < 2 * hh {
                continue;
            }
            let row = (y - hh) * wu;
            let mut last = -1i32;
            for x in 0..wu {
                if cnt[x] >= span as i32 {
                    last = x as i32;
                }
                prev[row + x] = last;
            }
            last = wu as i32;
            for x in (0..wu).rev() {
                if cnt[x] >= span as i32 {
                    last = x as i32;
                }
                next[row + x] = last;
            }
        }
    }
    let place = &sc.place;
    let rr = cover.floor();
    // 目标上下左右各看 rr + 1 格，不到 64 格才用得上按列记的那份
    let sets = (bits_table && n > 0 && (0.0..31.0).contains(&rr))
        .then(|| RowSets::build(&mut sc.cols, place, wu, hu, rr as usize + 1));
    let cols = &sc.cols;
    let r2 = cover * cover;
    let sq = |v: f64| v * v; // 同 jsmath::pow(v, 2.0)
                             // 一个目标附近有没有能放的格：每行只看 t.x 左边、右边离它最近的那一格可放格；从目标那一行往外找，找到就停。
                             // 返回找到的那格
    let find = |tx0: f64, ty0: f64| -> Option<[f64; 2]> {
        let tx = jsmath::round(tx0);
        let ty = jsmath::round(ty0);
        let x0 = jsmath::max(0.0, tx - rr - 1.0);
        let x1 = jsmath::min(w - 1.0, tx + rr + 1.0);
        let y0 = jsmath::max(0.0, ty - rr - 1.0);
        let y1 = jsmath::min(hgt - 1.0, ty + rr + 1.0);
        if !(x0 <= x1 && y0 <= y1) {
            return None;
        }
        let xr = jsmath::max(x0, tx0.ceil()); // 右边从这一列找起
        let xl = jsmath::min(x1, tx0.floor()); // 左边从这一列找起
                                               // 四个界都是整数（图宽是整数时总是这样）才几格一起找
        let fast = is_int(x0) && is_int(x1) && is_int(xr) && is_int(xl);
        // 位图的表、x0 到 x1 不到 64 列（配电站的半径总是这样）：每行只取这一截的位，同 hit 里查表那一支算得一样
        if let (Some(sets), true) = (&sets, fast && is_int(y0) && is_int(y1)) {
            let win = Window {
                wpw,
                x0: x0 as usize,
                all: u64::MAX >> (63 - (x1 - x0) as u32),
                // xr 起往右的、到 xl 为止的（没有时 0）
                right: if xr <= x1 {
                    u64::MAX << (xr - x0) as u32
                } else {
                    0
                },
                left: if xl >= x0 {
                    u64::MAX >> (63 - (xl - x0) as u32)
                } else {
                    0
                },
            };
            // 这一截列里有能放的格的行，分成目标那一行及以上、以下两半，每次取离目标近的（一样近先上面，同下面 d 从 0 起往外找）
            let rows = sets.rows(
                cols,
                tx as i32,
                y0 as usize,
                u64::MAX >> (63 - (y1 - y0) as u32),
            );
            let t = (ty - y0) as i32;
            let up = u64::MAX.checked_shl(t.max(0) as u32).unwrap_or(0);
            let (mut hi, mut lo) = (rows & up, rows & !up);
            while hi != 0 || lo != 0 {
                let (yh, yl) = (hi.trailing_zeros() as i32, 63 - lo.leading_zeros() as i32);
                let i = if lo == 0 || (hi != 0 && yh - t <= t - yl) {
                    hi &= hi - 1;
                    yh
                } else {
                    lo ^= 1 << yl;
                    yl
                };
                let y = y0 + i as f64;
                let m = win.row(place, y0 as usize + i as usize);
                let dy2 = sq(ky * (y - ty0));
                let r = m & win.right;
                if r != 0 {
                    let nx = x0 + r.trailing_zeros() as f64;
                    if sq(kx * (nx - tx0)) + dy2 <= r2 {
                        return Some([nx, y]);
                    }
                }
                let l = m & win.left;
                if l != 0 {
                    let px = x0 + (63 - l.leading_zeros()) as f64;
                    if sq(kx * (px - tx0)) + dy2 <= r2 {
                        return Some([px, y]);
                    }
                }
            }
            return None;
        }
        let hit = |y: f64| -> Option<[f64; 2]> {
            let dy2 = sq(ky * (y - ty0));
            let mut x = -1.0;
            if bits_table {
                // 同下面查表：往右最近的可放格（没有是 W）、往左最近的（没有是 −1）
                let at = y as usize * wpw;
                let row = &place[at..at + wpw];
                if xr <= x1 {
                    let nx = next_bit(row, xr as usize).map_or(wu as f64, |c| c as f64);
                    if nx <= x1 && sq(kx * (nx - tx0)) + dy2 <= r2 {
                        x = nx;
                    }
                }
                if x < 0.0 && xl >= x0 {
                    let px = prev_bit(row, xl as usize).map_or(-1.0, |c| c as f64);
                    if px >= x0 && sq(kx * (px - tx0)) + dy2 <= r2 {
                        x = px;
                    }
                }
            } else if table {
                let row = (y * w) as usize;
                if xr <= x1 {
                    let nx = next[row + xr as usize] as f64;
                    if nx <= x1 && sq(kx * (nx - tx0)) + dy2 <= r2 {
                        x = nx;
                    }
                }
                if x < 0.0 && xl >= x0 {
                    let px = prev[row + xl as usize] as f64;
                    if px >= x0 && sq(kx * (px - tx0)) + dy2 <= r2 {
                        x = px;
                    }
                }
            } else if fast {
                // 同下面一格一格找：往右找到的第一个空格离得够近就是它（离目标越远半径的判断越难满足，
                // 第一个空格不够近，再往右的都不够近），往左同样。一次看 8 格
                let g = (y as usize + mu) * gw + mu;
                if xr <= x1 {
                    if let Some(i) = occ.first_free(g + xr as usize, g + x1 as usize) {
                        let c = (i - g) as f64;
                        if sq(kx * (c - tx0)) + dy2 <= r2 {
                            x = c;
                        }
                    }
                }
                if x < 0.0 && xl >= x0 {
                    if let Some(i) = occ.last_free(g + x0 as usize, g + xl as usize) {
                        let c = (i - g) as f64;
                        if sq(kx * (c - tx0)) + dy2 <= r2 {
                            x = c;
                        }
                    }
                }
            } else {
                let g = (y as usize + mu) * gw + mu;
                let mut c = xr;
                while x < 0.0 && c <= x1 && sq(kx * (c - tx0)) + dy2 <= r2 {
                    if !occ.on(g + c as usize) {
                        x = c;
                    }
                    c += 1.0;
                }
                let mut c = xl;
                while x < 0.0 && c >= x0 && sq(kx * (c - tx0)) + dy2 <= r2 {
                    if !occ.on(g + c as usize) {
                        x = c;
                    }
                    c -= 1.0;
                }
            }
            (x >= 0.0).then_some([x, y])
        };
        let dmax = jsmath::max(y1 - ty, ty - y0);
        let mut d = 0.0;
        while d <= dmax {
            if ty + d >= y0 && ty + d <= y1 {
                if let Some(p) = hit(ty + d) {
                    return Some(p);
                }
            }
            if d != 0.0 && ty - d >= y0 && ty - d <= y1 {
                if let Some(p) = hit(ty - d) {
                    return Some(p);
                }
            }
            d += 1.0;
        }
        None
    };
    // 有没有够得着的，和拿哪一格来判没关系（上面那样找，有一格够得着就一定找得到），所以先拿现成的判：上一个目标找到的那格，
    // 再是这一带（4 × 4 格）上次找到的那格。后一种跨着几张图留着，先看这张图上它还能不能放
    let covers = |p: [f64; 2], [x, y]: [f64; 2]| sq(kx * (p[0] - x)) + sq(ky * (p[1] - y)) <= r2;
    let reuse = cover >= 0.0; // 半径是负数时上面那样找不到
    let known = reuse && is_int(w) && is_int(hgt) && (bits_table || !table);
    let open = |x: usize, y: usize| {
        x < wu
            && y < hu
            && if bits_table {
                place[y * wpw + (x >> 6)] >> (x & 63) & 1 != 0
            } else {
                !occ.on((y + mu) * gw + mu + x)
            }
    };
    let seen = &mut sc.seen;
    seen.resize(SEEN * SEEN, [0; 2]);
    let mut last = [f64::NAN; 2];
    let mut near = |t: [f64; 2]| -> bool {
        if reuse && covers(last, t) {
            return true;
        }
        let k = (t[1] as usize >> 2) % SEEN * SEEN + (t[0] as usize >> 2) % SEEN;
        if known {
            let [x, y] = seen[k];
            let p = [x as f64, y as f64];
            if open(x as usize, y as usize) && covers(p, t) {
                last = p;
                return true;
            }
        }
        let Some(p) = find(t[0], t[1]) else {
            return false;
        };
        last = p;
        seen[k] = p.map(|v| v as u16);
        true
    };
    let lonely: Vec<Lonely> = (0..n_targets).filter(|&i| !near(at(i))).map(name).collect();
    sc.occ = occ.bits; // 位图还回去下次用
    let none = Ext {
        left: 0.0,
        right: 0.0,
        bottom: 0.0,
        top: 0.0,
    };
    if lonely.is_empty() {
        return PowerPlan {
            ext: none,
            extra_area: 0.0,
            unreachable: 0.0,
            lonely,
        };
    }
    // 每个落单的目标能被哪几条边够着（设施中心离这条边外面那条地的距离 ≤ 覆盖半径），按 left、right、bottom、top 记成 4 位
    let sides: Vec<u32> = lonely
        .iter()
        .map(|tg| {
            let mut s = 0;
            if kx * (tg.x + 1.0 + h) <= cover {
                s |= 1;
            }
            if kx * (w + h - tg.x) <= cover {
                s |= 2;
            }
            if ky * (tg.y + 1.0 + h) <= cover {
                s |= 4;
            }
            if ky * (hgt + h - tg.y) <= cover {
                s |= 8;
            }
            s
        })
        .collect();
    let on = |v: Option<f64>| v.is_some_and(|x| x != 0.0 && !x.is_nan());
    let mut best: Option<(Ext, f64, f64)> = None;
    for m in 0..16u32 {
        let b = |bit: u32| if m & bit != 0 { band } else { 0.0 };
        let ext = Ext {
            left: b(1),
            right: b(2),
            bottom: b(4),
            top: b(8),
        };
        // 限宽时不往左右加地、限长时不往上下加地（加了会超）
        if on(opt.max_width)
            && w + ext.left + ext.right > opt.max_width.unwrap_or(0.0)
            && (ext.left != 0.0 || ext.right != 0.0)
        {
            continue;
        }
        if on(opt.max_height)
            && hgt + ext.bottom + ext.top > opt.max_height.unwrap_or(0.0)
            && (ext.bottom != 0.0 || ext.top != 0.0)
        {
            continue;
        }
        let miss = sides.iter().filter(|&&s| s & m == 0).count() as f64;
        let extra_area = (w + ext.left + ext.right) * (hgt + ext.bottom + ext.top) - w * hgt;
        if best
            .as_ref()
            .is_none_or(|b| miss < b.2 || (miss == b.2 && extra_area < b.1))
        {
            best = Some((ext, extra_area, miss));
        }
    }
    let (ext, extra_area, unreachable) = best.expect("不加地的那种一定在");
    PowerPlan {
        ext,
        extra_area,
        unreachable,
        lonely,
    }
}
