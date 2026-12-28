// 射线接收站阵列：照用户给的「修复版全球锅盖6w（带透镜）」（整星蓝图，out/exp-tab/ref/guogai.txt）的排法铺一块，加一座物流站。不走排产线的搜索。
//
// 原图（赤道那个区）的排法：
//   射线接收站朝向 0、出临界光子，一排一排，排和排南北隔 8 格；东西隔 8 格，赤道那条带靠南北两边的地方隔 9 格。
//   两排之间走一条东西向的带，透镜带和光子带交替：透镜带每到一列骑一台四向分流器，往北、往南各分一截短带直插上下两台接收站
//   （北边那台从南口 1 号进，南边那台从北口 0 号进）；光子带收上下两台接收站另一个口出来的短带。不用分拣器。
//   贴着接收站、分流器的那几节带子坐标照原图抄（离中心 0.1987、1.0732、2.0047、2.8791 格这些，高度也有一点点差）。
//   接收站建造盒（out/colliders 模型 73）：盘面是两块 7.48 × 4.30 格交叉、离地 4.5~5.5 m，主体 4.66 × 3.74 格、0~10 m；
//   四向分流器（模型 38）十字形 1.89 × 0.99 格、0~2.3 m，所以分流器和带子都能钻到盘面底下。一排里两台接收站的盘面
//   东西挨着，间距 × 格宽要不小于 7.48：原图赤道附近隔 8、赤道那条带的南北边隔 9；这里按「建设纬度」那一片最窄的格：赤道、中纬、高纬 9，极地 10。
// 产量（游戏代码 PowerGeneratorComponent.GameTick_Gamma、EnergyCap_Gamma_Req；数据同 dsp-solver 的配方 21208）：
//   带引力透镜每台每分钟 12 个临界光子；透镜喷了增产剂按加速档再乘（Mk.I/II/III：1.25/1.5/2）；
//   一个透镜用 3600 次、每 10 帧扣一次，即 10 分钟一个。接收站要看得见恒星才出光子。接收站、分流器不用电。
//
// 这里：物流站在西南角（站中心是原点）。
//   最下面一条透镜带从站东面中间的口（10 号）往东走；上面还有透镜带时，走到东头拐上去成一条竖带，每到一条透镜带骑一台分流器往西分出去
//   （最上面那条直接拐过去）。光子带都往西流，在站正北那一列（x = 0）并成一条竖带往南，进站北面中间的口（1 号）。透镜、光子两张网不交叉。
//   光子不能叠，一条带的速度就是一张图的上限（极速带每分钟 1800 个：喷 Mk.III 75 台、不喷 150 台），再多分几份粘贴。
//   纬度同发射井阵列跟左栏「建设纬度」：东西向按那一片最窄的格排，图高、宽不超过那一片的纬度带。
//   喷增产剂：站口那条透镜带上 x=6 骑一台喷涂机，站南面东边的口（8 号）出增产剂带绕到喷涂机背后那格上方第 1 层断头（同弹射器、发射井阵列）。
//   供电只管物流站和喷涂机：电力感应塔在站东南 (3, −3)（增产剂带圈里），卫星配电站在站西 8 格。
import { toStr } from '../vendor/codec/parser.js';
import { GAME_VERSION } from '../gamedata.js';
import { beltNotes, SUB, TESLA, COATER, PRO_SLOT, BELTS, PRO, SPRAYS, SPRAY, SPLITTER, SLOT, optionsOf, fits, singleExtent, records, zoneOpt, zoneNote, network, gridBlock } from './common.js';
import { powerReach } from '../rules/power.js';
import { RECEIVER_WORK_MW, RECEIVER_IDLE_MW } from './specs.js';

const RECEIVER = 2208;
const RECEIVER_MODEL = 73;
const PHOTON = 1208;
const LENS = 1209;

