// 布局数据模型：route()（plan/route.js）排出来、后处理（plan/finish-one.js 的 finishOne / finishTail）接着改、出蓝图（emit/blueprint.js）
// 和度量（metrics/）读的那个布局对象 L。这里只放对它的只读查询，规划器、出蓝图、度量都从这里拿，互相不依赖。
// 字段：rows、segments（取放段）、legs（高架和出入口）、chains（每种物品一条带：parts 依次是段、高架、研究站夹带）、
// sorterList、ports、stations、power …… 各字段谁写谁读见 docs/rust-port.md「布局对象」。

const LATIN = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const SMALL = 'abcdefghijkmnpqrstuvwxyz'; // 不用 l、o，和数字 1、0 分不清

/** 从 0 开始，Z 后接 AA、AB。 */
export function groupLetter(i, alphabet = LATIN) {
  let label = '';
  do {
    label = alphabet[i % alphabet.length] + label;
    i = Math.floor(i / alphabet.length) - 1;
  } while (i >= 0);
  return label;
}

/** 图纸上的熔炉单排小写。补号时给还没画到的组留好引擎的字母。 */
export function factoryLetters(letters) {
  const reserved = new Set(letters?.values()), used = new Set();
  let latin = 0, small = 0;
  return (kind, product) => {
    const assigned = letters?.get(product);
    if (assigned && !used.has(assigned)) {
      used.add(assigned);
      return assigned;
    }
    let label;
    do {
      label = kind === 'smelter' ? groupLetter(small++, SMALL) : groupLetter(latin++);
    } while (reserved.has(label));
    return label;
  };
}

const range = (from, to) => {
  const out = [];
  const step = from <= to ? 1 : -1;
  for (let x = from; step > 0 ? x <= to : x >= to; x += step) out.push(x);
  return out;
};

/** 生产图的组上记的：研究站顶上少放几座（plan/exact.js），只有出图、数台数时看。规划照旧当整叠算，所以用 Symbol，不让 Rust 引擎看见：它遇到不认识的字段整份不跑 */
export const TRIM = Symbol.for('dsphc 顶上少放几座'); // 要 Symbol.for：新版网站首页和排图分两包打，各有一份这个模块，写的一头和读的一头得认同一个
export const ASKED = Symbol.for('dsphc 照配方要几成'); // 生产图的物品上记的 [[工厂组, 几成], …]：几家抢的料按多拿的量分带（plan/supply.js），写给人看的数乘回去（plainRate、askedRate）
/** 一种物品照配方每分钟一共走多少：f 是生产图的物品，f.rate 是多分带以后的 */
export function plainRate(f) {
  if (!f[ASKED]) return f.rate;
  const of = new Map(f[ASKED]);
  return f.consumers.reduce((n, c) => n + c.rate * (of.get(c.to) ?? 1), 0);
}
/** 这一截（L.legs 的第几个）每分钟走多少。原料多分了带的，按各家照配方要的几成折。 */
export function askedRate(L, graph, leg, rates = labRates(L, graph)) {
  if (rates.has(leg)) return rates.get(leg);
  const { itemId, rate } = L.legs[leg], part = graph.items?.get(itemId)?.[ASKED];
  if (!part || L.legs[leg].kind !== 'in') return rate;
  const of = new Map(part), chain = L.chains.find((c) => c.parts.some((x) => x.leg === leg));
  let less = 0;
  for (const x of chain?.parts ?? []) for (const t of (x.seg == null ? null : L.segments[x.seg].taps) ?? []) {
    const p = L.pos.get(t.bid);
    if (t.io === 'in') less += t.rate * (p.n ?? 1) * (1 - (of.get(p.g.id) ?? 1)); // 一个取料口是一整块，rate 是每台的量
  }
  return rate - less;
}

/** 同出图的放置顺序。块里前 cut 叠各少一座，按实放座数折成几叠的用料。 */
function labStacks(L, graph) {
  const left = new Map(), stacks = new Map();
  if (graph.groups && !graph.groups.some((g) => g[TRIM])) return stacks;
  for (const row of L.rows) for (const bid of row) {
    const { g, n } = L.pos.get(bid);
    const cut = graph.byId?.get(g.id)?.[TRIM];
    if (!cut || cut === g.count) continue;
    const rest = left.get(g.id) ?? cut;
    const removed = Math.min(n, rest);
    stacks.set(bid, { cut: removed, n: (n * g.levels - removed) * g.count / (g.count * g.levels - cut) });
    left.set(g.id, Math.max(0, rest - n));
  }
  return stacks;
}

const takeRate = (t, p, stacks, of) => t.rate * (stacks.get(t.bid)?.n ?? p.n ?? 1) * (of.get(p.g.id) ?? 1);

/** 标签只能写整数。先扣掉出口超出实放产能的量，再把差额分给有余量的口，小数部分大的先补。 */
export function roundPorts(ports, total) {
  let left = Math.round(total + 1e-8);
  for (const p of ports) {
    p.count = Math.min(Math.floor(p.rate + 1e-8), p.cap ?? Infinity);
    left -= p.count;
  }
  for (const p of ports.slice().sort((a, b) => (b.rate - b.count) - (a.rate - a.count))) {
    if (!left) break;
    const add = Math.min(left, p.cap == null ? 1 : p.cap - p.count);
    p.count += add;
    left -= add;
  }
}

