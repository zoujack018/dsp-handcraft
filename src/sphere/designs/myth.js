// 神话、星图和奇物
import { RAD, add, at, cross, dot, latOf, lift, mul, slerp, spin, sub, turn, unit } from '../vec.js';
import * as M from '../motifs.js';
import { baseOf, byLight, chosen, truly } from '../colors.js';
import { Sheet } from '../sheet.js';
import { plain, range } from '../kit.js';
import { cells, glow, local, mix, noise, ramp, shade, sketch } from '../paint.js';
import { easel, globe } from './canvas.js';
const FRONT = 124, WHITE = [255, 255, 255], INK = [10, 10, 18];
const mod = (a, n) => ((a % n) + n) % n, gapOf = (a, b) => mod(a - b + 180, 360) - 180, clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
/** 左右对称的线描：右边画一半，左边照着翻 */
const both = (list) => list.flatMap((s) => [s, { ...s, p: s.p.map(([x, y]) => [-x, y]) }]);
/** 尖角：同一个点写两遍，曲线到这里就折 */
const sharp = (...p) => p.flatMap((v) => (v.length > 2 ? [[v[0], v[1]], [v[0], v[1]]] : [v]));
/** 鱼鳞、羽毛：一排排圆头往下盖。回 { d 离边几度, u 横着偏多少, v 往下多少, j 第几排, key 哪一片 }，size 赤道上一圈几片 */
const scales = (size, over = 0.62) => {
  const rho = 540 / size / 2.1, tier = rho * over;
  return (p) => {
    const c = Math.cos(p.lat * RAD);
    for (let j = Math.max(0, Math.ceil((p.lat - rho + 90) / tier)); j < 400; j++) { // 从最下面盖着的那排往上找
      const l = j * tier - 90, n = Math.max(5, Math.round(size * Math.cos(clamp(l, -89, 89) * RAD))), w = 360 / n, k = Math.floor((p.lon + (j % 2 ? w / 2 : 0)) / w), u = (mod(p.lon + (j % 2 ? w / 2 : 0), w) - w / 2) * c, d = rho - Math.hypot(u, p.lat - l);
      if (d >= 0) return { d, u, v: l - p.lat, j, key: mod(k, n) * 7.13 + j * 3.77, rho };
    }
    return { d: 0, u: 0, v: 0, j: 0, key: 0, rho };
  };
};
const hash = (k) => { const v = Math.sin(k * 127.1 + 11.7) * 43758.5; return v - Math.floor(v); };
/** 五角星：离中心 (x, y)，big 多大。里面是 true */
const star5 = (x, y, big, turn = 90, thin = 0.42) => { const o = mod(Math.atan2(y, x) / RAD - turn + 36, 72) - 36, d = Math.hypot(x, y) / big; const a = Math.abs(o) * RAD, k = Math.sin(36 * RAD) * thin, c = 1 - Math.cos(36 * RAD) * thin; return d * (Math.sin(a) * c + Math.cos(a) * k) < k; };

/** 离一圈的中心 d 度、朝 o 度方向的点，中心在这层的极点上 */
const polar = (d, o) => at(90 - d, o);
/** 以 c 为中心、半径 big 度的圆上的点 */
const rim = (c, big, o) => { const [x, y, z] = polar(big, o), q = lift(c); return turn(q, [x, y, z]); };

/** 顺着一条曲线量：过 pts 这些点。回 (x, y) => [离线多远（左负右正）, 走到几成, 全长] */
const track = (pts) => {
  const q = pts.slice(1).flatMap((_, i) => range(6, (k) => { const t = k / 6, [a, b, c, d] = [-1, 0, 1, 2].map((j) => pts[clamp(i + j, 0, pts.length - 1)]); return [0, 1].map((j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3)); })).concat([pts.at(-1)]), at = [0];
  q.slice(1).forEach((b, i) => at.push(at[i] + Math.hypot(b[0] - q[i][0], b[1] - q[i][1])));
  return (x, y) => { let best = [99, 0, at.at(-1)]; for (let i = 1; i < q.length; i++) { const [ax, ay] = q[i - 1], ux = q[i][0] - ax, uy = q[i][1] - ay, l = ux * ux + uy * uy, t = clamp(((x - ax) * ux + (y - ay) * uy) / l), dx = x - ax - ux * t, dy = y - ay - uy * t, d = Math.hypot(dx, dy); if (d < Math.abs(best[0])) best = [d * (ux * dy - uy * dx > 0 ? -1 : 1), (at[i - 1] + t * Math.sqrt(l)) / at.at(-1), at.at(-1)]; } return best; };
};

