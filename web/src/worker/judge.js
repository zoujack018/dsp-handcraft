// 网页后台（web/src/worker.js）的一段：出好的一张够不够：叠带、试跑，不够换一张、再排。
import { planSpares } from '../../../src/plan/index.js';
import { RETRY_HARD, RETRY_SPARE } from '../../../src/plan/tuning-live.js';
import { tighten } from './cross-fold.js';
import { flowOf, retryMs } from './flow.js';
import { foldRun, foldedResult } from './fold.js';
import { lineRun } from './line.js';
import { withBelts } from './params.js';
import { CANCELLED, cancelRun, cancelled, stageMsg } from './progress.js';
import { runnerUp } from './runner.js';
import { hub } from './state.js';

// 用户 12/23：「两招都用」。先换一张，还不够就按多 5% 的量再排（图上写的还是要的数）；都不够就在第一张和再排的那张里出产得多的，页面写实际能产多少。
// 换的那张从同一次搜索里没挑中的候选里找（runnerUp），不从头重排：49 条产不够的线，从头换种子重排救回 14 条，这样救回 21 条，用时四分之一（docs/decisions.md）
const OTHER_STAGE = '产量不够，换一张再排';
const RETRY_STAGE = '产量不够，多留点余量再排';

/** 叠带，叠好的更小、产量也够就用叠好的；不然试跑平铺的，不够就从没挑中的里找一张够的，找不到还交这张。返回 { d, flow, line }，line 是「继续优化」接着的那张 */
async function judged(d, p, id, onStart) {
  const line = hub.lastLine?.d.blueprint === d.blueprint ? hub.lastLine : null; // 跨线图没有：后台记着的是另一张
  const cross = await tighten(d, p, id); // 跨线图的叠带另有一套
  if (cancelled.has(id)) return { d, flow: null, line };
  if (cross) return { d: cross, flow: cross.flow, line };
  const spares = planSpares(line?.plan); // 够了就用不着，在这里放掉
  let going = null;
  const flat = (run) => (going ??= flowOf(d, p, undefined, run));
  const plies = await foldRun(d, p, id, line && spares, flat);
  if (cancelled.has(id)) return { d, flow: null, line };
  const swap = (one) => {
    const x = foldedResult(d, p, one);
    // 备选重走、裁剪完的样子只有「继续优化」用得着（ready），点了再做：现在做要堵住这个线程十来毫秒，叠带、试跑的回话都得等
    return x && { d: x, flow: x.flow, line: line && { ...line, plan: one.from.plan, ready: one.from.ready, d: x } };
  };
  const folded = swap(plies.best);
  if (folded) return folded;
  const flow = await (plies.best ? flowOf(d, p) : flat()); // 叠好的图用不上：先派的那几份已经扔了，重新试跑
  const mine = { d, flow, line };
  if (!flow || flow.ok || cancelled.has(id)) return mine;
  let other = null;
  try {
    other = await runnerUp(d, p, id, line, spares, onStart);
  } catch (e) {
    if (!cancelled.has(id)) console.warn('[dsp-handcraft] 换一张出错：', e); // 手上这张还在，不能跟着丢
  }
  console.info(`[dsp-handcraft] 试跑只出到 ${Math.round(mine.flow.share * 1000) / 10}%，${OTHER_STAGE}：${other ? '够了' : '没有够的'}`);
  // 怎么换都不够：叠好的不比平铺的少产，就交叠好的
  // 产得一样多的，占地加带子不更小就不换
  const { near } = plies;
  const small = near && withBelts(near.r.w * near.r.h, near.r.stats.belts) < withBelts(d.metrics.width * d.metrics.height, d.metrics.belts);
  return other ?? ((near && (near.r.share > flow.share || (near.r.share === flow.share && small)) && swap(near)) || mine);
}

/** 出好的一张（d，lineRun 的结果）试跑，产不够就换一张、再不够就多留余量再排。结果多一个 flow */
export async function yieldGuard(d, p, id, targets, frac) {
  const t0 = performance.now() - (d.ms ?? 0);
  // 已经有一张能用的了：页面别再计时弹「还没排完」（app.js 见到 drawn 停表）
  if (!d.error && d.feasible && d.check?.ok && !cancelled.has(id)) self.postMessage({ type: 'progress', id, drawn: true });
  const est = (ms) => (performance.now() - t0 + ms) / 1000;
  let best = cancelled.has(id) ? { d, flow: null } : await judged(d, p, id, () => stageMsg(id, OTHER_STAGE, est(d.ms / 3), true));
  if (cancelled.has(id)) return { error: CANCELLED };
  if (!best.flow) return best.d === d ? d : { ...best.d, ms: performance.now() - t0 };
  if (!best.flow.ok && hub.engineWant === 'rust') { // 半路关了「Rust 加速」：再排也量不出好坏
    await new Promise((go) => setTimeout(go)); // 没有帮手线程时让取消的消息进得来
    if (cancelled.has(id)) return { error: CANCELLED };
    const ms = retryMs(d.ms);
    const q = { ...p, spare: RETRY_SPARE };
    const rid = `${id}：${RETRY_STAGE}`;
    hub.retry = { id, rid };
    const timer = setTimeout(() => cancelRun(rid), ms * RETRY_HARD);
    stageMsg(id, RETRY_STAGE, est(Math.min(d.ms, ms * RETRY_HARD)), true);
    let got = null;
    try {
      const next = await lineRun(q, rid, targets, frac, ms);
      clearTimeout(timer);
      if (!cancelled.has(rid) && !(next.tall && !d.tall)) got = await judged(next, q, rid);
    } catch (e) {
      if (!cancelled.has(rid)) console.warn('[dsp-handcraft] 再排出错：', e); // 第一张还在，不能跟着丢
    }
    clearTimeout(timer);
    // 取消以后页面可能已经开排下一张：只收自己的
    if (hub.retry?.rid === rid) hub.retry = null;
    if (hub.activeId === rid) hub.activeId = id;
    if (cancelled.has(id)) return { error: CANCELLED };
    console.info(`[dsp-handcraft] 试跑只出到 ${Math.round(best.flow.share * 1000) / 10}%，${RETRY_STAGE}：${got?.flow ? `${Math.round(got.flow.share * 1000) / 10}%` : '不能用'}`);
    if (got?.flow && got.flow.share > best.flow.share) best = got;
  }
  hub.lastLine = best.line; // 「继续优化」接着页面上这张
  if (hub.lastLine) hub.lastLine.d.flow = best.flow;
  return { ...best.d, ms: performance.now() - t0, flow: best.flow };
}
