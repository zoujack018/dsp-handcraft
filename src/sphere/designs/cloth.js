// 花砖、毯子、印花布。壳上的画以度为单位，朝人的一面留给最清楚的花样。
import { at, chain, latOf, lift, lonOf, RAD, slerp, spin } from '../vec.js';
import { baseOf, byLight, chosen, light } from '../colors.js';
import { plain, range } from '../kit.js';
import { cellAt, cover, mix, shade } from '../paint.js';
import { Sheet } from '../sheet.js';
import { easel, globe as canvas } from './canvas.js';

const { abs, min, round, floor, hypot, cos, sin, atan2, PI } = Math;
const F = 124, signs = [-1, 1];
const mod = (x, m) => x - m * floor(x / m), off = (x, m) => x - m * round(x / m);
const hues = (line, ...tones) => [{ line, tones }];
// 试不同的半径时会反复要同一份图纸。只留上一次通过检查的骨架，每次重新配色和摆转轴。
function reuse() {
  let last, sheet;
  return (key, make) => {
    if (last !== key) { sheet = make(); last = key; }
    return sheet;
  };
}
const globeSheet = reuse(), ovalSheet = reuse(), bedSheet = reuse();
const globe = (lat) => globeSheet(lat, () => canvas(lat));
const finish = (...layers) => layers.every((l) => l.sheet) ? layers : null;
function cloth(sheet, draw, ratio = 1, rot) {
  const layer = easel(sheet, draw, { dim: 0.86, ratio, rot });
  // 试算大小时，同一条框架两端不动。沿线取一次平均色就够，换配色时再重算。
  return { ...layer, colors(p) {
    const dye = layer.colors(p), ink = draw(p), frames = new Map();
    const average = (a, b) => {
      const sum = [0, 0, 0];
      for (let i = 0; i < 7; i++) {
        const v = slerp(a, b, i / 6), c = ink(cellAt(latOf(v), lonOf(v)));
        for (let k = 0; k < 3; k++) sum[k] += c[k];
      }
      return [...sum.map(x => round(x / 7 * 0.86)), 255];
    };
    return (tone, a, k, b) => {
      if (!b) return dye(tone, a, k);
      if (!frames.has(a)) frames.set(a, new Map());
      const row = frames.get(a);
      if (!row.has(b)) row.set(b, average(a, b));
      return row.get(b);
    };
  } };
}
const roll = (angle) => spin(at(0, F), angle);
function panel(s, a, b, x, z) {
  s.face([at(a, x), at(a, z), at(b, z), at(b, x)], { line: 'line', color: 0, euler: true });
}
function inks(p) {
  if (p.real) return byLight(p);
  const b = byLight(baseOf(p));
  return byLight(p).map((c, i) => {
    const v = light(b[i]), a = [0, 100, 213][i], z = [55, 155, 255][i];
    return chosen(p, c) ? c : v < a ? mix(c, [255, 255, 255], (a - v) / (255 - v)) : v > z ? shade(c, z / v) : c;
  });
}

