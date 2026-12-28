// 一块的蓝图 → 叠带用的模型 P。读不懂的返回 { bad: 原因 }，调用方照旧用原图。
//
// P = {
//   bp, B, W, H        蓝图、它的建筑、宽、高
//   rows               工厂一行一行，从下往上：{ r 第几行, cy 中心行, below, above 中心往下往上各占几行, machines: [工厂] }
//   segs               取放段：带子上连着几根竖着的分拣器的那一截。{ id, channel 在哪条通道, y, chain, sorters, dir 1 往右 -1 往左, a, b 最左最右的列 }
//   gaps               夹带：带子从两台工厂中间竖着穿过，分拣器横着接。{ id, row, x, y0, y1, up 1 往上 -1 往下, chain, taps [{ s 分拣器, y 接在第几行, dx 取料那头在带子右边几格, dy 比这行工厂的中心高几格 }] }
//   chains             一条带从头到尾经过的东西 parts：{ st, slot, dir } 站口、{ seg }、{ gap }、{ coat } 被哪台喷涂机喷、{ feeds, group } 给哪些喷涂机供增产剂
//   coaters, groups    喷涂机；同一条增产剂带上挨着的几台是一组，一起动
//   pilers             自动集装机：{ id, x, y, dir 流向 [dx, dy], b, chain }。parts 里是 { pile }
//   edge               不接站的图：左边、右边开没开口 [左, 右]，口在最外面那一列（parts 里是 { port: 'in' | 'out', side 0 左 1 右, hold 和别的口一起搬, item 什么东西 }）；接站的是 null
//   neat               不接站的图：口是不是一条挨一条、同种挨着。是的话叠完也得是
//   stations, nodes    物流站、供电设施的中心。nodes 的 row：夹在哪行工厂里，null 是漂在通道里；dy 比那行中心高几格
//   env                按什么条件叠（common.js 的 envOf）
//   heights0           原图每条通道几行
//   meter              工作量账本
// }
// 通道：两行工厂之间（和最上、最下外面）的空地，从下往上编 0～行数，第 c 条在第 c-1 行和第 c 行之间。
// 高度一律按半层数：k = 1 是 0.5 层。
import { FOLD_PORT_APART as APART, FOLD_PORT_REACH as REACH } from '../tuning.js';
import { ITEMS, factory, latReach, substationPad } from '../../gamedata.js';
import { COATER_BEHIND } from '../../rules/coater.js';
import { STATION_PORTS } from '../../rules/station.js';
import { inOrder } from '../gather.js';
import { limitArms } from './arms.js';
import { rowRange } from './side.js';
import { TOWER, SUBSTATION, COATER, PILER, SPLITTER, envOf, isBelt, isSorter, isStation, rightAngle } from './common.js';

/** 图不合叠带的样子：在哪一步看出来都抛这个，parse 接住 */
class Unfit extends Error {}
const unfit = (why) => {
  throw new Unfit(why);
};

const cellOf = (b) => {
  const o = b.localOffset[0];
  return [Math.round(o.x), Math.round(o.y), Math.round(o.z * 2)];
};
const geometries = new Map(); // 建筑和纬度档 → 几何，每座建筑都要问，记着
const geometryOf = (id, zoneKey = null) => {
  const key = `${id},${zoneKey}`;
  if (!geometries.has(key)) {
    let g = null; // 不是工厂
    try {
      g = factory(id, 'equator', zoneKey);
    } catch {}
    geometries.set(key, g);
  }
  return geometries.get(key);
};
const HEADING = { 0: [0, 1], 90: [1, 0], 180: [0, -1], 270: [-1, 0] };

/** zoneKey：按哪一档纬度排的（equator / high / null 不按区）；band：只贴在这一条带里（gamedata.js 的 crossBands），供电和检查照它 */
export function parse(bp, meter, zoneKey = 'equator', band = undefined, doors = null) {
  try {
    return read(bp, meter, zoneKey, band, doors);
  } catch (e) {
    if (e instanceof Unfit) return { bad: e.message };
    throw e;
  }
}

