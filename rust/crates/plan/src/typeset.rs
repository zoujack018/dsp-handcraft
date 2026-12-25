//! 排版内核（routeOptions.core = 'typeset'，src/plan/typeset.js）里 caps.rs 以外的部分：谱排序、排版（断行）、初始解、邻域、定点精修的候选。
//! blockCaps、unitsOf、stationEstimate、gapChunk、BAY 在 caps.rs。
//!
//! 搜索状态是一条分身单元的队 seq 加一个行宽 W（还有站位 bays、供电缝 gaps），布局由队「排版」出来：从左往右铺、铺满一行换行，
//! 断在哪儿用动态规划求全局最好（每行空出来的列数平方和 + 每断开一个组 SPLIT_COST），奇数行反过来铺（蛇形）。
//!
//! 怎么接进退火（plan::place 照 place.js 写）：
//! - 一次搜索建一个 [`TsCtx`]（JS 的 searchSetup：caps = blockCaps(graph, routeOptions)，usable、stations、gapsOn、aspect、lanky 放进
//!   [`TsParams`]）。JS 每次现查的 unitsOf(graph, caps) 和按 graph 缓存的拉普拉斯特征分解都在它里面，算一次；它只读，可以几个线程共用。
//! - prepare 的初始解：[`TsCtx::typeset_states`]；热启动（warm）：[`TsCtx::state`]（seq、W、bays、gaps 照 warm 给，不带 dp）。
//! - runRound 的 step：[`TsCtx::typeset_neighbor`]（st、rand、hot、progress；usable、caps、stations、gapsOn、aspect 在 ctx 里）。
//! - polish：[`TsCtx::polish_candidates`] 是惰性的迭代器（同 JS 的生成器），取多少排多少，place.js 每遍取到 300 个就停。
//! - route() 吃 [`TsState::plan`]（rows、pads、blocks 的 [`SearchState`]，streets 没有）。
//! - 邻域、精修只读状态：吃借来的 [`TsView`]（[`TsState::view`]；搜索里也可以拿 SearchState 加解析好的 seq、cuts 现拼一个，
//!   不用复制 rows、blocks）。随机数是任意 `FnMut() -> f64`（JS 的 rand()；搜索拿它数抽了几次）。
//!
//! 状态 [`TsState`] 和 JS 的对应：JS 是 `{ seq, W, bays?, gaps?, rows, blocks, pads, cuts, dp? }`（keep() 过的没有 cuts、dp）。
//! seq 这里存分身单元的下标（[`TsCtx::units`] 的 by_id 的下标），不是单元号：下标只在同一个 ctx（同一张图、同一份 caps）里有意义，
//! 换 ctx（比如下一段搜索的热启动）要经过单元号（[`TsState::seq_ids`]、[`TsCtx::seq_of_ids`]），JS 那边传的也是单元号。
//! 和 SearchState（JS 交来交去的形状，seq、W、bays、gaps、cuts 在 extra 里）互转：[`TsState::to_search_state`]、[`TsState::from_search_state`]；
//! 写成 JS 那样的对象（测试比对用）：[`TsState::to_value`]。dp（断行的缓存）不过边界，过来的状态没有 dp，第一步从头断行，结果一样。
//!
//! 和 JS 故意不一样的地方（结果都一样，除非另说）：
//! - unitsOf、laplacianEigen 没有全局缓存，在 ctx 里（见上）。
//! - dpCache：JS 按引用比 dp 记的 bays、gaps 和这次的（同一个数组才抄前缀），这里按值比。增量断行抄的前缀和从头算的一模一样
//!   （见 breaks.rs 的 break_rows），所以只是多抄几次，结果不变。
//! - 字符串排序（gaps.sort()）照 JS 按 UTF-16 码元比。
//! - 组之间排序的比较函数（谱排序、按层排序、特征值排序）遇到 NaN 时 JS 的比较函数不自洽，这里把 NaN 当相等；真实的图没有 NaN。
//! - 几何、台数不是有限数（或台数不是整数）时 JS 会排出乱的结果或抛错，这里 panic（真实的图不会有）。
//!
//! 对 JS 的测试在 tests/typeset.rs（标准答案是 tools/rust/capture-typeset.mjs 导到 typeset/ 的、跑真搜索时抓的调用）。
use std::sync::{Arc, OnceLock};

