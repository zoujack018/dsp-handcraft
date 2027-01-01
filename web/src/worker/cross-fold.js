// 网页后台（web/src/worker.js）的一段：跨线图叠带。
import { firstOnly, nextOnly } from '../../../src/plan/flow-check.js';
import { foldLate, foldSoon } from '../../../src/plan/fold/clock.js';
import { foldFaults, sameLine } from '../../../src/plan/fold/guard.js';
import { mostOf, shortOf, whyNotCrossFold, whyNotEnough, whyNotNets } from '../../../src/plan/pick.js';
import { runTask } from '../../../src/plan/tasks.js';
import { CROSS_DENSE } from '../../../src/plan/tuning.js';
import { part } from '../parts.js';
import { crossWide } from './describe.js';
import { flowOf, flowOn, putFlow, startFlow, takeFlow } from './flow.js';
import { foldable } from './fold.js';
import { earlyGame, withBelts } from './params.js';
import { CANCELLED, cancelled, skipped } from './progress.js';
import { poolReady } from './threads.js';

/** 帮手有这么多才一边叠一边试跑平铺的那张 */
const FLOW_TOO = 8;
/** 叠不叠。最低配置只在平铺图里本来就有架着的带时才叠，同 fold.js 的 folds */
const folds = (p, bp) => foldable(p) && (!earlyGame(p) || bp.buildings.some((b) => b.itemId <= 2003 && b.itemId >= 2001 && b.localOffset[0].z > 0));
/** 平铺的那张先试跑着：不叠带的，或者帮手多、两样都派得开。不然帮手留着叠 */
const flatToo = (p, helpers, bp) => !folds(p, bp) || helpers?.size >= FLOW_TOO;

const LATER = Symbol('cross');
/** 出好的跨线图 d 带上叠带要用的 { r planCross 给的, calc, spent 排这张花了多久, dress(叠好的) 照它再出一份结果, next 换下一对备选再拼一张（大图才有） }。记在符号上，不发给页面 */
export const keepForFold = (d, x) => Object.assign(d, { [LATER]: x });

const costOf = (x) => withBelts(x.area, x.belts);
/** 两半都派出去叠着：返回 { was 平铺的占地这些, going 派好的（src/plan/fold/cross.js 的 layCross） }，剪不开的返回 null */
function layBoth({ cross, sprayed }, { p, calc, helpers, spent }) {
  const { crossStats, cutSeam, layCross } = part('cross');
  const cut = cutSeam(cross.blueprint);
  const was = crossStats(cross.blueprint, cut);
  if (!was) return null;
  const warper = cross.warperCheck;
  const ms = foldSoon(spent);
  return { was, going: layCross(cross.blueprint, {
    cut, sprayed, run: async (job) => (helpers ? helpers.run(job) : runTask(job)), size: helpers ? helpers.size : 1,
    ms, most: Math.max(ms, foldLate(was.area)), watch: calc.targets.length === 1 ? calc.targets[0].itemId : null, costOf,
    check: [0, 1].map((a) => ({ ...(earlyGame(p) && { noTech: true }), ...(warper && { requireWarpers: true, missingWarpers: warper.missingWarpers[a] }) })),
  }) };
}

/** 先叠着的那张 { bp, was, going }。只留最近的一张 */
let foldAhead = null;
/**
 * 多半就交的那张刚拼好（planCross 的 onBlueprint）：平铺的先试跑、两半先叠着，按区检查、出码、整理结果和它们叠着做。
 * 大图只试跑头一段（同 judgeDense 要的那份），换上来的备选（spare）不先叠：头一段够了才叠。只是猜，后来换了一张的 tighten 重新派
 */
export function workAhead(made, { p, calc, helpers, big, spare, spent }) {
  const bp = made.cross.blueprint;
  if (big) startFlow(bp, p, helpers, firstOnly);
  else if (flatToo(p, helpers, bp)) startFlow(bp, p, helpers);
  foldAhead = null;
  if (!helpers || spare || !folds(p, bp)) return;
  try {
    foldAhead = { bp, ...layBoth(made, { p, calc, helpers, spent }) };
  } catch {
    /* 叠不了的到 tighten 再说原因 */
  }
}

/**
 * 大图（手里有备选可换的）先叠带：带子短了，平铺差一点的叠完常常就够。叠不成的看平铺的头一段（拼好就派了，等于不花时间），
 * 不够的可能是料还没存满，再看第二段（一两秒）。还不够就拿 planCross 的 next 换手里的备选，不重排，最多换 CROSS_DENSE.swaps 张；
 * 平铺的那张同时往后跑到底。备选头一段够了才叠。
 * 返回 { d, flow }，取消了 flow 是 null；都不够的交平铺的，另带 rest（不够的备选，也是 { d, flow }），外面再排一回还不够时一起公平地量、挑一张；不是大图返回 null。onStart：开始换时说一声
 */
