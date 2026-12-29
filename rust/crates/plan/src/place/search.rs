//! 搜索本身：place.js 的 searchSetup、makeStates、cachedStates、canonOf、evalCands、rankCands、cachedRank、rankedCands、adoptCands、
//! prepare（含主干内核热启动 masterWarm、masterWarms、排版内核的接力 warm）、precompute、keep、sameState、better、initWork、makeArchive、
//! runRound、polish（排版内核接力的轮的定点精修）、conclude、skeletonsOf、optimize、searchRounds、mergeRounds。排版内核的初始解、邻域、
//! 精修的候选在 ts.rs。
//!
//! 和 JS 不一样的地方（结果一样）：
//! - JS 模块级的缓存（candsMemo、statesMemo、rankMemo、canonMemo、workInitKey）在 [`SearchCache`] 里，调用方每个线程留一份。
//!   JS 按图对象认图（`memo.graph === graph`），这里按图的内容认（同样内容的图算同一张）：只会多命中，命中的和重算的一样
//!   （初始解的评估、名次都是确定的）。看得出差别的只有 cachedRank（JS 换了一张内容一样的新图时不命中、驱动重新分片评估，
//!   这里直接给名次，名次一样）和工作量的账 init.fresh。
//! - 搜索里的布局不拼成 JS 那份：cur、recent、best、存档、初始解都留 route_lite 的 [`Scored`]（Arc 共用），交出去时才拼
//!   （[`Entry::materialize`]）。算完不留的交给 RouteScratch::give_back。
//! - 时间：JS 每 32 步看一次 Date.now()；这里看调用方给的钟（[`Ctl::now_ms`]），没给钟就没有时间上限。
//!   实时预览的快照（onSnapshot、snapshotMs）不支持。
//! - mergeRounds、precompute 里不评估热启动那几张（JS 的 prepare 每次都评估，只有 runRound 用得上；precompute 只为填 candsMemo）。
//!   工作量的账里热启动几张照数。
//! - 排版内核的断行缓存（JS 的 st.dp）不放进排法，runRound 在当前排法旁边另带一份（见 ts.rs 的 Live），起点不带；只为提速，结果一样。
//! - 认排法（sameState、stateMemo）比键不比字符串；排版内核一步出的是草稿，认出来是评估过的就不拼 rows、blocks（见 [`Next`]）。
//! - stateMemo 按不带块号的键查（见 [`Next::shape`]）：同一张排法换了块号，JS 要重排一遍才知道被拒，这里直接判。
use std::collections::VecDeque;

use model::golden::fast::HashSet;
use std::rc::Rc;
use std::sync::Arc;

use model::golden::fast::IndexMap;
use model::golden::Value;
use model::layout::{Layout, PenaltyKind};
use model::options::{EarlySorters, Opt, RouteHooks};
use model::{Dict, Graph, RouteOptions, SearchState};

use super::init::{initial_states, split_over, whole_blocks};
use super::io::{
    truthy, CandsOut, Concluded, Kept, Rank, RoundOut, SearchOptions, Skeleton, SPRAY_RELAY,
};
use super::memo::{canon_of, exact_state_key, MemoEntry, StateMemo};
use super::moves::{hold_right, move_mix, neighbor, neighbor_near, num_order, truthy as num_truthy, Spot};
use super::stats::{hard_sum, top_hard_kind, InitWork, MoveStats, RoundWork, SearchWork};
use super::ts::{self, Live, TsSetup};
use super::{Ctl, SearchError, Trace};
use crate::caps::{block_caps, BlockCaps};
use crate::route::{resolve_options, route_lite, RouteScratch, RouteStage, Routed, Scored};
use crate::shared::{lanky_hard_on_given, STATION_COLS};
use crate::typeset::TsDraft;

/// stateMemo 一张表最多记几个（JS 的 stateMemo() 默认）
const MEMO_LIMIT: usize = 2048;

// ---------- 每个线程一份的缓存 ----------

/// candsMemo、statesMemo、rankMemo 的键：同一张图上 routeOptions 和 initial 都一样（JS 的 exactKey([routeOptions, initial ?? null])）
#[derive(Clone, Debug, PartialEq)]
struct MemoKey {
    ro: RouteOptions,
    initial: Option<Vec<Vec<String>>>,
}

impl MemoKey {
    fn of(o: &SearchOptions) -> Self {
        MemoKey {
            ro: o.route_options.clone(),
            initial: o.initial.clone(),
        }
    }
}

/// 一个初始解：排法、代价、可行，评估过的留着布局（排序后第 0 个和可行的；分片评估时只有第 0 个）
#[derive(Clone, Debug)]
pub(crate) struct Cand {
    st: SearchState,
    cost: f64,
    feasible: bool,
    l: Option<Arc<Scored>>,
}

struct CandsMemo {
    graph: Arc<Graph>,
    key: MemoKey,
    cands: Arc<Vec<Cand>>,
}

struct StatesMemo {
    graph: Arc<Graph>,
    key: MemoKey,
    states: Arc<Vec<SearchState>>,
    canon: Option<Arc<Vec<u32>>>,
}

struct RankMemo {
    graph: Arc<Graph>,
    key: MemoKey,
    rank: Rank,
}

/// 搜索的缓存，每个线程（每个 wasm 实例）留一份、一直传同一份：route() 的缓冲（[`RouteScratch`]）和 place.js 模块级的几个记录
/// （candsMemo：初始解的评估，同一条线的几份搜索活不用每份都评估一遍；statesMemo：没评估的初始解单子和去重表；
/// rankMemo：主线程排好的名次；workInitKey：工作量的账认「上一段刚评估过」）。里面装过什么不改结果
#[derive(Default)]
pub struct SearchCache {
    pub scratch: RouteScratch,
    graph: Option<Arc<Graph>>,
    cands: Option<CandsMemo>,
    states: Option<StatesMemo>,
    rank: Option<RankMemo>,
    work_init: Option<(Arc<Graph>, MemoKey)>,
}

impl SearchCache {
    pub fn new() -> Self {
        Self::default()
    }

    /// 这张图在缓存里的那份（内容一样就是同一份，记录按它认图）
    fn intern(&mut self, graph: &Graph) -> Arc<Graph> {
        if let Some(g) = &self.graph {
            if std::ptr::eq(&**g, graph) || **g == *graph {
                return g.clone();
            }
        }
        let g = Arc::new(graph.clone());
        self.graph = Some(g.clone());
        g
    }
}

// ---------- 排法 ----------

/// sameState：行、空列、块（连键的先后）、辅路都一样
pub(crate) fn same_state(a: &SearchState, b: &SearchState) -> bool {
    static EMPTY: std::sync::OnceLock<Dict<model::Block>> = std::sync::OnceLock::new();
    let empty = EMPTY.get_or_init(Dict::new);
    a.rows == b.rows
        && a.pads == b.pads
        && a.blocks.as_ref().unwrap_or(empty) == b.blocks.as_ref().unwrap_or(empty)
        && a.streets() == b.streets()
}

/// better：可行的比不可行的好，都可行（或都不可行）比代价
fn better(a: (bool, f64), b: (bool, f64)) -> bool {
    if a.0 != b.0 {
        a.0
    } else {
        a.1 < b.1
    }
}

/// 搜索交来的排法要合规（JS 碰到不合规的在 route() 或邻域里抛 TypeError）：blocks 不是 null、行里的块都在 blocks 里、
/// 块的组都在图里、至少有一块。有空行的也退回 JS：JS 每走一步都去掉空行，这里只在会空出一行的那几种动作里去（moves.rs）
fn check_state(graph: &Graph, st: &SearchState, what: &str) -> Result<(), SearchError> {
    let bad = |m: String| Err(SearchError::BadInput(format!("{what}：{m}")));
    let Some(blocks) = st.blocks.as_ref() else {
        return bad("blocks 是 null（搜索要每块的 gid、n）".into());
    };
    if st.rows.iter().all(|r| r.is_empty()) {
        return bad("一块也没有".into());
    }
    if st.rows.iter().any(|r| r.is_empty()) {
        return bad("有空行".into());
    }
    for bid in st.rows.iter().flatten() {
        let Some(b) = blocks.get(bid) else {
            return bad(format!("行里的块 {bid} 不在 blocks 里"));
        };
        if graph.group_by_id(&b.gid).is_none() {
            return bad(format!("块 {bid} 的组 {} 不在图里", b.gid));
        }
    }
    for (bid, b) in blocks.iter() {
        if graph.group_by_id(&b.gid).is_none() {
            return bad(format!("块 {bid} 的组 {} 不在图里", b.gid));
        }
    }
    Ok(())
}

/// keep 留下的排法：rows、pads、blocks、streets 各复制一份，排版内核的 seq（连 W）、bays、gaps 是真时才带
fn kept_state(st: &SearchState) -> SearchState {
    let mut extra = IndexMap::default();
    if let Some(seq) = st.extra.get("seq").filter(|v| truthy(v)) {
        extra.insert("seq".to_string(), seq.clone());
        extra.insert(
            "W".to_string(),
            st.extra.get("W").cloned().unwrap_or(Value::Undef),
        );
    }
    for k in ["bays", "gaps"] {
        if let Some(v) = st.extra.get(k).filter(|v| truthy(v)) {
            extra.insert(k.to_string(), v.clone());
        }
    }
    SearchState {
        rows: st.rows.clone(),
        pads: st.pads.clone(),
        blocks: Some(st.blocks.clone().unwrap_or_default()),
        streets: Some(st.streets().to_vec()),
        extra,
    }
}

