// 原理图怎么摆（生成前画布里那张、计算器表下面那张）：从生产图（引擎预告的 forecastGraph / 计算器的 chain.js：每组工厂的字母、
// 做什么、几台；每种物品从哪组来、到哪几组去、每分钟多少）算出每张卡片和线放哪。
// 12/19 第二版（用户：线用「外部供应」那张依赖图的；左边太挤、右边太空，步骤短的挪到中间）：直接用那张图的摆法和走线
// （web/src/ext-graph.js 的 layoutGraph、graphRoutes，两版共用），只是横过来——原料在左、成品在右：
// - 按「离成品还有几道」分列：成品最右，每样东西放在用它的那组紧左边一列，所以短的那几条自然在中间，不全挤在最左；
// - 一种矿供几组工厂时每组各接一张矿卡（用户定的：不从一个矿分下去），矿卡就在它那组左边；
// - 一列里按重心法排上下顺序（来回排、留交叉最少的），相邻卡片中心至少隔 ROW，能对齐就对齐（线是平的）；
// - 线都是直角细线：每组工厂左边一根竖线把它的几样原料收在一起，从左边中点一个小箭头进去；原料那头从卡片右边出；
// - 线号从原料起编（原料、第一道的产物……成品，同一道里按物品编号），只在右边线路表和画好以后的图上用。
// 返回的坐标是一张虚拟画布上的，schematic.js 画的时候整张居中、放不下就缩小
import { layoutGraph, graphRoutes } from '../../src/ext-graph.js';

/** 卡片边长（工厂、矿一样大） */
export const NODE = 48;
/** 方块用哪种设备的样子画：格宽（同 ui/sheet.js 的 machineGlyph；研究站以外的照制造台） */
export const SIZE = { smelter: 2.4, assembler: 3.2, chemical: 3.2, lab: 4.3 };
/** 列距（相邻两列卡片中心）、行距（一列里相邻卡片中心，卡片 + 下面一行字） */
export const COL = 150, ROW = 84;
/** 交给 layoutGraph 的尺寸（它是竖着排的：w 是横向、h 是纵向，这里转过来用）；bar 是收线的竖线离卡片多远，lane 是同一列几根竖线错开多少 */
const O = { w: NODE, h: NODE, gap: ROW - NODE, link: COL - NODE, pad: 0, bar: 16, lane: 5, sweeps: 4, relax: 4, swaps: 2 };

/**
 * graph：{ groups: [{ id, letter, itemId, item, kind, count, n 一共几台：研究站 count 是几叠 }], items: [{ itemId, real, name, byproduct, from, to: [{ to, rate }], rate }] }。
 * 返回 { lines, nodes, ores, outs, edges, box }：lines 是线路表（n 线号、item、from、to、rate、last），其余是画图用的；
 * edges 每条 { d 路径, cls }：cls 是 ln（线）或 ar（进卡片的小箭头）
 */