// 阿达比尔地毯。花心对人，外圈的尖椭圆独立走。每瓣之间留一条缝，看底下的花枝钻过去。
const ardabil = {
  id: 'tiardabil', name: '金心花毯', lat: 75, bare: true, tight: 1.06,
  hues: hues([96, 55, 32], [17, 39, 73], [169, 43, 38], [249, 189, 70]),
  make(r, lat) {
    const n = r.pick([12, 14, 16]), step = 360 / n, rot = lift(at(r.num(-3, 3), F + r.num(-3, 3)));
    const s = new Sheet(), start = r.num(0, step), bob = r.pick(signs);
    for (const v of signs) for (let i = 0; i < n; i++) {
      const h = start + i * step;
      s.face([[58, 0], [47, -0.315], [38, -0.37], [29, -0.27], [21, 0], [29, 0.27], [38, 0.37], [47, 0.315]]
        .map(([a, t]) => at(v * a, h + step * t)), { color: 0, line: 'line', euler: true });
    }
    const dye = (p) => {
      const [navy, red, gold] = inks(p);
      return [navy, red, gold, p.real ? [242, 228, 182] : mix(gold, [255, 255, 255], 0.63), p.real ? [35, 131, 135] : mix(navy, gold, 0.38)];
    };
    const field = (p) => {
      const [blue, red, gold, ivory, leaf] = dye(p);
      return ({ lat: a, lon }) => {
        const d = 90 - abs(a), t = lon * RAD * n / 2, x = cos(t), z = cos(2 * t);
        const edge = d - 31 - 2.3 * z + cos(4 * t) * 0.7;
        if (edge > 1.9) {
          const v = abs(a), b = cos(2 * t + 0.25 * v), u = off(lon, step) * cos(a * RAD);
          if (v < 2) return gold;
          if (v < 6.5) return abs(u) + abs(v - 4.3) < 2.5 ? ivory : red;
          if (v < 8) return leaf;
          if (hypot(u, v - 14) < 3.5 + b) return v < 14 ? red : gold;
          return abs(sin(t * 2 + 0.17 * d) + sin(0.47 * d)) < 0.24 ? leaf : blue;
        }
        if (edge > -2.7) return edge > 0.4 ? ivory : edge > -1.2 ? red : blue;
        if (d < 5) return d < 2.5 ? ivory : red;
        if (d < 13 + x * 2) return d < 9 + x ? leaf : d < 11 + x ? ivory : blue;
        const bud = hypot(off(lon, step) * sin(d * RAD), d - 23);
        if (bud < 4.1) return bud < 1.6 ? ivory : x > 0 ? red : blue;
        if (abs(d - 18 - 2 * z) < 1 || abs(d - 26 + z * 2) < 0.9) return red;
        return gold;
      };
    };
    const petals = (p) => {
      const [blue, red, gold, ivory, leaf] = dye(p);
      return ({ lat: a, lon }) => {
        const u = off(lon - start, step) / step, x = u / 0.39, y = (abs(a) - 39.5) / 18.5, d = hypot(x, y);
        const warm = cos((lon - start) * n * RAD / 2) * bob > 0;
        if (d > 0.96) return ivory;
        if (d > 0.82) return gold;
        if (d < 0.18) return warm ? gold : blue;
        if (d < 0.41 + 0.17 * cos(6 * atan2(y, x))) return warm ? ivory : red;
        return warm ? red : leaf;
      };
    };
    return finish(cloth(globe(lat), field, 0.915, rot), easel(ovalSheet([lat, n, start].join(), () => plain(s, lat)), petals, { rot, rim: p => inks(p)[2] }));
  },
};

// 四分园。花床分两岸，河底独转，游鱼不会连同两岸的树一起走。
const garden = {
  id: 'tichahar', name: '水渠花园', lat: 45, bare: true, tight: 1.06,
  hues: hues([68, 34, 36], [23, 53, 55], [179, 55, 35], [255, 215, 143]),
  make(r, lat) {
    const n = r.pick([6, 7, 8]), step = 360 / n, top = min(58, lat), height = top - 10;
    const s = new Sheet(), rot = roll(r.pick(signs) * r.num(5, 21)), trees = r.int(0, 2);
    for (let i = 0; i < n; i++) for (const v of signs) {
      const x = F + step * i, w = (step - 9) / 2;
      for (const y of [10, 10 + height / 2]) for (const dx of [-w, 0]) panel(s, v * y, v * (y + height / 2), x + dx, x + dx + w);
    }
    const pigment = (p) => {
      const [pine, rust, cream] = inks(p);
      return [pine, rust, cream, p.real ? [20, 103, 112] : mix(pine, cream, 0.42), p.real ? [218, 152, 48] : mix(rust, cream, 0.55)];
    };
    const land = (p) => {
      const [pine, red, white, blue, gold] = pigment(p);
      return ({ lat: a, lon }) => {
        const x = off(lon - F, step), y = (abs(a) - 10) / height;
        const d = min((step - 9) / 2 - abs(x), y * height, (1 - y) * height);
        if (d < 3.6) return d < 1.8 ? gold : pine;
        const k = mod(round((lon - F) / step), n), tall = (k + trees + (a < 0)) % 2;
        const u = abs(x) * 39 / (step - 9), v = (y - 0.5) * 44;
        if (u < 1.24 && v < 10) return gold;
        if (tall && hypot(u / (8 - 0.19 * v), (v - 1) / 15) < 1) return abs(off(v - u * 0.64, 6)) < 0.85 ? blue : pine;
        for (let j = -1; j <= 1; j++) {
          const h = v - j * 10, b = 11.7 - j * 1.2, g = hypot(u - b, h);
          if (g < 3.7 + cos(5 * atan2(h, u - b))) return g < 1.55 ? red : j ? white : gold;
          if (!tall && abs(h + (b - u) * 0.62) < 1.4 && u < b) return pine;
        }
        if (!tall && hypot(u, v - 11) < 5) return u < 2 ? white : gold;
        return red;
      };
    };
    const fish = r.pick([9, 10, 12]), way = r.pick(signs), water = (p) => {
      const [ink, red, white, blue, gold] = pigment(p), foam = mix(blue, white, 0.56);
      return ({ lon, lat: y }) => {
        const x = off(lon - F, 360 / fish) * way, i = mod(round((lon - F) * fish / 360), fish) % 2 ? 1 : -1, u = y - i * 1.6;
        if (hypot(x - 5.1, u - 1) < 1.52) return ink;
        if (hypot((x - 1) / 8, u / 4.1) < 1 || (x < -5 && x > -11 && abs(u) < -x - 5)) return i < 0 ? white : gold;
        if (abs(x + 1) < 2.5 && abs(u) < 5.9) return red;
        return abs(off(y - 1.15 * sin(lon * RAD * 23), 9)) < 0.88 ? foam : blue;
      };
    };
    return finish(cloth(globe(lat), water, 0.91, rot), cloth(bedSheet([lat, n].join(), () => plain(s, lat)), land, 1, rot));
  },
};

