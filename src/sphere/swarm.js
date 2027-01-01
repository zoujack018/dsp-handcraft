// 只有太阳帆的戴森云：最多 20 条轨道（游戏 DysonSwarm 的上限），靠半径、朝向和颜色拼成花样。几条轨道叠在一起、互相穿过都行，游戏只卡最小、最大半径和行星轨道
import { chosen, custom, PALETTES } from './colors.js';
import { KIND } from '../codec/sphere.js';
import { dice, halves, range } from './kit.js';
import { holder } from './star.js';
import * as M from './motifs.js';
import { FRONT } from './designs/plain.js';
import SHAPES from './swarms/shapes.js';
import FLOWS from './swarms/flows.js';
import { at, chain, lift, mul, spin, turn, unit } from './vec.js';

const { SOLIDS } = M.meshes, ORBITS = 20, LEAST = 4000, Y = [0, 1, 0], X = [1, 0, 0];
/** 一张帆 36 kW（再乘光度），在轨道上活 90～150 分钟，看科技 */
export const SAIL_WATTS = 36000, SAIL_LIFE = [90, 150];
/** 玩家没给轨道配过色时的颜色（HSVA），没用上的轨道也写它 */
const DEFAULT = [0.069444, 0.35, 1, 1];

/** 轨道面的法线：倾斜 tilt 度、朝经度 lon 那边倒 */
const up = (tilt, lon) => at(90 - tilt, lon);
/** 只有一个面的，朝一打开就看着的那边倒，不会正好侧成一条线 */
const facing = (r, lo, hi) => up(r.num(lo, hi), FRONT + r.num(-55, 55));
/** 绕着 axis 转 deg 度的法线 */
const swing = (axis, deg, from = Y) => turn(spin(axis, deg), from);
const lerp = (a, b, t) => a + (b - a) * t;
/** 同一个面上挨着的几条：从 from 到 to 几成大 */
const flat = (n, from, to, dir, c) => range(n, (i) => { const t = n > 1 ? i / (n - 1) : 1; return { size: lerp(from, to, t), up: dir, c: typeof c === 'function' ? c(t, i) : c }; });
/** 半个球面上撒得均匀的 n 个方向 */
const spread = (n) => range(n, (i) => { const y = 1 - (i + 0.5) / n, a = i * 137.50776; return at((Math.asin(y) * 180) / Math.PI, a); });