// ---------- 留下来的排法和布局 ----------

/// 布局：搜索里算的（还没拼成 JS 那份），或者线程交回来的 JS 那份（mergeRounds 的各轮）
#[derive(Clone, Debug)]
enum Lay {
    Lite(Arc<Scored>),
    Full(Arc<Layout>),
}

impl Lay {
    fn cost(&self) -> f64 {
        match self {
            Lay::Lite(l) => l.cost,
            Lay::Full(l) => l.cost,
        }
    }
    fn feasible(&self) -> bool {
        match self {
            Lay::Lite(l) => l.feasible,
            Lay::Full(l) => l.feasible,
        }
    }
    fn size(&self) -> (f64, f64) {
        match self {
            Lay::Lite(l) => (l.width, l.height),
            Lay::Full(l) => (l.width, l.height),
        }
    }
    fn rank(&self) -> (bool, f64) {
        (self.feasible(), self.cost())
    }
    fn penalties(&self) -> Vec<(PenaltyKind, f64)> {
        match self {
            Lay::Lite(l) => l.penalties().collect(),
            Lay::Full(l) => l.penalties.iter().map(|x| (x.kind, x.amount)).collect(),
        }
    }
    /// L.hot
    fn hot(&self) -> Vec<String> {
        match self {
            Lay::Lite(l) => hot_of(l),
            Lay::Full(l) => l.hot.clone(),
        }
    }
}

/// keep(st, layout) 的一份：留下来的排法和它的布局
#[derive(Clone, Debug)]
pub(crate) struct Entry {
    st: SearchState,
    lay: Lay,
}

impl Entry {
    /// keep(st, L)
    fn keep(st: &SearchState, l: &Arc<Scored>) -> Self {
        Entry {
            st: kept_state(st),
            lay: Lay::Lite(l.clone()),
        }
    }
    /// 从全喷主干接力那张搜出来的：打 sprayRelay（写结果时在最后，同 JS）
    fn mark_relay(&mut self) {
        self.st
            .extra
            .insert(SPRAY_RELAY.to_string(), Value::Bool(true));
    }
    fn is_relay(&self) -> bool {
        self.st.extra.contains_key(SPRAY_RELAY)
    }
    /// 线程交回来的一份（JS 那份布局）
    fn full(k: Kept) -> Self {
        let st = SearchState {
            rows: k.rows,
            pads: k.pads,
            blocks: Some(k.blocks),
            streets: Some(k.streets),
            extra: k.extra,
        };
        Entry {
            st,
            lay: Lay::Full(Arc::new(k.layout)),
        }
    }
    /// 拼成 JS 那份（keep 的样子）
    pub(crate) fn materialize(&self) -> Kept {
        let layout = match &self.lay {
            Lay::Lite(l) => (**l).clone().into_layout_of(&self.st),
            Lay::Full(l) => (**l).clone(),
        };
        Kept {
            layout,
            rows: self.st.rows.clone(),
            pads: self.st.pads.clone(),
            blocks: self.st.blocks.clone().unwrap_or_default(),
            streets: self.st.streets().to_vec(),
            extra: self.st.extra.clone(),
        }
    }
}

/// 实时预览的一次快照（place.js 的 onSnapshot 收的那份）：步数、温度、当前和目前最好那张的代价；
/// 当前那张的布局不带（没人用），目前最好那张换了才拼一次（[`Snapshot::best_layout`]）
pub struct Snapshot<'a> {
    pub s: u32,
    pub i: u64,
    pub iterations: f64,
    pub t: f64,
    pub cost: f64,
    pub feasible: bool,
    pub accepted: f64,
    best: &'a Entry,
}

impl Snapshot<'_> {
    pub fn best_cost(&self) -> f64 {
        self.best.lay.cost()
    }
    /// 认目前最好那张换没换：布局的地址（快照之间布局可能释放、地址再用，配上代价一起比）
    pub fn best_key(&self) -> (usize, u64) {
        let at = match &self.best.lay {
            Lay::Lite(l) => Arc::as_ptr(l) as usize,
            Lay::Full(l) => Arc::as_ptr(l) as usize,
        };
        (at, self.best.lay.cost().to_bits())
    }
    /// 目前最好那张的布局（JS 那份）
    pub fn best_layout(&self) -> model::Layout {
        self.best.materialize().layout
    }
}

/// 不留的 route_lite 结果还给缓冲（还有别人拿着时不还）
fn recycle(sc: &mut RouteScratch, l: Arc<Scored>) {
    if let Ok(s) = Arc::try_unwrap(l) {
        sc.give_back(Routed::Done(Box::new(s)));
    }
}

fn recycle_entry(sc: &mut RouteScratch, e: Entry) {
    if let Lay::Lite(l) = e.lay {
        recycle(sc, l);
    }
}

/// 存档的键 `${width}:${height}`
fn shape_key(w: f64, h: f64) -> String {
    format!(
        "{}:{}",
        jsmath::number_to_string(w),
        jsmath::number_to_string(h)
    )
}

/// makeArchive：每种宽 × 高留代价最低的一个（可行的才留），最多 limit 个（超出时删掉最差的；一样差删先放进去的）。
/// map 的先后同 JS 的 Map（改值不挪位置）
struct Archive {
    limit: f64,
    /// 全喷主干接力的轮：这一轮新放进来的打上 sprayRelay（JS 在一轮收尾时给新进的打，先后不影响结果）
    relay: bool,
    map: IndexMap<String, Entry>,
}

impl Archive {
    fn new(limit: f64) -> Self {
        Archive {
            limit,
            relay: false,
            map: IndexMap::default(),
        }
    }
    fn remember(&mut self, sc: &mut RouteScratch, st: &SearchState, l: &Arc<Scored>) {
        if !l.feasible {
            return;
        }
        let k = shape_key(l.width, l.height);
        let put = match self.map.get(&k) {
            None => true,
            Some(e) => l.cost < e.lay.cost(),
        };
        if put {
            let mut e = Entry::keep(st, l);
            if self.relay {
                e.mark_relay();
            }
            if let Some(old) = self.map.insert(k, e) {
                recycle_entry(sc, old);
            }
        }
        if self.map.len() as f64 > self.limit {
            // [...map.entries()].sort((a, b) => b.cost - a.cost)[0]：最贵的，一样贵取先放进去的
            let mut w = 0;
            for (i, e) in self.map.values().enumerate() {
                if e.lay.cost() > self.map[w].lay.cost() {
                    w = i;
                }
            }
            if let Some((_, e)) = self.map.shift_remove_index(w) {
                recycle_entry(sc, e);
            }
        }
    }
}

// ---------- 准备 ----------

/// searchSetup：搜索要的几样派生参数（只看图和走线参数）
pub(crate) struct Setup<'g> {
    /// 限宽时一行里能放工厂的列数：紧凑布局去掉左右边缘各 1 列；物流站靠左侧时去掉站列和走廊 8 列、右边缘 1 列
    pub usable: Option<f64>,
    /// 主干内核按运力切块（blockCaps(graph, ro, true)）
    pub master_caps: Option<BlockCaps>,
    /// 细长硬罚分开着（lankyHardOn）
    pub lanky: bool,
    /// 排版内核的那几项（主干内核是 None）
    pub ts: Option<TsSetup<'g>>,
}

fn is_typeset(ro: &RouteOptions) -> bool {
    ro.core.as_deref() == Some("typeset")
}

pub(crate) fn search_setup<'g>(
    graph: &'g Graph,
    ro: &RouteOptions,
) -> Result<Setup<'g>, SearchError> {
    // 没移的、不认识的 routeOptions 键：不跑（悄悄不管会排出和 JS 不一样的图），交回去让调用方照 JS 跑
    if let Some(why) = ro.unsupported() {
        return Err(SearchError::Unsupported(why));
    }
    let usable = match ro.max_width {
        Some(Some(mw)) if num_truthy(Some(mw)) => Some(
            mw - if matches!(ro.station, Some(Some(_))) {
                STATION_COLS + 1.0
            } else {
                2.0
            },
        ),
        _ => None,
    };
    let lanky = lanky_hard_on_given(Some(ro));
    if is_typeset(ro) {
        let t = ts::setup(graph, ro, usable, lanky)?;
        return Ok(Setup {
            usable,
            master_caps: None,
            lanky,
            ts: Some(t),
        });
    }
    Ok(Setup {
        usable,
        master_caps: Some(block_caps(graph, ro, true)),
        lanky,
        ts: None,
    })
}

/// makeStates：还没评估的初始解，按生成的先后
fn make_states(
    graph: &Graph,
    initial: Option<&Vec<Vec<String>>>,
    s: &Setup,
) -> Result<Vec<SearchState>, SearchError> {
    if let Some(rows) = initial {
        let st = SearchState {
            rows: rows.clone(),
            pads: Dict::new(),
            blocks: Some(whole_blocks(graph)),
            streets: None,
            extra: IndexMap::default(),
        };
        if let Some(t) = &s.ts {
            ts::states(t); // JS 先算一遍单子（排版内核）再扔掉
        }
        let st = split_over(st, s.master_caps.as_ref());
        check_state(graph, &st, "initial")?;
        return Ok(vec![st]);
    }
    match &s.ts {
        Some(t) => Ok(ts::states(t)),
        None => Ok(initial_states(
            graph,
            s.usable,
            s.master_caps.as_ref(),
            s.lanky,
        )),
    }
}

