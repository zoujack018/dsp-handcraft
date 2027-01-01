// 走马灯。第零格正对玩家，留给动作最有意思的那一拍。
import { baseOf, byLight, chosen, light } from '../colors.js';
import { slab } from '../frieze.js';
import { range } from '../kit.js';
import { glow, mix, shade, sketch } from '../paint.js';

const { abs, cos, sin, sqrt, hypot, min, max, PI } = Math, TAU = 2 * PI;
const clip = (x) => min(1, max(0, x)), loop = (x) => x - Math.floor(x), ease = (x) => clip(x) ** 2 * (3 - 2 * clip(x));
const hues = (line, ...tones) => ({ line, tones });
// 某些配色连最深的都很亮。把剪影和纸拉开，玩家点的颜色照用。
function inks(pal) {
  const [d, m, l] = byLight(pal), [a, b, c] = byLight(baseOf(pal)).map(light);
  const dark = chosen(pal, d) ? d : shade(d, min(1, 58 / max(1, a)));
  const pale = chosen(pal, l) ? l : mix(l, [255, 255, 255], (207 - c) / (255 - c || 1));
  const mid = pal.real || chosen(pal, m) ? m : b < 104 ? mix(m, [255, 255, 255], (104 - b) / (255 - b)) : shade(m, min(1, 159 / b));
  return [dark, mid, pale];
}
// 一张小画高二十份。格子太宽就在格里补上中间的姿势，太高则把多出来的地方留给布景。
function reel(name, fit, radius, pose, extra = {}) {
  return { name, fit, most: 20, make: slab, ...extra, look(pal, { n, half, wide }) {
    const copies = max(1, Math.round(wide / (half * radius * 0.26))), count = n * copies;
    const size = min(half / 10, wide / (2 * radius * copies)), w = wide / (2 * size * copies), h = half / size;
    const ink = inks(pal), frames = range(count, (i) => pose({ count, t: i / count, a: TAU * i / count, i, ink, pal, w, h, size }));
    return (q) => {
      const u = (q.u - 0.5) * copies + 0.5, k = Math.floor(u);
      return frames[(count + q.i * copies + k) % count]((u - k - 0.5) * 2 * w, q.lat / size, q);
    };
  } };
}
// 曲线按实画的度数磨边，细笔也至少留一格。
const fill = (tone, ...p) => ({ tone, p });
const pen = (tone, wide, ...p) => ({ tone, p, wide });
const oval = (tone, x, y, r, b = r) => fill(tone, ...range(8, (i) => [x + r * cos(i * PI / 4), y + b * sin(i * PI / 4)]));
function brush(size, colors, lines) {
  size *= 1.6; // 缩窄虚边，缩成小图时眼睛和喙才不会化掉。
  const draw = sketch(lines.map(({ p, wide, tone }) => ({ tone, p: p.map(([x, y]) => [x * size, y * size]), wide: wide && max(2.3, wide * size) })));
  return (x, y, bg) => draw(x * size, y * size, bg, colors);
}
const star = (x, y, r) => abs(x) + abs(y) + abs(x * y) < r;

// 月影穿过日面，恰好叠齐才看得见日冕。接缝藏在食甚。
function eclipse({ t, ink: [d, m, l], w, size, pal }) {
  const x0 = 15 * sin(PI * (loop(t + 0.5) - 0.5)), dark = chosen(pal, d) ? d : shade(d, 0.45), total = x0 === 0;
  const soft = (x) => clip(0.5 + size * x / 1.5);
  return (x, y, q) => {
    const r = hypot(x, y), angle = Math.atan2(y, x), moon = hypot(x - x0, y - x0 * 0.12);
    const rays = 1 + 1.3 * cos(12 * angle) ** 6 + 0.7 * sin(5 * angle) ** 2;
    const sky = mix(dark, m, (total ? 0.9 : 0.32) * Math.exp(-abs(r - 6.8) / (total ? rays : 0.85)));
    if (total && hypot(x - 4.9, y - 4.8) < 1.6) return glow(l);
    if (r > 8 && star(w - abs(x), y, 2.1)) return l;
    if (r > 9 && abs(q.v) > 0.72 && (q.col * 17 + q.row * 7) % 53 === 0) return m;
    if (total) return mix(sky, l, soft(0.85 - abs(r - 6.7)));
    return mix(sky, mix(l, m, clip((r - 4) / 3) * 0.65), soft(min(6.8 - r, moon - 6.8)));
  };
}

