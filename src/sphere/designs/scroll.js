// 中国：瓷器和书画
import { at, chain, cross, dot, latOf, lift, lonOf, RAD, spin, turn, unit } from '../vec.js';
import { byLight, chosen, truly } from '../colors.js';
import * as M from '../motifs.js';
import { Sheet } from '../sheet.js';
import { plain, range } from '../kit.js';
import { cover, glow, local, mix, noise, ramp, shade, sketch } from '../paint.js';
import { easel, globe } from './canvas.js';

const FRONT = 124, WHITE = [255, 255, 255], mod = (a, n) => ((a % n) + n) % n, off = (a, b) => mod(a - b + 180, 360) - 180;
/** 深中浅三种颜色：平时用原作的，玩家挑过的那种照玩家的，点了别的配色照配色 */
const dye = (pal, truth) => byLight(pal).map((c, i) => (truly(pal, c) ? truth[i] : c));
/** 原作里第四、第五种颜色：玩家动过颜色就用从配色里混出来的 */
const own = (pal, truth, told) => (pal.real && !pal.picked ? truth : told);
/** 离一段线多远 */
const toSeg = (x, y, [ax, ay], [bx, by]) => { const ux = bx - ax, uy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * ux + (y - ay) * uy) / (ux * ux + uy * uy || 1))); return Math.hypot(x - ax - ux * t, y - ay - uy * t); };
/** 一层涂了画的壳，朝里那面（恒星的颜色）也想要一种颜色时用：壳底色一律 back(调色板)，框架照画的颜色走 */
const skin = (sheet, draw, back, more = {}) => { const l = easel(sheet, draw, { along: true, dim: 0.9, ...more }); return { ...l, colors: (pal) => { const f = l.colors(pal), b = [...back(pal).map(Math.round), 255]; return (tone, ...a) => (tone === 'line' ? f(tone, ...a) : b); } }; };
/** 每一块填色先勾一道边 */
const inked = (list, wide = 1.5) => list.flatMap((q) => (q.wide ? [q] : [{ p: [...q.p, q.p[0], q.p[1]], wide, tone: 0 }, q]));

/** 几块多边形拼成的一个样子，外面一圈的边（两块共用的不算） */
const rimOf = (faces) => { const all = new Map(), key = (a, b) => [a, b].map(String).sort().join('|'); for (const f of faces) f.forEach((a, i) => { const b = f[(i + 1) % f.length], k = key(a, b); all.set(k, all.has(k) ? null : [a, b]); }); return [...all.values()].filter(Boolean); };
/** 五头牛，头都朝右（转的方向）。[横, 竖] 几度，脚底在 -28。faces 拼成身子，folds 是粗墨线，eye 眼睛、nose 鼻头在哪 */
const FAR = (w) => [[[-14, -10], [-8, -10], [-9.2, -19], [-8.2 + w, -28], [-13 + w, -28], [-13.6, -19]], [[4, -10.5], [10, -10], [8.2, -19], [8 - w, -28], [3.2 - w, -28], [3.4, -19]]];
const LEGS = (w) => [[[-22.5, -9], [-14, -10], [-17.9, -18.5], [-17.4 - w, -28], [-22.2 - w, -28], [-22.7, -18.5]], [[10, -10], [18.5, -8], [17.4, -18.5], [18 + w, -28], [13 + w, -28], [12.5, -18.5]]];
const TRUNK = [[[-22.5, -9], [-14, -10], [-8, -10], [-2, -11.5], [-2, 13], [-10, 12.6], [-19.6, 14.6], [-25, 7.4]], [[-2, -11.5], [4, -10.5], [10, -10], [18.5, -8], [21, 3], [17, 15], [8, 17], [-2, 13]]];
const FOLD = [[[-12, 11], [-10, 4], [-12.4, -3], [-15, -9]], [[12.4, 13], [8.6, 6], [8.8, -2], [11, -8.4]], [[-7, -7], [-2, -8.6], [4, -7.6]]];
const TAIL = [[[-25, 7.4], [-29.6, 2], [-30, -6]], [[-19.6, 14.6], [-26, 13], [-31, 6.6], [-31.5, -1.6]]];
const OXEN = [
  { w: 2, neck: [[[17, 15], [21, 3], [28.4, 8.4], [25.6, 19]], [[25.6, 19], [28.4, 8.4], [35.6, 3.4], [40, 7], [33.6, 18.6]]], horns: [[[25.6, 19], [26.6, 25], [32, 28]]], folds: [[[20, 13], [22, 9], [21.6, 5.4]], [[22.6, 15.6], [24.6, 11], [24.2, 7.4]]], eye: [31.4, 14.2], nose: [37, 6.6], ear: [28, 16], tail: 1 }, // 昂着头走
  { w: 0.6, neck: [[[17, 15], [21, 3], [28, 0.4], [29.5, 10.4]], [[29.5, 10.4], [28, 0.4], [28, -9.6], [32.6, -14.4], [37.4, -11], [36.6, 1.4]]], horns: [[[29.5, 10.4], [35, 13.6], [39.5, 10.4]]], folds: [[[20, 13], [22.6, 8.4], [22, 4.4]], [[23.6, 11.6], [25.8, 7], [25.2, 3]]], eye: [32.8, 2], nose: [33, -10.8], ear: [30.8, 7], tail: 0 }, // 低头
  { front: true, faces: [[[-11, -9], [-4.4, -10], [-4.6, -19], [-4.4, -28], [-9.4, -28], [-9.6, -19]], [[4.4, -10], [11, -9], [9.6, -19], [9.4, -28], [4.4, -28], [4.6, -19]], [[-11, -9], [-4.4, -10], [4.4, -10], [11, -9], [14, 2], [12, 13], [5.4, 17], [-5.4, 17], [-12, 13], [-14, 2]], [[-5.4, 17], [5.4, 17], [6, 22.5], [-6, 22.5]], [[5.4, 17], [6, 22.5], [13.6, 18.4]], [[-6, 22.5], [-5.4, 17], [-13.6, 18.4]]], horns: [[[-6, 22.5], [-12, 23.4], [-13, 29]], [[6, 22.5], [12, 23.4], [13, 29]]], folds: [[[-11.4, 9], [-9.4, 2], [-10.6, -5]], [[11.4, 9], [9.4, 2], [10.6, -5]], [[-4, -6], [0, -8.6], [4, -6]]] }, // 正对着人
  { w: 1.6, neck: [[[17, 15], [21, 3], [27, 9.6], [28.6, 18.6], [22.4, 25]], [[17, 15], [22.4, 25], [14.4, 27.4], [4.6, 26], [2, 21.6], [9, 21]]], horns: [[[22.4, 25], [28.4, 29.4]]], folds: [[[20.4, 13.4], [23, 11], [23.6, 7.6]], [[21, 17.6], [25, 16.4], [26.2, 12]]], eye: [13, 24.4], nose: [5, 23.6], ear: [18.8, 22], tail: 1 }, // 扭头往回看
  { w: 1.2, neck: [[[17, 15], [21, 3], [28, 4.6], [27.6, 15.6]], [[27.6, 15.6], [28, 4.6], [34, -3], [39, 0.2], [36.4, 13.2]]], horns: [[[27.6, 15.6], [30, 21.5], [36, 22.4]]], folds: [[[20, 13], [22.4, 9], [21.8, 5]], [[23.6, 14], [25.8, 9.6], [25.2, 5.6]]], eye: [32.8, 9.6], nose: [35.8, 0.2], ear: [29.8, 12.6], tail: 0, halter: true }, // 五头里就它套着笼头
].map((o) => (o.front ? { ...o, far: [] } : { ...o, far: FAR(o.w), faces: [...FAR(o.w), ...LEGS(o.w), ...TRUNK, ...o.neck], folds: [...FOLD, ...o.folds] }));
/** 画卷开头那一丛荆棘，根在 0。颜色：0 枝 1 叶 */
const BUSH = sketch([...[[-15, 15], [-10, 24], [-3, 30], [5, 27], [12, 21], [16, 12]].map(([x, y]) => ({ p: [[x * 0.08, 0], [x * 0.45, y * 0.5], [x, y]], wide: 1.5, tone: 0 })), ...[[-13, 11], [-9, 17], [-12, 21], [-5, 22], [-2, 28], [-6, 12], [3, 17], [5, 23], [2, 9], [9, 14], [13, 19], [14, 11], [10, 25], [7, 7]].map(([x, y], i) => ({ p: [[x - 2.4, y - 0.6], [x, y + 1.7], [x + 2.6, y + 0.8], [x + 0.2, y - 1.4]], tone: i % 4 ? 1 : 0 }))]);
/** 题字：一个字三格宽三格高，行书的样子 */
const WORDS = ['### .#. ###', '### #.# ###', '.#. ### #.#', '### .#. .#.', '#.# ### #.#', '.#. ### .#.', '##. .## ##.', '### ##. #.#', '.## ##. .##', '#.. ### ..#'];
/** 点在不在一块里 */
const inside = (f, x, y) => { let odd = false; for (let i = 0, j = f.length - 1; i < f.length; j = i++) { const [ax, ay] = f[j], [bx, by] = f[i]; if (ay > y !== by > y && x < ax + ((bx - ax) * (y - ay)) / (by - ay)) odd = !odd; } return odd; };
/** 牛的正脸：长脸、白鼻头、两只眼睛分在两边 */
const FACE = sketch([{ p: [[-5.6, 22], [5.6, 22], [6.4, 15], [4.4, 5], [3.8, -2], [0, -4.4], [-3.8, -2], [-4.4, 5], [-6.4, 15]], tone: 0 }, { p: [[-5.6, 22], [-6.6, 15], [-4.6, 5], [-4, -2], [0, -4.6], [4, -2], [4.6, 5], [6.6, 15], [5.6, 22]], wide: 1.5, tone: 1 }, { p: [[-3.4, 3], [3.4, 3], [3.6, -2], [0, -3.6], [-3.6, -2]], tone: 2 }, { p: [[-1.6, 0], [-1.5, 0.2]], wide: 1.6, tone: 1 }, { p: [[1.6, 0], [1.5, 0.2]], wide: 1.6, tone: 1 }, { p: [[0, 19], [0, 8]], wide: 1.5, tone: 3 }]);

/** 一段长卷：上下两排纸，一格 step 度宽，[lon0, lon1]。edge(哪头, 高) 那一头的纸边进出几度（烧出来的豁口）；holes 正中间烧穿的洞 [第几条竖缝, 多大] */
function scroll(lon0, lon1, half, { step = 22, edge, holes = [] }) {
  const s = new Sheet(), m = Math.max(2, Math.round((lon1 - lon0) / step)), X = (k) => lon0 + ((lon1 - lon0) * k) / m, P = (x, y) => at(y, x), hole = new Map(holes), rows = [half, half * 0.62, half * 0.3, 0];
  const cut = (k, v) => { const side = k === 0 ? 0 : 1; return rows.map((y) => P(X(k) + edge(side, y * v), y * v)); }; // 一头的豁口，从外边到中间
  for (let k = 0; k < m; k++) for (const v of [1, -1]) {
    const mid = (j, w) => { const h = hole.get(j); return h ? (w > 0 ? [P(X(j) + h, 0), P(X(j) + h * 0.72, v * h * 0.72), P(X(j), v * h)] : [P(X(j), v * h), P(X(j) - h * 0.72, v * h * 0.72), P(X(j) - h, 0)]) : [P(X(j), 0)]; };
    const left = k === 0 ? cut(0, v) : [P(X(k), v * half)], right = k === m - 1 ? cut(m, v).reverse() : [P(X(k + 1), v * half)];
    const low = k === 0 ? [] : mid(k, 1).reverse(), top = k === m - 1 ? [] : mid(k + 1, -1);
    const ring = [...left, ...low, ...top.reverse(), ...right];
    s.face(ring, { color: 0, line: 'line', euler: ring.map((p, i) => i === ring.length - 1) });
  }
  return { sheet: s, spots: holes.map(([k, h]) => [X(k), h]) };
}

