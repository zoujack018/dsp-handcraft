// 地图匠的桌子。经度朝右增加，地图从西经 180 度起。
import { at, chain, latOf, lift, lonOf, RAD, spin, turn } from '../vec.js';
import { baseOf, byLight, chosen, light } from '../colors.js';
import { plain, range } from '../kit.js';
import { Sheet } from '../sheet.js';
import { EARTH } from '../earth.js';
import { cover, glow, local, mix, noise, paint, ramp, shade, sketch } from '../paint.js';
import { easel, globe } from './canvas.js';
import { FRONT } from './bands.js';

const { abs, min, max, round, floor, sin, cos, hypot, PI } = Math;
const mod = (x, d) => x - d * floor(x / d), off = (x, d = 360) => mod(x + d / 2, d) - d / 2;
const pair = [-1, 1], white = [255, 255, 255], rig = { bare: true, tight: 1.08 };
const tint = (line, ...tones) => ({ line, tones });
const pitch = a => spin(at(0, FRONT + 90), a), roll = a => spin(at(0, FRONT), a);
// 纸上的细线要看得清。只给现成配色拉开明暗，玩家选的颜色照用。
function inks(p) {
  const old = byLight(baseOf(p)).map(light);
  return byLight(p).map((c, i) => {
    if (p.real || chosen(p, c)) return c;
    const k = old[i], t = max([0, 102, 211][i], min([54, 162, 255][i], k));
    return t > k ? mix(c, white, (t - k) / (255 - k)) : shade(c, t / (k || 1));
  });
}
const lacquer = pal => {
  const [d, m, l] = inks(pal), swatch = [d, m, l, mix(d, m, .45), mix(m, l, .52), shade(d, .48)];
  return i => [...(i === 'line' ? pal.line : swatch[i]).map(round), 255];
};
const finish = (...layers) => layers.every(l => l.sheet) ? layers : null;
// 只有几行刻度或者半边天的层，壳外的格子不必填满。
const crop = (sheet, draw, low, high, opt) => easel(sheet, draw, { ...opt, cells: p => {
  const f = draw(p);
  return paint(q => q.lat < low - 1 || q.lat > high + 1 ? null : f(q));
} });
const part = (s, lat, ratio, rot, colors = lacquer) => ({ sheet: plain(s, lat), ratio, rot, colors });
const panel = (s, pts, color = 0, line = 'line') => s.face(pts.map(([x, y]) => at(y, x)), { color, line, euler: true });
function rim(s, n, ys, color = () => 0, start = FRONT) {
  for (let i = 0; i < n; i++) ys.slice(1).forEach((b, k) => {
    const a = ys[k], x = start + i * 360 / n, y = start + (i + 1) * 360 / n, c = color(i, k);
    if (c != null) panel(s, [[x, a], [y, a], [y, b], [x, b]], c);
  });
  return s;
}
const cap = (s, y, n) => s.face(range(n, i => at(y, FRONT + i * 360 / n)), { euler: true, color: 0, line: 'line' });
// 不挪动小岛和地峡。整张地图只转各行格宽的公倍数，岸边另染一圈。
const land = (x, row) => {
  const r = EARTH[max(0, min(119, row))];
  return r[floor(mod(x + 180, 360) * r.length / 360)];
};
const coast = (x, j, k) => {
  const d = 360 / EARTH[j].length, near = a => !a !== !k;
  return near(land(x - d, j)) || near(land(x + d, j)) || near(land(x, j + 1)) || near(land(x, j - 1));
};
const view = r => r.pick([-22.5, -90, -112.5, -202.5, -45]);
const grid = (x, y, d) => min(abs(off(x, d)) * cos(y * RAD), abs(off(y, d)));
// 纸地球的细刻线。康熙球上赤道描红，黄道描金，经线画得更密。
function chart(r, royal = false) {
  const a = royal ? view(r) : r.pick([-112.5, -22.5, -202.5, -90, -45]), cloud = noise(r), start = r.pick([0, 30, 60, 90]);
  return pal => {
    const [d, m, l] = inks(pal), ink = shade(d, .52);
    const sea = royal ? d : mix(l, m, .14), field = royal ? l : m;
    const red = pal.real ? [201, 48, 26] : m, gold = pal.real ? [255, 189, 56] : mix(m, l, .65);
    return p => {
      const x = p.lon + a, y = p.lat, k = land(x, p.row), border = coast(x, p.row, k);
      const g = min(grid(x, y, royal ? 30 : 15), royal ? abs(off(x, 10)) : 99);
      let c = k ? (k === 5 ? mix(field, d, .28) : field) : sea;
      if (border) c = k ? (royal ? m : d) : mix(c, royal ? l : d, .23);
      c = mix(c, k || !royal ? ink : l, .29 * cover(g - .57));
      if (royal) {
        if (abs(y - Math.atan(.433 * sin((x - start) * RAD)) / RAD) < 1.1) c = gold;
        if (abs(y) < 1) c = red;
      }
      return shade(c, 1 + .105 * cloud(p.x * 9, p.y * 9, p.z * 9, 2));
    };
  };
}

