// 弹射器阵列、发射井阵列的独立检查：只读蓝图字符串，不用生成器的任何中间结果。
//
// 碰撞（game-rules 第 35 条：贴蓝图时建筑拿建造盒两两做盒相交，没有余量；传送带按半径 0.23 m 的球查；
// 物流站口那节和往外两节不算撞站）。建造盒照游戏数据（out/colliders，格、东西 × 南北，高度也比）：
//   电磁轨道弹射器 4.34 见方、高 0~6 m；垂直发射井主体 8.67 × 7.64、中心往正面反方向偏 0.72、高 0~19 m，正面两角各 2.39 见方、高 0~6 m
//   （两角外沿相距 11.94；朝向 0 正面朝北）；卫星配电站底座 2.12 × 2.39、高 0~6 m，顶盘 5.49 见方、6~7 m；物流站 6.37 格的十字形；
//   电力感应塔 0.48 见方、高 0~5.8 m；全息信标按 0.4 格见方（src/codec/beacon.js，推断）。喷涂机骑在带子上，不按盒子查，按第 14、24 条查摆法。
// 全息信标可以在外框外面（游戏不管建筑在不在蓝图区域里，有带的信标也常放在左下角外面）。
// 东西向在赤道和这张图能贴到的最窄格宽各查一次：格子变窄，东西向的中心距跟着变短，建筑大小（连同盒子离中心的偏移）不变。
// 一张蓝图要整张落在同一条纬度带里，图越高能进的带越少（gamedata 的 narrowestEW：高 ≤15 格 0.829、≤25 格 0.852、≤50 格 0.856、更高 0.876）；
// 按「建设纬度」排的阵列传 narrow 换成那一片最窄的格宽（gamedata 的 latZone().ew）。
// 分拣器只和分拣器撞：两头各缩进 0.385 m、宽 0.41 格的长盒（第 35 条）。供电设施中心距不小于 3.5 m（第 35 条），两种格宽都查。
// 连接：每条带从物流站的一个口出来一节接一节（水平走一格、高度最多差半层），每台弹射器（发射井）正好一个分拣器从太阳帆（火箭）带上取料，
//   分拣器送料那头离它中心的距离照原图（弹射器 1.7887、发射井 3.896）。一张图只放一种。
// 喷涂机：骑在太阳帆（火箭）带的地面直段上、朝向顺着带子，压着的那格和前后各两格都是同一方向的直带、上面没有分拣器取料，
//   背后那格正上方第 1 层有增产剂带；站里的增产剂要设成需求（第 102 条）。
// 供电：弹射器（发射井）中心、分拣器取料那头、物流站中心、喷涂机、全息信标都在覆盖半径内，供电设施彼此连得上（半径同 plan/power.js）；没放供电设施不查。
import { fromStr } from '../vendor/codec/parser.js';
import { SORTER_SPEED } from '../rules/sorter.js';
import { SPRAY } from './specs.js';
import { powerReach } from '../rules/power.js';
import { LEVEL_M, narrowestEW, LAT_BANDS, latZone, CELL_M } from '../gamedata.js';

