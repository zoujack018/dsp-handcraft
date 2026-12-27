// 增产剂与自动集装机：照分馏阵列（src/fractionate/template.js，game-rules 第 14 条）学来的摆法，作为后处理加到普通产线上。
//   自动集装机：放在一节直带上，那一格拆成两节带子（进的一节往来路偏 0.2 格接 1 号口，出的一节往去路偏 0.2 格从 0 号口出），朝向 = 流向；
//     用在产物出线（进物流站或出边缘）之前，把产物叠成几层再送走（怎么叠见 game-rules 第 36 条）。
//   喷涂机：骑在一节直带上（见 coaterFits），朝向沿着带子；它背后那一格正上方一层要有一条增产剂带横穿过去，喷涂机从那里取增产剂。
//     增产剂带是一条死路：从物流站的一个空口（或边缘的一个入口）出来，按顺序横穿若干台喷涂机背后那格，最后一台之后再多走一节；
//     可以有几条（L.proLines）。接物流站时每台喷涂机就近接：哪座站（存着增产剂或还有空的物品格的）的空口近就从哪座出，或者接在已有那条的带尾上；
//     喷涂机在它那条带上能骑的一段里滑着挑位置，挑离增产剂带的线头最近的。
//   喷什么：吃到增产的那几组（sprayTo，下面叫「最终那几组」：以前只喷最终产物那一道）的原料（sprayItems），喷涂机放在最终那几组的第一个取料口之前、最后一个放料口和别的消费者最后一个取料口之后
//     （上游的工厂吃到的是没喷的：只喷一部分原料不起作用，增产剂白耗）；走线已经保证不交错并留出直带空当（layout/belts.js 的 sprayHere / SPRAY_GAP）。
import { chainTiles } from '../model/layout.js';
import { translateLayout } from './coordinates.js';
import { obstacles, obstacleGrid, pathfind, dirIndex, CUT, stationSlots, stationClash, stationSquash, withBudget } from './stations.js';
import { STATION_PORTS } from '../rules/station.js';
import { PILER_OVER } from '../rules/piler.js';
import { COATER_BEHIND, coaterYaw } from '../rules/coater.js';
import { latProbe, solidOf, solidsMeet } from '../emit/latitude.js';
import { sprayGapCells } from './layout/elevation.js';
import { portRays, zoneEw } from './layout/shared.js';
import { SPRAY_LEVELS, ITEMS, realItem, baseItem, powerCells, diskReach } from '../gamedata.js';
import { STACK_AT, pileOnce, slotsOf, takeItems } from './piling.js';
import { inDiskBand } from '../rules/power.js';

export { COATER_BEHIND, coaterYaw }; // 旧路径：现在在 rules/coater.js

const key = (x, y) => `${x},${y}`;
const cell = (x, y, z) => `${x},${y},${z}`;
const PILER_BOXES = [90, 270, 0, 180].map((yaw) => solidOf({ itemId: 2040, localOffset: [{ z: 0 }], yaw: [yaw] })); // dirIndex 的东、西、北、南

/** 布局里的物流站和工厂（叠着的每层都算）：{ x, y, solid 建造盒 } */
function* addonSolids(L) {
  const at = (itemId, x, y, z = 0) => ({ x, y, solid: solidOf({ itemId, localOffset: [{ z }] }) });
  for (const st of L.stations ?? []) yield at(L.stationType === 'pls' ? 2103 : 2104, st.x, st.y);
  for (const { g, centers, row } of L.pos.values()) for (const x of centers) for (let lv = 0; lv < (g.levels ?? 1); lv++) yield at(g.factoryId, x, L.rowCy[row], lv ? lv * g.levelZ : 0);
}

/** 第 k 格和前后两格在一条直线上、同一层（地面或高架：实测喷涂机能骑在高架带上） */
const straight = (t, k) => {
  const a = t[k - 1], b = t[k], c = t[k + 1];
  if (!a || !b || !c || a[2] !== b[2] || c[2] !== b[2]) return false;
  const dx = b[0] - a[0], dy = b[1] - a[1];
  return Math.abs(dx) + Math.abs(dy) === 1 && c[0] - b[0] === dx && c[1] - b[1] === dy;
};
/**
 * 喷涂机能不能骑在第 k 格（实测，game-rules 第 24 条）：它压着的 3 格（k−1、k、k+1）不能转弯、不能升降，
 * 所以这 3 格在同一层的一条直线上，而且再往外各一格（k−2、k+2）也在这一层、顺着同一方向进出——转弯、坡道、竖直升降最近只能在 k±2 那格。
 * 带子从 k−1 开头（边缘入口，没有来路）可以；从物流站出来的带子 k−1 是第一格时，站口的朝向说不准，不放。
 */
const coaterFits = (t, k, openStart = false) => {
  if (!straight(t, k)) return false;
  const dx = t[k][0] - t[k - 1][0], dy = t[k][1] - t[k - 1][1];
  const z = t[k][2];
  const a = t[k - 2], c = t[k + 2];
  if (a ? a[2] !== z || t[k - 1][0] - a[0] !== dx || t[k - 1][1] - a[1] !== dy : !openStart) return false;
  return !c || (c[2] === z && c[0] - t[k + 1][0] === dx && c[1] - t[k + 1][1] === dy);
};

/** 喷涂机取料格所在的线：横带上是取料格那一列（增产剂带竖着穿），竖带上是那一行 */
const lineOf = (o) => (o.y === o.iy ? `x${o.ix}` : `y${o.iy}`);
/**
 * 喷涂机对齐：每条要喷的带上能骑喷涂机的位置一般有好几个，挑尽量少的几列（行），让各台喷涂机的取料格对成一条线（增产剂带一路直穿过去）。
 * 贪心集合覆盖：每次挑能覆盖最多条带的那一列；一样多时先挑这几台之间整段第 1 层都空着（blocked 判挡不挡）的，再挑离已经选中的列近的。
 * 每条带的候选按「在选中的列上」排前面、其余按离选中的列多远排，最多留 6 个给找路（找路按顺序试）
 */
function alignCoaters(wants, blocked) {
  const left = new Set(wants);
  const chosen = []; // [{ key, at: 列或行的坐标, vertical }]
  while (left.size) {
    const cover = new Map(); // key → { wants: Set, at, vertical, cells: [取料格的另一坐标] }
    for (const w of left) for (const o of w.options) {
      const k = lineOf(o);
      if (!cover.has(k)) cover.set(k, { wants: new Set(), at: o.y === o.iy ? o.ix : o.iy, vertical: o.y === o.iy, cells: [] });
      const c = cover.get(k);
      if (!c.wants.has(w)) c.cells.push(c.vertical ? o.iy : o.ix);
      c.wants.add(w);
    }
    if (!cover.size) break;
    const straightOk = (c) => {
      if (c.wants.size < 2) return false;
      const lo = Math.min(...c.cells), hi = Math.max(...c.cells);
      for (let v = lo + 1; v < hi; v++) if (!c.cells.includes(v) && (c.vertical ? blocked(c.at, v) : blocked(v, c.at))) return false;
      return true;
    };
    const near = (c) => (chosen.length ? Math.min(...chosen.filter((q) => q.vertical === c.vertical).map((q) => Math.abs(q.at - c.at)), 99) : 0);
    let best = null;
    for (const [k, c] of cover) {
      const score = [c.wants.size, straightOk(c) ? 1 : 0, -near(c)];
      if (!best || score[0] > best.score[0] || (score[0] === best.score[0] && (score[1] > best.score[1] || (score[1] === best.score[1] && score[2] > best.score[2])))) best = { k, c, score };
    }
    chosen.push({ key: best.k, at: best.c.at, vertical: best.c.vertical });
    for (const w of best.c.wants) left.delete(w);
  }
  const rank = new Map(chosen.map((q, i) => [q.key, i]));
  const dist = (o) => Math.min(99, ...chosen.filter((q) => q.vertical === (o.y === o.iy)).map((q) => Math.abs(q.at - (o.y === o.iy ? o.ix : o.iy))));
  for (const w of wants) {
    w.options.sort((a, b) => (rank.get(lineOf(a)) ?? 1e9) - (rank.get(lineOf(b)) ?? 1e9) || dist(a) - dist(b));
    w.options = w.options.slice(0, 6);
  }
}

const ROOM_MAX_Z = 6; // 让位的带子最高走到第 6 层（和接站的线一样）
const ROOM_SPAN = [3, 2, 1, 4, 5, 6]; // 头顶那条带从压着的那几节往两头各放开几节重走：先试 3 节，前后的节不合适再试别的
const ROOM_EXTRA = 30; // 重走的那一截最多比原来贵这么多（原地抬一层再落回来约贵 9，往旁边让一格再回来约贵 10）

/** 先替供电选好的设施位（L.powerReserve）记进障碍 O：设施占的格全挡；卫星配电站的顶盘比底座宽一圈，那一圈里顶盘高度的那几层不走带子（game-rules 第 38 条） */
function reservePower(L, O, maxZ) {
  if (!L.powerReserve) return;
  for (const n of L.powerReserve.nodes) {
    for (const [x, y] of powerCells(L.powerReserve.itemId, n.x, n.y)) O.solid.add(key(x, y));
    if (L.powerReserve.itemId !== 2212) continue;
    const r = diskReach(zoneEw(L) ?? 1); // 按纬度区排时东西向够得更远
    for (let z = 1; z <= maxZ; z++) if (inDiskBand(z)) for (let dx = -r.x; dx <= r.x; dx++) for (let dy = -r.y; dy <= r.y; dy++) O.belts.add(cell(n.x + dx, n.y + dy, z));
  }
}

