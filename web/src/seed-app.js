// 种子查找器的页面逻辑：左栏填种子（或贴游戏里的星区地址）、勾想要的条件往后找，中间画星图（1 光年是一个星系里面），
// 右边写这个种子的要点、选中那颗星的行星、最近的特殊恒星和珍奇。
// 星区在页面里直接算（src/seed，一个种子几毫秒）；「往后找」交给几个后台线程（seed-worker.js，打包时内联成 SEED_WORKER_SRC）。
// 页面上的字只写中文（外语页照语言包翻，没翻的照旧显示中文）；游戏里的名字（主题、物品、恒星类型、星名）中文页用中文，别的语言用英文。
import { initHead } from './head.js';
import { makeConverter } from './i18n/convert.js';
import { createGalaxy, starKind, starKindName, nearestStar, themeName, itemName } from '../../src/seed/index.js';
import { parseSeedInput, parseHash, formatHash, pad8, RESOURCE_OPTIONS, STAR_MIN, STAR_MAX, DEFAULTS } from './seed-input.js';
import { scanRange, emptyWish, activeRows, wishActive, hasRare, raresOf, isO, isBlueGiant, RARES, RARE_ITEM } from './seed-scan.js';
import { BIRTH_PLANETS } from './seed-birth.js';
import { tracker, catchErrors } from './telemetry.js';
import { version } from '../../package.json';

catchErrors('seed', version); // 页面脚本出错也报（jserror）

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const DL = /^zh/.test(window.dsphcLang ?? 'zh') ? 'zh' : 'en'; // 繁体用中文的星名、物品名（页面再按字形转）
// 星名不让整页翻（data-i18n="off"）：繁体的这里自己按字形转（语言包在页面脚本前面载入）
const HANT = window.dsphcLang === 'zh-hant' && window.dsphcPacks?.['zh-hant']?.convert ? makeConverter(window.dsphcPacks['zh-hant'].convert) : null;
const ly = (d) => `${d.toFixed(1)} 光年`;
const starName = (s) => {
  const n = (DL === 'zh' ? s.nameZh : s.nameEn) || s.nameEn;
  return HANT ? HANT(n) : n;
};