/** 汴河上的东西。颜色：0 墨 1 木头 2 席子 3 柳绿 4 瓦灰 5 红 6 粉墙 */
const BOAT = sketch(inked([{ p: [[-24, 5], [-20, -3], [14, -3.4], [24, 4], [27, 8], [19, 3.4], [-18, 2.6]], tone: 1 }, { p: [[-17, 2], [-17, 8], [-12, 11.4], [-5, 11.4], [-3, 8], [-3, 2]], tone: 2 }, { p: [[-3, 2], [-3, 9], [2, 12.6], [10, 12.4], [14, 8.4], [14, 2]], tone: 2 }, { p: [[-21, 1], [18, 1]], wide: 1.3, tone: 0 }, { p: [[-10, 3], [-10, 11]], wide: 1.2, tone: 1 }, { p: [[4, 3], [4, 12]], wide: 1.2, tone: 1 }, { p: [[-2.6, 10], [-2.6, 34]], wide: 1.5, tone: 1 }, { p: [[-2.6, 33], [12, 14], [23, 6]], wide: 0.9, tone: 0 }, { p: [[-2.6, 33], [-14, 15], [-22, 6]], wide: 0.9, tone: 0 }, { p: [[19, 5], [19, 10]], wide: 1.8, tone: 5 }, { p: [[-20, 5], [-20, 10]], wide: 1.8, tone: 6 }]));
const SKIFF = sketch(inked([{ p: [[-14, 3], [-10, -2], [9, -2], [15, 3], [9, 1.6], [-9, 1.6]], tone: 1 }, { p: [[-6, 1.4], [-6, 5], [-2, 7.6], [4, 7.4], [7, 4.6], [7, 1.4]], tone: 2 }, { p: [[11, 2], [11, 8]], wide: 1.8, tone: 0 }, { p: [[11, 7], [18, -5]], wide: 0.9, tone: 0 }]));
const HOUSE = sketch(inked([{ p: [[-11, 0], [-11, 7], [11, 7], [11, 0]], tone: 6 }, { p: [[-15, 6], [-10, 13.6], [10, 13.6], [15, 6]], tone: 4 }, { p: [[-7, 0], [-7, 6]], wide: 1.3, tone: 1 }, { p: [[0, 0], [0, 6]], wide: 1.3, tone: 1 }, { p: [[7, 0], [7, 6]], wide: 1.3, tone: 1 }, { p: [[-3.6, 1.4], [-3.6, 4]], wide: 2, tone: 5 }]));
const WILLOW = sketch([{ p: [[0, 0], [1.6, 6], [-0.6, 11], [2, 17]], wide: 2.6, tone: 0 }, ...[[-10, 4], [-7, 2], [-3.6, 6], [3, 7], [7, 3], [10.6, 5], [0, 12]].map(([x, y], i) => ({ p: [[x * 0.25, 18], [x * 0.75, 20.5 - Math.abs(x) * 0.2], [x, 14], [x * 1.04, y]], wide: 1.7, tone: i % 3 === 1 ? 0 : 3 })), { p: [[-6, 18], [0, 22], [7, 18.6], [3, 15.6], [-3, 15.6]], tone: 3 }]);

/** 一道浪的侧面：u 从 0 到 1 是一个浪，慢慢爬上去，浪头往前探，陡陡落下来 */
const SURF = [[0, 0], [0.3, 0.3], [0.52, 0.72], [0.68, 1], [0.76, 0.5], [0.88, 0.1], [1, 0]];
const surf = (u) => { const i = SURF.findIndex((q) => q[0] > u) - 1, [a, b] = [SURF[Math.max(0, i)], SURF[i + 1] ?? SURF.at(-1)]; return b === a ? 0 : a[1] + ((b[1] - a[1]) * (u - a[0])) / (b[0] - a[0]); };

/** 公鸡、母鸡，头朝右，脚底在 0。颜色：0 青花勾的边 1 红 2 黄 3 绿 4 深蓝 5 白 */
const ROOSTER = sketch(inked([
  { p: [[-3, 12], [-4, 6], [-3, 0], [-6, -0.6]], wide: 1.7, tone: 2 }, { p: [[2, 12], [3, 6], [2, 0], [5.4, -0.4]], wide: 1.7, tone: 2 },
  { p: [[-8, 13], [-16, 18], [-20, 13], [-20, 5], [-24, 12], [-22, 20], [-16, 24]], tone: 4 },
  { p: [[-8, 17], [-15, 26], [-22, 27], [-27, 19], [-27, 10], [-31, 20], [-27, 30], [-18, 33], [-9, 25]], tone: 3 },
  { p: [[-8, 20], [-12, 30], [-18, 36], [-26, 36], [-20, 40], [-11, 37], [-5, 26]], tone: 4 },
  { p: [[-12, 19], [-10, 12], [-3, 8.6], [5, 10], [10.5, 16], [11.5, 24], [6, 27], [0, 21], [-7, 22]], tone: 1 },
  { p: [[-9, 18], [-3, 12.4], [4, 14], [4, 18.4], [-3, 20]], tone: 3 }, { p: [[-6, 16.6], [-1, 14.4], [2.6, 15.6]], wide: 1.4, tone: 5 },
  { p: [[3, 20], [7, 15.6], [12, 16.4], [14, 23], [13.4, 30], [8, 33], [6, 27]], tone: 2 }, { p: [[6, 21], [8.4, 26], [9.4, 30]], wide: 1.2, tone: 1 }, { p: [[10, 19], [11, 24], [11.4, 28]], wide: 1.2, tone: 1 },
  { p: [[8, 31], [13.6, 29.6], [15.4, 33.6], [12, 36.6], [8, 35.6]], tone: 1 }, { p: [[7, 35], [6.6, 40], [9.6, 38.6], [11, 42], [13, 38.8], [16, 40.4], [15.4, 35.6]], tone: 1 },
  { p: [[13, 30], [16.4, 27.6], [14.8, 24], [12, 26]], tone: 1 }, { p: [[15, 34.6], [20, 32.4], [15, 31]], tone: 2 }, { p: [[12.6, 34], [12.8, 34.2]], wide: 1.8, tone: 5 },
]));
const HEN = sketch(inked([
  { p: [[-3, 9], [-4, 4], [-3, 0], [-6, -0.4]], wide: 1.6, tone: 2 }, { p: [[2, 9], [3, 4], [2, 0], [5, -0.4]], wide: 1.6, tone: 2 },
  { p: [[-9, 14], [-19, 23], [-21, 17], [-15, 9]], tone: 4 },
  { p: [[-14, 17], [-12, 9], [-4, 5.6], [5, 7], [10, 12], [8, 18.6], [0, 18], [-8, 19]], tone: 2 },
  { p: [[-10, 15], [-4, 9], [4, 11], [2, 15.6], [-4, 16.6]], tone: 1 }, { p: [[-6, 13.6], [-1, 11.6], [2, 12.6]], wide: 1.3, tone: 2 },
  { p: [[4, 17], [9, 11], [15, 9], [20, 5], [23, 8], [19, 14], [12, 18]], tone: 2 }, { p: [[17, 13.6], [21, 14.6], [21.4, 11], [24.6, 11], [22.6, 7.4]], tone: 1 }, { p: [[21, 6], [24, 1.6], [19.4, 4.4]], tone: 5 }, { p: [[20.4, 8.8], [20.6, 9]], wide: 1.7, tone: 0 },
]));
/** 小鸡：一个团子，一个脑袋 */
const CHICK = sketch(inked([{ p: [[-1, 3], [-1, 0]], wide: 1.3, tone: 0 }, { p: [[1.4, 3], [1.4, 0]], wide: 1.3, tone: 0 }, { p: [[-5.4, 6.4], [-3, 2.4], [2, 2.4], [4.4, 5.4], [1, 7.6], [-3, 7]], tone: 6 }, { p: [[1.6, 7], [4.6, 5.6], [7, 8], [5, 10.6], [2, 9.8]], tone: 6 }, { p: [[7.2, 8.6], [9.6, 7.8]], wide: 1.4, tone: 1 }, { p: [[4.8, 8.6], [5, 8.7]], wide: 1.3, tone: 0 }]));
/** 太湖石和石头边的花 */
const ROCK = sketch(inked([
  { p: [[-9, 0], [-11, 10], [-7, 17], [-9, 25], [-3, 32], [2, 27], [6, 30], [9, 21], [6, 14], [11, 8], [10, 0]], tone: 4 }, { p: [[-4, 22], [-1, 26], [1, 21], [-2, 18]], tone: 5 }, { p: [[1, 11], [4, 15], [6, 10], [3, 7]], tone: 5 }, { p: [[-6, 8], [-4, 12], [-2.6, 6]], tone: 5 },
  { p: [[8, 14], [14, 22], [16, 30]], wide: 1.5, tone: 3 }, { p: [[-8, 14], [-14, 18], [-17, 24]], wide: 1.5, tone: 3 }, { p: [[10, 17], [16, 13], [21, 16], [15, 19]], tone: 3 }, { p: [[13, 23], [20, 21], [23, 26], [17, 27]], tone: 3 }, { p: [[-11, 15], [-18, 11], [-21, 16], [-15, 18]], tone: 3 },
  ...[[16, 33, 5.4], [-17, 27, 4.8]].flatMap(([x, y, k]) => [{ p: range(10, (i) => [x + k * (i % 2 ? 0.78 : 1.1) * Math.cos(i * 36 * RAD), y + k * (i % 2 ? 0.78 : 1.1) * Math.sin(i * 36 * RAD)]), tone: 1 }, { p: range(6, (i) => [x + 1.7 * Math.cos(i * 60 * RAD), y + 1.7 * Math.sin(i * 60 * RAD)]), tone: 2 }]),
]));
/** 一丛兰草 */
const GRASS = sketch([[-13, 15], [-9, 22], [-3, 27], [4, 25], [10, 20], [14, 12]].map(([x, y], i) => ({ p: [[(i - 2.5) * 1.6, 0], [x * 0.5, y * 0.75], [x, y]], wide: 1.8, tone: i % 2 ? 3 : 4 })).concat([[-6, 29], [8, 27]].map(([x, y]) => ({ p: range(8, (i) => [x + (i % 2 ? 1.6 : 3.6) * Math.cos(i * 45 * RAD), y + (i % 2 ? 1.6 : 3.6) * Math.sin(i * 45 * RAD)]), tone: 1 }))));

