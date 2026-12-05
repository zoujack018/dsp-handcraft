// 电磁轨道弹射器阵列：照用户给的「4000电磁炮」（整星蓝图）赤道带的排法铺一块，加一座物流站出太阳帆。不走排产线的搜索。
//
// 原图赤道带的格子（下面叫「原图排法」）：
//   一条东西向的带，带北 3 格一排弹射器（分拣器长 1）、带南 4 格一排（分拣器长 2）；一排里弹射器东西隔 10 格，南北两排错开 5 格。
//   带和带南北隔 14 格（上一条带的北排和下一条带的南排隔 7 格）。卫星配电站占南排的弹射器位：每隔一条带一排，东西隔 40 格，相邻两排错开 20 格。
//   弹射器朝向 270；分拣器的两头坐标、朝向、长度、口号照原图抄（北排进弹射器 1 号口，南排 0 号口）。
//
// 这里：一条带从站东面中间的口（10 号）出来往东走，到头拐上 14 格往西走，再拐上往东……蛇形来回，一张图一条带。
// 站在西南角；弹射器离站至少 7 格、离带子拐弯那一竖至少 3 格，配电站不放在南排最东头的位上（离开赤道东西向格子变窄，game-rules 第 26 条）。
// 带子、分拣器、物流站（星际 / 行星内）、站出货叠几层、翘曲器格、供电、喷增产剂、宽长上限照生成器左栏和顶上的选项：
//   供电：卫星配电站先照原图排法放、再贪心补；电力感应塔放在一排里两台弹射器中间的空格、站北边一格，贪心补；都要盖住每台弹射器、
//     每个分拣器（取料那头）、物流站、喷涂机，彼此连得上（plan/power.js 的半径），最后倒序删掉多余的。不放就不放。
//   喷增产剂：站口那条带上 x=6 骑一台喷涂机（顺着带朝东），站南面东边的口（8 号）出增产剂带，绕到喷涂机背后那格上方第 1 层断头
//     （game-rules 第 14、24 条、43 条 Y2）；弹射器整体往东挪 2 格，让开喷涂机前后两格。
//   一条带每分钟运多少：带速 × 站出货叠几层，按每台弹射器的弹射速度算一张图最多几台，超过就分几份粘贴（同分馏塔阵列）。
import { toStr } from '../codec/parser.js';
import { GAME_VERSION, stationSettings } from '../emit/blueprint.js';
import { powerReach } from '../plan/power.js';
import buildingsData from '../../data/Buildings.json' with { type: 'json' };

const EJ = 2311;
const SUB = 2212;
const TESLA = 2201;
const COATER = 2313;
const SAIL = 1501;
const WARPER = 1210;
const BELTS = { 1: { id: 2001, model: 35, perMin: 360, name: '传送带' }, 2: { id: 2002, model: 36, perMin: 720, name: '高速传送带' }, 3: { id: 2003, model: 37, perMin: 1800, name: '极速传送带' } };
const SORTER_MODEL = { 2011: 41, 2012: 42, 2013: 43, 2014: 483 };
const STATION_ID = { ils: 2104, pls: 2103 };
const PRO = [null, 1141, 1142, 1143]; // 增产剂 Mk.I~III
const SPRAYS = [0, 12, 24, 60]; // 一个增产剂喷几次

