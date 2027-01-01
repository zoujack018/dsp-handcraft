// 物理。把实验桌上的几厘米拉到几万米。
import { RAD, at, spin, chain, lift } from '../vec.js';
import { baseOf, byLight, chosen, light } from '../colors.js';
import { plain, range } from '../kit.js';
import { glow, mix, noise, shade, ramp } from '../paint.js';
import { Sheet } from '../sheet.js';
import { easel, globe } from './canvas.js';
import { FRONT } from './bands.js';

const { abs, sin, cos, sqrt, PI, min, max, hypot, exp, floor, round } = Math;
const both = [-1, 1], white = [255, 255, 255];
const mod = (x, w) => x - w * floor(x / w), wrap = (x, w = 360) => mod(x + w / 2, w) - w / 2;
const face = at(0, FRONT), right = at(0, FRONT + 90);
const tilt = (deg, roll = 0) => chain(spin(face, roll), spin(right, deg));
const hues = (line, ...tones) => [{ line, tones }];
const stack = (...all) => all.every(l => l.sheet) ? all : null;
const fill = (s, pts, color = 0) => s.face(pts.map(([x, y]) => at(y, x)), { color, line: 'line', euler: true });
// 亮底也要压得住暗部。自己选的颜色保留原样。
function ink(p) {
  const [a, b, c] = byLight(p), [d, m, l] = byLight(baseOf(p)).map(light);
  const tint = (x, k, v) => p.real || chosen(p, x) ? x : v < k ? shade(x, v / k) : mix(x, white, (v - k) / (255 - k || 1));
  return [tint(a, d, min(d, 53)), tint(b, m, min(157, max(105, m))), tint(c, l, max(209, l))];
}

// 三根转轴绕着视线各隔 60 度，都朝观众歪一点，正面才是三道交叉的扁椭圆。电子和自己的弧光在同一层。
const atom = {
  id: 'pxatom', name: '原子模型', lat: 15, bare: true, tight: 1.11,
  make(r, lat) {
    const roll = r.num(-29, 29), swap = r.pick(both), lean = r.num(15, 23);
    const orbits = range(3, j => {
      const s = new Sheet(), rad = 9.2 + j, o = FRONT + swap * (j === 1 ? -51 : 52) + r.num(-16, 16);
      const q = 2.2, end = sqrt(rad * rad - q * q), step = (360 - end * 2) / 18;
      for (let i = 0; i < 18; i++) {
        const a = o + end + step * i;
        fill(s, [[a, -q], [a + step, -q], [a + step, q], [a, q]]);
      }
      const arc = Math.asin(q / rad);
      fill(s, both.flatMap(v => range(6, i => {
        const t = arc + (PI - 2 * arc) * i / 5;
        return [o + v * rad * cos(t), v * rad * sin(t)];
      })));
      const draw = p => {
        const [d, m, l] = ink(p), col = j === 1 ? m : l, track = mix(d, m, 0.33);
        return q => {
          const x = wrap(q.lon - o), y = q.lat, a = hypot(x, y);
          if (a < rad + 0.5) return a > rad - 1.8 ? d : hypot(x + 2.5, y - 2.6) < 2.9 ? glow(l) : mix(col, m, 0.25);
          return abs(y) < 1.5 ? mix(track, col, 1 - mod(-x, 360) / 136) : d;
        };
      };
      return easel(plain(s, lat), draw, { ratio: 1 - j * 0.105, rot: tilt(-lean, roll + 60 * j), along: true });
    });
    const core = p => {
      const [d, m, l] = ink(p);
      return q => ramp([shade(d, 0.5), m, m, l], 0.56 + 0.41 * q.y + 0.17 * cos((q.lon - FRONT + 27) * RAD));
    };
    // 低纬度封不上两极，用几道宽带交叉围住恒星。
    const count = lat < 30 ? 3 : lat < 60 ? 2 : 1;
    const nucleus = globe(lat);
    return stack(...orbits, ...range(count, i => easel(nucleus, core, {
      ratio: 0.212 + (count - 1 - i) * 0.048, rot: tilt(0, roll + i * 180 / count), along: true,
    })));
  },
};

