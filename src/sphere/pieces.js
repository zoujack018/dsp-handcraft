// 小件：从现成的作品里剪下一样东西（一座和别的不相连的岛），转到球上任何地方再拼起来（DIY 用，用户 2026/12/31）。
// 转动不改距离，小件自己合规，转到哪儿都合规；只要再查和别的小件碰不碰。
// 沿经纬线走的框架转了就不再沿经纬线，换成几条直的（大圆）；逐格涂的画照新的位置重新取格子。
import { RAD, add, angle, at, chain, cross, dot, elerp, gap, latOf, lonOf, mul, spin, sub, turn, unit } from './vec.js';
import { RULE, Sheet, check } from './sheet.js';
import { cellAt, cells, FULL } from './paint.js';

const NONE = [0, 0, 0, 1], TIGHT = 5e-4, LENGTH = 54912;
export const back = (q) => [-q[0], -q[1], -q[2], q[3]];
/** 弧换成直的，最多偏出去几度（半格涂色 0.75 度的一半） */
export const SAG = 0.35;

// ---------- 剪 ----------

/** 并查集：n 个东西，连上的归一组 */
function groups(n, join) {
  const up = Array.from({ length: n }, (_, i) => i), find = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  join((a, b) => { up[find(a)] = find(b); });
  const all = new Map(); for (let i = 0; i < n; i++) { const r = find(i); if (!all.has(r)) all.set(r, []); all.get(r).push(i); }
  return [...all.values()];
}
/** 一层里几座互不相连的岛：每座 { nodes, frames, shells }（都是编号） */
export function islands(sheet) {
  const { nodes, frames, shells } = sheet, sets = groups(nodes.length, (join) => frames.forEach((f) => join(f.a, f.b))), of = [];
  const out = sets.map((l, k) => { l.forEach((i) => { of[i] = k; }); return { nodes: l, frames: [], shells: [] }; });
  frames.forEach((f, i) => out[of[f.a]].frames.push(i)); shells.forEach((s, i) => out[of[s.nodes[0]]].shells.push(i));
  return out;
}
/** 盖住这些点的最小圆帽（差不多最小）：{ mid, half 半径几度 } */
export function cap(points) {
  let mid = unit(points.reduce(add, [0, 0, 0])); if (!(dot(mid, mid) > 0.5)) mid = points[0];
  const far = () => points.reduce((m, p) => (gap(p, mid) > gap(m, mid) ? p : m));
  let best = mid, half = angle(mid, far());
  for (let i = 0, step = 0.5; i < 120; i++, step *= 0.95) { const p = far(); mid = unit(add(mid, mul(sub(p, mid), step * 0.5))); const h = angle(mid, far()); if (h < half) { half = h; best = mid; } }
  return { mid: best, half: half / RAD };
}
/** 把 mid 转到正中（纬度 0、经度 0），up 朝上 */
function upright(mid, up) {
  const x = unit(mid); let y = sub(up, mul(x, dot(up, x))); if (dot(y, y) < 1e-6) { y = [1, 0, 0]; y = sub(y, mul(x, dot(y, x))); if (dot(y, y) < 1e-6) y = [0, 0, 1]; }
  y = unit(y); const z = cross(x, y);
  // 行向量是 x、y、z 的转动矩阵 → 四元数
  const m = [x, y, z], t = m[0][0] + m[1][1] + m[2][2]; let q;
  if (t > 0) { const s = Math.sqrt(t + 1) * 2; q = [(m[2][1] - m[1][2]) / s, (m[0][2] - m[2][0]) / s, (m[1][0] - m[0][1]) / s, s / 4]; }
  else if (m[0][0] > m[1][1] && m[0][0] > m[2][2]) { const s = Math.sqrt(1 + m[0][0] - m[1][1] - m[2][2]) * 2; q = [s / 4, (m[0][1] + m[1][0]) / s, (m[0][2] + m[2][0]) / s, (m[2][1] - m[1][2]) / s]; }
  else if (m[1][1] > m[2][2]) { const s = Math.sqrt(1 + m[1][1] - m[0][0] - m[2][2]) * 2; q = [(m[0][1] + m[1][0]) / s, s / 4, (m[1][2] + m[2][1]) / s, (m[0][2] - m[2][0]) / s]; }
  else { const s = Math.sqrt(1 + m[2][2] - m[0][0] - m[1][1]) * 2; q = [(m[0][2] + m[2][0]) / s, (m[1][2] + m[2][1]) / s, s / 4, (m[1][0] - m[0][1]) / s]; }
  return q;
}
const line3 = (v, c) => Math.max(0, Math.min(255, Math.round(c[v])));
/**
 * 一层（dress 过的）里剪下一样东西。颜色当场定死成 [r, g, b, 255]。
 * 回 { nodes: [{ p, color }], frames, shells, home 原来那层的坐标 → 正中的四元数, size 多宽（度）, centre 原来在哪, cells 原来那层在它身边的格子（第几格 → 颜色）, painted 壳上涂了几成 }
 */
