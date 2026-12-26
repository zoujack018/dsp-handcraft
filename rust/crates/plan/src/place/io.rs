//! 搜索的输入输出（纯数据，形状同 JS，和 golden::Value 互转）：
//! - [`SearchOptions`]：searchRounds / evalCands / optimize / mergeRounds… 的 options（prepare 读的那几样，别的键不管）。
//! - [`Rank`]：rankCands 的名次 { order, cost, ok }；[`CandsOut`]：evalCands 的 { n, part, parts, list, canon? }。
//! - [`Kept`]：keep(st, layout) = { layout, rows, pads, blocks, streets, seq?, W?, bays?, gaps? }。
//! - [`RoundOut`]：searchRounds 每轮的 { s, best, archive, moveStats?, workStats? }。
//! - [`Concluded`]：optimize、mergeRounds（conclude）的 { ...best, history, candidates, skeletons?, moveStats?, workStats? }。
//!
//! 布局里有组引用（pos 的 g），读写都要带 graph 的上下文（`graph.cx()`）。
use model::conv::{Cx, Dict, Error, FromV, Rd, Res, ToV, Wr};
use model::golden::fast::IndexMap;
use model::golden::Value;
use model::layout::Layout;
use model::{Block, RouteOptions, SearchState};

use super::stats::{MoveStats, RoundWork, SearchWork};

/// JS 的真假
pub(crate) fn truthy(v: &Value) -> bool {
    match v {
        Value::Undef | Value::Null => false,
        Value::Bool(b) => *b,
        Value::Num(x) => *x != 0.0 && !x.is_nan(),
        Value::Str(s) => !s.is_empty(),
        _ => true,
    }
}

fn want(what: &str, k: &str, v: &Value) -> Error {
    Error::new(format!("{k} 要{what}，实际是{}", v.kind())).at(&format!(".{k}"))
}

/// 读 routeOptions。powerOptions 是 undefined 时当没有这个键：planFrame 没给供电细项时照样写 `powerOptions: undefined`，
/// route() 里 `{ ...opt.powerOptions }`、powerReach 的默认参数都把 undefined 当 {}，和没有这个键（默认 {}）一样
pub fn route_options_of(v: &Value, cx: &Cx) -> Res<RouteOptions> {
    match v {
        Value::Obj(m) | Value::Rec(m) if matches!(m.get("powerOptions"), Some(Value::Undef)) => {
            let mut m = m.clone();
            m.shift_remove("powerOptions");
            RouteOptions::from_v(&Value::Obj(m), cx)
        }
        _ => RouteOptions::from_v(v, cx),
    }
}

/// 全喷主干接力的标记（place.js 的 relayStarts、runRound）：接力那张起点、从它搜出来的候选都带着，收尾前按它复核（plan/index.js）
pub(crate) const SPRAY_RELAY: &str = "sprayRelay";

/// 热启动的一张（masterWarm、masterWarms 的一项）：只取 rows、blocks、pads（同 prepare），别的键不管；
/// 接力那张（sprayRelay）标记留在 extra 里，开着辅路时连 streets 一起取。masterWarm 自己（relay 为假）不看这个标记
fn warm_state(v: &Value, cx: &Cx, what: &str, relay: bool, streets: bool) -> Res<SearchState> {
    let m = v
        .as_obj()
        .ok_or_else(|| Error::new(format!("{what} 要是对象")))?;
    let get = |k: &str| m.get(k).ok_or_else(|| Error::new(format!("{what} 缺 {k}")));
    let relay = relay && m.get(SPRAY_RELAY).is_some_and(truthy);
    let mut extra = IndexMap::default();
    if relay {
        extra.insert(SPRAY_RELAY.to_string(), Value::Bool(true));
    }
    let streets = match m.get("streets").filter(|x| relay && streets && truthy(x)) {
        Some(x) => Some(FromV::from_v(x, cx).map_err(|e| e.at(".streets"))?)
            .filter(|s: &Vec<f64>| !s.is_empty()),
        None => None,
    };
    Ok(SearchState {
        rows: FromV::from_v(get("rows")?, cx).map_err(|e| e.at(".rows"))?,
        pads: FromV::from_v(get("pads")?, cx).map_err(|e| e.at(".pads"))?,
        blocks: Some(FromV::from_v(get("blocks")?, cx).map_err(|e| e.at(".blocks"))?),
        streets,
        extra,
    })
}

