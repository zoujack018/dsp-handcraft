// 灯光、动态、错觉
import { RAD, add, at, chain, latOf, lift, lonOf, mul, slerp, spin, turn, unit } from '../vec.js';
import * as M from '../motifs.js';
import { baseOf, byLight, chosen, light } from '../colors.js';
import { Sheet } from '../sheet.js';
import { plain, range } from '../kit.js';
import { cells, cover, glow, local, mix, noise, ramp, shade } from '../paint.js';
import { easel, globe } from './canvas.js';
import { FRONT } from './bands.js';
const WHITE = [255, 255, 255], mod = (a, n) => ((a % n) + n) % n, gapOf = (a, b) => mod(a - b + 180, 360) - 180, clamp = (v) => Math.max(0, Math.min(1, v));
/** 发光的颜色：太暗的提到最亮，色相不变；玩家挑的原样 */
const neon = (p, c) => (chosen(p, c) ? c : c.map((v) => (v * 255) / Math.max(1, ...c)));

/** 有窗的外壳：一圈 n 格，每格中间开 hole 度宽的口子，lats 是一排排窗的 [下沿, 上沿]，上下和两头都封住。窗和窗之间是柱子 */
function screen({ n, hole, lats, cap = 75 }) {
  const s = new Sheet(), D = 360 / n, W = D - hole, line = 'line', L = (i) => i * D - W / 2, flat = [true, false, true, false];
  for (let i = 0; i < n; i++) lats.forEach(([a, b], k) => {
    const parts = Math.ceil((b - a) / 34), y = (j) => a + ((b - a) * j) / parts;
    for (let j = 0; j < parts; j++) s.face([at(y(j), L(i)), at(y(j), L(i) + W), at(y(j + 1), L(i) + W), at(y(j + 1), L(i))], { color: 0, line, euler: flat });
    const up = lats[k + 1]; if (up) s.face([at(b, L(i)), at(b, L(i) + W), at(b, L(i + 1)), at(up[0], L(i + 1)), at(up[0], L(i) + W), at(up[0], L(i))], { color: 1, line, euler: [true, true, false, true, true, false] });
  });
  const top = lats.at(-1)[1], pair = n % 2 ? 1 : 2, m = n / pair;
  if (cap > top) for (const v of [1, -1]) {
    const P = (l, o) => at(v * l, o);
    for (let i = 0; i < m; i++) { const o = L(i * pair), low = range(pair, (j) => [P(top, o + j * D), P(top, o + j * D + W)]).flat(); s.face([...low, P(top, o + pair * D), P(cap, o + pair * D), P(cap, o)], { color: 1, line, euler: true }); }
    s.ring(range(m, (i) => s.node(P(cap, L(i * pair)))), { color: 1, line, euler: true });
  } else for (const v of [1, -1]) for (let i = 0; i < n; i++) s.line(s.node(at(v * top, L(i) + W)), s.node(at(v * top, L(i + 1))), { euler: true, color: line });
  return s;
}
/** 垫在窗后面的一层：横线放在给的这几个纬度，好藏在外层的横梁后面 */
function backdrop(lats, lat) {
  const s = M.bricks({ n: 12, lats, shift: 0, wide: 1, tall: 1 });
  for (const k of [lats[0], lats.at(-1)]) s.ring(range(12, (i) => s.node(at(k, (i - 0.5) * 30))), { color: 0, line: 'line', euler: true });
  return plain(s, lat);
}
/** 过这些点的光滑线，两点之间分 5 段；两个点的就是直的 */
const smooth = (p) => (p.length < 3 ? p : p.slice(1).flatMap((c, i) => { const b = p[i], a = p[Math.max(0, i - 1)], d = p[Math.min(p.length - 1, i + 2)], shut = p[0][0] === p.at(-1)[0] && p[0][1] === p.at(-1)[1], A = shut && !i ? p.at(-2) : a, D = shut && i === p.length - 2 ? p[1] : d; return range(5, (j) => { const t = j / 5; return [0, 1].map((k) => 0.5 * (2 * b[k] + (c[k] - A[k]) * t + (2 * A[k] - 5 * b[k] + 4 * c[k] - D[k]) * t * t + (3 * b[k] - A[k] - 3 * c[k] + D[k]) * t ** 3)); }); }).concat([p.at(-1)]));
const away = (q, x, y) => { let near = 99; for (let i = 1; i < q.length; i++) { const [ax, ay] = q[i - 1], ux = q[i][0] - ax, uy = q[i][1] - ay, t = clamp(((x - ax) * ux + (y - ay) * uy) / (ux * ux + uy * uy || 1)); near = Math.min(near, Math.hypot(x - ax - ux * t, y - ay - uy * t)); } return near; };
const circle = (x, y, big, n = 16) => range(n + 1, (i) => [x + big * Math.cos(((i % n) * 2 * Math.PI) / n), y + big * Math.sin(((i % n) * 2 * Math.PI) / n)]);
/** 灯管弯成的样子，一根一根：往右、往上几度，tone 第几种颜色 */
const SIGNS = {
  flamingo: [
    { tone: 0, p: [[-10, 3], [-4, 9], [6, 11], [17, 8], [29, 2], [19, -4], [8, -8], [-3, -7], [-10, 3]] },
    { tone: 0, p: [[-10, 3], [-16, 9], [-15, 17], [-8, 23], [-5, 30], [-10, 36], [-18, 34], [-19, 30]] },
    { tone: 1, p: [[-19, 32], [-25, 29], [-25, 22]] }, { tone: 1, p: [[-19, 29], [-23, 26], [-25, 22]] },
    { tone: 1, p: [[-1, 3], [8, 5], [18, 2]] }, { tone: 1, p: [[1, -2], [8, -1], [15, -3]] },
    { tone: 0, p: [[5, -9], [5, -36]] }, { tone: 0, p: [[5, -36], [-2, -37]] }, { tone: 0, p: [[11, -8], [17, -19]] }, { tone: 0, p: [[17, -19], [6, -23]] },
  ],
  cocktail: [
    { tone: 1, p: [[-25, 22], [25, 22]] }, { tone: 1, p: [[-25, 22], [0, -5]] }, { tone: 1, p: [[25, 22], [0, -5]] }, { tone: 1, p: [[0, -5], [0, -32]] }, { tone: 1, p: [[-13, -33], [13, -33]] },
    { tone: 0, p: [[-17, 14], [-8, 16], [0, 14], [8, 12], [17, 14]] }, { tone: 0, p: circle(5, 7, 4.6, 8) }, { tone: 2, p: [[-4, 0], [21, 36]] }, { tone: 0, p: circle(-17, 31, 7, 10) },
  ],
  palm: [
    { tone: 1, p: [[2, -36], [6, -18], [5, -2], [0, 12]] }, { tone: 1, p: [[8, -36], [11, -18], [9, -3], [2, 12]] },
    ...[[[-14, 22], [-27, 12]], [[-15, 14], [-24, -1]], [[-9, 27], [-19, 31]], [[14, 24], [28, 15]], [[15, 14], [25, 1]], [[8, 29], [18, 36]]].map(([a, b]) => ({ tone: 0, p: [[0, 13], a, b] })),
    { tone: 2, p: [[-26, -36], [-8, -34], [8, -37], [26, -35]] },
  ],
  rocket: [
    { tone: 1, p: [[-9, -14], [-12, 2], [-9, 18], [0, 35], [9, 18], [12, 2], [9, -14]] }, { tone: 1, p: [[-9, -14], [9, -14]] }, { tone: 2, p: circle(0, 10, 5, 8) },
    { tone: 2, p: [[-12, 0], [-22, -10], [-22, -21], [-9, -14]] }, { tone: 2, p: [[12, 0], [22, -10], [22, -21], [9, -14]] },
    { tone: 0, p: [[-7, -18], [-8, -27], [0, -38], [8, -27], [7, -18]] }, { tone: 0, p: [[0, -19], [0, -29]] },
    { tone: 0, p: [[-27, 24], [-27, 32]] }, { tone: 0, p: [[-31, 28], [-23, 28]] }, { tone: 0, p: [[27, 8], [27, 14]] }, { tone: 0, p: [[24, 11], [30, 11]] },
  ],
};
/** 上下颠倒：轴翻过来，这一层就反着转 */
const FLIP = spin([1, 0, 0], 180);
/** 极轴正对镜头：唱片、靶子这种圆盘，转起来原地打转 */
const FACE = lift(at(0, FRONT));

