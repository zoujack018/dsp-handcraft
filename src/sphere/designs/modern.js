// 器物立着转，正对人的平面构成才把轴放平。
import { at, chain, lift, RAD, spin } from '../vec.js';
import { baseOf, byLight, chosen, light } from '../colors.js';
import { plain, range } from '../kit.js';
import { mix, paint, noise, shade } from '../paint.js';
import { Sheet } from '../sheet.js';
import { FRONT } from './bands.js';
import { easel } from './canvas.js';

const { abs, cos, sin, max, min, floor, round, hypot, PI } = Math;
const mod = (x, n) => x - n * floor(x / n), off = (x, n = 360) => mod(x + n / 2, n) - n / 2;
const white = [255, 255, 255], signs = [-1, 1], rig = { bare: true, tight: 1.06 };
const hues = (line, ...tones) => [{ line, tones }];
// 三色太接近时拉开明暗。手选的颜色照原样用。
function ink(p) {
  const original = byLight(baseOf(p)).map(light);
  return byLight(p).map((c, i) => {
    if (p.real || chosen(p, c)) return c;
    const l = original[i], v = [min(l, 64), max(108, min(157, l)), max(l, 214)][i];
    return l === v ? c : l > v ? shade(c, v / l) : mix(c, white, (v - l) / (255 - l));
  });
}
const swatch = (p) => {
  const [d, m, l] = ink(p);
  return [d, m, l, mix(m, l, 0.5), mix(m, d, 0.55), shade(d, 0.44), mix(l, white, 0.83)];
};
const colors = (palette) => (p) => {
  const list = palette(p);
  return (i) => [...(i === 'line' ? p.line : list[i]).map(round), 255];
};
const layer = (sheet, ratio, palette = swatch, rot = [0, 0, 0, 1]) => ({ sheet, ratio, colors: colors(palette), rot });
const painted = (sheet, ratio, draw, dim = 0.82) => {
  // 镂空的地方不必再画，尤其是窄檐和叶尖。
  const ys = sheet.nodes.map((n) => n.p[1]), lo = min(...ys) - 0.02, hi = max(...ys) + 0.02;
  return easel(sheet, draw, { ratio, dim, along: true, cells: (p) => {
    const pixel = draw(p);
    return paint((q) => q.y >= lo && q.y <= hi ? pixel(q) : null);
  } });
};
function stack(lat, ...parts) {
  const all = parts.map((l) => ({ ...l, sheet: plain(l.sheet, lat) }));
  return all.every((l) => l.sheet) ? all : null;
}
const panel = (s, pts, color = 0, line = 'line') => s.face(pts.map(([x, y]) => at(y, FRONT + x)), { color, line, euler: true });
const rect = (s, a, b, lo, hi, c, edge) => panel(s, [[a, lo], [b, lo], [b, hi], [a, hi]], c, edge);
function drum(n, ys, fill = [0], start = 0, s = new Sheet()) {
  const x = (i) => start + i * 360 / n;
  ys.slice(1).forEach((b, k) => range(n, (i) => {
    const c = typeof fill === 'function' ? fill(i, k) : fill[k % fill.length];
    if (c != null) rect(s, x(i), x(i + 1), ys[k], b, c);
  }));
  return s;
}

