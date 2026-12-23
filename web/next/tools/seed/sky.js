// 特效开着时的星图：网站原来的星空原样搬来（用户 12/17 定：特效开着时原版星空铺满全屏、页面透明，字一律浅色）。
// 星云（web/src/seed-nebula.js）、写实的星和行星（web/src/seed-real.js）、珍奇的游戏图标（web/src/seed-rare-icons.js）新旧两版同一份；
// 贴纸画法的星、行星小图照旧版 web/src/seed-app.js 原样抄过来（那个文件冻结，新版不引它）。点了「特效」才下这一块（map.js 用 import() 取）
import { starKind } from '../../../../src/seed/index.js';
import { RARE_ITEM } from '../../../src/seed-scan.js';
import { createNebula, SKY } from '../../../src/seed-nebula.js';
import { createReal, planetLook } from '../../../src/seed-real.js';
import { RARE_ICONS } from '../../../src/seed-rare-icons.js';

export { createNebula, SKY, createReal, RARE_ITEM };

// ---------- 颜色、色块 ----------
export const KIND_COLOR = {
  O: '#7fb0ff', B: '#a8c8ff', A: '#e4ecff', F: '#fff2cf', G: '#ffd76a', K: '#ffad5a', M: '#ff7f61',
  redGiant: '#ff7f61', yellowGiant: '#ffd76a', whiteGiant: '#e4ecff', blueGiant: '#6c9cff',
  whiteDwarf: '#ffffff', neutronStar: '#bf9bff', blackHole: '#0b1622',
};
// 同一类恒星画出差别（用户 12/10「同类的长得都一模一样……光度之间是有差别的」）：看光度（dysonLumino，星卡片上的「光度」）在这一类里排多前，
// u = 0 最暗、1 最亮（每类的范围是 400 个种子 × 64、32 颗恒星量的最小、最大）。越亮颜色越往更热的那一类靠、越暗越往更冷的那一类靠，
// 到头五成（和隔壁那类最近的那头接上，图例的颜色是每类正中间的）；光晕、星核 0.55~1.05 倍（12/10 先给到 1.45，用户「太闪了，最亮的不用那么亮」）。主序星的光度和温度是同一个随机数算的，越亮也就越热（游戏按温度从一条渐变取色，渐变在资源里拿不到）
const LUM_RANGE = {
  M: [0.787, 0.893], K: [0.893, 0.965], G: [0.965, 1.044], F: [1.044, 1.132], A: [1.132, 1.398], B: [1.398, 2.023], O: [2.024, 2.511],
  redGiant: [0.834, 1.117], yellowGiant: [1.0, 1.3], whiteGiant: [1.3, 1.7], blueGiant: [1.653, 2.661],
  whiteDwarf: [0.275, 0.472], neutronStar: [0.618, 0.786], blackHole: [0.167, 0.212],
};
const SEQ = ['M', 'K', 'G', 'F', 'A', 'B', 'O'];
const SEQ_EDGE = ['#ff5a4a', '#5f95ff']; // 比 M 更冷、比 O 更热：再红一点、再蓝一点
const mixHex = (a, b, t) => `#${[1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('')}`;
/** 一颗星画成什么颜色、光晕多大：{ col, lum, u } */
export function starTone(s) {
  const k = starKind(s);
  const [a, b] = LUM_RANGE[k] ?? [0, 1];
  const u = Math.min(1, Math.max(0, (s.dysonLumino - a) / (b - a)));
  let col = KIND_COLOR[k];
  const i = SEQ.indexOf(k);
  if (i >= 0) {
    const t = u - 0.5;
    const nb = t < 0 ? (i > 0 ? KIND_COLOR[SEQ[i - 1]] : SEQ_EDGE[0]) : i < SEQ.length - 1 ? KIND_COLOR[SEQ[i + 1]] : SEQ_EDGE[1];
    col = mixHex(col, nb, Math.abs(t));
  }
  return { col, lum: 0.55 + 0.5 * u, u };
}
// 珍奇的颜色照游戏里这几样物品图标的主色（12/10 从计算器图集 calc-icons 量的，用户说以前几种和游戏对不上）：
// 可燃冰白、金伯利银灰、分形硅石墨绿、有机晶体黄绿、光栅石淡紫、刺笋结晶青、单极磁石黑灰、硫酸金黄；氢、重氢是气体，照旧
const ITEM_COLOR = { 1011: '#e3eaf3', 1012: '#a4afbd', 1013: '#45a083', 1117: '#a9b53a', 1014: '#b089d0', 1015: '#7dd3cc', 1016: '#55555c', 1116: '#ddc055', 1120: '#cfd8e3', 1121: '#9fb3c8' };
/** 色块的深浅：很浅的加 lt、很深的加 dk（样式里描边、换菱形颜色，见 seed.template.html） */
const TONE = Object.fromEntries(
  Object.entries(ITEM_COLOR).map(([id, hex]) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    return [id, lum > 0.6 ? 'lt' : lum < 0.12 ? 'dk' : ''];
  }),
);
export const tile = (id, cls = '') => `<i class="rt${TONE[id] ? ` ${TONE[id]}` : ''}${cls ? ` ${cls}` : ''}" style="--c:${ITEM_COLOR[id] ?? '#888'}" aria-hidden="true"></i>`;
// ---------- 行星小图 ----------
// 每种主题一个圆圆的小球：底色 + 一两种平涂色块（海、陆地、条带、裂缝……），按游戏里从太空看的样子简化。
// 都画在半径 10 的格子里，用的时候按半径缩放；色块只用圆弧和控制点在圆里的弯线，所以不会画出圆外，不用 clipPath。
// 高光不在这里画：右栏的 planetGlyph 和星图的 bean() 各自在同一个位置加一块。
const g2 = (v) => Math.round(v * 100) / 100;
const pt = ([x, y]) => `${g2(x)} ${g2(y)}`;
const rim = (deg) => [10 * Math.cos((deg * Math.PI) / 180), 10 * Math.sin((deg * Math.PI) / 180)];
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
/** 从当前点圆滑地拐过 pts 这些点走到 to（线不出这些点围成的范围） */
function via(pts, to) {
  if (!pts.length) return `L${pt(to)}`;
  let s = '';
  for (let i = 0; i < pts.length; i++) s += `Q${pt(pts[i])} ${pt(i === pts.length - 1 ? to : mid(pts[i], pts[i + 1]))}`;
  return s;
}
/** 贴着圆边的一块：沿圆边从 t1 度顺时针走到 t2 度，再拐过 pts 回来（0 度朝右，90 度朝下） */
function edge(t1, t2, pts) {
  const big = (((t2 - t1) % 360) + 360) % 360 > 180 ? 1 : 0;
  return `M${pt(rim(t1))}A10 10 0 ${big} 1 ${pt(rim(t2))}${via(pts, rim(t1))}Z`;
}
/** 横穿的一条带子：上沿在 y1、下沿在 y2，中间往下弯 bow */
function band(y1, y2, bow = 0.8) {
  const x1 = Math.sqrt(100 - y1 * y1);
  const x2 = Math.sqrt(100 - y2 * y2);
  return `M${pt([-x1, y1])}Q${pt([0, y1 + bow])} ${pt([x1, y1])}A10 10 0 0 1 ${pt([x2, y2])}Q${pt([0, y2 + bow])} ${pt([-x2, y2])}A10 10 0 0 1 ${pt([-x1, y1])}Z`;
}
/** 圆滑的一团：线走各边中点 */
function blob(pts) {
  const n = pts.length;
  let s = `M${pt(mid(pts[n - 1], pts[0]))}`;
  for (let i = 0; i < n; i++) s += `Q${pt(pts[i])} ${pt(mid(pts[i], pts[(i + 1) % n]))}`;
  return `${s}Z`;
}
const dot = (x, y, r, ry = r) => `M${pt([x - r, y])}a${g2(r)} ${g2(ry)} 0 1 0 ${g2(2 * r)} 0a${g2(r)} ${g2(ry)} 0 1 0 ${g2(-2 * r)} 0Z`;
/** 圆角的菱形（橙晶） */
const gem = (x, y, w, h) => `M${pt([x, y - h])}L${pt([x + w, y])}L${pt([x, y + h])}L${pt([x - w, y])}Z`;

