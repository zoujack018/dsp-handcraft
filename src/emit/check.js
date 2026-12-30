// 出蓝图后的独立检查：只看解码后的蓝图记录本身，不看规划器的任何中间数据。
// 这是在进游戏之前能做到的最接近实测的检查。
import { fromStr, reread } from '../vendor/codec/parser.js';
import { BELT_SPEED, SPRAY_LEVELS, crossBands, LAT_ZONE_KEYS, RECIPES, ITEMS, WARPER, EXTRA_MODELS, factory, diskReach, OVERPASS_ZMAX, STATION_GAP, STATION_GAP_PLS, STATION_M, STATION_PLS_M, stationWorstM, STATION_CLEAR, STATION_EW, STATION_HALF, powerCells, powerGap, SUBSTATION_GAP, SUBSTATION_EW, slotPoint, substationPad, BOX_SLOT, TANK_PORT, STORE_BODY, DISTRIBUTOR_LIFT, RAMP_STEP, STEEP_DZ, CELL_M, LEVEL_M, BELT_LINK_M, NARROW_EW, NO_TECH_MAX_DZ, OVER_MIN_Z, CHEM_TOWER, SUBSTATION_DISK, STORE_OVER_Z, STATION_PORT_M, SORTER_MAX_TILT, SORTER_REACH_M, SORTER_FACE_GAP, faceTooClose, SIDE_SLOT, FACE_EW, SLOT_DEPTH, slotDepth, armSkew, slotSlip, latZone, widestEW, LAT_BANDS, POLE_M, poleApart, poleFailDeg, ROW_PAD_M } from '../gamedata.js';
import { MOST_ROWS, tooTall, zoneEW } from './tall.js';
import { PLOT_LINES, STATION_BACK } from './lat-bands.js';
import { checkMonitors } from './monitor.js';
import { latitudeClashes, placedClashes, buildBoxClashes, solidOf, solidsMeet, ballMeets, beltsNear } from './latitude.js';
import { yawOf, turnYaw, colliderBox, boxesOverlap, inBox, BOX_EPS as EPS } from '../rules/geometry.js';
import { STATION_PORT_AT, GUESSED_PORTS } from '../rules/station.js';
import { POWER, powerReach, beltHitsPower, inDiskBand, padByYaw } from '../rules/power.js';
import { slopesCross } from '../rules/belts.js';
import { PILER_OVER, beltHitsPiler } from '../rules/piler.js';
import { isRestack } from '../rules/restack.js';
import { checkSorterPorts, SORTER_SPEED } from '../rules/sorter.js';
import { COATER_BEHIND, COATER_HEADROOM, beltHitsCoater } from '../rules/coater.js';
import buildingsData from '../../data/Buildings.json' with { type: 'json' };

/** 每种建筑能写的模型号（data/Buildings.json 加上 EXTRA_MODELS） */
const MODELS = new Map(Object.values(buildingsData.buildings).map((b) => [b.itemId, new Set([b.modelIndex])]));
for (const [id, ms] of Object.entries(EXTRA_MODELS)) MODELS.set(Number(id), new Set([...(MODELS.get(Number(id)) ?? []), ...ms]));

const isBelt = (id) => id >= 2001 && id <= 2003;
/** 分拣器两头朝向最多差多少度，超过报「偏角太大」（游戏代码 BuildTool_BlueprintPaste 的 Quaternion.Angle(lrot, lrot2) > 30） */
const SORTER_MAX_YAW = 30;
const isSorter = (id) => id >= 2011 && id <= 2014;
/** 几种检查都收蓝图码，也收已经解开的蓝图对象（一张图要过几种检查的，解一次几处共用；这里只读，不改它） */
const opened = (str) => (typeof str === 'string' ? fromStr(str.trim()) : str);
const SPLITTER = 2020; // 分流器（不用电）
const PILER = 2040; // 自动集装机：带子 → 1 号口，0 号口 → 带子，进出两节挤在同一格里（各偏 0.2 格）
const COATER = 2313; // 喷涂机：骑在第 z 层的带子上，背后那格上方第 z + 1 层有增产剂带横穿；同一格可以上下叠（z 差 2），不能悬空（实测，game-rules 第 28 条）
const SPRAYS = new Set([1141, 1142, 1143]);
// 工厂的槽位号 → 分拣器在工厂一端的落点相对中心的偏移（碰撞体见 rules/geometry.js）；数和来由见 gamedata.js 的 FACTORY_GEOMETRY
const BODY = {};
const isLab = (id) => id === 2901 || id === 2902;
const isAssembler = (id) => (id >= 2303 && id <= 2305) || id === 2318;
for (const id of [2302, 2315, 2319, 2303, 2304, 2305, 2318, 2309, 2317, 2901, 2902, 2310, 2308]) {
  const f = factory(id);
  const slot = {};
  for (const side of ['bottom', 'top'])
    for (const [off, no] of Object.entries(f.slots[side])) {
      const pt = slotPoint(f, side, Number(off));
      slot[no] = [pt.dx, pt.dy];
    }
  Object.assign(slot, f.slotPos ?? {}); // 研究站、对撞机：规划器不用的槽位也认（玩家手搓的蓝图里会用）
  BODY[id] = { slot, kind: f.kind, exact: !!f.slotPos }; // exact：槽位是游戏里的真实位置（slotPos），否则侧面槽在 ±1 格、游戏里是 ±SIDE_SLOT
}
// 储物仓、储液罐、物流配送器的口位、碰撞体、叠层高度在 gamedata.js（STORE_BODY 等，来由见那里）
const SMALL_BOX = 2101;
const BIG_BOX = 2102;
const TANK = 2106;
const DISTRIBUTOR = 2107;
const isBox = (id) => id === SMALL_BOX || id === BIG_BOX;
const isStore = (id) => isBox(id) || id === TANK;
// 用到时提醒的口：大型仓长边两头的口（0、2、6、8）实测过，不提醒；小型仓南边两头、东西两边的角口是照北边（0 1 2、东北角 3）对称推断的
const BOX_SLOT_GUESS = { [BIG_BOX]: new Set(), [SMALL_BOX]: new Set([5, 6, 8, 9, 11]) };
// 物流站：7×7 的地归站；站口那节带子在中心 ±2 处（口位见 rules/station.js，上下两侧的是推断的）
const isStation = (id) => id === 2103 || id === 2104;
// 建筑转了方向（整张竖排的蓝图是横排转 90° 来的）：槽位偏移跟着朝向转，碰撞体宽高对调（rules/geometry.js）
const turn = (b, d) => turnYaw(yawOf(b), d);
/** 工厂碰撞体的中心和宽高 */
const box = (f, P) => colliderBox(f.itemId, yawOf(f), P(f).x, P(f).y);
/**
 * 带子在 (x, y) 这一格至少多高才能从工厂 f 头顶过（比工厂高出的层，OVER_MIN_Z）；null 是多高都不行（没量过的工厂）。
 * 化工厂左边那座塔（建筑自己坐标 x ≤ CHEM_TOWER.x 的几格）要 CHEM_TOWER.z
 */
const overMin = (f, x, y, P) => {
  const lo = OVER_MIN_Z[f.itemId];
  if (lo == null) return null;
  if (f.itemId !== 2309 && f.itemId !== 2317) return lo;
  const wx = x - P(f).x;
  const wy = y - P(f).y;
  const yaw = yawOf(f);
  const lx = yaw === 90 ? -wy : yaw === 180 ? -wx : yaw === 270 ? wy : wx; // 蓝图坐标 → 建筑自己坐标（turn 的反过来）
  return lx <= CHEM_TOWER.x ? CHEM_TOWER.z : lo;
};
const name = (id) => ITEMS.get(id)?.name ?? String(id);
/** 带子的高度（层，不取整：半层的 z 0.5 原样算，docs/game-rules.md 第 38 条）；储液罐口那两节只高 0.004~0.012，算地面 */
const Z = (b) => Math.round(b.localOffset[0].z * 1e4) / 1e4;
const onGround = (b) => Math.abs(b.localOffset[0].z) < 0.05;

/**
 * 出入口接得出去（「边缘」供货时入口外面有时还有一层带子，上面再有高架就接不出去）。
 * 从外面进料的入口：贴了物品标签、前面没有带子、站、罐接进来、也没有分拣器从仓里往这条带放料的那节；
 * 往外送的出口：贴了标签、后面不接东西、也没有分拣器从这条带往仓里收的那节。
 * 每个入口、出口至少有一个水平方向能在地面沿直线一路走出整张图：路上的格子没有地面带、建筑、分拣器、供电设施（头顶有高架不要紧）。
 * 入口不算朝自己下游那一边、出口不算朝自己上游那一边；原地升降的口（下一节在头顶）四个方向都算。
 * P：坐标取整（同 checkBlueprint）。返回接不出去的 [{ index, itemId, kind: 'in' | 'out' }]
 */
/**
 * 每座建筑占的格子：mark(x, y, b)。工厂、物流站、仓按碰撞体，分拣器按两头之间的线，供电设施按它占的几格，带子和别的建筑按它那一格。
 * allBelts 为假时只算地面的带子（半层以上的不挡地面带，实测，game-rules 第 38 条）。P：坐标取整（同 checkBlueprint）
 */
function markCells(B, P, mark, allBelts) {
  const markBox = (cx, cy, w, h, b) => {
    for (let x = Math.ceil(cx - w / 2); x <= Math.floor(cx + w / 2); x++) for (let y = Math.ceil(cy - h / 2); y <= Math.floor(cy + h / 2); y++) if (Math.abs(x - cx) < w / 2 - EPS && Math.abs(y - cy) < h / 2 - EPS) mark(x, y, b);
  };
  for (const b of B) {
    const p = P(b);
    if (isBelt(b.itemId)) {
      if (allBelts || onGround(b)) mark(p.x, p.y, b);
    } else if (isSorter(b.itemId)) {
      const [a, c] = b.localOffset;
      const n = Math.max(1, Math.ceil(Math.hypot(c.x - a.x, c.y - a.y)));
      for (let k = 0; k <= n; k++) mark(Math.round(a.x + ((c.x - a.x) * k) / n), Math.round(a.y + ((c.y - a.y) * k) / n), b);
    } else if (BODY[b.itemId]) {
      const f = box(b, P);
      markBox(f.x, f.y, f.w, f.h, b);
    } else if (isStation(b.itemId)) markBox(p.x, p.y, 2 * STATION_HALF, 2 * STATION_HALF, b);
    else if (isStore(b.itemId)) {
      const s = STORE_BODY[b.itemId];
      markBox(p.x, p.y, yawOf(b) % 180 ? s.h : s.w, yawOf(b) % 180 ? s.w : s.h, b);
    } else if (b.itemId === 2201 || b.itemId === 2212) for (const [x, y] of powerCells(b.itemId, p.x, p.y)) mark(x, y, b);
    else if (b.itemId !== DISTRIBUTOR && (allBelts || p.z === 0)) mark(p.x, p.y, b); // 喷涂机、集装机骑在带子上（那格已经算了）；别的建筑按它那一格算
  }
}

/**
 * 对外的口：贴了物品标签的地面带，从外面进料的入口（前面没有带子、站、罐接进来，也没有分拣器从仓里往这条带放料）、
 * 往外送的出口（后面不接东西，也没有分拣器从这条带往仓里收）。返回 [{ b, isIn, own 自己那条带上和它挨着的那一节 }]，
 * 带 into（带子 → 接进它的上一节）
 */
export function externalPorts(B) {
  const belts = B.filter((b) => isBelt(b.itemId));
  const into = new Map(); // 带子 → 接进它的上一节
  for (const b of belts) if (b.outputObjIdx >= 0 && isBelt(B[b.outputObjIdx]?.itemId)) into.set(b.outputObjIdx, b);
  // 仓经分拣器往带上放料（箱子供货的原料）、从带上收进仓（成品）：这条带的头尾不是对外的口
  const boxFed = new Set();
  const boxTaken = new Set();
  for (const s of B) {
    if (!isSorter(s.itemId)) continue;
    if (isStore(B[s.inputObjIdx]?.itemId) && isBelt(B[s.outputObjIdx]?.itemId)) boxFed.add(s.outputObjIdx);
    if (isBelt(B[s.inputObjIdx]?.itemId) && isStore(B[s.outputObjIdx]?.itemId)) boxTaken.add(s.inputObjIdx);
  }
  const chain = (b, step) => {
    const out = [];
    for (let cur = b, n = 0; cur && isBelt(cur.itemId) && n < 100000; n++) {
      out.push(cur.index);
      cur = step(cur);
    }
    return out;
  };
  const out = [];
  for (const b of belts) {
    if (!b.parameters?.iconId || !onGround(b)) continue;
    const isIn = b.inputObjIdx === -1 && !into.has(b.index) && !chain(b, (c) => (c.outputObjIdx >= 0 ? B[c.outputObjIdx] : null)).some((i) => boxFed.has(i));
    const isOut = !isIn && b.outputObjIdx === -1 && !chain(b, (c) => into.get(c.index)).some((i) => boxTaken.has(i));
    if (!isIn && !isOut) continue;
    out.push({ b, isIn, own: isIn ? (b.outputObjIdx >= 0 ? B[b.outputObjIdx] : null) : into.get(b.index) ?? null });
  }
  out.into = into;
  return out;
}

/**
 * 出入口通到图外、多出一格（用户 2026/12/09：「必须这个可以延伸到外面,额外出来一格」；规划器那边是 plan/deliver.js 的 extendPorts）。
 * 口同 externalPorts。图上别的建筑和带子（不管多高；只不算各个口自己那条带在口那一格的几节）在某个方向上最远到第 O 格，
 * 口在第 O + 1 格或更外，就是在这个方向上伸到了图外：口和图外之间什么都没有，并且比别的东西多出一格。
 * 四个方向里除了自己那条带离开口的那一边（口那一格里原地升降的几节跳过），有一个做到就行（四条边一样看；左右边上的口在那一列拐弯的，
 * 横着、竖着都算）。自己那条带只有口这一格的（认不出方向）不查。
 * P：坐标取整（同 checkBlueprint）。返回没做到的 [{ index, itemId, kind: 'in' | 'out' }]
 */
function shortPorts(B, P) {
  const ports = externalPorts(B);
  if (!ports.length) return [];
  const same = (a, c) => P(a).x === P(c).x && P(a).y === P(c).y;
  const mine = new Set(); // 各个口自己那条带在口那一格的几节
  const list = [];
  for (const { b, isIn } of ports) {
    const step = isIn ? (c) => (c.outputObjIdx >= 0 && isBelt(B[c.outputObjIdx]?.itemId) ? B[c.outputObjIdx] : null) : (c) => ports.into.get(c.index) ?? null;
    let cur = b;
    for (let n = 0; cur && same(cur, b) && n < 100; n++) {
      mine.add(cur.index);
      cur = step(cur);
    }
    if (cur) list.push({ b, isIn, bx: Math.sign(P(cur).x - P(b).x), by: Math.sign(P(cur).y - P(b).y) });
  }
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const far = DIRS.map(() => -Infinity); // 四个方向上别的东西最远的 x·dx + y·dy
  markCells(B, P, (x, y, b) => {
    if (mine.has(b.index)) return;
    if (x > far[0]) far[0] = x;
    if (-x > far[1]) far[1] = -x;
    if (y > far[2]) far[2] = y;
    if (-y > far[3]) far[3] = -y;
  }, true);
  const out = ({ b, bx, by }) => DIRS.some(([dx, dy], i) => !(dx === bx && dy === by) && P(b).x * dx + P(b).y * dy > far[i]);
  return list.filter((q) => !out(q)).map(({ b, isIn }) => ({ index: b.index, itemId: b.parameters.iconId, kind: isIn ? 'in' : 'out' }));
}

function unreachablePorts(B, P) {
  const blocked = new Set();
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const b of B) {
    const p = P(b);
    x0 = Math.min(x0, p.x), x1 = Math.max(x1, p.x), y0 = Math.min(y0, p.y), y1 = Math.max(y1, p.y);
  }
  markCells(B, P, (x, y) => blocked.add(`${x},${y}`), false);
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const out = [];
  const rays = [];
  const entries = new Map(); // 原料 → 它的各个入口 { x, y, left 在左半边 }
  for (const { b, isIn, own } of externalPorts(B)) {
    const ox = own ? P(own).x - P(b).x : 0;
    const oy = own ? P(own).y - P(b).y : 0;
    const free = DIRS.filter(([dx, dy]) => {
      if (dx === ox && dy === oy) return false; // 自己那条带的方向
      for (let x = P(b).x + dx, y = P(b).y + dy; x >= x0 && x <= x1 && y >= y0 && y <= y1; x += dx, y += dy) if (blocked.has(`${x},${y}`)) return false;
      return true;
    });
    if (!free.length) out.push({ index: b.index, itemId: b.parameters.iconId, kind: isIn ? 'in' : 'out' });
    rays.push({ x: P(b).x, y: P(b).y, free }); // 每个口能走出去的方向（拼接时别让别的块挡住，见 portRays）
    if (isIn) (entries.get(b.parameters.iconId) ?? entries.set(b.parameters.iconId, []).get(b.parameters.iconId)).push({ x: P(b).x, y: P(b).y, left: P(b).x - x0 <= x1 - P(b).x });
  }
  out.entries = entries;
  out.rays = rays;
  return out;
}
const cellOf = (b) => {
  const o = b.localOffset[0];
  return { x: Math.round(o.x), y: Math.round(o.y), z: Math.round(o.z) };
};
/** 只查出入口接不接得出去（考卷外壳拿它量任何一份代码出的蓝图，见 unreachablePorts） */
export function blockedPorts(str) {
  return [...unreachablePorts(fromStr(str.trim()).buildings, cellOf)]; // 只要接不出去的口（不带入口表）
}
/** 每个对外的口（同 unreachablePorts）在这张图里往哪几个方向能沿地面直线走出去：[{ x, y, free: [[dx, dy], …] }]（emit/stitch.js 拼接时用） */
export function portRays(str) {
  return unreachablePorts(fromStr(str.trim()).buildings, cellOf).rays;
}

/**
 * 分拣器有多歪（游戏代码 + 实测，docs/game-rules.md 第 38 条）：游戏查连线和两头朝向的夹角。
 * 高差：贴图时工厂、箱子那头吸到槽位上（槽位离中心的距离按米固定），带子那头留在蓝图写的格子上，高差就是蓝图里两头写的 z 之差。
 * 横里：带子写的朝向和分拣器大致垂直时，带子那头跟着槽位一起横移，不歪；拐弯、到头那格的带子朝向常和分拣器一顺，不跟，就差出 slotSlip 那么多
 * （用户 2026/12/24 实测：跨线大图线北两根红，算出来正好是那两根，25.1°、24.1°）。
 * 工厂那头：熔炉、制造台写在工厂边上（规划器的写法，离中心 1 格）时，化工厂上边写 2 格的，换成槽位真实的深度（slotDepth），别的按写的位置。
 * 东西向的格子各纬度不一样宽，槽位的米数不变：东西向的分拣器格子越窄越短越斜；南北向的格子越宽横里错得越多。
 * [lo, hi] 是东西向最窄、最宽的格宽。返回 { dz 高差（层）, equator 赤道上的度数, narrow 东西向取最窄的格时的度数（整张可能转 90° 贴，南北向的也按最窄算）,
 * worst 照现在的朝向贴、格宽在 lo～hi 里最大的度数 }；两头都是带子、认不出工厂那头、又平又不歪的返回 null
 */
function sorterTilt(s, B, lo = NARROW_EW, hi = 1) {
  const [p0, p1] = s.localOffset;
  const a = B[s.inputObjIdx];
  const b = B[s.outputObjIdx];
  const fa = a && !isBelt(a.itemId);
  const fb = b && !isBelt(b.itemId);
  if (fa === fb) return null;
  const [f, belt] = fa ? [a, b] : [b, a];
  if (!f || !belt) return null;
  const dz = p1.z - p0.z;
  const [pf, pb] = fa ? [p0, p1] : [p1, p0];
  const c = f.localOffset[0];
  // 沿分拣器那条轴：工厂中心到带子那头、到工厂那头各多少格
  const [ax, cross] = Math.abs(pb.x - pf.x) >= Math.abs(pb.y - pf.y) ? ['x', 'y'] : ['y', 'x'];
  const yaw = ((belt.yaw?.[0] ?? 0) * Math.PI) / 180;
  const follows = Math.abs(ax === 'x' ? Math.sin(yaw) : Math.cos(yaw)) < 0.5;
  if (follows && Math.abs(dz) < 0.01) return null;
  const reach = Math.abs(pb[ax] - c[ax]);
  const depth = slotDepth(f.itemId, Math.abs(pf[ax] - c[ax]));
  // along、side：顺着、横着分拣器的格宽各是赤道的几倍
  const deg = (along, side) => armSkew((reach * along - depth) * CELL_M, Math.abs(dz) * LEVEL_M, follows ? null : slotSlip(pf[cross] - c[cross], side));
  return { dz, equator: deg(1, 1), narrow: deg(lo, 1), worst: ax === 'x' ? deg(lo, 1) : Math.max(deg(1, lo), deg(1, hi)) };
}

