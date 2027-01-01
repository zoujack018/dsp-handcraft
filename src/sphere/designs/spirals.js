// 旋：漩涡、虫洞、太极、对着转的条纹、盘着的龙、鹦鹉螺、双螺旋、吸积盘、旋臂星系
import { add, angle, at, chain, cross, dot, gap, latOf, lift, lonOf, mul, RAD, slerp, spin, turn as turnBy, unit } from '../vec.js';
import { Sheet } from '../sheet.js';
import * as M from '../motifs.js';
import { AXES, halves, plain, range } from '../kit.js';
import { byLight } from '../colors.js';
import { FRONT } from './bands.js';

const { SOLIDS, facesOf, geodesic, sunflower, voronoi } = M.meshes;
const { sin, cos, PI } = Math;
const deg = (x) => x / RAD, far = (a, b) => deg(angle(a, b));
/** 墨卡托的高度（度）和纬度来回换：在它上面画直线，球上就是一直往极点绕的旋线 */
const up = (lat) => deg(Math.log(Math.tan((45 + lat / 2) * RAD))), down = (v) => deg(2 * Math.atan(Math.exp(v * RAD))) - 90;
const mix = (a, b, t) => a.map((x, i) => Math.round(x + (b[i] - x) * t));
/** 从暗到亮连着变：壳的颜色写 0～1 */
const ramp = (p) => {
  const c = byLight(p);
  return (t) => { if (t === 'line') return [...p.line, 255]; const x = Math.max(0, Math.min(1, t)) * (c.length - 1), i = Math.min(c.length - 2, Math.floor(x)); return [...mix(c[i], c[i + 1], x - i), 255]; };
};
const dim = (c, k) => c.map((x, i) => (i < 3 ? Math.round(x * k) : x));
/** 一个点周围的极坐标：p(离它几度, 朝哪边)，of 反过来 */
const polar = (c) => {
  const x = unit(cross(Math.abs(c[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], c)), y = cross(c, x);
  return { p: (r, o) => unit(add(mul(c, cos(r * RAD)), mul(add(mul(x, cos(o)), mul(y, sin(o))), sin(r * RAD)))), of: (p) => [far(c, p), Math.atan2(dot(p, y), dot(p, x))] };
};
/** 透过空当看得见的芯。应力等级低的封不了顶，用菱格 */
const heart = (lat, ratio, from = 1) => [{ ratio, from, sheet: plain(lat < 67 ? M.lattice({ n: 12, lats: M.evenRows(lat, M.rowsFor(12, lat, 1.1)), fill: (k) => k % 2 }) : M.tiles({ mesh: geodesic(SOLIDS.icosa(), 2), lat }), lat) }];



/**
 * 虫洞：斜着排的棋盘，两个方向的线都一直往极点绕，越靠近极点格子越小，两头各一个洞口。绕一圈正好横走 a 格、竖走 b 格（a + b 是双数，黑白才接得上）。
 *  色号：深的格子和线 0，浅的格子 1～2（越靠近洞口越大），洞口 3
 */
function tunnel({ a, b, hand, top }) {
  const s = new Sheet(), h = Math.hypot(a, b), q = 360 / h, end = up(top), P = (i, j) => [(hand * q * (i * a + j * b)) / h, (q * (j * a - i * b)) / h], n = a + b;
  for (let i = -n; i <= 2 * n; i++) for (let j = -n; j <= 2 * n; j++) {
    const c = [P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)], lon = hand * c.reduce((m, x) => m + x[0], 0) / 4;
    if (lon < -1e-6 || lon >= 360 - 1e-6 || c.some((x) => Math.abs(x[1]) > end)) continue;
    const p = c.map((x) => { const v = globe(...x); s.node(v, 0); return v; });
    s.face(hand > 0 ? p : p.reverse(), { color: (i + j) & 1 ? 1 + Math.abs(c[0][1] + c[2][1]) / 2 / end : 0, line: 0 });
  }
  return seal(s, 3);
}
/**
 * 太极：从正面看是一条 S 形的线，背面也一样，把球分成一样的两半。S 线绕着极轴转一格画一条，壳就沿着它们铺；每半边一前一后两只眼。
 *  eye 眼睛半径几度，hand 往哪边转。色号 0、1 是阴阳两边，2、3 是藏在里面的线
 */