/** 天上飞的，几块颜色，后写的盖前写的；没颜色的是空着不亮 */
const FLIERS = {
  whale: [
    { tone: 0, p: [[-50, 6], [-44, 15], [-30, 21], [-12, 21], [6, 16], [20, 8], [32, -1], [40, -5], [47, 3], [56, 9], [54, -1], [60, -10], [49, -10], [40, -12], [28, -11], [12, -8], [-6, -7], [-24, -6], [-42, -2]] },
    { tone: 1, p: [[-50, 5], [-36, 5], [-20, 2], [-2, 0], [12, -4], [24, -9], [12, -9], [-6, -8], [-24, -7], [-42, -3]] },
    { tone: 0, p: [[-20, -1], [-15, -13], [-4, -24], [-3, -12], [-8, -2]] }, { tone: null, p: [[-37, 7], [-34, 10], [-31, 7], [-34, 5]] },
    { tone: 1, p: [[-32, 24], [-37, 34], [-46, 33], [-43, 39], [-32, 41], [-21, 39], [-18, 33], [-27, 34]] },
  ],
  ray: [
    { tone: 0, p: [[-54, 14], [-38, 14], [-22, 10], [-12, 16], [-7, 22], [-4, 15], [4, 15], [7, 22], [12, 16], [22, 10], [38, 14], [54, 14], [40, 2], [24, -8], [10, -16], [3, -20], [-3, -20], [-10, -16], [-24, -8], [-40, 2]] },
    { tone: 1, p: [[-26, 5], [-10, 8], [0, 6], [10, 8], [26, 5], [12, -5], [0, -12], [-12, -5]] }, { tone: 1, p: [[-1.6, -18], [1.6, -18], [4, -32], [9, -44], [5, -44], [0, -32]] },
  ],
};
/** 看太阳的人，一个字符一个像素，最下面一行是脚 */
const FOLK = [
  ['..##..', '..##..', '......', '.####.', '#.##.#', '#.##.#', '..##..', '.#..#.', '.#..#.', '.#..#.'],
  ['#..##..#', '#..##..#', '.#....#.', '..####..', '...##...', '...##...', '...##...', '..#..#..', '..#..#..', '..#..#..'],
  ['.##...##.', '.##...##.', '.........', '####.####', '#.##.##.#', '..##.##..', '..##.##..', '.#.#.#.#.', '.#.#.#.#.'],
  ['.....##.....', '.....##.....', '.##......##.', '.##.####.##.', '...##..##...', '####.##.####', '.##..##..##.', '.##.#..#.##.', '#.#.#..#.#.#'],
  ['.##.', '.##.', '....', '####', '.##.', '.##.', '#..#'],
];
export default [
  // 一行行信号叠起来，前面的挡住后面的；中间一片山峰
  { id: 'pulsar', name: '脉冲星', lat: 60, make(r, lat) {
    const n = noise(r), sheet = globe(lat), step = r.pick([6, 6, 7.5]), high = r.num(12, 16), wide = r.num(24, 32), count = Math.floor(150 / step), S = 0.75, lean = r.num(-10, 10);
    // 每一行自己长几个尖峰，都挤在中间
    const rows = range(count, (k) => {
      const base = -78 + k * step, flat = Math.cos(base * RAD), peaks = [0, 180].flatMap((face) => range(r.int(4, 6), (i, a = r.int(0, 1)) => ({ lon: FRONT + face + lean * (k / count - 0.5) + (((i + 0.5) / 5) * 2 - 1 + r.num(-0.2, 0.2)) * wide, w: r.num(2.6, 5.2), h: (i + k + a) % 2 ? r.num(0.65, 1) : r.num(0.2, 0.6) }))).map((q) => ({ ...q, h: q.h * Math.exp(-(((mod(q.lon - FRONT + 90, 180) - 90) / wide / 0.9) ** 2)) }));
      const top = range(481, (i) => { const lon = i * S; return base + flat * (high * Math.min(1.15, peaks.reduce((a, q) => a + q.h * Math.exp(-((gapOf(lon, q.lon) / q.w) ** 2)), 0)) + 2 * Math.max(0, n(Math.cos(lon * RAD) * 7, k * 2.7, Math.sin(lon * RAD) * 7) - 0.32)); });
      return { base, top };
    });
    const draw = (pal) => {
      const [dark, mid, pale] = byLight(pal), night = shade(dark, 0.08), low = neon(pal, mid), peak = chosen(pal, pale) ? pale : mix(neon(pal, pale), WHITE, 0.3);
      return (p) => {
        for (const { base, top } of rows) {
          if (base > p.lat + 1.4) return night;
          // 这一格里线走过的高低：陡的地方竖着连成一条，不断开
          const wide = 180 / p.of, i = (o) => { const x = mod(p.lon + o, 360) / S, j = Math.floor(x); return top[j] + (top[j + 1] - top[j]) * (x - j); }, l = i(-wide), c = i(0), q = i(wide), lo = Math.min((l + c) / 2, c, (q + c) / 2) - 0.75, hi = Math.max((l + c) / 2, c, (q + c) / 2) + 0.75;
          if (p.lat >= lo && p.lat < hi) return glow(mix(low, peak, (p.lat - base) / 10));
          if (p.lat < lo) return night;
        }
        return night;
      };
    };
    return sheet && [easel(sheet, draw, { rim: (pal) => shade(byLight(pal)[0], 0.2) })];
  } },
  // 一条条切开的大太阳，底下是发光的网格一直铺到天边
  { id: 'sunset', name: '落日网格', lat: 60, make(r, lat) {
    const n = noise(r), sheet = globe(lat), horizon = r.pick([-9, -6, -3]), big = r.num(27, 33), s = r.pick([0.7, 0.85, 1]), hills = r.num(9, 15), slits = r.pick([6, 7.5]);
    const ridge = (lon) => { const x = Math.abs(gapOf(lon, FRONT)), k = clamp((x - big * 0.75) / 22); return horizon + hills * k * (0.35 + Math.abs(n(Math.cos(lon * RAD) * 3.4, 1, Math.sin(lon * RAD) * 3.4)) * 1.5 + 0.35 * Math.abs(n(Math.cos(lon * RAD) * 11, 4, Math.sin(lon * RAD) * 11))); };
    const draw = (pal) => {
      const [dark, mid, pale] = byLight(pal), hot = neon(pal, mid), top = neon(pal, pale), sky = [mix(hot, top, 0.25), shade(hot, 0.75), mix(shade(dark, 0.9), hot, 0.28), shade(dark, 0.55), shade(dark, 0.3), shade(dark, 0.18)], floor = shade(dark, 0.16);
      return (p) => {
        const x = gapOf(p.lon, FRONT) * Math.cos(p.lat * RAD), y = p.lat - horizon - big * 0.62, d = Math.hypot(x, y), up = p.lat - horizon, a = gapOf(p.lon, FRONT) * RAD, h = ridge(p.lon);
        if (up < 0) {
          // 站在球心看地上的方格：离得越近格子越大，到天边挤成一片光
          const e = -up * RAD, far = 1 / Math.tan(Math.max(0.004, e)), gx = Math.sin(a) * far, gz = Math.cos(a) * far, sharp = 1 / Math.sin(Math.max(0.03, e)) ** 2, near = (g, per) => Math.abs(g / s - Math.round(g / s)) * s / per;
          const wx = Math.hypot(Math.sin(a) * sharp, Math.cos(a) * far / Math.cos(p.lat * RAD)) * RAD, wz = Math.hypot(Math.cos(a) * sharp, Math.sin(a) * far / Math.cos(p.lat * RAD)) * RAD, k = Math.max(s / wx > 3 ? cover(near(gx, wx) - 0.8) : 0.25, s / wz > 3 ? cover(near(gz, wz) - 0.8) : 0.25), haze = clamp(1 + up / 7);
          const c = mix(hot, top, clamp(-up / 50));
          return up > -1.6 || k > 0.55 ? glow(c) : mix(floor, c, Math.max(k * 0.6, haze * 0.6));
        }
        if (p.lat < h) { const slope = h - p.lat; return slope < 1.5 ? glow(top) : mix(shade(dark, 0.14), hot, 0.1 + 0.22 * cover(Math.abs(n(p.x * 7, p.y * 7, p.z * 7)) * 10 - 1)); }
        if (d < big) { const v = (big - y) / big / 2, row = Math.floor(up / 1.5), one = slits / 1.5, k = Math.floor(row / one), cut = [3, 2, 2, 1, 1][k] ?? 0; return row % one < Math.min(cut, one - 2) && k * slits < big * 1.1 ? mix(sky[2], hot, 0.15) : glow(mix(top, hot, clamp(v * 1.35 - 0.1))); }
        const c = ramp(sky, up / 80), halo = Math.max(0, 1 - (d - big) / 26) ** 2 * 0.55;
        return halo < 0.1 && up > 14 && n(p.x * 40, p.y * 40, p.z * 40) > 0.6 ? glow(mix(top, WHITE, 0.5)) : mix(c, hot, halo);
      };
    };
    return sheet && [easel(sheet, draw, { rim: (pal) => shade(byLight(pal)[0], 0.3) })];
  } },
  // 电视彩条，几道横着错开，红绿蓝没对齐，两头是雪花
  { id: 'nosignal', name: '没信号', lat: 60, hues: [{ line: [235, 235, 235], tones: [[40, 44, 52], [240, 240, 240], [130, 136, 148]] }], make(r, lat) {
    const n = noise(r), sheet = globe(lat), cuts = [], snow = r.num(46, 56), off = r.int(-1, 1);
    for (let l = -60; l < 60;) { const h = r.pick([1.5, 3, 4.5, 6, 9]), calm = r.pick([1.5, 3, 7.5, 12, 16.5]); cuts.push([l, l + h, r.pick([-1, 1]) * r.num(4, 34), r.num(3, 9), r.odds(0.18)]); l += h + calm; }
    const BARS = [[196, 196, 196], [200, 196, 16], [16, 196, 200], [16, 196, 24], [196, 20, 196], [200, 20, 20], [20, 24, 200]], LOW = [[20, 24, 200], [16, 16, 18], [196, 20, 196], [16, 16, 18], [16, 196, 200], [16, 16, 18], [196, 196, 196]], w = 360 / 21;
    const pic = (lat, lon) => { const x = mod(lon - FRONT + w * 3.5 + off * 4, 120), i = Math.floor(x / w); return lat > -22.5 ? BARS[i] : lat > -30 ? LOW[i] : x < 21.4 ? [8, 40, 92] : x < 42.8 ? [250, 250, 250] : x < 64.2 ? [58, 10, 116] : x > 86 && x < 97 ? [44, 44, 46] : [14, 14, 16]; };
    const draw = () => (p) => {
      const hiss = n(p.x * 53, p.y * 53, p.z * 53), white = (k) => { const v = 40 + 200 * clamp(0.5 + hiss * 1.3) * k; return [v, v, v * 1.04]; };
      if (Math.abs(p.lat) > snow + 5 * n(p.lon / 9, 3, Math.floor(p.lat / 1.5))) return white(1);
      const cut = cuts.find(([a, b]) => p.lat > a && p.lat < b);
      if (cut?.[4]) return white(0.9);
      const [, , shift, split] = cut ?? [0, 0, 0, 0], c = [split, 0, -split].map((o, i) => pic(p.lat, p.lon + shift + o)[i]);
      return cut ? glow(c) : c;
    };
    return sheet && [easel(sheet, draw, { rim: () => [34, 34, 38] })];
  } },
  // 盘面朝着人：一圈圈纹路、两道反光、中间彩色的贴纸
  { id: 'vinyl', name: '黑胶', lat: 60, make(r, lat) {
    const n = noise(r), sheet = globe(lat), label = r.num(26, 31), kind = r.pick(['black', 'black', 'marble', 'half', 'burst']), glare = r.num(0, 180), tracks = [], style = r.int(0, 2);
    for (let d = label + 9; d < 84;) { tracks.push(d); d += r.pick([7.5, 9, 12, 15]); }
    const draw = (pal) => {
      const [dark, mid, pale] = byLight(pal), ink = [18, 18, 22];
      const wax = (p, d) => { if (kind === 'black') return ink; const a = p.lon, v = kind === 'marble' ? n(p.x * 2.2, p.y * 2.2, p.z * 2.2, 3) : kind === 'half' ? (mod(a, 360) < 180 ? 1 : -1) : n(Math.cos(a * RAD) * 5, d / 60, Math.sin(a * RAD) * 5, 2) + (60 - d) / 90; return kind === 'marble' ? ramp([shade(dark, 0.8), mid, pale, mid, shade(dark, 0.8)], 0.5 + v * 0.8) : v > 0 ? mid : shade(dark, 0.8); };
      return (p) => {
        const side = p.lat > 0 ? 1 : -1, d = 90 - Math.abs(p.lat), paper = side > 0 ? [pale, mid, dark] : [mid, pale, dark];
        if (d < 2.2) return [6, 6, 8];
        if (d < label) {
          // 贴纸上一半是色块，下一半是几行字，转起来看得出在转
          const x = d * Math.cos((p.lon - FRONT) * RAD), y = d * Math.sin((p.lon - FRONT) * RAD);
          if (d > label - 1.6 || d < 4.5) return paper[2];
          if (style === 0) return x > 2 ? (Math.floor(d / 4) % 2 ? paper[1] : paper[0]) : x < -8 && mod(x, 4.5) < 1.6 && Math.abs(y) < 11 + 5 * n(Math.floor(x / 4.5), 2, 2) ? paper[2] : paper[0];
          if (style === 1) return Math.floor(mod(p.lon, 360) / 30) % 2 && d > 9 ? paper[1] : paper[0];
          return Math.hypot(x - 8, y) < 10.5 ? paper[1] : x < -8 && mod(x, 4.5) < 1.6 && Math.abs(y) < 14 ? paper[2] : paper[0];
        }
        const base = wax(p, d), ring = Math.floor(d / 1.5) % 2, track = tracks.some((t) => Math.abs(d - t) < 0.8), black = kind === 'black';
        const wedge = [[0, 1], [180, 0.85], [62, 0.35], [242, 0.35]].reduce((a, [w, k]) => Math.max(a, k * Math.exp(-((gapOf(p.lon, glare + w) / (13 + 5 * ring + 5 * n(d / 5, w, 1))) ** 2))), 0);
        if (d < label + 4 || track) return mix(shade(base, black ? 0.6 : 0.85), WHITE, 0.04 + 0.3 * wedge);
        const c = mix(shade(base, ring ? 1 : black ? 2.3 : 0.86), black ? mix(pale, WHITE, 0.6) : WHITE, (black ? 0.85 : 0.6) * wedge * (ring ? 0.65 : 1));
        return wedge > 0.8 && !ring && black ? glow(c) : c;
      };
    };
    return sheet && [easel(sheet, draw, { rim: (pal) => (kind === 'black' ? [38, 38, 44] : shade(byLight(pal)[1], 0.6)), dim: 0.6, rot: FACE })];
  } },
  // 黑栅栏后面两种颜色的灯条，和栅栏一样多、弯着排：反着转起来，一道缝里的颜色轮流换，整颗球一浪一浪变色
  { id: 'chroma', name: '流光', lat: 60, bare: true, tight: 1.05, make(r, lat) {
    const n = 24, top = 49.5, hole = 7.6, kind = r.pick(['twist', 'arrow', 'wave', 'petal']), size = r.num(0.8, 1.2) * r.pick([1, -1]), m = n + r.pick([0, 1, -1]), tilt = spin(at(0, FRONT), r.num(9, 20) * Math.sin(r.num(-70, 70) * -RAD)); // 只往左右歪，不前后倒
    const cage = plain(screen({ n, hole, lats: [[-top, top]], cap: 0 }), lat), sheet = globe(lat), warp = { twist: (p) => (size * p.lat) / 45, arrow: (p) => (size * Math.abs(p.lat)) / 26, wave: (p) => 0.6 * size * Math.sin(p.lat * 6 * RAD), petal: (p) => 1.1 * size * Math.cos(3 * p.lon * RAD) * Math.cos(p.lat * RAD) + p.lat / 70 }[kind];
    const draw = (pal) => {
      const base = baseOf(pal), low = light(byLight(base)[0]) < 40, three = (q) => { const [dark, mid, pale] = byLight(q); return [mid, pale, low ? mid : dark].map((c) => neon(q, c)); }, tri = three(pal), was = three(base), far = (i, j) => Math.hypot(...[0, 1, 2].map((k) => was[i][k] - was[j][k])), [i0, j0] = [[0, 1], [0, 2], [1, 2]].sort(([a, b], [c, d]) => far(c, d) - far(a, b))[0], all = [tri[i0], tri[j0]];
      return (p) => { const v = mod((p.lon * m) / 360 + warp(p), 1) * 2, i = Math.floor(v), e = Math.min(v - i, 1 - v + i) * (180 / m) * Math.cos(p.lat * RAD); return glow(mix(all[i], all[1 - i], 0.5 * cover(e, 2))); };
    };
    return cage && sheet && [easel(sheet, draw, { ratio: 0.93, rot: tilt, dim: 0.85 }), { ratio: 1, sheet: cage, rot: chain(tilt, FLIP), colors: (pal) => (tone) => [...shade(byLight(pal)[0], tone === 'line' ? 0.5 : 0.22).map(Math.round), 255] }];
  } },
  // 外面一排排小窗，里面每排的灯数都和窗差一两个：反着转起来，一排往左跑、一排往右跑
  { id: 'homes', name: '万家灯火', lat: 75, tight: 1.03, make(r, lat) {
    const n = r.pick([20, 24]), step = r.pick([13.5, 15]), hole = n === 20 ? 9.6 : 7.6, tall = step - 6, k = 7, lats = range(k, (i) => { const c = (i - (k - 1) / 2) * step; return [c - tall / 2, c + tall / 2]; });
    const beams = step > 14 ? [-75, -52.5, -22.5, 7.5, 37.5, 52.5, 75] : [-75, -47.25, -20.25, 6.75, 33.75, 47.25, 75], cage = plain(screen({ n, hole, lats, cap: 72 }), lat), sheet = backdrop(beams, lat), tilt = spin(at(0, FRONT), r.num(12, 22) * Math.sin(r.num(-60, 60) * -RAD)), way = r.pick([1, -1]), both = r.odds(0.6), many = r.pick([1, 2, 2, 3]), lean = r.pick([0.12, 0.2, -0.2]), off = range(k, (i) => (both ? r.next() : i * lean));
    const draw = (pal) => {
      const [dark, mid, pale] = byLight(pal), all = [neon(pal, pale), neon(pal, mid), neon(pal, light(dark) < 60 ? mix(dark, mid, 0.4) : dark)], night = shade(dark, 0.1);
      return (p) => { const i = Math.round(p.lat / step + (k - 1) / 2); if (i < 0 || i >= k) return night; const m = n + way * (both && i % 2 ? -1 : 1) * many, x = Math.abs(mod((p.lon * m) / 360 + off[i], 1) - 0.5) * 2; return x < 0.54 ? glow(all[i % 3]) : night; };
    };
    return cage && sheet && [easel(sheet, draw, { ratio: 0.93, rim: (pal) => shade(byLight(pal)[0], 0.12), rot: tilt }), { ratio: 1, sheet: cage, rot: chain(tilt, FLIP), colors: (pal) => (tone) => [...shade(byLight(pal)[0], tone === 'line' ? 0.62 : tone ? 0.3 : 0.38).map(Math.round), 255] }];
  } },
  // 一根根音量柱绕着赤道，里面几圈转得更快，从柱子缝里看过去一直在跳
  { id: 'sound', name: '音浪', lat: 30, bare: true, make(r, lat) {
    const top = Math.min(30, lat), count = r.pick([2, 3]), beat = r.pick([2, 3, 4]), rings = range(count, (j) => {
      const n = [30, 24, 20][j], D = 360 / n, W = D - [5, 6.4, 7.6][j], base = 4.5, n1 = noise(r), s = new Sheet(), tall = range(n, (i) => { const o = (i / n) * 2 * Math.PI, v = clamp(0.45 + 0.42 * Math.sin(beat * o + j * 2) + 0.75 * n1(Math.cos(o) * 4, j * 3, Math.sin(o) * 4, 2)); return base + 4.5 + Math.round((v * (top - base - 4.5)) / 3) * 3; });
      for (let i = 0; i < n; i++) {
        const a = i * D - W / 2, b = a + W, c = a + D, flat = [true, false, true, false];
        s.face([at(-base, a), at(-base, b), at(-base, c), at(base, c), at(base, b), at(base, a)], { color: 0, line: 'line', euler: [true, true, false, true, true, false] });
        for (const v of [1, -1]) s.face([at(v * base, a), at(v * base, b), at(v * tall[i], b), at(v * tall[i], a)], { color: 1, line: 'line', euler: flat });
      }
      return { sheet: plain(s, lat), ratio: 1 - j * 0.17 };
    });
    const draw = (j) => (pal) => {
      const [dark, mid, pale] = byLight(pal), heat = [neon(pal, light(dark) < 70 ? mix(dark, mid, 0.5) : dark), neon(pal, mid), neon(pal, pale)];
      return (p) => { const h = Math.abs(p.lat), k = Math.floor(h / 1.5); return k < 3 ? (k === 0 ? glow(mix(heat[0], WHITE, 0.3)) : shade(dark, 0.3)) : k % 2 ? shade(dark, 0.16) : glow(ramp([heat[0], mix(heat[0], heat[1], 0.8), heat[1], heat[2], heat[2]], (h - 4) / (top - 5))); };
    };
    return rings.every((x) => x.sheet) && rings.map((x, j) => easel(x.sheet, draw(j), { ratio: x.ratio, ...(j % 2 ? { rot: FLIP } : {}), rim: (pal) => shade(byLight(pal)[1], 0.45) })).reverse();
  } },
  // 三根方木头首尾相接，每个角都对，合起来不可能
  { id: 'penrose', name: '不可能三角', lat: 75, make(r, lat) {
    // 5 级画不到极点：只用八个大的，收小一点
    const big = r.odds(0.5) || lat < 90, fit = lat < 90 ? 0.86 : 1, mesh = M.meshes.SOLIDS[big ? 'octa' : 'icosa'](), bar = big ? fit * r.num(9.5, 11.5) : r.num(5.4, 6), a = big ? fit * r.num(10, 13) : r.num(6, 6.8), b = a + bar, c = b + bar, s = new Sheet(), way = r.pick([1, -1]), dot = (x, y) => x[0] * y[0] + x[1] * y[1] + x[2] * y[2];
    // 挑一个尖朝上的三角搬到正中，整颗跟着转。画得到极点的直接这么画；5 级画不到，只好把整层斜过来
    const faces = M.meshes.facesOf(mesh), hero = faces.find((f) => (big ? f.mid.every((v) => v > 0) : Math.abs(latOf(f.mid) + 11) < 1)).mid, face = chain(spin(at(0, FRONT + 90), -latOf(hero)), spin([0, 1, 0], lonOf(hero) - FRONT)), whole = lat >= 90;
    for (const f of whole ? faces.map((f) => ({ p: f.p.map((v) => turn(face, v)), mid: turn(face, f.mid) })) : faces) {
      const up = f.mid, ax = range(3, (k) => { const mid = unit(add(f.p[k], f.p[(k + 1) % 3])); return unit(add(mid, mul(up, -dot(mid, up)))); });
      // 三条边各有一个朝外的方向，离中心往其中两个方向各多远（度）就定住一点
      const P = (k, u, j, v) => { const x = (u + v / 2) / 0.75, y = (v + u / 2) / 0.75; return unit(add(up, mul(add(mul(ax[mod(k, 3)], x), mul(ax[mod(j, 3)], y)), RAD))); };
      for (let k = 0; k < 3; k++) {
        // 第 k 根：外沿贴着第 k 条边，到头拐进第 k + 1 条边的里沿。long 是它和上一根挨着的那条线，两边的节点要一样
        const j = k + way, h = k - way, inner = (i) => [P(i, b, i + way, b), P(i + way, b, i - way, a)], cut = (i) => { const [p, q] = inner(i), n = Math.max(1, Math.ceil(M.angle(p, q) / RAD / 24)); return range(n + 1, (t) => slerp(p, q, t / n)); };
        const start = P(h, c, k, b), long = [start, ...cut(h), P(k, b, j, b)], o0 = P(h, b, k, c), o1 = P(k, c, j, b), all = M.angle(start, long.at(-1)), out = long.map((p, i) => (i ? slerp(o0, o1, M.angle(start, p) / all) : o0));
        const short = cut(k), e0 = P(j, a, k, b), turn = P(j, a, k, a), e1 = P(j, a, h, a), end = short.map((p, i) => slerp(e0, e1, i / (short.length - 1)));
        for (const l of [long, out, [o0, start], short, [e0, turn, ...end.slice(1)], [short.at(-1), e1], [o1, long.at(-1)]]) l.slice(1).forEach((p, i) => s.line(s.node(l[i]), s.node(p), { color: 'line' }));
        for (const [x, y] of [[long, out], [short, end]]) x.slice(1).forEach((p, i) => s.face([x[i], p, y[i + 1], ...(x === short && !i ? [turn] : []), y[i]], { color: k, line: k }));
      }
    }
    const sheet = plain(s, lat);
    const heart = r.odds(0.5) && plain(M.tiles({ mesh: M.meshes.geodesic(M.meshes.SOLIDS.icosa(), 2), lat }), lat);
    return sheet && [...(heart ? [{ ratio: 0.72, sheet: heart, colors: (pal) => (tone) => [...shade(byLight(pal)[0], tone === 'line' ? 0.5 : 0.3).map(Math.round), 255] }] : []), { ratio: 1, sheet, ...(whole ? {} : { rot: face }), colors: (pal) => { const [dark, mid, pale] = byLight(pal); return (tone) => [...(tone === 'line' ? shade(dark, 0.5) : [dark, mid, pale][tone]).map(Math.round), 255]; } }];
  } },
  // 霓虹灯管：砖墙是黑的，只有灯管照到的地方看得见
  { id: 'tubes', name: '霓虹灯管', lat: 60, make(r, lat) {
    const sheet = globe(lat), all = Object.keys(SIGNS), first = r.int(0, all.length - 1), step = r.pick([1, 3]), signs = range(3, (i) => ({ list: SIGNS[all[(first + i * step) % all.length]], to: local(r.num(-3, 3), FRONT + i * 120 + r.num(-4, 4), 62) })), hoop = r.pick(['ring', 'double', 'none']);
    // 每一格离三种颜色的灯管各多远
    const strokes = signs.map(({ list }) => [...list, ...(hoop === 'none' ? [] : [{ tone: 2, p: circle(0, 0, 46) }]), ...(hoop === 'double' ? [{ tone: 1, p: circle(0, 0, 51) }] : [])].map((t) => ({ tone: t.tone, q: smooth(t.p) })));
    const far = cells().map((p) => { const d = [99, 99, 99]; signs.forEach(({ to }, i) => { const q = to(p); if (q) for (const t of strokes[i]) d[t.tone] = Math.min(d[t.tone], away(t.q, q[0], q[1])); }); return d; });
    const draw = (pal) => {
      const [dark, mid, pale] = byLight(pal), lamp = [neon(pal, mid), neon(pal, pale), neon(pal, light(dark) < 40 ? mix(dark, mid, 0.4) : dark)], wall = mix(shade(dark, 0.5), [60, 50, 50], 0.5);
      return (p) => {
        const d = far[p.i], k = d.indexOf(Math.min(...d)); if (d[k] < 0.95) return glow(mix(lamp[k], WHITE, 0.45)); if (d[k] < 1.9) return glow(lamp[k]);
        const row = Math.floor((p.lat + 90) / 4.5), brick = mod(p.lat + 90, 4.5) > 1.5 && mod(p.lon + (row % 2 ? 6 : 0), 12) > 1.5, lit = d.reduce((c, x, i) => add(c, mul(lamp[i], 0.75 * Math.exp(-x / 5) + 0.12 * Math.exp(-x / 16))), [0, 0, 0]);
        return add(mul(wall, brick ? 0.36 : 0.2), mul(lit, brick ? 0.85 : 0.45));
      };
    };
    return sheet && [easel(sheet, draw, { rim: () => [22, 20, 26] })];
  } },
  // 平的格子布，底下顶起几个圆：越到中间格子越大
  { id: 'bulge', name: '鼓包', lat: 60, make(r, lat) {
    const sheet = globe(lat), k = r.pick([8, 9, 10, 11]), hole = r.odds(0.4), twin = r.odds(0.4), side = r.pick([1, -1]), spots = [...(twin ? [[r.num(16, 24), side * r.num(20, 26), r.num(30, 34)], [r.num(-24, -14), -side * r.num(26, 32), r.num(24, 28)]] : [[r.num(-4, 4), 0, r.num(42, 48)]]), [r.num(-10, 10), 180, 44], [r.num(-10, 10), 98, r.num(26, 30)], [r.num(-10, 10), 262, r.num(26, 30)]].map(([a, o, big]) => ({ c: at(a, FRONT + o), big }));
    const warped = cells().map((p) => {
      let v = [p.x, p.y, p.z], u = 9;
      for (const { c, big } of spots) { const d = M.angle(v, c) / RAD; if (d < big) { u = d / big; const e = big * (2 / Math.PI) * Math.asin(u); v = d < 0.01 ? c : slerp(c, v, (e * 0.86 + 0.14 * d * u) / d); break; } }
      const big = v.map(Math.abs), a = big.indexOf(Math.max(...big)), f = (i) => ((Math.atan(v[(a + i) % 3] / v[a]) / RAD + 45) / 90) * k, x = f(1), y = f(2);
      return { u, dot: Math.hypot(x - Math.floor(x) - 0.5, y - Math.floor(y) - 0.5), odd: (Math.floor(x) + Math.floor(y)) % 2 };
    });
    const draw = (pal) => {
      const [dark, mid, pale] = byLight(pal), ink = shade(dark, 0.35), lamp = mix(pale, WHITE, chosen(pal, pale) ? 0 : 0.4);
      return (p) => {
        const w = warped[p.i], lit = w.u < 1 ? 1 - w.u ** 2.2 : null;
        const face = lit == null ? shade(mix(dark, mid, 0.55), 0.8) : ramp([shade(mid, 0.4), mid, mix(mid, pale, 0.7), lamp], lit), k = cover((w.dot - 0.37) * 14) * (hole && w.odd ? cover((0.2 - w.dot) * 14) : 1);
        const c = mix(ink, face, k); return lit > 0.55 && k > 0.6 ? glow(c) : c;
      };
    };
    return sheet && [easel(sheet, draw, { rim: (pal) => shade(byLight(pal)[0], 0.2) })];
  } },
  { id: 'gaze', name: '别盯着看', lat: 75, make(r, lat) {
    const sheet = globe(lat), rows = [4, 4, ...r.pick([[4, 4, 5, 5, 6, 5, 5, 5, 5], [4, 4, 4, 4, 4, 4, 5, 5, 5, 5], [8, 8, 8, 10, 10]])], ends = rows.reduce((a, h) => [...a, (a.at(-1) ?? 8) + h], []), way = r.pick([1, -1]), same = r.odds(0.3), slip = r.pick([0.5, 0.5, 0.25]);
    const CUT = { 64: [1, 1, 1, 1], 80: [1, 1, 1, 2], 128: [1, 3, 1, 3], 160: [2, 3, 2, 3], 240: [3, 5, 2, 5] };
    const draw = (pal) => {
      const [dark, mid, pale] = byLight(pal), deep = light(mid) - light(dark) > 40 ? dark : shade(dark, 0.8), four = [[8, 8, 12], deep, [250, 250, 250], light(pale) - light(deep) > 70 ? mid : pale];
      if (light(four[3]) < light(four[1]) + 50) four[3] = pale;
      return (p) => {
        const j = p.row < 60 ? p.row : 119 - p.row, up = p.row < 60 ? -1 : 1;
        if (j < 3) return four[0]; if (j < 8) return j < 6 ? four[3] : four[0];
        const k = ends.findIndex((e) => j < e), turn = way * up * (same || k % 2 ? 1 : -1), one = p.of / 16, cut = CUT[p.of]; if (!cut) return four[0];
        let x = mod((turn > 0 ? p.col : p.of - 1 - p.col) + Math.round(one * slip * k), one);
        for (let i = 0; i < 4; i++) { if (x < cut[i]) return i === 2 ? glow(four[2]) : four[i]; x -= cut[i]; }
        return four[0];
      };
    };
    return sheet && [easel(sheet, draw, { rim: () => [12, 12, 16], rot: FACE })];
  } },
  // 黑栅栏后面两种颜色的灯条，和栅栏一样多、弯着排：反着转起来，一道缝里的颜色轮流换，整颗球一浪一浪变色
  { id: 'drones', name: '无人机', lat: 60, make(r, lat) {
    const n = noise(r), sheet = globe(lat), flip = r.pick([1, -1]), who = r.pick(['whale', 'ray']), shape = FLIERS[who], lean = who === 'whale' ? r.num(10, 22) : r.num(-12, 12), rise = who === 'whale' ? -8 : 6 /* 喷的水、拖的尾巴也算上，整只的正中才在赤道 */, fly = [[r.num(-2.5, 2.5), 0, 1], [r.num(-5, 5), 140, 0.6], [r.num(-5, 5), 220, 0.5]].map(([a, o, k], i) => ({ lat: a + rise * k, lon: FRONT + o, k, way: i % 2 ? -flip : flip })), sea = r.num(-40, -35), co = Math.cos(lean * RAD), si = Math.sin(lean * RAD);
    const inside = (q, x, y) => { let odd = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) { const [ax, ay] = q[j], [bx, by] = q[i]; if (ay > y !== by > y && x < ax + ((bx - ax) * (y - ay)) / (by - ay)) odd = !odd; } return odd; }, parts = shape.map((s) => ({ tone: s.tone, q: smooth([...s.p, s.p[0]]) }));
    const lamp = cells().map((p) => {
      if (p.row % 2 || p.col % 2) return null;
      for (const f of fly) { const X = (gapOf(p.lon, f.lon) * Math.cos(p.lat * RAD) * f.way) / f.k, Y = (p.lat - f.lat) / f.k, x = X * co - Y * si, y = X * si + Y * co; if (Math.abs(x) > 66 || Math.abs(y) > 50) continue; const hit = parts.findLast((s) => inside(s.q, x, y)); if (hit) return hit.tone == null ? null : [hit.tone, 1, clamp((x + 50) / 105)]; }
      const o = p.lon * RAD, wave = sea + 5 * Math.sin(3 * o) + 4 * n(Math.cos(o) * 3, 1, Math.sin(o) * 3);
      if (p.lat < wave) return [2, clamp(0.35 + 0.65 * Math.sin((wave - p.lat) / 3.2 + 6 * n(p.x * 2, p.y * 2, p.z * 2)))];
      return n(p.x * 31, p.y * 31, p.z * 31) > 0.72 ? [1, 0.35] : null;
    });
    const draw = (pal) => { const [dark, mid, pale] = byLight(pal), all = [neon(pal, mid), mix(neon(pal, pale), WHITE, 0.25), neon(pal, light(dark) < 50 ? mix(dark, mid, 0.35) : dark)]; return (p) => { const l = lamp[p.i], sky = shade(dark, 0.08 + 0.1 * clamp(0.5 - p.y)); return l ? (l[1] > 0.5 ? glow(l[2] != null && !l[0] ? mix(all[0], all[2], l[2] ** 1.5 * 0.8) : all[l[0]]) : mix(sky, all[l[0]], l[1])) : sky; }; };
    return sheet && [easel(sheet, draw, { rim: (pal) => shade(byLight(pal)[0], 0.16) })];
  } },
  // 屋里一轮大太阳，人小小的，影子拖得老长
  { id: 'bigsun', name: '人造太阳', lat: 60, hues: [{ line: [255, 180, 90], tones: [[92, 34, 10], [255, 120, 20], [255, 206, 90]] }], make(r, lat) {
    const n = noise(r), sheet = globe(lat), floor = r.pick([-7.5, -6, -4.5]), big = r.num(25, 30), high = floor + big * r.num(0.9, 1.1), folk = [];
    for (let o = -176; o < 176; o += r.num(8, 15) * (Math.abs(o) < 70 ? 1 : 1.6)) folk.push({ lon: Math.round((FRONT + o) / 1.5) * 1.5, pic: r.pick(FOLK), foot: Math.round((floor - r.num(1.5, 20)) / 1.5) * 1.5, flip: r.odds(0.5) });
    folk.sort((a, b) => a.foot - b.foot);
    const draw = (pal) => {
      const [dark, mid, pale] = byLight(pal), hot = mix(neon(pal, pale), WHITE, chosen(pal, pale) ? 0 : 0.15), warm = neon(pal, mid), fog = [mix(warm, hot, 0.3), warm, shade(warm, 0.66), mix(shade(warm, 0.3), shade(dark, 0.4), 0.4), shade(dark, 0.16), shade(dark, 0.08)], ink = shade(dark, 0.05);
      return (p) => {
        const c = Math.cos(p.lat * RAD), x = gapOf(p.lon, FRONT) * c, y = p.lat - high, d = Math.hypot(x, y), grain = 0.05 * n(p.x * 3, p.y * 3, p.z * 3, 2);
        const deep = floor - p.lat, glare = Math.exp(-((x / (15 + deep * 0.7)) ** 2)) * Math.exp(-deep / 40), air = d < big ? glow(mix(mix(hot, WHITE, 0.35), hot, (d / big) ** 3)) : ramp(fog, clamp(0.06 + (d - big) / 78 + grain));
        const ground = () => ramp(fog, clamp(0.86 - 0.82 * glare + grain - (Math.floor(p.lat / 1.5) % 3 ? 0 : 0.05 + 0.1 * glare)));
        for (const f of folk) {
          const u = gapOf(p.lon, f.lon), w = f.pic[0].length, i = Math.floor((u + 0.01) / 1.5) + (w >> 1), j = Math.floor((p.lat - f.foot) / 1.5);
          if (j >= 0 && j < f.pic.length && i >= 0 && i < w && f.pic[f.pic.length - 1 - j][f.flip ? w - 1 - i : i] === '#') return ink;
          // 影子：背着太阳往外斜着拖
          const down = f.foot - p.lat; if (down > 0 && down < 24 && Math.abs(u - gapOf(f.lon, FRONT) * 0.014 * down) < 1.7 + down * 0.05) return mix(ink, ground(), clamp(down / 26));
        }
        return p.lat < floor ? ground() : air;
      };
    };
    return sheet && [easel(sheet, draw, { rim: (pal) => shade(byLight(pal)[0], 0.25), along: true, dim: 0.85 })];
  } },
];
