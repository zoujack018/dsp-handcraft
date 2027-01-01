// 低应力等级（0～3 级）：只画得到低纬度，靠一圈圈带子朝各个方向转出整个球
import { chain, lift, spin } from '../vec.js';
import { Sheet } from '../sheet.js';
import * as M from '../motifs.js';
import { plain, range } from '../kit.js';
import { glow, noise, paint, shade } from '../paint.js';
import { byLight } from '../colors.js';

const { at } = M, RAD = Math.PI / 180, line = 'line', NIGHT = [8, 10, 20], WHITE = [255, 255, 255];
const blend = (a, b, t) => a.map((x, i) => Math.round(x + (b[i] - x) * t));
/** 一层一个颜色：t 从 0 到 1 是浅色 → 主色 → 深色。色号 1 亮一点、2 暗一点，框架是更浅的同色 */
const ramp = (t) => (p) => {
  const base = t < 0.5 ? blend(p.tones[1], p.tones[0], t * 2) : blend(p.tones[0], p.tones[2], t * 2 - 1);
  return (tone) => [...(tone === line ? blend(base, p.line, 0.6) : tone === 1 ? blend(base, p.tones[1], 0.45) : tone === 2 ? blend(base, NIGHT, 0.35) : base), 255];
};
/** 一格：纬度 a 到 b、经度 x 到 y */
const box = (s, a, b, x, y, color, edge = line) => s.face([at(a, x), at(a, y), at(b, y), at(b, x)], { color, line: edge, euler: [true, false, true, false] });
/** 一圈 n 格的带子，color(i) 第 i 格铺第几色 */
const hoop = (s, n, a, b, color = () => 0) => range(n, (i) => box(s, a, b, (i * 360) / n, ((i + 1) * 360) / n, color(i)));
/** 大块里嵌一小块：大块的第 a、b 个角和小块的第 c、d 个角连上，中间那圈就分成两块壳 */
function inlay(s, out, inn, [a, b, c, d], rim, core) {
  const cut = (all, x, y) => range(((y - x + all.length) % all.length) + 1, (i) => all[(x + i) % all.length]);
  s.face(inn, { color: core, line });
  s.face([...cut(out, a, b), ...cut(inn, c, d).reverse()], { color: rim, line });
  s.face([...cut(out, b, a), ...cut(inn, d, c).reverse()], { color: rim, line });
}


/** 火轮：中间一圈亮带子，两边火舌。转起来经度变大，火舌就往经度小的一边倒。n 几条，core 亮带子半高，top 火舌尖到几度，lean 倒几格 */
function flames({ n, core, top, lean }) {
  const s = new Sheet(), D = 360 / n;
  hoop(s, n, -core, core, () => 1);
  for (let i = 0; i < n; i++) for (const v of [1, -1]) {
    const P = (y, x) => at(v * (core + (top - core) * y), (i - x) * D), back = P(0.64, 0.4 + 0.4 * lean), tip = P(1, 0.7 + lean), foot = [P(0.3, 0.12), P(0, 0), P(0, 1), P(0.3, 1.12)], euler = [false, true];
    if (top < 20) { s.face([...foot, tip, back], { color: 0, line, euler }); continue; }
    // 够长的火舌分两截，尖上换一种颜色
    const front = P(0.64, 0.912 + 0.486 * lean);
    s.face([...foot, front, back], { color: 0, line, euler }); s.face([back, front, tip], { color: 2, line });
  }
  return s;
}


/** 衔尾蛇：背上一串菱形花纹，头朝着转的方向，嘴里含着自己的尾巴。n 几节，wide 身子半宽，sway 左右摆几度，waves 摆几下 */
function serpent({ n, wide, sway, waves }) {
  const s = new Sheet(), tail = -11, neck = 317, D = (neck - tail) / n;
  const fat = (j) => wide * Math.min(1, 0.3 + (j / n) * 2.6) * (1 - 0.25 * Math.max(0, (j / n - 0.85) / 0.15)), mid = (j) => sway * Math.sin((j / n) * waves * 2 * Math.PI) * Math.min(1, (n - j) / 3, j / 3);
  const S = (j) => at(mid(j), tail + j * D), E = (j, v) => at(mid(j + 0.5) + v * fat(j + 0.5), tail + (j + 0.5) * D), thick = (j) => fat(j + 0.5) > 3.1;
  for (let j = 0; j < n; j++) {
    if (!thick(j)) { s.line(s.node(S(j)), s.node(S(j + 1)), { color: line }); continue; }
    s.face([S(j), E(j, -1), S(j + 1), E(j, 1)], { color: 1, line });
    for (const v of [1, -1]) s.face([S(j + 1), j < n - 1 ? E(j + 1, v) : at(v * 11, neck + 7), E(j, v)], { color: 0, line });
  }
  // 头：左右两半，各嵌一只眼睛，前面张着嘴
  for (const v of [1, -1]) {
    const H = ([x, y]) => at(v * y, neck + x);
    inlay(s, [[0, 0], [20, 0], [25, 4], [36, 6.5], [26, 11.5], [15, 14.4], [7, 11]].map(H), [[18.2, 7.3], [15, 10.2], [11.8, 7.3], [15, 4.4]].map(H), [2, 6, 0, 2], 0, 2);
  }
  return s;
}

