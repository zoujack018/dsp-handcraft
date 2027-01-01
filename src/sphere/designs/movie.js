// 老电影。前景单独剪出来，能让后面的景自己走。一个人或一栋楼始终画在同一张壳上。
import { at, lift, spin, RAD } from '../vec.js';
import { byLight, baseOf, chosen, light } from '../colors.js';
import { plain, range } from '../kit.js';
import { cover, mix, noise, ramp, shade, glow } from '../paint.js';
import { Sheet } from '../sheet.js';
import { easel, globe } from './canvas.js';
import { FRONT } from './bands.js';

const { abs, min, max, sin, cos, floor, round, hypot, PI } = Math;
const pair = [-1, 1], off = (v, n = 360) => v - n * round(v / n), mod = (v, n) => v - n * floor(v / n);
const hues = (line, ...tones) => ({ line, tones }), white = [255, 255, 255];
const rig = { bare: true, tight: 1.06 };
const done = (...layers) => layers.every(l => l.sheet) ? layers : null;
// 试半径要反复给同一根框架取色。同一套配色里，同一格只画一次。
function art(sheet, draw, ratio = 1, rot, dim = 0.87) {
  const palette = new WeakMap();
  return easel(sheet, p => {
    if (!palette.has(p)) {
      const f = draw(p), cache = [];
      palette.set(p, q => cache[q.i] ??= f(q));
    }
    return palette.get(p);
  }, { along: true, dim, ratio, ...(rot && { rot }) });
}
const toward = (tilt) => spin(at(0, FRONT + 90), tilt);
const face = (s, pts, color = 0, line = 'line') => s.face(pts.map(([x, y]) => at(y, x)), { color, line, euler: true });
const rect = (s, a, b, y, z, c, l) => face(s, [[a, y], [b, y], [b, z], [a, z]], c, l);
function belt(s, n, rows, fill = () => 0, start = FRONT) {
  const w = 360 / n;
  for (let i = 0; i < n; i++) rows.slice(1).forEach((z, j) => {
    const c = fill(i, j);
    if (c != null) rect(s, start + w * i, start + w * (i + 1), rows[j], z, c);
  });
  return s;
}
const cap = (s, n, y, x = FRONT, c = 0) => s.face(range(n, i => at(y, x + i * 360 / n)), { color: c, line: 'line', euler: true });
// 网站有些配色三档几乎一样亮，剪影要留足黑白。玩家自己挑的照用。
function inks(p) {
  const level = byLight(baseOf(p)).map(light);
  return byLight(p).map((c, i) => {
    if (p.real || chosen(p, c)) return c;
    const k = level[i], t = min([48, 161, 255][i], max(k, [0, 106, 212][i]));
    return t > k ? mix(c, white, (t - k) / (255 - k)) : shade(c, t / (k || 1));
  });
}
// 剪纸的角要尖。按从上往下的次序找，第一张挡住就不用看下面。
function cut(list) {
  const all = list.map(([i, ...pts]) => {
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
    return { i, pts, l: min(...xs), r: max(...xs), b: min(...ys), t: max(...ys) };
  }).reverse();
  return (x, y, bg, ink) => {
    for (const f of all) {
      if (x < f.l || x > f.r || y < f.b || y > f.t) continue;
      let inside = false;
      for (let j = 0, k = f.pts.length - 1; j < f.pts.length; k = j++) {
        const [a, b] = f.pts[j], [c, d] = f.pts[k];
        if (y > b !== y > d && x < a + (c - a) * (y - b) / (d - b)) inside = !inside;
      }
      if (inside) return ink[f.i];
    }
    return bg;
  };
}

