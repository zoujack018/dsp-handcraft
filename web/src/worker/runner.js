// 网页后台（web/src/worker.js）的一段：太高或产量不够时，从没挑中的候选里换一张。
import { firstOnly } from '../../../src/plan/flow-check.js';
import { planReadyAsync } from '../../../src/plan/index.js';
import { evenFirst, whyNoPlace, whyNotEnough, whyNotEven, whyNotRunner } from '../../../src/plan/pick.js';
import { RUNNERS, RUNNERS_EVEN } from '../../../src/plan/tuning-live.js';
import { describePlan } from './describe.js';
import { flowOf, roughShare } from './flow.js';
import { heir, whyNoHeir } from './heir.js';
import { beltZoneOf, sizeOf } from './params.js';
import { cancelled, skipped } from './progress.js';
import { hub } from './state.js';
import { poolReady } from './threads.js';

/** 换上的那张（x）照第一张（d）的限制，用时也还写第一张的。守不住的返回 null，原因看 lostTo */
const likeFirst = (x, d, p) => heir({ ...x, ms: d.ms }, d, p, { first: true });
const lostTo = (x, d, p) => whyNoHeir(x, d, p, { first: true });

/** 整张竖过来出的（rotated），控制台里也照出来的样子写宽高 */
const asOut = (rotated, { width, height }) => (rotated ? { width: height, height: width } : { width, height });
const broken = (x) => (x.feasible && x.check.ok && x.validate.ok ? null : '检查没过');

/** 手上这张哪里都贴不下，不限备选的面积和产量。裁剪和伸出口会改变高度，照收尾后的样子查。 */
export async function shorter(d, p, id, line, spares) {
  const { rotated } = line.plan.layout, at = '换张贴得下的';
  let tall = 0;
  const list = spares(Infinity, (L) => {
    const { width, height } = asOut(rotated, L), no = whyNoPlace(width, height);
    if (no) tall++;
    return !no;
  });
  if (tall) skipped(at, `${tall} 张`, '还是贴不下');
  if (!list.length) return null;
  const helpers = await poolReady();
  for (const [i, c] of list.entries()) {
    if (cancelled.has(id)) break;
    const t = performance.now();
    try {
      const plan = await planReadyAsync(line.plan, c, helpers);
      const made = describePlan(plan, line.calc, line.p, line.effort, d.threads), x = likeFirst(made, d, p);
      const no = !x ? lostTo(made, d, p) : broken(x) ?? whyNoPlace(x.metrics.width, x.metrics.height);
      if (!no) {
        skipped('原来那张', d, '哪里都贴不下');
        if (i + 1 < list.length) skipped(at, `${list.length - i - 1} 张`, '前面有一张贴得下了');
        return { ...line, plan, d: x };
      }
      skipped(at, made, no, performance.now() - t);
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
  const was = size(plan.layout);
  const high = beltZoneOf(p) === 'high' && !d.tall; // 高纬度不能换成更贴不下的
  const at = p.strict ? '换一张不饿的' : '换备选', out = (L) => asOut(plan.layout.rotated, L);
  const unfit = new Map(); // 看都不用看的，原因 → 几张
  let cands = spares(p.strict ? RUNNERS_EVEN : RUNNERS, (L) => {
    const no = whyNotRunner({ size: size(L), was, high, rows: out(L).height });
    if (no) unfit.set(no, (unfit.get(no) ?? 0) + 1);
    return !no;
  });
  for (const [why, n] of unfit) skipped(at, `${n} 张`, why);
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
    cands = cands.filter((c) => {
      const no = whyNotEven(got.get(c), over);
      if (no) skipped(at, out(c.layout), no);
      return !no;
    }).sort((a, b) => evenFirst(got.get(a), got.get(b)));
    sent = cands.map((c) => got.get(c));
  }
  for (const [i, c] of cands.entries()) {
    const t = performance.now(), took = () => performance.now() - t;
    if (!sent && (await halted())) return null;
    const share = await (sent ? sent[i] : rough(c));
    const poor = p.strict ? null : whyNotEnough({ ok: share >= 1, share }); // 有多少拿多少的上面筛过了
    if (poor) {
      if (!cancelled.has(id)) skipped(at, out(c.layout), poor, took());
      continue;
    }
    if (await halted()) return null;
    try {
      const next = await planReadyAsync(plan, c, helpers);
      const big = whyNotRunner({ size: size(next.layout), was });
      if (big) {
        skipped(at, out(next.layout), `收尾以后${big}`, took());
        continue;
      }
      const made = describePlan(next, calc, line.p, effort, d.threads), x = likeFirst(made, d, p);
      const flow = x && (await flowOf(x, p, firstOnly)); // 没过检查的不试跑（flowJobs）
      const no = !x ? lostTo(made, d, p) : !flow ? broken(x) ?? whyNotEnough(flow) : p.strict ? whyNotEven(flow.share, over) : whyNotEnough(flow);
      if (!no) {
        if (i + 1 < cands.length) skipped(at, `${cands.length - i - 1} 张`, '前面有一张行了');
        return { d: x, flow, line: { ...line, plan: next, d: x } };
      }
      if (!cancelled.has(id)) skipped(at, made, no, took());
    } catch (e) {
      if (await halted()) return null;
      console.warn('[dsp-handcraft] 换的这张没做成，看下一张：', e);
    }
  }
  return null;
}
