// 节日、吃的、玩的
import { RAD, at, latOf, lift, lonOf } from '../vec.js';
import * as M from '../motifs.js';
import { baseOf, byLight, chosen, light } from '../colors.js';
import { Sheet } from '../sheet.js';
import { plain, range } from '../kit.js';
import { cells, glow, local, mix, noise, paint, ramp, shade } from '../paint.js';
import { easel, globe } from './canvas.js';
import { all } from './bands.js';
/** 主角朝这个经度：页面一打开就是从这边看的 */
const FRONT = 124, MID = 124.5 /* 离正面最近的一条格子缝：左右对称的脸对着它画，两边才一样 */, WHITE = [255, 255, 255], INK = [24, 16, 22];
const mod = (a, n) => ((a % n) + n) % n, gapOf = (a, b) => mod(a - b + 180, 360) - 180, cos = (d) => Math.cos(d * RAD);
/** 一圈带子，lo 到 hi 度，一圈 n 块 */
const hoop = (s, n, lo, hi, turn = 0) => { for (let i = 0; i < n; i++) s.face([[lo, i], [lo, i + 1], [hi, i + 1], [hi, i]].map(([y, x]) => at(y, ((x + turn) * 360) / n)), { color: 0, line: 'line', euler: [true, false, true, false] }); return s; };
/** 糖果色：调色板的颜色调得更鲜、更亮，玩家挑的不动 */
const sweets = (pal) => pal.tones.map((c) => { if (chosen(pal, c)) return c; const g = light(c), v = c.map((x) => g + (x - g) * 1.6), k = 238 / Math.max(...v); return v.map((x) => Math.max(0, Math.min(255, x * Math.max(1, Math.min(2.4, k))))); });

/** 寿司，一个字符一个像素：w 米饭 s 米饭的影子 k 海苔 e 眼睛 p 腮红；别的字母是各自的料，g 会发光 */
const COMMON = { w: [255, 252, 244], s: [222, 214, 206], k: [22, 40, 34], e: [30, 22, 26], p: [255, 150, 160] };
const NIGIRI = ['..aaabaaabaa....', '.aabaaabaaabaa..', 'aabaaabaaabaaab.', 'abaaabaaabaaabaa', 'aaaaaaaaaaaaaaaa', '.wwwwwwwwwwwwww.', '.wwwewwwwwwewww.', '.wwpwwwkkwwwpww.', '..ssssssssssss..'];
const SUSHI = [
  { art: NIGIRI, a: [255, 122, 64], b: [255, 206, 170] },
  { art: NIGIRI, a: [214, 34, 52], b: [244, 104, 110] },
  { art: ['....aaaaaaaa....', '..aaaaaakkaaaa..', '.aaaaaaakkaaaaa.', 'aaaaaaaakkaaaaaa', 'aaaaaaaakkaaaaaa', '.wwwwwwwkkwwwww.', '.wwewwwwkkwweww.', '.wpwwwwwkkwwwpw.', '..sssssskkssss..'], a: [255, 206, 48] },
  { art: ['.g..gg..gg..gg..', 'gggggggggggggggg', 'agggagggagggaggg', '.kkkkkkkkkkkkkk.', '.kkkkkkkkkkkkkk.', '.kkkwkkkkkkwkkk.', '.kkpkkkwwkkkpkk.', '.kkkkkkkkkkkkkk.', '..kkkkkkkkkkkk..'], g: [255, 108, 20], a: [206, 40, 10], under: [22, 40, 34] },
  { art: ['..kkkkk...kkkkk.', '.kwwwwwk.kwwwwwk', 'kwwwwwwwkwwwwwww', 'kwwaaawwkwwaaaww', 'kwwabawwkwwabaww', 'kwwaaawwkwwaaaww', 'kwwwwwwwkwwwwwww', '.kwwwwwk.kwwwwwk', '..kkkkk...kkkkk.'], a: [120, 210, 70], b: [255, 120, 80] },
  { art: ['............cc..', '..aabbaabbaa.cc.', '.abbaabbaabbacc.', 'aabbaabbaabbaaac', 'abbaabbaabbaaacc', '.wwwwwwwwwwwwcc.', '.wwwewwwwwwewww.', '.wwpwwwkkwwwpww.', '..ssssssssssss..'], a: [255, 150, 92], b: [255, 236, 220], c: [240, 80, 50] },
  { art: ['......wwww......', '.....wwwwww.....', '....wwwwwwww....', '....wwwwwwww....', '...wwewwwweww...', '..wwpwwkkwwpww..', '..wwwkkkkkkwww..', '.wwwwkkkkkkwwww.', '.ssssskkkkkssss.'].map((l) => l.replace('.ssssskkkkkssss.', '.sssskkkkkkssss.')) },
  { art: ['......aa........', '.....abba...aa..', '....abbbbaaabba.', '...abbcbbbbbbbba', '..abbbbbcbbbcbba', '.kkkkkkkkkkkkkk.', '.kkkwkkkkkkwkkk.', '.kkpkkkwwkkkpkk.', '..kkkkkkkkkkkk..'], a: [255, 190, 40], b: [255, 224, 110], c: [80, 190, 80], under: [22, 40, 34] },
];

