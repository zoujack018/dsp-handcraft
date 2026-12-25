//! 排版内核（routeOptions.core === 'typeset'，src/plan/typeset.js）在搜索里的几个口子，接 [`crate::typeset`]（[`TsCtx`]）。
//!
//! 状态照 JS 的样子走 [`SearchState`]：rows、pads、blocks 是排出来的排法；seq（单元号）、W、bays、gaps、cuts 在 extra 里，
//! 先后同 JS 的状态 `{ seq, W, bays?, gaps?, rows, blocks, pads, cuts, dp? }`（keep 照抄 seq、W、bays、gaps，见 search.rs 的 kept_state）。
//! runRound 在当前排法旁边另带一份排版内核里的样子（[`Live`]，连断行的缓存 dp；dp 不是数据，不放进 extra，只为提速，有没有结果都一样）。
//! 起点（初始解、热启动、接力那张）不带：JS 的初始解也不带；热启动那张 JS 带着，这里第一步从头断行，结果一样。
//!
//! 1. [`setup`]：searchSetup 里排版内核那几项（JS 的 S）建 [`TsCtx`]：caps = blockCaps(graph, routeOptions)，stations（stationHoles 时
//!    stationEstimate，否则 0），gapsOn（power 是 'tesla'），aspect（aspectTarget ?? null；model 的 RouteOptions 没有这个键，在 extra 里），
//!    usable、lanky（search.rs 算好的）。主干内核的 masterCaps 这时是 None（JS 同）。
//! 2. [`states`]：makeStates 的 typesetStates。
//! 3. [`warm_state`]：prepare 的接力起点 `{ seq: warm.seq, W: warm.W, bays?, gaps?, ...typeset(graph, warm.seq, warm.W, caps, warm.bays, warm.gaps) }`。
//! 4. [`neighbor`]：runRound 的 step，typesetNeighbor（progress 是 i / iterations，起点扰动那 10 步是 None）。动作的账记成 'typeset'。
//! 5. [`polish_candidates`]：runRound 末尾定点精修挨个评估的候选（polishCandidates）。精修本身（place.js 的 polish）在 search.rs。
//!
//! 起点交过来时 extra 里的 seq 按单元号查一遍下标（[`parse`]）；rows、blocks 不复制（[`TsView`] 借着用）。
use std::rc::Rc;
use std::sync::Arc;

use model::golden::fast::IndexMap;
use model::golden::Value;
use model::options::PowerKind;
use model::{Graph, RouteOptions, SearchState};

use super::SearchError;
use crate::caps::{block_caps, station_estimate};
use crate::typeset::{
    bays_of, bays_value, cuts_of, cuts_value, Bay, Dp, TsCtx, TsDraft, TsParams, TsState, TsView,
};

/// searchSetup 里排版内核的几项（JS 的 S.caps、stations、gapsOn、aspect，连同 usable、lanky）：都在 ctx 里（ctx.caps、ctx.params）
pub struct TsSetup<'g> {
    pub ctx: TsCtx<'g>,
}

fn bad(m: impl Into<String>) -> SearchError {
    SearchError::BadInput(m.into())
}

/// searchSetup 的排版内核那几项。aspectTarget 不是数（也不是 null、undefined）时报错（JS 会照 `aspect > 0` 比下去）
pub fn setup<'g>(
    graph: &'g Graph,
    ro: &RouteOptions,
    usable: Option<f64>,
    lanky: bool,
) -> Result<TsSetup<'g>, SearchError> {
    let aspect = match ro.extra.get("aspectTarget") {
        None | Some(Value::Null | Value::Undef) => None,
        Some(Value::Num(x)) => Some(*x),
        Some(v) => return Err(bad(format!("aspectTarget 要是数，实际是{}", v.kind()))),
    };
    let caps = block_caps(graph, ro, false);
    let stations = if ro.station_holes == Some(true) {
        station_estimate(graph, ro)
    } else {
        0.0
    };
    let gaps_on = matches!(ro.power, Some(Some(PowerKind::Tesla)));
    let params = TsParams {
        usable,
        stations,
        gaps_on,
        aspect,
        row_width: ro.row_width,
        lanky,
    };
    Ok(TsSetup {
        ctx: TsCtx::new(graph, Some(caps), params),
    })
}

