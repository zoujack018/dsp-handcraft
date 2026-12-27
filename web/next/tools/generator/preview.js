// 生成中「布局图」：后台一边搜一边交来目前最好的那张（worker/line.js 的 preview，规划器的模型，web/src/model.js 的 renderModel），
// 转成新图纸的模型（ui/sheet.js 的 sheetModel 那样的）再画（sheetSvg），样子和排好的那张一样。用到才下。
// 规划器的坐标 y 朝上、原点在 origin，竖排的（rotated）出蓝图时整张顺时针转 90°：这里照转好的位置摆（字照旧正着写）
import { sliceRoutes, footprint } from '../../../src/drawing.js';
import { sheetSvg, sheetDefs, placePorts, cellMost } from '../../ui/sheet.js';
import { pic } from '../../ui/icon.js';

const F = (v) => +Number(v).toFixed(3);
const COATER_ROT = { 0: 0, 90: 90, 180: 180, 270: 270 };

/**
 * model：规划器的模型；order 线号顺序（物品编号，同原理图）；high 画布多高：小图不撑满，同排好的那张（窄屏不给）。返回 { svg, w, h }（svg 是整张图，viewBox 留半格边）
 */
export function previewSvg(model, { order = [], high = 0 } = {}) {
  const W = model.width, H = model.height, rot = !!model.rotated;
  const ox = model.origin?.x ?? 0, oy = model.origin?.y ?? 0;
  // 规划器坐标 → 图纸坐标（y 朝下）；竖排的再顺时针转 90°
  const at = (x, y) => {
    const sx = x + ox + 0.5, sy = H - y - oy - 0.5;
    return rot ? [H - sy, sx] : [sx, sy];
  };
  const DW = rot ? H : W, DH = rot ? W : H;
  const routes = (model.routes ?? []).map((r, k) => ({ itemId: r.itemId, cells: r.cells.map((c) => [...at(c[0], c[1]), c[2] ?? 0]), beltId: String(k) }));
  const found = [...new Set(routes.map((r) => r.itemId).filter(Boolean))];
  const items = [...order.filter((id) => found.includes(id)), ...found.filter((id) => !order.includes(id))];
  const ends = [];
  for (const r of routes) {
    if (!r.itemId || r.cells.length < 3) continue;
    const cell = (c) => [Math.round(c[0] * 2) / 2, Math.round(c[1] * 2) / 2];
    ends.push({ cell: cell(r.cells[0]), item: r.itemId, input: true }, { cell: cell(r.cells.at(-1)), item: r.itemId, input: false });
  }
  const machines = [];
  for (const row of model.rows ?? []) {
    for (const g of row.groups) {
      const { w, h, dy } = footprint(g);
      g.centers.forEach((cx) => {
        const [x, y] = at(cx, row.cy + dy);
        machines.push({ index: -1, itemId: g.factoryId, kind: g.kind, g: { letter: g.letter, product: 0, factoryId: g.factoryId }, levels: g.levels ?? 1, cx: x, cy: y, w: rot ? h : w, h: rot ? w : h });
      });
    }
  }
  machines.sort((a, b) => a.cy - b.cy || a.cx - b.cx);
  const nth = new Map();
  for (const m of machines) { m.num = (nth.get(m.g.letter) ?? 0) + 1; nth.set(m.g.letter, m.num); }
  const sorters = (model.sorters ?? []).map((s) => {
    const [fx, fy] = at(s.x, s.y0), [ex, ey] = at(s.x1 ?? s.x, s.y1);
    return { fx, fy, ex, ey, into: s.io === 'in', vertical: Math.abs(ey - fy) > Math.abs(ex - fx) };
  });
  const stations = (model.stations ?? []).map((s, k) => { const [x, y] = at(s.x, s.y); return { index: -1, itemId: 2104, x, y, no: k + 1 }; });
  const power = (model.power?.nodes ?? []).map((n) => { const [x, y] = at(n.x, n.y); return { index: -1, itemId: 0, x, y, size: model.power.size }; });
  const devices = (model.devices ?? []).map((d) => {
    const [x, y] = at(d.x, d.y);
    if (d.kind !== 'coater') return { kind: d.kind, x, y };
    // 喷涂机朝哪：照它接的那格（to 是 dx、dy），竖排的跟着转
    const dir = d.to ? (Math.abs(d.to[0]) > Math.abs(d.to[1]) ? 0 : 90) : 0;
    return { kind: 'coater', x, y, rot: COATER_ROT[(dir + (rot ? 90 : 0)) % 360] ?? 0 };
  });
  const m = { routes, items, ends, machines, sorters, devices, stations, power, others: [], floors: sliceRoutes(routes), bounds: { x0: 0, y0: 0, x1: DW, y1: DH, w: DW, h: DH } };
  // 进出口旁边的物品图标：规划器写了哪条带的头、尾是口（web/src/model.js 的 inPort、outPort）
  m.ports = placePorts(routes.flatMap((r, k) => {
    const { inPort, outPort } = model.routes[k], c = r.cells;
    return [...(inPort ? [{ cell: c[0], from: c[1], item: r.itemId, input: true }] : []), ...(outPort ? [{ cell: c.at(-1), from: c.at(-2), item: r.itemId, input: false }] : [])];
  }), m, (id) => { const name = model.items?.[id]?.name ?? ''; return { name, href: name ? pic(name) : '' }; });
  const pad = m.ports.some((p) => p.side && p.href) ? 1.2 : 0.5; // 图框外面有图标：留出地方
  const cell = high && cellMost(high);
  const svg = `<svg class="gn-sheet nx-sheet gn-peek" xmlns="http://www.w3.org/2000/svg" viewBox="${F(-pad)} ${F(-pad)} ${F(DW + 2 * pad)} ${F(DH + 2 * pad)}" preserveAspectRatio="xMidYMid meet" ${cell ? ` style="max-width:${F((DW + 2 * pad) * cell)}px;max-height:${F((DH + 2 * pad) * cell)}px"` : ''} aria-label="目前最好的布局图"><defs>${sheetDefs()}</defs>${sheetSvg(m)}</svg>`;
  return { svg, w: DW, h: DH };
}
