//! 动作的账和工作量的账（place.js 的 MOVE_FIELDS、newMoveStats、moveCell、addMoveStats、topHardKind、hardSum、
//! newRoundWork、initWork 的结果）：routeOptions.moveStats / workStats 是 true 时才记，只读（不抽随机数、不多算、不改状态）。
//! 写出来的样子同 JS（moves、按种类的表是 JS 对象，键照第一次出现的先后）。
use model::conv::{Cx, Dict, Error, FromV, Rd, Res, ToV, Wr};
use model::golden::fast::IndexMap;
use model::golden::Value;
use model::layout::PenaltyKind;

/// 每格的数（MOVE_FIELDS）：n 提了几次；same 没改状态；early 被提前拒绝；rej 算完了没接受；acc 接受了；
/// down 接受了且代价比当前低；hard 接受了且硬罚合计比当前低；best 刷新了这一轮的最好
pub const MOVE_FIELDS: [&str; 8] = ["n", "same", "early", "rej", "acc", "down", "hard", "best"];

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct MoveCell {
    pub n: f64,
    pub same: f64,
    pub early: f64,
    pub rej: f64,
    pub acc: f64,
    pub down: f64,
    pub hard: f64,
    pub best: f64,
}

impl MoveCell {
    fn fields(&self) -> [f64; 8] {
        [
            self.n, self.same, self.early, self.rej, self.acc, self.down, self.hard, self.best,
        ]
    }
    fn add(&mut self, o: &MoveCell) {
        self.n += o.n;
        self.same += o.same;
        self.early += o.early;
        self.rej += o.rej;
        self.acc += o.acc;
        self.down += o.down;
        self.hard += o.hard;
        self.best += o.best;
    }
}

/// 一轮（或几轮加起来）动作的账：动作名 → 当时最要紧的硬罚种类 → 一格；另按进度十等分的提出、接受次数
#[derive(Clone, Debug, PartialEq)]
pub struct MoveStats {
    pub moves: IndexMap<String, IndexMap<String, MoveCell>>,
    pub n_by_tenth: [f64; 10],
    pub acc_by_tenth: [f64; 10],
}

impl Default for MoveStats {
    fn default() -> Self {
        MoveStats {
            moves: IndexMap::default(),
            n_by_tenth: [0.0; 10],
            acc_by_tenth: [0.0; 10],
        }
    }
}

impl MoveStats {
    /// moveCell(stats, move, kind)：没有就建
    pub fn cell(&mut self, mv: &str, kind: &str) -> &mut MoveCell {
        self.moves
            .entry(mv.to_string())
            .or_default()
            .entry(kind.to_string())
            .or_default()
    }
    /// addMoveStats(into, from)
    pub fn add(&mut self, from: &MoveStats) {
        for (mv, by_kind) in &from.moves {
            for (kind, c) in by_kind {
                self.cell(mv, kind).add(c);
            }
        }
        for t in 0..10 {
            self.n_by_tenth[t] += from.n_by_tenth[t];
            self.acc_by_tenth[t] += from.acc_by_tenth[t];
        }
    }
}

impl ToV for MoveCell {
    fn to_v(&self, _: &Cx) -> Value {
        Value::Obj(
            MOVE_FIELDS
                .iter()
                .zip(self.fields())
                .map(|(k, v)| (k.to_string(), Value::Num(v)))
                .collect(),
        )
    }
}

impl FromV for MoveCell {
    fn from_v(v: &Value, cx: &Cx) -> Res<Self> {
        let mut r = Rd::new(v, cx, "MoveCell")?;
        let out = MoveCell {
            n: r.req("n")?,
            same: r.req("same")?,
            early: r.req("early")?,
            rej: r.req("rej")?,
            acc: r.req("acc")?,
            down: r.req("down")?,
            hard: r.req("hard")?,
            best: r.req("best")?,
        };
        r.end()?;
        Ok(out)
    }
}

fn tenths(v: &Value, cx: &Cx) -> Res<[f64; 10]> {
    let list = Vec::<f64>::from_v(v, cx)?;
    list.try_into()
        .map_err(|l: Vec<f64>| Error::new(format!("要 10 个数，实际 {} 个", l.len())))
}