// ---------- 颜色、色块 ----------
const KIND_COLOR = {
  O: '#7fb0ff', B: '#a8c8ff', A: '#e4ecff', F: '#fff2cf', G: '#ffd76a', K: '#ffad5a', M: '#ff7f61',
  redGiant: '#ff7f61', yellowGiant: '#ffd76a', whiteGiant: '#e4ecff', blueGiant: '#6c9cff',
  whiteDwarf: '#ffffff', neutronStar: '#bf9bff', blackHole: '#0b1622',
};
const ITEM_COLOR = { 1011: '#5cc3df', 1012: '#3f6fd1', 1013: '#86c257', 1117: '#d9679f', 1014: '#9d84ea', 1015: '#3aae8c', 1016: '#d6504c', 1116: '#d4a72c', 1120: '#cfd8e3', 1121: '#9fb3c8' };
/** 珍奇的短名（玩家平时的叫法） */
const SHORT = { 8: '可燃冰', 9: '金伯利', 10: '分形', 11: '有机', 12: '光栅', 13: '刺笋', 14: '单极', 15: '硫酸' };
const tile = (id, cls = '') => `<i class="rt${cls ? ` ${cls}` : ''}" style="--c:${ITEM_COLOR[id] ?? '#888'}" aria-hidden="true"></i>`;
const dotKind = (k) => `<i class="sd" aria-hidden="true">${starIcon(k, 10)}</i>`;
const dotOf = (s) => dotKind(starKind(s));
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
function glyphSvg(p, r, x = 0, y = 0) {
  const t = GLYPH[p.theme] ?? { b: '#999' };
  const small = r < 8;
  let s = `<circle r="10" fill="${t.b}"/>`;
  for (const [c, d, minor] of t.f ?? []) if (!(small && minor)) s += `<path d="${d}" fill="${c}"/>`;
  for (const [c, d, minor] of t.k ?? []) if (!(small && minor)) s += `<path d="${d}" fill="none" stroke="${c}" stroke-width="${STROKE}" stroke-linecap="round" stroke-linejoin="round"/>`;
  return `<g transform="translate(${g2(x)} ${g2(y)}) scale(${g2(r / 10)})">${s}</g>`;
}
/** 右栏的行星小图：和星图同一个位置加一块高光，外面一圈淡边（浅色的星球在白卡片上也有轮廓） */
function planetGlyph(p) {
  const r = p.type === 5 ? 10.5 : 9;
  const [hx, hy] = [g2(12 - r * 0.32), g2(11 - r * 0.36)];
  return `<svg class="pg" viewBox="0 0 24 22" aria-hidden="true">${glyphSvg(p, r, 12, 11)}<circle class="rim" cx="12" cy="11" r="${r}"/><ellipse class="shine" cx="${hx}" cy="${hy}" rx="${g2(r * 0.34)}" ry="${g2(r * 0.22)}" transform="rotate(-35 ${hx} ${hy})"/></svg>`;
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
const GIANT_STAR = {
  redGiant: { o: '#ffc6b6', c: '#ff8f74', b: '#f25a44', s: '#cf3f2e' },
  yellowGiant: { o: '#fff0bb', c: '#ffd66a', b: '#ffbf2a', s: '#ec9a17' },
  whiteGiant: { o: '#e6edff', c: '#bfd0fb', b: '#f4f7ff', s: '#d3def9' },
  blueGiant: { o: '#c4d9ff', c: '#86adff', b: '#4a82f4', s: '#2f63d6' },
};
/** 巨星本体上的深色斑（本体按半径 10 画）：左下一大块、右边一块，完整档再加一小块 */
const giantSpot = (tier) => blob([[-6.4, 0.2], [-1.6, 0.6], [-0.6, 5.6], [-5.2, 6.6]]) + (tier ? dot(4.6, -0.6, 2.2) : '') + (tier > 1 ? dot(2.6, 5.4, 1.5) : '');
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
function starSvg(k, r, { tier = r < 7 ? 0 : r < 12 ? 1 : 2, edge: ew = 0, shine = tier > 0 } = {}) {
  const { s, out, br } = starParts(k, tier);
  const e = (ew * 10) / r;
  const ol = ew ? `<g class="ol" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round">${out.map(([d, w]) => `<path d="${d}" stroke-width="${g2(w + 2 * e)}"${w ? '' : ' fill="currentColor"'}/>`).join('')}</g>` : '';
  const [hx, hy] = [g2(-br * 0.32), g2(-br * 0.36)];
  const hl = shine && br ? `<ellipse class="shine" cx="${hx}" cy="${hy}" rx="${g2(br * 0.34)}" ry="${g2(br * 0.22)}" transform="rotate(-35 ${hx} ${hy})"/>` : '';
  return `<g transform="scale(${g2(r / 10)})">${ol}${s}${hl}</g>`;
}
/** 1 光年中间那颗多大（连光圈的半径）：主序星从 O 到 M 变小，巨星最大，白矮星最小；画的时候放大 SUN_K 倍（至少比最大的星球大一点）再乘星球的大小系数 */
const SUN_R = { O: 20, B: 19, A: 18, F: 18, G: 17, K: 16, M: 15, redGiant: 23, yellowGiant: 23, whiteGiant: 23, blueGiant: 23, whiteDwarf: 14, neutronStar: 17, blackHole: 20 };
const SUN_K = 1.2;
/** 1 光年里转一圈多少秒：最里面的行星 75 秒，外面的照游戏里的周期比例变慢，超过 4 分钟以后慢慢压住、最慢不到 7.5 分钟（快慢顺序不变） */
const planetLap = (ratio) => {
  const x = 75 * ratio;
  return x <= 240 ? x : 450 - 210 * Math.exp(-(x - 240) / 210);
};
/** 卫星一圈 20 到 60 秒：游戏里周期长的慢 */
const moonLap = (period) => Math.min(60, Math.max(20, 20 * (period / 900) ** 0.66));
/** HTML 里的恒星图标（图例、格子、列表、右栏标题）：px 是格子多大，按它挑档 */
const starIcon = (k, px) => `<svg viewBox="-10.5 -10.5 21 21" aria-hidden="true">${starSvg(k, 10, { tier: px < 15 ? 0 : 1, edge: (0.8 * 21) / px })}</svg>`;
const rareName = (v) => itemName(RARE_ITEM[v], DL);
/** 每种珍奇最近在哪：[{ vein, star }]，star 可能是母星系，没有就 null */
function nearestRares(g) {
  const order = g.stars.slice().sort((a, b) => a.distance - b.distance);
  return RARES.map((vein) => ({ vein, star: order.find((s) => s.planets.some((p) => hasRare(p, vein))) ?? null }));
}
const tagsOf = (p) => [p.tidalLock === '1:1' ? '潮汐锁定' : p.tidalLock ? `${p.tidalLock} 共振` : null, p.laySide ? '横躺' : null, p.reverseRotation ? '反向自转' : null].filter(Boolean);

// ---------- 状态 ----------
const state = { seed: 0, starCount: DEFAULTS.starCount, resource: DEFAULTS.resource, g: null, sel: 0 };
const wish = emptyWish();
wish.planets = [{ theme: 0, tidal: false }, { theme: 0, tidal: false }];

// ---------- 左栏的下拉 ----------
$('stars').innerHTML = Array.from({ length: STAR_MAX - STAR_MIN + 1 }, (_, i) => STAR_MAX - i)
  .map((n) => `<option value="${n}">${n}</option>`)
  .join('');
$('res').innerHTML = RESOURCE_OPTIONS.map((r) => `<option value="${r}">${r <= 0.1 ? '极少' : r >= 100 ? '无限' : `${r} 倍`}</option>`).join('');
function syncControls() {
  $('stars').value = String(state.starCount);
  $('res').value = String(state.resource);
}

// ---------- 算一个星区、写右边 ----------
function compute(keepSel = false) {
  const t0 = performance.now();
  state.g = createGalaxy({ seed: state.seed, starCount: state.starCount, resourceMultiplier: state.resource });
  for (const s of state.g.stars) s.rares = raresOf(s);
  if (!keepSel || !state.g.stars[state.sel]) state.sel = 0;
  const ms = performance.now() - t0;
  if (!keepSel) rareFocus = null;
  map.setRares(mapRares, rareFocus);
  map.setGalaxy(state.g, state.sel, keepSel);
  renderAll();
  history.replaceState(null, '', `#${formatHash(state)}`);
}
function renderAll() {
  renderSummary();
  renderStar();
  renderNearest();
  renderResults();
}

/** 右栏下面那张卡片的标题：几种珍奇都在多远内（一种都没有时写整个星区没有） */
function renderSummary() {
  const rares = nearestRares(state.g);
  const got = rares.filter((r) => r.star);
  let mk;
  let text;
  if (got.length) {
    const far = got.reduce((a, r) => (r.star.distance > a.star.distance ? r : a));
    mk = `<i class="mk-all">${[8, 10, 11, 14].map((v) => tile(RARE_ITEM[v])).join('')}</i>`; // 四种珍奇的色块拼成一格
    text = !far.star.index ? `${got.length} 种珍奇都在母星系` : got.length === rares.length ? `${got.length} 种珍奇都在 ${ly(far.star.distance)}内` : `${got.length} 种珍奇在 ${ly(far.star.distance)}内`;
  } else {
    mk = tile(RARE_ITEM[rares[0].vein], 'big dim');
    text = `整个星区没有${rares.map((r) => rareName(r.vein)).join('、')}`;
  }
  $('sum-mk').innerHTML = mk;
  $('sum-text').textContent = text;
}
/** 记在这个浏览器里的开关（存不了就只管这一页） */
function loadFlag(key, dflt) {
  try {
    const v = localStorage.getItem(key);
    return v == null ? dflt : v === '1';
  } catch {
    return dflt;
  }
}
function saveFlag(key, on) {
  try {
    localStorage.setItem(key, on ? '1' : '0');
  } catch {
    /* 存不了就只管这一页 */
  }
}
// 选中恒星那张卡片：点标题收起、展开，默认展开
const STAR_OPEN = 'dsphc-seed-star-open';
function showStar(open) {
  $('star-head').setAttribute('aria-expanded', String(open));
  $('star-body').hidden = !open;
}
showStar(loadFlag(STAR_OPEN, true));
$('star-head').addEventListener('click', () => {
  const open = $('star-body').hidden;
  showStar(open);
  saveFlag(STAR_OPEN, open);
});

/** 行星按轨道排，卫星跟在它绕的那颗后面 */
function planetOrder(s) {
  const roots = s.planets.filter((p) => !(p.orbitAround > 0)).sort((a, b) => a.orbitIndex - b.orbitIndex);
  const out = roots.flatMap((p) => [p, ...s.planets.filter((q) => q.orbitAround > 0 && q.orbitAroundId === p.id).sort((a, b) => a.orbitIndex - b.orbitIndex)]);
  for (const p of s.planets) if (!out.includes(p)) out.push(p);
  return out;
}
function renderStar() {
  const s = state.g.stars[state.sel];
  const k = starKind(s);
  $('star-dot').innerHTML = starIcon(k, 22);
  $('star-name').textContent = starName(s);
  const chips = [starKindName(s, DL), s.index ? ly(s.distance) : '母星', `光度 ${Number(s.dysonLumino.toFixed(2))}`];
  $('star-chips').innerHTML = chips.map((c) => `<span class="chip">${esc(c)}</span>`).join('');
  $('planets').innerHTML = planetOrder(s)
    .map((p) => {
      const moon = p.orbitAround > 0;
      const chips = [];
      if (p.birth) chips.push('<span class="chip home">母星</span>');
      for (const t of tagsOf(p)) chips.push(`<span class="chip ${t === '潮汐锁定' ? 'lock' : 'tag'}">${esc(t)}</span>`);
      for (const v of RARES) if (hasRare(p, v) && !(v === 8 && p.type === 5)) chips.push(`<span class="chip res">${tile(RARE_ITEM[v])}<span>${esc(SHORT[v])}</span></span>`); // 冰巨星的可燃冰写在气体里
      for (const id of p.gasItems) chips.push(`<span class="chip res">${tile(id)}<span>${esc(itemName(id, DL))}</span></span>`);
      return `<li class="pl${moon ? ' moon' : ''}${p.birth ? ' home' : ''}">${planetGlyph(p)}<div class="pl-main"><b class="pl-name">${esc(themeName(p.theme, DL))}</b>${chips.length ? `<div class="chips">${chips.join('')}</div>` : ''}</div></li>`;
    })
    .join('');
}

const SPECIAL = [
  ['O 星', isO],
  ['蓝巨星', isBlueGiant],
  ['黑洞', (s) => s.type === 4],
  ['中子星', (s) => s.type === 3],
  ['白矮星', (s) => s.type === 2],
];
function renderNearest() {
  const g = state.g;
  const row = (star, mk, label, d, home, vein) =>
    star
      ? `<li><button type="button" data-star="${star.index}"${vein ? ` data-vein="${vein}" aria-pressed="${vein === rareFocus}"` : ''}><span class="mk">${mk}</span><span>${esc(label)}</span><span class="who" data-i18n="off">${home ? '' : esc(starName(star))}</span><span class="d${home ? ' home' : ''}">${esc(d)}</span></button></li>`
      : `<li><span class="row"><span class="mk"></span><span>${esc(label)}</span><span class="who"></span><span class="d">没有</span></span></li>`;
  $('near-stars').innerHTML = SPECIAL.map(([label, pred]) => {
    const s = nearestStar(g, pred);
    return row(s, s ? dotOf(s) : '', label, s ? ly(s.distance) : '');
  }).join('');
  $('near-rares').innerHTML = nearestRares(g)
    .map(({ vein, star }) => row(star, tile(RARE_ITEM[vein]), SHORT[vein], star ? (star.index ? ly(star.distance) : '母星系') : '', star?.index === 0, vein))
    .join('');
}

/** 选中一颗星：星图上圈出来、上面卡片换成它（卡片变高变矮免不了，页面不自己滚、焦点不动） */
function select(i, reveal = true) {
  if (!state.g?.stars[i] || i === state.sel) return;
  state.sel = i;
  map.select(i, reveal);
  renderStar();
}
// 点某类恒星那一行：选中最近的那颗；点某种珍奇那一行：只在星图上亮出这种珍奇，不换选中的星
for (const id of ['near-stars', 'near-rares']) {
  $(id).addEventListener('click', (e) => {
    const b = e.target.closest('[data-star]');
    if (!b) return;
    if (b.dataset.vein) setRareFocus(rareFocus === Number(b.dataset.vein) ? null : Number(b.dataset.vein));
    else select(Number(b.dataset.star));
  });
}

// ---------- 星图上的珍奇色块 ----------
// 「珍奇」开关管每颗星名字后面那排色块显不显示（1 光年管行星名字下面的）；关着时选中的那颗照旧显示自己的。
// 看得近（星系里面，或看得见的半径不超过 10 光年）自动打开，看得远自动关上：缩放跨过 10 光年时照这个来，手点的管到下一次跨过。
// 点右栏某种珍奇那一行：星图上有这种珍奇的星都只显示这一种（开关开着也一样）；再点这一行、按 Esc、点星图那张卡片和这一列以外的地方，或者点开关，就取消。
let mapRares = false;
let rareFocus = null;
function syncRares() {
  $('rare-tog').setAttribute('aria-pressed', String(mapRares));
  for (const b of $('near-rares').querySelectorAll('[data-vein]')) b.setAttribute('aria-pressed', String(Number(b.dataset.vein) === rareFocus));
  map.setRares(mapRares, rareFocus);
}
function setRareFocus(v) {
  if (v === rareFocus) return;
  rareFocus = v;
  syncRares();
}
$('rare-tog').addEventListener('click', () => {
  mapRares = !mapRares;
  rareFocus = null;
  syncRares();
});
/** 星图看的远近跨过 10 光年：近的打开珍奇色块，远的关上 */
function autoRares(near) {
  if (near === mapRares) return;
  mapRares = near;
  syncRares();
}
// 「连线」开关管星区里画不画星座线（默认画，记在这个浏览器里）
const MAP_CONS = 'dsphc-seed-map-cons';
let mapCons = loadFlag(MAP_CONS, true);
function syncCons() {
  $('con-tog').setAttribute('aria-pressed', String(mapCons));
  map.setCons(mapCons);
}
$('con-tog').addEventListener('click', () => {
  mapCons = !mapCons;
  saveFlag(MAP_CONS, mapCons);
  syncCons();
});
document.addEventListener('click', (e) => {
  if (rareFocus != null && !e.target.closest?.('#map-box, #near-rares')) setRareFocus(null);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') setRareFocus(null);
});

// ---------- 星图 ----------
const LEGEND = [
  ['O', 'O 型'],
  ['blueGiant', '蓝巨星'],
  ['A', 'A/F 型'],
  ['G', 'G 型'],
  ['K', 'K 型'],
  ['M', 'M 型'],
  ['whiteDwarf', '白矮星'],
  ['neutronStar', '中子星'],
  ['blackHole', '黑洞'],
];
$('legend').innerHTML =
  `<div class="lg-row">${LEGEND.map(([k, t]) => `<span>${dotKind(k)}${t}</span>`).join('')}</div>` +
  `<div class="lg-row">${RARES.map((v) => `<span>${tile(RARE_ITEM[v])}${esc(rareName(v))}</span>`).join('')}</div>`;

/** 星在星图上的位置（光年）：朝着从上往下看的方向，离母星的远近照真实距离 */
function planeXY(s) {
  const [x, , z] = s.position;
  const rho = Math.hypot(x, z);
  return rho > 1e-9 ? [(x / rho) * s.distance, (z / rho) * s.distance] : [0, 0];
}
/** 两条线段在中间相交（共用一头不算） */
function segCross(a, b, c, d) {
  const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return o(c, d, a) * o(c, d, b) < 0 && o(a, b, c) * o(a, b, d) < 0;
}
/**
 * 星座线：按真实三维距离从近到远试每一对星，够近（不超过最近邻距离中位数的 1.8 倍）才连；
 * 一颗星最多三条线且两头不能都已经有两条，不连成圈，一组最多 7 颗，在星图上和已有的线交叉就不连。
 * 同一个种子永远一样（距离相同按编号排）。返回 [i, j, 光年]。
 */
function constellations(stars) {
  const n = stars.length;
  if (n < 2) return [];
  const P = stars.map((s) => s.position);
  const xy = stars.map(planeXY);
  const dist = (i, j) => Math.hypot(P[i][0] - P[j][0], P[i][1] - P[j][1], P[i][2] - P[j][2]);
  const pairs = [];
  const nn = new Array(n).fill(Infinity);
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      const d = dist(i, j);
      pairs.push([i, j, d]);
      nn[i] = Math.min(nn[i], d);
      nn[j] = Math.min(nn[j], d);
    }
  const cut = nn.sort((a, b) => a - b)[n >> 1] * 1.8;
  pairs.sort((a, b) => a[2] - b[2] || a[0] - b[0] || a[1] - b[1]);
  const root = stars.map((_, i) => i);
  const size = new Array(n).fill(1);
  const deg = new Array(n).fill(0);
  const find = (i) => (root[i] === i ? i : (root[i] = find(root[i])));
  const edges = [];
  for (const e of pairs) {
    const [i, j, d] = e;
    if (d > cut) break;
    if (deg[i] >= 3 || deg[j] >= 3 || (deg[i] >= 2 && deg[j] >= 2)) continue;
    const a = find(i);
    const b = find(j);
    if (a === b || size[a] + size[b] > 7) continue;
    if (edges.some(([p, q]) => p !== i && p !== j && q !== i && q !== j && segCross(xy[i], xy[j], xy[p], xy[q]))) continue;
    root[a] = b;
    size[b] += size[a];
    deg[i]++;
    deg[j]++;
    edges.push(e);
  }
  return edges;
}