const ROW = 8; // 排距
const X0 = 10; // 第一列接收站的 x（站中心是原点）：盘面离站十字、喷涂机都够远
const EAST = 4; // 最后一列到东边透镜竖带
const DISH = 2 * 3.7403; // 盘面东西宽（格）
const MAX_ROWS = 12;
const maxM = (p) => Math.floor(280 / p) + 1; // 每排最多几台（宽约 300 格）
const pitchAt = (r) => Math.ceil(DISH / r - 1e-9);
const ratioOf = (o) => o.zone.ew;

// 原图里贴着建筑的带子：[离中心多远, 高度]
export const LENS_STUB = [[0.1987, 0.0001], [1.0732, 0.0034], [2.0047, 0.0118], [2.8791, 0.0037]]; // 从分流器往接收站（离分流器多远）
export const PHOTON_STUB = [[1.1209, 0.0037], [1.9953, 0.0118], [3, 0]]; // 从接收站往光子带（离接收站多远），下一格就是光子带
const PORT_LENS = { slot: 10, x: 2, y: 0 };
const PORT_PHOTON = { slot: 1, x: 0, y: 2 };
const TOWER_AT = { x: 3, y: -3 };
const SUB_AT = { x: -8, y: 0 }; // 东西隔 7 在格宽 0.829 时顶盘压到站（game-rules 第 39 条）

const BASE_RATE = 12; // 带透镜每台每分钟
export const LENS_PER_MIN = 0.1; // 每台每分钟用几个透镜
export const WORK_MW = RECEIVER_WORK_MW; // 数在 specs.js（网页后台一开就要）
export const IDLE_MW = RECEIVER_IDLE_MW;
export const perReceiver = (spray = 3) => BASE_RATE * SPRAY[spray].speed;

const DEFAULTS = { spray: 3, belt: 3, sorter: 2013, station: 'ils', pile: 4, power: 'tesla', zone: 'equator', warper: false, maxWidth: null, maxHeight: null, maxAspect: null };

/** 第 i 排（从下往上，中心 y = 8i + 4）：透镜从哪条带、哪个口进，光子从哪个口出、到哪条带 */
const rowOf = (i) => {
  const y = ROW * i + 4;
  return i % 2 === 0 ? { y, lensY: y - 4, lensSlot: 1, photonY: y + 4, photonSlot: 0 } : { y, lensY: y + 4, lensSlot: 0, photonY: y - 4, photonSlot: 1 };
};

/** 放 n 台、每排 m 台、东西隔 p 格：每台的排号、列号、位置（从下往上一排排填，最上一排可能不满） */
function slotsOf(n, m, p) {
  const out = [];
  for (let j = 0; j < n; j++) {
    const i = Math.floor(j / m);
    const k = j % m;
    out.push({ i, k, x: X0 + p * k, ...rowOf(i) });
  }
  return out;
}

/** 图的外框：站 ±3、接收站盘面 ±4、配电站 ±3、增产剂带、最东那条竖带 */
function extentOf(slots, p, m, o) {
  const rows = Math.max(...slots.map((s) => s.i)) + 1;
  const xE = X0 + p * (m - 1) + EAST;
  const x0 = o.power === 'substation' ? SUB_AT.x - 3 : -3;
  const top = ROW * rows; // 最上面那条带
  const y0 = o.spray ? -4 : -3;
  return singleExtent({ x0, y0, width: xE - x0 + 1, height: top - y0 + 1, xE, rows }, o, slots.length);
}

/** 一张图放 n 台：挑每排几台，装得下、在上限以内、外接 16:9 框最小的 */
function sizeFor(n, o) {
  let best = null;
  for (let m = 1; m <= n; m++) {
    const rows = Math.ceil(n / m);
    if (rows > MAX_ROWS) continue;
    if (rows > 1 && n - (rows - 1) * m < 1) continue;
    const h = ROW * rows + (o.spray ? 5 : 4);
    if (o.maxHeight != null && h > o.maxHeight) continue;
    const ratio = ratioOf(o, h);
    const p = pitchAt(ratio);
    if (m > maxM(p)) break;
    const e = extentOf(slotsOf(n, m, p), p, m, o);
    if (!fits(e, o)) continue;
    const box = Math.max(e.width / 16, e.height / 9);
    if (!best || box < best.box - 1e-9) best = { m, p, ratio, box };
  }
  return best;
}

