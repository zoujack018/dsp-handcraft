// 网页后台（web/src/worker.js）的一段：太高或产量不够时，从没挑中的候选里换一张。
import { MOST_ROWS } from '../../../src/emit/tall.js';
import { LAT_BANDS } from '../../../src/gamedata.js';
import { firstOnly } from '../../../src/plan/flow-check.js';
import { planReadyAsync } from '../../../src/plan/index.js';
import { CROSS_ROWS, EVEN_SWAP_GAIN, FLOW_TIE, RUNNERS, RUNNERS_EVEN, RUNNER_MAX, SQUASH_KEEP } from '../../../src/plan/tuning-live.js';
import { describePlan } from './describe.js';
import { flowOf, roughShare } from './flow.js';
import { aspectCap, beltZoneOf, sizeOf } from './params.js';
import { cancelled } from './progress.js';
import { hub } from './state.js';
import { poolReady } from './threads.js';

/** 换上的那张（x）照第一张（d）的规矩：高纬度不能更贴不下，压到 50 行的不能太长。不合的返回 null */
function likeFirst(x, d, p) {
  const { width, height } = x.metrics;
  if (height > MOST_ROWS) return null;
  const high = beltZoneOf(p) === 'high' && height > CROSS_ROWS;
  if (high && !d.tall) return null;
  if (d.squash && Math.max(width / height, height / width) > (aspectCap(p) ?? SQUASH_KEEP)) return null;
  return { ...x, ms: d.ms, ...(d.squash ? { squash: d.squash } : null), ...(high ? { tall: { ...d.tall, rows: height } } : null) };
}

/** 手上这张哪里都贴不下，不限备选的面积和产量。裁剪和伸出口会改变高度，照收尾后的样子查。 */
export async function shorter(d, p, id, line, spares) {
  const fits = (w, h) => h <= MOST_ROWS && w <= LAT_BANDS[0].cells;
  const list = spares(Infinity, (L) => line.plan.layout.rotated ? fits(L.height, L.width) : fits(L.width, L.height));
  if (!list.length) return null;
  const helpers = await poolReady();
  for (const c of list) {
    if (cancelled.has(id)) break;
    try {
      const plan = await planReadyAsync(line.plan, c, helpers);
      const x = likeFirst(describePlan(plan, line.calc, line.p, line.effort, d.threads), d, p);
      if (x?.feasible && x.check.ok && x.validate.ok && fits(x.metrics.width, x.metrics.height)) return { ...line, plan, d: x };
    } catch (e) {
      if (!cancelled.has(id)) console.warn('[dsp-handcraft] 换的这张没做成，看下一张：', e);
    }
  }
  return null;
}

/**
 * 产量不够的一张（d，line 是它的 lastLine），从没挑中的候选（spares，planSpares 给的）里找一张够的。
 * 各张先拿没裁的跑一次，够的才裁剪、出图、检查、跑满四次；小的在前，头一张成的就用，返回 { d, flow, line }；找不到返回 null。
 * 挑的时候只看得到没收尾的大小，收尾、伸出口会变大：做好了按交出去的样子再比一次上限，超了看下一张。做的时候出错的也看下一张。
 * over：手上这张有多少拿多少时最差的一种出到几成（judge.js 的 balanced，p.strict 开着）。各张都量完，比它好一截的里出得最多的在前，不用全够
 */
export async function runnerUp(d, p, id, line, spares, { onStart, over } = {}) {
  if (!line) return null;
  const { plan, calc, effort } = line;
  const areaOf = sizeOf(effort, p);
  const size = (L) => areaOf(L.width, L.height) + L.belts;
  const most = size(plan.layout) * RUNNER_MAX;
  const high = beltZoneOf(p) === 'high' && !d.tall; // 高纬度不能换成更贴不下的
  let cands = spares(p.strict ? RUNNERS_EVEN : RUNNERS, (L) => size(L) <= most && !(high && (plan.layout.rotated ? L.width : L.height) > CROSS_ROWS));
  if (!cands.length) return null;
  onStart?.();
  const helpers = await poolReady();
  const halted = async () => {
    await new Promise((go) => setTimeout(go)); // 没有帮手线程时让取消的消息进得来
    return cancelled.has(id) || hub.engineWant !== 'rust';
  };
  const rough = (c) => roughShare(plan, c, p.strict ? { ...line.p, strict: p.strict } : line.p, helpers).catch(() => 0);
  let sent = helpers && cands.map(rough); // 没有帮手线程的轮到哪张才跑哪张：头一张就成的，后面几张不用跑
  if (p.strict) {
    const got = new Map();
    for (const [i, c] of cands.entries()) {
      if (!sent && (await halted())) return null;
      got.set(c, await (sent ? sent[i] : rough(c)));
    }
    const step = (c) => Math.round(got.get(c) / FLOW_TIE); // 差得很少算一样多，照原来的先后（小的在前）
    cands = cands.filter((c) => got.get(c) >= Math.min(1, over + EVEN_SWAP_GAIN)).sort((a, b) => step(b) - step(a));
    sent = cands.map((c) => got.get(c));
  }
  for (const [i, c] of cands.entries()) {
    if (!sent && (await halted())) return null;
    if ((await (sent ? sent[i] : rough(c))) < (p.strict ? 0 : 1)) continue;
    if (await halted()) return null;
    try {
      const next = await planReadyAsync(plan, c, helpers);
      if (size(next.layout) > most) continue;
      const x = likeFirst(describePlan(next, calc, line.p, effort, d.threads), d, p);
      const flow = x && (await flowOf(x, p, firstOnly)); // 没过检查的不试跑（flowJobs）
      if (p.strict ? flow?.share >= Math.min(1, over + EVEN_SWAP_GAIN) : flow?.ok) return { d: x, flow, line: { ...line, plan: next, d: x } };
    } catch (e) {
      if (await halted()) return null;
      console.warn('[dsp-handcraft] 换的这张没做成，看下一张：', e);
    }
  }
  return null;
}
