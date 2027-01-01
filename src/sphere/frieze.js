// 窄带的画法。拼图形的用 strip、tile，一格一格画；涂画的先用 slab 铺一条平整的带子，再写 look，逐格上色
import { at } from './vec.js';
import { Sheet } from './sheet.js';
import { range } from './kit.js';
import { paint } from './paint.js';
import { belt, dye, innerOf, TALL as ROW, widest } from './ribbon.js';

/** 高过这么多度，一格要拉得太长、手画铺不上：叠成两排 */
const TALL = 17;
/** 页面一打开正对着的经度：第 0 格的正中放在这里 */
export const FRONT = 124;
const mod = (a, n) => ((a % n) + n) % n;
/** 第 0 格的左边在哪一度 */
const leftOf = (n) => FRONT - 180 / n;
const build = (draw, step, from) => (n, half) => {
  const s = new Sheet(), rows = step !== null && half > TALL ? 2 : 1, left = from(n);
  for (let k = 0; k < rows; k++) for (let i = 0; i < n; i++) {
    const P = ([y, x]) => at((((y + 1) / rows + (2 * k) / rows) - 1) * half, left + ((x + i + k * step) * 360) / n), line = 'line';
    draw({ i, k, half, n, s, P, poly: (pts, color) => s.face(pts.map(P), { color, line }), quad: (a, b, l, r, color) => s.face([[a, l], [a, r], [b, r], [b, l]].map(P), { color, line, euler: [true, false, true, false] }) });
  }
  return s;
};
/**
 * 一圈 n 格，每格照 draw 画。坐标 [y, x]：y 从 -1（下边）到 1（上边），x 是第几格。
 * step：叠成两排时，上一排往旁边挪几格才接得上（null 是叠不了，照原样拉高）
 */
export const strip = (draw, step = 0) => build(draw, step, () => 0);
/** 同 strip，不过第 0 格的正中朝着 FRONT，和 look 里的格子对得上：又拼形状又涂画的用它 */
export const tile = (draw, step = 0) => build(draw, step, leftOf);
/** 平整的带子，拿来涂画：竖框架都落在格和格的缝上；一格太宽、一块壳铺不下的，才平分成几块 */
export function slab(n, half) {
  const inner = innerOf(half), wide = 360 / n, most = widest(inner), left = leftOf(n), cut = Math.ceil(wide / most - 1e-6), m = cut > 1 ? n * cut : Math.max(3, Math.ceil(n / Math.floor(most / wide + 1e-6)));
  return belt(half > inner ? [-half, -inner, inner, half] : [-half, half], range(m, (i) => left + (cut > 1 ? i / cut : Math.round((i * n) / m)) * wide));
}
/**
 * 逐格上色。look(调色板, { n, half, wide 一格几度 }) 回 (q) => [r, g, b]、glow([r, g, b]) 或 null（不涂）。
 * q：i 第几格, u 在这一格里从左到右 0～1, v 从下到上 -1～1, x 离这一格正中几度（右边是正的）, lat, lon, row 从赤道往上第几行（下面是负的）, col, edge 离上下边几行（最外面一行是 0）
 * 竖框架染成它底下的颜色，不把画切断；要留着框架颜色的写 line(这一头, 另一头) => true。back(调色板, 位置) 是看不出底下什么颜色时染什么
 */
export function painted({ look, line, back }, n, half) {
  const left = leftOf(n), wide = 360 / n;
  const spot = ({ lat, lon, row, col }) => { const x = mod(lon - left, 360) / wide, i = Math.min(n - 1, Math.floor(x)); return { i, u: x - i, v: lat / half, x: (x - i - 0.5) * wide, lat, lon, row: row - 60, col, edge: Math.max(0, Math.floor((half - Math.abs(lat)) / ROW)) }; };
  const draw = (pal) => { const f = look(pal, { n, half, wide }); return (p) => f(spot(p)); };
  return { proto: { shell: 6 }, dyed: true, colors: dye({ draw, line, back }), cells: (pal) => { const f = draw(pal); return paint((p) => (Math.abs(p.lat) < half + ROW ? f(p) : null)); } };
}
