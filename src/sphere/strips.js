// 单层的窄带：没什么科技时也能画，一圈放几格、多宽都由玩家定。色号 0、1、2 是颜色 1、2、3，'line' 是框架
import { gap } from './vec.js';
import { RULE } from './sheet.js';
import { lattice, evenRows } from './motifs.js';
import { dice, plain, range } from './kit.js';
import { painted, strip } from './frieze.js';
import friezes from './friezes.js';

/**
 * 先天八卦：乾兑离震坤艮坎巽。每卦从初爻往上写，1 是阳爻、0 是阴爻。
 * 纸上的先天图是逆时针转一圈，初爻朝里、上爻朝外。经度变大，从外面看是往右，从北往下看正好是逆时针，所以照经度从小往大排；
 * 初爻在南、上爻在北，从外面看每一卦都是正的，从正北往下看（看见的是带子的里侧）初爻朝里，和纸上那张一样
 */
const GUA = ['111', '110', '101', '100', '000', '001', '010', '011'];
/** 八卦阵用的度数：APART 节点之间留这么宽（手画最少 4.1）。上下各到 SPLIT 度，爻和爻之间才空得开；到 WIRE，上下才放得下细线；到 RIM，细线才换得成边圈 */
const APART = 4.15, SPLIT = 10.5, WIRE = 14.7, RIM = 18.8;
/**
 * 八卦阵的一卦：阳爻色号 0，阴爻色号 2，边圈色号 1（多半最浅，画成爻在白底上看不清）。
 * 放不下边圈，色号 1 就挂在细线上，卦和卦之间一个小三角；细线也放不下，就填在阴爻的断口里
 */
function trigram({ i, n, half, s, P }) {
  const step = 360 / n, line = 'line', yao = GUA[i % 8], Q = (y, x) => P([y / half, 0.5 + x / step]), flat = (l) => l.slice(1).map(() => true);
  // 从纬度 a 到 b 一块。low、high 是下边、上边的节点各在哪几度，从卦的正中算起
  const cell = (color, a, b, low, high = low) => s.face([...low.map((x) => Q(a, x)), ...high.map((x) => Q(b, x)).reverse()], { color, line, euler: [...flat(low), false, ...flat(high), false] });
  const rim = half >= RIM ? Math.max(APART, half * 0.22) : 0, room = rim ? Math.max(APART, half * 0.2) : half >= WIRE ? half * 0.29 : 0, top = half - rim - room;
  const slit = half >= SPLIT ? Math.max(APART, top * 0.34) : 0, thick = (2 * top - 2 * slit) / 3;
  // 越往高处一度经度越短，照最高的那条边留。wide 半条爻多长，cut 断口的一半
  const near = APART / Math.cos((top * Math.PI) / 180), wide = Math.min(14.7, step / 2 - near), cut = Math.max(near / 2, wide * 0.17);
  // 第 k 爻挨着第 m 爻的那条边：两爻贴在一起时，阴爻断口的节点在阳爻边上，阳爻也要连它们
  const edge = (k, m) => (yao[k] === '1' && (slit || yao[m] !== '0') ? [-wide, wide] : [-wide, -cut, cut, wide]);
  for (let k = 0; k < 3; k++) {
    const a = -top + k * (thick + slit), b = a + thick;
    if (yao[k] === '1') { cell(0, a, b, edge(k, k - 1), edge(k, k + 1)); continue; }
    cell(2, a, b, [-wide, -cut]); cell(2, a, b, [cut, wide]);
    if (half < WIRE) cell(1, a, b, [-cut, cut]);
  }
  const m = n > 8 ? 1 : 2, w = Math.min(5, step * 0.14), end = step / 2;
  for (const v of [1, -1]) {
    if (rim) for (const x of range(m, (j) => (j * step) / m - end)) cell(1, v * (half - rim), v * half, [x, x + step / m]);
    else if (room) { s.line(s.node(Q(v * half, w - end)), s.node(Q(v * half, end - w)), { euler: true, color: line }); s.face([Q(v * half, end - w), Q(v * half, end + w), Q(v * top, end)], { color: 1, line, euler: [true] }); }
  }
}
/**
 * 每样：name 给玩家看的名字，even 一圈要双数格才接得上，every 一圈只能是几的倍数，most 一圈最多几格（再多就挤得画不成），fit 一圈几格最好看，make(几格, 上下各几度) 回图纸。
 * 逐格涂画的另写 look（frieze.js 的 painted）；壳要三种以上颜色的写 colors(调色板, { n, half }) => (色号, 位置, 第几块壳, 框架的另一头) => [r, g, b, 255]；
 * 照真东西画的写 hues { line, tones }：平时用原作的颜色，玩家点了配色、挑了颜色才换
 */