/// cachedStates：同一张图、同样的参数时用记下的单子（statesMemo）
fn cached_states(
    cache: &mut SearchCache,
    g: &Arc<Graph>,
    key: &MemoKey,
    s: &Setup,
) -> Result<Arc<Vec<SearchState>>, SearchError> {
    if let Some(m) = &cache.states {
        if Arc::ptr_eq(&m.graph, g) && m.key == *key {
            return Ok(m.states.clone());
        }
    }
    let states = Arc::new(make_states(g, key.initial.as_ref(), s)?);
    cache.states = Some(StatesMemo {
        graph: g.clone(),
        key: key.clone(),
        states: states.clone(),
        canon: None,
    });
    Ok(states)
}

/// canonOf 记在单子旁边（JS 的 canonMemo 按单子对象记）
fn cached_canon(cache: &mut SearchCache, states: &Arc<Vec<SearchState>>) -> Arc<Vec<u32>> {
    if let Some(m) = &mut cache.states {
        if Arc::ptr_eq(&m.states, states) {
            return m
                .canon
                .get_or_insert_with(|| Arc::new(canon_of(states)))
                .clone();
        }
    }
    Arc::new(canon_of(states))
}

/// evalState：不带 rejectFloor 的 route()（不会被拒）
fn eval_state(
    graph: &Graph,
    ro: &RouteOptions,
    opt: &Opt,
    sc: &mut RouteScratch,
    st: &SearchState,
) -> Result<Arc<Scored>, SearchError> {
    let mut hooks = RouteHooks::default();
    match route_lite(graph, st, ro, opt, &mut hooks, sc)? {
        Routed::Done(s) => Ok(Arc::new(*s)),
        Routed::Rejected { cost } => Err(SearchError::BadInput(format!(
            "没给 rejectFloor 的 route() 被拒了（{cost}），不该发生"
        ))),
    }
}

/// rankedCands：按名次建 cands；排序后第 0 个评估出完整布局，full 时可行的也评估
#[allow(clippy::too_many_arguments)]
fn ranked_cands(
    cache: &mut SearchCache,
    g: &Arc<Graph>,
    key: &MemoKey,
    s: &Setup,
    opt: &Opt,
    rank: &Rank,
    full: bool,
) -> Result<Vec<Cand>, SearchError> {
    let states = cached_states(cache, g, key, s)?;
    if rank.cost.len() < rank.order.len() || rank.ok.len() < rank.order.len() {
        return Err(SearchError::BadInput(
            "candRank 的 cost、ok 比 order 短".into(),
        ));
    }
    let mut cands = Vec::with_capacity(rank.order.len());
    for (j, &i) in rank.order.iter().enumerate() {
        let st = states
            .get(i as usize)
            .ok_or_else(|| {
                SearchError::BadInput(format!(
                    "candRank 的下标 {i} 超出初始解 {} 个",
                    states.len()
                ))
            })?
            .clone();
        let feasible = rank.ok[j];
        let l = if j == 0 || (full && feasible) {
            Some(eval_state(g, &key.ro, opt, &mut cache.scratch, &st)?)
        } else {
            None
        };
        cands.push(Cand {
            st,
            cost: rank.cost[j],
            feasible,
            l,
        });
    }
    Ok(cands)
}

/// 热启动的一张（prepare 的 warmCand）
#[derive(Clone, Debug)]
struct WarmCand {
    st: SearchState,
    l: Option<Arc<Scored>>,
    /// 全喷主干接力那张
    relay: bool,
}

impl WarmCand {
    fn new(mut st: SearchState, l: Option<Arc<Scored>>) -> Self {
        let relay = st.extra.shift_remove(SPRAY_RELAY).is_some();
        WarmCand { st, l, relay }
    }
}

/// prepare 的结果（JS 的 P）
pub(crate) struct Prepared<'a> {
    graph: &'a Graph,
    o: &'a SearchOptions,
    opt: Opt,
    setup: Setup<'a>,
    cands: Arc<Vec<Cand>>,
    warm: Option<WarmCand>,
    warms: Option<Vec<WarmCand>>,
    /// 辅路（预留整列空地）：routeOptions.streets === true
    use_streets: bool,
    /// 合并、挪台不让超运力：routeOptions.capMoves !== false
    cap_moves: bool,
    mix: Option<[f64; 4]>,
}

impl Prepared<'_> {
    fn ro(&self) -> &RouteOptions {
        &self.o.route_options
    }
    /// 热启动几张（工作量的账）
    fn warm_count(&self) -> usize {
        match (&self.warms, &self.warm) {
            (Some(w), _) => w.len(),
            (None, Some(_)) => 1,
            _ => 0,
        }
    }
    fn eval(&self, sc: &mut RouteScratch, st: &SearchState) -> Result<Arc<Scored>, SearchError> {
        eval_state(self.graph, self.ro(), &self.opt, sc, st)
    }
    /// 一步邻域（JS 的 P.step）：交回新的排法和动作的名字（动作的账用）。live 是 st 在排版内核里的样子（主干内核没有），
    /// spare 是用不着了的排法，拿来装新的
    fn step(
        &self,
        st: &SearchState,
        live: Option<&Live>,
        spot: &Spot,
        spare: Option<SearchState>,
        draw: &mut Draw,
        progress: Option<f64>,
    ) -> Result<(Next, &'static str), SearchError> {
        if let Some(t) = &self.setup.ts {
            let mut rand = || draw.next();
            let hot = &spot.hot;
            let draft = match live {
                Some(l) => ts::neighbor(t, st, l, &mut rand, hot, progress),
                None => ts::neighbor(t, st, &Live::read(t, st)?, &mut rand, hot, progress),
            };
            let next = Next {
                st: None,
                draft: Some(draft),
            };
            return Ok((next, "typeset"));
        }
        let (n, mv) = if self.ro().near.is_some_and(|q| q >= 1.0 || draw.next() < q) {
            neighbor_near(
                self.graph,
                st,
                spot,
                spare.unwrap_or_default(),
                &mut || draw.next(),
                self.setup.usable,
                self.setup.master_caps.as_ref(),
                self.cap_moves,
            )
        } else {
            neighbor(
                self.graph,
                st,
                spot,
                spare.unwrap_or_default(),
                &mut || draw.next(),
                self.setup.usable,
                self.use_streets,
                self.setup.master_caps.as_ref(),
                self.cap_moves,
                self.mix.as_ref(),
            )
        };
        let mut n = n;
        if let Some(q) = self.ro().hold {
            let stay = draw.next() < q;
            hold_right(self.graph, st, &mut n, stay);
        }
        let next = Next {
            st: Some(n),
            draft: None,
        };
        Ok((next, mv.as_str()))
    }

    /// 走到新的排法：换掉 st、live，交回换下来的 st。same：和 st 一模一样（rows、blocks、pads 不用再拼，排版内核的 seq 这些可能不一样）
    fn take(
        &self,
        next: Next,
        same: bool,
        st: &mut SearchState,
        live: &mut Option<Live>,
    ) -> Option<SearchState> {
        let Next { st: built, draft } = next;
        let built = match (built, &draft, &self.setup.ts) {
            (None, Some(d), Some(t)) if !same => Some(ts::plan_of(t, d)),
            (built, ..) => built,
        };
        let old = built.map(|n| std::mem::replace(st, n));
        if let (Some(d), Some(t)) = (draft, &self.setup.ts) {
            let l = Live::from(d);
            st.extra = l.extra(t);
            *live = Some(l);
        }
        old
    }

    /// 起点的键（以后每一步的键 [`Next::key`] 交回来）
    fn start_key(
        &self,
        memo: &mut StateMemo,
        st: &SearchState,
        live: &mut Option<Live>,
    ) -> Option<Rc<[u16]>> {
        let Some(t) = &self.setup.ts else {
            return memo.key(st);
        };
        if live.is_none() {
            *live = Live::read(t, st).ok(); // 读不成时留给 step 报
        }
        live.as_ref()?.key(t)
    }
}

/// 一步邻域出的排法：主干内核的是拼好的；排版内核的先是草稿，要排图、比字符串时才拼（多半认出评估过就扔了）
struct Next {
    st: Option<SearchState>,
    draft: Option<TsDraft>,
}

impl Next {
    /// 认排法用的键：两张的键都有时，键一样 ⇔ [`same_state`]
    fn key(&self, memo: &mut StateMemo) -> Option<Rc<[u16]>> {
        match (&self.draft, &self.st) {
            (Some(d), _) => d.grid.key(),
            (None, Some(st)) => memo.key(st),
            (None, None) => None,
        }
    }

    /// 查备忘、存备忘用的键，不带块号：键一样 ⇒ route() 问的下限和代价一样（布局里的块号可能不一样）
    /// key 是带块号的那把（[`Next::key`]）
    fn shape(
        &self,
        p: &Prepared,
        memo: &mut StateMemo,
        key: &Option<Rc<[u16]>>,
    ) -> Option<Rc<[u16]>> {
        match (&self.draft, &p.setup.ts) {
            (Some(d), Some(t)) => t.ctx.shape_key(&d.grid),
            _ => key.as_deref().map(|k| memo.shape(k)),
        }
    }

    /// 拼好的排法（排版内核的不带 extra：route() 不看）
    fn plan(&mut self, p: &Prepared) -> &SearchState {
        if let (None, Some(d), Some(t)) = (&self.st, &self.draft, &p.setup.ts) {
            self.st = Some(ts::plan_of(t, d));
        }
        self.st.as_ref().expect("不是草稿就是拼好的")
    }

    /// 连 extra 都拼好（逐步记录用）
    fn full(&self, p: &Prepared) -> SearchState {
        let (mut st, mut live) = (SearchState::default(), None);
        let next = Next {
            st: self.st.clone(),
            draft: self.draft.clone(),
        };
        p.take(next, false, &mut st, &mut live);
        st
    }
}

