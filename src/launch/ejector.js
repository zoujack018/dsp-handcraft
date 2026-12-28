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
import { toStr } from '../vendor/codec/parser.js';
import { GAME_VERSION } from '../gamedata.js';
import { powerReach } from '../rules/power.js';
import { feedSorter, beltNotes, SUB, TESLA, COATER, PRO_SLOT, COATER_X, PRO_PATH, BELTS, SORTER_MODEL, PRO, SPRAYS, SPRAY, optionsOf, greedy, widestFor, fits, records, gridBlock } from './common.js';
import { STATION_PORT_AT } from '../rules/station.js';
import { EJECTOR_WORK_MW, EJECTOR_IDLE_MW } from './specs.js';

export { SPRAY };
const EJ = 2311;
const SAIL = 1501;

const ROW = 14; // 带和带南北隔几格
const UP = 3; // 北排在带北几格
const DOWN = 4; // 南排在带南几格
// 同图弹射器中心至少相距 10.6 m。普通档南北两排错 6 格，留出纬度带边缘收窄的量；星际站配卫星保留原图。
// 全球里（onBand）贴在带的边上，5 格就不到 10.6 m 了（第 80、130 行只有 10.4 m），一律 6 格。
const stagger = (o) => o.station === 'ils' && o.power === 'substation' && !o.onBand ? 5 : 6;
const END = 3; // 弹射器、配电站离带子拐弯那一竖至少几格
const PORT = { slot: 10, dx: STATION_PORT_AT[10][0] }; // 站东面中间的口：口上那节带子在站中心东边 2 格
/** 每条带上北排第一台离带子西头几格（南排再错开 5 格）；放喷涂机时往东挪 2 格 */
const firstUp = (spray) => (spray ? 7 : 5);

const BASE_RATE = 20; // 每台每分钟（充能 120 帧 + 冷却 60 帧）
export const WORK_MW = EJECTOR_WORK_MW; // 工作功率、待机功率的数在 specs.js（网页后台一开就要）
export const IDLE_MW = EJECTOR_IDLE_MW;
export const perEjector = (spray = 3) => BASE_RATE * SPRAY[spray].speed;

/** 命令行的默认：极速带、极速分拣器、星际站出货叠 4 层、卫星配电站、喷 Mk.III（网页照左栏和顶上的选项传） */
const DEFAULTS = { spray: 3, orbit: 1, belt: 3, sorter: 2013, station: 'ils', pile: 4, power: 'substation', warper: false, maxWidth: null, maxHeight: null, maxAspect: null };

/**
 * 一张图的格子：rows 条带、每条带上北排、南排各 m 个位。
 * 返回各个位（x, y 是弹射器中心，bx, by 是它取料的那节带子）和带子的东西两头。坐标以站中心为原点。
 */
