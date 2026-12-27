// 收口（不接物流站、routeOptions.portSides 的图）：成品的出口一条挨一条，原料的进口一条挨一条、同一种原料挨在一起
// （用户 2026/12/26：「所有的产物都没有汇在一起，而且出现了混在一起的情况」「出口的也没有全部落在一起」）。
//
// 图排定以后做，平铺的（plan/deliver.js 的 deliveryLayout）和叠好的（fold/index.js 的 finish）各做一次：每个口那条带从图边退回到第一个动不了的地方
// （取放段、集装机、喷涂机……），再重新接到挨着的几行上。先用图里空着的格，不够才往外加列；绕远了就换几行试试，绕得多再加一列也算（COLUMN_PRICE），留带子最短的。
// 走线用叠带的走线器（fold/router.js）：一格最多升降半层，两条带可以叠着走，要换先后就从别的带上面跨过去。
import { GATHER_MORE as MORE, GATHER_DEEP as DEEP, GATHER_COLUMN as COLUMN_PRICE, GATHER_SHIFTS as SHIFTS, GATHER_ROUNDS as ROUNDS, GATHER_CLASHES as CLASHES, GATHER_WORK as WORK } from './tuning.js';
import { powerCells, realItem } from '../gamedata.js';
import { chainTiles } from '../model/layout.js';
import { colliderBox, inBox } from '../rules/geometry.js';
import { Meter } from './fold/common.js';
import { dirOf, Router } from './fold/router.js';

const LEVELS = 5; // 走线用几个高度，半层一个：地面到第 2 层
const TOP = LEVELS - 1;

/**
 * 一边的口收一次。model：{ y0, H 最下面一行、几行, solids 带子以外的东西 [{ x, y, lo, hi 从第几个半层占到第几个 }], lines 每条带的格 [x, y, 高度],
 * ports [{ line 第几条带, io 'in' 从头进 | 'out' 从尾出, item, side 0 左 1 右, keep 从口往里第几格起不动, add 见 keepOf }] }。
 * 成了返回 { x 口在哪一列, ways: 每个口从口到不动的那格怎么走 }，不成是 null
 */
function gatherSide({ y0, H, solids, lines, ports, levels = LEVELS }, side) {
  const mine = ports.filter((p) => p.side === side);
  const stay = lines.map((cells, i) => rest(cells, mine.filter((p) => p.line === i))); // 不用重走的
  const blocks = solids.concat(stay.flatMap(beltBlocks));
  const slopes = stay.flatMap(slopesOf);
  const held = new Map(mine.map((p) => [p, inward(lines, p).slice(p.keep, p.keep + 2)])); // 不动的那格和它里面一格
  const groups = kindsOf(mine, (p) => held.get(p)[0][1]);
  const list = groups.flat();
  const out = side ? 1 : -1;
  const edge = blocks.reduce((m, b) => Math.max(m, b.x * out), -Infinity) * out; // 不动的东西最靠外到哪一列
  const inner = Math.min(edge * out, ...mine.map((p) => held.get(p)[0][0] * out)); // 要接的最靠里的一格
  const back = blocks.reduce((m, b) => Math.min(m, b.x * out), Infinity) + 1; // 对面那一列是对面的口，没有要接的就不进去
  const deep = Math.min(inner, Math.max(back, inner - DEEP)) * out;
  const mid = list.map((p, i) => held.get(p)[0][1] - y0 - i).sort((a, b) => a - b)[list.length >> 1];
  const starts = [...new Set(SHIFTS.map((d) => Math.max(0, Math.min(H - list.length, mid + d))))];
  const was = mine.reduce((n, p) => n + p.keep + 1, 0); // 要重走的那几截现在多长
  const meter = new Meter();
  const late = () => meter.used > WORK;
  let best = null;
  for (let more = 1; more <= 1 + MORE; more++) {
    const x = edge + out * more;
    const x0 = Math.min(x, deep);
    const W = Math.abs(x - deep) + 1;
    if (best && best.cost <= was + list.length + more * COLUMN_PRICE * H) break; // 再宽一列也省不回来
    let clashed = 0;
    for (const start of starts) {
      if (late()) break;
      const router = new Lanes(W, H, levels, list.length, meter);
      const fill = (b) => {
        if (b.x < x0 || b.x >= x0 + W || b.y < y0 || b.y >= y0 + H) return;
        for (let k = Math.max(0, b.lo); k <= Math.min(levels - 1, b.hi); k++) router.block[router.node(b.x - x0, b.y - y0, k)] = 1;
      };
      blocks.forEach(fill);
      for (const [a, b] of slopes) router.shutSlope([a[0] - x0, a[1] - y0, a[2]], [b[0] - x0, b[1] - y0, b[2]]);
      for (let y = y0; y < y0 + H; y++) fill({ x, y, lo: 0, hi: TOP }); // 口那一列只放口
      const nets = netsOf(router, groups, held, { x: x - x0, x0, y0, start, side });
      if (router.cutOff(nets) >= 0) continue;
      const r = router.run(nets, { rounds: ROUNDS, stop: late });
      if (!r.ok && r.dead == null && ++clashed >= CLASHES) break;
      if (!r.ok || router.trespass(r.paths)) continue;
      const ways = list.map((p, i) => {
        const cells = r.paths[i].cells.map(([a, b, z]) => [a + x0, b + y0, z]);
        return [p, p.io === 'in' ? cells : cells.reverse()];
      });
      const long = r.paths.reduce((n, p) => n + p.cells.length, 0);
      const cost = long + more * COLUMN_PRICE * H;
      if (!(best?.cost <= cost)) best = { x, ways: new Map(ways), cost };
      if (long <= was + list.length) break; // 没绕远，不用再试别的行
    }
    if (late()) break;
  }
  return best;
}

