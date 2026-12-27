// 拆带凑整台数：中间产物超过一条产物带的运力时，layout/belts.js 的 splitFlow 把它拆成 k 条带，每条带上自己的生产者要供得上自己的消费者。
// 规划前先判定整台分配，减少按当前台数、带数无解时反复尝试布局。
import { buildGraph } from './graph.js';
import { productCapOf } from './route.js';
import { TOL } from './layout/shared.js';
import { MAX_ADAPTIVE_BELTS, splitPlan } from './split-plan.js';

/** 整条线最多加几次台数（每次之后从头重看），防死循环 */
const MAX_PASSES = 64;

/** 明确可行、明确无解或搜索超限，具体分配见 splitPlan。 */
export function splittable(P, per, types, k, cap, options) {
  const rows = splitPlan(P, per, types, k, cap, options);
  return rows === null ? null : rows !== false;
}

/**
 * 生产图里要拆带的物品（判法同 layout/belts.js 走 splitFlow 的条件）：不是原料、不是夹带的侧出产物、流量超过 cap，
 * 有产线里的消费者（只往外送的出口量可以随便分）。跳过自供回路；研究站叠只参与复核，不动叠数。
 * 返回 [{ f, g, types, canWiden, at }]，按 calc.units 的先后（同一组按 graph.items 的先后）
 */
function splitItems(calc, graph, cap, includeStacks = false) {
  const res = [];
  const unitOf = new Map(calc.units.map((u) => [u.id, u]));
  const order = new Map(calc.units.map((u, i) => [u.id, i]));
  for (const f of graph.items.values()) {
    if (f.producer === 'RAW') continue;
    const g = graph.byId.get(f.producer);
    const u = unitOf.get(f.producer);
    if (g.sideItem === f.itemId || !(f.rate > cap + TOL)) continue;
    if (!includeStacks && u.stacks != null) continue;
    if (f.consumers.some((c) => c.to === f.producer)) continue;
    const types = [];
    for (const c of f.consumers) {
      if (c.to === 'OUT') continue;
      const n = graph.byId.get(c.to).count;
      types.push({ n, d: c.rate / n });
    }
    if (!types.length) continue;
    // 多开一条带只给按组切得开的内部带：没有出口、不是副产物、每组消费者只取一次。
    const canWiden = !f.byproduct && types.length === f.consumers.length && new Set(f.consumers.map(c => c.to)).size === types.length;
    res.push({ f, g, types, canWiden, at: order.get(f.producer) });
  }
  return res.sort((a, b) => a.at - b.at); // sort 是稳定的：同一组保持 graph.items 的先后
}

/** 只改 count、spare 和补机记录，需求、配方、外供、各组间的总流量都不变。 */
function addMachines(calc, g, m, belts, item = g) {
  const units = calc.units.map(u => u.id === g.id ? { ...u, count: u.count + m, spare: (u.spare ?? 0) + m } : u);
  const log = { itemId: item.itemId, item: item.name ?? g.item, unit: g.id, factory: g.factory, from: g.count, to: g.count + m, belts };
  return { ...calc, units, splitFit: [...(calc.splitFit ?? []), log] };
}

/**
 * 默认每组最多补两台、只看按产能算出的最少带数。adaptive 允许额外一条带、扩大补机范围，
 * 最后再试调整用料端。显式 maxExtra 始终限制每组累计加台数。未改动时保留输入对象。
 * adaptive 的 onPlans 只在最终方案所需的分带全部可行时回调一次，rows 中消费者按 graph 的顺序（略过 OUT）。
 * routeOptions 里决定产物带运力的几项（belt、stack、sorterStack、pilers、pileModel）要和规划器用的一样。
 */
