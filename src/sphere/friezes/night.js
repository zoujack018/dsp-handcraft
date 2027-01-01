// 夜里绕恒星一周的灯。光晕画进壳里，只有芯子用超亮档。
import { baseOf, byLight, chosen, light } from '../colors.js';
import { slab } from '../frieze.js';
import { dice, range } from '../kit.js';
import { cover, glow, mix, shade, sketch } from '../paint.js';

const { abs, min, max, round, floor, cos, sin, hypot, sqrt, exp, PI } = Math, TAU = 2 * PI;
const mod = (x, m) => ((x % m) + m) % m, clamp = (v) => max(0, min(1, v));
const fleck = (i, j) => mod(sin(17.13 * i + 53.29 * j + 1.73) * 43758.5, 1);
// 有些配色里连最深那档都很亮。只压暗底色，玩家自己挑的颜色照用。
const night = (p) => {
  const [d] = byLight(p), k = light(byLight(baseOf(p))[0]);
  return chosen(p, d) ? d : shade(d, min(1, 23 / k));
};
const band = (name, fit, most, look, hues) => ({ name, fit, most, make: slab, back: night, look, ...(hues && { hues }) });

// 又窄又疏时，一格里多排几个。月相和圆周率接着往下数，绕完一圈才从头开始。
const group = (draw, ratio) => (p, { n, wide, half }) => {
  const k = max(1, round(wide / max(18, half * ratio))), size = wide / k;
  const paint = draw(p, { n: n * k, half, wide: size });
  if (k === 1) return paint;
  return (q) => {
    const j = round(q.x / size), x = q.x - j * size;
    return paint({ ...q, x, u: x / size + 0.5, i: mod(q.i * k + j, n * k) });
  };
};
// 量到折线的距离，竖得再陡也不会断。
const stroke = (points) => {
  const lines = points.slice(1).map(([x, y], i) => {
    const [a, b] = points[i], u = x - a, v = y - b;
    return [a, b, u, v, u * u + v * v || 1];
  });
  return (x, y) => {
    let d = Infinity;
    for (const [a, b, u, v, l] of lines) {
      const s = x - a, t = y - b, k = clamp((s * u + t * v) / l);
      d = min(d, (s - k * u) ** 2 + (t - k * v) ** 2);
    }
    return sqrt(d);
  };
};

// 一周正好一个月。明暗交界是半椭圆，没照到的那半边也留一线地照。
function phases(p, { n, half, wide }) {
  const [, m, l] = byLight(p), sky = night(p), R = min(half * 0.75, wide * 0.408);
  return ({ i, x, lat, row, col, edge }) => {
    const a = TAU * (i - round(n / 4)) / n, d = hypot(x, lat), glitter = fleck(col, row);
    if (d > R + 2 && edge && glitter > 0.993) return glow(l);
    const bg = d > R + 2 && edge && glitter > 0.974 ? mix(sky, l, 0.3 + 20 * (glitter - 0.974)) : sky;
    if (d > R + 1) return mix(bg, m, exp((R - d) / 2) * (0.18 + 0.13 * cos(a)));
    const chord = sqrt(max(0, R * R - lat * lat)), sun = cover((sin(a) > 0 ? x : -x) - chord * cos(a));
    const earth = mix(sky, m, 0.08 + 0.48 * exp((d - R) / 1.7));
    return mix(bg, mix(earth, mix(m, l, 0.89 + 0.11 * d / R), sun), cover(d - R));
  };
}

// 小波、尖峰、宽波之间留一段平线。峰顶最亮。
function pulse(p, { wide, half }) {
  const [, m, l] = byLight(p), bg = night(p), h = half / 1.5, w = wide / 1.5;
  const a = min(w, h * 3.5), b = min(h, w * 0.69), pen = max(0.57, min(a, b) * 0.048);
  const trace = stroke([[-w / 2, 0], [-0.39 * a, 0], [-0.31 * a, 0.2 * b], [-0.24 * a, 0], [-0.14 * a, 0],
    [-0.085 * a, -0.16 * b], [0, b], [0.09 * a, -0.5 * b], [0.16 * a, 0], [0.22 * a, 0], [0.32 * a, 0.27 * b], [0.42 * a, 0], [w / 2, 0]]);
  return ({ x, row, col }) => {
    const d = trace(x / 1.5, row + round(b * 0.2)), shine = exp(-abs(x) / (wide * 0.22));
    const grid = mix(bg, m, row % 5 && col % 5 ? 0 : 0.155), core = mix(m, l, 0.15 + shine * 0.85);
    if (d < pen && shine > 0.26) return glow(core);
    return mix(mix(grid, m, exp(-d * 0.85) * 0.49), core, cover(d - pen, 1));
  };
}

