// 纯几何的四颗：一条规则从头走到尾，把整颗球铺满（用户 2026/12/31 从十八颗里留下的）
import { add, angle, at, chain, cross, dot, gap, lift, mul, RAD, slerp, spin, sub, turn, unit } from '../vec.js';
import { check, RULE, Sheet } from '../sheet.js';
import * as M from '../motifs.js';
import { plain, range } from '../kit.js';
import { byLight } from '../colors.js';

const { SOLIDS, geodesic, links } = M.meshes;
const { PI, sin, cos, sqrt, abs, max, min, round } = Math, mod = (a, n) => ((a % n) + n) % n, deg = (x) => x / RAD, far = (a, b) => deg(angle(a, b));
const mix = (a, b, t) => a.map((x, i) => Math.round(x + (b[i] - x) * t));
/** 色号 0、1、2 是从暗到亮的三种颜色，中间的小数是两种之间的过渡 */
const tones = (p) => { const c = byLight(p); return (t) => { if (t === 'line') return [...p.line, 255]; const x = max(0, min(2, t)), i = min(1, Math.floor(x)); return [...mix(c[i], c[i + 1], x - i), 255]; }; };
const inverse = (q) => [-q[0], -q[1], -q[2], q[3]];
/** 随便转一个方向 */
const tumble = (r) => chain(spin([0, 1, 0], r.num(0, 360)), lift(at(deg(Math.asin(r.num(-1, 1))), r.num(0, 360))));
/** 把 from 转到 to，再绕着它转 roll 度 */
const aim = (from, to, roll) => chain(lift(to), chain(spin([0, 1, 0], roll), inverse(lift(from))));
/** 一张图纸整个转一转 */
const turned = (s, q) => { const out = new Sheet(); s.nodes.forEach((n) => out.node(turn(q, n.p), n.color)); s.frames.forEach((f) => out.line(f.a, f.b, f)); out.shells = s.shells; return out; };
/** 抻匀：四边形的网，每条边当一根弹簧，对角线也撑着，免得压扁。连法不变，挤着的地方摊开 */
function even(m, steps = 150, square = 1) {
  const P = m.points.map((p) => [...p]), size = sqrt((4 * PI) / m.faces.length), pull = m.faces.flatMap((q) => [...range(4, (k) => [q[k], q[(k + 1) % 4], size, 0.5]), [q[0], q[2], size * Math.SQRT2, square], [q[1], q[3], size * Math.SQRT2, square]]), F = P.map(() => [0, 0, 0, 0]);
  for (let t = 0; t < steps; t++) {
    for (const f of F) f[0] = f[1] = f[2] = f[3] = 0;
    for (const [a, b, l, w] of pull) { const A = P[a], B = P[b], x = B[0] - A[0], y = B[1] - A[1], z = B[2] - A[2], d = sqrt(x * x + y * y + z * z) || 1e-9, k = (w * (d - l)) / d / 2, f = F[a], g = F[b]; f[0] += k * x; f[1] += k * y; f[2] += k * z; f[3] += w; g[0] -= k * x; g[1] -= k * y; g[2] -= k * z; g[3] += w; }
    P.forEach((p, i) => { const f = F[i], k = 1.5 / (f[3] || 1); P[i] = unit([p[0] + f[0] * k, p[1] + f[1] * k, p[2] + f[2] * k]); });
  }
  return { ...m, points: P };
}
/** 一块方盒子，三边各切几格，吹成球再抻匀，每格差不多大 */
function box(size) {
  const s = new Sheet(), faces = [], ax = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (const e of [1, -1]) ax.forEach((a, k) => { const i1 = (k + 1) % 3, i2 = (k + 2) % 3, u = mul(ax[i1], e), v = ax[i2], [n, m] = [size[i1], size[i2]], P = (i, j) => add(mul(a, e), add(mul(u, Math.tan(((2 * i) / n - 1) * (PI / 4))), mul(v, Math.tan(((2 * j) / m - 1) * (PI / 4))))); range(n, (i) => range(m, (j) => faces.push([P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)].map((p) => s.node(p))))); });
  return even({ points: s.nodes.map((x) => x.p), faces });
}
/** 隔一个点涂一种颜色，回每个点是哪一种（0、1） */
function parity(m) { const side = [0], todo = [0], near = m.points.map(() => new Set()); m.faces.forEach((f) => f.forEach((a, i) => { const b = f[(i + 1) % f.length]; near[a].add(b); near[b].add(a); })); while (todo.length) { const a = todo.pop(); for (const b of near[a]) if (side[b] == null) { side[b] = 1 - side[a]; todo.push(b); } } return side; }
/**
 * 一笔：每块方砖上两道四分之一圆弧，或者绕这两个角、或者绕那两个角。转哪些砖有讲究：把单数点连成一棵树（不绕圈、都连着），整颗球上的弧就正好接成一条线，不分叉、不断头，把球分成两半。
 *  weigh(砖的中点) 越小越先连，决定树长什么样；twin 是个半圈的转法：转过去以后两半正好对调，两半一模一样。thick 线占一格边长的几成
 */
