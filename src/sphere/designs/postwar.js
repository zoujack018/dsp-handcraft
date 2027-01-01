// 战后到今天的手法。作者多半在世或去世不久，只学他们凭什么抓人，构图都是自己的
import { add, at, chain, cross, dot, gap, latOf, lift, lonOf, mul, RAD, slerp, spin, turn, unit } from '../vec.js';
import { byLight } from '../colors.js';
import * as M from '../motifs.js';
import { Sheet } from '../sheet.js';
import { plain, range } from '../kit.js';
import { cellAt, cells, cover, glow, mix, noise, ramp, shade } from '../paint.js';
import { easel, globe } from './canvas.js';

const FRONT = 124, WHITE = [255, 255, 255], UP = [0, 1, 0], mod = (a, n) => ((a % n) + n) % n, off = (a, b) => mod(a - b + 180, 360) - 180;
const ink = (c) => [...c.map(Math.round), 255];
/** 原作有第四、第五种颜色就用原作的，换了配色就用混出来的 */
const also = (pal, c, instead) => (pal.real ? c : instead);
/** 朝正面看的左右方向、正对着人的方向：绕着它们歪 */
const FACE = at(0, FRONT), SIDE = at(0, FRONT + 90);
/** 贴着球面的平面图：以 lat、lon 为中心，往右 x 度、往上 y 度的那一点 */
const spot = (lat, lon, a = 0) => { const c = at(lat, lon), [co, so, ca, sa] = [Math.cos(lon * RAD), Math.sin(lon * RAD), Math.cos(lat * RAD), Math.sin(lat * RAD)], ex = [-so, 0, co], ey = [-co * sa, ca, -so * sa], [k, s] = [Math.cos(a), Math.sin(a)]; return (x, y) => { const h = Math.hypot(x, y); if (!h) return c; const u = (x * k - y * s) / h, v = (x * s + y * k) / h; return unit(add(mul(c, Math.cos(h * RAD)), mul(add(mul(ex, u), mul(ey, v)), Math.sin(h * RAD)))); }; };
/** 掷几次，掷到画得出来的一层 */
const lucky = (lat, draw, tries = 14) => { for (let i = 0; i < tries; i++) { const s = plain(draw(), lat); if (s) return s; } return null; };
const all = (L) => (L.every((l) => l?.sheet) ? L : null);
/** 圆滑的一圈（度）重新取点：挨着的两点直线隔 step 度，头尾也不挤。节点越密越圆，可又不能犯规 */
const beaded = (curve, step = 4.35) => { for (let far = step; ; far += 0.15) { const out = [curve[0]]; for (const p of curve) if (Math.hypot(p[0] - out.at(-1)[0], p[1] - out.at(-1)[1]) >= far) out.push(p); if (out.length < 4 || Math.hypot(out.at(-1)[0] - out[0][0], out.at(-1)[1] - out[0][1]) >= step) return out; } };

/** 一根不闭合的弯线（单位球上的点）隔 step 度取节点 */
const walk = (curve, step = 4.4) => { const out = [curve[0]]; for (const p of curve) if (gap(p, out.at(-1)) >= step * RAD) out.push(p); return out; };
/** 叶子：0 度那头是蒂，l 长 w 半宽，heavy 越大越往外头鼓，bend 往一边弯 */
const leaf = (l, w, heavy, bend) => beaded(range(360, (i) => { const o = (i / 360) * 2 * Math.PI, t = (1 - Math.cos(o)) / 2; return [w * Math.sin(o) * (1 - heavy + 2 * heavy * t) + bend * Math.sin(Math.PI * t), -t * l]; }));
/** 毛笔、粉笔：在格子上点一下，w 度宽，重的盖轻的 */
const dab = (A, y, x, w, v) => { const reach = w / 2 + 1, c = Math.max(0.05, Math.cos(y * RAD)); for (let q = y - reach; q <= y + reach; q += 0.75) for (let e = -reach; e <= reach; e += 0.75) { if (Math.abs(q) > 89) continue; const cell = cellAt(q, x + e / c), k = v * cover(Math.hypot(off(cell.lon, x) * c, cell.lat - y) - w / 2, 1.3); if (k > A[cell.i]) A[cell.i] = k; } };

/** 立方体缺几根边：连成一片、三个方向都有的，转一转一样的算一种，正好 122 种。八个角编 0～7，十二条边 [角, 角, 哪个方向] */
const EDGES = range(8).flatMap((a) => [1, 2, 4].flatMap((b, k) => (a & b ? [] : [[a, a | b, k]])));
let kinds = null;
const cubes = () => {
  if (kinds) return kinds;
  const of = new Map(EDGES.map(([a, b], i) => [a * 8 + b, i])), P = (v) => [v & 1, (v >> 1) & 1, v >> 2].map((x) => 2 * x - 1), V = (p) => p.reduce((s, x, i) => s + (x > 0 ? 1 << i : 0), 0);
  const spins = []; for (const o of [[0, 1, 2], [1, 2, 0], [2, 0, 1], [0, 2, 1], [2, 1, 0], [1, 0, 2]]) for (const s of range(8)) { const g = [0, 1, 2].map((i) => (s >> i & 1 ? -1 : 1)), even = o[1] === (o[0] + 1) % 3; if ((g[0] * g[1] * g[2] > 0) === even) spins.push(EDGES.map(([a, b]) => { const f = (v) => { const p = P(v); return V([0, 1, 2].map((i) => p[o[i]] * g[i])); }, [x, y] = [f(a), f(b)].sort((m, n) => m - n); return of.get(x * 8 + y); })); }
  const move = (m, s) => EDGES.reduce((r, _, i) => (m >> i & 1 ? r | 1 << s[i] : r), 0), seen = new Set(); kinds = { list: [], spins, move };
  for (let m = 1; m < 4095; m++) {
    const on = EDGES.filter((_, i) => m >> i & 1); if (on.length < 3 || new Set(on.map((e) => e[2])).size < 3) continue;
    const reach = new Set([on[0][0]]); for (let k = 0; k < 8; k++) for (const [a, b] of on) if (reach.has(a) || reach.has(b)) { reach.add(a); reach.add(b); }
    if (on.some((e) => !reach.has(e[0]))) continue;
    const low = Math.min(...spins.map((s) => move(m, s))); if (!seen.has(low)) { seen.add(low); kinds.list.push({ m: low, n: on.length }); }
  }
  return kinds;
};