/**
 * 星图：星区是从上往下看的，离母星的远近按真实距离画（6、12 光年两个圈就是那么远）；一直缩放下去，样子跟着看得见的半径渐变：
 * 近处像 6 光年（光晕全），中间像 12 光年（光晕淡），远处像全宇宙（星点很小、没有光晕）；6 光年、12 光年、全宇宙三个按钮是跳到那个远近。
 * 放大到头再往里推，进到对着的那颗星的星系里面（1 光年）：行星按轨道顺序等距排开（示意，不按真实远近、星球画大），卫星绕着它的行星，
 * 从游戏里的轨道相位起慢慢转（减少动效时不转）；在里面缩小到头再往外推，退回星区。
 * 字和星点不跟着缩放：每次挪动、缩放重新算位置，名字放不下的按先后让位（母星、选中的、O 星和蓝巨星（和右栏点了的那种珍奇的星）、黑洞中子星白矮星、有珍奇的、其余；同一档近的先）。
 */
function createStarMap({ box, svg, labels, title, onSelect, onZoom, onRange }) {
  let g = null;
  let sel = 0;
  let sysOn = false; // 在星系里面（1 光年）
  let tab = '12'; // 亮着的那个按钮：星系里面是 1，星区里按看得见的半径定
  let preset = '12'; // 视野正好是这个按钮的样子（挪动、缩放过就是 null）；星图大小变了照它摆回去
  let W = 1;
  let H = 1;
  let raf = 0;
  let zoomShown = null;
  let nearShown = null; // 上一帧看得近不近（星系里面，或看得见的半径不超过 10 光年），跨过时照远近重新定珍奇开不开
  let tween = null; // 点按钮时视野慢慢挪过去：{ a: 起点, b: 终点, t0, dur }
  let push = 0; // 缩放到头以后还往里（正）或往外（负）推了多少（对数），攒够了进出星系
  // 1 光年转动：只在 1 光年、页面在前台、星图在屏幕上、没设减少动效时一帧一帧画；clock 是这个星系转了几秒（停着的时候不走）
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let onScreen = true;
  let clock = 0;
  let clockKey = '';
  let last = 0;
  const spinning = () => sysOn && !!sys && !still.matches && onScreen && document.visibilityState === 'visible';
  const view = { cx: 0, cy: 0, k: 1 };
  // 星区
  let nodes = [];
  let order = [];
  let rings = [];
  let cons = [];
  let conG = null;
  let conPaths = [];
  let consOn = true;
  let homeGlow = null;
  let homeRing = null;
  let selRing = null;
  let glowAt = '';
  let dimAt = '';
  // 1 光年
  let sys = null;
  // 名字后面的珍奇色块：all 每颗星都显示，focus 只显示这一种（有它的星都显示）
  let rareAll = false;
  let rareOnly = null;

  const iconKind = (k) => k === 'whiteDwarf' || k === 'neutronStar' || k === 'blackHole'; // 这三种画自己的小图，别的画圆豆
  const dotR = (s) => (starKind(s) === 'blackHole' ? 7 : 5.5 + Math.min(s.dysonLumino, 3.2) * 1.1) * (iconKind(starKind(s)) ? 1.2 : 1) * 0.85; // 亮的大一点，差得不多；小图带光芒、吸积盘，画大一点
  const ds = () => Math.min(1, Math.max(0.6, Math.min(W, H) / 640)); // 星图小（手机）时星点跟着缩小
  const half = () => Math.min(W, H) / 2;
  /** 按 R（光年）从 a 到 b 渐变：a 以内 0，b 以外 1，中间按对数平滑过渡（每格滚轮变得一样多） */
  const ramp = (a, b, R) => {
    const t = Math.min(1, Math.max(0, Math.log(R / a) / Math.log(b / a)));
    return t * t * (3 - 2 * t);
  };
  // 看得见的半径：放大到 R_MIN 为止，再往里推 PUSH 倍进星系；星系里缩小到头再往外推 PUSH 倍，退回星区落在 R_OUT
  const R_MIN = 2.2;
  const R_OUT = 3;
  const PUSH = Math.log(1.35);
  const SYS_ZOOM = 800; // 缩放比例：星区里 12 光年那样是 100%，星系里面接着往上数，刚进去是 800%
  /** 全宇宙那样的星点半径：都画很小，巨星、O 星大一点，白矮星、中子星、黑洞的小图还认得出来 */
  const miniR = (s) => {
    const k = starKind(s);
    if (k === 'O' || GIANT_STAR[k]) return 5;
    if (iconKind(k)) return k === 'blackHole' ? 5.5 : 5;
    return 2.5 + Math.min(s.dysonLumino, 3.2) * 0.3;
  };
  function fitView(m) {
    if (m === '1') return { cx: 0, cy: 6, k: 1 };
    if (m === '6' || m === '12') return { cx: 0, cy: 0, k: Math.max(0.5, (Math.min(W, H) / 2 - 26) / Number(m)) };
    const b = [-13, -13, 13, 13];
    for (const n of nodes) {
      b[0] = Math.min(b[0], n.wx - 1);
      b[1] = Math.min(b[1], n.wy - 1);
      b[2] = Math.max(b[2], n.wx + 1);
      b[3] = Math.max(b[3], n.wy + 1);
    }
    const k = Math.max(0.5, Math.min((W - 140) / (b[2] - b[0]), (H - 32) / (b[3] - b[1]))); // 两边给名字留地方
    return { cx: (b[0] + b[2]) / 2, cy: (b[1] + b[3]) / 2, k };
  }
  const kRange = () => (sysOn ? [0.5, 6] : [Math.min(fitView('all').k, fitView('12').k) * 0.6, half() / R_MIN]);
  /** 现在该亮哪个按钮：星系里面是 1；星区里 R 不超过 9 是 6 光年，不超过 18 是 12 光年，再远是全宇宙（分界夹在两档之间，点了哪个就亮哪个） */
  function tabOf() {
    if (sysOn) return '1';
    const R = half() / view.k;
    const [r6, r12, ra] = ['6', '12', 'all'].map((m) => half() / fitView(m).k);
    if (R <= Math.min(9, Math.sqrt(r6 * r12))) return '6';
    return R <= Math.min(18, Math.sqrt(r12 * Math.max(ra, r12))) ? '12' : 'all';
  }
  function fit(m = sysOn ? '1' : tab) {
    tween = null;
    push = 0;
    Object.assign(view, fitView(m));
    preset = m;
    redraw();
  }
  /** 视野慢慢挪到某个按钮的样子（约 0.3 秒，先快后慢；减少动效时直接跳过去） */
  function animateTo(m) {
    push = 0;
    preset = m;
    if (still.matches) return fit(m);
    tween = { a: { ...view }, b: fitView(m), t0: performance.now(), dur: 300 };
    redraw();
  }
  /** 动画里的视野：缩放按对数走，屏幕上有一点始终不动（起点、终点一样大时中心直接平移） */
  function tweenView({ a, b }, e) {
    const k = Math.exp(Math.log(a.k) + Math.log(b.k / a.k) * e);
    if (Math.abs(Math.log(b.k / a.k)) < 0.02) return { k, cx: a.cx + (b.cx - a.cx) * e, cy: a.cy + (b.cy - a.cy) * e };
    const px = (a.cx * a.k - b.cx * b.k) / (a.k - b.k);
    const py = (a.cy * a.k - b.cy * b.k) / (a.k - b.k);
    return { k, cx: px - ((px - a.cx) * a.k) / k, cy: py - ((py - a.cy) * a.k) / k };
  }
  function redraw() {
    if (!raf) raf = requestAnimationFrame(frame);
  }
  /** 一帧：视野在动、或者转着的时候接着要下一帧（转的时间一帧最多算 0.1 秒，卡了不跳） */
  function frame(now) {
    raf = 0;
    if (tween) {
      const t = Math.min(1, Math.max(0, (now - tween.t0) / tween.dur));
      Object.assign(view, tweenView(tween, 1 - (1 - t) ** 3));
      if (t >= 1) {
        Object.assign(view, tween.b);
        tween = null;
      }
    }
    if (spinning()) {
      if (last) clock += Math.min(now - last, 100) / 1000;
      last = now;
      raf = requestAnimationFrame(frame);
    } else last = 0;
    if (tween && !raf) raf = requestAnimationFrame(frame);
    draw(now);
  }
  const wake = () => spinning() && redraw();
  // 背景星（同游戏里的星，深浅色都有）：两组，固定的种子各撒各的（位置是百分比），每组大约 6500 平方像素一颗、最多 95 颗；
  // 两组轮流亮（样式里每组 24 秒一轮：亮 10 秒、2 秒换到另一组），减少动效时只亮第一组；星图大小变了只增减颗数
  const dust = document.createElement('div');
  dust.className = 'dust';
  dust.setAttribute('aria-hidden', 'true');
  const dustGroups = [document.createElement('div'), document.createElement('div')];
  dust.append(...dustGroups);
  box.prepend(dust);
  let dustN = -1;
  const TINTS = ['188 212 255', '255 255 255', '255 226 168', '207 224 255', '255 208 176']; // 柔光的颜色：淡蓝、白、淡金、浅蓝、淡橙
  function sprinkle() {
    const n = Math.min(95, Math.round((W * H) / 6500));
    if (n === dustN) return;
    dustN = n;
    [0x5eed, 0x51a7].forEach((seed, gi) => {
      let s = seed;
      const rnd = () => {
        s = (s + 0x6d2b79f5) | 0;
        let t = Math.imul(s ^ (s >>> 15), 1 | s);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
      let html = '';
      for (let i = 0; i < n; i++) {
        const [x, y, big, c, h, tint, lo, d, t] = [rnd() * 100, rnd() * 100, rnd() < 0.3, 1 + rnd() * 0.3, 4 + rnd() * 1.5, TINTS[Math.floor(rnd() * TINTS.length)], 0.3 + rnd() * 0.15, 3 + rnd() * 4, rnd()];
        html += `<i style="left:${x.toFixed(2)}%;top:${y.toFixed(2)}%;--c:${(big ? 1.6 : c).toFixed(2)}px;--h:${(big ? 7 : h).toFixed(2)}px;--t:${tint};--lo:${lo.toFixed(2)};animation-duration:${d.toFixed(2)}s;animation-delay:${(-t * d).toFixed(2)}s"></i>`;
      }
      dustGroups[gi].innerHTML = html;
    });
  }
  function measure() {
    const r = box.getBoundingClientRect();
    W = Math.max(1, r.width);
    H = Math.max(1, r.height);
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    sprinkle();
  }
  /** 名字写进去以后量大小（外语页先翻完再量）；星区里再量一遍只有名字的样子（w0、h0），带色块放不下时退成它 */
  function measureLabels(list, bare = false) {
    window.dsphcFlush?.();
    for (const n of list) {
      n.w = n.lab.offsetWidth;
      n.h = n.lab.offsetHeight;
    }
    if (!bare) return;
    for (const n of list) n.lab.classList.add('bare');
    for (const n of list) {
      n.w0 = n.lab.offsetWidth;
      n.h0 = n.lab.offsetHeight;
    }
    for (const n of list) n.lab.classList.remove('bare');
  }
  const f1 = (x) => x.toFixed(1);
  /** 圆豆：平涂一个圆、白边、左上一个小高光 */
  const bean = (r, c, cls = 'bean') => {
    const [hx, hy] = [f1(-r * 0.32), f1(-r * 0.36)];
    return `<circle class="${cls}" r="${f1(r)}"${c ? ` fill="${c}"` : ''}/><ellipse class="shine" cx="${hx}" cy="${hy}" rx="${f1(r * 0.34)}" ry="${f1(r * 0.22)}" transform="rotate(-35 ${hx} ${hy})"/>`;
  };

  // ----- 星区 -----
  function rank(n) {
    const s = n.s;
    if (s.index === 0) return 0;
    if (s.index === sel) return 1;
    if (rareOnly != null && s.rares.includes(rareOnly)) return 2;
    const k = starKind(s);
    if (k === 'O' || k === 'blueGiant') return 2;
    if (k === 'blackHole' || k === 'neutronStar' || k === 'whiteDwarf') return 3;
    if (s.rares.length) return 4;
    return 5;
  }
  const sortOrder = () => {
    order = nodes.slice().sort((a, b) => rank(a) - rank(b) || a.s.distance - b.s.distance);
  };
  function buildGalaxy() {
    nodes = g.stars.map((s) => {
      const [x, , z] = s.position;
      const rho = Math.hypot(x, z);
      const wx = rho > 1e-9 ? (x / rho) * s.distance : 0;
      const wy = rho > 1e-9 ? (z / rho) * s.distance : 0;
      return { s, wx, wy, r: dotR(s), sx: 0, sy: 0, rr: 0, fa: 0, faAt: '', lab: null, w: 0, h: 0, w0: 0, h0: 0, ics: 0, el: null };
    });
    const stars = nodes
      .map((n) => {
        const k = starKind(n.s);
        const c = KIND_COLOR[k];
        const t = `<title>${esc(starName(n.s))} · ${esc(starKindName(n.s, DL))}${n.s.index ? ` · ${ly(n.s.distance)}` : ''}</title>`;
        // 白矮星、中子星、黑洞画自己的小图；别的是圆豆，巨星在白边里面多一块深色斑
        if (iconKind(k)) return `<g><circle class="glow" r="${f1(n.r * 1.85)}" fill="${k === 'blackHole' ? '#ff9a45' : c}"/>${starSvg(k, n.r, { tier: 0, shine: true })}${t}</g>`;
        const b = bean(n.r, c);
        const gi = GIANT_STAR[k];
        const spot = gi ? `<path d="${giantSpot(0)}" fill="${gi.s}" transform="scale(${f1(n.r / 10)})"/>` : '';
        return `<g><circle class="glow" r="${f1(n.r * 2.2)}" fill="${c}"/>${b.replace('/><ellipse', `/>${spot}<ellipse`)}${t}</g>`;
      })
      .join('');
    // 星座线一个种子只算一次
    if (conG !== g) {
      conG = g;
      cons = constellations(g.stars);
    }
    svg.innerHTML =
      '<circle class="ring"/><circle class="ring"/><text class="ring-t">6 光年</text><text class="ring-t">12 光年</text>' +
      `<g class="cons">${cons.map(() => '<path class="con"/>').join('')}</g>` +
      `<circle class="glow" r="18" fill="${KIND_COLOR.G}"/><g class="stars">${stars}</g><circle class="home-ring"/><circle class="sel-ring"/>`;
    const c = svg.children;
    rings = [
      [c[0], c[2], 6],
      [c[1], c[3], 12],
    ];
    conPaths = [...c[4].children].map((el) => ({ el, d: '', fa: '' }));
    homeGlow = c[5];
    homeRing = svg.querySelector('.home-ring');
    selRing = svg.querySelector('.sel-ring');
    glowAt = '';
    const groups = svg.querySelector('.stars').children;
    nodes.forEach((n, i) => (n.el = groups[i]));
    labels.innerHTML = nodes.map((n) => `<div class="lab off${n.s.index ? '' : ' home'}" data-i="${n.s.index}"></div>`).join('');
    nodes.forEach((n, i) => (n.lab = labels.children[i]));
    relabel();
    title.hidden = true;
  }
  const icsOf = (s) => (rareOnly != null ? s.rares.filter((v) => v === rareOnly) : rareAll || s.index === sel ? s.rares : []);
  /** 名字和后面的色块重写一遍、量一遍（色块多少变了，名字占的地方跟着变）；超过 4 个色块就挤紧一点，还是一排 */
  function relabel() {
    for (const n of nodes) {
      const s = n.s;
      const vs = icsOf(s);
      n.ics = vs.length;
      n.lab.classList.toggle('picked', s.index === sel);
      n.lab.classList.remove('bare');
      n.lab.innerHTML = `<b data-i18n="off">${esc(starName(s))}</b>${vs.length ? `<span class="ics${vs.length > 4 ? ' many' : ''}">${vs.map((v) => tile(RARE_ITEM[v])).join('')}</span>` : ''}`;
    }
    measureLabels(nodes, true);
    sortOrder();
  }
  const overlap = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
  const near = (a, b) => a[0] < b[2] + 4 && b[0] < a[2] + 4 && a[1] < b[3] + 2 && b[1] < a[3] + 2; // 两个名字之间留一点缝
  /** 线段 [x1, y1, x2, y2] 穿过框 [l, t, r, b]（框缩进 2 像素，擦个边不算） */
  function segHits([x1, y1, x2, y2], [l, t, r, b]) {
    [l, t, r, b] = [l + 2, t + 2, r - 2, b - 2];
    let u0 = 0;
    let u1 = 1;
    const dx = x2 - x1;
    const dy = y2 - y1;
    for (const [p, q] of [[-dx, x1 - l], [dx, r - x1], [-dy, y1 - t], [dy, b - y1]]) {
      if (p === 0) {
        if (q < 0) return false;
      } else {
        const u = q / p;
        if (p < 0) u0 = Math.max(u0, u);
        else u1 = Math.min(u1, u);
        if (u0 > u1) return false;
      }
    }
    return true;
  }
  /**
   * 星区的样子跟着看得见的半径 R（光年）渐变，缩放时不跳：
   * 光晕 R ≤ 7 全（0.2），到 13 淡到 0.07，14.5 以后渐渐没有，20 以外没有；星点 14.5 以内照常，到 20 渐渐变成全宇宙那样的小点；背景星同一段淡到 0.55。
   * 远处的星画小、画淡（fa 从 0 到 1）：R 到 9 左右以内 6.5 光年以外的算远，9 到 18 左右 12.5 光年以外的算远，再远都不算；交界处渐变（8~10、16~20）。
   */
  function look(R) {
    const tiny = ramp(14.5, 20, R);
    return { tiny, glow: R <= 13 ? 0.2 - 0.13 * ramp(7, 13, R) : 0.07 * (1 - tiny), w6: 1 - ramp(8, 10, R), w12: 1 - ramp(16, 20, R) };
  }
  function drawGalaxy(ox, oy, k) {
    const { tiny, glow, w6, w12 } = look(half() / k);
    const ga = glow.toFixed(3);
    if (ga !== glowAt) svg.style.setProperty('--glow', (glowAt = ga));
    const dim = tiny > 0 ? (1 - 0.45 * tiny).toFixed(3) : '';
    if (dim !== dimAt) dust.style.opacity = dimAt = dim;
    const obstacles = [];
    const ringBoxes = [];
    for (const [c, t, r] of rings) {
      const rr = r * k;
      const show = rr <= Math.max(W, H);
      c.style.display = show ? '' : 'none';
      c.setAttribute('cx', ox.toFixed(1));
      c.setAttribute('cy', oy.toFixed(1));
      c.setAttribute('r', rr.toFixed(1));
      const ty = oy - rr + 4; // 字压在圈上，字底下描一圈纸色把圈断开
      t.setAttribute('x', ox.toFixed(1));
      t.setAttribute('y', ty.toFixed(1));
      if (show && rr < Math.min(W, H)) ringBoxes.push([ox - 22, ty - 11, ox + 22, ty + 3, t]);
      else t.style.display = 'none';
    }
    const f0 = ds();
    for (const n of nodes) {
      n.sx = ox + n.wx * k;
      n.sy = oy - n.wy * k;
      const d = n.s.distance;
      const fa = (n.fa = n.s.index === sel ? 0 : Math.max(d > 6.5 ? w6 : 0, d > 12.5 ? w12 : 0));
      const base = n.r * f0 + (miniR(n.s) - n.r * f0) * tiny;
      const r = (n.rr = base * (1 - 0.45 * fa));
      const f = r / n.r;
      n.el.setAttribute('transform', `translate(${n.sx.toFixed(1)} ${n.sy.toFixed(1)})${Math.abs(f - 1) > 1e-4 ? ` scale(${f.toFixed(3)})` : ''}`);
      const fs = fa > 0 ? fa.toFixed(2) : '';
      if (fs !== n.faAt) n.el.style.setProperty('--fa', (n.faAt = fs) || null);
      if (fa < 0.5 && n.sx > -20 && n.sx < W + 20 && n.sy > -20 && n.sy < H + 20) obstacles.push([n.sx - r - 2, n.sy - r - 2, n.sx + r + 2, n.sy + r + 2, n]);
    }
    const home = nodes[0];
    // 星座线：两头离星留一点空；一头是画小画淡的远星的那条跟着淡
    const segs = [];
    cons.forEach(([i, j], e) => {
      const a = nodes[i];
      const b = nodes[j];
      const p = conPaths[e];
      let d = '';
      const dx = b.sx - a.sx;
      const dy = b.sy - a.sy;
      const len = Math.hypot(dx, dy);
      const ga = a.rr + 3;
      const gb = b.rr + 3;
      if (consOn && len - ga - gb >= 4) {
        const [ux, uy] = [dx / len, dy / len];
        const s0 = [a.sx + ux * ga, a.sy + uy * ga, b.sx - ux * gb, b.sy - uy * gb];
        if (!(Math.max(s0[0], s0[2]) < 0 || Math.min(s0[0], s0[2]) > W || Math.max(s0[1], s0[3]) < 0 || Math.min(s0[1], s0[3]) > H)) {
          d = `M${f1(s0[0])} ${f1(s0[1])}L${f1(s0[2])} ${f1(s0[3])}`;
          if (Math.max(a.fa, b.fa) < 0.5) segs.push(s0);
        }
      }
      if (d !== p.d) p.el.setAttribute('d', (p.d = d));
      const fs = d && Math.max(a.fa, b.fa) > 0 ? Math.max(a.fa, b.fa).toFixed(2) : '';
      if (fs !== p.fa) p.el.style.setProperty('--fa', (p.fa = fs) || null);
    });
    homeGlow.setAttribute('cx', home.sx.toFixed(1));
    homeGlow.setAttribute('cy', home.sy.toFixed(1));
    homeGlow.setAttribute('r', ((home.rr * 15.3) / home.r).toFixed(1));
    homeRing.setAttribute('cx', home.sx.toFixed(1));
    homeRing.setAttribute('cy', home.sy.toFixed(1));
    homeRing.setAttribute('r', (home.rr + 4.25).toFixed(1));
    const sn = nodes[sel];
    selRing.style.display = sel ? '' : 'none';
    selRing.setAttribute('cx', sn.sx.toFixed(1));
    selRing.setAttribute('cy', sn.sy.toFixed(1));
    selRing.setAttribute('r', (sn.rr + 5.1).toFixed(1));
    // 名字：按先后试几个位置（离母星远的那边先，名字那行和星点齐、偏上、偏下），先找不压星座线的，没有再压着线放；
    // 带色块放不下就退成只有名字，再放不下才藏起来；圈上的「6 光年」让给名字
    const placed = [];
    for (const n of order) {
      let spot = null;
      if (n.fa < 0.5 && n.sx > -n.rr && n.sx < W + n.rr && n.sy > -n.rr && n.sy < H + n.rr) {
        const gap = n.rr + (n.s.index === sel || n.s.index === 0 ? 8 : 5);
        const [out, inn] = n.sx < ox - 1 ? ['left', 'right'] : ['right', 'left'];
        for (const [w, h, bare] of n.ics ? [[n.w, n.h, false], [n.w0, n.h0, true]] : [[n.w0, n.h0, false]]) {
          // 名字那行（15 像素高）对着星心，色块挂在下面
          const mid = n.sy - 8;
          const up = n.sy - h + 4;
          const down = n.sy - 2;
          const cand = [[out, mid], [inn, mid], [out, up], [out, down], [inn, up], [inn, down]].map(([side, y0]) => {
            const x0 = side === 'right' ? n.sx + gap : n.sx - gap - w;
            return { side, x: x0, y: y0, b: [x0, y0, x0 + w, y0 + h], bare };
          });
          const ok = cand.filter(({ b }) => b[0] >= 4 && b[2] <= W - 4 && b[1] >= 4 && b[3] <= H - 4 && !placed.some((p) => near(p, b)) && !obstacles.some((o) => o[4] !== n && overlap(o, b)));
          spot = ok.find(({ b }) => !segs.some((sg) => segHits(sg, b))) ?? ok[0] ?? null;
          if (spot) break;
        }
      }
      const lab = n.lab;
      if (!spot) {
        lab.classList.add('off');
        continue;
      }
      placed.push(spot.b);
      lab.classList.remove('off');
      lab.classList.toggle('bare', spot.bare);
      lab.classList.toggle('left', spot.side === 'left');
      lab.style.transform = `translate(${spot.x.toFixed(1)}px, ${spot.y.toFixed(1)}px)`;
    }
    for (const rb of ringBoxes) rb[4].style.display = placed.some((p) => overlap(p, rb)) || obstacles.some((o) => overlap(o, rb)) ? 'none' : '';
  }

  // ----- 1 光年：一个星系里面 -----
  // 星球画大（不按真实比例，气态巨星、冰巨星是行星的两倍大）：气态巨星、行星、卫星的基准半径（缩放前的像素），再乘大小系数 u（地方够时最多 1.7 倍，挤或星图小时缩小）
  const bodyR = (p) => (p.type === 5 ? 30 : p.orbitAround > 0 ? 12 : 15);
  const U_MAX = 1.7;
  /**
   * 轨道半径和星球大小（按星图大小定，缩放前的像素）：行星按轨道顺序等距，卫星的小圈让开行星的圆面、一圈一颗；
   * 相邻两颗行星（连着卫星）转到一条线上也碰不到，最里面那颗的卫星也碰不到恒星的内圈光晕，最外面的不出星图；
   * u 取放得下的最大值（不超过 1.7·ds()），最外一圈至少到原来那么远（半径的 0.55 或少 70 像素）
   */
  function layoutSystem() {
    if (!sys) return;
    const { roots, bodies } = sys;
    const n = roots.length;
    const kind = starKind(sys.star);
    // 中间那颗：照它的大小放大 SUN_K 倍，至少比最大的星球大一点
    sys.sunK = Math.max(SUN_R[kind] * SUN_K, ...bodies.map((b) => b.r * 1.05)) / SUN_R[kind];
    if (!n) {
      sys.u = ds();
      return;
    }
    const half = Math.min(W, H) / 2;
    const edge = half - 3; // 最外面的星球（连卫星）到这为止
    for (const b of roots) {
      b.ext = b.r;
      b.moons.forEach((m, j) => {
        m.orbit = b.r + m.r + 2 + j * (2 * m.r + 2);
        b.ext = m.orbit + m.r;
      });
    }
    const first = (SUN_R[kind] + 5) * sys.sunK + roots[0].ext + 2;
    let gap = 0;
    for (let i = 1; i < n; i++) gap = Math.max(gap, roots[i - 1].ext + roots[i].ext + 3);
    const u = (sys.u = Math.max(0.2, Math.min(U_MAX * ds(), edge / (first + (n - 1) * gap + roots[n - 1].ext))));
    const out = Math.max((first + (n - 1) * gap) * u, Math.min(Math.max(half * 0.55, half - 70), edge - roots[n - 1].ext * u)); // 最外一圈
    let r0 = Math.max(first * u, Math.min(out * 0.35, 90 * u));
    let step = n > 1 ? (out - r0) / (n - 1) : 0;
    if (step < gap * u) {
      r0 = Math.max(first * u, out - (n - 1) * gap * u);
      step = n > 1 ? Math.max(0, (out - r0) / (n - 1)) : 0;
    }
    roots.forEach((b, i) => (b.orbit = r0 + i * step));
    for (const b of roots) for (const m of b.moons) m.orbit *= u;
  }
  function buildSystem() {
    const star = g.stars[sel];
    const bodies = star.planets.map((p) => ({ p, r: bodyR(p), parent: null, moons: [], orbit: 0, ext: 0, a0: (p.orbitPhase * Math.PI) / 180, spd: 0, sx: 0, sy: 0, el: null, ring: null, ringAt: '', lab: null, w: 0, h: 0, spot: -1, on: false, hidAt: -Infinity, at: '' }));
    const byId = new Map(bodies.map((b) => [b.p.id, b]));
    for (const b of bodies) if (b.p.orbitAround > 0) b.parent = byId.get(b.p.orbitAroundId) ?? null;
    for (const b of bodies) b.parent?.moons.push(b);
    for (const b of bodies) b.moons.sort((x, y) => x.p.orbitIndex - y.p.orbitIndex);
    const roots = bodies.filter((b) => !b.parent).sort((a, b) => a.p.orbitIndex - b.p.orbitIndex);
    // 转一圈的秒数：行星照游戏里的周期和最里面那颗的比例，卫星单算；都往一个方向转
    const t0 = Math.min(...roots.map((b) => b.p.orbitalPeriod));
    for (const b of bodies) b.spd = (2 * Math.PI) / (b.parent ? moonLap(b.p.orbitalPeriod) : planetLap(b.p.orbitalPeriod / t0));
    // 换了星系从游戏里的相位重新起转；还是这个星系（换语言、字体换上、切回 1 光年）接着转
    const key = `${g.seed}/${g.starCount}/${sel}`;
    if (key !== clockKey) {
      clockKey = key;
      clock = 0;
    }
    sys = { star, bodies, roots, order: [...roots, ...bodies.filter((b) => b.parent)], u: 1, sunK: SUN_K, sunAt: '' };
    layoutSystem();
    const k = starKind(star);
    const c = KIND_COLOR[k];
    const halo = k === 'blackHole' ? '#ff9a45' : c;
    const core = `<circle r="34" fill="${halo}" opacity="0.14"/><circle r="${SUN_R[k] + 5}" fill="${halo}" opacity="0.25"/>${starSvg(k, SUN_R[k])}`;
    svg.innerHTML =
      roots.map(() => '<circle class="orbit"/>').join('') +
      bodies.filter((b) => b.parent).map(() => '<circle class="orbit moon"/>').join('') +
      `<g class="sun">${core}</g>` +
      bodies.map((b) => `<g>${glyphSvg(b.p, b.r)}${bean(b.r, '', 'bean-edge')}<title>${esc(themeName(b.p.theme, DL))}</title></g>`).join('');
    const els = svg.children;
    let i = 0;
    for (const b of roots) b.ring = els[i++];
    for (const b of bodies) if (b.parent) b.ring = els[i++];
    sys.sun = els[i++];
    for (const b of bodies) b.el = els[i++];
    labels.innerHTML = bodies
      .map((b) => {
        const p = b.p;
        const tags = tagsOf(p).map((t) => `<i class="tg${t === '潮汐锁定' ? ' lock' : ''}">${esc(t)}</i>`);
        const rr = RARES.filter((v) => hasRare(p, v)).map((v) => tile(RARE_ITEM[v]));
        const row = tags.length || rr.length ? `<span class="tags">${tags.join('')}${rr.join('')}</span>` : '';
        return `<div class="lab orb fade"><b>${esc(themeName(p.theme, DL))}</b>${row}</div>`;
      })
      .join('');
    bodies.forEach((b, j) => (b.lab = labels.children[j]));
    labels.classList.toggle('no-rare', !rareAll);
    measureLabels(bodies);
    title.textContent = starName(star);
    title.hidden = false;
  }
  /**
   * 画一帧：按 clock 算每颗星球转到哪（只改已有元素的位置、属性，不读版面）。
   * 名字：原来那个位置还放得下、没被占就不动；被压住或出了星图才换位置，都放不下就淡出；淡出的转着时要空出来 0.4 秒才淡入，不来回闪
   */
  function drawSystem(ox, oy, k, now, turning) {
    const u = sys.u;
    const km = Math.max(k, 1); // 拉远时卫星的圈不跟着缩（星球不缩，缩了会压在行星上）
    const us = u.toFixed(3);
    for (const b of sys.order) {
      const a = b.a0 + b.spd * clock;
      const [cx, cy, R] = b.parent ? [b.parent.sx, b.parent.sy, b.orbit * km] : [ox, oy, b.orbit * k];
      b.sx = cx + Math.cos(a) * R;
      b.sy = cy - Math.sin(a) * R;
      const ring = `${f1(cx)} ${f1(cy)} ${f1(R)}`;
      if (ring !== b.ringAt) {
        b.ringAt = ring;
        b.ring.setAttribute('cx', f1(cx));
        b.ring.setAttribute('cy', f1(cy));
        b.ring.setAttribute('r', f1(R));
      }
      b.el.setAttribute('transform', `translate(${f1(b.sx)} ${f1(b.sy)}) scale(${us})`);
    }
    const sunAt = `translate(${f1(ox)} ${f1(oy)}) scale(${(sys.sunK * u).toFixed(3)})`;
    if (sunAt !== sys.sunAt) sys.sun.setAttribute('transform', (sys.sunAt = sunAt));
    const sr = (SUN_R[starKind(sys.star)] + 7) * sys.sunK * u; // 名字让开恒星和内圈光晕（外圈很淡的光晕上可以写）
    const boxes = [[ox - sr, oy - sr, ox + sr, oy + sr]];
    for (const b of sys.bodies) {
      const r = b.r * u + 2;
      boxes.push([b.sx - r, b.sy - r, b.sx + r, b.sy + r]);
    }
    const placed = [];
    const top = Math.min(60, H * 0.12); // 左上角写着星名
    const hold = turning ? 400 : 0;
    for (const b of sys.bodies) {
      const { sx: px, sy: py, w, h } = b;
      const r = b.r * u;
      // 右、左、右下、左下、右上、左上（单数是左边）
      const spots = [
        [px + r + 8, py - 11],
        [px - r - 8 - w, py - 11],
        [px + r + 6, py + r - 2],
        [px - r - 6 - w, py + r - 2],
        [px + r + 6, py - h - r + 10],
        [px - r - 6 - w, py - h - r + 10],
      ];
      const rect = (j) => [spots[j][0], spots[j][1], spots[j][0] + w, spots[j][1] + h];
      const free = (j) => {
        const bb = rect(j);
        return bb[0] >= 6 && bb[2] <= W - 6 && bb[1] >= top && bb[3] <= H - 6 && !placed.some((q) => overlap(q, bb)) && !boxes.some((q) => overlap(q, bb));
      };
      let j = b.spot >= 0 && free(b.spot) ? b.spot : spots.findIndex((_, x) => x !== b.spot && free(x));
      if (j >= 0 && !b.on && now - b.hidAt < hold) j = -1;
      if (j >= 0) {
        b.spot = j;
        placed.push(rect(j));
        if (!b.on) {
          b.on = true;
          b.lab.classList.remove('fade');
        }
      } else if (b.on) {
        b.on = false;
        b.hidAt = now;
        b.lab.classList.add('fade');
      }
      if (b.spot < 0) continue; // 还没放上过：藏着，不用挪
      b.lab.classList.toggle('left', b.spot % 2 === 1);
      const at = `translate(${f1(spots[b.spot][0])}px, ${f1(spots[b.spot][1])}px)`;
      if (at !== b.at) b.lab.style.transform = b.at = at;
    }
  }

  function build() {
    if (!g) return;
    measure();
    if (sysOn) buildSystem();
    else {
      sys = null;
      buildGalaxy();
    }
  }
  function draw(now = performance.now()) {
    if (!g) return;
    const k = view.k;
    const near = sysOn || half() / k <= 10;
    if (near !== nearShown) {
      nearShown = near;
      onRange(near); // 可能马上改名字后面的色块（重写、重量一遍），所以在摆名字之前
    }
    const t = tabOf();
    if (t !== tab) {
      tab = t;
      for (const b of document.querySelectorAll('[data-range]')) b.setAttribute('aria-pressed', String(b.dataset.range === t));
    }
    const ox = W / 2 - view.cx * k;
    const oy = H / 2 + view.cy * k;
    if (sysOn) {
      if (dimAt) dust.style.opacity = dimAt = ''; // 星系里面背景星不淡
      drawSystem(ox, oy, k, now, last > 0);
    } else drawGalaxy(ox, oy, k);
    const z = Math.round(sysOn ? SYS_ZOOM * k : (k / fitView('12').k) * 100);
    if (z !== zoomShown) onZoom((zoomShown = z));
  }
  /**
   * 进出星系换画面：旧画面留一张快照放大（进）或缩小（出）着淡出，新画面从同一处淡入，约 0.2 秒；减少动效时直接换。
   * (fx, fy) 是放大缩小围着的那一点（进的时候是那颗星在屏幕上的位置）
   */
  function crossfade(into, fx, fy) {
    if (still.matches || typeof box.animate !== 'function') return;
    const ghost = document.createElement('div');
    ghost.className = 'ghost';
    ghost.setAttribute('aria-hidden', 'true');
    for (const el of [svg, labels]) {
      const c = el.cloneNode(true);
      c.removeAttribute('id');
      ghost.append(c);
    }
    box.append(ghost);
    const o = `${f1(Math.min(W, Math.max(0, fx)))}px ${f1(Math.min(H, Math.max(0, fy)))}px`;
    const ease = 'cubic-bezier(0.22, 1, 0.36, 1)';
    const [out, inn] = into ? [1.6, 0.6] : [0.6, 1.6];
    ghost.style.transformOrigin = o;
    const gone = () => ghost.remove();
    ghost.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `scale(${out})` }], { duration: 200, easing: ease, fill: 'forwards' }).finished.then(gone, gone);
    for (const el of [svg, labels]) {
      el.style.transformOrigin = o;
      el.animate([{ opacity: 0, transform: `scale(${inn})` }, { opacity: 1, transform: 'none' }], { duration: 200, easing: ease });
    }
    if (into) title.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: ease });
  }
  /** 进到第 i 颗星的星系里面（照 1 光年那样摆好）；换了星告诉页面 */
  function enterSystem(i) {
    const n = nodes[i];
    const [fx, fy] = n ? [n.sx, n.sy] : [W / 2, H / 2];
    const changed = i !== sel;
    if (n) crossfade(true, fx, fy);
    sel = i;
    sysOn = true;
    tween = null;
    push = 0;
    document.getElementById('con-tog').hidden = true; // 星系里面没有星座线
    build();
    Object.assign(view, fitView('1'));
    preset = '1';
    redraw();
    if (changed) onSelect(i);
  }
  /** 退回星区：以选中的星为中心，看得见的半径 R_OUT */
  function exitSystem() {
    crossfade(false, W / 2, H / 2);
    sysOn = false;
    tween = null;
    push = 0;
    document.getElementById('con-tog').hidden = false;
    build();
    const n = nodes[sel];
    Object.assign(view, { cx: n.wx, cy: n.wy, k: half() / R_OUT });
    preset = null;
    redraw();
  }
  /** 放大推过头时进哪颗星：对着的那一点 40 像素以内最近的，没有就离星图中心最近的 */
  function pickStar(px, py) {
    const by = (x, y) => nodes.reduce((a, n) => (Math.hypot(n.sx - x, n.sy - y) < Math.hypot(a.sx - x, a.sy - y) ? n : a));
    const n = by(px, py);
    return (Math.hypot(n.sx - px, n.sy - py) <= 40 ? n : by(W / 2, H / 2)).s.index;
  }
  /** 点上面的按钮：1 光年进选中那颗星的星系；6、12 光年和全宇宙慢慢挪到那个远近（在星系里面先退出来） */
  function setMode(m) {
    if (m === '1') {
      if (sysOn) fit('1');
      else enterSystem(sel);
      return;
    }
    if (sysOn) exitSystem();
    animateTo(m);
  }
  function setGalaxy(galaxy, selected, keepView) {
    g = galaxy;
    sel = selected;
    const m = sysOn ? '1' : (preset ?? tab);
    build();
    if (!keepView || preset) fit(m);
    else redraw();
  }
  function select(i, reveal) {
    if (i === sel) return redraw(); // 星图自己换的（放大进了这颗星），已经摆好了
    sel = i;
    if (sysOn) {
      build();
      fit('1');
      return;
    }
    relabel();
    // 唯一的动效：选中圈从星上弹开一下（减少动效时 CSS 里不放）
    selRing.classList.remove('pop');
    void selRing.getBBox();
    selRing.classList.add('pop');
    if (reveal) {
      const n = nodes[i];
      const sx = W / 2 + (n.wx - view.cx) * view.k;
      const sy = H / 2 - (n.wy - view.cy) * view.k;
      if (sx < 20 || sx > W - 20 || sy < 20 || sy > H - 20) return setMode('all');
    }
    redraw();
  }
  /**
   * 围着 (px, py) 缩放 f 倍（滚轮、双指、加减按钮、键盘都走这里）。到头了多出来的那部分攒在 push 里（换方向从头攒）：
   * 星区里往里攒够 PUSH 进星系，星系里往外攒够 PUSH 退回星区；进去落在 1 光年那样、出来落在 R_OUT，两头都离分界有一段，不会来回跳
   */
  function zoomAt(f, px, py) {
    tween = null;
    const [lo, hi] = kRange();
    const k0 = view.k;
    const k1 = Math.min(hi, Math.max(lo, k0 * f));
    if ((f > 1 && push < 0) || (f < 1 && push > 0)) push = 0;
    push += Math.log((k0 * f) / k1);
    if (!sysOn && push >= PUSH) return enterSystem(pickStar(px, py));
    if (sysOn && push <= -PUSH) return exitSystem();
    if (k1 === k0) return;
    const wx = view.cx + (px - W / 2) / k0;
    const wy = view.cy - (py - H / 2) / k0;
    view.k = k1;
    view.cx = wx - (px - W / 2) / k1;
    view.cy = wy + (py - H / 2) / k1;
    preset = null;
    redraw();
  }
  /** 屏幕上 (px, py) 点着的星：先看名字，再看离得最近的星点；1 光年里只有一颗星，不用挑 */
  function hit(px, py, target) {
    if (sysOn) return null;
    const lab = target?.closest?.('.lab');
    if (lab && !lab.classList.contains('off')) return Number(lab.dataset.i);
    let best = null;
    let bd = Infinity;
    for (const n of nodes) {
      const d = Math.hypot(n.sx - px, n.sy - py);
      if (d < Math.max(n.rr + 6, 12) && d < bd) {
        best = n;
        bd = d;
      }
    }
    return best ? best.s.index : null;
  }
  // 拖动、双指缩放、点星
  const ptrs = new Map();
  let drag = null;
  let pinch = null;
  const local = (e) => {
    const r = box.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  box.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const [x, y] = local(e);
    ptrs.set(e.pointerId, [x, y]);
    box.setPointerCapture?.(e.pointerId);
    if (ptrs.size === 1) drag = { x, y, cx: view.cx, cy: view.cy, moved: false, target: e.target };
    else if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()];
      pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1 };
      if (drag) drag.moved = true;
    }
  });
  box.addEventListener('pointermove', (e) => {
    if (!ptrs.has(e.pointerId)) return;
    const [x, y] = local(e);
    ptrs.set(e.pointerId, [x, y]);
    if (pinch && ptrs.size >= 2) {
      // 两指缩放：每次按上一次的距离算倍数（到头了多推的那部分照样攒着，进出星系以后接着缩放）
      const [a, b] = [...ptrs.values()];
      const d = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1;
      zoomAt(d / pinch.d, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
      pinch.d = d;
      return;
    }
    if (!drag) return;
    if (!drag.moved && Math.hypot(x - drag.x, y - drag.y) < 4) return;
    if (!drag.moved) {
      tween = null;
      push = 0;
      [drag.cx, drag.cy] = [view.cx, view.cy];
    }
    drag.moved = true;
    box.classList.add('is-panning');
    view.cx = drag.cx - (x - drag.x) / view.k;
    view.cy = drag.cy + (y - drag.y) / view.k;
    preset = null;
    redraw();
  });
  const end = (e) => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.delete(e.pointerId);
    if (pinch && ptrs.size < 2) {
      // 抬起一指：剩下那指从现在的样子接着拖（缩放时可能进出过星系）
      pinch = null;
      const [p] = [...ptrs.values()];
      if (p) drag = { x: p[0], y: p[1], cx: view.cx, cy: view.cy, moved: true, target: null };
    }
    if (ptrs.size) return;
    box.classList.remove('is-panning');
    if (drag && !drag.moved && e.type === 'pointerup') {
      const [x, y] = local(e);
      const i = hit(x, y, drag.target);
      if (i != null) onSelect(i);
    }
    drag = null;
  };
  box.addEventListener('pointerup', end);
  box.addEventListener('pointercancel', end);
  box.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const [x, y] = local(e);
      const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * H : e.deltaY;
      zoomAt(Math.exp(-dy * 0.0015), x, y);
    },
    { passive: false },
  );
  box.addEventListener('keydown', (e) => {
    if (e.key === '+' || e.key === '=') zoomAt(1.25, W / 2, H / 2);
    else if (e.key === '-' || e.key === '_') zoomAt(0.8, W / 2, H / 2);
    else if (e.key === '0') fit();
    else return;
    e.preventDefault();
  });
  if (typeof ResizeObserver === 'function')
    new ResizeObserver(() => {
      if (!g) return;
      measure();
      layoutSystem();
      if (preset) fit(preset);
      else redraw();
    }).observe(box);
  // 1 光年转不转：星图滚出屏幕、页面切到后台、减少动效的设置变了，停下或接着转
  if (typeof IntersectionObserver === 'function')
    new IntersectionObserver((es) => {
      onScreen = es[es.length - 1].isIntersecting;
      wake();
    }).observe(box);
  document.addEventListener('visibilitychange', wake);
  still.addEventListener?.('change', wake);
  return {
    setGalaxy,
    select,
    setMode,
    setCons(on) {
      if (on === consOn) return;
      consOn = on;
      if (g && !sysOn) redraw();
    },
    setRares(all, only) {
      if (all === rareAll && only === rareOnly) return;
      rareAll = all;
      rareOnly = only;
      if (g && !sysOn) {
        relabel();
        redraw();
      } else if (sys) {
        labels.classList.toggle('no-rare', !rareAll);
        measureLabels(sys.bodies);
        redraw();
      }
    },
    /** 字体换上以后名字的宽度会变：重新写一遍、量一遍 */
    refresh: () => {
      build();
      redraw();
    },
    zoomBy: (f) => zoomAt(f, W / 2, H / 2),
    /** 星图卡片大小变了（进出全屏）：重新量、摆回原样 */
    refit() {
      if (!g) return;
      const m = sysOn ? '1' : (preset ?? tab);
      measure();
      layoutSystem();
      fit(m);
    },
  };
}