/** 球面上一点为中心摊平了量：[往右几度, 往上几度] → 球面上的点（paint.js 的 local 反过来） */
const spot = (lat, lon) => { const c = at(lat, lon), e = at(0, lon + 90), up = at(lat + 90, lon); return ([x, y]) => { const d = Math.hypot(x, y) || 1e-9, s = Math.sin(d * RAD) / d, k = Math.cos(d * RAD); return unit([0, 1, 2].map((i) => c[i] * k + (e[i] * x + up[i] * y) * s)); }; };
/** 杯口上长出来的花叶，一块块多边形：many 瓣的一朵花（花心一块、一瓣一块；solid 是整个一块）、一片大叶子、一片小叶子、一块太湖石 */
const BLOOM = (k, many, solid) => { const P = (r, i) => [r * Math.sin((i * 360 * RAD) / many), r * Math.cos((i * 360 * RAD) / many)], core = many * 0.76, dip = k * 0.84; return solid ? [range(many * 2, (i) => P(i % 2 ? k : dip, i / 2))] : [range(many, (i) => P(core, i)), ...range(many, (i) => [P(core, i), P(core, i + 1), P(dip, i + 1), P(k, i + 0.5), P(dip, i)])]; };
const LEAF = [[-3, -17], [-9, -7], [-10, 3], [-6, 12], [0, 19], [6, 12], [10, 3], [9, -7], [3, -17]], SPRIG = [[0, -10], [-5, -3], [-4.6, 4], [0, 11], [4.6, 4], [5, -3]], STONE = [[-11, -17], [-14, -7], [-9, 1], [-12, 11], [-5, 20], [2, 14], [8, 18], [12, 7], [8, -2], [14, -9], [12, -17]];
/** 葵花口的盆：many 瓣，口沿在 rim 度，两瓣之间凹下去 dip 度，盆底到 -75 度封住 */
function mallow(many, rim, dip) {
  const s = new Sheet(), D = 360 / many, last = rim - dip * 0.5, steps = Math.ceil((last + 75) / 24), rows = range(steps, (k) => -75 + ((last + 75) * k) / steps), P = (y, k) => at(y, k * D);
  for (let i = 0; i < many; i++) for (const h of [0, 0.5]) {
    const quad = (a, b) => s.face([P(a, i + h), P(a, i + h + 0.5), P(b, i + h + 0.5), P(b, i + h)], { color: 0, line: 'line', euler: [true, false, true, false] }), low = rows.at(-1), top = h ? [P(rim - dip, i + 1), P(rim - dip * 0.2, i + 0.8), P(rim, i + 0.5)] : [P(rim, i + 0.5), P(rim - dip * 0.2, i + 0.2), P(rim - dip, i)];
    rows.slice(1).forEach((b, k) => quad(rows[k], b)); s.face([P(low, i + h), P(low, i + h + 0.5), ...top], { color: 0, line: 'line', euler: [true, false, false, false, false] });
  }
  s.ring(range(many * 2, (i) => s.node(P(-75, i / 2))), { color: 0, line: 'line', euler: true });
  return s;
}
/** 一到十，写在盆底：一笔两头的点 */
const TEN = [[[[-9, 0], [9, 0]]], [[[-6, 5], [6, 5]], [[-9, -6], [9, -6]]], [[[-8, 8], [8, 8]], [[-6, 0], [6, 0]], [[-9, -8], [9, -8]]], [[[-9, 7], [9, 7]], [[-9, 7], [-9, -7]], [[9, 7], [9, -7]], [[-9, -7], [9, -7]], [[-3, 7], [-5, -2]], [[3, 7], [4, -1], [8, -1]]], [[[-8, 9], [8, 9]], [[0, 9], [-3, -8]], [[-7, 1], [6, 1], [5, -8]], [[-10, -8], [10, -8]]], [[[0, 10], [1, 6]], [[-10, 3], [10, 3]], [[-3, -1], [-8, -9]], [[3, -1], [8, -9]]], [[[-9, 1], [9, 4]], [[0, 10], [0, -7], [3, -9], [9, -8], [9, -5]]]];

/** 大瓶肚子上的画，一扇 22 度宽、52 度高：象驮宝瓶、三只羊、鱼和磬、凤凰、仙山楼阁、古鼎。颜色：0 墨 1 红 2 绿 3 金 4 白 5 蓝 */
const disc = (x, y, k, tone) => ({ p: range(8, (i) => [x + k * Math.cos(i * 45 * RAD), y + k * Math.sin(i * 45 * RAD)]), tone });
const VIEWS = [
  inked([{ p: [[-6, -20], [-6, -12]], wide: 3.4, tone: 4 }, { p: [[5, -20], [5, -12]], wide: 3.4, tone: 4 }, { p: [[-9, -10], [-6, -4], [4, -3], [8, -8], [7, -14], [-7, -14]], tone: 4 }, { p: [[7, -7], [10, -11], [9, -17]], wide: 2.4, tone: 4 }, { p: [[-4, -3], [4, -3], [4, -8], [-4, -8]], tone: 1 }, { p: [[-3, -2], [3, -2], [4, 4], [2, 9], [3, 13], [-3, 13], [-2, 9], [-4, 4]], tone: 5 }, disc(0, 18, 4, 1), disc(-5, 16, 2.4, 2), disc(5, 16, 2.4, 2)], 1.4),
  inked([disc(4, 17, 4, 1), ...[[-3, -17, 4], [4, -9, 4], [-4, 0, 4]].flatMap(([x, y, k]) => [{ p: [[x - 5, y - 2], [x - 4, y + 3], [x + 3, y + 3], [x + 5, y], [x + 3, y - 3]], tone: k }, disc(x + 5, y + 4, 2.2, k), { p: [[x - 3, y - 2], [x - 3, y - 6]], wide: 1.5, tone: 0 }, { p: [[x + 3, y - 2], [x + 3, y - 6]], wide: 1.5, tone: 0 }]), { p: [[-9, 10], [-6, 15], [-2, 12]], tone: 2 }], 1.4),
  [{ p: [[-8, 14], [0, 20], [8, 14], [4, 12], [0, 15], [-4, 12]], tone: 3 }, { p: [[0, 14], [0, 6]], wide: 1.4, tone: 1 }, ...[[-3, -2, 1], [4, -14, -1]].flatMap(([x, y, s]) => [{ p: [[x - 7 * s, y], [x - 2 * s, y + 4], [x + 4 * s, y + 1], [x + 4 * s, y - 2], [x - 2 * s, y - 4]], tone: 1 }, { p: [[x + 3 * s, y], [x + 8 * s, y + 4], [x + 8 * s, y - 4]], tone: 3 }, disc(x - 4 * s, y + 0.6, 1, 4)])],
  [disc(-4, 17, 4.4, 1), { p: [[-6, -8], [0, -1], [6, 4], [7, 9], [3, 7], [-3, 3]], tone: 3 }, { p: [[-2, 0], [-8, 5], [-9, -2]], tone: 2 }, ...[[-9, -21], [-3, -23], [4, -21]].map(([x, y], i) => ({ p: [[-3, -4], [x * 0.7 - 1, -12], [x, y]], wide: 2.4, tone: [1, 5, 2][i] })), disc(6, 9, 2.2, 1)],
  [{ p: [[-11, -24], [-8, -8], [-4, -2], [0, -10], [4, 0], [8, -7], [11, -24]], tone: 2 }, { p: [[-3, 2], [9, 2], [9, 8], [-3, 8]], tone: 4 }, { p: [[-5, 8], [11, 8], [6, 14], [0, 14]], tone: 1 }, { p: [[3, 14], [3, 18]], wide: 1.6, tone: 3 }, { p: [[-10, 12], [-6, 15], [-3, 18]], wide: 2.4, tone: 4 }, { p: [[-9, -14], [0, -17], [9, -13]], wide: 1.6, tone: 5 }],
  [{ p: [[-5, -18], [-4, -10]], wide: 2.4, tone: 0 }, { p: [[5, -18], [4, -10]], wide: 2.4, tone: 0 }, { p: [[-8, 1], [-7, -9], [0, -12], [7, -9], [8, 1]], tone: 5 }, { p: [[-9, 1], [9, 1]], wide: 2.4, tone: 3 }, { p: [[-7, 2], [-7, 8]], wide: 1.8, tone: 3 }, { p: [[7, 2], [7, 8]], wide: 1.8, tone: 3 }, { p: [[0, 4], [-3, 10], [1, 15], [-1, 20]], wide: 1.8, tone: 1 }],
].map(sketch);

/** 龙头，朝右，脖子接在原点。颜色：0 白 1 釉的蓝 2 浅蓝 */
const DRAGON = sketch([
  ...[[[-3, 6], [-12, 9], [-19, 7], [-27, 10]], [[-4, 1], [-13, 2.6], [-20, -0.6], [-28, 2]], [[-4, -4], [-12, -5], [-19, -8], [-26, -7]], [[-2, -7], [-8, -11], [-15, -13], [-20, -17]]].map((p) => ({ p, wide: 2.6, tone: 0 })),
  { p: [[1, 9], [-5, 14], [-13, 16], [-21, 14]], wide: 2.8, tone: 0 }, { p: [[-9, 15.4], [-13, 20], [-18, 21]], wide: 2.2, tone: 0 }, { p: [[7, -7], [5, -13], [0, -16]], wide: 2, tone: 0 }, { p: [[13, -7], [12, -13], [8, -18]], wide: 1.8, tone: 0 },
  { p: [[21, 11], [26, 15.6], [31, 13], [35, 16]], wide: 1.6, tone: 0 }, { p: [[-7, -6], [-8, 4], [-3, 10], [5, 10.4], [10, 7], [16, 9], [22, 13], [26, 10], [24, 5.4], [16, 3], [9, 1.4], [3, -1]], tone: 0 },
  { p: [[-6, -7], [2, -3.6], [9, -3.4], [15, -4], [19, -1.4], [20.6, -5.6], [14.6, -8.6], [6, -9], [-1, -9.6]], tone: 0 }, { p: [[5, -1.6], [12, -0.8], [17, 0.6], [21, -0.4]], wide: 1.4, tone: 2 },
  { p: [[-3, 10.4], [5, 11.4], [11, 8.4]], wide: 2.4, tone: 0 }, { p: [[2.6, 5.4], [5, 5.4]], wide: 2.7, tone: 1 }, { p: [[-2, 1], [-1, -4], [2, -7]], wide: 1.3, tone: 2 }, { p: [[21.6, 9], [22.4, 8.4]], wide: 1.5, tone: 1 }, { p: [[10.6, 4.6], [16, 5.8]], wide: 1.2, tone: 2 },
]);
/** 一条腿三只爪，腿往 way 那边伸，肘上飘一缕火焰 */
const leg = (flip) => { const f = (p) => p.map(([x, y]) => [x, y * flip]); return sketch([{ p: f([[-1, 0], [4, 7], [0, 14], [7, 19]]), wide: 5, tone: 0 }, ...[[[7, 19], [13, 17], [17, 20]], [[7, 19], [11, 24], [15, 26]], [[7, 19], [4, 24], [6, 28]]].map((p) => ({ p: f(p), wide: 2, tone: 0 })), { p: f([[0, 13], [-7, 12], [-10, 17], [-17, 15]]), wide: 1.8, tone: 0 }, { p: f([[1, 14], [-5, 17], [-8, 22]]), wide: 1.6, tone: 0 }]); };
const LEG = [leg(1), leg(-1)];

/** 一片花瓣：朝 a 度，从离花心 base 度长到 long 度，最宽 wide 度。回 [t 从根到尖几成, v 离中线几成]，不在里面回 null */
const petal = (x, y, { a, base, long, wide, bend = 0 }) => { const c = Math.cos(a * RAD), s = Math.sin(a * RAD), u = x * c + y * s, t = (u - base) / (long - base); if (t < 0 || t > 1) return null; const v = (y * c - x * s - bend * t * t) / (wide * Math.sin(Math.PI * t ** 0.72) ** 0.62 * (1 - 0.18 * t) + 0.01); return Math.abs(v) < 1 ? [t, v, (1 - Math.abs(v)) * wide * Math.sin(Math.PI * t ** 0.72) ** 0.62, (1 - t) * (long - base)] : null; };