/** 一条带子：沿着 mid 这串点走，half 每个点上半宽几度，最后一点收成尖。回左右两排节点 */
function strip(s, mid, half, tone, start) {
  const side = (i, k) => { const a = mid[Math.max(0, i - 1)], b = mid[Math.min(mid.length - 1, i + 1)], v = mid[i], w = unit(cross(sub(b, a), v)); return unit(add(v, mul(w, Math.tan(half[i] * k * RAD)))); };
  const rows = mid.map((v, i) => (i === mid.length - 1 ? [v] : i === 0 && start ? start : [side(i, -1), side(i, 1)]));
  rows.slice(1).forEach((b, i) => { const a = rows[i]; s.face([...a, ...[...b].reverse()], { color: tone(i), line: 'line' }); });
  return rows;
}
export default [
  { id: 'scarab', name: '圣甲虫', lat: 60, hues: [{ line: [255, 200, 74], tones: [[24, 66, 196], [44, 200, 186], [222, 62, 30]] }], make(r, lat) {
    const sheet = globe(lat), here = local(r.num(20, 23), FRONT), disc = r.num(14, 16), low = disc + r.num(6, 8), step = r.pick([9, 10, 11.25]), gems = r.pick([[0, 1, 2], [1, 0, 2], [0, 2, 1], [2, 1, 0]]);
    const bug = sketch([
      ...both([
        { p: sharp([8, -27, 1], [17, -25], [19, -17, 1], [15, -10]), wide: 5, tone: 3 }, { p: sharp([14, -42, 1], [23, -42], [27, -36]), wide: 5, tone: 3 }, { p: sharp([10, -55, 1], [20, -58], [23, -66]), wide: 5, tone: 3 },
        { p: sharp([8, -27, 1], [17, -25], [19, -17, 1], [15, -10]), wide: 2.4, tone: 0 }, { p: sharp([14, -42, 1], [23, -42], [27, -36]), wide: 2.4, tone: 0 }, { p: sharp([10, -55, 1], [20, -58], [23, -66]), wide: 2.4, tone: 0 },
      ]),
      { p: [[0, -71], [11, -66], [17.4, -54], [17.6, -42], [15, -26], [9, -19], [-9, -19], [-15, -26], [-17.6, -42], [-17.4, -54], [-11, -66]], tone: 3 },
      { p: [[0, -69], [9.6, -64.4], [15.4, -53.6], [15.6, -43], [13, -36], [-13, -36], [-15.6, -43], [-15.4, -53.6], [-9.6, -64.4]], tone: 0 },
      ...both([{ p: sharp([1.1, -38.4, 1], [11.4, -38.4], [13.4, -44], [13, -53], [8, -62], [1.1, -66, 1]), tone: 1 }, { p: [[6.4, -40], [7.6, -50], [4.4, -61]], wide: 1.3, tone: 4 }]),
      { p: [[0, -36.8], [12, -35.6], [13.6, -29], [9, -24], [0, -23], [-9, -24], [-13.6, -29], [-12, -35.6]], tone: 0 }, { p: [[0, -35], [10.4, -34], [11.4, -29.6], [7.6, -25.8], [0, -25], [-7.6, -25.8], [-11.4, -29.6], [-10.4, -34]], tone: 2 },
      { p: sharp([-8, -24, 1], [-7.6, -18.4], [-4, -20, 1], [0, -16.6, 1], [4, -20, 1], [7.6, -18.4], [8, -24, 1]), tone: 0 },
    ]);
    const draw = (pal) => {
      const [dark] = byLight(pal), gem = gems.map((i) => pal.tones[i]), gild = baseOf(pal).line, gold = pal.real ? gild : mix(gild, [255, 206, 90], 0.5), night = truly(pal, dark) ? [14, 20, 58] : shade(dark, 0.24), sun = [255, 84, 26];
      return (p) => {
        const [x, y] = here(p), d = Math.hypot(x, y), a = Math.abs(Math.atan2(x, -y) / RAD), t = clamp((a - 14) / 130);
        // 夜里的星：古埃及墓顶那样，一排排五角金星，横竖都齐
        const row = Math.round(p.lat / 18), n = Math.max(4, Math.round(20 * Math.cos(row * 18 * RAD))), w = 360 / n, sx = (mod(p.lon - FRONT + (row % 2 ? w / 2 : 0), w) - w / 2) * Math.cos(p.lat * RAD);
        const outer = 47 + 17 * Math.sin(Math.PI * clamp(0.16 + t * 0.7)) - 20 * clamp((t - 0.7) / 0.3) ** 2, split = low + (outer - low) * 0.36;
        let c = star5(sx, p.lat - row * 18, 6.4) && d > outer + 5 ? gold : night;
        if (d < disc) c = d > disc - 1.8 ? gold : glow(mix(sun, [255, 190, 90], 0.55 * (1 - d / disc)));
        if (a < 144 && d > low - 1.8 && d < outer) {
          // 两排羽毛，里短外长，根根描金边，羽尖是圆的
          const k = d < split ? 0 : 1, w = step * (k ? 1 : 1.5), s0 = a + (k ? 0 : w / 2), i = Math.floor(s0 / w), side = Math.min(mod(s0, w), w - mod(s0, w)) * RAD * d, wide = (w * RAD * d) / 2, end = (k ? outer : split) - 5 * (1 - Math.min(1, side / wide)) ** 2;
          if (d < low) c = gold; else if (d > end) c = k ? night : gem[i % 2 ? 1 : 0]; else if (d > end - 1.7 || side < 0.8) c = gold; else c = k ? (d < split + (outer - split) * 0.42 ? gem[i % 2 ? 1 : 0] : d < split + (outer - split) * 0.52 ? gold : gem[i % 2 ? 0 : 1]) : gem[2];
        }
        return bug(x, y, c, [gold, gem[0], gem[1], night, mix(gem[0], WHITE, 0.35)]);
      };
    };
    return sheet && [easel(sheet, draw, { along: true, dim: 0.8 })];
  } },
  { id: 'kitsune', name: '九尾狐', lat: 60, make(r, lat) {
    const n = noise(r), sheet = globe(lat), here = local(-1, FRONT), root = local(-18, FRONT, 175), long = range(9, (i) => 92 + 14 * Math.sin((Math.PI * (i + 0.5)) / 9) + r.num(-6, 6)), sway = r.pick([-1, 1]), bend = range(9, () => r.num(7, 12)), fires = range(16, () => ({ at: local(r.num(-58, 60), FRONT + r.num(90, 270), 12), big: r.num(3.4, 6) })), white = r.odds(0.5);
    const head = sketch([
      ...both([{ p: sharp([4, 9, 1], [15, 26], [18.5, 31, 1], [20.5, 18], [18, 5, 1]), tone: 3 }, { p: sharp([5.4, 10, 1], [15, 24], [17.6, 27.4, 1], [18.8, 17], [16.6, 6, 1]), tone: 0 }, { p: sharp([9, 11, 1], [14.6, 20], [16.6, 23, 1], [16.6, 14], [15, 8, 1]), tone: 3 }]),
      { p: sharp([0, 13], [11, 11], [19, 5], [23, -4, 1], [16, -7], [9, -14], [4, -20], [0, -21.4], [-4, -20], [-9, -14], [-16, -7], [-23, -4, 1], [-19, 5], [-11, 11]), tone: 3 },
      { p: sharp([0, 11.6], [10, 9.6], [17.4, 4], [20.6, -3, 1], [15, -5.4], [8, -12.4], [3.4, -18.4], [0, -19.8], [-3.4, -18.4], [-8, -12.4], [-15, -5.4], [-20.6, -3, 1], [-17.4, 4], [-10, 9.6]), tone: 0 },
      ...both([{ p: sharp([20.6, -3, 1], [13, 0], [6, -3], [2.6, -9], [2.4, -18.6], [8, -12.4], [15, -5.4]), tone: 1 }, { p: sharp([3, -3.2, 1], [7, 4], [17, 7.6, 1], [14.4, 0.4], [8, -4]), tone: 3 }, { p: sharp([5.2, -1.6, 1], [8.4, 2.8], [14.4, 5, 1], [12.4, 0.6], [8, -2]), tone: 2 }, { p: [[9.8, 3], [9.8, -1.4]], wide: 1.7, tone: 3 }, { p: [[4.4, 7.6], [8, 9.2]], wide: 2.2, tone: 1 }]),
      { p: [[-2.8, -16.8], [2.8, -16.8], [0, -20.6]], tone: 3 }, { p: sharp([0, 11, 1], [1.8, 6.6], [0, 2, 1], [-1.8, 6.6]), tone: 4 },
    ]);
    const chest = sketch([{ p: sharp([-17, -8, 1], [-20, -24], [-15, -30, 1], [-13, -27], [-10, -40, 1], [-7, -33], [0, -48, 1], [7, -33], [10, -40, 1], [13, -27], [15, -30, 1], [20, -24], [17, -8, 1]), tone: 1 }]);
    const draw = (pal) => {
      const [dark, mid, pale] = byLight(pal), warm = chosen(pal, mid) ? mid : mix([255, 104, 28], mid, 0.25), fur = white ? mix(pale, WHITE, 0.6) : warm, tip = white ? warm : mix(pale, WHITE, 0.6), night = shade(dark, 0.2), fire = white ? [255, 120, 60] : [70, 190, 255], deep = shade(white ? mix(fur, dark, 0.5) : fur, 0.42);
      return (p) => {
        const [x, y] = here(p), q = root(p);
        let c = mix(night, shade(mix(dark, mid, 0.3), 0.7), 0.5 + n(p.x * 2, p.y * 2, p.z * 2, 2));
        for (const f of fires) { const v = f.at(p); if (!v) continue; const d = Math.hypot(v[0], v[1] * (v[1] > 0 ? 0.55 : 1)) / f.big; if (d < 1) c = glow(mix(WHITE, fire, d * 1.4)); else if (d < 1.8) c = mix(c, fire, (1.8 - d) * 0.6); }
        if (q) {
          const l = Math.hypot(...q), o = Math.atan2(q[1], q[0]) / RAD;
          // 单数的尾巴压在双数的上面
          for (const i of [0, 2, 4, 6, 8, 1, 3, 5, 7]) {
            const t = l / long[i], aim = -14 + i * 26; if (t > 1.02) continue;
            const mid0 = aim + sway * bend[i] * Math.sin(t * Math.PI * 1.5), off = gapOf(o, mid0) * RAD * Math.sin(Math.min(l, 90) * RAD) / RAD, w = 13.5 * Math.sin(Math.PI * clamp(t) ** 0.8) ** 0.75 + 0.4, e = Math.abs(off) - w;
            if (e > 0.8) continue;
            const hair = 0.07 * Math.sin(off * 1.9 + i) + 0.05 * Math.sin(off * 0.7 + i * 2), pure = t > 0.66 + hair;
            c = e > -1.3 ? deep : pure ? (off * sway > w * 0.45 ? mix(tip, fire, 0.35) : glow(tip)) : mix(fur, deep, clamp(0.5 * (off * sway) / w + 0.28 * Math.sin(off * 1.3 + t * 9) * (1 - t)));
          }
        }
        const back = Math.hypot(x / 25, (y - 2) / 26); if (back < 1.3) c = mix(c, deep, clamp((1.3 - back) / 0.4) * 0.6);
        c = chest(x, y, c, [fur, white ? tip : mix(WHITE, pale, 0.3)]);
        return head(x, y, c, [fur, white ? mix(tip, fur, 0.2) : mix(WHITE, pale, 0.2), glow([255, 214, 60]), INK, white ? [230, 40, 40] : [255, 226, 120]]);
      };
    };
    return sheet && [easel(sheet, draw, { along: true, dim: 0.85 })];
  } },
  { id: 'owl', name: '猫头鹰', lat: 60, make(r, lat) {
    const sheet = globe(lat), here = local(-4, FRONT), size = r.pick([24, 28, 32]), coat = scales(size), eye = r.num(14.5, 16.5), gapX = eye + 1.5, look = r.num(-2, 2), hot = r.pick([[255, 196, 30], [255, 112, 30], [120, 236, 90], [70, 214, 255]]), heart = r.odds(0.5);
    const face = sketch([
      ...both([{ p: sharp([0, 6, 1], [9, 25], [22, 34], [35, 47, 1], [40, 28], [31, 16], [14, 12]), tone: 0 }, { p: sharp([1, 9, 1], [11, 25.6], [23, 34.4], [33.4, 43, 1], [36.6, 29], [27, 21], [13, 17]), tone: 1 }]),
      { p: sharp([-5, 4], [0, 8], [5, 4], [3.4, -5], [0, -12, 1], [-3.4, -5]), tone: 0 }, { p: sharp([-3.4, 3.4], [0, 6], [3.4, 3.4], [2.2, -4], [0, -9, 1], [-2.2, -4]), tone: 2 },
      ...both([10, 15, 20].map((x) => ({ p: [[x, -58], [x + 0.6, -66]], wide: 4, tone: 2 }))),
    ]);
    const draw = (pal) => {
      const [dark, mid, bright] = byLight(pal), pale = chosen(pal, bright) ? bright : mix(bright, [250, 240, 222], 0.5), brown = shade(dark, 0.55);
      return (p) => {
        const [x, y] = here(p), side = Math.abs(gapOf(p.lon, FRONT)), f = coat(p), k = 1 - (f.v + f.rho) / f.rho / 2, belly = side < 46 + 6 * Math.cos((p.lat + 20) * 3 * RAD) && p.lat < 2;
        let c = belly ? (f.d < 1.4 ? mix(mid, pale, 0.5) : (heart ? Math.hypot(f.u, f.v - 1) < 2.2 : Math.abs(f.u) < 1.2) ? mix(mid, dark, 0.4) : pale) : f.d < 1.4 ? mix(mid, pale, 0.35) : Math.abs(f.u) < 1 ? shade(dark, 0.6) : mix(shade(dark, 0.85), mid, 0.25 + 0.4 * hash(f.key));
        for (const s of [-1, 1]) {
          const ex = x - s * gapX, ey = y - 14, d = Math.hypot(ex, ey), o = Math.atan2(ey, ex);
          if (d < eye + 9) c = d > eye + 7.4 ? brown : Math.abs(Math.sin(o * 11)) < 0.35 ? mix(pale, mid, 0.6) : mix(pale, WHITE, 0.35);
          if (d < eye && !(Math.abs(x) < 13 && y > 9 + 1.75 * Math.abs(x))) c = d > eye - 1.8 ? INK : d < eye * 0.5 ? (Math.hypot(ex + 2.6 - look * 0.2, ey - 3) < 2.2 ? glow(WHITE) : INK) : glow(mix(hot, shade(hot, 0.45), clamp((d / eye - 0.5) * 1.3)));
        }
        return face(x, y, c, [brown, mix(mid, dark, 0.4), [255, 170, 40]]);
      };
    };
    return sheet && [easel(sheet, draw, { along: true, dim: 0.85 })];
  } },
  { id: 'kun', name: '北冥有鲲', lat: 45, make(r, lat) {
    const n = noise(r), sheet = globe(lat), here = local(r.num(-9, -5), FRONT + 3), big = r.num(17, 20), far = local(-10, FRONT + 180), row = r.num(-7, 3), houses = [-25, -17.5, 5.5, 12].map((x, i) => ({ x: x + r.num(-0.6, 0.6), w: r.pick([5, 6]), h: [5, 8, 8.5, 5][i] + r.num(-0.5, 3), key: i })), tiers = r.pick([3, 4]), flip = r.pick([1, -1]), clouds = range(16, (i) => { const lon = i * 22.5 + r.num(-6, 6), la = r.num(-60, -38); return range(3, (j) => ({ lon: lon + r.num(-6, 6), lat: la - j * 3.2, half: r.num(5, 9) + j * 3 })); }).flat();
    const land = (x) => (x < -33 || x > 21 ? -99 : 16 + 7.5 * Math.sin((Math.PI * (x + 33)) / 54) ** 0.7 + 0.8 * Math.sin(x * 0.9)), back = [[-52, -3], [-51, 7], [-42, 15], [-24, 19], [0, 17.4], [20, 12], [34, 9], [44, 12]], under = [[45, 7], [32, -0.6], [14, -9], [-8, -16], [-28, -18], [-43, -14.6], [-50.6, -9]];
    const tail = [{ p: sharp([42, 13, 1], [44, 22], [52, 30], [63, 33, 1], [60, 22], [53, 14], [46, 9]), tone: 0 }, { p: sharp([43, 9, 1], [54, 13], [64, 13], [75, 6, 1], [65, 2], [54, 3], [44, 6, 1]), tone: 0 }], fish = [...back, ...under];
    // 先描一圈亮边，再画身子
    const whale = sketch([...tail.map((q) => ({ p: [...q.p, q.p[0]], wide: 3, tone: 3 })), { p: [...fish, fish[0]], wide: 3, tone: 3 }, ...tail, { p: fish, tone: 0 },
      { p: sharp([-51.6, -5, 1], [-40, -6.4], [-29, -3.6], [-14, -5], [4, -4], [24, 0], [38, 6, 1], [32, -0.6], [14, -9], [-8, -16], [-28, -18], [-43, -14.6], [-50.6, -9]), tone: 1 },
      ...range(3, (i) => ({ p: [[-48 + i * 2, -7.6 - i * 2.7], [-34, -8.4 - i * 3], [-16, -7.8 - i * 2.8], [2 - i * 6, -6.6 - i * 2.6]], wide: 1.1, tone: 2 })),
      { p: sharp([-20, -7, 1], [-9, -8], [-1, -18], [4, -28], [12, -35, 1], [-2, -33], [-14, -22]), tone: 3 }, { p: sharp([-18, -8.6, 1], [-10, -9.6], [-3, -19], [1.6, -27], [8, -33, 1], [-1, -31], [-12.4, -21]), tone: 0 },
      { p: [[-37, 1], [-31.5, 3.4], [-26, 1]], wide: 1.5, tone: 1 }, { p: [[-32.8, -0.2], [-30.4, -0.2]], wide: 3.4, tone: 4 },
    ]);
    const draw = (pal) => {
      const [dark, mid, pale] = byLight(pal), sky = [mix(mid, pale, 0.7), mix(mid, pale, 0.2), mid, mix(mid, dark, 0.55), dark, shade(dark, 0.62)], belly = mix(pale, WHITE, 0.4), lit = [255, 208, 96], hull = shade(dark, 0.3);
      return (p) => {
        const [x0, y] = here(p), x = x0 * flip, t = clamp((p.lat + 68) / 125), swirl = n(p.x * 2.2, p.y * 5, p.z * 2.2, 2);
        let c = ramp(sky, Math.floor((t + swirl * 0.09) * 12) / 12);
        if (p.lat > -14 && n(p.x * 38, p.y * 38, p.z * 38) > 0.6) c = glow([255, 252, 230]);
        // 城背后一轮大月亮，背面还有一座月下的山
        const m = Math.hypot(x - row, y - 32); if (m < big) c = glow(mix([255, 244, 214], pale, 0.25 + 0.5 * n(p.x * 6, p.y * 6, p.z * 6, 2))); else if (m < big * 2.1) c = mix(c, belly, 0.45 * (1 - (m - big) / big / 1.1) ** 2);
        const [u, v] = far(p); if (Math.hypot(u, v) < 78 && v < 30 - Math.abs(u) * 0.9 + 5 * n(u / 9, v / 9, 3, 2) && Math.abs(u) < 60) c = mix(shade(dark, 0.5), mix(mid, pale, 0.4), clamp((v - 8 + 6 * n(u / 5, v / 14, 9)) / 22));
        for (const q of clouds) { const e = Math.hypot(Math.max(0, Math.abs(gapOf(p.lon, q.lon)) - q.half), p.lat - q.lat); if (e < 2.6) c = p.lat > q.lat + 0.8 ? belly : mix(belly, mid, 0.4); }
        const h = land(x);
        if (h > -50 && y > 8) {
          // 背上的城：山坡、房子、当中一座塔，窗里亮着灯
          for (const b of houses) { const z = y - land(b.x) + 1.5, e = Math.abs(x - b.x); if (z > 0 && z < b.h && e < b.w / 2) c = z > 2 && mod(z, 3) < 1.7 && mod(x - b.x + 30 + (b.w === 6 ? 1.5 : 0.8), 3) < 1.6 ? glow(lit) : hull; else if (z >= b.h && z < b.h + 3.6 && e < (b.w / 2 + 1.8) * (1 - (z - b.h) / 3.8)) c = shade(mix(dark, [150, 40, 30], 0.5), 0.8); }
          const z = y - land(-6) + 1.5, e = Math.abs(x + 6), k = Math.floor(z / 6), w = 5.4 - k * 0.95;
          if (z > 0 && k < tiers) { if (mod(z, 6) > 4 ? e < w + 2.6 - (mod(z, 6) - 4) * 1.2 : false) c = shade(mix(dark, [170, 40, 30], 0.6), 0.85); else if (mod(z, 6) <= 4 && e < w) c = mod(z, 6) > 1 && mod(x + 6 + 30.8, 3) < 1.6 ? glow(lit) : hull; } else if (z >= tiers * 6 && z < tiers * 6 + 5 && e < 1) c = hull;
          if (y < h) c = mix([60, 130, 80], shade(dark, 0.5), clamp(0.2 + (h - y) / 9 + 0.3 * n(x / 3, y / 3, 1)));
        }
        const g = n(p.x * 3 + 5, p.y * 3, p.z * 3, 3), s = n(p.x * 46, p.y * 46, p.z * 46), body = s > 0.52 ? glow(s > 0.64 ? WHITE : pale) : mix(hull, mix(dark, mid, 0.6), clamp(0.1 + g * 1.2));
        return whale(x, y, c, [body, belly, mix(mid, dark, 0.3), mix(pale, mid, 0.3), glow([255, 236, 150])]);
      };
    };
    return sheet && [easel(sheet, draw, { along: true, dim: 0.8 })];
  } },
  { id: 'solluna', name: '日月同辉', lat: 60, make(r, lat) {
    const n = noise(r), sheet = globe(lat), here = local(0, FRONT), far = local(0, FRONT + 180), big = r.num(27, 30), rays = r.pick([12, 14, 16]), tilt = r.num(-6, 6), flip = r.pick([1, -1]), curl = r.num(5, 9);
    const face = sketch([
      ...both([
        { p: [[4, 10], [9, 13.6], [15.4, 12.8], [20, 8.6]], wide: 2, tone: 0 }, { p: sharp([3.6, 3, 1], [10.6, 9], [18.6, 5, 1], [11, -0.4]), tone: 0 }, { p: sharp([6, 3.4, 1], [10.8, 6.8], [16.2, 4.4, 1], [11, 1.4]), tone: 1 }, { p: [[11, 5.6], [11, 2.6]], wide: 3.4, tone: 0 },
        { p: [[18, -4], [15, -8]], wide: 1.2, tone: 3 }, { p: [[20.5, -3], [17, -9.4]], wide: 1.2, tone: 3 },
      ]),
      { p: [[2.4, 9], [2, 2], [3.8, -4.4], [0, -6.6], [-3.8, -4.4]], wide: 1.6, tone: 0 },
      { p: sharp([-7.4, -11.6, 1], [-3, -9.6], [0, -10.8], [3, -9.6], [7.4, -11.6, 1], [3.4, -15.4], [0, -16], [-3.4, -15.4]), tone: 2 }, { p: [[-7.6, -11.6], [0, -12.4], [7.6, -11.6]], wide: 1.2, tone: 0 }, { p: [[-3.4, -19.4], [0, -20], [3.4, -19.4]], wide: 1.4, tone: 3 },
    ]);
    const draw = (pal) => {
      const [dark, mid, pale] = byLight(pal), gold = chosen(pal, mid) ? mid : [255, 178, 40], light = mix(gold, [255, 244, 190], 0.6), silver = chosen(pal, pale) ? pale : mix(pale, [206, 224, 255], 0.75), night = shade(dark, 0.3), ink = shade(dark, 0.22), rust = mix(gold, [196, 44, 20], 0.7), cold = mix(silver, mix(dark, [40, 60, 130], 0.6), 0.62);
      return (p) => {
        const [x, y] = here(p), d = Math.hypot(x, y), o = Math.atan2(y, x) / RAD - tilt, sun = x * flip < 0;
        const sp = n(p.x * 42, p.y * 42, p.z * 42);
        let c = sp > 0.62 ? glow(mix(WHITE, gold, 0.4)) : mix(night, dark, clamp(0.3 + 0.8 * n(p.x * 1.8, p.y * 1.8, p.z * 1.8, 2)));
        // 光芒：日的那半一根直的一根弯的，月的那半细细的一圈针
        const w = 360 / rays, k = Math.round(o / w), long = k % 2 ? 58 : 66, t = (d - big) / (long - big), off = Math.abs(gapOf(o - (k % 2 ? 0 : curl * Math.sin(t * Math.PI * 1.7)), k * w)), half = w * 0.46 * (1 - clamp(t)) * (k % 2 ? 0.8 : 1);
        if (t > 0 && t < 1 && off < half) c = sun ? (off > half - 1.8 * 28 / d ? rust : glow(k % 2 ? gold : light)) : (off > half - 1.8 * 28 / d ? shade(cold, 0.7) : k % 2 ? cold : glow(silver));
        if (d < big + 2.4) c = ink;
        if (d < big) {
          // 木刻的排线：靠边一道道
          const hatch = d > big * 0.72 && mod(y * 0.7 - Math.abs(x) * 0.35, 3) < 1.1;
          c = sun ? (hatch ? rust : glow(mix(light, gold, d / big))) : hatch ? cold : glow(mix(silver, cold, 0.35 * d / big));
          c = face(x, y, c, sun ? [ink, WHITE, [214, 40, 24], rust] : [ink, WHITE, cold, cold]);
          if (Math.abs(x) < 0.8 && y > 9) c = ink;
        }
        // 背面一弯大月牙，抱着一颗星
        const [u, v] = far(p), m = Math.hypot(u, v), cut = Math.hypot(u - 11 * flip, v - 5);
        if (m < 32 && cut > 25) c = m > 30 || cut < 27 ? gold : glow(silver); else if (star5(u - 12 * flip, v - 5, 13)) c = glow(light);
        return c;
      };
    };
    return sheet && [easel(sheet, draw, { along: true, dim: 0.85 })];
  } },
  { id: 'astrolabe', name: '星盘', lat: 90, hues: [{ line: [255, 226, 150], tones: [[36, 58, 96], [176, 122, 56], [240, 200, 110]] }, { line: [255, 226, 150], tones: [[86, 40, 24], [176, 122, 56], [240, 200, 110]] }], tight: 1.03, make(r, lat) {
    // 三层的轴都对着镜头：底下是刻满线的盘，中间是镂空的星图，最外面一根尺子，像真的星盘那样各转各的
    r.next(), r.next(); // 空掷两把，后面掷出来的才和以前一样
    const way = lift(at(0, FRONT)), slip = r.num(14, 18), big = r.num(43, 46), wide = r.num(5.5, 7), many = 36, zenith = 90 - r.num(38, 52), plate = globe(lat), points = r.pick([8, 10, 12]);
    const rete = new Sheet(), arm = new Sheet();
    for (const v of [1, -1]) {
      const P = (p) => (v > 0 ? p : [p[0], -p[1], p[2]]), C = polar(slip, 0), n = 36, put = (pts, color, euler) => rete.face(pts.map(P), { color, line: 'line', euler });
      // 外圈
      for (let i = 0; i < n; i++) put([polar(80, i * 10), polar(80, i * 10 + 10), polar(73, i * 10 + 10), polar(73, i * 10)], 0, [true, false, true, false]);
      // 黄道圈：歪在一边的大圆环
      const e = (k, i) => rim(C, k ? big : big - wide, (i * 360) / many);
      for (let i = 0; i < many; i++) put([e(1, i), e(1, i + 1), e(0, i + 1), e(0, i)], i % 2 ? 1 : 0);
      // 中心一朵星，尖角指着四面八方
      const m = points, hub = range(m, (i) => polar(8.4, ((i + 0.5) * 360) / m));
      put(hub, 1);
      for (let i = 0; i < m; i++) { const l = i % 2 ? 12.6 : 15.5; put([hub[(i + m - 1) % m], hub[i], polar(l, (i * 360) / m)], i % 2 ? 1 : 2); }
      // 星针：长在圈上的一根根火苗
      const flame = (a, b, dir, long, lean) => { const mid = unit(add(a, b)), up = unit(sub(dir, mul(mid, dot(dir, mid)))), aside = unit(cross(mid, up)), go = (l, k) => unit(add(add(mul(mid, Math.cos(l * RAD)), mul(up, Math.sin(l * RAD))), mul(aside, k * RAD))), first = dot(sub(b, a), aside) > 0 ? 1 : -1; put([a, b, go(long * 0.5, lean + 2.4 * first), go(long, -lean * 0.6), go(long * 0.5, lean - 2.4 * first)], 2); };
      for (let i = 0; i < n; i += 3) { const o = i * 10 + 5, room = Math.min(...range(many, (k) => Math.acos(clamp(dot(polar(73, o), e(1, k)), -1, 1)) / RAD)); if (room > 14) flame(polar(73, i * 10), polar(73, i * 10 + 10), [0, 1, 0], Math.min(room - 5, 20), i % 2 ? 2.4 : -2.4); }
      for (let i = 1; i < many; i += many / 6) { const o = (i + 0.5) * 360 / many, tip = Math.acos(clamp(dot(rim(C, big - wide, o), [0, 1, 0]), -1, 1)) / RAD; if (tip > 30) flame(e(0, i), e(0, i + 1), C, Math.min(tip - 21, 16), i % 2 ? 2 : -2); }
    }
    // 尺子：横过正中的一根长条，两头宽，中间鼓一块
    for (const v of [1, -1]) {
      const q = (x, z) => [Math.sin(x * RAD) * Math.cos(z * RAD), v * Math.cos(x * RAD) * Math.cos(z * RAD), Math.sin(z * RAD)], xs = [78, 64, 50, 36, 22, 9], half = [3.6, 2.6, 2.6, 2.6, 2.6, 4.4];
      for (const g of [1, -1]) xs.slice(1).forEach((b, i) => arm.face([q(xs[i] * g, -half[i]), q(b * g, -half[i + 1]), q(b * g, half[i + 1]), q(xs[i] * g, half[i])], { color: i ? 1 : 2, line: 'line' }));
      arm.face([q(9, -4.4), q(9, 4.4), q(0, 9), q(-9, 4.4), q(-9, -4.4), q(0, -9)], { color: 2, line: 'line' });
    }
    const Z = polar(zenith, 90), draw = (pal) => {
      const [dark, mid, pale] = byLight(pal), base = shade(dark, 0.4), thin = mix(mid, pale, 0.45);
      return (p) => {
        const d = 90 - Math.abs(p.lat), up = Math.acos(clamp(p.x * Z[0] + Math.abs(p.y) * Z[1] + p.z * Z[2], -1, 1)) / RAD, sky = up < 90, ring = (v, k, w) => Math.abs(mod(v + k / 2, k) - k / 2) < w;
        if (Math.abs(d - 74) < 1.2 || Math.abs(d - 50) < 0.8 || Math.abs(d - 28) < 0.8) return glow(thin);
        if (d > 74) return p.col % 4 === 0 && d < 80 ? thin : base;
        if (Math.abs(up - 90) < 1.1) return glow(pale);
        const east = Math.atan2(p.x, p.z * Math.cos(zenith * RAD) - Math.abs(p.y) * Math.sin(zenith * RAD)) / RAD;
        return sky ? (ring(up, 15, 0.8) ? thin : ring(east, 30, 0.8 / Math.max(0.1, Math.sin(up * RAD))) && up > 14 ? mix(base, thin, 0.65) : mix(shade(dark, 0.85), mix(dark, mid, 0.5), 1 - up / 90)) : ring(p.lon, 15, 0.7 / Math.max(0.1, Math.sin(d * RAD))) ? mix(base, thin, 0.4) : base;
      };
    };
    const brass = (k) => (pal) => (tone) => { const [, mid, pale] = byLight(pal), gold = mix(pale, [255, 214, 110], chosen(pal, pale) ? 0 : 0.4); return [...(tone === 'line' ? mix(gold, WHITE, 0.4) : tone === 2 ? mix(gold, WHITE, 0.35) : tone === 1 ? gold : mix(gold, mid, 0.35)).map((v) => Math.round(v * k)), 255]; };
    const a = plain(rete, lat), b = plain(arm, lat);
    return plate && a && b && [easel(plate, draw, { ratio: 0.84, rot: way, dim: 0.6 }), { ratio: 0.92, sheet: a, rot: way, colors: brass(1) }, { ratio: 1, sheet: b, rot: way, colors: brass(1) }];
  } },
  { id: 'dragonegg', name: '龙蛋', lat: 75, tight: 1.05, make(r, lat) {
    const { SOLIDS, geodesic, dual, facesOf } = M.meshes, n = noise(r), mesh = dual(geodesic(SOLIDS.icosa(), 5)), size = r.pick([16, 18, 20]), coat = scales(size, 0.7);
    mesh.points = mesh.points.map((p) => { const o = r.num(0, 6.3), [x, y, z] = p, k = r.num(0.2, 1.5) * RAD; return unit(add(p, mul(unit(cross(p, [Math.cos(o), Math.sin(o), Math.sin(o * 3)])), k))); });
    // 裂缝：从上面歪歪扭扭裂下来，前后各一道，中间最宽
    const cracks = [0, 180].map((o) => { const kink = range(6, () => r.num(-13, 13)); return range(6, (i) => ({ v: at(50 - i * 20, FRONT + o + kink[i]), big: [5, 9, 14, 15, 9, 5][i] })); }), pieces = cracks.flatMap((c) => c.slice(1).flatMap((b, i) => range(5, (k) => ({ v: slerp(c[i].v, b.v, k / 5), big: c[i].big + ((b.big - c[i].big) * k) / 5 }))));
    const hole = (v) => Math.min(...pieces.map((q) => Math.acos(clamp(dot(q.v, v), -1, 1)) / RAD - q.big)), faces = facesOf(mesh), shell = new Sheet(), gone = faces.filter((f) => hole(f.mid) < 0), kept = faces.filter((f) => hole(f.mid) >= 0 && f.p.every((p) => Math.abs(latOf(p)) <= lat + 0.4)); // 5 级画不到两极，那里空着
    if (gone.length < 12) return null;
    for (const f of kept) shell.face(f.p, { color: 0, line: 'line' });
    const heat = cells().map((p) => hole([p.x, p.y, p.z])), sheet = plain(shell, lat), ball = globe(lat), looks = range(3, (i) => local(r.num(-3, 3), FRONT + i * 120 + r.num(-10, 10), 60)), iris = r.num(24, 28), [blaze, ember] = r.pick([[[255, 150, 24], [196, 34, 4]], [[255, 150, 24], [196, 34, 4]], [[120, 236, 60], [4, 110, 60]], [[60, 200, 255], [20, 50, 190]]]);
    const skin = (pal) => { const [dark, mid, pale] = byLight(pal), own = chosen(pal, pale), fire = own ? pale : mix(blaze, ember, 0.2); return (p) => {
      const f = coat(p), h = heat[p.i], up = clamp((f.v + f.rho) / f.rho / 1.6), base = mix(shade(dark, 0.7), mix(dark, mid, 0.75), up * 0.8 + 0.25 * n(p.x * 2, p.y * 2, p.z * 2)), c = f.d < 1.3 ? shade(dark, 0.28) : Math.abs(f.u) < 0.9 && f.v < 3 ? mix(mid, pale, 0.6) : base;
      return h < 5 ? (h < 2.4 ? glow(mix(fire, [255, 240, 140], clamp((2.4 - h) / 4))) : mix(c, fire, 0.75)) : h < 13 ? mix(c, fire, 0.5 * (1 - (h - 5) / 8)) : c;
    }; };
    const eye = (pal) => { const [dark, mid, pale] = byLight(pal), own = chosen(pal, pale), fire = own ? pale : blaze, deep = own ? shade(pale, 0.4) : ember, hide = scales(34, 0.7); return (p) => {
      for (const to of looks) {
        const q = to(p); if (!q) continue;
        const [x, y] = q, d = Math.hypot(x, y * 1.12), o = Math.atan2(y, x);
        if (d > iris + 6) continue;
        if (d > iris) return d < iris + 2 ? INK : shade(mix(dark, mid, 0.5), 0.6);
        if (Math.abs(x) < 4.6 * Math.sqrt(Math.max(0, 1 - (y / (iris * 0.86)) ** 2)) ) return [6, 4, 8];
        if (Math.hypot(x + 9, y - 10) < 3) return glow(WHITE);
        const t = d / iris + 0.12 * n(Math.cos(o) * 9, Math.sin(o) * 9, d / 14); return glow(ramp([mix(fire, [255, 252, 170], 0.8), mix(fire, [255, 240, 120], 0.5), fire, mix(fire, deep, 0.7), shade(deep, 0.6)], t));
      }
      const f = hide(p); return f.d < 1.2 ? glow(mix(fire, deep, 0.75)) : mix(shade(dark, 0.3), shade(deep, 0.5), 0.4 + 0.5 * n(p.x * 3, p.y * 3, p.z * 3));
    }; };
    return sheet && ball && [easel(ball, eye, { ratio: 0.86, dim: 0.7 }), easel(sheet, skin, { dim: 0.55 })];
  } },
  { id: 'gears', name: '古机械', lat: 30, hues: [{ line: [255, 226, 150], tones: [[255, 170, 40], [255, 236, 190], [196, 92, 20]] }, { line: [230, 214, 160], tones: [[34, 92, 86], [150, 112, 56], [230, 190, 110]] }], bare: true, tight: 1.05, make(r, lat) {
    const count = r.int(5, 6), axis = at(r.num(44, 58), FRONT + r.pick([-1, 1]) * r.num(10, 40)), T = [26, 22, 18, 15, 12, 10];
    const all = range(count, (i) => {
      const s = new Sheet(), n = T[i], D = 360 / n, half = r.num(7, 9), tooth = r.num(6, 7), P = (y, x) => at(y, x * D), up = i % 2 ? 1 : -1;
      for (let k = 0; k < n; k++) { s.face([P(-half, k), P(-half, k + 0.5), P(-half, k + 1), P(half, k + 1), P(half, k + 0.5), P(half, k)], { color: 0, line: 'line', euler: [true, true, false, true, true, false] }); for (const v of [1, -1]) s.face([P(v * half, k), P(v * half, k + 0.5), P(v * (half + tooth), k + 0.42), P(v * (half + tooth), k + 0.08)], { color: 1, line: 'line', euler: [true, false, true, false] }); }
      return { s: plain(s, lat), n, half, ratio: 1 - i * 0.14, rot: lift(unit(add(axis, mul([r.num(-1, 1), r.num(-1, 1), r.num(-1, 1)], i ? 0.16 : 0)))) };
    });
    const nz = noise(r), draw = (i) => (pal) => { const [dark, mid, pale] = byLight(pal), metal = i % 2 ? mix(mid, pale, 0.25) : mix(pale, [255, 190, 90], chosen(pal, pale) ? 0 : 0.35), { n, half } = all[i]; return (p) => {
      const y = Math.abs(p.lat), g = nz(p.x * 5 + i, p.y * 5, p.z * 5, 3), c = mix(metal, mix(mid, dark, 0.5), clamp(g * 1.6)), u = mod(p.lon, 360 / n) * n / 360;
      return y > half ? shade(c, 0.9) : y > half - 1.6 ? shade(metal, 0.45) : y < 1.5 ? glow(mix(metal, WHITE, 0.4)) : y > half - 4.2 && mod(p.col, 3) === 0 ? shade(dark, 0.4) : c;
    }; };
    return all.every((a) => a.s) ? all.map((a, i) => easel(a.s, draw(i), { ratio: a.ratio, rot: a.rot, dim: 0.6 })).reverse() : null;
  } },
  { id: 'phoenix', name: '凤凰', lat: 60, hues: [{ line: [255, 202, 80], tones: [[30, 104, 226], [44, 196, 214], [226, 44, 40]] }], make(r, lat) {
    const n = noise(r), sheet = globe(lat), wag = r.num(-5, 5), w = r.num(4.6, 5.4), flip = r.pick([1, -1]), here = local(-3, FRONT - 16 * flip), G = ([x, y]) => [-22 + (x + 22) * 1.3, 24 + (y - 24) * 1.3], bigger = (q) => ({ ...q, p: q.p.map(G) });
    // 五根长尾羽，拖着绕到背面去；尾尖一只"眼"
    const tails = [[[14, -6], [26, -9], [42, -4], [58, 8], [66, 22]], [[13, -8], [30, -21], [56, -22], [84, -6], [110, 4], [134, -4]], [[11, -10], [22, -28], [40, -36], [60, -32], [70, -18]], [[9, -11], [13, -34], [34, -54], [68, -54], [100, -40], [130, -40]], [[5, -11], [-4, -30], [-2, -48], [14, -58], [28, -50]]].map((q, i) => q.map(([x, y], k) => [x, y + (k > 2 ? wag * (k - 2) * 0.5 : 0) + (i - 2) * 0.4]));
    const on = tails.map(track), lay = cells().map((p) => { const [x0, y] = here(p), x = x0 * flip; if (x < 2 && y > -20) return null; let best = null; on.forEach((f, i) => { const [d, t, l] = f(x, y), q = Math.hypot(x - tails[i].at(-1)[0], y - tails[i].at(-1)[1]); if (q < 8.6) best = { i, eye: q }; else if (Math.abs(d) < 6.8 && !(best && (best.eye || best.near < Math.abs(d)))) best = { i, near: Math.abs(d), d, t, l: l * t }; }); return best; });
    const body = sketch([
      { p: sharp([22, -15, 1], [6, -17], [-9, -11], [-19, 1], [-24, 13], [-30, 22], [-21, 30], [-14, 20], [-8, 11], [6, 5], [17, -4]), tone: 5 },
      { p: sharp([20, -14, 1], [6, -15.4], [-8, -9.6], [-17.4, 2], [-22.4, 14], [-28, 22], [-21, 28], [-15.2, 19], [-9, 9.6], [5, 4], [15, -4]), tone: 1 },
      { p: sharp([17, -12.6, 1], [5, -13], [-7, -7.6], [-15.4, 3], [-20.6, 15], [-25, 22], [-21, 25], [-17, 17], [-10.4, 7.6], [4, 2]), tone: 0 }, ...range(4, (i) => ({ p: [[-19 + i * 6.4, 13 - i * 6.2], [-14 + i * 6.4, 11 - i * 5.6], [-12 + i * 6.6, 14.6 - i * 5.6]], wide: 1.3, tone: 1 })),
      ...[[[-26, 32], [-33, 38], [-33, 45], [-28, 45]], [[-24, 32], [-26, 40], [-22, 47], [-17, 44]], [[-21, 30], [-17, 37], [-10, 39], [-8, 34]]].flatMap((p) => [bigger({ p, wide: 5, tone: 5 }), bigger({ p, wide: 2.8, tone: 2 })]),
      ...[{ p: sharp([-17, 26], [-20, 33], [-28, 34], [-33, 29], [-43, 24, 1], [-33, 23.6], [-28, 19], [-20, 20]), tone: 1 }, { p: sharp([-18, 27], [-21, 31.6], [-27, 32], [-31.4, 28], [-28, 21], [-20.6, 21.4]), tone: 0 },
      { p: sharp([-33, 23.4, 1], [-34, 17], [-30, 15], [-28.4, 20, 1]), tone: 3 }, { p: sharp([-30.6, 28, 1], [-27, 30.6], [-22.4, 29.6, 1], [-26, 26.6]), tone: 6 }, { p: [[-27, 28.8], [-26.4, 28.8]], wide: 3, tone: 4 }].map(bigger),
    ]);
    // 翅膀：从肩上撒开一把羽毛，三排
    const fan = (sx, sy, from, to, long, k) => (x, y, c, gem, gold, night) => {
      const d = Math.hypot(x - sx, y - sy), a = Math.atan2(y - sy, x - sx) / RAD + (k ? -1 : 1) * 14 * Math.sin((d / long) * 1.6), t = (a - from) / (to - from); if (t < 0 || t > 1 || d < 1) return c;
      const L = long * (0.55 + 0.45 * Math.sin(Math.PI * clamp(0.16 + (k ? 1 - t : t) * 0.62))), row = d < L * 0.33 ? 0 : d < L * 0.6 ? 1 : 2, step = [18, 13, 11][row], i = Math.floor((a - from) / step), side = Math.min(mod(a - from, step), step - mod(a - from, step)) * RAD * d, half = step * RAD * d / 2, end = [L * 0.33, L * 0.6, L][row] - half * 0.9 * (1 - Math.min(1, side / half)) ** 2;
      const open = row === 2 ? half - Math.min(half, 4.3 * Math.sqrt(clamp((L - d) / 7))) : 0; if (d > L + 1) return c; if (row === 2 && side < open) return side > open - 1.4 ? night : c; if (row === 2 && side < open + 1.4) return gold; if (row === 2 && Math.abs(side - half) < 0.7) return mix(gem[(i + k) % 2], WHITE, 0.5); if (d > end) return row === 2 ? (d < end + 1.6 ? night : c) : gem[(row + 1 + k) % 2]; return d > end - 1.6 || side < 0.8 ? gold : gem[row === 0 ? 2 : (i + row + k) % 2];
    };
    const near = fan(2, -2, 18, 112, r.num(62, 68), 0), rear = fan(-10, 2, 92, 172, r.num(54, 60), 1);
    const draw = (pal) => {
      const [dark] = byLight(pal), gem = pal.tones, gild = baseOf(pal).line, gold = pal.real ? gild : mix(gild, [255, 206, 90], 0.5), night = truly(pal, dark) ? [58, 12, 30] : shade(dark, 0.26), pearl = [255, 248, 236];
      return (p) => {
        const [x0, y] = here(p), x = x0 * flip, g = n(p.x * 2, p.y * 4, p.z * 2, 2); let c = n(p.x * 40, p.y * 40, p.z * 40) > 0.66 ? glow(gold) : mix(night, gem[2], clamp(g * 0.55));
        c = rear(x, y, c, gem.map((v) => shade(v, 0.72)), shade(gold, 0.8), night);
        const q = lay[p.i];
        if (q?.eye != null) c = q.eye < 2.4 ? glow(pearl) : q.eye < 4.6 ? gem[2] : q.eye < 6 ? gold : q.eye < 7.6 ? gem[1] : night;
        else if (q) { const e = q.near, big = w * (0.62 + 0.38 * Math.sin(q.t * Math.PI)); if (e < big + 1.2) c = e < 0.9 ? gold : e > big ? night : mod(q.l - e * 0.9, 6) < 1.7 ? mix(gem[q.i % 2], WHITE, 0.45) : gem[q.i % 2]; if (e < 1.7 && mod(q.l, 18) < 2.8) c = glow(pearl); }
        c = near(x, y, c, gem, gold, night);
        return body(x, y, c, [gem[1], gold, glow(gem[2]), gem[2], INK, night, WHITE]);
      };
    };
    return sheet && [easel(sheet, draw, { along: true, dim: 0.8 })];
  } },
  { id: 'circuit', name: '芯片星球', lat: 45, make(r, lat) {
    // 240 列、120 行的板子。0 空板，1 走线，2 过孔，3 发光的走线，5 芯片，6 引脚，7 芯片上的字，8 大芯片的金边，9 核心，10 核心里的格子
    const sheet = globe(lat), W = 240, G = range(120, () => new Uint8Array(W)), C0 = Math.round(mod(FRONT + 90, 360) / 1.5), put = (x, y, v) => { if (y >= 0 && y < 120) G[y][mod(x, W)] = v; }, get = (x, y) => (y < 0 || y > 119 ? 9 : G[y][mod(x, W)]), box = (x, y, w, h, v) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) put(x + i, y + j, v); };
    const chip = (x, y, w, h) => { for (let i = 1; i < w - 1; i += 2) { put(x + i, y - 1, 6); put(x + i, y + h, 6); } for (let j = 1; j < h - 1; j += 2) { put(x - 1, y + j, 6); put(x + w, y + j, 6); } box(x, y, w, h, 5); put(x + 1, y + h - 2, 7); for (let i = 3; i < w - 3; i++) if (i % 3) put(x + i, y + (h >> 1), 7); };
    const big = r.pick([26, 28, 30]), cy = 60 - (big >> 1), cx = C0 - (big >> 1);
    box(cx - 1, cy - 1, big + 2, big + 2, 8); box(cx + 1, cy + 1, big - 2, big - 2, 5);
    const die = big - 10, cut = r.pick([2, 3, 4]); box(cx + 5, cy + 5, die, die, 9); for (let j = 0; j < die; j++) for (let i = 0; i < die; i++) if (i % Math.round(die / cut) === 0 || j % Math.round(die / cut) === 0) put(cx + 5 + i, cy + 5 + j, 10);
    const others = []; for (let k = 0; k < 200 && others.length < 26; k++) { const w = r.pick([6, 8, 10, 14]), h = r.pick([6, 8, 10]), x = r.int(0, W - 1), y = r.int(22, 90); let free = true; for (let j = -4; j < h + 4 && free; j++) for (let i = -5; i < w + 5 && free; i++) free = !get(x + i, y + j); if (free) { chip(x, y, w, h); others.push(1); } }
    /** 走一条线：直走、拐 45 度、再直走，碰到别的就停；太短不要 */
    const wire = (x, y, [dx, dy], legs, v) => { const path = []; let ok = true; const dirs = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]]; let d = dirs.findIndex(([a, b]) => a === dx && b === dy); for (const [turnBy, len] of legs) { d = mod(d + turnBy, 8); const [a, b] = dirs[d]; for (let i = 0; i < len && ok; i++) { const nx = x + a, ny = y + b; ok = ny > 14 && ny < 105 && !get(nx, ny) && [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([i2, j2]) => !get(nx + i2, ny + j2) || path.slice(-3).some(([q, s]) => q === mod(nx + i2, W) && s === ny + j2) || !path.length); if (ok) { x = nx; y = ny; path.push([mod(x, W), y]); } } } if (path.length < 7) return false; for (const [q, s] of path) put(q, s, v); const [ex, ey] = path.at(-1); if ([[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([i, j]) => get(ex + i, ey + j) > 0).length < 3) put(ex, ey, 2); return true; };
    // 大芯片四边先出一把把平行线，像光芒
    for (let i = 1; i < big; i += 2) for (const [x, y, d, side] of [[cx + i, cy + big, [0, 1], 1], [cx + i, cy - 1, [0, -1], -1], [cx + big, cy + i, [1, 0], -1], [cx - 1, cy + i, [-1, 0], 1]]) { const mid = i - big / 2, t = (mid < 0 ? 1 : -1) * side, far = Math.abs(mid); wire(x, y, d, [[0, 3 + Math.round(big / 2 - far)], [-t, 6 + Math.round(far * 0.7) + r.int(0, 3)], [t, r.int(6, 26)]], r.odds(0.35) ? 3 : 1); }
    for (let k = 0; k < 2600; k++) { const x = r.int(0, W - 1), y = r.int(16, 103); if (get(x, y) && get(x, y) !== 6) continue; const flat = r.odds(0.6), way = r.pick([1, -1]), t = r.pick([1, -1]), many = r.int(1, 4), legs = [[0, r.int(4, 22)], [t, r.int(2, 9)], [-t, r.int(4, 24)]]; for (let m = 0; m < many; m++) wire(x + (flat ? 0 : m * 2), y + (flat ? m * 2 : 0), flat ? [way, 0] : [0, way], legs, r.odds(0.13) ? 3 : 1); }
    const draw = (pal) => {
      const [dark, mid, pale] = byLight(pal), board = mix(shade(dark, 0.75), mid, 0.06), copper = mix(mid, pale, 0.3), lamp = glow(mix(pale, WHITE, 0.25)), gold = mix(baseOf(pal).line, [255, 204, 96], 0.6), tone = [board, copper, gold, lamp, 0, [16, 18, 24], [208, 214, 220], [120, 128, 140], gold, lamp, mix(mid, dark, 0.3)];
      return (p) => {
        if (Math.abs(p.lat) > 69) { const l = Math.abs(p.lat); return l > 81 ? (l > 84 ? [16, 18, 24] : gold) : mod(p.lon, 15) < 5 && l < 78 && l > 71 ? copper : board; }
        return tone[G[p.row][Math.floor(((p.col + 0.5) * W) / p.of)]];
      };
    };
    return sheet && [easel(sheet, draw, { rim: (pal) => mix(shade(byLight(pal)[0], 0.75), byLight(pal)[1], 0.25) })];
  } },
  { id: 'nebra', name: '星象盘', lat: 45, hues: [{ line: [240, 200, 110], tones: [[24, 120, 96], [156, 102, 58], [255, 196, 62]] }, { line: [240, 200, 110], tones: [[22, 86, 120], [156, 102, 58], [255, 196, 62]] }], make(r, lat) {
    const n = noise(r), sheet = globe(lat), here = local(0, FRONT), side = r.pick([1, -1]), turn = side * r.num(28, 46);
    const spots = []; while (spots.length < 24) { const o = r.num(0, 6.3), d = 52 * Math.sqrt(r.next()), q = [d * Math.cos(o), d * Math.sin(o)]; if (Math.hypot(q[0] + 21 * side, q[1] + 1) > 23 && Math.hypot(q[0] - 24 * side, q[1] - 2) > 20 && Math.hypot(q[0] - 3 * side, q[1] - 21) > 13 && q[1] > -34 && spots.every((s) => Math.hypot(s[0] - q[0], s[1] - q[1]) > 9)) spots.push(q); }
    const seven = [[0, 0], ...range(6, (i) => [6.6 * Math.cos(i * 60 * RAD), 6.6 * Math.sin(i * 60 * RAD)])].map(([x, y]) => [x + 3 * side, y + 21]), back = range(40, () => ({ at: local(r.num(-70, 70), FRONT + r.num(105, 255), 6) }));
    const draw = (pal) => {
      const [dark, mid, pale] = byLight(pal), rust = dark, gold = pal.real || chosen(pal, pale) ? pale : mix(pale, [255, 196, 62], 0.6);
      return (p) => {
        const [a, b] = here(p), k = turn * RAD, x = a * Math.cos(k) + b * Math.sin(k), y = b * Math.cos(k) - a * Math.sin(k), d = Math.hypot(x, y), g = n(p.x * 3, p.y * 3, p.z * 3, 4), h = n(p.x * 13, p.y * 13, p.z * 13, 2);
        // 铜绿：一块深一块浅，掉了锈的地方露出铜
        let c = mix(shade(rust, 0.5), mix(rust, [170, 226, 200], 0.35), clamp(0.45 + g * 1.3)); if (h > 0.42) c = mix(c, [120, 74, 40], 0.7);
        const beat = (e) => glow(mix(gold, [255, 240, 170], clamp(0.35 + h * 0.8 - e))), foil = (e) => (e > -1.4 ? mix(gold, [150, 84, 20], 0.55) : beat(0));
        if (d > 66) { if (d < 69) c = shade(rust, 0.3); else if (d < 75 && mod(Math.atan2(y, x) / RAD, 9) < 4 && d > 71) c = INK; for (const s of back) { const q = s.at(p); if (q && Math.hypot(...q) < 3) c = beat(0); } }
        if (d < 66) {
          const sun = Math.hypot(x + 21 * side, y + 1) - 17, m = Math.hypot(x - 22 * side, y - 1), cut = Math.hypot(x - 32 * side, y - 5), moon = Math.max(m - 17, 14.5 - cut), arcs = Math.max(Math.abs(d - 60) - 2.6, (Math.abs(gapOf(Math.atan2(y, Math.abs(x)) / RAD, 0)) - 41)), ship = Math.max(Math.abs(Math.hypot(x, y + 22) - 21) - 3.4, y + 32 + Math.abs(x) * 0.0);
          for (const e of [sun, moon, arcs, ship]) if (e < 0.3) c = foil(e);
          if (ship < -0.6 && mod(x, 4) < 1.3 && Math.abs(Math.hypot(x, y + 22) - 21) < 2) c = mix(gold, [150, 84, 20], 0.6);
          for (const s of [...spots, ...seven]) if (Math.hypot(x - s[0], y - s[1]) < 2.5) c = beat(0);
        }
        return c;
      };
    };
    return sheet && [easel(sheet, draw, { along: true, dim: 0.85 })];
  } },
  { id: 'kraken', name: '克拉肯', lat: 75, tight: 1.05, make(r, lat) {
    const n = noise(r), s = new Sheet(), back = r.num(0, 8), D = 11.25, col = (y, i) => at(y, FRONT + i * D), way = r.pick([1, -1]), ph = r.num(0, 6.3), beat = r.num(0.55, 0.85) * way, tall = r.int(12, 14);
    // 头：一个圆顶。往上一圈的节点减一半
    for (let i = 0; i < 32; i++) s.face([col(24, i), col(24, i + 1), col(42, i + 1), col(42, i)], { color: 0, line: 'line', euler: [true, false, true, false] });
    for (let i = 0; i < 32; i += 2) { s.face([col(42, i), col(42, i + 1), col(42, i + 2), col(58, i + 2), col(58, i)], { color: 0, line: 'line', euler: [true, true, false, true, false] }); s.face([col(58, i), col(58, i + 2), col(72, i + 2), col(72, i)], { color: 0, line: 'line', euler: [true, false, true, false] }); }
    s.ring(range(16, (i) => s.node(col(72, i * 2))), { color: 0, line: 'line', euler: true });
    // 八条腕：往下摆着走，到头卷起来
    const arms = range(8, (i) => {
      const lon = i * 4 * D, swing = beat * r.num(0.9, 1.1), curl = way, steps = tall - (i % 2) * 2; let v = col(24, i * 4), dir = [0, -1, 0]; const path = [v];
      const north = (q) => { const k = [0, 1, 0]; return unit(sub(k, mul(q, dot(k, q)))); };
      for (let k = 1; k <= steps; k++) { const t = k / steps, a = swing * Math.min(1, t * 3) * Math.sin(t * 7 + ph) + (t > 0.62 ? curl * ((t - 0.62) / 0.38) * r.num(2.6, 3.2) : 0), S = mul(north(v), -1), E = cross(S, v), go = add(mul(S, Math.cos(a)), mul(E, Math.sin(a))), len = (t > 0.66 ? 6.4 : 8) * RAD; v = unit(add(mul(v, Math.cos(len)), mul(go, Math.sin(len)))); path.push(v); }
      const half = path.map((_, k) => Math.max(2.4, 8.6 * (1 - k / steps) ** 0.9 + 0.8)); half[0] = 10;
      return { path, half, rows: strip(s, path, half, () => 1, [col(24, i * 4 - 1), col(24, i * 4), col(24, i * 4 + 1)]) };
    });
    range(8, (i) => { const a = arms[i], b = arms[(i + 1) % 8], aR = a.rows[1][1], bL = b.rows[1][0], m = unit(add(aR, bL)); s.face([col(24, i * 4 + 1), col(24, i * 4 + 2), col(24, i * 4 + 3), bL, unit(add(m, mul(col(24, i * 4 + 2), 0.35))), aR], { color: 0, line: 'line' }); });
    const sheet = plain(s, lat), ball = globe(lat); if (!sheet) return null;
    const near = cells().map((p) => { let best = [99, 0, 0]; if (p.lat > 26) return best; arms.forEach((a) => { for (let k = 1; k < a.path.length; k++) { const A = a.path[k - 1], B = a.path[k], u = sub(B, A), q = [p.x, p.y, p.z], t = clamp(dot(sub(q, A), u) / dot(u, u)), c = add(A, mul(u, t)), d = Math.hypot(...sub(q, c)) / RAD; if (d < Math.abs(best[0])) best = [d * Math.sign(dot(cross(u, A), sub(q, c)) || 1), (k - 1 + t) * 8, a.half[k - 1] + (a.half[k] - a.half[k - 1]) * t]; } }); return best; });
    const eyes = [-1, 1].map((k) => ({ at: local(34, FRONT + k * 29, 30), k }));
    const skin = (pal) => { const [dark, mid, pale] = byLight(pal), body = chosen(pal, mid) ? mid : mix(mid, dark, 0.2), cup = mix(pale, WHITE, 0.3); return (p) => {
      const g = n(p.x * 5, p.y * 5, p.z * 5, 2), [d, l, w] = near[p.i]; let c = mix(body, g > 0.12 ? mix(body, pale, 0.45) : shade(dark, 0.8), clamp(Math.abs(g) * 2.2));
      if (p.lat < 22) { c = mix(body, shade(dark, 0.7), clamp(0.15 + (Math.abs(d) / w) ** 2 * 0.7)); const cell = mod(l, 8) - 4, rowsOf = w > 5 ? [d - w * 0.42, d + w * 0.42] : [d], big = w > 5 ? 3.3 : 2.4; for (const e of rowsOf) { const q = Math.hypot(e, cell); if (q < big) c = q < 1.1 && big > 3 ? mix(cup, dark, 0.45) : cup; } }
      for (const e of eyes) { const q = e.at(p); if (!q) continue; const [x, y] = q, m = Math.hypot(x, y); if (m < 13.5) c = m > 11.5 ? shade(dark, 0.35) : Math.abs(y - x * e.k * -0.16) < 2.6 && Math.abs(x) < 8 ? INK : glow(mix([255, 222, 70], [255, 120, 20], m / 12)); if (y > 7.4 - e.k * x * -0.35 && m < 16) c = shade(dark, 0.7); }
      return c;
    }; };
    const sun = (pal) => { const [dark, mid, pale] = byLight(pal), hot = chosen(pal, pale) ? pale : mix([255, 170, 50], pale, 0.35); return (p) => { const g = n(p.x * 4, p.y * 4, p.z * 4, 3); return g > 0.12 ? glow(mix(hot, WHITE, 0.45)) : glow(mix(hot, [230, 60, 10], clamp(-g * 1.8))); }; };
    return sheet && ball && [easel(ball, sun, { ratio: 0.8 }), easel(sheet, skin, { dim: 0.55, rot: spin([Math.cos((FRONT + 90) * RAD), 0, Math.sin((FRONT + 90) * RAD)], back) })];
  } },
];
