// 网页后台（web/src/worker.js）的一段：点「生成蓝图」：认出是哪一种，交给那一段。
import { MOST_ROWS, tooTall } from '../../../src/emit/tall.js';
import { needsGroundLoop } from '../../../src/fractionate/tech.js';
import { LAT_BANDS } from '../../../src/gamedata.js';
import { CUT_SECONDS_FROM, HOPE_MS } from '../../../src/plan/big/worth.js';
import { ahead } from '../../../src/plan/calm.js';
import { EFFORT_ARRAY, FRESH_STEP, FRESH_TIMES, FRESH_WITHIN_MS, ROUND_LANES, WHOLE_MACHINES } from '../../../src/plan/tuning-live.js';
import { BELT_TIME_FACTOR, BELT_TIME_REF_BENCH_MS } from '../limits.js';
import { sprayOf } from '../line-tech.js';
import { wholeOrCut } from './beside.js';
import { bigRun, canRescue, cutHint, ownShape, wantsBig } from './big.js';
import { fractionOptions, fractionRun } from './fraction.js';
import { goalsOf } from './goals.js';
import { yieldGuard } from './judge.js';
import { launchOnly, launchRun } from './launch.js';
import { lineRun } from './line.js';
import { lineInput, plannedCalc, zoneOf } from './params.js';
import { NO_ENGINE, bigReason, lineMachines, plainOf, planetFull } from './planet.js';
import { cancelled, skipped, stageMsg } from './progress.js';
import { hub } from './state.js';
import { helperCount, rustNow } from './threads.js';
import { towerRun } from './tower.js';
import { drawnOk } from './upgrade.js';

const PLAIN_STAGE = '没排成，换个台数再排一张';

/**
 * 点「生成蓝图」。没排成、花的时间又不长的，自己换一组随机数再排，最多 FRESH_TIMES 回：同玩家再点一次「生成蓝图」，不用玩家自己点。
 * 都不成的交头一回那份。排得成的走不到这里，图和用时都不变
 */
export async function run(p, id = 0) {
  const t0 = performance.now(), d = await once(p, id);
  if (!worthAgain(p, d)) return d;
  const rest = () => new Promise((go) => setTimeout(go)); // 没有帮手线程的整回占着线程：两回之间让一下，玩家点的「停下」才进得来
  const { targets, frac } = goalsOf(p), cuts = !p.calcCount && wantsBig(p, targets, frac);
  await rest();
  for (let k = 1, took = performance.now() - t0; k <= FRESH_TIMES && performance.now() - t0 <= FRESH_WITHIN_MS && !cancelled.has(id); k++) {
    const t = performance.now(), before = hub.lastLine;
    skipped('换随机数', '前面的', '没排成', took);
    stageMsg(id, '', null, cuts, !cuts); // 页面从现在起计时；先切块的不计时，切不成改排整条时 again 自己会计
    hub.carried = (t - t0) / 1000;
    let next;
    try {
      next = await once({ ...p, again: (p.again || 0) + FRESH_STEP * k }, id);
    } catch (e) { // 头一回的结果还在，别让这回的错盖掉
      if (!cancelled.has(id)) console.warn('[dsp-handcraft] 换随机数再排出错：', e);
      next = { error: e.message };
    } finally {
      hub.carried = 0;
    }
    if (cancelled.has(id)) return next;
    if (drawnOk(next)) return next.ms > 0 ? { ...next, ms: performance.now() - t0 } : next;
    hub.lastLine = before;
    if (next.full) return next; // 拼起来才知道一个星球放不下：再换也一样，说这句
    if (faults(next) === faults(d)) break; // 两回毛病一模一样：分拣器太慢这类，换多少回都一样
    took = performance.now() - t;
    await rest();
  }
  return d.ms > 0 ? { ...d, ms: performance.now() - t0 } : d;
}
/** 换随机数有没有用：只有「整条产线」的有。一个星球放不下的、代码没下下来的、量数用的不再排 */
function worthAgain(p, d) {
  if (!d || drawnOk(d) || d.full || d.partsFailed || p.big === '1' || p.whole || p.layout === 'tower' || p.layout === 'flat') return false;
  const { targets, frac } = goalsOf(p);
  return !tooWide(p, targets, frac);
}

const faults = (d) => d.error ?? JSON.stringify([d.penalties?.map((x) => x.msg), d.check?.errors]);

