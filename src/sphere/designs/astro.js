// 看天的仪器。盘上的东西用正视图下料，刻线和镂空用同一把尺子。
import { at, chain, lift, RAD, spin } from '../vec.js';
import { byLight } from '../colors.js';
import { plain, range } from '../kit.js';
import { cover, glow, local, mix, noise, paint, shade } from '../paint.js';
import { Sheet } from '../sheet.js';
import { FRONT } from './bands.js';
import { easel, globe } from './canvas.js';

const { abs, hypot, sin, cos, min, max, sqrt, floor, atan2 } = Math;
const S = (t) => sin(t * RAD), C = (t) => cos(t * RAD), mod = (x, n) => x - floor(x / n) * n;
const off = (x, n = 360) => mod(x + n / 2, n) - n / 2;
const sides = [-1, 1], rig = { bare: true, tight: 1.08 };
const front = (up, yaw = 0) => lift(at(up, FRONT + yaw));
const orbit = (rot, t) => chain(rot, spin([0, 1, 0], t));
const hues = (line, ...tones) => ({ line, tones });
const metals = (p) => {
  const [d, m, l] = byLight(p), inks = [d, m, l, mix(d, m, 0.47), mix(m, l, 0.51), shade(d, 0.56)];
  return (c) => [...(c === 'line' ? p.line : inks[c]).map(Math.round), 255];
};
const layer = (sheet, ratio, rot, colors = metals) => ({ sheet, ratio, rot, colors });
function stack(lat, ...layers) {
  const all = layers.map((l) => ({ ...l, sheet: plain(l.sheet, lat) }));
  return all.every((l) => l.sheet) ? all.sort((a, b) => a.ratio - b.ratio) : null;
}
const face = (s, pts, color, line = 'line', euler = false) => s.face(pts, { color, line, euler });
const wire = (s, pts, color = 'line', euler = false) => {
  const ids = pts.map((p) => s.node(p, color));
  ids.slice(1).forEach((v, i) => s.line(ids[i], v, { color, euler }));
};
function belt(s, n, ys, fill, start = FRONT) {
  const p = (i, y) => at(y, start + 360 * i / n);
  for (let i = 0; i < n; i++) ys.slice(1).forEach((b, j) => {
    const a = ys[j], c = typeof fill === 'function' ? fill(i, j) : fill[j];
    if (c != null) face(s, [p(i, a), p(i + 1, a), p(i + 1, b), p(i, b)], c, 'line', true);
  });
  return s;
}
const hoop = (s, n, y, c, fill = false, t = FRONT) => s.face(range(n, (i) => at(y, t + i * 360 / n)), { color: c, euler: true, fill });
const dial = (x, y) => at(Math.acos(hypot(x, y) / 100) / RAD, FRONT + atan2(x, -y) / RAD);
const cut = (s, pts, color, line) => face(s, pts.map(([x, y]) => dial(x, y)), color, line);
// 背面再开一组透雕，让另一面也能看到鸟。
function reverse(s) {
  for (const h of [...s.shells]) face(s, h.nodes.map((i) => { const [x, y, z] = s.nodes[i].p; return [x, -y, z]; }), h.color, 0);
}
const disc = (draw) => (p) => {
  const f = draw(p);
  return (q) => {
    const t = q.lon - FRONT, r = C(q.lat) * 100;
    return f(r * S(t), -r * C(t), r, t, q);
  };
};