export async function judgeDense(d, p, id, onStart) {
  if (!d[LATER]?.next) return null;
  const off = () => cancelled.has(id);
  /** 够产的叠带，没叠成的交平铺的 */
  const fold = async (x, flow) => {
    const tight = flow?.ok && !off() ? await tighten(x, p, id) : null;
    return tight ? { d: tight, flow: tight.flow } : { d: x, flow };
  };
  const judge = async (x) => fold(x, await flowOf(x, p, firstOnly));
  const tight = await tighten(d, p, id);
  if (tight) return { d: tight, flow: tight.flow };
  const first = off() ? null : await flowOf(d, p, firstOnly);
  if (!first || first.ok || off()) return { d, flow: off() ? null : first };
  const again = await flowOf(d, p, nextOnly);
  if (again?.ok || off()) return { d, flow: off() ? null : again };
  onStart?.();
  const late = flowOf(d, p, (jobs) => jobs.slice(0, 2)); // 一直量到底，占两个线程：两次都不够就是真不够，有一次够了的再量全
  let other = null;
  const rest = []; // 不够的备选
  try {
    for (let i = 0, x = d; i < CROSS_DENSE.swaps && !other && x[LATER]?.next; i++) {
      x = await x[LATER].next();
      if (!x || off()) break;
      const one = await judge(x);
      if (!whyNotEnough(one.flow)) other = one;
      else if (one.flow) rest.push(one);
    }
  } catch (e) {
    if (!off()) console.warn('[dsp-handcraft] 换备选出错：', e); // 手上这张还在，不能跟着丢
  }
  if (off()) return { d, flow: null };
  console.info(`[dsp-handcraft] 试跑只出到 ${Math.round((again ?? first).share * 1000) / 10}%，换备选拼：${other ? '够了' : '没有够的'}`);
  /** 没选上的几张各说一句 */
  const told = (list) => list.forEach((x) => skipped('换备选拼', x.d, shortOf(x.flow.share)));
  if (other) {
    told([{ d, flow: again ?? first }, ...rest]);
    return other;
  }
  const most = mostOf(rest, (x) => x.flow.share); // 再看第二段
  const [end, more] = await Promise.all([late, most && flowOf(most.d, p, nextOnly)]); // 备选只看过头一段
  if (off()) return { d, flow: null };
  const flow = end ?? (await flowOf(d, p)) ?? again ?? first;
  if (off()) return { d, flow: null };
  // 不够的不在这里比：手上这张量到了底，备选只看了头两段
  if (!whyNotEnough(flow) || !more?.ok) return { d, flow, rest };
  told([{ d, flow }, ...rest.filter((x) => x !== most)]);
  return fold(most.d, more);
}

/**
 * 跨线图 d 叠带：两半各叠各的（src/plan/fold/cross.js），接回去照拼图时那串检查再查一遍，试跑也够才用。
 * 规矩同普通产线的 foldRun：占地加带子要变小，利用率低了、空格子又多了的不要。返回叠好的结果（多 folded、flow）；不是跨线图、没叠成返回 null，照旧交 d
 */
export async function tighten(d, p, id) {
  if (!d[LATER]) return null;
  const { r, calc, spent, dress } = d[LATER];
  const before = r.cross.blueprint;
  if (d.error || !folds(p, before)) return null;
  const { LINE_468, checkCross, crossSeam, flatSeam, foldCross, seamProbe } = part('cross');
  const t = performance.now();
  const size = ({ areas: [s, n] }) => `${s.size.x}×${s.size.y}、${n.size.x}×${n.size.y}`;
  const frame = ({ areas: [s, n] }) => Math.max(s.size.x, n.size.x * crossWide()) * (s.size.y + n.size.y);
  const helpers = await poolReady();
  const flat = takeFlow();
  const ahead = foldAhead?.bp === before && foldAhead.going ? foldAhead : null;
  foldAhead = null;
  let got = null;
  try {
    const laying = ahead ?? layBoth({ cross: r.cross, sprayed: r.best.result.sprayed }, { p, calc, helpers, spent });
    if (!laying) return null;
    const { was, going } = laying;
    const plain = flatSeam(before);
    const accept = async (bp, now) => {
      if (cancelled.has(id)) return CANCELLED;
      const loose = whyNotCrossFold({ cost: costOf(now), frame: frame(bp), area: now.area, used: now.usedCells + now.saved }, { cost: costOf(was), frame: frame(before), area: was.area, used: was.usedCells });
      if (loose) return loose;
      startFlow(bp, p, helpers, undefined, (t) => flowOn(t, p, helpers)); // 查的工夫先跑着，够产的接着看稳不稳
      const checks = checkCross({ ...r.cross, blueprint: bp, read: null }, r.split.crossing, crossSeam(bp, LINE_468));
      if (!checks.ok) return `检查：${checks.areas.errors[0] ?? checks.seam.problems[0]?.why ?? '过线带或供电不对'}`;
      const cut = whyNotNets(checks.power.nets, r.checks.power.nets);
      if (cut) return cut;
      const laid = flatSeam(bp);
      const fault = foldFaults(laid) ?? sameLine(plain, laid);
      if (fault) return fault;
      const run = flowOf({ feasible: true, check: checks, blueprint: bp.buildings }, p);
      let back = false;
      run.then(() => (back = true));
      await new Promise((go) => setTimeout(go));
      const x = back ? null : dress({ bp, checks }); // 试跑还没回来：先把交图要的整理好
      const flow = await run;
      const no = whyNotEnough(flow);
      if (no) return no;
      got = { bp, checks, flow, x };
      return null;
    };
    const made = await foldCross(before, { going, costOf, clear: ([s, n]) => seamProbe(s, n, LINE_468)(0, 0), accept: async (bp, now) => {
      const why = await accept(bp, now);
      if (why && why !== CANCELLED) skipped('跨线图叠带', size(bp), why);
      return why;
    } });
    console.info(`[dsp-handcraft] 跨线图叠带：${size(before)} → ${got ? size(got.bp) : made.why}，${((performance.now() - t) / 1000).toFixed(1)} 秒`);
    if (!got) return null;
    const x = got.x ?? dress(got);
    return { ...d, ...x, cross: { ...d.cross, ...x.cross }, flow: got.flow, folded: { from: { south: { ...r.areas.south }, north: { ...r.areas.north } }, untried: made.untried } };
  } catch (e) {
    got = null;
    console.info(`[dsp-handcraft] 跨线图没叠带：${e.message}`);
    return null;
  } finally {
    if (!got) putFlow(flat);
  }
}