/** 造字的零件，方框里从 0 到 1：h 横 [左, 高, 右]，v 竖 [横, 上, 下]，p 撇捺点 [x, y, x, y] */
const box = (a, b, c, d) => [['v', a, b, d], ['h', a, b, c], ['v', c, b, d], ['h', a, d, c]];
const TALL = [
  [['p', 0.7, 0, 0.1, 0.45], ['v', 0.6, 0.3, 1]], [['p', 0.3, 0, 0.6, 0.14], ['p', 0.1, 0.34, 0.45, 0.48], ['p', 0.1, 1, 0.75, 0.66]], [['h', 0, 0.28, 1], ['v', 0.5, 0, 1], ['p', 0.5, 0.32, 0, 0.72]], [['h', 0, 0.25, 1], ['v', 0.6, 0, 1], ['p', 0, 0.72, 1, 0.52]],
  [['p', 0.4, 0, 0.7, 0.1], ['h', 0, 0.2, 1], ['h', 0.1, 0.42, 0.9], ...box(0.1, 0.64, 0.9, 1)], [...box(0.05, 0.05, 0.95, 1), ['h', 0.05, 0.36, 0.95], ['h', 0.05, 0.68, 0.95]], [['v', 0.5, 0, 1], ['p', 0.02, 0.25, 0.2, 0.5], ['p', 0.98, 0.2, 0.8, 0.45]], [['p', 0.8, 0, 0, 0.34], ['p', 0.9, 0.3, 0, 0.66], ['v', 0.6, 0.5, 1]],
];
const WIDE = [
  [['h', 0, 0.55, 1], ['v', 0.28, 0, 1], ['v', 0.72, 0, 1]], [['p', 0.45, 0, 0.58, 0.3], ['h', 0, 0.5, 1], ['v', 0, 0.5, 1], ['v', 1, 0.5, 1]], [['p', 0.05, 0.9, 0.12, 0], ['p', 0.35, 0.1, 0.4, 1], ['p', 0.62, 0.1, 0.68, 1], ['p', 0.88, 0, 1, 0.9]], [['p', 0.5, 0, 0, 1], ['p', 0.5, 0, 1, 1]],
  [['h', 0.1, 0, 0.9], ['h', 0, 0.55, 1], ['v', 0.5, 0, 1]], [...box(0, 0, 1, 1), ['v', 0.35, 0, 1], ['v', 0.66, 0, 1]], [['h', 0, 1, 1], ['v', 0.5, 0, 1], ['v', 0, 0.3, 1], ['v', 1, 0.3, 1]],
];
const FULL = [
  [['h', 0, 0.3, 1], ['v', 0.5, 0, 1], ['p', 0.5, 0.35, 0, 0.95], ['p', 0.5, 0.35, 1, 0.95]], box(0.05, 0.05, 0.95, 0.95), [...box(0.05, 0, 0.95, 1), ['h', 0.05, 0.5, 0.95]], [['h', 0.1, 0.35, 0.9], ['v', 0.5, 0, 1], ['h', 0, 1, 1]], [['h', 0.05, 0, 0.95], ['h', 0.12, 0.48, 0.88], ['v', 0.5, 0, 1], ['h', 0, 1, 1]],
  [...box(0, 0, 1, 1), ['h', 0, 0.5, 1], ['v', 0.5, 0, 1]], [['h', 0, 0.35, 1], ['p', 0.5, 0, 0, 1], ['p', 0.5, 0.4, 1, 1]], [['h', 0, 0, 1], ['v', 0.2, 0, 1], ['v', 0.8, 0, 1], ['h', 0.2, 0.36, 0.8], ['h', 0.2, 0.7, 0.8]], [['p', 0.4, 0, 0, 0.5], ['h', 0.2, 0.3, 1], ['h', 0.1, 0.65, 0.9], ['v', 0.6, 0.3, 1]], [['h', 0, 0.2, 1], ['h', 0.1, 0.55, 0.9], ['v', 0.3, 0, 1], ['v', 0.75, 0.2, 1]],
];
/** 一个谁也不认得的字：左右、上下、三叠、包起来，几个零件随手凑。size 见方的点阵 */
function glyph(r, size) {
  const g = range(size, () => new Uint8Array(size)), dotAt = (x, y) => { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < size && y < size) g[y][x] = 1; };
  const put = (part, x0, y0, x1, y1) => { const X = (x) => Math.round(x0 + x * (x1 - x0)), Y = (y) => Math.round(y0 + y * (y1 - y0)), fat = x1 - x0 > 6; for (const [t, a, b, c, d] of part) { if (t === 'h') for (let x = X(a); x <= X(c); x++) dotAt(x, Y(b)); if (t === 'v') for (let y = Y(b); y <= Y(c); y++) { dotAt(X(a), y); if (fat) dotAt(X(a) + (a > 0.6 ? -1 : 1), y); } if (t === 'p') { const n = 2 * size; for (let i = 0; i <= n; i++) { const s = i / n, bow = 0.12 * Math.sin(Math.PI * s) * (y1 - y0); dotAt(X(a) + (X(c) - X(a)) * s, Y(b) + (Y(d) - Y(b)) * s + (Math.abs(c - a) > 0.3 ? bow : 0)); if (fat && s > 0.35) dotAt(X(a) + (X(c) - X(a)) * s, Y(b) + (Y(d) - Y(b)) * s + 1); } } } };
  const e = size - 1, n = Math.round(size * 0.3), h = Math.round(size * 0.27), kind = r.int(0, 4), T = () => r.pick(TALL), W = () => r.pick(WIDE), F = () => r.pick(FULL);
  if (kind === 0) { put(T(), 0, 0, n, e); put(W(), n + 3, 0, e, h); put(F(), n + 3, h + 2, e, e); }
  if (kind === 1) { put(W(), 0, 0, e, h - 1); put(T(), 0, h + 1, n, e); put(F(), n + 3, h + 1, e, e); }
  if (kind === 2) { put(F(), 1, 0, e - 1, Math.round(e / 2) - 1); put(W(), 0, Math.round(e / 2) + 1, e, Math.round(e / 2) + 3); put(F(), 1, Math.round(e / 2) + 5, e - 1, e); }
  if (kind === 3) { put(T(), 0, 0, n, e); put(F(), n + 3, 0, e, Math.round(e / 2) - 1); put(F(), n + 3, Math.round(e / 2) + 1, e, e); }
  if (kind === 4) { put([['h', 0, 0, 1], ['v', 0, 0, 1], ['v', 1, 0, 1]], 0, 0, e, e); put(F(), 4, 3, e - 4, Math.round(e / 2)); put(W(), 4, Math.round(e / 2) + 2, e - 4, e - 1); }
  return g;
}