export function cut(layer, piece) {
  const { sheet, colors, rot = NONE, proto = {}, cells: paint = null } = layer, map = new Map(piece.nodes.map((i, k) => [i, k])), pos = piece.nodes.map((i) => sheet.nodes[i].p);
  const way = piece.frames.flatMap((i) => sheet.path(sheet.frames[i])), { mid, half } = cap([...pos, ...way]), world = turn(rot, mid);
  const home = upright(mid, turn(back(rot), [0, 1, 0]));
  const rgb = (c) => c && [line3(0, c), line3(1, c), line3(2, c), 255], tones = sheet.nodes.map((n) => n.color);
  for (const f of sheet.frames) for (const i of [f.a, f.b]) if (sheet.nodes[i].color == null) tones[i] = tones[i] === 'line' || (f.color ?? 'line') === 'line' ? 'line' : tones[i] ?? f.color;
  const mean = (s) => mul(s.nodes.map((n) => sheet.nodes[n].p).reduce(add), 1 / s.nodes.length);
  return {
    nodes: piece.nodes.map((i) => ({ p: sheet.nodes[i].p, color: rgb(colors(tones[i] ?? 'line', sheet.nodes[i].p)) })),
    frames: piece.frames.map((i) => { const f = sheet.frames[i]; return { a: map.get(f.a), b: map.get(f.b), euler: !!f.euler, proto: f.proto ?? proto.frame ?? 0, color: rgb(colors(f.color ?? 'line', sheet.nodes[f.a].p, undefined, sheet.nodes[f.b].p)) }; }),
    shells: piece.shells.map((i) => { const s = sheet.shells[i]; return { nodes: s.nodes.map((n) => map.get(n)), proto: s.proto ?? proto.shell ?? 0, color: rgb(colors(s.color ?? 0, mean(s), i)) }; }),
    home, size: half * 2, centre: { lat: latOf(world), lon: lonOf(world) }, cells: paint && around(paint, mid, half),
  };
}

/** 只留离正中 half + NEAR 度以内的格子：整层有一万八千多格，每件都带着、撤销又留着几十步，几秒就是几百 MB */
const NEAR = 9;
function around(paint, mid, half) {
  const far = Math.cos(Math.min(180, half + NEAR) * RAD), near = {};
  for (const c of cells()) if (paint[c.i] && dot([c.x, c.y, c.z], mid) >= far) near[c.i] = paint[c.i];
  return near;
}

// ---------- 转 ----------

/** 沿经纬线的框架换成几段直的：偏出去不过 sag 度，一段不短于节点的最小距离。回中间要添的点 */
function straight(A, B, sag = SAG) {
  let pts = [];
  for (let n = 1; n < 9; n++) {
    const p = Array.from({ length: n + 1 }, (_, i) => (i === 0 ? A : i === n ? B : elerp(A, B, i / n)));
    if (n > 1 && p.slice(1).some((v, i) => gap(v, p[i]) < RULE.node + TIGHT)) break;
    pts = p.slice(1, -1);
    // 每段中间离真的弧最远
    if (p.slice(1).every((v, i) => angle(unit(add(p[i], v)), elerp(A, B, (i + 0.5) / n)) <= sag * RAD)) break;
  }
  return pts;
}
/** 正中 → 纬度 lat、经度 lon，再绕自己转 turn 度（从外面看顺时针） */
export const pose = ({ lat = 0, lon = 0, turn: deg = 0 }) => chain(chain(spin([0, 1, 0], -lon), spin([0, 0, 1], lat)), spin([1, 0, 0], deg));
/**
 * 摆一个小件：{ lat, lon, turn 顺时针几度, layer 第几层 }。回 { part, q 原来的坐标 → 新的坐标, nodes, frames, shells, mid, half, top 最高的节点几度, layer }。
 * 绕极轴转的（纬度、朝向都没变）沿经纬线的框架原样留着，别的换成直的
 */
