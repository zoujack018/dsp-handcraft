//! 按 model 的类型读 tools/rust/dump-route.mjs 导的标准答案（目录见 golden::route）
use crate::bench::Bench;
use crate::calc::{Calc, CalcInput};
use crate::conv::{from_value, Cx, FromV, Rd, Res, ToV, Wr};
use crate::graph::Graph;
use crate::layout::Layout;
use crate::options::{Opt, RouteOptions};
use crate::state::SearchState;
use golden::Value;
use std::path::Path;

/// route/NNN.json：一个排法、route() 的结果、rejectFloor 被问到的下限
#[derive(Clone, Debug, PartialEq)]
pub struct RouteDoc {
    pub state: SearchState,
    pub layout: Layout,
    /// 带一个永远答「不拒」的 rejectFloor（earlySorters false）时依次被问到的下限
    pub floors: Vec<f64>,
    /// 同上，earlySorters true
    pub floors_early: Vec<f64>,
}

impl FromV for RouteDoc {
    fn from_v(v: &Value, cx: &Cx) -> Res<Self> {
        let mut r = Rd::new(v, cx, "RouteDoc")?;
        let out = RouteDoc {
            state: r.req("state")?,
            layout: r.req("layout")?,
            floors: r.req("floors")?,
            floors_early: r.req("floorsEarly")?,
        };
        r.end()?;
        Ok(out)
    }
}
impl ToV for RouteDoc {
    fn to_v(&self, cx: &Cx) -> Value {
        let mut w = Wr::new(cx);
        w.req("state", &self.state);
        w.req("layout", &self.layout);
        w.req("floors", &self.floors);
        w.req("floorsEarly", &self.floors_early);
        w.done()
    }
}

/// 一条线除了 route/ 以外的文件
#[derive(Clone, Debug)]
pub struct CaseData {
    pub calc_input: CalcInput,
    pub calc: Calc,
    pub graph: Graph,
    pub options: RouteOptions,
    /// JS 合好的 opt（{...DEFAULTS, ...options, penalty: …}），对 `options.resolve()` 用
    pub opt: Opt,
    pub states: Vec<SearchState>,
    pub bench: Bench,
}

fn read<T: FromV>(dir: &Path, name: &str) -> T {
    let p = dir.join(name);
    from_value(&golden::load(&p)).unwrap_or_else(|e| panic!("{}：{e}", p.display()))
}

impl CaseData {
    pub fn load(case: &golden::route::Case) -> Self {
        let d = &case.dir;
        CaseData {
            calc_input: read(d, "calc-input.json"),
            calc: read(d, "calc.json"),
            graph: read(d, "graph.json"),
            options: read(d, "route-options.json"),
            opt: read(d, "route-opt.json"),
            states: read(d, "states.json"),
            bench: read(d, "bench.json"),
        }
    }
    /// route/NNN.json 读成 RouteDoc（布局里的组引用按这条线的 graph 换成下标）
    pub fn route_doc(&self, file: &Path) -> RouteDoc {
        let v = golden::load(file);
        RouteDoc::from_v(&v, &self.graph.cx()).unwrap_or_else(|e| panic!("{}：{e}", file.display()))
    }
}