/** 口在 x 那一列、从第 start 行起一行一个；同一种的几条，谁到哪一行都行 */
function netsOf(router, groups, held, { x, x0, y0, start, side }) {
  const inside = side ? 1 : 0; // 从口往里走的方向
  const nets = [];
  let row = start;
  for (const g of groups) {
    const doors = g.map((_, i) => ({ node: router.node(x, row + i, 0), flat: true, port: router.firstPort + row + i - start }));
    for (const p of g) {
      const [[a, b, z], next] = held.get(p);
      const node = router.node(a - x0, b - y0, z * 2);
      const on = next && (next[0] !== a || next[1] !== b) ? dirOf(next[0] - a, next[1] - b) : null; // 过了这格往里是哪个方向
      nets.push({
        length: Math.abs(x + x0 - a),
        ...(p.io === 'in'
          ? { src: doors.map((d) => ({ ...d, leave: inside })), dst: [{ node, ...(on != null && { notEnter: on ^ 1 }) }] }
          : { src: [{ node, ...(on != null && { leave: on ^ 1 }) }], dst: doors.map((d) => ({ ...d, enter: inside ^ 1 })) }),
      });
    }
    row += g.length;
  }
  return nets;
}

/** 同一种的一组，几组按要接的那几格的平均高低排 */
function kindsOf(ports, yOf) {
  const kinds = new Map();
  for (const p of ports) {
    const k = `${p.io} ${p.item}`;
    kinds.set(k, [...(kinds.get(k) ?? []), p]);
  }
  const mean = (g) => g.reduce((s, p) => s + yOf(p), 0) / g.length;
  return [...kinds.values()].map((g) => ({ g, y: mean(g) })).sort((a, b) => a.y - b.y).map(({ g }) => g);
}

/** 一条带从口往里数 */
const inward = (lines, p) => (p.io === 'in' ? lines[p.line] : lines[p.line].slice().reverse());
const setInward = (lines, p, cells) => (lines[p.line] = p.io === 'in' ? cells : cells.reverse());
/** 一条带去掉要重走的那几截 */
function rest(cells, ports) {
  let [a, b] = [0, cells.length];
  for (const p of ports) p.io === 'in' ? (a = p.keep) : (b = cells.length - p.keep);
  return cells.slice(a, b);
}
/** 带子占着的高度。一步升降不止半层的（原地升降、陡坡），两头的高度之间都占着 */
const beltBlocks = (cells) =>
  cells.map(([x, y, z], i) => {
    const near = [z, ...[cells[i - 1], cells[i + 1]].flatMap((c) => (c && Math.abs(c[2] - z) > 0.5 ? [c[2]] : []))];
    return { x, y, lo: Math.floor(Math.min(...near) * 2), hi: Math.ceil(Math.max(...near) * 2) };
  });
