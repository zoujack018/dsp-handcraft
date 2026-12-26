//! 挑定一张以后再试两手（src/plan/carve.js 的 carveGroup）：同一行挨着的两块换个先后；一块前面的空列多几列、少几列。
//! 这里只重排骨架、走带（route），接站、供电、重走照旧由后处理做。JS 那份是退路，交回去的逐字一样（test/rust-engine.test.js）。
use model::conv::FromV;
use model::golden::Value;
use model::options::{Opt, RouteHooks};
use model::{Block, Graph, RouteOptions, SearchState};

use super::io::{route_options_of, truthy, Kept};
use super::{SearchCache, SearchError};
use crate::route::{resolve_options, route_lite, RouteScratch, Routed, Scored};
use crate::typeset::unit_of_block;

/// 两手各最多走几回带
const TRIES: usize = 10;
/// 换先后的最多交几张
const KEEP: usize = 2;

/// { source, ro, swaps, slide, station }：source 是挑定那张的骨架，它的 layout 只有宽、高、代价三个数
pub fn near(cache: &mut SearchCache, graph: &Graph, task: &Value) -> Result<Vec<Kept>, SearchError> {
    let cx = graph.cx();
    let get = |k: &str| task.get(k).unwrap_or(&Value::Undef);
    let ro = route_options_of(get("ro"), &cx)?;
    if let Some(why) = ro.unsupported() {
        return Err(SearchError::Unsupported(why));
    }
    let mut st = SearchState::from_v(get("source"), &cx)?;
    let layout = st.extra.shift_remove("layout").unwrap_or(Value::Undef);
    let num = |k: &str| match layout.get(k) {
        Some(Value::Num(x)) => Ok(*x),
        _ => Err(bad(format!("source.layout 缺 {k}"))),
    };
    let (width, height, cost) = (num("width")?, num("height")?, num("cost")?);
    if st.streets.is_none() {
        return Err(bad("source 缺 streets".to_string()));
    }
    // 主干内核的没有 seq，那时 W、bays、gaps 也不带
    if !st.extra.get("seq").is_some_and(truthy) {
        st.extra.clear();
    }
    let at = At { graph, opt: resolve_options(&ro), ro, st };
    let mut out = Vec::new();
    if at.st.blocks.is_none() || at.st.rows.is_empty() {
        return Ok(out);
    }
    if truthy(get("swaps")) {
        at.swaps(&mut cache.scratch, &mut out)?;
    }
    if truthy(get("slide")) {
        // 有站时收尾重，至少省一排的代价才值得再接一回
        let most = cost - if truthy(get("station")) { height.min(width) } else { 0.0 };
        out.extend(at.slide(&mut cache.scratch, most)?);
    }
    Ok(out)
}

fn bad(m: String) -> SearchError {
    SearchError::BadInput(m)
}

struct At<'g> {
    graph: &'g Graph,
    ro: RouteOptions,
    opt: Opt,
    st: SearchState,
}

