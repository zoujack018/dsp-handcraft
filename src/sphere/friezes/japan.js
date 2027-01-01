// 先算实物有多宽。格子太稀时多放一件，太窄时把空处留给水和吊绳。
import { byLight, baseOf, chosen, light } from '../colors.js';
import { tile } from '../frieze.js';
import { mix, shade } from '../paint.js';

const { min, max, floor, cos, hypot } = Math;
const frac = x => x - floor(x);
const paper = [255, 255, 255];
function ink(p) {
  const [a, b, c] = byLight(p), [u, v, w] = byLight(baseOf(p)).map(light);
  if (p.real) return [a, b, c];
  return [chosen(p, a) ? a : shade(a, min(1, 49 / max(1, u))),
    chosen(p, b) ? b : v < 99 ? mix(b, paper, (99 - v) / (255 - v)) : shade(b, min(1, 161 / v)),
    chosen(p, c) ? c : mix(c, paper, max(0, 218 - w) / max(1, 255 - w))];
}
// 一格里重复了几次，画框和画面都照同一把尺。
function repeat(n, h, ratio, least, most) {
  const wide = 360 / n, m = Math.ceil(wide / min(most, max(least, h * ratio)) - 1e-6), w = wide / m;
  return { m, w, point: q => [w * (frac(q.u * m) - 0.5), q.i * m + floor(q.u * m)] };
}
function shape(measure, draw) {
  return tile(({ n, half, s, P }) => {
    const dim = measure(n, half), { m, w } = dim;
    for (let j = 0; j < m; j++) {
      const pt = ([x, y]) => P([y / half, (x / w + j + 0.5) / m]);
      const face = (...p) => s.face(p.map(pt), { color: 0, line: 'line', euler: true });
      const line = (a, b) => s.line(s.node(pt(a)), s.node(pt(b)), { euler: true, color: 'line' });
      draw({ ...dim, h: half, face, line });
    }
  }, null);
}

// 铃口下留空，绳子穿过正中。最窄时把长纸签收成一个小坠子。
function bells(n, h) {
  const group = repeat(n, h, 2.45, 30, 55), r = min(max(5.55, h * 0.72), group.w * 0.385, 17);
  const mouth = h - 1.52 * r, length = mouth + h, tag = max(2.6, 0.28 * r);
  return { ...group, r, mouth, tag, start: mouth - max(4.6, length * 0.27), tiny: length < 13 };
}
const bell = shape(bells, ({ w, h, r, mouth, tag, start, tiny, face, line }) => {
  line([0, h], [w, h]);
  for (const sign of [-1, 1]) {
    const x = sign * r;
    const curve = r < 9 ? [[x, h - r * 0.74]] : [[0.75 * x, h - 0.39 * r], [x, h - r * 0.94]];
    face([0, h], ...curve, [0.8 * x, mouth], [0, mouth]);
  }
  if (tiny) face([0, mouth], [tag, -h], [-tag, -h]);
  else {
    line([0, mouth], [0, start]);
    face([0, start], [tag, start - 4], [tag, -h], [-tag, -h], [-tag, start - 4]);
  }
});
function glass(p, { n, half }) {
  const { r, mouth, start, point } = bells(n, half), [a, b, c] = ink(p);
  const water = mix(a, c, 0.58);
  return q => {
    const [u, i] = point(q), x = u / r, y = (q.lat - mouth) / r;
    if (y < 0) return q.edge === 0 ? a : q.lat > start - 2 || (q.edge === 2 && half > 20) ? c : i % 2 ? a : b;
    if (y < 0.16) return a;
    if (x < -0.48 && y > 0.8 && y < 1.19) return mix(c, paper, 0.92);
    const z = x - 0.15, v = y - 0.73, d = hypot(z, v);
    if (d < 0.46 + 0.112 * cos(5 * Math.atan2(v, z))) return d < 0.15 ? c : i % 2 ? a : b;
    return mix(water, c, 0.97 - x * x - (y - 1) ** 2);
  };
}

export default {
  jpchime: { name: '玻璃风铃', fit: [7, 13], most: 16, make: bell, look: glass },
};