// 把八层方函的门全打开。正面从锁扣一直看到心，侧面能看见连起前后框的包角。
const towards = at(0, FRONT);
const axle = (a) => chain(spin(towards, a), lift(towards));
const cases = {
  id: 'bbcases', name: '八重宝函', lat: 75, ...rig,
  hues: hues([66, 45, 36], [100, 46, 29], [215, 148, 50], [226, 229, 219]),
  make(r, lat) {
    const shuffle = r.pick([0, 3, 6, 9]), swing = r.pick(signs), key = r.pick([1, 2, 3]);
    const metal = (p) => [...swatch(p), p.real ? [61, 143, 137] : mix(ink(p)[0], ink(p)[2], 0.41)];
    return stack(lat, ...range(8, (j) => {
      const s = new Sheet(), c = [0, 2, 2, 3, 1, 1, 7, 1][j], width = j < 3 ? 0.078 : j < 6 ? 0.094 : 0.118;
      const b = 0.64, a = b - width;
      for (const z of signs) for (let k = 0; k < 4; k++) {
        const phi = k * PI / 2 + FRONT * RAD;
        const q = (x, y) => [x * cos(phi) - y * sin(phi), z * Math.sqrt(1 - x * x - y * y), x * sin(phi) + y * cos(phi)];
        const tile = (p, color) => s.face(p.map(([x, y]) => q(x, y)), { color, line: 'line' });
        const cuts = [-1, -0.72, -0.21, 0.21, 0.72, 1];
        cuts.slice(1).forEach((v, i) => {
          const u = cuts[i];
          tile([[a * u, a], [b * u, b], [b * v, b], [a * v, a]], i === 0 || i === 4 ? (j % 3 ? 1 : 3) : i === 2 && j !== 2 ? (j === 0 ? 1 : 4) : c);
        });
        if ((j < 2 || (j + k) % 3 === key - 1) && j < 7) tile([[-0.21 * a, a], [0.21 * a, a], [0, a - 0.12]], j ? 1 : 7);
        if (j === 7) {
          tile([[-a, a], [-a * 0.72, a], [-0.21 * a, a], [-0.2, 0.2]], 3);
          tile([[-0.2, 0.2], [-0.21 * a, a], [0.21 * a, a], [0.2, 0.2]], 1);
          tile([[0.2, 0.2], [0.21 * a, a], [0.72 * a, a], [a, a]], 3);
          if (!k) tile([[-0.2, 0.2], [0.2, 0.2], [0.2, -0.2], [-0.2, -0.2]], 7);
        }
        if (j && j % 2 === 0) {
          // 侧面正中嵌一粒菱形宝石，上下两片共用腰线。
          const tip = (u, h) => at(z * h, FRONT + 90 + k * 90 + u);
          s.face([tip(-9, 0), tip(0, 12), tip(9, 0)], { color: z < 0 ? 7 : 3, line: 'line' });
          s.face([tip(0, 12), q(-0.21 * b, b), q(0.21 * b, b)], { color: 1, line: 'line' });
        }
        const u = q(b, b), v = q(0.72 * b, b);
        const bridge = (t) => [t[0], 0, t[2]];
        s.face([u, v, bridge(v), bridge(u)], { color: j % 2 ? 0 : 1, line: 'line' });
      }
      return layer(s, 1 - 0.112 * j, metal, axle(swing * (j * shuffle + (j % 2) * 3)));
    }));
  },
};