// 织女星的星针是一只鸟。把喙尖放在离北极约半个赤道半径处，鸟背的长羽顺着黄道圈走。
function eagle(s, long) {
  const add = (p, c) => cut(s, p, c, 0);
  add([[-7, 26], [7, 31], [6, 23]], 2);
  const star = (i, a) => [-19 + a * S(i * 45), 26 + a * C(i * 45)];
  add(range(4, (i) => star(2 * i + 1, 7)), 2);
  for (let i = 0; i < 4; i++) add([star(2 * i - 1, 7), star(2 * i, i % 2 ? 12 : 17), star(2 * i + 1, 7)], 2);
  add([[7, 31], [13, 37], [22, 36], [29, 29], [26, 20], [13, 15], [6, 23]], 2);
  add([[6, 23], [13, 15], [8, 5], [2, 13]], 4);
  add([[13, 15], [26, 20], [36, 11], [34, -1], [22, -7], [13, -4], [8, 5]], 2);
  add([[26, 20], [29, 29], [42, 24], [long, 8], [36, 11]], 1);
  add([[36, 11], [long, 8], [long - 4, -3], [34, -1]], 4);
  add([[34, -1], [long - 4, -3], [long + 5, -17], [22, -7]], 2);
  add([[22, -7], [long + 5, -17], [long + 7, -26], [34, -20]], 1);
  add([[13, -4], [22, -7], [16, -17], [7, -17]], 1);
  add([[7, -17], [16, -17], [7, -26], [-2, -23]], 2);
  add([[-2, -23], [7, -26], [2, -35], [-17, -44], [-28, -39], [-13, -32]], 1);
  add([[-17, -44], [-30, -58], [-55, -59], [-28, -39]], 4);
  add([[-28, -39], [-55, -31], [-62, -9], [-43, -17]], 2);
  add([[-28, -39], [-29, -12], [-17, 2], [-13, -18]], 1);
}
const vega = {
  id: 'alvega', name: '织女星针', lat: 90, ...rig,
  hues: [hues([70, 45, 25], [10, 54, 60], [199, 130, 35], [255, 233, 156]),
    hues([62, 39, 24], [57, 28, 27], [195, 110, 38], [255, 227, 139])],
  make(r, lat) {
    const rot = front(r.num(-3, 3)), slant = r.num(-33, 33), bird = new Sheet(), rim = new Sheet();
    const phi = r.pick([25, 32, 36, 42]), count = r.pick([12, 16]);
    // 黄道倾斜约 23 度。投到平面后圆心偏开，赤道半径按下面那层的大小换算。
    const radius = 61, offset = radius * S(23.44), k = radius * C(23.44) * 0.87 / 0.8;
    // 将盘面反投影回天球，按当地纬度算高度和方位。地平线外只留淡淡的时圈。
    const plate = disc((p) => {
      const [d, m, l] = byLight(p), fine = mix(d, l, 0.25), shadow = shade(d, 0.46);
      return (x, y, h, t) => {
        const f = k * k + h * h, north = (k * k - h * h) / f, up = 2 * y * k / f, east = 2 * x * k / f;
        const z = north * S(phi) + up * C(phi), az = atan2(east, north * C(phi) - up * S(phi)) / RAD;
        const alt = Math.asin(z) / RAD, ring = abs(off(alt, 15)), meridian = abs(off(az, 30)) * C(alt);
        if (abs(alt) < 1.6 || abs(h - k) < 0.97) return m;
        if (alt < 0) return abs(off(t, 30)) < 0.87 ? fine : shadow;
        return mix(d, fine, cover(min(ring, meridian) - 0.8));
      };
    });
    const mesh = new Sheet(), point = (i, a) => dial(a * S(i * 15), offset - a * C(i * 15));
    for (let i = 0; i < 24; i++) {
      face(mesh, [point(i, 56), point(i + 1, 56), point(i + 1, 66), point(i, 66)], i % 2 ? 1 : 4, 0);
      if (i > 12 && i < 22 && i % 2) {
        const a = i * 15 + 7.5, tip = r.num(24, 36);
        face(mesh, [point(i, 56), point(i + 1, 56), dial(43 * S(a + 6), offset - 43 * C(a + 6)),
          dial(tip * S(a - 5), offset - tip * C(a - 5)), dial(45 * S(a - 6), offset - 45 * C(a - 6))], 2, 0);
      }
    }
    belt(rim, 48, [-14, 12, 30], (i, j) => j ? i % 4 ? 1 : 2 : i % 2 ? 3 : 4);
    for (let i = 0; i < count; i++) {
      const a = FRONT + 360 * i / count, h = r.num(39, 48);
      face(rim, [at(30, a), at(30, a + 7.5), at(h, a + 10)], 4, 0);
    }
    eagle(bird, r.num(47, 53));
    reverse(bird); reverse(mesh);
    const enamel = disc((p) => {
      const [d, m, l] = byLight(p);
      return (x, y) => {
        if (x < -8 && y > 7) return glow(l);
        if (y < 0 && x < -12 && abs(y + 39 - (x + 28) * (x < -29 ? -0.84 : 2.1)) < 1.7) return d;
        const eye = hypot(x - 14, y - 28);
        if (eye < 3.4) return d;
        if (x < 8 && y > 22) return m;
        if (y < -7 || y > 23 || x < 12) return mix(m, l, 0.68 + 0.28 * C(22 * x));
        const w = hypot(x - 29, 1.35 * (y - 13 + 0.55 * (x - 29)));
        return w < 14 ? w < 8 ? d : m : l;
      };
    });
    return stack(lat, easel(globe(75), plate, { ratio: 0.8, rot: orbit(rot, r.num(-145, 130)), rim: (p) => byLight(p)[0] }),
      layer(mesh, 0.87, orbit(rot, r.num(-15, 15))), layer(rim, 0.94, rot),
      easel(bird, enamel, { ratio: 1, rot: orbit(rot, slant), rim: (p) => byLight(p)[0] }));
  },
};

