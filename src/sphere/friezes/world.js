// 一圈画带。画稿按高二十格起笔，正中是原点，向右、向上为正。
import { slab, tile } from '../frieze.js';
import { baseOf, byLight, chosen, light } from '../colors.js';
import { glow, mix, shade, sketch } from '../paint.js';

const { abs, sin, cos, sqrt, floor, round, min, max, PI } = Math;
const mod = (v, w) => v - floor(v / w) * w;
const wrap = (x, w) => mod(x + w / 2, w) - w / 2;
const paper = (pal) => inks(pal)[2], middle = (pal) => inks(pal)[1];
const oval = (x, y, a, b) => (x / a) ** 2 + (y / b) ** 2 <= 1;
// 把太接近的三档明暗拉开。原作的颜色、玩家亲手挑的颜色都不动。
function inks(pal) {
  if (pal.real) return byLight(pal);
  const [d, m, p] = byLight(pal), [a, b, c] = byLight(baseOf(pal));
  const lift = (color, value, lo, hi) => {
    if (chosen(pal, color)) return color;
    if (value < lo) return mix(color, [255, 255, 255], (lo - value) / (255 - value));
    return value > hi ? shade(color, hi / value) : color;
  };
  return [lift(d, light(a), 0, 58), lift(m, light(b), 111, 159), lift(p, light(c), 207, 255)];
}
// 格子很扁，多画一次。很高，错半格再排一层。宽出来的地方留给花枝、水纹。
function repeat({ n, half, wide }, width, draw) {
  const across = max(1, round(wide * 10 / (half * width))), step = wide / across;
  const rows = max(1, round(half * width / (10 * step))), h = half / rows;
  const w = max(width, step * 10 / h), sy = max(10 / h, width * .79 / step);
  // H 是画稿半高，i 是这排里的编号，k 是从下往上第几排。
  const count = n * across, H = h * sy, small = h < 10;
  return ({ x, lat, i }) => {
    const k = min(rows - 1, max(0, floor((lat + half) / (2 * h))));
    const u = x / step + (k % 2) * .5, j = floor(u + .5);
    return draw((u - j) * w, (lat + half - (k * 2 + 1) * h) * sy, { w, i: mod(i * across + j, count), n: count, k, H, small });
  };
}
// 笔画边上只晕开约一格。每一笔按颜色、点列、线宽写，没线宽的填满。
const drawing = (...strokes) => {
  const f = sketch(strokes.map(([tone, p, wide]) => ({ tone, wide: wide && wide * 2.5,
    p: Array.from({ length: p.length / 2 }, (_, i) => [p[2 * i] * 2.5, p[2 * i + 1] * 2.5]) })));
  return (x, y, ground, colors) => f(x * 2.5, y * 2.5, ground, colors);
};

// 最窄只够十行。嘴、腿、耳朵各留一整格，空白处仍能看见原来的底纹。
const tiny = (...rows) => (x, y, c, bg) => {
  const s = rows[floor(5 - y / 2)]?.[floor((rows[0].length + x) / 2)];
  return c[s] ?? bg;
};
const cub = tiny(
  '..................', '..21..............', '.20211..22222.....', '22131122222222111.',
  '.2131122221212..1.', '..1112222.1122..1.', '...21....11.22..1.', '..2.1.....1..2.11.',
  '.22.11..11..22....', '..................'
);
const bunny = tiny(
  '....00..0.....', '.....00.00....', '......00000...', '...000..0100..',
  '..000000000...', '.0.000000.....', '..000..0000...', '.00...........',
  '..............', '..............'
);
const calf = tiny(
  '..................', '......00..........', '.......00000......', '.....00000000.....',
  '.0.00111111100....', '..00222222000000..', '.0.....2200.......', '........00........',
  '..................', '..................'
);

