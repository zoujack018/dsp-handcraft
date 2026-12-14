// 一种物品的整台分带方案，与行宽、位置无关。既供预检，也供布局按方案切开工厂块。
import { TOL } from './layout/shared.js';

// 预告也要调用。每条带一层递归，巨大产线和枚举超限都返回未知，不能据此推断无解。
const MAX_BELTS = 8;
export const MAX_ADAPTIVE_BELTS = 16;
const NODE_CAP = 300000;
const OVER = Symbol('split plan budget');

/**
 * 消费者单独向上取整所用的生产份额，有多少能靠同带合并省掉？
 * 以每台生产者 q 份计，需要省 S 份时，总能从可行解里挑出至多 S 条带，合起来至少省 S 份（每条省的是整数）。
 * 放宽为消费者可切分，先装取整损失比例最高的。连这些带可省的上界也不够，当前台数一定无解。
 */
function roundingImpossible(P, per, groups, k, maxP, maxQ = 12) {
  for (let q = 1; q <= maxQ; q++) {
    const step = per / q;
    let save = -P * q;
    const parts = [];
    for (const { n, d } of groups) {
      if (!d) continue;
      const weight = Math.ceil((d - TOL) / step);
      save += n * weight;
      parts.push({ rate: n * d, loss: Math.max(0, weight * step / d - 1) });
    }
    if (save <= 0) continue;
    const count = Math.min(k, save);
    let room = Math.min(P, count * maxP) * per + count * TOL;
    let upper = count * TOL;
    for (const { rate, loss } of parts.sort((a, b) => b.loss - a.loss)) {
      const used = Math.min(rate, room);
      upper += used * loss;
      room -= used;
    }
    if (upper + TOL < save * step) return true;
  }
  return false;
}

/**
 * P 台生产者每台 per，消费者 types = [{ n 台, d 每台需求 }]，k 条带每条运力 cap。
 * 返回逐带分配 [{ p: 生产台数, c: 按 types 顺序的消费台数 }]，当前台数和带数无解返回 false，超限返回 null。
 * 每条带都能装下名义产能；给成品出口的余量由布带时另分。
 */
export function splitPlan(P, per, types, k, cap, { adaptive = false } = {}) {
  if (!Number.isInteger(k) || k < 1 || k > (adaptive ? MAX_ADAPTIVE_BELTS : MAX_BELTS)) return null;
  if (!Number.isSafeInteger(P) || P < 0 || !(per > 0) || types.some(t => !Number.isSafeInteger(t.n) || t.n < 0 || !(t.d >= 0))) return null;
  const maxP = Math.floor((cap + TOL) / per);
  if (k * maxP < P) return false;
  // 每台用量完全相同的消费者可互换。只合并搜索，最后按原组台数还原。
  const byRate = new Map();
  const groups = [];
  const index = types.map(({ n, d }) => {
    if (!byRate.has(d)) {
      byRate.set(d, groups.length);
      groups.push({ n: 0, d });
    }
    const i = byRate.get(d);
    groups[i].n += n;
    return i;
  });
  if (groups.length > 32) return null;
  const prodFor = v => Math.max(0, Math.ceil((v - TOL) / per));
  const need = counts => counts.reduce((a, x, i) => a + x * groups[i].d, 0);
  const initial = groups.map(g => g.n);
  if (need(initial) > P * per + k * TOL) return false;
  if (groups.some(({ n, d }) => Math.ceil(n / k) * d > maxP * per + TOL)) return false;
  // 先把每类消费者尽量平分，余下的几台交给总需求最小的带。
  // 若各类台数都有公因数，还能成套分（如 101 台、202 台按 1:2 分），减少取整损失。
  const share = (n, j) => Math.floor(n / k) + (j < n % k ? 1 : 0);
  function evenly(packs) {
    const rows = Array.from({ length: k }, () => ({ p: 0, c: [], demand: 0 }));
    for (const { n, d } of groups) {
      if (!packs) rows.sort((a, b) => a.demand - b.demand);
      for (let j = 0; j < k; j++) {
        const count = packs ? (n / packs) * share(packs, j) : share(n, j);
        rows[j].c.push(count);
        rows[j].demand += count * d;
      }
    }
    for (const row of rows) row.p = prodFor(row.demand);
    return rows.every(row => row.p <= maxP) && rows.reduce((a, row) => a + row.p, 0) <= P ? rows : null;
  }
  const gcd = (a, b) => b ? gcd(b, a % b) : a;
  const packs = initial.reduce(gcd, 0);
  let balanced = evenly(0);
  if (!balanced && groups.length > 1 && packs >= k) balanced = evenly(packs);
  if (!balanced && roundingImpossible(P, per, groups, k, maxP)) return false;

  let nodes = 0;
  const failed = new Map();
  const plan = balanced ?? [];
  const choose = (b, rem, left) => {
    if (++nodes > NODE_CAP) throw OVER;
    if (b === 1) {
      const p = prodFor(need(rem));
      if (p > maxP || p > left) return false;
      plan.push({ p, c: rem });
      return true;
    }
    // 相同消费台数、相同剩余带数，生产者更多时已试过无解的分支可以跳过。
    const key = [b, ...rem].join(',');
    if (failed.get(key) >= left) return false;
    if (b < k && rem.length >= 3 && roundingImpossible(left, per, groups.map((g, i) => ({ d: g.d, n: rem[i] })), b, maxP, 1)) return false;
    // 各带等价，剩余带里总有一条分到不少于平均台数的这类消费者，先放这条。
    let pivot = 0;
    for (let i = 1; i < groups.length; i++) if (rem[i] * groups[i].d > rem[pivot] * groups[pivot].d) pivot = i;
    const counts = new Array(rem.length);
    const walk = (t, v) => {
      if (++nodes > NODE_CAP) throw OVER;
      if (t === groups.length) {
        const p = prodFor(v);
        if (p > maxP || p > left) return false;
        const rest = rem.map((n, i) => n - counts[i]);
        if (need(rest) > Math.min(left - p, (b - 1) * maxP) * per + (b - 1) * TOL) return false;
        if (!choose(b - 1, rest, left - p)) return false;
        plan.push({ p, c: counts });
        return true;
      }
      for (let n = t === pivot ? Math.ceil(rem[t] / b) : 0; n <= rem[t]; n++) {
        const demand = v + n * groups[t].d;
        if (demand > maxP * per + TOL) break;
        counts[t] = n;
        if (walk(t + 1, demand)) return true;
      }
      return false;
    };
    if (walk(0, 0)) return true;
    failed.set(key, left);
    return false;
  };
  try {
    if (!balanced && !choose(k, initial, P)) return false;
  } catch (err) {
    if (err === OVER) return null;
    throw err;
  }
  const todo = types.map(t => t.n);
  let extra = P - plan.reduce((n, row) => n + row.p, 0);
  return plan.reverse().map(({ p, c }) => {
    const added = Math.min(extra, maxP - p);
    extra -= added;
    const counts = index.map((j, i) => {
      const count = Math.min(c[j], todo[i]);
      c[j] -= count;
      todo[i] -= count;
      return count;
    });
    return { p: p + added, c: counts };
  });
}
