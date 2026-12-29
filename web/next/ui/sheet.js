// 图纸：玩家贴进来的任意蓝图画成新样子（白图纸、月岩）。生成器以后画无带蓝图也用它。
// 几何照旧版 web/src/beltless.js 的预览器画法：带子顺着下游连成一条条、按运的物品分线；工厂同一种设备用同一配方的一组一个字母
// （熔炉小写），每台按看图的顺序编号；分拣器、物流站（T1…）、供电、喷涂机、别的建筑照碰撞体画。
// 样子照样图 out/redesign-1217/plan.mjs：建筑用原来的线稿（web/src/drawing.js），三级线换成新配色；白天带子是带线号的粗线，
// 夜里是细线，分拣器的落点是星。颜色都写成 CSS 变量（var(--d-…)、var(--belt-n)），粗细差别靠样式里的类（canvas.css），
// 换深浅色只换变量，不用重画。
import { factoryLetters } from '../../../src/model/layout.js';
import { factoryShape, stationShape, powerShape, deviceShape, sorterShape, sliceRoutes, runPoints, hatchDefs } from '../../src/drawing.js';
import { badgeStyle, beltVar } from './lines.js';
import { groupKey, KIND, factoryFoot, EXTRA, POWER_SIZE, DEVICE, passSplitters } from '../../src/beltless.js';

const BELTS = new Set([2001, 2002, 2003]);
const SORTERS = new Set([2011, 2012, 2013, 2014]);
const STATIONS = new Set([2103, 2104]);
const COATER = 2313, PILER = 2040;
const F3 = (v) => Math.round(v * 1000) / 1000;
const yawOf = (b) => ((Math.round(b.yaw) % 360) + 360) % 360;

