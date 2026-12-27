// 网页后台（web/src/worker.js）的一段：排不出来时卡在传送带还是分拣器，建议升哪一级。
import { crowded, upgradeOf } from '../../../src/plan/bottleneck.js';
import { buildGraph } from '../../../src/plan/graph.js';
import { goalsOf } from './goals.js';
import { lineInput, plannedCalc } from './params.js';

/** 排出来的这张能用 */
export const drawnOk = (d) => !d.error && d.feasible !== false && d.check?.ok !== false;

/**
 * 排不出来（不能用、报错、超时）时卡在传送带还是分拣器、建议升到哪一级（src/plan/bottleneck.js），排成了、拿不准的是 null。
 * d 是排出来的那份；超时没有（null），只看带子
 */
export function upgradeFor(p, d = null) {
  if (p.layout === 'tower' || p.layout === 'flat' || (d && (drawnOk(d) || d.full || d.partsFailed || d.suggestRaw))) return null;
  try {
    const { targets, frac } = goalsOf(p);
    if (frac.ej.goal || (frac.on && frac.isGoal) || !targets.every((t) => t.rate > 0)) return null;
    const calc = plannedCalc(lineInput(p, targets, frac), p);
    return upgradeOf({ ...beltAsk(calc, p), penalties: d?.penalties ?? null, advice: d?.sorterAdvice ?? null });
  } catch {
    return null; // 算不出产线的照原来那句报
  }
}
/** bottleneck.js 要的几项：生产图和现在选的档 */
const beltAsk = (calc, p) => ({ graph: buildGraph(calc), belt: String(p.belt), sorter: String(p.sorter), stack: p.station ? Number(p.pile || 1) : 1, hint: calc.sorterHint?.tier });
/** 预告里的同一项：带子慢到多半排不出来的才写 */
export function upgradeAhead(calc, p) {
  try {
    const ask = beltAsk(calc, p);
    return crowded(ask) ? upgradeOf(ask) : null;
  } catch {
    return null;
  }
}
