// 中国：园林、桥、村子、算盘、活字，挑那些转起来比原物多一层意思的
import { at, chain, latOf, lift, lonOf, RAD, spin } from '../vec.js';
import { byLight, truly } from '../colors.js';
import * as M from '../motifs.js';
import { Sheet } from '../sheet.js';
import { plain, range } from '../kit.js';
import { cover, glow, local, mix, noise, paint, ramp, shade, sketch } from '../paint.js';
import { easel, globe } from './canvas.js';
import { all, FRONT } from './bands.js';

const WHITE = [255, 255, 255], mod = (a, n) => ((a % n) + n) % n, off = (a, b = FRONT) => mod(a - b + 180, 360) - 180, cos = (d) => Math.cos(d * RAD);
/** 三种颜色各管什么：有原作颜色的照写的次序；玩家点了别的配色，就按深浅认，order 是从暗到亮数第几个 */
const roles = (pal, ...order) => { if (pal.real) return pal.tones; const all3 = byLight(pal); return order.map((i) => all3[i]); };
/** 正面往上抬 deg 度，负的是上头朝人倾过来 */
const bow = (deg) => spin([-Math.sin(FRONT * RAD), 0, Math.cos(FRONT * RAD)], deg);
/** 一块壳：[离正面几度, 纬度] 一圈点 */
const face = (s, pts, color = 0, more = {}) => s.face(pts.map(([x, y]) => at(y, FRONT + x)), { color, line: 'line', ...more });
const line = (s, a, b, more = {}) => s.line(s.node(at(a[1], FRONT + a[0])), s.node(at(b[1], FRONT + b[0])), { color: 'line', ...more });
/** 一条折线照一样的间隔重新取点，两头不动，隔得不小于 step */
function even(path, step = 4.6) {
  const long = path.slice(1).map((b, i) => Math.hypot(b[0] - path[i][0], b[1] - path[i][1])), sum = long.reduce((a, b) => a + b, 0), n = Math.max(1, Math.floor(sum / step));
  return range(n + 1, (k) => { let d = (sum * k) / n, i = 0; while (i < long.length - 1 && d > long[i]) d -= long[i++]; const t = Math.min(1, d / (long[i] || 1)), a = path[i], b = path[i + 1]; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; });
}
/** 二的 k/12 次方，写到小数点后 24 位 */
const twelfth = (k) => { let x = 10n ** 24n; const want = (2n ** BigInt(k)) * 10n ** 288n; for (let i = 0; i < 90; i++) x = (11n * x + want / x ** 11n) / 12n; while (x ** 12n > want) x--; while ((x + 1n) ** 12n <= want) x++; const more = (2n * x + 1n) ** 12n <= want * 4096n; return String(more ? x + 1n : x); };

/** 墙上的洞：一圈点，每 90 度五个 [0, 斜着, 45 度, 斜着, 90 度]，格子里再连几条木条。都照半径 1 写 */
const quarter = (q) => range(4, (k) => (k % 2 ? q.slice().reverse().map(([x, y]) => [-x, y]) : q).map(([x, y]) => (k > 1 ? [-x, -y] : [x, y])).slice(0, 4)).flat();
const LATTICE = [
  // 方窗、圆窗、海棠窗、菱花窗
  { rim: quarter([[0.86, 0], [0.86, 0.42], [0.86, 0.86], [0.42, 0.86], [0, 0.86]]), bars: (() => { const c = [[0.42, 0.42], [-0.42, 0.42], [-0.42, -0.42], [0.42, -0.42]]; return [...c.flatMap(([x, y]) => [[[x, y], [Math.sign(x) * 0.86, y]], [[x, y], [x, Math.sign(y) * 0.86]], [[x, y], [0, 0]]]), ...c.map((a, i) => [a, c[(i + 1) % 4]])]; })() },
  { rim: quarter([0, 22.5, 45, 67.5, 90].map((o) => [cos(o), Math.sin(o * RAD)])), bars: range(8, (i) => [i, i + 1].map((k) => [0.5 * cos(k * 45), 0.5 * Math.sin(k * 45 * RAD)])).flatMap(([a, b]) => [[a, b], [a, a.map((v) => v * 2)]]) },
  { rim: quarter([[1, 0], [0.94, 0.36], [0.6, 0.6], [0.36, 0.94], [0, 1]]), bars: range(4, (i) => [i, i + 1].map((k) => [0.42 * cos(k * 90 + 45), 0.42 * Math.sin((k * 90 + 45) * RAD)])).flatMap(([a, b]) => [[a, b], [a, a.map((v) => (v * 0.6) / 0.42 / Math.SQRT1_2)], [a, [0, 0]]]) },
  { rim: quarter([[1.06, 0], [0.8, 0.26], [0.53, 0.53], [0.26, 0.8], [0, 1.06]]), bars: range(4, (i) => [i, i + 1].map((k) => [0.5 * cos(k * 90), 0.5 * Math.sin(k * 90 * RAD)])).flatMap(([a, b]) => [[a, b], [a, a.map((v) => v * 2.12)], [a, [0, 0]]]) },
];
/** 平面上一点到一圈点的边多远，里面是负的 */
function depth(ring, x, y) { let near = 1e9, odd = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [ax, ay] = ring[j], [bx, by] = ring[i], ux = bx - ax, uy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * ux + (y - ay) * uy) / (ux * ux + uy * uy || 1))); near = Math.min(near, Math.hypot(x - ax - ux * t, y - ay - uy * t)); if (ay > y !== by > y && x < ax + (ux * (y - ay)) / uy) odd = !odd; } return odd ? -near : near; }

/** 千字文开头十六个字，12 × 12 的点阵，一行三个十六进制数 */
const TYPES = '0007fe060060060fff0600f0090198606c03 20824824ffd92f124924924b2483c1e4103f 060060fff0400881187d00600c818c7fe001 1087fe108fff0603fc2643fc2643fc108606 020060fff8018013fc060060fff0600601c0 020060fff8018610607fe4627fe4624627fe c446440fe844c444441ff2006484ccd86902 108fff1080607fe4007fc000248248649c4f 0007fe6066066067fe7fe6066066067fe606 3fc30c30c3fc30c30c3fc30c30c60c60cc3c 7fc11834e2e24a69180007fe492492492fff 3fc2043fc2043fc000fff400498460c98b06 fff8009fc800bffa40a46a2ca30a98b8ea03 020fff8012fe2106fce842842fc2842842fc fe12092097c9449c49ac9189109301601c07 f2112212cf388209fff28124124122133660'.split(' ').map((q) => range(12, (y) => parseInt(q.slice(y * 3, y * 3 + 3), 16)));
const inked = (k, x, y) => x >= 0 && x < 12 && y >= 0 && y < 12 && ((TYPES[mod(k, TYPES.length)][y] >> (11 - x)) & 1) === 1;
/** 球面上一点旁边的平面坐标 → 方向，和 paint.js 的 local 正好反过来 */
const near = (lat, lon) => { const c = at(lat, lon), e = [-Math.sin(lon * RAD), 0, cos(lon)], n = [-Math.sin(lat * RAD) * cos(lon), cos(lat), -Math.sin(lat * RAD) * Math.sin(lon * RAD)]; return ([x, y]) => { const d = Math.hypot(x, y), s = d ? Math.sin(d * RAD) / d : 0; return c.map((v, i) => v * cos(d) + (e[i] * x + n[i] * y) * s); }; };

/** 一笔一笔叠出来，每格只上占得最多的那一种颜色，不掺：像素小，利落才认得出。list 最多三种颜色 */
const crisp = (list) => { const pic = sketch(list), hot = [[255, 0, 0], [0, 255, 0], [0, 0, 255]]; return (x, y, under, tones) => { const c = pic(x, y, hot[under], hot), k = c[0] >= c[1] && c[0] >= c[2] ? 0 : c[1] >= c[2] ? 1 : 2; return tones[k]; }; };

