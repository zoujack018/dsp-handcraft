// 炮阵（消耗页）：高斯机枪塔、高频激光塔、聚爆加农炮、磁化电浆炮、导弹防御塔排成整齐的方阵，一座物流站出一条弹药带喂每一台。不走排产线的搜索。
//
// 弹药怎么进炮（游戏代码 0.10.35）：分拣器放不进炮塔——PlanetFactory.InsertInto 没有炮塔这一支（EFactoryIOTargetType 也没有炮塔），
//   炮塔预制体的 SlotConfig 没有 insertPoses（out/colliders 同一套办法从 resources.assets 读的）。炮塔是「骑带」的建筑（addonType = Belt，
//   同喷涂机）：建好时找脚下那节带子（PlanetFactory.OnAddonBuilt：带子离炮中心不到 1 m、离炮的骑带线不到 0.3 m），
//   以后每帧从那节带子上取这一类弹药，手里不满 5 个就取（TurretComponent.BeltUpdate、ItemProto.turretNeeds）。战场分析基站不给炮补弹药。
//   所以这里炮直接骑在弹药带上，不放分拣器。
// 骑带线（SlotConfig.addonAreaCol）：四种用弹药的炮都在炮中心、沿炮自己的东西向（朝向 0 时正东西），所以炮朝向 0、带子东西向走过炮中心那一格。
//   贴蓝图时离骑带线不到 0.3 m、沿线在 ±3 × addonAreaSize.z 以内的带子不算撞这台炮（BuildTool_BlueprintPaste.AddonPass）；
//   朝向 0 的炮离开赤道也不会「太歪」（GetReshapeData 只看炮的正前方和东西向的夹角，正北时为 0）。
// 激光塔不用弹药，只排炮和供电，不放站和带子。
//
// 排法：物流站在西南角，弹药带从站东面中间的口（10 号）出来往东走，到头拐上下一排往西……蛇形来回（同弹射器阵列）；每排一条带，
//   炮都骑在带上、各排的炮东西对齐成一列一列。东西间距：炮的建造盒东西宽 ÷ 那一片最窄的格宽，取整往上；南北：建造盒南北宽，取整往上。
//   供电：电力感应塔或卫星配电站放在两排之间的「供电行」里（那一行南北让开两排炮的建造盒），每隔几排一行，挑最省地方、盖得住每台炮和物流站的那种。
// 建造盒（out/colliders，模型 374 / 373 / 375 / 408 / 407，格；第 35 条：贴图时两两做盒相交，没有余量）。
// 炮之间没有别的间距规则：磁化电浆炮（3004，Plasma）只和近程电浆塔（3010）要隔 10.5 m（BuildTool_BlueprintPaste 的 PlasmaTooClose）。
// 射速、用电（预制体 TurretDesc、PowerDesc，2026/12/08 从游戏 resources.assets 读的）：
//   每秒发数 = ROF × 60 × muzzleCount ÷ (roundInterval + muzzleInterval × (muzzleCount − 1))（TurretDesc 的注释，Shoot_* 每发 bulletCount 减 1）；
//   一个弹药打几发 = 弹药的 HpMax（ItemProto，TurretComponent.SetNewItem / LoadAmmo；喷了增产剂多 12.5% / 20% / 25%，这里不喷）。
//   开火时按 workEnergyPerTick 用电（锁定目标时），不开火按 idleEnergyPerTick；超新星时到 6 倍，不算。
import { toStr, fromStr } from '../vendor/codec/parser.js';
import { GAME_VERSION } from '../emit/blueprint.js';
import { powerReach, CELL_M } from '../plan/power.js';
import { SUB, TESLA, BELTS, optionsOf, greedy, within, fits, records, zoneOpt, zoneNote } from './common.js';
import { BOXES, BELT_R, NODE_GAP, isBelt, isStation, beltZ } from './check.js';
import { STATION_PORT_AT } from '../rules/station.js';

/** 弹药（ItemProto：AmmoType、HpMax 一个打几发） */
export const AMMO = {
  1601: { name: '机枪弹箱', type: 'bullet', shots: 30 },
  1602: { name: '钛化弹箱', type: 'bullet', shots: 30 },
  1603: { name: '超合金弹箱', type: 'bullet', shots: 30 },
  1604: { name: '炮弹组', type: 'cannon', shots: 12 },
  1605: { name: '高爆炮弹组', type: 'cannon', shots: 12 },
  1606: { name: '晶石炮弹组', type: 'cannon', shots: 12 },
  1607: { name: '等离子胶囊', type: 'plasma', shots: 10 },
  1608: { name: '反物质胶囊', type: 'plasma', shots: 10 },
  1609: { name: '导弹组', type: 'missile', shots: 24 },
  1610: { name: '超音速导弹组', type: 'missile', shots: 24 },
  1611: { name: '引力导弹组', type: 'missile', shots: 24 },
};

/**
 * 五种炮（TurretDesc、PowerDesc、SlotConfig、建造盒）：model 模型号（物品表 ModelIndex），ammo 吃的弹药（第一种最低档，默认），
 * fire 每秒发数，workMW / idleMW 开火 / 待机用电，vs 手放时的攻击设置（BuildTool_Click：vsCaps，带轨道和太空的 &= 207，加农炮 &= 11），
 * caps 能打哪几层（vsCaps），line 骑带线沿线半长（m，3 × addonAreaSize.z），boxes 建造盒（朝向 0，格；y 北，z 高）
 */
