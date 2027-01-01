// 乐器、手稿和舞台。让会动的东西各占一层，不用等两层对齐才看得懂。
import { at, chain, lift, spin } from '../vec.js';
import { byLight, baseOf, light, chosen } from '../colors.js';
import { plain, range } from '../kit.js';
import { glow, mix, noise, ramp, shade, sketch } from '../paint.js';
import { Sheet } from '../sheet.js';
import { easel, globe } from './canvas.js';
import { FRONT } from './bands.js';

const { sin, cos, atan2, hypot, min, max, abs, round, floor, PI } = Math;
const white = [255, 255, 255], pair = [-1, 1], hues = (line, ...tones) => ({ line, tones });
const mod = (x, n) => x - n * floor(x / n), off = (x, n = 360) => x - n * round(x / n);
const eye = at(0, FRONT), facing = lift(eye), lean = (deg, tilt = 0) => chain(spin(eye, deg), spin(at(0, FRONT + 90), tilt));
const rig = { bare: true, tight: 1.07 };
const done = (...layers) => layers.every((l) => l?.sheet) ? layers : null;
const art = (sheet, draw, ratio = 1, rot) => easel(sheet, draw, { along: true, dim: 0.88, ratio, ...(rot && { rot }) });
const face = (s, pts, color = 0, line = 'line') => s.face(pts.map(([x, y]) => at(y, x)), { color, line, euler: true });
const box = (s, a, b, y, z, c, l) => face(s, [[a, y], [b, y], [b, z], [a, z]], c, l);
const wire = (s, pts, color = 'line') => {
  const ids = pts.map(([x, y]) => s.node(at(y, x)));
  ids.slice(1).forEach((b, i) => s.line(ids[i], b, { color, euler: true }));
};
function ring(s, n, ys, fill, start = FRONT) {
  const x = (i) => start + 360 * i / n;
  for (let i = 0; i < n; i++) ys.slice(1).forEach((y, j) => {
    const c = typeof fill === 'function' ? fill(i, j) : fill[j];
    if (c != null) box(s, x(i), x(i + 1), ys[j], y, c);
  });
  return s;
}
// 只把网站配色里挤得太近的明暗拉开。自己挑的颜色照用。
function inks(p) {
  const [d, m, l] = byLight(p), [a, b, c] = byLight(baseOf(p)).map(light);
  const up = (v, k, t) => mix(v, white, (t - k) / (255 - k || 1));
  return p.real ? [d, m, l] : [chosen(p, d) ? d : shade(d, min(1, 48 / a)),
    chosen(p, m) ? m : b > 161 ? shade(m, 161 / b) : up(m, b, 111),
    chosen(p, l) ? l : up(l, c, 211)];
}
const metal = (p) => {
  const [a, b, c] = inks(p), dye = [a, b, c, mix(a, b, 0.5), mix(b, c, 0.5), mix(c, a, 0.45)];
  return (i) => [...(i === 'line' ? p.line : dye[i]).map(Math.round), 255];
};
const part = (s, lat, ratio, rot, colors = metal) => ({ sheet: plain(s, lat), ratio, rot, colors });

