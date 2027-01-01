// 网页后台（web/src/worker.js）的一段：继续优化跨线图。
// 两块是分头排、再把带子接起来的，不能像普通的图那样接着手上这张搜：换种子整张重排，叠带、试跑都做完，更小、两块没更不齐、产量也不少才换。
// 5 道一百台上下的题各存 6 个种子，轮流当头一张，接着换另外 5 个：占地加带子平均再小 4%～8%（12/29）
import { whyNotRedraw, whyNotRun } from '../../../src/plan/pick.js';
import { CALM_UPTO, IMPROVE_MS, IMPROVE_RESTARTS, MORE_LONG_MS, RETRY_HARD } from '../../../src/plan/tuning-live.js';
import { CROSS_TOL } from '../../../src/plan/tuning.js';
import { crossArea, spaceOf } from '../sheet-area.js';
import { BAD, falls, mark, tested } from '../checks.js';
import { crossRun } from './cross.js';
import { crossWide } from './describe.js';
import { flowLook, lampOf, longer, noRun } from './flow.js';
import { judged } from './judge.js';
import { effortOf, layoutCost, roundsOf } from './params.js';
import { CANCELLED, cancelRun, cancelled, skipped, stopped } from './progress.js';
import { calmAs, steadyAs } from './recheck.js';
import { hub } from './state.js';
import { engineApply, poolReady } from './threads.js';

/** 第几个种子：「换个排法」用的是前面那些，不排重样的；换过排法的再优化，也不从同一批试起。乘上 AGAIN_SEED 不能超过 32 位 */
const seedAt = (again, tries) => 100 + ((again * 50 + tries) % 1900);
const beltsOf = (d) => d.cells.belts;
/** 两块合起来的外框、宽的那块是窄的几倍（线北一格更宽，照线南的格算；CROSS_TOL 以内算一样齐） */
function frameOf({ south, north }) {
  const wide = north.x * crossWide(), width = Math.max(south.x, wide);
  return { frame: width * (south.y + north.y), uneven: Math.max(width / Math.min(south.x, wide), CROSS_TOL) };
}
/** 挑图要的几个数（src/plan/pick.js 的 whyNotRedraw） */
const sizeOf = (d, p) => ({ area: crossArea(d.cross), ...frameOf(d.cross), long: d.cross.long, dry: d.cross.warper?.notes?.length ?? 0, cost: layoutCost(d, p) });
const runOf = (d) => ({ falls: falls(d), tested: tested(d), lack: d.checks?.carry.is === BAD, share: d.flow?.share });
/** 这张不换：记一句原因 */
const pass = (d, why) => skipped('继续优化', d, why);

/** 手上这张（m，judge.js 的 yieldGuard 记的）接着找更小的。同 improve：找到了到 ms 就交，没找到一直找，点「停下」才收；测试给了 ms 的到点就交 */
export async function redraw(id, ms, m) {
  m.undo = null;
  const until = ms == null, t0 = performance.now(), spent = () => performance.now() - t0;
  ms ??= m.d.ms < IMPROVE_MS / IMPROVE_RESTARTS ? IMPROVE_MS : MORE_LONG_MS;
  self.postMessage({ type: 'progress', id, est: ms / 1000 });
  engineApply();
  const off = () => cancelled.has(id) || hub.lastLine !== m, halted = () => off() || stopped.has(id);
  const first = m.d, had = m.redraw.tries;
  let best = first;
  do {
    const got = await another(m, best, id, halted).catch((e) => {
      if (!halted() && e.message !== CANCELLED) console.warn('[dsp-handcraft] 这一次没排成，换个种子接着：', e);
    });
    await new Promise((go) => setTimeout(go)); // 没有帮手线程时让「停下」「取消」进得来
    if (off()) break;
    if (got) best = got;
    self.postMessage({ type: 'progress', id, round: m.redraw.tries - had, best: spaceOf(best), feasible: true });
  } while (!halted() && (spent() < ms || (until && best === first)));
  if (off()) {
    m.redraw.tries = had;
    return { error: CANCELLED };
  }
  m.undo = { id, d: first, n: m.n, redraw: { ...m.redraw, tries: had } };
  m.n++;
  const pair = (f) => [first, best].map(f), [from, to] = pair(spaceOf);
  const improve = { changed: best !== first, n: m.n, ms: spent(), segments: m.redraw.tries - had, from, to, area: pair((d) => crossArea(d.cross)), belts: pair(beltsOf), ...(stopped.has(id) ? { stopped: true } : null) };
  if (!improve.changed) return { improve };
  m.d = best;
  return { ...best, improve };
}

/** 换个种子排一张：比 now 好、产量不比它少的返回，不然是 undefined */
async function another(m, now, id, halted) {
  const { p, targets, frac } = m.redraw, rid = `${id}：重排 ${++m.redraw.tries}`;
  const pool = await poolReady(), effort = effortOf(p), q = { ...p, monitorIP: m.p.monitorIP, again: seedAt(p.again || 0, m.redraw.tries) };
  if (halted()) return;
  hub.retry = { id, rid };
  hub.activeId = rid;
  // 有的种子卡很久：比头一张慢出一截就换下一个
  const timer = setTimeout(() => cancelRun(rid), Math.max(IMPROVE_MS, m.d.ms * RETRY_HARD));
  try {
    const next = await crossRun({ p: q, targets, frac, pool, effort, restarts: roundsOf(effort, pool), id: rid });
    if (next.failed || cancelled.has(rid)) return;
    const { d, flow } = await judged(next, q, rid), lean = p.calcCount;
    if (cancelled.has(rid)) return;
    const big = whyNotRedraw(sizeOf(d, p), sizeOf(now, p));
    if (big) return pass(d, big);
    mark(d, flow, { why: flow ? '' : noRun(d, q), lean });
    const no = whyNotRun(runOf(d), runOf(now));
    if (no) return pass(d, no);
    if (falls(d)) { // 都不够：比长时间的产量
      const steady = await steadyAs(d, flow, now.flow, p, { helpers: pool, off: () => cancelled.has(rid) });
      if (!steady) return;
      mark(d, steady, { lean });
    }
    const seen = tested(d) && !falls(d) && await flowLook(d, p, CALM_UPTO), { from } = m.d.cross;
    if (cancelled.has(rid) || !calmAs(d, seen, now)) return;
    if (seen) d.flow = longer(d.flow, seen.runs);
    Object.assign(d, lampOf(d, seen));
    if (cancelled.has(rid)) return;
    return { ...d, ms: m.d.ms, ...(m.d.kept ? { kept: m.d.kept } : null), cross: { ...d.cross, ...(from ? { from } : null) } };
  } finally {
    clearTimeout(timer);
    if (hub.retry?.rid === rid) hub.retry = null;
    if (hub.activeId === rid) hub.activeId = id;
  }
}