function read(bp, meter, zoneKey, band, doors) {
  const B = bp.buildings;
  const W = bp.areas[0].size.x;
  const H = bp.areas[0].size.y;
  if (bp.areas.length !== 1) unfit('不是单区图');
  if (B.some((b, i) => b.index !== i)) throw new Error('编号不是顺着的');
  refuse(B);

  const { machines, machineOf, stations, stationOf, power, coaters } = readBuildings(B, zoneKey);
  const env = envOf(zoneKey, power[0]?.b.itemId ?? null, band);
  if (power.some((p) => p.b.itemId !== env.power.id)) unfit('供电混着两种');
  const rows = readRows(machines, doors);
  const onBelt = readSorters(B, machineOf); // 带子编号 → 接在它上面的分拣器
  const { chains, segs, gaps, pilers, fans, edge } = readChains(B, { onBelt, stationOf, coaters, W, doors });
  const groups = readGroups(B, chains, coaters, stations);
  limitArms({ B, segs, gaps, coaters });

  const top = rows.at(-1);
  const heights0 = rows.map((r, i) => r.cy - r.below - (i ? rows[i - 1].cy + rows[i - 1].above + 1 : 0));
  heights0.push(H - (top.cy + top.above + 1));
  const portCount = stations.map(() => 0);
  const northSouth = new Set(STATION_PORTS.filter((q) => q.ny).map((q) => q.slot));
  let usesNorthSouth = false; // 原图没用过上下两侧的口，叠的时候也不用（口位是推断的）
  for (const ch of chains)
    for (const p of ch.parts) {
      if (p.st == null) continue;
      portCount[p.st]++;
      if (northSouth.has(p.slot)) usesNorthSouth = true;
    }
  const at = () => stations.map(({ x, y }) => ({ x, y }));
  return {
    bp, B, W, H, env, rows, segs, gaps, chains, coaters, groups, pilers, fans, edge, neat: !!edge && inOrder(portsOf(chains)), heights0, portCount, usesNorthSouth, meter, doors,
    stations: at(), stations0: at(), stationB: stations.map((s) => s.b), pls: stations.map((s) => s.b.itemId === 2103),
    nodes: power.map((p) => nodeIn(rows, p, env.power.r)), powerB: power.map((p) => p.b),
  };
}

const portsOf = (chains) => chains.flatMap((c) => c.parts.filter((p) => p.port).map((p) => ({ side: p.side, io: p.port, item: p.item, y: p.y })));

/** 不会叠的图，先退回，说清楚是因为什么 */
function refuse(B) {
  const ids = new Set(B.map((b) => b.itemId));
  if (![...ids].some((id) => geometryOf(id))) unfit('图里没有工厂');
  // 没叠过的图里分拣器只接地面带
  const onHalf = (i) => isBelt(B[i]?.itemId) && cellOf(B[i])[2] === 1;
  if (B.some((b) => isSorter(b.itemId) && (onHalf(b.inputObjIdx) || onHalf(b.outputObjIdx)))) unfit('已经叠过了');
}