function taiji({ eye, hand }) {
  const s = new Sheet(), ups = [4.5, 13, 24, 36, 47, 60, 75.4], lats = [...ups.map((x) => -x).reverse(), 0, ...ups];
  // 正着看过去，上下两个半圆正好是经度 atan(√|sin 纬度|)
  const S = (lat, o) => at(lat, hand * (Math.sign(lat) * deg(Math.atan(Math.sqrt(Math.abs(sin(lat * RAD))))) + o)), P = (k, j) => S(lats[k], (j * 90) / 7);
  const put = (points, tone) => { points.forEach((p) => s.node(p, 2 + tone)); s.face(hand > 0 ? points : [...points].reverse(), { color: tone, line: 2 + tone }); };
  // 阴阳交界的线，先画
  const edge = [...range(15, (k) => P(k, 0)), ...range(15, (k) => P(14 - k, 14))].map((p) => s.node(p));
  edge.forEach((a, i) => s.line(a, edge[(i + 1) % 30], { color: 'line' }));
  for (const tone of [0, 1]) {
    const o = tone * 14, Q = (k, j) => P(k, o + j), eyed = (k, j) => (k >= 2 && k < 5 && j >= 1 && j < 4) || (k >= 9 && k < 12 && j >= 10 && j < 13);
    range(14, (k) => {
      // 靠近两头地方小，靠近赤道线斜得厉害，都隔一条线连一条
      if (k > 0 && k < 5 || k > 8 && k < 13) { for (let j = 0; j < 14; j++) if (!eyed(k, j)) put([Q(k, j), Q(k, j + 1), Q(k + 1, j + 1), Q(k + 1, j)], tone); return; }
      for (let j = 0; j < 14; j += 2) put([Q(k, j), ...(k === 5 || k === 13 ? [Q(k, j + 1)] : []), Q(k, j + 2), Q(k + 1, j + 2), ...(k === 0 || k === 8 ? [Q(k + 1, j + 1)] : []), Q(k + 1, j)], tone);
    });
    put(range(8, (i) => Q(14, 2 * i)), tone); put(range(8, (i) => Q(0, 14 - 2 * i)), tone);
    for (const [k, j, c] of [[2, 1, S(-30, 34.5 + 180 * tone)], [9, 10, S(30, 145.5 + 180 * tone)]]) {
      const { p, of } = polar(c), rim = range(4, (e) => range(3, (i) => Q(k + [0, i, 3, 3 - i][e], j + [i, 3, 3 - i, 0][e]))).flat(), way = rim.map((q) => of(q)[1]), dir = Math.sign(sin(way[1] - way[0]));
      // 眼睛十二个角，照着外面一圈的方向摆正
      const off = range(12, (i) => { const x = way[i] - way[0] - (dir * i * PI) / 6; return Math.atan2(sin(x), cos(x)); }).reduce((a, b) => a + b) / 12, ring = range(12, (i) => p(eye, way[0] + off + (dir * i * PI) / 6));
      put(ring, 1 - tone);
      rim.forEach((q, i) => put([q, rim[(i + 1) % 12], ring[(i + 1) % 12], ring[i]], tone));
    }
  }
  return s;
}

/** 水纹流在哪：globe 从南极到北极；dipole 把两个极点搬到隔 apart 度的两只眼上（保角），水从一只眼流进另一只 */
const globe = (lon, v) => at(down(v), lon);
const dipole = (apart) => (lon, v) => {
  const a = Math.tan((apart / 4) * RAD), r = Math.exp(v * RAD), x = r * cos(lon * RAD), y = r * sin(lon * RAD), d = (1 + x) ** 2 + y * y;
  const re = (a * (1 - x * x - y * y)) / d, im = (-2 * a * y) / d, h = Math.hypot(re, im), t = 2 * Math.atan(h), k = h < 1e-9 ? 0 : sin(t) / h;
  return [re * k, im * k, cos(t)];
};
/**
 * 水纹：n 对颜色从一头转到另一头。turn 转得多紧，part(x) 是头一种颜色占几成（x 从 -1 到 1），tall 一格多高，
 *  tone 0、1 两种颜色各铺第几色（null 不铺），rim 两头描一圈边。两头各剩一个洞，seal 去封
 */