use model::conv::{Cx, Dict, ToV};
use model::golden::fast::IndexMap;
use model::golden::Value;
use model::graph::{Graph, RowSide};
use model::ids::GroupIdx;
use model::state::SearchState;

use crate::caps::{gap_chunk, units_of, BlockCaps, Units};

mod breaks;
mod moves;
mod polish;
mod spectral;
mod states;

pub use breaks::{row_target, RowGeo, SeqInfo};
pub use moves::{unit_of_block, vertical_partner, LocalFail, TsMove};
pub use polish::PolishCandidates;
pub use spectral::{
    adjacency, jacobi_eigen, laplacian_eigen, layered_order, spectral_order, spectral_snake,
    Adjacency, Eigen, LapEigen,
};
pub use states::{spread_bays, width_range, WidthRange};

/// 断开一个组（一组分到两行）的罚分，和「一行空 4 列」相当
pub const SPLIT_COST: f64 = 16.0;

/// 站位（JS 的 `{ r, left }`）：第 r、r+1 两行在右端（left 时在左端）空出 BAY 列放物流站
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Bay {
    /// 第几行（从下往上，0 起）。JS 里是数，只会是不小于 0 的整数
    pub r: u32,
    pub left: bool,
}

/// 一次搜索里不变的选项（JS 的 searchSetup 里排版内核用的几样，place.js 一路传给 typeset.js 的函数）
#[derive(Clone, Copy, Debug, PartialEq, Default)]
pub struct TsParams {
    /// 限宽时一行里能放工厂的列数（JS 的 usable：routeOptions.maxWidth 减边缘，没限宽是 null）
    pub usable: Option<f64>,
    /// 边缘放站时估的站数（stationEstimate；没开 stationHoles 是 0）
    pub stations: f64,
    /// 电力感应塔时开供电缝（gapsOn：routeOptions.power === 'tesla'）
    pub gaps_on: bool,
    /// 目标长宽比（routeOptions.aspectTarget ?? null；JS 只看 aspect > 0）
    pub aspect: Option<f64>,
    /// 固定行宽优先于目标长宽比
    pub row_width: Option<f64>,
    /// 细长硬罚分开着（lankyHardOn(routeOptions)）：初始解去掉注定细长的行宽
    pub lanky: bool,
}

/// 断行动态规划的数组和规格（JS typeset 返回的 dp），给下一步增量断行当缓存（dpCache）。
/// 只为提速：有没有它、抄了多少，排出来都一样
#[derive(Debug)]
pub struct Dp {
    /// (N + 1) × S：铺到第 q 台、行号状态 r 时的最小代价（下标 q·S + r）
    pub cost: Vec<f64>,
    /// 同上，从哪一格来（-1 是没有）
    pub prev: Vec<i32>,
    /// cost、prev 只有代价不超过它的格子算数（整张表都算时是 Infinity，见 breaks.rs 的 break_rows）
    pub bound: f64,
    /// 一共几台
    pub n: usize,
    /// 行号状态几个（没有站位时 1）
    pub s: usize,
    /// 下面四样是 JS 挂在 dp 上的不可枚举属性：算它时的行宽、站位、供电缝、队，dpCache 校验用
    pub w: f64,
    pub bays: Option<Vec<Bay>>,
    pub gaps: Option<Vec<String>>,
    pub seq: Vec<u32>,
    /// 算它时从上一份 dp 抄了前几台（0 是从头算）。JS 没有，只给统计、测试看
    pub reused: usize,
}

/// typeset() 的结果（JS 的 `{ rows, blocks, pads, cuts, dp }`）
#[derive(Clone, Debug)]
pub struct TypesetOut {
    /// rows、pads、blocks（streets 没有、extra 空）
    pub plan: SearchState,
    /// 每行的 [起, 止) 台号（台号按队里的先后数）
    pub cuts: Vec<[u32; 2]>,
    pub dp: Arc<Dp>,
}

