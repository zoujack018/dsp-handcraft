// 轮廓不是球的：天空之城、飞碟、金樽、花瓶、水母、蘑菇……，还有把球本身当成一样东西的：南瓜灯、西瓜
// 办法：轮廓上一点（离轴 x、高 z）落在半径 hypot(x, z) 的那层、纬度 atan2(z, x)。每层只画绕轴的圈，各层自转快慢不一样也不会散
import { at, latOf, spin } from '../vec.js';
import * as M from '../motifs.js';
import { Sheet } from '../sheet.js';
import { plain, range } from '../kit.js';
import { cover, glow, mix, noise, paint, shade } from '../paint.js';
import { all, ball, FRONT } from './bands.js';
import { baseOf } from '../colors.js';

const RAD = Math.PI / 180, cos = (d) => Math.cos(d * RAD), up = (z, x) => Math.atan2(z, x) / RAD;
const steps = (a, b, n) => range(n, (i) => a + ((b - a) * i) / Math.max(1, n - 1));
/** 几层图纸：on(多大) 拿那一层的纸，done 收工，有一层手画不出来就回 null。more(多大) 给这层添别的 */
function stack(lat) {
  const all = new Map();
  return {
    on: (ratio) => { const k = Math.round(ratio * 1000) / 1000; if (!all.has(k)) all.set(k, new Sheet()); return all.get(k); },
    done: (more = () => ({})) => {
      const out = [...all].filter(([, s]) => s.nodes.length).sort((a, b) => a[0] - b[0]).map(([ratio, s]) => ({ ratio, sheet: plain(s, lat), ...more(ratio) }));
      return out.every((l) => l.sheet) ? out : null;
    },
  };
}
/** 往一层里添一圈花样：n 格，lo 到 hi 度，cells 是一格里的几块 [色号, ...[横, 竖]]，横竖都从 0 到 1 */
function band(s, n, lo, hi, cells, turn = 0) {
  for (let i = 0; i < n; i++) for (const [color, ...pts] of typeof cells === 'function' ? cells(i) : cells) {
    s.face(pts.map(([x, y]) => at(lo + (hi - lo) * y, ((i + x + turn) * 360) / n)), { color, line: 'line', euler: pts.map((p, k) => p[1] === pts[(k + 1) % pts.length][1]) });
  }
}
/** 一格里的花样。zig、leaf、fall 上下两边的节点错半格，往上接一圈要多转半格 */
const C = {
  solid: (a) => [[a, [0, 0], [1, 0], [1, 1], [0, 1]]],
  wide: (a) => [[a, [0, 0], [0.5, 0], [1, 0], [1, 1], [0.5, 1], [0, 1]]],
  half: (a, w = 0.5) => [[a, [0, 0], [w, 0], [w, 1], [0, 1]]],
  tip: (a) => [[a, [0, 0], [1, 0], [0.5, 1]]],
  zig: (a, b) => [[a, [0, 0], [1, 0], [0.5, 1]], [b, [0.5, 1], [1, 0], [1.5, 1]]],
  leaf: (a, b, w = 0.16) => [[a, [0, 0], [1, 0], [1 - w, 0.5], [0.5, 1], [w, 0.5]], ...(b == null ? [] : [[b, [0.5, 1], [1 - w, 0.5], [1, 0], [1 + w, 0.5], [1.5, 1]]])],
  gem: (a, b, m = 0.22, w = 0.2) => [[a, [0, 0], [1, 0], [0.5, m], [w, 0.5], [0.5, 1 - m], [0, 1]], [a, [1, 0], [1, 1], [0, 1], [0.5, 1 - m], [1 - w, 0.5], [0.5, m]], [b, [0.5, m], [1 - w, 0.5], [0.5, 1 - m], [w, 0.5]]],
  spot: (a, b, m = 0.24, w = 0.22) => [[a, [0, 0], [0.5, 0], [1, 0], [0.64, m], [0.36, m], [w, 0.5], [0.36, 1 - m], [0, 1]], [a, [1, 0], [1, 1], [0.5, 1], [0, 1], [0.36, 1 - m], [0.64, 1 - m], [1 - w, 0.5], [0.64, m]], [b, [0.36, m], [0.64, m], [1 - w, 0.5], [0.64, 1 - m], [0.36, 1 - m], [w, 0.5]]],
  arch: (a, mid = true) => [[a, [0, 0], [0.25, 0], [0.25, 0.4], [0.5, 0.66], [0.75, 0.4], [0.75, 0], [1, 0], [1, 1], ...(mid ? [[0.5, 1]] : []), [0, 1]]],
  pane: (a) => [[a, [0, 0], [1, 0], [0.72, 0.22], [0.28, 0.22], [0.28, 0.54], [0, 1]], [a, [1, 0], [1, 1], [0, 1], [0.28, 0.54], [0.5, 0.78], [0.72, 0.54], [0.72, 0.22]]],
};
/** 从 lo 往上一圈一圈接着画：[[多高, 花样, 上边的节点错不错半格], ...] */
function climb(s, n, lo, list, turn = 0) {
  for (const [h, cells, half] of list) { band(s, n, lo, lo + h, cells, turn); lo += h; if (half) turn += 0.5; }
  return [lo, turn];
}
/** 封顶：一圈节点围一块 */
const lid = (s, n, lat, tone, turn = 0) => s.ring(range(n, (i) => s.node(at(lat, ((i + turn) * 360) / n))), { euler: true, color: tone, line: 'line' });
/** 一样宽的飘带：m 条从 hi 飘到 lo 度，wide(t) 半宽几度，path(t) 往一边偏几度，两头收尖 */
function strands(s, m, hi, lo, { wide, path, tone }) {
  const rows = Math.max(2, Math.round((hi - lo) / 11)), p = (i, q, d) => { const t = q / rows, a = hi + (lo - hi) * t; return at(a, (i * 360) / m + path(t) + (d * wide(t)) / cos(a)); };
  for (let i = 0; i < m; i++) for (let q = 0; q < rows; q++) s.face(q === rows - 1 ? [p(i, q, -1), p(i, q, 1), p(i, q + 1, 0)] : !q ? [p(i, 0, 0), p(i, 1, 1), p(i, 1, -1)] : [p(i, q, -1), p(i, q, 1), p(i, q + 1, 1), p(i, q + 1, -1)], { color: tone, line: 'line' });
}
/** 过几个点的顺滑曲线 */
function smooth(pts, per = 40) {
  const p = (i) => pts[Math.max(0, Math.min(pts.length - 1, i))];
  return pts.slice(1).flatMap((_, i) => range(per, (k) => {
    const t = k / per, [a, b, c, d] = [p(i - 1), p(i), p(i + 1), p(i + 2)];
    return [0, 1].map((j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3));
  }));
}
/** 旋床：轮廓上每一点归离它最近的那层。回一段一段 { ratio 哪层, lo, hi 度, t 在轮廓上走到几成 }，每段至少 low 度高，同一层的两段隔开 4.6 度 */
function lathe(curve, radii, lat, low = 6) {
  const runs = [];
  curve.forEach(([x, z], i) => {
    const R = Math.hypot(x, z), a = up(z, x), k = radii.reduce((b, v, j) => (Math.abs(v - R) < Math.abs(radii[b] - R) ? j : b), 0), last = runs.at(-1);
    if (last?.k === k) Object.assign(last, { lo: Math.min(last.lo, a), hi: Math.max(last.hi, a), end: i }); else runs.push({ k, lo: a, hi: a, from: i, end: i });
  });
  return radii.flatMap((ratio, k) => {
    const all = runs.filter((v) => v.k === k).map(({ lo, hi, from, end }) => { const mid = (lo + hi) / 2, h = Math.max(low, hi - lo) / 2; return { ratio, lo: Math.max(-lat, mid - h), hi: Math.min(lat, mid + h), t: (from + end) / 2 / (curve.length - 1) }; }).sort((a, b) => a.lo - b.lo);
    for (let i = 1; i < all.length; i++) { const over = 4.6 - all[i].lo + all[i - 1].hi; if (over > 0) { all[i - 1].hi -= over / 2; all[i].lo += over / 2; } }
    return all.filter((b) => b.hi - b.lo > 4.2);
  });
}
/** 这段放得下几格：从 n 起减半、减到三分之一……，格里横着最窄占 wide 格。一格也放不下回 0 */
const room = (n, b, wide = 0.5) => [1, 2, 3, 4, 6].map((d) => n / d).find((m) => m % 1 === 0 && m > 4 && 2 * cos(Math.max(Math.abs(b.lo), Math.abs(b.hi))) * Math.sin(((180 * wide) / m) * RAD) > 0.0725) ?? 0;
/** 旋出来的一段铺上花样，太高的分几行、行行错半格。细得放不下花样的地方铺素的 */
function coat(L, b, n, cells, tall = 16) {
  const m = room(n, b), q = Math.max(1, Math.round((b.hi - b.lo) / tall)), h = (b.hi - b.lo) / q;
  for (let k = 0; k < (m && q); k++) band(L.on(b.ratio), m, b.lo + h * k, b.lo + h * (k + 1), typeof cells === 'function' ? cells : cells[k % cells.length], k / 2);
  if (!m) { const lo = Math.max(b.lo, -85), hi = Math.min(b.hi, 85); if (hi - lo > 4.2) band(L.on(b.ratio), room(12, { lo, hi }, 1), lo, hi, C.solid(0)); }
  return [m, q / 2];
}