/**
 * 给集装机让位：要集装的带常常头顶一路压着别的高架（段间的连接、站的接线顺着这条通道走在它正上方），没有一格头顶是空的，集装机放不下。
 * 这时把要放的那一格和前后各一格头顶太低的带子（低于 PILER_OVER）挪开：每条只拆压着的那几节和两头各几节（ROOM_SPAN），
 * 在原来的两个接头之间重走一截，原地抬到够高再落回来、或者绕到旁边都行（寻路挑省的），别的带子不动。
 * 只挪接线（L.legs 的 cells、stub；站口那三节不动），不挪这条链自己的；别的带子压着、两头没有合适的接头、绕不过去的不放。
 * tiles（各条链逐格）、levels（每格头顶有带子的层）跟着改（refresh 重数 levels）。chains：只给这几条链让位；base(x, y)：除了头顶别的都能放。
 * 返回 { maybe(ci, x, y), clear(ci, m, k), block(m, k), undo(), delta() }：clear 挪成了返回 true（没挪成的不留痕迹）；
 * block 把放了集装机的那 3 格头顶挡上；undo 全部撤销；delta 是带子节数变了多少 { belts, air, moved: 挪了几截 }
 */
function pilerRoom(L, tiles, { chains, base, refresh }) {
  const W = L.width;
  const H = L.height;
  const O = obstacles(L);
  for (const st of L.stations || []) for (let dx = -3; dx <= 3; dx++) for (let dy = -3; dy <= 3; dy++) O.solid.add(key(st.x + dx, st.y + dy));
  reservePower(L, O, ROOM_MAX_Z);
  O.grid = obstacleGrid(O, W, H, ROOM_MAX_Z);
  const chainOf = new Map(); // 接线 → 它在哪条链上
  L.chains.forEach((ch, ci) => { for (const q of ch.parts) if (q.leg != null) chainOf.set(q.leg, ci); });
  let above; // 每格头顶（高于地面）有哪条接线的哪一节：格 → [{ li, part, i, z }]
  const scan = () => {
    above = new Map();
    L.legs.forEach((l, li) => {
      for (const part of ['stub', 'cells']) (l[part] ?? []).forEach(([x, y, z], i) => {
        if (!(z > 0)) return;
        const k = key(x, y);
        if (!above.has(k)) above.set(k, []);
        above.get(k).push({ li, part, i, z });
      });
    });
  };
  scan();
  // 改动都记账（障碍的格、接线），没挪成或者最后还是放不下时倒着撤回去
  const log = [];
  const setBelt = (x, y, z, on, real) => {
    const c = cell(x, y, z);
    log.push({ c, x, y, z, belt: O.belts.has(c), real: O.real.has(c) });
    if (on) O.belts.add(c);
    else O.belts.delete(c);
    if (real) (on ? O.real.add(c) : O.real.delete(c));
    if (Number.isInteger(x) && Number.isInteger(y) && Number.isInteger(z) && x >= 0 && y >= 0 && z >= 0 && x < W && y < H && z <= ROOM_MAX_Z) O.grid.belts[(z * H + y) * W + x] = on ? 1 : 0;
  };
  const touched = new Set(); // 接线改过、tiles 还没跟上的链
  const sync = () => {
    if (!touched.size) return;
    scan();
    for (const ci of touched) tiles[ci] = chainTiles(L, L.chains[ci]);
    touched.clear();
    refresh();
  };
  const rollback = (to) => {
    while (log.length > to) {
      const e = log.pop();
      if (e.leg) {
        e.leg[e.part] = e.old;
        e.leg.level = e.level;
        touched.add(e.ci);
        continue;
      }
      if (e.belt) O.belts.add(e.c);
      else O.belts.delete(e.c);
      if (e.real) O.real.add(e.c);
      else O.real.delete(e.c);
      if (Number.isInteger(e.x) && Number.isInteger(e.y) && Number.isInteger(e.z) && e.x >= 0 && e.y >= 0 && e.z >= 0 && e.x < W && e.y < H && e.z <= ROOM_MAX_Z) O.grid.belts[(e.z * H + e.y) * W + e.x] = e.belt ? 1 : 0;
    }
    sync();
  };
  const flat = (a, b) => a[2] === b[2] && Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) === 1;
  // 一截带子按寻路的算法值多少（水平一步 1 + 0.12 × 层，竖直一节 4，拐弯 2）
  const costOf = (arr, a, b) => {
    let v = 0;
    for (let i = a; i < b; i++) {
      if (arr[i][0] === arr[i + 1][0] && arr[i][1] === arr[i + 1][1]) v += 4 * Math.abs(arr[i + 1][2] - arr[i][2]);
      else v += 1 + 0.12 * arr[i][2];
      if (i > a && flat(arr[i - 1], arr[i]) && flat(arr[i], arr[i + 1]) && (arr[i][0] - arr[i - 1][0] !== arr[i + 1][0] - arr[i][0] || arr[i][1] - arr[i - 1][1] !== arr[i + 1][1] - arr[i][1])) v += 2;
    }
    return v;
  };
  // 集装机压着的 3 格（上游、它自己、下游）头顶低于 PILER_OVER 的那几层挡上
  const guard = (win) => win.forEach(([x, y], j) => { for (let z = 1; z < PILER_OVER[j]; z++) if (!O.belts.has(cell(x, y, z))) setBelt(x, y, z, true, false); });
  return {
    maybe: (ci, x, y) => chains.has(ci) && base(x, y),
    clear(ci, m, k) {
      const win = [m[k - 1], m[k], m[k + 1]];
      const cols = new Set(win.map(([x, y]) => key(x, y)));
      // 压在这 3 格头顶、太低的：按接线的哪一截归到一起（i0 ~ i1 是压着的那几节）
      const hits = new Map();
      let n = 0;
      for (let j = 0; j < 3; j++) {
        const [x, y] = win[j];
        for (const e of above.get(key(x, y)) ?? []) {
          if (e.z >= PILER_OVER[j]) continue;
          if (!Number.isInteger(e.z) || chainOf.get(e.li) === ci) return false;
          const id = `${e.li}|${e.part}`;
          if (!hits.has(id)) hits.set(id, { li: e.li, part: e.part, i0: e.i, i1: e.i });
          const h = hits.get(id);
          h.i0 = Math.min(h.i0, e.i);
          h.i1 = Math.max(h.i1, e.i);
          n++;
        }
        for (let z = 1; z < PILER_OVER[j]; z++) if (O.real.has(cell(x, y, z))) n--;
      }
      if (n) return false; // 有不是接线的带子压着
      const mark = log.length;
      for (const h of hits.values()) {
        const l = L.legs[h.li];
        const arr = l[h.part];
        const lo = h.part === 'stub' ? 3 : 1; // 站口那三节不动；头一节接着别的东西，也不当接头
        // 两个接头：在压着的那几节之外、不在这 3 格头顶，进接头（出接头）那一步是水平的（接头上原来怎么走的还怎么走）
        const a = ROOM_SPAN.map((d) => h.i0 - d).find((i) => i >= lo && !cols.has(key(arr[i][0], arr[i][1])) && flat(arr[i - 1], arr[i]));
        const b = ROOM_SPAN.map((d) => h.i1 + d).find((i) => i <= arr.length - 2 && !cols.has(key(arr[i][0], arr[i][1])) && flat(arr[i], arr[i + 1]));
        // 接头之间的几节里有不是压着的（比如已经在高处过这 3 格的）也一起重走
        if (a == null || b == null) return rollback(mark), false;
        for (let i = a + 1; i < b; i++) setBelt(...arr[i], false, true);
        guard(win);
        const A = arr[a];
        const B = arr[b];
        const path = pathfind(A, B, O, W, H, ROOM_MAX_Z, dirIndex(A[0] - arr[a - 1][0], A[1] - arr[a - 1][1]), null, dirIndex(arr[b + 1][0] - B[0], arr[b + 1][1] - B[1]), costOf(arr, a, b) + ROOM_EXTRA);
        if (!path || path === CUT) return rollback(mark), false;
        log.push({ leg: l, part: h.part, old: arr, level: l.level, ci: chainOf.get(h.li) });
        l[h.part] = [...arr.slice(0, a), ...path.cells, ...arr.slice(b + 1)];
        if (h.part === 'cells') l.level = Math.max(0, ...l.cells.map((q) => q[2]));
        for (const q of path.cells.slice(1, -1)) setBelt(...q, true, true);
        touched.add(chainOf.get(h.li));
      }
      guard(win);
      sync();
      return true;
    },
    block: (m, k) => guard([m[k - 1], m[k], m[k + 1]]),
    undo: () => rollback(0),
    delta() {
      const first = new Map(); // 接线的哪一截 → 最早的样子
      for (const e of log) if (e.leg && !first.has(`${L.legs.indexOf(e.leg)}|${e.part}`)) first.set(`${L.legs.indexOf(e.leg)}|${e.part}`, e);
      let belts = 0;
      let air = 0;
      for (const e of first.values()) {
        belts += e.leg[e.part].length - e.old.length;
        air += e.leg[e.part].filter((q) => q[2] > 0).length - e.old.filter((q) => q[2] > 0).length;
      }
      return { belts, air, moved: first.size };
    },
  };
}

/** 产物带（原料带头一截是入口的高架段）里运的超过单条带运力 cap 的：开集装机时 layout/belts.js 按 pileCap 排成一条（route 选项 pileModel，不写是 4 倍） */
const stackChain = (L, ch, cap) => {
  const q0 = ch.parts[0];
  if (q0?.leg != null && L.legs[q0.leg].kind === 'in') return false; // 原料：站口出来的是叠好的（rawCap），不在这里集装
  let rate = 0;
  for (const q of ch.parts) if (q.seg != null) rate = Math.max(rate, L.segments[q.seg].rate);
  return rate > cap + 1e-6;
};
/**
 * 布局里有没有要集装的带（stackCap：单条带运力，route.js 的 stackCapOf；0 是关着）。sorterStack：集装分拣器往带上叠几层
 * （route.js 的 sorterStackOf），放上带的货物本来就叠这么多层，一条带不靠集装机运 stackCap × sorterStack，超了才要集装
 */
