// 先把透光的地方留出来。宫灯要能关上，金丝要能从背面看见。
import { at, chain, lift, RAD, spin } from '../vec.js';
import { baseOf, byLight, chosen, light } from '../colors.js';
import { plain, range } from '../kit.js';
import { Sheet } from '../sheet.js';
import { glow, mix, noise, ramp, shade, sketch } from '../paint.js';
import { easel, globe } from './canvas.js';
import { FRONT } from './bands.js';

const { abs, min, max, hypot, floor, round, sin, cos, atan2, PI } = Math;
const mod = (x, w) => x - w * floor(x / w), off = (x, w = 360) => mod(x + w / 2, w) - w / 2;
const sides = [-1, 1], W = [255, 255, 255], hues = (line, ...tones) => [{ line, tones }];
const lean = (a, b = 0) => chain(spin(at(0, FRONT), b), spin(at(0, FRONT + 90), a));
const stack = (lat, ...all) => {
  for (const l of all) if (!(l.sheet = plain(l.sheet, lat))) return null;
  return all;
};
// 有些配色三色都亮，给剪影压出深浅。手挑的颜色原样留。
function inks(p) {
  const t = byLight(baseOf(p));
  return byLight(p).map((c, i) => {
    if (p.real || chosen(p, c)) return c;
    const l = light(t[i]), k = [55, 158, 255][i];
    return l > k ? shade(c, k / l) : mix(c, W, ([0, 105, 208][i] - l) / (255 - l || 1));
  });
}
const drawing = list => sketch(list.map(([tone, wide, ...q]) => ({ tone, wide, p: range(q.length / 2, i => [q[i * 2], q[i * 2 + 1]]) })));
const dot = (tone, x, y, d) => [tone, d, x, y, x + .01, y];
// 只在整圈的横边用纬线。其余直连，金属切面利落，游戏算壳也快。
const face = (s, pts, color = 0, flat = false) => s.face(pts.map(([x, y]) => at(y, x)), { line: 'line', color, euler: flat && [true, false, true, false] });
const wire = (s, pts, color = 'line') => {
  const v = pts.map(([x, y]) => s.node(at(y, x)));
  v.slice(1).forEach((b, i) => s.line(v[i], b, { color }));
};
function ring(s, n, a, b, color = 0, x = FRONT) {
  const w = 360 / n;
  for (let i = 0; i < n; i++, x += w) {
    const c = typeof color === 'function' ? color(i) : color;
    if (c != null) face(s, [[x, a], [x + w, a], [x + w, b], [x, b]], c, true);
  }
  return s;
}
const wash = (s, draw, ratio, rot, dim = .78) => easel(s, draw, { ratio, rot, along: true, dim });
const enamel = (s, colors, ratio, rot) => ({ sheet: s, ratio, rot, colors: p => {
  const t = colors(p);
  return i => [...(i === 'line' ? (t.frame ?? p.line) : t[i]).map(round), 255];
} });