// 一双音孔左右对称。琴弦每根只占一列，选在格子正中，才不会断成虚线。
const violin = {
  id: 'sgviolin', name: '小提琴', lat: 60,
  hues: [hues([61, 30, 23], [32, 17, 17], [186, 81, 27], [255, 213, 134]),
    hues([68, 39, 30], [25, 19, 17], [159, 58, 23], [253, 165, 61])],
  make(r, lat) {
    const grain = noise(r), waist = r.num(35, 40), k = r.num(0.92, 1.1), tilt = r.num(-0.05, 0.17), bow = r.pick([0, 0, -1, 1]);
    const hole = sketch([
      { p: [[-5, 21], [0, 22], [2, 16], [0, 5], [0, -9], [1, -17], [5, -21], [9, -18]], wide: 4.6, tone: 0 },
      { p: [[1, 15], [3.7, 9], [2.6, 0], [0.5, -15], [-2.7, -9], [-2.6, -3]], tone: 0 },
      { p: [[-5, 20], [-5, 19]], wide: 8, tone: 0 }, { p: [[9, -17], [9, -16]], wide: 9.3, tone: 0 },
    ]);
    return done(art(globe(lat), (p) => {
      const [ink, wood, gold] = inks(p), string = mix(gold, white, 0.6), dark = mix(ink, wood, 0.37);
      return (q) => {
        const pos = off(q.lon - 124.5, 120), x = abs(pos), y = q.lat - 6, u = x - waist - 0.042 * min(26, abs(y)) ** 2;
        const ray = grain(q.x * 11, q.y * 2, q.z * 11, 2), v = 0.48 + 0.24 * cos((x - 21) * 0.13) + 0.09 * sin((x + ray) * 2.1) + 0.28 * ray;
        let c = ramp([dark, wood, mix(wood, gold, 0.68)], v);
        if (u > -1 || abs(y) > 43) c = u > 3 ? shade(dark, 0.66 + 0.19 * sin(y * 0.93)) : abs(y) > 43 ? wood : ink;
        if (abs(u + 3) < 0.85 || abs(u - 1.2) < 1.2) c = gold;
        const a = x - 25 + y * (0.17 + tilt), b = y / k;
        c = hole(a, b, c, [ink]);
        if (abs(a) + abs(b + a * 0.21) * 3.4 < 7) c = ink;
        if (y > 12 && x < 11 + 0.03 * y || y < -21 && x < max(6, 13 + 0.23 * (y + 21))) c = ink;
        if (abs(y) < 3 && x < 15 || abs(y + 4.5) < 2 && abs(x - 11) < 3) c = gold;
        if (x < 9 && y > -26 && y < 47) {
          const d = min(abs(x - 2.25), abs(x - 6.75));
          if (d < (q.of === 240 ? 0.74 : 1.1)) c = string;
        }
        if (bow && x < 52) {
          const across = y - 8 + pos * bow * 0.34;
          if (abs(across) < 1.4) c = string;
          if (abs(across - 4.5 + 0.0007 * x * x) < 1.1 || x > 46 && abs(across - 2) < 4) c = ink;
        }
        return c;
      };
    }));
  },
};

// 一张谱上藏两颗心。只借手抄谱的排法，菱形是装饰，不誊写曲调。
const heart = {
  id: 'sgheart', name: '心形谱', lat: 60,
  hues: [hues([151, 84, 54], [53, 36, 31], [185, 36, 46], [246, 224, 178])],
  make(r, lat) {
    const grain = noise(r), beat = r.pick([9, 10, 12]), fall = r.num(0.1, 0.24), count = r.pick([2, 3]);
    // 两颗大心之间，给曲名开头的 B 留一栏。
    const initial = sketch([{ p: [[-9, -20], [-9, 20], [5, 20], [11, 11], [2, 1], [-9, 0], [5, 0], [14, -10], [6, -20], [-9, -20]], wide: 5.2, tone: 0 }]);
    const width = count === 2 ? 1.19 : 0.96, span = 360 / count, binding = r.odds(0.55), size = r.num(3.65, 5.15);
    return done(art(globe(lat), (p) => {
      const [ink, red, page] = inks(p), blue = p.real ? [34, 63, 106] : mix(ink, red, 0.23), gold = p.real ? [209, 148, 52] : mix(red, page, 0.62);
      return (q) => {
        const x = off(q.lon - FRONT, span) / width, y = q.lat - 1, a = abs(x), w = grain(q.x * 15, q.y * 15, q.z * 15);
        const h = (x, y) => y > min(11, 32 - x) ? hypot(x - 20, y - 12) - 22.8 : (x - y - 40.25) * 0.707;
        const d = h(a, y), small = h(a * size, (y + 1) * size) / size;
        const paper = shade(page, 0.98 + 0.045 * w);
        if (count === 2 && a > 50 && abs(y) < 38) {
          const u = off(q.lon - FRONT - 90, 180);
          if (abs(u) < 23) {
            const r = max(abs(u) / 21, abs(y) / 32);
            if (r < 1.08) return r > 0.94 ? gold : initial(u, y, red, [page]);
          }
        }
        if (d > 3) {
          if (abs(d - 6) < 0.95) return binding ? gold : ink;
          const u = off(x, 24), v = off(y + (round(x / 24) % 2) * 13 + 6, 26);
          if (d > 10 && abs(u) + abs(v) < 5) return abs(u * v) < 2.2 ? gold : red;
          return binding ? shade(blue, 0.93 + 0.1 * w) : mix(paper, gold, 0.22);
        }
        if (d > 0.9) return gold;
        if (d > -2.9 || small < -0.5) return red;
        if (small < 1.4) return gold;
        const v = y + 2 + fall * a + 1.3 * sin(a * 0.14), row = round(v / 16), u = x + row * 3, t = round(u / beat);
        const dx = off(u, beat), dy = off(v, 16), z = dy - 1.5 * (mod(t * 3 + row, 5) - 2);
        if (abs(dx) + abs(z) < 3.5 || abs(dx - 1.5) < 0.86 && z > 0 && z < 7) return mod(t + row, 4) ? ink : red;
        if (abs(dy) < 5.5 && abs(off(dy, 3)) < 0.77) return mix(red, page, 0.49);
        return paper;
      };
    }));
  },
};

