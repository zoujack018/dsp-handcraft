// 一张戴森球蓝图 → 显卡要的三角形。壳剖成三角再细分到贴着球面，框架一小段一条，节点一个点，逐格涂的颜色拼成一张经纬图
import { RAD, add, cross, dot, elerp, gap, mul, slerp, sub, unit } from '../../../../src/sphere/vec.js';

const STEP = 6 * RAD, PLAIN = [96, 214, 253], PLAIN_LINE = [255, 196, 140];
/** 引力常数那一串（DysonSphere）：母星质量 1 */
const GRAVITY = 86646732.739 * 4;

const arc = (a, b, euler) => { const n = Math.max(1, Math.ceil(gap(a, b) * (euler ? 1.3 : 1) / STEP)), go = euler ? elerp : slerp; return Array.from({ length: n + 1 }, (_, i) => (i === 0 ? a : i === n ? b : go(a, b, i / n))); };

/** 平面上一圈点剖成三角（切耳朵），回下标 */
function ears(p) {
  const area = (a, b, c) => (p[b][0] - p[a][0]) * (p[c][1] - p[a][1]) - (p[b][1] - p[a][1]) * (p[c][0] - p[a][0]);
  let ring = p.map((_, i) => i), sum = 0;
  ring.forEach((i, k) => { const j = ring[(k + 1) % ring.length]; sum += p[i][0] * p[j][1] - p[j][0] * p[i][1]; });
  if (sum < 0) ring.reverse();
  const out = [];
  while (ring.length > 3) {
    let cut = -1, best = -Infinity;
    for (let k = 0; k < ring.length; k++) {
      const a = ring[(k + ring.length - 1) % ring.length], b = ring[k], c = ring[(k + 1) % ring.length], s = area(a, b, c);
      if (s <= 1e-12) continue;
      if (ring.some((q) => q !== a && q !== b && q !== c && area(a, b, q) > -1e-12 && area(b, c, q) > -1e-12 && area(c, a, q) > -1e-12)) continue;
      // 挑最胖的那只：细长的三角贴球面不好看
      const long = Math.max(...[[a, b], [b, c], [c, a]].map(([u, v]) => (p[u][0] - p[v][0]) ** 2 + (p[u][1] - p[v][1]) ** 2)), fat = s / long;
      if (fat > best) { best = fat; cut = k; }
    }
    if (cut < 0) cut = 0; // 自己碰着自己的怪形状：照切，不卡住
    out.push([ring[(cut + ring.length - 1) % ring.length], ring[cut], ring[(cut + 1) % ring.length]]);
    ring.splice(cut, 1);
  }
  return [...out, ring];
}
/** 三角的边长过 STEP 的从中间切开，切到都够短；两边的三角在同一处切，不会裂开 */
function soft(a, b, c, put, deep = 0) {
  const e = [gap(a, b), gap(b, c), gap(c, a)], m = Math.max(...e);
  if (m <= STEP * 1.02 || deep > 9) return put(a, b, c);
  if (m === e[0]) { const q = unit(add(a, b)); soft(a, q, c, put, deep + 1); soft(q, b, c, put, deep + 1); }
  else if (m === e[1]) { const q = unit(add(b, c)); soft(a, b, q, put, deep + 1); soft(a, q, c, put, deep + 1); }
  else { const q = unit(add(c, a)); soft(a, b, q, put, deep + 1); soft(q, b, c, put, deep + 1); }
}
/** 逐格涂的颜色（经纬格，120 行，越靠极点一行越少格）→ 240×120 的图，横着是图案经度。没涂的透明 */
const PER_ROW = [[20, 240], [36, 160], [44, 128], [48, 80], [52, 64], [56, 32], [60, 16]];
export const rowCells = (row) => { const k = row < 60 ? 59 - row : row - 60; return PER_ROW.find(([to]) => k < to)[1]; };
function paintMap(cells) {
  const px = new Uint8Array(240 * 120 * 4);
  let start = 0, any = false;
  for (let row = 0; row < 120; row++) {
    const n = rowCells(row);
    for (let x = 0; x < 240; x++) {
      const c = cells[start + Math.floor((((x + 60) % 240) * n) / 240)]; // 涂色的经度比图案的多 90 度
      if (c?.[3]) { px.set([c[0], c[1], c[2], c[3]], (row * 240 + x) * 4); any = true; }
    }
    start += n;
  }
  return any ? px : null;
}

