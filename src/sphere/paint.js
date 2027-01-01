// 逐格涂颜色（游戏里的涂色格子 0 号）：从南到北 120 行、一行 1.5 度，越靠两极一行的格子越少，一共 18304 格，数组固定 54912 长。
// 只有铺了壳的地方、朝外的一面看得见，所以垫在下面的那层要铺满大块的壳
import { at, RAD } from './vec.js';

const LENGTH = 54912, ROWS = 120, TALL = 180 / ROWS;
/** 涂满的浓淡：FULL 平常，GLOW 超亮（会发光）。游戏里没有 255 */
export const FULL = 127, GLOW = 254;
/** 第几行（从南极数）有几格 */
export const cellsIn = (row) => { const k = row < 60 ? 59 - row : row - 60; return k < 20 ? 240 : k < 36 ? 160 : k < 44 ? 128 : k < 48 ? 80 : k < 52 ? 64 : k < 56 ? 32 : 16; };
const mod = (a, n) => ((a % n) + n) % n;
let all = null;
/** 每一格 { i 第几格, row, col, of 这一行几格, lat, lon, x, y, z }。格子的列从 -z 数起，图纸的经度从 +x 数起，差 90 度 */
export const cells = () => (all ??= Array.from({ length: ROWS }, (_, row) => Array.from({ length: cellsIn(row) }, (_, col) => {
  const of = cellsIn(row), lat = TALL * (row + 0.5) - 90, lon = mod(((col + 0.5) * 360) / of - 90, 360), c = Math.cos(lat * RAD);
  return { row, col, of, lat, lon, x: c * Math.cos(lon * RAD), y: Math.sin(lat * RAD), z: c * Math.sin(lon * RAD) };
})).flat().map((c, i) => ({ ...c, i })));
const starts = Array.from({ length: ROWS }, (_, row) => { let n = 0; for (let r = 0; r < row; r++) n += cellsIn(r); return n; });
/** 这个纬度、经度落在哪一格 */
export const cellAt = (lat, lon) => { const row = Math.max(0, Math.min(ROWS - 1, Math.floor((lat + 90) / TALL))), of = cellsIn(row); return cells()[starts[row] + Math.min(of - 1, Math.floor((mod(lon + 90, 360) * of) / 360))]; };

const byte = (v) => Math.max(0, Math.min(255, Math.round(v)));
/** 每格问一次 fn({ lat, lon, x, y, z, row, col, of 这一行几格 })，lon 从外面看往右变大（0～360）。回 [r, g, b, 浓淡]（不写浓淡就是涂满）或 null（不涂） */
export function paint(fn) {
  const out = cells().map((p) => { const c = fn(p); return c ? [byte(c[0]), byte(c[1]), byte(c[2]), c[3] ?? FULL] : null; });
  return [...out, ...new Array(LENGTH - out.length).fill(null)];
}

export const mix = (a, b, t) => { const k = Math.max(0, Math.min(1, t)); return [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * k); };
export const shade = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
export const glow = (c) => [c[0], c[1], c[2], GLOW];
const LIT = Array.from({ length: 256 }, (_, i) => { const v = i / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }), unlit = (x) => byte(255 * (x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055));
/**
 * 写进蓝图时调亮。壳上的颜色只落在花纹的线和小三角上，照网页的颜色写，游戏里平均只有一半亮（docs/sphere.md「看上去什么样」）。
 * 2026/12/31 用户定：提到 1.8 倍。再亮，到太空里光晕会糊
 */
const UP = 1.8;
/** 逐格涂的一格：平常那一档只调颜色，颜色装不下的换超亮档。游戏的光是 (颜色 + 0.02)，超亮乘 3，照着倒推，两档接得上。本来就超亮的不动 */
export function brighten(c) {
  if (!c || c[3] > FULL) return c;
  const x = c.slice(0, 3).map((v) => LIT[v] * UP);
  return Math.max(...x) <= 1 ? [...x.map(unlit), c[3]] : [...x.map((v) => unlit(Math.max(0, (v + 0.02) / 3 - 0.02))), c[3] + FULL];
}
/**
 * 整块上色的壳：没有超亮档，颜色最多提到顶，不偏色。暗的都提到 UP 倍，快到顶的也往上提。
 * 哪两种本来分得清的颜色会被提得差不多（都到顶了），就让亮的那一段挤着点提：gap 是亮的几种之间留多少差别，0 是全提到顶；最多 0.9，再多整颗就不亮了。
 * 按整颗球看得见的壳色定（整层都涂满格的，壳色盖在底下，不算），返回调一种颜色的函数
 */
