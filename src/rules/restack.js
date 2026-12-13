// 反着放的集装分拣器当集装机用（game-rules 第 80 条）：两头架在同一条带上，从下游那节取、退一格放回上游那节，路过的货补叠到科技给的层数，
// 进多少出多少。只有集装分拣器会叠；长 1 格的最好。用户 2026/12/13 贴过，能贴。
import { PILE_SORTER_TECH } from '../gamedata.js';
import { SORTER_PORTS } from './sorter.js';

const SORTER = 2014;
const PILER = 2040;
const MODEL = 483;
const isBelt = (b) => !!b && b.itemId >= 2001 && b.itemId <= 2003;

/** 「集装分拣器改良」到几级才换：一个口最多 2 层的收产物的带 3 级起；要叠满 4 层的（两段再两排并成一条、分馏塔的氢）等 6 级 */
export const RESTACK_TECH = 3;
export const RESTACK_FULL_TECH = PILE_SORTER_TECH.findIndex((t) => t.both);

/** 是不是反着放的：取的那节就是放的那节的下一节 */
export const isRestack = (b, B) => b.itemId >= 2011 && b.itemId <= 2014 && isBelt(B[b.inputObjIdx]) && isBelt(B[b.outputObjIdx]) && B[b.outputObjIdx].outputObjIdx === b.inputObjIdx;

/** 一根反着放的：pick 下游那节带，put 上游那节带 */
export function restackSorter(index, pick, put) {
  const [a, b] = [pick.localOffset[0], put.localOffset[0]];
  const yaw = (Math.round((Math.atan2(b.x - a.x, b.y - a.y) * 2) / Math.PI) * 90 + 360) % 360;
  return {
    index, areaIndex: put.areaIndex ?? 0, localOffset: [{ ...a }, { ...b }], yaw: [yaw, yaw], tilt: 0, pitch: 0, tilt2: 0, pitch2: 0, itemId: SORTER, modelIndex: MODEL,
    inputObjIdx: pick.index, outputObjIdx: put.index, outputToSlot: -1, inputFromSlot: -1, ...SORTER_PORTS, outputOffset: 0, inputOffset: 0,
    recipeId: 0, filterId: 0, parameters: { length: 1 },
  };
}

/**
 * 把整张图的自动集装机换成反着放的集装分拣器，别的建筑不动（原地改 bp.buildings，重新编号）。集装机占的那格恢复成一节普通带子。
 * 分拣器架在集装机那格和下游一格上；下游一格不是直带或有别的带并进来时，架在上游一格和集装机那格上；都不行的那台不换。
 * 一条带上前一根已经叠过、中间没有料进来的，后面那台直接拿掉（要叠满 4 层的地方才调它，一根就满）。
 * 返回 { added, dropped, kept, map: 原编号 → 新编号 }
 */
export function swapPilers(bp) {
  const B = bp.buildings;
  const into = (i) => B.filter((b) => b.outputObjIdx === i);
  // 手拉的图里，集装机前后那两节各偏着一点（0.07 格）：按整格看，换掉以后摆正
  const near = (v) => (Math.abs(v - Math.round(v)) < 0.1 ? Math.round(v) : v);
  const snap = (b) => (b.localOffset = b.localOffset.map((o) => ({ ...o, x: near(o.x), y: near(o.y) })));
  const same = (a, b) => {
    const [p, q] = [a.localOffset[0], b.localOffset[0]];
    return Math.abs(p.z - q.z) < 0.02 && Math.abs(Math.abs(near(p.x) - near(q.x)) + Math.abs(near(p.y) - near(q.y)) - 1) < 1e-6;
  };
  const gone = new Set();
  const added = [];
  const picks = new Set(); // 已经叠过的带子从哪节起
  let kept = 0, dropped = 0;
  const jobs = [];
  for (const p of B) {
    if (p.itemId !== PILER) continue;
    const mid = into(p.index).find(isBelt);
    const out = B.find((b) => isBelt(b) && b.inputObjIdx === p.index);
    const next = out && B[out.outputObjIdx];
    const prev = mid && into(mid.index);
    if (!mid || !out) { kept++; continue; }
    jobs.push({ p, mid, out, next, prev });
  }
  // 从上游往下游换，才看得出前一根叠没叠过
  const before = (j) => {
    let n = 0;
    for (let b = j.mid, g = 0; b && g < 4000; g++) {
      if (B[b.inputObjIdx]?.itemId === PILER) {
        n++;
        b = into(b.inputObjIdx).find(isBelt);
        continue;
      }
      const up = into(b.index);
      b = up.length === 1 && isBelt(up[0]) ? up[0] : null;
    }
    return n;
  };
  jobs.sort((a, b) => before(a) - before(b));
  for (const { p, mid, out, next, prev } of jobs) {
    const at = { x: p.localOffset[0].x, y: p.localOffset[0].y };
    const whole = { ...mid, localOffset: mid.localOffset.map((o) => ({ ...o, ...at })) };
    const down = isBelt(next) && same(whole, next) && into(next.index).length === 1 ? [next, mid] : null;
    const up = prev.length === 1 && isBelt(prev[0]) && same(whole, prev[0]) ? [mid, prev[0]] : null;
    const pair = down ?? up;
    if (!pair) { kept++; continue; }
    // 集装机那格：进的一节挪回格子中间，直接接到下一节
    mid.localOffset = whole.localOffset;
    for (const b of [next, prev[0]]) if (prev.length === 1 && isBelt(b)) snap(b);
    Object.assign(mid, { outputObjIdx: out.outputObjIdx, outputToSlot: out.outputToSlot });
    if (next && next.inputObjIdx === out.index) next.inputObjIdx = mid.index;
    gone.add(p.index).add(out.index);
    let done = false;
    for (let b = mid, g = 0; b && !done && g < 4000; g++) {
      if (picks.has(b.index)) done = true;
      const ups = into(b.index);
      b = ups.length === 1 && isBelt(ups[0]) && !(b.inputObjIdx >= 0 && !isBelt(B[b.inputObjIdx])) ? ups[0] : null;
    }
    if (done) { dropped++; continue; }
    added.push(pair);
    picks.add(pair[0].index);
  }
  if (!gone.size) return { added: 0, dropped: 0, kept, map: new Map(B.map((b) => [b.index, b.index])) };
  const keep = B.filter((b) => !gone.has(b.index));
  const map = new Map(keep.map((b, i) => [b.index, i]));
  for (const b of keep) {
    b.index = map.get(b.index);
    for (const k of ['outputObjIdx', 'inputObjIdx']) if (b[k] >= 0) b[k] = map.get(b[k]) ?? -1;
  }
  for (const [pick, put] of added) keep.push(restackSorter(keep.length, pick, put));
  bp.buildings = keep;
  return { added: added.length, dropped, kept, map };
}