// 灯身的弧板分走两条轨道，开口时直接露出恒星。
const lamp = {
  id: 'cxwick', name: '长信灯屏', lat: 60, bare: true, tight: 1.09,
  hues: hues([96, 58, 22], [53, 36, 23], [192, 120, 44], [255, 223, 130]),
  make(r, lat) {
    const rot = lean(r.num(-4, 0), r.num(-8, 8)), start = r.num(30, 55), width = r.pick([5, 6, 7]), patina = noise(r);
    const metal = p => {
      const [d, m, l] = inks(p);
      return [d, m, l, mix(d, m, .58), mix(m, l, .44), p.real ? [73, 96, 65] : mix(d, l, .3)];
    };
    const shutters = sides.map((v, j) => {
      const s = new Sheet(), a = FRONT + start * v, P = (u, y) => [a + u * v, y];
      for (let i = 0; i < width; i++) for (const h of [-25, 0]) face(s, [P(i * 20, h), P((i + 1) * 20, h), P((i + 1) * 20, h + 25), P(i * 20, h + 25)]);
      const draw = p => {
        const [d, m, l, , , green] = metal(p);
        return q => {
          const u = off((q.lon - a) * v - 10 * width), x = 10 * width - abs(u), y = 25 - abs(q.lat);
          const rust = patina(q.x * 7, q.y * 5, q.z * 7, 3);
          if (min(x, y) < 2.5) return l;
          if (min(x, y) < 5) return d;
          const b = ramp([m, l, m, d, m], .5 + .49 * sin(u * RAD * 1.8));
          return mix(b, green, (rust - .28) * 1.7);
        };
      };
      return wash(s, draw, 1 - j * .09, rot, .94);
    });
    const lip = new Sheet();
    for (const v of sides) {
      ring(lip, 24, v * 20, v * 25, 3);
      ring(lip, 24, v * 25, v * 30, 2);
    }
    const hood = ring(new Sheet(), 18, 36, 52, i => i % 6 === 2 ? 3 : 4);
    ring(hood, 18, 52, 58, 1);
    ring(hood, 18, -42, -33, 1);
    ring(hood, 18, -48, -42, 2);
    const socket = ring(new Sheet(), 16, 48, 59, 3);
    ring(socket, 16, -60, -50, 3);
    ring(socket, 16, -50, -42, 4);
    // 两舌火往同一边偏，空隙留给星光。让焰心比铜罩亮一档。
    const wick = new Sheet(), bend = r.pick([-1, 1]);
    for (const x of [FRONT, FRONT + 180]) {
      const f = (...q) => face(wick, q.map(([u, y]) => [x + .84 * u * bend, y]));
      f([-13, -23], [13, -23], [23, -4], [0, -2], [-22, -4]);
      f([-22, -4], [0, -2], [23, -4], [15, 13], [5, 8], [-6, 20], [-17, 10]);
      f([-6, 20], [5, 8], [4, 24], [-14, 42]);
    }
    ring(wick, 16, -53, -40);
    ring(wick, 16, -40, -30);
    const flame = p => {
      const [d, m, l] = inks(p), red = p.real ? [248, 68, 9] : m;
      return q => {
        const x = off(q.lon - FRONT, 180) * bend, y = q.lat;
        if (y < -26) return y < -40 ? m : l;
        const t = hypot((x + 4 * sin(y / 11)) / 17, (y + 13) / 41);
        return t < .48 ? glow(mix(l, W, .6)) : ramp([l, red, mix(red, d, .3)], (t - .48) * 1.28);
      };
    };
    return stack(lat, wash(wick, flame, .61, rot), ...shutters, enamel(lip, metal, 1.08, rot), enamel(hood, metal, .85, rot), enamel(socket, metal, .74, rot));
  },
};

// 缝里不铺壳，四片玉之间只过金丝。里头的金衬比外衣快一步。
const jade = {
  id: 'cxjade', name: '金缕玉衣', lat: 60, bare: true, tight: 1.12,
  hues: hues([246, 181, 67], [23, 57, 51], [88, 148, 121], [226, 231, 192]),
  make(r, lat) {
    const n = r.pick([12, 14, 16]), w = 360 / n, h = 21, g = 2.5, s = new Sheet(), vein = noise(r), rot = lean(r.num(-3, 3), r.num(-30, 30));
    const tiles = range(5, () => range(n, () => r.num(.1, 1.04)));
    for (let j = -2; j <= 2; j++) for (let i = 0; i < n; i++) {
      const x = FRONT + i * w, y = j * h, a = x - w / 2, b = x + w / 2, k = g / cos((abs(y) + h / 2) * RAD);
      const u = y - h / 2 + g, v = y + h / 2 - g;
      face(s, [[a + k, u], [b - k, u], [b - k, v], [a + k, v]]);
      for (const l of [u, v]) wire(s, [[b - k, l], [b + k, l]]);
      if (j < 2) {
        const t = g / cos((abs(y + h) + h / 2) * RAD);
        for (const e of sides) wire(s, [[x + e * (w / 2 - k), v], [x + e * (w / 2 - t), v + 2 * g]]);
      }
    }
    const draw = p => {
      const [a, b, c] = inks(p), gold = p.real ? [255, 195, 71] : mix(c, b, .2);
      return q => {
        const j = max(-2, min(2, round(q.lat / h))), i = mod(round((q.lon - FRONT) / w), n);
        const x = (w / 2 - abs(off(q.lon - FRONT, w))) * cos((abs(j * h) + h / 2) * RAD) - g, y = h / 2 - abs(q.lat - j * h) - g;
        if (abs(x - y) < 1.45 && x + y < 6.9) return gold;
        if (hypot(x - 3.3, y - 3.3) < 2.15) return shade(a, .33);
        const z = tiles[j + 2][i] + .23 * vein(q.x * 5, q.y * 12, q.z * 6, 3);
        const stone = ramp([a, b, c], z);
        return min(x, y) < 1 ? mix(stone, c, .62) : stone;
      };
    };
    const cloth = p => {
      const [a, b, c] = inks(p);
      return [mix(shade(a, .35), b, .12), p.real ? [231, 163, 55] : mix(b, c, .62)];
    };
    const outer = wash(s, draw, 1, rot), inner = new Sheet();
    outer.colors = p => {
      const c = p.real ? [236, 178, 74] : inks(p)[2];
      return i => [...(i === 'line' ? c : inks(p)[1]), 255];
    };
    for (let y = -60; y < 60; y += 30) ring(inner, 18, y, y + 30, i => (i + y / 30) % 7 === 0 ? 1 : 0);
    return stack(lat, outer, enamel(inner, cloth, .8, rot));
  },
};

