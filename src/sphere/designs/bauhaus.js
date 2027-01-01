// 把半张画翻过来转，让两只天鹅隔着赤道碰头。斜板也从这个角度看。
import { at, lift, RAD, spin, turn } from '../vec.js';
import { baseOf, byLight, chosen, light } from '../colors.js';
import { plain, range } from '../kit.js';
import { glow, local, mix, noise, shade, sketch } from '../paint.js';
import { Sheet } from '../sheet.js';
import { FRONT } from './bands.js';
import { easel, globe } from './canvas.js';

const { abs, sin, cos, min, max, round, floor, hypot, PI } = Math;
const white = [255, 255, 255], mod = (x, n) => x - floor(x / n) * n;
const off = (x, w = 360) => mod(x + w / 2, w) - w / 2;
const face = (roll = 0) => spin(at(0, FRONT), roll);
const hues = (line, ...tones) => [{ line, tones }];
const solid = { bare: true, tight: 1.08 };
const stack = (...parts) => parts.every((p) => p.sheet) ? parts : null;
// 三档靠得太近时，给前后两层拉开点明暗。玩家亲手选的颜色原样留着。
function ink(p) {
  if (p.real) return byLight(p);
  const [d, m, l] = byLight(baseOf(p)).map(light), target = [min(57, d), max(107, min(155, m)), max(209, l)];
  return byLight(p).map((c, i) => {
    const k = [d, m, l][i], v = target[i];
    return chosen(p, c) || k === v ? c : k < v ? mix(c, white, (v - k) / (255 - k)) : shade(c, v / k);
  });
}
const colors = (p) => {
  const [d, m, l] = ink(p), all = [d, m, l, mix(m, l, 0.5), mix(d, m, 0.5)];
  return (t) => [...(t === 'line' ? p.line : all[t]).map(round), 255];
};
const part = (s, lat, ratio, rot = face()) => ({ sheet: plain(s, lat), ratio, rot, colors });
const panel = (s, pts, color, line = 'line') => s.face(pts.map(([x, y]) => at(y, FRONT + x)), { color, line, euler: true });
// 车一圈，刻度对齐，收口留给一整片圆盖。
function lathe(n, ys, fill, cap = false) {
  const s = new Sheet(), x = (i) => i * 360 / n;
  ys.slice(1).forEach((b, j) => range(n, (i) => {
    const a = ys[j], t = typeof fill === 'function' ? fill(i, j) : fill[j];
    if (t != null) panel(s, [[x(i), a], [x(i + 1), a], [x(i + 1), b], [x(i), b]], t);
  }));
  if (cap) s.face(range(n, (i) => at(ys.at(-1), FRONT + x(i))), { euler: true, color: 2, line: 'line' });
  return s;
}
const swan = {
  id: 'bhswan', name: '天鹅相会', lat: 45, ...solid,
  hues: hues([92, 90, 85], [22, 21, 26], [220, 97, 58], [250, 244, 221]),
  make(r, lat) {
    const high = min(lat, 75), rows = [0, 22.5, 45, 60, 75].filter((v) => v <= high);
    const sheet = plain(lathe(16, rows, [0, 0, 0, 0], high === 75), lat);
    const n = r.pick([3, 4]), tilt = r.num(-12, 12), turn = r.pick([-1, 1]), lean = r.num(13, 18), lift = r.num(-3, 6);
    // 大翅膀兜着身子，最外面几根飞羽分开画。长颈弯到分界线上，留一粒亮色的喙。
    const bird = sketch([
      ...[-1, 1].flatMap((v) => {
        const wing = (tone, ...p) => ({ p: p.map(([x, y]) => [x * v, y]), tone });
        return [
          wing(1, [0, 34], [16, 32], [30, 27 + lift], [42, 20 + lift], [36, 36 + lift], [26, 42], [8, 44]),
          ...range(5, (i) => wing(1, [25, 36 - i], [34 + i * 3, 25 + i * 2.4], [48 + i * 2.1, 2 + i * 8], [33 + i * 2.7, 19 + i * 4])),
          wing(2, [4, 36], [17, 38], [29, 36], [39, 29], [29, 33], [15, 35]),
          wing(1, [0, 27], [9, 30], [13, 38], [9, 48], [1, 56]),
        ];
      }),
      { p: [[0, 25], [8, 31], [8, 40], [0, 52], [-8, 40], [-8, 31]], tone: 1 },
      { p: [[-4, 36], [-3, 28], [lean * 0.8, 23], [lean, 17], [7, 11], [4, 8]], wide: 5.2, tone: 1 },
      { p: [[-2, 7], [1, 13], [9, 12], [9, 6], [3, 4]], tone: 1 },
      { p: [[-1, 7], [5, 5], [0, -1]], tone: 3 },
    ]);
    // 两半的轮廓一模一样。只算一遍每格被羽毛和喙各盖住几成。
    const cuts = [], mask = [[0, 0, 0], [1, 0, 0], [0.72, 0, 0], [0, 1, 0]];
    return stack(...[0, 1].map((k) => {
      const draw = (p) => {
        const [d, m, l] = ink(p), a = k ? l : d, b = k ? d : l;
        const beak = k || !p.real ? m : [54, 157, 202];
        return (q) => {
          if (q.lat < 0 || q.lat > 57) return a;
          const x = off(q.lon - FRONT, 360 / n) * turn * n / 3, y = q.lat * max(1, 56 / high);
          if (hypot(x - 2.4, y - 8.7) < 1.6) return a;
          if (y < 5 && abs(x - 0.28 * y) < 2.1) return glow(beak);
          // 一行能平分时，后面几只直接用第一只的羽毛。高纬格数变了，平分不了就逐格算。
          const col = q.of % n === 0 ? q.col % (q.of / n) : q.col;
          const [wing, bill] = cuts[q.i - q.col + col] ??= bird(x, y, mask[0], mask);
          const feather = wing === 0 ? a : wing === 1 ? b : mix(a, b, wing);
          return bill ? mix(feather, beak, bill) : feather;
        };
      };
      return easel(sheet, draw, { ratio: 1 - k * 0.047, rot: face(tilt + 180 * k), along: true, dim: 0.93 });
    }));
  },
};