// 游行大道。远腿先落笔，近腿伸到下一块砖上，尾尖从狮背上垂下来。
const lion = drawing(
  [1, [7,3, 11,4, 14,3, 15,0, 15,-3], 1.45], [1, [15,-2, 16,-4, 13.8,-6.3, 13.5,-3.6]],
  [1, [-8,1, -7,-2, -6,-6, -8,-6.55, -8,-7.5, -4.5,-7.3, -4,0]],
  [1, [4,1, 2,-2, 4,-4, 1,-6, 0,-7.3, 3,-7.3, 6,-4, 6,1]],
  [2, [-10,4, -5,5, 1,4.5, 7,5, 10,4, 10,0, 10,-2, 13,-6.6, 13,-7.5, 9,-7.5, 9,-6.3, 10.3,-6,
    7,-3, 5,.4, 0,-1.4, -5,-1.7, -9,-.5, -10,-3, -14,-7.3, -17,-7.3, -16.5,-6, -14.6,-5.4, -11.5,-1, -11,2]],
  [1, [-14,5, -11,7.3, -7,6.3, -2,4.2, 2,3.6, -4,2.8, -5,.7, -8,-1.5, -11,-2, -13,1]],
  [3, [-10,5.8, -8,4, -9,1, -6,3.5, -5.5,5, -4.5,4, -5.4,1, -10,-1.4, -11,3]],
  [2, [-10,5, -11,7.5, -12.6,7, -14,7, -15,5.4, -17,4.5, -17,3.2, -13.4,3.2, -14,2, -16.5,2, -15,1, -12,1, -11,2]],
  [0, [-17,2.6, -14,2.6], 1.3], [0, [-16.7,4.25, -16.9,4.25], 1.25], [0, [-14,5.55, -13.2,5.55], 1.64],
  [1, [5,.5, 7,2.5, 8.5,2.5], 1.25], [1, [-10,3.9, -9,2.2, -9.7,.2], 1.2], [1, [-7.7,4.4, -6.9,3, -7.8,1.4], 1.1]
);
const bricks = {
  name: '蓝墙狮队', fit: [4, 8], most: 11, make: slab,
  hues: { line: [240, 182, 88], tones: [[21, 66, 136], [229, 150, 49], [255, 237, 187]] },
  look(pal, size) {
    const [d, m, p] = inks(pal), ink = shade(d, .46), gold = mix(m, ink, .58);
    const colors = [ink, m, p, gold], brick = [d, mix(d, pal.real ? [72, 176, 211] : p, .12), shade(d, .89)];
    return repeat(size, 37, (x, y, { w, H, small }) => {
      const r = floor(y / 3), b = (x / w + .5) * round(w / 7) + .5 * r;
      if (abs(y) > H - 1.25) return y > 0 ? m : p;
      if (w > 42 && abs(x) > 17) {
        const u = w / 2 - abs(x), a = max(u, abs(y)), s = min(3.2, (w - 36) / 4);
        if (a < s && min(u, abs(y)) < s * .4) return p;
        if (u + abs(y) < s * 1.5) return m;
      }
      const base = brick[mod(floor(b) + r, 3)];
      return small ? cub(x, y, colors, base) : lion(x, y, base, colors);
    });
  },
};

