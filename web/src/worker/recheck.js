// 网页后台（web/src/worker.js）的一段：继续优化搜到的新图：叠带、检查、试跑过了才换。
import { foldMs } from '../../../src/plan/fold/clock.js';
import { asMuch, fairPick } from '../../../src/plan/flow-check.js';
import { engineMode } from '../../../src/plan/rust-engine.js';
import { planSpares } from '../../../src/plan/index.js';
import { runTask } from '../../../src/plan/tasks.js';
import { CALM_UPTO, CROSS_ROWS, FOLD_ROLL_MORE } from '../../../src/plan/tuning-live.js';
import { FROM, describePlan } from './describe.js';
import { flowLook, flowMore, flowSteady, lampOf, longer } from './flow.js';
import { foldRun, foldTask, foldedResult } from './fold.js';
import { beltZoneOf, layoutCost, withBelts } from './params.js';

/**
 * 继续优化搜出来的几张（list，规划器的结果）挑一张换上：出蓝图、独立检查、叠带、试跑都过了的里面，占地加带子最小的，
 * 一样大看次序，和谁先做完无关。返回 { next 挑中的那张, d 页面要的结果 }，都不行返回 null。
 * 叠带、试跑派给帮手线程，几张同时做；这个线程只出蓝图、查，一张一让，点「停下」「取消」（halted）才进得来。停了的不等，交查完的里面最好的。
 * now 是页面上那张；room(手上过了的那张)：再查一张最多给几毫秒，0 是不查了。strict（MORE_FOLDED 开了才给）：占地不许变大，高度、产量按 fits 的严的来
 */
export async function checkMore(list, { m, now, pool, halted, room, strict = false }) {
  const size = ({ layout: L }) => L.width * L.height + L.belts;
  const rest = [...list].sort((a, b) => size(a) - size(b)).map((next, i) => ({ next, i })); // 小的先查
  let best = null;
  const passed = [];
  /** 产量够的（没试跑的也算）里最小的；一张够的都没有，照长时间的产量挑，差得很少的留小的。照次序来，和谁先做完无关 */
  const pick = () => {
    const list = [...passed].sort((a, b) => a.i - b.i);
    const good = list.filter(({ d }) => d.flow?.ok !== false);
    if (good.length) return good.reduce((a, b) => (costOf(b.d) < costOf(a.d) ? b : a));
    const { x } = fairPick(list.map((x) => ({ x, cost: layoutCost(x.d, m.p), steady: x.d.flow.steady })));
    x.d.flow.top = Math.max(...list.map(({ d }) => d.flow.top));
    return x;
  };
  /** 有一张够的了，不够的不用再花时间量 */
  const found = () => passed.some(({ d }) => d.flow?.ok !== false);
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
        one.d = await checkOne(one.next, { m, now, pool, ms, halted, found, strict });
      } catch (e) {
        if (!halted()) console.warn('[dsp-handcraft] 这张没查成，看下一张：', e);
      }
      if (!one.d) continue;
      passed.push(one);
      best = pick();
    }
  };
  await Promise.all(Array.from({ length: pool ? Math.min(pool.size, rest.length) : 1 }, lane));
  return best;
}
const areaOf = (d) => d.metrics.width * d.metrics.height;
const costOf = (d) => withBelts(areaOf(d), d.metrics.belts);
/** 页面上那张的占地、占地加带子（planMoreSteps 的 opts.look） */
export const lookOf = (d) => ({ area: areaOf(d), sum: areaOf(d) + d.metrics.belts });
/**
 * 重排的一整回：照首次出图那样连没挑中的几张一起叠，挑最小的，过了检查和试跑、比页面上那张（now）小才换。返回同 checkMore。
 * 换上的是备选叠的，把它重走、裁剪完再交：接着搜要用做完的那张
 */
