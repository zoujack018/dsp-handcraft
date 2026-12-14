// 纬度检查：蓝图贴到某个纬度区时，东西向的格子按那区最窄的格（赤道的 ew 倍）变窄，建筑大小不变，
// 赤道上挨着能放的到那里可能撞上。拿游戏的建造盒（gamedata.js 的 GAME_BOXES，game-rules 第 35 条）把东西向的位置压窄了查，
// 只报赤道上不撞、压窄了才撞的（赤道上的碰撞由独立检查自己的框管）。
import { GAME_BOXES, BELT_BALL, CELL_M, LEVEL_M } from '../gamedata.js';
import { yawOf, turnYaw } from '../rules/geometry.js';

const isBelt = (id) => id >= 2001 && id <= 2003;
const COATER = 2313;
const NAME = {};
for (const id of [2302, 2315, 2319]) NAME[id] = '熔炉';
for (const id of [2303, 2304, 2305, 2318]) NAME[id] = '制造台';
for (const id of [2901, 2902]) NAME[id] = '研究站';
for (const id of [2103, 2104]) NAME[id] = '物流站';
Object.assign(NAME, { 2309: '化工厂', 2317: '量子化工厂', 2308: '原油精炼厂', 2310: '对撞机', 2212: '卫星配电站', 2201: '电力感应塔', 2204: '火力发电厂', 2313: '喷涂机', 2040: '自动集装机', 2101: '小型储物仓', 2102: '大型储物仓', 2106: '储液罐', 2107: '物流配送器' });
/** 建筑在纬度检查里的叫法（同种的高级款叫法一样），传送带叫「传送带」 */
export const latName = (id) => (isBelt(id) ? '传送带' : NAME[id] ?? `建筑 ${id}`);

/** 建造盒转到蓝图的朝向（yaw 0 北、90 东，建筑自己坐标的 (dx, dy) 转 90° 后是 (dy, −dx)），返回轴对齐的框 */
function turned(bx, yaw) {
  const pts = [[bx.x0, bx.y0], [bx.x1, bx.y1]].map((d) => turnYaw(yaw, d));
  return { x0: Math.min(pts[0][0], pts[1][0]), x1: Math.max(pts[0][0], pts[1][0]), y0: Math.min(pts[0][1], pts[1][1]), y1: Math.max(pts[0][1], pts[1][1]), z0: bx.z0, z1: bx.z1 };
}
const EPS = 1e-3; // 蓝图坐标是单精度浮点；正好贴着不算撞

/** 两个建筑（solid：位置 x、y 格，z 米，转好的建造盒）东西向压到 e 倍时建造盒有没有交叠 */
function boxHit(s, t, e) {
  for (const a of s.boxes)
    for (const c of t.boxes) {
      if (s.z + a.z1 <= t.z + c.z0 + EPS || t.z + c.z1 <= s.z + a.z0 + EPS) continue;
      if (s.y + a.y1 <= t.y + c.y0 + EPS || t.y + c.y1 <= s.y + a.y0 + EPS) continue;
      if (s.x * e + a.x1 <= t.x * e + c.x0 + EPS || t.x * e + c.x1 <= s.x * e + a.x0 + EPS) continue;
      return true;
    }
  return false;
}
const POWER_IDS = new Set([2201, 2212]);
/**
 * 按纬度检查候选位置，忽略待重排的供电设施。调用 (id, x, y, z 层, yaw 角度)，默认地面朝北。
 */
export function latProbe(B, ew) {
  const S = 12;
  const grid = new Map();
  for (const b of B) {
    const boxes = GAME_BOXES.get(b.itemId);
    if (!boxes || POWER_IDS.has(b.itemId)) continue;
    const p = b.localOffset[0];
    const yaw = yawOf(b);
    const s = { x: p.x, y: p.y, z: p.z * LEVEL_M, boxes: boxes.map((bx) => turned(bx, yaw)) };
    const k = `${Math.floor(p.x / S)},${Math.floor(p.y / S)}`;
    (grid.get(k) ?? grid.set(k, []).get(k)).push(s);
  }
  return (id, x, y, z = 0, yaw = 0) => {
    const boxes = GAME_BOXES.get(id);
    const s = { x, y, z: z * LEVEL_M, boxes: yaw ? boxes.map((bx) => turned(bx, yaw)) : boxes };
    const [i, j] = [Math.floor(x / S), Math.floor(y / S)];
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) for (const t of grid.get(`${i + di},${j + dj}`) ?? []) if (boxHit(s, t, ew)) return true;
    return false;
  };
}