/** 只重分接到不等高研究站的带口。原料照备料量，成品扣掉同带取走的量，规划用的整叠流量不动。 */
export function labRates(L, graph) {
  const rates = new Map();
  if (!graph.byId || !L.rows) return rates;
  const stacks = labStacks(L, graph), byItem = new Map();
  if (!stacks.size) return rates;
  for (const { itemId, parts } of L.chains) {
    const leg = parts.find((x) => L.legs[x.leg]?.kind === 'in' || L.legs[x.leg]?.kind === 'out')?.leg;
    if (leg == null) continue;
    const { kind, rate } = L.legs[leg], of = new Map(graph.items?.get(itemId)?.[ASKED]);
    let made = 0, need = 0, changed = false;
    for (const { seg, gap } of parts) {
      if (seg != null) for (const t of L.segments[seg].taps) {
        const p = L.pos.get(t.bid), stack = stacks.get(t.bid);
        if (stack) changed = true;
        if (t.io === 'in') need += takeRate(t, p, stacks, of);
        else made += t.rate * (p.n - (stack ? stack.cut / p.g.levels : 0));
      }
      // 夹带只接同一块里的某一两叠。
      if (gap != null) for (const t of L.labGaps[gap].taps) {
        const { g } = L.pos.get(t.bid), stack = stacks.get(t.bid);
        if (stack) changed = true;
        made += g.perFactory * (t.building < stack?.cut ? 1 - 1 / g.levels : 1);
      }
    }
    if (!byItem.has(itemId)) byItem.set(itemId, []);
    const cap = Math.max(0, Math.floor(made - need + 1e-8));
    byItem.get(itemId).push(kind === 'in' ? { leg, changed, rate: need } : { leg, changed, rate, cap });
  }
  for (const ports of byItem.values()) {
    if (ports.length < 2 || !ports.some((p) => p.changed)) continue;
    roundPorts(ports, ports.reduce((n, p) => n + p.rate, 0));
    for (const p of ports) rates.set(p.leg, p.count);
  }
  return rates;
}

/** 依出图顺序记每台喷涂机每分钟喷几件。叠带会换给剂带，但不会换被喷的料和下游工厂。 */
export function sprayedItems({ graph, layout: L }) {
  if (!L.coaters?.length) return;
  const stacks = labStacks(L, graph);
  return L.coaters.map(({ chain }) => {
    const { itemId, parts } = L.chains[chain];
    const of = new Map(graph.items?.get(itemId)?.[ASKED]);
    let rate = 0;
    for (const { seg, leg } of parts) {
      // 不喷的工厂在上游取走，经过喷涂机又外送的也要喷。
      if (L.legs[leg]?.kind === 'out') rate += L.legs[leg].rate;
      if (seg != null) for (const t of L.segments[seg].taps) {
        const p = L.pos.get(t.bid);
        if (t.io === 'in' && p.g.sprayMode) rate += takeRate(t, p, stacks, of);
      }
    }
    return rate;
  });
}

/**
 * 一种物品的整条带子，按流向列出每一格 [x, y, z]。劈开的段里死胡同那一半单独成链。
 * @returns {{main: number[][], extra: number[][][], inPort: boolean, outPort: boolean}}
 */
export function chainTiles(layout, chain) {
  const main = [];
  const extra = [];
  let inPort = false;
  let outPort = false;
  let inStation = null; // 原料从物流站的哪个口出来：{k, slot}
  let outStation = null; // 成品进物流站的哪个口
  for (const part of chain.parts) {
    if (part.gap != null) {
      // 研究站夹带（plan/layout/belts.js 的 labGaps）：两台研究站中间那一列，从带头往北到带尾（原地升起那格）
      const g = layout.labGaps[part.gap];
      for (let y = g.y0; y <= g.y1; y++) main.push([g.x, y, 0]);
      continue;
    }
    if (part.leg != null) {
      const l = layout.legs[part.leg];
      if (l.kind === 'in') {
        inPort = true;
        // 物流站：先是站口那两节短带（从站往外），再到走廊里的出入口格
        if (l.stub) {
          main.push(...l.stub);
          inStation = l.station;
        }
        if (l.pre) main.push(...l.pre); // 边缘入口往外接出去的几节（给喷涂机腾地方，见 plan/addons.js）
        if (!l.direct && l.seam == null) main.push([l.edge, l.py, 0]); // 通到线边的口停在高处，没有落地那一节（plan/layout/ports.js）
        main.push(...l.cells);
      } else if (l.kind === 'out') {
        outPort = true;
        main.push(...l.cells);
        if (!l.direct && l.seam == null) main.push([l.edge, l.py, 0]);
        if (l.post) main.push(...l.post); // 出口往外多接的一节（边上被别的带压着时，plan/deliver.js 的 extendPorts）
        if (l.stub) {
          main.push(...l.stub.slice().reverse());
          outStation = l.station;
        }
      } else {
        main.push(...l.cells);
      }
      continue;
    }
    const s = layout.segments[part.seg];
    if (s.split == null) {
      const xs = s.dir > 0 ? range(s.a, s.b) : range(s.b, s.a);
      main.push(...xs.map((x) => [x, s.y, 0]));
    } else {
      const left = s.split > s.a ? range(s.split - 1, s.a).map((x) => [x, s.y, 0]) : [];
      const right = range(s.split, s.b).map((x) => [x, s.y, 0]);
      if (s.cont === 'L') {
        main.push(...left);
        if (right.length) extra.push(right);
      } else if (s.cont === 'R') {
        main.push(...right);
        if (left.length) extra.push(left);
      } else {
        if (left.length) extra.push(left);
        if (right.length) extra.push(right);
      }
    }
  }
  return { main, extra, inPort, outPort, inStation, outStation };
}