/** 星轨：曝光很久的星空，一圈圈长短不一的弧。rows 哪几度上有，full 一圈画满几成，band 几成画成宽带子。色号的整数是第几色，小数是从尾到头走了几成 */
function trails(r, { rows, full, band }) {
  const s = new Sheet(), D = 15;
  for (const y of rows) for (let lon = r.num(0, 360), end = lon + 350; lon < end - 40;) {
    const m = Math.max(2, Math.round(Math.min(end - lon - 6, r.num(60, 230)) / D)), wide = r.odds(band), hue = r.int(0, 2);
    range(m, (j) => { const x = lon + j * D, tone = hue + (0.98 * (j + 1)) / m; if (wide) box(s, y - 2.2, y + 2.2, x, x + D, tone, tone); else s.line(s.node(at(y, x)), s.node(at(y, x + D)), { euler: true, color: tone }); });
    lon += m * D + Math.max(12, (m * D * (1 - full)) / full);
  }
  return s;
}
/** 星轨的颜色：尾巴暗，头发亮 */
const fade = (p) => (tone) => { if (tone === line) return [...blend(p.line, NIGHT, 0.3), 255]; const c = p.tones[Math.floor(tone)], t = tone % 1; return [...(t < 0.75 ? blend(blend(c, NIGHT, 0.8), c, t / 0.75) : blend(c, WHITE, (t - 0.75) * 2.6)), 255]; };

/** 一圈折纸花瓣：每片从中线对折，左半亮、右半暗，尖上再亮一点。n 几片，base 根、top 尖，belly 最宽在几成高，off 错开几格 */
function folded({ n, base, top, belly, off }) {
  const s = new Sheet(), D = 360 / n, h = top - base;
  for (let i = 0; i < n; i++) {
    const P = (y, x) => at(base + h * y, (i + off + x) * D), waist = P(belly * 0.85, 0), tip = P(1, 0), far = belly + (1 - belly) * 0.5, long = (1 - belly) * h > 32;
    for (const v of [-0.5, 0.5]) {
      const side = P(belly, v), neck = P(far, v * 0.66), mid = P(far - 0.04, 0);
      s.face([P(0, 0), P(0, v), side, waist], { color: v < 0 ? 0 : 2, line, euler: [true] });
      if (long) s.face([waist, side, neck, mid], { color: v < 0 ? 0 : 2, line });
      s.face(long ? [mid, neck, tip] : [waist, side, tip], { color: v < 0 ? 1 : 0, line });
    }
  }
  return s;
}

/** 一圈山：每座山左坡亮、右坡暗，高的顶上有雪。n 几座，base 山脚，top 最高的山尖，矮的有它一半多高 */
function ridge(r, { n, base, top, snow }) {
  const s = new Sheet(), D = 360 / n, high = top - base;
  const peaks = range(n, () => ({ h: base + high * r.num(0.55, 1), x: r.num(-0.16, 0.16) })), dips = range(n, () => base + Math.max(4.6, high * r.num(0.16, 0.34)));
  peaks.forEach(({ h, x }, i) => {
    const o = (i + x) * D, tip = at(h, o), foot = at(base, o), waist = at(base + (h - base) * 0.48, o + D * 0.05), white = snow && h - base > 0.7 * high;
    for (const v of [-1, 1]) {
      const y = dips[(i + (v > 0 ? 1 : 0)) % n], e = (i + v / 2) * D, dip = at(y, e), side = at(h + (y - h) * 0.4, o + (e - o) * 0.4), color = v < 0 ? 0 : 2;
      if (white) { s.face([tip, side, waist], { color: 1, line }); s.face([side, dip, waist], { color, line }); } else s.face([tip, dip, waist], { color, line });
      s.face([waist, dip, at(base, e), foot], { color, line, euler: [false, false, true] });
    }
  });
  return s;
}

