// 横着吹的风、下落的水和站着的人，都只绕竖轴转。
import { at, RAD, spin } from '../vec.js';
import { Sheet } from '../sheet.js';
import { plain, range } from '../kit.js';
import { baseOf, byLight, chosen, light } from '../colors.js';
import { glow, mix, noise, ramp, shade } from '../paint.js';
import { EARTH } from '../earth.js';
import { FRONT } from './bands.js';
import { easel } from './canvas.js';

const { abs, cos, sin, floor, min, hypot } = Math;
const mod = (x, n) => x - n * floor(x / n), off = (x, n = 360) => mod(x + n / 2, n) - n / 2;
const W = [255, 255, 255], steel = [24, 37, 54], hues = (line, ...tones) => ({ line, tones });
const rig = { bare: true, tight: 1.055 }, back = spin(at(0, FRONT), 180);
const codes = pal => {
  const [d, m, l] = byLight(pal), [a, , c] = byLight(baseOf(pal)).map(light);
  // 三色都浅的时候把剪影压暗，玩家单挑的照用。
  return [pal.real || chosen(pal, d) ? d : shade(d, min(1, 50 / a)), m,
    pal.real || chosen(pal, l) ? l : mix(l, W, (214 - c) / (255 - c || 1))];
};
const colors = pal => {
  const [d, m, l] = codes(pal), all = [d, m, l, mix(d, m, 0.48), mix(m, l, 0.48), mix(d, l, 0.44), shade(d, 0.45), mix(l, W, 0.64), pal.real ? [246, 126, 43] : m];
  return i => [...(i === 'line' ? pal.line : all[i]).map(Math.round), 255];
};
const stack = (lat, ...parts) => {
  const out = parts.map(p => ({ ...p, sheet: plain(p.sheet, lat) }));
  return out.every(p => p.sheet) ? out : null;
};
const plate = (sheet, ratio, rot = [0, 0, 0, 1]) => ({ sheet, ratio, rot, colors });
const art = (sheet, ratio, brush, dim = 0.8) => easel(sheet, pal => brush(codes(pal), pal), { ratio, dim, along: true });
const face = (s, pts, color = 0, line = 'line') => s.face(pts.map(([x, y]) => at(y, x)), { euler: true, color, line });
const wire = (s, pts, color = 'line') => {
  const ids = pts.map(([x, y]) => s.node(at(y, x)));
  ids.slice(1).forEach((b, i) => s.line(ids[i], b, { color, euler: true }));
};
const box = (s, x, y, u, v, c, edge) => face(s, [[x, y], [u, y], [u, v], [x, v]], c, edge);
const cap = (s, n, y, c = 0, start = FRONT) => s.face(range(n, i => at(y, start + i * 360 / n)), { color: c, line: 'line', euler: true });
function belt(s, n, ys, fill = () => 0, start = FRONT) {
  const x = i => start + i * 360 / n;
  for (let i = 0; i < n; i++) ys.slice(1).forEach((y, j) => {
    const c = fill(i, j);
    if (c != null) box(s, x(i), ys[j], x(i + 1), y, c);
  });
  return s;
}
function shell(ys, n = 14) {
  const s = belt(new Sheet(), n, ys);
  for (const y of ys) if (abs(y) === 75) cap(s, n, y);
  return s;
}
// 四级先把画布上下裁平，够到七十五度再封顶。
const orb = lat => shell(lat < 75 ? [-60, -40, -20, 0, 20, 40, 60] : [-75, -51, -26, 0, 26, 51, 75]);