// 列车一厢一格，金线到车门就停。帘子只合上一半，车内的光才有深浅。
function sleepers(p, { wide, half }) {
  const [blue, gold, lit] = byLight(p), black = shade(night(p), 0.36);
  const w = wide / 1.5, h = min(half / 1.5, w * 0.45), radius = max(1.15, h * 0.157);
  const end = w / 2 - 1, door = max(2, h * 0.35), span = end - door;
  const count = max(3, round(2 * span / max(4, h * 0.51))), step = 2 * span / count;
  return ({ i, x, row, col }) => {
    const a = x / 1.5, b = row + 0.5, z = abs(a), y = b / h;
    if (abs(b + h * 0.9) < 0.5) return mix(blue, gold, 0.68);
    if (y < -0.57) {
      const wheel = hypot(abs(z - end * 0.67) - radius * 1.25, b + h * 0.72);
      if (wheel <= radius) return mix(black, gold, wheel / radius * 0.7);
      return y > -0.7 && z < end * 0.82 ? mix(blue, black, 0.5) : black;
    }
    if (z > end) return y < -0.24 || y > 0.53 ? black : mix(blue, black, col % 2 ? 0.78 : 0.54);
    if (y > 0.69) return y < 0.88 ? mix(blue, lit, 0.32) : black;
    if (abs(b + 0.46 * h) < 0.5 || abs(b - 0.61 * h) < 0.5) return gold;
    if (z >= span) return abs(z - 0.5 * (span + end)) < door * 0.23 && y > 0 && y < 0.42 ? gold : mix(blue, black, 0.55);
    const j = floor((a + span) / step), u = mod(a + span, step) / step, s = abs(u - 0.5), v = (y + 0.165) / 0.64;
    const luck = fleck(i + 3, j * 3);
    if (v <= 0 || v >= 1 || s > 0.5 - 0.66 / step) return y < -0.23 && y > -0.34 && z < 0.31 * span ? gold : blue;
    if (luck < 0.135) return mix(black, blue, 0.5 + 0.45 * v);
    if ((luck > 0.82 && v > 0.34) || s > 0.39 - 0.26 * v ** 3) return mix(blue, gold, 0.56);
    if (v > 0.28 && v < 0.75 && s < 0.2) return glow(lit);
    return mix(gold, lit, 0.48 + 0.52 * v);
  };
}

// 竹骨沿着灯肚弯。每隔一盏挂低一点，穗子垂到同一个方向。
function silk(p, { half, wide }) {
  const [, red, gold] = byLight(p), bg = night(p), w = min(half * 0.71, wide * 0.419), h = w * 0.79;
  const amber = p.real ? [255, 101, 22] : mix(red, gold, 0.51);
  return ({ i, x, lat, col, row }) => {
    const y = lat - (i % 2 ? -0.02 : 0.245) * half, a = abs(x), b = abs(y), v = y / h;
    const r = hypot(a / w, v), wire = a < 0.8;
    if (b > 0.84 * h && b < h + 1.12 && a < 0.43 * w) return b > h * 0.94 ? gold : shade(red, 0.54);
    if (r < 1) {
      const u = x / (w * sqrt(1 - v * v)), rib = cos(12 * Math.asin(u));
      if (r < 0.29 && rib > -0.35) return glow(amber);
      return mix(mix(shade(red, 0.48), red, 1.16 - r + 0.48 * rib), gold, (1 - r) ** 1.23 * (0.74 + 0.26 * rib));
    }
    if (y > h && wire) return gold;
    if (y < -h) {
      const t = -y - h;
      if (t < 2 && wire) return gold;
      if (t < 0.67 * w && abs(x - t * 0.22) < max(1, w * 0.13)) return col % 2 ? amber : red;
    }
    return mix(bg, red, exp(-r * 2) + (fleck(col, row) > 0.98 ? 0.6 : 0));
  };
}