impl ToV for MoveStats {
    fn to_v(&self, cx: &Cx) -> Value {
        let moves: Dict<Dict<MoveCell>> = self
            .moves
            .iter()
            .map(|(k, by)| {
                (
                    k.clone(),
                    by.iter().map(|(kk, c)| (kk.clone(), *c)).collect(),
                )
            })
            .collect();
        let mut w = Wr::new(cx);
        w.req("moves", &moves);
        w.req("nByTenth", &self.n_by_tenth.to_vec());
        w.req("accByTenth", &self.acc_by_tenth.to_vec());
        w.done()
    }
}

impl FromV for MoveStats {
    fn from_v(v: &Value, cx: &Cx) -> Res<Self> {
        let mut r = Rd::new(v, cx, "MoveStats")?;
        let moves: Dict<Dict<MoveCell>> = r.req("moves")?;
        let n: Value = r.req("nByTenth")?;
        let a: Value = r.req("accByTenth")?;
        r.end()?;
        Ok(MoveStats {
            moves: moves
                .iter()
                .map(|(k, by)| {
                    (
                        k.clone(),
                        by.iter().map(|(kk, c)| (kk.clone(), *c)).collect(),
                    )
                })
                .collect(),
            n_by_tenth: tenths(&n, cx)?,
            acc_by_tenth: tenths(&a, cx)?,
        })
    }
}

/// topHardKind：最要紧的硬罚（不是软罚、amount 最大的那条，并列取先出现的）的种类，没有硬罚是 none
pub fn top_hard_kind(pens: impl Iterator<Item = (PenaltyKind, f64)>) -> &'static str {
    let mut top: Option<(PenaltyKind, f64)> = None;
    for (kind, amount) in pens {
        if !kind.soft() && top.is_none_or(|t| amount > t.1) {
            top = Some((kind, amount));
        }
    }
    top.map_or("none", |t| t.0.as_str())
}

/// hardSum：硬罚合计（非软罚的 amount 按先后加）
pub fn hard_sum(pens: impl Iterator<Item = (PenaltyKind, f64)>) -> f64 {
    let mut sum = 0.0;
    for (kind, amount) in pens {
        if !kind.soft() {
            sum += amount;
        }
    }
    sum
}

model::record! {
    /// 一轮的工作量（newRoundWork）：steps 走了几步；same 邻域没改状态；repeat 这一轮里提过的排法又被提出；头一回见的按在哪儿收场分
    /// pre（高架之前那一问拒了）、want（补上分拣器位那一问拒了）、late（往后才拒或算完了没接受）、acc（算完了接受）；
    /// start 这一轮起点评估了几次；polish、polishRej 定点精修（排版内核）；cut 到了时间上限停的；routeCalls 这一轮调了几次 route()
    pub struct RoundWork {
        s: f64 = req "s",
        steps: f64 = req "steps",
        same: f64 = req "same",
        repeat: f64 = req "repeat",
        pre: f64 = req "pre",
        want: f64 = req "want",
        late: f64 = req "late",
        acc: f64 = req "acc",
        start: f64 = req "start",
        polish: f64 = req "polish",
        polish_rej: f64 = req "polishRej",
        cut: f64 = req "cut",
        route_calls: f64 = req "routeCalls",
    }
}

impl RoundWork {
    /// newRoundWork(s)
    pub fn new(s: u32) -> Self {
        RoundWork {
            s: s as f64,
            steps: 0.0,
            same: 0.0,
            repeat: 0.0,
            pre: 0.0,
            want: 0.0,
            late: 0.0,
            acc: 0.0,
            start: 0.0,
            polish: 0.0,
            polish_rej: 0.0,
            cut: 0.0,
            route_calls: 0.0,
        }
    }
}

model::record! {
    /// 评估初始解、热启动、收尾上的活（initWork）：states 初始解几个，unique 去掉一模一样的还剩几个，
    /// fresh 是 0 时这一份上一段刚评估过，warm 热启动几张，conclude 收尾评估了几次
    pub struct InitWork {
        states: f64 = req "states",
        unique: f64 = req "unique",
        fresh: f64 = req "fresh",
        warm: f64 = req "warm",
        conclude: f64 = req "conclude",
    }
}

model::record! {
    /// optimize、mergeRounds 结果里的 workStats：core 'typeset' / 'master'、init、各轮的（按轮号）
    pub struct SearchWork {
        core: String = req "core",
        init: InitWork = req "init",
        rounds: Vec<RoundWork> = req "rounds",
    }
}