const EJ = 2311;
const SILO = 2312;
const ROCKET = 1503;
const SUB = 2212;
const TESLA = 2201;
const COATER = 2313;
const BEACON = 2401;
const SAIL = 1501;
const PRO = new Set([1141, 1142, 1143]);
export const isBelt = (b) => !!b && b.itemId >= 2001 && b.itemId <= 2003;
const isSorter = (b) => !!b && b.itemId >= 2011 && b.itemId <= 2014;
export const isStation = (b) => !!b && (b.itemId === 2104 || b.itemId === 2103);
const H6 = 6 / CELL_M; // 6 m 折成格
const STATION_BOX = [
  { x: 0, y: 0, hx: 3.1832, hy: 2.1884, z0: 0, z1: 26 / CELL_M },
  { x: 0, y: 0, hx: 2.1884, hy: 3.1832, z0: 0, z1: 26 / CELL_M },
];
export const BOXES = {
  [EJ]: [{ x: 0, y: 0, hx: 2.1686, hy: 2.1686, z0: 0, z1: H6 }],
  [SUB]: [
    { x: 0.009, y: 0, hx: 1.0593, hy: 1.1937, z0: 0, z1: H6 },
    { x: 0, y: 0, hx: 2.7455, hy: 2.7455, z0: H6, z1: 7 / CELL_M },
  ],
  [TESLA]: [{ x: 0, y: 0, hx: 0.2387, hy: 0.2387, z0: 0, z1: 4.6156 }],
  [BEACON]: [{ x: 0, y: 0, hx: 0.2, hy: 0.2, z0: 0, z1: 2 }],
  2104: STATION_BOX,
  2103: STATION_BOX,
};
BOXES[SILO] = [
  { x: 0, y: 0.7162, hx: 4.3371, hy: 3.8198, z0: 0, z1: 19 / CELL_M },
  { x: 4.7748, y: 4.7748, hx: 1.1937, hy: 1.1937, z0: 0, z1: H6 },
  { x: -4.7748, y: 4.7748, hx: 1.1937, hy: 1.1937, z0: 0, z1: H6 },
];
// 射线接收站（模型 73）：盘面两块 7.48 × 4.30 格交叉、离地 4.5~5.5 m，主体 4.66 × 3.74 格、0~10 m；四向分流器（模型 38）：十字 1.89 × 0.99 格、0~2.3 m
BOXES[2208] = [
  { x: 0, y: 0, hx: 3.7403, hy: 2.1487, z0: 4.5 / CELL_M, z1: 5.5 / CELL_M },
  { x: 0, y: 0, hx: 2.1487, hy: 3.7403, z0: 4.5 / CELL_M, z1: 5.5 / CELL_M },
  { x: 0, y: 0, hx: 2.3277, hy: 1.8701, z0: 0, z1: 10 / CELL_M },
];
// 能量枢纽（模型 45）：顶上 9.31 格见方、离地 5.6~9.7 m，主体 6.21 格见方、0~10.6 m
BOXES[2209] = [
  { x: 0, y: 0, hx: 4.6554, hy: 4.6554, z0: 5.605 / CELL_M, z1: 9.715 / CELL_M },
  { x: 0, y: 0, hx: 3.1036, hy: 3.1036, z0: 0, z1: 10.6 / CELL_M },
];
// 火力发电厂、微型聚变发电站（模型 54、118，建造盒一样）：3.26 × 6.61 格、中心偏西 0.48、偏北 0.20，高 −0.5~3.5 m；
// 人造恒星（模型 56）：离地 2.5~10.3 m 的十字（6.84 × 4.62 两块交叉），地面起 3.70 格见方的柱子
BOXES[2204] = [{ x: -0.4775, y: 0.1989, hx: 1.6314, hy: 3.3025, z0: -0.5 / CELL_M, z1: 3.5 / CELL_M }];
BOXES[2211] = BOXES[2204];
BOXES[2210] = [
  { x: 0, y: 0, hx: 2.3078, hy: 3.4219, z0: 2.535 / CELL_M, z1: 10.265 / CELL_M },
  { x: 0, y: 0, hx: 3.4219, hy: 2.3078, z0: 2.535 / CELL_M, z1: 10.265 / CELL_M },
  { x: 0, y: 0, hx: 1.8502, hy: 1.8502, z0: -0.58 / CELL_M, z1: 10.24 / CELL_M },
];
BOXES[2020] = [
  { x: 0, y: 0, hx: 0.4974, hy: 0.947, z0: 0, z1: 2.3 / CELL_M },
  { x: 0, y: 0, hx: 0.947, hy: 0.4974, z0: 0, z1: 2.3 / CELL_M },
];
/** 建筑转到它的朝向后的建造盒（朝向 0 北、90 东，顺时针） */
export const boxesOf = (b) => {
  const t = ((Math.round(b.yaw[0]) % 360) + 360) % 360;
  if (!t) return BOXES[b.itemId];
  return BOXES[b.itemId].map((p) => {
    const [x, y] = t === 90 ? [p.y, -p.x] : t === 180 ? [-p.x, -p.y] : [-p.y, p.x];
    const [hx, hy] = t % 180 ? [p.hy, p.hx] : [p.hx, p.hy];
    return { ...p, x, y, hx, hy };
  });
};
/** 两种发射器：送什么、分拣器送料那头离中心多远（原图） */
const LAUNCH = { [EJ]: { item: SAIL, name: '弹射器', itemName: '太阳帆', reach: 1.7887 }, [SILO]: { item: ROCKET, name: '发射井', itemName: '火箭', reach: 3.896 } };
export const SORTER_HW = 0.2069; // 分拣器盒子半宽（格）
export const SORTER_TRIM = 0.385 / CELL_M; // 两头各缩进
export const NODE_GAP = 3.5 / CELL_M; // 供电设施中心距下限
export const BELT_R = 0.23 / CELL_M;
export const beltZ = (b) => (0.2 + b.localOffset[0].z * LEVEL_M) / CELL_M; // 带子那颗球的中心离地多高（格）
export const HEAD = { 0: [0, 1], 90: [1, 0], 180: [0, -1], 270: [-1, 0] };