/// 搜索的参数（prepare 的 options）。没给的照 JS 的默认（iterations 5000、restarts 4、seed 7、candidateLimit 12）。
/// 驱动交来的 options 带着一堆别的键（power、targetSpace……），这里不管。
/// 只认数的几项（iterations、restarts、seed、candidateLimit）给了别的类型时报错（JS 会照算出怪结果：字符串种子拼接、null 当 0……）。
/// onSnapshot（实时预览的快照钩子）是函数，传不进来：宿主给 [`super::Ctl::snap`]，隔多久报一次看 snapshotMs
#[derive(Clone, Debug, PartialEq)]
pub struct SearchOptions {
    pub iterations: f64,
    pub restarts: f64,
    pub seed: f64,
    pub route_options: RouteOptions,
    /// 初始排法（行，块号就是组号），给了就只从它出发
    pub initial: Option<Vec<Vec<String>>>,
    pub candidate_limit: f64,
    /// 排版内核的接力（{ seq, W, bays?, gaps? }），原样留着，prepare 交给 ts.rs 的 warm_state 重新排版
    pub warm: Option<Value>,
    /// 主干内核热启动那张（rows、blocks、pads）
    pub master_warm: Option<SearchState>,
    /// 几张骨架热启动（两张以上才算，同 JS 的 Array.isArray && length >= 2）
    pub master_warms: Option<Vec<SearchState>>,
    /// 初始解已经分片评估过的名次（planLineAsync 带来的）
    pub cand_rank: Option<Rank>,
    /// 时间上限（毫秒）：null、0、没给都是不限。要有钟（[`super::Ctl::now_ms`]）才起作用
    pub time_limit: Option<f64>,
    /// 实时预览每隔几毫秒报一次（0 是不报）。要有钟和 [`super::Ctl::snap`] 才起作用
    pub snapshot_ms: f64,
}

impl Default for SearchOptions {
    fn default() -> Self {
        SearchOptions {
            iterations: 5000.0,
            restarts: 4.0,
            seed: 7.0,
            route_options: RouteOptions::default(),
            initial: None,
            candidate_limit: 12.0,
            warm: None,
            master_warm: None,
            master_warms: None,
            cand_rank: None,
            time_limit: None,
            snapshot_ms: 0.0,
        }
    }
}

impl FromV for SearchOptions {
    fn from_v(v: &Value, cx: &Cx) -> Res<Self> {
        let d = SearchOptions::default();
        let m = match v {
            Value::Undef => return Ok(d),
            Value::Obj(m) | Value::Rec(m) => m,
            _ => return Err(Error::new(format!("options 要是对象，实际是{}", v.kind()))),
        };
        let get = |k: &str| m.get(k).filter(|x| !matches!(x, Value::Undef));
        let num = |k: &str, dflt: f64| -> Res<f64> {
            match get(k) {
                None => Ok(dflt),
                Some(Value::Num(x)) => Ok(*x),
                Some(x) => Err(want("数", k, x)),
            }
        };
        let route_options = match get("routeOptions") {
            None => RouteOptions::default(),
            Some(x) => route_options_of(x, cx).map_err(|e| e.at(".routeOptions"))?,
        };
        let initial = match get("initial") {
            None | Some(Value::Null) => None,
            Some(x) => Some(FromV::from_v(x, cx).map_err(|e| e.at(".initial"))?),
        };
        let streets = route_options.streets == Some(true);
        let master_warm = match get("masterWarm") {
            Some(x) if truthy(x) => Some(warm_state(x, cx, "masterWarm", false, false)?),
            _ => None,
        };
        let master_warms = match get("masterWarms") {
            Some(Value::Arr(a)) if a.len() >= 2 => Some(
                a.iter()
                    .enumerate()
                    .map(|(i, w)| warm_state(w, cx, &format!("masterWarms[{i}]"), i > 0, streets))
                    .collect::<Res<Vec<_>>>()?,
            ),
            _ => None,
        };
        let cand_rank = match get("candRank") {
            Some(x) if truthy(x) => Some(Rank::from_v(x, cx).map_err(|e| e.at(".candRank"))?),
            _ => None,
        };
        let time_limit = match get("timeLimit") {
            Some(Value::Num(x)) if *x != 0.0 && !x.is_nan() => Some(*x),
            Some(x) if truthy(x) => return Err(want("数", "timeLimit", x)),
            _ => None,
        };
        Ok(SearchOptions {
            iterations: num("iterations", d.iterations)?,
            restarts: num("restarts", d.restarts)?,
            seed: num("seed", d.seed)?,
            route_options,
            initial,
            candidate_limit: num("candidateLimit", d.candidate_limit)?,
            warm: get("warm").filter(|x| truthy(x)).cloned(),
            master_warm,
            master_warms,
            cand_rank,
            time_limit,
            snapshot_ms: num("snapshotMs", d.snapshot_ms)?,
        })
    }
}