/// 排版内核的搜索状态（JS 的 `{ seq, W, bays?, gaps?, rows, blocks, pads, cuts?, dp? }`，见文件开头）
#[derive(Clone, Debug)]
pub struct TsState {
    /// 队：分身单元的下标（ctx.units.by_id 的下标），从左往右铺
    pub seq: Vec<u32>,
    /// 行宽（JS 的 W）
    pub w: f64,
    /// 站位（边缘放站时）；空的 Some 和 None 不一样（JS 的 [] 是真值，状态里有这个键）
    pub bays: Option<Vec<Bay>>,
    /// 开着供电缝的组号（排好序）；同上，空的 Some 和 None 不一样
    pub gaps: Option<Vec<String>>,
    /// 排版出来的排法：rows、pads、blocks（route() 直接吃；streets 没有）
    pub plan: SearchState,
    /// 断行（每行 [起, 止) 台号）：typeset 排出来的都有，keep() 过的没有（局部重排要它，没有就不做）
    pub cuts: Option<Vec<[u32; 2]>>,
    /// 断行的缓存（见 Dp）：初始解、keep() 过的、从边界读进来的没有；局部重排带的是祖先的
    pub dp: Option<Arc<Dp>>,
}

/// 排好了、块号还没拼的状态：退火的一步多半出完就扔（评估过的、一看就被拒的），认得出来就不用拼字符串。
/// [`TsCtx::plan_of`] 拼成 rows、pads、blocks
#[derive(Clone, Debug)]
pub struct TsDraft {
    pub seq: Vec<u32>,
    pub w: f64,
    pub bays: Option<Vec<Bay>>,
    pub gaps: Option<Vec<String>>,
    pub cuts: Vec<[u32; 2]>,
    pub dp: Option<Arc<Dp>>,
    pub(crate) grid: breaks::Grid,
}

/// 借来的状态（邻域、精修只读这几样）：同 TsState 的字段，plan 只读 rows、pads、blocks（extra 不看）
#[derive(Clone, Copy, Debug)]
pub struct TsView<'a> {
    pub seq: &'a [u32],
    pub w: f64,
    pub bays: Option<&'a [Bay]>,
    pub gaps: Option<&'a [String]>,
    pub plan: &'a SearchState,
    pub cuts: Option<&'a [[u32; 2]]>,
    pub dp: Option<&'a Arc<Dp>>,
}

impl TsState {
    /// 借成 TsView
    pub fn view(&self) -> TsView<'_> {
        TsView {
            seq: &self.seq,
            w: self.w,
            bays: self.bays.as_deref(),
            gaps: self.gaps.as_deref(),
            plan: &self.plan,
            cuts: self.cuts.as_deref(),
            dp: self.dp.as_ref(),
        }
    }

    /// keep() 留下的样子：去掉 cuts、dp（同 JS 的 keep：存档、best 里不留断行的缓存）
    pub fn kept(&self) -> TsState {
        TsState {
            cuts: None,
            dp: None,
            ..self.clone()
        }
    }
}

/// 一组在一套几何里断行要看的几样
#[derive(Clone, Copy, Debug)]
struct GroupGeo {
    pitch: f64,
    trail: f64,
    /// gapChunk(geo)
    chunk: f64,
    /// 跨线图用电力感应塔（graph.rowTower）时，平常自带空列、排紧以后没有了的（制造台）一定开缝，不然那几行没处放塔
    forced: bool,
}

impl GroupGeo {
    /// gapOn（typeset.js）：开没开供电缝。open：状态里开了（gaps 里有这组）
    fn gap_on(&self, open: bool) -> bool {
        (self.forced || open) && self.chunk > 0.0
    }
}

