// 进了公有领域的名画：想好了怎么包成一颗球再画
import { RAD, at, chain, latOf, lift, lonOf, spin } from '../vec.js';
import { byLight, chosen } from '../colors.js';
import * as M from '../motifs.js';
import { Sheet } from '../sheet.js';
import { plain, range } from '../kit.js';
import { cover, glow, local, mix, noise, ramp, shade, sketch } from '../paint.js';
import { easel, globe } from './canvas.js';
import { FRONT } from './bands.js';

const mod = (a, n) => ((a % n) + n) % n, WHITE = [255, 255, 255];
const gapOf = (a, b) => mod(a - b + 180, 360) - 180;
const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
/** 折线上走到几成的那一点 */
const along = (p, t) => { const k = Math.max(0, Math.min(0.9999, t)) * (p.length - 1), i = Math.floor(k); return lerp(p[i], p[i + 1], k - i); };
/** 圆 */
const dot = (x, y, r, tone) => ({ p: range(8, (i) => [x + r * Math.cos(i * 45 * RAD), y + r * Math.sin(i * 45 * RAD)]), tone });

export default [
  { id: 'wave', name: '冲浪里', lat: 60, hues: [{ line: [150, 186, 206], tones: [[22, 48, 104], [92, 146, 186], [236, 220, 184]] }], make(r, lat) {
    const n = noise(r), sheet = globe(lat), many = r.pick([2, 3]), flip = r.odds(0.3) ? -1 : 1, tall = r.num(0.92, 1.06), HULL = 5, FOAM = 3, LINE = 0;
    // 一个大浪：背是一条线，肚子是一条线，中间分成一条条深浅相间的水纹；浪头翻过来，伸出一排爪子
    const surge = (k) => {
      const back = [[-100, -40], [-78, -18], [-60, 8], [-44, 31], [-25, 46], [-4, 50], [13, 44], [24, 31]], belly = [[78, -44], [48, -40], [20, -34], [0, -20], [-9, 0], [-6, 17], [4, 27], [20, 29]], size = (p) => p.map(([x, y]) => [x * k, y * k + (k - 1) * 30]);
      const N = 11, line = (j) => range(8, (i) => lerp(back[i], belly[i], j / N)), list = range(N, (j) => ({ p: size([...line(j), ...line(j + 1).reverse()]), tone: [0, 1, 0, 2, 0, 1, 0, 2, 0, 1, 2][j] }));
      const lip = [[-52, 21], [-40, 35], [-24, 45], [-6, 49], [8, 45], [18, 38], [19, 30], [10, 28], [3, 29]], foam = range(24, (i) => { const [x, y] = along(lip, i / 23); return [x + r.num(-1.5, 1.5), y + r.num(-2, 1), r.num(2.2, 3.8)]; });
      // 爪子：从浪头往外散开，尖上往回勾
      const claws = range(8, (i) => { const d = 72 - 29 * i, o = d * RAD, x = 7 + 13 * Math.cos(o), y = 36 + 10 * Math.sin(o), l = i % 2 ? 11 : 16; return range(5, (j) => { const a = (d - (i % 2 ? 2 : 3.4) * j * j) * RAD, q = (l * j) / 4; return [x + q * Math.cos(a), y + q * Math.sin(a)]; }); });
      const spray = range(22, () => { const a = r.num(-60, 80) * RAD, l = r.num(20, 36); return dot(20 + l * Math.cos(a), 36 + l * Math.sin(a), r.num(0.8, 1.4), FOAM); });
      const ball = (q, more, tone) => dot(q[0] * k, q[1] * k + (k - 1) * 30, q[2] + more, tone), hook = (p, wide, tone) => ({ p: size(p), wide, tone });
      return [...list, ...spray, ...foam.map((q) => ball(q, 1.4, LINE)), ...foam.map((q) => ball(q, 0, FOAM)), ...claws.flatMap((p) => [hook(p, 5.4, LINE), hook(p, 2.9, FOAM)]), ...foam.map((q) => ball(q, -0.6, FOAM))];
    };
    const fx = r.num(-7, 3), fuji = [{ p: [[8, -26], [20, -17], [29, -6], [32.5, -2], [37.5, -2], [41, -6], [50, -17], [62, -26]], tone: 4 }, { p: [[25, -11], [29, -6], [32.5, -2], [37.5, -2], [41, -6], [45, -11], [41, -10], [38, -14], [35, -10], [31.5, -14], [29, -10]], tone: FOAM }];
    const boat = (x, y, s) => [{ p: [[x - 21, y + 7], [x - 10, y], [x + 4, y - 2], [x + 21, y + 6], [x + 6, y + 2.5], [x - 10, y + 3.5]].map(([a, b]) => [x + (a - x) * s, b]), tone: HULL }, ...range(5, (i) => dot(x + (i * 4 - 9) * s, y + 3.4, 1.3, LINE))];
    const front = sketch([...fuji.map((q) => ({ ...q, p: q.p.map(([x, y]) => [x + fx, y]) })), ...surge(tall)]), other = range(many - 1, () => sketch(surge(r.num(0.8, 0.95)))), eye = range(many, (i) => local(-6, FRONT - 6 * flip + (360 / many) * i)), near = sketch([[r.num(24, 34), -36, 1], [r.num(-24, -8), -47, 1.1], [r.num(-4, 10), -58, 1.1]].slice(0, r.int(1, 3)).flatMap((b) => boat(...b)));
    const draw = (pal) => {
      const [dark, mid, pale] = byLight(pal), foam = mix(pale, WHITE, 0.75), tones = [shade(dark, 0.8), mix(dark, mid, 0.62), mix(mid, foam, 0.55), foam, mix(dark, mid, 0.35), mix([226, 178, 96], pale, 0.3)];
      return (p) => {
        // 天：越近海越灰，浪底下的海是一道道起伏的水纹
        const sea = -30 + 4 * Math.sin((p.lon - FRONT) * RAD * 3 + 1), w = p.lat - sea + 3 * n(p.x * 3, p.y * 3, p.z * 3, 2);
        let c = mix(mix(pale, dark, 0.42), pale, (p.lat - sea) / 42);
        if (w < 0) { const y = -w / 5.2 + 0.9 * Math.sin((p.lon * 5 + p.lat * 6) * RAD) + 0.8 * n(p.x * 2.4, p.y * 5, p.z * 2.4), i = mod(Math.floor(y), 4), f = mod(y, 1); c = w > -1.6 ? foam : f < 0.2 ? tones[2] : tones[[0, 1, 0, 1][i]]; }
        const order = [...other.keys()].map((i) => [other[i], eye[i + 1]]);
        for (const [pic, to] of [...order, [front, eye[0]]]) { const [x, y] = to(p); if (Math.hypot(x, y) < 120) c = pic(x * flip, y, c, tones); }
        const [x, y] = eye[0](p); return Math.hypot(x, y) < 90 ? near(x * flip, y, c, tones) : c;
      };
    };
    return sheet && [easel(sheet, draw, { along: true, dim: 0.85 })];
  } },
  { id: 'scream', name: '呐喊', lat: 60, hues: [{ line: [250, 190, 120], tones: [[24, 40, 74], [226, 82, 32], [246, 192, 92]] }], make(r, lat) {
    const n = noise(r), sheet = globe(lat), axis = at(90 - r.num(22, 30), FRONT + 82), east = [Math.cos((FRONT - 8) * RAD), 0, Math.sin((FRONT - 8) * RAD)], north = [axis[1] * east[2] - axis[2] * east[1], axis[2] * east[0] - axis[0] * east[2], axis[0] * east[1] - axis[1] * east[0]];
    const eye = local(0, FRONT + r.num(-2, 5)), key = r.num(0, 99), hues = range(60, () => r.next()), eddy = local(r.num(-16, -6), FRONT + r.num(34, 44)), tall = r.num(0.94, 1.06);
    const both = (list) => list.flatMap((s) => [s, { ...s, p: s.p.map(([x, y]) => [-x, y]) }]);
    // 0 深 1 衣服 2 皮肤 3 皮肤的暗处 4 眼白
    const man = sketch([
      { p: [[-6, -12], [-13, -22], [-13, -36], [-9, -50], [-14, -76], [14, -76], [10, -50], [12, -36], [14, -22], [6, -12]], tone: 0 },
      { p: [[-3, -14], [-8, -24], [-7, -38], [-4, -52], [-6, -70], [1, -70], [1, -40], [3, -24], [3, -14]], tone: 1 },
      ...both([{ p: [[13, -34], [18, -24], [13.5, -12], [10, -5]], wide: 7, tone: 0 }]),
      { p: [[0, 21], [6.5, 19.5], [10.5, 13], [9.6, 5], [6.4, -1], [4.4, -8], [0, -11], [-4.4, -8], [-6.4, -1], [-9.6, 5], [-10.5, 13], [-6.5, 19.5]], tone: 0 },
      { p: [[0, 19.6], [5.6, 18], [9, 12.6], [8.2, 5], [5.2, -1], [3.4, -7], [0, -9.4], [-3.4, -7], [-5.2, -1], [-8.2, 5], [-9, 12.6], [-5.6, 18]], tone: 2 },
      ...both([{ p: [[10, -9], [10.4, 0], [9.4, 7], [7, 8], [6.6, 0], [6, -8]], tone: 0 }, { p: [[9, -9], [9.4, 0], [8.6, 6], [7.4, 6], [7.4, -1], [6.4, -9]], tone: 2 }, dot(4.5, 10.8, 3.4, 0), dot(4.5, 10.8, 2.4, 4), dot(4.3, 10.6, 0.9, 0)]),
      { p: [[0, 3.6], [2.6, 1], [2.4, -4], [0, -6.4], [-2.4, -4], [-2.6, 1]], tone: 0 }, { p: [[-1.4, 6], [1.4, 6]], wide: 1, tone: 3 },
    ]);
    const pals = sketch([-52, -45].flatMap((x, i) => [{ p: [[x - 2.4, -10], [x - 2, -1], [x, 3], [x + 2, -1], [x + 2.4, -10]], tone: 0 }, dot(x, 4.6 + i, 1.7, 0)]));
    const draw = (pal) => {
      const [dark, mid, pale] = byLight(pal), sky = [mid, mix(mid, pale, 0.35), mix(mid, pale, 0.7), pale, shade(mid, 0.78), mix(pale, WHITE, 0.4), mix(dark, WHITE, 0.45)], sea = [shade(dark, 0.6), dark, mix(dark, WHITE, 0.25), mix(dark, pale, 0.45), shade(dark, 0.85), mix(dark, mid, 0.35)], wood = [mix(dark, mid, 0.62), mix(dark, mid, 0.42), mix(mix(dark, mid, 0.55), pale, 0.35)], skin = mix(pale, [236, 222, 170], 0.6), tones = [shade(dark, 0.42), mix(dark, [90, 110, 120], 0.4), skin, shade(skin, 0.6), mix(WHITE, pale, 0.25)];
      return (p) => {
        const q = eye(p), v = Math.asin(Math.max(-1, Math.min(1, p.x * axis[0] + p.y * axis[1] + p.z * axis[2]))) / RAD, u = Math.atan2(p.x * north[0] + p.y * north[1] + p.z * north[2], p.x * east[0] + p.z * east[2]) / RAD, grain = n(p.x * 16, p.y * 16, p.z * 16);
        let c;
        if (v < -31) {
          // 桥面：木板一条条往远处收
          const k = Math.floor(mod(u, 360) / 7.5), f = mod(u, 7.5) * Math.cos(v * RAD);
          c = f < 1.3 && v > -76 ? shade(dark, 0.55) : mix(wood[k % 3], wood[(k + 1) % 3], 0.5 + grain * 0.8);
        } else {
          const swing = n(p.x * 1.3 + key, p.y * 1.3, p.z * 1.3) * 15 + 5 * Math.sin((p.lon * 3 + p.lat * 2) * RAD), shore = -1 + 0.3 * swing;
          if (p.lat > shore) { const t = (p.lat + 10 + swing) / 4.4, i = Math.floor(t + grain * 0.35); c = sky[Math.floor(hues[mod(i, 60)] * 6.99)]; c = mix(c, sky[Math.floor(hues[mod(i + 1, 60)] * 5.99)], 0.25 + grain * 0.6); }
          else { const [a, b] = eddy(p), d = Math.hypot(a, b * 1.5) / 4.6 + swing / 7, i = Math.floor(d + grain * 0.4); c = mix(sea[Math.floor(hues[mod(i + 30, 60)] * 5.99)], sea[1], 0.2 - grain * 0.4); }
        }
        // 三道栏杆
        if (v < -9 && v > -34) { const f = mod(-v - 10, 8.5); if (f < 2.6) c = f < 0.9 ? mix(wood[2], pale, 0.35) : wood[1]; else if (mod(u, 30) * Math.cos(v * RAD) < 2.6) c = wood[1]; }
        if (Math.hypot(...q) < 95) { c = pals(q[0], q[1] + 16, c, tones); c = man(q[0], q[1] / tall + 1, c, tones); }
        return c;
      };
    };
    return sheet && [easel(sheet, draw, { along: true, dim: 0.8 })];
  } },
  { id: 'iris', name: '燕子花', lat: 60, hues: [{ line: [244, 206, 120], tones: [[30, 48, 150], [44, 124, 80], [236, 188, 84]] }], make(r, lat) {
    const sheet = globe(lat), many = r.pick([8, 9, 10]), step = 360 / many, off = FRONT + r.num(-12, 12), leaf = range(400, () => r.next()), high = range(many, (i) => (i % 2 ? r.num(24, 34) : r.num(4, 14)));
    // 一丛：剑一样的叶子从南极往上长，花一高一低地开在叶尖上
    const blades = range(many, (i) => range(r.int(9, 12), () => { const x = r.num(-0.5, 0.5); return { lon: off + (i + x * 1.02) * step, tip: high[i] + 9 - 60 * x * x + r.num(-14, 6), wide: r.num(1.5, 2.3), lean: r.num(-4, 4), tone: r.int(0, 2) }; })).flat();
    const blooms = range(many, (i) => range(4, (j) => { const x = (j - 1.5) * 0.235 + r.num(-0.03, 0.03); return { at: local(high[i] + (j % 2 === i % 2 ? 6 : -10) + r.num(-2, 2), off + (i + x) * step, 11), turn: r.num(-0.25, 0.25), flip: r.pick([1, -1]), bud: r.odds(0.08) }; })).flat();
    const petals = sketch([
      { p: [[-1.4, 0], [-3.6, 4], [-2.4, 7.4], [-0.6, 5], [0, 7.6], [1.6, 5], [3.4, 7], [3.6, 3], [1.4, 0]], tone: 1 },
      { p: [[0, 2], [-4, 3], [-7.4, 0.6], [-7.6, -3.6], [-5, -4.6], [-2, -2]], tone: 0 }, { p: [[0, 2], [4, 3], [7.4, 0.8], [7.8, -3.2], [5, -4.4], [2, -2]], tone: 0 },
      { p: [[-2.4, 1], [-3.6, -4], [-1.6, -7.4], [2, -7.2], [3.6, -3.6], [2.4, 1]], tone: 0 }, { p: [[0, 0.6], [0, -3.6]], wide: 1.3, tone: 3 }, { p: [[-3, 1], [-5.6, -0.8]], wide: 1, tone: 2 }, { p: [[3, 1], [5.6, -0.6]], wide: 1, tone: 2 },
    ]), bud = sketch([{ p: [[0, 8], [2, 3], [1.4, -4], [-1.4, -4], [-2, 3]], tone: 0 }, { p: [[0, 6], [0.6, 0]], wide: 1, tone: 1 }]);
    const draw = (pal) => {
      const [dark, mid, pale] = byLight(pal), blue = [dark, mix(dark, WHITE, 0.28), mix(dark, WHITE, 0.55), mix(WHITE, pale, 0.3)], green = [mid, shade(mid, 0.72), mix(mid, pale, 0.32)];
      return (p) => {
        // 金箔是一张张方的贴上去的，接缝叠着的地方亮一点
        const tile = 11.25 * (p.of > 100 ? 1 : p.of > 60 ? 2 : 4), a = Math.floor(p.lat / 11.25), b = Math.floor(p.lon / tile), seam = mod(p.lat, 11.25) < 1.5 || mod(p.lon, tile) < 1.5;
        let c = shade(pale, seam ? 1.06 : 0.87 + 0.12 * leaf[mod(a * 37 + b * 11, 400)] + 0.04 * leaf[p.i % 400]);
        const cos = Math.cos(p.lat * RAD);
        for (const l of blades) {
          if (p.lat > l.tip) continue;
          const up = l.tip - p.lat, x = gapOf(p.lon, l.lon + l.lean * (1 - up / 60) ** 2) * cos, w = l.wide * Math.min(1, up / 12) * Math.max(0.5, cos * 1.15), k = cover(Math.abs(x) - w);
          if (k) c = mix(c, x > w * 0.35 ? green[1] : green[l.tone === 1 ? 2 : 0], k);
        }
        for (const f of blooms) { const q = f.at(p); if (!q) continue; const co = Math.cos(f.turn), si = Math.sin(f.turn), x = (q[0] * co + q[1] * si) * f.flip, y = q[1] * co - q[0] * si; c = (f.bud ? bud : petals)(x, y, c, blue); }
        return c;
      };
    };
    return sheet && [easel(sheet, draw, { along: true, dim: 0.86 })];
  } },
  { id: 'lifetree', name: '生命之树', lat: 60, hues: [{ line: [240, 190, 90], tones: [[44, 28, 22], [214, 126, 30], [255, 214, 110]] }], make(r, lat) {
    const n = noise(r), sheet = globe(lat), night = r.odds(0.7), flip = r.pick([1, -1]);
    // 从树干顶上往两边各卷一个大圈，圈边上再长出反着卷的小圈，一直长到满球都是。越大的圈线越粗、绕得越稀
    const curl = (lt, lon, big, way, from, age) => ({ c: at(lt, lon), lat: lt, lon, big, way, from, age, to: local(lt, lon, big + 3), pitch: Math.max(4.6, Math.min(8.6, big * 0.37)) });
    const A = [r.num(16, 22), -23, r.num(20, 23)], B = [r.num(8, 14), 21, r.num(15, 18)], tie = ([y, x, R], a) => [(x + R * Math.cos(a * RAD)) * flip, y + R * Math.sin(a * RAD)];
    const all = [curl(A[0], FRONT + A[1] * flip, A[2], flip, (90 - 125 * flip) * RAD, 0), curl(B[0], FRONT + B[1] * flip, B[2], -flip, (90 + 125 * flip) * RAD, 0)], edge = (o, a) => o.big - o.pitch * mod(((a - o.from) * o.way) / 2 / Math.PI, 1);
    const go = (o, d, a) => { const so = Math.sin(o.lon * RAD), co = Math.cos(o.lon * RAD), sa = Math.sin(o.lat * RAD), ca = Math.cos(o.lat * RAD), e = [-so, 0, co], u = [-co * sa, ca, -so * sa], s = Math.sin(d * RAD), k = Math.cos(d * RAD); return o.c.map((v, i) => v * k + (e[i] * Math.cos(a) + u[i] * Math.sin(a)) * s); };
    const far = (q, v) => Math.acos(Math.min(1, q.c[0] * v[0] + q.c[1] * v[1] + q.c[2] * v[2])) / RAD - q.big, trunk = (v) => latOf(v) < -8 && Math.abs(gapOf(lonOf(v), FRONT)) * Math.cos(latOf(v) * RAD);
    for (let t = 0; t < 3200 && all.length < 80; t++) {
      const o = all[Math.floor(r.next() ** 1.3 * all.length)], a = r.num(0, 6.283), big = t < 500 ? r.num(12, 19) : t < 1500 ? r.num(8, 13) : r.num(5.6, 8.5), v = go(o, edge(o, a) + big, a), lt = latOf(v), near = trunk(v);
      if (lt < -44 || lt > 88 || (near !== false && near < big + 7) || !all.every((q) => q === o || far(q, v) > big + 0.6)) continue;
      const one = curl(lt, lonOf(v), big, -o.way, 0, Math.min(4, o.age + 1)), [x, y] = local(lt, lonOf(v))({ x: o.c[0], y: o.c[1], z: o.c[2] });
      one.from = Math.atan2(y, x); all.push(one);
    }
    const [ax, ay] = tie(A, -35), [bx, by] = tie(B, 215), stem = local(0, FRONT), wood = sketch([{ p: [[-13, -88], [-8, -56], [-5, -34], [-3, -22], [3, -22], [5, -34], [8, -56], [13, -88]], tone: 0 }, { p: [[0, -50], [ax * 0.5, -30], [ax * 0.8 - flip, (ay - 22) / 2], [ax, ay]], wide: 6, tone: 0 }, { p: [[0, -50], [bx * 0.4, -32], [bx * 0.8, (by - 26) / 2], [bx, by]], wide: 5, tone: 0 }, ...range(9, (i) => ({ ...dot((i % 2 ? 2.4 : -2.4) * (1 + i / 9), -26 - i * 5, 1.6, 0), tone: 1 + (i % 3) }))]);
    // 空当里撒几颗小圆花，树底下一片花
    const buds = range(400, () => at(r.num(-40, 80), r.num(0, 360))).filter((v) => { const k = trunk(v); return (k === false || k > 12) && all.every((q) => far(q, v) > 2.4); }).slice(0, 26).map((v) => ({ at: local(latOf(v), lonOf(v), 4), big: 2.6, tone: r.int(0, 2) })), flowers = range(80, () => { const y = r.num(-80, -47), o = r.num(0, 360); return { at: local(y, o, 5), big: r.num(2.4, 4.4), tone: r.int(0, 2) }; });
    const look = (pal) => { const [dark, mid, pale] = byLight(pal); return { dark, mid, pale, ground: night ? shade(dark, 0.42) : mix(pale, WHITE, 0.2), gold: night ? pale : mix(mid, dark, 0.62), other: night ? mix(mid, pale, 0.25) : mix(mid, dark, 0.25) }; };
    const draw = (pal) => {
      const { dark, mid, pale, ground, gold, other } = look(pal), gems = night ? [mid, mix(mid, WHITE, 0.55), mix(dark, WHITE, 0.4)] : [mid, dark, mix(mid, [30, 110, 120], 0.6)];
      return (p) => {
        const fleck = n(p.x * 30, p.y * 30, p.z * 30);
        let c = fleck > 0.3 ? mix(ground, night ? mid : WHITE, night ? 0.22 : 0.4) : shade(ground, 1 + 0.12 * fleck);
        for (const o of all) {
          const q = o.to(p); if (!q) continue;
          const d = Math.hypot(...q), a = Math.atan2(q[1], q[0]), u = (o.big - d) / o.pitch - mod(((a - o.from) * o.way) / 2 / Math.PI, 1), m = Math.round(u);
          if (d < o.pitch * 0.42) { c = gems[o.age % 3]; continue; }
          const k = m < 0 ? 0 : cover(Math.abs(u - m) * o.pitch - o.pitch * 0.23);
          if (k) c = mix(c, o.age % 2 ? other : gold, k);
        }
        for (const f of [...buds, ...flowers]) { const q = f.at(p); if (!q) continue; const d = Math.hypot(...q); if (d < f.big) c = d < f.big * 0.42 ? mix(pale, WHITE, 0.4) : gems[f.tone]; }
        const [x, y] = stem(p);
        if (Math.hypot(x, y) < 100) c = wood(x, y, c, [gold, gems[0], gems[1], gems[2]]);
        return night && fleck > 0.1 && Math.max(...c) > 190 ? glow(c) : c;
      };
    };
    return sheet && [easel(sheet, draw, { rim: (pal) => { const { dark, mid } = look(pal); return night ? mix(shade(dark, 0.6), mid, 0.2) : mix(mid, dark, 0.3); } })];
  } },
  { id: 'thrush', name: '草莓小偷', lat: 60, hues: [{ line: [170, 200, 160], tones: [[22, 42, 84], [96, 146, 110], [240, 220, 180]] }], make(r, lat) {
    const sheet = globe(lat), many = 3, step = 120, up = r.num(8, 13), out = r.odds(0.45), day = r.odds(0.35), jig = () => r.num(-7, 7);
    const berry = [{ p: [[0, -4.6], [3, -1.6], [3.6, 1.6], [1.6, 3.4], [-1.6, 3.4], [-3.6, 1.6], [-3, -1.6]], tone: 4 }, { p: [[0, 2.2], [3.4, 2.6], [2, 5], [0, 4.2], [-2, 5], [-3.4, 2.6]], tone: 1 }, dot(-1.4, 0.6, 0.6, 3), dot(1.4, 0.4, 0.6, 3), dot(0, -2, 0.6, 3)];
    // 画眉：头朝右上，嘴里叼着草莓。0 底 1 叶 2 浅叶 3 奶白 4 红 5 羽毛 6 深羽
    const bird = sketch([
      { p: [[1, -7], [0, -12.6]], wide: 1.5, tone: 4 }, { p: [[-3, -7], [-4.6, -12.4]], wide: 1.5, tone: 4 },
      { p: [[-13, -1], [-22, -5], [-27, -10], [-24, -11.4], [-15, -7]], tone: 6 }, { p: [[-14, -3], [-24, -9]], wide: 1.4, tone: 3 },
      { p: [[-15, -5], [-10, 1.4], [-3, 5], [1, 10], [6, 12.4], [10.6, 10.4], [11.4, 6], [10, 1], [6, -4.6], [0, -8.4], [-8, -8]], tone: 0 },
      { p: [[-14, -5], [-9, 0.4], [-2.6, 4], [1.6, 9], [6, 11], [9.6, 9.4], [10.2, 6], [8.6, 1.4], [5, -3.6], [0, -7], [-8, -7]], tone: 5 },
      { p: [[9.6, 5.4], [8.6, 1], [5, -3.6], [0, -7], [-7, -7], [-1, -4], [3, 0], [5, 4.6]], tone: 3 }, ...[[1, -4.6], [4.4, -1.6], [6.6, 1.6], [7.8, 4.6], [-2.4, -5.6], [5, 1.4]].map(([x, y]) => dot(x, y, 0.75, 6)),
      { p: [[-17, -4.6], [-9, 1.6], [-2, 3.4], [2, 0.6], [-1, -3.4], [-8, -5]], tone: 6 }, { p: [[-13, -3], [-6, -0.4], [0, 0.6]], wide: 1.2, tone: 2 }, { p: [[-11, -4.6], [-5, -3], [-1, -1.6]], wide: 1.1, tone: 2 },
      dot(6.4, 8.2, 1.8, 3), dot(6.6, 8.2, 0.9, 6), { p: [[10, 9.4], [16, 9], [10, 7]], tone: 3 },
    ]), fruit = sketch(berry);
    const bloom = sketch([...range(8, (i) => { const a = i * 45 * RAD, f = ([x, y]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]; return { p: [[0, 1], [2.6, 5], [1.6, 9], [0, 8], [-1.6, 9], [-2.6, 5]].map(f), tone: i % 2 ? 3 : 2 }; }), dot(0, 0, 3, 4), dot(0, 0, 1.3, 3)]);
    // 叶子：中间一道浅脉，尖上打个弯
    const frond = (x, y, a, l, tone) => { const co = Math.cos(a * RAD), si = Math.sin(a * RAD), f = ([u, v]) => [x + (u * co - v * si) * l, y + (u * si + v * co) * l]; return [{ p: [[0, 0], [0.3, 0.24], [0.66, 0.24], [1, -0.06], [0.7, -0.2], [0.3, -0.2]].map(f), tone }, { p: [[0.06, 0], [0.45, 0.04], [0.86, -0.02]].map(f), wide: 1, tone: tone === 1 ? 2 : 1 }]; };
    const stem = (p, w = 2) => ({ p, wide: w, tone: 2 });
    // 半个花样，另一半照镜子
    const half = sketch([
      ...[[2, -12, -18, 26, 1], [30, -22, 24, 24, 2], [58, -10, 150, 20, 1], [22, -30, 100, 17, 2], [50, -30, 100, 17, 1], [6, -34, 14, 22, 2], [30, -44, -14, 22, 1], [56, -44, 170, 18, 2], [2, -50, -20, 20, 1], [10, 44, 20, 20, 1], [30, 46, -24, 20, 2], [58, 36, 160, 20, 1], [12, 38, -20, 18, 2], [38, 44, 70, 16, 1], [58, 46, 110, 16, 2], [4, 54, 40, 15, 1], [24, 58, -8, 18, 2], [56, 60, 170, 16, 1], [2, 24, 34, 13, 1], [36, -8, -10, 15, 2], [14, -48, 80, 14, 1], [44, -54, 20, 15, 2], [22, 52, 95, 12, 1], [16, -8, 10, 11, 1], [26, -14, 60, 10, 2], [48, 28, -30, 12, 1], [20, 32, 10, 12, 1], [54, -2, 100, 11, 2]].flatMap(([x, y, a, l, t]) => frond(x, y, a + jig(), l, t)),
      stem([[0, -58], [6, -44], [20, -36], [36, -38], [48, -30], [50, -20], [60, -14]]), stem([[60, 34], [48, 40], [30, 42], [14, 36], [5, 30], [0, 34]]), stem([[5, 30], [6, 24], [4, 19]], 1.4), stem([[48, 40], [46, 50], [60, 58]], 1.6), stem([[20, -36], [12, -26], [0, -20]], 1.6),
    ]);
    const twin = (list) => list.flatMap(([lt, x, k]) => (x % 60 ? [x, -x] : [x]).map((v) => ({ lt, v, k, flip: v < 0 ? 1 : -1 }))), swap = r.odds(0.5);
    // 两只鸟脸对脸抢中间的草莓，或者背对背各偷一边的；背对背的中间开一朵大花
    const blooms = out ? [[10, 0, 1.75], [-26, 0, 1.3], [46, 0, 1.1], [-34, 60, 1.35]] : [[-22, 0, 1.7], [44, 0, 1.35], [20, 60, 1.15], [-34, 60, 1.35]], fruits = out ? [[up + 5, 56, 1.35], [36, 22, 1.3], [-8, 0, 1.3], [-44, 24, 1.3], [40, 60, 1.3]] : [[up + 5, swap ? 3.6 : 4.8, 1.35], [38, 24, 1.3], [-8, 60, 1.5], [-46, 24, 1.3], [44, 60, 1.3], ...(swap ? [[-2, 0, 1.2]] : [])];
    const set = range(many, (i) => [[twin(blooms), bloom, 11], [twin([[up, out ? 34 : 27, 1.32]]).map((b) => (out ? { ...b, flip: -b.flip } : b)), bird, 30], [twin(fruits), fruit, 7]].map(([l, pic, far]) => [l.map((f) => ({ ...f, at: local(f.lt, FRONT + i * step + f.v, far * f.k) })), pic]));
    const draw = (pal) => {
      const [dark, mid, pale] = byLight(pal), red = [214, 62, 44], ground = day ? mix(pale, WHITE, 0.25) : shade(dark, 0.62), tones = [ground, shade(mid, day ? 0.62 : 0.72), day ? mid : mix(mid, pale, 0.5), day ? mix(pale, WHITE, 0.65) : mix(pale, WHITE, 0.3), red, mix([186, 122, 76], pale, 0.15), day ? dark : shade(dark, 0.9)];
      return (p) => {
        const i = Math.floor(mod(p.lon - FRONT + step / 2, 360) / step), l = Math.abs(p.lat);
        if (l > 72) { const o = mod(p.lon, 30) - 15, w = 11 * Math.sin(((l - 72) / 12) * Math.PI) ** 0.6; return l > 84 ? red : Math.abs(o) < w * 0.25 ? tones[2] : Math.abs(o) < w ? tones[1] : ground; }
        if (l > 70.5) return tones[2];
        let c = half(Math.abs(gapOf(p.lon, FRONT + i * step)), p.lat, ground, tones);
        for (const k of [i, mod(i + 1, many), mod(i - 1, many)]) for (const [list, pic] of set[k]) for (const f of list) { const q = f.at(p); if (q) c = pic((q[0] * f.flip) / f.k, q[1] / f.k, c, tones); }
        return c;
      };
    };
    return sheet && [easel(sheet, draw, { rim: (pal) => shade(byLight(pal)[0], 0.5) })];
  } },
  { id: 'hakuzo', name: '白象', lat: 60, hues: [{ line: [200, 226, 214], tones: [[24, 70, 112], [72, 170, 178], [246, 240, 222]] }], make(r, lat) {
    const sheet = globe(lat), way = r.pick([1, -1]), cloth = r.pick([0, 1, 2]), petal = r.int(0, 3);
    // 头朝左：0 描边 1 身子 2 暗处 3 牙 4 红毯子 5 金边 6 花 7 叶
    const beast = sketch([
      { p: [[36, 10], [43, 2], [42, -12]], wide: 2.6, tone: 2 }, dot(42, -14, 2.4, 0),
      { p: [[-3, -10], [-2, -39], [9, -39], [10, -10]], tone: 0 }, { p: [[-2, -10], [-0.6, -37.6], [7.6, -37.6], [8.6, -10]], tone: 2 }, { p: [[8, -10], [9, -39], [18, -39], [20, -10]], tone: 0 }, { p: [[9.6, -10], [10.6, -37.6], [16.6, -37.6], [18, -10]], tone: 2 },
      { p: [[-36, 6], [-46, 3], [-53, 10], [-52, 22], [-45, 29], [-46, 37]], wide: 10, tone: 0 },
      { p: [[-20, 18], [-8, 25.5], [12, 27], [29, 22], [38, 9], [39, -10], [35.5, -39.4], [18.6, -39.4], [18, -22], [0, -22], [-3.4, -39.4], [-19.4, -39.4], [-18.6, -20], [-22, 0]], tone: 0 },
      { p: [[-19, 17], [-7, 24], [12, 25.5], [28, 20.6], [36.4, 8.4], [37.4, -10], [34, -38], [20, -38], [19.6, -20.4], [-1.4, -20.4], [-4.8, -38], [-18, -38], [-17, -20], [-20.4, 0]], tone: 1 },
      ...[-16, -11.4, -6.8, 22, 27, 32].map((x) => dot(x, -36.4, 1.5, 3)),
      { p: [[0, 27], [10, 27.6], [22, 25.6], [25, 4], [22, -9], [0, -9], [-2, 4]], tone: 5 }, { p: [[1.6, 25], [10, 25.6], [20.4, 23.6], [23, 4], [20.4, -6.6], [1.6, -6.6], [0, 4]], tone: 4 },
      ...[[6, 18], [16, 18], [11, 9], [5, 1], [17, 1]].flatMap(([x, y]) => [dot(x, y, 2.7, 5), dot(x, y, 1.2, 6)]),
      { p: [[-13, 30], [-26, 33], [-38, 25], [-41, 11], [-36, 0], [-24, -6], [-13, 2], [-10, 17]], tone: 0 }, { p: [[-14, 28.4], [-26, 31.4], [-36.6, 24], [-39.4, 11], [-35, 1.4], [-24, -4.4], [-14, 3], [-11.4, 17]], tone: 1 },
      { p: [[-34, 7], [-45.6, 3.4], [-52.6, 10], [-51.6, 22], [-45, 29], [-46, 36.4]], wide: 7, tone: 1 }, ...[[-44, 4], [-49.6, 7], [-52, 13], [-51.6, 19]].map(([x, y]) => dot(x, y, 0.9, 2)),
      { p: [[-34, 2], [-43, -4], [-50, -1]], wide: 4.4, tone: 0 }, { p: [[-34, 2], [-43, -4], [-49.4, -1.4]], wide: 2.4, tone: 3 },
      { p: [[-20, 27], [-9, 26], [-2, 15], [-5, 1], [-14, -3], [-21, 9]], tone: 0 }, { p: [[-19, 25.4], [-9.6, 24.4], [-3.8, 15], [-6.4, 2.6], [-13.6, -1], [-19.4, 9]], tone: 2 },
      dot(-31, 15, 2.2, 0), dot(-31.4, 15.4, 0.8, 1), { p: [[-35, 20], [-31, 20.6], [-27.6, 18.6]], wide: 1.3, tone: 2 },
    ]);
    // 大公鸡：若冲画得最多的就是它
    const cock = sketch([
      ...[[24, 34], [32, 28], [37, 18], [38, 6], [34, -4]].map(([x, y], i) => ({ p: [[8, 0], [16, 10 + (y - 6) * 0.4], [x - 4, y + 4], [x, y - 8]], wide: 4.6, tone: i % 2 ? 0 : 7 })),
      { p: [[-16, 12], [-10, 4], [2, 2], [14, 6], [16, -4], [8, -16], [-6, -19], [-18, -10], [-21, 0]], tone: 0 }, { p: [[-4, 0], [8, 1], [12, -6], [4, -12], [-6, -9]], tone: 5 }, { p: [[-2, -3], [9, -4]], wide: 1.4, tone: 4 }, { p: [[-3, -7], [7, -8]], wide: 1.4, tone: 4 },
      { p: [[-22, 26], [-14, 27], [-8, 14], [-6, 2], [-14, -4], [-22, 0], [-24, 12]], tone: 5 }, ...[-20, -15.6, -11].map((x) => ({ p: [[x + 1, 16], [x, 2]], wide: 1.2, tone: 4 })),
      { p: [[-25, 27], [-19, 31], [-13, 27], [-15, 19], [-22, 18]], tone: 1 }, { p: [[-26, 29], [-27, 35], [-23, 33], [-21, 38], [-18, 33.6], [-14, 36], [-13, 28], [-19, 30]], tone: 4 }, { p: [[-24, 21], [-26, 13], [-22, 12], [-20, 19]], tone: 4 }, { p: [[-25, 26], [-32, 23.4], [-24.6, 21.4]], tone: 5 }, dot(-20.6, 25.4, 1.5, 0),
      ...[-6, 3].flatMap((x) => [{ p: [[x, -17], [x - 1, -34]], wide: 2.4, tone: 5 }, { p: [[x - 7, -36], [x - 1, -34], [x + 5, -36]], wide: 2, tone: 5 }]),
    ]);
    const cast = [[beast, 0, 0.92, 0], [cock, 122, 1.05, 0], [beast, 238, 0.86, 1]].map(([pic, o, k, night]) => ({ pic, k, night, at: local(0, FRONT + 4 * way + o, 62 * k) }));
    const draw = (pal) => {
      const [dark, mid, pale] = byLight(pal), red = [206, 52, 44], gold = [240, 186, 72], rug = [red, mix(dark, [90, 40, 120], 0.5), mix(mid, [20, 110, 80], 0.6)][cloth];
      const day = [shade(dark, 0.45), mix(pale, WHITE, 0.4), mix(shade(pale, 0.76), mid, 0.18), mix(gold, WHITE, 0.55), rug, gold, WHITE, mix(dark, [20, 120, 90], 0.6)], dim = [shade(dark, 0.3), mix(dark, [70, 74, 88], 0.6), shade(dark, 0.62), pale, red, gold, WHITE, dark], sky = mix(mid, pale, 0.12), grass = mix(mix(mid, dark, 0.4), [60, 140, 70], 0.5), blooms = [red, pale, gold, mix(red, WHITE, 0.55)];
      return (p) => {
        // 若冲把画面打成八万多个小方格，一格一格填色，格子里再点一小块深的
        const col = Math.floor((p.col * 240) / p.of), even = (p.row % 2) + (p.col % 2), l = p.lat;
        let c;
        if (Math.abs(l) > 52) { // 上下两道织毯似的花边
          const b = Math.abs(l) - 52, x = mod(p.lon, 18) - 9, y = b - 10.5, d = Math.abs(x) * 0.9 + Math.abs(y);
          c = b < 1.5 || (b > 19.5 && b < 21) ? gold : b < 19.5 ? (d < 2.4 ? gold : d < 5.4 ? red : d < 7 ? pale : dark) : b < 33 ? (mod(Math.floor(p.lon / 22.5), 2) ? mid : dark) : gold;
        } else if (l < -36 + 2.4 * Math.sin(p.lon * RAD * 5)) { const g = mod(col * 7 + p.row * 13, 23), h = mod(Math.floor(col / 3) * 5 + Math.floor(p.row / 3) * 7, 11); c = h === petal ? (col % 3 === 1 && p.row % 3 === 1 ? gold : blooms[mod(Math.floor(col / 3), 4)]) : g < 5 ? shade(grass, 0.75) : grass; }
        else { // 天上飘着一团团的花
          const h = mod(Math.floor(col / 8) * 5 + Math.floor(p.row / 8) * 3, 7), x = (col % 8) - 3.5, y = (p.row % 8) - 3.5, d = Math.abs(x) + Math.abs(y); c = h === petal && l > 6 && d < 4 ? (d < 1.5 ? gold : blooms[mod(Math.floor(col / 8), 4)]) : sky;
        }
        for (const f of cast) { const q = f.at(p); if (q) c = f.pic((q[0] * way) / f.k, q[1] / f.k, c, f.night ? dim : day); }
        return shade(c, even === 0 ? 0.78 : even === 1 ? 0.96 : 1.04);
      };
    };
    return sheet && [easel(sheet, draw, { along: true, dim: 0.75 })];
  } },
  { id: 'boogie', name: '百老汇', lat: 15, hues: [{ line: [240, 220, 150], tones: [[34, 76, 176], [214, 48, 36], [250, 206, 40]] }], tight: 1.02, bare: true, make(r, lat) {
    // 六条街朝六个方向绕着恒星，街上一格一格的红灯黄灯蓝灯。每条街自己转，就是川流不息的车
    const axes = M.meshes.SOLIDS.icosa().points.filter((p) => p[1] > 1e-6 || (Math.abs(p[1]) < 1e-6 && p[0] > 0)).slice(0, 6), half = r.pick([4.5, 6]), ring = plain(M.bricks({ n: 12, lats: [-half - 1.5, half + 1.5], shift: 0, wide: 1, tall: 1 }), lat), gap = 0.42 / 6;
    const street = () => { const out = []; for (let i = 0; i < 240;) { const long = r.pick([3, 4, 5, 6, 8]), one = r.pick([1, 2, 2, 3]); for (let k = 0; k < long && i < 240; k++, i++) out.push(0); for (let k = 0; k < one && i < 240; k++, i++) out.push(r.pick([1, 2, 3, 1, 2])); } return out; };
    const roads = axes.map(() => ({ up: street(), down: street(), mid: range(24, () => (r.odds(0.4) ? r.int(1, 3) : 0)), turn: r.num(0, 6) }));
    const tint = (pal) => { const [dark, mid, pale] = byLight(pal), blue = pal.real || chosen(pal, dark) ? dark : mix(dark, [40, 60, 160], 0.2); return { yellow: pale, red: mid, blue, grey: [222, 224, 220] }; };
    const draw = (road) => (pal) => {
      const { yellow, red, blue, grey } = tint(pal), ink = [yellow, red, blue, grey];
      return (p) => {
        const l = Math.abs(p.lat), side = p.lat > 0 ? road.up : road.down;
        if (l < half - 3) { const b = road.mid[Math.floor(p.col / 10)], x = p.col % 10; return b && x > 1 && x < 8 ? ink[b === 3 ? 0 : b] : grey; }
        const t = side[p.col]; return t ? ink[t] : yellow;
      };
    };
    return ring && axes.map((a, i) => easel(ring, draw(roads[i]), { ratio: 1 - gap * i, rot: chain(lift(a), spin([0, 1, 0], r.num(0, 360))), rim: (pal) => shade(tint(pal).yellow, 0.55) }));
  } },
  { id: 'disque', name: '彩轮', lat: 75, hues: [{ line: [169, 176, 184], tones: [[255, 215, 0], [224, 58, 42], [0, 61, 165]] }], tight: 1.05, bare: true, make(r, lat) {
    // 一圈一圈正对着人，每圈在自己那一层，转得有快有慢，对比色一直在错开
    // 一层比一层小，从正面看过去却要一圈挨一圈：看着多大就倒推画在几度
    const sizes = [1, 0.94, 0.88, 0.82, 0.76, 0.7], seen = [1, 0.955, 0.8, 0.62, 0.42, 0.2], angle = (k, s) => Math.acos(Math.min(1, s / sizes[k])) / RAD, rot = chain(lift(at(0, FRONT)), spin([0, 1, 0], r.num(-4, 4) + r.num(-8, 8))), m = 24;
    // 冷暖对着放：红挨着绿，橙挨着蓝，黄挨着紫，中间夹黑白
    const pairs = [[[214, 44, 40], [30, 122, 84]], [[242, 126, 34], [34, 92, 192]], [[252, 204, 44], [88, 50, 150]], [[248, 240, 222], [24, 26, 42]]], first = r.int(0, 3), twist = range(9, () => r.int(0, 5));
    const colors = (p) => { const [dark, mid, pale] = byLight(p), own = [[mid, dark], [pale, shade(dark, 0.6)], [mix(mid, pale, 0.5), mix(dark, mid, 0.4)], [mix(pale, WHITE, 0.6), shade(dark, 0.4)]], all = p.real ? pairs : own; return (tone) => [...(tone === 'line' ? shade(dark, 0.5) : tone === 'sun' ? all[2][0] : all[tone >> 1][tone & 1]).map(Math.round), 255]; };
    const tone = (row, t) => { const q = Math.floor(mod(t * 4 + twist[row] / 6, 4)), a = (row + first) % 4, b = (a + 1 + (row % 2)) % 4; return [2 * a, 2 * b + 1, 2 * a + 1, 2 * b][q]; };
    const layers = sizes.map((ratio, k) => {
      const s = new Sheet(), g = k > 3 ? m / 2 : m, ring = (a, b, row) => range(g, (i) => s.face([at(a, (i * 360) / g), at(a, ((i + 1) * 360) / g), at(b, ((i + 1) * 360) / g), at(b, (i * 360) / g)], { color: tone(row, i / g), line: 'line', euler: [true, false, true, false] }));
      if (!k) { ring(-17, 0, 0); ring(0, 17, 1); }
      else if (k === 5) for (const v of [1, -1]) s.face(range(12, (i) => at(v * angle(k, 0.21), i * 30)), { color: 'sun', line: 'line', euler: true });
      else for (const v of [1, -1]) { const a = Math.max(3, angle(k, seen[k])), b = angle(k, seen[k + 1]), c = (a + b) / 2; if (k < 4) { ring(v * a, v * c, 2 * k); ring(v * c, v * b, 2 * k + 1); } else ring(v * a, v * b, 8); }
      return { ratio, rot, sheet: plain(s, lat), colors };
    });
    return layers.every((l) => l.sheet) && layers;
  } },
  { id: 'suprema', name: '至上', lat: 30, hues: [{ line: [60, 58, 66], tones: [[38, 74, 170], [206, 40, 36], [246, 194, 40]] }], tight: 1.15, bare: true, make(r, lat) {
    // 白球外面飘着几块颜色：一层挂几块，每层歪向一边，各转各的
    const lean = r.num(26, 44) * r.pick([1, -1]), face = [Math.cos(FRONT * RAD), 0, Math.sin(FRONT * RAD)], hues = [0, 1, 2, 3, 4].sort(() => r.next() - 0.5);
    const bar = (s, lon, lt, long, tall, tone) => { const k = Math.max(1, Math.ceil(long / 26)), lo = Math.max(-29, lt - tall / 2), hi = Math.min(29, lt + tall / 2); range(k, (i) => s.face([at(lo, lon + (long * i) / k), at(lo, lon + (long * (i + 1)) / k), at(hi, lon + (long * (i + 1)) / k), at(hi, lon + (long * i) / k)], { color: tone, line: tone, euler: [true, false, true, false] })); };
    // 正面先摆好一幅：一块大的压阵，长条、短条顺着同一个斜方向排，再有一条横着打断；背面随手挂几块。整幅从 left 往右排，压阵的那块正好在当中
    const left = FRONT - 9, plan = [[0, 8, 27, 23, 0], [-34, -18, 84, 8, 1], [-46, 21, 62, 9, 2], [-28, -4, 74, 4.6, 0], [22, -12, 22, 18, 3], [-52, 2, 36, 13, 4]].map(([x, y, w, h, t]) => [x + r.num(-14, 14), y + r.num(-3, 3), w * r.num(0.85, 1.15), h, t < 1 ? 0 : hues[t]]);
    const layers = plan.map(([x, y, w, h, t], i) => {
      const s = new Sheet(); bar(s, left + x, y, w, h, t);
      if (i % 2) bar(s, left + x + w * r.num(0.1, 0.5), y + (y > 0 ? -1 : 1) * (h / 2 + 9), w * 0.4, 4.6, r.int(0, 4));
      for (let lon = x + w + r.num(24, 50); lon < x + 300;) { const [a, b] = r.pick([[62, 5], [20, 20], [34, 9], [12, 12], [46, 7]]); bar(s, left + lon, r.num(-1, 1) * (27 - b / 2) * 0.8, a, b, r.int(0, 4)); lon += a + r.num(34, 80); }
      return { ratio: 1 - i * 0.085, rot: spin(face, lean + r.num(-4, 4) + (i === 3 ? 90 : 0)), sheet: plain(s, lat), colors: (p) => { const [dark, mid, pale] = byLight(p), all = p.real ? [[42, 40, 50], [206, 40, 36], [38, 74, 170], [246, 194, 40], [40, 122, 88]] : [shade(dark, 0.5), mid, dark, pale, mix(mid, dark, 0.5)]; return (k) => [...all[k].map(Math.round), 255]; } };
    });
    const white = lat >= 75 ? globe(lat) : plain(M.bricks({ n: 12, lats: M.flatRows(lat, Math.round(lat / 7.5)), shift: 0, wide: 1, tall: 1 }), lat);
    return layers.every((l) => l.sheet) && white && [{ ratio: 0.48, sheet: white, colors: () => (t) => (t === 'line' ? [206, 204, 196, 255] : [244, 242, 234, 255]) }, ...layers];
  } },
  { id: 'monet', name: '莫奈花园', lat: 60, hues: [{ line: [170, 200, 150], tones: [[18, 58, 62], [84, 146, 84], [222, 232, 160]] }], make(r, lat) {
    const n = noise(r), sheet = globe(lat), many = r.pick([2, 3]), span = 360 / many, high = r.num(33, 39), key = r.num(0, 50);
    // 桥是一道弓，从池子这边跨到那边；一圈有两三座
    const arc = (lon) => { const x = gapOf(lon, FRONT + Math.round(gapOf(lon, FRONT) / span) * span); return [x, high - 13 - 21 * (x / 52) ** 2]; };
    // 睡莲叶一片片平躺着，越往下离人越近、越大；花开在叶子上
    const pads = [9, 1, -9, -20, -33, -48, -64].flatMap((y, k) => { const wide = [6, 7.5, 9.5, 12, 15, 17, 20][k], m = Math.round((360 * Math.cos(y * RAD)) / (wide * 2.9)); return range(m, (i) => (r.odds(0.24) ? [] : [{ lat: y + r.num(-2.4, 2.4), lon: ((i + r.num(-0.22, 0.22) + (k % 2) / 2) * 360) / m, wide: wide * r.num(0.75, 1.2), tall: wide * r.num(0.27, 0.36), hue: r.num(0, 1), bloom: r.odds(0.62) ? r.pick([0, 0, 1, 2]) : -1, off: r.num(-0.4, 0.4) }])).flat(); }).map((q) => ({ ...q, at: local(q.lat, q.lon, q.wide + 4) }));
    const draw = (pal) => {
      const [dark, mid, pale] = byLight(pal), sky = mix(mix(dark, [120, 130, 220], 0.55), WHITE, 0.12), bridge = pal.real ? [104, 176, 178] : mix(pale, dark, 0.25), green = [shade(dark, 0.75), dark, mix(dark, mid, 0.6), mid, mix(mid, pale, 0.5), pale], petal = [[255, 150, 186], [255, 240, 236], [240, 84, 130]];
      return (p) => {
        const cos = Math.cos(p.lat * RAD), dab = n(p.x * 13, p.y * 13, p.z * 13), [x, y] = arc(p.lon);
        // 柳条：从头顶一丝一丝往下挂
        const hang = n(p.x / Math.max(0.2, cos) * 11, p.lat / 26 + key, (p.z / Math.max(0.2, cos)) * 11, 2), lump = n(p.x * 2.4, p.y * 2.4 + key, p.z * 2.4, 2);
        let c = ramp(green, 0.46 + 0.5 * hang + 0.42 * lump + 0.12 * dab);
        const bank = 14 + 3 * n(p.x * 4, 3, p.z * 4);
        if (p.lat < bank) {
          // 水里倒映着天和柳树，一笔一笔竖着抹
          const wave = n(p.x * 5, p.y * 1.6 + 9, p.z * 5, 2);
          c = ramp([shade(dark, 0.7), dark, mix(dark, mid, 0.45), sky, mix(sky, WHITE, 0.3)], 0.42 + 0.75 * wave + 0.2 * dab);
          for (const f of pads) {
            const q = f.at(p); if (!q) continue;
            const e = Math.hypot(q[0] / f.wide, q[1] / f.tall);
            if (e < 1 + 0.25 * dab) c = ramp([mix(dark, mid, 0.7), mid, mix(mid, pale, 0.45), mix(mid, sky, 0.5), pale], f.hue * 0.55 + 0.25 + 0.4 * dab - 0.12 * q[1] / f.tall);
            if (f.bloom >= 0) { const d = Math.hypot((q[0] - f.off * f.wide) / (f.wide * 0.33), (q[1] - f.tall * 0.55) / (f.wide * 0.25)); if (d < 1) c = d < 0.36 ? [255, 214, 96] : mix(petal[f.bloom], WHITE, 0.25 + dab * 0.5); }
          }
        }
        // 桥面一道，扶手两道，中间一根根立柱
        const h = p.lat - y, post = mod(x + 4, 8) * cos;
        if (Math.abs(x) < 60 && h > -3 && h < 13) {
          const lit = shade(bridge, 1 + 0.28 * dab);
          if (h < 0) c = shade(lit, h < -1.5 ? 0.42 : 0.72); else if (h < 1.5 || (h > 5.6 && h < 7.2) || h > 11) c = h > 11 ? mix(lit, WHITE, 0.25) : lit; else if (post < 1.6) c = shade(lit, 0.8);
        }
        return c;
      };
    };
    return sheet && [easel(sheet, draw, { along: true, dim: 0.75 })];
  } },
];