function oneLine(m, { weigh, twin = null, thick = 0.25, pinch = 0.05, fine = 3, dye = [0, 1, 2] }) {
  const side = parity(m), root = [m.points.map((_, i) => i), m.points.map((_, i) => i)], find = (r, a) => { while (r[a] !== a) a = r[a] = r[r[a]]; return a; };
  const tiles = m.faces.map((f, i) => { const o = side[f[0]] ? 1 : 0, c = range(4, (k) => f[(k + o) % 4]); return { i, c, mid: unit(f.map((v) => m.points[v]).reduce(add)), open: null }; });
  const join = (t, e) => { const [a, b] = e ? [t.c[1], t.c[3]] : [t.c[0], t.c[2]]; const x = find(root[0], a), y = find(root[0], b); return x === y ? false : (root[0][x] = y, true); };
  const mate = (t) => { const q = turn(twin, t.mid); return tiles.reduce((x, y) => (gap(y.mid, q) < gap(x.mid, q) ? y : x)); }, loops = (t, e) => { const [a, b] = e ? [t.c[1], t.c[3]] : [t.c[0], t.c[2]]; return find(root[0], a) === find(root[0], b); };
  for (const t of [...tiles].sort((a, b) => weigh(a.mid) - weigh(b.mid))) {
    if (t.open != null) continue;
    if (!twin) { t.open = join(t, 0) ? 0 : 1; if (t.open) join(t, 1); continue; }
    const u = mate(t), e = loops(t, 0) ? 1 : 0;
    if (u === t || loops(t, e)) return null;
    join(t, e); if (loops(u, 1 - e)) return null; join(u, 1 - e); t.open = e; u.open = 1 - e;
  }
  const s = new Sheet(), P = m.points, on = (a, b, k) => s.node(slerp(P[a], P[b], k)), lo = 0.5 - thick / 2, hi = 0.5 + thick / 2;
  // 绕 c 角的弧，离角 k 格远，从 a 那条边走到 b 那条边
  const arc = (c, a, b, k, n) => range(n + 1, (i) => { if (i === 0) return on(c, a, k); if (i === n) return on(c, b, k); const w = (i / n) * (PI / 2), q = k * (1 - pinch * sin(2 * w) ** 2), u = q * cos(w), v = q * sin(w), d = tiles.d; return s.node(unit(add(add(mul(P[c], (1 - u) * (1 - v)), mul(P[a], u * (1 - v))), add(mul(P[b], v * (1 - u)), mul(P[d], u * v))))); });
  const paths = new Map(), put = (v, ids) => { if (!paths.has(v)) paths.set(v, []); paths.get(v).push(ids); }, half = fine + 1 >> 1;
  for (const t of tiles) {
    const c = t.c, [a, b] = t.open ? [0, 2] : [1, 3], o = [];
    for (const k of [a, b]) {
      const [q, x, y] = [c[k], c[(k + 1) % 4], c[(k + 3) % 4]]; tiles.d = c[(k + 2) % 4];
      const inner = arc(q, x, y, lo, 2), outer = arc(q, x, y, hi, fine + 1);
      s.ring([...inner, ...[...outer].reverse()], { color: dye[1] }); put(q, inner); o.push(outer);
    }
    // 中间那条通道，从最窄的地方切开，两边各归一个角：弧是从下一个角走到上一个角的
    const cut = o.map((l) => [l.slice(0, half + 1), l.slice(half)]);
    put(c[(a + 1) % 4], [...cut[0][0], ...cut[1][1]]); put(c[(b + 1) % 4], [...cut[1][0], ...cut[0][1]]);
  }
  // 一个角周围的几段首尾相接
  for (const [v, all] of paths) {
    const ends = all.map((l) => [l[0], l.at(-1)]), used = new Set([0]); let ring = [...all[0]];
    while (used.size < all.length) { const k = all.findIndex((_, i) => !used.has(i) && ends[i].includes(ring.at(-1))); if (k < 0) return null; used.add(k); ring.push(...(ends[k][0] === ring.at(-1) ? all[k] : [...all[k]].reverse()).slice(1)); }
    if (ring[0] === ring.at(-1)) ring.pop();
    s.ring(ring, { color: side[v] ? dye[2] : dye[0] });
  }
  return s;
}
/**
 * 渐变的砖：八面体的三角网，深浅相间。每条边往浅的那边鼓，鼓多少看它在球上的哪儿：bend(中点) 0 是直的，正的深三角越来越胖、浅的缩成三角星，负的反过来
 */