/// 排版内核一次搜索的上下文：图、caps、分身单元（JS 的 unitsOf(graph, caps)）、选项，和几张按单元、按组的表。只读
pub struct TsCtx<'g> {
    pub graph: &'g Graph,
    /// 每块最多几台（blockCaps）；JS 的 caps 是 null 时 None
    pub caps: Option<BlockCaps>,
    /// unitsOf(graph, caps)
    pub units: Units,
    pub params: TsParams,
    /// widthRange(graph, usable, aspect)：只看图和选项，算一次
    pub range: WidthRange,
    /// 每个单元（by_id 的下标）：组的下标、台数
    unit_g: Vec<u32>,
    unit_n: Vec<f64>,
    /// 各套几何（每套按组排）和断行的第几行用第几套（见 SeqInfo 的 geos、geo_at）
    geos: Vec<Vec<GroupGeo>>,
    geo_at: Vec<u32>,
    /// geos 里的间距、组尾都是小分数（见 breaks.rs 的 Spans）
    exact: bool,
    /// 每组：gapChunk（组自己的几何）、caps.get(g.id) ?? Infinity、这组的单元（下标，按序号）
    g_chunk: Vec<f64>,
    g_cap: Vec<f64>,
    g_units: Vec<Vec<u32>>,
    /// 开得了供电缝的组号（gapChunk > 0，graph.groups 的先后；gapNeighbor 的 pool）
    pool: Vec<String>,
    /// laplacianEigen(graph)：用到才算（JS 按 graph 缓存在 WeakMap 里）
    eigen: OnceLock<LapEigen>,
}

impl<'g> TsCtx<'g> {
    /// 建一次搜索的上下文：caps 是 blockCaps(graph, routeOptions)（排版内核一直有；测试里可以不给），分身单元按它切
    pub fn new(graph: &'g Graph, caps: Option<BlockCaps>, params: TsParams) -> Self {
        let units = units_of(graph, caps.as_ref());
        let mut unit_g = Vec::with_capacity(units.by_id.len());
        let mut unit_n = Vec::with_capacity(units.by_id.len());
        let mut g_units = vec![Vec::new(); graph.groups.len()];
        for (i, u) in units.by_id.values().enumerate() {
            assert!(
                u.count >= 0.0 && u.count.fract() == 0.0 && u.count < 1e9,
                "排版：单元 {} 的台数 {} 不是整数（JS 这里排出乱的结果）",
                u.id,
                u.count
            );
            unit_g.push(u.g.0);
            unit_n.push(u.count);
            g_units[u.g.0 as usize].push(i as u32);
        }
        let g_chunk: Vec<f64> = graph.groups.iter().map(gap_chunk).collect();
        let (geos, geo_at) = row_geos(graph, &g_chunk);
        // 1/64 的倍数、不太大：一行最多加几百万次也不会舍入。跨线对列宽时混出来的间距（1/x）不是，那种图照旧逐台累加
        let exact = geos.iter().flatten().all(|g| {
            [g.pitch, g.trail]
                .iter()
                .all(|x| (0.0..=4096.0).contains(x) && (x * 64.0).fract() == 0.0)
        });
        let g_cap = graph
            .groups
            .iter()
            .map(|g| {
                caps.as_ref()
                    .and_then(|c| c.get(&g.id))
                    .unwrap_or(f64::INFINITY)
            })
            .collect();
        let pool = graph
            .groups
            .iter()
            .zip(&g_chunk)
            .filter(|(_, &c)| c > 0.0)
            .map(|(g, _)| g.id.clone())
            .collect();
        let range = states::width_range_for(graph, params.usable, params.aspect, params.row_width);
        TsCtx {
            graph,
            caps,
            units,
            params,
            range,
            unit_g,
            unit_n,
            geos,
            geo_at,
            exact,
            g_chunk,
            g_cap,
            g_units,
            pool,
            eigen: OnceLock::new(),
        }
    }

    /// 状态里开了供电缝的组（gaps.includes(g.id)），按组下标
    fn open_gaps(&self, gaps: Option<&[String]>) -> Vec<bool> {
        let mut open = vec![false; self.graph.groups.len()];
        for gid in gaps.unwrap_or(&[]) {
            if let Some(gi) = self.group_index(gid) {
                open[gi] = true;
            }
        }
        open
    }

    /// 线南的块：断行从挨着线的那行（最上面）往下数，排完把行倒过来
    fn south(&self) -> bool {
        self.graph.row_side == Some(RowSide::South)
    }

    /// laplacianEigen(graph)：第一次用时算
    pub fn eigen(&self) -> &LapEigen {
        self.eigen.get_or_init(|| laplacian_eigen(self.graph))
    }

