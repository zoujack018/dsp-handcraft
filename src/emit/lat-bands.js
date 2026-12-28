// 全球：从赤道到极点的 12 条纬度带，和几块地方拼成一张蓝图时各守各的规矩（「拼成一张」的约定，见 docs/globe.md）。
// 前 8 条就是 gamedata.js 的 LAT_BANDS；82.8° 往北那 4 条只有 5 行高，平常的阵列、产线都不用，只有铺极点用。
// 行、格数照游戏 PlatformSystem.DetermineLongitudeSegmentCount 逐行算过（2026/12/27）
import { LAT_BANDS } from '../gamedata.js';

/** 第 i 条带：lo~hi 是北半球的第几行（赤道那行是 0，赤道那条连南半球 -80~80），cells 一圈几格。南半球对称：第 -lo~-hi 行 */
export const BANDS = [
  ...LAT_BANDS,
  { lo: 231, hi: 235, cells: 100 },
  { lo: 236, hi: 240, cells: 80 },
  { lo: 241, hi: 245, cells: 40 },
  { lo: 246, hi: 250, cells: 20 },
];
export const rowsOf = (i) => BANDS[i].hi - BANDS[i].lo + 1;
/**
 * 全球里一块地方用的那几行：赤道那条带南北各算一块（用户 2026/12/27：整条太多），这里写北边那半，南边的整张转 180°；正中那行空着，两边都不占。
 * 别的带照原样。startIn：这几行从那条带的第几行起（拼图的 place.rows）
 */
export const HALVES = BANDS.map((b, i) => (i ? b : { ...b, lo: 1 }));
export const startIn = (i) => HALVES[i].lo - BANDS[i].lo;
/** 一行在纬度几弧度 */
export const ROW_RAD = (2 * Math.PI) / 1000;
/** 第 row 行（赤道 0，往北为正）、一圈 cells 格的地方，一格东西向是赤道的几倍 */
export const ewAt = (row, cells) => (Math.cos(row * ROW_RAD) * 1000) / cells;

/** 块和块的分界，写的是分界南边那行：赤道（第 0 行 | 第 1 行）、28.8°（第 80 行 | 第 81 行）、64.8°（第 180 行 | 第 181 行） */
export const PLOT_LINES = [0, 80, 180];
/**
 * 每块自己离分界留多少，拼起来就不用互相看：两座物流站的中心要隔 29 m，就是 24 行（23 行只有 28.9 m，game-rules 第 10 条实测也是 24 格能建、23 格不行）。
 * 挨着分界那行算第 1 行，站心最近在第几行：高纬度两侧第 12 行，赤道、两极那侧第 13 行。别的建筑占的地方不伸过分界就行
 */
export const STATION_BACK = { equator: 13, high: 12, pole: 13 };

/** 第 row 行（赤道 0，南半球为负）在第几条带 */
export function bandIndex(row) {
  const r = Math.abs(row);
  const i = BANDS.findIndex((b) => r <= b.hi);
  return i < 0 ? BANDS.length - 1 : i;
}
export const bandAt = (row) => BANDS[bandIndex(row)];
