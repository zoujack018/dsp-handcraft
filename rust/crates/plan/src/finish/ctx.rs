//! 后处理的选项（index.js 的 planFrame 拼的 ctx）和一份后处理的活。JS 的桥送来之前把值是 null、undefined 的键去掉了，
//! 这里没有就是默认。不认识的键报「不跑」（[`FinishError::Unsupported`]），JS 那头照 JS 跑。
use super::addons::Names;
use super::ground::GroundTax;
use super::path::Tidy;
use super::reroute::RerouteOpts;
use crate::power::PowerOpts;
use model::conv::{Cx, FromV, GroupTable, Rd};
use model::golden::fast::IndexMap;
use model::golden::Value;
use model::graph::{Group, RowSide};
use model::ids::{GroupIdx, ItemKey, RealItem};
use model::layout::Layout;
use model::options::{AvoidStation, PowerKind, StationSlots, StationType};
use model::Graph;

/// 这份活跑不成：选项 Rust 版不认识，或者数据读不成
#[derive(Clone, Debug, PartialEq)]
pub enum FinishError {
    Unsupported(String),
    Bad(String),
}

impl std::fmt::Display for FinishError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            FinishError::Unsupported(m) | FinishError::Bad(m) => f.write_str(m),
        }
    }
}

fn unsupported(m: impl std::fmt::Display) -> FinishError {
    FinishError::Unsupported(format!("后处理的选项：{m}"))
}

/// 接物流站的方式（index.js 的 stationOption）
#[derive(Clone, Debug, PartialEq)]
pub struct StationCtx {
    pub kind: StationType,
    /// 接在边缘（false 是靠左侧，搜索时已经放好）
    pub edge: bool,
    pub stack: f64,
    pub slots: Option<StationSlots>,
}

/// 驱动把一先一后的两次接站拆成两份活时，这份是哪一次
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum AttachTry {
    Reserve,
    Bare,
}

/// planFrame 的 ctx
#[derive(Clone, Debug, PartialEq)]
pub struct FinishCtx {
    pub economy: bool,
    pub row_side: Option<RowSide>,
    pub carve: bool,
    pub coater_ew: Option<f64>,
    pub station: Option<StationCtx>,
    pub power: Option<PowerKind>,
    /// 没带宽长上限（要时照 ctx 的补，JS 也是现拼）
    pub power_options: PowerOpts,
    pub max_width: Option<f64>,
    pub max_height: Option<f64>,
    pub no_grounding: bool,
    pub ground: Option<GroundTax>,
    pub aw: f64,
    /// 增产剂几级，0 是不喷
    pub spray: u32,
    pub spray_items: Vec<ItemKey>,
    pub spray_to: Vec<String>,
    pub pile: bool,
    pub spray_rate: f64,
    pub stack_cap: f64,
    pub sorter_stack: f64,
    pub reroute: Option<RerouteOpts>,
    pub attach_keep: Option<f64>,
    pub attach_heur: bool,
    /// 接过来的线上替喷涂机留位置（seats.rs；JS 不认，照旧做）
    pub attach_coat: bool,
    /// 增产剂带先定串法再铺，最多铺几回（coaters/plan.rs；JS 不认，照旧就近接）
    pub spray_plan: u32,
    /// 一条增产剂带每分钟最多运几个（带子运力 × 站出货叠几层），定串法、就近接都不超；没有就不管
    pub spray_cap: f64,
    /// 喷涂机和增产剂带要不要走得整齐（path.rs 的 Tidy；JS 不认，照旧只比谁短）
    pub spray_tidy: Tidy,
    /// 不接站时增产剂带只从一个口进来，别的从已铺的增产剂带上用四向分流器分出去（coaters.rs 的 from_edges；JS 不认，照旧另开口）
    pub spray_fan: bool,
    pub hold_holes: Option<f64>,
    /// 2300 格以下的图，接站另换几种先后各做一遍、留最好的（JS 那份不做；0 只接一遍）
    pub attach_tries: u32,
    /// 只做换先后的第几遍（0 是不换的那遍），别的遍在别的线程上做（index.js 的 finishOn）；没有就从头到尾自己做
    pub attach_only: Option<u32>,
    pub piler_room: bool,
    pub avoid_stations: Vec<AvoidStation>,
    pub west_items: Vec<RealItem>,
    /// 跨线的块：每个过线的段头替它占住往外的几格（ways.rs），0 不占
    pub way_out: u32,
    /// 跨线图的一块：又长又满，接站就近分组、站位散开挑，差在哪几处记下来好就地补（=== true）
    pub strip: bool,
    pub keep_pre: bool,
    pub attach_try: Option<AttachTry>,
    /// 说明里物品的叫法（不在 JS 的 ctx 里，活上另带）
    pub names: Names,
}

