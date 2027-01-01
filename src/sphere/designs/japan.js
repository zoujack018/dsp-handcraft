// 把画面最有意思的一刀留在正面，背过去还能接着看。
import { at, chain, RAD, spin } from '../vec.js';
import { baseOf, byLight, chosen, light } from '../colors.js';
import { plain, range } from '../kit.js';
import { Sheet } from '../sheet.js';
import { cover, local, mix, noise, ramp, shade, sketch } from '../paint.js';
import { easel, globe } from './canvas.js';
import { FRONT } from './bands.js';

const { abs, cos, sin, max, min, hypot, floor, round, PI } = Math;
const mod = (x, w) => x - floor(x / w) * w, wrap = (x, w = 360) => mod(x + w / 2, w) - w / 2;
const hues = (line, ...tones) => [{ line, tones }], white = [255, 255, 255];
const fleck = (i, j) => mod(sin(i * 42.34 + j * 71.25) * 3251.31, 1);
const tilt = a => spin(at(0, FRONT + 90), a);
const face = (s, points, color = 0, line = 'line') => s.face(points.map(([x, y]) => at(y, FRONT + x)), { color, line, euler: true });
const box = (s, a, b, x, y, c, line) => face(s, [[x, a], [y, a], [y, b], [x, b]], c, line);
const valid = (...all) => all.every(l => l.sheet) ? all : null;
const painting = (sheet, draw, opts) => {
  // 求框架的平均色时会反复落回同一格，已经画过就直接取。
  let last, grid;
  return easel(sheet, p => {
    if (last !== p.tones) {
      const f = draw(p), seen = [];
      grid = q => seen[q.i] ??= f(q);
      last = p.tones;
    }
    return grid;
  }, { along: true, dim: 0.95, ...opts });
};
const one = (lat, draw) => valid(painting(canvas(lat), draw));
// 换色或试半径时图纸不变，留着共用。画布只有四种高度。
const paper = new Map();
function canvas(lat) {
  if (!paper.has(lat)) paper.set(lat, globe(lat));
  return paper.get(lat);
}
// 拉开纸和墨的明暗，只管原来的配色，玩家自己填的照用。
function inks(p) {
  const q = byLight(baseOf(p)).map(light);
  return byLight(p).map((c, i) => {
    if (p.real || chosen(p, c)) return c;
    const a = [0, 103, 213][i], b = [63, 161, 255][i];
    return q[i] < a ? mix(c, white, (a - q[i]) / (255 - q[i])) : shade(c, min(1, b / max(1, q[i])));
  });
}

// 峰顶偏在一边，长坡一直拖到下一面。残雪往下走得比山脊陡。
function fuji(r, lat) {
  const n = noise(r), k = r.num(0, 7), peak = r.num(28, 39), center = r.num(6, 21), wind = r.pick([-1, 1]);
  const cuts = range(11, i => [(i - 5) * 2.2, r.num(4, 20), r.num(0.15, 0.55)]);
  return one(lat, pal => {
    const [blue, rust, paper] = inks(pal), pine = pal.real ? [39, 86, 64] : mix(blue, rust, 0.32);
    const cyan = pal.real ? [73, 155, 182] : mix(blue, paper, 0.47);
    return p => {
      const x = wrap(wind * (p.lon - FRONT) - center + 16, 180) - 16, d = max(0, abs(x) - 8);
      const tooth = n(p.x * 16, p.y * 12, p.z * 16, 2), h = peak - p.lat;
      const fall = (x < 0 ? 0.95 : 1.34) * d / (1 + d * 0.007) + tooth * 1.8;
      if (h < fall) {
        const sky = ramp([paper, cyan, blue, shade(blue, 0.68)], (p.lat + 23) / 92);
        const u = p.lon * RAD, row = floor((p.lat + 2.4 * sin(u * 5) + k) / 5);
        const a = mod(p.lat + 2.4 * sin(u * 5) + k, 5), v = wrap(p.lon + row * 9, 18);
        const cloud = n(cos(u) * 4, row * 0.32, sin(u) * 4);
        return mix(sky, paper, cover(a + 0.03 * v * v - 2.15 - cloud * 4) * cover(p.lat - 59, 12) * cover(9 - fall + h, 12));
      }
      let c = ramp([shade(rust, 0.42), rust, mix(rust, paper, 0.16), rust, pine], h / (peak + 30));
      if (h < 23) for (const [x0, depth, lean] of cuts) {
        const dx = x - x0 - Math.sign(x0) * h * lean + tooth * 1.6;
        c = mix(c, paper, cover(abs(dx) - (1 - h / depth) * 1.75) * cover(h - depth));
      }
      const grove = -19 + n(p.x * 4, 5, p.z * 4) * 8 - 5 * sin(x * PI / 90);
      if (p.lat < grove + 5) {
        const tree = abs(wrap(x, 3.2)) * 3, y = p.lat - grove;
        if (y + tree < 4) c = shade(pine, 0.84 + tooth * 0.36 - min(0.48, -y / 96));
      }
      return shade(c, 1 + 0.05 * tooth);
    };
  });
}