/// rankCands 的名次：order 是按代价排好的下标，cost、ok 跟着 order
#[derive(Clone, Debug, PartialEq, Default)]
pub struct Rank {
    pub order: Vec<u32>,
    pub cost: Vec<f64>,
    pub ok: Vec<bool>,
}

impl FromV for Rank {
    fn from_v(v: &Value, cx: &Cx) -> Res<Self> {
        let mut r = Rd::new(v, cx, "Rank")?;
        let out = Rank {
            order: r.req("order")?,
            cost: r.req("cost")?,
            ok: r.req("ok")?,
        };
        r.end()?;
        Ok(out)
    }
}
impl ToV for Rank {
    fn to_v(&self, cx: &Cx) -> Value {
        let mut w = Wr::new(cx);
        w.req("order", &self.order);
        w.req("cost", &self.cost);
        w.req("ok", &self.ok);
        w.done()
    }
}

/// evalCands 的结果：n 单子里几个，这一片评估的 [代价, 可行]；第 0 片带 canon（去重时）
#[derive(Clone, Debug, PartialEq, Default)]
pub struct CandsOut {
    pub n: u32,
    pub part: u32,
    pub parts: u32,
    pub list: Vec<(f64, bool)>,
    pub canon: Option<Vec<u32>>,
}

impl FromV for CandsOut {
    fn from_v(v: &Value, cx: &Cx) -> Res<Self> {
        let mut r = Rd::new(v, cx, "CandsOut")?;
        let n = r.req("n")?;
        let part = r.req("part")?;
        let parts = r.req("parts")?;
        let list: Vec<Value> = r.req("list")?;
        let canon = r.opt("canon")?;
        r.end()?;
        let list = list
            .iter()
            .enumerate()
            .map(|(i, x)| match x.as_arr() {
                Some([Value::Num(c), Value::Bool(f)]) => Ok((*c, *f)),
                _ => Err(Error::new(format!("list[{i}] 要是 [代价, 可行]"))),
            })
            .collect::<Res<Vec<_>>>()?;
        Ok(CandsOut {
            n,
            part,
            parts,
            list,
            canon,
        })
    }
}
impl ToV for CandsOut {
    fn to_v(&self, cx: &Cx) -> Value {
        let mut w = Wr::new(cx);
        w.req("n", &self.n);
        w.req("part", &self.part);
        w.req("parts", &self.parts);
        w.raw(
            "list",
            Value::Arr(
                self.list
                    .iter()
                    .map(|&(c, f)| Value::Arr(vec![Value::Num(c), Value::Bool(f)]))
                    .collect(),
            ),
        );
        w.opt("canon", &self.canon);
        w.done()
    }
}