/// 读 ctx 用的：没有、undefined、null 都是 None；取过的记下来，最后看有没有不认识的
struct Loose<'a> {
    m: &'a IndexMap<String, Value>,
    used: Vec<&'static str>,
}

impl<'a> Loose<'a> {
    fn raw(&mut self, k: &'static str) -> Option<&'a Value> {
        self.used.push(k);
        self.m
            .get(k)
            .filter(|v| !matches!(v, Value::Undef | Value::Null))
    }
    fn get<T: FromV>(&mut self, k: &'static str) -> Result<Option<T>, FinishError> {
        self.raw(k)
            .map(|v| T::from_v(v, &Cx::default()).map_err(|e| unsupported(format!("{k}{e}"))))
            .transpose()
    }
    fn flag(&mut self, k: &'static str) -> Result<bool, FinishError> {
        Ok(self.get(k)?.unwrap_or(false))
    }
    fn end(&self) -> Result<(), FinishError> {
        match self.m.keys().find(|k| !self.used.contains(&k.as_str())) {
            Some(k) => Err(unsupported(format!("不认识 {k}"))),
            None => Ok(()),
        }
    }
}

fn station(v: &Value) -> Result<StationCtx, FinishError> {
    let cx = Cx::default();
    let read = || {
        let mut r = Rd::new(v, &cx, "station")?;
        let kind = r.req("type")?;
        let place: String = r.req("place")?;
        let out = StationCtx {
            kind,
            edge: place == "edge",
            stack: r.req("stack")?,
            slots: r.nul("slots")?,
        };
        r.end()?;
        Ok(out)
    };
    read().map_err(|e: model::conv::Error| unsupported(format!("station{e}")))
}

/// powerOptions 里认得的键（放供电比搜索时多看几样，漏看一个就会放得不一样）
fn known_power(v: &Value) -> Result<&Value, FinishError> {
    const KEYS: [&str; 10] = [
        "ew",
        "zone",
        "ewAxis",
        "maxWidth",
        "maxHeight",
        "cellM",
        "coverMargin",
        "linkMargin",
        "rowGaps",
        "seamClear",
    ];
    match v
        .as_obj()
        .and_then(|m| m.keys().find(|k| !KEYS.contains(&k.as_str())))
    {
        Some(k) => Err(unsupported(format!("powerOptions 里不认识 {k}"))),
        None => Ok(v),
    }
}

impl FinishCtx {
    pub fn from_value(v: &Value) -> Result<FinishCtx, FinishError> {
        let m = v
            .as_obj()
            .ok_or_else(|| FinishError::Bad("后处理的 ctx 要是对象".to_string()))?;
        let mut r = Loose {
            m,
            used: Vec::new(),
        };
        let out = FinishCtx {
            economy: r.flag("economy")?,
            row_side: r.get("rowSide")?,
            carve: r.flag("carve")?,
            coater_ew: r.get("coaterEw")?,
            station: r.raw("station").map(station).transpose()?,
            power: r.get("power")?,
            power_options: r
                .raw("powerOptions")
                .map(known_power)
                .transpose()?
                .map(PowerOpts::from_value)
                .transpose()
                .map_err(unsupported)?
                .unwrap_or_default(),
            max_width: r.get("maxWidth")?,
            max_height: r.get("maxHeight")?,
            no_grounding: r.flag("noGrounding")?,
            ground: r
                .raw("ground")
                .map(GroundTax::from_value)
                .transpose()
                .map_err(unsupported)?,
            aw: r.get("aw")?.unwrap_or(1.0),
            spray: r.get("spray")?.unwrap_or(0),
            spray_items: r.get("sprayItems")?.unwrap_or_default(),
            spray_to: r.get("sprayTo")?.unwrap_or_default(),
            pile: r.flag("pile")?,
            spray_rate: r.get("sprayRate")?.unwrap_or(0.0),
            stack_cap: r.get("stackCap")?.unwrap_or(0.0),
            sorter_stack: r.get("sorterStack")?.unwrap_or(1.0),
            reroute: r
                .raw("reroute")
                .map(RerouteOpts::from_value)
                .transpose()
                .map_err(unsupported)?,
            attach_keep: r.get("attachKeep")?,
            attach_heur: r.flag("attachHeur")?,
            attach_coat: r.flag("attachCoat")?,
            spray_plan: r.get("sprayPlan")?.unwrap_or(0.0) as u32,
            spray_cap: r.get("sprayCap")?.unwrap_or(f64::INFINITY),
            spray_tidy: match r.flag("sprayTidy")? {
                true => Tidy::ON,
                false => Tidy::OFF,
            },
            spray_fan: r.flag("sprayFan")?,
            hold_holes: r.get("holdHoles")?,
            attach_tries: r.get("attachTries")?.unwrap_or(0.0) as u32,
            attach_only: r.get("attachOnly")?,
            piler_room: r.get("pilerRoom")?.unwrap_or(true),
            avoid_stations: r.get("avoidStations")?.unwrap_or_default(),
            west_items: r.get("westItems")?.unwrap_or_default(),
            way_out: r.get("wayOut")?.unwrap_or(0.0) as u32,
            strip: r.flag("strip")?,
            keep_pre: r.flag("keepPre")?,
            attach_try: match r.raw("attachTry").map(|v| v.as_str()) {
                None => None,
                Some(Some("reserve")) => Some(AttachTry::Reserve),
                Some(Some("bare")) => Some(AttachTry::Bare),
                Some(x) => return Err(unsupported(format!("attachTry {x:?}"))),
            },
            names: Names::default(),
        };
        r.end()?;
        Ok(out)
    }
}

/// 一份后处理的活
#[derive(Clone, Debug, PartialEq)]
pub enum FinishTask {
    /// finishOne：搜索排的一个候选
    Finish { layout: Layout, ctx: FinishCtx },
    /// rerouteTail：挑中那张供电之前的布局，接着做后半段
    Reroute {
        layout: Layout,
        ctx: FinishCtx,
        other: f64,
    },
}

/// 桥给组起的号："#0"、"#1"……
pub fn group_ids(n: usize) -> Vec<String> {
    (0..n).map(|i| format!("#{i}")).collect()
}

/// 只有组的图：别的函数只拿它的 `group(p.g)`
pub fn groups_graph(groups: Vec<Group>) -> Graph {
    let by_id = group_ids(groups.len())
        .into_iter()
        .enumerate()
        .map(|(i, id)| (id, GroupIdx(i as u32)))
        .collect();
    Graph {
        groups,
        by_id,
        items: IndexMap::default(),
        target: RealItem(0),
        row_side: None,
        row_phases: None,
        row_tower: None,
    }
}

impl FinishTask {
    /// { kind: 'finish' | 'reroute', groups, layout, ctx, other? } → 组搭的图和活。布局的 pos[].g 写成 {"$group":"#第几个"}
    pub fn from_value(v: &Value) -> Result<(Graph, FinishTask), FinishError> {
        let bad = |e: String| FinishError::Bad(format!("后处理的活读不成：{e}"));
        let need = |k: &str| v.get(k).ok_or_else(|| bad(format!("没有 {k}")));
        // ctx 先读：有不认识的选项就不用再读布局
        let mut ctx = FinishCtx::from_value(need("ctx")?)?;
        ctx.names = Names::from_value(v.get("names")).map_err(bad)?;
        let cx = Cx::default();
        let groups =
            Vec::<Group>::from_v(need("groups")?, &cx).map_err(|e| bad(format!("groups{e}")))?;
        let body = |g: &Group| g.count * g.body_width * g.body_height;
        ctx.spray_tidy = ctx.spray_tidy.sized(groups.iter().map(body).sum());
        let ids = group_ids(groups.len());
        let table: &dyn GroupTable = &ids;
        let layout = Layout::from_v(need("layout")?, &Cx::with_groups(table))
            .map_err(|e| bad(format!("layout{e}")))?;
        let task = match need("kind")?.as_str() {
            Some("finish") => FinishTask::Finish { layout, ctx },
            Some("reroute") => FinishTask::Reroute {
                layout,
                ctx,
                other: need("other")?
                    .as_num()
                    .ok_or_else(|| bad("other 要是数".to_string()))?,
            },
            k => return Err(bad(format!("不认识的活 {k:?}"))),
        };
        Ok((groups_graph(groups), task))
    }
}