// 远岸一盏灯对应水里一长串碎金。星星换个间距，免得天上地下排成一列。
function rhone(p, { n, half, wide }) {
  const [base, blue, lemon] = byLight(p), ink = p.real ? base : night(p), orange = p.real ? [255, 142, 34] : mix(blue, lemon, 0.62);
  const coal = shade(ink, 0.38), step = 360 / round(n * 0.86), R = min(half * 0.249, step * 0.22);
  return ({ i, row, col, v, lat, lon, x }) => {
    const t = lon * TAU / 360, h = 0.07 + 0.048 * sin(3 * t) + 0.035 * cos(7 * t);
    const water = h - v, jitter = fleck(i, row), texture = fleck(floor(col / 2), row);
    const lamp = x + (fleck(i, n) - 0.5) * wide * 0.47, d = hypot(lamp, (water + 0.08) * half);
    if (d < max(1.11, half * 0.078)) return glow(lemon);
    if (water < 0) {
      const k = mod(round((lon - 124) / step), round(n * 0.86)), a = mod(lon - 124 + step / 2, step) - step / 2;
      const u = a + (fleck(k, 5) - 0.5) * step * 0.53, b = lat - half * (0.38 + 0.36 * fleck(k, 6));
      const z = hypot(u, b), ray = min(abs(u), abs(b), abs(abs(u) - abs(b)) + z * 0.27);
      if (z < max(0.99, R * 0.47)) return glow(lemon);
      const disk = exp(-z / R) * (0.45 + 0.44 * texture) + cover(ray - 0.57) * cover(z - 1.24 * R) * 0.54;
      const sky = mix(ink, blue, 1.04 - v * 0.88 + texture * 0.29);
      const shore = water > -0.066 - 0.1 * fleck(floor(col / 2), 4) ? coal : mix(sky, lemon, fleck(col, row) > 0.955 ? max(disk, 0.53) : disk);
      return mix(shore, orange, exp(-d / 2.4));
    }
    const shimmer = jitter * 0.44 + 0.56 * texture, width = (0.085 + 0.15 * water) * min(36, wide);
    const stroke = abs(lamp + width * (jitter - 0.5) * 2.7) / width;
    const river = mix(ink, blue, 0.48 * texture + 0.16 * (1 - water));
    const bars = clamp(1.56 - stroke) * (row % 2 ? 0.67 + 0.33 * shimmer : 0.26 + 0.57 * jitter);
    const surface = mix(river, mix(orange, lemon, shimmer), bars * clamp(2.85 - water * 2.5));
    // 近处的小船只留黑影，剪断一两道灯影。
    const dx = mod(lon - 155 + 60, 120) - 60, y = lat + half * 0.69, size = min(half, 18);
    if ((abs(dx) < size * 0.79 + y * 0.96 && y <= 0.1 * size && y > -0.17 * size) ||
        (abs(dx + 0.13 * size + y * 0.15) < 0.8 && y > 0 && y < size * 0.61)) return coal;
    return surface;
  };
}

