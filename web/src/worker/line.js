// 网页后台（web/src/worker.js）的一段：有带产线从头排到能交：高纬度太高的压一压或跨线。
import { spreadSorterLoad } from '../../../src/plan/calculate.js';
import { preferCross } from '../../../src/plan/height-search.js';
import { worthSpreading } from '../../../src/plan/sorter-advice.js';
import { CROSS_ROWS, CROSS_TIME, SORTER_REMAIN_MS, SQUASH_ASPECT, SQUASH_KEEP, SQUASH_SPREAD } from '../../../src/plan/tuning-live.js';
import { crossRun } from './cross.js';
import { estimateSeconds } from './estimate.js';
import { withLimits } from './heir.js';
import { aspectCap, beltZoneOf, crossStations, effortOf, fitLine, lineInput, plannedCalc, roundsOf } from './params.js';
import { planOne } from './plan-one.js';
import { CANCELLED, cancelled, previewer, stageMsg, tracked } from './progress.js';
import { hub } from './state.js';
import { engineApply, poolReady } from './threads.js';

/** 有带产线排一张（goalsOf 的 targets、frac）。maxMs：最多排多久，不给照档位的；hopeMs：排这么久还没有一张能用的就不搜了（切得成块的大线，run 接着改切块） */
export async function lineRun(p, id, targets, frac, maxMs = null, hopeMs = null, more = null) {
  const input = lineInput(p, targets, frac);
  engineApply(); // 左栏「Rust 加速」改过：这一份起照新的（要 Rust 时 wasm 还没编好的不等，这一份照 JS）
  const pool = await poolReady();
  if (cancelled.has(id)) return { error: '已取消本轮生成。' }; // 等帮手线程回话的工夫页面已经取消了：不开搜（不然白占着帮手线程，下一次生成要排在它后面）
  const tier = maxMs == null ? effortOf(p) : { ...effortOf(p), timeLimit: Math.min(effortOf(p).timeLimit ?? Infinity, maxMs), untilTarget: { maxMs } };
  const effort = hopeMs == null ? tier : { ...tier, hopeBy: Date.now() + hopeMs };
  const restarts = roundsOf(effort, pool);
  // 网页不切块：大产线切块只在命令行和 tools/exam 里（src/plan/modules.js）
  // 要拆带的中间产物整台凑不齐时给它的生产组多放一两台（src/plan/splitfit.js），估时和规划用同一份
  const calc = plannedCalc(input, p);
  const est = estimateSeconds(calc, tier, p, pool ? pool.size : 1); // 认档位看是不是同一个对象，要给原来那份
  hub.activeId = id;
  const preview = previewer(id, est, restarts, pool ? pool.size : 1, effort.untilTarget?.maxMs ?? null);
  if (pool && preview) pool.onProgress = (task, snap) => preview.take(task, snap);
  const helpers = tracked(pool, id, est, restarts, preview);
  // 每搜完一轮（含没达标接着搜的）报一次
  const fit = (r) => r.feasible && hub.onFit?.(); // 有能用的图了：旁边的切块不用做了（beside.js）
  const onRound = (r) => {
    fit(r);
    self.postMessage({ type: 'progress', id, round: r.round, best: r.space, feasible: r.feasible, target: r.target });
  };
  const t0 = performance.now();
  const ctx = { p, targets, frac, calc, helpers, pool, effort, restarts, id, t0, est };
  // 估出来高过 50 行、也压不下来的，不先排整张，直接跨线（heightSearch: false 关掉）。玩家自己设了长宽比的照旧先排整张：跨线图管不到长宽比，
  // 估高又会估多，1:1 的电磁矩阵 1320 整张刚好 48×48，直接跨线成了 65×45。两区仍走原来的拼接和独立检查，失败再排整张，不重复排两区
  if (p.heightSearch !== false && beltZoneOf(p) === 'high' && (p.station === 'ils' || p.station === 'pls')
      && !aspectCap(p) && (!p.orient || p.orient === 'h') && preferCross(calc, CROSS_ROWS, SQUASH_ASPECT, crossStations(p))) {
    ctx.prior = await tryCross(ctx);
    if (cancelled.has(id)) return { error: CANCELLED };
    if (ctx.prior && !ctx.prior.failed) return { ...ctx.prior, ms: performance.now() - t0 };
    stageMsg(id, '', (performance.now() - t0) / 1000 + (est.search + est.finish) * est.segs);
  }
  let d = await planOne(calc, p, helpers, ctx.effort, restarts, onRound, preview, more);
  // 关了「冗余设计」，实际轨距下分拣器还是送不过来的：照快的分拣器摆，出图还是玩家选的那档，产量少多少由试跑量
  if (p.calcCount && d.feasible === false && d.sorterAdvice && !cancelled.has(id)) d = await planOne(calc, p, helpers, ctx.effort, restarts, fit, null, { ...more, sorter: 2014 });
  fit(d);
  // 实际轨距下仍不够快时（四档都算），只在剩余时限内试一次局部分摊。保留原图直到新图通过全部检查。
  if (!p.calcCount && d.feasible === false && d.sorterAdvice && worthSpreading(d.sorterAdvice, calc.units.length, d.penalties?.map((x) => x.kind)) && !cancelled.has(id) && !(effort.hopeBy < Date.now())) {
    const left = effort.untilTarget.maxMs - (performance.now() - t0);
    const retry = left > SORTER_REMAIN_MS && spreadSorterLoad(calc, d.sorterAdvice.units, d.sorterAdvice.current);
    if (retry) {
      const next = fitLine(retry, p);
      const first = hub.lastLine;
      stageMsg(id, '分拣器不够快，多放几台工厂再排一张', (performance.now() - t0) / 1000 + (est.search + est.finish) * est.segs);
      const trial = await planOne(next, p, helpers, { ...effort, untilTarget: { maxMs: left } }, restarts, fit, null, more);
      if (cancelled.has(id)) return { error: CANCELLED };
      if (trial.feasible && trial.check.ok && trial.validate.ok) {
        d = trial;
        ctx.calc = next;
      } else hub.lastLine = first;
      d.ms = performance.now() - t0;
    }
  }
  if ('prior' in ctx && !d.error) d.ms = performance.now() - t0;
  // 高纬度：高于 50 行的贴不进 46.8° 线以南那条带，压一压或出跨线图（tallHigh）
  if (beltZoneOf(p) !== 'high' || d.error || !(d.metrics.height > CROSS_ROWS) || cancelled.has(id)) return d;
  return tallHigh(d, ctx);
}

