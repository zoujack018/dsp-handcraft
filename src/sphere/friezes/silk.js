import { slab, tile } from '../frieze.js';
import { baseOf, byLight, chosen, light } from '../colors.js';
import { mix, shade } from '../paint.js';

const { abs, min, max, round, floor, hypot, cos, sin, PI, atan2 } = Math;
const off = (x, w) => x - w * round(x / w);
function inks(p) {
  const t = byLight(baseOf(p));
  return byLight(p).map((c, i) => {
    if (p.real || chosen(p, c)) return c;
    const l = light(t[i]), k = [55, 158, 255][i];
    return l > k ? shade(c, k / l) : mix(c, [255, 255, 255], ([0, 105, 208][i] - l) / (255 - l || 1));
  });
}

// 立水是从袍脚斜上去的彩条，到山脚才翻成白浪。浪头咬住山石的底边。
const sea = {
  name: '海水江崖', fit: [5, 10], most: 14, make: slab,
  hues: { line: [46, 57, 85], tones: [[13, 51, 93], [29, 151, 159], [255, 207, 66]] },
  look(p, { wide, half }) {
    const [d, m, g] = inks(p), foam = mix(g, [255, 255, 255], .85), sky = p.real ? g : mix(g, m, .1);
    const red = p.real ? [230, 64, 39] : mix(g, d, .52), blue = p.real ? [102, 182, 216] : mix(g, m, .52);
    const colors = [red, foam, blue, d, g, m], copies = max(1, round(wide / (half * 3.3))), w = wide / copies;
    const step = w / (6 * max(1, round(w / max(17, half * 1.35)))), h = min(half, w * .48), width = min(w / 2, h * 1.56);
    return q => {
      const x = off(q.x, w), a = abs(x) / width, y = q.lat / h;
      if (!q.edge) return d;
      const u = (x - w * floor(x / w) + 2 * w + q.lat * .76) / step;
      let c = colors[(floor(u) % 6 + 6) % 6];
      if (step > 4 && u - floor(u) < .24) c = d;
      if (y > .91 && h < half * .78) return y < 1.12 ? red : y < 1.26 ? d : sky;
      const crest = .08 * cos(4 * PI * x / w) - .28;
      if (y < crest - .14) return c;
      if (y < crest) return d;
      const top = max(.85 - 2.05 * a, .48 - 2.25 * abs(a - .34), .18 - 2.6 * abs(a - .57));
      let stone = sky;
      if (y < top) {
        const ridge = (top - y) * 7;
        stone = ridge < 1 || abs(a - .22 + .11 * y) < .04 ? d : ridge < 2 ? foam : ridge < 3.3 ? m : ridge < 4.2 ? d : blue;
      }
      // 一格画几朵浪花，不能让山和浪一起变瘦。
      const r = w / (2 * max(1, round(w / (h * .81)))), z = off(x, r * 2) / r;
      const v = (y - crest - .04) * h / r, f = hypot(z, v);
      if (f < 1.15 && v >= 0) {
        const a = hypot(z + .15, v - .36), b = hypot(z + .45, v - .61);
        return a < .22 || b < .21 ? d : f < .72 ? blue : f < 1.04 ? foam : d;
      }
      if (a > .6 && y > .12 && y < .65) {
        const cloud = min(hypot(a - .84, y - .46), hypot(a - .72, y - .37), hypot(a - .95, y - .34));
        if (cloud < .125) return red;
      }
      return stone;
    };
  },
};

// 帽后的一条辫子拆开挂。银花宽了展开成八角，花下再裁一片尖坠，露出后面一排的轮廓。
function chain(half, n) {
  const w = 360 / n, b = max(.18, 4.3 / half);
  const gap = half < 13 ? 0 : max(.22, 4.25 / half), drop = half < 11 ? -1 : -1 + max(8.5 / half, .5);
  const top = 1 - b - gap, radius = min((top - drop) * half / 2, w * .39);
  return { a: radius / w, b, gap, drop, top, radius };
}
const drops = {
  name: '银花坠', fit: [9, 16], most: 20,
  hues: { line: [40, 60, 74], tones: [[33, 57, 72], [129, 168, 192], [246, 252, 252]] },
  make: tile(({ half, n, P, s, quad, poly }) => {
    const { a, b, gap, top, drop, radius } = chain(half, n), h = 1 - b;
    const k = 2 * Math.ceil(180 / n / 26);
    for (let j = 0; j < k; j++) quad(h, 1, j / k, (j + 1) / k, 0);
    if (gap) s.line(s.node(P([h, .5])), s.node(P([top, .5])), { color: 'line' });
    const m = !gap ? 4 : radius > 5.8 ? 8 : radius >= 5 ? 6 : 4;
    poly(Array.from({ length: m }, (_, i) => {
      const u = 2 * PI * i / m;
      return [(top + drop + (top - drop) * cos(u)) / 2, .5 + a * sin(u)];
    }), 2);
    if (drop > -1) poly([[drop, .5], [(drop - 1) / 2, .5 - a * .57], [-1, .5], [(drop - 1) / 2, .5 + a * .57]], 1);
  }, null),
  look(p, { n, half, wide }) {
    const [d, m, l] = inks(p), { a, b, drop, top: t } = chain(half, n), h = 1 - b;
    return q => {
      const x = q.x / (a * wide), y = q.v;
      if (y > h) return abs((y - h) / b - .5) > .28 ? d : abs(off(q.x, wide / max(1, round(wide / 8)))) < 2 ? l : m;
      if (y < drop) return x > 0 ? l : y < (drop - 1) / 2 ? d : m;
      const v = (2 * y - t - drop) / (t - drop), r = hypot(x, v);
      const u = atan2(v, x);
      if (r < .25) return d;
      if (r < .68 + .22 * cos(u * (half < 19 ? 5 : 8))) return x + v > 0 ? l : mix(m, l, .58);
      return r < .87 ? d : m;
    };
  },
};
export default { cxwaves: sea, cxpendant: drops };
