// 花草：一层层张开的（牡丹、秋菊、郁金香）、开满一整颗球的（樱花、四叶草、仙人球）、绕成圈的花环、垂下来的紫藤
import { RAD, add, at, chain, cross, dot, gap, lift, mul, slerp, spin, sub, turn, unit } from '../vec.js';
import { Sheet } from '../sheet.js';
import * as M from '../motifs.js';
import { AXES, halves, plain, range } from '../kit.js';
import { baseOf, byLight, chosen } from '../colors.js';

const UP = [0, 1, 0], DOWN = [0, -1, 0], OVER = [1, 0, 0, 0], FRONT = 124, OWN = { heart: [255, 206, 104], leaf: [70, 165, 90] };
/** 全画出来了才算 */
const whole = (all) => (all.every(Boolean) ? all : null);

/** 颜色写 [调色板第几色, 多亮]。第几色可以是小数：0.3 是第 0 色往第 1 色走三成；写 'heart' 是花心的金色，'leaf' 是叶子的绿色，这两种不跟着调色板 */
const tint = (p) => (c) => {
  if (c === 'line') return [...p.line, 255];
  const [x, light] = c, n = p.tones.length, k = Math.floor(x), of = (i) => p.tones[((i % n) + n) % n];
  const rgb = OWN[x] ?? of(k).map((v, i) => v + (of(k + 1)[i] - v) * (x - k));
  return [...rgb.map((v) => Math.max(0, Math.min(255, Math.round(v * light)))), 255];
};
/** 整层的框架和节点用这一色，不抢眼 */
const hush = (tone) => (p) => (c) => tint(p)(c === 'line' ? tone : c);

/** 绕着 c 的极坐标：离它 r 度、朝 o 度（0 朝东，90 朝北；c 在两极时 o 就是经度） */
function polar(c) {
  if (Math.abs(c[1]) > 0.9999) { const q = lift(c); return (r, o) => turn(q, at(90 - r, o)); }
  const x = unit([-c[2], 0, c[0]]), y = unit([-c[0] * c[1], 1 - c[1] * c[1], -c[2] * c[1]]);
  return (r, o) => { const a = o * RAD; return add(mul(c, Math.cos(r * RAD)), mul(add(mul(x, Math.cos(a)), mul(y, Math.sin(a))), Math.sin(r * RAD))); };
}
/** 照 [[离中心几度, 朝哪], ...] 放节点 */
const dots = (s, P, all) => all.map(([r, o]) => s.node(P(r, o)));
const shell = (s, ids, color) => s.ring(ids, { color, line: 'line' });

/** 花瓣的胖瘦：t 从根 0 到尖 1，最宽处是 1 */
const SHAPE = {
  lotus: (t) => (t < 0.5 ? 0.5 + 0.5 * Math.sin(t * Math.PI) : Math.cos((t - 0.5) * Math.PI) ** 0.75),
  broad: (t) => (t < 0.7 ? 0.5 + 0.5 * Math.sin((t / 0.7) * 90 * RAD) : 1 - 0.25 * ((t - 0.7) / 0.3) ** 2),
  blade: (t) => (t > 0.999 ? 0 : 0.7 + 0.3 * Math.sin(t * Math.PI)),
};
/**
 * 一片花瓣，朝 o 度从 from 度长到 to 度。half(t) 半宽（经度），rim(u) 瓣边比瓣尖短几度（u 从左 -1 到右 1），bend 往一边弯几度，
 * 竖着分 cols 条、横着分 rows 段，窄得放不下节点的地方自己少分几条；tone(t, u) 上什么色；soft 瓣里头的格线跟着瓣的颜色，只剩一圈轮廓是亮的
 */