// 取实球谐函数在赤道的截面。p、d、f 的波幅依次是 cos φ、cos 2φ、cos 3φ。
// 投影半径就是波幅的绝对值。往球面上反推，轮廓两边恰好是斜直线。
const cloud = {
  id: 'pxcloud', name: '电子云', lat: 75, bare: true, tight: 1.1,
  make(r, lat) {
    const spread = r.num(15, 30), axis = at(r.num(-6, 6), FRONT + r.num(-6, 6)), start = r.num(0, 60);
    const layers = [3, 2, 1].map((l, j) => {
      const s = new Sheet(), angle = 90 / l, n = l === 1 ? 2 : 1;
      for (let k = 0; k < 2 * l; k++) {
        const o = k * angle * 2;
        for (const dir of both) {
          const x = (y, i) => [o + dir * y * i / (l * n), y];
          fill(s, [[o, 0], ...range(n + 1, i => x(18, i))]);
          for (const y of [18, 35, 52]) for (let i = 0; i < n; i++) {
            fill(s, [x(y, i), x(y + 17, i), x(y + 17, i + 1), x(y, i + 1)]);
          }
        }
      }
      const draw = p => {
        const [d, m, a] = ink(p);
        return q => {
          const t = cos(l * q.lon * RAD), c = t < 0 ? m : d;
          const edge = q.lat - Math.acos(abs(t)) / RAD;
          return edge < 4 ? shade(c, 0.68) : ramp([c, c, mix(c, a, 0.86), c], edge / 73);
        };
      };
      return easel(plain(s, lat), draw, { ratio: 1 - j * 0.29, rot: chain(lift(axis), spin([0, 1, 0], start + spread * j)), dim: 0.92, along: true });
    });
    return stack(...layers, easel(globe(lat), p => { const [, m, l] = ink(p); return q => mix(l, m, 0.5 - q.y * 0.47); }, { ratio: 0.182 }));
  },
};

// 一层整球。每幅都让背面也能单独看。
const canvas = (lat, draw, dim = 0.9) => stack(easel(globe(lat), draw, { dim, along: true }));
// 凸多边形到最近一条边的有向距离，里面为正。玻璃的尖角不用圆笔。
function facet(...points) {
  const lines = points.map(([x, y], i) => {
    const [a, b] = points[(i + 1) % points.length], k = hypot(a - x, b - y);
    return [x, y, (a - x) / k, (b - y) / k];
  });
  return (x, y) => {
    let d = 1e3, e = -1e3;
    for (const [a, b, c, f] of lines) {
      const r = c * (y - b) - f * (x - a);
      d = min(d, r); e = max(e, r);
    }
    return max(d, -e);
  };
}
// 只有一层的蓝图存不了朝向。先把经纬网绕着正面转，再画图。
const rotate = (origin, roll) => {
  const c = cos(roll * RAD), s = sin(roll * RAD);
  return q => {
    const t = (q.lon - origin) * RAD, z = cos(q.lat * RAD), x = z * sin(t);
    return [Math.atan2(x * c + q.y * s, z * cos(t)) / RAD, Math.asin(q.y * c - x * s) / RAD];
  };
};

// 四块独立的方板围成一圈。两种振动叠起来，沙子集中在不动的线上，线外只留零星几粒。
const sound = {
  id: 'pxsand', name: '声振沙纹', lat: 45, bare: true, tight: 1.09,
  make(r, lat) {
    const modes = [[1, 3, 1], [2, 4, -1], [4, 2, 1], [1, 5, -1], [0, 4, 1], [2, 6, 1]];
    const offset = r.int(0, modes.length - 1), grit = noise(r), rot = tilt(r.num(-4, 4), r.num(-32, 32));
    const plates = new Sheet(), pins = new Sheet(), side = 38;
    for (let k = 0; k < 4; k++) {
      const o = FRONT + 90 * k;
      const point = (i, j) => [o + i * side / 2, Math.atan(Math.tan(j * side * RAD / 2) * cos(i * side * RAD / 2)) / RAD];
      for (let i = -2; i < 2; i++) for (let j = -2; j < 2; j++) {
        fill(plates, [point(i, j), point(i + 1, j), point(i + 1, j + 1), point(i, j + 1)]);
      }
      plates.line(plates.node(at(0, o + side)), plates.node(at(0, o + 90 - side)), { color: 'line' });
    }
    // 两道弓背朝外，马尾只牵一条线。两头的弓根和弓尖随板边滑过。
    for (const v of both) for (const a of [FRONT - 82, FRONT + 98]) {
      const y = v * 32, h = v * 40, z = v * 45;
      const point = (x, t) => pins.node(at(t, a + x));
      pins.line(point(28, y), point(152, y), { color: 2, euler: true });
      for (let i = 0; i < 10; i++) {
        const x = 4 + i * 16;
        fill(pins, [[a + x, h], [a + x + 16, h], [a + x + 16, z], [a + x, z]], i === 1 || i === 8 ? 2 : 1);
      }
      fill(pins, [[a + 4, h], [a + 20, h], [a + 36, h], [a + 28, y], [a + 12, y]], 0);
      fill(pins, [[a + 148, h], [a + 164, h], [a + 152, y]], 0);
    }
    const draw = p => {
      const [d, m, l] = ink(p);
      return q => {
        const angle = wrap(q.lon - FRONT, 90), k = mod(round((q.lon - FRONT) / 90), 4);
        const u = (angle / side + 1) * PI / 2, j = (Math.atan(Math.tan(q.lat * RAD) / cos(angle * RAD)) / (side * RAD) + 1) * PI / 2;
        const [n, b, sign] = modes[(offset + k) % modes.length];
        const f = abs(cos(n * u) * cos(b * j) + sign * cos(b * u) * cos(n * j));
        // 按坡度换算到线的距离，不然两条线交叉处会糊成一块。
        const dx = n * sin(n * u) * cos(b * j) + sign * b * sin(b * u) * cos(n * j);
        const dy = b * cos(n * u) * sin(b * j) + sign * n * cos(b * u) * sin(n * j);
        const dist = f / (hypot(dx, dy) + 0.25) / (2 * RAD);
        const g = grit(q.x * 55, q.y * 55, q.z * 55), edge = 45 - max(abs(u - PI / 2), abs(j - PI / 2)) / (2 * RAD);
        if (edge < 1.3) return m;
        if (edge < 3.4) return shade(d, 0.55);
        if (edge < 4.7) return mix(d, m, 0.59);
        const pin = hypot(u - PI / 2, j - PI / 2) / (2 * RAD);
        if (pin < 5) return pin < 2.4 ? l : pin < 4 ? m : d;
        const sand = dist * 0.258 + 0.53 * g;
        return sand < 0.37 ? mix(l, m, abs(g) * 0.6) : sand < 0.62 ? m : g > 0.69 ? mix(d, m, 0.72) : shade(d, 0.66 + 0.15 * g);
      };
    };
    const colors = p => { const tones = ink(p); return c => [...(c === 'line' ? p.line : tones[c]).map(round), 255]; };
    return stack(easel(plain(plates, lat), draw, { rot, ratio: 0.91, dim: 0.92, along: true }),
      { ratio: 1, sheet: plain(pins, lat), rot, colors });
  },
};