/**
 * 分拣器两头跨几格（游戏 BuildTool_BlueprintPaste 分拣器那段、PlanetGrid.CalcSegmentsAcross，game-rules 第 64 条）：工厂、仓那头贴图时吸到槽位上，
 * 槽位离中心的米数固定；带子那头留在格子上；跨的格数按当地格宽算（东西向是格宽 ew 倍，南北向不变），高差按每 0.2 m 一格并进去。
 * 一头接带子时不到 0.88 格、两头都接带子不到 0.8、两头都接建筑不到 1.451 报「太近」，所以东西向的短分拣器离赤道越远越容易「太近」。
 * slotAt(建筑, 槽号) 给槽位相对建筑中心的 [dx, dy]（转过朝向的；不知道给 null）。
 * 返回 { equator, narrow（东西向格宽取 ew 时）, min（门槛）}；不是顺着一条轴的返回 null
 */
function sorterSpan(s, B, ew = NARROW_EW, slotAt = () => null) {
  const [p0, p1] = s.localOffset;
  const ends = [
    [p0, B[s.inputObjIdx]],
    [p1, B[s.outputObjIdx]],
  ];
  const ax = Math.abs(p1.x - p0.x) >= Math.abs(p1.y - p0.y) ? 'x' : 'y';
  if (Math.abs(ax === 'x' ? p1.y - p0.y : p1.x - p0.x) > 0.5) return null;
  // 每头沿轴的位置写成「格 × 格宽 + 米」：带子那头 g 格、0 米；工厂那头工厂中心 g 格、加槽位离中心的米数（三列工厂侧面写在 1 格，真实是 SLOT_DEPTH）
  const at = ends.map(([q, o], i) => {
    if (!o || isBelt(o.itemId)) return { belt: true, g: q[ax], m: 0 };
    const c = o.localOffset[0][ax];
    // 工厂那头贴图时吸到槽位：知道槽位的按槽位（无带流里写的位置和槽位对不上），不知道的按写的
    const off = slotAt(o, i === 0 ? s.inputFromSlot : s.outputToSlot);
    let d = off ? off[ax === 'x' ? 0 : 1] : q[ax] - c;
    if (SLOT_DEPTH[o.itemId] != null && Math.abs(Math.abs(d) - 1) < 0.02) d = Math.sign(d) * SLOT_DEPTH[o.itemId];
    return { belt: false, g: c, m: d * CELL_M };
  });
  const min = at[0].belt && at[1].belt ? 0.8 : !at[0].belt && !at[1].belt ? 1.451 : 0.88;
  const rise = (Math.abs(p1.z - p0.z) * LEVEL_M) / 0.2;
  const across = (k) => {
    const w = CELL_M * (ax === 'x' ? k : 1);
    const len = Math.abs((at[1].g - at[0].g) * w + at[1].m - at[0].m) / w;
    return Math.hypot(len, rise);
  };
  return { equator: across(1), narrow: across(ew), min };
}

/**
 * 多区域蓝图（跨线蓝图）按区查：每个区拆成一张单区蓝图（区里的坐标本来就从区的左下角算），各按那个区的纬度带查（zones[i]，同 checkBlueprint 的 opt.zone，
 * 可以是 latZone 的 key 或 crossBands 给的一条带），错和提醒前面写是哪个区。连到别的区的建筑记一条错（跨线的无带蓝图两边各是一条完整的线，不该有）。
 * opt.missingWarpers 多区时按区各给一个数组。recheck 记录由整图复核的跨区引用、供电范围错误的下标，原错误完整保留。
 * 规划器按这里的错误选轮，网页也用这个结果。过线带供不供得上不在这里查：规划器拼好以后另查一次 crossFlow（plan/crossplan.js 的 assess），命令行在 checkTwoAreas 里查。
 */
export function checkAreas(str, zones, opt = {}) {
  const bp = opened(str);
  if (bp.areas.length < 2) return checkBlueprint(str, { ...opt, zone: zones?.[0] });
  const errors = [];
  const warnings = [];
  const stats = [];
  const recheck = { links: [], power: [] };
  bp.areas.forEach((area, a) => {
    const mine = bp.buildings.filter((b) => (b.areaIndex ?? 0) === a);
    const at = new Map(mine.map((b, i) => [b.index, i]));
    let cross = 0;
    const buildings = mine.map((b, i) => {
      const c = structuredClone(b);
      c.index = i;
      c.areaIndex = 0;
      for (const k of ['inputObjIdx', 'outputObjIdx'])
        if (c[k] >= 0) {
          if (!at.has(c[k])) cross++;
          c[k] = at.get(c[k]) ?? -1;
        }
      return c;
    });
    const one = { ...bp, areas: [{ ...area, index: 0, parentIndex: -1, anchorLocalOffset: { x: 0, y: 0 } }], dragBoxSize: { ...area.size }, primaryAreaIdx: 0, cursorTargetArea: 0, buildings };
    const zone = zones?.[a];
    const name = typeof zone === 'object' ? zone.name : `第 ${a + 1} 区`;
    const power = [];
    const c = checkBlueprint(reread(one), { ...opt, zone, missingWarpers: opt.missingWarpers?.[a] }, power);
    if (cross) {
      recheck.links.push(errors.length);
      errors.push(`${name}：${cross} 个建筑连到别的区`);
    }
    for (const i of power) recheck.power.push(errors.length + i);
    errors.push(...c.errors.map((e) => `${name}：${e}`));
    warnings.push(...c.warnings.map((w) => `${name}：${w}`));
    stats.push(c.stats);
  });
  return { ok: errors.length === 0, errors, warnings, stats: { areas: stats }, recheck };
}

/**
 * 跨线蓝图里过线的带子通不通（只看蓝图记录）：每一根过了线的带子（相邻两节不在一个区）从头走到尾，头所在的区里要有分拣器从工厂往这根带上放料，
 * 尾所在的区里要有分拣器从这根带上取料进工厂，头尾不在一个区。一根带过几次线只记一条。
 * 带子中间串着自动集装机的照样往下走，不当成到头。
 * 带子接到四向分流器时顺着它走（plan/crossline.js 的分流、合流）：分出去的每一根尾上要有分拣器取料，并进来的每一根头上要有分拣器放料。
 * 返回 [{ items 放上带的物品（出料分拣器的过滤）, from 头所在的区, to 尾所在的区, crossings 过了几次线, belts 节数, ok, why }]
 */
export function crossChains(str) {
  const B = opened(str).buildings;
  const area = (b) => b.areaIndex ?? 0;
  const belt = (i) => i >= 0 && isBelt(B[i]?.itemId);
  const fan = (i) => i >= 0 && B[i]?.itemId === SPLITTER;
  const add = (m, k, v) => (m.get(k) ?? m.set(k, []).get(k)).push(v);
  const into = new Map(); // 带子 → 接进它的带子
  const fanIn = new Map(); // 分流器 → 送进它的带子
  const fanOut = new Map(); // 分流器 → 从它出来的带子
  for (const b of B) {
    if (!isBelt(b.itemId)) continue;
    if (belt(b.outputObjIdx)) add(into, b.outputObjIdx, b.index);
    if (fan(b.outputObjIdx)) add(fanIn, b.outputObjIdx, b.index);
    if (fan(b.inputObjIdx)) add(fanOut, b.inputObjIdx, b.index);
  }
  // 自动集装机串在带子中间（带子 → 集装机 → 带子），不是带子的头尾：送进去的那节直接接着出来的那节。
  // 只认 1 号口进、0 号口出、各一根、都在同一个区的（game-rules 第 14 条）；接错口的走到这里就断
  const pileIn = new Map(); // 集装机 → 送进它 1 号口的带子
  const pileOut = new Map(); // 集装机 → 从它 0 号口出来的带子
  for (const b of B) {
    if (!isBelt(b.itemId)) continue;
    if (B[b.outputObjIdx]?.itemId === PILER) add(pileIn, b.outputObjIdx, b.outputToSlot === 1 ? b.index : -1);
    if (B[b.inputObjIdx]?.itemId === PILER) add(pileOut, b.inputObjIdx, b.inputFromSlot === 0 ? b.index : -1);
  }
  const piled = new Map(); // 送进集装机的带子 → 从它出来的带子
  for (const [p, [i, ...more]] of pileIn) {
    const [o, ...rest] = pileOut.get(p) ?? [-1];
    if (more.length || rest.length || i < 0 || o < 0 || area(B[i]) !== area(B[p]) || area(B[o]) !== area(B[p])) continue;
    piled.set(i, o);
    add(into, o, i);
  }
  /** 往下游接着的带子（送进分流器的：从它出来的那几根） */
  const next = (b) => (piled.has(b.index) ? [piled.get(b.index)] : belt(b.outputObjIdx) ? [b.outputObjIdx] : fan(b.outputObjIdx) ? (fanOut.get(b.outputObjIdx) ?? []) : []);
  const putOn = new Map(); // 带子 → 从工厂往它上面放料的分拣器
  const takeOff = new Map(); // 带子 → 从它上面取料进工厂的分拣器
  for (const s of B) {
    if (!isSorter(s.itemId)) continue;
    if (belt(s.outputObjIdx) && BODY[B[s.inputObjIdx]?.itemId]) add(putOn, s.outputObjIdx, s);
    if (belt(s.inputObjIdx) && BODY[B[s.outputObjIdx]?.itemId]) add(takeOff, s.inputObjIdx, s);
  }
  const seen = new Set();
  const out = [];
  for (const b of B) {
    if (!isBelt(b.itemId) || !belt(b.outputObjIdx) || area(B[b.outputObjIdx]) === area(b) || seen.has(b.index)) continue;
    // 往上游走到头（接进来的不止一根时停在这里；从分流器出来的顺着送进它的每一根往上走），往下游走到尾（送进分流器的顺着出来的每一根往下走）
    const comp = new Set();
    const heads = [];
    const tails = [];
    const up = [b.index];
    while (up.length) {
      const i = up.pop();
      if (comp.has(i)) continue;
      comp.add(i);
      const from = fan(B[i].inputObjIdx) ? (fanIn.get(B[i].inputObjIdx) ?? []) : (into.get(i) ?? []);
      if (fan(B[i].inputObjIdx) ? from.length : from.length === 1) up.push(...from);
      else heads.push(i);
    }
    const down = [...next(b)];
    while (down.length) {
      const i = down.pop();
      if (comp.has(i)) continue;
      comp.add(i);
      const n = next(B[i]);
      if (n.length) down.push(...n);
      else tails.push(i);
    }
    // 环没有头，照样要报不通，不能读空的 heads[0]。
    if (!heads.length) heads.push(b.index);
    if (!tails.length) tails.push(b.index);
    for (const i of comp) seen.add(i);
    let crossings = 0;
    for (const i of comp) for (const j of next(B[i])) if (comp.has(j) && area(B[j]) !== area(B[i])) crossings++;
    heads.sort((x, y) => x - y);
    tails.sort((x, y) => x - y);
    const from = area(B[heads[0]]);
    const to = area(B[tails[0]]);
    const items = new Set();
    let put = 0;
    let take = 0;
    for (const i of comp) {
      if (area(B[i]) === from) for (const s of putOn.get(i) ?? []) {
        put++;
        if (s.filterId) items.add(s.filterId);
      }
      if (area(B[i]) === to) take += (takeOff.get(i) ?? []).length;
    }
    // 分出去的每一根（尾往上走到分流器为止）都要有取料的，并进来的每一根（头往下走到分流器为止）都要有放料的
    const branch = (i, step) => {
      const cells = [];
      for (let cur = i; cur != null && !cells.includes(cur); ) {
        cells.push(cur);
        const n = step(cur);
        cur = n.length === 1 && comp.has(n[0]) ? n[0] : null;
      }
      return cells;
    };
    const upOne = (i) => (fan(B[i].inputObjIdx) ? [] : (into.get(i) ?? []));
    const downOne = (i) => (fan(B[i].outputObjIdx) ? [] : next(B[i]));
    const dryTail = tails.length > 1 && tails.some((t) => !branch(t, upOne).some((i) => (takeOff.get(i) ?? []).length));
    const dryHead = heads.length > 1 && heads.some((h) => !branch(h, downOne).some((i) => (putOn.get(i) ?? []).length));
    const ends = new Set([...heads.map((i) => area(B[i]))]).size > 1 || new Set([...tails.map((i) => area(B[i]))]).size > 1;
    const why = ends
      ? '分流器分出去的几根（或并进来的几根）不在同一个区'
      : from === to
        ? '头尾在同一个区'
        : !put
          ? `头所在的第 ${from + 1} 区没有分拣器从工厂往这根带上放料`
          : !take
            ? `尾所在的第 ${to + 1} 区没有分拣器从这根带上取料`
            : dryTail
              ? `分流器分出去的 ${tails.length} 根里有一根尾上没有分拣器取料`
              : dryHead
                ? `并进分流器的 ${heads.length} 根里有一根头上没有分拣器放料`
                : null;
    out.push({ items: [...items], from, to, crossings, belts: comp.size, ok: !why, why });
  }
  return out;
}

/**
 * 对整张跨线图复核。纬度取自两区各自的周长，线南顶在线上、线北从线起排（同 crossplan 的 areaCheck）。
 * 两区每一行的纬度是定的，同 crossplan 用的 lineZone 带 exact：碰撞按各行真实的位置查（emit/latitude.js 的 placedClashes）
 */
export function checkTwoAreas(str, opt = {}) {
  const bp = fromStr(str.trim());
  if (bp.areas.length !== 2) throw new Error('checkTwoAreas 只查两区蓝图');
  const [s, n] = bp.areas;
  const pair = LAT_ZONE_KEYS.slice(1).map((k, i) => crossBands([LAT_ZONE_KEYS[i], k]))
    .find((p) => p.south.cells === s.areaSegments * 5 && p.north.cells === n.areaSegments * 5);
  const zones = pair && [pair.south, pair.north].map((zone, i) => {
    const rows = bp.areas[i].size.y;
    const [b] = zone.bands;
    return { ...zone, exact: i ? 'north' : 'south', bands: [i ? { ...b, hi: b.lo + rows - 1 } : { ...b, lo: b.hi - rows + 1 }] };
  });
  const c = checkAreas(str, zones, opt);
  const flow = flowOf(bp);
  const warnings = [...c.warnings, ...flow.warnings];
  const { areas } = c.stats;
  const sum = (key) => areas.reduce((v, a) => v + a[key], 0);
  const stats = { areas, width: bp.dragBoxSize.x, height: bp.dragBoxSize.y, buildings: bp.buildings.length, factories: sum('factories'), belts: sum('belts'), sorters: sum('sorters') };
  if (!pair) return { ...c, ok: false, stats, flow, warnings, errors: ['认不出两区相邻的纬度带，未查接缝和球面供电', ...c.errors, ...flow.errors] };

  const { links, power: flat } = c.recheck;
  const joint = new Set([...links, ...flat]);
  const errors = c.errors.filter((_, i) => !joint.has(i));
  errors.push(...flow.errors);
  // 拆开后每根过线带都会记「连到别的区」。只接受确实接到对区带子的输出，非带子和悬空引用仍报。
  for (const b of bp.buildings) for (const k of ['inputObjIdx', 'outputObjIdx']) {
    const j = b[k];
    const t = bp.buildings[j];
    if (j < 0 || (t && t.areaIndex === b.areaIndex)) continue;
    if (!(k === 'outputObjIdx' && isBelt(b.itemId) && isBelt(t?.itemId))) errors.push(`建筑 ${b.index} 连到别的区或不存在的建筑 ${j}`);
  }
  // 分区按最宽格近似、看不到对区的电。保留分区提示，缺电清单用整张图上实际的球面距离。
  const power = crossPower(str);
  if (flat.length) warnings.push(`单独按区估算有 ${flat.length} 处超出供电范围，整图按球面距离复核有 ${power.uncovered.length} 处`);
  for (const u of power.uncovered) {
    const why = u.m == null ? '没有供电设施' : `距设施 ${u.node} 有 ${u.m.toFixed(2)} m，覆盖半径 ${u.cover} m`;
    errors.push(`第 ${u.area + 1} 区${name(u.itemId)} ${u.index} 不在供电范围内（${why}）`);
  }
  if (power.nets > 1) warnings.push(`两区供电设施分成 ${power.nets} 张网`);
  const seam = crossSeam(str);
  errors.push(...seam.problems.map((p) => p.why));
  const chains = crossChains(str);
  for (const [i, ch] of chains.entries()) if (!ch.ok) errors.push(`跨线带 ${i + 1} 不通：${ch.why}`);
  return { ok: !errors.length, errors, warnings, stats, chains, flow, seam, power, areaChecks: c };
}

/**
 * 全球里一块地方的大图（emit/pack/whole.js）整张查：一条纬度带一个区，每个区写满整条带的行数，占满一圈，所以每座建筑在哪儿是定的。
 * zones 从南到北每个区的那条带（同 checkBlueprint 的 zone，bands[0] 是 LAT_BANDS 里的一条）。查这几样：
 *   每个区按区查（checkAreas），碰撞按各行真实的位置；几个区的，供电改按整张图的球面距离算；
 *   挨着的两个区之间，同 crossSeam；
 *   一圈首尾碰头的地方：转半圈，接头到了中间，两边各 WRAP_NEAR 格以内的再查一遍撞不撞；站和供电设施离得够不够是整张按球面查的，接头也在里面；
 *   和别的块的分界（PLOT_LINES）：站的中心离分界至少 STATION_BACK 那么多行，别的建筑不伸过去。
 * 返回 { ok, errors, warnings, power（同 crossPower）}
 */
