// 博物画里的花、虫、鸟和海。先把外形剪出来，只在剪好的壳上画细节。
import { RAD, at, chain, lift, spin } from '../vec.js';
import { byLight } from '../colors.js';
import { Sheet } from '../sheet.js';
import { plain, range } from '../kit.js';
import { cover, glow, mix, noise, ramp, shade, sketch } from '../paint.js';
import { easel, globe } from './canvas.js';
import { FRONT } from './bands.js';

const mod = (x, k) => (x % k + k) % k, wrap = (x, k = 360) => mod(x + k / 2, k) - k / 2;
const sin = a => Math.sin(a * RAD), cos = a => Math.cos(a * RAD), white = [255, 255, 255];
const sides = [-1, 1], tilt = a => spin(at(0, FRONT), a);
const face = (s, p, color = 0) => s.face(p, { color, line: 'line' });
const wire = (s, p, color = 'line') => p.slice(1).forEach((b, i) => s.line(s.node(p[i]), s.node(b), { color }));
// 每行给出两边的位置，开头或结尾可以收成一个点。
function ribbon(s, rows, color = 0) {
  rows.slice(1).forEach((row, i) => face(s, [...rows[i], ...row.slice().reverse()], typeof color === 'function' ? color(i) : color));
}
const ink = colors => p => {
  const c = colors(...byLight(p), p.real);
  return i => [...(i === 'line' ? p.line : c[i]).map(Math.round), 255];
};
const layer = (s, lat, ratio, colors, rot) => ({ sheet: plain(s, lat), ratio, colors: ink(colors), ...(rot && { rot }) });
const art = (s, lat, ratio, draw, rot) => easel(plain(s, lat), draw, { ratio, along: true, dim: .86, ...(rot && { rot }) });
const ready = list => list.every(l => l.sheet) ? list : null;
const hues = (line, ...tones) => [{ line, tones }];
const dot = (x, y, w, h, tone) => ({ tone, p: range(10, i => [x + w * cos(36 * i), y + h * sin(36 * i)]) });

