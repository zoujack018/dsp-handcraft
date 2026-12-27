//! 定点精修的候选（typeset.js 的 polishCandidates，place.js 的 polish 在接力的轮退火完以后用）。
//! JS 是生成器，取多少排多少（place.js 每遍最多取 300 个）；这里是惰性的迭代器，next() 才排那一个，先后和 JS 一样。不抽随机数
use std::sync::Arc;

use super::{js_sort_strings, unit_of_block, vertical_partner, Bay, Dp, TsCtx, TsState, TsView};

/// 行宽的几种改法（先后照 JS）
const DELTAS: [f64; 6] = [-1.0, 1.0, -2.0, 2.0, -4.0, 4.0];

/// polishCandidates 的迭代器（[`TsCtx::polish_candidates`] 建）
pub struct PolishCandidates<'a, 'g> {
    cx: &'a TsCtx<'g>,
    st: TsView<'a>,
    /// 围绕的单元（惩罚记下的块所在的、在队里的，最多 4 个）
    units: Vec<u32>,
    /// 基准 dp（st 的队、行宽、站位、供电缝从头排一遍；第一次 next() 时算），各候选抄前缀
    base: Option<Arc<Dp>>,
    step: Step,
}

/// 走到哪儿了
enum Step {
    /// 行宽 ±1、±2、±4（DELTAS 的下标）
    Width(usize),
    /// 开始第 ui 个单元
    Unit(usize),
    /// 竖着换：partners 是要对调的单元（按 JS 的先后，已去重），at 是下一个
    Partner {
        ui: usize,
        i: usize,
        partners: Vec<u32>,
        at: usize,
    },
    /// 和第 j 个位置对调（跳过 seen 里的单元）
    Swap {
        ui: usize,
        i: usize,
        j: usize,
        seen: Vec<u32>,
    },
    /// 挪到第 j 个位置（跳过自己）
    Move {
        ui: usize,
        i: usize,
        j: usize,
    },
    /// 开关这组的供电缝
    Gap {
        ui: usize,
    },
    Done,
}

impl<'g> TsCtx<'g> {
    /// polishCandidates(graph, st, hot, caps, usable, gapsOn, aspect)：围绕惩罚记下的单元（最多 4 个）把单步邻域挨个列出来：
    /// 先是行宽 ±1、±2、±4（夹在范围里、变了的），再每个单元依次：竖着换（这个单元各块上下相邻行里横向重叠的块，两侧都看）、
    /// 和每个别的单元对调、挪到每个别的位置、开关供电缝（gapsOn、这组开得了缝）。st 是 keep() 过的（不用 cuts、dp）
    pub fn polish_candidates<'a, H: AsRef<str>>(
        &'a self,
        st: TsView<'a>,
        hot: &[H],
    ) -> PolishCandidates<'a, 'g> {
        // 惩罚记下的块（在 st.blocks 里的，去重）→ 单元（去重、在队里的，前 4 个）
        let mut bids: Vec<&str> = Vec::new();
        for b in hot {
            let b = b.as_ref();
            let has = st.plan.blocks.as_ref().is_some_and(|bs| bs.contains_key(b));
            if has && !bids.contains(&b) {
                bids.push(b);
            }
        }
        let mut ids: Vec<&str> = Vec::new();
        for b in bids {
            let u = unit_of_block(b);
            if !ids.contains(&u) {
                ids.push(u);
            }
        }
        let units = ids
            .into_iter()
            .filter_map(|id| self.unit_index(id))
            .filter(|u| st.seq.contains(u))
            .take(4)
            .collect();
        PolishCandidates {
            cx: self,
            st,
            units,
            base: None,
            step: Step::Width(0),
        }
    }
}

impl PolishCandidates<'_, '_> {
    /// make(s2, W2, gaps2)：`{ seq, W, bays?, gaps?, ...typeset(…, base.dp) }`
    fn make(&mut self, seq: Vec<u32>, w: f64, gaps: Option<Vec<String>>) -> TsState {
        let (cx, st) = (self.cx, self.st);
        let bays = || st.bays.map(<[Bay]>::to_vec);
        if self.base.is_none() {
            let g = st.gaps.map(<[String]>::to_vec);
            self.base = cx.draft(st.seq.to_vec(), st.w, bays(), g, None).dp;
        }
        cx.state(seq, w, bays(), gaps, self.base.as_deref())
    }

    fn swapped(&self, i: usize, j: usize) -> Vec<u32> {
        let mut s = self.st.seq.to_vec();
        s.swap(i, j);
        s
    }

    /// 第 ui 个单元在队里的位置
    fn pos(&self, u: u32) -> usize {
        self.st
            .seq
            .iter()
            .position(|&x| x == u)
            .unwrap_or_else(|| panic!("polishCandidates：单元 {} 不在队里", self.cx.unit_id(u)))
    }

