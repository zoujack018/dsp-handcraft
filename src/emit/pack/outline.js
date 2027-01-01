// 一块蓝图的轮廓：每一行最左、最右占到哪。装箱（pack.js）只看轮廓不看建筑，两块能挨多近查 gaps.js 的表。
//
// 为什么是「一行两个数」：块要像拼图一样咬进别的块的凹处，所以不能只拿外框比；可两块上千座建筑逐对算球面碰撞又太慢。
// 折中是把每块压成几层轮廓，一层只管一种碰法，两层叠起来看哪一行离得最近就行：
//   belt  带子和分拣器占的格（整行，记格子中心）。别的块的带子要隔 1 格
//   near  建筑的盒子往外加一个传送带碰撞球（整行）。别的块的带子不能进
//   body  建筑的盒子（半行一格）。别的块的盒子不能碰
//   tall  高过 6 m 的盒子（半行一格），只和 disc 比
//   disc  卫星配电站的顶盘，离地 6~7 m（半行一格），只和 tall、别人的 disc 比：矮的建筑能钻到顶盘下面
// 物流站之间、供电设施之间的距离是另一套规则（gaps.js 的 STATION_STEP 这些），这里只把它们的位置记下来。
import { factory, GAME_BOXES, BELT_BALL, CELL_M, LEVEL_M, STATION_HALF, SUBSTATION_DISK, substationPad } from '../../gamedata.js';
import { colliderBox, inBox, yawOf, turnYaw } from '../../rules/geometry.js';
import { padByYaw } from '../../rules/power.js';
import { fromStr } from '../../vendor/codec/parser.js';
import { EQUATOR } from './bands.js';

/** 层里没有东西的行写 ±FAR；比 EMPTY 大就当没有 */
const FAR = 1e6;
const EMPTY = 9e5;
/** 半行的层上下各多留几个半行：盒子会伸出外框一点 */
export const HALF_PAD = 8;
/**
 * near 层上下各多留几行，也是因为盒子会伸出外框：喷涂机、自动集装机、分流器只占一格，盒子却顺着带子往前后各伸一格多。
 * 原型没留，伸出去的那行丢了，别的块的带子就能贴到外框边上的集装机跟前（两两比有 32 种挨法会撞）
 */
export const NEAR_PAD = 2;
/** 传送带碰撞球的半径（格） */
const BALL = BELT_BALL.r / CELL_M;
/** 配电站顶盘的半宽 2.75 格、底座 1.5 格；substationPad 的距离是从底座量的，记到顶盘那层要扣掉这一截 */
const DISK_OVERHANG = 1.25;
const TALL_M = 6;

const isBelt = (id) => id >= 2001 && id <= 2003;
const isSorter = (id) => id >= 2011 && id <= 2014;
const isStation = (id) => id === 2103 || id === 2104;
const isPower = (id) => id === 2201 || id === 2212;
const SUBSTATION = 2212;

const KINDS = new Map();
/** 工厂的种类，不是工厂的是 null */
function kindOf(id) {
  if (!KINDS.has(id)) {
    let kind = null;
    try {
      kind = factory(id).kind;
    } catch {
      // 不是工厂
    }
    KINDS.set(id, kind);
  }
  return KINDS.get(id);
}

const layer = (n) => ({ lo: new Float32Array(n).fill(FAR), hi: new Float32Array(n).fill(-FAR) });
/** 第 k 行（半行）占到 a~b */
function put(l, k, a, b) {
  if (k < 0 || k >= l.lo.length) return;
  if (a < l.lo[k]) l.lo[k] = a;
  if (b > l.hi[k]) l.hi[k] = b;
}
export const hasAny = (l) => l.lo.some((v) => v < EMPTY);

/**
 * 盒子从建筑中心往北（往南）伸 e 格，算几个半行。两座建筑南北错开 dy 行时碰不碰，本来看 e1 + e2 > dy；
 * 改成各自取整以后看 halves(e1) + halves(e2) ≥ 2·dy，这样一座建筑只用记它占哪几个半行，两层对着比就行。
 * 加 0.4 再取整：现有建筑两两都不漏，少数多让一行（test/pack.test.js 逐对核）
 */