export const TURRETS = {
  3001: {
    id: 3001, model: 374, name: '高斯机枪塔', ammo: [1601, 1602, 1603], fire: 6, workMW: 0.21, idleMW: 0.009, caps: 15, vs: 15, line: 3.774,
    boxes: [{ x: 0, y: 0, hx: 1.5518, hy: 1.5518, z0: -0.0397, z1: 3.5413 }],
  },
  3002: {
    id: 3002, model: 373, name: '高频激光塔', ammo: [], fire: 0, workMW: 3, idleMW: 0.12, caps: 15, vs: 15, line: 0,
    boxes: [
      { x: 0, y: 0.1989, hx: 1.5916, hy: 2.1487, z0: 1.5916, z1: 5.7298 },
      { x: 0, y: 0.1989, hx: 2.1487, hy: 1.5916, z0: 1.5916, z1: 5.7298 },
      { x: 0, y: 0, hx: 1.1937, hy: 1.3131, z0: -0.4376, z1: 1.5518 },
    ],
  },
  3003: {
    id: 3003, model: 375, name: '聚爆加农炮', ammo: [1604, 1605, 1606], fire: 1, workMW: 0.75, idleMW: 0.03, caps: 15, vs: 11, line: 7.548,
    boxes: [
      { x: 0, y: -0.7958, hx: 0.7958, hy: 3.0638, z0: 2.7456, z1: 3.9392 },
      { x: 0, y: -0.7958, hx: 3.0638, hy: 0.7958, z0: 2.7456, z1: 3.9392 },
      { x: 0, y: 1.6314, hx: 2.3078, hy: 1.2335, z0: -0.3183, z1: 0.6367 },
      { x: 0, y: -1.6314, hx: 2.3078, hy: 1.2335, z0: -0.3183, z1: 0.6367 },
      { x: 0, y: -0.4775, hx: 1.9895, hy: 1.1937, z0: 0.6367, z1: 2.7057 },
    ],
  },
  3004: {
    id: 3004, model: 408, name: '磁化电浆炮', ammo: [1607, 1608], fire: 1, workMW: 1.68, idleMW: 0.084, caps: 240, vs: 192, line: 7.548,
    boxes: [
      { x: 0, y: 0, hx: 0.7958, hy: 4.7748, z0: 3.979, z1: 5.5706 },
      { x: 0, y: 0, hx: 4.7748, hy: 0.7958, z0: 3.979, z1: 5.5706 },
      { x: 0, y: 0, hx: 3.223, hy: 3.223, z0: 0.756, z1: 7.3612 },
      { x: 0, y: -1.7508, hx: 3.1832, hy: 1.3529, z0: -0.4376, z1: 0.756 },
      { x: 0, y: 1.7508, hx: 3.1832, hy: 1.3529, z0: -0.4376, z1: 0.756 },
    ],
  },
  3005: {
    id: 3005, model: 407, name: '导弹防御塔', ammo: [1609, 1610, 1611], fire: 2.5, workMW: 0.6, idleMW: 0.018, caps: 255, vs: 207, line: 7.8,
    boxes: [
      { x: 0, y: 0, hx: 0.7958, hy: 2.5863, z0: 3.7005, z1: 4.8941 },
      { x: 0, y: 0, hx: 2.5863, hy: 0.7958, z0: 3.7005, z1: 4.8941 },
      { x: 0, y: 0, hx: 2.3874, hy: 2.3874, z0: 1.0743, z1: 3.7005 },
      { x: 0, y: 1.4324, hx: 2.3874, hy: 1.0345, z0: -0.4019, z1: 1.0703 },
      { x: 0, y: -1.4324, hx: 2.3874, hy: 1.0345, z0: -0.4019, z1: 1.0703 },
    ],
  },
};
const AMMO_TYPE = { 3001: 'bullet', 3003: 'cannon', 3004: 'plasma', 3005: 'missile' };
const LASER = 3002;
/** 攻击设置（蓝图参数第 2 个数，VSLayerMask）拆成每层 2 位：地面、低空、轨道、太空 */
const vsArray = (raw) => [raw & 3, (raw >> 2) & 3, (raw >> 4) & 3, (raw >> 6) & 3];
const vsRaw = (a) => (Array.isArray(a) ? (a[0] & 3) + ((a[1] & 3) << 2) + ((a[2] & 3) << 4) + ((a[3] & 3) << 6) : Number(a) || 0);

/** 每台全开火每分钟吃几个弹药（不喷增产剂） */
export const ammoPerMin = (turretId, ammoId) => {
  const T = TURRETS[turretId];
  const A = AMMO[ammoId];
  return T && A && T.fire ? (T.fire * 60) / A.shots : 0;
};

const ALL_BOXES = { ...BOXES, ...Object.fromEntries(Object.values(TURRETS).map((T) => [T.id, T.boxes])) };
/** 建筑转到它的朝向后的建造盒（同 check.js 的 boxesOf，多认五种炮） */
const boxesOf = (b) => {
  const list = ALL_BOXES[b.itemId];
  const t = ((Math.round(b.yaw?.[0] ?? 0) % 360) + 360) % 360;
  if (!t) return list;
  return list.map((p) => {
    const [x, y] = t === 90 ? [p.y, -p.x] : t === 180 ? [-p.x, -p.y] : [-p.y, p.x];
    const [hx, hy] = t % 180 ? [p.hy, p.hx] : [p.hx, p.hy];
    return { ...p, x, y, hx, hy };
  });
};
/** 两座建筑（{ itemId, yaw, x, y }）的建造盒在东西向格宽 ratio 下撞不撞 */
function solidsHit(a, b, ratio) {
  return boxesOf(a).some((p) => boxesOf(b).some((q) =>
    Math.abs((a.x - b.x) * ratio + p.x - q.x) < p.hx + q.hx && Math.abs(a.y + p.y - b.y - q.y) < p.hy + q.hy && p.z0 < q.z1 && q.z0 < p.z1));
}
/** 带子（球心离地 bz 格）压不压在建筑 a 上 */
function beltHit(a, t, ratio, bz = 0.2 / CELL_M) {
  return boxesOf(a).some((p) =>
    Math.abs((a.x - t.x) * ratio + p.x) < p.hx + BELT_R && Math.abs(a.y + p.y - t.y) < p.hy + BELT_R && p.z0 < bz + BELT_R && bz - BELT_R < p.z1);
}

