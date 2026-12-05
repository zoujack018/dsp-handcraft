// 拆带凑整台数：中间产物超过一条产物带的运力时，layout/belts.js 的 splitFlow 把它拆成 k 条带，每条带上自己的生产者要供得上自己的消费者。
// 台数是整的，有些产量下怎么分都凑不齐（每张候选都带「带上供给顺序不足」的硬罚，整条线必然不可行）。
// 规划之前先看一遍：哪种物品整台凑不齐，就给生产它的那一组多放 1~2 台（需求、流量都不变），凑得齐为止。
import { buildGraph } from './graph.js';
import { productCapOf } from './route.js';
import { TOL } from './layout/shared.js';

/** 枚举的节点上限：超了返回 null（不知道），预告里也要调，宁可放弃也不能慢 */
const NODE_CAP = 3e5;
/** 带数超过这么多不枚举（返回 null）：递归一条带一层，带数上百时会把调用栈用光；这么大的流量网页也不排有带的 */
const MAX_BELTS = 8;
/** 整条线最多加几次台数（每次之后从头重看），防死循环 */
const MAX_PASSES = 64;
const OVER = Symbol('splittable node cap'); // 枚举超限时抛出、在 splittable 里接住

/**
 * 整台能不能分成正好 k 条带：生产 P 台、每台 per，一条带最多 cap；消费者 types = [{ n 台, d 每台需求 }]。
 * 把各组消费者的台数分进 k 条带，每条带配整数台生产者（合计不超过 P，每条带不超过 ⌊cap ÷ per⌋ 台），每条带的生产够它的消费。
 * 前 k − 1 条带各挑一组消费者、最后一条拿剩下的，求各条带最少生产台数之和的最小值。返回 true / false / null（没枚举完，或者带数超过 MAX_BELTS）
 */
export function splittable(P, per, types, k, cap) {
  if (k > MAX_BELTS) return null;
  const maxP = Math.floor((cap + TOL) / per);
  if (k * maxP < P) return false;
  const need = (cnt) => cnt.reduce((a, c, i) => a + c * types[i].d, 0);
  const prodFor = (v) => Math.max(0, Math.ceil((v - TOL) / per));
  let nodes = 0;
  const rec = (j, rem, used) => {
    if (++nodes > NODE_CAP) throw OVER;
    if (j === k - 1) {
      const p = prodFor(need(rem));
      return p <= maxP ? used + p : Infinity;
    }
    let best = Infinity;
    const cnt = new Array(types.length).fill(0);
    const walk = (t, v) => {
      if (++nodes > NODE_CAP) throw OVER; // 挑消费者的每一步也算节点：剪掉的分支不进 rec，只数 rec 会数不着
      if (best <= P) return;
      if (t === types.length) {
        const p = prodFor(v);
        if (p > maxP || used + p > P) return;
        const left = rem.map((x, i) => x - cnt[i]);
        // 剪枝（只省时间、不改结果）：剩下的消费合计至少要这么多台生产者，也要放得进剩下几条带
        const w = need(left);
        if (used + p + prodFor(w) > P || w > (k - 1 - j) * maxP * per + TOL) return;
        const r = rec(j + 1, left, used + p);
        if (r < best) best = r;
        return;
      }
      for (let c = 0; c <= rem[t]; c++) {
        if (v + c * types[t].d > maxP * per + TOL) break;
        cnt[t] = c;
        walk(t + 1, v + c * types[t].d);
        if (best <= P) return;
      }
      cnt[t] = 0;
    };
    walk(0, 0);
    return best;
  };
  try {
    return rec(0, types.map((t) => t.n), 0) <= P;
  } catch (e) {
    if (e === OVER) return null;
    throw e;
  }
}

/**
 * 生产图里要拆带的物品（判法同 layout/belts.js 走 splitFlow 的条件）：不是原料、不是夹带的侧出产物、流量超过 cap，
 * 有产线里的消费者（只往外送的出口量可以随便分）。生产者是研究站叠、箱子供货的仓，或者消费者里有生产者自己的，不管。
 * 返回 [{ f, g, types }]，按 calc.units 的先后（同一组按 graph.items 的先后）
 */
function splitItems(calc, graph, cap) {
  const res = [];
  const unitOf = new Map(calc.units.map((u) => [u.id, u]));
  const order = new Map(calc.units.map((u, i) => [u.id, i]));
  for (const f of graph.items.values()) {
    if (f.producer === 'RAW') continue;
    const g = graph.byId.get(f.producer);
    const u = unitOf.get(f.producer);
    if (g.sideItem === f.itemId || !(f.rate > cap + TOL)) continue;
    if (u.stacks != null || u.store) continue;
    if (f.consumers.some((c) => c.to === f.producer)) continue;
    const types = [];
    for (const c of f.consumers) {
      if (c.to === 'OUT') continue;
      const n = graph.byId.get(c.to).count;
      types.push({ n, d: c.rate / n });
    }
    if (!types.length) continue;
    res.push({ f, g, types, at: order.get(f.producer) });
  }
  return res.sort((a, b) => a.at - b.at); // sort 是稳定的：同一组保持 graph.items 的先后
}

/** 生产 P 台时要几条带、整台凑不凑得齐 */
const fitsAt = (P, per, types, cap) => splittable(P, per, types, Math.ceil((P * per - TOL) / cap), cap);

/**
 * 给要拆带、整台凑不齐的物品的生产组多放台数，凑得齐为止（每组累计最多 maxExtra 台，带数按新台数重算）；加满还凑不齐、
 * 或者枚举不完的照原样。routeOptions 里决定产物带运力的几项（belt、stack、sorterStack、pilers、pileModel）要和规划器用的一样。
 * 不用改时返回传进来的 calc 本身；改了返回浅拷贝：units 换成新数组（改过的组是新对象，count 加上去、spare 记累计加了几台），
 * splitFit 记每一次加了什么。不改传进来的对象；对凑过的再调一次返回同一个对象
 */
export function fitSplits(calc, routeOptions = {}, { maxExtra = 2 } = {}) {
  const cap = productCapOf(routeOptions);
  let cur = calc;
  for (let pass = 0; pass < MAX_PASSES; pass++) {
    let graph;
    try {
      graph = buildGraph(cur);
    } catch {
      return calc; // 不支持的工厂之类：留给后面的规划去报
    }
    let fix = null;
    for (const { f, g, types } of splitItems(cur, graph, cap)) {
      const P = g.count;
      if (fitsAt(P, f.perFactory, types, cap) !== false) continue; // 凑得齐，或者不知道
      const u = cur.units.find((x) => x.id === g.id);
      const room = maxExtra - (u.spare ?? 0);
      for (let m = 1; m <= room; m++) {
        if (fitsAt(P + m, f.perFactory, types, cap) === true) {
          fix = { f, g, u, m };
          break;
        }
      }
      if (fix) break;
    }
    if (!fix) break;
    const { f, g, u, m } = fix;
    const units = cur.units.map((x) => (x === u ? { ...x, count: x.count + m, spare: (x.spare ?? 0) + m } : x));
    const k = Math.ceil(((g.count + m) * f.perFactory - TOL) / cap);
    const log = { itemId: f.itemId, item: f.name, unit: g.id, factory: g.factory, from: g.count, to: g.count + m, belts: k };
    cur = { ...cur, units, splitFit: [...(cur.splitFit ?? []), log] };
  }
  return cur;
}
