// 画好的那张（用到才下：解码那块代码在这里）：后台给的蓝图字符串照预览器的办法解开，画成新样子的图纸（ui/sheet.js）。
// 工厂字母、线号照引擎的（和原理图、线路表同一套）。图纸照蓝图自己的坐标（viewBox 是外沿），放进画布、拖动缩放、四边尺寸线归 board.js。
// 顺便数出物流站、供电、分拣器、传送带各几个（右栏科技选项写的数），算出每座供电设施管到哪（底栏「供电范围」）和用电（「用电分布」）
import { fromStr } from '../../../../src/vendor/codec/parser.js';
import { summarize } from '../../../../src/view/summary.js';
import { POWER } from '../../../../src/rules/power.js';
import { CELL_M } from '../../../../src/gamedata.js';
import { lookOf } from '../../lib/blueprint.js';
import { sheetModel, sheetSvg, sheetDefs, floorSvg, bulletSvg } from '../../ui/sheet.js';
import { sheetXmas } from '../../ui/xmas.js';

export { floorSvg };

const F = (v) => +Number(v).toFixed(3);
const STATIONS = new Set([2103, 2104]), POWERS = new Set([2201, 2212]), SORTERS = new Set([2011, 2012, 2013, 2014]), BELTS = new Set([2001, 2002, 2003]);
/** 供电设施管多远（格）：游戏里的米数按赤道一格折（同规划器 rules/power.js 的 powerReach，按中心点判） */
const REACH = new Map(Object.values(POWER).map((p) => [p.itemId, p.cover / CELL_M]));

/**
 * str 蓝图字符串；order 线号顺序（物品编号）；letters 产物编号 → 字母；bad 报错时出了问题的物品（那几条带子画成红虚线）；
 * size 引擎报的宽、高（尺寸线上写这个）。
 * 返回 { svg（viewBox 是图的外沿）, model（ui/sheet.js 的，看楼层要）, size: [宽, 高], counts: { station, power, sorter, belt },
 *        stations: 物流站几座, power: 用电（summary.js 的 power）}
 */
export function drawResult(str, { order = [], letters = null, bad = [], size: given = null } = {}) {
  const bp = fromStr(str);
  const look = lookOf(bp);
  const m = sheetModel(look, { order, letters, pick: true }); // pick：每段带子点得到（右栏写这条带）
  const b = m.bounds;
  const counts = { station: 0, power: 0, sorter: 0, belt: 0 };
  for (const bb of bp.buildings) {
    if (STATIONS.has(bb.itemId)) counts.station++;
    else if (POWERS.has(bb.itemId)) counts.power++;
    else if (SORTERS.has(bb.itemId)) counts.sorter++;
    else if (BELTS.has(bb.itemId)) counts.belt++;
  }
  const size = given ?? [Math.round(b.w), Math.round(b.h)]; // 尺寸照引擎报的（图的外沿多算了半格建筑边）
  // 出了问题的线（报错时）：那几种物品的带子画成红虚线（样式里按 data-item 认）
  const badCss = bad.length ? `<style>${bad.map((id) => `.gn[data-look='error'] .gn-sheet .rn[data-item='${id}'] .l`).join(',')}{stroke:var(--warn);stroke-width:.24;stroke-linecap:butt;stroke-dasharray:.43 .29}</style>` : '';
  // 供电范围：每座电力感应塔、卫星配电站一个圈（平时藏着，底栏点了才显示）
  const cover = m.power.filter((o) => REACH.has(o.itemId)).map((o) => `<circle cx="${F(o.x)}" cy="${F(o.y)}" r="${F(REACH.get(o.itemId))}"/>`).join('');
  const body = sheetSvg(m);
  const svg = `<svg class="gn-sheet nx-sheet" xmlns="http://www.w3.org/2000/svg" viewBox="${F(b.x0)} ${F(b.y0)} ${F(b.w)} ${F(b.h)}" aria-label="布局图"><defs>${sheetDefs()}</defs>${badCss}`
    + `<g class="gn-cover">${cover}</g><g class="gn-body">${body}</g>${sheetXmas(m, (e) => bulletSvg(m, e))}<g class="gn-cover gn-cover-top">${cover}</g></svg>`;
  const sum = summarize(bp.buildings);
  // look、sum、body 留给右栏的详情（detail.js：点工厂、点带子；放大那张图照 body 再画一份）
  return { svg, body, model: m, look, sum, size, counts, stations: m.stations.length, power: sum.power };
}