export const halves = (e) => Math.floor(2 * e + 0.4);

/**
 * 蓝图（fromStr 解出来的）→ 轮廓 { w, h 外框, dx, dy 外框左下角在蓝图里的位置, bp, turned, stations、power 位置, 五层, area 轮廓面积, band 贴在哪条带,
 * reach 盒子最南、最北到哪 }。层里的坐标从外框左下角算起
 */
export function outlineOf(bp, band = EQUATOR) {
  const seen = scan(bp, band.ew);
  const { x0, x1, y0, y1 } = seen.frame;
  const w = x1 - x0 + 1;
  const h = y1 - y0 + 1;
  const local = (p) => ({ ...p, x: p.x - x0, y: p.y - y0 });
  const n2 = 2 * h + 2 * HALF_PAD;
  const s = {
    w, h, dx: x0, dy: y0, bp, band, turned: false,
    stations: seen.stations.map(local), power: seen.power.map(local),
    belt: layer(h), near: layer(h + 2 * NEAR_PAD), body: layer(n2), tall: layer(n2), disc: layer(n2),
  };
  for (const [x, y] of seen.points) put(s.belt, y - y0, x - x0, x - x0);
  for (const b of seen.boxes) putBox(s, b);
  s.reach = [Math.min(...seen.boxes.map((b) => b.y0)) - y0, Math.max(...seen.boxes.map((b) => b.y1)) - y0];
  s.area = areaOf(s);
  return s;
}

/** 把蓝图过一遍：外框、带子和分拣器占的格、每座建筑的盒子、站和供电设施的位置 */
export function scan(bp, ew) {
  const { x: bw, y: bh } = bp.dragBoxSize;
  const frame = { x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9 };
  /** 这一格算在外框里（蓝图自己的框以外的不算） */
  const cell = (x, y) => {
    if (x < 0 || y < 0 || x >= bw || y >= bh) return;
    frame.x0 = Math.min(frame.x0, x);
    frame.x1 = Math.max(frame.x1, x);
    frame.y0 = Math.min(frame.y0, y);
    frame.y1 = Math.max(frame.y1, y);
  };
  const out = { frame, points: [], boxes: [], stations: [], power: [], ew };
  const labTop = labTops(bp.buildings);
  for (const b of bp.buildings) {
    if (isBelt(b.itemId)) scanBelt(b, out, cell);
    else if (isSorter(b.itemId)) scanSorter(b, out, cell);
    else if (kindOf(b.itemId) && b.localOffset[0].z > 0.5) continue; // 研究站叠在上面的那几层：底下那座已经按整摞记了
    else scanBuilding(b, out, cell, labTop);
  }
  return out;
}

const labKey = (o) => `${o.x},${o.y}`;
/** 每摞研究站最上面那座在第几层 */
function labTops(buildings) {
  const top = new Map();
  for (const b of buildings) {
    if (kindOf(b.itemId) !== 'lab') continue;
    const o = b.localOffset[0];
    top.set(labKey(o), Math.max(top.get(labKey(o)) ?? 0, o.z));
  }
  return top;
}

function scanBelt(b, out, cell) {
  const { x, y, z } = b.localOffset[0];
  const [cx, cy] = [Math.round(x), Math.round(y)];
  out.points.push([cx, cy]);
  cell(cx, cy);
  // 正好在配电站顶盘那截高度里的带子也不能进别人的顶盘
  if (z > SUBSTATION_DISK.lo - 0.01 && z < SUBSTATION_DISK.hi + 0.01) out.boxes.push({ x0: x - BALL, x1: x + BALL, y0: y - BALL, y1: y + BALL, cy, tall: true, only: true });
}