export default [
  { id: 'scoxen', name: '五牛图', lat: 60, bare: true, tight: 1.12, hues: [{ line: [70, 44, 32], tones: [[62, 40, 34], [186, 120, 58], [238, 220, 184]] }], make(r, lat) {
    // 五头牛分三层，里外差不多大，越靠里走得越快，一直在互相超过。牛走在画纸前头：里面那圈就是裱好的那张麻纸，只有一丛荆棘、几方印、两段题字，别处都空着
    const n = noise(r), first = r.int(0, 4), order = r.pick([[0, 1, 2, 3, 4], [4, 1, 2, 3, 0], [1, 3, 2, 0, 4]]), herd = range(3, () => ({ s: new Sheet(), draws: [] }));
    range(5, (i) => {
      const who = order[(first + i) % 5], o = OXEN[who], { s, draws } = herd[[0, 1, 0, 1, 2][i]], lon = FRONT + i * 72 + r.num(-3, 3) - (o.front ? 0 : 6), P = ([x, y]) => at(y, lon + x / Math.cos(y * RAD)), string = (p) => p.slice(1).forEach((b, k) => s.line(s.node(P(p[k])), s.node(P(b)), { color: 'line' }));
      for (const f of o.faces) s.face(f.map(P), { color: 0, line: 'line' });
      o.horns.forEach(string); if (!o.front) string(TAIL[o.tail]);
      const edge = rimOf(o.faces), folds = sketch(o.folds.map((p) => ({ p, wide: 1.1, tone: 0 }))), key = who * 9.3;
      const draw = (pal) => {
        const [dark, mid, pale] = byLight(pal), ink = truly(pal, dark) ? [44, 30, 28] : chosen(pal, dark) ? dark : shade(dark, 0.55), white = truly(pal, pale) ? [246, 234, 208] : pale;
        const coat = own(pal, [[206, 142, 70], [240, 224, 190], [112, 72, 56], [222, 172, 96], [172, 92, 44]][who], [mid, pale, mix(dark, mid, 0.35), mix(mid, pale, 0.5), mix(mid, dark, 0.4)][who]), red = own(pal, [204, 48, 34], mix(mid, [220, 40, 40], 0.55));
        return (p) => {
          const x = off(p.lon, lon) * Math.cos(p.lat * RAD), y = p.lat;
          const w = n(x / 9 + key, y / 8, key, 2), e = Math.min(...edge.map(([a, b]) => toSeg(x, y, a, b)));
          let c = mix(shade(coat, Math.min(1.1, 0.78 + 0.022 * (y + 8))), white, Math.max(0, Math.min(0.55, (-y) / 22 + 0.25 * w)) * (y > -10 ? 1 : 0.5));
          if (who === 1 && w > 0.06 && y > -14) c = shade(ink, 1.5); // 花牛
          if (o.far.some((f) => inside(f, x, y))) c = shade(c, 0.62); if (y < -25.4) c = ink;
          c = folds(x, y, c, [mix(c, ink, 0.6)]);
          if (o.front) { c = FACE(x, y, shade(c, y > 16 ? 1 : 0.78), [mix(coat, white, 0.22), ink, white, mix(coat, white, 0.6)]); const ex = Math.hypot(Math.abs(x) - 4.6, y - 13.4); return ex < 1.5 ? ink : ex < 2.6 && y < 13.4 ? white : e < 0.9 ? ink : c; }
          const eye = Math.hypot(x - o.eye[0], y - o.eye[1]), nose = Math.hypot(x - o.nose[0], y - o.nose[1]);
          if (nose < 3.6) c = mix(white, coat, 0.15); if (nose < 1.1) c = ink;
          if (o.halter) { const a = toSeg(x, y, [30, 4.6], [35.6, 9]), b = toSeg(x, y, [30, 4.6], [29.5, 14.6]), d = Math.hypot(x - 33.4, y - 5.6); if (Math.min(a, b) < 0.9) c = red; if (d < 1.4) c = glow([250, 206, 96]); if (Math.hypot(x - 26, y - 8) < 2) c = red; }
          if (eye < 0.95) return ink; if (eye < 2) return white;
          return Math.hypot((x - o.ear[0]) / 1.7, y - o.ear[1]) < 1 ? ink : e < (y < -11 ? 0.5 : 0.95) ? ink : c;
        };
      };
      draws.push([lon, draw]);
    });
    const hide = (pal) => mix(byLight(pal)[2], byLight(pal)[1], 0.3), more = { along: true, dim: 0.9, proto: { shell: 3 } };
    const oxen = herd.map(({ s, draws }, j) => skin(plain(s, lat), (pal) => { const all = draws.map(([lon, f]) => [lon, f(pal)]); return (p) => all.reduce((a, b) => (Math.abs(off(p.lon, b[0])) < Math.abs(off(p.lon, a[0])) ? b : a))[1](p); }, hide, { ratio: 1 - j * 0.08, ...more }));
    // 画纸：上下是绫子裱的边，纸上一块块是补过的洞（修的时候补了五百多个）
    const paper = M.bricks({ n: 12, lats: [-60, -30, 0, 30, 60], shift: 0, wide: 1, tall: 1 }), slip = r.num(-6, 6), snap = (o) => Math.round(o / 1.5) * 1.5, holes = range(70, () => [r.num(0, 360), r.num(-48, 48), r.num(1.6, 4.4), r.num(0, 9), r.pick([0.9, 0.94, 1.05])]);
    const bushes = [36, 252].map((o, k) => ({ to: (p) => [off(p.lon, FRONT + o + slip) * Math.cos(p.lat * RAD), p.lat + (k ? 31 : 36)], k: k ? 1 : 1.3 })), notes = [[108, 7, 5], [316, 5, 4]].map(([o, w, h]) => ({ o: snap(FRONT + o + slip), w, h, top: 28.5, words: range(w * h, () => r.odds(0.93) && r.pick(WORDS)) }));
    const seals = [[82, 27, 4.6], [70, 14, 3], [146, 24, 3], [146, 14, 3], [180, 33, 5.4], [187, 15, 3], [214, 24, 3], [228, 36, 3], [282, 30, 4.6], [292, 14, 3], [340, 24, 3], [8, 36, 5.4], [30, 26, 3], [44, 36, 3], [120, 37, 3]].map(([o, y, k]) => [FRONT + o + slip + r.num(-3, 3), y + r.num(-2, 2), k]);
    const sheet = (pal) => {
      const [dark, mid, pale] = byLight(pal), ink = truly(pal, dark) ? [44, 30, 28] : chosen(pal, dark) ? dark : shade(dark, 0.55), red = own(pal, [204, 48, 34], mix(mid, [220, 40, 40], 0.55)), leaf = own(pal, [112, 72, 56], mix(dark, mid, 0.35)), silk = mix(mid, dark, 0.45), faint = mix(ink, pale, 0.4);
      return (p) => {
        const y = p.lat, up = Math.abs(y); if (up > 49.5) return up < 51 ? mix(pale, mid, 0.25) : (Math.floor(p.col / 2) + p.row) % 4 ? silk : shade(silk, 1.25);
        let c = shade(pale, 0.97 + 0.07 * n(p.x * 6, p.y * 14, p.z * 6, 3)); for (const [o, b, k, key, tone] of holes) { const x = off(p.lon, o) * Math.cos(b * RAD); if (Math.abs(x) < 6 && Math.hypot(x, y - b) < k * (1 + 0.5 * n(x / 3, y / 3, key))) c = shade(c, tone); }
        for (const b of bushes) { const [x, v] = b.to(p); if (Math.abs(x) < 24) c = BUSH(x / b.k, v / b.k, c, [ink, leaf]); }
        for (const q of notes) { const i = Math.floor(off(p.lon, q.o) / 1.5), j = Math.floor((q.top - y) / 1.5), a = Math.floor(i / 4), b = Math.floor(j / 4); if (a >= 0 && b >= 0 && a < q.w && b < q.h && q.words[a * q.h + b]?.[(j % 4) * 4 + (i % 4)] === '#') c = faint; }
        for (const [o, b, k] of seals) { const u = off(p.lon, o) * Math.cos(b * RAD), v = y - b, d = Math.max(Math.abs(u), Math.abs(v)); if (d < k) c = d > k - 1.3 || (Math.floor((v + 40) / 1.5) + (Math.abs(u) > k * 0.4 ? 1 : 0)) % 2 ? red : mix(red, pale, 0.75); }
        return c;
      };
    }, back = skin(plain(paper, lat), sheet, hide, { ratio: 0.76, ...more });
    return [...oxen, back].every((l) => l.sheet) && [...oxen, back];
  } },
  { id: 'scfuchun', name: '富春山居', lat: 30, bare: true, tight: 1.3, hues: [{ line: [96, 74, 52], tones: [[46, 42, 40], [150, 128, 96], [232, 214, 176]] }, { line: [86, 70, 56], tones: [[38, 38, 42], [138, 124, 104], [224, 212, 190]] }], make(r, lat) {
    // 一张长卷烧成两段，两段各在一层，各转各的。隔一阵子短的那段转回缺口上，山接着山，画又是一整张
    const n = noise(r), half = 28.5, long = r.num(286, 296), short = r.num(44, 50), a0 = FRONT - 8, jag = range(2, () => range(9, () => r.num(-3.4, 3.4))), slip = r.pick([-1, 1]) * r.num(9, 13);
    const rag = (k) => (side, y) => jag[k][Math.round((y / half) * 4 + 4)];
    const A = scroll(a0, a0 + long, half, { edge: (side, y) => (side ? 0 : rag(0)(0, y)), holes: [[2, 8], [4, 6.6], [6, 5.6]].slice(0, r.int(2, 3)) }), B = scroll(a0 - 7 - short, a0 - 7, half, { step: 23, edge: (side, y) => (side ? rag(1)(1, y) : 0) });
    // 山：远的一层淡墨，中间几座圆头的大山，披麻的长线从山顶一路往下散开；近处的坡岸上几棵松树，水面上什么也不画，漂两条小船
    const row = (many, lo, hi, w0, w1, deep) => range(many, (i) => ({ o: ((i + r.num(0.15, 0.85)) * 360) / many, h: r.num(lo, hi), w: r.num(w0, w1), deep, key: r.num(0, 99) }));
    const HILLS = [...row(7, 16, 23, 4.6, 6, 0.4), ...row(7, 6, 19, 5, 6.4, 0.9), ...row(6, -10, -2, 6, 8, 1)].map((m, i) => ({ ...m, foot: i < 7 ? -4 : i < 14 ? -14 : -21, ...(i === 7 && { o: FRONT + 12 + r.num(-2, 4), h: r.num(17, 20), w: r.num(6, 7) }), ...(i === 13 && { o: FRONT - 34 + r.num(-3, 3), h: r.num(12, 16) }) })), pines = HILLS.slice(14).flatMap((m) => range(3, (k) => ({ o: m.o + (k - 1) * r.num(4, 7), y: m.h - 1.5 - Math.abs(k - 1) * 2, tall: r.num(6, 10) }))), boats = range(5, (i) => [i * 72 + r.num(0, 50), r.num(-23, -20)]);
    const land = (pal) => {
      const [ink, wash, paper] = dye(pal, [[46, 42, 40], [150, 128, 96], [232, 214, 176]]);
      return (o, y, p) => {
        let c = shade(paper, 1 + 0.06 * n(p.x * 5, p.y * 5, p.z * 5, 3));
        const base = c;
        for (const m of HILLS) {
          const x = off(o, m.o) * Math.cos(y * RAD) + 1.2 * n(y * 0.14, m.key, 1), d = m.h - y - (x / m.w) ** 2 * (0.85 + 0.3 * n(x * 0.12, m.key, 4)); if (d < 0) continue;
          const fan = x / Math.sqrt(d + 1.2), low = Math.max(0, Math.min(1, (y - m.foot) / 9)), hair = Math.abs(mod(fan * 0.8 + 0.3 * n(fan * 2, d * 0.2, m.key), 1) - 0.5);
          if (low <= 0) continue;
          let t = mix(base, wash, m.deep * (0.8 - Math.min(0.45, d / 34)));
          if (d < 1.9) t = mix(t, ink, m.deep * 0.95); else if (m.deep > 0.5 && hair < 0.17 && d > 3 && d < 30) t = mix(t, ink, m.deep * 0.72);
          c = mix(c, t, low);
        }
        for (const t of pines) { const x = off(o, t.o) * Math.cos(y * RAD), up = y - t.y; if (up < 0 || up > t.tall) continue; if (Math.abs(x) < 0.7 || (up > t.tall * 0.35 && Math.abs(x) < 3.2 * (1.15 - up / t.tall) && mod(Math.floor(up / 1.5), 2) === 0)) c = ink; }
        for (const [a, b] of boats) { const x = off(o, a), v = y - b; if ((v > -0.2 && v < 1.4 && Math.abs(x) < 4.4 - v) || (v >= 1.4 && v < 2.9 && Math.abs(x + 0.6) < 1.6)) c = ink; }
        return c;
      };
    };
    const layer = (part, k, ends) => (pal) => {
      const [ink] = byLight(pal), at = land(pal), silk = own(pal, [104, 116, 116], shade(byLight(pal)[1], 0.6)), fire = own(pal, [255, 120, 30], mix(byLight(pal)[1], [255, 120, 30], 0.7));
      return (p) => {
        const y = p.lat, o = p.lon, row = Math.max(0, Math.min(7.999, (y / half) * 4 + 4)), i = Math.floor(row), J = jag[k], e0 = J[i] + (J[i + 1] - J[i]) * (row - i), rough = 0.8 * n(o * 0.6, y * 0.6, 3);
        const x = off(o, k ? a0 - 7 : a0) * (k ? -1 : 1) - e0 * (k ? -1 : 1), burnt = Math.min(x < -8 ? 99 : x * Math.cos(y * RAD), ...part.spots.map(([a, h]) => Math.hypot(off(o, a), y) - h)) + rough;
        if (burnt < 1.1) return glow(mix(fire, [255, 220, 120], 0.35)); if (burnt < 2.6) return shade(ink, 0.35);
        let c = Math.abs(y) > half - 3.4 ? silk : at(o, y, p);
        return burnt < 9 ? mix(c, [92, 48, 22], 0.85 * (1 - (burnt - 2.6) / 6.4)) : c;
      };
    };
    const back = (pal) => mix(byLight(pal)[2], byLight(pal)[1], 0.12), sheets = [A, B].map((q) => plain(q.sheet, lat));
    return sheets.every(Boolean) && [skin(sheets[0], layer(A, 0), back, { ratio: 0.93, along: true, dim: 0.9, proto: { shell: 3 } }), skin(sheets[1], layer(B, 1), back, { ratio: 1, along: true, dim: 0.9, proto: { shell: 3 }, rot: spin([0, 1, 0], -slip) })];
  } },
  { id: 'scbridge', name: '虹桥', lat: 45, bare: true, tight: 1.25, hues: [{ line: [96, 72, 52], tones: [[62, 46, 40], [150, 96, 60], [220, 194, 148]] }, { line: [90, 74, 58], tones: [[50, 48, 46], [128, 104, 74], [212, 200, 168]] }], make(r, lat) {
    // 汴河是一颗球，虹桥是罩在外面的一圈，斜着，正面看就是一道拱。球转得快、桥转得慢：船一直在桥下过，桥上的人一直走不完
    const n = noise(r), top = Math.min(lat, 75), river = globe(lat), s = new Sheet(), m = 24, step = 15, tents = range(m, (i) => (r.odds(0.42) ? r.int(1, 3) : 0));
    for (let i = 0; i < m; i++) {
      const P = (x, y) => at(y, (i + x) * step); s.face([P(0, -9), P(1, -9), P(1, 6.5), P(0, 6.5)], { color: 0, line: 'line', euler: [true, false, true, false] });
      if (tents[i]) s.face(tents[i] === 3 ? [P(0, 6.5), P(1, 6.5), P(0.5, 14.4)] : [P(0, 6.5), P(1, 6.5), P(0.78, 12.6), P(0.22, 12.6)], { color: 1, line: 'line', euler: [true, false, false, false] });
    }
    const people = []; for (let c = 0; c < 240;) { const kind = r.pick(['man', 'man', 'man', 'man', 'pole', 'horse', 'gap']); people.push({ c, kind, tall: r.int(4, 5), coat: r.int(0, 5) }); c += { man: 2, pole: 5, horse: 6, gap: 1 }[kind] + (r.odds(0.4) ? 1 : 0); }
    const boats = [[0, BOAT, -12, 1], [74, SKIFF, 4, -1], [118, BOAT, -4, -1], [184, BOAT, -13, 1], [232, SKIFF, -18, 1], [286, BOAT, -2, -1]].map(([o, d, y, f]) => ({ to: local(y + r.num(-3, 2), FRONT + o + r.num(-9, 9), 44), d, f })), far = range(13, (i) => ({ o: i * 27.7 + r.num(-5, 5), house: r.odds(0.6), y: r.num(20, 24) })).concat(range(9, (i) => ({ o: i * 40 + r.num(-9, 9), house: r.odds(0.3), y: r.num(41, 47) })), range(4, (i) => ({ o: i * 90 + r.num(-20, 20), house: false, y: r.num(60, 64) }))).sort((a, b) => b.y - a.y), near = range(11, (i) => ({ o: i * 32.7 + r.num(-6, 6), house: r.odds(0.35), y: r.num(-44, -39) }));
    const kit = (pal) => { const [ink, wood, silk] = dye(pal, [[62, 46, 40], [150, 96, 60], [220, 194, 148]]); return { ink, wood, silk, set: [ink, wood, mix(wood, silk, 0.62), own(pal, [96, 124, 84], mix(ink, silk, 0.45)), own(pal, [104, 108, 106], mix(ink, silk, 0.3)), own(pal, [186, 66, 44], mix(wood, [200, 60, 40], 0.5)), mix(silk, WHITE, 0.45)] }; };
    const water = (pal) => {
      const { ink, silk, set } = kit(pal);
      return (p) => {
        const y = p.lat, shoreA = 17 + 3 * n(Math.cos(p.lon * RAD) * 2, 1, Math.sin(p.lon * RAD) * 2, 2), shoreB = -36 + 3 * n(Math.cos(p.lon * RAD) * 2, 7, Math.sin(p.lon * RAD) * 2, 2), wash = n(p.x * 5, p.y * 5, p.z * 5, 3);
        let c = shade(silk, 1 + 0.06 * wash);
        if (y < shoreA && y > shoreB) { c = mix(c, set[3], 0.16); const k = n(p.x * 3, p.y * 3, p.z * 3, 2); if (mod(y + 1.1 * Math.sin(p.lon / 7) + 0.8 * Math.sin(p.lon / 17 + 2), 5) < 1.5 && Math.abs(k) > 0.09) c = mix(c, ink, 0.22); }
        else if (Math.abs(y - shoreA) < 1.4 || Math.abs(y - shoreB) < 1.4) c = mix(c, ink, 0.6); else c = mix(c, set[1], 0.1 + 0.12 * Math.max(0, wash));
        for (const f of far) { const x = off(p.lon, f.o) * Math.cos(y * RAD); if (Math.abs(x) < 17) c = (f.house ? HOUSE : WILLOW)(x, y - f.y, c, set); }
        for (const f of boats) { const q = f.to(p); if (q) c = f.d(q[0] * f.f, q[1], c, set); }
        for (const f of near) { const x = off(p.lon, f.o) * Math.cos(y * RAD); if (Math.abs(x) < 17) c = (f.house ? HOUSE : WILLOW)(x, y - f.y, c, set); }
        return c;
      };
    };
    const deck = (pal) => {
      const { ink, wood, silk, set } = kit(pal), skinny = mix(silk, [236, 190, 150], 0.6), coats = [set[6], own(pal, [92, 112, 128], mix(ink, silk, 0.35)), set[5], set[2], shade(ink, 1.2), own(pal, [120, 136, 112], mix(wood, silk, 0.4))];
      return (p) => {
        const c = p.col, y = Math.floor((p.lat + 9) / 1.5), i = Math.floor(mod(p.lon, 360) / step), x = mod(p.lon, step);
        if (p.lat > 6.5) { const k = tents[i] ?? 0, cloth = k === 1 ? set[2] : k === 2 ? set[6] : set[5]; return p.lat < 8 ? shade(cloth, 0.72) : mod(x, 5) < 1.6 ? shade(cloth, 0.84) : cloth; }
        // 桥身：一根根大木头搭着编起来，端头排成一排；上面一道红栏杆
        if (y < 6) return y === 5 ? shade(wood, 1.3) : y === 0 ? shade(ink, 0.8) : y === 1 || y === 4 ? (mod(c, 4) < 2 ? shade(wood, y === 1 ? 1.12 : 1) : ink) : mod(c + (y === 2 ? 0 : 5), 10) < 1 ? ink : shade(wood, y === 2 ? 0.86 : 1.02);
        const h = y - 6; let q = null; for (const f of people) if (c >= f.c && f.c + 6 > c) q = f; const dark = mix(ink, wood, 0.3), rail = h < 1 || (h < 2 && mod(c, 5) === 0) ? set[5] : null;
        if (rail) return rail; if (!q) return dark; const u = c - q.c, coat = coats[q.coat];
        if (q.kind === 'horse') return u < 5 && h > 0 && h < 3 ? (q.coat % 2 ? silk : shade(wood, 0.8)) : u === 5 && h === 3 ? shade(wood, 0.8) : u > 1 && u < 4 && h === 3 ? coat : dark;
        const at0 = q.kind === 'pole' ? 1 : 0, w = u - at0; if (w >= 0 && w < 2) return h < q.tall - 2 ? coat : h === q.tall - 2 ? (w ? skinny : coat) : h === q.tall - 1 && q.tall - 1 < 5 ? ink : dark;
        return q.kind === 'pole' ? (h === 2 ? shade(silk, 0.8) : h === 1 && (u === 0 || u === 4) ? set[2] : dark) : dark;
      };
    };
    const span = plain(s, lat), side = (FRONT + 90) * RAD, arch = chain(spin([Math.cos(side), 0, Math.sin(side)], r.num(29, 35)), spin([Math.cos(FRONT * RAD), 0, Math.sin(FRONT * RAD)], r.num(-7, 7)));
    return river && span && top && [skin(river, water, (pal) => mix(byLight(pal)[2], byLight(pal)[1], 0.25), { ratio: 0.82, proto: { shell: 3 } }), skin(span, deck, (pal) => mix(byLight(pal)[1], byLight(pal)[0], 0.4), { ratio: 1, rot: arch })];
  } },
  { id: 'scwater', name: '水图', lat: 45, bare: true, tight: 1.3, hues: [{ line: [80, 74, 62], tones: [[58, 58, 52], [106, 138, 120], [222, 202, 158]] }, { line: [70, 76, 78], tones: [[48, 56, 60], [92, 126, 138], [212, 204, 178]] }], make(r, lat) {
    // 马远把水画了十二张，张张不一样。这里挑五种，一层一种浪，套着转：里面的跑得快，后浪真的在推前浪；当中一轮红日，学第十张
    const n = noise(r), low = -Math.min(lat, 60), kinds = ['stack', ...r.pick([['net', 'curl', 'glint', 'long'], ['curl', 'net', 'long', 'glint'], ['net', 'long', 'curl', 'glint'], ['curl', 'glint', 'net', 'long']])], lean = spin([Math.cos((FRONT + 90) * RAD), 0, Math.sin((FRONT + 90) * RAD)], r.num(-3, 4));
    const seas = kinds.map((kind, i) => ({ kind, many: [9, 8, 8, 7, 7][i], base: -17 + i * 8.6 + r.num(-1, 1), tall: r.num(12, 15) - i * 0.6, turned: r.num(0, 40), ratio: 1 - i * 0.105, key: i * 7 }));
    const layers = seas.map(({ kind, many, base, tall, turned, ratio, key }, i) => {
      const s = new Sheet(), D = 360 / many, P = (u, y) => at(y, turned + u * D), floor = base - 11, top = (u) => base + tall * surf(mod(u, 1)), rows = floor - low > 24 ? [low, (low + floor) / 2, floor] : [low, floor];
      for (let k = 0; k < many; k++) {
        for (const [a, b] of [[0, 0.52], [0.52, 1]]) rows.slice(1).forEach((y, j) => s.face([P(k + a, rows[j]), P(k + b, rows[j]), P(k + b, y), P(k + a, y)], { color: 0, line: 'line', euler: [true, false, true, false] }));
        s.face([P(k, floor), P(k + 0.52, floor), P(k + 0.52, top(0.52)), P(k + 0.3, top(0.3)), P(k, base)], { color: 0, line: 'line', euler: [true, false, false, false, false] });
        s.face([P(k + 0.52, floor), P(k + 1, floor), P(k + 1, base), P(k + 0.76, top(0.76)), P(k + 0.68, top(0.68)), P(k + 0.52, top(0.52))], { color: 0, line: 'line', euler: [true, false, false, false, false, false] });
      }
      const draw = (pal) => {
        const [ink, green, silk] = dye(pal, [[58, 58, 52], [106, 138, 120], [222, 202, 158]]), foam = mix(silk, WHITE, 0.55), deep = mix(green, silk, 0.06 + 0.17 * i), line = mix(ink, deep, 0.38);
        return (p) => {
          const u = (p.lon - turned) / D, d = top(u) - p.lat, x = p.lon * Math.cos(p.lat * RAD), w = n(p.x * 4 + key, p.y * 4, p.z * 4, 2), body = mix(deep, silk, Math.max(0, Math.min(0.6, d / 60 + 0.25 * w)));
          if (d < 1.5) return ink; if (d < 3.9) return foam; if (kind !== 'stack') { if (d < 6) return body; if (d < 7.4) return line; if (d < 9.4) return body; }
          const at1 = mod(u, 1);
          if (kind === 'stack') { // 层波叠浪：一道压一道，每道浪头错开一点，底下留白
            let best = 99; for (let j = 1; j < 9; j++) { const e = base - j * 7.2 + (tall - j) * surf(mod(u + j * 0.43, 1)) - p.lat; if (e > 0 && e < best) best = e; }
            return best < 1.5 ? mix(ink, deep, 0.15) : best < 3.2 ? foam : best < 90 ? mix(green, body, Math.min(1, best / 9)) : body;
          }
          if (kind === 'curl') { // 黄河逆流：浪头里打着卷
            const cx = (at1 - 0.55) * D * Math.cos(p.lat * RAD), cy = p.lat - (base + tall * 0.42 - 8), q = Math.hypot(cx, cy), a = Math.atan2(cy, cx) / 6.283; if (q < 8) return mod(q / 4.4 - a, 1) < 0.38 ? line : body;
            return mod(d - 6, 6) < 1.5 ? line : body;
          }
          if (kind === 'net') { // 洞庭风细：一片细网
            const v = p.lat / 6, row = Math.floor(v), e = mod(x / 12 + (row % 2) * 0.5, 1) - 0.5; return Math.abs(mod(v, 1) - 0.2 - 2.2 * e * e) < 0.14 ? line : body;
          }
          if (kind === 'long') return mod(p.lat + 1.6 * Math.sin(x / 5) + 2 * w, 5.6) < 1.5 && Math.abs(w) > 0.06 ? line : body; // 长江万顷：一道道长线
          const v = mod(p.lat, 6) - 3, e = mod(x + Math.floor(p.lat / 6) * 6.7, 13) - 6.5; return v > -0.2 && v < 1.4 && Math.abs(e) < 3.4 ? foam : v > -1.7 && v < 0 && Math.abs(e) < 5 ? line : body; // 湖光潋滟：一粒粒反光
        };
      };
      return skin(plain(s, lat), draw, (pal) => mix(byLight(pal)[1], byLight(pal)[2], 0.55), { ratio, rot: lean });
    });
    const sun = globe(Math.min(lat, 75)); if (!sun || !layers.every((l) => l.sheet)) return null;
    return [...layers, { ...skin(sun, (pal) => { const red = own(pal, [206, 64, 44], byLight(pal)[2]); return (p) => glow(shade(red, 1 + 0.08 * n(p.x * 3, p.y * 3, p.z * 3))); }, (pal) => own(pal, [206, 64, 44], byLight(pal)[2]), { ratio: 0.36 }) }];
  } },
  { id: 'sccup', name: '鸡缸杯', lat: 75, bare: true, tight: 1.2, hues: [{ line: [120, 144, 190], tones: [[40, 78, 164], [208, 62, 38], [250, 244, 228]] }], make(r, lat) {
    // 真的是一只杯子：高和口径照原物的比例，端端正正立着。转一圈是一家子鸡，隔着石头和花
    // 杯口往上，画里的牡丹、叶子、太湖石真的长了出来，满满一杯：外圈五朵大的，里圈一圈叶子和石头，再上去五朵黄的，顶上一朵
    const EDGE = { leaf: LEAF, sprig: SPRIG, stone: STONE }, grow = (sheet, list) => list.map(([kind, y, o, k = 1, lean = 0]) => { const lon = FRONT + turn + o, c = Math.cos(lean * RAD), s = Math.sin(lean * RAD); for (const f of EDGE[kind] ? [EDGE[kind]] : BLOOM(k, kind === 'red' ? 8 : 6, y === 90)) sheet.face(f.map(([a, b]) => [a * c + b * s, b * c - a * s]).map(spot(y, lon)), { color: 0, line: 'line' }); const to = local(y, lon, EDGE[kind] ? 27 : k + 3); return { kind, k, to: (p) => { const q = to(p); return q && [q[0] * c - q[1] * s, q[0] * s + q[1] * c]; } }; });
    const cup = M.bricks({ n: 12, lats: [-52, -22, 8], shift: 0, wide: 1, tall: 1 }), ring = M.bricks({ n: 12, lats: [-67.2, -59.5], shift: 0, wide: 1, tall: 1 }), base = -39.5, turn = r.num(-10, 10), n = noise(r);
    ring.ring(range(12, (i) => ring.node(at(-67.2, (i - 0.5) * 30))), { color: 0, line: 'line', euler: true });
    const front = grow(cup, range(5, (k) => [['red', 33, k * 72 + 30, 15, 22.5], ['sprig', 22.5, k * 72 + 54, 1, 6], ['sprig', 22.5, k * 72 + 78, 1, -6]]).flat()), behind = grow(ring, [...range(5, (k) => [k % 2 ? 'stone' : 'leaf', 20, k * 72 + 66]), ...range(5, (k) => ['leaf', 18, k * 72 + 30]), ...range(5, (k) => ['gold', 56, k * 72 + 66, 11.5]), ['red', 90, 0, 18]]), wall = plain(cup, lat), foot = plain(ring, lat);
    const LAY = [[ROOSTER, 0, 0, 0.94, 1], [HEN, 46, 0, 0.94, r.pick([1, -1])], [ROCK, 108, 0, 0.98, 1], [ROOSTER, 176, 0, 0.94, -1], [HEN, 222, 0, 0.92, -1], [GRASS, 266, 0, 1.05, 1], [ROCK, 308, 0, 0.9, -1]], chicks = [[24, 1], [74, -1], [140, 1], [200, 0], [246, 1], [286, -1], [333, 1]].map(([o, k]) => ({ o: o + r.num(-4, 4), y: r.num(0, 3), flip: r.pick([1, -1]), tone: r.int(0, 2), k }));
    const inks = (pal) => { const [blue, red, white] = byLight(pal), deep = own(pal, [36, 66, 150], shade(blue, 0.8)); return [deep, red, own(pal, [240, 190, 74], mix(red, white, 0.5)), own(pal, [84, 154, 92], mix(blue, white, 0.35)), mix(blue, deep, 0.3), white]; };
    // 也是斗彩：先用青花勾边，再往里填
    const garden = (list, [deep, red, yellow, green, blue, white], p) => {
      for (const f of list) {
        const q = f.to(p); if (!q) continue; const [x, y] = q, d = Math.hypot(x, y);
        if (f.kind === 'leaf' || f.kind === 'sprig') { const big = f.kind === 'leaf', u = Math.abs(x), w = big ? 10 * Math.max(0, 1 - Math.abs((y - 1) / 18) ** 2.2) : 5.4 * Math.max(0, 1 - Math.abs(y / 11) ** 2); if (u > w + 5) continue; return big ? (u < 0.8 ? deep : mod(y - u * 0.7, 6) < 1.4 ? mix(green, white, 0.45) : green) : mix(green, white, x > 0 ? 0.4 : 0.15); }
        if (f.kind === 'stone') { const u = x, v = y; return [[-2, 10, 3, 4], [4, 0, 3.2, 3.6], [-5, -5, 2.6, 4.4], [5, -12, 3, 2.4]].some(([a, b, c, e]) => Math.hypot((u - a) / c, (v - b) / e) < 1) ? white : mod(u * 0.8 + v * 0.5, 7) < 1.5 ? deep : blue; }
        if (d < f.k + 2) return d < 2 ? (f.kind === 'red' ? green : red) : d < (f.kind === 'red' ? 5.6 : 4) ? (f.kind === 'red' ? yellow : mix(yellow, red, 0.5)) : ramp(f.kind === 'red' ? [mix(red, white, 0.75), mix(red, white, 0.35), red, red] : [mix(yellow, white, 0.8), yellow, yellow], (d - 5) / (f.k - 5));
      }
      return green;
    };
    const draw = (pal) => {
      const ink = inks(pal), [deep, red, yellow, , , white] = ink;
      return (p) => {
        if (p.lat > 11) return garden(front, ink, p);
        const y = p.lat - base, X = (o) => off(p.lon, FRONT + turn + o) * Math.cos(p.lat * RAD); let c = shade(white, 1 + 0.02 * n(p.x * 6, p.y * 6, p.z * 6, 2));
        if (p.lat > 5) return p.lat > 6.5 ? c : deep; if (y < -1) return y > -2.6 ? deep : c;
        for (const [draw1, o, , k, flip] of LAY) { const x = X(o); if (Math.abs(x) < 36) c = draw1((x * flip) / k, y / k, c, ink); }
        for (const q of chicks) { const x = X(q.o); if (Math.abs(x) < 12) c = CHICK(x * q.flip, y - q.y, c, [...ink, [yellow, deep, mix(red, yellow, 0.5)][q.tone]]); }
        return c;
      };
    };
    const plainWare = (pal) => (p) => (p.lat > -30 ? garden(behind, inks(pal), p) : Math.abs(p.lat + 62) < 1 || Math.abs(p.lat + 78) < 0.8 ? byLight(pal)[0] : byLight(pal)[2]), tilt = spin([Math.cos((FRONT + 90) * RAD), 0, Math.sin((FRONT + 90) * RAD)], r.num(-1, 2)), back = (pal) => shade(byLight(pal)[2], 0.94);
    const outlined = (l) => ({ ...l, colors: (pal) => { const f = l.colors(pal), deep = [...inks(pal)[0].map(Math.round), 255]; return (tone, v, ...a) => (tone === 'line' && v[1] > 0.15 ? deep : f(tone, v, ...a)); } }); // 花叶的边都是青花
    return wall && foot && [outlined(skin(foot, plainWare, back, { ratio: 0.92, rot: tilt })), outlined(skin(wall, draw, back, { ratio: 1, rot: tilt, proto: { shell: 3 } }))];
  } },
  { id: 'scjun', name: '官钧', lat: 75, bare: true, tight: 1.35, hues: [{ line: [120, 100, 120], tones: [[92, 34, 78], [184, 78, 124], [152, 190, 226]] }, { line: [130, 96, 100], tones: [[112, 28, 50], [204, 82, 88], [176, 200, 226]] }, { line: [96, 104, 130], tones: [[60, 58, 118], [96, 134, 198], [190, 214, 230]] }], make(r, lat) {
    // 官钧的花盆底上刻着数，从一到十，多半是大小号。这里按号套成一摞：最外面是一号，越往里号越大、盆越小，紫红慢慢褪成天蓝
    const many = r.int(5, 7), lobes = r.pick([6, 8, 8]), step = r.num(0.086, 0.1), dip = r.num(6, 9), up = r.num(7, 9), n = noise(r), rot = spin([Math.cos((FRONT + 90) * RAD), 0, Math.sin((FRONT + 90) * RAD)], r.num(-6, 2));
    const pots = range(many, (i) => ({ rim: r.num(1, 5) + i * up, turned: r.num(0, 360 / lobes) }));
    const layers = pots.map(({ rim, turned }, i) => {
      const s = plain(mallow(lobes, Math.min(rim, 52), dip), lat), base = local(-90, 0, 24), D = 360 / lobes;
      const draw = (pal) => {
        const [plum, rose, sky] = byLight(pal), thin = own(pal, [176, 150, 112], mix(sky, rose, 0.4)), milk = mix(sky, WHITE, 0.35), t = i / (many - 1), sole = own(pal, [92, 64, 44], shade(plum, 0.7));
        return (p) => {
          if (p.lat < -70) { const q = base(p), strokes = TEN[Math.min(i, 6)]; return q && strokes.some((l) => l.slice(1).some((b, k) => toSeg(q[0], q[1], l[k], b) < (i ? 1.6 : 2.9))) ? milk : sole; }
          const u = mod(p.lon / D, 1), edge = Math.min(rim, 52) - dip * Math.abs(Math.cos(Math.PI * u)) ** 2.2 - p.lat, o = p.lon * RAD, flow = n(Math.cos(o) * 7 + i, p.lat / 34, Math.sin(o) * 7, 2), fine = n(Math.cos(o) * 24, p.lat / 16 + i * 3, Math.sin(o) * 24, 2), cloud = n(p.x * 2.4 + i, p.y * 2.4, p.z * 2.4, 2);
          if (edge < 1.1) return thin; if (edge < 2.6) return mix(thin, milk, 0.6);
          // 紫红往天蓝里化：越靠里那只越蓝；每瓣的棱上釉薄，颜色也浅
          const red = Math.max(0, Math.min(1, 0.62 - 0.72 * t + 0.62 * flow + 0.5 * cloud + edge / 90)), rib = Math.abs(Math.cos(Math.PI * u)) > 0.985 ? 0.4 : 0;
          let c = ramp([milk, sky, mix(sky, rose, 0.5), rose, mix(rose, plum, 0.6), plum], red + 0.22 * fine + 0.06);
          return mix(c, thin, rib);
        };
      };
      return skin(s, draw, (pal) => mix(byLight(pal)[2], WHITE, 0.1), { ratio: 1 - i * step, rot: chain(rot, spin([0, 1, 0], turned)), dim: 0.8, proto: { shell: 5 } });
    });
    return layers.every((l) => l.sheet) && layers;
  } },
  { id: 'scvase', name: '瓷母', lat: 75, bare: true, tight: 1.12, hues: [{ line: [226, 184, 90], tones: [[24, 44, 128], [206, 62, 54], [236, 240, 232]] }], make(r, lat) {
    // 一只瓶子从口到脚一圈一种釉，十几种全烧在一起。这里一圈一层，各转各的
    const n = noise(r), first = r.int(0, 5), many = 12, neck = r.pick([['ge', 'turquoise', 'celadon'], ['turquoise', 'ge', 'celadon'], ['celadon', 'turquoise', 'ge'], ['ge', 'celadon', 'turquoise']]), RINGS = [[1, 64, 71.5, 'purple'], [0.95, 67.5, 73.5, neck[0]], [0.9, 66, 73, 'white'], [0.85, 61, 70, neck[1]], [0.8, 53, 64, neck[2]], [0.75, 40, 55, 'flambe'], [0.85, 27, 43, 'doucai'], [0.8, -29, 27, 'main'], [0.85, -44, -30, 'petal'], [0.75, -57, -42, 'fret'], [0.8, -64, -54, 'rust'], [0.85, -66, -59, 'ru'], [0.9, -65, -58.5, 'brown']];
    const lean = spin([Math.cos((FRONT + 90) * RAD), 0, Math.sin((FRONT + 90) * RAD)], r.num(-3, -1)), sizes = [...new Set(RINGS.map((q) => q[0]))].sort((a, b) => a - b);
    const layers = sizes.map((ratio) => {
      const s = new Sheet(), mine = RINGS.filter((q) => q[0] === ratio);
      for (const [, lo, hi] of mine) { const k = Math.max(1, Math.ceil((hi - lo) / 28)), m = 12; range(k, (j) => range(m, (i) => s.face([at(lo + ((hi - lo) * j) / k, (i * 360) / m), at(lo + ((hi - lo) * j) / k, ((i + 1) * 360) / m), at(lo + ((hi - lo) * (j + 1)) / k, ((i + 1) * 360) / m), at(lo + ((hi - lo) * (j + 1)) / k, (i * 360) / m)], { color: 0, line: 'line', euler: [true, false, true, false] }))); }
      const draw = (pal) => {
        const [blue, red, white] = byLight(pal), T = (a, b) => own(pal, a, b), gold = T([236, 190, 88], mix(red, white, 0.55)), green = T([70, 150, 104], mix(blue, white, 0.35)), ink = [shade(blue, 0.4), red, green, gold, white, T([70, 120, 196], mix(blue, white, 0.45))];
        const GLAZE = { turquoise: T([92, 190, 178], mix(blue, white, 0.6)), ge: T([204, 200, 180], shade(white, 0.86)), celadon: T([164, 196, 176], mix(blue, white, 0.72)), ru: T([150, 188, 196], mix(blue, white, 0.55)), rust: T([196, 72, 48], red), brown: T([112, 66, 40], mix(red, blue, 0.6)), purple: T([150, 78, 142], mix(red, blue, 0.35)) };
        return (p) => {
          const [, lo, hi, kind] = mine.find(([, a, b]) => p.lat >= a && p.lat < b) ?? mine.reduce((u, q) => (Math.min(Math.abs(p.lat - q[1]), Math.abs(p.lat - q[2])) < Math.min(Math.abs(p.lat - u[1]), Math.abs(p.lat - u[2])) ? q : u)), y = p.lat - lo, tall = hi - lo, edge = Math.min(y, hi - p.lat), wave = (m, t = 0) => (mod((p.lon * m) / 360 + t, 1) - 0.5) * (360 / m) * Math.cos(p.lat * RAD);
          if (edge < (tall < 8 ? 0.8 : 1.5) && kind !== 'main') return glow(gold);
          if (kind === 'main') {
            if (edge < 1.5) return glow(gold);
            const D = 360 / many, i = Math.floor(mod(p.lon - FRONT + D / 2, 360) / D), x = off(p.lon, FRONT + i * D) * (0.35 + 0.65 * Math.cos(p.lat * RAD)) / 0.94, v = p.lat, w = 11.4, h = 20.5, a = Math.abs(x) - w, b = Math.abs(v) - h, cut = Math.hypot(Math.max(0, a + 4), Math.max(0, b + 4)) - 4, d = Math.max(cut, Math.min(0, Math.max(a, b)));
            if (d > 1.5) return shade(blue, 0.95 + 0.1 * n(p.x * 6, p.y * 6, p.z * 6)); if (d > 0) return glow(gold);
            if (i % 2) { const e = Math.hypot(x, v), k = mod(Math.floor((x + 60) / 1.5) + Math.floor((v + 60) / 1.5), 4), m = mod(Math.floor((x + 60) / 1.5) - Math.floor((v + 60) / 1.5), 4), base = [red, green, GLAZE.purple][(i >> 1) % 3]; if (e < 7.4) return e > 6 ? glow(gold) : e < 2.2 ? red : e < 4.2 ? white : ink[5]; return !k || !m ? mix(base, white, 0.55) : base; }
            return VIEWS[(first + (i >> 1)) % 6](x * 1.12, v * 1.24, mix(white, GLAZE.celadon, 0.25 + 0.2 * Math.max(0, -v / 21)), ink);
          }
          if (kind === 'doucai') { const x = wave(12), q = Math.hypot(x, y - tall / 2) * (1 + 0.14 * Math.sin(6 * Math.atan2(y - tall / 2, x))); return q < 1.8 ? glow(gold) : q < 5 ? red : Math.abs(y - tall / 2 - 5 * Math.sin(((p.lon * 12) / 360) * Math.PI)) < 1.2 ? green : Math.hypot(wave(12, 0.5), y - tall / 2) < 2.6 ? ink[5] : white; }
          if (kind === 'petal') { const x = Math.abs(wave(20)), t = y / tall, half = 4.6 * Math.sqrt(Math.max(0, t < 0.2 ? 1 : 1 - ((t - 0.2) / 0.8) ** 2)); return x < half - 1.6 ? mix(ink[5], white, 0.3) : x < half ? blue : white; }
          if (kind === 'white') return Math.abs(wave(10)) < 1.7 || edge < 2.6 ? blue : white;
          if (kind === 'fret') return ['####.#', '#..#.#', '#.##.#', '#....#', '######'][Math.floor(y / 1.5) - 1]?.[p.col % 6] === '#' ? blue : white;
          if (kind === 'purple') return Math.hypot(wave(12), y - tall / 2) < 1.7 ? glow(gold) : GLAZE.purple;
          if (kind === 'flambe') { const f = n(Math.cos(p.lon * RAD) * 5, y / 9, Math.sin(p.lon * RAD) * 5, 2); return ramp([GLAZE.ru, mix(blue, white, 0.35), GLAZE.purple, red, shade(red, 0.6)], 0.5 + 0.7 * f); }
          return GLAZE[kind];
        };
      };
      return skin(plain(s, lat), draw, (pal) => own(pal, [92, 190, 178], mix(byLight(pal)[0], byLight(pal)[2], 0.6)), { ratio, rot: lean, dim: 0.8, proto: { shell: 5 } });
    });
    return layers.every((l) => l.sheet) && layers;
  } },
  { id: 'scdragon', name: '白龙追珠', lat: 75, tight: 1.12, hues: [{ line: [70, 100, 180], tones: [[20, 48, 142], [126, 160, 222], [246, 247, 242]] }, { line: [60, 80, 150], tones: [[20, 34, 104], [116, 140, 204], [240, 240, 234]] }], make(r, lat) {
    // 梅瓶上一条白龙绕着瓶子追一颗珠子。珠子单在外面一层，外层转得慢，龙一直在追，过一阵真的追上一回
    const n = noise(r), sheet = globe(lat), tall = r.num(16, 19), wave = r.num(62, 70), head = FRONT + r.num(2, 7), up = r.num(9, 14), gem = new Sheet(), ahead = r.num(20, 25);
    // 身子的中线，从尾巴到脖子：一拱一伏绕球大半圈
    const N = 220, spine = range(N, (i) => { const t = i / (N - 1), o = (1 - t) * 292, rise = Math.min(1, t * 6 + 0.25); return { o: head - 6 - o, y: up + 3 - (1 - Math.cos((o / wave) * 2 * Math.PI)) * tall * rise + 6 * Math.sin((o / 40) * Math.PI) * Math.max(0, 1 - o / 40), w: Math.min(1.3 + 24 * t, 6 - 1.2 * Math.max(0, t - 0.93) / 0.07) }; }).map((q) => ({ ...q, v: at(q.y, q.o) }));
    let long = 0; spine.forEach((q, i) => { const a = spine[Math.max(0, i - 1)], b = spine[Math.min(N - 1, i + 1)]; long += i ? Math.acos(Math.min(1, dot(q.v, a.v))) / RAD : 0; q.s = long; q.side = unit(cross(b.v, a.v)); });
    const feet = [[0.935, 1], [0.82, 0], [0.5, 1], [0.43, 0]].map(([t, down]) => { const q = spine[Math.round(t * (N - 1))]; return { to: local(q.y, q.o, 34), draw: LEG[down] }; }), face = local(up, head, 40);
    // 珠子：一颗八边的，后面拖三缕火
    const hub = at(up + 4, head + ahead + 14), G = (x, y) => { const c = Math.cos((up + 4) * RAD); return at(up + 4 + y, head + ahead + 14 + x / c); };
    gem.face(range(8, (i) => G(6 * Math.cos((i * 45 + 22.5) * RAD), 6 * Math.sin((i * 45 + 22.5) * RAD))), { color: 0, line: 'line' });
    for (const [a, b, c] of [[[-1, 10], [5, 9.4], [-2, 19]], [[9.4, 6], [10.6, 0.8], [18, 8]], [[-9.6, 4], [-6.4, 8.6], [-15, 14]]]) gem.face([G(...a), G(...b), G(...c)], { color: 0, line: 'line' });
    const draw = (pal) => {
      const [blue, pale, white] = byLight(pal), ink = [white, blue, pale];
      return (p) => {
        const glaze = n(p.x * 7, p.y * 7, p.z * 7, 3), bg = mix(shade(blue, 0.92 + 0.16 * glaze), pale, 0.1 * Math.max(0, p.y)); let c = bg;
        for (const f of feet) { const q = f.to(p); if (q) c = f.draw(q[0], q[1], c, ink); }
        let best = -2, k = 0; for (let i = 0; i < N; i += 1) { const v = spine[i].v, d = v[0] * p.x + v[1] * p.y + v[2] * p.z; if (d > best) { best = d; k = i; } }
        const q = spine[k], d = Math.acos(Math.min(1, best)) / RAD, side = q.side[0] * p.x + q.side[1] * p.y + q.side[2] * p.z > 0 ? 1 : -1, v = d / q.w;
        if (v < 1) { // 肚皮一道一道的横纹，背上是鳞
          if (side < 0 && v > 0.5) c = mod(q.s, 3.2) < 1.2 ? pale : white;
          else { const row = Math.floor((d * side + 9) / 3), u = mod(q.s / 4.5 + (row % 2) / 2, 1); c = q.w > 3 && u < 0.34 ? mix(white, pale, 0.7) : white; }
          c = mix(bg, c, cover(d - q.w + 0.3));
        } else if (side > 0 && d < q.w + 3.2 * (1 - Math.abs(mod(q.s, 5) - 2.5) / 2.5) && q.w > 2.4) c = white; // 背鳍
        const f = face(p); return f ? DRAGON(f[0] / 0.92, f[1] / 0.92, c, ink) : c;
      };
    };
    const pearl = (pal) => (p) => { const e = Math.acos(Math.min(1, dot(hub, [p.x, p.y, p.z]))) / RAD; return e < 2.2 ? glow(WHITE) : e < 3.6 ? glow(mix(byLight(pal)[1], WHITE, 0.4)) : glow(mix(byLight(pal)[2], WHITE, 0.4)); }, ball = plain(gem, lat);
    return sheet && ball && [easel(sheet, draw, { along: true, dim: 0.9, ratio: 0.93, proto: { shell: 3 } }), skin(ball, pearl, (pal) => byLight(pal)[2], { ratio: 1 })];
  } },
  { id: 'scyohen', name: '曜变天目', lat: 75, hues: [{ line: [30, 40, 80], tones: [[10, 12, 26], [34, 84, 214], [150, 214, 250]] }, { line: [24, 44, 70], tones: [[8, 14, 26], [26, 74, 168], [120, 206, 226]] }, { line: [40, 38, 66], tones: [[14, 12, 22], [88, 78, 172], [204, 192, 226]] }], make(r, lat) {
    // 一只黑釉茶碗翻成球：朝人的半边是碗里，背后的半边是碗外，碗口正好是球的边。格子还是竖着的，碗是涂上去的，单贴一层也正。斑一粒一粒，每粒外面一圈蓝光；全世界三只，一只一套颜色
    const n = noise(r), sheet = globe(lat), [lx, ly, lz, lw] = lift(at(r.num(-4, 4), FRONT + r.num(-4, 4))), many = r.int(30, 38), heart = r.num(0, 360);
    // 斑爱扎堆：先撒几堆，一堆两到五粒，大小不一；碗心一小圈特别密
    const spots = [at(80, heart), at(80, heart + 130), ...M.meshes.sunflower(many * 2).filter((v) => latOf(v) > 6 && latOf(v) < 76)].flatMap((v) => { const a = latOf(v) + r.num(-5, 5), o = lonOf(v) + r.num(-8, 8); const heap = r.pick([1, 2, 3, 4, 5]); return range(heap, () => { const y = Math.min(86, a + r.num(-6.5, 6.5)); return { v: at(y, o + r.num(-7, 7) / Math.cos(y * RAD)), big: r.num(0.8, heap < 3 ? 3 : 2.1), key: r.num(0, 9), hue: r.num(0, 1) }; }); });
    const draw = (pal) => {
      const [night, blue, pale] = byLight(pal), black = mix(night, [4, 5, 12], chosen(pal, night) ? 0 : 0.35), core = own(pal, [178, 176, 156], mix(pale, [214, 206, 180], 0.4)), violet = own(pal, [120, 70, 210], mix(blue, night, 0.25)), rust = own(pal, [96, 58, 34], mix(blue, night, 0.5));
      return (cell) => {
        const v = turn([-lx, -ly, -lz, lw], [cell.x, cell.y, cell.z]), p = { x: v[0], y: v[1], z: v[2], lat: latOf(v), lon: lonOf(v) }; // 从碗心数起
        const d = 90 - p.lat, o = p.lon * RAD, hair = n(Math.cos(o) * 15, d / 30, Math.sin(o) * 15, 2), cloud = n(p.x * 3, p.y * 3, p.z * 3, 3);
        if (p.lat < -3) { // 碗外：黑釉往下淌，厚厚地停住，露出一圈胎
          const stop = -52 + 7 * n(Math.cos(o) * 2, 1, Math.sin(o) * 2, 2); return p.lat < stop ? shade(rust, 0.55 + 0.12 * cloud) : p.lat < stop + 3 ? shade(blue, 0.34) : mix(black, blue, Math.max(0, 0.16 * hair + (p.lat > -9 ? 0.05 : 0)));
        }
        if (p.lat < 1.5) return mix(rust, core, 0.35 + 0.3 * hair); // 口沿
        let near = 99, spot = null, halo = 0, tint = 0;
        for (const s of spots) { const k = s.v[0] * p.x + s.v[1] * p.y + s.v[2] * p.z; if (k < 0.955) continue; const e = Math.acos(Math.min(1, k)) / RAD - s.big * (1 + 0.16 * Math.sin(3 * o + s.key)), h = Math.exp(-Math.max(0, e) / 3.2); halo += h; tint += h * s.hue; if (e < near) { near = e; spot = s; } }
        if (near < 0) return near < -1.5 ? shade(core, 0.72) : core;
        if (near < 1.3) return glow(mix(pale, WHITE, 0.25));
        const wash = 0.04 + 0.3 * cloud + 0.75 * Math.max(0, hair - 0.05) + 0.36 * Math.max(0, 1 - d / 34), t = Math.min(1, halo * 0.75), c = mix(black, mix(blue, violet, Math.max(0, Math.min(1, tint / (halo + 0.2) * 1.3 - 0.25))), Math.max(0, Math.min(0.62, wash)));
        return t > 0.55 ? glow(mix(mix(blue, violet, tint / halo > 0.62 ? 0.35 : 0), mix(pale, blue, 0.25), (t - 0.55) * 1.5)) : mix(c, mix(blue, violet, tint / (halo + 0.01) > 0.6 ? 0.6 : 0), t * 1.3);
      };
    };
    return sheet && [easel(sheet, draw, { along: true, dim: 0.75, proto: { shell: 5 } })];
  } },
  { id: 'sclotus', name: '出水芙蓉', lat: 60, hues: [{ line: [120, 104, 70], tones: [[62, 96, 74], [236, 134, 152], [253, 236, 224]] }, { line: [110, 100, 72], tones: [[70, 100, 66], [226, 116, 128], [250, 232, 206]] }], make(r, lat) {
    // 宋人的团扇：一朵荷花占满整个圆。这里正面是花开到最大，转过去是还没开的花苞和已经结子的莲蓬
    const n = noise(r), sheet = globe(lat), size = r.num(0.96, 1.08), spin0 = r.num(-8, 8), face = local(r.num(3, 7), FRONT + r.num(-5, 5));
    const ring = (many, long, wide, base, turned, wobble = 0) => range(many, (i) => { const a = (i * 360) / many + turned + spin0, low = -Math.sin(a * RAD); return { a: a + r.num(-3, 3), base, long: long * (1 + 0.16 * low) * r.num(0.95, 1.05), wide: wide * r.num(0.94, 1.06), bend: r.num(-wobble, wobble), key: r.num(0, 99) }; }).sort((p, q) => Math.sin(q.a * RAD) - Math.sin(p.a * RAD));
    const petals = [...ring(8, 42, 13, 6, 0, 3), ...ring(8, 32, 11.5, 4, 22.5, 3), ...ring(6, 21, 9.6, 3, 8, 2)].map((q) => ({ ...q, long: q.long * size, wide: q.wide * size }));
    const LEAVES = [[32, 6, 24, 0], [40, 170, 22, 0], [-30, -34, 27, 1], [-36, 38, 29, 1], [2, -58, 23, 0], [8, 62, 24, 0], [-32, 108, 28, 1], [-20, 160, 25, 0], [-38, 205, 28, 1], [-26, 262, 26, 0], [22, 128, 17, 0], [20, 236, 18, 0]].map(([y, o, big, front]) => ({ to: local(y + r.num(-4, 4), FRONT + o + r.num(-5, 5), 46), big: big * r.num(0.94, 1.06), front, cut: r.num(0, 360), ribs: r.int(9, 12), key: r.num(0, 99) }));
    const bud = local(r.num(4, 12), FRONT + 150 + r.num(-10, 10), 34), pod = local(r.num(4, 12), FRONT + 218 + r.num(-10, 10), 34);
    const draw = (pal) => {
      const [green, pink, cream] = byLight(pal), silk = own(pal, [198, 168, 116], mix(cream, green, 0.42)), gold = own(pal, [240, 200, 88], mix(pink, cream, 0.6)), deep = shade(green, 0.62), leafy = mix(green, silk, 0.3);
      // 瓣根白、瓣尖粉，边上一道细细的深粉
      const blush = (q, [t, v, side, end]) => { const tip = Math.max(0, (t - 0.38) / 0.62); let c = mix(mix(cream, WHITE, pal.real ? 0.2 : 0), pink, Math.min(0.96, tip ** 1.35 + 0.08 * n(q.key, t * 3, v))); if (t < 0.3) c = mix(c, green, 0.3 - t); if (Math.abs(v) < 0.12 && t > 0.35 && t < 0.85) c = mix(c, pink, 0.4); return Math.min(side, end) < 1.05 ? mix(c, shade(pink, 0.74), 0.8) : c; };
      return (p) => {
        let c = shade(silk, 1 + 0.05 * n(p.x * 8, p.y * 8, p.z * 8, 3));
        for (const k of [0, 1]) for (const f of LEAVES) if (f.front === k) {
          const q = f.to(p); if (!q) continue; const d = Math.hypot(...q), a = Math.atan2(q[1], q[0]) / RAD, e = f.big * (1 + 0.07 * n(Math.cos(a * RAD) * 1.6, Math.sin(a * RAD) * 1.6, f.key, 2)); if (d > e || Math.abs(off(a, f.cut)) < 5 * (d / e)) continue;
          const rib = Math.abs(mod(((a - f.cut) * f.ribs) / 360, 1) - 0.5) * (360 / f.ribs) * d * RAD; c = d > e - 1.3 ? mix(leafy, cream, 0.35) : rib < 0.7 && d > 2 ? mix(leafy, cream, 0.3) : mix(k ? leafy : mix(leafy, silk, 0.35), deep, 0.75 * (1 - d / e) + 0.2 * n(q[0] / 5, q[1] / 5, f.key));
        }
        const B = bud(p); if (B) { const [x, y] = B; if (Math.abs(x + y * y * 0.004) < 0.9 && y < -12) c = deep; for (const q of [{ a: 104, bend: 2 }, { a: 76, bend: -2 }, { a: 90, bend: 0 }]) { const g = petal(x, y + 14, { ...q, base: 0, long: 31, wide: q.a === 90 ? 7.4 : 9 }); if (g) c = blush({ key: q.a }, [0.25 + g[0] * 0.75, ...g.slice(1)]); } }
        const D = pod(p); if (D) { const [x, y] = D; if (Math.abs(x) < 0.9 && y < -4) c = deep; if (y > -8 && y < 6 && Math.abs(x) < 4 + (y + 8) * 0.55) c = mix(leafy, gold, 0.35 + 0.02 * x); if (Math.hypot(x / 12, (y - 6) / 4.6) < 1) { c = mix(gold, green, 0.3); for (const [a, b] of [[-7, 6], [-2.4, 8], [2.6, 7.6], [7, 6], [0, 4.4], [-4.4, 4.2], [4.6, 4]]) if (Math.hypot(x - a, (y - b) * 1.2) < 1.4) c = deep; } }
        const [x, y0] = face(p), y = y0 * 1.06; if (Math.hypot(x, y) > 52) return c;
        for (const q of petals) { const g = petal(x, y, q); if (g) c = blush(q, g); }
        // 花心：莲蓬头，外面一圈金黄的蕊
        const d = Math.hypot(x, (y + 0.6) * 1.12), a = Math.atan2(y, x); if (d < 9.6 + 1.6 * Math.sin(a * 13)) c = mod(a * 11 + d, 2.2) < 1.2 || d > 8 ? glow(gold) : shade(gold, 0.7); if (d < 5.2) c = d > 4 ? mix(green, gold, 0.4) : mod(x + 40, 3) < 1.5 && mod(y + 40, 3) < 1.5 ? glow(gold) : mix(green, gold, 0.62);
        return c;
      };
    };
    return sheet && [easel(sheet, draw, { along: true, dim: 0.88, proto: { shell: 3 } })];
  } },
];