export function shellLift(layers) {
  const full = (l) => l.cells && cells().every(({ i }) => l.cells[i]?.[3] === FULL || l.cells[i]?.[3] === GLOW);
  const seen = layers.filter((l) => !full(l)).flatMap((l) => l.shells.map((s) => s.color)).filter(Boolean);
  const set = [...new Set(seen.map((c) => c.slice(0, 3).join()))].map((k) => k.split(',').map(Number)), high = (c) => Math.max(...c.slice(0, 3).map((v) => LIT[byte(v)])), most = Math.max(0, ...set.map(high)), top = Math.min(1, UP * most);
  const lift = (c, gap) => { const m = high(c) || 1, n = Math.min(UP, 1 / m, Math.max(1, (top - gap * (most - m)) / m)); return c.slice(0, 3).map((v) => unlit(LIT[byte(v)] * n)); }, far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const clear = (gap) => { const up = set.map((c) => lift(c, gap)); return set.every((a, i) => set.every((b, j) => { if (j >= i) return true; const d = far(a, b); return d < 12 || far(up[i], up[j]) >= 0.6 * d; })); };
  let gap = 0; while (gap < 0.9 && !clear(gap)) gap = Math.round(10 * gap + 1) / 10;
  return (c) => c && [...lift(c, gap), ...c.slice(3)];
}
/** 一串颜色均匀排开，t 从 0 到 1 */
export const ramp = (all, t) => { const k = Math.max(0, Math.min(0.99999, t)) * (all.length - 1), i = Math.floor(k); return mix(all[i], all[i + 1], k - i); };
/** 离边 d 度（里面是负的）→ 盖住几成：半格的过渡，斜边不起锯齿 */
export const cover = (d, soft = TALL) => Math.max(0, Math.min(1, 0.5 - d / soft));

/** 有种子的三维噪声，-1 到 1 上下；octaves 叠几层细节 */
export function noise(r) {
  const G = Array.from({ length: 256 }, () => { const y = r.num(-1, 1), o = r.num(0, 2 * Math.PI), c = Math.sqrt(1 - y * y); return [c * Math.cos(o), y, c * Math.sin(o)]; }), P = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) { const j = r.int(0, i); [P[i], P[j]] = [P[j], P[i]]; }
  const ease = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  const one = (x, y, z) => {
    const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), a = x - X, b = y - Y, c = z - Z, u = ease(a), v = ease(b), w = ease(c);
    const g = (i, j, k) => { const q = G[P[(P[(P[(X + i) & 255] + Y + j) & 255] + Z + k) & 255]]; return q[0] * (a - i) + q[1] * (b - j) + q[2] * (c - k); };
    const l = (p, q, t) => p + (q - p) * t;
    return 1.6 * l(l(l(g(0, 0, 0), g(1, 0, 0), u), l(g(0, 1, 0), g(1, 1, 0), u), v), l(l(g(0, 0, 1), g(1, 0, 1), u), l(g(0, 1, 1), g(1, 1, 1), u), v), w);
  };
  return (x, y, z, octaves = 1) => { let sum = 0, k = 1, all = 0; for (let i = 0; i < octaves; i++) { sum += k * one(x + i * 17.3, y - i * 9.1, z + i * 5.7); all += k; k *= 0.5; x *= 2; y *= 2; z *= 2; } return sum / all; };
}

/** 图里一块地方的平均颜色 [r, g, b, 盖住几成]。图是 { w, h, at(x, y) }：从左上角数，回 [r, g, b, 不透明度 0～255（不写就是 255）] 或 null */
export function mean(b, x0, x1, y0, y1, round) {
  let r = 0, g = 0, l = 0, k = 0;
  for (let y = Math.max(0, Math.floor(y0)); y < Math.min(b.h, y1); y++) for (let x = round ? Math.floor(x0) : Math.max(0, Math.floor(x0)); x < (round ? x1 : Math.min(b.w, x1)); x++) {
    const c = b.at(mod(x, b.w), y), w = (Math.min(x + 1, x1) - Math.max(x, x0)) * (Math.min(y + 1, y1) - Math.max(y, y0)) * ((c?.[3] ?? 255) / 255);
    if (c && w > 0) { r += c[0] * w; g += c[1] * w; l += c[2] * w; k += w; }
  }
  return k > 1e-6 ? [r / k, g / k, l / k, k / ((x1 - x0) * (y1 - y0))] : null;
}
/** 字是纯白的笔写的（main.js 的 letters），不是纯白就是自带颜色的表情符号，黑的白的也算 */
export const coloured = (c) => Math.min(c[0], c[1], c[2]) < 254.5;
/** 图盖在底色 under 上。边上只盖住一部分的格子两种颜色掺着，没底色的看过没过半 */
function lay(c, under, bright) {
  if (!c || (!under && c[3] < 0.5)) return under;
  const out = !under || c[3] > 0.97 ? c.slice(0, 3) : mix(under, c, c[3]);
  return bright && c[3] >= 0.5 ? glow(out) : [...out, FULL];
}
/** 以球面上一点为中心的平面图：回 [往右几度, 往上几度]，离中心超过 far 度的回 null */
export function local(lat, lon, far = 180) {
  const [cx, cy, cz] = at(lat, lon), so = Math.sin(lon * RAD), co = Math.cos(lon * RAD), sa = Math.sin(lat * RAD), ca = Math.cos(lat * RAD), near = Math.cos(far * RAD) - 1e-9;
  return (p) => { const k = p.x * cx + p.y * cy + p.z * cz; if (k < near) return null; const x = p.z * co - p.x * so, y = p.y * ca - (p.x * co + p.z * so) * sa, s = Math.acos(Math.min(1, k)) / RAD / (Math.hypot(x, y) || 1); return [x * s, y * s]; };
}

