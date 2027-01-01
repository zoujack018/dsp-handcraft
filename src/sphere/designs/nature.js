// 自然和科学：能照真的来就照真的来
import { RAD, angle, at, dot, gap, latOf, lonOf, slerp, spin, unit } from '../vec.js';
import { byLight, chosen } from '../colors.js';
import * as M from '../motifs.js';
import { plain, range } from '../kit.js';
import { Sheet } from '../sheet.js';
import { cellAt, cells, cover, glow, local, mix, noise, paint, ramp, shade, sketch } from '../paint.js';
import { easel, globe } from './canvas.js';

const FRONT = 124, WHITE = [255, 255, 255];
const mod = (a, n) => ((a % n) + n) % n;
const hash = (a, b = 0) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
/** 每格顺着 wind 抹开一小段杂色：画得出一丝一丝的 */
const brushed = (grain, wind, steps = 8, hop = 1.7) => cells().map((p) => { let sum = 0; for (const way of [hop, -hop]) { let { lat: a, lon: o } = p; for (let i = 0, k = p.i; i < steps; i++) { sum += grain[k]; a += wind[k][0] * way; o += wind[k][1] * way; k = cellAt(a, o).i; } } return sum / steps; });

/** 月海、亮的环形山，照月面图的位置：[纬度, 经度, 半径几度]，正面中间是 0 度，东边（右手边）是正的 */
const SEAS = [[33, -16, 19], [28, 18, 12.5], [9, 31, 14], [0, 24, 8], [17, 59, 7.5], [-6, 51, 11], [-15, 35, 6], [-21, -16, 11], [-24, -39, 6.5], [18, -57, 15], [2, -48, 14], [35, -62, 9], [-10, -23, 8], [13, 4, 5], [57, -20, 8], [57, 5, 8], [55, 28, 6], [5, -30, 9], [44, -34, 7], [27, 148, 6], [-19, -95, 4.5], [-34, 163, 5], [-20, 129, 3], [-52, 180, 13], [-40, -165, 10]];
const RAYS = [[-43, -11, 3, 1], [10, -20, 3.2, 0.6], [8, -38, 1.8, 0.45], [24, -47, 2, 0.45], [-9, 61, 3.4, 0.35], [36, 103, 2.4, 0.5], [-45, 170, 2.4, 0.5]];

/** 太阳动力学天文台那几个波段的颜色：暗、本色、亮 */
const BANDS = [[255, 196, 40], [214, 122, 60], [255, 84, 30], [196, 84, 220], [20, 200, 196], [60, 130, 255], [70, 220, 90], [240, 120, 170], [220, 226, 90], [255, 150, 20]];

const { SOLIDS, dual, facesOf, geodesic, sunflower, voronoi } = M.meshes;
/** 一个点周围的极坐标：回 (离它几度, 朝哪边) => 球面上的点 */
const polar = (c) => { const x = unit(Math.abs(c[1]) > 0.9 ? [0, c[2], -c[1]] : [c[2], 0, -c[0]]), y = [c[1] * x[2] - c[2] * x[1], c[2] * x[0] - c[0] * x[2], c[0] * x[1] - c[1] * x[0]]; return (d, o) => { const a = Math.cos(d * RAD), b = Math.sin(d * RAD) * Math.cos(o), e = Math.sin(d * RAD) * Math.sin(o); return [0, 1, 2].map((k) => c[k] * a + x[k] * b + y[k] * e); }; };
const all = (L) => (L.every((l) => l.sheet) ? L : null);
/** 每一格周围 far 度里的格子：[第几格, 离几度, 这格多大, …]。算一次记住 */
const rings = new Map();
function around(far) {
  const key = Math.ceil(far); if (rings.has(key)) return rings.get(key);
  const out = cells().map((p) => { const l = [], rows = Math.ceil(key / 1.5), end = Math.cos(key * RAD); for (let row = Math.max(0, p.row - rows); row <= Math.min(119, p.row + rows); row++) { const lat = 1.5 * (row + 0.5) - 90, first = cellAt(lat, p.lon), of = first.of, c = Math.cos(lat * RAD), w = c / of * 240, half = Math.min(of >> 1, Math.ceil((key / Math.max(0.02, c)) * of / 360) + 1), base = first.i - first.col; for (let k = -half; k <= half; k++) { if (k === -half && half === of >> 1) continue; const j = base + mod(first.col + k, of), q = cells()[j], e = p.x * q.x + p.y * q.y + p.z * q.z; if (e > end) l.push(j, Math.acos(Math.min(1, e)) / RAD, w); } } return l; });
  rings.set(key, out); return out;
}
/** 从每颗细胞的尖上长枝子：往外一步一步走，时不时分叉，快碰到别的就停 */
function grow(r, s, arms, top, { long = 6, fork: often = 0.45 } = {}) {
  const chord = (d) => 2 * Math.sin((d * RAD) / 2), room = chord(4.6), side0 = chord(3.3), S = 0.12, grid = new Map(), key = (p) => p.map((v) => Math.floor(v / S));
  // 走过的地方都记着：节点 1，线上的点 0
  const put = (p, node) => { const k = key(p).join(); if (!grid.has(k)) grid.set(k, []); grid.get(k).push({ p, node }); }, near = (p) => { const [a, b, c] = key(p), out = []; for (let x = a - 1; x <= a + 1; x++) for (let y = b - 1; y <= b + 1; y++) for (let z = c - 1; z <= c + 1; z++) out.push(...(grid.get(`${x},${y},${z}`) ?? [])); return out; };
  const trail = (a, b) => [0.25, 0.5, 0.75].map((t) => slerp(a, b, t));
  for (const { ring } of arms) ring.forEach((p, i) => { put(p, 1); trail(p, ring[(i + 1) % ring.length]).forEach((x) => put(x, 0)); });
  const tips = arms.flatMap(({ v, tips }) => tips.map((p) => ({ p, last: v, age: 0 })));
  while (tips.length) {
    const [t] = tips.splice(r.int(0, Math.min(tips.length - 1, 24)), 1), dir = unit([0, 1, 2].map((k) => t.p[k] * dot(t.p, t.last) - t.last[k])), side = [t.p[1] * dir[2] - t.p[2] * dir[1], t.p[2] * dir[0] - t.p[0] * dir[2], t.p[0] * dir[1] - t.p[1] * dir[0]];
    const mine = [];
    for (const o of t.age > 0 && r.odds(often) ? [r.num(0.4, 0.62), -r.num(0.4, 0.62)] : [r.num(-0.3, 0.3)]) for (const extra of [0, 0.4, -0.4]) {
      const step = r.num(0.85, 1.1) * long * RAD, a = o + extra, q = unit([0, 1, 2].map((k) => t.p[k] * Math.cos(step) + (dir[k] * Math.cos(a) + side[k] * Math.sin(a)) * Math.sin(step))), way = trail(t.p, q);
      if (Math.abs(latOf(q)) > top || near(q).some((x) => gap(x.p, q) < (x.node ? room : side0)) || way.some((w, i) => near(w).some((x) => x.p !== t.p && !(i < 2 && mine.includes(x.p)) && gap(x.p, w) < (x.node && gap(x.p, t.p) > 1e-9 ? side0 : i ? chord(2.4) : 0)))) continue;
      const tone = Math.max(0, 1 - t.age / 8); way.forEach((w) => { put(w, 0); mine.push(w); }); put(q, 1); s.line(s.node(t.p, tone), s.node(q, tone), { color: tone }); tips.push({ p: q, last: t.p, age: t.age + 1 }); break;
    }
  }
}

