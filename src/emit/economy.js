// 传送带沿用前期省料规则。分拣器按最终落位、同台同物料同方向的负荷独立选档。
// graph：出好几种成品、多出来的一直被拿走时才给，带子和分拣器照各家最多会拿的量选（pulls），不然排在后面的分不到料。
// Map 只在出图时用，不改搜索、继续优化共用的布局。缺流量时保留玩家所选的档位。
import { BELT_IDS, BELT_SPEED, realItem, recipe } from '../gamedata.js';
import { SORTER_SPEED } from '../rules/sorter.js';
import { TRIM } from '../model/layout.js';

/**
 * 台数往上取整，成品一直被拿走的话工厂会全速开，拿的料比照配方算的多。照生产图算（返回的都是要的几倍，不小于 1）：
 * eat(工厂组, 物品) 最多会拿到几倍；need(工厂组, 物品) 给它几倍就谁都不缺；made(物品) 做这种料的那组同样要做几倍，外面送来的给 null。
 * 只为一种成品做的那一串，need 是 1：给多了也只是让它多出，还抢别家的料。做出来别家要用的，要够别家全拿走、自己那份还在。
 * reach：分拣器一共喂得进几次的料（工厂组 → 每分钟做几次），没有就当喂得进
 */
export function pulls(graph, reach = null) {
  const per = (g, itemId) => recipe(g.recipeId).inputs.find((x) => x.id === realItem(itemId))?.count ?? 0; // 做一次要几个
  const gives = (g, itemId) => (g.outputs.find((o) => o.itemId === itemId)?.perFactory ?? 0) / g.crafts; // 做一次出几个
  const of = (id) => graph.byId.get(id), items = [...graph.items.values()];
  const outs = new Map(graph.groups.map((g) => [g.id, items.filter((f) => f.producer === g.id && !f.byproduct && f.consumers.length)]));
  const plain = new Map(graph.groups.map((g) => [g.id, (g.crafts * g.outputRate) / g.perFactory])); // 照配方每分钟做几次
  const run = new Map(graph.groups.map((g) => [g.id, Math.max(plain.get(g.id), Math.min(g.crafts * (g.count - (g[TRIM] ?? 0) / (g.levels ?? 1)), reach?.get(g.id) ?? Infinity))])); // 最多做几次
  const taken = (f, by) => f.consumers.reduce((n, c) => n + (c.to === 'OUT' ? 0 : by.get(c.to) * per(of(c.to), f.itemId)), 0);
  const sold = (f) => f.consumers.reduce((n, c) => n + (c.to === 'OUT' ? c.rate : 0), 0);
  for (let again = true, k = 0; again && k < 100; k++) {
    again = false;
    const less = (id, v) => { if (v < run.get(id) - 1e-9) { run.set(id, Math.max(v, plain.get(id))); again = true; } };
    for (const g of graph.groups) {
      const list = outs.get(g.id);
      if (list.length && list.every((f) => !sold(f))) less(g.id, Math.max(...list.map((f) => taken(f, run) / gives(g, f.itemId)))); // 没人要的不会多做
    }
    for (const f of items) if (f.producer !== 'RAW') for (const c of f.consumers) if (c.to !== 'OUT' && per(of(c.to), f.itemId)) less(c.to, (run.get(f.producer) * gives(of(f.producer), f.itemId)) / per(of(c.to), f.itemId)); // 来料也就这么多
  }
  const enough = new Map(plain);
  for (let again = true, k = 0; again && k < 100; k++) {
    again = false;
    for (const g of graph.groups) {
      const want = Math.min(run.get(g.id), Math.max(plain.get(g.id), ...outs.get(g.id).map((f) => (new Set(f.consumers.map((c) => c.to)).size > 1 ? taken(f, run) + sold(f) : taken(f, enough)) / gives(g, f.itemId))));
      if (want > enough.get(g.id) + 1e-9) { enough.set(g.id, want); again = true; }
    }
  }
  const ratio = (a, b) => (b > 0 && a > b * (1 + 1e-9) ? a / b : 1);
  const rates = new Map(items.flatMap((f) => f.consumers.map((c) => [`${c.to}:${f.itemId}`, c.rate])));
  const part = (by) => (g, itemId) => ratio(by.get(g.id) * per(g, itemId), rates.get(`${g.id}:${itemId}`));
  const all = new Map(items.map((f) => [f.itemId, f.producer === 'RAW' ? null : ratio(enough.get(f.producer) * gives(of(f.producer), f.itemId), f.rate)]));
  return { made: (itemId) => all.get(itemId) ?? null, eat: part(run), need: part(enough) };
}