/// prepare：初始解（记下的、按名次建的或者逐个评估、按代价排好的）和热启动那几张。eval_warm 为假时热启动的不评估（只数张数）
fn prepare<'a>(
    cache: &mut SearchCache,
    graph: &'a Graph,
    o: &'a SearchOptions,
    eval_warm: bool,
) -> Result<Prepared<'a>, SearchError> {
    let ro = &o.route_options;
    let setup = search_setup(graph, ro)?;
    let opt = resolve_options(ro);
    let g = cache.intern(graph);
    let key = MemoKey::of(o);
    let hit = cache
        .cands
        .as_ref()
        .filter(|m| Arc::ptr_eq(&m.graph, &g) && m.key == key)
        .map(|m| m.cands.clone());
    let cands = match hit {
        Some(c) => c,
        None => match &o.cand_rank {
            Some(rank) => Arc::new(ranked_cands(cache, &g, &key, &setup, &opt, rank, false)?),
            None => {
                let states = make_states(graph, o.initial.as_ref(), &setup)?;
                let mut cands = Vec::with_capacity(states.len());
                for st in states {
                    let l = eval_state(graph, ro, &opt, &mut cache.scratch, &st)?;
                    cands.push(Cand {
                        cost: l.cost,
                        feasible: l.feasible,
                        l: Some(l),
                        st,
                    });
                }
                cands.sort_by(|p, q| num_order(p.cost, q.cost));
                // 评估完只留排序后第 0 个和可行解的完整布局
                for c in cands.iter_mut().skip(1) {
                    if !c.feasible {
                        if let Some(l) = c.l.take() {
                            recycle(&mut cache.scratch, l);
                        }
                    }
                }
                let cands = Arc::new(cands);
                cache.cands = Some(CandsMemo {
                    graph: g.clone(),
                    key: key.clone(),
                    cands: cands.clone(),
                });
                cands
            }
        },
    };
    if cands.is_empty() {
        return Err(SearchError::BadInput("一个初始解也没有".into()));
    }
    // 热启动：排版内核的接力（warm），主干内核的 masterWarm（几张骨架时 masterWarms 各一张）
    let mut warm = None;
    let mut warms = None;
    let ev =
        |cache: &mut SearchCache, st: &SearchState| -> Result<Option<Arc<Scored>>, SearchError> {
            if eval_warm {
                Ok(Some(eval_state(graph, ro, &opt, &mut cache.scratch, st)?))
            } else {
                Ok(None)
            }
        };
    if let (Some(w), Some(t)) = (&o.warm, &setup.ts) {
        let st = ts::warm_state(t, w)?;
        let l = ev(cache, &st)?;
        warm = Some(WarmCand::new(st, l));
    } else if let (Some(mw), None) = (&o.master_warm, &setup.ts) {
        check_state(graph, mw, "masterWarm")?;
        let l = ev(cache, mw)?;
        let first = WarmCand::new(mw.clone(), l);
        if let Some(list) = &o.master_warms {
            let mut ws = vec![first.clone()];
            for (i, w) in list.iter().enumerate().skip(1) {
                check_state(graph, w, &format!("masterWarms[{i}]"))?;
                let l = ev(cache, w)?;
                ws.push(WarmCand::new(w.clone(), l));
            }
            warms = Some(ws);
        }
        warm = Some(first);
    }
    Ok(Prepared {
        graph,
        o,
        opt,
        setup,
        cands,
        warm,
        warms,
        use_streets: ro.streets == Some(true),
        cap_moves: ro.cap_moves != Some(false),
        mix: move_mix(ro.move_mix.as_deref()),
    })
}

// ---------- 主线程、帮手线程的几样活 ----------

/// evalCands：「评估初始解」的一片。单子（makeStates）里第 part、part + parts…个归这一片（去重时隔着取的是去掉重复以后那张单子），
/// 返回各个的 [代价, 可行]；第 0 片带 canon
pub fn eval_cands(
    cache: &mut SearchCache,
    graph: &Graph,
    o: &SearchOptions,
    part: u32,
    parts: u32,
) -> Result<CandsOut, SearchError> {
    if parts == 0 {
        return Err(SearchError::BadInput("parts 是 0（JS 这里死循环）".into()));
    }
    let ro = &o.route_options;
    let setup = search_setup(graph, ro)?;
    let g = cache.intern(graph);
    let key = MemoKey::of(o);
    let states = cached_states(cache, &g, &key, &setup)?;
    let n = states.len();
    let opt = resolve_options(ro);
    let mut list = Vec::new();
    let mut eval_one = |cache: &mut SearchCache, st: &SearchState| -> Result<(), SearchError> {
        let l = eval_state(graph, ro, &opt, &mut cache.scratch, st)?;
        list.push((l.cost, l.feasible));
        recycle(&mut cache.scratch, l);
        Ok(())
    };
    if ro.dedup_cands == Some(false) {
        let mut i = part as usize;
        while i < n {
            eval_one(cache, &states[i])?;
            i += parts as usize;
        }
        return Ok(CandsOut {
            n: n as u32,
            part,
            parts,
            list,
            canon: None,
        });
    }
    let canon = cached_canon(cache, &states);
    let mut d = 0u32;
    for i in 0..n {
        if canon[i] as usize != i {
            continue;
        }
        if d % parts == part {
            eval_one(cache, &states[i])?;
        }
        d += 1;
    }
    Ok(CandsOut {
        n: n as u32,
        part,
        parts,
        list,
        canon: (part == 0).then(|| canon.to_vec()),
    })
}

/// rankCands：各片的结果拼成名次（和 prepare 一样的稳定排序、一样的比较），记下（rankMemo）
pub fn rank_cands(
    cache: &mut SearchCache,
    graph: &Graph,
    o: &SearchOptions,
    parts: &[CandsOut],
) -> Rank {
    let n = parts.first().map_or(0, |p| p.n as usize);
    // JS 是 new Array(n)，没填到的是 undefined；这里当 NaN、不可行（各片齐全时不会有）
    let mut cost = vec![f64::NAN; n];
    let mut ok = vec![false; n];
    let canon = parts.iter().find_map(|p| p.canon.as_ref());
    let mut put = |at: usize, c: f64, f: bool| {
        if at < n {
            cost[at] = c;
            ok[at] = f;
        }
    };
    match canon {
        Some(canon) => {
            // 第 j 个不重复的是单子里的第 at[j] 个；重复的照抄头一个
            let at: Vec<usize> = (0..n)
                .filter(|&i| canon.get(i) == Some(&(i as u32)))
                .collect();
            for p in parts {
                for (k, &(c, f)) in p.list.iter().enumerate() {
                    if let Some(&i) = at.get(p.part as usize + k * p.parts as usize) {
                        put(i, c, f);
                    }
                }
            }
            for i in 0..n {
                let j = canon.get(i).copied().unwrap_or(i as u32) as usize;
                if j != i && j < n {
                    cost[i] = cost[j];
                    ok[i] = ok[j];
                }
            }
        }
        None => {
            for p in parts {
                for (k, &(c, f)) in p.list.iter().enumerate() {
                    put(p.part as usize + k * p.parts as usize, c, f);
                }
            }
        }
    }
    let mut order: Vec<u32> = (0..n as u32).collect();
    order.sort_by(|&a, &b| num_order(cost[a as usize], cost[b as usize]));
    let rank = Rank {
        cost: order.iter().map(|&i| cost[i as usize]).collect(),
        ok: order.iter().map(|&i| ok[i as usize]).collect(),
        order,
    };
    let g = cache.intern(graph);
    cache.rank = Some(RankMemo {
        graph: g,
        key: MemoKey::of(o),
        rank: rank.clone(),
    });
    rank
}

/// cachedRank：同样的参数（同一张图）记下过名次就给
pub fn cached_rank(cache: &mut SearchCache, graph: &Graph, o: &SearchOptions) -> Option<Rank> {
    let g = cache.intern(graph);
    let key = MemoKey::of(o);
    cache
        .rank
        .as_ref()
        .filter(|m| Arc::ptr_eq(&m.graph, &g) && m.key == key)
        .map(|m| m.rank.clone())
}

/// adoptCands：主线程按名次填好 candsMemo（代替 precompute；可行的也评估，合并时要拿它们进存档）
pub fn adopt_cands(
    cache: &mut SearchCache,
    graph: &Graph,
    o: &SearchOptions,
    rank: &Rank,
) -> Result<(), SearchError> {
    let g = cache.intern(graph);
    let key = MemoKey::of(o);
    if cache
        .cands
        .as_ref()
        .is_some_and(|m| Arc::ptr_eq(&m.graph, &g) && m.key == key)
    {
        return Ok(());
    }
    let setup = search_setup(graph, &o.route_options)?;
    let opt = resolve_options(&o.route_options);
    let cands = ranked_cands(cache, &g, &key, &setup, &opt, rank, true)?;
    cache.cands = Some(CandsMemo {
        graph: g,
        key,
        cands: Arc::new(cands),
    });
    Ok(())
}

/// precompute：提前把初始解算好（只为填 candsMemo）。options 要和之后 mergeRounds 的一样才命中
pub fn precompute(
    cache: &mut SearchCache,
    graph: &Graph,
    o: &SearchOptions,
) -> Result<(), SearchError> {
    prepare(cache, graph, o, false).map(|_| ())
}

// ---------- 一轮退火 ----------

/// 随机数：数着抽了几次（逐步记录用）
struct Draw {
    rng: crate::rng::Rng,
    n: u64,
}

