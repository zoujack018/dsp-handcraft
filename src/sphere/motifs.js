// 图案：给几个参数，回一层戴森球（Sheet）。从 166 份玩家的球里归出来的样子，加上几种没人画过的。
// 颜色先写调色板里的第几色（0、1、2…），框架写 'line'，拼整球的时候才换成真颜色。lat 是应力系统到多少度，图案自己不越线
import { add, angle, at, cross, dot, gap, latOf, lonOf, mul, RAD, slerp, unit } from './vec.js';
import { RULE, Sheet } from './sheet.js';
import { ambo, dual, facesOf, geodesic, links, SOLIDS, sunflower, truncate, voronoi } from './poly.js';

const range = (n, f = (i) => i) => Array.from({ length: n }, (_, i) => f(i));
const wrap = (i, n) => ((i % n) + n) % n;
/** 纬度圈排多高：每一格看着一样方（墨卡托那样），从 -top 到 top 排 rows 格 */
export function evenRows(top, rows, bottom = -top) {
  const up = (d) => Math.log(Math.tan((45 + d / 2) * RAD)), a = up(bottom), b = up(top);
  return range(rows + 1, (i) => (2 * Math.atan(Math.exp(a + ((b - a) * i) / rows))) / RAD - 90);
}
export const flatRows = (top, rows, bottom = -top) => range(rows + 1, (i) => bottom + ((top - bottom) * i) / rows);
/** 一圈最多能放几个、互相不挤（离得最近的节点 4.1 度） */
const roomAt = (lat, n) => 2 * Math.cos(lat * RAD) * Math.sin(Math.PI / n) >= RULE.node + 1e-3;

/** 这么多格的一圈最高能画到多少度 */
export const topFor = (n, lat = 90) => Math.min(lat, Math.acos(Math.min(1, (RULE.node + 2e-3) / (2 * Math.sin(Math.PI / n)))) / RAD);
/** 菱格要几行：tall 是一格的高宽比（1 正方，大了瘦高） */
export const rowsFor = (n, top, tall = 1, bottom = -top) => { const m = (d) => Math.log(Math.tan((45 + d / 2) * RAD)); return Math.max(2, Math.round((m(top) - m(bottom)) / ((Math.PI / n) * tall))); };
/**
 * 菱格：一圈一圈错开半格（莲花、菠萝、渐变花都是它）。n 一圈几个，lats 每圈的纬度，skew 每往上一圈转几格（0.5 是正菱格，别的数成了旋涡），
 *  fill(k, i) 第 k 行第 i 个铺第几色（null 不铺），bare 没铺的边也画，crown 两头的星形口也铺上第几色
 */