export function economyParts(L, belt, sorter, headroom, { economy = true, autoSorter, graph = null } = {}) {
  const early = economy && !L.stations?.length && !L.pilers?.length && !L.proLines?.length && sorter !== 2014;
  const lowerSorters = autoSorter ?? early;
  if (!L.feasible || (!early && !lowerSorters)) return null;
  // 集装分拣器放上带时可以叠层。只有整条带单层就能运完，出料端才允许换成极速分拣器。
  const singleLayer = new Set();
  const belts = new Map(), arms = new Map(), sorterCounts = {};
  let pull = graph && pulls(graph);
  /** 这条带最多要运到标的几倍：自己做的看做它的那组；外面送来的看整条带上的几家合起来拿多少，只有一家就给够它要的 */
  const more = (chain) => {
    if (!pull) return 1;
    const segs = chain.parts.filter((p) => p.seg != null).map((p) => L.segments[p.seg]);
    const made = Math.max(1, ...segs.map((s) => pull.made(s.itemId) ?? 1));
    // 一家隔着通道会分成好几段，一段只看得见自己那几台。一个取料口是一整块，rate 是每台的量
    const taps = segs.filter((s) => pull.made(s.itemId) == null).flatMap((s) => (s.taps ?? []).filter((t) => t.io === 'in').map((t) => {
      const p = L.pos.get(t.bid);
      return { rate: t.rate * (p.n ?? 1), g: p.g, itemId: s.itemId };
    }));
    const take = new Set(taps.map((t) => t.g.id)).size > 1 ? pull.eat : pull.need;
    const rate = taps.reduce((n, t) => n + t.rate, 0);
    return rate > 0 ? Math.max(made, taps.reduce((n, t) => n + t.rate * take(t.g, t.itemId), 0) / rate) : made;
  };
  // 原料拆带时每条各算。每段的 rate 与 layout/score.js 相同，已含这条带上下游的总需求。
  const peakOf = (chain) => {
    let peak = 0;
    for (const p of chain.parts) {
      if (p.seg != null) peak = Math.max(peak, L.segments[p.seg].rate);
      if (p.leg != null) peak = Math.max(peak, L.legs[p.leg].rate);
    }
    return peak * more(chain);
  };
  const segmentOf = (p) => (p.seg != null ? L.segments[p.seg] : p.gap != null ? L.labGaps[p.gap] : null);
  if (sorter === 2014) {
    for (const chain of L.chains) {
      const peak = peakOf(chain);
      if (peak > 0 && peak <= BELT_SPEED[belt] * 60 + 1e-9) for (const p of chain.parts) if (segmentOf(p)) singleLayer.add(segmentOf(p));
    }
  }

  // 同台、同物料、同方向、同一段带上的分拣器才可分摊。先按玩家选的速度算，
  // 再逐根试降一级。每次扣掉差额，不能让两根同时花掉同一份余量。
  function choose(list, rate, segment, length) {
    const needsStack = sorter === 2014 && list[0].io !== 'in' && !singleLayer.has(segment);
    if (!lowerSorters || sorter === 2011 || needsStack || !(rate > 0)) {
      for (const s of list) arms.set(s, sorter);
      sorterCounts[sorter] = (sorterCounts[sorter] ?? 0) + list.length;
      return;
    }
    const speed = (s, id) => SORTER_SPEED[id][length ?? s.length];
    const need = rate * headroom;
    let capacity = list.reduce((n, s) => n + speed(s, sorter), 0);
    // 长臂降一档损失的运力小，先试长的。只排序本地分组，不影响蓝图落位顺序。
    if (list.length > 1) list.sort((a, b) => b.length - a.length);
    for (const s of list) {
      const after = capacity - speed(s, sorter) + speed(s, sorter - 1);
      const id = after + 1e-9 >= need ? sorter - 1 : sorter;
      if (id !== sorter) capacity = after;
      arms.set(s, id);
      sorterCounts[id] = (sorterCounts[id] ?? 0) + 1;
    }
  }
  const parallel = new Map();
  for (const s of L.sorterList) {
    const key = [s.bid, s.building, s.io, s.segId, s.itemId].join('/');
    if (!parallel.has(key)) parallel.set(key, []);
    parallel.get(key).push(s);
  }
  for (const list of parallel.values()) {
    const s = list[0];
    const segment = L.segments[s.segId];
    const tap = segment.taps?.find((t) => t.bid === s.bid && t.io === s.io);
    // 出料那头标的就是全速。进料照够用的量选：只为一种成品做的那串慢一点，正好少抢
    choose(list, tap && tap.rate * (pull && s.io === 'in' ? pull.need(L.pos.get(s.bid).g, segment.itemId) : 1), segment);
  }
  for (const gap of L.labGaps || []) {
    for (const tap of gap.taps) {
      const g = L.pos.get(tap.bid).g;
      choose([tap], g.perFactory, gap, (g.gapOff ?? 3) - 2);
    }
  }

  if (graph && early) pull = pulls(graph, reachOf(L, arms, graph)); // 分拣器定了，拿得没那么多了，带子能再省一档
  for (const chain of L.chains) {
    const peak = peakOf(chain);
    let tier = belt;
    while (early && tier > 1 && peak > 0 && peak <= BELT_SPEED[tier - 1] * 60 + 1e-9) tier--;
    const id = BELT_IDS[tier];
    belts.set(chain, id);
    for (const p of chain.parts) if (segmentOf(p)) belts.set(segmentOf(p), id);
  }
  for (const line of L.proLines || []) belts.set(line, BELT_IDS[belt]);
  for (const line of L.warperLinks || []) belts.set(line, BELT_IDS[belt]);
  return { belts, arms, sorterCounts };
}

/** 每组工厂的进料分拣器一共喂得进每分钟几次的料：一台看喂得最慢的那种 */
function reachOf(L, arms, graph) {
  const feeds = new Map(); // 第几台 → 物品 → 每分钟抓几个
  for (const s of L.sorterList) {
    if (s.io !== 'in') continue;
    const m = feeds.get(s.bid) ?? feeds.set(s.bid, new Map()).get(s.bid), id = realItem(L.segments[s.segId].itemId);
    m.set(id, (m.get(id) ?? 0) + SORTER_SPEED[arms.get(s)][s.length]);
  }
  const all = new Map();
  for (const [bid, m] of feeds) {
    const g = L.pos.get(bid).g;
    if (!graph.byId.has(g.id)) continue;
    all.set(g.id, (all.get(g.id) ?? 0) + Math.min(...recipe(g.recipeId).inputs.map((x) => (m.has(x.id) ? m.get(x.id) / x.count : Infinity))));
  }
  return all;
}