export const needsStacking = (L, stackCap, sorterStack = 1) => stackCap > 0 && L.chains.some((ch) => stackChain(L, ch, stackCap * sorterStack));

/**
 * 集装：产物带一条运的超过单条带的运力时（layout/belts.js 的 pileCap），分拣器放上带的是单个物品，一个占一个格位。沿流向数每分钟占了多少格位，
 * 过了 STACK_AT 就在下游第一格能放的直带上（can，前后那两格头顶的带子也要够高 sides）放一台自动集装机，过一台按 plan/piling.js 的 pileOnce 算（一台只把相邻两个货物合成一个，
 * game-rules 第 36 条）。取料只减物品（保守，takeItems）；放料按每台工厂满速（取放事件和 layout/belts.js 一样），同一台工厂在这一段同一个方向
 * 有几根分拣器时平分。哪儿的格位超过单条带的运力（集装机放不下），记进 L.stackShort（finishOne 判不可行）。cap：单条带的格位（每分钟，极速带 1800）。
 * layers：集装分拣器往带上叠几层（route.js 的 sorterStack）：放料 e 个按 e ÷ layers 个 layers 层的货物记（游戏里还会补到 layers 层，这里不算，保守），
 * 一条带不靠集装机运 cap × layers，超过的链才集装。
 * room（pilerRoom，可不给）：要放的那格只是头顶有高架才不能放时，把头顶那几条带挪开再放（room.clear）。
 * 返回 { short: 放不下的说明（没有是 ''）, chains: 放不下的链, notes: 放了几台的说明 }，不写 L.stackShort、L.addonNotes（调用方写）
 */
function stackPilers(L, tiles, cap, layers, fits, can, sides, used, name, room = null) {
  const segChain = new Map();
  L.chains.forEach((ch, ci) => { if (stackChain(L, ch, cap * layers)) for (const q of ch.parts) if (q.seg != null) segChain.set(q.seg, ci); });
  const nSame = new Map();
  const sk = (s) => `${s.segId}|${s.bid}|${s.building}|${s.io}`;
  for (const s of L.sorterList) nSame.set(sk(s), (nSame.get(sk(s)) ?? 0) + 1);
  const evOf = new Map(); // 要集装的链 → 格 → [放 +、取 −]
  for (const s of L.sorterList) {
    const ci = segChain.get(s.segId);
    if (ci == null) continue;
    const seg = L.segments[s.segId];
    const tap = seg.taps.find((t) => t.bid === s.bid && t.io === s.io);
    if (!tap) continue;
    if (!evOf.has(ci)) evOf.set(ci, new Map());
    const m = evOf.get(ci);
    const k = key(s.col, seg.y);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(((s.io === 'out' ? 1 : -1) * tap.rate) / nSame.get(sk(s)));
  }
  const T = cap * STACK_AT;
  const short = [];
  const chains = new Set(); // 放不下的链
  const count = new Map(); // 物品 → 台数
  tiles.forEach((t, ci) => {
    const ev = evOf.get(ci);
    if (!ev) return;
    const itemId = L.chains[ci].itemId;
    let peak = 0;
    // 主链和劈开的死胡同那一半各走一遍（死胡同从劈开处起，料不进主链）
    for (const m of [t.main, ...t.extra]) {
      let c = [0, 0, 0, 0, 0]; // 带上每分钟 1~4 层的货物各几个（plan/piling.js）
      let fresh = Infinity; // 上一台集装机之后新放上来的单个物品（带头起算不限）
      let want = false;
      // 上一台集装机之后能放（没放）的格，和到那儿时带上的货物，近的在后：{ k, c, fresh, clear: 要先把头顶的带挪开 }。
      // 不让位时只有头顶没高架的格进这个表
      let backs = [];
      const put = (k, next) => {
        const [x, y] = m[k];
        L.pilers.push({ chain: ci, x, y, dx: m[k + 1][0] - x, dy: m[k + 1][1] - y, itemId });
        // 集装机沿流向前后各伸进邻格大半格：邻格也不再放别的喷涂机、集装机
        for (const j of [k - 1, k, k + 1]) used.add(key(m[j][0], m[j][1]));
        count.set(itemId, (count.get(itemId) ?? 0) + 1);
        room?.block(m, k);
        want = false;
        backs = [];
        c = next;
        fresh = 0;
      };
      for (let k = 0; k < m.length; k++) {
        const [x, y, z] = m[k];
        const ok = k >= 1 && k < m.length - 1 && fits(m, k) ? (can(x, y) && sides(m, k) ? 1 : room?.maybe(ci, x, y) ? 2 : 0) : 0;
        if (ok) {
          const next = want ? pileOnce(c, cap, fresh) : null;
          // 格位降不到运力的 1%（上一台之后没放几个新的）：这台没用，不放，等下游放了新的再说
          if (next && slotsOf(c) - slotsOf(next) > cap / 100 && (ok === 1 || room.clear(ci, m, k))) put(k, next);
          else if (ok === 1 || !next || slotsOf(c) - slotsOf(next) <= cap / 100) backs.push({ k, c: c.slice(), fresh, clear: ok === 2 });
        }
        const es = z === 0 ? ev.get(key(x, y)) : undefined;
        if (es) {
          // 放料 e 个是 e ÷ layers 个 layers 层的货物
          for (const e of es) if (e > 0) { c[layers] += e / layers; fresh += e / layers; }
          for (const e of es) if (e < 0) takeItems(c, -e);
        }
        const slots = slotsOf(c);
        // 超了运力还没等到能放的格（分拣器一格挨一格）：退回上一台之后最近一格能放的，放在那儿、从那儿重走（那儿放了也没用就不退）
        if (slots > cap + 1e-6 && backs.length) {
          let at = null;
          while (backs.length && !at) {
            const b = backs.pop();
            const next = pileOnce(b.c, cap, b.fresh);
            if (!(slotsOf(b.c) - slotsOf(next) > cap / 100)) break; // 再往上游带上的货物更少，更没用
            if (!b.clear || room.clear(ci, m, b.k)) at = { k: b.k, next };
          }
          backs = [];
          if (at) {
            k = at.k;
            put(k, at.next);
            continue;
          }
        }
        if (slots > peak) peak = slots;
        if (slots > T + 1e-6) want = true;
      }
    }
    if (peak > cap + 1e-6) {
      short.push(`${name(itemId)}（有一段单个物品 ${Math.round(peak)}/分）`);
      chains.add(ci);
    }
  });
  return {
    short: short.length ? `${short.join('、')}带上放不下够用的自动集装机，超过一条带的运力 ${cap}/分` : '',
    chains,
    notes: [...count].map(([id, n]) => `${name(id)}带上放了 ${n} 台自动集装机（带运力不够一条带时集装）`),
  };
}

/**
 * 在布局上加自动集装机（pile：产物出线前；stackCap：运的超过一条带的产物带上集装，sorterStack 集装分拣器往带上叠几层，见 stackPilers）
 * 和喷涂机 + 增产剂带（spray 1~3）。改写 L：
 *   L.pilers   [{chain, x, y, dx, dy, itemId}]   集装机所在格和流向
 *   L.coaters  [{chain, x, y, ix, iy, itemId}]   喷涂机所在格、取料格
 *   L.proLines [{cells, station: {k, slot} | null, edge, itemId, rate}]  增产剂带（逐格，从源头起），可能有几条
 *   L.addonNotes 放不下的说明；L.sprayMissed 没喷上的带数（应为 0，finishOne 据此判不可行）；L.stackShort 集装机放不下时的说明（有才写，finishOne 据此判不可行）
 * inside：增产剂带不许绕到图外面（四周不留空），图不会因它变大；有喷不上的由 finishOne 放开再来
 * 集装机放不下时挪头顶的高架再放一遍（pilerRoom；room 写 false 不挪；会改接线 L.legs 的 cells、stub），挪之前调 roomReserve 替供电记预留位
 */