// 每座红岩从一条平地上拔起来。细的那根是手套的大拇指，山壁迎光的一边留一道橙边。
const west = {
  id: 'hobuttes', name: '西部落日', lat: 45, tight: 1.09,
  hues: [hues([86, 32, 43], [47, 23, 40], [201, 66, 32], [255, 239, 168]),
    hues([53, 38, 51], [24, 31, 51], [180, 66, 41], [255, 225, 146])],
  make(r, lat) {
    const top = min(75, lat), g = noise(r), sun = r.num(15, 23), high = r.num(13, 22), shift = r.num(-13, 13);
    const s = belt(new Sheet(), 24, [-6, -27, -45, -60].filter(y => -y <= top));
    if (top === 75) {
      for (let a = FRONT; a < FRONT + 360; a += 30)
        face(s, [[a, -60], [a + 15, -60], [a + 30, -60], [a + 30, -75], [a, -75]]);
      cap(s, 12, -75);
    }
    const left = r.pick([0, 5]), cactus = r.pick([-1, 1]) * r.num(12, 23);
    const cliffs = range(6, i => {
      const tall = i === left ? r.num(31, 43) : r.num(25, 38);
      const v = i === 0 ? -1 : i === 5 ? 1 : r.pick(pair), center = FRONT + 30 + i * 60;
      const f = (...p) => face(s, p.map(([x, y]) => [center + x * v, y]));
      f([-30, -6], [-15, -6], [-13, 7], [-19, 4]);
      f([-15, -6], [0, -6], [1, 9], [-13, 7]);
      f([0, -6], [15, -6], [12, 5], [1, 9]);
      f([15, -6], [30, -6], [19, 0], [12, 5]);
      const h = tall * 0.61 + 2, mesa = i === left || i % 3 === 1;
      if (mesa) {
        f([-13, 7], [1, 9], [12, 5], [10, h], [-12, h]);
        f([-12, h], [10, h], [10, tall - 1], [3, tall + 0.5], [-10, tall]);
        return { v, tall, center, mesa };
      }
      f([-13, 7], [1, 9], [0, h], [-11, h]);
      f([-11, h], [0, h], [-1, tall - 1], [-10, tall]);
      f([1, 9], [12, 5], [14, tall - 5], [7, tall - 5]);
      return { v, tall, center };
    });
    const sky = p => {
      const [d, m, l] = inks(p), orange = p.real ? [255, 151, 51] : mix(m, l, 0.5);
      const blue = p.real ? [38, 66, 94] : mix(d, m, 0.13);
      return q => {
        const y = q.lat, x = off(q.lon - FRONT - shift, 180) * cos(y * RAD), z = hypot(x, y - high);
        const w = g(q.x * 3, q.y * 45, q.z * 3, 2);
        let c = ramp([m, orange, mix(m, l, 0.35), blue, d], (y + 11) / 85 + w * 0.07);
        c = mix(c, l, max(0, 1 - (z - sun) / 12) * 0.27);
        if (w > 0.32 && y < 45) c = mix(c, orange, 0.78);
        return mix(c, l, cover(z - sun));
      };
    };
    const land = p => {
      const [d, m, l] = inks(p), rust = mix(d, m, 0.51), gold = mix(m, l, 0.4);
      return q => {
        const y = q.lat, u = q.lon - FRONT, { v, tall, center, mesa } = cliffs[floor(mod(u, 360) / 60)];
        const x = off(q.lon - center) * v, f = g(q.x * 7, q.y * 32, q.z * 7), k = y + f * 2;
        if (y > -6) {
          const a = x - 0.08 * y * sin(x) + f;
          if (abs(k - tall + 2) < 1.4 || a > 9 || abs(a + 2.5) < 1.4) return gold;
          if (a < -6 || !mesa && x > 1 && x < 7) return k < 9 && k > 6 ? m : mix(d, m, 0.22);
          return k > tall - 6 || mod(k, 12) < 3 ? rust : m;
        }
        const z = off(u - cactus, 90), floorY = -25 + 4 * sin(u * RAD * 6) + 3 * f;
        if (y < floorY) return mix(d, rust, max(0, 0.7 - abs(y + 40) / 12));
        if (abs(z) < 2.2 || z < -4 && z > -7 && y < -12 && y > -20 || z > 4 && z < 7 && y < -9 && y > -16 ||
          z < 1 && z > -6 && abs(y + 19) < 1.65 || z > -1 && z < 6 && abs(y + 15) < 1.65) return d;
        return k > -10 ? gold : k > -14 ? rust : k > -17 ? mix(m, l, 0.25) : m;
      };
    };
    const rot = toward(r.num(-7, 0));
    return done(art(globe(lat), sky, 0.932, rot, 1), art(plain(s, lat), land, 1, rot));
  },
};