function petal(s, P, { o, from, to, half, rim = () => 0, bend = 0, cols = 2, rows, tone, soft = false }) {
  const cut = (room) => (room < 1 ? 0 : room < 2 ? 1 : room < cols ? Math.min(2, cols) : cols);
  const grid = range(rows + 1, (k) => {
    const t = k / rows, r = from + (to - from) * t, w = half(t), m = Math.min(cols, cut((2 * w * Math.sin(r * RAD)) / 4.4));
    return range(m + 1, (j) => { const u = m ? (2 * j) / m - 1 : 0; return { u, id: s.node(P(r - rim(u) * t * t, o + bend * t * t + u * w)) }; });
  });
  for (let k = 0; k < rows; k++) {
    const a = grid[k], b = grid[k + 1], few = Math.min(a.length, b.length) - 1, many = Math.max(a.length, b.length) - 1;
    if (!many) { s.line(a[0].id, b[0].id, { color: 'line' }); continue; }
    // 上下两排分得不一样细：照粗的那排切，切太宽的再切开
    const most = a.length > b.length ? a : b, wide = gap(s.nodes[most[0].id].p, s.nodes[most.at(-1).id].p) > 0.5, cuts = few || (many > 2 || wide ? many : 1), part = (row, j) => (row.length === 1 ? row : row.slice((j * (row.length - 1)) / cuts, ((j + 1) * (row.length - 1)) / cuts + 1));
    for (let j = 0; j < cuts; j++) {
      const A = part(a, j), B = part(b, j), all = [...A, ...[...B].reverse()], c = tone((k + 0.5) / rows, all.reduce((sum, q) => sum + q.u, 0) / all.length), dim = { color: [c[0], c[1] * 0.86] };
      if (soft && j < cuts - 1) s.line(A.at(-1).id, B.at(-1).id, dim);
      if (soft && k < rows - 1) B.slice(1).forEach((q, i) => s.line(B[i].id, q.id, dim));
      shell(s, all.map((q) => q.id), c);
    }
  }
}
/** 一圈 n 片一样的花瓣，相邻两片留够手画要的空。wide 占这一格几成，vary 每片长短差几度，dense 一段最少几度 */
function ring(s, P, { n, from, to, wide = 0.9, shape = SHAPE.lotus, o = 0, vary = () => 0, rows = 4, dense = 5.5, ...more }) {
  const step = 360 / n;
  for (let i = 0; i < n; i++) {
    const end = to + vary(), half = (t) => Math.min(wide * step * shape(t), step - 4.8 / Math.sin((from + (end - from) * t) * RAD)) / 2;
    petal(s, P, { ...more, from, to: end, half, rows: Math.max(2, Math.min(rows, Math.floor((end - from) / dense))), o: (i + o) * step });
  }
}
/** 一层花，draw(图, 极坐标) 从花底往上画。back 的那层倒着画再翻过来：看着一样，转起来反着转，花瓣一层顺一层逆 */
function cup(ratio, lat, back, draw) {
  const s = new Sheet();
  draw(s, polar(back ? UP : DOWN));
  const sheet = plain(s, lat);
  return sheet && { ratio, sheet, colors: tint, rot: back ? OVER : undefined };
}
/** 一颗小球当花心 */
function pod(ratio, lat, tone = 'heart') {
  const n = 12, top = M.topFor(n, Math.min(lat, 80)), s = plain(M.lattice({ n, lats: M.evenRows(top, M.rowsFor(n, top, 1.2)), crown: [tone, 0.8], fill: (k) => [tone, 1 - (k % 3) * 0.14] }), lat);
  return s && { ratio, sheet: s, colors: tint };
}
/** 绕着 c 的极坐标，o 从朝 d 的方向算起 */
function facing(c, d) {
  const x = unit(sub(d, mul(c, dot(c, d)))), y = cross(c, x);
  return (r, o) => add(mul(c, Math.cos(r * RAD)), mul(add(mul(x, Math.cos(o * RAD)), mul(y, Math.sin(o * RAD))), Math.sin(r * RAD)));
}
/** 郁金香的一层：三片大瓣，瓣缝里露出后面三片，都在一张图上，转起来不会错开。瓣从 from 度长到 to 度，分 8 段，第 3 段起瓣缝张开 */
function tulip(s, P, { from, to, tone }) {
  const N = 8, J = 3, S = 6, r = (k) => from + ((to - from) * k) / N;
  const big = (k) => (k <= J ? 60 : 60 * Math.cos(((k - J) / (N - J)) * 90 * RAD) ** 1.05);
  // 后面的瓣到第 6 段都挨着大瓣，再往上各长各的尖
  const small = (k) => (k <= S ? 60 - big(k) : k < N - 0.01 ? Math.min(0.8 * (60 - big(S)), 60 - big(k) - 5.5 / Math.sin(r(k) * RAD)) : 0);
  for (let i = 0; i < 3; i++) {
    petal(s, P, { o: i * 120, from, to, half: (t) => big(t * N), cols: 4, rows: N, soft: true, tone });
    petal(s, P, { o: i * 120 + 60, from: r(J), to, half: (t) => small(J + t * (N - J)), rows: N - J, soft: true, tone: (t) => { const [x, light] = tone(0.3 + 0.7 * t, 0.7); return [x, light * 0.75]; } });
  }
}
/**
 * 十二朵五瓣樱花，十二面体一面一朵：金色花心是五角星，瓣尖有个缺口，花和花之间铺底色。
 * open 画不到顶，两头那两朵不画花心；leaves 每三朵花当中长三片叶子，叶尖接在花上
 */
