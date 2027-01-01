// 中国科幻。轴朝着观众时，经线就是从圆心射出来的直线。
import { at, chain, RAD, spin } from '../vec.js';
import { baseOf, byLight, chosen, light } from '../colors.js';
import { Sheet } from '../sheet.js';
import { plain, range } from '../kit.js';
import { glow, mix, ramp, shade } from '../paint.js';
import { easel, globe } from './canvas.js';
import { FRONT } from './bands.js';

const { abs, cos, sin, floor, min, hypot, PI } = Math;
const mod = (a, b) => a - floor(a / b) * b, off = (a, n = 360) => mod(a + n / 2, n) - n / 2;
const white = [255, 255, 255], ink = [12, 23, 42];
const hues = (line, ...tones) => ({ line, tones });
const roll = (a) => spin(at(0, FRONT), a), tip = (a) => spin(at(0, FRONT - 90), a);
const rig = { bare: true, tight: 1.04 };
// 有些配色全是亮色，给剪影压暗、给灯芯提亮。玩家单点的颜色照用。
function inks(pal) {
  const [d, m, l] = byLight(pal), [a, b, c] = byLight(baseOf(pal)).map(light);
  if (pal.real) return [d, m, l];
  return [chosen(pal, d) ? d : shade(d, min(1, 44 / a)), chosen(pal, m) ? m : b > 164 ? shade(m, 164 / b) : mix(m, white, (110 - b) / (255 - b)), chosen(pal, l) ? l : mix(l, white, (214 - c) / (255 - c || 1))];
}
const face = (s, pts, color = 0) => s.face(pts.map(([x, y]) => at(y, x)), { color, line: 'line', euler: true });
function rows(s, ys, n = 16, offset = FRONT) {
  for (let i = 0; i < n; i++) {
    const a = offset + i * 360 / n, b = a + 360 / n;
    ys.slice(1).forEach((y, j) => face(s, [[a, ys[j]], [b, ys[j]], [b, y], [a, y]]));
  }
  for (const y of ys) if (abs(y) === 75) s.face(range(n, i => at(y, offset + i * 360 / n)), { color: 0, line: 'line', euler: true });
  return s;
}
const canvas = (s, draw, ratio = 1, rot = tip(0), dim = 0.84) => s && easel(s, draw, { ratio, rot, along: true, dim });
const stack = (...parts) => parts.every(Boolean) ? parts : null;
const grain = (x, y) => mod(sin(x * 32.7 + y * 55.3) * 14533.13, 1);

// 沈括先写一根金线，才写壳里的白光。两瓣各自从背后收窄，合口时只剩两道金边。
const pearl = { id: 'cfpearl', name: '扬州夜珠', lat: 75, ...rig, hues: [
  hues([61, 42, 46], [20, 49, 57], [67, 161, 151], [255, 223, 129]),
  hues([74, 51, 61], [47, 32, 66], [162, 92, 130], [255, 202, 117])
], make(r, lat) {
  const n = r.pick([12, 14, 16]), w = 360 / n, high = r.num(20, 26), open = r.num(-16, 16), tilt = chain(roll(r.num(-14, 14)), tip(-9));
  const lip = x => 1 + (high - 1) * (1 + cos((x - FRONT - open) * RAD)) / 2;
  const shell = (ratio, flip) => {
    const s = new Sheet();
    // 扇骨到唇边外翻，同一条筋的中间留一道白光。
    function edge(i) {
      const x = FRONT + w * i, y = lip(x) + (i % 2 ? 4 : 0);
      return [[x, y], [x, y + 6], [x, y * 0.55 + 30], [x, 59], [x, 75]];
    }
    for (let i = 0; i < n; i++) {
      const a = edge(i), b = edge(i + 1);
      for (let j = 0; j < 4; j++) face(s, [a[j], b[j], b[j + 1], a[j + 1]]);
    }
    s.face(range(n, i => at(75, FRONT + i * w)), { euler: true, color: 0, line: 'line' });
    const nacre = pal => {
      const [d, m, l] = inks(pal), silver = pal.real ? [238, 255, 250] : mix(l, white, 0.52);
      return p => {
        const k = mod(p.lon - FRONT, w) / w, y = p.lat - lip(p.lon) - 4 * abs(off(p.lon - FRONT, w * 2)) / w, b = y + 2.7 * sin(k * PI);
        if (y < 2) return glow(l);
        if (b < 6) return d;
        if (b < 8) return l;
        if (b < 10 || abs(b - 16) < 0.8) return silver;
        const gleam = (1 - cos(2 * PI * k)) / 2, t = (p.lat - 36) / 40;
        return ramp([d, m, silver], 0.22 + gleam * 0.48 - 0.25 * t + 0.12 * cos(b * 0.5));
      };
    };
    return canvas(plain(s, lat), nacre, ratio, flip ? chain(tilt, spin(at(0, FRONT), 180)) : tilt);
  };
  const core = pal => {
    const [, m, l] = inks(pal), silk = pal.real ? [255, 248, 221] : mix(l, white, 0.8);
    return p => {
      const x = off(p.lon - FRONT) * cos(p.lat * RAD), y = p.lat;
      if (hypot(x + 21, y - 35) < 10) return glow(mix(l, white, 0.84));
      return ramp([silk, mix(silk, l, 0.43), m, silk], (y > 0 ? (46 - y) / 135 : 0.34 - y / 78) + 0.03 * sin(x * 0.09));
    };
  };
  return stack(shell(1, false), shell(0.86, true), canvas(globe(lat), core, 0.41, tilt, 0.97));
} };