export async function checkWhole(next, { m, id, now, pool, halted, room }) {
  let d = describePlan(next, m.calc, m.p, m.effort, pool.size);
  if (!d.check.ok || !d.feasible || !d.validate.ok || halted() || !room()) return null;
  if (m.d.squash) d.squash = m.d.squash;
  let from = null;
  if (foldTask(d, m.p)) {
    const { best } = await foldRun(d, m.p, id, planSpares(next), async () => null); // 叠不成就查平铺的，不用趁空先试跑
    if (halted()) return null;
    const x = best && foldedResult(d, m.p, best);
    if (x && costOf(x) < costOf(d)) [d, from] = [x, best.from];
  }
  if (areaOf(d) > areaOf(now) || costOf(d) >= costOf(now)) return null;
  d = await fits(d, { m, now, pool, halted, found: () => false, strict: true });
  if (!d) return null;
  if (from?.ready) next = (await from.ready(pool).catch(() => null)) ?? from.plan;
  return { next, d };
}
/** 查一张，能换上的返回页面要的结果。叠带最多 ms 毫秒 */
async function checkOne(next, { m, now, pool, ms, halted, found, strict }) {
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
  if (strict && areaOf(d) > areaOf(now)) return null;
  return fits(d, { m, now, pool, halted, found, strict });
}
/** 都判不够的：这张（d，试跑 flow）也量长时间的产量，不比手上的（held）少就返回量过的 flow，少了返回 null */
export async function steadyAs(d, flow, held, p, how) {
  const top = held.top ?? held.steady ?? held.share, [got] = (await flowSteady([{ d, flow }], p, how)) ?? [];
  if (!got || !asMuch(got.steady, top)) return null;
  got.top = Math.max(got.steady, top); // 记最高的那次：每回让一点，换上几回就少多了
  return got;
}
/**
 * 高度和产量过不过得去。strict：高度按手上这张（now）比，点按钮前那张可能更高；手上没有产量记录的（出图时引擎还没到），
 * 换上的也得试跑够了才行，没法试跑的线除外；照旧太高的，「高纬度贴不下」那句跟着走
 */
async function fits(d, { m, now, pool, halted, found, strict }) {
  // 继续优化不会重走 tallHigh 的收高、跨线流程，不能把一张能贴的图换成超高的。
  if (beltZoneOf(m.p) === 'high' && (strict ? now : m.d).metrics.height <= CROSS_ROWS && d.metrics.height > CROSS_ROWS) return null;
  if (strict && now.tall && d.metrics.height > CROSS_ROWS) d.tall = { ...now.tall, rows: d.metrics.height };
  // 试跑过的：换上的那张不能比手上的产得少。手上的可能是这次刚换上的（now），够了的不再换回不够的
  const held = now.flow ?? m.d.flow;
  if (held && engineMode() === 'rust' && !d.folded) { // 关了「Rust 加速」就不试跑，和以前一样；叠带的已经试跑过
    let flow = await flowMore(d, m.p, pool);
    if (!flow || (!flow.ok && (held.ok || found()))) return null;
    if (!flow.ok) { // 都不够，比的是长时间的产量（judge.js 的 fairest）：这张照样量过再比
      flow = await steadyAs(d, flow, held, m.p, { helpers: pool, off: halted });
      if (!flow) return null;
    }
    d.flow = flow;
  } else if (strict && !held && engineMode() === 'rust' && !d.folded) {
    const flow = await flowMore(d, m.p, pool);
    if (flow && !flow.ok) return null;
    if (flow) d.flow = flow;
  }
  // 要多少出多少：平时的试跑看不出有多少拿多少时哪种会饿着。手上那张量过的（judge.js 的 balanced），换上的不能比它饿
  if (m.least != null && engineMode() === 'rust') {
    const even = await flowMore(d, { ...m.p, strict: 1 }, pool);
    if (!even || !asMuch(even.share, m.least)) return null;
  }
  const seen = d.flow && !halted() ? await flowLook(d, m.p, CALM_UPTO, pool) : null;
  if (halted()) return null; // 检测线还没定就停了：留手上那张
  if (seen) d.flow = longer(d.flow, seen.runs);
  const lamp = lampOf(d, seen);
  if (lamp) Object.assign(d, lamp);
  return d;
}