// 每种主题：底色 b、色块 f（[颜色, 形状, 小图里省掉]）、粗线 k（[颜色, 线, 小图里省掉]）。颜色是为了好认，照游戏里的样子挑亮一点的。
const STROKE = 2.2;
const GLYPH = {
  // 地中海：蓝海，一大一小两块绿陆地
  1: { b: '#4ba6ea', f: [['#86cf5e', edge(-40, 65, [[2.5, 6], [0, 1.5], [3.5, -4]]) + blob([[-6.5, 2], [-2.5, 1.5], [-2.5, 5.5], [-6, 6]])]] },
  // 气态巨星（热）：橙底，两道奶油色条带，一块红斑
  2: { b: '#f2884a', f: [['#ffc68e', band(-4.8, -1.8) + band(2.6, 4.8)], ['#d8463a', dot(3.6, 0.6, 2.3, 1.3)]] },
  // 气态巨星：黄底，三道细白条
  3: { b: '#eabf62', f: [['#fff1c8', band(-6.4, -4.6, 0.6) + band(-1.2, 0.9) + band(3.8, 5.8)]] },
  // 冰巨星：青底，两道浅青条带
  4: { b: '#5ccfdc', f: [['#cdf5f8', band(-4.2, -1.6, 0.7) + band(2, 4.2, 0.7)]] },
  // 冰巨星（更冷）：蓝底，两道浅蓝条带，一块深蓝斑
  5: { b: '#6b9cf2', f: [['#c8dcfd', band(-5.2, -2.6, 0.7) + band(1.6, 3.6, 0.7)], ['#3e69cf', dot(-2.2, 6, 2, 1.2)]] },
  // 干旱荒漠：橙黄沙，三道沙丘纹
  6: { b: '#f6ab4a', k: [['#d9772c', 'M-7 -0.8Q-3.5 -3 0 -0.8T7 -0.8M-5 4.4Q-2.5 2.2 0 4.4T5 4.4'], ['#d9772c', 'M-2.6 -5.6Q0 -7.4 2.6 -5.6', 1]] },
  // 灰烬冻土：暖灰褐，北边一顶白霜、东南一片白霜，一块深色灰
  7: { b: '#b79c8c', f: [['#f7f8fc', edge(-150, -30, [[4, -3.6], [-4, -3.6]]) + edge(15, 95, [[-0.5, 6.5], [3, 3], [7, 2]])], ['#80695f', blob([[-6.4, 0.6], [-2, -0.4], [-1, 3.4], [-5, 4.6]]), 1]] },
  // 海洋丛林：深绿丛林，一片青绿的海，几点浅绿树冠
  8: { b: '#34a65b', f: [['#3fcac2', edge(115, 205, [[-4.5, -1], [-2.5, 4.5]])], ['#9ddc5c', dot(4, -1.6, 1.8) + dot(2.6, 4.6, 1.5) + dot(6.4, 3, 1.1), 1]] },
  // 熔岩：深红黑岩，亮橙岩浆海，一道折线的岩浆河流进海里，一点黄
  9: { b: '#6d2d2a', f: [['#ff8b2c', edge(35, 145, [[-3.5, 4.4], [3.5, 4.2]])], ['#ffd54a', dot(1.4, 7.2, 1.3), 1]], k: [['#ff8b2c', 'M-1.4 4.6L2 1.6L0.2 -1.6L3.8 -5.4']] },
  // 冰原冻土：白冰，蓝色的海
  10: { b: '#daeffd', f: [['#56ace8', edge(0, 115, [[-3, 6], [0, 2], [4, 0]]) + blob([[-7, 0], [-3.6, 0.4], [-3.8, 3.6], [-6.8, 3.6]])]] },
  // 贫瘠荒漠：米黄的荒地，几个圆坑
  11: { b: '#dcc49c', f: [['#b59c75', dot(3, 2.2, 2.6) + dot(-4.2, 4.2, 1.7) + dot(4.4, -5, 1.4) + dot(-0.6, 7, 1.1)]] },
  // 戈壁：棕橙，一大片浅沙，几颗深色石子
  12: { b: '#c9824b', f: [['#f0ca8e', edge(-50, 50, [[4.5, 4], [1, 1], [4, -4]]) + blob([[-7, 2], [-3.5, 2.4], [-3, 5.6], [-6.4, 5.4]])], ['#955634', dot(4.6, 0.4, 1.2) + dot(-1.2, -1, 1.1) + dot(0.2, 6.2, 1.2), 1]] },
  // 火山灰：灰紫的火山灰地，亮黄的硫酸海
  13: { b: '#6a6068', f: [['#ebdd3a', edge(95, 205, [[-6, -1], [-3, 2], [-1.5, 6.5]]) + dot(4.4, 0.6, 1.9) + dot(2.6, -5.4, 1.2)]] },
  // 红石：红色岩地，一片蓝海，几块深红石头
  14: { b: '#df5a3e', f: [['#4ea0e2', edge(20, 110, [[-1, 6.5], [2.5, 3.5], [6.5, 1.8]])], ['#a83429', dot(-4.8, 2, 1.7) + dot(4, -4.6, 1.5) + dot(0.6, -0.6, 1.2), 1]] },
  // 草原：嫩绿草地，蓝色的湖，一片深一点的草
  15: { b: '#a7db5d', f: [['#77bf49', blob([[1.6, -6.8], [6, -5], [6.2, -1.6], [2.4, -2.2]]), 1], ['#57b0ec', blob([[0.6, 2], [5, 0.8], [6.8, 4.2], [3.6, 7], [0.4, 5.6]]) + dot(-5.6, 0.8, 1.5)]] },
  // 水世界：深蓝海，两道浪，一个小沙岛
  16: { b: '#3a84e0', f: [['#f6d77a', dot(4.2, -3.6, 1.8)]], k: [['#82caf8', 'M-6.6 1.6Q-3.3 -0.6 0 1.6T6.6 1.6'], ['#82caf8', 'M-4 6Q-2 4 0 6T4 6', 1]] },
  // 黑石盐滩：黑色岩地，大片白盐，一小洼浅蓝
  17: { b: '#3c3e4a', f: [['#f6f2e7', edge(-30, 95, [[0, 7], [-1, 1.5], [4, -3]]) + dot(-5.2, 3.4, 1.8)], ['#8fd4f0', dot(4.6, 2.6, 1.4), 1]] },
  // 樱林海：蓝海，粉色的樱花林陆地
  18: { b: '#58b3ee', f: [['#f79cc3', edge(-75, 50, [[2, 5], [-0.5, 0], [1.5, -6]]) + blob([[-6.8, 2.4], [-2.8, 3], [-3, 7], [-6, 6.6]])], ['#ffe1ed', dot(5, -1, 1.3) + dot(-4.6, 4.8, 1), 1]] },
  // 飓风石林：粉褐石地，一个白色气旋，几根深色石柱
  19: { b: '#d8a283', f: [['#9b6a52', dot(-5.6, -3, 1.2) + dot(6.4, -3.6, 1.2) + dot(4.4, 6.4, 1.2), 1]], k: [['#fff3e6', 'M-0.6 1.2A1.2 1.2 0 0 1 1.8 1.2A3.4 3.4 0 0 1 -5 1.2A5.6 5.6 0 0 1 6.2 1.2']] },
  // 猩红冰湖：白冰，深红的湖
  20: { b: '#f4e8ed', f: [['#d8355a', blob([[0, -1], [4.6, -2.6], [6.4, 1.4], [2.6, 4.2], [-0.6, 2.6]]) + dot(-3.6, 5.4, 1.7) + dot(5, -5.6, 1.1)]] },
  // 气态巨星：粉底，一道宽的、一道窄的浅粉条带
  21: { b: '#e98ea7', f: [['#ffd6e1', band(-3.2, 1.4) + band(4.4, 6.4, 0.6)]] },
  // 热带草原：金黄草地，几团绿树，一小片水
  22: { b: '#ecc54d', f: [['#86bd43', dot(3.6, -3, 2.2) + dot(5.4, 2.8, 1.8) + dot(-1, 5.2, 2) + dot(-5.6, 2.8, 1.4)], ['#58b2ea', dot(1.6, 1.2, 1.4), 1]] },
  // 橙晶荒漠：深紫黑岩地，亮橙晶体
  23: { b: '#4d3b53', f: [['#ff9c3a', gem(3.2, 0.6, 2, 3.2) + gem(-3.8, 4, 1.5, 2.4) + gem(3.4, -5.6, 1.1, 1.7)], ['#ffd66b', gem(0, 6.6, 1, 1.5), 1]] },
  // 极寒冻土：淡蓝紫冻土，大片白雪，一道深蓝冰缝
  24: { b: '#a8bbf3', f: [['#f7f9ff', edge(-85, 30, [[4, 3], [0, 0], [-1, -6]]) + dot(-5, 4.6, 1.6)]], k: [['#6a7fd9', 'M-6.4 0.6L-3 2L-1.2 5.8L2.4 6.4']] },
  // 潘多拉沼泽：青绿沼泽地，一大片紫色沼泽，几点黄绿
  25: { b: '#45b08e', f: [['#a87ce2', blob([[-1.6, -0.4], [3.6, -2.4], [6.8, 1.6], [3.4, 6.8], [-1.4, 4.4]])], ['#d6f26a', dot(-5.4, 2.8, 1.4) + dot(1.4, -6.2, 1.1), 1]] },
};
/** 行星的小图：(x, y) 是圆心，r 是半径；r 小于 8（卫星）时省掉最碎的那层 */
export function glyphSvg(p, r, x = 0, y = 0) {
  const t = GLYPH[p.theme] ?? { b: '#999' };
  const small = r < 8;
  let s = `<circle r="10" fill="${t.b}"/>`;
  for (const [c, d, minor] of t.f ?? []) if (!(small && minor)) s += `<path d="${d}" fill="${c}"/>`;
  for (const [c, d, minor] of t.k ?? []) if (!(small && minor)) s += `<path d="${d}" fill="none" stroke="${c}" stroke-width="${STROKE}" stroke-linecap="round" stroke-linejoin="round"/>`;
  return `<g transform="translate(${g2(x)} ${g2(y)}) scale(${g2(r / 10)})">${s}</g>`;
}
const looks = new Map();
/** 行星的写实参数：地形大类按主题，颜色取贴纸图的底色和花纹色 */
export function lookOf(theme) {
  if (!looks.has(theme)) {
    const t = GLYPH[theme] ?? { b: '#999999' };
    looks.set(theme, planetLook({ theme, base: t.b, feat: t.f?.[0]?.[0] ?? t.k?.[0]?.[0] ?? t.b }));
  }
  return looks.get(theme);
}

