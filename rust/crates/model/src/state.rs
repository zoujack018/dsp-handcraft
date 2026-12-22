//! 搜索状态（src/plan/place.js、typeset.js）：route() 吃的 rows / pads / blocks / streets
use crate::conv::{Cx, Dict, FromV, Rd, Res, ToV, Wr};
use crate::record;
use golden::fast::IndexMap;
use golden::Value;

record! {
    /// 块：属于哪组、几台
    pub struct Block {
        gid: String = req "gid",
        n: f64 = req "n",
    }
}

/// 一个排法。块号的写法见 contracts.md §3（`g3`、`g3~w1`、`g3~<随机>`、`g3#2`……），route 只读块的 gid、n。
/// 键的先后算数：邻域按 `Object.keys(st.blocks)` 的下标挑块，所以 pads、blocks 是 Dict
#[derive(Clone, Debug, PartialEq, Default)]
pub struct SearchState {
    /// 自下而上每行的块号，行内从左到右
    pub rows: Vec<Vec<String>>,
    /// 块左边空几列
    pub pads: Dict<f64>,
    /// 块的定义；None（JS 的 null）是每组一块、块号就是组号
    pub blocks: Option<Dict<Block>>,
    /// 辅路：相对生产区第一列的列号（可重复，route 里去重排序）；没有这个键时 route 按 [] 算
    pub streets: Option<Vec<f64>>,
    /// 别的键（排版内核的 seq、W、bays、gaps……），原样留着
    pub extra: IndexMap<String, Value>,
}

impl SearchState {
    /// route() 的 streets 参数（没有时是空的）
    pub fn streets(&self) -> &[f64] {
        self.streets.as_deref().unwrap_or(&[])
    }
}

impl FromV for SearchState {
    fn from_v(v: &Value, cx: &Cx) -> Res<Self> {
        let mut r = Rd::new(v, cx, "SearchState")?;
        let rows = r.req("rows")?;
        let pads = r.req("pads")?;
        let blocks = r.nul("blocks")?;
        let streets = r.opt("streets")?;
        let extra = r.rest();
        r.end()?;
        Ok(SearchState {
            rows,
            pads,
            blocks,
            streets,
            extra,
        })
    }
}

impl ToV for SearchState {
    fn to_v(&self, cx: &Cx) -> Value {
        let mut w = Wr::new(cx);
        w.req("rows", &self.rows);
        w.req("pads", &self.pads);
        w.nul("blocks", &self.blocks);
        w.opt("streets", &self.streets);
        w.rest(&self.extra);
        w.done()
    }
}