// 楚鼓。两只长腿凤背对背，小虎蹬在凤背上，鼓面转动时架子不跟着跑。
const chu = {
  id: 'sgchu', name: '虎座凤鼓', lat: 60, ...rig,
  hues: [hues([40, 20, 19], [30, 19, 20], [191, 47, 30], [241, 187, 83]),
    hues([47, 24, 21], [19, 17, 20], [163, 41, 28], [247, 206, 132])],
  make(r, lat) {
    const rack = new Sheet(), height = r.pick([0, 4, 8]), teeth = r.pick([10, 12, 16]);
    for (const f of [FRONT, FRONT + 180]) for (const v of pair) {
      const put = (...pts) => face(rack, pts.map(([x, y]) => [f + x * v, y]));
      const h = height;
      put([33, 0], [43, -4], [53, 10], [49, 27], [40, 24]); // 颈
      put([40, 24], [49, 27], [51, 39 + h], [42, 43 + h], [30, 31]);
      put([49, 27], [78, 46 + h], [51, 39 + h]);
      put([42, 43 + h], [24, 46 + h], [9, 38 + h], [30, 31]);
      put([33, 0], [43, -4], [48, -15], [36, -21], [23, -17], [18, -12]);
      put([36, -21], [48, -15], [48, -31], [37, -31]);
      put([23, -17], [15, -23], [7, -14], [13, -5], [19, -4], [18, -12]);
      put([0, -35], [20, -29], [37, -31], [35, -45], [0, -45]);
      put([37, -31], [48, -31], [56, -21], [63, -24], [75, -26], [70, -37], [55, -45], [35, -45]);
    }
    const draw = (p) => {
      const [black, red, gold] = inks(p), ivory = p.real ? [255, 232, 184] : mix(gold, white, 0.56);
      return (q) => {
        const x = abs(off(q.lon - FRONT, 180)), y = q.lat, v = y - height;
        if (y < -26 && (x < 37 || y < -31 || x > 49)) {
          if (hypot(x - 61, y + 29) < 3.2) return gold;
          if (x > 50 && y < -35 && y > -38) return red;
          if (x < 51 && y > -39 && abs(off(x + y * 0.65, 8)) < 1.65) return red;
          if (abs(y + 42) < 1.2) return gold;
          return black;
        }
        if (y < -3) {
          if (x < 21) return hypot(x - 15, y + 9) < 2.3 ? ivory : y < -14 && abs(off(x - y, 6)) < 1.4 ? black : red;
          if (y < -19) return abs(x - 42) < 2 ? gold : black;
          const u = hypot((x - 36) * 0.72, y + 10);
          return abs(u - 5) < 1.4 ? gold : u < 8 ? red : black;
        }
        if (y < 25) return abs(x - 40 - y * 0.21) < 2 ? red : black;
        const d = hypot(0.82 * (x - 40), v - 35);
        if (x > 48) return abs(v - 31 - (x - 48) * 0.49) < 1.1 ? black : gold;
        if (d < 4) return d < 1.9 ? black : ivory;
        if (x < 31) return abs(v - 37) < 1.8 ? gold : black;
        return d < 7 ? red : black;
      };
    };
    const drum = (p) => {
      const [black, red, gold] = inks(p), skin = mix(gold, white, 0.38);
      return (q) => {
        const a = 90 - abs(q.lat), t = abs(off(q.lon * teeth, 360)) / 180;
        if (a < 9 || a > 68) return red;
        if (a < 25) return a < 14 ? gold : black;
        if (a < 45) return a < 26 + t * 17 ? red : skin;
        if (abs(a - 54) < 3 && t < 0.34) return gold;
        return a < 50 || a > 61 ? red : black;
      };
    };
    const roll = r.num(-3, 3);
    r.next(); // 空掷一次，后面的随机不变
    return done(art(plain(rack, lat), draw, 1, lean(roll)), art(globe(lat), drum, 0.49, facing));
  },
};