const smooth = (m, steps = 30) => { const { edges } = links(m), near = m.points.map(() => []); edges.forEach((e) => { near[e.a].push(e.b); near[e.b].push(e.a); }); let P = m.points; for (let t = 0; t < steps; t++) P = P.map((_, i) => unit(near[i].map((j) => P[j]).reduce(add))); return { ...m, points: P }; };
function parquet({ n, bend, tone, tilt }) {
  const m = smooth(geodesic(SOLIDS.octa(), n)), { left } = links(m), P = m.points.map((p) => turn(tilt, p)), dark = m.faces.map(() => null), calm = new Map();
  dark[0] = 1; for (const todo = [0]; todo.length;) { const f = todo.pop(), x = m.faces[f]; x.forEach((a, k) => { const g = left.get(`${x[(k + 1) % 3]},${a}`); if (dark[g] == null) { dark[g] = 1 - dark[f]; todo.push(g); } }); }
  // 弯得太厉害、挤着了的边，单独弯少一点，再来
  for (let go = 0; ; go++) {
    const s = new Sheet(), of = new Map();
    // 一条边从 a 走到 b，深的那块在左手边
    const side = (a, b) => { const key = `${a},${b}`, t = bend(slerp(P[a], P[b], 0.5)) * (calm.get(key) ?? 1), w = angle(P[a], P[b]), put = (k, d) => { const p = unit(add(slerp(P[a], P[b], k), mul(cross(P[a], P[b]), (d * t * w) / sin(w)))); of.set(s.node(p), key); return p; }; return [P[a], put(0.5, -0.36)]; };
    m.faces.forEach((x, f) => { const ring = x.flatMap((a, k) => { const b = x[(k + 1) % 3]; if (dark[f]) return side(a, b); const [, ...rest] = side(b, a); return [P[a], ...rest.reverse()]; }); s.face(ring, { color: tone(dark[f], unit(x.map((v) => P[v]).reduce(add))), line: 0 }); });
    const bad = new Set(check(s).flatMap((b) => (b.rule === 'node' ? [b.a, b.b] : b.rule === 'line' ? [b.a, s.frames[b.b].a, s.frames[b.b].b] : b.rule === 'cross' ? [b.a, b.b].flatMap((f) => [s.frames[f].a, s.frames[f].b]) : [])).map((v) => of.get(v)).filter(Boolean));
    if (!bad.size) return s;
    if (go > 25) return null;
    for (const k of bad) calm.set(k, (calm.get(k) ?? 1) * 0.75);
  }
}
/** 圆的洛伦兹写法 [cot 半径, 圆心 / sin 半径]：两个圆贴着，内积是 -1；翻一翻、推一推都是乘法 */
const ringOf = (c, rad) => [1 / Math.tan(rad), ...mul(c, 1 / sin(rad))], spotOf = (v) => { const rad = Math.atan2(1, v[0]); return { rad: deg(rad), c: unit([v[1], v[2], v[3]]) }; };
const pair = (a, b) => a[1] * b[1] + a[2] * b[2] + a[3] * b[3] - a[0] * b[0];
/** 往 axis 推：速度 w */
const boost = (axis, w) => (v) => { const x = v[1] * axis[0] + v[2] * axis[1] + v[3] * axis[2], ch = Math.cosh(w), sh = Math.sinh(w), t = v[0] * ch + x * sh, y = v[0] * sh + x * ch; return [t, v[1] + axis[0] * (y - x), v[2] + axis[1] * (y - x), v[3] + axis[2] * (y - x)]; };
/**
 * 填圆：先有一圈互相贴着的大圆，每三个圆中间的空当里正好再塞一个，三边都贴着；空当又变成三个，接着塞，塞到小过 least 度为止。
 *  回 { V 每个圆, gaps 剩下的空当: [三个圆] }
 */