export const STRIPS = {
  check: { name: '棋盘', even: true, fit: [24, 40], make: (n, half) => strip(({ i, quad }) => { const m = Math.max(1, Math.round(half / 5)); range(m, (k) => quad(-1 + (2 * k) / m, -1 + (2 * k + 2) / m, 0, 1, (i + k) % 2)); }, null)(n, half) },
  arrow: { name: '箭头', fit: [12, 24], make: strip(({ poly }) => [0, 0.5].forEach((o, c) => poly([[-1, o], [-1, o + 0.5], [0, o + 0.9], [1, o + 0.5], [1, o], [0, o + 0.4]], c))) },
  gem: { name: '菱形', even: true, fit: [16, 30], make: strip(({ i, poly }) => { poly([[-1, 0.5], [0, 1], [1, 0.5], [0, 0]], i % 2); poly([[1, 0.5], [0, 1], [1, 1.5]], 2); poly([[-1, 0.5], [-1, 1.5], [0, 1]], 2); }) },
  zig: { name: '山形', fit: [16, 30], make: strip(({ poly }) => { poly([[-1, 0], [-1, 1], [1, 0.5]], 0); poly([[1, 0.5], [-1, 1], [1, 1.5]], 1); }, 0.5) },
  slant: { name: '斜条', even: true, fit: [22, 36], make: strip(({ i, k, poly }) => poly(k ? [[-1, 0], [-1, 1], [1, 0], [1, -1]] : [[-1, 0], [-1, 1], [1, 2], [1, 1]], i % 2), 1) },
  crown: { name: '尖冠', fit: [12, 24], make: strip(({ half, quad, poly }) => { const base = 1 - Math.min(1.3, 20 / half); quad(-1, base, 0, 0.5, 0); quad(-1, base, 0.5, 1, 0); poly([[base, 0], [base, 0.5], [base, 1], [1, 0.5]], 1); }, null) },
  spike: { name: '光芒', fit: [14, 26], make: strip(({ quad, poly }) => { quad(-0.3, 0.3, 0, 0.5, 0); quad(-0.3, 0.3, 0.5, 1, 0); poly([[0.3, 0], [0.3, 0.5], [1, 0.25]], 1); poly([[-0.3, 0.5], [-1, 0.75], [-0.3, 1]], 2); }, null) },
  comb: { name: '蜂窝', fit: [14, 26], make: strip(({ poly }) => { poly([[-1, 0.5], [-0.5, 1], [0.5, 1], [1, 0.5], [0.5, 0], [-0.5, 0]], 0); poly([[1, 0.5], [0.5, 1], [1, 1.5]], 1); poly([[-1, 0.5], [-1, 1.5], [-0.5, 1]], 1); }) },
  star: { name: '星星', fit: [10, 18], make: strip(({ poly }) => poly(range(8, (k) => { const r = k % 2 ? 0.46 : 1, o = (k * Math.PI) / 4; return [r * Math.sin(o), 0.5 + (r * Math.cos(o)) / 2]; }), 0)) },
  scale: { name: '鳞片', fit: [18, 34], make: (n, half) => lattice({ n, lats: evenRows(half, Math.max(3, Math.round((half * n) / 140) + 1)), fill: (k) => (k - 1) % 3 }) },
  bagua: { name: '八卦阵', every: 8, most: 16, fit: [8, 8], make: strip(trigram, null) },
  ...friezes,
};
/** 这一样怎么上色：不写的照色号 */
export const dressed = (id, n, half) => { const x = STRIPS[id]; return x.look ? painted(x, n, half) : x.colors ? { colors: (pal) => x.colors(pal, { n, half }) } : {}; };
/** 一圈几格的范围，上下各几度的范围 */
export const TIMES = [4, 60], WIDE = [7, 30];
/** 一圈几格的滑杆：[最少, 最多, 一次跳几格] */
export const span = (id) => { const { even, every = even ? 2 : 1, most = TIMES[1] } = STRIPS[id]; return [Math.ceil(TIMES[0] / every) * every, Math.floor(most / every) * every, every]; };
/** 试过的记着：拖滑杆会来回经过同样的几格。有节点挤得太近的不用细查 */
const tried = new Map(), tight = (s) => s.frames.some((f) => { const d = gap(s.nodes[f.a].p, s.nodes[f.b].p); return d > 1e-3 && d < RULE.node; });
function attempt(id, n, half) {
  const key = `${id},${n},${half}`;
  if (!tried.has(key)) { if (tried.size > 800) tried.clear(); const s = STRIPS[id].make(n, half); tried.set(key, tight(s) ? null : plain(s, half)); }
  return tried.get(key);
}
/** 画一条。这么多格画不成（太挤、太疏）就用最近的画得成的格数；这么宽怎么都画不成回 null。回 { sheet, n } */
export function band(id, n, half) {
  const { even, every = even ? 2 : 1 } = STRIPS[id];
  for (let o = 0; o <= TIMES[1] - TIMES[0]; o++) for (const m of o ? [n + o, n - o] : [n]) {
    if (m < TIMES[0] || m > TIMES[1] || m % every) continue;
    const sheet = attempt(id, m, half);
    if (sheet) return { sheet, n: m };
  }
  return null;
}
/** 没拖过滑杆的一圈几格，照批号掷：越宽格越少，双数批少几格，单数批多几格 */
const roll = (id, half, seed) => {
  const { fit } = STRIPS[id], good = fit[1] - ((fit[1] - fit[0]) * (half - WIDE[0])) / (WIDE[1] - WIDE[0]);
  return Math.max(TIMES[0], Math.min(TIMES[1], Math.round(good * dice(seed * 53 + Object.keys(STRIPS).indexOf(id)).num(...(seed % 2 ? [1, 1.3] : [0.62, 0.92])))));
};
/** 和上一批、下一批一定不同。掷出来的不一定画得成，band 会换成最近画得成的，两批就可能撞上：单数批避开前后两批真画出来的 */
export function rolled(id, half, seed) {
  let n = roll(id, half, seed);
  if (seed % 2) { const near = [seed - 1, seed + 1].map((s) => band(id, roll(id, half, s), half)?.n); while (n < TIMES[1] && near.includes(band(id, n, half)?.n)) n++; }
  return n;
}