// 失去照准尺的航海星盘。下缘加厚成压舱块，另配一把带两片瞄准板的尺。
const HUB = [[-6, -14], [6, -14], [14, -6], [14, 6], [6, 14], [-6, 14], [-14, 6], [-14, -6]];
const under = ([x, y, z]) => [x, -y, z], rear = (s, pts, color, line) => face(s, pts.map(([x, y]) => under(dial(x, y))), color, line);
function wheel() {
  const s = new Sheet(), arc = (i, r) => [r * S(15 * i), -r * C(15 * i)];
  const edge = (i) => arc(i, 61), tab = (i) => arc(i, 77);
  for (let i = 0; i < 24; i++) cut(s, [edge(i - 0.5), edge(i + 0.5), tab(i + 0.5), tab(i - 0.5)], 1);
  for (let i = 0; i < 24; i += 6) {
    const p = (x, y) => [x * C(15 * i) + y * S(15 * i), x * S(15 * i) - y * C(15 * i)];
    cut(s, [p(-6, 14), p(6, 14), p(5, 37), p(-5, 37)], 0);
    cut(s, [p(-5, 37), p(5, 37), edge(i + 0.5), edge(i - 0.5)], 0);
    for (const v of sides) {
      const a = (j) => edge(i + j * v);
      cut(s, [p(5 * v, 37), a(0.5), a(1.5)], 0);
      if (i === 0) cut(s, [p(5 * v, 37), a(1.5), a(2.5), a(3.5), p(26 * v, 37)], 0);
    }
  }
  cut(s, HUB, 2);
  const loop = (i, r) => (r === 16 && (i === 1 || i === 7)) ? tab(i === 1 ? 11.5 : 12.5) : [r * S(i * 45), 86 - (r === 16 ? 11 : r) * C(i * 45)];
  for (let i = 1; i < 7; i++) cut(s, [loop(i, 7.7), loop(i + 1, 7.7), loop(i + 1, 16), loop(i, 16)], 1);
  // 背面是一块刻满表的宽板，外圈和正面一样宽。两面的吊环从盘沿上头跨过去，连成一个。
  const mid = (i) => arc(i, 37);
  for (let i = 0; i < 24; i++) {
    rear(s, [edge(i - 0.5), edge(i + 0.5), tab(i + 0.5), tab(i - 0.5)], 1);
    rear(s, [mid(i - 0.5), mid(i + 0.5), edge(i + 0.5), edge(i - 0.5)], 2);
  }
  for (let i = 0; i < 4; i++) {
    const p = (x, y) => [x * C(90 * i) + y * S(90 * i), x * S(90 * i) - y * C(90 * i)];
    rear(s, [p(-6, 14), p(6, 14), mid(6 * i + 0.5), mid(6 * i - 0.5)], 0);
  }
  rear(s, HUB, 2);
  for (let i = 1; i < 7; i++) rear(s, [loop(i, 7.7), loop(i + 1, 7.7), loop(i + 1, 16), loop(i, 16)], 1);
  const top = [3, 4, 5].map((i) => dial(...loop(i, 16)));
  face(s, [...top, ...top.map(under).reverse()], 1);
  return s;
}
function rule() {
  const s = new Sheet();
  cut(s, [[-5, -12], [5, -12], [12, -5], [12, 5], [5, 12], [-5, 12], [-12, 5], [-12, -5]], 0);
  for (const v of sides) {
    const add = (p, c) => cut(s, p.map(([x, y]) => [v * x, v * y]), c, 5);
    add([[-5, 12], [5, 12], [5, 35], [-5, 35]], 4);
    add([[-5, 35], [5, 35], [5, 48], [-5, 48]], 2);
    add([[-5, 48], [5, 48], [0, 69]], 4);
    add([[5, 35], [18, 34], [23, 45], [5, 48]], 1);
    // 同一根轴穿到背面，带着一根查表的细针。
    rear(s, [[-5, 12], [5, 12], [4.5, 38], [-4.5, 38]].map(([x, y]) => [v * x, v * y]), 4, 5);
    rear(s, [[-4.5, 38], [4.5, 38], [0, 66]].map(([x, y]) => [v * x, v * y]), 2, 5);
  }
  rear(s, [[-5, -12], [5, -12], [12, -5], [12, 5], [5, 12], [-5, 12], [-12, 5], [-12, -5]], 0);
  return s;
}
const mariner = {
  id: 'almariner', name: '航海星盘', lat: 90, ...rig,
  hues: [hues([36, 44, 40], [20, 66, 67], [144, 118, 63], [255, 218, 137]),
    hues([47, 38, 28], [62, 44, 33], [171, 91, 37], [248, 207, 121])],
  make(r, lat) {
    const rot = front(r.num(-2.5, 2.5)), n = noise(r), a = r.pick(sides) * r.num(29, 61);
    const draw = disc((p) => {
      const [d, m, l] = byLight(p), patina = p.real ? [62, 140, 125] : mix(d, l, 0.28);
      return (x, y, h, t, q) => {
        const eroded = n(x / 18, y / 18, q.lat < 0 ? 7 : 0, 3);
        if (h > 77) return m;
        if (q.lat < 0 && h > 37) {
          // 外圈是一年十二个月的日子，里面三行是太阳每天偏多少度的表。
          if (h > 74 || h < 38.5 || abs(h - 60.5) < 1.6) return d;
          if (h > 60) return abs(off(t, 30)) < 1.3 ? d : h > 68 ? abs(off(t, 5)) < 1.1 ? d : l : mix(m, patina, 0.2 + eroded);
          if (abs(off(t - 7.5, 15)) < 1.2) return m;
          const row = floor((h - 38.5) / 7.3), col = floor(q.col / 2);
          if (h - 38.5 - row * 7.3 < 1.7) return mix(d, patina, 0.5);
          return mod(sin(row * 41.3 + col * 7.77) * 917, 1) > 0.52 ? l : mix(d, patina, 0.18 + eroded * 0.8);
        }
        if (h > 61) {
          if (h > 74 || h < 63) return d;
          if (y > -1 && (abs(off(t, 15)) < 1.6 || h > 68 && abs(off(t, 5)) < 1.1)) return l;
          if (y < 0 && abs(off(t, 45)) < 3) return abs(h - 69) < 2.4 ? l : d;
          return mix(m, patina, 0.35 + eroded);
        }
        return mix(d, patina, 0.28 + eroded * 1.1 + 0.27 * C(x * 9));
      };
    });
    // 盘是实心铸的，侧面看是厚厚一圈盘沿，两边刻度，中间一圈罗盘星。
    const limb = belt(new Sheet(), 24, [-31, -11, 11, 31], [2, 1, 2], FRONT + 7.5), side = (p) => {
      const [d, m, l] = byLight(p), patina = p.real ? [62, 140, 125] : mix(d, l, 0.28);
      return (q) => {
        const t = q.lon - FRONT, y = abs(q.lat), u = off(t, 30), eroded = n(q.x * 5, q.y * 5, q.z * 5, 3);
        if (y > 29 || abs(y - 12) < 1.6) return d;
        if (y > 13) return abs(off(t, 15)) < 1.6 || y > 21 && abs(off(t, 5)) < 1.1 ? l : mix(m, patina, 0.35 + eroded);
        const w = abs(u);
        if (w + y < 2.4) return d;
        if (min(w + 2.6 * y, y + 2.6 * w) < 10) return l;
        if (abs(w - y) < 1.4 && w + y < 11) return m;
        return abs(off(t - 15, 30)) < 1.6 ? m : mix(d, patina, 0.36 + eroded * 1.1);
      };
    };
    return stack(lat, easel(limb, side, { ratio: 0.8, rot, along: true }), easel(wheel(), draw, { ratio: 0.89, rot: orbit(rot, r.num(-14, 14)), along: true }),
      easel(rule(), disc((p) => {
        const [d, m, l] = byLight(p);
        return (x, y, h) => {
          const hole = hypot(abs(x) - 14, abs(y) - 41);
          if (h < 13) return h < 3 || h > 9 ? d : l;
          if (x * Math.sign(y) > 5) return hole < 3 ? d : hole < 5 ? l : m;
          return x * Math.sign(y) > 1 ? l : mix(m, l, 0.31);
        };
      }), { ratio: 1, rot: orbit(rot, a), rim: (p) => shade(byLight(p)[0], 0.5) }));
  },
};

