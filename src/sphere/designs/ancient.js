// 中国：上古到汉。五千年前的彩陶、良渚的玉、三星堆的铜，一直到汉朝的香炉和镜子
import { add, at, chain, cross, dot, gap, latOf, lift, lonOf, mul, RAD, slerp, spin, unit } from '../vec.js';
import { byLight } from '../colors.js';
import * as M from '../motifs.js';
import { Sheet } from '../sheet.js';
import { plain, range } from '../kit.js';
import { cover, glow, local, mix, noise, shade, sketch } from '../paint.js';
import { easel, globe } from './canvas.js';

const FRONT = 124, WHITE = [255, 255, 255], mod = (a, n) => ((a % n) + n) % n, off = (a, b) => mod(a - b + 180, 360) - 180, cos = (d) => Math.cos(d * RAD);
/** 圆 */
const disc = (x, y, r, tone, k = 1) => ({ p: range(8, (i) => [x + r * Math.cos(i * 45 * RAD), y + r * k * Math.sin(i * 45 * RAD)]), tone });
/** 一圈方格：n 格，lo 到 hi 度，fill(i) 回第几色，null 不铺 */
const hoop = (s, n, lo, hi, fill = () => 0, turn = 0) => { for (let i = 0; i < n; i++) { const c = fill(i), a = ((i + turn) * 360) / n, b = ((i + 1 + turn) * 360) / n; if (c != null) s.face([at(lo, a), at(lo, b), at(hi, b), at(hi, a)], { color: c, line: 'line', euler: [true, false, true, false] }); } return s; };
const done = (L) => (L.every((l) => l?.sheet) ? L : null);

/** 舞蹈纹彩陶盆上的一圈人：三组、一组五个，手拉着手。lean 辫子和尾饰往哪边甩，v 是 -1 就倒着画（那层翻过来转） */
function dancers(lean, v, each = 21) {
  const s = new Sheet(), line = 'line';
  for (let g = 0; g < 3; g++) {
    for (let k = 0; k < 5; k++) {
      const o = g * 120 + (k - 2) * each, raw = (x, y) => at(v * y, o + x), P = (x, y) => raw(x / cos(y), y), T = (x, y) => P(x * lean, y), h = each / 2, end = [k === 0, k === 4];
      const f = (pts, color) => s.face(pts, { color, line });
      f([[0, 19], [3.7, 21.2], [3.7, 25.6], [0, 27.8], [-3.7, 25.6], [-3.7, 21.2]].map(([x, y]) => P(x, y)), 1); // 头
      f([T(3.7, 25.6), T(3.7, 21.2), T(9.8, 19.8)], 0); // 辫子
      f([P(0, 19), P(4, 13.4), P(3.2, 6.4), P(2.4, -0.6), P(-2.4, -0.6), P(-3.2, 6.4), P(-4, 13.4)], 0);
      for (const [q, x] of [[0, -1], [1, 1]]) f([P(x * 4, 13.4), end[q] ? P(x * 9.4, 1.6) : raw(x * h, 3), P(x * 3.2, 6.4)], 0); // 胳膊
      f([P(2.4, -0.6), P(0, -5.6), P(-2.4, -0.6)], 0); f([T(2.4, -0.6), T(9, -7), T(3.9, -8.8)], 0); // 尾饰
      for (const x of [1, -1]) f([P(x * 2.4, -0.6), P(0, -5.6), P(x * 2.1, -20), P(x * 6.4, -20), ...(x === lean ? [P(x * 3.9, -8.8)] : [])], 0);
    }
  }
  return hoop(s, 30, v < 0 ? 24.5 : -29.5, v < 0 ? 29.5 : -24.5, () => 2);
}

/** 甲骨文：一个字几笔，横竖都从 -1 到 1。照原来的样子简化：日 月 山 水 木 人 大 目 雨 田 羊 牛 鱼 火 */
const GLYPHS = [
  [[[-0.75, 0.5], [0, 0.9], [0.75, 0.5], [0.75, -0.5], [0, -0.9], [-0.75, -0.5], [-0.75, 0.5]], [[-0.22, 0], [0.22, 0]]], [[[0.45, 0.95], [-0.35, 0.6], [-0.65, 0], [-0.35, -0.6], [0.45, -0.95]], [[0.45, 0.95], [0.3, 0.3], [0.3, -0.3], [0.45, -0.95]]],
  [[[-1, -0.8], [1, -0.8]], [[-1, -0.8], [-0.7, 0.3], [-0.38, -0.3], [0, 0.95], [0.38, -0.3], [0.7, 0.3], [1, -0.8]]], [[[0.2, 1], [-0.2, 0.4], [0.2, -0.3], [-0.2, -1]], [[-0.8, 0.6], [-0.7, 0.2]], [[-0.8, -0.3], [-0.7, -0.7]], [[0.75, 0.7], [0.85, 0.3]], [[0.75, -0.2], [0.85, -0.6]]],
  [[[0, 1], [0, -1]], [[-0.8, 0.85], [-0.6, 0.35], [0, 0.1], [0.6, 0.35], [0.8, 0.85]], [[-0.8, -0.9], [-0.5, -0.45], [0, -0.2], [0.5, -0.45], [0.8, -0.9]]], [[[-0.1, 1], [0.2, 0.3], [0.25, -1]], [[0.1, 0.5], [-0.65, -0.25]]],
  [[[0, 1], [0, 0.1]], [[-0.9, 0], [0, 0.5], [0.9, 0]], [[-0.7, -1], [0, 0.1], [0.7, -1]]], [[[-1, -0.05], [-0.4, 0.5], [0.4, 0.5], [1, 0.1], [0.4, -0.45], [-0.4, -0.45], [-1, -0.05]], [[0, 0.4], [0, -0.35]]],
  [[[-0.9, 0.85], [0.9, 0.85]], ...[-0.75, 0, 0.75].flatMap((x) => [[[x, 0.5], [x, 0.05]], [[x, -0.4], [x, -0.85]]])], [[[-0.85, 0.8], [0.85, 0.8]], [[0.85, 0.8], [0.85, -0.8]], [[0.85, -0.8], [-0.85, -0.8]], [[-0.85, -0.8], [-0.85, 0.8]], [[0, 0.8], [0, -0.8]], [[-0.85, 0], [0.85, 0]]],
  [[[-0.95, 0.5], [-0.75, 0.95], [-0.35, 0.85], [0, 0.4], [0.35, 0.85], [0.75, 0.95], [0.95, 0.5]], [[0, 0.4], [0, -1]], [[-0.6, -0.15], [0.6, -0.15]]], [[[-0.75, 1], [-0.75, 0.45], [0, 0.15], [0.75, 0.45], [0.75, 1]], [[0, 0.6], [0, -1]], [[-0.55, -0.4], [0, -0.2], [0.55, -0.4]]],
  [[[0, 1], [-0.6, 0.35], [-0.4, -0.35], [0, -0.65], [0.4, -0.35], [0.6, 0.35], [0, 1]], [[-0.55, -1], [0, -0.65], [0.55, -1]], [[-0.5, 0.2], [0.5, 0.2]]], [[[-0.9, 0.5], [-0.65, -0.5], [0, -0.85], [0.65, -0.5], [0.9, 0.5]], [[-0.4, -0.6], [0, 0.8], [0.4, -0.6]]],
];

