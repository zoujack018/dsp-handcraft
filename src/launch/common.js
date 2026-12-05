// 弹射器阵列、发射井阵列共用：传送带 / 分拣器 / 物流站的编号、喷增产剂的倍数、选项整理、贪心放供电、外框上限、出建筑记录。
import { stationSettings } from '../emit/blueprint.js';
import { latZone } from '../gamedata.js';
import buildingsData from '../../data/Buildings.json' with { type: 'json' };

export const SUB = 2212;
export const TESLA = 2201;
export const COATER = 2313;
export const WARPER = 1210;
export const BELTS = { 1: { id: 2001, model: 35, perMin: 360, name: '传送带' }, 2: { id: 2002, model: 36, perMin: 720, name: '高速传送带' }, 3: { id: 2003, model: 37, perMin: 1800, name: '极速传送带' } };
export const SORTER_MODEL = { 2011: 41, 2012: 42, 2013: 43, 2014: 483 };
export const STATION_ID = { ils: 2104, pls: 2103 };
export const PRO = [null, 1141, 1142, 1143]; // 增产剂 Mk.I~III
export const SPRAYS = [0, 12, 24, 60]; // 一个增产剂喷几次

/** 喷增产剂：速度、工作功率的倍数（Mk.I/II/III 加速 25/50/100%，耗电 +30/70/150%） */
export const SPRAY = [
  { name: '不喷', speed: 1, power: 1 },
  { name: '增产剂 Mk.I', speed: 1.25, power: 1.3 },
  { name: '增产剂 Mk.II', speed: 1.5, power: 1.7 },
  { name: '增产剂 Mk.III', speed: 2, power: 2.5 },
];

/** 生成器左栏和顶上的选项：没给的照 defaults，再把每样夹到合法的值 */
export function optionsOf(defaults, o) {
  const x = { ...defaults, ...Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) };
  x.spray = Math.max(0, Math.min(3, Math.floor(Number(x.spray)) || 0));
  x.belt = BELTS[x.belt] ? Number(x.belt) : 3;
  x.sorter = SORTER_MODEL[x.sorter] ? Number(x.sorter) : 2013;
  x.station = x.station === 'pls' ? 'pls' : 'ils';
  x.pile = Math.max(1, Math.min(4, Math.floor(Number(x.pile)) || 1));
  x.power = ['substation', 'tesla'].includes(x.power) ? x.power : '';
  x.warper = !!x.warper && x.station === 'ils';
  return x;
}

export const d2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
/** pts 里离 c 不超过 r 的下标：按 r 见方的格子分桶，只看周围 9 个桶 */
export function within(pts, r) {
  const key = (x, y) => `${Math.floor(x / r)},${Math.floor(y / r)}`;
  const buckets = new Map();
  pts.forEach((p, j) => {
    const k = key(p.x, p.y);
    if (!buckets.has(k)) buckets.set(k, []);
    buckets.get(k).push(j);
  });
  return (c) => {
    const bx = Math.floor(c.x / r);
    const by = Math.floor(c.y / r);
    const out = [];
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const j of buckets.get(`${bx + dx},${by + dy}`) ?? []) if (d2(c, pts[j]) <= r * r) out.push(j);
    return out;
  };
}

/**
 * 贪心选址：targets 每个点要在某个选上的位置 cover 以内（own 是哪个候选位上的：那个位放了供电设施，这点就没了），
 * 选上的彼此连得上（link），最后倒序删掉去掉了也不缺的。init 是先放的。补不全返回 null
 */