function flow({ P = globe, n, turn, top = 90, part = () => 0.5, tones = [0, 1], tall = 9, rim = false }) {
  const s = new Sheet(), step = 360 / n, slope = Math.hypot(1, turn), thin = Math.max(4.4, 3.35 * slope), span = (v, a, b) => far(P(a, v), P(b, v));
  // 一圈圈往两头走：最窄的地方放得下节点，最宽的地方不超过一块壳，一步别转过半格
  const sizes = (v) => { const z = range(24, (i) => span(v, i * 15 - 0.5, i * 15 + 0.5)); return [Math.min(...z), Math.max(...z)]; };
  const walk = (dir) => {
    const out = [], room = step * (Math.abs(part(dir) - 0.5) < 0.3 ? 0.5 : 1), most = (step * 0.55) / Math.abs(turn);
    for (let v = 0; ; out.push(v)) {
      const [lo, hi] = sizes(v);
      let d = Math.min(tall / lo, 24 / hi / slope, most);
      while (sizes(v + dir * d)[0] * d < 4.5) if ((d *= 1.04) > most) return out;
      v += dir * d;
      if (sizes(v)[0] * room < thin || Math.abs(down(v)) > top + 1e-6) return out;
    }
  };
  const vs = [...walk(-1).reverse(), 0, ...walk(1)], K = vs.length - 1, end = Math.max(-vs[0], vs[K]);
  // 每一圈的分界：头一种从 o 到 o + w，剩下的归第二种；哪一段太窄就并到它中间，两边的线收成尖
  const rows = vs.map((v) => {
    const w = step * part(v / end), o = (i) => i * step + turn * v, pinch = (a, b) => (span(v, a, b) < thin ? (b - a) / 2 : 0);
    return range(n, (i) => { const a = pinch(o(i), o(i) + w); return a ? [o(i) + a, o(i) + a] : [o(i) - pinch(o(i - 1) + w, o(i)), o(i) + w + pinch(o(i) + w, o(i + 1))]; }).flat();
  });
  // 一格的上下两条边，太宽的切成几段
  const rung = (j, k) => {
    const v = vs[k], a = rows[k][j], b = j + 1 < 2 * n ? rows[k][j + 1] : rows[k][0] + 360, c = (a + b) / 2;
    if (b - a < 1e-6) return [P(a, v)];
    const h = span(v, c - 0.5, c + 0.5) * Math.max(v - (vs[k - 1] ?? v), (vs[k + 1] ?? v) - v), most = Math.max(9, Math.min(24, Math.sqrt(37 * 37 - h * h) - h * Math.abs(turn)));
    const m = Math.ceil((span(v, a, c) + span(v, c, b)) / most);
    return range(m + 1, (i) => P(a + ((b - a) * i) / m, v));
  };
  const draw = (path, color) => path.slice(1).forEach((p, i) => s.line(s.node(path[i]), s.node(p), { color }));
  for (let j = 0; j < 2 * n; j++) for (let k = 0; k < K; k++) {
    const t = tones[j & 1], a = rung(j, k), b = rung(j, k + 1), A = a.length - 1, B = b.length - 1;
    if (rim && k === 0) draw(a, 'line');
    if (rim && k === K - 1) draw(b, 'line');
    if (t == null || !(A + B)) continue;
    draw(a, k ? t : 'line'); draw(b, k < K - 1 ? t : 'line');
    // 上下切的段数不一样：多的那边要单走几步，看哪一步连出来的框架短
    for (let x = 0, y = 0; x < A || y < B;) {
      const more = A - x - (B - y), alone = more > 0 ? [x + 1, y] : [x, y + 1], both = [x + 1, y + 1];
      const [X, Y] = more && (x === A || y === B || gap(a[alone[0]], b[alone[1]]) < gap(a[both[0]], b[both[1]])) ? alone : both;
      if (X < A || Y < B) draw([a[X], b[Y]], t);
      s.face([a[x], ...(X > x ? [a[X]] : []), b[Y], ...(Y > y ? [b[y]] : [])], { color: t, line: 'line' });
      x = X; y = Y;
    }
  }
  return s;
}
/** 没封口的地方（只有一边有壳的框架围成的圈）够小就铺上 */
function seal(s, tone = 2) {
  const t = s.tidy(), sides = new Map(t.shells.flatMap(({ nodes }) => nodes.map((a, i) => { const b = nodes[(i + 1) % nodes.length]; return [`${a},${b}`, [a, b]]; })));
  const open = new Map([...sides.values()].filter(([a, b]) => !sides.has(`${b},${a}`)).map(([a, b]) => [b, a]));
  while (open.size) {
    const loop = [];
    for (let a = open.keys().next().value; open.has(a);) { const b = open.get(a); loop.push(a); open.delete(a); a = b; }
    const p = loop.map((a) => t.nodes[a].p), mid = unit(p.reduce(add));
    if (p.every((q) => gap(q, mid) < 0.398)) t.shells.push({ nodes: loop, color: tone });
  }
  return t;
}