// 镜头给到风衣的背面。整幅往下挪 19 度，帽檐落在赤道上。百叶的投影打斜，帽檐和竖起的衣领往另一边斜，全片不画五官。
const coat = cut([
  [0, [-80,-58], [-54,-14], [-19,-3], [-26,9], [-12,8], [-13,24], [16,19], [11,1], [24,3], [19,-8], [48,-14], [74,-55]],
  [1, [-47,-23], [-23,-11], [-29,-9], [-18,-5], [-26,9], [-6,-3], [12,-43], [-20,-14]],
  [0, [-38,-22], [-15,-11], [-19,-6], [-23,4], [-8,-4], [7,-37], [-20,-14]],
  [2, [-26,9], [-11,5], [-2,5], [-6,1]],
  [1, [-13,16], [-10,13], [-9,7], [-13,8]],
  [2, [6,-10], [24,3], [18,-6], [30,-9], [18,-11], [14,-25], [15,-11], [20,-9], [15,-7], [2,-16]],
  [0, [-17,21], [-13,39], [-9,42], [4,37], [16,39], [21,16]],
  [1, [-13,39], [-9,42], [4,37], [16,39], [14,35], [3,34]],
  [1, [-17,30], [8,24], [20,25], [20,21], [5,20], [-17,26]],
  [0, [-38,31], [-16,25], [18,20], [39,16], [36,11], [11,10], [-21,17], [-32,25]],
  [2, [-37,30], [-15,25], [17,21], [35,15], [-17,21]],
]);
const noir = {
  id: 'honight', name: '百叶窗影', lat: 45,
  hues: [hues([49, 49, 52], [12, 14, 18], [95, 99, 100], [246, 242, 225]),
    hues([39, 42, 46], [8, 13, 22], [82, 96, 118], [227, 241, 244])],
  make(r, lat) {
    const step = r.num(10.5, 15), slope = r.num(0.24, 0.52), dir = r.pick(pair), shift = r.num(-14, 14), tilt = r.num(-0.24, 0.06);
    const size = r.num(0.88, 1.13), buildings = range(40, () => r.num(-15, 28));
    const draw = p => {
      const [d, m, l] = inks(p), ink = [d, m, l];
      return q => {
        const y = q.lat + 19, x = off(q.lon - FRONT - shift, 180) * dir, back = abs(off(q.lon - FRONT - shift)) > 90;
        const X = x * cos(q.lat * RAD), b = y - x * slope, k = abs(off(b - 3, step));
        const t = max(abs(x + 0.21 * y) - 57, abs(b - 14) - 43);
        let c = t > 0 ? d : k > step * 0.30 ? mix(m, d, 0.38) : l;
        if (abs(x + 0.21 * y + 35) < 1.8 || abs(x + 0.21 * y - 37) < 2.4) c = d;
        if (abs(x) > 49 && y < buildings[floor(q.lon / 9)])
          c = mod(q.row, 4) < 2 && mod(q.col, 3) === 1 && mod(q.row * 2 + q.col, 5) < 2 ? l : d;
        if (y < -32) return d;
        if (abs(x) < 70 && y < 54) {
          const u = (back ? -X : X) + (back ? 11 : 0), v = y - (back ? 5 : 2);
          c = coat(u / size, (v - tilt * u) / size, c, ink);
        }
        return c;
      };
    };
    return done(art(globe(lat), draw));
  },
};