impl Draw {
    fn new(seed: f64) -> Self {
        Draw {
            rng: crate::rng::Rng::new(seed),
            n: 0,
        }
    }
    fn next(&mut self) -> f64 {
        self.n += 1;
        self.rng.next()
    }
    fn peek(&self) -> f64 {
        self.rng.peek()
    }
}

/// evalSearch 的结果：注定被拒（拒的那个下限，或者记下的代价），或者布局
enum Eval {
    Rejected(f64),
    Layout(Arc<Scored>),
}

/// 和惩罚有关的块（L.hot），接受一个新状态时算一次
fn hot_of(l: &Scored) -> Vec<String> {
    l.hot().into_iter().map(str::to_string).collect()
}

/// runRound 的 evalSearch：记下过（stateMemo）就按记下的下限和代价照原来的规则判——有下限现在会被拒，或算完过、偷看随机数不接受 → 被拒；
/// 接受且是最近接受过的几个排法之一就用它当时的结果；否则调 route()（rejectFloor 偷看随机数，按当前代价和温度判）。
/// key 是 x 带块号的键，认最近那几个用它；查备忘、存备忘用不带块号的（by_name 时也用 key，见 [`Ctl::by_name`]）
#[allow(clippy::too_many_arguments)]
fn eval_search(
    p: &Prepared,
    sc: &mut RouteScratch,
    memo: &mut StateMemo,
    recent: &VecDeque<(Option<Rc<[u16]>>, Arc<Scored>)>,
    x: &mut Next,
    key: &Option<Rc<[u16]>>,
    by_name: bool,
    cur_cost: f64,
    t: f64,
    peek: f64,
) -> Result<Eval, SearchError> {
    // rejects(floor)：按 floor 都接受不了（留 1e-9 余量盖过舍入）就一定被拒
    let thr = jsmath::log(peek) - 1e-9;
    let rejects = |floor: f64| floor > cur_cost && (cur_cost - floor) / t < thr;
    let known = if by_name {
        key.clone()
    } else {
        x.shape(p, memo, key)
    };
    if let Some(k) = &known {
        if let Some(seen) = memo.get(k) {
            #[cfg(test)]
            tests::recheck(p, sc, x, key, &seen);
            for &f in &seen.floors {
                if rejects(f) {
                    return Ok(Eval::Rejected(f));
                }
            }
            if let Some(c) = seen.cost {
                if !(c <= cur_cost || peek < jsmath::exp((cur_cost - c) / t)) {
                    return Ok(Eval::Rejected(c));
                }
                for (rk, rl) in recent {
                    if key.is_some() && rk == key {
                        return Ok(Eval::Layout(rl.clone()));
                    }
                }
            }
        }
    }
    let mut floors = Vec::new();
    let r = {
        let mut rf = |f: f64| {
            floors.push(f);
            rejects(f)
        };
        let mut hooks = RouteHooks {
            reject_floor: Some(&mut rf),
            sooner: true,
        };
        route_lite(p.graph, x.plan(p), p.ro(), &p.opt, &mut hooks, sc)?
    };
    let out = match r {
        Routed::Rejected { cost } => Eval::Rejected(cost),
        Routed::Done(s) => Eval::Layout(Arc::new(*s)),
    };
    if let Some(k) = known {
        let cost = match &out {
            Eval::Rejected(_) => None,
            Eval::Layout(l) => Some(l.cost),
        };
        let e = MemoEntry {
            floors,
            cost,
            #[cfg(test)]
            named: key.clone(),
        };
        memo.set(k, Rc::new(e));
    }
    Ok(out)
}

/// runRound：第 s 轮退火。从第 s 个初始解出发（用完了就从扰动 10 步以后的解出发；热启动接力的轮从热启动那张出发、起始温度低十倍），
/// 更新存档，返回这一轮自己最好的那张（从排序后第 0 个初始解记起）
#[allow(clippy::too_many_arguments)]
fn run_round(
    p: &Prepared,
    sc: &mut RouteScratch,
    s: u32,
    round_end: f64,
    archive: &mut Archive,
    carried: Option<&Entry>,
    mut stats: Option<&mut MoveStats>,
    mut work: Option<&mut RoundWork>,
    ctl: &mut Ctl,
) -> Result<Entry, SearchError> {
    let cands = &p.cands;
    let typeset = p.setup.ts.is_some();
    let warm = match &p.warms {
        Some(ws) => ws.get(s as usize % ws.len()),
        None => p.warm.as_ref(),
    };
    let c0 = &cands[0];
    let mut best = Entry::keep(&c0.st, c0.l.as_ref().expect("排序后第 0 个初始解评估过"));
    let mut draw = Draw::new(p.o.seed + s as f64 * 1013.0);
    // 接力：偶数轮都从热启动那张出发；warmAll 时主干内核奇数轮也是
    let relay =
        warm.is_some() && (s.is_multiple_of(2) || (p.ro().warm_all == Some(true) && !typeset));
    // 单线程各轮共用存档：只给这轮新留下的候选做标记
    let marked = relay && warm.is_some_and(|w| w.relay);
    archive.relay = marked;
    let mut st = match (relay, warm) {
        (true, Some(w)) => w.st.clone(),
        _ => cands[s as usize % cands.len()].st.clone(),
    };
    // 排版内核：st 在排版内核里的样子（连断行缓存，JS 的 st.dp），跟着 st 走
    let mut live: Option<Live> = None;
    if !relay && s as usize >= cands.len() {
        for _ in 0..10 {
            let spot = Spot::new(Vec::new());
            let (n, _) = p.step(&st, live.as_ref(), &spot, None, &mut draw, None)?;
            p.take(n, false, &mut st, &mut live);
        }
    }
    let mut cur = match (relay, warm) {
        (true, Some(w)) => match &w.l {
            Some(l) => l.clone(),
            None => p.eval(sc, &w.st)?,
        },
        _ => p.eval(sc, &st)?,
    };
    if let Some(tr) = ctl.trace.as_deref_mut() {
        tr(&Trace::Start {
            s,
            relay,
            st: &st,
            cost: cur.cost,
            draws: draw.n,
        });
    }
    let route0 = sc.calls;
    if let Some(w) = work.as_deref_mut() {
        if !relay {
            w.start = 1.0;
        }
    }
    if relay {
        archive.remember(sc, &st, &cur);
        if better((cur.feasible, cur.cost), best.lay.rank()) {
            best = Entry::keep(&st, &cur);
        }
    }
    let t0 = jsmath::max(20.0, cur.cost * if relay { 0.005 } else { 0.05 });
    let t1 = 0.5;
    let iterations = p.o.iterations;
    let mut memo = StateMemo::new(MEMO_LIMIT);
    // 账里要记头一回见的排法在哪儿收场，得真排一遍
    let by_name = ctl.by_name || stats.is_some() || work.is_some();
    sc.tally = work.is_some();
    let mut st_key = p.start_key(&mut memo, &st, &mut live);
    let mut recent = VecDeque::from([(st_key.clone(), cur.clone())]);
    let mut spot = Spot::new(hot_of(&cur));
    // 上一步没收下的排法：下一步拿它的内存装新的
    let mut spare = None;
    let mut seen_keys: HashSet<Rc<[u16]>> = HashSet::default();
    // 实时预览的快照：借每 32 步那次时间检查，到点把这一轮目前最好那张交出去（只读，不影响结果）
    let every = p.o.snapshot_ms;
    let mut next_snap = match ctl.now_ms {
        Some(now) if ctl.snap.is_some() && every > 0.0 => now() + every,
        _ => f64::INFINITY,
    };
    let mut accepted = 0.0;
    let mut i: u64 = 0;
    while (i as f64) < iterations {
        if i & 31 == 0 {
            if let Some(now) = ctl.now_ms {
                let now = now();
                if now > round_end {
                    if let Some(w) = work.as_deref_mut() {
                        w.cut = 1.0;
                    }
                    break;
                }
                if now >= next_snap {
                    next_snap = now + every;
                    // 目前最好：这一轮的没超过前面几轮带下来的那张（carried）时报带下来的
                    let top = match carried {
                        Some(c) if !better(best.lay.rank(), c.lay.rank()) => c,
                        _ => &best,
                    };
                    if let Some(f) = ctl.snap.as_deref_mut() {
                        f(&Snapshot {
                            s,
                            i,
                            iterations,
                            t: t0 * jsmath::pow(t1 / t0, i as f64 / iterations),
                            cost: cur.cost,
                            feasible: cur.feasible,
                            accepted,
                            best: top,
                        });
                    }
                }
            }
        }
        let t = t0 * jsmath::pow(t1 / t0, i as f64 / iterations);
        let (mut cand, mv) = p.step(
            &st,
            live.as_ref(),
            &spot,
            spare.take(),
            &mut draw,
            Some(i as f64 / iterations),
        )?;
        // 动作的账：这一步记在哪一格（动作名、当时最要紧的硬罚种类）
        let mut cell: Option<(&'static str, &'static str, usize)> = None;
        if let Some(stats) = stats.as_deref_mut() {
            let kind = top_hard_kind(cur.penalties());
            stats.cell(mv, kind).n += 1.0;
            let tenth = jsmath::min(9.0, ((i as f64 * 10.0) / iterations).floor()) as usize;
            stats.n_by_tenth[tenth] += 1.0;
            cell = Some((mv, kind, tenth));
        }
        // 没改状态时直接沿用当前的结果：代价相等，接受判断在抽随机数之前就成立
        let key = cand.key(&mut memo);
        let same = match (&key, &st_key) {
            (Some(a), Some(b)) => a == b,
            _ => same_state(cand.plan(p), &st),
        };
        let traced = ctl.trace.is_some().then(|| cand.full(p));
        let out = if same {
            Eval::Layout(cur.clone())
        } else {
            eval_search(
                p,
                sc,
                &mut memo,
                &recent,
                &mut cand,
                &key,
                by_name,
                cur.cost,
                t,
                draw.peek(),
            )?
        };
        // 工作量的账：头一回见的排法（fresh）一定调了 route()，按它在哪儿收场记
        let mut fresh = false;
        if let Some(w) = work.as_deref_mut() {
            w.steps += 1.0;
            if same {
                w.same += 1.0;
            } else if key.as_ref().is_some_and(|k| seen_keys.contains(k)) {
                w.repeat += 1.0;
            } else {
                fresh = true;
                if let Some(k) = &key {
                    seen_keys.insert(k.clone());
                }
            }
        }
        let l = match out {
            Eval::Rejected(cost) => {
                if let (Some(stats), Some((mv, kind, _))) = (stats.as_deref_mut(), cell) {
                    stats.cell(mv, kind).early += 1.0;
                }
                if fresh {
                    if let Some(w) = work.as_deref_mut() {
                        match sc.stage {
                            RouteStage::PreLeg => w.pre += 1.0,
                            RouteStage::Want => w.want += 1.0,
                            RouteStage::Other => w.late += 1.0,
                        }
                    }
                }
                draw.next(); // 注定被拒：抽掉接受判断本来要抽的那个随机数
                if let (Some(tr), Some(cand)) = (ctl.trace.as_deref_mut(), &traced) {
                    tr(&Trace::Step {
                        i,
                        cand,
                        code: 1,
                        cost,
                        accepted: false,
                        draws: draw.n,
                        routes: sc.calls - route0,
                    });
                }
                spare = cand.st;
                i += 1;
                continue;
            }
            Eval::Layout(l) => l,
        };
        if l.cost <= cur.cost || draw.next() < jsmath::exp((cur.cost - l.cost) / t) {
            if fresh {
                if let Some(w) = work.as_deref_mut() {
                    w.acc += 1.0;
                }
            }
            if let (Some(stats), Some((mv, kind, tenth))) = (stats.as_deref_mut(), cell) {
                if same {
                    stats.cell(mv, kind).same += 1.0;
                } else {
                    let down = l.cost < cur.cost;
                    let hard = hard_sum(l.penalties()) < hard_sum(cur.penalties());
                    let top = better((l.feasible, l.cost), best.lay.rank());
                    let c = stats.cell(mv, kind);
                    c.acc += 1.0;
                    if down {
                        c.down += 1.0;
                    }
                    if hard {
                        c.hard += 1.0;
                    }
                    if top {
                        c.best += 1.0;
                    }
                    stats.acc_by_tenth[tenth] += 1.0;
                }
            }
            accepted += 1.0;
            let changed = !Arc::ptr_eq(&l, &cur);
            if changed {
                recent.push_back((key.clone(), l.clone()));
                if recent.len() > 4 {
                    if let Some((_, old)) = recent.pop_front() {
                        recycle(sc, old);
                    }
                }
            }
            spare = p.take(cand, same, &mut st, &mut live);
            st_key = key;
            let old = std::mem::replace(&mut cur, l);
            recycle(sc, old);
            if changed {
                spot = Spot::new(hot_of(&cur));
            }
            archive.remember(sc, &st, &cur);
            if better((cur.feasible, cur.cost), best.lay.rank()) {
                let old = std::mem::replace(&mut best, Entry::keep(&st, &cur));
                recycle_entry(sc, old);
            }
            if let Some(tr) = ctl.trace.as_deref_mut() {
                tr(&Trace::Step {
                    i,
                    cand: &st,
                    code: if same { 0 } else { 2 },
                    cost: cur.cost,
                    accepted: true,
                    draws: draw.n,
                    routes: sc.calls - route0,
                });
            }
        } else {
            if let (Some(stats), Some((mv, kind, _))) = (stats.as_deref_mut(), cell) {
                stats.cell(mv, kind).rej += 1.0;
            }
            if fresh {
                if let Some(w) = work.as_deref_mut() {
                    w.late += 1.0;
                }
            }
            if let (Some(tr), Some(cand)) = (ctl.trace.as_deref_mut(), &traced) {
                tr(&Trace::Step {
                    i,
                    cand,
                    code: 2,
                    cost: l.cost,
                    accepted: false,
                    draws: draw.n,
                    routes: sc.calls - route0,
                });
            }
            recycle(sc, l);
            spare = cand.st;
        }
        i += 1;
    }
    // 定点精修（排版内核接力的轮）：从这一轮最好的出发，单步邻域挨个试
    if relay && best.st.extra.get("seq").is_some_and(truthy) {
        best = polish(p, sc, best, archive, round_end, work.as_deref_mut(), ctl)?;
    }
    if marked {
        best.mark_relay();
        archive.relay = false;
    }
    if let Some(w) = work {
        w.route_calls = (sc.calls - route0) as f64;
    }
    if let Some(tr) = ctl.trace.as_deref_mut() {
        tr(&Trace::End {
            best_cost: best.lay.cost(),
            archive: archive.map.len(),
        });
    }
    drop(recent);
    recycle(sc, cur);
    Ok(best)
}