const PORT = { slot: 10, dx: STATION_PORT_AT[10][0] }; // 站东面中间的口：口上那节带子在站中心东边 2 格
const STATION_HALF = 3.1832; // 物流站十字的半长（格）
const NODE = { tesla: { id: TESLA, model: 44, name: '电力感应塔' }, substation: { id: SUB, model: 68, name: '卫星配电站' } };

/** 命令行的默认：高斯机枪塔、极速带、星际站出货叠 4 层、电力感应塔、赤道（网页照左栏和顶上的选项传） */
const DEFAULTS = { turret: 3001, ammo: null, count: null, grid: null, belt: 3, sorter: 2013, station: 'ils', pile: 4, power: 'tesla', warper: false, zone: 'equator', maxWidth: null, maxHeight: null, maxAspect: null };

/**
 * 一种炮在这片纬度下的几何：px 东西间距、hx 东西半宽、top / bot 建造盒南北上下沿（离炮中心）、d0 两排之间（不放供电）南北隔几格、
 * lane 放供电的那种：{ oy 供电设施离下面那排几格, d 两排隔几格 }（不放供电为 null）
 */
function geometry(T, o) {
  const ew = o.zone.ew;
  const hx = Math.max(...T.boxes.map((p) => Math.abs(p.x) + p.hx));
  const top = Math.max(...T.boxes.map((p) => p.y + p.hy));
  const bot = Math.min(...T.boxes.map((p) => p.y - p.hy));
  const px = Math.ceil((2 * hx + 0.02) / ew);
  const d0 = Math.ceil(top - bot + 0.02);
  let lane = null;
  if (o.power) {
    const N = BOXES[NODE[o.power].id];
    let up = 0;
    let down = 0;
    for (const p of T.boxes) for (const n of N) {
      if (!(p.z0 < n.z1 && n.z0 < p.z1)) continue;
      up = Math.max(up, p.y + p.hy - (n.y - n.hy));
      down = Math.max(down, n.y + n.hy - (p.y - p.hy));
    }
    // 供电设施和带子的球也不能碰（供电行里没有带子，只防万一）
    up = Math.max(up, BELT_R + Math.max(...N.map((n) => n.hy - n.y)));
    const d = Math.max(d0, Math.ceil(up + down + 0.04));
    // 放在能放的那一段中间，取到 0.5 格
    const lo = up + 0.02;
    const hi = d - down - 0.02;
    const mid = Math.round(((lo + hi) / 2) * 2) / 2;
    lane = { oy: mid >= lo && mid <= hi ? mid : +((lo + hi) / 2).toFixed(3), d };
  }
  // 喂料带的西头、东头离炮的格数：带子的球让开炮的建造盒（拐弯那一竖不在骑带线上）
  const end = Math.ceil((hx + BELT_R + 0.01) / ew);
  return { px, hx, top, bot, d0, lane, end };
}

/**
 * 一张图的排法：rows 排、每排 cols 列，共 n 台（最后一排顺着带子先到的那几个位）；k 每隔几排放一行供电（0 不放）。
 * 返回 { ys 每排的 y, lanes 供电行的 y, units: [{ x, y, r }], path 带子每一格（激光塔为空）, xL, xR }
 */
function layout(n, rows, cols, k, G, o, laser) {
  const ew = o.zone.ew;
  const ys = [0];
  const lanes = [];
  const isLane = (g) => k > 0 && g % k === 0;
  for (let g = 0; g < rows - 1; g++) {
    if (isLane(g)) lanes.push(ys[g] + G.lane.oy);
    ys.push(ys[g] + (isLane(g) ? G.lane.d : G.d0));
  }
  if (k > 0 && rows === 1) lanes.push(G.lane.oy); // 只有一排：供电行放在这排北边
  // 第一列：让开站身（十字的半长）和单数排往北拐的那一竖带子（x = 站口）
  const x1 = laser ? 0 : Math.max(Math.ceil((STATION_HALF + G.hx + 0.01) / ew), PORT.dx + G.end);
  const xs = Array.from({ length: cols }, (_, c) => x1 + G.px * c);
  const units = [];
  for (let r = 0; r < rows && units.length < n; r++) {
    const order = r % 2 === 0 || laser ? xs : [...xs].reverse();
    for (const x of order) {
      if (units.length >= n) break;
      units.push({ x, y: ys[r], r });
    }
  }
  const xL = PORT.dx;
  const xR = xs.at(-1) + G.end;
  const path = [];
  if (!laser) {
    const last = Math.max(...units.map((u) => u.r));
    const lastXs = units.filter((u) => u.r === last).map((u) => u.x);
    for (let r = 0; r <= last; r++) {
      const y = ys[r];
      const east = r % 2 === 0;
      const from = east ? xL : xR;
      let to = east ? xR : xL;
      if (r === last) to = east ? Math.max(...lastXs) + G.end : Math.min(...lastXs) - G.end;
      const step = east ? 1 : -1;
      for (let x = from; east ? x <= to : x >= to; x += step) path.push([x, y, 0]);
      if (r < last) for (let y1 = y + 1; y1 < ys[r + 1]; y1++) path.push([to, y1, 0]);
    }
  }
  return { rows, cols, k, ys, lanes, units, path, xs, xL, xR, n: units.length };
}

