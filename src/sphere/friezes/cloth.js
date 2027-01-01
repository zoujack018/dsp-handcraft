import { baseOf, byLight, chosen, light } from '../colors.js';
import { tile } from '../frieze.js';
import { mix, shade } from '../paint.js';

const { abs, min, max, floor, hypot } = Math;
const mod = (x, m) => x - m * floor(x / m);
function inks(p) {
  if (p.real) return byLight(p);
  const b = byLight(baseOf(p));
  return byLight(p).map((c, i) => {
    const v = light(b[i]), a = [0, 100, 213][i], z = [55, 155, 255][i];
    return chosen(p, c) ? c : v < a ? mix(c, [255, 255, 255], (a - v) / (255 - v)) : v > z ? shade(c, z / v) : c;
  });
}

// 纳斯卡的立体针织边。疏时一格多排几只，带子太窄时收起流苏。
function loom(n, half) {
  const count = Math.ceil(360 / n / min(40, max(32, 2.45 * half)));
  const fringe = half >= 11, low = fringe ? -half + max(4.6, half * 0.47) : -half;
  return { count, fringe, low, base: low + max(4.4, half * 0.34) };
}
const birds = {
  name: '彩鸟流苏', fit: [7, 13], most: 15,
  hues: { line: [53, 24, 44], tones: [[30, 41, 74], [187, 45, 46], [255, 190, 66]] },
  make: tile(({ n, half, P, s }) => {
    const { count, fringe, low, base } = loom(n, half);
    for (let j = 0; j < count; j++) {
      const point = ([x, y]) => P([y / half, (x + 0.5 + j) / count]);
      const face = (...p) => s.face(p.map(point), { color: 0, line: 'line', euler: true });
      const a = 0.24, y = (v) => base + (half - base) * v;
      for (const [l, r] of [[-0.5, -a], [-a, a], [a, 0.5]]) face([l, low], [r, low], [r, base], [l, base]);
      if (fringe) face([-a, low], [-a * 0.66, -half], [a * 0.66, -half], [a, low]);
      if (half < 13) face([-a, base], [a, base], [0.34, y(0.55)], [0, half], [-0.31, half], [-0.44, y(0.48)]);
      else {
        face([-a, base], [a, base], [0.34, y(0.55)], [0.08, y(0.55)], [-0.31, y(0.55)]);
        face([-0.31, y(0.55)], [0.08, y(0.55)], [0.04, half], [-0.23, half], [-0.456, y(0.75)]);
      }
    }
  }, null),
  look(p, { n, half }) {
    const [ink, red, gold] = inks(p), blue = p.real ? [30, 138, 160] : mix(ink, gold, 0.43), bone = p.real ? [255, 229, 163] : mix(gold, [255, 255, 255], 0.56);
    const { count, base, low } = loom(n, half);
    return (q) => {
      const i = q.u * count, j = (q.i * count + floor(i)) % 3, x = mod(i, 1) - 0.5, y = (q.lat - base) / (half - base);
      const coat = [red, blue, gold][j], wing = [gold, red, blue][j];
      if (q.lat < low) return abs(x) < 0.05 ? ink : x < 0 ? wing : coat;
      if (y < 0) return abs(q.lat - (base + low) / 2) < 0.88 ? abs(x) < 0.085 ? gold : ink : red;
      if (y > 0.52) {
        const eye = hypot(x + 0.13, y - 0.77);
        if (eye < 0.084) return ink;
        if (eye < 0.148) return bone;
        if (x < -0.28 && y < 0.84) return y > 0.69 ? gold : ink;
        return coat;
      }
      if (x > 0.21 && y < 0.4) return ink;
      const d = hypot((x - 0.09) / 0.27, (y - 0.32 - x * 0.46) / 0.16);
      return d < 0.48 ? ink : d < 1 ? wing : d < 1.32 ? ink : coat;
    };
  },
};
export default { tibirds: birds };