function sakura({ open, rose, ground, leaves }) {
  const s = new Sheet(), solid = M.meshes.SOLIDS.dodeca(), corners = solid.points.map(() => new Map());
  for (const f of M.meshes.facesOf(solid)) {
    const hole = open && Math.abs(f.mid[1]) > 0.99, near = (i) => (i + 5) % 5;
    const all = range(5, (i) => {
      const [slit, tip, notch, a, b, c, d, ...core] = dots(s, facing(f.mid, slerp(f.p[i], f.p[near(i + 1)], 0.5)), [[14.8, -36], [hole ? 16 : 12.5, 0], [24.4, 0], [21.5, -24], [28.4, -15], [28.4, 15], [21.5, 24], ...(hole ? [] : [[6, -36]])]);
      return { slit, tip, notch, core, left: [a, b], right: [c, d] };
    });
    all.forEach((p, i) => {
      const next = all[near(i + 1)], last = all[near(i - 1)], shade = [rose[0], rose[1] * 0.93];
      s.line(p.notch, p.tip, { color: shade });
      shell(s, [...p.core, p.slit, ...p.left, p.notch, p.tip], rose);
      shell(s, [...next.core, p.tip, p.notch, ...p.right, next.slit], shade);
      corners[f.ids[i]].set(f.ids[near(i - 1)], { to: f.ids[near(i + 1)], slit: p.slit, before: [last.notch, ...last.right], after: [...p.left, p.notch] });
    });
    if (!hole) shell(s, all.flatMap((p) => [...p.core, p.tip]), ['heart', 1]);
  }
  // 三朵花当中的底：绕着角走一圈
  corners.forEach((parts, v) => {
    const round = [], c = solid.points[v];
    for (let [from] = parts.keys(); round.length < 3; from = round.at(-1).to) round.push(parts.get(from));
    if (!leaves) { shell(s, round.flatMap((x) => [...x.before, x.slit, ...x.after]), ground); return; }
    const hub = s.node(c), sides = round.map((x) => dots(s, facing(c, s.nodes[x.slit].p), [[8, -18], [8, 18]]));
    round.forEach((x, i) => {
      const j = (i + 1) % 3, y = round[j];
      shell(s, [hub, sides[i][0], x.slit, sides[i][1]], leaves);
      shell(s, [hub, sides[i][0], x.slit, ...x.after, ...y.before, y.slit, sides[j][1]], ground);
    });
  });
  return s;
}
/** 立方体一面一棵四叶草，叶子朝着角，叶上一道浅色的弯纹。转过 45 度，两极落在两棵草当中 */
function clover(k, leaf, pale) {
  const s = new Sheet(), by = spin([1, 0, 0], 45);
  for (const f of M.meshes.facesOf(M.meshes.SOLIDS.cube())) for (const v of f.p) {
    const c = turn(by, f.mid), P = facing(c, turn(by, v)), hub = s.node(c), [low, high, notch] = dots(s, P, [[13, 0], [21, 0], [39 * k, 0]]);
    for (const d of [-1, 1]) {
      const [a, b, ...lobe] = dots(s, P, [[15, 36 * d], [24, 39 * d], [33 * k, 36 * d], [41 * k, 25 * d], [45.5 * k, 11 * d]]), tone = ([x, light]) => [x, light * (d > 0 ? 1 : 0.82)];
      shell(s, [hub, a, low], tone(leaf)); shell(s, [low, a, b, high], tone(pale)); shell(s, [high, b, ...lobe, notch], tone(leaf));
    }
  }
  return s;
}
/** 一颗素球垫在底下。75 度起两头盖得上 */
function orb(ratio, lat, tone) {
  const s = new Sheet(), n = 12, top = Math.min(lat, 75), lats = M.flatRows(top, Math.ceil(top / 12.5));
  lats.slice(1).forEach((b, k) => range(n, (i) => s.face([at(lats[k], i * 30), at(lats[k], i * 30 + 30), at(b, i * 30 + 30), at(b, i * 30)], { color: tone, line: 'line', euler: true })));
  if (top === 75) for (const y of [-75, 75]) s.face(range(n, (i) => at(y, i * 30)), { color: tone, line: 'line', euler: true });
  const sheet = plain(s, lat);
  return sheet && { ratio, sheet, colors: hush([tone[0], tone[1] * 1.1]) };
}
/** 仙人球：n 道棱，一边亮一边暗，棱上隔 22 度一丛金色的刺，high 度以上开着花，不长刺 */
function cactus(n, lat, high) {
  const s = new Sheet(), step = 360 / n, half = step / 2, end = Math.min(lat, 76), m = Math.floor((end - 8) / 22), rows = range(2 * m + 1, (i) => (i - m) * 22), lats = [-end, ...rows, end];
  const spiny = (y) => rows.includes(y) && y < high && Math.cos(y * RAD) * half > 10.8, green = (d, k = 1) => ['leaf', (d > 0 ? 1 : 0.6) * k];
  for (let i = 0; i < n; i++) {
    const p = (y, x, z = 0) => s.node(at(y + z, i * step + x / Math.cos(y * RAD))), dale = (y, d) => s.node(at(y, (i + d / 2) * step));
    /** 刺座的右半边（d 是 1）或左半边，从上到下。没有刺的那一排就是棱上一个点 */
    const spine = (y, d) => (spiny(y) ? [p(y, 0, 7.5), p(y, 2.35 * d, 2.35), p(y, 6.4 * d), p(y, 2.35 * d, -2.35), p(y, 0, -7.5)] : [p(y, 0)]);
    for (const y of rows) if (spiny(y)) s.ring([...spine(y, 1), ...spine(y, -1).slice(1, -1).reverse()], { color: ['heart', 1], line: ['heart', 1.1] });
    lats.slice(1).forEach((b, k) => { for (const d of [-1, 1]) {
      const a = lats[k], A = spine(a, d), B = spine(b, d), foot = A.slice(0, (A.length + 1) / 2), head = B.slice((B.length - 1) / 2);
      for (const [y, x] of [[a, foot.at(-1)], [b, head[0]]]) s.line(x, dale(y, d), { color: green(d, 0.85) });
      s.line(dale(a, d), dale(b, d), { color: ['leaf', 0.45] });
      s.ring([dale(a, d), ...foot.reverse(), ...head.reverse(), dale(b, d)], { color: green(d), line: ['leaf', 1.25] });
    } });
  }
  if (end > 70) for (const y of [-end, end]) s.ring(range(2 * n, (i) => s.node(at(y, i * half))), { color: ['leaf', 0.8], line: ['leaf', 0.8] });
  const sheet = plain(s, lat);
  return sheet && { sheet, colors: hush(['leaf', 1.1]) };
}
/** 一圈织花的带子，赤道上下各 15 度：六瓣花上下两个瓣尖顶着带子的边，花和花之间铺底色。壳上只记是哪一块：[哪种, 第几朵花, 第几片瓣]，颜色在 WREATHS */
function sash() {
  const s = new Sheet(), k = BLOOMS, step = 360 / k;
  const all = range(k, (j) => { const P = polar(at(0, j * step)); return { core: dots(s, P, range(6, (i) => [5.1, i * 60])), rim: range(6, (i) => dots(s, P, [[15, 30 + i * 60], [11.1, 48.5 + i * 60], [11.1, 71.5 + i * 60]])) }; });
  /** 花的半边轮廓，从第 i 片瓣的瓣尖走过三道瓣缝 */
  const side = ({ core, rim }, i) => [0, 1, 2].flatMap((d) => { const [tip, a, b] = rim[(i + d) % 6]; return [tip, a, core[(i + d + 1) % 6], b]; }).concat(rim[(i + 3) % 6][0]);
  all.forEach((f, j) => {
    shell(s, f.core, ['heart', j, 0]);
    f.rim.forEach(([tip, a], i) => shell(s, [f.core[i], f.rim[(i + 5) % 6][2], tip, a, f.core[(i + 1) % 6]], ['petal', j, i]));
    shell(s, [...side(f, 4), s.node(at(15, (j + 0.5) * step)), ...side(all[(j + 1) % k], 1), s.node(at(-15, (j + 0.5) * step))], ['ground', j, 0]);
  });
  return s;
}
/** 两种颜色差多少：OKLab 里的距离 × 100，照人眼算的。隔远了看，差 15 以下就糊成一片 */
const lab = (c) => { const [r, g, b] = c.map((v) => (v > 10.3 ? ((v / 255 + 0.055) / 1.055) ** 2.4 : v / 3294.6)), l = Math.cbrt(0.4122 * r + 0.5363 * g + 0.0515 * b), m = Math.cbrt(0.2119 * r + 0.6807 * g + 0.1074 * b), s = Math.cbrt(0.0883 * r + 0.2817 * g + 0.63 * b); return [0.2105 * l + 0.7936 * m - 0.0041 * s, 1.978 * l - 2.4286 * m + 0.4506 * s, 0.0259 * l + 0.7828 * m - 0.8087 * s]; };
const apart = (a, b) => { const B = lab(b); return 100 * Math.hypot(...lab(a).map((v, i) => v - B[i])); };
const blend = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t), WHITE = [255, 255, 255], GOLD = [null, OWN.heart];
/** 花环：一圈几朵花；花瓣和底色、花心和花瓣、花心（不是金黄的）和底色、轮着开的两种花，最少差多少 */
const BLOOMS = 11, CLEAR = 26, POP = 21, OFF = 12, TWO = 15;
/** 照先后挑头一个和 from 里每种颜色都差够了的，都不够就挑差得最多的。from 是 [[颜色, 最少差多少], …] */
const first = (from, all, of = (x) => x) => { let best = null, most = -Infinity; for (const x of all) { const room = Math.min(...from.map(([c, least]) => apart(of(x), c) - least)); if (room >= 0) return x; if (room > most) { best = x; most = room; } } return best; };
/** 一点一点往前走，t 从 0 到 1 */
const steps = (f) => range(21, (i) => f(i / 20));
/** 往深里染：浅粉成桃红，米白、嫩黄成橙黄（红的那一路少压，压多了发褐）。灰的白的没有颜色可染，掺一点 other */
const dyed = (c, from, other) => { const top = Math.max(...c), warm = c[0] === top; return first(from, steps(top - Math.min(...c) > 18 ? (t) => c.map((v, i) => top * (v / top) ** (1 + 5 * t) * (1 - (warm && !i ? 0.12 : 0.35) * t)) : (t) => blend(c, other, t))); };
/** 太暗的颜色开成花就是一团黑，提亮了用，颜色不偏；提得和旁边那种花差不多了就少提点 */
const lively = (c, from) => { const k = Math.max(1, 170 / Math.max(...c)); return dyed(first(from, steps((t) => c.map((v) => v * (k + (1 - k) * t)))), from, c); };
/** 掺白，掺到至少 bright 那么亮、最多 rich 那么艳：大片铺着不刺眼 */
const misty = (c, bright, rich) => steps((t) => blend(c, WHITE, t)).find((x) => { const [l, a, b] = lab(x); return l >= bright && Math.hypot(a, b) <= rich; });
/** 两种花轮着开。一圈是单数，接头那一朵两色的花瓣相间；mixed 每朵都相间 */
const turns = (a, b, mixed = false) => (j) => (mixed || j === BLOOMS - 1 ? [a, b] : j % 2 ? [b] : [a]);
/** 花心：先想用金黄的，花瓣本来就黄的换成深色，像黑心菊 */
const hearts = ([dark, mid]) => [GOLD, [0, dark], [1, mid], [0, dark.map((v) => v / 2)]];
/**
 * 花环的四种配法：([暗, 中, 亮], 第几圈（0 最里面）) => { ground 底色, bloom(第几朵) 花瓣轮着用的颜色, hearts 花心可以用的，先想用的在前 }。
 * 颜色写 [第几种（null 是写死的）, 颜色]：深浅全照原来那套配色算，玩家挑过的那种原样上，别的不动
 */