export default [
  { id: 'andance', name: '篝火舞', lat: 30, bare: true, make(r, lat) {
    // 盆沿上手拉手的十五个人，三圈，里外反着跳。中间那团火就是恒星
    const many = 3, first = r.pick([1, -1]), each = r.pick([21, 24]), n = noise(r), tilt = spin([Math.cos(FRONT * RAD), 0, Math.sin(FRONT * RAD)], r.num(-7, 7)), order = r.pick([[0, 1, 2], [1, 0, 2], [1, 2, 0]]);
    return done(range(many, (j) => {
      const v = j % 2 ? -first : first, sheet = plain(dancers(r.pick([1, -1]), v, each), lat);
      const draw = (pal) => { const all = byLight(pal), body = all[order[j % 3]], hair = all[0]; return (p) => { const y = p.lat * v, w = 0.16 * n(p.x * 9, p.y * 9, p.z * 9, 2); return y < -23 ? (Math.abs(y + 27) < 0.8 ? all[2] : mix(all[1], all[0], j === 1 ? 0.6 : 0)) : shade(body, 1 + w); }; };
      return sheet && { ...easel(sheet, draw, { dim: 0.85, along: true }), ratio: 1 - j * 0.24, rot: chain(tilt, v < 0 ? [1, 0, 0, 0] : spin([0, 1, 0], r.num(0, 24))) };
    }));
  }, hues: [{ line: [74, 40, 28], tones: [[58, 32, 26], [196, 98, 52], [238, 202, 148]] }] },

  { id: 'ancong', name: '玉琮', lat: 45, bare: true, tight: 1.05, make(r, lat) {
    // 外方内圆：四个角一级一级往外搭成方的，里面是圆管。方的一面朝人，两边棱上各半张脸。一层层转起来，方的就慢慢转成圆的
    const n = noise(r), top = 0.36, D = r.pick([45, 135, 225, 315]);
    const steps = [[0.71, 45], [0.775, 27], [0.845, 19], [0.92, 10.5], [1, 4]];
    const L = steps.map(([ratio, half], j) => {
      const s = new Sheet(), lat1 = Math.asin(top / ratio) / RAD, rows = half < 6 ? 3 : 2;
      for (let c = 0; c < 4; c++) for (let k = 0; k < rows; k++) {
        const y0 = -lat1 + (2 * lat1 * k) / rows, y1 = -lat1 + (2 * lat1 * (k + 1)) / rows, parts = half > 20 ? 4 : half > 5 ? 2 : 1;
        for (let q = 0; q < parts; q++) { const a = c * 90 + 45 - half + (2 * half * q) / parts, b = a + (2 * half) / parts; s.face([at(y0, a), at(y0, b), at(y1, b), at(y1, a)], { color: 0, line: 'line', euler: [true, false, true, false] }); }
      }
      return { ratio, half, lat1, sheet: plain(s, lat), j };
    });
    const tube = plain(hoop(hoop(new Sheet(), 24, 20, 41), 24, -41, -20), lat);
    const draw = ({ ratio, half, lat1, j }) => (pal) => {
      const [dark, mid, pale] = byLight(pal);
      return (p) => {
        const x = off(p.lon, Math.floor(p.lon / 90) * 90 + 45), y = p.lat / lat1, stain = n(p.x * 3, p.y * 3, p.z * 3, 3), base = mix(pale, mid, Math.max(0, 0.25 + 1.1 * stain)), cut = mix(mid, dark, 0.75);
        const X = Math.sign(x) * (45 - Math.abs(off(p.lon, Math.round(p.lon / 90) * 90))), wide = Math.abs(X);
        if (Math.abs(y) < 0.05) return cut;
        const up = y > 0, t = up ? (y - 0.05) / 0.95 : (y + 1) / 0.95;
        if (up) {
          // 上半截是神人：两道弦纹的冠，小圆眼，鼻子一横
          if (t > 0.58) return Math.floor((t - 0.58) / 0.084) % 2 ? cut : base;
          const e = Math.hypot(wide - 18, (t - 0.34) * lat1); if (e < 5) return e < 1.7 || e > 3.4 ? cut : base;
          return t > 0.06 && t < 0.22 && wide < 7.5 ? cut : base;
        }
        // 下半截是兽：蛋一样的大眼睛，鼻梁连着宽鼻子
        const e = Math.hypot((wide - 17.5) / 1.3, (t - 0.56) * lat1); if (e < 8.4) return e < 2.8 || e > 5.8 ? cut : base;
        return (t > 0.1 && t < 0.26 && wide < 11) || (Math.abs(t - 0.6) < 0.08 && wide < 8) || t > 0.93 ? cut : base;
      };
    };
    const loose = spin([0, 1, 0], r.num(0, 15)), turnBy = spin([0, 1, 0], -(FRONT - 45) + D);
    return done([{ ...easel(tube, (pal) => (p) => { const [, mid, pale] = byLight(pal); return mix(pale, mid, Math.abs(p.lat) > 38 ? 0.6 : 0.15); }), ratio: 0.6, rot: loose }, ...L.map((l) => ({ ...easel(l.sheet, draw(l), { along: true, dim: 0.8 }), ratio: l.ratio, rot: turnBy }))]);
  }, hues: [{ line: [120, 104, 70], tones: [[92, 60, 44], [186, 158, 104], [236, 226, 192]] }, { line: [90, 100, 70], tones: [[58, 62, 44], [138, 150, 100], [214, 218, 176]] }] },

  { id: 'anstork', name: '鹳鱼石斧', lat: 60, make(r, lat) {
    const n = noise(r), sheet = globe(lat), size = r.num(0.8, 0.88);
    const art = sketch([
      // 鹳：一整片白，没有轮廓线
      { p: [[-25, -6], [-24, -22], [-23, -38]], wide: 3, tone: 0 }, { p: [[-33, -7], [-33, -22], [-32, -38]], wide: 3, tone: 0 },
      { p: [[-29, -38], [-23, -37.5], [-15, -39]], wide: 2.6, tone: 0 }, { p: [[-38, -38], [-32, -37.5], [-24, -39]], wide: 2.6, tone: 0 },
      { p: [[-19, 31], [-12, 31], [-11, 23], [-12, 13], [-12.6, 3], [-18, -6], [-29, -10], [-41, -10], [-57, -18], [-51, -7], [-44, 4], [-35, 13], [-24, 19], [-20, 25]], tone: 0 },
      disc(-14.5, 31, 6.8, 0), { p: [[-10, 35], [-2, 32], [9, 28.4], [9, 26.6], [-2, 26.4], [-10, 27]], tone: 0 },
      disc(-13.4, 32, 3.6, 1), disc(-13.4, 32, 1.9, 0), disc(-13.4, 32, 0.9, 1),
      // 鱼：直挺挺挂在嘴上，黑线勾边
      { p: [[9, 31], [14.5, 25], [16, 12], [13.6, -1], [10, -9], [6.4, -1], [4, 12], [5, 25]], tone: 1 }, { p: [[10, -5], [16, -15], [10, -12.6], [4, -15]], tone: 1 },
      { p: [[15, 14], [21, 9], [15, 5]], tone: 1 }, { p: [[5, 14], [-1, 9], [5, 5]], tone: 1 },
      { p: [[9.3, 28.4], [13, 23.6], [14.1, 12], [11.8, 0], [10, -5.4], [8.2, 0], [5.9, 12], [6.6, 23.6]], tone: 0 }, { p: [[10, -8.6], [13, -12.4], [10, -10.8], [7, -12.4]], tone: 0 },
      disc(9.4, 23.6, 1.5, 1), { p: [[6.6, 19.4], [10, 17.8], [13.6, 19.4]], wide: 1.3, tone: 1 },
      // 斧：木柄竖着，斧头穿过去，绳子绑住；柄上刻一个叉，下半截缠着绳
      { p: [[35, 37], [35, 0], [35, -37]], wide: 8.4, tone: 1 }, { p: [[35, 35], [35, 0], [35, -35]], wide: 5, tone: 2 },
      { p: [[25, 30], [38, 31.4], [52, 34], [56, 26], [53, 17], [38, 18.6], [25, 20]], tone: 1 }, { p: [[27, 28.2], [39, 29.4], [51, 31.6], [53.6, 26], [51.2, 19.4], [39, 20.6], [27, 21.8]], tone: 0 },
      ...[[31.6, 27.4], [31.6, 22.6], [38.6, 27.4], [38.6, 22.6]].map(([x, y]) => disc(x, y, 1.5, 1)),
      { p: [[33, 9], [37, 3]], wide: 1.4, tone: 1 }, { p: [[37, 9], [33, 3]], wide: 1.4, tone: 1 }, ...range(6, (i) => ({ p: [[32.4, -12 - i * 4], [37.6, -14.4 - i * 4]], wide: 1.3, tone: 1 })), ...range(6, (i) => ({ p: [[37.6, -12 - i * 4], [32.4, -14.4 - i * 4]], wide: 1.3, tone: 1 })),
    ]);
    const spots = [0, 180].map((o) => local(-2, FRONT + o, 88));
    const draw = (pal) => {
      const [dark, mid, pale] = byLight(pal), ink = [pale, dark, mix(mid, pale, 0.42)];
      return (p) => {
        const grain = n(p.x * 3, p.y * 7, p.z * 3, 3), fleck = n(p.x * 30, p.y * 30, p.z * 30);
        let c = shade(mix(mid, dark, Math.max(0, 0.12 + 0.3 * grain)), fleck > 0.5 ? 0.86 : 1);
        if (p.lat > 66) return p.lat < 68 ? dark : c;
        for (const to of spots) { const q = to(p); if (q) c = art((q[0] - 1) / size, q[1] / size, c, ink); }
        return c;
      };
    };
    return sheet && [easel(sheet, draw, { along: true, dim: 0.85 })];
  }, hues: [{ line: [120, 60, 40], tones: [[48, 28, 26], [190, 96, 56], [244, 234, 214]] }, { line: [110, 56, 40], tones: [[44, 30, 32], [164, 74, 52], [236, 222, 200]] }] },

  { id: 'anboshan', name: '博山炉', lat: 75, bare: true, tight: 1.06, make(r, lat) {
    // 仙山一重套一重，烟从山缝里出来，绕着山转。柄是同几层球的南极那头，一圈一圈的箍
    const n = noise(r), k = r.pick([10, 11, 12]), lean = r.pick([1, -1]), cap = Math.min(lat, 75) - 0.4, way = r.pick([1, -1]);
    const list = [[0.56, 0, 34, k], [0.62, 18, 53, k - 1 + (k < 11)], [0.685, 39, 67, 7], [0.75, 57, cap, 5]];
    const hills = list.map(([ratio, lo, hi, m], j) => {
      // 每座山宽窄高低都不一样，尖往一边歪
      const s = new Sheet(), w = range(m, () => r.num(0.86, 1.15)), sum = w.reduce((a, b) => a + b), foot = range(m + 1, (i) => (w.slice(0, i).reduce((a, b) => a + b, 0) / sum) * 360 + j * 23), tall = range(m, (i) => (hi - lo < 20 ? 1 : i % 2 ? r.num(0.6, 0.8) : r.num(0.88, 1)));
      const shape = (i) => { const D = foot[i + 1] - foot[i], c = foot[i] + D / 2, y = (t) => lo + (hi - lo) * tall[i] * t; return [[foot[i], lo], [c, lo], [foot[i + 1], lo], [c + D * 0.33, y(0.36)], [c + D * (0.17 + 0.06 * lean), y(0.7)], [c + D * 0.16 * lean, y(1)], [c + D * (-0.17 + 0.06 * lean), y(0.7)], [c - D * 0.33, y(0.36)]]; };
      for (let i = 0; i < m; i++) { const S = shape(i), f = (ids, euler) => s.face(ids.map((q) => at(S[q][1], S[q][0])), { color: 0, line: 'line', euler }); if (hi - lo < 20) f([0, 1, 2, 5], [true, true, false, false]); else { f([0, 1, 2, 3, 7], [true, true, false, false, false]); f([7, 3, 4, 5, 6]); } }
      hoop(s, 10, -cap, -cap + (j % 2 ? 6 : 8.5));
      return { ratio, lo, hi, m, foot, shape, sheet: plain(s, lat) };
    });
    const bowl = plain(hoop(hoop(hoop(new Sheet(), 12, -5, 1), 12, -30, -5), 12, -62, -30), lat), base = plain(hoop(hoop(new Sheet(), 12, -cap, -cap + 7), 12, -cap + 7, -cap + 15), lat);
    // 烟：几缕，往上飘着飘着打个弯
    const smoke = [0, 1].map((j) => {
      const s = new Sheet(), wisps = 5, rows = 10;
      range(wisps, (i) => { const ids = range(rows, (q) => { const t = q / (rows - 1); return s.node(at(8 + 64 * t, ((i + j / 2) * 360) / wisps + way * (50 * t + (6 + 20 * t) * Math.sin(t * 7 + i * 2 + j)))); }); ids.slice(1).forEach((b, q) => s.line(ids[q], b, { color: 'line' })); });
      return { ratio: j ? 1 : 0.92, sheet: plain(s, lat), colors: (pal) => () => [...mix(byLight(pal)[2], WHITE, 0.45).map(Math.round), 255] };
    });
    const gold = (pal) => byLight(pal)[2], cloud = (p) => Math.abs(n(p.x * 3.2 + 0.9 * n(p.y * 3, p.x * 3, p.z * 3), p.y * 5, p.z * 3.2));
    const rock = (l) => (pal) => { const [dark, mid] = byLight(pal); return (p) => {
      if (p.lat < 0 && p.lat < l.lo - 9) return gold(pal);
      const lon = l.foot[0] + mod(p.lon - l.foot[0], 360), i = Math.max(0, l.foot.findLastIndex((v) => v <= lon) % l.m), S = l.shape(i), t = (p.lat - l.lo) / (S[5][1] - l.lo), right = [2, 3, 4, 5].map((q) => S[q]), left = [0, 7, 6, 5].map((q) => S[q]);
      const cut = (e) => { const q = Math.max(1, e.findIndex(([, y]) => y >= p.lat)), [a, b] = [e[q - 1], e[q]]; return a[0] + ((b[0] - a[0]) * (p.lat - a[1])) / (b[1] - a[1] || 1); }, edge = Math.min(cut(right) - lon, lon - cut(left)) * cos(p.lat);
      return edge < 1.7 || t > 0.86 ? glow(gold(pal)) : Math.abs(lon - S[1][0] - (S[5][0] - S[1][0]) * t) * cos(p.lat) < 0.9 && t > 0.3 ? mix(mid, gold(pal), 0.55) : mix(shade(dark, 0.8), mid, 0.9 * t);
    }; };
    const inlay = (pal) => { const [dark, mid] = byLight(pal); return (p) => (p.lat > -5 ? (mod(p.lon, 9) < 4.5 ? gold(pal) : mid) : cloud(p) < 0.1 ? glow(gold(pal)) : cloud(p) > 0.42 ? mid : dark); };
    return done([{ ...easel(bowl, inlay), ratio: 0.505 }, ...hills.map((l) => ({ ...easel(l.sheet, rock(l), { along: true, dim: 0.9 }), ratio: l.ratio })), { ...easel(base, inlay), ratio: 0.85 }, ...smoke]);
  }, hues: [{ line: [190, 140, 60], tones: [[44, 36, 34], [112, 74, 44], [244, 196, 92]] }] },

  { id: 'antree', name: '神树', lat: 75, bare: true, make(r, lat) {
    // 三星堆的铜树：三层枝子，一层三根，九只鸟。传说太阳是歇在树上的，树后面正好就是恒星
    const n = noise(r), up = [-34 + r.num(-2, 1), 2 + r.num(-2.5, 2.5), 39 + r.num(-2, 0)], reach = [r.num(1.08, 1.15), r.num(0.98, 1.06), r.num(0.7, 0.74)], turn0 = r.num(-14, 14);
    const grove = (many, turn) => {
      const s = new Sheet(), line = 'line';
      for (let i = 0; i < many; i++) {
        const o = (i * 360) / many + turn, P = ([x, y]) => at(y, o + x / cos(y)), f = (pts, color) => s.face(pts.map(P), { color, line });
        // 树干一节一节
        const T = [-55, (up[0] - 55) / 2, up[0], up[0] + 12, (up[0] + 12 + up[1]) / 2, up[1], up[1] + 12, (up[1] + 12 + up[2]) / 2, up[2], up[2] + 12, up[2] + 17], w = 2.6;
        T.slice(1).forEach((y, k) => f([[-w, T[k]], [w, T[k]], [w, y], [-w, y]], 0));
        // 树座：三座小山
        f([[-2.6, -55], [2.6, -55], [12, -68], [4, -68], [-4, -68], [-12, -68]], 1);
        for (const v of [1, -1]) for (const [y, long] of up.map((h, k) => [h, reach[k]])) {
          const Q = ([a, b]) => [v * (a > 27 ? 27 * long + (a - 27) * 0.95 : a * long), y + b];
          f([[w, 0], [w, 12], [14, 15.5], [15, 10.6]].map(([a, b], k) => (k < 2 ? [v * a, y + b] : Q([a, b]))), 0);
          f([[14, 15.5], [15, 10.6], [27, 3], [31, 6.4]].map(Q), 0); f([[27, 3], [31, 6.4], [36.4, 0], [33, -6], [27.4, -4]].map(Q), 1); // 垂下来的果子
          // 鸟站在枝子拱起来的地方，尾巴翘着
          const B = (pts, color) => f(pts.map(([a, b]) => { const [x0, y0] = Q([14, 15.5]); return [x0 + v * (a - 14) * (long < 1 ? 0.72 : 0.8), y0 + (b - 15.5) * 0.8]; }), color);
          B([[14, 15.5], [20, 20.5], [19, 26], [12.5, 24.5], [8.5, 20.5]], 2); B([[8.5, 20.5], [12.5, 24.5], [7.6, 31]], 2); B([[19, 26], [20, 20.5], [26, 24.6], [24, 30]], 2); B([[26, 24.6], [32, 27], [24, 30]], 3);
        }
      }
      return s;
    };
    const skin = (pal) => { const [dark, mid, pale] = byLight(pal); return [dark, mid, pale, mix(pale, [255, 120, 40], pal.real ? 0.5 : 0)]; };
    return done([{ ratio: 1, sheet: plain(grove(3, FRONT + turn0), lat), colors: (pal) => (tone, v) => [...(tone === 'line' ? pal.line : tone < 2 ? mix(skin(pal)[tone], byLight(pal)[1], 0.5 + 0.9 * n(v[0] * 4, v[1] * 6, v[2] * 4)) : skin(pal)[tone]).map(Math.round), 255] }]);
  }, hues: [{ line: [96, 132, 104], tones: [[52, 92, 78], [118, 158, 122], [240, 196, 92]] }, { line: [84, 116, 124], tones: [[44, 68, 80], [104, 148, 150], [238, 214, 150]] }] },

  { id: 'anfish', name: '人面鱼', lat: 60, tight: 1.12, make(r, lat) {
    // 半坡的盆：闭着眼的圆脸，嘴边衔着鱼；两张脸中间的大鱼放到外面一层，绕着脸游
    const n = noise(r), ball = globe(lat), many = r.pick([3, 4]), half = r.pick([0, 1]), way = r.pick([1, -1]);
    const face = (x, y) => { // 0 黑 2 白 null 陶的底色
      const ax = Math.abs(x), d = Math.hypot(x, y);
      if (d < 23) {
        if (d > 21) return 0;
        if (y > 8.5) return half || x > 0 ? (Math.hypot(ax - 9, (y - 8) * 1.1) < 7.4 && y > 10 ? 2 : 0) : 0;
        if (y > -6.5) return (ax > 5.5 && ax < 16.5 && Math.abs(y - 2.6) < 1.05) || (y > -4 && ax < 1.3 + (8.5 - y) * 0.14) || (y <= -3 && y > -5.4 && ax < 6) ? 0 : 2;
        return Math.abs(y + 13.6) < 1.2 + ax * 0.3 && ax < 13 && Math.abs(y + 13.6) > 0.75 ? 2 : 0;
      }
      // 尖帽子，边上一圈短毛
      const h = (49 - y) * 0.42 - ax;
      if (y > 19 && y < 51) { if (h > 0) return h < 2.2 || ax < 1 ? 0 : y < 27 ? 0 : 2; if (h > -4.2 && y < 46 && mod(y, 4.5) < 1.6) return 0; }
      // 嘴角两条鱼、耳边两条小鱼
      const u = ax - 21, v = y + 13.6, w = 1.5 + u * 0.42;
      if (u > 0 && u < 25) { if (Math.abs(v) < w) return Math.abs(v) > w - 1.9 || u > 23 ? 0 : v > 0.7 ? 0 : v > -0.8 ? 2 : mod(u + v, 6) < 2 ? 0 : 2; if (Math.abs(v) < w + 3.4 && mod(u, 4.5) < 1.6) return 0; }
      const e = ax - 22, g = y - 6 - e * e * 0.028; if (e > 0 && e < 20 && Math.abs(g) < 3.6 * Math.sin((Math.PI * (e + 2)) / 24) + (e > 15 ? (e - 15) * 0.9 : 0)) return e > 4 && e < 7 && Math.abs(g) < 1 ? 2 : 0;
      return null;
    };
    const spots = [0, 180].map((o) => local(-10, FRONT + o, 62)); // 帽子比下巴长，脸放低一点，连帽子带鱼才在正中
    const draw = (pal) => { const [dark, mid, pale] = byLight(pal), ink = [dark, mid, pale]; return (p) => {
      const clay = shade(mid, 1 + 0.14 * n(p.x * 3, p.y * 6, p.z * 3, 3));
      for (const to of spots) { const q = to(p), k = q && face(q[0] / 0.98, q[1] / 0.98); if (k != null) return ink[k]; }
      const y = Math.abs(p.lat); return y > 60 && y < 66 && mod(p.lon, 30) < 20 ? dark : clay;
    }; };
    const swim = new Sheet(), D = 360 / many, P = (i) => ([x, y]) => at(y, i * D + (way * x) / cos(y));
    range(many, (i) => { const f = (pts) => swim.face(pts.map(P(i)), { color: 0, line: 'line' }); f([[12, 9], [25, 7.4], [34, 0], [25, -7.4], [12, -9]]); f([[12, 9], [12, -9], [-4, -7.6], [-20, -2.2], [-20, 2.2], [-4, 7.6]]); f([[-20, 2.2], [-20, -2.2], [-34, -10], [-29, 0], [-34, 10]]); f([[-4, 7.6], [-17, 14], [-20, 2.2]]); f([[-4, -7.6], [-17, -14], [-20, -2.2]]); });
    const scales = (pal) => { const [dark, mid, pale] = byLight(pal); return (p) => {
      const x = way * (mod(p.lon + D / 2, D) - D / 2) * cos(p.lat), y = p.lat;
      if (x > 12) return Math.hypot(x - 21, y - 1.6) < 3.6 ? (Math.hypot(x - 21, y - 1.6) < 1.6 ? dark : pale) : Math.abs(y + 2) < 0.8 && x > 25 ? pale : x < 14 ? pale : dark;
      if (x > -20) return Math.abs(y) < 0.8 || Math.abs(y) > 7.8 - Math.max(0, -4 - x) * 0.34 ? dark : y > 0 ? (mod(x + y, 6) < 1.6 || mod(x - y, 6) < 1.6 ? dark : pale) : mod(x * 0.8 - y, 8) < 4 ? dark : mid;
      return mod(x + Math.abs(y) * 1.4, 6) < 3 ? dark : mid;
    }; };
    return done([{ ...easel(ball, draw, { along: true, dim: 0.85 }), ratio: 0.82 }, { ...easel(plain(swim, lat), scales, { dim: 0.8 }), ratio: 1, rot: chain(spin([Math.cos((FRONT + 90) * RAD), 0, Math.sin((FRONT + 90) * RAD)], r.num(0, 7)), spin([0, 1, 0], -(FRONT + r.num(48, 60)))) }]);
  }, hues: [{ line: [90, 44, 30], tones: [[38, 26, 26], [198, 92, 50], [240, 206, 158]] }] },

  { id: 'antaotie', name: '饕餮', lat: 60, make(r, lat) {
    // 正着看是一张兽脸，捂住半边，是一条侧着身子的龙
    const n = noise(r), sheet = globe(lat), fangs = r.pick([2, 3]), S = r.num(0.96, 1.04);
    const T = [
      { w: 7, p: [[50, -3], [60, -1], [70, 7], [76, 18], [71, 29], [61, 29], [59, 21], [65, 19]] }, { w: 6.4, p: [[53, -7], [57, -17], [52, -27], [43, -31]] }, { w: 5, p: [[43, 6], [50, 11], [54, 5], [48, 0]] },
      { w: 8, p: [[8, 14], [10, 26], [21, 34], [36, 33], [45, 23], [39, 13], [29, 15], [28, 22], [34, 24]] }, { w: 7, p: [[8, -15], [15, -25], [28, -27], [39, -20], [42, -10], [35, -7], [32, -14]] }, { w: 5.4, p: [[3, -9], [5, -18], [12, -19], [13, -13], [9, -11]] },
    ];
    const art = sketch([
      ...range(fangs, (i) => ({ p: [[17 + i * 7, -26], [22 + i * 7, -26], [18.6 + i * 7, -35]], tone: 3 })), ...[[43, -33], [47, -35]].map(([x, y]) => ({ p: [[x - 1, y + 3], [x + 4, y + 2], [x - 3, y - 5]], tone: 3 })),
      ...T.flatMap(({ w, p }) => [{ p, wide: w + 3.2, tone: 0 }, { p, wide: w, tone: 2 }, { p, wide: 1.5, tone: 1 }]),
      { p: [[7, 1], [14, 9.4], [25, 10], [37, 1], [27, -6], [15, -6]], tone: 0 }, { p: [[9.4, 1], [15.4, 7.4], [25, 7.8], [33.6, 1], [26, -4], [16, -4]], tone: 2 }, disc(21.4, 1.8, 6.4, 0), disc(21.4, 1.8, 5.2, 3),
      { p: [[21.4, 4], [21.4, -0.6]], wide: 1.8, tone: 0 }, { p: [[0, 38], [0, 10], [0, -14]], wide: 9, tone: 0 }, { p: [[0, 37], [0, 10], [0, -13]], wide: 5.6, tone: 2 },
    ]);
    const spots = [0, 180].map((o) => local(-3, FRONT + o, 92));
    // 雷纹：一格一格的方回旋
    const LEI = ['######', '#....#', '#.##.#', '#.#..#', '#.####', '#.....'];
    const draw = (pal) => { const [dark, mid, pale] = byLight(pal), sink = shade(dark, 0.62), ink = [sink, mix(dark, mid, 0.35), pale, glow(mix(pale, WHITE, 0.4))]; return (p) => {
      const rust = n(p.x * 3.4, p.y * 3.4, p.z * 3.4, 3), col = Math.floor((p.lon * Math.round(cos(p.row < 60 ? p.lat + (p.row % 6) * -1.5 : p.lat) * 40) * 6) / 360), wear = (c) => mix(c, mid, Math.max(0, Math.min(0.75, rust * 2.2 - 0.25)));
      const y = p.lat;
      if (y > 44 || y < -46) { // 肩上、圈足上：一圈圆圈，再往上一圈蕉叶
        const v = y > 0 ? y - 44 : -46 - y, m = 16, u = (mod((p.lon * m) / 360, 1) - 0.5) * (360 / m) * cos(y);
        if (v < 2 || (v > 13 && v < 15)) return wear(pale); if (v < 13) { const d = Math.hypot(u, v - 7.5); return d < 4.8 ? (d < 1.7 || d > 3.2 ? wear(pale) : sink) : dark; }
        const t = (v - 15) / 26, w = (180 / m) * cos(y) * (1 - t) - Math.abs(u); return w > 0 ? (w < 1.6 || Math.abs(u) < 0.8 ? wear(pale) : mix(dark, mid, 0.5)) : sink;
      }
      let c = LEI[mod(p.row, 6)][mod(col, 6)] === '#' ? mix(dark, mid, 0.62) : sink;
      for (const to of spots) { const q = to(p); if (q && Math.abs(q[0]) < 90) { const x = Math.abs(q[0]) / S; if (x < 2.8 && q[1] < 38 && q[1] > -13 && mod(p.row, 5) === 0) return sink; const k = art(x, q[1] / S, c, ink); if (k !== c) return k[3] ? k : wear(k); } }
      return c;
    }; };
    return sheet && [easel(sheet, draw, { along: true, dim: 0.8, proto: { shell: 3 } })];
  }, hues: [{ line: [90, 110, 84], tones: [[34, 52, 48], [84, 138, 112], [226, 186, 98]] }, { line: [150, 100, 50], tones: [[62, 36, 24], [146, 88, 42], [252, 210, 118]] }, { line: [96, 130, 112], tones: [[26, 44, 42], [66, 118, 104], [168, 212, 176]] }] },

  { id: 'anjar', name: '旋纹彩陶', lat: 75, tight: 1.05, make(r, lat) {
    // 马家窑的罐子：几个旋心，水纹从一个流出来、流进下一个，绕罐子一圈不断
    const n = noise(r), many = r.pick([4, 4, 6]), arms = 2, hand = r.pick([1, -1]), tight = r.num(2.6, 3.4) * hand, up = r.num(6, 14), sheet = globe(lat), eye = many > 4 ? 7 : 9;
    const M1 = (y) => Math.log(Math.tan((45 + y / 2) * RAD)), hubs = range(many, (i) => ({ x: (FRONT + (i * 360) / many) * RAD, y: M1(up), sign: i % 2 ? -1 : 1, to: local(up, FRONT + (i * 360) / many, 20) }));
    const neck = [[1.075, 62, 68], [1.15, 65, 71]].map(([ratio, a, b]) => ({ ratio, sheet: plain(hoop(new Sheet(), 12, a, b), lat) }));
    // 一进一出的旋心排成一圈，线从这个绕出来、绕进那个，处处接得上
    const flow = (lat, lon) => { const y = M1(Math.max(-88, Math.min(88, lat))); let sum = 0; for (const h of hubs) { const u = (lon * RAD - h.x) / 2, v = (y - h.y) / 2; sum += h.sign * ((tight * Math.log(Math.sin(u) ** 2 + Math.sinh(v) ** 2)) / 2 + arms * Math.atan2(Math.cos(u) * Math.sinh(v), Math.sin(u) * Math.cosh(v))); } return sum / (2 * Math.PI); };
    const wrapped = (v) => v - Math.round(v);
    const draw = (pal) => { const [dark, mid, pale] = byLight(pal); return (p) => {
      const clay = mix(mid, pale, 0.12 + 0.5 * Math.max(0, n(p.x * 3, p.y * 5, p.z * 3, 3)));
      if (p.lat < -40) return p.lat > -43.5 || (p.lat < -47 && p.lat > -49) ? dark : clay; if (p.lat > 54) return p.lat < 57.5 || (p.lat > 60 && p.lat < 62) ? dark : clay;
      for (const h of hubs) { const q = h.to(p), d = q && Math.hypot(...q) / eye; if (d && d < 1.12) return d < 0.36 ? dark : d < 0.62 ? pale : d < 0.86 ? dark : clay; }
      const f = flow(p.lat, p.lon), wide = 1 / Math.max(1e-6, Math.hypot(wrapped(flow(p.lat + 0.5, p.lon) - f) * 2, (wrapped(flow(p.lat, p.lon + 0.5) - f) * 2) / cos(p.lat))), t = mod(f, 1), near = (c, w) => Math.abs(wrapped(t - c)) * wide < w;
      // 粗的一道黑，中间留白的地方宽了就再添一道两道细的
      if (t < 0.46) return wide > 22 && near(0.23, 1) ? pale : dark;
      return (wide > 30 ? near(0.62, 1) || near(0.84, 1) : wide > 13 && near(0.73, 1)) ? dark : clay;
    }; };
    const rim = (pal) => (p) => (mod(p.lon, 15) < 7.5 ? byLight(pal)[0] : byLight(pal)[1]);
    return done([easel(sheet, draw, { along: true, dim: 0.8 }), ...neck.map((l) => ({ ...easel(l.sheet, rim), ratio: l.ratio }))]);
  }, hues: [{ line: [110, 60, 34], tones: [[40, 28, 28], [218, 128, 62], [250, 226, 176]] }, { line: [96, 60, 40], tones: [[52, 32, 30], [194, 96, 58], [238, 200, 146]] }] },

  { id: 'anoracle', name: '甲骨文', lat: 30, bare: true, make(r, lat) {
    // 碎成一片一片的甲骨，刻着字，填着朱砂，里外几层各转各的，像一直在拼的拼图
    const n = noise(r), many = 3, order = range(GLYPHS.length).sort(() => r.next() - 0.5), art = GLYPHS.map((g) => sketch(g.map((p) => ({ p: p.map(([x, y]) => [x * 6.6, y * 7.6]), wide: 2.1, tone: 0 })))); let next = 0;
    const L = range(many, (j) => {
      // 低等级的排成两排，外面再垫两排不画的，免得边上的一片伸得太高
      const seeds = lat < 60 ? [[14, 10, 3], [-14, 10, 3], [46, 8, 0], [-46, 8, 0], [80, 3, 0], [-80, 3, 0]].flatMap(([a, m, k], q) => range(m, (i) => at(a + r.num(-k, k), ((i + (q % 2) / 2) * 360) / m + r.num(-3, 3) * k + j * 17))) : M.meshes.sunflower(r.int(33, 36)).map((v) => at(latOf(v) + r.num(-5, 5), lonOf(v) + r.num(-6, 6) + j * 50));
      const mesh = M.meshes.voronoi(seeds, lat < 60 ? 0 : 1), s = new Sheet(), bones = [], top = lat < 60 ? 29.6 : Math.min(lat, 78), low = (q) => { const y = latOf(q); return Math.abs(y) > top ? at(Math.sign(y) * top, lonOf(q)) : q; };
      for (const f of M.meshes.facesOf(mesh)) {
        // 往中间收一圈，留出缝；太近的角并掉；掉了几片
        const near = Math.min(...f.p.map((q, i) => Math.acos(dot(f.mid, slerp(q, f.p[(i + 1) % f.n], 0.5))) / RAD)), p = f.p.map((q) => low(slerp(q, f.mid, 2.45 / near))), pts = p.filter((q, i) => gap(q, p[(i + 1) % p.length]) > 0.1);
        if (pts.length < 3 || Math.abs(latOf(f.mid)) > top - 6 || r.odds(j ? 0.3 : 0.06)) continue;
        const mid = unit(pts.reduce(add)); if (pts.some((q) => gap(q, mid) > 0.396)) continue;
        s.face(pts, { color: 0, line: 'line' });
        const to = local(latOf(mid), lonOf(mid), 30), flat = pts.map((q) => to({ x: q[0], y: q[1], z: q[2] })), edge = (x, y) => Math.min(...flat.map(([ax, ay], i) => { const [bx, by] = flat[(i + 1) % flat.length], l = Math.hypot(bx - ax, by - ay); return Math.abs((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / l; }));
        const inside = (x, y) => { let odd = false; flat.forEach(([ax, ay], i) => { const [bx, by] = flat[(i + 1) % flat.length]; if (ay > y !== by > y && x < ax + ((bx - ax) * (y - ay)) / (by - ay)) odd = !odd; }); return odd; };
        // 放得下四个字就四个，不然两个，再不然一个
        const signs = ([[[8.6, 9.2], [8.6, -9.2], [-8.6, 9.2], [-8.6, -9.2]], [[8.6, 0], [-8.6, 0]], [[0, 9.2], [0, -9.2]], [[0, 0]]].find((set) => set.every(([x, y]) => inside(x, y) && edge(x, y) > 6.6)) ?? []).map(([x, y]) => ({ x, y, art: art[order[next++ % order.length]] }));
        bones.push({ to, edge, signs, dark: r.num(0, 0.5), burn: r.odds(0.4) ? [r.num(-9, 9), r.num(-9, 9), r.num(0, 180)] : null });
      }
      return { bones, sheet: plain(s, lat) };
    });
    const draw = (bones) => (pal) => { const [dark, mid, pale] = byLight(pal), red = [mid]; return (p) => {
      let best = null, d = 99; for (const b of bones) { const q = b.to(p); if (q && Math.hypot(...q) < d) { d = Math.hypot(...q); best = { b, q }; } } if (!best) return pale;
      const { b, q: [x, y] } = best, old = 0.5 + 0.5 * n(p.x * 4, p.y * 4, p.z * 4, 3), e = b.edge(x, y); let c = mix(pale, dark, 0.05 + 0.32 * b.dark * old + (e < 2.4 ? 0.22 : 0) + 0.08 * n(p.x * 26, p.y * 9, p.z * 26));
      for (const g of b.signs) if (Math.abs(x - g.x) < 9 && Math.abs(y - g.y) < 10) c = g.art(x - g.x, y - g.y, c, red);
      return c;
    }; };
    return L.every((l) => l.sheet) && L.map((l, j) => { const o = r.num(0, 6.3); return { ...easel(l.sheet, draw(l.bones)), colors: (pal) => (tone) => [...(tone === 'line' ? mix(byLight(pal)[2], byLight(pal)[0], 0.55) : mix(byLight(pal)[2], byLight(pal)[0], 0.12)).map(Math.round), 255], ratio: 1 - j * 0.24, rot: spin([Math.cos(o), 0, Math.sin(o)], lat < 60 ? j * 26 + r.num(2, 8) : r.num(3, 14)) }; });
  }, hues: [{ line: [150, 116, 76], tones: [[86, 58, 38], [196, 44, 32], [240, 224, 186]] }, { line: [120, 96, 70], tones: [[60, 44, 34], [150, 60, 40], [214, 188, 142]] }] },

  { id: 'anmirror', name: '规矩镜', lat: 75, bare: true, tight: 1.05, make(r, lat) {
    // 汉朝人把天地画在镜子背面：中间一块方的是地，外面一圈圈圆的是天。这里地和天各在各的层上，真的会转
    const lean = lift(at(r.num(-2, 2), FRONT + r.num(-3, 3))), n = noise(r), cap = Math.min(lat, 75), teeth = r.pick([30, 36]), clouds = r.pick([12, 15]), back = r.odds(0.5);
    const disk = new Sheet(); for (const v of [1, -1]) { for (const [a, b] of [[25, 48], [48, cap]]) hoop(disk, 12, v * a, v * b); disk.ring(range(12, (i) => disk.node(at(v * cap, i * 30))), { euler: true, color: 0, line: 'line' }); }
    const ring = (a, b) => { const s = new Sheet(); for (const v of [1, -1]) hoop(s, 15, v * a, v * b); return plain(s, lat); }, rust = (p) => Math.max(0, Math.min(0.6, 1.5 * n(p.x * 2.4, p.y * 2.4, p.z * 2.4, 2) - 0.05));
    const land = (pal) => { const [dark, mid, pale] = byLight(pal); return (p) => {
      const d = (90 - Math.abs(p.lat)) * 1.15, o = p.lon * RAD, x = d * Math.cos(o), y = d * Math.sin(o), ax = Math.abs(x), ay = Math.abs(y), big = Math.max(ax, ay), small = Math.min(ax, ay), k = (ax + ay) / Math.SQRT2, h = Math.abs(ax - ay) / Math.SQRT2, s = ay > ax ? x * Math.sign(y) : y * Math.sign(x), box = (u, v, a, b) => Math.max(Math.abs(u) - a, Math.abs(v) - b);
      const hi = mix(pale, mid, rust(p)), field = mix(dark, mid, 0.1 + 0.5 * rust(p));
      if (d < 11) return d < 9 ? glow(mix(pale, WHITE, 0.6 * (1 - d / 9))) : dark;
      // 方框；框的四边各长出一个 T，圆边上伸进来四个 L，四个角外面各扣一个 V；八颗乳钉
      const edge = Math.min(Math.abs(big - 24) - 1.9, box(small, big - 33, 2.1, 8), box(small, big - 41, 11.5, 2.1), box(s, big - 65, 2.1, 9), box(s - 5.5, big - 56, 7.6, 2.1), box(h, k - 100, 0.1, 0.1), h < 17 ? Math.abs(k - 51 - h) * 0.71 - 2.1 : 9, d > 71.5 ? Math.abs(d - 73) - 1.4 : 9);
      const c = mix(field, hi, cover(edge)), q = Math.hypot(small - 23, big - 52), z = Math.hypot(ax - 14, ay - 14);
      return z < 3 && big < 21 ? hi : q < 4.6 ? (q < 2.8 ? glow(hi) : dark) : c;
    }; };
    const skin = (kind, a, b) => (pal) => { const [dark, mid, pale] = byLight(pal); return (p) => {
      const t = (Math.abs(p.lat) - a) / (b - a), hi = mix(pale, mid, rust(p)), lo = mix(dark, mid, 0.08 + rust(p) * 0.4);
      if (kind === 0) return mod((p.lon * 48) / 360, 1) < 0.5 && t > 0.14 && t < 0.86 ? hi : lo; // 短齿
      if (kind === 1) return Math.abs(mod((p.lon * teeth) / 360, 1) - 0.5) * 2 < t ? glow(hi) : lo; // 三角的锯齿
      const u = mod((p.lon * clouds) / 360, 1), w = (360 / clouds) * cos(p.lat), y = (t - 0.5) * (b - a), wave = 4.2 * Math.sin(u * 2 * Math.PI), eye = Math.hypot((u - 0.25) * w, y + 2.6), low = Math.hypot((u - 0.75) * w, y - 2.6); // 流云
      return t < 0.08 || t > 0.92 || Math.abs(y - wave) < 1.5 || Math.min(eye, low) < 2 ? hi : lo;
    }; };
    const rings = [[0.79, 24, 36, 0], [0.89, 21, 33, 1], [1, 13, 31, 2]].map(([ratio, a, b, kind], j) => ({ ...easel(ring(a, b), skin(kind, a, b), { along: true, dim: 0.8 }), ratio, rot: back && j === 1 ? chain(lean, [1, 0, 0, 0]) : lean }));
    const core = plain(disk, lat); return core && rings.every((l) => l.sheet) && [{ ...easel(core, land, { along: true, dim: 0.75 }), ratio: 0.7, rot: chain(lean, spin([0, 1, 0], r.num(-20, 20))) }, ...rings];
  }, hues: [{ line: [120, 132, 124], tones: [[24, 32, 36], [74, 128, 112], [222, 226, 214]] }, { line: [130, 112, 84], tones: [[40, 34, 32], [112, 98, 74], [236, 214, 162]] }] },

  { id: 'ansishen', name: '四神瓦当', lat: 75, bare: true, make(r, lat) {
    // 屋檐上的圆瓦，东南西北各一片：青龙、朱雀、白虎、玄武。球转一圈，四方都守过一遍；上下两片是云纹
    const n = noise(r), R = 41, first = r.int(0, 3) * 90, s = new Sheet(), centres = [[0, 0], [0, 90], [0, 180], [0, 270], [90, 0], [-90, 0]], flip = r.pick([1, -1]);
    for (const [a, o] of centres) {
      const c = at(a, FRONT + o), u = Math.abs(a) > 80 ? [Math.cos((FRONT + 11) * RAD), 0, Math.sin((FRONT + 11) * RAD)] : [0, 1, 0], v = cross(c, u), P = (d, k, m) => { const w = ((k / m) * 360 + (Math.abs(a) > 80 ? 0 : 11.25)) * RAD; return unit(add(mul(c, Math.cos(d * RAD)), mul(add(mul(u, Math.cos(w)), mul(v, Math.sin(w))), Math.sin(d * RAD)))); };
      range(8, (k) => s.face([P(R, 2 * k, 16), P(R, 2 * k + 1, 16), P(R, 2 * k + 2, 16), P(21, k + 1, 8), P(21, k, 8)], { color: 0, line: 'line' })); s.face(range(8, (k) => P(21, k, 8)), { color: 0, line: 'line' });
    }
    const L = (p, wide, tone = 0) => ({ p, wide, tone }), F = (p, tone = 0) => ({ p, tone }), limbs = (all, w) => [...all.map((p) => L(p, w + 2.4, 1)), ...all.map((p) => L(p, w))];
    const claw = ([x, y], a) => [-38, 0, 38].map((k) => [[x, y], [x + 4.4 * Math.cos((a + k) * RAD), y + 4.4 * Math.sin((a + k) * RAD)]]), solid = (p) => [L([...p, p[0], p[1]], 2.4, 1), F(p)];
    const back = [[-13, 15], [-12.6, 7], [-6, 0.6], [3, 1.4], [11, 5], [19, 2.4], [24, -5], [30, -3], [31, 6], [26, 13], [19, 12.6]];
    const DRAGON = [...limbs([[[-10, 1], [-18, -1], [-20, -9]], [[-5, -2], [-10, -10], [-6, -18]], [[14, 2], [9, -8], [14, -16]], [[19, 0], [18, -9], [25, -15]]], 4), ...limbs([...claw([-20, -9], 215), ...claw([-6, -18], 235), ...claw([14, -16], 240), ...claw([25, -15], 270)], 1.7), ...limbs([[[-2, 4], [2, 14], [11, 22]], [[4, 5], [9, 13], [18, 20]], [[-12, 21], [-6, 28], [2, 29]]], 2.6),
      ...[[11, 4], [8, 6.4], [6, 9]].map(([m, w]) => L(back.slice(0, m), w + 2.6, 1)), ...[[11, 4], [8, 6.4], [6, 9]].map(([m, w]) => L(back.slice(0, m), w)), ...range(9, (i) => { const [x, y] = [[-12.8, 11], [-11.6, 5.4], [-8, 1.8], [-3, 0.4], [2, 1.2], [7, 3.2], [12, 4.6], [17, 3.4], [21, -0.4]][i]; return disc(x, y, 1.5, 1); }),
      ...solid([[-10, 18], [-13, 23], [-19, 24], [-24, 20.6], [-30, 18.4], [-29.6, 15], [-21, 14.6], [-15, 13]]), ...solid([[-13, 12.6], [-21, 12.4], [-28, 10.4], [-26, 7.4], [-17, 8.2]]), disc(-18.4, 19.6, 1.5, 1), L([[-25, 7], [-27, 2]], 1.8), L([[-26.6, 15], [-26, 12.6]], 1.5)];
    const TIGER = [...limbs([[[-12, -1], [-20, -7], [-26, -6]], [[-8, -5], [-10, -16], [-15, -23]], [[13, -4], [8, -15], [13, -22]], [[18, -2], [25, -11], [22, -19]]], 5), ...limbs([...claw([-26, -6], 180), ...claw([-15, -23], 220), ...claw([13, -22], 235), ...claw([22, -19], 260)], 1.8), ...limbs([[[19, 3], [28, 8], [30, 16], [24, 23], [15, 22], [14, 17]]], 4), ...solid([[-10, 13], [-2, 8], [8, 9], [17, 7], [22, 0], [17, -8], [8, -6], [-2, -8], [-11, -7], [-17, 2], [-18, 9]]), disc(-24, 22, 3.4, 0), disc(-12, 23, 3.4, 0), disc(-18, 14.4, 10.6, 1), disc(-18, 14.4, 9.4, 0), F([[-28, 12.6], [-20, 12.6], [-18, 8.4], [-26, 7.4]], 1), L([[-25, 12.4], [-24.6, 10.4]], 1.5), L([[-21.6, 12.4], [-21.4, 10.6]], 1.5), disc(-21, 17.4, 1.7, 1), L([[-15, 22], [-13, 18]], 1.5, 1), L([[-12, 17], [-10.6, 13]], 1.5, 1), ...range(5, (i) => L([[-6 + i * 5.4, 7], [-4 + i * 5.4, 1], [-6 + i * 5.4, -5]], 1.9, 1)), ...[[26, 5, 29, 3], [28, 13, 32, 13], [24, 20, 26, 24]].map(([a, b, c, d]) => L([[a, b], [c, d]], 1.6, 1))];
    const wing = (p, root, tips) => [...solid(p), ...tips.map((q) => L([root, q], 1.5, 1))];
    const BIRD = [...limbs([[[7, -6], [19, -5], [28, -3]], [[6, -9], [17, -13], [25, -13]], [[3, -11], [11, -19], [17, -24]]], 3.2), ...[[28, -3], [25, -13], [17, -24]].flatMap(([x, y]) => [disc(x, y, 4, 0), disc(x, y, 1.7, 1)]), ...wing([[-7, 5], [-16, 11], [-26, 14], [-31, 9], [-27, 5], [-30, 0], [-24, -2], [-25, -7], [-17, -7], [-8, -6]], [-8, 0], [[-26, 7], [-25, 1.6], [-20, -4]]), ...wing([[2, 6], [6, 17], [13, 28], [18, 22], [22, 23], [23, 15], [29, 13], [25, 6], [17, 1], [8, -3]], [6, 3], [[15, 21], [20, 16], [23, 8]]),
      ...limbs([[[-3, -11], [-4, -19], [-3, -26]], [[2, -11], [4, -19], [6, -26]]], 2.2), ...limbs([...claw([-3, -26], 262), ...claw([6, -26], 278)], 1.6), ...limbs([[[-6, 3], [-12, 11], [-9, 20]]], 5), ...solid([[-9, 8], [0, 7], [8, 1], [8, -8], [0, -13], [-9, -9], [-12, 0]]), disc(-9.6, 21, 4.8, 0), F([[-13, 23.4], [-21, 20], [-13, 17.8]]), disc(-24, 18, 2, 0), ...[[-15, 31], [-7, 33], [1, 29]].map((q) => L([[-9, 24], q], 1.8)), disc(-10.6, 21.8, 1.3, 1), ...[[-6, 2], [-1, 1], [4, -1], [-4, -4], [1, -5]].map(([x, y]) => L([[x - 1.8, y + 1.4], [x, y - 1], [x + 1.8, y + 1.4]], 1.3, 1))];
    const TURTLE = [...limbs([[[-12, -10], [-17, -22], [-21, -23]], [[-3, -14], [-5, -26], [-9, -27]], [[9, -13], [12, -25], [8, -27]], [[17, -9], [25, -18], [22, -21]], [[20, -4], [28, -7]]], 4.4), ...limbs([[[-15, 1], [-24, 4], [-28, 11]]], 5), disc(-27.4, 12, 4.2, 0), disc(-28, 13, 1.2, 1), { p: range(12, (i) => [2 + 21 * Math.cos(i * 30 * RAD), -2 + 15.6 * Math.sin(i * 30 * RAD)]), tone: 0 }, L(range(13, (i) => [2 + 17 * Math.cos(i * 30 * RAD), -2 + 11.8 * Math.sin(i * 30 * RAD)]), 1.4, 1), ...range(6, (i) => L([[2 + 8 * Math.cos(i * 60 * RAD), -2 + 5.6 * Math.sin(i * 60 * RAD)], [2 + 8 * Math.cos(i * 60 * RAD + RAD * 60), -2 + 5.6 * Math.sin(i * 60 * RAD + RAD * 60)]], 1.4, 1)), ...range(6, (i) => L([[2 + 8 * Math.cos(i * 60 * RAD), -2 + 5.6 * Math.sin(i * 60 * RAD)], [2 + 17 * Math.cos(i * 60 * RAD), -2 + 11.8 * Math.sin(i * 60 * RAD)]], 1.4, 1)),
      ...limbs([[[30, -13], [31, 1], [25, 13], [15, 14], [10, 4], [14, -8], [21, -2], [18, 14], [8, 24], [-6, 28], [-15, 24]]], 3.2), F([[-13, 27], [-20, 25], [-20, 21], [-12, 21.6]]), disc(-16.6, 24.4, 1, 1)];
    const CLOUD = range(4, (i) => { const c = Math.cos((i * 90 + 45) * RAD), z = Math.sin((i * 90 + 45) * RAD), T = (p) => p.map(([x, y]) => [x * c - y * z, x * z + y * c]); return [L(T([[0, 14], [0, 21]]), 2.6), ...[1, -1].map((v) => L(T([[0, 21], [v * 6, 28], [v * 14, 26], [v * 14, 18.6], [v * 8, 17.6], [v * 7, 21.6]]), 2.6)), L([[13 * Math.cos(i * 90 * RAD), 13 * Math.sin(i * 90 * RAD)], [34 * Math.cos(i * 90 * RAD), 34 * Math.sin(i * 90 * RAD)]], 2)]; }).flat();
    const arts = [DRAGON, BIRD, TIGER, TURTLE, CLOUD, CLOUD].map((l) => sketch(l)), tiles = centres.map(([a, o], i) => ({ to: local(a, FRONT + o * flip + first, 46), art: arts[i], cloud: i > 3 }));
    const draw = (pal) => { const [dark, mid, pale] = byLight(pal), ink = [pale, dark]; return (p) => {
      const age = n(p.x * 3, p.y * 3, p.z * 3, 3), grit = n(p.x * 28, p.y * 28, p.z * 28), field = shade(mix(mid, dark, 0.3), 1 + 0.16 * age + 0.06 * grit), hi = shade(pale, 1 + 0.14 * age + 0.05 * grit);
      for (const t of tiles) { const q = t.to(p); if (!q) continue; const d = Math.hypot(...q); if (d > 37) return hi; if (d > 34.6) return dark; if (t.cloud && d < 13) return d < 8.4 ? hi : d < 10.4 ? dark : d < 12.4 ? hi : field; return t.art(q[0], q[1], field, [hi, ink[1]]); }
      return field;
    }; };
    return done([easel(plain(s, lat), draw, { along: true, dim: 0.8 })]);
  }, hues: [{ line: [120, 120, 114], tones: [[52, 54, 58], [118, 118, 112], [208, 202, 186]] }, { line: [132, 112, 84], tones: [[62, 48, 38], [150, 122, 90], [230, 214, 184]] }] },
];