/** 分拣器：两头之间的格都算占着 */
function scanSorter(b, out, cell) {
  const [from, to] = b.localOffset.map((o) => [Math.round(o.x), Math.round(o.y)]);
  for (let y = Math.min(from[1], to[1]); y <= Math.max(from[1], to[1]); y++)
    for (let x = Math.min(from[0], to[0]); x <= Math.max(from[0], to[0]); x++) {
      out.points.push([x, y]);
      cell(x, y);
    }
}

/** 中心在 (cx, cy)、往四面伸 r 格的方块的四条边 */
function edge(cell, cx, cy, r) {
  for (let d = -r; d <= r; d++) {
    cell(cx - r, cy + d);
    cell(cx + r, cy + d);
    cell(cx + d, cy - r);
    cell(cx + d, cy + r);
  }
}

function scanBuilding(b, out, cell, labTop) {
  const { x, y, z } = b.localOffset[0];
  const id = b.itemId;
  const [cx, cy] = [Math.round(x), Math.round(y)];
  const kind = kindOf(id);
  if (isStation(id)) {
    out.stations.push({ x: cx, y: cy });
    // 站的建造盒是十字形、四角空着，独立检查按整个 7×7 算，照检查的
    out.boxes.push({ x0: cx - STATION_HALF, x1: cx + STATION_HALF, y0: cy - 3.2, y1: cy + 3.2, cy, flat: true });
    edge(cell, cx, cy, 3);
  }
  if (isPower(id)) out.power.push({ x: cx, y: cy, id });
  if (kind) scanFactory(b, kind, out, cell, labTop);
  else if (id === SUBSTATION) edge(cell, cx, cy, 1);
  else if (!isStation(id)) {
    cell(cx, cy);
    out.points.push([cx, cy]);
  }
  // 游戏的建造盒，转到蓝图里的朝向；东西向按最窄的格折成格数
  const lift = (z + (kind === 'lab' ? labTop.get(labKey(b.localOffset[0])) ?? 0 : 0)) * LEVEL_M;
  for (const g of GAME_BOXES.get(id) ?? []) {
    const p = turnYaw(yawOf(b), [g.x0, g.y0]);
    const q = turnYaw(yawOf(b), [g.x1, g.y1]);
    const box = { x0: x + Math.min(p[0], q[0]) / out.ew, x1: x + Math.max(p[0], q[0]) / out.ew, y0: y + Math.min(p[1], q[1]), y1: y + Math.max(p[1], q[1]), cy };
    if (id === SUBSTATION && g.z0 > 5) out.boxes.push({ ...box, disc: true });
    else out.boxes.push({ ...box, tall: g.z1 + lift > TALL_M });
  }
}

/** 工厂：实测的碰撞体（比建造盒宽一点，独立检查按它查），加上配电站离化工厂、研究站、对撞机、精炼厂要多隔的那一截（实测） */
function scanFactory(b, kind, out, cell, labTop) {
  const { x, y } = b.localOffset[0];
  const cy = Math.round(y);
  const yaw = yawOf(b);
  const c = colliderBox(b.itemId, yaw, x, y);
  for (let j = Math.floor(c.y - c.h / 2); j <= c.y + c.h / 2; j++) for (let i = Math.floor(c.x - c.w / 2); i <= c.x + c.w / 2; i++) if (inBox(c, i, j)) cell(i, j);
  out.boxes.push({ x0: c.x - c.w / 2, x1: c.x + c.w / 2, y0: c.y - c.h / 2, y1: c.y + c.h / 2, cy, flat: true });
  const { margin } = substationPad({ kind, levels: (labTop.get(labKey(b.localOffset[0])) ?? 0) > 0.5 ? 2 : 1 });
  if (!margin) return;
  const r = padByYaw(c, yaw, margin);
  out.boxes.push({ x0: r.x0 + DISK_OVERHANG, x1: r.x1 - DISK_OVERHANG, y0: r.y0 + DISK_OVERHANG, y1: r.y1 - DISK_OVERHANG, cy, tall: true, only: true });
}

