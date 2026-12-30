// 纬度检查：蓝图贴到某个纬度区时，东西向的格子按那区最窄的格（赤道的 ew 倍）变窄，建筑大小不变，
// 赤道上挨着能放的到那里可能撞上。拿游戏的建造盒（gamedata.js 的 GAME_BOXES，game-rules 第 35 条）把东西向的位置压窄了查，
// 只报赤道上不撞、压窄了才撞的（赤道上的碰撞由独立检查自己的框管）。
import { GAME_BOXES, BELT_BALL, CELL_M, LEVEL_M, boxesAt, boxGap } from '../gamedata.js';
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
  const out = [];
  const what = (a, b) => [latName(a.itemId), latName(b.itemId)].sort().join('|');
  eachNear(B, ew, (s, t, hit) => {
    const b = t.b ?? t;
    if (hit(s, t, ew) && !hit(s, t, 1)) out.push({ a: s.b, b, what: what(s.b, b) });
  });
  return out;
}
/** list（从小到大）里头一个压到那么窄也不撞的（latitudeClashes 一对都没有），都撞是 undefined。整张图只走一遍，不用每档从头查 */
export function firstClear(B, list) {
  const left = [...list]; // 到现在还没撞过的几档
  eachNear(B, list[0], (s, t, hit) => {
    for (let k = left.length; k--; ) if (hit(s, t, left[k]) && !hit(s, t, 1)) left.splice(k, 1);
    return left.length > 0;
  });
  return left[0];
}