export function checkWhole(str, zones, opt = {}) {
  const bp = opened(str), A = bp.areas, errors = [];
  const lanes = zones.map((z) => z.bands[0]), los = lanes.map((b) => b.lo);
  A.forEach((a, k) => {
    const b = lanes[k], up = k ? A[k - 1].size.y : 0;
    if (!b || a.areaSegments * 5 !== b.cells || a.size.y !== b.hi - b.lo + 1 || a.size.x > b.cells || a.parentIndex !== k - 1 || a.tropicAnchor || a.anchorLocalOffset.x || a.anchorLocalOffset.y !== up) errors.push(`第 ${k + 1} 区的格数、行数或位置不对`);
  });
  if (A.length !== zones.length || errors.length) return { ok: false, errors: errors.length ? errors : [`要 ${zones.length} 个区，图里 ${A.length} 个`], warnings: [], power: { uncovered: [], nets: 0 } };

  const many = A.length > 1;
  const c = many ? checkAreas(bp, zones, opt) : checkBlueprint(bp, { ...opt, zone: zones[0], missingWarpers: opt.missingWarpers?.[0] });
  const flat = new Set(c.recheck?.power);
  errors.push(...c.errors.filter((_, i) => !flat.has(i)));
  const power = crossPower(bp, { los });
  if (many) for (const u of power.uncovered) errors.push(`第 ${u.area + 1} 区${name(u.itemId)} ${u.index} 不在供电范围内${u.m == null ? '' : `（距设施 ${u.node} 有 ${u.m.toFixed(2)} m，覆盖半径 ${u.cover} m）`}`);

  /** 转半圈：首尾到了中间。只留接头两边的 */
  const mid = (b) => lanes[b.areaIndex].cells / 2;
  const turned = bp.buildings.map((b) => ({ ...b, localOffset: b.localOffset.map((o) => ({ ...o, x: (o.x + mid(b)) % (2 * mid(b)) })) })).filter((b) => Math.abs(b.localOffset[0].x - mid(b)) < WRAP_NEAR);
  const half = areasOf({ ...bp, buildings: turned }, 0, A.length - 1);
  for (const [turn, one] of [bp, half].entries()) {
    const where = turn ? '首尾碰头：' : '';
    for (let k = 1; k < A.length; k++) for (const p of seamCheck(areasOf(one, k - 1, k), lanes[k].lo - 1).problems) errors.push(where + p.why);
    if (!turn) continue;
    A.forEach((_, k) => {
      const c = lanes[k].cells, left = (b) => b.localOffset[0].x < c / 2;
      for (const { a, b } of placedClashes(areasOf(one, k, k).buildings, { lo: los[k], cells: c }, ROW_PAD_M)) if (left(a) !== left(b)) errors.push(`${where}第 ${k + 1} 区${name(a.itemId)}（${a.localOffset[0].x - c / 2},${a.localOffset[0].y}）和${name(b.itemId)}（${b.localOffset[0].x - c / 2},${b.localOffset[0].y}）会撞`);
    });
  }
  // 站、供电设施离得够不够：整张按球面上的直线距离，首尾自然连着
  const { at } = crossGeo(bp, { los }, 'checkWhole');
  const apart = (ids, needOf) => {
    const list = bp.buildings.filter((b) => ids(b.itemId)).map((b) => ({ b, p: at(b) }));
    list.forEach((s, i) => {
      for (let j = i + 1; j < list.length; j++) {
        const t = list[j], need = needOf(s.b, t.b), d = dist3(s.p, t.p);
        if (d < need) errors.push(`${name(s.b.itemId)} ${s.b.index} 和${name(t.b.itemId)} ${t.b.index} 只隔 ${d.toFixed(2)} m（要 ≥ ${need} m）`);
      }
    });
  };
  apart(isStation, (s, t) => (s.itemId === 2103 && t.itemId === 2103 ? STATION_PLS_M : STATION_M));
  apart((id) => POWER_IDS.has(id), () => POWER_NODE_M);

  const [first, last] = [lanes[0], lanes.at(-1)], back = first.lo <= PLOT_LINES[1] ? STATION_BACK.equator : STATION_BACK.high;
  for (const b of bp.buildings) {
    const { y } = b.localOffset[0];
    const boxes = solidOf(b)?.boxes ?? [{ y0: 0, y1: 0 }];
    const south = b.areaIndex === 0 && PLOT_LINES.includes(first.lo - 1), north = b.areaIndex === A.length - 1 && PLOT_LINES.includes(last.hi);
    const near = Math.min(south ? y + 1 : Infinity, north ? last.hi - last.lo + 1 - y : Infinity);
    if (isStation(b.itemId) && near < back - 1e-6) errors.push(`${name(b.itemId)} ${b.index} 离分界只有 ${near} 行（要 ${back} 行）`);
    if ((south && y + Math.min(...boxes.map((x) => x.y0)) < -0.5 - 1e-3) || (north && y + Math.max(...boxes.map((x) => x.y1)) > last.hi - last.lo + 0.5 + 1e-3)) errors.push(`${name(b.itemId)} ${b.index} 伸过了分界`);
  }
  return { ok: !errors.length, errors, warnings: c.warnings, power };
}
const WRAP_NEAR = 40;
/** 几个区的图里拿出第 from～to 区，编号从头排（查的几样都拿编号当下标用）。两个区的就是一张跨线图 */
function areasOf(bp, from, to) {
  const mine = bp.buildings.filter((b) => b.areaIndex >= from && b.areaIndex <= to), at = new Map(mine.map((b, i) => [b.index, i]));
  const buildings = mine.map((b, index) => ({ ...b, index, areaIndex: b.areaIndex - from, inputObjIdx: at.get(b.inputObjIdx) ?? -1, outputObjIdx: at.get(b.outputObjIdx) ?? -1 }));
  return { areas: bp.areas.slice(from, to + 1).map((a, i) => ({ ...a, index: i, parentIndex: i - 1 })), buildings };
}

// 按游戏的连接记录建有向图。集装机、分流器的出口写在下一节带子的 inputObjIdx 上。
// 用建筑编号，不用坐标拼带子（两区各有自己的坐标原点）。
function beltGraph(B) {
  const nodes = new Map();
  const inputs = new Map();
  for (const b of B) if (isBelt(b.itemId) || b.itemId === PILER || b.itemId === SPLITTER) {
    nodes.set(b.index, { b, prev: [], next: [], put: [], take: [] });
  }
  const link = (a, b) => {
    if (a && b) {
      a.next.push(b);
      b.prev.push(a);
    }
  };
  for (const n of nodes.values()) {
    if (!isBelt(n.b.itemId)) continue;
    link(n, nodes.get(n.b.outputObjIdx));
    const from = nodes.get(n.b.inputObjIdx);
    if (from && !isBelt(from.b.itemId)) link(from, n);
    if (!from && n.b.inputObjIdx >= 0) n.external = true;
  }
  for (const s of B) {
    if (!isSorter(s.itemId)) continue;
    const n = nodes.get(s.inputObjIdx);
    const dst = nodes.get(s.outputObjIdx);
    if (dst) {
      if (BODY[B[s.inputObjIdx]?.itemId]) dst.put.push(s);
      else if (isRestack(s, B)) n.restack ||= s.itemId === 2014;
      else dst.external = true;
    }
    if (n && BODY[B[s.outputObjIdx]?.itemId]) {
      n.take.push(s);
      if (!inputs.has(s.outputObjIdx)) inputs.set(s.outputObjIdx, []);
      inputs.get(s.outputObjIdx).push(n);
    }
  }
  return { nodes, inputs };
}

// 只算经过喷涂机以后才取走的料。分流和集装不改变喷涂等级，工厂重新放料后不带增产。
function sprayAt(B, nodes) {
  const key = (b, dx = 0, dy = 0, dz = 0) => {
    const { x, y, z } = cellOf(b);
    return [b.areaIndex, x + dx, y + dy, z + dz].join(',');
  };
  const cells = new Map();
  for (const n of nodes.values()) if (isBelt(n.b.itemId) && Math.abs(Z(n.b) - Math.round(Z(n.b))) < 0.05) cells.set(key(n.b), n);
  for (const c of B) if (c.itemId === COATER) {
    const [dx, dy] = COATER_BEHIND[(Math.round(c.yaw[0] / 90) * 90 % 360 + 360) % 360];
    const base = cells.get(key(c));
    let feed = cells.get(key(c, dx, dy, 1));
    const seen = new Set();
    while (feed && feed.prev.length === 1 && !seen.has(feed)) {
      seen.add(feed);
      feed = feed.prev[0];
    }
    if (!base || !feed) continue;
    const head = feed.b;
    const st = B[head.inputObjIdx]?.parameters;
    const slot = st?.slots?.[head.inputFromSlot];
    const item = st?.storage?.[slot?.storageIdx - 1]?.itemId ?? head.parameters?.iconId;
    if (SPRAYS.has(item)) base.spray = item - 1140;
  }
  // 长带子用显式栈，避免递归深度随带长增加。
  return (start) => {
    const stack = [start];
    const seen = new Set();
    let level = 3;
    while (stack.length) {
      const n = stack.pop();
      if (seen.has(n)) continue;
      seen.add(n);
      if (n.spray) level = Math.min(level, n.spray);
      else if (n.put.length || !n.prev.length) return 0;
      else stack.push(...n.prev);
    }
    return level;
  };
}

// 凑整多放的机器不一定满转。只从最终交货带读目标（同一成品分几条带出的，各口标自己的量，加起来），
// 5.0.2 以前出的图各口都标总量，加起来会多算，只是往严里查（开工比例最多算到满速）。
// 从配方反推各组的开工比例。没有交货标记的末道按满速算。绝不拿过线口标的数当作供需。
function machineRates(bp, graph, rounding) {
  const B = bp.buildings;
  const levelOf = sprayAt(B, graph.nodes);
  const machines = new Map(), groups = new Map(), consumers = new Map(), goals = new Map();
  for (const { b, next } of graph.nodes.values()) {
    const p = b.parameters;
    // 图标可不填。进站的成品带末节才是交货口，不能把接入另一区的带头标签当作成品。
    const outlet = isStation(B[b.outputObjIdx]?.itemId) || (b.outputObjIdx < 0 && bp.header.icons.includes(p?.iconId));
    if (!next.length && p?.count > 0 && outlet) {
      goals.set(p.iconId, (goals.get(p.iconId) ?? 0) + Math.max(0, p.count - rounding));
    }
  }
  for (const b of B) {
    const r = RECIPES.get(b.recipeId);
    if (!r || !BODY[b.itemId]) continue;
    let base = b;
    for (let k = 0; k < 64 && isLab(base.itemId) && isLab(B[base.inputObjIdx]?.itemId); k++) base = B[base.inputObjIdx];
    const feeds = graph.inputs.get(base.index);
    const eff = feeds?.length && SPRAY_LEVELS[Math.min(...feeds.map(levelOf))];
    const extra = eff && (r.proliferator & 2) && (!(r.proliferator & 1) || b.parameters?.acceleratorMode !== 1);
    const speed = eff && !extra && (r.proliferator & 1) ? 1 + eff.speed : 1;
    const cycles = 60 * ITEMS.get(b.itemId).speed * speed / r.time;
    if (!groups.has(r.id)) {
      const g = { r, cycles: 0, produced: 0 };
      groups.set(r.id, g);
      for (const x of r.inputs) {
        if (!consumers.has(x.id)) consumers.set(x.id, []);
        consumers.get(x.id).push({ g, count: x.count });
      }
    }
    const g = groups.get(r.id);
    if (!machines.has(base.index)) machines.set(base.index, { g, cycles: 0, produced: 0 });
    for (const m of [g, machines.get(base.index)]) {
      m.cycles += cycles;
      m.produced += cycles * (extra ? 1 + eff.extra : 1);
    }
  }
  // 一道配方可能同时出几种料，按要开得最多的那一种。上下游都取蓝图里实际摆出的机器。
  const load = (g) => {
    if (g.load != null) return g.load;
    g.load = 1; // 自循环时以满速为界
    let ratio = 0, used = false;
    for (const o of g.r.outputs) {
      const uses = consumers.get(o.id) ?? [];
      if (!uses.length && !goals.has(o.id)) continue;
      used = true;
      let need = goals.get(o.id) ?? 0;
      for (const x of uses) need += x.count * x.g.cycles * load(x.g);
      ratio = Math.max(ratio, need / (g.produced * o.count));
    }
    return g.load = used ? Math.min(1, ratio) : 1;
  };
  for (const g of groups.values()) load(g);
  return machines;
}

/**
 * 只看蓝图的跨线带流量。独立的带不能互补。按实际取放顺序，先扣线前自用，分流后每支分别核算。
 * 叠层科技没写进蓝图，按能达到的上限查（game-rules 第 2、36、45 条），上限仍不够才报运力不足。
 */
export function crossFlow(str) {
  return flowOf(opened(str));
}

function flowOf(bp) {
  const { lanes, warnings } = traceFlow(bp, 0);
  const errors = [];
  // 出图时成品标签取整（例如 2.5 写成 3）。标称量不够时再验取整下界，只有下界够的列为待核实。
  let lower;
  for (const lane of lanes) {
    if (lane.ok) continue;
    const { index, itemId, delivered, need, limit } = lane;
    const msg = `跨线带 ${index}→${bp.buildings[index].outputObjIdx}（${name(itemId)}）供料不足：每分钟能送 ${+delivered.toFixed(3)}，需要 ${+need.toFixed(3)}${limit ? `，带子 ${limit.index} 运力上限 ${limit.cap}` : ''}`;
    lower ??= new Map(traceFlow(bp, 0.5).lanes.map((l) => [l.index, l]));
    if (lower.get(index)?.ok) {
      lane.ok = null;
      warnings.push(`${msg}（按成品标签取整下界则够，请核实目标产量）`);
    } else errors.push(lane.why = msg);
  }
  return { ok: !errors.length, lanes, errors, warnings };
}

// 从工厂一次拿一个，从带上拿一叠。集装改良等级未知，按满级双向、任意长度算（第 3、45 条）。
function armRate(s, stack) {
  if (s.itemId === 2014) return 7200;
  const speed = SORTER_SPEED[s.itemId];
  return (speed[s.parameters?.length] ?? speed[1]) * stack;
}

function traceFlow(bp, rounding) {
  const B = bp.buildings;
  const graph = beltGraph(B);
  const lanes = [], warnings = [];
  const seen = new Set();
  let machines;
  for (const root of graph.nodes.values()) {
    const b = root.b, t = B[b.outputObjIdx];
    if (!isBelt(b.itemId) || !isBelt(t?.itemId) || b.areaIndex === t.areaIndex || seen.has(root)) continue;
    const comp = new Set([root]);
    for (const n of comp) {
      seen.add(n);
      for (const v of [...n.prev, ...n.next]) comp.add(v);
    }
    const puts = [...comp].flatMap((n) => n.put);
    if (!puts.length || ![...comp].some((n) => n.take.length)) continue; // 无取放点由 crossChains 报
    machines ??= machineRates(bp, graph, rounding);
    const ids = new Set(puts.flatMap((s) => s.filterId ? [s.filterId] : RECIPES.get(B[s.inputObjIdx].recipeId)?.outputs.map((x) => x.id) ?? []));
    const [id] = ids;
    const who = `跨线带 ${b.index}→${t.index}`;
    if (ids.size !== 1) {
      warnings.push(`${who} 物品不唯一，无法核算供需`);
      continue;
    }
    // 同台并联的分拣器运力相加，机器的产能和需求只算一次。
    const given = new Map(), taken = new Map();
    const order = [];
    let known = true, external = false;
    for (const n of comp) {
      // 还有站口、仓或别的带补货，单凭出厂臂算不出上限，取料也按可能叠满算。
      if (n.external) external = true;
      n.give = n.need = n.pickup = 0;
      n.pending = n.prev.length;
      if (!n.pending) order.push(n);
    }
    for (const n of order) {
      n.stack = n.restack || n.put.some((s) => s.itemId === 2014) ? 4 : 1;
      for (const p of n.prev) n.stack = Math.max(n.stack, p.stack);
      if (n.b.itemId === PILER) n.stack = Math.min(4, 2 * n.stack);
      for (const s of n.put) given.set(s.inputObjIdx, (given.get(s.inputObjIdx) ?? 0) + armRate(s, 1));
      for (const s of n.take) {
        const rate = s.filterId && s.filterId !== id ? 0 : armRate(s, external ? 4 : n.stack);
        taken.set(s.outputObjIdx, (taken.get(s.outputObjIdx) ?? 0) + rate);
      }
      for (const v of n.next) if (!--v.pending) order.push(v);
    }
    for (const n of comp) {
      for (const s of n.put) {
        const m = machines.get(s.inputObjIdx);
        const x = m?.g.r.outputs.find((o) => o.id === id);
        if (!x) known = false;
        else if (given.has(s.inputObjIdx)) n.give += Math.min(x.count * m.produced, external ? Infinity : given.get(s.inputObjIdx));
        given.delete(s.inputObjIdx);
      }
      for (const s of n.take) {
        const m = machines.get(s.outputObjIdx);
        const x = m?.g.r.inputs.find((o) => o.id === id);
        if (!x) known = false;
        else if (taken.has(s.outputObjIdx)) {
          const need = x.count * m.cycles * m.g.load;
          n.need += need;
          n.pickup += Math.min(need, taken.get(s.outputObjIdx));
          taken.delete(s.outputObjIdx);
        }
      }
    }
    if (!known || order.length !== comp.size) {
      warnings.push(`${who}（${name(id)}）配方不符或有环，无法核算供需`);
      continue;
    }
    // 从尾到头算各支需要的份额，再顺流算实际能送多少。多进一出时到汇合点才合计。
    for (let i = order.length - 1; i >= 0; i--) {
      const n = order[i];
      n.want = n.need + n.next.reduce((sum, v) => sum + Math.max(0, v.want - v.give), 0);
    }
    let need = 0, delivered = 0, limit = null;
    for (const n of order) {
      let flow = n.give;
      for (const p of n.prev) {
        flow += p.next.length === 1 ? p.out : Math.max(0, n.want - n.give) * Math.min(1, p.out / (p.want || 1));
      }
      if (isBelt(n.b.itemId)) {
        const cap = BELT_SPEED[n.b.itemId - 2000] * 60 * n.stack;
        if (cap < Math.min(flow, n.want) - 1e-6) limit = { index: n.b.index, cap };
        flow = Math.min(cap, flow);
      }
      n.out = Math.max(0, flow - n.need);
      if (n.b.areaIndex === t.areaIndex) {
        need += n.need;
        delivered += Math.min(n.pickup, flow);
      }
    }
    const ok = delivered + 1e-6 >= need;
    lanes.push({ index: b.index, itemId: id, need, delivered, limit, ok });
  }
  return { lanes, warnings };
}

const SPHERE_R = 200.2; // 底座离地 0.2 m 那层的半径（星球 200 m，game-rules 第 9、41 条）
const ROW_RAD = (2 * Math.PI) / 1000; // 一行 0.36°
const dist3 = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
/**
 * 两区的跨线蓝图（plan/crossline.js 的 assembleCross：第 0 区顶在分割线上、第 1 区底在线上，两区西边对齐）贴在线上时每座建筑在哪：
 * 区里 (x, y) 在纬度第 (线 − 第 0 区行数 + 1 + y) 行 / 第 (线 + 1 + y) 行（一行 0.36°；游戏把建筑落在 0.36° 的整数倍上，PlanetGrid.SnapTo，
 * 线南挨线那行正好在线上，同 gamedata.js 的 rowLat）、经度第 x 格（每个区一圈几格按区里记的 areaSegments × 5）。
 * line 同 crossPower；带 los 的（checkWhole）是每个区的第 0 行在从赤道数第几行，几个区都行。
 * 返回 { cells, row, Hs, ll(b) → { a 区, lat, lon（弧度）}, at(b) → 半径 SPHERE_R 的球面上的点 }
 */
function crossGeo(bp, line, who) {
  const A = bp.areas;
  if (!line?.los && A.length !== 2) throw new Error(`${who} 只查两区的跨线蓝图（这张 ${A.length} 区）`);
  const cells = A.map((a) => a.areaSegments * 5);
  const row = line?.los ? line.los[0] + A[0].size.y - 1 : line == null ? LAT_BANDS.find((b) => b.cells === cells[0])?.hi : typeof line === 'object' ? Math.round(line.lat / 0.36) : line;
  if (!(row > 0)) throw new Error(`${who}：不知道分割线在哪一行`);
  const Hs = A[0].size.y;
  const los = line?.los ?? [row - Hs + 1, row + 1];
  const R = SPHERE_R;
  // 每个区的起点在哪条经线上（一圈的几分之几）：子区 = 父区起点 + tropicAnchor 个父区格 − anchorLocalOffset.x 个子区格（game-rules 第 52 条；
  // 我们出的图两个都是 0，别人的图、另存过的图不一定）
  const west = A.map((a, k) => (cells[a.parentIndex] ? (a.tropicAnchor ?? 0) / cells[a.parentIndex] - (a.anchorLocalOffset?.x ?? 0) / cells[k] : 0));
  const ll = (b) => {
    const a = b.areaIndex ?? 0;
    const o = b.localOffset[0];
    // 经度：第 x 列就是这个区的起点往东 x 格（游戏 BlueprintUtils 贴图时也不加半格，game-rules 第 66 条；
    // 各区加半格的话两区的格宽不一样，线北整体会往东偏半格之差，46.8° 那条线约 0.18 m）。
    // 纬度：12/15 以前两区一起往南挪了半行（相对位置不变，但格子按半行南边的算宽了一点，挨着下限的两座站会多算出约 5 厘米）
    return { a, lat: (los[a] + o.y) * ROW_RAD, lon: west[a] * 2 * Math.PI + (o.x * 2 * Math.PI) / cells[a] };
  };
  const at = (b) => {
    const { lat, lon } = ll(b);
    return [R * Math.cos(lat) * Math.cos(lon), R * Math.cos(lat) * Math.sin(lon), R * Math.sin(lat)];
  };
  return { cells, row, Hs, ll, at };
}

/** 接缝检查的几种毛病（crossSeam 的 kind）怎么说 */
export const SEAM_KINDS = { station: '物流站离得太近', power: '供电设施离得太近', disc: '卫星配电站顶盘相碰', box: '建造盒相碰', belt: '带子碰到建筑', link: '过线的两节带子离得太远' };
/** 卫星配电站的顶盘：GAME_BOXES 的那一块（半宽，格）和离地高度（m） */
const DISC = { half: 2.746, z0: 6 };
/** 两座供电设施（电线杆）中心至少隔几米（游戏代码，game-rules 第 35 条） */
const POWER_NODE_M = 3.5;