// 一块斜板从左到右可收可放。每截都剖成小块，让接缝对齐。
function plane(s, x0, x1, lo, hi, color, rows = 2, count = 5) {
  const v = (i, j) => {
    const t = i / count;
    return [x0 + (x1 - x0) * t, lo(t) + (hi(t) - lo(t)) * j / rows];
  };
  for (let i = 0; i < count; i++) for (let j = 0; j < rows; j++) {
    panel(s, [v(i, j), v(i + 1, j), v(i + 1, j + 1), v(i, j + 1)], color, color);
  }
}
const popova = {
  id: 'bhplanes', name: '纸片斜飞', lat: 45, ...solid,
  hues: hues([60, 46, 46], [38, 32, 35], [207, 46, 38], [247, 236, 211]),
  make(r, lat) {
    const dir = r.pick([-1, 1]), a = r.num(-21, 24), spread = r.num(-17, 17);
    // 红三角、白梯形、黑长条下面露一段灰色的圆弧。每层换一根轴，斜边才会时分时合。
    const sheets = [
      [0,  67 + spread, -5, -15, 14,  8, 105],
      [2, -22, -11, -36, 32, 12, 97],
      [1,  24 - spread,   6, -23, 58,  0, 106],
      [3, -56,   9,   -2, 46, 27, 95],
      [4,  11, -22, -10, 34, 26, 106],
    ].map(([t, angle, x, y, h, end, width], j) => {
      const s = new Sheet(), start = x - width / 2 + r.num(-8, 8);
      for (let i = 0; i < 3; i++) {
        const u = start + 120 * i, arc = (k) => j === 4 ? -16 * sin(PI * k) : 0;
        const flip = j && (i + j) % 2 ? -1 : 1;
        plane(s, u, u + width, (k) => flip * (y + arc(k)), (k) => flip * (y + h + (end - h) * k), t, j ? 2 : 1, 5);
      }
      return { ...part(s, lat, 1 - j * 0.055, face(a + dir * (angle + r.num(-5, 5)))), colors(p) {
        const [d, m, l] = ink(p), c = [d, m, l, p.real ? [229, 144, 136] : mix(m, l, 0.52), mix(d, l, 0.42)][t];
        return () => [...c.map(round), 255];
      } };
    });
    return stack(...sheets);
  },
};
const kobro = {
  id: 'bhfold', name: '白钢折页', lat: 45, ...solid,
  hues: hues([78, 89, 99], [114, 132, 145], [201, 211, 213], [249, 247, 239]),
  make(r, lat) {
    const tilt = r.num(-14, 13), bend = r.pick([-1, 1]), shift = r.num(-9, 11), turn = r.pick([0, 90]);
    // 白板的阴面略带冷色，空出来的缺口比板子本身更大。横板、竖板管前后，side 那层立在左右两边，三个方向都有板；弯板绕到背后，两头在侧面错开半步
    return stack(...[
      [0, 0.91, [[-77, 23, -43, -24, 1], [101, 251, -36, -24, 2], [4, 74, 24, 39, 2], [88, 156, 6, 24, 2], [198, 264, 12, 32, 1]]],
      [90, 0.82, [[-68, 62, 20, 42, 2], [-31, 54, -41, -28, 1], [103, 233, -14, 10, 2]]],
      [turn, 1, [[-82, 82, -10, 10, 2], [80, 279, -9, 9, 1]]],
      [90, 0.64, [[-67, 58, -17, -5, 0], [-51, 58, 18, 30, 2], [109, 224, -27, 1, 1]]],
      ['side', 0.73, [[36, 142, 14, 34, 2], [58, 150, -36, -22, 1], [52, 104, -7, 3, 0], [216, 322, -34, -12, 2], [232, 330, 10, 24, 1]]],
    ].map(([angle, ratio, panels], k) => {
      const s = new Sheet(), side = angle === 'side';
      for (const [a, b, low, high, t] of panels) {
        const curve = (u) => k === 2 ? 22 * sin(2.55 * PI * (u - 0.5)) * bend : 0;
        plane(s, a + shift, b + shift, (u) => low + curve(u), (u) => high + curve(u), t, 1, k === 2 ? 17 : Math.ceil((b - a) / 22));
      }
      return part(s, lat, ratio, side ? lift(at(0, FRONT)) : face(angle + tilt));
    }));
  },
};

