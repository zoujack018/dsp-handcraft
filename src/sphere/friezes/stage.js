// 舞裙。动的是整条带子，舞姿都预先排在上面。
import { FRONT } from '../frieze.js';
import { belt, innerOf, widest } from '../ribbon.js';
import { baseOf, byLight, chosen, light } from '../colors.js';
import { mix, shade, sketch } from '../paint.js';
import { range } from '../kit.js';

const { min, max, sin, cos, PI, floor, round } = Math;
const hues = (line, ...tones) => ({ line, tones });
function inks(p) {
  const [d, m, l] = byLight(p), [a, b, c] = byLight(baseOf(p)).map(light);
  const up = (v, k, t) => mix(v, [255, 255, 255], (t - k) / (255 - k || 1));
  return p.real ? [d, m, l] : [chosen(p, d) ? d : shade(d, min(1, 44 / a)),
    chosen(p, m) ? m : b > 160 ? shade(m, 160 / b) : up(m, b, 116),
    chosen(p, l) ? l : up(l, c, 212)];
}

// 手里的两根杆一高一低，裙边先到，裙里的几折慢一拍才翻过来。
function dance(t) {
  const a = sin(t), b = cos(t), x = -1.7 * a;
  const strokes = [{ p: [[0, -4], [2 - x, -8.6], [4 - x, -9]], wide: 1.7, tone: 2 }];
  for (const s of [-1, 1]) {
    const h = 3.9 + 1.8 * b + s * a * 4.6, u = 9 - s * b, tail = 7 + s * b * 2.5;
    const wing = [[s * x, 2.2], [5, h - 3.6], [u, h], [11, h - 3], [tail, -4], [tail + 1, -6], [2, -7.5], [-1, -5]];
    const sweep = (k) => wing.map(([u, v]) => [k * u * s + (1 - k) * x, k * v - (1 - k) * 3]);
    for (const [k, tone] of [[1, 1], [0.83, 3], [0.63, 4]]) strokes.push({ p: sweep(k), tone });
    strokes.push({ p: [[x, 2.1], [s * 5, h - 3.4], [s * u, h - 0.9]], tone: 2, wide: 1.25 });
  }
  strokes.push({ p: [[x - 2, 3.4], [x + 2, 3.4], [x, 0], [5, -3.6], [7, -6], [1, -5], [-6, -6], [-3, -3], [x - 1, 0]], tone: 2 },
    { p: [[x, 3], [x, 5.7]], wide: 1.45, tone: 3 },
    { p: [[x - 0.1, 5.6], [x + 0.6, 6.3]], wide: 3.1, tone: 2 });
  // 裙边相隔不到两格，放大了再描，免得两边都晕开。
  return sketch(strokes.map(({ p, tone, wide }) => ({ p: p.map(([u, v]) => [u * 4, v * 4]), tone, wide: wide && wide * 4 })));
}
const repeats = (wide, half) => max(1, round(wide / max(26, half * 3.4)));
const silk = {
  name: '火焰舞', fit: [5, 10], most: 14,
  // 一定让舞者站在一块壳的中间。两块拼得下也用三块，免得一根竖框穿过头顶。
  make(n, half) {
    const h = innerOf(half), count = n * repeats(360 / n, half);
    const parts = 360 / count <= widest(h) ? 1 : 360 / count <= 3 * widest(h) ? 3 : 5;
    return belt(h < half ? [-half, -h, h, half] : [-h, h], range(count * parts, (i) => FRONT + (i - 0.5) * 360 / (count * parts)));
  },
  hues: hues([59, 39, 57], [32, 22, 48], [244, 55, 78], [255, 238, 162]),
  look(p, { half, wide, n }) {
    const [d, m, l] = inks(p), copies = repeats(wide, half), k = min(half / 10, wide / (25 * copies));
    const dancers = range(n * copies, (i) => {
      const t = 2 * PI * i / (n * copies), hue = p.real ? mix(m, [94, 163, 205], (1 - cos(t)) / 2) : mix(m, l, (1 - cos(t)) / 5);
      return { draw: dance(t * 2 + (n % 3 === 0 ? 0.74 : n % 3 === 1 ? -1.19 : 0.16)), colors: [d, hue, l, mix(hue, l, 0.38), mix(hue, d, 0.6)] };
    });
    return ({ lat, i, u }) => {
      const f = (u - 0.5) * copies + 0.5, { draw, colors } = dancers[((i + n) * copies + floor(f)) % dancers.length];
      return draw((f - floor(f) - 0.5) * wide * 4 / copies / k, lat * 4 / k, d, colors);
    };
  },
};
export default { sgfuller: silk };
