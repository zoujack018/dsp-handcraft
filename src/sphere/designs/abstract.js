// 蓬皮杜馆藏里抽象和色彩这一脉。先想清楚包成球多出什么，再画
import { at, chain, lift, RAD, spin } from '../vec.js';
import { byLight, truly } from '../colors.js';
import * as M from '../motifs.js';
import { Sheet } from '../sheet.js';
import { plain, range } from '../kit.js';
import { cover, local, mix, noise, ramp, shade, sketch } from '../paint.js';
import { easel, globe } from './canvas.js';
import { FRONT } from './bands.js';

const mod = (a, n) => ((a % n) + n) % n, off = (a, b) => mod(a - b + 180, 360) - 180, WHITE = [255, 255, 255], INK = [22, 20, 26];
const face = [Math.cos(FRONT * RAD), 0, Math.sin(FRONT * RAD)], side = [Math.cos((FRONT + 90) * RAD), 0, Math.sin((FRONT + 90) * RAD)];
/** 深中浅三种颜色照原作的，玩家挑过的照玩家的。truth 从深到浅 */
const dye = (pal, truth) => byLight(pal).map((c, i) => (truly(pal, c) ? truth[i] : c));

// 一笔一笔的硬边图形（线描 sketch 会把直角磨圆，抽象画要直的）：每样回「离边几度，里面是负的」
const turned = (p, deg, x = 0, y = 0, k = 1) => { const c = Math.cos(deg * RAD) * k, s = Math.sin(deg * RAD) * k; return p.map(([a, b]) => [x + a * c - b * s, y + a * s + b * c]); };
const slab = (w, h, deg = 0, x = 0, y = 0) => turned([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], deg, x, y);
const apart = (x, y, [ax, ay], [bx, by]) => { const ux = bx - ax, uy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * ux + (y - ay) * uy) / (ux * ux + uy * uy || 1))); return [Math.hypot(x - ax - ux * t, y - ay - uy * t), t]; };
const poly = (p) => (x, y) => { let near = 1e9, odd = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { near = Math.min(near, apart(x, y, p[j], p[i])[0]); if (p[j][1] > y !== p[i][1] > y && x < p[j][0] + ((p[i][0] - p[j][0]) * (y - p[j][1])) / (p[i][1] - p[j][1])) odd = !odd; } return odd ? -near : near; };
const disc = (cx, cy, r) => (x, y) => Math.hypot(x - cx, y - cy) - r;
const hoop = (cx, cy, r, w) => (x, y) => Math.abs(Math.hypot(x - cx, y - cy) - r) - w / 2;
/** 折线，粗细从 a 到 b（写一个就一样粗），bend 是 true 磨成曲线 */
const stroke = (pts, a, b = a, bend = false) => {
  const get = (i) => pts[Math.max(0, Math.min(pts.length - 1, i))], p = bend ? [...pts.slice(1).flatMap((_, i) => range(6, (j) => { const [q, r, s, t] = [-1, 0, 1, 2].map((k) => get(i + k)), u = j / 6; return [0, 1].map((k) => 0.5 * (2 * r[k] + (s[k] - q[k]) * u + (2 * q[k] - 5 * r[k] + 4 * s[k] - t[k]) * u * u + (3 * r[k] - q[k] - 3 * s[k] + t[k]) * u ** 3)); })), pts.at(-1)] : pts, n = p.length - 1;
  return (x, y) => { let d = 1e9; for (let i = 0; i < n; i++) { const [e, t] = apart(x, y, p[i], p[i + 1]); d = Math.min(d, e - (a + ((b - a) * (i + t)) / n) / 2); } return d; };
};
/** 一层层盖上去：[形状, 颜色（或者 (x, y, 底色) => 颜色）, 盖住几成] */
const stack = (list) => (x, y, under) => list.reduce((out, [d, c, k = 1]) => { const v = cover(d(x, y)) * k; return v ? mix(out, typeof c === 'function' ? c(x, y, out) : c, v) : out; }, under);
/** 黑白格子：在自己那块斜着的小坐标里数格，一格取四点平均，不然斜着的全是锯齿 */
const check = (cx, cy, deg, size, a, b) => { const c = Math.cos(deg * RAD), s = Math.sin(deg * RAD), at = (x, y) => mod(Math.floor(((x - cx) * c + (y - cy) * s) / size + 50) + Math.floor(((y - cy) * c - (x - cx) * s) / size + 50), 2); return (x, y) => mix(b, a, (at(x - 0.4, y - 0.4) + at(x + 0.4, y - 0.4) + at(x - 0.4, y + 0.4) + at(x + 0.4, y + 0.4)) / 4); };
const stripes = (cx, cy, deg, size, all) => (x, y) => all[mod(Math.floor(((x - cx) * Math.cos(deg * RAD) + (y - cy) * Math.sin(deg * RAD)) / size + 50), all.length)];