    /// 竖着换的对象：这个单元的各块（blocks 的先后）各看上、下两侧（rand 是 0.1、0.9），去重（不含自己）
    fn partners(&self, u: u32) -> Vec<u32> {
        let (cx, st) = (self.cx, self.st);
        let uid = cx.unit_id(u);
        let mut seen = vec![u];
        let mut out = Vec::new();
        let Some(blocks) = st.plan.blocks.as_ref() else {
            return out;
        };
        for b in blocks.keys() {
            if unit_of_block(b) != uid {
                continue;
            }
            for flip in [0.1, 0.9] {
                let other = vertical_partner(cx.graph, st.plan, b, &mut || flip);
                let Some(other) = other else { continue };
                let v = cx
                    .unit_of_block_index(other)
                    .unwrap_or_else(|| panic!("polishCandidates：块 {other} 的单元不认识"));
                if !seen.contains(&v) {
                    seen.push(v);
                    out.push(v);
                }
            }
        }
        out
    }
}

impl Iterator for PolishCandidates<'_, '_> {
    type Item = TsState;

    fn next(&mut self) -> Option<TsState> {
        let n = self.st.seq.len();
        loop {
            match std::mem::replace(&mut self.step, Step::Done) {
                Step::Width(d) => {
                    if d >= DELTAS.len() {
                        self.step = Step::Unit(0);
                        continue;
                    }
                    self.step = Step::Width(d + 1);
                    let r = self.cx.range;
                    let w2 = jsmath::min(r.hi, jsmath::max(r.lo, self.st.w + DELTAS[d]));
                    #[allow(clippy::float_cmp)]
                    if w2 != self.st.w {
                        let gaps = self.st.gaps.map(<[String]>::to_vec);
                        return Some(self.make(self.st.seq.to_vec(), w2, gaps));
                    }
                }
                Step::Unit(ui) => {
                    if ui >= self.units.len() {
                        return None;
                    }
                    let u = self.units[ui];
                    let i = self.pos(u);
                    let partners = self.partners(u);
                    self.step = Step::Partner {
                        ui,
                        i,
                        partners,
                        at: 0,
                    };
                }
                Step::Partner {
                    ui,
                    i,
                    partners,
                    at,
                } => {
                    if at >= partners.len() {
                        let mut seen = partners;
                        seen.push(self.units[ui]);
                        self.step = Step::Swap { ui, i, j: 0, seen };
                        continue;
                    }
                    let j = self.pos(partners[at]);
                    self.step = Step::Partner {
                        ui,
                        i,
                        partners,
                        at: at + 1,
                    };
                    let (s2, gaps) = (self.swapped(i, j), self.st.gaps.map(<[String]>::to_vec));
                    return Some(self.make(s2, self.st.w, gaps));
                }
                Step::Swap { ui, i, j, seen } => {
                    if j >= n {
                        self.step = Step::Move { ui, i, j: 0 };
                        continue;
                    }
                    let skip = seen.contains(&self.st.seq[j]);
                    self.step = Step::Swap {
                        ui,
                        i,
                        j: j + 1,
                        seen,
                    };
                    if !skip {
                        let (s2, gaps) = (self.swapped(i, j), self.st.gaps.map(<[String]>::to_vec));
                        return Some(self.make(s2, self.st.w, gaps));
                    }
                }
                Step::Move { ui, i, j } => {
                    if j >= n {
                        self.step = Step::Gap { ui };
                        continue;
                    }
                    self.step = Step::Move { ui, i, j: j + 1 };
                    if j != i {
                        let mut s2 = self.st.seq.to_vec();
                        let x = s2.remove(i);
                        s2.insert(j, x);
                        let gaps = self.st.gaps.map(<[String]>::to_vec);
                        return Some(self.make(s2, self.st.w, gaps));
                    }
                }
                Step::Gap { ui } => {
                    self.step = Step::Unit(ui + 1);
                    let cx = self.cx;
                    let gi = cx.group_of(self.units[ui]);
                    if cx.params.gaps_on && cx.g_chunk[gi] > 0.0 {
                        let gid = &cx.graph.groups[gi].id;
                        let mut gaps = self.st.gaps.map(<[String]>::to_vec).unwrap_or_default();
                        match gaps.iter().position(|g| g == gid) {
                            Some(k) => {
                                gaps.remove(k);
                            }
                            None => gaps.push(gid.clone()),
                        }
                        js_sort_strings(&mut gaps);
                        return Some(self.make(self.st.seq.to_vec(), self.st.w, Some(gaps)));
                    }
                }
                Step::Done => return None,
            }
        }
    }
}