// 翅根先转，长羽毛慢半拍。远翼从背后探出来。
function dove({ a, size, ink: [d, m, l] }) {
  const wing = (tone, off) => {
    const u = a - off, b = cos(u), c = cos(u - 0.54), s = sin(u), f = off ? 3 : 0;
    return fill(tone, [1, 0], [1 + f, b * 4], [f - 1.4, b * 6 + c * 1.4], [f - 6 + s, b * 4 + 5 * c],
      [f - 4, b * 4 + c * 2], [f - 7, b * 4 + c * 3], [f - 5, b * 4], [-3.2, b * 2], [-2.5, 0]);
  };
  const bird = brush(size, [d, m, l, mix(l, m, 0.54)], [
    wing(1, 0.45), fill(3, [-2, 0], [-8, 1], [-9, -1.8], [-8, -3], [-3, -1.5]),
    fill(2, [-6, -1], [-2, 1.1], [2, 1], [5, 3.6], [7, 3.1], [7.3, 1.1], [5.5, -0.9], [3, -2], [0, -2.3]),
    fill(1, [7, 3.1], [9.6, 1.7], [7, 1.4]), oval(0, 6, 2.3, 0.82), wing(2, 0),
  ]);
  return (x, y, q) => {
    const cloud = loop(q.col / 30 + 0.19 * q.row);
    const sky = abs(y) > 4 && cloud < 0.38 && (q.row + 60) % 6 === 0 ? mix(d, m, 0.52) : d;
    return bird(x, y + 1.1 * cos(a) - 0.75 * sin(a), sky);
  };
}

// 象鼻卷向头顶时，尾巴还在往回甩。左右脚错开半圈，远侧用浅墨。
function elephant({ a, size, h, w, ink: [d, m, l] }) {
  const curl = 4.4 + 4.4 * cos(a), walk = sin(2 * a) * 0.36;
  const legs = (side) => [-1, 1].flatMap((v) => {
    const p = a + v * 0.96 + side * PI, x = -2.5 + 4.3 * v, k = x + 2.2 * sin(p), y = -6 + 1.7 * max(0, cos(p)) - walk, c = side ? 3 : 0;
    return [pen(c, 2.8, [x, -1], [x + sin(p), -3.5], [k, y]), oval(c, k + 0.36, y, 1.7, 1.28)];
  });
  const body = brush(size, [d, m, l, mix(d, l, 0.29)], [
    pen(0, 1.05, [-7, 3], [-9, 1], [-10, -2], [-11 + sin(a), -3.4]), ...legs(1),
    oval(0, -2.7, 1.8, 6.5, 5.4), ...legs(0), oval(0, 3.8, 2.7, 4.1, 4.1),
    pen(0, 2.35, [6, 3.4], [7, 0.5 + 0.3 * curl], [8, -4.7 + curl], [10, -5.2 + 1.25 * curl], [11 + sin(a), -3.8 + 1.34 * curl]),
    fill(2, [4, 1], [6, 0], [8, 0.6], [6, -1.5], [4.5, -1.2]),
    fill(2, [-7, 6], [-6.4, 0], [-1.3, 0], [-0.3, 6.6], [-4, 7.3]),
    fill(1, [-6.7, 6.3], [-5.8, 1], [-2, 1], [-0.9, 6.7], [-4, 7.4]),
    oval(2, -4, 3.7, 1.12), oval(3, 1 + sin(a) * 0.65, 2.8, 2.2, 3.2), oval(2, 5, 3.2, 0.98)
  ]);
  return (x, y) => {
    if (h - abs(y) < 1.1) return m;
    if (y < -7.4) {
      if (h > 13 && star(x, y + (h + 7) * 0.5, 2.3)) return m;
      return y > -8.6 ? d : mix(l, m, 0.28);
    }
    if (y > 8.5 && star(w - abs(x), y - h * 0.64, 2.6)) return m;
    return body(x + 0.36, y - walk, l);
  };
}