// 倒数只到二。数字随片带走，外圈的片门慢半拍，齿孔之间能看到背面。
const digits = [
  [[-6, 5], [-3, 9], [3, 9], [6, 5], [4, 1], [-5, -7], [-6, -9], [6, -9]],
  [[-6, 9], [1, 9], [5, 7], [5, 3], [2, 1], [-2, 0], [3, -1], [6, -5], [3, -9], [-3, -9], [-6, -7]],
  [[4, -9], [4, 7], [3, 10], [-1, 5], [-7, -3], [0, -3], [7, -3]],
  [[6, 9], [-4, 9], [-5, 1], [2, 1], [6, -3], [4, -8], [0, -10], [-6, -8]],
  [[5, 8], [0, 10], [-5, 6], [-6, -4], [-3, -9], [3, -9], [6, -4], [3, 1], [-2, 1], [-6, -3]],
  [[-6, 9], [5, 9], [5, 6], [0, -2], [-2, -10]],
  [[0, 0], [5, 4], [4, 8], [0, 10], [-5, 7], [-5, 3], [0, 0], [6, -4], [5, -8], [0, -10], [-6, -7], [-5, -3], [0, 0]],
].map((p) => sketch([{ p, wide: 3.4, tone: 0 }]));
const leader = {
  id: 'sgcount', name: '开映倒数', lat: 30, ...rig,
  hues: [hues([25, 28, 31], [18, 19, 22], [143, 140, 125], [253, 244, 214]),
    hues([29, 33, 39], [19, 24, 27], [108, 135, 143], [230, 241, 238])],
  make(r, lat) {
    const strip = ring(new Sheet(), 21, [-20, -11, 11, 20], [1, 1, 1], FRONT - 180 / 7), frame = new Sheet();
    const rot = lean(r.pick(pair) * r.num(7, 24), r.num(-2, 2)), first = r.int(0, 6), sweep = r.num(0, 1);
    const draw = (p) => {
      const [d, m, l] = inks(p);
      return ({ lon, lat: y }) => {
        const t = (lon - FRONT) * 7 / 360, i = mod(round(t) + first, 7), x = (t - round(t)) * 360 / 7;
        if (abs(x) > 24 || abs(y) > 18.8) return d;
        const g = hypot(x, y);
        if (min(abs(g - 17), abs(g - 13.8)) < 0.92) return l;
        const paper = mod(atan2(x, y) / (2 * PI), 1) < mod(sweep + i / 7, 1) ? m : mix(l, m, 0.31);
        return digits[6 - i](x, y, abs(x) < 0.8 || abs(y) < 0.8 ? mix(m, d, 0.2) : paper, [d]);
      };
    };
    for (const v of pair) ring(frame, 56, [v * 15, v * 20.5, v * 25.5, v * 30], (i, j) => j === 1 && i % 2 ? null : 0, FRONT - 180 / 7);
    return done(art(plain(strip, lat), draw, 0.91, rot), part(frame, lat, 1, rot));
  },
};