/** 外框（宽、高、左下角）：站 7×7、带子、炮和供电设施的建造盒（东西按格宽放大） */
function extent(L, T, o, laser, nodes = []) {
  const ew = o.zone.ew;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const at = (xa, xb, ya, yb) => {
    x0 = Math.min(x0, Math.floor(xa + 1e-9));
    y0 = Math.min(y0, Math.floor(ya + 1e-9));
    x1 = Math.max(x1, Math.ceil(xb - 1e-9));
    y1 = Math.max(y1, Math.ceil(yb - 1e-9));
  };
  const box = (id, x, y) => {
    for (const p of ALL_BOXES[id]) at(x + (p.x - p.hx) / ew, x + (p.x + p.hx) / ew, y + p.y - p.hy, y + p.y + p.hy);
  };
  if (!laser) at(-3, 3, -3, 3);
  for (const [x, y] of L.path) at(x, x, y, y);
  for (const u of L.units) box(T.id, u.x, u.y);
  // 供电行：还没选位置时按整行算高度（宽不变）
  const N = o.power ? NODE[o.power].id : null;
  if (N) {
    if (nodes.length) for (const q of nodes) box(N, q.x, q.y);
    else for (const y of L.lanes) for (const p of ALL_BOXES[N]) at(x0, x0, y + p.y - p.hy, y + p.y + p.hy);
  }
  return { width: x1 - x0 + 1, height: y1 - y0 + 1, x0, y0 };
}

/**
 * 供电：供电行里每隔几格一个候选位（彼此够 3.5 m、卫星配电站顶盘不碰），再加站边上几个；去掉撞炮、站、带子的；
 * 贪心盖住每台炮和物流站、连成一张网（common.js 的 greedy）。不放供电返回 []；补不全返回 null
 */
function placePower(L, T, o, laser) {
  if (!o.power) return [];
  const ew = o.zone.ew;
  const N = NODE[o.power];
  const { cover, link } = powerReach(o.power);
  const solid = [...L.units.map((u) => ({ itemId: T.id, yaw: [0], x: u.x, y: u.y })), ...(laser ? [] : [{ itemId: 2104, yaw: [0], x: 0, y: 0 }])];
  const belts = L.path.map(([x, y]) => ({ x, y }));
  const node = (x, y) => ({ itemId: N.id, yaw: [0], x, y });
  const clash = (a, b) => [1, ew].some((r) => Math.hypot((a.x - b.x) * r, a.y - b.y) < NODE_GAP + 0.01 || solidsHit(node(a.x, a.y), node(b.x, b.y), r));
  const free = (c) => {
    const q = node(c.x, c.y);
    for (const r of [1, ew]) {
      for (const s of solid) if (Math.abs(s.x - c.x) * r < 14 && Math.abs(s.y - c.y) < 14 && solidsHit(q, s, r)) return false;
      for (const t of belts) if (Math.abs(t.x - c.x) * r < 4 && Math.abs(t.y - c.y) < 4 && beltHit(q, t, r)) return false;
    }
    return true;
  };
  // 同一行里的间距：够 3.5 m，卫星配电站还要顶盘（5.49 格见方）不碰
  const nb = BOXES[N.id];
  const wide = Math.max(...nb.map((p) => 2 * p.hx));
  const step = Math.ceil(Math.max(NODE_GAP, o.power === 'substation' ? wide : 0) / ew + 0.02);
  const xa = Math.min(...L.xs) - G_PAD;
  const xb = Math.max(...L.xs) + G_PAD;
  const cands = [];
  for (const y of L.lanes) for (let x = xa; x <= xb; x += 1) {
    const c = { x, y };
    if (!free(c)) continue;
    if (cands.some((d) => d.y === y && Math.abs(d.x - x) < step)) continue;
    cands.push(c);
  }
  if (!laser) {
    // 站边上：北、南、西各几个（离站中心 5~7 格），和供电行里的不冲突才要
    for (const [x, y] of [[0, 5], [0, 6], [0, 7], [0, -5], [0, -6], [0, -7], [-5, 0], [-6, 0], [-7, 0], [-8, 0]]) {
      const c = { x, y };
      if (free(c) && !cands.some((d) => clash(c, d))) cands.push(c);
    }
  }
  const targets = [...L.units.map((u) => ({ x: u.x, y: u.y, own: null })), ...(laser ? [] : [{ x: 0, y: 0, own: null }])];
  // 先粗查：每个要供电的点附近都有候选位，没有就不用跑贪心
  const near = within(cands, cover);
  if (targets.some((t) => !near(t).length)) return null;
  const got = greedy(targets, cands, [], cover, link);
  if (!got) return null;
  const picked = got.map((i) => cands[i]);
  for (let i = 0; i < picked.length; i++) for (let j = i + 1; j < picked.length; j++) if (clash(picked[i], picked[j])) return null;
  return picked;
}
const G_PAD = 3; // 供电行的候选位往东西两头各多试几格

/** 每隔几排放一行供电，从稀到密试（供电覆盖半径能管到的排数为上限） */
function laneSteps(G, o) {
  if (!o.power) return [0];
  const { cover } = powerReach(o.power);
  const kmax = Math.max(1, Math.min(12, Math.floor((2 * cover) / G.d0)));
  return Array.from({ length: kmax }, (_, i) => kmax - i);
}

/**
 * 炮阵。选项见 DEFAULTS：turret 炮（3001~3005）、ammo 弹药（不给用那种炮最低一档）、grid { cols, rows } 正好排 cols 列（东西向每排几座）× rows 排，
 * 不给 grid 给 count 按台数挑形状（近 16:9、在纬度带以内，一张放不下分几份粘贴，返回其中一份）；belt、sorter（不用：分拣器放不进炮，留着和别的阵列同一套选项）、
 * station 'ils' | 'pls'、pile 站出货叠几层、power 'tesla' | 'substation' | ''、warper、zone 建设纬度、maxWidth / maxHeight / maxAspect、title。
 */