// 一手触地，另一手接上。脚尖走大圆，手掌在片孔上一点就翻过去。
function tumble({ a, size, ink: [d, m, l], w, h }) {
  const phase = a + 0.09 * sin(2 * a), c = cos(phase), s = sin(phase), lines = [];
  for (const v of [-1, 1]) {
    const reach = 4.9 + v * s, leg = 4.5 - 1.6 * c;
    lines.push(pen(0, 1.95, [0, 1.8], [v * 3, 3.2], [v * (reach + 0.6), 6.65]),
      pen(0, 2.25, [0, -1.25], [v * leg * 0.55, -4], [v * leg, -6.1 + v * s]));
  }
  const body = brush(size, [d, m], [...lines, oval(0, 0, 5.35, 1.96), pen(1, 3.6, [0, 1.9], [0, -1.5])]);
  return (x, y, q) => {
    const edge = h - abs(y), sprocket = abs(edge - 1.13) < 0.61 && q.col % 5 < 3;
    const bg = edge < 2.1 ? sprocket ? l : d : w - abs(x) < 0.66 ? d : l;
    return body(1.04 * (c * x - s * y), 1.04 * (s * x + c * y), bg);
  };
}

// 阵雨。伞尖差不多不动，滑套升起来，伞骨把三片弧边拉平。
function rain({ a, size, ink: [d, m, l], pal }) {
  const open = 0.54 + 0.46 * cos(a), span = 2.15 + open * 6.66, drop = 10 - open * 3.6;
  const tilt = 0.35 * sin(a), c = cos(tilt), s = sin(tilt), blue = pal.real ? [69, 102, 125] : mix(d, m, 0.43);
  const handle = brush(size, [l, m], [pen(0, 1.48, [0, 8.4], [0, -6], [-1.8, -7.25], [-3.5, -6.9], [-3.8, -5.3])]);
  return (x, y, q) => {
    const u = x * c - y * s, v = y * c + x * s, z = abs(u / span);
    const dash = loop((q.col - q.row * 0.43) / 5) < 0.23 && loop((q.row + 0.7 * q.col) / 9) < 0.55;
    const sky = mix(d, blue, 0.6 - 0.4 * q.v);
    const bg = handle(u, v, dash ? mix(sky, l, 0.37) : sky);
    const top = 7 - drop * (1 - sqrt(max(0, 1 - z * z))), bottom = 7 - drop + (0.25 + 1.47 * open) * abs(cos(1.5 * PI * z));
    const inCanopy = clip((min(top - v, v - bottom, (1 - z) * span)) * size / 1.45 + 0.5);
    return mix(bg, z < 0.09 + 0.32 * sqrt(clip((7 - v) / drop)) ? l : m, inCanopy);
  };
}

// 玻璃吹成一体。沙漏快空才转半圈，下杯正好接上满满的上杯。
function glass({ t, size, w, h, ink: [d, m, l], pal }) {
  const p = loop(t + 0.728), amount = clip(p / 0.69), angle = PI * ease((p - 0.69) / 0.31);
  const c = cos(angle), s = sin(angle), wood = mix(d, m, 0.7), night = chosen(pal, d) ? d : shade(d, 0.58);
  return (x, y) => {
    const u = abs(x * c - y * s), v = x * s + y * c, b = abs(v), neck = 0.68 + min(4, b * 0.8);
    if (b < 8.8 && b > 6.85 && u < 7.35) return b > 8.02 ? l : m;
    if (abs(u - 6.1) < max(0.69, 0.87 / size) && b < 7.1) return wood;
    if (u < neck && b < 7) {
      if (u > neck - 1.25 || b > 6.1) return l;
      if (v > 0 ? v < 5.8 * sqrt(1 - amount) : 6.5 + v + u * 0.42 < 7 * amount) return m;
      if (u < max(0.53, 0.76 / size) && amount < 1) return glow(l);
      return mix(d, l, 0.26);
    }
    const edge = h - abs(y);
    if (edge < 0.68 || (h > 12 && star(x, edge - 2.83, 1.88)) || star(w - abs(x), y, 2.2)) return m;
    return night;
  };
}