// 把默片里的斜线分声部。两排梳齿擦肩时交错成一串长短拍。
const diagonal = {
  id: 'sgdiagonal', name: '斜线交响', lat: 60, ...rig,
  hues: [hues([206, 207, 200], [18, 19, 23], [138, 142, 147], [247, 246, 235])],
  make(r, lat) {
    const way = r.pick(pair), angle = r.num(32, 52), arms = pair.map((v, j) => {
      const s = new Sheet(), n = r.pick([5, 6, 7]), step = 11, start = FRONT - n * step;
      for (let k = 0; k < 2; k++) {
        const dir = k === j ? 1 : -1, x0 = start + k * 180 + j * 13;
        for (let i = 0; i < n; i++) {
          const x = x0 + i * step, tall = dir * (10 + 27 * (i / (n - 1)) ** 1.6);
          box(s, x, x + 5.5, 0, tall, 2, 2);
          wire(s, [[x + 5.5, 0], [x + step, 0]], 2);
        }
        const u = x0 + n * step;
        // 两组之间的停顿留给一根孤零零的短划。
        box(s, u + 65, u + 83, -18 * dir, -12 * dir, 1, 1);
        for (let i = 0; i < 3; i++) box(s, u + 18 * i, u + 18 * (i + 1), 0, 5 * dir, 2, 2);
        const curl = (i, h) => [u - 22 + h * cos(i * PI / 6), -dir * (8 + h * sin(i * PI / 6))];
        wire(s, range(7, (i) => curl(i, 10)), 2);
        for (let i = 0; i < 6; i++) face(s, [curl(i, 17), curl(i, 24), curl(i + 1, 24), curl(i + 1, 17)], j ? 1 : 2, j ? 1 : 2);
        for (let i = 0; i < 4; i++) wire(s, [[u, dir * (11 + 6 * i)], [u + 23, dir * (11 + 6 * i)], [u + 34 + i * 5, dir * (11 + 6 * i)]], i % 2 ? 1 : 2);
      }
      return part(s, lat, j ? 0.93 : 1, lean(v * way * angle));
    });
    const black = globe(lat);
    return done(...arms, { sheet: black, ratio: 0.84, colors: (p) => () => [...inks(p)[0].map(Math.round), 255] });
  },
};

// 尖角不能磨圆。先把每一笔的范围记好，离它远的格子不用逐条边去算。
function stencil(shapes) {
  const plates = shapes.reverse().map(([tone, ...p]) => {
    const x = p.map(([u]) => u), y = p.map(([, v]) => v);
    return { p, tone, x0: min(...x), x1: max(...x), y0: min(...y), y1: max(...y) };
  });
  return (x, y, base, colors) => {
    for (const a of plates) {
      if (x < a.x0 || x > a.x1 || y < a.y0 || y > a.y1) continue;
      let inky = false;
      for (let i = 0, j = a.p.length - 1; i < a.p.length; j = i++) {
        const [u, v] = a.p[i], [w, z] = a.p[j];
        if ((v > y) !== (z > y) && x < u + (y - v) * (w - u) / (z - v)) inky = !inky;
      }
      if (inky) return colors[a.tone];
    }
    return base;
  };
}