const ballHit = (s, t, e) => {
  const p = t.localOffset[0];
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
/**
 * 东西向压到 ew 倍、或者没压那么窄时可能撞的每一对都叫一次 see(s, t, hit)：s 是建筑（solidsOf 给的），t 是另一座建筑或者一节带子（建筑记录），hit(s, t, e) 压到 e 倍撞不撞。
 * see 返回 false 就停
 */
function eachNear(B, ew, see) {
  const solids = solidsOf(B);
  const belts = [];
  for (const b of B) if (isBelt(b.itemId)) belts.push(b);
  const near = beltsNear(B, belts);
  // 按 12 格分桶，只比相邻的桶（两个建造盒的半宽加起来不到 8 格，东西向压窄到 0.829 也在 10 格以内）
  const S = 12;
  const grid = new Map();
  const put = (x, y, v) => {
    const k = Math.floor(x / S) * 65536 + Math.floor(y / S);
    const l = grid.get(k);
    if (l) l.push(v);
    else grid.set(k, [v]);
  };
  for (const s of solids) put(s.x, s.y, s);
  for (const b of belts) put(b.localOffset[0].x, b.localOffset[0].y, b);
  const R = BELT_BALL.r / CELL_M;
  for (const s of solids) {
    const own = near.get(s.b.index);
    // 带子的球离它这么远以外一定碰不着，先拿这个挡掉
    const x0 = Math.min(...s.boxes.map((a) => a.x0)) - R, x1 = Math.max(...s.boxes.map((a) => a.x1)) + R;
    const y0 = s.y + Math.min(...s.boxes.map((a) => a.y0)) - R, y1 = s.y + Math.max(...s.boxes.map((a) => a.y1)) + R;
    const [i, j] = [Math.floor(s.x / S), Math.floor(s.y / S)];
    for (let di = -1; di <= 1; di++)
      for (let dj = -1; dj <= 1; dj++)
        for (const t of grid.get((i + di) * 65536 + j + dj) ?? []) {
          if (t.b) {
            if (t.b.index > s.b.index && see(s, t, boxHit) === false) return;
            continue;
          }
          const p = t.localOffset[0];
          if (s.b.itemId === COATER || p.y < y0 || p.y > y1) continue;
          const dx = p.x - s.x;
          if (Math.min(dx, dx * ew) > x1 || Math.max(dx, dx * ew) < x0 || own?.has(t.index)) continue;
          if (see(s, t, ballHit) === false) return;
        }
  }
}

// ---------- 知道每一行在哪个纬度时（跨线图贴下去吸在分割线上）：按球面上的真实位置查 ----------
const ROW_RAD = (2 * Math.PI) / 1000; // 一行 0.36°
const FACTORY = new Set([2302, 2315, 2319, 2303, 2304, 2305, 2318, 2309, 2317, 2308, 2310, 2901, 2902]);
const MONITOR = 2030;

/**
 * 每一行的纬度都定了的图（跨线图的一区，第 0 行是从赤道数第 lo 行，一圈 cells 格）按真实位置查：[{ a, b, what }]，同 latitudeClashes。
 * 第 n 行在 n × 0.36°（游戏的 PlanetGrid.SnapTo）。建筑和建筑：建造盒放到球面上做三维有向盒相交（gamedata.js 的 boxesAt、boxGap，
 * 游戏贴图的判法，game-rules 第 35 条；规划器排紧用的 rowFits 是同一个判法）；两台都是工厂时还要隔开 pad 米。
 * 带子和建筑：带子的碰撞球按带子那一行的格宽查，近处 3 节和喷涂机不查（同 latitudeClashes）
 */
export function placedClashes(B, { lo, cells }, pad = 0) {
  const solids = solidsOf(B);
  const belts = B.filter((b) => isBelt(b.itemId));
  const near = beltsNear(B, belts);
  const latOf = (y) => (lo + y) * ROW_RAD;
  // 流速监测器骑在一节带子上（同一位置，emit/monitor.js 的 checkMonitors 也这样认），不和那节带子查
  const atMonitor = new Set();
  for (const m of B) if (m.itemId === MONITOR) for (const b of belts) if (Math.hypot(b.localOffset[0].x - m.localOffset[0].x, b.localOffset[0].y - m.localOffset[0].y, b.localOffset[0].z - m.localOffset[0].z) < 0.05) atMonitor.add(`${m.index} ${b.index}`);
  const S = 12;
  const grid = new Map();
  const put = (x, y, v) => {
    const k = `${Math.floor(x / S)},${Math.floor(y / S)}`;
    (grid.get(k) ?? grid.set(k, []).get(k)).push(v);
  };
  for (const s of solids) {
    s.at = boxesAt(s.boxes, latOf(s.y), (s.x * 2 * Math.PI) / cells, s.z);
    put(s.x, s.y, s);
  }
  for (const b of belts) put(b.localOffset[0].x, b.localOffset[0].y, b);
  const what = (a, b) => [latName(a.itemId), latName(b.itemId)].sort().join('|');
  const out = [];
  const R = BELT_BALL.r / CELL_M;
  for (const s of solids) {
    const [gi, gj] = [Math.floor(s.x / S), Math.floor(s.y / S)];
    const own = near.get(s.b.index);
    // 带子的球离它这么远以外一定碰不着（同 eachNear）
    const x0 = Math.min(...s.boxes.map((a) => a.x0)) - R, x1 = Math.max(...s.boxes.map((a) => a.x1)) + R;
    const y0 = Math.min(...s.boxes.map((a) => a.y0)) - R, y1 = Math.max(...s.boxes.map((a) => a.y1)) + R;
    for (let di = -1; di <= 1; di++)
      for (let dj = -1; dj <= 1; dj++)
        for (const t of grid.get(`${gi + di},${gj + dj}`) ?? []) {
          if (t.b) {
            if (t.b.index <= s.b.index) continue;
            const need = FACTORY.has(s.b.itemId) && FACTORY.has(t.b.itemId) && !(s.x === t.x && s.y === t.y) ? pad : -EPS;
            if (s.at.some((a) => t.at.some((c) => boxGap(a, c, need) < need))) out.push({ a: s.b, b: t.b, what: what(s.b, t.b) });
          } else if (s.b.itemId !== COATER) {
            const p = t.localOffset[0];
            if (p.y - s.y < y0 || p.y - s.y > y1) continue;
            const ew = (Math.cos(latOf(p.y)) * 1000) / cells;
            if ((p.x - s.x) * ew < x0 || (p.x - s.x) * ew > x1 || own?.has(t.index) || atMonitor.has(`${s.b.index} ${t.index}`)) continue;
            if (ballMeets(s, (p.x - s.x) * ew, p.y - s.y, p.z)) out.push({ a: s.b, b: t, what: what(s.b, t) });
          }
        }
  }
  return out;
}

/** 赤道那条带：南北各 80 行，一圈 1000 格；最窄的格 0.876，挑对子时再放宽一点 */
const EQUATOR = { lo: -80, hi: 80, cells: 1000, ew: 0.87 };
/** 别的两座（喷涂机和制造台这种）隔不到这么多米就算撞：算出来隔 0 的用户贴了是红的，隔 1.8 厘米的没说红（12/27，game-rules 第 111 条）。整颗星的检查和全球拼整条带用同一个数 */
export const TOUCH_M = 0.01;
/**
 * 同一张图要在一条带里换好几个南北位置查时用（整张几万座，placedClashes 一遍要半秒多）：先把整条带里可能碰到的对子挑出来，
 * 之后每个位置只查这些。band { cells 一圈几格, ew 这条带最窄的格（放宽一点）}；pad 两台工厂之间至少隔几米。
 * 返回 (lo) → 第 0 行放在第 lo 行撞不撞，和 placedClashes(B, { lo, cells }, pad) 有没有结果一样（test/pack.test.js 比）。
 * 赤道南北对称，所以整块转 180° 放在第 lo 行，就是没转的放在第 −(lo + 行数 − 1) 行。
 * strict（全球用，要和整颗星的检查 planet/check.js 一样严）：工厂和供电设施之间也隔出 pad 米（用户 12/27 贴第 73 行的化工厂和配电站正好贴着，红了，game-rules 第 111 条），
 * 别的两座（喷涂机和制造台这种）隔出 TOUCH_M
 */
export function bandProbe(B, { cells, ew }, pad = 0, strict = false) {
  const solids = solidsOf(B);
  const roomy = (s) => FACTORY.has(s.b.itemId) || (strict && POWER_IDS.has(s.b.itemId));
  const belts = B.filter((b) => isBelt(b.itemId));
  const near = beltsNear(B, belts);
  const S = 12;
  const grid = new Map();
  const put = (x, y, v) => {
    const k = Math.floor(x / S) * 4096 + Math.floor(y / S);
    (grid.get(k) ?? grid.set(k, []).get(k)).push(v);
  };
  solids.forEach((s, i) => put(s.x, s.y, Object.assign(s, { i })));
  for (const b of belts) put(b.localOffset[0].x, b.localOffset[0].y, b);
  // 一座建筑的盒子合起来的范围；两个范围南北、上下留一点余量（球面上两座的朝向差一点点），东西向按最窄的格到赤道的格都算上
  const span = (s) => ({ x0: Math.min(...s.boxes.map((a) => a.x0)), x1: Math.max(...s.boxes.map((a) => a.x1)), y0: Math.min(...s.boxes.map((a) => a.y0)), y1: Math.max(...s.boxes.map((a) => a.y1)) });
  const M = 0.2;
  const spans = solids.map(span);
  const meets = (a, c, dx, dy) =>
    a.y1 + M > dy + c.y0 && dy + c.y1 + M > a.y0 && a.x1 + M > Math.min(dx, dx * ew) + c.x0 && Math.max(dx, dx * ew) + c.x1 + M > a.x0;
  const R = BELT_BALL.r / CELL_M;
  const BALL = { x0: -R, x1: R, y0: -R, y1: R };
  const pairs = []; // 建筑对建筑
  const balls = []; // 建筑对带子
  for (const s of solids) {
    const [gi, gj] = [Math.floor(s.x / S), Math.floor(s.y / S)];
    for (let di = -1; di <= 1; di++)
      for (let dj = -1; dj <= 1; dj++)
        for (const t of grid.get((gi + di) * 4096 + gj + dj) ?? []) {
          if (t.b) {
            if (t.b.index > s.b.index && meets(spans[s.i], spans[t.i], t.x - s.x, t.y - s.y)) pairs.push([s, t]);
            continue;
          }
          const p = t.localOffset[0];
          if (s.b.itemId === COATER || !meets(spans[s.i], BALL, p.x - s.x, p.y - s.y) || near.get(s.b.index)?.has(t.index)) continue;
          if (s.b.itemId === MONITOR && Math.hypot(p.x - s.x, p.y - s.y, p.z - s.b.localOffset[0].z) < 0.05) continue; // 监测器骑着的那节
          balls.push([s, p]);
        }
  }
  return (lo) => {
    const latOf = (y) => (lo + y) * ROW_RAD;
    const placed = new Map();
    const at = (s) => placed.get(s) ?? placed.set(s, boxesAt(s.boxes, latOf(s.y), (s.x * 2 * Math.PI) / cells, s.z)).get(s);
    return pairs.some(([s, t]) => {
      const need = s.x === t.x && s.y === t.y ? -EPS : roomy(s) && roomy(t) ? pad : strict ? TOUCH_M : -EPS;
      return at(s).some((a) => at(t).some((c) => boxGap(a, c, need) < need));
    }) || balls.some(([s, p]) => ballMeets(s, (p.x - s.x) * ((Math.cos(latOf(p.y)) * 1000) / cells), p.y - s.y, p.z));
  };
}
export const equatorProbe = (B) => bandProbe(B, EQUATOR);
/**
 * 一张 rows 行高的图贴在赤道那条带里能放在哪几处：正中对着赤道放，往南、往北各能连着挪几行都不撞。
 * 返回 { south, north }（行）；正中对着赤道就撞的、比这条带还高的返回 null。hits：equatorProbe(B)，已经有了就传进来
 */
export function placeBand(B, rows, hits = equatorProbe(B)) {
  const mid = -Math.floor((rows - 1) / 2);
  const fits = (lo) => lo >= EQUATOR.lo && lo + rows - 1 <= EQUATOR.hi && !hits(lo);
  if (!fits(mid)) return null;
  let south = 0;
  let north = 0;
  while (fits(mid - south - 1)) south++;
  while (fits(mid + north + 1)) north++;
  return { south, north };
}
