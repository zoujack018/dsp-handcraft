// 把金工、玻璃和建筑上透光的地方真的挖空，让后面的光能走动。
import { RAD, at, chain, lift, spin } from '../vec.js';
import { byLight } from '../colors.js';
import { plain, range } from '../kit.js';
import { Sheet } from '../sheet.js';
import { glow, mix, noise, ramp, shade } from '../paint.js';
import { easel, globe } from './canvas.js';
import { FRONT } from '../frieze.js';

const white = [255, 255, 255], sides = [-1, 1], sin = (x) => Math.sin(x * RAD), cos = (x) => Math.cos(x * RAD);
const wrap = (x, d) => x - d * Math.round(x / d);
const lean = (deg) => spin(at(0, FRONT), deg);
const hues = (line, ...tones) => [{ line, tones }];
const layers = (...all) => all.every((l) => l.sheet) ? all : null;
// 同一张小样可以翻过来画。横向按经度，纵向按纬度，横线走纬圈才不会鼓包。
function pen(s, o, w = 1, y = 0, h = 1) {
  const pt = ([a, b]) => at(y + h * b, o + w * a);
  const face = (color, ...p) => s.face(p.map(pt), { color, line: 'line', euler: true });
  const line = (...p) => p.slice(1).forEach((b, i) => s.line(s.node(pt(p[i])), s.node(pt(b)), { euler: true, color: 'line' }));
  return { face, line };
}
function band(s, n, lo, hi, color, start = FRONT) {
  const d = 360 / n;
  for (let i = 0; i < n; i++) pen(s, start + i * d).face(typeof color === 'function' ? color(i) : color, [0, lo], [d, lo], [d, hi], [0, hi]);
}
// 金属棱面和珐琅都要看得出厚薄。第 4 色起从壳色调，框架单独勾边。
const enamel = (s, lat, ratio, dye, rot) => ({
  sheet: plain(s, lat), ratio, ...(rot && { rot }), colors: (pal) => {
    const [a, b, c] = byLight(pal), [edge, ...inks] = dye(a, b, c, pal.real);
    return (i) => [...(i === 'line' ? edge : inks[i]).map(Math.round), 255];
  },
});

// 只取胸针的铰接翅膀。前翅的长筋和后翅的扇面都留一格不烧珐琅。
const dragonfly = { id: 'dewing', name: '金翅蜓', lat: 30, bare: true, tight: 1.16,
  hues: hues([167, 114, 42], [10, 55, 68], [29, 164, 142], [255, 227, 154]),
  make(r, lat) {
    const s = new Sheet(), n = r.pick([3, 4]), width = n === 3 ? 1.12 : 0.91, flex = r.num(-1.8, 1.8), high = r.num(22, 25), tilt = r.pick(sides) * r.num(4, 12), lit = r.odds(0.5);
    for (let i = 0; i < n; i++) {
      const o = FRONT + i * 360 / n, { face } = pen(s, o, width);
      face(1, [0, 19], [6, 16], [5, 9], [0, 6], [-5, 9], [-6, 16]);
      for (const v of sides) face(2, [0, 19], [6 * v, 16], [6 * v, 21], [0, 24]);
      face(0, [0, 6], [5, 9], [5, 3], [3, -3], [-3, -3], [-5, 3], [-5, 9]);
      for (let y = -3; y > -23; y -= 5) face(y === -13 ? 2 : 1, [-3, y], [3, y], [3, y - 5], [-3, y - 5]);
      face(2, [-3, -23], [3, -23], [0, -29]);
      for (const v of sides) {
        const { face: f, line } = pen(s, o, width * v);
        const a = [5, 9], b = [5, 3], c = [16, 12], d = [20, 8.2], e = [28, high - 3], g = [31, high - 10], j = [41, high - 8];
        f(2, a, c, d, b);
        line(c, e, g, d);
        f(lit ? 3 : 1, e, [40, high], [46, high - 3], j, g);
        f(3, a, [16, 18.7], e, c);
        f(1, b, d, g, [29, 6], [16, 2.4]);
        f(lit ? 1 : 2, g, j, [29, 6]);
        const u = [12, -4], z = [21, -8 + flex], k = [31, -6 + flex * 0.5], l = [41, -5];
        f(1, b, u, [13, -9], [3, -3]);
        line(u, z, [21, -14 + flex], [13, -9]);
        f(3, b, [19, -2], z, u);
        f(2, [19, -2], [32, 0], k, z);
        f(3, [32, 0], [42, 0], l, k);
        f(lit ? 1 : 3, z, k, [31, lit ? -14 : -19], [21, -14 + flex]);
        f(lit ? 3 : 2, k, l, [40, lit ? -11 : -16], [31, lit ? -14 : -19]);
      }
    }
    const ripples = r.int(3, 6), phase = r.num(0, 360);
    const water = (pal) => {
      const [a, b, c] = byLight(pal);
      return (p) => {
        const x = p.lon * ripples, q = p.lat + 3 * sin(x) + 1.5 * sin(2 * x + phase), gleam = cos(x + 4 * q) + 0.4 * cos(x * 3 - 9 * q);
        return gleam > 1 && Math.abs(wrap(q, 9)) < 1 ? glow(c) : mix(shade(a, 0.4), b, 0.05 + 0.2 * gleam + Math.abs(q) / 115);
      };
    };
    return layers(easel(globe(30), water, { ratio: 0.88, along: true }), enamel(s, lat, 1, (a, b, c) => [shade(a, 0.42), a, b, c, mix(c, b, 0.48)], lean(tilt)));
  } };

