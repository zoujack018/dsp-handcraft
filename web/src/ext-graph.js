// 外部供应弹窗里的依赖图：蓝图生成器（app.js）和量产计算器（calc.js，经 tools/build-web.js 打成 calc-ext.js）共用这一份。
// 纯函数（extGraph、layoutGraph、graphRoutes、graphCrossings、graphLinks）只算图；createExtGraph 把图画进页面给的容器，
// 管缩放、拖动、悬停高亮和底部说明，点卡片时交给页面（adapter.onPick）去改设置、再调 render 重画；
// renderSide 画画布右边那一列卡（珍奇、原矿、新配方），列哪些卡、点了改什么由页面定。
// 数据 d 是生成器后台 chain()（worker.js）的样子：{ title, goals, units, raws, edges, byproducts, surplus, blocking, suggested }，
// 计算器照它的 solve() 拼成同样的样子。样式也在这里（EXT_CSS，第一次用时插进页面），颜色用 --xg-* 变量，两页各按自己的深浅色定义。

// 物品类别色条（游戏物品类型）：原矿、材料、组件、成品、物流、生产设施、防御、黑雾、矩阵
export const CAT_COLOR = { 1: '#9aa5b1', 2: '#6f8fb3', 3: '#5f9b8b', 4: '#b48b52', 5: '#7c80c0', 6: '#4f7cc9', 8: '#b56262', 9: '#b56262', 10: '#707070', 11: '#9a72cf' };

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/**
 * 外部供应弹窗的依赖图：一种物品只画一张卡，一个原料被几个产物用，就从那几个产物各拉一条线到它这张卡上；
 * 原料在上、产物在下，最终产物在最下面，直角细线从原料往下送进产物——下面几个函数照「产物在上」算，
 * render 摆卡片时上下翻过来、连线整层翻过来。外部供应的没有原料（它的原料已不在产线里），不再需要的（dropped）不画。
 * 原矿（和黑雾掉落、临界光子这类没有配方的原料）也画，副产物画在出它的那组工厂上面
 */
// 卡宽、量不到时的卡高、同层卡片的间距、层与层之间连线区的高、四周边距；产物底边到它横线的距离、同层产物的横线依次错开多少；
// 重心法来回扫几遍、摆好以后松弛几轮、最后逐层对调相邻卡片试几轮
export const GRAPH = { w: 156, h: 50, gap: 12, link: 40, pad: 14, bar: 10, lane: 4, sweeps: 4, relax: 4, swaps: 2 };
/**
 * 依赖图的节点和边（纯函数）：节点是目标、产线里还要的中间产物（含外部供应的）、原料（state raw）、副产物（state by，编号是 BY + 物品编号，
 * 和规划器一样当另一种物品），边是还在用的「原料 → 产物」（d.edges 的 from 是原料、to 是用它的产物；副产物的边 from 是出它的那组工厂的产物、
 * to 是副产物，state by），两头都在、重复的只留一条。初始顺序：目标在前，其余按在 edges 里第一次作为原料出现的先后
 */