const WREATHS = [
  // 浅底，两种颜色的花轮着开，中间一圈每朵花都是两色相间；底色越往里越浓
  (tones, ring) => {
    const [dark, mid, pale] = tones, ground = misty(pale, 0.89 + 0.02 * ring, 0.1 - 0.015 * ring), a = dyed(mid, [[ground, CLEAR]], dark), b = lively(dark, [[ground, CLEAR], [a, TWO]]), two = [[1, a], [0, b]];
    return { ground: [2, ground], bloom: turns(...(ring ? two : two.reverse()), ring === 1), hearts: hearts(tones) };
  },
  // 三圈的底从里到外由深到浅，花瓣和花心用另外两种
  (tones, ring) => {
    const [dark, mid, pale] = tones, soft = misty(pale, 0.8, 0.13), d = [0, dyed(dark, [[pale, CLEAR]], dark)], m = [1, dyed(mid, [[pale, CLEAR], [soft, CLEAR]], dark)], p = [2, pale];
    return [{ ground: d, bloom: () => [p], hearts: [m, ...hearts(tones)] }, { ground: m, bloom: () => [p], hearts: [d, ...hearts(tones)] }, { ground: [2, soft], bloom: () => [m], hearts: [d, ...hearts(tones)] }][ring];
  },
  // 绿叶上开亮的花，叶子越往里越嫩（最暗的那种颜色本来就偏绿偏青的，多掺一点）；花不够跳就把叶子压深，还不够花再提亮
  (tones, ring) => {
    const [dark, mid, pale] = tones, leafy = blend([[64, 142, 62], [42, 126, 60], [24, 108, 58]][ring], dark, lab(dark)[1] < 0 ? 0.35 : 0.1), ground = first([[mid, CLEAR], [pale, CLEAR]], steps((t) => leafy.map((v) => v * (1 - 0.4 * t))));
    const light = (c, ...from) => first([[ground, CLEAR], ...from], steps((t) => blend(c, WHITE, t))), a = light(mid), two = [[1, a], [2, light(pale, [a, TWO])]];
    return { ground: [0, ground], bloom: turns(...(ring % 2 ? two.reverse() : two)), hearts: hearts(tones) };
  },
  // 白底，一圈一种颜色的花
  (tones, ring) => {
    const [dark, mid, pale] = tones, ground = blend(WHITE, pale, 0.12), on = [ground, CLEAR], a = dyed(mid, [on], dark), all = [[2, dyed(pale, [on], a)], [0, lively(dark, [on, [a, TWO]])], [1, a]];
    return { ground: [2, ground], bloom: () => [all[ring]], hearts: hearts(tones) };
  },
];
const wreath = (look, ring) => (p) => {
  const mine = byLight(p), { ground, bloom, hearts: all } = look(byLight(baseOf(p)), ring), of = ([k, c]) => [...(k != null && chosen(p, mine[k]) ? mine[k] : c.map(Math.round)), 255];
  // 花心和底一个颜色，花就像破了个洞
  const cores = all.filter(([k, c]) => k == null || apart(c, ground[1]) >= OFF), heart = (petals) => first(petals.map(([, c]) => [c, POP]), cores, ([, c]) => c);
  return (c) => { if (c === 'line') return [...p.line, 255]; const [part, j, i] = c, petals = bloom(j); return of(part === 'ground' ? ground : part === 'petal' ? petals[i % petals.length] : heart(petals)); };
};
/** 六瓣小花，R 度大，金色的花心 */
function flower(s, P, R, tone) {
  const core = dots(s, P, range(6, (i) => [0.36 * R, i * 60 - 30]));
  shell(s, core, ['heart', 1]);
  for (let i = 0; i < 6; i++) shell(s, [core[i], ...dots(s, P, [[0.76 * R, i * 60 - 18], [R, i * 60], [0.76 * R, i * 60 + 18]]), core[(i + 1) % 6]], tone);
}
/** 头两种颜色对调：隔一层换一种花 */
const swap = (p) => tint({ ...p, tones: [p.tones[1], p.tones[0], ...p.tones.slice(2)] });
/** 绕着 c 的极坐标，整个转 by 度 */
const twirl = (c, by) => { const P = polar(c); return (r, o) => P(r, o + by); };
/** 几根转轴的朝向，最外一层那根竖着：行星轨道把外层挤远了，上下也还是对称的 */
function axes(n) {
  const all = halves(AXES[n]()).sort((a, b) => a[1] - b[1]).map(lift), [x, y, z, w] = all.at(-1);
  return all.map((q) => chain([-x, -y, -z, w], q));
}
/** 樱花：金色花心，五片瓣，瓣尖有个缺口。画到 14.8 度，小于 14.5 度就画不开 */
function cherry(s, P, tone) {
  const R = 14.8, core = dots(s, P, range(5, (i) => [0.32 * R, (i - 0.5) * 72]));
  shell(s, core, ['heart', 1]);
  for (let i = 0; i < 5; i++) shell(s, [core[i], ...dots(s, P, [[0.73, -24], [1, -14], [0.8, 0], [1, 14], [0.73, 24]].map(([k, a]) => [k * R, i * 72 + a])), core[(i + 1) % 5]], tone(i));
}
/** 重瓣大花：花心 hub 度，一圈 n 片圆瓣到 R 度，瓣缝里再露出一圈尖瓣到 tip 度。都在一层上，转起来也对得齐 */
function double(s, P, { n, hub, R, tip }) {
  const step = 360 / n, w = Math.min(0.34 * step, step / 2 - 2.2 / Math.sin(R * 0.8 * RAD)), wing = hub + (R - hub) * 0.66;
  const core = dots(s, P, range(n, (i) => [hub, i * step])), side = range(n, (i) => dots(s, P, [[wing, (i + 0.5) * step - w], [wing, (i + 0.5) * step + w]]));
  shell(s, core, ['heart', 1]);
  for (let i = 0; i < n; i++) {
    shell(s, [core[i], side[i][0], s.node(P(R, (i + 0.5) * step)), side[i][1], core[(i + 1) % n]], [0.1, 1]);
    shell(s, [core[i], side[(i + n - 1) % n][1], s.node(P(tip, i * step)), side[i][0]], [0.9, 1]);
  }
}
/** 赤道的藤上长一片叶子：从经度 lon 往斜前方长，side 1 朝上 -1 朝下，k 多大 */
const leaf = (s, lon, side, k) => shell(s, [[0, 0], [5, 3.2], [9, 9.4], [2.6, 6.8]].map(([x, y]) => s.node(at(side * y * k, lon + x * k))), [2, 1]);
/** 一圈 n 片莲瓣，竖着分两条。和 ring 不同的是瓣尖再宽也是一整块，不从当中切开 */
function lotus(s, P, { n, from, to, o, tone }) {
  const step = 360 / n, rows = Math.max(2, Math.min(5, Math.floor((to - from) / 9)));
  for (let i = 0; i < n; i++) {
    const grid = range(rows + 1, (k) => {
      const t = k / rows, r = from + (to - from) * t, sin = Math.sin(r * RAD), w = Math.min(0.92 * step * SHAPE.lotus(t), step - 4.8 / sin) / 2, m = Math.min(2, Math.floor((2 * w * sin) / 4.4));
      return range(m + 1, (j) => s.node(P(r, (i + o) * step + (m ? (2 * j) / m - 1 : 0) * w)));
    });
    grid.slice(1).forEach((b, k) => {
      const a = grid[k], cuts = Math.min(a.length, b.length) - 1 || 1, part = (row, j) => row.slice((j * (row.length - 1)) / cuts, ((j + 1) * (row.length - 1)) / cuts + 1);
      for (let j = 0; j < cuts; j++) shell(s, [...part(a, j), ...part(b, j).reverse()], tone((k + 0.5) / rows));
    });
  }
}
/** 一只蝴蝶，展翅约 28 度 */
function butterfly(s, P) {
  const id = (x, y) => s.node(P(Math.hypot(x, y), Math.atan2(y, x) / RAD)), head = id(0, 2.3), tail = id(0, -2.3);
  for (const d of [-1, 1]) {
    const waist = id(6.4 * d, 0.2);
    shell(s, [head, id(9 * d, 9.6), id(14 * d, 10.4), id(13 * d, 4), waist], [2, 1.1]);
    shell(s, [head, waist, id(10 * d, -5.5), id(6 * d, -10.5), tail], [2.5, 1.1]);
    s.line(head, id(2.3 * d, 8.6), { color: 'line' });
  }
}