/// 定点精修每一遍最多试几个候选（polishCandidates），最多几遍
const POLISH_BUDGET: usize = 300;
const POLISH_PASSES: usize = 3;

/// polish（place.js）：定点精修。best 的单步邻域（围绕惩罚记下的单元，ts::polish_candidates）挨个评估，取最好的一步（可行优先、
/// 再比代价），有更好的就从它再来一遍，最多 POLISH_PASSES 遍、每遍最多 POLISH_BUDGET 个。不抽随机数；每 16 个看一次钟，到这一轮的截止就停
/// （工作量的账记 cut）。目前最好的那张（pick，没有时 cur）可行时，route() 算到代价下限已经不比它低就提前收手（rejectFloor）；
/// 这里被拒的不进存档，所以不提前排分拣器（earlySorters 钉 false）。评估过的进存档；工作量的账记 polish、polishRej
#[allow(clippy::too_many_arguments)]
fn polish(
    p: &Prepared,
    sc: &mut RouteScratch,
    best: Entry,
    archive: &mut Archive,
    round_end: f64,
    mut work: Option<&mut RoundWork>,
    ctl: &mut Ctl,
) -> Result<Entry, SearchError> {
    let t = p.setup.ts.as_ref().expect("排版内核才精修");
    let mut ro = p.ro().clone();
    ro.early_sorters = Some(EarlySorters::Fixed(false));
    let opt = resolve_options(&ro);
    let mut cur = best;
    for _ in 0..POLISH_PASSES {
        let mut pick: Option<Entry> = None;
        let hot = cur.lay.hot();
        let parsed = ts::parse(t, &cur.st)?;
        let mut n = 0usize;
        for st in ts::polish_candidates(t, &cur.st, &parsed, &hot) {
            n += 1;
            if n > POLISH_BUDGET {
                break;
            }
            if n & 15 == 0 {
                if let Some(now) = ctl.now_ms {
                    if now() > round_end {
                        if let Some(w) = work.as_deref_mut() {
                            w.cut = 1.0;
                        }
                        break;
                    }
                }
            }
            let (ref_ok, ref_cost) = pick.as_ref().unwrap_or(&cur).lay.rank();
            let mut floor_rejects = |floor: f64| ref_ok && floor >= ref_cost;
            let mut hooks = RouteHooks {
                reject_floor: Some(&mut floor_rejects),
                sooner: true,
            };
            let r = route_lite(p.graph, &st, &ro, &opt, &mut hooks, sc)?;
            if let Some(w) = work.as_deref_mut() {
                w.polish += 1.0;
                if matches!(r, Routed::Rejected { .. }) {
                    w.polish_rej += 1.0;
                }
            }
            let l = match r {
                Routed::Rejected { .. } => continue,
                Routed::Done(s) => Arc::new(*s),
            };
            archive.remember(sc, &st, &l);
            if better(
                (l.feasible, l.cost),
                pick.as_ref().unwrap_or(&cur).lay.rank(),
            ) {
                if let Some(old) = pick.replace(Entry::keep(&st, &l)) {
                    recycle_entry(sc, old);
                }
            }
            recycle(sc, l);
        }
        match pick {
            None => break,
            Some(e) => {
                let old = std::mem::replace(&mut cur, e);
                recycle_entry(sc, old);
            }
        }
    }
    Ok(cur)
}

// ---------- 收尾和三种驱动 ----------

/// 带几张骨架（routeOptions.skeletons 是 2 以上的整数时），关着是 0
fn skeleton_count(ro: &RouteOptions) -> usize {
    match ro.skeletons {
        Some(k) if k.fract() == 0.0 && k > 1.0 && k.is_finite() => k as usize,
        _ => 0,
    }
}

/// JS 的 `a - b || …`：差不是 0（也不是 NaN）时定先后
fn js_diff(d: f64) -> Option<std::cmp::Ordering> {
    if d < 0.0 {
        Some(std::cmp::Ordering::Less)
    } else if d > 0.0 {
        Some(std::cmp::Ordering::Greater)
    } else {
        None
    }
}