// 用一次闪光截住飞溅。水面不断开，倒影随涟漪一圈圈往外跑。
function milk({ t, ink: [d, m, l], size, h }) {
  const p = loop(t + 0.52), f = clip((p - 0.36) / 0.64), kick = sin(PI * f);
  const cup = 2.7 + 6.3 * f, top = 10.64 * kick * (1 - f * 0.5), lines = [];
  // 这一滴的涟漪还在，下一滴已经长出来了。
  if (p < 0.39 || p > 0.81) {
    const stage = p > 0.81 ? p - 1 : p, k = ease((stage + 0.19) / 0.25);
    const fall = 6.16 - 11 * clip(stage / 0.39) ** 1.55;
    lines.push(oval(2, 0, fall, 3.15 * k, 3.42 * k), oval(2, 0.4, fall + 5.8, 1.2 * k));
  }
  if (top > 0.3) {
    lines.push(fill(2, [-cup, -5], [-cup - 0.6, top - 4], [-cup / 2, top * 0.38 - 4], [0, top * 0.36 - 4],
      [cup / 2, top * 0.38 - 4], [cup + 0.6, top - 4], [cup, -5]));
    for (const v of [-1, 1]) {
      lines.push(oval(2, v * (cup + 0.9), top - 3.6, 1.4 * kick));
      if (f > 0.13) lines.push(oval(2, v * (cup - 1.5), top + 3 * kick - 2, 1.48 * kick));
    }
    lines.push(oval(2, 0, 12.8 * kick - 5, 2.16 * kick));
    if (f > 0.4) lines.push(oval(2, 0, 4 * kick - 4, 2.15 * ease((f - 0.4) * 8), 4.4 * kick));
  }
  const splash = brush(size, [d, m, l], lines);
  return (x, y, q) => {
    const r = hypot(x, (y + 4.6) * 3.3), ripple = abs(r - (2 + 12 * f));
    if (y < -4.25) return (ripple < 1.55 && y < -5.4) || y < -h + 1.25 ? m : l;
    const sky = mix(d, m, 0.86 - 0.64 * q.v);
    return splash(x, y, sky);
  };
}

// 纸玩具的鲸背鼓起来，尾鳍压下去，水柱才窜出来。
function whale({ a, size, h, ink: [d, m, l], pal }) {
  const spray = clip(0.34 + 0.73 * cos(a)), fin = 2.65 - 2.92 * cos(a - 0.7), lift = 0.9 * cos(a) - 0.53;
  const sea = pal.real ? [28, 110, 148] : mix(m, d, 0.45), ink = [d, m, l, sea];
  const jet = (v) => pen(2, 1.84, [3, 1], [3 + 0.5 * v, 1 + spray * 4.4], [3 + 3.2 * v, 1 + spray * 6], [3 + 5.54 * v, 1 + spray * 4.1]);
  const body = brush(size, ink, [
    ...(!spray ? [] : [jet(1), jet(-1), oval(2, 3.3, 1 + spray * 8.6, spray)]),
    fill(0, [-6.7, -2], [-9.8, fin - 2.3], [-11, fin + 0.25], [-8.2, fin - 0.42], [-7.4, fin - 1.6], [-5.9, fin + 0.6], [-3.6, fin + 0.8], [-5.6, fin - 1.84]),
    fill(0, [-8.2, fin - 2.4], [-4.2, -1.5], [0.1, 1.43], [4.5, 2.15], [9.3, 1.5], [10.5, -1.6], [9.3, -4.8], [3, -6.4], [-3.6, -5.2], [-7.7, -2.9]),
    fill(2, [-1, -5], [4, -4.6], [9.8, -3.5], [9, -5], [4, -6.5]),
    oval(2, 6.63, -1.05, 0.94), fill(3, [0.6, -2.5], [-3.4, -3], [-2, -4.76], [2.12, -3.7]),
  ]);
  return (x, y, q) => {
    const ripple = sin(q.col * TAU / 12 - 0.2);
    if (y < -9.9 && (q.row + 60) % 5 === 0 && loop((q.col + q.row) / 12) < 0.48) return m;
    if (y > 10 && h - y > 2 && (q.row + 60) % 6 === 1 && loop((q.col - q.row) / 24) < 0.54) return mix(l, m, 0.42);
    if (y < -6.3 + 0.68 * ripple) return y > -7.4 + 0.68 * ripple ? l : sea;
    return body(x, y - lift, m);
  };
}

