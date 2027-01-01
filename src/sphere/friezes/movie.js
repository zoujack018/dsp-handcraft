// 一圈电影。小图里先认轮廓，粉笔线、片盘的孔和水花留到近看。
import { tile, slab } from '../frieze.js';
import { baseOf, byLight, chosen, light } from '../colors.js';
import { mix, shade, glow, cover } from '../paint.js';

const { abs, min, max, ceil, floor, round, cos, sin, hypot } = Math;
const mod = (x, w) => x - floor(x / w) * w;
const hues = (line, ...tones) => ({ line, tones });
function inks(pal) {
  const lev = byLight(baseOf(pal)).map(light);
  return byLight(pal).map((c, i) => {
    if (pal.real || chosen(pal, c)) return c;
    const t = lev[i], v = min([55, 158, 255][i], max(t, [0, 103, 210][i]));
    return v > t ? mix(c, [255, 255, 255], (v - t) / (255 - t)) : shade(c, v / (t || 1));
  });
}
// 画稿用度数，左右都从格子中间算。平边照纬线走。
const shape = (f) => tile(({ i, n, half, s, P }) => {
  const wide = 360 / n;
  const face = (...pts) => s.face(pts.map(([x, y]) => P([y / half, x / wide + 0.5])), {
    color: 0, line: 'line', euler: pts.map((p, j) => p[1] === pts[(j + 1) % pts.length][1]),
  });
  f(face, half, wide, i, n);
}, null);

// 尖端往后掠，浪尖从背鳍底下往后拖。窄带少拐一个弯。
const dorsal = (h, w) => ({ a: min(w * 0.31, h * 0.74, 14.45), y: h * 0.05 });
const fin = {
  name: '鲨鱼鳍', fit: [6, 12], most: 16,
  hues: hues([23, 59, 75], [10, 32, 51], [19, 145, 163], [232, 255, 234]),
  make: shape((face, h, w) => {
    const { a, y } = dorsal(h, w), tall = h - y;
    for (const sign of [-1, 1]) {
      const b = a * sign, count = ceil((w / 2 - a) / 22);
      for (let k = 0; k < count; k++) {
        const l = b + (w / 2 - a) * sign * k / count, r = l + (w / 2 - a) * sign / count;
        face([l, -h], [r, -h], [r, y], [l, y]);
      }
    }
    face([-a, -h], [a, -h], [a, y], [-a, y]);
    face([-a, y], [a, y], ...(h >= 13 ? [[a * 0.31, y + tall * 0.59]] : []), [-a * 0.92, h],
      ...(h >= 13 ? [[-a * 0.62, y + tall * 0.42]] : []));
  }),
  look(p, { half: h, wide: w }) {
    const [d, m, l] = inks(p), { a, y } = dorsal(h, w);
    return ({ lat, x, i, col }) => {
      const z = y - lat, u = x / a;
      if (z < 0) return u < -0.53 + 0.11 * z / h ? mix(d, m, 0.54) : d;
      const crest = sin(0.67 * x + i) + sin(0.3 * x), k = z / h;
      if (z < 1.6 + 1.3 * crest && u < 1.12 || abs(z - 2.5 + 0.18 * x) < 0.98 && u > -1.45 && u < 1) return l;
      // 水下有一截长影，背鳍比露出水面的浪头更暗。
      const f = (x + crest * 0.86) / min(w * 0.44, a * 1.63);
      if ((f < -0.68 && f > -1.12 && abs(k - 0.29) < (-0.68 - f) * 0.6) || abs(k - 0.29) < 0.236 * (1 - f * f) || (k < 0.31 && abs(u + 0.2) < 0.55))
        return mix(d, m, 0.16 + k * 0.49);
      if (mod(col + floor(z / 3) * 7, 13) < 3 && mod(z, 6.2) < 1.6) return mix(m, l, 0.57);
      return mix(m, d, 0.66 * k ** 2);
    };
  },
};

// 暗厅里只看得见一束光。胶片盘的孔按角度排，放映机小到十格就只留轴心。
const project = {
  name: '放映机', fit: [4, 8], most: 11, make: slab,
  look(p, { half, wide }) {
    const [d, m, l] = inks(p), night = shade(d, 0.48);
    const copies = max(1, round(wide / (half * 4.2))), step = wide / copies;
    const s = min(half / 10, step / 29), X = step / s;
    return (q) => {
      const x = mod(q.x / s + X / 2, X) - X / 2 + min(X * 0.14, 5), y = q.lat / s;
      const dx = abs(x) - 4.32, dy = y - 4.4, r = hypot(dx, dy);
      if (r < 4) {
        const a = Math.atan2(dy, dx) * 4 + (q.i % 3) * 1.16;
        if (s < 1.72) return mix(l, night, cover(r - 1.68, 1.05));
        const hole = Math.sqrt((r - 2.04) ** 2 + 1.28 * (1 - cos(a)));
        return mix(l, night, cover(hole - 0.98, 0.46));
      }
      if (abs(x) <= 6.15 && y < 1.48 && y > -5.42) {
        if (x < -1.2 && x > -5.3 && abs(y + 2.12) < 0.94) return l;
        return m;
      }
      if (abs(x) < 5 && y > -8.3 && y < -5.1 && abs(abs(x) + (y + 5) * 0.49 - 2.8) < 1.05) return l;
      const z = abs(y + 1.8);
      if (x > 5.7 && x < 9 && z < 1.35 + (x - 6) * 0.5) return glow(l);
      if (x > 9 || x < -8) {
        const u = x + (x < 0 ? X : 0) - 9;
        if (z < 1.85 + u * 0.46) {
          if (mod(11 * q.col + 5 * q.row, 41) === 0) return l;
          return mix(l, night, 0.16 + 0.74 * u / (X - 16) + 0.08 * sin(13 * z / (2 + u)));
        }
      }
      return night;
    };
  },
};

export default { hofin: fin, hobeam: project };