// 斗篷的格呢拆成两幅，各留一个开口。末端几根经线没织进去，随着两层轮流扫过交叉口。
const plaid = {
  id: 'titartan', name: '高地格呢', lat: 30, bare: true, tight: 1.12,
  hues: hues([67, 24, 31], [16, 24, 39], [203, 26, 40], [247, 195, 66]),
  make(r, lat) {
    const half = r.pick([18, 21, 24]), slant = r.num(23, 43), left = r.pick(signs);
    return finish(...signs.map((v, i) => {
      const s = new Sheet(), start = F + v * r.num(14, 44), wide = r.pick([45, 51, 59]), cut = r.pick([60, 80, 100]);
      const rows = 2 * floor(half / 4.4), dy = 2 * half / rows, end = start + 360 - cut;
      // 只有穗子根上才要加节点，整幅布的中间只留一条腰线。
      for (const side of signs) for (let x = start; x < end - 1; x += 20) {
        const edge = (u, fringe) => {
          const count = fringe ? rows / 2 : 1;
          return range(count + 1, j => at(side * half * j / count, u));
        };
        s.face([...edge(x, x === start), ...edge(x + 20, x + 20 >= end - 0.01).reverse()], { color: 0, line: 'line', euler: true });
      }
      for (let j = 0; j < rows; j++) {
        const y = j * dy - half;
        for (const way of signs) {
          const x = way < 0 ? start : end, d = r.num(7, 15);
          s.line(s.node(at(y, x)), s.node(at(y, x + way * d)), { color: 'line', euler: true });
        }
      }
      const draw = (p) => {
        const [ink, red, gold] = inks(p), pine = p.real ? [0, 86, 62] : mix(ink, red, 0.33);
        const blue = p.real ? [24, 54, 126] : mix(ink, gold, 0.26), white = mix(gold, [255, 255, 255], 0.85);
        const stripe = (t) => {
          const d = abs(off(t, wide)) * 48 / wide;
          return d < 0.94 ? white : d < 2.7 ? ink : d < 4.6 ? pine : d < 6 ? gold : d < 7 ? ink : d < 8.7 ? blue : d < 10 || d > 23.3 ? ink : red;
        };
        return ({ lon, lat: a, row, col }) => {
          const x = mod(lon - start + 30, 360) - 30;
          if (x < 0 || x > 360 - cut) return mod(round((a + half) / dy), 3) ? red : gold;
          if (abs(a) > half - 1.7) return ink;
          if (x < 2 || x > 358 - cut) return gold;
          return mix(stripe(x + 6), stripe(a + (i ? 8 : -7)), (row + col) % 4 < 2 ? 0.31 : 0.69);
        };
      };
      return cloth(plain(s, lat), draw, i ? 0.83 : 1, roll(v * slant * left));
    }));
  },
};

