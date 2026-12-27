// 网页后台（web/src/worker.js）的一段：继续优化搜到的新图：叠带、检查、试跑过了才换。
import { foldMs } from '../../../src/plan/fold/clock.js';
import { engineMode } from '../../../src/plan/rust-engine.js';
import { runTask } from '../../../src/plan/tasks.js';
import { CROSS_ROWS, FOLD_ROLL_MORE } from '../../../src/plan/tuning-live.js';
import { FROM, describePlan } from './describe.js';
import { flowMore } from './flow.js';
import { foldTask, foldedResult } from './fold.js';
import { beltZoneOf, withBelts } from './params.js';

/**
 * 继续优化搜出来的几张（list，规划器的结果）挑一张换上：出蓝图、独立检查、叠带、试跑都过了的里面，占地加带子最小的，
 * 一样大看次序，和谁先做完无关。返回 { next 挑中的那张, d 页面要的结果 }，都不行返回 null。
 * 叠带、试跑派给帮手线程，几张同时做；这个线程只出蓝图、查，一张一让，点「停下」「取消」（halted）才进得来。停了的不等，交查完的里面最好的。
 * now 是页面上那张；room(手上过了的那张)：再查一张最多给几毫秒，0 是不查了
 */
export async function checkMore(list, { m, now, pool, halted, room }) {
  const size = ({ layout: L }) => L.width * L.height + L.belts;
  const rest = [...list].sort((a, b) => size(a) - size(b)).map((next, i) => ({ next, i })); // 小的先查
  let best = null;
  const before = (a, b) => (costOf(a.d) - costOf(b.d) || a.i - b.i) < 0;
  // 一次只轮到一张：前一张的蓝图出完才定下一个零秒闹钟，排在中间到的消息后面
  let turn = Promise.resolve();
  const myTurn = () => (turn = turn.then(() => new Promise((go) => setTimeout(go))));
  const lane = async () => {
    while (rest.length) {
      await myTurn();
      const ms = Math.min(foldMs(m.d.ms), room(best?.next));
      if (halted() || !ms || !rest.length) return;
      const one = rest.shift();
      try {
        one.d = await checkOne(one.next, { m, now, pool, ms });
      } catch (e) {
        if (!halted()) console.warn('[dsp-handcraft] 这张没查成，看下一张：', e);
      }
      if (one.d && (!best || before(one, best))) best = one;
    }
  };
  await Promise.all(Array.from({ length: pool ? Math.min(pool.size, rest.length) : 1 }, lane));
  return best;
}
const areaOf = (d) => d.metrics.width * d.metrics.height;
const costOf = (d) => withBelts(areaOf(d), d.metrics.belts);
/** 查一张，能换上的返回页面要的结果。叠带最多 ms 毫秒 */
async function checkOne(next, { m, now, pool, ms }) {
  let d = describePlan(next, m.calc, m.p, m.effort, pool ? pool.size : 1);
  if (!d.check.ok || !d.feasible || !d.validate.ok) return null;
  const task = foldTask({ ...d, squash: m.d.squash }, m.p); // 压扁过的图，长宽比上限照旧守
  if (task) {
    const job = { ...task, cap: Math.min(areaOf(d), now.folded ? areaOf(now) : Infinity), ms, rolls: FOLD_ROLL_MORE };
    const r = await (pool ? pool.run(job) : runTask(job));
    const x = r.ok && foldedResult(d, m.p, { from: d[FROM], r });
    if (x && costOf(x) < costOf(d)) d = x;
  }
  if (now.folded && costOf(d) >= costOf(now)) return null; // 页面上那张叠过带：新的不比它小就不换
  // 继续优化不会重走 tallHigh 的收高、跨线流程，不能把一张能贴的图换成超高的。
  if (beltZoneOf(m.p) === 'high' && m.d.metrics.height <= CROSS_ROWS && d.metrics.height > CROSS_ROWS) return null;
  // 试跑过的：换上的那张不能产得更少
  if (m.d.flow && engineMode() === 'rust' && !d.folded) { // 关了「Rust 加速」就不试跑，和以前一样；叠带的已经试跑过
    const flow = await flowMore(d, m.p, pool);
    if (!flow || flow.share < m.d.flow.share) return null;
    d.flow = flow;
  }
  return d;
}