// 蹲着的稻荷狐，侧着身，脸朝 -x。0 黑石座，1 红围兜，2 狐狸
const fox = [
  [2, [-16, -3], [-8, -6.5], [0.5, -4], [-0.5, 2.5], [-5.5, 4.5], [-10, 3]], [2, [-10, 3], [-5.5, 4.5], [-8.7, 12]], [2, [-5.5, 4.5], [-0.5, 2.5], [-1.8, 11.5]],
  [1, [-8, -6.5], [-10, -12.5], [-4, -12], [3, -10.5], [0.5, -4]],
  [2, [-10, -12.5], [-9, -26], [-3.5, -26], [-4, -12]], [2, [-4, -12], [-3.5, -26], [9.5, -26], [9.5, -20], [6.5, -14.5], [3, -10.5]],
  [2, [9.5, -20], [9.5, -26], [15.5, -23], [16.5, -12.5], [11, -13]], [2, [11, -13], [16.5, -12.5], [15.5, -5.5], [10.5, -5]], [2, [10.5, -5], [15.5, -5.5], [11.5, 4]],
  [0, [-13, -35], [0, -35], [13, -35], [9.5, -26], [-3.5, -26], [-9, -26]],
];
// 鸟居的柱脚要黑，顶上两头微翘。留出横梁之间那一道天光，套到最里面也认得出来。
// 四面各开一座门，哪面看都能一眼望进去；一层一圈石阶，越往里越高。最外面两座门当中蹲一只狐狸，守着门
const gates = new Map();
function torii(r, lat) {
  const count = r.int(4, 5), lean = r.num(-3, 3), step = r.num(-2.6, 2.6), n = 4;
  for (const guard of [0, 1]) if (!gates.has(guard)) {
    const s = new Sheet();
    for (let i = 0; i < n; i++) {
      const o = i * 360 / n;
      // 小块的边都短，直着连就行，弯的算起来慢
      const flat = (points, color) => s.face(points.map(([x, y]) => at(y, FRONT + o + x)), { color, line: 'line' });
      const slabs = [-18, -6, 6, 18, 25, 32, 45, 58, 65, 72];
      slabs.slice(1).forEach((b, j) => flat([[slabs[j], -42], [b, -42], [b, -35], [slabs[j], -35]], 3));
      if (guard) for (const [c, ...p] of fox) flat(p.map(([x, y]) => [45 + (i % 2 ? -x : x), y]), c);
      const beam = (lo, hi, xs, c, lift = 0) => xs.slice(1).forEach((b, j) => {
        const a = xs[j], v = x => abs(x) > 26 ? lift : 0;
        flat([[a, lo + v(a)], [b, lo + v(b)], [b, hi + v(b)], [a, hi + v(a)]], c);
      });
      const xs = [-25, -18, -3, 3, 18, 25];
      for (const sign of [-1, 1]) {
        const posts = [sign * 18, sign * 25];
        beam(-35, -22, posts, 0);
        beam(-22, -16, posts, 2);
        beam(-16, 10, posts, 1);
        beam(16, 25, posts, 1);
      }
      beam(10, 16, [-32, ...xs, 32], 1);
      beam(16, 25, [-3, 3], 2);
      beam(25, 31, [-40, ...xs, 40], 1, 3);
      beam(31, 36, [-40, ...xs, 40], 0, 3);
    }
    gates.set(guard, plain(s, lat));
  }
  return valid(...range(count, k => {
    return { ratio: 0.71 ** k, sheet: gates.get(k ? 0 : 1), rot: chain(tilt(lean), spin([0, 1, 0], step * k)), colors: p => {
      const [a, b, c] = inks(p), colors = [a, mix(b, c, k * 0.08), c, mix(a, c, 0.3)];
      return i => [...(colors[i] ?? p.line).map(round), 255];
    } };
  }));
}