// 波兔纹。脚尖离水，耳朵向后；白兔从一重浪跳进下一重，月亮只在空当里露头。
const hare = drawing(
  [0, [-5,-1, -8,-1, -11,-2], 1.6], [0, [3,0, 6,-1, 9,0], 1.45],
  [0, [-7,1, -6,3.2, -3,3.8, .8,2.5, 3,3.4, 5,5.2, 7,4.6, 8.3,2.6, 7.4,1.4, 5,1, 3,-.5, 0,-1, -4,-2, -6,-1.4]],
  [0, [4,3.4, 0,5.6, -2,8, 1,7.7, 5.6,4.2]],
  [0, [5,4, 3.5,7, 3.4,9, 5.4,7.8, 6.1,4.4]],
  [0, [-7,1.8, -8.8,2.6], 2.5], [0, [-4,-.5, -6,-3, -9,-3.7], 1.65],
  [0, [2,0, 5,-2, 8,-2], 1.5], [1, [5.9,3.45, 6.3,3.45], 1.5]
);
const rabbits = {
  name: '踏浪兔', fit: [5, 11], most: 15, make: slab,
  look(pal, size) {
    const [d, m, p] = inks(pal), colors = [p, d], sea = mix(d, m, .7), froth = mix(m, p, .4), moon = glow(m);
    return repeat(size, 28, (x, y, { w, i, n, small }) => {
      const a = sin(2 * PI * i * floor(n / 3) / n), t = .135 * a;
      const u = w / 2 - abs(x), r = min(4.3, w / 2 - 10.9);
      if (oval(u, y - 4, r, r)) return moon;
      let c = d;
      const pitch = w / max(2, round(w / 12));
      if (small) return bunny(x, y, colors, abs(y + 8 - cos(x * 4 * PI / w)) < 1.2 ? m : d);
      for (let j = 0; j < 3; j++) {
        const dx = wrap(x + j * pitch * .5, pitch), h = y + 5.45 + j * 2.8;
        const s = h - sqrt(max(0, pitch ** 2 / 4 - dx * dx)) + pitch / 2;
        if (s <= 0) c = s > -1.15 ? (j === 0 ? p : froth) : s > -2.3 ? d : sea;
      }
      return hare(x + y * t, y - x * t, c, colors);
    });
  },
};

// 伊兹尼克的红石竹和蓝色长叶。茎从邻格钻进来，一株柏树隔开两把花扇。
const spray = drawing(
  [0, [-9,-10, -7,-6, -2,-4, .8,-1, 1,3], 1.3],
  [1, [-8,-8, -8,-4, -5,0, -4,-3.4, -6,-7]],
  [0, [-6,-9, 1,-6.5, 7,-2, 6,-5.7, 1,-9]],
  [1, [-1,-7.6, 3,-6, 6,-3.6], 1.1],
  [1, [0,-2, -2,.2, -3,3, .8,1, 4,2, 2,-.4]],
  [2, [.4,.2, -5,2, -7,5, -5.7,5.3, -5.2,7, -3.3,6.5, -2.4,8.3, -.5,7.2, 1,8.8, 2.6,7.2, 4,8, 4.7,6, 6,4, 7.4,4, 5.3,2.2]],
  [3, [.3,1, -3.9,5.1], 1.05], [3, [.5,1, .2,6.3], 1.15], [3, [1,1.1, 4.5,5], 1.05]
);
const garden = {
  name: '石竹花盘', fit: [7, 15], most: 18, make: slab, back: paper,
  hues: { line: [15, 74, 127], tones: [[21, 62, 130], [220, 52, 30], [255, 249, 225]] },
  look(pal, size) {
    const [d, m, p] = inks(pal), jade = pal.real ? [11, 144, 130] : mix(d, m, .55);
    const colors = [d, jade, m, p];
    return repeat(size, 22, (x, y, { w, i, H, small }) => {
      if (abs(y) > H - 1.1) return d;
      const u = w / 2 - abs(x), a = (y + 1) / 9;
      if (abs(a) < 1 && u < (1 - a * a) * min(5, w / 2 - 7.6)) return u < .67 && a < .6 ? jade : d;
      if (w > 26 && oval(abs(x) - 8.35, y - 1, 1.25, 2.2)) return m;
      const dx = x * (i % 2 ? -1 : 1);
      if (small && y > .5 && abs(dx) < min(7, 1.7 + y)) return abs(dx) < .9 && y > 4 ? p : m;
      if (oval(abs(dx) - 6.7, y + 1.1, .8, .85)) return jade;
      const vine = abs(y + 8.5 - 1.45 * cos(x * 2 * PI / w)) < .68;
      return spray(dx, y, vine ? jade : p, colors);
    });
  },
};

