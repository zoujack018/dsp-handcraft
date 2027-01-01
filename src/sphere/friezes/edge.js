// 轮廓和画用同一格。这里的点先写横再写竖，横是 0～1，竖是 -1～1。
import { tile } from '../frieze.js';
import { byLight } from '../colors.js';
import { glow, mix, shade } from '../paint.js';
import { range } from '../kit.js';

const abs = Math.abs, mod = (x, d = 1) => x - Math.floor(x / d) * d;
const cut = (draw) => tile((q) => {
  const { s, P } = q, point = ([x, y]) => P([y, x]);
  // 同高的点沿纬线连，隔得再远也不会把屋檐顶弯。
  const face = (...p) => s.face(p.map(point), { line: 'line', color: 0, euler: p.map((a, k) => a[1] === p[(k + 1) % p.length][1]) });
  const wire = (...p) => p.slice(1).forEach((b, i) => s.line(s.node(point(p[i])), s.node(point(b)), { color: 'line', euler: p[i][1] === b[1] }));
  draw({ ...q, face, wire });
}, null);

// 桥面、车厢、翅尖和烛芯，搭框架和涂颜色都要用到同一组尺寸。
const bridge = (h) => {
  const low = h < 11 ? -1 : -0.58;
  return { post: Math.max(3.4, h * 0.21), low, deck: low + Math.max(4.3 / h, 0.27) };
};
const cabin = (h, n, i) => {
  const wide = 360 / n, w = Math.min(0.37, Math.max(9, h * 0.85) / wide), a = Math.min(1.23, 31 / h);
  return { w, a, b: w * 0.58, y: a - 0.84 - 0.16 * Math.cos(4 * Math.PI * i / n) };
};

const flap = (i, n, h) => {
  const a = Math.cos(2 * Math.PI * (i - Math.round(n / 6)) / n), b = Math.max(2.45 / h, 0.155);
  return { b, d: Math.sign(a) || 1, lift: abs(a) < 0.1 ? b : Math.max(0.59, b + 3.95 / h, abs(a)) };
};

const candle = (n, h) => ({ w: (h < 15 ? 3 : Math.max(4.45, h * 0.19)) * n / 360, top: h < 10 ? -0.12 : -0.045, wick: h < 15 ? 0.5 : 0.46 });