const ROW = 14; // 带和带南北隔几格
const UP = 3; // 北排在带北几格
const DOWN = 4; // 南排在带南几格
const PITCH = 10; // 一排里弹射器东西隔几格
const END = 3; // 弹射器、配电站离带子拐弯那一竖至少几格
const PORT = { slot: 10, dx: 2 }; // 站东面中间的口：口上那节带子在站中心东边 2 格
const COATER_X = 6; // 喷涂机骑在站口那条带的 x=6 上（背后那格 x=5：再近的话，离开赤道东西向变窄，那节增产剂带碰站身）
const PRO_SLOT = 8; // 增产剂从站南面东边的口出
/** 增产剂带：站南面 8 号口往南两节，拐东到 x=5，往北坡上去（每格半层）到喷涂机背后那格上方第 1 层断头 */
const PRO_PATH = [[1, -2, 0], [1, -3, 0], [1, -4, 0], [2, -4, 0], [3, -4, 0], [4, -4, 0], [5, -4, 0], [5, -3, 0], [5, -2, 0], [5, -1, 0.5], [5, 0, 1]];
/** 每条带上北排第一台离带子西头几格（南排再错开 5 格）；放喷涂机时往东挪 2 格 */
const firstUp = (spray) => (spray ? 7 : 5);

/** 喷增产剂：弹射速度、工作功率的倍数（Mk.I/II/III 加速 25/50/100%，耗电 +30/70/150%） */
export const SPRAY = [
  { name: '不喷', speed: 1, power: 1 },
  { name: '增产剂 Mk.I', speed: 1.25, power: 1.3 },
  { name: '增产剂 Mk.II', speed: 1.5, power: 1.7 },
  { name: '增产剂 Mk.III', speed: 2, power: 2.5 },
];
const BASE_RATE = 20; // 每台每分钟（充能 120 帧 + 冷却 60 帧）
export const WORK_MW = 1.8; // 工作功率（30000 J/帧）
export const IDLE_MW = 0.06;
export const perEjector = (spray = 3) => BASE_RATE * SPRAY[spray].speed;

/** 命令行的默认：极速带、极速分拣器、星际站出货叠 4 层、卫星配电站、喷 Mk.III（网页照左栏和顶上的选项传） */
const DEFAULTS = { spray: 3, orbit: 1, belt: 3, sorter: 2013, station: 'ils', pile: 4, power: 'substation', warper: false, maxWidth: null, maxHeight: null, maxAspect: null };
const optionsOf = (o) => {
  const x = { ...DEFAULTS, ...Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) };
  x.spray = Math.max(0, Math.min(3, Math.floor(Number(x.spray)) || 0));
  x.belt = BELTS[x.belt] ? Number(x.belt) : 3;
  x.sorter = SORTER_MODEL[x.sorter] ? Number(x.sorter) : 2013;
  x.station = x.station === 'pls' ? 'pls' : 'ils';
  x.pile = Math.max(1, Math.min(4, Math.floor(Number(x.pile)) || 1));
  x.power = ['substation', 'tesla'].includes(x.power) ? x.power : '';
  x.warper = !!x.warper && x.station === 'ils';
  return x;
};

/**
 * 一张图的格子：rows 条带、每条带上北排、南排各 m 个位。
 * 返回各个位（x, y 是弹射器中心，bx, by 是它取料的那节带子）和带子的东西两头。坐标以站中心为原点。
 */
function grid(rows, m, o) {
  const xL = PORT.dx; // 带子西头（第一条带的西头就是站口那节）
  const f = firstUp(o.spray);
  const xR = xL + f + 5 + PITCH * (m - 1) + END; // 南排最后一个位再往东 END 格
  const slots = [];
  for (let r = 0; r < rows; r++) {
    const by = ROW * r;
    for (let k = 0; k < m; k++) {
      slots.push({ r, k, side: 'up', x: xL + f + PITCH * k, y: by + UP, bx: xL + f + PITCH * k, by });
      slots.push({ r, k, side: 'down', x: xL + f + 5 + PITCH * k, y: by - DOWN, bx: xL + f + 5 + PITCH * k, by });
    }
  }
  return { xL, xR, rows, m, slots };
}