/**
 * 把一张小图贴在球上，中心在 lat、lon，高 height 度，绕着球一共贴 times 张。回 (格子, 底色) => 颜色，bright 是发光的画。
 * 赤道边上（上下不过 30 度）的照经纬度贴，左边、上边对齐到格子上，多长的字两头都一样高；别的照中心那一点摊平，一格取平均
 */
export function stamp(bitmap, { lat = 0, lon = 0, height, times = 1, bright = false }) {
  const px = height / bitmap.h, whole = Math.abs(lat) + height / 2 <= 30.1, wide = bitmap.w * px, step = 360 / times;
  const snap = (v, size) => Math.round((v - size / 2) / TALL) * TALL + size / 2, far = Math.hypot(wide, height) / 2 + 2;
  const all = Array.from({ length: times }, (_, k) => { const o = lon + k * step, y = snap(lat, height), x = snap(o, wide); return whole ? (p) => [mod(p.lon - x + 180, 360) - 180, p.lat - y] : local(lat, o, Math.min(180, far)); });
  return (p, under = null) => {
    const dx = (whole ? 180 / p.of : (180 / p.of) * Math.cos(p.lat * RAD)) / px, dy = TALL / 2 / px;
    for (const to of all) {
      const q = to(p); if (!q) continue;
      const x = q[0] / px + bitmap.w / 2, y = bitmap.h / 2 - q[1] / px;
      if (x + dx > 0 && x - dx < bitmap.w && y + dy > 0 && y - dy < bitmap.h) return lay(mean(bitmap, x - dx, x + dx, y - dy, y + dy), under, bright);
    }
    return under;
  };
}
/** 一张长图绕球一整圈，左边接右边。lon 是图的左边，height 不写就照原来的长宽比 */
export function wrap(bitmap, { lat = 0, lon = 0, height = (360 * bitmap.h) / bitmap.w, bright = false } = {}) {
  const px = height / bitmap.h;
  return (p, under = null) => {
    const y = (lat + height / 2 - p.lat) / px, dy = TALL / 2 / px, x = (mod(p.lon - lon, 360) * bitmap.w) / 360, dx = ((180 / p.of) * bitmap.w) / 360;
    return y + dy <= 0 || y - dy >= bitmap.h ? under : lay(mean(bitmap, x - dx, x + dx, y - dy, y + dy, true), under, bright);
  };
}
/** 过这些点的光滑曲线，两点之间分 4 段 */
const curve = (p, closed) => { const n = p.length, get = (i) => (closed ? p[mod(i, n)] : p[Math.max(0, Math.min(n - 1, i))]), out = []; for (let i = 0; i < (closed ? n : n - 1); i++) { const [a, b, c, d] = [-1, 0, 1, 2].map((k) => get(i + k)); for (let j = 0; j < 4; j++) { const t = j / 4; out.push([0, 1].map((k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3))); } } return closed ? out : [...out, p[n - 1]]; };
/**
 * 线描：list 里一笔一笔画，后画的盖先画的。{ p: 一串点（度）, tone, wide 线多粗 }，不写 wide 是填满的一块。
 * 回 (x, y, 底色, 几种颜色) => 颜色
 */
export function sketch(list) {
  const all = list.map((s) => { const q = curve(s.p, !s.wide), pad = (s.wide ?? 0) / 2 + 1, xs = q.map((v) => v[0]), ys = q.map((v) => v[1]); return { ...s, q, x0: Math.min(...xs) - pad, x1: Math.max(...xs) + pad, y0: Math.min(...ys) - pad, y1: Math.max(...ys) + pad }; });
  return (x, y, under, tones) => {
    let out = under;
    for (const s of all) {
      if (x < s.x0 || x > s.x1 || y < s.y0 || y > s.y1) continue;
      let near = 1e9, odd = false;
      for (let i = s.wide ? 1 : 0, j = s.wide ? 0 : s.q.length - 1; i < s.q.length; j = i++) {
        const [ax, ay] = s.q[j], [bx, by] = s.q[i], ux = bx - ax, uy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * ux + (y - ay) * uy) / (ux * ux + uy * uy || 1)));
        near = Math.min(near, Math.hypot(x - ax - ux * t, y - ay - uy * t));
        if (ay > y !== by > y && x < ax + (ux * (y - ay)) / uy) odd = !odd;
      }
      const k = cover(s.wide ? near - s.wide / 2 : odd ? -near : near);
      if (k) out = k > 0.99 ? tones[s.tone] : mix(out, tones[s.tone], k);
    }
    return out;
  };
}
