// 仪器房。每根轴各走各的，读数的地方故意空一层。
import { at, chain, latOf, lift, lonOf, RAD, spin } from '../vec.js';
import { byLight } from '../colors.js';
import { plain, range } from '../kit.js';
import { glow, mix, noise, paint, ramp, shade } from '../paint.js';
import { Sheet } from '../sheet.js';
import { FRONT } from './bands.js';
import { easel } from './canvas.js';

const mod = (a, k) => (a % k + k) % k;
const off = (a, k = 360) => mod(a + k / 2, k) - k / 2;
const pair = [-1, 1], face = at(0, FRONT);
const roll = (angle) => spin(face, angle);
const lean = (angle, up) => chain(roll(angle), spin(at(0, FRONT - 90), up));
const hues = (line, ...tones) => ({ line, tones });
const silver = [206, 230, 237], brass = [239, 177, 73], ink = [17, 26, 34];
const rig = { bare: true, tight: 1.09 };
const colors = (p) => {
  const [a, b, c] = byLight(p), swatches = [a, b, c, mix(a, b, 0.5), mix(b, c, 0.5), shade(a, 0.52)];
  return (i) => [...(i === 'line' ? p.line : swatches[i]).map(Math.round), 255];
};
const layer = (sheet, ratio, rot, extra) => ({ sheet, ratio, rot, colors, ...extra });
const stack = (lat, ...parts) => {
  const all = parts.map((l) => ({ ...l, sheet: plain(l.sheet, lat) }));
  return all.every((l) => l.sheet) ? all : null;
};
const panel = (s, pts, color, line = 'line') => s.face(pts.map(([x, y]) => at(y, x)), { color, line, euler: true });
const wire = (s, pts, color = 'line') => {
  const ids = pts.map(([x, y]) => s.node(at(y, x)));
  ids.slice(1).forEach((b, i) => s.line(ids[i], b, { color, euler: true }));
};
// 车床上切出的一圈。空着的格子不搭框，否则会挡住里面的字。
function rim(s, n, ys, fill, start = FRONT) {
  const x = (i) => start + i * 360 / n;
  for (let i = 0; i < n; i++) ys.slice(1).forEach((b, j) => {
    const a = ys[j], c = typeof fill === 'function' ? fill(i, j) : fill[j];
    if (c != null) panel(s, [[x(i), a], [x(i + 1), a], [x(i + 1), b], [x(i), b]], c);
  });
  return s;
}
function hoop(s, y, n, color, start = FRONT, fill = false) {
  s.face(range(n, (i) => at(y, start + i * 360 / n)), { color, euler: true, fill });
}

// 数字用扁口刻刀的字形，四角削掉一点。
const digits = [
  [14, 17, 17, 17, 17, 17, 14], [4, 12, 4, 4, 4, 4, 14], [14, 17, 1, 2, 4, 8, 31],
  [30, 1, 1, 14, 1, 1, 30], [2, 6, 10, 18, 31, 2, 2], [31, 16, 30, 1, 1, 17, 14],
  [6, 8, 16, 30, 17, 17, 14], [31, 1, 2, 4, 4, 8, 8], [14, 17, 17, 14, 17, 17, 14], [14, 17, 17, 15, 1, 2, 12],
];
// 号轮只有十二行高，轮外的格子不必逐个描字。
function drumLayer(sheet, draw, ratio, rot, y) {
  const cells = (p) => {
    const f = draw(p);
    return paint((q) => Math.abs(q.lat - y) < 10 ? f(q) : null);
  };
  return { ...easel(sheet, draw, { ratio, rot, along: true }), cells };
}
const babbage = {
  id: 'orbabbage', name: '差分机', lat: 30, ...rig,
  hues: [hues([205, 155, 71], [26, 41, 38], [186, 113, 34], [255, 225, 145]), hues(silver, ink, [165, 115, 53], [250, 239, 203])],
  make(r, lat) {
    const rot = lean(r.num(-16, 16), r.num(-2, 2)), pitch = 36, invert = r.int(0, 2);
    const drums = [-19.5, 0, 19.5].map((y, j) => {
      const zero = r.int(0, 9), start = FRONT - 0.25 + r.int(-6, 6) * 1.5;
      const drum = rim(new Sheet(), 20, [y - 9, y + 9], [0], start - pitch / 4);
      const draw = (p) => {
        const [a, b, c] = byLight(p), rev = j === invert, field = rev ? a : c, fg = rev ? c : shade(a, 0.6);
        return (q) => {
          const u = q.lon - start, x = off(u, pitch), h = q.lat - y, k = mod(Math.round(u / pitch) + zero, 10);
          const col = Math.floor(x / 2.55 + 2.5), row = [0, 1, 2, 3, 3, 4, 5, 6][Math.floor(4 - h / 1.5)];
          if (col >= 0 && col < 5 && (digits[k][row] & (16 >> col))) return fg;
          if (Math.abs(h) > 7.6) return b;
          if (Math.abs(x) > pitch / 2 - 1.1) return Math.abs(h) < 2 ? fg : b;
          return field;
        };
      };
      return drumLayer(drum, draw, [0.91, 0.85, 0.94][j], rot, y);
    });
    const s = new Sheet(), count = r.pick([4, 5]), m = count * 4;
    for (const v of pair) rim(s, m * 2, [30 * v, 25 * v, 20.5 * v], (i, k) => k ? i % 4 !== 1 ? null : 1 : i % 2 ? 3 : 4);
    for (let j = 0; j < count; j++) {
      const x = FRONT + (j + 0.5) * 360 / count;
      wire(s, [[x, -25], [x, 0], [x, 25]], 1);
    }
    return stack(lat, ...drums, layer(s, 1, rot));
  },
};