/** 过几个点的顺滑曲线，loop 首尾接上；点写成 [x, y, 1] 的地方是硬拐角 */
function bend(p, loop) {
  const n = p.length, get = (i) => (loop ? p[mod(i, n)] : p[Math.max(0, Math.min(n - 1, i))]), out = [];
  for (let i = 0; i < (loop ? n : n - 1); i++) { const b = get(i), c = get(i + 1), a = b[2] ? b : get(i - 1), d = c[2] ? c : get(i + 2); for (let j = 0; j < 5; j++) { const t = j / 5; out.push([0, 1].map((k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3))); } }
  return [...out, loop ? out[0] : p[n - 1]];
}
/** 一点离一条折线多远 */
function distance(q, x, y) {
  let near = 1e9;
  for (let i = 1; i < q.length; i++) { const [ax, ay] = q[i - 1], ux = q[i][0] - ax, uy = q[i][1] - ay, t = Math.max(0, Math.min(1, ((x - ax) * ux + (y - ay) * uy) / (ux * ux + uy * uy || 1))); near = Math.min(near, Math.hypot(x - ax - ux * t, y - ay - uy * t)); }
  return near;
}
const round = (x, y, a, b = a, n = 8) => range(n, (i) => [x + a * Math.cos((i / n) * 2 * Math.PI), y + b * Math.sin((i / n) * 2 * Math.PI)]), V = (list) => list.map(([x, y]) => [x, y, 1]);
/** 招牌，高 20 宽 18 上下的格子里画的几笔灯管，tone 3 是暖白 */
const NEON = [
  // 鸡尾酒
  [{ tone: 0, loop: 1, p: V([[-8, 6], [8, 6], [0, -2]]) }, { tone: 0, p: V([[0, -2], [0, -9]]) }, { tone: 0, p: [[-4.5, -9.6], [0, -8.8], [4.5, -9.6]] }, { tone: 1, p: V([[-5.2, 3.4], [5.2, 3.4]]) }, { tone: 2, loop: 1, p: round(1, 1, 1.5) }, { tone: 3, p: V([[2, 2], [8, 11]]) }],
  // 樱桃
  [{ tone: 0, loop: 1, p: round(-5, -5, 3.8) }, { tone: 0, loop: 1, p: round(5, -6.4, 3.8) }, { tone: 1, p: [[-4.4, -1], [-2, 5], [3, 9.5]] }, { tone: 1, p: [[4.6, -2.4], [4.6, 4], [3, 9.5]] }, { tone: 1, loop: 1, p: [[3, 9.5, 1], [-1, 11.6], [-6, 9.6, 1], [-1.6, 7.4]] }, { tone: 3, p: [[-7, -4.6], [-6, -3.2]] }],
  // 棕榈和落日
  [{ tone: 0, p: [[1.6, -9], [0.4, -4], [-1.4, 0], [-1, 4]] }, { tone: 1, p: [[-1, 4], [2, 6.4], [7, 4.4]] }, { tone: 1, p: [[-1, 4], [-5, 6], [-8.6, 3]] }, { tone: 1, p: [[-1, 4], [1, 9.4], [5.4, 10]] }, { tone: 1, p: [[-1, 4], [-4, 9], [-8, 9]] }, { tone: 2, p: [[3.4, -7], [9, -6.6, 1], [9, -1], [5, 1.4], [2, -1.6]] }, { tone: 3, p: [[-9, -9.4], [-4.5, -8.4], [0, -9.8], [4.5, -8.4], [9, -9.6]] }],
  // 火烈鸟
  [{ tone: 0, p: [[-5, 6.6], [-4.4, 9.4], [-1.6, 9.6], [-0.6, 6.6], [-3, 3], [-3.4, -0.6], [0, -2.6], [5, -1], [8, 2.4], [3, 2.8], [-1.4, 1]] }, { tone: 3, p: [[-4.6, 7.8], [-7.6, 6.4], [-7, 4.6]] }, { tone: 1, p: V([[1.6, -2.6], [1.6, -10]]) }, { tone: 1, p: V([[3.4, -2.4], [7, -5.6], [1.6, -6.4]]) }],
  // 冰淇淋
  [{ tone: 1, loop: 1, p: V([[-5, -0.5], [5, -0.5], [0, -10.5]]) }, { tone: 1, p: V([[-2.6, -5.4], [2.6, -0.5]]) }, { tone: 1, p: V([[2.6, -5.4], [-2.6, -0.5]]) }, { tone: 0, p: [[-5.6, 1.4], [-5.4, 5.6], [0, 8.6], [5.4, 5.6], [5.6, 1.4]] }, { tone: 0, p: [[-5.6, 1.4], [-2.8, 2.6], [0, 1.4], [2.8, 2.6], [5.6, 1.4]] }, { tone: 2, loop: 1, p: round(0, 10.6, 1.5) }],
  // 吉他
  [{ tone: 0, loop: 1, p: [[-8, -7], [-6, -10], [-2, -9], [0, -6], [3, -5], [3.6, -2], [1, 0], [-0.6, 0.2], [-3, -1.6], [-7, -3]] }, { tone: 1, p: V([[-2.8, -4.8], [7, 7]]) }, { tone: 2, loop: 1, p: V([[6, 7.6], [8.6, 5.4], [10.4, 9.4], [8.6, 10.8]]) }, { tone: 3, loop: 1, p: round(-3, -5, 1.4) }],
  // 咖啡
  [{ tone: 0, loop: 1, p: [[-7, 1, 1], [6, 1, 1], [4.6, -7], [1, -8.6], [-3, -8.6], [-6, -7]] }, { tone: 0, p: [[6, -0.6], [9.6, -1.6], [8.6, -5], [5.4, -5]] }, { tone: 1, p: [[-9, -10], [0, -10.8], [8, -10]] }, { tone: 3, p: [[-3.6, 3], [-5, 5.4], [-2.6, 7.6], [-4, 10]] }, { tone: 3, p: [[1.4, 3], [0, 5.4], [2.4, 7.6], [1, 10]] }],
  // 箭头
  [{ tone: 1, loop: 1, p: V([[-9, 3], [1, 3], [1, 7], [9.6, 0], [1, -7], [1, -3], [-9, -3]]) }, { tone: 0, p: V([[-7, 0], [6, 0]]) }, { tone: 3, loop: 1, p: round(-9, 9, 1.4) }, { tone: 3, loop: 1, p: round(-3, 9, 1.4) }],
];
const SPARKS = [
  [{ tone: 1, loop: 1, p: V(range(10, (i) => { const a = (i * 36 + 90) * RAD, d = i % 2 ? 4 : 9.4; return [d * Math.cos(a), d * Math.sin(a)]; })) }],
  [{ tone: 0, loop: 1, p: [[0, 4.6, 1], [4, 8], [8.4, 5], [6.6, -1], [0, -8, 1], [-6.6, -1], [-8.4, 5], [-4, 8]] }],
  [{ tone: 2, loop: 1, p: V([[2.6, 10], [-6, -1.4], [-0.6, -1.4], [-2.6, -10], [6, 1.8], [0.6, 1.8]]) }],
  [{ tone: 1, loop: 1, p: round(-4, -6, 2.6) }, { tone: 1, p: [[-1.4, -6, 1], [-1.4, 8, 1], [3, 6], [6, 2]] }],
  [{ tone: 0, p: [[-2, 9], [5, 7], [8, 0], [5, -7], [-2, -9]] }, { tone: 0, p: [[-2, 9], [2.4, 4], [2.4, -4], [-2, -9]] }],
];

