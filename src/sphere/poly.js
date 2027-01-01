// 铺满球面的多边形网：正多面体、测地球、随便一把点的泰森多边形，和在上面再加工的几种办法。
// 网是 { points: 单位向量, faces: 每面一圈点的编号（从外面看逆时针）}
import { add, at, cross, dot, gap, mul, slerp, sub, unit } from './vec.js';

const PHI = (1 + Math.sqrt(5)) / 2;
const centre = (m, f) => unit(f.map((i) => m.points[i]).reduce(add));

/** 一把点的凸包，三角形。点不到两千个，一个一个加 */
export function hull(points) {
  const faces = new Set(), P = points, make = (a, b, c) => { const n = cross(sub(P[b], P[a]), sub(P[c], P[a])); return { v: [a, b, c], n, d: dot(n, P[a]) }; };
  let [a, b] = [0, 1], c = 2, d = 3;
  while (c < P.length && Math.hypot(...cross(sub(P[b], P[a]), sub(P[c], P[a]))) < 1e-6) c++;
  const base = make(a, b, c);
  while (d < P.length && (d === c || Math.abs(dot(base.n, P[d]) - base.d) < 1e-6)) d++;
  if (d >= P.length) return [];
  const flip = dot(base.n, P[d]) > base.d, [x, y, z] = flip ? [a, c, b] : [a, b, c];
  for (const f of [make(x, y, z), make(x, d, y), make(y, d, z), make(z, d, x)]) faces.add(f);
  for (let i = 0; i < P.length; i++) {
    if ([a, b, c, d].includes(i)) continue;
    const gone = [...faces].filter((f) => dot(f.n, P[i]) > f.d + 1e-9);
    if (!gone.length) continue;
    const edges = new Map();
    for (const f of gone) { faces.delete(f); f.v.forEach((u, k) => edges.set(`${u},${f.v[(k + 1) % 3]}`, [u, f.v[(k + 1) % 3]])); }
    for (const [u, v] of edges.values()) if (!edges.has(`${v},${u}`)) faces.add(make(u, v, i));
  }
  return [...faces].map((f) => f.v);
}
/** 三角形们拼回平的多边形（正多面体用）：一个面上的拼一起 */
function flats(points) {
  const tris = hull(points), done = new Set(), faces = [];
  tris.forEach((t, i) => {
    if (done.has(i)) return;
    const n = unit(cross(sub(points[t[1]], points[t[0]]), sub(points[t[2]], points[t[0]]))), d = dot(n, points[t[0]]);
    const on = points.flatMap((p, k) => (Math.abs(dot(n, p) - d) < 1e-6 ? [k] : []));
    tris.forEach((u, k) => { if (u.every((v) => on.includes(v))) done.add(k); });
    const u = unit(sub(points[on[0]], mul(n, d))), w = cross(n, u);
    faces.push(on.sort((p, q) => Math.atan2(dot(points[p], w), dot(points[p], u)) - Math.atan2(dot(points[q], w), dot(points[q], u))));
  });
  return faces;
}
const signs = (v) => v.reduce((all, x) => all.flatMap((p) => (x ? [[...p, x], [...p, -x]] : [[...p, 0]])), [[]]);
const evens = ([x, y, z]) => [[x, y, z], [y, z, x], [z, x, y]];
const uniq = (all) => { const out = []; for (const p of all) if (!out.some((q) => gap(p, q) < 1e-6)) out.push(p); return out; };
const solid = (points) => { const P = uniq(points.map(unit)); return { points: P, faces: flats(P) }; };

/** 正多面体。二十面体、十二面体有一个顶点（面）朝着极点 */
export const SOLIDS = {
  tetra: () => solid([[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]]),
  octa: () => solid([[1, 0, 0], [0, 1, 0], [0, 0, 1]].flatMap(signs)),
  cube: () => solid(signs([1, 1, 1])),
  icosa: () => { const up = Math.atan(0.5) * (180 / Math.PI); return solid([at(90, 0), at(-90, 0), ...Array.from({ length: 5 }, (_, i) => at(up, i * 72)), ...Array.from({ length: 5 }, (_, i) => at(-up, i * 72 + 36))]); },
  dodeca: () => dual(SOLIDS.icosa()),
  cuboct: () => ambo(SOLIDS.cube()),
  icosid: () => ambo(SOLIDS.icosa()),
  soccer: () => truncate(SOLIDS.icosa()),
  rhombi: () => solid(signs([1, 1, 1 + Math.SQRT2]).flatMap(evens)),
  rhombicosi: () => solid([...signs([1, 1, PHI ** 3]).flatMap(evens), ...signs([PHI ** 2, PHI, 2 * PHI]).flatMap(evens), ...signs([2 + PHI, 0, PHI ** 2]).flatMap(evens)]),
  prism: (n = 6, lat = 30) => solid(Array.from({ length: n }, (_, i) => [at(lat, (i * 360) / n), at(-lat, (i * 360) / n)]).flat()),
  anti: (n = 6, lat = 30) => solid(Array.from({ length: n }, (_, i) => [at(lat, (i * 360) / n), at(-lat, ((i + 0.5) * 360) / n)]).flat()),
};