export function greedy(targets, cands, init, cover, link) {
  const l2 = link * link;
  const pick = new Uint8Array(cands.length);
  for (const i of init) pick[i] = 1;
  const near = within(targets, cover);
  const nbr = cands.map(near);
  const linkOf = within(cands, link);
  const adj = cands.map(linkOf);
  const alive = (j) => targets[j].own == null || !pick[targets[j].own];
  const cnt = new Int32Array(targets.length);
  const recount = () => {
    cnt.fill(0);
    pick.forEach((v, i) => { if (v) for (const j of nbr[i]) cnt[j]++; });
  };
  recount();
  for (;;) {
    let left = false;
    for (let j = 0; j < targets.length && !left; j++) left = alive(j) && !cnt[j];
    if (!left) break;
    let best = -1;
    let gain = 0;
    for (let i = 0; i < cands.length; i++) {
      if (pick[i]) continue;
      let g = 0;
      for (const j of nbr[i]) if (targets[j].own !== i && alive(j) && !cnt[j]) g++;
      if (g > gain) [best, gain] = [i, g];
    }
    if (best < 0) return null;
    pick[best] = 1;
    for (const j of nbr[best]) cnt[j]++;
  }
  const chosen = () => {
    const list = [];
    pick.forEach((v, i) => v && list.push(i));
    return list;
  };
  // 从 list 第一座往外走，只走选上的（pick）
  const linked = (list) => {
    const reached = new Set(list.slice(0, 1));
    const todo = [...reached];
    while (todo.length) for (const j of adj[todo.pop()]) if (pick[j] && !reached.has(j)) { reached.add(j); todo.push(j); }
    return reached;
  };
  for (;;) {
    const list = chosen();
    if (!list.length) return null;
    const reached = linked(list);
    const rest = list.filter((i) => !reached.has(i));
    if (!rest.length) break;
    let best = -1;
    let score = Infinity;
    for (let i = 0; i < cands.length; i++) {
      if (pick[i]) continue;
      const a = Math.min(...[...reached].map((j) => d2(cands[i], cands[j])));
      const b = Math.min(...rest.map((j) => d2(cands[i], cands[j])));
      if (a <= l2 && Math.max(a, b) < score) [best, score] = [i, Math.max(a, b)];
    }
    if (best < 0) return null;
    pick[best] = 1;
  }
  recount();
  for (let i = cands.length - 1; i >= 0; i--) {
    if (!pick[i]) continue;
    pick[i] = 0;
    for (const j of nbr[i]) cnt[j]--;
    let fine = true;
    for (let j = 0; j < targets.length && fine; j++) fine = !alive(j) || cnt[j] > 0;
    const list = chosen();
    if (fine && list.length && linked(list).size === list.length) continue;
    pick[i] = 1;
    for (const j of nbr[i]) cnt[j]++;
  }
  return chosen();
}

/** 宽、长、长宽比上限 */
export const fits = (e, o) =>
  (o.maxWidth == null || e.width <= o.maxWidth) && (o.maxHeight == null || e.height <= o.maxHeight) && (o.maxAspect == null || Math.max(e.width, e.height) / Math.min(e.width, e.height) <= o.maxAspect + 1e-9);

/**
 * 出建筑记录：add 编号入表，base 一条空记录，station 物流站（item 本地、星际需求，从 port 口送出；喷增产剂时增产剂需求、proSlot 口送出；
 * 星际站可再放一格翘曲器），chain 一条从站口接出来的带子（方向照下一节，最后一节照上一节）。
 */