function readBuildings(B, zoneKey) {
  const { ew } = envOf(zoneKey, null);
  const stack = new Map(); // 同一格上叠了几台（研究站）
  for (const b of B) {
    if (!geometryOf(b.itemId)) continue;
    const k = cellOf(b).slice(0, 2).join();
    stack.set(k, (stack.get(k) ?? 0) + 1);
  }
  const machines = [];
  const at = new Map();
  const machineOf = new Map();
  const kinds = new Map(); // 同一种工厂、同样叠几层、同一个配方，共用一份几何
  const stations = [];
  const stationOf = new Map();
  const power = [];
  const coaters = [];
  for (const b of B) {
    const id = b.itemId;
    const [x, y, k] = cellOf(b);
    if (isBelt(id) || isSorter(id) || id === PILER || id === SPLITTER) continue; // 集装机跟着带子读（readChain）
    if (isStation(id)) {
      stationOf.set(b.index, stations.length);
      stations.push({ x, y, b });
      continue;
    }
    if (id === SUBSTATION || id === TOWER) {
      power.push({ x, y, b });
      continue;
    }
    if (id === COATER) {
      coaters.push({ id: coaters.length, x, y, k, b, back: COATER_BEHIND[rightAngle(b)] });
      continue;
    }
    const geometry = geometryOf(id, zoneKey);
    if (!geometry) unfit(`有${ITEMS.get(id)?.name ?? `建筑 ${id}`}，叠带还不认`);
    const cell = `${x},${y}`;
    let m = at.get(cell);
    if (!m) {
      if (rightAngle(b)) unfit('工厂不是朝北');
      const levels = stack.get(cell);
      const key = `${id}:${levels}:${b.recipeId}`;
      if (!kinds.has(key)) {
        const g = { ...geometry, ...(zoneKey && { ...latReach(id, zoneKey), latEw: ew }), ew, factoryId: id, levels, key };
        g.powerPad = substationPad(g);
        kinds.set(key, g);
      }
      m = { id: machines.length, cx: x, cy: y, g: kinds.get(key), stack: [] };
      machines.push(m);
      at.set(cell, m);
    }
    m.stack.push(b.index);
    machineOf.set(b.index, m);
  }
  return { machines, machineOf, stations, stationOf, power, coaters };
}

function readRows(machines, doors) {
  const ys = [...new Set(machines.map((m) => m.cy))].sort((a, b) => a - b);
  const rows = ys.map((cy, r) => {
    const inRow = machines.filter((m) => m.cy === cy).sort((a, b) => a.cx - b.cx);
    for (const m of inRow) m.row = r;
    return { r, cy, below: Math.max(...inRow.map((m) => m.g.bodyBelow)), above: Math.max(...inRow.map((m) => m.g.bodyAbove)), machines: inRow };
  });
  for (let r = 1; r < rows.length; r++) if (rows[r - 1].cy + rows[r - 1].above >= rows[r].cy - rows[r].below) unfit('两行工厂上下交错');
  if (doors) {
    for (const r of rows) Object.assign(r, rowRange(doors.top ? 'south' : 'north', r.machines.map((m) => [m.cx, m.g.factoryId])));
    return rows; // 别的行挨得多近不作准：离线远近不一样
  }
  // 同种工厂挨着放最近隔几格：撤掉配电站以后照它合拢
  for (const { machines: L } of rows)
    for (let j = 1; j < L.length; j++) if (L[j].g === L[j - 1].g) L[j].g.pitch = Math.min(L[j].g.pitch ?? Infinity, L[j].cx - L[j - 1].cx);
  return rows;
}

/** 分拣器：{ b, io 'in' 从带子取给工厂 'out' 从工厂放到带子, belt, factory 两头的编号, m 工厂, vertical 竖着接的, factoryEnd 工厂那头的位置 } */
function readSorters(B, machineOf) {
  const onBelt = new Map();
  for (const b of B) {
    if (!isSorter(b.itemId)) continue;
    const from = B[b.inputObjIdx];
    const to = B[b.outputObjIdx];
    if (!from || !to) unfit('分拣器没接上');
    const io = isBelt(from.itemId) ? 'in' : 'out';
    const [belt, fac] = io === 'in' ? [from, to] : [to, from];
    if (!isBelt(belt.itemId) || !machineOf.has(fac.index)) unfit('分拣器两头不是一带一厂');
    if (cellOf(belt)[2]) unfit('分拣器接在高架上');
    const [p, q] = b.localOffset;
    const s = { b, io, belt: belt.index, factory: fac.index, m: machineOf.get(fac.index), vertical: Math.abs(p.x - q.x) < 0.1, factoryEnd: io === 'in' ? q : p };
    if (!onBelt.has(belt.index)) onBelt.set(belt.index, []);
    onBelt.get(belt.index).push(s);
  }
  return onBelt;
}