function grid(rows, m, o) {
  const xL = PORT.dx; // 带子西头（第一条带的西头就是站口那节）
  const f = firstUp(o.spray);
  const dx = stagger(o);
  const xR = xL + f + dx * (2 * m - 1) + END; // 南排最后一个位再往东 END 格
  const slots = [];
  for (let r = 0; r < rows; r++) {
    const by = ROW * r;
    for (let k = 0; k < m; k++) {
      slots.push({ r, k, side: 'up', x: xL + f + dx * 2 * k, y: by + UP, bx: xL + f + dx * 2 * k, by });
      slots.push({ r, k, side: 'down', x: xL + f + dx * (2 * k + 1), y: by - DOWN, bx: xL + f + dx * (2 * k + 1), by });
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

/**
 * 供电：返回 { sub: 放了卫星配电站的位（下标集合）, towers: 电力感应塔 [{x, y}] }；不放供电为空；补不全返回 null。
 * extra 是另外要供电的点（物流站、喷涂机）
 */
function placePower(slots, m, o, extra) {
  if (!o.power) return { sub: new Set(), towers: [] };
  const targets = extra.map((p) => ({ x: p.x, y: p.y, own: null }));
  const ex = widestFor(o.zone, slots); // 赤道是 1；离开赤道，纬度带南沿的格子比赤道还宽，供电照最宽的排
  const scale = (p) => ({ ...p, x: p.x * ex });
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
    const got = greedy(targets.map(scale), cands.map(scale), init, cover, link);
    return got && { sub: new Set(got.map((i) => cands[i].slot)), towers: [] };
  }
  // 电力感应塔：一排里相邻两台弹射器中间的空格（北排、南排都行），再加站北边一格（离站中心 5 格，站身外）
  const cands = [{ x: ex > 1 ? 2 : 0, y: 5 }];
  for (const s of slots) if (s.k < m - 1) cands.push({ x: s.x + stagger(o), y: s.y });
  for (const s of slots) targets.push({ x: s.x, y: s.y, own: null }, { x: s.bx, y: s.by, own: null });
  const { cover, link } = powerReach('tesla');
  const got = greedy(targets.map(scale), cands.map(scale), [], cover, link);
  return got && { sub: new Set(), towers: got.map((i) => cands[i]) };
}

const powerTargets = (o) => [...(o.station ? [{ x: 0, y: 0 }] : []), ...(o.spray ? [{ x: COATER_X, y: 0 }] : [])];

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
  if (o.station) at(0, 0, 3);
  for (const [x, y] of beltPath(g.rows, g.xL, g.xR, lastTo)) at(x, y, 0);
  if (o.spray) for (const [x, y] of PRO_PATH) at(x, y, 0);
  keep.forEach((s, i) => at(s.x, s.y, pw.sub.has(i) ? 3 : 2));
  for (const t of pw.towers) at(t.x, t.y, 0);
  return { width: x1 - x0 + 1, height: y1 - y0 + 1, x0, y0 };
}

/** 一张图放 n 台：挑带子条数、每条带的位数，装得下 n 台、在上限以内、外接 16:9 框最小的 */
function sizeFor(n, o) {
  let best = null;
  const none = { sub: new Set(), towers: [] };
  for (let rows = 1; rows <= 30; rows++) {
    const g2 = grid(rows, 2, o);
    if (o.maxHeight != null && extent(g2, g2.slots, none, o).height > o.maxHeight + 1) break; // 排数再多只会更高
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
 * 填了几排 × 几列：一条带两排，单数排时最后一条带只留带南那排（只有一排、供电不用卫星配电站时留带北的，塔才连得到站边那座）。
 * 卫星配电站占掉弹射器的位，就多排几个位，
 * 每排照样正好 cols 台。返回 { rows 带子条数, m, g, keep, pw }，供电放不下返回 null
 */
function gridSize({ cols, rows }, o) {
  const lanes = Math.ceil(rows / 2);
  const drop = rows === 1 && o.power !== 'substation' ? 'down' : 'up';
  for (let m = cols; m <= 2 * cols + 4; m++) {
    const g = grid(lanes, m, o);
    const slots = g.slots.filter((s) => !(rows % 2 && s.r === lanes - 1 && s.side === drop));
    const pw = placePower(slots, m, o, powerTargets(o));
    if (!pw) continue;
    const count = new Map(), keep = [], sub = new Set();
    slots.forEach((s, i) => {
      const k = `${s.r}${s.side}`, n = count.get(k) ?? 0;
      if (pw.sub.has(i)) sub.add(keep.length);
      else if (n < cols) count.set(k, n + 1);
      else return;
      keep.push(s);
    });
    if (count.size === rows && [...count.values()].every((n) => n === cols)) return { rows: lanes, m, g, keep, pw: { sub, towers: pw.towers } };
  }
  return null;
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
  const routes = B.filter((b) => isBelt(b) && b.inputObjIdx === (st?.index ?? -1)).map((h) => {
    const cells = [];
    for (let b = h; isBelt(b); b = b.outputObjIdx >= 0 ? B[b.outputObjIdx] : null) cells.push([P(b).x, P(b).y, Math.max(0, Math.round(b.localOffset[0].z * 2))]);
    return { itemId: !st ? h.parameters.iconId : h.inputFromSlot === PRO_SLOT ? pro : SAIL, cells, inPort: !st, outPort: false };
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
 * station 'ils' | 'pls' | ''、pile 站出货叠几层 1~4、power 'substation' | 'tesla' | ''、warper 星际站放翘曲器格、maxWidth / maxHeight / maxAspect 上限）。
 * 给了 grid = { cols, rows } 就不看 rate：正好 rows 排、每排 cols 台。
 * 一张图（一条带）放不下就分几份粘贴：返回其中一份。
 */
export function ejectorArray(rate, opts = {}) {
  const o = optionsOf(DEFAULTS, opts);
  const per = perEjector(o.spray);
  const beltMin = BELTS[o.belt].perMin * o.pile;
  const cap = Math.max(1, Math.floor(beltMin / per));
  const fixed = opts.grid ? gridBlock(opts.grid, cap, (b) => gridSize(b, o)) : null;
  if (opts.grid && !fixed) throw new Error('弹射器阵列：这几排几列放不下供电设施。');
  const need = fixed ? fixed.need : Math.ceil(rate / per - 1e-9);
  // 一份放不下（台数超过一条带的运力，或宽长上限太小）就多分几份
  let copies = fixed ? fixed.copies : Math.max(1, Math.ceil(need / cap));
  let n = Math.ceil(need / copies);
  let size = fixed ? fixed.got : sizeFor(n, o);
  while (!size && n > 1) {
    copies++;
    n = Math.ceil(need / copies);
    size = sizeFor(n, o);
  }
  if (!size) throw new Error('弹射器阵列：宽度、长度上限太小，一台都放不下');
  const { rows, m } = size;
  const g = size.g ?? grid(rows, m, o);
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
  let best = size.keep ? size : trial(0);
  let lo = 0;
  let hi = size.keep ? 0 : Math.max(0, g.slots.length - n);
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
  const { B, add, base, station, spray, chain: chainFrom } = records(o);
  // 物流站：太阳帆（本地、星际都需求）10 号口送出，喷增产剂时增产剂需求、8 号口送出，星际站可再放一格翘曲器
  const st = station(SAIL, PORT.slot, PRO_SLOT);
  const belt = BELTS[o.belt];
  const sailPath = beltPath(rows, g.xL, g.xR, lastTo);
  const sail = chainFrom(st, sailPath, PORT.slot, SAIL);
  const beltAt = new Map(sailPath.map(([x, y], i) => [`${x},${y}`, sail[i]]));
  spray(st);
  // 弹射器、分拣器、配电站
  let ejectors = 0;
  keep.forEach((s, i) => {
    if (pw.sub.has(i)) {
      add(base(SUB, 68, s.x, s.y));
      return;
    }
    // 末端再删一位可能导致配电站也换位。留下供电位置，不能让多出的机器吃掉带宽以外的帆。
    if (ejectors >= cap) return;
    const bt = beltAt.get(`${s.bx},${s.by}`);
    if (!bt) throw new Error(`弹射器阵列：(${s.bx},${s.by}) 没有带子`);
    const e = add(base(EJ, 72, s.x, s.y, 270));
    e.parameters = { orbitId: o.orbit, tenfoldSpeed: false };
    ejectors++;
    const up = s.side === 'up';
    const sorter = feedSorter(o, up ? 1 : 2, per);
    const so = add(base(sorter, SORTER_MODEL[sorter], s.bx, s.by, up ? 0 : 180));
    so.localOffset = [
      { x: s.bx, y: o.station ? s.by + (up ? -0.0002 : 0.0002) : s.by, z: -0.0007 },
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
      desc: `${width}×${height} 格；电磁轨道弹射器 ${ejectors} 台（${o.orbit} 号轨道），太阳帆${o.spray ? `喷${s.name}` : '不喷'}，全开每分钟 ${Math.round(peak)} 个；全开用电约 ${Math.round(workMW)} MW。dspbp.com 生成`,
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
    `每台弹射器按每分钟 ${per} 个算（${o.spray ? `太阳帆喷了${s.name}，加速 ${Math.round((s.speed - 1) * 100)}%` : '太阳帆不喷增产剂'}）；只有看得见轨道的那会儿才打，实际平均比这低（原图 4000 台平均约四成多在打）。`,
    `一条${belt.name}、物流站出货叠 ${o.pile} 层，每分钟运 ${beltMin} 个，一张图最多 ${cap} 台。`,
    o.spray
      ? `${stName}需求太阳帆和${s.name}（${o.station === 'pls' ? '本地' : '本地、星际都是'}），站口后面那台喷涂机给帆喷上，增产剂每分钟约 ${+proPerMin.toFixed(1)} 个。`
      : `${stName}需求太阳帆（${o.station === 'pls' ? '本地' : '本地、星际都是'}）。`,
    o.power ? `${o.power === 'substation' ? '卫星配电站' : '电力感应塔'}只管分电，要接到你的电网上。` : '没放供电设施，要自己接电。',
    `用电：全开约 ${Math.round(workMW)} MW（每台 ${+(WORK_MW * s.power).toFixed(2)} MW），待机每台 ${IDLE_MW * 1000} kW。`,
  ];
  if (o.station && copies > 1) notes.unshift(`要 ${need} 台，分 ${copies} 份粘贴，每份 ${ejectors} 台。`);
  // 图例（蓝图生成器的说明最后一条）
  const legend = !st ? '' : [
    '图中 A 是电磁轨道弹射器（先画成方块），一条太阳帆带从物流站出来蛇形走完，每台一个分拣器取料',
    o.power === 'substation' ? '黄框是卫星配电站' : o.power === 'tesla' ? '黄圈是电力感应塔' : '',
    o.spray ? '站口后面的菱形是喷涂机，增产剂带从站南边绕过来、坡上第 1 层接到它背后（在 L2、L3 查看）' : '',
  ].filter(Boolean).join('；') + '。';
  return { str: toStr(bp), bp, width, height, ejectors, subs, towers: pw.towers.length, copies, need, per, rows, m, notes, legend, workMW, proPerMin, spray: o.spray, orbit: o.orbit, power: o.power, station: o.station, sorter: o.sorter, cap };
}