    /// 单元号 → 下标（不认识的 None）
    pub fn unit_index(&self, id: &str) -> Option<u32> {
        self.units.by_id.get_index_of(id).map(|i| i as u32)
    }

    /// 下标 → 单元号
    pub fn unit_id(&self, u: u32) -> &str {
        self.units
            .by_id
            .get_index(u as usize)
            .unwrap_or_else(|| panic!("排版：没有第 {u} 个单元"))
            .0
    }

    /// 单元号的队 → 下标的队（不认识的单元号报错）
    pub fn seq_of_ids<S: AsRef<str>>(&self, ids: &[S]) -> Result<Vec<u32>, String> {
        ids.iter()
            .map(|s| {
                self.unit_index(s.as_ref())
                    .ok_or_else(|| format!("排版：没有分身单元 {}", s.as_ref()))
            })
            .collect()
    }

    /// 单元的组（graph.groups 的下标）
    fn group_of(&self, u: u32) -> usize {
        self.unit_g[u as usize] as usize
    }

    /// unitsOf 的 expand：组号的队换成单元（下标）的队，每个组号就地换成它的几个单元。不认识的组号 panic（同 caps.rs）
    pub fn expand<S: AsRef<str>>(&self, gids: &[S]) -> Vec<u32> {
        let mut out = Vec::with_capacity(self.unit_g.len());
        for gid in gids {
            let gi = self
                .graph
                .by_id
                .get(gid.as_ref())
                .unwrap_or_else(|| panic!("unitsOf 的 expand：没有组 {}", gid.as_ref()));
            out.extend_from_slice(&self.g_units[gi.0 as usize]);
        }
        out
    }

    /// 组号的下标（graph.byId）
    fn group_index(&self, gid: &str) -> Option<usize> {
        self.graph.by_id.get(gid).map(|g| g.0 as usize)
    }

    /// 块号 → 所在的单元（下标）：块号是 单元号 或 单元号~t段号（unitOfBlock）；不认识的 None
    pub fn unit_of_block_index(&self, bid: &str) -> Option<u32> {
        self.unit_index(unit_of_block(bid))
    }

    /// `{ seq, W, bays?, gaps?, ...typeset(graph, seq, W, caps, bays, gaps, prevDp) }`：JS 里各处这么拼状态
    /// （热启动、邻域、精修的候选；bays、gaps 是 None 时没有这个键，排版时按 null）
    pub fn state(
        &self,
        seq: Vec<u32>,
        w: f64,
        bays: Option<Vec<Bay>>,
        gaps: Option<Vec<String>>,
        prev_dp: Option<&Dp>,
    ) -> TsState {
        self.built(self.draft(seq, w, bays, gaps, prev_dp))
    }

    /// 草稿拼成状态
    fn built(&self, d: TsDraft) -> TsState {
        TsState {
            plan: self.plan_of(&d.grid),
            seq: d.seq,
            w: d.w,
            bays: d.bays,
            gaps: d.gaps,
            cuts: Some(d.cuts),
            dp: d.dp,
        }
    }
}

/// seqInfo 的 geos 里只看图的那一半：平常一套（组自己的）；跨线图的一块（graph.rowPhases > 0）第 t 行用 rowGeo(graph, g, t)，
/// t 数到 rowPhases 为止（再往后都和它一样），挨着的几行一样时合用一套
fn row_geos(graph: &Graph, g_chunk: &[f64]) -> (Vec<Vec<GroupGeo>>, Vec<u32>) {
    let tower = graph.row_tower == Some(true);
    let of = |ids: &[GroupIdx]| -> Vec<GroupGeo> {
        ids.iter()
            .enumerate()
            .map(|(i, &x)| {
                let g = graph.group(x);
                GroupGeo {
                    pitch: g.pitch,
                    trail: g.trailing,
                    chunk: gap_chunk(g),
                    forced: tower && x.0 as usize != i && g_chunk[i] == 0.0,
                }
            })
            .collect()
    };
    let plain = (0..graph.groups.len() as u32).map(GroupIdx);
    let phases = graph.row_phases.unwrap_or(0.0);
    if phases.is_nan() || phases <= 0.0 {
        return (vec![of(&plain.collect::<Vec<_>>())], Vec::new());
    }
    let mut sets: Vec<Vec<GroupIdx>> = Vec::new();
    let mut at = Vec::new();
    for t in 0..=phases as usize {
        let ids: Vec<GroupIdx> = plain.clone().map(|g| graph.row_geo(g, t)).collect();
        if sets.last() != Some(&ids) {
            sets.push(ids);
        }
        at.push(sets.len() as u32 - 1);
    }
    (sets.iter().map(|ids| of(ids)).collect(), at)
}