export function turretArray(opts = {}) {
  const o = optionsOf(DEFAULTS, opts);
  o.spray = 0;
  const T = TURRETS[Number(o.turret)];
  if (!T) throw new Error(`不认识的炮：${o.turret}（有 ${Object.keys(TURRETS).join('、')}）`);
  const laser = T.id === LASER;
  const ammo = laser ? null : o.ammo == null ? T.ammo[0] : Number(o.ammo);
  if (!laser && !T.ammo.includes(ammo)) throw new Error(`${T.name}不吃${AMMO[ammo]?.name ?? ammo}，能吃：${T.ammo.map((a) => AMMO[a].name).join('、')}`);
  o.zone = zoneOpt(o.zone);
  const z = o.zone;
  o.maxHeight = Math.min(o.maxHeight ?? Infinity, z.rows ?? Infinity);
  o.maxWidth = Math.min(o.maxWidth ?? Infinity, z.cells ?? Infinity);
  const G = geometry(T, o);
  const perMin = laser ? 0 : ammoPerMin(T.id, ammo);
  const belt = BELTS[o.belt];
  const beltMin = belt.perMin * o.pile;
  const cap = laser ? Infinity : Math.max(1, Math.floor(beltMin / perMin + 1e-9));

  let size = null;
  let need;
  let copies = 1;
  if (o.grid) {
    const cols = Math.floor(Number(o.grid.cols));
    const rows = Math.floor(Number(o.grid.rows));
    if (!(cols >= 1 && rows >= 1)) throw new Error('炮阵：列数、排数要是正整数');
    need = cols * rows;
    let tooBig = null;
    for (const k of laneSteps(G, o)) {
      const L = layout(need, rows, cols, k, G, o, laser);
      const e = extent(L, T, o, laser);
      if (e.height > o.maxHeight || e.width > o.maxWidth) { tooBig ??= e; continue; }
      const nodes = placePower(L, T, o, laser);
      if (nodes) { size = { L, nodes }; break; }
    }
    if (!size && tooBig) throw new Error(`${T.name} ${cols} 列 × ${rows} 排在「建设纬度」${z.name}放不下：图要 ${tooBig.width}×${tooBig.height} 格，那里最多 ${Number.isFinite(o.maxWidth) ? o.maxWidth : '不限'}×${Number.isFinite(o.maxHeight) ? o.maxHeight : '不限'} 格。`);
    if (!size) throw new Error(`${T.name} ${cols} 列 × ${rows} 排：供电设施放不下。`);
  } else {
    need = Math.max(1, Math.ceil(Number(o.count) || 1));
    copies = Math.max(1, Math.ceil(need / cap));
    let n = Math.ceil(need / copies);
    const sizeFor = (n) => {
      const cand = [];
      for (let rows = 1; rows <= n; rows++) {
        const cols = Math.ceil(n / rows);
        if (rows > 1 && (rows - 1) * cols >= n) continue; // 最后一排一台都没有
        let tall = true;
        for (const k of laneSteps(G, o)) {
          const L = layout(n, rows, cols, k, G, o, laser);
          const e = extent(L, T, o, laser);
          if (e.height <= o.maxHeight) tall = false;
          if (e.height > o.maxHeight || e.width > o.maxWidth || !fits(e, o)) continue;
          cand.push({ rows, cols, k, box: Math.max(e.width / 16, e.height / 9) });
        }
        if (tall) break; // 供电行最稀都太高：排数再多只会更高
      }
      cand.sort((a, b) => a.box - b.box || b.k - a.k);
      for (const c of cand) {
        const L = layout(n, c.rows, c.cols, c.k, G, o, laser);
        const nodes = placePower(L, T, o, laser);
        if (nodes) return { L, nodes };
      }
      return null;
    };
    size = sizeFor(n);
    while (!size && n > 1) {
      copies++;
      n = Math.ceil(need / copies);
      size = sizeFor(n);
    }
    if (!size) throw new Error(`${T.name}阵列在「建设纬度」${z.name}放不下一台（连物流站、供电）。`);
  }
  const { L, nodes } = size;
  const n = L.n;

  // ---------- 记录 ----------
  const rec = records(o);
  const { B, add, base } = rec;
  if (!laser) {
    const st = rec.station(ammo, PORT.slot, 0);
    rec.chain(st, L.path, PORT.slot);
  }
  for (const u of L.units) {
    const t = add(base(T.id, T.model, u.x, u.y, 0));
    t.parameters = { group: 0, vsSettings: vsArray(T.vs), phasePos: 0 };
  }
  const N = o.power ? NODE[o.power] : null;
  for (const q of nodes) add(base(N.id, N.model, q.x, q.y));

  // ---------- 平移到从 0 开始、外框 ----------
  const ext = extent(L, T, o, laser, nodes);
  for (const b of B) for (const q of b.localOffset) { q.x -= ext.x0; q.y -= ext.y0; }
  const { width, height } = ext;
  const A = laser ? null : AMMO[ammo];
  const peak = n * perMin;
  const workMW = n * T.workMW;
  const idleMW = n * T.idleMW;
  const r1 = (v) => +v.toFixed(1);
  const kW = (mw) => `${Math.round(mw * 1000)} kW`;
  const MW = (mw) => (mw >= 1 ? `${r1(mw)} MW` : kW(mw));
  const bp = {
    header: {
      layout: 10,
      icons: [T.id, ammo ?? 0, 0, 0, 0],
      time: new Date(),
      gameVersion: GAME_VERSION,
      shortDesc: opts.title ?? `${T.name} ${n} 台`,
      desc: `${width}×${height} 格；${T.name} ${n} 台${laser ? '' : `，吃${A.name}，全开火每分钟最多 ${r1(peak)} 个`}；开火时用电约 ${MW(workMW)}。dsp-handcraft 生成`,
    },
    version: 2,
    cursorOffset: { x: Math.floor(width / 2), y: Math.floor(height / 2) },
    cursorTargetArea: 0,
    dragBoxSize: { x: width, y: height },
    primaryAreaIdx: 0,
    areas: [{ index: 0, parentIndex: -1, tropicAnchor: 0, areaSegments: 200, anchorLocalOffset: { x: 0, y: 0 }, size: { x: width, y: height } }],
    buildings: B,
  };
  const stName = o.station === 'pls' ? '行星内物流站' : '星际物流站';
  const rowsUsed = Math.max(...L.units.map((u) => u.r)) + 1;
  const notes = [
    `${T.name} ${n} 台：东西每排 ${L.cols} 台，${rowsUsed} 排。`,
    laser
      ? '高频激光塔只用电，不用弹药：没放物流站和带子。'
      : '炮直接骑在弹药带上，从带上取弹药；分拣器放不进炮，所以没有分拣器。',
    laser ? '' : `${stName}需求${A.name}（${o.station === 'pls' ? '本地' : '本地、星际都是'}），一条${belt.name}从站里出来，蛇形走过每一台炮。`,
    laser ? '' : `每台全开火每分钟最多吃 ${r1(perMin)} 个${A.name}，这张最多 ${r1(peak)} 个；没有敌人时不吃。`,
    `用电：开火时每台 ${MW(T.workMW)}、这张约 ${MW(workMW)}；不开火每台 ${kW(T.idleMW)}。`,
    o.power ? `${N.name}放在两排炮之间，只管分电，要接到你的电网上。` : '没放供电设施，要自己接电。',
    zoneNote(T.name, G.px, height, z),
  ].filter(Boolean);
  if (copies > 1) notes.unshift(`要 ${need} 台，分 ${copies} 份粘贴，每份 ${n} 台。`);
  const legend = [
    `图中 A 是${T.name}（先画成方块）`,
    laser ? '' : `一条${A.name}带从物流站出来蛇形走完，炮都骑在带上`,
    o.power === 'substation' ? '黄框是卫星配电站' : o.power === 'tesla' ? '黄圈是电力感应塔' : '',
  ].filter(Boolean).join('；') + '。';
  // 用途：玩家一眼看懂的数——用弹药的炮写全开火每分钟最多吃多少弹药，激光塔写开火时用多少电
  const use = laser
    ? { kind: 'power', text: `开火时用电约 ${MW(workMW)}`, mw: workMW, perTurretMW: T.workMW }
    : { kind: 'ammo', text: `全开火每分钟最多吃 ${r1(peak)} 个${A.name}`, item: ammo, perMin: peak, perTurret: perMin, shotsPerSec: T.fire, shotsPerItem: A.shots };
  return {
    str: toStr(bp), bp, width, height, units: n, turrets: n, turret: T.id, ammo, need, copies, cols: L.cols, rows: rowsUsed, lanes: L.lanes.length, laneEvery: L.k,
    pitch: G.px, rowPitch: G.d0, notes, legend, use, workMW, idleMW, cap,
    spray: 0, proPerMin: 0, power: o.power, station: laser ? null : o.station, sorter: o.sorter, sorters: 0, belt: o.belt, pile: o.pile,
    feedId: ammo, feedPerMin: peak, per: perMin, narrow: z.ew, zone: z.key,
    subs: o.power === 'substation' ? nodes.length : 0, towers: o.power === 'tesla' ? nodes.length : 0,
  };
}