function readChains(B, { onBelt, stationOf, coaters, W, doors }) {
  const outOf = new Map(); // 集装机 → 从它出来的那节带
  for (const b of B) if (isBelt(b.itemId) && B[b.inputObjIdx]?.itemId === PILER) outOf.set(b.inputObjIdx, b);
  const beltAfter = (b) => {
    const next = b.outputObjIdx >= 0 ? B[b.outputObjIdx] : null;
    if (next?.itemId === PILER) return outOf.get(next.index) ?? null;
    return next && isBelt(next.itemId) ? next : null;
  };
  const prev = new Map();
  for (const b of B) {
    if (!isBelt(b.itemId)) continue;
    const next = beltAfter(b);
    if (!next) continue;
    if (prev.has(next.index)) unfit('有汇流');
    prev.set(next.index, b.index);
  }
  // 喷涂机骑在哪格带上，背后高一层那格是喂它增产剂的带
  const coatAt = new Map(coaters.map((c) => [`${c.x},${c.y},${c.k}`, c]));
  const feedAt = new Map();
  for (const c of coaters) {
    const k = `${c.x + c.back[0]},${c.y + c.back[1]},${c.k + 2}`;
    if (feedAt.has(k)) unfit('一格增产剂带喂两台喷涂机');
    feedAt.set(k, c);
  }
  const fans = B.filter((b) => b.itemId === SPLITTER).map((b, id) => ({ id, x: cellOf(b)[0], y: cellOf(b)[1], b }));
  const fanOf = new Map(fans.map((f) => [f.b.index, f.id]));
  const ctx = { B, onBelt, stationOf, fanOf, coaters, coatAt, feedAt, W, doors, edge: stationOf.size ? null : [false, false], chains: [], segs: [], gaps: [], pilers: [], fans };
  let seen = 0;
  for (const head of B) {
    if (!isBelt(head.itemId) || prev.has(head.index)) continue;
    const belts = [];
    for (let b = head; b; b = beltAfter(b)) belts.push(b);
    seen += belts.length;
    readChain(ctx, belts);
  }
  if (seen !== B.filter((b) => isBelt(b.itemId)).length) unfit('带子成环');
  if (coaters.some((c) => c.chain == null || c.fedBy == null)) unfit('喷涂机没骑带子或没有增产剂');
  for (const s of ctx.segs) segDirection(B, s, prev, beltAfter);
  for (const g of ctx.gaps) gapDirection(B, g, beltAfter);
  holdPorts(ctx);
  return ctx;
}


/**
 * 不接站的图，一边的几个进口（或出口）叠完要在一处：当一组搬，照整组的中间换算到新的行，隔多远照原样（太散的收拢）。
 * 各换算各的不行：中间挤掉的行不一样多，口就散开了。hold：{ y 整组的中间, off 离中间几行, lo、hi 整组最靠下、最靠上的离中间几行, reach }；
 * 单独一个口没有 hold，哪一行都行
 */
function holdPorts({ edge, chains }) {
  if (!edge) return;
  const kinds = new Map();
  for (const p of chains.flatMap((c) => c.parts)) {
    if (!p.port) continue;
    const key = `${p.port} ${p.side}`;
    kinds.set(key, [...(kinds.get(key) ?? []), p]);
  }
  for (const ports of kinds.values()) {
    if (ports.length < 2) continue;
    ports.sort((a, b) => a.y - b.y);
    const at = [0];
    for (let i = 1; i < ports.length; i++) at.push(at[i - 1] + Math.min(APART, ports[i].y - ports[i - 1].y));
    const mid = Math.floor(at.at(-1) / 2);
    const y = Math.floor((ports[0].y + ports.at(-1).y) / 2);
    for (const [i, p] of ports.entries()) p.hold = { y, off: at[i] - mid, lo: -mid, hi: at.at(-1) - mid, reach: REACH };
  }
}