// 碰撞看最窄的格，电网覆盖和连接看同一纬度带能遇到的最宽格（游戏规则 9）。
export function powerDistance(bp, zone) {
  const h = bp.dragBoxSize.y;
  const z = zone && latZone(zone);
  const bands = z?.free ? LAT_BANDS.filter((b) => b.lo <= Math.round(z.to / 0.36) && b.hi > Math.round(z.from / 0.36)) : z?.bands ?? [];
  const fit = bands.filter((b) => b.hi - b.lo + 1 >= h && b.lo > 0);
  // 贴在纬度带南沿或北沿时，两个供电点的中点最接近赤道。用中点格宽作上界，
  // 避免把图内每一行都当成分界线旁最宽的那一行。赤道上的检查照常保留。
  // 全球里照一条带排的（bandZone 的 north）下沿总朝着赤道，第 y 行最南也就贴在这条带的第 y 行。
  return (a, b) => {
    const y = (a.y + b.y) / 2;
    const inset = z?.north ? y : Math.min(y, h - 1 - y);
    let ew = 1;
    for (const band of fit) ew = Math.max(ew, Math.cos((band.lo - 1 + inset) * 2 * Math.PI / 1000) * 1000 / band.cells);
    return Math.hypot((a.x - b.x) * ew, a.y - b.y);
  };
}

// 行星内站只有本地配送。星际站可只让运输船送，也可只让运输机送。
export const demands = (st, slot) => slot?.localRole === 2 || (st.itemId === 2104 && slot?.remoteRole === 2);

// 串行供料：全图只有主料和可选的增产剂。无站时断带也会产生带头，须逐条验图标、条数和去向。
// 主料默认只有一条带；many 为真时可以有几条（火电厂阵列），每条有没有用上、运不运得过来由调用方逐条查。
export function checkChains(B, belts, st, err, many = false) {
  const P = (b) => b.localOffset[0];
  const chains = [];
  const seen = new Set();
  for (const head of belts.filter((t) => t.inputObjIdx === (st?.index ?? -1))) {
    const list = [];
    for (let t = head; t; ) {
      if (seen.has(t.index)) { err(`传送带 ${t.index} 成环`); break; }
      seen.add(t.index);
      list.push(t);
      if (t.outputObjIdx < 0) break;
      const n = B[t.outputObjIdx];
      if (!isBelt(n)) { err(`传送带 ${t.index} 接到了非带子 ${n?.index}`); break; }
      if (n.inputObjIdx !== t.index) err(`传送带 ${n?.index} 的来路不是 ${t.index}`);
      const flat = Math.hypot(P(n).x - P(t).x, P(n).y - P(t).y);
      const dz = Math.abs(P(n).z - P(t).z);
      if (Math.abs(flat - 1) > 1e-6 || dz > 0.5 + 1e-6) err(`传送带 ${t.index} → ${n?.index} 水平相距 ${flat.toFixed(3)} 格、高差 ${dz.toFixed(2)} 层`);
      t = n;
    }
    if (!st) {
      const item = head.parameters?.iconId;
      if (!item) err('传送带缺少物品图标');
      chains.push({ list, item });
      continue;
    }
    const d = Math.hypot(P(head).x - P(st).x, P(head).y - P(st).y) * CELL_M;
    if (d > 4 + 1e-6) err(`站口那节带子离站中心 ${d.toFixed(2)} m，超过 4 m`);
    const slot = st.parameters?.slots?.[head.inputFromSlot];
    const store = slot?.dir === 1 ? st.parameters.storage[slot.storageIdx - 1] : null;
    const item = store?.itemId;
    if (store && !demands(st, store)) err('物流站的原料要设成需求');
    if (!item) err(`物流站 ${head.inputFromSlot} 号口没设成输出`);
    chains.push({ list, item });
  }
  if (seen.size !== belts.length) err(`有 ${belts.length - seen.size} 节带子没有接到入口`);
  const coaters = B.filter((b) => b.itemId === COATER).length;
  const feeds = chains.filter((c) => !PRO.has(c.item)).length;
  if (chains.length - feeds !== coaters || (many ? feeds < 1 : feeds !== 1)) err('供料带数量不对');
  return chains;
}