// 把快门拍下的几种步子首尾相接。只有腿轮流伸缩，背基本留在同一高度。
const horse = drawing(
  [0, [-9,2, -12,3, -16,-.7, -15.2,2.4, -11,5, -8,4]],
  [0, [-10,.6, -9,3.6, -6,4.3, 0,3.4, 4,4.8, 8,7.1, 9,8.6, 9.8,7.5, 11,8, 11.3,6.5, 14,3.2,
    13,1.7, 10,3.1, 8.5,3.4, 6,.2, 4,-.8, 1,-1, -4,.1, -7,-1.6]],
  [0, [1,4, 6,7.2, 9,7.3, 5,5.3]], [1, [11,5.4, 11.2,5.4], .78]
);
function gallop(phase) {
  const legs = [];
  for (const side of [-1, 1]) for (const j of [0, 1]) {
    const a = phase + j * 1.4 + (side > 0 ? .38 : 0), x = side * 6 - .8;
    const reach = cos(a), tuck = max(0, sin(a)), knee = x + side * (3.45 * reach + 1.85 * tuck + .65);
    const foot = x + side * (7.15 * reach - 1.25 * tuck), y = -7.7 + 2.6 * abs(reach) + 2.25 * tuck;
    legs.push([j, [x,1, knee,-3 + 1.25 * tuck], 2.55], [j, [knee,-3 + 1.25 * tuck, foot,y, foot + 1.1,y], 1.68]);
  }
  return drawing(...legs);
}
const track = {
  name: '连拍奔马', fit: [5, 8], most: 12, make: slab, back: paper,
  hues: { line: [52, 47, 42], tones: [[37, 30, 26], [158, 130, 94], [247, 228, 184]] },
  look(pal, size) {
    const [d, m, p] = inks(pal), poses = new Map(), ground = mix(m, p, .67), far = mix(d, m, .78);
    return repeat(size, 35, (x, y, { w, i, n, H, small }) => {
      if (abs(y) > H - 1.64) return abs(wrap(x, w / 8)) < 1.12 ? m : d;
      if (abs(x) > w / 2 - .7) return m;
      const a = i * 2 * PI * round(n / 6) / n - 1.56;
      if (!poses.has(i)) poses.set(i, gallop(a));
      const h = y - .36 * cos(2 * a);
      if (small && abs(y) > H - 2) return d;
      return horse(x, h, poses.get(i)(x, h, y < -6 ? ground : p, [far, d]), [d, p]);
    });
  },
};

// 风之宫。凸窗两边折回暗面，白边挑出屋檐。窗子几扇一组，隔一段才透灯。
const jaipur = {
  name: '风之宫', fit: [9, 20], most: 24, make: slab, back: middle,
  hues: { line: [255, 208, 143], tones: [[61, 28, 48], [215, 86, 64], [255, 229, 175]] },
  look(pal, size) {
    const [d, m, p] = inks(pal), shadeWall = mix(m, d, .43), wall = mix(m, p, .19);
    const lamp = glow(pal.real ? [255, 177, 66] : mix(m, p, .68)), arch = mix(p, m, .25);
    return repeat(size, 17, (x, y, { w, i, k, H, small }) => {
      const a = abs(x) * 17 / w, lit = (i + k * 2) % 4 === 1;
      if (y > 4) {
        const h = 8.9 - a * a * .14;
        if (y > h) {
          if (a > 6.1 && y < H - 2.4 + .45 * (a - 8)) return y < 5.7 ? arch : m;
          return a < .72 && y < 10 ? p : shadeWall;
        }
        if (h - y < 1.25) return p;
        return a < .8 || abs(a - 3) < .65 ? arch : m; // 穹顶的瓜棱
      }
      if (y > 2.6 || y < -H + 1) return p;
      if (y > 1.55 || y < -H + 2.1) return shadeWall;
      if (a > 7.8) return arch;
      if (a > 4.3) return abs(a - 6.1) < .96 && y > -6.6 && y < -.9 ? d : shadeWall;
      const top = .65 - a * .72 + .36 * cos(a * 4);
      if (y < -6.7) return p;
      if (y > top) return abs(y - .35) < .64 && a > 2.9 ? p : wall;
      if (a > 3 || y > top - 1.25) return p;
      if (!small && (a < .57 || y < -4.7 && y > -5.9)) return m;
      return lit ? lamp : d;
    });
  },
};