export default [
  { id: 'fobridge', name: '金光穿洞', lat: 30, bare: true, hues: [
    { line: [150, 112, 84], tones: [[214, 176, 132], [255, 178, 58], [62, 84, 128]] },
    { line: [120, 104, 116], tones: [[196, 186, 186], [255, 138, 62], [70, 78, 122]] },
    { line: [116, 112, 104], tones: [[226, 214, 190], [255, 206, 92], [58, 112, 128]] },
  ], make(r, lat) {
    // 十七个桥洞：正中最大，往两头一个比一个小，绕一圈正好接上，接头是南湖岛。水面在赤道上，倒影和桥合成一个个圆，中间露着恒星
    const s = new Sheet(), big = r.num(10.4, 11), small = r.num(4.3, 4.7), pier = 5, end = r.num(10, 11.5), crown = r.num(21, 24), half = (k) => small + (big - small) * (1 - Math.abs(k) / 8), n = noise(r), side = r.pick([-1, 1]);
    const X = {}; X[0] = 0; for (let k = 1; k < 9; k++) { X[k] = X[k - 1] + half(k - 1) + pier + half(k); X[-k] = -X[k]; }
    const top = (x) => end + (crown - end) * Math.cos((Math.min(180, Math.abs(x)) * RAD) / 2) ** 1.3, high = (k) => top(X[k]) - (4.6 + 1.2 * (1 - Math.abs(k) / 8)), leg = (k) => Math.max(0, high(k) - half(k));
    // 一个洞的半边：从水面往上到洞顶
    const rib = (k, v) => even([[X[k] + v * half(k), 0], ...range(13, (i) => { const o = (i * 7.5) * RAD; return [X[k] + v * half(k) * Math.cos(o), leg(k) + (high(k) - leg(k)) * Math.sin(o)]; })], 4.4);
    for (const v of [1, -1]) for (let k = -8; k < 9; k++) {
      const next = k === 8 ? -8 : k + 1, turn = k === 8 ? 360 : 0, a = rib(k, 1), b = rib(next, -1).map(([x, y]) => [x + turn, y]), xa = X[k], xb = X[next] + turn, cut = k === 8 ? 3 : 2;
      const deck = range(cut + 1, (i) => { const x = xb + ((xa - xb) * i) / cut; return [x, top(off(x, 0))]; });
      face(s, [...a.slice().reverse(), ...b, ...deck].map(([x, y]) => [x, v * y]), v > 0 ? 0 : 2);
    }
    const sheet = plain(s, lat), hole = (x, y) => { let d = 99; for (let k = -8; k < 9; k++) { const u = off(x, X[k]), h = half(k), q = Math.abs(u); if (q > h + 8) continue; const e = y > leg(k) ? (Math.hypot(u / h, (y - leg(k)) / (high(k) - leg(k))) - 1) * Math.min(h, high(k) - leg(k)) : q - h; if (e < Math.abs(d)) d = e * (u * side > 0 ? 1 : 1.0001); } return d; };
    const draw = (pal) => {
      const [stone, gold, water] = roles(pal, 1, 2, 0), white = mix(stone, WHITE, 0.55);
      const wall = (x, y) => {
        const d = hole(x, y), up = top(x) - y, seam = n(x / 9, y / 5, 3) * 0.1;
        // 洞里的光漏到石头边上，往外一圈拱石，桥面上一排栏杆、一只只石狮子
        if (d < 1.6) return glow(mix(gold, WHITE, 0.3)); if (d < 3) return mix(gold, stone, 0.25); if (d < 4.2) return mix(stone, WHITE, 0.3);
        if (up < 1.3) return mod(Math.floor((x + 360) / 1.5), 3) ? shade(stone, 0.42) : glow(white);
        if (up < 2.8) return white; if (up < 4) return shade(stone, 0.55);
        return mix(stone, shade(stone, 0.66), (mod(Math.floor(y / 3) + Math.floor(x / 6), 2) ? 0.16 : 0) + seam);
      };
      return (p) => {
        const x = off(p.lon), y = p.lat;
        if (y > 0) return wall(x, y);
        // 倒影：同一座桥，颜色往水里沉，隔几行断成一道道波纹
        const wave = n(x / 7, y * 0.9, 7), c = wall(x, -y), deep = mix(water, shade(water, 0.6), -y / 30);
        return y > -1.5 ? mix(water, WHITE, 0.6) : c[3] > 200 && wave < 0.1 ? glow(mix(gold, water, 0.25)) : wave > 0.2 ? mix(deep, WHITE, 0.22) : mix(c, deep, 0.68);
      };
    };
    return sheet && [easel(sheet, draw, { along: true, dim: 0.8, rot: bow(r.num(-3, 3)) })];
  } },

  { id: 'foabacus', name: '算盘', lat: 45, bare: true, hues: [
    { line: [186, 142, 84], tones: [[92, 44, 28], [255, 190, 70], [226, 200, 158]] },
    { line: [150, 112, 72], tones: [[44, 34, 34], [214, 60, 40], [214, 184, 140]] },
    { line: [186, 160, 110], tones: [[30, 74, 70], [250, 206, 110], [196, 160, 112]] },
    { line: [200, 170, 130], tones: [[126, 62, 34], [84, 190, 170], [238, 216, 178]] },
  ], make(r, lat) {
    // 二十五档，拨的是朱载堉用大算盘开十二次方开出来的数，小数点后 24 位。换种子换一律
    const s = new Sheet(), k = r.int(1, 11), digits = [...twelfth(k)].map(Number), N = digits.length, D = 360 / N, from = -Math.floor(N * 0.18), h = 6.4, bar = 4.4, W = 4.5, TOP = r.num(35, 38), beam = TOP - bar - 2 * h - r.num(5, 6.5);
    const X = (i) => (i + from) * D, quad = (i, a, b, color) => face(s, [[X(i), a], [X(i + 1), a], [X(i + 1), b], [X(i), b]], color, { euler: [true, false, true, false] });
    const beads = [];
    digits.forEach((d, i) => {
      for (const [a, b] of [[TOP - bar, TOP], [beam - bar, beam], [-TOP, -TOP + bar]]) quad(i, a, b, 2);
      const bead = (y, on) => { face(s, [[X(i), y], [X(i) + W, y + h / 2], [X(i), y + h], [X(i) - W, y + h / 2]], on ? 1 : 0); beads.push({ i, y, on }); };
      const rod = (a, b) => { if (b - a > 0.5) line(s, [X(i), a], [X(i), b]); };
      // 上面两颗：一颗当五；下面五颗：一颗当一
      const five = d > 4, one = d % 5, ceil = TOP - bar, base = -TOP + bar;
      if (five) bead(beam, true); bead(ceil - h, false); if (!five) bead(ceil - 2 * h, false); rod(beam + (five ? h : 0), ceil - (five ? 1 : 2) * h);
      range(one, (j) => bead(beam - bar - (j + 1) * h, true)); range(5 - one, (j) => bead(base + j * h, false)); rod(base + (5 - one) * h, beam - bar - one * h);
    });
    const sheet = plain(s, lat);
    const draw = (pal) => {
      const [dark, lit, wood] = roles(pal, 0, 2, 1);
      return (p) => {
        const x = off(p.lon), y = p.lat, i = Math.round(x / D - from), u = x - X(i);
        if (y > TOP - bar || y < -TOP + bar) return Math.abs(Math.abs(y) - TOP + bar / 2) < 0.8 ? mix(wood, WHITE, 0.25) : wood;
        if (y < beam && y > beam - bar) return Math.abs(u) < 1.6 && mod(i, N) === 0 ? wood : off(x, X(0) + D / 2) ** 2 < 2 ? glow(lit) : mod(i, 4) === 0 && Math.abs(u) < 1.4 && Math.abs(y - beam + bar / 2) < 0.9 ? shade(wood, 0.45) : wood;
        const b = beads.find((q) => q.i === mod(i, N) && y >= q.y && y < q.y + h); if (!b) return dark;
        // 珠子当中亮、两头暗，拨过的发光
        const t = Math.abs(u) / W, v = (y - b.y) / h, c = b.on ? lit : dark;
        return b.on ? glow(mix(mix(c, WHITE, 0.5 * (1 - t)), shade(c, 0.7), 1 - v)) : v > 0.62 && v < 0.9 && t < 0.34 ? mix(c, WHITE, 0.4) : shade(c, 0.75 + 0.6 * v);
      };
    };
    return sheet && [easel(sheet, draw, { dim: 1, colors: (pal) => (tone) => [...(tone === 'line' ? pal.line : tone === undefined ? pal.line : roles(pal, 0, 2, 1)[tone]).map(Math.round), 255], rot: bow(r.num(-4, 4)) })];
  } },

  { id: 'fohui', name: '马头墙', lat: 45, bare: true, hues: [
    { line: [92, 98, 106], tones: [[240, 238, 230], [38, 42, 50], [168, 176, 178]] },
    { line: [96, 98, 104], tones: [[242, 236, 222], [44, 46, 54], [236, 176, 60]] },
    { line: [96, 98, 104], tones: [[238, 236, 232], [40, 44, 52], [226, 132, 150]] },
    { line: [72, 86, 104], tones: [[214, 224, 232], [26, 34, 50], [255, 190, 96]] },
  ], make(r, lat) {
    // 一层一圈房子，越往里越高，从外面看就是叠上去的一村白墙黑瓦；各圈转得快慢不一样，巷子一会儿开一会儿合。下面是倒影
    const n = noise(r), tall = r.num(0.94, 1.04), R = lat >= 75 ? [1, 0.87, 0.75, 0.64] : [1, 0.87, 0.75].slice(0, lat < 60 ? 2 : 3), H = [0.2, 0.35, 0.46, 0.55].map((h) => h * tall);
    const ring = (ratio, j) => {
      const s = new Sheet(), deg = (z) => Math.asin(Math.min(0.98, z / ratio)) / RAD, base = deg(H[j]), many = [6, 5, 5, 4][j], step = [5.6, 5.2, 4.8, 4.5][j], cols = [];
      let x = r.num(0, 360);
      for (let i = 0; i < many; i++) {
        // 一户：山墙一级一级往两边跌落，中间留一段矮的屋檐
        const W = 360 / many, up = r.num(0, 0.6) * step, part = r.num(0.62, 0.72), fits = (q) => ((W * part) / (2 * q - 1)) * cos(base + up + q * step) > 4.4, steps = [3, 2].filter(fits)[r.odds(0.75) ? 0 : 1] ?? (fits(2) ? 2 : 1), wing = (W * part) / (2 * steps - 1), wide = W - wing * (2 * steps - 1);
        range(2 * steps - 1, (k) => { const e = Math.min(k, 2 * steps - 2 - k); cols.push({ x, w: wing, top: base + up + e * step + 0.4, door: e === steps - 1 }); x += wing; });
        // 户和户之间：一堵矮墙，或者一条敞着的巷子
        if (j < 2 ? r.odds(0.55) : r.odds(0.3)) cols.push({ x, w: wide, open: true, top: 0 }); else cols.push({ x, w: wide, top: base - step * 0.95, low: true }); x += wide;
      }
      const foot = j ? deg(H[j - 1] * 0.5) : 0, least = Math.min(...cols.filter((c) => !c.open).map((c) => c.top)), cuts = [foot, ...range(4, (k) => foot + (least - foot) * (k + 1) / Math.ceil((least - foot) / 20)).filter((v) => v < least - 4.4)];
      cols.forEach((c, i) => {
        if (c.open) return;
        const a = cols[mod(i - 1, cols.length)], b = cols[(i + 1) % cols.length], L = c.x, Rr = c.x + c.w, y = c.top;
        for (const v of [1, -1]) cuts.forEach((low, k) => {
          const up = cuts[k + 1] ?? y, end = k === cuts.length - 1, pts = [[L, low], [Rr, low], ...(end && !b.open && b.top < y ? [[Rr, b.top]] : []), [Rr, up], [L, up], ...(end && !a.open && a.top < y ? [[L, a.top]] : [])];
          s.face(pts.map(([o, q]) => at(v * q, o)), { color: 0, line: 'line', euler: pts.map((q, k) => q[1] === pts[(k + 1) % pts.length][1]) });
        });
      });
      return { cols, base, sheet: plain(s, lat) };
    };
    const rings = R.map(ring);
    const draw = ({ cols }, j) => (pal) => {
      const [white, ink, warm] = roles(pal, 2, 0, 1), far = j / 5, wall = mix(white, [186, 198, 206], far), tile = mix(ink, wall, far * 0.7), grey = mix(wall, ink, 0.3);
      return (p) => {
        const c = cols.find((q) => mod(p.lon - q.x, 360) < q.w) ?? cols[0], u = mod(p.lon - c.x, 360), y = Math.abs(p.lat), d = c.top - y, e = Math.min(u, c.w - u), wet = p.lat < 0;
        let o = wall;
        // 墙头两行黑瓦，底下一道灰线；墙根返潮发灰；小窗开得很高
        if (d < 2.6) o = tile; else if (d < 3.9) o = grey;
        else if (c.low) o = mod(Math.floor(u / 1.5), 3) ? mix(wall, ink, 0.62) : tile;
        else if (c.door && y < 6 && Math.abs(u - c.w / 2) < 2.6) o = y > 4.6 ? tile : mix(ink, warm, 0.25);
        else if (Math.abs(u - c.w / 2) < 1.6 && d > 6.5 && d < 9) o = c.door ? glow(warm) : tile;
        else o = mix(wall, grey, Math.max(0, 0.75 * (1 - y / 7) + 0.7 * n(p.x * 7, p.y * 4, p.z * 7, 2)));
        if (!wet) return o;
        return n(p.x * 5, p.lat * 0.8, p.z * 5) > 0.3 ? mix(o, wall, 0.5) : [...mix(o, mix([120, 142, 150], ink, 0.2), 0.42), o[3] ?? 127];
      };
    };
    return all(rings.map((q, j) => ({ ...easel(q.sheet, draw(q, j), { along: true, dim: 0.85 }), ratio: R[j] })));
  } },

  { id: 'fogate', name: '月洞门', lat: 60, hues: [
    { line: [78, 82, 88], tones: [[242, 240, 232], [92, 138, 84], [58, 64, 74]] },
    { line: [80, 80, 84], tones: [[242, 236, 222], [206, 84, 44], [56, 58, 66]] },
    { line: [84, 82, 90], tones: [[240, 236, 234], [226, 132, 152], [62, 66, 78]] },
    { line: [66, 76, 96], tones: [[208, 220, 232], [96, 132, 128], [34, 42, 62]] },
  ], make(r, lat) {
    // 外面一堵白墙开三个月洞门，中间夹三扇花样不同的漏窗；里面一园子的景，两层转得不一样快，每次从门里看进去都是另一幅
    const s = new Sheet(), G = r.num(28, 30), kinds = [0, 1, 2, 3].map((k) => [r.next(), k]).sort((a, b) => a[0] - b[0]).map((q) => q[1]).slice(0, 3), w = r.num(13.5, 15), n = noise(r), TOP = 51, B = 39, turned = r.num(0, 360), shift = 0;
    const spot = (o, d, a) => { const c = at(0, FRONT + o), e = [-Math.sin((FRONT + o) * RAD), 0, cos(FRONT + o)], x = Math.sin(d * RAD) * cos(a), y = Math.sin(d * RAD) * Math.sin(a * RAD); return [0, 1, 2].map((i) => c[i] * cos(d) + e[i] * x + (i === 1 ? y : 0)); };
    const P = (o, x, y) => at(y, FRONT + o + x), put = (pts) => s.face(pts, { color: 0, line: 'line' });
    range(3, (g) => {
      const o = g * 120 + shift, W = o + 60;
      for (const [u, v] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) {
        const q = (a) => spot(o, G, v > 0 ? (u > 0 ? a : 180 - a) : (u > 0 ? -a : 180 + a)), e = (x, y) => P(o, u * x, v * y);
        put([q(0), q(15), q(30), e(36, 21), e(36, 0)]); put([q(30), q(45), q(60), e(18, B), e(36, B), e(36, 21)]); put([q(60), q(75), q(90), e(0, B), e(18, B)]);
        const rim = LATTICE[kinds[g]].rim.slice(0, 5), h = (i) => P(W, u * rim[i][0] * w, v * rim[i][1] * w), c = (x, y) => P(W, u * x, v * y);
        put([h(0), h(1), c(24, 21), c(24, 0)]); put([h(1), h(2), h(3), c(24, B), c(24, 21)]); put([h(3), h(4), c(0, B), c(24, B)]);
      }
      for (const [a, b] of LATTICE[kinds[g]].bars) s.line(s.node(P(W, a[0] * w, a[1] * w)), s.node(P(W, b[0] * w, b[1] * w)), { color: 'bar' });
    });
    const posts = range(3, (g) => [0, 18, 36, 60, 84, 102].map((x) => x + g * 120 + shift)).flat();
    for (const [a, b] of [[B, TOP], [-TOP, -B]]) posts.forEach((x, i) => { const z = posts[(i + 1) % 18]; s.face([P(0, x, a), P(0, z, a), P(0, z, b), P(0, x, b)], { color: 2, line: 'line', euler: [true, false, true, false] }); });
    const wall = plain(s, lat), inner = globe(lat);
    const skin = (pal) => {
      const [white, , ink] = roles(pal, 2, 1, 0), brick = mix(ink, white, 0.3);
      return (p) => {
        const x = off(p.lon - shift), g = Math.round(x / 120), u = x - g * 120, m = Math.abs(u) > 36, y = p.lat;
        if (y > B - 0.5) return y < B + 2.4 ? (mod(p.col, 4) < 2 ? ink : mix(ink, white, 0.45)) : y > TOP - 2 ? shade(ink, 0.7) : mod(p.col, 4) < 2 ? shade(ink, 0.8) : mix(ink, white, 0.22);
        if (y < -B) return mix(brick, ink, mod(p.row, 3) === 0 || mod(p.col + (Math.floor(p.row / 3) % 2) * 3, 6) === 0 ? 0.5 : 0);
        const k = mod(m && u > 0 ? g : g - 1, 3), v = off(x, k * 120 + 60), d = m ? depth(LATTICE[kinds[k]].rim, v / w, y / w) * w : Math.acos(Math.min(1, cos(y) * cos(u))) / RAD - G;
        if (d < 1.6) return ink; if (d < 3.3 && !m) return brick; if (d < 4.4 && !m) return mix(brick, white, 0.6);
        // 雨水从瓦上往下淌、潮气从墙根往上爬
        const rain = 0.34 * Math.max(0, 1 - (B - y) / 16) * (0.6 + n(p.lon / 3, 1, y / 30)), damp = 0.4 * Math.max(0, 1 - (y + B) / 14) * (0.7 + n(p.x * 6, p.y * 6, p.z * 6, 2));
        return mix(white, mix(ink, [120, 140, 120], 0.5), Math.max(0, rain) + Math.max(0, damp) + 0.05 * n(p.x * 5, p.y * 5, p.z * 5, 2));
      };
    };
    // 园子：六处景绕一圈。0 墨 1 叶子 2 白 3 花 4 石头 5 石头的暗处 6 木头 7 深一点的叶子
    const leaf = (x, y, a, l, tone = 1, wide = 1.7) => ({ p: [[x, y], [x + l * 0.5 * cos(a), y + l * 0.5 * Math.sin(a * RAD)], [x + l * cos(a), y + l * Math.sin(a * RAD)]], wide, tone });
    const bamboo = (x0, many) => range(many, (i) => { const x = x0 + i * 4.6 + r.num(-1, 1), h = r.num(22, 36), b = r.num(-3, 3); return [{ p: [[x, -16], [x + b * 0.3, h * 0.4], [x + b, h]], wide: 1.5, tone: i % 2 ? 1 : 7 }, ...range(9, () => { const t = r.num(0.25, 1), a = r.pick([-1, 1]); return leaf(x + b * t, -16 + (h + 16) * t, a > 0 ? r.num(-60, -15) : r.num(195, 240), r.num(5, 8.5), r.pick([1, 7])); })]; }).flat();
    const rock = (x, k) => [{ p: [[-9, -17], [-11, -6], [-7, 1], [-12, 9], [-6, 19], [2, 25], [8, 20], [6, 11], [12, 4], [8, -5], [13, -17]], tone: 4 }, { p: [[-8, -16], [-9, -6], [-5, 1], [-9, 9], [-5, 16]], wide: 1.8, tone: 2 }, { p: [[-3, 8], [1, 13], [4, 9], [1, 4]], tone: 5 }, { p: [[0, -5], [5, -2], [6, -9], [1, -11]], tone: 5 }, { p: [[-5, -9], [-2, -6], [-3, -13]], tone: 5 }, { p: [[7, -16], [5, -4], [9, 4], [4, 12], [5, 19]], wide: 1.4, tone: 5 }].map((q) => ({ ...q, p: q.p.map(([a, b]) => [x + a * k, -17 + (b + 17) * k]) }));
    const tree = (x, tone) => { const list = [{ p: [[x - 2, -17], [x + 1, -4], [x - 3, 6], [x + 2, 18]], wide: 3, tone: 0 }, { p: [[x - 1, 4], [x + 8, 11], [x + 16, 13]], wide: 1.9, tone: 0 }, { p: [[x - 1, 8], [x - 10, 14], [x - 17, 14]], wide: 1.7, tone: 0 }]; range(46, () => { const a = r.num(0, 360), d = Math.sqrt(r.next()), X = x + 21 * d * cos(a), Y = 18 + 12 * d * Math.sin(a * RAD), z = r.num(1.3, 2.7); list.push({ p: range(6, (i) => [X + z * cos(i * 60), Y + z * Math.sin(i * 60 * RAD)]), tone: r.odds(0.72) ? tone : tone === 3 ? 2 : 7 }); }); return list; };
    const hall = [...[-13, -5, 5, 13].map((x) => ({ p: [[x, -15], [x, 6]], wide: 1.9, tone: 6 })), { p: [[-15, -12], [15, -12]], wide: 1.6, tone: 6 }, { p: [[-14, 2], [14, 2]], wide: 1.5, tone: 6 }, { p: [[-25, 9.5], [-17, 6], [0, 4.6], [17, 6], [25, 9.5], [19, 9.5], [10, 14], [4, 21], [0, 24], [-4, 21], [-10, 14], [-19, 9.5]], tone: 0 }, { p: [[-24, 9.8], [-14, 9], [-6, 15], [-1, 23]], wide: 1.1, tone: 5 }, { p: [[24, 9.8], [14, 9], [6, 15], [1, 23]], wide: 1.1, tone: 5 }, { p: [[0, 23], [0, 29]], wide: 1.9, tone: 0 }];
    const palm = (x) => [{ p: [[x, -16], [x + 1, 6]], wide: 3, tone: 7 }, ...[150, 118, 88, 60, 28, 6, 176].map((a, i) => ({ p: [[x + 1, 5], [x + 1 + 12 * cos(a), 7 + 13 * Math.sin(a * RAD)], [x + 1 + 21 * cos(a - Math.sign(cos(a)) * 16), 5 + 17 * Math.sin((a - Math.sign(cos(a)) * 16) * RAD)]], wide: 5, tone: i % 2 ? 7 : 1 }))];
    const lotus = range(5, (i) => { const x = i * 9 - 18 + r.num(-2, 2), y = r.num(-31, -22), z = r.num(3.4, 5); return [{ p: range(8, (k) => [x + z * 1.5 * cos(k * 45), y + z * 0.55 * Math.sin(k * 45 * RAD)]), tone: i % 2 ? 7 : 1 }, ...(i % 2 ? [leaf(x, y, 90, 7, 7, 1.1), ...[60, 90, 120].map((a) => leaf(x, y + 7, a, 4.4, 3, 2.4))] : [])]; }).flat();
    const views = [[...bamboo(4, 4), ...rock(-7, 1)], hall, [...tree(-3, 3), ...rock(16, 0.6)], [...palm(-6), ...rock(11, 0.75)], [...bamboo(-20, 7)], [...rock(-13, 0.7), ...tree(5, 3)]].map((v, i) => { const o = turned + i * 60; return { to: local(0, o, 52), pic: sketch(v) }; }), ponds = range(3, (i) => ({ to: local(0, turned + i * 120 + 20, 52), pic: sketch(lotus) })), moon = local(26, turned + 206, 14);
    const yard = (pal) => {
      const [white, green, ink] = roles(pal, 2, 1, 0), real = truly(pal, green), warm = green[0] > green[1], leafy = real && warm ? [104, 132, 84] : green, bloom = warm ? green : [222, 96, 92], paper = mix(white, [250, 246, 232], 0.5), water = mix(mix(leafy, [150, 190, 186], 0.6), ink, 0.15);
      const tones = [ink, warm ? leafy : green, WHITE, bloom, mix(ink, white, 0.55), mix(ink, white, 0.15), mix(ink, [150, 70, 50], 0.6), shade(leafy, 0.62)];
      return (p) => {
        const y = p.lat, wall = 1.5; let c = mix(paper, mix(paper, water, 0.35), y / 70); const q = moon(p); if (q && Math.hypot(...q) < 9) c = glow(mix(WHITE, [255, 236, 190], 0.4));
        if (y < wall && y > -16) c = y > wall - 2.8 ? ink : mix(paper, WHITE, 0.6);
        if (y <= -16) c = y > -18 ? mix(ink, white, 0.5) : n(p.x * 4, y * 0.7, p.z * 4) > 0.22 ? mix(water, WHITE, 0.4) : mix(water, shade(water, 0.7), (-y - 18) / 60);
        for (const v of views) { const e = v.to(p); if (e) c = v.pic(e[0], e[1], c, tones); }
        if (y < -17) for (const v of ponds) { const e = v.to(p); if (e) c = v.pic(e[0], e[1], c, tones); }
        return c;
      };
    };
    return wall && inner && [{ ...easel(inner, yard, { along: true, dim: 0.92 }), ratio: 0.8 }, { ...easel(wall, skin, { along: true, dim: 0.75 }), ratio: 1 }];
  } },

  { id: 'fotulou', name: '土楼', lat: 30, bare: true, hues: [
    { line: [70, 62, 56], tones: [[214, 168, 108], [62, 64, 70], [214, 60, 40]] },
    { line: [70, 62, 56], tones: [[196, 140, 92], [74, 66, 62], [250, 176, 70]] },
    { line: [80, 74, 66], tones: [[224, 192, 142], [54, 66, 72], [190, 60, 46]] },
  ], make(r, lat) {
    // 承启楼：外面一圈最高，往里一圈比一圈矮，整座朝人斜着放，平着看才看得见里圈，正中留给恒星。各圈慢慢错开
    const n = noise(r), R = [1, 0.81, 0.63, 0.46], eaves = [r.num(9, 12), r.num(7, 10), r.num(5, 8), 6], gates = r.pick([2, 3]), tilt = bow(-r.num(24, 30)), turned = r.num(-12, 12), beds = r.pick([6, 7.5]);
    const layers = R.map((ratio, j) => {
      const s = new Sheet(), m = [24, 24, 20, 16][j], foot = [-26, -20, -16, -14][j], e = eaves[j];
      for (const [a, b, c] of [[foot, e, 0], [e, 29.5, 1]]) range(m, (i) => face(s, [[(i * 360) / m, a], [((i + 1) * 360) / m, a], [((i + 1) * 360) / m, b], [(i * 360) / m, b]], c, { euler: [true, false, true, false] }));
      const draw = (pal) => {
        const [mud, tile, red] = roles(pal, 2, 0, 1), wood = mix(mud, [92, 50, 30], 0.72), pale = mix(mud, WHITE, 0.6);
        return (p) => {
          const x = off(p.lon - turned), y = p.lat;
          // 瓦：一垄亮一垄暗，檐口一道滴水，屋脊一道白灰
          if (y > e) return y > 27.6 ? mix(tile, WHITE, 0.5) : y < e + 1.6 ? shade(tile, 0.45) : mod(p.col, 3) === 0 ? shade(tile, 0.62) : mix(tile, WHITE, 0.08 + 0.16 * Math.max(0, n(p.x * 6, p.y * 6, p.z * 6, 2)));
          if (!j) {
            const g = off(x, Math.round(x / (360 / gates)) * (360 / gates)), door = Math.abs(g);
            if (door < 5.6 && y < -6 - 0.12 * door ** 2 + 0.5) return door < 3.2 && y < -10 ? [40, 26, 22] : door < 5.6 && door > 3.4 && y < -9 ? red : pale;
            if (y < foot + 4) return mix([146, 140, 130], mud, 0.4 + 0.5 * n(p.x * 20, p.y * 20, p.z * 20));
            const u = mod(x + beds / 2, beds) - beds / 2;
            if (Math.abs(u) < 1 && y > e - 5 && y < e - 2.4) return [44, 30, 26];
            if (Math.abs(u) < 0.8 && y > e - 11 && y < e - 9) return [60, 40, 32];
            return mix(mix(mud, shade(mud, 0.7), mod(y, 4.5) < 1.5 ? 0.35 : 0), pale, 0.28 * n(p.x * 3, p.y * 8, p.z * 3, 3) + 0.1);
          }
          const u = mod(x, 9) - 4.5;
          return y > e - 2 ? shade(wood, 0.5) : Math.abs(Math.abs(u) - 4.5) < 0.9 ? wood : Math.abs(u) < 1.6 && y > e - 6 && y < e - 2.6 ? glow(red) : y > e - 9 ? shade(wood, 0.45) : y > e - 10.6 ? mix(wood, mud, 0.5) : Math.abs(u) < 1.8 ? shade(wood, 0.6) : pale;
        };
      };
      return { ...easel(plain(s, lat), draw, { along: true, dim: 0.7 }), ratio, rot: tilt };
    });
    return all(layers);
  } },

  { id: 'foinlay', name: '螺钿', lat: 75, tight: 1.15, hues: [
    { line: [30, 24, 26], tones: [[22, 16, 20], [214, 236, 232], [214, 62, 30]] },
    { line: [44, 26, 22], tones: [[54, 18, 16], [236, 226, 214], [240, 150, 50]] },
    { line: [26, 34, 48], tones: [[14, 24, 44], [206, 230, 246], [232, 84, 60]] },
  ], make(r, lat) {
    // 黑漆那层是真挖空的，底下一颗贝壳做的球转得更快：每一片花瓣的颜色都在变，像把漆盘拿在手里慢慢转
    const s = new Sheet(), N = r.pick([8, 8, 9, 10]), n = noise(r), n2 = noise(r), lean = lift(at(r.num(-3, 3), FRONT + r.num(-3, 3))), speck = r.pick([[[70, 190, 190], [40, 80, 170]], [[90, 200, 190], [230, 236, 230]]]);
    // 一圈花瓣：根踩在里面那道圈上，尖顶着外面那道圈；圈和圈之间错半瓣。[圈在哪, 圈上隔几瓣一个节点, 这圈花瓣的宽, 错多少]
    const D = 360 / N, hoops = [[15, 0.5, 1, 0], [r.num(35.4, 37), 0.25, 0.5, 0.25], [r.num(53.6, 55), 0.25, 0.5, 0], [72, 0.25, 0.5, 0.25], [90, 0.25]], fat = r.num(0.94, 1);
    for (const v of [1, -1]) {
      const P = (d, a) => at(v * (90 - d), a * D);
      s.face(range(2 * N, (i) => P(15, i / 2)), { color: 2, line: 'line' });
      hoops.slice(0, -1).forEach(([a, gapA, q, t], k) => {
        const [b, gapB] = hoops[k + 1], h = b - a, half = (d, f) => Math.min(((D * q) / 2 - 2.2 / Math.sin(d * RAD)) * f * fat, (D * q) / 2 - 2.15 / Math.sin(d * RAD)) / D, rows = k ? [[0.27, 0.86], [0.52, 1], [0.77, 0.78]] : [[0.28, 0.78], [0.53, 1], [0.78, 0.84]];
        range(N / q, (i) => {
          const c = i * q + t, side = (x, u) => rows.map(([f, w]) => P(a + h * f, x + u * half(a + h * f, w))), arc = (d, g) => range(Math.round(q / g) + 1, (j) => P(d, c + j * g));
          s.face([...arc(a, gapA), ...side(c + q, -1), ...arc(b, gapB).reverse(), ...side(c, 1).reverse()], { color: 0, line: 'line' });
          s.line(s.node(P(a, c)), s.node(P(b, c)), { color: 'vein' });
        });
      });
    }
    const lacquer = plain(s, lat), pearl = globe(lat);
    const top = (pal) => { const [black, white, amber] = roles(pal, 0, 2, 1); return (p) => { const d = 90 - Math.abs(p.lat); if (d < 7.5) return glow(mix(amber, WHITE, 0.4 * (1 - d / 7.5))); if (d < 9.2) return shade(amber, 0.5); if (d > 11.6 && d < 13.2) return glow(white);
      // 花和花之间点一朵小花：琥珀的心、贝壳的边
      for (const [b, , q, t] of hoops.slice(1, 4)) { const e = Math.abs(d - b) > 4 ? 9 : Math.hypot((mod((p.lon / D - t) / q + 0.5, 1) - 0.5) * q * D * Math.sin(d * RAD), d - b); if (e < 1.5) return glow(amber); if (e < 3.4) return glow(mix(white, [255, 190, 220], 0.5 + 0.5 * n(p.x * 9, p.y * 9, p.z * 9))); }
      const q = n(p.x * 60, p.y * 60, p.z * 60); return q > 0.52 ? speck[0] : q < -0.55 ? speck[1] : mix(black, white, 0.03); }; };
    const nacre = (pal) => { const [, white] = roles(pal, 0, 2, 1), film = [[255, 176, 206], [255, 236, 200], [150, 240, 214], [120, 196, 255], [206, 170, 255], [255, 176, 206]]; return (p) => { const t = 1.6 * n(p.x * 1.5, p.y * 1.5, p.z * 1.5, 2) + 0.5 * n2(p.x * 7, p.y * 2, p.z * 7, 2) + p.lon / 120; return glow(mix(ramp(film, mod(t, 1)), white, 0.3 + 0.5 * Math.max(0, n2(p.x * 5, p.y * 5, p.z * 5)))); }; };
    return lacquer && pearl && [{ ...easel(pearl, nacre, { along: true, dim: 1 }), ratio: 0.93, rot: spin([r.num(-1, 1), 1, r.num(-1, 1)], 30) }, { ...easel(lacquer, top, { rim: (pal) => mix(roles(pal, 0, 2, 1)[0], roles(pal, 0, 2, 1)[1], 0.1) }), ratio: 1, rot: lean }];
  } },

  { id: 'fotype', name: '活字', lat: 30, hues: [
    { line: [120, 78, 44], tones: [[190, 132, 78], [244, 234, 210], [34, 28, 28]] },
    { line: [80, 60, 48], tones: [[112, 70, 46], [238, 226, 200], [190, 44, 34]] },
    { line: [96, 104, 104], tones: [[132, 146, 142], [240, 238, 226], [28, 44, 74]] },
  ], make(r, lat) {
    // 外面是一块块刻着反字的木活字，里面是印好的一张纸，字是正的。两层转得不一样快，字模一块块从纸上滚过去
    const n = noise(r), rows = lat < 60 ? [13.5, -13.5] : [40.5, 13.5, -13.5, -40.5], high = (y) => Math.abs(y) > 30, start = 4 * r.int(0, 3), odd = r.int(0, 1), s = new Sheet(), seal = [r.int(0, rows.length - 1), r.pick([-1, 1, 2])], many = (y) => (high(y) ? 10 : 16);
    // 一列从上往下念四个字，一列一列从右往左排，照老书的规矩。字的一点正好落在一格上
    const spot = (lon, y) => { const i = rows.findIndex((q) => Math.abs(y - q) < 13.5); if (i < 0) return null; const m = many(rows[i]), P = 360 / m, wide = high(rows[i]) ? 2.25 : 1.5, k = Math.round(off(lon) / P); return { i, k, u: Math.floor((off(lon) - k * P - (m > 10 ? 0.75 : 0)) / wide) + 6, v: Math.floor((rows[i] - y) / 1.5 + 6), word: start + i - k * rows.length }; };
    rows.forEach((y, i) => { const m = many(y), P = 360 / m, w = m > 10 ? 9.6 : 13.6; range(m, (c) => { if (mod(c + i + odd, 2)) return; const x = c * P + (m > 10 ? 0.75 : 0); face(s, [[x - w, y - 10], [x + w, y - 10], [x + w, y + 10], [x - w, y + 10]], 0, { euler: [true, false, true, false] }); }); });
    const blocks = plain(s, lat), page = globe(lat);
    const wooden = (pal) => { const [wood] = roles(pal, 1, 2, 0), pale = mix(wood, WHITE, 0.45); return (p) => {
      const q = spot(p.lon, p.lat); if (!q) return wood;
      const x = q.u, y = q.v, grain = 0.12 * n(p.x * 4 + q.k * 3, p.y * 22, p.z * 4, 2);
      if (x < 0 || y < 0 || x > 11 || y > 11) return mix(shade(wood, 0.82), pale, 0.2 + grain * 2);
      // 反字：左右倒过来；笔画高出来，底子挖下去
      return inked(q.word, 11 - x, y) ? mix(pale, WHITE, 0.1 + grain) : shade(wood, 0.34 + (inked(q.word, 11 - x, y - 1) ? -0.1 : 0) + grain);
    }; };
    const paper = (pal) => { const [, sheet, ink] = roles(pal, 1, 2, 0), red = ink[0] > 120 ? [40, 34, 34] : [196, 44, 32]; return (p) => {
      const q = spot(p.lon, p.lat), base = mix(sheet, [190, 160, 110], 0.1 + 0.16 * n(p.x * 5, p.y * 5, p.z * 5, 3)), top = rows[0] + 13.5; if (!q) return Math.abs(p.lat) < top + 3 && Math.abs(p.lat) > top + 1 ? ink : base;
      const x = q.u, y = q.v;
      if (q.i === seal[0] && q.k === seal[1] && x > -2 && x < 13 && y > -2 && y < 13) return inked(q.word, x, y) ? base : red;
      return inked(q.word, x, y) ? mix(ink, base, Math.max(0, 0.3 * n(p.x * 30, p.y * 30, p.z * 30))) : base;
    }; };
    const tilt = bow(r.num(-6, 4));
    return blocks && page && [{ ...easel(page, paper, { rim: (pal) => mix(roles(pal, 1, 2, 0)[1], roles(pal, 1, 2, 0)[0], 0.35) }), ratio: 0.84, rot: tilt }, { ...easel(blocks, wooden, { rim: (pal) => shade(roles(pal, 1, 2, 0)[0], 0.5) }), ratio: 1, rot: tilt }];
  } },

  { id: 'foswift', name: '沙燕', lat: 45, bare: true, hues: [
    { line: [214, 180, 120], tones: [[30, 32, 40], [250, 246, 234], [220, 48, 40]] },
    { line: [214, 180, 120], tones: [[34, 62, 142], [248, 246, 236], [236, 96, 52]] },
    { line: [220, 186, 124], tones: [[196, 36, 34], [252, 244, 226], [36, 116, 96]] },
    { line: [206, 176, 120], tones: [[24, 98, 92], [250, 244, 226], [232, 78, 96]] },
  ], make(r, lat) {
    // 一群沙燕绕着太阳飞，近的远的高的低的；放得到底的，线都牵在底下一只手里
    const D = [[0, 25], [5.5, 22], [6.6, 14], [-6.6, 14], [-5.5, 22]], sides = (q) => [q, q.map(([x, y]) => [-x, y]).reverse()];
    const PARTS = [D, [[6.6, 14], [8.5, -3], [5.4, -12], [0, -14.4], [-5.4, -12], [-8.5, -3], [-6.6, 14]], ...sides([[6.6, 14], [19, 17], [20, 0], [8.5, -3]]), ...sides([[19, 17], [29, 16], [35, 9.5], [31, 1.5], [20, 0]]), ...sides([[0, -14.4], [5.4, -12], [15, -21], [24, -33], [19, -40], [10, -36], [4.6, -26]])];
    const bird = (lat0, lon, k, roll) => { const c = cos(roll), q = Math.sin(roll * RAD); return { lat: lat0, lon, k, put: (() => { const to = near(lat0, lon); return ([x, y]) => to([(x * c - y * q) * k, (x * q + y * c) * k]); })(), see: (() => { const to = local(lat0, lon, 46 * k); return (p) => { const e = to(p); return e && [(e[0] * c + e[1] * q) / k, (-e[0] * q + e[1] * c) / k]; }; })() }; };
    const hand = lat >= 75, spin3 = r.num(-8, 8), size = () => r.num(0.88, 1);
    const plan = [[1, [[6, 0], [14, 122], [-2, 238]]], [0.8, [[22, 62], [2, 180], [16, 300]]], [0.62, [[0, 24], [20, 146], [8, 262]]]].map(([ratio, list]) => {
      const s = new Sheet(), birds = list.map(([y, o]) => bird(y + r.num(-3, 3), FRONT + o + spin3, size(), r.num(-13, 13)));
      for (const b of birds) {
        PARTS.forEach((q) => s.face(q.map(b.put), { color: 0, line: 'line' }));
        if (!hand) continue;
        // 线从腰上牵下来，穿过两条尾巴中间
        let last = s.node(b.put([0, -14.4])); const lead = b.put([0, -42]), low = latOf(lead), lon = lonOf(lead);
        for (const q of [lead, ...range(2, (i) => at(low + ((-71 - low) * (i + 1)) / 3, lon)), at(-71, lon)]) { const v = s.node(q); s.line(last, v, { color: 'line' }); last = v; }
        b.end = lon;
      }
      if (hand) { const ends = birds.map((b) => mod(b.end, 360)).sort((a, b) => a - b), all3 = ends.flatMap((a, i) => { const w = mod((ends[(i + 1) % 3] ?? 0) - a, 360) || 360, m = Math.max(1, Math.floor(w / 24)); return range(m, (j) => a + (w * j) / m); }); s.ring(all3.map((o) => s.node(at(-71, o))), { euler: true, fill: false, line: 'line' }); }
      return { ratio, sheet: plain(s, lat), birds };
    });
    // 蝙蝠：福。头朝上，翅膀两个尖
    const bat = (x, y, k, turn, tone) => { const c = cos(turn) * k, q = Math.sin(turn * RAD) * k; return { tone, p: [[0, 2], [1.4, 1.2], [3.4, 2.6], [6.4, 1.2], [5.4, -0.8], [3.4, -0.4], [1.6, -2.2], [0, -1.2], [-1.6, -2.2], [-3.4, -0.4], [-5.4, -0.8], [-6.4, 1.2], [-3.4, 2.6], [-1.4, 1.2]].map(([a, b]) => [x + a * c - b * q, y + a * q + b * c]) }; }, dot = (x, y, z, tone) => ({ tone, p: range(8, (i) => [x + z * cos(i * 45), y + z * Math.sin(i * 45 * RAD)]) });
    // 只画右半边，左边照着翻。0 底色 1 白 2 点缀 3 黑。一格就是一笔，不掺色才利落
    const coat = sketch([
      { p: [[8.4, 11.6], [18, 14.4], [27, 13.6], [31, 9.4], [26, 6.4], [17, 6], [9.6, 4]], tone: 1 }, bat(19, 10, 1.05, -4, 2),
      ...range(4, (i) => ({ p: [[13 + i * 5, 3], [12.4 + i * 5.3, -3]], wide: 2.2, tone: 1 })),
      { p: [[0, 12], [4.8, 10.4], [6.4, 1], [4.6, -6], [0, -7.6]], tone: 1 }, dot(0, 3.2, 4.2, 2), dot(0, 3.2, 1.5, 1), { p: [[0, -10.4], [6, -9.8]], wide: 1.8, tone: 2 },
      { p: [[4.4, -16.4], [11, -24], [18.6, -36]], wide: 2.2, tone: 1 }, { p: [[9.4, -16.6], [15.6, -23.6], [22.6, -33]], wide: 2, tone: 1 }, dot(15.4, -29.6, 2.5, 2),
      dot(3.4, 17.8, 2.7, 1), dot(3, 17.6, 1.3, 3), { p: [[0, 23.4], [3, 22.6]], wide: 2, tone: 2 }, { p: [[0, 13.8], [1.6, 13.6]], wide: 1.8, tone: 2 },
    ]), snap = (c, tones) => tones.reduce((a, q) => (Math.hypot(q[0] - c[0], q[1] - c[1], q[2] - c[2]) < Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]) ? q : a));
    const skin = (birds) => (pal) => { const [dye, white, red] = roles(pal, 0, 2, 1), ink = [24, 24, 30]; return (p) => { let best = null, far = 1e9; for (const b of birds) { const e = b.see(p); if (e && Math.hypot(...e) < far) { far = Math.hypot(...e); best = e; } } if (!best) return dye; const tones = [dye, white, red, ink]; return snap(coat(Math.abs(best[0]), best[1], dye, tones), tones); }; };
    const tilt = bow(r.num(-5, 3));
    return all(plan.map(({ ratio, sheet, birds }) => ({ ...easel(sheet, skin(birds), { colors: (pal) => (tone) => [...(tone === 0 ? roles(pal, 0, 2, 1)[0] : pal.line).map(Math.round), 255] }), ratio, rot: tilt })));
  } },

  { id: 'fosancai', name: '唐三彩', lat: 75, tight: 1.12, hues: [
    { line: [140, 92, 52], tones: [[204, 112, 30], [54, 118, 66], [246, 232, 196]] },
    { line: [96, 84, 92], tones: [[34, 66, 150], [214, 136, 44], [246, 236, 210]] },
    { line: [110, 80, 52], tones: [[134, 66, 30], [96, 146, 76], [240, 222, 176]] },
  ], make(r, lat) {
    // 一只带盖的罐子。釉从肩上往下淌，淌到哪儿停、谁压着谁，窑里说了算；底下一截露着胎
    const n = noise(r), n2 = noise(r), L = new Map(), band = (ratio, m, lo, hi) => { const s = L.get(ratio) ?? L.set(ratio, new Sheet()).get(ratio); range(m, (i) => s.face([at(lo, (i * 360) / m), at(lo, ((i + 1) * 360) / m), at(hi, ((i + 1) * 360) / m), at(hi, (i * 360) / m)], { color: 0, line: 'line', euler: [true, false, true, false] })); return s; };
    band(0.88, 18, 63, 70); { const s = band(0.95, 12, 65.5, 73); s.ring(range(12, (i) => s.node(at(73, i * 30))), { euler: true, color: 0, line: 'line' }); } band(0.88, 18, -68, -58);
    const body = globe(lat), runs = range(r.int(44, 52), (i) => ({ lon: i * 137.5 + r.num(-9, 9) + 360, from: r.num(46, 84), to: r.odds(0.6) ? r.num(-50, -12) : r.num(-12, 26), wide: r.num(3, 7.6), kind: r.pick([0, 0, 1, 1, 2]) })).sort((a, b) => b.to - a.to), spots = r.pick([0, 12, 15]), row = r.num(12, 20);
    const glaze = (pal) => {
      const [a, b, cream] = roles(pal, 1, 0, 2), clay = mix(cream, [214, 178, 140], 0.65), kinds = [a, b, mix(cream, WHITE, 0.2)];
      return (p) => {
        const sway = 2.2 * n(p.x * 3, p.y * 3, p.z * 3, 2), hem = -36 + 7 * n2(p.x * 2.4, 0, p.z * 2.4, 2); let low = hem, c = p.lat > hem ? mix(cream, a, 0.1 + 0.3 * Math.max(0, n(p.x * 4, p.y * 1.5, p.z * 4, 3))) : clay;
        for (const q of runs) {
          const x = off(p.lon + sway, q.lon) * cos(p.lat), t = (q.from - p.lat) / (q.from - q.to), drop = Math.hypot(x, p.lat - q.to) - q.wide * 0.6, d = t < 0 || t > 1 ? 9 : Math.abs(x) - q.wide * (0.34 + 0.66 * (1 - t) ** 1.2), e = Math.min(d, drop);
          if (e < 1.4) { const k = kinds[q.kind], thick = Math.max(0, t) ** 2; c = mix(c, mix(mix(k, cream, 0.06 + 0.3 * n(p.x * 9, p.y * 3, p.z * 9, 2)), shade(k, 0.5), 0.08 + 0.6 * thick), cover(e, 2.8) * 0.94); low = Math.min(low, q.to); }
        }
        // 点了蜡的地方釉挂不住，留出一朵朵白花
        if (spots) for (const [y, t] of [[row, 0], [row + 15, 0.5]]) { const x = (mod((p.lon * spots) / 360 + t, 1) - 0.5) * (360 / spots) * cos(y), d = Math.hypot(x, p.lat - y), o = Math.atan2(p.lat - y, x); if (d < 1.4) c = a; else if (d < 3.5 + 0.9 * Math.cos(o * 5)) c = mix(cream, WHITE, 0.4); }
        return c;
      };
    };
    const trim = (ratio) => (pal) => { const [a, b, cream] = roles(pal, 1, 0, 2), clay = mix(cream, [214, 178, 140], 0.65); return (p) => { const k = n(p.x * 5, p.y * 3, p.z * 5, 2); return ratio === 0.88 && p.lat < 0 ? mix(clay, shade(clay, 0.8), k) : mix(k > 0.12 ? b : k > -0.14 ? cream : a, shade(a, 0.7), ratio === 0.88 && p.lat < 65 ? 0.5 : 0.08); }; };
    return body && all([{ ...easel(body, glaze, { along: true, dim: 0.88 }), ratio: 0.82 }, ...[...L].sort((a, b) => a[0] - b[0]).map(([ratio, s]) => ({ ...easel(plain(s, lat), trim(ratio), { along: true, dim: 0.8 }), ratio }))]);
  } },

  { id: 'fobatik', name: '蝴蝶妈妈', lat: 60, hues: [
    { line: [70, 92, 144], tones: [[24, 44, 98], [240, 243, 246], [98, 134, 190]] },
    { line: [70, 84, 120], tones: [[22, 34, 72], [244, 240, 226], [206, 92, 48]] },
    { line: [84, 100, 130], tones: [[34, 60, 104], [246, 242, 226], [226, 178, 66]] },
  ], make(r, lat) {
    // 苗家的蜡染：蝴蝶妈妈生下十二个蛋，其中一个孵出了人的祖先。翅膀上画涡，外面再绕一圈涡；背面是铜鼓的太阳。蜡裂开的地方渗进蓝色
    const sheet = globe(lat), n = noise(r), y0 = r.num(-5.5, -0.5), x0 = r.pick([121.5, 126]) - FRONT, rays = r.pick([10, 12, 14]), whirls = r.pick([12, 14, 16]), coil = r.num(4.4, 5), born = r.int(0, 11), eyes = [local(y0, FRONT + x0), local(-y0, FRONT + x0 + 180)], big = r.num(0.95, 1.05), fold = r.num(-2, 3), hoop = r.pick([1, -1]);
    const dot = (x, y, z, tone) => ({ tone, p: range(8, (i) => [x + z * cos(i * 45), y + z * Math.sin(i * 45 * RAD)]) }), edge = (p, tone, wide) => ({ p: [...p, p[0], p[1]], tone, wide });
    // 只画右半边。0 白 1 蓝 2 点缀
    const top = [[2, 5], [7, 18], [18, 29], [31, 33], [41, 27], [42, 14], [34, 4], [17, 0], [3, 1]], low = [[2, -1], [14, -3], [28, -5 - fold], [35, -14], [32, -25], [23, -32], [13, -28], [6, -15]];
    const moth = crisp([
      { p: [[1, 15], [3.6, 22], [8, 28.6], [13, 34.6], [18, 38.6], [23, 38], [23, 34], [19.6, 33.6]], wide: 1.9, tone: 0 }, { p: low, tone: 0 }, { p: top, tone: 0 }, edge([[7, 7], [12, 18], [20, 25.6], [30, 28.6], [36.6, 24], [37, 15], [31, 8], [18, 4]], 1, 1.7), edge([[8, -6], [15, -7.4], [26, -9], [30.4, -15], [28, -23], [22.4, -27.4], [15.6, -24], [10, -14.6]], 1, 1.7),
      { p: [[2, 5.4], [10, 1.6], [22, -1.6]], wide: 1.6, tone: 1 }, { p: [[0, 10], [4.4, 7], [4.6, -6], [2.8, -20], [0, -25]], tone: 1 }, { p: [[0, 9], [2.9, 6], [3, -6], [1.6, -18], [0, -22]], tone: 0 }, ...range(5, (i) => ({ p: [[0, 5 - i * 5], [3, 5 - i * 5]], wide: 1.5, tone: i % 2 ? 2 : 1 })), dot(0, 13, 4.2, 0), dot(1.9, 13.6, 1, 1),
      ...range(4, (i) => dot(33 - i * 5.4, -34.6 + i * 1.6 + (i > 2 ? 3 : 0), 1.4, 0)),
    ]);
    const swirl = (u, v, z, dir) => { const q = Math.hypot(u, v); return q > z ? -1 : q < 1.9 ? 2 : mod(q / coil + (dir * Math.atan2(v, u)) / (2 * Math.PI) + 0.2, 1) < 0.5 ? 1 : 0; };
    const draw = (pal) => {
      const [blue, white, spot] = roles(pal, 0, 2, 1), tones = [white, blue, spot];
      return (p) => {
        const back = Math.hypot(...eyes[0](p)) > 90, [x, y] = eyes[+back](p), d = Math.hypot(x, y), o = mod(Math.atan2(y, x) / RAD, 360), s = Math.sin(d * RAD), wave = (m, k = 0) => (mod((o * m) / 360 + k, 1) - 0.5) * (360 / m) * s; let c = blue;
        if (d > 60) {
          // 一圈涡，一个左旋一个右旋，两两勾着；接到背面是一排尖角
          const k = Math.floor(mod((o * whirls) / 360, whirls)), w = swirl(wave(whirls), d - 72, 10, k % 2 ? hoop : -hoop), e = 90 - d;
          c = d < 61.6 ? white : e < 5 ? (Math.abs(wave(36)) < (e / 5) * 5 ? blue : white) : w >= 0 ? tones[w] : Math.hypot(wave(whirls, 0.5), d - 64.8) < 1.7 || Math.hypot(wave(whirls, 0.5), d - 80) < 1.7 ? spot : blue;
        } else if (back) {
          // 铜鼓：太阳的尖芒，一道一道晕圈
          const t = (d - 8) / 15, g = Math.abs(wave(rays)), h = 180 / rays;
          c = d < 3 ? spot : d < 6.4 ? white : d < 8 ? blue : t < 1 ? (g < (1 - t) * h * Math.sin(8 * RAD) + 0.4 ? white : Math.hypot(wave(rays, 0.5), d - 19) < 1.5 ? spot : blue) : d < 25 ? white : d < 27 ? blue : d < 34 ? (Math.abs(wave(24)) < ((d - 27) / 7) * 3.6 ? white : blue) : d < 36 ? white : d < 38 ? blue : d < 46 ? (Math.hypot(wave(20), d - 42) < 3 ? (Math.hypot(wave(20), d - 42) < 1.2 ? spot : white) : blue) : d < 48 ? white : d < 50 ? blue : mod(d, 4) < 1.8 ? white : blue;
        } else {
          const u = Math.abs(x) / big, v = y / big; c = moth(u, v, 1, tones);
          if (c === white) { const a = swirl(u - 24, v - 16.6, 8.6, 1), q = swirl(u - 20, v + 16, 6.8, -1); if (a > 0) c = tones[a]; else if (q > 0) c = tones[q]; }
          const k = mod(Math.round(o / 30), 12), egg = Math.hypot(off(o, k * 30) * s, (d - 52) * 0.86);
          if (c === blue && egg < 5.6) c = egg < 1.5 ? blue : egg < 3.4 ? (k === born ? spot : white) : egg < 4.3 ? blue : white;
        }
        // 冰纹：蜡裂开，蓝色渗进白里一点点
        const crack = Math.abs(n(p.x * 5, p.y * 5, p.z * 5, 2)); return crack < 0.02 && c !== blue ? mix(c, blue, 0.4) : c === blue ? mix(blue, white, 0.05 + 0.06 * n(p.x * 9, p.y * 9, p.z * 9, 2)) : c;
      };
    };
    return sheet && [easel(sheet, draw, { along: true, dim: 0.85 })];
  } },

  { id: 'foribbon', name: '飞天飘带', lat: 60, bare: true, hues: [
    { line: [150, 110, 84], tones: [[62, 142, 122], [236, 222, 196], [176, 74, 52]] },
    { line: [130, 104, 92], tones: [[46, 86, 150], [240, 226, 198], [206, 132, 60]] },
    { line: [120, 96, 84], tones: [[96, 160, 150], [226, 190, 150], [86, 58, 52]] },
  ], make(r, lat) {
    // 人已经飞过去了，只看见飘带：石绿、石青、土红，一条追着一条绕着恒星转
    const K = 7, top = Math.min(lat, 78) - 4, n = noise(r), way = r.pick([1, -1]);
    const layers = range(K, (j) => {
      const s = new Sheet(), ratio = 1 - 0.085 * j, paths = range(j < 3 ? 2 : 1, (i) => ({ from: FRONT + 90 + (i * 180) + j * 73 + r.num(-15, 15), long: r.num(140, 158) + (j > 2 ? r.num(70, 120) : 0), amp: r.num(16, 25), ph: r.num(0, 360), slope: r.num(-16, 16), waves: r.num(1.2, 1.7), kind: mod(i + j, 3), wide: r.num(5.2, 6.8) }));
      const run = [];
      for (const q of paths) {
        // 先走一条细密的线，再照一样的间隔取点，弯得急的地方才不会挤成一团
        const fine = range(400, (i) => { const u = i / 399; return at(Math.max(-top + 8, Math.min(top - 8, q.slope * (u - 0.5) * 2 + q.amp * Math.sin((u * q.waves * 360 + q.ph) * RAD) * (0.6 + 0.4 * u))), q.from + way * q.long * u); }), mid = [fine[0]];
        for (const v of fine) if (Math.hypot(...v.map((x, k) => x - mid.at(-1)[k])) > 0.175) mid.push(v);
        const N = mid.length - 1, w = (u) => Math.max(2.4, q.wide * (0.68 + 0.32 * Math.sin(u * 9 + q.ph)) * Math.min(1, 0.55 + u * 3));
        const side = (i, v) => { const a = mid[Math.max(0, i - 1)], b = mid[Math.min(N, i + 1)], c = mid[i], d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], m = [c[1] * d[2] - c[2] * d[1], c[2] * d[0] - c[0] * d[2], c[0] * d[1] - c[1] * d[0]], l = Math.hypot(...m), z = w(i / N) * v * RAD; return c.map((x, k) => x * Math.cos(z) + (m[k] / l) * Math.sin(z)); };
        s.face([mid[0], side(1, 1), side(1, -1)], { color: q.kind, line: 'line' });
        range(N - 1, (i) => s.face([side(i + 1, -1), side(i + 1, 1), side(i + 2, 1), side(i + 2, -1)], { color: q.kind, line: 'line' }));
        run.push({ q, mid, N, w });
      }
      const sheet = plain(s, lat), tint = (pal, k) => { const [a, , b] = roles(pal, 0, 2, 1); return [a, b, truly(pal, a) ? [44, 84, 140] : mix(a, b, 0.5)][k]; };
      const draw = (pal) => { const pale = roles(pal, 0, 2, 1)[1]; return (p) => {
        let best = null, far = 9; for (const e of run) e.mid.forEach((m, i) => { const d = Math.hypot(m[0] - p.x, m[1] - p.y, m[2] - p.z); if (d < far) { far = d; best = { e, i }; } });
        const { e, i } = best, a = e.mid[Math.max(0, i - 1)], b = e.mid[Math.min(e.N, i + 1)], c = e.mid[i], d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], m = [c[1] * d[2] - c[2] * d[1], c[2] * d[0] - c[0] * d[2], c[0] * d[1] - c[1] * d[0]], l = Math.hypot(...m) || 1, x = (Math.asin(Math.max(-1, Math.min(1, (p.x * m[0] + p.y * m[1] + p.z * m[2]) / l))) / RAD) / e.w(i / e.N), k = tint(pal, e.q.kind);
        // 一边深一边浅，晕染三层；边上一道白线
        return (1 - Math.abs(x)) * e.w(i / e.N) < 1.5 ? pale : mix(mix(k, pale, 0.55), shade(k, 0.78), Math.floor((x + 1) * 2.2) / 3.4 + 0.08 * n(p.x * 9, p.y * 9, p.z * 9));
      }; };
      return { ...easel(sheet, draw, { along: true, dim: 0.8 }), ratio, rot: chain(bow(r.num(-8, 4)), spin([cos(j * 70), 0, Math.sin(j * 70 * RAD)], j ? r.num(6, 20) : 4)) };
    });
    return all(layers);
  } },
];
