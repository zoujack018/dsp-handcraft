// 做作品的小工具：有种子的随机数、收到画得出来为止、几条带子的转轴怎么摆
import { check } from './sheet.js';
import * as M from './motifs.js';

const { SOLIDS } = M.meshes;
export const range = (n, f = (i) => i) => Array.from({ length: n }, (_, i) => f(i));

/** 有种子的随机数：同一个种子每次一样 */
export function dice(seed) {
  let a = seed >>> 0;
  const next = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const r = { next, num: (lo, hi) => lo + (hi - lo) * next(), int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)), pick: (all) => all[Math.floor(next() * all.length)], odds: (p) => next() < p };
  return r;
}
/** 从高往低收，收到手画画得出来为止 */
export function squeeze(lat, build, low = lat * 0.6) {
  for (let top = lat; top > low; top -= 1.5) { const s = build(top).tidy(); if (s.nodes.length && !check(s, lat).length) { s.bad = new Map([[lat, null]]); return s; } }
  return null;
}
/** 画不出来的回 null */
export const plain = (s, lat = 90) => { const t = s.tidy(); if (!t.nodes.length || check(t, lat).length) return null; t.bad = new Map([[lat, null]]); return t; };

/** 转轴的几种摆法：每个方向一条带子 */
export const AXES = {
  3: () => SOLIDS.octa().points, 4: () => SOLIDS.cube().points, 6: () => SOLIDS.icosa().points, 10: () => SOLIDS.dodeca().points,
};
/** 对着的两个方向只留一个 */
export const halves = (all) => all.filter((p) => p[1] > 1e-6 || (Math.abs(p[1]) < 1e-6 && (p[0] > 1e-6 || (Math.abs(p[0]) < 1e-6 && p[2] > 0))));

/** 随手挑一种带子：half 半高几度 */
export const belts = (r, half, big) => {
  const style = r.pick(['solid', 'saw', 'gems', 'comb', 'star', 'ladder', 'check', 'teeth']);
  const n = { solid: r.pick([24, 30, 36]), saw: r.pick([18, 24, 30]), gems: r.pick([18, 24, 30]), comb: r.pick([12, 16, 20]), star: r.pick([10, 12, 15]), ladder: r.pick([24, 30, 36]), check: r.pick([24, 30, 36]), teeth: r.pick([18, 24]) }[style];
  return M.belt({ style, n, half, rows: big ? 3 : 2 });
};
