// 沿地平线看天。石头之间要真能透光，望远镜则留一整片天来瞄准。
import { byLight } from '../colors.js';
import { slab } from '../frieze.js';
import { glow, mix, shade } from '../paint.js';

const { abs, sin, cos, min, max, hypot, floor, PI } = Math;
const grain = (x, y) => { const z = 4175 * sin(53 * x + 237 * y); return z - floor(z); };

// 镜筒和目标星用同一条视线。隔几步换个仰角，架子仍然站在山脊上。
const lens = {
  name: '举镜望星', fit: [5, 9], most: 12, make: slab,
  hues: { line: [59, 34, 43], tones: [[25, 22, 53], [187, 59, 37], [255, 219, 122]] },
  look(pal, { wide, half }) {
    const [d, m, l] = byLight(pal), brass = mix(m, l, 0.76), black = shade(d, 0.44);
    const sky = pal.real ? [69, 57, 122] : mix(d, m, 0.42), dust = pal.real ? [246, 150, 113] : mix(m, l, 0.54);
    return (q) => {
      const f = (1 + cos(2 * PI * q.i / 3.7)) / 2, a = 0.21 + 0.285 * f;
      const repeats = max(1, Math.round(wide / (3.6 * half))), span = wide / repeats, k = min(span / 32, half / 10.7);
      const x = ((q.u * repeats) % 1 - 0.5) * span / k + 2.4, y = (q.lat - half * 0.035) / k;
      const u = x * cos(a) + y * sin(a), v = y * cos(a) - x * sin(a), w = max(1, 1.18 / k);
      const X = abs(x - 14.7 * cos(a)), Y = abs(y - 14.7 * sin(a));
      if (X + Y < 1.8 || max(X, Y) < 2.8 && min(X, Y) < 0.7 * w) return glow(l);
      if (u > -10 && u < 9.4) {
        const h = u < -6.6 ? 1.25 : u > 6.1 ? 3.3 : 2.25;
        if (abs(v) < h * max(1, w * 0.66)) {
          if (u > 8.3 || v < -h + 0.94) return black;
          if (u > 6 || u < -5 || abs(u - 2.6) < 0.85) return v > 0 ? l : brass;
          return v > 1 ? dust : m;
        }
      }
      if (hypot(x, y + 2.2) < 1.95) return abs(x) < 0.95 ? l : black;
      const height = (0.035 - q.v) * 11;
      if (height > 2 && min(abs(x), abs(abs(x) - 0.61 * (height - 2))) < 0.81 * w) return black;
      if (q.v < -0.93 + 0.07 * sin(q.lon * 0.27)) return black;
      if (q.v < -0.81 + 0.095 * cos(q.lon * 0.18)) return d;
      if (q.v > 0.24 && grain(q.col, q.row) > 0.974) return l;
      return q.v < 0 ? mix(sky, dust, -q.v * 1.52) : mix(sky, d, q.v);
    };
  },
};

export default { allens: lens };