// 金地剪成两片弯岸，水纹整张铺在底下。坐标从水边往岸上数，花枝就不会被河切掉。
function plum(r, lat) {
  const s = new Sheet(), top = min(60, lat), wave = r.pick([-1, 1]) * r.num(9, 12), phase = r.num(-0.8, 0.8);
  const bend = y => wave * sin(y / 16 + phase), width = y => 15 - y * 0.14 + 3 * cos(y / 13);
  const side = (i, y) => bend(y) + width(y) + i * (180 - 2 * width(y)) / 8;
  for (const o of [0, 180]) for (let y = -top; y < top; y += 15) for (let i = 0; i < 8; i++) {
    const q = (i, y) => [o + side(i, y), y];
    face(s, [q(i, y), q(i + 1, y), q(i + 1, y + 15), q(i, y + 15)]);
  }
  const tree = [], flowers = [], n = noise(r);
  const branch = (wide, ...p) => tree.push({ p, wide, tone: 0 });
  // 白梅横着探进来，红梅向上抽长枝，粗干里渗着斑斑的青苔。
  branch(14, [-75, -50], [-52, -25], [-47, 2], [-65, 29], [-66, 64]);
  branch(7, [-50, -6], [-32, 6], [-15, 5], [-3, 10]);
  branch(4, [-46, 3], [-40, 28], [-28, 40], [-31, 56]);
  branch(2, [-26, 5], [-16, 15], [-18, 26], [-4, 35]);
  branch(2, [-34, 32], [-20, 37], [-9, 50]);
  branch(3, [-47, -16], [-28, -10], [-16, -22], [-3, -19]);
  branch(15, [64, -65], [28, -34], [34, -10], [24, 3], [31, 23]);
  branch(8, [30, -20], [14, -11], [9, 4], [12, 21]);
  branch(5, [28, 17], [45, 28], [44, 48], [57, 63]);
  branch(3, [11, 16], [5, 30], [16, 51]);
  branch(2, [25, 13], [11, 32], [4, 50]);
  branch(2, [15, -9], [6, -3], [10, 7]);
  branch(3, [32, -12], [50, -2], [45, 14]);
  branch(2, [31, -32], [20, -28], [4, -31]);
  for (const { wide, p } of tree) if (wide <= 7) {
    for (let k = 1; k < p.length; k++) {
      const [x, y] = p[k];
      flowers.push([x, y, r.num(4.8, 7.1)], [x + Math.sign(x) * r.num(4, 9), y - r.num(3, 8), r.num(1.6, 3)]);
    }
  }
  const draw = sketch(tree);
  const gold = pal => {
    const [bark, red, foil] = inks(pal), snow = pal.real ? [255, 253, 239] : mix(foil, white, 0.9);
    const moss = pal.real ? [59, 113, 84] : mix(bark, foil, 0.36);
    return p => {
      const y = p.lat, t = wrap(p.lon - FRONT - bend(y), 180), x = t - Math.sign(t) * width(y);
      const z = n(p.x * 17, p.y * 18, p.z * 17), back = shade(foil, 0.95 + 0.075 * fleck(floor(p.lon / 15), floor(y / 15)) + 0.045 * z);
      const dark = mix(bark, moss, cover(0.16 - z, 0.28));
      let c = draw(x, y, back, [dark]);
      for (const [u, v, radius] of flowers) {
        const a = x - u, b = y - v;
        if (abs(a) > radius + 1 || abs(b) > radius + 1) continue;
        const d = hypot(a, b), petal = radius * (0.82 + 0.2 * cos(5 * Math.atan2(b, a)));
        c = mix(c, d < radius * 0.24 ? (x < 0 ? red : foil) : x < 0 ? snow : red, cover(d - petal));
      }
      return c;
    };
  };
  const flow = pal => {
    const [a, , b] = inks(pal), water = pal.real ? [35, 44, 48] : a;
    return p => {
      const y = p.lat + 6 * sin(p.lon * RAD * 6 + phase), x = p.lon + 8 * sin(y / 11);
      const d = hypot(wrap(x - floor(y / 21) * 14, 40) * 0.55, mod(y, 21) - 10.5);
      return mix(water, b, cover(abs(wrap(d, 4.8)) - 0.74) * 0.53);
    };
  };
  return valid(painting(canvas(lat), flow, { ratio: 0.95 }), painting(plain(s, lat), gold));
}