/**
 * 蓝图生成器画图用的模型（字段同 ejectorModel）：炮按排（同一个 y）一组、字母 A（kind 'turret'，w、h、dy 是建造盒外接框），
 * 没有分拣器；供电设施、物流站、弹药带
 */
export function turretModel(r) {
  const B = r.bp.buildings;
  const T = TURRETS[r.turret];
  const P = (b) => ({ x: Math.round(b.localOffset[0].x), y: Math.round(b.localOffset[0].y) });
  const top = Math.max(...T.boxes.map((p) => p.y + p.hy));
  const bot = Math.min(...T.boxes.map((p) => p.y - p.hy));
  const w = 2 * Math.max(...T.boxes.map((p) => Math.abs(p.x) + p.hx));
  const byY = new Map();
  for (const e of B.filter((b) => b.itemId === T.id)) {
    const p = P(e);
    if (!byY.has(p.y)) byY.set(p.y, []);
    byY.get(p.y).push(p.x);
  }
  const A = r.ammo ? AMMO[r.ammo] : null;
  const rows = [...byY]
    .sort((a, b) => a[0] - b[0])
    .map(([cy, xs]) => ({ cy, groups: [{ id: `t${cy}`, letter: 'A', item: A?.name ?? '', factory: T.name, kind: 'turret', sub: T.id, w: +w.toFixed(2), h: +(top - bot).toFixed(2), dy: +((top + bot) / 2).toFixed(2), count: xs.length, centers: xs.sort((a, b) => a - b), below: Math.ceil(-bot), above: Math.ceil(top) }] }));
  const st = B.find(isStation);
  const routes = B.filter((b) => isBelt(b) && st && b.inputObjIdx === st.index).map((h) => {
    const cells = [];
    for (let b = h; isBelt(b); b = b.outputObjIdx >= 0 ? B[b.outputObjIdx] : null) cells.push([P(b).x, P(b).y, Math.max(0, Math.round(b.localOffset[0].z * 2))]);
    return { itemId: r.ammo, cells, inPort: false, outPort: false };
  });
  const sub = r.power === 'substation';
  const reach = powerReach(sub ? 'substation' : 'tesla');
  return {
    width: r.width,
    height: r.height,
    rotated: false,
    origin: { x: 0, y: 0 },
    rows,
    items: A ? { [r.ammo]: { name: A.name, letter: 'a', rate: r.feedPerMin } } : {},
    segments: [],
    legs: [],
    sorters: [],
    power: r.power ? { name: sub ? '卫星配电站' : '电力感应塔', size: sub ? 3 : 1, cover: reach.cover, nodes: B.filter((b) => b.itemId === (sub ? SUB : TESLA)).map(P) } : null,
    stations: st ? [P(st)] : [],
    stubs: [],
    routes,
    devices: [],
    streets: [],
    trunk: null,
  };
}