// 两段老枝首尾相接。鹊尾穿过横枝，脚爪才压在枝上。
const plum = {
  id: 'cxmagpie', name: '喜上梅梢', lat: 45,
  hues: hues([171, 148, 108], [35, 32, 30], [121, 90, 62], [232, 213, 176]),
  make(r, lat) {
    const sheet = globe(lat), grain = noise(r), sign = r.pick(sides), offset = r.num(-6, 7);
    const magpie = drawing([
      [0, 0, -11, 3, -20, -11, -34, -39, -24, -34, -6, -9],
      [3, 2.8, -27, -34, -18, -15, -10, -5],
      [0, 0, -19, -12, -14, 4, -6, 14, 5, 20, 13, 18, 16, 8, 10, -5, -1, -10],
      [2, 0, -13, -6, -3, 7, 13, 7, 12, -1, 6, -7, -2, -9],
      [0, 0, -21, -13, -14, 5, -4, 13, 3, 10, -1, 2, -12, -10],
      [3, 0, -19, -11, -9, 4, -3, 3, -9, -4],
      [2, 0, -13, 5, -5, 12, 1, 11, -1, 8, -7, 8],
      dot(0, 9, 20, 17), [0, 2.6, 14, 22, 25, 21], [0, 0, 13, 23, 24, 21, 14, 18],
      dot(1, 11, 22, 4.8), dot(2, 10.6, 22.5, 2.4),
      [0, 2, 2, -7, 4, -13, 9, -16], [0, 2, -4, -7, -2, -13, 2, -16],
    ]);
    const sprigs = range(2, j => {
      const lines = [], blooms = [], twig = (w, ...a) => {
        lines.push([0, w, ...a]);
        if (w > 3) lines.push([1, w * .42, ...a.map((v, i) => v + (i % 2 ? .7 : 0))]);
      };
      twig(6, -96, -26, -65, -28, -40, -23, -25, -13, 3, -15, 25, -14, 51, -20, 78, -23, 96, -27);
      twig(4.5, -72, -28, -51, -12, -42, 3, -45, 18, -36, 37, -18, 55);
      twig(2.8, -44, 11, -61, 21, -81, 18, -95, 28);
      twig(2.5, -41, 28, -25, 26, -8, 36, 13, 44);
      twig(2.3, -46, -13, -37, -6, -34, 8, -22, 16);
      twig(3, 24, -14, 37, -6, 44, 10, 62, 19, 76, 24, 92, 29);
      twig(2, 42, 4, 36, 22, 42, 33, 58, 41);
      twig(2, 40, -17, 55, -8, 75, -5, 82, 3);
      twig(2.2, 58, -21, 54, -35, 32, -47);
      for (const [x, y] of [[-55,-16],[-44,2],[-38,35],[-26,46],[-59,18],[-18,29],[-26,25],[1,40],[-31,10],[40,0],[36,23],[54,15],[52,39],[73,-4],[54,-31],[31,-47]]) {
        const k = r.num(4.3, 7.6);
        blooms.push([x, y, k, r.num(0, 6)]);
        if (r.odds(.72)) {
          const xx = x + r.pick(sides) * (k + 2), yy = y + r.num(4, 9);
          twig(1.6, x, y, xx, yy);
          blooms.push([xx, yy, r.num(1.7, 3.3), 0]);
        }
      }
      return { tree: drawing(lines), blooms, size: j ? r.num(.71,.87) : r.num(.92,1.06), pair: j || r.odds(.34) };
    });
    const draw = p => {
      const [ink, bark, silk] = inks(p), white = mix(silk, W, .9), blue = p.real ? [59, 98, 114] : mix(ink, silk, .37);
      const pollen = p.real ? [176, 92, 35] : bark, tones = [ink, bark, white, blue];
      return q => {
        const u = sign * (q.lon - FRONT - offset), y = q.lat - 9, x = off(u, 180), { tree, blooms, size, pair } = sprigs[mod(round(u / 180), 2)];
        let c = tree(x, y, silk, tones);
        for (const [a, b, k, t] of blooms) {
          const d = hypot(x - a, y - b);
          if (d > k + 1) continue;
          const edge = k * (.88 + .12 * cos(5 * atan2(y - b, x - a) + t)) - d;
          if (edge > -1) c = edge < 0 ? bark : d < k * .32 ? pollen : white;
        }
        const k = pair ? size * .84 : size;
        c = magpie((x + (pair ? 15 : 3)) / k, (y + 15) / k - 15, c, tones);
        if (pair) c = magpie((24 - x) / .61, (y + 14) / .61 - 15, c, tones);
        return shade(c, .99 + .06 * grain(q.x * 13, q.lat, q.z * 13) + .018 * (q.row % 2));
      };
    };
    return sheet && [easel(sheet, draw, { dim: .94, along: true })];
  },
};