/** 平底的云：底边平着，上头一个个鼓包，底下一条暗的，两头拖着云脚，长的那头朝转的反方向。y 底边在几度，o 最左的鼓包从经度几度起，lobes 每个鼓包 [多宽, 多高]，tails 两头的云脚多长，都照球面上的度数 */
function cloud(s, y, o, lobes, tails) {
  const H = 5.2, k = 1 / Math.cos((y + H) * RAD), P = (x, h) => at(y + h, o + x * k), euler = [true, false, true, false]; let x = 0;
  s.face([P(-tails[0], 1.2), P(0, 0), P(0, H)], { color: 'dim', line });
  for (const [w, h] of lobes) {
    s.face([P(x, 0), P(x + w, 0), P(x + w, H), P(x, H)], { color: 'dim', line, euler });
    // 越往北一圈越短，鼓包两肩往里收，隔壁两朵才不碰上
    const up = (side, a) => { const v = y + H + h * Math.sin(a * RAD), c = Math.cos(v * RAD); return at(v, o + (x + w / 2) * k + side * Math.min((w / 2) * Math.cos(a * RAD) / c, (w / 2) * k - 2.4 / c)); };
    s.face([P(x, H), P(x + w, H), up(1, 50), up(0, 90), up(-1, 50)], { color: 'pale', line, euler: [true] });
    x += w;
  }
  s.face([P(x, 0), P(x + tails[1], 1.2), P(x, H)], { color: 'dim', line });
}
/** 一圈云，n 朵，底边在 y 度，turn 从哪儿起。lobes 最多几个鼓包，中间的高 */
function drift(r, s, { n, y, turn, lobes, wide = 12.6 }) {
  range(n, (i) => {
    const m = r.int(lobes - 1, lobes), all = range(m, (j) => { const k = Math.sin((Math.PI * (j + 0.7)) / (m + 0.4)); return [wide + 3.6 * k + r.num(-0.4, 1), Math.min(11.8, 5.6 + 6.4 * k + r.num(-0.6, 1))]; });
    cloud(s, y + r.num(-1.5, 0), turn + (i * 360) / n, all, [r.num(12, 18), r.num(6, 9)]);
  });
}

/** 彗星：k 颗绕着赤道跑，尾巴从一条线慢慢变宽，头最宽 h 度。转起来经度变大，头就朝经度大的一边。long 一颗占这一段的几成，h 是 0 就只剩线 */
function comets({ k, h, long }) {
  const s = new Sheet(), step = 12, m = Math.round(((360 / k) * long) / step);
  for (let c = 0; c < k; c++) {
    const lon = (j) => (c * 360) / k + j * step, w = (j) => h * (j / m) ** 1.25, wide = (j) => w(j) >= 2.2, S = (j) => at(0, lon(j)), P = (j, v) => at(v * w(j), lon(j));
    for (let j = 0; j < m; j++) {
      if (!wide(j + 1)) s.line(s.node(S(j)), s.node(S(j + 1)), { color: line });
      else s.face([...(wide(j) ? [P(j, 1), P(j, -1)] : [S(j)]), P(j + 1, -1), P(j + 1, 1)], { color: 0, line });
    }
    if (wide(m)) s.face([P(m, -1), at(-h * 0.55, lon(m + 0.55)), at(0, lon(m + 0.85)), at(h * 0.55, lon(m + 0.55)), P(m, 1)], { color: 1, line });
  }
  return s;
}
/** 每颗彗星从尾到头：深色、第 a 色、亮色。k、long 同上 */
const tail = (k, long, a) => (p) => (tone, pos) => {
  const t = Math.min(1, ((((Math.atan2(pos[2], pos[0]) / RAD + 360.5) % (360 / k)) * k) / 360) / long), c = p.tones[a], q = t < 0.7 ? blend(blend(c, NIGHT, 0.75), c, t / 0.7) : blend(c, blend(p.tones[1], WHITE, 0.5), (t - 0.7) / 0.3);
  return [...(tone === line ? blend(q, p.line, 0.25 + 0.4 * t) : q), 255];
};