/// keep(st, layout)：一个留下来的排法和它的布局（JS 那份）。extra 是排版内核的 seq、W、bays、gaps（照 keep 的条件抄）
#[derive(Clone, Debug, PartialEq)]
pub struct Kept {
    pub layout: Layout,
    pub rows: Vec<Vec<String>>,
    pub pads: Dict<f64>,
    pub blocks: Dict<Block>,
    pub streets: Vec<f64>,
    pub extra: IndexMap<String, Value>,
}

impl Kept {
    /// 排法那几样（rows、pads、blocks、streets、seq…）
    pub fn state(&self) -> SearchState {
        SearchState {
            rows: self.rows.clone(),
            pads: self.pads.clone(),
            blocks: Some(self.blocks.clone()),
            streets: Some(self.streets.clone()),
            extra: self.extra.clone(),
        }
    }
    fn put(&self, w: &mut Wr) {
        w.req("layout", &self.layout);
        w.req("rows", &self.rows);
        w.req("pads", &self.pads);
        w.req("blocks", &self.blocks);
        w.req("streets", &self.streets);
        w.rest(&self.extra);
    }
}

impl FromV for Kept {
    fn from_v(v: &Value, cx: &Cx) -> Res<Self> {
        let mut r = Rd::new(v, cx, "Kept")?;
        let out = Kept {
            layout: r.req("layout")?,
            rows: r.req("rows")?,
            pads: r.req("pads")?,
            blocks: r.req("blocks")?,
            streets: r.req("streets")?,
            extra: r.rest(),
        };
        r.end()?;
        Ok(out)
    }
}
model::to_v_by_put!(Kept);

/// searchRounds 的一轮：s 轮号，best 这一轮自己最好的，archive 这一轮的存档（Map 的先后）
#[derive(Clone, Debug, PartialEq)]
pub struct RoundOut {
    pub s: u32,
    pub best: Kept,
    pub archive: Vec<Kept>,
    pub move_stats: Option<MoveStats>,
    pub work_stats: Option<RoundWork>,
}

impl FromV for RoundOut {
    fn from_v(v: &Value, cx: &Cx) -> Res<Self> {
        let mut r = Rd::new(v, cx, "RoundOut")?;
        let out = RoundOut {
            s: r.req("s")?,
            best: r.req("best")?,
            archive: r.req("archive")?,
            move_stats: r.opt("moveStats")?,
            work_stats: r.opt("workStats")?,
        };
        r.end()?;
        Ok(out)
    }
}
impl RoundOut {
    fn put(&self, w: &mut Wr) {
        w.req("s", &self.s);
        w.req("best", &self.best);
        w.req("archive", &self.archive);
        w.opt("moveStats", &self.move_stats);
        w.opt("workStats", &self.work_stats);
    }
}
model::to_v_by_put!(RoundOut);

/// 搜索结果分开写（活里带 lazy）：头一行是各轮合并、排名次要看的那几样（最好那张的行、块、空列、宽高代价和罚分，存档每张的宽高代价），
/// 后面一行一张，整张的标准 JSON，照存档的先后；最好那张多半就是存档里的一张，at 记是第几个，不是时补在这一轮最后。
/// 主线程挑中了哪张才解开哪张（plan/place.js 的 openKept）：一段搜索几十张里用得上的只有几张
pub fn rounds_apart(rounds: &[RoundOut], cx: &Cx) -> String {
    let mut out = String::from("[");
    let mut full = String::new();
    for (i, r) in rounds.iter().enumerate() {
        if i > 0 {
            out.push(',');
        }
        let at = r.archive.iter().position(|k| *k == r.best);
        Wr::text(cx, &mut out, |w| {
            w.req("s", &r.s);
            w.nul("at", &at.map(|x| x as u32));
            w.req("best", &Head(&r.best, true));
            w.req("archive", &r.archive.iter().map(|k| Head(k, false)).collect::<Vec<_>>());
            w.opt("moveStats", &r.move_stats);
            w.opt("workStats", &r.work_stats);
        });
        for k in r.archive.iter().chain(at.is_none().then_some(&r.best)) {
            full.push('\n');
            k.push_text(cx, &mut full);
        }
    }
    out.push(']');
    out + &full
}