// 最外面的游标与下层的谱带错开，给虹彩断句的暗线随谱带转。环稍微低头，看得出是一圈，不是一条平带子。
const spectrum = {
  id: 'orlines', name: '太阳暗线', lat: 15, ...rig,
  hues: [hues(silver, [14, 20, 39], [0, 144, 229], [255, 232, 126])],
  make(r, lat) {
    const n = r.pick([2, 3]), d = 360 / n, tilt = lean(r.pick(pair) * r.num(17, 37), r.num(8, 12)), start = FRONT - d / 2 + r.num(-14, 14);
    const lines = [0.104, 0.176, 0.294, 0.444, 0.46, 0.593, 0.715, 0.85, 0.946, 0.971];
    const sheet = rim(new Sheet(), 14, [-13, 13], [0]);
    const draw = (p) => {
      const [a, b, c] = byLight(p), rainbow = p.real ? [[110, 4, 25], [248, 35, 14], [255, 130, 0], c, [61, 226, 48], [0, 201, 172], b, [40, 56, 236], [94, 28, 200], [43, 9, 86]] : [shade(a, 0.6), b, c, b, a];
      return (q) => {
        if (Math.abs(q.lat) > 14) return a;
        const x = mod(q.lon - start, d) / d;
        if (x < 0.04 || x > 0.985 || lines.some((v, i) => Math.abs(x - v) * d < (i % 3 ? 0.87 : 1.6))) return shade(a, 0.36);
        return ramp(rainbow, x);
      };
    };
    const s = new Sheet(), m = r.pick([4, 6]), count = m * 8;
    for (const v of pair) rim(s, count, [v * 10.5, v * 15], (i) => i % 4 === 0 ? 2 : 5);
    for (let j = 0; j < m; j++) {
      const x = FRONT + j * 360 / m + 360 / count, w = 360 / count;
      wire(s, [[x, -10.5], [x, 10.5]], 2);
      for (const v of pair) panel(s, [[x + w, v * 10.5], [x + 2 * w, v * 10.5], [x + 1.5 * w, v * 3.6]], 2);
    }
    const slit = new Sheet();
    for (let j = 0; j < n; j++) {
      const x = start + d * j;
      panel(slit, [[x - 5, -14], [x + 5, -14], [x + 5, 14], [x - 5, 14]], 0);
    }
    return stack(lat, easel(sheet, draw, { ratio: 0.85, rot: tilt, rim: (p) => byLight(p)[0] }), layer(slit, 0.93, tilt), layer(s, 1, tilt));
  },
};

