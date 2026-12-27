// 叠好的图换着走法再走（rust/crates/fold 的 Trial::roll）：通道多高、图多宽都不动，几个帮手各走一份，留带子和弯最少的。只有带子要穿过机器的（喷涂机这些）才有。
//
// x.again 是起点，一串数，只有 Rust 认得：头一个是它自己算的占地加带子加弯，不接站的图收口还会加列、加带子，所以比哪张好一律照写好的蓝图数（priceOf）。
import { FOLD_BEND, FOLD_ROLL_CELLS } from '../tuning-live.js';
import { isBelt } from './common.js';

/** 蓝图里的带子拐几次弯，原地升降也算 */
export function countBends({ buildings: B }) {
  const belt = (i) => (isBelt(B[i]?.itemId) ? B[i] : null);
  const step = (a, b) => [0, 1].map((k) => { const key = 'xy'[k]; return Math.round(b.localOffset[0][key]) - Math.round(a.localOffset[0][key]); });
  let n = 0;
  for (const a of B) {
    if (!isBelt(a.itemId)) continue;
    const b = belt(a.outputObjIdx);
    const c = b && belt(b.outputObjIdx);
    if (!c) continue;
    const [p, q] = [step(a, b), step(b, c)];
    if (p[0] !== q[0] || p[1] !== q[1]) n++;
  }
  return n;
}
/** 弯抵几格。没有起点的图不算弯 */
export const bendsOf = (x) => FOLD_BEND * (x.bends ?? 0);
const priceOf = (x) => x.w * x.h + x.stats.belts + bendsOf(x);
/** 要不要换着走法：太大的不值得 */
export const rollable = (x) => !!x?.again && x.w * x.h + x.stats.belts <= FOLD_ROLL_CELLS;
/** 换着走法走出来的 x 比 was 好：占地不许大，占地加带子加弯更少 */
export const better = (x, was) => x.w * x.h <= was.w * was.h && priceOf(x) < priceOf(was);

/** 照叠好的 x 换着走法再走的一份活。task 是叠出 x 的那份 */
export const rollTask = (task, x, seed) => ({ ...task, still: false, trial: false, roll: { from: x.again, seed } });
/** n 份活轮流分给前几名 tops（{ x, task, … }），种子从 from 往后数 */
export const rollRuns = (tops, n, from = 0) => Array.from({ length: n }, (_, i) => {
  const top = tops[i % tops.length];
  return { ...top, task: rollTask(top.task, top.x, from + i + 1) };
});