/** 一条带从头走到尾，把经过的东西按先后记进 parts */
function readChain(ctx, belts) {
  const { B, onBelt, stationOf, fanOf, coatAt, feedAt, chains, segs, gaps, pilers, edge, doors } = ctx;
  const head = belts[0];
  const tail = belts.at(-1);
  if (belts.some((b) => b.itemId !== head.itemId)) unfit('一条带上有两种传送带');
  const chain = chains.length;
  const parts = [];
  const cells = belts.map(cellOf);
  const portAt = ([x, y, k], way) => {
    const side = [0, ctx.W - 1].indexOf(x);
    if (side < 0 || k) unfit('进出口不在左右两边的地面上');
    edge[side] = true;
    return { port: way, side, y, item: (way === 'in' ? head : tail).parameters?.iconId };
  };
  const doorAt = (b, [x], way) => ({ door: way, x, k: doors.belts.get(b.index), top: doors.top });
  if (doors?.belts.has(head.index)) parts.push(doorAt(head, cells[0], 'in'));
  else if (fanOf.has(head.inputObjIdx)) parts.push({ fan: fanOf.get(head.inputObjIdx), dir: 'out' });
  else if (head.inputObjIdx >= 0) {
    if (!stationOf.has(head.inputObjIdx)) unfit('带子接着不认识的建筑');
    parts.push({ st: stationOf.get(head.inputObjIdx), slot: head.inputFromSlot, dir: 'out' });
  } else if (edge && head.parameters?.iconId) parts.push(portAt(cells[0], 'in'));
  else if (head.parameters?.iconId && !belts.slice(0, 4).some((b) => onBelt.has(b.index))) unfit('有对外敞着的进料口');

  let cur = null; // 正在攒的那一段：{ seg, splitAt } 或 { gap }
  belts.forEach((belt, i) => {
    const [x, y, k] = cells[i];
    const key = `${x},${y},${k}`;
    const piler = B[belt.outputObjIdx]?.itemId === PILER ? B[belt.outputObjIdx] : null;
    if (piler || B[belt.inputObjIdx]?.itemId === PILER) {
      // 集装机那一格是两节带：进去的一节、出来的一节
      cur = null;
      if (onBelt.has(belt.index) || k) unfit('自动集装机那一格接着分拣器，或者在高架上');
      if (piler) {
        parts.push({ pile: pilers.length });
        pilers.push({ id: pilers.length, x, y, dir: HEADING[rightAngle(piler)], b: piler, chain });
      }
      return;
    }
    if (fanOf.has(belt.inputObjIdx) || fanOf.has(belt.outputObjIdx)) {
      // 分流器那一格：接它的几节都在格子里，各吸在一个口上
      cur = null;
      if (onBelt.has(belt.index) || k) unfit('四向分流器那一格接着分拣器，或者在高架上');
      return;
    }
    const coated = coatAt.get(key);
    const feeds = feedAt.get(key);
    if (coated) {
      cur = null;
      parts.push({ coat: coated.id });
      coated.chain = chain;
    }
    if (feeds) {
      cur = null;
      feedCoater(ctx, parts, feeds, i);
      feeds.fedBy = chain;
    }
    if (cur?.seg && (y !== cur.seg.y || k !== 0)) cur = null;
    if (cur?.gap && (x !== cur.gap.x || k !== 0)) cur = null;
    const here = onBelt.get(belt.index);
    if (!here) return;
    if (here.some((s) => s.vertical !== here[0].vertical)) unfit('一格上横竖两种分拣器');
    if (here[0].vertical) {
      const [channel, ...others] = here.map((s) => (s.m.cy < y ? s.m.row + 1 : s.m.row));
      if (cur?.seg && cur.splitAt === i) cur = null;
      if (others.some((c) => c !== channel)) unfit('一格接着不挨着的行');
      if (!cur?.seg || cur.seg.channel !== channel) {
        const seg = { id: segs.length, channel, y, chain, sorters: [], xs: [] };
        segs.push(seg);
        parts.push({ seg: seg.id });
        cur = { seg, splitAt: sideChange(ctx, belts, cells, i) };
      }
      for (const s of here) {
        cur.seg.sorters.push({ raw: s, machine: s.m.id, cx: s.m.cx, col: x, side: s.m.cy < y ? 'top' : 'bottom', length0: s.b.parameters?.length ?? 1, g: s.m.g, io: s.io });
        cur.seg.xs.push(x);
      }
    } else {
      const row = here[0].m.row;
      if (here.some((s) => s.m.row !== row)) unfit('夹带接两行');
      if (!cur?.gap || cur.gap.row !== row) {
        const gap = { id: gaps.length, row, x, ys: [], chain, taps: [] };
        gaps.push(gap);
        parts.push({ gap: gap.id });
        cur = { gap };
      }
      for (const s of here) cur.gap.taps.push({ s, y, dx: s.b.localOffset[0].x - x, dy: s.b.localOffset[0].y - s.m.cy });
      cur.gap.ys.push(y);
    }
  });

  if (doors?.belts.has(tail.index)) parts.push(doorAt(tail, cells.at(-1), 'out'));
  else if (fanOf.has(tail.outputObjIdx)) parts.push({ fan: fanOf.get(tail.outputObjIdx), dir: 'in' });
  else if (tail.outputObjIdx >= 0) {
    if (!stationOf.has(tail.outputObjIdx)) unfit('带子送进不认识的建筑');
    parts.push({ st: stationOf.get(tail.outputObjIdx), slot: tail.outputToSlot, dir: 'in' });
  } else if (edge && tail.parameters?.iconId && tail !== head) parts.push(portAt(cells.at(-1), 'out'));
  else if (tail.parameters?.iconId && tail !== head) unfit('有对外敞着的出料口');
  if (!parts.length) unfit('空带子');
  chains.push({ parts, head: head.index, tail: tail.index, cells });
}