// ---------- 恒星小图 ----------
// 和行星一套画法（平涂、同一块高光）。主序星和巨星是一颗发光的珠子：亮色的本体外面套一圈光滑的、浅一档的光圈（行星没有光圈）；
// 巨星两圈光圈、本体上一大块深色斑；白矮星小白球加十字光芒；中子星两道喷流；黑洞黑核加一圈吸积盘。
// 也画在半径 10 的格子里。档位：tier 0 最小（9 到 13 像素的图例、格子），1 中等，2 完整（1 光年中间那颗）。
/** 一圈小花边（白矮星、中子星的日冕）：n 段圆弧，凹处在 rIn、鼓到 rOut */
function scallop(rIn, rOut, n, phase = 0) {
  const step = (2 * Math.PI) / n;
  const c = rIn * Math.sin(step / 2);
  const s = rOut - rIn * Math.cos(step / 2);
  const rho = g2((c * c + s * s) / (2 * s));
  const at = (a) => pt([rIn * Math.cos(a), rIn * Math.sin(a)]);
  let d = `M${at(phase)}`;
  for (let i = 1; i <= n; i++) d += `A${rho} ${rho} 0 ${s > c ? 1 : 0} 1 ${at(phase + i * step)}`;
  return `${d}Z`;
}
/** 斜着的半个椭圆（吸积盘的前一半或后一半） */
function halfRing(rx, ry, deg, front) {
  const a = (deg * Math.PI) / 180;
  const p = [rx * Math.cos(a), rx * Math.sin(a)];
  const [p0, p1] = front ? [[-p[0], -p[1]], p] : [p, [-p[0], -p[1]]];
  return `M${pt(p0)}A${rx} ${ry} ${deg} 0 0 ${pt(p1)}`;
}
// 主序星：本体 b、光圈 c、亮斑 l；本体从 O 到 M 变大（光圈变薄），1 光年里整颗从 O 到 M 变小
const MAIN_STAR = {
  O: { b: '#5c9aff', c: '#bcd6ff', l: '#dfeaff', br: 6 },
  B: { b: '#8cb6ff', c: '#cfe1ff', l: '#ebf2ff', br: 6.2 },
  A: { b: '#eaf0ff', c: '#bccffa', l: '#ffffff', br: 6.4 },
  F: { b: '#fff1c8', c: '#ffd98a', l: '#ffffff', br: 6.5 },
  G: { b: '#ffc93a', c: '#ffe58c', l: '#fff4c6', br: 6.7 },
  K: { b: '#ff9c42', c: '#ffcd92', l: '#ffe3c0', br: 6.9 },
  M: { b: '#ff6c50', c: '#ffae98', l: '#ffd2c4', br: 7.1 },
};
// 巨星：外圈光圈 o、内圈光圈 c、本体 b、深色大斑 s
export const GIANT_STAR = {
  redGiant: { o: '#ffc6b6', c: '#ff8f74', b: '#f25a44', s: '#cf3f2e' },
  yellowGiant: { o: '#fff0bb', c: '#ffd66a', b: '#ffbf2a', s: '#ec9a17' },
  whiteGiant: { o: '#e6edff', c: '#bfd0fb', b: '#f4f7ff', s: '#d3def9' },
  blueGiant: { o: '#c4d9ff', c: '#86adff', b: '#4a82f4', s: '#2f63d6' },
};
/** 巨星本体上的深色斑（本体按半径 10 画）：左下一大块、右边一块，完整档再加一小块 */
export const giantSpot = (tier) => blob([[-6.4, 0.2], [-1.6, 0.6], [-0.6, 5.6], [-5.2, 6.6]]) + (tier ? dot(4.6, -0.6, 2.2) : '') + (tier > 1 ? dot(2.6, 5.4, 1.5) : '');
/**
 * 一颗恒星的各层：{ s: 画的东西, out: 外轮廓（[d, 线宽]，线宽 0 是填满的形状；卡片上描淡边、星图上描白边用）, br: 本体半径（高光照它放，0 不加） }
 */