/** 一个盒子记进层里。only：只记 tall；flat：碰撞体，已经带余量，不再加带子的球 */
function putBox(s, b) {
  const [x0, x1, y0, y1] = [b.x0 - s.dx, b.x1 - s.dx, b.y0 - s.dy, b.y1 - s.dy];
  const mid = 2 * (b.cy - s.dy);
  const half = (l) => {
    for (let k = mid - halves(b.cy - b.y0); k <= mid + halves(b.y1 - b.cy); k++) put(l, k + HALF_PAD, x0, x1);
  };
  if (b.disc) return half(s.disc);
  if (b.tall) half(s.tall);
  if (b.only) return;
  half(s.body);
  const r = b.flat ? 0 : BALL;
  for (let k = Math.ceil(y0 - r + 1e-6); k <= Math.floor(y1 + r - 1e-6); k++) put(s.near, k + NEAR_PAD, x0 - r / s.band.ew, x1 + r / s.band.ew);
}

/** 轮廓面积：每行从最左的格到最右的格 */
function areaOf(s) {
  let area = 0;
  for (let y = 0; y < s.h; y++) {
    const k = 2 * y + HALF_PAD;
    const lo = s.body.lo[k] > EMPTY ? FAR : Math.max(0, Math.ceil(s.body.lo[k] - 1e-6));
    const hi = s.body.hi[k] < -EMPTY ? -FAR : Math.min(s.w - 1, Math.floor(s.body.hi[k] + 1e-6));
    const a = Math.min(s.belt.lo[y], lo);
    const b = Math.max(s.belt.hi[y], hi);
    if (b >= a) area += b - a + 1;
  }
  return area;
}

/**
 * 整块转 180°：格 (x, y) 到 (w−1−x, h−1−y)，每层上下倒过来、左右互换。
 * 半行的层里第 y 行在下标 2y + HALF_PAD，整层倒过来落在 2(h−1−y) + HALF_PAD + 1，所以倒完还要往前挪 1 格
 */
export function turnOutline(s) {
  const flip = (l, shift) => {
    const n = l.lo.length;
    const out = layer(n);
    for (let k = 0; k + shift < n; k++) {
      const j = n - 1 - k - shift;
      if (l.lo[j] > EMPTY) continue;
      out.lo[k] = s.w - 1 - l.hi[j];
      out.hi[k] = s.w - 1 - l.lo[j];
    }
    return out;
  };
  const spin = (p) => ({ ...p, x: s.w - 1 - p.x, y: s.h - 1 - p.y });
  return {
    ...s, turned: !s.turned, stations: s.stations.map(spin), power: s.power.map(spin), reach: [s.h - 1 - s.reach[1], s.h - 1 - s.reach[0]],
    belt: flip(s.belt, 0), near: flip(s.near, 0), body: flip(s.body, 1), tall: flip(s.tall, 1), disc: flip(s.disc, 1),
  };
}

/**
 * 一块的几种形状里挑哪几种拿去装：轮廓面积不超过最省的 1.06 倍的都要；不到 least 种就按面积补，最多补到 1.15 倍的。
 * 每种再带一个转 180° 的
 */
export function pickOutlines(list, { tol = 1.06, least = 3, spare = 1.15 } = {}) {
  const fit = list.filter((s) => s.h <= s.band.H).sort((a, b) => a.area - b.area);
  const best = fit[0]?.area;
  return fit.filter((s, k) => s.area <= best * tol || (k < least && s.area <= best * spare)).flatMap((s) => [s, turnOutline(s)]);
}

/** 摆法里的一份份（{ b 第几块, s 第几种形状, turned, x, y }）→ join.js 要的 { v 轮廓, x, y }，只解开用上的形状 */
export function placedOutlines(blocks, at, band) {
  const read = new Map();
  const outline = ({ b, s, turned }) => {
    const k = `${b} ${s} ${turned}`;
    if (!read.has(k)) read.set(k, turned ? turnOutline(outline({ b, s, turned: false })) : Object.assign(outlineOf(fromStr(blocks[b].strs[s].trim()), band), { b, s }));
    return read.get(k);
  };
  return at.map((a) => ({ v: outline(a), x: a.x, y: a.y }));
}