// 只有主料带经过喷涂机，增产剂带在它背后上方终止。站格和物品另由 checkChains 检查。
export function checkCoaters(B, chains, feed, itemName, err) {
  const P = (b) => b.localOffset[0];
  const pickups = B.filter((b) => isSorter(b) && isBelt(B[b.inputObjIdx]));
  const at = new Map((feed?.list ?? []).map((b) => [`${Math.round(P(b).x)},${Math.round(P(b).y)}`, b]));
  for (const c of B.filter((b) => b.itemId === COATER)) {
    const cx = Math.round(P(c).x);
    const cy = Math.round(P(c).y);
    const dir = HEAD[Math.round(((c.yaw[0] % 360) + 360) % 360)];
    if (!dir) { err(`喷涂机 ${c.index} 朝向 ${c.yaw[0]} 不是正东南西北`); continue; }
    for (let k = -2; k <= 2; k++) {
      const b = at.get(`${cx + dir[0] * k},${cy + dir[1] * k}`);
      if (!b || Math.abs(P(b).z) > 0.01 || Math.round(b.yaw[0]) % 360 !== Math.round(c.yaw[0]) % 360) {
        err(`喷涂机 ${c.index} 前后两格内的${itemName}带不是顺着它的地面直带（第 ${k} 格）`);
        break;
      }
    }
    if (pickups.some((b) => Math.abs(P(b).y - cy) < 0.01 && Math.abs(P(b).x - cx) <= 1.5)) err(`喷涂机 ${c.index} 压着的那几格上有分拣器取料`);
    const ix = cx - dir[0];
    const iy = cy - dir[1];
    const pro = B.find((b) => isBelt(b) && Math.round(P(b).x) === ix && Math.round(P(b).y) === iy && Math.abs(P(b).z - 1) < 0.01);
    if (!pro || pro.outputObjIdx !== -1) err(`喷涂机 ${c.index} 背后那格 (${ix},${iy}) 上方第 1 层没有增产剂带`);
    else if (!PRO.has(chains.find((ch) => ch.list.includes(pro))?.item)) err(`喷涂机 ${c.index} 背后那节带子送的不是增产剂`);
  }
}

export function checkCapacity(chain, st, rate, err) {
  if (!chain?.list.length) return;
  const pile = st?.parameters.pilerCount || 1;
  const speed = Math.min(...chain.list.map((b) => [0, 360, 720, 1800][b.itemId - 2000]));
  if (rate > speed * pile + 1e-6) err('传送带运力不足');
}