/** 带子上升降半层的坡：[从哪格, 到哪格] */
const slopesOf = (cells) => cells.flatMap((c, i) => (i && Math.abs(c[2] - cells[i - 1][2]) === 0.5 ? [[cells[i - 1], c]] : []));

const SHUT = 1e7; // 走不得的坡这么贵
/** 有些坡已经有别的带在走：同一条格边上反着走坡会半路交叉，标成走不得（格子占着没占着照旧用 block） */
class Lanes extends Router {
  shut = new Set();
  shutSlope([x, y, z], [x1, y1, z1]) {
    if (x === x1 && y === y1) return;
    if (Math.min(x, x1, y, y1) < 0 || Math.max(x, x1) >= this.W || Math.max(y, y1) >= this.H || Math.max(z, z1) * 2 >= this.Z) return;
    this.shut.add(this.slope(x, y, dirOf(x1 - x, y1 - y), Math.min(z, z1) * 2));
  }
  priceOf(r) {
    return this.shut.has(r) ? SHUT : super.priceOf(r);
  }
  newPrices(press, paths) {
    super.newPrices(press, paths);
    for (const r of this.shut) this.price[r] = SHUT;
  }
  /** 走好的几条有没有踩到走不得的坡 */
  trespass(paths) {
    return paths.some(({ cells }) => slopesOf(cells).some(([a, b]) => this.shut.has(this.slope(a[0], a[1], dirOf(b[0] - a[0], b[1] - a[1]), Math.min(a[2], b[2]) * 2))));
  }
}

/** 口 [{ side, io, item, y }] 在每一边是不是都一条挨一条、同种挨着 */
export const inOrder = (ports) =>
  [0, 1].every((side) => {
    const mine = ports.filter((p) => p.side === side).map((p) => ({ kind: `${p.io} ${p.item}`, y: p.y })).sort((a, b) => a.y - b.y);
    const turns = mine.filter((p, i) => i && p.kind !== mine[i - 1].kind).length;
    return mine.every((p, i) => !i || p.y === mine[i - 1].y + 1) && turns < Math.max(1, new Set(mine.map((p) => p.kind)).size);
  });

/** 两边都收。model.lines 原地改，收过的口记上 moved。返回 { done 两边都一条挨一条了没有, x: [左, 右] 改过的那边口在哪一列, 没改是 null } */
function gather(model) {
  const x = [null, null];
  let done = true;
  const strays = model.ports.some((p) => p.strayed);
  for (const side of [1, 0]) { // 先收右边：从左边挪过去的走了，左边才空出来
    const mine = model.ports.filter((p) => p.side === side);
    if (!strays && inOrder(mine.map((p) => ({ ...p, y: inward(model.lines, p)[0][1] })))) continue;
    const before = mine.map((p) => model.lines[p.line]);
    for (const p of mine) if (p.add.length) setInward(model.lines, p, [...p.add, ...inward(model.lines, p)]);
    const r = gatherSide(model, side);
    if (!r) {
      done = false;
      mine.forEach((p, i) => (model.lines[p.line] = before[i]));
      continue;
    }
    x[side] = r.x;
    for (const [p, way] of r.ways) {
      p.moved = p.add.length + way.length - 1 - p.keep; // 这条带多了几格
      setInward(model.lines, p, [...way.slice(0, -1), ...inward(model.lines, p).slice(p.keep)]);
    }
  }
  return { done, x };
}

/**
 * 从口往里第一个动不了的格：stop(格) 说这格往外几格起就不动了（不碍事是 null）。last 是最多退到第几格。
 * 不动的那几格伸到口外面去的（喷涂机紧挨着口），照口的方向往外直着添上。返回 { keep, add 添的几格，从外到里 }
 */