const boats = {
  id: 'bbrace', name: '龙舟竞渡', lat: 60, ...rig,
  hues: hues([67, 53, 37], [32, 71, 71], [185, 54, 27], [245, 226, 183]),
  make(r, lat) {
    const beat = r.pick([0.46, 0.68, 0.87]), oars = r.pick([2, 3, 6]), way = r.pick(signs), drift = r.num(-20, 20), chop = r.pick([12, 16, 20]), grain = noise(r);
    const boat = new Sheet(), wave = new Sheet();
    // 龙嘴是豁开的，角和鬃毛向后飞。六把桨从船舷上一直划到水里。
    for (let i = 0; i < 3; i++) {
      const f = (...pts) => panel(boat, pts.map(([x, y]) => [120 * i + way * x, y]));
      for (let k = 0; k < 6; k++) {
        const x = k * 10 - 30;
        f([x, -13], [x + 10, -13], [x + 10, -2], [x, -2]);
        f([x, -2], [x + 3, 6], [x + 8, 6], [x + 10, -2]);
        f([x + 3, 6], [x + 3, 11], [x + 8, 11], [x + 8, 6]);
        f([x, -13], [x + 5, -22], [x + 10, -22]);
      }
      f([-30, -13], [-42, -10], [-54, 11], [-44, 6], [-30, -2]);
      f([-54, 11], [-52, 20], [-40, 12], [-44, 6]);
      f([30, -13], [42, -7], [42, 8], [34, 9], [30, -2]);
      f([34, 9], [42, 8], [55, 5], [49, 10], [41, 14], [33, 18]);
      f([33, 18], [41, 14], [54, 14], [54, 21], [46, 21], [38, 26], [28, 24]);
      f([28, 24], [38, 26], [26, 33], [18, 33]);
      f([34, 9], [33, 18], [28, 24], [17, 24], [23, 20], [16, 16], [28, 16]);
    }
    const rowers = (p) => {
      const [deep, red, cream] = ink(p), gold = p.real ? [236, 166, 53] : mix(red, cream, 0.52), dark = shade(deep, 0.46);
      return ({ lon, lat: y }) => {
        const x = way * off(lon - FRONT, 120), u = abs(x);
        if (x > 15 && y > 12) {
          const d = hypot(x - 38, y - 20);
          if (d < 4.3) return d < 2.2 ? dark : cream;
          return y > 25 || x > 48 || y < 15 ? gold : x < 31 ? red : deep;
        }
        if (u < 30.2) {
          if (y > 6) return y > 9 ? red : dark;
          const oar = abs(off(x + beat * (y + 3) - 4, 10));
          if (oar < 1.45 && y < 3) return dark;
          if (y > -2) return mod(floor(x / 10), oars) ? red : gold;
          if (y < -13) return deep;
        }
        if (u > 41 && y > 4) return abs(off(x + y, 7)) < 1.8 ? gold : red;
        if (abs(y + 3) < 1.6 || abs(y + 12) < 1.4) return gold;
        return abs(off(y + 0.65 * abs(off(x, 8)), 6)) < 1.2 ? gold : red;
      };
    };
    // 空出水天交界的一大片纸，远山和小楼从龙角后滑过去。
    const shore = (p) => {
      const [deep, red, cream] = ink(p), paper = mix(cream, white, 0.36);
      return ({ lon, lat: y, x, z }) => {
        const a = off(lon - FRONT - drift, 120), d = abs(a), hill = grain(x * 6, z * 6, 0, 3);
        if (y < 0) return mix(deep, paper, 0.65 + y / 90);
        const w = 60 - d;
        if (y > 12 && y < 36 && (w < 1.8 || (w < 9 - (y - 12) / 4 && mod(y, 6) < 3))) return deep;
        if (y < 13 + 8 * hill + 4 * cos(d / 8)) return mix(deep, paper, y / 34);
        if (y < 20 + hill * 15) return mix(deep, paper, 0.68);
        if (hypot(a * 0.82, y - 34) < 10) return red;
        return paper;
      };
    };
    for (let i = 0; i < chop; i++) {
      const d = 360 / chop, x = i * d;
      panel(wave, [[x, -28], [x, -17], [x + d * 0.73, -13.8], [x + d, -17], [x + d, -28]]);
    }
    const foam = (p) => {
      const [deep, , cream] = ink(p);
      return ({ lon, lat: y }) => {
        const v = y + 17 + 3 * cos((lon - FRONT) * chop * RAD);
        return v > 0 || abs(v + 6) < 1.3 ? cream : mix(deep, cream, 0.33 + 0.23 * sin(v * 0.8));
      };
    };
    return stack(lat, painted(drum(16, [-31, -6, 17, 44, 60], [0], 11.25), 0.79, shore, 0.98), painted(boat, 0.9, rowers), painted(wave, 1, foam));
  },
};