/// 排法 extra 里排版内核的几样：seq（单元号）、W、bays?、gaps?、cuts?
fn extra_of(ctx: &TsCtx, x: &Parsed) -> IndexMap<String, Value> {
    let mut extra = IndexMap::with_capacity_and_hasher(5, Default::default());
    let seq = x
        .seq
        .iter()
        .map(|&u| Value::Str(ctx.unit_id(u).to_string()))
        .collect();
    extra.insert("seq".to_string(), Value::Arr(seq));
    extra.insert("W".to_string(), Value::Num(x.w));
    if let Some(b) = &x.bays {
        extra.insert("bays".to_string(), bays_value(b));
    }
    if let Some(g) = &x.gaps {
        let g = g.iter().map(|s| Value::Str(s.clone())).collect();
        extra.insert("gaps".to_string(), Value::Arr(g));
    }
    if let Some(c) = &x.cuts {
        extra.insert("cuts".to_string(), cuts_value(c));
    }
    extra
}

/// 排版内核的状态换成搜索里的排法：rows、pads、blocks 挪过去，别的写进 extra（dp 不带）
fn to_search(ctx: &TsCtx, st: TsState) -> SearchState {
    let x = Parsed {
        seq: st.seq,
        w: st.w,
        bays: st.bays,
        gaps: st.gaps,
        cuts: st.cuts,
    };
    let mut ss = st.plan;
    ss.extra = extra_of(ctx, &x);
    ss
}

/// 搜索里的排法读回排版内核的几样（extra 的 seq、W、bays、gaps、cuts），rows、pads、blocks 借排法本身的（[`Parsed::view`]）
pub struct Parsed {
    seq: Vec<u32>,
    w: f64,
    bays: Option<Vec<Bay>>,
    gaps: Option<Vec<String>>,
    cuts: Option<Vec<[u32; 2]>>,
}

impl Parsed {
    /// 拼成 TsView：plan 是读它的那张排法，dp 是 runRound 另带的
    pub fn view<'a>(&'a self, st: &'a SearchState, dp: Option<&'a Arc<Dp>>) -> TsView<'a> {
        TsView {
            seq: &self.seq,
            w: self.w,
            bays: self.bays.as_deref(),
            gaps: self.gaps.as_deref(),
            plan: st,
            cuts: self.cuts.as_deref(),
            dp,
        }
    }
}

/// 退火的当前排法在排版内核里的样子，跟着它走：不用每一步从 extra 里读回来
pub struct Live {
    x: Parsed,
    /// 断行的缓存（JS 的 st.dp）
    dp: Option<Arc<Dp>>,
}

impl Live {
    /// 从排法读回来（起点；不带断行缓存，第一步从头断行，结果一样）
    pub fn read(t: &TsSetup, st: &SearchState) -> Result<Self, SearchError> {
        Ok(Live {
            x: parse(t, st)?,
            dp: None,
        })
    }

    /// 认排法用的键（同 [`TsDraft`] 的）
    pub fn key(&self, t: &TsSetup) -> Option<Rc<[u16]>> {
        let x = &self.x;
        let (bays, gaps) = (x.bays.as_deref(), x.gaps.as_deref());
        t.ctx.key_of(&x.seq, x.cuts.as_deref()?, bays, gaps)
    }

    /// 排法的 extra
    pub fn extra(&self, t: &TsSetup) -> IndexMap<String, Value> {
        extra_of(&t.ctx, &self.x)
    }
}

impl From<TsDraft> for Live {
    fn from(d: TsDraft) -> Self {
        Live {
            x: Parsed {
                seq: d.seq,
                w: d.w,
                bays: d.bays,
                gaps: d.gaps,
                cuts: Some(d.cuts),
            },
            dp: d.dp,
        }
    }
}

/// 字符串的数组
fn strs(v: &Value, what: &str) -> Result<Vec<String>, SearchError> {
    v.as_arr()
        .and_then(|a| a.iter().map(|x| x.as_str().map(str::to_string)).collect())
        .ok_or_else(|| bad(format!("{what} 要是字符串的数组")))
}

/// 可以没有、null、undefined 的键（JS 的 `x ? … : 没有`）
fn present<'v>(m: &'v IndexMap<String, Value>, k: &str) -> Option<&'v Value> {
    m.get(k)
        .filter(|v| !matches!(v, Value::Null | Value::Undef))
}