// 圆肚子的 D 和尖顶的 A 照木头上的弧线刻。另一面转过来，四个字母变成四位年份。
function type(c, x, y) {
  const a = abs(x), b = abs(y);
  if (b > 13 || a > 9) return false;
  const ring = (u, v, rx, ry) => (u / rx) ** 2 + (v / ry) ** 2 < 1;
  if (c === 'D') return x < -4 || ((x < -1 || ring(x + 1, y, 10, 13)) && b < 13 && b > 8) || (x > -1 && ring(x + 1, y, 10, 13) && !ring(x + 1, y, 5, 8));
  if (c === 'A') return abs(a - 4.2 + 0.24 * y) < 2.4 || (a < 6 && abs(y + 4) < 2);
  if (c === '1') return a < 2.4 || (x < 0 && y > 3 && abs(y - 11 - x * 0.74) < 2.6);
  if (c === '9') return (ring(x, y - 4, 9, 9) && !ring(x, y - 4, 4, 4)) || (y < 3 && abs(x - 6 - y * 0.79) < 2.7);
  if (c === '2') return (y > 4 && ring(x, y - 4, 9, 9) && !ring(x, y - 4, 4, 4)) || y < -9 || (y < 6 && abs(x - 2 - y * 0.97) < 3);
  return ring(x, y, 9, 13) && !ring(x, y, 4.5, 8);
}
const dada = {
  id: 'bhdada', name: '达达木偶', lat: 75, ...solid,
  hues: hues([46, 42, 40], [29, 27, 29], [213, 67, 43], [244, 221, 172]),
  make(r, lat) {
    const rot = face(), angle = r.num(1, 20) * r.pick([-1, 1]), flip = r.pick([-1, 1]), wide = r.pick([7, 10, 13]);
    const left = r.num(-6, 9), paper = r.odds(0.5);
    const sheet = lathe(14, [-69, -50, -26, 0, 26, 50, 71], [0, 0, 0, 0, 0, 0], true);
    sheet.face(range(14, (i) => at(-69, FRONT + i * 360 / 14)), { color: 0, euler: true, line: 'line' });
    const draw = (p) => {
      const [d, m, l] = ink(p), blue = p.real ? [45, 91, 144] : mix(d, m, 0.42), cream = mix(l, white, 0.66);
      return (q) => {
        const x = off(q.lon - FRONT + left, 180), y = q.lat, side = abs(off(q.lon - FRONT + left)) > 90;
        const u = x * cos(angle * RAD) - y * sin(angle * RAD), v = y * cos(angle * RAD) + x * sin(angle * RAD);
        const i = floor((u + 42) / 21), a = x * flip, b = y * (side ? -1 : 1);
        if (abs(u) < 44 && abs(v) < 17) return type((side ? '1920' : 'DADA')[i], u - 21 * (i - 1.5), v) ? side === paper ? cream : d : side === paper ? d : cream;
        if (b > 56) return b < 62 ? d : l;
        if (b < -51) return b < -58 ? d : m;
        if (abs(x) > 76) return abs(x) < 82 ? d : blue;
        if (hypot(a + 40, b - 9) < 42) return a < -40 ? d : m;
        if (hypot(a - 34, b + 20) < 32) return a < 34 ? l : d;
        if (abs(a - b * 0.63) < wide) return d;
        return (a > 0) === (b > 0) ? m : b > 0 ? l : blue;
      };
    };
    const base = lathe(14, [-56, -62, -69], [0, 1], true);
    base.shells.at(-1).color = 0;
    const foot = part(base, lat, 1, rot);
    const neck = part(lathe(8, [-65, -70, -75], (i, j) => j ? 0 : i % 4 ? 2 : 0, true), lat, 0.80, rot);
    const collar = part(lathe(10, [-66, -73], [2], true), lat, 0.89, rot);
    return stack(foot, collar, neck, easel(plain(sheet, lat), draw, { ratio: 0.705, rot, along: true, dim: 0.9 }));
  },
};