export function records(o) {
  const B = [];
  const add = (b) => {
    b.index = B.length;
    B.push(b);
    return b;
  };
  const base = (itemId, modelIndex, x, y, yaw = 0, z = 0) => ({
    index: -1,
    areaIndex: 0,
    localOffset: [{ x, y, z }, { x, y, z }],
    yaw: [yaw, yaw],
    tilt: 0,
    pitch: 0,
    tilt2: 0,
    pitch2: 0,
    itemId,
    modelIndex,
    outputObjIdx: -1,
    inputObjIdx: -1,
    outputToSlot: 0,
    inputFromSlot: 0,
    outputFromSlot: 0,
    inputToSlot: 0,
    outputOffset: 0,
    inputOffset: 0,
    recipeId: 0,
    filterId: 0,
    parameters: null,
  });
  // 物流站：模板同排产线出的站
  const station = (item, port, proSlot) => {
    const stId = STATION_ID[o.station];
    const stTpl = Object.values(buildingsData.buildings).find((b) => b.itemId === stId);
    const st = add(base(stId, stTpl.modelIndex, 0, 0));
    const params = Object.assign(structuredClone(stTpl.parameters), stationSettings(null, stId));
    params.storage = params.storage.map(() => ({ itemId: 0, localRole: 0, remoteRole: 0, max: 0, lockAmount: 0 }));
    params.storage[0] = { itemId: item, localRole: 2, remoteRole: 2, max: o.station === 'pls' ? 5000 : 10000, lockAmount: 0 };
    params.slots = params.slots.map(() => ({ dir: 0, storageIdx: 0 }));
    params.slots[port] = { dir: 1, storageIdx: 1 };
    if (o.spray) {
      params.storage[1] = { itemId: PRO[o.spray], localRole: 2, remoteRole: 2, max: 1000, lockAmount: 0 };
      params.slots[proSlot] = { dir: 1, storageIdx: 2 };
    }
    if (o.warper) params.storage[params.storage.length - 1] = { itemId: WARPER, localRole: 0, remoteRole: 2, max: 1000, lockAmount: 0 };
    params.pilerCount = o.pile;
    st.parameters = params;
    return st;
  };
  const belt = BELTS[o.belt];
  const HEAD = (dx, dy) => (dx > 0 ? 90 : dx < 0 ? 270 : dy > 0 ? 0 : 180);
  const chain = (st, path, slot) => {
    const list = path.map(([x, y, z]) => {
      const b = add(base(belt.id, belt.model, x, y, 0, z));
      Object.assign(b, { outputToSlot: 1, inputToSlot: 1 });
      return b;
    });
    list.forEach((b, i) => {
      const p = path[i];
      const q = path[i + 1] ?? [2 * p[0] - path[i - 1][0], 2 * p[1] - path[i - 1][1]];
      const h = HEAD(q[0] - p[0], q[1] - p[1]);
      b.yaw = [h, h];
      if (i + 1 < list.length) b.outputObjIdx = list[i + 1].index;
      if (i > 0) b.inputObjIdx = list[i - 1].index;
    });
    Object.assign(list[0], { inputObjIdx: st.index, inputFromSlot: slot });
    return list;
  };
  return { B, add, base, station, chain };
}

/** 四向分流器（模型 38）：朝向 0 时北 0、东 1、南 2、西 3 号口 */
export const SPLITTER = 2020;
export const SPLITTER_MODEL = 38;
export const SLOT = { N: 0, E: 1, S: 2, W: 3 };
/** 带子进分流器前两节离分流器多远、多高（原图「修复版全球锅盖6w」，出来的两节倒过来） */
export const NEAR_SPLIT = [[1.0732, 0.0034], [0.1987, 0.0001]];
/** 从 (0,0) 往 (dx, dy) 走的带子朝向（北 0、东 90） */
export const HEAD = (dx, dy) => (Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 90 : 270) : dy > 0 ? 0 : 180);

/**
 * 带分流器、并带的带子网（射线接收站阵列、能量枢纽阵列）：rec 是 records() 的结果，belt 是 BELTS 里的一种。
 *   bt 一节带子；run 一串首尾相接（lastDir 最后一节的朝向，接建筑时没有下一格）；into / outOf 这串接进 / 接出建筑的哪个口；
 *   splitter 一台四向分流器；track 一段直带（沿 axis 从 from 走到 to，fixed 是另一个坐标，splits 里的坐标骑分流器、前后两节照原图）
 *   返回点和分流器按顺序排的一串；lay 照 track 的一串铺带子、放分流器（src 第一段从哪出来）；
 *   mergeSlots 并带的口号：一节带子有几条并进来，各占一个进口（1、2、3）。贴图时游戏按口号写连接、先清掉那个口原来的连接
 *   （PlanetFactory.WriteObjectConn），几条都写 1 号就只剩最后写的那条（用户 2026/12/05 贴射线接收站阵列：「输出没有连起来」）；
 *   原图的并口照样各占一个号、和方向无关，这里顺着来的那条留 1 号，旁边并进来的按位置排 2、3
 */