// 喷口和白热火芯一齐走。两排高炉交错起来，后排从前排的齿缝里透出来。
const engines = { id: 'khburn', name: '万炉齐燃', ...rig, lat: 75, hues: [
  hues(steel, [17, 38, 67], [222, 79, 35], [151, 229, 255]),
  hues(steel, [31, 37, 61], [255, 135, 40], [188, 249, 249])
], make(r, lat) {
  const cloud = noise(r), turn = r.int(0, 15) * 22.5, n = r.pick([8, 9, 10, 12]), crown = r.num(12, 22), flare = r.num(0.43, 0.65);
  const ice = art(shell([-5, 18, 42, 63, 75]), 0.82, ([d, , l], pal) => {
    const sea = pal.real ? [31, 91, 145] : mix(d, l, 0.36);
    return p => {
      const land = EARTH[p.row][floor(mod(p.lon + turn, 360) * p.of / 360)];
      const snow = cloud(p.x * 5, p.y * 10, p.z * 5, 3);
      return mix(land ? l : sea, mix(l, W, 0.8), (p.lat - 42) / 20 + snow * 1.7);
    };
  }, 0.92);
  const bank = (count, ratio, start, deep) => {
    const w = 360 / count, s = new Sheet(), h = w * (deep ? 0.22 : 0.315);
    range(count, i => {
      const x = start + i * w, tip = r.num(deep ? 43 : 55, deep ? 54 : 72);
      const rows = [[deep ? 12 : crown, 0.58], [4, 1], [-7, 1], [-14, 0.72], [-32, flare], [-(tip + 32) / 2, 0.42], [-tip, 0]];
      rows.slice(1).forEach(([v, b], j) => {
        const [y, a] = rows[j];
        face(s, [[x - h * a, y], [x + h * a, y], [x + h * b, v], [x - h * b, v]]);
      });
    });
    return art(s, ratio, ([d, m, l], pal) => {
      const plasma = pal.real ? [15, 114, 255] : mix(d, l, 0.52), white = mix(l, W, 0.91);
      return p => {
        const x = abs(off(p.lon - start, w)) / h, y = p.lat;
        if (y > -7) {
          if (y > crown - 3 || abs(y) < 1.5 || x > 0.84) return d;
          if (y > 3 && x < 0.38) return abs(y - 0.53 * crown) < 1.7 ? glow(l) : d;
          if (y > 1 && x > 0.55) return mix(d, m, 0.39);
          return y < -3 && mod(x * 16 + y, 6) < 3 ? shade(d, 0.55) : m;
        }
        if (y > -13) return y > -10 ? shade(d, 0.45) : l;
        const t = x * (1.1 - y / 82) - (y + 24) / 102 + 0.17 * sin(0.55 * y);
        return t < 0.26 ? glow(white) : ramp([white, l, plasma, d], t * (deep ? 1.23 : 0.99));
      };
    }, 0.72);
  };
  const drum = art(shell([-29, -12, 10, 22]), 0.74, ([d, m, l]) => p =>
    abs(p.lat + 2) < 4 ? (p.col % 4 ? m : glow(l)) : p.lat < -18 ? mix(d, l, 0.65) : d);
  return stack(lat, ice, drum, bank(n, 1, FRONT, false), bank(n === 12 ? 9 : n + 1, 0.91, FRONT + 180 / n, true));
} };

// 外圈是透空的钢梁，银色反射板在它后面走，六座塔中间只挂一个舱。
const dish = { id: 'khfast', name: '听星大锅', ...rig, lat: 75, hues: [
  hues([39, 53, 67], [28, 52, 70], [69, 149, 169], [222, 237, 237]),
  hues([67, 56, 56], [47, 47, 66], [164, 123, 95], [247, 230, 201])
], make(r, lat) {
  const s = new Sheet(), bowl = new Sheet(), n = r.pick([18, 24]), step = 360 / n, high = r.num(29, 48), depth = r.num(26, 39);
  belt(s, n, [-14, -8], i => i % 3 ? 0 : 1);
  range(n, i => {
    const x = FRONT + i * step;
    wire(s, [[x, -14], [x + step / 2, -depth], [x + step, -14]]);
    wire(s, [[x + step / 2, -depth], [x + 1.5 * step, -depth]]);
  });
  range(6, i => {
    const x = FRONT + (n === 18 ? 20 : 30) + i * 60;
    wire(s, [[x, -8], [x, high]]);
    wire(s, [[x + 360 / n, -8], [x + 6, high - 9], [x, high]]);
    wire(s, [[x + 6, high - 9], [x + 30, 9], [x + 60, high]]);
    face(s, [[x, high], [x + 4.6, high + 6], [x - 4.6, high + 6]], 1);
  });
  const a = r.int(0, 10), rows = [-75, -53, -30, -9];
  rows.slice(1).forEach((y, j) => range(12, i => {
    const x = FRONT + (i + j * 0.5) * 30, z = rows[j];
    face(bowl, [[x, z], [x + 30, z], [x + 15, y]], (i + j + a) % 7 ? 2 : 4);
    face(bowl, [[x + 15, y], [x + 45, y], [x + 30, z]], (i + a) % 6 ? 4 : 1);
  }));
  cap(bowl, 12, -75, 0);
  const pod = belt(new Sheet(), 16, [0, 16, 42, 62], (i, j) => j !== 1 ? 0 : i % 4 ? 8 : 2);
  return stack(lat, plate(s, 1, spin([0, 1, 0], r.num(-5, 5))), plate(bowl, 0.91), plate(pod, r.num(0.31, 0.355)));
} };