/**
 * 蓝图生成器画图用的模型（字段同发射井阵列的 siloModel）：接收站按排（同一个 y）一组、字母 A；带子按段画（透镜网、光子网、增产剂带，
 * 遇分流器、并口断开），四向分流器、喷涂机画成设备，供电设施、物流站
 */
export function receiverModel(r) {
  const B = r.bp.buildings;
  const P = (b) => ({ x: Math.round(b.localOffset[0].x), y: Math.round(b.localOffset[0].y) });
  const isBelt = (b) => b && b.itemId >= 2001 && b.itemId <= 2003;
  const byY = new Map();
  for (const e of B.filter((b) => b.itemId === RECEIVER)) {
    const p = P(e);
    if (!byY.has(p.y)) byY.set(p.y, []);
    byY.get(p.y).push(p.x);
  }
  const rows = [...byY]
    .sort((a, b) => a[0] - b[0])
    .map(([cy, xs]) => ({ cy, groups: [{ id: `r${cy}`, letter: 'A', item: '临界光子', factory: '射线接收站', kind: 'receiver', count: xs.length, centers: xs.sort((a, b) => a - b), below: 4, above: 4 }] }));
  const st = B.find((b) => b.itemId === 2104 || b.itemId === 2103);
  const pro = PRO[r.spray];
  const slotItem = (slot) => {
    const sl = st?.parameters?.slots?.[slot];
    return sl?.dir ? st.parameters.storage[sl.storageIdx - 1]?.itemId : null;
  };
  // 一段：从「前面不是顺着来的带子」的那节开始，顺着走到建筑或并口（并口那格也画上，看得出并进去）
  const itemOf = (head) => {
    if (head.parameters?.iconId) return head.parameters.iconId;
    const from = head.inputObjIdx >= 0 ? B[head.inputObjIdx] : null;
    if (from === st) return slotItem(head.inputFromSlot) ?? LENS;
    if (from?.itemId === SPLITTER) return LENS;
    return PHOTON;
  };
  const routes = [];
  for (const head of B.filter((b) => isBelt(b) && !isBelt(B[b.inputObjIdx]))) {
    const cells = [];
    const push = (b) => {
      const c = [P(b).x, P(b).y, Math.max(0, Math.round(b.localOffset[0].z * 2))];
      const last = cells.at(-1);
      if (!last || last[0] !== c[0] || last[1] !== c[1] || last[2] !== c[2]) cells.push(c);
    };
    let outPort = false;
    for (let b = head; b; ) {
      push(b);
      if (b.outputObjIdx < 0 && b.parameters?.iconId === PHOTON) outPort = true;
      const n = b.outputObjIdx >= 0 ? B[b.outputObjIdx] : null;
      if (!isBelt(n)) break;
      if (n.inputObjIdx !== b.index) {
        push(n);
        break;
      }
      b = n;
    }
    routes.push({ itemId: itemOf(head), cells, inPort: head.inputObjIdx < 0 && !!head.parameters?.iconId, outPort });
  }
  const sub = r.power === 'substation';
  const reach = powerReach(sub ? 'substation' : 'tesla');
  return {
    width: r.width,
    height: r.height,
    rotated: false,
    origin: { x: 0, y: 0 },
    rows,
    items: { [PHOTON]: { name: '临界光子', letter: 'h', rate: r.peak }, [LENS]: { name: '引力透镜', letter: 'l', rate: r.lensPerMin }, ...(pro ? { [pro]: { name: SPRAY[r.spray].name, letter: 'p', rate: r.proPerMin } } : {}) },
    segments: [],
    legs: [],
    sorters: [],
    power: r.power ? { name: sub ? '卫星配电站' : '电力感应塔', size: sub ? 3 : 1, cover: reach.cover, nodes: B.filter((b) => b.itemId === (sub ? SUB : TESLA)).map(P) } : null,
    stations: st ? [P(st)] : [],
    stubs: [],
    routes,
    devices: B.filter((b) => b.itemId === SPLITTER || b.itemId === COATER).map((b) => ({ ...P(b), kind: b.itemId === SPLITTER ? 'splitter' : 'coater', yaw: b.yaw[0] })),
    streets: [],
    trunk: null,
  };
}