export default [
  { id: 'poyrb', name: '黄红蓝', lat: 60, hues: [{ line: [40, 34, 44], tones: [[250, 208, 44], [206, 44, 36], [28, 58, 142]] }], make(r, lat) {
    // 原作左边是白天、右边是黑夜，中间撞出一团红。绕成一圈，转过去就从黄走到红再走到蓝，背面的云里黑夜又变回白天
    const n = noise(r), sheet = globe(lat), j = (v) => r.num(-v, v), turn = FRONT + r.pick([-14, 0, 12]), L = local(-2 + j(4), turn - 37 + j(3), 80), C = local(-1 + j(4), turn + 1, 60), R = local(1 + j(4), turn + 39 + j(3), 82), B = local(0, turn + 180, 75), whip = r.num(-7, 7), lean = r.num(8, 24) * r.pick([1, 1, -1]), swap = r.odds(0.5) ? 1 : -1, big = r.num(18, 23), tip = r.pick([1, -1]), eye = r.num(10, 22);
    const draw = (pal) => {
      const [blue, red, yellow] = byLight(pal), own = (truth, mixed) => (pal.real ? truth : mixed), lilac = own([172, 158, 204], mix(mix(blue, red, 0.3), WHITE, 0.5)), haze = own([112, 122, 182], mix(blue, WHITE, 0.4)), cream = own([250, 240, 214], mix(yellow, WHITE, 0.75)), violet = own([104, 62, 128], mix(blue, red, 0.45)), orange = own([232, 142, 40], mix(yellow, red, 0.45)), wine = shade(red, 0.5), black = own(INK, shade(blue, 0.25));
      const sky = [[-180, haze], [-120, lilac], [-84, mix(cream, yellow, 0.25)], [-45, mix(cream, yellow, 0.4)], [-10, cream], [20, mix(cream, lilac, 0.6)], [60, lilac], [110, haze], [150, mix(haze, blue, 0.4)], [180, haze]];
      const ground = (o) => { const i = sky.findIndex((s) => s[0] >= o), [a, b] = [sky[Math.max(0, i - 1)], sky[Math.max(0, i)]]; return mix(a[1], b[1], (o - a[0]) / (b[0] - a[0] || 1)); };
      const left = stack([
        [poly(slab(13, 40, 2, -26, -2)), orange, 0.9], [poly([[-20, -36], [15, -34], [15, 36], [-18, 38]]), (x) => mix(yellow, cream, Math.max(0, (-x - 4) / 44))], [poly([[-1, -34], [15, -33], [15, -10], [-1, -10]]), mix(yellow, orange, 0.55), 0.9], [poly([[2, 14], [23, 17], [21, 30], [2, 28]]), cream, 0.7],
        [stroke([[-34, 32], [-39, 12], [-37, -10], [-29, -32]], 1.8, 4, true), black], [stroke([[-7, 46], [-7, -44]], 1.9), black], [stroke([[-34, -9], [23, -9]], 1.9), black],
        ...range(3, (i) => [stroke([[-16, 42 - i * 6], [19, 45 - i * 10]], 1.9), black]), [disc(-14, eye, 8.4), black], [disc(-14, eye, 6.4), cream], [disc(-13, eye, 3), blue], [disc(7, -22, 5), red], ...range(4, (i) => [stroke([[-27 + i * 5, -27], [-24 + i * 5, -40]], 2), black]), [poly([[-34, 36], [-26, 50], [-19, 38]]), red]]);
      const mid = stack([
        [poly(slab(26, 34, lean + 10, 6, 13)), mix(red, cream, 0.6), 0.8], [poly(slab(12, 58, lean, -3, -2)), red], [poly(slab(30, 13, lean - 6, 5, 14)), mix(red, wine, 0.35)], [poly(slab(12, 13, lean, 0, 14)), wine], [poly(slab(24, 8, lean + 4, 4, -9)), orange], [poly(slab(15, 15, lean + 8, 8, -22)), mix(red, violet, 0.5), 0.9], [poly(slab(7, 7, lean, -7, -20)), yellow], [poly(slab(6, 6, lean, 9, 25)), cream],
        [stroke([[-24 * swap, -34], [20 * swap, 36]], 1.9), black]]);
      const right = stack([
        [poly(slab(46, 46, 32, 2, -13)), violet, 0.8], [poly(slab(18, 50, -36, 20, 15)), mix(haze, WHITE, 0.35), 0.7], [disc(0, 9, big + 2.2), mix(blue, haze, 0.55)], [disc(0, 9, big), (x, y) => mix(blue, shade(blue, 0.6), (x + y + 20) / 50)], [disc(-10, 17, 8.5), violet], [disc(-10, 17, 4.6), red],
        [poly([[6, 31], [34, 39], [22, 15]]), yellow], [poly(slab(24, 18, 24, -13 * swap, -26)), check(-13 * swap, -26, 24, 6, black, cream)], [poly(slab(22, 15, -24, 20 * swap, -22)), stripes(20 * swap, -22, -24, 3.7, [red, cream, blue, yellow, black, cream])],
        [stroke([[-32, 36], [36, -40]], 1.9), black], [stroke([[24 * tip, 46], [11 * tip + whip, 33], [2 * tip + whip, 17], [13 * tip, 0], [6 * tip - whip, -16], [-6 * tip, -30], [1, -46]], 2.4, 7.5, true), black], [disc(27, -2, 4.6), red], [disc(27, -2, 2), cream]]);
      const back = stack([[disc(-20, 12, 13), mix(haze, WHITE, 0.45), 0.8], [disc(-13, 7, 6), blue], [poly(slab(9, 26, -24, -34, -12)), mix(red, violet, 0.5), 0.9], [poly(slab(14, 14, 12, 2, 30)), orange, 0.9], [disc(22, -14, 10), lilac], [disc(22, -14, 5), yellow], [poly([[-6, -34], [16, -30], [2, -8]]), red, 0.9], [stroke([[-48, -30], [46, 34]], 1.9), black], [poly(slab(16, 10, 34, 26, 22)), check(26, 22, 34, 5, black, cream)], [hoop(-2, 4, 30, 1.9), black]]);
      return (p) => {
        const o = off(p.lon, turn), v = n(p.x * 2.2, p.y * 2.2, p.z * 2.2, 3); let c = mix(ground(Math.max(-180, Math.min(180, o + v * 26))), WHITE, Math.max(0, v) * 0.5);
        for (const [to, f] of [[B, back], [R, right], [L, left], [C, mid]]) { const q = to(p); if (q) c = f(q[0], q[1], c); }
        return c;
      };
    };
    return sheet && [easel(sheet, draw, { along: true, dim: 0.82 })];
  } },
  { id: 'poblue', name: '天空蓝', lat: 60, tight: 1.2, hues: [{ line: [30, 44, 92], tones: [[112, 172, 226], [208, 60, 58], [36, 54, 118]] }], make(r, lat) {
    // 一群说不清是什么的小家伙浮在天上。画里它们停住了，在这里前前后后三四层，真的在漂
    // 每只一圈身子（度，头朝上），身上的花纹另画。legs 是伸出去的须
    const beasts = [
      { body: [[-9, 2], [-6, 9], [0, 12], [6, 9], [9, 2], [8, -4], [3, -3], [0, -6], [-3, -3], [-8, -4]], legs: [[[-8, -4], [-9.5, -10], [-6, -15]], [[0, -6], [0, -12], [2.5, -17]], [[8, -4], [9.5, -10], [7, -15]]], skin: 'dots' },
      { body: [[-12, 1], [-7, 6], [0, 8], [6, 6.5], [10.5, 2.6], [15, 7], [14, 0], [15, -7], [10, -2], [5, -5.5], [-1, -7], [-8, -5]], legs: [[[-12, 1], [-18, 5]], [[-1, -7], [-3, -13], [1, -17]]], skin: 'bars' },
      { body: [[-4, 14], [3, 14], [8, 9], [8, 3], [4, -1], [6, -6], [4, -11], [-1, -14], [-3, -9.5], [0, -5.5], [-4, -2], [-7, 3], [-8, 9]], legs: [[[8, 9], [14, 11]], [[8, 3], [14, 3]], [[-4, 14], [-6, 19]]], skin: 'rings' },
      { body: [[-10, -10], [-10, 0], [-6, 8], [2, 12], [10, 9], [5, 4], [0, 0], [1, -6], [6, -11], [-2, -13]], legs: [[[10, 9], [15, 13]], [[6, -11], [12, -13]], [[-10, 0], [-16, 2]]], skin: 'scales' },
      { body: [[-5, -11], [-6, -3], [-12, 2], [-9, 9], [-2, 7], [0, 13], [6, 12], [6, 5], [12, 1], [8, -5], [4, -4], [2, -11]], legs: [[[-5, -11], [-7, -17]], [[2, -11], [4, -17]]], skin: 'checks' },
    ];
    const layers = r.pick([3, 4]), sheet = globe(Math.min(lat, 75)), n = noise(r), far = range(9, (i) => [(i % 3 - 1) * 34 + r.num(-9, 9), i * 40 + r.num(-9, 9), r.int(0, 4), r.num(0, 360), r.num(0.75, 0.95)]);
    const order = [...beasts.keys()].sort(() => r.next() - 0.5); let turn = 0;
    const skins = (pal) => {
      const [deep, red, sky] = byLight(pal), own = (truth, mixed) => (pal.real ? truth : mixed), yellow = own([240, 214, 96], mix(sky, WHITE, 0.6)), green = own([64, 142, 98], mix(deep, sky, 0.5)), pink = own([240, 164, 176], mix(red, WHITE, 0.5)), white = own([250, 246, 234], mix(sky, WHITE, 0.85)), black = own([26, 24, 38], shade(deep, 0.4)), violet = own([118, 82, 152], mix(deep, red, 0.4));
      return { deep, red, sky, white, black, list: [[red, yellow, black], [yellow, red, deep], [green, white, red], [pink, violet, yellow], [white, red, green], [deep, yellow, white], [violet, white, yellow]] };
    };
    const wear = { dots: (c) => (x, y, u) => (y > 0 ? (Math.hypot(mod(x, 6) - 3, mod(y, 6) - 3) < 1.9 ? c[1] : c[0]) : mod(x, 5) < 2.5 ? c[2] : c[0]), bars: (c) => (x, y) => (x < -7 ? (Math.hypot(x + 9.5, y - 1.5) < 1.8 ? c[2] : c[0]) : c[mod(Math.floor(x / 3), 3)]), rings: (c) => (x, y) => (Math.hypot(x, y - 7) < 7 ? (Math.hypot(x, y - 7) < 2 ? c[2] : Math.hypot(x, y - 7) < 4.6 ? c[1] : c[0]) : mod(y, 4) < 2 ? c[1] : c[0]), scales: (c) => (x, y) => { const d = Math.hypot(x - 6, y + 2); return c[mod(Math.floor(d / 3), 3)]; }, checks: (c) => (x, y) => (Math.abs(x) < 6 && y < 3 ? c[1 + mod(Math.floor(x / 3) + Math.floor(y / 3), 2)] : Math.hypot(x - 3, y - 8) < 2 ? c[2] : c[0]) };
    const shoals = range(layers, (i) => { const count = 4, tint = r.int(0, 6); return range(count, (k) => ({ ...beasts[order[turn++ % 5]], lat: r.num(12, 36) * ((k + i) % 2 ? 1 : -1), lon: FRONT + i * 37 + k * 90 + r.num(-10, 10), a: r.num(-38, 38), c: (tint + k * 2 + i) % 7, k: r.num(1.16, 1.32), f: r.pick([1, -1]) })); });
    const swim = shoals.map((all) => {
      const s = new Sheet();
      for (const b of all) {
        const base = lift(at(b.lat, b.lon)), up = (q) => { const [x, y] = turned([[q[0] * b.f, q[1]]], b.a, 0, 0, b.k)[0], d = Math.hypot(x, y) * RAD, la = Math.asin(Math.sin(b.lat * RAD) * Math.cos(d) + (Math.cos(b.lat * RAD) * Math.sin(d) * y) / (Math.hypot(x, y) || 1)), lo = Math.atan2((x / (Math.hypot(x, y) || 1)) * Math.sin(d) * Math.cos(b.lat * RAD), Math.cos(d) - Math.sin(b.lat * RAD) * Math.sin(la)); return at(la / RAD, b.lon + lo / RAD); };
        s.face(b.body.map(up), { color: 0, line: 'line' });
        for (const l of b.legs) l.slice(1).forEach((q, i) => s.line(s.node(up(l[i])), s.node(up(q)), { color: 'line' }));
      }
      return plain(s, lat);
    });
    const coat = (all) => (pal) => { const t = skins(pal), to = all.map((b) => [local(b.lat, b.lon, 40), b, wear[b.skin](t.list[b.c])]); return (p) => { let best = null; for (const [l, b, f] of to) { const q = l(p); if (q && (!best || Math.hypot(...q) < best[0])) { const [x, y] = turned([q], -b.a, 0, 0, 1 / b.k)[0]; best = [Math.hypot(...q), f(x * b.f, y)]; } } return best?.[1] ?? t.white; }; };
    const sky = (pal) => { const t = skins(pal), to = far.map(([la, lo, i, a, k], z) => [local(la, lo, 26), a, k, poly(beasts[i].body), wear[beasts[i].skin](t.list[z % 7])]); return (p) => { let c = mix(t.sky, WHITE, 0.16 + 0.3 * n(p.x * 1.8, p.y * 1.8, p.z * 1.8, 3)); for (const [l, a, k, d, f] of to) { const q = l(p); if (!q) continue; const [x, y] = turned([q], -a, 0, 0, 1 / k)[0], v = cover(d(x, y) * k); if (v) c = mix(c, f(x, y), v * 0.42); } return c; }; };
    return sheet && swim.every(Boolean) && [{ ...easel(sheet, sky, { rim: (pal) => mix(byLight(pal)[2], WHITE, 0.3) }), ratio: 0.68 }, ...swim.map((s, i) => ({ ...easel(s, coat(shoals[i]), { rim: (pal) => skins(pal).black }), ratio: 0.78 + (0.22 * (i + 1)) / layers, rot: spin([Math.cos(i * 2.4), 0, Math.sin(i * 2.4)], 7) }))];
  } },
  { id: 'poendless', name: '没完没了', lat: 30, bare: true, tight: 1.25, hues: [{ line: [40, 38, 44], tones: [[38, 74, 58], [218, 86, 58], [150, 226, 106]] }, { line: [40, 38, 44], tones: [[34, 33, 36], [84, 134, 192], [244, 158, 62]] }], make(r, lat) {
    // 一条黑带子从这个圆的上边绕到下个圆的下边，串起所有的圆。画布有头有尾，绕成一圈才真的没完没了
    const ring = plain(M.bricks({ n: 12, lats: [-29.6, 0, 29.6], shift: 0, wide: 1, tall: 1 }), lat), start = r.int(0, 5), slide = r.num(-24, 24), way = r.pick([1, -1]), lean = r.num(10, 20) * r.pick([1, -1]);
    const list = (pal) => { const [dark, mid, pale] = byLight(pal), own = (truth, mixed) => (pal.real ? truth : mixed), green = own([38, 74, 58], mix(dark, mid, 0.35)), blue = own([84, 134, 192], mix(dark, pale, 0.3)), orange = own([244, 158, 62], mix(mid, pale, 0.45)), grey = own([200, 202, 206], mix(dark, WHITE, 0.55)); return { black: own([26, 24, 30], shade(dark, 0.45)), white: own([248, 244, 234], mix(pale, WHITE, 0.8)), warm: pal.real ? [[218, 86, 58], [150, 226, 106], orange] : [mid, pale, orange], cool: pal.real ? [blue, green, mix(blue, WHITE, 0.55)] : [blue, green, grey], ground: pal.real ? [[214, 215, 217], [184, 187, 193]] : [mix(pale, WHITE, 0.62), mix(grey, WHITE, 0.35)] }; };
    // 相邻两个圆叠一道，黑带子才接得上
    const band = (n, shift, flip) => (pal) => {
      const { black, white, warm, cool, ground } = list(pal), w = 360 / n, T = w / 7, R = 4 * T;
      return (p) => {
        const y = p.lat * flip, x = mod(p.lon - FRONT + shift + w / 2, 360), k = Math.floor(x / w), one = (q) => { const u = x - q * w - w / 2, d = Math.hypot(u, y), i = mod(q, n), dark = y > 0 === (i % 2 === 0); return { d, i, dark }; };
        const near = [one(k), one(k - 1), one(k + 1)], on = near.filter((c) => c.d < R + 0.8), hit = on.find((c) => c.dark && c.d > R - T - 0.4) ?? on.sort((a, b) => a.d - b.d)[0];
        if (!hit) return ground[(y > 0) === (k % 2 === 0) ? 0 : 1];
        const tone = (q) => { if (q > 3) return ground[(y > 0) === (k % 2 === 0) ? 0 : 1]; if (q === 3) return hit.dark ? black : white; const set = hit.dark ? warm : cool; return q === 0 && hit.i % 2 ? (hit.dark ? white : black) : set[(q + start + hit.i) % 3]; }, i = Math.floor(hit.d / T);
        return mix(tone(i), tone(i + 1), Math.max(0, 1 - ((i + 1) * T - hit.d) / 1.2) * 0.5);
      };
    };
    const [a, b] = r.pick([[8, 8], [8, 10], [10, 8]]);
    return ring && [{ ...easel(ring, band(a, slide, way), { along: true, dim: 0.75 }), ratio: 1, rot: spin(face, lean) }, { ...easel(ring, band(b, slide + 11, -way), { along: true, dim: 0.75 }), ratio: 0.8, rot: spin(face, lean + 90) }];
  } },
  { id: 'porhythm', name: '三拍子', lat: 75, tight: 1.15, hues: [{ line: [92, 52, 32], tones: [[34, 32, 33], [130, 132, 146], [234, 232, 226]] }], make(r, lat) {
    // 黑、灰、白，一排一排数着三拍。每排在自己那层、一排往东一排往西，拍子一直在错开，永远对不齐
    const n = noise(r), rows = r.pick([[[-11, 11, 12], [12.6, 33, 12], [34.6, 54, 9], [55.6, 75, 6]], [[-13.5, 13.5, 9], [15.1, 37, 9], [38.6, 57, 6], [58.6, 75, 3]], [[-10, 10, 15], [11.6, 34, 9], [35.6, 53, 9], [54.6, 75, 3]]]), order = r.pick([[0, 1, 2], [0, 2, 1]]);
    const band = ([a, b], k) => { const s = new Sheet(); for (const [lo, hi] of k ? [[a, b], [-b, -a]] : [[a, b]]) range(12, (i) => s.face([at(lo, (i - 0.5) * 30), at(lo, (i + 0.5) * 30), at(hi, (i + 0.5) * 30), at(hi, (i - 0.5) * 30)], { color: 0, line: 'line', euler: [true, false, true, false] })); if (k === 3) for (const v of [75, -75]) s.ring(range(12, (i) => s.node(at(v, (i - 0.5) * 30))), { color: 0, line: 'line', euler: true }); return plain(s, lat); };
    // 数着数着偶尔抢一拍：换两格的颜色
    const beat = rows.map(([, , m]) => range(2, () => { const l = range(m, (i) => order[i % 3]), i = r.int(0, m - 2); if (r.odds(0.45)) [l[i], l[i + 1]] = [l[i + 1], l[i]]; return l; })), wob = range(4, () => range(2, () => range(15, () => [r.num(-0.09, 0.09), r.num(-0.09, 0.09), r.num(-0.09, 0.09), r.num(-0.09, 0.09), r.num(0, 9)]))), from = range(4, () => r.num(0, 60));
    const earth = (pal) => (pal.real ? [146, 80, 44] : mix(shade(byLight(pal)[0], 0.7), byLight(pal)[1], 0.35));
    const draw = (k) => (pal) => {
      const T = dye(pal, [[34, 32, 33], [130, 132, 146], [234, 232, 226]]), brown = earth(pal), [a, b, m] = rows[k];
      return (p) => {
        const south = p.lat < 0 && k ? 1 : 0, l = Math.abs(p.lat), grain = n(p.x * 5, p.y * 22, p.z * 5 + k, 2), scrape = (c) => (grain > 0 ? mix(c, WHITE, grain * 0.35) : shade(c, 1 + grain * 0.4));
        if (l > 75) return scrape(T[order[south]]);
        const v = ((k ? l : p.lat) - a) / (b - a), x = mod(p.lon + from[k], 360) / (360 / m), i = Math.floor(x), w = wob[k][south][i], u = x - i, tall = b - a, wide = (360 / m) * Math.cos(p.lat * RAD), gap = 1.1 / wide;
        // 格子是手画的：每条边都有点歪，缝里露出底下的棕色；刀刮的颜料一道深一道浅
        const edge = Math.min((u - gap - Math.max(0, w[0]) * 0.8 - w[2] * (v - 0.5)) * wide, (1 - gap + Math.min(0, w[1]) * 0.8 - w[3] * (v - 0.5) - u) * wide, (v - 0.05 - 0.04 * Math.sin(u * 5 + w[4])) * tall, (0.95 + 0.04 * Math.sin(u * 4 + w[4]) - v) * tall);
        return mix(mix(brown, shade(brown, 0.7), Math.max(0, grain) * 1.4), scrape(T[beat[k][south][i]]), cover(-edge));
      };
    };
    const sheets = rows.map(band), lean = spin(face, r.num(0.7, 1) * r.num(-10, 10));
    return sheets.every(Boolean) && sheets.map((s, k) => ({ ...easel(s, draw(k), { rim: earth }), ratio: 1 - k * 0.06, rot: k % 2 ? chain(lean, [1, 0, 0, 0]) : lean }));
  } },
  { id: 'pocircle', name: '最谦虚的圆', lat: 60, tight: 1.2, hues: [{ line: [150, 140, 170], tones: [[48, 52, 92], [226, 102, 122], [214, 172, 98]] }, { line: [150, 140, 170], tones: [[48, 52, 92], [146, 92, 150], [226, 184, 112]] }], make(r, lat) {
    // 深蓝底上大大小小的圆，叠着的地方颜色掺在一起，像灯光。最亮的几个浮在外面两层，从别的圆前面过去就是一次日食
    const ball = globe(Math.min(lat, 75)), n = noise(r), j = (v) => r.num(-v, v), main = [j(4), FRONT + j(6)], cool = r.int(0, 1), roll = r.num(0, 360), lean = r.pick([41, 30, 52]), hero = r.int(0, 2), few = r.num(0.85, 1.2), throwOff = r.num(0, 360);
    const flat = range(26, (i) => { const y = 1 - (2 * (i + 0.5)) / 26, d = [15, 5, 9, 3.4, 12, 6, 4][i % 7] * r.num(0.85, 1.2); return { lat: Math.max(-58, Math.min(58, Math.asin(y) / RAD + j(5))), lon: throwOff + i * 137.5 + j(8), r: d, c: (i + (i % 3)) % 6 }; });
    const spots = range(2, (k) => range(5, (i) => ({ lat: [22, -16, 30, -30, 0][(i + k * 2) % 5] + j(6), lon: FRONT + (k ? -34 : 40) + i * 72 + j(8), r: [12, 6.4, 9.4, 5.4, 8][(i + k * 3) % 5] * r.num(0.95, 1.12), c: (i * 2 + k) % 5, eye: i % 2 })));
    const list = (pal) => { const [dark, mid, pale] = byLight(pal), own = (truth, mixed) => (pal.real ? truth : mixed); return { dark, mid, pale, all: [mid, pale, own([70, 104, 170], mix(dark, WHITE, 0.45)), own([240, 230, 206], mix(pale, WHITE, 0.75)), own([200, 104, 62], mix(mid, pale, 0.5)), own([54, 104, 102], mix(dark, mid, 0.5))], night: own([32, 34, 60], shade(dark, 0.35)) }; };
    const about = (o, d, a) => { const [x, y] = [d * Math.cos(a), d * Math.sin(a)], c = Math.cos(d * RAD), s = Math.sin(d * RAD), sa = Math.sin(o.lat * RAD), ca = Math.cos(o.lat * RAD), la = Math.asin(sa * c + ca * s * (y / d)), lo = Math.atan2((x / d) * s * ca, c - sa * Math.sin(la)); return at(la / RAD, o.lon + lo / RAD); };
    const sheets = spots.map((all) => { const s = new Sheet(); for (const o of all) { const m = o.r > 9 ? 14 : o.r > 7 ? 10 : 7, go = (d) => range(m, (i) => about(o, d, (i * 2 * Math.PI) / m)); s.face(go(o.r), { color: 0, line: 'line' }); if (o.r > 6) s.face(go(o.r + 4.7), { line: 'line', fill: false }); } return plain(s, lat); });
    const coat = (all) => (pal) => { const { all: C, night } = list(pal), to = all.map((o) => [local(o.lat, o.lon, 34), o]); return (p) => { let best = null; for (const [l, o] of to) { const q = l(p), d = q && Math.hypot(...q) / o.r; if (q && (!best || d < best[0])) best = [d, o]; } if (!best || best[0] > 1.6) return night; const [d, o] = best, c = C[o.c], inside = o.eye ? C[(o.c + 3) % 6] : c; return d < 0.36 ? inside : mix(mix(c, WHITE, 0.2), shade(c, 0.72), d); }; };
    const deep = (pal) => {
      const { all: C, night, dark, mid, pale } = list(pal), to = flat.map((o) => [local(o.lat, o.lon, o.r + 9), o]), front = local(...main, 60), back = local(0, main[1] + 180, 50);
      return (p) => {
        let c = mix(night, dark, 0.16 + 0.4 * Math.max(0, n(p.x * 1.6, p.y * 1.6, p.z * 1.6, 3)));
        const q = front(p), b = back(p);
        // 正面一块斜着的黄光，托着粉红的圆；背面一个大蓝圆，外面一圈晕
        if (q) { const [x, y] = turned([q], lean)[0], e = Math.max(Math.abs(x), Math.abs(y)); c = mix(c, mix(pale, night, Math.min(0.5, e / 80)), cover(e - 34)); c = mix(c, night, cover(Math.max(Math.abs(x + 9), Math.abs(y - 7)) - 20) * 0.35); }
        if (b) { const e = Math.hypot(...b); c = mix(c, C[2], Math.max(0, 1 - Math.max(0, e - 25) / 14) * 0.75); c = mix(c, shade(C[2], 0.5), cover(e - 25)); }
        for (const [l, o] of to) { const v = l(p); if (!v) continue; const e = Math.hypot(...v), k = C[o.c]; c = mix(c, k, 0.3 * Math.max(0, 1 - Math.max(0, e - o.r) / 7)); c = mix(c, mix(k, c, 0.22), cover(e - o.r)); }
        if (q) { const [x, y] = turned([q], roll)[0], e = Math.hypot(x, y), main = [mid, C[2], C[4]][hero]; c = mix(c, main, 0.55 * Math.max(0, 1 - Math.max(0, e - 15) / 9)); c = mix(c, main, cover(e - 16)); for (const [u, v, d, k] of [[13, -10, 8.5, night], [-10, 11, 6.5, pale], [-15, 5, 5, C[(hero + 2) % 5]], [18, 8, 4.4, C[(hero + 4) % 6]], [-6, -17, 3.4, C[3]], [24, -22, 5.5, C[(hero + 3) % 6]]]) c = mix(c, mix(k, c, k === night ? 0.12 : 0.28), cover(Math.hypot(x - u * few, y - v * few) - d)); }
        return c;
      };
    };
    return ball && sheets.every(Boolean) && [{ ...easel(ball, deep, { rim: (pal) => mix(list(pal).night, list(pal).dark, 0.6) }), ratio: 0.8 }, ...sheets.map((s, i) => ({ ...easel(s, coat(spots[i]), { rim: (pal) => list(pal).all[3] }), ratio: 0.9 + i * 0.1, rot: spin([Math.cos(i * 2 + cool), 0, Math.sin(i * 2 + cool)], 8 + i * 5) }))];
  } },
  { id: 'powhite', name: '两根黑矛', lat: 60, tight: 1.15, hues: [{ line: [40, 38, 44], tones: [[28, 26, 32], [214, 74, 44], [246, 240, 228]] }], make(r, lat) {
    // 白底上两根黑矛斜着交叉，把一桌子的彩色碎片打散。矛在外面两层，顺着自己的方向一直飞
    const ball = globe(Math.min(lat, 75)), n = noise(r), j = (v) => r.num(-v, v), flip = r.pick([1, -1]), up = r.num(-3, 3);
    // 一根长矛：绕着自己那层的赤道躺平，尾巴宽、前头尖，后面还跟着一小块
    const spear = (from, long, fat, more) => { const s = new Sheet(), k = Math.ceil(long / 24), w = (i) => Math.max(2.25, fat * (1 - i / k)), P = (i, y) => at(y, from + (long * i) / k); range(k, (i) => s.face(i === k - 1 ? [P(i, -w(i)), P(k, 0), P(i, w(i))] : [P(i, -w(i)), P(i + 1, -w(i + 1)), P(i + 1, w(i + 1)), P(i, w(i))], { color: 0, line: 'line' })); for (const [c, ...pts] of more) s.face(pts.map(([x, y]) => at(y, FRONT + x)), { color: c, line: 'line' }); return plain(s, lat); };
    const list = (pal) => { const [dark, mid, pale] = byLight(pal), own = (truth, mixed) => (pal.real ? truth : mixed); return { black: dark, red: mid, white: pale, all: [dark, mid, own([240, 206, 64], mix(mid, pale, 0.6)), own([84, 146, 188], mix(dark, mid, 0.3)), own([98, 80, 158], mix(dark, mid, 0.6)), own([128, 106, 58], mix(dark, pale, 0.5)), own([224, 172, 60], mix(mid, pale, 0.4))] }; };
    const marks = range(2, () => [up + j(3), j(5), r.num(-24, 24), r.num(0.92, 1.1), r.int(0, 2)]), cross = r.num(-9, 9);
    const draw = (pal) => {
      const { black, red, white, all } = list(pal), [, , yellow, blue, violet, green, pink] = all, to = marks.map((m, i) => local(m[0], FRONT + i * 180 + m[1], 88));
      const f = marks.map(([, , , , way], i) => { const v = i ? -flip : flip, X = (p) => p.map(([x, y]) => [x * v, y]), [a, b, c] = [[yellow, blue, red], [red, yellow, blue], [blue, red, yellow]][way]; return stack([
        [poly(X([[-44, -30], [-10, -50], [34, -36], [46, 6], [14, 44], [-32, 34]])), mix(white, yellow, 0.24)], [poly(X([[-40, 22], [-14, 44], [-4, 30], [-30, 6]])), mix(pink, white, 0.3)],
        [stroke(X([[-38, -2], [-32, 24], [-8, 37], [18, 32], [34, 12], [36, -10]]), 4, 17, true), violet], [poly(X([[-41, -14], [-10, -34], [-2, -4]])), a], [poly(X([[2, 10], [30, -4], [22, 26]])), b], [poly(X([[-25, 4], [2, -2], [-11, 25]])), c], [poly(X([[0, -38], [30, -30], [10, -16]])), green], [poly(X([[-20, -40], [-6, -37], [-13, -25]])), black],
        [poly(slab(27, 18, -28 * v, 13 * v, -12)), check(13 * v, -12, -28 * v, 9, black, white)], [poly(slab(20, 12, 22 * v, -24 * v, -28)), stripes(-24 * v, -28, 22 * v, 4, [black, white])], [disc(20 * v, 39, 5.4), red], [disc(20 * v, 39, 2.4), yellow], [disc(-42 * v, 12, 4.4), blue], [poly(slab(8, 8, 20, 43 * v, -22)), black], [poly(slab(5, 24, -34 * v, 38 * v, 32)), blue],
        [stroke(X([[-52, 34], [36, -44]]), 2), black], [poly(X([[-54, 28], [-40, 42], [-43, 22]])), yellow]]); });
      return (p) => { let c = mix(white, shade(white, 0.86), Math.max(0, 0.4 + n(p.x * 2, p.y * 2, p.z * 2, 3))); to.forEach((l, i) => { const q = l(p); if (q) { const [x, y] = turned([q], marks[i][2], 0, 0, marks[i][3])[0]; c = f[i](x, y, c); } }); return c; };
    };
    const A = spear(FRONT - 62, 122, 5.6, [[1, [104, -8], [122, -8], [113, 8]], [3, [150, -6], [168, -6], [168, 6], [150, 6]], [0, [190, -4], [216, 0], [190, 4]]]), B = spear(FRONT - 50, 104, 3.9, [[2, [86, -5], [104, -5], [104, 5], [86, 5]], [0, [130, -5], [158, 0], [130, 5]], [4, [204, -8], [222, -8], [213, 8]]]), paintOf = (pal) => (k) => [...(k === 'line' ? list(pal).black : list(pal).all[k]).map(Math.round), 255];
    const aim = (x, y, roll) => chain(spin(at(y, FRONT + x), roll), chain(spin([0, 1, 0], -x), spin(side, y)));
    return ball && A && B && [{ ...easel(ball, draw, { rim: (pal) => shade(list(pal).white, 0.8) }), ratio: 0.8 }, { ratio: 0.9, sheet: B, rot: aim(-8 * flip + cross, 16, flip > 0 ? 128 + j(8) : 52 + j(8)), colors: paintOf }, { ratio: 1, sheet: A, rot: aim(2 * flip, 3, flip > 0 ? 33 + j(6) : 147 + j(6)), colors: paintOf }];
  } },
  { id: 'poboats', name: '出港', lat: 30, bare: true, tight: 1.2, hues: [{ line: [44, 38, 54], tones: [[96, 112, 166], [208, 138, 110], [224, 206, 182]] }, { line: [44, 38, 54], tones: [[82, 138, 136], [200, 146, 150], [228, 212, 184]] }], make(r, lat) {
    // 几笔就是一条船：三角是帆，梯形是船身。画里没有海平面，绕成一圈，里外几层船各开各的，开多久都不到头
    const fits = [
      { shapes: [[2, [0, -8], [0, 17], [13, -8]], [1, [0, -8], [0, 17], [-10, -8]], [0, [-12, -13], [0, -13], [12, -13], [8, -20], [-8, -20]]], lines: [[[0, -13], [0, -8]], [[0, 17], [0, 22], [6, 19.5], [0, 17]]] },
      { shapes: [[2, [-3, -8], [2, 19], [12, -5]], [0, [-11, -13], [-3, -13], [8, -13], [15, -10], [9, -20], [-7, -20]]], lines: [[[-3, -13], [-3, -8]], [[-3, -8], [-11, -8], [2, 19]]] },
      { shapes: [[1, [-9, -8], [0, -8], [9, -8], [8, 3], [-8, 3]], [2, [-8, 3], [8, 3], [6, 13], [-6, 13]], [0, [-13, -13], [0, -13], [13, -13], [9, -20], [-9, -20]]], lines: [[[0, -13], [0, -8]], [[-6, 13], [0, 20], [6, 13]]] },
      { shapes: [[2, [0, -9], [0, 10], [10, -9]], [0, [-8, -13.4], [0, -13.4], [8, -13.4], [4, -19], [-4, -19]]], lines: [[[0, -13.4], [0, -9]], [[0, 10], [-7, -9], [0, -9]]] },
    ];
    const layers = 4, n = noise(r), base = lat < 60 ? plain(M.bricks({ n: 12, lats: [-29.6, 0, 29.6], shift: 0, wide: 1, tall: 1 }), lat) : globe(Math.min(lat, 75)), start = r.int(0, 3), tile = range(60, () => [r.int(0, 4), r.num(0, 0.12)]);
    const fleet = range(layers, (k) => { const out = [], gap = 360 / 5; range(5, (i) => { const b = fits[(i * 3 + k + start) % 4]; out.push({ b, lon: FRONT + k * 29 + i * gap + r.num(-5, 5), k: r.num(1, 1.18), f: r.pick([1, -1]), up: r.num(-3, 3), c: r.int(0, 5) }); }); return out; });
    const sheets = fleet.map((all) => { const s = new Sheet(); for (const o of all) { const P = ([x, y]) => at(Math.max(-29.4, Math.min(29.4, y * o.k + o.up)), o.lon + x * o.k * o.f); for (const [c, ...pts] of o.b.shapes) s.face(pts.map(P), { color: c, line: 'line' }); for (const l of o.b.lines) l.slice(1).forEach((q, i) => s.line(s.node(P(l[i])), s.node(P(q)), { color: 'line' })); } return plain(s, lat); });
    const list = (pal) => { const [dark, mid, pale] = byLight(pal), own = (truth, mixed) => (pal.real ? truth : mixed); return { dark, mid, pale, red: own([216, 124, 82], mix(mid, dark, 0.15)), ink: own([40, 34, 48], shade(dark, 0.35)), grey: own([172, 172, 178], mix(dark, pale, 0.55)), sails: [mid, pale, own([226, 184, 134], mix(mid, pale, 0.5)), own([126, 176, 166], mix(dark, pale, 0.6)), own([246, 238, 224], mix(pale, WHITE, 0.6)), own([216, 124, 82], mid)] }; };
    const sail = (all) => (pal) => { const t = list(pal); return (p) => { const o = all.reduce((a, b) => (Math.abs(off(p.lon, a.lon)) < Math.abs(off(p.lon, b.lon)) ? a : b)), x = (off(p.lon, o.lon) / o.k) * o.f, y = (p.lat - o.up) / o.k, g = 0.12 * n(p.x * 6, p.y * 6, p.z * 6, 2); if (y < -10.6) return y > -14.8 ? t.ink : mix(t.dark, t.ink, 0.25); const c = t.sails[(o.c + (x < 0 ? 2 : 0) + (y > 3 && o.b === fits[2] ? 3 : 0)) % 6]; return mod(y, 7) < 1 ? mix(c, t.ink, 0.25) : g > 0 ? mix(c, WHITE, g) : shade(c, 1 + g); }; };
    const sea = (pal) => { const t = list(pal), sun = local(12, FRONT + 6, 20), tints = [mix(t.dark, WHITE, 0.35), t.mid, t.pale, t.grey, mix(t.mid, t.pale, 0.5)]; return (p) => {
      // 底下是一块块淡颜色，几道折线是浪
      const a = n(p.x * 5, p.y * 9, p.z * 5, 2), k = tile[(Math.floor(mod(p.lon + 15, 360) / 30) * 5 + Math.floor((p.lat + 90) / 15) * 7) % 60], c = mix(tints[k[0]], a > 0 ? WHITE : t.dark, Math.abs(a) * 0.3 + k[1]), wave = (y) => Math.abs(p.lat - y - Math.abs(mod(p.lon + y * 3, 18) - 9) * 0.55 + 2.4) - 0.9, q = sun(p), d = q ? Math.hypot(...q) : 99;
      const under = mix(c, t.ink, 0.62 * Math.max(cover(wave(-22)), cover(wave(-8)) * (mod(p.lon, 90) < 54 ? 1 : 0), cover(wave(-15)) * (mod(p.lon + 40, 120) < 72 ? 1 : 0)));
      return mix(under, t.red, cover(d - 11)); }; };
    const lean = r.num(4, 9) * r.pick([1, -1]);
    return base && sheets.every(Boolean) && [{ ...easel(base, sea, { along: true, dim: 0.85 }), ratio: 0.52, rot: spin(face, lean) }, ...sheets.map((s, i) => ({ ...easel(s, sail(fleet[i]), { rim: (pal) => list(pal).ink }), ratio: 0.67 + i * 0.11, rot: spin(face, lean + (i % 2 ? 3 : -3)) }))];
  } },
  { id: 'poplane', name: '飘着的竖条', lat: 75, bare: true, tight: 1.15, hues: [{ line: [110, 120, 136], tones: [[24, 26, 42], [88, 102, 164], [228, 228, 230]] }, { line: [110, 110, 116], tones: [[46, 46, 48], [148, 116, 182], [240, 222, 96]] }], make(r, lat) {
    // 一块块竖着的板子浮在空里，有长有短，前后隔开六层。转起来前面的挡住后面的又让开，像琴键一个接一个按下去
    const layers = r.int(5, 6), n = noise(r), T = 74, slats = range(layers, (k) => { const out = []; let lon = r.num(0, 40) + k * 23; const stop = lon + 360; while (lon < stop - 14) { const w = r.pick([2.6, 3.4, 4.6, 6.4, 8.6]) * (k > 3 ? 1.2 : 1), hi = r.num(26, T), lo = -r.num(26, T); out.push({ lon: lon + w * 2.2, w, hi, lo, c: r.pick([0, 0, 1, 1, 2, 2, 3, 4, 5]), cut: r.num(-3, 3) }); lon += w * 4.4 + r.num(12, 46); } return out; });
    const sheets = slats.map((all) => { const s = new Sheet(); for (const o of all) { const m = Math.ceil((o.hi - o.lo) / 24), P = (i, e) => { const y = o.lo + ((o.hi - o.lo) * i) / m + (i === 0 || i === m ? e * o.cut : 0); return at(Math.max(-T, Math.min(T, y)), FRONT + o.lon + (e * o.w) / Math.cos(Math.min(72, Math.abs(y)) * RAD)); }; range(m, (i) => s.face([P(i, -1), P(i, 1), P(i + 1, 1), P(i + 1, -1)], { color: 0, line: 'line' })); } return plain(s, lat); });
    const list = (pal) => { const [dark, mid, pale] = byLight(pal), own = (truth, mixed) => (pal.real ? truth : mixed); const first = truly(pal, mid) && mid[2] < 170; return [dark, mid, pale, own(first ? [84, 60, 122] : [94, 62, 42], shade(dark, 0.45)), own(first ? [104, 162, 178] : [226, 226, 224], mix(dark, pale, 0.45)), own(first ? [86, 94, 106] : [120, 120, 122], mix(mid, pale, 0.3))]; };
    const coat = (all) => (pal) => { const C = list(pal); return (p) => { const o = all.reduce((a, b) => (Math.abs(off(p.lon, FRONT + a.lon)) - a.w < Math.abs(off(p.lon, FRONT + b.lon)) - b.w ? a : b)), x = (off(p.lon, FRONT + o.lon) * Math.cos(p.lat * RAD)) / o.w, y = (p.lat - o.lo) / (o.hi - o.lo), c = C[o.c], g = n(p.x * 3, p.y * 9, p.z * 3, 2) * 0.12; return x > 0.55 ? mix(c, WHITE, 0.35) : shade(mix(c, WHITE, 0.16 * y), 0.62 + 0.42 * y + g); }; };
    const lean = spin(face, r.num(3, 9) * r.pick([1, -1]));
    return sheets.every(Boolean) && sheets.map((s, i) => ({ ...easel(s, coat(slats[i]), { along: true, dim: 0.75 }), ratio: 1 - i * 0.1, rot: lean }));
  } },
  { id: 'potower', name: '红铁塔', lat: 60, tight: 1.1, hues: [{ line: [120, 40, 24], tones: [[48, 76, 146], [216, 84, 48], [242, 200, 96]] }], make(r, lat) {
    // 塔是镂空的，站在外面那层；里面那颗球是巴黎的天，太阳的光一圈圈散开。天自己转，光就从塔架子中间扫过去
    const n = noise(r), sky = globe(Math.min(lat, 75)), many = 3, s = new Sheet(), turn = r.num(-10, 10), k = r.num(0.95, 1.05);
    for (let i = 0; i < many; i++) {
      const P = ([y, x]) => at(y, FRONT + turn + i * 120 + x), put = (c, ...pts) => s.face(pts.map(P), { color: c, line: 'line' });
      for (const v of [1, -1]) { put(1, [-58, 47 * v], [-58, 27 * v], [-52, 29 * v], [-52, 44 * v]); put(0, [-52, 44 * v], [-52, 29 * v], [-37, 20 * v], [-37, 31.5 * v]); put(0, [-37, 31.5 * v], [-37, 20 * v], [-20, 10 * v], [-20, 20 * v]); put(0, [-15.4, 18 * v], [-15.4, 7.6 * v], [3, 0], [8, 0], [8, 9.6 * v]); }
      put(0, [-37, 20], [-20, 10], [-20, 0], [-20, -10], [-37, -20], [-29, -9.4], [-26, 0], [-29, 9.4]); put(2, [-20, 20], [-20, 10], [-20, 0], [-20, -10], [-20, -20], [-15.4, -18], [-15.4, -7.6], [-15.4, 7.6], [-15.4, 18]);
      put(2, [8, 9.6], [8, 0], [8, -9.6], [12.4, -8.4], [12.4, 8.4]); put(0, [12.4, 8.4], [12.4, -8.4], [30, -5], [30, 5]); put(0, [30, 5], [30, -5], [47, -3.4], [47, 3.4]); s.line(s.node(P([47, 3.4])), s.node(P([52.5, 0])), { color: 'line' }); s.line(s.node(P([47, -3.4])), s.node(P([52.5, 0])), { color: 'line' }); s.line(s.node(P([52.5, 0])), s.node(P([59.5, 0])), { color: 'line' });
    }
    const tower = plain(s, lat), list = (pal) => { const [dark, mid, pale] = byLight(pal), own = (truth, mixed) => (pal.real ? truth : mixed); return { dark, mid, pale, black: own([30, 22, 30], shade(dark, 0.35)), wheel: [pale, own([230, 146, 58], mix(mid, pale, 0.5)), own([92, 134, 74], mix(dark, pale, 0.4)), own([116, 160, 216], mix(dark, WHITE, 0.45)), own([238, 236, 226], mix(pale, WHITE, 0.7)), own([132, 92, 82], mix(dark, mid, 0.45)), dark] }; };
    const iron = (pal) => { const { mid, pale, black } = list(pal), hot = mix(mid, pale, 0.45), deep = shade(mid, 0.62); return (p) => {
      const x = mod(p.lon - FRONT - turn + 60, 120) - 60, y = p.lat, c = Math.cos(y * RAD), v = x < 0 ? -1 : 1, a = Math.abs(x);
      if (y < -52) return mix(pale, WHITE, 0.4);
      if ((y > -20 && y < -15.4) || (y > 8 && y < 12.4)) return mod(a, 5) < 2.5 ? pale : black;
      // 铁架子的斜撑画成一节节黑三角，远看才像镂空的
      const mids = [[-52, 36.5], [-37, 25.7], [-20, 15], [-15.4, 12.8], [8, 4.8], [12.4, 0], [47, 0]], i = Math.max(1, mids.findIndex((q) => q[0] >= y)), [A, B] = [mids[i - 1], mids[i < 1 ? 6 : i]], m = A[1] + ((B[1] - A[1]) * (y - A[0])) / (B[0] - A[0] || 1), u = (a - m) * c, tall = y > 12.4, h = tall ? 7.5 : 9, t = mod(y + 1, h) / h, w = tall ? 8 - (y - 12) * 0.13 : 5.6, e = Math.abs(u) - w * 0.78 * (1 - t);
      return mix(mix(tall ? (v > 0 ? mid : deep) : v * u > 0 ? mid : deep, hot, 0.12 + 0.4 * Math.max(0, y / 50)), black, cover(e) * (t < 0.88 ? 1 : 0)); }; };
    const discs = range(5, (i) => [i ? r.num(-22, 38) : 24 + r.num(-4, 4), FRONT + 24 + i * 72 + r.num(-10, 10), r.num(30, 38), r.int(0, 6), r.num(-50, 50)]);
    const air = (pal) => { const { wheel, pale, dark } = list(pal), to = discs.map(([la, lo, big, c, a]) => [local(la, lo, big + 2), big, c, a]); return (p) => {
      const g = n(p.x * 1.5, p.y * 1.5, p.z * 1.5, 2); let c = p.lat < -34 + g * 14 ? mix(wheel[2], pale, 0.15 + g * 0.4) : mix(wheel[3], wheel[4], 0.45 + g * 0.8);
      for (const [l, big, from, a] of to) { const q = l(p); if (!q) continue; const [x, y] = turned([q], a)[0], d = Math.hypot(x, y), T = big / 4, i = Math.floor(d / T), half = x > 0 ? 0 : 3, tint = (k) => (k > 3 ? c : wheel[(from + k * 2 + half) % 7]); c = mix(tint(i), tint(i + 1), Math.max(0, 1 - ((i + 1) * T - d) / 1.2) * 0.5); }
      return c; }; };
    return sky && tower && [{ ...easel(sky, air, { along: true, dim: 0.9 }), ratio: 0.8 }, { ...easel(tower, iron, { rim: (pal) => shade(byLight(pal)[1], 0.55) }), ratio: 1 }];
  } },
  { id: 'polight', name: '光影机', lat: 75, bare: true, tight: 1.2, hues: [{ line: [206, 210, 216], tones: [[62, 66, 74], [150, 156, 164], [236, 236, 232]] }], make(r, lat) {
    // 打孔的铁板、一排铁条、一根螺旋，绕着一颗白球转。白球就是那面墙，影子在上面走
    const wall = globe(Math.min(lat, 75)), n = noise(r), twist = r.num(0, 360), lone = r.pick([1, -1]);
    const about = (la, lo) => ([x, y]) => { const d = Math.hypot(x, y) * RAD || 1e-9, s = Math.sin(d), c = Math.cos(d), h = Math.hypot(x, y) || 1, sa = Math.sin(la * RAD), ca = Math.cos(la * RAD), A = Math.asin(sa * c + (ca * s * y) / h); return at(A / RAD, lo + Math.atan2((x / h) * s * ca, c - sa * Math.sin(A)) / RAD); };
    // 打孔板：六角格子，每格中间空着
    const sieve = (s, la, lo, rings, a0) => { const up = about(la, lo), R = 9.15, cell = []; for (let q = -rings; q <= rings; q++) for (let k = Math.max(-rings, -q - rings); k <= Math.min(rings, rings - q); k++) cell.push([R * Math.sqrt(3) * (q + k / 2), R * 1.5 * k]); for (const [x, y] of cell) { const hex = (e) => range(6, (i) => up(turned([[x + e * Math.cos((i * 60 + 30) * RAD), y + e * Math.sin((i * 60 + 30) * RAD)]], a0)[0])), out = hex(R), hole = hex(4.7); range(6, (i) => s.face([out[i], out[(i + 1) % 6], hole[(i + 1) % 6], hole[i]], { color: 0, line: 'line' })); } return s; };
    const plate = plain(sieve(new Sheet(), 6, FRONT + 38 * lone, 2, r.num(0, 60)), lat), small = plain(sieve(sieve(new Sheet(), -14, FRONT - 40 * lone, 1, 10), 20, FRONT + 150, 1, 40), lat);
    const comb = new Sheet(), bars = r.int(7, 9); range(bars, (i) => { const o = FRONT + 180 + (i - (bars - 1) / 2) * 11; for (const [a, b] of [[-40, -14], [-14, 14], [14, 40]]) comb.face([at(a, o - 2.8), at(a, o + 2.8), at(b, o + 2.8), at(b, o - 2.8)], { color: 0, line: 'line' }); if (i) for (const y of [-40, 40]) comb.line(comb.node(at(y, o - 11 + 2.8)), comb.node(at(y, o - 2.8)), { color: 'line', euler: true }); });
    const coil = new Sheet(), turns = r.pick([3, 4]), steps = turns * 14; let last = null; range(steps + 1, (i) => { const y = -68 + (136 * i) / steps, id = coil.node(at(y, twist + (i * 360) / 14)); if (last != null) coil.line(last, id, { color: 'line' }); last = id; });
    const hoops = new Sheet(); for (const y of [-6, 6]) range(24, (i) => hoops.line(hoops.node(at(y, i * 15)), hoops.node(at(y, i * 15 + 15)), { euler: true, color: 'line' })); range(24, (i) => hoops.line(hoops.node(at(-6, i * 15)), hoops.node(at(6, i * 15)), { color: 'line' }));
    const grid = plain(comb, lat), spiral = plain(coil, lat), frame = plain(hoops, lat);
    const metal = (pal) => { const [dark, mid, pale] = byLight(pal); return (p) => { const v = Math.sin(p.lon * RAD * 3 + p.lat * 0.06 + twist) * 0.5 + 0.5, b = 0.1 * n(p.x * 4, p.y * 30, p.z * 4, 2); return ramp([mix(dark, mid, 0.55), mid, pale, WHITE, mix(mid, pale, 0.4), mid], v * 0.9 + b); }; };
    const screen = (pal) => { const [dark, mid, pale] = byLight(pal), spots = [local(10, FRONT - 14, 60), local(-16, FRONT + 120, 60), local(14, FRONT + 236, 60)]; return (p) => {
      let c = mix(mix(pale, WHITE, 0.5), mid, 0.35 * (0.5 + n(p.x, p.y, p.z, 2)));
      spots.forEach((l, i) => { const q = l(p); if (!q) return; const [x, y] = turned([q], 25 + i * 40)[0], d = Math.hypot(x, y);
        if (i === 1) { c = mix(c, dark, cover(Math.max(Math.abs(y) - 34, Math.abs(mod(x, 11) - 5.5) - 2.6, Math.abs(x) - 40)) * 0.6); return; }
        // 打孔板的影子：一大片灰里透着一个个亮点
        const k = Math.round(y / 9), u = mod(x + (mod(k, 2) ? 5.2 : 0) + 5.2, 10.4) - 5.2; c = mix(c, i ? mid : dark, cover(d - 40) * 0.72 * (1 - cover(Math.hypot(u, y - k * 9) - 3))); });
      return c; }; };
    const shine = (i) => (pal) => (t) => [...mix(byLight(pal)[i], WHITE, 0.15).map(Math.round), 255];
    return wall && plate && small && grid && spiral && frame && [{ ...easel(wall, screen, { rim: (pal) => byLight(pal)[1] }), ratio: 0.46 }, { ...easel(grid, metal, { dim: 0.7 }), ratio: 0.62, rot: spin(face, 12 * lone) }, { ...easel(small, metal, { dim: 0.7 }), ratio: 0.74, rot: spin(side, 10) }, { ratio: 0.85, sheet: spiral, rot: spin(face, -18 * lone), colors: shine(1) }, { ...easel(plate, metal, { dim: 0.7 }), ratio: 0.93, rot: spin(face, 8 * lone) }, { ratio: 1, sheet: frame, rot: chain(spin(side, 24), spin(face, 66 * lone)), colors: shine(1) }];
  } },
  { id: 'poudnie', name: '甩开的裙子', lat: 75, tight: 1.12, hues: [{ line: [60, 62, 70], tones: [[38, 58, 116], [70, 160, 114], [228, 228, 226]] }, { line: [60, 62, 70], tones: [[44, 44, 48], [204, 136, 110], [228, 228, 226]] }], make(r, lat) {
    // 跳舞的人转到最快，裙子甩成一片片弯的，亮的一面像刨花、像铁皮。五层弯片各转各的，每一眼都是另一个舞姿
    const n = noise(r), way = r.pick([1, -1]), core = globe(75), layers = 5, j = (v) => r.num(-v, v);
    const plan = range(layers, (i) => { const count = [4, 3, 3, 3, 2][i], a0 = r.num(0, 360); return range(count, (k) => ({ a: a0 + (k * 360) / count + j(9), from: r.num(20, 30), long: r.num(78, 112), bend: r.num(70, 110), fat: r.num(9, 15) * (i > 3 ? 1.15 : 1), c: r.int(0, 5) })); });
    const spine = (b, t) => b.a + way * b.bend * t ** 1.35, half = (b, t) => b.fat * Math.sin(Math.PI * (0.16 + 0.84 * t)) ** 0.8;
    const sheets = plan.map((all) => { const s = new Sheet(); for (const b of all) { const m = 8, P = (t, e) => { const d = b.from + b.long * t; return at(90 - d, spine(b, t) + (e * half(b, t)) / Math.sin(d * RAD)); }; range(m, (k) => s.face(k === m - 1 ? [P(k / m, -1), P(k / m, 1), P(1, 0)] : [P(k / m, -1), P(k / m, 1), P((k + 1) / m, 1), P((k + 1) / m, -1)], { color: 0, line: 'line' })); } return plain(s, lat); });
    const list = (pal) => { const [dark, mid, pale] = byLight(pal), own = (truth, mixed) => (pal.real ? truth : mixed), steel = own([146, 148, 154], mix(dark, pale, 0.5)), navy = own([38, 58, 116], dark); return { dark, black: own([18, 20, 26], shade(dark, 0.35)), all: [[pale, steel, dark], [mix(mid, pale, 0.5), mid, shade(mid, 0.4)], [WHITE, pale, steel], [own([132, 170, 216], steel), navy, shade(navy, 0.45)], [pale, own([204, 136, 110], mix(mid, pale, 0.3)), shade(dark, 0.6)], [pale, mid, dark]] }; };
    const sheen = (all) => (pal) => { const { all: C } = list(pal); return (p) => {
      const d = 90 - p.lat; let best = [9]; for (const b of all) { const t = Math.max(0.001, Math.min(1, (d - b.from) / b.long)), e = (off(p.lon, spine(b, t)) * Math.sin(d * RAD)) / half(b, t); if (Math.abs(e) < Math.abs(best[0])) best = [e, t, b]; }
      const [e, t, b] = best; if (!b) return C[0][1]; const v = Math.max(-1, Math.min(1, e * way)), g = 0.05 * n(p.x * 6, p.y * 30, p.z * 6, 2); return ramp([C[b.c][2], C[b.c][1], C[b.c][0], C[b.c][1]], 0.08 + 0.46 * (v + 1) + g - 0.12 * t); }; };
    const heart = (pal) => { const { black, dark, all } = list(pal), to = local(0, FRONT, 180); return (p) => { const [x, y] = to(p), d = Math.hypot(x, y), a = Math.atan2(y, x), v = mod((a / Math.PI) * 4 + way * d * 0.035, 1); return mix(mix(black, dark, v), all[0][0], v > 0.86 ? 0.75 : 0); }; };
    return core && sheets.every(Boolean) && [{ ...easel(core, heart, { dim: 0.7 }), ratio: 0.46 }, ...sheets.map((s, i) => ({ ...easel(s, sheen(plan[i]), { along: true, dim: 0.5 }), ratio: 0.58 + i * 0.105, rot: lift(at([0, 24, -22, 30, -10][i], FRONT + [0, -30, 24, 16, -14][i])) }))];
  } },
  { id: 'pohorses', name: '蓝马', lat: 60, hues: [{ line: [40, 44, 90], tones: [[46, 78, 156], [212, 72, 56], [246, 212, 98]] }, { line: [40, 44, 90], tones: [[46, 78, 156], [178, 66, 112], [246, 222, 124]] }], make(r, lat) {
    // 低着头的蓝马站在红的黄的绿的山里。山绕成一圈，马也绕成一圈，走不出去也不想走
    const n = noise(r), sheet = globe(lat), j = (v) => r.num(-v, v), flip = r.pick([1, -1]), sites = range(3, (i) => [i ? 2 + j(3) : 6 + j(2), FRONT + i * 120 + (i ? j(6) : j(4)), i === 1 ? -flip : flip, i ? r.num(0.72, 0.85) : 0.98]);
    const hills = range(6, (i) => ({ y: 43 - i * 17 + j(3), a: r.num(7, 12), f: 2 + ((i * 2 + r.int(0, 1)) % 3), o: r.num(0, 6.3), b: r.num(3, 6), c: i }));
    const horse = sketch([
      // 远的两条腿、尾巴、身子、肚子的亮面、背上的暗面、鬃毛、脸
      { p: [[-9, -10], [-7, -26], [-8, -41], [-2, -41], [-1, -27], [0, -12]], tone: 2 }, { p: [[12, -12], [10, -25], [6, -33], [7, -42], [13, -42], [14, -33], [18, -22], [20, -10]], tone: 2 }, { p: [[25, 5], [33, -2], [34, -14], [31, -27]], wide: 6, tone: 3 },
      { p: [[-15, 30], [-15, 25], [-21, 20], [-28, 9], [-32, 2], [-30, -2], [-25, -1], [-20, 5], [-15, 6], [-15, -1], [-18, -9], [-16, -17], [-16, -29], [-18, -43], [-10, -43], [-9, -29], [-6, -17], [4, -14], [14, -16], [19, -25], [16, -34], [17, -44], [25, -44], [24, -34], [28, -23], [30, -8], [28, 4], [20, 9], [8, 6], [0, 9], [-4, 19], [-9, 27]], tone: 0 },
      { p: [[-15, -2], [-17, -9], [-14, -15], [-4, -14], [6, -11], [2, -5], [-7, -3]], tone: 1 }, { p: [[14, 7], [23, 7], [29, 1], [29, -9], [24, -8], [20, 0]], tone: 1 }, { p: [[-21, 19], [-28, 9], [-31, 2], [-26, 2], [-20, 11]], tone: 1 },
      { p: [[-15, 25], [-8, 21], [-4, 13], [1, 5]], wide: 6.4, tone: 3 }, { p: [[-14, 32], [-16, 25], [-11, 26]], tone: 3 }, { p: [[-21.6, 13], [-19.4, 14]], wide: 2.4, tone: 3 }]);
    const draw = (pal) => {
      const [dark, mid, pale] = byLight(pal), own = (truth, mixed) => (pal.real ? truth : mixed), green = own([70, 148, 92], mix(dark, pale, 0.45)), wine = own([146, 50, 104], mix(dark, mid, 0.6)), night = own([18, 26, 78], shade(dark, 0.5)), rose = own([240, 150, 130], mix(mid, pale, 0.45)), land = [mix(pale, rose, 0.25), rose, mid, wine, green, mix(pale, green, 0.4)];
      const coat = [dark, mix(dark, WHITE, 0.38), shade(dark, 0.72), night], to = sites.map(([a, b, f, k]) => [local(a, b, 62 * k), f, k]);
      return (p) => {
        const g = n(p.x * 2.4, p.y * 2.4, p.z * 2.4, 2); let c = mix(pale, WHITE, 0.45 + g * 0.4);
        // 山一道一道往前叠，每道的脊背亮一条
        for (const h of hills) { const top = h.y + h.a * Math.sin(h.f * p.lon * RAD + h.o) + h.b * Math.sin(5 * p.lon * RAD + h.o * 2), d = p.lat - top; c = mix(c, mix(shade(land[h.c], 0.82 + 0.25 * g), mix(land[h.c], WHITE, 0.45), Math.max(0, 1 + d / 13)), cover(d)); }
        for (const [l, f, k] of to) { const q = l(p); if (q) c = horse((q[0] * f) / k, q[1] / k, c, coat); }
        return c;
      };
    };
    return sheet && [easel(sheet, draw, { along: true, dim: 0.85 })];
  } },
];