// 塔尖和塔根不能分家。镜子之间留空，后排的反光才闪得出来。
const furnace = { id: 'khsalt', name: '敦煌聚日', lat: 75, ...rig, hues: [
  hues([66, 46, 39], [28, 54, 69], [209, 110, 47], [255, 221, 122]),
  hues([38, 42, 54], [27, 52, 83], [184, 73, 35], [255, 184, 67])
], make(r, lat) {
  const n = r.pick([12, 14, 16]), swing = r.pick([1, -1]), field = (count, ratio, y, x) => {
    const s = new Sheet(), w = 360 / count;
    range(count, i => {
      const a = x + i * w, h = w * 0.37;
      face(s, [[a - h, y], [a + h, y], [a + h + 3 * swing, y + 15], [a - h + 3 * swing, y + 15]]);
      wire(s, [[a - h, y], [a, y - 11], [a + h, y]]);
    });
    return art(s, ratio, ([d, m, l], pal) => p => {
      const u = mod(p.lon - x + w / 2, w) / w, v = (p.lat - y) / 15;
      if (abs(off(p.lon - x - 40, 180)) < 11 && ratio < 1) return glow(l);
      const t = swing > 0 ? u + v * 0.48 : 1 - u + v * 0.48;
      return t < 0.56 || t > 1.13 ? d : t < 0.69 ? l : t < 0.85 ? (pal.real ? [177, 220, 220] : mix(l, W, 0.45)) : m;
    }, 0.45);
  };
  const dune = art(shell([-75, -54, -34]), 0.93, ([d, m, l]) => p => {
    const y = p.lat + 6 * sin(p.lon * RAD * 4);
    return y > -46 ? l : y > -58 ? m : mix(d, m, 0.4);
  });
  const tower = new Sheet(), offset = r.num(-17, 17), deck = r.int(24, 36), rays = r.pick([8, 12, 16]);
  range(4, i => {
    const x = FRONT + i * 90, ribs = [[-21, 13], [-5, 8], [14, 6], [deck, 6], [deck + 6, 15], [55, 21], [61, 21]];
    ribs.slice(1).forEach(([y, b], k) => {
      const [z, a] = ribs[k];
      face(tower, [[x - a, z], [x + a, z], [x + b, y], [x - b, y]]);
    });
  });
  const spire = art(tower, 0.795, ([d, m, l]) => p => {
    const u = off(p.lon - FRONT, 90) * cos(p.lat * RAD);
    if (p.lat > 55) return d;
    if (p.lat > deck + 6) return abs(u) > 10 ? m : glow(abs(u) < 6 ? mix(W, l, 0.22) : l);
    if (p.lat > deck || abs(p.lat - 8) < 2) return d;
    return u < -2 ? m : u < 1 ? mix(m, l, 0.41) : d;
  });
  const sun = art(shell([-18, 7, 32, 56, 75]), 0.72, ([d, m, l]) => p => {
    const x = off(p.lon - FRONT - offset, 90) * cos(p.lat * RAD), y = p.lat - 46;
    const h = hypot(x, y);
    if (h < 23) return glow(mix(l, W, 0.65));
    const ray = sin(rays * Math.atan2(y, x));
    return h < 26 || ray > 0.61 ? l : ramp([l, m, mix(d, m, 0.67)], (h - 17) / 64);
  });
  return stack(lat, field(n, 1, -32, FRONT), field(n, 0.87, -16, FRONT + 180 / n), dune, spire, sun);
} };

