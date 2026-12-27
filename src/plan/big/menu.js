// 大图：每块排哪几种形状。形状多一种，装箱就多一种挑法：只有一种时，拼出来的图反而更宽。
import { estimateArea } from './estimate.js';
import {
  CUT_MENU as MENU, CUT_MENU_HIGH as MENU_HIGH, CUT_HIGH_MAX as HIGH_MAX, CUT_EXTRA_HIGH as EXTRA_HIGH,
  CUT_EXTRA as EXTRA, CUT_SLACK as SLACK, CUT_STRIP as STRIP,
} from '../tuning.js';
export { MENU, MENU_HIGH, HIGH_MAX, EXTRA_HIGH, EXTRA, STRIP };

/** 整张图最多几行：贴在赤道两边，再高就出了赤道那一带 */
export const H = 131;

// 12/24 试过四种高纬首轮名单，少了 33 行这种，星际站五块的线宽两成多。
// 另测五道 350～650 台的题，单份 100 台比 250 台窄 11%，排块快四成。
// 赤道候补的 17 块里，n 成 9 块、nb 成 5 块，中位 5 秒。换美观档的种子更慢。
const EFFORT_NAME = { f: 'fine', E: 'E', '': 'normal' };

/** 从限高和宽度中扣掉站与带子，再保证最小行宽 */
const EDGE_ROWS = 5;
const EDGE_COLS = 11;
const MIN_ROW = 14;

/**
 * 一块排成菜单上的一种，要给规划器的几样。block 是 cutLine 切出来的一块，spray 增产剂等级。
 * maxHeight 是硬上限（排出来超过就算没排成），rowWidth 是空的就由规划器自己定。
 * rowWidth 只是建议：只有一道配方的块规划器总排成一整排（180 台精炼厂 401×18），整张图就不可能比它窄。maxWidth 是给这种留的：
 * 比它宽出 STRIP 倍的，拿它当硬上限再排一次（worker/block.js 的 blockDraw），折成两三排，面积一样。
 * 上限要正好：放宽一成，180 台那块就两个种子都折不成了。
 */
export function shapeOptions(block, entry, spray = 0) {
  const effort = EFFORT_NAME[entry.effort ?? ''];
  if (entry.high == null) return { effort, maxHeight: entry.cap ?? H, rowWidth: null, seed: entry.seed };
  const area = estimateArea(block.calc, block.n, spray);
  const rowWidth = Math.max(MIN_ROW, Math.round((area * SLACK) / (entry.high - EDGE_ROWS) - EDGE_COLS));
  return { effort, maxHeight: entry.high, rowWidth, maxWidth: rowWidth + EDGE_COLS, seed: entry.seed };
}