// 一排松树只在墨色最浓处落笔。树脚一概收进雾里，留白正好给下一排。
function pines(r, lat) {
  const n = noise(r), forest = [], wind = r.pick([-1, 1]);
  function pine(at, base, high, lean, wet) {
    const size = (high - base) / 70, bend = r.num(1.4, 4), dir = Math.sign(lean);
    const trunk = t => lean * (t - 0.5) + bend * sin(8 * t) * dir, y = t => base + (high - base) * t;
    const fans = [], lines = [];
    for (let i = 0; i < 11; i++) {
      const t = 0.43 + 0.054 * i + r.num(-0.02, 0.02), sign = i % 2 ? 1 : -1;
      const dx = sign * (1.24 - t) * r.num(14, 26) * size;
      const u = trunk(t) + dx, v = y(t) + r.num(0, 6), w = (1.84 - t) * r.num(4, 8.5) * size;
      lines.push({ wide: max(1.2, 1.8 * size), tone: 0, p: [[trunk(t), y(t)], [u - dx * 0.4, v - 2], [u, v]] });
      fans.push([u, v, w, r.num(-0.25, 0.25)]);
    }
    forest.push({ at, base, high, wet, trunk, size, fans, draw: sketch(lines) });
  }
  for (let i = 0; i < 12; i++) pine(i * 30 + r.num(-9, 9), -30, r.num(9, 47), r.num(-13, 13), r.num(0.09, 0.27));
  for (const o of [0, 180]) {
    pine(o - 48, -32, 36, 17, 0.63);
    pine(o + 28, -29, r.num(28, 43), -15, 0.71);
    pine(o + 51, -28, r.num(39, 58), -18, 0.94);
    pine(o - 22, -34, r.num(47, 60), r.num(-17, 10), 1);
    pine(o - 14, -34, r.num(16, 25), -15, 0.71);
  }
  return one(lat, p => {
    const [ink, grey, paper] = inks(p);
    return q => {
      const grain = n(q.x * 30, q.y * 37, q.z * 30), cloud = n(q.x * 3, q.y * 6, q.z * 3);
      const y = (lat === 45 ? q.lat * 1.27 : q.lat) + 17, x = (q.lon - FRONT) * wind, mist = cover(y + 18 + 15 * cloud, 24);
      let k = 0;
      for (const t of forest) {
        const z = wrap(x - t.at);
        if (abs(z) > 38 || y < t.base || y > t.high + 8) continue;
        const f = (y - t.base) / (t.high - t.base), d = abs(z - t.trunk(f) + grain * 0.65);
        let dark = f < 1 ? cover(d - (2.5 - 1.95 * f) * t.size) : 0;
        if (f > 0.32) {
          if (abs(z) < 24) dark = max(dark, t.draw(z, y, [0, 0, 0], [[1, 1, 1]])[0]);
          for (const [u, v, w, slope] of t.fans) {
            const a = z - u, b = y - v + slope * a;
            if (abs(a) > w + 2 || abs(b) > 7) continue;
            dark = max(dark, cover(hypot(a, b * 2.65) - w + grain * 4, 3) * (1.03 + 0.6 * grain));
          }
        }
        k = max(k, dark * t.wet);
      }
      return shade(ramp([paper, grey, ink], 1.15 * k * (1 - mist) + max(0, cloud * 0.15)), 1 + grain * 0.04);
    };
  });
}