// 立面的横坐标随经度走，每张图的经度中心都在赤道上。
function cutout(s, lon, flip = 1) {
  return (xy, c, edge) => face(s, range(xy.length / 2, i => [lon + xy[2 * i] * flip, xy[2 * i + 1]]), c, edge);
}

// 天幕的裂口下宽上窄，枯枝剪影和一行逃走的鸟都能独自经过太阳。
const skyfall = { id: 'khozone', name: '天漏了', ...rig, lat: 75, hues: [
  hues([38, 35, 50], [27, 26, 38], [232, 64, 27], [255, 210, 110]),
  hues([40, 29, 48], [42, 27, 46], [210, 47, 48], [255, 179, 80])
], make(r, lat) {
  const s = new Sheet(), birds = new Sheet(), sky = new Sheet(), turn = r.pick([-1, 1]);
  range(4, i => {
    const f = cutout(s, FRONT + 90 * i, turn);
    f([-11, -46, 11, -46, 4, -29, -5, -29]);
    f([-5, -29, 4, -29, 6, -8, 2, -3, -3, -9]);
    f([-3, -9, 2, -3, -15, 2, -22, -3]);
    f([-22, -3, -15, 2, -19, 19, -24, 6]);
    f([-22, -3, -24, 6, -38, 11]);
    f([2, -3, 6, -8, 15, 10, 9, 11]);
    f([9, 11, 15, 10, 29, 21, 17, 18]);
    f([2, -3, 9, 11, 3, 23, -3, 20]);
    f([-3, 20, 3, 23, 6, 39, -1, 29, -13, 32]);
    f([-5, -29, -25, -16, -31, -20, -11, -46]);
    f([-25, -16, -35, -7, -31, -20]);
  });
  const earth = art(shell([-75, -53, -32]), 0.93, ([d, m]) => p => {
    const t = p.lat + 5 * sin(p.lon * RAD * 6);
    return t > -38 ? d : t > -45 ? m : t > -52 ? mix(d, m, 0.48) : d;
  });
  const cut = range(24, i => [9, 25, 38, 27, 11, -5][i % 6] + r.num(-4, 4));
  range(24, i => {
    const x = FRONT + (i - 2) * 15, a = cut[i], b = cut[(i + 1) % 24];
    const edge = (u, y) => [y, y + (60 - y) / 3, y + (60 - y) * 2 / 3, 60].map(t => [u, t]);
    const q = edge(x, a), z = edge(x + 15, b);
    for (let j = 0; j < 3; j++) face(sky, [q[j], z[j], z[j + 1], q[j + 1]]);
  });
  range(12, i => { const x = FRONT + i * 30; face(sky, [[x, 60], [x + 15, 60], [x + 30, 60], [x + 30, 75], [x, 75]]); });
  cap(sky, 12, 75);
  const air = art(sky, 0.85, ([d, m, l], pal) => {
    const cold = pal.real ? [52, 129, 157] : mix(d, l, 0.45);
    return p => {
      const t = mod((p.lon - FRONT) / 15 + 2, 24), k = floor(t);
      const h = p.lat - cut[k] * (1 - t + k) - cut[(k + 1) % 24] * (t - k);
      return h < 3 ? l : h < 8 ? m : ramp([cold, d], h / 40);
    };
  });
  const flock = r.int(7, 10);
  range(flock, i => {
    const f = cutout(birds, FRONT + i * 360 / flock + 22), y = r.num(3, 23);
    f([-13, y + 4, -6, y + 7, 0, y + 1, 8, y + 7, 14, y + 4, 0, y - 4], 0);
  });
  const sunrise = r.num(-12, 12);
  const blaze = art(orb(lat), 0.69, ([d, m, l]) => p => {
    const h = hypot(off(p.lon - FRONT - sunrise, 90) * cos(p.lat * RAD), p.lat);
    if (h < 23) return glow(mix(l, W, 0.74));
    return ramp([l, m, mix(m, d, 0.4)], (h - 23) / 32);
  }, 0.97);
  return stack(lat, plate(s, 1), earth, air, plate(birds, 0.78, back), blaze);
} };

export default [engines, dish, furnace, skyfall];