/** 一格增产剂带喂一台喷涂机：和上一格喂的那台紧挨着、朝向一样，就并进同一组 */
function feedCoater({ coaters }, parts, c, i) {
  const p = parts.at(-1);
  const before = p?.feeds && p.last === i - 1 ? coaters[p.feeds.at(-1)] : null;
  if (before) {
    const dx = c.x - before.x;
    const dy = c.y - before.y;
    const sameFace = before.k === c.k && before.back[0] === c.back[0] && before.back[1] === c.back[1];
    const sideways = Math.abs(dx) + Math.abs(dy) === 1 && !(dx * c.back[0] + dy * c.back[1]);
    if (sameFace && sideways && (!p.step || (p.step[0] === dx && p.step[1] === dy))) {
      p.feeds.push(c.id);
      p.last = i;
      p.step = [dx, dy];
      return;
    }
  }
  parts.push({ feeds: [c.id], first: i, last: i });
}

/** 一段里先接一侧的工厂、后接另一侧，只换一次边，中间空着 4 格以上：在换边那里断成两段，各挪各的。返回在第几格断，不断是 -1 */
function sideChange({ onBelt, coatAt, feedAt }, belts, cells, from) {
  const y = cells[from][1];
  const sideOf = (s) => s.m.cy < y;
  let x0 = cells[from][0];
  let side0 = sideOf(onBelt.get(belts[from].index)[0]);
  let changes = 0;
  let at = -1;
  for (let j = from + 1; j < belts.length; j++) {
    const [x, yj, k] = cells[j];
    if (yj !== y || k !== 0 || coatAt.has(`${x},${y},0`) || feedAt.has(`${x},${y},0`)) break;
    const here = onBelt.get(belts[j].index);
    if (!here) continue;
    if (!here[0].vertical) break;
    const side = sideOf(here[0]);
    if (side !== side0) {
      changes++;
      at = Math.abs(x - x0) >= 4 ? j : -1;
    }
    side0 = side;
    x0 = x;
  }
  return changes === 1 ? at : -1;
}

/** 一段往左走还是往右走；只有一根分拣器的看带子怎么进、怎么出 */
function segDirection(B, s, prev, beltAfter) {
  const right = s.xs.every((x, i) => !i || x >= s.xs[i - 1]);
  const left = s.xs.every((x, i) => !i || x <= s.xs[i - 1]);
  if (!right && !left) unfit('一段来回绕');
  s.a = Math.min(...s.xs);
  s.b = Math.max(...s.xs);
  if (right !== left) {
    s.dir = right ? 1 : -1;
    return;
  }
  const belt = B[s.sorters[0].raw.belt];
  const [x0] = cellOf(belt);
  const next = beltAfter(belt);
  const before = prev.get(belt.index);
  if (next && cellOf(next)[0] !== x0) s.dir = Math.sign(cellOf(next)[0] - x0);
  else if (before != null && cellOf(B[before])[0] !== x0) s.dir = Math.sign(x0 - cellOf(B[before])[0]);
  else s.dir = 1;
}