/// skeletonsOf：各轮自己最好那张（按轮号排好）里挑 K 张：先按还剩几条硬罚（不数软罚和 slow）从少到多，再按硬罚合计（含 slow），
/// 再按代价；形状（宽 × 高）重复的只留排在前面的
fn skeletons_of(owns: &[Entry], k: usize) -> Vec<Skeleton> {
    struct S<'e> {
        i: usize,
        e: &'e Entry,
        left: f64,
        hard: f64,
        cost: f64,
        w: f64,
        h: f64,
    }
    let mut list: Vec<S> = owns
        .iter()
        .enumerate()
        .map(|(i, e)| {
            let hard: Vec<(PenaltyKind, f64)> = e
                .lay
                .penalties()
                .into_iter()
                .filter(|x| !x.0.soft())
                .collect();
            let (w, h) = e.lay.size();
            S {
                i,
                e,
                left: hard.iter().filter(|x| x.0 != PenaltyKind::Slow).count() as f64,
                hard: hard.iter().fold(0.0, |a, x| a + x.1),
                cost: e.lay.cost(),
                w,
                h,
            }
        })
        .collect();
    list.sort_by(|a, b| {
        js_diff(a.left - b.left)
            .or_else(|| js_diff(a.hard - b.hard))
            .or_else(|| js_diff(a.cost - b.cost))
            .unwrap_or_else(|| a.i.cmp(&b.i))
    });
    let mut seen = HashSet::default();
    let mut out = Vec::new();
    for x in list {
        let key = format!(
            "{}x{}",
            jsmath::number_to_string(x.w),
            jsmath::number_to_string(x.h)
        );
        if !seen.insert(key) {
            continue;
        }
        out.push(Skeleton {
            rows: x.e.st.rows.clone(),
            blocks: x.e.st.blocks.clone().unwrap_or_default(),
            pads: x.e.st.pads.clone(),
            left: x.left,
            hard: x.hard,
            cost: x.cost,
            width: x.w,
            height: x.h,
        });
        if out.len() >= k {
            break;
        }
    }
    out
}

/// initWork：这一段搜索在评估初始解、热启动、收尾上的活（逻辑上的）。fresh 看这一份（同一张图、同样的参数）是不是上一段刚评估过
fn init_work(cache: &mut SearchCache, p: &Prepared) -> InitWork {
    let g = cache.intern(p.graph);
    let key = MemoKey::of(p.o);
    let fresh = !cache
        .work_init
        .as_ref()
        .is_some_and(|(wg, wk)| Arc::ptr_eq(wg, &g) && *wk == key);
    cache.work_init = Some((g, key));
    let mut seen = HashSet::default();
    let mut unique = 0;
    for c in p.cands.iter() {
        if seen.insert(exact_state_key(&c.st)) {
            unique += 1;
        }
    }
    InitWork {
        states: p.cands.len() as f64,
        unique: unique as f64,
        fresh: if fresh { 1.0 } else { 0.0 },
        warm: p.warm_count() as f64,
        conclude: 0.0,
    }
}

/// conclude：初始解里有更好的就换；同一行里紧挨着的同组两块（中间没空列）合成一块（排版内核不合），合了重新评估，
/// 可行性不变差、代价没升就换上；再挑出存档里的候选（按代价排好）
#[allow(clippy::too_many_arguments)]
fn conclude(
    sc: &mut RouteScratch,
    p: &Prepared,
    mut best: Entry,
    history: Vec<f64>,
    archive: Archive,
    owns: Option<Vec<Entry>>,
    move_stats: Option<MoveStats>,
    mut work_stats: Option<SearchWork>,
) -> Result<Concluded, SearchError> {
    for c in p.cands.iter() {
        if better((c.feasible, c.cost), best.lay.rank()) {
            let l = match &c.l {
                Some(l) => l.clone(),
                None => p.eval(sc, &c.st)?,
            };
            best = Entry::keep(&c.st, &l);
        }
    }
    let mut st = SearchState {
        rows: best.st.rows.clone(),
        pads: best.st.pads.clone(),
        blocks: Some(best.st.blocks.clone().unwrap_or_default()),
        streets: Some(best.st.streets().to_vec()),
        extra: IndexMap::default(),
    };
    let mut changed = false;
    if p.setup.ts.is_none() {
        let blocks = st.blocks.as_mut().expect("刚建的");
        for row in st.rows.iter_mut() {
            let mut i = row.len().saturating_sub(1);
            while i > 0 {
                let (a, b) = (&row[i - 1], &row[i]);
                let (Some(ba), Some(bb)) = (blocks.get(a), blocks.get(b)) else {
                    return Err(SearchError::BadInput(format!(
                        "收尾：行里的块 {a} 或 {b} 不在 blocks 里"
                    )));
                };
                let pad = st.pads.get(b).copied();
                if ba.gid == bb.gid && !num_truthy(pad) {
                    let merged = model::Block {
                        gid: ba.gid.clone(),
                        n: ba.n + bb.n,
                    };
                    let (a, b) = (a.clone(), b.clone());
                    blocks.insert(a, merged);
                    blocks.remove(&b);
                    row.remove(i);
                    changed = true;
                }
                i -= 1;
            }
        }
    }
    if changed {
        if let Some(w) = work_stats.as_mut() {
            w.init.conclude = 1.0;
        }
        let l = p.eval(sc, &st)?;
        if (l.feasible || !best.lay.feasible()) && l.cost <= best.lay.cost() + 1e-9 {
            let relay = best.is_relay();
            best = Entry::keep(&st, &l);
            if relay {
                best.mark_relay();
            }
        }
    }
    let mut cands: Vec<&Entry> = archive.map.values().collect();
    cands.sort_by(|a, b| num_order(a.lay.cost(), b.lay.cost()));
    let skeletons = owns.map(|o| skeletons_of(&o, skeleton_count(p.ro())));
    Ok(Concluded {
        best: best.materialize(),
        history,
        candidates: cands.into_iter().map(Entry::materialize).collect(),
        skeletons,
        move_stats,
        work_stats,
    })
}

/// 时间上限的截止时刻（没有钟、没给上限时是无穷）
fn deadline_of(ctl: &Ctl, limit: Option<f64>) -> f64 {
    match (ctl.now_ms, limit) {
        (Some(now), Some(l)) => now() + l,
        _ => f64::INFINITY,
    }
}

/// 这一轮的截止：剩下的时间平分给剩下的 left 轮
fn round_end_of(ctl: &Ctl, deadline: f64, left: f64) -> f64 {
    match ctl.now_ms {
        Some(now) => jsmath::min(
            deadline,
            now() + (deadline - now()) / jsmath::max(1.0, left),
        ),
        None => f64::INFINITY,
    }
}

/// 新的存档，先放进可行的初始解
fn archive_of(sc: &mut RouteScratch, p: &Prepared) -> Archive {
    let mut a = Archive::new(p.o.candidate_limit);
    for c in p.cands.iter() {
        if let Some(l) = &c.l {
            a.remember(sc, &c.st, l);
        }
    }
    a
}

/// searchRounds：并行搜索的一份活，只跑 rounds 里列出的那几轮（各轮各自一份存档和 best），交给 mergeRounds 合并
pub fn search_rounds(
    cache: &mut SearchCache,
    graph: &Graph,
    o: &SearchOptions,
    rounds: &[u32],
    ctl: &mut Ctl,
) -> Result<Vec<RoundOut>, SearchError> {
    let p = prepare(cache, graph, o, true)?;
    let sc = &mut cache.scratch;
    let deadline = deadline_of(ctl, o.time_limit);
    let mut out = Vec::with_capacity(rounds.len());
    for (i, &s) in rounds.iter().enumerate() {
        let mut archive = archive_of(sc, &p);
        let round_end = round_end_of(ctl, deadline, (rounds.len() - i) as f64);
        let mut stats = (p.ro().move_stats == Some(true)).then(MoveStats::default);
        let mut work = (p.ro().work_stats == Some(true)).then(|| RoundWork::new(s));
        let best = run_round(
            &p,
            sc,
            s,
            round_end,
            &mut archive,
            None,
            stats.as_mut(),
            work.as_mut(),
            ctl,
        )?;
        out.push(RoundOut {
            s,
            best: best.materialize(),
            archive: archive.map.values().map(Entry::materialize).collect(),
            move_stats: stats,
            work_stats: work,
        });
    }
    Ok(out)
}

/// optimize：单线程搜索，restarts 轮退火依次跑，存档多轮共用；各轮各记各的 best，按轮次顺序取（严格更好才换）
pub fn optimize(
    cache: &mut SearchCache,
    graph: &Graph,
    o: &SearchOptions,
    ctl: &mut Ctl,
) -> Result<Concluded, SearchError> {
    let p = prepare(cache, graph, o, true)?;
    let deadline = deadline_of(ctl, o.time_limit);
    let mut archive = archive_of(&mut cache.scratch, &p);
    let c0 = &p.cands[0];
    let mut best = Entry::keep(&c0.st, c0.l.as_ref().expect("排序后第 0 个初始解评估过"));
    let mut history = Vec::new();
    let mut owns = (skeleton_count(p.ro()) > 0).then(Vec::new);
    let mut move_stats = (p.ro().move_stats == Some(true)).then(MoveStats::default);
    let mut work_stats = if p.ro().work_stats == Some(true) {
        Some(SearchWork {
            core: if p.setup.ts.is_some() {
                "typeset"
            } else {
                "master"
            }
            .to_string(),
            init: init_work(cache, &p),
            rounds: Vec::new(),
        })
    } else {
        None
    };
    let sc = &mut cache.scratch;
    let mut s = 0u32;
    while (s as f64) < p.o.restarts {
        let round_end = round_end_of(ctl, deadline, p.o.restarts - s as f64);
        let mut stats = move_stats.is_some().then(MoveStats::default);
        let mut work = work_stats.is_some().then(|| RoundWork::new(s));
        let own = run_round(
            &p,
            sc,
            s,
            round_end,
            &mut archive,
            Some(&best),
            stats.as_mut(),
            work.as_mut(),
            ctl,
        )?;
        if let (Some(all), Some(st)) = (move_stats.as_mut(), stats) {
            all.add(&st);
        }
        if let (Some(all), Some(w)) = (work_stats.as_mut(), work) {
            all.rounds.push(w);
        }
        if let Some(o) = owns.as_mut() {
            o.push(own.clone());
        }
        if better(own.lay.rank(), best.lay.rank()) {
            best = own;
        }
        history.push(best.lay.cost());
        s += 1;
    }
    conclude(sc, &p, best, history, archive, owns, move_stats, work_stats)
}