// 极光亮在下缘。两幅光幕高低错落，错开的地方才露出另一幅的暖色。
function polar(p, { n, half }) {
  const [, green, lime] = byLight(p), dark = night(p), rose = p.real ? [227, 74, 55] : mix(dark, lime, 0.74);
  const sea = p.real ? [54, 92, 119] : mix(dark, green, 0.36);
  return ({ lon, v, row, col, lat }) => {
    const t = (lon - 124) * TAU / 360, a = t * n + 0.8 * cos(3 * t);
    const lit = (y, back) => {
      const u = a * 0.5 + sin(t * n) * 0.26 + y * 0.11;
      const hem = -0.025 + 0.39 * sin(2 * u) + 0.13 * cos(4 * u + 0.4) + 0.1 * sin(3 * t);
      const d = y - hem, red = y - 0.26 + 0.42 * sin(t * (n - 1) + 0.3);
      const pleat = 0.48 + 0.56 * fleck(col, 7) + 0.16 * sin(9 * a);
      const warm = exp(-abs(red) * (red > 0 ? 2.8 : 13)) * (0.57 + 0.48 * cos(t * 2)) * pleat;
      const top = mix(back, rose, warm), fall = exp(-abs(d) * (d > 0 ? 1.94 : 18));
      const c = mix(green, lime, 0.91 * exp(-abs(d) * 7) + 0.2 * cos(5 * t));
      const glowAt = fall * (pleat + 0.44) * (1.04 + 0.25 * sin(3 * t));
      return abs(d) * half < 0.83 && glowAt > 0.88 ? glow(c) : mix(top, c, glowAt);
    };
    const horizon = -0.66 + 0.034 * sin(17 * t) + 0.05 * fleck(col, 2);
    if (v < horizon) {
      const ice = fleck(floor(col / 4), row), reflection = lit(-1.25 - v, sea);
      return mix(dark, reflection, 0.21 + 0.69 * ice);
    }
    const bg = mix(dark, sea, 0.36 - v * 0.41 + 0.1 * fleck(col, row));
    const sky = lit(v, fleck(col, row) > 0.981 ? mix(bg, lime, 0.58) : bg);
    // 困在浮冰里的帆船把天空衬得更高。
    const x = mod(lon - 120 + 90, 180) - 90, s = min(half, 25), y = lat + 0.59 * half;
    if (abs(x - 0.02 * s) < 0.88 && abs(y - 0.082 * s) < 1.07) return glow(lime);
    if ((y < 0.089 * s && abs(x) < 0.58 * s + y * 1.2) ||
        (abs(abs(x) - 0.23 * s) < 0.79 && y < (x < 0 ? 0.58 : 0.47) * s) || (abs(x + 0.23 * s) < s * 0.21 && abs(y - 0.394 * s) < 0.79)) return shade(dark, 0.39);
    return sky;
  };
}

// 从同一片天顶放射出去，长短不齐。越近地面，流星越亮，底下只剪出一带树梢。
function leonids(p, { n, half }) {
  const [, m, l] = byLight(p), bg = night(p), r = dice(7801 + n);
  const stars = range(n * 3, (i) => {
    const big = i % 3 === 0, x = (i + r.num(-0.34, 0.34)) * 120 / n, y = half * r.num(big ? -0.5 : -0.28, big ? 0.16 : 0.86);
    const dx = (mod(x - 56 + 90, 180) - 90) * min(1, half / 27), dy = y - half * 1.87;
    const k = r.num(0.84, 1.39) * (half + 3) * (big ? 1.89 : 1.03) / hypot(dx, dy);
    return { x, y, big, u: dx * k, v: dy * k };
  });
  return ({ lon, lat, col, row, v }) => {
    const a = lon - 124, sky = mix(bg, m, 0.03 + 0.43 * (1 - v) ** 2 / 4);
    const ground = -0.86 + 0.055 * sin(a * TAU / 72), tree = floor(col / 5), h = 0.08 + fleck(tree, 7) ** 1.6 * 0.32;
    if (v < ground + h * (1 - abs(col % 5 - 2) * 0.42)) return shade(bg, 0.38);
    let bright = 0;
    for (const s of stars) {
      const x = mod(a - s.x + 180, 360) - 180, y = lat - s.y, t = clamp(-(x * s.u + y * s.v) / (s.u ** 2 + s.v ** 2));
      const d = hypot(x + t * s.u, y + t * s.v), head = hypot(x, y);
      if (head < (s.big ? max(1.35, half * 0.083) : 0.87)) return glow(l);
      const trail = cover(d - (s.big ? max(1.25, half * 0.061) : 0.77) * (1 - t)) * (1 - t);
      bright = max(bright, trail + (s.big ? 0.62 : 0.21) * exp(-head / 3.3));
    }
    const dot = fleck(col, row);
    return mix(dot > 0.965 ? mix(sky, l, 0.48) : sky, mix(m, l, bright), min(1, bright * 1.53));
  };
}