const court = {
  id: 'tbcourt', name: '康熙地球仪', lat: 60, ...rig,
  hues: [tint([81, 41, 24], [22, 61, 66], [183, 115, 51], [248, 216, 145])],
  make(r, lat) {
    const rot = pitch(r.num(-2, 2)), slant = r.pick(pair) * r.num(17, 35), frame = new Sheet(), legs = r.pick([4, 6]), n = legs * 6;
    // 把三弯腿画在球的下半面。上端接地平圈，下端脚尖回卷。
    rim(frame, n, [-8, -3, 1.5], (i, j) => j ? i % 2 ? 4 : 1 : 0);
    rim(frame, n, [-60, -54], i => i % 4 ? 0 : 1);
    for (let i = 0; i < legs; i++) {
      const x = FRONT + (i + .5) * 360 / legs, w = 360 / n;
      const foot = [[-8, 0, w], [-16, 0, 12], [-23, 3, 7], [-39, -4, 6.5], [-47, -5, 9], [-54, 0, w]];
      const pts = ([y, a, b]) => [x + a - b, x + a, x + a + b].map(o => [o, y]);
      foot.slice(1).forEach((b, j) => {
        const h = pts(foot[j]), t = pts(b);
        for (const k of [0, 1]) panel(frame, [h[k], h[k + 1], t[k + 1], t[k]], j === 1 || j === 4 ? k ? 1 : 4 : k ? 0 : 3);
      });
    }
    // 地平圈下面留出牙板的尖，光能从相邻两腿之间透出来。
    for (let i = 0; i < n; i++) {
      const x = FRONT + i * 360 / n, w = 360 / n;
      if (i % 6 === 0 || i % 6 === 5) panel(frame, [[x, -8], [x + w, -8], [x + .5 * w, -14]], 1);
    }
    const hoop = rim(new Sheet(), 36, [-4, 4]);
    const scale = p => {
      const [d, m, l] = inks(p);
      return q => abs(q.lat) > 2.6 ? m : abs(off(q.lon, 15)) < 1.04 || (abs(off(q.lon, 5)) < .68 && q.lat > .25) ? d : l;
    };
    const wood = p => {
      const [d, m, l] = inks(p), base = p.real ? [68, 29, 19] : shade(d, .65);
      const dye = [base, m, l, mix(base, m, .35), mix(m, l, .76)];
      return k => [...(k === 'line' ? shade(base, .63) : dye[k]).map(round), 255];
    };
    return finish(easel(globe(lat), chart(r, true), { ratio: .73, rot: chain(roll(slant), rot), along: true, dim: .87 }),
      crop(plain(hoop, lat), scale, -4, 4, { ratio: .862, rot: lift(at(0, FRONT + slant * 1.65)), rim: p => inks(p)[1] }),
      part(frame, lat, 1, rot, wood));
  },
};