// 把转轴当扇钉。扇骨越往里越密，隔一根才通到钉上，空隙里能见到第二把扇。
const fans = {
  id: 'cxfan', name: '金笺折扇', lat: 75, bare: true, tight: 1.12,
  hues: hues([45, 29, 20], [33, 30, 26], [177, 123, 49], [246, 214, 142]),
  make(r, lat) {
    const rot = lift(at(r.num(-3, 3), FRONT)), grain = noise(r);
    const paper = p => {
      const [k, g, l] = inks(p);
      return [k, g, l, mix(k, g, .3), mix(g, l, .5)];
    };
    const leaves = (x, y, a, b, w) => [0, 0, x, y, x + a * .44 - b * w, y + b * .44 + a * w, x + a, y + b, x + a * .4 + b * w, y + b * .4 - a * w];
    const bamboo = drawing([
      [0, 2.5, -49, 14, -35, 2, -25, -14, -17, -24], [0, 1.7, -35, 2, -14, 6, 7, 15, 25, 14],
      [0, 1.5, -25, -14, -8, -5, 7, -4], [0, 1.6, 52, -18, 36, 3, 33, 19],
      ...[[-34, 2], [-13, 6], [5, 14], [33, 2], [17, 13], [-8, -5]].flatMap(([x, y], i) => [
        leaves(x, y, 12, i % 2 ? -12 : 8, .11), leaves(x, y, 5, -16, .109), leaves(x, y, -5, -12, .135),
      ]),
    ]);
    const rocks = drawing([
      [0, 0, -48, -21, -37, -4, -23, 4, -24, 14, -12, 17, -2, 4, 6, -9, 23, -22],
      [1, 2.5, -41, -17, -24, -6, -15, 7, -19, 12, -12, 17], [1, 1.8, -20, -19, -8, -4, -8, 10],
      ...[[-52, 24], [-43, 31], [-15, 28], [8, 19], [19, 37], [34, 28], [26, 13]].map(([a, b]) => leaves(26, -21, a, b, .068)),
      [0, 1.8, 26, -17, 18, 3, 13, 11],
      ...range(6, i => leaves(13, 11, 8 * cos(i * PI / 3), 8 * sin(i * PI / 3), .28)),
      dot(1, 13, 11, 5),
    ]);
    const leavesOnRibs = [0, 1].map(i => {
      const s = new Sheet(), w = i ? 11 : 10, n = r.pick(i ? [10, 12] : [12, 14]);
      const middle = FRONT + (i ? 0 : 180) + (i ? r.num(-48, 40) : r.num(-22, 22)), x = j => middle + (j - n / 2) * w;
      for (const v of sides) {
        for (let j = 0; j < n; j++) {
          for (const y of [23, 42]) face(s, [[x(j), v * y], [x(j + 1), v * y], [x(j + 1), v * (y + 19)], [x(j), v * (y + 19)]]);
          if (!(j % 2)) {
            wire(s, [[x(j), 61 * v], [x(j), 75 * v]]);
            wire(s, [[x(j), 75 * v], [x(j + 2), 75 * v]]);
          }
        }
        wire(s, [[x(n), 61 * v], [x(n), 75 * v]]);
      }
      const draw = p => {
        const [k, g, l, oak] = paper(p), tones = i ? [l, k] : [k, g];
        return q => {
          const u = off(q.lon - middle), v = (42 - abs(q.lat)) * 22 / 19;
          const edge = min((n * w / 2 - abs(u)) * .85, 22 - abs(v));
          if (edge < 2.2) return oak;
          const shine = mod(u / w, 2), t = abs(1 - shine) * .42 + .1 * grain(q.x * 23, q.y * 23, q.z * 23);
          const ground = i ? mix(k, g, .09 + t * .42) : mix(g, l, .38 + t);
          return (i ? rocks : bamboo)(u * .9, v, ground, tones);
        };
      };
      const layer = wash(s, draw, i ? .87 : 1, rot), paint = layer.colors;
      layer.colors = p => {
        const f = paint(p), t = paper(p);
        return (c, v, ...q) => abs(v[1]) > .87 ? [...t[i ? 1 : 0], 255] : f(c, v, ...q);
      };
      return layer;
    });
    const pin = ring(new Sheet(), 14, 70, 75, i => i % 2 ? 3 : 4);
    ring(pin, 14, -70, -75, i => i % 2 ? 3 : 4);
    // 左右两边也各钉一对，扇钉朝着侧面：一把写酒后题的字，一把画水仙。转到哪一面都有扇子正对着人
    const pair = new Sheet(), cols = 12, mids = [FRONT + 270, FRONT + 90], half = 66, words = range(cols * 4, () => r.odds(.94) && r.pick(['### .#. ###', '### #.# ###', '.#. ### #.#', '### .#. .#.', '#.# ### #.#', '.#. ### .#.', '##. .## ##.', '### ##. #.#']));
    for (const v of sides) {
      for (const mid of mids) {
        const x = j => mid + (j - cols / 2) * 11;
        for (let j = 0; j < cols; j++) {
          for (const y of [23, 42]) face(pair, [[x(j), v * y], [x(j + 1), v * y], [x(j + 1), v * (y + 19)], [x(j), v * (y + 19)]]);
          if (!(j % 2)) wire(pair, [[x(j), 61 * v], [x(j), 75 * v]]);
        }
        wire(pair, [[x(cols), 61 * v], [x(cols), 75 * v]]);
      }
      const rim = mids.flatMap(mid => range(cols / 2 + 1, i => at(75 * v, mid + (i * 2 - cols / 2) * 11)));
      pair.face(rim, { color: 0, line: 'line', euler: true });
    }
    const narcissus = drawing([-33, 0, 33].flatMap((x, k) => [
      ...[[-16, 6], [-10, 15], [3, 19], [11, 14], [17, 4]].map(([a, b], i) => [0, 1.9, x, -21, x + a * .3, b * .4 - 8, x + a, b]),
      ...(k % 2 ? [[-1, 5]] : [[-7, 2], [8, 10]]).flatMap(([a, b]) => [...range(6, i => [2, ...leaves(x + a, b, 10 * cos(i * PI / 3 + k), 10 * sin(i * PI / 3 + k), .2).slice(1)]), dot(3, x + a, b, 5.4)]),
    ]));
    const facing = p => {
      const [k, g, l, oak] = paper(p), tones = [g, l, mix(l, W, .5), g];
      return q => {
        const d = 90 - abs(q.lat); if (d < 17) return d < 7 ? l : d < 9 ? k : d < 14 ? g : oak;
        const i = abs(off(q.lon - mids[0])) < 90 ? 0 : 1, u = off(q.lon - mids[i]) * (q.lat > 0 ? -1 : 1), v = (42 - abs(q.lat)) * 22 / 19, edge = min((half - abs(u)) * .85, 22 - abs(v));
        if (edge < 2.2) return oak;
        const shine = abs(1 - mod(u / 11, 2)) * .42 + .1 * grain(q.x * 23, q.y * 23, q.z * 23);
        if (i) return narcissus(u * .72, v, mix(k, g, .09 + shine * .42), tones);
        const j = floor((u + half) / 11), a = floor((mod(u + half, 11) - 2.1) / 2.3), t = (18 - v) / 9.4, n = floor(t), b = floor((t - n) * 4.4);
        return n >= 0 && n < 4 && a >= 0 && a < 3 && b < 3 && words[j * 4 + n]?.[b * 4 + a] === '#' ? k : mix(g, l, .38 + shine);
      };
    };
    return stack(lat, leavesOnRibs[0], { ...leavesOnRibs[1], ratio: .92 }, wash(pair, facing, .84, lift(at(r.num(-3, 3), FRONT + 90))), enamel(pin, paper, .76, rot));
  },
};