export default [
  { id: 'gapassion', name: '西番莲', lat: 90, bare: true, tight: 1.13,
    hues: hues([144, 136, 167], [49, 19, 81], [81, 88, 211], [255, 251, 222]),
    make(r, lat) {
      // 五萼五瓣，长短两圈副花冠，五枚花药和三根花柱。花的轴朝向人，花瓣从背后兜上来，托住花冠丝。
      // 背面是花托、花梗和三片大苞片，真花翻过来就是这样。
      const rot = lift(at(r.num(-3, 3), FRONT + r.num(-3, 3))), start = r.num(0, 72), bend = r.num(-26, 26), spread = r.num(.83, 1.12);
      const petals = k => {
        const s = new Sheet(), phase = start + k * 36;
        const cup = [];
        for (let i = 0; i < 5; i++) {
          const o = phase + i * 72, end = r.num(-9, 3), p = (y, x) => at(11 - y, o + bend * cos(y) + x * spread);
          ribbon(s, [[67, 14], [54, 22], [37, k ? 20 : 21], [22, 18], [9, 11], [end, 0]].map(([y, w]) => (w ? sides : [0]).map(v => p(y, v * w))));
          cup.push([p(67, -14), p(83, -14)], [p(67, 14), p(83, 14)]);
        }
        if (!k) {
          cup.forEach((a, i) => { const b = cup[(i + 1) % 10]; face(s, [a[0], b[0], b[1], a[1]]); });
          face(s, cup.map(a => a[1]));
        }
        return art(s, lat, 1 - k * .09, pal => {
          const [, m, l] = byLight(pal), green = pal.real ? [119, 163, 64] : m;
          return ({ lat: y, lon }) => {
            const x = wrap(lon - phase - bend * cos(11 - y), 72), t = Math.abs(x) / 17;
            const rib = Math.max(0, cos(x * 78 + 23 * sin(y * 4))) ** 4;
            if (y < -70) return mix(green, l, .14 + .08 * rib);
            // 萼片的根收得窄，缝里露出来的是后一层花瓣。
            if (y < -56 && Math.abs(x) > 15 * spread) return mix(l, m, .34 + .07 * rib);
            return mix(l, k ? m : green, .06 + .32 * (y / 60) ** 2 + .11 * rib + (k ? .13 * t : .34 * cover(Math.abs(x) - 2)));
          };
        }, rot);
      };
      const rays = (n, k) => {
        const s = new Sheet(), step = 360 / n, phase = start + k * step / 2;
        for (let i = 0; i < n; i++) {
          const o = phase + i * step, y = r.num(2, 12);
          ribbon(s, [[66, 0], [60, 4.4], [49, 3.9], [y + 22, 3.4], [y + 9, 3], [y, 0]].map(([a, w]) =>
            (w ? sides : [0]).map(v => at(a, o + v * w + 1.55 * sin(a * 9 + i * 27)))), j => [0, 2, 1, 1, 1][j]);
        }
        return layer(s, lat, .82 - k * .085, (d, m, l) => [d, k ? mix(d, m, .58) : m, l], rot);
      };
      const stamens = () => {
        const s = new Sheet(), crown = [];
        for (let i = 0; i < 5; i++) {
          const o = i * 72 + start, p = (y, x) => at(y, o + x);
          crown.push(p(75, -12), p(75, 12));
          face(s, [p(75, -12), p(75, 12), p(68, 7), p(68, -7)]);
          face(s, [[68, -7], [68, 7], [68, 21], [62, 25], [57, 15], [56, -13], [61, -23], [66, -20]].map(q => p(...q)), 1);
        }
        face(s, crown, 2);
        return layer(s, lat, .67, (d, m, l, real) => [real ? [164, 188, 60] : m, real ? [255, 191, 23] : l, d], rot);
      };
      const tips = new Sheet();
      for (let i = 0; i < 3; i++) {
        const o = i * 120 + start, p = (y, x) => at(y, o + x);
        face(tips, [p(76, -10), p(76, 10), at(90, 0)]);
        face(tips, [p(76, -10), p(76, 10), p(72, 20), p(69, 8), p(69, -10), p(72, -20)], 1);
      }
      const bracts = () => {
        const s = new Sheet(), stalk = [], phase = start + 36, p = (y, x) => at(-y, phase + x);
        for (let i = 0; i < 3; i++) {
          const o = i * 120;
          stalk.push(p(81, o), p(81, o + 60));
          for (const v of sides) ribbon(s, [[81, 0], [72, 22], [61, 31], [50, 23], [40, 0]].map(([y, w]) => w ? [p(y, o), p(y, o + v * w)] : [p(y, o)]));
        }
        face(s, stalk);
        return art(s, lat, 1.07, pal => {
          const [d, m, l] = byLight(pal), green = pal.real ? [119, 163, 64] : m, deep = mix(green, d, .3);
          return ({ lat: y, lon }) => {
            if (y < -81) return mix(green, l, .45);
            const x = Math.abs(wrap(lon - phase, 120)) * cos(y);
            return mix(deep, l, .5 * cover(x - .9) + .2 * Math.max(0, cos((y - x) * 40)) ** 2);
          };
        }, rot);
      };
      return ready([bracts(), petals(0), petals(1), rays(r.pick([17, 18]), 0), rays(r.pick([18, 19]), 1), stamens(), layer(tips, lat, .8, (d, m, l, real) => [l, real ? [146, 186, 55] : m], rot)]);
    } },
  { id: 'gahusk', name: '酸浆灯', lat: 75, bare: true, tight: 1.16,
    hues: hues([255, 184, 83], [144, 29, 24], [254, 74, 17], [255, 220, 128]),
    make(r, lat) {
      const rot = tilt(r.num(-24, 24)), skin = new Sheet(), threads = new Sheet(), n = r.pick([8, 9, 10]), D = 360 / n;
      // 大脉两端收尖。薄皮从中段烂掉，脉间剩下几块深浅不一的橘红。
      const ys = [-75, -60, -48, -36, -24, -12, 0, 12, 24, 36, 48, 60, 73];
      for (let i = 0; i < n; i++) {
        const o = (i + .5) * D, rib = (j, v) => at(ys[j], o + v * (j === 0 || j === 12 ? 0 : 2.5 / cos(ys[j])) + sin(ys[j] * 3) * 4);
        ribbon(skin, ys.map((y, j) => (j === 0 || j === 12 ? [0] : sides).map(v => rib(j, v))), j => j < 3 || j > 8 ? 0 : 2);
        const gap = (j, v) => v ? at(ys[j], o + D - 2.5 / cos(ys[j]) + 4 * sin(ys[j] * 3)) : rib(j, 1);
        const path = range(11, j => at(ys[j + 1] + r.num(-3, 3), o + D * .5 + r.num(-2, 2)));
        const top = r.int(8, 10), low = r.int(2, 4);
        for (let v = 0; v < 2; v++) for (let j = 1; j < 11; j++) {
          const row = [gap(j, v), path[j - 1], path[j], gap(j + 1, v)];
          skin.face(row, { line: 'line', color: j % 3 ? 1 : 0, fill: (j < low || j > top) && r.odds(.8) });
        }
        wire(skin, [rib(0, 0), path[0]]); wire(skin, [rib(12, 0), path[10]]);
        const vein = (j, k) => at(j * 8 - 56, o + k * D + 5 * sin(j * 61));
        wire(threads, range(15, j => vein(j, 0)));
        for (let j = 1; j < 14; j += 2) {
          const x = o + .5 * D + r.num(-1.5, 1.5), y = j * 8 - 56 + r.num(-1, 1);
          wire(threads, [vein(j, 0), at(y - 3, x - 3), at(y + 3, x + 3), vein(j, 1)]);
        }
      }
      face(skin, range(n, i => at(73, (i + .5) * D + 4 * sin(73 * 3))), 0);
      const key = FRONT + r.num(-36, 28);
      const fruit = easel(globe(lat), pal => {
        const [d, m, l] = byLight(pal);
        return ({ lat: y, lon }) => {
          const x = wrap(lon - key), t = Math.hypot(x * .8, y - 24);
          return t < 9 ? glow(l) : ramp([l, m, m, d], .32 + (35 - y) / 125 + .03 * cos(7 * x) + .14 * sin(x) - .29 * cover(t - 23, 23));
        };
      }, { ratio: r.num(.44, .54), rot, along: true });
      return ready([layer(skin, lat, 1, (d, m, l) => [mix(d, m, .5), m, mix(m, l, .42)], rot),
        { sheet: plain(threads, lat), ratio: .91, rot, colors: p => () => [...(p.edge ?? shade(p.line, .72)).map(Math.round), 255] }, fruit]);
    } },
  { id: 'gaflying', name: '飞鱼出水', lat: 30, bare: true, tight: 1.16,
    hues: hues([126, 179, 201], [14, 49, 80], [47, 153, 172], [246, 247, 215]),
    make(r, lat) {
      const dir = r.pick(sides);
      const shoal = (n, ratio, liftBy, turn) => {
        const s = new Sheet(), D = 360 / n, phase = FRONT + turn, lean = r.num(.1, .26), size = r.num(.86, 1.02);
        // 尾鳍下叶更长。大胸鳍上的鳍条都从鳃后斜着伸出去。
        for (let i = 0; i < n; i++) {
          const p = (x, y) => at((y + x * lean) * size, phase + i * D + x * size * dir);
          const body = [[-25, -2.6, 2.6], [-13, -5, 4], [7, -8, 6], [22, -6, 6], [31, -1, -1]];
          ribbon(s, body.map(([x, a, b]) => (a === b ? [a] : [a, b]).map(y => p(x, y))));
          face(s, [[-25, -2.6], [-25, 2.6], [-36, 11], [-32, 0], [-40, -14]].map(q => p(...q)));
          face(s, [[7, 6], [-13, 4], [-13, 24]].map(q => p(...q)));
          face(s, [[-13, 4], [-28, 13], [-33, 28], [-13, 24]].map(q => p(...q)));
          face(s, [[7, -8], [-13, -5], [-26, -18], [-14, -18]].map(q => p(...q)));
        }
        return art(s, lat, ratio, pal => {
          const [d, m, l] = byLight(pal), black = shade(d, .35), silver = mix(l, white, .55);
          return ({ lon, lat }) => {
            const x = wrap(lon - phase, D) / (dir * size), y = lat / size - x * lean, eye = Math.hypot(x - 20, y - 1);
            if (eye < 3.9) return eye < 2.4 ? black : l;
            if (x > 10 && x < 15 && Math.abs(x - 12 - y * y * .06) < 1) return d;
            if (x < -25 && y < 9) return y < -6 ? m : d;
            if (y > 4 + .14 * (x + 10) || y < -7 + .12 * (x - 4)) {
              const a = Math.atan2(Math.abs(y) - 1, 8 - x);
              return mix(mix(m, silver, .23 + y / 52), d, .79 * Math.max(0, Math.cos(a * 39)) ** 2 + .1);
            }
            return y > 1 ? d : y > -1 ? m : y > -3 ? glow(silver) : mix(l, m, .29);
          };
        }, chain(spin(at(0, FRONT + 90), ratio > .8 ? r.num(5, 10) : -3), tilt(liftBy)));
      };
      const waves = (n, ratio, y, offset) => {
        const s = new Sheet(), step = 360 / n;
        for (let i = 0; i < n; i++) {
          const p = (x, h) => at(y + h, (i + x) * step + offset);
          ribbon(s, [[[0, 0], [0, 7]], [[.45, -5], [.45, 4]], [[.78, -1], [.78, 10]], [[1, 0], [1, 7]]].map(row => row.map(q => p(...q))));
          face(s, [p(.45, 4), p(.78, 10), p(.61, 16)], 1);
        }
        return layer(s, lat, ratio, (d, m, l) => [ratio === 1 ? d : m, l]);
      };
      return ready([shoal(3, .9, r.num(-16, 4) * dir, 0), shoal(r.pick([3, 4]), .64, r.num(23, 48) * dir, r.num(38, 80)),
        waves(r.int(10, 12), 1, -23, 0), waves(r.int(12, 15), .78, -18, 12)]);
    } },
  { id: 'gafern', name: '蓝晒蕨叶', lat: 75, bare: true, tight: 1.12,
    hues: hues([185, 222, 238], [5, 32, 98], [34, 109, 171], [242, 246, 220]),
    make(r, lat) {
      const n = r.pick([4, 5]), D = 360 / n, phase = FRONT + r.num(-10, 10), dir = r.pick(sides), s = new Sheet();
      const curl = r.num(6, 12), stem = y => dir * (curl * sin(y * 2.7) + .14 * y);
      // 藤往上爬，每对小叶往两边张开，越靠尖越小。主脉是框架，叶间全空。
      for (let i = 0; i < n; i++) {
        const o = phase + D * i, p = (x, y) => at(y, o + stem(y) + x), h = r.num(.78, 1);
        wire(s, range(7, j => p(0, -52 + j * 16)));
        for (let j = -3; j <= 2; j++) for (const v of sides) {
          const y = j * 16 - 4, x = D * .4 * v * (.55 + h * .45) * r.num(.94, 1.02) * (1 - .17 * (y / 50) ** 2);
          wire(s, [p(0, y), p(x * .25, y + 6)]);
          face(s, [p(x * .25, y + 6), p(x * .52, y + 1), p(x * .83, y + 4), p(x, y + 12), p(x * .61, y + 11)]);
        }
        face(s, [p(0, 44), p(10, 52), p(0, 60), p(-10, 52)]);
      }
      const fog = noise(r), rows = r.int(5, 7);
      const paper = easel(globe(lat), pal => {
        const [d, m, l] = byLight(pal);
        return ({ lon, lat: y, x, z }) => {
          const u = wrap(lon + stem(y) * 1.25 - 12, 360 / rows) * cos(y);
          const a = Math.abs(u), width = (134 / rows) * Math.max(.12, cos(y * 1.24)), t = a / width;
          const v = wrap(y - 11 * t + 3 * sin(t * 180) + 4 * sin(lon * rows), 7);
          const grain = fog(x * 8, z * 8, y / 7, 3), leaf = cover(t - 1, .1) * cover(Math.abs(v) - 2.8 * Math.sqrt(Math.max(0, 1 - t ** 2)));
          const shadow = Math.max(cover(a - 1.15), leaf);
          return mix(mix(d, m, .2 + .3 * grain + .14 * sin(y * 3)), mix(m, l, .52), shadow * (.7 + .4 * grain));
        };
      }, { ratio: .89, along: true, rot: tilt(r.num(-34, 34)) });
      return ready([art(s, lat, 1, pal => {
        const [, m, l] = byLight(pal);
        return ({ lat: y, lon }) => {
          const u = Math.abs(wrap(lon - phase - stem(y), D)), dist = Math.abs(wrap(y - .35 * u, 16));
          return mix(l, m, .41 * cover(dist - .8) + .09 * (1 + cos((u - y) * 63)));
        };
      }, tilt(r.num(-24, 24))), paper]);
    } },
  { id: 'gamoth', name: '月神蛾', lat: 60, bare: true, tight: 1.11,
    hues: hues([138, 148, 96], [56, 31, 51], [128, 166, 83], [251, 244, 169]),
    make(r, lat) {
      const s = new Sheet(), angle = r.pick(sides) * r.num(6, 32), fan = r.num(.82, 1.02), bend = r.num(-8, 7);
      // 两只隔着藤蔓飞。前后翅接在同一块胸上，后翅拖着两条弯尾。
      for (const o of [FRONT, FRONT + 180]) {
        const shape = (x, y) => at(y, o + x * fan);
        ribbon(s, [[23, 0], [17, 5], [0, 4], [-16, 3], [-27, 0]].map(([y, w]) => (w ? sides : [0]).map(v => shape(v * w, y))));
        for (const v of sides) {
          const p = (x, y) => shape(v * x, y);
          wire(s, [p(5, 17), p(10, 30), p(21, 37)], 1);
          ribbon(s, [[[5, 17], [4, 0]], [[22, 25], [18, -4]], [[41, 31], [38, 1]], [[57, 35], [55, 16]], [[66, 25]]].map(row => row.map(q => p(...q))));
          face(s, [[4, 0], [18, -4], [21, -23], [12, -19]].map(q => p(...q)));
          face(s, [[18, -4], [38, 1], [40, -12], [31, -22], [21, -23]].map(q => p(...q)));
          ribbon(s, [[[21, -23], [31, -22]], [[22, -35], [29, -34]], [[32 + bend, -45], [41 + bend, -44]], [[48 + bend, -57]]].map(row => row.map(q => p(...q))));
        }
      }
      const wings = art(s, lat, 1, pal => {
        const [d, m, l] = byLight(pal), pearl = mix(l, white, .65), wine = pal.real ? [125, 51, 65] : d;
        return ({ lat: y, lon }) => {
          const x = Math.abs(wrap(lon - FRONT, 180)) / fan;
          if (x < 5) return Math.abs(y - 17) < 2 ? wine : mix(pearl, m, .17 * (1 + sin(y * 67)));
          const upper = y > -5 + .22 * (x - 17), edge = y - 15 - .48 * x;
          if (upper && edge > -3) return edge > 1.5 ? d : wine;
          const a = Math.atan2(y - 3, x - 1), eye = Math.hypot(x - (upper ? 29 : 23), y - (upper ? 14 : -12));
          if (eye < 7) return ramp([pearl, pearl, m, d, d, wine, l], eye / 7);
          if (upper && x > 27 && x < 32 && y > 14) return d;
          const rib = Math.max(0, cos(a * 1300)) ** 5, band = x - .27 * y - 39 + 2 * cos(y * 31);
          return mix(l, m, .2 + .45 * rib + .55 * cover(Math.abs(band) - 1) + .27 * cos(y * 4 - x * 3));
        };
      }, tilt(angle));
      const garden = new Sheet(), count = r.int(9, 11);
      for (let i = 0; i < count; i++) {
        const o = i * 360 / count, p = (x, y) => at(y, o + x + 9 * sin(y * 3));
        wire(garden, range(5, j => p(0, -40 + 20 * j)));
        for (const y of [-40, 0, 40]) {
          const v = y ? 1 : -1;
          face(garden, [p(0, y), p(v * 11, y + 4), p(v * 16, y + 17), p(v * 9, y + 13)], i % 2);
        }
      }
      return ready([wings, layer(garden, lat, .84, (d, m) => [m, mix(m, d, .48)], tilt(-angle - 14)),
        easel(globe(60), pal => {
          const [d, m, l] = byLight(pal), berry = pal.real ? [217, 52, 25] : m;
          return ({ lon, lat }) => {
            const x = wrap(lon - FRONT + 27 * sin(lat * 3), 60) * cos(lat), y = Math.abs(lat) - 34;
            const dist = Math.min(Math.hypot(x - 6, y + 7), Math.hypot(x + 4, y - 1), Math.hypot(x + 3, y + 11));
            return dist < 1.5 ? l : dist < 4 ? berry : mix(d, m, .11 + .1 * sin(lon * 9));
          };
        }, { ratio: .72, along: true })]);
    } },
  { id: 'gaflamingo', name: '火烈鸟', lat: 75, bare: true, tight: 1.12,
    hues: hues([180, 95, 77], [129, 19, 36], [248, 76, 66], [255, 233, 204]),
    make(r, lat) {
      const bird = new Sheet(), lagoon = new Sheet(), dir = r.pick(sides), width = r.num(.88, .99), reach = r.num(-5, 4);
      // 奥杜邦把鸟脖子压成弯钩，好让整只鸟站进纸里。这里让喙够到最外面那圈水。
      for (const o of [FRONT, FRONT + 180]) {
        const p = (x, y) => at(y, o + x * dir * width);
        const strip = rows => ribbon(bird, rows.map(row => row.map(q => p(...q))));
        const neck = [[[-12, 36], [-10, 14]], [[-24, 37], [-25, 25]], [[-39, 34], [-34, 25]],
          [[-48, 24], [-40, 21]], [[-48, 10], [-40, 12]], [[-39, -3], [-33, 3]], [[-34, -11], [-26, -8]]];
        strip(neck);
        face(bird, [[-34, -11], [-26, -8], [-19, -15], [-21, -21], [-29, -25], [-37, -20]].map(q => p(...q)));
        face(bird, [[-37, -20], [-29, -25], [-38, -29], [-41, -36], [-47, -31], [-45, -25]].map(q => p(...q)));
        strip([neck[0], [[4, 43], [4, 7]], [[23, 46], [23, 8]], [[40, 36], [41, 13]], [[59, 17], [54, 10]], [[65, 4]]]);
        // 两条长腿错开一步，迎水的那只蹼伸在前面。
        for (const [x, d] of [[4, -7], [23, 8]]) {
          const mid = x + d, foot = x + d * 2 + reach;
          strip([[[x, x === 4 ? 7 : 8]], [[x - 2.5, -2], [x + 2.5, -2]], [[mid - 2.5, -15], [mid + 2.5, -15]], [[foot - 3, -35], [foot + 3, -35]]]);
          face(bird, [[foot - 3, -35], [foot + 3, -35], [foot - 4, -41], [foot - 18, -39]].map(q => p(...q)));
        }
      }
      const feathers = sketch([
        { tone: 4, p: [[16, 14], [40, 26], [61, 13], [66, 3], [50, 10], [31, 9]] },
        ...range(10, j => {
          const x = 41 - j * 4, y = 25 + 9 * sin(j * 19);
          return { tone: 1 + j % 3, p: [[x - 8, y], [x + 6, y - 2], [x + 19, 13 + j * .4], [x + 5, 17], [x - 5, 23]] };
        }),
        ...range(7, j => ({ tone: 3, wide: 1.5, p: [[5 + j * 4, 39], [3 + j * 4, 33], [8 + j * 4, 27]] })),
        { tone: 3, wide: 2.6, p: [[-10, 30], [-25, 34], [-37, 31], [-45, 21], [-44, 11], [-36, 0], [-31, -10]] },
        { tone: 5, p: [[-40, -21], [-33, -17], [-25, -18], [-29, -24], [-37, -30], [-47, -25]] },
        { tone: 4, p: [[-47, -25], [-37, -30], [-40, -38], [-50, -34]] },
        { tone: 0, wide: 1.5, p: [[-32, -21], [-41, -25], [-43, -30]] },
        dot(-29, -16, 4, 4, 5), dot(-29, -16, 2.7, 2.7, 4), dot(-29, -15, .85, .85, 5)
      ]);
      const flamingo = art(bird, lat, .9, pal => {
        const [d, m, l] = byLight(pal), colors = [d, m, mix(d, m, .49), mix(m, l, .5), pal.real ? [35, 31, 42] : shade(d, .37), l];
        return ({ lon, lat: y }) => {
          const x = wrap(lon - FRONT, 180) / (dir * width);
          return feathers(x, y, ramp([d, m, m, colors[3]], (y + 13) / 55), colors);
        };
      }, spin(at(0, FRONT + 90), r.num(-3, 3)));
      const sky = noise(r), tide = r.num(-12, -5);
      // 原图的八只远鸟从腿间经过，倒影到水面就散开。
      const flock = sketch(range(8, i => {
        const x = i * 45 - 164 + r.num(-7, 7), y = tide - r.num(3, 10), h = r.num(7, 12);
        return [dot(x, y + h, 6, 3, 0),
          { tone: 0, wide: 2.1, p: [[x - 4, y + h], [x - 7, y + h + 4], [x - 5, y + h + 9], [x - 8, y + h + 10]] },
          ...sides.map(v => ({ tone: 1, wide: 1.2, p: [[x + v, y + h - 2], [x + v * 2, y]] })),
          { tone: 2, wide: 1.6, p: [[x - 7, y - 1], [x + 6, y - 1]] }];
      }).flat());
      const water = easel(globe(lat), pal => {
        const [d, m, l] = byLight(pal), blue = pal.real ? [98, 168, 187] : mix(d, m, .5);
        const colors = [mix(l, m, .52), mix(d, l, .43), l];
        return ({ lat: y, x, z, lon }) => {
          const mist = sky(x * 5, y / 4, z * 5, 2);
          const bg = y > tide ? mix(l, blue, .45 * Math.exp((tide - y) / 13) + .06 * mist)
            : mix(blue, l, .34 + .28 * sky(x * 5, y * 1.45, z * 5) + .15 * cos(y * 68 + mist * 45));
          return flock(wrap(lon - FRONT), y, bg, colors);
        };
      }, { ratio: .82, along: true });
      for (let i = 0; i < 9; i++) {
        const o = i * 40, y = r.num(-26, -19);
        for (let j = 0; j < 2; j++) {
          const p = (x, a) => at(y + a - j * 14, o + x + j * 16);
          face(lagoon, [p(-16, 0), p(0, 3.6), p(17, 0), p(3, -3)], j);
        }
      }
      return ready([flamingo, water, layer(lagoon, lat, 1, (d, m, l, real) => [real ? [73, 142, 155] : m, l])]);
    } },
  { id: 'gaoctopus', name: '玻璃章鱼', lat: 75, bare: true, tight: 1.13,
    hues: hues([224, 128, 90], [14, 62, 77], [217, 79, 41], [255, 212, 146]),
    make(r, lat) {
      const s = new Sheet(), base = FRONT + r.num(-17, 17), rows = [26, 42, 59, 75], wav = r.num(13, 20), dir = r.pick(sides);
      const ring = (i, j) => at(rows[j], base + 22.5 * i);
      for (let i = 0; i < 16; i++) ribbon(s, rows.map((_, j) => [ring(i, j), ring(i + 1, j)]));
      face(s, range(16, i => ring(i, 3)));
      // 八条腕各自弯回来。吸盘随腕变小，靠近腕尖时两排合成一排。
      const offset = y => dir * (wav * sin((26 - y) * 5.4) - .12 * (26 - y));
      for (let i = 0; i < 8; i++) {
        const o = base + i * 45, p = (x, y) => at(y, o + x + offset(y));
        const strip = [[14, 12], [4, 9], [-7, 8], [-17, 8], [-27, 7], [-36, 6], [-45, 5], [-53, 4.4], [r.num(-65, -61), 0]]
          .slice(0, i % 2 ? 9 : 7).map(([y, w]) => (w ? sides : [0]).map(v => p(v * w, y)));
        if (!(i % 2)) strip.push([p(dir * 7, -54)]);
        for (const [j, v] of sides.entries()) face(s, [ring(i * 2, 0), ring(i * 2 + v, 0), strip[0][j], p(0, 14)]);
        const [a, b] = strip[0];
        face(s, [a, p(0, 14), b, ...strip[1].slice().reverse()]);
        ribbon(s, strip.slice(1));
      }
      const mottling = noise(r), octopus = art(s, lat, 1, pal => {
        const [d, m, l] = byLight(pal), soot = shade(d, .25), wine = pal.real ? [128, 32, 31] : mix(d, m, .38), milk = mix(l, white, .4);
        return ({ lon, lat: y, x, z }) => {
          const grain = mottling(11 * x, 11 * z, y / 6, 2), a = wrap(lon - base);
          const eyeX = Math.abs(a) - 48, eyeY = y - 31, eye = Math.hypot(eyeX * .83, eyeY * 1.42);
          if (eye < 8.8) {
            if (Math.hypot(eyeX + 3, eyeY - 3) < 1.9) return glow(milk);
            if (Math.hypot(eyeX * .19, eyeY) < 1.9 || eye > 7.5) return soot;
            return l;
          }
          const u = dir * wrap(a - offset(y), 45), t = Math.max(0, Math.min(1, (20 - y) / 74)), w = 11 - t * 6;
          const skin = ramp([wine, m, l], .29 + grain * .33 + .41 * sin(y * 1.4));
          if (y > 16) return grain > .43 ? mix(l, skin, .28) : skin;
          const r1 = Math.hypot((u - .4 * w) * cos(y), wrap(y, 8)), r2 = Math.hypot((u - .9 * w) * cos(y), wrap(y + 4, 8));
          const disk = Math.min(r1, t < .6 ? r2 : 20) / (3.3 - t * 1.5);
          return disk < 1 ? disk < .44 ? wine : milk : mix(skin, wine, .47 * (1 - u / w));
        };
      }, tilt(r.num(-23, 23)));
      const shoal = new Sheet(), n = r.int(8, 11);
      for (let i = 0; i < n; i++) {
        const o = i * 360 / n, y = r.num(-28, 16), p = (a, b) => at(y + b, o + a);
        face(shoal, [p(-9, 0), p(1, 5), p(11, 1), p(1, -4)]);
        face(shoal, [p(-9, 0), p(-16, 6), p(-16, -5)], 1);
      }
      return ready([octopus, layer(shoal, lat, .79, (d, m, l) => [l, mix(l, m, .5)], tilt(r.num(-40, 40))),
        layer(globe(lat), lat, .61, (d) => [shade(d, .69)])]);
    } },
  { id: 'gaanemone', name: '海葵', lat: 60, bare: true, tight: 1.12,
    hues: [ ...hues([159, 196, 161], [16, 72, 80], [64, 165, 158], [255, 218, 131]),
      ...hues([222, 156, 121], [94, 24, 55], [213, 81, 72], [255, 229, 166]) ],
    make(r, lat) {
      const rot = lift(at(r.num(83, 88), FRONT + r.num(-31, 34))), many = r.int(12, 15);
      // 同一圈往一边弯，隔一圈换方向。尖上留个鼓包，好让人一眼看出哪根伸得更远。
      const tentacles = k => {
        const s = new Sheet(), n = many - k * 2, D = 360 / n, phase = r.num(0, D), ends = [];
        const drift = (k % 2 ? -1 : 1) * r.num(9, 14), lo = -38 + 7 * k, high = 9 + k * 11;
        for (let i = 0; i < n; i++) {
          const end = high + r.num(-9, 6), o = i * D + phase, bend = r.num(-4, 4);
          ends.push(end);
          const p = (t, w, delta = 0) => {
            const y = lo + t * (end - lo) + delta, x = o + drift * sin(210 * t) + bend * t;
            return (w ? sides : [0]).map(v => at(y, x + v * w / cos(y)));
          };
          const tube = range(6, j => p(j / 5, 6.5 - .69 * j));
          ribbon(s, tube);
          const [a, b] = p(1, 5.2, 5);
          face(s, [...tube[5], b, ...p(1, 2.6, 10).reverse(), a]);
        }
        return art(s, lat, 1 - k * .118, pal => {
          const [d, m, l] = byLight(pal), tip = pal.real ? [255, 128, 50] : m;
          return ({ lat: y, lon }) => {
            const i = mod(Math.round((lon - phase + drift / 2) / D), n);
            const h = y - ends[i], t = (y - lo) / (ends[i] - lo);
            if (h > 0) return h > 6 ? glow(l) : mix(tip, l, .1 * h);
            const x = wrap(lon - phase - drift * sin(t * 210), D);
            return ramp([d, m, l], .06 + .55 * t + .11 * cos(24 * x) + .15 * Math.max(0, cos(y * 42)) ** 4);
          };
        }, rot);
      };
      const foot = new Sheet(), n = 24;
      for (let i = 0; i < n; i++) {
        const p = (y, v) => at(y, (i + v) * 360 / n);
        ribbon(foot, [-56, -42, -29, -18, -8].map(y => [p(y, 0), p(y, 1)]), j => j === 3 || j === 0 ? 2 : i % 2);
      }
      const mouth = new Sheet();
      for (let i = 0; i < 16; i++) {
        const p = (y, v) => at(y, (i + v) * 22.5 + y * .22);
        ribbon(mouth, [-45, -22, 0, 21, 40, 58].map(y => [p(y, 0), p(y, 1)]), j => j === 4 ? 2 : i % 2);
      }
      return ready([...range(4, tentacles), layer(mouth, lat, .5, (d, m, l) => [d, m, l], rot), layer(foot, lat, .77, (d, m, l) => [d, mix(m, d, .62), mix(m, l, .42)], rot)]);
    } },
];