function keepOf(cells, last, stop) {
  let keep = Math.min(last, cells.length - 1);
  let short = 0;
  for (let i = 0; i <= keep + COATER_ROOM && i < cells.length; i++) {
    const back = stop(cells[i]);
    if (back == null) continue;
    keep = Math.min(keep, Math.max(0, i - back));
    short = Math.max(short, back - i);
  }
  // 接上的那格别在原地升降的下面，也别高过走线的几层
  const lift = (i) => cells[i + 1]?.[0] === cells[i][0] && cells[i + 1]?.[1] === cells[i][1];
  const high = cells.findIndex((c) => c[2] * 2 > TOP);
  if (high > 0) keep = Math.min(keep, high - 1);
  while (keep && lift(keep)) keep--;
  const [[x, y, z], [x1, y1] = [x, y]] = cells;
  return { keep, add: Array.from({ length: short }, (_, i) => [x + (x - x1) * (short - i), y + (y - y1) * (short - i), z]) };
}

const id = (x, y, z = 0) => `${x},${y},${z}`;
const COLUMN = { lo: 0, hi: TOP };
/** 分拣器手臂从带子那格伸到工厂：路过的格地面能走带、第 1 层以上能走，半层不行（同 fold/build.js 的 raiseArms） */
const ARM = { lo: 1, hi: 1 };
/** 喷涂机前后各两格、集装机前后各一格要直着、平着（emit/check.js 的 5a） */
const COATER_ROOM = 2;
const PILER_ROOM = 1;
const FAN_ROOM = 1; // 四向分流器前后各一格

/** 收口以前的那张记在排法的这一项上：收出来的过不了检查，就交它（web/src/worker/describe.js 的 describePlan） */
export const LOOSE = Symbol('loose');
const HOME = { in: 1, out: 0 }; // 进口在右、出口在左
/** 平铺的排法 L（浅复制过的，出入口已经接到图外）收口，原地改（legs、ports、proLines 换成新数组）。返回改没改 */
export function gatherLayout(L) {
  let model = L.chains && L.legs && L.ports?.length && !L.stations?.length ? readLayout(L) : null;
  if (!model) return false;
  const before = model.lines.reduce(countBelts, { all: 0, air: 0 });
  let got = null;
  if (model.ports.some((p) => p.side !== HOME[p.io])) { // 有跑到另一边去的（多是增产剂带）：先试着都挪回来，挪不动就留在那边
    const home = { ...model, lines: model.lines.slice(), ports: model.ports.map((p) => ({ ...p, side: HOME[p.io], strayed: p.side !== HOME[p.io] })) };
    got = gather(home);
    if (got.done) model = home;
    else got = null;
  }
  const { x } = got ?? gather(model);
  if (x[0] == null && x[1] == null) return false;
  const after = model.lines.reduce(countBelts, { all: 0, air: 0 });
  L.belts += after.all - before.all;
  L.airBelts = (L.airBelts ?? 0) + after.air - before.air;
  L.legs = L.legs.slice();
  L.ports = L.ports.slice();
  if (L.proLines) L.proLines = L.proLines.slice();
  for (const p of model.ports) {
    if (p.moved == null) continue;
    const cells = inward(model.lines, p);
    const [px, py] = cells[0];
    if (p.pro != null) L.proLines[p.pro] = { ...L.proLines[p.pro], cells, edge: [px, py] };
    else {
      const { pre, post, ...leg } = L.legs[p.leg];
      const own = cells.slice(1, p.own + p.moved); // 这一头归腿的几格，后面是取放段
      L.legs[p.leg] = { ...leg, direct: false, edge: px, py, cells: p.io === 'in' ? own : own.reverse() };
    }
    L.ports[p.port] = { ...L.ports[p.port], x: px, y: py, ...(L.ports[p.port].direct && { direct: false }) };
  }
  const left = -(L.origin?.x ?? 0);
  const right = left + L.width - 1;
  const [a, b] = [x[0] ?? left, x[1] ?? right];
  const o = L.portsOut ?? { left: 0, right: 0, bottom: 0, top: 0 };
  L.portsOut = { ...o, left: o.left + left - a, right: o.right + b - right };
  L.origin = { x: -a, y: L.origin?.y ?? 0 };
  L.width = b - a + 1;
  L.area = L.width * L.height;
  return true;
}
const countBelts = (n, cells) => ({ all: n.all + cells.length, air: n.air + cells.filter((c) => c[2] > 0).length });

