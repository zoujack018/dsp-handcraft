// 中国宝贝：文物和老手艺里最适合做成球的
import { RAD, add, at, chain, cross, dot, latOf, lift, lonOf, mul, spin, unit } from '../vec.js';
import { byLight, chosen, light, truly } from '../colors.js';
import * as M from '../motifs.js';
import { Sheet } from '../sheet.js';
import { plain, range } from '../kit.js';
import { cover, glow, local, mix, noise, paint, ramp, shade, sketch } from '../paint.js';
import { easel, globe } from './canvas.js';

const FRONT = 124, WHITE = [255, 255, 255], mod = (a, n) => ((a % n) + n) % n, off = (a, b) => mod(a - b + 180, 360) - 180;
/** 一笔一笔的线描放大 k 倍、转 turn 弧度、左右翻：同一个样子的鹤、鱼摆出好多姿势 */
const pose = (list, k, turn = 0, flip = 1) => { const c = Math.cos(turn) * k, s = Math.sin(turn) * k; return sketch(list.map((q) => ({ ...q, wide: q.wide && q.wide * k, p: q.p.map(([x, y]) => [x * c - y * flip * s, x * s + y * flip * c]) }))); };

/** 飞着的鹤，头朝右，半个翅展是 1。颜色：0 白 1 黑 2 红 3 灰 */
const neck = [{ p: [[-0.28, 0], [-0.6, -0.02], [-0.95, 0.03]], wide: 0.075, tone: 1 }, { p: [[0.34, 0], [0.12, 0.11], [-0.24, 0.08], [-0.42, 0], [-0.24, -0.08], [0.12, -0.11]], tone: 0 }, { p: [[0.26, 0], [0.48, 0.05], [0.7, 0.02]], wide: 0.11, tone: 1 }, { p: [[0.72, 0.02], [0.98, -0.03]], wide: 0.07, tone: 1 }, { p: [[0.66, 0.05], [0.78, 0.05]], wide: 0.12, tone: 2 }];
const CRANES = [
  [...[1, -0.86].flatMap((v) => [{ p: [[-0.12, 0.05 * v], [-0.2, 0.62 * v], [-0.46, 0.52 * v], [-0.5, 0.16 * v]], tone: 1 }, { p: [[0.2, 0.05 * v], [0.32, 0.42 * v], [0.16, 0.84 * v], [-0.14, 1.04 * v], [-0.2, 0.72 * v], [-0.22, 0.36 * v], [-0.16, 0.05 * v]], tone: 0 }]), ...neck],
  [{ p: [[0.02, 0.05], [0.1, 0.4], [0.3, 0.78], [0.6, 0.98], [0.54, 0.62], [0.36, 0.28], [0.22, 0.03]], tone: 3 }, { p: [[-0.14, 0.05], [-0.4, 0.5], [-0.66, 0.5], [-0.56, 0.12]], tone: 1 }, { p: [[0.18, 0.04], [0.14, 0.42], [-0.12, 0.84], [-0.5, 1.08], [-0.46, 0.76], [-0.34, 0.4], [-0.18, 0.04]], tone: 0 }, ...neck],
  [{ p: [[-0.1, 0.04], [-0.3, 0.32], [-0.6, 0.36], [-0.5, 0.08]], tone: 1 }, { p: [[0.2, 0.04], [0.16, 0.34], [-0.1, 0.66], [-0.52, 0.94], [-0.42, 0.6], [-0.3, 0.3], [-0.14, 0.04]], tone: 0 }, { p: [[-0.1, -0.04], [-0.26, -0.42], [-0.5, -0.5], [-0.46, -0.1]], tone: 1 }, { p: [[0.22, -0.04], [0.26, -0.4], [0.08, -0.74], [-0.24, -1], [-0.24, -0.62], [-0.2, -0.3], [-0.12, -0.04]], tone: 3 }, ...neck],
];

/** 打满圆洞的球：洞开在这些方向上，far 洞的半径几度。挨着的两个洞之间搭一块桥，三个洞围着的地方补一块 */
function pierced(mesh, far, gapWide = 3.6) {
  const s = new Sheet(), { points: P } = mesh, faces = M.meshes.facesOf(mesh), { edges } = M.meshes.links(mesh), D = typeof far === 'function' ? far : () => far;
  const ray = (i, to) => { const c = P[i], t = unit(add(to, mul(c, -dot(to, c)))), n = cross(c, t); return (o) => unit(add(mul(c, Math.cos(D(i) * RAD)), mul(add(mul(t, Math.cos(o)), mul(n, Math.sin(o))), Math.sin(D(i) * RAD)))); };
  const lip = (i, j, v) => ray(i, P[j])((v * gapWide * RAD) / Math.sin(D(i) * RAD));
  for (const { a, b } of edges) s.face([lip(a, b, -1), lip(a, b, 1), lip(b, a, -1), lip(b, a, 1)], { color: 1, line: 'line' });
  for (const f of faces) s.face(f.ids.flatMap((v, k) => { const p = f.ids[mod(k - 1, f.n)], n = f.ids[(k + 1) % f.n], mid = ray(v, f.mid)(0), A = lip(v, p, 1), B = lip(v, p, -1), C = lip(v, n, 1), E = lip(v, n, -1), near = (x, y) => (dot(x, mid) > dot(y, mid) ? x : y); return [near(A, B), mid, near(C, E)]; }), { color: 0, line: 'line' });
  return s;
}
/** 半个镂空的银球：口上一道边，一圈 n 个圆洞，每个洞里悬着一朵花，顶上再开一个大洞悬一朵。画在北半边 */
function locket(n) {
  const s = new Sheet(), D = 360 / n, mid = 27, R = Math.min(14.5, D * 0.445 - 5.4), round = [true, false, true, false], P = (y, x) => at(y, x);
  const quad = (a, b, m, color) => range(m, (i) => s.face([P(a, (i * 360) / m), P(a, ((i + 1) * 360) / m), P(b, ((i + 1) * 360) / m), P(b, (i * 360) / m)], { color, line: 'line', euler: round }));
  quad(0, 6.5, n * 4, 1); quad(50, 61, n * 2, 1);
  for (let k = 0; k < n; k++) {
    const c = at(mid, k * D), up = unit(add([0, 1, 0], mul(c, -c[1]))), east = cross(up, c), E = dot(east, at(mid, k * D + 1)) > 0 ? east : mul(east, -1);
    const ray = (a, d) => unit(add(mul(c, Math.cos(d * RAD)), mul(add(mul(E, Math.cos(a * RAD)), mul(up, Math.sin(a * RAD))), Math.sin(d * RAD))));
    for (const v of [1, -1]) {
      const x = (a) => ray(v > 0 ? a : 180 - a, R), gate = P(mid, (k + v / 2) * D);
      s.face([gate, x(0), x(-30), x(-60), x(-90), P(6.5, k * D), P(6.5, (k + v / 4) * D), P(6.5, (k + v / 2) * D)], { color: 0, line: 'line', euler: [false, false, false, false, false, true, true, false] });
      s.face([gate, x(0), x(30), x(60), x(90), P(50, k * D), P(50, (k + v / 2) * D)], { color: 0, line: 'line', euler: [false, false, false, false, false, true, false] });
    }
    s.face(range(6, (i) => ray(i * 60 + 30, 5)), { color: 2, line: 'line' });
    range(6, (i) => s.line(s.node(ray(i * 60 + 30, 5)), s.node(ray(i * 60 + 30, R)), { color: 'line' }));
  }
  s.ring(range(n, (i) => s.node(P(74, i * D))), { euler: true, color: 2, line: 'line' });
  range(n, (i) => s.line(s.node(P(74, i * D)), s.node(P(61, i * D)), { color: 'line' }));
  return s;
}