// 两爿盒盖的内衬翻到外面。用长短不同的十字区别星等，给天河留一道斜走的浅雾。
const pocket = {
  id: 'tbpocket', name: '口袋天地', lat: 60, ...rig,
  hues: [tint([158, 109, 52], [13, 37, 76], [66, 155, 156], [255, 232, 177])],
  make(r, lat) {
    const s = new Sheet(), lip = r.pick([31, 34, 36]), tilt = r.pick(pair) * r.num(24, 64);
    const mist = noise(r), phase = r.num(0, 6), pins = [];
    for (const sign of pair) {
      const rows = [lip, lip + 6, 60, ...(lat >= 75 ? [75] : [])].map(y => sign * y);
      rim(s, 16, rows);
      if (lat >= 75) cap(s, rows.at(-1), 16);
      const stars = range(12, i => [sign * r.num(lip + 9, 54), 30 * i + r.num(-7, 7)]);
      stars.forEach(([y, x], i) => {
        const [b, a] = stars[(i + 1) % 12];
        pins.push({ to: local(y, x, 28), dx: off(a - x) * cos(y * RAD), dy: b - y, size: r.pick([3.1, 5.3, 7.6]), join: i % 4 < 3 });
      });
    }
    const sky = p => {
      const [d, m, l] = inks(p), gold = p.real ? [224, 154, 55] : mix(l, m, .47);
      return q => {
        const t = abs(q.lat) - lip, x = q.lon;
        // 盒顶另嵌一颗金星。极圈每行格数各异，让星芒顺着经线收拢。
        if (abs(q.lat) > 62) {
          const a = 90 - abs(q.lat), u = abs(off(x - phase * 10, 45));
          if (a < 5) return glow(l);
          if (a < 10 || a < 24 - u * .84) return u < 5 ? l : gold;
          if (abs(a - 23) < 1.15) return mix(m, l, .55);
        }
        if (t < 6.5) return t < 1.5 || t > 5 ? gold : abs(off(x - FRONT, 22.5)) < 3 ? l : d;
        const dust = mist(q.x * 11, q.y * 11, q.z * 11), milk = abs(q.y * .33 + q.z * cos(phase) + q.x * sin(phase));
        let c = mix(d, m, max(0, .48 - milk + .23 * dust));
        if (dust > .59) c = mix(c, l, .7);
        for (const b of pins) {
          const v = b.to(q);
          if (!v) continue;
          const [u, y] = v, k = abs(u) + abs(y);
          if (k < b.size * .48) return glow(l);
          if (k < b.size && min(abs(u), abs(y)) < 1.25) return gold;
          if (b.join && u > 0 && u < b.dx && abs(y * b.dx - u * b.dy) < .79 * hypot(b.dx, b.dy)) c = mix(c, l, .55);
        }
        return c;
      };
    };
    const box = roll(tilt), beads = new Sheet();
    for (const v of pair) rim(beads, 32, [lip * v, (lip + 5) * v], i => i % 8 === 0 ? 2 : i % 2 ? null : 4);
    return finish(easel(globe(lat), chart(r), { ratio: .55, along: true }),
      easel(plain(s, lat), sky, { ratio: .935, rot: box, rim: p => shade(inks(p)[0], .75) }),
      part(beads, lat, 1, box));
  },
};