// 肥皂膜只在边缘积色。主泡破掉时，小泡还顺着斜线往上走。
function bubble({ t, a, size, w, h, ink: [d, m, l], pal }) {
  const p = loop(t + 0.65), drift = sin(a) * 0.91, bg = chosen(pal, d) ? d : shade(d, 0.57);
  const pink = pal.real ? [249, 121, 162] : mix(m, l, 0.42);
  const ball = (x, y, radius, under) => {
    const r = hypot(x, y), depth = radius - r;
    if (depth * size < -0.68) return under;
    if (radius > 4.8 && hypot(x - radius * 0.4, y + radius * 0.68) < 0.13 * radius) return l;
    if (radius > 3.1 && hypot(x + radius * 0.43, y - radius * 0.45) < 0.22 * radius) return glow(l);
    const bands = mix(m, pink, 0.5 + 0.5 * sin(2 * Math.atan2(y, x) + a));
    const rim = mix(bands, l, clip((-x + y) / radius) * 0.62);
    return mix(under, rim, clip(0.6 + depth * size) * (0.12 + 0.88 * clip(1.53 - depth * 0.68)));
  };
  const radius = 2.4 + 5.46 * ease(p / 0.65), y0 = 7.6 * p - 4.2;
  return (x, y) => {
    let c = ball(x - w + 3.65, y - 0.44 * h - 1.45 * sin(a), 3.14 - 0.56 * cos(a), bg);
    c = ball(x + 5.48, y + 5.12 + drift, 3.1 - sin(a), c);
    if (p < 0.8) return ball(x - drift, y - y0, radius, c);
    const r = hypot(x - drift, y - y0), at = Math.atan2(y - y0, x - drift);
    if (abs(r - (5.45 + 18 * (p - 0.8))) < 1.95 && sin(9 * at) > 0.38) return p < 0.9 ? l : pink;
    return star(x - drift, y - y0, 4.8 - 19 * (p - 0.8)) ? glow(l) : c;
  };
}

// 蓝晒。先抽出弯着的叶轴，小叶从根部起一对对展开，浅蓝留给后面那株。
function fern({ a, h, size, ink: [d, m, l] }) {
  const lines = [];
  function sprout(t, base, lean, tone, k, up = 1) {
    const open = 0.51 + 0.49 * cos(t), long = 10 + 9.1 * open, bend = lean + sin(t) * 0.18;
    const pt = (x, y) => [base + k * (x + y * bend + 0.008 * y * y), up * (-10 + k * y)], last = long - 4.2 + 3 * open;
    const curl = (1 - open) * 2.67;
    lines.push(pen(tone, 1.28, pt(0, 0), pt(0, last * 0.6), pt(0, last), pt(curl, last + curl), pt(2 * curl, last), pt(1.4 * curl, last - curl * 0.62)));
    for (let j = 0; j < 5; j++) {
      const y = 2.15 + 3.12 * j, len = (6.65 - 0.17 * j * j) * ease((last - y) / 4.2);
      if (len < 0.7) continue;
      for (const side of [-1, 1]) {
        const z = len * side, b = y + 0.54 * side;
        lines.push(fill(tone, pt(0, b), pt(z * 0.51, b + 2.62), pt(z, b + 3.38), pt(z * 0.67, b + 0.98)));
      }
    }
  }
  sprout(a + PI, 3.35, -0.21, 1, 0.91, -1);
  sprout(a, -2.98, -0.12, 2, 1);
  const print = brush(size, [d, m, l], lines), rows = max(1, Math.round(h / 10));
  return (x, y) => print(x, 20 * loop((y / h + 1) * rows / 2) - 10, d);
}

export default {
  zowhale: reel('鲸喷水', [6, 14], 12.2, whale, { most: 16, hues: hues([35, 72, 102], [17, 27, 46], [82, 185, 202], [255, 249, 219]) }),
  zobubble: reel('吹泡泡', [8, 16], 10.4, bubble, { hues: hues([73, 96, 146], [19, 21, 57], [57, 202, 223], [255, 251, 237]) }),
  zofern: reel('蕨叶卷舒', [8, 17], 10.85, fern, { hues: hues([70, 116, 171], [14, 53, 120], [76, 153, 203], [236, 244, 229]) }),
  zorain: reel('阵雨开伞', [9, 17], 9.9, rain, { hues: hues([69, 75, 84], [21, 32, 48], [208, 146, 61], [255, 237, 190]) }),
  zoglass: reel('翻沙漏', [9, 18], 10.9, glass, { hues: hues([183, 123, 65], [51, 29, 32], [220, 145, 50], [255, 240, 200]) }),
  zomilk: reel('牛奶飞溅', [8, 17], 10.3, milk, { hues: hues([176, 46, 31], [75, 12, 24], [222, 46, 30], [255, 247, 229]) }),
  zoeclipse: reel('日全食', [8, 18], 9.8, eclipse),
  zodove: reel('白鸽振翅', [7, 15], 10.2, dove),
  zoelephant: reel('大象散步', [6, 13], 12.7, elephant, { most: 17, back: (pal) => inks(pal)[2] }),
  zotumble: reel('侧手翻', [7, 15], 10, tumble),
};