/**
 * 跨线蓝图（两区，同 crossPower）两区之间的毛病：每个区按区查（checkAreas）只看自己那一区，挨着分割线的两边谁也不看谁。
 * 只报一座在第 0 区、一座在第 1 区的：
 *   station：两座物流站底座中心的三维直线距离（球面上，同 crossPower 的位置）有星际站的一对不到 29 m、两座行星内物流站不到 15 m（game-rules 第 10、41 条）；
 *   power：两座供电设施（电力感应塔、卫星配电站）中心不到 3.5 m（game-rules 第 35 条）；
 *   disc：两座卫星配电站离地 6~7 m 的顶盘（5.49 格见方）相碰：在两座中间那条纬度上按当地的格宽折成米，东西、南北都不到一个顶盘宽（game-rules 第 41 条）；
 *   box：别的建筑的建造盒相碰（GAME_BOXES，emit/latitude.js），belt：带子的碰撞球碰到另一区的建筑（建筑往前往后 3 节以内接着它的不算，喷涂机不查，同 latitudeClashes）。
 *   link：过线的带子相邻两节的直线距离超过 √5.3 m（游戏报「太远」，同一个区里的那条在 checkBlueprint）。
 * box、belt 按两座中间那条纬度的当地格宽把东西向折成赤道格（离得近的两座，球面当平面），不转朝向（两座东西隔十几格时当地的北偏一两度，不管）。
 * 返回 { ok, problems: [{ kind, why, a, b（建筑编号，a 在第 0 区）, items: [两座的物品编号], at: [[x, y], [x, y]]（各自区里的位置）, m?（离得几米）, need?（要几米）}], counts: { kind: 几条 } }
 */
export function crossSeam(str, line = null) {
  return seamCheck(opened(str), line);
}

/** 解出来的坐标、朝向：蓝图串里存单精度，解的时候留四位小数（vendor/codec/parser.js） */
const coded = (v) => +Math.fround(v).toFixed(4) || 0;
/**
 * 拼跨线图、一列列往东挪块的时候先问一句：两块本来就有的站、供电设施、建筑，线南挪 T 列、线北挪 Tn 列以后自己就撞不撞（同一套 seamCheck，
 * 坐标照编进蓝图串再解出来的取整）。撞的不用拼整张再查。带子不看（过线的带子要拼了才有）：说不撞的照样要拼、要查。
 * south、north 是两块的蓝图对象（emitBlueprint 出的）。返回 (T, Tn) => 不撞
 */
export function seamProbe(south, north, line) {
  const Hs = south.areas[0].size.y;
  const list = [];
  for (const [areaIndex, bp] of [south, north].entries())
    for (const b of bp.buildings) {
      if (isBelt(b.itemId) || !(isStation(b.itemId) || POWER_IDS.has(b.itemId) || nearSeam(areaIndex, b.localOffset[0].y, Hs))) continue;
      list.push({ b: { ...b, index: list.length, areaIndex, yaw: b.yaw.map(coded), localOffset: b.localOffset.map((p) => ({ x: p.x, y: coded(p.y), z: coded(p.z) })) }, x: b.localOffset[0].x });
    }
  const bp = { areas: [{ areaSegments: line.south.cells / 5, size: { y: Hs } }, { areaSegments: line.north.cells / 5, size: { y: north.areas[0].size.y } }], buildings: list.map((e) => e.b) };
  return (T, Tn) => {
    for (const { b, x } of list) b.localOffset[0].x = coded(x + (b.areaIndex ? Tn : T));
    return seamCheck(bp, line, true).ok;
  };
}
/** 别的建造盒、带子只看挨着线的这几行（两座离得再远也碰不上：建造盒半宽不到 5 格） */
const NEAR_ROWS = 12;
const nearSeam = (area, y, Hs) => (area === 0 ? Hs - y <= NEAR_ROWS : y < NEAR_ROWS);
const POWER_IDS = new Set(Object.values(POWER).map((s) => s.itemId));

/** crossSeam 的检查本身（bp：解出来的蓝图）。first：有一处毛病就停（seamProbe 只问有没有） */
function seamCheck(bp, line, first = false) {
  const B = bp.buildings;
  const g = crossGeo(bp, line, 'crossSeam');
  const area = (b) => b.areaIndex ?? 0;
  const problems = [];
  const counts = Object.fromEntries(Object.keys(SEAM_KINDS).map((k) => [k, 0]));
  const add = (kind, s, t, extra = {}) => {
    const [a, b] = area(s) === 0 ? [s, t] : [t, s];
    const xy = (q) => [q.localOffset[0].x, q.localOffset[0].y];
    const m = extra.m != null ? `，${extra.m.toFixed(2)} m${extra.need != null ? `（要 ≥ ${extra.need} m）` : ''}` : '';
    problems.push({ kind, why: `${SEAM_KINDS[kind]}：线南 ${name(a.itemId)} ${a.index}（${xy(a).join(',')}）和线北 ${name(b.itemId)} ${b.index}（${xy(b).join(',')}）${m}`, a: a.index, b: b.index, items: [a.itemId, b.itemId], at: [xy(a), xy(b)], ...extra });
    counts[kind]++;
  };
  const south = B.filter((b) => area(b) === 0);
  const north = B.filter((b) => area(b) === 1);
  const P = new Map(B.map((b) => [b.index, g.at(b)]));
  // 物流站
  for (const s of south.filter((b) => isStation(b.itemId)))
    for (const t of north.filter((b) => isStation(b.itemId))) {
      const d = dist3(P.get(s.index), P.get(t.index));
      const need = s.itemId === 2103 && t.itemId === 2103 ? STATION_PLS_M : STATION_M;
      if (d < need) add('station', s, t, { m: d, need });
    }
  // 供电设施：中心距 3.5 m；两座配电站再看顶盘
  const SPEC = new Map(Object.values(POWER).map((s) => [s.itemId, s]));
  const LL = new Map(B.map((b) => [b.index, g.ll(b)]));
  /** t 比 s 往东、往北几米（两座中间那条纬度上的当地，半径 r） */
  const offset = (s, t, r) => {
    const p = LL.get(s.index);
    const q = LL.get(t.index);
    return [(q.lon - p.lon) * r * Math.cos((p.lat + q.lat) / 2), (q.lat - p.lat) * r];
  };
  for (const s of south.filter((b) => SPEC.has(b.itemId)))
    for (const t of north.filter((b) => SPEC.has(b.itemId))) {
      const d = dist3(P.get(s.index), P.get(t.index));
      if (d < POWER_NODE_M) add('power', s, t, { m: d, need: POWER_NODE_M });
      else if (s.itemId === 2212 && t.itemId === 2212) {
        // 顶盘最低那一层（离地 6 m）两座离得最近，按那一层的半径折
        const [e, n] = offset(s, t, 200 + DISC.z0);
        const w = 2 * DISC.half * CELL_M;
        if (Math.abs(e) < w - EPS && Math.abs(n) < w - EPS) add('disc', s, t, { m: Math.max(Math.abs(e), Math.abs(n)), need: +w.toFixed(2) });
      }
    }
  if (first && problems.length) return { ok: false, problems, counts };
  // 别的建造盒、带子：只看挨着线的那几行
  const nearLine = (b) => nearSeam(area(b), b.localOffset[0].y, g.Hs);
  const solid = (b) => (nearLine(b) ? solidOf(b) : null);
  const S0 = south.map(solid).filter(Boolean);
  const S1 = north.map(solid).filter(Boolean);
  const cellOff = (s, t) => offset(s, t, 200).map((v) => v / CELL_M);
  const close = ([dx, dy]) => Math.abs(dx) < NEAR_ROWS && Math.abs(dy) < NEAR_ROWS;
  // 经度差得比这还多的，在这几行里最窄的那行上也隔着 NEAR_ROWS 格以上：不用细算
  const lonOf = (b) => LL.get(b.index).lon;
  const belts = B.filter((b) => isBelt(b.itemId) && nearLine(b));
  const slim = Math.min(...[...S0, ...S1].map((s) => Math.cos(LL.get(s.b.index).lat)), ...belts.map((b) => Math.cos(LL.get(b.index).lat)));
  const lonFar = slim > 0 ? (1.001 * NEAR_ROWS * CELL_M) / (200 * slim) : Infinity;
  for (const s of [...S0, ...S1]) s.lon = lonOf(s.b);
  for (const s of S0)
    for (const t of S1) {
      if (Math.abs(t.lon - s.lon) > lonFar) continue;
      if (SPEC.has(s.b.itemId) && SPEC.has(t.b.itemId)) continue; // 两座供电设施上面查过（3.5 m 比建造盒远，配电站按顶盘）
      const d = cellOff(s.b, t.b);
      if (close(d) && solidsMeet(s, t, d[0], d[1])) {
        add('box', s.b, t.b);
        if (first) return { ok: false, problems, counts };
      }
    }
  const lons = belts.map(lonOf);
  const near = beltsNear(B, B.filter((b) => isBelt(b.itemId)));
  for (const s of [...S0, ...S1]) {
    if (s.b.itemId === COATER) continue;
    for (const [i, t] of belts.entries()) {
      if (Math.abs(lons[i] - s.lon) > lonFar) continue;
      if (area(t) === area(s.b) || near.get(s.b.index)?.has(t.index)) continue;
      const d = cellOff(s.b, t);
      if (close(d) && ballMeets(s, d[0], d[1], Z(t))) add('belt', s.b, t);
    }
  }
  for (const s of B) {
    const t = isBelt(s.itemId) && s.outputObjIdx >= 0 ? B[s.outputObjIdx] : null;
    if (!t || !isBelt(t.itemId) || area(t) === area(s)) continue;
    const d = Math.hypot(dist3(P.get(s.index), P.get(t.index)), (Z(t) - Z(s)) * LEVEL_M);
    if (d > BELT_LINK_M + 1e-6) add('link', s, t, { m: d });
  }
  return { ok: problems.length === 0, problems, counts };
}

/**
 * 跨线蓝图（两区，plan/crossline.js 的 assembleCross：第 0 区顶在分割线上、第 1 区底在线上，两区西边对齐）的供电，照游戏的判法
 * （PowerSystem：设施和用电建筑的插头都投到半径 200.2 m 的球面上比直线距离，game-rules 第 9 条）。每个区一圈几格按区里记的 areaSegments × 5；
 * 区里 (x, y) 在纬度第 (线 − 第 0 区行数 + y + 0.5) 行 / 第 (线 + y + 0.5) 行（一行 0.36°）、经度第 x + 0.5 格。插头：分拣器是取料那头，别的是建筑位置。
 * 用电的：传送带、供电设施、分流器、储物仓、储液罐以外的都算。连通：两座离得不超过两者里长的那个连接距离。
 * line：分割线是第几行的北沿（46.8° 是 130），或者带 lat（度）的对象；不给按第 0 区那一圈的格数找那条纬度带的北沿；带 los 的见 crossGeo。
 * 返回 { uncovered: [{ index, itemId, area, x, y, m 离最近那座几米, cover 那座的覆盖半径（m）, node 那座的编号 }], nets 设施连成几张网, nodes 几座, consumers 几台 }
 */
export function crossPower(str, line = null) {
  const bp = opened(str);
  const B = bp.buildings;
  const { at } = crossGeo(bp, line, 'crossPower');
  const dist = dist3;
  const SPEC = new Map(Object.values(POWER).map((s) => [s.itemId, s]));
  const nodes = B.filter((b) => SPEC.has(b.itemId)).map((b) => ({ b, p: at(b), ...SPEC.get(b.itemId) }));
  const consumers = B.filter((b) => !isBelt(b.itemId) && !SPEC.has(b.itemId) && b.itemId !== SPLITTER && !isStore(b.itemId));
  const parent = nodes.map((_, i) => i);
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < nodes.length; i++)
    for (let j = i + 1; j < nodes.length; j++) if (dist(nodes[i].p, nodes[j].p) <= Math.max(nodes[i].link, nodes[j].link)) parent[find(i)] = find(j);
  const nets = new Set(nodes.map((_, i) => find(i))).size;
  const uncovered = [];
  for (const c of consumers) {
    const p = at(c);
    let best = null;
    for (const n of nodes) {
      const r = dist(p, n.p) / n.cover;
      if (!best || r < best.r) best = { r, n };
    }
    if (!best || best.r > 1) {
      const o = c.localOffset[0];
      uncovered.push({ index: c.index, itemId: c.itemId, area: c.areaIndex ?? 0, x: o.x, y: o.y, m: best ? best.r * best.n.cover : null, cover: best?.n.cover ?? null, node: best?.n.b.index ?? null });
    }
  }
  return { uncovered, nets, nodes: nodes.length, consumers: consumers.length };
}

/**
 * 星际站可从货格或专用槽（storageIdx 6）输出翘曲器。输入口按带上的物品自动收进专用槽，进货前 storageIdx 可以是 0。
 * 从真有翘曲器货格的站顺着输出带走，走到的站才能接力。孤立的环、带上的物品标签都不能当来源。
 */
function warperFlow(B, stations, belts, opt, err, warnings) {
  const ils = stations.filter((s) => s.itemId === 2104);
  const supplied = new Set(ils.filter((s) => s.parameters?.storage?.some((it) => it.itemId === WARPER)));
  const dedicated = (s) => s.parameters?.slots?.some((sl) => {
    const it = s.parameters.storage?.[sl.storageIdx - 1];
    // 从自备格直接出带也要查到带尾断开的情况。产线进出料里的翘曲器不算自备格。
    return (sl.dir && sl.storageIdx === 6) || (sl.dir === 1 && it?.itemId === WARPER && it.localRole === 0 && it.remoteRole === 2);
  });
  const feeds = new Set(); // 送到站里的最后一节带子
  const heads = new Map();
  if (supplied.size) for (const b of belts) {
    const st = B[b.inputObjIdx];
    if (st?.itemId !== 2104) continue;
    const sl = st.parameters?.slots?.[b.inputFromSlot];
    if (sl?.dir !== 1 || (sl.storageIdx !== 6 && st.parameters.storage?.[sl.storageIdx - 1]?.itemId !== WARPER)) continue;
    (heads.get(st) ?? heads.set(st, []).get(st)).push(b);
  }
  const seen = new Set();
  for (const st of supplied) { // Set 遍历也会访问刚接上的站
    for (let b of heads.get(st) ?? []) {
      while (!seen.has(b) && isBelt(B[b.outputObjIdx]?.itemId)) {
        seen.add(b);
        b = B[b.outputObjIdx];
      }
      const to = B[b.outputObjIdx];
      if (to?.itemId !== 2104 || to.parameters?.slots?.[b.outputToSlot]?.dir !== 2) continue;
      feeds.add(b);
      supplied.add(to);
    }
  }
  if (opt.requireWarpers || opt.missingWarpers?.length || feeds.size || ils.some(dedicated)) {
    for (const st of ils) {
      if (supplied.has(st)) continue;
      const p = st.parameters;
      // 只有明确报告过接不上、确实连一个货格都没有、也没接翘曲器口的站能缺。
      const missing = Array.isArray(opt.missingWarpers) && opt.missingWarpers.includes(stations.indexOf(st));
      const msg = `物流站 ${st.index} 没有翘曲器来源`;
      if (missing && p?.storage?.length === 5 && p.storage.every((it) => it.itemId) && !dedicated(st) && !p.slots.some((sl) => sl.dir === 2 && sl.storageIdx === 0)) warnings.push(msg);
      else err(msg);
    }
  }
  return { supplied, feeds };
}

/**
 * opt.requireWarpers：每座星际站都要有翘曲器来源。默认看到专用口或站间翘曲器带才查全站。
 * opt.missingWarpers：已说明没有空格自备的站序号（按站的顺序，从 0 起，仍查确实满了、没有接带）。
 * opt.noTech：按没解锁「超级磁场发生器」的存档查（docs/game-rules.md 第 34、38 条）：原地竖直升降、一格升降超过 NO_TECH_MAX_DZ 层的坡都报错。
 * opt.maxErrors：最多记几条错（默认 200）；无带流的蓝图光隔空连带子就有几百条，后面供电这些要看全时给 Infinity
 * opt.zone：按要贴的纬度区查（equator / mid / high / polar，gamedata.js 的 LAT_ZONES）：图高超过那区的纬度带、东西向按那区最窄的格
 * 压窄了会撞的（游戏的建造盒，emit/latitude.js）、两座物流站按那区的带算不够远的都报错，东西向离得近的提醒换成按那区判。
 * 单区蓝图的供电覆盖、设施连通按椭圆判：东西向按这么高的图在那区能贴到的最宽的格（gamedata.js 的 widestEW，game-rules 第 9 条）。
 * zone 带 exact 的（gamedata.js 的 lineZone，跨线图的一区）每一行的纬度是定的，碰撞按各行真实的位置查，工厂之间还要隔开 ROW_PAD_M 米。
 * 不给时照旧：不知道贴在哪，按这张图的行数能贴到的最坏纬度记提醒
 * opt.sharedPower：这张是跨线图的一区，供电和对面那区合着算，覆盖和连通不在这里查，调用方要拿 crossPower 查整张图
 * opt.edgePorts：普通物流（不接物流站，带子从图边进出）的图：每个对外的口都要通到图外、比图上别的东西往外多出一格，
 * 没做到的报错（shortPorts）。生成器出普通物流的图时开；接站、无带、别人的蓝图不开（口本来就不在图边，或者不是这样排的）
 */