/** 排一回。run 在外面管排不成时换随机数 */
export async function once(p, id) {
  if (p.calcCount) p = { ...p, even: false, big: '0', kept: { even: p.even, big: p.big } }; // 关了「冗余设计」：台数照量产计算器的（params.js 的 plannedCalc），别的加台、减台都不做；也不切块，切开每块各凑整台，台数反而更多
  const { targets, frac } = goalsOf(p);
  if (p.layout === 'tower') return towerRun(targets, frac, p);
  if (frac.on && frac.isGoal) {
    if (targets.length > 1) return { error: '重氢选了分馏塔阵列时，目标只能是重氢一种（分馏阵列单独一张蓝图）。可以把别的目标另外生成，重氢设为外部供应。' };
    return fractionRun(targets[0].rate, sprayOf(p).level, fractionOptions(p), p.stationPrefs, !needsGroundLoop(p) && p.fracengine === 'anneal' ? EFFORT_ARRAY[p.effort === 'fine' ? 'fine' : 'normal'] : null, p);
  }
  if (frac.ej.goal) {
    if (targets.length > 1) return { error: launchOnly(frac.ej.goal) };
    return launchRun(frac.ej.goal, targets[0].rate, p);
  }
  const whole = async (hopeMs = null, q = p, low = hopeMs == null) => {
    const calm = q.calm ? null : calmAhead(q, targets, frac);
    if (calm) {
      const t = performance.now(), d = await whole(hopeMs, { ...q, calm }, low);
      if (drawnOk(d) || cancelled.has(id)) return d;
      const used = performance.now() - t, s = await whole(hopeMs, { ...q, calm: [] }, low); // 多放了几台排不成的，照原来的台数再排
      return s?.ms > 0 ? { ...s, ms: s.ms + used } : s;
    }
    const draw = async (cap = null) => yieldGuard(await lineRun(q, id, targets, frac, null, hopeMs, cap), q, id, targets, frac);
    const d = await draw();
    if (d.cross || !(d.metrics?.height > MOST_ROWS) || cancelled.has(id)) return d;
    // 叠带和备选都没压下来。能到点切块的大线交给下面切，其他的（low）限高再排一次。
    if (low) {
      stageMsg(id, '图太高，排矮一点再试');
      const maxWidth = LAT_BANDS[0].cells;
      const s = await draw({ maxHeight: MOST_ROWS, maxWidth });
      if (cancelled.has(id)) return s;
      if (drawnOk(s) && (s.cross || (s.metrics.height <= MOST_ROWS && s.metrics.width <= maxWidth))) return { ...s, ms: (d.ms ?? 0) + (s.ms ?? 0) };
    }
    return { error: tooTall(d.metrics.height) };
  };
  const slow = hub.bench ? Math.min(BELT_TIME_FACTOR[1], Math.max(BELT_TIME_FACTOR[0], hub.bench.ms / BELT_TIME_REF_BENCH_MS)) : 1; // 和页面的 machineFactor 一样
  const t0 = performance.now();
  /** 换一种排法：前面用掉的时间算进预计和用时 */
  const instead = async (job) => {
    const used = performance.now() - t0, before = hub.carried;
    hub.carried = before + used / 1000;
    skipped('换一种排法', '前面的', '没排成', used);
    try {
      const d = await job();
      return d?.ms > 0 ? { ...d, ms: d.ms + used } : d;
    } finally {
      hub.carried = before;
    }
  };
  /** 要多少出多少改过台数、分带的，排不下时换成原来的台数；没改过的给 null */
  const plain = (d) => (drawnOk(d) || cancelled.has(id) ? null : plainOf(p, targets, frac));
  /** 整条线再排一张，页面从现在起计时 */
  const again = (q = p) => {
    stageMsg(id, q === p ? '' : PLAIN_STAGE, null, false, true);
    return instead(() => whole(null, q));
  };
  // 一个星球放不下的不排，预告里已经标红了
  const full = tooWide(p, targets, frac);
  if (full) return { error: full };
  if (wantsBig(p, targets, frac)) {
    const d = await bigRun(p, id).catch((e) => {
      if (e.partsFailed) throw e; // 那块代码没下下来：照样报「请重试」
      return { error: e.message };
    });
    // 切块没排成、整条线又不算太大的，照原来那样整条排。页面这时没在计时，让它从现在起计（clock），到点照样弹窗问
    if (p.big === '1' || !d.error || d.full || cancelled.has(id) || lineMachines(p, targets, frac) >= WHOLE_MACHINES) return d;
    console.info(`[dsp-handcraft] 切块没排成（${d.error}），整条线排一张`);
    const line = await again(), q = plain(line); // 状态栏别停在「拼图」那几个字，预计也换成整条排的
    return q ? again(q) : line;
  }
  if (p.whole && hub.engineWant !== 'rust') return { error: NO_ENGINE };
  if (p.big === '1') return { error: bigReason(p) || '请重试' }; // 到时限改来切块的，切不了：别不计时地从头整条排，让页面弹窗问（beltTimeout）
  // 切得成块的大线，整条排到点还没有一张能用的就不搜了，马上改切块。高纬度的要排好几张，照旧
  const rescue = canRescue(p, targets, frac);
  const machines = rescue && zoneOf(p) !== 'high' ? lineMachines(p, targets, frac) : 0;
  const own = ownShape(p, machines); // 玩家定了长宽比、朝向的：整条排到底，排不成才用切块的
  const large = machines >= CUT_SECONDS_FROM; // 过了点、站又没接上只好退回站列的：大线先切开试，小一点的整条那张就用
  // 小一点的整条多半排得成，别掐早了：帮手不到 8 个的，搜同样多要久几倍，时限跟着放长；wasm 还没到、照 JS 排的不掐
  const room = large ? 1 : rustNow() ? Math.max(1, ROUND_LANES / helperCount()) : null;
  const hope = machines && !own && room ? HOPE_MS * (p.effort === 'fine' ? 2 : 1) * slow * room : null;
  const past = () => hope != null && performance.now() - t0 > hope;
  const good = (d) => drawnOk(d) && !d.tall && !(large && past() && d.metrics?.stationFallback);
  const first = machines ? await wholeOrCut(p, id, () => whole(hope, p, own || !large), good, slow, own) : { d: await whole() };
  if (first.cut) return { ...first.cut, ms: performance.now() - t0 };
  let { d } = first;
  const small = rescue ? null : plain(d); // 切得成块的先切开试
  if (small) d = await again(small);
  const late = past(); // 过了点才交的：多半没搜完
  // 整条排没排成的，切成块再试（十几种成品塞一张图的，整条多半接不上，切开就成）；也不成的照旧报整条排的毛病
  // 高纬度整条排出来高过 50 行、又没跨成线的，那里贴不下，也算没排成
  if (good(d) || cancelled.has(id) || !rescue) {
    first.side?.quit();
    if (!drawnOk(d) && !cancelled.has(id) && canRescue(p, targets, frac, true)) { // 感应塔、2013 分拣器的平常不切块，整条排不成了拿它兜底
      console.info('[dsp-handcraft] 整条线没排成，切成块兜底');
      stageMsg(id, '', null, true); // drawn：页面别再计时
      const cut = await instead(() => bigRun(p, id).catch(() => null));
      if (cut && (cut.full || drawnOk(cut) || cancelled.has(id))) return cut; // full：拼起来才知道一个星球放不下，说这句
    }
    return cutHint(d, p, targets, frac);
  }
  console.info('[dsp-handcraft] 整条线没排成，切成块排');
  stageMsg(id, '', null, true); // drawn：页面别再计时
  const cut = await instead(async () => (await first.side?.finish()) ?? bigRun(p, id).catch(() => null));
  if (cut && (drawnOk(cut) || cancelled.has(id))) return cut;
  if (cut?.full && !drawnOk(d)) return cut; // 切开拼起来才知道一个星球放不下的，说这句，别报整条排的毛病。整条排成了、只是太高的，照旧给那张
  const q = plain(d) ?? (late && !drawnOk(d) ? p : null); // 切块也没排成：换原来的台数；没改过台数的，整条排刚才没搜完就重排
  if (q) return again(q);
  return d.ms > 0 ? { ...d, ms: performance.now() - t0 } : d;
}
/** 头一张就该多放的几台（src/plan/calm.js 的 ahead）：只看只做一种成品的普通产线，和再排的（judge.js 的 calmer）一样 */
function calmAhead(p, targets, frac) {
  if (!p.even || targets.length > 1 || zoneOf(p) === 'high' || hub.engineWant !== 'rust') return null;
  try {
    return ahead(plannedCalc(lineInput(p, targets, frac), p), Number(targets[0].target));
  } catch {
    return null; // 算不出台数的照原来那样报
  }
}
/** 同 planetFull，台数自己算；算不出台数的照旧排，出错照原来那样报 */
function tooWide(p, targets, frac) {
  let machines;
  try {
    machines = targets.every((t) => t.rate > 0) ? lineMachines(p, targets, frac) : 0;
  } catch {
    return '';
  }
  return planetFull(p, machines);
}