// 碗上的走兽靠重叠才有动感。这里把羚羊放到暮色前，一步跨过一道山脊。
const gazelles = { id: 'deleap', name: '羚羊飞渡', lat: 30, bare: true, tight: 1.15,
  make(r, lat) {
    const n = r.pick([4, 5]), s = new Sheet(), step = 360 / n, w = step / 86, way = r.pick(sides), liftBy = r.num(0, 3), spring = r.num(0, 7);
    for (let i = 0; i < n; i++) {
      const y = i % 2 ? -liftBy : liftBy, { face: f, line } = pen(s, FRONT + i * step, way * w, y);
      f(2, [-19, 1], [-14, 7], [-6, 6], [-2, 0], [-10, -4], [-17, -4]);
      f(2, [-6, 6], [7, 5], [14, 8], [17, 0], [10, -5], [-2, 0]);
      f(2, [14, 8], [19, 14], [25, 11], [17, 0]);
      f(2, [19, 14], [18, 20], [25, 18], [29, 15], [25, 11]);
      f(1, [29, 15], [35, 11], [30, 8], [25, 11]);
      f(1, [19, 14], [18, 20], [8, 16]);
      f(2, [18, 20], [25, 18], [18, 25], [-5, 27], [8, 22]);
      line([8, 16], [-2, 17], [-9, 20]);
      f(2, [-19, 1], [-23, 7], [-14, 7]);
      f(2, [-17, -4], [-10, -4], [-21, -13], [-39, -17 + spring], [-25, -7]);
      f(1, [-10, -4], [-2, 0], [-9, -14], [-24, -21], [-14, -12]);
      f(2, [10, -5], [17, 0], [28, -1], [40, -5 + spring], [26, -7]);
      f(1, [10, -5], [26, -7], [33 - spring, -16 - spring * 0.65], [21, -12]);
    }
    const slope = r.num(-7, 7), hills = r.pick([3, 4, 5]), suns = r.pick([2, 3]), big = r.num(14, 19);
    const scene = (pal) => {
      const [a, b, c] = byLight(pal);
      return (p) => {
        const x = p.lon - FRONT, y = p.lat, wave = -16 + 4 * sin(hills * x) + 2 * sin(x * 7);
        if (y < wave) return y < wave - 2 ? shade(a, 0.48) : b;
        if (Math.hypot(wrap(x + way * 29, 360 / suns), y - 4) < big) return mix(b, c, 0.25);
        return mix(shade(a, 0.42), b, 0.48 * (0.5 - y / 54) + (p.row % 4 === 0 ? 0.15 : 0));
      };
    };
    return layers(easel(globe(30), scene, { ratio: 0.9, along: true }), enamel(s, lat, 1, (a, b, c) => [mix(c, b, 0.35), a, mix(b, c, 0.36), mix(c, white, 0.64)], lean(slope)));
  } };