/** 一条龙：沿 path(0～1) 走，身子是人字鳞，背上一排鳍，一头是尾巴尖，一头是脑袋。wide 半个身子几度，step 一片鳞几度 */
function dragon(s, path, { wide, fin, step, tone }) {
  const fine = range(1201, (i) => path(i / 1200)), run = [0], T = 1200;
  for (let i = 1; i <= T; i++) run.push(run[i - 1] + far(fine[i - 1], fine[i]));
  const K = Math.floor((run[T] - 16) / step);
  /** 走了 d 度的地方，往旁边挪 off 度 */
  const pt = (d, off) => { const j = run.findIndex((x) => x >= d), i = j < 0 ? T - 1 : Math.max(1, Math.min(T - 1, j)), c = fine[i], n = unit(cross(c, add(fine[i + 1], mul(fine[i - 1], -1)))); return unit(add(mul(c, cos(off * RAD)), mul(n, sin(off * RAD)))); };
  const w = (k) => { const t = k / K, neck = Math.max(0, (t - 0.86) / 0.14); return Math.max(2.2, wide * Math.min(1, 0.16 + 1.5 * (t * 1.4) ** 0.8)) * (1 - 0.2 * sin((neck * PI) / 2)); };
  const L = (k) => pt(k * step, w(k)), R = (k) => pt(k * step, -w(k)), spine = (k) => (w(k) >= 4.35 ? [pt((k + 0.5) * step, 0)] : []);
  for (let k = 0; k < K; k++) {
    const c = { color: tone(k / K, k % 2), line: 'line' }, [a] = spine(k), b = spine(k + 1);
    if (k === 0) s.face([pt(0, 0), R(1), ...b, L(1)], c);
    else if (!a) s.face([L(k), R(k), R(k + 1), ...b, L(k + 1)], c);
    else { s.face([L(k), a, ...b, L(k + 1)], c); s.face([a, R(k), R(k + 1), ...b], c); }
    if (w(k) > 3 && k < K - 1) s.face([R(k), pt((k + 0.05) * step, -w(k) - fin * Math.max(0.7, w(k) / wide)), R(k + 1)], { color: 1, line: 'line' });
  }
  const e = K * step, W = w(K), nose = pt(e + 17, 0), [neck] = spine(K);
  for (const d of [1, -1]) {
    const back = d > 0 ? L(K) : R(K), cheek = pt(e + 5, d * W * 1.55);
    s.face([back, neck, nose, pt(e + 14, d * W * 0.62), cheek], { color: 1, line: 'line' });
    s.face([back, cheek, pt(e - 9, d * W * 2.15)], { color: tone(0, 0), line: 'line' }); // 角
  }
}

