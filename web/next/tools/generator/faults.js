// 不能用的那张，毛病在图上的哪里（同旧版 app.js 的 faultsOf）：慢的、够不着的分拣器画红，那几台工厂描红框，没排好、不够快的带子两边描红边（高架带自己就是虚线，旧版那种红虚线压上去看不清）。
// 位置从后台的 model（规划器的格子）换到图纸（ui/sheet.js 的 sheetModel，照蓝图画的）上
import { baseItem } from '../../../../src/gamedata.js';
import { sorterShape } from '../../../src/drawing.js';

const F = (v) => +Number(v).toFixed(3);
const near = (a, b) => Math.abs(a[0] - b[0]) < 0.6 && Math.abs(a[1] - b[1]) < 0.6;

/**
 * mark（below.js 的 failOf 给的）：kinds 标哪几种毛病，item 整条线都标的那种物品（传送带不够快的）。
 * 返回 { bids 描红框的块, arms 画红的分拣器（块|物品）, cells 描红边的带格（物品:x,y,z） }
 */
export function faultsOf(d, { kinds = [], item = null } = {}) {
  const f = { bids: new Set(), arms: new Set(), cells: new Set() }, m = d.model;
  if (!m) return f;
  const add = (id, cells) => { for (const [x, y, z] of cells) f.cells.add(`${id}:${x},${y},${z}`); };
  const whole = (id) => { for (const r of m.routes) if (r.itemId === id) add(id, r.cells); };
  if (item != null) whole(baseItem(item));
  for (const p of d.penalties ?? []) {
    if (!kinds.includes(p.kind)) continue;
    const leg = p.leg == null ? null : m.legs.find((l) => l.id === p.leg);
    if (leg) add(leg.itemId, leg.cells);
    else if (p.ch != null) {
      // 通道里带子太多：这条通道里的地面带
      for (const s of m.segments) if (s.ch === p.ch) for (let x = Math.min(s.a, s.b); x <= Math.max(s.a, s.b); x++) f.cells.add(`${s.itemId}:${x},${s.y},0`);
    } else if (p.kind === 'belt' && p.item == null) {
      // 一条带运不完的：规划器只在话里写了是哪种物品（「X 流量 N/分 超过…」）
      const name = /^(.+?) 流量/.exec(p.msg ?? '')?.[1], id = Object.keys(m.items).find((k) => m.items[k].name === name);
      if (id) whole(Number(id));
    } else if (p.item != null && (p.kind === 'slow' || p.kind === 'tracks')) {
      for (const b of p.bids ?? []) { f.bids.add(b); f.arms.add(`${b}|${p.item}`); }
    } else if (p.item != null) whole(p.item);
    else for (const b of p.bids ?? []) f.bids.add(b);
  }
  return f;
}

/** sheet 是 sheetModel 的结果。返回 { under 垫在带子下面的红边, over 画在图纸最上面的 }，没有可标的回 null */
export function faultSvg(d, sheet, mark) {
  const m = d.model, f = faultsOf(d, mark);
  if (!m || !(f.bids.size + f.arms.size + f.cells.size)) return null;
  const ox = m.origin?.x ?? 0, oy = m.origin?.y ?? 0;
  const at = (x, y) => (m.rotated ? [y + oy, x + ox + 1 - m.width] : [x + ox, -(y + oy)]); // 竖排的出蓝图时转了 90°（同 worker/describe.js 的 toBlueprint）；图上 y 朝下
  let under = '', s = '';
  // 带子：连着的格连成一笔
  for (const r of m.routes) {
    let run = [];
    const flush = () => {
      if (run.length > 1) under += `<polyline points="${run.map((p) => p.map(F).join()).join(' ')}"/>`;
      else if (run.length) under += `<polyline points="${run[0].map(F).join()} ${run[0].map(F).join()}"/>`;
      run = [];
    };
    let last = null;
    for (const [x, y, z] of r.cells) {
      const hit = f.cells.has(`${r.itemId}:${x},${y},${z}`);
      if (!hit || (last && Math.abs(last[0] - x) + Math.abs(last[1] - y) > 1)) flush();
      last = hit ? [x, y] : null;
      if (hit) run.push(at(x, y));
    }
    flush();
  }
  // 工厂：照图纸上那台的外框描红，不往外扩（往外扩会压到挨着的带子）
  const boxes = new Set();
  for (const row of m.rows) for (const g of row.groups) if (f.bids.has(g.id)) for (const cx of g.centers) {
    const p = at(cx, row.cy), mm = sheet.machines.find((o) => near([o.cx, o.cy], p));
    if (mm) boxes.add(`<rect x="${F(mm.cx - mm.w / 2)}" y="${F(mm.cy - mm.h / 2)}" width="${F(mm.w)}" height="${F(mm.h)}"/>`);
  }
  s += [...boxes].join('');
  for (const so of m.sorters) {
    if (!f.arms.has(`${so.bid}|${so.itemId}`)) continue;
    const a = at(so.x, so.y0), b = at(so.x1 ?? so.x, so.y1), q = sheet.sorters.find((o) => near([o.fx, o.fy], a) && near([o.ex, o.ey], b));
    if (q) s += sorterShape(F(q.fx), F(q.fy), F(q.ex), F(q.ey), !q.into, 'var(--warn)', q.vertical, true).replaceAll('#112f52', 'var(--paper)');
  }
  return under || s ? { under: under && `<g class="gn-fault-belt">${under}</g>`, over: s && `<g class="gn-fault-box">${s}</g>` } : null;
}