/** 排法 → gather 的 model，ports 多记着 port、leg、pro 是第几个，strayed 是从另一边挪过来的，own 这一头归腿的有几格。有认不出的口返回 null */
function readLayout(L) {
  const chainOf = new Map();
  const lines = L.chains.map((ch, i) => {
    for (const q of ch.parts) if (q.leg != null) chainOf.set(q.leg, i);
    return chainTiles(L, ch);
  });
  const pros = L.proLines ?? [];
  const stops = new Map(); // 格 → 往外几格起不动
  for (const p of L.pilers ?? []) stops.set(id(p.x, p.y), PILER_ROOM);
  for (const c of L.coaters ?? []) {
    stops.set(id(c.x, c.y, c.z ?? 0), COATER_ROOM);
    stops.set(id(c.ix, c.iy, (c.z ?? 0) + 1), 1); // 增产剂带从它背后直着过
  }
  const fans = pros.flatMap((pl) => (pl.fan ? [pl.fan] : [])); // 增产剂带分路的四向分流器
  for (const [x, y] of fans) stops.set(id(x, y), FAN_ROOM);
  const mid = -(L.origin?.x ?? 0) + (L.width - 1) / 2;
  const ports = [];
  for (const [port, { leg, spray, x, y, itemId, station }] of L.ports.entries()) {
    const at = { port, item: realItem(itemId), side: x < mid ? 0 : 1 }; // 两组工厂出的同一种副产物编号不同，照真的货认
    const l = L.legs[leg];
    const pro = spray ? pros.findIndex((pl) => !pl.station && !pl.fan && pl.cells[0]?.[0] === x && pl.cells[0]?.[1] === y) : -1;
    if (station != null || (pro < 0 && (!l || l.stub || l.seam != null || !chainOf.has(leg)))) return null;
    const p = pro < 0
      ? { ...at, leg, io: l.kind, line: chainOf.get(leg), own: l.cells.length + (l.direct ? 0 : 1) + (l.pre?.length ?? 0) + (l.post?.length ?? 0) }
      : { ...at, pro, io: 'in', line: lines.length + pro, own: pros[pro].cells.length - 1 };
    const cells = pro < 0 ? (p.io === 'in' ? lines[p.line].main : lines[p.line].main.slice().reverse()) : pros[pro].cells;
    Object.assign(p, keepOf(cells, p.own, ([a, b, z]) => stops.get(id(a, b, z))));
    if (cells[0][0] !== x || cells[0][1] !== y || cells[0][2]) return null;
    ports.push(p);
  }
  const solids = [];
  const put = (a, b, how = COLUMN) => solids.push({ x: a, y: b, ...how });
  for (const p of L.pos.values()) for (const cx of p.centers) machineCells(p.g, cx, L.rowCy[p.row], put);
  for (const s of L.sorterList ?? []) {
    const { y } = L.segments[s.segId];
    const up = L.rowCy[L.pos.get(s.bid).row] > y ? 1 : -1;
    for (let k = 1; k <= s.length; k++) put(s.col, y + up * k, ARM);
  }
  for (const g of L.labGaps ?? []) {
    for (let v = g.y0; v <= g.y1; v++) put(g.x, v);
    for (const t of g.taps) for (let a = Math.min(t.cx, g.x); a <= Math.max(t.cx, g.x); a++) put(a, t.y);
  }
  for (const n of L.power?.nodes ?? []) for (const [a, b] of powerCells(L.power.itemId, n.x, n.y)) put(a, b);
  for (const p of L.pilers ?? []) for (const k of [-1, 0, 1]) put(p.x + k * p.dx, p.y + k * p.dy);
  for (const c of L.coaters ?? []) for (const k of [-1, 0, 1]) put(c.x + k * Math.sign(c.x - c.ix), c.y + k * Math.sign(c.y - c.iy));
  for (const [x, y] of fans) fanCells(x, y, put);
  const extra = lines.flatMap((t) => t.extra); // 劈开的段里死胡同那一半
  return { y0: -(L.origin?.y ?? 0), H: L.height, solids: solids.concat(extra.flatMap(beltBlocks)), lines: [...lines.map((t) => t.main), ...pros.map((pl) => pl.cells)], ports };
}

