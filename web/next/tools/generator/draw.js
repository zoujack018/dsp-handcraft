// 画好的那张（用到才下：解码那块代码在这里）：后台给的蓝图字符串照预览器的办法解开，画成新样子的图纸（ui/sheet.js）。
// 工厂字母、线号照引擎的（和原理图、线路表同一套）。图纸照蓝图自己的坐标（viewBox 是外沿），放进画布、拖动缩放、四边尺寸线归 board.js。
// 顺便数出物流站、供电、分拣器、传送带各几个（右栏科技选项写的数），算出每座供电设施管到哪（底栏「供电范围」）和用电（「用电分布」）。
// 跨线图在两区交界画 46.8° 线；几万个建筑的大图（切块拼成的）换 web/src/big-sheet.js 的画法（drawBig）
import { fromStr } from '../../../../src/vendor/codec/parser.js';
import { blueprintLabel, relabelBlueprint } from '../../../../src/codec/relabel.js';
import { summarize, powerUse } from '../../../../src/view/summary.js';
import { POWER } from '../../../../src/rules/power.js';
import { CELL_M, ITEMS } from '../../../../src/gamedata.js';
import { lookOf } from '../../lib/blueprint.js';
import { sheetModel, sheetSvg, sheetDefs, floorSvg, portGaps } from '../../ui/sheet.js';
import { MID_SHEET, bigSheet as wholeSheet, mountWhole } from '../../ui/big.js';
import { beltVar } from '../../ui/lines.js';
import { pic } from '../../ui/icon.js';

export { floorSvg };
/** 建筑数到这么多就换大图的画法（同 web/src/big-sheet.js 的 BIG_SHEET；那块代码大图才用、用到才下，这里另写一份，测试核对两边一样） */
export const BIG_SHEET = 20000;

/** 外语页：蓝图自带的名字和说明换成这种语言（建筑数据不动），贴进游戏的蓝图库里看得懂；中文页原样（同旧版 app.js 的 outBlueprint） */
export function outBlueprint(str) {
  const tr = globalThis.window?.dsphcTr, label = tr && blueprintLabel(str);
  if (!label) return str;
  const title = tr(label.shortDesc).replace(/([A-Za-z.)])(\d)/g, '$1 $2').replace(/\s*\+\s*/g, ' + '); // 「引力矩阵60」这种名字和数连着写的，外语里隔开
  return relabelBlueprint(str, { shortDesc: title, desc: tr(label.desc) });
}

const F = (v) => +Number(v).toFixed(3);
/** 进出口旁边的物品图标：名字和图片（图片要先等 ui/icon.js 的 picsReady，没等到就不画） */
export const portIcon = (id) => { const name = ITEMS.get(Number(id))?.name ?? ''; return { name, href: name ? pic(name) : '' }; };
const STATIONS = new Set([2103, 2104]), POWERS = new Set([2201, 2212]), SORTERS = new Set([2011, 2012, 2013, 2014]), BELTS = new Set([2001, 2002, 2003]);
/** 供电设施管多远（格）：游戏里的米数按赤道一格折（同规划器 rules/power.js 的 powerReach，按中心点判） */
const REACH = new Map(Object.values(POWER).map((p) => [p.itemId, p.cover / CELL_M]));

/**
 * str 蓝图字符串；order 线号顺序（物品编号）；letters 产物编号 → 字母；bad 报错时出了问题的物品（那几条带子画成红虚线）；
 * size 引擎报的宽、高（尺寸线上写这个）；seam 跨线图 46.8° 线在哪（worker/cross.js 的 cross.seam，游戏的 y：线北那区照锚点摞在线南上面，线在两区交界那半格）。
 * spray 喷的是哪种增产剂（物品编号，不喷是 0）：没贴标签的增产剂带照它认。
 * 返回 { svg（viewBox 是图的外沿）, model（ui/sheet.js 的，看楼层要）, size: [宽, 高], counts: { station, power, sorter, belt },
 *        stations: 物流站几座, power: 用电（summary.js 的 power）}；
 * 一千个建筑以上（MID_SHEET）另有 whole：放上页面以后接管它（ui/big.js：同色笔画并成一笔，拖动缩放只挪画好的那张），bodyIn(框)：只要那一块的
 */