const patch = (tone, ...p) => ({ tone, p });
const stroke = (tone, wide, ...p) => ({ tone, wide, p });
const dot = (tone, x, y, a, b = a) => patch(tone, ...range(8, i => [x + a * cos(i * PI / 4), y + b * sin(i * PI / 4)]));
// 鹰从纸外斜冲进来，喙尖、眼神和下方的水道朝着同一个方向。
function hawk(r, lat) {
  const n = noise(r), turn = r.num(-0.23, 0.25), size = r.num(0.83, 0.96), flip = r.pick([1, -1]), y0 = r.num(-12, -5);
  const bird = [
    patch(0, [6, 7], [-26, 19], [-39, 57], [-31, 61], [-8, 46], [27, 31]),
    patch(1, [-20, 20], [-34, 53], [-14, 37], [13, 22]),
    patch(0, [14, 26], [67, 27], [65, 54], [52, 56]),
    patch(3, [24, 23], [53, 29], [51, 49]),
  ];
  for (let i = 0; i < 6; i++) {
    const x = -32 + i * 7, h = 46 + 9 * sin(i * 0.6);
    bird.push(patch(0, [x, 32], [x - 16, h + 10], [x - 10, h + 7], [x + 6, 30]));
    bird.push(stroke(3, 1.5, [x, 32], [x - 7, h - 4]));
  }
  bird.push(patch(0, [-17, -5], [-15, 15], [8, 32], [34, 32], [36, 17], [17, 2]));
  bird.push(patch(1, [-12, 3], [2, 25], [30, 27], [22, 7]));
  // 近翼六根大翎，下缘散开，肩膀上压两排淡色覆羽。
  for (let i = 0; i < 6; i++) {
    const x = 7 + i * 6.7, h = -49 + i * 4;
    bird.push(patch(0, [x - 6, 10], [x - 5, -16], [x + i * 4, h], [x + 5 + i * 4, h + 7], [x + 5, 11]));
    bird.push(stroke(3, 1.7, [x + 1, 8], [x + 1, -11], [x + 1 + i * 2.5, h + 13]));
    bird.push(patch(2, [x - 3, -12 + i], [x + 3, -17 + i], [x + 5, -10 + i], [x - 3, -7 + i]));
  }
  bird.push(patch(0, [-6, 9], [9, 20], [35, 25], [45, 12], [44, -5], [11, -12]));
  for (let j = 0; j < 3; j++) for (let i = 0; i < 6; i++) {
    const x = 6 + i * 6 - j * 1.8, y = -8 + j * 7 + i * 1.7;
    bird.push(patch(j === 0 ? 3 : 1, [x - 4, y + 6], [x, y], [x + 2.6, y + 7]));
  }
  bird.push(
    patch(0, [-32, -7], [-23, 10], [-1, 17], [1, 4], [-17, -14]),
    patch(2, [-31, -6], [-23, 8], [-4, 13], [-13, 4], [-7, 5], [-17, -4], [-11, -4], [-18, -11]),
    patch(0, [-34, -5], [-23, 3], [-8, 6], [-17, -7], [-30, -12]),
    patch(0, [-30, -5], [-39, -12], [-37, -23], [-33, -16], [-23, -12]),
    patch(4, [-29, -5], [-37, -12], [-36, -18], [-33, -13], [-25, -10]),
    dot(0, -21, -2, 6.2), dot(4, -21, -2, 4.9), dot(0, -21.6, -2.5, 2.8), dot(2, -22.4, -1.4, 1.2),
    stroke(2, 2.1, [-30, -3], [-23, 3], [-13, 7])
  );
  const eagle = sketch(bird.map((b, i) => i < bird.length - 10 ? b : { ...b, p: b.p.map(([x, y]) => [x * 1.11, y * 1.14]) })), views = [local(y0, FRONT + flip * 3, 86), local(-3, FRONT + 180, 86)];
  return one(lat, pal => {
    const [ink, sea, snow] = inks(pal), ochre = pal.real ? [243, 167, 56] : mix(sea, snow, 0.55);
    const tones = [ink, pal.real ? [107, 75, 57] : mix(ink, sea, 0.53), snow, mix(ink, snow, 0.47), ochre];
    const sky = [pal.real ? [246, 125, 84] : sea, snow, mix(sea, snow, 0.46), sea, ink];
    return p => {
      const u = wrap(p.lon - FRONT, 90), y = p.lat + 22, z = n(p.x * 5, p.y * 22, p.z * 5);
      const x = u + 13 * sin(y / 10) + 6 * z, far = y - 31;
      let c = far > 0 ? ramp(sky, far / 72) : mix(snow, sea, cover(abs(x) - 4 + 0.09 * y, 1.7));
      if (far < 0 && far > -2 + z * 5) c = mix(c, ink, 0.65);
      if (abs(x) < 14 && z > 0.45 && y < 17) c = mix(ink, sea, 0.38);
      const a = views[0](p), q = a || views[1](p);
      if (!q) return c;
      const X = q[0] * flip * (a ? 1 : -1), Y = q[1], ang = a ? turn : -turn;
      return eagle((X * cos(ang) + Y * sin(ang)) / size, (Y * cos(ang) - X * sin(ang)) / size, c, tones);
    };
  });
}

