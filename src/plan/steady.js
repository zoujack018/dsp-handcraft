// 出好几种成品的线，稳定以后每种出到要的几倍（估算，不到 1 毫秒）。
// 料不够分时，排在带子前面的先拿，后面的拿剩下的；谁在前面要看怎么排，排之前不知道，就抽几种先后各算一遍，送出去的永远在带尾。
// 每种先后：先从原料往下发料，再从成品往上报要多少，来回到不动为止。缺了别的料、下游拿不完的，就不会一直抢满。
// 拿 1790 张量过长时间产量的图对过（12/28）：抽到的先后都不缺的 1085 张里真缺的 83 张，全都缺的 407 张里真缺的 350 张。
import { feedShare } from './sorter-fed.js';

const TIMES = 16; // 抽几种先后
const ROUNDS = 60; // 上下传几遍，多半二十来遍就不动了
/** 几台，研究站是几座 */
export const num = (u) => u.labs ?? u.count;

/** 一种料谁做的、给谁：p 是第几组（-1 是外面送来的），e 是几家用的，out 是送出去的成品，rest 是送出去的富余，most 是分好的几条带一共运得了多少 */
function lotsOf(calc, at, caps) {
  const lots = new Map();
  for (const f of calc.flows) {
    if (f.byproduct || !(f.rate > 0)) continue;
    const key = `${f.from}:${f.itemId}`;
    const l = lots.get(key) ?? lots.set(key, { p: at.get(f.from) ?? -1, itemId: f.itemId, rate: 0, wide: 0, out: 0, rest: false, e: [] }).get(key);
    l.rate += f.rate;
    l.wide += f.rate * (f.boost ?? 1);
    const c = at.get(f.to);
    if (c == null) {
      if (f.extra) l.rest = true;
      else l.out += f.rate;
      continue;
    }
    const same = l.e.find((x) => x.c === c);
    if (same) same.rate += f.rate;
    else l.e.push({ c, rate: f.rate, limit: 0, ask: 0 });
  }
  const list = [];
  for (const l of lots.values()) {
    const cap = caps && (l.p >= 0 ? caps.made : caps.raw);
    if (l.p < 0 && !cap) continue;
    l.most = cap ? Math.ceil(l.wide / cap - 1e-9) * cap : Infinity;
    list.push(l);
  }
  return list;
}

/** 抽哪几种先后。抢的料少，全走一遍；多了就随机抽（种子固定），抽一种再抽它反过来的，免得一边倒 */
function samples(lots, times, units) {
  // 工序号随目标填写顺序变化。先按物品和拆组编号排定抽样的起点。
  const shared = lots.filter((l) => l.e.length > 1).sort((a, b) => a.itemId - b.itemId || (units[a.p]?.copy ?? 0) - (units[b.p]?.copy ?? 0));
  for (const l of shared) l.e.sort((a, b) => units[a.c].itemId - units[b.c].itemId || (units[a.c].copy ?? 0) - (units[b.c].copy ?? 0));
  const size = 2 ** shared.length;
  const exact = times > 0 && size <= times && times % size === 0 && shared.every((l) => l.e.length === 2);
  let seed = 1;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const orders = [];
  for (let k = 0; k < (exact ? size : times); k++) {
    orders.push(shared.map((l, j) => {
      if (exact) return k & (1 << j) ? [...l.e].reverse() : l.e;
      if (k % 2) return [...orders[k - 1][j]].reverse();
      const a = [...l.e];
      for (let i = a.length - 1; i > 0; i--) {
        const b = Math.floor(rnd() * (i + 1));
        [a[i], a[b]] = [a[b], a[i]];
      }
      return a;
    }));
  }
  return { shared, orders };
}

/**
 * 返回 (台数) → [[每种成品出到要的几倍，按 calc.targets 的先后], …]，一种先后一行。
 * 台数按 calc.units 的先后给。补料时可带 { low, plans }，把缺料的先后各自倒推的台数记到 plans。
 */