/// JS 默认的字符串排序（Array.prototype.sort() 不给比较函数）：按 UTF-16 码元比
pub(crate) fn js_sort_strings(v: &mut [String]) {
    v.sort_by(|a, b| a.encode_utf16().cmp(b.encode_utf16()));
}

impl TsState {
    /// 队的单元号
    pub fn seq_ids<'c>(&self, ctx: &'c TsCtx) -> Vec<&'c str> {
        self.seq.iter().map(|&u| ctx.unit_id(u)).collect()
    }

    /// 写成 JS 的状态对象 `{ seq, W, bays?, gaps?, rows, blocks, pads, cuts? }`（键的先后同 JS；dp 不写）
    pub fn to_value(&self, ctx: &TsCtx) -> Value {
        let cx = Cx::default();
        let mut m = IndexMap::default();
        m.insert(
            "seq".to_string(),
            Value::Arr(
                self.seq
                    .iter()
                    .map(|&u| Value::Str(ctx.unit_id(u).to_string()))
                    .collect(),
            ),
        );
        m.insert("W".to_string(), Value::Num(self.w));
        if let Some(b) = &self.bays {
            m.insert("bays".to_string(), bays_value(b));
        }
        if let Some(g) = &self.gaps {
            m.insert("gaps".to_string(), g.to_v(&cx));
        }
        m.insert("rows".to_string(), self.plan.rows.to_v(&cx));
        m.insert(
            "blocks".to_string(),
            match &self.plan.blocks {
                Some(b) => b.to_v(&cx),
                None => Value::Null,
            },
        );
        m.insert("pads".to_string(), self.plan.pads.to_v(&cx));
        if let Some(c) = &self.cuts {
            m.insert("cuts".to_string(), cuts_value(c));
        }
        Value::Obj(m)
    }

    /// 换成 SearchState（JS 交来交去的形状）：rows、pads、blocks 照搬，seq（单元号）、W、bays、gaps、cuts 放进 extra。dp 不带
    pub fn to_search_state(&self, ctx: &TsCtx) -> SearchState {
        let mut ss = self.plan.clone();
        let Value::Obj(m) = self.to_value(ctx) else {
            unreachable!("to_value 写的是对象")
        };
        ss.extra = m
            .into_iter()
            .filter(|(k, _)| !matches!(k.as_str(), "rows" | "blocks" | "pads"))
            .collect();
        ss
    }

    /// 从 SearchState 读回来：extra 里要有 seq（单元号）、W，可以有 bays、gaps（null 和没有一样）、cuts；dp（JS 的缓存）不读、没有 dp。
    /// streets 只能没有或者是空的（排版内核不用辅路）；extra 里有别的键报错
    pub fn from_search_state(ss: &SearchState, ctx: &TsCtx) -> Result<TsState, String> {
        if !ss.streets().is_empty() {
            return Err("排版内核的状态不该有辅路（streets）".into());
        }
        let mut seq = None;
        let mut w = None;
        let mut bays = None;
        let mut gaps = None;
        let mut cuts = None;
        for (k, v) in &ss.extra {
            match k.as_str() {
                "seq" => {
                    let ids = strs_of(v).ok_or("seq 要是单元号的数组")?;
                    seq = Some(ctx.seq_of_ids(&ids)?);
                }
                "W" => w = Some(v.as_num().ok_or("W 要是数")?),
                "bays" => bays = opt_of(v, bays_of)?,
                "gaps" => {
                    gaps = opt_of(v, |x| {
                        strs_of(x)
                            .map(|s| s.into_iter().map(str::to_string).collect())
                            .ok_or_else(|| "gaps 要是组号的数组".to_string())
                    })?
                }
                "cuts" => cuts = Some(cuts_of(v)?),
                "dp" => {}
                _ => return Err(format!("排版内核的状态有不认识的键 {k}")),
            }
        }
        let mut plan = ss.clone();
        plan.extra = IndexMap::default();
        plan.streets = None;
        if plan.blocks.is_none() {
            return Err("排版内核的状态要有 blocks".into());
        }
        Ok(TsState {
            seq: seq.ok_or("缺 seq")?,
            w: w.ok_or("缺 W")?,
            bays,
            gaps,
            plan,
            cuts,
            dp: None,
        })
    }
}