/** 吊灯的一层：灯箍在 lat 度、一圈 n 格，往下挂长短相间的水晶（最长 drop 度），往上点蜡烛（candle 高，0 不点） */
function tier({ n, lat, drop, candle }) {
  const s = new Sheet(), D = 360 / n, w = Math.min(D * 0.32, 4.6 / Math.cos(lat * RAD));
  const kite = (y, x, long, up, wide, color) => s.face([at(y, x), at(y + up, x + wide), at(y + long, x), at(y + up, x - wide)], { color, line });
  for (let i = 0; i < n; i++) {
    const x = (i + 0.5) * D, long = drop * (i % 2 ? 0.7 : 1), wick = lat + 2.5 + candle;
    box(s, lat - 2.5, lat + 2.5, x - D, x, 0);
    kite(lat - 2.5, x, -long, -long * 0.62, w, 1);
    if (candle) { s.line(s.node(at(lat + 2.5, x)), s.node(at(wick, x)), { color: line }); kite(wick, x, 9.5, 3, w * 0.7, 2); }
  }
  return s;
}

/** 旋转木马的顶棚、立柱、地台。top 顶棚画到几度，eave 屋檐，floor 地台上沿 */
function canopy({ n, top, eave, floor }) {
  const s = new Sheet(), D = 360 / n, rows = M.flatRows(top, Math.ceil((top - eave) / 16), eave);
  rows.slice(1).forEach((b, k) => hoop(s, n, rows[k], b, (i) => i % 2));
  if (top > 67) s.face(range(n, (i) => at(top, i * D)), { color: 2, line, euler: true });
  for (let i = 0; i < n; i++) {
    const P = (y, x) => at(y, (i + x) * D);
    s.face([P(eave, 0), P(eave, 1), P(eave - 5, 0.8), P(eave - 8.5, 0.5), P(eave - 5, 0.2)], { color: 1 - (i % 2), line, euler: [true] });
    box(s, floor - 8, floor, (i - 0.5) * D, (i + 0.5) * D, 2);
    if (i % 2) s.line(s.node(P(eave - 8.5, 0.5)), s.node(P(floor, 0.5)), { color: line });
  }
  return s;
}
/** 一匹跑着的马（经度、纬度，头朝转的方向），一上一下排一圈，杆子从马鞍穿过去 */
const HORSE = [[16, 8], [13, 12.5], [8.5, 14.5], [4, 7.5], [-3, 5], [-9, 6.5], [-17, 3], [-11.5, 0.5], [-17, -8], [-12.5, -9.5], [-5, -3], [3, -3.5], [9, -10.5], [13, -8.5], [7.5, 1.5], [11, 6.5]];
function horses(n, high) {
  const s = new Sheet();
  for (let i = 0; i < n; i++) {
    const H = ([x, y]) => at(y + (i % 2 ? -1 : -8), (i * 360) / n + x);
    s.face(HORSE.map(H), { color: i % 3, line });
    s.line(s.node(H(HORSE[4])), s.node(at(high, (i * 360) / n - 3)), { color: line });
    s.line(s.node(H(HORSE[10])), s.node(at(-high, (i * 360) / n - 5)), { color: line });
  }
  return s;
}

/** 调色板的几种颜色从暗到亮 */

/** 正多边形的一小片，最下面的角正好在 lat、lon。r 半径几度，角数看放得下几个 */
const pearl = (s, lat, lon, r, color) => { const m = Math.min(12, 2 * Math.floor(Math.PI / Math.asin((r < 6 ? 2.15 : 2.4) / r) / 2)); s.face(range(m, (k) => { const o = ((k * 360) / m) * RAD, y = lat + r - r * Math.cos(o); return at(y, lon + (r * Math.sin(o)) / Math.cos(y * RAD)); }), { color, line }); };
/** 一圈火车有几节车厢，就定了一个单位几度：车头 58、一节 36、首尾隔 11 */
const unitOf = (cars) => 360 / (69 + 36 * cars);
/**
 * 小火车：车头加几节车厢，绕赤道一圈，往经度大的那边开。图上 x 往前、y 从铁轨往上，一个单位 k 度；low 铁轨在几度，kinds 一节一节是哪一种，high 烟最高飘到几度
 */