// 街道折三次才走到远处。窗缝、路灯和地上的影子一同歪过去。
function alley(r) {
  const s = [], put = (tone, ...p) => s.push([tone, ...p]);
  const h = r.int(25, 36), slant = r.int(6, 16);
  const bell = r.num(0.85, 1.16);
  put(0, [bell * 2, 19], [bell * 4, 43], [bell * 10, 56], [bell * 14, 38], [bell * 16, 16]);
  put(3, [bell * 6, 38], [bell * 10, 40], [bell * 11, 33], [bell * 6, 31]);
  put(1, [-40, 9], [-9, 36], [-2, 18], [9, 29], [21, 14], [39, 33], [55, -20], [-50, -20]);
  put(0, [-32, 11], [-6, 24], [-4, 8], [4, 15], [12, 1], [31, 11], [49, -9], [-43, -11]);
  put(3, [-13, 16], [-8, 17], [-10, 10], [-13, 10]);
  put(3, [2, 9], [5, 11], [7, 6], [4, 5]);
  put(1, [-36, -65], [-18, -23], [12, -16], [-6, -6], [8, 0], [2, -5], [26, -16], [16, -33], [52, -65]);
  put(2, [-26, -63], [-9, -27], [15, -18], [1, -9], [27, -20], [7, -30], [36, -63]);
  for (const v of pair) {
    const house = (tone, ...p) => put(tone, ...p.map(([x, y]) => [x * v, y]));
    const a = v < 0 ? h : h - r.int(5, 19), b = v < 0 ? slant : 22 - slant;
    house(0, [14, a], [42, a + 16], [63, a - 5], [63, -65], [51, -65], [25, -17]);
    house(1, [15, a], [43, a + 8], [50, -38], [25, -17]);
    house(0, [11, a - 2], [42, a + 18], [54, a + 6], [40, a + 10]);
    house(0, [23, a - 4], [38, a], [36, a - 21], [28, a - 17]);
    house(3, [25, a - 5], [35, a - 2], [34, a - 17], [29, a - 15]);
    house(0, [30, a - 2], [32, a - 2], [33, a - 18], [31, a - 18]);
    house(0, [26, a - 8], [36, a - 11], [36, a - 13], [26, a - 10]);
    house(0, [30, -22], [26, 2], [40, b - 6], [45, -33]);
    house(2, [32, -16], [30, 0], [37, b - 9], [39, -23]);
    house(1, [51, a + 2], [61, a + 5], [61, -43], [55, -37]);
    house(3, [53, a - 5], [58, a - 2], [57, a - 12], [55, a - 14]);
    house(0, [54, -28], [57, -10], [61, -5], [61, -36]);
    house(0, [38, -30], [60, -40], [3, -42], [29, -36], [14, -31]);
  }
  // 路灯只画黑边和偏到一头的光，地上的一笔又把视线带回灯下。
  put(2, [-8, 20], [-36, -21], [5, -23], [-2, 18]);
  put(0, [-19, -21], [-24, -32], [17, -52], [1, -36], [23, -36], [-14, -28]);
  put(0, [-20, -28], [-13, 14], [-7, 16], [-15, -30]);
  put(0, [-12, 11], [-18, 26], [2, 31], [-5, 12]);
  put(0, [-21, 26], [-9, 37], [5, 30]);
  put(3, [-11, 16], [-15, 25], [-3, 28], [-7, 16]);
  return stencil(s);
}
const street = {
  id: 'sgcrooked', name: '斜街夜灯', lat: 60,
  hues: [hues([33, 27, 38], [21, 20, 34], [112, 86, 78], [249, 197, 120]),
    hues([23, 28, 40], [15, 22, 36], [63, 92, 130], [193, 219, 221])],
  make(r, lat) {
    const streets = range(3, () => alley(r)), grain = noise(r), v = r.pick(pair), rise = r.num(0.34, 0.75);
    return done(art(globe(lat), (p) => {
      const [d, m, l] = inks(p), colors = [d, m, l, glow(mix(l, white, 0.43))];
      return (q) => {
        const a = q.lon - FRONT, i = mod(round(a / 120), 3), x = off(a, 120) * (i % 2 ? -v : v), y = q.lat - 5;
        const sky = mix(l, m, 0.08 + abs(y) / 155 + 0.15 * grain(q.x * 7, q.y * 16, q.z * 7));
        const bg = y < 0 ? d : abs(off(x - y * rise, 47)) < 5 ? mix(m, d, 0.21) : sky;
        return streets[i](x, y, bg, colors);
      };
    }));
  },
};

export default [violin, heart, chu, leader, diagonal, street];
