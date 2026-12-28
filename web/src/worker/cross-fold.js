// 网页后台（web/src/worker.js）的一段：跨线图叠带。
import { foldLate, foldSoon } from '../../../src/plan/fold/clock.js';
import { foldFaults, sameLine } from '../../../src/plan/fold/guard.js';
import { runTask } from '../../../src/plan/tasks.js';
import { FOLD_LOOSER } from '../../../src/plan/tuning-live.js';
import { part } from '../parts.js';
import { crossWide } from './describe.js';
import { flowOf, putFlow, startFlow, takeFlow } from './flow.js';
import { foldable } from './fold.js';
import { earlyGame, withBelts } from './params.js';
import { CANCELLED, cancelled } from './progress.js';
import { poolReady } from './threads.js';

/** 帮手有这么多才一边叠一边试跑平铺的那张 */
const FLOW_TOO = 8;
/** 叠不叠。最低配置只在平铺图里本来就有架着的带时才叠，同 fold.js 的 folds */
const folds = (p, bp) => foldable(p) && (!earlyGame(p) || bp.buildings.some((b) => b.itemId <= 2003 && b.itemId >= 2001 && b.localOffset[0].z > 0));
/** 平铺的那张先试跑着：不叠带的，或者帮手多、两样都派得开。不然帮手留着叠 */
export const flatToo = (p, helpers, bp) => !folds(p, bp) || helpers?.size >= FLOW_TOO;

const LATER = Symbol('cross');
/** 出好的跨线图 d 带上叠带要用的 { r planCross 给的, calc, spent 排这张花了多久, dress(叠好的) 照它再出一份结果 }。记在符号上，不发给页面 */
export const keepForFold = (d, x) => Object.assign(d, { [LATER]: x });

/**
 * 跨线图 d 叠带：两半各叠各的（src/plan/fold/cross.js），接回去照拼图时那串检查再查一遍，试跑也够才用。
 * 规矩同普通产线的 foldRun：占地加带子要变小，利用率低了、空格子又多了的不要。返回叠好的结果（多 folded、flow）；不是跨线图、没叠成返回 null，照旧交 d
 */
export async function tighten(d, p, id) {
  if (!d[LATER]) return null;
  const { r, calc, spent, dress } = d[LATER];
  const before = r.cross.blueprint;
  if (d.error || !folds(p, before)) return null;
  const { LINE_468, checkCross, crossSeam, crossStats, flatSeam, foldCross, seamProbe } = part('cross');
  const t = performance.now();
  const size = ({ areas: [s, n] }) => `${s.size.x}×${s.size.y}、${n.size.x}×${n.size.y}`;
  const frame = ({ areas: [s, n] }) => Math.max(s.size.x, n.size.x * crossWide()) * (s.size.y + n.size.y);
  const helpers = await poolReady();
  const flat = takeFlow();
  let got = null;
  try {
    const was = crossStats(before);
    if (!was) return null;
    const costOf = (x) => withBelts(x.area, x.belts);
    const warper = r.cross.warperCheck;
    const plain = flatSeam(before);
    const accept = async (bp, now) => {
      if (cancelled.has(id)) return CANCELLED;
      if (costOf(now) >= costOf(was) || frame(bp) > frame(before)) return '没变小';
      const used = now.usedCells + now.saved; // 打磨省下的带子照占着算
      if (used / now.area < was.usedCells / was.area - FOLD_LOOSER && now.area - used > was.area - was.usedCells) return '叠完空地多了';
      startFlow(bp, p, helpers); // 查的工夫先跑着
      const checks = checkCross({ ...r.cross, blueprint: bp, read: null }, r.split.crossing, crossSeam(bp, LINE_468));
      if (!checks.ok) return `检查：${checks.areas.errors[0] ?? checks.seam.problems[0]?.why ?? '过线带或供电不对'}`;
      if (checks.power.nets > r.checks.power.nets) return '电网断开了';
      const laid = flatSeam(bp);
      const fault = foldFaults(laid) ?? sameLine(plain, laid);
      if (fault) return fault;
      const flow = await flowOf({ feasible: true, check: checks, blueprint: bp.buildings }, p);
      if (!flow?.ok) return flow ? `试跑 ${Math.round(flow.share * 1000) / 10}%` : '产量量不了';
      got = { bp, checks, flow };
      return null;
    };
    const made = await foldCross(before, {
      run: async (job) => (helpers ? helpers.run(job) : runTask(job)), size: helpers ? helpers.size : 1,
      ms: foldSoon(spent), most: Math.max(foldSoon(spent), foldLate(was.area)), watch: calc.targets.length === 1 ? calc.targets[0].itemId : null, costOf, clear: ([s, n]) => seamProbe(s, n, LINE_468)(0, 0), accept,
      check: [0, 1].map((a) => ({ ...(earlyGame(p) && { noTech: true }), ...(warper && { requireWarpers: true, missingWarpers: warper.missingWarpers[a] }) })),
    });
    console.info(`[dsp-handcraft] 跨线图叠带：${size(before)} → ${got ? size(got.bp) : made.why}，${((performance.now() - t) / 1000).toFixed(1)} 秒`);
    if (!got) return null;
    const x = dress(got);
    return { ...d, ...x, cross: { ...d.cross, ...x.cross }, flow: got.flow, folded: { from: { south: { ...r.areas.south }, north: { ...r.areas.north } }, untried: made.untried } };
  } catch (e) {
    got = null;
    console.info(`[dsp-handcraft] 跨线图没叠带：${e.message}`);
    return null;
  } finally {
    if (!got) putFlow(flat);
  }
}
