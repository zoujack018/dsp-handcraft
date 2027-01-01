// 蓬皮杜：野兽派、立体派、马蒂斯的彩色剪纸，还有那座把管子翻到外面的楼
import { add, at, chain, cross, latOf, lift, lonOf, mul, RAD, spin, sub, unit } from '../vec.js';
import { byLight } from '../colors.js';
import * as M from '../motifs.js';
import { Sheet } from '../sheet.js';
import { plain, range } from '../kit.js';
import { cells, glow, local, mix, noise, paint, ramp, shade, sketch } from '../paint.js';
import { easel, globe } from './canvas.js';

const FRONT = 124, WHITE = [255, 255, 255], INK = [22, 20, 26];
const mod = (a, n) => ((a % n) + n) % n, gapOf = (a, b) => mod(a - b + 180, 360) - 180, lerp = (a, b, t) => a + (b - a) * t;
const byte = (c) => [...c.slice(0, 3).map(Math.round), 255];
/** 单位球上从 p 往 a 度方向（0 是往右，90 是往上）走 d 度 */
const walk = (p, a, d) => { const o = lonOf(p) * RAD, l = latOf(p) * RAD, e = [-Math.sin(o), 0, Math.cos(o)], n = [-Math.cos(o) * Math.sin(l), Math.cos(l), -Math.sin(o) * Math.sin(l)], c = Math.cos(d * RAD), k = Math.sin(d * RAD), x = Math.cos(a * RAD), y = Math.sin(a * RAD); return p.map((v, i) => v * c + (e[i] * x + n[i] * y) * k); };
/** 一片叶子：脊上的点 [经度, 纬度, 半宽]，两头尖，左右两半两种颜色 */
function leaf(s, spine, [a, b]) {
  const c = spine.map(([o, l]) => at(l, o)), side = c.map((p, i) => { const w = spine[i][2]; if (!w) return null; const t = sub(c[Math.min(c.length - 1, i + 1)], c[Math.max(0, i - 1)]), n = unit(cross(t, p)); return [1, -1].map((v) => add(mul(p, Math.cos(w * RAD)), mul(n, v * Math.sin(w * RAD)))); });
  for (let i = 1; i < c.length; i++) for (const v of [0, 1]) s.face([c[i - 1], ...(side[i - 1] ? [side[i - 1][v]] : []), ...(side[i] ? [side[i][v]] : []), c[i]], { color: v ? b : a, line: 'line' });
}
/** 一笔一笔往上摆，挨着画过的就不要：lines 是几条折线（单位球上的点），离 taken 里的都够远才记下来，回成不成 */
const claim = (taken, lines) => { const dots = lines.flatMap((l) => l.slice(1).flatMap((q, i) => range(7, (t) => add(mul(l[i], 1 - t / 6), mul(q, t / 6))))); if (dots.some((d) => taken.some((q) => (d[0] - q[0]) ** 2 + (d[1] - q[1]) ** 2 + (d[2] - q[2]) ** 2 < 0.0062))) return false; taken.push(...dots); return true; };
/** 一条带子：一路上的 [经度, 中间的纬度, 半高]，竖着切成一块一块 */
const ribbon = (s, path, color = 0) => path.slice(1).forEach(([x, y, h], i) => { const [a, b, k] = path[i]; s.face([[a, b - k], [x, y - h], [x, y + h], [a, b + k]].map(([o, l]) => at(l, o)), { color, line: 'line' }); });