export function place(part, { lat = 0, lon = 0, turn: deg = 0, layer = 0, scale = 1, mirror = false, sag = SAG } = {}) {
  const q = chain(pose({ lat, lon, turn: deg }), part.home), axis = turn(q, [0, 1, 0]), kept = Math.abs(axis[1]) > 1 - 1e-7 && scale === 1 && !mirror;
  const { nodes, frames, shells } = tag(part), to = mover(part, { q, scale, mirror }), S = new Sheet(), ids = nodes.map((n) => S.node(to(n.p), n.color)), way = new Map();
  for (const f of frames) {
    const A = nodes[f.a].p, B = nodes[f.b].p, mids = f.euler && !kept ? straight(A, B, sag).map((p) => S.node(to(p), f.color)) : [], path = [ids[f.a], ...mids, ids[f.b]];
    const full = path.slice(1).flatMap((b, i) => { const l = S.line(path[i], b, { euler: f.euler && kept, color: f.color }); for (let k = 1; k < l.length; k++) S.frameOf(l[k - 1], l[k]).proto = f.proto; return l.slice(i ? 1 : 0); });
    way.set(`${f.a},${f.b}`, full); way.set(`${f.b},${f.a}`, [...full].reverse());
  }
  for (const s of shells) { const l = s.nodes.flatMap((a, i) => way.get(`${a},${s.nodes[(i + 1) % s.nodes.length]}`).slice(0, -1)); S.shells.push({ ...s, nodes: mirror ? l.reverse() : l }); }
  return { part, q, scale, mirror, sheet: S, mid: turn(pose({ lat, lon }), [1, 0, 0]), half: (part.size / 2) * scale, top: S.latitude, layer, exact: kept };
}
/** 放大缩小：离正中的角度乘 scale，方向不变（正中附近不走样，越往外横着越挤）。mirror 左右翻 */
function mover(part, { q, scale, mirror }) {
  if (scale === 1 && !mirror) return (p) => unit(turn(q, p));
  const stand = chain(q, back(part.home));
  return (p) => { let v = turn(part.home, p); if (mirror) v = [v[0], v[1], -v[2]]; const w = Math.acos(Math.max(-1, Math.min(1, v[0]))), h = Math.hypot(v[1], v[2]); if (h > 1e-9) { const a = Math.min(Math.PI, w * scale); v = [Math.cos(a), (v[1] / h) * Math.sin(a), (v[2] / h) * Math.sin(a)]; } return unit(turn(stand, v)); };
}
/** 新位置上的一点 → 原来那层的哪一点 */
function source({ part, q, scale, mirror }) {
  if (scale === 1 && !mirror) { const b = back(q); return (p) => turn(b, p); }
  const b = chain(part.home, back(q)), h = back(part.home);
  return (p) => { let v = turn(b, p); const w = Math.acos(Math.max(-1, Math.min(1, v[0]))) / scale, r = Math.hypot(v[1], v[2]); if (r > 1e-9) v = [Math.cos(w), (v[1] / r) * Math.sin(w), (v[2] / r) * Math.sin(w)]; if (mirror) v = [v[0], v[1], -v[2]]; return turn(h, v); };
}

// ---------- 碰 ----------

/** 弯的框架在游戏里拆成几截直的来量，球越小截得越少：4000 米时最多偏出这么多 */
const BENT = 15 / 4000;
const toLine = (a, b, p) => { const v = sub(b, a), l = dot(v, v), t = l < 1e-10 ? 0 : Math.max(0, Math.min(1, dot(sub(p, a), v) / l)); return gap(unit(add(a, mul(v, t))), p); };
const side = (a, b, p) => dot(cross(a, b), p), crosses = (a, b, c, d) => side(c, d, a) * side(c, d, b) < 0 && side(a, b, c) * side(a, b, d) < 0 && dot(add(a, b), add(c, d)) > 0;
/** 点在不在一圈里：绕了几圈 */
export function within(ring, p) {
  let sum = 0;
  ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length], u = sub(a, mul(p, dot(a, p))), v = sub(b, mul(p, dot(b, p))); sum += Math.atan2(dot(cross(u, v), p), dot(u, v)); });
  return Math.abs(sum) > Math.PI && dot(p, ring.reduce(add)) > 0;
}
const lines = (x) => (x.lines ??= x.sheet.frames.flatMap((f) => { const p = x.sheet.path(f); return p.slice(1).map((b, i) => { const m = unit(add(p[i], b)); return { a: p[i], b, m, r: angle(p[i], b) / 2, bent: f.euler ? BENT : 0 }; }); }));
const rings = (x) => (x.rings ??= x.sheet.shells.map((s) => { const o = x.sheet.outline(s), m = unit(o.reduce(add)); return { o, m, far: Math.max(...o.map((p) => gap(p, m))) }; }));
/** 两个小件放在同一层碰不碰：不碰回 null，碰了回哪条规矩、差多少 */
export function collide(x, y) {
  if (x.layer !== y.layer) return null;
  const away = angle(x.mid, y.mid) / RAD; if (away > x.half + y.half + 4.3) return null;
  const node = RULE.node + TIGHT, line = RULE.line + TIGHT, X = x.sheet.nodes.map((n) => n.p), Y = y.sheet.nodes.map((n) => n.p);
  for (const [P, o] of [[X, y], [Y, x]]) for (const p of P) if (angle(p, o.mid) / RAD <= o.half + 4.3) {
    for (const s of lines(o)) if (dot(p, s.m) > Math.cos(s.r + 0.06)) { const d = toLine(s.a, s.b, p); if (d < line + s.bent) return { rule: 'line', is: d, limit: RULE.line }; }
  }
  for (const p of X) for (const q of Y) if (Math.abs(p[0] - q[0]) < node && Math.abs(p[1] - q[1]) < node) { const d = gap(p, q); if (d < node) return { rule: 'node', is: d, limit: RULE.node }; }
  for (const s of lines(x)) for (const t of lines(y)) if (dot(s.m, t.m) > Math.cos(s.r + t.r + 0.01) && crosses(s.a, s.b, t.a, t.b)) return { rule: 'cross', is: 0, limit: 0 };
  // 一个整个落在另一个的壳里
  for (const [p, o] of [[X[0], y], [Y[0], x]]) for (const r of rings(o)) if (gap(p, r.m) <= r.far && within(r.o, p)) return { rule: 'full', is: 0, limit: 0 };
  return null;
}