function train({ low, kinds, high }) {
  const s = new Sheet(), k = unitOf(kinds.length), B = 7.5, all = 360 / k, P = ([x, y]) => at(low + y * k, FRONT + (x - 20) * k), polys = [], ties = [51.5, 58], put = (color, ...pts) => polys.push({ color, pts });
  const box = (color, x, y, X, Y) => put(color, [x, y], [X, y], [X, Y], [x, Y]);
  // 从左到右一块一块：每一道竖线 [下边的横, 上边的横]。大火车的长板壳铺不上，中间的竖线（写在 mid 里）才画
  const strip = (color, y, Y, a, mid, b) => { const cuts = [a, ...(k > 1.4 ? [mid] : []), b]; cuts.slice(1).forEach(([x, X], i) => put(color, [cuts[i][0], y], [x, y], [X, Y], [cuts[i][1], Y])); };
  // 轮子平着的一边贴铁轨、一边贴车底
  const m = k > 1.42 ? 8 : 6, wheel = (x) => { const r = B / 2 / Math.cos(Math.PI / m), pts = range(m, (i) => { const o = ((i + 0.5) / m) * 2 * Math.PI; return [x + r * Math.sin(o), B / 2 - r * Math.cos(o)]; }); put('wheel', ...pts); ties.push(pts[0][0], pts[m - 1][0]); };
  // 一节有窗的：下半截、窗、顶，posts 是柱子和窗的分界
  const coach = (color, x, posts, lean) => { const X = x + posts.at(-1), c = x + posts[3]; if (lean) strip(color, B, 12, [x, x], [c, c], [X, X]); else box(color, x, B, X, 12); posts.slice(1).forEach((q, i) => box(i % 2 ? 'lamp' : color, x + posts[i], 12, x + q, 16.4)); if (lean) strip('trim', 16.4, 20.8, [x, x + lean], [c, c], [X, X - lean]); else box('trim', x, 16.4, X, 20.8); };
  // 车头：驾驶室、锅炉、烟室、气包、烟囱、排障器、大灯和它照出去的光
  coach('engine', 0, [0, 4.4, 9.1, 13.5], 0); [7, 20, 40].forEach(wheel);
  strip('engine', B, 16.4, [13.5, 13.5], [27.5, 27.5], [33.5, 33.5]); box('iron', 33.5, B, 47, 16.4); put('trim', [19.5, 16.4], [27.5, 16.4], [26, 20.8], [21, 20.8]); put('trim', [38, 16.4], [42.5, 16.4], [44.6, 24.3], [35.9, 24.3]);
  put('iron', [47, B], [51.5, 0], [58, 0]); put('lamp', [47, 11.9], [51.6, 14.2], [47, 16.4]); put('beam', [51.6, 14.2], [62.5, 9.4], [62.5, 19]);
  kinds.forEach((kind, i) => {
    const x = -36 * (i + 1), color = `car${i % 3}`; wheel(x + 7); wheel(x + 24);
    s.line(s.node(P([x + 31, B])), s.node(P([x + 36, B])), { color: line });
    if (kind === 'coach') coach(color, x, [0, 4.35, 8.87, 13.22, 17.78, 22.13, 26.65, 31], 3);
    if (kind === 'tank') { const c = x + 15.5; strip('iron', B, 12, [x, x], [c, c], [x + 31, x + 31]); if (k > 1.4) { put(color, [x + 4.5, 12], [c, 12], [c, 20.8], [x + 4.5, 20.8], [x, 16.4]); put(color, [c, 12], [x + 26.5, 12], [x + 31, 16.4], [x + 26.5, 20.8], [c, 20.8]); } else put(color, [x + 4.5, 12], [x + 26.5, 12], [x + 31, 16.4], [x + 26.5, 20.8], [x + 4.5, 20.8], [x, 16.4]); }
    if (kind === 'coal') { const c = x + 15.5; strip(color, B, 15.6, [x, x], [c, c], [x + 31, x + 31]); if (k > 1.4) { put('coal', [x, 15.6], [c, 15.6], [c, 20.8], [x + 7, 19]); put('coal', [c, 15.6], [x + 31, 15.6], [x + 24, 19.4], [c, 20.8]); } else put('coal', [x, 15.6], [x + 31, 15.6], [x + 24, 19.4], [c, 20.8], [x + 7, 19]); }
  });
  // 别人的角落在我的边上，就在那儿也加一个节点
  const dots = polys.flatMap((q) => q.pts), weld = (a, b) => {
    const d = [b[0] - a[0], b[1] - a[1]], l = Math.hypot(...d), on = new Map();
    for (const q of dots) { const e = [q[0] - a[0], q[1] - a[1]], u = (e[0] * d[0] + e[1] * d[1]) / l; if (Math.abs(e[0] * d[1] - e[1] * d[0]) < 1e-6 * l && u > 0.1 && u < l - 0.1) on.set(u.toFixed(3), [u, q]); }
    return [...on.values()].sort((p, q) => p[0] - q[0]).map((v) => v[1]);
  };
  for (const { color, pts } of polys) s.face(pts.flatMap((a, i) => [a, ...weld(a, pts[(i + 1) % pts.length])]).map(P), { color, line });
  // 路基：轮子踩着的地方都有枕木，空的地方再补几根
  const spots = ties.map((x) => ((x % all) + all) % all).sort((a, b) => a - b);
  spots.forEach((x, i) => { const w = (spots[i + 1] ?? spots[0] + all) - x, n = Math.max(1, Math.floor(w / 8)); range(n, (j) => s.face([[x + (w * j) / n, -4.3], [x + (w * (j + 1)) / n, -4.3], [x + (w * (j + 1)) / n, 0], [x + (w * j) / n, 0]].map(P), { color: 'rail', line, euler: true })); });
  // 烟：一团比一团大，往后飘
  for (const [x, y, r] of [[-3, 28, 3.8], [-15, 31, 4.8], [-29, 34, 6], [-47, 36, 7.6], [-69, 37, 9.4]]) if (r * k > 4.3 && low + (y + 2 * r) * k <= high) pearl(s, low + y * k, FRONT + 20 * k + (x * k) / Math.cos((low + (y + r) * k) * RAD), r * k, 'smoke');
  return s;
}