export function lattice({ n, lats, skew = 0.5, fill = () => 0, bare = true, crown = null }) {
  const s = new Sheet(), step = 360 / n, p = (k, i) => at(lats[k], (i + k * skew) * step), top = lats.length - 1;
  for (let k = 1; k < top; k++) for (let i = 0; i < n; i++) {
    // 第 k 行的菱形：下角在 k-1 行，左右角在 k 行，上角在 k+1 行
    const tone = fill(k, i, top), c = [p(k - 1, i + 1), p(k, i + 1), p(k + 1, i), p(k, i)];
    if (tone != null) s.fan(c, { color: tone, line: 'line' });
    else if (bare) s.face(c, { line: 'line', fill: false });
  }
  if (crown != null) for (const [k, j] of [[top, top - 1], [0, 1]]) {
    const ring = range(n, (i) => (k ? [p(k, i), p(j, i + 1)] : [p(k, i), p(j, i)])).flat();
    if (Math.abs(lats[k]) > 60) s.fan(ring, { color: crown, line: 'line' });
  }
  return s;
}
/** 旋带：n 条从南绕到北的带子，twist 一共绕多少度，wide 占这一格的几成，taper 到两头收窄 */
export function ribbons({ n, lat = 84, twist = 180, wide = 0.5, rows = 12, taper = 0, fill = () => 0, caps = true, ease = 0 }) {
  const s = new Sheet(), step = 360 / n, lats = flatRows(lat, rows);
  const lon = (k) => { const t = k / rows - 0.5; return twist * (t + ease * Math.sin(2 * Math.PI * t) / (2 * Math.PI)); };
  const half = (k) => (step * wide * (1 - taper * Math.abs((2 * k) / rows - 1) ** 2)) / 2;
  for (let i = 0; i < n; i++) for (let k = 0; k < rows; k++) {
    const tone = fill(i, k, rows), q = [at(lats[k], i * step + lon(k) - half(k)), at(lats[k], i * step + lon(k) + half(k)), at(lats[k + 1], i * step + lon(k + 1) + half(k + 1)), at(lats[k + 1], i * step + lon(k + 1) - half(k + 1))];
    if (tone != null) s.face(q, { color: tone, line: 'line', euler: [true, false, true, false] });
  }
  if (caps) for (const k of [0, rows]) for (let i = 0; i < n; i++) s.line(s.node(at(lats[k], i * step + lon(k) + half(k))), s.node(at(lats[k], (i + 1) * step + lon(k) - half(k))), { euler: true, color: 'line' });
  return s;
}
/** 砖墙：经纬格子，每行错开 shift 格，fill(k, i) 铺不铺；没铺的不画 */
export function bricks({ n, lats, shift = 0.5, wide = 0.5, tall = 0.7, fill = () => 0 }) {
  const s = new Sheet(), step = 360 / n;
  for (let k = 0; k < lats.length - 1; k++) for (let i = 0; i < n; i++) {
    const tone = fill(k, i);
    if (tone == null) continue;
    const o = (i + k * shift) * step, h = (step * wide) / 2, a = lats[k], b = lats[k] + (lats[k + 1] - lats[k]) * tall;
    s.face([at(a, o - h), at(a, o + h), at(b, o + h), at(b, o - h)], { color: tone, line: 'line', euler: [true, false, true, false] });
  }
  return s;
}
/** 赤道上一圈的带子，低应力等级也画得出来。style：solid 实心、saw 锯齿、gems 菱形、teeth 城垛、comb 蜂窝、star 星星、links 链环 */
export function belt({ style = 'solid', n = 24, half = 10, rows = 2, lift: up = 0 }) {
  const s = new Sheet(), step = 360 / n, P = (lat, i) => at(lat + up, i * step), line = 'line', flat = { euler: [true, false, true, false] };
  const quad = (a, b, i, j, color) => s.face([P(a, i), P(a, j), P(b, j), P(b, i)], { color, line, ...flat });
  const rim = (lat) => { for (let i = 0; i < n; i++) s.line(s.node(P(lat, i)), s.node(P(lat, i + 1)), { euler: true, color: line }); };
  if (style === 'solid') for (let k = 0; k < rows; k++) for (let i = 0; i < n; i++) quad(-half + (2 * half * k) / rows, -half + (2 * half * (k + 1)) / rows, i, i + 1, k % 2);
  if (style === 'check') for (let k = 0; k < rows; k++) for (let i = 0; i < n; i++) if ((i + k) % 2 === 0) quad(-half + (2 * half * k) / rows, -half + (2 * half * (k + 1)) / rows, i, i + 1, k % 2);
  if (style === 'saw') for (let i = 0; i < n; i++) {
    s.face([P(-half, i), P(-half, i + 1), P(half, i + 0.5)], { color: 0, line, euler: [true, false, false] });
    s.line(s.node(P(half, i + 0.5)), s.node(P(half, i + 1.5)), { euler: true, color: line });
  }
  if (style === 'gems') for (let i = 0; i < n; i++) s.face([P(-half, i + 0.5), P(0, i + 1), P(half, i + 0.5), P(0, i)], { color: i % 2, line });
  if (style === 'teeth') for (let i = 0; i < n; i++) { quad(-half, 0, i, i + 0.5, 0); quad(-half, 0, i + 0.5, i + 1, 0); quad(0, half, i, i + 0.5, 1); }
  if (style === 'comb') for (let i = 0; i < n; i++) {
    s.face([P(-half, i + 0.5), P(-half / 2, i + 1), P(half / 2, i + 1), P(half, i + 0.5), P(half / 2, i), P(-half / 2, i)], { color: i % 2 ? 1 : 0, line, fill: i % 2 === 0 });
  }
  if (style === 'star') for (let i = 0; i < n; i++) {
    const c = [0, i * step], w = step / 2, tip = range(8, (k) => { const r = k % 2 ? 0.46 : 1, o = (k * 45) * RAD; return at(up + c[0] + half * r * Math.sin(o), c[1] + w * r * Math.cos(o)); });
    s.face(tip, { color: 0, line });
  }
  if (style === 'ladder') { rim(-half); rim(half); for (let i = 0; i < n; i++) if (i % 2) quad(-half, half, i, i + 1, 0); }
  return s;
}
/** 回纹：一条线绕着赤道拐来拐去（只有框架），wide 铺一条底 */
export function meander({ n, half = 12, lift: up = 0 }) {
  const s = new Sheet(), step = 360 / n, h = (half * 2) / 3, P = (x, y) => at(up - half + y * h, x * step / 4);
  for (let i = 0; i < n; i++) {
    const walk = [[0, 0], [0, 3], [3, 3], [3, 1], [2, 1], [2, 2], [1, 2], [1, 0], [4, 0]].map(([x, y]) => s.node(P(i * 4 + x, y)));
    walk.slice(1).forEach((b, k) => s.line(walk[k], b, { euler: true, color: 'line' }));
  }
  return s;
}
/** 纺锤：两头尖的竖叶子，lo 到 hi 度，wide 最宽处占一格几成，lean 往一边倒几度 */
export function spindles({ n, lo, hi, wide = 0.8, lean = 0, rows = 6, turn: off = 0, tone = () => 0 }) {
  const s = new Sheet(), step = 360 / n;
  for (let i = 0; i < n; i++) {
    const p = (k, side) => { const t = k / rows; return at(lo + (hi - lo) * t, (i + off) * step + lean * (t - 0.5) + side * Math.sin(Math.PI * t) * (step * wide) / 2); };
    for (let k = 0; k < rows; k++) {
      const q = k === 0 ? [p(0, 0), p(1, 1), p(1, -1)] : k === rows - 1 ? [p(k, -1), p(k, 1), p(rows, 0)] : [p(k, -1), p(k, 1), p(k + 1, 1), p(k + 1, -1)];
      s.face(q, { color: tone(i, k), line: 'line' });
    }
  }
  return s;
}
/** 花瓣：n 片从 base 长到 tip 的尖瓣，belly 最宽在几成高，foot 根部有最宽处的几成，bend 往一边弯几度。相邻两片不挨着的地方留够手画要的空 */
export function petals({ n, base, tip, belly = 0.5, foot = 0.55, bend = 0, rows = 4, turn: off = 0, tone = () => 0 }) {
  const s = new Sheet(), step = 360 / n, lat = (t) => base + (tip - base) * t;
  for (let i = 0; i < n; i++) {
    const mid = (t) => (i + off) * step + bend * t * t;
    const half = (t) => {
      const w = t < belly ? foot + (1 - foot) * Math.sin((t / belly) * (Math.PI / 2)) : Math.cos(((t - belly) / (1 - belly)) * (Math.PI / 2)) ** 0.75;
      return Math.min((w * step) / 2, (step - 4.6 / Math.cos(lat(t) * RAD)) / 2);
    };
    const side = (k, d) => at(lat(k / rows), mid(k / rows) + d * half(k / rows));
    for (let k = 0; k < rows; k++) s.face(k === rows - 1 ? [side(k, -1), side(k, 1), at(tip, mid(1))] : [side(k, -1), side(k, 1), side(k + 1, 1), side(k + 1, -1)], { color: tone(i, k), line: 'line', euler: [k === 0, false, false, false] });
  }
  return s;
}