/// 没解开的一张：{ layout: { width, height, cost, feasible } }；第二项为真时多带罚分和行、块、空列（挑骨架要看，place.js 的 skeletonsOf）
struct Head<'a>(&'a Kept, bool);
struct HeadLayout<'a>(&'a Layout, bool);
impl HeadLayout<'_> {
    fn put(&self, w: &mut Wr) {
        w.req("width", &self.0.width);
        w.req("height", &self.0.height);
        w.req("cost", &self.0.cost);
        w.req("feasible", &self.0.feasible);
        if self.1 {
            w.req("penalties", &self.0.penalties);
        }
    }
}
impl Head<'_> {
    fn put(&self, w: &mut Wr) {
        w.req("layout", &HeadLayout(&self.0.layout, self.1));
        if self.1 {
            w.req("rows", &self.0.rows);
            w.req("blocks", &self.0.blocks);
            w.req("pads", &self.0.pads);
        }
    }
}
impl ToV for HeadLayout<'_> {
    fn to_v(&self, cx: &Cx) -> Value {
        let mut w = Wr::new(cx);
        self.put(&mut w);
        w.done()
    }
    fn push_text(&self, cx: &Cx, out: &mut String) {
        Wr::text(cx, out, |w| self.put(w));
    }
}
impl ToV for Head<'_> {
    fn to_v(&self, cx: &Cx) -> Value {
        let mut w = Wr::new(cx);
        self.put(&mut w);
        w.done()
    }
    fn push_text(&self, cx: &Cx, out: &mut String) {
        Wr::text(cx, out, |w| self.put(w));
    }
}

model::record! {
    /// skeletonsOf 挑出来的一张：行、块、空列和排序看的几个数（还剩几条硬罚不数 slow、硬罚合计、代价、宽、高）
    pub struct Skeleton {
        rows: Vec<Vec<String>> = req "rows",
        blocks: Dict<Block> = req "blocks",
        pads: Dict<f64> = req "pads",
        left: f64 = req "left",
        hard: f64 = req "hard",
        cost: f64 = req "cost",
        width: f64 = req "width",
        height: f64 = req "height",
    }
}

/// conclude 的结果（optimize、mergeRounds 交回去的）：最好那张（展开在最外层）、每轮之后的最好代价、存档里的候选（按代价排好）
#[derive(Clone, Debug, PartialEq)]
pub struct Concluded {
    pub best: Kept,
    pub history: Vec<f64>,
    pub candidates: Vec<Kept>,
    pub skeletons: Option<Vec<Skeleton>>,
    pub move_stats: Option<MoveStats>,
    pub work_stats: Option<SearchWork>,
}

impl ToV for Concluded {
    fn to_v(&self, cx: &Cx) -> Value {
        let mut w = Wr::new(cx);
        self.best.put(&mut w);
        w.req("history", &self.history);
        w.req("candidates", &self.candidates);
        w.opt("skeletons", &self.skeletons);
        w.opt("moveStats", &self.move_stats);
        w.opt("workStats", &self.work_stats);
        w.done()
    }
}

impl FromV for Concluded {
    fn from_v(v: &Value, cx: &Cx) -> Res<Self> {
        let mut r = Rd::new(v, cx, "Concluded")?;
        let layout = r.req("layout")?;
        let rows = r.req("rows")?;
        let pads = r.req("pads")?;
        let blocks = r.req("blocks")?;
        let streets = r.req("streets")?;
        let history = r.req("history")?;
        let candidates = r.req("candidates")?;
        let skeletons = r.opt("skeletons")?;
        let move_stats = r.opt("moveStats")?;
        let work_stats = r.opt("workStats")?;
        let extra = r.rest();
        r.end()?;
        Ok(Concluded {
            best: Kept {
                layout,
                rows,
                pads,
                blocks,
                streets,
                extra,
            },
            history,
            candidates,
            skeletons,
            move_stats,
            work_stats,
        })
    }
}