/** 四向分流器占的格：中间一格和四面各一格 */
const fanCells = (x, y, put) => [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dy]) => put(x + dx, y + dy));

/** 工厂占的格：本体，和碰撞体盖到的 */
function machineCells(g, cx, cy, put) {
  const half = (g.bodyWidth - 1) / 2;
  for (let y = cy - g.bodyBelow; y <= cy + g.bodyAbove; y++) for (let x = cx - half; x <= cx + half; x++) put(x, y);
  const box = colliderBox(g.factoryId, 0, cx, cy);
  for (let y = Math.floor(box.y - box.h / 2); y <= box.y + box.h / 2; y++) for (let x = Math.floor(box.x - box.w / 2); x <= box.x + box.w / 2; x++) if (inBox(box, x, y)) put(x, y);
}

/**
 * 叠好的一张（fold/whole.js 的 unpack、search.js 走通的）收口。Q 模型、site 摆放、cells 每条带的格、nodes 供电设施的中心。
 * ground：带子只许走地面。返回 { done, cells, x: [最左, 最右那一列] }，write 照它平移、改宽
 */
export function gatherFolded({ Q, site, chains: { cells }, nodes }, ground = false) {
  const stops = new Map();
  const solids = [];
  const put = (x, y, how = COLUMN) => solids.push({ x, y, ...how });
  for (const r of Q.rows) for (const m of r.machines) machineCells(m.g, m.cx, site.V.cy[r.r], put);
  for (const s of Q.segs) {
    const { y, k } = site.segAt.get(s.id);
    for (const t of s.sorters) {
      const col = site.plans[s.channel].cols.get(t.raw);
      const up = t.side === 'top' ? -1 : 1;
      const end = t.side === 'top' ? Math.floor(site.V.cy[s.channel - 1] + t.g.edgeAbove) + 1 : Math.ceil(site.V.cy[s.channel] - t.g.edgeBelow) - 1;
      stops.set(id(col, y, k / 2), 0);
      for (let v = y + up; up * v <= up * end; v += up) put(col, v, ARM);
    }
  }
  for (const [i, g] of Q.gaps.entries()) {
    const dy = site.V.cy[g.row] - Q.rows[g.row].cy;
    for (let y = g.y0 + dy; y <= g.y1 + dy; y++) {
      put(site.gapAt[i].x, y);
      stops.set(id(site.gapAt[i].x, y), 0);
    }
  }
  for (const c of Q.coaters) {
    const { x, y, k, back: [bx, by] } = site.coatAt.get(c.id); // 打磨时会转向，别用原图的
    for (const j of [-1, 0, 1]) put(x + j * bx, y + j * by);
    stops.set(id(x, y, k / 2), COATER_ROOM);
    stops.set(id(x + bx, y + by, k / 2 + 1), 1);
  }
  for (const { x, y, d: [dx, dy] } of site.pileAt) {
    for (const j of [-1, 0, 1]) put(x + j * dx, y + j * dy);
    stops.set(id(x, y), PILER_ROOM);
  }
  for (const { x, y } of site.fanAt) {
    fanCells(x, y, put);
    stops.set(id(x, y), FAN_ROOM);
  }
  const r = Q.env.power?.r ?? 0;
  for (const n of nodes) for (let y = n.y - r; y <= n.y + r; y++) for (let x = n.x - r; x <= n.x + r; x++) put(x, y);
  const lines = cells.map((c) => c.slice());
  const ports = Q.chains.flatMap(({ parts }, line) =>
    [parts[0], parts.at(-1)].flatMap((q, last) => {
      if (!q.port || !cells[line].length) return []; // 空的是并到别的增产剂带上去了
      const own = last ? cells[line].slice().reverse() : cells[line];
      return [{ line, io: q.port, item: q.item, side: q.side, ...keepOf(own, own.length - 1, ([x, y, z]) => stops.get(id(x, y, z))) }];
    }),
  );
  const { done, x } = gather({ y0: 0, H: site.H, solids, lines, ports, levels: ground ? 1 : LEVELS });
  return { done, cells: lines, x: [x[0] ?? 0, x[1] ?? Q.W - 1] };
}