export const BY = 100000;
/** 原料卡上的小字：原矿、黑雾掉落，别的没有配方的（临界光子、分馏阵列吃的氢）是「由外部供给」 */
export const rawTag = (u) => (u.type === 1 ? '原矿' : u.type === 10 ? '黑雾掉落' : '由外部供给');
export function extGraph(d) {
  const goals = d.goals.map((g) => g.id);
  const raws = (d.raws || []).filter((r) => r.id != null).map((r) => ({ ...r, state: 'raw' }));
  const mid = [...d.goals, ...d.units].filter((u) => goals.includes(u.id) || u.state !== 'dropped');
  const inLine = new Set(mid.map((u) => u.id));
  // 副产物：同一种物品几组工厂都出时合成一张卡
  const bys = new Map();
  const byEdges = [];
  for (const b of d.byproducts || []) {
    if (!inLine.has(b.ofId)) continue;
    const id = BY + b.id;
    if (bys.has(id)) bys.get(id).rate += b.rate;
    else bys.set(id, { id, item: b.id, name: b.name, type: b.type, rate: b.rate, state: 'by' });
    byEdges.push({ from: b.ofId, to: id, rate: b.rate, state: 'by' });
  }
  // 副产物、和主产物同一组工厂出的，也从出它的那组工厂的原料连下来（比如副产的氢连到可燃冰）；via 记着是借来的，
  // 底部说明里不重复写流量
  const into = (id) => d.edges.filter((e) => e.to === id && e.state !== 'dropped' && e.state !== 'by');
  const via = [
    ...(d.byproducts || []).filter((b) => inLine.has(b.ofId)).flatMap((b) => into(b.ofId).map((e) => ({ ...e, to: BY + b.id, via: true }))),
    ...mid.filter((u) => u.co != null && u.state === 'line').flatMap((u) => into(u.co).map((e) => ({ ...e, to: u.id, via: true }))),
  ];
  const all = [...mid, ...raws, ...bys.values()];
  const has = new Set(all.map((u) => u.id));
  const seen = new Set();
  const edges = [...d.edges, ...byEdges, ...via].filter((e) => {
    const key = `${e.from}>${e.to}`;
    if (e.state === 'dropped' || e.from === e.to || !has.has(e.from) || !has.has(e.to) || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const rank = new Map();
  for (const id of [...goals, ...edges.map((e) => e.from), ...all.map((u) => u.id)]) if (!rank.has(id)) rank.set(id, rank.size);
  return { nodes: all.sort((a, b) => rank.get(a.id) - rank.get(b.id)), edges };
}
/**
 * 依赖图的布局（纯函数，不碰页面）。nodes 是 [{ id }]（按初始顺序），edges 是 [{ from, to }]。
 * 分层：没人用的（没有以它为 from 的边）在第 0 层，其余 = 1 + 用它的产物里最深的那层，所以每条线都从上面的产物往下连到原料，可以跨几层。
 * 副产物（state by）不参与这个算法，放在出它的那组工厂上面一层（几组出它时按最上面那组），放不下（工厂在第 0 层）就整张往下挪一层。
 * 同层的顺序：从初始顺序起，重心法上下来回扫（自上而下按用它的产物的平均位置排，自下而上按它的原料的平均位置排），
 * 每扫一遍按真实画法数一次交叉和竖线穿过的卡片（graphCrossings），留最少的那个顺序；再逐层试着对调相邻两张卡，少了就留下。
 * 横坐标：从第 0 层起逐层放，目标是已放好的父节点（用它的产物）中心的平均，没有父的接着前一个放；再松弛几轮，每个节点挪向它的父和子中心的平均。
 * 每层都在「顺序不变、相邻中心距 ≥ 卡宽 + 间距」下求离目标最近的位置（加权最小二乘：挤在一起的合成一块，整块放在目标的加权平均处），
 * 所以一排原料在产物下面居中排开，不会一路往右推。纵向：每层卡高 + 连线区 o.link（这一层有原料的产物多、横线放不下时这层的连线区加高）。
 * 返回 pos（和 nodes 一一对应：x 卡片中心、y 卡片顶、level 层号、lane 这个产物的横线在本层的序号，没有原料的是 -1）和总宽高
 */
export function layoutGraph({ nodes, edges }, o = GRAPH) {
  const n = nodes.length;
  if (!n) return { pos: [], width: 2 * o.pad, height: 2 * o.pad };
  const at = new Map(nodes.map((u, k) => [u.id, k]));
  const ups = nodes.map(() => []); // 用它的产物
  const downs = nodes.map(() => []); // 它的原料
  for (const e of edges) {
    const a = at.get(e.from);
    const b = at.get(e.to);
    if (a == null || b == null || a === b) continue;
    ups[a].push(b);
    downs[b].push(a);
  }
  // 分层（生产图无环；保险起见，递归路径上已经在算的不再往下走，那条边不算）
  const by = nodes.map((u) => u.state === 'by');
  const level = Array(n).fill(-1);
  const busy = Array(n).fill(false);
  const lv = (k) => {
    if (level[k] >= 0 || busy[k]) return level[k];
    busy[k] = true;
    let l = 0;
    for (const p of ups[k]) if (!by[p]) l = Math.max(l, lv(p) + 1);
    busy[k] = false;
    return (level[k] = l);
  };
  nodes.forEach((_, k) => lv(k));
  nodes.forEach((_, k) => by[k] && downs[k].length && (level[k] = Math.min(...downs[k].map((c) => level[c])) - 1));
  const lift = -Math.min(0, ...level);
  if (lift) level.forEach((l, k) => (level[k] = l + lift));
  const layer = Array.from({ length: Math.max(...level) + 1 }, () => []);
  nodes.forEach((_, k) => layer[level[k]].push(k));
  const top = [];
  for (let l = 0, y = o.pad; l < layer.length; l++) {
    top.push(y);
    y += o.h + Math.max(o.link, 2 * o.bar + o.lane * (layer[l].filter((k) => downs[k].length).length - 1));
  }
  const height = top.at(-1) + o.h + o.pad;
  const W = o.w + o.gap;
  const x = Array(n).fill(0);
  const avg = (ks) => ks.reduce((s, k) => s + x[k], 0) / ks.length;
  // 一层按给的顺序放：相邻中心距 ≥ W，离目标 t 最近（权重 wt）。z = x − 序号 × W 要单调不减，就是带权的保序回归：从左往右，比前一块的平均小就并进去
  const put = (ks, t, wt) => {
    const blocks = [];
    ks.forEach((_, i) => {
      let b = { s: wt[i] * (t[i] - i * W), w: wt[i], from: i, to: i };
      for (let a = blocks.at(-1); a && a.s / a.w >= b.s / b.w; a = blocks.at(-1)) {
        blocks.pop();
        b = { s: a.s + b.s, w: a.w + b.w, from: a.from, to: b.to };
      }
      blocks.push(b);
    });
    for (const b of blocks) for (let i = b.from; i <= b.to; i++) x[ks[i]] = b.s / b.w + i * W;
  };
  // 放第 l 层：每个节点的目标是 near(k) 里那些中心的平均（一个都没有时用 alone(k, 前一个的目标)）；sort 为真时先按目标重排（重心法，目标一样的保持原顺序）
  const pass = (l, near, alone, sort) => {
    let ks = layer[l];
    const t = new Map();
    const wt = new Map();
    let prev = null;
    for (const k of ks) {
      const ns = near(k);
      t.set(k, ns.length ? avg(ns) : alone(k, prev));
      wt.set(k, Math.max(1, ns.length));
      prev = t.get(k);
    }
    if (sort) ks = layer[l] = [...ks].sort((a, b) => t.get(a) - t.get(b));
    put(ks, ks.map((k) => t.get(k)), ks.map((k) => wt.get(k)));
  };
  const parents = (l) => (k) => ups[k].filter((p) => level[p] < l);
  const kids = (l) => (k) => downs[k].filter((c) => level[c] > l);
  const stay = (k) => x[k];
  const next = (k, prev) => (prev == null ? 0 : prev + W);
  const down = (sort) => layer.forEach((_, l) => pass(l, parents(l), next, sort));
  const up = (sort) => layer.map((_, l) => l).reverse().forEach((l) => pass(l, kids(l), stay, sort));
  const place = () => {
    down(false);
    for (let r = 0; r < o.relax; r++) {
      const ls = layer.map((_, l) => l);
      for (const l of r % 2 ? ls.reverse() : ls) pass(l, (k) => [...ups[k], ...downs[k]], stay, false);
    }
  };
  // 取整（中心距仍 ≥ W），整体挪到左边距；同层有原料的产物按 x 排出横线序号
  const finish = () => {
    const X = Array(n);
    for (const ks of layer) ks.forEach((k, i) => (X[k] = i ? Math.max(Math.round(x[k]), X[ks[i - 1]] + W) : Math.round(x[k])));
    const dx = o.pad + o.w / 2 - Math.min(...X);
    const pos = nodes.map((_, k) => ({ x: X[k] + dx, y: top[level[k]], level: level[k], lane: -1 }));
    for (const ks of layer) ks.filter((k) => downs[k].length).forEach((k, i) => (pos[k].lane = i));
    return { pos, width: Math.max(...X) + dx + o.w / 2 + o.pad, height };
  };
  const cost = () => {
    const c = graphCrossings({ nodes, edges }, finish(), o);
    return c.crossings + c.passes;
  };
  place();
  let best = { cost: cost(), order: layer.map((ks) => [...ks]) };
  for (let i = 0; i < o.sweeps; i++)
    for (const sweep of [down, up]) {
      sweep(true);
      place();
      const c = cost();
      if (c < best.cost) best = { cost: c, order: layer.map((ks) => [...ks]) };
    }
  best.order.forEach((ks, l) => (layer[l] = ks));
  for (let r = 0, better = true; better && r < o.swaps; r++) {
    better = false;
    for (const ks of layer)
      for (let i = 1; i < ks.length; i++) {
        [ks[i - 1], ks[i]] = [ks[i], ks[i - 1]];
        place();
        const c = cost();
        if (c < best.cost) {
          best.cost = c;
          better = true;
        } else [ks[i - 1], ks[i]] = [ks[i], ks[i - 1]];
      }
  }
  place();
  return finish();
}
/**
 * 依赖图连线的走法（纯函数）：每个有原料的产物一组 { to, px, bottom, bar, drops: [{ from, x, top }] }（to、from 是 nodes 的下标）——
 * 从产物底边中点 (px, bottom) 往下到横线 y = bar（底边下 o.bar，同层的产物按 x 依次再错开 o.lane；L.pos 里给了 bar 的照它），横线从最左的落点延到最右的落点（含 px），
 * 再竖直往下到每个原料卡片顶边（top）上的落点 x。一个原料被 k 个产物用时，顶边上均匀分开 k 个落点，按产物的 x 从左到右分给它们；
 * 跨层的线落在均分点上会从中间层的卡片后面穿过时，在顶边上另找一个不被挡住的点（保持左右次序，相邻至少隔 8），找不到就还用均分点；
 * 产物的中点正对着原料卡的顶边时优先落在那里，一根竖线直通、不拐台阶（差几像素也拐一下很难看）；
 * 产物只有这一种原料、两张卡左右有重叠时，产物那头也不必在中点（返回的 px 跟着挪），从重叠里离产物中点最近的地方直通
 */
export function graphRoutes({ nodes, edges }, L, o = GRAPH) {
  const at = new Map(nodes.map((u, k) => [u.id, k]));
  const users = new Map(); // 原料 → 用它的产物
  const groups = new Map(); // 产物 → 它的落点
  const ings = new Map(); // 产物 → 它的原料
  for (const e of edges) {
    const a = at.get(e.from);
    const b = at.get(e.to);
    if (a == null || b == null || a === b) continue;
    (users.get(a) || users.set(a, []).get(a)).push(b);
    (ings.get(b) || ings.set(b, []).get(b)).push(a);
    groups.set(b, []);
  }
  // 竖线能直通的位置：只有一种原料的产物在两张卡（各缩进 8）重叠的那段里取离产物中点最近的点，别的产物就是它的中点；
  // 两张卡左右不重叠就没有（null）：退到重叠段的端点上的话，箭头会跑到产物卡外面、线悬在半空
  const inner = (k) => [L.pos[k].x - o.w / 2 + 8, L.pos[k].x + o.w / 2 - 8];
  const want = (p, a) => {
    const [l, r] = ings.get(p).length === 1 ? [Math.max(inner(p)[0], inner(a)[0]), Math.min(inner(p)[1], inner(a)[1])] : [L.pos[p].x, L.pos[p].x];
    return l <= r ? Math.min(Math.max(L.pos[p].x, l), r) : null;
  };
  const stem = new Map(); // 产物 → 竖线从它哪里出（挪了的才记）
  const bar = (p) => L.pos[p].bar ?? L.pos[p].y + o.h + o.bar + o.lane * Math.max(0, L.pos[p].lane);
  const cheapest = (xs) => xs.reduce((m, t) => (t.cost < m.cost ? t : m));
  for (const [a, ps] of users) {
    const P = L.pos[a];
    const [lo, hi] = [P.x - o.w / 2 + 8, P.x + o.w / 2 - 8];
    const gap = Math.min(8, Math.floor(o.w / (ps.length + 1)));
    ps.sort((p, q) => L.pos[p].x - L.pos[q].x || L.pos[p].level - L.pos[q].level);
    // 每条线的候选落点：产物正下方（直通，倒扣一点）、均分点、顶边两头、半路挡着的卡片两边（离卡片 4）；
    // 落在挡路卡片范围里的罚 1000，其余按离均分点多远罚
    const cands = ps.map((p, i) => {
      const even = Math.round(P.x - o.w / 2 + (o.w * (i + 1)) / (ps.length + 1));
      const walls = L.pos.filter((K, k) => k !== p && k !== a && K.y + o.h > bar(p) && K.y < P.y).map((K) => [K.x - o.w / 2 - 4, K.x + o.w / 2 + 4]);
      const w = want(p, a);
      const under = w != null && w >= lo && w <= hi ? [w] : [];
      return [...under, even, lo, hi, ...walls.flat().filter((x) => x > lo && x < hi)].map((x, k) => ({ x, cost: (k < under.length ? -o.w : Math.abs(x - even)) + (walls.some(([l, r]) => l < x && x < r) ? 1000 : 0) }));
    });
    // 从左到右依次选、相邻至少隔 gap，总罚分最小（动态规划；全用均分点总是选得出来）
    let paths = [{ x: -Infinity, cost: 0, xs: [] }];
    for (const cs of cands)
      paths = cs.flatMap((c) => {
        const ok = paths.filter((t) => c.x >= t.x + gap);
        if (!ok.length) return [];
        const t = cheapest(ok);
        return [{ x: c.x, cost: t.cost + c.cost, xs: [...t.xs, c.x] }];
      });
    const pick = cheapest(paths).xs;
    ps.forEach((p, i) => {
      groups.get(p).push({ from: a, x: pick[i], top: P.y });
      if (ings.get(p).length === 1 && pick[i] === want(p, a)) stem.set(p, pick[i]);
    });
  }
  return [...groups].map(([b, drops]) => ({ to: b, px: stem.get(b) ?? L.pos[b].x, bottom: L.pos[b].y + o.h, bar: bar(b), drops }));
}
/**
 * 依赖图连线的交叉（纯函数）：crossings 是相交的线的对数——不同产物的两条线（产物 → 原料），一条的横段穿过另一条的竖段、或两条竖线叠在一起；
 * passes 是竖线从别的卡片（不是它两头的）后面穿过去的次数
 */
export function graphCrossings(G, L, o = GRAPH) {
  // 每条线：横段 y、x1–x2，产物底下那一小段竖线 (px, y0–y)，落到原料的竖线 (dx, d0–d1)
  const ls = [];
  for (const r of graphRoutes(G, L, o))
    for (const q of r.drops) ls.push({ p: r.to, c: q.from, y: r.bar, x1: Math.min(r.px, q.x), x2: Math.max(r.px, q.x), px: r.px, y0: r.bottom, dx: q.x, d0: Math.min(r.bar, q.top), d1: Math.max(r.bar, q.top) });
  const cross = (a, b) => (a.x1 < b.px && b.px < a.x2 && b.y0 < a.y && a.y < b.y) || (a.x1 < b.dx && b.dx < a.x2 && b.d0 < a.y && a.y < b.d1);
  const stack = (x, lo, hi, b) => (x === b.px && Math.max(lo, b.y0) < Math.min(hi, b.y)) || (x === b.dx && Math.max(lo, b.d0) < Math.min(hi, b.d1));
  let crossings = 0;
  for (let i = 0; i < ls.length; i++)
    for (let j = i + 1; j < ls.length; j++) {
      const a = ls[i];
      const b = ls[j];
      if (a.p !== b.p && (cross(a, b) || cross(b, a) || stack(a.px, a.y0, a.y, b) || stack(a.dx, a.d0, a.d1, b))) crossings++;
    }
  // 产物底下那一小段在连线区里，碰不到卡片；只数落到原料的竖线
  let passes = 0;
  for (const a of ls) L.pos.forEach((P, k) => (passes += k !== a.p && k !== a.c && Math.abs(a.dx - P.x) < o.w / 2 && a.d0 < P.y + o.h && P.y < a.d1));
  return { crossings, passes };
}
/**
 * 依赖图的连线（SVG，铺在卡片下面）：走法见 graphRoutes，都是直角细线；产物底边中点一个朝上的小实心三角（原料往上送进产物），
 * 进外部供应卡片的那段竖线是虚线，副产物的线整条是点线，跨层的竖线找不到空当时从中间层的卡片后面穿过去。横线在产物中心和各落点处切开，
 * 每段都记下连着谁（data-to 是产物，data-from 是这段通往的原料），悬停时只亮连着高亮卡片的
 */
export function graphLinks(G, L, o = GRAPH) {
  const id = (k) => G.nodes[k].id;
  const seg = (to, from, d, cls) => `<path class="ln${cls ? ` ${cls}` : ''}" data-to="${id(to)}" data-from="${from.map(id).join(' ')}" d="${d}"/>`;
  const byKey = new Set(G.edges.filter((e) => e.state === 'by').map((e) => `${e.from}>${e.to}`)); // 副产物、同一组工厂一起出的
  let s = '';
  for (const r of graphRoutes(G, L, o)) {
    const all = r.drops.map((q) => q.from);
    const by = r.drops.every((q) => byKey.has(`${id(q.from)}>${id(r.to)}`)) ? 'by' : '';
    s += `<path class="ar" data-to="${id(r.to)}" data-from="${all.map(id).join(' ')}" d="M${r.px} ${r.bottom + 1}l4 6h-8z"/>`;
    s += seg(r.to, all, `M${r.px} ${r.bottom + 7}V${r.bar}`, by);
    const xs = [...new Set([r.px, ...r.drops.map((q) => q.x)])].sort((a, b) => a - b);
    for (let i = 1; i < xs.length; i++) {
      const [a, b] = [xs[i - 1], xs[i]];
      s += seg(r.to, r.drops.filter((q) => (b <= r.px ? q.x <= a : q.x >= b)).map((q) => q.from), `M${a} ${r.bar}H${b}`, by);
    }
    for (const q of r.drops) s += seg(r.to, [q.from], `M${q.x} ${r.bar}V${q.top}`, by || (G.nodes[q.from].state === 'external' ? 'ext' : ''));
  }
  return s;
}

// 画布缩放：触控板两指捏合、按住 ⌘ / Ctrl 滚滚轮，以指针处为中心；画布右上角「− 100% + 全图」，点百分比回到 100%，
// 「全图」缩到整张图放得下；画布里按 + − 0 也行。30%~150%，关了弹窗再开还是上次的比例。不按键的滚轮照旧滚动、按住拖照旧平移。
// 卡片和连线照旧按原尺寸排，缩放的是外面一层（tree-zoom 按缩放后的大小占位，好让滚动条对得上）
export const ZOOM_STEPS = [0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.1, 1.25, 1.5];
const ZOOM_TOOLS = '<div class="tree-tools" role="group" aria-label="缩放画布"><button type="button" data-tree-zoom="out" aria-label="缩小" title="缩小">−</button><button type="button" data-tree-zoom="reset" class="zoom-pct" title="回到 100%">100%</button><button type="button" data-tree-zoom="in" aria-label="放大" title="放大">+</button><button type="button" data-tree-zoom="fit" title="缩到整张图放得下">全图</button></div>';

/**
 * 画布、卡片、连线、缩放按钮的样式。颜色都是变量，页面在弹窗上按自己的深浅色定义：
 * --xg-paper 画布底、--xg-edge 画布和缩放按钮条的描边、--xg-tools 按钮条底、--xg-tools-ink / --xg-tools-hover / --xg-tools-hover-ink 按钮的字、指上去的底和字、
 * --xg-mark 卡片指上去和外部供应的描边、焦点框、--xg-link / --xg-link-on 连线和高亮的连线、--xg-ink / --xg-ink2 卡片的字和小字、
 * --xg-card / --xg-card-edge 卡片底和描边、--xg-raw 原料卡、--xg-hatch 外部供应的斜纹、--xg-goal / --xg-goal-edge 目标卡的底和描边、
 * --xg-tag 小字前面「目标」「外部供应」「原矿」这些标签、--xg-blocking-ink 排不了的卡的小字；
 * 右边一列（renderSide）：--xg-head 段落小标题、--xg-on 开着的卡的底、--xg-on-ink 「已开启」的字、--xg-on-edge 开着的卡的描边（不给用 --xg-mark）；字体用页面的 --ui、--num。
 * 写成一行行普通字符串：中文用 CSS 转义（「目标　」「外部供应　」），源码里不出现中文字符串（英文词典的清单不收它）
 */
export const EXT_CSS = [
  '.ext-body { display: flex; gap: 12px; align-items: flex-start; min-width: 0; }',
  '.tiers { position: relative; flex: 1 1 auto; min-width: 0; }',
  '.tree-canvas { position: relative; max-height: min(62vh, 640px); overflow: auto; border: 1px solid var(--xg-edge); border-radius: 6px; background: var(--xg-paper); cursor: grab; touch-action: pan-x pan-y; overscroll-behavior-x: contain; user-select: none; -webkit-user-select: none; }',
  '.tree-canvas.is-panning, .tree-canvas.is-panning * { cursor: grabbing !important; }',
  '.tree-zoom { position: relative; margin: 0 auto; }',
  '.tree-stage { position: absolute; left: 0; top: 0; transform-origin: 0 0; }',
  '.tree-tools { position: absolute; top: 8px; right: 20px; z-index: 2; display: flex; gap: 2px; padding: 2px; background: var(--xg-tools); border: 1px solid var(--xg-edge); border-radius: 6px; box-shadow: 0 1px 3px rgba(17, 47, 82, 0.1); }',
  '.tree-tools button { min-width: 26px; height: 24px; margin: 0; padding: 0 6px; border: 0; border-radius: 4px; background: none; color: var(--xg-tools-ink); font: 12px/24px var(--ui); cursor: pointer; }',
  '.tree-tools button:hover { background: var(--xg-tools-hover); color: var(--xg-tools-hover-ink); }',
  '.tree-tools button:focus-visible { outline: 2px solid var(--xg-mark); outline-offset: 0; }',
  '.tree-tools .zoom-pct { min-width: 44px; font-family: var(--num); }',
  '.tree-stage:active { cursor: grabbing; }',
  // 连线铺在卡片下面：整层 0.8 的不透明度（线段在接头处叠着画，分开设透明度会叠出深点）；悬停时连着的线变实色、别的淡到 0.15。
  // 悬停变化不加过渡：点一下整张图重画，过渡会让高亮的卡片和线闪一下
  '.tree-links { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; pointer-events: none; opacity: 0.8; }',
  '.tree-links .ln { fill: none; stroke: var(--xg-link); stroke-width: 1.5; }',
  '.tree-links .ln.ext { stroke-dasharray: 4 3; }',
  '.tree-links .ln.by { stroke-dasharray: 1.5 3; }',
  '.tree-links .ar { fill: var(--xg-link); }',
  '.tiers.has-focus .tree-links { opacity: 1; }',
  '.tiers.has-focus .tree-links .ln { stroke-opacity: 0.15; }',
  '.tiers.has-focus .tree-links .ar { fill-opacity: 0.15; }',
  '.tiers.has-focus .tree-links .ln.on { stroke: var(--xg-link-on); stroke-opacity: 1; }',
  '.tiers.has-focus .tree-links .ar.on { fill: var(--xg-link-on); fill-opacity: 1; }',
  '.tiers.has-focus .xt:not(.near) { opacity: 0.45; }',
  // 一张卡（宽和 GRAPH.w 一致）：左边图标（class gl，页面给的），右边物品名和一行小字，左边一条类别色
  '.xt { --cat: #9aa5b1; position: absolute; left: 0; top: 0; width: 156px; display: grid; grid-template-columns: 30px minmax(0, 1fr); gap: 2px 8px; align-items: center; margin: 0; text-align: left;' +
    ' font: 13px/1.3 var(--ui); color: var(--xg-ink); background: var(--xg-card); border: 1px solid var(--xg-card-edge); border-left: 4px solid var(--cat); border-radius: 4px; padding: 7px 8px; cursor: pointer; }',
  '.xt .gl { grid-row: span 2; width: 28px; height: 28px; }',
  '.xt .nm { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
  '.xt .sub { font-size: 11px; color: var(--xg-ink2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
  '.xt:hover { border-color: var(--xg-mark); }',
  '.xt:focus-visible { outline: 2px solid var(--xg-mark); outline-offset: 1px; }',
  '.xt.is-goal { border-color: var(--xg-goal-edge); background: var(--xg-goal); cursor: inherit; }',
  '.xt.is-ext { background: repeating-linear-gradient(135deg, var(--xg-card) 0 5px, var(--xg-hatch) 5px 10px); border-style: dashed; border-color: var(--xg-mark); border-left-style: solid; }',
  '.xt.is-raw { background: var(--xg-raw); cursor: inherit; }',
  '.xt.is-by { border-style: dotted; border-left-style: solid; cursor: inherit; }',
  '.xt.is-co { border-style: dotted; border-left-style: solid; }',
  '.xt .sub[data-tag]::before { content: attr(data-tag) "\\3000"; color: var(--xg-tag); font-weight: 600; }',
  '.xt.is-blocking { border-color: #c4882b; box-shadow: inset 0 0 0 1px #c4882b; }',
  '.xt.is-blocking .sub { color: var(--xg-blocking-ink); }',
  'html:not(:lang(zh)):not([lang="ja"]) .xt .nm { font-size: 12px; letter-spacing: -0.01em; }',
  // 画布右边一列（renderSide）：每张卡和画布里的卡一样大（28 的图标、名字一行、小字一行「用于 …」），最高和画布一样，再多就自己滚
  '.recipes { flex: none; width: 168px; max-height: min(62vh, 640px); overflow: auto; }',
  '.recipes h3 { margin: 0 0 8px; font: 600 13px/1.2 var(--ui); color: var(--xg-head); }',
  '.recipes .rc-list + h3 { margin-top: 14px; }',
  '.rc-list { display: flex; flex-direction: column; gap: 6px; }',
  '.rc { --cat: #9aa5b1; display: grid; grid-template-columns: 30px minmax(0, 1fr) auto; grid-template-areas: "ico name state" "ico for for"; align-items: center; gap: 2px 8px; width: 100%; margin: 0; padding: 7px 8px;' +
    ' border: 1px solid var(--xg-card-edge); border-left: 4px solid var(--cat); border-radius: 4px; background: var(--xg-card); color: var(--xg-ink); cursor: pointer; text-align: left; font: 13px/1.3 var(--ui); }',
  '.rc:hover { border-color: var(--xg-mark); }',
  '.rc:focus-visible { outline: 2px solid var(--xg-mark); outline-offset: 1px; }',
  '.rc.is-on { border-color: var(--xg-on-edge, var(--xg-mark)); background: var(--xg-on); }',
  '.rc-ico { grid-area: ico; display: flex; }',
  '.rc-ico .gl { width: 28px; height: 28px; }',
  '.rc-name { grid-area: name; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
  '.rc-state { grid-area: state; font-size: 11px; font-weight: 600; color: var(--xg-on-ink); }',
  '.rc-for, .rc .rc-line { grid-area: for; font-size: 11px; color: var(--xg-ink2); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
  // 弹窗窄（宽 ≤ 720，即视口 ≤ 752）时上下排：画布在上，右边那一列挪到下面、一行排几张
  '@media (max-width: 752px) {',
  '  .ext-body { flex-direction: column; align-items: stretch; }',
  '  .recipes { width: auto; max-height: none; overflow: visible; padding-top: 10px; border-top: 1px solid var(--xg-card-edge); }',
  '  .rc-list { flex-direction: row; flex-wrap: wrap; }',
  '  .rc { width: 168px; }',
  '}',
].join('\n');

/**
 * 弹窗画布右边那一列（box，class recipes）：几段，每段一个小标题、一列卡；没卡的段不画，一张卡都没有时整列藏起来。
 * 卡和画布里的卡一样大：左边图标，右边名字和开着时的「已开启」，下面一行小字（uses 给了写「用于 …」，line 给了写那一行）。
 * sections：[{ title, cards: [{ attrs 卡上另加的属性（页面靠它认点的是哪张）, on, tip, type 物品类型（左边的类别色）, icon 图标 HTML, name, uses?: 物品名[], line?: 字 }] }]。
 * 点卡改什么由页面自己在 box 上接 click（button.rc），改完再调这里重画
 */
export function renderSide(box, sections) {
  const list = sections.filter((s) => s.cards.length);
  box.hidden = !list.length;
  box.innerHTML = list.map((s) => `<h3>${esc(s.title)}</h3><div class="rc-list">${s.cards.map(sideCard).join('')}</div>`).join('');
}
function sideCard(c) {
  const body = c.line != null ? `<span class="rc-line">${esc(c.line)}</span>` : `<span class="rc-for">${c.uses?.length ? `用于 ${esc(c.uses.join('、'))}` : ''}</span>`;
  return `<button type="button" class="rc${c.on ? ' is-on' : ''}" style="--cat:${CAT_COLOR[c.type] || '#9aa5b1'}" ${c.attrs || ''} aria-pressed="${c.on}" title="${esc(c.tip)}"><span class="rc-ico">${c.icon}</span><span class="rc-name">${esc(c.name)}</span><span class="rc-state">${c.on ? '已开启' : ''}</span>${body}</button>`;
}

/** 样式插进页面最前面（页面自己的样式在后面，同样的选择器照页面的） */
function addCss() {
  if (document.getElementById('ext-graph-css')) return;
  const el = document.createElement('style');
  el.id = 'ext-graph-css';
  el.textContent = EXT_CSS;
  document.head.prepend(el);
}

/**
 * 外部供应弹窗的画布。box 是放画布的容器（class tiers），foot 是底部那行说明，title 是标题；adapter：
 *   fmt(n) 写数，icon(u) 卡片左边的图标（元素带 class gl），onPick(u) 点了一张能点的卡（中间产物：设成 / 取消外部供应，改完页面调 render 重画），
 *   settle() 画完、量卡片之前调一下（计算器英文模式马上翻完；可以不给）。
 * 返回 { reset(html) 刚打开、数据还没来时先显示的, render(d) 画 / 重画, focus(id) 高亮一种物品（null 恢复）, graph() 现在画着的图 }
 */
// wheelIn(e)：滚轮不按 Ctrl 时要不要缩放、缩放几倍（新版计算器：鼠标在图上才缩放，出了图照常滚）；不给就都照常滚
export function createExtGraph({ box, foot, title, fmt, icon, onPick, settle, wheelIn = () => 0 }) {
  addCss();
  let G = null; // 现在画着的依赖图（extGraph）
  let focusId = null; // 悬停或聚焦着的物品（重画以后接着亮）
  let anchor = null; // 刚点的节点在画布上的位置（重画后让它留在原处）
  let zoom = 1;

  function reset(html) {
    focusId = null;
    anchor = null;
    box.innerHTML = html;
    foot.textContent = '';
  }

  function render(d) {
    title.textContent = `外部供应：${d.title}`;
    const goalIds = new Set(d.goals.map((g) => g.id));
    G = extGraph(d);
    const names = new Map(G.nodes.map((u) => [u.id, u.name]));
    const usesOf = (id) => G.edges.filter((e) => e.from === id && e.state !== 'by').map((e) => names.get(e.to));
    const byOf = (id) => G.edges.filter((e) => e.from === id && e.state === 'by').map((e) => `${names.get(e.to)} ${fmt(e.rate)}/分`);
    // 一张卡：左边图标，右边物品名和一行小字（目标：出多少、几台；产线里的：多少、几台；外部供应：多少；排不了：需要什么设备；
    // 原料：原矿、黑雾掉落或由外部供给多少；副产物：多少），量都是总量。原料、副产物点了不变
    const card = (u) => {
      const isGoal = goalIds.has(u.id);
      const blocking = d.blocking.includes(u.name);
      const fixed = isGoal || u.state === 'raw' || u.state === 'by';
      const co = u.state === 'line' && u.co != null; // 和另一种物品同一组工厂出、也供产线（石墨烯、氢都选了石墨烯（高效））
      // 小字前面的标签（原矿、副产、目标、外部供应）：写在 data-tag 上由样式表画，外语页面照词典翻这个属性
      const tag = u.state === 'raw' ? rawTag(u) : u.state === 'by' || co ? '副产' : isGoal ? '目标' : u.state === 'external' ? '外部供应' : '';
      const cls = ['xt', isGoal && 'is-goal', u.state === 'external' && 'is-ext', u.state === 'raw' && 'is-raw', u.state === 'by' && 'is-by', co && 'is-co', blocking && 'is-blocking'].filter(Boolean).join(' ');
      const n = u.levels ? `${u.count} 叠×${u.levels} 层` : `${u.count} 台`;
      // 目标没有工厂（计算器里直接开采的原料当目标）：只写出多少
      const sub = isGoal ? (u.factory ? `出 ${fmt(u.out)}/分，${n}` : `出 ${fmt(u.out)}/分`) : blocking ? `需要${u.factory}` : u.state === 'line' && !co ? `${fmt(u.rate)}/分，${n}` : `${fmt(u.rate)}/分`;
      const uses = usesOf(u.id);
      const by = byOf(u.id);
      const left = (d.surplus || []).find((x) => x.id === u.id);
      const usesTxt = (uses.length ? `，用于 ${uses.join('、')}` : '') + (by.length ? `，副产 ${by.join('、')}` : '') + (left ? `，其中 ${fmt(left.rate)}/分用不完、跟着这条带送出` : '');
      const tip = isGoal
        ? u.factory
          ? `${u.name}：最终目标，${u.factory} ${n}${usesTxt}`
          : `${u.name}：最终目标${usesTxt}`
        : blocking
          ? `${u.name}：需要${u.factory}，目前排不了，请设为外部供应${usesTxt}`
          : u.state === 'external'
            ? `${u.name}：外部供应 ${fmt(u.rate)}/分${usesTxt}。点击改回在产线里生产`
            : u.state === 'raw'
              ? `${u.name}：${tag} ${fmt(u.rate)}/分${usesTxt}`
              : u.state === 'by'
                ? `${u.name}：${G.edges.filter((e) => e.to === u.id).map((e) => names.get(e.from)).join('、')}那组工厂的副产物 ${fmt(u.rate)}/分，单独一条带送出产线`
                : co
                  ? `${u.name}：和${names.get(u.co)}同一组工厂出（${u.factory} ${n}）${fmt(u.rate)}/分${usesTxt}。点击设为外部供应`
                  : `${u.name}：${u.factory} ${n}，${fmt(u.rate)}/分${usesTxt}。点击设为外部供应`;
      return `<button type="button" class="${cls}" style="--cat:${CAT_COLOR[u.type] || '#9aa5b1'}" data-id="${u.id}" data-name="${esc(u.name)}" title="${esc(tip)}" aria-pressed="${u.state === 'external'}"${fixed ? ' aria-disabled="true"' : ''}>${icon(u)}<span class="nm">${esc(u.name)}</span><span class="sub"${tag ? ` data-tag="${tag}"` : ''}>${esc(sub)}</span></button>`;
    };
    const old = box.querySelector('.tree-canvas');
    const view = old && { left: old.scrollLeft, top: old.scrollTop };
    // 点一张卡会重画整张图：键盘焦点在哪种物品上，重画后放回去
    const was = box.contains(document.activeElement) ? document.activeElement.closest('.xt[data-id]')?.dataset.id : null;
    const keep = focusId;
    box.innerHTML = `<div class="tree-canvas"><div class="tree-zoom"><div class="tree-stage"><svg class="tree-links" aria-hidden="true"></svg>${G.nodes.map(card).join('')}</div></div></div>${ZOOM_TOOLS}`;
    const raws = d.raws.map((r) => `${esc(r.name)} ${fmt(r.rate)}/分`).join('、');
    const ext = d.units.filter((u) => u.state === 'external').map((u) => u.name); // 设了外部供应、可现在没人用的不算
    foot.innerHTML = d.blocking.length
      ? `<span class="warn">${esc(d.blocking.join('、'))} 需要原油精炼厂等，产线排不了。${
          d.suggested.length ? `建议把 ${esc(d.suggested.join('、'))} 设为外部供应，点「按建议设置」即可。` : '请把它们设为外部供应。'
        }</span>`
      : `由外部供给：${ext.length ? `${esc(ext.join('、'))}（外部供应），` : ''}${raws || '无'}。`;
    if (d.byproducts?.length) foot.innerHTML += ` 副产：${d.byproducts.map((b) => `${esc(b.name)} ${fmt(b.rate)}/分（${esc(b.of)}）单独一条带送出`).join('、')}。`;
    if (d.surplus?.length) foot.innerHTML += ` 用不完：${d.surplus.map((x) => `${esc(x.name)} ${fmt(x.rate)}/分`).join('、')}，跟着那条带送出。`;
    foot.dataset.base = foot.innerHTML;
    settle?.();
    // 卡高按实际量（字体不同会差一两像素）；弹窗没打开时量不到，按默认的算（打开时会重画）
    const cv = box.firstElementChild;
    const wrap = cv.firstElementChild;
    const stage = wrap.firstElementChild;
    const els = [...stage.querySelectorAll('.xt')];
    const o = { ...GRAPH, h: Math.max(0, ...els.map((el) => el.offsetHeight)) || GRAPH.h };
    const L = layoutGraph(G, o);
    // 布局按产物在上算的，这里上下翻过来：最终产物在最下面
    els.forEach((el, k) => {
      el.style.left = `${L.pos[k].x - o.w / 2}px`;
      el.style.top = `${L.height - L.pos[k].y - o.h}px`;
    });
    stage.style.width = `${L.width}px`;
    stage.style.height = `${L.height}px`;
    stage.firstElementChild.innerHTML = `<g transform="matrix(1 0 0 -1 0 ${L.height})">${graphLinks(G, L, o)}</g>`;
    // 画布高度按 100% 时的图定（最高 min(62vh, 640px)），缩放时不跟着变
    cv.style.height = `${L.height + cv.offsetHeight - cv.clientHeight}px`;
    sizeZoom(cv);
    // 滚动：点了哪张卡就让它留在屏幕原处（图变了，别的卡会挪），别的原因重画就保持原来的滚动，刚打开时把第一个目标（最下面）放到中间
    const at = anchor;
    anchor = null;
    const hit = at && stage.querySelector(`.xt[data-id="${at.id}"]`);
    if (hit) {
      cv.scrollLeft = wrap.offsetLeft + hit.offsetLeft * zoom - at.x;
      cv.scrollTop = wrap.offsetTop + hit.offsetTop * zoom - at.y;
    } else if (view) {
      cv.scrollLeft = view.left;
      cv.scrollTop = view.top;
    } else {
      cv.scrollLeft = wrap.offsetLeft + (L.pos[0]?.x ?? 0) * zoom - cv.clientWidth / 2;
      cv.scrollTop = cv.scrollHeight;
    }
    if (was) stage.querySelector(`.xt[data-id="${was}"]`)?.focus({ preventScroll: true });
    focus(keep);
  }

  // 悬停或聚焦一张卡：它和直接相连的卡（用它的产物、它的原料）亮着、别的淡下去，连着它的线变实色（画到最上面）、别的线淡下去，
  // 底部列出它供给谁、由谁供给；图里已经没有它（重画后）就恢复
  function focus(id) {
    if (!G) return;
    const cards = [...box.querySelectorAll('.xt[data-id]')];
    if (!cards.some((el) => Number(el.dataset.id) === id)) id = null;
    focusId = id;
    box.classList.toggle('has-focus', id != null);
    const live = G.edges;
    const near = new Set(id == null ? [] : [id, ...live.filter((e) => e.from === id).map((e) => e.to), ...live.filter((e) => e.to === id).map((e) => e.from)]);
    cards.forEach((el) => el.classList.toggle('near', near.has(Number(el.dataset.id))));
    const svg = box.querySelector('.tree-links');
    svg?.querySelectorAll('[data-to]').forEach((p) => p.classList.toggle('on', id != null && (Number(p.dataset.to) === id || p.dataset.from.split(' ').some((f) => Number(f) === id))));
    if (id != null) svg?.firstElementChild?.append(...svg.querySelectorAll('.on')); // 挪到最上面，留在上下翻转的那一组里
    if (id == null) {
      foot.innerHTML = foot.dataset.base || '';
      return;
    }
    const names = new Map(G.nodes.map((u) => [u.id, u.name]));
    const down = live.filter((e) => e.from === id).map((e) => (e.via ? `${esc(names.get(e.to))}（同一组）` : `${esc(names.get(e.to))}${e.state === 'by' ? '（副产）' : ''} ${fmt(e.rate)}/分`));
    const up = live.filter((e) => e.to === id && e.state !== 'by').map((e) => esc(names.get(e.from)));
    const with_ = live.filter((e) => e.to === id && e.state === 'by').map((e) => esc(names.get(e.from))); // 出它的那组工厂（副产物、同组一起出的）
    const node = G.nodes.find((u) => u.id === id);
    foot.innerHTML =
      node?.state === 'by'
        ? `<b>${esc(node.name)}</b>：${with_.join('、')}那组工厂的副产物 ${fmt(node.rate)}/分，单独一条带送出产线`
        : `<b>${esc(names.get(id))}</b>${down.length ? ` → ${down.join('、')}` : ''}${with_.length ? `；和${with_.join('、')}同一组工厂出` : ''}${up.length ? `；原料来自 ${up.join('、')}` : node?.state === 'raw' ? `；${rawTag(node)}` : ''}`;
  }
  // 卡片之间的空处不算离开（不然鼠标移动时一闪一闪），移出整个画布才恢复
  for (const ev of ['mouseover', 'focusin'])
    box.addEventListener(ev, (e) => {
      const b = e.target.closest('.xt[data-id]');
      if (b && Number(b.dataset.id) !== focusId) focus(Number(b.dataset.id));
    });
  box.addEventListener('mouseleave', () => focus(null));

  // 拖动画布：鼠标左键按住拖着看，移过 4 像素才算拖，松手时的那次 click 不算点；触摸、触控板滑动交给浏览器自己滚
  let pan = null;
  let panClick = false;
  box.addEventListener('pointerdown', (e) => {
    const cv = e.target.closest('.tree-canvas');
    if (e.pointerType !== 'mouse' || e.button !== 0 || !cv) return;
    // 图比画布窄时两边的空白处也能拖；点在滚动条上的不管
    const r = cv.getBoundingClientRect();
    if (!e.target.closest('.tree-stage') && (e.clientX - r.left - cv.clientLeft >= cv.clientWidth || e.clientY - r.top - cv.clientTop >= cv.clientHeight)) return;
    panClick = false;
    pan = { cv, id: e.pointerId, x: e.clientX, y: e.clientY, left: cv.scrollLeft, top: cv.scrollTop, moved: false };
  });
  box.addEventListener('pointermove', (e) => {
    if (!pan || e.pointerId !== pan.id) return;
    if (!(e.buttons & 1)) return endPan(e); // 在别处松的手
    const dx = e.clientX - pan.x;
    const dy = e.clientY - pan.y;
    if (!pan.moved) {
      if (Math.hypot(dx, dy) <= 4) return;
      pan.moved = true;
      pan.cv.setPointerCapture(e.pointerId);
      pan.cv.classList.add('is-panning');
    }
    pan.cv.scrollLeft = pan.left - dx;
    pan.cv.scrollTop = pan.top - dy;
  });
  function endPan(e) {
    if (!pan || e.pointerId !== pan.id) return;
    if (pan.moved) {
      pan.cv.classList.remove('is-panning');
      panClick = true;
      setTimeout(() => (panClick = false)); // 松手后紧跟着的 click 在这之前派发
    }
    pan = null;
  }
  box.addEventListener('pointerup', endPan);
  box.addEventListener('pointercancel', endPan);
  box.addEventListener('dragstart', (e) => e.preventDefault()); // 图标图片不要被拖走
  // 记下被点的卡在画布可视区里的位置，重画后让它留在原处
  function anchorOf(b) {
    const cv = b.closest('.tree-canvas');
    const wrap = cv.firstElementChild;
    return { id: b.dataset.id, x: wrap.offsetLeft + b.offsetLeft * zoom - cv.scrollLeft, y: wrap.offsetTop + b.offsetTop * zoom - cv.scrollTop };
  }

  /** 按 zoom 设缩放：外层占缩放后的大小，里面的图整个缩放 */
  function sizeZoom(cv) {
    const wrap = cv.firstElementChild;
    const stage = wrap.firstElementChild;
    wrap.style.width = `${parseFloat(stage.style.width) * zoom}px`;
    wrap.style.height = `${parseFloat(stage.style.height) * zoom}px`;
    stage.style.transform = zoom === 1 ? '' : `scale(${zoom})`;
    const pct = cv.parentElement.querySelector('.zoom-pct');
    if (pct) pct.textContent = `${Math.round(zoom * 100)}%`;
  }
  /** 缩放到 z，画布可视区里 (fx, fy) 这一点下面的图不动（不给就是可视区中心） */
  function zoomTo(z, fx, fy) {
    const cv = box.querySelector('.tree-canvas');
    if (!cv) return;
    const wrap = cv.firstElementChild;
    z = Math.min(ZOOM_STEPS.at(-1), Math.max(ZOOM_STEPS[0], z));
    fx ??= cv.clientWidth / 2;
    fy ??= cv.clientHeight / 2;
    const x = (cv.scrollLeft + fx - wrap.offsetLeft) / zoom;
    const y = (cv.scrollTop + fy - wrap.offsetTop) / zoom;
    zoom = z;
    sizeZoom(cv);
    cv.scrollLeft = wrap.offsetLeft + x * z - fx;
    cv.scrollTop = wrap.offsetTop + y * z - fy;
  }
  /** 按档位往大（dir 1）或往小（−1）走一档 */
  const stepZoom = (dir, fx, fy) => zoomTo(dir > 0 ? ZOOM_STEPS.find((z) => z > zoom + 1e-6) ?? ZOOM_STEPS.at(-1) : ZOOM_STEPS.findLast((z) => z < zoom - 1e-6) ?? ZOOM_STEPS[0], fx, fy);
  box.addEventListener('click', (e) => {
    const b = e.target.closest('[data-tree-zoom]');
    if (!b) return;
    const how = b.dataset.treeZoom;
    if (how === 'in' || how === 'out') return stepZoom(how === 'in' ? 1 : -1);
    if (how === 'reset') return zoomTo(1);
    const cv = box.querySelector('.tree-canvas');
    const stage = cv.firstElementChild.firstElementChild;
    zoomTo(Math.min(1, cv.clientWidth / parseFloat(stage.style.width), cv.clientHeight / parseFloat(stage.style.height)));
    cv.scrollLeft = 0;
    cv.scrollTop = cv.scrollHeight;
  });
  // 指针在画布可视区里的位置
  const canvasPoint = (cv, e) => {
    const r = cv.getBoundingClientRect();
    return [e.clientX - r.left - cv.clientLeft, e.clientY - r.top - cv.clientTop];
  };
  let pinch = null; // Safari 的触控板捏合（gesture 事件）：开始时的缩放
  box.addEventListener(
    'wheel',
    (e) => {
      const cv = e.target.closest('.tree-canvas');
      if (!cv || pinch != null) return;
      const by = e.ctrlKey || e.metaKey ? 0 : wheelIn(e);
      if (!by && !(e.ctrlKey || e.metaKey)) return;
      e.preventDefault(); // 不让浏览器整页缩放
      const [fx, fy] = canvasPoint(cv, e);
      if (by) return zoomTo(zoom * by, fx, fy);
      // 鼠标滚轮一格（deltaY 几十上百）走一档，触控板捏合（每次几个像素）连续缩放
      if (e.deltaMode || Math.abs(e.deltaY) >= 50) stepZoom(-Math.sign(e.deltaY), fx, fy);
      else zoomTo(zoom * Math.exp(-e.deltaY * 0.01), fx, fy);
    },
    { passive: false },
  );
  box.addEventListener('gesturestart', (e) => {
    if (!e.target.closest?.('.tree-canvas')) return;
    e.preventDefault();
    pinch = zoom;
  });
  box.addEventListener('gesturechange', (e) => {
    if (pinch == null) return;
    e.preventDefault();
    const cv = box.querySelector('.tree-canvas');
    zoomTo(pinch * e.scale, ...canvasPoint(cv, e));
  });
  box.addEventListener('gestureend', () => (pinch = null));
  box.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || !e.target.closest('.tree-canvas, .tree-tools')) return;
    if (e.key === '+' || e.key === '=') stepZoom(1);
    else if (e.key === '-' || e.key === '_') stepZoom(-1);
    else if (e.key === '0') zoomTo(1);
    else return;
    e.preventDefault();
  });
  // 点一张能点的卡：记下它在画布上的位置，交给页面改设置（页面改完调 render 重画）
  box.addEventListener('click', (e) => {
    if (panClick) return;
    const b = e.target.closest('.xt');
    if (!b || b.getAttribute('aria-disabled') === 'true') return;
    const u = G?.nodes.find((x) => String(x.id) === b.dataset.id);
    anchor = anchorOf(b);
    onPick({ ...u, name: b.dataset.name });
  });

  return { reset, render, focus, graph: () => G };
}