export default [
  { id: 'pomobile', name: '风吹叶动', lat: 60, bare: true, tight: 1.15, hues: [{ line: [40, 40, 46], tones: [[206, 30, 30], [36, 36, 42], [244, 196, 36]] }, { line: [40, 40, 46], tones: [[36, 36, 42], [206, 30, 30], [240, 236, 226]] }, { line: [54, 54, 60], tones: [[240, 238, 230], [36, 36, 42], [214, 40, 34]] }], make(r, lat) {
    // 一层是两根弯铁丝，各挂一串叶子：一头一片大的，另一头一串小的，正好平衡。五层都绕着竖着的轴转，有快有慢，和真的一样
    const size = [1, 0.86, 0.72, 0.56, 0.4], high = [[38, -14], [-34, 6], [14, 40], [-20, -38], [30, -20]];
    const arm = (s, lon, way, [from, to]) => {
      const n = 5, long = r.num(120, 142), sag = r.num(5, 12), P = (t) => at(from + (to - from) * t + sag * Math.sin(Math.PI * t), lon + way * long * t), stops = [0, 0.34, 0.6, 0.82, 1];
      const nodes = stops.map((t) => s.node(P(t))); nodes.slice(1).forEach((b, j) => s.line(nodes[j], b, { color: 'line' }));
      stops.forEach((t, j) => {
        const l = [27, 19, 16, 13, 11][j] * r.num(0.92, 1.08), p = P(t), lean = j === 0 ? -1.15 * way : j === n - 1 ? 1.2 * way : r.num(-0.35, 0.35), up = j > 0 && j < n - 1 && r.odds(0.3) ? Math.PI : 0, put = spot(latOf(p), lonOf(p), lean + up), stem = j === 0 || j === n - 1 ? 0 : 4.6, pts = leaf(l, l * r.num(0.27, 0.36), r.num(0.15, 0.4), r.num(-3, 3)).map(([x, y]) => put(x, y - stem));
        s.face(pts, { color: j === 0 ? 0 : r.pick([0, 0, 1, 2, 3]), line: 'line' }); if (stem) s.line(nodes[j], s.node(pts[0]), { color: 'line' });
      });
    };
    return all(size.map((ratio, i) => ({ ratio, rot: chain(spin(FACE, r.num(-7, 7)), spin(UP, r.num(-16, 16) + [0, 95, 40, 150, 80][i])), sheet: lucky(lat, () => { const s = new Sheet(), way = i % 2 ? 1 : -1; arm(s, FRONT + 60, way, high[i]); arm(s, FRONT + 240, way, [...high[i]].reverse()); return s; }), colors: (pal) => (t) => ink(t === 'line' ? pal.line : t === 3 ? also(pal, [32, 82, 168], mix(pal.tones[0], pal.tones[2], 0.5)) : pal.tones[(t + (i % 2 && t < 2 ? 1 : 0)) % 3]) })));
  } },
  { id: 'posoto', name: '铁丝写字', lat: 75, bare: true, tight: 1.05, hues: [{ line: [20, 20, 24], tones: [[24, 24, 28], [242, 240, 234], [214, 52, 34]] }, { line: [20, 20, 24], tones: [[22, 26, 40], [240, 238, 230], [30, 84, 190]] }], make(r, lat) {
    // 底下一颗球画满细条纹，外面悬着几根弯铁丝。铁丝一动，条纹就跟着发颤：颤的是眼睛，不是铁丝
    const ball = globe(lat), wide = 2;
    const stripes = (pal) => { const [dark, , pale] = byLight(pal); return (p) => (mod(Math.floor(p.row / wide), 2) ? dark : pale); };
    const wires = (many) => lucky(lat, () => {
      const s = new Sheet();
      for (let w = 0; w < many; w++) { // 一根铁丝从上往下弯弯绕绕，弯大弯小、长短都不一样
        const top = r.num(20, 60), low = Math.max(-60, top - r.num(45, 105)), A = r.num(5, 11), B = r.num(0, 5), f = 360 / r.num(38, 70), o = r.num(0, 6.3), lon = ((w + r.num(-0.1, 0.1)) * 360) / many;
        const ids = walk(range(500, (i) => { const y = top + ((low - top) * i) / 499; return at(y, lon + A * Math.sin(y * f * RAD + o) + B * Math.sin(y * f * 0.37 * RAD)); })).map((v) => s.node(v)); ids.slice(1).forEach((b, i) => s.line(ids[i], b, { color: w % 2 }));
      }
      return s;
    }, 40);
    const paintWire = (i) => (pal) => (t) => ink(t ? [pal.tones[2], also(pal, [36, 84, 184], mix(...byLight(pal).slice(0, 2), 0.6))][i % 2] : byLight(pal)[0]);
    return ball && all([{ ...easel(ball, stripes, { rim: (pal) => mix(...byLight(pal).filter((_, i) => i !== 1), 0.5) }), ratio: 0.84, rot: lift(at(r.num(-6, 6), FRONT + 90)) }, ...[0.89, 0.925, 0.965, 1].map((ratio, i) => ({ ratio, sheet: wires([10, 11, 10, 11][i]), rot: spin(FACE, r.num(-9, 9)), colors: paintWire(i) }))]);
  } },
  { id: 'polewitt', name: '缺边立方体', lat: 60, bare: true, tight: 1.1, hues: [{ line: [150, 152, 156], tones: [[250, 250, 248], [150, 154, 162], [204, 207, 212]] }], make(r, lat) {
    // 立方体拆掉几根边还认得出来吗：一共 122 种拆法，一颗球里套四种，外面缺得少，越往里缺得越多
    const { list, spins, move } = cubes(), W = 4.2, size = [1, 0.76, 0.56, 0.4], want = [r.int(9, 10), r.int(7, 8), r.int(5, 6), 4], V = (v) => unit([v & 1, (v >> 1) & 1, v >> 2].map((x) => 2 * x - 1));
    const build = (mask) => {
      const s = new Sheet(), on = EDGES.filter((_, i) => mask >> i & 1), hub = (v, k) => { const c = V(v), dirs = [1, 2, 4].map((b) => { const q = V(v ^ b), d = dot(q, c); return unit(add(q, mul(c, -d))); }), corner = (i, j) => { const m = unit(add(dirs[i], dirs[j])), a = (W / Math.sin(60 * RAD)) * RAD; return unit(add(mul(c, Math.cos(a)), mul(m, Math.sin(a)))); }, o = [0, 1, 2].filter((i) => i !== k); return k == null ? [corner(0, 1), corner(1, 2), corner(2, 0)] : [corner(k, o[0]), corner(k, o[1])]; };
      for (const v of new Set(on.flatMap((e) => [e[0], e[1]]))) s.face(hub(v), { color: 0, line: 'line' });
      for (const [a, b, k] of on) { const [p, q] = hub(a, k), [x, y] = hub(b, k), n = 3; range(n, (i) => s.face([slerp(p, x, i / n), slerp(p, x, (i + 1) / n), slerp(q, y, (i + 1) / n), slerp(q, y, i / n)], { color: k, line: 'line' })); }
      return s;
    };
    // 照等角图那样摆：一个角朝着人，上面、左边、右边三个面都看得见，才认得出是立方体
    const o = r.num(38, 50), nod = spin(SIDE, r.num(-39, -33));
    return all(size.map((ratio, i) => { const m = move(r.pick(list.filter((x) => x.n === want[i])).m, r.pick(spins)); return { ratio, rot: chain(nod, spin(UP, FRONT + o)), sheet: plain(build(m), lat), colors: (pal) => { const t = byLight(pal); return (k) => ink(k === 'line' ? shade(t[0], 0.75) : [t[1], t[2], t[0]][k]); } }; }));
  } },
  { id: 'poklein', name: '一种蓝', lat: 75, bare: true, hues: [{ line: [16, 36, 130], tones: [[0, 47, 167], [14, 22, 92], [58, 104, 236]] }], make(r, lat) {
    // 只有一种颜色，全靠坑坑洼洼：三层海绵套着，孔对不齐，越往里越深。孔边暗、鼓起来的地方亮，再撒一层颜料的颗粒
    const n = noise(r);
    const sponge = (n, hole) => { let sites; const sheet = lucky(lat, () => {
      const tip = spin(at(r.num(-90, 90), r.num(0, 360)), r.num(0, 360)); sites = M.meshes.geodesic(M.meshes.SOLIDS.icosa(), n).points.map((p) => { const q = turn(tip, p); return spot(latOf(q), lonOf(q), r.num(0, 6.3))(r.num(0, n > 2 ? 2.6 : 9), 0); });
      const s = new Sheet(), faces = M.meshes.facesOf(M.meshes.voronoi(sites, n > 2 ? 0 : 1)); if (faces.some((f) => f.p.some((p, i) => gap(p, f.p[(i + 1) % f.n]) < 0.079))) return s;
      for (const f of faces) {
        const wall = Math.min(...f.p.map((p, i) => gap(f.mid, slerp(p, f.p[(i + 1) % f.n], 0.5)))), k = Math.min(hole * r.num(0.55, 1.2), 1 - 0.072 / wall), inner = f.p.map((p) => slerp(f.mid, p, k)), tight = Math.min(...inner.map((p, i) => gap(p, inner[(i + 1) % f.n]))) < 0.079;
        const low = (q) => q.every((p) => Math.abs(latOf(p)) <= lat - 0.6), put = (q) => { if (low(q)) s.face(q, { color: 0, line: 0 }); }; // 太靠两极的不画，正好又多一个大孔
        if (tight) { if (low(f.p)) s.fan(f.p, { color: 0, line: 0 }); } else f.p.forEach((p, i) => { const j = (i + 1) % f.n; put([p, f.p[j], inner[j], inner[i]]); });
      } return s; }, 60); return sheet && { sheet, sites }; };
    const skin = (sites, deep) => (pal) => { const t = byLight(pal), mid = t[1], [dark, pale] = pal.real ? [t[0], t[2]] : [mix(shade(mid, 0.4), t[0], 0.25), mix(mix(mid, WHITE, 0.35), t[2], 0.25)]; return (p) => { let a = -1, b = -1; for (const q of sites) { const d = p.x * q[0] + p.y * q[1] + p.z * q[2]; if (d > a) { b = a; a = d; } else if (d > b) b = d; } const e = (Math.acos(Math.min(1, b)) - Math.acos(Math.min(1, a))) / RAD, k = Math.max(0, 1 - e / 14), g = 0.5 * n(p.x * 26, p.y * 26, p.z * 26) + 0.4 * n(p.x * 5, p.y * 5, p.z * 5); return shade(ramp([dark, mid, mid, pale], 0.12 + 0.75 * k ** 1.5 + 0.28 * g), deep); }; };
    const a = sponge(2, 0.66), b = a && sponge(3, 0.6), core = globe(lat), pits = range(90, () => at(Math.asin(r.num(-1, 1)) / RAD, r.num(0, 360)));
    return a && b && core && [{ ...easel(core, skin(pits, 0.55), { dim: 0.5 }), ratio: 0.78 }, { ...easel(b.sheet, skin(b.sites, 0.8), { dim: 0.45 }), ratio: 0.89 }, { ...easel(a.sheet, skin(a.sites, 1), { dim: 0.45 }), ratio: 1 }];
  } },
  { id: 'poxubing', name: '读不懂的书', lat: 15, bare: true, tight: 1.3, hues: [{ line: [60, 54, 48], tones: [[242, 235, 216], [34, 30, 32], [44, 62, 110]] }], make(r, lat) {
    // 几卷印满字的长纸绕着恒星。每个字都像汉字，偏旁也眼熟，可一个也查不到；再套一圈靛蓝的书皮
    const ring = plain(M.bricks({ n: 12, lats: [-15, 15], shift: 0, wide: 1, tall: 1 }), lat), col = 16, size = [1, 0.87, 0.75, 0.64], tilt = [[6, 0], [58, 20], [-52, -30], [88, 60]];
    const page = () => { const words = range(240 / col, () => glyph(r, 14)); return (pal) => { const [dark, , pale] = byLight(pal); return (p) => { const y = 69 - p.row, x = mod(p.col, col), k = Math.floor(p.col / col); if (y < 0 || y > 19) return pale; if (y === 0 || y === 19) return dark; if (x === 0) return mix(pale, dark, 0.55); return words[k][y - 3]?.[x - 1] ? dark : pale; }; }; };
    return ring && size.map((ratio, i) => ({ ...easel(ring, page(), { rim: (pal) => mix(byLight(pal)[2], byLight(pal)[0], 0.35) }), ratio, rot: chain(spin(FACE, tilt[i][0] + r.num(-8, 8)), chain(spin(SIDE, tilt[i][1]), spin(UP, r.num(0, 360)))) }));
  } },
  { id: 'pomiro', name: '连星星', lat: 75, bare: true, tight: 1.05, hues: [{ line: [22, 22, 28], tones: [[22, 22, 28], [28, 92, 196], [216, 40, 34]] }, { line: [22, 22, 28], tones: [[22, 22, 28], [236, 214, 168], [214, 48, 36]] }], make(r, lat) {
    // 底下一团化开的颜色，外面两层是黑线连起来的星星、月牙、沙漏和圆点。两层各转各的，星座一直在重新连
    const n = noise(r), ball = globe(lat), kin = (pal) => (pal.real ? pal.tones : ((t) => [t[0], t[2], t[1]])(byLight(pal))); // 黑、底色、红
    const wash = (pal) => { const [dark, base, red] = kin(pal), warm = base[0] > base[2]; return (p) => { const a = n(p.x * 1.6, p.y * 1.6, p.z * 1.6, 3), b = n(p.x * 7, p.y * 7, p.z * 7, 2); let c = mix(shade(base, warm ? 0.86 : 0.72), mix(base, WHITE, 0.28), 0.5 + 0.75 * a + 0.16 * b); const q = n(p.x * 1.3 + 9, p.y * 1.3, p.z * 1.3); if (warm) c = mix(c, red, 0.5 * cover((0.34 - q) * 60, 18)); return mix(c, warm ? [96, 132, 168] : dark, 0.35 * cover((0.42 + q) * 60, 18)); }; };
    const shapes = {
      star: (s, to) => { const c = s.node(to(0, 0)), m = 8, tips = range(m, (i) => s.node(to(...[Math.cos, Math.sin].map((f) => (i % 2 ? 6.4 : 9.4) * f((i * 2 * Math.PI) / m))))); tips.forEach((t) => s.line(c, t, { color: 0 })); return tips; },
      dot: (s, to, k, big) => s.face(beaded(range(90, (i) => [big * Math.cos(i * 4 * RAD), big * Math.sin(i * 4 * RAD)])).map((p) => to(...p)), { color: k, line: 0 }),
      moon: (s, to, k) => s.face([[5.6, 8], [0.6, 9.6], [-4.4, 8.6], [-8, 5], [-9.4, 0], [-8, -5], [-4.4, -8.6], [0.6, -9.6], [5.6, -8], [0.4, -4.2], [-1.6, 0], [0.4, 4.2]].map((p) => to(...p)), { color: k, line: 0 }),
      glass: (s, to, k) => [...s.face([[0, 0], [-5.4, 9], [0, 7.6], [5.4, 9]].map((p) => to(...p)), { color: k, line: 0 }), ...s.face([[0, 0], [5.4, -9], [0, -7.6], [-5.4, -9]].map((p) => to(...p)), { color: k ? 0 : 2, line: 0 })],
    };
    // 正面先摆好几样（有时左右翻过来），别的随手撒
    const flip = r.pick([1, -1]), sky = (many, kinds, first) => lucky(lat, () => {
      const s = new Sheet(), pts = first.map(([y, x]) => at(y + r.num(-7, 7), FRONT + flip * x + r.num(-8, 8))); for (let i = 0; i < 900 && pts.length < many; i++) { const p = at(Math.asin(r.num(-0.87, 0.87)) / RAD, r.num(0, 360)); if (pts.every((q) => gap(p, q) > 0.47)) pts.push(p); }
      const hooks = pts.map((p, i) => { const k = kinds[i % kinds.length], to = spot(latOf(p), lonOf(p), r.num(-0.5, 0.5)); return k === 'dot' ? shapes.dot(s, to, r.pick([0, 0, 2, 0, 3]), r.pick([6.2, 8.4, 11])) : shapes[k](s, to, r.pick([0, 0, 2, 3])); });
      // 最短的那棵树：谁也不穿过谁
      const on = new Set([0]); while (on.size < pts.length) { let best = null; for (const a of on) pts.forEach((q, b) => { if (!on.has(b)) { const d = gap(pts[a], q); if (!best || d < best[0]) best = [d, a, b]; } }); const [, a, b] = best; on.add(b); let near = null; for (const i of hooks[a]) for (const j of hooks[b]) { const d = gap(s.nodes[i].p, s.nodes[j].p); if (!near || d < near[0]) near = [d, i, j]; } if (near[0] < 1) s.line(near[1], near[2], { color: 0 }); }
      return s;
    }, 60);
    const dye = (pal) => (t) => ink(t === 3 ? also(pal, [242, 190, 40], mix(kin(pal)[2], WHITE, 0.5)) : kin(pal)[t] ?? kin(pal)[0]);
    return ball && all([{ ...easel(ball, wash, { dim: 0.85 }), ratio: 0.84 }, { ratio: 0.92, sheet: sky(20, r.pick([['dot', 'star', 'glass', 'dot', 'star', 'moon'], ['glass', 'dot', 'star', 'moon', 'star', 'dot']]), [[2, -30], [44, -22], [-20, 6]]), colors: dye }, { ratio: 1, sheet: sky(18, r.pick([['star', 'dot', 'star', 'moon'], ['star', 'moon', 'dot', 'star'], ['dot', 'star', 'moon', 'star']]), [[26, -2], [4, 26], [-24, -24], [50, 34]]), colors: dye }]);
  } },
  { id: 'podubuf', name: '电话涂鸦', lat: 75, bare: true, tight: 1.1, hues: [{ line: [16, 18, 26], tones: [[34, 62, 158], [250, 250, 248], [212, 34, 40]] }], make(r, lat) {
    // 一边打电话一边用红蓝圆珠笔乱画：黑线圈出一格一格，有的留白，有的涂满，有的画上斜杠。外面还飘着几块，像拼图，永远拼不回去
    const n = noise(r), ball = globe(lat), many = r.int(120, 140), sites = range(many, () => at(Math.asin(r.num(-1, 1)) / RAD, r.num(0, 360)));
    const look = range(many, () => r.pick([[1, 0], [1, 0], [1, 0], [1, 0], [2, 0], [0, 0], ...range(3, (k) => [2, k + 1]), ...range(3, (k) => [0, k + 1])]));
    // 一格归哪一块：先把球面揉皱再找最近的点，边就弯弯扭扭的了
    const whose = (y, x) => { const [a, b, c] = at(y, x), w = 0.2, u = a + w * n(a * 3.2, b * 3.2, c * 3.2), v = b + w * n(a * 3.2 + 7, b * 3.2, c * 3.2), t = c + w * n(a * 3.2, b * 3.2 + 5, c * 3.2); let d = 9, k = 0; for (let i = 0; i < many; i++) { const q = sites[i], e = (u - q[0]) ** 2 + (v - q[1]) ** 2 + (t - q[2]) ** 2; if (e < d) { d = e; k = i; } } return k; };
    let map = null; const own = () => (map ??= cells().map((p) => { const k = whose(p.lat, p.lon), c = Math.cos(p.lat * RAD); return [[0.95, 0], [-0.95, 0], [0, 0.95], [0, -0.95], [0.7, 0.7], [-0.7, 0.7]].some(([y, x]) => whose(Math.max(-89.9, Math.min(89.9, p.lat + y)), p.lon + x / c) !== k) ? -1 : k; }));
    const doodle = (edge) => (pal) => {
      const [blue, pale, red] = pal.tones, black = also(pal, [16, 18, 26], shade(byLight(pal)[0], 0.3));
      return (p) => {
        const c = cellAt(p.lat, p.lon), k = own()[c.i]; if (k < 0 || (edge && edge(p) < 1.7)) return black;
        const [tone, way] = look[k], col = Math.floor((c.col * 240) / c.of), lined = way && mod(way === 1 ? c.row : way === 2 ? col : c.row + col, way === 3 ? 4 : 3) < (way === 3 ? 2 : 1);
        return way && !lined ? pale : [blue, pale, red][tone];
      };
    };
    const bits = () => { let on; const sheet = lucky(lat, () => { const f = M.meshes.facesOf(M.meshes.voronoi(range(56, () => at(Math.asin(r.num(-1, 1)) / RAD, r.num(0, 360))), 3)), s = new Sheet(); on = []; for (const x of f) if (r.odds(0.7) && x.p.every((v) => Math.abs(latOf(v)) <= lat - 0.6) && on.every((q) => q.p.every((v) => x.p.every((w) => gap(v, w) > 0.09)))) { on.push(x); s.face(x.p, { color: 0, line: 'line' }); } return s; }, 40); const rims = new Map(on.map((x) => [x, x.p.map((a, i) => { const c = unit(cross(a, x.p[(i + 1) % x.n])); return dot(c, x.mid) < 0 ? mul(c, -1) : c; })]));
      return { sheet, edge: (p) => { const v = [p.x, p.y, p.z], x = on.reduce((a, b) => (dot(b.mid, v) > dot(a.mid, v) ? b : a)); return Math.min(...rims.get(x).map((c) => Math.asin(Math.max(-1, Math.min(1, dot(c, v)))) / RAD)); } }; };
    const o = bits();
    return ball && all([{ ...easel(ball, doodle(), { dim: 1 }), ratio: 0.82 }, { ...easel(o.sheet, doodle(o.edge), { dim: 1 }), ratio: 1 }]);
  } },
  { id: 'pozao', name: '风起', lat: 60, hues: [{ line: [60, 80, 110], tones: [[18, 34, 74], [76, 132, 178], [226, 226, 206]] }, { line: [120, 60, 30], tones: [[52, 18, 20], [196, 84, 30], [246, 206, 130]] }, { line: [50, 80, 60], tones: [[16, 36, 40], [70, 134, 108], [230, 224, 184]] }, { line: [90, 70, 100], tones: [[34, 22, 52], [128, 92, 142], [232, 214, 214]] }], make(r, lat) {
    // 天和地都空着，风暴只在中间一道：越靠中间笔越密越黑，往上往下慢慢化成光
    const n = noise(r), sheet = globe(lat), a = r.num(0, 6.3), b = r.num(0, 6.3), high = r.num(-8, 6), S = Math.sin, C = Math.cos, wave = (lon) => 8 * S(lon * RAD + a) + 7 * S(2 * lon * RAD + b), eye = (lon) => high + wave(lon) - 0.6 * wave(FRONT);
    const ink = new Float32Array(cells().length), lit = new Float32Array(cells().length);
    // 一丛一丛的枯笔，顺着风走，偶尔竖着挑起来，像草也像字；最后几笔是亮的
    for (let c = 0; c < 64; c++) { const x0 = r.num(0, 360), y0 = eye(x0) + r.num(-9, 9), lean = r.pick([0.25, -0.3, 1.2, 1.9, 0.1]), bright = c % 4 === 3; for (let k = 0; k < 9; k++) { let y = y0 + r.num(-7, 7), x = x0 + r.num(-13, 13), o = lean + r.num(-0.6, 0.6); const long = r.num(8, 26), w = r.num(0.7, bright ? 1.8 : 2.8), bow = r.num(-0.05, 0.05); for (let i = 0; i < long / 0.6; i++) { const t = i / (long / 0.6); dab(bright ? lit : ink, y, x, w * S(Math.PI * Math.min(1, 0.15 + t)) ** 0.6, (bright ? 0.95 : 0.9) * (1 - 0.6 * t)); y += 0.6 * S(o); x += (0.6 * C(o)) / C(y * RAD); o += bow; if (Math.abs(y) > 58) break; } } }
    const draw = (pal) => { const [dark, mid, pale] = byLight(pal), deep = shade(dark, 0.5), light = mix(pale, WHITE, 0.65); return (p) => {
      const w1 = n(p.x * 1.7, p.y * 1.7, p.z * 1.7, 2), w2 = n(p.x * 1.7 + 11, p.y * 1.7, p.z * 1.7, 2), x = p.x + 0.42 * w1, y = p.y + 0.42 * w2, z = p.z - 0.42 * w1, d = p.lat - eye(p.lon) - 18 * w2, storm = Math.exp(-((d / 20) ** 2)), air = n(x * 2.2, y * 3.4, z * 2.2, 3), i = (p.i ?? cellAt(p.lat, p.lon).i);
      let c = mix(mix(pale, mid, 0.42 + 0.9 * air - 0.005 * d), mid, storm * 0.6);
      c = mix(c, dark, Math.max(0, storm * (0.7 + 1.2 * n(x * 2.6, y * 3.4, z * 2.6, 2)) - 0.08));
      c = mix(c, light, 0.8 * Math.max(0, air - 0.12) * (1 - storm));
      return mix(mix(c, deep, ink[i]), light, lit[i]);
    }; };
    return sheet && [easel(sheet, draw, { along: true, dim: 0.85 })];
  } },
  { id: 'porothko', name: '浮着的颜色', lat: 75, hues: [{ line: [120, 40, 20], tones: [[150, 26, 24], [238, 92, 30], [252, 190, 60]] }, { line: [60, 40, 60], tones: [[38, 44, 104], [150, 62, 40], [92, 132, 196]] }, { line: [120, 70, 90], tones: [[196, 60, 80], [240, 150, 150], [252, 222, 120]] }], make(r, lat) {
    // 两三块颜色浮在底色上，边是化开的，看久了像在呼吸。正面一幅亮的，转到背面是黑的：他自己也是从亮画到黑的
    const n = noise(r), sheet = globe(lat), cuts = [r.num(-0.16, 0.02), r.num(0.26, 0.4)], flip = r.odds(0.5);
    const draw = (pal) => { const [dark, mid, pale] = byLight(pal), night = shade(dark, 0.22), wine = shade(mix(dark, mid, 0.25), 0.5); return (p) => {
      const o = off(p.lon, FRONT) * RAD, front = Math.cos(o) > 0, c = Math.cos(p.lat * RAD), X = c * Math.sin(o) * (front ? 1 : -1), Y = p.y, a = n(p.x * 2, p.y * 2, p.z * 2, 3), b = n(p.x * 9, p.y * 9, p.z * 9, 2), day = 0.5 + 0.5 * Math.tanh(c * Math.cos(o) * 7);
      const base = mix(shade(wine, 0.9 + 0.3 * a), shade(mix(mid, dark, 0.1), 0.92 + 0.16 * a + 0.05 * b), day), deep = c * Math.abs(Math.cos(o));
      const rows = front ? [[cuts[1] + 0.05, 0.76, flip ? dark : pale], [cuts[0] + 0.045, cuts[1] - 0.03, flip ? pale : mix(dark, mid, 0.35)], [-0.76, cuts[0] - 0.045, flip ? mix(pale, mid, 0.3) : dark]] : [[0.06, 0.74, night], [-0.74, -0.02, shade(mix(dark, mid, 0.3), 0.72)]];
      let out = base; for (const [lo, hi, tone] of rows) { const e = Math.max(Math.abs(X) - 0.6, lo - Y, Y - hi) + 0.05 * a + 0.028 * b, k = cover(e, 0.13) * (0.88 + 0.12 * Math.min(1, -e * 5)); out = mix(out, shade(mix(tone, base, 0.12 + 0.16 * Math.max(0, a)), 0.94 + 0.16 * a + 0.07 * b), k * Math.min(1, deep * 6)); }
      return out;
    }; };
    return sheet && [easel(sheet, draw, { along: true, dim: 0.9 })];
  } },
  { id: 'posoul', name: '黑里有光', lat: 60, bare: true, tight: 1.1, hues: [{ line: [30, 28, 30], tones: [[20, 19, 22], [198, 122, 42], [250, 226, 176]] }, { line: [30, 30, 34], tones: [[18, 19, 24], [96, 128, 158], [232, 240, 244]] }], make(r, lat) {
    // 几道宽宽的黑，横的竖的交叉着，每一道都顺着刷子的方向起了棱，光从侧面一照，黑里就亮起来。里面那颗亮球是画的底子
    const n = noise(r), ball = globe(lat), bars = [[[-28, -13], [6, 24]], [[-22, 0], [12, 27]], [[-12, 9]]];
    const slab = (list, k) => { const s = new Sheet(); for (const [lo, hi] of list) { let lon = r.num(0, 40); for (const long of k > 1 ? [150, 150] : [120, 90, 100]) { const m = Math.round(long / 24); range(m, (i) => s.face([at(lo, lon + i * 24), at(lo, lon + i * 24 + 24), at(hi, lon + i * 24 + 24), at(hi, lon + i * 24)], { color: 0, line: 'line', euler: [true, false, true, false] })); lon += m * 24 + r.num(8, 16); } } return s; };
    const tar = (seed) => (pal) => { const [dark, mid, pale] = byLight(pal); return (p) => { const o = p.lon * RAD, g = n(seed + 2 * C(o), p.lat * 0.42, 2 * S(o), 2), h = n(seed + 9 + 1.2 * C(o), p.lat * 0.09, 1.2 * S(o)), gleam = 0.5 + 0.5 * Math.sin(3 * o + seed + 5 * h); const k = Math.max(0, g * 1.5 + 0.1) * (0.18 + 0.82 * gleam ** 3); return k > 0.55 ? glow(mix(mix(dark, mid, 0.35), pale, k * 0.75)) : mix(shade(dark, 0.7), mix(mid, pale, 0.55), k * 0.8); }; }, C = Math.cos, S = Math.sin;
    const lamp = (pal) => { const [, mid, pale] = byLight(pal); return (p) => glow(mix(pale, mid, 0.35 + 0.5 * Math.abs(p.y) + 0.5 * n(p.x * 2, p.y * 8, p.z * 2, 2))); };
    const rots = [spin(FACE, 90 + r.num(-6, 6)), spin(FACE, r.num(-6, 6)), chain(spin(FACE, r.num(40, 60)), spin(SIDE, 8))];
    return ball && all([{ ...easel(ball, lamp, { dim: 0.95 }), ratio: 0.72 }, ...[0.82, 0.91, 1].map((ratio, i) => ({ ...easel(plain(slab(bars[i], i), lat), tar(i * 13 + 2), { rim: (pal) => mix(shade(byLight(pal)[0], 0.8), byLight(pal)[1], 0.12) }), ratio, rot: chain(rots[i], spin(UP, r.num(0, 360))) }))]);
  } },
  { id: 'pomolnar', name: '方块乱了', lat: 75, bare: true, tight: 1.05, hues: [{ line: [150, 60, 160], tones: [[116, 58, 164], [222, 52, 56], [246, 178, 48]] }], make(r, lat) {
    // 一摞同心方块，每一层只画一圈大的、一圈小的，角上掷一点点乱。刚贴上去是整齐的，各层一转就越来越乱：秩序和混乱是同一套东西
    const six = r.odds(0.7), many = 8, mess = r.num(0.5, 1.7), top = six ? 31 : 20, sites = six ? [...range(4, (i) => [0, i * 90]), [90, 0], [-90, 0]] : [...range(6, (i) => [0, i * 60]), ...range(3, (i) => [50, i * 120 + 30]), ...range(3, (i) => [-50, i * 120 + 90])], o = r.num(-9, 9), dyes = range(16, () => r.int(0, 6)), paper = globe(lat), nod = spin(SIDE, r.num(-3, 3));
    return paper && all([{ ratio: 0.6, sheet: paper, colors: () => (t) => ink(t === 'line' ? [214, 208, 194] : [250, 247, 238]) }, ...range(many, (k) => ({ ratio: 1 - 0.045 * k, rot: nod, sheet: lucky(lat, () => { const s = new Sheet(); sites.forEach(([y, x], i) => { const to = spot(y, x + FRONT + o), j = () => r.num(-mess, mess); for (const [h, t] of [[top * (1 - k / 17), k], [top * (1 - (k + 8.4) / 17), k + 8]]) if (h > 2.6 && (Math.abs(y) < 60 || h - mess > 91 - lat)) s.face([[-h, -h], [h, -h], [h, h], [-h, h]].map(([a, b]) => to(a + j(), b + j())), { fill: false, line: dyes[(t + i * 3) % 16] }); }); return s; }), colors: (pal) => { const [a, b, c] = pal.tones, more = pal.real ? [[238, 110, 160], [40, 150, 96], [240, 124, 44], [46, 98, 200]] : [mix(b, WHITE, 0.35), mix(a, c, 0.5), mix(b, c, 0.5), mix(a, b, 0.5)]; return (t) => ink([a, b, c, ...more][t] ?? b); } }))]);
  } },
  { id: 'postella', name: '量角器', lat: 75, bare: true, tight: 1.05, hues: [{ line: [250, 248, 238], tones: [[34, 66, 150], [236, 74, 60], [250, 214, 70]] }], make(r, lat) {
    // 一把量角器就是半圈彩虹。六把套着，四把冲着正面，两把管背面和左面，各转各的，彩虹就一直在互相穿来穿去
    const more = [[34, 66, 150], [236, 74, 60], [250, 214, 70], [240, 130, 170], [40, 150, 110], [246, 236, 214], [244, 140, 40], [90, 60, 140]];
    const fan = (from) => { const s = new Sheet(), rows = [72, 60, 48, 36, 24, 12, 0]; rows.slice(1).forEach((lo, k) => { const hi = rows[k], m = k ? 8 : 4; range(m, (i) => { const o = (t) => ((i + t) * 180) / m; s.face([at(lo, o(0)), ...(k ? [] : [at(lo, o(0.5))]), at(lo, o(1)), at(hi, o(1)), at(hi, o(0))], { color: from + k, line: 'line', euler: k ? [true, false, true, false] : [true, true, false, true, false] }); }); }); return s; };
    // 半圈的正中朝哪边：外面的让到边上去，里面的才朝着人，四把都露得出来
    const aim = [at(r.num(8, 22), FRONT + r.num(30, 52)), at(r.num(40, 58), FRONT - r.num(30, 60)), at(-r.num(30, 50), FRONT + r.num(20, 60)), at(-r.num(5, 25), FRONT - r.num(40, 65))], want = [0.02, 0.2, 0.5, 0.9];
    const rolls = (up) => range(24, (k) => chain(lift(up), spin(UP, k * 15))), mid = (q) => turn(q, at(36, 90)), open = (i) => { const list = rolls(aim[i]).map((q) => [Math.abs(dot(mid(q), FACE) - want[i]), q]).sort((x, y) => x[0] - y[0]); return list[r.int(0, 1)][1]; };
    const front = range(4, (i) => ({ rot: open(i), from: r.int(0, 7) }));
    // 背后两把：半圈的正中一把在正后方偏上，一把在左后方偏下，圆心都歪着，各露一道弧
    const rear = [[r.num(16, 30), 180 + r.num(-12, 14), r.num(-40, 40)], [-r.num(16, 30), 180 + r.num(44, 64), 180 + r.num(-40, 40)]].map(([y, x, a]) => { const up = spot(y, FRONT + x, a * RAD)(0, 54); return { rot: rolls(up).map((q) => [dot(mid(q), at(y, FRONT + x)), q]).sort((m, n) => n[0] - m[0])[0][1], from: r.int(0, 7) }; });
    return all([front[0], rear[0], front[1], front[2], rear[1], front[3]].map(({ rot, from }, i) => ({ ratio: 1 - 0.09 * i, rot, sheet: plain(fan(from), lat), colors: (pal) => { const [a, b, c] = pal.tones, own = [a, b, c, mix(b, WHITE, 0.4), mix(a, c, 0.5), mix(c, WHITE, 0.7), mix(b, c, 0.5), mix(a, b, 0.5)]; return (t) => ink(t === 'line' ? pal.line : (pal.real ? more : own)[t % 8]); } })));
  } },
];
