// 全球：把一个星球分成六块，勾哪块排哪块，每块自己选做什么。一块地方就是一份普通的活（目标、外部供应、配方），交给现有的引擎排，这里只管分块。
// 页面（web/next/tools/generator/globe.js）和网页后台（web/src/worker/globe.js）都用；不碰页面，也不用规划器。设计和没做的见 docs/globe.md

import { BANDS } from '../emit/lat-bands.js';

/**
 * 六块地方，从北到南。赤道分成南北两侧（用户 12/27：整条赤道一次太多）：
 *   lat    产线照「建设纬度」哪一档排；null 是这里放不下产线，只能放消耗页的阵列
 *   bands  阵列能铺的纬度带（LAT_BANDS 的第几条），一条带一张图；宽的在前
 *   rows   占北半球的第几行到第几行（南边的转 180° 贴过去）
 *   south  在南半球
 *   twin   没单独选过时跟哪一块一样（南边跟北边）
 */
export const PLOTS = [
  { key: 'npole', name: '北极', lat: null, bands: [4, 5, 6, 7], rows: [181, 250], south: false, twin: null },
  { key: 'north', name: '北高纬', lat: 'high', bands: [1, 2, 3], rows: [81, 180], south: false, twin: null },
  { key: 'nequator', name: '赤道北侧', lat: 'equator', bands: [0], rows: [1, 80], south: false, twin: null },
  { key: 'sequator', name: '赤道南侧', lat: 'equator', bands: [0], rows: [1, 80], south: true, twin: 'nequator' },
  { key: 'south', name: '南高纬', lat: 'high', bands: [1, 2, 3], rows: [81, 180], south: true, twin: 'north' },
  { key: 'spole', name: '南极', lat: null, bands: [4, 5, 6, 7], rows: [181, 250], south: true, twin: 'npole' },
];
export const PLOT_KEYS = PLOTS.map((p) => p.key);
const BY_KEY = new Map(PLOTS.map((p) => [p.key, p]));
export const plotOf = (key) => BY_KEY.get(key);
/** 一块地方多大：长条是最宽那条带一圈的格数 cells × 行数，圆是两倍行数见方 */
export function plotSize(key) {
  const { lat, bands, rows: [lo, hi] } = plotOf(key);
  return lat ? { round: false, lo, hi, cells: BANDS[bands[0]].cells } : { round: true, lo, hi };
}

/**
 * 全球里能选的阵列：发射、收光子、发电、能量枢纽，和要几台的蓄电器、炮塔。太阳能环要骑着赤道绕一圈，赤道分了两侧就放不下；
 * 无线输电塔（给机甲充电）、研究站（拆了重贴出沙土）用不着铺一大片，不给
 */
export const PLOT_ARRAYS = [2311, 2312, 2208, 2204, 2211, 2210, 2203, 2209, 2206, 3001, 3002, 3003, 3004, 3005];
/** 磁化电浆炮一排比极地的带（15 行）还高 */
export const arrayFits = (key, id) => PLOT_ARRAYS.includes(id) && (id !== 3004 || !!plotOf(key).lat);
