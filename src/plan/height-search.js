// 高纬度先试单区还是两区。只搜生产区的断行和通道，不做实际布线。
// 这是选搜索顺序的估算。没枚举所有组序，没看供电、高架和槽位，不能据此宣告无解。
import { buildGraph } from './graph.js';
import { spectralOrder, stationEstimate } from './typeset.js';

/**
 * 固定工厂队列、限定宽度的最矮排法。同一组可以在任意两台间断行。
 * 状态 (i, t) 是排完前 i 台、最后一行还需要上方 t 条轨时的最低高度，上方通道暂不计。
 * 乐观地假设同一行的不同块可完全复用轨道，邻行也可共享相同轨，交界只收 max(上, 下)。
 * 每侧最多够到三条轨。复杂度为台数 × 每行能容纳的台数 × 16。
 */
export function stripHeight(groups, width) {
  const units = groups.flatMap(g => Array(g.count).fill(g));
  const dp = new Float64Array(4 * (units.length + 1)).fill(Infinity);
  dp[0] = 0;
  for (let i = 0; i < units.length; i++) {
    let w = 0, down = 1, up = 1, tracks = 0, bottom = 0;
    for (let j = i; j < units.length; j++) {
      const g = units[j];
      w += g.pitch;
      if (i === j || units[j - 1] !== g) {
        w += g.trailing;
        down = Math.max(down, g.bodyBelow);
        up = Math.max(up, g.bodyAbove);
        // 研究站夹带从侧面出，不占上下两条通道。精炼厂只能往下面接。
        const n = g.inputs.length + g.outputs.length - (g.sideItem != null ? 1 : 0);
        tracks = Math.max(tracks, n);
        if (g.noTop) bottom = Math.max(bottom, n);
      }
      if (w > width) break;
      for (let t = 0; t <= Math.min(3, tracks); t++) {
        const b = Math.max(bottom, tracks - t, i ? 1 : 0);
        if (b > 3) continue;
        const at = 4 * (j + 1) + t;
        for (let prev = 0; prev <= 3; prev++) {
          const h = dp[4 * i + prev] + Math.max(prev, b) + down + 1 + up;
          if (h < dp[at]) dp[at] = h;
        }
      }
    }
  }
  const end = units.length * 4;
  return Math.min(dp[end], dp[end + 1] + 1, dp[end + 2] + 2, dp[end + 3] + 3);
}

/**
 * 排出来的高大约是 stripHeight 的几倍（连一座物流站）；第一座以外的物流站每座多占多少格，摊到块宽上加高。
 * 42 块排成了的跨线块拟合：不算站时平均差 25%，站多的估小 2~3 倍；算上以后差 13%
 */
export const STRIP_SLACK = 1.3;
const STATION_AREA = 400;
/** stations 座物流站在 width 格宽的块里多占几行 */
export const stationRows = (stations, width) => (STATION_AREA * Math.max(0, stations - 1)) / width;
/** 块比工厂行宽出来的列（左右边缘、出入口） */
export const EDGE = 3;
/** 估的高超过上限的几成就算放不下：再矮的偶尔能横着排进去 */
const SURE = 0.96;

/**
 * 最宽 rows × aspect 格时估的高超过 rows 行：整张放不下，优先排两区。按配方序和谱序里矮的那种算。
 * routeOptions（带 externalStack、stationSlots）：接物流站的线估几座站用，不给按一座算
 */
export function preferCross(calc, rows, aspect, routeOptions = null) {
  if (calc.units.length < 2) return false;
  const width = Math.floor(rows * aspect);
  if (!Number.isFinite(width) || width <= EDGE) return false;
  let graph;
  try {
    graph = buildGraph(calc);
  } catch {
    return false; // 不支持的配方让原流程报告，保留建议外部供应的物品。
  }
  // 先检查连每台一格都塞不下的情况，避免为任意大的输入展开队列。
  if (graph.groups.reduce((n, g) => n + g.count, 0) > rows * width) return true;
  const most = (rows * SURE - stationRows(routeOptions ? stationEstimate(graph, routeOptions) : 1, width)) / STRIP_SLACK;
  if (stripHeight(graph.groups, width - EDGE) <= most) return false;
  const order = spectralOrder(graph).map(id => graph.byId.get(id));
  return stripHeight(order, width - EDGE) > most;
}