export function drawResult(str, { order = [], letters = null, bad = [], size: given = null, seam = null, spray = 0 } = {}) {
  const bp = fromStr(str);
  const look = lookOf(bp);
  const m = sheetModel(look, { order, letters, pick: true, icon: portIcon, spray }); // pick：每段带子点得到（右栏写这条带）；icon：进出口旁边的物品图标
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
  const mid = bp.buildings.length >= MID_SHEET ? wholeSheet(m) : null;
  const body = mid ? mid.far : sheetSvg(m);
  const svg = `<svg class="gn-sheet nx-sheet" xmlns="http://www.w3.org/2000/svg" viewBox="${F(b.x0)} ${F(b.y0)} ${F(b.w)} ${F(b.h)}" aria-label="布局图"><defs>${sheetDefs()}</defs>${badCss}`
    + `<g class="gn-cover">${cover}</g><g class="gn-body${mid ? ' bs-far' : ''}">${body}</g>${seamSvg(seam, b.x0, b.w)}<g class="gn-cover gn-cover-top">${cover}</g></svg>`;
  const sum = summarize(bp.buildings);
  // look、sum、body 留给右栏的详情（detail.js：点工厂、点带子；放大那张图照 body 再画一份）
  const bodyIn = mid && ((box) => mid.details.layers().map((l) => mid.details.tilesIn({ x: box.x, y: box.y, width: box.w, height: box.h }).map(l).join('')).join(''));
  return { svg, body, ...(mid && { whole: mountWhole, bodyIn }), model: m, groups: m.groups, gaps: portGaps(m), look, sum, size, counts, stations: m.stations.length, power: sum.power };
}

/** 跨线图的 46.8° 线（同旧版 web/src/beltless.js 的 seamOf）：横穿图的虚线，左端上方写纬度；y 是图上的（游戏的 y 朝北，图上朝下）。颜色、粗细在 page.css */
const seamSvg = (seam, x0, w) => (seam == null ? '' : `<g class="gn-seam" aria-hidden="true"><line x1="${F(x0)}" x2="${F(x0 + w)}" y1="${F(-seam)}" y2="${F(-seam)}"/><text x="${F(x0 + 0.3)}" y="${F(-seam - 0.3)}">46.8°</text></g>`);