// ---------- 拼 ----------

/**
 * 同一层的几个小件并成一张图纸，涂的格子一起取好。list 是 place、settle 回的。回 { sheet, colors, cells, ratio }，直接交给 build.js 的 assemble。
 * 图纸上只记「第几个小件的第几样」，颜色查表：换配色时重剪一遍小件，只换表，图纸不动（tints）
 */
export function join(list, { soft = true, rot } = {}) {
  const S = new Sheet();
  list.forEach(({ sheet: s }, k) => {
    const at = s.nodes.map((n) => S.node(n.p, `${k}|${n.color}`));
    for (const f of s.frames) { S.line(at[f.a], at[f.b], { euler: f.euler, color: `${k}|${f.color}` }); S.frameOf(at[f.a], at[f.b]).proto = f.proto; }
    for (const x of s.shells) S.shells.push({ ...x, color: `${k}|${x.color}`, nodes: x.nodes.map((i) => at[i]) });
  });
  return { ratio: 1, sheet: S, ...(rot && { rot }), ...tints(list, soft) };
}
/** 小件里每样东西的颜色记成号：n 节点、f 框架、s 壳 */
const tag = (part) => (part.tagged ??= { ...part, nodes: part.nodes.map((n, i) => ({ ...n, color: `n${i}` })), frames: part.frames.map((f, i) => ({ ...f, color: `f${i}` })), shells: part.shells.map((s, i) => ({ ...s, color: `s${i}` })) });
const table = (part) => (part.table ??= new Map([...part.nodes.map((n, i) => [`n${i}`, n.color]), ...part.frames.map((f, i) => [`f${i}`, f.color]), ...part.shells.map((s, i) => [`s${i}`, s.color])]));
/** 这几个小件的颜色表和格子 */
export const tints = (list, soft = true) => ({ colors: (c) => { const [k, t] = String(c).split('|'); return table(list[k].part).get(t) ?? null; }, cells: list.some((x) => x.part.cells) ? recell(list, soft) : null });
/** 逐格涂的重新取：新的一格照着转回原来那层看是什么颜色。soft 一格取 3 × 3 个点平均，斜边不起锯齿 */
export function recell(list, soft = true) {
  const out = new Array(LENGTH).fill(null), has = list.filter((x) => x.sheet.shells.length);
  const reach = has.map((x) => Math.cos(Math.min(180, x.half + 2) * RAD)), from = has.map(source), n = soft ? [-1 / 3, 0, 1 / 3] : [0];
  for (const c of cells()) {
    const p = [c.x, c.y, c.z], near = has.flatMap((x, k) => (dot(p, x.mid) >= reach[k] ? [k] : []));
    if (!near.length) continue;
    const k = near.length === 1 ? near[0] : near.reduce((a, b) => (off(has[b], p) < off(has[a], p) ? b : a)), { cells: src } = has[k].part;
    if (!src) continue;
    out[c.i] = sample(src, from[k], c, n);
  }
  return out;
}
/** 离小件的壳多远：在壳里是 0 */
function off(x, p) { let d = 9; for (const r of rings(x)) { if (gap(p, r.m) <= r.far && within(r.o, p)) return 0; d = Math.min(d, ...r.o.map((a, i) => toLine(a, r.o[(i + 1) % r.o.length], p))); } return d; }
function sample(src, to, c, n) {
  const step = 360 / c.of, seen = []; for (const i of n) for (const j of n) { const v = to(at(c.lat + i * 1.5, c.lon + j * step)); seen.push(src[cellAt(latOf(v), lonOf(v)).i]); }
  const mid = seen[seen.length >> 1], on = seen.filter(Boolean); if (on.length * 2 <= seen.length) return null;
  if (on.length === 1) return on[0];
  const lit = on.filter((x) => x[3] > FULL).length * 2 > on.length;
  return [0, 1, 2].map((k) => Math.round(on.reduce((a, x) => a + x[k], 0) / on.length)).concat(lit ? (mid?.[3] > FULL ? mid[3] : on.find((x) => x[3] > FULL)[3]) : FULL);
}

