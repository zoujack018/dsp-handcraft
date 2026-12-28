// 全球：画布上那颗星，每块地方里的小图（用到才下）。一块的几张图照拼成一张时的位置摆好，画成一张图片：
// 赤道、高纬度是绕一圈展开的长条，两极是从正上方看的圆。缩得很小，只画带子、机器、物流站、供电的色块，不画线稿
import { fromStr } from '../../../../src/vendor/codec/parser.js';
import { BUILDING_BODY } from '../../../../src/gamedata.js';
import { BANDS } from '../../../../src/emit/lat-bands.js';
import { sheetOf } from '../../../../src/planet/place.js';
import { plotOf } from '../../../../src/planet/plots.js';

const BELTS = new Set([2001, 2002, 2003]), SORTERS = new Set([2011, 2012, 2013, 2014]), STATIONS = new Set([2103, 2104]), POWERS = new Set([2201, 2202, 2212]);
/** 一层一种颜色，后画的盖住先画的；夜里整张反色（page.css），色相不变 */
const PAINT = { belt: '#7d9cc0', machine: '#c9d4e2', edge: '#4d6687', power: '#e3a008', station: '#12263f' };
const kindOf = (id) => (BELTS.has(id) ? 'belt' : STATIONS.has(id) ? 'station' : POWERS.has(id) ? 'power' : 'machine');

/** 一块地方多大：长条是最宽那条带一圈的格数 × 行数，圆是两倍行数见方 */
export function plotSize(key) {
  const { lat, bands, rows: [lo, hi] } = plotOf(key);
  return lat ? { round: false, lo, hi, cells: BANDS[bands[0]].cells } : { round: true, lo, hi };
}

/**
 * key 哪一块；sheets [{ str, place, times }] 这一块排好的几张。回每座建筑画在哪：
 * [{ kind, u 绕一圈的几分之几（往东）, row 第几行（北半球那样数）, w, h 几格 × 几行, cells 那条带一圈几格, yaw }]
 */
export function plotMarks(key, sheets) {
  const used = new Map(), out = [];
  for (const piece of sheets) {
    const bp = fromStr(piece.str), s = sheetOf({ key, ...piece }, bp, used);
    const west = Math.min(...s.areas.map((a) => a.col / a.cells)), gap = Math.floor(s.step / s.around) / s.step;
    for (const b of bp.buildings) {
      if (SORTERS.has(b.itemId)) continue; // 缩小了看不见，画了只会糊
      const a = s.areas[b.areaIndex ?? 0], kind = kindOf(b.itemId), body = BUILDING_BODY.get(b.itemId), { x, y } = b.localOffset[0];
      const w = kind === 'belt' ? 1 : body?.w ?? 3, h = kind === 'belt' ? 1 : body?.h ?? 3, yaw = b.yaw?.[0] ?? 0;
      for (let j = 0; j < s.times; j++) out.push({ kind, u: (a.col + x) / a.cells - west + (j % s.around) * gap, row: a.row + s.rows[Math.floor(j / s.around)] + y, w, h, cells: a.cells, yaw });
    }
  }
  return out;
}

/** 画在 ctx 上，k 是一行几像素 */
function paint(ctx, key, marks, k) {
  const { round, lo, hi, cells } = plotSize(key), { south } = plotOf(key), W = (cells ?? 0) * k, R = (hi - lo + 1) * k;
  for (const kind of ['belt', 'machine', 'power', 'station']) {
    ctx.fillStyle = PAINT[kind];
    ctx.strokeStyle = PAINT.edge;
    ctx.lineWidth = k * 0.35;
    for (const m of marks) {
      if (m.kind !== kind) continue;
      let w = m.w * k, h = m.h * k;
      if (round) { // 正上方看：离极点几行就是半径，机器照经线转过去
        const r = (hi + 0.5 - m.row) * k, t = (south ? -1 : 1) * m.u * 2 * Math.PI;
        ctx.setTransform(Math.cos(t), -Math.sin(t), Math.sin(t), Math.cos(t), R + r * Math.sin(t), R + r * Math.cos(t));
        if (m.yaw) ctx.rotate((m.yaw * Math.PI) / 180);
      } else { // 展开的长条：北在上，窄的带拉到一样长；南半球整块转 180°
        w *= cells / m.cells;
        if (Math.round(m.yaw / 90) % 2) [w, h] = [(m.h * k * cells) / m.cells, m.w * k];
        const x = m.u * W, y = (hi + 0.5 - m.row) * k;
        ctx.setTransform(1, 0, 0, 1, south ? W - x : x, south ? R - y : y);
      }
      ctx.fillRect(-w / 2, -h / 2, w, h);
      if (kind === 'machine') ctx.strokeRect(-w / 2, -h / 2, w, h);
    }
  }
}

/** 一块地方的图片（blob: 地址）。长条一行 2 像素，圆一行 4 像素：放在页面上还清楚 */
export async function plotPic(key, sheets) {
  const marks = plotMarks(key, sheets), { round, lo, hi, cells } = plotSize(key), k = round ? 4 : 2, rows = hi - lo + 1;
  const canvas = document.createElement('canvas');
  canvas.width = round ? 2 * rows * k : cells * k;
  canvas.height = round ? canvas.width : rows * k;
  paint(canvas.getContext('2d'), key, marks, k);
  const blob = await new Promise((ok) => canvas.toBlob(ok, 'image/png'));
  return blob && URL.createObjectURL(blob);
}