// 克诺索斯。背鳍、长嘴和白肚子要连起来，背上的蓝线一路收进尾鳍。
const dolphin = drawing(
  [0, [-9,1, -12,1, -15,4, -14,0, -17,-3, -13,-2.6, -9,-.3]],
  [0, [-1,3, -4,7.9, .1,7.2, 4,4]],
  [0, [-12,0, -6,3.8, 0,5.6, 6,5.5, 10,3.5, 12,.8, 16,-.3, 16,-1.8, 13,-1.9, 9,-1.1, 5,-2, -1,-1.5, -6,-.3]],
  [1, [-10,.5, -5,1.9, 1,3.2, 6,3.1, 9,2, 11,-.2, 6,.8, 1,.5, -4,1]],
  [2, [-9,0, -3,.9, 3,1, 6,.2, 10,-.6, 13,-1.3, 9,-2.55, 4,-3.4, -1,-2.5, -5,-.6]],
  [0, [5,0, 3,-3, -1,-5.7, 3.7,-5, 7,-1.4]],
  [2, [8.7,1.35, 9.3,1.35], 2.55], [0, [9,1.3, 9.25,1.3], 1.48]
);
const knossos = {
  name: '海豚池', fit: [4, 8], most: 11, make: slab, back: paper,
  hues: { line: [21, 82, 137], tones: [[19, 54, 106], [48, 133, 183], [161, 213, 214]] },
  look(pal, size) {
    const [d, m, p] = inks(pal), white = pal.real ? [255, 248, 218] : mix(p, [255, 255, 255], .6);
    const colors = [d, m, white], wake = mix(m, p, .49);
    const school = pal.real ? [[219, 95, 97], [240, 154, 35]] : [m, mix(m, d, .55)];
    return repeat(size, 38, (x, y, { w, i, n, small }) => {
      const t = .14 * sin((i + .65) * floor(n / 3) * 2 * PI / n);
      const a = x * 38 / w, v = y + 7.55 - .8 * sin(a * PI / 9.5);
      const u = wrap(a - 3, 38 / 3);
      let c = abs(y - 8.6 + sin(a * PI / 4.75)) < .7 ? wake : p;
      if (oval(u, v, 2.65, 1.48) || (u > 2 && u < 4.6 && abs(v) < u * .66 - 1.3)) c = school[Number(abs(a) < 6)];
      if (oval(a - 14, y - 4.8, 1, 1) || oval(a - 16, y - 2.5, .8, .8)) c = m;
      return small ? calf(x, y, colors, c) : dolphin(x + t * y, y - t * x, c, colors);
    });
  },
};

