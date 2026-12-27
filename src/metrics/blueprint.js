// 从蓝图数面积和「除带利用率」：平铺的、叠过带的都用这一把尺。口径同 delivered.js（按布局数）：只数地面那层的格子，一格只数一次，
// 先数带子（离地不到半层的），再数工厂、分拣器、物流站、供电设施。半层高的带底下没有地面带的那格不算用上，也不算带。
import { bodyCells, factory, powerCells } from '../gamedata.js';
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

const FLAT = new Set([...RIDING, 2030, 2401]); // 监测器也骑在带上，全息信标立在图外：都不算占地
const factories = new Map();
function isFactory(id) {
  if (!factories.has(id)) {
    let ok = true;
    try {
      factory(id);
    } catch {
      ok = false; // gamedata.js 的 factory 不认识的就不是工厂
    }
    factories.set(id, ok);
  }
  return factories.get(id);
}
/** 建筑摆在 (x, y) 占哪几格，逐个交给 put：工厂照碰撞体，同 blueprintStats；储物仓这些照 gamedata.js 的 BUILDING_BODY；都不认识的不算 */
function bodyAt(id, yaw, x, y, put) {
  if (!isFactory(id)) return bodyCells(id, x, y, yaw, put);
  const box = colliderBox(id, yaw, x, y);
  for (let j = Math.floor(box.y - box.h / 2); j <= box.y + box.h / 2; j++)
    for (let i = Math.floor(box.x - box.w / 2); i <= box.x + box.w / 2; i++) if (inBox(box, i, j)) put(i, j);
}
/**
 * 同一把尺，量后台给页面的建筑表（worker/describe.js 的 inspectBlueprint：{ itemId, at 两头坐标, yaw, area }），上报用：无带、一塔一物、
 * 跨线、切块大图都走这里（消耗页的阵列在 worker/launch.js、fraction.js 里自己数）。wide：跨线图线北那块的列画图时拉宽了几倍，数格子前缩回去。
 * 回 { used 地面上占了几格, belt 里面几格是带, belts 带子一共几节 }
 */
export function placedCells(buildings, wide = 1) {
  const at = (b, k = 0) => {
    const [x, y, z] = b.at[k] ?? b.at[0];
    return [b.area && wide !== 1 ? Math.round((x / wide) * 1e4) / 1e4 : x, y, z];
  };
  let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const b of buildings) {
    if (FLAT.has(b.itemId)) continue;
    const [x, y] = at(b);
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  if (!(x1 >= x0)) return { used: 0, belt: 0, belts: 0 };
  [x0, x1, y0, y1] = [Math.floor(x0) - 12, Math.ceil(x1) + 12, Math.floor(y0) - 12, Math.ceil(y1) + 12]; // 机身伸出中心、分拣器伸出去的都不过 12 格
  const W = x1 - x0 + 1, H = y1 - y0 + 1;
  const ground = new Uint8Array(W * H);
  let used = 0, belt = 0, belts = 0;
  const mark = (x, y) => {
    if (x < x0 || x > x1 || y < y0 || y > y1) return false;
    const i = (y - y0) * W + x - x0;
    if (ground[i]) return false;
    ground[i] = 1;
    used++;
    return true;
  };
  for (const b of buildings) {
    if (!isBelt(b.itemId)) continue;
    belts++;
    const [x, y, z] = at(b);
    if (z < 0.4 && mark(Math.round(x), Math.round(y))) belt++;
  }
  for (const b of buildings) {
    if (isBelt(b.itemId) || FLAT.has(b.itemId)) continue;
    const [x, y, z] = at(b);
    if (isSorter(b.itemId)) {
      const [ex, ey] = at(b, 1);
      const [a0, a1, b0, b1] = [Math.min(x, ex), Math.max(x, ex), Math.min(y, ey), Math.max(y, ey)].map(Math.round);
      for (let i = a0; i <= a1; i++) for (let j = b0; j <= b1; j++) mark(i, j);
    } else if (z > 0.4) continue;
    else if (STATIONS.has(b.itemId)) for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) mark(Math.round(x) + i, Math.round(y) + j);
    else if (POWER.has(b.itemId)) for (const [i, j] of powerCells(b.itemId, x, y)) mark(Math.round(i), Math.round(j));
    else bodyAt(b.itemId, yawOf({ yaw: [b.yaw] }), x, y, mark);
  }
  return { used, belt, belts };
}
/** 解开的蓝图里的建筑（localOffset）→ placedCells 要的样子 */
export const placed = (buildings) => buildings.map((b) => ({ itemId: b.itemId, at: b.localOffset.map((o) => [o.x, o.y, o.z]), yaw: b.yaw?.[0] ?? 0, area: b.areaIndex ?? 0 }));