// 花瓣的缝不对齐，外面一片包住里面两片。花梗、方格和下垂的叶脉照灯罩上的黑丝带画。
const rose = { id: 'derose', name: '丝带玫瑰', lat: 60, bare: true, tight: 1.14,
  hues: hues([36, 30, 40], [44, 37, 46], [219, 53, 104], [255, 239, 203]),
  make(r, lat) {
    const s = new Sheet(), n = r.pick([3, 4]), d = 360 / n, width = r.num(0.9, 1.02), rise = r.num(7, 10), side = r.pick(sides);
    const rot = chain(lean(r.num(-9, 9)), lift(at(r.num(88, 92), FRONT))), paired = n === 3;
    for (let i = 0; i < n; i++) {
      const o = FRONT + i * d, v = i % 2 ? -side : side, y = i % 2 ? rise - 2 : rise;
      const { face: f } = pen(s, o, v * width, y);
      const outer = [[-5, -23], [6, -23], [18, -18], [24, -7], [23, 9], [15, 20], [3, 24], [-12, 22], [-22, 14], [-25, 2], [-22, -11], [-15, -19]];
      const inner = [[-5, -15], [9, -13], [17, -5], [15, 8], [4, 16], [-10, 14], [-16, 5], [-15, -7]];
      const heart = [[-6, -6], [5, -6], [8, 4], [-3, 8], [-8, 2]];
      const wrapRose = (a, b, cuts, colors) => {
        for (let k = 1; k < cuts.length; k++) {
          const [p, q] = cuts[k - 1], [u, z] = cuts[k];
          f(colors[k - 1], ...range(u - p + 1, (j) => a[(j + p) % a.length]), ...range(z - q + 1, (j) => b[(z - j) % b.length]));
        }
      };
      wrapRose(outer, inner, [[0, 0], [2, 1], [4, 2], [6, 4], [8, 5], [10, 7], [12, 8]], [1, 3, 1, 4, 3, 1]);
      wrapRose(inner, heart, [[0, 0], [2, 2], [4, 3], [6, 4], [8, 5]], [5, 4, 1, 4]);
      f(i % 2 ? 3 : 4, ...heart);
      const { face, line } = pen(s, o, v), l = -5 * width, t = 6 * width, foot = y - 23;
      line([l, foot], [-3, -33], [3, -33], [t, foot]);
      face(0, [-3, -33], [3, -33], [4, -51], [-4, -51]);
      for (const dir of sides) {
        const { face: leaf, line: stem } = pen(s, o, dir * v), x = dir === 1 ? t : -l;
        const q = [30, -17], tip = [28, -43], mid = [22, -31], end = [3, -33];
        stem([x, foot], q, mid, end);
        leaf(6, end, [11, Math.min(-21, foot - 4)], q, mid);
        leaf(7, end, mid, tip, [14, -37]);
        leaf(0, mid, q, tip);
        stem(tip, [28, -51], [4, -51]);
        stem(q, [30, 27], [30, 34], [30, 45], [13, 45]);
        stem([30, 27], [d / 2, 27], [d / 2, 34], [d / 2, 45], [30, 45]);
        leaf(0, [30, 27], [d / 2, 27], [d / 2, 34], [30, 34]);
        leaf(0, [13, 45], [30, 45], [30, 51], [13, 51]);
      }
      line([-13, 45], [13, 45]);
      // 高低两枝交替，侧面看也有一朵。小花用一弯深色的花瓣把花心包起来。
      const { face: bud, line: stalk } = pen(s, o + d / 2, paired ? 1.5 : 1, paired ? -3 : 1, paired ? 1.48 : 1);
      bud(1, [-9, -4], [-8, 5], [-2, 10], [8, 7], [3, 3], [-3, 3], [-4, -3]);
      bud(4, [-9, -4], [-4, -3], [3, -3], [3, 3], [8, 7], [10, -3], [4, -9], [-4, -9]);
      bud(3, [-4, -3], [-3, 3], [3, 3], [3, -3]);
      stalk([-4, -9], [-4, -25], [4, -25], [4, -9]);
      bud(0, [-4, -25], [4, -25], [4, -32], [-4, -32]);
      stalk([-2, 10], [0, paired ? 30 / 1.48 : 26]);
    }
    const pane = r.pick([8, 10, 12]), phase = r.num(0, 360);
    const silk = (pal) => {
      const [a, b, c] = byLight(pal);
      return (p) => {
        const x = wrap(p.lon + phase, 360 / pane), t = Math.abs(p.lat);
        const cloth = mix(c, a, 0.09 + 0.06 * sin(p.lon * pane) + 0.035 * sin(3 * p.lon * pane));
        if (t > 43 && t < 51 && Math.abs(x) < 5) return mix(b, c, 0.3);
        if (t > 54 || Math.abs(t - 41) < 1) return mix(c, a, 0.38);
        return Math.abs(x) < 1 ? mix(cloth, b, 0.14) : cloth;
      };
    };
    return layers(easel(globe(60), silk, { ratio: 0.9, rot, along: true, dim: 0.9 }), enamel(s, lat, 1, (a, b, c, real) => [shade(a, 0.5), a, b, c, mix(c, b, 0.55), mix(b, a, 0.29), mix(b, a, 0.56), real ? [154, 182, 87] : mix(c, a, 0.42), real ? [94, 119, 66] : mix(c, a, 0.64)], rot));
  } };

