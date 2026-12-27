// 网页后台（web/src/worker.js）的一段：产量不够时，从没挑中的候选里换一张。
import { firstOnly } from '../../../src/plan/flow-check.js';
import { planReadyAsync } from '../../../src/plan/index.js';
import { CROSS_ROWS, RUNNERS, RUNNER_MAX, SQUASH_KEEP } from '../../../src/plan/tuning-live.js';
import { describePlan } from './describe.js';
import { flowOf, roughOk } from './flow.js';
import { aspectCap, beltZoneOf, sizeOf } from './params.js';
import { cancelled } from './progress.js';
import { hub } from './state.js';
import { poolReady } from './threads.js';

/** 换上的那张（x）照第一张（d）的规矩：高纬度不能更贴不下，压到 50 行的不能太长。不合的返回 null */
function likeFirst(x, d, p) {
  const { width, height } = x.metrics;
  const high = beltZoneOf(p) === 'high' && height > CROSS_ROWS;
  if (high && !d.tall) return null;
  if (d.squash && Math.max(width / height, height / width) > (aspectCap(p) ?? SQUASH_KEEP)) return null;
  return { ...x, ms: d.ms, ...(d.squash ? { squash: d.squash } : null), ...(high ? { tall: { ...d.tall, rows: height } } : null) };
}

/**
 * 产量不够的一张（d，line 是它的 lastLine），从没挑中的候选（spares，planSpares 给的）里找一张够的。
 * 各张先拿没裁的跑一次，够的才裁剪、出图、检查、跑满四次；小的在前，头一张成的就用，返回 { d, flow, line }；找不到返回 null。
 * 挑的时候只看得到没收尾的大小，收尾、伸出口会变大：做好了按交出去的样子再比一次上限，超了看下一张。做的时候出错的也看下一张
 */
export async function runnerUp(d, p, id, line, spares, onStart) {
  if (!line) return null;
  const { plan, calc, effort } = line;
  const areaOf = sizeOf(effort, p);
  const size = (L) => areaOf(L.width, L.height) + L.belts;
  const most = size(plan.layout) * RUNNER_MAX;
  const high = beltZoneOf(p) === 'high' && !d.tall; // 高纬度不能换成更贴不下的
  const cands = spares(RUNNERS, (L) => size(L) <= most && !(high && (plan.layout.rotated ? L.width : L.height) > CROSS_ROWS));
  if (!cands.length) return null;
  onStart?.();
  const helpers = await poolReady();
  const halted = async () => {
    await new Promise((go) => setTimeout(go)); // 没有帮手线程时让取消的消息进得来
    return cancelled.has(id) || hub.engineWant !== 'rust';
  };
  const rough = (c) => roughOk(plan, c, line.p, helpers).catch(() => false);
  const sent = helpers && cands.map(rough); // 没有帮手线程的轮到哪张才跑哪张：头一张就成的，后面几张不用跑
  for (const [i, c] of cands.entries()) {
    if (!sent && (await halted())) return null;
    if (!(await (sent ? sent[i] : rough(c)))) continue;
    if (await halted()) return null;
    try {
      const next = await planReadyAsync(plan, c, helpers);
      if (size(next.layout) > most) continue;
      const x = likeFirst(describePlan(next, calc, line.p, effort, d.threads), d, p);
      const flow = x && (await flowOf(x, p, firstOnly)); // 没过检查的不试跑（flowJobs）
      if (flow?.ok) return { d: x, flow, line: { ...line, plan: next, d: x } };
    } catch (e) {
      if (await halted()) return null;
      console.warn('[dsp-handcraft] 换的这张没做成，看下一张：', e);
    }
  }
  return null;
}