// 三面四分仪，同一根垂线从圆心一直垂出弧边。让盘歪着挂，才看得出垂线量的是哪一段。
const quadrant = {
  id: 'alquad', name: '垂线四分仪', lat: 45, bare: true,
  hues: [hues([47, 35, 29], [29, 43, 52], [185, 53, 27], [255, 231, 169]),
    hues([47, 36, 27], [28, 56, 50], [159, 86, 38], [247, 221, 154])],
  make(r, lat) {
    const s = new Sheet(), top = 35, sign = r.pick(sides);
    const angles = [sign, -sign, r.pick(sides)].map((v) => v * r.num(12, 17));
    angles.forEach((a, i) => {
      const center = FRONT + 120 * i - a * 0.74;
      const xy = (x, y) => at(top - y, center + x);
      const pt = (t, h) => xy(h * S(t + a), h * C(t + a));
      const p = (t, h) => pt(t === -15 * Math.sign(a) ? -a : t, h);
      const rows = [0, 22, 37, 53, 66];
      for (let t = -45; t < 45; t += 15) rows.slice(1).forEach((b, j) => {
        const lo = rows[j];
        face(s, [p(t, lo), p(t, b), p(t + 15, b), p(t + 15, lo)], 0, 'line', true);
      });
      const e = -45 * Math.sign(a);
      for (const [u, v] of [[22, 37], [53, 66]]) {
        const tab = (h) => xy(h * S(e + a) + 7 * S(e * 3 + a), h * C(e + a) + 7 * C(e * 3 + a));
        face(s, [pt(e, u), pt(e, v), tab(v), tab(u)], 1, 'line', true);
      }
      face(s, [xy(0, 66), xy(6, 72), xy(0, 80), xy(-6, 72)], 1, 'line', true);
    });
    const style = r.pick([0, 1]), grain = noise(r);
    const draw = (pal) => {
      const [d, m, l] = byLight(pal), paper = mix(l, m, 0.09), jade = pal.real ? [14, 115, 110] : mix(d, l, 0.31);
      return (q) => {
        const i = mod(Math.round((q.lon - FRONT) / 120), 3), a = angles[i];
        const x = off(q.lon - FRONT - 120 * i + a * 0.74), y = top - q.lat;
        const h = hypot(x, y), t = atan2(x, y) / RAD - a, u = h * S(t + 45), v = h * C(t + 45);
        if (y > 66) return x > 0 ? m : y < 72 ? glow(l) : jade;
        if (h < 6.4) return h < 2.7 ? m : d;
        if (abs(t) > 45) return abs(t) > 50 ? m : d;
        if (hypot(x, y - 46) < 4.2) return abs(x) < 2 ? l : m;
        if (abs(x) < 1.6) return d;
        if (h > 63.7 || h < 12 || abs(t) > 42) return m;
        if (h > 54) return h < 56 || abs(off(t, 15)) < 1.4 || h > 59 && abs(off(t, 5)) < 1 ? d : l;
        if (h > 49) return abs(off(t, 15)) < 2.6 ? l : jade;
        if (abs(t) > 38) return abs(off(h, 6)) < 1.25 ? m : paper;
        const cx = a < 0 ? 14 : 33, cy = a < 0 ? 33 : 14, R = hypot(u - cx, v - cy);
        if (R < 12) {
          const w = atan2(v - cy, u - cx) / RAD;
          if (R > 10) return d;
          return R < 3 || abs(off(w, 90)) * R < 92 ? l : m;
        }
        const line = (style + i) % 2 ? min(abs(off(u, 10)), abs(off(v, 10))) :
          min(abs(off(hypot(u - 55, v), 10)), abs(off(hypot(v - 55, u), 10)));
        if (abs(h - 36) < 1.3) return m;
        return mix(shade(paper, 1 + grain(q.x * 15, q.y * 17, q.z * 15) * 0.07), d, 0.78 * cover(line - 0.65));
      };
    };
    return stack(lat, easel(s, draw, { along: true, dim: 0.7 }));
  },
};