/** 整块都在线内的面。边长的中间要加节点，直着连的中间比两头高，也得在线内 */
const within = (m, lat) => facesOf(m).filter((f) => f.p.every((p, i) => Math.abs(latOf(p)) <= lat + 0.49 && (gap(p, f.p[(i + 1) % f.n]) < RULE.frame - 1e-3 || Math.abs(latOf(slerp(p, f.p[(i + 1) % f.n], 0.5))) <= lat + 0.49)));
/** 多边形铺满：fill(面) 铺第几色 */
export function tiles({ mesh, lat = 90, fill = () => 0, bare = true }) {
  const s = new Sheet();
  for (const f of within(mesh, lat)) {
    const tone = fill(f);
    if (tone != null) s.fan(f.p, { color: tone, line: 'line' });
    else if (bare) s.face(f.p, { line: 'line', fill: false });
  }
  return s;
}
/** 窗格：每面往里缩一圈。hole 中间留洞、铺一圈边；island 反过来，只铺中间；both 边和中间两种颜色 */
export function windows({ mesh, lat = 90, inset = 0.35, style = 'hole', twist = 0, fill = () => 0 }) {
  const s = new Sheet();
  for (const f of within(mesh, lat)) {
    const tone = fill(f), inner = f.p.map((p, i) => slerp(twist ? slerp(p, f.p[(i + 1) % f.n], twist) : p, f.mid, inset));
    if (tone == null) { s.face(f.p, { line: 'line', fill: false }); continue; }
    if (style !== 'island') f.p.forEach((p, i) => { const j = (i + 1) % f.n; s.face([p, f.p[j], inner[j], inner[i]], { color: tone, line: 'line' }); });
    if (style !== 'hole') s.fan(inner, { color: style === 'both' ? 1 : tone, line: 'line' });
  }
  return s;
}
/**
 * 星纹（伊斯兰花窗的画法）：每条边的中点往两边的面里伸两条线，和隔壁的碰头。每面中间一颗星、每个角一朵花。
 *  sharp 碰头的地方离面心几成（小的瘦、大的胖），stars/roses 两种各铺第几色（null 留空）
 */