/// 读排法 extra 里的排版内核那几样：seq（单元号，换成这个 ctx 的下标）、W 必有，bays、gaps、cuts 可以没有
pub fn parse(t: &TsSetup, st: &SearchState) -> Result<Parsed, SearchError> {
    let x = &st.extra;
    let seq = match x.get("seq") {
        Some(Value::Arr(a)) => a
            .iter()
            .map(|v| {
                v.as_str()
                    .and_then(|s| t.ctx.unit_index(s))
                    .ok_or_else(|| bad(format!("排法的 seq 里有不认识的单元 {}", golden_text(v))))
            })
            .collect::<Result<Vec<u32>, _>>()?,
        _ => return Err(bad("排版内核的排法没有 seq")),
    };
    let w = match x.get("W") {
        Some(Value::Num(w)) => *w,
        _ => return Err(bad("排版内核的排法没有 W（数）")),
    };
    let bays = present(x, "bays")
        .map(|v| bays_of(v).map_err(bad))
        .transpose()?;
    let gaps = present(x, "gaps").map(|v| strs(v, "gaps")).transpose()?;
    let cuts = present(x, "cuts")
        .map(|v| cuts_of(v).map_err(bad))
        .transpose()?;
    Ok(Parsed {
        seq,
        w,
        bays,
        gaps,
        cuts,
    })
}

fn golden_text(v: &Value) -> String {
    model::golden::to_text(v)
}

/// makeStates 的 typesetStates(graph, usable, caps, stations, gapsOn, aspect, lanky)（初始解不带 dp）
pub fn states(t: &TsSetup) -> Vec<SearchState> {
    t.ctx
        .typeset_states()
        .into_iter()
        .map(|st| to_search(&t.ctx, st))
        .collect()
}

/// prepare 的接力起点：warm 是 `{ seq（单元号）, W, bays: null | […], gaps: null | […] }`（plan/index.js 的 warmOf），
/// bays、gaps 是真值才带（JS 的 `warm.bays ? { bays } : {}`），照它们排一遍
pub fn warm_state(t: &TsSetup, warm: &Value) -> Result<SearchState, SearchError> {
    let m = warm.as_obj().ok_or_else(|| bad("warm 要是对象"))?;
    let ids = strs(m.get("seq").unwrap_or(&Value::Undef), "warm.seq")?;
    let seq = t.ctx.seq_of_ids(&ids).map_err(bad)?;
    let w = match m.get("W") {
        Some(Value::Num(w)) => *w,
        _ => return Err(bad("warm.W 要是数")),
    };
    let bays = present(m, "bays")
        .map(|v| bays_of(v).map_err(bad))
        .transpose()?;
    let gaps = present(m, "gaps")
        .map(|v| strs(v, "warm.gaps"))
        .transpose()?;
    let st = t.ctx.state(seq, w, bays, gaps, None);
    Ok(to_search(&t.ctx, st))
}

/// runRound 的一步（typesetNeighbor）：st 是当前排法，live 是它在排版内核里的样子，hot 没有时是 None（起点扰动那几步），
/// progress 是 i / iterations。交回草稿（要用时 [`plan_of`] 才拼 rows、blocks、pads）
pub fn neighbor<R: FnMut() -> f64>(
    t: &TsSetup,
    st: &SearchState,
    live: &Live,
    rand: &mut R,
    hot: Option<&[String]>,
    progress: Option<f64>,
) -> TsDraft {
    let view = live.x.view(st, live.dp.as_ref());
    t.ctx
        .neighbor_draft(view, rand, hot.unwrap_or(&[]), progress)
        .0
}

/// 草稿的 rows、blocks、pads（extra 空着：route() 不看）
pub fn plan_of(t: &TsSetup, d: &TsDraft) -> SearchState {
    t.ctx.plan_of(&d.grid)
}

/// 定点精修的候选（polishCandidates(graph, cur, cur.layout.hot, caps, usable, gapsOn, aspect)）：cur 是 keep 过的排法，
/// p 是 parse(cur)。惰性的，取多少排多少
pub fn polish_candidates<'a, 'g>(
    t: &'a TsSetup<'g>,
    cur: &'a SearchState,
    p: &'a Parsed,
    hot: &[String],
) -> impl Iterator<Item = SearchState> + 'a {
    let ctx = &t.ctx;
    ctx.polish_candidates(p.view(cur, None), hot)
        .map(move |st| to_search(ctx, st))
}