/** 经度差，-180 到 180 */
const off = (a, b) => ((((a - b) % 360) + 540) % 360) - 180;
/**
 * 一瓣一瓣竖着铺的球：24 瓣，两头各盖一块。cut(i) 是第 i 瓣从下往上的几道边，一道边是一串 [横（离瓣的中线几度）, 纬度]；
 * 边是 [下, 上] 一对的，中间是洞；回 null 整瓣不铺。两瓣共用的那条经线上，隔壁有节点的地方也要加节点
 */
function gores(cut) {
  const s = new Sheet(), W = 7.5, end = (y) => [[-W, y], [W, y]], X = (i, x) => FRONT + i * 15 + x, seams = range(24, () => new Set());
  const cuts = range(24, (i) => { const c = cut(i); return c ? [end(-68), ...c.map((e) => (typeof e === 'number' ? end(e) : e)), end(68)] : []; });
  const sides = (e) => { const [low, high] = Array.isArray(e[0][0]) ? e : [e, e]; return [low, high]; };
  cuts.forEach((edges, i) => edges.flatMap(sides).forEach((e) => { for (const [x, y] of e) if (Math.abs(x) === W) seams[(i + (x > 0 ? 1 : 0)) % 24].add(y); }));
  cuts.forEach((edges, i) => {
    const seam = (k, a, b) => [...seams[k % 24]].filter((y) => y > a + 1e-6 && y < b - 1e-6).sort((p, q) => p - q);
    // 洞边先画，颜色和瓣与瓣之间的缝不一样
    for (const e of edges.slice(1, -1)) for (const q of sides(e)) if (Math.abs(q[0][1]) < 68) q.slice(1).forEach((b, k) => { const a = q[k]; s.line(s.node(at(a[1], X(i, a[0]))), s.node(at(b[1], X(i, b[0]))), { color: Array.isArray(e[0][0]) ? 'rim' : 'soft' }); });
    edges.slice(1).forEach((e, k) => {
      const low = sides(edges[k])[1], high = sides(e)[0]; if (low[0][1] === high[0][1] && low.length === high.length) return;
      const L = seam(i, low[0][1], high[0][1]).map((y) => [-W, y]), R = seam(i + 1, low.at(-1)[1], high.at(-1)[1]).map((y) => [W, y]);
      s.face([...low, ...R, ...[...high].reverse(), ...L.reverse()].map(([x, y]) => at(y, X(i, x))), { color: 0, line: 'line' });
    });
  });
  // 两头：瓣都在就盖一整块，有几瓣切掉了就盖两块缺角的，尖在极点上
  for (const y of [-68, 68]) {
    const gone = range(24, (i) => { const e = cuts[i].at(y < 0 ? 1 : -2); return !e || (Array.isArray(e[0][0]) && e[y < 0 ? 0 : 1].every(([, b]) => b === y)); }), from = gone.findIndex((g, i) => g && !gone[(i + 1) % 24]) + 1, many = gone.filter((g) => !g).length;
    if (!from) { s.face(range(24, (k) => at(y, X(k, W))), { color: 0, line: 'soft' }); continue; }
    s.line(s.node([0, y, 0]), s.node(at(y, X(from + (many >> 1), -W))), { color: 'soft' });
    for (const [a, b] of [[0, many >> 1], [many >> 1, many]]) s.face([...range(b - a + 1, (k) => at(y, X(from + a + k, -W))), [0, y, 0]], { color: 0, line: 'rim' });
  }
  return s;
}
/** 南瓜灯的眼睛和嘴，只写右半边。从中间那瓣往右数第 0～3 瓣，各是 [洞的下边, 洞的上边]；[横, 纬度]，横是离这一瓣中线几度 */
const EYES = [
  { 1: [[[-7.5, 13], [7.5, 13]], [[-7.5, 13], [7.5, 35]]], 2: [[[-7.5, 13], [7.5, 13]], [[-7.5, 35], [7.5, 13]]] },
  { 1: [[[-7.5, 13], [7.5, 11]], [[-7.5, 13], [7.5, 23]]], 2: [[[-7.5, 11], [1, 13], [7.5, 28]], [[-7.5, 23], [7.5, 28]]] },
  { 1: [[[-7.5, 13], [0, 20], [7.5, 23]], [[-7.5, 13], [-3.5, 28], [7.5, 36]]], 2: [[[-7.5, 23], [0, 20], [7.5, 13]], [[-7.5, 36], [3.5, 28], [7.5, 13]]] },
];
const MOUTHS = [
  { 0: [[[-7.5, -36], [7.5, -36]], [[-7.5, -14], [7.5, -14]]], 1: [[[-7.5, -36], [7.5, -31]], [[-7.5, -14], [-7.5, -23], [0, -23], [0, -12.5], [7.5, -11]]], 2: [[[-7.5, -31], [-7.5, -19], [0, -17], [0, -26], [7.5, -20]], [[-7.5, -11], [7.5, -6]]], 3: [[[-7.5, -20], [7.5, 2]], [[-7.5, -6], [7.5, 2]]] },
  { 0: [[[-7.5, -38], [0, -29], [7.5, -38]], [[-7.5, -12], [0, -20], [7.5, -12]]], 1: [[[-7.5, -38], [0, -27], [7.5, -32]], [[-7.5, -12], [0, -18.5], [7.5, -9]]], 2: [[[-7.5, -32], [0, -20.5], [7.5, -20]], [[-7.5, -9], [0, -13.5], [7.5, -6]]], 3: [[[-7.5, -20], [7.5, 2]], [[-7.5, -6], [7.5, 2]]] },
];
const NOSE = [[[-7.5, -1], [7.5, -1]], [[-7.5, -1], [0, 8], [7.5, -1]]];