export function stars({ mesh, lat = 90, sharp = 0.5, stars: star = () => 0, roses = () => null }) {
  const s = new Sheet(), { edges, around } = links(mesh), all = facesOf(mesh), P = mesh.points;
  const mids = new Map(edges.map((e) => [`${e.a},${e.b}`, slerp(P[e.a], P[e.b], 0.5)])), midOf = (a, b) => mids.get(a < b ? `${a},${b}` : `${b},${a}`);
  const knee = (f, v) => slerp(P[v], f.mid, sharp);
  const ok = (ps) => ps.every((p) => Math.abs(latOf(p)) <= lat + 0.49);
  const draw = (ps, tone) => { if (!ok(ps)) return; if (tone != null) s.fan(ps, { color: tone, line: 'line' }); else s.face(ps, { line: 'line', fill: false }); };
  for (const f of all) draw(f.ids.flatMap((v, k) => [knee(f, v), midOf(v, f.ids[(k + 1) % f.n])]), star(f));
  around.forEach((fs, v) => {
    if (!fs.length) return;
    draw(fs.flatMap((i) => { const x = all[i].ids, k = x.indexOf(v); return [midOf(x[wrap(k - 1, x.length)], v), knee(all[i], v)].reverse(); }).reverse(), roses({ n: fs.length, mid: P[v], v }));
  });
  return s;
}
/** 烟花：每个中心往外射一把短线 */
export function bursts({ centres, rays = 12, from = 5, to = 16, lat = 90 }) {
  const s = new Sheet();
  centres.forEach((c) => {
    const x = unit(cross(Math.abs(c[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], c)), y = cross(c, x);
    const p = (r, o) => unit(add(mul(c, Math.cos(r * RAD)), mul(add(mul(x, Math.cos(o)), mul(y, Math.sin(o))), Math.sin(r * RAD))));
    range(rays, (i) => { const o = (i / rays) * 2 * Math.PI, a = p(from, o), b = p(i % 2 ? to : to * 0.72, o); if (Math.abs(latOf(b)) <= lat && Math.abs(latOf(a)) <= lat) s.line(s.node(a), s.node(b), { color: 'line' }); });
    range(rays, (i) => { const a = p(from, (i / rays) * 2 * Math.PI), b = p(from, ((i + 1) / rays) * 2 * Math.PI); if (Math.abs(latOf(a)) <= lat && Math.abs(latOf(b)) <= lat) s.line(s.node(a), s.node(b), { color: 'line' }); });
  });
  return s;
}
export const meshes = { SOLIDS, ambo, dual, geodesic, truncate, voronoi, sunflower, links, facesOf };
export { add, angle, at, dot, gap, latOf, lonOf, range, slerp, unit };
