//! 初始解（typeset.js 的 widthRange、spreadBays、typesetStates）
use model::graph::Graph;

use super::{js_sort_strings, layered_order, spectral_order, spectral_snake, Bay, TsCtx, TsState};
use crate::shared::lanky_width;

/// widthRange 的结果（JS 的 `{ lo, hi, total, target }`）
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct WidthRange {
    pub lo: f64,
    pub hi: f64,
    /// 各组宽度之和
    pub total: f64,
    /// 目标长宽比对应的行宽 W*（没给长宽比是 None，JS 的 null）
    pub target: Option<f64>,
}

/// widthRange(graph, usable, aspect)：行宽的范围，最宽那组两台放得下；限宽时不超过上限（usable）。
/// aspect（目标长宽比）> 0 时 W* = round(√(aspect × 6.5 × 总宽))，范围收到 W* 的 0.85~1.2 倍
pub fn width_range(graph: &Graph, usable: Option<f64>, aspect: Option<f64>) -> WidthRange {
    width_range_for(graph, usable, aspect, None)
}

pub fn width_range_for(
    graph: &Graph,
    usable: Option<f64>,
    aspect: Option<f64>,
    row_width: Option<f64>,
) -> WidthRange {
    let total = graph.groups.iter().fold(0.0, |a, g| a + g.width);
    let mut lo = graph.groups.iter().fold(f64::NEG_INFINITY, |m, g| {
        jsmath::max(m, g.pitch * 2.0 + g.trailing)
    });
    let mut hi = jsmath::max(lo, usable.unwrap_or(total));
    let mut target = None;
    if let Some(w) = row_width.filter(|&w| w > 0.0) {
        let t = jsmath::round(w);
        lo = jsmath::min(hi, jsmath::max(lo, jsmath::round(t * 0.95)));
        hi = jsmath::max(lo, jsmath::min(hi, jsmath::round(t * 1.05)));
        target = Some(t);
    } else if let Some(a) = aspect.filter(|&a| a > 0.0) {
        let t = jsmath::round((a * 6.5 * total).sqrt());
        lo = jsmath::min(hi, jsmath::max(lo, jsmath::round(t * 0.85)));
        hi = jsmath::max(lo, jsmath::min(hi, jsmath::round(t * 1.2)));
        target = Some(t);
    }
    WidthRange {
        lo,
        hi,
        total,
        target,
    }
}

/// spreadBays(R, m, alternate)：m 个站位均匀摆在 R 行的右端（alternate 时左右交替），相邻两个站位至少隔一行；行太少放不下就少放
pub fn spread_bays(rows: usize, m: f64, alternate: bool) -> Vec<Bay> {
    let mut bays = Vec::new();
    if rows < 2 {
        return bays;
    }
    let r = rows as f64;
    let k = jsmath::min(m, ((r - 2.0) / 2.0).floor() + 1.0);
    let mut i = 0.0;
    while i < k {
        let at = if k == 1.0 {
            r - 2.0
        } else {
            jsmath::round((i * (r - 2.0)) / (k - 1.0))
        };
        assert!(
            at >= 0.0 && at.fract() == 0.0 && at <= u32::MAX as f64,
            "spreadBays：站位的行号 {at} 不对"
        );
        bays.push(Bay {
            r: at as u32,
            left: alternate && i % 2.0 == 1.0,
        });
        i += 1.0;
    }
    bays
}

/// JS 的 includes（SameValueZero：NaN 等于 NaN，±0 相等）
fn has(list: &[f64], w: f64) -> bool {
    list.iter().any(|&x| x == w || (x.is_nan() && w.is_nan()))
}