export default [
  // 甜甜圈：每层球面切一刀，切出来的几道圈拼成一个圈饼，上面的圈一道压一道。糖霜淌下来的边都在最外一层，各层转得不一样快也不会错开
  { id: 'donut', name: '甜甜圈', lat: 30, bare: true, tight: 1.1, make(r, lat) {
    const c = 0.64, t = Math.min(0.37, c * Math.sin((lat - 1) * RAD) * 0.985), K = 10, n = noise(r), drips = r.pick([7, 8, 9]), ph = range(3, () => r.num(0, 6.3)), tilt = lift(at(90 - r.num(32, 40), FRONT + r.num(-12, 12))), dough = r.odds(0.25) ? [120, 66, 34] : [236, 168, 92], from = r.int(0, 2), look = r.pick(['bits', 'zig']);
    const point = (o) => [c + t * Math.cos(o), t * Math.sin(o)], angles = range(K, (k) => { const R = c + t - (2 * t * k) / (K - 1), x = (R * R + c * c - t * t) / 2 / c; return Math.acos(Math.max(-1, Math.min(1, (x - c) / t))); }), latAt = (o) => { const [x, z] = point(o); return Math.atan2(z, x) / RAD; };
    const layers = angles.map((o, k) => {
      const R = Math.hypot(...point(o)), s = new Sheet(), m = R > 0.55 ? 24 : 12, hi = Math.min(lat, latAt(o) + 1.6), lo = k < 3 ? 2.3 : Math.max(2.3, hi - 11);
      if (k === 0) { hoop(s, m, -11, 0); hoop(s, m, 0, 11); } else if (k === K - 1) hoop(s, m, -6, 6); else { hoop(s, m, lo, hi); hoop(s, m, -hi, -lo); }
      return { R, s, bits: range(Math.round(105 * R), () => ({ at: local(r.num(0, 34), r.num(0, 360), 5), a: r.num(0, 3.14), tone: r.int(0, 4) })) };
    }), big = Math.max(...layers.map((l) => l.R));
    const draw = ({ R, bits }) => (pal) => {
      const all = pal.tones, ice = chosen(pal, all[from]) || light(all[from]) > 70 ? all[from] : mix(all[from], WHITE, 0.2), sugar = [...all.filter((_, i) => i !== from), WHITE, [255, 214, 70], [90, 220, 255]], pipe = light(ice) > 170 ? shade(byLight(pal)[0], 0.8) : WHITE;
      return (p) => {
        const x = R * cos(p.lat), z = R * Math.sin(p.lat * RAD), o = Math.atan2(z, x - c) / RAD, a = p.lon * RAD, drip = 9 + 17 * Math.sin(a * drips + ph[0]) * (0.65 + 0.35 * Math.sin(a * 3 + ph[1])) + 4 * Math.sin(a * (drips * 2 + 1) + ph[2]);
        if (o < drip || o > 166) return shade(mix(dough, [255, 232, 180], o > -34 && o < -8 ? 0.5 : 0), 0.9 + 0.1 * n(p.x * 9, p.y * 9, p.z * 9));
        if (look === 'bits') for (const b of bits) { const q = b.at(p); if (!q) continue; const u = q[0] * Math.cos(b.a) + q[1] * Math.sin(b.a), v = q[1] * Math.cos(b.a) - q[0] * Math.sin(b.a); if (Math.abs(u) < 3.3 && Math.abs(v) < 1.3 && o > drip + 8) return glow(sugar[b.tone]); }
        // 挤上去的一道道细线：往一边斜，每层都从里到外，转开了还是一道道
        if (look === 'zig' && o > drip + 12 && Math.abs(gapOf(p.lon * 15 + o * 5, 0)) < 62) return glow(pipe);
        return o < drip + 7 ? shade(ice, 0.7) : mix(ice, WHITE, 0.12 + 0.35 * Math.max(0, 1 - Math.abs(o - 62) / 26));
      };
    };
    return all(layers.map((l) => easel(plain(l.s, lat), draw(l), { ratio: l.R / big, rot: tilt, along: true, dim: 0.94 })));
  } },
  // 汉堡：里面一颗球画面包，肉饼、芝士、生菜一圈圈探出来，每圈各转各的
  { id: 'burger', name: '汉堡', lat: 75, bare: true, tight: 1.1, make(r, lat) {
    const n = noise(r), bun = r.pick([[236, 152, 58], [236, 152, 58], [222, 124, 44], [58, 46, 52], [244, 132, 142]]), sheet = globe(lat), ph = range(4, () => r.num(0, 6.3)), many = r.pick([8, 10, 12]), frill = r.pick([20, 24, 30]);
    const seeds = M.meshes.sunflower(150).map((v) => ({ lat: latOf(v), at: local(latOf(v) + r.num(-2.4, 2.4), lonOf(v) + r.num(-3, 3), 5), a: r.num(0, 3.14) })).filter((s) => s.lat > 34);
    const wavy = (m, lo, hi, dip) => { const s = new Sheet(), P = (y, x) => at(y, (x * 360) / m); for (let i = 0; i < m; i++) s.face([P(hi, i), P(hi, i + 1), P(lo, i + 1), P(lo - dip, i + 0.5), P(lo, i)], { color: 0, line: 'line', euler: [true] }); return s; }, belt = (lo, hi) => hoop(new Sheet(), 24, lo, hi);
    const patty = (meat) => (p) => { const v = n(p.x * 13, p.y * 13, p.z * 13, 2); return v > 0.3 ? mix(meat, [255, 190, 110], 0.45) : v < -0.28 ? shade(meat, 0.55) : meat; };
    const beef = patty([132, 66, 36]), fried = patty([226, 146, 52]), leaf = (p) => { const w = Math.sin(p.lon * RAD * 18 + 2 * Math.sin(p.lon * RAD * 5 + ph[0])); return w > 0.75 ? glow([206, 255, 120]) : mix([44, 150, 40], [150, 226, 62], 0.5 + 0.5 * w); };
    const cheese = (p) => mix([255, 170, 16], [255, 222, 76], 0.4 + 0.3 * n(p.x * 6, p.y * 6, p.z * 6)), tomato = (p) => (n(p.x * 9, 2, p.z * 9) > 0.25 ? [255, 150, 110] : [228, 44, 34]), mayo = () => [255, 250, 236];
    // 从上到下：[多大, 图纸, 颜色]
    const stack = r.pick([
      () => [[1.04, wavy(frill, 13, 21, 6), leaf], [0.945, belt(5, 13), tomato], [0.99, wavy(many, -3, 4, 11), cheese], [0.9, belt(-23, -6), beef]],
      () => [[0.9, belt(13, 22), beef], [0.99, wavy(many, 9, 14, 8), cheese], [0.945, belt(-6, 5), beef], [1.04, wavy(many, -8, -3, 8), cheese]],
      () => [[1.04, wavy(frill, 14, 22, 5), leaf], [0.99, wavy(many + 2, 5, 11, 10), mayo], [0.93, belt(-22, 2), fried]],
      () => [[0.99, wavy(many, 11, 19, 9), cheese], [0.945, belt(-3, 9), beef], [1.04, wavy(frill, -8, 0, 6), leaf], [0.9, belt(-23, -14), tomato]],
    ])();
    const inside = (p) => {
      if (p.lat > 23) {
        for (const s of seeds) { const q = s.at(p); if (!q) continue; const u = q[0] * Math.cos(s.a) + q[1] * Math.sin(s.a), v = q[1] * Math.cos(s.a) - q[0] * Math.sin(s.a); if (Math.hypot(u / 3.1, v / 1.9) < 1) return glow([255, 240, 196]); if (Math.hypot(u / 3.1, (v + 1) / 2.4) < 1) return shade(bun, 0.6); }
        return p.lat < 27 ? mix(bun, [255, 232, 180], 0.65) : mix(shade(bun, 0.82), mix(bun, [255, 230, 160], 0.45), 0.5 + 0.7 * p.y - 0.25 * Math.abs(gapOf(p.lon, FRONT)) / 90);
      }
      return p.lat > -24 ? [70, 32, 22] : p.lat > -30 ? mix(bun, [255, 232, 180], 0.7) : shade(bun, 0.95 + (0.2 * (p.lat + 40)) / 50);
    };
    return all([easel(sheet, () => inside, { ratio: 0.85, along: true, dim: 0.88 }), ...stack.map(([ratio, s, draw]) => easel(plain(s, lat), () => draw, { ratio, along: true, dim: 0.9 }))]);
  } },
  // 回转寿司：赤道上一条传送带，戴森球自己会转，盘子就一直绕着恒星走
  { id: 'sushi', name: '回转寿司', lat: 15, bare: true, make(r, lat) {
    const from = 109.5, sheet = plain(hoop(new Sheet(), 12, -15, 15, from / 30), lat), menu = [];
    while (menu.length < 12) { const k = r.int(0, SUSHI.length - 1); if (!menu.slice(-4).includes(k) && !(menu.length > 8 && menu.slice(0, 3).includes(k))) menu.push(k); }
    const plates = range(12, () => r.int(0, 2)), face = range(12, () => r.odds(0.75)), cloth = r.pick(['dots', 'stripes', 'waves']);
    const draw = (pal) => {
      const [dark, mid, pale] = byLight(pal), wall = shade(mix(dark, mid, 0.12), 0.5), dish = [pale, mid, mix(mid, pale, 0.5)];
      return (p) => {
        const y = Math.floor((p.lat + 15) / 1.5), col = mod(Math.floor((p.lon - from) / 1.5 + 1e-6), 240), k = Math.floor(col / 20), x = col % 20, pic = SUSHI[menu[k]], c = pic.art[14 - y]?.[x - 2] ?? '.';
        if (y === 19 || y === 0) return mid;
        if (y < 3) return (col + y) % 6 < 3 ? shade(dark, 0.75) : shade(dark, 0.25);
        // 盘子：上宽下窄，三行
        if (y < 6) return Math.abs(x - 9.5) < [5, 8, 9.6][y - 3] ? (y === 5 ? mix(dish[plates[k]], WHITE, 0.55) : shade(dish[plates[k]], y === 4 ? 1 : 0.65)) : wall;
        if (c !== '.') return !face[k] && 'ep'.includes(c) ? pic.under ?? WHITE : c === 'g' ? glow(pic.g) : pic[c] ?? COMMON[c];
        // 顶上一排布帘
        if (y > 15) return cloth === 'dots' ? ((x % 5) - 2) ** 2 + (y - 17) ** 2 < 2 ? WHITE : mid : cloth === 'stripes' ? (x % 4 < 2 ? mid : WHITE) : (y - 16 + (x % 5 < 3 ? x % 5 : 5 - (x % 5))) % 3 ? mid : WHITE;
        return wall;
      };
    };
    return sheet && [easel(sheet, draw, { rim: (pal) => shade(byLight(pal)[0], 0.4) })];
  } },
  // 扭蛋机：一肚子两截颜色的扭蛋，头上一个盖，底下一圈圈机座往外撇
  { id: 'gacha', name: '扭蛋机', lat: 75, bare: true, tight: 1.1, make(r, lat) {
    const sheet = globe(lat), size = r.num(12.5, 15), balls = [], red = r.odds(0.6);
    for (let i = 0; i < 1500 && balls.length < 90; i++) { const la = Math.asin(r.num(-0.8, 1)) / RAD, lo = r.num(0, 360), v = at(la, lo); if (balls.every((b) => M.angle(b.v, v) / RAD > size * 1.02)) balls.push({ v, at: local(la, lo, size), z: r.next(), a: r.num(-0.9, 0.9) + (r.odds(0.3) ? Math.PI : 0), cut: r.num(-0.15, 0.3), tone: r.int(0, 4), clear: r.odds(0.72) }); }
    balls.sort((a, b) => b.z - a.z);
    const draw = (pal) => {
      const set = sweets(pal), [dark] = byLight(pal), kinds = [...set, mix(set[0], set[1], 0.5), mix(set[2], WHITE, 0.55)], deep = shade(dark, 0.22);
      return (p) => {
        for (const b of balls) {
          const q = b.at(p); if (!q) continue;
          const x = q[0] / size, y = q[1] / size, d = Math.hypot(x, y); if (d > 1) continue;
          const u = y * Math.cos(b.a) - x * Math.sin(b.a), z = Math.sqrt(1 - d * d), lit = 0.56 + 0.52 * Math.max(0, z * 0.7 - x * 0.35 + y * 0.6), c = kinds[b.tone];
          if (Math.hypot(x + 0.38, y - 0.42) < 0.17) return glow(WHITE);
          if (Math.abs(u - b.cut) < 0.075) return shade(mix(c, WHITE, 0.35), lit);
          return shade(u > b.cut && b.clear ? mix(c, [240, 248, 255], 0.78) : c, lit * (u > b.cut ? 1.08 : 1));
        }
        return deep;
      };
    };
    // 上下两截漆面：顶上一个盖，底下一只碗，碗上四面各有一个旋钮和出口
    const coat = (pal) => (red ? [230, 40, 46] : sweets(pal)[0]), GOLD = [255, 226, 150], knobs = range(4, (i) => local(-38, FRONT + i * 90, 14));
    const lid = (pal) => (p) => (p.lat < 63.5 || p.lat > 76.5 ? glow(GOLD) : shade(coat(pal), 0.7 + (p.lat - 64) / 24)), bowl = (pal) => {
      const c = coat(pal);
      return (p) => {
        if (p.lat > -23) return glow(GOLD);
        for (const k of knobs) { const q = k(p); if (!q) continue; const d = Math.hypot(...q); if (d < 9) return Math.abs(q[0] + q[1]) < 3 && d < 7.5 ? [250, 246, 236] : d > 7.4 ? shade(GOLD, 0.8) : [206, 208, 216]; if (d < 11) return shade(c, 0.5); }
        return shade(c, 0.62 + (p.lat + 75) / 70);
      };
    };
    const shell = hoop(hoop(hoop(new Sheet(), 12, 60, 75), 12, -48, -20), 12, -75, -48);
    for (const y of [75, -75]) shell.ring(range(12, (i) => shell.node(at(y, i * 30))), { color: 0, line: 'line', euler: true });
    return all([easel(sheet, draw, { along: true, dim: 0.8, ratio: 0.935 }), easel(plain(shell, lat), (pal) => { const a = lid(pal), b = bowl(pal); return (p) => (p.lat > 0 ? a : b)(p); }, { ratio: 1, along: true, dim: 0.85 })]);
  } },
  // 雪景球：里面一圈姜饼屋，外面两层雪花各转各的，雪就飘起来了；底下一只木头座
  { id: 'snowball', name: '姜饼雪球', lat: 75, bare: true, tight: 1.15, make(r, lat) {
    const n = noise(r), sheet = globe(lat), ground = -21, hills = (lon) => ground + 3.4 * n(Math.cos(lon * RAD) * 2, 5, Math.sin(lon * RAD) * 2, 2), moon = local(44, FRONT + r.pick([-1, 1]) * r.num(28, 36), 16), CANDY = [[255, 60, 70], [80, 220, 110], [255, 214, 60], [90, 190, 255], [255, 130, 200]];
    const items = [{ lon: FRONT, kind: 'house', k: 1.75, roof: r.int(0, 3), back: 0 }];
    for (let i = 0; i < 4; i++) items.push({ lon: FRONT + 72 * (i + 1) + r.num(-3, 3), kind: 'house', k: r.num(1.3, 1.6), roof: r.int(0, 3), back: 0 });
    for (let i = 0; i < 5; i++) items.push({ lon: FRONT + 72 * i + 36 + r.num(-2, 2), kind: r.pick(['fir', 'fir', 'cane', 'lolly', 'man']), k: r.num(1.3, 1.65), back: 0, tone: r.int(0, 4) });
    for (let i = 0; i < 26; i++) items.push({ lon: i * 13.8 + r.num(-3, 3), kind: 'fir', k: r.num(0.9, 1.5), back: 1 });
    const house = (u, v, o) => {
      const w = 12, h = 13, top = h + 12 - Math.abs(u) * 0.92, eave = top - 3.4 + 0.9 * Math.sin(u * 1.5);
      if (u > 5 && u < 9 && v > h + 2 && v < h + 13) return v > h + 10.6 ? WHITE : [150, 72, 36];
      if (Math.abs(u) < w + 2.6 && v < top && v > h - 2.4) { if (v > eave) return WHITE; if (Math.abs(u) > w - 1.4 && v < h) return null; const q = v - h; if (q > -1.6 && v < eave - 1 && Math.abs(mod(u + (Math.floor(q / 3.4) % 2) * 2.4, 4.8) - 2.4) < 1 && Math.abs(mod(q, 3.4) - 1.7) < 1) return glow(CANDY[(Math.floor((u + 40) / 4.8) + Math.floor(q / 3.4) + o.roof) % 5]); return [[196, 98, 46], [170, 74, 40], [206, 118, 58], [150, 66, 44]][o.roof]; }
      if (Math.abs(u) > w || v > h) return null;
      if (Math.hypot(u, v - 6.6) < 3 || (Math.abs(u) < 3 && v < 6.6)) return Math.hypot(u, v - 6.6) > 2 && v > 6.6 || Math.abs(u) > 2 ? WHITE : Math.hypot(u - 1, v - 4) < 0.8 ? glow(CANDY[2]) : [120, 48, 28];
      const x = Math.abs(u) - 7.4, y = v - 6.6; if (Math.abs(x) < 2.8 && Math.abs(y) < 3) return Math.abs(x) > 1.9 || Math.abs(y) > 2.1 || Math.abs(x) < 0.5 ? WHITE : glow([255, 214, 96]);
      return v < 1.6 || Math.abs(u) > w - 1.4 ? WHITE : [214, 128, 62];
    };
    const fir = (u, v, o) => { if (v < 2.4) return Math.abs(u) < 1.4 ? [110, 60, 34] : null; const t = (v - 2.4) / 22; if (t > 1) return Math.hypot(u, v - 25) < 1.6 ? glow([255, 224, 90]) : null; const step = mod(t * 3.4, 1), w = (1 - t) * 8.5 + (1 - step) * 2.2; if (Math.abs(u) > w) return null; if (step > 0.72 || (step < 0.2 && Math.abs(u) > w - 2.4)) return WHITE; return o.back ? [44, 96, 92] : Math.sin(Math.floor(u / 1.6) * 91 + Math.floor(v / 1.6) * 37) > 0.88 ? glow(CANDY[Math.floor(Math.abs(u) + v) % 5]) : [26, 128, 74]; };
    const thing = { house, fir,
      cane: (u, v) => { const bent = v > 16 ? Math.abs(Math.hypot(u - 3.6, v - 16) - 3.6) < 1.7 : Math.abs(u) < 1.7; return bent && v < 22 ? (mod(v * 1.2 + u * 1.2, 6) < 3 ? [240, 40, 50] : WHITE) : null; },
      lolly: (u, v, o) => { const d = Math.hypot(u, v - 17); if (d < 7) return Math.sin(d * 1.1 - 2 * Math.atan2(v - 17, u)) > 0 ? CANDY[o.tone] : WHITE; return Math.abs(u) < 0.9 && v < 12 ? [240, 236, 230] : null; },
      man: (u, v) => { if (v > 17 && v < 22 && Math.abs(u) < 3.4) return v < 18.6 ? [220, 40, 50] : INK; if (v > 16.4 && v < 17.8 && Math.abs(u) < 5) return INK; if (Math.abs(v - 9.6) < 1.1 && Math.abs(u) < 4.4) return [220, 40, 50]; if (Math.hypot(u, v - 13) < 4.4) return Math.hypot(Math.abs(u) - 1.6, v - 14) < 0.8 ? INK : v < 13 && v > 11.8 && u > -0.4 && u < 3 ? [255, 130, 30] : WHITE; return Math.hypot(u, v - 5) < 6.2 ? (Math.abs(u) < 0.8 && mod(v, 3) < 1.4 ? INK : WHITE) : null; } };
    const draw = (pal) => {
      const [dark, mid] = byLight(pal), sky = [mix(mid, [255, 220, 200], 0.35), mix(dark, mid, 0.5), shade(dark, 0.7), shade(dark, 0.4)], snow = mix(mid, WHITE, 0.82);
      return (p) => {
        for (const o of items) { const u = (gapOf(p.lon, o.lon) * cos(Math.min(50, p.lat))) / o.k, v = (p.lat - ground + (o.back ? -5 : 1.5)) / o.k; if (v < 0 || v > 28 || Math.abs(u) > 16) continue; const c = thing[o.kind](u, v, o); if (c) return o.back ? mix(c, sky[1], 0.35) : c; }
        if (p.lat < hills(p.lon) + 2) return mix(shade(snow, 0.8), WHITE, 0.6 + 0.8 * n(p.x * 3, p.y * 6, p.z * 3, 2));
        const m = moon(p); if (m) { const d = Math.hypot(...m); if (d < 8) return glow(mix([255, 244, 210], [250, 214, 150], 0.5 + 0.9 * n(p.x * 9, p.y * 9, p.z * 9))); if (d < 16) return mix(ramp(sky, (p.lat - ground) / 90), [255, 236, 190], 0.5 * (1 - d / 16)); }
        return n(p.x * 38, p.y * 38, p.z * 38) > 0.6 ? glow([255, 255, 240]) : ramp(sky, (p.lat - ground) / 88);
      };
    };
    // 雪花：一片片小六角
    const flakes = (count) => { const s = new Sheet(), all = []; for (let i = 0; i < 900 && all.length < count; i++) { const v = at(Math.asin(r.num(0.08, 0.93)) / RAD, r.num(0, 360)); if (all.some((o) => M.angle(o, v) / RAD < 14)) continue; all.push(v); const a = r.num(0, 1), x = M.unit([-v[2], 0, v[0]]), y = [v[1] * x[2] - v[2] * x[1], v[2] * x[0] - v[0] * x[2], v[0] * x[1] - v[1] * x[0]]; s.face(range(6, (k) => { const o = a + (k * Math.PI) / 3; return M.add(v, M.add(x.map((c) => c * 0.074 * Math.cos(o)), y.map((c) => c * 0.074 * Math.sin(o)))); }), { color: 0, line: 'line' }); } return plain(s, lat); };
    const base = hoop(hoop(new Sheet(), 12, -48, -27), 12, -75, -48); base.ring(range(12, (i) => base.node(at(-75, i * 30))), { color: 0, line: 'line', euler: true });
    const wood = (pal) => (p) => (p.lat > -30 || (p.lat < -44 && p.lat > -47) ? glow([255, 214, 130]) : shade([150, 60, 44], 0.75 + 0.3 * n(p.x * 3, p.y * 40, p.z * 3) + (p.lat + 48) / 90)), ice = () => (tone) => (tone === 'line' ? [176, 214, 255, 255] : [255, 255, 255, 255]), frost = () => paint(() => glow([246, 251, 255]));
    return all([easel(sheet, draw, { ratio: 0.845, along: true, dim: 0.82 }), easel(plain(base, lat), wood, { ratio: 0.9, along: true, dim: 0.85 }), { ratio: 0.95, sheet: flakes(24), colors: ice, cells: frost }, { ratio: 1, sheet: flakes(20), colors: ice, cells: frost }]);
  } },
  // 烟花：里面一颗夜空，外面两层是真伸出来的火星，远近不一样，转起来一前一后
  { id: 'fireworks', name: '烟花', lat: 60, tight: 1.2, make(r, lat) {
    const n = noise(r), shore = -36, spots = [];
    for (let i = 0; i < 900 && spots.length < 15; i++) { const la = r.num(-24, 56), lo = spots.length ? r.num(0, 360) : FRONT + r.num(-8, 8), v = at(spots.length ? la : 0, lo), big = spots.length ? r.num(13, 24) : r.num(27, 31); if (spots.every((s) => M.angle(s.v, v) / RAD > (s.big + big) * 0.82)) spots.push({ v, at: local(latOf(v), lo, big * 1.15), big, lo, la: latOf(v), rays: r.pick([16, 20, 24, 28]), tone: spots.length % 4, two: r.int(0, 3), kind: r.pick(['peony', 'peony', 'ring', 'willow']), turn: r.num(0, 1) }); }
    const outer = (count, big) => { const s = new Sheet(), out = []; for (let i = 0; i < 600 && out.length < count; i++) { const la = r.num(-18, lat - big * 1.18 - 1.5), lo = r.num(0, 360), v = at(la, lo); if (out.every((o) => M.angle(o.v, v) / RAD > big * 2.36 + 4.5)) out.push({ v, tone: out.length % 4 }); } for (const o of out) { const x = M.unit(M.dot(o.v, [0, 1, 0]) > 0.9 ? [1, 0, 0] : [-o.v[2], 0, o.v[0]]), y = [o.v[1] * x[2] - o.v[2] * x[1], o.v[2] * x[0] - o.v[0] * x[2], o.v[0] * x[1] - o.v[1] * x[0]], P = (d, a) => M.unit(M.add(M.add(o.v.map((c) => c * cos(d)), x.map((c) => c * Math.sin(d * RAD) * Math.cos(a))), y.map((c) => c * Math.sin(d * RAD) * Math.sin(a)))); for (let k = 0; k < 14; k++) { const a = (k / 14) * 2 * Math.PI, ids = [big * 0.68, big * (k % 2 ? 1 : 1.18)].map((d) => s.node(P(d, a))); s.line(ids[0], ids[1], { color: 'line' }); } } return { s, out }; };
    const near = outer(9, 15), far = outer(8, 19), dyes = (pal) => [...sweets(pal), [255, 226, 150]];
    const sparks = ({ out }, big) => (pal) => { const dye = dyes(pal); return (_, v) => { const o = out.reduce((a, b) => (M.dot(b.v, v) > M.dot(a.v, v) ? b : a)), d = M.angle(o.v, v) / RAD / big; return [...mix(WHITE, dye[o.tone], d * 1.1).map(Math.round), 255]; }; };
    const draw = (pal) => {
      const [dark] = byLight(pal), dye = dyes(pal), sky = [shade(dark, 0.1), shade(dark, 0.26)];
      const above = (p) => {
        let c = mix(sky[1], sky[0], (p.lat - shore) / 90);
        for (const s of spots) {
          const q = s.at(p); if (!q) continue;
          const d = Math.hypot(...q) / s.big, a = Math.atan2(q[1], q[0]) / 2 / Math.PI + s.turn, x = mod(a * s.rays, 1) - 0.5, odd = Math.floor(mod(a * s.rays, s.rays)) % 2, long = odd ? 1 : 0.8, side = (Math.abs(x) * 2 * Math.PI * d * s.big) / s.rays, col = dye[s.tone], hot = dye[s.two];
          if (d < 0.1) return glow(WHITE);
          if (s.kind === 'ring' ? Math.abs(d - 0.9) < 0.07 && Math.abs(x) < 0.3 : Math.abs(d - long) < 0.055 && side < 1.3) return glow(mix(hot, WHITE, 0.45));
          if (d > 0.16 && d < long && side < 0.85) { const t = d / long; if (s.kind !== 'ring' || t < 0.72) if (t < 0.42 || Math.floor(d * s.big / 1.6) % 2 === 0) return glow(mix(mix(WHITE, col, t * 2.4), shade(col, 0.7), t - 0.3)); }
          c = mix(c, col, 0.34 * Math.max(0, 1 - d) ** 1.4);
        }
        return c;
      };
      return (p) => {
        if (p.lat > shore) return above(p);
        // 水里的倒影：一行行错开，隔行变暗
        const deep = shore - p.lat, row = Math.floor(deep / 1.5), v = at(shore + deep * 1.6, p.lon + 3 * n(row * 0.9, p.lon / 10, 2)), c = above({ lat: shore + deep * 1.6, x: v[0], y: v[1], z: v[2] });
        return deep < 1.5 ? [6, 6, 12] : shade(c, row % 2 ? 0.5 : 0.85);
      };
    };
    const sheet = globe(lat);
    return all([easel(sheet, draw, { ratio: 0.8, rim: (pal) => shade(byLight(pal)[0], 0.14) }), { ratio: 0.91, sheet: plain(near.s, lat), colors: sparks(near, 17) }, { ratio: 1, sheet: plain(far.s, lat), colors: sparks(far, 21) }]);
  } },
  // 霓虹招牌：砖墙上弯着的灯管，光晕把旁边的砖照亮
  { id: 'neon', name: '霓虹招牌', lat: 60, make(r, lat) {
    const sheet = globe(lat), big = r.num(2.5, 2.9), wall = [], spots = [[-2, FRONT, 1.15], [r.num(-4, 6), FRONT + 62, 0.95], [r.num(-4, 6), FRONT - 62, 0.95], [r.num(-4, 6), FRONT + 122, 1], [0, FRONT + 180, 1.1], [r.num(-4, 6), FRONT - 122, 1], [44, FRONT + 34, 0.62], [46, FRONT - 38, 0.62], [44, FRONT + 100, 0.62], [44, FRONT - 104, 0.62], [44, FRONT + 160, 0.62], [-42, FRONT + 32, 0.62], [-43, FRONT - 34, 0.62], [-42, FRONT + 95, 0.62], [-42, FRONT - 100, 0.62], [-42, FRONT + 165, 0.62]];
    const main = range(NEON.length).sort(() => r.next() - 0.5), small = range(SPARKS.length);
    for (const [i, [la, lo, k]] of spots.entries()) { const art = i < 6 ? NEON[main[i % main.length]] : SPARKS[r.pick(small)], shift = r.int(0, 2); wall.push({ at: local(la, lo, 14 * big * k), k: big * k, lean: r.num(-0.12, 0.12), pens: art.map((s) => ({ tone: s.tone > 2 ? s.tone : (s.tone + shift) % 3, q: bend(s.p, s.loop) })) }); }
    // 每格离最近的灯管多远、是哪种颜色
    const near = cells().map((p) => {
      let best = null; const halo = [];
      for (const w of wall) { const q = w.at(p); if (!q) continue; const x = (q[0] * Math.cos(w.lean) + q[1] * Math.sin(w.lean)) / w.k, y = (q[1] * Math.cos(w.lean) - q[0] * Math.sin(w.lean)) / w.k; for (const s of w.pens) { const d = distance(s.q, x, y) * w.k; if (!best || d < best.d) best = { d, tone: s.tone }; if (d < 14) halo.push([s.tone, d]); } }
      return { best, halo };
    });
    const draw = (pal) => {
      const [dark] = byLight(pal), vivid = (c, i) => { const m = Math.max(...c), l = Math.min(...c); return chosen(pal, c) ? c : m - l < 80 ? [[255, 60, 150], [60, 230, 255], [255, 200, 60]][i] : c.map((v) => ((v - l * 0.7) * 255) / (m - l * 0.7)); }, tubes = [...pal.tones.map(vivid), [255, 244, 224]], brick = mix(shade(dark, 0.5), [96, 40, 36], 0.45);
      return (p) => {
        const { best, halo } = near[p.i], y = p.row % 4, x = (p.col + ((p.row >> 2) % 2 ? 4 : 0)) % 8;
        if (best && best.d < 1.25) return glow(mix(tubes[best.tone], WHITE, best.d < 0.4 ? 0.55 : 0.1));
        let c = shade(brick, y === 0 || x === 0 ? 0.2 : 0.42 + 0.1 * Math.sin((p.col >> 3) * 91.7 + (p.row >> 2) * 37.3));
        for (const [tone, d] of halo) c = c.map((v, i) => Math.min(235, v + (tubes[tone][i] * 0.62 * (y === 0 || x === 0 ? 0.6 : 1)) / (1 + (d / 2.4) ** 2)));
        return c;
      };
    };
    return sheet && [easel(sheet, draw, { rim: (pal) => shade(byLight(pal)[0], 0.16) })];
  } },
  // 果切：大大小小的水果片铺满一颗球
  { id: 'fruit', name: '果切', lat: 60, make(r, lat) {
    const sheet = globe(lat), n = noise(r), many = r.int(13, 17), hero = r.int(0, 4), disc = [], dice = range(120 * 60, () => r.next());
    const add = (la, lo, big, kind) => disc.push({ v: at(la, lo), at: local(la, lo, big + 1), big, kind, a: r.num(0, 6.3), key: r.num(0, 50) });
    add(r.num(-3, 3), FRONT + r.num(-6, 6), r.num(35, 40), hero);
    for (let i = 0; i < 4000 && disc.length < 60; i++) { const la = Math.asin(r.num(-1, 1)) / RAD, lo = r.num(0, 360), v = at(la, lo), room = Math.min(...disc.map((d) => M.angle(d.v, v) / RAD - d.big)) - 1.2, most = i < 300 ? 30 : i < 1500 ? 20 : 11, least = i < 300 ? 22 : i < 1500 ? 13 : 5; if (room > least) add(la, lo, Math.min(room, most), room > 11 ? r.pick([0, 1, 2, 3, 4, 5].filter((k) => k !== disc.at(-1).kind)) : 6 + r.int(0, 1)); }
    const slice = (k, d, a, p, key) => {
      const seg = (m) => { const t = mod((a / 2 / Math.PI) * m, 1); return Math.min(t, 1 - t) * 2 * Math.PI * d / m; }, grain = n(Math.cos(a) * 9 + key, d * 3, Math.sin(a) * 9);
      const citrus = (rind, pith, pulp, m = 10) => (d > 0.92 ? rind : d > 0.82 || d < 0.07 || seg(m) < 0.03 ? pith : mix(pulp, WHITE, 0.12 + 0.35 * Math.max(0, grain)));
      if (k === 0) return citrus([255, 136, 10], [255, 238, 200], [255, 150, 20]);
      if (k === 1) { const w = n(Math.cos(a) * 3, key, Math.sin(a) * 3) * 0.05, core = 0.2 + w; if (d > 0.94) return [122, 84, 40]; if (d < core) return [240, 246, 200]; const s = mod((a / 2 / Math.PI) * 26, 1), ring = Math.abs(d - 0.36 - 0.05 * Math.sin(Math.floor((a / 2 / Math.PI) * 26) * 2.4)); if (ring < 0.075 && Math.abs(s - 0.5) < 0.24) return [22, 26, 16]; return mix([176, 226, 70], [82, 168, 30], (d - core) * 1.3 + 0.25 * grain); }
      if (k === 2) { if (d > 0.9) return mod(a * 2.2, 1) < 0.24 ? [120, 220, 70] : [255, 40, 130]; const s = dice[Math.floor(p.lat / 3 + 30) * 120 + Math.floor(p.lon / 3)]; return d < 0.82 && s > 0.66 && mod(p.lon, 3) < 1.5 && (p.row & 1) === (s > 0.83 ? 1 : 0) ? [26, 20, 30] : d > 0.84 ? [255, 170, 206] : [252, 246, 250]; }
      if (k === 3) return citrus([255, 206, 20], [255, 250, 220], [255, 232, 80], 9);
      if (k === 4) return citrus([255, 130, 90], [255, 232, 214], [255, 74, 84], 11);
      if (k === 5) return citrus([70, 160, 30], [236, 250, 200], [170, 224, 70], 9);
      const x = d * Math.cos(a), y = d * Math.sin(a), lit = 1 - 0.55 * Math.hypot(x + 0.35, y - 0.4);
      if (Math.hypot(x + 0.36, y - 0.4) < 0.2) return glow(WHITE);
      return k === 6 ? (d < 0.3 && Math.abs(Math.sin(a * 2.5)) < 0.6 ? [30, 30, 90] : shade([90, 110, 230], lit)) : shade([240, 40, 70], lit + 0.15);
    };
    const draw = (pal) => { const [dark, mid, pale] = byLight(pal), back = mix(pale, WHITE, 0.3), under = mix(mid, back, 0.35); return (p) => { let near = null; for (const d of disc) { const q = d.at(p); if (!q) continue; const e = Math.hypot(...q) / d.big; if (e < 1) return slice(d.kind, e, mod(Math.atan2(q[1], q[0]) + d.a * (d.kind < 6), 2 * Math.PI), p, d.key); } return back; }; };
    return sheet && [easel(sheet, draw, { along: true, dim: 0.82 })];
  } },
  // 小黄鸭：一屋子瓷砖，一缸泡泡，一只大鸭子带着几只小的
  { id: 'duck', name: '小黄鸭', lat: 60, make(r, lat) {
    const sheet = globe(lat), n = noise(r), level = r.num(-30, -26), flip = r.pick([1, -1]), hat = r.pick(['none', 'cap', 'bow', 'glass']);
    const ducks = [{ lon: FRONT, k: 1.32, flip }, ...range(5, (i) => ({ lon: FRONT + 76 + i * 42 + r.num(-4, 4), k: r.num(0.5, 0.7), flip: r.pick([1, -1]) }))], foam = range(110, () => { const lo = r.num(0, 360), la = level - 6 - 56 * r.next() ** 1.3; return { at: local(la, lo, 12), big: r.num(3.5, 8.5), z: r.next() }; }).sort((a, b) => a.z - b.z), air = range(12, () => ({ at: local(r.num(0, 54), r.num(0, 360), 11), big: r.num(5, 9) }));
    const draw = (pal) => {
      const Y = [255, 214, 36], far = (c) => Math.hypot(c[0] - Y[0], c[1] - Y[1], 1.6 * (c[2] - Y[2])) * (light(c) > 40 ? 1 : 0.5), [mid] = [...baseOf(pal).tones].map((c, i) => [far(c), pal.tones[i]]).sort((a, b) => b[0] - a[0]).map((v) => v[1]), [dark, , pale] = byLight(pal), wall = mix(mid, WHITE, 0.55), wall2 = mix(mid, WHITE, 0.7), grout = mix(mid, WHITE, 0.28), water = mix(mid, dark, 0.25); // 瓷砖挑离黄色最远的那个颜色，鸭子才跳得出来
      const duck = (x, y) => {
        // 头、身子、尾巴、翅膀、嘴；x 往右是鸭子朝的方向
        const head = Math.hypot(x - 8, y - 23) / 12.5, body = Math.hypot((x + 3) / 23, (y - 2) / 14.5), tail = y > 2 && x < -14 && Math.hypot((x + 23) / 7, (y - 10) / 8) < 1 && x + 30 > (y - 6) * 0.2, wing = Math.hypot((x + 6) / 12, (y - 4.5) / 6.5);
        const beak = Math.hypot((x - 22) / 7, (y - 20.5) / 3.6);
        if (Math.hypot(x - 12.5, y - 26) < 2.6) return Math.hypot(x - 11.6, y - 27.2) < 1.1 ? glow(WHITE) : INK;
        if (hat === 'glass' && Math.abs(y - 26) < 3.4 && x > 6 && x < 19) return INK;
        if (hat === 'glass' && Math.abs(y - 27.4) < 1 && x > -4 && x < 8 && head < 1) return INK;
        if (beak < 1) return Math.abs(y - 20.2) < 0.8 ? [196, 70, 10] : y > 20.2 ? [255, 138, 30] : [240, 104, 18];
        if (Math.hypot((x - 15) / 3, (y - 18.5) / 2) < 1) return [255, 168, 80];
        if (hat === 'cap' && y > 32 && Math.hypot((x - 6) / 9.5, (y - 32) / 9) < 1) return y < 34.5 ? WHITE : mix(dark, mid, 0.5);
        if (hat === 'cap' && Math.hypot(x - 4, y - 41.6) < 2.6) return WHITE;
        if (hat === 'bow' && Math.abs(x - 6) < 8 && Math.abs(y - 35.5) < 1.4 + Math.abs(x - 6) * 0.5) return Math.abs(x - 6) < 1.8 ? [200, 24, 60] : [255, 60, 100];
        if (head < 1) return mix(shade(Y, 0.84), [255, 240, 120], 0.55 + 0.03 * (y - 22) - 0.02 * (x - 8));
        if (wing < 1) return wing > 0.8 && y < 3.5 ? shade(Y, 0.7) : mix(Y, [255, 240, 130], 0.45);
        if (body < 1 || tail) return mix(shade(Y, 0.72), Y, 0.35 + (y + 8) / 16);
        return null;
      };
      return (p) => {
        for (const d of ducks) {
          const u = (gapOf(p.lon, d.lon) * cos(p.lat) * d.flip) / d.k, v = (p.lat - level) / d.k;
          if (Math.abs(u) > 34 || v > 50) continue;
          if (v > -1.5) { const c = duck(u, v - 5); if (c) return c; if (v < 0 && Math.abs(u + 3) < 27) return WHITE; } else if (v > -24) { const c = duck(u + 2.4 * Math.sin(v * 1.3), -v * 1.1 - 7); if (c && v > -13) return mix(c, water, p.row % 2 ? 0.75 : 0.4); }
        }
        if (p.lat < level) {
          for (let i = foam.length - 1; i >= 0; i--) { const f = foam[i], q = f.at(p); if (!q) continue; const d = Math.hypot(...q) / f.big; if (d < 1) return Math.hypot(q[0] / f.big + 0.35, q[1] / f.big - 0.38) < 0.24 ? glow(WHITE) : d > 0.8 ? mix(pale, WHITE, 0.4) : mix(mix(water, WHITE, 0.5), WHITE, 0.35 + 0.35 * (q[1] / f.big)); }
          return p.lat > level - 1.5 ? mix(water, WHITE, 0.6) : n(p.x * 5, p.y * 22, p.z * 5) > 0.25 ? mix(water, WHITE, 0.22) : water;
        }
        for (const b of air) { const q = b.at(p); if (!q) continue; const d = Math.hypot(...q); if (d < b.big) { if (Math.hypot(q[0] + b.big * 0.35, q[1] - b.big * 0.4) < b.big * 0.24) return glow(WHITE); if (d > b.big - 1.7) return mix(pale, WHITE, 0.75); } }
        const y = p.row % 6, x = p.col % 8; return y === 0 || x === 0 ? grout : (Math.floor(p.row / 6) + (p.col >> 3)) % 2 ? wall : wall2;
      };
    };
    return sheet && [easel(sheet, draw, { along: true, dim: 0.88 })];
  } },
  // 迷宫：格子正好 4 格一间，越靠两极一圈的间数越少，和游戏里涂色的格子严丝合缝。颜色照离起点多远一路换过去
  { id: 'maze', name: '迷宫', lat: 75, make(r, lat) {
    const sheet = globe(lat), ROWS = 30, of = cells().filter((c) => c.col === 0 && c.row % 4 === 0).map((c) => c.of / 4), id = (k, i) => k * 100 + mod(i, of[k]), open = new Set(), key = (a, b) => (a < b ? `${a}-${b}` : `${b}-${a}`);
    const near = (k, i) => { const out = [[k, i + 1], [k, i - 1]]; for (const q of [k - 1, k + 1]) if (q >= 0 && q < ROWS) { const a = Math.floor((i * of[q]) / of[k] + 1e-9), b = Math.ceil(((i + 1) * of[q]) / of[k] - 1e-9); for (let j = a; j < b; j++) out.push([q, j]); } return out.map(([a, b]) => [a, mod(b, of[a])]); };
    const long = r.num(0.55, 0.95), start = [r.int(12, 17), Math.round(((FRONT + 90 + r.num(-20, 20)) / 360) * 60)], seen = new Set([id(...start)]), list = [start];
    while (list.length) { const at = r.odds(long) ? list.length - 1 : r.int(0, list.length - 1), c = list[at], go = near(...c).filter((v) => !seen.has(id(...v))); if (!go.length) { list.splice(at, 1); continue; } const v = r.pick(go); seen.add(id(...v)); open.add(key(id(...c), id(...v))); list.push(v); }
    const far = new Map([[id(...start), 0]]), walk = [start]; for (const c of walk) for (const v of near(...c)) if (open.has(key(id(...c), id(...v))) && !far.has(id(...v))) { far.set(id(...v), far.get(id(...c)) + 1); walk.push(v); }
    const end = walk.at(-1), most = far.get(id(...end)), laps = r.pick([2, 3, 4]), trail = new Map([[id(...end), 1]]);
    // 从终点往回走，一步步都是离起点更近的那间：隔一间撒一粒面包屑
    for (let c = end; far.get(id(...c));) { c = near(...c).find((v) => open.has(key(id(...c), id(...v))) && far.get(id(...v)) === far.get(id(...c)) - 1); trail.set(id(...c), 1); }
    // 每间左边一列、下边一行是墙；两间通着的地方墙拆掉
    const rooms = cells().map((p) => {
      const k = p.row >> 2, i = p.col >> 2, x = p.col & 3, y = p.row & 3, me = id(k, i);
      let wall = (x === 0 && y === 0) || (x === 0 && !open.has(key(me, id(k, i - 1))));
      if (y === 0 && x) wall = k === 0 || !open.has(key(me, id(k - 1, Math.floor(((p.col + 0.5) / p.of) * of[k - 1]))));
      return { wall, t: far.get(me) / most, end: me === id(...end), start: me === id(...start), crumb: trail.has(me) && x === 2 && y === 2 };
    });
    const draw = (pal) => {
      const [dark, mid, pale] = byLight(pal), way = [pale, mix(pale, mid, 0.5), mid, mix(mid, dark, 0.55), light(dark) < 60 ? mix(dark, mid, 0.25) : dark], wall = shade(dark, 0.1);
      return ({ i }) => { const { wall: w, t, end: e, start: s, crumb } = rooms[i]; if (w) return wall; if (crumb && !s && !e) return glow(WHITE); if (s) return glow([120, 255, 140]); if (e) return glow([255, 70, 60]); const u = t * laps; return ramp(way, 1 - Math.abs((u % 2) - 1)); };
    };
    return sheet && [easel(sheet, draw, { rim: (pal) => shade(byLight(pal)[0], 0.1) })];
  } },
  { id: 'pitaya', name: '火龙果', lat: 75, tight: 1.12, make(r, lat) {
    const rot = lift(at(r.num(22, 32), FRONT + r.num(-34, 34))), n = noise(r), red = r.odds(0.4), m = r.pick([8, 9, 10]), open = r.num(46, 52);
    const bits = M.meshes.sunflower(520).filter((v) => latOf(v) > 90 - open + 4).map((v) => local(latOf(v) + r.num(-1.2, 1.2), lonOf(v) + r.num(-2, 2), 2));
    const meat = () => (p) => {
      const d = 90 - p.lat; if (d < open) { if (bits.some((b) => { const q = b(p); return q && Math.hypot(...q) < 1.15; })) return [28, 18, 34]; return red ? mix([236, 30, 120], [190, 8, 90], d / open + 0.4 * n(p.x * 5, p.y * 5, p.z * 5)) : mix(WHITE, [240, 226, 236], d / open + 0.3 * n(p.x * 5, p.y * 5, p.z * 5)); }
      if (d < open + 5) return red ? [255, 130, 180] : [255, 176, 210];
      return mix([255, 30, 120], [190, 10, 90], (d - open) / 90 + 0.3 * n(p.x * 4, p.y * 4, p.z * 4));
    };
    // 鳞片：根上玫红，尖上发绿；越外面一层越靠后，尖都往切面这边翘
    const scales = range(4, (k) => { const tip = 90 - open - 3 - k * 17, base = tip - 27, s = M.petals({ n: k > 2 ? m - 2 : m, base, tip, belly: 0.38, foot: 0.8, rows: 3, turn: k / 2 }); return easel(plain(s, lat), () => (p) => { const t = (p.lat - base) / (tip - base); return t > 0.66 ? mix([140, 220, 60], [220, 255, 120], (t - 0.66) * 3) : t > 0.52 ? mix([255, 70, 130], [140, 220, 60], (t - 0.52) / 0.14) : mix([200, 10, 100], [255, 60, 140], t * 1.9); }, { ratio: 0.93 + k * 0.055, rot, along: true, dim: 0.85 }); });
    return all([easel(globe(lat), meat, { ratio: 0.87, rot, along: true, dim: 0.92 }), ...scales]);
  } },
  // 烟花：里面一颗夜空，外面两层是真伸出来的火星，远近不一样，转起来一前一后
  { id: 'nesting', name: '套娃', lat: 75, bare: true, tight: 1.12, make(r, lat) {
    const n = noise(r), K = 4, m = 12, tie = r.int(0, 2), hair = r.pick([[92, 50, 24], [246, 196, 84], [36, 26, 30], [190, 78, 30]]), bloom = r.pick([5, 6, 8]);
    const face = local(28, MID, 60), shell = (rim) => { const s = new Sheet(), rows = Math.max(2, Math.round((rim + 75) / 26)); for (let k = 0; k < rows; k++) hoop(s, m, -75 + ((rim + 75) * k) / rows, -75 + ((rim + 75) * (k + 1)) / rows); s.ring(range(m, (i) => s.node(at(-75, (i * 360) / m))), { color: 0, line: 'line', euler: true }); return s; };
    // 一朵圆瓣花，花心发光；x y 是离花心几度
    const flower = (x, y, big, petal, core) => { const d = Math.hypot(x, y) / big, a = Math.atan2(y, x), edge = 0.72 + 0.26 * Math.cos(a * bloom); return d < 0.26 ? glow(core) : d < edge ? (d > edge - 0.16 ? shade(petal, 0.72) : petal) : null; };
    const dress = (pal, k) => { const all = sweets(pal), c = all[k % 3], other = all[(k + 1) % 3]; return { c, other, trim: light(c) > 150 ? shade(byLight(pal)[0], 0.8) : [255, 236, 170] }; };
    const skirt = (rim, k) => (pal) => {
      const { c, other, trim } = dress(pal, k), wide = 360 / (6 + 2 * k), row = rim - 14;
      return (p) => {
        if (p.lat > rim - 3.2) return glow([255, 226, 140]);
        const x = (mod(p.lon - FRONT + wide / 2, wide) - wide / 2) * cos(p.lat), y = p.lat - row, f = flower(x, y, 9, other, [255, 236, 130]); if (f) return f;
        if (p.lat < rim - 5 && p.lat > rim - 7) return trim;
        // 花两边的叶子，底下一圈小点
        const u = Math.abs(Math.abs(x) - wide * 0.5 * cos(p.lat)); if (Math.hypot(u / 2.6, (y - 1) / 6) < 1) return u < 0.6 ? trim : mix([40, 150, 80], c, 0.2);
        if (Math.abs(p.lat - rim + 27) < 1.6) return mod(p.col, 6) < 3 ? trim : c;
        return shade(c, 0.86 + 0.2 * (p.lat + 75) / 75);
      };
    };
    const doll = (pal) => {
      const { c, other, trim } = dress(pal, 0), cloth = sweets(pal)[tie];
      return (p) => {
        const q = face(p); if (q) {
          const [x, y] = q, d = Math.hypot(x, y);
          if (d < 27) {
            // 眼睛、睫毛、腮红、嘴
            const e = Math.hypot((Math.abs(x) - 9.5) / 3.8, (y - 1) / 5); if (e < 1) return Math.hypot(Math.abs(x) - 8.6, y - 3) < 1.5 ? glow(WHITE) : INK;
            if (Math.abs(x) > 5.5 && Math.abs(x) < 15 && Math.abs(y - 8.6 + ((Math.abs(x) - 10) / 4) ** 2) < 0.9) return hair;
            if (Math.hypot((Math.abs(x) - 16) / 4.6, (y + 7) / 3.6) < 1) return [255, 128, 140];
            if (Math.abs(x) < 4 && Math.abs(y + 10.5 - (x / 3.4) ** 2 * 1.2) < 1.3) return [226, 40, 60];
            if (y > 12 && (d > 21 || Math.abs(x) * 0.62 + 13 < y)) return hair;
            if (y > 5 && d > 22) return hair;
            return [255, 224, 196];
          }
          if (d < 31) return glow(trim);
          const f = flower(mod(Math.atan2(y, x) / RAD / 40 + 0.5, 1) * 26 - 13, d - 41, 8.5, other, [255, 236, 130]); if (d < 52 && f) return f;
        }
        return shade(cloth, p.lat < -30 ? 0.8 : 1);
      };
    };
    return all([easel(globe(lat), doll, { ratio: 0.56, along: true, dim: 0.9 }), ...range(K, (k) => { const R = 0.67 + k * 0.11, rim = [10, -6, -18, -28][k]; return easel(plain(shell(rim), lat), skirt(rim, k + 1), { ratio: R, along: true, dim: 0.88 }); })]);
  } },
  // 招财猫：整颗球就是一只圆滚滚的猫，举着一只爪子
  { id: 'luckycat', name: '招财猫', lat: 75, make(r, lat) {
    const sheet = globe(lat), n = noise(r), coatOf = r.pick(['calico', 'calico', 'gold', 'black', 'pink', 'white']), side = r.pick([1, -1]), sleepy = r.odds(0.5), fur = { calico: WHITE, white: WHITE, gold: [255, 200, 50], black: [44, 40, 52], pink: [255, 164, 190] }[coatOf], line = coatOf === 'black' ? [255, 214, 110] : INK;
    const draw = (pal) => {
      const [dark, mid] = byLight(pal), band = sweets(pal)[0], gold = [255, 214, 70];
      return (p) => {
        const X = gapOf(p.lon, MID) * side, c = cos(p.lat), x = X * c, y = p.lat;
        if (Math.abs(X) < 88) {
          const a = Math.abs(x);
          // 举起来的爪子：三个肉垫
          const px = x - 43, py = y - 24; if (Math.hypot(px / 10.5, (py - 4) / 11) < 1) { if (Math.hypot(px / 4.4, (py - 0.5) / 3.4) < 1 || [[-5.6, 7], [0, 9.4], [5.6, 7]].some(([u, v]) => Math.hypot(px - u, py - v) < 2.1)) return [255, 130, 150]; return Math.hypot(px / 10.5, (py - 4) / 11) > 0.86 ? shade(fur, 0.62) : mix(fur, WHITE, 0.25); }
          if (Math.abs(px + (py + 24) * 0.1) < 7.5 && py < 0 && py > -46) return Math.abs(px + (py + 24) * 0.1) > 5.9 ? shade(fur, 0.62) : mix(fur, WHITE, 0.25);
          // 耳朵
          const ex = Math.abs(a - 19), ey = y - 38; if (ey > 0 && ey < 21 && ex < 12 - ey * 0.57) return ex < 7.6 - ey * 0.52 && ey > 1 && ey < 14 ? [255, 130, 150] : ex > 9.8 - ey * 0.57 ? shade(fur, 0.5) : coatOf === 'calico' && x > 0 ? [240, 140, 50] : fur;
          // 眼睛：笑眯眯的两道弯，或者圆圆的
          if (sleepy ? a > 6 && a < 18 && Math.abs(y - 22 + ((a - 12) / 4) ** 2 * 1.7) < 1.7 : Math.hypot((a - 12) / 4.4, (y - 19) / 5.4) < 1) return !sleepy && Math.hypot(a - 12 + 1.4, y - 21.5) < 1.7 ? glow(WHITE) : line;
          if (Math.hypot(x / 3, (y - 10.5) / 2) < 1) return [255, 120, 140];
          if (y < 9 && y > 2 && Math.abs(y - 5 - (Math.abs(a - 4) / 3) ** 2 * 1.4) < 1 && a < 9) return line;
          if (Math.hypot((a - 18) / 4.4, (y - 9) / 3) < 1) return [255, 150, 160];
          if (a > 21 && a < 32 && (Math.abs(y - 14 - (a - 21) * 0.16) < 0.8 || Math.abs(y - 6 + (a - 21) * 0.1) < 0.8)) return line;
          // 铃铛、抱着的小判金币
          const bell = Math.hypot(x, y + 17) / 7; if (bell < 1) return Math.abs(y + 18) < 0.9 || (Math.abs(x) < 0.9 && y < -18) ? [120, 70, 10] : bell > 0.84 ? [200, 130, 20] : Math.hypot(x + 2.4, y + 14) < 1.5 ? glow(WHITE) : gold;
          const coin = Math.hypot((x + 5) / 11, (y + 38) / 13); if (coin < 1) return coin > 0.86 ? [196, 120, 16] : Math.abs(x + 5) < 5 && [-33, -37.5, -48].some((v) => Math.abs(y - v) < 0.9) || (Math.abs(x + 5) < 0.9 && y > -48 && y < -29) ? [170, 90, 10] : glow([255, 210, 70]);
        }
        if (y < -10 && y > -18) return y > -11.6 || y < -16.4 ? shade(band, 0.7) : band;
        if (coatOf === 'calico' && y > -10 ? n(p.x * 1.7 + 3, p.y * 1.7, p.z * 1.7) > 0.2 && !(Math.abs(x) < 30 && y < 27) : coatOf === 'calico' && n(p.x * 1.7 + 3, p.y * 1.7, p.z * 1.7) > 0.26) return n(p.x * 1.3, p.y * 1.3 + 9, p.z * 1.3) > 0 ? [240, 140, 50] : [60, 50, 58];
        // 背后一条尾巴
        const t = gapOf(p.lon, FRONT + 180) * c; if (Math.abs(t - 9 * Math.sin((y + 50) / 13)) < 5 && y < 6 && y > -52) return Math.abs(t - 9 * Math.sin((y + 50) / 13)) > 3.6 ? shade(fur, 0.6) : mix(fur, WHITE, 0.2);
        return shade(fur, 0.93 + 0.07 * p.y);
      };
    };
    return sheet && [easel(sheet, draw, { along: true, dim: 0.86 })];
  } },
];