// 从束流孔往外看。各圈留出检修缝，外层的铁块再挖去几个扇区，能看见里面整排的晶体。
const collider = {
  id: 'orcms', name: '粒子探测器', lat: 90, ...rig,
  hues: [hues([128, 153, 174], [20, 42, 69], [215, 53, 34], [241, 222, 158]), hues(silver, [19, 34, 57], [205, 67, 19], [152, 229, 244])],
  make(r, lat) {
    const rot = lift(at(r.num(-3, 3), FRONT + r.pick(pair) * r.num(2, 7))), n = r.pick([10, 12]), start = r.num(0, 360);
    const bands = [0.37, 0.51, 0.65, 0.78, 0.9].map((ratio, k) => {
      const s = new Sheet(), seam = start + r.num(-10, 10);
      if (k === 0) rim(s, 16, [-28, -20, 0, 21, 37, 45], [4, 0, 0, 1, 2], seam);
      if (k === 1) rim(s, n * 3, [-24, -13, 13, 34, 45], (i, j) => i % 3 === 0 ? 0 : j === 1 || j === 3 ? 1 : 2, seam);
      if (k === 2) rim(s, n * 2, [-28, -20, 3, 22, 40], (i, j) => i % 4 === 0 ? null : j % 3 ? 0 : 4, seam);
      if (k >= 3) rim(s, n * 3, [-22, -12, 9, 26, 32, 42], (i, j) => {
        if (i % 3 === 2 || (k === 4 && i % 9 > 5)) return null;
        return j === 3 ? 0 : j === 2 || j === 1 ? 1 : i % 3 ? 2 : 1;
      }, seam);
      return layer(s, ratio, rot);
    });
    // 磁场把轨迹往两边掰。只在轨迹尽头留一小块亮片。
    const sparks = new Sheet(), rays = r.pick([5, 6, 7]);
    for (let i = 0; i < rays; i++) {
      const x = i * 360 / rays + start, bend = r.pick(pair) * r.num(8, 17), y = r.num(38, 60);
      wire(sparks, [[x, 90], [x, 78], [x + bend * 0.4, 68], [x + bend, y]], 2);
      panel(sparks, [[x + bend, y], [x + bend - 5, y - 7], [x + bend, y - 14], [x + bend + 5, y - 7]], i % 2 ? 2 : 1);
    }
    return stack(lat, ...bands, layer(sparks, 1, lift(face)));
  },
};
// 三只鸟都连着自己的栖木，笼门转走了也不会把鸟脚带走。
function songbirds(r) {
  const s = new Sheet(), first = FRONT + r.num(-15, 9), mirror = r.pick(pair), lead = r.int(0, 2);
  const flock = range(3, (i) => {
    const lon = first + i * 120, sign = i === 2 ? -mirror : mirror, dy = i ? r.num(-10, 10) : r.num(-5, 6), k = i ? r.num(0.81, 1) : 1;
    const map = (pts) => pts.map(([x, y]) => [lon + x * k * sign, dy + y * k]);
    const bit = (...pts) => panel(s, map(pts), 0);
    bit([4, 16], [7, 28], [15, 35], [27, 33], [34, 26], [34, 18], [26, 12], [17, 13]);
    bit([34, 26], [48, 20], [34, 18]);
    bit([4, 16], [17, 13], [26, 12], [31, -1], [25, -13], [12, -19], [5, -5]);
    bit([4, 16], [5, -5], [12, -19], [-3, -21]);
    bit([4, 16], [-3, -21], [-12, 10]);
    bit([-3, -21], [-17, -15], [-26, -6], [-12, 10]);
    bit([-26, -6], [-17, -15], [-34, -27], [-52, r.num(-37, -28)], [-43, -20]);
    for (const x of [-3, 12]) wire(s, map([[x, x < 0 ? -21 : -19], [x - 2, -30]]), 1);
    wire(s, map([[-21, -30], [-5, -30], [10, -30], [32, -30]]), 1);
    return { lon, sign, dy, k };
  });
  const draw = (p) => {
    const [a, b, c] = byLight(p), gold = p.real ? brass : mix(b, c, 0.55), coats = [b, p.real ? [32, 149, 205] : mix(a, c, 0.6), gold];
    return (q) => {
      const i = mod(Math.round((q.lon - first) / 120), 3), { lon, sign, dy, k } = flock[i];
      const x = off(q.lon - lon) * sign / k, y = (q.lat - dy) / k, coat = coats[(i + lead) % 3], eye = Math.hypot(x - 24, y - 25);
      if (x > 34 && y > 14) return y < 21 ? shade(gold, 0.7) : gold;
      if (eye < 5) return eye < 3.1 ? a : c;
      if (y > 16) return y > 28 && x < 30 ? a : coat;
      if (x < -20 && y < -5) return Math.abs(y - 0.63 * x - 2) < 2 ? coat : a;
      const u = x - 0.65 * y, w = Math.hypot((x + 6) / 21, (y - 0.4 * x) / 11);
      if (w < 1 && u < 9) return w > 0.82 ? gold : y < 0 && mod(u + 2 * y, 8) < 2.6 ? c : a;
      if (y < -8 - 0.48 * x) return c;
      return y < 9 && x > 18 && y > 3 ? c : coat;
    };
  };
  return easel(s, draw, { ratio: 0.72, along: true, dim: 0.91 });
}
const cage = {
  id: 'orchirp', name: '发条鸟', lat: 75, ...rig,
  hues: [hues(brass, [37, 28, 40], [233, 46, 16], [255, 233, 158]), hues([230, 178, 88], [18, 51, 66], [211, 43, 35], [255, 244, 206])],
  make(r, lat) {
    const bars = new Sheet(), n = r.pick([14, 16, 18]), rot = lean(r.num(-6, 6), r.num(-2, 2));
    for (const y of [-36, 41, 65]) hoop(bars, y, n, 'line');
    for (let i = 0; i < n; i++) wire(bars, [-36, -13, 14, 41, 65].map((y) => [FRONT + i * 360 / n, y]));
    rim(bars, n, [-36, -42, -51, -57], (i, j) => j === 1 ? i % 2 ? 0 : 3 : 4);
    rim(bars, n, [65, 73], (i) => i % 2 ? 4 : 3);
    const knob = rim(new Sheet(), 12, [65, 70, 75], (i, j) => j ? 4 : i % 3 ? null : 3);
    hoop(knob, 75, 12, 0, FRONT, true);
    const deck = rim(new Sheet(), n, [-66, -58, -49], (i, j) => j ? 0 : i % 2 ? 4 : 1);
    hoop(deck, -66, n, 3);
    return stack(lat, { ...songbirds(r), rot: chain(rot, spin([0, 1, 0], -8)) }, layer(deck, 0.81, rot), layer(bars, 0.926, rot), layer(knob, 1, rot));
  },
};
// 表盘正对观众。北极是轴心，十二点在正上方，指针用盘面上量的长度画。
const dial = (x, y) => at(90 - Math.asin(Math.hypot(x, y) / 100) / RAD, FRONT + Math.atan2(x, -y) / RAD);
const hand = (s, pts, c) => s.face(pts.map(([x, y]) => dial(x, y)), { color: c, line: c });
const orbit = (rot, a) => chain(rot, spin([0, 1, 0], a));
const disc = (draw) => (p) => {
  const f = draw(p);
  return (q) => {
    const t = (q.lon - FRONT) * RAD, d = Math.cos(q.lat * RAD) * 100;
    return f(Math.sin(t) * d, -Math.cos(t) * d, d, t / RAD);
  };
};
// 背面另有一面：从后头看，左右同正面相反，上还是上。t 从正上方顺时针数。
const rear = (x, y) => { const [u, v, w] = dial(-x, y); return [u, -v, w]; };
const behind = (s, pts, c) => s.face(pts.map(([x, y]) => rear(x, y)), { color: c, line: c });
const faces = (front, back, edge = 0) => (p) => {
  const f = disc(front)(p), g = back(p);
  return (q) => {
    if (q.lat > edge) return f(q);
    const t = (q.lon - FRONT + 180) * RAD, d = Math.cos(q.lat * RAD) * 100;
    return g(Math.sin(t) * d, Math.cos(t) * d, d, t / RAD, q);
  };
};
// 前后两面都有盘的整球：正面的框架还是碗那几圈，背面几圈自己定。
function drum(back, start = FRONT) {
  const s = rim(new Sheet(), 12, [...back, 16, 45, 74], back.map(() => 0).concat(0, 0), start);
  for (const y of [74, back[0]]) hoop(s, y, 12, 0, start, true);
  return s;
}
const radar = {
  id: 'orradar', name: '雷达回波', lat: 90, ...rig,
  hues: [hues([108, 245, 172], [3, 23, 27], [0, 172, 91], [177, 255, 167]), hues([73, 231, 209], [5, 19, 39], [9, 143, 128], [99, 255, 216])],
  make(r, lat) {
    const rot = lift(at(r.num(-2, 2), FRONT + r.num(-2, 2))), sweep = r.num(-130, 145), grid = new Sheet(), echoes = new Sheet();
    const scope = (p) => {
      const [a, b, c] = byLight(p);
      return (x, y, d, t) => {
        const angle = mod(t - sweep, 360), trail = Math.exp(-angle / 47);
        if (angle < 4) return glow(c);
        return mix(shade(a, 0.5), b, trail + 0.15 * (1 - d / 100));
      };
    };
    for (const [y, n] of [[77, 16], [63, 16], [46, 24], [31, 48]]) hoop(grid, y, n, 1);
    for (let i = 0; i < 8; i++) wire(grid, (i % 2 ? [31, 46] : [31, 46, 63, 77, 90]).map((y) => [FRONT + i * 45, y]), 1);
    rim(grid, 48, [11, 25, 31], (i, j) => j ? i % 3 ? 0 : i % 12 ? 1 : 2 : i % 2 ? 0 : 3);
    // 机翼、机尾共用一根机身。目标跟着飞机走，余辉从背后扫过去。
    hand(echoes, [[-4, 26], [4, 26], [4, 42], [-4, 42]], 2);
    hand(echoes, [[-4, 42], [4, 42], [4, 55], [-4, 55]], 2);
    hand(echoes, [[-4, 55], [4, 55], [0, 69]], 2);
    for (const v of pair) {
      hand(echoes, [[4, 42], [4, 55], [23, 41], [23, 33]].map(([x, y]) => [x * v, y]), 2);
      hand(echoes, [[4, 26], [13, 21], [0, 15]].map(([x, y]) => [x * v, y]), 2);
    }
    hand(echoes, [[-4, 26], [4, 26], [0, 15]], 2);
    const n = r.int(5, 7);
    for (let i = 1; i < n; i++) {
      const x = i * 360 / n + FRONT + 180, y = r.num(36, 57), w = 3.35 / Math.cos(y * RAD);
      panel(echoes, [[x - w, y - 3.4], [x + w, y - 3.4], [x + w, y + 3.4], [x - w, y + 3.4]], 2, 2);
      const sign = i + 1 === n ? -1 : 1;
      wire(echoes, [[x + sign * w, y + 3.4], [x + sign * 3.2 * w, y + 6]], 1);
    }
    const plane = orbit(rot, r.pick(pair) * r.num(28, 68)), rough = noise(r), turnBy = r.num(0, 180);
    // 背面是天气雷达：台风眼在盘心，两条雨带往外甩，回波照强弱分四档。腰上一圈是老式的波形屏，回来一个波跳一下。
    const arm = (far) => turnBy + 118 * Math.log(far / 8), pulses = range(9, (i) => [i * 40 + r.num(-14, 14), r.num(9, 23)]);
    const storm = (p) => {
      const [a, b, c] = byLight(p), steps = [shade(a, 0.5), mix(a, b, 0.42), b, mix(b, c, 0.55)];
      return (x, y, d, t, q) => {
        if (q.lat > -16) {
          const top = pulses.reduce((k, [lon, tall]) => Math.max(k, tall * Math.exp(-(((off(q.lon - lon)) / 3.6) ** 2))), 1.4 + 5 * Math.abs(rough(q.lon / 4, 3, 7))), h = q.lat + 14;
          return h < -0.2 || h > top ? steps[0] : h > top - 1.6 ? glow(c) : mix(a, b, 0.6);
        }
        const far = 90 + q.lat, grain = rough(q.x * 5, q.y * 5, q.z * 5, 3);
        if (far < 5) return steps[0];
        const band = Math.cos(2 * (t - arm(far)) * RAD), wall = Math.exp(-(((far - 9) / 5) ** 2)), rain = 1.25 * wall + (0.58 + 0.8 * band) * Math.exp(-(((far - 14) / 34) ** 2)) + 0.55 * grain;
        return rain > 1.15 ? glow(c) : steps[rain > 0.8 ? 3 : rain > 0.5 ? 2 : rain > 0.24 ? 1 : 0];
      };
    };
    for (const [y, m] of [[-63, 16], [-46, 24], [-31, 48]]) hoop(grid, y, m, 1);
    for (let i = 0; i < 8; i++) {
      wire(grid, (i % 2 ? [-31, -46] : [-31, -46, -63]).map((y) => [FRONT + i * 45, y]), 1);
      wire(grid, [[FRONT + i * 45, -25], [FRONT + i * 45, 11]], 1);
    }
    rim(grid, 48, [-25, -31], (i) => i % 3 ? 0 : i % 12 ? 1 : 2);
    return stack(lat, easel(drum([-74, -45, -16]), faces(scope, storm, 11), { ratio: 0.87, rot, rim: (p) => byLight(p)[0] }), layer(echoes, 0.935, plane), layer(grid, 1, rot));
  },
};