/** 每样 make(骰子) 回最多 20 条 { size 最大那条的几成（0.32～1）, up 轨道面的法线, c 第几色，可以是小数 } */
export const SWARMS = {
  saturn: { name: '土星环', make: (r) => { const dir = facing(r, 10, 32), gap = r.num(0.68, 0.78), a = r.int(9, 12); return [...flat(a, 0.46, gap - 0.03, dir, (t) => t), ...flat(ORBITS - a, gap + 0.04, 1, dir, (t) => 1 + t)]; } },
  atom: { name: '原子', make: (r) => { const k = r.pick([3, 4, 5]), tilt = r.num(58, 74), n = Math.floor(ORBITS / k); return range(k, (i) => flat(n, r.num(0.9, 0.95), 1, up(tilt, (360 * i) / k), i % 3)).flat(); } },
  yarn: { name: '线球', make: (r) => { const lean = spin(X, r.num(0, 90)), by = r.pick([(i) => i % 3, (i) => i / 9.5, (i) => (i % 4 ? 0 : 1)]); return spread(ORBITS).map((p, i) => ({ size: 1 - (i % 3) * 0.02, up: turn(lean, p), c: Math.min(2, by(i)) })); } },
  basket: { name: '花篮', make: (r) => { const tilt = r.num(38, 68), k = r.pick([2, 4, 5]); return range(ORBITS, (i) => ({ size: 1, up: up(tilt, (360 * i) / ORBITS), c: i % k ? 0 : 1 })); } },
  wave: { name: '水波', make: (r) => { const tilt = r.num(9, 22), two = r.odds(0.5); return range(ORBITS, (i) => ({ size: two && i % 2 ? 0.84 : 1, up: up(tilt, (360 * i) / ORBITS), c: two ? (i % 2) * 2 : Math.abs(1 - i / 10) * 2 })); } },
  meridian: { name: '经线', make: (r) => { const k = r.pick([2, 4, 5]), lean = chain(spin(X, r.num(0, 50)), spin(Y, r.num(0, 360))); return range(ORBITS, (i) => ({ size: 1, up: turn(lean, at(0, (180 * i) / ORBITS)), c: i % k ? (i % k === 1 && k > 2 ? 2 : 0) : 1 })); } },
  fan: { name: '蝴蝶', make: (r) => { const wide = r.num(28, 48), axis = at(0, r.num(0, 360)); return range(ORBITS, (i) => { const t = i / (ORBITS - 1); return { size: 1 - 0.18 * Math.sin(Math.PI * t), up: swing(axis, lerp(-wide, wide, t)), c: Math.abs(t - 0.5) * 4 }; }); } },
  vortex: { name: '漩涡', make: (r) => { const tilt = r.num(16, 34), turns = r.num(0.6, 1.6); return range(ORBITS, (i) => { const t = i / (ORBITS - 1); return { size: lerp(0.34, 1, t), up: up(tilt, 360 * turns * t), c: 2 * t }; }); } },
  shell: { name: '海螺', make: (r) => { const sweep = r.num(110, 172), axis = at(0, r.num(0, 360)); return range(ORBITS, (i) => { const t = i / (ORBITS - 1); return { size: lerp(0.34, 1, t ** 0.8), up: swing(axis, sweep * t), c: 2 * t }; }); } },
  gyro: { name: '陀螺仪', make: (r) => { const k = r.pick([4, 5]), n = ORBITS / k, step = r.num(38, 62); let q = [0, 0, 0, 1]; return range(k, (i) => { q = chain(q, spin(i % 2 ? X : [0, 0, 1], step)); const top = lerp(0.42, 1, i / (k - 1)); return flat(n, top - 0.06, top, turn(q, Y), i % 3); }).flat(); } },
  cross: { name: '十字', make: (r) => { const half = r.num(30, 90) / 2, axis = at(0, r.num(0, 360)); return [-half, half].flatMap((d, i) => flat(ORBITS / 2, 0.5, 1, swing(axis, d), (t) => (i ? 2 - t : t))); } },
  axes: { name: '三轴', make: (r) => { const lean = chain(spin(X, r.num(10, 40)), spin(Y, r.num(0, 90))); return [Y, X, [0, 0, 1]].flatMap((d, i) => flat(6, 0.78 - i * 0.06, 1 - i * 0.06, turn(lean, d), i)); } },
  cage: { name: '交环', make: (r) => { const all = r.pick([() => halves(SOLIDS.icosa().points), () => halves(SOLIDS.dodeca().points), () => [...halves(SOLIDS.octa().points), ...halves(SOLIDS.cube().points)]])(), k = Math.floor(ORBITS / all.length), lean = chain(spin(X, r.num(0, 90)), spin(Y, r.num(0, 360))); return all.flatMap((p, i) => flat(k, 1 - 0.035 * (k - 1), 1, turn(lean, unit(p)), (t, j) => (all.length === 7 ? (i < 3 ? 1 : 0) : j % 3))); } },
  halo: { name: '光环', make: (r) => { const tilt = r.num(48, 78), lon = r.num(0, 360); return [...flat(10, 0.56, 0.74, up(0, 0), (t) => t), ...flat(5, 0.95, 1, up(tilt, lon), 2), ...flat(5, 0.95, 1, up(tilt, lon + 180), 2)]; } },
  zodiac: { name: '黄道', make: (r) => { const tilt = r.num(18, 30), lon = r.num(0, 360); return [...flat(8, 0.86, 1, up(0, 0), 0), ...flat(6, 0.6, 0.72, up(tilt, lon), 1), ...flat(6, 0.4, 0.5, up(tilt * 2, lon), 2)]; } },
  core: { name: '星核', make: (r) => { const n = r.pick([9, 10, 12]), dir = facing(r, 10, 30); return [...spread(n).map((p, i) => ({ size: 0.42, up: p, c: i % 2 })), ...flat(ORBITS - n, 0.72, 1, dir, 2)]; } },
  clover: { name: '三叶', make: (r) => { const tilt = r.num(40, 54); return range(3, (i) => flat(6, 0.62, 1, up(tilt, 120 * i), (t) => (t > 0.7 ? 1 : 0))).flat(); } },
  ripple: { name: '涟漪', make: (r) => { const dir = facing(r, 14, 42), k = r.pick([4, 5]); return range(k, (i) => { const top = lerp(0.42, 1, i / (k - 1)); return flat(ORBITS / k, top - 0.075, top, dir, (t) => t * 2); }).flat(); } },
  twist: { name: '扭带', make: (r) => { const tilt = r.num(30, 60), arc = r.num(90, 200); return range(ORBITS, (i) => { const t = i / (ORBITS - 1); return { size: lerp(0.8, 1, t), up: up(tilt * Math.sin(Math.PI * t), arc * t), c: 2 * t }; }); } },
  nest: { name: '套娃', make: (r) => { const p = halves(SOLIDS.octa().points), k = 6; return range(k, (i) => p.map((d) => ({ size: lerp(0.36, 1, i / (k - 1)), up: turn(spin([1, 1, 1], i * r.pick([12, 20, 30])), unit(d)), c: i % 3 }))).flat(); } },
  ...SHAPES,
  ...FLOWS,
};

const mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t), topOf = (c) => Math.max(1, ...c);
/** 渐变中间那几条：反差大的两种颜色直接混会发灰发暗，亮度也照两头的比例走 */
const blend = (a, b, t) => { const c = mix(a, b, t); return mul(c, lerp(topOf(a), topOf(b), t) / topOf(c)); };
/** 提亮到最少这么亮（0～255） */
const SEEN = 145;
/** 太暗的颜色在太空里看不见：提亮到看得见，原来更暗的还是更暗；玩家挑的原样上 */
const bright = (p, c) => { const top = Math.max(...c); if (chosen(p, c) || top >= 200) return c; if (top >= 80) return mul(c, (SEEN + (55 * (top - 80)) / 120) / top); const blue = mix(c, [88, 112, 158], 0.85); return mul(blue, Math.max(1, SEEN / topOf(blue))); };
/** [r, g, b]（0～255）→ 游戏里存的色相、饱和度、明度、不透明（都是 0～1） */
export function hsva([r, g, b]) {
  const top = Math.max(r, g, b), d = top - Math.min(r, g, b);
  const h = !d ? 0 : top === r ? ((g - b) / d + 6) % 6 : top === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, top ? d / top : 0, top / 255, 1];
}
/** 三种颜色各占多少：越大的轨道越长，帆越多 */
const shares = (rings) => { const all = [0, 0, 0]; for (const { c, radius } of rings) { const k = Math.min(2, Math.floor(c)), t = c - k; all[k] += radius * (1 - t); if (t) all[k + 1] += radius * t; } return all; };
/** 颜色 1、2、3 各是第几色：占得多的在前 */
export const order = (rings) => { const s = shares(rings); return [0, 1, 2].sort((a, b) => s[b] - s[a]); };

/** 渐变的花样，每种颜色至少有一条轨道正好是它，不然挑了的颜色只掺在里面，找不到 */
const pure = (rings) => { for (const k of [0, 1, 2]) { const o = rings.reduce((a, b) => (Math.abs(b.c - k) < Math.abs(a.c - k) ? b : a)); if (Math.abs(o.c - k) < 0.4) o.c = k; } return rings; };
function dye(c, p) {
  const tone = p.tones.map((t) => bright(p, t)), of = (x) => { const k = Math.min(2, Math.floor(x)); return (x > k ? blend(tone[k], tone[k + 1], x - k) : tone[k]).map(Math.round); };
  const all = c.rings.map((o) => of(o.c)), swarmColors = range(32, () => DEFAULT);
  all.forEach((x, i) => { swarmColors[i + 1] = hsva(x); });
  return { ...c, tint: p, sphere: { kind: KIND.swarm, layers: [], swarm: c.rings.map(({ radius, rot }, i) => ({ id: i + 1, radius, rot, on: true, color: all[i] })), swarmColors, sails: c.sails } };
}
/** 出一片戴森云：sails 张帆，最大的轨道半径 radius 米。回的东西和 make 一样，发电记在 cloud，壳和火箭都是 0；refill 是一直保持这么多张，每分钟要补几张 [寿命最长时, 没升级时] */
export function cloud({ id, seed, palette, sails, radius }) {
  const all = SWARMS[id].make(dice(seed * 7919 + 1)).slice(0, ORBITS), least = Math.min(...all.map((o) => o.size)), most = Math.max(...all.map((o) => o.size)), low = Math.max(LEAST, least * radius);
  // 最里一条放不进游戏的下限时，从下限到最大半径重新排开，不会挤成一条
  const place = (size) => (most > least ? low + ((size - least) / (most - least)) * (most * radius - low) : size * radius);
  const rings = pure(all.map(({ size, up: dir, c }) => ({ radius: Math.round(place(size) / 10) * 10, rot: lift(dir).map(Math.fround), c })));
  return dye({ id, seed, palette, star: holder(rings.map((o) => o.radius)).name, rings, sails, refill: [...SAIL_LIFE].reverse().map((m) => Math.ceil(sails / m)), rockets: 0, watts: 0, cloud: sails * SAIL_WATTS, level: 0, layers: [] }, PALETTES[palette]);
}
/** 换颜色，同 generate.js 的 recolor、shades：没有框架，第四种颜色用不上 */
export function recloud(c, from = null, colors = []) {
  const p = PALETTES[from ?? c.palette], tones = [null, null, null];
  if (!colors.slice(0, 3).some(Boolean)) return dye(c, p);
  order(c.rings).forEach((k, i) => { tones[k] = colors[i] ?? null; });
  return dye(c, custom(p, tones));
}
export function cloudShades(c) { const s = shares(c.rings); return { shown: [...order(c.rings).map((k) => (s[k] ? bright(c.tint, c.tint.tones[k]).map(Math.round) : null)), null], moves: 1 }; }