// 狐火照着嘴尖，尾巴往回兜。前后脚换着迈，远处还有一行火从林子里走来。
const fox = [1, -1].map((step) => sketch([
  { tone: 1, p: [[-5, -1], [-7, 2], [-9, 5.5], [-13.2, 7], [-12.4, 5], [-12, 1], [-9, -2.25], [-5, -3]] },
  { tone: 0, p: [[-5, -2], [-5, -4], [-6 - step, -6], [-5 - step, -7]], wide: 1.65 },
  { tone: 0, p: [[3, -2], [3 - step, -4], [4 - 2 * step, -7]], wide: 1.54 },
  { tone: 1, p: [[-4, -2], [-2.4, -4], [-2.8 + step, -6.6], [-1.9 + step, -7]], wide: 1.65 },
  { tone: 1, p: [[4, -2], [4 + step, -4], [5 + 2 * step, -6]], wide: 1.6 },
  { tone: 1, p: [[-6, -3], [-6, 0], [-4, 1], [1, 1], [3.6, 3], [3.8, 7.35], [5.8, 4.7], [7.5, 6.68], [7.9, 3.7], [11.4, 2.25], [8, 1], [6, 0.7], [4, -3], [1, -3.6], [-2, -3], [-4, -4]] },
  { tone: 2, p: [[6.27, 3.04], [7.3, 3.2]], wide: 1.48 }, { tone: 2, p: [[10.6, 2.3], [11, 2.3]], wide: 1.42 },
]));
function foxfire(p, { half, wide }) {
  const [, flame, fur] = byLight(p), dark = night(p), field = p.real ? [69, 85, 77] : mix(dark, flame, 0.36);
  const k = min(half / 9, wide / 29), colors = [mix(field, fur, 0.38), fur, dark];
  return ({ i, lat, x, v, col, row, lon }) => {
    const a = x / k, y = lat / k, b = y - (i % 2 ? 5.6 : 4.84), u = a - 11.18 + 0.44 * b;
    const edge = sin(lon * TAU / 120) * 0.13, dots = fleck(col, row);
    const trees = v < 0.45 + edge + fleck(col, 6) * 0.27;
    let bg = mix(dark, field, trees ? 0.15 - 0.29 * v : 0.86 - 0.38 * v);
    if (v < edge - 0.21) bg = mix(dark, field, 0.27 + 0.16 * dots - v * 0.27);
    else if (dots > 0.977) bg = mix(bg, fur, 0.49);
    if (abs((v - edge) * half - 0.5) < 0.85 && col % 5 === 1) bg = mix(dark, flame, 0.84);
    const z = hypot(u, b * 0.8);
    if (z < 1.82 - 0.26 * b || (b > 0 && b < 3.43 && abs(u) < 0.55)) return z < 1.22 ? glow(mix(flame, fur, 0.61)) : flame;
    bg = mix(bg, flame, exp(-z * 0.57) * 0.78);
    return fox[i % 2](a, y, bg, colors);
  };
}

// 钓竿的亮头正对着下一条鱼的尾巴。牙齿前后错开，不把嘴画成一排白线。
const angler = sketch([
  { tone: 0, p: [[-7, -2], [-13, 1], [-13, -2], [-14, -6], [-8, -4]] },
  { tone: 0, p: [[-9, -1], [-7, 4], [-3, 3], [-3, 0]] },
  { tone: 0, p: [[-7, -4], [-6, -7], [-2, -8], [-1, -4]] },
  { tone: 1, p: [[-9, -2], [-6, 0], [-2, 3], [3, 4], [7, 3], [10, 1], [8, -3], [10, -5], [6, -7], [0, -8], [-5, -6], [-7, -4]] },
  { tone: 0, p: [[-2, 0], [-6, -2], [-6, -4], [-3, -4]] },
]);
const rod = stroke([[0, 3.1], [1, 5.9], [3.6, 7.8], [8.4, 8.1], [11.8, 7.2], [13.1, 5]]);
function lure(p, { half, wide }) {
  const [, m, l] = byLight(p), sea = night(p), k = min(half / 10, wide / 32);
  const fin = mix(sea, m, 0.72), colors = [fin, mix(m, l, 0.24)], black = shade(sea, 0.21);
  return ({ i, lat, x, v, col, row }) => {
    const a = x / k, b = lat / k - (i % 2 ? 0.72 : -0.55), dust = fleck(col, row);
    const z = hypot(a - 13, b - 4.1), eye = hypot(a - 3.1, b - 1.58);
    if (z < max(1.69, 1.1 / k)) return glow(l);
    if (eye < 2.04) return mix(mix(black, l, cover(0.87 - eye, 0.6)), sea, cover(1.64 - eye, 0.72));
    const top = -3 + (a - 0.5) * 0.46, bottom = -3 - (a - 0.5) * 0.34;
    if (a > 0.5 && a < 10.1 && b < top && b > bottom) {
      const gap = abs(mod(a, 2.8) - 1.4);
      const tip = min(top - b - 2.23 + 2.92 * gap, b - bottom - 2.42 + 3.04 * (1.4 - gap));
      return mix(black, l, a > 3.54 ? cover(tip, 1.16) : 0);
    }
    if (rod(a, b) < max(0.52, 0.8 / k)) return mix(m, l, 0.54);
    const water = mix(sea, m, dust > 0.978 ? 0.57 : 0.07 + 0.066 * v);
    const c = angler(a, b, water, colors);
    return mix(c, l, 0.84 * exp(-z / 3.3));
  };
}

