// 单区横排，调用前已经伸完出入口。按出图坐标数地面格，避免为每个候选编解码。
// 只数同一个格子中心一次，带和建筑重叠时算在带里。高纬也是格数，不按经度缩放。
import { powerCells, slotPoint } from '../gamedata.js';
import { colliderBox, inBox } from '../rules/geometry.js';
import { chainTiles } from '../model/layout.js';

const footprints = new Map();
function footprint(id) {
  if (footprints.has(id)) return footprints.get(id);
  const b = colliderBox(id, 0, 0, 0), cells = [];
  for (let y = Math.floor(b.y - b.h / 2); y <= b.y + b.h / 2; y++) {
    for (let x = Math.floor(b.x - b.w / 2); x <= b.x + b.w / 2; x++) if (inBox(b, x, y)) cells.push([x, y]);
  }
  footprints.set(id, cells);
  return cells;
}

export function deliveredStats(L, before = L) {
  const area = L.width * L.height;
  const ox = L.origin?.x ?? 0, oy = L.origin?.y ?? 0;
  const ground = new Uint8Array(area);
  let usedCells = 0, beltCells = 0, factoryCells = 0;
  // 合法格通常都在框内。边上的机身若凸出，仍和按蓝图数格一样记入分子。
  let outside;
  const mark = (x, y, belt = false) => {
    x += ox;
    y += oy;
    const i = y * L.width + x;
    if (x < 0 || x >= L.width || y < 0 || y >= L.height) {
      outside ??= new Set();
      const k = x + ',' + y;
      if (outside.has(k)) return;
      outside.add(k);
    } else {
      if (ground[i]) return;
      ground[i] = 1;
    }
    usedCells++;
    if (belt) beltCells++;
  };
  const line = (a) => {
    for (const [x, y, z] of a) if (z < 0.5) mark(x, y, true);
  };
  for (const ch of L.chains) {
    const { main, extra } = chainTiles(L, ch);
    line(main);
    for (const a of extra) line(a);
  }
  for (const w of L.warperLinks || []) line(w.cells);
  for (const pl of L.proLines || []) line(pl.cells);
  // 集装机的两节偏移带、喷涂机中心与原来的带都取整到同一格。
  for (const { g, n, row, centers } of L.pos.values()) {
    const cy = L.rowCy[row], shape = footprint(g.factoryId);
    for (const cx of centers) for (const [dx, dy] of shape) mark(cx + dx, cy + dy);
    factoryCells += n * Math.min(g.bodyWidth, g.pitch) * g.bodyHeight;
  }
  for (const s of L.sorterList) {
    const p = L.pos.get(s.bid);
    const pt = slotPoint(p.g, s.side, s.col - s.cx);
    const x = Math.round(s.cx + pt.dx), a = Math.round(L.rowCy[p.row] + pt.dy), b = L.segments[s.segId].y;
    for (let y = Math.min(a, b); y <= Math.max(a, b); y++) mark(x, y);
  }
  for (const gap of L.labGaps || []) for (const t of gap.taps) {
    const p = L.pos.get(t.bid);
    const [dx, dy] = p.g.slotPos[t.slot];
    const a = Math.round(t.cx + dx), b = Math.round(t.cx + Math.sign(gap.x - t.cx) * (p.g.gapReach ?? Math.abs(gap.x - t.cx)));
    for (let x = Math.min(a, b); x <= Math.max(a, b); x++) mark(x, Math.round(L.rowCy[p.row] + dy));
  }
  for (const s of L.stations || []) for (let y = s.y - 3; y <= s.y + 3; y++) for (let x = s.x - 3; x <= s.x + 3; x++) mark(x, y);
  if (L.power) for (const n of L.power.nodes) for (const [x, y] of powerCells(L.power.itemId, n.x, n.y)) mark(x, y);
  // finalCost 仍按布局原口径保留。只在挑交图时补上伸口多出的地和带。
  const edgeCost = area - before.area + L.belts - before.belts;
  return { edgeCost, space: usedCells / area, exBelt: (usedCells - beltCells) / area, factory: factoryCells / area, rows: L.fill, usedCells, factoryCells, area };
}
