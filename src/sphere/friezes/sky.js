// 一圈时间。经度往右走，木卫换边，行星掠过恒星。
import { baseOf, byLight, chosen, light } from '../colors.js';
import { innerOf, widest } from '../ribbon.js';
import { slab } from '../frieze.js';
import { cover, glow, mix, shade } from '../paint.js';
import { range } from '../kit.js';

const { abs, min, max, round, hypot, cos, sin, PI } = Math;
const white = [255, 255, 255];
// 纸、墨、第二色。先看底稿的明暗，手选的颜色原样上。
function inks(p) {
  const [a, b, c] = byLight(baseOf(p)).map(light);
  return byLight(p).map((v, i) => p.real || chosen(p, v) ? v : [
    shade(v, min(1, 35 / (a || 1))),
    b < 98 ? mix(v, white, (98 - b) / (255 - b)) : shade(v, min(1, 166 / b)),
    mix(v, white, (220 - c) / (255 - c || 1)),
  ][i]);
}

// 用奇数块拼一格，给中央的星体让出一整块壳。
function pages(n, half) {
  const pieces = Math.ceil((360 / n) / widest(innerOf(half)) - 1e-6);
  return slab(n * (pieces % 2 ? pieces : pieces + 1), half);
}

// 把望远镜里挤在一起的光点分开一点。第一格取一月十三夜，往前翻有时只能看到两三颗。
const nights = [[-3.1, 2.08, 3.2, 4.31], [-4.1, -2, 1.9, 3.6], [-3, -1.8, 2.4], [-3.6, 2, 3.7], [-4.32, -3.07, -1.85, 3.4], [-2.9, 3.2], [-3.8, -2.2, 2, 4.1]];
function galileo(p, { wide, half, n }) {
  const [ink, wash, page] = inks(p), rows = min(3, max(1, round(half / min(15, wide * 0.31)))), h = half / rows;
  const r = min(h * 0.58, wide * 0.107), thin = max(1.45, r * 0.24);
  return (q) => {
    const j = min(rows - 1, max(0, Math.floor((1 - q.v) * rows / 2))), y = q.lat - half + h * (2 * j + 1), x = q.x;
    const d = hypot(x, y * 1.07), v = abs(y), paper = shade(page, 0.985 + 0.015 * sin(q.col * 2 + q.row * 11));
    if (h - v < 1.5) return q.edge ? wash : ink;
    if (h > 12 && q.edge === 2) return wash;
    if (h > 11 && v > h-4.5 && abs(x) < wide * 0.11) return ink;
    if (wide / 2 - abs(x) < 0.85 && v < h * 0.65) return wash;
    if (d < r + 0.45) {
      if (d > r - thin) return ink;
      if (abs(y - 0.15*r) < 0.84 && r > 5) return wash;
      if (hypot(x + 0.3 * r, y - 0.26 * r) < r * 0.77) return page;
      return (q.row + q.col) % 2 ? wash : ink;
    }
    // 星号的心落在格子中心，否则刻出来就剩半颗。
    for (const a of nights[(q.i + 3 * j) % nights.length]) {
      const t = abs(round((x - a * wide * 0.1) / 1.5)), b = abs(round(y / 1.5 - 0.3)), w = min(wide, h * 7);
      if (w < 48) {
        if (t === 0 && b === 0) return ink;
      } else if (t + b < 2 || w >= 71 && t === 0 && b === 2) return ink;
      else if (w >= 71 && t === 1 && b === 1) return wash;
    }
    return paper;
  };
}

// 同一颗星上方看影子，下方看读数。窄带先保住黑点和凹口。
function transit(p, { n, half, wide }) {
  const [sky, dye, sun] = inks(p), r = min(half * 0.58, wide * 0.32), cy = 0.3 * half;
  const paths = range(n, (i) => {
    const a = i * 2 * PI / n, little = max(1.65, r * (0.3 + 0.065 * cos(3 * a)));
    return { little, cx: sin(a * 2 + 0.28) * r * 0.84, depth: (0.33 + 0.10 * cos(3 * a)) * half };
  });
  return (q) => {
    const { cx, little, depth } = paths[q.i], x = q.x, y = q.lat - cy, d = hypot(x, y), moon = hypot(x - cx, y - 0.18 * r);
    const u = abs(x) / wide, base = -0.39 * half, dip = base - depth * cover(u - 0.175, 0.06);
    if (q.lat < base + 0.8) {
      if (abs(q.lat - dip) < 0.77 || (abs(u - 0.175) < 1.0 / wide && q.lat <= base && q.lat >= base - depth)) return glow(sun);
      return q.lat < dip ? shade(dye, 0.72) : sky;
    }
    if (moon < little) return shade(sky, 0.28);
    if (d < r) return mix(sun, dye, 0.66 * (d / r) ** 5);
    if (abs(y - 0.18 * r) < 0.78 && q.col % 2) return dye;
    return mix(sky, dye, 0.66 * Math.exp((r - d) / (0.27 * r)));
  };
}

export default {
  skmedici: { name: '木星四卫', fit: [4, 6], most: 8, make: pages, look: galileo, back: (p) => inks(p)[2],
    hues: { line: [108, 68, 37], tones: [[32, 23, 18], [139, 85, 46], [250, 229, 188]] } },
  sktransit: { name: '行星凌星', fit: [7, 13], most: 17, make: pages, look: transit, back: (p) => inks(p)[0] },
};
