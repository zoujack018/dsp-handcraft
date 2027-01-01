// 把屋顶拆开来看。沿纬线走的边保持水平，才看得出楼层。
import { at, RAD, lift, spin, chain } from '../vec.js';
import { byLight } from '../colors.js';
import { Sheet } from '../sheet.js';
import { plain, range } from '../kit.js';
import { glow, mix, ramp, shade, noise } from '../paint.js';
import { easel } from './canvas.js';
import { FRONT } from './bands.js';

const white = [255, 255, 255], cos = (a) => Math.cos(a * RAD), sin = (a) => Math.sin(a * RAD);
const mod = (x, d) => x - d * Math.floor(x / d), offset = (x, d) => mod(x + d / 2, d) - d / 2;
const lean = (a, o = FRONT) => spin(at(0, o + 90), a);
const stack = (...layers) => layers.every((l) => l.sheet) ? layers : null;
const face = (s, p, color = 0) => s.face(p.map(([x, y]) => at(y, x)), { color, line: 'line', euler: p.map(([, y], i) => y === p[(i + 1) % p.length][1]) });
const bar = (s, x, y, u, v) => s.line(s.node(at(y, x)), s.node(at(v, u)), { color: 'line', euler: y === v });
const box = (s, x, u, a, b, c) => face(s, [[x, a], [u, a], [u, b], [x, b]], c);
const course = (s, n, a, b, start = FRONT, color = 0) => range(n, (i) => box(s, start + i * 360 / n, start + (i + 1) * 360 / n, a, b, color));
// 砌石块时留最后一种颜色给框架。逐格画的那几层，框架就取脚下的颜色。
const cut = (s, lat, ratio, rot, inks) => ({ sheet: plain(s, lat), ratio, rot, colors(p) {
  const colors = inks(byLight(p), p);
  return (i) => [...(i === 'line' ? colors.at(-1) : colors[i]).map(Math.round), 255];
} });
const wash = (s, lat, ratio, rot, draw) => easel(plain(s, lat), draw, { ratio, rot, dim: 0.84 });

// 下拱两脚往里收，上拱架在细柱上。拱券一块块砌，两道之间空着。
function arcade(n, start, lamps) {
  const top = 12, foot = -30, spring = -7;
  const s = new Sheet(), w = 180 / n, a = 2.8, b = 8, base = spring - 6;
  for (let i = 0; i < n; i++) {
    const o = start + 2 * i * w, x = o - w;
    for (const y of [top, spring]) {
      const count = y === top ? 7 : 5, arch = (k, j) => [o - (w - (j ? b : a)) * cos(k * 180 / count), y + (j ? 11.3 : 16.8) * sin(k * 180 / count)];
      for (let k = 0; k < count; k++) face(s, [arch(k, 0), arch(k + 1, 0), arch(k + 1, 1), arch(k, 1)], k % 2);
    }
    if (lamps && i % lamps === 0) {
      // 拱下吊一盏灯。线挂在下拱正中，不挡柱子。
      const y = spring + 11.3 * sin(72), half = (w - b) * cos(72);
      for (const v of [-1, 1]) bar(s, o + v * half, y, o, -5);
      face(s, [[o, -5], [o + 4.6, -10], [o + 3, -15.5], [o, -20], [o - 3, -15.5], [o - 4.6, -10]], 3);
    }
    box(s, x - a, x + a, spring, top - 5, 2);
    face(s, [[x - b, top], [x - a, top], [x + a, top], [x + b, top], [x + a, top - 5], [x - a, top - 5]], 1);
    face(s, [[x - b, spring], [x - a, spring], [x + a, spring], [x + b, spring], [x + b + 1, base], [x + a, base], [x - a, base], [x - b - 1, base]], 1);
    box(s, x - a, x + a, foot + 5, base, 2);
    face(s, [[x - 5, foot], [x + 5, foot], [x + a, foot + 5], [x - a, foot + 5]], 0);
  }
  return s;
}