// 基歇尔想象的火道。各层的口都在自己的北极，怎么转也不会把火心盖住。
// 外壳只有一个口，先把格子转回伸展的地图上找陆地。
const fire = {
  id: 'tbfire', name: '地心火脉', lat: 60, ...rig,
  hues: [tint([39, 25, 31], [22, 40, 54], [222, 54, 18], [255, 221, 132])],
  make(r, lat) {
    const rot = lift(at(r.num(-7, 7), FRONT + r.pick(pair) * r.num(16, 25))), a = view(r);
    const n = noise(r), count = r.pick([7, 9, 10]), seam = r.num(0, 40);
    const bowl = end => {
      const s = rim(new Sheet(), 16, [...(lat >= 75 ? [-75] : []), -60, -40, -20, 0, 20, ...(end >= 50 ? [37] : []), end]);
      if (lat >= 75) cap(s, -75, 16);
      return plain(s, lat);
    };
    const crust = p => {
      const [d, m, l] = inks(p), sea = p.real ? [16, 79, 106] : mix(d, m, .22), beach = mix(l, white, .45);
      return q => {
        if (q.lat > 43) return q.lat > 45 ? m : shade(d, .5);
        const v = turn(rot, [q.x, q.y, q.z]), x = lonOf(v) + a, y = latOf(v), j = min(119, floor(60 + y / 1.5)), k = land(x, j);
        const c = k ? k === 5 ? mix(l, d, .35) : l : coast(x, j, 0) ? mix(sea, beach, .33) : sea;
        return mix(c, k ? d : beach, .18 * cover(grid(x, y, 20) - .46));
      };
    };
    const magma = layer => p => {
      const [d, m, l] = inks(p), hot = p.real ? [255, 131, 22] : mix(m, l, .55);
      return q => {
        const b = n(q.x * 7, q.y * 7, q.z * 7, 3), y = q.lat + b * 3;
        if (!layer) return mix(hot, mix(l, white, .67), .48 + .32 * b + q.y * .45);
        const u = q.lon + 7 * sin(y * .18 + layer) + seam * layer + b * 4;
        const x = off(u, 360 / count) * max(.69, cos(q.lat * RAD)), pool = hypot(x * .8, y - 34);
        const t = min(abs(x), abs(x - (y - 32) * .77) + .6, pool - 2.5);
        if (t < 1.12) return glow(hot);
        const ground = layer === 2 ? mix(shade(d, .28), m, .15 + b * .27) : mix(m, hot, .25 + b * .42);
        return ramp([l, hot, m, ground], t / 4.3);
      };
    };
    return finish(easel(bowl(47), crust, { rot, along: true }), easel(bowl(57), magma(2), { ratio: .897, rot, along: true }),
      easel(bowl(min(lat, 72)), magma(1), { ratio: .766, rot, along: true }), easel(globe(lat), magma(0), { ratio: .468, rim: p => mix(inks(p)[2], white, .48) }));
  },
};

// 把印好的球瓣稍稍分开。赤道处缝最细，越往两头越能看到纸的尖角。
const gores = {
  id: 'tbgores', name: '十二瓣地图', lat: 60, bare: true,
  hues: [tint([46, 34, 24], [38, 32, 26], [167, 132, 77], [247, 230, 189])],
  make(r, lat) {
    const a = view(r), s = new Sheet(), offset = FRONT + r.num(-10, 10), gap = r.num(2.32, 3.55);
    const cut = min(lat, r.pick([66, 71, 75])), rows = [[0, 15 - gap], [18, 14.9 - gap], [36, 13.5 - gap], [cut - 16, 8.5], [cut, 0]];
    for (const v of pair) for (let i = 0; i < 12; i++) {
      const x = offset + i * 30, edge = ([y, w]) => [[x - w, y * v], [x + w, y * v]];
      rows.slice(1).forEach((t, j) => panel(s, [...edge(rows[j]), ...edge(t).reverse()]));
    }
    const grain = noise(r), d = r.pick([10, 15]);
    const draw = p => {
      const [ink, ochre, page] = inks(p), etch = mix(ink, ochre, .38);
      return q => {
        const x = q.lon + a, y = q.lat, k = land(x, q.row), edge = coast(x, q.row, k);
        const h = abs(y), margin = abs(off(q.lon - offset, 30)), fiber = grain(q.x * 26, q.y * 26, q.z * 26);
        if (h < 1.5) return mod(floor((q.lon - offset) / 3), 2) ? ink : ochre;
        if (h < 35 && margin > 13 - gap - h * .035) return mod(floor(y / 3), 2) ? ochre : ink;
        if (k) return edge || k === 5 ? ink : mod(q.col - q.row, 4) ? etch : mix(ochre, ink, .15);
        if (edge) return mix(page, ochre, .68);
        return mix(shade(page, 1 + fiber * .085), ink, .38 * cover(grid(x, y, d) - .5));
      };
    };
    return finish(easel(plain(s, lat), draw, { rim: p => inks(p)[0] }));
  },
};

