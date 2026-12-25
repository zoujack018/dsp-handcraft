// 大图：每块排哪几种形状。形状多一种，装箱就多一种挑法：只有一种时，拼出来的图反而更宽。
import { estimateArea } from './estimate.js';

/** 整张图最多几行：贴在赤道两边，再高就出了赤道那一带 */
export const H = 131;

/**
 * 每块先排这三种。key 名字；effort 档位（f 美观档，E 省时的美观档：步数少一半多，空 标准档）；high 限高几行；
 * seed 种子（玩家点「再来一张」时，调用方在上面加）。
 */
export const MENU = [
  { key: 'f43', effort: 'f', high: 43, seed: 0 },
  { key: 'E65', effort: 'E', high: 65, seed: 1 },
  { key: 'E50', effort: 'E', high: 50, seed: 0 },
];

/**
 * 高纬度的大图：高的贴线南，一条带正好一溜；矮的线南能摞两溜，线北 25 行也放得下。
 * 2026/12/24 比过四种名单（6 题）：再加一种、美观档换省时档，长度都差不到 1%，排块快一半；少了 33 行这种，块少的线（星际站 5 块）宽两成多
 */
export const MENU_HIGH = [
  { key: 'E50', effort: 'E', high: 50, seed: 1 },
  { key: 'E33', effort: 'E', high: 33, seed: 0 },
  { key: 'E25', effort: 'E', high: 25, seed: 1 },
];
/** 高纬度一块最多几台（赤道 250，cut.js 的 max）：两条带窄，块小好塞。350～650 台的 5 题里比 250 窄 11%，排块快四成（2026/12/24） */
export const HIGH_MAX = 100;
export const EXTRA_HIGH = [
  { key: 'n50', effort: '', high: null, seed: 0, cap: 50 },
  { key: 'n25', effort: '', high: null, seed: 0, cap: 25 },
  { key: 'f50b', effort: 'f', high: 50, seed: 100 },
  { key: 'E25b', effort: 'E', high: 25, seed: 101 },
];

/**
 * 能用的不到两种时照这个往下补：先是不限行宽、只限整张的高（high 空着）的，再是换种子的。
 * 2026/12/24 拿 17 块量的：n 成 9 块、nb 5 块，中位 5 秒；f43b 成 4 块、E65b 2 块，中位 23、16 秒
 */
export const EXTRA = [
  { key: 'n', effort: '', high: null, seed: 0 },
  { key: 'nb', effort: '', high: null, seed: 100 },
  { key: 'f43b', effort: 'f', high: 43, seed: 100 },
  { key: 'E65b', effort: 'E', high: 65, seed: 101 },
  { key: 'nc', effort: '', high: null, seed: 200 },
];

const EFFORT_NAME = { f: 'fine', E: 'E', '': 'normal' };

/** 估的面积怎么折成行宽，都是原型里试出来的数：面积放宽 6%，限高里扣 5 行、折出来的宽里扣 11 列（行外面还有站和带子）。行宽最少 14 */
const SLACK = 1.06;
const EDGE_ROWS = 5;
const EDGE_COLS = 11;
const MIN_ROW = 14;
/** 排出来比算好的宽（maxWidth）宽出这么多倍，就是排成了长条，要重排 */
export const STRIP = 1.25;

/**
 * 一块排成菜单上的一种，要给规划器的几样。block 是 cutLine 切出来的一块，spray 增产剂等级。
 * maxHeight 是硬上限（排出来超过就算没排成），rowWidth 是空的就由规划器自己定。
 * rowWidth 只是建议：只有一道配方的块规划器总排成一整排（180 台精炼厂 401×18），整张图就不可能比它窄。maxWidth 是给这种留的：
 * 比它宽出 STRIP 倍的，拿它当硬上限再排一次（worker.js 的 blockDraw），折成两三排，面积一样。
 * 上限要正好：放宽一成，180 台那块就两个种子都折不成了。
 */
export function shapeOptions(block, entry, spray = 0) {
  const effort = EFFORT_NAME[entry.effort ?? ''];
  if (entry.high == null) return { effort, maxHeight: entry.cap ?? H, rowWidth: null, seed: entry.seed };
  const area = estimateArea(block.calc, block.n, spray);
  const rowWidth = Math.max(MIN_ROW, Math.round((area * SLACK) / (entry.high - EDGE_ROWS) - EDGE_COLS));
  return { effort, maxHeight: entry.high, rowWidth, maxWidth: rowWidth + EDGE_COLS, seed: entry.seed };
}