export function addAddons(L, { keepWarper = false, spray = 0, sprayItems = null, sprayTo = null, coaterEw = null, pile = false, sprayRate = 0, stackCap = 0, sorterStack = 1, powerOptions, roomReserve = null, room = true, inside = false } = {}) {
  L.pilers = [];
  L.coaters = [];
  L.proLines = [];
  L.addonNotes = [];
  L.sprayMissed = 0;
  if (!spray && !pile && !stackCap) return L;
  const eff = SPRAY_LEVELS[spray] ?? null;
  // 集装机沿着带子伸进邻格。先按朝向避开站，挪头顶高架也不能放到会撞的位置。
  const clash = (pile || stackCap) && stationClash(L, powerOptions);
  // 集装机的建造盒不碰工厂、物流站和已经放下的集装机，压到要贴的那一片最窄的格也不碰（game-rules 第 98 条；跨线图一行一个格宽，只有 Rust 那份查）
  const squash = (pile || stackCap) && stationSquash(L, powerOptions);
  const squashes = [[1, 1], ...(squash ? [squash] : [])];
  /** 建造盒 solid 放在 (x, y) 碰不碰 s（{ x, y, solid }） */
  const meets = (s, solid, x, y) => Math.abs(s.x - x) <= 12 && Math.abs(s.y - y) <= 12 && squashes.some(([ex, ey]) => solidsMeet(s.solid, solid, (x - s.x) * ex, (y - s.y) * ey));
  const meetsPiler = (solid, x, y) => L.pilers.some((p) => meets({ x: p.x, y: p.y, solid: PILER_BOXES[dirIndex(p.dx, p.dy)] }, solid, x, y));
  let shops = null;
  const pilerFits = (m, k) => {
    if (!straight(m, k)) return false;
    if (!pile && !stackCap) return true;
    shops ??= [...addonSolids(L)];
    const [x, y] = m[k];
    const box = PILER_BOXES[dirIndex(m[k + 1][0] - x, m[k + 1][1] - y)];
    if (meetsPiler(box, x, y) || shops.some((s) => meets(s, box, x, y))) return false;
    return !clash || !L.stations.some((st) => clash(box, x - st.x, y - st.y));
  };
  if (eff) {
    // 四周各留两格给增产剂带绕路、给边缘入口往外接（最后裁掉没用到的）；inside 时不留。
    // 不接站的布局里，原料入口的直带空当可能伸到负坐标（layout/belts.js 的 SPRAY_GAP），一并挪回正数
    let mnx = 0, mny = 0;
    for (const ch of L.chains) {
      const t = chainTiles(L, ch);
      for (const [x, y] of [...t.main, ...t.extra.flat()]) {
        if (x < mnx) mnx = x;
        if (y < mny) mny = y;
      }
    }
    // 不接站时原料入口的喷涂机骑在入口往外接出的两三节上（layout/belts.js 的 edgeIn；入口原地升起时要三节），左右各留三格；口不在最外一列的可以接得更长
    const mx = inside ? 0 : L.stations?.length ? 2 : 3;
    const my = inside ? 0 : 2;
    translateLayout(L, mx - mnx, my - mny);
    L.width += 2 * mx - mnx;
    L.height += 2 * my - mny;
  }
  const tiles = L.chains.map((ch) => chainTiles(L, ch));
  const sorterCells = new Set(L.sorterList.map((s) => key(s.col, L.segments[s.segId].y)));
  for (const g of L.labGaps || []) for (const t of g.taps) sorterCells.add(key(g.x, t.y)); // 研究站夹带上侧面分拣器接的格
  const overhead = new Set(); // 头顶有高架的格子（任何层）：集装机不放
  const levelsAt = new Map(); // 每格有带子的层（> 0）：喷涂机两层高，骑在第 z 层时 z+1、z+2 层不能有别的带（走线的保护区也只占这两层）
  const scanAir = () => {
    overhead.clear();
    levelsAt.clear();
    const put = ([x, y, z]) => {
      if (!(z > 0)) return;
      const k = key(x, y);
      overhead.add(k);
      if (!levelsAt.has(k)) levelsAt.set(k, []);
      levelsAt.get(k).push(z);
    };
    for (const t of tiles) for (const c of [...t.main, ...t.extra.flat()]) put(c);
  };
  scanAir();
  // 集装机放在 m[k]（流向 m[k] → m[k + 1]）时前后那两格头顶的带子够不够高（PILER_OVER：下游那格最低第 2 层，上游那格第 1 层）
  const pilerSides = (m, k) => [-1, 1].every((j) => !(levelsAt.get(key(m[k + j][0], m[k + j][1])) ?? []).some((v) => v < PILER_OVER[j + 1]));
  const headBlocked = (x, y, z) => (levelsAt.get(key(x, y)) ?? []).some((v) => v > z && v <= z + 2);
  const nearStation = (x, y) => (L.stations || []).some((st) => Math.abs(st.x - x) <= 3 && Math.abs(st.y - y) <= 3);
  const used = new Set();
  // 喷涂机的空当（layout/belts.js 留的直带）：集装机不去占
  const gapGuard = new Set();
  if (eff) for (const s of L.segments) if (s.sprayGap) for (const x of sprayGapCells(s)) gapGuard.add(key(x, s.y));
  const PRO_MAX_Z = 6; // 增产剂带最高走到第 6 层（和接站的线一样），喷涂机最高骑在第 5 层
  const HOP_TRIES = 4; // 接一台喷涂机时最多比最近的几个线头
  const HOP_GIVE_UP = 8; // 一台喷涂机试过这么多线头都接不过去就先放一边
  const HOP_NEAR = 1; // 接一台喷涂机时，从一个线头先试扫到的最近几个位置
  // 扫到的步数乘这个数还不比已有的路省，就不去找了：真找出来的路有拐弯、升降，代价总比步数大一截。
  // 为了算得快：多比几个位置、几个线头，增产剂带只再短 1% 左右，这一步却要慢好几倍
  const HOP_SLACK = 1.6;
  const MAX_COATER_Z = PRO_MAX_Z - 1;
  const free = (x, y) => !sorterCells.has(key(x, y)) && !overhead.has(key(x, y)) && !nearStation(x, y) && !used.has(key(x, y)) && !gapGuard.has(key(x, y));
  const name = (id) => ITEMS.get(realItem(id))?.name ?? String(id);

  // 运的超过一条带的产物带上集装（先放：出线前的集装机、喷涂机都让开这几格）。分拣器横穿的格也不放（和喷涂机一样保守）
  if (needsStacking(L, stackCap, sorterStack)) {
    const span = new Set();
    for (const s of L.sorterList) {
      const p = L.pos.get(s.bid);
      const y0 = L.rowCy[p.row] + (s.side === 'top' ? p.g.edgeAbove : -p.g.edgeBelow);
      const y1 = L.segments[s.segId].y;
      for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) span.add(key(s.col, y));
    }
    const can = (x, y) => free(x, y) && !span.has(key(x, y));
    let res = stackPilers(L, tiles, stackCap, sorterStack, pilerFits, can, pilerSides, used, name);
    // 放不下：多半是那条带头顶一路压着别的高架。把要放的那几格头顶太低的带子抬高或挪开（pilerRoom）再放一遍，只动放不下的那几条链；
    // 还是放不下就全撤回去、照第一遍的算。挪带子之前先替供电记好设施位（roomReserve），挪的带子不去占
    if (res.short && room && L.feasible && !L.noLift) {
      const kept = L.pilers.slice();
      L.pilers.length = 0;
      used.clear();
      if (!L.powerReserve) roomReserve?.();
      const make = pilerRoom(L, tiles, { chains: res.chains, base: (x, y) => !sorterCells.has(key(x, y)) && !nearStation(x, y) && !used.has(key(x, y)) && !gapGuard.has(key(x, y)) && !span.has(key(x, y)), refresh: scanAir });
      const again = stackPilers(L, tiles, stackCap, sorterStack, pilerFits, can, pilerSides, used, name, make);
      if (again.short) {
        make.undo();
        L.pilers.length = 0;
        L.pilers.push(...kept);
        used.clear();
        for (const p of kept) for (const j of [-1, 0, 1]) used.add(key(p.x + j * p.dx, p.y + j * p.dy));
      } else {
        const d = make.delta();
        L.belts += d.belts;
        L.airBelts += d.air;
        if (d.moved) again.notes.push(`给自动集装机让位：头顶的 ${d.moved} 截高架带抬高一层或绕到旁边了`);
        res = again;
      }
    }
    L.addonNotes.push(...res.notes);
    if (res.short) {
      L.stackShort = res.short;
      L.addonNotes.push(res.short);
    }
  }

  if (pile) {
    const missed = [];
    tiles.forEach((t, ci) => {
      if (!t.outStation && !t.outPort) return;
      const m = t.main;
      for (let k = m.length - 2; k >= 1; k--) {
        if (!pilerFits(m, k) || !free(m[k][0], m[k][1]) || !pilerSides(m, k)) continue;
        L.pilers.push({ chain: ci, x: m[k][0], y: m[k][1], dx: m[k + 1][0] - m[k][0], dy: m[k + 1][1] - m[k][1], itemId: L.chains[ci].itemId });
        used.add(key(m[k][0], m[k][1]));
        return;
      }
      missed.push(name(L.chains[ci].itemId));
    });
    if (missed.length) L.addonNotes.push(`产物「${missed.join('、')}」出线前没有能放自动集装机的直带，没集装`);
  }

  if (eff) {
    // 1. 每条要喷的带挑几个能骑喷涂机的位置（在哪一段见文件开头）：压着的 3 格上不能有分拣器横穿、头顶不能有高架；取料格是它上游相邻的一格，
    //    增产剂带要在取料格正上方一层横穿过去，所以取料格两侧那一层至少有一个方向是空的。取料格不用下游那格：喷涂机倒过来机身伸向上游，
    //    接物流站时会撞站（game-rules 第 24 条）
    const O0 = obstacles(L);
    // 保护区（obstacles 里替接站的线挡着的那几格）在这里放开给增产剂带横穿；
    // 真有带子的格（保护区没护住时才会有）照旧是障碍，增产剂带不能从带子里穿过去
    const unguard = (c) => { if (!O0.real.has(c)) O0.belts.delete(c); };
    for (const [x, y] of O0.sprayGuard.guard2) for (const z of [1, 2]) unguard(cell(x, y, z));
    for (const [x, y] of O0.sprayGuard.guard1) unguard(cell(x, y, 1));
    for (const [x, y, z] of O0.sprayGuard.guardZ) unguard(cell(x, y, z)); // 高架上的窗口：头顶、两侧的保护区同样放开
    for (const c of O0.proHold) unguard(cell(...c)); // 接站时替增产剂带留的站口（plan/stations.js 的 proSlot）
    for (const st of L.stations || []) for (let dx = -3; dx <= 3; dx++) for (let dy = -3; dy <= 3; dy++) O0.solid.add(key(st.x + dx, st.y + dy));
    // 先替供电选好的设施位（L.powerReserve，finishOne 在喷涂之前选的）：增产剂带不占；卫星配电站的顶盘比底座宽一圈，
    // 那一圈里顶盘高度的那一层也不走（game-rules 第 38 条）
    reservePower(L, O0, PRO_MAX_Z);
    const W = L.width, H = L.height;
    const inside = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
    // 第 z1 层这一格能走增产剂带：没有带子（任何层的保护区已放开）、不在工厂和物流站身上
    const air = (x, y, z1 = 1) => inside(x, y) && !O0.belts.has(cell(x, y, z1)) && !O0.solid.has(key(x, y)) && !nearStation(x, y);
    const perpsOf = (ix, iy, ax, ay, z1 = 1) => [[ay, ax], [-ay, -ax]].filter(([px, py]) => air(ix - px, iy - py, z1) && air(ix + px, iy + py, z1));
    // 分拣器横穿的格子（整根，从工厂边缘到所接的轨道）：喷涂机压着的 3 格、取料格都不能被横穿
    const sorterSpan = new Set();
    for (const s of L.sorterList) {
      const p = L.pos.get(s.bid);
      const y0 = L.rowCy[p.row] + (s.side === 'top' ? p.g.edgeAbove : -p.g.edgeBelow);
      const y1 = L.segments[s.segId].y;
      for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) sorterSpan.add(key(s.col, y));
    }
    // 每条链上的取放口在主链第几格
    const segChain = new Map();
    L.chains.forEach((ch, ci) => { for (const q of ch.parts) if (q.seg != null) segChain.set(q.seg, ci); });
    // 只喷吃到增产的那几组的原料：只喷这几种物品的带；fin 是那几组的取料口
    const onlyItems = new Set(sprayItems ?? []);
    const finalGroups = new Set(sprayTo ?? []);
    // 高纬度的格子变窄，三格都在占地外也可能撞。工厂按出图时的层高和中心入格，架空的喷涂机按实际朝向查。
    function* coaterObstacles() {
      for (const st of L.stations ?? []) yield { itemId: L.stationType === 'pls' ? 2103 : 2104, localOffset: [{ x: st.x, y: st.y, z: 0 }] };
      for (const { g, centers, row } of L.pos.values()) {
        for (const x of centers) for (let lv = 0; lv < (g.levels ?? 1); lv++) {
          yield { itemId: g.factoryId, localOffset: [{ x, y: L.rowCy[row], z: lv ? lv * g.levelZ : 0 }] };
        }
      }
    }
    const hit = coaterEw && latProbe(coaterObstacles(), coaterEw);
    // 集装机先放：喷涂机也让开它
    const coaterHits = ([x, y, z], [ix, iy]) => (hit && hit(2313, x, y, z, coaterYaw(ix - x, iy - y)))
      || (L.pilers.length > 0 && meetsPiler(solidOf({ itemId: 2313, localOffset: [{ z }], yaw: [coaterYaw(ix - x, iy - y)] }), x, y));
    const masts = L.powerReserve?.itemId === 2212 ? L.powerReserve.nodes : [];
    const mast = solidOf({ itemId: 2212, localOffset: [{ z: 0 }] });
    const wide = zoneEw(L) ?? 1;
    const underDisk = ({ x, y, z, ix, iy }) => masts.length > 0 && masts.some((n) => solidsMeet(solidOf({ itemId: 2313, localOffset: [{ z }], yaw: [coaterYaw(ix - x, iy - y)] }), mast, (n.x - x) * wide, n.y - y));
    const isFinal = (bid) => finalGroups.has(L.pos.get(bid)?.gid);
    const tapsByChain = new Map(); // ci -> [{x, y, io, fin}]
    for (const s of L.sorterList) {
      const ci = segChain.get(s.segId);
      if (ci == null) continue;
      if (!tapsByChain.has(ci)) tapsByChain.set(ci, []);
      tapsByChain.get(ci).push({ x: s.col, y: L.segments[s.segId].y, io: s.io, fin: s.io === 'in' && isFinal(s.bid) });
    }
    // 过喷涂机的料：最终那几组取的，加上接着送去成品出口的（别的消费者在喷涂机上游取走了）
    const sprayedRate = (ch) => {
      let r = 0;
      for (const q of ch.parts) {
        if (q.seg != null) for (const t of L.segments[q.seg].taps) if (t.io === 'in' && isFinal(t.bid)) r += t.rate * (L.pos.get(t.bid)?.n ?? 1);
        if (q.leg != null && L.legs[q.leg].kind === 'out') r += L.legs[q.leg].rate;
      }
      return r;
    };
    const stationed = !!L.stations?.length;
    // 一条带上最多看几个能骑的位置：接站时不限（连的时候沿带子滑着挑最省的），不接站 40 个
    const optionCap = stationed ? Infinity : 40;
    const wants = []; // 每条要喷的带：{chain, itemId, rate, options: [...]}
    const missed = [];
    tiles.forEach((t, ci) => {
      const taps = tapsByChain.get(ci) || [];
      if (!onlyItems.has(baseItem(L.chains[ci].itemId))) return; // 不是吃到增产的那几组的原料，不喷
      if (!taps.some((q) => q.fin)) return; // 没有（最终那几组的）取料口：不进工厂（成品、副产物）或只进上游的工厂，不用喷
      const m = t.main;
      const idxOf = new Map();
      m.forEach(([x, y, z], i) => { if (!z && !idxOf.has(key(x, y))) idxOf.set(key(x, y), i); });
      let firstIn = Infinity; // 第一个（最终那几组的）取料口
      let lastOut = -1; // 最后一个放料口，或别的消费者最后一个取料口：喷涂机要在它们下游
      let offMain = false; // 劈开的死胡同那一半（extra）上的取料口：主链上喷不到它
      for (const q of taps) {
        const i = idxOf.get(key(q.x, q.y));
        if (i == null) {
          if (q.fin) offMain = true;
          continue; // 死胡同那一半上的放料口：那些料到不了主链，不影响主链的喷涂位置
        }
        if (q.fin) firstIn = Math.min(firstIn, i);
        else lastOut = Math.max(lastOut, i);
      }
      if (offMain || lastOut >= firstIn) {
        // 取料口在劈开的死胡同上，或放料口排在取料口下游（交错）：喷不到。开喷增产剂的走线不会出这种链
        missed.push(name(L.chains[ci].itemId));
        return;
      }
      // 入口那条带一进来就竖着走的：口往外接的那格是横着的（deliver.js 的 extendPorts），带头那格其实是个弯，当有来路算
      const openStart = !t.inStation && !(t.inPort && m[1] && m[1][1] !== m[0][1]);
      const options = [];
      if (firstIn < Infinity) for (let k = Math.max(1, lastOut + 2); k < firstIn - 1 && options.length < optionCap; k++) {
        if (!coaterFits(m, k, openStart)) continue;
        const z = m[k][2]; // 骑在第 z 层（0 地面；高架上的窗口见 layout/belts.js 的 legOut），增产剂带在 z+1 层横穿
        if (z > MAX_COATER_Z) continue;
        const three = [m[k - 1], m[k], m[k + 1]]; // 压着的 3 格
        if (three.some(([x, y]) => (z === 0 && sorterSpan.has(key(x, y))) || headBlocked(x, y, z) || used.has(key(x, y)) || nearStation(x, y))) continue;
        const ax = m[k + 1][0] - m[k][0], ay = m[k + 1][1] - m[k][1];
        const [ix, iy] = m[k - 1];
        if (!air(ix, iy, z + 1)) continue;
        if (coaterHits(m[k], m[k - 1])) continue;
        const perps = perpsOf(ix, iy, ax, ay, z + 1);
        // 半边也算：另一侧贴着工厂过不去时，增产剂带可以从空的那一侧进来、在取料格上终止（死胡同，实测能喷，game-rules 第 28 条 Y 组）
        const halfPerps = [[ay, ax], [-ay, -ax]].filter(([px, py]) => air(ix - px, iy - py, z + 1));
        if (halfPerps.length) options.push({ x: m[k][0], y: m[k][1], z, ix, iy, perps, halfPerps });
      }
      // 边缘入口一进来就有分拣器取料：把入口往外接出两节（入口原地升起时三节），喷涂机骑在外面，取料格在最外面
      if (!options.length && t.inPort && !t.inStation) {
        const part = L.chains[ci].parts.find((q) => q.leg != null && L.legs[q.leg].kind === 'in');
        const leg = part && L.legs[part.leg];
        const port = L.ports.find((q) => q.leg === part?.leg && q.kind === 'in');
        if (leg && port && !leg.pre) {
          const [x0, y0] = m[0];
          const dx = x0 < W / 2 ? -1 : 1; // 往外
          // 口收在一处时它外面可能还有别的带子从头顶过：再往外接，从底下穿出去，喷涂机骑在露天的地方
          for (const n of [2, 3, 4, 5, 6, 7]) {
            const pre = Array.from({ length: n }, (_, i) => [x0 + (n - i) * dx, y0, 0]);
            // 往外接的 n 节 + 原来的头两格：喷涂机骑在 pre[1]，压着的 3 格到带头，再往里一格也得顺着同一方向、在地面
            const ground = pre.every(([x, y]) => inside(x, y) && !O0.belts.has(cell(x, y, 0)) && !O0.solid.has(key(x, y)) && !O0.ground.has(key(x, y)));
            // 压着的 3 格头顶两层要空；里面那几节只要头顶的带子不低于一层
            const open = [...pre, m[0]].every(([x, y], i) => (i < 3 ? (i === n || air(x, y)) && !headBlocked(x, y, 0) : i === n || !(levelsAt.get(key(x, y)) ?? []).some((v) => v < 1)));
            const clear = ground && open && coaterFits([...pre, ...m.slice(0, 2)], 1, true);
            if (!clear || coaterHits(pre[1], pre[0])) continue;
            const perps = perpsOf(pre[0][0], y0, -dx, 0);
            const halfPerps = [[0, -dx], [0, dx]].filter(([px, py]) => air(pre[0][0] - px, y0 - py));
            if (halfPerps.length) {
              options.push({ x: pre[1][0], y: y0, z: 0, ix: pre[0][0], iy: y0, perps, halfPerps, pre: { leg, port, cells: pre } });
              break;
            }
          }
        }
      }
      // 骑在高处的机身会顶到预留的配电站顶盘：有别的位置就不骑那里（game-rules 第 104 条）
      if (options.some((o) => !underDisk(o))) for (let i = options.length - 1; i >= 0; i--) if (underDisk(options[i])) options.splice(i, 1);
      if (options.length) wants.push({ chain: ci, itemId: L.chains[ci].itemId, rate: sprayedRate(L.chains[ci]) / eff.sprays, options });
      else missed.push(name(L.chains[ci].itemId));
    });
    // 不接站：挑几列对齐、每条带留 6 个位置按先后试。接站时位置都留着，连的时候沿带子滑着挑（见下）
    if (!stationed) alignCoaters(wants, (x, y) => !air(x, y));
    // 2. 增产剂带，最后连：别的带子都走完了、每条要喷的带上哪些位置能骑喷涂机也列出来了。接物流站时一台一台接——每次在还没接的喷涂机里
    //    挑离线头最近的那台，线头是站的空口和已开的增产剂带的带尾（带子不分叉，只能从带尾接着走）；哪座站近就从哪座站出。
    //    喷涂机不钉在一个位置上：那条带上能骑的位置都算，骑在离线头最近（从线头一圈圈往外扫最先碰到）的那个上（沿带子滑）。
    //    障碍是工厂、物流站、已有的带子（各层）、分拣器（地面）、已开的增产剂带，
    //    集装机头顶两层和它下游那格头顶一层、选定的喷涂机头顶两层、往外接的入口那几节地面，边缘出入口往外那一行的地面（portRays：增产剂带只能从头顶横穿，不挡别的口）
    const O = { ...O0, belts: new Set(O0.belts), ground: new Set([...O0.ground, ...portRays(L).map(([x, y]) => key(x, y))]) };
    for (const w of wants) for (const o of w.options) for (const c of o.pre?.cells ?? []) O.belts.add(cell(...c));
    for (const p of L.pilers) {
      for (const z of [1, 2]) O.belts.add(cell(p.x, p.y, z));
      // 下游那一格头顶也不能低于 PILER_OVER（集装机高的那半边伸到这一格）
      for (let z = 1; z < PILER_OVER[2]; z++) O.belts.add(cell(p.x + p.dx, p.y + p.dy, z));
    }
    // 障碍的格子版（obstacleGrid）：带子集合每加一格，网格的 belts 层跟着改（put）
    O.grid = obstacleGrid(O, W, H, PRO_MAX_Z);
    const mark = (T, x, y, z, b) => {
      if (Number.isInteger(x) && Number.isInteger(y) && Number.isInteger(z) && x >= 0 && y >= 0 && z >= 0 && x < W && y < H && z <= PRO_MAX_Z) T.grid.belts[(z * H + y) * W + x] = b;
    };
    const put = (T, [x, y, z]) => {
      T.belts.add(cell(x, y, z));
      mark(T, x, y, z, 1);
    };
    // 试串一个源头时只改网格（tput / tdrop，记下改前的值），串完照 undo 改回去；试串时问带子也只问网格（hasB）：
    // 试串里问到、改到的格子都在网格里（取料格、出口格、喷涂机头顶都先判过 inside / air，路上的格子是寻路给的）
    const GB = O.grid.belts;
    const undo = [];
    const inGrid = (x, y, z) => Number.isInteger(x) && Number.isInteger(y) && Number.isInteger(z) && x >= 0 && y >= 0 && z >= 0 && x < W && y < H && z <= PRO_MAX_Z;
    const tset = ([x, y, z], b) => {
      if (!inGrid(x, y, z)) return;
      const i = (z * H + y) * W + x;
      undo.push(i, GB[i]);
      GB[i] = b;
    };
    const tput = (c) => tset(c, 1);
    const tdrop = (c) => tset(c, 0);
    const hasB = (x, y, z) => (inGrid(x, y, z) ? GB[(z * H + y) * W + x] === 1 : O.belts.has(cell(x, y, z)));
    // 工厂、物流站、仓身（包括正在试的增产剂仓）：横穿喷涂机背后那格时前后两格也不能落在上面
    const solidAt = ([x, y]) => inside(x, y) && O.grid.solid[y * W + x] === 1;
    // 增产剂带的寻路不设出堆上限（withBudget）：一张图只有几台喷涂机，走得到的都找得到
    const find = (...args) => withBudget(Infinity, () => pathfind(...args));
    const unserved = [];
    if (L.stations?.length) {
      // 接物流站：一台一台就近接
      const DIR4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      let todo = wants.slice(); // 还没接上的
      const lines = []; // 已开的增产剂带：{ cells, station: {k, slot}, cur 带尾, dir 带尾的走向, dead 到头了, done: [{ w, o }] }
      const failed = new Set(); // 试过接不上的「喷涂机 × 线头」
      const fails = new Map(); // 每台喷涂机有几个线头接不上
      const widOf = new Map(wants.map((w, i) => [w, i]));
      // 这一格是还没接的喷涂机（skip 除外）的取料格
      const intakeOf = (x, y, z, skip) => todo.some((q) => q !== skip && q.options.some((o) => o.ix === x && o.iy === y && o.z + 1 === z));
      // ……而且增产剂带沿 (dx, dy) 走能横穿它
      const crossable = (x, y, z, dx, dy, skip) => todo.some((q) => q !== skip && q.options.some((o) => o.ix === x && o.iy === y && o.z + 1 === z && o.perps.some(([qx, qy]) => Math.abs(qx) === Math.abs(dx) && Math.abs(qy) === Math.abs(dy))));
      // 现在能用的站口：站里已经存了增产剂或还有空的物品格，口空着，口外三格的地面也空着
      const sourcesNow = () => {
        const out = [];
        // 增产剂可从多座站出。只剩共享的那一格时，仍能从已经存了增产剂的站另开口。
        const last = keepWarper && L.stations.reduce((n, st) => n + stationSlots(L.stationType) - st.items.length, 0) <= 1;
        L.stations.forEach((st, k) => {
          const pro = st.items.find((it) => realItem(it.itemId) === eff.item);
          if (pro?.role === 'supply') return; // 同级成品进这座站，喷涂机要从别的站取（第 37 条）
          if (!pro && (last || st.items.length >= stationSlots(L.stationType))) return;
          const usedSlots = new Set(st.ports.map((p) => p.slot));
          for (const q of STATION_PORTS) {
            if (usedSlots.has(q.slot)) continue;
            const stub = [0, 1, 2].map((d) => [st.x + q.dx + q.nx * d, st.y + q.dy + q.ny * d, 0]);
            if (stub.some(([x, y]) => !inside(x, y) || O.belts.has(cell(x, y, 0)))) continue;
            const s = stub[2];
            if (O.solid.has(key(s[0], s[1])) || O.ground.has(key(s[0], s[1]))) continue;
            out.push({ id: `s${k}:${q.slot}`, start: s, dir: dirIndex(q.nx, q.ny), lead: stub.slice(0, 2), station: { k, slot: q.slot } });
          }
        });
        return out;
      };
      // 从线头一圈圈往外扫（只看挡不挡，不管朝向和升降的规矩），依次碰到 entries 里的哪些格：返回头 limit 个，带上走了几步。
      // 步数不会比真找出来的路的代价大，拿来排先后、当下限
      const plane = W * H;
      const SOLID = O.grid.solid, GROUND = O.grid.ground;
      const seen = new Uint32Array(plane * (PRO_MAX_Z + 1));
      const steps = new Int32Array(plane * (PRO_MAX_Z + 1));
      let stamp = 0;
      const sweep = ([sx, sy, sz], entries, limit) => {
        stamp++;
        const out = [];
        const queue = [(sz * H + sy) * W + sx];
        seen[queue[0]] = stamp;
        steps[queue[0]] = 0;
        for (let h = 0; h < queue.length && out.length < limit; h++) {
          const c = queue[h];
          const es = entries.get(c);
          if (es) for (const e of es) out.push({ ...e, d: steps[c] });
          const z = Math.floor(c / plane);
          const c2 = c - z * plane;
          const y = Math.floor(c2 / W);
          const x = c2 - y * W;
          for (let m = 0; m < 6; m++) {
            const nx = x + (m === 0 ? 1 : m === 1 ? -1 : 0);
            const ny = y + (m === 2 ? 1 : m === 3 ? -1 : 0);
            const nz = z + (m === 4 ? 1 : m === 5 ? -1 : 0);
            if (nx < 0 || ny < 0 || nz < 0 || nx >= W || ny >= H || nz > PRO_MAX_Z) continue;
            const n2 = ny * W + nx;
            const n = nz * plane + n2;
            if (seen[n] === stamp || SOLID[n2] || GB[n] || (!nz && GROUND[n2])) continue;
            seen[n] = stamp;
            steps[n] = steps[c] + 1;
            queue.push(n);
          }
        }
        return out;
      };
      // 喷涂机两层高：头顶两层已经有带子的位置（先开的增产剂带从那儿过了）不能再骑，从还没接的喷涂机的候选里去掉
      // （在两次试接之间调：这时网格里没有试接的记号）
      const prune = () => {
        for (const q of todo) q.options = q.options.filter((o) => !hasB(o.x, o.y, o.z + 1) && !hasB(o.x, o.y, o.z + 2));
      };
      // 试接一台：从线头 a 找一条路横穿 w 的取料格（mode 'cross'：到取料格前面那格，横着穿过去，带尾停在出口那格），或者从空的一侧
      // 迈进取料格就停（'dead'：另一侧贴着工厂穿不过去时的退路，这条带到此为止；实测能喷，game-rules 第 28 条 Y 组）。
      // 喷涂机在这条带上能骑的位置都算（喷涂机沿带子滑）：扫出离线头最近的那个位置，找一条路。
      // 只改网格，试完改回去。cut：只要代价比它小的路
      const hop = (a, w, mode, cut) => {
        if (a.src) for (const c of [...a.src.lead, a.src.start]) tput(c);
        // 还没接到的取料格先当障碍，免得增产剂带顺路压过去（方向不对）
        for (const q of todo) for (const o of q.options) tput([o.ix, o.iy, o.z + 1]);
        // 每个位置、每个方向的「取料格前面那格」
        const entries = new Map();
        for (const o of w.options) for (const [px, py] of mode === 'cross' ? o.perps : o.halfPerps) {
          // 取料格和出口是寻路后手动补的。网格里临时预留的格可借道，已铺实带的格绝不能再写一节。
          if (O.belts.has(cell(o.ix, o.iy, o.z + 1))) continue;
          const p = [o.ix - px, o.iy - py, o.z + 1];
          if (hasB(...p) || solidAt(p)) continue;
          const b = mode === 'cross' ? [o.ix + px, o.iy + py, o.z + 1] : null; // 出口那格
          // 出口那格正好是另一条要喷的带的取料格、而且也是横穿：可以接着穿过去（一条增产剂带顺路喂两台喷涂机）
          if (b && (solidAt(b) || O.belts.has(cell(...b)) || (hasB(...b) && !crossable(...b, px, py, w)))) continue;
          const c = (p[2] * H + p[1]) * W + p[0];
          if (!entries.has(c)) entries.set(c, []);
          entries.get(c).push({ o, px, py, p, b });
        }
        let got = null;
        const tried = new Set();
        let beaten = false; // 有位置不是走不到、是比不过已有的路
        // 先试最近的；走不到（不是比不过）、而且还有没扫到的，再把扫得到的都试一遍
        for (let limit = entries.size ? HOP_NEAR : 0; limit; ) {
          const found = sweep(a.cur, entries, limit);
          for (const e of found) {
            const id = `${e.o.x},${e.o.y},${e.o.z},${e.px},${e.py}`;
            if (tried.has(id)) continue;
            if (e.d * HOP_SLACK >= (got ? got.cost : cut)) {
              beaten = true;
              break; // 后面的更远
            }
            tried.add(id);
            const { o, px, py, p, b } = e;
            // 取料格一直当障碍（找的是到它前面那格的路）：不然路会先穿过取料格、再掉头横穿回来，增产剂带压回自己；
            // 这台喷涂机头顶两层、出口那格找路时也不许经过
            const hold = [o.z + 1, o.z + 2].filter((z) => !hasB(o.x, o.y, z)).map((z) => [o.x, o.y, z]);
            if (b && !hasB(...b)) hold.push(b);
            for (const c of hold) tput(c);
            const path = find(a.cur, p, O, W, H, PRO_MAX_Z, a.dir, null, dirIndex(px, py), got ? got.cost : cut);
            for (const c of hold) tdrop(c);
            if (path === CUT) beaten = true;
            if (path && path !== CUT && (!got || path.cost < got.cost)) got = { o, cells: [...path.cells.slice(1), [o.ix, o.iy, o.z + 1], ...(b ? [b] : [])], cost: path.cost, dir: dirIndex(px, py), dead: !b };
          }
          limit = got || beaten || found.length < limit ? 0 : Infinity;
        }
        for (let u = undo.length - 2; u >= 0; u -= 2) GB[undo[u]] = undo[u + 1];
        undo.length = 0;
        return got;
      };
      // 这条带喂上了 w（喷涂机放在 o）
      const serve = (line, w, o) => {
        line.done.push({ w, o });
        todo = todo.filter((q) => q !== w);
        L.coaters.push({ chain: w.chain, x: o.x, y: o.y, z: o.z, ix: o.ix, iy: o.iy, itemId: w.itemId });
        used.add(key(o.x, o.y));
        for (const z of [o.z + 1, o.z + 2]) put(O, [o.x, o.y, z]); // 后面的带让开这台喷涂机的头顶
        if (o.pre) {
          o.pre.leg.pre = o.pre.cells;
          o.pre.port.x = o.pre.cells[0][0];
          L.belts += o.pre.cells.length;
        }
      };
      // 把试接的结果落到实处；a 是站口时先开一条新带（站里记上增产剂和站口）
      const commit = (a, w, got) => {
        let line = a.line;
        if (!line) {
          const src = a.src;
          line = { cells: [...src.lead, src.start], station: src.station, cur: src.start, dir: src.dir, dead: false, done: [] };
          lines.push(line);
          for (const c of line.cells) put(O, c);
          const st = L.stations[src.station.k];
          if (!st.items.some((it) => realItem(it.itemId) === eff.item)) st.items.push({ itemId: eff.item, role: 'demand' });
          st.ports.push({ slot: src.station.slot, itemId: eff.item, dir: 'out', spray: true });
        }
        for (const c of got.cells) put(O, c);
        line.cells.push(...got.cells);
        line.cur = got.cells.at(-1);
        line.dir = got.dir;
        line.dead = got.dead;
        serve(line, w, got.o);
        // 顺路：带尾正停在别的要喷的带的取料格上（方向横穿），再往前走一格就把那台也喂上
        while (!line.dead) {
          prune();
          const [dx, dy] = DIR4[line.dir];
          const cur = line.cur;
          const onCur = (o) => o.ix === cur[0] && o.iy === cur[1] && o.z + 1 === cur[2] && o.perps.some(([qx, qy]) => Math.abs(qx) === Math.abs(dx) && Math.abs(qy) === Math.abs(dy));
          const w2 = todo.find((q) => q.options.some(onCur));
          const nxt = [cur[0] + dx, cur[1] + dy, cur[2]];
          if (!w2) break;
          const o2 = w2.options.find(onCur);
          // 已经从侧面到达取料格，前面走不通就停在这里供料（第 28 条 Y 组），不能再绕回来接一次。
          if (!inside(nxt[0], nxt[1]) || hasB(...nxt) || O.solid.has(key(nxt[0], nxt[1])) || solidAt(nxt) || (intakeOf(...nxt, w2) && !crossable(...nxt, dx, dy, w2))) {
            serve(line, w2, o2);
            line.dead = true;
            break;
          }
          put(O, nxt);
          line.cells.push(nxt);
          line.cur = nxt;
          serve(line, w2, o2);
        }
      };
      // 先只接横穿得过去的（带尾还能接着走）；横穿不了、只能当死胡同接的留到第二遍：那样一接，那条带就到头了
      let later = [];
      for (let pass = 0; pass < 2; pass++) {
        for (;;) {
          prune();
          // 线头：已开的带的带尾，和站的空口（多出站口那两节）
          const attaches = lines.map((line, i) => (line.dead ? null : { id: `t${i}:${line.cells.length}`, line, cur: line.cur, dir: line.dir, open: 0 })).filter(Boolean);
          if (todo.length) for (const src of sourcesNow()) attaches.push({ id: src.id, src, cur: src.start, dir: src.dir, open: src.lead.length });
          // 离线头最近的那台先接
          let w = null;
          let near = null;
          for (const q of todo) {
            const ps = [];
            for (const a of attaches) {
              if (failed.has(`${widOf.get(q)}|${a.id}`)) continue;
              let d = Infinity;
              for (const o of q.options) d = Math.min(d, Math.abs(o.ix - a.cur[0]) + Math.abs(o.iy - a.cur[1]));
              ps.push({ a, est: d + a.open });
            }
            if (!ps.length) continue;
            ps.sort((x, y) => x.est - y.est);
            if (!near || ps[0].est < near[0].est) {
              w = q;
              near = ps;
            }
          }
          if (!w) break; // 都接上了，或者剩下的哪个线头都试过了
          // 从最近的线头找一条路；别的线头明显更近（见 HOP_SLACK）才也找一条来比，用最短的
          const tries = near.slice(0, HOP_TRIES);
          let best = null;
          for (const mode of pass ? ['cross', 'dead'] : ['cross']) {
            for (const { a, est } of tries) {
              if (best && est - 1 >= best.total) break; // 路不会比曼哈顿距离短，后面的线头更远，比不过了
              const got = hop(a, w, mode, best ? best.total - a.open : Infinity);
              if (got && (!best || got.cost + a.open < best.total)) best = { a, got, total: got.cost + a.open };
            }
            if (best) break;
          }
          if (best) {
            commit(best.a, w, best.got);
            continue;
          }
          for (const { a } of tries) failed.add(`${widOf.get(w)}|${a.id}`);
          fails.set(w, (fails.get(w) ?? 0) + tries.length);
          if (fails.get(w) >= HOP_GIVE_UP) {
            // 试了这么多线头都接不过去：先放一边
            todo = todo.filter((q) => q !== w);
            later.push(w);
          }
        }
        if (pass) break;
        // 第二遍：放一边的、没线头可试的都再来，这回也试死胡同
        todo = [...todo, ...later];
        later = [];
        failed.clear();
        fails.clear();
      }
      for (const line of lines) {
        L.proLines.push({ cells: line.cells, station: line.station, itemId: eff.item, rate: line.done.reduce((a, { w }) => a + w.rate, 0), edge: null });
        L.belts += line.cells.length;
        L.airBelts += line.cells.filter((c) => c[2] > 0).length;
      }
      const served = new Set(lines.flatMap((line) => line.done.map((d) => d.w)));
      for (const w of wants) if (!served.has(w)) unserved.push(name(w.itemId));
    } else {
      // 不接站（从边缘进来）：每多一个源头玩家就多接一处，所以一条带从一个源头出来、按就近的顺序把喷涂机串到底，接不过去的再另开一条
      let todoAll = wants.slice();
      while (todoAll.length) {
        const all = todoAll.flatMap((w) => w.options);
        const cx = all.reduce((a, c) => a + c.ix, 0) / Math.max(1, all.length);
        const cy = all.reduce((a, c) => a + c.iy, 0) / Math.max(1, all.length);
        // 源头：左右边缘
        const sources = [];
        for (const [x, nx] of [[0, 1], [W - 1, -1]]) for (let y = 0; y < H; y++) {
          if (O.belts.has(cell(x, y, 0)) || O.solid.has(key(x, y)) || O.ground.has(key(x, y)) || O.belts.has(cell(x + nx, y, 0))) continue;
          sources.push({ start: [x, y, 0], dir: dirIndex(nx, 0), d: Math.abs(x - cx) + Math.abs(y - cy) });
        }
        sources.sort((a, b) => a.d - b.d);
        // 试最近的 8 个
        const tries = sources.slice(0, 8);
        let best = null;
        const better = (n, len) => !best || n > best.done.length || (n === best.done.length && len < best.cells.length);
        for (const src of tries) {
          const cells = [src.start];
          for (const c of cells) tput(c);
          // 还没接到的取料格先当障碍，免得增产剂带顺路压过去（方向不对）
          const reserved = new Set();
          for (const o of all) {
            const c = [o.ix, o.iy, o.z + 1];
            if (hasB(...c)) continue; // 上一条线铺过了，不是本次的预留格
            reserved.add(cell(...c));
            tput(c);
          }
          // 同一次试串中已经决定铺带或放喷涂机的格子，也要从临时预留里扣掉。
          const occupy = (c) => {
            reserved.delete(cell(...c));
            tput(c);
          };
          // 增产剂带自己已经从这个位置头顶过了（占着没铺带的取料格不算）：不能再骑
          const covered = (o) => [o.z + 1, o.z + 2].some((z) => hasB(o.x, o.y, z) && !reserved.has(cell(o.x, o.y, z)));
          let cur = src.start;
          let dir = src.dir;
          const todo = todoAll.slice();
          const done = [];
          let hopeless = false;
          while (todo.length) {
            // 剩下的全串上也比不过已有的最好那条（串的台数少，或者一样多但带子已经不比它短）：这个源头不用再串下去，结果一样
            if (best && (done.length + todo.length < best.done.length || (done.length + todo.length === best.done.length && cells.length >= best.cells.length))) {
              hopeless = true;
              break;
            }
            const dist = (w) => Math.min(...w.options.map((o) => Math.abs(o.ix - cur[0]) + Math.abs(o.iy - cur[1])));
            todo.sort((a, b) => dist(a) - dist(b));
            const w = todo.shift();
            let got = null;
            for (const o of w.options) {
              // 取料格一直当障碍（找的是到它前面那格 a 的路）：不然路会先穿过取料格走到 a、再掉头横穿回来，增产剂带压回自己
              if (!reserved.has(cell(o.ix, o.iy, o.z + 1)) || covered(o)) continue;
              const head = [o.z + 1, o.z + 2].filter((z) => !hasB(o.x, o.y, z)).map((z) => [o.x, o.y, z]);
              for (const c of head) tput(c);
              for (const [px, py] of o.perps) {
                const a = [o.ix - px, o.iy - py, o.z + 1];
                const b = [o.ix + px, o.iy + py, o.z + 1];
                // 出口那格正好是另一条要喷的带的取料格、而且也是横穿：可以接着穿过去（一条增产剂带顺路喂两台喷涂机）
                const serves = (x, y, z) => todo.some((w2) => w2.options.some((o2) => o2.ix === x && o2.iy === y && o2.z + 1 === z && o2.perps.some(([qx, qy]) => Math.abs(qx) === Math.abs(px) && Math.abs(qy) === Math.abs(py))));
                if (hasB(...a) || solidAt(a) || solidAt(b)) continue;
                if (hasB(...b) && !(reserved.has(cell(...b)) && serves(...b))) continue;
                // 出口那格找路时也不许经过（不然先路过出口、再从 a 横穿回来，同样压回自己）
                const bFree = !hasB(...b);
                if (bFree) tput(b);
                // 已经有一条了：只要更短的（pathfind 的 cut，返回 CUT 时原来找到的也不比它短）
                const path = find(cur, a, O, W, H, PRO_MAX_Z, dir, null, dirIndex(px, py), got ? got.cost : Infinity);
                if (bFree) tdrop(b);
                if (path && path !== CUT && (!got || path.cost < got.cost)) got = { o, cells: [...path.cells.slice(1), [o.ix, o.iy, o.z + 1], b], cost: path.cost, dir: dirIndex(px, py) };
              }
              tput([o.ix, o.iy, o.z + 1]);
              if (got) break;
              for (const c of head) tdrop(c);
            }
            // 退路：横穿不过去（比如另一侧贴着工厂）时，带子从空的那一侧进来、在取料格上终止。
            // 死胡同终点落在取料格上，这条增产剂带到此为止，剩下的喷涂机让下一条线管
            if (!got) for (const o of w.options) {
              if (!reserved.has(cell(o.ix, o.iy, o.z + 1)) || covered(o)) continue;
              const head = [o.z + 1, o.z + 2].filter((z) => !hasB(o.x, o.y, z)).map((z) => [o.x, o.y, z]);
              for (const c of head) tput(c);
              for (const [px, py] of o.halfPerps) {
                const a = [o.ix - px, o.iy - py, o.z + 1]; // 空的那一侧：先到它，再横着迈进取料格
                if (hasB(...a) || solidAt(a)) continue;
                const path = find(cur, a, O, W, H, PRO_MAX_Z, dir, null, dirIndex(px, py), got ? got.cost : Infinity);
                if (path && path !== CUT && (!got || path.cost < got.cost)) got = { o, cells: [...path.cells.slice(1), [o.ix, o.iy, o.z + 1]], cost: path.cost, dir: dirIndex(px, py), dead: true };
              }
              tput([o.ix, o.iy, o.z + 1]);
              if (got) break;
              for (const c of head) tdrop(c);
            }
            if (!got) continue;
            for (const p of got.cells) occupy(p);
            for (const z of [got.o.z + 1, got.o.z + 2]) reserved.delete(cell(got.o.x, got.o.y, z));
            cells.push(...got.cells);
            cur = got.cells.at(-1);
            dir = got.dir;
            done.push({ w, o: got.o });
            if (got.dead) break; // 死胡同终点：这条线到头了
            // 顺路：现在停在别的要喷的带的取料格上（方向横穿），再往前走一格就把那台也喂上
            for (;;) {
              const [dx, dy] = [[1, 0], [-1, 0], [0, 1], [0, -1]][dir];
              const hit = todo.findIndex((w2) => w2.options.some((o2) => o2.ix === cur[0] && o2.iy === cur[1] && o2.z + 1 === cur[2] && !covered(o2) && o2.perps.some(([qx, qy]) => Math.abs(qx) === Math.abs(dx) && Math.abs(qy) === Math.abs(dy))));
              const nxt = [cur[0] + dx, cur[1] + dy, cur[2]];
              if (hit < 0) break;
              const w2 = todo.splice(hit, 1)[0];
              const o2 = w2.options.find((q) => q.ix === cur[0] && q.iy === cur[1] && q.z + 1 === cur[2] && !covered(q));
              for (const z of [o2.z + 1, o2.z + 2]) occupy([o2.x, o2.y, z]);
              done.push({ w: w2, o: o2 });
              if (!inside(nxt[0], nxt[1]) || hasB(...nxt) || O.solid.has(key(nxt[0], nxt[1])) || solidAt(nxt)) {
                got.dead = true;
                break;
              }
              occupy(nxt);
              cells.push(nxt);
              cur = nxt;
            }
            if (got.dead) break;
          }
          // 网格改回试串这个源头之前
          for (let u = undo.length - 2; u >= 0; u -= 2) GB[undo[u]] = undo[u + 1];
          undo.length = 0;
          if (!hopeless && done.length && better(done.length, cells.length)) {
            best = { done, cells, src };
            if (done.length === todoAll.length) break;
          }
        }
        if (!best) break; // 没有源头或一台都串不上：剩下的记为接不上
        // 把这条线落到实处
        for (const { w, o } of best.done) {
          L.coaters.push({ chain: w.chain, x: o.x, y: o.y, z: o.z, ix: o.ix, iy: o.iy, itemId: w.itemId });
          used.add(key(o.x, o.y));
          for (const z of [o.z + 1, o.z + 2]) put(O, [o.x, o.y, z]); // 后开的线让开这台喷涂机的头顶
          if (o.pre) {
            o.pre.leg.pre = o.pre.cells;
            o.pre.port.x = o.pre.cells[0][0];
            L.belts += o.pre.cells.length;
          }
        }
        for (const c of best.cells) put(O, c);
        const rate = best.done.reduce((a, { w }) => a + w.rate, 0);
        L.proLines.push({ cells: best.cells, station: null, itemId: eff.item, rate, edge: best.src.start.slice(0, 2) });
        L.ports.push({ kind: 'in', itemId: eff.item, x: best.src.start[0], y: best.src.start[1], rate, spray: true });
        L.belts += best.cells.length;
        L.airBelts += best.cells.filter((c) => c[2] > 0).length;
        const served = new Set(best.done.map((d) => d.w));
        todoAll = todoAll.filter((w) => !served.has(w));
      }
      for (const w of todoAll) unserved.push(name(w.itemId));
    }
    L.sprayMissed = missed.length + unserved.length;
    if (missed.length) L.addonNotes.push(`「${[...new Set(missed)].join('、')}」那条带没地方放喷涂机，没喷`);
    if (unserved.length) L.addonNotes.push(`「${[...new Set(unserved)].join('、')}」的喷涂机接不上增产剂带（${L.stations?.length ? '物流站的空口、空的物品格不够用，或绕不过去' : '边缘没有空位'}），没喷`);
    // 3. 裁掉没用到的边
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const include = (x, y) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
    for (const p of L.pos.values()) {
      const hw = (p.g.bodyWidth - 1) / 2;
      for (const c of p.centers) { include(c - hw, L.rowCy[p.row] - p.g.bodyBelow); include(c + hw, L.rowCy[p.row] + p.g.bodyAbove); }
    }
    for (const st of L.stations || []) { include(st.x - 3, st.y - 3); include(st.x + 3, st.y + 3); }
    for (const ch of L.chains) {
      const t = chainTiles(L, ch);
      for (const [x, y] of [...t.main, ...t.extra.flat()]) include(x, y);
    }
    for (const p of L.ports) include(p.x, p.y);
    for (const pl of L.proLines) for (const [x, y] of pl.cells) include(x, y);
    translateLayout(L, -x0, -y0);
    L.width = x1 - x0 + 1;
    L.height = y1 - y0 + 1;
  }
  L.belts += L.pilers.length; // 集装机那一格拆成两节带子
  L.area = L.width * L.height;
  return L;
}