export default [
  { id: 'pbcolumn', name: '无尽柱', lat: 15, bare: true, tight: 1.05, hues: [
    { line: [255, 224, 150], tones: [[196, 132, 44], [250, 206, 104], [104, 62, 22]] }, // 特尔古日乌那根：铸铁外面喷黄铜
    { line: [222, 190, 150], tones: [[150, 104, 66], [214, 172, 122], [78, 50, 34]] }, // 工作室里橡木的
    { line: [236, 232, 222], tones: [[176, 172, 164], [240, 236, 226], [112, 110, 108]] }, // 石膏的
  ], make(r, lat) {
    // 一根柱子十六节，弯过来头接着脚，绕恒星一圈。轴躺平，所以每根都站着，转起来正面的菱形一节一节往上走，永远走不完
    const N = 16, step = 360 / N / 2, w = 2.85, W = 5.7, s = new Sheet(), many = 8, fan = 180 / many, off = r.num(-6, 6), gap = r.pick([0.036, 0.05]);
    // 最外一根正对人，第二根转过去一个直角，再往里的插在最大的空当里：绕着走一圈，哪面都有柱子站在跟前
    const order = [0, 4, 2, 6, 1, 5, 3, 7];
    range(2 * N, (k) => { const [a, b] = k % 2 ? [W, w] : [w, W], x = k * step; s.face([at(-a, x), at(-b, x + step), at(b, x + step), at(a, x)], { color: k % 2, line: 'line' }); });
    const sheet = plain(s, lat);
    // 一节四个斜面：上下、左右，亮暗都不一样，看着才是立着的
    const draw = (k) => (pal) => { const [dark, mid, pale] = byLight(pal), far = 1 - 0.09 * k; return (p) => { const up = mod(p.lon, 2 * step) < step, right = p.lat < 0; return shade(up ? (right ? mix(mid, pale, 0.25) : pale) : right ? dark : mix(dark, mid, 0.5), far); }; };
    return sheet && order.map((o, i) => ({ ...easel(sheet, draw(i), { rim: (pal) => shade(byLight(pal)[0], 0.55) }), ratio: 1 - gap * i, rot: chain(lift(at(0, FRONT - 90 + off + o * fan)), spin([0, 1, 0], r.num(0, 2 * step))) }));
  } },
  { id: 'pbpipes', name: '管子楼', lat: 60, bare: true, tight: 1.12, hues: [{ line: [176, 184, 192], tones: [[0, 92, 172], [0, 146, 84], [252, 200, 28]] }], make(r, lat) {
    // 骨架、管子、扶梯全翻到外面，里头腾空给人看画。四层：一条红扶梯斜着爬上去，白钢架，彩色管子，里面一层层亮着灯的楼
    const ROW = 7.5, COL = 7.5, ROWS = 14, top = 52.5, map = range(ROWS, () => range(48, () => null)), free = (y, x) => y >= 0 && y < ROWS && !map[y][mod(x, 48)];
    // 一根管子从下往上走，有时拐个弯横着走几格。蓝的是风，绿的是水，黄的是电
    const run = (x, tone) => { let y = 0, from = 's'; const turns = [r.int(2, 5), r.int(7, 11)]; while (y < ROWS) { if (!free(y, x)) return; if (turns.includes(y) && from === 's') { const go = r.pick([1, -1]), long = r.int(1, 4); if (range(long, (i) => free(y, x + go * (i + 1)) && free(y + 1, x + go * (i + 1))).every(Boolean)) { map[y][mod(x, 48)] = { tone, ends: ['s', go > 0 ? 'e' : 'w'] }; for (let i = 1; i < long; i++) map[y][mod(x + go * i, 48)] = { tone, ends: ['w', 'e'] }; x += go * long; map[y][mod(x, 48)] = { tone, ends: [go > 0 ? 'w' : 'e', 'n'] }; y++; continue; } } map[y][mod(x, 48)] = { tone, ends: ['s', 'n'] }; y++; } };
    let last = -1; for (let x = r.int(0, 2); x < 47;) { const tone = r.pick([0, 0, 1, 2].filter((t) => t !== last)), wide = tone === 0 ? r.pick([1, 2, 2, 3]) : r.pick([1, 1, 2]); last = tone; range(wide, (i) => run(x + i, tone)); x += wide + r.pick([1, 1, 2, 3]); }
    const pipes = new Sheet(); map.forEach((row, y) => row.forEach((c, x) => { if (c) { const a = y * ROW - top, b = a + ROW, o = x * COL; pipes.face([at(a, o), at(a, o + COL), at(b, o + COL), at(b, o)], { color: c.tone, line: 'line', euler: [true, false, true, false] }); } }));
    const tube = (pal) => { const t = byLight(pal), ink = pal.tones; return (p) => { const y = Math.floor((p.lat + top) / ROW), x = Math.floor(p.lon / COL), c = map[y]?.[x]; if (!c) return shade(t[0], 0.4); const u = (p.lon % COL) / COL, v = mod(p.lat + top, ROW) / ROW, e = c.ends, corner = e.includes('n') || e.includes('s') ? (e.includes('e') ? 1 : e.includes('w') ? 0 : null) : null; const k = corner != null ? Math.hypot(u - corner, v - (e.includes('n') ? 1 : 0)) : e.includes('w') ? 1 - v : u, round = Math.sqrt(Math.max(0, 1 - ((k - 0.4) / 0.72) ** 2)), base = ink[c.tone]; const joint = corner == null && (e.includes('w') ? u : v) < 0.2 && (x + y) % 3 === 0; return k > 1.02 ? shade(base, 0.3) : joint ? mix(base, WHITE, 0.45) : k > 0.2 && k < 0.45 ? mix(base, WHITE, 0.35) : shade(base, 0.35 + 0.7 * round); }; };
    // 钢架：一格一个叉
    const steel = new Sheet(), rows = [-45, -15, 15, 45]; const P = (y, i) => steel.node(at(y, i * 15));
    rows.forEach((y, k) => range(24, (i) => { steel.line(P(y, i), P(y, i + 1), { euler: true, color: 'line' }); if (k < 3) { steel.line(P(y, i), P(rows[k + 1], i), { color: 'line' }); if ((i + k * 2) % 3 === 0) { const c = steel.node(at(y + 15, i * 15 + 7.5)); for (const [a, b] of [[y, i], [y, i + 1], [rows[k + 1], i], [rows[k + 1], i + 1]]) steel.line(c, P(a, b), { color: 'line' }); } } }));
    // 扶梯：平一段、斜一段，正面、背面各一条
    const stairs = new Sheet(), climb = [[-108, -45]]; range(6, () => { const [x, y] = climb.at(-1); climb.push([x + 24, y + 15], [x + 36, y + 15]); }); const H = 3.6, path = climb.flatMap(([x, y], i) => (i && climb[i - 1][1] !== y ? [[(x + climb[i - 1][0]) / 2, (y + climb[i - 1][1]) / 2], [x, y]] : [[x, y]])), mid = (x) => { const i = path.findIndex(([a]) => a >= x); return i < 1 ? null : lerp(path[i - 1][1], path[i][1], (x - path[i - 1][0]) / (path[i][0] - path[i - 1][0])); };
    for (const o of [0, 180]) ribbon(stairs, path.map(([x, y]) => [FRONT + o + x, y, H]), 0);
    const stair = (pal) => { const red = pal.real ? [226, 38, 40] : mix(byLight(pal)[1], [226, 38, 40], 0.5); return (p) => { for (const o of [0, 180]) { const x = gapOf(p.lon, FRONT + o), y = mid(x); if (y == null || Math.abs(p.lat - y) > H + 1.6) continue; const v = (p.lat - y) / H; return v < -0.15 ? shade(red, v < -0.6 ? 0.75 : 1) : v > 0.62 ? red : p.col % 5 === 0 ? red : p.col % 7 === 3 ? INK : [206, 228, 238]; } return red; }; };
    const house = (pal) => { const [dark] = byLight(pal), glass = mix(shade(dark, 0.4), [40, 60, 84], 0.4), arts = [...pal.tones, pal.real ? [226, 38, 40] : pal.line]; return (p) => { const y = mod(p.lat + 90, 15), k = Math.floor((p.lat + 90) / 15), o = Math.floor((p.lon * 240) / 360), cell = Math.floor(o / 8), h = mod(cell * 37 + k * 101, 17), u = o % 8; if (y < 1.5) return [226, 228, 230]; if (y > 13.5) return shade(glass, 0.6); if (h < 9) return y > 5.5 && y < 11 && u > 1 && u < 6 ? arts[h % 4] : y < 6 && h % 3 === 0 && u === 3 ? INK : glow([255, 226, 170]); return mix(glass, [120, 160, 190], y / 30); }; };
    const a = plain(pipes, lat), b = plain(steel, lat), c = plain(stairs, lat), d = globe(lat);
    return a && b && c && d && [{ ...easel(d, house, { rim: () => [120, 130, 140] }), ratio: 0.74 }, { ...easel(a, tube, { dim: 0.6 }), ratio: 0.86 }, { ratio: 0.94, sheet: b, colors: (p) => () => [...p.line, 255] }, { ...easel(c, stair, { rim: (pal) => (pal.real ? [196, 30, 34] : shade(mix(byLight(pal)[1], [226, 38, 40], 0.5), 0.8)) }), ratio: 1 }];
  } },
  { id: 'pbgris', name: '立体早餐', lat: 75, bare: true, tight: 1.12, hues: [
    { line: [60, 40, 26], tones: [[58, 94, 134], [186, 128, 66], [238, 226, 198]] },
    { line: [44, 40, 34], tones: [[44, 92, 78], [172, 112, 62], [236, 222, 190]] },
  ], make(r, lat) {
    // 立体派把一样东西的好几个面同时摆出来。这里真把它们拆成一张一张的板，每层挂几张，各转各的，桌上的东西就一直在错开、重合
    const n = noise(r), core = globe(lat), key = r.num(0, 9), way = r.pick([1, -1]);
    const plan = [ // 每层 [往上, 往右, 半宽, 半高, 歪几度, 画什么]
      [[20, -20, 31, 32, 5, 'window'], [-8, 118, 27, 30, -14, 'wood'], [6, 232, 30, 30, 8, 'paper']],
      [[-20, -26, 28, 23, 20, 'cloth'], [12, 72, 28, 28, 14, 'wood'], [14, 156, 28, 28, 16, 'cloth'], [-10, 242, 27, 24, -10, 'window']],
      [[30, 34, 26, 26, 24, 'red'], [-33, 6, 25, 15, -4, 'cup'], [-10, 110, 26, 21, 8, 'cloth'], [-10, 206, 26, 25, -8, 'mill']],
      [[-3, 30, 25, 24, -7, 'paper'], [-24, 136, 26, 18, 10, 'cup'], [20, 250, 26, 26, 20, 'red']],
      [[4, -13, 17, 25, 8, 'mill'], [12, 190, 18, 25, 12, 'window']],
    ].map((l) => l.map(([y, x, w, h, a, what]) => ({ c: at(y - 5 + r.num(-3, 3), FRONT + x * way + r.num(-4, 4)), w, h, a: a * way + r.num(-4, 4), what, skew: r.num(-0.2, 0.2), cut: r.odds(0.5) ? 1 : -1 })));
    const put = (s, q) => { if (q.what === 'red') { const [A, B, C, D, E, F] = [[-1, -0.7], [0, -0.8], [1, -0.9], [0.55, 0.1], [0.1, 1], [-0.45, 0.15]].map(([u, v]) => walk(q.c, Math.atan2(v * q.h, u * q.w) / RAD + q.a, Math.hypot(u * q.w, v * q.h))); for (const f of [[A, B, F], [B, C, D], [F, D, E], [B, D, F]]) s.face(f, { color: 0, line: 'line' }); return; } const m = Math.ceil((q.w * 2) / 22), k = Math.ceil((q.h * 2) / 22), P = (i, j) => { const u = (2 * i) / m - 1, v = (2 * j) / k - 1, x = u * q.w * (1 + q.skew * v), y = v * q.h * (1 + q.skew * 0.8 * u * q.cut); return walk(q.c, Math.atan2(y, x) / RAD + q.a, Math.hypot(x, y)); }; for (let i = 0; i < m; i++) for (let j = 0; j < k; j++) s.face([P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)], { color: 0, line: 'line' }); };
    const ink = (pal) => { const [dark, mid, pale] = byLight(pal), T = pal.real; return { wood: mid, vein: shade(mid, 0.66), dark: shade(mid, 0.4), sky: T ? [104, 158, 206] : mix(dark, WHITE, 0.45), cloth: mix(pale, WHITE, 0.35), fold: mix(pale, dark, 0.3), paper: pale, cool: dark, red: T ? [132, 34, 36] : shade(mix(mid, dark, 0.4), 0.8), black: T ? [26, 24, 26] : shade(dark, 0.3) }; };
    // 0 黑 1 木 2 深木 3 白 4 影子 5 冷色 6 红
    const box = (...p) => p.flatMap((q) => [q, q]);
    const mill = sketch([{ p: box([-11, -21], [11, -21], [11, -3], [-11, -3]), tone: 0 }, { p: box([-9.6, -19.6], [4, -19.6], [4, -4.4], [-9.6, -4.4]), tone: 1 }, { p: box([4, -19.6], [9.6, -19.6], [9.6, -4.4], [4, -4.4]), tone: 2 }, { p: box([-7, -16], [1.6, -16], [1.6, -9], [-7, -9]), tone: 2 }, { p: range(7, (i) => [-2.7 + 1.7 * Math.cos(i * 51 * RAD), -12.5 + 1.7 * Math.sin(i * 51 * RAD)]), tone: 3 }, { p: [[-10, -3], [-8, 5], [0, 9], [8, 5], [10, -3]], tone: 0 }, { p: [[-8.4, -3], [-6.6, 4], [0, 7.4], [0.6, 7], [0.6, -3]], tone: 3 }, { p: [[0.6, -3], [0.6, 7], [6.6, 4], [8.4, -3]], tone: 5 }, { p: [[0, 7], [-1, 14], [5, 18], [11, 16]], wide: 2.6, tone: 0 }, { p: range(8, (i) => [11 + 3.4 * Math.cos(i * 45 * RAD), 16.6 + 3.4 * Math.sin(i * 45 * RAD)]), tone: 6 }]);
    const cup = sketch([{ p: range(12, (i) => [13 * Math.cos(i * 30 * RAD), -3 + 5.6 * Math.sin(i * 30 * RAD)]), tone: 0 }, { p: range(12, (i) => [12 * Math.cos(i * 30 * RAD), -3 + 4.8 * Math.sin(i * 30 * RAD)]), tone: 3 }, { p: [[7, 2], [12, 3], [11, -2], [6, -2]], wide: 1.8, tone: 0 }, { p: [[-7.4, 5], [-5.4, -4], [5.4, -4], [7.4, 5]], tone: 5 }, { p: [[-7.4, 5], [-5.4, -4], [0, -5], [0, 5]], tone: 3 }, { p: range(10, (i) => [7.4 * Math.cos(i * 36 * RAD), 5 + 2.4 * Math.sin(i * 36 * RAD)]), tone: 0 }, { p: range(10, (i) => [6 * Math.cos(i * 36 * RAD), 5 + 1.4 * Math.sin(i * 36 * RAD)]), tone: 2 }]);
    const TITLE = ['..#.###.#.#.##..#..#..#..#..', '..#.#.#.#.#.#.#.##.#.#.#.#..', '..#.#.#.#.#.##..#.##.###.#..', '#.#.#.#.#.#.#.#.#..#.#.#.#..', '.#..###.###.#.#.#..#.#.#.###'];
    const skin = (what, c, x, y, p, w, h) => {
      const tones = [c.black, c.wood, c.dark, c.cloth, c.fold, c.cool, c.red], grain = Math.sin(x * 1.5 + 5 * n(x / 14 + key, y / 40, 3, 2) + 9 * n(x / 30, y / 50 + key, 1)) > 0.5;
      if (what === 'wood' || what === 'mill') { const base = grain ? c.vein : c.wood; return what === 'mill' ? mill(x, y, x < -2 + y * 0.3 ? mix(c.cloth, c.wood, grain ? 0.5 : 0.32) : c.cool, tones) : base; }
      if (what === 'window') { const f = Math.min(w - Math.abs(x), h - Math.abs(y)); return f < 3 || Math.abs(x) < 1.3 || Math.abs(y - 6) < 1.3 ? (x > 0 ? c.cloth : c.fold) : y < -h * 0.45 ? (Math.floor((x + 90) / 3) % 2 ? c.black : c.sky) : n(x / 16 + key, y / 9, 0) > 0.2 ? c.cloth : shade(c.sky, 1 + y / 120); }
      if (what === 'paper') { const X = Math.floor((x + w - 3) / 2.1), Y = Math.floor((h - 3 - y) / 2.4); if (Y >= 0 && Y < 5) return TITLE[Y][X] === '#' ? c.black : c.paper; return Y > 6 && Y % 2 === 0 && X % 11 < 9 && X >= 0 ? mix(c.paper, c.black, 0.55) : c.paper; }
      if (what === 'red') return x * 0.8 + y > 4 ? shade(c.red, 1.35) : c.red;
      const base = Math.abs(mod(x + y * 0.3 + 40, 15) - 7.5) < 1 ? c.fold : (Math.floor((x + y * 0.3 + 40) / 15) % 2 ? c.cloth : shade(c.cloth, 0.94)); return what === 'cup' ? cup(x / 1.25, y / 1.25, base, tones) : base;
    };
    const boards = plan.map((l) => { const s = new Sheet(); l.forEach((q) => put(s, q)); return plain(s, lat); });
    const show = (l) => { const eyes = l.map((q) => local(latOf(q.c), lonOf(q.c))); return (pal) => { const c = ink(pal); return (p) => { let best = null; eyes.forEach((e, i) => { const [a, b] = e(p), d = Math.hypot(a, b); if (!best || d < best.d) best = { d, a, b, i }; }); const q = l[best.i], co = Math.cos(q.a * RAD), si = Math.sin(q.a * RAD); const x = best.a * co + best.b * si, y = best.b * co - best.a * si, near = Math.min(x + q.w * (1 + q.skew * (y / q.h)), y + q.h); return near < 2.6 && q.what !== 'red' ? shade(skin(q.what, c, x, y, p, q.w, q.h), 0.6) : skin(q.what, c, x, y, p, q.w, q.h); }; }; };
    // 垫在最里面的是桌子：木头、黑、冷色几大片斜着切开
    const table = (pal) => { const c = ink(pal); return (p) => { const v = p.x * 0.62 + p.y * 0.7 - p.z * 0.3, u = p.x * 0.5 - p.y * 0.3 + p.z * 0.8, k = mod(Math.floor(v * 2.6) * 3 + Math.floor(u * 1.9) * 2, 5); return [skin('wood', c, p.lon * 1.2 % 360, p.lat, p), c.black, c.cool, c.dark, c.fold][k]; }; };
    return core && boards.every(Boolean) && [{ ...easel(core, table, { rim: (pal) => shade(ink(pal).dark, 0.8) }), ratio: 0.7 }, ...boards.map((sheet, i) => ({ ...easel(sheet, show(plan[i]), { along: true, dim: 0.7 }), ratio: 0.76 + i * 0.06 }))];
  } },
  { id: 'pbdufy', name: '帆船赛', lat: 60, bare: true, tight: 1.1, hues: [{ line: [24, 34, 74], tones: [[30, 84, 176], [86, 172, 212], [246, 232, 206]] }], make(r, lat) {
    // 杜飞的颜色和线条从来对不齐。干脆分成两层：里面只有颜色，外面只有线，转起来颜色跑得比线快
    const n = noise(r), ball = globe(lat), s = new Sheet(), taken = [];
    // 一笔：先沿着线取一串点，离画过的都够远才落笔
    const draw = (y, x, k, flip, lines) => { const c = at(y, x), put = ([a, b]) => walk(c, Math.atan2(b, a * flip) / RAD, Math.hypot(a, b) * k), all = lines.map((l) => l.map(put)); if (!claim(taken, all)) return false; all.forEach((l) => l.map((q) => s.node(q)).reduce((a, b) => (s.line(a, b, { color: 'line' }), b))); return true; };
    const boats = []; const boat = (y, x, k, flip) => { if (draw(y, x, k, flip, [[[-0.6, -6.6], [-0.6, 14], [11.4, -5.4], [-0.6, -6.6]], [[-5.8, -6.2], [-5.4, 7], [-13.6, -5.2], [-5.8, -6.2]], [[-13.4, -11], [12, -10.6], [8, -16], [-9, -16], [-13.4, -11]]])) boats.push({ k, flip, hue: r.int(0, 5), to: local(y - r.num(2, 4), x + r.pick([-1, 1]) * r.num(5, 7), 32) }); };
    const way = r.pick([1, -1]); boat(r.num(2, 8), FRONT - 16 * way, r.num(1.2, 1.36), way); boat(-20, FRONT + 24 * way, 1.05, -way); range(90, () => boat(r.num(-34, 16), r.num(0, 360), r.num(0.95, 1.25), r.pick([1, -1])));
    range(260, () => draw(r.num(-54, 2), r.num(0, 360), 1, 1, [[[-7.4, -1.6], [-3.7, 1.8], [0, -1.6], [3.7, 1.8], [7.4, -1.6]]])); range(50, () => draw(r.num(26, 54), r.num(0, 360), 1, 1, [[[-7, 2.6], [-3, 4.6], [0, 0.6], [3, 4.6], [7, 2.6]]]));
    const sheet = plain(s, lat), sails = sketch([{ p: [[-3, -9], [-2, 15], [13, -7]], tone: 0 }, { p: [[-6, -8], [-5, 8], [-15, -7]], tone: 1 }, { p: [[-14, -10], [13, -9], [9, -16], [-10, -16]], tone: 2 }]);
    const wash = (pal) => { const [dark, mid, pale] = byLight(pal), T = pal.real, gay = T ? [[238, 78, 58], [250, 204, 70], [244, 150, 176], [40, 146, 104], [252, 246, 232], [120, 70, 150]] : [mid, pale, mix(mid, WHITE, 0.5), mix(dark, mid, 0.5), WHITE, shade(dark, 0.7)]; return (p) => { const a = n(p.x * 2.2, p.y * 6, p.z * 2.2, 2), b = n(p.x * 5, p.y * 12 + 7, p.z * 5, 2), shore = 20 + 5 * n(p.x * 2, 1, p.z * 2); let c = p.lat > shore ? ramp([mix(mid, WHITE, 0.25), mix(mid, WHITE, 0.6), pale], 0.45 + a) : ramp([shade(dark, 0.72), dark, mix(dark, mid, 0.5), mid, mix(mid, WHITE, 0.4)], 0.42 + 0.9 * a + 0.35 * b); if (p.lat > shore && p.lat < shore + 7 + 6 * n(p.x * 4, 2, p.z * 4)) c = T ? mix([64, 150, 96], [170, 196, 90], 0.5 + b * 1.4) : mix(dark, pale, 0.4); for (const f of boats) { const q = f.to(p); if (q) c = sails((q[0] * f.flip) / f.k, q[1] / f.k, c, [gay[4], gay[f.hue], gay[(f.hue + 1) % 6]]); } return c; }; };
    return ball && sheet && [{ ...easel(ball, wash, { rim: (pal) => mix(byLight(pal)[0], byLight(pal)[1], 0.5) }), ratio: 0.9 }, { ratio: 1, sheet, colors: (pal) => () => byte(pal.real ? pal.line : shade(byLight(pal)[0], 0.4)) }];
  } },
  { id: 'pbheads', name: '石像点灯', lat: 30, bare: true, tight: 1.1, hues: [
    { line: [104, 92, 74], tones: [[122, 102, 78], [206, 188, 154], [250, 238, 208]] },
    { line: [84, 84, 80], tones: [[98, 98, 94], [178, 176, 168], [236, 232, 220]] },
  ], make(r, lat) {
    // 莫迪利亚尼的石头人像，长脖子、长鼻子、没有眼珠。夜里他在每个头顶上点一根蜡烛
    const n = noise(r), many = 7, big = lat >= 45 ? 1.46 : 1;
    const ring = (m, k) => { const s = new Sheet(); range(m, (i) => { const o = FRONT + (i * 360) / m, P = (x, y) => at(y * k, o + (x * k) / Math.cos(y * k * RAD)), rows = [[-22.4, 3.6], [-14, 3.4], [-8.6, 5.4], [-1.6, 7.2], [6.4, 7.7], [13, 6.4], [18.6, 2.5], [23.6, 2.5]]; for (let j = 1; j < rows.length; j++) { const [a, u] = rows[j - 1], [b, v] = rows[j]; s.face([P(-u, a), P(u, a), P(v, b), P(-v, b)], { color: 0, line: 'line' }); } s.face([P(-2.5, 23.6), P(2.5, 23.6), P(0, 29.6)], { color: 1, line: 'line' }); s.face([P(-9.4, -29.4), P(0, -29.4), P(9.4, -29.4), P(9.4, -22.4), P(3.6, -22.4), P(-3.6, -22.4), P(-9.4, -22.4)], { color: 0, line: 'line' }); }); return plain(s, lat); };
    // 0 石头 1 亮 2 暗 3 最深
    const looks = range(many, () => { const e = r.num(4.6, 6.2), m = r.num(-10.2, -9), w = r.num(1.8, 2.6), t = r.int(0, 2); return sketch([
      { p: [[1.2, 10.4], [1.2, -5.4], [2.5, -6.2], [3, 0], [2.6, 8]], tone: 2 }, { p: [[-0.2, 11], [-0.3, -5.6]], wide: 1.9, tone: 1 }, { p: [[-1.8, -6.2], [2.2, -6.2]], wide: 1.2, tone: 2 },
      ...[-1, 1].flatMap((v) => [{ p: [[v * 1, 10.6], [v * 3.4, e + 3.6], [v * 6.2, e + 2.4]], wide: 1.4, tone: 2 }, { p: [[v * 2, e], [v * 4.3, e + 1.7], [v * 6.3, e + 0.2], [v * 4.4, e - 1.5]], tone: 3 }, { p: [[v * 3.2, e], [v * 4.3, e + 0.5], [v * 5.4, e], [v * 4.4, e - 0.4]], tone: 0 }]),
      { p: [[-w, m], [0, m + 0.6], [w, m]], wide: 1.6, tone: 3 }, ...(t ? [{ p: [[-8, 13.6], [0, 14.8], [8, 13.6]], wide: 1.4, tone: 2 }] : []), ...(t > 1 ? range(6, (i) => ({ p: [[-6 + i * 2.4, 15.4], [-4.4 + i * 1.8, 18]], wide: 1, tone: 2 })) : []),
    ]); });
    const stone = (m, d) => (pal) => { const [dark, mid, pale] = byLight(pal), tones = [mid, pale, dark, shade(dark, 0.45)].map((c) => shade(c, d)), fire = pal.real ? [255, 190, 70] : mix(pale, [255, 180, 60], 0.5); return (p) => { const i = Math.floor(mod(p.lon - FRONT + 180 / m, 360) / (360 / m)), x = ((mod(p.lon - FRONT + 180 / m, 360 / m) - 180 / m) * Math.cos(p.lat * RAD)) / big, y = p.lat / big; if (y > 23.6) return glow(mix(fire, WHITE, 0.45)); if (y > 18.6) return tones[1]; const g = n(p.x * 22, p.y * 22, p.z * 22, 2), lit = 0.5 + 0.5 * Math.max(-1, Math.min(1, (y - 2) / 20)) - x * 0.03; const base = shade(mix(mix(tones[2], tones[0], 0.72), mix(tones[0], tones[1], 0.55), lit), 1 + 0.16 * g); if (y < -22.4) return shade(base, y > -23.9 ? 1.15 : 0.78 + (g > 0.2 ? 0.2 : 0)); return looks[i % many](x, y, base, tones); }; };
    const o = r.num(3, 7), tip = spin([Math.sin(FRONT * RAD), 0, -Math.cos(FRONT * RAD)], o), A = ring(many, big);
    return A && [{ ...easel(A, stone(many, 0.82), { along: true, dim: 0.75 }), ratio: 0.66, rot: chain(tip, spin([0, 1, 0], 180 / many)) }, { ...easel(A, stone(many, 1), { along: true, dim: 0.75 }), ratio: 1, rot: tip }];
  } },
  { id: 'pbsea', name: '海和天', lat: 60, bare: true, tight: 1.12, hues: [
    { line: [70, 130, 180], tones: [[36, 112, 176], [72, 164, 196], [250, 250, 244]] },
    { line: [60, 130, 150], tones: [[40, 128, 160], [104, 184, 190], [250, 248, 238]] },
  ], make(r, lat) {
    // 马蒂斯想起去过的塔希提：用白信纸剪出海里和天上的东西，贴在蓝格子上。海铺在里面，天上的鸟剪下来在外面一层飞
    const n = noise(r), ball = globe(lat), s = new Sheet(), key = r.int(0, 9);
    const disk = (x, y, a, b = a, m = 8) => range(m, (i) => [x + a * Math.cos((i * 2 * Math.PI) / m), y + b * Math.sin((i * 2 * Math.PI) / m)]);
    // 白的一片片：鱼、水母、海藻、珊瑚、海星。0 白 1 底下的蓝
    const things = [
      [{ p: [[-13, 1], [-6, 6.4], [3, 5.4], [9, 0.4], [15, 6], [14, -6], [9, -0.4], [2, -5.4], [-6, -5]], tone: 0 }, { p: disk(-8.4, 1.6, 1.2), tone: 1 }, { p: [[-3.6, 4], [-2, 0], [-3.6, -3.6]], wide: 1.3, tone: 1 }],
      [{ p: [[-10, 2], [-8, 9], [0, 12.6], [8, 9], [10, 2], [6, 4], [3, 1.4], [0, 4], [-3, 1.4], [-6, 4]], tone: 0 }, ...[-7, -3.4, 0, 3.4, 7].map((x, i) => ({ p: [[x, 4], [x + (i % 2 ? 2 : -2), -3], [x + (i % 2 ? -1.6 : 1.6), -9], [x, -14 + (i % 3) * 2]], wide: 1.7, tone: 0 }))],
      [{ p: [[0, -17], [1, -6], [0, 6], [1, 17]], wide: 2.8, tone: 0 }, ...range(5, (i) => [-1, 1].map((v) => ({ p: [[0, -13 + i * 6], [v * 5, -10 + i * 6], [v * (10 - i * 1.1), -5 + i * 6]], wide: 3.4, tone: 0 }))).flat()],
      [{ p: range(10, (i) => { const d = i % 2 ? 4.6 : 12; return [d * Math.sin(i * 36 * RAD), d * Math.cos(i * 36 * RAD)]; }), tone: 0 }, { p: disk(0, 0, 1.6), tone: 1 }],
      [{ p: [[0, -14], [0, -4], [-7, 4], [-9, 13]], wide: 3.2, tone: 0 }, { p: [[0, -5], [6, 3], [5, 13]], wide: 3.2, tone: 0 }, { p: [[-5, 2], [-13, 4], [-15, 10]], wide: 3, tone: 0 }, { p: [[5, 2], [12, 4], [13, 9]], wide: 3, tone: 0 }, { p: [[-1, 1], [-1, 12]], wide: 3, tone: 0 }],
    ].map((l) => sketch(l));
    const spots = []; range(500, () => { const y = r.num(-60, 56), c = at(y, r.num(0, 360)); if (spots.every((q) => q.c[0] * c[0] + q.c[1] * c[1] + q.c[2] * c[2] < Math.cos(40 * RAD))) spots.push({ c, to: local(latOf(c), lonOf(c), 30), pic: (spots.length + key) % 5, a: r.num(-0.6, 0.6), k: r.num(1.3, 1.6), flip: r.pick([1, -1]) }); });
    const water = (pal) => { const [dark, mid, pale] = byLight(pal), blues = [dark, mid, mix(dark, mid, 0.45), mix(dark, mid, 0.75)], tones = [mix(pale, WHITE, 0.4), dark]; return (p) => { const row = Math.floor((p.lat + 90) / 18), wide = 22.5, col = Math.floor(mod(p.lon + (row % 2) * 4, 360) / wide), c = shade(blues[(row + col) % 2 ? 0 : 1 + ((col * 7 + row * 3) % 3 === 0 ? 2 : 0)], 1 + 0.06 * n(p.x * 8, p.y * 8, p.z * 8, 2)); for (const f of spots) { const q = f.to(p); if (!q) continue; const co = Math.cos(f.a), si = Math.sin(f.a); return things[f.pic](((q[0] * co + q[1] * si) * f.flip) / f.k, (q[1] * co - q[0] * si) / f.k, c, tones); } return c; }; };
    // 鸟：一剪刀一只
    const taken = [], wings = [[[14, 0], [6, 3.4], [-6, 2.9], [-6, -2.9], [6, -3.4]], [[6, 3.4], [2, 12], [-6, 21], [-8, 11], [-6, 2.9]], [[6, -3.4], [3, -11], [-2, -19], [-7, -10], [-6, -2.9]], [[-6, 2.9], [-16, 5.4], [-11.6, 0], [-16, -5.4], [-6, -2.9]]];
    const bird = (y, x, a, k, f) => { const c = at(y, x), all = wings.map((w) => w.map(([u, v]) => walk(c, Math.atan2(v * f, u) / RAD + a, Math.hypot(u, v) * k))); if (claim(taken, all.map((w) => [...w, w[0]]))) all.forEach((w) => s.face(w, { color: 0, line: 'line' })); };
    bird(26, FRONT - 24, 20, 1.1, 1); bird(-6, FRONT + 30, -30, 1, -1); range(120, () => bird(r.num(-36, 38), r.num(0, 360), r.num(-50, 50), r.num(0.95, 1.1), r.pick([1, -1])));
    const sky = plain(s, lat);
    return ball && sky && [{ ...easel(ball, water, { rim: (pal) => mix(byLight(pal)[0], byLight(pal)[1], 0.3) }), ratio: 0.86 }, { ratio: 1, sheet: sky, cells: (pal) => paint((p) => shade(mix(byLight(pal)[2], WHITE, 0.4), 1 - 0.05 * Math.abs(n(p.x * 5, p.y * 5, p.z * 5)))), colors: (pal) => (t) => byte(t === 'line' ? mix(byLight(pal)[0], byLight(pal)[2], 0.72) : mix(byLight(pal)[2], WHITE, 0.4)) }];
  } },
  { id: 'pbtiger', name: '雨林虎', lat: 75, bare: true, tight: 1.12, hues: [
    { line: [24, 56, 40], tones: [[26, 78, 50], [92, 148, 62], [196, 204, 96]] },
    { line: [20, 44, 44], tones: [[18, 66, 62], [64, 130, 84], [206, 186, 88]] },
  ], make(r, lat) {
    // 卢梭的丛林：叶子一片一片画得清清楚楚，一层压一层。老虎蹲在最里面，外面几层叶子各转各的，转开一条缝它就露出来
    const n = noise(r), sky = globe(lat), way = r.pick([1, -1]), eye = local(-3, FRONT - 14 * way + r.num(-3, 3)), bolt = range(3, (i) => ({ lon: FRONT + [58, 150, -110][i] + r.num(-14, 14), kink: range(7, () => r.num(-6, 6)) }));
    // 0 毛 1 黑纹 2 白 3 眼睛 4 嘴里的红 5 深一点的毛
    const tiger = sketch([
      { p: [[-36, 4], [-48, 6], [-54, 16], [-49, 26], [-42, 25]], wide: 6, tone: 0 }, ...[[-44, 4], [-52, 11], [-53, 20], [-46, 26]].map(([x, y]) => ({ p: [[x - 2.6, y - 2], [x + 2.6, y + 2]], wide: 1.8, tone: 1 })),
      { p: [[-40, 8], [-34, 17], [-20, 21], [-4, 18], [8, 16], [16, 6], [14, -8], [6, -14], [-14, -13], [-22, -8], [-30, -15], [-42, -15], [-43, -4]], tone: 0 },
      { p: [[-14, -13], [6, -14], [10, -9], [-2, -6], [-14, -8]], tone: 2 },
      { p: [[-42, -16], [-28, -16], [-22, -14], [-27, -9], [-36, -8]], tone: 0 }, { p: [[4, -6], [10, -15], [22, -19]], wide: 7.5, tone: 0 }, { p: [[20, -8], [30, -14], [40, -16]], wide: 7, tone: 0 },
      ...[[-35, 15, -33, 2], [-29, 19, -28, 5], [-22, 20.6, -20, 6], [-15, 20.4, -12, 5], [-8, 19, -4, 4], [-1, 17.4, 2, 6], [-40, 4, -34, -4], [-38, -4, -30, -9], [-26, 0, -22, -7]].map(([a, b, c, d], i) => ({ p: [[a, b], [(a + c) / 2 + (i % 2 ? 1.6 : -1.6), (b + d) / 2], [c, d]], wide: 2.1, tone: 1 })), ...[[8, -10], [14, -14], [28, -10], [34, -13]].map(([x, y]) => ({ p: [[x - 1.4, y - 3], [x + 1.8, y + 3]], wide: 1.7, tone: 1 })),
      ...[ // 脸：离得最近，画大一圈
        { p: [[9, 21], [6, 30], [14, 30], [18, 23]], tone: 0 }, { p: [[31, 23], [35, 30], [42, 29], [40, 20]], tone: 0 }, { p: [[10, 23], [9, 28], [14, 27]], tone: 1 }, { p: [[35, 23], [38, 28], [39, 25]], tone: 1 },
        { p: [[24, 26], [35, 23], [40, 14], [39, 3], [33, -6], [24, -9], [15, -6], [9, 3], [8, 14], [13, 23]], tone: 0 },
        { p: [[24, 7], [34, 5], [38, -1], [31, -7], [24, -8.6], [17, -7], [10, -1], [14, 5]], tone: 2 },
        ...[16.6, 31.4].flatMap((x) => [{ p: range(9, (i) => [x + 5 * Math.cos(i * 40 * RAD), 13.6 + 4.6 * Math.sin(i * 40 * RAD)]), tone: 1 }, { p: range(9, (i) => [x + 3.8 * Math.cos(i * 40 * RAD), 13.6 + 3.5 * Math.sin(i * 40 * RAD)]), tone: 3 }, { p: range(7, (i) => [x + (x > 24 ? -0.6 : 0.6) + 1.3 * Math.cos(i * 51 * RAD), 13.2 + 1.5 * Math.sin(i * 51 * RAD)]), tone: 1 }]),
        { p: [[20.4, 8], [27.6, 8], [24, 3.6]], tone: 1 }, { p: [[13.6, 1.4], [24, 2], [34.4, 1.4], [31, -6], [24, -7.6], [17, -6]], tone: 1 }, { p: [[18.6, -3.4], [24, -2], [29.4, -3.4], [24, -6.8]], tone: 4 },
        ...[16.6, 21.4, 26.6, 31.4].map((x) => ({ p: [[x - 1.9, 1.9], [x + 1.9, 1.9], [x, -2.8]], tone: 2 })), ...[24, 24].map((x) => ({ p: [[x - 1.4, 24.4], [x + 1.4, 24.4], [x, 18]], tone: 1 })),
        ...[[18.6, 24.6, 20.6, 20], [29.4, 24.6, 27.4, 20], [8.6, 9, 11.6, 8.4], [9.6, 4.6, 13, 5], [39.4, 9, 36.4, 8.4], [38.4, 4.6, 35, 5]].map(([a, b, c, d]) => ({ p: [[a, b], [c, d]], wide: 1.8, tone: 1 })),
      ].map((q) => ({ ...q, wide: q.wide && q.wide * 1.2, p: q.p.map(([x, y]) => [24 + (x - 24) * 1.24, 9 + (y - 9) * 1.24]) })),
    ]);
    const wood = range(26, (i) => ({ lon: (i * 360) / 26 + r.num(-4, 4), top: r.num(8, 36), wide: r.num(9, 15), tone: r.int(0, 2) }));
    const draw = (pal) => {
      const [dark, mid, pale] = byLight(pal), gold = pal.real ? [232, 160, 54] : mix(pale, [240, 150, 50], 0.4), tones = [gold, INK, [248, 240, 220], glow([255, 236, 120]), [196, 52, 44]], grey = pal.real ? [[118, 134, 140], [160, 174, 172], [198, 204, 190]] : [mix(dark, WHITE, 0.35), mix(mid, WHITE, 0.45), mix(pale, WHITE, 0.5)];
      return (p) => {
        const far = -18 + 26 * Math.abs(n(p.x * 3, 4, p.z * 3, 2)) + 7 * Math.abs(mod(p.lon, 9) - 4.5) / 4.5, cloud = n(p.x * 2, p.y * 4, p.z * 2, 2);
        let c = p.lat < far ? (mod(p.lon + p.lat * 0.5, 7) < 1.6 ? shade(dark, 0.75) : shade(dark, 0.5)) : ramp(grey, 0.5 + cloud * 0.9);
        for (const b of bolt) if (p.lat > 14 && p.lat < 66) { const k = (66 - p.lat) / 8, i = Math.floor(k), x = b.lon + lerp(b.kink[i % 7], b.kink[(i + 1) % 7], k - i); if (Math.abs(gapOf(p.lon, x)) * Math.cos(p.lat * RAD) < 1.3) c = glow([255, 252, 226]); }
        // 远处一丛丛大叶子，再下来是老虎，最后斜着刷一层银灰的雨
        for (const w of wood) { const x = gapOf(p.lon, w.lon) * Math.cos(p.lat * RAD), t = (w.top - p.lat) / 46; if (t > 0 && t < 1.6 && Math.abs(x) < w.wide * Math.sin(Math.PI * Math.min(1, t * 0.62 + 0.05)) ** 0.8) c = Math.abs(x) < 0.8 ? shade(dark, 0.5) : shade([dark, mix(dark, mid, 0.5), mix(dark, mid, 0.25)][w.tone], x > 0 ? 0.72 : 0.95); }
        const q = eye(p); if (Math.hypot(q[0], q[1]) < 80) c = tiger((q[0] * way) / 1.14, q[1] / 1.14, c, tones);
        return mod(p.lon * Math.cos(p.lat * RAD) + p.lat * 0.55, 6) < 1.2 && c[3] == null ? mix(c, grey[2], 0.2) : c;
      };
    };
    // 四种叶子，从里到外：扇棕、阔叶、剑叶、弯草。外面的矮，里面的高
    const top = Math.min(lat, 75), low = -Math.min(lat - 3, 72), S = range(4, () => new Sheet()), few = r.pick([7, 8]), lean = r.pick([1, -1]);
    for (let i = 0; i < 5; i++) { // 扇棕：一根杆，顶上一把锯齿扇子
      const o = FRONT + way * (66 + i * 72) + r.num(-5, 5), y = [18, -8, 22, 8, -27][i] + r.num(-4, 4), hub = at(y, o), tips = 9, a0 = -20, span = 220 / (tips - 1), P = (k, d) => walk(hub, a0 + k * span, d);
      for (let k = 0; k < tips; k++) S[0].face([hub, P(k - 0.5, 11), P(k, 24), P(k + 0.5, 11)], { color: k % 2 ? 'mid' : 'pale', line: 'line' });
      const m = Math.ceil((y - low) / 14); leaf(S[0], range(m + 1, (j) => [o, lerp(low, y, j / m), j && j < m ? 4.4 : 0]), ['dark', 'mid']);
    }
    for (let i = 0; i < few; i++) { const o = FRONT + way * (-58 + (i * 360) / few) - lean * 6, tall = i === 1 || i === 2 ? r.num(-26, -19) : i % 2 ? r.num(0, 12) : r.num(26, 38), bend = r.num(8, 14) * lean, k = 6; leaf(S[1], range(k + 1, (j) => { const t = j / k; return [o + bend * t * t, low + (tall - low) * t, j && j < k ? [0, 5.4, 7.6, 9, 8.6, 6][j] : 0]; }), lean > 0 ? ['dark', 'mid'] : ['mid', 'dark']); }
    for (let i = 0; i < 12; i++) { const o = FRONT + 15 + i * 30, tall = i < 1 || i > 10 ? r.num(-32, -24) : [r.num(2, 14), r.num(-20, -12), r.num(-8, 2)][i % 3], k = 5, bend = -lean * r.num(0, 6); leaf(S[2], range(k + 1, (j) => { const t = j / k; return [o + bend * t * t, low + (tall - low) * t, j && j < k ? [0, 4.4, 4.9, 4.9, 4.4][j] : 0]; }), i % 3 === 1 ? ['pale', 'mid'] : ['mid', 'dark']); }
    for (let i = 0; i < 9; i++) { const o = FRONT + way * (-20 + i * 40), tall = i < 2 ? r.num(-30, -22) : r.num(-24, -8), k = 5, bend = lean * r.num(12, 20); leaf(S[3], range(k + 1, (j) => { const t = j / k; return [o + bend * t ** 2.2, low + (tall - low) * t, j && j < k ? [0, 4.4, 5, 5, 4.4][j] : 0]; }), i % 3 ? ['pale', 'mid'] : ['rust', 'pale']); }
    const paintLeaf = (d) => (pal) => { const [dark, mid, pale] = byLight(pal), ink = { dark: shade(dark, d), mid: shade(mid, d), pale: shade(pale, d), rust: pal.real ? [178, 84, 48] : mix(pale, dark, 0.4), line: shade(dark, 0.45) }; return (t) => byte(ink[t] ?? ink.line); };
    const all = S.map((s) => plain(s, lat));
    return sky && all.every(Boolean) && [{ ...easel(sky, draw, { rim: (pal) => shade(byLight(pal)[0], 0.6) }), ratio: 0.68 }, ...all.map((sheet, i) => ({ ratio: 0.76 + i * 0.08, sheet, colors: paintLeaf(0.78 + i * 0.08) }))];
  } },
  { id: 'pbicarus', name: '伊卡洛斯', lat: 60, bare: true, tight: 1.12, hues: [
    { line: [20, 60, 130], tones: [[22, 92, 178], [252, 214, 44], [18, 16, 22]] }, // 《爵士》第八张：蓝天黑人
    { line: [16, 14, 20], tones: [[20, 18, 24], [252, 214, 44], [240, 238, 230]] }, // 1943 年《伊卡洛斯坠落》：黑底白人，两边是蓝的
  ], make(r, lat) {
    // 一个剪出来的人往下掉，胸口一颗红心。绕着球一共三个，一个比一个歪，球一转就看见他翻着跟头落下去。星星在外面一层自己转
    const n = noise(r), ball = globe(lat), many = 3, way = r.pick([1, -1]), sway = r.num(-7, 7), flip = r.pick([1, -1]), size = r.num(0.84, 0.94), sky = new Sheet();
    const man = sketch([
      { p: range(10, (i) => [2 + 8.4 * Math.cos(i * 36 * RAD) - 1.4 * Math.sin(i * 36 * RAD), 36 + 10 * Math.sin(i * 36 * RAD)]), tone: 0 },
      { p: [[-3, 30], [-5, 25], [-14, 26], [-24, 32], [-33, 40], [-41, 38], [-41, 29], [-32, 21], [-20, 13], [-13, 5], [-10, -6], [-13, -18], [-19, -32], [-22, -44], [-15, -51], [-8, -46], [-4, -32], [1, -22], [7, -32], [13, -45], [22, -49], [26, -41], [21, -26], [14, -12], [11, 0], [13, 9], [22, 11], [33, 17], [42, 18], [46, 10], [39, 3]].slice(0, 27).concat([[41, 26], [31, 27], [19, 24], [8, 25], [7, 30]]), tone: 0 },
      { p: range(9, (i) => [-1 + 3.6 * Math.cos(i * 40 * RAD), 14 + 3.4 * Math.sin(i * 40 * RAD)]), tone: 1 },
    ]);
    const men = range(many, (i) => ({ to: local(0, FRONT + i * 120 + sway, 64), a: way * ([r.num(-4, 16), 66, 140][i]) * RAD + r.num(-0.08, 0.08) }));
    // 星：剪刀随手剪的，长短不齐
    const spots = [[26, -46], [-20, -52], [36, 44], [-30, 38], [4, 66], [38, 104], [-18, 112], [14, 150], [-34, 176], [34, 196], [-6, 228], [30, 262], [-32, 246]].map(([y, x]) => [y + r.num(-5, 5), x * flip + r.num(-6, 6)]);
    const taken = []; for (const [y, x] of spots) { const c = at(y, FRONT + x), k = r.pick([5, 6, 6]), big = r.num(10.5, 14), o = r.num(0, 360), star = range(2 * k, (i) => walk(c, o + (i * 180) / k + (i % 2 ? 0 : r.num(-7, 7)), i % 2 ? big * 0.52 : big * r.num(0.82, 1.1))); if (claim(taken, [[...star, star[0]]])) sky.face(star, { color: 1, line: 'line' }); }
    const pick = (pal) => { const [dark, mid, pale] = byLight(pal); return pal.real ? pal.tones : [mid, pale, shade(dark, 0.4)]; };
    const draw = (pal) => { const [ground, , body] = pick(pal), night = pal.real && ground[2] < 60, blue = [24, 92, 178], red = glow([232, 36, 40]); return (p) => { const o = mod(p.lon - FRONT - sway + 60, 120) - 60, edge = 40 + 2.5 * Math.sin(p.lat / 9 + Math.floor((p.lon - FRONT) / 120)); let c = shade(night && Math.abs(o) > edge ? blue : ground, 1 + 0.07 * n(p.x * 7, p.y * 7, p.z * 7, 2)); for (const m of men) { const q = m.to(p); if (!q) continue; const co = Math.cos(m.a), si = Math.sin(m.a); c = man(((q[0] * co + q[1] * si) * flip) / size, (q[1] * co - q[0] * si) / size - 2, c, [body, red]); } return c; }; };
    const stars = plain(sky, lat);
    return ball && stars && [{ ...easel(ball, draw, { rim: (pal) => shade(pick(pal)[0], 0.7) }), ratio: 0.86 }, { ratio: 1, sheet: stars, cells: (pal) => paint(() => glow(pick(pal)[1])), colors: (pal) => (t) => byte(t === 'line' ? shade(pick(pal)[1], 0.75) : pick(pal)[1]) }];
  } },
  { id: 'pbdiscs', name: '机器圆盘', lat: 75, bare: true, tight: 1.12, hues: [
    { line: [28, 28, 32], tones: [[34, 82, 164], [216, 48, 38], [248, 202, 52]] },
    { line: [28, 28, 32], tones: [[28, 104, 84], [222, 92, 36], [246, 214, 96]] },
  ], make(r, lat) {
    // 莱热的圆盘：每个圆盘自己占一根轴，对着不同的方向，各转各的。位置不动，只在原地转，整颗球就是一台开着的机器
    const core = globe(lat), key = r.int(0, 99), layers = [[0, -14, 0.8], [-42, 38, 0.85], [44, 52, 0.9], [38, -78, 0.95], [-36, -66, 1]].map(([y, x, ratio]) => [y + r.num(-4, 4), x + r.num(-5, 5), ratio]), sizes = [[47, 42], [32, 36], [29, 34], [32, 29], [29, 32]];
    const cap = (s, v, R, look) => {
      const P = (d, i, m) => at(v * (90 - d), (i * 360) / m), arc = [true, false, true, false], quad = (a, b, i, m) => s.face([P(a, i, m), P(a, i + 1, m), P(b, i + 1, m), P(b, i, m)], { color: 0, line: 'line', euler: arc }), hub = (d, m) => s.face(range(m, (i) => P(d, i, m)), { color: 0, line: 'line', euler: true });
      if (look === 'wheel') { hub(16, 16); for (let i = 0; i < 16; i += 2) quad(16, R - 7, i, 16); range(16, (i) => quad(R - 7, R, i, 16)); return; }
      hub(18, 24); range(24, (i) => quad(18, look === 'gear' ? R - 5 : R, i, 24)); if (look === 'gear') range(12, (i) => quad(R - 5, R + 1, i * 2, 24));
    };
    const discs = layers.map(([y, x, ratio], j) => { const s = new Sheet(), looks = [j ? r.pick(['plain', 'gear', 'wheel']) : 'plain', r.pick(['plain', 'gear', 'wheel'])]; looks.forEach((l, i) => cap(s, i ? -1 : 1, sizes[j][i], l)); return { ratio, rot: lift(at(y, FRONT + x)), sheet: plain(s, lat), looks, rows: range(2, (i) => { const all = []; for (let d = r.pick([6, 9, 12]); d < sizes[j][i] + 3; d += r.pick([4.5, 6, 7.5, 9])) { const last = all.at(-1)?.a ?? -1, a = r.pick([0, 1, 2, 3, 4, 1, 2, 4, 5, 6, 7].filter((c) => c !== last)); all.push({ d, cut: r.pick([1, 1, 1, 2, 2, 4]), off: r.int(0, 15), a, b: r.pick([0, 1, 2, 3, 4].filter((c) => c !== a && c !== last)) }); } return all; }) }; });
    const ink = (pal) => { const [dark, mid, pale] = byLight(pal); return pal.real ? [dark, mid, pale, [24, 24, 28], [244, 238, 222], [150, 156, 160], [236, 132, 40], [40, 128, 90]] : [dark, mid, pale, shade(dark, 0.35), mix(pale, WHITE, 0.65), mix(dark, WHITE, 0.45), mix(mid, pale, 0.5), mix(dark, mid, 0.5)]; };
    const face = (q) => (pal) => { const c = ink(pal); return (p) => { const v = p.lat > 0 ? 0 : 1, d = 90 - Math.abs(p.lat), rows = q.rows[v], i = rows.findIndex((x) => d < x.d), k = i < 0 ? rows.length - 1 : i, w = rows[k], half = Math.floor(mod(p.lon + w.off * 22.5, 360) / (180 / w.cut)) % 2; if (w.d - d < 1.5 && k < rows.length - 1 && k % 2 === 0) return c[3]; if (q.looks[v] === 'wheel' && d > 16 && d < sizes[layers.findIndex((l) => l[2] === q.ratio)][v] - 7) { const u = mod(p.lon, 22.5) / 22.5; return shade(c[5], 0.5 + 0.9 * Math.sin(Math.PI * u)); } return c[w.cut === 1 || half ? w.a : w.b]; }; };
    // 里面那颗是城市：梯子、钢梁、铁皮管、斜条，一块一块拼着
    const kind = (x, y) => mod(x * 37 + y * 91 + key * 13, 11);
    const city = (pal) => { const c = ink(pal); return (p) => { const x = Math.floor(p.lon / 22.5), y = Math.floor((p.lat + 90) / 22.5), u = mod(p.lon, 22.5) / 22.5, v = mod(p.lat + 90, 22.5) / 22.5, k = kind(x, y), a = c[mod(k * 3 + y, 8)], b = c[mod(k * 5 + x + 3, 8)]; if (u < 0.07 || v < 0.07) return c[3]; if (k < 3) return shade(c[5], 0.4 + 1.05 * Math.sqrt(Math.max(0, 1 - ((u - 0.4) / 0.62) ** 2))); if (k < 5) return mod(v * 6, 1) < 0.5 ? a : b; if (k < 7) return mod((u + v) * 3, 1) < 0.5 ? c[3] : c[4]; if (k < 8) return Math.abs(u - v) < 0.12 || Math.abs(u + v - 1) < 0.12 ? c[1] : c[4]; return u > 0.5 ? a : b; }; };
    return core && discs.every((d) => d.sheet) && [{ ...easel(core, city, { rim: () => [30, 30, 34] }), ratio: 0.68 }, ...discs.map((d) => ({ ...easel(d.sheet, face(d), { rim: () => [30, 30, 34] }), ratio: d.ratio, rot: d.rot }))];
  } },
  { id: 'pbking', name: '国王的悲伤', lat: 60, bare: true, tight: 1.12, hues: [{ line: [40, 38, 90], tones: [[34, 60, 160], [214, 52, 122], [250, 200, 52]] }], make(r, lat) {
    // 马蒂斯说吉他里飞出一队金色的「飞碟」，绕着画的上半边转一圈，落到舞女身边。画铺在里面，金飞碟真的在外面一层绕着飞
    const n = noise(r), ball = globe(lat), flock = new Sheet(), dy = r.num(-3, 3), way = r.pick([1, 1, -1]);
    const petal = (x, y, a, l) => { const c = Math.cos(a * RAD) * l, s = Math.sin(a * RAD) * l; return { p: [[x - c, y - s], [x - s * 0.42, y + c * 0.42], [x + c, y + s], [x + s * 0.42, y - c * 0.42]], tone: 2 }; };
    // 0 黑 1 白 2 金 3 橙 4 绿 5 深绿
    const king = sketch([
      { p: [[-3, 38], [-9, 35], [-11, 28], [-7, 21], [-14, 16], [-20, 4], [-25, -12], [-31, -28], [-34, -44], [-10, -48], [16, -47], [36, -42], [30, -26], [23, -10], [18, 6], [12, 16], [4, 21], [7, 28], [5, 35]], tone: 0 },
      { p: [[-22, -14], [-12, -5], [-3, -8], [6, -4], [12, -12], [6, -21], [-4, -19], [-14, -25], [-24, -22]], tone: 3 }, { p: [[7, -8], [22, 6], [37, 19]], wide: 5, tone: 3 }, { p: range(8, (i) => [-8 + 3.4 * Math.cos(i * 45 * RAD), -14 + 3.4 * Math.sin(i * 45 * RAD)]), tone: 0 },
      { p: [[-17, -3], [-11, -4], [-5, -9], [-1, -15], [-4, -16], [-8, -12], [-13, -11], [-18, -10]], tone: 1 }, { p: [[24, 14], [28, 17], [33, 14], [36, 8], [31, 8], [27, 6], [23, 8]], tone: 1 },
      petal(-3, 8, 70, 4.6), petal(6, 5, 20, 4), petal(-10, 4, 130, 4), petal(-22, -34, 40, 5), petal(-4, -32, 100, 5), petal(12, -31, 20, 5), petal(24, -35, 140, 4.6), petal(-12, -41, 10, 4.4), petal(4, -41, 160, 4.4),
    ]);
    const drummer = sketch([
      { p: [[0, 24], [-7, 21], [-7, 13], [-2, 9], [-12, 4], [-16, -8], [-28, -16], [-30, -25], [-16, -29], [2, -30], [20, -28], [26, -21], [18, -13], [14, -2], [8, 6], [3, 9], [7, 14], [6, 21]], tone: 4 },
      { p: [[-20, -14], [-6, -20], [8, -19], [18, -23]], wide: 2, tone: 5 }, { p: range(10, (i) => [0 + 8 * Math.cos(i * 36 * RAD), -7 + 7 * Math.sin(i * 36 * RAD)]), tone: 3 }, { p: range(8, (i) => [0 + 4.4 * Math.cos(i * 45 * RAD), -7 + 3.8 * Math.sin(i * 45 * RAD)]), tone: 2 }, { p: [[-12, 0], [-8, -5], [-3, -6]], wide: 4, tone: 4 },
    ]);
    const dancer = sketch([
      { p: [[-1, 29], [-10, 31], [-18, 27], [-24, 29]], wide: 5, tone: 0 }, { p: range(9, (i) => [1 + 6.4 * Math.cos(i * 40 * RAD), 29.4 + 6.6 * Math.sin(i * 40 * RAD)]), tone: 0 },
      { p: [[-5, 0], [-8, -10], [-18, -22], [-31, -27], [-33, -34], [-22, -38], [-9, -37], [4, -43], [18, -41], [30, -33], [33, -24], [20, -20], [9, -9], [5, 0]], tone: 1 },
      { p: [[-5, -2], [-5, 3], [-8, 11], [-6, 18], [0, 21], [6, 18], [8, 11], [5, 3], [5, -2]], tone: 1 }, { p: [[-6, 16], [-16, 14], [-24, 20], [-29, 15]], wide: 5, tone: 1 }, { p: [[6, 16], [15, 22], [17, 33], [9, 42], [-1, 43]], wide: 5, tone: 1 }, { p: range(9, (i) => [3.4 + 4.4 * Math.cos(i * 40 * RAD), 27.4 + 5.4 * Math.sin(i * 40 * RAD)]), tone: 1 },
      { p: [[-3, -4], [-9, -17], [-22, -30]], wide: 2, tone: 0 }, { p: [[0.6, -4], [2, -18], [-2, -34]], wide: 2, tone: 0 }, { p: [[4, -4], [10, -16], [23, -29]], wide: 2, tone: 0 }, { p: [[-6, 1], [0, -0.6], [6, 1]], wide: 2.2, tone: 0 }, petal(-9, -30, 60, 4), petal(10, -30, 110, 4),
    ]);
    const cast = [0, 180].flatMap((o, k) => [[king, 0, 1], [drummer, -52, 0.95], [dancer, 60, 0.92]].map(([pic, x, s]) => ({ pic, s, flip: k ? -way : way, to: local((pic === drummer ? -10 : 0) + dy, FRONT + o + x * (k ? -way : way), 62) })));
    // 底子是几条大色块，竖着分，有的再横着切一刀
    const bars = [[-78, 0, 4, 99], [-34, 6, 0, -16], [-4, 1, 1, 99], [25, 0, 8, -22], [84, 7, 1, -26], [100, 0, 0, 99], [146, 4, 0, 12], [176, 1, 7, -18], [206, 0, 0, 99], [250, 6, 4, -8], [282, 7, 0, 99]].map(([x, ...q]) => [x + r.num(-3, 3), ...q]);
    const draw = (pal) => { const [dark, mid, pale] = byLight(pal), T = pal.real, blue = T ? pal.tones[0] : dark, pink = T ? pal.tones[1] : mid, all = [blue, pink, pale, T ? [236, 124, 44] : mix(mid, pale, 0.5), T ? [30, 142, 92] : mix(dark, pale, 0.4), T ? [16, 92, 66] : shade(dark, 0.7), T ? [118, 70, 160] : mix(dark, mid, 0.5), T ? [246, 150, 172] : mix(mid, WHITE, 0.5), T ? [116, 180, 224] : mix(dark, WHITE, 0.5)], tones = [INK, [246, 242, 232], pale, all[3], all[4], all[5]]; return (p) => { const x = mod((p.lon - FRONT) * way + 78, 360) - 78, wob = 1.4 * Math.sin(p.lat / 13), b = bars.findLast(([a]) => x + wob >= a) ?? bars[0]; let c = shade(all[p.lat > b[3] || b[3] === 99 ? b[1] : b[2]], 1 + 0.07 * n(p.x * 6, p.y * 6, p.z * 6, 2)); for (const m of cast) { const q = m.to(p); if (q) c = m.pic((q[0] * m.flip) / m.s, q[1] / m.s, c, tones); } return c; }; };
    // 飞碟：一圈绕着上半边，到舞女头上聚成一堆
    const seats = []; const seat = (y, x) => { const c = at(y, FRONT + x * way); if (seats.every((q) => q[0] * c[0] + q[1] * c[1] + q[2] * c[2] < Math.cos(19 * RAD))) seats.push(c); };
    range(400, () => { const near = r.odds(0.35), x = near ? r.num(30, 95) : r.num(-180, 180); seat(near ? r.num(-34, 58) : 38 + 12 * Math.sin((x * 2 + 40) * RAD) + r.num(-9, 9), x); });
    seats.filter((c) => latOf(c) < 60).forEach((c) => { const a = r.num(0, 180), l = r.num(6.9, 7.8); flock.face([[0, l], [42, 4.4], [138, 4.4], [180, l], [222, 4.4], [318, 4.4]].map(([o, d]) => walk(c, a + o, d)), { color: 2, line: 'line' }); });
    const gold = plain(flock, lat), sun = (pal) => byLight(pal)[2];
    return ball && gold && [{ ...easel(ball, draw, { along: true, dim: 0.8 }), ratio: 0.86 }, { ratio: 1, sheet: gold, cells: (pal) => paint(() => glow(sun(pal))), colors: (pal) => (t) => byte(t === 'line' ? shade(sun(pal), 0.75) : sun(pal)) }];
  } },
  { id: 'pbdance', name: '手拉手', lat: 30, bare: true, tight: 1.1, hues: [{ line: [120, 34, 20], tones: [[24, 62, 146], [214, 82, 42], [48, 134, 84]] }], make(r, lat) {
    // 五个人手拉手转圈。绕到球上，圈子中间就是恒星
    const many = 5, step = 360 / many, s = new Sheet(), up = range(many, () => r.num(3, 13)), first = r.int(0, 4), way = r.pick([1, -1]), half = step / 2;
    // 五种姿势 [头歪, 胸歪, 胯歪, 左膝, 左脚, 右膝, 右脚]
    const poses = [
      [3, 1, -2, [-15, -13], [-24, -23], [6, -17], [13, -27]], [-6, -4, 2, [-4, -18], [-12, -27], [15, -12], [13, -24]], [5, 4, 0, [-15, -9], [-13, -22], [8, -17], [17, -27]],
      [-3, -3, 1, [-8, -17], [-19, -26], [14, -14], [24, -22]], [6, 5, -3, [-12, -16], [-22, -27], [10, -13], [8, -26]],
    ];
    range(many, (i) => {
      const [hd, cx, hp, lk, lf, rk, rf] = poses[(i + first) % many], o = FRONT + i * step * way, P = (x, y) => at(y, o + x * way), face = (pts, color = 0) => s.face(pts.map(([x, y]) => P(x, y)), { color, line: 'line' }), h0 = up[i], h1 = up[(i + 1) % many], hx = cx + hd;
      const N1 = [cx + hd * 0.2 - 2.5, 17.9], N2 = [cx + hd * 0.2 + 2.5, 17.9], S1 = [cx - 8.2, 15.4], S2 = [cx + 8.2, 15.4], A1 = [cx - 6.4, 10.2], A2 = [cx + 6.4, 10.2], w = lerp(cx, hp, 0.6), W1 = [w - 4.6, 3], W2 = [w + 4.6, 3], H1 = [hp - 7, -4.4], H2 = [hp + 7, -4.4], C = [hp, -8];
      face([N1, N2, [hx + 5.2, 22.4], [hx + 4.8, 27], [hx, 29.4], [hx - 4.8, 27], [hx - 5.2, 22.4]]); face([S1, N1, N2, S2, A2, A1]); face([A1, A2, W2, W1]); face([W1, W2, H2, C, H1]);
      const arm = (S, A, v, h) => { const X = (t) => lerp(S[0], v * half, t), top = [S, [X(0.36), lerp(15.2, h, 0.35) + 3], [X(0.68), lerp(14, h, 0.72) + 2.9], [v * half, h + 2.3]], low = [A, [X(0.36), lerp(15.2, h, 0.35) - 1.7], [X(0.68), lerp(14, h, 0.72) - 1.6], [v * half, h - 2.3]]; range(3, (k) => face([top[k], top[k + 1], low[k + 1], low[k]])); };
      arm(S1, A1, -1, h0); arm(S2, A2, 1, h1);
      const leg = (H, k, f) => { const M = [(H[0] + C[0]) / 2, (H[1] + C[1]) / 2], side = (a, b, z) => { const d = [b[0] - a[0], b[1] - a[1]], m = Math.hypot(...d); return [(-d[1] / m) * z, (d[0] / m) * z]; }, z = Math.sign(side(M, k, 1)[0] * (H[0] - M[0]) + side(M, k, 1)[1] * (H[1] - M[1])), n = side(M, k, z), e = side(k, f, z), l = Math.hypot(n[0] + e[0], n[1] + e[1]), j = [(n[0] + e[0]) / l, (n[1] + e[1]) / l], put = (p, v, w) => [p[0] + v[0] * w, Math.max(-29.4, p[1] + v[1] * w)], a = put(k, j, 3), b = put(k, j, -3); face([H, a, b, C]); face([a, put(f, e, 2.6), put(f, e, -2.6), b]); };
      leg(H1, lk, lf); leg(H2, rk, rf);
    });
    const ring = plain(s, lat), land = new Sheet(), n = noise(r), tilt = spin([Math.sin(FRONT * RAD), 0, -Math.cos(FRONT * RAD)], r.num(-2, 2)), roll = r.num(0, 360);
    // 脚下一座绿山，头上一顶蓝天，中间空着，让对面的人和恒星都露出来
    for (const v of [1, -1]) { const rows = [38, 54, 69].filter((y) => y < lat - 1), P = (k, i) => at(v * (rows[k] + (k ? 0 : 3 * Math.sin((i * 60 + roll) * RAD))), i * 30), color = v > 0 ? 0 : 1; range(12, (i) => rows.slice(1).forEach((_, k) => land.face([P(k, i), P(k, i + 1), P(k + 1, i + 1), P(k + 1, i)], { color, line: 'line' }))); if (rows.length > 2) land.face(range(12, (i) => P(2, i)), { color, line: 'line' }); }
    const hill = lat >= 60 && plain(land, lat);
    const ground = (pal) => { const [dark, mid] = pal.real ? [pal.tones[0], pal.tones[2]] : byLight(pal); return (p) => shade(p.lat < 0 ? mid : dark, 1 + 0.1 * n(p.x * 6, p.y * 6, p.z * 6, 2)); };
    const skin = (pal) => { const c = pal.real ? pal.tones[1] : byLight(pal)[2]; return (t) => byte(t === 'line' ? shade(c, 0.62) : c); };
    // 头发是深的
    const flesh = (pal) => { const c = pal.real ? pal.tones[1] : byLight(pal)[2]; return (p) => (p.lat > 23.5 + 1.4 * Math.sin(p.lon * 0.4) ? shade(c, 0.3) : shade(c, 1 + 0.1 * n(p.x * 9, p.y * 9, p.z * 9, 2))); };
    return ring && [...(hill ? [{ ...easel(hill, ground, { dim: 0.8 }), rot: tilt, ratio: 0.93 }] : []), { ratio: 1, sheet: ring, rot: tilt, colors: skin, cells: (pal) => paint(flesh(pal)) }];
  } },
];