export function scheme(graph) {
  const groups = graph.groups, items = graph.items;
  const byId = new Map(groups.map((g) => [g.id, g]));
  // 每组的进料：物品（从哪组来、这组拿多少）
  const inputsOf = new Map(groups.map((g) => [g.id, []]));
  for (const f of items) for (const c of f.to) if (c.to !== 'OUT' && inputsOf.has(c.to)) inputsOf.get(c.to).push({ f, rate: c.rate });
  // 第几道工序：只用原料的是 1，否则比喂它的那几组里最深的多 1
  const depth = new Map();
  const depthOf = (id, seen = new Set()) => {
    if (depth.has(id)) return depth.get(id);
    if (seen.has(id)) return 1; // 成环（不该有）：别死循环
    seen.add(id);
    let d = 1;
    for (const { f } of inputsOf.get(id)) if (f.from !== 'RAW' && byId.has(f.from)) d = Math.max(d, depthOf(f.from, seen) + 1);
    depth.set(id, d);
    return d;
  };
  for (const g of groups) depthOf(g.id);
  // 线号：原料（第 0 道）、各道的产物，同一道里按物品编号
  const lineDepth = (f) => (f.from === 'RAW' ? 0 : depth.get(f.from) ?? 0);
  const order = [...items].sort((a, b) => lineDepth(a) - lineDepth(b) || a.real - b.real || a.itemId - b.itemId);
  // 图纸按货物认线号。同种货物的各路保留各自的流量，工厂详情还要区分副产物。
  const ids = [...new Set(order.map((f) => f.real))];
  const lineNo = new Map(order.map((f) => [f, ids.indexOf(f.real) + 1]));
  // 成品：只画目标（顺带出的副产物不画，线路表里照样有）
  const outsOf = items.filter((f) => f.to.some((c) => c.to === 'OUT') && !f.byproduct && byId.has(f.from));

  // 卡片：工厂、矿（每组各接一张）、成品；边：原料 → 用它的（同一对只连一根）
  const cards = [], at = new Map(), edgeSet = new Map();
  const card = (id, kind, extra) => { if (!at.has(id)) { at.set(id, cards.length); cards.push({ id, kind, ...extra }); } return id; };
  const link = (from, to) => edgeSet.set(`${from}>${to}`, { from, to });
  for (const g of groups) card(`g${g.id}`, 'grp', { g });
  for (const f of items) {
    for (const c of f.to) {
      if (c.to === 'OUT' || !byId.has(c.to)) continue;
      if (f.from === 'RAW') link(card(`o${f.itemId}:${c.to}`, 'ore', { f, rate: c.rate, line: lineNo.get(f), to: c.to }), `g${c.to}`);
      else if (byId.has(f.from) && f.from !== c.to) link(`g${f.from}`, `g${c.to}`);
    }
  }
  for (const f of outsOf) {
    const rate = f.to.filter((c) => c.to === 'OUT').reduce((s, c) => s + c.rate, 0);
    link(`g${f.from}`, card(`x${f.itemId}`, 'out', { f, rate, line: lineNo.get(f) }));
  }
  const G = { nodes: cards.map((c) => ({ id: c.id, state: 'line' })), edges: [...edgeSet.values()] };
  let L = layoutGraph(G, O);
  // 往回走的线（成环，计算器里偶尔有）不画：去掉再排一次
  const back = G.edges.filter((e) => L.pos[at.get(e.from)].level <= L.pos[at.get(e.to)].level);
  if (back.length) { G.edges = G.edges.filter((e) => !back.includes(e)); L = layoutGraph(G, O); }

  // 转过来：layoutGraph 里成品在上（y 小）、横向是 x；这里成品在右：X = 总高 − y，Y = x
  const H = L.height, F = (v) => +v.toFixed(2);
  const X = (ly) => H - ly, mid = (k) => ({ x: X(L.pos[k].y + NODE / 2), y: L.pos[k].x });
  const nodes = groups.map((g) => {
    const k = at.get(`g${g.id}`), kind = SIZE[g.kind] ? g.kind : 'assembler';
    return { id: g.id, kind, letter: g.letter, name: g.item, count: g.n ?? g.count, ...mid(k), w: NODE, sz: SIZE[kind], u: NODE / SIZE[kind] };
  });
  const pick = (kind) => cards.map((c, k) => [c, k]).filter(([c]) => c.kind === kind).map(([c, k]) => ({ line: c.line, ...mid(k), name: c.f.name, rate: c.rate, itemId: c.f.real, ...(c.to != null ? { to: c.to } : {}) }));
  const ores = pick('ore'), outs = pick('out');
  // 线（同 ext-graph 的 graphLinks，横过来）：箭头尖贴着卡片左边，短横线到收线的竖线，竖线连起几样原料的出口，再横着到原料卡片右边
  const edges = [];
  for (const r of graphRoutes(G, L, O)) {
    const xp = X(r.bottom), xb = X(r.bar), y = r.px;
    edges.push({ cls: 'ar', d: `M${F(xp - 1)} ${F(y)}l-6 -4v8z` });
    edges.push({ cls: 'ln', d: `M${F(xp - 7)} ${F(y)}H${F(xb)}` });
    const ys = [y, ...r.drops.map((q) => q.x)];
    if (Math.max(...ys) > Math.min(...ys)) edges.push({ cls: 'ln', d: `M${F(xb)} ${F(Math.min(...ys))}V${F(Math.max(...ys))}` });
    for (const q of r.drops) edges.push({ cls: 'ln', d: `M${F(xb)} ${F(q.x)}H${F(X(q.top))}` });
  }
  // 线路表
  const letterOf = (id) => byId.get(id)?.letter ?? '';
  const lines = order.map((f) => ({
    n: lineNo.get(f), itemId: f.real, item: f.name, rate: f.rate, by: !!f.byproduct,
    from: f.from === 'RAW' ? '矿石' : letterOf(f.from),
    to: f.to.map((c) => (c.to === 'OUT' ? '成品' : letterOf(c.to))).filter((v, i, a) => a.indexOf(v) === i).join(' '),
    last: f.to.some((c) => c.to === 'OUT') && !f.byproduct,
  }));
  // 外沿（画图时居中用）：方块和叠层、下面的字，矿左边的名字，成品的图标和数
  const textW = (s) => [...String(s)].reduce((w, ch) => w + (/[\x00-\x7f]/.test(ch) ? 7 : 12), 0);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const grow = (a, b, c, d) => { x0 = Math.min(x0, a); y0 = Math.min(y0, b); x1 = Math.max(x1, c); y1 = Math.max(y1, d); };
  for (const n of nodes) { const w = Math.max(NODE + 12, textW(n.name) + 40); grow(n.x - w / 2, n.y - NODE / 2 - 12, n.x + w / 2, n.y + NODE / 2 + 24); }
  for (const o of ores) { const w = Math.max(NODE + 12, textW(o.name) + 12); grow(o.x - w / 2, o.y - NODE / 2 - 4, o.x + w / 2, o.y + NODE / 2 + 24); }
  for (const o of outs) grow(o.x - 24, o.y - 22, o.x + 40, o.y + 54);
  return { lines, order: ids, nodes, ores, outs, edges, box: { x0, y0, x1, y1 } };
}