// 用户 12/10：「现在高纬度就直接改成你做的这个方案」（方案写在 docs/decisions.md）。选高纬度时先照常排一张（图高不封顶）：
// 不高于 50 行的照旧。高于 50 行的贴不进 46.8° 线以南那条带（28.8°~46.8°），只能贴在赤道附近，这时估一下压到 50 行以内会拉多长：
// 不太长就封 50 行再排一张，排得下、长宽比守得住就用它；不然出跨线图（线南最多 50 行、线北最多 25 行，两块一样长）。
// 跨线也不成的照旧出那张高的，写清只能贴在赤道附近
/** 高纬度排出来高于 50 行的（d：describePlan 的结果）：压到 50 行或跨线，都不成出 d、写上只能贴在赤道附近（tall） */
async function tallHigh(d, ctx) {
  const { p, calc, helpers, effort, restarts, id, t0, est } = ctx;
  const ms = () => performance.now() - t0;
  // 「继续优化」接着的那张（planOne 记的）：压 50 行那张没用上、照旧出高的这张时退回这张
  const first = hub.lastLine?.id === id ? hub.lastLine : null;
  const tall = { width: d.metrics.width, height: d.metrics.height };
  const cap = aspectCap(p) ?? SQUASH_ASPECT;
  const keep = aspectCap(p) ?? SQUASH_KEEP;
  const used = () => ms() / 1000;
  const one = (est.search + est.finish) * est.segs;
  if (((tall.width * tall.height) / CROSS_ROWS ** 2) * SQUASH_SPREAD <= cap) {
    stageMsg(id, '图太高，排矮一点再试', used() + one);
    const s = await planOne(calc, p, helpers, effort, restarts, null, null, { maxHeight: CROSS_ROWS, maxAspect: cap });
    if (cancelled.has(id)) return { error: CANCELLED };
    const m = s.metrics;
    const why = s.error ? s.error : !s.feasible ? '不可行' : !s.check.ok ? `检查没过：${s.check.errors[0] ?? ''}` : m.height > CROSS_ROWS ? `还有 ${m.height} 行` : Math.max(m.width / m.height, m.height / m.width) > keep ? `长宽比超过 ${keep}` : null;
    console.info(`[dsp-handcraft] 高纬度：图 ${tall.width}×${tall.height} 太高，压到 50 行以内${s.error ? '' : ` 排成 ${m.width}×${m.height}`}，${why ? `不用（${why}）` : '用这张'}`);
    if (!why) return { ...withLimits(s, { squash: { from: tall } }), ms: ms() };
    if (first) hub.lastLine = first;
  }
  // 跨线图的两块要接物流站（块间物品之外的原料、产物进出站）；不接站的线不跨
  let c = null;
  if (p.station) {
    c = 'prior' in ctx ? ctx.prior : await tryCross(ctx);
    if (cancelled.has(id)) return { error: CANCELLED };
    if (c && !c.failed) {
      // 出了跨线图：「继续优化」不接着整张那份搜，后台记着的那张清掉（交图时另记，judge.js 的 handed）
      if (hub.lastLine?.id === id) hub.lastLine = null;
      return { ...c, ms: ms(), cross: { ...c.cross, from: tall } };
    }
  }
  return { ...withLimits(d, { tall: { rows: tall.height, ...(c?.failed ? { cross: c } : null) } }), ms: ms() };
}

async function tryCross(ctx) {
  const { id, t0, est } = ctx;
  const one = (est.search + est.finish) * est.segs;
  stageMsg(id, '图太高，分成南北两块', (performance.now() - t0) / 1000 + one * CROSS_TIME);
  try {
    return await crossRun(ctx);
  } catch (e) {
    if (!cancelled.has(id)) console.warn('[dsp-handcraft] 跨线图出错：', e);
    return null;
  }
}