/** 戴森云的一条轨道 → 一圈散开一点的帆。画不了几十万张，照帆多帆少取几百到几千个点；只画前面一段也是匀匀一圈（小图用） */
function ringOf({ radius, rot, color }, n, seed) {
  const roll = () => (seed = (seed * 48271) % 2147483647) / 2147483647; // 每次撒得一样，重画才不闪
  const c = (color ?? PLAIN_LINE).map((x) => x / 255), dots = new Float32Array(n * 6), wide = () => (roll() + roll() + roll()) / 1.5 - 1;
  for (let i = 0; i < n; i++) { const a = (i * 0.6180339887) % 1 * 2 * Math.PI + (roll() - 0.5) * 0.02, k = 1 + wide() * 0.012; dots.set([Math.cos(a) * k, wide() * 0.011, Math.sin(a) * k, ...c], i * 6); }
  return { R: radius, rot, speed: Math.sqrt(GRAVITY / radius) / radius, dots, points: n };
}

/** sphere 是 readSphere 或 build.js 的 assemble 给的；戴森云的（swarm.js 的 cloud）带 sails 一共几张帆。回 { far 最大半径, own 作者上过色, layers: [{ id, R, rot, speed 一秒转几弧度, shells, lines, dots, paint, tris, segs, points }], rings 戴森云的轨道 [{ R, rot, speed, dots, points }] }。
 * kept 是手上已经有的层（stamp → 层）：带 stamp 的层一模一样的不重算，写在 from 里 */
export function modelOf(sphere, kept = null) {
  const own = sphere.layers.some((L) => [...L.shells, ...L.frames].some((q) => q.color?.[3]));
  const layers = sphere.layers.filter((L) => L.nodes.length).map((L) => {
    const had = L.stamp != null && kept?.get(L.stamp);
    if (had) return { id: L.id, R: had.R, rot: L.rot, speed: had.speed, stamp: L.stamp, from: had };
    const R = L.radius ?? Math.hypot(...L.nodes[0].pos), P = new Map(L.nodes.map((n) => [n.id, unit(n.pos)])), between = new Map(), tone = (c, plain) => (c?.[3] ? c : plain);
    const shells = [], lines = [], dots = [], grid = 139 * Math.max(1, Math.trunc((R / 4000) ** 0.75 + 0.5));
    for (const f of L.frames) {
      const a = P.get(f.a), b = P.get(f.b);
      if (!a || !b) continue;
      const path = arc(a, b, f.euler), c = tone(f.color, PLAIN_LINE);
      between.set(`${f.a},${f.b}`, path); between.set(`${f.b},${f.a}`, [...path].reverse());
      path.slice(1).forEach((q, i) => { for (const [end, side] of [[0, -1], [0, 1], [1, 1], [0, -1], [1, 1], [1, -1]]) lines.push(...path[i], ...q, end, side, c[0] / 255, c[1] / 255, c[2] / 255); });
    }
    for (const s of L.shells) {
      const sides = s.nodes.map((a, i) => between.get(`${a},${s.nodes[(i + 1) % s.nodes.length]}`));
      if (sides.length < 3 || !sides.every(Boolean)) continue;
      const ring = sides.flatMap((p) => p.slice(0, -1)), up = unit(ring.reduce(add)), x = unit(cross(Math.abs(up[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0], up)), y = cross(up, x);
      const flat = (p) => { const k = 1 / Math.max(0.1, dot(p, up)); return [dot(p, x) * k, dot(p, y) * k]; }, c = tone(s.color, PLAIN), kind = s.proto ?? 0;
      const corner = (p) => { const [u, v] = flat(p); shells.push(...p, c[0] / 255, c[1] / 255, c[2] / 255, (u * R) / grid, (v * R) / grid, kind); };
      for (const [a, b, d] of ears(ring.map(flat))) soft(ring[a], ring[b], ring[d], (p, q, r) => { corner(p); corner(q); corner(r); });
    }
    for (const n of L.nodes) { const c = tone(n.color, PLAIN_LINE); dots.push(...P.get(n.id), c[0] / 255, c[1] / 255, c[2] / 255); }
    return { id: L.id, R, rot: L.rot, speed: Math.sqrt(GRAVITY / R) / R, ...(L.stamp != null && { stamp: L.stamp }), paint: L.cells ? paintMap(L.cells) : null, shells: new Float32Array(shells), lines: new Float32Array(lines), dots: new Float32Array(dots), tris: shells.length / 9, segs: lines.length / 11, points: dots.length / 6 };
  }).sort((a, b) => a.R - b.R);
  const orbits = sphere.sails ? sphere.swarm : [], long = orbits.reduce((a, o) => a + o.radius, 0), dots = Math.min(160000, 28 * Math.sqrt((sphere.sails ?? 0) * orbits.length));
  const rings = orbits.map((o, i) => ringOf(o, Math.max(200, Math.round((dots * o.radius) / long)), i + 1));
  return { far: Math.max(1, ...layers.map((l) => l.R), ...rings.map((o) => o.R)), own, layers, rings };
}
export { mul, sub };