// 风格派的阳台伸出墙外，黑窗框退到墙后。墙转过一扇窗，就像把隔断推开。
const modern = (p) => {
  const [blue, red, yellow] = ink(p);
  const paper = p.real ? [247, 245, 234] : mix(yellow, white, 0.85), black = p.real ? [25, 25, 32] : shade(blue, 0.33);
  return [blue, red, yellow, black, paper, mix(black, paper, 0.64), mix(black, paper, 0.82), mix(blue, paper, 0.64)];
};
const slab = (s, x, y, w, h, c) => {
  const n = Math.ceil(w / 26), m = Math.ceil(h / 24);
  for (let i = 0; i < n; i++) for (let k = 0; k < m; k++) rect(s, x + i * w / n, x + (i + 1) * w / n, y + k * h / m, y + (k + 1) * h / m, c, c);
};
const house = {
  id: 'bbwalls', name: '会动的墙', lat: 45, ...rig,
  hues: hues([28, 35, 37], [18, 66, 156], [200, 40, 26], [251, 210, 52]),
  make(r, lat) {
    const shift = r.pick([-17, -3, 10]), n = r.pick([3, 4]), d = 360 / n, stride = r.pick(signs);
    const glass = new Sheet(), walls = new Sheet(), rails = new Sheet(), post = new Sheet(), balconies = new Sheet();
    for (let j = 0; j < 4; j++) {
      const u = j * 90 - 45;
      const cuts = [0, 7, 30, 36, 62, 69, 90], rows = [-35, -9, -3, 22, 31];
      cuts.slice(1).forEach((x, i) => rows.slice(1).forEach((y, k) => {
        if (i === 3 && k === (j % 2 ? 0 : 2)) return;
        const c = k === 3 ? 5 : k === 1 || i % 2 === 0 ? 3 : k === 0 && i === 3 ? 0 : r.pick([7, 7, 5, 6]);
        rect(glass, u + cuts[i], u + x, rows[k], y, c, 3);
      }));
    }
    for (let j = 0; j < n; j++) {
      const x = j * d + shift, bar = r.pick([13, 17, 22]);
      slab(walls, x - 47, -38, bar, 71, j % 2 ? 6 : 4);
      slab(walls, x - 40 + bar, -34, r.pick([16, 23]), 15, 5);
      slab(walls, x - 4, 24, n === 4 ? 40 : 56, 10, 4);
      slab(walls, x + 24, -6, n === 4 ? 12 : 20, r.pick([18, 24]), 6);
      slab(post, x - 19, -41, 5.9, j % 2 ? 53 : 75, stride === 1 ? 1 : 0);
      slab(post, x + 28, -20, 5.8, 54, stride === 1 ? 0 : 1);
      slab(rails, x - 38, -12, 71, 5.3, 3);
      slab(rails, x - 7, 15, j % 2 ? 47 : 26, 5.4, j % 2 ? 1 : 2);
      slab(rails, x + 10, -31, 52, 5, 0);
      slab(balconies, x - 17, -8, d * (j % 2 ? 0.64 : 0.42), j % 2 ? 11 : 6, 4);
      slab(balconies, x - 42, 22, d * (j % 2 ? 0.44 : 0.77), 5.3, 4);
      slab(balconies, x - 39, -28, d * 0.43, 7, 6);
      // 扶手比白色的楼板细一截，楼板下面再露一点黑边。
      const a = x - 17, b = a + d * (j % 2 ? 0.64 : 0.42);
      const h = j % 2 ? 3 : -2;
      const rail = [[a, h], [a, h + 7], [b, h + 7], [b, h]].map(([v, y]) => balconies.node(at(y, FRONT + v)));
      for (let i = 0; i < 3; i++) balconies.line(rail[i], rail[i + 1], { color: 3, euler: true });
    }
    return stack(lat, ...[glass, walls, post, rails, balconies].map((s, j) => layer(s, 0.66 + j * 0.085, modern)));
  },
};