// 从上空看跑道，机身横穿中线。机翼两端各亮一盏灯，机影向后偏几格。
const jet = sketch([
  ...[-1, 1].flatMap((v) => [
    { tone: 0, p: [[-2, 2], [-2, 4]].map(([a, b]) => [a, b * v]), wide: 1.5 },
    { tone: 1, p: [[3.7, 0.3], [-0.5, 5], [-3.7, 8.9], [-4.8, 9.1], [-3, 4], [-2.2, 1.1], [-3, 0]].map(([a, b]) => [a, b * v]) },
    { tone: 1, p: [[-6, 0], [-9.6, 4], [-10.3, 3.4], [-9.4, 0]].map(([a, b]) => [a, b * v]) },
  ]),
  { tone: 2, p: [[-10, 0], [-5, 1.25], [7, 1.25], [10.8, 0], [7, -1.25], [-5, -1.25]] },
  { tone: 3, p: [[7, -0.84], [7.5, 0], [7, 0.84]], wide: 1.09 },
]);
function runway(p, { half, wide }) {
  const [ground, red, white] = byLight(p), bg = night(p), k = min(half / 12, wide / 34);
  const green = p.real ? [55, 241, 173] : mix(ground, white, 0.68), grey = mix(bg, white, 0.42);
  const plane = [red, mix(grey, white, 0.79), white, ground], shadow = [bg, bg, bg, bg];
  return ({ x, lat, row, u, edge }) => {
    const a = x / k, b = lat / k, end = min(u, 1 - u) * wide / 1.5, v = abs(row + 0.5);
    const lane = u * round(wide / 6), point = mod(lane, 1) < 0.31;
    if ((edge === 0 || (half > 24 && edge === 1)) && point) return glow(u < 0.25 ? green : u > 0.73 ? red : white);
    if (hypot(a + 4.3, abs(b) - 8.8) < 0.9 / k + 0.38) return glow(b > 0 ? red : green);
    let c = mix(bg, white, edge === 1 ? 0.17 : 0.05);
    if ((row === 0 && mod(lane, 2) < 1.21) || (end < 3.7 && v > 1 && floor(v) % 2 && edge > 1)) c = grey;
    if (end < 1.03 && edge > 0) c = u < 0.5 ? green : red;
    if (abs(a) > 14 || abs(b) > 11) return c;
    return jet(a, b, jet(a + 1.5, b + 1.2, c, shadow), plane);
  };
}

export default {
  nifox: band('狐火', [5, 9], 12, group(foxfire, 3.45), { line: [127, 132, 115], tones: [[14, 20, 34], [253, 92, 34], [246, 224, 179]] }),
  nilure: band('鮟鱇提灯', [5, 9], 12, group(lure, 3.55)),
  nijet: band('夜航跑道', [5, 9], 12, group(runway, 3.8), { line: [109, 135, 153], tones: [[21, 34, 49], [248, 62, 43], [228, 242, 252]] }),
  nirhone: band('罗纳河星夜', [10, 19], 30, group(rhone, 2.1), { line: [83, 123, 148], tones: [[13, 34, 78], [37, 107, 169], [255, 225, 103]] }),
  nipolar: band('北极光', [4, 9], 16, polar, { line: [66, 102, 118], tones: [[13, 21, 38], [69, 200, 152], [241, 241, 152]] }),
  nishower: band('流星雨', [8, 16], 30, leonids),
  niexpress: band('夜行列车', [5, 9], 12, sleepers, { line: [174, 139, 77], tones: [[20, 46, 93], [216, 145, 56], [255, 230, 156]] }),
  nisilk: band('红纱灯', [9, 17], 24, group(silk, 1.95), { line: [210, 132, 58], tones: [[35, 9, 26], [231, 27, 21], [255, 209, 68]] }),
  niphases: band('月有圆缺', [9, 18], 30, group(phases, 1.95)),
  nipulse: band('心电图', [8, 13], 18, pulse),
};
