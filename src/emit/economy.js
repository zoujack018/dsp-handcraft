// 传送带沿用前期省料规则。分拣器按最终落位、同台同物料同方向的负荷独立选档。
// Map 只在出图时用，不改搜索、继续优化共用的布局。缺流量时保留玩家所选的档位。
import { BELT_IDS, BELT_SPEED } from '../gamedata.js';
import { SORTER_SPEED } from '../rules/sorter.js';

export function economyParts(L, belt, sorter, headroom, { economy = true, autoSorter } = {}) {
  const early = economy && !L.stations?.length && !L.pilers?.length && !L.proLines?.length && sorter !== 2014;
  const lowerSorters = autoSorter ?? early;
  if (!L.feasible || (!early && !lowerSorters)) return null;
  // 集装分拣器放上带时可以叠层。只有整条带单层就能运完，出料端才允许换成普通型号。
  const singleLayer = new Set();
  const belts = new Map(), arms = new Map(), sorterCounts = {};
  for (const chain of L.chains) {
    // 原料拆带时每条各算。每段的 rate 与 layout/score.js 相同，已含这条带上下游的总需求。
    let peak = 0;
    for (const p of chain.parts) {
      if (p.seg != null) peak = Math.max(peak, L.segments[p.seg].rate);
      if (p.leg != null) peak = Math.max(peak, L.legs[p.leg].rate);
    }
    let tier = belt;
    while (early && tier > 1 && peak > 0 && peak <= BELT_SPEED[tier - 1] * 60 + 1e-9) tier--;
    const id = BELT_IDS[tier];
    belts.set(chain, id);
    for (const p of chain.parts) {
      const segment = p.seg != null ? L.segments[p.seg] : p.gap != null ? L.labGaps[p.gap] : null;
      if (!segment) continue;
      belts.set(segment, id);
      if (sorter === 2014 && peak > 0 && peak <= BELT_SPEED[belt] * 60 + 1e-9) singleLayer.add(segment);
    }
  }

  for (const line of L.proLines || []) belts.set(line, BELT_IDS[belt]);

  // 同台、同物料、同方向、同一段带上的分拣器才可分摊。先按玩家选的速度算，
  // 再从高速逐根往下降。每次扣掉差额，不能让两根同时花掉同一份余量。
  function choose(list, rate, segment, length) {
    const needsStack = sorter === 2014 && list[0].io !== 'in' && !singleLayer.has(segment);
    if (!lowerSorters || needsStack || !(rate > 0)) {
      for (const s of list) arms.set(s, sorter);
      sorterCounts[sorter] = (sorterCounts[sorter] ?? 0) + list.length;
      return;
    }
    const speed = (s, id) => SORTER_SPEED[id][length ?? s.length];
    const need = rate * headroom;
    let capacity = list.reduce((n, s) => n + speed(s, sorter), 0);
    // 长臂降一档损失的运力小，先试长的。只排序本地分组，不影响蓝图落位顺序。
    if (list.length > 1) list.sort((a, b) => b.length - a.length);
    for (const s of list) arms.set(s, sorter);
    for (let id = sorter; id > 2011; id--) {
      for (const s of list) {
        if (arms.get(s) !== id) continue;
        const after = capacity - speed(s, id) + speed(s, id - 1);
        if (after + 1e-9 >= need) {
          capacity = after;
          arms.set(s, id - 1);
        }
      }
    }
    for (const s of list) {
      const id = arms.get(s);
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
    choose(list, tap?.rate, segment);
  }
  for (const gap of L.labGaps || []) {
    for (const tap of gap.taps) {
      const g = L.pos.get(tap.bid).g;
      choose([tap], g.perFactory, gap, (g.gapOff ?? 3) - 2);
    }
  }
  return { belts, arms, sorterCounts };
}