// ---------- 几万个建筑的大图（worker/big.js 的 bigRun 切块拼成的，结果带 mosaic）：照平常那样每个建筑一段 SVG 打开要好几秒、拖不动，
// 复用 web/src/big-sheet.js 合并笔画的矢量图。大图只需点站，站一直画着，不用随倍率重建每台机器。
// 那边是旧版的蓝底配色，这里把线稿的颜色换成新图纸的变量（同 ui/sheet.js 的 PALETTE），底色、格子、图框去掉（画布自己有格子，尺寸线归 board.js）；
// 带子照线号上色（order 同原理图）。不写块名、不画块框（用户 12/24：「按原来的办法显示就可以了」） ----------
const PAINT = [
  [/ fill="#112f52"/gi, ' fill="var(--d-body)"'], [/ stroke="#112f52"/gi, ' stroke="var(--paper)"'], // 机壳填纸色；带子底下垫的那道纸色
  [/#eef5ff/gi, 'var(--d-line)'], [/#e6f0ff/gi, 'var(--d-text)'], [/#a9c4e0|#dbe8f7|#82a2c3/gi, 'var(--d-fine)'], // 轮廓、细线和分拣器、46.8° 线
  [/#7394b8|#6f90b3|#7f9fc2/gi, 'var(--d-faint)'], [/#ffd666/gi, 'var(--d-pw)'], [/rgba\(255, ?214, ?102, ?[\d.]+\)/g, 'var(--d-pbg)'],
];
/**
 * buildings：后台给的建筑表（worker/describe.js 的 inspectBlueprint，跨线的线北已经拉宽）；order 线号顺序；seam 同 drawResult；size 引擎报的宽、高。
 * 返回同 drawResult 的几样（model 只有 bounds 和各层 floors：点工厂、点带子不开详情），另有 big：{ svg 放上画布的那张, data 交给 mount 的 }；
 * mount(放上页面的 svg) 接管它，交给看图工具（web/src/viewer.js 的 attach）。画法那块代码用到才下，所以回的是 Promise
 */
export async function drawBig(buildings, { order = [], seam = null, size: given = null, str = null } = {}) {
  const { bigSheet } = await import('../../../src/big-sheet.js');
  const raw = bigSheet(buildings, () => null, { stationTip: true, seam, frame: true });
  // 线号：order 里有的照它，没有的接在后面；同一种颜色只认第一个（旧版 12 种颜色轮着用）
  const nums = new Map();
  for (const id of [...order, ...raw.items.map((x) => x.id)]) if (!nums.has(id)) nums.set(id, nums.size + 1);
  const belt = new Map();
  for (const x of raw.items) if (!belt.has(x.color.toLowerCase())) belt.set(x.color.toLowerCase(), beltVar(nums.get(x.id)));
  const beltRe = belt.size ? new RegExp([...belt.keys()].join('|'), 'gi') : null;
  const paint = (s) => PAINT.reduce((t, [re, v]) => t.replace(re, v), beltRe ? s.replace(beltRe, (c) => belt.get(c.toLowerCase())) : s);
  // 图的外沿：big-sheet.js 的图框比建筑外沿各宽 1 格，viewBox 再宽 1 格
  const [vx, vy, vw, vh] = (/viewBox="([^"]+)"/.exec(raw.svg)?.[1] ?? '0 0 4 4').split(' ').map(Number);
  const b = { x0: vx + 2, y0: vy + 2, w: Math.max(1, vw - 4), h: Math.max(1, vh - 4) };
  const svg = paint(raw.svg)
    .replace(/<pattern id="bl-grid"[^]*?<\/pattern><pattern id="bl-major"[^]*?<\/pattern>/, '') // 旧版的坐标纸
    .replace(/<\/defs><rect [^>]*\/><rect [^>]*fill="url\(#bl-major\)"\/>/, '</defs>')
    .replace(/<rect [^>]*fill="none" stroke="var\(--d-fine\)" stroke-width="0\.07"\/><\/svg>$/, '</svg>')
    .replace(/^<svg [^>]*>/, `<svg class="gn-sheet gn-bigsheet" xmlns="http://www.w3.org/2000/svg" viewBox="${F(b.x0)} ${F(b.y0)} ${F(b.w)} ${F(b.h)}" aria-label="布局图">`);
  const data = { ...raw, belts: (z) => paint(raw.belts(z)), details: { ...raw.details, layers: (lv) => raw.details.layers(lv).map((l) => ({ ...l, draw: (k) => paint(l.draw(k)) })) } };
  const counts = { station: 0, power: 0, sorter: 0, belt: 0 };
  for (const bb of buildings) {
    if (STATIONS.has(bb.itemId)) counts.station++;
    else if (POWERS.has(bb.itemId)) counts.power++;
    else if (SORTERS.has(bb.itemId)) counts.sorter++;
    else if (BELTS.has(bb.itemId)) counts.belt++;
  }
  const size = given ?? [Math.round(b.w), Math.round(b.h)];
  const mount = (el) => ({
    ...mountWhole(el, true),
    vector: true,
    setLevel(z) {
      el.querySelector('.bs-belts').innerHTML = data.belts(z);
      el.querySelector('.bs-body').setAttribute('opacity', data.fade(z));
    },
  });
  return { svg, big: { data, mount }, body: '', model: { bounds: b, floors: raw.floors, routes: [], ends: [] }, groups: raw.groups, look: null, sum: null, size, counts, stations: counts.station, power: str ? powerUse(fromStr(str).buildings) : { byType: [] } };
// 谁在用：照蓝图原样解开再数（buildings 是 worker/describe.js 的 inspectBlueprint 精简过的，没有 localOffset、parameters，喷没喷、站充电算不出；原来写死空的，右栏只剩物流站充电；发版会话 12/25 看出、核过）
}