// 锁孔真挖空。黑纸后面还有一只眼，每一圈经过三道门，眼珠在门缝里左右移。
const keyhole = {
  id: 'hokeyhole', name: '锁孔窥视', lat: 45, tight: 1.07,
  hues: [hues([39, 38, 39], [18, 18, 21], [165, 161, 145], [245, 243, 227])],
  make(r, lat) {
    const s = new Sheet(), top = min(75, lat), slant = r.pick(pair), gaze = r.num(-8, 8);
    const eyes = r.pick([4, 5]), pitch = 360 / eyes, axis = r.num(-11, 11), key = r.num(0.29, 0.67);
    const sill = [-34, -8, 1, 13, 26, 35, 40], edge = [20, 9, 20, 24, 22, 14, 7];
    for (let i = 0; i < 3; i++) {
      const x = FRONT + 120 * i;
      for (const v of pair) {
        for (let j = 1; j < sill.length; j++) {
          const a = sill[j - 1], b = sill[j];
          face(s, [[x + v * edge[j-1], a], [x + v * 36, a], [x + v * 36, b], [x + v * edge[j], b]]);
          rect(s, x + v * 36, x + v * 60, a, b);
        }
        const seam = v > 0 ? 40 : -34, gap = v > 0 ? 7 : 20;
        for (const sign of pair) {
          const atX = a => x + sign * a;
          face(s, [[x, seam], [atX(gap), seam], [atX(36), seam], [atX(30), 45*v], [x,45*v]]);
          face(s, [[atX(36), seam], [atX(60), seam], [atX(60),45*v], [atX(30),45*v]]);
        }
      }
    }
    for (const v of pair) {
      if (top > 45) belt(s, 12, [45*v, top*v]);
      if (top === 75) cap(s, 12, v * 75);
    }
    const spy = p => {
      const [d, m, l] = inks(p);
      return q => {
        const x = off(q.lon - FRONT, pitch) * cos(q.lat * RAD), y = q.lat - 15;
        const a = abs(x) / (pitch * 0.45), b = 1 - a ** 1.45;
        if (y < -23 && y > -48) {
          const h = floor((y + 48) / 5);
          if (abs(x + 3) < 13 - h * 1.9 && mod(y + 48, 5) < 1.8) return l;
        }
        if (y > 14 * b + 3 || y < -11 * b - 2.3 || a > 1) return m;
        if (y > 13 * b || y < -10 * b) return d;
        const t = hypot(x - gaze, y - 1);
        if (t < 10.8) return hypot(x - gaze + 3, y - 5) < 2.15 ? l : t < 6 || t > 9 ? d : m;
        return l;
      };
    };
    // 门和门之间挂一把斜钥匙，齿和柄留着毛边。
    const paper = p => {
      const [d, m, l] = inks(p);
      return q => {
        const x = off(q.lon - FRONT, 120) * slant, y = q.lat;
        const a = off(x - 60, 120) * cos(y * RAD), u = a * cos(key) + y * sin(key), v = y * cos(key) - a * sin(key);
        let c = x < -36 - y * 0.12 || x > 33 - y * 0.075 || y > 52 || y < -47 ? l : d;
        if (x - 0.33 * y < -37 && x + 0.12 * y < -34 || x - 0.21 * y > 48 || y < -43) c = m;
        const h = hypot(u - 3, v - 17);
        if (abs(a) < 32 && abs(y) < 39) {
          if (h < 12 && h > 5.5 || abs(u - 2) < 3.5 && v < 8 && v > -28 ||
              u < 12 && u > 1 && (abs(v + 23) < 3.5 || abs(v + 14) < 2.3)) c = d;
          if (u - 0.1 * v < -12 && u > -18 && v > -26 && v < 4) c = l;
        }
        if (abs(x) < 31 && (abs(y + 38 + x * 0.05) < 1.4 || abs(y - 45 - 0.17 * x) < 1.9)) c = l;
        return c;
      };
    };
    const outer = plain(s, lat);
    return outer && done(art(globe(lat), spy, 0.91), art(outer, paper, 1, spin(at(0, FRONT), axis)));
  },
};