// 两面折出一道叶脊。枝梢顺着经线收，到两极改长一片独叶，免得挤住。
const laurel = { id: 'delaurel', name: '金叶穹顶', lat: 75, bare: true, tight: 1.2,
  hues: hues([155, 111, 40], [25, 75, 70], [222, 152, 30], [255, 237, 146]),
  make(r, lat) {
    const count = r.pick([7, 8, 9]), turn = r.pick(sides), spread = r.num(0.95, 0.984), slant = r.num(1, 10);
    const angle = r.pick([22, 48, 79]) * turn, tilt = lean(r.num(-38, 38));
    const wreath = (n, dark) => {
      const s = new Sheet(), d = 360 / n;
      for (let i = 0; i < n; i++) {
        const o = FRONT + d * i, drift = (y) => turn * slant * sin(2 * y);
        const point = (y, x) => at(y, o + drift(y) + x * d);
        let last = point(-60, 0);
        for (let j = 0; j < 7; j++) {
          const y = j * 16 - 53, start = point(y, 0);
          s.line(s.node(last), s.node(start), { color: 'line', euler: true });
          last = start;
          for (const v of sides) {
            const w = spread * v, tip = point(y + 14, 0.395 * w);
            const c = (j + i) % 3;
            s.face([start, point(y + 12, 0.168 * w), tip], { color: c === 0 ? 1 : 2, line: 'line', euler: true });
            s.face([start, tip, point(y + 2, 0.24 * w)], { color: c === 0 ? 0 : 1, line: 'line', euler: true });
          }
        }
        const foot = point(59, 0), tip = point(75, 0);
        s.line(s.node(last), s.node(foot), { color: 'line', euler: true });
        for (const v of sides) s.face([foot, point(66, v * 0.31), tip], { color: v > 0 ? 2 : 1, line: 'line', euler: true });
      }
      return enamel(s, lat, dark ? 0.8 : 1, (a, b, c) => dark ? [a, a, mix(a, b, 0.55), b] : [mix(a, b, 0.3), mix(a, b, 0.6), b, c], dark ? chain(lean(angle), spin([1, 0, 0], 180)) : tilt);
    };
    const light = r.pick([4, 6, 8]), patina = (pal) => {
      const [a, b, c] = byLight(pal);
      return (p) => {
        const t = Math.cos(p.lon * RAD * light + 2 * p.y);
        return mix(shade(a, 0.58), mix(c, b, 0.35), (0.21 + 0.17 * t) * (1 - p.y * p.y) + 0.045);
      };
    };
    return layers(easel(globe(75), patina, { ratio: 0.68, along: true }), wreath(8, true), wreath(count, false));
  } };