// 刮画。先在薄黑漆上划出鱼、钟和枝条。鱼眼只挑亮一格，夜里才不吞掉头。
const fishMagic = {
  id: 'bhmagic', name: '鱼的魔法', lat: 45, bare: true,
  hues: hues([46, 45, 51], [21, 24, 32], [225, 81, 53], [254, 210, 113]),
  make(r, lat) {
    const grain = noise(r), n = r.pick([3, 3, 4]), w = 360 / n, dir = r.pick([-1, 1]);
    const scenes = range(n, (i) => {
      const lean = r.num(-16, 16), flip = (i % 2 ? -1 : 1) * dir;
      const fish = (x, y, a, k, col, stripe) => [x, y, cos(a * RAD) / k, sin(a * RAD) / k, col, stripe];
      return { flip, clock: r.num(21, 29), hand: r.num(0, PI), fish: [
        fish(-16, 2, lean, 1.32, i % 2 ? 2 : 1, true), fish(34, r.num(6, 15), lean + 164, 0.86, 3, false),
        fish(-28, 36, lean + 191, 0.82, 2, false), fish(15, -22, lean + 174, 0.85, 4, true),
      ] };
    });
    // 鱼身由两道弧线合起来，放射的尾巴和鱼骨线沿着脊背换方向。
    const mark = (x, y, { clock, hand, fish }) => {
      for (const [a, b, c, s, t, stripe] of fish) {
        const u = (x - a) * c + (y - b) * s, v = (y - b) * c - (x - a) * s;
        if (abs(u) > 24 || abs(v) > 12) continue;
        const h = 8 * (1 - ((u - 2) / 18) ** 2), d = h - abs(v);
        if (u < -14 && abs(v) < (-14 - u) * 0.84) return abs(v) < 1 || u < -21 ? 2 : t;
        if (d > 0) {
          if (hypot(u - 12, v - 1) < 3.5) return hypot(u - 12, v - 1) < 1.45 ? 6 : 0;
          if (d < 1.46 || abs(v) < 0.94 && u < 7 || abs(u - 6 + v * 0.26) < 0.86) return stripe ? 2 : t;
          if (stripe && u < 5 && abs(off(u + abs(v) * 0.68, 5.5)) < 0.94) return 0;
          return stripe ? t : 5;
        }
        if (abs(u + 2) < 6 && abs(v) < 10 && abs(off(u + 0.45 * abs(v), 3.6)) < 1) return t;
      }
      const dx = x - 6, dy = y - clock, d = hypot(dx, dy);
      if (d < 12) {
        if (d > 9.6 || d > 8 && abs(off(Math.atan2(dy, dx), PI / 6)) < 0.093) return 2;
        if (abs(dx) < 0.9 && dy > 0 || abs(dx * sin(hand) - dy * cos(hand)) < 1 && dx * cos(hand) + dy * sin(hand) < 0) return 1;
        return 0;
      }
      if (y < clock && y > -7 && (abs(abs(dx) - 9) < 0.8 || abs(y + 6) < 0.8 && abs(dx) < 10)) return 3;
      if (y > clock + 10 && abs(dx - 0.84 * (dy - 10)) < 0.9) return 2;
      // 海底开出细脚的花，花萼像一把小叉子。
      for (const [a, b, c] of [[-44, -14, 1], [-27, -28, 3], [-11, -20, 2], [39, -10, 1]]) {
        const u = x - a, v = y - b;
        if (hypot(u, v) < 4.6) return hypot(u, v) < 2.3 ? 2 : c;
        if (v < -3 && v > -32 && (abs(u + 2 * sin(v / 7)) < 0.8 || abs(abs(u) - v - 16) < 1 && abs(u) < 7)) return 3;
      }
      if (abs(hypot(x - 34, y - 38) - 7.5) < 1.36) return 1;
      if (abs(hypot(x + 24, y - 20) - 3) < 1) return 3;
      if (hypot(x - 22, y - 29) < 1.8 || hypot(x + 9, y + 30) < 1.55) return 6;
      return -1;
    };
    // 划痕的位置与配色无关，换颜色时不用重新描。
    const cuts = [];
    const draw = (p) => {
      const [d, m, l] = ink(p), [blue, rose] = p.real ? [[90, 184, 181], [229, 135, 163]] : [mix(l, d, 0.38), mix(l, m, 0.47)];
      const all = [d, m, l, blue, rose, mix(d, blue, 0.27), glow(l)];
      return (q) => {
        if (!cuts[q.i]) {
          const x = q.lon - FRONT, scene = scenes[mod(round(x / w), n)], y = q.lat;
          const g = grain(q.x * 25, q.y * 25, q.z * 25), u = off(x, w) * scene.flip * n / 3;
          cuts[q.i] = [mark(u, y * max(1, 53 / lat), scene), g, grain(q.x * 4, q.y * 5, q.z * 4)];
        }
        const [t, g, b] = cuts[q.i];
        if (t === 6) return all[6];
        if (t >= 0) return shade(all[t], 0.95 + 0.14 * g);
        return mix(d, b > 0 ? blue : m, 0.05 + 0.13 * abs(b) + 0.13 * g);
      };
    };
    return stack(easel(globe(lat), draw, { along: true, dim: 0.78 }));
  },
};