export default [
  { id: 'drcordoba', name: '双层拱廊', lat: 30, bare: true, tight: 1.2,
    hues: [{ line: [98, 56, 42], tones: [[50, 38, 41], [188, 54, 28], [255, 229, 180]] }], make(r, lat) {
      const n = r.pick([7, 8, 9]), m = r.pick([7, 8, 9]), x = FRONT + r.num(-6, 6), rot = lean(r.num(-2, 2));
      const rows = (k) => ([d, red, stone]) => [shade(red, k), shade(stone, k), mix(d, stone, k * 0.16), mix(stone, red, 0.18), mix(d, red, 0.28)];
      return stack(cut(arcade(n, x, r.pick([0, 2, 3])), lat, 1, rot, rows(1)),
        cut(arcade(m, x + r.num(-21, 21), 0), lat, r.num(0.67, 0.78), rot, rows(0.55)));
  } },
  { id: 'drduomo', name: '红瓦穹顶', lat: 90, bare: true, tight: 1.06,
    hues: [{ line: [98, 51, 35], tones: [[29, 73, 65], [194, 65, 34], [255, 238, 201]] }], make(r, lat) {
      const roof = new Sheet(), drum = new Sheet(), under = new Sheet(), tip = new Sheet();
      const rot = lean(r.num(-2, 2)), start = FRONT + r.num(-22, 22), open = r.pick([2, 3, 4]), bars = r.pick([8, 12, 16]), high = r.pick([23, 42, 58]);
      // 八根白肋越往上越靠拢。拆去几瓣瓦，能看到里面更小的一重穹顶。
      for (let i = 0; i < 8; i++) {
        const x = start + 45 * i, o = x - 22.5;
        const rib = (y) => Math.min(8, 2.9 / cos(y));
        for (const [a, b] of [[2, 23], [23, 42], [42, 58], [58, 72]]) {
          const l = rib(a), h = rib(b);
          face(roof, [[o - l, a], [o + l, a], [o + h, b], [o - h, b]], 0);
          if (i % open || a >= high) for (const v of [-1, 1]) face(roof, [[x, a], [x + v * (22.5 - l), a], [x + v * (22.5 - h), b], [x, b]], 1);
        }
        // 鼓座凿八个圆洞，外面一圈绿白两色的大理石。
        for (const v of [-1, 1]) for (const u of [-1, 1]) {
          const P = (a, b) => [x + a * v, -13 + b * u];
          face(drum, [P(9, 0), P(22.5, 0), P(22.5, 15), P(0, 15), P(0, 9), P(6.5, 6.5)]);
        }
      }
      for (const [a, b] of [[-34, -8], [-8, 18], [18, 42], [42, 67]]) course(under, 16, a, b);
      // 小灯亭和底座等半径，连在同张图纸上，给瓦顶留一条窄缝。
      course(drum, 8, 69, 80); course(tip, 6, 75, 85);
      tip.face(range(6, (i) => at(85, FRONT + i * 60)), { euler: true, color: 1, line: 'line' });
      const tiles = (p) => {
        const [green, red, pale] = byLight(p);
        return ({ lat: y, lon, row }) => {
          const x = Math.abs(offset(lon - start, 45)), j = (22.5 - x) * cos(y);
          if (y < 5 || y > 69) return y < 3 || y > 71 ? green : pale;
          if (j < 3.4) return j > 2.2 ? mix(green, pale, 0.6) : pale;
          return shade(red, (row % 2 ? 1.08 : 0.93) - x / 82 + 0.12 * cos((lon - start) * 80));
        };
      };
      const marble = (p) => {
        const [g, red, stone] = byLight(p);
        return ({ lat, lon }) => {
          const x = Math.abs(offset(lon - start, 45)), y = Math.abs(lat + 13), d = Math.hypot(x, y);
          if (lat > 55) return x < 10 && lat > 71 && lat < 78 ? g : stone;
          return y > 13 || d < 10 || x > 20 ? g : x > 18 || d < 11.6 ? stone : d < 13 ? red : y > 11 || x > 16 ? g : stone;
        };
      };
      const inside = (p) => {
        const [g, red, pale] = byLight(p), gold = mix(red, pale, 0.62);
        return ({ lat: y, lon }) => {
          const x = Math.abs(offset(lon - FRONT, 360 / bars));
          if (y < 4) return x < 6 && y < -4 && y > -26 ? x < 1 || Math.abs(y + 15) < 1 ? g : glow(gold) : shade(g, 0.52);
          if (y < 9 || y > 61) return g;
          if (x < 1.6) return gold;
          if (y < 21 && y < 16 + 6 * cos(x * bars / 2)) return glow(mix(red, pale, 0.34));
          return shade(red, (mod(y + x * 0.7, 4.5) < 1.5 ? 0.46 : 0.68) + 0.19 * cos(lon * bars));
        };
      };
      return stack(wash(under, lat, 0.79, rot, inside), wash(roof, lat, 0.96, rot, tiles), wash(drum, lat, 1.01, rot, marble),
        cut(tip, lat, 1.07, rot, ([g, red, stone]) => [mix(stone, g, 0.23), mix(red, stone, 0.45), g]));
  } },
  { id: 'drfresnel', name: '灯塔透镜', lat: 30, bare: true, tight: 1.12,
    hues: [{ line: [168, 103, 49], tones: [[9, 46, 61], [45, 176, 171], [255, 228, 152]] }], make(r, lat) {
      const s = new Sheet(), lamp = new Sheet(), n = r.pick([5, 6, 7]), w = 180 / n;
      const rot = lean(r.num(-2, 2)), start = FRONT + r.num(-8, 8), beams = r.pick([3, 4, 5]), grooves = r.num(4.2, 6.5);
      // 每面镜片中心留空，转到灯芯前才闪一下。铜框夹住两边的棱镜。
      for (let i = 0; i < n; i++) {
        const x = start + i * 2 * w;
        for (const a of [-1, 1]) for (const b of [-1, 1]) {
          const P = (u, v) => [x + u * a, v * b];
          face(s, [P(10, 0), P(w, 0), P(w, 22), P(17, 17), P(7, 7)]);
          face(s, [P(7, 7), P(17, 17), P(w, 22), P(w, 30), P(0, 30), P(0, 10)]);
        }
      }
      for (let i = 0; i < beams; i++) {
        const x = FRONT + 360 * i / beams;
        for (const [u, v] of [[-26, -13], [-13, 13], [13, 26]]) box(lamp, x + u, x + v, -17, 17);
      }
      const glass = (p) => {
        const [d, water, gold] = byLight(p), flash = mix(white, water, 0.2), bronze = mix(d, gold, 0.45);
        return ({ lon, lat: y }) => {
          const x = offset(lon - start, w * 2), u = w - Math.abs(x), v = 30 - Math.abs(y);
          if (u < 2.2 || v < 2.4) return u < 0.95 || v < 1.2 ? gold : bronze;
          const dist = Math.hypot(x, y), k = mod(dist - 10, grooves) / grooves, spec = cos(2 * Math.atan2(y, x) / RAD - 68);
          if (dist < 11) return glow(flash);
          if (dist > 25) return mod(y, 4.5) < 1.5 ? water : d;
          return ramp([d, water, flash, water, d], k + 0.26 * spec);
        };
      };
      const light = (p) => {
        const [d, , gold] = byLight(p), fire = p.real ? [255, 116, 24] : mix(d, gold, 0.56);
        return ({ lon, lat }) => {
          const x = Math.abs(offset(lon - FRONT, 360 / beams));
          return glow(ramp([white, gold, fire, d], Math.hypot(x / 26, lat / 20)));
        };
      };
      return stack(wash(s, lat, 1, rot, glass), wash(lamp, lat, 0.81, rot, light));
  } },
  { id: 'drnewton', name: '牛顿星空', lat: 60, bare: true, tight: 1.08,
    hues: [{ line: [148, 115, 84], tones: [[22, 21, 26], [139, 101, 72], [255, 226, 168]] }], make(r, lat) {
      const vault = new Sheet(), sky = new Sheet(), brass = new Sheet(), hoop = new Sheet(), cloud = noise(r);
      const pole = lift(at(r.num(-3, 3), FRONT + r.num(-3, 3))), n = r.pick([12, 14]), w = 180 / n, end = r.pick([51, 55, 58]);
      // 星图里最大的几颗真打穿。后一层忽明忽暗，转过去就像星星在眨眼。
      const ys = [-end, -34, -11, 11, 34, end], stars = r.num(0.46, 0.6);
      for (let j = 1; j < ys.length; j++) for (let i = 0; i < n; i++) {
        const x = i * 2 * w, a = ys[j - 1], b = ys[j], y = (a + b) / 2;
        if (r.odds(j === 1 || j === 5 ? 0.86 : 0.65)) { box(vault, x - w, x + w, a, b); continue; }
        const d = 3.4, h = d / cos(y), outer = [[x - w, a], [x + w, a], [x + w, b], [x - w, b]], inner = [[x - h, y], [x, y - d], [x + h, y], [x, y + d]];
        for (let k = 0; k < 4; k++) face(vault, [outer[k], outer[(k + 1) % 4], inner[(k + 1) % 4], inner[k]]);
      }
      // 衬里的口开得比外面大，别把中央的灯球挡住。
      for (let j = -2; j < 2; j++) course(sky, 14, j * 19, (j + 1) * 19);
      const washInk = (p) => {
        const [d, brown, paper] = byLight(p);
        return ({ x, y, z, lat }) => {
          const t = end - Math.abs(lat), milky = cloud(4 * x, 4 * y, 4 * z);
          if (t < 4) return t < 1.8 ? paper : brown;
          const spark = cloud(x * 68, y * 68, z * 68);
          if (spark > stars - milky * 0.22) return glow(mix(paper, white, 0.4));
          return mix(d, brown, 0.15 + 0.26 * milky + 0.45 * Math.exp(-t / 9) + 0.1 * z);
        };
      };
      const light = (p) => {
        const [d, brown, paper] = byLight(p);
        return ({ lon, lat }) => glow(ramp([shade(d, 0.5), brown, paper, white], 0.5 + 0.55 * cos(lon * 5 + lat * 3)));
      };
      // 夜景图的灯球只留铜圈，正中借恒星发光。
      course(brass, 16, -4, 4); course(hoop, 16, -5, 5);
      for (const v of [-1, 1]) for (let i = 0; i < 8; i++) {
        const x = FRONT + i * 45;
        bar(brass, x, v * 4, x, v * 58); bar(brass, x, v * 58, x + 45, v * 58);
      }
      const gold = ([d, brown, paper]) => [mix(brown, paper, 0.7), brown];
      return stack(wash(vault, lat, 1, pole, washInk), wash(sky, lat, 0.83, pole, light),
        cut(brass, lat, 0.37, lift(at(r.num(32, 78), FRONT + r.pick([-1, 1]) * 60)), gold), cut(hoop, lat, 0.47, lift(at(r.num(-41, -16), FRONT - r.num(15, 62))), gold));
  } },
  { id: 'drbaori', name: '月亮井', lat: 60, bare: true, tight: 1.07,
    hues: [{ line: [99, 64, 45], tones: [[67, 37, 28], [196, 132, 78], [255, 226, 168]] }], make(r, lat) {
      const pole = lift(at(r.num(-3, 3), FRONT + r.num(-3, 3))), shifts = r.pick([[0, 0, 0], [0, 10, 22], [0, -7, 4], [24, 17, 10]]);
      const runs = r.pick([2, 3, 4]), n = noise(r);
      // 方井的四条边在球面上要往中间拱。每层都留同样大的口，越往里看越小。
      const tier = (level, size) => {
        const s = new Sheet(), angle = FRONT + shifts[level], h = 0.53;
        for (let i = 0; i < 4; i++) for (let j = -3; j < 3; j++) {
          const point = (k, t) => {
            const a = Math.atan(k / 3) / RAD, y = Math.acos(h / cos(a)) / RAD;
            return [angle + i * 90 + a, t * y];
          };
          for (let k = -2; k < 2; k++) face(s, [point(j, k / 2), point(j + 1, k / 2), point(j + 1, (k + 1) / 2), point(j, (k + 1) / 2)]);
        }
        const stairs = (p) => {
          const [d, sand, pale] = byLight(p), lip = mix(sand, pale, 0.56);
          return ({ lon, lat, row }) => {
            const o = offset(lon - angle, 90), x = Math.tan(o * RAD), mid = Math.acos(h / cos(o)) / RAD;
            const v = (mid - Math.abs(lat)) / mid * 2.45, j = Math.floor(v), y = mod(v, 1);
            // 一边朝光一边背光。每一跑踏步的侧影落在下一堵墙上。
            const u = offset((x + 1) * runs / 2 + j / 2, 1) * 2, rise = 1 - Math.abs(u), step = Math.floor(rise * 6) / 6;
            const sun = cos(lon - o - angle - 38), lit = u < 0 ? lip : sand;
            let c = y < 0.09 ? pale : y < step - 0.33 ? mix(sand, d, 0.42) : y < step + 0.08 ? (row % 2 ? lit : mix(lit, pale, 0.75)) : d;
            if (Math.abs(x) > 0.96) c = d;
            return shade(c, (1 - level * 0.13) * (0.92 + 0.16 * sun));
          };
        };
        return wash(s, lat, size, pole, stairs);
      };
      const pool = new Sheet();
      for (let i = -2; i < 2; i++) course(pool, 16, i * 29, (i + 1) * 29);
      const water = (p) => {
        const [d, m, light] = byLight(p), blue = p.real ? [26, 156, 144] : m;
        return ({ lat, lon, x, y, z }) => {
          const a = n(x * 5, y * 18, z * 5, 2), wave = cos(12 * lat + 34 * a + 32 * cos(lon * 3));
          return ramp([shade(d, 0.35), blue, mix(blue, light, 0.7)], 0.53 + 0.40 * a + 0.23 * wave);
        };
      };
      return stack(tier(0, 1), tier(1, 0.81), tier(2, 0.65), easel(plain(pool, lat), water, { ratio: 0.51, dim: 0.84 }));
  } },
  { id: 'drtaut', name: '玻璃瀑布', lat: 75, bare: true, tight: 1.1,
    hues: [{ line: [27, 45, 66], tones: [[16, 56, 135], [89, 160, 95], [255, 235, 143]] }], make(r, lat) {
      const rot = lean(r.num(-2, 2)), count = r.pick([9, 11, 14]), skip = r.pick([2, 3, 4]), fall = r.pick([2, 3]);
      // 每片玻璃沿长对角折一下，抽走半块，漏出后一层的亮面。
      const glass = (n, outer) => {
        const s = new Sheet(), w = 180 / n, levels = [-13, 3, 19, 35, 50, 63, 74], o = FRONT + r.num(-w, w);
        for (let j = 1; j < levels.length - 1; j++) for (let i = 0; i < n; i++) {
          const x = o + (i * 2 + j % 2) * w, y = levels[j], tone = j * 3;
          for (const v of [-1, 1]) {
            const pts = [[x, levels[j - 1]], [x + v * w, y], [x, levels[j + 1]]];
            if (outer && (v < 0 || (i + j) % skip === 0)) s.face(pts.map(([x, y]) => at(y, x)), { fill: false, line: 'line' });
            else face(s, pts, tone + (v < 0 ? 1 : r.int(0, 1) * 2));
          }
        }
        if (outer) {
          for (let i = 0; i < n; i++) {
            const x = o + (2 * i + 1) * w;
            face(s, [[x, -13], [x + w, 3], [x + 2 * w, -13]], 0);
            box(s, x, x + 2 * w, -19, -13, 2);
          }
        }
        const inks = ([blue, moss, pale], p) => {
          const gold = p.real ? [255, 176, 23] : mix(moss, pale, 0.58);
          const colors = [blue, mix(blue, moss, 0.2), moss, mix(moss, gold, 0.42), gold, pale].flatMap((c) => [c, mix(c, white, 0.61), shade(c, 0.57)]);
          return [...colors, shade(blue, 0.4)];
        };
        return cut(s, lat, outer ? 1 : 0.86, rot, inks);
      };
      // 玻璃阶梯下有灯。把水帘拆成几截，前一截的尾巴穿过下一截的倒影。
      const w = 180 / count, water = (j) => {
        const s = new Sheet(), top = -10 - j * 16, low = top - 20, o = r.num(0, w);
        for (let i = 0; i < count; i++) {
          const x = o + i * w * 2;
          box(s, x - w, x + w, low, low + 5);
          if ((i + j) % fall !== 0) box(s, x - w, x + w, low + 5, top);
        }
        const stream = (p) => {
          const [d, moss, pale] = byLight(p), light = p.real ? [152, 242, 248] : mix(moss, pale, 0.66);
          return ({ lat, lon }) => lat < low + 4 ? glow(light) : ramp([d, mix(d, light, 0.57), light], 0.28 + 0.32 * cos(lon * count * 4) + (top - lat) / 32);
        };
        return wash(s, lat, 0.79 + j * 0.075, rot, stream);
      };
      return stack(glass(count, true), glass(count + 2, false), water(0), water(1), water(2));
  } },
  { id: 'drprison', name: '空中吊桥', lat: 60, bare: true, tight: 1.15,
    hues: [{ line: [32, 28, 26], tones: [[34, 30, 29], [129, 112, 92], [250, 236, 202]] }], make(r, lat) {
      const rot = lean(r.num(-2, 2)), o = FRONT + r.num(-12, 12), stone = new Sheet(), grain = noise(r);
      // 把大拱撑到画面两头。桥和台阶在拱后面走，不必真能走到对面。
      const n = r.pick([3, 4]), w = 180 / n;
      for (let i = 0; i < n; i++) {
        const x = o + 2 * w * i, t = x - w, b = w - 18;
        for (const [a, z] of [[-55, -35], [-35, -13], [-13, 4]]) {
          box(stone, t - 18, t - 6, a, z, 0); box(stone, t - 6, t + 6, a, z, 1); box(stone, t + 6, t + 18, a, z, 2);
        }
        const arch = (k, out) => [x - (out ? w - 6 : b) * cos(k * 15), 4 + (out ? 53 : 39) * sin(k * 15)];
        for (let j = 0; j < 12; j++) face(stone, [arch(j, false), arch(j, true), arch(j + 1, true), arch(j + 1, false)], 0);
      }
      const etch = (p) => {
        const [ink, m, paper] = byLight(p);
        return ({ lat: y, lon, row, col, x, z }) => {
          const a = offset(lon - o + w, w * 2), b = Math.abs(a), hatch = mod(col - row, 4), key = Math.floor((y + 55) / 8);
          const wall = y < 4 ? a < -6 ? ink : a < 6 ? m : paper : mix(m, paper, 0.38 + 0.44 * Math.cos(24 * Math.atan2(y - 4, w - b)));
          if (y < 4 && (mod(y + 55, 8) < 1.5 || mod(a + key * 6, 12) < 1.3)) return ink;
          return mix(wall, ink, (hatch ? 0.14 : 0.63) + 0.26 * grain(18 * x, y, 18 * z));
        };
      };
      const flip = r.pick([-1, 1]), flight = (up, ratio, shift) => {
        const s = new Sheet(), count = r.pick([10, 12]), slope = r.pick([5, 6]), x0 = o + shift;
        for (let i = 0; i < 3; i++) {
          const x = x0 + i * 120, X = (k) => x + flip * up * (k - count / 2) * 120 / count, Y = (k) => (k - count / 2) * slope + 3;
          for (let j = 0; j < count; j++) {
            const u = X(j), v = X(j + 1), y = Y(j);
            face(s, [[u, y], [v, y], [v, y - 10], [u, y - 10 - slope], [u, y - slope]], j % 3 ? 0 : 1);
            if (j % 2 === 0) {
              bar(s, u, y, u, y + 8); bar(s, u, y + 8, X(j + 2), Y(j + 2) + 8);
              if (j === 2 || j === count - 4) bar(s, u, y + 8, u, 55);
            }
          }
        }
        for (let i = 0; i < 3; i++) {
          const a = x0 + 120 * i, dx = 60 - 240 / count, b = a - flip * up * dx, c = a + flip * up * (dx - 240 / count);
          bar(s, b, 55, c, 55); bar(s, c, 55, b + flip * up * 120, 55);
        }
        return cut(s, lat, ratio, rot, ([d, m, paper]) => [up > 0 ? d : m, up > 0 ? m : paper, up > 0 ? mix(m, paper, 0.42) : d]);
      };
      return stack(wash(stone, lat, 1, rot, etch), flight(1, 0.83, r.num(-12, 12)), flight(-1, 0.64, r.num(-26, 26)));
  } },
  { id: 'drbabel', name: '巴别塔', lat: 75, bare: true, tight: 1.07,
    hues: [{ line: [93, 61, 42], tones: [[64, 53, 45], [178, 90, 51], [246, 210, 146]] }], make(r, lat) {
      const rot = lean(r.num(-2, 2)), stone = noise(r), start = FRONT + r.pick([-1, 1]) * r.num(8, 65), leanTo = r.pick([-1, 1]);
      // 大岩石只露一角。往上越砌越窄，断口边上留下一道没砌好的拱。
      const floor = (j, ratio, n, bottom, top) => {
        const s = new Sheet(), w = 180 / n, b = 0.49, o = start + j * leanTo * 18, gap = r.int(1, 2) + (j === 4 ? 1 : 0);
        const slant = (x) => 3 * sin(x - start - 34);
        for (let i = gap; i < n; i++) {
          const x = o + 2 * w * i, P = (u, t) => [x + u * w, bottom + (top - bottom) * t + slant(x + u * w)];
          if (i === gap) {
            face(s, [P(-1, 0), P(-0.5, 0), P(-0.5, 0.5), P(0.5, 0.5), P(0.5, 0), P(1, 0), P(1, 1), P(-1, 0.8)]);
          } else if (i % 5 === 0) face(s, [P(-1, 0), P(1, 0), P(1, 1), P(-1, 1)]);
          else face(s, [P(-1, 0), P(-b, 0), P(-b, 0.42), P(0, 0.65), P(b, 0.42), P(b, 0), P(1, 0), P(1, 1), P(-1, 1)]);
        }
        const masonry = (p) => {
          const [d, rust, light] = byLight(p), rock = mix(rust, light, 0.64 - j * 0.11);
          return ({ lon, lat, x, y, z, row }) => {
            const a = offset(lon - o, 2 * w) / w, h = (lat - bottom - slant(lon)) / (top - bottom), ink = stone(25 * x, 25 * y, 25 * z);
            if (h > 0.91) return light;
            if (h > 0.8) return d;
            if (h > 0.65 && Math.abs(a) < 0.21) return shade(d, 0.6);
            const panel = a > 0.74 ? light : a < -0.76 ? mix(d, rust, 0.32) : rock;
            return shade(panel, 0.88 + 0.27 * ink + (row % 3 ? 0.15 : -0.13));
          };
        };
        return wash(s, lat, ratio, rot, masonry);
      };
      const rock = new Sheet(), top = new Sheet();
      for (let i = -2; i < 2; i++) course(rock, 14, 29 * i, 29 * (i + 1));
      for (let i = 0; i < 7; i++) {
        const x = start + i * 36, y = r.pick([62, 68, 74]);
        for (const [a, b] of [[44, 56], [56, 62], [62, 68], [68, 74]]) if (b <= y) box(top, x, x + 36, a, b, i % 2);
      }
      // 顶上还留着吊料的木架，背后的塔身还没合龙。
      bar(top, start - 57, 45, start - 57, 59.5); bar(top, start - 57, 59.5, start - 57, 74);
      bar(top, start - 90, 74, start - 57, 74);
      bar(top, start - 57, 74, start - 30, 74);
      bar(top, start - 57, 59.5, start - 90, 74);
      bar(top, start - 30, 74, start - 30, 56);
      const crag = (p) => {
        const [d, rust, pale] = byLight(p);
        return ({ x, y, z, lat }) => mix(d, lat < 10 ? mix(d, pale, 0.64) : rust, 0.46 + stone(x * 11, y * 3, z * 11, 2));
      };
      return stack(floor(0, 1.12, r.pick([14, 16]), -39, -13), floor(1, 0.97, 16, -23, 1), floor(2, 0.83, 14, -6, 16),
        floor(3, 0.69, 12, 12, 35), floor(4, 0.75, 9, 27, 51),
        cut(top, lat, 0.81, rot, ([d, m, pale]) => [m, mix(m, pale, 0.36), d]), wash(rock, lat, 0.59, rot, crag));
  } },
  { id: 'drloue', name: '穿屋河', lat: 75, bare: true, tight: 1.13,
    make(r, lat) {
      const arch = new Sheet(), stream = new Sheet(), step = new Sheet(), o = FRONT + r.num(-12, 12), rot = lean(r.num(-3, 6));
      const rock = noise(r), k = r.pick([10, 12, 14]), radius = r.pick([31, 37]), span = r.pick([12, 16, 20]);
      // 两头都有一个筒口。券石对着圆心砌，河从下面过。
      for (let i = 0; i < 2; i++) {
        const a = o + i * 180;
        const P = (j, t) => [a + Math.atan2(cos(j * 180 / k) * sin(t), cos(t)) / RAD, Math.asin(sin(j * 180 / k) * sin(t)) / RAD];
        for (let j = 0; j < k; j++) {
          face(arch, [P(j, radius), P(j, 49), P(j + 1, 49), P(j + 1, radius)], j % 2);
          face(arch, [P(j, 49), P(j, 57), P(j + 1, 57), P(j + 1, 49)], 2);
          // 两面拱之间搭起筒顶，顶心留一道缝。
          if (i === 0) for (const [a, b] of [[57, 73], [73, 90], [90, 107], [107, 123]]) {
            if (Math.min(Math.abs(j - k / 2), Math.abs(j + 1 - k / 2)) * 180 / k < 15 && (a === 90 || b === 90)) continue;
            face(arch, [P(j, a), P(j, b), P(j + 1, b), P(j + 1, a)]);
          }
        }
        for (const v of [1, -1]) for (const [x, y] of [[radius, 49], [49, 57], [57, 73], [73, 90]]) {
          const u = a + v * x, b = a + v * y;
          box(arch, u, b, -26, -6, 1); box(arch, u, b, -6, 0, 2);
        }
      }
      // 沿着水平方向一层层放大，让水从暗处漫过前沿。
      course(stream, 16, -18, 1);
      for (let i = 0; i < span; i++) {
        const x = FRONT + i * 360 / span, h = 360 / span;
        face(step, [[x, -14], [x + h, -14], [x + h, -31], [x + h * 0.72, -r.num(36, 40)], [x + h * 0.28, -r.num(36, 40)], [x, -31]]);
      }
      const stone = (p) => {
        const [d, m, pale] = byLight(p), brick = mix(d, pale, 0.7);
        return ({ lon, lat: y }) => {
          const x = Math.abs(offset(lon - o, 180)), dist = Math.acos(cos(x) * cos(y)) / RAD;
          if (y > 0 && dist > 57) return mod(y, 9) < 2 ? mix(d, pale, 0.32) : mix(d, pale, 0.57);
          if (y < 0) {
            if (y > -5 || y < -23) return y < -1 && y > -4 ? pale : mix(d, m, 0.33);
            const u = offset(x - 41, 16);
            return Math.abs(u) < 4.5 && y > -20 && y < -9 ? shade(d, 0.34) : brick;
          }
          if (dist > 54 || dist < radius + 2) return d;
          if (dist > 49) return pale;
          const a = Math.atan2(sin(y), sin(x) * cos(y)) / RAD;
          return mix(brick, pale, mod(a * k / 180, 1));
        };
      };
      const river = (p) => {
        const [d, m, pale] = byLight(p), glint = mix(pale, white, 0.65);
        return ({ lat: y, x, z }) => {
          const a = rock(22 * x, y / 15, 22 * z, 2), b = rock(42 * x, y / 2, 42 * z);
          return y > -2 || Math.abs(y + 15) < 2 || y < -34 + b * 4 ? glow(glint) : ramp([shade(d, 0.5), m, glint], 0.49 + a * 0.64 + b * 0.17);
        };
      };
      // 透过拱洞看版画远处的山谷，几道山脊横着过，眼前的水往下淌。
      const hills = new Sheet(), mist = r.num(12, 20);
      course(hills, 16, -12, 9); course(hills, 16, 9, 33);
      const valley = (p) => {
        const [d, m, pale] = byLight(p);
        return ({ lat: y, lon, x, z }) => {
          const a = 14 + 13 * sin(5 * (lon - o) + 12 * mist) + 9 * rock(7 * x, 0, 7 * z, 2);
          const b = 22 - 11 * cos(4 * (lon - o) - 9 * mist) + 8 * rock(9 * x, 6, 9 * z);
          if (y < a) return mix(shade(d, 0.44), m, 0.09 + 0.35 * sin(lon * 65) ** 4);
          if (y < b) return mix(d, pale, 0.52);
          return mix(pale, m, (y - mist) / 19);
        };
      };
      return stack(wash(arch, lat, 1, rot, stone), wash(stream, lat, 0.85, rot, river),
        wash(step, lat, 0.94, rot, river), wash(hills, lat, 0.71, rot, valley));
  } },
  { id: 'drsamrat', name: '巨石日晷', lat: 45, bare: true, tight: 1.16,
    hues: [{ line: [80, 49, 29], tones: [[54, 33, 31], [220, 136, 42], [255, 240, 196]] }], make(r, lat) {
      const east = new Sheet(), west = new Sheet(), hand = new Sheet(), rail = new Sheet();
      const ticks = r.pick([24, 30, 36]), side = r.pick([-1, 1]), rise = r.num(36, 70) * side, tilt = r.num(-22, -11), axis = lean(tilt);
      // 读数的两把弧尺分开转，每隔四小格伸出一根长齿。墙尖在两尺之间划过。
      for (const v of [-1, 1]) {
        const s = v > 0 ? east : west;
        for (let i = 0; i < 8; i++) {
          const x = FRONT + v * (i * 12 + 4), u = x + v * 12;
          face(s, [[x, -15], [u, -15], [u, 7], [x + v * 5, 7], [x, 7]]); box(s, x, x + v * 5, 7, 14);
        }
        // 背面也是一座：两把弧尺照样从墙根往两边张开，和前面那两把接成一整圈。
        for (let i = 0; i < 6; i++) {
          const x = FRONT + 180 - v * (i * 11.6 + 4), u = x - v * 11.6;
          face(s, [[x, -15], [u, -15], [u, 7], [x - v * 5, 7], [x, 7]]); box(s, x, x - v * 5, 7, 14);
        }
      }
      const scale = (p) => {
        const [d, ochre, pale] = byLight(p);
        return ({ lon, lat }) => {
          const a = Math.abs(offset(lon - FRONT, 360)), x = a < 102 ? mod(a - 4, 12) : mod((176 - a) * 12 / 11.6, 12);
          if (lat < -12 || lat > 5) return ochre;
          if (lat < -9 || x < 1.45 || (lat > -1 && mod(x, 3) < 1.5)) return d;
          return pale;
        };
      };
      for (const o of [FRONT, FRONT + 180]) {
        for (let j = 0; j < 6; j++) {
          const x = o + side * (j * 24 - 72), u = x + side * 24;
          face(hand, [[x, -14], [u, -14], [u, 14.5 - 4 * (j + 1)], [x, 14.5 - 4 * j]]);
        }
        face(hand, [[o + side * 72, -14], [o + side * 93, -14], [o + side * 72, -9.5]]);
      }
      // 中间是同一座天文台里的圆石楼（罗摩仪）：上下两层尖拱，楼上敞着口，腰上还是那圈暗轨。光从拱洞里透出来。
      const w = 1080 / ticks, h = 0.15 * w;
      for (let i = 0; i < ticks / 3; i++) {
        const c = FRONT + (i + 0.5) * w, half = c + w / 2;
        face(rail, [[c - h, 3], [c, 3], [c + h, 3], [c + h, 20], [c, 20], [c - h, 20]], 2);
        face(rail, [[c - h, -38], [c + h, -38], [c + h, -20], [c, -20], [c - h, -20]], 2);
        box(rail, c - h, c + h, -45, -38, 4); box(rail, c + h, c + w - h, -45, -38, 4);
        for (const [x, u] of [[c - w / 2, c - h], [c - h, c], [c, c + h], [c + h, half]]) rail.face([at(-3, x), at(-3, u), at(3, u), at(3, x)], { color: 0, line: 1, euler: [true, false, true, false] });
        for (const v of [-1, 1]) {
          const a = c + v * h, b = c + v * (0.6 * h + 0.2 * w), o = c + v * w / 2;
          face(rail, [[c, 20], [a, 20], [b, 27], [o, 32], [o, 38], [c, 38]], 3);
          face(rail, [[c, -20], [a, -20], [b, -13], [o, -8], [o, -3], [a, -3], [c, -3]], 3);
          box(rail, c, o, 38, 45, 4);
        }
      }
      const wall = (p) => {
        const [d, ochre, pale] = byLight(p);
        return ({ lon, lat }) => {
          const x = side * offset(lon - FRONT, 180) + 72, h = 14 - x / 6 - lat;
          return h < 3 ? pale : lat < -11 ? d : h < 6 && mod(x, 4.5) < 2.2 ? d : ochre;
        };
      };
      return stack(wash(east, lat, 1, axis, scale), wash(west, lat, 0.89, axis, scale),
        wash(hand, lat, 0.81, chain(spin(at(0, FRONT), -rise), lean(r.num(-4, 4))), wall),
        cut(rail, lat, 0.65, axis, ([d, ochre, stone]) => [d, stone, mix(d, ochre, 0.4), mix(d, ochre, 0.6), shade(mix(ochre, stone, 0.5), 0.74), mix(shade(d, 0.85), ochre, 0.1)]));
  } },
];