/** 有建造盒的建筑：{ b 建筑记录, x、y 格, z 米, boxes 转到蓝图朝向的建造盒 } */
function solidsOf(B) {
  const solids = [];
  for (const b of B) {
    const boxes = GAME_BOXES.get(b.itemId);
    if (!boxes) continue;
    const p = b.localOffset[0];
    const yaw = yawOf(b);
    solids.push({ b, x: p.x, y: p.y, z: p.z * LEVEL_M, boxes: boxes.map((bx) => turned(bx, yaw)) });
  }
  return solids;
}

/**
 * 接缝检查（跨线蓝图两区挨着的那几行，emit/check.js 的 crossSeam）用：一座建筑的建造盒转到蓝图朝向，{ b, z 米, boxes }；没有建造盒的返回 null
 */
export function solidOf(b) {
  const boxes = GAME_BOXES.get(b.itemId);
  if (!boxes) return null;
  return { b, x: 0, y: 0, z: b.localOffset[0].z * LEVEL_M, boxes: boxes.map((bx) => turned(bx, yawOf(b))) };
}
/** 两座建筑（solidOf）的建造盒交不交叠：t 比 s 往东 dx、往北 dy（格，按赤道一格 1.2566 m 折的米数） */
export const solidsMeet = (s, t, dx, dy) => boxHit({ ...s, x: 0, y: 0 }, { ...t, x: dx, y: dy }, 1);
/** 带子（第 z 层）的碰撞球碰不碰建筑 s（solidOf）的建造盒：带子比 s 往东 dx、往北 dy（格，同 solidsMeet） */
export function ballMeets(s, dx, dy, z) {
  const r = BELT_BALL.r;
  const bz = z * LEVEL_M + BELT_BALL.lift;
  for (const a of s.boxes) {
    const ex = Math.max(a.x0 - dx, 0, dx - a.x1) * CELL_M;
    const ey = Math.max(a.y0 - dy, 0, dy - a.y1) * CELL_M;
    const ez = Math.max(s.z + a.z0 - bz, 0, bz - (s.z + a.z1));
    if (ex * ex + ey * ey + ez * ez < (r - 0.01) ** 2) return true;
  }
  return false;
}

/**
 * B 里建造盒两两交叠的建筑对（东西向压到 ew 倍，1 是赤道）：[{ a, b }]（a 在 B 里排在前面）。只查建筑和建筑，按 12 格分桶
 */
export function buildBoxClashes(B, ew = 1) {
  const solids = solidsOf(B);
  const S = 12;
  const grid = new Map();
  for (const s of solids) {
    const k = `${Math.floor(s.x / S)},${Math.floor(s.y / S)}`;
    (grid.get(k) ?? grid.set(k, []).get(k)).push(s);
  }
  solids.forEach((s, i) => (s.i = i));
  const out = [];
  solids.forEach((s, i) => {
    const [gi, gj] = [Math.floor(s.x / S), Math.floor(s.y / S)];
    for (let di = -1; di <= 1; di++)
      for (let dj = -1; dj <= 1; dj++)
        for (const t of grid.get(`${gi + di},${gj + dj}`) ?? []) if (t.i > i && boxHit(s, t, ew)) out.push({ a: s.b, b: t.b });
  });
  return out;
}

/**
 * 每个建筑往前往后 3 节以内的带子（从直接接着它的那节算起）：建筑 index → 不和它查碰撞的带子 index（游戏代码，game-rules 第 42 条）。
 * belts 是 B 里的传送带
 */
