// 海港图上散开的航向线：主罗盘留出四个长尖，格子宽了再添小罗盘。
import { baseOf, byLight, chosen, light } from '../colors.js';
import { slab } from '../frieze.js';
import { cover, mix, shade } from '../paint.js';

const { abs, round, max, min, hypot, floor } = Math;
const inks = p => {
  const [a, b, c] = byLight(baseOf(p)).map(light), [d, m, l] = byLight(p);
  if (p.real) return [d, m, l];
  return [chosen(p, d) ? d : shade(d, min(1, 50 / (a || 1))),
    chosen(p, m) ? m : b < 110 ? mix(m, l, .32) : shade(m, min(1, 156 / b)),
    chosen(p, l) ? l : mix(l, [255, 255, 255], (220 - c) / (255 - c || 1))];
};
const compass = {
  name: '罗盘花', fit: [6, 14], most: 18, make: slab,
  hues: { line: [72, 41, 21], tones: [[14, 51, 57], [203, 53, 31], [255, 236, 185]] },
  back: p => inks(p)[2],
  look(p, { half, wide }) {
    const [d, m, l] = inks(p), gold = p.real ? [234, 157, 38] : mix(m, l, .58);
    const green = p.real ? [22, 131, 113] : mix(d, l, .35);
    const repeat = max(1, round(wide / (3.45 * half))), step = wide / repeat, size = min(half - 1.4, step * .46);
    return q => {
      const x = abs(q.x - step * round(q.x / step)), y = abs(q.lat), u = max(x, y), v = min(x, y), r = hypot(u, v);
      const dx = q.x - step * round(q.x / step);
      const flip = (x > y) !== (dx * q.lat < 0);
      const thin = size < 8;
      if (!q.edge && size > 7.4) return floor(q.lon / 6) % 2 ? gold : m;
      if (r < max(1, size * .185)) return r < size * .135 ? gold : d;
      // 沿对角线切开，每根针分向阳和背阴两半。小尺寸省掉最外一圈。
      if (u + 3.4 * v < size + .9) return flip ? d : m;
      if ((u + v) * .707 + 1.82 * (u - v) < size * .875) return flip ? gold : d;
      if (!thin && abs(r - .9 * size) < 1.18) return r > .89 * size ? green : gold;
      if (r < size * .8) return l;
      const h = step - x;
      const red = min(abs(y - .414 * x), abs(y - .414 * h), abs(y - 2.414 * x) * .414);
      const sea = min(abs(y - x), abs(y - h), x, y);
      return mix(mix(l, green, cover(sea - .62) * .72), m, cover(red - .63) * .66);
    };
  },
};

export default { tbrose: compass };
