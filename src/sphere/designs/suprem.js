// 马列维奇、至上主义和构成主义。能动的让它真动：跑马、自转的楼、一层层翻开的椭圆
import { add, at, chain, cross, lift, mul, RAD, slerp, spin, turn, unit } from '../vec.js';
import { byLight } from '../colors.js';
import { Sheet } from '../sheet.js';
import { plain, range } from '../kit.js';
import { cover, glow, local, mix, noise, paint, ramp, shade, stamp } from '../paint.js';
import { easel } from './canvas.js';

const FRONT = 124, WHITE = [255, 255, 255], mod = (a, n) => ((a % n) + n) % n, off = (a, b) => mod(a - b + 180, 360) - 180;
const ink = (c, a = 255) => [...c.map(Math.round), a];
const box = (s, a, b, x, y, color = 0, edge = 'line') => s.face([at(a, x), at(a, y), at(b, y), at(b, x)], { color, line: edge, euler: [true, false, true, false] });
/** 画布：竖线从正中间起 30 度一条，横线自己定，画上的直边、中缝能正好落在线上 */
function wall(lat, rows, slide = 0, m = 12) {
  const s = new Sheet(), top = Math.min(lat, 75), all = [...new Set([...rows.filter((y) => Math.abs(y) < top - 8), top, -top])].sort((a, b) => a - b);
  all.slice(1).forEach((y, k) => range(m, (i) => box(s, all[k], y, FRONT + slide + (i * 360) / m, FRONT + slide + ((i + 1) * 360) / m)));
  if (top === 75) for (const y of [75, -75]) s.face(range(m, (i) => at(y, FRONT + slide + (i * 360) / m)), { color: 0, line: 'line', euler: true });
  return plain(s, lat);
}
/** 有直边的图形（sketch 会把角磨圆，至上主义的角得是尖的）：一圈点 → 离边几度，里面是负的 */
const poly = (q) => (x, y) => { let near = 1e9, odd = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) { const [ax, ay] = q[j], [bx, by] = q[i], ux = bx - ax, uy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * ux + (y - ay) * uy) / (ux * ux + uy * uy || 1))); near = Math.min(near, Math.hypot(x - ax - ux * t, y - ay - uy * t)); if (ay > y !== by > y && x < ax + (ux * (y - ay)) / uy) odd = !odd; } return odd ? -near : near; };

