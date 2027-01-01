// 中国科幻的三幅长卷。窄时多排几景，宽时让天空露出来。
import { byLight, baseOf, light, chosen } from '../colors.js';
import { FRONT, slab } from '../frieze.js';
import { belt, innerOf, widest } from '../ribbon.js';
import { range } from '../kit.js';
import { glow, mix, shade } from '../paint.js';

const { abs, cos, sin, hypot, min, max, floor, round, PI } = Math;
const mod = (x, n) => x - floor(x / n) * n, off = (x, n) => mod(x + n / 2, n) - n / 2;
const grain = (a, b) => mod(sin(131 * a + b * 45.6) * 46355.27, 1);
const white = [255, 255, 255];
function inks(p) {
  if (p.real) return byLight(p);
  const [d, m, l] = byLight(p), [a, b, c] = byLight(baseOf(p)).map(light);
  return [chosen(p, d) ? d : shade(d, min(1, 37 / a)), chosen(p, m) ? m : b > 166 ? shade(m, 166 / b) : mix(m, white, (100 - b) / (255 - b)), chosen(p, l) ? l : mix(l, white, (212 - c) / (255 - c || 1))];
}
const scenes = (draw, spacing) => (pal, { n, half, wide }) => {
  const k = max(1, round(wide / max(half * spacing, 27))), w = wide / k;
  const f = draw(inks(pal), pal, half, w);
  return q => {
    const j = round(q.x / w), x = q.x - j * w;
    return f(q, x, mod(q.i * k + j, k * n));
  };
};

// 把正中的鸟眼和车头留整。先放下能铺的最大一块，剩下的才平分。
function wall(n, h) {
  const w = 360 / n, m = innerOf(h), a = widest(m);
  if (w <= a) return slab(n, h);
  const b = min(a - 0.1, w - 6), k = Math.ceil((w - b) / a);
  const xs = range(n, i => [FRONT + i * w - b / 2, ...range(k, j => FRONT + i * w + b / 2 + (w - b) * j / k)]).flat();
  return belt(m < h ? [-h, -m, m, h] : [-h, h], xs);
}
const small = (pic, colors, q, x) => {
  const row = pic[4 - q.row];
  return row && colors[row[floor(x / 1.5 + row.length / 2)]];
};

// 车身不随格子拉长，车辙一直向后，拐到下一格的山脚。
const rover = { name: '月背车辙', fit: [5, 9], most: 13, make: wall,
  hues: { line: [21, 31, 46], tones: [[11, 18, 37], [235, 141, 36], [229, 238, 242]] },
  look: scenes(([d, m, l], pal, h, w) => {
    const k = min(h / 10, w / 24), dust = mix(l, d, 0.25), stone = mix(d, l, 0.4);
    const blue = pal.real ? [49, 83, 150] : mix(d, l, 0.22), foil = mix(l, m, 0.52);
    return (q, a, i) => {
      const x = a / k, y = (q.lat + h * 0.19) / k, u = a / w, z = grain(q.col, q.row);
      if (h < 10) {
        const c = small(['...ll..lll.', '...ll...l..', '.bbbbbbblb.', '..mmmmmmm..', '..mmmmmml..', '..ddddddd..', '..lddlddl..', '..ddddddd..'], { l, m, d, b: blue }, q, a);
        if (c) return c;
        if (q.row > -1) return z > 0.982 ? l : d;
        if (q.row > -4) return dust;
        return q.col % 3 ? d : l;
      }
      const wheels = hypot(off(x, 5), y);
      if (abs(x) < 7.3 && wheels < 2.25) return wheels < max(0.96, 0.96 / k) ? l : d;
      if (abs(x) < 6.5 && y > 1.35 && y < 2.5) return d;
      if (abs(x) < 6.6 && y >= 2 && y < 6.6) {
        if (x > 4 && y > 4.5) return glow(l);
        if (x < -2.6 && y < 5.1) return shade(m, 0.68);
        return abs(x - 1.6) < 0.7 && y < 5.1 ? d : y > 5.3 ? foil : m;
      }
      if (abs(x) < 9 && abs(y - 7) < 0.85) return mod(x, 3) < 1 ? l : blue;
      if (abs(x + 3.7) < 0.94 && y > 6 && y < 9) return l;
      if (abs(x - 3.4) < max(0.85, 0.8 / k) && y > 6 && y < 10) return l;
      if (abs(x - 4) < 2.45 && abs(y - 10.25) < 1.19) return x > 4.3 ? blue : l;
      if (hypot(x + 3.7, y - 10.84) < 3.25 && y < 10.4 - (x + 3.7) * 0.47) return l;
      if (y < 2.6) {
        const r = h * (-0.64 - 0.095 * cos(u * 2 * PI) + 0.068 * sin(u * 4 * PI));
        const tread = abs(abs(q.lat - r) - h * 0.114);
        if (tread < max(0.8, 0.057 * h) && q.v < -0.34) return mod(q.col, 3) ? mix(d, stone, 0.31) : l;
        if (abs(u) > 0.29 && hypot((abs(u) - 0.39) * 10, (q.v + 0.86) * 13) < 0.79) return q.v < -0.85 ? l : stone;
        return z < 0.058 ? stone : dust;
      }
      const slope = 0.15 + 0.21 * cos(2 * PI * u) - 0.42 * cos(4 * PI * u) + 0.09 * sin(8 * PI * u);
      if (q.v < slope - 0.16) return mix(blue, l, u > 0 ? 0.18 : 0.39);
      if (i % 3 === 1 && hypot(a + 0.22 * w, q.lat - 0.58 * h) < min(h * 0.26, w * 0.1)) return foil;
      return z > 0.978 ? l : d;
    };
  }, 3.5)
};