// 屋檐横着切成几圈，下面三檐由外往里收，上面两檐借北半球的弧度直接收尖。
// 每座檐完整绕一周，柱子和檐角就算转开，仍是五层。
let tower;
function pagoda(r, lat) {
  if (!tower) {
    const stock = range(10, i => ({ ratio: 0.28 + i * 0.08, sheet: new Sheet() }));
    function ring(k, a, b, c, curl = 0, count = 16) {
      const { sheet, ratio } = stock[k];
      const dot = (i, h) => [i * 360 / count, Math.asin(h / ratio) / RAD + (i % 4 === 0 ? curl : 0)];
      for (let i = 0; i < count; i++) {
        face(sheet, [dot(i, a), dot(i + 1, a), dot(i + 1, b), dot(i, b)], typeof c === 'function' ? c(i) : c);
        if (curl >= 4 && !(i % 4)) {
          const [u, h] = dot(i, a);
          sheet.line(sheet.node(at(h, FRONT + u)), sheet.node(at(h - 5, FRONT + u), 2), { color: 1 });
        }
      }
    }
    const window = i => [1, 2, 4, 5][i % 4];
    ring(8, -0.876, -0.842, 3);
    ring(8, -0.842, -0.775, window);
    ring(7, -0.8, -0.706, window);
    ring(6, -0.71, -0.641, 1);
    ring(7, -0.66, -0.585, 0, 4.5);
    ring(6, -0.588, -0.527, 3, 3);
    ring(5, -0.529, -0.476, 0, 1);
    ring(3, -0.49, -0.37, window);
    ring(4, -0.375, -0.309, 0, 5);
    ring(3, -0.315, -0.26, 3, 3);
    ring(2, -0.26, -0.21, 0, 1);
    ring(1, -0.237, -0.117, window);
    ring(2, -0.13, -0.072, 0, 5);
    ring(1, -0.08, -0.012, 3, 2);
    ring(0, -0.022, 0.137, window);
    ring(2, 0.11, 0.17, 0, 5);
    ring(1, 0.16, 0.22, 3, 3);
    ring(1, 0.22, 0.309, window, 3);
    ring(2, 0.288, 0.39, window);
    ring(4, 0.36, 0.416, 0, 5);
    ring(3, 0.392, 0.462, 3, 3);
    ring(3, 0.462, 0.499, 0, 3);
    ring(4, 0.558, 0.582, 3, 0, 12);
    for (let k = 5; k < 10; k++) {
      const s = stock[k].sheet, edge = 75 + 1.85 * (k - 5) + (k === 9 ? 3 : 0), high = k === 9 ? edge : edge + 4.6;
      if (k !== 9) for (let j = 0; j < 6; j++) box(s, edge, high, j * 60, (j + 1) * 60, k % 2 ? 0 : 1);
      face(s, range(6, i => [i * 60, high]), 2);
    }
    tower = stock.map(l => ({ ...l, sheet: plain(l.sheet, lat) }));
  }
  const lean = tilt(r.num(-3, 0)), shift = r.num(-16, 16), twist = r.num(-11, 11), shutters = r.pick([0, 1, 2]);
  return valid(...tower.map((l, k) => ({ ...l, rot: chain(lean, spin([0, 1, 0], shift + k * twist)), colors: p => {
    const [a, b, c] = inks(p), set = [a, b, c, mix(a, c, 0.26), shutters === 1 ? c : b, shutters ? b : c];
    return t => [...(set[t] ?? p.line).map(round), 255];
  } })));
}

export default [
  { id: 'jpfuji', name: '赤富士', lat: 45, bare: true, hues: hues([29, 47, 66], [24, 65, 115], [192, 73, 43], [255, 246, 209]), make: fuji },
  { id: 'jptorii', name: '千本鸟居', lat: 45, bare: true, tight: 1.12, hues: hues([48, 22, 20], [33, 26, 31], [223, 49, 17], [249, 162, 48]), make: torii },
  { id: 'jpplum', name: '红白梅', lat: 45, bare: true, tight: 1.07, hues: hues([62, 43, 27], [41, 31, 28], [196, 44, 39], [206, 152, 53]), make: plum },
  { id: 'jppines', name: '雾里松林', lat: 45, bare: true, hues: hues([88, 82, 71], [21, 28, 25], [121, 123, 112], [232, 224, 200]), make: pines },
  { id: 'jphawk', name: '雪野苍鹰', lat: 60, bare: true, hues: hues([34, 44, 57], [38, 31, 32], [59, 130, 164], [246, 243, 227]), make: hawk },
  { id: 'jpto', name: '五重塔', lat: 90, bare: true, tight: 1.06, hues: hues([66, 46, 33], [49, 63, 79], [132, 71, 44], [242, 211, 154]), make: pagoda },
];