// 如意头的两瓣同刀刻出。离刀口多远就露出哪层漆，刀脊留一道反光。
const cut = [[0,-16],[4,-12],[12,-8],[16,-3],[16.5,3],[14,7],[9,8],[6,5],[6,2],[9,.5],[11,2.5]];
function groove(x, y) {
  x = abs(x);
  let d = 1000;
  for (let i = 1; i < cut.length; i++) {
    const [a, b] = cut[i-1], u = cut[i][0] - a, v = cut[i][1] - b;
    const k = min(1, max(0, ((x - a) * u + (y - b) * v) / (u * u + v * v)));
    d = min(d, (x - a - k * u) ** 2 + (y - b - k * v) ** 2);
  }
  return min(Math.sqrt(d), abs(hypot(x, y - 7) - 5.5) + max(0, 6 - y));
}
const lacquer = {
  id: 'cxtixi', name: '剔犀云盒', lat: 75, bare: true, tight: 1.08,
  hues: hues([87, 23, 16], [35, 12, 16], [188, 45, 24], [253, 155, 70]),
  make(r, lat) {
    const rot = lift(at(r.num(-3, 3), FRONT + r.num(-3, 3))), lip = new Sheet(), lid = new Sheet();
    const shift = r.num(0, 60), sign = r.pick(sides), mid = FRONT + r.num(-32, 32);
    for (const v of sides) {
      for (const [a,b] of [[7,26],[26,51],[51,62]]) ring(lip, 14, a * v, b * v);
      ring(lid, 12, 42 * v, 60 * v);
      ring(lid, 12, 60 * v, 75 * v);
      lid.face(range(12, i => at(75 * v, FRONT + i * 30)), { color: 0, line: 'line', euler: true });
    }
    const carving = inner => p => {
      const [k, red, orange] = inks(p), shadow = mix(k, red, .39), shine = mix(red, orange, .66);
      const profile = [k, k, k, orange, red, shine, red, red, shadow];
      return q => {
        const y = abs(q.lat), a = q.lon - (inner ? mid : shift), u = off(a, inner ? 360 : 60) * RAD;
        if (!inner && (y < 13 || y > 58)) return abs(y - 10) < 1 || abs(y - 60) < 1 ? orange : k;
        if (inner && y < 60) return abs(y - 55) < 1.35 ? shine : k;
        const d = 90 - y;
        const x = inner ? d * sin(u) / 1.26 : u * 37, h = inner ? (d * cos(u) + 1) / 1.33 : (y - 36) * .75 * sign;
        const t = groove(x, h);
        return ramp(profile, t / 6.2);
      };
    };
    const wall = ring(new Sheet(), 24, -12, 12, i => i % 6 === 0 ? 1 : 0);
    return stack(lat, wash(lip, carving(false), 1, rot), wash(lid, carving(true), .89, rot), enamel(wall, inks, .79, rot));
  },
};