export function steady(calc, caps = null, times = TIMES) {
  const U = calc.units, at = new Map(U.map((u, i) => [u.id, i])), lots = lotsOf(calc, at, caps);
  const share = U.map((u) => feedShare(calc, u, caps?.sorter)); // 分拣器带不动的，台数再多也开不满
  let full;
  const ins = U.map(() => []), outs = U.map(() => []), depth = U.map(() => 0);
  for (const l of lots) {
    l.order = l.e;
    if (l.p >= 0) outs[l.p].push(l);
    for (const e of l.e) ins[e.c].push(e);
  }
  for (let again = true, k = 0; again && k < U.length; k++) {
    again = false;
    for (const l of lots) if (l.p >= 0) for (const e of l.e) if (depth[e.c] <= depth[l.p]) { depth[e.c] = depth[l.p] + 1; again = true; }
  }
  const down = [...lots].sort((a, b) => (a.p < 0 ? -1 : depth[a.p]) - (b.p < 0 ? -1 : depth[b.p]));
  const up = U.map((_, i) => i).sort((a, b) => depth[b] - depth[a]);
  const asked = calc.targets.map((t) => calc.targets.reduce((n, x) => n + (x.itemId === t.itemId ? x.rate : 0), 0)); // 同一种填了两遍的合起来算
  const goals = calc.targets.map((t) => lots.filter((l) => l.itemId === t.itemId && l.out > 0));
  for (const [i, g] of goals.entries()) {
    const total = g.reduce((s, l) => s + l.out, 0);
    for (const l of g) l.goal = l.out * asked[i] / total;
  }
  const { shared, orders } = samples(lots, times, U);

  // 按这一种先后倒推。要保证某家吃到自己那份，排在它前面的每家都得先拿够。
  // 先拿的按这次报的需求与补齐下游所需的较大者算。补后先后、吞吐可能变，外面还要重估。
  function required(low) {
    const need = U.map(() => 0);
    for (const i of up) {
      for (const l of outs[i]) {
        let used = 0, want = 0;
        for (const e of l.order) {
          const q = need[e.c] * e.rate;
          want = used + q;
          used += Math.max(e.ask, q);
        }
        if (l.goal) want = used + low * l.goal;
        need[i] = Math.max(need[i], want / l.rate);
      }
    }
    return U.map((u, i) => outs[i].some((l) => l.e.length) ? Math.ceil(need[i] * u.exact / share[i] - 1e-7) : num(u));
  }

  function run(plan) {
    for (const l of lots) for (const e of l.e) e.ask = full[e.c] * e.rate;
    for (let k = 0; k < ROUNDS; k++) {
      // 先发料再检查需求有没有变。第一次全开报的数相同，不能据此判定已经稳定。
      for (const l of down) {
        let left = l.most;
        if (l.p >= 0) {
          let pace = full[l.p];
          for (const e of ins[l.p]) pace = Math.min(pace, e.limit);
          left = Math.min(left, l.rate * pace);
        }
        for (const e of l.order) {
          e.limit = left / e.rate;
          left = Math.max(0, left - e.ask);
        }
        l.got = left;
      }
      let move = 0;
      for (const i of up) {
        let want = outs[i].length ? 0 : full[i];
        for (const l of outs[i]) {
          if (l.out > 0 || l.rest) { want = full[i]; break; }
          let sum = 0;
          for (const e of l.e) sum += e.ask;
          want = Math.max(want, sum / l.rate);
        }
        want = Math.min(want, full[i]);
        for (const e of ins[i]) {
          let q = want;
          for (const f of ins[i]) if (f !== e) q = Math.min(q, f.limit);
          const ask = k < 5 ? q * e.rate : 0.3 * q * e.rate + 0.7 * e.ask;
          move = Math.max(move, Math.abs(ask - e.ask) / e.rate);
          e.ask = ask;
        }
      }
      if (move < 1e-4) break;
    }
    const got = goals.map((g, i) => g.length ? g.reduce((s, l) => s + l.got, 0) / asked[i] : 1);
    if (plan && got.some((x) => x < plan.low - 1e-6)) plan.plans.push(required(plan.low));
    return got;
  }

  return (counts = U.map(num), plan = null) => {
    full = U.map((u, i) => counts[i] * share[i] / u.exact);
    const runs = orders.map((o) => {
      for (let i = 0; i < shared.length; i++) shared[i].order = o[i];
      return run(plan);
    });
    for (let i = runs.length; i < times; i++) runs.push(runs[i % orders.length].slice());
    return runs;
  };
}