/// bays 写成 JS 的 `[{ r, left }]`
pub fn bays_value(b: &[Bay]) -> Value {
    Value::Arr(
        b.iter()
            .map(|b| {
                Value::Obj(IndexMap::from_iter([
                    ("r".to_string(), Value::Num(b.r as f64)),
                    ("left".to_string(), Value::Bool(b.left)),
                ]))
            })
            .collect(),
    )
}

/// cuts 写成 JS 的 `[[起, 止]…]`
pub fn cuts_value(c: &[[u32; 2]]) -> Value {
    Value::Arr(
        c.iter()
            .map(|&[a, b]| Value::Arr(vec![Value::Num(a as f64), Value::Num(b as f64)]))
            .collect(),
    )
}

/// 读 JS 的 bays（`[{ r, left }]`；r 要是不小于 0 的整数）
pub fn bays_of(v: &Value) -> Result<Vec<Bay>, String> {
    let a = v.as_arr().ok_or("bays 要是数组")?;
    a.iter()
        .map(|b| {
            let r = b.get("r").and_then(Value::as_num).ok_or("站位要有 r")?;
            if !(r >= 0.0 && r.fract() == 0.0 && r <= u32::MAX as f64) || r.is_sign_negative() {
                return Err(format!("站位的 r 不是不小于 0 的整数：{r}"));
            }
            let left = b
                .get("left")
                .and_then(Value::as_bool)
                .ok_or("站位要有 left")?;
            Ok(Bay { r: r as u32, left })
        })
        .collect()
}

/// 读 JS 的 cuts（`[[起, 止]…]`，台号是不小于 0 的整数）
pub fn cuts_of(v: &Value) -> Result<Vec<[u32; 2]>, String> {
    let a = v.as_arr().ok_or("cuts 要是数组")?;
    a.iter()
        .map(|c| {
            let c = c
                .as_arr()
                .filter(|c| c.len() == 2)
                .ok_or("cuts 的每项要是 [起, 止]")?;
            let n = |x: &Value| {
                x.as_num()
                    .filter(|n| *n >= 0.0 && n.fract() == 0.0 && *n <= u32::MAX as f64)
                    .map(|n| n as u32)
                    .ok_or_else(|| "cuts 的台号要是不小于 0 的整数".to_string())
            };
            Ok([n(&c[0])?, n(&c[1])?])
        })
        .collect()
}

/// 字符串数组
fn strs_of(v: &Value) -> Option<Vec<&str>> {
    v.as_arr()?.iter().map(Value::as_str).collect()
}

/// null 当没有
fn opt_of<T>(v: &Value, f: impl FnOnce(&Value) -> Result<T, String>) -> Result<Option<T>, String> {
    match v {
        Value::Null => Ok(None),
        _ => f(v).map(Some),
    }
}

/// 块的定义（Dict 里没有就 panic：rows 里的块在 blocks 里一定有，JS 这里会读 undefined 的属性抛错）
pub(crate) fn block_of<'s>(plan: &'s SearchState, bid: &str) -> &'s model::state::Block {
    plan.blocks
        .as_ref()
        .and_then(|b| b.get(bid))
        .unwrap_or_else(|| panic!("排版：rows 里的块 {bid} 不在 blocks 里"))
}

/// 新的空 Dict（buildRows 的 pads、blocks）
pub(crate) fn dict<V>() -> Dict<V> {
    Dict::new()
}