// 神秘钟的两片透明圆盘在这里换成两层空壳。针根收在极点旁边，让恒星当轴。
// 透明的钟从背后也看得穿：背面是同一副表圈和针的反影，中间一圈菱形珐琅当表壳的腰。
const clock = { id: 'declock', name: '悬针钟', lat: 90, bare: true, tight: 1.12,
  hues: hues([105, 74, 45], [20, 39, 75], [191, 139, 67], [255, 244, 205]),
  make(r, lat) {
    const dial = new Sheet(), rot = lift(at(r.num(-2, 2), FRONT + r.num(-2, 2))), h = r.num(36, 122), m = r.num(-78, -26), swap = r.pick(sides), wide = r.odds(0.5);
    // 只有横边照纬圈弯，竖边、斜边拉直，算得快一倍。
    const tile = (color, euler, ...p) => dial.face(p.map(([x, y]) => at(y, FRONT - 3 + x)), { color, line: 'line', euler });
    for (const v of sides) for (const [lo, hi, color] of [[7, 18, () => 1], [18, 25, (i) => i % 5 ? 0 : 1], [25, 33, () => 2]])
      for (let i = 0; i < 60; i++) tile(color(i), [true, false, true, false], [i * 6, lo * v], [i * 6 + 6, lo * v], [i * 6 + 6, hi * v], [i * 6, hi * v]);
    for (let i = 0; i < 360; i += 12) {
      tile(2, false, [i + 6, -7], [i + 12, 0], [i + 6, 7], [i, 0]);
      for (const v of sides) tile(0, false, [i, 0], [i + 6, 7 * v], [i, 7 * v], [i - 6, 7 * v]);
    }
    for (let i = 0; i < 24; i++) {
      const { face, line } = pen(dial, FRONT + i * 30, 1, 0, i < 12 ? 1 : -1);
      face(1, [-9, 33], [-3, 33], [3, 33], [9, 33], [6, 41], [0, i % 3 ? 46 : 50], [-6, 41]);
      face(0, [9, 33], [15, 33], [21, 33], [24, 41], [15, 41], [6, 41]);
      if (wide) line([6, 41], [15, 47], [24, 41]);
    }
    const metal = (a, b, c) => [mix(a, b, 0.32), a, b, c];
    const hand = (o, small) => {
      const s = new Sheet(), axis = FRONT + 180 + o;
      // 越靠近极点，经度要放得越宽，针杆才一样粗。
      for (const side of sides) {
        const p = (y, k) => at(side * y, axis + k / cos(y)), pair = (y, k) => sides.map((v) => p(y, k * v));
        const face = (color, ...a) => s.face(a, { color, line: 'line' });
        const [a, b] = pair(75, 3.6), [c, d] = pair(54, 3.6), [e, f] = pair(38, small ? 11 : 7.5), tip = p(small ? 22 : 24, 0);
        face(1, a, b, p(87, 0));
        face(0, a, b, d, c);
        face(1, c, d, f, p(38, 0), e);
        face(0, e, p(38, 0), tip);
        face(2, p(38, 0), f, tip);
      }
      return enamel(s, lat, small ? 0.61 : 0.755, metal, rot);
    };
    return layers(hand(h * swap, true), hand(m * swap, false), enamel(dial, lat, 1, metal, rot));
  } };

