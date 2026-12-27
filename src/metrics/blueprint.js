// 从蓝图数面积和「除带利用率」：平铺的、叠过带的都用这一把尺。口径同 delivered.js（按布局数）：只数地面那层的格子，一格只数一次，
// 先数带子（离地不到半层的），再数工厂、分拣器、物流站、供电设施。半层高的带底下没有地面带的那格不算用上，也不算带。
import { powerCells } from '../gamedata.js';
import { colliderBox, inBox, yawOf } from '../rules/geometry.js';

const isBelt = (id) => id >= 2001 && id <= 2003;
const isSorter = (id) => id >= 2011 && id <= 2014;
const POWER = new Set([2201, 2202, 2212]);
const STATIONS = new Set([2103, 2104]);
const RIDING = new Set([2020, 2040, 2313]); // 分流器、自动集装机、喷涂机骑在带上，那格已经算成带

export function blueprintStats(bp) {
  const { x: w, y: h } = bp.areas[0].size;
  const area = w * h;
  const seen = new Set();
  let beltCells = 0;
  let belts = 0; // 带子一共几节，离地的也算
  const mark = (x, y) => {
    const k = `${x},${y}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  };
  for (const b of bp.buildings) {
    const { x, y, z } = b.localOffset[0];
    if (isBelt(b.itemId)) belts++;
    if (isBelt(b.itemId) && z < 0.4 && mark(Math.round(x), Math.round(y))) beltCells++;
  }
  for (const b of bp.buildings) {
    if (isBelt(b.itemId) || RIDING.has(b.itemId)) continue;
    const { x, y, z } = b.localOffset[0];
    if (isSorter(b.itemId)) {
      const e = b.localOffset[1];
      const [x0, x1, y0, y1] = [Math.min(x, e.x), Math.max(x, e.x), Math.min(y, e.y), Math.max(y, e.y)].map(Math.round);
      for (let i = x0; i <= x1; i++) for (let j = y0; j <= y1; j++) mark(i, j);
    } else if (z > 0.4) continue;
    else if (STATIONS.has(b.itemId)) for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) mark(Math.round(x) + i, Math.round(y) + j);
    else if (POWER.has(b.itemId)) for (const [i, j] of powerCells(b.itemId, x, y)) mark(Math.round(i), Math.round(j));
    else {
      const box = colliderBox(b.itemId, yawOf(b), x, y);
      for (let j = Math.floor(box.y - box.h / 2); j <= box.y + box.h / 2; j++)
        for (let i = Math.floor(box.x - box.w / 2); i <= box.x + box.w / 2; i++) if (inBox(box, i, j)) mark(i, j);
    }
  }
  return { area, usedCells: seen.size, beltCells, belts, exBelt: +((seen.size - beltCells) / area).toFixed(4) };
}