// 一根电线把房顶的电视天线和麻雀接到一起。转过去，有的在听，有的回头看。
const aerial = { name: '麻雀天线', fit: [5, 10], most: 14, make: wall,
  hues: { line: [42, 36, 36], tones: [[37, 32, 42], [195, 78, 33], [255, 222, 148]] },
  look: scenes(([d, m, l], pal, h, w) => {
    const k = min(h / 9.2, w / 22), chest = mix(l, white, 0.52);
    return (q, a, i) => {
      const u = a / w, x = a / k * (i % 2 ? -1 : 1), y = (q.lat + 0.35 * h) / k;
      const head = hypot(x - 2.1, y - 7.4), wing = hypot((x + 2.35) * 0.79, y - 4.6 - 0.5 * x);
      if (h < 10) {
        const c = small(['......dd...', '.....ddld..', '.....dlddd.', '...dddlld..', '..dmmddl...', '.dddmmm....', '...d..d....'], { l, m, d }, q, a * (i % 2 ? -1 : 1));
        if (c) return c;
        if (q.row === -3 || abs(a) > w / 2 - 1 || q.row === 2 && abs(a) > w / 2 - 4) return d;
        return q.row < -3 ? m : l;
      }
      if (head < 3.3) {
        if (hypot(x - 3.35, y - 7.65) < max(1, 1.1 / k)) return glow(l);
        if (y > 9.5) return mix(m, d, 0.46);
        if (x < 2.7 && y > 5 && y < 7) return chest;
        return d;
      }
      if (x > 4 && x < 7 && abs(y - 7) < (7.5 - x) * 0.56) return d;
      if (x < -2 && x > -9 && abs(y - 5.1 - x * 0.47) < 1.3) return d;
      if (wing < 2.6) return abs(y - 4.6 - 0.5 * x) < 0.72 ? m : d;
      if (hypot(x / 1.3, y - 4.4) < 3.8) return y > 3.8 ? chest : m;
      if (y < 2 && y > -0.8 && abs(abs(x) - 1.45) < 0.67) return d;
      const wire = (1 - cos(2 * PI * u)) * 0.12 - 0.35;
      if (abs(q.v - wire) * h < 0.93 || abs(abs(a) - w / 2) < 0.91 && q.v < 0.86) return d;
      const pole = w / 2 - abs(a);
      if (pole < min(6, w * 0.15) && (abs(q.v - 0.47) * h < 0.86 || abs(q.v - 0.71) * h < 0.83)) return d;
      const eave = -0.96 + 0.45 * abs(cos(3 * PI * u + PI / 2));
      if (q.v < eave) return q.v < eave - 0.09 && mod(q.col, 7) < 2 ? l : d;
      const sun = hypot(a * (i % 2 ? -1 : 1) + w * 0.21, q.lat - h * 0.41);
      return sun < min(h * 0.43, w * 0.16) ? m : mix(l, m, max(0, -q.v) * 0.6);
    };
  }, 3.85)
};

export default { cftreads: rover, cfaerial: aerial };