// 圆阵正对镜头，像一块圆形银幕。两面都有舞者，脚尖朝外，手臂围成一圈。
const satin = p => {
  const [d, m, l] = inks(p), c = [d, m, l, mix(d, m, 0.48), mix(m, l, 0.55), shade(d, 0.55)];
  return i => [...(i === 'line' ? p.line : c[i]).map(round), 255];
};
const solid = (s, lat, ratio, rot) => ({ sheet: plain(s, lat), colors: satin, ratio, rot });
function swimmers(n, reach, kick, start) {
  const s = new Sheet(), step = 360 / n;
  for (const sign of pair) for (let i = 0; i < n; i++) {
    const x = i * step + start;
    const f = (color, ...pts) => face(s, pts.map(([a, b]) => [x + a, sign * b]), color);
    f(2, [-6,62], [-10,67], [-7,72], [7,72], [10,67], [6,62]);
    f(4, [-6,62], [6,62], [10,57], [0,52], [-10,57]);
    f(1, [-10,57], [0,52], [10,57], [6,50], [7,44], [0,41], [-7,44], [-6,50]);
    for (const v of pair) {
      const a = v * step / 2, b = v * kick, c = v * (kick - 5.5);
      f(4, [6*v,62], [a,reach], [a,reach-6], [10*v,57]);
      f(2, [0,41], [7*v,44], [b,32], [c,31]);
      f(4, [b,32], [c,31], [b-2*v,13], [b+2*v,16]);
    }
  }
  return s;
}
// 白扇排在中间的小圈，转向和舞队相反。
function fans(n, start) {
  const s = new Sheet(), step = 360 / n;
  for (const v of pair) for (let i = 0; i < n; i++) {
    const x = start + step * i, a = step / 2;
    const f = (color, ...pts) => face(s, pts.map(([u, y]) => [x + u, v*y]), color);
    f(2, [-a+3,15], [0,9], [a-3,15], [0,37]);
    f(1, [0,37], [a-3,15], [a,30], [a,45]);
    f(4, [0,37], [-a+3,15], [-a,30], [-a,45]);
    f(2, [-a,45], [0,37], [a,45], [0,60]);
  }
  return s;
}
const chorus = {
  id: 'hochorus', name: '水上花阵', lat: 75, ...rig,
  hues: [hues([31, 31, 35], [14, 18, 23], [112, 129, 140], [253, 249, 230])],
  make(r, lat) {
    const n = r.pick([8, 9, 10]), m = r.pick([8, 9]), axis = at(r.num(-3, 3), FRONT + r.num(-3.5, 3.5));
    const rot = lift(axis), back = lift(axis.map(x => -x)), start = r.num(0, 360);
    const f = r.pick([n, n + 1]), edge = r.num(0, 360);
    const plume = p => {
      const [d, m] = inks(p);
      return q => {
        const y = abs(q.lat), x = off(q.lon - edge, 360 / f) * f / 180;
        if (y < 9 - 4 * cos(PI * x)) return d;
        if (y > 47 || abs(x) > (50 - y) / 37) return d;
        const k = x * 37 / (50 - y);
        return abs(k) < 0.17 ? m : mix(d, m, 0.44);
      };
    };
    const lining = plain(belt(new Sheet(), 16, [-73,-50,-25,0,25,50,73]), lat);
    const a = swimmers(n, r.pick([54, 59, 64]), r.num(8.9, 12.6), start);
    const b = fans(m, -start);
    return done(solid(a, lat, 1, rot), art(lining, plume, 0.926, rot), solid(b, lat, 0.345, back));
  },
};