// 云蝠纹。只画一侧的翅膀，合起来时两耳间留一刀白。云头从两翼下穿过去。
const wing = drawing(
  [0, [-1,-2, .5,.5, 4,3.5, 6,6, 9,7.6, 14,8, 12,4.8, 13.5,-1.2,
    11,.9, 9,.3, 7.5,-3.4, 6,-1.5, 4.6,-1.1, 3,-2.4, 0,-7, -1,-4]],
  [1, [2.3,.4, 6.8,4.2, 10.6,5.6, 9,3.8, 8.2,2.4, 7,-.3, 6.7,2.2]],
  [0, [-1,1, 0,2.8, 2.6,5.5, 2,1, .5,-4]],
  [2, [1,1, 1.25,1], 1.12]
);
const cloud = drawing(
  [1, [0,-2, 2.5,-3, 3,-1, 6,-1.5, 5,-4.5, 2,-5.5, 6,-7, 12,-6, 8,-8.6, 4,-8, 1,-6, -1,-5]],
  [2, [.3,-4.6, 1.9,-4.6, 3,-3.2], 1.14]
);
const bats = {
  name: '蝙蝠送福', fit: [5, 10], most: 14, make: slab, back: paper,
  look(pal, size) {
    const [d, m, p] = inks(pal), colors = [d, m, p];
    return repeat(size, 32, (x, y, { w, small }) => {
      const a = abs(x), u = w / 2 - a;
      let c = cloud(u, y, p, colors);
      if (!small && oval(a, y - 7.4, 1.8, 1.8)) c = m;
      if (w > 37 && oval(u, y - 3.7, 2.4, 2.4)) return m;
      return wing(a, y - .2, c, colors);
    });
  },
};

// 披肩边上的弯花。外尖往下钩，里面再倒出一朵小花，空隙里放一片对生的叶。
const cone = drawing(
  [1, [7.2,1.8, 8.4,6.8, 4,9.1, -.3,9, -5,6, -8,.5, -7.6,-5, -4,-8.7, 2,-9, 6.1,-6, 7,-2, 4.5,1.5, 1.6,4, 3.5,5.6, 5.9,4.7]],
  [2, [4.4,7.8, .1,7.3, -4.1,4.6, -6.6,-1, -5.4,-5.4, -2,-7.5, 2.6,-7, 5,-4, 4.6,-1.2, 1,2, .1,4.4, 1.7,6.7]],
  [0, [.1,5.8, -3,3.5, -5,-1.6, -3.5,-5, .5,-5.9, 3.6,-3, 2,-.2, -1,2]],
  [1, [-2,1, -2.3,3.7, -.9,4.8, -.8,2.1]]
);
const paisley = {
  name: '腰果花', fit: [6, 14], most: 18, make: slab,
  look(pal, size) {
    const [d, m, p] = inks(pal), colors = [d, m, p];
    return repeat(size, 21, (x, y, { w }) => {
      const u = wrap(x + w / 2, w), t = abs(y) - 4.4, r = min(2.4, (w - 19) * .32);
      const dx = x + .76, dy = y + 2.27, radius = dx * dx + dy * dy;
      if (oval(x - 4.6, y - 3.4, 1, 1)) return p;
      if (radius < 1.25) return p;
      if (radius < 7.5 + 4.8 * sin(5 * Math.atan2(dy, dx))) return m;
      if (oval(u + t * .39, t, r, 3.65)) return m;
      if (abs(u) + abs(y) < r + .4) return p;
      return cone(x, y, d, colors);
    });
  },
};

// 昌昌城的泥墙。横平竖直切出大嘴和背羽。上下的鱼相向游，一圈正好接回第一条。
const pelican = tiny(
  '............222..', '......2222222022.', '.......11111.022.', '.............022.',
  '.2..222222...222.', '..2220000222222..', '...22222222222...', '....222222222....',
  '......2...2......', '.....22..22......'
);
const bird = [
  '...........####...',
  '..........###.##..',
  '.....#######..##..',
  '......##########..',
  '........###..###..',
  '.............###..',
  '##.#######..####..',
  '.####....#######..',
  '..########.####...',
  '...###########....',
  '......##..##......',
  '.....###.###......',
];
const current = {
  name: '鱼鸟长廊', fit: [7, 14], most: 17, make: slab,
  look(pal, size) {
    const [d, m, p] = inks(pal), tones = [d, m, p];
    return repeat(size, 18, (x, y, { w, H, small }) => {
      const h = y * 10 / H;
      if (small) return pelican(x * 34 / w, h, tones, d);
      const j = floor(6 - h * 1.2), u = x * 18 / w;
      if (j >= 0 && j < 12) {
        const b = floor(9 + u);
        if (bird[j][b] === '#') return (j === 3 || j === 4) && b < 13 ? m : p;
        return d;
      }
      // 一排鱼只占五行。尾巴要豁口，鱼嘴和下一条鱼的尾巴要断开。
      const a = wrap(u * Math.sign(h) + 1.78, 9), r = abs(h) - 7.48;
      if (abs(r) > 1.72) return d;
      if (abs(a + 2.35) < .46 && abs(r) < .59) return d;
      if (abs(a + 1.28) + abs(r) * 1.3 < 2.85 || a > 1.12 && a < 3.45 && abs(r) < a - .78) return m;
      return d;
    });
  },
};