/// mergeRounds：合并各线程跑出来的轮次：按轮次顺序取 best（严格更好才换），存档按宽 × 高取代价最低的、保留前 candidateLimit 个
pub fn merge_rounds(
    cache: &mut SearchCache,
    graph: &Graph,
    o: &SearchOptions,
    parts: Vec<RoundOut>,
) -> Result<Concluded, SearchError> {
    let p = prepare(cache, graph, o, false)?;
    let mut sorted = parts;
    sorted.sort_by_key(|x| x.s); // 稳定排序，同 JS 的 a.s - b.s
    let mut archive = archive_of(&mut cache.scratch, &p);
    let c0 = &p.cands[0];
    let mut best = Entry::keep(&c0.st, c0.l.as_ref().expect("排序后第 0 个初始解评估过"));
    let mut history = Vec::with_capacity(sorted.len());
    let skeletons = skeleton_count(p.ro()) > 0;
    let mut owns = Vec::new();
    let mut moves: Option<MoveStats> = (p.ro().move_stats == Some(true)).then(MoveStats::default);
    let mut rounds_work = Vec::new();
    for part in sorted {
        for e in part.archive {
            let k = shape_key(e.layout.width, e.layout.height);
            let put = match archive.map.get(&k) {
                None => true,
                Some(old) => e.layout.cost < old.lay.cost(),
            };
            if put {
                archive.map.insert(k, Entry::full(e));
            }
        }
        let pb = Entry::full(part.best);
        if skeletons {
            owns.push(pb.clone());
        }
        if better(pb.lay.rank(), best.lay.rank()) {
            best = pb;
        }
        history.push(best.lay.cost());
        if let (Some(all), Some(m)) = (moves.as_mut(), part.move_stats.as_ref()) {
            all.add(m);
        }
        if let Some(w) = part.work_stats {
            rounds_work.push(w);
        }
    }
    // [...entries].sort((a, b) => a.cost - b.cost).slice(0, candidateLimit)
    let mut top: Vec<(String, Entry)> = archive.map.drain(..).collect();
    top.sort_by(|a, b| num_order(a.1.lay.cost(), b.1.lay.cost()));
    top.truncate(slice_end(o.candidate_limit, top.len()));
    archive.map = top.into_iter().collect();
    let work_stats = if p.ro().work_stats == Some(true) {
        Some(SearchWork {
            core: if p.setup.ts.is_some() {
                "typeset"
            } else {
                "master"
            }
            .to_string(),
            init: init_work(cache, &p),
            rounds: rounds_work,
        })
    } else {
        None
    };
    let owns = skeletons.then_some(owns);
    conclude(
        &mut cache.scratch,
        &p,
        best,
        history,
        archive,
        owns,
        moves,
        work_stats,
    )
}

/// Array.prototype.slice(0, end) 的 end（ToIntegerOrInfinity，负数从后往前数）
fn slice_end(end: f64, len: usize) -> usize {
    if end.is_nan() {
        return 0;
    }
    let e = end.trunc();
    if e < 0.0 {
        (len as f64 + e).max(0.0) as usize
    } else {
        e.min(len as f64) as usize
    }
}

#[cfg(test)]
mod tests {
    use std::cell::Cell;
    use std::path::Path;

    use model::conv::{Cx, FromV, ToV};

    use super::*;

    thread_local! {
        /// recheck 核对了几次，其中换了块号的几次
        static CHECKED: Cell<[u64; 2]> = const { Cell::new([0; 2]) };
    }

    /// 备忘命中时真排一遍（照当初收场的地方停），问的下限、收场、代价要和记下的逐位一样。不改搜索的计数
    pub(super) fn recheck(
        p: &Prepared,
        sc: &mut RouteScratch,
        x: &mut Next,
        key: &Option<Rc<[u16]>>,
        seen: &MemoEntry,
    ) {
        let (calls, stage) = (sc.calls, sc.stage);
        let mut floors = Vec::new();
        let r = {
            // 当初被拒的在最后问的那个下限上拒，算完的一路不拒
            let mut rf = |f: f64| {
                floors.push(f);
                seen.cost.is_none() && floors.len() == seen.floors.len()
            };
            let mut hooks = RouteHooks {
                reject_floor: Some(&mut rf),
                sooner: true,
            };
            route_lite(p.graph, x.plan(p), p.ro(), &p.opt, &mut hooks, sc).expect("当初排得完")
        };
        let cost = match &r {
            Routed::Rejected { .. } => None,
            Routed::Done(s) => Some(s.cost),
        };
        let bits = |v: &[f64]| v.iter().map(|f| f.to_bits()).collect::<Vec<_>>();
        assert_eq!(bits(&floors), bits(&seen.floors), "问的下限和记下的不一样");
        assert_eq!(
            cost.map(f64::to_bits),
            seen.cost.map(f64::to_bits),
            "收场、代价和记下的不一样"
        );
        sc.give_back(r);
        (sc.calls, sc.stage) = (calls, stage);
        let [n, renamed] = CHECKED.get();
        CHECKED.set([n + 1, renamed + (seen.named != *key) as u64]);
    }

    /// 一条线的 search 活：两种键各跑一遍，结果逐位一样；返回不带块号的那遍 [步数, 核对几次, 换了块号的几次]，分主干、排版内核
    fn line(dir: &Path) -> [[u64; 3]; 2] {
        let graph = Graph::from_v(
            &golden::load(&dir.join("graph.json")),
            &Cx::default(),
        )
        .expect("图读得成");
        let cx = graph.cx();
        let mut cache = SearchCache::new();
        let mut tot = [[0; 3]; 2];
        let text = std::fs::read_to_string(dir.join("worker.jsonl")).expect("读得了 worker.jsonl");
        for l in text.lines().filter(|l| !l.is_empty()) {
            let e = golden::parse(l).expect("一行一份活");
            if e.get("kind").and_then(Value::as_str) != Some("search") {
                continue;
            }
            let task = e.get("task").expect("task");
            let mut o =
                SearchOptions::from_v(task.get("options").expect("options"), &cx).expect("options");
            // 记账的搜索总按带块号的键查：这里不记
            o.route_options.move_stats = None;
            o.route_options.work_stats = None;
            let core = is_typeset(&o.route_options) as usize;
            if core == 1 {
                o.iterations *= 8.0; // 导的那几份步数少，换了块号的碰不到几次
            }
            let rounds: Vec<u32> =
                FromV::from_v(task.get("rounds").expect("rounds"), &cx).expect("rounds");
            let mut run = |by_name: bool| {
                CHECKED.set([0; 2]);
                let mut steps = 0;
                let mut rec = |t: &Trace| steps += matches!(t, Trace::Step { .. }) as u64;
                let mut ctl = Ctl {
                    trace: Some(&mut rec),
                    by_name,
                    ..Ctl::default()
                };
                let out = search_rounds(&mut cache, &graph, &o, &rounds, &mut ctl).expect("跑得完");
                let [n, renamed] = CHECKED.get();
                (Value::Arr(out.iter().map(|r| r.to_v(&cx)).collect()), [steps, n, renamed])
            };
            let (want, by_name) = run(true);
            let (got, by_shape) = run(false);
            let d = golden::diff(&want, &got, &golden::Opts::default().max(3));
            assert!(d.same(), "{}：两种键搜出来不一样：{}", dir.display(), d.text());
            assert_eq!(by_name[2], 0, "带块号的键命中的不会换块号");
            for (a, b) in tot[core].iter_mut().zip(by_shape) {
                *a += b;
            }
        }
        tot
    }

    /// 备忘按不带块号的键查：每次命中都真排一遍核对（[`recheck`]），整份结果和按带块号的键查时一样
    #[test]
    fn memo_without_names_same() {
        let root = golden::require("search", "tools/rust/dump-search.mjs");
        let m = golden::load(&root.join("manifest.json"));
        let lines = m.get("lines").and_then(Value::as_obj).expect("lines");
        let tot = std::thread::scope(|s| {
            let hs: Vec<_> = lines
                .keys()
                .map(|n| root.join(n))
                .map(|dir| s.spawn(move || line(&dir)))
                .collect();
            let mut tot = [[0; 3]; 2];
            for h in hs {
                let t = h.join().expect("线程没 panic");
                for (a, b) in tot.iter_mut().flatten().zip(t.iter().flatten()) {
                    *a += b;
                }
            }
            tot
        });
        for (core, [steps, n, renamed]) in ["主干内核", "排版内核"].iter().zip(tot) {
            println!("{core}：{steps} 步，备忘命中 {n} 次，其中换了块号的 {renamed} 次");
            assert!(renamed >= 50, "{core}换了块号的命中太少（{renamed}）");
        }
    }
}