// 吉斯本德。每圈拿四条长短不一的布接起来。接头别对齐，里头的布从缺口露一截，方孔留给恒星。
// 那床被子本来就是四块方花，前后左右各挂一块。三块拿布条拼，左边那块照原样剪成小方块。
const scraps = {
  id: 'tidenim', name: '碎布天井', lat: 75, bare: true, tight: 1.12,
  make(r, lat) {
    const facing = lift(at(r.num(-4, 4), F + r.num(-4, 4)));
    const orders = [[0, 2, 1, 3], [2, 1, 0, 4], [1, 4, 2, 0]], front = r.pick(orders);
    const dyes = (p) => {
      const [d, m, l] = inks(p), bits = [d, m, l, mix(d, l, 0.36), mix(m, l, 0.53), shade(d, 0.49)];
      return (i) => [...bits[i].map(round), 255];
    };
    // 三圈方框，对着的两面画在一层上。depth 最外一圈在几成远，左右两块的角从前后两块的角底下穿过去；56 度是挂正，各歪一点
    const pair = (facing, base, depth, order, blocks) => [[0.665, 0.51], [0.55, 0.37], [0.446, 0.29]].map(([outer, inner], k) => {
      const s = new Sheet(), rot = chain(facing, spin([0, 1, 0], base + r.num(-9, 9)));
      for (const v of signs) {
        const a = range(4, () => inner + r.num(-0.03, 0.03)), b = range(4, () => outer + r.num(-0.025, 0.02));
        for (let j = 0; j < 4; j++) {
          const next = (j + 1) % 4, prev = (j + 3) % 4, c = order[(j + k) % 4];
          const point = (x, y) => {
            const [u, w] = [[x, y], [-y, x], [-x, -y], [y, -x]][j];
            return [u, v * Math.sqrt(1 - u * u - w * w), w];
          };
          const part = (x, y, color) => s.face([point(x, a[j]), point(y, a[j]), point(y, b[j]), point(x, b[j])], { color, line: 5 });
          const l = -a[next], h = a[prev], small = v === blocks, m = small ? [6, 4, 4][k] : k === 2 ? 2 : 4;
          const cuts = range(m + 1, (i) => l + (h - l) * i / m + (i && i < m ? r.num(-0.04, 0.04) / (small ? 3 : 1) : 0));
          const patch = r.int(0, m - 1);
          for (let i = 0; i < m; i++) if (i !== patch || (j + k) % 3) part(cuts[i], cuts[i + 1], (small ? i % 2 : i === patch) ? (c + 2) % 5 : c);
          part(h, b[prev], r.odds(0.6) ? c : (c + 1) % 5);
        }
      }
      return { sheet: plain(s, lat), ratio: depth - k * 0.135, colors: dyes, rot };
    });
    const face = pair(facing, 56 + r.num(-15, 15), 1, front);
    return finish(...face, ...pair(lift(at(r.num(-4, 4), F + 90 + r.num(-4, 4))), 56 + r.num(-15, 15), 0.94, r.pick(orders.filter((o) => o !== front)), -1));
  },
};

// 柳枝。枝条弯向一边时，叶尖向另一边垂。每片叶子沿叶脉分两面，各用一块木版印。
const willow = {
  id: 'tiwillow', name: '垂柳', lat: 45, bare: true,
  hues: hues([91, 90, 62], [35, 78, 63], [136, 160, 106], [246, 235, 201]),
  make(r, lat) {
    const w = 360 / r.pick([6, 7]), pitch = r.num(13, 16), flow = r.pick(signs), phase = r.num(0, PI);
    const slope = r.num(0.22, 0.45), stem = (v) => 8 * sin(v / 19 + phase) + slope * v;
    const twigs = range(8, (j) => {
      const y = (j - 3) * pitch * 2, x = stem(y);
      return { x, y, lean: r.num(0.44, 0.58) * w };
    });
    const leaves = range(16, (i) => signs.map((s) => {
      const y = (i - 7) * pitch + (s > 0 ? 7 : 0), x = stem(y), dx = s * r.num(0.3, 0.51) * w - 7, dy = -r.num(24, 41);
      const L = hypot(dx, dy), curl = s * r.num(4, 9);
      return { x, y, c: dx / L, t: dy / L, L, curl, wide: r.num(3.8, 6.6), light: r.odds(0.5) };
    })).flat();
    const draw = (p) => {
      const [d, m, paper] = inks(p), vein = p.real ? [104, 76, 49] : mix(d, m, 0.22);
      const moss = mix(d, m, 0.43), lime = mix(m, paper, 0.32);
      return ({ lon, lat: y }) => {
        const x = (lon - F) * flow, a = abs(off(x - stem(y), w));
        let col = a < 1.37 ? vein : a < 2.2 ? m : paper;
        for (const b of twigs) {
          const t = (b.y - y) / 46;
          if (t < 0 || t > 1) continue;
          const z = off(x - b.x - b.lean * sin(t * 2.1) + t * 9, w);
          if (abs(z) < 0.96) col = vein;
          const f = mod(2.5 * t, 1), u = abs(z) - 7 * f;
          if (abs(u) < 3.3 * sin(PI * f)) col = abs(u) < 0.6 ? m : lime;
        }
        for (const b of leaves) {
          const v = y - b.y;
          if (v > 13 || v < -48) continue;
          const u = off(x - b.x - b.c * b.L / 2, w) + b.c * b.L / 2;
          const f = (u * b.c + v * b.t) / b.L;
          if (f < 0 || f > 1) continue;
          const h = sin(f * PI), z = v * b.c - u * b.t - h * b.curl, edge = b.wide * h ** 0.83 - abs(z);
          if (edge < -0.7) continue;
          const face = b.light ? z < 0 ? lime : m : z < 0 ? moss : d;
          const ink = edge < 0.96 ? d : abs(z) < 0.87 ? b.light ? d : m : face;
          col = mix(col, ink, cover(-edge));
        }
        return col;
      };
    };
    return finish(cloth(globe(lat), draw));
  },
};

// 一圈三幅，换到下一块砖时姿势也变一下。画稿横向朝右，纵向朝上。
const line = (tone, wide, ...p) => ({ tone, p, wide });

export default [ardabil, garden, plaid, scraps, willow];
