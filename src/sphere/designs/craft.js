// 各国手艺
import { RAD, add, at, chain, cross, dot, lift, spin, turn, unit } from '../vec.js';
import { byLight, chosen } from '../colors.js';
import * as M from '../motifs.js';
import { halves, plain, range } from '../kit.js';
import { Sheet } from '../sheet.js';
import { cellAt, cells, cover, glow, local, mix, noise, paint, ramp, shade } from '../paint.js';
import { easel, globe } from './canvas.js';
import { FRONT, all } from './bands.js';

const { SOLIDS } = M.meshes, WHITE = [255, 255, 255];
/** 玩家亲手挑的颜色原样上，没挑的才调成 alt */
const keep = (pal, c, alt) => (chosen(pal, c) ? c : alt);
const mod = (a, n) => ((a % n) + n) % n;
/** 转一把点，让第一个正对打开页面时的镜头，要偏一点的写 up 度高 */
const facing = (points, up = 0) => { const a = unit(points[0]), b = at(up, FRONT), axis = cross(a, b), deg = Math.acos(Math.max(-1, Math.min(1, dot(a, b)))) / RAD; const q = Math.hypot(...axis) < 1e-6 ? spin([0, 1, 0], deg) : spin(axis, deg); return points.map((p) => turn(q, unit(p))); };
/** 每一格离得最近的那个中心：回 { i 第几个, d 离它几度, o 在它的哪个方向（度，0 朝着它最近的邻居）, edge 离两家的分界线几度 } */
function nearest(centres, roll = 0) {
  const axes = centres.map((c, i) => { const n = centres.map((p, j) => [j === i || dot(p, c) < -0.999 ? 9 : -dot(p, c), j]).sort((a, b) => a[0] - b[0])[0][1], v = Math.abs(dot(centres[n], c)) > 0.999 ? (Math.abs(c[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]) : centres[n], x = unit(add(v, c.map((k) => -k * dot(v, c)))); return [x, cross(c, x)]; });
  return cells().map((p) => {
    const v = [p.x, p.y, p.z]; let i = 0, one = -2, two = -2;
    centres.forEach((c, j) => { const k = dot(c, v); if (k > one) { two = one; one = k; i = j; } else if (k > two) two = k; });
    const d = Math.acos(Math.min(1, one)) / RAD, e = Math.acos(Math.min(1, Math.max(-1, two))) / RAD;
    return { i, d, o: mod(Math.atan2(dot(v, axes[i][1]), dot(v, axes[i][0])) / RAD + roll, 360), edge: (e - d) / 2 };
  });
}

/** 一把点推匀一点，每个种子不一样 */
const relaxed = (dots, r, k = 0.25) => { let P = dots.map((v) => unit(add(v, [r.num(-k, k), r.num(-k, k), r.num(-k, k)]))); for (let i = 0; i < 4; i++) { const m = M.meshes.voronoi(P); P = m.faces.map((f) => unit(f.map((v) => m.points[v]).reduce(add))); } return P; };
/** 一根玻璃棒的断面：t 离正中几成远，o 方向，c 六种颜色 */
const cane = (r) => {
  const n = r.pick([5, 6, 7, 8]), kind = r.pick(['star', 'petal', 'cog', 'petal']), [a, b, d, e, f] = r.pick([[0, 4, 1, 4, 2], [3, 1, 4, 0, 4], [2, 5, 4, 1, 0], [4, 0, 3, 4, 1], [1, 4, 2, 5, 4], [5, 3, 0, 4, 2]]);
  return (t, o, c) => { const w = Math.cos(o * n * RAD), k = Math.abs(mod((o * n) / 360, 1) - 0.5) * 2, edge = { star: 0.4 + 0.42 * k, petal: 0.62 + 0.17 * w, cog: 0.64 + (w > 0 ? 0.12 : -0.1) }[kind]; return t < 0.2 ? glow(c[a]) : t < edge * 0.62 ? c[b] : t < edge ? c[d] : t < 0.84 ? c[e] : c[f]; };
};
/** 线段连成的粗条离这一点几度（里面是负的） */
const limb = (pts, wide) => (x, y) => { let near = 1e9; for (let i = 1; i < pts.length; i++) { const [ax, ay] = pts[i - 1], ux = pts[i][0] - ax, uy = pts[i][1] - ay, t = Math.max(0, Math.min(1, ((x - ax) * ux + (y - ay) * uy) / (ux * ux + uy * uy || 1))); near = Math.min(near, Math.hypot(x - ax - ux * t, y - ay - uy * t)); } return near - wide / 2; };
const together = (...all) => (x, y) => Math.min(...all.map((f) => f(x, y)));
const mirror = (f) => (x, y) => f(Math.abs(x), y);
const FIGURES = {
  deer: together(limb([[-7, -1], [0, 0], [8, -1]], 9), limb([[-8, 1], [-12, 9]], 5), limb([[-12, 10], [-18, 8.5]], 4), limb([[-8, -3], [-9, -10], [-8, -17]], 2.8), limb([[-3.5, -3], [-4, -10], [-3, -17]], 2.4), limb([[6, -3], [5.5, -10], [7, -17]], 2.4), limb([[10, -2], [11.5, -10], [11, -17]], 2.8), limb([[12, 1], [15, 4]], 2.2),
    limb([[-11, 12], [-13, 17], [-18, 20], [-19, 24]], 1.7), limb([[-13, 17], [-13, 23]], 1.6), limb([[-10, 12], [-6, 17], [-1, 19], [1, 24]], 1.7), limb([[-6, 17], [-6.5, 23]], 1.6)),
  sun: (x, y) => { const d = Math.hypot(x, y), o = Math.atan2(y, x) / RAD, t = Math.abs(mod(o / 30, 1) - 0.5) * 2; return Math.min(d - 9, (d - 9 - 9 * t) * 0.75); },
  bird: together(limb([[0, 7], [0, -6]], 6.5), limb([[0, 9], [3, 12.5]], 4), limb([[4, 13], [7, 11.5]], 1.8), mirror(limb([[1, 4], [10, 9], [19, 5]], 4)), mirror(limb([[8, 7], [9, -3]], 3)), mirror(limb([[13, 7], [14.5, -2]], 3)), mirror(limb([[18, 5], [20, -3]], 3)), mirror(limb([[0, -6], [5, -16]], 2.8)), limb([[0, -6], [0, -17]], 2.8)),
  peyote: (x, y) => { const d = Math.hypot(x, y), o = Math.atan2(y, x); return (d - 10 - 3.2 * Math.cos(o * 8)) * 0.8; },
  corn: together(limb([[0, 11], [0, 0]], 8.5), limb([[0, 0], [0, -14]], 2.4), mirror(limb([[0, -9], [6, -4], [9, 4]], 2.8)), mirror(limb([[0, -13], [7, -11], [11, -5]], 2.6))),
  snake: limb(range(25, (i) => [-17 + i * 1.4, 5 * Math.sin(i * 0.78)]), 4.4),
};

/** 一个圆盘：q 个节点围一块，太大的外面再接一圈 */
const disc = (y, q, lat) => { const s = new Sheet(), y0 = Math.min(y, -70), P = (a, i) => at(a, (i * 360) / q); s.face(range(q, (i) => P(y0, i)), { color: 0, line: 'line', euler: true }); if (y > y0) for (let i = 0; i < q; i++) s.face([P(y0, i), P(y0, i + 1), P(y, i + 1), P(y, i)], { color: 0, line: 'line', euler: [true, false, true, false] }); return plain(s, lat); };
/** 毛衣的图，一个字符一针 */
const CHARTS = {
  star: ['............#...........', '......#....###....#.....', '......##...###...##.....', '......###.#####.###.....', '......####.###.####.....', '......#####.#.#####.....', '...#...#####.#####...#..', '....###.####.####.###...', '.....####.##.##.####....', '......#####.#.#####.....', '.......####...####......', '#............#...........'.slice(0, 24)],
  deer: ['..#.#.....#.#...........', '..#.##...##.#...........', '...##.#.#.##............', '....##..##..............', '.....####...............', '...######...............', '...#######..............', '.....#####..........#...', '......##########.####...', '......##############....', '.......############.....', '.......############.....', '.......###.....####.....', '......##.#.....#..##....', '......#..#.....#...#....', '.....##..##....##..##...'],
  tree: ['.......#........', '......###.......', '.....#####......', '....###.###.....', '......###.......', '.....#####......', '....#######.....', '...####.####....', '.....#####......', '....#######.....', '..####.#.####...', '.......#........', '.......#........'],
  heart: ['..###...###.....', '.#####.#####....', '.###########....', '.###########....', '..#########.....', '...#######......', '....#####.......', '.....###........', '......#.........'],
};
CHARTS.star = [...CHARTS.star.slice(0, 11), '............#...........', ...CHARTS.star.slice(0, 11).reverse()];
const BORDERS = [['#.', '.#', '########', '........', '#...#...', '##.###.#', '########'], ['########', '........', '#......#', '##....##', '.##..##.', '..####..', '...##...', '........', '########'], ['##..##..', '..##..##', '........', '########', '.#.#.#.#', '########']];
/** 地画：只有线，回离线几度 */
const loop = (n, f) => range(n + 1, (i) => f(i / n)), W = 1.7;
const GLYPHS = [
  // 蜂鸟：长嘴、两把扇子一样的翅膀、散开的尾巴
  together(limb([[-36, 0], [-16, 1], [-12, 4], [-7, 3], [-3, 5]], W), limb([[-36, 0], [-16, -1], [-12, -4], [-7, -3], [-3, -5]], W), limb([[14, 4], [18, 2.6]], W), limb([[14, -4], [18, -2.6]], W),
    ...[1, -1].flatMap((s) => [limb([[-3, 5 * s], [-7, 27 * s], [-1, 28 * s], [1, 9 * s], [6, 25 * s], [11, 23 * s], [6, 8 * s], [16, 19 * s], [20, 15 * s], [14, 4 * s]], W)]), limb([[18, 2.6], [31, 11], [34, 6.5], [22, 1.4], [36, 2], [36, -2], [22, -1.4], [34, -6.5], [31, -11], [18, -2.6]], W)),
  // 猴子：九圈的卷尾巴，两只手往前伸
  together(limb(loop(70, (t) => { const o = t * Math.PI * 5.2 + 2.6, d = 2 + 11 * t; return [16 + d * Math.cos(o), 12 + d * Math.sin(o)]; }), W), limb([[8, 3], [2, -4], [-6, -2], [-12, 5], [-15, 9]], W), limb([[13, -1], [6, -12], [-4, -10], [-10, -5]], W), limb(loop(16, (t) => [-19 + 5 * Math.cos(t * 2 * Math.PI), 12 + 5 * Math.sin(t * 2 * Math.PI)]), W),
    limb([[-13, 3], [-22, 0], [-29, 3]], W), limb([[-10, -4], [-20, -8], [-28, -6]], W), ...[[-29, 3], [-28, -6]].flatMap(([x, y]) => [-1, 0, 1].map((i) => limb([[x, y], [x - 5, y + i * 4]], W))), limb([[2, -12], [0, -20], [-7, -21]], W), limb([[8, -9], [9, -19], [3, -24]], W)),
  // 蜘蛛
  together(limb(loop(20, (t) => [8 * Math.cos(t * 2 * Math.PI), -11 + 9 * Math.sin(t * 2 * Math.PI)]), W), limb(loop(14, (t) => [4.6 * Math.cos(t * 2 * Math.PI), 3.4 + 5 * Math.sin(t * 2 * Math.PI)]), W), mirror(limb([[4, 6], [12, 15], [9, 28]], W)), mirror(limb([[4.6, 4], [17, 9], [20, 23]], W)), mirror(limb([[4.6, 2], [18, 0], [25, -14]], W)), mirror(limb([[4, 0], [14, -7], [18, -26]], W)), mirror(limb([[1.6, 8], [4, 12]], W))),
];
/** 以正面一点为中心的方向和远近：背面是对称的另一朵。回每一格 { d 离中心几度（最多 90）, o 哪个方向, back } */
const rosette = (up, off = 0) => { const to = local(up, FRONT + off); return cells().map((p) => { const [x, y] = to(p), all = Math.hypot(x, y); return { d: Math.min(all, 180 - all), o: mod(Math.atan2(y, x) / RAD + 90, 360), back: all > 90 }; }); };
export default [
  { id: 'temari', name: '手鞠球', lat: 60, make(r, lat) {
    // 真手鞠先用金线把球分成几份，再拿彩线在每个中心绣菊花：一圈一圈的尖角套着往外长，两股线一上一下压着走
    const sheet = globe(lat), kind = r.pick(['two', 'six', 'six', 'twelve']), centres = facing(kind === 'two' ? [[0, 0, 1], [0, 0, -1]] : (kind === 'six' ? SOLIDS.octa() : SOLIDS.icosa()).points);
    const [n, far, rows, wide] = { two: [r.pick([10, 12]), 78, 9, 2.5], six: [8, 42, 7, 2.1], twelve: [5, 29.5, 5, 2] }[kind], near = nearest(centres), inner = kind === 'two' ? 6 : 3, reach = far - inner - rows * wide, wrapd = noise(r), set = r.int(0, 2);
    const draw = (pal) => {
      const [dark, mid, pale] = byLight(pal), base = keep(pal, dark, shade(dark, 0.42)), gold = [255, 214, 110];
      const A = [mix(mid, WHITE, 0.15), mid, mix(mid, pale, 0.5), pale, mix(pale, WHITE, 0.6)], B = [shade(dark, 1.1), mix(dark, mid, 0.35), mix(dark, pale, 0.5), pale, WHITE], sets = [[A, B], [B, A], [[...A].reverse(), B]][set];
      return (p) => {
        const q = near[p.i], step = 360 / n, star = (k) => { const t = Math.abs(mod(q.o + (k * step) / 2, step) - step / 2) / (step / 2); return (q.d - inner - reach * t ** 1.15) / wide; }; // 尖角：t 从谷到尖
        const a = star(0), b = star(1), inA = a > 0 && a < rows, inB = b > 0 && b < rows, side = mod(Math.floor((q.o * 2 * n) / 360), 2);
        const pick = inA && inB ? (side ? 0 : 1) : inA ? 0 : inB ? 1 : null;
        if (pick != null) { const k = pick ? b : a, c = sets[pick][Math.min(4, Math.floor((Math.floor(k) * 5) / rows))]; return shade(c, k % 1 < 0.28 ? 0.72 : 1); }
        if (q.d < inner) return glow(gold);
        const w = wrapd(p.x * 5, p.y * 30, p.z * 5), line = Math.min(q.edge, q.d > far - 6 ? Math.abs(mod(q.o + step / 4, step / 2) - step / 4) * Math.sin(q.d * RAD) : 9);
        return line < 0.8 ? gold : shade(base, 1 + 0.35 * w);
      };
    };
    return sheet && [easel(sheet, draw)];
  } },
  { id: 'kiriko', name: '江户切子', lat: 90, make(r, lat) {
    // 江户切子：透明玻璃外面薄薄套一层蓝的、红的，拿砂轮磨出透亮的刻痕。框架就是刻痕：正中一朵菊，一圈柳叶，外面一圈圈菱形的鱼子
    const s = new Sheet(), n = r.pick([14, 16]), P = (d, i) => at(90 - d, (i * 360) / n), face = (list, tone) => s.fan(list.map(([d, i]) => P(d, i)), { color: tone, line: 'line' }), sway = r.pick([0, 0, 1, -1]), [a, b, c, e] = r.pick([[17, 29, 60, 72], [18, 34, 62, 75]]), flip = r.int(0, 1);
    for (const back of [1, -1]) {
      const Q = (d, i) => [back > 0 ? d : 180 - d, i];
      for (let i = 0; i < n; i++) {
        const j = i + sway;
        face([Q(0, 0), Q(a, i), Q(a, i + 1)], (i + flip) % 2 ? 'deep' : 'body'); // 菊
        face([Q(a, i), Q(b, i - 0.5), Q(b, i + 0.5)], 'soft'); face([Q(a, i), Q(a, i + 1), Q(b, i + 0.5)], 'deep');
        const m1 = b + (c - b) * 0.36, m2 = b + (c - b) * 0.68, w = 0.27, o = 0.5; // 柳叶：两头尖、中间鼓
        const leaf = (x) => [Q(b, i + o), Q(m1, i + o + sway * 0.36 + x), Q(m2, i + o + sway * 0.68 + x * 0.9), Q(c, j + o)];
        const R = leaf(w), L = leaf(-w), next = L.map(([d, x]) => [d, x + 1]);
        face([L[0], R[1], R[2], R[3], L[2], L[1]], 'cut');
        face([R[0], R[1], next[1], next[0]], 'deep'); face([R[1], R[2], next[2], next[1]], 'body'); face([R[2], R[3], next[3], next[2]], 'deep');
      }
      const rows = [c, e, 90]; // 外圈的菱形
      for (let i = 0; i < n; i++) { const h = i + 0.5; face([Q(c, h), Q(c, h + 1), Q(e, h + 0.5)], 'body'); face([Q(c, h), Q(e, h + 0.5), Q(90, h), Q(e, h - 0.5)], (i + flip) % 2 ? 'soft' : 'body'); if (back > 0) face([Q(90, h), Q(e, h + 0.5), Q(90, h + 1), [180 - e, h + 0.5]], 'deep'); }
    }
    const sheet = plain(s, 90);
    return sheet && lat > 80 ? [{ ratio: 1, sheet, rot: chain(lift(at(0, FRONT)), spin([0, 1, 0], r.num(-6, 6) + r.num(-12, 12))), proto: { shell: 6 }, colors: (pal) => { const [dark, mid, pale] = byLight(pal), cut = mix(pale, WHITE, 0.7), t = { line: cut, cut: keep(pal, pale, mix(pale, WHITE, 0.45)), soft: mix(mid, pale, 0.35), body: keep(pal, mid, mix(dark, mid, 0.75)), deep: keep(pal, dark, mix(shade(dark, 0.75), mid, 0.12)) }; return (tone) => [...t[tone].map(Math.round), 255]; } }] : null;
  } },
  { id: 'lotfollah', name: '孔雀穹顶', lat: 60, hues: [{ line: [160, 240, 230], tones: [[0, 150, 160], [230, 200, 90], [30, 60, 140]] }, { line: [190, 215, 255], tones: [[28, 78, 190], [225, 238, 255], [84, 140, 235]] }], make(r, lat) {
    // 伊斯法罕那座穹顶：沙色的底上一圈圈柠檬形的花，越靠近顶心越小；天窗漏下来的一道光是孔雀的尾巴
    const sheet = globe(lat), n = r.pick([10, 12]), map = rosette(r.num(-2, 2), r.num(-6, 6)), k = n / 360, tall = r.num(1.15, 1.35), hub = r.num(11, 13.5), log = (d) => (Math.log(Math.tan((d / 2) * RAD)) / RAD) * k / tall, top = log(hub) - 0.35, kind = r.int(0, 2), thin = r.num(0.2, 0.28);
    const draw = (pal) => {
      const [dark, mid, pale] = byLight(pal), sand = keep(pal, pale, mix(mix(pale, mid, 0.12), [236, 196, 130], 0.45)), blue = keep(pal, dark, shade(dark, 0.85)), white = mix(pale, WHITE, 0.85), gold = [255, 206, 92];
      return (p) => {
        const { d, o, back } = map[p.i], ray = !back && d > hub ? cover((Math.min(o, 360 - o) - 7 - d * 0.1) * Math.sin(d * RAD), 3) : 0, lit = (c) => mix(c, [255, 224, 130], ray * 0.42);
        if (d > 87) return gold; if (d > 85) return blue;
        if (d > 76) { const u = Math.abs(mod(o * k * 2, 1) - 0.5) * 2; return u < 0.62 && d > 77.5 && d < 84 ? ((p.col + p.row) % 2 ? glow(gold) : blue) : mid; } // 一圈透光的花窗
        if (d < hub) { const s = Math.cos(o * 8 * RAD) * 0.5 + 0.5, e = d / hub; let c = mix(white, blue, cover(d - hub + 1.6)); c = mix(c, mid, cover(d - hub * (0.52 + 0.24 * s))); return d < hub * (0.24 + 0.16 * s) ? glow(mix(gold, WHITE, 0.4 * (1 - e))) : c; }
        const v = log(d) - top, half = (180 * Math.sin(d * RAD)) / n, one = (j) => { const u = mod(o * k + mod(j, 2) / 2, 1) - 0.5, h = (v - j) * 1.12; return { u, h, e: (1 - thin - Math.abs(u) * 2 - Math.abs(h) ** 1.7 * 0.8) * half }; }, j = Math.floor(v), a = one(j), b = one(j + 1), q = a.e > b.e ? a : b; // e 离柠檬的边几度，里面是正的
        if (d > 72 && q.e < 1) return lit(sand);
        const line = half > 5 ? 1.6 : 0, g = Math.hypot(q.u * 2, q.h * 0.8) * half, way = Math.atan2(q.h, q.u * 2);
        let c = mix(sand, line ? white : blue, cover(-q.e)); if (line) c = mix(c, blue, cover(line - q.e));
        if (half > 9) c = mix(c, mid, cover(Math.abs(q.e - line - 2) - 0.7));
        if (half > 7) c = mix(c, white, cover(g - half * (0.3 + 0.13 * Math.cos(way * (kind > 1 ? 4 : 6)))));
        if (half > 4) c = mix(c, gold, cover(g - half * 0.15));
        return ray > 0.6 ? glow(lit(c)) : lit(c);
      };
    };
    return sheet && [easel(sheet, draw)];
  } },
  { id: 'tiffany', name: '蜻蜓灯', lat: 90, hues: [{ line: [95, 224, 194], tones: [[31, 79, 134], [243, 213, 107], [217, 95, 159]] }, { line: [242, 182, 50], tones: [[43, 111, 224], [111, 208, 138], [142, 16, 34]] }], tight: 1.1, make(r, lat) {
    // 蒂凡尼的蜻蜓灯：彩色玻璃一片片用铅条焊成灯罩，一圈蜻蜓头朝下，红眼睛，翅膀半透明；底下一根铜灯柱
    const n = r.pick([4, 5]), step = 360 / n, w = step / 56, low = -12, wob = noise(r), spots = nearest(relaxed(M.meshes.sunflower(260), r, 0.06)), tint = range(260, () => r.num(0, 1)), swap = r.odds(0.5);
    const shell = M.bricks({ n: 12, lats: [low, 15, 42, 69], shift: 0, wide: 1, tall: 1 }); shell.ring(range(12, (i) => shell.node(at(69, (i - 0.5) * 30))), { color: 0, line: 'line', euler: true });
    const wing = (x, y, lean, long) => { const c = Math.cos(lean * RAD), s = Math.sin(lean * RAD), u = x * c + y * s, v = y * c - x * s; return (Math.hypot(u / long - 1, v / 4.4) - 1) * 4.4; };
    const skin = (pal) => {
      const [dark, mid, pale] = byLight(pal), lead = shade(dark, 0.16), glass = swap ? [pale, mid, mix(mid, dark, 0.6), dark] : [mid, mix(mid, pale, 0.6), mix(mid, dark, 0.5), dark];
      return (p) => {
        const y = p.lat - 20, x = Math.abs(((mod(p.lon - FRONT + step / 2, step) - step / 2) * Math.cos(p.lat * RAD)) / w), t = (p.lat - low) / 81;
        if (p.lat < low + 3) return mix([150, 104, 52], [220, 170, 90], (p.col % 4) / 4);
        if (p.lat > 72) return [120, 84, 44];
        if (Math.hypot(x - 2.7, y + 17) < 2.7) return glow([255, 60, 30]);
        const trunk = Math.max(x - (y < -6 ? 3 : 1.9 - y * 0.02), Math.abs(y - 6) - 23);
        if (trunk < 0) return mod(y, 4.5) < 1.5 ? lead : mix(dark, [40, 150, 130], 0.4);
        const a = Math.min(wing(x, y + 9, -10, 12.5), wing(x, y + 1, 16, 11.5));
        if (a < 0) return a > -1.3 ? lead : mod(x * 0.8 + y * 0.3, 4) < 0.9 ? mix(pale, mid, 0.5) : glow(mix(pale, WHITE, 0.5));
        const q = spots[p.i]; if (trunk < 1.2 || a < 1.2 || q.edge < 0.75) return lead;
        const c = ramp(glass, t * 0.9 + 0.25 * (tint[q.i] - 0.5) + 0.12 * wob(p.x * 4, p.y * 4, p.z * 4));
        return tint[q.i] > 0.93 ? glow([255, 196, 70]) : shade(c, 0.85 + 0.3 * tint[(q.i * 7) % 260]);
      };
    };
    // 灯柱：一串小圆片摞起来，底下一个大圆盘
    const post = (R, y, m) => ({ ratio: R, sheet: disc(y, m, lat), colors: () => (c) => [...(c === 'line' ? [168, 116, 58] : [120, 82, 42]), 255] });
    return all([
      { ratio: 0.8, sheet: plain(shell, lat), cells: (pal) => paint(skin(pal)), colors: (pal) => { const f = skin(pal); return (_, v) => { const c = f(cellAt(M.latOf(v), M.lonOf(v))); return [...shade(c, 0.8).slice(0, 3).map(Math.round), 255]; }; }, proto: { shell: 6 } },
      post(0.44, -78, 6), post(0.55, -80, 6), post(0.66, -81, 6), post(0.77, -81, 6), post(0.88, -80, 6), post(0.98, -76, 8), post(1.06, -62, 12),
    ]);
  } },
  { id: 'egg', name: '沙皇彩蛋', lat: 90, hues: [{ line: [230, 250, 255], tones: [[120, 210, 255], [240, 252, 255], [50, 110, 220]] }, { line: [229, 183, 81], tones: [[111, 208, 203], [197, 61, 67], [25, 55, 142]] }], tight: 1.1, make(r, lat) {
    // 法贝热的彩蛋：蛋壳上下打开，金丝笼里藏着一篮发光的花，这就是「惊喜」。每层各转各的
    const winter = r.odds(0.5), n = r.pick([10, 12]), m = r.pick([12, 16]), many = r.pick([5, 6]), flakes = [[-33, many, 20, 0], [64, 4, 15, 0.5]].flatMap(([y, q, big, off]) => range(q, (i) => ({ to: local(y, FRONT + ((i + off) * 360) / q, 32), big: big * r.num(0.9, 1.08), turn: r.pick([0, 30]) }))), GOLD = [255, 200, 92];
    const arm = (x, y, l) => Math.min(limb([[0, 0], [l, 0]], 2)(x, y), limb([[l * 0.5, 0], [l * 0.76, l * 0.26]], 1.8)(x, y), limb([[0, 0], [l * 0.3, 0]], 4)(x, y));
    const skin = (pal) => {
      const [dark, mid, pale] = byLight(pal), ice = mix(pale, WHITE, 0.35);
      return (p) => {
        const c = Math.cos(p.lat * RAD), up = Math.abs(p.lat), edge = p.lat < 0 ? -p.lat - 3 : p.lat - 47;
        if (edge < 3.2) return (p.col >> 1) % 2 ? glow([255, 246, 214]) : GOLD;
        if (winter) {
          let d = 9; for (const f of flakes) { const q = f.to(p); if (!q) continue; const o = Math.abs(mod(Math.atan2(q[1], q[0]) / RAD + f.turn, 60) - 30) * RAD, l = Math.hypot(...q); d = Math.min(d, arm(l * Math.cos(Math.PI / 6 - o), l * Math.sin(Math.PI / 6 - o), f.big)); }
          return d < 0.1 ? glow(WHITE) : mix(mix(mid, dark, 0.15 + 0.5 * cover(up - 40, 60)), ice, 0.45 * cover(d - 2.5, 5));
        }
        const u = mod((p.lon * m) / 360, 1) - 0.5, v = Math.log(Math.tan((45 + up / 2) * RAD)) / RAD * m / 360, a = Math.abs(mod(u + v, 1) - 0.5), b = Math.abs(mod(u - v, 1) - 0.5), size = (360 * c) / m; // 金丝斜格
        if (Math.min(a, b) * size < 1.1) return GOLD;
        if (Math.hypot(0.5 - a, 0.5 - b) * size < 2.6) return glow([255, 240, 200]);
        return mix(dark, mid, 0.35 + 0.3 * Math.sin(p.lon * 0.5 * m * RAD * 2 + up * 0.25)); // 珐琅底下刻的波纹
      };
    };
    const painted = (sheet) => ({ sheet: plain(sheet, lat), proto: { shell: 6 }, cells: (pal) => paint(skin(pal)), colors: () => () => [...GOLD, 255] });
    const cup = M.bricks({ n: 12, lats: [-75, -50, -26, -3], shift: 0, wide: 1, tall: 1 }), cap = M.bricks({ n: 12, lats: [47, 75], shift: 0, wide: 1, tall: 1 });
    for (const [s, y] of [[cup, -75], [cap, 75]]) s.ring(range(12, (i) => s.node(at(y, (i - 0.5) * 30))), { color: 0, line: 'line', euler: true });
    // 笼子的弯肋、花、篮子、底座
    const cage = new Sheet(); for (let i = 0; i < n; i++) { const p = [8, 29, 50].map((y) => cage.node(at(y, (i * 360) / n))); cage.line(p[0], p[1], { color: 'gold' }); cage.line(p[1], p[2], { color: 'gold' }); for (const y of [8, 50]) cage.line(cage.node(at(y, (i * 360) / n)), cage.node(at(y, ((i + 1) * 360) / n)), { color: 'gold', euler: true }); }
    const bloom = (k, y, size, off, main) => { const s = new Sheet(), hearts = []; for (const [q, h] of y.entries()) range(k[q], (i) => { const mid = at(h, ((i + off + q / 2) * 360) / k[q]), x = unit(cross([0, 1, 0], mid)), z = cross(mid, x); hearts.push(mid); s.face(range(15, (j) => { const o = [0, 20, 52][j % 3] * RAD + Math.floor(j / 3) * 72 * RAD, d = (j % 3 ? 1 : 0.5) * size * RAD; return unit(add(mid.map((v) => v * Math.cos(d)), add(x.map((v) => v * Math.sin(d) * Math.cos(o)), z.map((v) => v * Math.sin(d) * Math.sin(o))))); }), { color: 'petal', line: 'heart' }); }); const c = (pal) => (main ? byLight(pal)[1] : mix(byLight(pal)[2], WHITE, 0.6)); return { sheet: plain(s, lat), colors: (pal) => (tone) => [...(tone === 'heart' ? shade(c(pal), 0.8) : c(pal)).map(Math.round), 255], cells: (pal) => paint((p) => { const d = Math.acos(Math.min(1, Math.max(...hearts.map((h) => dot(h, [p.x, p.y, p.z]))))) / RAD; return d < 4.6 ? glow([255, 206, 84]) : mix(shade(c(pal), 0.72), c(pal), (d - 4) / 9); }) }; };
    const gems = () => ({ colors: () => { const c = { gold: GOLD, line: GOLD, 0: mix(GOLD, [120, 70, 20], 0.35), 1: mix(GOLD, [120, 70, 20], 0.6) }; return (tone) => [...c[tone].map(Math.round), 255]; } });
    const foot = (R, y, q) => ({ ratio: R, sheet: disc(y, q, lat), ...gems() }), basket = M.lattice({ n: 12, lats: [-52, -34, -17, 0], fill: (k, i) => (i + k) % 2 });
    return all([{ ratio: 0.42, sheet: plain(basket, lat), ...gems() }, { ratio: 0.5, ...bloom([7, 3], [13, 59], 18.5, 0) }, { ratio: 0.6, ...bloom([6], [38], 17, 0.3, true) }, { ratio: 1, ...painted(cup) }, { ratio: 1.09, sheet: plain(cage, lat), ...gems() }, { ratio: 1.3, ...painted(cap) }, foot(1.12, -78, 6), foot(1.24, -65, 12)]);
  } },
  { id: 'huichol', name: '珠绣', lat: 60, make(r, lat) {
    // 墨西哥惠乔尔人的珠绣：一粒一粒小珠子贴出鹿、太阳、花，再绕着轮廓一圈换一个颜色贴到满，整颗球都在发光。鹿角高、鸟尾巴长，各挪几度才在正中
    const sheet = globe(lat), many = r.pick([8, 9, 10]), raw = relaxed(M.meshes.sunflower(many), r), first = r.pick(['deer', 'sun', 'bird']), dots = facing(raw, { deer: -5, sun: 0, bird: 3 }[first]), rest = ['peyote', 'corn', 'sun', 'snake', 'deer', 'bird', 'peyote', 'corn'], off = r.int(0, 7), step = r.pick([2.25, 2.6, 3]);
    const spots = dots.map((v, i) => { const kind = i ? rest[(i + off) % 8] : first, size = i ? r.num(0.95, 1.1) : 1.35, flip = r.pick([1, -1]), to = local(M.latOf(v), M.lonOf(v), 90), hue = r.int(0, 5); return { kind, size, flip, to, hue }; });
    const map = cells().map((p) => { let best = null; for (const s of spots) { const q = s.to(p); if (!q) continue; const d = FIGURES[s.kind]((q[0] * s.flip) / s.size, q[1] / s.size) * s.size; if (!best || d < best.d) best = { d, s, x: q[0], y: q[1] }; } return best; });
    const draw = (pal) => {
      const [dark, mid, pale] = byLight(pal), ink = shade(dark, 0.2), dye = [mid, mix(mid, pale, 0.55), pale, mix(pale, WHITE, 0.75), mix(dark, mid, 0.55), dark, ink];
      return (p) => {
        const { d, s, x, y } = map[p.i], bead = (c) => shade(c, (p.row + p.col) % 2 ? 1 : 0.86);
        if (d < 0) return -d < 1.4 ? bead(WHITE) : glow(bead(mod(Math.floor((x + y) / 3), 2) && mod(Math.floor((x - y) / 3), 2) ? pale : mix([255, 70, 40], mid, 0.35)));
        const k = Math.floor(d / step); return bead(k ? dye[(k + s.hue) % 7] : ink);
      };
    };
    return sheet && [easel(sheet, draw)];
  } },
  { id: 'nazca', name: '纳斯卡', lat: 60, hues: [{ line: [255, 241, 207], tones: [[184, 72, 40], [160, 216, 239], [31, 79, 58]] }, { line: [63, 143, 224], tones: [[226, 123, 88], [169, 205, 240], [102, 57, 38]] }, { line: [255, 224, 180], tones: [[222, 170, 110], [255, 236, 204], [150, 92, 60]] }], make(r, lat) {
    // 秘鲁沙漠上的地画：一笔画出来的蜂鸟、猴子、蜘蛛，大得只有从天上才看得见。远看是一颗荒凉的星球，近看有人留了记号
    const n = noise(r), sheet = globe(lat), first = r.int(0, 2), dots = facing(relaxed(M.meshes.sunflower(7), r, 0.08)), spots = dots.map((v, i) => ({ to: local(M.latOf(v), M.lonOf(v), 62), kind: (i + first) % 3, turn: r.num(-0.35, 0.35) + (i ? r.num(0, 6) : 0), size: i ? r.num(0.8, 0.95) : 1.2, flip: r.pick([1, -1]) }));
    const roads = range(6, () => unit([r.num(-1, 1), r.num(-1, 1), r.num(-1, 1)])), crater = range(9, () => ({ to: local(r.num(-70, 70), r.num(0, 360), 14), big: r.num(3, 8) }));
    const map = cells().map((p) => { let line = 9; for (const s of spots) { const q = s.to(p); if (!q) continue; const c = Math.cos(s.turn), k = Math.sin(s.turn), x = ((q[0] * c + q[1] * k) * s.flip) / s.size, y = (q[1] * c - q[0] * k) / s.size; line = Math.min(line, GLYPHS[s.kind](x, y) * s.size); } return line; });
    const draw = (pal) => {
      const [dark, mid, pale] = byLight(pal), ground = [shade(dark, 0.45), mix(dark, mid, 0.35), mix(dark, mid, 0.75), mid, mix(mid, pale, 0.4)];
      return (p) => {
        const h = n(p.x * 1.6, p.y * 1.6, p.z * 1.6, 3), l = map[p.i];
        if (l < 0.2) return glow(mix(pale, WHITE, 0.55));
        let c = ramp(ground, 0.4 + h * 0.75 + 0.08 * n(p.x * 22, p.y * 22, p.z * 22));
        for (const a of roads) { const e = Math.abs(Math.asin(dot(a, [p.x, p.y, p.z]))) / RAD; if (e < 0.75 && l > 5) c = mix(c, pale, 0.5); }
        return l < 4 ? mix(shade(c, 0.6), c, l / 4) : c; // 线边上刮开的深色石头
      };
    };
    return sheet && [easel(sheet, draw)];
  } },
  { id: 'murrine', name: '千花玻璃', lat: 60, make(r, lat) {
    // 威尼斯的千花玻璃：彩色玻璃棒切成片，每片断面都是一朵小花，挤在一起化成一个球
    const sheet = globe(lat), many = r.int(56, 72), dots = facing(relaxed(M.meshes.sunflower(many), r, 0.1), 8), near = nearest(dots), kinds = range(6, () => cane(r)), who = dots.map(() => r.int(0, 5)), big = (Math.sqrt(4 / many) / RAD) * 0.98, dim = dots.map(() => r.num(0.86, 1.08));
    const draw = (pal) => {
      const [dark, mid, pale] = byLight(pal), c = [dark, mid, pale, mix(mid, dark, 0.5), mix(pale, WHITE, 0.8), mix(mid, pale, 0.5)], gap = shade(dark, 0.32);
      return (p) => { const q = near[p.i], a = kinds[who[q.i]](q.d / big, q.o, c); return a[3] ? a : mix(shade(a, dim[q.i]), gap, cover(q.edge - 0.8)); };
    };
    return sheet && [easel(sheet, draw)];
  } },
  { id: 'sweater', name: '雪花毛衣', lat: 15, bare: true, make(r, lat) {
    // 挪威毛衣：一格就是一针。八角雪花、驯鹿、松树一圈圈织上去；应力系统低的时候是一条围脖，高了织满整颗球
    const sheet = lat < 60 ? plain(M.bricks({ n: 12, lats: lat < 30 ? [-15, 15] : [-30, -10, 10, 30], shift: 0, wide: 1, tall: 1 }), lat) : globe(lat), swap = r.odds(0.4), main = r.pick(['star', 'deer']), side = r.pick(['tree', 'heart']), [a, b] = r.pick([[0, 1], [1, 2], [2, 0], [0, 2]]);
    // 从上往下一行行排，正中是大花；花边上下对称，小花都朝上
    const gap = [['.', 0], ['.', 0]], edge = (k) => BORDERS[k].map((s) => [s, 1]), low = lat < 30, small = CHARTS[side].map((s) => [s, 1]), above = [...edge(b).reverse(), ...gap, ...small, ...gap, ...edge(a).reverse(), ...gap], below = [...gap, ...edge(a), ...gap, ...small, ...gap, ...edge(b)];
    const heart = CHARTS[low ? 'deer' : main].map((s) => [s, 0]), rows = low ? [['#', 1], ['.', 0], ...heart, ['.', 0], ['#', 1]] : [...above, ...heart, ...below], top = 60 + Math.floor(rows.length / 2);
    const draw = (pal) => {
      const [dark, mid, pale] = byLight(pal), white = keep(pal, pale, mix(pale, WHITE, 0.5)), wool = swap ? white : keep(pal, dark, shade(dark, 0.85)), yarn = swap ? [dark, mid] : [white, mid];
      return (p) => {
        const i = top - 1 - p.row, d = i < 0 ? -i : i - rows.length + 1, [s, tone] = rows[i] ?? [d % 6 === 3 ? '#.......' : d % 6 === 0 ? '....#...' : '.', 0];
        return shade(s[p.col % s.length] === '#' ? yarn[tone] : wool, (p.col % 2 ? 1 : 0.88) * (p.row % 2 ? 1 : 0.95));
      };
    };
    return sheet && [easel(sheet, draw)];
  } },
  { id: 'kente', name: '肯特布', lat: 15, tight: 1.12, make(r, lat) {
    // 加纳的肯特布：织成一条条窄带子，一段横条、一段花，再拼到一起。这里六条带子朝六个方向绕成一个球
    const half = 14.4, strip = plain(M.bricks({ n: 12, lats: [-half, half], shift: 0, wide: 1, tall: 1 }), lat), n = r.pick([9, 10, 12]), W = 240 / n, looms = ['stair', 'zig', 'gem', 'comb', 'check'], turn0 = r.num(0, 360), swap = r.odds(0.5);
    const loom = { stair: (x, y) => mod(Math.floor(y / 3) + Math.floor(Math.abs(x) / 2), 3), zig: (x, y) => mod(Math.floor((y + Math.abs(mod(x, 8) - 4)) / 2), 3), gem: (x, y) => Math.min(3, Math.floor((Math.abs(x) + Math.abs(y - 8.5)) / 3)), comb: (x, y) => (mod(Math.floor(y / 3), 2) ? (mod(x, 4) < 2 ? 0 : 1) : 2), check: (x, y) => (mod(Math.floor((x + 40) / 3) + Math.floor(y / 3), 2) ? 0 : mod(Math.floor(y / 6), 2) + 1) };
    return all(halves(SOLIDS.icosa().points).map((v, i) => {
      const pick = range(3, () => r.pick(looms)), warp = r.int(0, 2);
      return { ratio: 0.8 + i * 0.04, sheet: strip, rot: chain(spin([0, 1, 0], turn0), chain(lift(v), spin([0, 1, 0], r.num(0, 360)))), proto: { shell: 6 }, colors: (pal) => () => [...shade(byLight(pal)[0], 0.4).map(Math.round), 255], cells: (pal) => {
        const [dark, mid, pale] = byLight(pal), ink = shade(dark, 0.3), dye = swap ? [pale, mid, ink, dark] : [mid, ink, pale, dark];
        return paint((p) => {
          const y = p.row - 51, k = Math.floor(p.col / W), x = Math.floor(p.col - (k + 0.5) * W), weave = (c) => shade(c, (p.row + p.col) % 2 ? 1 : 0.84);
          if (y < 1 || y > 16) return weave(ink);
          if (k % 2) return weave([pale, pale, mid, mid, ink, dark, dark, pale, pale, dark, dark, ink, mid, mid, pale, pale][(y - 1 + warp * 2) % 16]);
          if (Math.abs(x + 0.5) > W / 2 - 1) return weave(ink);
          return weave(dye[loom[pick[(k / 2) % 3]](x, y)]);
        });
      } };
    }));
  } },
];