// 《海图》的木刻海兽。轮廓外面一圈白浪，肚子里再留白刻鳞；下巴抬起来，才咬得住浪头。
function leviathan() {
  const strokes = [], pen = (tone, wide, ...p) => strokes.push({ tone, wide, p });
  const form = (color, ...p) => { pen(0, 4.4, ...p, p[0]); pen(color, 0, ...p); };
  // 双叉尾和刺背
  form(1, [25, -7], [37, -3], [42, 11], [38, 23], [47, 18], [51, 10], [63, 13], [57, 4], [49, 2], [41, -11], [25, -15]);
  for (let j = 0; j < 3; j++) pen(0, 1.25, [32, -9 + j * 2], [43, -1 + j], [48, 7 + j * 3]);
  form(1, [-11, 12], [-7, 28], [0, 21], [10, 31], [12, 21], [25, 26], [23, 12], [35, 14], [30, 1]);
  // 前额、张开的嘴、尾柄连成一刀
  form(0, [-47, 13], [-41, 18], [-36, 18], [-33, 26], [-28, 34], [-26, 21], [-17, 23], [-8, 19], [8, 17], [23, 11], [33, -2], [37, -9], [30, -16], [11, -18], [-12, -17], [-33, -13], [-46, -7], [-49, -3], [-38, -5], [-25, -2], [-36, 5], [-43, 6]);
  pen(2, 0, [-14, 14], [2, 15], [18, 10], [31, -4], [23, -9], [0, -11], [-16, -8], [-9, 3]);
  for (let i = -1; i <= 3; i++) for (let j = -1; j <= 1; j++) {
    const x = i * 7 + 3 * abs(j), y = j * 7;
    if (x + y > 22) continue;
    pen(0, 2.1, [x - 1, y + 3.5], [x + 2, y], [x - 1, y - 3.5]);
  }
  pen(1, 2.6, [-43, 12], [-34, 14], [-24, 18], [-16, 15], [-13, 6], [-17, -5], [-34, -10], [-44, -7]);
  pen(1, 0, [-43, 5], [-35, 4], [-27, -1], [-37, -4], [-46, -2]);
  for (const x of [-40, -34]) pen(0, 0, [x - 2.5, 7], [x + 2.5, 5], [x, -2]);
  form(1, [-13, -7], [-6, -4], [6, -13], [11, -23], [-2, -21]);
  pen(0, 2, [-7, -9], [4, -18]);
  pen(1, 2.4, [6, -14], [21, -13], [30, -10]);
  return sketch(strokes);
}
const beast = leviathan();
const sea = {
  id: 'tbmonster', name: '海图怪兽', lat: 45, bare: true,
  hues: [tint([47, 39, 28], [31, 28, 27], [163, 140, 102], [252, 239, 203])],
  make(r, lat) {
    const sheet = globe(lat), paper = noise(r), shift = r.pick([-270, -292.5]), a = r.num(-.25, .28);
    const animals = [[FRONT + shift + r.num(-4, 4), r.num(-9, 0), r.num(.83, .92), a], [-30, -14, .57, -.45], [77, -19, .58, .26]].map(([x, y, k, w]) =>
      ({ near: local(y, x - shift, 70 * k), k, w, dir: r.pick(pair) }));
    const draw = p => {
      const [black, sand, page] = inks(p), etched = [black, page, mix(page, sand, .32)];
      return q => {
        const lon = q.lon + shift, y = q.lat, k = land(lon, q.row), edge = coast(lon, q.row, k);
        const wave = mod(q.row, 3) === 1 && abs(off(lon + 4 * floor(q.row / 3), 11)) < 3.3;
        let c = k ? edge ? black : k === 5 ? mix(sand, black, .45) : sand :
          edge || wave ? mix(page, sand, .83) : page;
        for (const b of animals) {
          const v = b.near(q);
          if (!v) continue;
          const x = b.dir * (v[0] * cos(b.w) + v[1] * sin(b.w)) / b.k, h = (v[1] * cos(b.w) - v[0] * sin(b.w)) / b.k;
          if (h < -14 + 1.5 * cos(x * .43)) {
            if (abs(x) < 40 && h > -23) c = mod(h - 1.5 * cos(x * .43), 5) < 2 ? black : page;
            continue;
          }
          const eye = hypot(x + 24, h - 9);
          if (eye < 6) return hypot(x + 25.5, h - 9) < 3 ? black : page;
          c = beast(x, h, c, etched);
        }
        return shade(c, .98 + .08 * paper(q.x * 13, q.y * 13, q.z * 13, 2));
      };
    };
    return finish(easel(sheet, draw, { along: true, dim: .86 }));
  },
};