function kissing(m, move, least) {
  const size = angle(m.points[m.faces[0][0]], m.points[m.faces[0][1]]) / 2, V = m.points.map((p) => move(ringOf(p, size))), gaps = [];
  const fill = (a, b, c) => { const w = inner(V[a], V[b], V[c]); if (!w || spotOf(w).rad < least) { gaps.push([a, b, c]); return; } const k = V.push(w) - 1; fill(a, b, k); fill(b, c, k); fill(c, a, k); };
  m.faces.forEach((f) => fill(...f));
  return { V, gaps };
}
/** 三个互相贴着的圆中间那个小圆：w 和三个的内积都是 -1，自己和自己是 1；两个解里挑小的 */
function inner(a, b, c) {
  // 解 w = p (a + b + c) + q n，n 和三个都垂直
  const J = (v) => [-v[0], v[1], v[2], v[3]], A = J(a), B = J(b), D = J(c), det = (x, y, z) => x[0] * (y[1] * z[2] - y[2] * z[1]) - x[1] * (y[0] * z[2] - y[2] * z[0]) + x[2] * (y[0] * z[1] - y[1] * z[0]), cut = (v, k) => v.filter((_, i) => i !== k);
  const n = range(4, (k) => (k % 2 ? -1 : 1) * det(cut(A, k), cut(B, k), cut(D, k))), sum = range(4, (k) => a[k] + b[k] + c[k]), p = -1 / (pair(a, a) + pair(a, b) + pair(a, c)), base = sum.map((x) => x * p), nn = pair(n, n), need = (1 - pair(base, base)) / nn;
  if (!(need > 0)) return null;
  const all = [1, -1].map((e) => base.map((x, k) => x + e * sqrt(need) * n[k]));
  return all.reduce((x, y) => (y[0] > x[0] ? y : x));
}
/** 填好的圆铺成壳：圆和圆贴着的地方一个节点，中间能加几个加几个；圆里面一圈套一圈 */
function coins({ V, gaps }, { ring = 7, tone }) {
  const s = new Sheet(), discs = V.map(spotOf), on = V.map(() => []);
  const basis = discs.map(({ c }) => { const x = unit(cross(abs(c[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], c)); return [x, cross(c, x)]; }), way = (i, p) => mod(Math.atan2(dot(p, basis[i][1]), dot(p, basis[i][0])), 2 * PI), P = (i, o, rad = discs[i].rad) => unit(add(mul(discs[i].c, cos(rad * RAD)), mul(add(mul(basis[i][0], cos(o)), mul(basis[i][1], sin(o))), sin(rad * RAD))));
  const kiss = (a, b) => unit(range(3, (k) => V[a][k + 1] + V[b][k + 1]));
  // 两个圆贴着的地方，离开多远才分得开：弯得越厉害分得越快
  const tie = (a, b) => { const o = way(a, kiss(a, b)); if (!on[a].some((t) => abs(sin((t.o - o) / 2)) < 1e-5)) on[a].push({ o, need: sqrt((2 * 4.5) / RAD / max(0.1, V[a][0] + V[b][0])) }); };
  for (const t of gaps) for (let k = 0; k < 3; k++) { tie(t[k], t[(k + 1) % 3]); tie(t[(k + 1) % 3], t[k]); }
  const arcs = discs.flatMap((d, i) => { on[i].sort((x, y) => x.o - y.o); return on[i].map((t, k) => { const u = on[i][(k + 1) % on[i].length], long = mod(u.o - t.o, 2 * PI) || 2 * PI, len = deg(long * sin(d.rad * RAD)), a = t.need / len, b = 1 - u.need / len, room = (b - a) * len; return { i, o: t.o, long, len, at: room < 0 ? (len > 12 ? [0.5] : []) : range(max(1, 1 + Math.floor(room / 5.5)), (x, _, n = Math.floor(room / 5.5)) => (n ? a + ((b - a) * x) / n : (a + b) / 2)) }; }); });
  const pts = (a) => a.at.map((k) => P(a.i, a.o + a.long * k)), lineTo = (a, b, p) => { const v = sub(b, a), t = max(0, min(1, dot(sub(p, a), v) / dot(v, v))); return gap(unit(add(a, mul(v, t))), p); };
  // 还挤着的，拿掉一个
  for (let turnNo = 0; turnNo < 40; turnNo++) {
    const list = arcs.flatMap((a, k) => [{ p: P(a.i, a.o), k: -1 }, ...pts(a).map((p, x) => ({ p, k, x }))]), segs = arcs.flatMap((a) => { const q = [P(a.i, a.o), ...pts(a), P(a.i, a.o + a.long)]; return q.slice(1).map((b, x) => ({ a: q[x], b })); }), drop = new Map();
    for (const { p, k, x } of list) if (k >= 0 && !drop.has(k) && (list.some((q) => { const d = gap(p, q.p); return d > 1e-6 && d < RULE.node + 1e-3 && !drop.has(q.k); }) || segs.some((q) => gap(p, q.a) > 1e-6 && gap(p, q.b) > 1e-6 && lineTo(q.a, q.b, p) < RULE.line + 1e-3))) drop.set(k, x);
    if (!drop.size) break;
    for (const [k, x] of drop) arcs[k].at.splice(x, 1);
  }
  const rim = discs.map(() => []); for (const a of arcs) rim[a.i].push(P(a.i, a.o), ...pts(a));
  // 从一个贴着的点走到隔壁那个：哪一头先碰上贴着的点就是哪一头
  const arcOf = (i, p, q) => { const l = rim[i], n = l.length, ties = new Set(on[i].map((t) => l.findIndex((x) => gap(x, P(i, t.o)) < 1e-6))), a = l.findIndex((x) => gap(x, p) < 1e-6), b = l.findIndex((x) => gap(x, q) < 1e-6), go = (e) => { const out = [p]; for (let k = mod(a + e, n); k !== b; k = mod(k + e, n)) { if (ties.has(k)) return null; out.push(l[k]); } return out; }; return go(1) ?? go(-1); };
  discs.forEach((d, i) => {
    // 一圈一圈往里套：里圈的点数看它有多长，外圈每隔几个点连一根进来
    let out = rim[i]; const steps = max(1, round(d.rad / ring)), most = steps;
    for (let k = steps - 1; k >= 1; k--) {
      const rad = (d.rad * k) / steps, ways = out.map((p) => way(i, p)); let m = min(out.length, Math.floor((360 * sin(rad * RAD)) / 5.2)), pick, next;
      for (; m >= 3; m--) { next = range(m, (x) => ways[0] + (x * 2 * PI) / m); pick = next.map((o) => ways.reduce((q, w, x) => (abs(sin((w - o) / 2)) < abs(sin((ways[q] - o) / 2)) ? x : q), 0)); if (new Set(pick).size === m) break; }
      if (m < 3) break;
      next = next.map((o) => P(i, o, rad));
      pick.forEach((x, y) => { const n = mod(pick[(y + 1) % m] - x, out.length) || out.length; s.face([...range(n + 1, (q) => out[(x + q) % out.length]), next[(y + 1) % m], next[y]], { color: tone(d, k, most, i), line: 0 }); }); out = next;
    }
    s.fan(out, { color: tone(d, 0, most, i), line: 0 });
  });
  for (const [a, b, c] of gaps) s.face([...arcOf(a, kiss(c, a), kiss(a, b)), ...arcOf(b, kiss(a, b), kiss(b, c)), ...arcOf(c, kiss(b, c), kiss(c, a))], { color: tone(null), line: 0 });
  return s;
}
/**
 * 叠影：几个大圆盘半透明地叠在一起，切成一块一块，每块记着被盖了几次。discs：[{ c 圆心, rad 几度 }]。
 *  回图纸，色号由 tone(盖了几次, 盖着它的是哪几个) 定；两个交点太近的并成一个
 */
function overlap(discs, tone, step = 11) {
  const s = new Sheet(), spots = [], on = discs.map(() => []);
  const spot = (p) => { let k = spots.findIndex((q) => far(q.p, p) < 1.2); if (k < 0) k = spots.push({ p, of: new Set() }) - 1; return k; };
  discs.forEach((a, i) => discs.forEach((b, j) => {
    if (j <= i) return;
    const d = dot(a.c, b.c), ca = cos(a.rad * RAD), cb = cos(b.rad * RAD), n = cross(a.c, b.c), nn = dot(n, n), x = (ca - cb * d) / nn, y = (cb - ca * d) / nn, base = add(mul(a.c, x), mul(b.c, y)), h = (1 - dot(base, base)) / nn;
    if (nn < 1e-9 || h < 1e-6) return;
    for (const e of [1, -1]) { const k = spot(add(base, mul(n, e * sqrt(h)))); spots[k].of.add(i); spots[k].of.add(j); }
  }));
  const frame = discs.map(({ c }) => { const x = unit(cross(abs(c[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], c)); return [x, cross(c, x)]; }), way = (i, p) => mod(Math.atan2(dot(p, frame[i][1]), dot(p, frame[i][0])), 2 * PI), P = (i, o, rad = discs[i].rad) => unit(add(mul(discs[i].c, cos(rad * RAD)), mul(add(mul(frame[i][0], cos(o)), mul(frame[i][1], sin(o))), sin(rad * RAD))));
  spots.forEach((q, k) => { for (const i of q.of) on[i].push({ k, o: way(i, q.p) }); });
  // 每段弧中间加点；从一个路口出去的几条路按方向排好，走一圈就是一块
  const roads = spots.map(() => []), arcs = [];
  on.forEach((l, i) => { l.sort((a, b) => a.o - b.o); l.forEach((t, x) => { const u = l[(x + 1) % l.length], long = mod(u.o - t.o, 2 * PI) || 2 * PI, n = max(1, Math.ceil(deg(long * sin(discs[i].rad * RAD)) / step - 0.35)), path = [spots[t.k].p, ...range(n - 1, (y) => P(i, t.o + (long * (y + 1)) / n)), spots[u.k].p]; const a = arcs.push({ i, from: t.k, to: u.k, path, mid: P(i, t.o + long / 2, discs[i].rad - 0.8), out: P(i, t.o + long / 2, discs[i].rad + 0.8) }) - 1; roads[t.k].push({ a, dir: 1, to: path[1] }); roads[u.k].push({ a, dir: -1, to: path.at(-2) }); }); });
  roads.forEach((l, k) => { const c = spots[k].p, x = unit(cross(abs(c[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], c)), y = cross(c, x); for (const e of l) { const v = sub(e.to, c); e.o = Math.atan2(dot(v, y), dot(v, x)); } l.sort((a, b) => a.o - b.o); });
  const done = new Set();
  roads.forEach((l) => l.forEach((e0) => {
    if (done.has(`${e0.a},${e0.dir}`)) return;
    const ring = []; let e = e0, first = e0;
    do { done.add(`${e.a},${e.dir}`); const a = arcs[e.a], path = e.dir > 0 ? a.path : [...a.path].reverse(), end = e.dir > 0 ? a.to : a.from; ring.push(...path.slice(0, -1)); const at0 = roads[end], k = at0.findIndex((x) => x.a === e.a && x.dir === -e.dir); e = at0[mod(k - 1, at0.length)]; } while (e !== first && ring.length < 400);
    const a = arcs[first.a], probe = first.dir > 0 ? a.mid : a.out, by = discs.flatMap((d, i) => (far(d.c, probe) < d.rad ? [i] : []));
    s.fan(ring, { color: tone(by.length, by), line: 0 });
  }));
  return s;
}

export default [
  { id: 'oneline', name: '一笔', lat: 90, make(r, lat) {
    const size = r.pick([[3, 3, 3], [4, 4, 3], [4, 4, 3], [3, 3, 5]]), dye = r.pick([[0, 1, 2], [0, 1, 2], [1, 2, 0], [0, 2, 1], [1, 0, 2]]);
    const raw = oneLine(box(size), { weigh: () => r.next(), twin: spin([1, 1, 0], 180), dye }), s = raw && plain(turned(raw, tumble(r)), lat);
    return s && [{ ratio: 1, sheet: s, colors: tones }];
  } },
  { id: 'kissing', name: '亲密圆', lat: 90, make(r, lat) {
    const kind = r.pick(['octa', 'icosa']), rot = tumble(r), base = SOLIDS[kind](), way = at(r.num(-20, 40), r.num(90, 160)), thin = r.num(6, 7.6), first = r.pick([1, 2]);
    const pack = kissing({ ...base, points: base.points.map((p) => turn(rot, p)) }, boost(way, r.num(0.2, 0.75)), 4.3), raw = coins(pack, { ring: thin, tone: (d, k, n) => (!d ? 0 : n === 1 ? 2 : (n - 1 - k) % 2 ? 0 : (n - 1 - k) % 4 ? 3 - first : first) }), s = plain(raw, lat);
    return s && [{ ratio: 1, sheet: s, colors: tones }];
  } },
  { id: 'tide', name: '此消彼长', lat: 90, make(r, lat) {
    const n = r.pick([4, 5, 5, 6]), up = r.pick([-1, 1]), way = at(r.num(50, 90), r.num(0, 360)), steep = r.num(0.95, 1.35), high = (p) => max(-1, min(1, dot(p, way) * steep));
    const raw = parquet({ n, tilt: tumble(r), bend: (p) => up * 1.35 * high(p), tone: (dark, p) => (dark ? 0 : 1.5 + high(p) / 2) }), s = raw && plain(raw, lat);
    return s && [{ ratio: 1, sheet: s, colors: tones }];
  } },
  { id: 'overlap', name: '叠影', lat: 75, make(r, lat) {
    const [kind, rad] = r.pick([['dodeca', 64], ['dodeca', 87], ['icosid', 38.5], ['rhombi', 46], ...(lat < 90 ? [] : [['dodeca', 76], ['icosid', 49], ['icosid', 64], ['rhombi', 34], ['rhombi', 38], ['rhombi', 56], ['rhombi', 82.5]])]), odd = r.int(0, 1);
    const raw = overlap(SOLIDS[kind]().points.map((c) => ({ c, rad })), (n) => n), light = raw.shells.map((x) => x.color).filter((n) => n % 2 === odd), top = max(...light), low = min(...light);
    // 五级的只用空当大的那四种，再把最宽敞的一块转到极点上，框架就不用爬那么高
    const room = (x) => { const p = x.nodes.map((i) => raw.nodes[i].p), c = unit(p.reduce(add)); return { c, wide: min(...p.map((q) => far(q, c))) }; }, hole = lat < 90 && raw.shells.map(room).reduce((a, b) => (b.wide > a.wide ? b : a)).c;
    raw.shells.forEach((x) => { x.color = x.color % 2 === odd ? (top > low ? 1 + (x.color - low) / (top - low) : 2) : 0; });
    const s = plain(turned(raw, hole ? aim(hole, [0, 1, 0], r.num(0, 360)) : tumble(r)), lat);
    return s && [{ ratio: 1, sheet: s, colors: tones }];
  } },
];
