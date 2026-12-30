// 一次 planFrame 第一段以后接着搜：没达标的加重面积再搜，网页的一直搜到达标、没进展或到时间。
import { item, realItem } from '../gamedata.js';
import { hardOf } from './frame-control.js';
import { OUT_LANES } from './layout/belts.js';
import { softKind } from './layout/score.js';
import { productCapOf } from './route.js';
import { PILE_LADDER, PLAN_HEADROOM_MS, PLAN_PENALTY_REMAIN, PLAN_SPACE_GAIN, PLAN_WAIT_HARD, PLAN_WAIT_OK, PLAN_WAIT_SPRAY } from './tuning-live.js';

/** 原油精炼厂：有它的大线，自动集装机没地方放时先等几段再拆带（relay.pile） */
const REFINERY = 2308;
/** 集装机放不下的那几种物品：真号 → 流量最大的那条带每分钟运多少 */
function shortItems(L) {
  const out = new Map();
  for (const ch of L.chains) {
    const id = realItem(ch.itemId);
    if (!L.stackShort.includes(`${item(id).name}（有一段`)) continue;
    for (const q of ch.parts) if (q.seg != null) out.set(id, Math.max(out.get(id) ?? 0, L.segments[q.seg].rate));
  }
  return out;
}

/** 接着搜的两段循环。frame：planFrame 共用的东西 */
export function frameRounds(frame) {
  const { calc, options, graph, strip, routeOptions, big, pileAuto, effectiveTargetSpace, lanky, carving, choose, originalSpace, needsRetry, deadline,
    retrySearch, beginOf, ctx, markPile, finishSearch, dropPre, startNext, settle, pushUp, hopeLost, handNow, handBack, hopeless, repriced, met,
    stopAt, segCap, untilSearch } = frame;

  // 集装机放不下（一条带要的集装机太多，比如集装分拣器没研究改良时）：最好那张只因为这个不可行（L.stackShort，别的硬罚项都没有）时，
  // 后面各段放不下的那几种产物一条带按 PILE_LADDER[i] 台集装机够得着的排（route.js 的 pileItems，超了拆带），还是放不下再往下一级。
  // 只在这时才改、只改放不下的那几种：中途有工厂取料的长带过集装机排得下，拆了带通道轨道常不够。routeOptions 写明了 pileModel、关了集装机的照写明的。
  // 一条都不拆的那一档跳过（只比单条带的运力多一点时，前两档都这样）
  // 有精炼厂的大线，每个内核头几段（relay.pile）先不拆，照原样接着搜：集装机贴着精炼厂会红（game-rules 第 98 条），放不下多半只是这张恰好没留出地方，拆了更挤、更排不成。
  // 别的线马上拆：带子上全是出料的，再搜也没地方（108 台的铁块、120 台的磁线圈等着只会慢一倍）
  let pileHold = big && graph.groups.some((g) => g.factoryId === REFINERY) ? options.relay?.pile ?? 0 : 0;
  /**
   * 大跨线图往对面那块送的料（westItems）：退到 PILE_LADDER[k] 这一档，这种料一共要拆成几条带。每条带都剩一点零头要送，
   * 超过 OUT_LANES 条就收不拢、两块接不起来，不许退到那一档。别的料、别的图返回 0（不管）
   */
  const sentBy = (id, k) => {
    if (!options.dense || !routeOptions.westItems?.some((it) => realItem(it) === id)) return 0;
    const cap = productCapOf({ ...routeOptions, pileModel: PILE_LADDER[k], ...(PILE_LADDER[k] ? null : { pilers: false }) });
    let most = 0;
    for (const f of graph.items.values()) if (realItem(f.itemId) === id && f.consumers.some((c) => c.to === 'OUT')) most = Math.max(most, Math.ceil(f.rate / cap - 1e-6));
    return most;
  };
  /** 这几种产物（编号 → 一条带的量）一条带少叠一档 */
  const pileDown = (want) => {
    const now = new Map(routeOptions.pileItems);
    for (const [id, rate] of want) {
      let k = PILE_LADDER.indexOf(now.get(id)) + 1;
      while (k < PILE_LADDER.length - 1 && productCapOf({ ...routeOptions, pileModel: PILE_LADDER[k] }) >= rate) k++;
      if (k < PILE_LADDER.length && sentBy(id, k) <= OUT_LANES) now.set(id, PILE_LADDER[k]);
    }
    if (now.size) routeOptions.pileItems = [...now];
  };
  const told = new WeakSet(); // 跨线的块：已经照它退过一档的图
  const relaxPile = () => {
    const L = frame.pick.layout;
    if (strip) {
      // 跨线图的一块总是几样一起差着，等不到「只差集装机」：这几段里有放不下集装机的就退一档
      if (!pileAuto || frame.finished.some((x) => x.layout.feasible)) return;
      const want = new Map();
      for (const { layout } of frame.finished) {
        if (!layout.stackShort || told.has(layout)) continue;
        told.add(layout);
        for (const [id, rate] of shortItems(layout)) want.set(id, Math.max(rate, want.get(id) ?? 0));
      }
      pileDown(want);
      return;
    }
    if (!pileAuto || L.feasible || !L.stackShort || L.sprayMissed) return;
    if (pileHold-- > 0) return;
    // 细长（lanky）和长宽比一样不挡：它不是集装机的事，也不因它放宽（上面先看 stackShort）。差几台供电也不挡：换个排法多半就有了
    if (!L.penalties.every((x) => (x.kind === 'belt' && x.msg === L.stackShort) || softKind(x.kind) || x.kind === 'lanky' || x.kind === 'power')) return;
    pileDown(shortItems(L));
  };
  // 每段搜完报给 onRound（网页的进度条、考卷的逐段记录）：罚分合计、还剩几处毛病、是否太细长只给考卷分析「什么时候该认输」用
  const roundInfo = () => ({ round: frame.rounds, space: frame.pick.layout.space.space, feasible: !!frame.pick.layout.feasible, width: frame.pick.layout.width, height: frame.pick.layout.height, target: effectiveTargetSpace, pen: frame.pick.layout.penalties.reduce((a, x) => a + (x.amount ?? 0), 0), faults: hardOf(frame.pick.layout).length, lanky: lanky(frame.pick.layout) });
  // 头一段因提前重走或裁剪过线且占地里地面带比其余建筑还多，仍按原预算多看一段。
  // 是否多搜看有效目标。未裁的冠军本来就达标的不额外搜。始终保留已经达标的图。
  const beltHeavy = () => {
    if (!carving() || !frame.pick.layout.feasible || lanky(frame.pick.layout)) return false;
    const { space, exBelt } = frame.pick.layout.space;
    if (space < effectiveTargetSpace || 2 * exBelt >= space) return false;
    const ref = choose(frame.finished, true);
    return originalSpace(ref.layout).space < effectiveTargetSpace;
  };

  /** 没达标：面积加重再搜，最多 retries 段。要交给主干内核的返回 handBack() 那份，不然返回 null */
  const retryRounds = function* (retries) {
    const keep = retries && beltHeavy() ? frame.pick : null;
    for (let k = 0; !frame.stalled && k < retries && ((k === 0 && keep) || needsRetry(frame.pick.layout)) && (!deadline || deadline - Date.now() > PLAN_HEADROOM_MS); k++) {
      const next = retrySearch(k, frame.aw, frame.pick);
      frame.aw = next.aw;
      const ro = next.o.routeOptions;
      const again = yield { kind: 'search', graph, options: next.o, ...beginOf(ro, ctx(frame.aw)) };
      frame.lastSk = again.skeletons ?? null;
      const more = markPile(yield* finishSearch(again, ro, ctx(frame.aw), frame.finished, { loop: 'retry', k }), ro.pileItems);
      frame.finished = dropPre([...frame.finished, ...more, ...frame.holdIf(again, more)]);
      yield* startNext({ loop: 'retry', k });
      frame.pick = yield* settle(frame.finished, frame.pick);
      if (keep && (!frame.pick.layout.feasible || lanky(frame.pick.layout) || frame.pick.layout.space.space < effectiveTargetSpace)) frame.pick = keep;
      if (frame.pick.layout.unattached) frame.unattached++;
      relaxPile();
      pushUp(frame.pick.layout);
      frame.rounds++;
      options.onRound?.(roundInfo());
      if (!hopeLost(frame.pick.layout) && handNow()) return handBack();
      if (hopeless(frame.pick.layout)) {
        frame.stalled = true;
        break;
      }
    }
    return null;
  };

  /** 还没达标就一直搜（网页的三档用）。返回值同 retryRounds */
  const untilRounds = function* () {
    // 没达标接着搜（网页的三档用）：照上面搜完还没达标（不可行或利用率不到目标），换种子、面积权重继续加倍（封顶 16）再搜，
    // 直到达标或到 untilTarget.maxMs，达没达标写在 targetMet 里。没进展就停（利用率卡住时不然会一直搜到时间上限）：
    // 每多搜一段看最好那张有没有进步（变可行，或利用率至少提高 PLAN_SPACE_GAIN）。连续没进步就交出最好那张（stalled）
    // 还不可行时「进步」看罚分合计降没降（降到先前的 PLAN_PENALTY_REMAIN 以下），不看利用率——不可行的图越排越密没用
    const penOf = (L, q) => L.penalties.reduce((a, x) => a + (x.amount ?? 0), 0) + repriced(L, q, null);
    const patience = (L) => {
      if (!L.feasible) return options.untilTarget.patienceInfeasible ?? options.relay?.wait ?? PLAN_WAIT_HARD;
      // 喷涂要留直带，重试后差距仍大于 PLAN_SPACE_GAIN 时按 PLAN_WAIT_SPRAY 等待。接近目标或还太细长的照旧。
      const far = calc.spray?.items?.length && !lanky(L) && L.space.space + PLAN_SPACE_GAIN < effectiveTargetSpace;
      return options.untilTarget.patience ?? (far ? PLAN_WAIT_SPRAY : PLAN_WAIT_OK);
    };
    const state = (L, space = L.space, q = null) => ({ feasible: !!L.feasible, space: space.space, pen: penOf(L, q) });
    const better = (now, old) => (!now.feasible && !old.feasible ? now.pen <= old.pen * PLAN_PENALTY_REMAIN - 1e-9 : (now.feasible && !old.feasible) || (now.feasible === old.feasible && now.space >= old.space + PLAN_SPACE_GAIN));
    // 裁过的图起点高，原图还在一段段变好时它可能看着没动。裁的时候两张都看，哪张有进步都接着搜，不比不裁时早收手
    const uncut = () => (carving() ? ((L) => state(L, L.feasible ? originalSpace(L) : L.space))(choose(frame.finished, true).layout) : null);
    let best = state(frame.pick.layout, undefined, frame.pick.push);
    let bestUncut = uncut();
    let still = 0;
    // maxSegments：整次规划最多搜几段（含第一段），按段数收手、和机器快慢无关（tools/exam 用；网页不传，按时间）
    for (let k = 1; !met(frame.pick.layout) && stopAt - Date.now() > PLAN_HEADROOM_MS && frame.rounds < segCap; k++) {
      if (still >= patience(frame.pick.layout)) {
        frame.stalled = true;
        break;
      }
      const next = untilSearch(k, frame.aw, frame.pick, still);
      frame.aw = next.aw;
      const o = next.o;
      const pm = routeOptions.pileItems;
      const again = yield { kind: 'search', graph, options: o, ...beginOf(o.routeOptions, ctx(frame.aw)) };
      frame.lastSk = again.skeletons ?? null;
      const more = markPile(yield* finishSearch(again, o.routeOptions, ctx(frame.aw), frame.finished, { loop: 'until', k, still, patience }), pm);
      frame.finished = dropPre([...frame.finished, ...more, ...frame.holdIf(again, more)]);
      yield* startNext({ loop: 'until', k, still, patience });
      frame.pick = yield* settle(frame.finished, frame.pick);
      if (frame.pick.layout.unattached) frame.unattached++;
      relaxPile();
      pushUp(frame.pick.layout);
      frame.rounds++;
      options.onRound?.(roundInfo());
      if (!hopeLost(frame.pick.layout) && handNow()) return handBack();
      if (hopeless(frame.pick.layout)) {
        frame.stalled = true;
        break;
      }
      const now = state(frame.pick.layout, undefined, frame.pick.push);
      const nowUncut = uncut();
      const up = better(now, best);
      const upUncut = nowUncut && better(nowUncut, bestUncut);
      if (up) best = now;
      if (upUncut) bestUncut = nowUncut;
      still = up || upUncut ? 0 : still + 1;
    }
    return null;
  };

  return { relaxPile, retryRounds, untilRounds };
}
