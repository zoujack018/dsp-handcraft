//! tools/perf/bench.mjs 哈希的那一组数（每个排法一组）：
//! `[cost, width, height, belts, feasible, 罚分 [kind, amount]…, 高架 [level, cells]…, 分拣器 [col, length, side]…, holes?.growth, powerPlan?.extraArea]`。
//! 标准答案的 bench.json 存了 600 个排法每个一组：Rust 版 route() 算出布局后用 `BenchTuple::of` 拿去比，不用整份结果
use crate::conv::{Cx, Error, FromV, Rd, Res, ToV, Wr};
use crate::layout::{Cell, Layout, PenaltyKind, Side};
use golden::Value;

#[derive(Clone, Debug, PartialEq)]
pub struct BenchTuple {
    pub cost: f64,
    pub width: f64,
    pub height: f64,
    pub belts: f64,
    pub feasible: bool,
    pub penalties: Vec<(PenaltyKind, f64)>,
    pub legs: Vec<(f64, Vec<Cell>)>,
    pub sorters: Vec<(f64, f64, Side)>,
    /// `L.holes?.growth`：没有 holes 时 undefined（None）
    pub holes_growth: Option<f64>,
    /// `L.powerPlan?.extraArea`：没有 powerPlan 时 undefined（None）
    pub extra_area: Option<f64>,
}

impl BenchTuple {
    /// 从布局取（同 bench.mjs）
    pub fn of(l: &Layout) -> Self {
        BenchTuple {
            cost: l.cost,
            width: l.width,
            height: l.height,
            belts: l.belts,
            feasible: l.feasible,
            penalties: l.penalties.iter().map(|p| (p.kind, p.amount)).collect(),
            legs: l.legs.iter().map(|g| (g.level, g.cells.clone())).collect(),
            sorters: l
                .sorter_list
                .iter()
                .map(|s| (s.col, s.length, s.side))
                .collect(),
            holes_growth: l.holes.as_ref().map(|h| h.growth),
            extra_area: l.power_plan.as_ref().map(|p| p.extra_area),
        }
    }
}

fn arr(v: &Value, n: usize) -> Res<&[Value]> {
    v.as_arr()
        .filter(|a| a.len() == n)
        .ok_or_else(|| Error::new(format!("要 {n} 个元素的数组")))
}
fn undef_or<T: FromV>(v: &Value, cx: &Cx) -> Res<Option<T>> {
    match v {
        Value::Undef => Ok(None),
        _ => T::from_v(v, cx).map(Some),
    }
}

impl FromV for BenchTuple {
    fn from_v(v: &Value, cx: &Cx) -> Res<Self> {
        let a = arr(v, 10)?;
        let pairs = |i: usize| -> Res<&[Value]> {
            a[i].as_arr()
                .ok_or_else(|| Error::new(format!("第 {i} 项要数组")))
        };
        let at = |i: usize| move |e: Error| e.at(&format!("[{i}]"));
        Ok(BenchTuple {
            cost: f64::from_v(&a[0], cx).map_err(at(0))?,
            width: f64::from_v(&a[1], cx).map_err(at(1))?,
            height: f64::from_v(&a[2], cx).map_err(at(2))?,
            belts: f64::from_v(&a[3], cx).map_err(at(3))?,
            feasible: bool::from_v(&a[4], cx).map_err(at(4))?,
            penalties: pairs(5)?
                .iter()
                .map(|p| {
                    arr(p, 2).and_then(|p| {
                        Ok((PenaltyKind::from_v(&p[0], cx)?, f64::from_v(&p[1], cx)?))
                    })
                })
                .collect::<Res<_>>()
                .map_err(at(5))?,
            legs: pairs(6)?
                .iter()
                .map(|p| {
                    arr(p, 2).and_then(|p| {
                        Ok((f64::from_v(&p[0], cx)?, Vec::<Cell>::from_v(&p[1], cx)?))
                    })
                })
                .collect::<Res<_>>()
                .map_err(at(6))?,
            sorters: pairs(7)?
                .iter()
                .map(|p| {
                    arr(p, 3).and_then(|p| {
                        Ok((
                            f64::from_v(&p[0], cx)?,
                            f64::from_v(&p[1], cx)?,
                            Side::from_v(&p[2], cx)?,
                        ))
                    })
                })
                .collect::<Res<_>>()
                .map_err(at(7))?,
            holes_growth: undef_or(&a[8], cx).map_err(at(8))?,
            extra_area: undef_or(&a[9], cx).map_err(at(9))?,
        })
    }
}

impl ToV for BenchTuple {
    fn to_v(&self, cx: &Cx) -> Value {
        let undef = |x: &Option<f64>| x.map_or(Value::Undef, Value::Num);
        Value::Arr(vec![
            Value::Num(self.cost),
            Value::Num(self.width),
            Value::Num(self.height),
            Value::Num(self.belts),
            Value::Bool(self.feasible),
            Value::Arr(
                self.penalties
                    .iter()
                    .map(|(k, a)| Value::Arr(vec![k.to_v(cx), Value::Num(*a)]))
                    .collect(),
            ),
            Value::Arr(
                self.legs
                    .iter()
                    .map(|(l, cs)| Value::Arr(vec![Value::Num(*l), cs.to_v(cx)]))
                    .collect(),
            ),
            Value::Arr(
                self.sorters
                    .iter()
                    .map(|(c, n, s)| Value::Arr(vec![Value::Num(*c), Value::Num(*n), s.to_v(cx)]))
                    .collect(),
            ),
            undef(&self.holes_growth),
            undef(&self.extra_area),
        ])
    }
}

/// bench.json：哈希（前 12 位十六进制）和每个排法一组数
#[derive(Clone, Debug, PartialEq)]
pub struct Bench {
    pub hash: String,
    pub tuples: Vec<BenchTuple>,
}

impl FromV for Bench {
    fn from_v(v: &Value, cx: &Cx) -> Res<Self> {
        let mut r = Rd::new(v, cx, "Bench")?;
        let out = Bench {
            hash: r.req("hash")?,
            tuples: r.req("tuples")?,
        };
        r.end()?;
        Ok(out)
    }
}
impl ToV for Bench {
    fn to_v(&self, cx: &Cx) -> Value {
        let mut w = Wr::new(cx);
        w.req("hash", &self.hash);
        w.req("tuples", &self.tuples);
        w.done()
    }
}
