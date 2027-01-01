// 把一圈当成时间轴。第一格朝着玩家，疏密由玩家拖。
import { slab } from '../frieze.js';
import { byLight, chosen, light, baseOf } from '../colors.js';
import { glow, mix, shade, cover, ramp } from '../paint.js';

const { abs, min, max, round, floor, sin, cos, exp, hypot, PI } = Math;
const mod = (x, w) => x - w * floor(x / w);
const wrap = (x, w) => mod(x + w / 2, w) - w / 2;
const white = [255, 255, 255];
function ink(p) {
  const [a, m, b] = byLight(p), [d, , l] = byLight(baseOf(p)).map(light);
  const dark = chosen(p, a) ? a : shade(a, min(1, 41 / (d || 1)));
  const pale = chosen(p, b) ? b : mix(b, white, (208 - l) / (255 - l || 1));
  return [dark, m, pale];
}

// 相邻两次触地的时间越来越短，高度按时间的平方缩小。曝光间隔相同，球顶的点就挤得更近。
const bounce = {
  name: '弹跳球', fit: [6, 12], most: 14, make: slab, even: true,
  hues: { line: [99, 105, 115], tones: [[16, 19, 23], [118, 131, 139], [241, 242, 233]] },
  look(p, { half, wide, n }) {
    const [d, m, l] = ink(p), r = min(3.1, max(1.52, half * 0.152), wide / 10);
    const g = n % 3 === 0 ? 3 : 2;
    const balls = [], paths = [], base = -half + (half > 10 ? 4.4 : 2.4) + r;
    // 窄而长的带子别把第一段抛物线抻得太扁。
    const reps = max(1, round(wide / (half * 4.6)));
    const w = g * wide / reps, k = max(4, round(w / (g * r * 3)));
    const arc = g === 3 ? [round(1.34 * k), k, round(0.68 * k)] : [round(1.2 * k), round(0.8 * k)];
    const step = w / arc.reduce((a, b) => a + b);
    let x = 0;
    for (const count of arc) {
      const high = (count / arc[0]) ** 2 * (half - base - r - 1.6);
      paths.push([x + 0.5 * count * step, count * step, high]);
      for (let i = 0; i < count; i++) {
        const u = i / count;
        balls.push([x + i * step, base + 4 * u * (1 - u) * high]);
      }
      x += count * step;
    }
    return q => {
      const y = q.lat - base, u = q.x + q.i * wide + arc[0] * step * 0.88;
      if (q.lat < base - r) return q.edge === 0 ? d : m;
      let c = d;
      // 留一点淡淡的拖影，球落得最快时也能顺着它看下去。
      for (const [a, b, h] of paths) {
        const x = wrap(u - a, w);
        if (abs(x) > b * 0.5) continue;
        const z = h * (1 - (2 * x / b) ** 2), distance = abs(y - z) / hypot(1, 8 * h * x / (b * b));
        if (y > -0.3) c = mix(c, m, 0.77 * cover(distance - 1, 1.4));
        if (abs(x) < b * 0.45 && y < z - 1.6 * r) c = mix(c, m, 0.15 * (1 - y / h));
        if (y < -r * 0.6) c = mix(c, l, exp(-z / (3 * r)));
      }
      for (const [a, b] of balls) {
        const x = wrap(u - a, w);
        if (abs(x) > 2 * r) continue;
        const v = q.lat - b, k = hypot(x, v);
        if (k < r + 0.55) {
          const ball = mix(m, l, 0.83 + 0.39 * (v - x) / r);
          return k < 0.48 * r ? glow(l) : mix(c, ball, cover(k - r, 1.1));
        }
        if (y > -r) c = mix(c, m, 0.32 * exp(-(k - r) / 1.3));
      }
      return c;
    };
  },
};

// 一条云带沿途被两排方向相反的涡卷起。离中心越远，扭动得越少。
const wake = {
  name: '卡门涡街', fit: [5, 10], most: 13, make: slab,
  hues: { line: [37, 74, 93], tones: [[13, 49, 71], [74, 148, 164], [238, 242, 226]] },
  look(p, { half, wide, n }) {
    const [d, m, l] = ink(p), count = max(1, round(wide / (3.1 * half))), w = wide / count;
    const size = min(half * 0.98, w * 0.39), puff = (x, y) => 0.052 * sin(4.1 * x - y) + 0.038 * sin(2.9 * y + x * 0.22);
    return q => {
      const v = q.lat / size, step = w / size, u = (q.x + q.i * wide) / size;
      const island = wrap(u + step * 0.71, n * count * step), wind = max(0, min(1, 1.26 * island));
      let y = v;
      for (const side of [-1, 1]) {
        const x = wrap(u - side * step / 4, step), h = v - side * 0.39;
        const a = side * 8.6 * exp(-3.95 * (x * x + h * h));
        y += h * (cos(a) - 1) + x * sin(a);
      }
      // 迎风面有一小块破云，过山以后才分成两股。
      const dist = hypot(island, v) + puff(q.col, q.row);
      if (dist < 0.42) return ramp([l, m, d, m, l, d], dist / 0.42);
      const turn = island < 0 ? min(1, max(0, -island * 1.17 - 0.5)) : wind;
      y = v + (y - v) * turn + puff(q.col, q.row) * 0.76;
      const haze = sin(y * 17 + 0.4 * sin(u * PI * 2 / step));
      const c = ramp([l, l, m, d, d, m, l, l], 0.5 + y * 0.405);
      return mix(mix(c, m, 0.17 * haze + 0.18), d, (0.92 - turn) * 0.93);
    };
  },
};

export default { pxbounce: bounce, pxwake: wake };