// 仰釜日晷。把时角与赤纬转到本地天空，太阳落到地平线以外的那一段就不刻了。
function sundial(phi) {
  const s = new Sheet();
  const shadow = (d, i) => {
    const end = Math.acos(-S(phi) * S(d) / (C(phi) * C(d))) / RAD;
    const h = abs(i) <= 4 ? i * 15 : Math.sign(i) * (60 + (end - 60) * (abs(i) - 4) / 2);
    const x = C(d) * S(h), y = -S(phi) * S(d) - C(phi) * C(d) * C(h), z = C(phi) * S(d) - S(phi) * C(d) * C(h);
    return at(Math.asin(y) / RAD, FRONT + atan2(x, z) / RAD);
  };
  for (let j = -3; j <= 3; j++) wire(s, range(13, (i) => shadow(j * 7.8, i - 6)), 0);
  for (let i = -6; i <= 6; i++) wire(s, range(7, (j) => shadow((j - 3) * 7.8, i)), 0);
  return s;
}
// 碗上头就是它量的那片天。碗里每条节气线，都是太阳在天上走的一条路倒过来：夏至、春秋分、冬至各一条，一个时辰一个太阳；
// 太阳到不了的北边是夜里，北斗绕着北极星转。DAY 是三条日路的赤纬，WIDE 半宽，DOME 夜空那块圆的半径
const FIGURES = [[186, 35, 16.5, [[184, 33], [166, 28], [165.5, 34], [178.5, 36], [184, 33], [193.5, 34], [201, 35], [207, 41]]], [14, 30, 23, [[2, 31], [10, 34], [14, 29], [21.5, 30], [29, 26]]]]; // 北斗和仙后座：[中间的赤经, 离北极多远, 画在离圆心多远, 每颗星的]
const DAY = [17.9, 0, -17.9], WIDE = 5.5, DOME = 36;
function heaven(phi) {
  const P = at(phi, FRONT + 180), Q = at(90 - phi, FRONT), E = at(0, FRONT + 90);
  const to = (d, h) => P.map((v, k) => v * S(d) + C(d) * (Q[k] * C(h) + E[k] * S(h))), dusk = (d) => Math.acos(-S(phi) * S(d) / (C(phi) * C(d))) / RAD;
  return { to, dusk, of: (q) => { const dot = (a) => a[0] * q.x + a[1] * q.y + a[2] * q.z; return [Math.asin(max(-1, min(1, dot(P)))) / RAD, atan2(dot(E), dot(Q)) / RAD]; } };
}
function sky(s, phi) {
  const { to, dusk } = heaven(phi), p = (d, i) => to(d, dusk(d) * i / 6 * 0.985);
  for (const d of DAY) for (let i = -6; i < 6; i++) face(s, [p(d - WIDE, i), p(d - WIDE, i + 1), p(d + WIDE, i + 1), p(d + WIDE, i)], 1);
  for (let i = -6; i <= 6; i += 2) for (const d of [DAY[1], DAY[2]]) wire(s, [p(d + WIDE, i), p(d + 17.9 - WIDE, i)]);
  const rim = range(12, (i) => to(90 - DOME, i * 30)), core = range(6, (i) => to(80, i * 60 + 30));
  face(s, core, 0);
  range(6, (i) => face(s, [core[i], rim[2 * i + 1], rim[(2 * i + 2) % 12], rim[(2 * i + 3) % 12], core[(i + 1) % 6]], 0));
  for (const [i, k] of [[2, 1], [4, 2], [6, 3], [-2, 11], [-4, 10], [-6, 9]]) wire(s, [p(DAY[0] + WIDE, i), rim[k]]);
}
const bowl = {
  id: 'albowl', name: '仰釜日晷', lat: 75, ...rig,
  hues: [hues([28, 43, 49], [10, 42, 48], [60, 130, 121], [255, 226, 151]),
    hues([38, 31, 21], [31, 29, 28], [165, 102, 44], [255, 239, 180])],
  make(r, lat) {
    const tilt = r.num(4, 11), rot = spin(at(0, FRONT - 90), tilt), phi = r.num(38.5, 39.2);
    const s = belt(new Sheet(), 16, [-72, -50, -26, -3], (i, j) => j === 0 ? 3 : j === 1 ? 1 : 2);
    hoop(s, 16, -72, 0, true);
    const lip = belt(new Sheet(), 24, [-10, 1, 9], (i, j) => j ? i % 4 === 0 ? 2 : 1 : i % 2 ? 0 : 3);
    const legs = new Sheet();
    for (let i = 0; i < 4; i++) {
      const x = FRONT + 45 + i * 90;
      const edge = (y, w, z = 0) => sides.map((v) => at(y, x + z + v * w));
      const parts = [edge(-4, 6), edge(-20, 4, 4), edge(-34, 5, 1), edge(-50, 5), edge(-65, 15)];
      parts.slice(1).forEach((b, j) => face(legs, [...parts[j], ...b.slice().reverse()], [1, 2, 1, 2][j]));
    }
    sky(legs, phi);
    const { of, dusk } = heaven(phi), north = local(phi, FRONT + 180, DOME + 1);
    const chart = (p) => {
      const [d, m, l] = byLight(p), night = shade(d, 0.8), line = mix(m, l, 0.12);
      const figures = FIGURES.map(([ra, far, out, list]) => list.map(([a, h]) => { const x = 1.35 * h * S(a - ra), y = 1.35 * (h * C(a - ra) - far) + out, t = ra - 186 + season; return [x * C(t) + y * S(t), y * C(t) - x * S(t)]; }));
      return (q) => {
        const g = north(q);
        if (g) {
          const [x, y] = g, h = hypot(x, y);
          if (h > DOME - 1.8) return l;
          if (h < 2.2) return glow(l);
          let near = 99;
          for (const list of figures) for (let k = 0; k < list.length; k++) {
            const [u, v] = list[k], a = hypot(x - u, y - v); if (a < 1.75) return glow(l);
            if (k) { const [e, f] = list[k - 1], X = u - e, Y = v - f, w = max(0, min(1, ((x - e) * X + (y - f) * Y) / (X * X + Y * Y))); near = min(near, hypot(x - e - w * X, y - f - w * Y)); }
          }
          return near > 5 && mod(sin(q.row * 12.9 + q.col * 7.8) * 437, 1) > 0.975 ? m : mix(night, line, cover(near - 0.8));
        }
        const [a, h] = of(q), k = [0, 1, 2].reduce((b, i) => abs(a - DAY[i]) < abs(a - DAY[b]) ? i : b, 0), step = dusk(DAY[k]) / 6 * 0.985, y = a - DAY[k];
        const x = off(h - step / 2, step) * C(a), noon = C(h * 90 / dusk(DAY[k])), w = hypot(x, y);
        if (abs(y) > WIDE - 1.3) return d;
        return w < 2.6 + 1.3 * noon ? glow(l) : w < 3.9 + 1.4 * noon ? mix(m, l, 0.45) : m;
      };
    };
    const pin = new Sheet(), angle = r.pick(sides) * r.num(14, 54), slide = r.num(-38, 38), season = 180 + r.num(-14, 14); // 北斗在北极星底下，斗口朝上，离碗口近、看得最清楚
    for (const v of sides) {
      const p = (a, y) => at(y, FRONT + a * v);
      face(pin, [p(0, -36), p(17, -36), p(15, -10), p(0, -10)], v < 0 ? 2 : 1);
      face(pin, [p(0, -10), p(15, -10), p(9, 12), p(0, 12)], v < 0 ? 2 : 0);
      face(pin, [p(0, 12), p(9, 12), p(0, 41)], v < 0 ? 2 : 0);
    }
    return stack(lat, layer(pin, 0.49, orbit(rot, angle)), layer(sundial(phi), 0.813, orbit(rot, slide)),
      layer(s, 0.895, rot), { ...layer(legs, 0.97, rot), cells: (p) => { const f = chart(p); return paint((q) => q.lat > 0 ? f(q) : null); } }, easel(lip, (p) => {
        const [d, m, l] = byLight(p);
        return (q) => q.lat < 0 ? abs(off(q.lon - FRONT, 30)) < 3 ? m : d : abs(off(q.lon - FRONT, 15)) < 1.8 || q.lat > 5 && abs(off(q.lon - FRONT, 5)) < 1 ? l : m;
      }, { ratio: 1.053, rot, along: true }));
  },
};