// 每个圆都是剪下来的单独一块。大圆的彩晕跟着圆心走，直线和方格另走。
function dot(s, x, y, radius, c) {
  const n = radius > 10 ? 16 : radius > 6 ? 9 : 6;
  const points = range(n, (k) => {
    const a = k * PI * 2 / n, u = radius * RAD, t = y * RAD;
    const h = Math.asin(sin(t) * cos(u) + cos(t) * sin(u) * cos(a));
    return at(h / RAD, FRONT + x + Math.atan2(sin(a) * sin(u) * cos(t), cos(u) - sin(t) * sin(h)) / RAD);
  });
  s.face(points, { color: c, line: c });
}
function line(s, list, c) {
  const ids = list.map(([x, y]) => s.node(at(y, x + FRONT), c));
  for (let i = 1; i < ids.length; i++) s.line(ids[i - 1], ids[i], { color: c, euler: true });
}
const eight = {
  id: 'bbopus', name: '圆点交响', lat: 60, ...rig,
  hues: hues([34, 29, 31], [28, 26, 32], [201, 67, 40], [242, 232, 207]),
  make(r, lat) {
    const wash = noise(r), sc = r.pick([3, 4, 4]), d = 360 / sc, dir = r.pick(signs), tilt = r.num(0.1, 0.64), swing = r.num(-16, 15), bias = r.pick([-9, 3, 15]);
    const circles = new Sheet(), scales = new Sheet(), points = new Sheet(), lines = new Sheet();
    const palette = (p) => {
      const [black, red, cream] = ink(p);
      return [black, red, cream, p.real ? [60, 104, 159] : mix(black, cream, 0.46), p.real ? [242, 180, 47] : mix(red, cream, 0.52)];
    };
    for (let i = 0; i < sc; i++) {
      const x = d * i, sign = dir;
      dot(circles, x - sign * 19, 18, 20, 0);
      dot(circles, x + sign * 24, -18, 10, 3);
      dot(circles, x + sign * 30, 25, 7, 1);
      dot(points, x, -29, 8, 4);
      dot(points, x - sign * 22, -15, 4.8, 0);
      // 右上两排棋子，用斜着的黑线收尾。
      const q = (a, b) => [x + sign * (a + 9), b + tilt * a + 4];
      for (let k = 0; k < 4; k++) for (let j = 0; j < 2; j++) {
        const a = k * 7, b = j * 7;
        panel(scales, [q(a, b), q(a + 7, b), q(a + 7, b + 7), q(a, b + 7)], (j + k) % 2 ? 0 : k === 1 ? 1 : 2, 0);
      }
      const w = (a, b) => [x + sign * a, b];
      line(lines, [w(-26, -30), w(3, 39), w(19, -37)], 0);
      line(lines, [w(-39, -30), w(-20, 1)], 0);
      line(lines, [w(23, -8), w(40, -4)], 1);
      line(lines, [w(25, -14), w(40, -10)], 0);
      line(lines, [w(-38, 11), w(-27, 27), w(-13, 31)], 0);
      panel(points, [w(-7, 2), w(5, 30), w(9, 12), w(4, 2)], 3, 0);
      panel(points, [w(-14, -7), w(4, -4), w(22, -4), w(8, -14)], 1, 0);
    }
    const paper = (p) => {
      const [, red, cream, blue, ochre] = palette(p);
      return ({ x, y, z, lon, lat }) => {
        const h = wash(x * 4, y * 3, z * 4, 3);
        const u = off(lon - FRONT + lat * 0.47, d);
        const v = off(lon - FRONT, d), arc = hypot(abs(v) - d / 2, lat - 3);
        if (lat > 3 && arc < 18) return abs(arc - 16) < 1.4 || abs(arc - 10) < 0.9 ? blue : mix(ochre, cream, 0.57);
        if (abs(lat + 8) < 7 && abs(u) < 32 && abs(off(lat, 5)) < 1) return mix(blue, cream, 0.35);
        if (lat < -12 && abs(u) < 24) return mix(cream, ochre, 0.43 + h);
        return mix(cream, h < 0 ? red : blue, abs(h) * 0.39);
      };
    };
    const halo = (p) => {
      const [black, red, cream, blue, ochre] = palette(p);
      return ({ lon, lat: y }) => {
        const t = (lon - FRONT) / d, x = off(t, 1) * d * dir;
        const l = hypot((x + 19) * 0.95, y - 18);
        if (l < 24) return l < 13 ? black : l < 15 ? blue : l < 18 ? mix(red, black, 0.48) : red;
        if (y > 0) return red;
        const v = hypot(x - 24, y + 18);
        return v < 5 ? ochre : v < 7 ? cream : blue;
      };
    };
    return stack(lat, painted(drum(16, [-56, -31, -5, 20, 44, 56]), 0.77, paper, 1),
      painted(circles, 0.84, halo), layer(scales, 0.9, palette, spin([0, 1, 0], bias)), layer(points, 0.95, palette, spin([0, 1, 0], swing)), layer(lines, 1, palette, spin([0, 1, 0], -swing)));
  },
};