/** 绕赤道一圈的双螺旋：两条带子拧在一起，每拧一次换一条在上面，中间搭横档。m 个空当，拧到 high 度 */
function helix(m, high) {
  const s = new Sheet(), L = 360 / m, part = [0.27, 0.42, 0.58, 0.73];
  for (let i = 0; i < m; i++) {
    // P：离上一个交叉口多远（0～1）、上面还是下面那条带子、带子的外沿还是里沿
    const o = i * L, over = i & 1, P = (t, d, edge) => at(d * (high * sin(PI * t) + edge * 2.2), o + L * t), paint = (color) => ({ color, line: 'line' });
    s.face([at(0, o - 3.2), at(2.9, o), at(0, o + 3.2), at(-2.9, o)], paint(over)); // 交叉口归上面那条
    for (const d of [1, -1]) {
      const out = [at(d * 2.9, o), ...part.map((t) => P(t, d, 1)), at(d * 2.9, o + L)], inside = [at(0, o + 3.2), ...part.map((t) => P(t, d, -1)), at(0, o + L - 3.2)];
      out.slice(1).forEach((p, k) => s.face([out[k], p, inside[k + 1], inside[k]], paint(d > 0 ? over : 1 - over)));
    }
    for (const [x, y] of [[0.27, 0.42], [0.58, 0.73]]) s.face([P(x, 1, -1), P(y, 1, -1), P(y, -1, -1), P(x, -1, -1)], paint(2)); // 横档
  }
  return s;
}
/** 一圈斜着的条：从 lo 度到 hi 度，每条最宽 size 度，一条亮一条暗，从下到上往一边走 lean 度 */
function streaks({ lo, hi, size, lean, tone, dim: dark }) {
  const s = new Sheet(), near = lo * hi < 0 ? 0 : Math.min(Math.abs(lo), Math.abs(hi)), n = 2 * Math.ceil((180 * cos(near * RAD)) / size), p = (i, k) => at(k ? hi : lo, (i * 360) / n + lean * k);
  for (let i = 0; i < n; i++) s.face([p(i, 0), p(i + 1, 0), p(i + 1, 1), p(i, 1)], { color: tone * (i & 1 ? dark : 1), line: 'line', euler: [true, false, true, false] });
  return s;
}
/** 和 streaks 一样的斜条，画在已有的 s 上，从下到上切成 rows 段 */
function streaksOn(s, { lo, hi, size, lean, rows = 1, tone }) {
  const near = lo * hi < 0 ? 0 : Math.min(Math.abs(lo), Math.abs(hi)), n = 2 * Math.ceil((180 * cos(near * RAD)) / size), p = (i, k) => at(lo + ((hi - lo) * k) / rows, (i * 360) / n + (lean * k) / rows);
  for (let i = 0; i < n; i++) for (let k = 0; k < rows; k++) s.face([p(i, k), p(i + 1, k), p(i + 1, k + 1), p(i, k + 1)], { color: tone * (i & 1 ? 0.55 : 1), line: 'line', euler: [true, false, true, false] });
}