export function network({ B, add, base }, belt) {
  const bt = (x, y, z = 0) => {
    const b = add(base(belt.id, belt.model, x, y, 0, z));
    Object.assign(b, { outputToSlot: 1, inputToSlot: 1 });
    return b;
  };
  const run = (pts, lastDir = null) => {
    const list = pts.map(([x, y, z]) => bt(x, y, z));
    list.forEach((b, i) => {
      const a = pts[i];
      const q = pts[i + 1];
      const h = q ? HEAD(q[0] - a[0], q[1] - a[1]) : lastDir ?? HEAD(a[0] - pts[i - 1][0], a[1] - pts[i - 1][1]);
      b.yaw = [h, h];
      if (i + 1 < list.length) Object.assign(b, { outputObjIdx: list[i + 1].index });
      if (i > 0) b.inputObjIdx = list[i - 1].index;
    });
    return list;
  };
  const into = (list, e, slot) => Object.assign(list.at(-1), { outputObjIdx: e.index, outputToSlot: slot });
  const outOf = (list, e, slot) => Object.assign(list[0], { inputObjIdx: e.index, inputFromSlot: slot });
  const splitter = (x, y) => {
    const s = add(base(SPLITTER, SPLITTER_MODEL, x, y));
    Object.assign(s, { outputToSlot: 14, inputFromSlot: 15, outputFromSlot: 15, inputToSlot: 14, parameters: { priority: [false, false, false, false] } });
    return s;
  };
  const track = (axis, fixed, from, to, splits, inSlot, outSlot) => {
    const d = Math.sign(to - from) || 1;
    const S = new Set(splits);
    const pt = (v, z) => (axis === 'x' ? [v, fixed, z] : [fixed, v, z]);
    const out = [];
    for (let v = from; d > 0 ? v <= to : v >= to; v += d) {
      if (S.has(v)) {
        if (v !== from) for (const [dd, z] of NEAR_SPLIT) out.push(pt(v - d * dd, z));
        out.push({ at: pt(v, 0), inSlot, outSlot });
        if (v !== to) for (const [dd, z] of [...NEAR_SPLIT].reverse()) out.push(pt(v + d * dd, z));
      } else if (!S.has(v + d) && !S.has(v - d)) out.push(pt(v, 0));
    }
    return out;
  };
  const lay = (items, src) => {
    let pts = [];
    let from = src;
    const placed = [];
    const flush = (to) => {
      if (!pts.length) return;
      const last = pts.at(-1);
      const list = run(pts, to ? HEAD(to.at[0] - last[0], to.at[1] - last[1]) : null);
      if (from) outOf(list, from.obj, from.slot);
      if (to) into(list, to.obj, to.inSlot);
      pts = [];
    };
    for (const it of items) {
      if (Array.isArray(it)) {
        pts.push(it);
        continue;
      }
      const m = { ...it, obj: splitter(it.at[0], it.at[1]) };
      flush(m);
      from = { obj: m.obj, slot: it.outSlot };
      placed.push(m);
    }
    flush(null);
    return placed;
  };
  const mergeSlots = () => {
    const feeders = new Map();
    for (const b of B) if (b.itemId === belt.id && b.outputObjIdx >= 0 && B[b.outputObjIdx].itemId === belt.id) {
      if (!feeders.has(b.outputObjIdx)) feeders.set(b.outputObjIdx, []);
      feeders.get(b.outputObjIdx).push(b);
    }
    for (const [k, list] of feeders) {
      if (list.length < 2) continue;
      const straight = B[k].inputObjIdx;
      const side = list.filter((b) => b.index !== straight).sort((a, b) => a.localOffset[0].y - b.localOffset[0].y || a.localOffset[0].x - b.localOffset[0].x);
      let slot = list.length > side.length ? 2 : 1;
      for (const b of side) b.outputToSlot = slot++;
    }
  };
  return { bt, run, into, outOf, splitter, track, lay, mergeSlots };
}

/**
 * 「建设纬度」（gamedata.js 的 LAT_ZONES，网页左栏）：z 是 key（equator / mid / high / polar）或 latZone() 的结果，没给按赤道。
 * 阵列东西向按那一片最窄的格（ew）排，图高不超过那一片最矮的纬度带（rows）、宽不超过一圈（cells）
 */
export const zoneOpt = (z) => (z && typeof z === 'object' ? z : latZone(z || 'equator'));
/** 说明里讲纬度的那一句（name 机器名） */
export const zoneNote = (name, p, height, z) =>
  z.free
    ? `${name}东西隔 ${p} 格，按「建设纬度」${z.name}（南北纬 ${z.from}°~${z.to}°）最窄的格（${+z.ew.toFixed(3)}）排，贴在那一片都不会撞。`
    : `${name}东西隔 ${p} 格，按「建设纬度」${z.name}（南北纬 ${z.from}°~${z.to}°）最窄的格（${+z.ew.toFixed(3)}）排；图高 ${height} 格，放得进那一片的纬度带（最矮 ${z.rows} 格），贴在那一片都不会撞。`;