export default [
  { id: 'cranes', name: '瑞鹤', lat: 45, hues: [{ line: [200, 214, 206], tones: [[44, 122, 140], [186, 122, 48], [236, 214, 190]] }], make(r, lat) {
    const n = noise(r), sheet = globe(lat), top = r.num(-9, -4), k = 120;
    const all = M.meshes.sunflower(38), turned = r.num(0, 360), birds = all.map((v) => [latOf(v) + r.num(-3, 3), lonOf(v) + turned + r.num(-4, 4)]).filter(([a]) => a > top + 15 && a < 80).map(([a, o]) => ({ to: local(a, o, 24), draw: pose(r.pick(CRANES), r.num(13, 16.5), r.num(-0.85, 0.85), r.pick([1, -1])) }));
    const draw = (pal) => {
      const [dark, mid, pale] = byLight(pal), blue = dark, tile = mid, mist = pale, feather = [[255, 253, 246], [22, 24, 32], [232, 44, 36], [206, 214, 220]];
      const sky = pal.real ? [mix(blue, WHITE, 0.3), blue, shade(blue, 0.86)] : [mix(blue, mid, 0.42), mix(blue, mid, 0.12), shade(blue, 0.8)];
      return (p) => {
        const x = mod(p.lon - FRONT + k / 2, k) - k / 2, y = p.lat - top, cloud = n(Math.cos(p.lon * RAD) * 2.2, p.lat / 9, Math.sin(p.lon * RAD) * 2.2, 2);
        // 宫门的顶：屋脊两头各翘一只鸱吻，瓦一垄一垄往下散开，檐角翘起来
        const ax = Math.abs(x), run = 24 - y * 0.95 + Math.max(0, -y - 16) ** 1.5 * 0.35, eave = -22 + Math.max(0, ax - 34) ** 1.6 * 0.07, haze = p.lat + 4 * cloud;
        let c = mix(ramp(sky, (p.lat - top) / 70), mist, Math.max(0, 0.75 - Math.abs(y + 2 - 5 * cloud) / 26) * (0.55 + cloud));
        if (y < 1.6 && y > -0.8 && ax < 26) c = mix(tile, WHITE, 0.45);
        else if (Math.hypot((ax - 25.5) / 2.6, (y - 1.6) / 4.4) < 1 && !(ax > 26 && y > 3)) c = mix(tile, WHITE, 0.45);
        else if (y <= -0.8 && y > eave && ax < run) c = Math.abs(ax - run) < 1.8 ? mix(tile, WHITE, 0.4) : mod((x / run) * 13, 1) < 0.42 ? shade(tile, 0.6) : tile;
        else if (y <= eave && y > eave - 2.4 && ax < run) c = mix(tile, WHITE, 0.55);
        else if (y <= eave - 2.4 && y > eave - 8 && ax < run - 7) c = mod(x, 4.5) < 2.2 ? shade(blue, 0.45) : [176, 52, 38];
        const low = top - 25 + 5 * cloud;
        if (haze < low + 4) c = mix(c, mix(mist, WHITE, 0.25 + 0.5 * cloud), cover(p.lat - low, 9));
        for (const b of birds) { const q = b.to(p); if (q) c = b.draw(q[0], q[1], c, feather); }
        return c;
      };
    };
    return sheet && [easel(sheet, draw, { rim: (pal) => (pal.real ? [40, 96, 112] : shade(mix(byLight(pal)[0], byLight(pal)[1], 0.3), 0.8)), proto: { shell: 3 } })];
  } },
  { id: 'hares', name: '三兔共耳', lat: 75, hues: [{ line: [85, 183, 126], tones: [[230, 203, 163], [204, 104, 62], [36, 86, 93]] }, { line: [255, 205, 160], tones: [[214, 52, 38], [255, 226, 190], [120, 24, 34]] }], make(r, lat) {
    // 三只兔子追着跑，一共只画三只耳朵，每只兔子看着都有两只。球的轴对着人，头朝经度大的一边，转起来就是真的在追
    const sheet = globe(lat), lean = chain(lift(at(0, FRONT)), spin([0, 1, 0], r.num(-7, 7) + r.num(-14, 14))), petals = r.pick([12, 14, 16]), drapes = r.pick([18, 20, 24]), look = r.int(0, 2), gem = r.pick([30, 36]);
    const xy = (list) => list.map(([o, d]) => [d * Math.cos(o * RAD), d * Math.sin(o * RAD)]);
    const legs = [[[74, 32], [87, 36.5], [101, 35]], [[70, 34], [83, 43], [99, 46]], [[30, 35], [17, 38], [5, 34.5], [-5, 37]], [[34, 37], [22, 43.5], [9, 43], [-1, 47]]].map(xy);
    const body = xy([[84, 20], [74, 23], [62, 24.5], [48, 24], [36, 21.5], [24, 22.5], [15, 26], [16, 32], [24, 38], [36, 39.5], [47, 36], [58, 35], [70, 36], [80, 32], [88, 27]]), head = xy([[80, 20], [90, 16], [100, 17.5], [111, 23], [108, 27.5], [98, 28.5], [86, 27]]), ear = xy([[91, 18], [122, 14.5], [152, 12.4], [182, 14.5], [213, 18], [186, 8], [152, 5], [118, 8]]);
    const hare = sketch([...legs.map((p) => ({ p, wide: 7, tone: 1 })), ...[body, head, ear].map((p) => ({ p: [...p, p[0], p[1]], wide: 3.4, tone: 1 })), ...legs.map((p) => ({ p, wide: 4.2, tone: 0 })), { p: body, tone: 0 }, { p: xy([[12, 20.5], [20, 18.5], [19, 26], [11, 27]]), tone: 2 }, { p: xy([[33, 27], [43, 28], [46, 33], [40, 36]]), wide: 1.7, tone: 1 }, { p: head, tone: 0 }, { p: ear, tone: 0 }, { p: xy([[116, 12], [152, 8.7], [188, 12]]), wide: 2.4, tone: 2 }, { p: xy([[98, 22], [100, 22.4]]), wide: 2.6, tone: 1 }]);
    const draw = (pal) => {
      const [dark, mid, pale] = byLight(pal), deep = shade(dark, 0.5), cream = mix(pale, WHITE, 0.45), ink = [cream, deep, mix(mid, pale, 0.25)], gold = mix(pale, mid, 0.35), rows = [[dark, mid, pale], [mid, dark, pale], [dark, pale, mid]][look];
      return (p) => {
        const d = 90 - Math.abs(p.lat), o = p.lon;
        if (d < 52) {
          let c = d > 50.6 ? gold : rows[0];
          for (let k = 0; k < 3; k++) { const q = (o + k * 120) * RAD; c = hare(d * Math.cos(q), d * Math.sin(q), c, ink); }
          return c;
        }
        const s = Math.sin(d * RAD), wave = (m, t = 0) => (mod((o * m) / 360 + t, 1) - 0.5) * (360 / m) * s;
        if (d < 58) return Math.hypot(wave(gem), d - 55) < 1.9 ? glow(cream) : deep;
        if (d < 59.5 || (d > 74.4 && d < 76)) return gold;
        if (d < 74.4) {
          // 一圈莲瓣，后面露出另一圈的尖
          const t = (d - 59.5) / 14.9, half = (360 / petals / 2) * s, edge = (x) => half * Math.sqrt(Math.max(0, 1 - t ** 2.6)) - Math.abs(x), a = edge(wave(petals)), b = edge(wave(petals, 0.5));
          if (a > 0) return a < 1.5 ? cream : a < 3.4 ? mix(rows[1], WHITE, 0.25) : t < 0.42 && Math.abs(wave(petals)) < 2.4 ? rows[2] : rows[1];
          return b > 0 ? (b < 1.5 ? cream : shade(rows[2], 0.8)) : deep;
        }
        // 垂下来的帷幔：一片一片尖角，尖上挂一颗珠子
        const t = (d - 76) / 14, half = (360 / drapes / 2) * s, near = (x, long) => half * 1.02 * (1 - t / long) - Math.abs(x), a = near(wave(drapes), 0.8), b = near(wave(drapes, 0.5), 0.98), bead = Math.hypot(wave(drapes), d - 88);
        if (bead < 1.8) return glow(cream);
        if (a > 0) return a < 1.5 ? gold : t < 0.16 ? cream : rows[1];
        return b > 0 ? (b < 1.4 ? cream : rows[2]) : deep;
      };
    };
    return sheet && [easel(sheet, draw, { rot: lean, along: true, dim: 0.9 })];
  } },
  { id: 'puzzle', name: '鬼工球', lat: 75, bare: true, make(r, lat) {
    // 一层套一层的牙雕球，层层都能转。洞开十四个（立方体的六个面、八个角），和老的一样；也有开十二个大洞的
    const many = r.int(5, 7), step = r.num(0.8, 0.85), dozen = r.odds(0.35), mesh = dozen ? M.meshes.SOLIDS.icosa() : M.meshes.dual(M.meshes.truncate(M.meshes.SOLIDS.octa())), far = dozen ? r.num(24, 26) : r.num(22, 23.6), sheet = plain(pierced(mesh, far, 3.2), lat), turned = r.odds(0.5);
    const carve = (j) => (pal) => {
      const all = byLight(pal), t = j / (many - 1), run = turned ? [all[0], all[1], all[2]] : [all[2], all[1], all[0]], base = ramp(run, t), hi = mix(base, WHITE, 0.5), lo = shade(base, 0.45);
      return (p) => {
        // 离最近的洞多远：洞口一圈亮边，往外是一格一格的透花
        const near = Math.min(...mesh.points.map((q) => -(q[0] * p.x + q[1] * p.y + q[2] * p.z)));
        const d = Math.acos(Math.min(1, -near)) / RAD - far;
        if (d < 1.6) return j === many - 1 ? glow(hi) : hi;
        return d < 3.1 ? lo : d < 4.8 ? hi : base;
      };
    };
    return sheet && range(many, (j) => ({ ...easel(sheet, carve(j), { along: true, dim: 0.8 }), ratio: step ** j, rot: spin([r.num(-1, 1), r.num(-1, 1), r.num(-1, 1)], j ? r.num(20, 90) : 8) }));
  } },
  { id: 'chimes', name: '编钟', lat: 15, hues: [{ line: [211, 56, 28], tones: [[11, 74, 64], [242, 190, 69], [84, 150, 136]] }, { line: [255, 226, 150], tones: [[255, 170, 40], [255, 236, 190], [196, 92, 20]] }], bare: true, make(r, lat) {
    // 一圈一圈的钟挂在横梁上，里外两圈走得一快一慢。钟口是往上拱的弧，两个角往下尖
    const two = lat >= 30, big = r.pick([10, 12]), small = big * 2, look = r.int(0, 2);
    const tier = (s, n, beam, hi, lo, wide) => {
      const D = 360 / n, half = D / 2;
      for (let i = 0; i < 2 * n; i++) s.face([at(beam[0], i * half), at(beam[0], (i + 1) * half), at(beam[1], (i + 1) * half), at(beam[1], i * half)], { color: 0, line: 'line', euler: [true, false, true, false] });
      const b = wide, t = Math.max(4.4 / Math.cos(hi * RAD), b * 0.78), tall = hi - lo, m = lo + tall * 0.42, w = b + (t - b) * 0.42, stem = beam[0] - hi > 8;
      for (let i = 0; i < n; i++) {
        const P = (x, y) => at(y, i * D + x), foot = b > 8.6 ? [P(b, lo), P(b * 0.5, lo + tall * 0.14), P(0, lo + tall * 0.18), P(-b * 0.5, lo + tall * 0.14), P(-b, lo)] : [P(b, lo), P(0, lo + tall * 0.13), P(-b, lo)], dome = tall < 12 ? 2 : 0, head = stem ? [P(-t, hi), P(-2.4, hi), P(2.4, hi), P(t, hi)] : [P(-t, hi), P(0, hi + dome), P(t, hi)];
        if (stem) { s.face([P(-2.4, hi), P(-2.4, beam[0] - 4.2), P(2.4, beam[0] - 4.2), P(2.4, hi)], { color: 1, line: 'line' }); for (const v of [-2.4, 2.4]) s.line(s.node(P(v, beam[0] - 4.2)), s.node(P(0, beam[0])), { color: 'line' }); } else s.line(s.node(P(0, beam[0])), s.node(P(0, hi + dome)), { color: 'line' });
        if (tall < 18) s.face([...head, ...foot], { color: 1, line: 'line' });
        else { s.face([...head, P(w, m), P(-w, m)], { color: 1, line: 'line' }); s.face([P(-w, m), P(w, m), ...foot], { color: 1, line: 'line' }); }
      }
      return { n, beam, hi, lo, D, b };
    };
    const ring = (list) => { const s = new Sheet(), rows = list.map((t) => tier(s, ...t)); return { sheet: plain(s, lat), rows }; };
    const L = two ? [ring([[small, [25.4, 29.9], 19, 10.3, big > 10 ? 5.2 : 6.6], [big, [2.2, 6.8], -6.6, -29.4, 9.6]]), ring([[big - 2, [19, 25], 9.6, -24, 12.5]])] : [ring([[big + 2, [10, 14.8], 5.6, -14.8, 9]]), ring([[big, [9.6, 14.8], 5.4, -14.8, 11]])];
    const skin = (rows) => (pal) => {
      const [dark, mid, pale] = byLight(pal), bronze = [mid, mix(mid, dark, 0.4), mix(mid, pale, 0.35)][look], gold = mix(pale, WHITE, 0.2), wood = shade(dark, 0.42);
      return (p) => {
        for (const t of rows) {
          if (p.lat > t.beam[0] - 0.4 && p.lat < t.beam[1] + 0.4) { const x = mod(p.lon, 7.5) - 3.75; return Math.abs(x) + Math.abs(p.lat - (t.beam[0] + t.beam[1]) / 2) * 1.6 < 2.6 ? glow(gold) : wood; }
          if (p.lat > t.beam[0] || p.lat < t.lo - 1) continue;
          const x = (mod(p.lon + t.D / 2, t.D) - t.D / 2) * Math.cos(p.lat * RAD), y = (p.lat - t.lo) / (t.hi - t.lo), tall = t.hi - t.lo, round = Math.sqrt(Math.max(0, 1 - ((x + 1) / t.b / 1.1) ** 2)), body = y > 1 ? gold : shade(bronze, 0.45 + 0.75 * round);
          if (tall < 14) return y > 0.78 || (y > 0.2 && y < 0.38) ? mix(gold, body, 0.25) : body;
          // 上半截三排乳钉分在两边，中间一条错金的铭文，下半截敲钟的地方一朵花
          if (y > 0.46 && y < 0.96) return Math.abs(x) < 1.5 ? (p.row % 2 ? glow(gold) : shade(bronze, 0.5)) : Math.abs(x) < 2.3 ? shade(bronze, 0.55) : p.row % 3 === 0 && mod(Math.floor((Math.abs(x) - 2.3) / 1.5), 2) === 0 ? glow(gold) : body;
          if (y > 0.4 && y < 0.46) return shade(bronze, 0.5);
          const q = Math.hypot(x, (p.lat - t.lo - tall * 0.3) * 1.1);
          return q < 1.4 ? glow(gold) : q > 2.7 && q < 4.2 ? gold : body;
        }
        return bronze;
      };
    };
    const o = r.num(0, 6.3), tilt = spin([Math.cos(o), 0, Math.sin(o)], r.num(2, 9));
    return L.every((l) => l.sheet) ? L.map(({ sheet, rows }, i) => ({ ...easel(sheet, skin(rows), { dim: 0.8 }), ratio: i ? 0.74 : 1, rot: two ? tilt : spin([Math.cos(o + i * 2), 0, Math.sin(o + i * 2)], i ? 34 : 8) })) : null;
  } },
  { id: 'sunbird', name: '太阳神鸟', lat: 75, hues: [{ line: [239, 229, 210], tones: [[172, 31, 24], [247, 193, 20], [31, 154, 148]] }, { line: [211, 56, 28], tones: [[11, 74, 64], [242, 190, 69], [84, 150, 136]] }], tight: 1.3, make(r, lat) {
    // 金沙的金箔：里面一轮十二道芒的太阳，外面四只鸟首尾相接绕着飞。里外两层轴都对着人，一个顺着转、一个倒着转；鸟头朝着转的方向，太阳的芒往后甩
    const ball = globe(lat), lean = chain(lift(at(0, FRONT)), spin([0, 1, 0], r.num(-7, 7) + r.num(-16, 16))), teeth = 12, curl = r.num(1.2, 2.1), s = new Sheet(), k = r.int(0, 1), hoops = r.pick([[70, 75], [71]]);
    for (const v of [1, -1]) for (let i = 0; i < 4; i++) {
      const P = ([o, d]) => at(v * (90 - d), i * 90 + o), face = (pts, color = 0) => s.face(pts.map(P), { color, line: 'line' });
      face([[33, 46], [41, 41], [51, 41.5], [57, 45], [55, 50], [45, 53], [35, 51.5]]); // 身子
      face([[57, 45], [66, 42], [68, 46.5], [55, 50]]); face([[66, 42], [73, 39.5], [79, 42.5], [76, 46.5], [68, 46.5]]); // 脖子、头
      face([[79, 42.5], [87, 46.5], [76, 46.5]]); // 嘴
      face([[45, 53], [35, 51.5], [22, 60], [31, 62.5]]); face([[41, 41], [33, 46], [21, 36.5], [28, 33]]); // 翅膀
      for (const [a, b, c] of [[[33, 46], [20, 45], [9, 41.5]], [[35, 51.5], [22, 51.5], [10, 53]]]) { s.line(s.node(P(a)), s.node(P(b)), { color: 'line' }); s.line(s.node(P(b)), s.node(P(c)), { color: 'line' }); }
    }
    for (const v of [1, -1]) for (const d of hoops) range(24, (i) => s.line(s.node(at(v * (90 - d), i * 15)), s.node(at(v * (90 - d), i * 15 + 15)), { euler: true, color: 'line' }));
    const birds = plain(s, lat), gold = (pal) => (truly(pal, byLight(pal)[2]) ? [255, 206, 92] : mix(byLight(pal)[2], WHITE, 0.25));
    const draw = (pal) => {
      const [dark, mid, pale] = byLight(pal), night = k ? shade(dark, 0.34) : shade(mix(dark, mid, 0.25), 0.45), sun = mix(gold(pal), WHITE, 0.2), hot = pal.real ? mix(gold(pal), [255, 120, 30], 0.6) : mix(mid, pale, 0.55);
      return (p) => {
        const d = 90 - Math.abs(p.lat), o = p.lon;
        if (d < 14) return glow(mix(WHITE, sun, d / 14));
        const t = (d - 14) / 20, u = mod((o * teeth) / 360 + curl * 0.42 * t * t, 1), w = 0.86 * (1 - t) ** 0.75;
        if (t < 1 && u < w && w * 30 * Math.sin(d * RAD) > 3.2) return glow(mix(sun, hot, t));
        const far = Math.abs(d - 82);
        return far < 1 ? hot : far > 3.4 && far < 5.4 && mod(o, 9) < 5 ? hot : mix(night, shade(night, 0.55), Math.min(1, d / 70));
      };
    };
    return ball && birds && [easel(ball, draw, { ratio: 0.84, rot: lean, along: true, dim: 0.8 }), { ratio: 1, sheet: birds, rot: chain(lean, [1, 0, 0, 0]), cells: (pal) => paint(() => glow(gold(pal))), colors: (pal) => () => [...gold(pal).map(Math.round), 255] }];
  } },
  { id: 'censer', name: '银香囊', lat: 75, hues: [{ line: [190, 215, 255], tones: [[28, 78, 190], [225, 238, 255], [84, 140, 235]] }, { line: [229, 183, 81], tones: [[111, 208, 203], [197, 61, 67], [25, 55, 142]] }], bare: true, tight: 1.3, make(r, lat) {
    // 唐朝的银香囊：镂空的银球掀开盖，里面两道环套着一只金碗，怎么滚碗口都朝上。碗里的火就是恒星
    const n = r.pick([7, 8, 9]), half = plain(locket(n), lat), open = r.num(50, 64), turned = r.num(-22, 22), side = r.num(20, 70), ring = plain(M.belt({ style: 'solid', n: 36, half: 4.6, rows: 1 }), lat), bowl = new Sheet();
    for (const [a, b] of [[4, -20], [-20, -45], [-45, -69]]) range(12, (i) => bowl.face([at(a, i * 30), at(a, i * 30 + 30), at(b, i * 30 + 30), at(b, i * 30)], { color: 0, line: 'line', euler: [true, false, true, false] }));
    bowl.ring(range(12, (i) => bowl.node(at(-69, i * 30))), { euler: true, color: 0, line: 'line' });
    const cup = plain(bowl, lat);
    const silver = (pal) => {
      const [dark, mid, pale] = byLight(pal), base = pal.real ? mix(pale, [222, 228, 238], 0.9) : mix(pale, WHITE, 0.25), gold = mix(mid, [255, 196, 84], pal.real ? 0.9 : 0.3), lo = mix(shade(base, 0.5), dark, 0.3);
      return (p) => {
        const D = 360 / n, x = (mod(p.lon + D / 2, D) - D / 2) * Math.cos(p.lat * RAD), y = p.lat - 27, d = Math.hypot(x, y);
        if (p.lat < 6.5) return mod(p.col, 6) < 3 ? gold : lo;
        if (p.lat > 50) return p.lat < 61 ? (p.lat < 52 || p.lat > 59.5 ? glow(mix(gold, WHITE, 0.3)) : mod(p.lon * n / 180, 1) < 0.5 ? gold : lo) : glow(mix(gold, WHITE, 0.35));
        if (d < 6) return glow(mix(gold, WHITE, 0.35));
        // 洞口一圈金边，银地上錾满鱼子一样的小点
        return d < 16.5 ? gold : d < 18 ? lo : p.row % 2 && mod(p.col + (p.row % 4 > 1 ? 2 : 0), 4) === 0 ? shade(base, 0.72) : base;
      };
    };
    const brass = (k) => (pal) => (tone) => { const [, mid, pale] = byLight(pal), c = mix(k ? mid : pale, [255, 196, 84], pal.real ? 0.85 : 0.3); return [...(tone === 'line' ? mix(c, WHITE, 0.4) : c).map(Math.round), 255]; }, fire = (pal) => (p) => { const c = mix(byLight(pal)[1], [255, 170, 60], 0.6); return p.lat > 1 ? glow(mix(c, WHITE, 0.4)) : mix(c, shade(c, 0.4), -p.lat / 80); };
    return half && ring && cup && [
      { ...easel(cup, fire), ratio: 0.46, rot: spin([Math.cos((FRONT + 90) * RAD), 0, Math.sin((FRONT + 90) * RAD)], -8) },
      { ratio: 0.62, sheet: ring, rot: lift(at(8, FRONT + side)), colors: brass(1) }, { ratio: 0.77, sheet: ring, rot: lift(at(-6, FRONT + side + 90)), colors: brass(0) },
      { ...easel(half, silver, { along: true }), ratio: 0.92, rot: lift(at(-84, FRONT + 180 + turned)) }, { ...easel(half, silver, { along: true }), ratio: 1, rot: lift(at(90 - open, FRONT + 180 + turned)) },
    ];
  } },
  { id: 'liondance', name: '醒狮', lat: 60, make(r, lat) {
    // 整颗球是一只南狮的头，正脸朝着人，背面是一层一层的狮被
    const n = noise(r), sheet = globe(lat), face = local(r.num(-6, -1), FRONT + r.num(-12, 12)), look = r.int(0, 2), gaze = r.num(-3, 3), roar = r.num(0.55, 0.85), brow = r.num(-4, 5), k = r.pick([9, 12]), BALLS = [[11, 53, 4.6], [27, 50, 4.2], [47, -9, 5], [57, 22, 4.4]];
    const both = (list) => list.flatMap((q) => [q, { ...q, p: q.p.map(([x, y]) => [-x, y]) }]), low = (y) => -21 - (y + 21) * -roar;
    // 毛边单独一份：看的时候抖一抖，边上就是一撮一撮的
    const fur = sketch([...both([{ p: [[5, 23 - brow], [15, 32], [29, 35 + brow], [42, 29 + brow]], wide: 9, tone: 0 }, { p: [[0, -13], [9, -20], [23, -19], [38, -11], [50, 5]], wide: 9, tone: 0 }]), { p: [[-36, low(-36)], [-22, low(-49)], [0, low(-54)], [22, low(-49)], [36, low(-36)]], wide: 11, tone: 0 }]);
    const paintwork = sketch([
      ...both([
        { p: [[7, 44], [18, 47], [31, 45], [44, 38], [52, 28]], wide: 3, tone: 2 }, { p: [[6, 52], [20, 56], [36, 53], [50, 44]], wide: 3, tone: 3 },
        { p: [[40, -14], [48, -20], [57, -14], [55, -5], [47, -6]], wide: 3, tone: 2 }, { p: [[46, 18], [56, 22], [58, 12], [51, 9]], wide: 3, tone: 3 },
        { p: [[44, 38], [50, 56], [63, 62], [69, 46], [59, 29]], tone: 0 }, { p: [[49, 40], [54, 52], [61, 55], [64, 45], [57, 35]], tone: 4 },
      ]),
      { p: [[-34, -16], [-30, low(-38)], [-16, low(-49)], [0, low(-52)], [16, low(-49)], [30, low(-38)], [34, -16], [0, -21]], tone: 1 },
      { p: [[-15, low(-38)], [0, low(-35)], [15, low(-38)], [12, low(-48)], [0, low(-51)], [-12, low(-48)]], tone: 4 },
      ...[-24, -15, 15, 24].map((x) => ({ p: [[x - 3.4, -18], [x + 3.4, -18], [x + 2, -26.5 + Math.abs(x) * 0.1], [x - 2, -26.5 + Math.abs(x) * 0.1]], tone: 0 })),
    ]);
    const beard = sketch(range(9, (i) => ({ p: [[(i - 4) * 7, low(-50)], [(i - 4) * 8, low(-50) - 9], [(i - 4) * 8.6, low(-50) - 21 + Math.abs(i - 4) * 3]], wide: 5.4, tone: i % 2 })));
    const nose = sketch([{ p: [[0, 3], [7, 1], [13, -5], [10, -12], [0, -14], [-10, -12], [-13, -5], [-7, 1]], tone: 1 }, { p: [[0, 1], [6, -1], [10.6, -5.6], [8, -10], [0, -11.6], [-8, -10], [-10.6, -5.6], [-6, -1]], tone: 4 }, ...both([{ p: [[4, -7.4], [6.6, -8]], wide: 2.6, tone: 1 }])]);
    const draw = (pal) => {
      const [dark, mid, pale] = byLight(pal), [main, trim, hot] = [[mid, pale, dark], [dark, mid, pale], [pale, mid, dark]][look], white = [255, 250, 240], night = shade(dark, 0.22), ball = mix(look ? trim : hot, [255, 70, 50], 0.55), ink = [white, night, trim, hot, mix([232, 48, 40], hot, 0.25)];
      return (p) => {
        const [x, y] = face(p).map((v) => v / 0.84), d = Math.hypot(x, y), ax = Math.abs(x), wool = 2.6 * n(p.x * 19, p.y * 19, p.z * 19, 2);
        if (d > 75 + 2 * wool) {
          // 狮被：一层布、一层毛，布上一排鱼鳞
          const t = (d - 75) / 15, row = Math.floor(t), o = Math.atan2(y, x) / RAD, v = (t - row) * 15, size = 360 / (k * 2), u = mod(o + (row % 2) * size / 2, size) / size - 0.5;
          if (v < 4.6 + wool) return shade(white, 0.92 + 0.1 * wool);
          const e = Math.hypot(u * 2, (v - 4) / 10); return e < 0.38 ? glow(trim) : e < 0.62 ? hot : e < 0.94 ? main : shade(main, 0.45);
        }
        if (d > 67 + 2 * wool && !(ax > 42 && y > 28 && d < 78)) return shade(white, 0.94 + 0.1 * wool);
        // 额头上的镜子、眼睛
        const mirror = Math.hypot(x, y - 41), eye = Math.hypot(ax - 22, y - 11);
        if (mirror < 8.4) return mirror < 5.4 ? glow([255, 250, 224]) : mirror < 6.6 ? night : trim;
        const px = x - Math.sign(x) * 20.5 - gaze, py = y - 10, pupil = Math.hypot(px, py);
        if (eye < 15.5) { const q = Math.hypot(px + 2.4, py - 2.6); return eye > 14 ? night : eye > 11.6 || y > 15.5 - Math.abs(px) * 0.12 ? (Math.floor((ax + 60) / 3) % 2 && eye <= 11.6 ? trim : hot) : eye > 10.2 ? night : q < 1.9 ? glow(WHITE) : pupil < 5.6 ? [10, 10, 16] : glow([255, 246, 214]); }
        // 绒球：眉头、腮边、下巴，一颗一颗亮着
        for (const [bx, by, big] of BALLS) { const q = Math.hypot(ax - bx, y - by); if (q < big + wool * 0.4) return q < big - 1.6 && q > big - 3 ? hot : glow(mix(ball, WHITE, q < 1.6 ? 0.5 : 0)); }
        let c = paintwork(x, y, main, ink);
        if (y > 46 && ax < 7.5 - (y - 46) * 0.2) c = Math.floor((y - 46) / 3) % 2 ? trim : night; // 角
        if (y > 6 && y < 30 && ax < 3) c = Math.floor(y / 3) % 2 ? trim : hot;
        c = beard(x + wool, y, c, [shade(white, 0.9), mix(white, main, 0.35)]);
        c = fur(x + wool, y + wool, c, [shade(white, 0.94 + 0.08 * wool)]);
        return nose(x, y, c, ink);
      };
    };
    return sheet && [easel(sheet, draw, { along: true, dim: 0.9, proto: { shell: 3 } })];
  } },
  { id: 'fish', name: '白眼鱼', lat: 45, hues: [{ line: [235, 235, 235], tones: [[40, 44, 52], [240, 240, 240], [130, 136, 148]] }, { line: [120, 104, 84], tones: [[52, 44, 38], [150, 128, 98], [240, 226, 196]] }], make(r, lat) {
    // 八大山人的鱼：一张白纸，一条鱼，翻着白眼。空着的地方就是水
    const n = noise(r), sheet = globe(lat), long = r.num(38, 44), fat = r.num(0.86, 1.12), tilt = r.num(-0.22, 0.28), second = r.num(0.5, 0.62);
    const main = { to: local(r.num(-4, 4), FRONT + r.num(-6, 6)), k: long, tilt }, small = { to: local(r.num(-16, 14), FRONT + 180 + r.num(-30, 30)), k: long * second, tilt: r.num(-0.3, 0.3) }, seal = { lat: r.num(-38, -32), lon: FRONT - r.num(24, 32) };
    // 身子：头在 x = 1，尾巴根在 -0.75
    const top = (x) => fat * 0.44 * Math.max(0, 1 - ((x - 0.22) / (x > 0.22 ? 0.8 : 1.12)) ** 2) ** 0.62, low = (x) => fat * 0.36 * Math.max(0, 1 - ((x - 0.2) / (x > 0.2 ? 0.82 : 1.1)) ** 2) ** 0.75;
    const one = (f, p, paper, ink) => {
      const q = f.to(p); if (!q || Math.hypot(...q) > f.k * 1.6) return paper;
      const c = Math.cos(f.tilt), s = Math.sin(f.tilt), x = (q[0] * c + q[1] * s) / f.k, y = (q[1] * c - q[0] * s) / f.k, w = n(p.x * 5, p.y * 5, p.z * 5, 3), dry = n(x * 5, y * 26, 3, 2), px = 1.5 / f.k;
      const ex = Math.hypot(x - 0.66, (y - 0.14) * 1.05), pupil = Math.hypot(x - 0.65, y - 0.225);
      if (ex < 0.17) return ex > 0.17 - px * 1.05 ? ink : pupil < 0.062 ? ink : mix(paper, WHITE, 0.8);
      const inside = x > -0.88 && x < 1.02 && y < top(x) && y > -low(x);
      if (inside) {
        const mouth = Math.abs(y + 0.05 + (1 - x) * 0.5) < px * 0.7 && x > 0.82, gill = Math.abs(Math.hypot(x - 0.62, y - 0.02) - 0.36) < px * 0.7 && x < 0.5, back = (y + low(x)) / (top(x) + low(x));
        const edge = Math.min(top(x) - y, y + low(x)) < px * 0.9;
        return mouth || gill ? ink : mix(paper, ink, Math.max(edge ? 0.75 : 0, Math.min(1, (back - 0.38) * 1.7 + 0.45 * w + (x < 0.4 ? 0.3 * dry : 0))));
      }
      // 背鳍、肚子下的鳍、尾巴：几笔干笔
      const fin = (y > 0 && x > -0.5 && x < 0.34 && y < top(x) + 0.16 * Math.sin(((x + 0.5) / 0.84) * Math.PI) ** 0.6 * (1.15 - x)) || (x > -0.02 && x < 0.3 && y < 0 && y > -low(x) - 0.17 * (0.3 - x) * 3) || (x > -0.62 && x < -0.38 && y < 0 && y > -low(x) - 0.12), t = (-0.72 - x) / 0.5, tail = t > 0 && t < 1.05 && Math.abs(y - 0.03) < 0.09 + 0.36 * t && Math.abs(y - 0.03) > (t - 0.55) * 0.5;
      return tail || fin ? mix(paper, ink, Math.max(0.12, Math.min(0.95, 0.62 + 1.2 * n(tail ? (y - 0.03) / (0.2 + t) * 9 : x * 16 + y * 5, 1, 5, 2)))) : paper;
    };
    const draw = (pal) => {
      const [dark, , pale] = byLight(pal), base = chosen(pal, pale) ? pale : mix(pale, [250, 246, 236], 0.72), ink = chosen(pal, dark) ? dark : shade(dark, 0.3), red = [206, 44, 34];
      return (p) => {
        const paper = shade(base, 1 + 0.035 * n(p.x * 9, p.y * 9, p.z * 9, 2)), x = off(p.lon, seal.lon) * Math.cos(p.lat * RAD), y = p.lat - seal.lat;
        // 一方朱印，里面是几道白文，不是字
        if (Math.abs(x) < 5.4 && Math.abs(y) < 5.4) return (Math.abs(x) < 3.8 && Math.abs(y) < 3.8 && (Math.floor((y + 9) / 1.5) % 2 === 0 || Math.abs(x) < 0.8)) ? mix(paper, red, 0.15) : red;
        return one(small, p, one(main, p, paper, ink), ink);
      };
    };
    return sheet && [easel(sheet, draw, { along: true, dim: 0.9 })];
  } },
  { id: 'turret', name: '角楼', lat: 60, hues: [{ line: [255, 220, 200], tones: [[255, 110, 80], [255, 190, 110], [120, 70, 190]] }, { line: [187, 85, 32], tones: [[63, 158, 126], [226, 193, 124], [28, 74, 140]] }, { line: [200, 210, 255], tones: [[44, 60, 130], [255, 206, 110], [110, 130, 220]] }], make(r, lat) {
    // 紫禁城四个角上各一座角楼，三重檐，倒映在护城河里。雪天、傍晚、月夜三种天气
    const n = noise(r), sheet = globe(lat), base = -21, sky = r.pick(['snow', 'dusk', 'night']), sun = local(r.num(22, 38), FRONT + r.pick([-1, 1]) * r.num(30, 38), 40), big = r.num(7, 10);
    const draw = (pal) => {
      const [dark, mid, pale] = byLight(pal), snow = sky === 'snow', white = [246, 248, 252], tile = [244, 178, 40], red = [186, 38, 30], beam = [36, 116, 118], lamp = [255, 214, 120], brick = mix([112, 112, 120], dark, 0.35);
      const air = { snow: [mix(pale, white, 0.6), mix(mid, pale, 0.55), mix(mid, dark, 0.45), shade(dark, 0.8)], dusk: [mix(pale, [255, 214, 150], 0.4), mid, mix(mid, dark, 0.65), shade(dark, 0.6)], night: [mix(dark, mid, 0.7), shade(mix(dark, mid, 0.25), 0.75), shade(dark, 0.4), shade(dark, 0.22)] }[sky];
      const roof = (x, y, y0, y1, w0, w1) => { // 一重檐：下宽上窄，四角翘起来
        const lift = Math.max(0, x - w0 + 9) ** 2 * 0.026, a = y0 + lift, t = (y - a) / (y1 - y0), half = w0 + 0.6 - (w0 - w1) * Math.max(0, (y - y0 - lift * 1.2) / (y1 - y0)) ** 0.62;
        if (y < a || y > y1 || x > half) return null;
        return y < a + 1.5 + lift * 0.5 ? beam : snow && y > a + 3 ? white : x > half - 1.6 ? mix(tile, white, 0.4) : Math.floor(x / 1.5) % 2 ? tile : shade(tile, 0.74);
      };
      const hall = (x, y, y0, y1, w) => (y < y0 || y >= y1 || x > w ? null : y > y1 - 1.8 ? beam : x > w - 1.6 || Math.abs(mod(x, 6) - 3) < 0.8 ? red : y > y0 + 1.6 ? glow(lamp) : shade(red, 0.7));
      const tower = (x, y) => {
        if (y > 53 && y < 61 && x < [2.6, 1.6, 2.4, 1.6, 0.8][Math.floor((y - 53) / 1.7)]) return glow([255, 210, 90]);
        // 最上面是十字脊，正中露出一面三角的山花
        const peak = y - 43.5; if (peak > 0 && x < 8 - peak * 0.86) return x > 6 - peak * 0.86 ? (snow ? white : tile) : x < 1 || peak < 1.5 ? [255, 210, 90] : red;
        return roof(x, y, 40, 53.5, 19, 7) ?? hall(x, y, 36, 41, 11) ?? roof(x, y, 29, 37, 25, 13) ?? hall(x, y, 25, 30, 16) ?? roof(x, y, 18.5, 26, 32, 18) ?? hall(x, y, 11.5, 19.5, 23) ?? (y >= 9 && y < 11.5 && x < 27 ? [236, 230, 218] : null);
      };
      const scene = (p, lat) => {
        const x = Math.abs(off(p.lon, FRONT + Math.round(off(p.lon, FRONT) / 90) * 90)) * Math.cos(lat * RAD) ** 0.6, y = lat - base, t = tower(x, y);
        if (t) return t;
        if (y < 11) return y > 9 ? (snow ? white : Math.floor(p.lon / 3) % 2 ? brick : null) ?? scene2(p, lat) : y > 7.8 ? shade(brick, 1.25) : (Math.floor(y / 1.5) % 2 ? Math.floor(p.lon / 4.5) : Math.floor(p.lon / 4.5 + 0.5)) % 3 ? brick : shade(brick, 0.82);
        return scene2(p, lat);
      };
      const scene2 = (p, lat) => {
        const v = at(lat, p.lon), q = sun({ x: v[0], y: v[1], z: v[2] }), d = q ? Math.hypot(...q) : 99, c = ramp(air, (lat - base) / 82), e = n(v[0] * 2.4, v[1] * 9, v[2] * 2.4, 2);
        if (snow) return n(v[0] * 34, v[1] * 34, v[2] * 34) > 0.6 ? glow(white) : mix(c, white, Math.max(0, e) * 0.5);
        if (d < big) return glow(sky === 'dusk' ? [255, 150, 70] : [255, 246, 214]);
        return sky === 'night' && n(v[0] * 40, v[1] * 40, v[2] * 40) > 0.64 ? glow([255, 250, 230]) : mix(mix(c, pale, d < big * 3 ? 0.45 * (1 - d / big / 3) ** 2 : 0), pale, Math.max(0, e - 0.1) * (sky === 'dusk' ? 0.8 : 0.25));
      };
      return (p) => {
        if (p.lat > base) return scene(p, p.lat);
        // 护城河：倒影一行一行错开，越往下越暗
        const deep = base - p.lat, y = Math.floor(deep / 1.5), slip = Math.round(1.7 * n(y * 0.8, p.lon / 16, 4)) * 1.5; if (deep < 1.5) return shade(brick, 0.5);
        const c = scene({ lon: mod(p.lon + slip, 360) }, Math.min(88, base + deep * 1.08));
        return mix(shade(c, y % 3 === 2 ? 0.5 : 0.72), shade(mix(dark, beam, 0.3), 0.35), 0.18 + deep / 130);
      };
    };
    return sheet && [easel(sheet, draw, { along: true, dim: 0.85, proto: { shell: 3 } })];
  } },
  { id: 'deer', name: '九色鹿', lat: 60, hues: [{ line: [229, 183, 81], tones: [[111, 208, 203], [197, 61, 67], [25, 55, 142]] }, { line: [200, 210, 255], tones: [[44, 60, 130], [255, 206, 110], [110, 130, 220]] }], make(r, lat) {
    // 莫高窟 257 窟的鹿王：土红的地，白身子，九种颜色的斑，脚下一排排小山
    const n = noise(r), sheet = globe(lat), size = r.num(0.72, 0.8), turn = r.num(-0.06, 0.08), rise = r.pick([0, 1]);
    const legs = [[[-20, 0], [-23, -12], [-18.5, -21], [-22, -35]], [[-16, -2], [-13, -14], [-8, -22], [-11, -35]], [[15, -2], [17, -14], [20, -22], [18, -35]], rise ? [[18, 0], [28, -6], [31, -14], [25, -20]] : [[19, 0], [24, -12], [30, -21], [33, -34]]];
    const horn = [[[26, 33], [19, 42], [18, 53], [25, 63]], [[19, 43], [9, 47], [5, 55]], [[18, 54], [11, 60], [11, 66]], [[30, 33], [38, 40], [49, 43], [57, 51]], [[37, 40], [37, 50], [42, 57]], [[49, 43], [49, 52]]];
    const parts = [[[-25, 6], [-16, 9.5], [0, 7], [12, 9], [19, 13], [21, 4], [16, -5], [4, -8], [-10, -6], [-20, -7], [-27, -1]], [[9, 7], [15, 14], [19, 24], [23, 31], [30, 29], [28, 20], [25, 10], [20, -1]], [[21, 29], [26, 35], [33, 33], [42, 27], [42, 23.4], [36, 22.4], [29, 23.6], [23, 25]], [[24, 33], [15, 38], [14, 34], [21, 29]], [[-24, 5], [-32, 9], [-31, 1], [-25, -1]]];
    const spots = [[-20, 2], [-12, 5], [-13, -2.4], [-4, 2], [4, 4.4], [5, -3.6], [13, 3], [18, 11], [23.6, 20]];
    const body = [...legs.map((p) => ({ p, wide: 7, tone: 1 })), ...horn.map((p) => ({ p, wide: 4.4, tone: 1 })), ...parts.map((p) => ({ p: [...p, p[0], p[1]], wide: 3.2, tone: 1 })), { p: [[22, 12], [8, 20], [-8, 17], [-22, 25], [-38, 20], [-52, 29]], wide: 5.4, tone: 2 }, { p: [[21, 9], [4, 13], [-14, 20], [-30, 14], [-46, 18]], wide: 3.4, tone: 3 }, ...horn.map((p) => ({ p, wide: 2.8, tone: 4 })), ...legs.map((p) => ({ p, wide: 4.4, tone: 0 })), ...legs.map((p) => ({ p: p.slice(-1).flatMap(([x, y]) => [[x, y + 2.4], [x, y]]), wide: 4.6, tone: 1 })), ...parts.map((p) => ({ p, tone: 0 })), ...spots.map(([x, y], i) => ({ p: [[x - 2.7, y], [x, y + 2.7], [x + 2.7, y], [x, y - 2.7]], tone: 5 + i })), { p: [[21, 13], [24, 9.4], [27, 11]], wide: 2.6, tone: 2 }, { p: [[31, 29.4], [33, 29.6]], wide: 2.4, tone: 1 }];
    const herd = [0, 128, 236].map((o, i) => ({ to: local(-33 + 35 * size, FRONT + o + (i ? r.num(-8, 8) : 0), 62), draw: pose(body, size * (i ? 0.86 : 1), turn) }));
    const seeds = M.meshes.sunflower(74).map((v) => ({ to: local(latOf(v) + r.num(-3, 3), lonOf(v) + r.num(-4, 4), 5), kind: r.int(0, 2), big: r.num(2.4, 3.6) })), wide = r.pick([20, 24, 30]);
    const draw = (pal) => {
      const [dark, mid, pale] = byLight(pal), WARM = [178, 74, 48], own = pal.tones[0], ground = chosen(pal, own) ? own : pal.real ? [172, 70, 46] : light(own) > 170 ? mix(shade(mid, 0.8), WARM, 0.4) : mix(own, WARM, 0.25), deep = shade(dark, 0.4), white = [253, 247, 234], set = [dark, mid, pale];
      const ink = [white, deep, mix(mid, pale, 0.4), mix(pale, WHITE, 0.2), [250, 206, 96], ...[[230, 60, 48], [244, 146, 40], [250, 206, 60], [104, 178, 74], [36, 158, 142], [44, 110, 200], [92, 70, 176], [190, 70, 150], [120, 70, 44]].map((c, i) => glow(mix(c, set[i % 3], 0.18)))];
      return (p) => {
        let c = mix(ground, shade(ground, 0.62), 0.5 + 0.9 * n(p.x * 3, p.y * 3, p.z * 3, 3) - p.lat / 260);
        for (const f of seeds) { const q = f.to(p); if (!q) continue; const o = Math.atan2(q[1], q[0]), d = Math.hypot(...q); if (d < f.big * (0.72 + 0.28 * Math.cos(o * 4))) c = d < 1 ? glow(ink[4]) : f.kind ? mix(set[f.kind], white, 0.25) : white; }
        // 小山：后一排露个头，前一排盖住，每座从亮边往里晕染
        for (const [j, foot] of [[0, -30], [1, -39], [2, -49], [3, -61], [4, -75]]) {
          const u = p.lon / wide + (j % 2) / 2, k = Math.floor(u), x = Math.abs(u - k - 0.5) * 2, top = foot + 7.5 * (1 - x * x) + 2 * n(k * 3.1, j, 1), d = top - p.lat;
          if (d > 0) c = d < 1.6 ? white : mix(set[mod(k + j * 2, 3)], deep, Math.min(0.75, (d - 1.6) / 15));
        }
        for (const h of herd) { const q = h.to(p); if (q) c = h.draw(q[0], q[1], c, ink); }
        return c;
      };
    };
    return sheet && [easel(sheet, draw, { along: true, dim: 0.88 })];
  } },
];