/** 带子按流向的每一格：第 0 条带往东，到头往北拐上下一条，往西……（站口那节在最前） */
function beltPath(rows, xL, xR, lastTo = null) {
  const path = [];
  for (let r = 0; r < rows; r++) {
    const y = ROW * r;
    const east = r % 2 === 0;
    const from = east ? xL : xR;
    let to = east ? xR : xL;
    if (r === rows - 1 && lastTo != null) to = lastTo;
    const step = east ? 1 : -1;
    for (let x = from; east ? x <= to : x >= to; x += step) path.push([x, y, 0]);
    if (r < rows - 1) for (let y1 = y + 1; y1 < y + ROW; y1++) path.push([to, y1, 0]);
  }
  return path;
}

const d2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
/** pts 里离 c 不超过 r 的下标：按 r 见方的格子分桶，只看周围 9 个桶 */
function within(pts, r) {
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
function greedy(targets, cands, init, cover, link) {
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

/**
 * 供电：返回 { sub: 放了卫星配电站的位（下标集合）, towers: 电力感应塔 [{x, y}] }；不放供电为空；补不全返回 null。
 * extra 是另外要供电的点（物流站、喷涂机）
 */
function placePower(slots, m, o, extra) {
  if (!o.power) return { sub: new Set(), towers: [] };
  const targets = extra.map((p) => ({ x: p.x, y: p.y, own: null }));
  if (o.power === 'substation') {
    // 候选：南排除最东头的位；放了配电站，这一位上的弹射器、分拣器就没了
    const cands = [];
    const candOf = new Map();
    slots.forEach((s, i) => {
      if (s.side !== 'down' || s.k >= m - 1) return;
      candOf.set(i, cands.length);
      cands.push({ x: s.x, y: s.y, slot: i });
    });
    slots.forEach((s, i) => {
      const own = candOf.get(i) ?? null;
      targets.push({ x: s.x, y: s.y, own }, { x: s.bx, y: s.by, own });
    });
    const init = cands.flatMap((c, i) => {
      const s = slots[c.slot];
      return s.r % 2 === 0 && s.k % 4 === ((s.r / 2) % 2 === 0 ? 1 : 3) ? [i] : [];
    });
    const { cover, link } = powerReach('substation');
    const got = greedy(targets, cands, init, cover, link);
    return got && { sub: new Set(got.map((i) => cands[i].slot)), towers: [] };
  }
  // 电力感应塔：一排里相邻两台弹射器中间的空格（北排、南排都行），再加站北边一格（离站中心 5 格，站身外）
  const cands = [{ x: 0, y: 5 }];
  for (const s of slots) if (s.k < m - 1) cands.push({ x: s.x + 5, y: s.y });
  for (const s of slots) targets.push({ x: s.x, y: s.y, own: null }, { x: s.bx, y: s.by, own: null });
  const { cover, link } = powerReach('tesla');
  const got = greedy(targets, cands, [], cover, link);
  return got && { sub: new Set(), towers: got.map((i) => cands[i]) };
}

const powerTargets = (o) => [{ x: 0, y: 0 }, ...(o.spray ? [{ x: COATER_X, y: 0 }] : [])];

/** 半格外框用的半宽：站 3、弹射器 2、卫星配电站 3，带子、塔、喷涂机 0 */
const HALF = { 2104: 3, 2103: 3, [EJ]: 2, [SUB]: 3 };

/** 一张图的外框（宽、高），和出图时平移、裁边的算法一样 */
function extent(g, keep, pw, o, lastTo = null) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const at = (x, y, h) => {
    x0 = Math.min(x0, Math.floor(x) - h);
    y0 = Math.min(y0, Math.floor(y) - h);
    x1 = Math.max(x1, Math.ceil(x) + h);
    y1 = Math.max(y1, Math.ceil(y) + h);
  };
  at(0, 0, 3);
  for (const [x, y] of beltPath(g.rows, g.xL, g.xR, lastTo)) at(x, y, 0);
  if (o.spray) for (const [x, y] of PRO_PATH) at(x, y, 0);
  keep.forEach((s, i) => at(s.x, s.y, pw.sub.has(i) ? 3 : 2));
  for (const t of pw.towers) at(t.x, t.y, 0);
  return { width: x1 - x0 + 1, height: y1 - y0 + 1, x0, y0 };
}

/** 宽、长、长宽比上限 */
const fits = (e, o) =>
  (o.maxWidth == null || e.width <= o.maxWidth) && (o.maxHeight == null || e.height <= o.maxHeight) && (o.maxAspect == null || Math.max(e.width, e.height) / Math.min(e.width, e.height) <= o.maxAspect + 1e-9);

/** 一张图放 n 台：挑带子条数、每条带的位数，装得下 n 台、在上限以内、外接 16:9 框最小的 */
function sizeFor(n, o) {
  let best = null;
  const none = { sub: new Set(), towers: [] };
  for (let rows = 1; rows <= 30; rows++) {
    if (o.maxHeight != null && extent(grid(rows, 2, o), [], none, o).height > o.maxHeight + 1) break; // 带子再多只会更长
    for (let m = 2; m <= 80; m++) {
      const g = grid(rows, m, o);
      if (g.slots.length < n) continue;
      // 先不放供电粗判外框（配电站只会让下沿多出 1 格）：太宽就不用再加位了，太窄（竖长）接着加
      const e0 = extent(g, g.slots, none, o);
      if (o.maxWidth != null && e0.width > o.maxWidth) break;
      if (o.maxAspect != null && e0.width > (e0.height + 1) * o.maxAspect + 1e-9) break;
      if (o.maxAspect != null && e0.height > e0.width * o.maxAspect + 1e-9) continue;
      const pw = placePower(g.slots, m, o, powerTargets(o));
      if (!pw || g.slots.length - pw.sub.size < n) continue;
      const e = extent(g, g.slots, pw, o);
      if (!fits(e, o)) continue;
      const box = Math.max(e.width / 16, e.height / 9);
      if (!best || box < best.box - 1e-9) best = { rows, m, box };
      break;
    }
  }
  return best;
}

/**
 * 蓝图生成器画图用的模型（字段同 web/src/model.js 的 renderModel、分馏阵列的 arrayModel）：
 * 弹射器按排（同一个 y）一组、字母 A，分拣器从带子那节取料送进弹射器，供电设施、物流站、太阳帆带、增产剂带和喷涂机
 */
export function ejectorModel(r) {
  const B = r.bp.buildings;
  const P = (b) => ({ x: Math.round(b.localOffset[0].x), y: Math.round(b.localOffset[0].y) });
  const isBelt = (b) => b && b.itemId >= 2001 && b.itemId <= 2003;
  const byY = new Map();
  for (const e of B.filter((b) => b.itemId === EJ)) {
    const p = P(e);
    if (!byY.has(p.y)) byY.set(p.y, []);
    byY.get(p.y).push(p.x);
  }
  const rows = [...byY]
    .sort((a, b) => a[0] - b[0])
    .map(([cy, xs]) => ({ cy, groups: [{ id: `e${cy}`, letter: 'A', item: '太阳帆', factory: '电磁轨道弹射器', kind: 'ejector', count: xs.length, centers: xs.sort((a, b) => a - b), below: 2, above: 2 }] }));
  const sorters = B.filter((b) => b.itemId >= 2011 && b.itemId <= 2014).map((s) => ({ x: s.localOffset[0].x, y0: s.localOffset[1].y, y1: s.localOffset[0].y, io: 'in', itemId: SAIL, factoryItem: '太阳帆', len: s.parameters?.length ?? 1 }));
  const st = B.find((b) => b.itemId === 2104 || b.itemId === 2103);
  const pro = PRO[r.spray];
  // 两条带：从站口出来一直走到头；楼层照分馏阵列（半层 L2、一层 L3）
  const routes = B.filter((b) => isBelt(b) && b.inputObjIdx === st?.index).map((h) => {
    const cells = [];
    for (let b = h; isBelt(b); b = b.outputObjIdx >= 0 ? B[b.outputObjIdx] : null) cells.push([P(b).x, P(b).y, Math.max(0, Math.round(b.localOffset[0].z * 2))]);
    return { itemId: h.inputFromSlot === PRO_SLOT ? pro : SAIL, cells, inPort: false, outPort: false };
  });
  const sub = r.power === 'substation';
  const reach = powerReach(sub ? 'substation' : 'tesla');
  return {
    width: r.width,
    height: r.height,
    rotated: false,
    origin: { x: 0, y: 0 },
    rows,
    items: { [SAIL]: { name: '太阳帆', letter: 's', rate: r.ejectors * r.per }, ...(pro ? { [pro]: { name: SPRAY[r.spray].name, letter: 'p', rate: r.proPerMin } } : {}) },
    segments: [],
    legs: [],
    sorters,
    power: r.power ? { name: sub ? '卫星配电站' : '电力感应塔', size: sub ? 3 : 1, cover: reach.cover, nodes: B.filter((b) => b.itemId === (sub ? SUB : TESLA)).map(P) } : null,
    stations: st ? [P(st)] : [],
    stubs: [],
    routes,
    devices: B.filter((b) => b.itemId === COATER).map((b) => ({ ...P(b), kind: 'coater', yaw: b.yaw[0] })),
    streets: [],
    trunk: null,
  };
}

/**
 * 弹射器阵列。rate 每分钟要打出去的太阳帆；选项见 DEFAULTS（spray 喷的增产剂 0~3、orbit 发往几号轨道、belt 1~3、sorter 分拣器 ID、
 * station 'ils' | 'pls'、pile 站出货叠几层 1~4、power 'substation' | 'tesla' | ''、warper 星际站放翘曲器格、maxWidth / maxHeight / maxAspect 上限）。
 * 一张图（一条带）放不下就分几份粘贴：返回其中一份。
 */
export function ejectorArray(rate, opts = {}) {
  const o = optionsOf(opts);
  const per = perEjector(o.spray);
  const need = Math.ceil(rate / per - 1e-9);
  const beltMin = BELTS[o.belt].perMin * o.pile;
  const cap = Math.max(1, Math.floor(beltMin / per));
  // 一份放不下（台数超过一条带的运力，或宽长上限太小）就多分几份
  let copies = Math.max(1, Math.ceil(need / cap));
  let n = Math.ceil(need / copies);
  let size = sizeFor(n, o);
  while (!size && n > 1) {
    copies++;
    n = Math.ceil(need / copies);
    size = sizeFor(n, o);
  }
  if (!size) throw new Error('弹射器阵列：宽度、长度上限太小，一台都放不下');
  const { rows, m } = size;
  const g = grid(rows, m, o);
  const extra = powerTargets(o);
  // 多出来的弹射器位：顺着带子从末端往回空出来（空出的位不再参与供电），供电重新放，空到刚好还够 n 台为止（二分找最多能空几个）。
  // 最后一条带上最先到的那个位留到最后才空（它撑着图的上沿，宽长、长宽比上限不变）；带子截到最后一条带上最后一台再往外 END 格
  const lastRow = rows - 1;
  const lastEast = lastRow % 2 === 0;
  const along = (s) => s.r * 100000 + (s.r % 2 === 0 ? s.x : -s.x); // 顺着蛇形带子的先后
  const order = g.slots.map((s, i) => i).sort((a, b) => along(g.slots[b]) - along(g.slots[a]));
  const top = order.filter((i) => g.slots[i].r === lastRow).at(-1);
  order.splice(order.indexOf(top), 1);
  order.push(top);
  const lastToOf = (k) => {
    const xs = k.filter((s) => s.r === lastRow).map((s) => s.x);
    return k.length < g.slots.length && xs.length ? (lastEast ? Math.max(...xs) + END : Math.min(...xs) - END) : null;
  };
  const trial = (cut) => {
    const drop = new Set(order.slice(0, cut));
    const k = g.slots.filter((s, i) => !drop.has(i));
    const p = placePower(k, m, o, extra);
    return p && k.length - p.sub.size >= n && fits(extent(g, k, p, o, lastToOf(k)), o) ? { keep: k, pw: p } : null;
  };
  let best = trial(0);
  let lo = 0;
  let hi = Math.max(0, g.slots.length - n);
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    const t = trial(mid);
    if (t) {
      best = t;
      lo = mid;
    } else hi = mid - 1;
  }
  const { keep, pw } = best;
  const lastTo = lastToOf(keep);

  // ---------- 记录 ----------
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
  // 物流站：模板同排产线出的站；太阳帆（本地、星际都需求）10 号口送出，喷增产剂时增产剂需求、8 号口送出，星际站可再放一格翘曲器
  const stId = STATION_ID[o.station];
  const stTpl = Object.values(buildingsData.buildings).find((b) => b.itemId === stId);
  const st = add(base(stId, stTpl.modelIndex, 0, 0));
  const params = Object.assign(structuredClone(stTpl.parameters), stationSettings(null, stId));
  params.storage = params.storage.map(() => ({ itemId: 0, localRole: 0, remoteRole: 0, max: 0, lockAmount: 0 }));
  params.storage[0] = { itemId: SAIL, localRole: 2, remoteRole: 2, max: o.station === 'pls' ? 5000 : 10000, lockAmount: 0 };
  params.slots = params.slots.map(() => ({ dir: 0, storageIdx: 0 }));
  params.slots[PORT.slot] = { dir: 1, storageIdx: 1 };
  if (o.spray) {
    params.storage[1] = { itemId: PRO[o.spray], localRole: 2, remoteRole: 2, max: 1000, lockAmount: 0 };
    params.slots[PRO_SLOT] = { dir: 1, storageIdx: 2 };
  }
  if (o.warper) params.storage[params.storage.length - 1] = { itemId: WARPER, localRole: 0, remoteRole: 2, max: 1000, lockAmount: 0 };
  params.pilerCount = o.pile;
  st.parameters = params;
  // 带子：一条一条从站口接出来，方向照下一节，最后一节照上一节
  const belt = BELTS[o.belt];
  const HEAD = (dx, dy) => (dx > 0 ? 90 : dx < 0 ? 270 : dy > 0 ? 0 : 180);
  const chain = (path, slot) => {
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
  const sailPath = beltPath(rows, g.xL, g.xR, lastTo);
  const sail = chain(sailPath, PORT.slot);
  const beltAt = new Map(sailPath.map(([x, y], i) => [`${x},${y}`, sail[i]]));
  if (o.spray) {
    chain(PRO_PATH, PRO_SLOT);
    const c = add(base(COATER, 120, COATER_X, 0, 90));
    Object.assign(c, { outputToSlot: 14, inputFromSlot: 15, outputFromSlot: 15, inputToSlot: 14 });
  }
  // 弹射器、分拣器、配电站
  let ejectors = 0;
  keep.forEach((s, i) => {
    if (pw.sub.has(i)) {
      add(base(SUB, 68, s.x, s.y));
      return;
    }
    const bt = beltAt.get(`${s.bx},${s.by}`);
    if (!bt) throw new Error(`弹射器阵列：(${s.bx},${s.by}) 没有带子`);
    const e = add(base(EJ, 72, s.x, s.y, 270));
    e.parameters = { orbitId: o.orbit, tenfoldSpeed: false };
    ejectors++;
    const up = s.side === 'up';
    const so = add(base(o.sorter, SORTER_MODEL[o.sorter], s.bx, s.by, up ? 0 : 180));
    so.localOffset = [
      { x: s.bx, y: s.by + (up ? -0.0002 : 0.0002), z: -0.0007 },
      { x: s.bx, y: s.by + (up ? 1.2113 : -2.2113), z: 0.0042 },
    ];
    so.parameters = { length: up ? 1 : 2 };
    Object.assign(so, { inputObjIdx: bt.index, inputFromSlot: -1, inputToSlot: 1, outputObjIdx: e.index, outputToSlot: up ? 1 : 0, outputFromSlot: 0 });
  });
  for (const t of pw.towers) add(base(TESLA, 44, t.x, t.y));

  // ---------- 平移到从 0 开始、外框 ----------
  const ext = extent(g, keep, pw, o, lastTo);
  for (const b of B) for (const q of b.localOffset) { q.x -= ext.x0; q.y -= ext.y0; }
  const { width, height } = ext;
  const subs = pw.sub.size;
  const s = SPRAY[o.spray];
  const peak = ejectors * per;
  const workMW = ejectors * WORK_MW * s.power;
  const proPerMin = o.spray ? peak / SPRAYS[o.spray] : 0;
  const bp = {
    header: {
      layout: 10,
      icons: [EJ, SAIL, 0, 0, 0],
      time: new Date(),
      gameVersion: GAME_VERSION,
      shortDesc: opts.title ?? `弹射器阵列 ${ejectors} 台`,
      desc: `${width}×${height} 格；电磁轨道弹射器 ${ejectors} 台（${o.orbit} 号轨道），太阳帆${o.spray ? `喷${s.name}` : '不喷'}，全开每分钟 ${Math.round(peak)} 个；全开用电约 ${Math.round(workMW)} MW。dsp-handcraft 生成`,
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
  const notes = [
    `每台弹射器按每分钟 ${per} 个算（${o.spray ? `太阳帆喷了${s.name}，加速 ${Math.round((s.speed - 1) * 100)}%` : '太阳帆不喷增产剂'}）；只有看得见轨道的那会儿才打，实际平均比这低（原图 4000 台平均约四成多在打）。`,
    `一条${belt.name}、物流站出货叠 ${o.pile} 层，每分钟运 ${beltMin} 个，一张图最多 ${cap} 台。`,
    o.spray
      ? `${stName}需求太阳帆和${s.name}（${o.station === 'pls' ? '本地' : '本地、星际都是'}），站口后面那台喷涂机给帆喷上，增产剂每分钟约 ${+proPerMin.toFixed(1)} 个。`
      : `${stName}需求太阳帆（${o.station === 'pls' ? '本地' : '本地、星际都是'}）。`,
    o.power ? `${o.power === 'substation' ? '卫星配电站' : '电力感应塔'}只管分电，要接到你的电网上。` : '没放供电设施，要自己接电。',
    `用电：全开约 ${Math.round(workMW)} MW（每台 ${+(WORK_MW * s.power).toFixed(2)} MW），待机每台 ${IDLE_MW * 1000} kW。`,
  ];
  if (copies > 1) notes.unshift(`要 ${need} 台，分 ${copies} 份粘贴，每份 ${ejectors} 台。`);
  // 图例（蓝图生成器的说明最后一条）
  const legend = [
    '图中 A 是电磁轨道弹射器（先画成方块），一条太阳帆带从物流站出来蛇形走完，每台一个分拣器取料',
    o.power === 'substation' ? '黄框是卫星配电站' : o.power === 'tesla' ? '黄圈是电力感应塔' : '',
    o.spray ? '站口后面的菱形是喷涂机，增产剂带从站南边绕过来、坡上第 1 层接到它背后（在 L2、L3 查看）' : '',
  ].filter(Boolean).join('；') + '。';
  return { str: toStr(bp), bp, width, height, ejectors, subs, towers: pw.towers.length, copies, need, per, rows, m, notes, legend, workMW, proPerMin, spray: o.spray, orbit: o.orbit, power: o.power, station: o.station, sorter: o.sorter, cap };
}