// 从簪头正中往外量。五朵灵芝托五颗红碧玺，叶片隔一层，从灵芝的缺口间穿过。
const pin = {
  id: 'cxplume', name: '点翠簪花', lat: 75, bare: true, tight: 1.11,
  hues: hues([218, 161, 62], [9, 51, 97], [10, 151, 192], [96, 244, 233]),
  make(r, lat) {
    const rot = lift(at(r.num(-3, 3), FRONT + r.num(-3, 3))), start = FRONT + 180 + r.num(-22, 22);
    const petals = new Sheet(), leaves = new Sheet(), pearl = new Sheet(), skew = r.num(-15, 15);
    const scale = r.num(.88, .97);
    const colors = p => {
      const [blue, aqua, pale] = inks(p);
      const gem = p.real ? [[134, 9, 52], [225, 37, 81], [255, 123, 130], [255, 219, 139]] :
        [shade(blue, .62), mix(blue, pale, .48), pale, mix(pale, W, .5)];
      const t = [blue, aqua, pale, ...gem, mix(blue, aqua, .52), mix(pale, aqua, .4)];
      t.frame = p.real ? [150, 88, 23] : p.line;
      return t;
    };
    for (const side of sides) {
      pearl.face(range(12, i => at(75 * side, i * 30)), { color: 0, line: 'line', euler: true });
      for (let j = 0; j < 5; j++) for (const v of sides) {
        const a = start + j * 72, P = (x, y, shift = 0) => at(side * (90 - (15 + (hypot(x, y) - 15) * (shift ? 1 : scale))), a + shift + v * atan2(x, y) / RAD);
        const f = (c, ...pts) => petals.face(pts, { line: 'line', color: c });
        const A = P(5,15), B = P(8,26), C = P(11,36), D = P(20,40), E = P(24,49);
        const F = P(20,57), G = P(12,59), H = P(7,67), I = P(0,69);
        const J = P(0,39), K = P(10,44), L = P(11,53), M = P(6,59), N = P(0,60);
        const T = P(0,50), U = P(0,16), V = P(0,31);
        f(v > 0 ? 2 : 1, U,A,B,V);
        f(7, V,B,C,J);
        f(8, J,C,D,K);
        f(1, D,E,K);
        f(7, E,L,K);
        f(2, E,F,L);
        f(8, F,G,M,L);
        f(1, G,H,M);
        f(2, H,I,N,M);
        f(v < 0 ? 3 : 4, J,K,T);
        f(v < 0 ? 4 : 3, K,L,T);
        f(v < 0 ? 5 : 4, L,M,T);
        f(v < 0 ? 6 : 5, M,N,T);
        const g = (color, ...pts) => leaves.face(pts.map(([x, y]) => P(x, y, 36 + skew)), { color, line: 'line' });
        g(0, [0,16],[7,25],[0,40]);
        g(v > 0 ? 1 : 8, [0,40],[7,25],[12,42],[6,51]);
        g(v > 0 ? 8 : 7, [0,40],[6,51],[0,62]);
        g(6, [0,62],[6,69],[0,79]);
        const curls = [[12,42], [18,50], [18,61], [12,66], [6,69]];
        const path = curls.map(([x, y]) => leaves.node(P(x, y, 36 + skew)));
        path.slice(1).forEach((b, i) => leaves.line(path[i], b, { color: 6 }));
      }
    }
    // 腰上再簪一圈：六朵点翠梅花，朵朵嵌碧玺，中间夹一对翠叶。从侧面看，两大朵之间就是它们
    const belt = new Sheet(), turned = FRONT + 90 + r.num(-8, 8);
    for (let j = 0; j < 6; j++) for (const v of sides) {
      const Q = ([u, y]) => at(y, turned + j * 60 + u / cos(y * RAD)), f = (c, ...q) => belt.face(q.map(Q), { line: 'line', color: c });
      const R = (d, a) => [d * sin(a * RAD), d * cos(a * RAD) * (j % 2 ? 1 : -1)];
      if (v > 0) for (let i = 0; i < 5; i++) {
        const a = i * 72, core = R(6.4, a), next = R(6.4, a + 72), mid = R(14, a), tip = R(22.5, a);
        f(3 + i % 3, [0, 0], core, next);
        f(0, core, R(12, a + 36), next);
        f(2, core, R(12, a - 36), mid);
        f(8, core, mid, R(12, a + 36));
        f(1, R(12, a - 36), R(20, a - 21), tip, mid);
        f(7, mid, tip, R(20, a + 21), R(12, a + 36));
      }
      f(1, [30, 3.2 * v], [36, 12 * v], [30, 25 * v]);
      f(2, [30, 3.2 * v], [30, 25 * v], [24, 12 * v]);
    }
    const sheen = p => {
      const [d, m, l] = inks(p), cream = p.real ? [255, 233, 186] : l;
      return q => {
        const a = (q.lon - FRONT + 45) * RAD, d0 = 90 - abs(q.lat), r = hypot(d0 * sin(a) - 4, d0 * cos(a) + 6);
        return d0 > 13 ? mix(cream, d, .5) : r < 4 ? glow(W) : ramp([W, cream, mix(cream, m, .42)], r / 22);
      };
    };
    return stack(lat, enamel(petals, colors, 1, rot), enamel(belt, colors, .92, rot), enamel(leaves, colors, .84, rot), wash(pearl, sheen, .75, rot));
  },
};