/** 转了以后不合规的退一步：弧直接拉直（少几个节点）。都不行回 null，只能照原来的纬度摆 */
export function settle(part, at = {}, latitude = 90) { for (const sag of [SAG, 99]) { const x = place(part, { ...at, sag }); if (!check(x.sheet, 90).length) return x.top <= latitude ? x : { ...x, over: x.top }; } return null; }
/** 已经换成直弧的小件再挪：只转点，不重做，拖动时用 */
export function move(x, { lat = 0, lon = 0, turn: deg = 0, layer = x.layer } = {}) {
  if (x.exact || x.mirror || x.scale !== 1) return place(x.part, { lat, lon, turn: deg, layer, scale: x.scale, mirror: x.mirror });
  const p = pose({ lat, lon, turn: deg }), q = chain(p, x.part.home), go = chain(q, back(x.q)), S = new Sheet(); x.sheet.nodes.forEach((n) => S.node(turn(go, n.p), n.color));
  for (const f of x.sheet.frames) { S.line(f.a, f.b, f); S.frameOf(f.a, f.b).proto = f.proto; } S.shells = x.sheet.shells.map((s) => ({ ...s }));
  return { ...x, q, sheet: S, mid: turn(p, [1, 0, 0]), top: S.latitude, layer, lines: undefined, rings: undefined };
}

// ---------- 摆 ----------

/** 一圈放 times 个，转、大小、左右翻都照 want。合规又不碰 others 才回摆好的几份，不然回 { miss: size 大小不行 | round 一圈放不下 | near 碰到别的 }。was 是原来摆好的，只挪地方时不重做 */
export function seat(part, { lat = 0, lon = 0, turn = 0, scale = 1, mirror = false, times = 1 }, others = [], was = null) {
  const keep = was?.part === part && !was.exact && was.scale === 1 && scale === 1 && !was.mirror && !mirror, at = [];
  for (let k = 0; k < times; k++) {
    const p = { lat, lon: lon + (360 * k) / times, turn, scale, mirror }, x = keep ? move(was, p) : settle(part, p);
    if (!x) return { miss: 'size' };
    if (at.some((y) => collide(x, y))) return { miss: 'round' };
    if (others.some((y) => collide(x, y))) return { miss: 'near' };
    at.push(x);
  }
  return { at };
}
let spots = null;
/** 新放一件：从想放的地方往外找空位，先往左右找，再往上下找（只找到南北 54 度，两头平着看不见）。回 { lat, lon }，放不下回 null */
export function drop(part, want, others = []) {
  const { lat = 0, lon = 0 } = want, base = settle(part, want), home = at(lat, lon);
  if (!base) return null;
  spots ??= Array.from({ length: 19 * 60 }, (_, i) => [Math.floor(i / 60) * 6 - 54, (i % 60) * 6]);
  const far = ([a, o]) => angle(at(a, o), home) / RAD + Math.max(0, Math.abs(a - lat) - 12) * 1.6;
  for (const [a, o] of [[lat, lon], ...spots.map((x) => [far(x), x]).sort((x, y) => x[0] - y[0]).map((x) => x[1])]) {
    const mid = at(a, o);
    if (others.some((d) => angle(d.mid, mid) / RAD < Math.max(4, (d.half + base.half) * 0.5))) continue;
    const x = move(base, { lat: a, lon: o, turn: want.turn });
    if (!others.some((d) => collide(d, x)) && !seat(part, { ...want, times: 1, lat: a, lon: o }, others).miss) return { lat: a, lon: o };
  }
  return null;
}