// 把罗马数字沿圆周一字排开，笔画向盘心收，给里头的地平线让地方。
const hours = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
function numeral(t, d) {
  const letters = hours[mod(Math.round(t / 30), 12)], x = off(t, 30) * 1.45, z = (d - 84) / 6;
  let dx = -[...letters].reduce((k, l) => k + (l === 'I' ? 5 : 10), 0) / 2;
  for (const l of letters) {
    const w = l === 'I' ? 5 : 10, h = Math.abs(x - dx - w / 2);
    if (l === 'I' ? h < (Math.abs(z) > 0.78 ? 2 : 1.3) : Math.abs(h - (l === 'X' ? Math.abs(z) : (z + 1) / 2) * 3.6) < 1.4) return true;
    dx += w;
  }
  return false;
}
function sunHand() {
  const s = new Sheet();
  const tip = (i, k) => [Math.sin(i * 30 * RAD) * k, 49 + Math.cos(i * 30 * RAD) * k];
  hand(s, [[-5, -15], [5, -15], [4, 4], [-4, 4]], 0);
  hand(s, [[-4, 4], [4, 4], [4, 20], [-4, 20]], 1);
  hand(s, [[-4, 20], [4, 20], tip(5.5, 14), tip(6.5, 14)], 1);
  s.face(range(12, (i) => dial(...tip(i + 0.5, 14))), { color: 2, line: 1 });
  for (let i = 0; i < 12; i++) if (i !== 6) hand(s, [tip(i - 0.5, 14), tip(i, i === 0 ? 29 : i % 2 ? 21 : 25), tip(i + 0.5, 14)], 1);
  return s;
}
function moonHand() {
  const s = new Sheet();
  hand(s, [[-4, -16], [4, -16], [4, 4], [-4, 4]], 1);
  hand(s, [[-4, 4], [4, 4], [8, 28], [0, 28], [-8, 28]], 1);
  for (const v of pair) hand(s, [[0, 28], [8, 28], [14, 36], [14, 45], [8, 53], [0, 55]].map(([x, y]) => [x * v, y]), v < 0 ? 0 : 2);
  return s;
}
// 背面是钟楼上的另一块盘：约瑟夫·马内斯画的月历。十二个月各一幅，里圈是黄道十二宫，字都排在边上。
const months = [
  '....r.......rrr.....rrrrr...rrrrrrr...aaaaa....abaaa....aaaba....aaaba...wwwwwww.', '....r.......rr.......rrr.r...rrbrrr...rbbbrr...rbbbbr....rbbr...aaaaaaa...a...a..',
  '.........a.........a.....a...a...aa....aaaa....rraa....rrrr....bbbbbbbbb.b.b.b.b.', '...ww......wwww.....wwwwww....wwwww.....aww......a........a......bbbbb...bbbbbbb.',
  '..rr.rr....rrrrr...rrrbrrr...rrrrr....rr.rr......w......w.w.w.....www......w....', '...aaaaa...aa...r..a....r.......r.......rr......r.......r.......w.w.w.w.wwwwwwwww',
  '.b.b.b.b.b.bbbbb.b.bbbbbbb...bbbbb....rrrrr.....bbb.....bbbbb...bbb.bbb..b..b..b.', '....r.....r..r..r...rrrrr....rrbrr..rrrbbbrrr..rrbrr....rrrrr...r..r..r.....r....',
  '.....a.......a......rrarr...rrrrrrr..rcrrrrr..rrrrrrr..rrrrrrr...rrrrr.....r.r...', '....a......w.a.w...wwwaww....aaaaa...aaaaaaa...aaaaa.....aaa......aaa......a....',
  '.a..a..a...a.a.a...a.aaa.a...aaaaa.....aaa.......a........a......bb.bb...bbbbbbb.', '...................r.rrrr..rrrrrrrr.rrrrrrrr..rrrrrrr...r...r....r...r...wwwwwww.',
];
const zodiac = [
  [10, 21, 4, 4, 4], [17, 14, 17, 17, 14], [31, 10, 10, 10, 31], [15, 20, 4, 5, 30], [12, 18, 26, 2, 3], [20, 29, 23, 21, 22],
  [14, 17, 27, 0, 31], [20, 28, 20, 21, 23], [7, 3, 5, 24, 24], [22, 25, 18, 21, 6], [10, 21, 0, 10, 21], [17, 10, 31, 10, 17],
];
const calendar = (p) => {
  const [a, b, c] = byLight(p), water = p.real ? [20, 125, 161] : mix(b, a, 0.54), rust = p.real ? [190, 62, 29] : b, dye = { a, b, c, w: water, r: rust };
  return (x, y, d, t, q) => {
    if (d > 92) return d < 94 || Math.abs(off(t, 6)) < 0.8 ? b : a;
    if (d > 78) {
      // 一天一行小字，长短不齐，礼拜天是红的
      const day = Math.floor(mod(q.lon, 360) / 4.5), long = 82 + mod(day * 37, 11);
      return mod(q.lon, 4.5) < 1.5 && d < long && d > 79.5 ? day % 7 ? a : rust : c;
    }
    if (d > 76 || Math.abs(d - 45.6) < 1.3 || Math.abs(d - 27) < 1.2) return b;
    if (d < 27) return rust;
    const k = Math.round(t / 30), u = Math.sin((t - k * 30) * RAD) * d, v = Math.cos((t - k * 30) * RAD) * d, i = mod(k, 12);
    if (d < 45) {
      const e = Math.hypot(u, v - 36.3), col = Math.floor(u / 2.7 + 2.5), row = Math.floor((36.3 - v) / 2.7 + 2.5);
      return col >= 0 && col < 5 && zodiac[i][row] & (16 >> col) ? c : e < 8.2 ? a : water;
    }
    const e = Math.hypot(u, v - 61);
    if (e > 14.6) return d > 58 && d < 64 || Math.abs(off(t + 15, 30)) < 1.2 ? b : a;
    if (e > 12.9) return b;
    const col = Math.floor(u / 2.6 + 4.5), row = Math.floor((61 - v) / 2.6 + 4.5);
    return e < 11.6 && dye[months[i][row * 9 + col]] || c;
  };
};
// 盘心是老城的城门徽，三座塔；指针点着今天是哪一天。
function gate(s, turnBy) {
  const put = (c, ...pts) => s.face(pts.map(([x, y]) => { const p = rear(x, y); return at(latOf(p), lonOf(p) + turnBy); }), { color: c, line: c });
  for (const v of pair) {
    const half = (c, ...pts) => put(c, ...pts.map(([x, y]) => [x * v, y]));
    half(2, [3.7, -12.5], [18.3, -12.5], [18.3, -2], [11, -2], [3.7, -2]);
    half(4, [11, -2], [18.3, -2], [18.3, 7], [11, 7]);
    half(1, [11, 7], [18.3, 7], [14.6, 16]);
  }
  put(0, [-3.7, -12.5], [3.7, -12.5], [3.7, -2], [-3.7, -2]);
  put(4, [-3.7, -2], [3.7, -2], [3.7, 11], [-3.7, 11]);
  put(1, [-3.7, 11], [3.7, 11], [0, 22]);
  return s;
}
const prague = {
  id: 'orprague', name: '布拉格钟', lat: 90, ...rig,
  hues: [hues(brass, [20, 23, 39], [211, 142, 35], [255, 233, 140]), hues([218, 154, 72], [26, 22, 40], [196, 120, 32], [253, 213, 124])],
  make(r, lat) {
    const rot = lift(face), rise = r.num(-9, 7), angle = r.pick(pair) * r.num(19, 68);
    const dayside = (p) => {
      const [a, b, c] = byLight(p), water = p.real ? [20, 125, 161] : mix(b, a, 0.54), rust = p.real ? [190, 62, 29] : b;
      return (x, y, d, t) => {
        if (d > 92) return d < 94 || Math.abs(off(t, 6)) < 0.8 ? b : a;
        if (d > 76) return d > 78 && d < 90 && numeral(180 - t, d) ? c : a;
        if (d > 73 || d < 9) return b;
        const h = Math.hypot(x, y + 82 - rise), night = Math.hypot(x, y + 66 - rise);
        if (Math.abs(h - 79) < 1.4 || Math.abs(d - 47) < 1.2 || Math.abs(night - 39) < 1.5) return c;
        if (night < 39) return a;
        if (h < 79) return rust;
        if (Math.abs(off(Math.atan2(x, y + 56 - rise) / RAD, 11)) < 0.65) return b;
        return mix(water, a, 0.36 * d / 74);
      };
    };
    const hub = new Sheet();
    hoop(hub, 85.5, 6, 1, FRONT, true);
    // 两块盘中间夹着带齿的大轮。
    const brasswork = rim(new Sheet(), 48, [-31, -23, -12, -4, 4, 12, 23, 31], (i, j) => j === 0 || j === 6 ? i % 4 ? 1 : 2 : j === 1 || j === 5 ? i % 3 ? null : 3 : j === 3 && i % 2 ? 1 : 0);
    const late = angle + r.num(100, 237), moon = gate(moonHand(), late), sun = sunHand();
    for (const v of pair) behind(sun, [[0, 56], [5.8 * v, 67], [0, 78]], v < 0 ? 1 : 2);
    return stack(lat, easel(drum([-74, -63, -39.4, -12], FRONT + 15), faces(dayside, calendar), { ratio: 0.84, rot, along: true }), layer(brasswork, 0.91, rot),
      layer(moon, 0.955, orbit(rot, late)), layer(sun, 1, orbit(rot, angle)), layer(hub, 1.066, rot));
  },
};
// 双锥由一摞不同半径的浅碗拼起来。腰上只留几粒沙，让恒星也算一粒。
const sand = {
  id: 'orglass', name: '星沙漏', lat: 75, ...rig,
  hues: [hues([148, 189, 171], [73, 36, 28], [220, 141, 47], [255, 224, 139]), hues([141, 208, 189], [43, 26, 29], [208, 153, 68], [255, 240, 184])],
  make(r, lat) {
    const tilt = r.pick(pair) * r.num(4, 16), rot = roll(tilt), n = r.pick([12, 16]), up = r.pick(pair);
    const waist = new Sheet(), wood = new Sheet(), bolts = r.pick([3, 4]);
    for (const v of pair) rim(waist, 12, [v * 56, v * 66, v * 74], (i, j) => j ? 2 : i % 3 ? 1 : 4);
    for (let i = 0; i < 2; i++) {
      const x = FRONT + i * 180;
      wire(waist, [-56, -30, 0, 30, 56].map((y) => [x, y]), 2);
      for (const y of [-30, 30]) panel(waist, [[x, y], [x + 8, y - 12], [x + 15, y], [x + 8, y + 11]], 2, 2);
    }
    const cups = [0.368, 0.493, 0.619, 0.75].map((ratio, j) => {
      const s = new Sheet(), a = [47, 42, 39, 38][j], b = [72, 64, 60, 57][j];
      for (const v of pair) {
        const full = v === up ? j < 3 : j > 1;
        if (full) rim(s, n, [a * v, (b + a) / 2 * v, b * v], (i, k) => i % 4 === j ? 4 : k ? 2 : 1);
        else {
          for (const y of [a, b]) hoop(s, v * y, n, 'line');
          for (let i = 0; i < n; i += 2) wire(s, [[FRONT + i * 360 / n, a * v], [FRONT + i * 360 / n, b * v]]);
        }
      }
      return layer(s, ratio, rot);
    });
    for (const v of pair) rim(wood, 18, [41 * v, 46 * v, 52 * v, 63 * v], [0, 1, 0]);
    for (const v of pair) {
      rim(wood, 18, [63 * v, 74 * v], [0]);
      hoop(wood, 74 * v, 18, 3, FRONT, true);
    }
    const rods = new Sheet();
    for (let i = 0; i < bolts; i++) {
      const x = FRONT + (i + 0.5) * 360 / bolts, ys = [-60, -49, -43, -24, 0, 24, 43, 49, 60];
      const pt = (k, side) => [x + side * [7, 6, 5, 3, 3, 3, 5, 6, 7][k], ys[k]];
      for (let k = 0; k < 8; k++) panel(rods, [pt(k, -1), pt(k, 1), pt(k + 1, 1), pt(k + 1, -1)], k === 1 || k === 6 ? 1 : 0);
    }
    return stack(lat, layer(waist, 0.285, rot), ...cups, layer(rods, 0.88, rot), layer(wood, 0.984, rot));
  },
};