/** 主角朝这个经度：页面一打开就是从这边看的 */
export const FRONT = 124;
/** 一整颗球，两头各盖一块；75 度以下的两头开口 */
export function ball(lat) {
  const top = Math.min(lat, 75), s = M.bricks({ n: 12, lats: M.flatRows(top, Math.max(1, Math.round(top / 15))), shift: 0, wide: 1, tall: 1 });
  if (top === 75) for (const k of [75, -75]) s.face(range(12, (i) => at(k, (i - 0.5) * 30)), { color: 0, line, euler: true });
  return plain(s, lat);
}

const X = [1, 0, 0], UP = [0, 1, 0];
/** 三条带子互相垂直，谁在里谁在外有几种排法 */
const Z = [0, 0, 1], THREE = [[X, UP, Z], [UP, X, Z], [Z, UP, X], [X, Z, UP]];
/** 带随机的图案：不合规矩就换一把再画，一层坏了不连累别的层 */
const lucky = (lat, draw) => { for (let i = 0; i < 6; i++) { const s = plain(draw(), lat); if (s) return s; } return null; };
/** 1 级画得到的一圈太矮，两层贴不贴着看着都一样，放得下就行（不照 tight 管） */
const loose = (lat) => (lat < 30 ? { tight: undefined } : {});
/** 两张图纸并成一张（互相不挨着的） */
const join = (a, b) => { const s = new Sheet(); for (const q of [a, b]) { const id = q.nodes.map((n) => s.node(n.p, n.color)); for (const f of q.frames) s.line(id[f.a], id[f.b], f); for (const x of q.shells) s.shells.push({ ...x, nodes: x.nodes.map((n) => id[n]) }); } return s; };
/** 几层都画得出来才算 */
export const all = (layers) => (layers.every((l) => l?.sheet) ? layers : null);