// 纸上画大圈和卷须。三颗小花苞单独剪下来转，时而落进大圈里，时而滑出边。
const youth = {
  id: 'bhyouth', name: '橙色青春', lat: 60, ...solid,
  hues: hues([134, 80, 56], [37, 49, 86], [238, 121, 53], [255, 229, 157]),
  make(r, lat) {
    const tilt = face(r.num(-21, 16)), phase = r.num(-1, 2), dir = r.pick([-1, 1]), count = r.pick([5, 6, 7]);
    const distance = r.num(0.84, 1.05), curl = r.num(7.4, 11);
    const buds = new Sheet(), bloom = range(3, (i) => {
      const x = FRONT + 120 * i + dir * r.num(15, 35), y = r.num(-36, -18), d = r.num(14, 21);
      buds.face(range(16, (j) => turn(spin(at(y, x), 22.5 * j), at(y + d, x))), { color: 1, line: 'line' });
      return { d, to: local(y, x, d + 2) };
    });
    const inks = (p) => {
      const [d, m, l] = ink(p);
      return [d, m, l, ...(p.real ? [[159, 202, 222], [250, 183, 188], [255, 244, 216], [170, 145, 199]] :
        [mix(d, l, 0.66), mix(m, l, 0.6), mix(l, white, 0.75), mix(m, d, 0.5)])];
    };
    const draw = (p) => {
      const [d, m, l, blue, pink, cream, violet] = inks(p);
      return (q) => {
        const x = off(q.lon - FRONT, 120) * dir, y = q.lat + 9, i = mod(round((q.lon - FRONT) / 120), 3);
        const dx = (x + 10) * cos(q.lat * RAD) / distance, dy = (y - 17) / distance, a = Math.atan2(dy, dx) + phase + i, z = hypot(dx, dy);
        const spiral = (u, v, r) => abs(off(hypot(u, v) + (Math.atan2(v, u) + phase) * r / (2 * PI), r));
        if (z < 33) {
          if (z > 30) return cos(count * a) > 0.25 ? pink : cream;
          if (z > 25) return i === 1 ? pink : l;
          if (z > 21 + 2 * sin(2 * a)) return d;
          if (z > 18.6) return blue;
          if (spiral(dx, dy, curl) < 1.65) return cream;
          return cos(a + z / 2) > 0.36 ? pink : violet;
        }
        const loop = hypot(1.38 * (abs(x) - 49), y + 11 - 7 * sin(x * RAD * 6));
        if (abs(loop - 11) < 1.2) return cream;
        if (abs(x) > 46 && y < -20 && abs(y + 34 - 6 * sin(x * RAD * 6)) < 1.4) return l;
        const X = x + 23, Y = y + 25, b = Math.atan2(Y, X) + phase, h = hypot(X, Y);
        if (h < 21) {
          if (h < 5) return d;
          if (h < 15 + 5 * cos(count * b)) return h < 12 + 5 * cos(count * b) ? cream : pink;
          return blue;
        }
        if (abs(h - 23) < 0.8 || abs(hypot(x - 33, y - 6) - 15) < 1.1) return cream;
        const lobe = hypot(x - 31, y - 22);
        if (lobe < 11) return lobe < 8 ? i ? violet : pink : blue;
        if (abs(hypot(x - 37, y - 33) - 12) < 1.2) return cream;
        if (abs(hypot(x - 46, y - 21) - 6) < 1.2) return d;
        if (hypot(x - 7, y + 14) < 4.5) return pink;
        if (abs(y + 28 - 11 * sin((q.lon - FRONT) * 6 * RAD)) < 1.1) return d;
        if (y > 48 && abs(y - 59 - 5 * cos(x * 6 * RAD)) < 1.5) return l;
        return y < -49 ? mix(m, pink, 0.55) : m;
      };
    };
    const flowers = (p) => {
      const [d, m, , blue, pink, cream, violet] = inks(p);
      return (q) => {
        for (const [i, b] of bloom.entries()) {
          const v = b.to(q); if (!v) continue;
          const h = hypot(...v) / b.d, a = Math.atan2(v[1], v[0]);
          if (h > 0.9) return violet;
          if (h < 0.2) return d;
          if (h < 0.61 + 0.21 * cos(a * (count - 1) + i)) return cream;
          return [mix(pink, m, 0.27), blue, violet][i];
        }
        return m;
      };
    };
    return stack(easel(globe(lat), draw, { ratio: 0.9, rot: tilt, along: true, dim: 0.96 }),
      easel(plain(buds, lat), flowers, { rot: tilt, along: true }));
  },
};

