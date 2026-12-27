//! 喷涂空当的候选格（src/plan/layout/elevation.js 的 sprayGapCells）：高架、打分、增产剂都要用，单放一个模块。
use model::layout::{Segment, SprayGap};

/// sprayGapCells(s)：一段喷涂空当的候选格的 x，沿流向最多 4 格（被站列截短时更少），前两格是取料格候选。
/// 没有 sprayGap 的段照 JS 走最后那个分支（同 'out'）；调用方只拿有空当的段来问
pub fn spray_gap_cells(s: &Segment) -> Vec<f64> {
    let kind = s.spray_gap;
    if kind == Some(SprayGap::EdgeIn) {
        return Vec::new(); // 喷涂机在边缘入口往外接出的几节上（plan/addons.js 的 pre），图里没有空当格
    }
    // 空当里带子的流向；JS 的 !fd：0 和 NaN 都算没有
    let fd = if matches!(kind, Some(SprayGap::In | SprayGap::LegIn)) {
        s.dir
    } else {
        s.dout
    };
    if fd == 0.0 || fd.is_nan() {
        return Vec::new();
    }
    let gx = s.gap_x.unwrap_or(f64::NAN);
    let inside = |x: &f64| *x >= s.a && *x <= s.b;
    match kind {
        // 原料的喷涂机骑在入口那截高架上：段头（gapX）上游 4 格，离段头最远的在前；段头挪了（高架作废）只取段内的
        Some(SprayGap::LegIn) => {
            let cells: Vec<f64> = [4.0, 3.0, 2.0, 1.0].iter().map(|i| gx - fd * i).collect();
            if s.entry_x == s.gap_x {
                cells
            } else {
                cells.into_iter().filter(inside).collect()
            }
        }
        // 喷涂机骑在段尾接下去那截高架上：段尾下游 4 格
        Some(SprayGap::LegOut) => [1.0, 2.0, 3.0, 4.0].iter().map(|i| gx + fd * i).collect(),
        // 放料段和取料段在地面接成一条：最后一个放料口下游 4 格里在段内的
        Some(SprayGap::Mid) => [1.0, 2.0, 3.0, 4.0]
            .iter()
            .map(|i| gx + fd * i)
            .filter(inside)
            .collect(),
        // 入口空当贴着段头（候选从下一格起），段尾空当贴着段尾（候选到它前一格为止）
        _ => {
            let is_in = kind == Some(SprayGap::In);
            let end = match (is_in, fd > 0.0) {
                (true, true) | (false, false) => s.a,
                _ => s.b,
            };
            let offs: [f64; 4] = if is_in {
                [1.0, 2.0, 3.0, 4.0]
            } else {
                [-4.0, -3.0, -2.0, -1.0]
            };
            offs.iter().map(|i| end + fd * i).filter(inside).collect()
        }
    }
}
