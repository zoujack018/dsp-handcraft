// 高纬度先试单区还是两区。只搜生产区的断行和通道，不做实际布线。
// 这是选搜索顺序的估算。没枚举所有组序，没看供电、高架和槽位，不能据此宣告无解。
import { STRIP_SLACK, STRIP_SURE as SURE } from './tuning.js';
import { buildGraph } from './graph.js';
import { spectralOrder, stationEstimate } from './typeset.js';

/** stripHeight 用的几列数，按 groups 数组记住（同一队要问几十种宽度；调用处都是现排的数组，排好不再改） */
const runsOf = new WeakMap();
function stripRuns(groups) {
  const got = runsOf.get(groups);
  if (got) return got;
  // 挨着的同一组并成一段。按对象认：前后两项是同一个对象（中间隔着 0 台的也算挨着）只在头一台加两头留的
  const runs = [];
  for (const g of groups) {
    if (!(g.count > 0)) continue;
    const last = runs.at(-1);
    if (last?.g === g) last.n += g.count;
    else runs.push({ g, n: g.count });
  }
  const N = runs.reduce((a, r) => a + r.n, 0);
  const col = () => new Float64Array(runs.length);
  const c = { N, of: new Int32Array(N), end: new Int32Array(runs.length), pitch: col(), trailing: col(), below: col(), above: col(), tracks: col(), bottom: col() };
  let i = 0;
  runs.forEach(({ g, n }, k) => {
    c.of.fill(k, i, (i += n)); // 第几台在哪一段
    c.end[k] = i;
    c.pitch[k] = g.pitch;
    c.trailing[k] = g.trailing;
    c.below[k] = g.bodyBelow;
    c.above[k] = g.bodyAbove;
    // 研究站夹带从侧面出，不占上下两条通道。精炼厂只能往下面接。
    c.tracks[k] = g.inputs.length + g.outputs.length - (g.sideItem != null ? 1 : 0);
    c.bottom[k] = g.noTop ? c.tracks[k] : 0;
  });
  runsOf.set(groups, c);
  return c;
}

/**
 * 固定工厂队列、限定宽度的最矮排法。同一组可以在任意两台间断行。
 * 状态 (i, t) 是排完前 i 台、最后一行还需要上方 t 条轨时的最低高度，上方通道暂不计。
 * 乐观地假设同一行的不同块可完全复用轨道，邻行也可共享相同轨，交界只收 max(上, 下)。
 * 每侧最多够到三条轨。复杂度为台数 × 每行能容纳的台数 × 4。
 * 前一行的四种 t 先合成 join（下方要 b 条时最矮多少），同一段里几种 h 只算一次。加法的次序不能动：间距带小数，换了次序宽度差最后一位
 */
export function stripHeight(groups, width) {
  const { N, of, end, pitch, trailing, below, above, tracks: tracksOf, bottom: bottomOf } = stripRuns(groups);
  const dp = new Float64Array(4 * (N + 1)).fill(Infinity);
  dp[0] = 0;
  const join = new Float64Array(4);
  const h = new Float64Array(4);
  for (let i = 0; i < N; i++) {
    const d0 = dp[4 * i], d1 = dp[4 * i + 1], d2 = dp[4 * i + 2], d3 = dp[4 * i + 3];
    join[0] = Math.min(d0, d1 + 1, d2 + 2, d3 + 3);
    join[1] = Math.min(d0 + 1, d1 + 1, d2 + 2, d3 + 3);
    join[2] = Math.min(d0 + 2, d1 + 2, d2 + 2, d3 + 3);
    join[3] = Math.min(d0, d1, d2, d3) + 3;
    if (join[0] === Infinity) continue;
    let w = 0, down = 1, up = 1, tracks = 0, bottom = 0;
    for (let k = of[i], j = i; j < N; k++) {
      down = Math.max(down, below[k]);
      up = Math.max(up, above[k]);
      tracks = Math.max(tracks, tracksOf[k]);
      bottom = Math.max(bottom, bottomOf[k]);
      for (let t = 0; t < 4; t++) {
        const b = Math.max(bottom, tracks - t, i ? 1 : 0);
        h[t] = t > tracks || b > 3 ? Infinity : join[b] + down + 1 + up;
      }
      const h0 = h[0], h1 = h[1], h2 = h[2], h3 = h[3];
      w += pitch[k];
      w += trailing[k];
      for (;;) {
        if (w > width) {
          j = N;
          break;
        }
        const at = 4 * (j + 1);
        if (h0 < dp[at]) dp[at] = h0;
        if (h1 < dp[at + 1]) dp[at + 1] = h1;
        if (h2 < dp[at + 2]) dp[at + 2] = h2;
        if (h3 < dp[at + 3]) dp[at + 3] = h3;
        if (++j >= end[k]) break;
        w += pitch[k];
      }
    }
  }
  const last = N * 4;
  return Math.min(dp[last], dp[last + 1] + 1, dp[last + 2] + 2, dp[last + 3] + 3);
}

/**
 * 排出来的高大约是 stripHeight 的几倍（连一座物流站）；第一座以外的物流站每座多占多少格，摊到块宽上加高。
 * 42 块排成了的跨线块拟合：不算站时平均差 25%，站多的估小 2~3 倍；算上以后差 13%
 */
export { STRIP_SLACK };
const STATION_AREA = 400;
/** stations 座物流站在 width 格宽的块里多占几行 */
export const stationRows = (stations, width) => (STATION_AREA * Math.max(0, stations - 1)) / width;
/** 块比工厂行宽出来的列（左右边缘、出入口） */
export const EDGE = 3;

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