// 克利把花园剪成三片重新排。这里把天际线、树、带台阶的墙分开，每转一会儿就换个排法。
const gardens = {
  id: 'bhgarden', name: '棕榈花园', lat: 45, ...solid,
  hues: hues([58, 39, 49], [46, 45, 58], [212, 80, 47], [250, 187, 91]),
  make(r, lat) {
    const n = r.pick([4, 5]), gap = 360 / n, rot = spin(at(0, FRONT + 90), r.num(-3, 0)), grain = noise(r);
    const trees = new Sheet(), gate = new Sheet(), side = r.pick([-1, 1]);
    for (let i = 0; i < n; i++) {
      const a = gap * i, b = a - side * gap * 0.37, top = r.num(12, 20);
      // 棕榈叶由同一个点扇开，远看要认得出叶子下垂的尖。
      const frond = (p, color) => panel(trees, p.map(([x, y]) => [b + x, top + y]), color);
      frond([[0, 0], [-3, -16], [-4, -34], [1, -34], [2, -16]], 0);
      frond([[0, 0], [-4, 15], [1, 24], [4, 14]], 1);
      for (const k of [-1, 1]) {
        const leaf = (c, ...points) => frond([[0, 0], ...points.map(([x, y]) => [x * k, y])], c);
        leaf(0, [9.5, 12], [22, 17], [14, 9]);
        leaf(1, [13, 4], [25, -2], [13, -2]);
        leaf(0, [12, -7], [16, -18], [8, -10]);
      }
      const height = r.num(10, 16);
      const P = (...p) => panel(gate, p.map(([x, y]) => [x + a, y]), 0);
      for (const k of [-1, 1]) {
        const x = k * 17, z = k * gap / 2;
        P([0, -43], [x, -43], [x, -20], [0, -20]);
        P([x, -43], [z, -43], [z, -20], [x, -20]);
        P([0, -20], [x, -20], [x, -7], [x, 1], [0, 1]);
        P([x, -20], [z, -20], [z, -7], [x, -7]);
        P([0, 1], [x, 1], [0, height]);
      }
    }
    const paintbox = (p) => {
      const [d, m, l] = ink(p);
      return [d, m, l, mix(l, white, 0.59), mix(m, l, 0.48), mix(m, d, 0.52),
        ...(p.real ? [[47, 134, 140], [127, 179, 160], [148, 86, 88]] : [mix(d, l, 0.33), mix(d, l, 0.67), mix(m, d, 0.32)])];
    };
    const buildings = range(15, (j) => [j ? r.num(15, 34) : r.num(23, 30), r.pick([1, 2, 4, 7, 8]), !j || r.odds(0.53)]);
    const wash = (q) => 1 + 0.16 * grain(q.x * 16, q.y * 24, q.z * 16);
    const city = (p) => {
      const c = paintbox(p);
      return (q) => {
        const x = q.lon - FRONT, y = q.lat, u = off(x, 24), v = abs(u);
        const [h, t, dome] = buildings[mod(round(x / 24), 15)];
        const z = y - h, roof = dome ? hypot(u, z) : v + z;
        let col = y > 61 ? 6 : y + 0.59 * u > 46 ? 7 : 3;
        if (z < 0) col = v > 11 ? 5 : abs(z + 2) < 1 ? 2 : abs(z + 8) < 4 && abs(v - 5) < 2 ? 0 : u < -6 ? 5 : t;
        else if (roof < 11) col = roof > 9 ? 0 : dome ? 6 : 1;
        return shade(c[col], wash(q));
      };
    };
    const stairs = (p) => {
      const c = paintbox(p);
      return (q) => {
        const x = off(q.lon - FRONT, gap), u = abs(x), y = q.lat, h = -y - 14;
        let t = x > 0 ? 2 : 4;
        if (u > 16) {
          t = y > -10 ? 5 : y > -21 ? 1 : x > 0 ? 6 : 8;
          if (abs(u - 25) < 3 && abs(y + 15) < 3.6) t = 0;
          if (abs(u - 33) < 2 && y < -21) t = 2;
        }
        else if (y > 1) t = y < 3 ? 5 : 1;
        const d = hypot(x, max(0, y + 7));
        if (y <= 1 && h < 0 && d < 9) t = d > 6.6 ? 3 : x > 2 ? 8 : 0;
        if (h >= 0 && abs(x - side * 0.49 * h) < 9 + 0.44 * h) t = [2, 5, 7, 0, 4, 1, 3, 6][mod(floor(h / 3), 8)];
        return shade(c[t], wash(q));
      };
    };
    return stack(easel(plain(gate, lat), stairs, { rot, along: true, dim: 0.82 }),
      { ...part(trees, lat, 0.91, rot), colors(p) {
        const c = paintbox(p);
        return (t) => [...(t === 1 ? shade(c[6], 0.68) : c[0]).map(round), 255];
      } },
      easel(globe(lat), city, { ratio: 0.81, rot, along: true, dim: 0.87 }));
  },
};

export default [swan, popova, kobro, dada, fishMagic, youth, gardens];