// 波波娃在胶合板上画的硬边，这里真裁开。斜梁一掠过，后面整块的红就被切成几片。
const force = {
  id: 'bbforce', name: '黑梁红日', lat: 60, ...rig,
  hues: hues([42, 28, 24], [32, 26, 24], [186, 40, 25], [202, 146, 84]),
  make(r, lat) {
    const slant = r.pick(signs), start = r.pick([-29, -23, 13, 18]), reach = r.num(0.28, 0.75), gap = r.pick([0, 7, 14]), offset = r.pick([-23, -12, 10, 21]), dust = noise(r);
    const palette = (p) => {
      const [coal, red, brass] = ink(p);
      return [coal, red, brass, p.real ? [230, 217, 181] : mix(brass, white, 0.76), p.real ? [41, 67, 128] : mix(coal, brass, 0.38), mix(brass, coal, 0.57)];
    };
    const ground = (p) => {
      const [coal, red, brass, , , brown] = palette(p);
      return ({ x, y, z, lon, lat }) => {
        const u = off(lon - FRONT + 15, 90);
        const c = u < -24 - 0.56 * lat ? coal : u < 16 + 0.53 * lat ? brown : lat > -24 ? brass : red;
        return shade(c, 0.96 + 0.21 * dust(42 * x, 55 * y, 42 * z));
      };
    };
    const arcs = new Sheet(), wedges = new Sheet(), beams = new Sheet(), highlights = new Sheet();
    for (let i = 0; i < 4; i++) {
      const x = i * 90;
      dot(arcs, x - slant * 11, 21, 21, 1);
      // 圆弧和朱红的圆在一层，像在圆规上多跨了一步。
      const bow = (a, t) => [x - slant * 11 + slant * t * cos(a * RAD), 21 + t * sin(a * RAD)];
      for (let k = -8; k < 1; k++) {
        const a = 18 * k;
        panel(arcs, [bow(a, 33), bow(a, 41), bow(a + 18, 41), bow(a + 18, 33)], 4, 4);
      }
      const strip = (s, ys, left, right, c) => {
        const q = (j, k) => [x + slant * (k ? right[j] : left[j]), ys[j]];
        for (let j = 1; j < ys.length; j++) panel(s, [q(j - 1, 0), q(j - 1, 1), q(j, 1), q(j, 0)], c, c);
      };
      strip(wedges, [-50, -31, -12, 7, 26, 45], [-38, -26, -14, -2, 10, 22], [-10, -1, 7, 14, 20, 29], 1);
      strip(wedges, [-42, -23, -4, 15], [4, 13, 22, 31], [31, 35, 38, 40], 3);
      const ys = [-45, -30, -15, 0, 15, 30, 45];
      strip(beams, ys, ys.map((y) => start - 10 - y * (reach + 0.1)), ys.map((y) => start + 4 - y * reach), 0);
      strip(beams, ys, ys.map((y) => start + 11 + gap - y * reach), ys.map((y) => start + 18 + gap - y * reach), 0);
      strip(highlights, [-28, -16, -4, 8, 20, 32].map((y) => y - 8 + i * 7), [-58, -38, -18, 2, 22, 42], [-43, -25, -7, 12, 31, 50], 3);
    }
    return stack(lat, painted(drum(16, [-60, -36, -12, 12, 36, 60]), 0.735, ground, 1),
      ...[arcs, wedges, beams, highlights].map((s, j) => layer(s, 0.81 + j * 0.075, palette, spin([0, 1, 0], j ? 0 : offset))));
  },
};

export default [cases, boats, house, eight, force];