function gapDirection(B, g, beltAfter) {
  g.y0 = Math.min(...g.ys);
  g.y1 = Math.max(...g.ys);
  if (g.ys.length > 1) {
    g.up = g.ys.at(-1) > g.ys[0] ? 1 : -1;
    return;
  }
  const belt = B[g.taps[0].s.belt];
  const next = beltAfter(belt);
  g.up = next && cellOf(next)[1] < cellOf(belt)[1] ? -1 : 1;
}

/**
 * 喷涂机组：{ id, chain 供增产剂的那条, members, k 骑在第几个半层, yaw, x, y 第一台的位置, dir 增产剂带往哪走, station 跟着哪座站走,
 * endsChain 增产剂带到这组就完了 }
 */
function readGroups(B, chains, coaters, stations) {
  const groups = [];
  for (const [chain, ch] of chains.entries())
    for (const [i, p] of ch.parts.entries()) {
      if (p.coat != null) coaters[p.coat].around = [ch.parts[i - 1], ch.parts[i + 1]];
      if (!p.feeds) continue;
      const members = p.feeds.map((id) => coaters[id]);
      const [first] = members;
      const g = { id: groups.length, chain, members, k: first.k, yaw: rightAngle(first.b), x: first.x, y: first.y, endsChain: i + 1 === ch.parts.length };
      if (members.some((c) => c.k !== g.k)) unfit('一组喷涂机不同层');
      p.group = g.id;
      for (const c of members) c.group = g.id;
      groups.push(g);
      g.dir = groupDirection(ch, p, members);
      const [bx, by] = first.back;
      if (g.dir[0] && g.dir[1]) unfit('一组喷涂机不在一条线上');
      if (members.some((c) => c.back[0] !== bx || c.back[1] !== by) || g.dir[0] * bx + g.dir[1] * by) unfit('一组喷涂机朝向不一');
    }
  for (const g of groups) g.station = stationBeside(g, stations);
  return groups;
}

/** 增产剂带从这组头顶过，往哪个方向走；只有一台的看带子怎么进、怎么出，都看不出来就横着过 */
function groupDirection(ch, p, members) {
  const [bx, by] = members[0].back;
  const from = [members[0].x + bx, members[0].y + by];
  if (members.length > 1) {
    const z = members.at(-1);
    return [Math.sign(z.x + z.back[0] - from[0]), Math.sign(z.y + z.back[1] - from[1])];
  }
  const before = p.first ? ch.cells[p.first - 1] : null;
  const after = p.first + 1 < ch.cells.length ? ch.cells[p.first + 1] : null;
  let d = [0, 0];
  if (before && (before[0] !== from[0] || before[1] !== from[1])) d = [from[0] - before[0], from[1] - before[1]];
  else if (after) d = [after[0] - from[0], after[1] - from[1]];
  if (d[0] * bx + d[1] * by || !(d[0] || d[1])) d = [by, bx];
  return d;
}

/** 站口旁边 9 格以内的喷涂机跟着那座站走 */
function stationBeside(g, stations) {
  let best = 1e9;
  let station = null;
  for (const c of g.members)
    for (const q of c.around) {
      if (q?.st == null) continue;
      const s = stations[q.st];
      const d = Math.max(Math.abs(s.x - c.x), Math.abs(s.y - c.y));
      if (d <= 9 && d < best) {
        best = d;
        station = q.st;
      }
    }
  return station;
}

/** 供电设施夹在哪行工厂里；不在行里的漂在通道里 */
function nodeIn(rows, { x, y }, r) {
  if (!r) {
    const row = rows.find((q) => y >= q.cy - q.below && y <= q.cy + q.above);
    return row ? { x, y, row: row.r, dy: y - row.cy } : { x, y, row: null };
  }
  const row = rows.find((r) => Math.abs(y - r.cy) <= 1 && y - 1 >= r.cy - r.below - 1 && y + 1 <= r.cy + r.above + 1);
  return row ? { x, y, row: row.r, dy: 0 } : { x, y, row: null };
}