const map = createStarMap({
  box: $('map'),
  svg: $('map-svg'),
  labels: $('map-labels'),
  title: $('sys-name'),
  onSelect: (i) => select(i, false),
  onZoom: (n) => ($('zoom-label').textContent = `${n}%`),
  onRange: (near) => autoRares(near),
});
for (const b of document.querySelectorAll('[data-range]')) b.addEventListener('click', () => map.setMode(b.dataset.range));
$('zoom-in').addEventListener('click', () => map.zoomBy(1.25));
$('zoom-out').addEventListener('click', () => map.zoomBy(0.8));
// 全屏：整张星图卡片（上面一栏、图例都在）铺满屏幕；浏览器不让元素全屏时（iPhone）改成卡片钉满整个窗口，同一个按钮、Esc 退出，页面不滚。进出都重新量、摆回原样
{
  const card = $('map-box');
  const btn = $('full-btn');
  const native = !!(document.fullscreenEnabled || document.webkitFullscreenEnabled) && !!(card.requestFullscreen || card.webkitRequestFullscreen);
  const fsEl = () => document.fullscreenElement ?? document.webkitFullscreenElement ?? null;
  const show = (on) => {
    card.classList.toggle('is-full', on);
    btn.setAttribute('aria-pressed', String(on));
    btn.title = on ? '退出全屏' : '全屏';
    btn.setAttribute('aria-label', on ? '退出全屏' : '全屏');
    requestAnimationFrame(() => map.refit());
  };
  const pin = (on) => {
    card.classList.toggle('is-pinned', on);
    document.documentElement.classList.toggle('map-pinned', on);
    show(on);
  };
  btn.addEventListener('click', () => {
    if (card.classList.contains('is-pinned')) pin(false);
    else if (fsEl()) (document.exitFullscreen ?? document.webkitExitFullscreen).call(document);
    else if (native) (card.requestFullscreen ?? card.webkitRequestFullscreen).call(card)?.catch?.(() => pin(true));
    else pin(true);
  });
  for (const ev of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(ev, () => show(fsEl() === card));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && card.classList.contains('is-pinned')) pin(false);
  });
}