export default [
  { id: 'sublack', name: '黑方块', lat: 60, hues: [{ line: [226, 222, 210], tones: [[24, 22, 24], [190, 84, 48], [240, 236, 224]] }, { line: [222, 220, 214], tones: [[30, 27, 26], [196, 146, 52], [236, 232, 224]] }], make(r, lat) {
    // 四面各挂一张：黑方块、黑圆、黑十字，还有一张白上白
    const n = noise(r), sheet = wall(lat, [-52, -30, 0, 30, 52]), way = r.pick([1, -1]), order = r.pick([[1, 2, 3], [2, 1, 3]]), white = r.num(10, 20) * way;
    const first = r.pick([0, 0, 1, 2]), face = (i) => FRONT + (i ? order.indexOf(i) + 1 : 0) * 90 * way - (first ? order.indexOf(first) + 1 : 0) * 90 * way, eye = range(4, (i) => (p) => [off(p.lon, face(i)), p.lat]), plate = range(4, (i) => local(0, face(i), 60));
    const seeds = range(34, () => [r.num(-33, 33), r.num(-33, 33)]), under = noise(r), key = r.num(0, 9);
    // 干裂的黑漆：离最近的两个点一样远的地方就是裂缝。回离缝多远
    const crack = (x, y) => { let a = null, b = null, da = 1e9, db = 1e9; for (const s of seeds) { const d = (x - s[0]) ** 2 + (y - s[1]) ** 2; if (d < da) { b = a; db = da; a = s; da = d; } else if (d < db) { b = s; db = d; } } return (db - da) / 2 / Math.hypot(a[0] - b[0], a[1] - b[1]); };
    const twist = (x, y, a) => { const c = Math.cos(a * RAD), s = Math.sin(a * RAD); return [x * c + y * s, y * c - x * s]; };
    const square = (x, y) => Math.max(Math.abs(x), Math.abs(y)) - 30, disc = (x, y) => Math.hypot(x - 4 * way, y - 2) - 27, plus = (x, y) => { const a = Math.abs(x), b = Math.abs(y); return Math.min(Math.max(a - 10, b - 31), Math.max(a - 31, b - 10)); }, tilt = (x, y) => { const [u, v] = twist(x - 5 * way, y - 5, white); return Math.max(Math.abs(u), Math.abs(v)) - 21; };
    const draw = (pal) => {
      const [black, warm, pale] = byLight(pal), deep = pal.real ? [[196, 62, 44], [214, 160, 70], warm, [204, 140, 60], [84, 124, 92], warm] : [warm, mix(warm, pale, 0.5), mix(warm, black, 0.4)], cool = pal.real ? [224, 229, 232] : mix(pale, black, 0.09);
      return (p) => {
        const brush = n(p.x * 9, p.y * 22, p.z * 9, 2);
        let c = shade(pale, 0.985 + 0.045 * brush);
        range(4, (kind) => {
          const q = (kind ? plate : eye)[kind](p); if (!q || Math.abs(q[0]) > 45) return;
          const [x, y] = q, d = [square, disc, plus, tilt][kind](x, y), k = cover(d);
          if (!k) return;
          if (kind === 3) { c = mix(c, d > -1.5 ? shade(cool, 0.9) : shade(cool, 1 + 0.03 * brush), k); return; }
          let b = shade(black, 1 + 0.35 * brush);
          // 裂缝里透出底下那幅彩色的画
          if (!kind && d < -1.6) { const g = crack(x + 2.4 * n(p.x * 6, p.y * 6, p.z * 6), y + 2.4 * n(p.x * 6 + 9, p.y * 6, p.z * 6)), t = under(p.x * 1.5 + key, p.y * 1.5, p.z * 1.5), lit = 0.42 + 0.9 * n(p.x * 5 + 4, p.y * 5, p.z * 5); if (g < 0.8 && lit > 0) b = mix(b, deep[mod(Math.floor(3 + 5 * t), deep.length)], Math.min(0.8, lit) * (g < 0.45 ? 1 : 0.3)); }
          c = mix(c, b, k);
        });
        return c;
      };
    };
    return sheet && [easel(sheet, draw, { along: true, dim: 0.93 })];
  } },
  { id: 'sucaval', name: '红骑兵', lat: 60, tight: 1.01, hues: [{ line: [40, 36, 44], tones: [[204, 40, 32], [38, 66, 128], [244, 236, 214]] }], make(r, lat) {
    // 天和马画在里面那颗球上，地是外面扣着的半个球：里面转得快，马就真的在地平线上跑
    const n = noise(r), ball = wall(lat, [-52, -26, 0, 26, 52]), low = Math.min(lat, 75), s = new Sheet(), rows = [0, -18, -36, -54, -low].filter((v, i, all) => v >= -low && all.indexOf(v) === i);
    rows.slice(1).forEach((y, k) => range(12, (i) => box(s, y, rows[k], FRONT + i * 30, FRONT + (i + 1) * 30)));
    if (low === 75) s.face(range(12, (i) => at(-75, FRONT + i * 30)), { color: 0, line: 'line', euler: true });
    const ground = plain(s, lat);
    // 一格 1.5 度，三种跑姿，十二个人分三队
    const HORSES = [
      ['......##......', '......##......', '.....####.....', '.....###..##..', '#....########.', '.##.#######.#.', '..########....', '.#########....', '##.......##...', '#..........##.'],
      ['......##......', '......##......', '.....####.....', '.....###..##..', '.#...########.', '.##.#######.#.', '..########....', '..########....', '...##..##.....', '....#.#.......'],
      ['......##......', '......##......', '.....####.....', '.....###..##..', '##...########.', '..#########.#.', '..########....', '..########....', '.##.....##....', '.#.....#......'],
    ].map((b) => ({ w: 14, h: 10, at: (x, y) => (b[y]?.[x] === '#' ? [255, 255, 255, 255] : null) }));
    const gap = r.num(21.5, 23), riders = range(3, (g) => range(4, (i) => stamp(HORSES[(i * 2 + g) % 3], { lat: 7.5, lon: FRONT - 34 + i * gap + g * 120, height: 15 }))).flat();
    // 田垄：越靠近地平线越窄
    const bars = (() => { const out = []; for (let y = 0, k = 0; y > -90; k++) { const h = 1.5 * Math.max(1, Math.round(1 + k * 0.55 + r.num(-0.6, 0.9))); out.push([y, y - h]); y -= h; } return out; })();
    const deck = [0]; while (deck.length < 40) { const v = r.int(0, 7); if (!deck.slice(-3).includes(v)) deck.push(v); }
    const look = (pal) => { const [dark, mid, pale] = byLight(pal); return pal.real ? { all: [[26, 24, 30], pale, mid, dark, [236, 178, 40], [52, 120, 74], [230, 110, 40], [120, 160, 196]], high: [104, 158, 196], red: mid, pale } : { all: [shade(dark, 0.4), pale, mid, dark, mix(mid, pale, 0.5), mix(dark, mid, 0.5), mix(dark, pale, 0.4), shade(mid, 0.6)], high: mix(dark, pale, 0.45), red: mid, pale }; };
    const land = (pal) => { const { all } = look(pal); return (p) => { const k = bars.findIndex(([a, b]) => p.lat <= a && p.lat > b); return shade(all[deck[k < 0 ? 39 : k]], 1 + 0.07 * n(p.x * 8, p.y * 26, p.z * 8, 2)); }; };
    const sky = (pal) => { const { high, red, pale } = look(pal); return (p) => { for (const h of riders) if (h(p)) return red; return ramp([mix(pale, WHITE, 0.3), pale, mix(pale, high, 0.55), high], Math.max(0, p.lat) / 80 + 0.05 * n(p.x * 5, p.y * 14, p.z * 5, 2)); }; };
    return ball && ground && [easel(ball, sky, { ratio: 0.93, rim: (pal) => shade(byLight(pal)[2], 0.97) }), easel(ground, land, { rim: (pal) => shade(byLight(pal)[0], 0.5) })];
  } },
  { id: 'susport', name: '彩衣人', lat: 60, hues: [{ line: [60, 56, 60], tones: [[206, 44, 34], [34, 66, 136], [246, 242, 232]] }], make(r, lat) {
    // 八个人站成一圈，一人占两格，正中间那条线左右两边穿得不一样
    const n = noise(r), sheet = wall(lat, [-60, -41, -16, 12, 38, 60], 0, 16);
    const half = [ // 右半边：头、脖子、上身、袖子、手、裤子、袜子、鞋
      [[0, 46], [3, 45.4], [5.4, 42.4], [6.2, 38], [5.4, 33.6], [3, 30.6], [0, 30]], [[0, 31], [2.4, 31], [2.6, 27], [0, 27]], [[0, 28], [4, 28], [12, 25], [12, 14], [9, 1], [0, 1]], [[12, 25], [15.6, 21], [17.4, 11], [13.4, 10], [11.4, 17]], [[13.4, 10], [17.4, 11], [19, 0], [18, -5], [15.4, -4], [14.8, 0]],
      [[0, 2], [9.2, 2], [11, -16], [2.4, -16], [1, -4], [0, -4]], [[2.4, -16], [11, -16], [10.6, -36], [4, -36]], [[4, -36], [10.6, -36], [15, -39], [15, -41], [4, -41]],
    ].map((q) => q.map(([x, y]) => [x, y * 0.95 - 2.4])).map(poly);
    const suit = () => { const out = []; for (let i = 0; i < 8; i++) for (const v of [0, 1]) { for (let t = 0; t < 30; t++) { const c = i === 1 ? out[v] : r.int(0, 6); if (i === 1 || (c !== out[2 * i + v - 2] && c !== (v ? out[2 * i] : -1) && !(c === 6 && (i === 0 || i === 4 ? v : i !== 4)) && !(i === 3 && c === out[4 + v]) && !(i === 5 && c === out[4 + v]))) { out.push(c); break; } if (t === 29) out.push(r.int(0, 5)); } } return out; };
    const team = range(8, suit), deck = [r.int(0, 5)]; while (deck.length < 9) { const v = r.int(0, 6); if (!deck.slice(-2).includes(v)) deck.push(v); }
    const wide = range(9, (i) => 1.5 * r.int(2, 5)), edge = wide.reduce((a, w) => [...a, a.at(-1) - w], [-40.5]);
    const look = (pal) => { const [dark, mid, pale] = byLight(pal); return pal.real ? [[28, 26, 32], mid, dark, [240, 188, 44], [48, 128, 82], [226, 112, 44], pale] : [shade(dark, 0.45), mid, dark, mix(mid, pale, 0.5), mix(dark, mid, 0.5), mix(dark, pale, 0.45), pale]; };
    const draw = (pal) => { const all = look(pal), ground = all[6]; return (p) => {
      const g = 1 + 0.06 * n(p.x * 8, p.y * 20, p.z * 8, 2), i = Math.round(mod(p.lon - FRONT, 360) / 45) % 8, x = off(p.lon, FRONT + i * 45) * Math.cos(p.lat * RAD), e = edge.findIndex((y) => p.lat > y);
      let c = e === 0 ? ground : all[deck[e < 0 ? 8 : e - 1]];
      half.forEach((d, j) => { const q = cover(d(Math.abs(x), p.lat)); if (q) c = mix(c, all[team[i][2 * j + (x > 0 ? 1 : 0)]], q); });
      return shade(c, g);
    }; };
    return sheet && [easel(sheet, draw, { along: true, dim: 0.9 })];
  } },
  { id: 'suwood', name: '伐木者', lat: 60, hues: [{ line: [40, 38, 48], tones: [[214, 74, 34], [42, 54, 84], [240, 206, 120]] }], make(r, lat) {
    // 人和木头都是一样的圆筒：每根筒横着一道从暗到亮再到暗，像铁皮。满球是垛好的木头，一垛横着、一垛只露出锯口
    const n = noise(r), sheet = wall(lat, [-52, -26, 0, 26, 52]), flip = r.pick([1, -1]), eye = local(-4, FRONT), coat = r.pick([[4, 0, 2], [3, 0, 2], [4, 2, 0], [0, 4, 2]]);
    // 一根筒：离边几度（外面 1.4 度是黑边，把人从木头堆里剥出来）、横着走到几成、第几色、锯口
    const tube = (a, b, wa, wb, tone, cap = 0) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; return (x, y) => { const s = (x - a[0]) * u[0] + (y - a[1]) * u[1], t = (y - a[1]) * u[0] - (x - a[0]) * u[1]; if (cap) { const e = Math.hypot((s - l) / 0.42, t) - wb; if (e < 1.4) return [e, 0, tone, e < 0 ? 1 + e / wb : 1]; } if (s < -1.4 || s > l + 1.4) return null; const w = wa + ((wb - wa) * Math.max(0, Math.min(l, s))) / l, d = Math.max(Math.abs(t) - w, -s, s - l); return d > 1.4 ? null : [d, t / w, tone, null]; }; };
    // 0 红 1 蓝黑 2 黄 3 白 4 橙 5 灰绿。两只胳膊举过头，斧子横在头顶
    const man = [
      tube([-6, -16], [-15, -40], 9.5, 7, 2), tube([6, -16], [15, -40], 9.5, 7, 2), tube([-12, -42], [-27, -44], 5.6, 4.6, 0, 1), tube([12, -42], [27, -44], 5.6, 4.6, 0, 1),
      tube([0, -19], [0, 20], 12, 18, coat[0]), tube([-12.6, -7], [12.6, -7], 3, 3, coat[0] === 3 ? 0 : 3), tube([0, 18], [0, 27], 5.4, 5.4, 0), tube([0, 23], [0, 36], 5, 9, 2), tube([0, 36], [0, 45], 10, 6.4, 0, 1),
      tube([-17, 15], [-31, 31], 8.4, 6.4, coat[1]), tube([17, 15], [31, 31], 8.4, 6.4, coat[1]), tube([-30, 30], [-13, 50], 6.6, 4.6, coat[2]), tube([30, 30], [13, 50], 6.6, 4.6, coat[2]),
      tube([-26, 52], [34, 52], 2.2, 2.2, 3), tube([30, 55], [41, 38], 3.4, 10, 3), tube([-15, 52], [-8, 52], 4.4, 4.4, 4), tube([8, 52], [15, 52], 4.4, 4.4, 4),
    ];
    const T = 150 / 8, rows = range(8, (k) => { const y = -75 + k * T, m = Math.max(4, Math.round(19 * Math.cos((y + T / 2) * RAD))), logs = []; for (let i = 0; i < m;) { if (r.odds(0.34)) logs.push({ end: true, from: i++, long: 1, tone: 2 }); else { const long = r.int(3, 6); logs.push({ from: i, long, tone: r.pick([1, 5, 1, 5, 3]), way: r.pick([1, -1]) }); i += long; } } return { y, m, turn: r.num(0, 360), logs }; });
    const draw = (pal) => {
      const [dark, mid, pale] = byLight(pal), all = pal.real ? [mid, dark, pale, [236, 232, 220], [232, 132, 42], [96, 124, 120]] : [mid, dark, pale, mix(pale, WHITE, 0.6), mix(mid, pale, 0.45), mix(dark, pale, 0.35)], black = shade(dark, 0.4);
      const tin = (tone, t) => { const c = all[tone]; return ramp([black, mix(c, black, 0.35), c, mix(c, WHITE, 0.75), mix(c, WHITE, 0.2), c, mix(c, black, 0.6)], (t + 1) / 2); }, saw = (tone, e) => (e > 0.8 ? mix(all[tone], black, 0.55) : e > 0.72 ? black : mix(mix(all[tone], WHITE, 0.55), all[tone], e));
      return (p) => {
        const g = 1 + 0.05 * n(p.x * 14, p.y * 14, p.z * 14), row = rows[Math.max(0, Math.min(7, Math.floor((p.lat + 75) / T)))], u = (mod(p.lon - row.turn, 360) * row.m) / 360, one = row.logs.find((k) => u >= k.from && u < k.from + k.long) ?? row.logs.at(-1), v = (p.lat - row.y - T / 2) / (T / 2), wide = (360 / row.m) * Math.cos(p.lat * RAD);
        let c = black;
        if (Math.abs(p.lat) > 75) c = tin(1, 0.4);
        else if (one.end) { const e = Math.hypot((u - one.from - 0.5) * wide, (v * T) / 2) / (T / 2 - 0.4); if (e < 1) c = saw(2, e); }
        else { const s = (one.way > 0 ? one.from + one.long - u : u - one.from) * wide, e = Math.hypot((s - 4) / 3.8, v); if (e < 0.97) c = saw(3, e); else if (s > 4) c = tin(one.tone, -v * 0.98); }
        const q = eye(p), x = q[0] * flip, y = q[1]; if (Math.hypot(x, y) < 75) for (const f of man) { const h = f(x, y); if (h) { const [d, t, tone, e] = h; c = d > 0 ? black : e != null ? saw(tone, e) : tin(tone, t * flip); } }
        return shade(c, g);
      };
    };
    return sheet && [easel(sheet, draw, { along: true, dim: 0.7 })];
  } },
  { id: 'sutatlin', name: '斜铁塔', lat: 75, tight: 1.02, bare: true, hues: [{ line: [232, 104, 84], tones: [[190, 36, 32], [238, 238, 232], [92, 108, 124]] }, { line: [222, 186, 138], tones: [[176, 124, 72], [242, 234, 214], [92, 70, 56]] }], make(r, lat) {
    // 歪着的铁架子，两条坡道一圈圈往上收；里面吊着玻璃房，方的、三角的、圆的。整座塔一根斜轴，每层照自己的快慢转，正是塔特林想要的
    const full = lat > 80, way = r.pick([1, -1]), lean = spin(at(0, FRONT), r.num(14, 22) * r.pick([1, -1])), radii = [0.44, 0.53, 0.62, 0.71, 0.8, 0.89, 0.98], foot = r.num(0.64, 0.7), z0 = -0.72, tip = full ? 0.14 : 0.22, z1 = full ? 0.97 : 0.8, X = (z) => foot + ((tip - foot) * (z - z0)) / (z1 - z0), L = radii.map(() => new Sheet()), off0 = r.num(24, 50);
    // 塔身和每一层球面交在多高的地方：一层交两回，肚子底下一回、头上一回
    const spots = radii.flatMap((R, k) => [-1, 1].flatMap((v) => { let z = null; for (let h = 0.06; h < 1; h += 0.004) if (v * h > z0 - 0.03 && v * h < z1 + 0.03 && Math.abs(Math.hypot(X(v * h), h) - R) < 0.006) z = v * h; return z == null ? [] : [{ k, R, z }]; })).sort((a, b) => a.z - b.z);
    spots.forEach(({ k, R, z }, i) => {
      const y = (h) => Math.asin(Math.max(-1, Math.min(1, h / R))) / RAD, lo0 = y((z + (spots[i - 1]?.z ?? z - 0.12)) / 2), hi = Math.min(full ? 83 : lat, z > 0 && k < 3 ? 63 : 90, y((z + (spots[i + 1]?.z ?? z + 0.12)) / 2)), lo = Math.min(lo0, hi - 9.4), h = hi - lo, w = h > 13 ? Math.min(6, (h - 4.4) / 2) : h / 2, s = L[k], m = hi > 78 ? 6 : hi > 62 ? 8 : 16, x = (a, j) => way * (((a * m) / 2 + j) * 360) / m + i * off0 * way;
      for (const a of [0, 1]) for (let j = 0; j < m / 2; j++) {
        const e = [j, j + 1].map((q) => lo + ((h - w) * 2 * q) / m); s.face([at(e[0], x(a, j)), at(e[0] + w, x(a, j)), at(e[1] + w, x(a, j + 1)), at(e[1], x(a, j + 1))], { color: 0, line: 'line' });
        if (j && e[0] - lo > 4.3) s.line(s.node(at(e[0], x(a, j))), s.node(at(lo, x(a, j)))); if (j && hi - e[0] - w > 4.3) s.line(s.node(at(e[0] + w, x(a, j))), s.node(at(hi, x(a, j))));
      }
    });
    // 玻璃房：一层一块楼板
    for (const [k, y, m] of [[1, -67.5, 4], [2, -67.5, 4], [3, -67.5, 4], [0, 67.5, full ? 3 : 5], [1, 67.5, full ? 3 : 5], [2, 68, 8]]) L[k].face(range(m, (i) => at(y, (i * 360) / m + 20)), { color: 1, line: 'glass' });
    const sheets = L.map((s) => plain(s, lat));
    return sheets.every(Boolean) && sheets.map((sheet, k) => ({ ratio: radii[k], rot: lean, sheet, colors: (p) => { const [dark, mid, pale] = byLight(p); return (t) => ink(t === 1 ? pale : t === 'glass' ? mix(pale, dark, 0.5) : t === 'line' ? p.line : p.tones[0]); } }));
  } },
  { id: 'suoval', name: '剪开的椭圆', lat: 60, tight: 1.02, bare: true, hues: [{ line: [226, 228, 230], tones: [[158, 166, 176], [206, 164, 112], [104, 84, 66]] }, { line: [240, 226, 200], tones: [[214, 178, 126], [178, 134, 84], [92, 66, 44]] }], make(r, lat) {
    // 一片板子剪成一圈套一圈，拉开就立起来：每一圈都过同一根斜轴，各转各的，看上去是一圈圈忽胖忽瘦的椭圆
    const many = r.pick([7, 8]), half = r.num(4, 5), up = Math.min(90, lat - half - 0.8), step = r.num(17, 27) * r.pick([1, -1]), first = r.num(0, 180), rot = spin([Math.cos(FRONT * RAD), 0, Math.sin(FRONT * RAD)], r.num(35, 58) * r.pick([1, -1]));
    const layers = range(many, (k) => {
      const s = new Sheet(), tilt = up * RAD, N = 24, P = (j, v) => { const t = (j * 2 * Math.PI) / N, c = [Math.cos(t), Math.sin(t) * Math.sin(tilt), Math.sin(t) * Math.cos(tilt)], q = [0, Math.cos(tilt), -Math.sin(tilt)]; return unit(add(mul(c, Math.cos(v * RAD)), mul(q, Math.sin(v * RAD)))); };
      range(N, (j) => s.face([P(j, -half), P(j + 1, -half), P(j + 1, half), P(j, half)], { color: k % 2, line: 'line' }));
      return { ratio: 1 - k * 0.085, rot: chain(rot, spin([0, 1, 0], first + k * step)), sheet: plain(s, lat) };
    });
    return layers.every((l) => l.sheet) && layers;
  } },
  { id: 'susun', name: '战胜太阳', lat: 75, tight: 1.05, bare: true, hues: [{ line: [120, 116, 110], tones: [[26, 25, 28], [246, 242, 230], [142, 140, 138]] }], make(r, lat) {
    // 外面一只方箱子，每面往里收成一扇方窗，窗子斜着涂黑一半；中间一只铁笼子；太阳被关在最里面
    const cube = [[1, 0, 0], [0, 0, 1], [-1, 0, 0], [0, 0, -1], [0, 1, 0], [0, -1, 0]], nod = chain(spin([Math.sin(FRONT * RAD), 0, -Math.cos(FRONT * RAD)], r.num(-2, 2)), spin([0, 1, 0], -FRONT + r.num(-10, 10))), way = r.pick([0, 1]), alike = r.odds(0.5), inset = r.num(0.306, 0.335);
    const faces = (draw, q = [0, 0, 0, 1]) => { const s = new Sheet(); cube.forEach((f, i) => { const a = i > 3 ? [1, 0, 0] : [0, 1, 0], b = cross(a, f), P = (x, y) => unit(add(f, add(mul(a, y), mul(b, x)))); draw({ face: (v, o) => s.face(v.map((p) => turn(q, p)), o), fan: (v, o) => s.fan(v.map((p) => turn(q, p)), o), line: (u, v) => s.line(s.node(u), s.node(v), { color: 'line' }) }, P, i, f); }); return plain(s, lat); }, C = [[1, 1], [-1, 1], [-1, -1], [1, -1]], half = (a, b) => slerp(a, b, 0.5);
    // 天花板、左墙、地板、右墙，像从正面看进一间屋子。上下两面的窗正好对着，转轴从开着的那半边穿过去：节点都离极点 15 度开外
    const top = r.int(0, 3), open = slerp([0, 1, 0], unit([C[(top + 3) % 4][1], 1, C[(top + 3) % 4][0]]), 0.29), back = lift(open).map((v, i) => (i < 3 ? -v : v)), crate = faces((s, P, i, f) => {
      const c = C.map(([x, y]) => P(x, y)), d = c.map((v) => slerp(v, f, inset)), g = i === 4 ? top : i === 5 ? [1, 0, 3, 2][top] : (way + (alike ? 0 : i)) % 2, e = [d[g], d[(g + 1) % 4], d[(g + 2) % 4]];
      range(4, (j) => { const q = (j + 1) % 4, m = half(d[j], d[q]), u = slerp(c[j], c[q], 1 / 3), v = slerp(c[j], c[q], 2 / 3); for (const pts of [[c[j], u, m, d[j]], [u, v, m], [v, c[q], d[q], m]]) s.face(pts, { color: j, line: 'line' }); });
      s.fan([e[0], half(e[0], e[1]), e[1], half(e[1], e[2]), e[2], half(e[2], e[0])], { color: 4, line: 'line' });
    }, back), t = Math.tan(r.num(15, 19) * RAD), bars = faces((s, P) => { for (const x of [-1, -t, t, 1]) for (const [a, b] of [[-1, -t], [-t, t], [t, 1]]) { s.line(P(x, a), P(x, b)); s.line(P(a, x), P(b, x)); } });
    const tint = (p) => { const [dark, mid, pale] = byLight(p), all = [mix(mid, pale, 0.72), mid, pale, mix(mid, dark, 0.35), dark]; return (t) => ink(t === 'line' ? shade(dark, 0.8) : all[t]); }, hot = (p) => (p.real ? [250, 204, 72] : byLight(p)[2]), n = noise(r), ball = wall(lat, [-50, -25, 0, 25, 50]);
    return crate && bars && ball && [{ ratio: 0.68, sheet: ball, cells: (p) => paint((q) => glow(mix(hot(p), WHITE, 0.16 + 0.4 * n(q.x * 5, q.y * 5, q.z * 5, 3)))), colors: (p) => () => ink(hot(p)) }, { ratio: 0.84, rot: chain(spin([r.num(-0.3, 0.3), 1, r.num(-0.3, 0.3)], r.num(15, 40)), nod), sheet: bars, colors: tint }, { ratio: 1, rot: chain(nod, lift(open)), sheet: crate, colors: tint }];
  } },
  { id: 'sustripe', name: '一道绿光', lat: 60, tight: 1.05, hues: [{ line: [200, 206, 190], tones: [[24, 116, 74], [96, 186, 128], [244, 240, 226]] }], make(r, lat) {
    // 一颗白球，竖着开一道缝，里面是一颗发绿光的球：怎么转，缝里永远是那一道绿
    const n = noise(r), top = Math.min(lat, 75), many = r.pick([2, 2, 3]), s = new Sheet(), wide = many > 2 ? r.num(5, 7.5) : r.num(6, 12), tilt = spin(at(0, FRONT), r.num(-14, 14)), rows = [-75, -50, -25, 0, 25, 50, 75].map((y) => Math.max(-top, Math.min(top, y))).filter((v, i, a) => a.indexOf(v) === i), cut = (y) => Math.min(40, wide / Math.cos(y * RAD)), m = many > 2 ? 4 : 6;
    range(many, (g) => rows.slice(1).forEach((b, k) => { const a = rows[k], X = (y, i) => FRONT + (g * 360) / many + cut(y) + ((360 / many - 2 * cut(y)) * i) / m; range(m, (i) => s.face([at(a, X(a, i)), at(a, X(a, i + 1)), at(b, X(b, i + 1)), at(b, X(b, i))], { color: 0, line: 'line', euler: [true, false, true, false] })); }));
    const sheet = plain(s, lat), ball = wall(lat, [-50, -25, 0, 25, 50]);
    const skin = (pal) => { const [dark, mid, pale] = byLight(pal); return (p) => { const o = mod(p.lon - FRONT, 360 / many), d = Math.min(o, 360 / many - o) * Math.cos(p.lat * RAD) - wide, g = n(p.x * 7, p.y * 3, p.z * 7, 3); return mix(shade(pale, 0.985 + 0.05 * g), mid, 0.55 * Math.exp(-Math.max(0, d) / (3.4 + 2.5 * g))); }; };
    const lamp = (pal) => { const [dark, mid] = byLight(pal); return (p) => glow(mix(dark, mid, 0.35 + 0.6 * n(p.x * 9, p.y * 1.4, p.z * 9, 3))); };
    return sheet && ball && [easel(ball, lamp, { ratio: 0.9, rot: tilt, along: true, dim: 0.9 }), easel(sheet, skin, { rot: tilt, along: true, dim: 0.95 })];
  } },
  { id: 'suproun', name: '太空积木', lat: 30, tight: 1.08, bare: true, hues: [{ line: [70, 66, 64], tones: [[34, 33, 36], [146, 142, 134], [238, 230, 210]] }, { line: [80, 66, 56], tones: [[38, 34, 34], [168, 132, 96], [232, 224, 206]] }], make(r, lat) {
    // 太空里的梁、环和方块：三个面三种深浅，看着是实心的，走到边上才知道是一层皮。没有上下左右，每根梁顺着自己的方向滑
    const f = at(0, FRONT), P = (x, y) => at(y, FRONT + x), way = r.pick([1, -1]);
    const strip = (s, x0, x1, y0, y1, lean, color) => { const n = Math.max(1, Math.ceil((x1 - x0) / 26)), X = (i) => x0 + ((x1 - x0) * i) / n; range(n, (i) => s.face([P(X(i), y0), P(X(i + 1), y0), P(X(i + 1) + lean, y1), P(X(i) + lean, y1)], { color, line: 'line' })); };
    const beam = (s, x, y, long, h, d) => { strip(s, x, x + long, y - h, y, 0, 'side'); strip(s, x, x + long, y, y + d, d, 'top'); s.face([P(x + long, y - h), P(x + long + d, y - h + d), P(x + long + d, y + d), P(x + long, y)], { color: 'end', line: 'line' }); };
    const block = (s, x, y, a) => { const c = Math.cos(30 * RAD) * a, h = a / 2; s.face([P(x, y), P(x + c, y + h), P(x, y + a), P(x - c, y + h)], { color: 'top', line: 'line' }); s.face([P(x, y), P(x - c, y + h), P(x - c, y - h), P(x, y - a)], { color: 'side', line: 'line' }); s.face([P(x, y), P(x, y - a), P(x + c, y - h), P(x + c, y + h)], { color: 'end', line: 'line' }); };
    const hoop = (s, x, y, a, b, cut) => range(12, (i) => { const o = (j, q) => P(x + q * Math.cos((j * 30 + cut) * RAD), y + q * Math.sin((j * 30 + cut) * RAD)); s.face([o(i, a), o(i, b), o(i + 1, b), o(i + 1, a)], { color: i < 6 ? 'top' : 'grey', line: 'line' }); });
    // 每层自己一根轴，东西都摆在它的腰上：正面一件大的，绕过去还有几件
    const lean = r.num(24, 38) * way, big = r.num(20, 25), at0 = r.num(-26, -2), j = (a, b) => r.num(a, b), spot = r.pick([0, 1, 2]);
    const back = (s, from) => { for (let x = from; x < 268;) { const k = r.int(0, 4); if (!k) { const l = j(44, 78); beam(s, x, j(-6, 6), l, j(4.6, 7), j(4.6, 7)); x += l; } else if (k === 1) { block(s, x + 13, j(-6, 6), j(10, 14)); x += 26; } else if (k === 2) { hoop(s, x + 18, 0, 11, 18, j(0, 30)); x += 36; } else if (k === 3) { const h = j(6, 12); strip(s, x, x + j(16, 46), -h, h, 0, r.pick(['top', 'end'])); x += 46; } else { strip(s, x, x + 12, -6, 6, 0, 'red'); x += 12; } x += j(22, 48); } };
    const plan = [
      [lean, (s) => { beam(s, -66 + j(-8, 8), j(-5, 2), j(88, 112), j(5, 7), j(5, 7)); back(s, 74); }],
      [-lean * 0.4, (s) => { hoop(s, at0, 0, big - 7.5, big, j(0, 30)); back(s, 52); }],
      [lean - 90, (s) => { beam(s, -34 + j(-8, 8), j(-14, -4), j(46, 64), j(6, 9), 5); back(s, 58); }],
      [lean, (s) => { strip(s, -10 + j(-6, 6), j(34, 50), -22, -7, 0, 'end'); back(s, 76); }],
      [-lean, (s) => { block(s, [20, 26, -4][spot] * way + j(-4, 4), [6, -6, 12][spot], j(13, 16)); back(s, 60); }],
      [lean + 60, (s) => { beam(s, -58, j(-16, -10), j(76, 96), 4.6, 4.6); strip(s, -36, -16, 6, 24, 0, 'red'); back(s, 64); }],
      [8 * way, (s) => { strip(s, -40, j(16, 34), 0, 14, 0, 'top'); back(s, 58); }],
    ];
    const tint = (p) => { const [dark, mid, pale] = byLight(p), all = { top: pale, side: mid, end: dark, grey: mix(mid, pale, 0.5), red: p.real ? [196, 54, 40] : mix(mid, pale, 0.25), line: shade(dark, 0.9) }; return (t) => ink(all[t]); };
    const order = r.pick([[0, 1, 2, 3, 4, 5, 6], [1, 0, 2, 4, 3, 5, 6], [2, 1, 0, 4, 3, 5, 6], [0, 2, 3, 4, 1, 6, 5]]), layers = plan.map(([o, draw], k) => { const s = new Sheet(); draw(s); return { ratio: 1 - 0.075 * order[k], rot: spin(f, o), sheet: plain(s, lat), colors: tint }; });
    return layers.every((l) => l.sheet) && layers;
  } },
  { id: 'sudark', name: '黑上黑', lat: 60, hues: [{ line: [70, 64, 60], tones: [[20, 19, 21], [84, 72, 62], [186, 176, 162]] }, { line: [66, 68, 70], tones: [[18, 19, 21], [72, 76, 78], [178, 182, 180]] }], make(r, lat) {
    // 全是黑：圆压着圆，只靠每个圆一侧刮出来的那弯亮边分得开，像一颗颗正在被遮住的星球
    const n = noise(r), sheet = wall(lat, [-50, -25, 0, 25, 50], 15), way = r.pick([1, -1]), many = 3;
    const discs = range(many, (g) => { const a = r.num(20, 70) * way + (g ? r.num(-90, 90) : 0), big = r.num(38, 44), list = [[0, 0, big, a, 1]]; let [x, y, q, o] = [0, 0, big, a]; for (let k = 0; k < 4; k++) { const next = q * r.num(0.62, 0.76), turn = o + r.pick([150, 180, 205]) * way, go = (q - next) * r.num(0.35, 0.98); x += Math.cos(turn * RAD) * go; y += Math.sin(turn * RAD) * go; list.push([x, y, next, turn, 0.75 + 0.4 * r.next()]); q = next; o = turn + 180 + r.num(-40, 40); } return { at: local(r.num(-4, 4), FRONT + g * 120 + (g ? r.num(-8, 8) : 0), 75), list }; });
    const draw = (pal) => {
      const [dark, mid, pale] = byLight(pal), pitch = shade(dark, 0.7);
      return (p) => {
        const g = n(p.x * 20, p.y * 20, p.z * 20), s = n(p.x * 4, p.y * 15, p.z * 4, 2);
        let c = shade(dark, 0.95 + 0.35 * s + 0.2 * g);
        for (const { at: to, list } of discs) { const q = to(p); if (!q) continue; for (const [x, y, big, a, lit] of list) { const u = q[0] - x, v = q[1] - y, d = Math.hypot(u, v), k = cover(d - big); if (!k) continue; const side = (u * Math.cos(a * RAD) + v * Math.sin(a * RAD)) / big, t = Math.max(0, side) ** 1.5 * Math.max(0, 1 - (big - d) / (big * 0.6)) ** 1.6 * lit; c = mix(c, ramp([shade(pitch, 1 + 0.3 * g), mid, pale], t * (1 + 0.35 * g)), k); } }
        return c;
      };
    };
    return sheet && [easel(sheet, draw, { along: true, dim: 0.85 })];
  } },
];
