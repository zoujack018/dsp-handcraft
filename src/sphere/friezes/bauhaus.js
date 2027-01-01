// 一幅搪瓷画做三个尺寸。让黑竖条跟着画板一起缩，两幅之间只留一根细线。
import { baseOf, byLight, chosen, light } from '../colors.js';
import { slab, tile } from '../frieze.js';
import { glow, mix, shade } from '../paint.js';

const { abs, cos, sin, min, max, round, hypot, PI } = Math;
function inks(pal) {
  if (pal.real) return byLight(pal);
  const levels = byLight(baseOf(pal)).map(light);
  return byLight(pal).map((c, i) => {
    const k = levels[i], v = [min(k, 49), max(107, min(158, k)), max(212, k)][i];
    if (chosen(pal, c) || k === v) return c;
    return k > v ? shade(c, v / k) : mix(c, [255, 255, 255], (v - k) / (255 - k));
  });
}
const scale = (i) => [1, 0.79, 0.61][i % 3];
const width = (i, half, wide) => min(wide - 4.8, max(15, 1.48 * half)) * scale(i);
const phone = {
  name: '电话画', fit: [9, 18], every: 3, most: 21,
  hues: { line: [39, 36, 30], tones: [[26, 24, 24], [192, 45, 28], [246, 241, 222]] },
  make: tile(({ s, P, quad, n, i, half }) => {
    const h = scale(i), w = 360 / n, m = Math.ceil(width(i, half, w) / 23);
    const edge = (j, k) => 0.5 + (k - 0.5) * width(j, half, w) / w;
    const point = (x) => s.node(P([0, x]));
    for (let k = 0; k < m; k++) {
      const a = edge(i, k / m), b = edge(i, (k + 1) / m);
      if (half * h > 20) {
        quad(-h, -h / 2, a, b, 2); quad(-h / 2, 0, a, b, 2);
        quad(0, h / 2, a, b, 2); quad(h / 2, h, a, b, 2);
      } else { quad(-h, 0, a, b, 2); quad(0, h, a, b, 2); }
    }
    s.line(point(edge(i, 1)), point(1 + edge(i + 1, 0)), { color: 'line' });
  }, null),
  look(pal, { half, wide }) {
    const [d, m, l] = inks(pal), yellow = pal.real ? [233, 168, 46] : mix(m, l, 0.5);
    return (q) => {
      const w = width(q.i, half, wide), h = half * scale(q.i);
      const x = q.x / w, y = q.lat / h;
      if (abs(x + 0.285) < max(0.102, 0.78 / w)) return d;
      if (abs(y - 0.4) < max(0.09, 0.79 / h) && abs(x - 0.106) < 0.26) return yellow;
      if (abs(x - 0.16) < max(0.054, 0.77 / w) && abs(y - 0.43) < 0.31) return d;
      if (abs(y + 0.35) < max(0.11, 0.76 / h) && abs(x - 0.08) < 0.271) return x < 0.17 ? m : yellow;
      if (abs(x - 0.12) < max(0.052, 0.78 / w) && abs(y + 0.4) < 0.35) return m;
      return l;
    };
  },
};

// 用半圆、直管和小圆片另拼一把壶。先把壶嘴转到位，再让茶水竖直落进杯里。
const tea = {
  name: '倒杯茶', fit: [6, 11], most: 14, make: slab,
  hues: { line: [43, 49, 52], tones: [[28, 34, 41], [151, 165, 169], [242, 239, 226]] },
  look(pal, { half, wide, n }) {
    const [d, m, l] = inks(pal), tea = pal.real ? [245, 157, 51] : mix(m, l, 0.54);
    // 带子很高又排得密，就上下各摆一排。最窄的几行把壶画得圆胖一点。
    const copies = max(1, round(wide / max(27, 3.3 * half))), w = wide / copies;
    const rows = half > 0.82 * w ? 2 : 1, h = half / rows, size = min(h / 9.9, w / 29);
    const dx = min(w / 29, size * (h < 11 ? 1.26 : 1.05));
    const shadow = mix(d, m, 0.42), light = mix(m, l, 0.5);
    return (q) => {
      const j = round(q.x / w), x = (q.x - j * w) / dx;
      const y = (q.lat - (rows === 1 ? 0 : q.lat < 0 ? -h : h)) / size;
      const k = cos(2 * PI * (q.i * copies + j) / (n * copies)) * (rows > 1 && q.lat < 0 ? -1 : 1), angle = 0.26 + 0.18 * k;
      const c = cos(angle), s = sin(angle), u = (x + 4) * c - (y - 2.5) * s, v = (x + 4) * s + (y - 2.5) * c;
      if (q.edge === 0 && half > 10) return shadow;
      // 把手留一个透气的半圆，壶腹上的三道反光随壶一起转。
      const rim = hypot(u + 5.1, v - 0.2);
      if (u < -5 && rim < 4.87 && rim > 3.01) return light;
      if (v <= 3.5 && v >= -5 && hypot(u, v - 0.6) < 6.2) {
        if (v > 1.94) return shadow;
        return u < -4.4 ? shadow : u < -2.2 ? light : u < 2.1 ? l : u < 4.4 ? m : light;
      }
      if (abs(u) < 5.9 && v >= 3.45 && v < 4.78) return light;
      if (hypot(u, v - 5.55) < 1.8) return tea;
      if (u > 4 && u < 11 && abs(v - u * 0.7 + 3.8) < 2.9 - 0.18 * u) return v < u * 0.7 - 3.8 ? m : l;
      const a = x - 7.2, b = y + 4.6;
      if (abs(a) < 4.1 && abs(b) < 0.82) return l;
      if (b < 0 && hypot(a, b) < 4) return a < -1.6 ? m : l;
      if (a > 3 && abs(hypot(a - 4, b + 1.4) - 1.55) < 0.72) return m;
      if (abs(a) < 5.8 && abs(b + 4.2) < 0.72) return tea;
      const top = 2.5 + 3.9 * c - 11 * s, drop = x - (11 * c + 3.9 * s - 4);
      if (abs(drop) < max(0.78 / dx, 0.88) && y < top + 0.5 && b > 0 && (k > -0.2 || abs(y - top + 2) < 1)) return glow(tea);
      if (abs(y + 9.6) < 0.8 && h > 10) return shadow;
      return d;
    };
  },
};
export default { bhem: phone, bhtea: tea };