// ---------- 左栏：种子、设置、分享 ----------
const HINT = { format: '种子是 8 位以内的数字', stars: `恒星数要在 ${STAR_MIN} 到 ${STAR_MAX} 之间`, resource: '没有这一档资源倍率' };
let typing = 0;
/** 种子框里的字：认得出来就换上（地址里带的恒星数、资源倍率一起换），认不出来留着上一个、写一句提示 */
function applyInput(text, normalize = false) {
  clearTimeout(typing);
  const p = parseSeedInput(text);
  if (p.error) {
    $('seed-hint').textContent = HINT[p.error] ?? '';
    return;
  }
  $('seed-hint').textContent = '';
  const next = { seed: p.seed, starCount: p.starCount ?? state.starCount, resource: p.resource ?? state.resource };
  if (normalize) $('seed').value = pad8(p.seed);
  if (next.seed === state.seed && next.starCount === state.starCount && next.resource === state.resource) return;
  Object.assign(state, next);
  syncControls();
  compute();
}
$('seed').addEventListener('input', () => {
  clearTimeout(typing);
  typing = setTimeout(() => applyInput($('seed').value), 220);
});
$('seed').addEventListener('change', () => applyInput($('seed').value, true));
$('seed').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') applyInput($('seed').value, true);
});
function goSeed(seed) {
  $('seed').value = pad8(seed);
  $('seed-hint').textContent = '';
  if (seed === state.seed) return;
  state.seed = seed;
  compute();
}
$('random').addEventListener('click', () => goSeed(Math.floor(Math.random() * 100000000)));
$('stars').addEventListener('change', () => {
  state.starCount = Number($('stars').value);
  compute();
});
$('res').addEventListener('change', () => {
  state.resource = Number($('res').value);
  compute(true);
});
// 分享：复制这一页的地址（种子、星数、资源、筛选都在 # 后面，formatHash）。左栏的「复制分享链接」和页头右上角的「分享」一样；
// 点了记一条分享（telemetry.js，不带地址）
const events = tracker('seed', version);
async function copyPageUrl(label, back) {
  const url = location.href;
  events.send('share', { detail: 'link' });
  try {
    await navigator.clipboard.writeText(url);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = url;
    document.body.append(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
  label.textContent = '已复制';
  clearTimeout(label.timer);
  label.timer = setTimeout(() => (label.textContent = back), 2000);
}
$('share').addEventListener('click', () => copyPageUrl($('share'), '复制分享链接'));
$('share-btn').addEventListener('click', () => copyPageUrl($('share-btn').querySelector('span'), '分享'));
window.addEventListener('hashchange', () => {
  const h = parseHash(location.hash);
  if (!h || formatHash(h) === formatHash(state)) return;
  Object.assign(state, h);
  $('seed').value = pad8(state.seed);
  $('seed-hint').textContent = '';
  syncControls();
  compute();
});

// ---------- 找种子：想要的条件 ----------
/** 母星系里能潮汐锁定的主题（不限也算能） */
const canTidal = (theme) => !theme || !!BIRTH_PLANETS.find((x) => x.theme === theme)?.feats.includes('tidal');
/** 一个选项格子：dot 星点、tile 色块、col1 从第一列起、off 点不动 */
function opt(key, label, on, o = {}) {
  const lead = o.dot ? dotKind(o.dot) : o.tile ? tile(o.tile) : '';
  const cls = `opt${o.col1 ? ' c1' : ''}`;
  return `<button type="button" class="${cls}" data-k="${key}" aria-pressed="${on}"${o.off ? ' disabled' : ''}>${lead}<span>${esc(label)}</span></button>`;
}
// 母星系：行星 1、行星 2 两个下拉一直都在（没选是不限），各跟一格潮汐锁定（没选主题也能点：另有一颗潮汐锁定的行星）；
// 下面一行重氢、可燃冰、刺笋是整个母星系的
const HOME_OPTS = [
  ['deut', '重氢', 1121],
  ['ice', '可燃冰', RARE_ITEM[8]],
  ['spike', '刺笋', RARE_ITEM[13]],
];
function planetSel(i) {
  const r = wish.planets[i];
  const label = `行星 ${i + 1}`;
  const options = [`<option value="0">${label}</option>`, ...BIRTH_PLANETS.map((x) => `<option value="${x.theme}"${x.theme === r.theme ? ' selected' : ''}>${esc(themeName(x.theme, DL))}</option>`)].join('');
  return `<span class="sel sm w2${r.theme ? '' : ' ph'}"><select data-row="${i}" aria-label="${label}">${options}</select></span>`;
}
const tidalOpt = (i) => opt('tidal', '潮汐锁定', wish.planets[i].tidal, { off: !canTidal(wish.planets[i].theme) }).replace('data-k="tidal"', `data-k="tidal" data-row="${i}"`);
function renderHome() {
  $('home').innerHTML = planetSel(0) + tidalOpt(0) + planetSel(1) + tidalOpt(1) + HOME_OPTS.map(([k, t, id], i) => opt(k, t, wish.home[k], { tile: id, col1: !i })).join('');
}
$('home').addEventListener('change', (e) => {
  if (e.target.tagName !== 'SELECT') return;
  const r = wish.planets[Number(e.target.dataset.row)];
  r.theme = Number(e.target.value);
  e.target.parentElement.classList.toggle('ph', !r.theme);
  // 不重画，下拉留着焦点；选的主题不会潮汐锁定时那一格置灰（不消失，排版不跳）
  if (!canTidal(r.theme)) r.tidal = false;
  const t = $('home').querySelector(`[data-k="tidal"][data-row="${e.target.dataset.row}"]`);
  t.disabled = !canTidal(r.theme);
  t.setAttribute('aria-pressed', String(r.tidal));
  wishChanged();
});
$('home').addEventListener('click', (e) => {
  const b = e.target.closest('.opt');
  if (!b || b.disabled) return;
  const k = b.dataset.k;
  const on = b.getAttribute('aria-pressed') !== 'true';
  if (k === 'tidal') wish.planets[Number(b.dataset.row)].tidal = on;
  else wish.home[k] = on;
  b.setAttribute('aria-pressed', String(on));
  wishChanged();
});
renderHome();
const rowText = (r) => [r.theme ? themeName(r.theme, DL) : '', r.tidal ? '潮汐锁定' : ''].filter(Boolean).join(' ');
const homeText = (w) => {
  const t = HOME_OPTS.filter(([k]) => w.home[k]).map(([, t]) => t);
  return t.length ? `母星系 ${t.join('、')}` : '';
};
// 6 光年内：恒星、珍奇两小段，段之间一条虚线；12 光年内一段
// 6 光年内的 O 星要它带潮汐锁定的行星（格子上只写「O 星」，收起后那一行写明）
$('near6').innerHTML = [opt('o', 'O 星', false, { dot: 'O' }), opt('blue', '蓝巨星', false, { dot: 'blueGiant' })].join('');
$('near6-rares').innerHTML = RARES.map((v) => opt(v, SHORT[v], false, { tile: RARE_ITEM[v] })).join('');
$('near12').innerHTML = [opt('o', 'O 星', false, { dot: 'O' }), opt('blue', '蓝巨星', false, { dot: 'blueGiant' }), opt('bh', '黑洞', false, { dot: 'blackHole' }), opt('ns', '中子星', false, { dot: 'neutronStar' }), opt('all', '全部珍奇', false)].join('');
const APPLY = {
  near6: (k, on) => (wish.near6[k] = on),
  near12: (k, on) => (wish.near12[k] = on),
  rares: (k, on) => (wish.near6.rares = RARES.filter((v) => (v === Number(k) ? on : wish.near6.rares.includes(v)))),
};
for (const box of document.querySelectorAll('.cells[data-g]')) {
  box.addEventListener('click', (e) => {
    const b = e.target.closest('.opt');
    if (!b) return;
    const on = b.getAttribute('aria-pressed') !== 'true';
    b.setAttribute('aria-pressed', String(on));
    APPLY[box.dataset.g](b.dataset.k, on);
    wishChanged();
  });
}
/** 收起时标题下面那一行：选了哪些条件 */
function wishText() {
  const parts = [];
  for (const r of activeRows(wish)) parts.push(rowText(r));
  parts.push(homeText(wish));
  const n6 = [['o', 'O 星带潮汐锁定'], ['blue', '蓝巨星']].filter(([k]) => wish.near6[k]).map(([, t]) => t);
  n6.push(...wish.near6.rares.map((v) => SHORT[v]));
  if (n6.length) parts.push(`6 光年 ${n6.join('、')}`);
  const n12 = [['o', 'O 星'], ['blue', '蓝巨星'], ['bh', '黑洞'], ['ns', '中子星'], ['all', '全部珍奇']].filter(([k]) => wish.near12[k]).map(([, t]) => t);
  if (n12.length) parts.push(`12 光年 ${n12.join('、')}`);
  return parts.filter(Boolean).join(' · ');
}
/** 条件展开、收起：点「往后找」时收起，点标题再展开 */
function showFind(open) {
  $('find-head').setAttribute('aria-expanded', String(open));
  $('find-body').hidden = !open;
  $('find-sum').textContent = open ? '' : wishText();
  $('find-sum').hidden = open;
}
$('find-head').addEventListener('click', () => showFind($('find-body').hidden));

// ---------- 找种子：往后一段一段交给几个后台线程，找到 50 个或点「停下」为止 ----------
const CHUNK = 200;
const CAP = 50; // 点一次最多找这么多个就先停（条件松的时候不刷出一长串）
const TIME_CAP = 5 * 60 * 1000; // 点一次最多找 5 分钟（极少用得上：条件太难时不一直找下去）
const SPAN = 100000000; // 最多看一圈
const search = { key: '', start: 0, end: 0, results: [], run: null, done: false };
/** 现在勾的条件（起作用的部分），找的时候发给后台线程 */
const wishNow = () => ({ home: { ...wish.home }, planets: activeRows(wish).map((r) => ({ ...r })), near6: { ...wish.near6, rares: wish.near6.rares.slice() }, near12: { ...wish.near12 } });
const dist = (d) => (d > 0 ? d.toFixed(1) : '母星系');
/** 结果行：找到的种子离得多远（同勾的条件的顺序）；只勾了母星系的写母星系那几样 */
function resultLine(r, w) {
  const d = r.d;
  const parts = [];
  if (d.o != null) parts.push(`O 星 ${dist(d.o)}`);
  if (d.blue != null) parts.push(`蓝巨星 ${dist(d.blue)}`);
  for (const v of w.near6.rares) parts.push(`${SHORT[v]} ${dist(d.rares[v])}`);
  if (d.bh != null) parts.push(`黑洞 ${dist(d.bh)}`);
  if (d.ns != null) parts.push(`中子星 ${dist(d.ns)}`);
  if (d.all != null) parts.push(`全部珍奇 ${dist(d.all)}`);
  if (!parts.length) {
    for (const row of w.planets) parts.push(rowText(row));
    parts.push(homeText(w));
  }
  return parts.filter(Boolean).join(' · ');
}
function renderResults() {
  $('results').innerHTML = search.results
    .map((r) => `<li><button type="button" data-seed="${r.seed}"${r.seed === state.seed && r.starCount === state.starCount ? ' aria-current="true"' : ''}><b>${pad8(r.seed)}</b><span>${esc(r.line)}</span></button></li>`)
    .join('');
}
$('results').addEventListener('click', (e) => {
  const b = e.target.closest('[data-seed]');
  if (!b) return;
  const r = search.results.find((x) => x.seed === Number(b.dataset.seed));
  if (r && r.starCount !== state.starCount) {
    state.starCount = r.starCount;
    syncControls();
    state.seed = -1; // 让 goSeed 重新算
  }
  goSeed(Number(b.dataset.seed));
  if (matchMedia('(max-width: 640px)').matches) $('map-box').scrollIntoView({ block: 'start', behavior: 'smooth' });
});
function renderFoot() {
  const n = search.results.length;
  const run = search.run;
  $('find-foot').hidden = !run && !search.done;
  $('find-n').textContent = n ? `找到 ${n} 个` : run ? '正在找…' : '没找到';
  $('find-stop').hidden = !run;
  $('find').toggleAttribute('aria-busy', !!run);
  $('find').disabled = !run && !wishActive(wish);
}
/** 条件改了：正在找的停下（找到的留着，下次点从这个种子重新找） */
function wishChanged() {
  if (search.run) finish(search.run, true);
  renderFoot();
}

// eslint-disable-next-line no-undef
const WORKER_SRC = typeof SEED_WORKER_SRC === 'string' ? SEED_WORKER_SRC : '';
const THREADS = Math.max(1, Math.min(6, Math.floor((navigator.hardwareConcurrency || 4) / 2))); // 大约是性能核的个数：再多也不快（混合核的电脑上反而慢）
const pool = []; // 后台线程开了就一直留着（第二次找时已经热了，快）；开不了就是空的，在页面里算
function fillPool() {
  if (pool.length || !WORKER_SRC) return pool;
  try {
    const url = URL.createObjectURL(new Blob([WORKER_SRC], { type: 'text/javascript' }));
    for (let t = 0; t < THREADS; t++) pool.push(new Worker(url));
  } catch {
    pool.length = 0;
  }
  return pool;
}
let runs = 0;
function startSearch() {
  if (search.run || !wishActive(wish)) return;
  const w = wishNow();
  const key = JSON.stringify([w, state.starCount]);
  // 条件没变、种子还在上次找过的那段里：接着上次停的地方往后找，结果接在后面
  const cont = key === search.key && search.results.length < 400 && state.seed >= search.start - 1 && state.seed < search.end;
  const from = cont ? search.end : (state.seed + 1) % 100000000;
  if (!cont) {
    search.key = key;
    search.start = from;
    search.results = [];
    renderResults();
  }
  const total = Math.ceil(SPAN / CHUNK);
  const run = { id: ++runs, from, total, next: 0, flushed: 0, got: new Map(), found: 0, last: -1, t0: performance.now(), starCount: state.starCount, wish: w, threads: 1 };
  search.run = run;
  search.done = false;
  showFind(false);
  renderFoot();
  const job = (i) => ({ run: run.id, id: i, from: (from + i * CHUNK) % 100000000, count: CHUNK, starCount: run.starCount, wish: run.wish });
  const timeUp = () => performance.now() - run.t0 > TIME_CAP;
  const take = () => (search.run === run && run.next < total && !timeUp() ? run.next++ : -1);
  /** 一段算完：从头起连着算完的那几段按顺序接进结果，够 50 个、看完了或到时候了（发出去的都回来了）就收尾 */
  const got = (i, found) => {
    if (search.run !== run) return false;
    run.got.set(i, found);
    let added = false;
    while (run.got.has(run.flushed) && run.found < CAP) {
      for (const r of run.got.get(run.flushed)) {
        if (run.found >= CAP) break;
        search.results.push({ ...r, starCount: run.starCount, line: resultLine(r, run.wish) });
        run.found++;
        run.last = r.seed;
        added = true;
      }
      run.got.delete(run.flushed);
      run.flushed++;
    }
    if (added) renderResults();
    if (run.found >= CAP || run.flushed >= total || (run.flushed >= run.next && timeUp())) finish(run);
    else renderFoot();
    return search.run === run;
  };
  const workers = fillPool();
  run.threads = workers.length || 1;
  for (const wk of workers) {
    const feed = () => {
      const i = take();
      if (i >= 0) wk.postMessage(job(i));
    };
    wk.onmessage = (e) => {
      if (e.data.run !== run.id) return; // 停下以前发出去的，不要了
      if (got(e.data.id, e.data.found)) feed();
    };
    wk.onerror = (e) => {
      e.preventDefault?.();
      if (search.run === run) finish(run, true);
    };
    feed();
  }
  if (!workers.length) {
    // 没有后台线程：页面里一段一段算，每段之间让页面喘口气
    const step = () => {
      const i = take();
      if (i < 0) return;
      const j = job(i);
      if (got(i, scanRange(j.from, j.count, j))) setTimeout(step, 0);
    };
    step();
  }
}
/** 收尾：下次从这次看到的地方接着找（够 50 个时从第 50 个后面接） */
function finish(run, stopped = false) {
  search.run = null;
  search.done = true;
  search.end = run.found >= CAP ? (run.last + 1) % 100000000 : (run.from + run.flushed * CHUNK) % 100000000;
  const ms = performance.now() - run.t0;
  const seen = (search.end - run.from + 100000000) % 100000000;
  renderFoot();
  renderResults();
}
$('find').addEventListener('click', startSearch);
$('find-stop').addEventListener('click', () => search.run && finish(search.run, true));

// ---------- 开页 ----------
initHead();
{
  const h = parseHash(location.hash);
  Object.assign(state, h ?? { ...DEFAULTS, seed: Math.floor(Math.random() * 100000000) });
  $('seed').value = pad8(state.seed);
  syncControls();
  compute();
  syncRares();
  syncCons();
  renderFoot();
  document.fonts?.ready?.then(() => map.refresh());
}