export default [
  { id: 'trails', name: '星轨', lat: 0, make(r, lat) {
    const k = lat ? r.int(5, 7) : 8, high = Math.min(lat, 30), rows = high < 5 ? [0] : M.flatRows(high - 2.2, high > 20 ? r.int(4, 5) : r.pick([2, 2, 3])), rot = spin([1, 0, 0.3], r.num(15, 32)), full = r.num(0.6, 0.8), inner = r.num(0.26, 0.4);
    return all(range(k, (i) => ({ ratio: inner + ((1 - inner) * i) / (k - 1), sheet: lucky(lat, () => trails(r, { rows, full, band: high ? 0.45 : 0 })), rot, colors: fade })));
  } },
  { id: 'sleeves', name: '水袖', lat: 0, tight: 1.15, make(r, lat) {
    // 一圈比一圈多转一点，拧成一卷。face 让最外圈的口对着看的人，不然只看得见一条边
    const k = r.int(6, 8), step = r.pick([-1, 1]) * r.num(14, 24), tilt = r.num(28, 42), face = r.num(-65, -5), n = 20, half = Math.min(lat, r.num(4.5, 6) * (lat >= 30 ? 1.5 : 1)), s = new Sheet();
    if (lat) hoop(s, n, -half, half); else range(12, (i) => s.line(s.node(at(0, i * 30)), s.node(at(0, (i + 1) * 30)), { color: line }));
    const sheet = plain(s, lat);
    return sheet && range(k, (i) => ({ ratio: 1.15 ** (i - k + 1), sheet, rot: chain(spin(UP, face + (k - 1 - i) * step), spin(X, tilt)), colors: ramp(i / (k - 1)) }));
  } },
  { id: 'lily', name: '睡莲', lat: 15, tight: 1.15, make(r, lat) {
    const k = r.int(4, 6), n = r.pick([12, 14, 16]), base = -Math.min(lat, 42), open = r.num(15, 18), belly = r.num(0.36, 0.45);
    return all(range(k, (i) => { const t = i / (k - 1); return { ratio: 0.42 + 0.58 * t, sheet: plain(folded({ n, base, top: -base * (1 - t) * 0.92 + (base + open) * t, belly, off: (i % 2) / 2 }), lat), colors: ramp(0.05 + 0.95 * t) }; }));
  } },
  { id: 'comets', name: '彗星', lat: 0, bare: true, make(r, lat) {
    // 几颗绕同一颗恒星跑，一层一条轨道：像原子、像玫瑰、东一条西一条
    const k = lat ? r.int(6, 8) : r.int(7, 9), way = r.pick(['atom', 'rose', 'wild']), tilt = r.num(50, 75), dir = r.pick([1, 2]);
    const lean = (i) => (way === 'atom' ? [(i % 3) * 120 + Math.floor(i / 3) * 20, tilt] : way === 'rose' ? [(i * 360) / k, tilt] : [i * 137.5, 20 + ((i * 53) % 110)]);
    return all(range(k, (i) => { const n = 1 + ((i * dir) % 3), long = n === 1 ? 0.88 : 0.8, [turn, down] = lean(i); return { ratio: 0.36 + (0.64 * i) / (k - 1), sheet: plain(comets({ k: n, h: Math.min(lat, r.num(8, 14)), long }), lat), rot: chain(spin(UP, turn), spin(X, down)), colors: tail(n, long, (i % 2) * 2) }; }));
  } },
  { id: 'hills', name: '千里江山', lat: 60, bare: true, tight: 1.15, make(r, lat) {
    // 一层一道山，外面的矮、里面的高。山顶往上是天：云挂在外面两层，平着看正好在山尖上头，底边都是平的
    const k = r.int(4, 6), base = -40, high = Math.min(lat, 75) - 0.6;
    const land = []; for (let i = 0; i < k; i++) { const t = i / (k - 1), sheet = lucky(lat, () => ridge(r, { n: r.pick([12, 14, 16]), base, top: -base * (1 - t) * 0.95 + (base + 17) * t, snow: i < k - 1 })); if (!sheet) return null; land.push({ t, sheet }); }
    // 最外一层两圈云，往里一层一圈，错开着挂
    const turn = r.num(0, 360), low = Math.min(23, high - 41), top = high - 18, rows = [[k - 1, { n: 3, y: low, lobes: 4, turn }], [k - 1, { n: 2, y: top, lobes: 3, wide: 15, turn: turn + 40 }], [k - 2, { n: 3, y: (low + top) / 2 - 3, lobes: 3, turn: turn + 70 }]];
    return all(land.map(({ t, sheet }, i) => {
      const on = rows.filter(([j]) => j === i), sky = on.length ? lucky(lat, () => { const s = new Sheet(); for (const [, o] of on) drift(r, s, o); return s; }) : null;
      return { ratio: 0.42 + 0.58 * t, sheet: on.length ? sky && plain(join(sheet, sky), lat) : sheet, colors: (p) => { const f = ramp(0.1 + 0.9 * t)(p), air = { pale: blend(p.tones[1], WHITE, 0.3), dim: blend(p.tones[1], p.tones[0], 0.22) }; return (tone) => (air[tone] ? [...air[tone], 255] : f(tone)); } };
    }));
  } },
  { id: 'carousel', name: '旋转木马', lat: 45, make(r, lat) {
    return all([{ ratio: 0.45, sheet: plain(horses(r.int(5, 6), 26), lat) }, { ratio: 0.82, sheet: plain(horses(r.int(7, 8), 26), lat), from: 1 }, { ratio: 1, sheet: plain(canopy({ n: r.pick([12, 16, 20]), top: Math.min(lat - 1, 69), eave: 28, floor: -30 }), lat) }]);
  } },
  { id: 'chandelier', name: '水晶灯', lat: 45, bare: true, tight: 1.15, make(r, lat) {
    const n = r.pick([20, 24]);
    return all([[0.62, 36, n / 2, 9, 0], [1, 4, n, 14, 6], [0.76, -12, n / 2 + 4, 13, 6], [0.58, -26, n / 2, 12, 0]].map(([ratio, y, m, drop, candle]) => ({ ratio, sheet: plain(tier({ n: m, lat: y, drop, candle }), lat) })));
  } },
  { id: 'train', name: '小火车', lat: 15, tight: 1.15, make(r, lat) {
    const full = lat >= 75, cars = lat < 30 ? 8 : r.int(5, 6), k = unitOf(cars), low = lat < 30 ? 4.3 * k - 14.6 : -8 * k, look = r.pick([['coach'], ['coach', 'coach', 'tank'], ['coach', 'coal'], ['coal', 'tank', 'coach']]), sheet = plain(train({ low, kinds: range(cars, (i) => look[i % look.length]), high: lat - 1 }), lat), n = noise(r), hill = r.num(10, 14);
    const paintOf = (p) => { const [dark, mid, pale] = byLight(p); return { engine: mid, trim: pale, iron: blend(shade(dark, 0.55), WHITE, 0.2), lamp: [255, 224, 130], car0: blend(dark, WHITE, 0.15), car1: mid, car2: blend(dark, mid, 0.5), coal: shade(dark, 0.3), rail: shade(mid, 0.55), wheel: blend(shade(dark, 0.5), WHITE, 0.36), smoke: blend(pale, WHITE, 0.7), beam: blend(shade(mid, 0.4), [255, 224, 130], 0.45), line: shade(dark, 0.45) }; };
    // 远处：地平线上还亮着，衬出两重黑黑的山，天上有星星，下面是田。画不到顶的时候只立一圈山
    const view = (p) => {
      const [dark, mid] = byLight(p), sky = [mid, blend(mid, dark, 0.6), shade(dark, 0.6), shade(dark, 0.32), shade(dark, 0.2)];
      return (q) => {
        const c = Math.max(0.3, Math.cos(q.lat * RAD)), ridge = (f, z, o) => n((q.x * f) / c, z, (q.z * f) / c, o), y = q.lat - low;
        if (y < 0) return shade(dark, 0.22 + 0.12 * (Math.floor(-y / 6) % 2));
        if (!full) return blend(shade(dark, 0.2), blend(dark, mid, 0.5), y / 45);
        if (y < hill * 0.8 + 10 * ridge(6, 5, 2)) return shade(dark, 0.14);
        if (y < hill * 1.9 + 24 * ridge(2.6, 1, 3)) return shade(dark, 0.36);
        if (y > 44 && n(q.x * 40, q.y * 40, q.z * 40) > 0.66) return glow([255, 255, 240]);
        const u = Math.min(0.999, Math.max(0, (y - 12) / 70)) * 4, i = Math.floor(u);
        return shade(blend(sky[i], sky[i + 1], u - i), 0.75);
      };
    };
    const m = 14, tops = range(m, () => r.num(0.62, 1)), hills = new Sheet(), high = Math.min(lat - 0.6, 34), base = Math.max(-lat, low - 6), P = (y, x) => at(y, (x * 360) / m), mid = high * 0.3;
    if (!full) tops.forEach((q, i) => { box(hills, base, 0, (i * 360) / m, ((i + 1) * 360) / m, 0); hills.face([P(0, i), P(0, i + 1), P(mid, i + 1), P(high * q, i + 0.5), P(mid, i)], { color: 0, line, euler: [true] }); });
    return all([{ ...loose(lat), ratio: 0.9, sheet: full ? ball(lat) : plain(hills, lat), cells: (p) => paint(view(p)), colors: (p) => () => [...shade(byLight(p)[0], 0.4).map(Math.round), 255] }, { ...loose(lat), ratio: 1, sheet, colors: (p) => { const c = paintOf(p); return (tone) => [...c[tone].map(Math.round), 255]; } }]);
  } },
  { id: 'firewheel', name: '风火轮', lat: 15, make(r, lat) {
    const sheet = plain(flames({ n: r.pick([12, 15, 18]), core: 2.6, top: Math.min(lat, r.num(21, 27)), lean: r.num(0.45, 0.9) }), lat), from = r.int(0, 2), [a, b, c] = r.pick([[110, 70, 0], [40, 100, 160], [20, 80, -10]]);
    return sheet && [[0.5, a], [0.88, b], [1, c]].map(([ratio, deg]) => ({ ratio, sheet, rot: spin([1, 0, 0.3], deg), from }));
  } },
  { id: 'serpent', name: '衔尾蛇', lat: 15, make(r, lat) {
    return all(r.pick(THREE).map((a, i) => ({ ratio: [0.7, 0.85, 1][i], sheet: lucky(lat, () => serpent({ n: r.pick([20, 22, 24]), wide: r.num(7, 8.6), sway: r.num(2.5, 5), waves: r.int(3, 5) })), rot: chain(lift(a), spin(UP, r.num(0, 360))), from: i })));
  } },
];