// 画硬边剪影。画纸横坐标随纬度收一点，头顶不会被两极夹扁。
function cut(points) {
  return (x, y) => {
    let inside = false;
    for (let i = 0, j = points.length - 2; i < points.length; j = i, i += 2) {
      const a = points[i], b = points[i + 1], c = points[j], d = points[j + 1];
      if ((y > b) !== (y > d) && x < a + (y - b) * (c - a) / (d - b)) inside = !inside;
    }
    return inside;
  };
}

// 海岛是一张剪影，光束单独绕一圈。亮斑随光束走，偶尔正好擦过树梢。
const palm = cut([-3, 0, -2, 17, 2, 33, -6, 30, -14, 23, -12, 30, -7, 35, -16, 34, -12, 38, -3, 39, 3, 36, -1, 43, -6, 47, 2, 46, 7, 40, 16, 43, 23, 41, 14, 39, 9, 35, 18, 34, 22, 27, 13, 31, 8, 32, 14, 24, 13, 19, 6, 28, 4, 31, 2, 17, 3, 0]);
const laser = { id: 'cflaser', name: '海岛激光', lat: 60, ...rig, hues: [
  hues(ink, [10, 24, 44], [247, 48, 47], [255, 221, 140]),
  hues(ink, [26, 18, 47], [255, 39, 97], [255, 222, 160])
], make(r, lat) {
  const side = r.pick([-1, 1]), incline = r.num(13, 38), sun = r.num(10, 27), h = r.num(0.77, 1.01), radius = r.num(16, 27);
  const island = pal => {
    const [d, m, l] = inks(pal), blue = pal.real ? [30, 110, 132] : mix(d, l, 0.35), light = mix(l, white, 0.48);
    return p => {
      const y = p.lat + 10, x = off(p.lon - FRONT, 120) * side, k = grain(floor(x / 6), p.row);
      const shore = 13 - abs(x + 26) * 0.35 + k * 2;
      if (y > 0) {
        if (y < shore || palm((x + 30) / h, (y - 8) / h) || palm((-x - 14) / 0.65, (y - 4) / 0.63)) return d;
        if (hypot((x - sun) * cos(p.lat * RAD), y - 15) < radius) return light;
        if (y > 52 && k > 0.989) return l;
        return ramp([l, mix(l, m, 0.55), mix(d, m, 0.54), d], y / 72);
      }
      if (y > -2) return l;
      if (abs(x - sun) < (19 + y / 4) * k && p.row % 3) return k > 0.71 ? l : m;
      if (y > -10 && y > -shore) return d;
      return mix(d, blue, 1 + y / 46 - k * 0.58 + (p.row % 4 ? 0 : 0.5));
    };
  };
  const flash = FRONT + side * 14, ray = rows(new Sheet(), [-2.5, 2.5], 18, flash - 10);
  for (let i = 0; i < 3; i++) for (const v of [-1, 1]) {
    const x = flash - 10 + i * 120;
    face(ray, [[x, v * 2.5], [x + 20, v * 2.5], [x + 13, v * 7], [x + 10, v * 16], [x + 7, v * 7]]);
  }
  const beam = pal => {
    const [, m, l] = inks(pal);
    return p => {
      const x = abs(off(p.lon - flash, 120)), y = abs(p.lat);
      if (x + 0.38 * y < 4) return glow(mix(l, white, 0.86));
      if (y < 1) return glow(mix(l, white, 0.78));
      return glow(mix(m, l, 1 - (x + 0.16 * y) / 6));
    };
  };
  return stack(canvas(plain(ray, lat), beam, 1, chain(roll(-side * incline), tip(-13)), 0.83), canvas(globe(lat), island, 0.8, tip(0), 0.93));
} };

export default [pearl, laser];