export function fitSplits(calc, routeOptions = {}, { maxExtra, adaptive = false, onPlans } = {}) {
  const cap = productCapOf(routeOptions);
  const beltsFor = (P, per) => Math.ceil((P * per - TOL) / cap);
  // 补机后上下游均要复查，同一预检内台数和各组需求不变的题只算一次。
  const cache = new Map();
  const planAt = (P, per, types, canWiden) => {
    const key = [P, per, canWiden, ...types.flatMap(t => [t.n, t.d])].join(',');
    if (cache.has(key)) return cache.get(key);
    const k = beltsFor(P, per);
    let result = splitPlan(P, per, types, k, cap, { adaptive });
    if (adaptive && canWiden && result === false && k < P && k < MAX_ADAPTIVE_BELTS) {
      // k 条带已确认无解，多一条带时仅采用明确可行的方案。实际切带仍由布局决定。
      const wider = splitPlan(P, per, types, k + 1, cap, { adaptive });
      if (wider) result = wider;
    }
    cache.set(key, result);
    return result;
  };
  // 先改生产端，按计算器里的顺序逐组修正。用料端备选只进一层，须整条线都确认可分才采纳。
  let finalGraph;
  function fit(cur, trial) {
    for (let pass = 0; pass < MAX_PASSES; pass++) {
      let graph;
      try {
        graph = buildGraph(cur);
      } catch {
        return trial ? null : calc; // 不支持的工厂之类，留给后面的规划去报
      }
      let next = null;
      let stuck = null;
      for (const { f, g, types, canWiden, at } of splitItems(cur, graph, cap, trial)) {
        const P = g.count;
        const plan = planAt(P, f.perFactory, types, canWiden);
        if (plan) continue;
        if (trial && cur.units[at].stacks != null) return null;
        if (plan === null) {
          if (trial) return null;
          continue; // 未算完不能推断无解
        }
        // 各带分别向上取整，比总量取整至多多 k-1 台。仅作为尝试次数上限，切分仍须重新验证。
        const k = beltsFor(P, f.perFactory);
        const room = (maxExtra ?? (adaptive ? Math.max(2, k - 1) : 2)) - (cur.units[at].spare ?? 0);
        for (let m = 1; m <= room; m++) {
          if (beltsFor(P + m, f.perFactory) > MAX_ADAPTIVE_BELTS) break;
          const rows = planAt(P + m, f.perFactory, types, canWiden);
          if (rows) {
            next = addMachines(cur, g, m, rows.length, f);
            break;
          }
        }
        if (next) break;
        stuck ??= f;
      }
      if (next) {
        cur = next;
        continue;
      }
      if (!stuck) {
        finalGraph = graph;
        return cur;
      }
      if (trial) return null;
      if (!adaptive) break;
      // 改某一组消费者的平均负载。最多试八种，研究站叠数不动，每次都从原候选重算。
      let tries = 0;
      const ids = new Set(stuck.consumers.map(c => c.to));
      for (let m = 1; m <= 2; m++) {
        for (const u of cur.units) {
          if (!ids.has(u.id) || u.stacks != null || m + (u.spare ?? 0) > (maxExtra ?? 2)) continue;
          if (++tries > 8) return cur;
          const g = graph.byId.get(u.id);
          const adjusted = addMachines(cur, g, m, beltsFor(g.count + m, g.perFactory));
          const fixed = fit(adjusted, true);
          if (fixed) return fixed;
        }
      }
      break;
    }
    return trial ? null : cur;
  }
  const result = fit(calc, false);
  if (adaptive && onPlans && finalGraph) {
    // 最后一次补机可能改变多种上游需求的均分口径，只取最终图对应的解。研究站叠也要核对，但不改台数。
    const plans = [];
    for (const { f, g, types, canWiden } of splitItems(result, finalGraph, cap, true)) {
      const rows = planAt(g.count, f.perFactory, types, canWiden);
      if (!rows) return result;
      plans.push({ itemId: f.itemId, cap, rows: rows.map(({ p, c }) => ({ p, c: c.slice() })) });
    }
    onPlans(plans);
  }
  return result;
}