export function beltsNear(B, belts) {
  const next = new Map();
  const prev = new Map();
  for (const b of belts) {
    const o = B[b.outputObjIdx];
    if (o && isBelt(o.itemId)) {
      next.set(b.index, o.index);
      prev.set(o.index, b.index);
    }
  }
  const near = new Map();
  const mark = (bi, start) => {
    let set = near.get(bi);
    if (!set) near.set(bi, (set = new Set()));
    for (const step of [next, prev]) for (let cur = start, n = 0; cur != null && n < 3; n++, cur = step.get(cur)) set.add(cur);
  };
  for (const b of belts) {
    for (const k of ['outputObjIdx', 'inputObjIdx']) {
      const o = B[b[k]];
      if (o && !isBelt(o.itemId)) mark(o.index, b.index);
    }
  }
  const solidIds = new Set(GAME_BOXES.keys());
  for (const s of B) {
    if (!solidIds.has(s.itemId)) continue;
    for (const k of ['outputObjIdx', 'inputObjIdx']) {
      const o = B[s[k]];
      if (o && isBelt(o.itemId)) mark(s.index, o.index);
    }
  }
  return near;
}

/**
 * 东西向压到赤道的 ew 倍时才撞的对子：[{ a, b, what }]（a、b 是建筑记录，what 是「制造台|研究站」这样排好序的叫法对）。
 * 查建筑和建筑（各自的建造盒）、传送带和建筑（带子的碰撞球）；不查带子和带子、分拣器（只和分拣器互撞）。
 * 带子接着的建筑往前往后 3 节以内的带子不和它查（游戏代码，game-rules 第 42 条）；喷涂机骑在带子上，不和带子查（推断：游戏里能用）
 */
export function latitudeClashes(B, ew) {
  const solids = solidsOf(B);
  const belts = [];
  for (const b of B) if (isBelt(b.itemId)) belts.push(b);
  const near = beltsNear(B, belts);
  // 按 12 格分桶，只比相邻的桶（两个建造盒的半宽加起来不到 8 格，东西向压窄到 0.829 也在 10 格以内）
  const S = 12;
  const bucket = (x, y) => `${Math.floor(x / S)},${Math.floor(y / S)}`;
  const grid = new Map();
  const put = (k, v) => (grid.get(k) ?? grid.set(k, []).get(k)).push(v);
  for (const s of solids) put(bucket(s.x, s.y), s);
  for (const b of belts) put(bucket(b.localOffset[0].x, b.localOffset[0].y), b);
  const around = function* (x, y) {
    const [i, j] = [Math.floor(x / S), Math.floor(y / S)];
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) yield* grid.get(`${i + di},${j + dj}`) ?? [];
  };
  const ballHit = (s, p, e) => {
    const r = BELT_BALL.r;
    const bz = p.z * LEVEL_M + BELT_BALL.lift;
    for (const a of s.boxes) {
      // 球心到框的最近距离（米）：东西向压窄后的格数、南北格数都乘赤道一格的米数
      const dx = Math.max(s.x * e + a.x0 - p.x * e, 0, p.x * e - (s.x * e + a.x1)) * CELL_M;
      const dy = Math.max(s.y + a.y0 - p.y, 0, p.y - (s.y + a.y1)) * CELL_M;
      const dz = Math.max(s.z + a.z0 - bz, 0, bz - (s.z + a.z1));
      if (dx * dx + dy * dy + dz * dz < (r - 0.01) ** 2) return true;
    }
    return false;
  };
  const out = [];
  const what = (a, b) => [latName(a.itemId), latName(b.itemId)].sort().join('|');
  for (const s of solids)
    for (const t of around(s.x, s.y)) {
      if (t.b) {
        if (t.b.index <= s.b.index) continue;
        if (boxHit(s, t, ew) && !boxHit(s, t, 1)) out.push({ a: s.b, b: t.b, what: what(s.b, t.b) });
      } else {
        if (s.b.itemId === COATER || near.get(s.b.index)?.has(t.index)) continue;
        const p = t.localOffset[0];
        if (ballHit(s, p, ew) && !ballHit(s, p, 1)) out.push({ a: s.b, b: t, what: what(s.b, t) });
      }
    }
  return out;
}