impl At<'_> {
    fn block(&self, id: &str) -> Result<&Block, SearchError> {
        self.st.blocks.as_ref().and_then(|b| b.get(id)).ok_or_else(|| bad(format!("没有块 {id}")))
    }

    /// 走一回带：over 说这么贵的不要（代价的下限，早点知道就早点停），排不成的也不要
    fn route(&self, sc: &mut RouteScratch, st: &SearchState, over: &mut dyn FnMut(f64) -> bool) -> Result<Option<Box<Scored>>, SearchError> {
        let mut hooks = RouteHooks { reject_floor: Some(over), sooner: true };
        match route_lite(self.graph, st, &self.ro, &self.opt, &mut hooks, sc)? {
            Routed::Done(l) if l.feasible => Ok(Some(l)),
            r => {
                sc.give_back(r);
                Ok(None)
            }
        }
    }

    /// 换同一行挨着的两块，不是一组的才换。留面积最小的两张，一样大留代价低的
    fn swaps(&self, sc: &mut RouteScratch, out: &mut Vec<Kept>) -> Result<(), SearchError> {
        let mut found = Vec::new();
        let mut tried = 0;
        for (r, row) in self.st.rows.iter().enumerate() {
            for i in 1..row.len() {
                if tried == TRIES || self.block(&row[i - 1])?.gid == self.block(&row[i])?.gid {
                    continue;
                }
                tried += 1;
                let mut st = self.st.clone();
                st.rows[r].swap(i - 1, i);
                let Some(l) = self.route(sc, &st, &mut |_| false)? else {
                    continue;
                };
                // 排版内核一个单元可以切成几块（块号带 ~t），换完得还是那几个单元；继续优化从新的先后接着排
                if let Some(Value::Arr(seq)) = st.extra.get("seq") {
                    let units = snake(&st.rows);
                    if units.len() != seq.len() || !seq.iter().all(|u| u.as_str().is_some_and(|u| units.contains(&u))) {
                        continue;
                    }
                    let units = Value::Arr(units.into_iter().map(|u| Value::Str(u.to_string())).collect());
                    st.extra.insert("seq".to_string(), units);
                }
                found.push((l, st));
            }
        }
        found.sort_by(|(a, _), (b, _)| a.area.total_cmp(&b.area).then(a.cost.total_cmp(&b.cost)));
        out.extend(found.into_iter().take(KEEP).map(|(l, st)| kept(l, st)));
        Ok(())
    }

    /// 挪一块前面的空列，它到行尾一起动，不超过现在最宽的那行。先试最窄、最齐的，留代价最低的一张
    fn slide(&self, sc: &mut RouteScratch, most: f64) -> Result<Option<Kept>, SearchError> {
        let pad = |id: &str| self.st.pads.get(id).copied().unwrap_or(0.0);
        let mut widths = Vec::new();
        for row in &self.st.rows {
            let mut w = 0.0;
            for id in row {
                let b = self.block(id)?;
                let g = self.graph.group_by_id(&b.gid).ok_or_else(|| bad(format!("没有组 {}", b.gid)))?;
                w = w + pad(id) + b.n * g.pitch + g.trailing;
            }
            widths.push(w);
        }
        let (_, width) = ends(widths.iter().copied());
        let mut moves = Vec::new();
        for (r, row) in self.st.rows.iter().enumerate() {
            for id in row {
                for dx in [-1.0, 1.0, -2.0, 2.0, -3.0, 3.0] {
                    let gap = pad(id) + dx;
                    if !(0.0..=3.0).contains(&gap) || widths[r] + dx > width {
                        continue;
                    }
                    let (lo, hi) = ends(widths.iter().enumerate().map(|(i, w)| if i == r { w + dx } else { *w }));
                    moves.push((id, gap, hi, hi - lo));
                }
            }
        }
        moves.sort_by(|a, b| a.2.total_cmp(&b.2).then(a.3.total_cmp(&b.3)));
        let mut best: Option<(Box<Scored>, SearchState)> = None;
        for (id, gap, ..) in moves.into_iter().take(TRIES) {
            let mut st = self.st.clone();
            st.pads.insert(id.as_str(), gap);
            let mut over = |cost: f64| cost > most || best.as_ref().is_some_and(|b| cost >= b.0.cost);
            let l = self.route(sc, &st, &mut over)?;
            if let Some(l) = l.filter(|l| !over(l.cost)) {
                best = Some((l, st));
            }
        }
        Ok(best.map(|(l, st)| kept(l, st)))
    }
}

/// 最小、最大
fn ends(l: impl Iterator<Item = f64>) -> (f64, f64) {
    l.fold((f64::INFINITY, f64::NEG_INFINITY), |(lo, hi), x| (lo.min(x), hi.max(x)))
}

/// 照蛇形（单数行倒着）数，各个单元头一次出现的先后
fn snake(rows: &[Vec<String>]) -> Vec<&str> {
    let mut out: Vec<&str> = Vec::new();
    for (j, row) in rows.iter().enumerate() {
        for i in 0..row.len() {
            let u = unit_of_block(&row[if j % 2 == 1 { row.len() - 1 - i } else { i }]);
            if !out.contains(&u) {
                out.push(u);
            }
        }
    }
    out
}

fn kept(l: Box<Scored>, st: SearchState) -> Kept {
    Kept {
        layout: l.into_layout_of(&st),
        streets: st.streets().to_vec(),
        rows: st.rows,
        pads: st.pads,
        blocks: st.blocks.unwrap_or_default(),
        extra: st.extra,
    }
}
