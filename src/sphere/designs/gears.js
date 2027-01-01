// 一层一件转动的零件，隔着缝看后面那层。
import { at, chain, latOf, lift, RAD } from '../vec.js';
import { baseOf, byLight, chosen, light } from '../colors.js';
import { plain } from '../kit.js';
import { mix, paint, shade } from '../paint.js';
import { Sheet } from '../sheet.js';
import { FRONT } from './bands.js';
import { easel, globe } from './canvas.js';

const { abs, cos, sin, min, max, floor, round } = Math;
const mod = (v, n) => v - floor(v / n) * n, off = (v, n = 360) => v - round(v / n) * n;
const white = [255, 255, 255], pair = [-1, 1], rig = { bare: true, tight: 1.045 };
const hue = (line, ...tones) => ({ line, tones });
function inks(p) {
  const base = byLight(baseOf(p));
  return byLight(p).map((c, i) => {
    if (p.real || chosen(p, c)) return c;
    const l = light(base[i]), lo = [0, 100, 214][i], hi = [48, 162, 255][i];
    return l < lo ? mix(c, white, (lo - l) / (255 - l)) : l > hi ? shade(c, hi / l) : c;
  });
}
const face = (s, pts, color = 0) => s.face(pts.map(([x, y]) => at(y, x)), { line: 'line', color, euler: true });
const row = (s, n, a, b, start = 0) => {
  const w = 360 / n;
  for (let i = 0; i < n; i++) {
    const x = start + w * i;
    face(s, [[x, a], [x + w, a], [x + w, b], [x, b]]);
  }
  return s;
};
// 换颜色时还得重新画一遍。固定的套圈、字盘和底球只校验一遍，活动的图形照常逐个检查。
const fixed = new Map();
function part(key, lat, make) {
  const k = key + lat;
  if (!fixed.has(k)) fixed.set(k, make());
  return fixed.get(k);
}
const ball = lat => part('ball', lat, () => globe(lat));
const stack = (lat, ...parts) => {
  const all = parts.map(l => ({ ...l, sheet: l.sheet?.bad?.has(lat) ? l.sheet : l.sheet && plain(l.sheet, lat) }));
  return all.every(l => l.sheet) ? all : null;
};
function skin(sheet, ratio, rot, draw, dim = .72) {
  const layer = easel(sheet, draw, { ratio, rot, along: true, dim });
  // 一道圈只在附近上色。留出两行余量，盖了极顶就一直涂到顶。
  const ys = sheet.nodes.map(n => latOf(n.p)), lo = min(...ys)-3, hi = max(...ys)+3;
  if (lo < -70 && hi > 70) return layer;
  layer.cells = p => {
    const color = draw(p);
    return paint(q => (lo < -70 || q.lat >= lo) && (hi > 70 || q.lat <= hi) ? color(q) : null);
  };
  return layer;
}
const reverse = rot => chain(rot, [1, 0, 0, 0]);

// 风扇前缘包一条亮钛边。两级叶片往相反的方向弯，反光一截一截往里钻。
const fan = {
  id: 'mgfan', name: '涡扇引擎', lat: 75, ...rig,
  hues: [hue([124, 149, 167], [15, 23, 35], [84, 106, 127], [224, 238, 243])],
  make(r, lat) {
    const axis = lift(at(r.num(-2.5, 2.5), FRONT + r.num(-2, 2))), n = r.int(10, 13), swept = r.pick(pair), start = r.num(0, 90);
    const blades = (count, sign, ratio) => {
      const s = new Sheet(), w = 360 / count, rear = sign < 0, bend = swept * sign * r.num(.84, 1.12);
      const ys = rear ? [0, 22, 44, 61] : [6, 21, 38, 54, 69];
      const shift = y => bend * (y * .22 + 14 * sin(y * RAD * 2.75)), width = y => .74 - .2 * (y / ys.at(-1)) ** 2;
      for (let i = 0; i < count; i++) {
        const pt = (j, k) => [start + w * (i + k * width(ys[j])) + shift(ys[j]), ys[j] * sign];
        for (let j = 1; j < ys.length; j++) face(s, [pt(j-1, 0), pt(j-1, 1), pt(j, 1), pt(j, 0)]);
      }
      return skin(s, ratio, rear ? reverse(axis) : axis, p => {
        const [a, b, c] = inks(p), edge = p.real ? [245, 126, 53] : b;
        return q => {
          const y = abs(q.lat), u = mod(q.lon - start - shift(y) + .06 * w, w) / w - .06;
          const t = u / width(y), shine = .48 + .46 * cos((y * 4 + 40 * t) * RAD);
          if (rear) return t < .22 ? edge : mix(a, b, .25 + .6 * t);
          if (t < .15) return mix(b, c, .58 + .5 * shine);
          return mix(a, b, (.42 + .92 * shine) * (1 - t) + .2 * t ** 4);
        };
      });
    };
    const shell = row(row(new Sheet(), 24, -30, 0), 24, 0, 21);
    const casework = skin(shell, 1, axis, p => {
      const [a, b, c] = inks(p), red = p.real ? [239, 82, 33] : b;
      return q => {
        const y = q.lat, seam = abs(off(q.lon, 30));
        if (y < 0) return y < -25 || seam < 1 ? a : b;
        if (y < 13) return red;
        if (y > 19) return a;
        return mix(b, c, .52 + .32 * cos(q.lon * 5 * RAD) + .25 * sin(y * 14 * RAD));
      };
    });
    // 用一张底壳封住叶片背后的缝。在正面露出来的圆心上画粗头细尾的白色转标。
    const hub = skin(ball(lat), .746, axis, p => {
      const [a,b,c] = inks(p), deep = shade(a,.52);
      return q => {
        if (q.lat<0) {
          const u = mod((q.lon - .65*q.lat)*n/360, 1);
          return q.lat< -56 ? a : u<.12 ? c : mix(b,a,u);
        }
        const d = 90-q.lat, u = off(q.lon-start-swept*d*12.4);
        if (d>28) return deep;
        if (d>25) return b;
        if (d<5 || d<23 && abs(u)*d < 580 - d*9) return c;
        return mix(a,b,.52*(1-d/25));
      };
    });
    return stack(lat, hub, blades(n+3,-1,.83), blades(n,1,.93), casework);
  },
};

export default [fan];