export function checkLaunchArray(str, { narrow = null, zone = null } = {}) {
  const bp = fromStr(str.trim());
  narrow ??= narrowestEW(bp.dragBoxSize.y);
  const B = bp.buildings;
  const errors = [];
  const err = (m) => errors.length < 100 && errors.push(m);
  const P = (b, k = 0) => b.localOffset[k];
  B.forEach((b, i) => {
    if (b.index !== i) err(`建筑 ${i} 的 index 为 ${b.index}`);
    for (const k of ['outputObjIdx', 'inputObjIdx']) if (b[k] < -1 || b[k] >= B.length) err(`建筑 ${i} 的 ${k}=${b[k]} 越界`);
    const p = P(b);
    if (b.itemId !== BEACON && (p.x < 0 || p.y < 0 || p.x >= bp.dragBoxSize.x || p.y >= bp.dragBoxSize.y)) err(`建筑 ${i} 在 (${p.x},${p.y})，超出 ${bp.dragBoxSize.x}×${bp.dragBoxSize.y}`);
  });
  const of = (f) => B.filter(f);
  const solids = of((b) => BOXES[b.itemId]);
  const belts = of(isBelt);
  const stations = of(isStation);
  if (stations.length > 1) err(`物流站 ${stations.length} 座（应为 1 座）`);
  const st = stations[0];
  const kinds = Object.keys(LAUNCH).map(Number).filter((id) => B.some((b) => b.itemId === id));
  if (kinds.length > 1) err('弹射器和发射井混着放了');
  const kind = kinds[0] ?? EJ;
  const L = LAUNCH[kind];
  const launchers = of((b) => b.itemId === kind);

  // ---------- 带子：每条从站口出来走到头 ----------
  const chains = checkChains(B, belts, st, err);
  const sail = chains.filter((c) => c.item === L.item);
  if (sail.length !== 1) err(`物流站送${L.itemName}的带子 ${sail.length} 条（应为 1 条）`);
  const spray = chains.find((c) => PRO.has(c.item))?.item;
  const per = (kind === EJ ? 20 : 5) * SPRAY[spray ? spray - 1140 : 0].speed;
  checkCapacity(sail[0], st, launchers.length * per, err);
  const sailSet = new Set((sail[0]?.list ?? []).map((b) => b.index));

  // ---------- 碰撞 ----------
  // 接在站口上的那节和顺着往外两节不算撞站（游戏里带子接着的建筑前后 3 节以内不判，同 emit/check.js）
  const portNear = new Set(chains.flatMap((c) => c.list.slice(0, 3).map((b) => b.index)));
  // 格宽只影响中心距，建筑朝向和转过的建造盒在两种格宽下相同。
  const solidBoxes = solids.map(boxesOf);
  for (const ratio of [1, narrow]) {
    const tag = ratio === 1 ? '赤道' : `格宽 ${+ratio.toFixed(3)}`;
    for (let i = 0; i < solids.length; i++) {
      const a = solids[i];
      for (let j = i + 1; j < solids.length; j++) {
        const b = solids[j];
        const dx = Math.abs(P(a).x - P(b).x) * ratio;
        const dy = Math.abs(P(a).y - P(b).y);
        if (dx > 12 || dy > 12) continue;
        const hit = solidBoxes[i].some((p) => solidBoxes[j].some((q) =>
          Math.abs((P(a).x - P(b).x) * ratio + p.x - q.x) < p.hx + q.hx && Math.abs(P(a).y + p.y - P(b).y - q.y) < p.hy + q.hy && p.z0 < q.z1 && q.z0 < p.z1));
        if (hit) err(`${tag}：建筑 ${a.index}（${a.itemId}）和 ${b.index}（${b.itemId}）相撞`);
      }
      for (const t of belts) {
        if (isStation(a) && portNear.has(t.index)) continue;
        const z = beltZ(t);
        const hit = solidBoxes[i].some((p) =>
          Math.abs((P(a).x - P(t).x) * ratio + p.x) < p.hx + BELT_R && Math.abs(P(a).y + p.y - P(t).y) < p.hy + BELT_R && p.z0 < z + BELT_R && z - BELT_R < p.z1);
        if (hit) err(`${tag}：传送带 ${t.index} (${P(t).x},${P(t).y}) 压在建筑 ${a.index}（${a.itemId}）上`);
      }
    }
  }
  // 并带：并进同一节带子的几条，各占一个进口（1~3 号），同号的贴图时只剩一条（PlanetFactory.WriteObjectConn 先清口）
  const feedSlots = new Map();
  for (const t of belts) if (t.outputObjIdx >= 0 && isBelt(B[t.outputObjIdx])) {
    const k = t.outputObjIdx;
    if (!feedSlots.has(k)) feedSlots.set(k, new Map());
    const m = feedSlots.get(k);
    if (t.outputToSlot < 1 || t.outputToSlot > 3) err(`传送带 ${t.index} 接进传送带 ${k} 的 ${t.outputToSlot} 号口（带子的进口是 1~3 号）`);
    if (m.has(t.outputToSlot)) err(`传送带 ${m.get(t.outputToSlot)} 和 ${t.index} 都接进传送带 ${k} 的 ${t.outputToSlot} 号口，贴的时候只连得上一条`);
    m.set(t.outputToSlot, t.index);
  }
  const at = new Map();
  for (const t of belts) {
    const k = `${P(t).x},${P(t).y},${P(t).z}`;
    if (at.has(k)) err(`传送带 ${at.get(k)} 和 ${t.index} 重叠于 ${k}`);
    at.set(k, t.index);
  }

  // ---------- 分拣器 ----------
  const fed = new Map();
  const starts = new Map();
  for (const s of of(isSorter)) {
    const t = B[s.inputObjIdx];
    const e = B[s.outputObjIdx];
    if (!isBelt(t) || !sailSet.has(t.index)) { err(`分拣器 ${s.index} 不是从${L.itemName}带上取料`); continue; }
    if (!e || e.itemId !== kind) { err(`分拣器 ${s.index} 没送进${L.name}`); continue; }
    if (s.filterId && s.filterId !== L.item) err(`${L.name} ${e.index} 的分拣器过滤掉了原料`);
    if (Math.hypot(P(s).x - P(t).x, P(s).y - P(t).y) > 0.01) err(`分拣器 ${s.index} 取料那头不在带子 ${t.index} 上`);
    const reach = Math.hypot(P(s, 1).x - P(e).x, P(s, 1).y - P(e).y);
    if (Math.abs(reach - L.reach) > 0.01) err(`分拣器 ${s.index} 送料那头离${L.name}中心 ${reach.toFixed(4)} 格（原图 ${L.reach}）`);
    const len = Math.hypot(P(s, 1).x - P(s).x, P(s, 1).y - P(s).y);
    if (s.parameters?.length !== Math.round(len)) err(`分拣器 ${s.index} 长度 ${s.parameters?.length}，两头相距 ${len.toFixed(2)}`);
    if (!(SORTER_SPEED[s.itemId][s.parameters?.length] >= per)) err('分拣器运力不足');
    fed.set(e.index, (fed.get(e.index) || 0) + 1);
    const k = `${P(s).x.toFixed(2)},${P(s).y.toFixed(2)}`;
    if (starts.has(k)) err(`分拣器 ${starts.get(k)} 和 ${s.index} 从同一处取料`);
    starts.set(k, s.index);
  }
  for (const e of launchers) if (fed.get(e.index) !== 1) err(`${L.name} ${e.index} 有 ${fed.get(e.index) || 0} 个分拣器喂`);
  // 分拣器互撞：两头各缩进一截的长盒（只查横平竖直的）
  const bars = of(isSorter).map((s) => {
    const a = P(s, 0), b = P(s, 1);
    const along = Math.abs(b.x - a.x) > Math.abs(b.y - a.y) ? 'x' : 'y';
    const lo = Math.min(a[along], b[along]) + SORTER_TRIM, hi = Math.max(a[along], b[along]) - SORTER_TRIM;
    return { s, along, lo, hi, c: along === 'x' ? (a.y + b.y) / 2 : (a.x + b.x) / 2 };
  });
  for (const ratio of [1, narrow]) {
    for (let i = 0; i < bars.length; i++) for (let j = i + 1; j < bars.length; j++) {
      const p = bars[i], q = bars[j];
      if (p.along !== q.along) continue;
      const k = p.along === 'y' ? ratio : 1; // 竖着的分拣器横向间距随格宽变
      const m = p.along === 'x' ? ratio : 1;
      if (Math.abs(p.c - q.c) * k < 2 * SORTER_HW && Math.min(p.hi, q.hi) * m - Math.max(p.lo, q.lo) * m > 0) err(`${ratio === 1 ? '赤道' : `格宽 ${+ratio.toFixed(3)}`}：分拣器 ${p.s.index} 和 ${q.s.index} 相撞`);
    }
  }

  // ---------- 喷涂机 ----------
  checkCoaters(B, chains, sail[0], L.itemName, err);

  // ---------- 供电 ----------
  const subs = of((b) => b.itemId === SUB);
  const towers = of((b) => b.itemId === TESLA);
  if (subs.length && towers.length) err('卫星配电站和电力感应塔混着放了');
  const nodes = subs.length ? subs : towers;
  const dist = powerDistance(bp, zone);
  if (nodes.length) {
    const { cover, link } = powerReach(subs.length ? 'substation' : 'tesla');
    const near = (p) => nodes.some((q) => dist(P(q), p) <= cover);
    for (const e of launchers) if (!near(P(e))) err(`${L.name} ${e.index} 不在供电范围内`);
    for (const s of of(isSorter)) if (!near(P(s))) err(`分拣器 ${s.index} 不在供电范围内`);
    for (const c of of((b) => b.itemId === COATER)) if (!near(P(c))) err(`喷涂机 ${c.index} 不在供电范围内`);
    for (const c of of((b) => b.itemId === BEACON)) if (!near(P(c))) err(`全息信标 ${c.index} 不在供电范围内`);
    if (st && !near(P(st))) err('物流站不在供电范围内');
    const reached = new Set([nodes[0].index]);
    for (let grew = true; grew; ) {
      grew = false;
      for (const q of nodes) {
        if (reached.has(q.index)) continue;
        if (nodes.some((r) => reached.has(r.index) && dist(P(q), P(r)) <= link)) {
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

  return { ok: errors.length === 0, errors, stats: { buildings: B.length, ejectors: of((b) => b.itemId === EJ).length, silos: of((b) => b.itemId === SILO).length, sorters: of(isSorter).length, belts: belts.length, substations: subs.length, towers: towers.length, coaters: of((b) => b.itemId === COATER).length, beacons: of((b) => b.itemId === BEACON).length } };
}
