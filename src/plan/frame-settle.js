// 一次 planFrame 的定稿：挑一张，重走、裁空缝、试换序，和上一段的冠军比。
import { carvedDelivery, carveSteps, carveWinner, verifyOriginal } from './carve.js';
import { deliveryLayout } from './deliver.js';
import { TARGET_SPACE } from './tuning-live.js';

/** 挑图定稿。frame：planFrame 共用的东西 */
export function frameSettle(frame) {
  const { options, graph, station, routeOptions, settled, cachedCrop, polish, opt, choose, lanky, target, sourceOf, ctx, finish, carving } = frame;

  // 用原始候选决定重走哪一张。重走会腾出新的空列，也可能改变达标与否。
  // 同一张跨段再度胜出，直接沿用上次重走、裁剪完的结果。原候选和后处理记录不改。
  const crop = function* (raw) {
    if (settled.has(raw)) return settled.get(raw);
    const reuse = cachedCrop(raw);
    if (reuse) {
      // 保留这一次候选自己的骨架、编号和预处理坐标。只改原搜索的 cost。
      const copy = (p) => ({ ...raw, pre: p.pre ? raw.pre : null, layout: p.layout.cost === raw.layout.cost
        ? p.layout : { ...p.layout, cost: raw.layout.cost } });
      const ready = copy(reuse.ready);
      const done = { ready, best: reuse.best === reuse.ready ? ready : copy(reuse.best) };
      settled.set(raw, done);
      return done;
    }
    const layout = { ...raw.layout };
    if (layout.addonNotes) layout.addonNotes = [...layout.addonNotes];
    const ready = yield* polish({ ...raw, layout });
    const steps = carveSteps(ready, opt, (list) => carveWinner(ready, list, choose, lanky, target));
    let step = steps.next();
    while (!step.done) {
      if (options.aside) yield { kind: 'breathe' }; // 排在别人后面的一回（planInTurn）：剪一刀让一次路
      step = steps.next();
    }
    let best = step.value;
    // 重走本身也会减少地面带。若原图已过线、重走再裁仍不达标，验证原图后才允许回退。
    // 重走有时修好了原本碰撞的几格，所以这里也要做独立检查。
    if (best.layout.space.space < target && ready.layout.rerouteGuard?.used && layout.space.space >= target &&
        layout.space.exBelt >= ready.layout.space.exBelt && !lanky(layout)) {
      layout.rerouteGuard = { ...ready.layout.rerouteGuard, used: 0 };
      const original = yield* polish({ ...raw, layout, pre: null });
      if (verifyOriginal(original.layout, opt)) best = original;
    }
    const done = { ready, best };
    if (frame.bySource) frame.bySource.set(sourceOf.get(raw.layout) ?? raw.layout, { raw, ready, best });
    settled.set(raw, done);
    return done;
  };
  // 直接裁后仍未达标才试换序。另看一次块前空列。新骨架不进原候选池，不触发全局搜索。
  const swapped = new WeakMap();
  const trySwap = function* (base) {
    const swaps = base.layout.space.space < target;
    // 带站且已经达标的图再试横移要重接站。只有高利用率目标值得加这项。
    const slide = !station || target >= TARGET_SPACE;
    if ((!swaps && !slide) || lanky(base.layout)) return base;
    if (swapped.has(base)) return swapped.get(base);
    const c = base.srcCtx ?? ctx();
    const ro = { ...routeOptions, areaWeight: c.aw, ...(base.sprayGapOff ? { sprayGapOff: base.sprayGapOff } : {}) };
    const { rows, pads, blocks, streets, seq, W, bays, gaps, layout: { width, height, cost } } = base;
    const source = { rows, pads, blocks, streets, seq, W, bays, gaps, layout: { width, height, cost } };
    // 已经达标、只剩试一试平移：多半就交这张，先把交付的样子给调用方（网页叠着试跑它的产量）
    if (!swaps && options.onLikely) options.onLikely(graph, station ? base.layout : deliveryLayout(base.layout, true));
    const group = yield { kind: 'neighbors', graph, source, ro, swaps, slide, station: !!station };
    let winner = base;
    if (group.length) {
      for (const item of yield* finish(group, c)) {
        if (!item.layout.feasible) continue;
        if (base.sprayRelay) item.sprayRelay = true;
        if (base.sprayGapOff) item.sprayGapOff = base.sprayGapOff;
        if (base.pileModel != null) item.pileModel = base.pileModel;
        const { ready, best } = yield* crop(item);
        if (best.layout.space.area >= base.layout.space.area) continue;
        if (carveWinner(winner, [best], choose, lanky, target) !== best) continue;
        // 直接以新骨架胜出的还未经过裁图的两检。
        if (best !== ready || verifyOriginal(best.layout, opt)) winner = best;
        if (winner.layout.space.space >= target) break;
      }
    }
    swapped.set(base, winner);
    return winner;
  };
  const settle = function* (list, previous = null, swap = true) {
    const raw = choose(list);
    if (!carving() || !raw.layout.feasible) return raw;
    const reference = choose(list, true);
    const { ready, best } = yield* crop(reference);
    const rivals = best === ready ? [] : [best];
    if (previous?.layout.feasible && previous !== best) rivals.push(previous);
    if (raw !== reference) rivals.push((yield* crop(raw)).best);
    let winner = carveWinner(ready, rivals, choose, lanky, target);
    // 换冠军而没有经过裁剪的图也要过两检。它失败时仍有原批冠军。
    while (winner !== ready && winner !== best && !carvedDelivery(winner.layout) && !verifyOriginal(winner.layout, opt)) {
      rivals.splice(rivals.indexOf(winner), 1);
      winner = carveWinner(ready, rivals, choose, lanky, target);
    }
    // 最低成本图的带数上限有时会挡掉更小、甚至已达标的候选。
    // 还没到美观档的覆盖率时，额外收尾一份。已达当前目标的按面积找，
    // 无站伸口可能多占一排，允许差一排；还没达标的优先找含带最高的。
    const floor = winner.layout.space;
    const short = floor.space < target;
    if (short || floor.space < TARGET_SPACE) {
      const smaller = list.filter((x) => {
        const L = x.layout;
        if (x === raw || x === reference || !L.feasible || lanky(L)) return false;
        if (short) return L.space.area < floor.area && L.space.exBelt >= floor.exBelt;
        return station ? L.space.area < floor.area : L.space.area <= floor.area + Math.min(L.width, L.height);
      });
      if (smaller.length) {
        const score = (x) => short ? -x.layout.space.space : x.layout.space.area;
        const next = smaller.reduce((a, b) => score(b) < score(a) ||
          (score(b) === score(a) && b.layout.finalCost < a.layout.finalCost) ? b : a);
        const other = (yield* crop(next)).best;
        if (carveWinner(winner, [other], choose, lanky, target) === other &&
            (carvedDelivery(other.layout) || verifyOriginal(other.layout, opt))) winner = other;
      }
    }
    return swap ? yield* trySwap(winner) : winner;
  };

  return { crop, settle };
}