// 蝉翼最薄的几格直接空着。里层玉叶的侧脉经过翅下，替它添几根翼脉。
const cicada = {
  id: 'cxcicada', name: '金蝉玉叶', lat: 60, bare: true, tight: 1.14,
  hues: hues([119, 66, 13], [81, 46, 14], [225, 148, 27], [255, 237, 159]),
  make(r, lat) {
    const s = new Sheet(), leaf = new Sheet(), leanBy = r.pick(sides) * r.num(20, 42), rot = lean(0, leanBy);
    const n = 3, glass = r.odds(.55), wing = r.num(.83, 1.01), vein = noise(r);
    const colors = p => {
      const [a, b, c] = inks(p);
      return [a, b, c, mix(a, b, .65), mix(b, c, .47), shade(a, .44)];
    };
    for (let i = 0; i < n; i++) {
      const x = FRONT + i * 360 / n;
      for (const v of sides) {
        const P = ([u, y]) => [x + v * u * wing, y];
        const f = (c, ...q) => face(s, q.map(P), c), line = (...q) => wire(s, q.map(P), 0);
        const a = [0,34], b = [10,32], c = [9,24], d = [0,23], e = [14,17], g = [8,8], h = [0,5];
        f(2, a,b,c,d);
        f(5, b,[16,33],[18,27],[14,23],c);
        const collar = [0,16], breast = [6,16];
        f(1, d,c,breast,collar);
        f(3, c,[14,23],e,breast);
        f(2, e,g,breast);
        f(3, collar,breast,g,h);
        f(2, h,g,[8,-2],[0,-4]);
        f(3, [0,-4],[8,-2],[8,-10],[0,-12]);
        f(1, [0,-12],[8,-10],[6,-17],[0,-21]);
        f(3, [0,-21],[6,-17],[0,-30]);
        const A = [24,10], B = [29,-5], C = [32,-22], D = [29,-35], E = [17,-44], F = [11,-32];
        const G = [17,-16], H = [18,-2], I = [23,-24];
        f(4, e,A,H,g);
        const J = [25,-9];
        f(2, A,B,J,H);
        f(1, B,C,I,J);
        line(J,I,H);
        f(1, g,H,G,[8,-10],[8,-2]);
        if (glass) line([8,-10],G,F,[6,-17]);
        else f(4, [8,-10],G,F,[6,-17]);
        line(H,G,I,H);
        f(1, C,D,I);
        f(4, D,E,I);
        f(2, I,E,F);
        line(F,G,I);
        line([14,23],[25,25],[30,36],[37,39]);
        line(A,[36,11],[44,1]);
        line(B,[39,-11],[43,-24]);
      }
    }
    // 前头三片叶子托着蝉，后头三片错开半格、掉过头来，正好补在缝里
    const under = new Sheet(), shift = r.num(-12, 12), spine = [[-56,0],[-43,27],[-19,42],[5,47],[28,40],[48,24],[60,0]];
    for (let i = 0; i < 6; i++) {
      const x = FRONT + shift + 60 * i, back = i % 2, flip = back ? -1 : 1;
      for (const v of sides) for (let j = 1; j < spine.length; j++) {
        const [a, u] = spine[j-1], [b, w] = spine[j];
        for (let k = 0; k < 2; k++) {
          const P = (y, width, n) => [x + v * width * n / 2, y * flip];
          face(back ? under : leaf, [P(a,u,k), P(a,u,k+1), P(b,w,k+1), P(b,w,k)]);
        }
      }
    }
    const draw = back => p => {
      const [dark, mid, light] = inks(p);
      const [moss, white, pale] = p.real ? [[71, 127, 101], [246, 249, 222], [167, 213, 182]] : [dark, light, mid], green = back ? mix(pale, moss, .38) : pale;
      return q => {
        const x = abs(off(q.lon - FRONT - shift - (back ? 60 : 0), 120)), y = back ? -q.lat : q.lat, t = vein(q.x * 6, q.y * 4, q.z * 5, 3);
        const rib = abs(off(y - .68 * x + .007 * x * x, 18));
        if (x < 1.6 || rib < 1.1) return moss;
        return mix(green, white, (back ? .3 : .52) + .39 * t + .24 * cos((rib - 4) * .53));
      };
    };
    const stone = easel(leaf, draw(false), { ratio: .92, rot, dim: .84 }), shadow = easel(under, draw(true), { ratio: .84, rot, dim: .84 });
    return stack(lat, enamel(s, colors, 1, rot), stone, shadow);
  },
};

export default [lamp, jade, plum, fans, lacquer, pin, cicada];
