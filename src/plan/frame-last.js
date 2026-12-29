// 一次 planFrame 搜完以后：最后挑一次，以及「继续优化」和没挑中的几张要用的。
import { deliveredStats } from '../metrics/delivered.js';
import { carveCandidates } from './carve.js';
import { deliveryLayout, extendPorts } from './deliver.js';
import { finishCountOf } from './frame-candidates.js';
import { MORE_AW, MORE_MIN_MS } from './tuning-live.js';

/** 搜完以后。frame：planFrame 共用的东西 */
export function frameLast(frame) {
  const { options, graph, station, routeOptions, lanky, memo, ff, searchOpts, warmOf, carving, beginOf, ctx, markPile, finish, pool, polish, opt,
    deliver, met, crop, upstream, tuned, verified, settle, fits, choose } = frame;

  // 前期线优先省材料。普通的空间利用率把地面传送带算作占用，少放带子反而可能吃亏。
  // 先保留原有选法，再从已收尾的可行方案中择优。只比交付总节数，避免先绕远再裁掉也得奖励。
  const savesBelts = (L, ref) => L.delivery && ref.delivery && L.feasible && !L.unattached && !lanky(L)
    && L.delivery.area <= ref.delivery.area && L.delivery.belts < ref.delivery.belts;
  // 热启动一段。收尾后逐张交给 planMoreSteps，按交付合计选，不让首图的利用率目标挡掉更省的图。
  // count：收尾几张。省着搜的起点（relay.again）排的图接着搜时照正常的张数，不照它自己那份
  const more = function* (from, seed, ms, own, offer, caps = null, count = finishCountOf(options)) {
    const book = memo && { has: (k) => own.has(k) || memo.has(k), get: (k) => (own.has(k) ? own.get(k) : memo.get(k)), set: (k, v) => own.set(k, v) };
    const aw = ff && !from.layout.feasible ? routeOptions.areaWeight ?? 1 : MORE_AW;
    const ro = { ...routeOptions, areaWeight: aw, ...(from.sprayGapOff ? { sprayGapOff: from.sprayGapOff } : {}), ...caps };
    const limit = ms == null ? options.timeLimit ?? null : Math.min(options.timeLimit ?? Infinity, Math.max(MORE_MIN_MS, ms));
    const o = searchOpts(ro, limit, false);
    delete o.onSnapshot;
    delete o.snapshotMs;
    o.seed = seed;
    if (count !== finishCountOf(options)) o.finishCount = count;
    if (warmOf(from)) o.warm = warmOf(from);
    else if (carving() && routeOptions.core !== 'typeset' && from.blocks && from.rows?.length) {
      o.masterWarm = { rows: from.rows, blocks: from.blocks, pads: from.pads };
      delete o.masterWarms;
    }
    const again = yield { kind: 'search', graph, options: o, ...beginOf(ro, { ...ctx(aw), ...caps }, book) };
    const list = markPile(yield* finish(pool(again, ro, true, count), { ...ctx(aw), ...caps }, [], book), ro.pileItems);
    for (const c of list) {
      if (!c.layout.feasible || c.layout.unattached || lanky(c.layout)) continue;
      const layout = { ...c.layout };
      if (layout.addonNotes) layout.addonNotes = [...layout.addonNotes];
      const ready = yield* polish({ ...c, layout });
      // 共享翘曲器的带子接好再比，比的是交出去的样子
      for (const p of [ready, ...(carving() ? carveCandidates(ready, opt) : [])]) {
        const out = deliver(p);
        offer(out, met(out.layout));
      }
    }
  };

  /** 搜完了，frame.pick 做成交出去的样子；有更省带的、换过起点不如原来的，换成那张 */
  const finalPick = function* () {
    const beforePolish = frame.pick;
    if (!carving() || !frame.pick.layout.feasible) {
      frame.pick = yield* polish(frame.pick);
      if (carving() && frame.pick.layout.feasible) { // 只有细长扣分，收尾改回了可行
        const full = { ...frame.pick.layout };
        if (!station) extendPorts(full);
        frame.pick.layout.space = deliveredStats(full, frame.pick.layout);
      }
    }
    if (frame.pick.layout.delivery && frame.pick.layout.feasible) {
      const ref = frame.pick.layout;
      const cheaper = frame.finished.filter(({ layout: L }) => savesBelts(L, ref) && (!met(ref) || met(L)));
      if (cheaper.length) {
        const best = cheaper.reduce((a, b) => b.layout.delivery.belts < a.layout.delivery.belts ? b : a);
        const alt = carving() ? (yield* crop(best)).best : yield* polish(best);
        if (savesBelts(alt.layout, ref) && (!met(ref) || met(alt.layout))) frame.pick = alt;
      }
    }
    frame.pick = deliver(frame.pick);
    // 跨线的块：重走可能把过线的段头堵上，堵上了用没重走的
    if (frame.openEnds && frame.openEnds(frame.pick) !== frame.pick) frame.pick = deliver(yield* polish({ ...beforePolish, pre: null }));
    // 重走、裁剪和共享翘曲器可能改变交付图。再核一次，并与未换起点、未换列的可行图按相同收尾口径比较。
    if (upstream && tuned(frame.pick) && frame.pick.layout.feasible) {
      const originals = frame.finished.filter((x) => !tuned(x) && x.layout.feasible);
      const ok = verified(frame.pick.layout);
      if (originals.length) {
        const raw = yield* settle(originals);
        const base = deliver(carving() ? raw : yield* polish(raw));
        const full = (p) => station ? p.layout : deliveryLayout(p.layout, carving());
        if (!ok || !fits(full(frame.pick), full(base))) frame.pick = base;
      } else if (!ok) {
        // 重走前已经过两检。裁过时退回同一批中经过两检的原始候选；照样交付（共享翘曲器那条带要补上）。
        const safe = frame.finished.filter((x) => x.layout.feasible && tuned(x));
        frame.pick = deliver(safe.length ? choose(safe) : beforePolish);
      }
    }
  };

  // 没挑中的一张（spares）：rough 没重走、没裁的样子；ready 做成交出去的样子。候选只读，都在副本上做
  const copyOf = (c) => ({ ...c, layout: { ...c.layout, ...(c.layout.addonNotes ? { addonNotes: [...c.layout.addonNotes] } : null) } });
  const rough = (c) => deliver(polish({ ...copyOf(c), pre: null }).next().value); // 没有 pre 的不重走，只补说明
  const ready = function* (c) {
    const done = deliver(carving() ? (yield* crop(c)).best : yield* polish(copyOf(c)));
    return frame.openEnds && frame.openEnds(done) !== done ? rough(c) : done; // 跨线的块：重走把过线的段头堵上了的，用没重走的
  };

  return { more, rough, ready, finalPick };
}