// 长臂和臂端的小行星焊在一起。每一圈都从球背绕回来，土星两旁的戒指尖另切两片。
function planet(i, radius) {
  const s = new Sheet(), a = (t) => at(42 + radius * C(t), FRONT + radius * 1.52 * S(t));
  for (let k = 0; k < 8; k++) face(s, [at(42, FRONT), a(k * 45), a(k * 45 + 45)], [2, 4, 1, 3, 3, 1, 2, 2][k], 1);
  const b = i === 5 ? 29 : radius * 1.52;
  for (const v of sides) {
    const p = (x, y) => at(42 + y, FRONT + v * x);
    if (i === 5) face(s, [a(90 * v), p(23, 3.2), p(b, 0), p(23, -3.2)], 2, 1);
    wire(s, [p(b, 0), ...range(6, (j) => p(b + (180 - b) * (j + 1) / 6, 0))], 3, true);
  }
  wire(s, [a(0), at(75, FRONT)], 2);
  return s;
}
const orrery = {
  id: 'alorrery', name: '手摇行星仪', lat: 75, ...rig,
  hues: [hues([62, 44, 27], [19, 35, 56], [186, 112, 35], [255, 232, 149])],
  make(r, lat) {
    const rot = front(r.num(-5, 5), r.num(-5, 5)), start = r.num(0, 360), step = r.pick([137, -137, 103, -103]);
    const sun = easel(globe(75), (p) => {
      const [, m, l] = byLight(p);
      return (q) => mix(m, l, 0.63 + 0.43 * q.y + 0.09 * C(q.lon * 12));
    }, { ratio: 0.225, rot, dim: 0.97 });
    const stand = belt(new Sheet(), 48, [2, 21, 28, 35], (i, j) => j === 1 ? i % 4 ? 0 : 1 : j === 0 ? 3 : i % 2 ? 1 : 4);
    const arms = [0.392, 0.475, 0.558, 0.64, 0.751, 0.883, 1].map((ratio, i) => {
      const colors = (p) => {
        const [d, m, l] = byLight(p), c = p.real ? [[140, 119, 92], m, [26, 142, 157], [190, 65, 31], [212, 133, 73], [229, 187, 89], [95, 172, 149]][i] : [m, l, d][i % 3];
        const ink = [d, c, l, mix(c, d, 0.48), mix(c, l, 0.51)];
        return (k, pos, j) => [...(j === undefined ? k === 3 ? mix(m, d, 0.42) : k === 2 ? l : c : ink[k]).map(Math.round), 255];
      };
      return layer(planet(i, [12, 11, 11, 9, 12, 9, 8][i]), ratio, orbit(rot, start + i * step + r.num(-9, 9)), colors);
    });
    const drum = disc((p) => {
      const [d, m, l] = byLight(p);
      return (x, y, h, t, q) => {
        if (q.lat < 10) return m;
        if (q.lat < 23) return abs(off(t, 15)) < 1.4 || q.lat < 16 && abs(off(t, 5)) < 0.9 ? l : d;
        if (q.lat > 32 || abs(off(t, 30)) < 1) return m;
        return abs(off(t, 30) - 0.2) < 4 ? d : l;
      };
    });
    return stack(lat, sun, easel(stand, drum, { ratio: 1.09, rot, along: true }), ...arms);
  },
};