export default [
  { id: 'geode', name: '晶洞', lat: 75, make(r, lat) {
    // 外面是一块不起眼的石头，敲开一个口子，里面全是水晶。口子边上一圈一圈的是玛瑙
    const n = noise(r), high = lat < 90 ? lat : 84, m = geodesic(SOLIDS.icosa(), 4), P = m.points.map((p) => (Math.abs(latOf(p)) > 86 ? p : at(Math.max(-high, Math.min(high, latOf(p) + r.num(-3, 3))), lonOf(p) + r.num(-3, 3) / Math.cos(latOf(p) * RAD)))), mouth = at(r.num(-4, 4), FRONT + r.num(-6, 6)), back = at(r.num(-14, 14), FRONT + r.num(140, 200)), wide = r.num(37, 44), lean = r.num(0, 3);
    const open = (f) => { const c = unit(f.reduce((a, i) => [0, 1, 2].map((k) => a[k] + P[i][k]), [0, 0, 0])), o = local(latOf(mouth), lonOf(mouth))({ x: c[0], y: c[1], z: c[2] }), q = Math.atan2(o[1], o[0]); return Math.hypot(...o) < wide * (0.8 + 0.2 * Math.cos(2 * (q - lean))) || angle(c, back) / RAD < 22; };
    const keep = m.faces.filter((f) => !open(f)), gone = m.faces.filter(open), side = new Set(keep.flatMap((f) => f.map((a, k) => `${a},${f[(k + 1) % 3]}`))), rim = gone.flatMap((f) => f.map((a, k) => [f[(k + 1) % 3], a]).filter(([a, b]) => side.has(`${a},${b}`))).map(([a, b]) => [P[a], P[b]]);
    const s = new Sheet(); const fits = (f) => f.every((i) => Math.abs(latOf(P[i])) <= lat + 0.4); for (const f of keep.filter(fits)) s.face(f.map((i) => P[i]), { color: 0, line: 'line' });
    // 画不到顶的，两头各盖一整块
    for (const up of [1, -1]) { const next = new Map(), cap = keep.filter((f) => !fits(f) && P[f[0]][1] * up > 0), sides = cap.flatMap((f) => f.map((a, k) => [a, f[(k + 1) % 3]])), has = new Set(sides.map(String)); for (const [a, b] of sides) if (!has.has(`${b},${a}`)) next.set(a, b); const loop = []; for (let a = next.keys().next().value; next.has(a) && loop.length < 40; ) { loop.push(P[a]); const b = next.get(a); next.delete(a); a = b; } if (loop.length) s.face(loop, { color: 0, line: 'line' }); }
    const near = cells().map((p) => { const v = [p.x, p.y, p.z]; let d = 9; for (const [a, b] of rim) { const u = [0, 1, 2].map((k) => b[k] - a[k]), t = Math.max(0, Math.min(1, dot([0, 1, 2].map((k) => v[k] - a[k]), u) / dot(u, u))), e = Math.hypot(...[0, 1, 2].map((k) => v[k] - a[k] - u[k] * t)); if (e < d) d = e; } return d / RAD; });
    const rock = (pal) => { const [dark, mid, pale] = byLight(pal), agate = [WHITE, mix(pale, WHITE, 0.4), mid, mix(mid, WHITE, 0.55), shade(dark, 0.8), mix(pale, WHITE, 0.6), mix(mid, dark, 0.5)]; return (p) => { const d = near[p.i] + 1.2 * n(p.x * 6, p.y * 6, p.z * 6), k = Math.floor(d / 1.6); if (d < 9.6) return k <= 0 ? glow(agate[0]) : agate[Math.min(6, k)]; const h = n(p.x * 4, p.y * 4, p.z * 4, 4), e = h - n(p.x * 4 - 0.1, p.y * 4 + 0.12, p.z * 4, 4); return shade(mix([150, 128, 108], [104, 100, 104], 0.5 + n(p.x * 2, p.y * 2, p.z * 2)), 0.72 + h * 0.6 - e * 2.4); }; };
    // 水晶：一簇一簇的尖，每个面亮得不一样
    const gems = new Sheet(); for (const f of facesOf(voronoi(sunflower(90).map((p) => unit([0, 1, 2].map((k) => p[k] + r.num(-0.09, 0.09)))), 1))) { if (f.p.some((p) => Math.abs(latOf(p)) > lat + 0.4)) continue; const tip = slerp(f.mid, f.p[r.int(0, f.n - 1)], 0.25); f.p.forEach((p, i) => gems.face([p, f.p[(i + 1) % f.n], tip], { color: r.next(), line: 'line' })); }
    const inside = plain(gems, lat);
    return all([{ ratio: 0.84, sheet: inside, colors: (p) => { const [dark, mid, pale] = byLight(p); return (t) => [...(t === 'line' ? mix(mid, WHITE, 0.6) : ramp([shade(dark, 0.4), dark, mid, mid, mix(mid, pale, 0.6), WHITE], t)).map(Math.round), 255]; } }, { ratio: 1, sheet: plain(s, lat), cells: (p) => paint(rock(p)), colors: () => (t) => [...(t === 'line' ? [86, 76, 68] : [120, 112, 104]), 255] }]);
  } },
  { id: 'neuron', name: '神经元', lat: 30, make(r, lat) {
    // 一颗颗细胞伸出树一样的枝子，碰到隔壁的为止。低等级画不到高纬度的，三圈斜着叠
    const low = lat < 60, layers = low ? 3 : 2;
    const net = () => {
      const sites = low ? range(6, (i) => at(r.num(-0.4, 0.4) * lat, i * 60 + r.num(-9, 9))) : voronoi(sunflower(15).map((p) => at(latOf(p) + r.num(-8, 8), lonOf(p) + r.num(-8, 8))), 1).sites.filter((p) => Math.abs(latOf(p)) < lat - 11);
      const s = new Sheet(), arms = sites.map((v) => { const p = polar(v), k = r.int(5, 6), o = r.num(0, 6), big = r.num(7.2, 8.6), tips = range(k, (i) => p(big * r.num(1, 1.3), o + (i * 2 * Math.PI) / k)), ring = tips.flatMap((t, i) => [t, p(big * 0.6, o + ((i + 0.5) * 2 * Math.PI) / k)]); s.face(ring, { color: 2, line: 2 }); return { v, tips, ring }; });
      grow(r, s, arms, lat - 0.5); return s;
    };
    const hue = (k) => (p) => (t) => { const c = byLight(p); return [...(t === 2 ? mix(c[k], WHITE, 0.45) : ramp([shade(c[k], 0.45), c[k], mix(c[k], WHITE, 0.5)], t)).map(Math.round), 255]; };
    return all([{ ratio: 0.4, sheet: plain(low ? M.lattice({ n: 12, lats: M.evenRows(lat, M.rowsFor(12, lat, 1.1)) }) : M.tiles({ mesh: geodesic(SOLIDS.icosa(), 2), lat }), lat), colors: (p) => (t) => [...shade(byLight(p)[0], t === 'line' ? 1 : 0.6).map(Math.round), 255] }, ...range(layers, (i) => ({ ratio: 1 - 0.17 * (layers - 1 - i), sheet: plain(net(), lat), colors: hue(2 - (i % 2)), rot: low ? spin([Math.cos(i * 1.05), 0, Math.sin(i * 1.05)], 60) : spin([1, 0, 0], i * 40) }))]);
  } },
  { id: 'plume', name: '孔雀开屏', lat: 60, hues: [{ line: [200, 180, 110], tones: [[16, 60, 190], [20, 112, 66], [222, 170, 48]] }], make(r, lat) {
    const n = noise(r), sheet = globe(lat), foot = r.num(-32, -26), fan = local(foot, FRONT), body = local(foot, FRONT, 60), k = r.pick([16, 18, 20]), step = 19, off = r.num(0, 1), face = r.pick([1, -1]);
    // 羽毛从脚下往四面八方张开，一圈一圈错着，每根尖上一只眼
    const feather = (x, y) => {
      const d = Math.hypot(x, y), o = Math.atan2(y, x) / (2 * Math.PI);
      for (let j = Math.max(0, Math.floor((d - 40) / step)); j < 9; j++) { const mid = 34 + j * step, c = Math.sin(Math.min(172, mid) * RAD), many = Math.max(5, Math.round(k * (0.25 + 0.75 * c))), u = o * many + (j % 2) * 0.5 + off, w = ((u - Math.floor(u) - 0.5) * 360 * c) / many, h = d - mid, e = Math.hypot(w / 8.6, (h + (w * w) / 40) / 10.4); if (e < 1) return { e, w, h }; }
      return null;
    };
    // 身子：胸、脖子、头，头顶一小撮冠
    const turn = (list) => list.map((s) => ({ ...s, p: s.p.map(([x, y]) => [x * face, y]) }));
    const shape = sketch(turn([
      { p: [[-19, -34], [-20, -14], [-13, 0], [-7.5, 10], [-6.5, 22], [-6, 31], [0, 36], [6.6, 32], [7, 24], [8, 12], [13, 0], [20, -14], [19, -34]], tone: 0 },
      { p: [[-12, -30], [-12, -14], [-6, 2], [-2, 16], [2, 16], [6, 2], [12, -14], [12, -30]], tone: 1 }, { p: [[-6, -30], [-6, -16], [-1, 0], [1, 0], [6, -16], [6, -30]], tone: 2 },
      ...range(5, (i) => ({ p: [[0.6, 34], [(i - 2) * 4.4, 45 - Math.abs(i - 2) * 1.6]], wide: 1.3, tone: 2 })), ...range(5, (i) => { const [x, y] = [(i - 2) * 4.6, 46.4 - Math.abs(i - 2) * 1.6]; return { p: [[x - 1.9, y], [x, y + 1.9], [x + 1.9, y], [x, y - 1.9]], tone: 3 }; }),
      { p: [[5.4, 31], [14, 26.4], [5.6, 25.4]], tone: 4 }, { p: [[-1.6, 32.2], [4.6, 31.6], [4.4, 26.4], [-1.6, 27]], tone: 5 }, { p: [[0, 30.8], [3.2, 30.8], [3.2, 28], [0, 28]], tone: 6 },
    ]));
    const draw = (pal) => {
      const [dark, mid, pale] = byLight(pal), leaf = mid, gold = pale, heart = pal.real ? [20, 20, 110] : shade(dark, 0.5), sea = pal.real ? [0, 190, 206] : mix(mid, pale, 0.4), blue = dark, tones = [blue, mix(blue, sea, 0.45), sea, glow(gold), [236, 226, 204], WHITE, [10, 10, 20]];
      return (p) => {
        const q = fan(p), d = Math.hypot(...q), o = Math.atan2(q[1], q[0]), b = body(p), f = feather(...q);
        let c = ramp([shade(leaf, 0.2), shade(leaf, 0.5), leaf], 0.5 + 0.42 * Math.sin(o * k * 3 + d * 0.5) + 0.3 * n(o * 9, d / 9, 1));
        if (f) { const { e, w, h } = f, eye = Math.hypot(w, h - 1.6), notch = Math.hypot(w, h - 5); c = eye < 3.4 && notch > 1.7 ? heart : eye < 5.4 ? glow(sea) : e < 0.8 ? mix(gold, shade(gold, 0.55), cover(e * 10 - 7)) : e < 0.9 ? shade(leaf, 0.3) : mix(leaf, gold, 0.6); }
        return b ? shape(...b, c, tones) : c;
      };
    };
    return sheet && [easel(sheet, draw, { along: true, dim: 0.7 })];
  } },
  { id: 'spectra', name: '十色太阳', lat: 60, hues: [{ line: [255, 220, 140], tones: [[60, 130, 255], [255, 84, 30], [255, 196, 40]] }], make(r, lat) {
    const n = noise(r), sheet = globe(lat), many = r.pick([8, 10, 12]), from = r.int(0, 9), hop = r.pick([1, 3, 7]), off = r.num(0, 36), lean = r.pick([0, 0, 0.35, -0.35]);
    // 黑子一对一对的，一正一负；日冕的亮丝顺着磁力线从这头拱到那头
    const spots = range(15, (i) => { const a = (i % 2 ? -1 : 1) * r.num(9, 38), o = FRONT + 12 + (i * 360) / 15 + r.num(-7, 7), w = r.num(5, 9), k = r.num(0.6, 1.4); return [[at(a, o - w), k], [at(a + r.num(-4, 4), o + w), -k]]; }).flat();
    const pull = cells().map((p) => { const c = Math.cos(p.lat * RAD), so = Math.sin(p.lon * RAD), co = Math.cos(p.lon * RAD), sa = p.y; let x = 0, y = 0, b = 0; for (const [v, k] of spots) { const dx = v[0] - p.x, dy = v[1] - p.y, dz = v[2] - p.z, d2 = dx * dx + dy * dy + dz * dz + 0.0015, q = k / (d2 * Math.sqrt(d2)); x += q * (dz * co - dx * so); y += q * (dy * c - (dx * co + dz * so) * sa); b += Math.abs(k) / (d2 + 0.004); } const l = Math.hypot(x, y) || 1; return { way: [y / l, x / l / Math.max(0.06, c)], b, l }; });
    const silk = brushed(cells().map((p) => n(p.x * 17, p.y * 17, p.z * 17)), pull.map((q) => q.way), 9, 1.5);
    const draw = (pal) => {
      const tones = byLight(pal).flatMap((c, i, all) => [c, mix(c, all[(i + 1) % 3], 0.5)]), dye = range(many, (i) => (!pal.real || pal.picked ? tones[i % 6] : BANDS[(from + i * hop) % 10]));
      return (p) => {
        const w = 360 / many, u = mod(p.lon - off + lean * p.lat, 360) / w, c = dye[Math.floor(u)], edge = Math.min(u % 1, 1 - (u % 1)) * w * Math.cos(p.lat * RAD), { b } = pull[p.i];
        const hot = Math.min(1.1, (b / 200) ** 0.8), e = 0.29 + 0.42 * hot + silk[p.i] * (0.6 + 0.9 * hot) + 0.12 * n(p.x * 3, p.y * 3, p.z * 3, 2) - 0.12 * Math.abs(p.y) ** 4;
        const out = ramp([shade(c, 0.06), shade(c, 0.4), c, mix(c, WHITE, 0.55), WHITE], e);
        return edge < 0.8 ? shade(c, 0.1) : e > 0.66 ? glow(out) : out;
      };
    };
    return sheet && [easel(sheet, draw, { along: true, dim: 0.8, rot: spin([Math.cos(FRONT * RAD), 0, Math.sin(FRONT * RAD)], r.num(-20, 20)) })];
  } },
  { id: 'cliffs', name: '星尘崖', lat: 60, hues: [{ line: [150, 170, 190], tones: [[28, 78, 146], [196, 82, 32], [255, 226, 182]] }], make(r, lat) {
    const n = noise(r), sheet = globe(lat), base = r.num(-14, -6);
    // 尘埃堆成的山：前后三道，一道比一道远、一道比一道亮，山脊朝着星星的那一边被照亮
    const line = (k, high, lift0) => range(240, (i) => { const o = i * 1.5 * RAD, x = Math.cos(o), z = Math.sin(o); return base + lift0 + high * (0.9 * n(x * 1.5, k * 9, z * 1.5) + 0.55 * (0.45 - Math.abs(n(x * 3.4, k * 5 + 3, z * 3.4)) * 1.6) + 0.16 * n(x * 9, k * 7, z * 9)); }), hills = [line(1, 26, 6), line(2, 24, -10), line(3, 22, -30)];
    const stars = range(12, (i) => { const lt = i < 2 ? r.num(20, 38) : r.num(4, 60), lon = i < 2 ? FRONT + (i ? 1 : -1) * r.num(10, 30) : FRONT + i * 30 + r.num(-9, 9), c = cellAt(lt, lon); return { c, long: i < 5 ? r.int(4, 6) : r.int(1, 2), warm: r.odds(0.3) }; });
    // 星星一格一格摆正：十字加四个短角，韦伯望远镜拍的亮星就长这样
    const lit = new Map(); for (const { c, long, warm } of stars) { const mid = warm ? [255, 176, 110] : [150, 210, 255]; for (let x = -long; x <= long; x++) for (let y = -long; y <= long; y++) { const a = Math.abs(x), b = Math.abs(y), d = Math.max(a, b); if ((a && b && (a !== b || a > long / 2.4)) || (!a && !b ? false : d > long)) continue; const q = cellAt(c.lat + y * 1.5, c.lon + (x * 360) / c.of); lit.set(q.i, glow(mix(mid, WHITE, 1 - d / (long + 1)))); } }
    const look = cells().map((p) => { const w = 0.5 * n(p.x * 2.2, p.y * 2.2, p.z * 2.2, 2), f = (e) => n(p.x * 3.6 + w + e * 0.5, p.y * 2.6 + w + e, p.z * 3.6 - w, 4), a = f(0); return { a, side: a - f(0.13), haze: n(p.x * 1.6, p.y * 2.4, p.z * 1.6, 3), fine: hash(p.i) }; });
    const draw = (pal) => {
      const [dark, mid, pale] = byLight(pal), own = pal.real && !pal.picked, rock = own ? [[30, 10, 12], [96, 32, 18], [196, 82, 32], [246, 150, 74], [255, 226, 182]] : [shade(mid, 0.12), shade(mid, 0.42), mid, mix(mid, pale, 0.6), mix(pale, WHITE, 0.4)], sky = own ? [[196, 226, 240], [86, 156, 206], [28, 78, 146], [12, 34, 84], [6, 14, 42]] : [mix(dark, pale, 0.65), mix(dark, mid, 0.3), shade(dark, 0.85), shade(dark, 0.5), shade(dark, 0.25)];
      return (p) => {
        const { a, side, haze, fine } = look[p.i], col = Math.floor(mod(p.lon, 360) / 1.5), ups = hills.map((h) => p.lat - h[col]), k = ups[2] < 0 ? 2 : ups[1] < 0 ? 1 : 0, up = ups[k];
        if (ups[0] > 0 && k === 0) return lit.get(p.i) ?? (fine > 0.985 ? glow(mix(sky[1], WHITE, 0.7)) : ramp(sky, ups[0] / 58 + haze * 0.3));
        const e = [0.66, 0.5, 0.36][k] + side * 2.3 + a * 0.3 + 0.62 * Math.exp(up / 3) + 0.006 * up;
        return up > -1.5 ? glow(mix(ramp(rock, e), rock[4], 0.5)) : ramp(rock, e);
      };
    };
    return sheet && [easel(sheet, draw, { along: true, dim: 0.72 })];
  } },
  { id: 'luna', name: '月亮', lat: 75, hues: [{ line: [170, 168, 166], tones: [[92, 96, 108], [166, 164, 160], [236, 230, 214]] }, { line: [220, 150, 110], tones: [[92, 30, 22], [176, 74, 40], [240, 168, 110]] }, { line: [240, 210, 140], tones: [[124, 84, 36], [206, 156, 72], [250, 226, 160]] }, { line: [180, 200, 230], tones: [[52, 72, 120], [120, 150, 200], [206, 224, 246]] }], make(r, lat) {
    const n = noise(r), sheet = globe(lat), sun = r.num(0.5, 2.4);
    const seas = SEAS.map(([a, o, big]) => ({ at: local(a, FRONT + o, big * 1.7), big })), rays = RAYS.map(([a, o, big, k], i) => ({ at: local(a, FRONT + o, 70), big, k, i }));
    // 环形山：小的多、大的少，月海里少
    const pits = range(230, () => { const y = r.num(-1, 1), a = Math.asin(y) / RAD, o = r.num(0, 360), big = 1.7 + 5.5 * r.next() ** 5; return { at: local(a, o, big * 1.8), v: at(a, o), big, k: r.num(0.5, 1) }; });
    const look = cells().map((p) => {
      let sea = 0, tone = 0.08 * n(p.x * 5, p.y * 5, p.z * 5, 3) + 0.05 * n(p.x * 14, p.y * 14, p.z * 14), lit = 0;
      const rough = 0.62 * n(p.x * 4.2, p.y * 4.2, p.z * 4.2, 4);
      for (const s of seas) { const q = s.at(p); if (q) sea = Math.max(sea, Math.min(1, Math.max(0, (1.06 - Math.hypot(...q) / s.big + rough) * 2.6))); }
      for (const s of rays) { const q = s.at(p); if (!q) continue; const d = Math.hypot(...q), o = Math.atan2(q[1], q[0]), spoke = Math.max(0, n(Math.cos(o) * 9 + s.i * 9, Math.sin(o) * 9, d / 90, 2) - 0.02); tone += s.k * (d < s.big * 2.2 ? 0.34 * (1 - d / s.big / 2.4) : 0) + s.k * spoke * 2.1 * Math.max(0, 1 - d / 66); }
      for (const c of pits) { if (p.x * c.v[0] + p.y * c.v[1] + p.z * c.v[2] < 0.97) continue; const q = c.at(p); if (!q) continue; const d = Math.hypot(...q) / c.big, side = (q[0] * Math.cos(sun) + q[1] * Math.sin(sun)) / c.big; lit += c.k * (1 - 0.6 * sea) * (d < 1 ? -side * 0.5 - 0.05 : side * 0.45 * Math.max(0, 1 - (d - 1) / 0.7)); }
      return { sea, tone, lit };
    });
    const draw = (pal) => {
      // 灰的是照真月亮；别的就是一个颜色的月亮：血月、金月亮、蓝月亮
      const [dark, mid, pale] = byLight(pal), hue = Math.max(...pale) - Math.min(...pale) > 70 ? pale : mid, high = pal.real || chosen(pal, pale) ? pale : mix(hue, WHITE, 0.2), low = pal.real || chosen(pal, dark) ? dark : shade(mix(hue, dark, 0.45), 0.55);
      return (p) => { const { sea, tone, lit } = look[p.i], c = shade(mix(high, low, sea * 0.92), 0.84 + tone + lit); return tone + lit > 0.2 && sea < 0.5 ? mix(c, WHITE, tone + lit - 0.2) : c; };
    };
    return sheet && [easel(sheet, draw, { along: true, dim: 0.62, rot: spin([Math.cos(FRONT * RAD), 0, Math.sin(FRONT * RAD)], r.num(-14, 14)) })];
  } },
  { id: 'brain', name: '脑珊瑚', lat: 60, make(r, lat) {
    const n = noise(r), sheet = globe(lat), near = r.num(3.4, 4.2), far = near * r.num(1.72, 1.86), spots = r.pick([0, 0, 0.045]);
    // 图灵 1952 年的办法：近处互相帮，远处互相压，转几轮自己长出弯弯绕绕的沟
    const map = around(far), k = map.map((l) => { let a = 0, b = 0; for (let i = 0; i < l.length; i += 3) if (l[i + 1] < near) a += l[i + 2]; else b += l[i + 2]; return [1 / a, 1 / b]; });
    let v = cells().map((p) => n(p.x * 9, p.y * 9, p.z * 9)); for (let t = 0; t < 9; t++) v = v.map((_, i) => { const l = map[i]; let a = 0, b = 0; for (let j = 0; j < l.length; j += 3) if (l[j + 1] < near) a += v[l[j]] * l[j + 2]; else b += v[l[j]] * l[j + 2]; return Math.max(-1, Math.min(1, 4 * (a * k[i][0] - b * k[i][1] + spots))); });
    const soft = v.map((_, i) => { const l = map[i]; let a = 0, w = 0; for (let j = 0; j < l.length; j += 3) if (l[j + 1] < 2.3) { a += v[l[j]] * l[j + 2]; w += l[j + 2]; } return a / w; });
    const draw = (pal) => { const [dark, mid, pale] = byLight(pal); return (p) => { const h = soft[p.i], up = soft[cellAt(Math.min(89, p.lat + 1.5), p.lon).i], lit = h - up; return h < -0.35 ? ramp([mix(dark, mid, 0.4), shade(dark, 0.5), shade(dark, 0.3)], (h + 1) / 0.65) : h > 0.86 ? glow(mix(pale, WHITE, 0.15)) : shade(ramp([shade(mid, 0.45), mid, mix(mid, pale, 0.7)], (h + 0.35) / 1.2), 1 + lit * 0.5); }; };
    return sheet && [easel(sheet, draw, { along: true, dim: 0.85 })];
  } },
  { id: 'radiolaria', name: '放射虫', lat: 75, make(r, lat) {
    // 一层套一层的筛子，每个孔的上沿亮、下沿暗，像雕出来的。五边形的孔里长一颗刺
    const cage = (k, rim, spike) => { const s = new Sheet(); for (const f of facesOf(dual(geodesic(SOLIDS.icosa(), k)))) { const thorn = spike && f.n === 5 && Math.abs(latOf(f.mid)) <= lat, tip = f.p.map((p) => slerp(p, f.mid, thorn ? rim + 0.14 : rim)); if ([...f.p, ...tip].some((p) => Math.abs(latOf(p)) > lat + 0.4)) continue; const lit = (a, b) => { const m = slerp(a, b, 0.5); return Math.max(-1, Math.min(1, ((m[1] - f.mid[1]) * 0.8 + (m[0] * f.mid[2] - m[2] * f.mid[0]) * 0.6) / angle(m, f.mid))); }; f.p.forEach((p, i) => { const j = (i + 1) % f.n, t = lit(p, f.p[j]); s.face([p, f.p[j], tip[j], tip[i]], { color: thorn ? 4 + t : t, line: 'line' }); if (thorn) s.face([tip[i], tip[j], f.mid], { color: 8 - t, line: 8 }); }); } return plain(s, lat); };
    const skin = (k) => (p) => { const c = byLight(p), main = [c[2], c[1], mix(c[1], c[2], 0.5)][k], hot = [c[1], c[0], c[0]][k], tint = (x, t) => (t < 0 ? shade(x, 1 + 0.62 * t) : mix(x, WHITE, 0.4 * t)); return (t) => [...(t === 'line' ? mix(main, WHITE, 0.35) : t > 6 ? tint(mix(hot, WHITE, 0.15), t - 8) : t > 2 ? tint(hot, t - 4) : tint(main, t)).map(Math.round), 255]; };
    const tilt = spin([Math.cos(FRONT * RAD), 0, Math.sin(FRONT * RAD)], r.num(-25, 25)), rim = r.num(0.3, 0.37), inner = r.pick([[0.36, 0.66], [0.42, 0.7], [0.3, 0.6]]), [a, b] = r.pick([[1, 2], [2, 2], [1, 3]]);
    return all([{ ratio: inner[0], sheet: cage(a, a > 1 ? 0.36 : 0.42, true), colors: skin(2), rot: tilt }, { ratio: inner[1], sheet: cage(b, b > 2 ? 0.34 : 0.3, true), colors: skin(1), rot: tilt }, { ratio: 1, sheet: cage(3, rim, r.odds(0.7)), colors: skin(0), rot: tilt }]);
  } },
  { id: 'dandelion', name: '蒲公英', lat: 75, make(r, lat) {
    // 一把一把的小伞：一个点往外射一圈细丝，长短相间。三层叠着，中间是一粒粒的籽
    const rays = r.pick([14, 16, 18]), spots = geodesic(SOLIDS.icosa(), 2).points, short = r.num(0.72, 0.8), draw = (f, big) => { const s = new Sheet(); for (const v of spots) if (Math.abs(latOf(v)) + big <= lat + 0.4) f(s, v, polar(v)); return plain(s, lat); };
    const tuft = () => draw((s, v, p) => { const o = r.num(0, 6), c = s.node(v, 1); range(rays, (i) => s.line(c, s.node(p(i % 2 ? 13.6 : 13.6 * short, o + (i * 2 * Math.PI) / rays), 0), { color: 'line' })); }, 13.6);
    const seeds = draw((s, v, p) => { const o = r.num(0, 6); s.face([p(9, o), p(4.4, o + 1.2), p(6, o + Math.PI), p(4.4, o - 1.2)], { color: 0, line: 'line' }); }, 9);
    const silk = (k) => (p) => (tone) => [...mix(mix(byLight(p)[1], byLight(p)[2], 0.7), WHITE, tone === 1 ? 0.95 : k).map(Math.round), 255], tilt = () => spin([r.num(-1, 1), r.num(-1, 1), r.num(-1, 1)], r.num(20, 90));
    return all([
      { ratio: 0.24, sheet: plain(M.tiles({ mesh: dual(geodesic(SOLIDS.icosa(), 2)), lat, fill: () => 0 }), lat), colors: (p) => (tone) => [...(tone === 'line' ? byLight(p)[2] : byLight(p)[0]).map(Math.round), 255] },
      { ratio: 0.42, sheet: seeds, colors: (p) => (tone) => [...(tone === 'line' ? mix(byLight(p)[1], WHITE, 0.3) : byLight(p)[1]).map(Math.round), 255], rot: tilt() },
      ...[0.76, 0.88, 1].map((ratio, i) => ({ ratio, sheet: tuft(), colors: silk([0.05, 0.35, 0.7][i]), rot: tilt() })),
    ]);
  } },
  { id: 'morpho', name: '闪蝶', lat: 60, hues: [{ line: [90, 170, 255], tones: [[4, 48, 170], [0, 132, 255], [130, 240, 255]] }], make(r, lat) {
    const n = noise(r), sheet = globe(lat), tall = r.num(-3, 3), dots = r.num(8, 11), wide = r.num(0.94, 1.06), swing = r.num(-14, 14) * RAD;
    // 一只翅膀：前翅往斜上方伸，后翅圆圆的在下面。[离身子中线几度, 高几度]，后面的数是从第几个点到第几个点算外沿（黑边宽、有白点）
    const fore = [[[1, 5], [9, 20], [24, 39], [44, 49], [60, 47], [67, 39], [62, 24], [55, 10], [47, 1], [22, -4], [1, -2]], 3, 8], hind = [[[1, 2], [22, -2], [46, -1], [54, -13], [52, -29], [42, -42], [28, -48], [17, -42], [8, -24], [1, -9]], 2, 7];
    const wing = ([poly, from, to]) => { const run = [0]; poly.slice(1).forEach((q, i) => run.push(run[i] + Math.hypot(q[0] - poly[i][0], q[1] - poly[i][1]))); return (x, y) => { let near = 1e9, out = 1e9, along = 0, odd = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [ax, ay] = poly[j], [bx, by] = poly[i], ux = bx - ax, uy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * ux + (y - ay) * uy) / (ux * ux + uy * uy))), d = Math.hypot(x - ax - ux * t, y - ay - uy * t); near = Math.min(near, d); if (j >= from && j < to && d < out) { out = d; along = run[j] + t * (run[i] - run[j]); } if (ay > y !== by > y && x < ax + (ux * (y - ay)) / uy) odd = !odd; } return { d: odd ? near : -near, out, along }; }; };
    const F = wing(fore), H = wing(hind), views = [local(tall, FRONT, 95), local(tall, FRONT + 180, 95)];
    const look = cells().map((p) => { let best = null; for (const to of views) { const q = to(p); if (!q) continue; const [u, v] = q, x = u * Math.cos(swing) + v * Math.sin(swing), y = v * Math.cos(swing) - u * Math.sin(swing); if (!best || Math.hypot(u, v) < best.far) best = { far: Math.hypot(u, v), x: Math.abs(x) / wide / 0.8, y: y / 0.8 }; } return { ...best, a: F(best.x, best.y), b: H(best.x, best.y) }; });
    const draw = (pal) => {
      const [dark, mid, pale] = byLight(pal), own = pal.real && !pal.picked, deep = own ? [4, 48, 170] : shade(mid, 0.5), main = own ? [0, 132, 255] : mid, shine = own ? [130, 240, 255] : mix(pale, WHITE, 0.25), edge = own ? [12, 8, 20] : shade(dark, 0.16), leaf = own ? [38, 112, 58] : mix(dark, mid, 0.12);
      return (p) => {
        const { x, y, a, b } = look[p.i], rib = Math.abs(mod((y - x * 0.75) / 15, 1) - 0.5) * 15;
        // 底下一片大叶子，叶脉从中间往两边斜着走
        const back = shade(leaf, (x < 1.2 ? 1.6 : rib < 1 ? 1.3 : 0.7 + 0.03 * rib) * (0.9 + 0.25 * n(p.x * 5, p.y * 5, p.z * 5, 2)));
        const body = y > 0 ? 4.4 - (y - 3) ** 2 / 20 : 3.7 + y / 13; if (y < 11.5 && y > -32 && x < body) return x < 1 ? mix(edge, shine, 0.45) : Math.floor(mod(y, 6) / 1.5) === 0 && y < -4 ? mix(edge, shine, 0.3) : mix(edge, [70, 56, 50], 0.4);
        const horn = 0.8 + (y - 10) * 0.46; if (y >= 10 && y < 36 && Math.abs(x - horn) < (y > 32 ? 2 : 1)) return y > 32 ? glow(shine) : edge;
        const front = a.d > 0, q = front ? a : b; if (q.d <= 0) return mix(shade(back, 0.35), back, -Math.max(a.d, b.d) / 5);
        const rim = (front ? 7.4 : 5.6) + 1.2 * Math.sin((q.along * Math.PI * 2) / dots); if (q.out < rim) return q.out > 2.2 && q.out < 5 && Math.abs(mod(q.along / dots, 1) - 0.5) < 0.2 ? glow(mix(shine, WHITE, 0.75)) : edge;
        if (q.d < (front ? 1.5 : 0.9)) return edge;
        const o = Math.atan2(y - (front ? 0 : 1), x) / RAD, far = Math.hypot(x, y), gapv = front ? 10 : 13, vein = Math.abs(mod(o / gapv + 0.5, 1) - 0.5) * gapv * RAD * far; if (far > 16 && vein < 0.65) return shade(deep, 0.55);
        const t = 0.45 + 0.3 * Math.sin(far / 11 + o / 30) + 0.25 * n(x / 9, y / 9, 3) - 0.3 * Math.max(0, 1 - (q.out - rim) / 5) - 0.25 * Math.max(0, 1 - far / 16), c = ramp([deep, main, main, shine], t + 0.1); return t > 0.45 ? glow(c) : c;
      };
    };
    return sheet && [easel(sheet, draw, { along: true, dim: 0.75 })];
  } },
];
