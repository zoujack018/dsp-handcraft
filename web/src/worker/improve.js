// 网页后台（web/src/worker.js）的一段：继续优化。
import { canPlanMore, planLineAsync, planMoreAsync } from '../../../src/plan/index.js';
import { IMPROVE_MS, IMPROVE_RESTARTS, MORE_FOLDED, MORE_LONG_MS, MORE_RELAY } from '../../../src/plan/tuning-live.js';
import { foldable } from './fold.js';
import { cancelled, stopped } from './progress.js';
import { checkMore, checkWhole, lookOf } from './recheck.js';
import { redraw } from './redraw.js';
import { hub } from './state.js';
import { engineApply, poolReady } from './threads.js';

export async function improve(id, ms) {
  const m = hub.lastLine;
  if (m?.redraw) return redraw(id, ms, m);
  if (!m || !canPlanMore(m.plan)) return { none: true };
  m.undo = null; // 页面能再点，说明上一次的结果它收下了（取消了的话 cancel 先到、已经退回去了）
  const restart = m.d.ms < IMPROVE_MS / IMPROVE_RESTARTS;
  const until = ms == null; // 没进步就一直搜，页面点「停下」才收；测试给了 ms 的到点就交
  ms ??= restart ? IMPROVE_MS : MORE_LONG_MS;
  self.postMessage({ type: 'progress', id, est: ms / 1000 });
  engineApply(); // 同 run()
  const pool = await poolReady();
  if (cancelled.has(id)) return { error: '已取消本轮生成。' };
  hub.activeId = id;
  if (pool) pool.onProgress = null; // 不出实时预览
  if (m.ready) {
    // 交的是备选叠的（judged 的 swap）：从做完的那张接着搜。线程池用现在这个，出图时那个可能已经关了；做不成就从没做完的样子搜
    const whole = await m.ready(pool).catch(() => null);
    if (cancelled.has(id) || hub.lastLine !== m) return { error: '已取消本轮生成。' };
    if (whole) m.plan = whole;
    if (whole || !stopped.has(id)) m.ready = null; // 点「停下」弄断的，下次再做
  }
  const onRound = (r) => self.postMessage({ type: 'progress', id, round: r.round, best: r.space, feasible: r.feasible, tried: r.tried, over: r.over });
  const halted = () => cancelled.has(id) || stopped.has(id) || hub.lastLine !== m;
  // 排法 → 页面上那张的结果。页面要显示哪张只照规划器手上的排法从这里取，两边错不开
  const pages = new WeakMap([[m.plan.layout, m.d]]);
  const accept = async (list, best, room) => {
    const got = await checkMore(list, { m, now: pages.get(best.layout), pool, halted, room: (x) => room(x ?? best), strict: !!whole });
    if (got) pages.set(got.next.layout, got.d);
    return got?.next ?? null;
  };
  // 重排的一整回照首次出图那样叠完再比（MORE_FOLDED）。不叠带的照旧先看平铺的大小
  const whole = MORE_FOLDED && pool && foldable(m.p) ? {
    relay: MORE_RELAY,
    start: (calc, o) => planLineAsync(calc, o, pool),
    whole: async (plan, best, room) => {
      let got = null;
      try {
        got = await checkWhole(plan, { m, id, now: pages.get(best.layout), pool, halted, room: () => room(best) });
      } catch (e) {
        if (!halted()) console.warn('[dsp-handcraft] 这一回没查成，接着搜：', e);
      }
      if (got) pages.set(got.next.layout, got.d);
      return got?.next ?? null;
    },
    look: (x) => pages.has(x.layout) ? lookOf(pages.get(x.layout)) : null,
  } : null;
  let next;
  const hold = {};
  try {
    next = await planMoreAsync(m.plan, { ms, restart, until, hold, onRound, accept, ...whole, cancelled: halted }, pool);
  } catch (e) {
    if (cancelled.has(id)) return { error: '已取消本轮生成。' };
    if (!stopped.has(id)) return { error: e.message };
  }
  // 页面点了「停下」：手上这段不等，交到这时为止最好的
  if (stopped.has(id) && !cancelled.has(id) && hub.lastLine === m) {
    next = hold.finish();
    next.improve.stopped = true;
  }
  if (cancelled.has(id) || hub.lastLine !== m) return { error: '已取消本轮生成。' };
  // 结果和取消可能交错，迟到的 cancel 也要能连图和种子一起退回去。
  m.undo = { id, plan: m.plan, d: m.d, n: m.n };
  m.n++;
  const improve = { ...next.improve, n: m.n };
  const to = pages.get(next.layout);
  if (m.d.folded || to.folded) { // 规划器记的是没叠的那两张，换成页面上看到的
    const pair = (f) => [m.d, to].map((x) => f(x.metrics));
    const [from, now] = pair((x) => x.space.space);
    Object.assign(improve, { from, to: now, area: pair((x) => x.area), belts: pair((x) => x.belts), size: pair((x) => [x.width, x.height]) });
  }
  m.plan = next; // 没换时也要记：种子接着往后编（下一次不重复这一次搜过的）
  // 没换：只回 improve，页面只改状态栏（不再把整份结果克隆一遍）
  if (!improve.changed) return { improve };
  m.d = { ...to, ms: m.d.ms };
  return { ...m.d, improve };
}