// 贝壳就是岛。壳压在横竖两根棍子交会的地方，每根竖棍挑两处，合起来二十八枚。
const swell = {
  id: 'tbswell', name: '贝壳海图', lat: 45, ...rig,
  hues: [tint([212, 149, 73], [10, 68, 73], [192, 117, 49], [255, 242, 193])],
  make(r, lat) {
    const s = new Sheet(), bows = new Sheet(), n = 14, step = 360 / n, start = r.num(-8, 8), centers = [];
    const ys = [-31.5, -10.5, 10.5, 31.5], x = i => FRONT + start + step * i;
    const stick = (s, a, b, color = 1) => s.line(s.node(at(a[1], a[0])), s.node(at(b[1], b[0])), { color, euler: true });
    const bars = range(n, i => {
      const row = r.pick([[0, 2], [1, 3], [0, 3], [1, 2]]);
      let prev = [x(i), -45];
      const ends = ys.map((y, j) => {
        const a = x(i), b = [a, y], shell = row.includes(j);
        const left = shell ? [a - 5, y] : b, right = shell ? [a + 5, y] : b;
        stick(s, prev, shell ? [a, y - 8] : b);
        if (shell) {
          panel(s, [[a, y - 8], [a + 4, y - 5], right, [a + 4, y + 5], [a, y + 8], [a - 4, y + 5], left, [a - 4, y - 5]], 2);
          centers.push([a, y, r.pick(pair)]);
        }
        prev = shell ? [a, y + 8] : b;
        return { left, right };
      });
      stick(s, prev, [x(i), 45]);
      return ends;
    });
    bars.forEach((bar, i) => bar.forEach(({ right }, j) => stick(s, right, bars[(i + 1) % n][j].left)));
    const shells = p => {
      const [d, m, l] = inks(p);
      return q => {
        const [a, y, dir] = centers.find(([a, y]) => abs(off(q.lon - a)) < 7 && abs(q.lat - y) < 9) ?? [];
        if (!dir) return l;
        const u = off(q.lon - a) * dir, v = q.lat - y, h = abs(u - sin(v * .36));
        if (abs(v) < 6 && h < (q.row % 2 ? .92 : 1.58)) return d;
        return u > 2 || abs(v) > 6 ? mix(m, l, .62) : l;
      };
    };
    // 下面两排弯棍子各自漂过直棍，浪到岛跟前就转向。
    for (const y of [-21, 0, 21]) for (let i = 0; i < 28; i++) {
      const p = k => [x(k / 2), y + 15 * cos(PI * k / 3.5)];
      stick(bows, p(i), p(i + 1), 'line');
    }
    const lagoon = p => {
      const [d, , l] = inks(p), blue = p.real ? [23, 176, 181] : mix(d, l, .51);
      return q => {
        const v = q.lat + 6 * cos(q.lon * RAD * 5 + sin(q.lat * RAD * 6));
        return abs(off(v, 13)) < 1.1 ? blue : mix(shade(d, .55), d, .52 + .5 * cos(q.lat * RAD * 8));
      };
    };
    const rot = roll(r.num(-10, 10)), t = r.pick(pair) * r.num(20, 39);
    return finish(easel(globe(45), lagoon, { ratio: .73, rot, along: true }),
      part(bows, lat, .83, chain(roll(t), rot)), part(bows, lat, .91, chain(roll(-t), rot)),
      easel(plain(s, lat), shells, { rot, colors: p => {
        const [d, m, l] = inks(p);
        return k => [...(k === 'line' ? d : k === 2 ? l : m), 255];
      } }));
  },
};