// 道姆的瓶子上，雨丝是玻璃上没被酸蚀掉的亮线。把它们和树分开，树梢擦过雨丝，远处的云又走得快些。
const rain = { id: 'derain', name: '桦林急雨', lat: 75, bare: true, tight: 1.14,
  hues: hues([57, 46, 46], [49, 37, 59], [95, 148, 100], [252, 159, 153]),
  make(r, lat) {
    const bank = new Sheet(), drops = new Sheet(), n = r.pick([5, 6]), wind = r.pick(sides), gap = 360 / n;
    const base = (i) => -25 + 3.5 * sin(i * 720 / n);
    for (let i = 0; i < n; i++) {
      const o = FRONT + (i - 0.33) * gap * wind, y = base(i), w = gap / 65;
      const { face: f, line } = pen(bank, o, w * wind, y);
      const a = [-6, 0], b = [3, 0], c = [-4, 20], d = [2, 20], e = [3, 38], g = [8, 36], h = [13, 54], j = [18, 52];
      f(0, a, b, d, c);
      f(0, c, d, g, e);
      f(0, e, g, j, h);
      const tip = r.num(70, 75), t = [35, tip], l = [-1, 55], k = [24, 41];
      f(0, h, j, [29, tip - 4]);
      f(0, c, [-5, 33], [-12, 46], [-11, 33]);
      f(0, g, d, [15, 32]);
      f(0, g, [15, 32], k);
      line(h, l, [-9, 62], [-4, 71], [12, 77]);
      line(l, [9, 63], [14, 67]);
      line([-12, 46], [-12, 55], [-15, 65], [-14, 72]);
      line([-12, 46], [-6, 50], l);
      line([29, tip - 4], t, [44, tip - 1]);
      line(j, [32, 55], [37, 61]);
      line([32, 55], [42, 53]);
      line(k, [36, 42], [40, 47]);
      line(k, [28, 33], [41, 34]);
      line([15, 32], [29, 24], [39, 27]);
      // 地面沿着树根起伏，树干左右各留一块能漏出草色的斜坡。
      const v = base((i + 1) % n) - y;
      f(0, a, b, [3, -10], [-6, -10]);
      f(0, b, [21, -5], [21, -15], [3, -10]);
      f(0, [21, -5], [40, v - 7], [40, v - 17], [21, -15]);
      f(0, [40, v - 7], [59, v], [59, v - 10], [40, v - 17]);
    }
    const q = r.pick([17, 20, 22]), slant = r.num(0.56, 0.94);
    for (let i = 0; i < q; i++) {
      const x = FRONT + i * 360 / q;
      for (let y=-45 + r.num(0, 22); y < 39;) {
        const length = r.num(15, 26), a = at(y, x - wind * y * slant), b = at(y + length, x - wind * (y + length) * slant);
        drops.line(drops.node(a), drops.node(b), { color: r.odds(0.4) ? 2 : 1, euler: true });
        y += length + r.num(10, 21);
      }
    }
    const cloud = noise(r), rays = r.pick([2, 3]), sun = r.num(7, 25), wide = r.num(10, 19), bankTilt = lean(r.num(-9, 9));
    const sky = (pal) => {
      const [a, b, c] = byLight(pal), milk = mix(white, c, 0.42);
      return (p) => {
        const y = p.lat, x = p.lon - FRONT, fog = cloud(p.x * 2, y / 11, p.z * 2, 3), ridge = -10 + 5 * sin(4 * x) + 6 * fog;
        const t = Math.hypot(wrap(x - 15 * wind, 360 / rays) * cos(y), y - sun);
        if (y < ridge) return ramp([a, b, mix(c, b, 0.35)], (y + 54 + fog * 7) / 34);
        if (t < wide) return glow(mix(milk, white, 0.6));
        const dusk = ramp([b, milk, c, mix(a, c, 0.51), shade(a, 0.75)], (y + 31 + fog * 15) / 95);
        return mix(dusk, milk, 0.46 * Math.exp(-t / 20));
      };
    };
    return layers(easel(globe(75), sky, { ratio: 0.859, along: true, dim: 0.91 }),
      enamel(bank, lat, 0.94, (a) => [shade(a, 0.42), shade(a, 0.64)], bankTilt),
      enamel(drops, lat, 1, (a, b, c) => [a, a, mix(c, white, 0.3), mix(c, white, 0.8)]));
  } };