// 埃及沼泽碗。先勾一朵盛开的睡莲，再在两花间倒挂一苞，水面留一道折线。
const bud = tiny(
  '......00......', '...0..22..0...', '...20.22.02...', '.0.02022020.0.',
  '..0202222020..', '...00222200...', '.....0000.....', '......00......',
  '......00......', '......00......'
);
const petals = drawing(
  [0, [-1,-5, -6,-2, -11,4, -6.4,3.8, -6,7.6, -1.7,5.2, 0,9.2, 1.7,5.2, 6,7.6, 6.4,3.8, 11,4, 6,-2, 1,-5]],
  [2, [0,-2, -1.45,3, 0,7.8, 1.45,3]],
  ...[-1, 1].flatMap((s) => [
    [2, [s,-2, 2.6 * s,3.6, 5 * s,6, 4.1 * s,1.8]],
    [1, [2 * s,-2.9, 5.6 * s,1.5, 9 * s,3, 6 * s,-.6]],
  ]),
  [2, [-1.7,-2.6, 0,-3.5, 1.7,-2.6, 0,-.7]]
);
const marsh = {
  name: '尼罗睡莲', fit: [5, 10], most: 16, make: slab,
  hues: { line: [20, 68, 82], tones: [[8, 40, 65], [42, 168, 178], [185, 246, 222]] },
  back: middle,
  look(pal, size) {
    const colors = inks(pal), [d, m, p] = colors;
    return repeat(size, 28, (x, y, { w, H, small }) => {
      const a = abs(x), u = w / 2 - a;
      if (y < 3.2 - H) return abs(y + H - 2.4 + abs(wrap(x * 32 / w, 8)) * .47) < .77 ? d : p;
      if (small) return u < 1.5 && abs(y + 1) < 3.5 ? d : bud(x, y, colors, m);
      const bend = ((y + H - 3.2) / (H - 1)) ** 2 + (u / (w / 2 - 3.4)) ** 2;
      if (abs(bend - 1) < .165) return d;
      if (oval(u, y + 1.9, 2.7, 4.35)) return u < 1.3 && y > -3 ? p : d;
      if (a < 1.14 && y < 0) return d;
      return petals(x, y, y > H - 1.4 ? d : m, colors);
    });
  },
};