function starParts(k, tier) {
  const fill = (c, d) => `<path d="${d}" fill="${c}"/>`;
  const line = (c, d, w) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/>`;
  const inBody = (br, d) => `<g transform="scale(${g2(br / 10)})">${d}</g>`;
  const ms = MAIN_STAR[k];
  if (ms) {
    const br = tier ? ms.br : ms.br - 0.6; // 最小一档光圈再宽一点，图例大小也看得出来
    let s = fill(ms.c, dot(0, 0, 10)) + fill(ms.b, dot(0, 0, br));
    // 亮斑：右下贴边一弯，完整档再加一小点
    if (tier) s += inBody(br, fill(ms.l, edge(5, 95, [[-1, 5.6], [5.4, 0.6]]) + (tier > 1 ? dot(-3.4, 3.6, 1.5) : '')));
    return { s, out: [[dot(0, 0, 10), 0]], br };
  }
  const gi = GIANT_STAR[k];
  if (gi) {
    const br = tier ? 5.6 : 5.4;
    let s = fill(gi.o, dot(0, 0, 10)) + fill(gi.c, dot(0, 0, 7.8)) + fill(gi.b, dot(0, 0, br));
    // 大块的斑（对流斑）：最小一档也留左下那块，和同色的主序星分开
    s += inBody(br, fill(gi.s, giantSpot(tier)));
    return { s, out: [[dot(0, 0, 10), 0]], br };
  }
  if (k === 'whiteDwarf') {
    const rays = 'M0 -9.2L0 -5M0 9.2L0 5M-9.2 0L-5 0M9.2 0L5 0';
    const cor = scallop(4.2, 6.4, 8, Math.PI / 8);
    return { s: line('#a9c7ff', rays, tier ? 1.8 : 2.2) + fill('#c8dcff', cor) + fill('#ffffff', dot(0, 0, 4.4)), out: [[rays, tier ? 1.8 : 2.2], [cor, 0]], br: tier ? 4.4 : 0 };
  }
  if (k === 'neutronStar') {
    const a = (58 * Math.PI) / 180;
    const jets = `M${pt([-8.4 * Math.cos(a), 8.4 * Math.sin(a)])}L${pt([8.4 * Math.cos(a), -8.4 * Math.sin(a)])}`;
    const cor = scallop(4.6, 6.6, 8);
    const w = tier ? 2.8 : 3;
    return { s: line('#d6c3ff', jets, w) + fill('#c3a3ff', cor) + fill('#9a6cff', dot(0, 0, 4.6)), out: [[jets, w], [cor, 0]], br: tier ? 4.6 : 0 };
  }
  // 黑洞：后半圈吸积盘、黑核（一圈亮的光环）、前半圈吸积盘
  const [rx, ry, deg] = [8.8, 3, -18];
  const w = tier ? 2.2 : 2.8;
  const core = dot(0, 0, tier ? 5.8 : 5.4);
  let s = line('#ff9a45', halfRing(rx, ry, deg, false), w) + `<path d="${core}" fill="#0b1622" stroke="#ffc46e" stroke-width="${tier ? 1.8 : 1.6}"/>` + line('#ff9a45', halfRing(rx, ry, deg, true), w);
  if (tier > 1) s += line('#ffd58a', halfRing(rx, ry, deg, true), 1);
  return { s, out: [[core, 0], [`${halfRing(rx, ry, deg, false)}${halfRing(rx, ry, deg, true).replace('M', 'L')}`, w]], br: 0 };
}
/**
 * 恒星小图：r 是整颗（连光圈）的半径；edge 是外轮廓描边的像素宽（0 不描，颜色跟 currentColor，透明度在样式里调）；
 * 高光加在本体上，和行星同一个位置；最小一档不加
 */
export function starSvg(k, r, { tier = r < 7 ? 0 : r < 12 ? 1 : 2, edge: ew = 0, shine = tier > 0 } = {}) {
  const { s, out, br } = starParts(k, tier);
  const e = (ew * 10) / r;
  const ol = ew ? `<g class="ol" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round">${out.map(([d, w]) => `<path d="${d}" stroke-width="${g2(w + 2 * e)}"${w ? '' : ' fill="currentColor"'}/>`).join('')}</g>` : '';
  const [hx, hy] = [g2(-br * 0.32), g2(-br * 0.36)];
  const hl = shine && br ? `<ellipse class="shine" cx="${hx}" cy="${hy}" rx="${g2(br * 0.34)}" ry="${g2(br * 0.22)}" transform="rotate(-35 ${hx} ${hy})"/>` : '';
  return `<g transform="scale(${g2(r / 10)})">${ol}${s}${hl}</g>`;
}
/** 珍奇和重氢的小图：游戏原版的物品图标裁边（用户 12/10 挑的「官方裁边」）；没有图标的（氢）用色块 */
export const itemMark = (id) => (RARE_ICONS[id] ? `<img class="ri" src="${RARE_ICONS[id]}" alt="" aria-hidden="true">` : tile(id));
const f1 = (x) => x.toFixed(1);
/** 圆豆：平涂一个圆、白边、左上一个小高光 */
export const bean = (r, c, cls = 'bean') => {
  const [hx, hy] = [f1(-r * 0.32), f1(-r * 0.36)];
  return `<circle class="${cls}" r="${f1(r)}"${c ? ` fill="${c}"` : ''}/><ellipse class="shine" cx="${hx}" cy="${hy}" rx="${f1(r * 0.34)}" ry="${f1(r * 0.22)}" transform="rotate(-35 ${hx} ${hy})"/>`;
};
/** 星点半径（12 光年那档、大屏）：照游戏星图，G 型 4 像素，巨星最大（封顶 2.4 倍）；白矮星、中子星、黑洞画自己的小图，至少 4.8 像素 */
export const iconKind = (k) => k === 'whiteDwarf' || k === 'neutronStar' || k === 'blackHole';
export const dotR = (s) => {
  const f = Math.min(2.4, Math.pow(Math.max(0.3, s.radius), 0.4));
  return iconKind(starKind(s)) ? Math.max(4.8, 4.8 * f) : 4 * f;
};