// 从观众席看是半圆拱，转到侧面才发现拱与拱之间全是空的。金边沿着台口走，不沿球的经纬线走。
const palace = {
  id: 'hocurtain', name: '金幕影院', lat: 75, ...rig,
  hues: [hues([100, 42, 22], [102, 12, 23], [218, 107, 33], [255, 220, 124])],
  make(r, lat) {
    const rot = toward(r.num(-5, 0)), folds = r.pick([22, 26, 32]), slit = r.num(12, 24), layers = [];
    const arch = r.num(52, 58);
    const pit = new Sheet(), red = new Sheet(), n = r.pick([20, 24, 28]);
    belt(pit, n, [-20, -13, -6, 0]);
    const ground = p => {
      const [d, m, l] = inks(p);
      return q => {
        const y = q.lat, x = abs(off(q.lon - FRONT, 360 / n));
        if (abs(y + 3) < 1.7 && x < 1.7) return glow(l);
        if (abs(y + 7) < 1 || y < -18) return m;
        if (y > -7) return shade(d, 0.49);
        const swag = -16 + 6 * (x * n / 180) ** 2;
        if (abs(y - swag) < 0.96) return mix(m, l, 0.52);
        return y < swag ? shade(d, 0.65) : mix(d, m, 0.36 * sin(x*0.82)**2);
      };
    };
    layers.push(art(plain(pit, lat), ground, 1, rot));
    for (let j = 0; j < 3; j++) {
      const s = new Sheet(), n = 12, shift = r.num(-5, 5), from = arch - j * 2;
      // 在球面上以正前方为圆心量两道弧，半圆两端都落在赤道。
      const point = (a, t, side) => at(Math.asin(sin(a*RAD)*sin(t*RAD))/RAD,
        FRONT + shift + side + Math.atan2(sin(a*RAD)*cos(t*RAD), cos(a*RAD))/RAD);
      for (const side of [0, 180]) for (const [lo, hi] of [[from, from + 6], [from + 6, 74]]) {
        for (let i = 0; i < n; i++) {
          const a = 180*i/n, b = 180*(i+1)/n;
          s.face([point(lo,a,side),point(hi,a,side),point(hi,b,side),point(lo,b,side)], { color: 0, line: 'line' });
        }
      }
      const draw = p => {
        const [d, m, l] = inks(p);
        return q => {
          const h = Math.acos(abs(cos(q.lat * RAD) * cos((q.lon - FRONT - shift)*RAD))) / RAD - from;
          if (h < 2.4) return j === 1 && h > 0.7 ? glow(l) : l;
          if (h < 6) return shade(d, 0.76);
          return ramp([l, m, d, m], (h - 6) / (68 - from));
        };
      };
      layers.push(art(plain(s, lat), draw, [0.979, 0.821, 0.688][j], rot));
    }
    const grid = [0, 18, 36, 53, 70], fan = [slit * 1.6, slit, slit * 0.6, 6.7, 6.7];
    for (const side of [0, 180]) for (const v of pair) {
      const x = FRONT + side, atX = (j, i) => [x + v * (fan[j] + (90 - fan[j]) * i / 4), grid[j]];
      for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++)
        face(red, [atX(j,i), atX(j+1,i), atX(j+1,i+1), atX(j,i+1)]);
    }
    const velvet = p => {
      const [d, m, l] = inks(p), wine = shade(d, 0.49);
      return q => {
        const y = q.lat, x = abs(off(q.lon - FRONT, 180)), t = x - 0.007 * (y - 57) ** 2;
        if (y < 3.4 || t < 5.8) return l;
        if (abs(y - 19 + x * 0.06) < 1.4 && x < 44) return m;
        return ramp([wine, d, mix(d, m, 0.74)], 0.5 + 0.5 * cos(folds * RAD * t));
      };
    };
    return done(...layers, art(plain(red, lat), velvet, 0.55, rot));
  },
};

export default [west, noir, keyhole, chorus, palace];