export default [
  // 洞口正对着人、亮着：格子越往里越暗，或者越往里越亮。画不到顶的格子小一点，洞口才封得上
  { id: 'wormhole', name: '虫洞', lat: 75, make(r, lat) {
    const [a, b] = r.pick(lat < 84 ? [[16, 8], [15, 9], [16, 10], [17, 9]] : [[12, 8], [13, 9], [14, 8], [14, 10], [16, 8]]), top = Math.min(lat + 0.4, deg(Math.acos((4.3 * Math.hypot(a, b)) / 360))), glow = r.odds(0.5);
    const s = plain(tunnel({ a, b, hand: r.pick([-1, 1]), top }), lat), tones = (p) => { const f = ramp(p); return (c) => (c === 'line' || c === 3 ? f(c) : c ? f(glow ? c / 2 : 1.5 - c / 2) : dim(f(0), 0.45)); };
    return s && [{ ratio: 1, sheet: s, rot: lift(at(0, FRONT)), colors: tones }];
  } },
  { id: 'dipole', name: '双涡', lat: 90, make(r, lat) {
    const n = r.pick([3, 4, 5, 6]), same = r.odds(0.5), apart = r.num(114, 132);
    // 到了眼边上只剩一种颜色；两只眼可以同色，也可以一边一种。打开时一只眼在正中
    const s = plain(seal(flow({ P: dipole(apart), n, turn: r.pick([-1, 1]) * r.num(1.1, 1.65), part: (x) => 0.5 + 0.5 * (same ? Math.abs(x) : x) ** 5 })), lat);
    return s && [{ ratio: 1, sheet: s, rot: spin([0, 1, 0], 90 + apart / 2 - FRONT) }];
  } },
  { id: 'contra', name: '对流', lat: 45, make(r, lat) {
    // 里外两层反着斜、反着转，菱形一直在开合。外面那层两头留口，最高 84 度
    const n = r.pick([6, 7, 8]), turn = r.pick([-1, 1]) * r.num(0.8, 1.2), wide = r.num(0.34, 0.44), all = { n, tall: 11, top: Math.min(lat, 84) }, [a, b, c] = r.pick([[0, 1, 2], [0, 1, 2], [0, 2, 1], [1, 2, 0]]);
    const inner = plain(seal(flow({ ...all, turn, tones: [a, b] }), a), lat), outer = plain(flow({ ...all, turn: -turn, part: () => wide, tones: [c, null], rim: true }), lat);
    return inner && outer && [{ ratio: 0.9, sheet: inner, rot: [1, 0, 0, 0] }, { ratio: 1, sheet: outer }];
  } },
  { id: 'galaxy', name: '星河', lat: 45, make(r, lat) {
    // 球面撒满差不多大的格子，旋臂上的又亮又大，离得越远越小，臂和臂之间空着；北极是亮的银心
    const mesh = voronoi(sunflower(r.int(140, 170)), 2), arms = r.pick([2, 3]), wind = r.pick([-1, 1]) * r.num(150, 260), s = new Sheet();
    for (const { p, mid } of facesOf(mesh)) {
      if (p.some((q) => Math.abs(latOf(q)) > lat + 2)) continue;
      const t = (90 - latOf(mid)) / 180, wave = 0.5 + 0.5 * cos(arms * (lonOf(mid) - wind * t) * RAD), x = Math.max(wave ** 1.2 * (1.2 - 0.6 * t), 1.25 - t * 5);
      const size = x > 0.6 ? 1 - 3.05 / Math.max(...p.map((q) => far(q, mid))) : x > 0.35 ? 0.6 : 0.42;
      if (x > 0.14) s.face(size < 0.5 ? range(4, (i) => polar(mid).p(3, (i * PI) / 2)) : p.map((q) => slerp(mid, q, size)), { color: x, line: 'line' });
    }
    const one = plain(s, lat);
    return one && [...heart(lat, 0.5, 2), { ratio: 1, sheet: one, colors: ramp }];
  } },
  { id: 'dragon', name: '盘龙', lat: 45, make(r, lat) {
    const n = lat < 50 ? r.pick([2, 3]) : r.pick([1, 2, 2, 3]), top = Math.min(lat - 12, 62), turns = ({ 1: 3.6, 2: 1.9, 3: 1.25 }[n] * top) / 62, north = r.odds(0.7) ? 1 : -1;
    const s = new Sheet(), size = { wide: r.num(7.2, 7.7), fin: r.num(6, 7), step: r.num(8.4, 9), tone: (t, odd) => 0.1 + 0.6 * t + odd * 0.16 };
    // 游戏里每层都往经度大的一边转，脑袋也朝那边，转起来是往前游
    for (let i = 0; i < n; i++) dragon(s, (t) => at(north * top * (2 * t - 1), turns * 360 * t + (i * 360) / n), size);
    const one = plain(s, lat);
    return one && [...heart(lat, 0.5), { ratio: 1, sheet: one, colors: ramp }];
  } },
  { id: 'helix', name: '双螺旋', lat: 15, make(r, lat) {
    const m = lat < 30 ? r.pick([9, 10, 11]) : r.pick([7, 8, 9, 10]), s = plain(helix(m, Math.min(lat - 2.7, 118 / m)), lat);
    const axes = halves(AXES[r.pick([3, 3, 4])]()), lean = chain(spin([0, 1, 0], r.num(0, 90)), spin([1, 0, 0.4], r.num(15, 40))), low = r.num(0.52, 0.62);
    return s && axes.map((a, i) => ({ ratio: low + ((1 - low) * i) / (axes.length - 1), sheet: s, rot: chain(lean, lift(a)) }));
  } },
  { id: 'accretion', name: '吸积盘', lat: 15, tight: 1.15, make(r, lat) {
    // 应力等级低的里面放不了实心球，盘子多几圈、厚一些才够电
    const low = lat < 67, k = low ? 7 : r.int(5, 7), tilt = spin([1, 0, 0.3], r.num(18, 30)), hot = r.num(low ? 12.5 : 9, 14), cold = low ? r.num(5, 6) : 3.4, hand = r.pick([-1, 1]), dim = r.num(0.3, 0.6);
    // 越靠里越亮、越厚，转得也越快（游戏里半径小的层本来就快）
    const disc = range(k, (i) => {
      const t = i / (k - 1), half = hot + (cold - hot) * t ** 0.7, s = streaks({ lo: -half, hi: half, size: 15 - 5 * t, lean: hand * half, tone: 1 - t * 0.7, dim });
      // 应力等级满了，两极喷出两道光：一层一小片，串成一条
      if (lat > 84) for (const d of [1, -1]) s.face(range(5, (j) => at(d * (85.6 - 2 * t), d * j * 72)), { color: 1 - 0.6 * t, line: 'line' });
      return { ratio: 0.42 + 0.58 * t, sheet: plain(s, lat), rot: tilt, colors: ramp };
    });
    const halo = { ratio: 0.35, sheet: plain(M.belt({ n: 24, half: 6, rows: 1 }), lat), rot: lift(turnBy(tilt, [0.2, 0, 1])), colors: (p) => (c) => ramp(p)(c || 1) };
    return disc.every((l) => l.sheet) ? [halo, ...disc] : null;
  } },
  { id: 'taiji', name: '太极', lat: 75, make(r, lat) {
    const s = plain(taiji({ eye: r.num(8.4, 9.6), hand: r.pick([-1, 1]) }), lat), face = r.pick([180, 0]) - FRONT + r.num(-5, 5);
    // 一打开就正对着人，立得笔直；藏在里面的线暗一点
    return s && [{ ratio: 1, sheet: s, rot: spin([0, 1, 0], face), colors: (p) => (c) => (c < 2 || c === 'line' ? ramp(p)(c) : dim(ramp(p)(c - 2), 0.7)) }];
  } },
  { id: 'tornado', name: '龙卷', lat: 90, tight: 1.15, make(r, lat) {
    const k = r.int(8, 9), open = r.num(0.6, 0.72), hand = r.pick([-1, 1]), sway = r.num(6, 9), from = r.num(0, 360), acos = (x) => deg(Math.acos(x));
    // 一层上下各一圈：往上一圈比一圈大，张成漏斗，往下一圈比一圈小，收成尾巴。每层的轴歪一点、歪的方向慢慢转，整条就扭起来了
    const all = range(k, (i) => {
      const t = i / (k - 1), R = 0.3 + 0.7 * t, s = new Sheet(), hi = acos((0.23 + (open - 0.23) * t ** 1.4) / R), lo = -acos((0.2 - 0.135 * t ** 0.7) / R);
      if (!i) streaksOn(s, { lo, hi, size: 20, rows: 5, lean: hand * 80, tone: 0.4 });
      else {
        streaksOn(s, { lo: hi - 8, hi: hi + 7 - t, size: 19, lean: (hand * 11) / cos(hi * RAD), tone: 0.4 + 0.6 * t });
        streaksOn(s, { lo, hi: lo + 10 - 4 * t, size: 26, lean: hand * 14, tone: 0.3 * (1 - t) });
      }
      const way = (from + hand * 300 * t) * RAD;
      return { ratio: R, sheet: plain(s, lat), colors: ramp, rot: spin([cos(way), 0, sin(way)], sway) };
    });
    return all.every((l) => l.sheet) ? all : null;
  } },
];