// 原来线稿里的颜色 → 新配色的变量（同样图 asset.mjs 的 paint）
const PALETTE = [[/#112f52/gi, 'var(--d-body)'], [/#eef5ff/gi, 'var(--d-line)'], [/#a9c4e0/gi, 'var(--d-fine)'], [/#7394b8|#6f90b3|#7f9fc2/gi, 'var(--d-faint)'], [/#ffd666|#ffd166/gi, 'var(--d-pw)'], [/rgba\(255, ?214, ?102, ?[\d.]+\)/g, 'var(--d-pbg)']];
const recolor = (s) => PALETTE.reduce((t, [re, v]) => t.replace(re, v), s);
// 线稿里的标号和字（颜色走类）
const tag = (x, y, letter, n, size) => `<text class="d-tag" x="${x}" y="${F3(y + size * 0.35)}" font-size="${size}" text-anchor="middle">${letter}${n ? `<tspan dx="${F3(size * 0.12)}">${n}</tspan>` : ''}</text>`;
const text = (x, y, v, size = 0.8, c = '', w = 400, e = '') => `<text class="d-text${/a9c4e0/i.test(c) ? ' f' : ''}" x="${x}" y="${y}" font-size="${size}" font-weight="${w}" text-anchor="middle" dominant-baseline="central"${e}>${v}</text>`;
/** 没有线稿的建筑：方框，中间写字（同 beltless.js 的 plainBox） */
const plainBox = (cx, cy, w, h, mark) => `<path class="d-box" d="M${F3(cx - w / 2)} ${F3(cy - h / 2)}h${F3(w)}v${F3(h)}h${F3(-w)}Z"/>${mark ? text(F3(cx), F3(cy), mark, F3(Math.max(0.3, Math.min(0.8, (w * 0.8) / mark.length, h * 0.4))), '#a9c4e0', 500) : ''}`;

/** 原理图里的一台机器：线稿里这种机器的样子（不写字母，字母页面自己写），size 格宽，原点在中间 */
export const machineGlyph = (kind, size) => recolor(factoryShape(kind, 0, 0, size, size, { letter: '', text: () => '', tag: () => '', hatch: 'nx-h', frame: true, levels: 1 }));

/** 图纸要的 <defs>：三种疏密的斜线（工厂、物流站的手打阴影），颜色是特征线 */
export const sheetDefs = () => hatchDefs('nx-h').replaceAll('#a9c4e0', 'var(--d-fine)');

/** 一格最多放到多大（像素）：小图不撑满画布（用户 12/25「搞一个上限」），照画布高定，大屏小屏看着一样 */
export const cellMost = (high) => Math.max(20, high / 22);

/**
 * 建筑表（预览器的 lookOf：index、itemId、at 每个落点 [x, y, z]、yaw、in、out、product、filter、label）→ 画图要的东西，坐标是格、y 朝下。
 * order 给了就照它编线号（生成器：和原理图、线路表同一套号），没给的物品接在后面按第一次出现；不给全按第一次出现。
 * letters（产物编号 → 字母）给了就照它写工厂的字母（生成器：照引擎的，熔炉小写），没给的照看图的先后排。
 * 返回 routes（每条带：运的物品、经过的格）、items（带子运的物品；第几个就是第几号线）、ends（线号放哪：每条带的头尾，让开分流器）、
 * machines、sorters、stations、power、devices、extras、bounds（外沿）、stats（几样数）、beltItem（每节带运什么）、
 * ports（从外面进来、送出去的口，旁边放物品图标；接物流站的不算）。icon(物品编号) 回 { name, href }，不给就不画图标
 */
export function sheetModel(buildings, { order = [], letters = null, pick = false, icon = null, spray = 0 } = {}) {
  const byIdx = new Map(buildings.map((b) => [b.index, b]));
  const isBelt = (b) => !!b && BELTS.has(b.itemId);
  const isMachine = (b) => !!b && !!KIND[b.itemId];
  const isStation = (b) => !!b && STATIONS.has(b.itemId);
  const at = (p) => [p[0], -p[1]]; // 游戏里 y 朝北，图上朝下
  const cellOf = (b) => [Math.round(b.at[0][0]), -Math.round(b.at[0][1])];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const grow = (x, y, hw = 0, hh = hw) => { x0 = Math.min(x0, x - hw); y0 = Math.min(y0, y - hh); x1 = Math.max(x1, x + hw); y1 = Math.max(y1, y + hh); };
  // 每节带运什么：带头、带尾的标签，或者接在上面的分拣器筛的物品
  const itemOf = new Map();
  for (const b of buildings) {
    if (isBelt(b) && b.label) itemOf.set(b.index, b.label);
    if (SORTERS.has(b.itemId) && b.filter) for (const k of [b.in, b.out]) if (isBelt(byIdx.get(k)) && !itemOf.has(k)) itemOf.set(k, b.filter);
  }
  const fed = new Set();
  for (const b of buildings) if (isBelt(b) && isBelt(byIdx.get(b.out))) fed.add(b.out);
  const seen = new Set(), chains = [];
  for (const b of buildings) {
    if (!isBelt(b) || fed.has(b.index) || seen.has(b.index)) continue;
    const nodes = [];
    let side = false; // 并进别的带的：最后那节是别人的
    for (let n = b; isBelt(n); n = byIdx.get(n.out)) {
      nodes.push(n);
      side = seen.has(n.index);
      if (side) break; // 画到汇合那节为止
      seen.add(n.index);
    }
    chains.push({ nodes, item: nodes.map((n) => itemOf.get(n.index)).find(Boolean) || 0, side });
  }
  // 首尾相接成环的带（没有带头）：从没走过的一节起走一圈
  for (const b of buildings) {
    if (!isBelt(b) || seen.has(b.index)) continue;
    const nodes = [];
    for (let n = b; isBelt(n) && !seen.has(n.index); n = byIdx.get(n.out)) { nodes.push(n); seen.add(n.index); }
    chains.push({ nodes, item: nodes.map((n) => itemOf.get(n.index)).find(Boolean) || 0 });
  }
  passSplitters(chains, byIdx, itemOf);
  // 自动集装机进出是同一样东西，标签只贴在一头：两边互相认，几台串着的一层层往下认
  const behind = new Map(chains.filter((c) => byIdx.get(c.nodes[0].in)?.itemId === PILER).map((c) => [c.nodes[0].in, c]));
  for (let more = behind.size > 0; more; ) {
    more = false;
    for (const c of chains) {
      const next = behind.get(c.nodes[c.nodes.length - 1].out);
      if (!next || !c.item === !next.item) continue;
      c.item = next.item = c.item || next.item;
      more = true;
    }
  }
  joinPilers(chains, byIdx);
  // 高一层压着喷涂机走、没贴标签的（一塔一物从外面接进来的那条）是增产剂带
  if (spray) {
    const coats = buildings.filter((b) => b.itemId === COATER).map((b) => b.at[0]);
    for (const c of chains) if (!c.item && coats.length && c.nodes.some(({ at: [[x, y, z]] }) => z > 0.7 && coats.some(([cx, cy]) => Math.abs(x - cx) + Math.abs(y - cy) < 1.3))) c.item = spray;
  }
  const stands = new Set(buildings.filter((b) => b.itemId === 2020).map((b) => cellOf(b).join())); // 四向分流器占的格
  const clear = (n) => !stands.has(cellOf(n).join());
  const found = [...new Set(chains.map((c) => c.item).filter(Boolean))];
  const items = [...order.filter((id) => found.includes(id)), ...found.filter((id) => !order.includes(id))];
  const routes = [], ends = [], ports = [], beltItem = new Map();
  for (const c of chains) {
    const cells = c.nodes.map((n) => [...cellOf(n), n.at[0][2]]);
    for (const [x, y] of cells) grow(x, y, 0.5);
    routes.push({ itemId: c.item, cells, belts: c.nodes.map((n) => n.index), beltId: String(routes.length), ...(c.side && { side: true }) }); // side：并进别的带，最后那节是别人的
    for (const n of c.nodes) beltItem.set(n.index, c.item);
    // 线号：每条认得出运什么、不太短（3 节以上）的带，头尾各一个（同样图的地铁线）。不盖住分流器：落在它那格的不放，
    // 两头都落在分流器上的放中间；从图外进来没走几节就进分流器的，再短也写上从哪进
    const head = c.nodes[0], tail = c.nodes[c.nodes.length - 1];
    const long = c.nodes.length >= 3, inlet = clear(head) && !byIdx.has(head.in) && !clear(tail);
    if (c.item && (long || inlet)) {
      const free = c.nodes.filter(clear), tips = [head, tail].filter(clear);
      for (const n of tips.length ? tips : free.slice(free.length >> 1, (free.length >> 1) + 1)) ends.push({ cell: cellOf(n), item: c.item, input: n === head, route: routes.length - 1 });
    }
  }
  // 工厂：研究站叠几层只画一个框；每组一个字母，每台按看图的顺序（从上往下、每行从左往右）编号
  const stacks = new Map();
  for (const b of buildings) {
    const kind = KIND[b.itemId];
    if (!kind) continue;
    const key = `${b.at[0][0]},${b.at[0][1]}:${groupKey(b)}`;
    if (stacks.has(key)) stacks.get(key).levels++;
    else stacks.set(key, { b, kind, levels: 1 });
  }
  const groups = new Map();
  const next = factoryLetters(letters);
  const machines = [];
  for (const m of stacks.values()) {
    const { b, kind } = m;
    const k = groupKey(b);
    if (!groups.has(k)) groups.set(k, { letter: next(kind, b.product), product: b.product, factoryId: b.itemId, count: 0, levels: 1, least: Infinity });
    const g = groups.get(k);
    g.count++;
    g.levels = Math.max(g.levels, m.levels);
    g.least = Math.min(g.least, m.levels); // 要多少出多少时，同一组里有的叠顶上少一座
    const [w, h, sx, sy] = factoryFoot(b.itemId, yawOf(b));
    const [cx, cy] = at([b.at[0][0] + sx, b.at[0][1] + sy]);
    grow(cx, cy, w / 2, h / 2);
    machines.push({ index: b.index, itemId: b.itemId, kind, g, levels: m.levels, cx, cy, w, h, b });
  }
  machines.sort((a, b) => a.cy - b.cy || a.cx - b.cx);
  const nth = new Map();
  for (const m of machines) { m.num = (nth.get(m.g) ?? 0) + 1; nth.set(m.g, m.num); m.tag = `${m.g.letter}${m.num}`; }
  // 原油精炼厂的圆头放在没有分拣器的那一头
  const refEnds = new Map();
  for (const b of buildings) {
    if (!SORTERS.has(b.itemId)) continue;
    for (const [mm, p] of [[byIdx.get(b.out), b.at[1] ?? b.at[0]], [byIdx.get(b.in), b.at[0]]]) if (mm && KIND[mm.itemId] === 'refinery') (refEnds.get(mm) || refEnds.set(mm, []).get(mm)).push(at(p));
  }
  for (const m of machines) {
    if (m.kind !== 'refinery') continue;
    const ps = refEnds.get(m.b) ?? [];
    const lo = ps.some(([, y]) => y < m.cy), hi = ps.some(([, y]) => y > m.cy);
    m.round = m.h < m.w ? 'none' : lo && hi ? 'none' : lo ? 'bottom' : hi ? 'top' : undefined;
  }
  // 分拣器、喷涂机、物流站、供电、别的
  const sorters = [], devices = [], stations = [], power = [], extras = [];
  const uneven = new Set(machines.filter((m) => m.kind === 'lab' && m.g.least < m.g.levels).map((m) => m.index)), labBelts = new Set();
  for (const b of buildings) {
    const [ax, ay] = at(b.at[0]);
    if (SORTERS.has(b.itemId)) {
      // 转轴圈画在接机器的那头（往机器里送的在终点，从机器取的、两头都不接机器的在起点），另一头是落在带上的点
      const [bx, by] = at(b.at[1] ?? b.at[0]);
      const into = isMachine(byIdx.get(b.out)) && !isMachine(byIdx.get(b.in));
      if (uneven.has(into ? b.out : b.in)) labBelts.add(into ? b.in : b.out);
      const [fx, fy, ex, ey] = into ? [bx, by, ax, ay] : [ax, ay, bx, by];
      sorters.push({ index: b.index, fx, fy, ex, ey, into, vertical: Math.abs(ey - fy) > Math.abs(ex - fx) });
      grow(ax, ay, 0.25); grow(bx, by, 0.25);
    } else if (b.itemId === COATER) {
      const yaw = yawOf(b);
      devices.push({ kind: 'coater', x: ax, y: ay, rot: (Math.round(yaw / 90) * 90 + 270) % 360 });
      grow(ax, ay, yaw % 180 ? 1.5 : 0.5, yaw % 180 ? 0.5 : 1.5);
    } else if (isStation(b)) {
      stations.push({ index: b.index, itemId: b.itemId, x: ax, y: ay, no: stations.length + 1 });
      grow(ax, ay, 3.5);
    } else if (POWER_SIZE[b.itemId]) {
      power.push({ index: b.index, itemId: b.itemId, x: ax, y: ay, size: POWER_SIZE[b.itemId] });
      grow(ax, ay, b.itemId === 2212 ? 1.5 : 0.5);
    } else if (DEVICE[b.itemId]) {
      devices.push({ kind: DEVICE[b.itemId], x: ax, y: ay });
      grow(ax, ay, 0.5);
    } else if (b.itemId === 2030) {
      devices.push({ kind: 'monitor', x: ax, y: ay, z: Math.round(b.at[0][2]) });
    } else if (!BELTS.has(b.itemId) && !KIND[b.itemId]) {
      extras.push(b);
    }
  }
  // 接不等高研究站的带：图标和带详情都用蓝图里的分口量。
  for (const [i, { nodes }] of chains.entries()) {
    const head = nodes[0], tail = nodes.at(-1);
    if (!head.label && !tail.label) continue;
    const rate = labBelts.size && routes[i].belts.some((k) => labBelts.has(k)) ? (head.label ? head : tail).parameters?.count : null;
    if (rate != null) routes[i].rate = rate;
    // 接物流站的口不画图标。
    if (head.label && !isStation(byIdx.get(head.in))) ports.push({ cell: cellOf(head), from: nodes[1] ? cellOf(nodes[1]) : null, item: head.label, input: true, ...(rate != null && { rate }) });
    if (tail !== head && tail.label && !isStation(byIdx.get(tail.out))) ports.push({ cell: cellOf(tail), from: cellOf(nodes.at(-2)), item: tail.label, input: false, ...(rate != null && { rate }) });
  }
  // 别的建筑：储物仓顶上放了物流配送器的，仓上画配送器、配送器自己不另画
  const others = [];
  const keyOf = (b) => `${Math.round(b.at[0][0])},${Math.round(b.at[0][1])}`;
  const onTop = new Set(extras.filter((b) => b.itemId === 2107).map(keyOf));
  for (const b of extras) {
    const e = EXTRA[b.itemId] ?? { box: [-0.5, 0.5, -0.5, 0.5], mark: '?' };
    if (b.itemId === 2107 && extras.some((o) => (o.itemId === 2101 || o.itemId === 2102) && keyOf(o) === keyOf(b))) continue;
    const yaw = (Math.round((b.yaw ?? 0) / 90) * 90 + 360) % 360;
    const [bx0, bx1, by0, by1] = e.box;
    const turn = ([dx, dy]) => (yaw === 90 ? [dy, -dx] : yaw === 180 ? [-dx, -dy] : yaw === 270 ? [-dy, dx] : [dx, dy]);
    const [sx, sy] = turn([(bx0 + bx1) / 2, (by0 + by1) / 2]);
    const [w, h] = yaw % 180 ? [by1 - by0, bx1 - bx0] : [bx1 - bx0, by1 - by0];
    const [cx, cy] = at([b.at[0][0] + sx, b.at[0][1] + sy]);
    grow(cx, cy, w / 2, h / 2);
    others.push({ index: b.index, itemId: b.itemId, cx, cy, w, h, e, topped: (b.itemId === 2101 || b.itemId === 2102) && onTop.has(keyOf(b)) });
  }
  if (!Number.isFinite(x0)) [x0, y0, x1, y1] = [0, 0, 1, 1]; // 空蓝图
  const factories = [...stacks.values()].reduce((a, m) => a + m.levels, 0);
  const bounds = { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
  return {
    routes, items, ends, ports: icon ? placePorts(ports, { routes, machines, sorters, devices, stations, power, others, bounds }, icon) : [], machines, sorters, devices, stations, power, others, beltItem, pick,
    groups: [...groups.values()],
    floors: sliceRoutes(routes),
    bounds,
    stats: { factories, sorters: sorters.length, belts: seen.size, power: power.length, stations: stations.length },
  };
}

/**
 * 自动集装机把带子断成前后两节，运的还是同一样东西、同样多：接成一条（用户 12/26「不要让集装机导致分段，要显示成一整条线」）。
 * 几台串着的一路接下去；并进别的带的那条（side）到汇合处为止，不跟着接；两头认出来不是一样东西的不接。直接改 chains
 */
function joinPilers(chains, byIdx) {
  const next = new Map(chains.filter((c) => byIdx.get(c.nodes[0].in)?.itemId === PILER).map((c) => [c.nodes[0].in, c]));
  if (!next.size) return;
  const gone = new Set();
  for (const c of chains) {
    if (gone.has(c)) continue;
    for (;;) {
      const piler = c.nodes[c.nodes.length - 1].out, b = c.side ? null : next.get(piler);
      if (!b || b === c || (c.item && b.item && c.item !== b.item)) break;
      c.nodes.push(...b.nodes);
      c.item ||= b.item;
      c.side = b.side;
      next.delete(piler);
      gone.add(b);
    }
  }
  chains.splice(0, chains.length, ...chains.filter((c) => !gone.has(c)));
}

/**
 * 进出口的物品图标放哪（1 格见方；照旧版 web/src/drawing.js）：口在图边上（或往里一格）的放到图框外面、贴着框，在图里面的放在带子往外的那格。
 * 几个口抢一个地方的（两层带子叠在同一格）顺着边挪一格，那格有东西的换旁边的空格。
 * ports 每项 { cell, from 带子上挨着的那格, item, input }；返回加上 at（图标正中）、side（在框外哪边，'' 是在图里）、name、href
 */
export function placePorts(ports, { routes = [], machines = [], sorters = [], devices = [], stations = [], power = [], others = [], bounds: b }, icon) {
  const busy = new Set(), put = (x, y) => busy.add(`${Math.round(x)},${Math.round(y)}`), box = (x, y, w, h = w) => {
    for (let i = Math.ceil(x - w / 2); i <= x + w / 2; i++) for (let j = Math.ceil(y - h / 2); j <= y + h / 2; j++) put(i, j);
  };
  for (const r of routes) for (const [x, y] of r.cells) put(x, y);
  for (const s of sorters) { put(s.fx, s.fy); put(s.ex, s.ey); }
  for (const m of [...machines, ...others]) box(m.cx, m.cy, m.w, m.h);
  for (const s of stations) box(s.x, s.y, 7);
  for (const p of power) box(p.x, p.y, p.size ?? 1);
  for (const d of devices) box(d.x, d.y, d.kind === 'coater' && d.rot % 180 === 0 ? 3 : 1, d.kind === 'coater' && d.rot % 180 ? 3 : 1);
  const SIDES = { left: [-1, 0], right: [1, 0], top: [0, -1], bottom: [0, 1] };
  const placed = [], free = ([x, y]) => placed.every(([u, v]) => Math.abs(u - x) > 0.98 || Math.abs(v - y) > 0.98);
  const list = ports.map((p) => {
    const [x, y] = p.cell, out = p.from ? [Math.sign(x - p.from[0]), Math.sign(y - p.from[1])] : [0, -1];
    const near = { left: x - b.x0 <= 1.5, right: b.x1 - x <= 1.5, top: y - b.y0 <= 1.5, bottom: b.y1 - y <= 1.5 };
    const side = Object.keys(SIDES).find((k) => near[k] && SIDES[k][0] === out[0] && SIDES[k][1] === out[1]) ?? (near.left ? 'left' : near.right ? 'right' : '');
    const off = (d) => ({ left: [b.x0 - d, y], right: [b.x1 + d, y], top: [x, b.y0 - d], bottom: [x, b.y1 + d] })[side];
    return { ...p, ...icon(p.item), side, out, off, at: null };
  });
  const take = (p, at) => { p.at = at; placed.push(at); };
  for (const p of list) if (p.side && free(p.off(0.55))) take(p, p.off(0.55));
  for (const p of list) {
    if (p.at) continue;
    const [x, y] = p.cell, [dx, dy] = p.out, turn = [[-dy, dx], [dy, -dx]];
    if (p.side) {
      const [u, v] = p.off(0.55), along = p.side === 'left' || p.side === 'right' ? [0, 1] : [1, 0];
      take(p, [1, -1, 2, -2].map((k) => [u + along[0] * k, v + along[1] * k]).find(free) ?? p.off(1.6));
      continue;
    }
    const spots = [[x + dx, y + dy], ...turn.map(([i, j]) => [x + i, y + j]), ...turn.map(([i, j]) => [x + dx + i, y + dy + j]), [x + 2 * dx, y + 2 * dy], [x + 3 * dx, y + 3 * dy]];
    take(p, spots.find((s) => !busy.has(`${Math.round(s[0])},${Math.round(s[1])}`) && free(s)) ?? spots[0]);
  }
  return list.map(({ out, off, from, ...p }) => p);
}
/** 图框外面放了口的图标时，那几格的刻度让开（canvas.js 的 frameSvg）：left 从上往下第几格、bottom 从左往右第几格，right、top 是有没有 */
export const portGaps = (m) => {
  const at = (side) => (m.ports ?? []).filter((p) => p.side === side && p.href).map((p) => p.at);
  return { left: at('left').map((a) => a[1] - m.bounds.y0), bottom: at('bottom').map((a) => a[0] - m.bounds.x0), right: at('right').length > 0, top: at('top').length > 0 };
};
const TEXT = { '&': '&amp;', '<': '&lt;', '>': '&gt;' };
/** 进出口旁边的物品图标：指着写是原料入口还是成品出口 */
const portSvg = (p) => (p.href ? `<g class="port" data-item="${p.item}"><title>${p.input ? '原料入口' : '成品出口'} · ${String(p.name).replace(/[&<>]/g, (c) => TEXT[c])}${p.rate == null ? '' : ` ${p.rate}/分`}</title>`
  + `<rect x="${F3(p.at[0] - 0.5)}" y="${F3(p.at[1] - 0.5)}" width="1" height="1"/><image href="${p.href}" x="${F3(p.at[0] - 0.42)}" y="${F3(p.at[1] - 0.42)}" width="0.84" height="0.84"/></g>` : '');

/** 第几号线的颜色变量（8 种轮着用）；看不出运什么的是墨色 */
export const lineVar = (items, item) => { const n = items.indexOf(item); return n < 0 ? 'var(--belt-ink)' : beltVar(n + 1); };

/** 一层的带子：底下一道纸色垫着，上面是线；顺着走的方向每 6 格一个箭头（白天、夜里各一种，样式里只显示一种）；换高度的地方画升降点 */
function floorRuns(m, fl) {
  let s = '';
  for (const run of fl.runs) {
    const pts = runPoints(run);
    if (pts.length < 2) continue;
    const line = pts.map((p) => `${F3(p[0])},${F3(p[1])}`).join(' ');
    let arrows = '';
    for (let i = 3; i < pts.length - 1; i += 6) {
      const [a, b, e] = [pts[i - 1], pts[i], pts[i + 1]];
      if (b[0] - a[0] !== e[0] - b[0] || b[1] - a[1] !== e[1] - b[1]) continue;
      const deg = F3((Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI);
      arrows += `<path class="ad" d="M-0.2 -0.24L0.08 0L-0.2 0.24" transform="translate(${F3(b[0])} ${F3(b[1])}) rotate(${deg})"/><path class="an" d="M-0.14 -0.13L0 0L-0.14 0.13" transform="translate(${F3((a[0] + b[0]) / 2)} ${F3((a[1] + b[1]) / 2)}) rotate(${deg})"/>`;
    }
    // 生成器（pick）：点得到每一段带子，data-route-run 写「第几条带:哪层:几格」（web/src/viewer.js 认这个属性）
    const runAttr = m.pick && run.beltId != null ? ` data-route-run="${run.beltId}:${fl.z}:${run.cells.length}"` : '';
    s += `<g class="rn${fl.z > 0 ? ' up' : ''}" data-item="${run.itemId}" data-z="${fl.z}"${runAttr} style="--c:${lineVar(m.items, run.itemId)}"><polyline class="u" points="${line}"/><polyline class="l" points="${line}"/>${arrows}</g>`;
  }
  const done = new Set();
  for (const v of fl.vias) {
    const key = `${v.x},${v.y},${v.itemId}`;
    if (done.has(key)) continue;
    done.add(key);
    s += `<g class="via" style="--c:${lineVar(m.items, v.itemId)}"><rect class="vd" x="${F3(v.x - 0.27)}" y="${F3(v.y - 0.27)}" width="0.54" height="0.54"/><path class="vd" d="M${F3(v.x - 0.13)} ${F3(v.y)}h0.26m-0.13 -0.13v0.26"/><rect class="vn" x="${F3(v.x - 0.22)}" y="${F3(v.y - 0.22)}" width="0.44" height="0.44"/><path class="vn" d="M${F3(v.x - 0.11)} ${F3(v.y)}h0.22m-0.11 -0.11v0.22"/></g>`;
  }
  return s;
}

/** 分拣器：白天照线稿画（灰），夜里一根细线、转轴一个小圈、长的中间一个小箭头；落在带上的那头夜里是一颗星 */
export function sorterSvg(so) {
  const day = sorterShape(F3(so.fx), F3(so.fy), F3(so.ex), F3(so.ey), !so.into, 'var(--ink2)', so.vertical).replaceAll('#112f52', 'var(--paper)');
  const len = Math.hypot(so.ex - so.fx, so.ey - so.fy);
  let night = `<path class="sn" d="M${F3(so.fx)} ${F3(so.fy)}L${F3(so.ex)} ${F3(so.ey)}"/>`;
  if (len > 0.7) {
    const ux = (so.ex - so.fx) / len, uy = (so.ey - so.fy) / len, d = so.into ? -1 : 1;
    const deg = F3((Math.atan2(uy * d, ux * d) * 180) / Math.PI);
    night += `<path class="sn" d="M-0.07 -0.1L0.05 0L-0.07 0.1" transform="translate(${F3(so.ex - ux * 0.5)} ${F3(so.ey - uy * 0.5)}) rotate(${deg})"/>`;
  }
  night += `<circle class="sn so" cx="${F3(so.fx)}" cy="${F3(so.fy)}" r="0.07"/>`;
  return `<g class="sd">${day}</g><g class="snw">${night}</g>`;
}

/** 进出口的线号：白天实心圆按线色选字色，夜里空心圆、字是线的颜色。data-item 给页面指上去时说运的是什么 */
export function bulletSvg(m, e) {
  const n = m.items.indexOf(e.item) + 1;
  if (!n) return '';
  const [x, y] = e.cell;
  return `<g class="bul" data-item="${e.item}" data-n="${n}"${e.route == null ? '' : ` data-route="${e.route}"`} style="${badgeStyle(n)}"><circle class="bd" cx="${x}" cy="${y}" r="0.42"/><text class="bdt" x="${x}" y="${F3(y + 0.223)}">${n}</text>`
    + `<circle class="bn0" cx="${x}" cy="${y}" r="0.46"/><circle class="bn" cx="${x}" cy="${y}" r="0.35"/><text class="bnt" x="${x}" y="${F3(y + 0.19)}">${n}</text></g>`;
}

/** 一台工厂 */
export const machineSvg = (mm) => `<g data-machine="${mm.index}">${recolor(factoryShape(mm.kind, F3(mm.cx), F3(mm.cy), F3(mm.w), F3(mm.h), { letter: mm.g.letter, num: mm.num, text, tag, hatch: 'nx-h', frame: true, levels: mm.levels, sub: mm.itemId === 2318 || mm.itemId === 2317 ? 'advanced' : undefined, round: mm.round }))}</g>`;

/** 整张图（不带外面的 <svg>）：工厂、别的建筑、物流站，地面的带子，分拣器和喷涂机，高架的带子（虚线），供电，夜里的星，最上面线号和进出口的物品图标 */
export function sheetSvg(m) {
  let s = '';
  for (const mm of m.machines) s += machineSvg(mm);
  for (const o of m.others) {
    const { e } = o, mark = o.topped ? '' : e.mark;
    const shape = e.shape ? factoryShape(e.shape, F3(o.cx), F3(o.cy), F3(o.w), F3(o.h), { letter: mark, dist: o.topped, text, tag, hatch: 'nx-h', frame: true, sub: e.sub }) : plainBox(o.cx, o.cy, o.w, o.h, mark);
    s += `<g data-machine="${o.index}">${recolor(shape)}</g>`;
  }
  for (const st of m.stations) s += `<g data-station="${st.no - 1}">${recolor(stationShape(F3(st.x), F3(st.y), `T${st.no}`, { hatch: 'nx-h', text }))}</g>`;
  const ground = m.floors.find((f) => f.z === 0);
  if (ground) s += floorRuns(m, ground);
  for (const so of m.sorters) s += sorterSvg(so);
  for (const d of m.devices) s += recolor(deviceShape(d.kind, F3(d.x), F3(d.y), d.rot));
  for (const fl of m.floors) if (fl.z > 0) s += floorRuns(m, fl);
  for (const p of m.power) s += recolor(powerShape(F3(p.x), F3(p.y), p.size));
  for (const so of m.sorters) s += `<g class="st"><circle class="st0" cx="${F3(so.ex)}" cy="${F3(so.ey)}" r="0.19"/><circle class="st1" cx="${F3(so.ex)}" cy="${F3(so.ey)}" r="0.095"/></g>`;
  const used = new Set();
  for (const e of m.ends) {
    const key = e.cell.join();
    if (used.has(key)) continue;
    used.add(key);
    s += bulletSvg(m, e);
  }
  for (const p of m.ports ?? []) s += portSvg(p);
  return s;
}

/** 楼层图里的一层（细线）：地面那层带上工厂和物流站的框，每层只画这一层的带子。原点挪到外沿左上角。
 *  z 为 'all' 时画所有层的带子；boxes 画不画工厂和物流站的框（默认只有地面那层画；生成器右栏的楼层小图每层都画，同旧版） */
export function floorSvg(m, z, { boxes = z === 0 } = {}) {
  const { x0, y0 } = m.bounds;
  let s = '';
  if (boxes) {
    for (const mm of m.machines) s += `<rect class="fl-b" x="${F3(mm.cx - mm.w / 2)}" y="${F3(mm.cy - mm.h / 2)}" width="${F3(mm.w)}" height="${F3(mm.h)}"/>`;
    for (const st of m.stations) s += `<path class="fl-b" d="M${F3(st.x - 2.6)} ${F3(st.y - 3.4)}h5.2l.8 .8v5.2l-.8 .8h-5.2l-.8 -.8v-5.2z"/>`;
  }
  for (const fl of m.floors) if (z === 'all' || fl.z === z) for (const run of fl.runs) {
    const pts = runPoints(run);
    if (pts.length < 2) continue;
    s += `<polyline class="fl-r" style="--c:${lineVar(m.items, run.itemId)}" points="${pts.map((p) => `${F3(p[0])},${F3(p[1])}`).join(' ')}"/>`;
  }
  return `<g transform="translate(${F3(-x0)} ${F3(-y0)})">${s}</g>`;
}