/** 每条边归哪两个面、每个点周围一圈面 */
export function links(m) {
  const left = new Map();
  m.faces.forEach((f, i) => f.forEach((a, k) => left.set(`${a},${f[(k + 1) % f.length]}`, i)));
  const edges = [...left].flatMap(([key, i]) => { const [a, b] = key.split(',').map(Number); return a < b ? [{ a, b, l: i, r: left.get(`${b},${a}`) }] : []; });
  const next = (f, v, by) => { const x = m.faces[f]; return x[(x.indexOf(v) + by + x.length) % x.length]; };
  const around = m.points.map(() => []);
  const start = new Map();
  m.faces.forEach((f, i) => f.forEach((v) => { if (!start.has(v)) start.set(v, i); }));
  for (const [v, f0] of start) { let f = f0; do { around[v].push(f); f = left.get(`${v},${next(f, v, -1)}`); } while (f != null && f !== f0 && around[v].length < 99); }
  return { edges, around, left };
}
export const dual = (m) => { const { around } = links(m); return { points: m.faces.map((f) => centre(m, f)), faces: around }; };
export function ambo(m) {
  const { edges, around } = links(m), id = new Map(edges.map((e, i) => [`${e.a},${e.b}`, i])), of = (a, b) => id.get(a < b ? `${a},${b}` : `${b},${a}`);
  const points = edges.map((e) => slerp(m.points[e.a], m.points[e.b], 0.5));
  return { points, faces: [...m.faces.map((f) => f.map((a, k) => of(a, f[(k + 1) % f.length]))), ...around.map((fs, v) => fs.map((f) => { const x = m.faces[f]; return of(v, x[(x.indexOf(v) + 1) % x.length]); }))] };
}
export function truncate(m, t = 1 / 3) {
  const { around } = links(m), points = [], id = new Map();
  const of = (a, b) => { const k = `${a},${b}`; if (!id.has(k)) id.set(k, points.push(unit(add(mul(m.points[a], 1 - t), mul(m.points[b], t)))) - 1); return id.get(k); };
  return { faces: [...m.faces.map((f) => f.flatMap((a, k) => { const b = f[(k + 1) % f.length]; return [of(a, b), of(b, a)]; })), ...around.map((fs, v) => fs.map((f) => { const x = m.faces[f]; return of(v, x[(x.indexOf(v) + 1) % x.length]); }))], points };
}
/** 每个三角形切成 n×n 份的测地球；dual 一下就是蜂窝（十二个五边形，别的都是六边形） */
export function geodesic(m, n) {
  const points = [], id = new Map();
  const put = (p) => { const k = p.map((x) => Math.round(x * 1e5)).join(); if (!id.has(k)) id.set(k, points.push(p) - 1); return id.get(k); };
  const faces = m.faces.flatMap(([a, b, c]) => {
    const [A, B, C] = [a, b, c].map((i) => m.points[i]), row = [];
    for (let i = 0; i <= n; i++) row.push(Array.from({ length: i + 1 }, (_, j) => { const l = i ? slerp(A, B, i / n) : A, r = i ? slerp(A, C, i / n) : A; return put(i ? slerp(l, r, j / i) : A); }));
    return row.slice(1).flatMap((now, i) => now.slice(1).flatMap((v, j) => [[row[i][j], now[j], v], ...(j < i ? [[row[i][j], v, row[i][j + 1]]] : [])]));
  });
  return { points, faces };
}
/** 泰森多边形：每个点一块地；relax 几遍把地匀一匀 */
export function voronoi(sites, relax = 0) {
  let P = sites.map(unit);
  for (;;) {
    const m = dual({ points: P, faces: hull(P) });
    if (relax-- <= 0) return { ...m, sites: P };
    P = m.faces.map((f) => centre(m, f));
  }
}
/** 向日葵那样排 n 个点 */
export const sunflower = (n, turn = 137.50776405) => Array.from({ length: n }, (_, i) => at((Math.asin(1 - (2 * (i + 0.5)) / n) * 180) / Math.PI, i * turn));
export const facesOf = (m) => m.faces.map((f, i) => { const p = f.map((v) => m.points[v]); return { i, n: f.length, p, ids: f, mid: unit(p.reduce(add)) }; });