impl TsCtx<'_> {
    /// spectralOrder(graph)：不超过 2 组时不用算特征分解
    pub fn spectral_order(&self) -> Vec<String> {
        if self.graph.groups.len() <= 2 {
            return self.graph.groups.iter().map(|g| g.id.clone()).collect();
        }
        spectral_order(self.graph, self.eigen())
    }

    /// spectralSnake(graph, R)
    pub fn spectral_snake(&self, r: f64) -> Vec<String> {
        if self.graph.groups.len() <= 2 {
            return self.spectral_order();
        }
        spectral_snake(self.graph, self.eigen(), r)
    }

    /// typesetStates(graph, usable, caps, stations, gapsOn, aspect, lanky)：初始解。谱排序（正反两个方向）、按层排序，各配一组行宽
    /// （1~12 行折开，大线多到 3:1 那么多行 + 4，每种宽度再多 4 列一份；有目标长宽比时再加几种围着 W* 的）；每种行宽再配一份二维谱排序。
    /// gapsOn：每个再多一份全开供电缝的；stations > 0：每个再多两份带站位的（都在右端、左右交替）。
    /// 初始解不留断行缓存 dp（同 JS：几百个各存一份很占内存；从它出发走第一步时从头断行，结果一样）
    pub fn typeset_states(&self) -> Vec<TsState> {
        let WidthRange {
            lo,
            hi,
            total,
            target,
        } = self.range;
        let spectral = self.expand(&self.spectral_order());
        let mut reversed = spectral.clone();
        reversed.reverse();
        // 线南的块从挨着线的那行往下断行，队也从那头排起：原料照旧在下边
        let order = |mut seq: Vec<u32>| {
            if self.south() {
                seq.reverse();
            }
            seq
        };
        let layered = order(self.expand(&layered_order(self.graph)));
        let seqs = [spectral, reversed, layered];
        let mut widths: Vec<f64> = Vec::new();
        // 行数最多试到 12，大线再往上加到「3:1 时大约几行」+ 4
        let r_max = jsmath::max(12.0, (total / 19.5).sqrt().ceil() + 4.0);
        let mut r = 1.0;
        while r <= r_max {
            for slack in [0.0, 4.0] {
                let w = jsmath::min(hi, jsmath::max(lo, (total / r).ceil() + slack));
                if !has(&widths, w) {
                    widths.push(w);
                }
            }
            r += 1.0;
        }
        // 有目标长宽比时再加几种围着 W* 的行宽（JS 的 if (target)：0 不算）
        if let Some(t) = target.filter(|&t| t != 0.0 && !t.is_nan()) {
            for f in [0.9, 0.95, 1.0, 1.05, 1.1] {
                let w = jsmath::min(hi, jsmath::max(lo, jsmath::round(t * f)));
                if !has(&widths, w) {
                    widths.push(w);
                }
            }
        }
        // 细长硬罚分开着时：注定排成细长的行宽去掉；都注定细长时留着不动
        if self.params.lanky {
            let wide: Vec<f64> = widths
                .iter()
                .copied()
                .filter(|&w| !lanky_width(w, total))
                .collect();
            if !wide.is_empty() {
                widths = wide;
            }
        }
        let mut states = Vec::new();
        let bare = |mut st: TsState| {
            st.dp = None;
            st
        };
        for seq in &seqs {
            for &w in &widths {
                states.push(bare(self.state(seq.clone(), w, None, None, None)));
            }
        }
        // 二维谱排序：每种行宽按它大约排几行切带
        for &w in &widths {
            let snake = self.spectral_snake(jsmath::max(1.0, jsmath::round(total / w)));
            let seq = order(self.expand(&snake));
            states.push(bare(self.state(seq, w, None, None, None)));
        }
        // 电力感应塔时每个初始解再多一份「没有自带空列的组全开供电缝」
        if self.params.gaps_on {
            let mut all = self.pool.clone();
            js_sort_strings(&mut all);
            if !all.is_empty() {
                for i in 0..states.len() {
                    let (seq, w) = (states[i].seq.clone(), states[i].w);
                    states.push(bare(self.state(seq, w, None, Some(all.clone()), None)));
                }
            }
        }
        if self.params.stations > 0.0 {
            for i in 0..states.len() {
                for alternate in [false, true] {
                    let st = &states[i];
                    let bays = spread_bays(st.plan.rows.len(), self.params.stations, alternate);
                    if !bays.is_empty() {
                        let (seq, w, gaps) = (st.seq.clone(), st.w, st.gaps.clone());
                        states.push(bare(self.state(seq, w, Some(bays), gaps, None)));
                    }
                }
            }
        }
        states
    }
}