// 纹影照片里，激波一侧亮、一侧暗。机头、翼根和机尾各往后拖一对，弧度略有不同。
const sonic = {
  id: 'pxsonic', name: '突破音障', lat: 45, bare: true,
  hues: hues([106, 48, 30], [36, 29, 35], [216, 90, 41], [255, 221, 142]),
  make(r, lat) {
    const to = rotate(FRONT, r.num(-14, 44)), sweep = r.num(0.82, 1.29), high = r.num(-4.5, 4.5);
    const ground = noise(r), gap = r.num(-6, 2), size = r.num(1.29, 1.56);
    const wave = (a, b) => a * exp(-abs(a) / b) * 2.7 / b;
    const wing = facet([7, 2], [-7, 16], [-11, 16], [-7, 2]);
    const tail = facet([-13, 1], [-19, 8], [-22, 8], [-18, 1]);
    const hull = facet([-19, 0], [-19, 2.9], [1, 3.15], [13, 2.22], [25, 0]);
    const draw = p => {
      const [d, m, l] = ink(p), dark = shade(d, 0.45), steel = mix(d, l, 0.56);
      return q => {
        const [x, y] = to(q);
        let k = 0.18 * cos(y * 0.045) + 0.09 * ground(q.x * 12, q.y * 12, q.z * 12, 2);
        for (const v of [0, 1]) {
          const u = wrap(x - gap - v * 180) / size, z = abs(y + (v ? high : -high)) / size;
          if (u > -23 && u < 26 && z < 16) {
            if (hypot((u - 7) / 5, z / 1.64) < 1) return steel;
            if (u < -18 && z < 1.9) return glow(l);
            if (u > -7 && u < 1 && abs(u + z * 0.56) < 0.78 && z < 12 && z > 3.2) return mix(d, m, 0.66);
            if (wing(u, z) > -0.38 || tail(u, z) > -0.35 || hull(u, z) > -0.4) return dark;
          }
          const h = sqrt(z * z + 9) - 3;
          k += wave(wrap(u - 27 - 0.24 * h + h * sweep, 360 / size), 2.58);
          k += wave(wrap(u - 4 + h * sweep, 360 / size), 1.9) * 0.73;
          k -= wave(wrap(u + 19 + h * sweep * 1.11, 360 / size), 2.55) * 0.84;
          if (u < -19 && u > -90) k += (0.93 + 0.43 * cos(z * 2)) * exp(-z / 4) * (90 + u) / 70;
        }
        return k < 0 ? mix(m, d, -k) : mix(m, l, k);
      };
    };
    return canvas(lat, draw, 0.94);
  },
};

export default [atom, cloud, sound, sonic];