// 克莱斯勒大厦的弧顶往上越收越窄。下面两道弧的三角窗整块留空，楼里亮着灯的房间会从窗后经过。
const tower = { id: 'despire', name: '银色摩天楼', lat: 90, bare: true, tight: 1.09,
  hues: hues([74, 87, 103], [20, 44, 71], [106, 143, 173], [238, 246, 251]),
  make(r, lat) {
    const n = r.pick([3, 4, 5]), rise = r.num(10, 16), rot = lift(at(r.num(88, 92), FRONT));
    const fluted = r.odds(0.5), slots = n === 3 ? 7 : 5, night = r.odds(0.48);
    const silver = (a, b, c, real) => [mix(a, b, 0.25), a, night ? mix(a, b, 0.38) : b, c, mix(c, b, 0.56), real ? [255, 207, 122] : c];
    const tier = (ratio, y, h, groups, slots, low, wiggle) => {
      const s = new Sheet(), d = 360 / groups, w = d / slots;
      for (let i = 0; i < groups; i++) {
        const o = FRONT + d * i + wiggle, { face: f } = pen(s, o);
        const arch = (x) => y + h * cos(x * 180 / d);
        for (let j = 0; j < slots; j++) {
          const a = j * w - d / 2, b = a + w, x = (a + b) / 2;
          const l = arch(a), z = arch(b), m = arch(x), width = y > 35 ? 8 : 5.2;
          const f1 = [a, l], f2 = [b, z], f3 = [a, l + 12], f4 = [b, z + 12];
          f(j % 2 ? 2 : 3, f3, f4, [b, z + 12 + width], [a, l + 12 + width]);
          f(1, f1, [x, m], f3);
          f(2, [x, m], f2, f4);
          if (y > 20 && (j % 2 === 0 || y > 40)) f(night && j % 3 ? 4 : 0, [x, m], f3, f4);
          f(3, f1, [x, m], f2, [b, z - 5], ...(low ? [[x, m - 5]] : []), [a, l - 5]);
          if (low) {
            f(fluted ? 1 : 3, [a, l - 5], [x, m - 5], [x, -26], [a, -26]);
            f(0, [x, m - 5], [b, z - 5], [b, -26], [x, -26]);
            f(1, [a, -26], [x, -26], [x, -43], [a, -43]);
            f(fluted ? 1 : 0, [a, -43], [x, -43], [b, -43], [b, -55], [a, -55]);
          }
        }
      }
      return enamel(s, lat, ratio, silver, rot);
    };
    const tip = (ratio, y, n) => {
      const s = new Sheet();
      for (let i = 0; i < n; i++) {
        const { face } = pen(s, FRONT + i * 360 / n);
        face(i % 2 ? 1 : 2, [0, y], [360 / n, y], [0, 90]);
      }
      return enamel(s, lat, ratio, silver, rot);
    };
    const offices = (pal) => {
      const [a, b, c] = byLight(pal), light = pal.real ? [255, 207, 122] : c;
      return (p) => {
        const col = Math.floor(p.col / 4), floor = Math.floor(p.row / 4);
        if (p.col % 4 < 2 && p.row % 4 < 3 && sin(col * 123 + floor * 51) > 0.27) return glow(light);
        return p.col % 4 === 3 ? mix(a, b, 0.25) : shade(a, 0.47);
      };
    };
    return layers(easel(globe(75), offices, { ratio: 0.5, rot, along: true }),
      tier(0.575, -14, rise, n, slots, true, 0), tier(0.65, 6, rise, n, slots, false, r.num(-25, 25)),
      tier(0.72, 25, rise * 0.86, 4, fluted ? 5 : 3, false, 0), tier(0.79, 43, 9, 4, 3, false, r.num(-15, 15)),
      tip(0.86, 70, 12), ...(fluted ? [tip(0.93, 78, 8), tip(1, 84, 6)] : [tip(0.945, 79, 8)]));
  } };

