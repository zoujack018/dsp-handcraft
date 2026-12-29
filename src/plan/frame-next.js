// 一次 planFrame 里交给主干内核带什么，以及后处理还没做完时先猜下一段搜什么。
import { spaceStats } from '../metrics/space.js';
import { leftOf } from './frame-control.js';
import { isDead } from './frame-finish.js';
import { PLAN_HEADROOM_MS } from './tuning-live.js';

/** 交接和提前开下一段。frame：planFrame 共用的东西 */
export function frameNext(frame) {
  const { options, graph, station, routeOptions, handOver, choose, pileAuto, t, noSide, handoffOn, preview, lankyOnly, stopAfter, hopeLost, hopeless,
    maxRetries, needsRetry, deadline, retrySearch, met, stopAt, segCap, untilSearch, carving } = frame;

  const handNow = () => handOver(frame.pick.layout, frame.rounds, true);
  // 带几张骨架（routeOptions.skeletons 是 2 以上的整数，默认关，实验用）：warm 之外再交 warms，第 0 张就是 warm（挑中的那张），
  // 后面接最近一段搜索各轮挑出来的、和它形状（宽 × 高）不同又不是同一张的，凑到 K 张（不够就少几张）；planCore 交给主干内核的 masterWarms
  const skK = Number.isInteger(routeOptions.skeletons) && routeOptions.skeletons > 1 ? routeOptions.skeletons : 0;
  const warmsOf = (warm, pick) => {
    const same = JSON.stringify(warm);
    const shape = `${pick.layout.width}x${pick.layout.height}`;
    const more = frame.lastSk.filter((x) => `${x.width}x${x.height}` !== shape && JSON.stringify({ rows: x.rows, blocks: x.blocks, pads: x.pads }) !== same);
    return [warm, ...more.slice(0, skK - 1).map((x) => ({ rows: x.rows, blocks: x.blocks, pads: x.pads }))];
  };
  const handBack = (p = frame.pick, n = frame.rounds) => {
    if (p.layout.feasible) p = choose(frame.finished, true); // 同 nextWarm：从没裁过的那张接着搜
    const warm = p.rows?.length ? { rows: p.rows, blocks: p.blocks, pads: p.pads } : null;
    return { gaveUp: true, ...(p.layout.feasible ? { graph, carry: frame.finished.filter((x) => x.layout.feasible) } : {}), ...(pileAuto && routeOptions.pileItems ? { pileFrom: routeOptions.pileItems } : {}), ...(frame.gapTurns ? {} : { sprayGapTurns: false }), searchRounds: n, ms: Date.now() - t, warm, ...(skK && warm && frame.lastSk ? { warms: warmsOf(warm, p) } : {}), ...(noSide ? { unattachedSegments: frame.unattached } : {}), ...(handoffOn ? { handoff: { after: n, left: leftOf(p.layout) } } : {}) };
  };
  /** 没收尾就交（relay.raw）：只带骨架，图和候选都不带 */
  const handRaw = (p) => {
    const warm = { rows: p.rows, blocks: p.blocks, pads: p.pads };
    return { gaveUp: true, warm, ...(pileAuto && routeOptions.pileItems ? { pileFrom: routeOptions.pileItems } : {}), ...(skK && frame.lastSk ? { warms: warmsOf(warm, p) } : {}), searchRounds: 1, ms: Date.now() - t };
  };
  /**
   * 提前开下一段（多线程驱动用，driveAsync）：一批后处理多半只占一两个线程，搜出来的又常常是后处理救不回来的（DEAD：超轨、分拣器不够快……），
   * 这时下一段搜什么已经能算出来，不等后处理做完就开。只是猜：真要搜下一段时参数对得上才用，对不上照旧另搜，所以结果和不提前一样。
   * cands 是正在后处理的这一批，at 是这是哪一段（loop：null 头一段、'retry' 重试、'until' 接着搜）。猜不准的返回 null
   */
  function peekNext(cands, at) {
    if (!cands.length || !cands.every((c) => isDead(c.layout))) return null;
    // 有可行的就还是它；都不可行时按后处理之前的代价猜
    let p = at.loop ? frame.pick : null;
    if (!p?.layout.feasible) {
      const c = cands.reduce((a, b) => (b.layout.cost < a.layout.cost ? b : a));
      if (!p || c.layout.cost < p.layout.cost) p = { ...c, layout: { ...c.layout, space: spaceStats(c.layout) } };
    }
    return guessNext(p, at, p === frame.pick);
  }
  /** 挑中 p 时下一段搜什么；不搜了返回 null。只猜，不留下改动 */
  function guessNext(p, at, same) {
    const L = p.layout;
    const kept = [frame.rampSeg, frame.tried, frame.lastPick, routeOptions.maxLevel, frame.gapSeg];
    const restore = preview();
    try {
      if (!at.loop && station?.place === 'edge' && routeOptions.maxLevel == null && !lankyOnly(L)) routeOptions.maxLevel = 6; // 同 levelRelaxed
      if (stopAfter(L)) return null;
      const n = at.loop ? frame.rounds + 1 : 1;
      if (hopeLost(L)) return null;
      if ((at.loop || handoffOn) && handOver(L, n)) return options.peekMaster?.(handBack(p, n)) ?? null;
      if (hopeless(L)) return null;
      const k = at.loop === 'retry' ? at.k + 1 : 0;
      if (at.loop !== 'until' && k < maxRetries && needsRetry(L) && (!deadline || deadline - Date.now() > PLAN_HEADROOM_MS)) return { graph, options: retrySearch(k, frame.aw, p).o };
      if (!options.untilTarget || met(L) || !(stopAt - Date.now() > PLAN_HEADROOM_MS) || n >= segCap) return null;
      if (at.loop === 'until' && same && at.still + 1 >= at.patience(L)) return null;
      return { graph, options: untilSearch(at.loop === 'until' ? at.k + 1 : 1, frame.aw, p, at.loop === 'until' ? at.still + same : 0).o };
    } finally {
      [frame.rampSeg, frame.tried, frame.lastPick, , frame.gapSeg] = kept;
      restore();
      if (kept[3] === undefined) delete routeOptions.maxLevel;
    }
  }
  /**
   * 接力时排得出来以后，下一段从哪张出发不看挑图、裁空缝的结果（relayMaster 用的是没裁过的那张），而挑图、裁空缝都在主线程上，帮手闲着：
   * 先把下一段交给驱动开着（driveAsync 的 early）。同 peekNext 只是猜，单线程驱动不理它
   */
  const startNext = function* (at) {
    if (!options.relay || options.searchAhead === false || !carving()) return;
    const p = choose(frame.finished, true);
    const next = p.layout.feasible ? guessNext(p, at, false) : null;
    if (next) yield { kind: 'early', graph: next.graph, options: next.options };
  };

  return { handNow, handBack, handRaw, peekNext, startNext };
}