// 加尔桥。两个拱脚共用一根桥墩。过宽的跨分开做，拱洞里真能看见后面的桥。
function spanOf(n, half) {
  const count = n * Math.ceil(10 / n), w = 360 / count, h = half > 17 ? half : half * 2;
  const a = max(.145, 2.55 / w), r = (.5 - a) * w;
  const deck = max(4.6, h * .31), rise = min(h - deck - 4.6, r);
  return { count, w, h, a, r, deck, rise };
}
const aqueduct = {
  name: '引水桥', fit: [11, 17], most: 21,
  hues: { line: [100, 62, 44], tones: [[87, 49, 37], [203, 144, 83], [255, 223, 161]] },
  back: middle,
  make(n, half) {
    const { count, h, a, r, deck, rise } = spanOf(n, half);
    const y = 1 - 2 * (deck + rise) / h, segments = max(r >= 7.2 ? 2 : 1, floor(min(r, rise) / 3));
    return tile(({ s, P, quad }) => {
      quad(-1, y, -a, a, 0);
      const arc = Array.from({ length: segments + 1 }, (_, j) => {
        const t = segments === 2 && j === 1 && rise < 6 ? .92 : j * PI / (2 * segments);
        return [y + 2 * rise * sin(t) / h, .5 - (.5 - a) * cos(t)];
      });
      const head = [[1,-.5], [1,-a], [1,a], [1,.5], ...arc.slice().reverse(), ...arc.map(([b,x]) => [b,-x])];
      s.face(head.map(P), { color: 0, line: 'line', euler: head.map((_, j) => j < 3 || j === 4 + segments) });
    })(count, half);
  },
  look(pal, { n, half }) {
    const { count, w, h, r, deck, rise } = spanOf(n, half), [d, m, p] = inks(pal);
    const face = mix(m, p, .68), dark = mix(d, m, .42);
    return (q) => {
      const u = wrap((q.i + q.u - .5) * count / n + .5, 1) * w, a = w / 2 - abs(u);
      const y = mod(min(half * 2 - .01, max(0, half - q.lat)), h);
      if (y < 1.85) return p;
      if (y < deck) {
        const dx = wrap(u, w / max(2, round(w / 8)));
        return abs(dx) < 2 && y > 2.1 + .41 * dx * dx ? d : face;
      }
      if (y > deck + rise) return y > h - 2 ? m : u < -.45 ? dark : p;
      const b = (deck + rise - y) / rise;
      if ((a / r) ** 2 + b * b > 1.8) return m;
      return floor(Math.atan2(a / r, b) * 4) % 2 ? m : p;
    };
  },
};

// 手覆在岩面上，颜料只落在手外。小指短，拇指单独向外张开。
const palm = drawing(
  [0, [-2.6,-11, -2.8,-6, -4.4,-2, -4.8,1.7, -1.5,2.5, 2.8,2.3, 4,1, 4,-3, 2.8,-6, 2.7,-11]],
  [0, [-3.8,0, -6.75,5.2], 1.87], [0, [-1.86,1, -3.45,7.55], 2.04],
  [0, [.2,1, .1,8.45], 1.97], [0, [2.6,.6, 3.9,7.09], 1.98],
  [0, [2,-4.2, 4.8,-2.5, 7.8,.18], 2.5]
);
const hands = {
  name: '岩壁手印', fit: [7, 14], most: 16, make: slab,
  hues: { line: [99, 43, 35], tones: [[69, 31, 35], [191, 72, 36], [255, 224, 170]] },
  look(pal, size) {
    const [d, m, p] = inks(pal), rust = mix(m, d, .25), ochre = mix(m, p, .45);
    return repeat(size, 21, (x, y, { i, k }) => {
      const t = (size.half < 11 ? .1 : .25) * sin(i * 4 + k * 2), small = i % 3 === 2 && size.half >= 11;
      const v = (y + (small ? 2.4 : .55)) * (small ? 1.23 : 1);
      const a = (x - v * t) * (small ? 1.13 : .955), b = v + x * t;
      const dust = mod(sin(x * 73 + y * 237 + i) * 197, 1);
      const fall = a * a + (b * .71) ** 2 + dust * 64 + 9 * sin(2 * a + b);
      const dark = i % 3 === 1;
      let c = fall < 91 ? rust : fall < 134 ? m : d;
      if (dark) c = fall < 90 ? ochre : fall < 139 ? m : d;
      const pigment = dark ? d : small ? p : dust < .09 ? mix(p, m, .18) : p;
      return palm(a, b, c, [pigment]);
    });
  },
};

export default {
  frlion: bricks, frhare: rabbits, friznik: garden, frgallop: track,
  frhawa: jaipur, frdolphin: knossos, frbat: bats, frboteh: paisley,
  frchimu: current, frlotus: marsh, frpont: aqueduct, frhands: hands,
};