export default {
  // 旗口撑直，尾尖分叉。中段的鳞片一行错半格，留一条白肚皮。
  sicarp: {
    name: '鲤鱼旗', fit: [6, 10], most: 12, even: true,
    hues: { line: [30, 48, 64], tones: [[24, 50, 75], [199, 61, 39], [250, 237, 197]] },
    make: cut(({ face, half, wire }) => {
      const h = Math.min(1, 21 / half), t = [0.125, -1 + 0.8 * h], hip = [0.29, 0.17], fin = [0.29, -0.52];
      const tip = [0, -1 + 1.66 * h], shoulder = [0.55, 0.85], belly = [0.55, 0.85 - 1.33 * h];
      face(tip, hip, fin, [0, -1], t);
      face(hip, fin, belly, shoulder);
      face(shoulder, belly, [0.87, 1 - 1.14 * h], [0.87, 1]);
      wire(tip, [-0.13, 1]);
    }),
    look(pal, { half, wide }) {
      const [ink, red, silk] = byLight(pal), r = Math.max(2.6, Math.min(half * 0.35, wide * 0.106)), step = Math.max(5.8, Math.min(wide * 0.13, half * 0.47));
      return ({ i, u, lat, v }) => {
        const coat = i % 2 ? red : ink, eye = Math.hypot((u - 0.7) * wide, lat - half + Math.min(21, half) * 0.5) / r;
        if (eye < 0.52) return ink;
        if (eye < 1) return silk;
        if (eye < 1.32) return i % 2 ? ink : red;
        if (u > 0.81) return silk;
        if (u < 0.29) return abs(v + 1 - 0.8 * Math.min(1, 21 / half)) < (0.3 - u) * 2.25 ? silk : coat;
        if (u + (v - 0.32) ** 2 * 0.13 > 0.62) return coat;
        if (v < -0.37 + (u - 0.29) * 0.15 || u + (v - 0.32) ** 2 * 0.13 > 0.57) return silk;
        const y = (lat - (u - 0.4) * half) / step, x = wide * (0.6 - u) / step, k = Math.round(y), a = y - k, b = mod(x + 0.5 * k);
        return abs(b - 0.18 - Math.sqrt(0.29 - a * a)) * step < 0.87 ? silk : coat;
      };
    },
  },

  // 大峰背后露半座小峰。峰顶留给日照，下面几道山脊故意错开。
  sipeaks: {
    name: '雪山日出', fit: [6, 12], most: 14,
    hues: { line: [72, 82, 143], tones: [[35, 39, 92], [76, 121, 202], [255, 218, 176]] },
    make: cut(({ face, i, half }) => {
      const a = [0, 0.04], b = [0.3, i % 3 === 1 ? 0.72 : 1], c = [0.54, 0.29], d = [0.74, 0.66], e = [1, 0.04];
      const f = [0, -0.72], g = [0.31, -1], h = [0.55, -0.85], j = [0.81, -0.69], k = [1, -0.72];
      const m = [0.24, 0.06], o = [0.56, -0.19], p = [0.73, -0.04];
      if (half <= 11) { face(a, b, c, h, g, f); face(c, d, e, k, j, h); return; }
      face(a, b, m); face(b, c, m); face(a, m, g, f); face(m, c, o, h, g);
      face(c, d, p); face(c, p, o); face(p, d, e); face(p, e, k, j); face(p, j, h, o);
    }),
    look(pal) {
      const [deep, blue, ice] = byLight(pal), pink = pal.real ? [255, 150, 139] : mix(blue, ice, 0.55), shadeIce = pal.real ? [158, 179, 236] : mix(blue, ice, 0.32);
      return ({ i, u, v }) => {
        const x = i + u, front = -0.49 + 0.24 * Math.sin(7 * x + 1) + 0.09 * Math.sin(17 * x);
        if (v < front) return deep;
        if (v < -0.23 - 0.22 * Math.sin(8 * x - 0.6) + 0.09 * Math.sin(22 * x)) return mix(deep, blue, 0.48);
        const big = u < 0.54 + (0.29 - v) * 0.19, dx = big ? u - 0.3 : u - 0.74, fall = (big ? i % 3 === 1 ? 0.72 : 1 : 0.66) - v;
        const ridge = dx + fall * 0.12 - 0.035 * Math.sin(12 * fall), snow = v - 0.18 + 0.14 * Math.sin(dx * 44 + 3 * v) + 0.06 * Math.sin(66 * x);
        if (snow < -0.21) return blue;
        if (ridge < 0 || (ridge > fall * 0.21 && ridge < fall * 0.28)) return snow < 0.08 ? pink : ice;
        return snow > 0 && ridge < fall * 0.16 ? shadeIce : blue;
      };
    },
  },

  // 山墙共用檐口。水里只剩几段横笔，和正面的竖窗错开。
  siwharf: {
    name: '彩屋码头', fit: [10, 20], most: 25,
    hues: { line: [58, 42, 47], tones: [[28, 48, 69], [186, 61, 43], [255, 229, 164]] },
    make: cut(({ i, n, half, face }) => {
      const roof = [0.5, i % 3 === 1 ? 0.85 : 1], a = [0, 0.44], b = [1, 0.44], l = [0, -0.34], r = [1, -0.34];
      if (half < 11) { face(a, roof, b, [1, -0.76], [0.5, -1], [0, -0.76]); return; }
      if (n >= 12 && half <= 21) face(l, a, roof, b, r);
      else { face(a, roof, b); face(a, b, r, l); }
      face(l, r, [1, -0.76], [0.5, -1], [0, -0.76]);
    }),
    look(pal, { half, wide }) {
      const [night, brick, sun] = byLight(pal), honey = pal.real ? [237, 159, 52] : mix(brick, sun, 0.65);
      const rowCount = Math.max(1, Math.round(half / 6.8)), cols = Math.max(2, Math.round(wide / 7.2));
      return ({ i, u, v, row, x }) => {
        const paint = [brick, honey, sun, brick, honey][i % 5], w = abs(x), peak = i % 3 === 1 ? 0.85 : 1;
        if (v < -0.41) {
          const d = mod(3 * u + 0.19 * i + Math.sin(13 * row));
          return d > 0.74 && row % 2 ? sun : mix(night, paint, d * (1.1 + v) * 1.18);
        }
        if (v < -0.29 || w > wide / 2 - 1.2 || v > peak - 2 * abs(u - 0.5) * (peak - 0.44) - 1.9 / half) return night;
        if (v > 0.45) return w < 1.85 && v < peak - 0.2 ? night : paint;
        const y = (v + 0.29) * rowCount / 0.75, a = u * cols, j = Math.floor(a);
        if (y < 0.8 && j === Math.floor(cols / 2) && abs(mod(a) - 0.5) < 0.34) return night;
        if (abs(mod(a) - 0.5) < 0.22 && abs(mod(y) - 0.5) < 0.27) return (i * 3 + j + Math.floor(y)) % 4 || i % 5 === 2 ? night : glow(sun);
        return mod(y) > 0.88 ? shade(paint, 0.79) : paint;
      };
    },
  },

  // 主缆和吊杆全留空，桥面下面再伸出两只桥脚。
  sigate: {
    name: '金门大桥', fit: [5, 9], most: 12, line: () => true,
    hues: { line: [215, 68, 34], tones: [[111, 32, 38], [222, 68, 34], [255, 198, 107]] },
    make: cut(({ half, n, quad, wire }) => {
      const { post, low, deck } = bridge(half), w = post * n / 360, l = 0.5 - w, r = 0.5 + w;
      const m = Math.max(3, Math.floor((360 / n - 2 * post) / 6)), sag = Math.min(1.02, 1 - deck - 4.35 / half, (360 / n - 2 * post) / (3 * half));
      const step = (1 - 2 * w) / m, cable = (j) => [r + step * j, 1 - 4 * sag * j * (m - j) / (m * m)];
      if (low > -1) quad(-1, low, l, r, 0);
      quad(low, deck, l, r, 0);
      quad(deck, 1, l, r, 0);
      for (let j = 0; j < m; j++) {
        const p = cable(j), b = cable(j + 1);
        quad(low, deck, p[0], b[0], 0);
        wire(p, b);
        if (j) wire(p, [p[0], deck]);
      }
    }),
    look(pal, { half }) {
      const [shadow, orange, light] = byLight(pal), { post, deck, low } = bridge(half);
      return ({ v, x, col, lat }) => {
        if (abs(x) < post) {
          if (v > 0.88 || v < -0.85 || (v > deck && mod((v - deck) / (1 - deck) * 3) < 0.24)) return orange;
          return abs(x) < post * 0.43 ? shadow : x < -post * 0.7 ? light : orange;
        }
        if (abs(lat - deck * half + 1.6) < 0.85 && col % 4 === 0) return glow(light);
        return v < low + 0.08 || v > deck - 0.08 ? orange : shadow;
      };
    },
  },

  // 吊厢各自围合。吊架处只有线，玻璃上留两道斜光。
  silift: {
    name: '空中缆车', fit: [8, 14], most: 18, line: () => true,
    hues: { line: [98, 146, 160], tones: [[19, 50, 71], [210, 37, 39], [255, 244, 216]] },
    make: cut(({ half, i, n, face, wire }) => {
      const { w, y, a, b } = cabin(half, n, i), cable = (j) => [j + 0.5, 0.84 - 0.16 * Math.cos(4 * Math.PI * (i + j) / n)];
      wire(cable(0), cable(1)); wire([0.5 - b, y], cable(0), [0.5 + b, y]);
      const L = 0.5 - w, R = 0.5 + w, mid = y - a * 0.55;
      const top = [[L, y - a * 0.24], [0.5 - b, y], [0.5 + b, y], [R, y - a * 0.24]];
      const base = [[R, y - a * 0.8], [0.5 + b, y - a], [0.5 - b, y - a], [L, y - a * 0.8]];
      if (half <= 17) face(...top, ...base);
      else { face([L, mid], ...top, [R, mid]); face([R, mid], ...base, [L, mid]); }
    }),
    look(pal, { half, n }) {
      const [glass, red, cream] = byLight(pal), sky = pal.real ? [96, 180, 209] : mix(glass, cream, 0.52);
      const cars = range(n, (i) => cabin(half, n, i));
      return ({ u, v, i }) => {
        const { w, y, a } = cars[i], x = (u - 0.5) / w, t = (y - v) / a;
        if (t < 0.12 || t > 0.93) return glass;
        if (t < 0.19 || t > 0.54 && t < 0.63) return cream;
        if (t < 0.55) {
          if (abs(abs(x) - 0.37) < 0.08 || abs(x) > 0.89) return red;
          const d = x + t * 0.57;
          return d > -0.53 && d < -0.27 || d > 0.65 && d < 0.82 ? sky : glass;
        }
        if (Math.hypot(x, 1.75 * (t - 0.76)) < 0.16) return glow(cream);
        return x > 0.59 ? mix(glass, red, 0.36) : red;
      };
    },
  },

  // 花口剪出三个尖，花脚两片叶子从同一个地方探到隔壁。
  sibloom: {
    name: '瓷上花田', fit: [8, 14], most: 16,
    hues: { line: [23, 49, 95], tones: [[17, 55, 123], [214, 50, 39], [250, 243, 219]] },
    make: cut(({ half, face }) => {
      const foot = [0.5, -0.31], l = [0.21, 0.13], r = [0.79, 0.13], mid = [0.5, 0.13];
      const lip = [[0.19, 0.88], [0.35, 0.54], [0.5, 1], [0.65, 0.54], [0.81, 0.88]];
      if (half < 9) {
        face(l, ...lip, r, foot);
        face(foot, [1, -0.38], [0.5, -1], [0, -0.38]);
        return;
      }
      if (half < 18) face(l, ...lip, r);
      else { face(l, ...lip.slice(0, 3), mid); face(mid, ...lip.slice(2), r); }
      face(l, ...(half < 18 ? [] : [mid]), r, foot);
      for (const d of [-1, 1]) face(foot, [0.5 + d * 0.5, -0.42], [0.5 + d * 0.28, -0.89], [0.5, -1]);
    }),
    look(pal, { wide, half }) {
      const [blue, red, white] = byLight(pal), jade = pal.real ? [16, 160, 141] : mix(blue, white, 0.52);
      return ({ u, v, i }) => {
        const a = abs(u - 0.5), flower = i % 3 === 1 ? blue : red;
        if (v < -0.31 - a * 0.17) {
          if (a * wide < 1.1) return blue;
          return abs(v + 0.9 - a * 0.93) * half < 0.92 ? white : u < 0.5 ? jade : blue;
        }
        const d = a - 0.135 + 0.36 * (v - 0.35) ** 2;
        if (abs(d) * wide < 1.15) return white;
        if (d > 0) return flower;
        if (v < -0.14) return blue;
        if (v > 0.22 && v < 0.5 && a * wide < 1.1) return blue;
        return i % 3 === 1 ? red : flower;
      };
    },
  },

  // 相邻两只猫脸颊挨着。瞳孔在圆环两边稍稍偏转，目光跟着人走。
  sicat: {
    name: '夜猫子', fit: [9, 13], most: 16,
    make: cut(({ half, n, face }) => {
      const ear = [[0.12, 1], [0.34, 0.52], [0.66, 0.52], [0.88, 1]], l = [0, -0.24], r = [1, -0.24];
      const jaw = [[0.81, -0.76], [0.5, -0.92], [0.19, -0.76]];
      if (half < 16 && n >= 12) face(l, ...ear, r, ...jaw);
      else {
        if (half < 18) face(l, ...ear, r);
        else {
          const a = [0.11, 0.52], b = [0.89, 0.52];
          face(a, ear[0], ear[1]); face(ear[2], ear[3], b);
          face(l, a, ear[1], ear[2], b, r);
        }
        face(l, r, ...jaw);
      }
    }),
    look(pal, { half, wide, n }) {
      const [black, ginger, milk] = byLight(pal), stare = glow(milk), pupil = Math.max(0.041, 0.84 / wide);
      return ({ i, u, v }) => {
        const a = abs(u - 0.5), tux = i % 3 !== 1, fur = tux ? black : ginger;
        const e = (a - 0.229) / 0.156, y = (v - 0.096 - e * 0.06) / 0.181;
        if (v > 0.52 && a > 0.23 && a < 0.36 && v < 2 * a + 0.18) return tux ? ginger : black;
        if (v > 0.29 && !tux && (a < 0.052 || abs(a - 0.17) < 0.046 && v > 0.33)) return black;
        if (abs(e) ** 1.6 + y * y < 1.64) {
          const dx = a - 0.229 - Math.sign(u - 0.5) * 0.044 * Math.sin(2 * Math.PI * i / n);
          return abs(e) ** 1.6 + y * y > 1 || abs(dx) < pupil ? black : stare;
        }
        if (v < -0.27 && v > -0.49 && a < (0.49 + v) * 0.44) return tux ? ginger : black;
        if (a > 0.22 && (abs(v + 0.33 + a * 0.36) * half < 0.79 || abs(v + 0.3 - a * 0.13) * half < 0.79)) return tux ? milk : black;
        return a < Math.max(0, 0.025 - 0.34 * v) ? milk : fur;
      };
    },
  },

  // 扇贝的放射肋收在铰合处。用浅色扫过沟槽，像壳上深浅相间的生长纹。
  sishell: {
    name: '扇贝', fit: [7, 12], most: 14,
    make: cut(({ face, half }) => {
      const l = [0, 0.11], r = [1, 0.11], arc = [[0.1, 0.65], [0.27, 0.91], [0.5, 1], [0.73, 0.91], [0.9, 0.65]];
      const a = [0.5, -0.57], b = [0.5, 0.12], hinge = [[0.73, -1], [0.27, -1]];
      if (half < 12) { face(l, ...arc, r, ...hinge); return; }
      if (half < 20) {
        face(l, ...arc.slice(0, 3), a); face(a, ...arc.slice(2), r);
      } else {
        face(l, ...arc.slice(0, 3), b); face(b, ...arc.slice(2), r);
        face(l, b, a); face(b, r, a);
      }
      if (half < 22) face(r, ...hinge, l, a);
      else {
        const c = [0.5, -1];
        for (const d of [-1, 1]) {
          const edge = [0.5 + d * 0.365, -0.445];
          face(d < 0 ? l : r, edge, a);
          face(edge, [0.5 + d * 0.23, -1], c, a);
        }
      }
    }),
    look(pal, { wide }) {
      const [deep, coral, foam] = byLight(pal), ribs = wide > 37 ? 7 : 5;
      return ({ u, v }) => {
        const a = u - 0.5, h = v + 0.58, d = Math.hypot(a * 2.68, h), r = mod(Math.atan2(2.68 * a, h) * ribs / 2.18 + 0.5);
        if (v < -0.58 + 1.36 * abs(a)) return v < -0.79 ? deep : coral;
        if (r < 0.23) return deep;
        if (d > 1.29) return r < 0.65 ? coral : foam;
        return r < 0.51 ? coral : foam;
      };
    },
  },

  // 五福镜上卷起来的翼尖。下边留几个豁口，两只翅膀才舒展得开。
  sibats: {
    name: '蝙蝠连翼', fit: [5, 8], most: 9,
    make: cut(({ face, half }) => {
      const crown = [0.5, 0.31], tail = [0.5, -1], mid = [0.5, -0.33];
      for (const d of [1, -1]) {
        const p = (x, y) => [0.5 + d * x, y], ear = p(0.125, 0.61), root = p(0.13, 0.07), top = p(0.32, 1), end = p(0.5, 0.36), fold = p(0.35, 0.01), claw = p(0.33, -0.61), cup = p(0.18, -0.27);
        if (half < 11) face(crown, top, end, fold, claw, cup, tail);
        else {
          face(crown, ear, root, cup, mid);
          face(root, top, end, fold);
          face(root, fold, claw, cup); face(mid, cup, tail);
        }
      }
    }),
    look(pal, { wide, half }) {
      const [ink, wing, glint] = byLight(pal);
      return ({ u, v }) => {
        const x = abs(u - 0.5), a = x * wide;
        if (x < 0.13) {
          if (abs(a - 1.9) < 0.95 && abs(v - 0.086) * half < 0.95) return glow(glint);
          return v < -0.64 ? glint : ink;
        }
        const curl = Math.hypot((x - 0.34) * 4, v - 0.44);
        if (curl < 0.17 || abs(curl - 0.36) * half < 0.89 && (x > 0.31 || v > 0.38)) return glint;
        if (abs(v - 2.86 * x + 0.26) * half < 1.12 || abs(a - wide * (0.24 + v * 0.13)) < 1.07) return ink;
        return v < -0.18 ? ink : wing;
      };
    },
  },

  // 走廊一层拱门一层花饰。拱顶正好抵住花心，远处的柱子会在近处的洞里滑过。
  silog: {
    name: '水上拱廊', fit: [9, 16], most: 20,
    make: cut(({ half, n, face, quad }) => {
      const w = Math.max(2.4 * n / 360, 0.12), y = half < 11 ? -0.34 : -0.43;
      const left = [w, y], right = [1 - w, y], tip = [0.5, 0.13], top = [0.5, 1];
      quad(-1, y, -w, w, 0);
      if (half < 11) face([-w, y], left, tip, right, [1 - w, 0.65], top, [-w, 0.65]);
      else if (half < 20) {
        quad(y, 0.65, -w, w, 0);
        face(left, [0.28, -0.035], tip, [0.72, -0.035], right, [1 - w, 0.65], top, [w, 0.65]);
      } else {
        quad(y, 0.16, -w, w, 0); quad(0.16, 0.65, -w, w, 0);
        for (const d of [-1, 1]) {
          const x = d < 0 ? w : 1 - w;
          face([x, y], [0.5 + d * 0.22, -0.035], tip, [x, 0.16]);
        }
        face([w, 0.16], tip, [1 - w, 0.16], [1 - w, 0.65], top, [w, 0.65]);
      }
    }),
    look(pal, { half, wide }) {
      const [ink, stone, sun] = byLight(pal), w = Math.max(2.4, wide * 0.12), scale = Math.min(half * 0.39, wide * 0.33);
      return ({ v, x, u }) => {
        if (v < -0.32) return v < -0.85 || v > -0.55 ? ink : abs(x) > wide / 2 - 0.48 * w ? sun : stone;
        if (abs(v - 0.4) * half < 0.86 && abs(x) > wide / 2 - w) return sun;
        const a = abs(x), b = abs(v - 0.55) * half;
        const d = Math.hypot(Math.max(a, b) - scale * 0.44, Math.min(a, b)) / scale;
        if (Math.hypot(a, b) < scale * 0.28) return glow(sun);
        if (d < 0.42) return ink;
        if (d < 0.6) return sun;
        if (v < 0.3 - 1.72 * (u - 0.5) ** 2) return Math.floor(10 * u) % 2 ? ink : sun;
        return stone;
      };
    },
  },

  // 把一次拍翅摊在圆周上。挨个看是同一只鸟，隔着圆心看是两队迎面飞的鸟。
  siflight: {
    name: '飞鸟连拍', even: true, fit: [6, 10], most: 12,
    make: cut(({ i, n, half, face, wire }) => {
      const { b, d, lift } = flap(i, n, half);
      const neck = [0.67, d * b], back = [0.35, d * b], far = [0.35, -d * b], tip = [half < 10 ? 0.23 : 0.15, d * lift];
      const fan = Math.max(3.7 / half, 0.35);
      face([0, fan], [0.35, b], [0.35, -b], [0, -fan], [0.14, 0]);
      face(back, neck, [0.67, -d * b], far);
      face(neck, [0.86, 0], [0.67, -d * b]);
      wire([0.86, 0], [1.14, 0]);
      if (half > 13 && lift > 0.91) face(back, [0.39, d * lift * 0.66], tip, [0.54, d * lift * 0.81], neck);
      else if (lift > b) face(back, tip, [0.48, d * lift * (half <= 12 ? 1 : 0.94)], neck);
    }),
    look(pal, { half, n, wide }) {
      const [black, blue, white] = byLight(pal), wings = range(n, (i) => flap(i, n, half));
      return ({ u, v, i }) => {
        const { b, d, lift } = wings[i];
        if (u > 0.745) return blue;
        if (Math.hypot((u - 0.614) * wide, v * half - 0.87) < 1.26) return black;
        if (d * v > b && u > 0.17) {
          const pen = (v * d - b) / (lift - b || 1);
          if (pen + 0.96 * (0.42 - u) > 0.84) return black;
          return u > 0.58 - 0.13 * pen ? white : blue;
        }
        if (u < 0.31) return u < 0.16 ? black : blue;
        return u < 0.56 && v > -0.05 ? blue : white;
      };
    },
  },

  // 一块一支蜡烛，蛋糕合起来正好一整只。烛火借烛顶的一个点，四周都透空。
  sicake: {
    name: '生日蛋糕', fit: [8, 15], most: 18,
    hues: { line: [172, 73, 83], tones: [[99, 48, 65], [235, 79, 88], [255, 239, 198]] },
    make: cut(({ n, half, face, quad }) => {
      const { w, top, wick } = candle(n, half), l = 0.5 - w, r = 0.5 + w;
      const a = [l, top], b = [r, top], c = [0, -0.73], d = [0.5, -1], e = [1, -0.73];
      if (n >= 12 && half < 25) face([0, top], a, b, [1, top], e, d, c);
      else { face([0, top], a, [l, -0.94], c); face(a, b, [r, -0.94], [l, -0.94]); face(b, [1, top], e, [r, -0.94]); }
      if (half < 15) {
        quad(top, wick, l, r, 0);
        face([l, wick], [r, wick], [0.53, 1]);
      } else {
        const base = [0.5, wick], fire = Math.max(4, half * 0.176) * n / 360;
        face(a, b, [r, wick], base, [l, wick]);
        face(base, [0.5 + fire, 0.75], [0.5 + fire * 0.14, 1], [0.5 - fire, 0.75]);
      }
    }),
    look(pal, { half, n, wide }) {
      const [cake, cherry, cream] = byLight(pal), flame = pal.real ? [255, 171, 38] : mix(cherry, cream, 0.6), blue = pal.real ? [79, 163, 192] : mix(cake, cream, 0.48);
      const { top, wick, w } = candle(n, half);
      return ({ x, u, v, lat, i }) => {
        if (v > wick) return glow(abs(x) < 1.3 && v < 0.8 ? cream : flame);
        if (v > top) return mod((lat + 0.64 * x) / Math.max(4.4, half * 0.27)) > 0.56 ? cream : i % 2 ? blue : cherry;
        const t = top - v, r = Math.min(half * 0.16, 3.2), s = Math.hypot(abs(x) - wide * 0.5, t * half - r * 0.8);
        if (s < r * 1.2) return s < r * 0.68 && x < 0 ? flame : cherry;
        if (abs(x) < w * wide && t * half < 1.5) return cream;
        const bow = 4 * u * (1 - u);
        if (t < 0.145 + 0.205 * bow) return cream;
        if (t < 0.2 + 0.205 * bow) return blue;
        if (v < -0.61 - 0.23 * bow) return cream;
        if (abs(v + 0.48 + 0.12 * bow) * half < 0.88 && mod(x, 5) < 1.8) return cream;
        if (v < -0.48 - 0.23 * bow) return cherry;
        return cake;
      };
    },
  },
};