// 水运仪象台。下层的木人站在转盘上，木门、飞檐和头顶的星图各走各的。
const tower = {
  id: 'alsusong', name: '水运仪象台', lat: 75, ...rig,
  hues: [hues([40, 27, 28], [18, 47, 59], [175, 49, 29], [255, 203, 99]),
    hues([42, 30, 23], [21, 55, 53], [148, 50, 23], [252, 210, 125])],
  make(r, lat) {
    const rot = spin(at(0, FRONT + 90), r.num(-3, 3)), n = r.pick([8, 10]), sw = r.pick([1, 2, 0]);
    const puppets = belt(new Sheet(), n * 2, [-48, -25, -3], [0, 0], FRONT + 90 / n);
    const parade = (p) => {
      const [d, m, l] = byLight(p), dark = shade(d, 0.36);
      const robes = p.real ? [m, [23, 161, 127], [140, 76, 141]] : [m, mix(d, l, 0.55), mix(m, d, 0.45)];
      return (q) => {
        const w = 360 / n, i = mod(Math.round((q.lon - FRONT) / w), n), x = off(q.lon - FRONT, w) * 40 / w, y = (q.lat + 26) * 1.07;
        const a = abs(x), robe = robes[(i + sw) % 3];
        if (y > 12) return a < 6 || y < 15 && a < 10 ? d : dark;
        if (y > 2 && a < 5.5) return y > 11 ? dark : l;
        if (y > 0) return dark;
        if (x > 5 && x < 11 && y > -8) return y > -6 && y < -3 ? m : l;
        if (a > 9 - y * 0.26) return dark;
        if (y > -4 && a < -y + 1 || y < -9 && y > -12) return l;
        return y < -17 ? d : robe;
      };
    };
    const frame = new Sheet();
    const D = 360 / n;
    for (let i = 0; i < n; i++) {
      const x = FRONT + (i + 0.5) * D;
      const p = (y, u) => at(y, x + u);
      const outline = [[-46, 7], [-34, 3.5], [-10, 3.5], [-4, 10]];
      outline.slice(1).forEach(([y, w], k) => {
        const [a, b] = outline[k];
        face(frame, [p(a, -b), p(a, b), p(y, w), p(y, -w)], k === 1 ? 1 : 2, 'line', true);
      });
    }
    const roof = belt(new Sheet(), 2 * n, [-5, 0, 7], (i, j) => j ? 0 : 2);
    for (let i = 0; i < n; i++) {
      const x = FRONT + i * D;
      face(roof, [at(7, x), at(7, x + D / 2), at(15, x + D / 2)], 3, 'line', true);
      face(roof, [at(7, x + D / 2), at(7, x + D), at(15, x + D / 2)], 0, 'line', true);
    }
    const base = belt(new Sheet(), 24, [-52, -46, -40, -33], (i, j) => j === 1 ? i % 3 ? 1 : 2 : j ? 4 : 0);
    const foot = belt(new Sheet(), 16, [-72, -64, -56, -49], (i, j) => j === 1 ? i % 2 ? 1 : 3 : j ? 2 : 0);
    hoop(foot, 16, -72, 0, true);
    const sky = belt(new Sheet(), 12, [0, 22, 46, 73], [0, 0, 0]);
    hoop(sky, 12, 73, 0, true);
    const stars = range(72, () => [r.num(0, 360), r.num(8, 70), r.num(0.8, 3.9)]);
    const chart = (p) => {
      const [d, m, l] = byLight(p);
      return (q) => {
        if (q.lat < 4 || abs(q.lat - 21 - 15 * S(q.lon)) < 1.8) return l;
        if (abs(off(q.lon, 30)) < 1 || abs(q.lat - 44) < 1) return mix(m, l, 0.4);
        for (const [x, y, h] of stars) if (abs(q.lat - y) < h && abs(off(q.lon - x)) * C(q.lat) + abs(q.lat - y) < h) return glow(l);
        return shade(d, 0.85 + 0.44 * C(q.lat));
      };
    };
    // 顶上只封铜环的边，透过经线能看到下面的星图。
    const cage = new Sheet(), hoops = [39, 51, 64, 74], turn = r.num(0, 60);
    for (const y of hoops) hoop(cage, 12, y, 2);
    for (let i = 0; i < 12; i++) wire(cage, hoops.map((y) => at(y, FRONT + i * 30)), 1);
    belt(cage, 12, [34, 39], [2]);
    belt(cage, 12, [64, 74], (i) => i % 3 ? null : 4);
    const crown = belt(new Sheet(), 24, [20, 32, 43, 50], (i, j) => j === 2 ? i % 2 ? 0 : 1 : i % 6 ? null : 1, FRONT + 37.5);
    for (let i = 0; i < 4; i++) {
      const x = FRONT + 90 * i, a = at(20, x + 37.5), b = at(20, x + 52.5);
      face(crown, [a, b, at(8, x + 55), at(8, x + 35)], 2, 'line', true);
    }
    return stack(lat, easel(sky, chart, { ratio: 0.55, rot, rim: (p) => byLight(p)[0] }),
      easel(puppets, parade, { ratio: 0.624, rot: orbit(rot, r.num(-6, 6)), rim: (p) => shade(byLight(p)[0], 0.45) }),
      layer(frame, 0.691, rot), layer(roof, 0.78, rot), layer(base, 0.86, rot), layer(foot, 0.94, rot),
      layer(cage, 1.02, orbit(rot, turn)), layer(crown, 0.716, rot));
  },
};