// 大陆是一块块可以拿走的壳。先对着同一幅海岸线裁，转起来才把几块陆地慢慢分开。
const drift = {
  id: 'tbraft', name: '大陆漂移', lat: 60, ...rig,
  make(r, lat) {
    const cut = range(3, () => new Sheet()), a = r.pick([-90, -112.5, -22.5, -202.5]), seed = r.next();
    const plate = pts => {
      const x = pts.reduce((t, p) => t + p[0], 0) / 3, y = pts.reduce((t, p) => t + p[1], 0) / 3;
      const k = land(x, floor((y + 90) / 1.5));
      if (!k) return;
      const africa = y < 36 && x < 52 && (x < 34 || y < 12) || y < 0 && x > 105;
      const i = x < -26 && x > -169 || y < -60 ? 0 : africa ? 1 : 2;
      const t = k === 5 ? 0 : k >= 7 ? 2 : i === 2 ? 1 : i === 1 ? 4 : 3;
      cut[i].face(pts.map(([u, v]) => at(v, u - a)), { color: t + (r.odds(.32) ? 5 : 0), line: 'line' });
    };
    // 靠近极点，纬圈短了一半，两个格子合成一个。
    for (const v of pair) for (let j = 0; j < (lat >= 75 ? 11 : 9); j++) {
      const y = v * min(55, j * 55 / 9) + v * max(0, j - 9) * 10, z = y + v * (j >= 9 ? 10 : 55 / 9);
      const n = j >= 9 ? 22 : 44, w = 360 / n;
      for (let i = 0; i < n; i++) {
        const x = -180 + w * i, A = [x, y], B = [x + w, y], C = [x + w, z], D = [x, z];
        if (j === 9) {
          const E = [x + w / 2, y];
          plate([A, E, D]); plate([D, E, C]); plate([E, B, C]);
        } else if ((i + j) % 2) { plate([A, B, D]); plate([B, C, D]); }
        else { plate([A, B, C]); plate([C, D, A]); }
      }
    }
    const colors = p => {
      const [d, m, l] = inks(p), rock = [mix(d, m, .72), m, l, mix(m, l, .72), mix(m, l, .39)];
      return k => [...(k === 'line' ? shade(d, .56) : shade(rock[k % 5], k < 5 ? 1 : .84)).map(round), 255];
    };
    const ocean = p => {
      const [d, , l] = inks(p);
      return q => mix(shade(d, .69), l, cover(grid(q.lon, q.lat, 15) - .52) * .36);
    };
    return finish(easel(globe(lat), ocean, { ratio: .72, along: true }),
      ...cut.map((s, i) => part(s, lat, [.937, 1, .877][i], roll((seed - .5) * 15), colors)));
  },
};

export default [court, pocket, gores, sea, fire, drift, swell];