export default [
  { id: 'peony', name: '牡丹', lat: 45, make(r, lat) {
    const n = r.pick([5, 6, 7]), k = r.int(5, 7), from = Math.max(90 - lat, 14), top = Math.min(lat - 9, r.num(66, 76)), open = r.num(-6, 10);
    // 宽瓣，边上起伏，每片长短不齐：里面的合着，越往外越开
    const ruffle = (u) => 10 * u * u - (Math.abs(Math.abs(u) - 0.5) < 0.1 ? 4.5 : 0), tone = (t, u) => [Math.min(0.9, 0.75 * t ** 2 + 0.3 * u * u * t), 0.4 + 0.72 * t];
    const bloom = range(k, (i) => { const t = i / (k - 1); return cup(0.52 + 0.38 * t, lat, i % 2, (s, P) => ring(s, P, { n, from, to: 90 + top - (top + open) * t ** 0.8, wide: 0.94, shape: SHAPE.broad, cols: 4, rows: 5, dense: 11, o: r.next(), vary: () => r.num(-8, 4), rim: ruffle, tone })); });
    const leaves = cup(1, lat, false, (s, P) => ring(s, P, { n: n + 2, from, to: r.num(66, 74), wide: 0.8, bend: 10, tone: (t) => [2, 0.5 + 0.5 * t] }));
    return whole([pod(0.42, lat), ...bloom, leaves]);
  } },
  { id: 'mum', name: '秋菊', lat: 45, make(r, lat) {
    const n = r.pick([15, 16, 18, 20]), k = r.int(7, 10), from = Math.max(90 - lat, 18), top = Math.min(lat, r.num(56, 70)), low = Math.min(r.num(18, 34), 62 - from), curl = r.num(6, 26);
    return whole(range(k, (i) => { const t = i / (k - 1); return cup(0.46 + 0.54 * t, lat, i % 2, (s, P) => ring(s, P, { n, from, to: 90 + top - (top + low) * t, wide: r.num(0.52, 0.66), shape: SHAPE.blade, cols: 1, rows: 5, o: r.next(), bend: i % 2 ? -curl : curl, tone: (a) => [-0.35 * (1 - a) + 0.75 * a ** 3 + 0.12 * t, 0.4 + 0.75 * a] })); }));
  } },
  { id: 'tulip', name: '郁金香', lat: 45, make(r, lat) {
    const from = Math.max(90 - lat, 12), to = 90 + Math.min(lat - 3, r.num(62, 70)), face = FRONT + r.num(-5, 5);
    // 瓣上的颜色三种：镶浅边、中间一道火焰、从根到尖慢慢变浅
    const [up, edge] = r.pick([[0.1, 0.75], [0.9, -0.8], [0.7, 0]]), tone = (t, u) => [Math.max(0, up * t + edge * u * u * (0.3 + 0.7 * t)), 0.5 + 0.6 * t];
    const cups = range(2, (i) => cup(0.82 + 0.09 * i, lat, false, (s, P) => tulip(s, (a, o) => P(a, o + face + i * 60), { from, to, tone: (t, u) => { const [x, light] = tone(t, u); return [x, light * (0.7 + 0.3 * i)]; } })));
    const leaves = cup(1, lat, false, (s, P) => ring(s, P, { n: 3, from, to: r.num(98, 114), wide: 0.42, rows: 5, o: (face + 60) / 120, soft: true, tone: (t, u) => ['leaf', 0.6 + 0.4 * t + 0.15 * Math.sign(u)] }));
    return whole([pod(0.62, lat), cups[0], ...[cups[1], leaves].map((l) => l && { ...l, tight: 1.2 })]);
  } },
  { id: 'cactus', name: '仙人球', lat: 60, make(r, lat) {
    // 头顶一圈小花，画得到顶的正中再开一朵
    const y = Math.min(lat - 13.4, 52), m = Math.floor((360 * Math.cos(y * RAD)) / 29), turnBy = FRONT + r.num(-20, 20), tone = r.pick([[0.35, 1.05], [0.85, 1]]), body = cactus(r.pick([9, 10]), lat, y - 14), s = new Sheet();
    for (const c of [...range(m, (j) => at(y, turnBy + (j * 360) / m)), ...(lat === 90 ? [UP] : [])]) flower(s, polar(c), 13.2, tone);
    const top = plain(s, lat);
    return whole([body && { ...body, ratio: 0.92, tight: 1.12 }, top && { ratio: 1, sheet: top, colors: tint, tight: 1.12 }]);
  } },
  { id: 'clover', name: '四叶草', lat: 75, make(r, lat) {
    const base = r.pick([0, 2]), sheet = plain(clover(lat < 90 ? 0.92 : 1, [0.2, 1], [1, 1]), lat);
    // 一棵正对着看的人，歪一点
    const rot = [spin([1, 0, 0], r.num(0, 90)), spin([0, 0, 1], r.num(-6, 6)), spin(UP, r.num(-14, 14) - FRONT)].reduce((q, p) => chain(p, q));
    return whole([orb(0.93, lat, [base, 0.35]), sheet && { ratio: 1, sheet, colors: tint, rot }].map((l) => l && { ...l, tight: 1.1 }));
  } },
  { id: 'garland', name: '花环', lat: 15, make(r, lat) {
    // 三圈互相垂直，最外一圈横着，整个歪一点
    const look = r.pick(WREATHS), lean = chain(spin(at(0, FRONT), r.num(-24, 24)), spin(at(0, FRONT + 90), r.num(-6, 12))), sheet = plain(sash(), lat);
    return sheet && [[1, 0, 0], [0, 0, 1], UP].map((axis, i) => ({ ratio: 0.85 + 0.075 * i, sheet, rot: chain(lean, lift(axis)), colors: wreath(look, i) }));
  } },
  { id: 'sakura', name: '樱花', lat: 75, make(r, lat) {
    const [rose, ground] = r.pick([[[0.9, 1], [2, 0.45]], [[0.9, 1], [0, 0.35]], [[0, 1], [1, 0.85]]]), sheet = plain(sakura({ open: lat < 90, rose, ground, leaves: r.pick([null, [2, 1]]) }), lat);
    return sheet && [{ ratio: 1, sheet, colors: tint, rot: spin(UP, FRONT + 36 + r.num(-8, 8)) }];
  } },
  { id: 'wisteria', name: '紫藤', lat: 75, make(r, lat) {
    const n = r.pick([8, 9, 10, 11]), k = 6, long = r.num(98, 118), step = 360 / n, from = 27;
    // 一串花：中间一根藤，两边一对一对的小瓣，越往下越小越淡
    const strand = (s, P, o, to, wide) => {
      const m = Math.round((to - from) / 9.5), each = (to - from) / m, stem = dots(s, P, range(m + 1, (i) => [from + each * i, o]));
      for (let i = 0; i < m; i++) {
        const t = i / m, q = from + each * (i + 0.72), sin = Math.sin(q * RAD), w = Math.min(wide * (1 - t) + 3.8 * t, 0.44 * step * sin - 2.3) / sin;
        for (const d of [-1, 1]) shell(s, [stem[i], s.node(P(q, o + d * w)), stem[i + 1]], [0.8 * t, 0.6 + 0.5 * t]);
      }
    };
    // 花是从上往下垂的：cup 倒过来用，从顶上画起
    const hung = (ratio, back, draw) => { const l = cup(ratio, lat, !back, draw); return l && { ...l, rot: back ? OVER : undefined }; };
    const hang = range(k, (l) => hung(0.5 + (0.44 * l) / (k - 1), l % 2, (s, P) => range(n, (i) => strand(s, P, (i + (l % 2) / 2 + r.num(-0.05, 0.05)) * step, from + long * r.num(0.45, 1), r.num(6, 7.4)))));
    const roof = hung(1, 0, (s, P) => ring(s, P, { n, from: Math.max(90 - lat, 9), to: r.num(44, 52), wide: 0.95, rows: 3, bend: r.num(-14, 14), tone: (t) => [2, 0.6 + 0.5 * t] }));
    return whole([...hang, roof]);
  } },
  { id: 'hydrangea', name: '紫阳花', lat: 75, make(r, lat) {
    // 一团小花，颜色像水彩一样一片一片地化开：几道方向不同的波加起来
    const waves = range(3, () => ({ to: unit([r.num(-1, 1), r.num(-1, 1), r.num(-1, 1)]), often: r.num(2.4, 4.8), off: r.num(0, 6) }));
    const hue = (p) => 1 + 0.45 * waves.reduce((sum, w) => sum + Math.sin(w.often * (w.to[0] * p[0] + w.to[1] * p[1] + w.to[2] * p[2]) + w.off), 0);
    const R = 9.1, shape = range(4, (i) => [[R, i * 90 - 26], [R * 1.12, i * 90], [R, i * 90 + 26]]).flat(), sites = M.meshes.sunflower(80).filter((c) => Math.abs(c[1]) < Math.sin((lat - R * 1.12) * RAD));
    return whole(range(2, (l) => {
      const s = new Sheet(), took = [];
      // 一朵一朵放，挤着别的花就转个角度再试，都不行就空着
      for (const c of sites) for (let i = 0, by = r.num(0, 90); i < 16; i++, by += 90 / 16) {
        const P = twirl(c, by), all = [c, ...shape.map(([a, o]) => P(a, o))];
        if (!all.every((p) => took.every((q) => gap(p, q) > 0.0735))) continue;
        took.push(...all);
        const [hub, ...q] = all.map((p) => s.node(p)), x = hue(c);
        for (let j = 0; j < 4; j++) shell(s, [hub, ...q.slice(j * 3, j * 3 + 3)], [x + 0.12 * j, l ? 1 : 0.6]);
        break;
      }
      const sheet = plain(s, lat);
      return sheet && { ratio: 0.9 + 0.1 * l, sheet, colors: tint, rot: l ? undefined : OVER };
    }));
  } },
  { id: 'spider', name: '彼岸花', lat: 60, make(r, lat) {
    const n = r.pick([5, 6, 6, 7]), k = r.int(5, 7), from = Math.max(90 - lat, 12), high = Math.min(90 + lat, r.num(150, 164)), curl = r.num(40, 78), m = r.pick([10, 12, 14]), tall = r.num(104, 120);
    const petals = range(k, (i) => { const t = i / (k - 1); return cup(0.4 + 0.5 * t, lat, i % 2, (s, P) => ring(s, P, { n, from, to: high - 42 * t, wide: 0.05 * n, shape: SHAPE.blade, rows: 8, dense: 12.5, o: r.next(), bend: i % 2 ? -curl : curl, tone: (a) => [0.5 * a ** 2, 0.45 + 0.7 * a] })); });
    // 花蕊伸得比花瓣还长，尖上一颗金色的花药
    const threads = cup(1, lat, false, (s, P) => range(m, (i) => {
      const o = (i * 360) / m, stem = dots(s, P, range(5, (j) => [from + 2 + ((tall - from - 2) * j) / 4, o + j * j]));
      stem.slice(1).forEach((x, j) => s.line(stem[j], x, { color: 'line' }));
      shell(s, [stem[4], ...dots(s, P, [[tall + 4.5, o + 21], [tall + 12.5, o + 16], [tall + 4.5, o + 11]])], ['heart', 1.1]);
    }));
    return whole([...petals, threads]);
  } },
  { id: 'vines', name: '缠枝', lat: 75, make(r, lat) {
    // 六根轴，一根轴一层：两头各一朵大花，腰上一圈藤。六圈藤正好从十二朵花中间穿过去，每朵花在自己的轴上转
    const open = lat < 90, n = r.pick(open ? [8, 9, 10] : [6, 7, 8, 9]), R = r.num(24, 26.5) + (open ? 3 : 0), m = 2 * r.pick([12, 15, 18]), step = 360 / m, two = r.odds(0.5), s = new Sheet();
    const big = { n, hub: open ? 15.2 : 8.5, R, tip: R * r.num(1.06, 1.2) };
    for (const c of [UP, DOWN]) double(s, polar(c), big);
    for (let j = 0; j < m; j++) { s.line(s.node(at(0, j * step)), s.node(at(0, (j + 1) * step)), { color: 'line' }); leaf(s, j * step, j % 2 ? -1 : 1, Math.min(1.25, step / 9.5)); }
    const sheet = plain(s, lat);
    return sheet && axes(6).map((rot, i) => ({ ratio: 0.8 + 0.04 * i, sheet, rot, colors: two && i % 2 ? swap : tint }));
  } },
  { id: 'butterfly', name: '蝶恋花', lat: 45, make(r, lat) {
    const n = r.pick([7, 8, 9]), k = r.int(4, 6), from = Math.max(90 - lat, 14), top = Math.min(lat - 2, r.num(58, 70));
    const bloom = range(k, (i) => { const t = i / (k - 1); return cup(0.44 + 0.28 * t, lat, i % 2, (s, P) => lotus(s, P, { n, from, to: 90 + top - (top + 14) * t, o: r.next(), tone: (a) => [0.7 * a ** 2, 0.42 + 0.7 * a] })); });
    // 蝴蝶单独两层，转轴歪着，一层顺一层逆：层一转，就是蝴蝶绕着花飞
    const wings = range(2, (i) => {
      const s = new Sheet(), m = 4 - i, tilt = spin(at(0, FRONT), (i ? -1 : 1) * r.num(10, 25));
      for (let j = 0; j < m; j++) butterfly(s, twirl(at(r.num(-12, 12), ((j + r.num(-0.1, 0.1)) * 360) / m), r.num(-35, 35)));
      const sheet = plain(s, lat);
      return sheet && { ratio: 0.89 + 0.11 * i, sheet, colors: tint, rot: i ? chain(tilt, OVER) : tilt };
    });
    return whole([pod(0.38, lat), ...bloom, ...wings]);
  } },
  { id: 'petals', name: '落樱', lat: 30, make(r, lat) {
    // 六圈花瓣，转轴一圈比一圈歪一点：合起来是一条被风拧过的花瓣河，每圈自己转，花瓣就一直在飘
    const k = 6, lean = r.num(12, 20), way = r.num(0, 360) * RAD, wide = Math.min(lat, 34), whorls = r.int(3, 5);
    return whole([pod(0.42, lat, 1), ...range(k, (l) => {
      const s = new Sheet(), took = [];
      // 随便找个空地，靠赤道的地方密一些
      const drop = (R, tight, draw) => { for (let i = 0; i < 40; i++) { const c = at((r.next() + r.next() - 1) * tight * (wide - R - 0.5), r.num(0, 360)); if (took.every((q) => gap(q.c, c) > (q.R + R + 4.4) * RAD)) { took.push({ c, R }); draw(c); return; } } };
      for (let i = 0; i < whorls; i++) drop(14.8, 0.7, (c) => { const x = r.num(0, 0.5); cherry(s, twirl(c, r.num(0, 72)), (j) => [x + 0.1 * (j % 2), 1]); });
      for (let i = 0; i < 30; i++) drop(6.5, 1, (c) => shell(s, dots(s, twirl(c, r.num(-50, 50)), [[6.5, 180], [5, 90], [6.8, 30], [3.2, 0], [6.8, -30], [5, -90]]), [r.num(0.1, 1), 1]));
      const sheet = plain(s, lat);
      return sheet && { ratio: 0.6 + (0.4 * l) / (k - 1), sheet, colors: tint, rot: spin([Math.cos(way), 0, Math.sin(way)], 20 + l * lean) };
    })]);
  } },
];