export default [
  { id: 'laputa', name: '天空之城', lat: 75, make(r, lat) {
    const L = stack(lat), full = lat > 80, tones = r.pick([[1, 0, 1], [1, 1, 1], [0, 1, 1], [1, 0, 0]]), ns = r.pick([[20, 15, 12], [18, 15, 12], [20, 16, 10]]), rock = r.pick([[2, 2, 0], [2, 2, 2, 1], [2, 0]]), roof = r.pick([(i) => (i % 2 ? 2 : 0), () => 2, () => 0]);
    // 岛边一圈矮墙，往里两圈拱廊一圈比一圈高，墙头都有垛口，正中一座尖塔
    const wall = (R, z, n, tone, h, cells) => { const [top] = climb(L.on(R), n, up(z, Math.sqrt(R * R - z * z)), [[h, cells]]); band(L.on(R), n, top, top + 5, C.half(tone)); };
    wall(1, -0.02, ns[0], tones[0], 5, C.wide(tones[0])); wall(0.8, 0.04, ns[1], tones[1], 16, C.arch(tones[1])); wall(0.6, 0.18, ns[2], tones[2], 22, C.arch(tones[2]));
    [[0.7, 53, 65, 12], [0.8, 62, 72, 12], ...(full ? [[0.9, 68, 77, 10], [1, 74, 81, 8]] : [])].forEach(([R, lo, hi, m]) => band(L.on(R), m, lo, hi, (i) => C.solid(roof(i)))); lid(L.on(full ? 1.1 : 0.9), full ? 6 : 12, full ? 81 : 74, 1);
    // 底下是一块倒挂的石头
    const deep = r.num(0.9, 1.08), curve = smooth([[0.97, -0.2], [0.8, -0.36], [0.55, -0.56], [0.3, -0.78], [0.12, -deep]]);
    for (const b of lathe(curve, [0.7, 0.8, 0.9, 1, 1.1], lat, 9)) coat(L, b, 20, () => C.zig(r.pick(rock), r.pick(rock)));
    return L.done();
  } },
  { id: 'ufo', name: '飞碟', lat: 30, make(r, lat) {
    const L = stack(lat), n = r.pick([20, 24]), high = r.num(0.24, 0.36), top = Math.min(lat, 70), rows = M.evenRows(top, Math.max(1, Math.round((top - 14) / 14)), 14), dome = L.on(0.44), glass = r.pick([[1, 1], [1, 0], [0, 1]]), look = r.int(0, 3), rings = steps(0.56, 0.93, r.pick([4, 5, 6])), tilt = spin([1, 0, 0.4], r.num(2, 5));
    rows.slice(1).forEach((hi, k) => band(dome, 12, rows[k], hi, C.zig(...glass), k / 2));
    if (lat >= 75) lid(dome, 12, top, 1, (rows.length - 1) / 2);
    const curve = range(100, (i) => [0.44 + (0.56 * i) / 100, high * (1 - i / 100) ** 0.9 + 0.01]), hull = (i, j) => [i % 2 ? 0 : 2, i % 4 ? 0 : 2, (i + j) % 4 < 2 ? 0 : 2, j % 2 ? 0 : 2][look];
    for (const b of lathe(curve, rings, lat, 7)) band(L.on(b.ratio), n, b.lo, b.hi, (i) => C.solid(hull(i, rings.indexOf(b.ratio))));
    // 边上一圈舷窗，肚子底下一束光
    climb(L.on(1), n, -9, [[17, r.pick([C.gem(0, 1, 0.24, 0.28), C.pane(0), C.spot(0, 1, 0.26, 0.24)])]]);
    if (lat >= 75) [...rings, 1].forEach((R) => { const a = Math.min(lat - 3, 90 - Math.asin((0.1 + 0.34 * (R - 0.5)) / R) / RAD), b = { lo: a - 3, hi: a + 3 }; band(L.on(R), room(16, b, 1), -b.hi, -b.lo, C.solid(1)); });
    return L.done(() => ({ rot: tilt }));
  } },
  { id: 'arena', name: '角斗场', lat: 15, make(r, lat) {
    const L = stack(lat), n = r.pick([18, 20]), low = lat < 30, tones = r.pick([[0, 1, 0], [0, 0, 1], [1, 0, 1], [0, 0, 0]]), h = low ? 14.5 : r.num(14.5, 15.5), aisle = r.pick([4, 5, 6]), k = r.pick([3, 5, 7]);
    climb(L.on(1), n, low ? -14.5 : -18, [[h, C.arch(tones[0], false)], [h, C.pane(tones[1])], ...(low ? [] : [[h, C.pane(tones[2])]])]);
    // 里面一级一级的看台，隔几格空一条过道
    range(k, (j) => { const a = 11 - 3.4 * j; band(L.on(0.9 - 0.085 * j), n, a - 3.3, a + 3.3, (i) => (i % aisle ? C.solid(j % 2 ? 2 : 1) : [])); });
    return L.done();
  } },
  { id: 'cup', name: '金樽', lat: 75, make(r, lat) {
    const L = stack(lat), n = r.pick([14, 16, 18]), look = r.int(0, 3), stem = Math.max(0.12, 0.75 / Math.tan((lat - 3) * RAD)), curve = smooth([[r.num(0.62, 0.74), 0.38], [0.62, 0.05], [0.5, -0.3], [stem + 0.12, -0.5], [stem, -0.62], [stem, -0.78], [stem + 0.08, -0.88], [r.num(0.42, 0.52), -0.94]]);
    for (const b of lathe(curve, steps(0.56, 1.05, 8), lat)) {
      const lo = Math.max(b.lo, -M.topFor(2.6 * n)), h = b.hi - lo;
      if (h < 30) coat(L, b, n, [b.t < 0.08 ? C.solid(1) : C.zig(0, 1)], 99);
      else climb(L.on(b.ratio), n, lo, look ? [[h * 0.36, C.leaf(0, 1), 1], [h * 0.14, C.solid(2)], [h * 0.5, look > 2 ? C.gem(0, 2) : look > 1 ? C.leaf(0, 1) : C.zig(0, 1)]] : range(4, (k) => [h / 4, C.zig(k % 2, 1 - (k % 2)), 1]));
    }
    return L.done();
  } },
  { id: 'vase', name: '花瓶', lat: 75, make(r, lat) {
    const L = stack(lat), n = r.pick([12, 14, 16]), thin = 1.05 / Math.tan((lat - 2) * RAD), neck = Math.max(r.num(0.13, 0.19), thin * 0.8), kind = r.pick(['spring', 'long', 'gourd', 'plum']), foot = r.num(0.24, 0.32);
    // 玉壶春、长颈瓶、葫芦瓶、梅瓶
    const shape = {
      spring: [[foot, -0.8], [foot * 0.85, -0.7], [0.45, -0.46], [0.6, -0.1], [0.5, 0.3], [neck * 1.4, 0.56], [neck, 0.72], [neck * 1.1, 0.88], [0.34, 1.02]],
      long: [[foot, -0.76], [foot * 0.9, -0.68], [0.5, -0.4], [0.6, 0], [0.42, 0.42], [neck, 0.66], [neck, 0.9], [neck, 1.1], [neck * 1.35, 1.18]],
      gourd: [[foot, -0.62], [0.46, -0.42], [0.6, 0], [0.45, 0.38], [0.24, 0.6], [0.32, 0.82], [0.22, 1.02], [thin * 1.05, 1.12], [thin * 1.1, 1.2]],
      plum: [[foot, -0.98], [foot * 0.9, -0.88], [0.36, -0.55], [0.56, -0.12], [0.58, 0.2], [0.4, 0.45], [neck, 0.6], [neck * 1.4, 0.7]],
    }[kind];
    const curve = smooth(shape), far = curve.map((p) => Math.hypot(...p));
    for (const b of lathe(curve, steps(0.6, Math.max(...far), 8), lat)) {
      const most = M.topFor(2.4 * n), lo = Math.max(b.lo, -most), h = Math.min(b.hi, most) - lo;
      if (h > 60) climb(L.on(b.ratio), n, lo, [[h * 0.24, C.leaf(0, 1), 1], [h * 0.07, C.solid(2)], [h * 0.19, C.zig(1, 0), 1], [h * 0.19, C.zig(0, 1), 1], [h * 0.07, C.solid(2)], [h * 0.24, C.leaf(1, 0), 1]]);
      else coat(L, b, n, [b.t > 0.92 ? C.solid(2) : C.zig(0, 1)], 20);
    }
    return L.done();
  } },
  { id: 'jelly', name: '水母', lat: 75, tight: 1.3, make(r, lat) {
    const n = r.pick([14, 16, 18]), low = r.num(15, 21), top = 68, bell = new Sheet(), hair = new Sheet(), arms = new Sheet(), way = r.pick([-1, 1]), lean = way * r.num(30, 60), wave = r.num(4, 7), ph = r.num(0, 6), P = (y, x) => at(y, (x * 360) / n);
    // 伞：封了顶的半个球，伞边一圈圆齿
    band(bell, n, low, (low + top) / 2, C.solid(0)); band(bell, n, (low + top) / 2, top, C.solid(0)); lid(bell, n, top, 0);
    for (let i = 0; i < n; i++) bell.face([P(low, i), P(low, i + 1), P(low - 5, i + 0.82), P(low - 9, i + 0.5), P(low - 5, i + 0.18)], { color: 0, line: 'line', euler: [true] });
    // 须子：一圈细线往一边漂，一长一短
    const drift = (y, k) => lean * ((low - y) / 90) ** 1.4 + k * Math.sin((low - y) / 11 + ph);
    range(n, (i) => { const end = i % 2 ? -75 : -50, rows = Math.ceil((low - end) / 8), p = range(rows + 1, (k) => { const y = low + ((end - low) * k) / rows; return hair.node(at(y, ((i + 0.5) * 360) / n + drift(y, wave))); }); p.slice(1).forEach((b, k) => hair.line(p[k], b, { color: 'line' })); });
    // 口腕：中间几条宽带子，越往下越窄
    strands(arms, r.int(5, 6), 40, -72, { tone: 0, wide: (t) => 17 * (1 - t) + 3, path: (t) => way * 34 * t + wave * 1.6 * Math.sin(t * 9 + ph) });
    const four = r.num(0, 90), tones = (p) => { const [a, b, c] = p.tones; return Math.max(...baseOf(p).tones[0]) < 60 ? [c, b, a] : [a, b, c]; };
    // 伞里透出四个亮圈，伞边每一瓣一道亮光
    const skin = (pal) => {
      const [main, pale, deep] = tones(pal), white = mix(pale, [255, 255, 255], 0.3);
      return (p) => {
        const c = Math.cos(p.lat * RAD), t = (p.lat - low) / (90 - low), x = ((((p.lon * n) / 360) % 1) - 0.5) * (360 / n) * c, up = p.lat - low, ring = Math.hypot((((p.lon + four) % 90) - 45) * c, p.lat - 56);
        const lit = Math.max(cover(Math.abs(ring - 8) - 1.6, 3), up > 1 ? cover(Math.abs(x) - 1.6 * (1 - up / 13), 1.5) : 0), base = mix(mix(deep, main, t * 3), pale, Math.max(0, t - 0.4));
        return lit > 0.6 ? glow(mix(base, white, lit)) : mix(base, white, lit);
      };
    };
    const flow = (pal) => { const [main, pale] = tones(pal); return (y) => mix(main, pale, 0.6 + y / 90); };
    return all([{ ratio: 0.74, sheet: plain(arms, lat), cells: (pal) => paint((p) => flow(pal)(p.lat)) }, { ratio: 0.9, sheet: plain(hair, lat), colors: (pal) => (_, v) => [...flow(pal)(latOf(v)).map(Math.round), 255] }, { ratio: 1, sheet: plain(bell, lat), cells: (pal) => paint(skin(pal)) }]);
  } },
  { id: 'mushroom', name: '蘑菇', lat: 75, make(r, lat) {
    const L = stack(lat), n = r.pick([10, 11, 12]), cap = L.on(0.78), stem = Math.max(r.num(0.18, 0.26), 0.8 / Math.tan((lat - 4) * RAD)), look = r.int(0, 2), spot = (k) => (look === 1 && k === 1 ? 2 : 1);
    climb(cap, n, 0, [[6, C.wide(0)], ...range(3, (k) => [17.5, look === 2 ? (i) => C.spot(0, (i + k) % 3 ? 1 : 2) : C.spot(0, spot(k)), 1])]);
    climb(cap, n, 58.5, [[11.5, C.wide(0)]], 1.5); lid(cap, 2 * n, 70, look ? 1 : 0, 3);
    // 伞底一圈褶、菌环、往下变粗的柄
    band(L.on(0.7), 24, -11, -3, C.zig(1, 2)); band(L.on(0.6), 16, -30, -20, r.odds(0.5) ? C.zig(1, 0) : C.solid(1));
    for (const b of lathe(smooth([[stem * 1.2, -0.2], [stem, -0.5], [stem * 1.2, -0.8], [stem * r.num(1.5, 2), -0.96]]), [0.4, 0.5, 0.6, 0.7, 0.78, 0.86, 0.95, 1.04], lat, 8)) coat(L, b, 12, [C.solid(1)], 99);
    return L.done();
  } },
  { id: 'pumpkin', name: '南瓜灯', lat: 75, make(r, lat) {
    // 前后两张脸，里面一颗亮球当蜡烛
    const faces = [0, 12].map(() => ({ eyes: r.pick(EYES), mouth: r.pick(MOUTHS) })), flip = (e) => e.map((q) => q.map(([x, y]) => [-x, y]).reverse());
    const cut = (i) => {
      const f = faces[i > 5 && i < 18 ? 1 : 0], k = ((i + 6) % 12) - 6, j = Math.abs(k), on = (e) => (e ? [k < 0 ? flip(e) : e] : []);
      if (j > 3) return [-33, 2, 35];
      return [j === 3 ? -33 : -53, ...on(f.mouth[j]), ...(j === 1 || j === 2 ? [-1] : []), ...(j ? on(f.eyes[j]) : [NOSE, 13]), j === 3 ? 35 : 42];
    };
    const skin = (p) => { const u = off(p.lon, FRONT) / 15 + 100.5, bulge = Math.sin(Math.PI * (u % 1)) ** 0.7, c = mix([136, 40, 6], [255, 138, 24], bulge); return p.lat > 76 + 5 * Math.cos(p.lon * RAD * 6) ? mix([26, 80, 30], [90, 160, 60], bulge) : shade(c, 1 - 0.45 * (p.lat / 90) ** 2); };
    // 火是调色板的主色，水墨没有颜色就用黄的
    const grey = ([c]) => Math.max(...c) - Math.min(...c) < 60, flame = (p) => mix(grey(baseOf(p).tones) ? [255, 190, 50] : p.tones[0], [255, 255, 255], 0.12), hot = (c) => mix(c, c[0] > 200 && c[2] < 110 ? [255, 236, 110] : [255, 255, 255], 0.45), fire = (pal) => (y) => mix(hot(flame(pal)), flame(pal), Math.abs(y) / 40);
    return all([
      { ratio: 1, sheet: plain(gores(cut), lat), cells: () => paint(skin), colors: (pal) => (tone) => [...(tone === 'rim' ? mix(flame(pal), [255, 255, 255], 0.6) : { line: [120, 36, 6], soft: [150, 62, 10] }[tone] ?? [240, 116, 20]).map(Math.round), 255] },
      { ratio: 0.925, sheet: ball(lat), cells: (pal) => paint((p) => glow(fire(pal)(p.lat))), colors: (pal) => (_, v) => [...fire(pal)(latOf(v)).map(Math.round), 255] },
    ]);
  } },
  { id: 'melon', name: '西瓜', lat: 75, make(r, lat) {
    // 上半个切掉一牙，露出红瓤。画不到顶的开个窗
    const n = noise(r), wide = r.int(2, 3), middle = wide > 2 ? 0 : r.pick([-1, 1]), thick = r.num(5, 7), top = lat < 90 ? 56 : 90, HOLE = [-6, Math.min(68, top)].map((y) => [[-7.5, y], [7.5, y]]);
    const sheet = plain(gores((i) => (Math.abs(((i - middle + 36) % 24) - 12) > wide ? [-34, 0, 34] : [-34, HOLE])), lat);
    const skin = (p) => {
      const x = off(p.lon, FRONT + middle * 15), side = (Math.abs(x) - 7.5 * (2 * wide + 1)) * Math.cos(p.lat * RAD), up = Math.max(-6 - p.lat, p.lat - top), edge = side < 0 ? up : up < 0 ? side : Math.hypot(side, up);
      if (edge < 4.2) return edge < 2.4 ? [238, 248, 214] : [170, 210, 124];
      const u = Math.abs(((off(p.lon, FRONT) + 375) / 30) % 1 - 0.5) * 30, w = thick + 5 * n(p.x * 7, p.y * 7, p.z * 7, 2);
      return mix([18, 70, 34], n(p.x * 9, p.y * 3, p.z * 9, 2) > 0.24 ? [84, 146, 62] : [134, 190, 84], cover(w - u, 2.4));
    };
    // 瓜子：一粒 3 格宽、4 格高，一行一行错开；[从赤道数第几行起, 这一行绕一圈几粒]
    const rows = [[0, 20], [10, 20], [20, 16], [28, 16], [36, 16]], flesh = (p) => {
      const e = p.row < 60 ? 59 - p.row : p.row - 60, k = rows.findLastIndex(([from]) => e >= from), step = p.of / rows[k][1], y = e - rows[k][0] - (k < 2 ? 3 : 2), x = Math.abs(((p.col + (k % 2 ? step >> 1 : 0)) % step) - (step >> 1));
      if (e < 44 && y >= 0 && y < 4 && x <= (y % 3 ? 1 : 0)) return [34, 16, 18];
      return mix([255, 66, 66], [222, 30, 44], 0.5 + 0.9 * n(p.x * 4, p.y * 4, p.z * 4));
    };
    return all([{ ratio: 1, sheet, cells: () => paint(skin), colors: () => (tone) => ({ rim: [238, 248, 214, 255], line: [38, 90, 42, 255], soft: [38, 90, 42, 255] })[tone] ?? [90, 150, 66, 255] }, { ratio: 0.925, sheet: ball(lat), cells: () => paint(flesh), colors: () => () => [150, 16, 30, 255] }]);
  } },
  { id: 'temple', name: '天坛', lat: 75, make(r, lat) {
    const L = stack(lat), full = lat > 80, posts = r.pick([8, 10, 12, 16]), tile = r.pick([(i) => (i % 2 ? 2 : 0), () => 0, (i) => (i % 3 ? 0 : 2)]), wider = r.num(-2, 2);
    // 三重檐：伞一样的顶一重比一重小，檐口镶一圈边
    const eave = (R, lo, hi, m) => { band(L.on(R), m, lo, lo + 4.6, C.solid(1)); band(L.on(R), m, lo + 4.6, hi, (i) => C.solid(tile(i))); };
    eave(0.7, 41 + wider, 57, 24); eave(0.86, 55 + wider, 68, 24); eave(0.98, 63, 73.5, 16);
    if (full) { band(L.on(1.05), 12, 71, 80, (i) => C.solid(tile(i))); band(L.on(1.13), 6, 77, 84, C.solid(0)); lid(L.on(1.22), 5, 82, 1); } else lid(L.on(1.08), 12, 74, 1);
    for (const [a, b] of [[-14, 2], [2, 18], [18, 34]]) band(L.on(0.5), posts, a, b, C.half(2, 0.35));
    // 圜丘：一圈比一圈大的台子，边上立着栏板
    for (const [R, z] of [[0.7, -0.22], [0.86, -0.3], [full ? 1.05 : 1.08, -0.38]]) climb(L.on(R), 24, up(z, Math.sqrt(R * R - z * z)) - 5, [[5, C.solid(1)], [5, (i) => (i % 2 ? C.solid(1) : [])]]);
    return L.done();
  } },
  { id: 'pharos', name: '灯塔', lat: 75, make(r, lat) {
    const L = stack(lat), K = 8, beams = r.pick([2, 2, 3]), thin = 1 / Math.tan((lat - 1.5) * RAD), foot = Math.max(r.num(0.24, 0.3), 1.04 * thin), n = r.pick([12, 14, 16]), sea = r.pick([[2, 0], [2, 1], [2, 2]]), stripe = r.pick([[0, 1], [0, 0, 1], [1, 0]]);
    range(K, (j) => {
      const t = j / (K - 1), z = 0.28 + 0.74 * t, x = Math.max(0.13, z * thin) + (foot - 0.13) * t, R = Math.hypot(x, z), s = L.on(R), a = up(z, x), big = 1.15 + 0.05 * j, b = { lo: -Math.min(lat, a + 9), hi: -a + 4 };
      band(s, room(12, b, 1), b.lo, b.hi, C.solid(stripe[j % stripe.length]));
      // 光柱：每层一片，都对着灯，离得越远越大。里圈转得快，日子久了甩成一条旋臂
      for (let k = 0; k < beams; k++) s.face([[-9, -3], [-4, -6], [4, -6], [9, -3], [9, 3], [4, 6], [-4, 6], [-9, 3]].map(([o, h]) => at(h * big, ((k + (beams - 2) / 2) * 360) / beams + o * big)), { color: 1, line: 'line' });
      // 礁石和海浪
      if (j > K - 4) band(s, n, -a + 9, -a + 21, C.zig(...sea), j / 2);
      if (j === K - 1) band(s, n, -a + 21, -a + 33, C.tip(1), j / 2 + 0.5);
    });
    const roof = L.on(0.32); band(roof, 8, 42, 55, C.solid(0)); band(roof, 8, 55, 68, C.solid(0)); lid(roof, 8, 68, 2);
    return L.done();
  } },
  // 八层枝子一层比一层小，尖朝下垂着，两种颜色轮着来；画得到顶就立一颗星
  { id: 'fir', name: '雪松', lat: 75, make(r, lat) {
    const L = stack(lat), K = 8, n = r.pick([9, 10, 12]), low = r.num(0.46, 0.56), end = Math.min(lat, 83);
    range(K, (j) => {
      const t = j / (K - 1), z = 0.16 + t, x = (low - 0.1) * (1 - t) + 0.15, lo = Math.min(end - 8, up(z, x)), hi = Math.min(end, lo + 24 - 6 * t), tone = j % 2 ? 0 : 2;
      band(L.on(Math.hypot(x, z)), room(n, { lo, hi }, 1), hi, lo, j > 1 ? C.tip(tone) : C.leaf(tone, null, 0.15), j / 2);
    });
    if (lat > 80) L.on(1.32).face(range(10, (i) => at(i % 2 ? 85.5 : 78, i * 36)), { color: 1, line: 'line' });
    return L.done();
  } },
];