export function checkBlueprint(str, opt = {}, powerErrors) {
  const bp = opened(str);
  const B = bp.buildings;
  const errors = [];
  const warnings = [];
  const cap = opt.maxErrors ?? 200;
  const err = (m) => errors.length < cap && errors.push(m);
  // 模型号：写 0 或者不是这种建筑的，游戏贴图生成预览时就崩（NullReferenceException，用户 2026/12/05 实测：自动集装机写了 0）
  for (const b of B) {
    if (!b.modelIndex) err(`${name(b.itemId)} ${b.index} 的模型号是 0：游戏贴的时候会报错崩掉`);
    else if (MODELS.has(b.itemId) && !MODELS.get(b.itemId).has(b.modelIndex)) err(`${name(b.itemId)} ${b.index} 的模型号 ${b.modelIndex} 不对（应为 ${[...MODELS.get(b.itemId)].join(' 或 ')}）：游戏贴的时候可能报错`);
  }
  const zone = opt.zone ? (typeof opt.zone === 'object' ? opt.zone : latZone(opt.zone)) : null;
  let latStats = null;
  let zoneEw = 1; // 按纬度区查时东西向最窄的格宽（顶盘的范围跟着放宽）
  let powerEw = 1; // 按纬度区查时供电东西向按这么宽的格（单区蓝图能贴到的最宽的）
  let placed = null; // 每一行在哪个纬度知道时（跨线图的一区，zone.exact，gamedata.js 的 lineZone）：第 0 行是从赤道数第几行、一圈几格
  // 赤道的普通产线不传 zone，单区也不能比赤道带高。
  if (bp.areas.length === 1 && bp.areas[0].size.y > MOST_ROWS) err(tooTall(bp.areas[0].size.y));
  if (zone) {
    // 单张蓝图要整张落在一条纬度带里（游戏按区域的行数判，BlueprintUtils.GetAreaCount），不然报「非法跨越回归线」
    const rows = bp.areas.length === 1 ? bp.areas[0].size.y : bp.dragBoxSize.y;
    if (bp.areas.length === 1 && rows > zone.rows) err(`图高 ${rows} 行，${zone.name}（${zone.from}°~${zone.to}°）最矮的纬度带只有 ${zone.rows} 行，贴的时候会跨过分割线（游戏报「非法跨越回归线」）`);
    // 宽不能超过那条带一圈的格数（游戏代码：超了报区域放不下，BlueprintUtils.GenerateAreaGratBoxByBPData）
    const cols = bp.areas.length === 1 ? bp.areas[0].size.x : bp.dragBoxSize.x;
    if (bp.areas.length === 1 && cols > zone.cells) err(`图宽 ${cols} 格，${zone.name}的纬度带一圈只有 ${zone.cells} 格，贴不下`);
    // 不封顶的那两档（网页左栏，gamedata.js 的 freeZone）：单区蓝图比纬度带高就贴不进那条带，按这么高的图在那一片能贴到的最窄的格查
    // （无带蓝图照 DSQ 写 1×1，照那档最窄的查）
    // 赤道那档高过 131 行的伸出了 23.4°，照正中对准赤道时最上最下那行查
    const ew = bp.areas.length === 1 ? zoneEW(zone, rows) : zone.ew;
    zoneEw = ew;
    if (bp.areas.length === 1) powerEw = widestEW(zone, rows);
    if (zone.exact && bp.areas.length === 1) placed = { lo: zone.exact === 'south' ? zone.bands[0].hi - rows + 1 : zone.bands[0].lo, cells: zone.cells };
    const clashes = placed ? placedClashes(B, placed, ROW_PAD_M) : latitudeClashes(B, ew);
    const pct = (ew * 100).toFixed(1);
    const how = placed ? `贴到分割线上时，` : `东西向按${zone.name}最窄的格（赤道的 ${pct}%）算，`;
    for (const c of clashes) err(`${how}${name(c.a.itemId)} ${c.a.index} 和${name(c.b.itemId)} ${c.b.index} 会撞`);
    const counts = {};
    for (const c of clashes) counts[c.what] = (counts[c.what] ?? 0) + 1;
    latStats = { zone: zone.key, ew, rows: zone.rows, clashes: counts, powerEw };
  }
  checkMonitors(bp, err, { ew: zoneEw, powerEw });
  // 坐标取整：垂直升降处较低的几节带子会错开 0.0016 的倍数（antian 的写法），按所在格子算
  const P = (b) => {
    const o = b.localOffset[0];
    return { x: Math.round(o.x), y: Math.round(o.y), z: Math.round(o.z) };
  };
  const factories = B.filter((b) => BODY[b.itemId]);
  // 桶里存 factories 的下标，蓝图自带的 index 可能有错。按建筑对象查框的地方也复用这一份。
  const facBoxes = factories.map((f) => box(f, P));
  const boxByFactory = new Map();
  // 碰撞体盖到的每个 8×8 桶都记下它，桶内保持工厂顺序。带子和供电设施查一个点只用看一个桶。
  const FB = 8;
  const facBuckets = new Map();
  const bucketsByFactory = facBoxes.map((b, i) => {
    boxByFactory.set(factories[i], b);
    const buckets = [];
    for (let bx = Math.floor((b.x - b.w / 2) / FB); bx <= Math.floor((b.x + b.w / 2) / FB); bx++)
      for (let by = Math.floor((b.y - b.h / 2) / FB); by <= Math.floor((b.y + b.h / 2) / FB); by++) {
        const k = `${bx},${by}`;
        const bucket = facBuckets.get(k) ?? facBuckets.set(k, []).get(k);
        bucket.push(i);
        buckets.push(bucket);
      }
    return buckets;
  });
  const factoryIndicesAt = (x, y) => facBuckets.get(`${Math.floor(x / FB)},${Math.floor(y / FB)}`) ?? [];
  const stations = B.filter((b) => isStation(b.itemId));
  const belts = B.filter((b) => isBelt(b.itemId));
  const sorters = B.filter((b) => isSorter(b.itemId));
  const pilers = B.filter((b) => b.itemId === PILER);
  const coaters = B.filter((b) => b.itemId === COATER);
  const stores = B.filter((b) => isStore(b.itemId));
  const distributors = B.filter((b) => b.itemId === DISTRIBUTOR);
  // 建筑下标 → 接着它的带子、分拣器，照原来的先后。大图几万节带子、几百座站，一座座从头翻一遍要好几秒
  const linkedTo = (list) => {
    const at = new Map();
    const put = (i, b) => at.get(i)?.push(b) ?? at.set(i, [b]);
    for (const b of list) {
      put(b.inputObjIdx, b);
      if (b.outputObjIdx !== b.inputObjIdx) put(b.outputObjIdx, b);
    }
    return (i) => at.get(i) ?? [];
  };
  const beltsOn = linkedTo(belts);
  const armsOn = linkedTo(sorters);
  const beltInto = (i) => beltsOn(i).find((b) => b.outputObjIdx === i);
  // 和储液罐相连的带子（接在罐口的那节，和进罐前、出罐后的一节）：游戏把这几节放在口上，坐标带小数
  const tankLinked = new Set();
  for (const b of belts) {
    if (B[b.outputObjIdx]?.itemId === TANK) {
      tankLinked.add(b.index);
      for (const u of beltsOn(b.index)) if (u.outputObjIdx === b.index) tankLinked.add(u.index);
    } else if (B[b.inputObjIdx]?.itemId === TANK) {
      tankLinked.add(b.index);
      if (isBelt(B[b.outputObjIdx]?.itemId)) tankLinked.add(b.outputObjIdx);
    }
  }
  // 和集装机相连的带子（进出那两节）
  const pileLinked = (b) => (b.outputObjIdx >= 0 && B[b.outputObjIdx]?.itemId === PILER) || (b.inputObjIdx >= 0 && B[b.inputObjIdx]?.itemId === PILER);
  // 接四向分流器的那一节（送进去或从它出来）：吸在分流器的口上，离分流器中心 0.2 格（plan/crossline.js 的分流、合流）。返回分流器的下标
  const fanOf = (b) => (b.outputObjIdx >= 0 && B[b.outputObjIdx]?.itemId === SPLITTER ? b.outputObjIdx : b.inputObjIdx >= 0 && B[b.inputObjIdx]?.itemId === SPLITTER ? b.inputObjIdx : -1);
  // 叠在别的研究站上面的研究站：原料从下面那台传上来、产物传下去，不接分拣器
  const stacked = (f) => isLab(f.itemId) && f.inputObjIdx >= 0 && isLab(B[f.inputObjIdx]?.itemId);

  // 1. 索引与链接
  B.forEach((b, i) => {
    if (b.index !== i) err(`建筑 ${i} 的 index 为 ${b.index}`);
    for (const k of ['outputObjIdx', 'inputObjIdx']) if (b[k] < -1 || b[k] >= B.length) err(`建筑 ${i} 的 ${k}=${b[k]} 越界`);
  });

  // 2. 工厂之间不碰撞（同一叠研究站上下重合是正常的，按高度分开算）
  const LAB_H = 3;
  for (let i = 0; i < factories.length; i++) {
    // 相交必有公共桶。跨桶的同一对只查一次，按原来 j 的先后报错，截取前 cap 条也一样。
    const a = factories[i];
    const neighbors = new Set();
    for (const bucket of bucketsByFactory[i]) for (const j of bucket) if (j > i) neighbors.add(j);
    for (const j of [...neighbors].sort((u, v) => u - v)) {
      const c = factories[j];
      if (isLab(a.itemId) && isLab(c.itemId) && Math.abs(P(a).z - P(c).z) >= LAB_H) continue;
      if (placed && isAssembler(a.itemId) && isAssembler(c.itemId)) continue; // 制造台这个框（3.2 格）按赤道取的，格子宽的行隔 3 放得下；上面已按真实位置查过
      if (boxesOverlap(facBoxes[i], facBoxes[j])) err(`工厂 ${a.index} 与 ${c.index} 碰撞`);
    }
  }
  // 2b. 游戏的建造盒比上面用的碰撞体大一圈的地方（原油精炼厂北边 2.63 格对 2.4、化工厂东边 3.42 格，game-rules 第 35 条；11/04 实测
  //     黄矩阵 60 紧排撞的就是这个）：赤道上就按建造盒交叠、碰撞体没交叠（上面没报）的工厂。离开赤道才撞的在纬度检查里报
  for (const { a, b: c } of placed ? [] : buildBoxClashes(factories)) {
    if (isLab(a.itemId) && isLab(c.itemId) && Math.abs(P(a).z - P(c).z) >= LAB_H) continue;
    if (!boxesOverlap(boxByFactory.get(a), boxByFactory.get(c))) err(`工厂 ${a.index} 与 ${c.index} 按游戏的建造盒会撞（赤道上就撞）`);
  }
  //     自动集装机碰工厂、物流站、另一台集装机的（用户 2026/12/24 实测，game-rules 第 98 条），喷涂机顶到卫星配电站顶盘的（用户 2026/12/26
  //     实测，第 104 条），别的带子上的设备和供电设施也照建造盒算；碰分流器的在 3a' 报
  const boxOnly = (b) => b.itemId === PILER || b.itemId === COATER;
  for (const { a, b: c } of placed ? [] : buildBoxClashes(B)) {
    if ((boxOnly(a) || boxOnly(c)) && a.itemId !== SPLITTER && c.itemId !== SPLITTER) err(`${name(a.itemId)} ${a.index} 与${name(c.itemId)} ${c.index} 按游戏的建造盒会撞（赤道上就撞）`);
  }
  // 2a. 研究站的叠法：上面一台正好在下面一台头顶（同一格、高 3），配方相同；悬空的研究站游戏里放不上去
  for (const f of factories) {
    if (!isLab(f.itemId)) continue;
    if (P(f).z >= 15 * LAB_H) err(`研究站 ${f.index} 超过 15 层`);
    if (stacked(f)) {
      const d = B[f.inputObjIdx];
      if (P(d).x !== P(f).x || P(d).y !== P(f).y || P(f).z - P(d).z !== LAB_H) err(`研究站 ${f.index} 没有正好叠在研究站 ${d.index} 头顶`);
      if (d.recipeId !== f.recipeId) err(`研究站 ${f.index} 和下面的 ${d.index} 配方不同`);
    } else if (P(f).z !== 0) err(`研究站 ${f.index} 悬空（z=${P(f).z}），下面没有研究站`);
  }
  // 3. 传送带：格子不重复、连接相邻、坡不陡、不压在工厂上。高度按带子写的 z 算、不取整（半层，docs/game-rules.md 第 38 条）
  const tile = new Map();
  const cellBelts = new Map(); // "x,y" → 这一格里的带子（各种高度）
  const noTechLift = []; // 没解锁超级磁场时贴不上的：原地竖直升降
  const noTechSteep = []; // 坡太陡
  for (const b of belts) {
    const k = `${P(b).x},${P(b).y},${onGround(b) ? 0 : Z(b)}`; // 储液罐口那两节（高 0.004~0.012）照旧算第 0 层
    const o = tile.get(k);
    // 集装机那一格：进集装机的一节和从它出来的一节共用一格，不算重叠
    // 分流器那一格：接它几个口的那几节都在这一格，不算重叠
    const pair = o && ((o.outputObjIdx >= 0 && o.outputObjIdx === b.inputObjIdx && B[o.outputObjIdx]?.itemId === PILER) || (b.outputObjIdx >= 0 && b.outputObjIdx === o.inputObjIdx && B[b.outputObjIdx]?.itemId === PILER) || (fanOf(o) >= 0 && fanOf(o) === fanOf(b)));
    if (o && !pair) err(`传送带重叠于 ${k}`);
    tile.set(k, b);
    const ck = `${P(b).x},${P(b).y}`;
    (cellBelts.get(ck) ?? cellBelts.set(ck, []).get(ck)).push(b);
    if (b.outputObjIdx >= 0 && B[b.outputObjIdx]?.itemId === PILER) {
      const n = B[b.outputObjIdx];
      if (Math.hypot(n.localOffset[0].x - b.localOffset[0].x, n.localOffset[0].y - b.localOffset[0].y) > 0.25) err(`传送带 ${b.index} 接集装机 ${n.index} 但不在它那一格`);
      if (b.outputToSlot !== 1) err(`传送带 ${b.index} 应该接集装机的 1 号口`);
    } else if (b.outputObjIdx >= 0) {
      const n = B[b.outputObjIdx];
      // 相邻：水平走一格（坡，半层的坡贴得上、料照走），或同一格里上下叠（原地竖直升降，每节差 1 层是官方垂直传送带，
      // 半层一步也行；实测，game-rules 第 38 条）；两节相距不超过 √5.3 m（游戏报「太远」，一格跨 3 层就是这个）
      const flat = Math.abs(P(n).x - P(b).x) + Math.abs(P(n).y - P(b).y);
      const dz = Z(n) - Z(b);
      if (isStation(n.itemId) || n.itemId === TANK) {
        // 进物流站、储液罐：口的位置在 3b、3c 里查
      } else if (n.itemId === SPLITTER) {
        if (Math.hypot(n.localOffset[0].x - b.localOffset[0].x, n.localOffset[0].y - b.localOffset[0].y) > 0.25) err(`传送带 ${b.index} 接四向分流器 ${n.index} 但不在它那一格`);
      } else if (!isBelt(n.itemId)) err(`传送带 ${b.index} 输出到非传送带`);
      else if (!(flat === 1 || (flat === 0 && Math.abs(dz) > 0.01))) err(`传送带 ${b.index}→${n.index} 不相邻`);
      else if (Math.hypot((n.localOffset[0].x - b.localOffset[0].x) * CELL_M, (n.localOffset[0].y - b.localOffset[0].y) * CELL_M, dz * LEVEL_M) > BELT_LINK_M + 1e-6) err(`传送带 ${b.index}→${n.index} 两节相距超过 √5.3 m（高差 ${+Math.abs(dz).toFixed(3)} 层），游戏报「太远」`);
      // 一格升降超过一层（STEEP_DZ）的坡报错；半层到一层的陡坡（比原地竖直升降好看，game-rules 第 6 条）放行，没解锁超级磁场时 noTech 照样报
      else if (flat === 1 && Math.abs(dz) > STEEP_DZ + 1e-6) err(`传送带 ${b.index}→${n.index} 斜着升降 ${+Math.abs(dz).toFixed(3)} 层（一格最多升降一层）`);
      else if (flat === 0) {
        // 官方垂直传送带的错开：一叠里按流向越来越靠近格子中心，不往回走（往回走的那种在游戏里画出来是折返的）
        const dist = (q) => Math.abs(q.localOffset[0].x - P(q).x) + Math.abs(q.localOffset[0].y - P(q).y);
        if (dist(n) > dist(b) + 1e-4) err(`传送带 ${b.index}→${n.index} 竖直升降时往回错开（不是官方垂直传送带的写法）`);
      }
      // 没解锁超级磁场（opt.noTech）：相邻两节连线和竖直方向夹角的余弦超过 0.6 就贴不上——原地竖直升降一律不行，
      // 坡按东西向最窄的格算，一格最多 NO_TECH_MAX_DZ（约 0.586）层（游戏代码，game-rules 第 34、38 条）
      if (opt.noTech && isBelt(n.itemId)) {
        if (flat === 0 && Math.abs(dz) > 0.01) noTechLift.push(`${b.index}→${n.index}`);
        else if (flat === 1 && Math.abs(dz) > NO_TECH_MAX_DZ + 1e-6) noTechSteep.push(`${b.index}→${n.index}`);
      }
    }
    if (Z(b) < -0.01) err(`传送带 ${b.index} 在地面以下`);
    const off = Math.abs(b.localOffset[0].x - P(b).x) + Math.abs(b.localOffset[0].y - P(b).y);
    if (off > (pileLinked(b) || fanOf(b) >= 0 || tankLinked.has(b.index) ? 0.21 : 0.02)) err(`传送带 ${b.index} 偏离格子 ${off.toFixed(4)}`);
    for (const i of factoryIndicesAt(P(b).x, P(b).y)) {
      const f = factories[i];
      // 熔炉、研究站、化工厂主体第 3 层，制造台第 3.6 层，化工厂的塔第 5 层（OVER_MIN_Z，实测）到第 OVERPASS_ZMAX 层
      // （7，只确认到这里）的带子能从头顶过；别的工厂、更低或更高（没确认）的带子照样报
      const dz = Z(b) - f.localOffset[0].z;
      const lo = overMin(f, P(b).x, P(b).y, P);
      if (lo != null && dz >= lo - 1e-6 && dz <= OVERPASS_ZMAX + 1e-6) continue;
      if (inBox(facBoxes[i], P(b).x, P(b).y)) err(`传送带 ${b.index} 压在工厂 ${f.index} 上`);
    }
  }
  if (noTechLift.length) err(`没解锁「超级磁场发生器」时贴不上：${noTechLift.length} 处原地竖直升降（如传送带 ${noTechLift.slice(0, 3).join('、')}）`);
  if (noTechSteep.length) err(`没解锁「超级磁场发生器」时贴不上：${noTechSteep.length} 处坡太陡，一格升降超过 ${NO_TECH_MAX_DZ.toFixed(3)} 层（如传送带 ${noTechSteep.slice(0, 3).join('、')}）`);
  // 3f. 同一格里叠着的带子（半层）：同一张图里带子和带子之间游戏不查碰撞，所以要自己查——
  //   别的带子的节点夹在原地升降上下两节之间：贴得上，但两条带在那一格交在一起（穿模，实测），报错；
  //   上下两节隔不到 0.26 层：贴图时游戏按 0.2 m 的小方格找「重叠的同种带子」，有的位置会把两节当成一节合并（推断，来自代码；
  //   实测隔 0.15、0.1 层的贴上了），记提醒（game-rules 第 38 条）
  {
    for (const b of belts) {
      const n = b.outputObjIdx >= 0 ? B[b.outputObjIdx] : null;
      if (!n || !isBelt(n.itemId) || P(n).x !== P(b).x || P(n).y !== P(b).y) continue;
      const lo = Math.min(Z(b), Z(n));
      const hi = Math.max(Z(b), Z(n));
      for (const o of cellBelts.get(`${P(b).x},${P(b).y}`)) if (o !== b && o !== n && Z(o) > lo + 0.01 && Z(o) < hi - 0.01) err(`传送带 ${o.index} 从传送带 ${b.index}→${n.index} 原地升降的半中腰穿过（同一张图里带子之间游戏不查碰撞，贴得上但穿模）`);
    }
    // 两条带挨着走同一条边（同样两格之间）、上下在这条边上对调了：两条坡在半路交在一起（同样是穿模）
    const edge = new Map(); // "两格" → [[小那格的高度, 另一格的高度, 带子]]
    for (const b of belts) {
      const n = b.outputObjIdx >= 0 ? B[b.outputObjIdx] : null;
      if (!n || !isBelt(n.itemId) || Math.abs(P(n).x - P(b).x) + Math.abs(P(n).y - P(b).y) !== 1) continue;
      const fwd = P(b).x < P(n).x || (P(b).x === P(n).x && P(b).y < P(n).y);
      const [u, v] = fwd ? [b, n] : [n, b];
      const k = `${P(u).x},${P(u).y}|${P(v).x},${P(v).y}`;
      (edge.get(k) ?? edge.set(k, []).get(k)).push([Z(u), Z(v), b]);
    }
    for (const list of edge.values()) {
      for (let i = 0; i < list.length; i++)
        for (let j = i + 1; j < list.length; j++) {
          const [a0, a1, a] = list[i];
          const [c0, c1, c] = list[j];
          if (slopesCross(a0, a1, c0, c1)) err(`传送带 ${a.index} 和 ${c.index} 挨着走同一段、上下对调，在半路交叉（同一张图里带子之间游戏不查碰撞，贴得上但穿模）`);
        }
    }
    let close = 0;
    for (const list of cellBelts.values()) {
      if (list.length < 2) continue;
      for (let i = 0; i < list.length; i++)
        for (let j = i + 1; j < list.length; j++) {
          const a = list[i];
          const c = list[j];
          const dz = Math.abs(Z(a) - Z(c));
          if (dz < 0.01 || dz >= 0.26 || (onGround(a) && onGround(c))) continue;
          if (a.outputObjIdx === c.index || c.outputObjIdx === a.index) continue; // 一条带自己原地升降的相邻两节
          close++;
        }
    }
    if (close) warnings.push(`有 ${close} 处同一格里上下两节带子隔不到 0.26 层：贴图时可能被当成重叠合并成一节（推断，来自游戏代码）`);
  }

  // 3a. 升降不转弯：同一格里竖直叠放的那一叠，进来和出去的水平方向应该相同（官方垂直传送带直上直下），
  // 一边转弯一边升降、或在升降那一格掉头，游戏里会拧成麻花。能用，但难看，记为提醒。
  {
    const pred = new Map();
    for (const b of belts) if (b.outputObjIdx >= 0 && isBelt(B[b.outputObjIdx].itemId)) pred.set(b.outputObjIdx, b);
    const same = (a, q) => P(a).x === P(q).x && P(a).y === P(q).y;
    const next = (b) => (b.outputObjIdx >= 0 && isBelt(B[b.outputObjIdx].itemId) ? B[b.outputObjIdx] : null);
    let twisted = 0;
    for (const b of belts) {
      const n = next(b);
      const p = pred.get(b.index);
      if (!n || !same(b, n) || (p && same(p, b))) continue; // 只从一叠的最下（最先）那节看起
      let top = n;
      while (next(top) && same(next(top), top)) top = next(top);
      const after = next(top);
      if (!p || !after) continue;
      const din = [P(b).x - P(p).x, P(b).y - P(p).y];
      const dout = [P(after).x - P(top).x, P(after).y - P(top).y];
      if (din[0] !== dout[0] || din[1] !== dout[1]) twisted++;
    }
    if (twisted) warnings.push(`有 ${twisted} 处一边转弯一边升降（升降那一格进出方向不同），游戏里能用，但带子会拧着，不好看`);
  }

  const warpers = warperFlow(B, stations, belts, opt, err, warnings);
  const inlets = new Map(); // 站口设置已通过的进站带，再查站里能否收下实物
  // 3a. 四向分流器（plan/crossline.js 的分流、合流）：至少一根进、一根出，接它的那几节都在它那一格，各用一个口（0~3 号，不重复）
  for (const sp of B.filter((b) => b.itemId === SPLITTER)) {
    const ins = beltsOn(sp.index).filter((b) => b.outputObjIdx === sp.index);
    const outs = beltsOn(sp.index).filter((b) => b.inputObjIdx === sp.index);
    if (!ins.length || !outs.length) err(`四向分流器 ${sp.index} ${ins.length ? '没有带子从它出来' : '没有带子送进去'}`);
    for (const b of outs) if (Math.hypot(sp.localOffset[0].x - b.localOffset[0].x, sp.localOffset[0].y - b.localOffset[0].y) > 0.25) err(`传送带 ${b.index} 从四向分流器 ${sp.index} 出来但不在它那一格`);
    const slots = [...ins.map((b) => b.outputToSlot), ...outs.map((b) => b.inputFromSlot)];
    if (slots.some((k) => !(k >= 0 && k <= 3)) || new Set(slots).size !== slots.length) err(`四向分流器 ${sp.index} 的口号不对（${slots.join('、')}）`);
  }
  // 3a'. 四向分流器的碰撞（game-rules 第 66 条，按赤道算；离开赤道才撞的在纬度检查里报）：带子的碰撞球碰到分流器的十字就撞，
  //      接着分流器的带子往前往后 3 节以内的放过（beltsNear）；别的建筑的建造盒和十字交叠也撞
  const fans = B.filter((b) => b.itemId === SPLITTER);
  if (fans.length) {
    const near = beltsNear(B, belts);
    for (const sp of fans) {
      const s = solidOf(sp);
      const o = sp.localOffset[0];
      for (const b of belts) {
        const q = b.localOffset[0];
        const [dx, dy] = [q.x - o.x, q.y - o.y];
        if (Math.abs(dx) > 2 || Math.abs(dy) > 2 || near.get(sp.index)?.has(b.index)) continue;
        if (ballMeets(s, dx, dy, q.z)) err(`传送带 ${b.index} 和四向分流器 ${sp.index} 撞了`);
      }
      for (const t of B) {
        if (t === sp || isBelt(t.itemId)) continue;
        const u = solidOf(t);
        const q = t.localOffset[0];
        const [dx, dy] = [q.x - o.x, q.y - o.y];
        if (u && Math.abs(dx) < 8 && Math.abs(dy) < 8 && solidsMeet(s, u, dx, dy)) err(`${name(t.itemId)} ${t.index} 和四向分流器 ${sp.index} 撞了`);
      }
    }
  }
  // 3b. 物流站：不和工厂、别的站碰撞；高架带不从站上方过；地面带只能是站口那几节（中心 ±2 的站口格和外圈 ±3）
  // 站身按半宽 3.4 判（制造台本体紧贴站身实测能放，gamedata.js 的 STATION_HALF）；站身外那 1 格碰撞圈只挡卫星配电站（第 6 节），工厂可以贴着站身
  let ranks = null;
  const rankOf = (b) => (ranks ??= new Map(belts.map((x, i) => [x, i]))).get(b);
  const fromBelt = new Map(); // 带子 → 接进它的上一节
  for (const b of belts) if (b.outputObjIdx >= 0 && isBelt(B[b.outputObjIdx]?.itemId)) fromBelt.set(b.outputObjIdx, b);
  for (const st of stations) {
    const c = P(st);
    for (const f of factories) {
      const F = boxByFactory.get(f);
      if (Math.abs(F.x - c.x) < STATION_HALF + F.w / 2 - EPS && Math.abs(F.y - c.y) < STATION_HALF + F.h / 2 - EPS) err(`工厂 ${f.index} 与物流站 ${st.index} 碰撞`);
    }
    for (const o of stations) {
      if (o.index <= st.index) continue;
      const d = Math.hypot(P(o).x - c.x, P(o).y - c.y);
      // 两座都是行星内物流站时游戏要 15 m，有星际站的要 29 m（三维直线，第 41 条）
      const pls = st.itemId === 2103 && o.itemId === 2103;
      const [gap, need] = pls ? [STATION_GAP_PLS, STATION_PLS_M] : [STATION_GAP, STATION_M];
      if (Math.abs(P(o).x - c.x) < 7 && Math.abs(P(o).y - c.y) < 7) err(`物流站 ${st.index} 与 ${o.index} 碰撞`);
      else if (d < gap - 1e-9) err(`物流站 ${st.index} 与 ${o.index} 相距 ${d.toFixed(2)} 格，游戏里两站中心至少要隔 ${gap} 格（约 ${need} m）`);
      else {
        // 赤道上够、离赤道远了东西向格子变窄不够的：不知道贴在哪个纬度，记提醒（同第 39 条）。这张图高几行决定它最远能贴到哪条纬度带
        const w = stationWorstM(P(o).x - c.x, P(o).y - c.y, bp.dragBoxSize.y, zone?.bands);
        if (w.m < need && zone) err(`物流站 ${st.index} 和 ${o.index} 东西向离得近：贴到${zone.name}的 ${w.deg}° 附近时两站只隔 ${w.m.toFixed(1)} m，游戏要 ${need} m`);
        else if (w.m < need) warnings.push(`物流站 ${st.index} 和 ${o.index} 东西向离得近：这张图贴到 ${w.deg}° 附近时两站只隔 ${w.m.toFixed(1)} m，游戏要 ${need} m（离赤道远了东西向格子变窄）`);
      }
    }
    // 接在这座站口上的带子，和顺着它往外两节以内的（游戏里带子接着的建筑往前往后 3 节以内不算撞，站口那几节可以在站身里抬高：
    // 实测站口那节在 0.5、1、2 层都能接）；站口那节离站中心不能超过 4 m（实测 z 2.5 太远，game-rules 第 38 条）
    const portNear = new Set();
    for (const b of beltsOn(st.index)) {
      const out = b.inputObjIdx === st.index;
      if (!out && b.outputObjIdx !== st.index) continue;
      for (let cur = b, n = 0; cur && n < 3; n++) {
        portNear.add(cur.index);
        cur = out ? (isBelt(B[cur.outputObjIdx]?.itemId) ? B[cur.outputObjIdx] : null) : fromBelt.get(cur.index);
      }
      const d = Math.hypot((b.localOffset[0].x - st.localOffset[0].x) * CELL_M, (b.localOffset[0].y - st.localOffset[0].y) * CELL_M, (Z(b) - st.localOffset[0].z) * LEVEL_M);
      if (d > STATION_PORT_M + 1e-6) err(`传送带 ${b.index} 接物流站 ${st.index} 的口，离站中心 ${d.toFixed(2)} m，超过 ${STATION_PORT_M} m（游戏报「太远」）`);
    }
    const bad = [];
    for (let ox = -3; ox <= 3; ox++)
      for (let oy = -3; oy <= 3; oy++) {
        const [dx, dy] = [Math.abs(ox), Math.abs(oy)];
        const body = dx <= 2 && dy <= 2 && !(dx === 2 && dy <= 1) && !(dy === 2 && dx <= 1);
        for (const b of cellBelts.get(`${c.x + ox},${c.y + oy}`) ?? []) {
          if (!onGround(b)) {
            if (!portNear.has(b.index)) bad.push([b, `传送带 ${b.index} 从物流站 ${st.index} 上方经过`]);
          } else if (body) bad.push([b, `传送带 ${b.index} 压在物流站 ${st.index} 上`]);
        }
      }
    if (bad.length > 1) bad.sort(([a], [b]) => rankOf(a) - rankOf(b)); // 照带子的先后报
    for (const [, why] of bad) err(why);
    // 连到站口的带子：位置与槽位一致，槽位的进出方向与站的设置一致
    const prm = st.parameters || {};
    const dirsOf = new Map(); // 存储格 → 接在它上面的带子是出站（1）、进站（2）
    for (const b of beltsOn(st.index)) {
      for (const [idx, slot, dir] of [[b.inputObjIdx, b.inputFromSlot, 1], [b.outputObjIdx, b.outputToSlot, 2]]) {
        if (idx !== st.index) continue;
        const off = STATION_PORT_AT[slot] && turn(st, STATION_PORT_AT[slot]);
        if (GUESSED_PORTS.has(slot) && !warnings.includes('用到了物流站上下两侧的站口（0/1/2、6/7/8 号），口位是推断的，请在游戏里确认')) warnings.push('用到了物流站上下两侧的站口（0/1/2、6/7/8 号），口位是推断的，请在游戏里确认');
        if (!off) err(`传送带 ${b.index} 接在物流站 ${st.index} 的 ${slot} 号口（位置未知）`);
        else if (P(b).x !== c.x + off[0] || P(b).y !== c.y + off[1]) err(`传送带 ${b.index} 接在物流站 ${st.index} 的 ${slot} 号口，但位置不在口上`);
        const sl = prm.slots?.[slot];
        if (!sl || sl.dir !== dir) {
          err(`物流站 ${st.index} 的 ${slot} 号口方向设置应为 ${dir === 1 ? '出站' : '进站'}`);
          continue;
        }
        if (!prm.storage?.[sl.storageIdx - 1]?.itemId) {
          const warper = dir === 2 ? warpers.feeds.has(b) : sl.storageIdx === 6 && warpers.supplied.has(st);
          if (!warper) {
            err(`物流站 ${st.index} 的 ${slot} 号口没有对应的存储物品`);
            continue;
          }
        } else (dirsOf.get(sl.storageIdx) || dirsOf.set(sl.storageIdx, new Set()).get(sl.storageIdx)).add(dir);
        if (dir === 2) inlets.set(b, st);
      }
    }
    // 同一格既有带子出站又有带子进站（副产物和产线要用的同种物品放在一起）：需求从别处运来把格子装满后副产物送不进去，那组工厂会停（game-rules 第 37 条）
    for (const [k, ds] of dirsOf) if (ds.size > 1) err(`物流站 ${st.index} 的${name(prm.storage[k - 1].itemId)}既有带子进站又有带子出站：副产物和产线要用的同种物品要放在两座站`);
  }

  // 3c. 储物仓、储液罐、物流配送器（常量和来由见文件开头）：一叠里上面那个正好在下面那个头顶，悬空的放不上去；
  // 占地不压工厂、物流站、别的仓和带子（接在储液罐口上的那节带子除外）；配送器在一叠最上面那个仓的顶上、filterId 是它管的物品；
  // 储液罐口上的带子位置和口对得上
  {
    const below = (b) => (b.inputObjIdx >= 0 ? B[b.inputObjIdx] : null);
    const sbox = (b) => ({ x: P(b).x, y: P(b).y, ...(yawOf(b) % 180 ? { w: STORE_BODY[b.itemId].h, h: STORE_BODY[b.itemId].w } : { w: STORE_BODY[b.itemId].w, h: STORE_BODY[b.itemId].h }) });
    const z = (b) => b.localOffset[0].z;
    for (const b of stores) {
      const d = below(b);
      if (d && d.itemId === b.itemId) {
        if (P(d).x !== P(b).x || P(d).y !== P(b).y || Math.abs(z(b) - z(d) - STORE_BODY[b.itemId].lift) > 0.05) err(`${name(b.itemId)} ${b.index} 没有正好叠在 ${d.index} 头顶`);
      } else if (d) err(`${name(b.itemId)} ${b.index} 叠在 ${name(d.itemId)} 上`);
      else if (z(b) > 0.05) err(`${name(b.itemId)} ${b.index} 悬空（z=${z(b).toFixed(2)}），下面没有同样的仓`);
      if (d) continue; // 叠在上面的占地和最下面那个一样，只查最下面那个
      const A = sbox(b);
      for (const f of factories) if (boxesOverlap(A, boxByFactory.get(f))) err(`${name(b.itemId)} ${b.index} 与工厂 ${f.index} 碰撞`);
      for (const st of stations) if (Math.abs(A.x - P(st).x) < STATION_HALF + A.w / 2 - EPS && Math.abs(A.y - P(st).y) < STATION_HALF + A.h / 2 - EPS) err(`${name(b.itemId)} ${b.index} 与物流站 ${st.index} 碰撞`);
      for (const o of stores) if (o.index > b.index && !below(o) && boxesOverlap(A, sbox(o))) err(`${name(b.itemId)} ${b.index} 与 ${name(o.itemId)} ${o.index} 碰撞`);
      // 带子从头顶过：一叠最上面那个仓之上 STORE_OVER_Z 层（小型仓实测，大型仓、储液罐按碰撞盒推的），
      // 顶上有物流配送器再加它的高度和 2 层（配送器多高没量，推断）
      let top = b;
      for (let up = stores.find((u) => u.inputObjIdx === top.index && u.itemId === top.itemId); up; up = stores.find((u) => u.inputObjIdx === top.index && u.itemId === top.itemId)) top = up;
      const dist = distributors.find((u) => u.inputObjIdx === top.index);
      const clear = (dist ? z(dist) + 2 : z(top)) + STORE_OVER_Z[b.itemId];
      for (const bt of belts) if (!tankLinked.has(bt.index) && Z(bt) < clear - 1e-6 && Math.abs(P(bt).x - A.x) < A.w / 2 - EPS && Math.abs(P(bt).y - A.y) < A.h / 2 - EPS) err(`传送带 ${bt.index} 压在${name(b.itemId)} ${b.index} 上`);
    }
    for (const d of distributors) {
      const o = below(d);
      if (!o || !isBox(o.itemId)) err(`物流配送器 ${d.index} 下面不是储物仓`);
      else if (stores.some((u) => u.inputObjIdx === o.index && isBox(u.itemId))) err(`物流配送器 ${d.index} 不在那一叠最上面的储物仓顶上`);
      else if (P(o).x !== P(d).x || P(o).y !== P(d).y || Math.abs(z(d) - z(o) - DISTRIBUTOR_LIFT[o.itemId]) > 0.05) err(`物流配送器 ${d.index} 没有正好放在储物仓 ${o.index} 顶上`);
      if (!d.filterId) warnings.push(`物流配送器 ${d.index} 没设管哪种物品`);
    }
    for (const b of belts) {
      for (const [idx, slot] of [[b.outputObjIdx, b.outputToSlot], [b.inputObjIdx, b.inputFromSlot]]) {
        const t = idx >= 0 ? B[idx] : null;
        if (!t || t.itemId !== TANK) continue;
        if (below(t)) err(`传送带 ${b.index} 接在叠在上面的储液罐 ${t.index} 上（只接最下面那个）`);
        const off = TANK_PORT[slot] && turn(t, TANK_PORT[slot]);
        if (!off) err(`传送带 ${b.index} 接在储液罐 ${t.index} 的 ${slot} 号口（位置未知）`);
        else if (Math.abs(t.localOffset[0].x + off[0] - b.localOffset[0].x) > 0.05 || Math.abs(t.localOffset[0].y + off[1] - b.localOffset[0].y) > 0.05) err(`传送带 ${b.index} 接在储液罐 ${t.index} 的 ${slot} 号口，但位置不在口上`);
      }
    }
  }

  // 3d. 出入口接得出去：每个对外的入口、出口至少一个方向能在地面沿直线走出整张图（见 unreachablePorts）
  const ports = unreachablePorts(B, P);
  // 跨线图的一块单独查时不报 opt.joined 里的物品：这些带子拼起来以后接到另一块，不往图外走，拼好的整张另查
  for (const q of ports) if (!opt.joined?.includes(q.itemId)) err(`${q.kind === 'in' ? '入口' : '出口'}传送带 ${q.index}（${name(q.itemId)}）往外接不出去：四个方向沿地面走出图外都被挡住`);
  // 3d'. 普通物流（opt.edgePorts）：出入口通到图外、比别的东西多出一格（见 shortPorts）
  if (opt.edgePorts) for (const q of shortPorts(B, P)) err(`${q.kind === 'in' ? '入口' : '出口'}传送带 ${q.index}（${name(q.itemId)}）没有伸到图外：要比图上别的东西往外多出一格`);
  // 3e. 同一种原料的几个入口在一处（同一边，相邻两个口中间空不超过 3 行），不在一处的记提醒
  for (const [item, es] of ports.entries) {
    if (es.length < 2) continue;
    const ys = es.map((e) => e.y).sort((a, b) => a - b);
    const gap = Math.max(...ys.slice(1).map((y, i) => y - ys[i] - 1));
    if (es.some((e) => e.left) && es.some((e) => !e.left)) warnings.push(`原料「${name(item)}」的入口分在左右两边`);
    else if (gap > 3) warnings.push(`原料「${name(item)}」的入口没挨在一起：相邻两个口中间空了 ${gap} 行`);
  }

  // 4. 分拣器几何：直线、长度 1~3、端点落在所连对象上、槽位与位置一致、不太斜
  const spans = []; // 每根分拣器占的一条（见下面）
  const steepSorters = []; // 赤道上不超过 24°、东西向最窄的格上会超过的
  const closeSorters = []; // 赤道上够长、东西向最窄的格上跨不够的（sorterSpan）
  for (const s of sorters) {
    checkSorterPorts(s, err);
    const [p0, p1] = s.localOffset;
    const dx = p1.x - p0.x;
    const dy = p1.y - p0.y;
    const len = Math.floor(Math.abs(dx) + Math.abs(dy) + 1e-6); // 化工厂下侧落点带 0.284 的小数，长度按整格算
    // 游戏自己存的坐标有一点斜：一般千分之几，精炼厂的参考图里长 2、3 的分拣器斜到 0.017~0.025（game-rules 第 32 条）
    if (Math.abs(dx) > 0.03 && Math.abs(dy) > 0.03) err(`分拣器 ${s.index} 不是直线`);
    if (len < 1 || len > 3 || s.parameters?.length !== len) err(`分拣器 ${s.index} 长度 ${len} 与参数 ${s.parameters?.length} 不符或超出 1~3`);
    const ends = [
      [s.inputObjIdx, s.inputFromSlot, p0, '起点'],
      [s.outputObjIdx, s.outputToSlot, p1, '终点'],
    ];
    for (const [idx, slot, p, which] of ends) {
      const o = B[idx];
      if (!o) {
        err(`分拣器 ${s.index} ${which}没有连接对象`);
        continue;
      }
      if (isBelt(o.itemId)) {
        // 研究站、对撞机的分拣器对齐槽位，带子那头离带子那格的中心最多差 0.4 格（参考蓝图里就是这样接的）
        if (Math.abs(P(o).x - p.x) > 0.45 || Math.abs(P(o).y - p.y) > 0.45) err(`分拣器 ${s.index} ${which}不在所连传送带上`);
        // 带子那头够不够得着那节带子：建好时离带子节点超过 √5 m 会断开（游戏代码）；写在带子下面去「够」高处的带子是行的
        // （实测：带子在 0.5 层、分拣器那头写 0，能贴能取）
        const gap = Math.hypot((p.x - o.localOffset[0].x) * CELL_M, (p.y - o.localOffset[0].y) * CELL_M, (p.z - Z(o)) * LEVEL_M);
        if (gap > SORTER_REACH_M + 1e-6) err(`分拣器 ${s.index} ${which}离所连传送带 ${gap.toFixed(2)} m，建好时会断开（超过 √5 m）`);
      } else if (isBox(o.itemId)) {
        const off = BOX_SLOT[o.itemId][slot] && turn(o, BOX_SLOT[o.itemId][slot]);
        if (!off) err(`分拣器 ${s.index} ${which}接在储物仓 ${o.index} 的 ${slot} 号口（位置未知）`);
        else if (Math.abs(P(o).x + off[0] - p.x) > 0.02 || Math.abs(P(o).y + off[1] - p.y) > 0.02) err(`分拣器 ${s.index} ${which}槽位 ${slot} 与储物仓 ${o.index} 的位置不符`);
        if (P(o).z !== 0) err(`分拣器 ${s.index} ${which}接在叠在上面的储物仓 ${o.index} 上（只接最下面那个）`);
        const guess = '用到了小型储物仓南边两头或东西两边角上的口（5、6、8、9、11 号），口位是照北边推断的，请在游戏里确认';
        if (BOX_SLOT_GUESS[o.itemId].has(slot) && !warnings.includes(guess)) warnings.push(guess);
      } else if (BODY[o.itemId]) {
        const off = BODY[o.itemId].slot[slot] && turn(o, BODY[o.itemId].slot[slot]);
        if (!off) err(`分拣器 ${s.index} ${which}槽位 ${slot} 未知`);
        else if (Math.abs(P(o).x + off[0] - p.x) > 0.01 || Math.abs(P(o).y + off[1] - p.y) > 0.01) err(`分拣器 ${s.index} ${which}槽位 ${slot} 与位置不符`);
      } else err(`分拣器 ${s.index} ${which}连到了不支持的建筑`);
    }
    // 朝向：接带子的那头贴图时照蓝图写的朝向转，接工厂的那头吸到槽位上；两头差超过 30° 游戏报「偏角太大」，整张贴不下（game-rules 第 64 条）
    if (Math.max(Math.abs(dx), Math.abs(dy)) > 0.5) {
      const heads = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 90 : 270) : dy > 0 ? 0 : 180;
      const off = ends.some(([idx], k) => isBelt(B[idx]?.itemId) && Math.abs((((((s.yaw?.[k] ?? s.yaw?.[0] ?? 0) - heads) % 360) + 540) % 360) - 180) > SORTER_MAX_YAW);
      if (off) err(`分拣器 ${s.index} 朝向写反了或写歪了：往 ${heads}° 走，写的是 ${s.yaw?.join('、')}°（游戏报「偏角太大」）`);
    }
    // 斜度：连线和两头朝向的夹角不能超过 24°（游戏报「偏角太大」）。见 sorterTilt。按纬度区查时按那区的格宽（行的位置定了就按那一行），超了报错；不给区时赤道上超了报错，别处会超的提醒
    const wide = placed && (Math.cos(((placed.lo + (p0.y + p1.y) / 2) * 2 * Math.PI) / 1000) * 1000) / placed.cells;
    const tilt = sorterTilt(s, B, wide ?? (zone ? zoneEw : undefined), wide ?? powerEw);
    if (tilt) {
      const deg = zone ? tilt.worst : tilt.equator;
      if (deg > SORTER_MAX_TILT) err(`分拣器 ${s.index} 太斜：两头高差 ${+tilt.dz.toFixed(3)} 层、${deg.toFixed(1)}° > ${SORTER_MAX_TILT}°（游戏报「偏角太大」；实测 0.5 层的带子接长 1 的分拣器到制造台变红）`);
      else if (!zone && tilt.narrow > SORTER_MAX_TILT) steepSorters.push(s.index);
    }
    // 太近：两头跨的格数按当地格宽算，东西向的短分拣器离赤道越远越短（sorterSpan，游戏代码，game-rules 第 64 条）。赤道上就不够的报错；
    // 按纬度区查时那区最窄的格上不够的也报错（贴图全有或全无，一根整张贴不下），不给区时只提醒
    const span = sorterSpan(s, B, zone?.ew, (o, slot) => {
      const t = BODY[o.itemId]?.slot[slot] ?? (isBox(o.itemId) ? BOX_SLOT[o.itemId]?.[slot] : null);
      return t ? turn(o, t) : null;
    });
    if (span) {
      if (span.equator < span.min) err(`分拣器 ${s.index} 太近：两头只跨 ${span.equator.toFixed(2)} 格（游戏要 ${span.min}）`);
      else if (span.narrow < span.min) {
        if (zone) err(`分拣器 ${s.index} 在${zone.name}最窄的格上太近：两头只跨 ${span.narrow.toFixed(2)} 格（游戏要 ${span.min}，东西向的格子变窄、槽位的米数不变）`);
        else closeSorters.push(s.index);
      }
    }
    // 分拣器占的一条：顺着它的方向从一头到另一头（两头都算），横向各 0.25 格；free 是不接在工厂、仓上的那几头（接带子、接站、悬空的）
    const vertical = Math.abs(dx) <= 0.01;
    const W = 0.25 - 1e-6;
    const onBody = (o) => !!o && (!!BODY[o.itemId] || isStore(o.itemId) || o.itemId === DISTRIBUTOR);
    const free = [[p0, B[s.inputObjIdx]], [p1, B[s.outputObjIdx]]].filter(([, o]) => !onBody(o)).map(([q]) => q);
    // 落在所连带子那一格上的那头（顺着分拣器的坐标）：无带流里隔空连远处带子的不算
    const onBelt = [[p0, B[s.inputObjIdx]], [p1, B[s.outputObjIdx]]].filter(([q, o]) => o && isBelt(o.itemId) && Math.abs(P(o).x - q.x) <= 0.45 && Math.abs(P(o).y - q.y) <= 0.45).map(([q]) => (vertical ? q.y : q.x));
    // 贴到游戏里这根中线横向在哪（game-rules 第 62 条）：接工厂、仓的那头吸到槽位上、整根跟着平移，记工厂中心 c 和槽位真实偏移 s（赤道格）；
    // 三列工厂侧面槽写在 ±1 格、游戏里在 ±SIDE_SLOT。两头都不接工厂、仓的照写的位置（c 是它，s 0）
    let lat = null;
    for (const [q, o] of [[p0, B[s.inputObjIdx]], [p1, B[s.outputObjIdx]]]) {
      if (!onBody(o)) continue;
      const c = vertical ? P(o).x : P(o).y;
      let d = (vertical ? q.x : q.y) - c;
      if (BODY[o.itemId] && !BODY[o.itemId].exact && Math.abs(Math.abs(d) - 1) < 0.01) d = Math.sign(d) * SIDE_SLOT;
      lat = { c, s: d };
      break;
    }
    lat ??= { c: vertical ? p0.x : p0.y, s: 0 };
    spans.push(vertical
      ? { idx: s.index, v: true, free, onBelt, lat, x0: p0.x - W, x1: p0.x + W, y0: Math.min(p0.y, p1.y), y1: Math.max(p0.y, p1.y), z0: Math.min(p0.z, p1.z), z1: Math.max(p0.z, p1.z) }
      : { idx: s.index, v: false, free, onBelt, lat, x0: Math.min(p0.x, p1.x), x1: Math.max(p0.x, p1.x), y0: p0.y - W, y1: p0.y + W, z0: Math.min(p0.z, p1.z), z1: Math.max(p0.z, p1.z) });
  }
  if (closeSorters.length) warnings.push(`有 ${closeSorters.length} 根东西向的分拣器在赤道上够长，离赤道远、东西向的格子变窄（或整张转 90° 贴）时两头跨的格数不够，游戏报「太近」、整张贴不下（如分拣器 ${closeSorters.slice(0, 3).join('、')}；游戏代码，game-rules 第 64 条）`);
  if (steepSorters.length) warnings.push(`有 ${steepSorters.length} 根分拣器接在高处的带子上，赤道上不超过 ${SORTER_MAX_TILT}°，离赤道远、东西向的格子变窄（或整张转 90° 贴）时可能太斜贴不上（如分拣器 ${steepSorters.slice(0, 3).join('、')}；实测低纬度 D1 D4 D6 D11 D13 变红）`);
  // 同一列上的两根竖直分拣器：占的格子有重叠（接到同一格带子或交叉）就会碰撞；各接各的带子、哪怕端点上下紧挨或中间隔着带子
  // 都没问题（实测，game-rules 第 1 条）。同一格带子上并排、x 错开 0.8 格的两根（对撞机 1/2 号、6/7 号槽都落在同一格）不碰撞，
  // 参考蓝图里就这么接（第 16 条）。
  // 同向的两条有交（端点挨着也算）就撞：横向差不到 0.5、又接到同一格或交叉（分组不按四舍五入的列，176.4 和 176.6 也比）。
  // 一横一竖的：一根接带子那头（不接工厂的那头）离另一根（中线，含两头）不到 0.5 格才算（无带流里出货分拣器的带子那头和旁边一台侧面
  // 进货分拣器的带子那头只差 0.2 格，用户 2026/12/05 实测撞 b22；接带子那头离上面一台侧面进货分拣器的机器那头 0.22 格，实测撞 a17）；
  // 两根都在工厂那头挨着（制造台角上的 5 号、6 号槽）不算，实测能用的无带蓝图里到处是。
  // 同向的两根从两边伸到带子上（南边那根北头、北边那根南头都落在所连的带子上），接到同一行或交错过去：贴到游戏里两根中线（跟着槽位平移以后，
  // span.lat）在任何格宽下近于 SORTER_FACE_GAP 算撞（gamedata.js 的 faceTooClose；用户 2026/12/09 实测写的错开 0.605 的撞了，
  // 真实只差约 0.40 格，game-rules 第 62 条，界是推断的；12/11 那一对单独摘出来贴又能贴，这条界偏严）；研究站夹带 0.796、同一边并排 0.8 不算。
  // 以前还并上「写的错开不到 0.75 格」，12/11 实测对撞机 −1.6 槽对制造台中间槽（写的 0.6，真实 0.75 m）能贴，去掉了。
  // 撞了返回横向错开的格数和那一行，不撞返回 null
  const faceGap = (a, b) => {
    if (a.v !== b.v || !a.onBelt.length || !b.onBelt.length) return null;
    const d = a.v ? Math.abs(a.x0 - b.x0) : Math.abs(a.y0 - b.y0);
    if (d >= 1.5 || a.z0 >= b.z1 + 0.5 || b.z0 >= a.z1 + 0.5) return null;
    const [L, R] = (a.v ? a.x0 <= b.x0 : a.y0 <= b.y0) ? [a, b] : [b, a];
    if (!faceTooClose(L.lat.c, L.lat.s, R.lat.c, R.lat.s)) return null;
    const [lo, hi] = a.v ? ['y0', 'y1'] : ['x0', 'x1'];
    const [s, n] = a[lo] <= b[lo] ? [a, b] : [b, a];
    if (!(s[lo] < n[lo] - 0.05 && s[hi] < n[hi] - 0.05 && n[lo] <= s[hi] + 1e-6)) return null;
    if (!s.onBelt.some((q) => Math.abs(q - s[hi]) < 0.01) || !n.onBelt.some((q) => Math.abs(q - n[lo]) < 0.01)) return null;
    // 贴下去最近隔多少米（格宽取 FACE_EW 两头）
    const m = Math.min(...FACE_EW.map((k) => Math.abs((R.lat.c - L.lat.c) * k + R.lat.s - L.lat.s))) * CELL_M;
    return { d, m, at: Math.round(s[hi]) };
  };
  // 按 1 格见方的桶找邻居
  const grid = new Map();
  const near = (q, r) => {
    // 点到另一根的中线（一段）的距离；高度差半层以上的不比
    if (q.z <= r.z0 - 0.5 || q.z >= r.z1 + 0.5) return false;
    const [cx, cy] = [Math.min(Math.max(q.x, r.x0 + (r.v ? 0.25 : 0)), r.x1 - (r.v ? 0.25 : 0)), Math.min(Math.max(q.y, r.y0 + (r.v ? 0 : 0.25)), r.y1 - (r.v ? 0 : 0.25))];
    return Math.hypot(q.x - cx, q.y - cy) < 0.5;
  };
  for (const a of spans)
    for (let i = Math.floor(a.x0 - 0.5); i <= Math.floor(a.x1 + 0.5); i++)
      for (let j = Math.floor(a.y0 - 0.5); j <= Math.floor(a.y1 + 0.5); j++) {
        const k = `${i},${j}`;
        for (const b of grid.get(k) ?? []) {
          if (b.seen === a.idx) continue;
          const hit = a.v === b.v ? a.x0 <= b.x1 && b.x0 <= a.x1 && a.y0 <= b.y1 && b.y0 <= a.y1 : a.free.some((q) => near(q, b)) || b.free.some((q) => near(q, a));
          if (!hit) {
            const f = faceGap(a, b);
            if (!f) continue;
            b.seen = a.idx;
            err(`分拣器 ${b.idx} 与 ${a.idx} 从两边伸到 ${a.v ? 'y' : 'x'}=${f.at} 的带子，${a.v ? '东西' : '南北'}写的错开 ${+f.d.toFixed(3)} 格，贴下去跟着槽位挪、最近只隔 ${f.m.toFixed(2)} m（两根要 ${(SORTER_FACE_GAP * CELL_M).toFixed(2)} m），会碰撞`);
            continue;
          }
          b.seen = a.idx;
          err(`分拣器 ${b.idx} 与 ${a.idx} 在 ${a.v && b.v ? `x=${Math.round(a.x0 + 0.25)}` : !a.v && !b.v ? `y=${Math.round(a.y0 + 0.25)}` : `(${Math.round((a.x0 + a.x1) / 2)}, ${Math.round((a.y0 + a.y1) / 2)})`} 接到同一格或交叉，会碰撞`);
        }
        (grid.get(k) ?? grid.set(k, []).get(k)).push(a);
      }

  // 5. 物料语义：沿传送带链传播物品，检查每台工厂的每种原料都有带子供应、产物都有出路
  const carried = new Map(belts.map((b) => [b.index, new Set()]));
  const fromPiler = new Map(); // 集装机 → 它送出的那节带子
  for (const b of belts) if (b.inputObjIdx >= 0 && B[b.inputObjIdx]?.itemId === PILER) {
    if (b.inputFromSlot !== 0) err(`传送带 ${b.index} 应该从集装机的 0 号口出来`);
    fromPiler.set(b.inputObjIdx, b);
  }
  const fromFan = new Map(); // 四向分流器 → 从它出来的那几节带子
  for (const b of belts) if (b.inputObjIdx >= 0 && B[b.inputObjIdx]?.itemId === SPLITTER) (fromFan.get(b.inputObjIdx) ?? fromFan.set(b.inputObjIdx, []).get(b.inputObjIdx)).push(b);
  const rejected = new Set();
  const seed = (b, item, certain = false) => {
    const seen = new Set();
    const heads = [b];
    while (heads.length) {
      let cur = heads.pop(), tail;
      while (cur && !seen.has(cur.index)) {
        seen.add(cur.index);
        if (cur.itemId === PILER) {
          cur = fromPiler.get(cur.index) ?? null; // 集装机只叠层，物品不变
          continue;
        }
        if (cur.itemId === SPLITTER) {
          const outs = fromFan.get(cur.index) ?? [];
          if (outs.length !== 1 || cur.filterId) certain = false;
          heads.push(...outs);
          break;
        }
        if (!isBelt(cur.itemId)) break;
        carried.get(cur.index).add(item);
        tail = cur;
        cur = cur.outputObjIdx >= 0 ? B[cur.outputObjIdx] : null;
      }
      // 进站可收进任一格（第 37 条）。图标、分流去向和中途可能被取走的货都不作堵带证据。
      const st = certain && inlets.get(tail);
      if (!st || (st.itemId === 2104 && item === WARPER)) continue;
      if (st.parameters.storage?.some((x) => x?.itemId === item && x.max !== 0)) continue;
      if (sorters.some((s) => seen.has(s.inputObjIdx) && (!s.filterId || s.filterId === item) && !isRestack(s, B))) continue;
      rejected.add(`物流站 ${st.index} 没有收${name(item)}的货格`);
    }
  };
  // 物流站出站口：带上是那个口对应存储格里的物品
  for (const b of belts) {
    const st = B[b.inputObjIdx];
    if (!st || !isStation(st.itemId)) continue;
    const sl = st.parameters?.slots?.[b.inputFromSlot];
    const item = sl?.storageIdx === 6 && warpers.supplied.has(st) ? WARPER : sl && st.parameters.storage?.[sl.storageIdx - 1]?.itemId;
    if (item) seed(b, item, true);
  }
  for (const b of belts) if (b.parameters?.iconId && b.inputObjIdx === -1) {
    const isHead = !beltInto(b.index);
    if (isHead) seed(b, b.parameters.iconId);
  }
  // 储液罐出来的带：罐里装什么蓝图里不记，按那节带子的图标
  for (const b of belts) if (b.parameters?.iconId && B[b.inputObjIdx]?.itemId === TANK) seed(b, b.parameters.iconId);
  // 储物仓经分拣器放上带的料：一叠里设了过滤的物品，或者顶上配送器管的物品（只有一种时才算）
  const boxItem = (b) => {
    const items = new Set();
    for (let cur = b, n = 0; cur && n < 64; n++) {
      for (const it of cur.parameters?.filters ?? []) if (it) items.add(it);
      const up = B.find((u) => u.inputObjIdx === cur.index && (u.itemId === cur.itemId || u.itemId === DISTRIBUTOR));
      if (up?.itemId === DISTRIBUTOR) {
        if (up.filterId) items.add(up.filterId);
        break;
      }
      cur = up ?? null;
    }
    return items.size === 1 ? [...items][0] : null;
  };
  for (const s of sorters) {
    const src = B[s.inputObjIdx];
    const dst = B[s.outputObjIdx];
    if (src && isBox(src.itemId) && dst && isBelt(dst.itemId)) {
      const it = s.filterId || boxItem(src);
      if (it) seed(dst, it, !!s.filterId);
      else if (!warnings.includes('有储物仓往带上放料，但没设过滤或配送器，不知道放的是什么')) warnings.push('有储物仓往带上放料，但没设过滤或配送器，不知道放的是什么');
    }
    if (src && BODY[src.itemId] && dst && isBelt(dst.itemId)) {
      const r = RECIPES.get(src.recipeId);
      // 带过滤的出料分拣器只拿那一种（有副产物的工厂两根出料各拿各的）
      if (s.filterId) seed(dst, s.filterId, r?.outputs.some((o) => o.id === s.filterId));
      else for (const o of r?.outputs ?? []) seed(dst, o.id, r.outputs.length === 1); // 没配方的工厂后面会单独报
    }
  }
  for (const message of rejected) err(message);
  for (const set of carried.values()) if (set.size > 1) {
    warnings.push(`有传送带同时承载 ${[...set].map(name).join('、')}（应为单品带）`);
    break;
  }
  for (const f of factories) {
    const r = RECIPES.get(f.recipeId);
    if (!r) {
      err(`工厂 ${f.index} 没有配方`);
      continue;
    }
    if (stacked(f)) continue; // 叠在上面的研究站靠下面那台供料
    const fed = new Set();
    let outputs = 0;
    const taken = new Set(); // 出料分拣器拿走的物品（0 = 不过滤，什么都拿）
    for (const s of armsOn(f.index)) {
      if (s.outputObjIdx === f.index && isBelt(B[s.inputObjIdx]?.itemId)) {
        for (const it of carried.get(s.inputObjIdx)) if (!s.filterId || s.filterId === it) fed.add(it);
      }
      if (s.inputObjIdx === f.index) {
        outputs++;
        taken.add(s.filterId || 0);
      }
    }
    for (const inp of r.inputs) if (!fed.has(inp.id)) err(`工厂 ${f.index}（${r.name}）缺原料「${name(inp.id)}」`);
    if (!outputs) err(`工厂 ${f.index}（${r.name}）没有出料分拣器`);
    // 有副产物的配方：每种产物都要有分拣器拿走，否则那种产物堆满后工厂停机
    else if (!taken.has(0)) for (const o of r.outputs) if (!taken.has(o.id)) err(`工厂 ${f.index}（${r.name}）的产物「${name(o.id)}」没有出料分拣器，堆满后会停机`);
  }

  // 反着架在同一条带上的分拣器（rules/restack.js）：只有集装分拣器会叠
  for (const s of sorters) if (s.itemId !== 2014 && isRestack(s, B)) warnings.push(`分拣器 ${s.index} 反着架在一条带上：只有集装分拣器会叠层，别的只是空转`);

  // 5a. 集装机：前后各接一节带子；喷涂机：骑在第 z 层的带子上（地面或高架），背后那格上方第 z + 1 层有增产剂带横穿；
  //     同一格可以上下叠（每台 z 差 2，上一台骑在下一台身上），叠着但脚下没带子的那台什么也喷不到；悬空不行（实测，game-rules 第 28 条）
  for (const p of pilers) {
    if (!beltInto(p.index)) err(`自动集装机 ${p.index} 没有进料带`);
    if (!fromPiler.has(p.index)) err(`自动集装机 ${p.index} 没有出料带`);
    // 带子从集装机头顶过要够高（rules/piler.js 的 PILER_OVER，game-rules 第 54 条）：上游那格、集装机那格、下游那格（机身高的那半边伸到这一格）
    const [dx, dy] = { 0: [0, 1], 90: [1, 0], 180: [0, -1], 270: [-1, 0] }[((Math.round(p.yaw[0] / 90) * 90) % 360 + 360) % 360];
    for (const j of [-1, 0, 1]) {
      for (const b of cellBelts.get(`${P(p).x + j * dx},${P(p).y + j * dy}`) ?? []) {
        if (!beltHitsPiler(j, Z(b))) continue;
        if (j > 0) err(`传送带 ${b.index} 在第 ${Z(b)} 层从自动集装机 ${p.index} 下游那一格头顶过，会撞（最低第 ${PILER_OVER[2]} 层）`);
        else if (j < 0) err(`传送带 ${b.index} 在第 ${Z(b)} 层从自动集装机 ${p.index} 上游那一格头顶过，会撞（最低第 ${PILER_OVER[0]} 层）`);
        else err(`传送带 ${b.index} 在第 ${Z(b)} 层从自动集装机 ${p.index} 头顶过，会撞（最低第 ${PILER_OVER[1]} 层）`);
      }
    }
  }
  for (const c of coaters) {
    const cz = Math.round(P(c).z);
    // 喷涂机那一格头顶：比它骑的带子高 2 层以内不能有带子（rules/coater.js，碰撞盒推的）
    for (const b of cellBelts.get(`${P(c).x},${P(c).y}`) ?? []) if (beltHitsCoater(Z(b) - cz)) err(`传送带 ${b.index} 在第 ${Z(b)} 层从喷涂机 ${c.index} 头顶过，会撞（要比喷涂机脚下的带子高 ${COATER_HEADROOM} 层以上）`);
    const under = cellBelts.get(`${P(c).x},${P(c).y}`)?.find((b) => Math.abs(Z(b) - cz) < 0.05);
    const onCoater = !under && coaters.some((o) => o !== c && P(o).x === P(c).x && P(o).y === P(c).y && Math.round(P(o).z) === cz - 2);
    if (!under && !onCoater) err(`喷涂机 ${c.index} 悬空：第 ${cz} 层脚下既没有传送带，也没有叠在另一台喷涂机上`);
    if (!under && onCoater) {
      warnings.push(`喷涂机 ${c.index} 叠在别的喷涂机上、脚下没有带子，什么也喷不到`);
      continue;
    }
    const yaw = Math.round(c.yaw[0] / 90) * 90 % 360;
    // 喷涂机顺着带子朝下游；倒过来的话机身伸向上游，接物流站时会撞到站（实测，game-rules 第 24 条）
    if (under && ((Math.round((under.yaw?.[0] ?? 0) / 90) * 90 % 360) + 360) % 360 !== (yaw + 360) % 360) err(`喷涂机 ${c.index} 的朝向和脚下传送带的流向不一致（应顺着带子朝下游）`);
    const [dx, dy] = { 0: [0, -1], 90: [-1, 0], 180: [0, 1], 270: [1, 0] }[(yaw + 360) % 360];
    // 压着的 3 格不转弯、不升降，再往外各一格也顺着同一方向进出：转弯、坡道、竖直升降最近只能在第 2 格（实测，game-rules 第 24 条）。
    // 顺着带子的连接往上游、下游各走两格；带子从压着的第一格开头（没有来路）不算错
    if (under) {
      const up = (b) => beltInto(b.index);
      const down = (b) => (isBelt(B[b.outputObjIdx]?.itemId) ? B[b.outputObjIdx] : null);
      const step = (a, b) => P(b).x - P(a).x === -dx && P(b).y - P(a).y === -dy && Math.abs(Z(a) - cz) < 0.05 && Math.abs(Z(b) - cz) < 0.05;
      const a1 = up(under), a2 = a1 && up(a1), b1 = down(under), b2 = b1 && down(b1);
      if (!(a1 && b1 && step(a1, under) && step(under, b1) && (!a2 || step(a2, a1)) && (!b2 || step(b1, b2)))) {
        err(`喷涂机 ${c.index} 压着的 3 格带子要直、在同一层，前后再各一格也要顺着同一方向（转弯、升降最近在第 2 格）`);
      }
    }
    const feed = cellBelts.get(`${P(c).x + dx},${P(c).y + dy}`)?.find((b) => b.localOffset[0].z > cz + 0.5 && b.localOffset[0].z < cz + 1.5);
    if (!feed) err(`喷涂机 ${c.index} 背后那格上方（第 ${cz + 1} 层）没有增产剂带`);
    else if (![...carried.get(feed.index)].some((it) => SPRAYS.has(it))) warnings.includes('喷涂机取料的那条带上不是增产剂') || warnings.push('喷涂机取料的那条带上不是增产剂');
  }

  // 5b. 喷涂覆盖（蓝图里有喷涂机才查）：每根从带子往工厂取料的分拣器，沿带子往上游走到这条带的来源
  // （带头、物流站出站口，或最后一个往带上放料的出料分拣器）之前经过了喷涂机，取的料才算喷过——
  // 工厂产出的东西不带增产，放料口在喷涂机下游、或来源到取料口之间没有喷涂机，料就没喷到。
  // 一台工厂的原料要么全喷过、要么全没喷：只喷一部分时按最低一级算没有效果，喷过的增产剂白耗（BWIKI，game-rules 第 29 条）。
  // 规划器默认每道都喷；量产计算器带来的逐道喷法里不喷的那几组，原料在喷涂机上游取（不喷的工厂原料本来就不喷）
  let feedSorters = 0;
  let unsprayed = 0;
  let mixed = 0;
  let sprayedFactories = 0;
  {
    const coaterAt = new Set(coaters.map((c) => `${P(c).x},${P(c).y},${Math.round(P(c).z)}`)); // 喷涂机骑着的格（分层）
    const prevOf = new Map(); // 带 index -> 上游的带（可能几条汇进来；过集装机接着算）
    for (const b of belts) {
      const n = b.outputObjIdx >= 0 ? B[b.outputObjIdx] : null;
      const to = n && n.itemId === PILER ? fromPiler.get(n.index) : n && isBelt(n.itemId) ? n : null;
      if (!to) continue;
      if (!prevOf.has(to.index)) prevOf.set(to.index, []);
      prevOf.get(to.index).push(b);
    }
    const dumpsOn = new Set(); // 有出料分拣器往上放料的带（工厂刚放上来的料没喷过）
    for (const s of sorters) if (BODY[B[s.inputObjIdx]?.itemId] && isBelt(B[s.outputObjIdx]?.itemId)) dumpsOn.add(s.outputObjIdx);
    const memo = new Map(); // 带 index -> 流出这一节的料是否全喷过
    const fedBy = new Map(); // 工厂 index -> [取的料喷过的分拣器数, 没喷过的分拣器数]
    const sprayedFrom = (idx) => {
      if (memo.has(idx)) return memo.get(idx);
      memo.set(idx, true); // 环上先按喷过算（纯环没有来源，不会有料）
      const b = B[idx];
      let ok;
      if (Math.abs(Z(b) - Math.round(Z(b))) < 0.05 && coaterAt.has(`${P(b).x},${P(b).y},${Math.round(Z(b))}`)) ok = true; // 这一节骑着喷涂机：过了它的料都喷过（半层的带子上没有喷涂机）
      else if (dumpsOn.has(idx)) ok = false;
      else if (b.inputObjIdx >= 0 && isStation(B[b.inputObjIdx]?.itemId)) ok = false; // 从物流站出来的料没喷
      else {
        const ups = prevOf.get(idx);
        ok = ups ? ups.every((u) => sprayedFrom(u.index)) : false; // 带头（边缘入口）进来的料也没喷
      }
      memo.set(idx, ok);
      return ok;
    };
    for (const s of sorters) {
      const src = B[s.inputObjIdx];
      const dst = B[s.outputObjIdx];
      if (!src || !isBelt(src.itemId) || !dst || !BODY[dst.itemId]) continue;
      feedSorters++;
      if (!coaters.length) continue;
      const ok = sprayedFrom(src.index);
      if (!ok) unsprayed++;
      const t = fedBy.get(dst.index) ?? [0, 0];
      t[ok ? 0 : 1]++;
      fedBy.set(dst.index, t);
    }
    for (const [fi, [yes, no]] of fedBy) {
      if (yes && no) {
        mixed++;
        err(`工厂 ${fi} 的原料只喷了一部分（${yes} 根取料分拣器的料过了喷涂机、${no} 根没过）：按最低一级算没有效果，喷过的增产剂白耗`);
      } else if (yes) sprayedFactories++;
    }
    if (coaters.length && !sprayedFactories) warnings.push('蓝图里有喷涂机，但没有一台工厂的原料全喷过（增产剂不起作用）');
  }

  // 6. 供电（蓝图里有电力设施时才查）：设施不压工厂、带子、分拣器；卫星配电站不进物流站身外那一圈；每台工厂、每根分拣器都在覆盖范围内；设施彼此连通
  const SPEC = new Map(Object.entries(POWER).map(([type, s]) => [s.itemId, { ...s, ...powerReach(type) }]));
  const nodes = B.filter((b) => SPEC.has(b.itemId));
  if (nodes.length) {
    const taken = new Set();
    const beltZ = new Map(); // "x,y" → 这一格里带子的高度
    for (const b of belts) {
      const k = `${P(b).x},${P(b).y}`;
      (beltZ.get(k) ?? beltZ.set(k, []).get(k)).push(Z(b));
    }
    for (const s of sorters) {
      const [p0, p1] = s.localOffset;
      for (let y = Math.round(Math.min(p0.y, p1.y)); y <= Math.round(Math.max(p0.y, p1.y)); y++) for (let x = Math.round(Math.min(p0.x, p1.x)); x <= Math.round(Math.max(p0.x, p1.x)); x++) taken.add(`${x},${y}`);
    }
    for (const d of [...pilers, ...coaters]) taken.add(`${P(d).x},${P(d).y}`);
    const labTops = new Set(factories.filter((u) => isLab(u.itemId) && P(u).z > 0).map((u) => `${P(u).x},${P(u).y}`)); // 头顶还有研究站的
    const warnNear = new Set(); // 配电站东西向离物流站太近的（每座配电站、每座站只记一次）
    for (const n of nodes) {
      const s = SPEC.get(n.itemId);
      for (const [x, y] of powerCells(n.itemId, P(n).x, P(n).y)) {
        const what = `${s.name} ${n.index}`;
        // 带子从头顶过要够高（rules/power.js 的 beltHitsPower）
        if (taken.has(`${x},${y}`) || (beltZ.get(`${x},${y}`) ?? []).some((z) => beltHitsPower(n.itemId, z))) err(`${what}压在 (${x},${y}) 的传送带、分拣器或喷涂机/集装机上`);
        for (const st of stations) if (Math.abs(P(st).x - x) <= 3 && Math.abs(P(st).y - y) <= 3) err(`${what}压在物流站 ${st.index} 上`);
        // 站身外 1 格碰撞圈（按 9×9）只挡卫星配电站，电力感应塔可以贴着站身（实测，game-rules 第 19 条）
        else if (n.itemId === 2212 && Math.abs(P(st).x - x) <= STATION_CLEAR && Math.abs(P(st).y - y) <= STATION_CLEAR) err(`${what}离物流站 ${st.index} 太近（站身外还有 1 格碰撞圈）`);
        // 东西向隔 6 格这种：赤道附近能放，离赤道远了东西向格子变窄会撞（实测，game-rules 第 39 条）；不知道贴在哪个纬度，记提醒（规划器不这么摆，gamedata.js 的 STATION_EW）
        else if (!zone && n.itemId === 2212 && Math.abs(P(st).x - x) <= STATION_EW.x && Math.abs(P(st).y - y) <= STATION_EW.y) warnNear.add(`${what}离物流站 ${st.index} 东西向太近：离赤道远了东西向格子变窄会撞（用户实测回归线下东西隔 6、南北错开 4 行以内的撞）`);
        for (const i of factoryIndicesAt(x, y)) if (inBox(facBoxes[i], x, y)) err(`${what}与工厂 ${factories[i].index} 碰撞`);
        for (const b of stores) {
          if (b.inputObjIdx >= 0) continue;
          const w = yawOf(b) % 180 ? STORE_BODY[b.itemId].h : STORE_BODY[b.itemId].w;
          const h = yawOf(b) % 180 ? STORE_BODY[b.itemId].w : STORE_BODY[b.itemId].h;
          if (Math.abs(P(b).x - x) < w / 2 - EPS && Math.abs(P(b).y - y) < h / 2 - EPS) err(`${what}压在${name(b.itemId)} ${b.index} 上`);
        }
      }
      // 卫星配电站的顶盘（5.49 格见方、离地 6~7 m）比底座宽：离中心 2 格那一圈里，高度落在顶盘那一截（4.18~5.27 层）的带子会撞
      // （实测：顶盘底下 4 层能放、4.5 层撞，game-rules 第 38 条）。按纬度区查时东西向格子变窄，顶盘盖得更远（gamedata.js 的 diskReach，同规划器）
      if (n.itemId === 2212) {
        const R = diskReach(zoneEw);
        for (let x = P(n).x - R.x; x <= P(n).x + R.x; x++)
          for (let y = P(n).y - R.y; y <= P(n).y + R.y; y++) {
            if (Math.max(Math.abs(x - P(n).x), Math.abs(y - P(n).y)) < SUBSTATION_DISK.reach) continue; // 3×3 里面上面查过了
            if ((beltZ.get(`${x},${y}`) ?? []).some(inDiskBand)) err(`卫星配电站 ${n.index} 的顶盘撞上 (${x},${y}) 的高架带（顶盘离地 6~7 m，那圈的带子要低于 4.18 层或高于 5.27 层）`);
          }
      }
      // 卫星配电站 3×3 和工厂碰撞体之间要再隔开的距离（实测，gamedata.js 的 substationPad 的 margin）。间隔按工厂自己的朝向，转了方向的蓝图跟着转
      if (n.itemId === 2212) for (const f of factories) {
        if (P(f).z > 0) continue; // 叠起来的研究站只看最底下那台
        const stacked = isLab(f.itemId) && labTops.has(`${P(f).x},${P(f).y}`);
        const m = substationPad({ kind: BODY[f.itemId].kind, levels: stacked ? 2 : 1 }).margin;
        if (!m) continue;
        const r = padByYaw(boxByFactory.get(f), yawOf(f), m); // 间隔按工厂自己的朝向转（rules/power.js）
        const sx = P(n).x, sy = P(n).y;
        if (sx - 1.5 < r.x1 - EPS && r.x0 < sx + 1.5 - EPS && sy - 1.5 < r.y1 - EPS && r.y0 < sy + 1.5 - EPS) {
          err(`卫星配电站 ${n.index} 离工厂 ${f.index} 太近（实测：化工厂左边和下沿、叠层研究站四周不能紧贴，对撞机左边和下面要隔 2 格、右边和上面隔 1 格，原油精炼厂左右和北边要隔 2 格、南边隔 1 行）`);
        }
      }
    }
    warnings.push(...warnNear);
    // 供电设施之间的最小间距（实测，gamedata.js 的 powerGap）。两座配电站按顶盘（game-rules 第 41 条）：东西、南北都不到 6 格的任何纬度都碰，
    // 记错；东西隔 6 的赤道上能放、离赤道远了会碰，记提醒（规划器要南北隔 6 或东西隔 7，gamedata.js 的 powerApart）
    let poleFar = null; // 不按区查时离赤道远了不够 3.5 m 的最早那对
    let poleFarN = 0;
    const poleRows = bp.areas.length === 1 ? bp.areas[0].size.y : bp.dragBoxSize.y;
    for (let i = 0; i < nodes.length; i++)
      for (let j = i + 1; j < nodes.length; j++) {
        const [a, b] = [nodes[i], nodes[j]];
        const dx = Math.abs(P(a).x - P(b).x);
        const dy = Math.abs(P(a).y - P(b).y);
        const who = `${SPEC.get(a.itemId).name} ${a.index} 和 ${SPEC.get(b.itemId).name} ${b.index}`;
        if (a.itemId === 2212 && b.itemId === 2212) {
          if (dx < SUBSTATION_GAP && dy < SUBSTATION_GAP) err(`${who} 离得太近（顶盘相碰：中心要东西或南北隔 ${SUBSTATION_GAP} 格以上）`);
          else if (!zone && dx < SUBSTATION_EW && dy < SUBSTATION_GAP) warnings.push(`${who} 东西向离得近：离赤道远了东西向格子变窄，顶盘会碰（东西隔 ${SUBSTATION_EW} 或南北隔 ${SUBSTATION_GAP} 格才保险）`);
          continue;
        }
        const g = powerGap(a.itemId, b.itemId);
        if (dx * dx + dy * dy < g * g - 1e-9) err(`${who} 离得太近（中心至少隔 ${+g.toFixed(2)} 格）`);
        // 两根电线杆之间 3.5 m（game-rules 第 41 条，12/11 实测）：按纬度区查时按那区最窄的格记错；不按区时赤道上都不够记错，离赤道远了不够的攒成一条提醒
        else if (!poleApart(dx, dy, zone ? zoneEw : 1)) err(`${who} 离得太近（${zone ? `按${zone.name}最窄的格` : '赤道上'}不到 ${POLE_M} m，游戏要求电线杆之间至少 ${POLE_M} m，整张贴不上）`);
        else if (!zone) {
          const deg = poleFailDeg(dx, dy, poleRows);
          if (deg != null && (!poleFar || deg < poleFar.deg)) poleFar = { deg, who, dx, dy };
          if (deg != null) poleFarN++;
        }
      }
    if (poleFar) warnings.push(`${poleFarN} 对电线杆离赤道远了不到 ${POLE_M} m：约 ${poleFar.deg}° 往北贴不上（比如${poleFar.who}，东西隔 ${poleFar.dx}、南北隔 ${poleFar.dy}）`);
    // 覆盖、连通：按纬度区查时东西向的格比赤道宽（powerEw），按椭圆判
    // opt.sharedPower：跨线图的一区，线边的由对面那区的设施供电，覆盖、连通由 crossPower 按整张图查（plan/crossplan.js 的 checkCross），这里不查
    const covered = (pt) => opt.sharedPower || nodes.some((n) => (powerEw * (P(n).x - pt.x)) ** 2 + (P(n).y - pt.y) ** 2 <= SPEC.get(n.itemId).cover ** 2);
    // 拆区时也照常报错，另记位置供整图按球面距离逐台复核。
    const uncovered = (msg) => {
      if (errors.length < cap) powerErrors?.push(errors.length);
      err(msg);
    };
    for (const f of factories) if (!covered(P(f))) uncovered(`工厂 ${f.index} 不在供电范围内`);
    for (const st of stations) if (!covered(P(st))) uncovered(`物流站 ${st.index} 不在供电范围内`);
    for (const d of [...pilers, ...coaters]) if (!covered(P(d))) uncovered(`${d.itemId === PILER ? '自动集装机' : '喷涂机'} ${d.index} 不在供电范围内`);
    for (const d of distributors) if (!covered(P(d))) uncovered(`物流配送器 ${d.index} 不在供电范围内`); // 推断：给配送运输机充电要电（参数里有最大充能功率）
    // 分拣器按取料端判（第一个坐标；游戏的用电插头在建筑位置上，分拣器的位置是取料端，docs/game-rules.md 第 33 条）
    for (const s of sorters) if (!covered(s.localOffset[0])) uncovered(`分拣器 ${s.index} 取料那头不在供电范围内`);
    const seen = new Set([0]);
    const st = [0];
    while (st.length) {
      const a = nodes[st.pop()];
      nodes.forEach((b, j) => {
        const l = Math.max(SPEC.get(a.itemId).link, SPEC.get(b.itemId).link);
        if (!seen.has(j) && (powerEw * (P(a).x - P(b).x)) ** 2 + (P(a).y - P(b).y) ** 2 <= l * l) {
          seen.add(j);
          st.push(j);
        }
      });
    }
    if (seen.size < nodes.length && !opt.sharedPower) warnings.push('电力设施没有连成一张网');
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    stats: { latitude: latStats, width: bp.dragBoxSize.x, height: bp.dragBoxSize.y, buildings: B.length, monitors: B.filter((b) => b.itemId === 2030).length, factories: factories.length, belts: belts.length, sorters: sorters.length, power: nodes.length, stations: stations.length, pilers: pilers.length, coaters: coaters.length, feedSorters, unsprayed: coaters.length ? unsprayed : null, mixed: coaters.length ? mixed : null, sprayedFactories: coaters.length ? sprayedFactories : null },
  };
}