/**
 * 炮阵的独立检查：只读蓝图字符串。
 * 炮：只有一种，模型号对；攻击设置不是 0、不超出这种炮能打的层。没有分拣器（分拣器放不进炮）。
 * 用弹药的炮：一座物流站，一条从站口出来、一节接一节的弹药带（站里那格是需求、送的是这种炮吃的弹药）；每台炮正骑在这条带的一节地面带子上，
 *   朝向让骑带线顺着带子（朝向 0 / 180 时带子东西走，前后两节也在骑带线上），一节带子只骑一台。激光塔：没有站、没有带子。
 * 碰撞：炮、站、供电设施的建造盒两两；带子压建筑（站口那节和往外两节不算撞站；炮骑带线上的带子不算撞这台炮，同 AddonPass）；赤道和 narrow 各查一遍。
 * 供电：塔或配电站连成一张网，盖住每台炮和物流站的中心，中心距不小于 3.5 m（两种格宽都查）。
 */
export function checkTurretArray(str, { narrow = null } = {}) {
  const bp = fromStr(str.trim());
  narrow ??= 0.829;
  const B = bp.buildings;
  const errors = [];
  const err = (m) => errors.length < 100 && errors.push(m);
  const P = (b, k = 0) => b.localOffset[k];
  B.forEach((b, i) => {
    if (b.index !== i) err(`建筑 ${i} 的 index 为 ${b.index}`);
    for (const k of ['outputObjIdx', 'inputObjIdx']) if (b[k] < -1 || b[k] >= B.length) err(`建筑 ${i} 的 ${k}=${b[k]} 越界`);
    const p = P(b);
    if (b.itemId !== 2401 && (p.x < 0 || p.y < 0 || p.x >= bp.dragBoxSize.x || p.y >= bp.dragBoxSize.y)) err(`建筑 ${i} 在 (${p.x},${p.y})，超出 ${bp.dragBoxSize.x}×${bp.dragBoxSize.y}`);
  });
  const of = (f) => B.filter(f);
  const kinds = Object.keys(TURRETS).map(Number).filter((id) => B.some((b) => b.itemId === id));
  if (kinds.length !== 1) err(kinds.length ? '几种炮混着放了' : '没有炮');
  const T = TURRETS[kinds[0]] ?? TURRETS[3001];
  const laser = T.id === LASER;
  const turrets = of((b) => b.itemId === T.id);
  const belts = of(isBelt);
  const stations = of(isStation);
  const sorters = of((b) => b.itemId >= 2011 && b.itemId <= 2014);
  if (sorters.length) err(`有 ${sorters.length} 个分拣器：分拣器放不进炮`);
  for (const t of turrets) {
    if (t.modelIndex !== T.model) err(`${T.name} ${t.index} 的模型号是 ${t.modelIndex}（应为 ${T.model}）`);
    const vs = vsRaw(t.parameters?.vsSettings);
    if (!vs) err(`${T.name} ${t.index} 的攻击设置是 0，什么都不打`);
    else if (vs & ~T.caps) err(`${T.name} ${t.index} 的攻击设置 ${vs} 超出这种炮能打的层（${T.caps}）`);
  }

  // ---------- 站和带子 ----------
  const chains = [];
  const seen = new Set();
  const st = stations[0];
  if (laser) {
    if (stations.length || belts.length) err('高频激光塔不用弹药，不该有物流站、带子');
  } else {
    if (stations.length !== 1) err(`物流站 ${stations.length} 座（应为 1 座）`);
    for (const head of belts.filter((t) => st && t.inputObjIdx === st.index)) {
      const list = [];
      for (let t = head; t; ) {
        if (seen.has(t.index)) { err(`传送带 ${t.index} 成环`); break; }
        seen.add(t.index);
        list.push(t);
        if (t.outputObjIdx < 0) break;
        const nx = B[t.outputObjIdx];
        if (!isBelt(nx)) { err(`传送带 ${t.index} 接到了非带子 ${nx.index}`); break; }
        if (nx.inputObjIdx !== t.index) err(`传送带 ${nx.index} 的来路不是 ${t.index}`);
        const flat = Math.hypot(P(nx).x - P(t).x, P(nx).y - P(t).y);
        const dz = Math.abs(P(nx).z - P(t).z);
        if (Math.abs(flat - 1) > 1e-6 || dz > 0.5 + 1e-6) err(`传送带 ${t.index} → ${nx.index} 水平相距 ${flat.toFixed(3)} 格、高差 ${dz.toFixed(2)} 层`);
        t = nx;
      }
      const d = Math.hypot(P(head).x - P(st).x, P(head).y - P(st).y) * CELL_M;
      if (d > 4 + 1e-6) err(`站口那节带子离站中心 ${d.toFixed(2)} m，超过 4 m`);
      const slot = st.parameters?.slots?.[head.inputFromSlot];
      const store = slot?.dir === 1 ? st.parameters.storage[slot.storageIdx - 1] : null;
      if (!store?.itemId) err(`物流站 ${head.inputFromSlot} 号口没设成输出`);
      else if (store.localRole !== 2) err('物流站里的弹药要设成本地需求');
      chains.push({ list, item: store?.itemId });
    }
    if (seen.size !== belts.length) err(`有 ${belts.length - seen.size} 节带子不在物流站出来的那条带上`);
    const ammoChains = chains.filter((c) => AMMO[c.item]);
    if (ammoChains.length !== 1) err(`物流站送弹药的带子 ${ammoChains.length} 条（应为 1 条）`);
    const ammo = ammoChains[0]?.item;
    if (ammo && AMMO[ammo].type !== AMMO_TYPE[T.id]) err(`${T.name}不吃${AMMO[ammo].name}`);
    // 每台炮骑在弹药带的一节地面带子上，骑带线顺着带子
    const list = ammoChains[0]?.list ?? [];
    const at = new Map(list.map((b, i) => [`${Math.round(P(b).x * 100)},${Math.round(P(b).y * 100)}`, i]));
    const ridden = new Map();
    for (const t of turrets) {
      const i = at.get(`${Math.round(P(t).x * 100)},${Math.round(P(t).y * 100)}`);
      const b = list[i];
      if (b == null || Math.abs(P(b).x - P(t).x) > 0.01 || Math.abs(P(b).y - P(t).y) > 0.01) { err(`${T.name} ${t.index} 没骑在弹药带上`); continue; }
      if (Math.abs(P(b).z) > 0.01) err(`${T.name} ${t.index} 脚下那节带子不在地面`);
      if (ridden.has(b.index)) err(`${T.name} ${ridden.get(b.index)} 和 ${t.index} 骑在同一节带子上`);
      ridden.set(b.index, t.index);
      // 骑带线：朝向 0 / 180 时东西向，90 / 270 时南北向；脚下那节和前后两节都在线上
      const yaw = ((Math.round(t.yaw[0]) % 360) + 360) % 360;
      const ew = yaw % 180 === 0;
      if (yaw % 90) { err(`${T.name} ${t.index} 朝向 ${t.yaw[0]} 不是正东南西北`); continue; }
      for (const j of [i - 1, i, i + 1]) {
        const c = list[j];
        if (!c) continue;
        const off = ew ? Math.abs(P(c).y - P(t).y) : Math.abs(P(c).x - P(t).x);
        if (off > 0.01) err(`${T.name} ${t.index} 前后的带子拐了弯，不在它的骑带线上`);
      }
      const head = ((Math.round(b.yaw[0]) % 360) + 360) % 360;
      if ((head % 180 === 90) !== ew) err(`${T.name} ${t.index} 的骑带线和脚下带子的走向不一致`);
    }
  }
  const at = new Map();
  for (const t of belts) {
    const k = `${P(t).x},${P(t).y},${P(t).z}`;
    if (at.has(k)) err(`传送带 ${at.get(k)} 和 ${t.index} 重叠于 ${k}`);
    at.set(k, t.index);
  }

  // ---------- 碰撞 ----------
  const S = (b) => ({ itemId: b.itemId, yaw: b.yaw, x: P(b).x, y: P(b).y, b });
  const solids = of((b) => ALL_BOXES[b.itemId]).map(S);
  const portNear = new Set(chains.flatMap((c) => c.list.slice(0, 3).map((b) => b.index)));
  /** 带子在不在炮 a 的骑带线上（离线不到 0.3 m、沿线不超出 line 米；东西向的米按 ratio 折） */
  const onLine = (a, t, ratio) => {
    const TT = TURRETS[a.itemId];
    if (!TT || !TT.line) return false;
    const yaw = ((Math.round(a.yaw[0]) % 360) + 360) % 360;
    const dx = (t.x - a.x) * ratio * CELL_M;
    const dy = (t.y - a.y) * CELL_M;
    const [along, off] = yaw % 180 === 0 ? [dx, dy] : [dy, dx];
    return Math.abs(off) < 0.3 && Math.abs(along) <= TT.line;
  };
  for (const ratio of [1, narrow]) {
    const tag = ratio === 1 ? '赤道' : `格宽 ${+ratio.toFixed(3)}`;
    for (let i = 0; i < solids.length; i++) {
      const a = solids[i];
      for (let j = i + 1; j < solids.length; j++) {
        const b = solids[j];
        if (Math.abs(a.x - b.x) * ratio > 16 || Math.abs(a.y - b.y) > 16) continue;
        if (solidsHit(a, b, ratio)) err(`${tag}：建筑 ${a.b.index}（${a.itemId}）和 ${b.b.index}（${b.itemId}）相撞`);
      }
      for (const t of belts) {
        if (isStation(a.b) && portNear.has(t.index)) continue;
        if (Math.abs(a.x - P(t).x) * ratio > 8 || Math.abs(a.y - P(t).y) > 8) continue;
        const q = { x: P(t).x, y: P(t).y };
        if (onLine(a, q, ratio)) continue;
        if (beltHit(a, q, ratio, beltZ(t))) err(`${tag}：传送带 ${t.index} (${q.x},${q.y}) 压在建筑 ${a.b.index}（${a.itemId}）上`);
      }
    }
  }

  // ---------- 供电 ----------
  const subs = of((b) => b.itemId === SUB);
  const towers = of((b) => b.itemId === TESLA);
  if (subs.length && towers.length) err('卫星配电站和电力感应塔混着放了');
  const nodes = subs.length ? subs : towers;
  if (nodes.length) {
    const { cover, link } = powerReach(subs.length ? 'substation' : 'tesla');
    const near = (p) => nodes.some((q) => Math.hypot(P(q).x - p.x, P(q).y - p.y) <= cover + 1e-9);
    for (const t of turrets) if (!near(P(t))) err(`${T.name} ${t.index} 不在供电范围内`);
    if (st && !near(P(st))) err('物流站不在供电范围内');
    for (const c of of((b) => b.itemId === 2401)) if (!near(P(c))) err(`全息信标 ${c.index} 不在供电范围内`);
    const reached = new Set([nodes[0].index]);
    for (let grew = true; grew; ) {
      grew = false;
      for (const q of nodes) {
        if (reached.has(q.index)) continue;
        if (nodes.some((r) => reached.has(r.index) && Math.hypot(P(q).x - P(r).x, P(q).y - P(r).y) <= link + 1e-9)) {
          reached.add(q.index);
          grew = true;
        }
      }
    }
    if (reached.size !== nodes.length) err(`供电设施有 ${nodes.length - reached.size} 座和其余的连不上`);
    for (const ratio of [1, narrow]) for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
      const a = P(nodes[i]), b = P(nodes[j]);
      if (Math.hypot((a.x - b.x) * ratio, a.y - b.y) < NODE_GAP) err(`${ratio === 1 ? '赤道' : `格宽 ${+ratio.toFixed(3)}`}：供电设施 ${nodes[i].index} 和 ${nodes[j].index} 离得不到 3.5 m`);
    }
  }
  return { ok: errors.length === 0, errors, stats: { buildings: B.length, turrets: turrets.length, belts: belts.length, stations: stations.length, sorters: sorters.length, substations: subs.length, towers: towers.length } };
}