/**
 * 射线接收站阵列。rate 每分钟要的临界光子；选项见 DEFAULTS（spray 透镜喷的增产剂 0~3、belt 1~3、station 'ils' | 'pls' | ''、pile 站出货叠几层、
 * power 'substation' | 'tesla' | ''、zone 建设纬度（LAT_ZONES 的 key 或 latZone() 的结果）、warper、maxWidth / maxHeight / maxAspect）。sorter 不用（没有分拣器），留着和别的阵列同一套选项。
 * 给了 grid = { cols, rows } 就不看 rate：正好 rows 排、每排 cols 台。
 * 一条光子带运不过来就分几份粘贴：返回其中一份。独立检查（receiver-check.js）按返回的 narrow 查窄格。
 */
export function receiverArray(rate, opts = {}) {
  const o = optionsOf(DEFAULTS, opts);
  if (!o.station && !o.spray) o.power = '';
  o.zone = zoneOpt(o.zone);
  o.maxHeight = Math.min(o.maxHeight ?? Infinity, o.zone.rows);
  o.maxWidth = Math.min(o.maxWidth ?? Infinity, o.zone.cells);
  const per = perReceiver(o.spray);
  const belt = BELTS[o.belt];
  const cap = Math.max(1, Math.floor(belt.perMin / per + 1e-9));
  const fixed = opts.grid ? gridBlock(opts.grid, cap, ({ cols }) => ({ m: cols, p: pitchAt(ratioOf(o)), ratio: ratioOf(o) })) : null;
  const need = fixed ? fixed.need : Math.ceil(rate / per - 1e-9);
  let copies = fixed ? fixed.copies : Math.max(1, Math.ceil(need / cap));
  let n = Math.ceil(need / copies);
  let size = fixed ? fixed.got : sizeFor(n, o);
  while (!size && n > 1) {
    copies++;
    n = Math.ceil(need / copies);
    size = sizeFor(n, o);
  }
  if (!size) throw new Error('射线接收站阵列：宽度、长度上限太小，一台都放不下');
  const { m, p, ratio } = size;
  const slots = slotsOf(n, m, p);
  const ext = extentOf(slots, p, m, o);
  const { xE } = ext;

  // ---------- 记录 ----------
  const rec = records(o);
  const { B, add, base, station, spray } = rec;
  // 物流站：透镜需求、10 号口送出；临界光子供应、1 号口收进来；喷增产剂时增产剂需求、8 号口送出；星际站可再放一格翘曲器
  const st = station(LENS, PORT_LENS.slot, PRO_SLOT);
  if (st) {
    const params = st.parameters;
    const free = params.storage.findIndex((s, i) => !s.itemId && !(o.warper && i === params.storage.length - 1));
    params.storage[free] = { itemId: PHOTON, localRole: 1, remoteRole: 1, max: o.station === 'pls' ? 5000 : 10000, lockAmount: 0 };
    params.slots[PORT_PHOTON.slot] = { dir: 2, storageIdx: free + 1 };
  }

  const { run, into, outOf, track, lay, mergeSlots } = network(rec, belt);

  // 接收站
  for (const s of slots) {
    s.rec = add(base(RECEIVER, RECEIVER_MODEL, s.x, s.y));
    s.rec.parameters = { productId: PHOTON };
  }

  // 透镜带：每条带（y）上哪几列要往北、往南分
  const lensLines = new Map();
  for (const s of slots) {
    if (!lensLines.has(s.lensY)) lensLines.set(s.lensY, new Map());
    const cols = lensLines.get(s.lensY);
    if (!cols.has(s.x)) cols.set(s.x, []);
    cols.get(s.x).push(s);
  }
  const lensYs = [...lensLines.keys()].sort((a, b) => a - b);
  const topLens = lensYs.at(-1);

  const lensCols = (y) => [...(lensLines.get(y)?.keys() ?? [])].sort((a, b) => a - b);

  // 一串透镜带：最下面那条（y = 0，从站口往东）→ 上面还有透镜带时走到东头拐上去 → 东边竖带（中间每条透镜带骑一台分流器）→ 最上面那条往西
  const more = lensYs.length > 1;
  const spine = track('x', 0, PORT_LENS.x, more ? xE : Math.max(...lensCols(0)), lensCols(0), SLOT.W, SLOT.E);
  if (more) {
    spine.push(...track('y', xE, 1, topLens, lensYs.slice(1, -1), SLOT.S, SLOT.N));
    spine.push(...track('x', topLens, xE - 1, Math.min(...lensCols(topLens)), lensCols(topLens), SLOT.E, SLOT.W));
  }
  const splits = lay(spine, st ? { obj: st, slot: PORT_LENS.slot } : { item: LENS });
  // 中间几条透镜带：从竖带上那台分流器的西口出去
  for (const t of splits.filter((m) => m.at[0] === xE)) {
    const y = t.at[1];
    const cols = lensCols(y);
    splits.push(...lay(track('x', y, xE, Math.min(...cols), [xE, ...cols], SLOT.E, SLOT.W).slice(1), { obj: t.obj, slot: SLOT.W }));
  }
  // 每台骑在透镜带上的分流器往北、往南分短带，插进接收站
  for (const m of splits) {
    const [x, y] = m.at;
    for (const s of lensLines.get(y)?.get(x) ?? []) {
      const north = s.y > y;
      const list = run(LENS_STUB.map(([dd, z]) => [x, y + (north ? dd : -dd), z]), north ? 0 : 180);
      outOf(list, m.obj, north ? SLOT.N : SLOT.S);
      into(list, s.rec, s.lensSlot);
    }
  }

  // 光子带：每条（y）从最东那台往西流到 x = 1，并进 x = 0 那条往南的竖带；最上面那条直接拐下去，竖带进站北口
  const photonLines = new Map();
  for (const s of slots) photonLines.set(s.photonY, Math.max(photonLines.get(s.photonY) ?? -Infinity, s.x));
  const photonYs = [...photonLines.keys()].sort((a, b) => a - b);
  const topPhoton = photonYs.at(-1);
  const cellAt = new Map();
  const topPts = [];
  for (let x = photonLines.get(topPhoton); x >= 0; x--) topPts.push([x, topPhoton, 0]);
  for (let y = topPhoton - 1; y >= PORT_PHOTON.y; y--) topPts.push([0, y, 0]);
  const down = run(topPts, 180);
  if (st) into(down, st, PORT_PHOTON.slot);
  else down.at(-1).parameters = { iconId: PHOTON, count: 0 };
  down.forEach((b, i) => cellAt.set(`${topPts[i][0]},${topPts[i][1]}`, b));
  for (const y of photonYs.slice(0, -1)) {
    const pts = [];
    for (let x = photonLines.get(y); x >= 1; x--) pts.push([x, y, 0]);
    const list = run(pts, 270);
    list.forEach((b, i) => cellAt.set(`${pts[i][0]},${pts[i][1]}`, b));
    Object.assign(list.at(-1), { outputObjIdx: cellAt.get(`0,${y}`).index, outputToSlot: 1 });
  }
  // 接收站出光子的短带，并进光子带那一格
  for (const s of slots) {
    const north = s.photonY > s.y;
    const pts = PHOTON_STUB.map(([dd, z]) => [s.x, s.y + (north ? dd : -dd), z]);
    const list = run(pts, north ? 0 : 180);
    outOf(list, s.rec, s.photonSlot);
    Object.assign(list.at(-1), { outputObjIdx: cellAt.get(`${s.x},${s.photonY}`).index, outputToSlot: 1 });
  }

  // 并带的口号各占一个（common.js 的 network）
  mergeSlots();

  // 喷增产剂：站口那条透镜带上骑一台喷涂机，增产剂带从 8 号口出来
  spray(st);
  // 供电：只管物流站、喷涂机
  const towers = o.power === 'tesla' ? [TOWER_AT] : [];
  const subs = o.power === 'substation' ? [SUB_AT] : [];
  for (const t of towers) add(base(TESLA, 44, t.x, t.y));
  for (const t of subs) add(base(SUB, 68, t.x, t.y));

  // ---------- 平移到从 0 开始 ----------
  for (const b of B) for (const q of b.localOffset) { q.x -= ext.x0; q.y -= ext.y0; }
  const { width, height } = ext;
  const receivers = slots.length;
  const s = SPRAY[o.spray];
  const peak = receivers * per;
  const lensPerMin = receivers * LENS_PER_MIN;
  const proPerMin = o.spray ? lensPerMin / SPRAYS[o.spray] : 0;
  const bp = {
    header: {
      layout: 10,
      icons: [RECEIVER, PHOTON, 0, 0, 0],
      time: new Date(),
      gameVersion: GAME_VERSION,
      shortDesc: opts.title ?? `射线接收站阵列 ${receivers} 台`,
      desc: o.spray
        ? `${width}×${height} 格；射线接收站 ${receivers} 台，带引力透镜（喷${s.name}），全开每分钟 ${Math.round(peak)} 个临界光子。dspbp.com 生成`
        : `${width}×${height} 格；射线接收站 ${receivers} 台，带引力透镜，全开每分钟 ${Math.round(peak)} 个临界光子。dspbp.com 生成`,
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
  const notes = !st ? beltNotes(copies) : [
    o.spray
      ? `每台射线接收站按每分钟 ${per} 个临界光子算（带引力透镜，透镜喷了${s.name}，再快 ${Math.round((s.speed - 1) * 100)}%）；接收站要看得见恒星才出光子，转到背面会停。`
      : `每台射线接收站按每分钟 ${per} 个临界光子算（带引力透镜）；接收站要看得见恒星才出光子，转到背面会停。`,
    `光子不能叠，一条${belt.name}每分钟运 ${belt.perMin} 个，一张图最多 ${cap} 台。`,
    o.spray
      ? `${stName}供应临界光子、需求引力透镜和${s.name}；透镜每台 10 分钟用一个，全图每分钟约 ${+lensPerMin.toFixed(1)} 个，站口后面那台喷涂机给透镜喷上。`
      : `${stName}供应临界光子、需求引力透镜；透镜每台 10 分钟用一个，全图每分钟约 ${+lensPerMin.toFixed(1)} 个。`,
    o.power === 'substation' ? '卫星配电站只给物流站、喷涂机供电（接收站不用电），要接到你的电网上。'
      : o.power ? '电力感应塔只给物流站、喷涂机供电（接收站不用电），要接到你的电网上。' : '没放供电设施，物流站要自己接电（接收站不用电）。',
    zoneNote('射线接收站', p, height, o.zone),
  ];
  if (st && copies > 1) notes.unshift(`要 ${need} 台，分 ${copies} 份粘贴，每份 ${receivers} 台。`);
  const legend = !st ? '' : [
    '图中 A 是射线接收站（先画成方块），透镜带从物流站出来，每列一台四向分流器往上下两台接收站分透镜，接收站另一个口出光子，光子带往西并成一条回站',
    o.power === 'substation' ? '黄框是卫星配电站' : o.power === 'tesla' ? '黄圈是电力感应塔' : '',
    o.spray ? '站口后面的菱形是喷涂机，增产剂带从站南边绕过来、坡上第 1 层接到它背后（在 L2、L3 查看）' : '',
  ].filter(Boolean).join('；') + '。';
  return { str: toStr(bp), bp, width, height, receivers, splitters: B.filter((b) => b.itemId === SPLITTER).length, subs: subs.length, towers: towers.length, copies, need, per, rows: ext.rows, m, pitch: p, zone: o.zone.key, narrow: ratio, notes, legend, peak, lensPerMin, proPerMin, workMW: 0, spray: o.spray, power: o.power, station: o.station, sorter: o.sorter, cap };
}