// 电弧之间不连横线。分叉留在同一层，两组电弧互相穿过时像火花突然岔开。
function lightning(r, n, width) {
  const s = new Sheet();
  for (let i = 0; i < n; i++) {
    const x = FRONT + (i + 0.5) * 360 / n, v = r.pick(pair), jitter = r.num(0.85, 1.19);
    const path = [[0, 40], [14, 31], [4, 23], [18, 11], [8, 3], [22, -12], [16, -21], [25, -36]].map(([u, y]) => [x + u * jitter * v, y]);
    if (width) {
      const other = path.map(([u, y], k) => [u - (k === 7 ? 0 : k === 0 ? 6.8 : 7.4) * v, y]);
      for (let j = 0; j < 7; j++) panel(s, [path[j], path[j + 1], ...(j === 6 ? [] : [other[j + 1]]), other[j]], 2, 2);
      for (const j of [2, 4]) {
        const [u, y] = other[j];
        wire(s, [other[j], [u - 14 * v, y - 8], [u - 10 * v, y - 14], [u - r.num(17, 24) * v, y - r.num(20, 26)]], 2);
      }
    } else wire(s, path, 2);
  }
  return s;
}
const tesla = {
  id: 'orcoil', name: '特斯拉线圈', lat: 75, ...rig,
  hues: [hues([178, 137, 247], [28, 23, 60], [195, 91, 43], [140, 205, 255]), hues([125, 185, 234], [25, 26, 51], [216, 114, 46], [209, 165, 255])],
  make(r, lat) {
    const rot = lean(r.num(-14, 14), r.num(-2, 2)), m = r.pick([3, 4, 5]), turns = [0.33, 0.439, 0.553].map((ratio, i) => {
      const s = new Sheet();
      for (const v of pair) {
        const rows = i === 0 ? [0, 8, 16, 24, 32, 40] : i === 1 ? [39, 46, 53, 60] : [52, 58, 65];
        rim(s, 12, rows.map((y) => y * v), (k, j) => j % 2 ? 3 : k % 6 === 1 ? 4 : 1);
      }
      return layer(s, ratio, rot, { colors: (p) => {
        const pick = colors(p);
        return (c) => pick(c === 'line' ? 5 : c);
      } });
    });
    const cap = rim(new Sheet(), 16, [37, 45, 53, 62], (i, j) => j === 1 ? 0 : j === 2 && i % 4 ? 3 : 2);
    rim(cap, 16, [-63, -50, -41, -35], (i, j) => j === 1 ? i % 3 ? 0 : 1 : 3);
    const lip = rim(new Sheet(), 16, [37, 43, 51], [0, 2]);
    rim(lip, 16, [-49, -41, -36], [0, 1]);
    return stack(lat, ...turns, layer(cap, 0.68, rot), layer(lip, 0.79, rot), layer(lightning(r, m, true), 0.9, rot), layer(lightning(r, m + 1, false), 1, orbit(rot, 23)));
  },
};
// 灯泡只用极细的经线勾玻璃，反光有长有短。接触点和每一圈螺纹都各自绕灯轴转。灯座在画面底下，稍微仰一点才看得见螺纹的正面；歪得不多，转到背后也不会只剩灯座的里子。
// 竹丝前后左右各立一根，从哪边看都有一根是张开的。玻璃颈口箍一圈，和灯座接上。
const lamp = {
  id: 'orbulb', name: '竹丝灯泡', lat: 90, ...rig,
  hues: [hues([134, 171, 173], [49, 49, 53], [221, 132, 28], [255, 234, 140]), hues([143, 181, 219], [33, 39, 54], [192, 108, 27], [255, 219, 96])],
  make(r, lat) {
    const rot = lean(r.pick(pair) * r.num(5, 10), -4), n = r.pick([8, 10, 12]), glass = new Sheet(), filament = new Sheet();
    for (let i = 0; i < n; i++) {
      const x = FRONT + (i + 0.5) * 360 / n;
      wire(glass, [-54, -46, -28, -10, 15, 37, 59, 75, 90].map((y) => [x, y]));
      const k = i % (n / 2); // 对面也照样有两道反光，转到哪边都看得见
      if (k === 1 || k === n / 2 - 2) {
        const ys = (k === 1) === (i < n / 2) ? [-10, 15, 37, 59] : [15, 37];
        ys.slice(1).forEach((b, j) => {
          const a = ys[j];
          panel(glass, [[x, a], [x + 11, a], [x + 11, b], [x, b]], 4);
        });
      }
    }
    rim(glass, n, [-54, -46], [5], FRONT + 180 / n);
    const w = r.num(24, 34), h = r.num(34, 49);
    for (let i = 0; i < 8; i++) {
      const v = pair[i % 2], x = (u, y) => [FRONT + (i >> 1) * 90 + v * u, y];
      const path = [[14, -65], [16, -44], [w - 4, -23], [w, -2], [w - 3, 18], [w * 0.63, h - 6], [0, h]];
      const edge = (j, side) => {
        const [a, b] = path[j], k = Math.max(0, (j - 3) / 3);
        return x(a + side * (1 - k) * (j === 0 ? 6 : 4), b + side * k * 5);
      };
      for (let j = 0; j < 6; j++) panel(filament, [edge(j, -1), edge(j, 1), edge(j + 1, 1), edge(j + 1, -1)], j < 1 ? 0 : 2, j < 1 ? 0 : 1);
      wire(filament, [x(8, -65), x(0, -82)], 0);
    }
    const base = [0.712, 0.79, 0.868, 0.946].map((ratio, i) => {
      const top = [54.5, 58, 61, 63.5][i], s = rim(new Sheet(), 12, [-top, -top - 8.5, -top - 13], (k, j) => j ? 0 : k % 6 < 2 ? 4 : 1);
      return layer(s, ratio, rot);
    });
    const tip = rim(new Sheet(), 10, [-76, -81], [0]);
    hoop(tip, -81, 10, 3, FRONT, true);
    return stack(lat, layer(filament, 0.516, rot), layer(glass, 0.635, rot, { colors: (p) => {
      const pick = colors(p);
      return (i) => i === 4 ? [...(p.real ? [175, 222, 233] : mix(byLight(p)[1], byLight(p)[2], 0.6)).map(Math.round), 255] : pick(i);
    } }), ...base, layer(tip, 1, rot));
  },
};
// 《后汉书》只说了尊、龙和蟾蜍，这里照文字想象。角、须和铜丸都跟着龙，八只蟾蜍另转。
const quake = {
  id: 'orquake', name: '地动仪', lat: 75, ...rig,
  hues: [hues([125, 152, 116], [13, 40, 38], [57, 138, 114], [252, 206, 97]), hues([173, 125, 72], [43, 25, 29], [156, 80, 33], [255, 216, 143])],
  make(r, lat) {
    const rot = lean(r.num(-9, 9), r.num(-2, 2)), jaws = new Sheet(), feet = new Sheet(), long = r.num(28, 37), ribs = r.pick([16, 20, 24]);
    const urn = rim(new Sheet(), 16, [-44, -36, -28, -7, 15, 31, 38, 47, 59, 74], (i, j) => [3, 1, 0, 5, 0, 2, i % 3 ? 1 : 3, 0, 3][j]);
    hoop(urn, 74, 16, 1, FRONT, true);
    const lid = rim(new Sheet(), ribs, [45, 50, 57, 67, 73], (i, j) => [3, 1, i % 2 ? 3 : ribs === 16 ? null : 0, 2][j]);
    hoop(lid, 73, ribs, 0, FRONT, true);
    rim(lid, 16, [-71, -58, -51], [0, 3]);
    for (let i = 0; i < 8; i++) {
      const x = FRONT + i * 45;
      const head = (v, ...pts) => panel(jaws, pts.map(([u, y]) => [x + u * v, y]), 0);
      for (const v of pair) {
        head(v, [0, 20], [7, 21], [15, 14], [14, 4], [8, -3], [0, 0]);
        head(v, [7, 21], [11, long], [16, long - 5], [15, 14]);
        head(v, [15, 14], [20, 18], [19, 8], [14, 4]);
        head(v, [0, 0], [8, -3], [11, -9], [6, -13], [0, -13]);
        head(v, [14, 4], [18, -6], [13, -21], [11, -9], [8, -3]);
        const foot = (a, b) => [x + a * v, b];
        panel(feet, [foot(0, -35), foot(7, -32), foot(12, -37), foot(11, -45), foot(0, -45)], 4);
        panel(feet, [foot(0, -35), foot(7, -32), foot(0, -29)], 5);
        panel(feet, [foot(7, -32), foot(12, -37), foot(16, -30), foot(12, -26)], 1);
        panel(feet, [foot(12, -37), foot(18, -35), foot(19, -45), foot(11, -45)], 1);
      }
      panel(jaws, [[-6, -13], [0, -13], [6, -13], [7.8, -19], [4, -25], [-4, -25], [-7.8, -19]].map(([u, y]) => [x + u, y]), 2);
    }
    const draw = (p) => {
      const [a, b, c] = byLight(p), glint = mix(b, c, 0.58);
      return (q) => {
        const x = Math.abs(off(q.lon - FRONT, 45)), y = q.lat, eye = Math.hypot(x - 8, (y - 4 - x / 2) * 1.85);
        if (y < -13 && x < 8) return mix(c, b, Math.max(0, Math.hypot(x, y + 17) - 3) / 7);
        if (x > 11 && y < 3) return y > -6 ? glint : b;
        if (y > 20) return x - (y - 20) * 0.3 > 11 ? glint : b;
        if (eye < 4.65) return Math.abs(x - 8) < 1.3 ? a : c;
        if (x < 10 && y < -9) return x > 6 ? c : glint;
        if (Math.abs(y - 8 - x / 2) < 1.6) return glint;
        if (Math.hypot(x - 5, y + 6) < 2.5) return a;
        if (x < 1.6 && y < 18 || Math.abs(y - 16 - x * 0.6) < 1.5) return glint;
        return (y < 9 + x / 2 && y > 3 && x < 12) || y < -8 ? a : b;
      };
    };
    const stand = rim(new Sheet(), 24, [-61, -55, -49, -44], (i, j) => j === 1 ? 0 : i % 3 ? 1 : 4);
    return stack(lat, layer(urn, 0.72, rot), layer(lid, 0.82, rot), easel(jaws, draw, { ratio: 0.894, rot, along: true }),
      layer(feet, 0.967, orbit(rot, r.num(-13, 13))), layer(stand, 1.052, rot));
  },
};

export default [cage, prague, spectrum, sand, radar, babbage, tesla, quake, lamp, collider];