// 剧院窗花上的水定住了。这里让金色的抛物线站在池沿，里头一股股的水柱从弧下穿过去。
const fountain = { id: 'despray', name: '金泉', lat: 75, bare: true, tight: 1.12,
  hues: hues([95, 70, 41], [13, 65, 77], [209, 144, 55], [255, 235, 164]),
  make(r, lat) {
    const pool = new Sheet(), arcs = new Sheet(), foam = new Sheet(), n = r.pick([4, 5]), d = 360 / n;
    const rot = lift(at(r.num(88, 92), FRONT)), high = r.num(3, 7), many = r.pick([10, 12, 14]);
    const shallow = r.odds(0.5), jetsAbove = r.odds(0.5), arc = shallow ? 0.84 : 1;
    const gold = (a, b, c, real) => [mix(a, b, 0.32), a, b, c, mix(b, c, 0.47), real ? [89, 211, 198] : mix(a, c, 0.68)];
    for (let i = 0; i < n; i++) {
      const o = FRONT + i * d, w = d / 80, f = pen(arcs, o, w, -4 * (1 - arc), arc).face;
      f(2, [-4, -31], [4, -31], [4, -11], [-4, -11]);
      f(2, [-4, -11], [4, -11], [4, 10], [-4, 10]);
      f(2, [-4, 10], [4, 10], [4, 25], [-4, 25]);
      f(3, [-4, 25], [4, 25], [0, 46 + high]);
      for (const v of sides) {
        const { face } = pen(arcs, o, w * v, -4 * (1 - arc), arc);
        const a = [4, 25], b = [19, 36 + high], c = [31, 33 + high], e = [36, 22 + high];
        face(1, [4, 10], a, b, [18, 27]);
        face(2, [18, 27], b, c, [26, 26]);
        face(3, [26, 26], c, e, [32, 16]);
        face(shallow ? 1 : 2, [32, 16], e, [37.5, 9], [34, 2]);
        face(1, [4, -11], [4, 10], [13, 13], [19, 15], [13, 7]);
        face(3, [13, 7], [19, 15], [26, 10], [27, 2], [25, -10], [21, 3]);
        face(shallow ? 4 : 3, [4, -31], [4, -11], [14, -3], [19, -5], [11, -16]);
        face(shallow ? 4 : 2, [11, -16], [19, -5], [20, -15], [16, -22]);
      }
      const { face: drop } = pen(pool, o + d / 2);
      drop(2, [0, 5], [5, -7], [0, -12], [-5, -7]);
    }
    for (let i = 0; i < many; i++) {
      const { face: f } = pen(foam, FRONT + (i + 0.5) * 360 / many, 12 / many);
      const top = (i % 2 ? 55 : jetsAbove ? 71 : 62) + r.num(-2, 2);
      f(0, [-8, -31], [8, -31], [6, -3], [-6, -3]);
      f(0, [-6, -3], [6, -3], [6, 23], [-6, 23]);
      f(3, [-6, 23], [6, 23], [10, 44], [-10, 44]);
      f(2, [-10, 44], [10, 44], [0, top]);
    }
    const m = n * 6, start = FRONT - 180 / m;
    band(pool, m, -41, -31, (i) => i % 3 ? 1 : 3, start);
    band(pool, m, -31, -25, 2, start);
    for (let i = 0; i < m; i++) {
      const { face: f } = pen(pool, start + i * 360 / m, 360 / m);
      f(i % 3 ? 3 : 1, [0, -41], [1, -41], [0.5, -55]);
      if (i % 3 === 0) f(1, [0, -25], [1, -25], [0.5, -17]);
    }
    const streams = (pal) => {
      const [a, , c] = byLight(pal), water = pal.real ? [89, 211, 198] : mix(a, c, 0.68);
      return (p) => {
        const y = p.lat, x = wrap((p.lon - FRONT) * many / 360 - 0.5, 1);
        return Math.abs(x) < 0.086 ? glow(mix(water, c, (y + 20) / 95)) : ramp([shade(a, 0.48), a, water, c], (y + 10) / 78);
      };
    };
    // 水花离开水柱，只剩下迎光的一面。
    for (let i = 0; i < n * 2; i++) {
      const { face } = pen(pool, FRONT + i * d / 2);
      const y = i % 2 ? (jetsAbove ? 51 : 44) : (jetsAbove ? 69 : 60);
      face(i % 2 ? 2 : 3, [-10, y], [0, y + 6], [10, y], [0, y - 10]);
    }
    const jets = plain(foam, lat), inside = globe(60);
    const deep = (pal) => { const c = [...shade(byLight(pal)[0], 0.54).map(Math.round), 255]; return () => c; };
    return layers({ sheet: inside, colors: deep, ratio: 0.56, rot },
      easel(jets, streams, { ratio: jetsAbove ? 0.77 : 0.69, rot, along: true }), enamel(arcs, lat, 0.86, gold, rot), enamel(pool, lat, 1, gold, rot));
  } };

export default [dragonfly, gazelles, rose, laurel, clock, rain, tower, fountain];