// 借格里菲斯天文台高低错落的铜顶。正面看大台阶，翻到山后是另一座开缝观星的小楼。
const hill = {
  id: 'alhill', name: '山顶天文台', lat: 60, bare: true,
  hues: [hues([20, 40, 59], [12, 29, 56], [55, 146, 145], [255, 239, 193]),
    hues([29, 37, 64], [22, 23, 58], [45, 90, 145], [254, 220, 158])],
  make(r, lat) {
    const turn = r.pick(sides), high = r.num(32, 39), moon = r.num(32, 46), haze = r.num(-8, 3);
    const sky = range(112, () => [r.num(0, 360), r.num(26, 85), r.num(0.42, 1.4)]);
    const trees = [-69, -61, 66, 72, 133, 145, -148, -139].map((x) => [x, r.num(11, 27), r.num(2, 4)]), low = r.num(7, 12);
    const draw = (p) => {
      const [d, m, l] = byLight(p), dark = shade(d, 0.57), mint = mix(m, l, 0.57);
      const coral = p.real ? mix([235, 88, 64], [200, 92, 135], (high - 33) / 6) : mix(m, l, 0.29), gold = p.real ? [255, 177, 75] : mix(m, l, 0.78);
      const blue = p.real ? [30, 74, 128] : mix(d, m, 0.55), wall = mix(l, m, 0.41);
      // 圆顶切成几瓣，瓦楞在背光一侧挤紧。圆筒的上下口各留一道深檐。
      function dome(x, y, w, h, slit) {
        const z = abs(x), e = sqrt(max(0, w * w - y * y));
        if (y > 0) {
          if (z > e || y > w) return null;
          if (z > e - 1.2 || y < 1.7) return d;
          if (slit && abs(x + 0.22 * e) < 0.17 * w) return dark;
          const u = x / e;
          if (u < -0.69 || u > 0.91) return d;
          if (u < -0.23) return mix(m, d, 0.57);
          if (u < 0.26) return m;
          return u < 0.68 ? mint : m;
        }
        if (z > w + 2 || y < -h) return null;
        if (y > -3 || y < 3 - h) return l;
        if (y > -5 || y < 5 - h) return d;
        if (abs(off(x, 6)) < 1.6) return y < -7 && y > -12 ? gold : d;
        return x > 0 ? l : wall;
      }
      return (q) => {
        const x = off(q.lon - FRONT) * turn, u = abs(x), y = q.lat + low, rear = 180 - u;
        const lamp = mod(sin(q.row * 11.9 + q.col * 7.72) * 3001, 1);
        const ridge = -9 - 0.22 * u + 6 * S(5 * x) + 2 * S(x * 14);
        if (y < -9 && u < 62) {
          const road = 9 + 23 * S((-y - 13) * 8);
          if (y > -55 && abs(x - road) < 1.4 - y / 16) return x < road ? gold : coral;
        }
        if (y < ridge || y < -31 + 8 * C(7 * x)) return y > -48 && lamp > 0.94 ? gold : dark;
        for (const [a, top, w] of trees) if (y < top && y > -16 && abs(x - a) < w * sqrt(1 - (max(0, y) / top) ** 2)) return dark;
        if (y > -11) {
          const middle = dome(x, y - 17, 18.5, 19);
          if (middle) return middle;
          if (u < 57 && y < 6) {
            if (y > 3 || y < -7) return l;
            if (u < 14) return u < 6 ? y > -5 ? gold : dark : l;
            if (y > 1 || y < -5) return d;
            return abs(off(x, 6)) < 1.65 ? gold : wall;
          }
          const wing = dome(u - 39, y - 12, 12, 16, true);
          if (wing) return wing;
          const dx = off(x - 180), dy = y - 12;
          const along = 0.86 * dy - 0.51 * dx, across = 0.86 * dx + 0.51 * dy;
          if (along > 9 && along < 36 && abs(across) < (along > 30 ? 5 : 3.3)) return along > 34 ? gold : across > 0 ? d : blue;
          if (abs(dx + 24) * 0.7 + abs(dy - 39) < 4) return glow(l);
          const other = dome(dx, dy, 21, 22, true);
          if (other) return other;
        }
        if (rear < 31 && y < -6 && y > -18) return y > -10 || y < -15 ? l : m;
        if (u < 57 && y < -10 || rear < 30 && y < -10) return d;
        if (y < 3 + 7 * S(4 * x) + 3 * C(9 * x)) return lamp > 0.84 && y < -4 ? glow(gold) : d;
        if (y < 10 + 3 * S(11 * x) + 6 * C(5 * x)) return blue;
        const X = abs(x - moon) * C(high - low), Y = abs(y - high);
        if (hypot(X, Y) < 8.3) return l;
        if (y < 30 + haze) return mix(gold, coral, (y - 10) / 15);
        if (y < 42 + haze) return mix(coral, blue, (y - 30 - haze) / 12);
        for (const [a, b, w] of sky) if (abs(y - b) < w && abs(off(q.lon - a)) * C(q.lat) < w) return glow(l);
        return mix(blue, dark, (y - 42 - haze) / 25);
      };
    };
    const sheet = globe(lat);
    return sheet && [easel(sheet, draw, { along: true, dim: 0.94 })];
  },
};

export default [vega, mariner, quadrant, bowl, orrery, tower, hill];
