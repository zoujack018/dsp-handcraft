// 一层戴森球的图：单位球上的节点、框架、壳，和游戏里手画时的规矩。
// 规矩照游戏 0.10.35 的 UIDysonBrush_Node、_Frame、_Shell；贴蓝图时游戏只查纬度，这里照手画的查，画得出来的才算数。数都是单位球上的直线距离
import { RAD, add, angle, cross, dot, elerp, gap, latOf, mul, slerp, sub, unit } from './vec.js';

/** 两个节点最近、节点离别的框架最近、框架最长、壳从中间到角最远 */
export const RULE = { node: Math.sqrt(0.0051122503), line: 0.0525, frame: 0.518, shell: Math.sqrt(0.26832402 * 0.6) };
const SAME = 1e-3, CELL = 0.08, LIMIT = RULE.frame - 1e-3;
/** 自查时收紧一点点：蓝图里的位置存成单精度，别卡在线上 */
const TIGHT = 5e-4;
const box = (p) => [Math.floor(p[0] / CELL), Math.floor(p[1] / CELL), Math.floor(p[2] / CELL)];

export class Sheet {
  nodes = []; frames = []; shells = [];
  #grid = new Map(); #between = new Map();

  #near(p, r) {
    const n = Math.ceil(r / CELL), [x, y, z] = box(p), out = [];
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) for (let k = -n; k <= n; k++) out.push(...(this.#grid.get(`${x + i},${y + j},${z + k}`) ?? []));
    return out;
  }
  /** 这里的节点（没有就添一个），回编号（从 0 起） */
  node(v, color) {
    const p = unit(v), old = this.#near(p, SAME).find((i) => gap(this.nodes[i].p, p) < SAME);
    if (old != null) return old;
    const i = this.nodes.push({ p, color }) - 1, key = box(p).join();
    if (!this.#grid.has(key)) this.#grid.set(key, []);
    this.#grid.get(key).push(i);
    return i;
  }
  frameOf(a, b) { return this.#between.get(a < b ? `${a},${b}` : `${b},${a}`); }
  /** 连一条，太长的中间加节点。回一路上的节点（带两头） */
  line(a, b, { euler = false, color } = {}) {
    if (a === b) return [a];
    const A = this.nodes[a].p, B = this.nodes[b].p, go = euler ? elerp : slerp;
    let n = 1;
    while (Array.from({ length: n }, (_, i) => gap(go(A, B, i / n), go(A, B, (i + 1) / n))).some((d) => d > LIMIT)) n++;
    const path = Array.from({ length: n + 1 }, (_, i) => (i === 0 ? a : i === n ? b : this.node(go(A, B, i / n), color)));
    for (let i = 0; i < n; i++) {
      const [x, y] = [path[i], path[i + 1]], key = x < y ? `${x},${y}` : `${y},${x}`;
      if (x !== y && !this.#between.has(key)) { const f = { a: x, b: y, euler, color }; this.#between.set(key, f); this.frames.push(f); }
    }
    return path;
  }
  /** 一圈节点连起来；fill 铺壳。euler 一个值，或每条边一个 */
  ring(ids, { euler = false, color, line, fill = true, proto } = {}) {
    const all = [];
    ids.forEach((a, i) => { all.push(...this.line(a, ids[(i + 1) % ids.length], { euler: Array.isArray(euler) ? euler[i] : euler, color: line ?? color }).slice(0, -1)); });
    const nodes = all.filter((x, i) => x !== all[(i + 1) % all.length]);
    if (fill && nodes.length > 2) this.shells.push({ nodes, color, proto });
    return nodes;
  }
  /** 照方向给一圈点，同 ring */
  face(points, opts) { return this.ring(points.map((p) => this.node(p)), opts); }
  /** 太大的壳从中间分开（手画铺不上）：中间加一个节点，连到每个角，一角一块 */
  fan(points, opts = {}) {
    const mid = unit(points.reduce(add)), far = Math.max(...points.map((p) => gap(p, mid)));
    if (far <= RULE.shell - 2e-3 || opts.fill === false) return this.face(points, opts);
    points.forEach((p, i) => this.face([mid, p, points[(i + 1) % points.length]], { ...opts, euler: false }));
    return null;
  }
  /** 一条框架走过的点，单位球上 */
  path(f, step = 3 * RAD) {
    const A = this.nodes[f.a].p, B = this.nodes[f.b].p;
    if (!f.euler) return [A, B];
    const n = Math.max(2, Math.ceil((angle(A, B) * 1.6) / step));
    return Array.from({ length: n + 1 }, (_, i) => elerp(A, B, i / n));
  }
  /** 壳的边，走一圈的点 */
  outline(s) {
    return s.nodes.flatMap((a, i) => {
      const f = this.frameOf(a, s.nodes[(i + 1) % s.nodes.length]), p = this.path(f);
      return (f.a === a ? p : [...p].reverse()).slice(0, -1);
    });
  }
  /** 最高的节点在多少度，四舍五入（游戏这么比） */
  get latitude() { return Math.round(this.nodes.reduce((m, { p }) => Math.max(m, Math.abs(latOf(p))), 0)); }
  /** 去掉谁也没连的节点和重复的壳，重新编号 */
  tidy() {
    const used = new Set(this.frames.flatMap((f) => [f.a, f.b])), map = new Map(), seen = new Set(), out = new Sheet();
    this.nodes.forEach(({ p, color }, i) => { if (used.has(i)) map.set(i, out.node(p, color)); });
    for (const f of this.frames) { out.line(map.get(f.a), map.get(f.b), f); }
    for (const s of this.shells) {
      const nodes = s.nodes.map((i) => map.get(i)), key = [...nodes].sort((a, b) => a - b).join();
      if (!seen.has(key)) { seen.add(key); out.shells.push({ ...s, nodes }); }
    }
    return out;
  }
}

/** 点到一段弧（两头近的）多远，照游戏的 PointToSegmentSqr */
function toLine(a, b, p) {
  const v = sub(b, a), l = dot(v, v), t = l < 1e-10 ? 0 : Math.max(0, Math.min(1, dot(sub(p, a), v) / l));
  return gap(unit(add(a, mul(v, t))), p);
}
/** 弯的框架游戏里拆成一截截直的来量：从头起，弯过 bend 就算一截，数出几截再均分 */
function bends(a, b, steps, bend) {
  const P = Array.from({ length: steps }, (_, i) => elerp(a, b, i / steps));
  let n = 1, k = 0;
  for (let i = 1; i < steps; i++) { const face = unit(cross(P[k], P[i])); for (let j = k + 1; j < i; j++) if (Math.abs(dot(face, P[j])) > bend) { k = i; n++; break; } }
  return n;
}
/** 点到弯的框架多远，照游戏拆的量：已经画好的按弯 15 米拆，半径越小截越少；正在画的另有拆法。两种先后有一种够远就画得出来。半径能从 4000 拖到 60000 米，取最近的那次 */
function toBent(a, b, p) {
  const far = (n) => { let d = 9; for (let i = 0; i < n; i++) d = Math.min(d, toLine(elerp(a, b, i / n), elerp(a, b, (i + 1) / n), p)); return d; };
  let d = 9;
  for (let n = bends(a, b, 40, 15 / 4000), most = bends(a, b, 40, 15 / 60000); n <= most; n++) d = Math.min(d, far(n));
  return Math.max(d, far(bends(a, b, 16, 0.013125)));
}
const sideOf = (a, b, p) => dot(cross(a, b), p);
const crosses = (a, b, c, d) => sideOf(c, d, a) * sideOf(c, d, b) < -1e-9 && sideOf(a, b, c) * sideOf(a, b, d) < -1e-9 && dot(add(a, b), add(c, d)) > 0;
/** 点在不在一圈里：绕了几圈 */
function inside(ring, p) {
  let sum = 0;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length], u = sub(a, mul(p, dot(a, p))), v = sub(b, mul(p, dot(b, p)));
    sum += Math.atan2(dot(cross(u, v), p), dot(u, v));
  });
  return Math.abs(sum) > Math.PI;
}

/** 单位球上分格子装东西，找一个点附近的只翻旁边几格 */
class Near {
  #cells = new Map(); #seen = []; #turn = 0;
  static S = 0.12;
  put(p, v) { const [x, y, z] = p, S = Near.S, k = ((Math.floor(x / S) + 16) * 32 + Math.floor(y / S) + 16) * 32 + Math.floor(z / S) + 16, l = this.#cells.get(k); if (!l) this.#cells.set(k, [v]); else if (l.at(-1) !== v) l.push(v); }
  /** 离这几个点 far 以内的都在里面（会多出一些远的），一样的只回一次。v 是编号 */
  of(points, far = Near.S) {
    const n = Math.ceil(far / Near.S), out = [], turn = ++this.#turn;
    for (const p of points) {
      const [x, y, z] = p.map((v) => Math.floor(v / Near.S) + 16);
      for (let i = x - n; i <= x + n; i++) for (let j = y - n; j <= y + n; j++) for (let k = z - n; k <= z + n; k++) for (const v of this.#cells.get((i * 32 + j) * 32 + k) ?? []) if (this.#seen[v] !== turn) { this.#seen[v] = turn; out.push(v); }
    }
    return out;
  }
}
/**
 * 照手画的规矩查一层，回不合的：[{ rule, a, b, is, limit }]，空的就是画得出来。latitude 应力系统到多少度
 */
export function check(s, latitude = 90) {
  const bad = [], { nodes, frames, shells } = s, say = (rule, a, b, is, limit) => bad.push({ rule, a, b, is, limit });
  const node = RULE.node + TIGHT, line = RULE.line + TIGHT, spots = new Near(), lines = new Near(), centres = new Near();
  nodes.forEach(({ p }, i) => spots.put(p, i));
  nodes.forEach(({ p }, i) => {
    const lat = Math.round(Math.abs(latOf(p)));
    if (lat > latitude) say('latitude', i, null, lat, latitude);
    for (const j of spots.of([p])) if (j > i) { const d = gap(p, nodes[j].p); if (d < node) say('node', i, j, d, RULE.node); }
  });
  const pieces = [];
  frames.forEach((f, i) => {
    const d = gap(nodes[f.a].p, nodes[f.b].p);
    if (d > RULE.frame - TIGHT) say('long', i, null, d, RULE.frame);
    const path = s.path(f), fine = path.flatMap((a, k) => { if (k === path.length - 1) return [a]; const n = Math.ceil(gap(a, path[k + 1]) / Near.S); return Array.from({ length: n }, (_, t) => slerp(a, path[k + 1], t / n)); });
    for (let k = 0; k < fine.length - 1; k++) { const id = pieces.push({ i, a: fine[k], b: fine[k + 1] }) - 1; lines.put(fine[k], id); lines.put(slerp(fine[k], fine[k + 1], 0.5), id); lines.put(fine[k + 1], id); }
  });
  const close = new Set(), cut = new Set();
  nodes.forEach(({ p }, i) => {
    for (const k of lines.of([p])) {
      const q = pieces[k], f = frames[q.i], key = `${i},${q.i}`;
      if (f.a === i || f.b === i || close.has(key)) continue;
      let d = toLine(q.a, q.b, p);
      if (f.euler && d >= line && d < line + 0.004) d = Math.min(d, toBent(nodes[f.a].p, nodes[f.b].p, p) + TIGHT - 2e-5); // 细线够远、差得不多的，再照游戏拆的量一次
      if (d < line) { close.add(key); say('line', i, q.i, d, RULE.line); }
    }
  });
  pieces.forEach((q, k) => {
    for (const j of lines.of([q.a, q.b])) {
      if (j <= k) continue;
      const r = pieces[j], key = `${q.i},${r.i}`, f = frames[q.i], g = frames[r.i];
      if (q.i === r.i || cut.has(key)) continue;
      const shared = f.a === g.a || f.a === g.b || f.b === g.a || f.b === g.b;
      if (!shared && crosses(q.a, q.b, r.a, r.b)) { cut.add(key); say('cross', q.i, r.i, 0, 0); }
    }
  });
  const mids = frames.map((f) => { const p = s.path(f); return p.length > 2 ? p[p.length >> 1] : slerp(p[0], p[1], 0.5); }), sets = new Set();
  mids.forEach((p, k) => centres.put(p, k));
  shells.forEach((x, i) => {
    const pts = x.nodes.map((n) => nodes[n].p), mid = unit(pts.reduce(add)), far = Math.max(...pts.map((p) => gap(p, mid)));
    if (far > RULE.shell - TIGHT) say('big', i, null, far, RULE.shell);
    if (new Set(x.nodes).size !== x.nodes.length) say('twice', i, null, 0, 0);
    const ring = s.outline(x), own = new Set(x.nodes);
    for (const n of spots.of([mid], far)) if (!own.has(n) && gap(nodes[n].p, mid) < far && inside(ring, nodes[n].p)) say('full', i, n, 0, 0);
    // 壳里横着一条框架、两块壳叠着，游戏都不让画
    const sides = new Set(x.nodes.map((a, k) => s.frameOf(a, x.nodes[(k + 1) % x.nodes.length]))), key = [...own].sort((a, b) => a - b).join();
    if (sets.has(key)) say('twice', i, null, 0, 0);
    sets.add(key);
    for (const k of centres.of([mid], far)) if (!sides.has(frames[k]) && gap(mids[k], mid) < far && inside(ring, mids[k])) say('under', i, k, 0, 0);
  });
  return bad;
}

/**
 * 框架上多串几个节点，隔 step 度一个（最密 4.2 度）。样子不变，火箭多一点，吸帆的节点多出好几倍。串不下的地方不串。
 * 直着连的框架中间比两头高，串上去的不能过 latitude 度；一条边串多了，壳的中心会偏过去，对面的角嫌远的就少串一条边
 */
export function beads(s, step, latitude = 90) {
  const out = new Sheet(), S = 0.12, grid = new Map(), cell = (p) => p.map((v) => Math.floor(v / S));
  const put = (p, v) => { const k = cell(p).join(); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(v); };
  const near = (p) => { const [x, y, z] = cell(p), o = []; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (let k = -1; k < 2; k++) o.push(...(grid.get([x + i, y + j, z + k].join()) ?? [])); return o; };
  s.nodes.forEach(({ p, color }) => { out.node(p, color); put(p, { p }); });
  s.frames.forEach((f, i) => { const path = s.path(f); path.slice(1).forEach((b, k) => { const a = path[k], n = Math.ceil(gap(a, b) / S); for (let t = 0; t <= n; t++) put(slerp(a, b, t / n), { i, a, b }); }); });
  const fits = (p, i) => Math.round(Math.abs(latOf(p))) <= latitude && near(p).every((q) => (q.p ? gap(q.p, p) >= RULE.node + TIGHT : q.i === i || toLine(q.a, q.b, p) >= RULE.line + TIGHT));
  const more = s.frames.map((f, i) => {
    const A = s.nodes[f.a].p, B = s.nodes[f.b].p, path = s.path(f), long = path.slice(1).reduce((n, b, k) => n + angle(path[k], b), 0) / RAD, go = f.euler ? elerp : slerp;
    for (let n = Math.floor(long / Math.max(4.2, step)); n > 1; n--) {
      const pts = Array.from({ length: n - 1 }, (_, k) => go(A, B, (k + 1) / n));
      if ([A, ...pts].every((p, k) => gap(p, pts[k] ?? B) >= RULE.node + TIGHT) && pts.every((p) => fits(p, i))) { pts.forEach((p) => put(p, { p })); return pts; }
    }
    return [];
  });
  const at = new Map(s.frames.map((f, i) => [f, i])), sides = s.shells.map((x) => x.nodes.map((a, k) => at.get(s.frameOf(a, x.nodes[(k + 1) % x.nodes.length])))), users = s.frames.map(() => []);
  sides.forEach((l, j) => l.forEach((i) => users[i].push(j)));
  const wide = (j, without = -1) => { const pts = [...s.shells[j].nodes.map((n) => s.nodes[n].p), ...sides[j].flatMap((i) => (i === without ? [] : more[i]))], mid = unit(pts.reduce(add)); return Math.max(...pts.map((p) => gap(p, mid))); };
  for (const todo = s.shells.map((_, j) => j); todo.length;) {
    const j = todo.pop();
    if (wide(j) <= RULE.shell - TIGHT) continue;
    const full = sides[j].filter((i) => more[i].length);
    if (!full.length) continue;
    const i = full.map((i) => [wide(j, i), i]).sort((a, b) => a[0] - b[0])[0][1];
    more[i] = []; todo.push(...users[i]);
  }
  const way = new Map();
  s.frames.forEach((f, i) => {
    const ids = [f.a, ...more[i].map((p) => out.node(p, f.color)), f.b];
    ids.slice(1).forEach((b, k) => out.line(ids[k], b, f));
    way.set(`${f.a},${f.b}`, ids); way.set(`${f.b},${f.a}`, [...ids].reverse());
  });
  for (const x of s.shells) out.shells.push({ ...x, nodes: x.nodes.flatMap((a, k) => way.get(`${a},${x.nodes[(k + 1) % x.nodes.length]}`).slice(0, -1)) });
  return out;
}

/** 一块壳的大小：从中间往外投到切面上的面积和周长（游戏的格子铺在切面上）。算好了，任何半径的细胞点都能估 */
export function sizeOf(s, x) {
  const ends = x.nodes.map((n) => s.nodes[n].p);
  const up = unit(ends.reduce((m, a, i) => { const b = ends[(i + 1) % ends.length]; return add(m, mul(add(a, b), gap(a, b) / 2)); }, [0, 0, 0]));
  const flat = s.outline(x).map((p) => mul(p, 1 / Math.max(0.05, dot(p, up))));
  let area = [0, 0, 0], round = 0;
  flat.forEach((p, i) => { const q = flat[(i + 1) % flat.length]; area = add(area, cross(p, q)); round += gap(p, q); });
  return { area: Math.abs(dot(area, up)) / 2, round };
}
/** 估一块壳要几张帆（差千分之几；准数用 view/sphere.js 数） */
export function guessCells({ area, round }, R) {
  const k = Math.max(1, Math.trunc((R / 4000) ** 0.75 + 0.5)), g = 80 * k;
  return ((area * R * R + (round * R * g) / 2 + (Math.PI * g * g) / 4) / ((Math.sqrt(3) / 2) * g * g)) * k * k * 2;
}
/** 一条框架要几枚火箭：600 米一段，来回两段，一段 10 枚 */
export const frameRockets = (turnBy, R) => (Math.trunc((turnBy * R) / 600 + 0.5) * 2 || 2) * 10;
export const NODE_ROCKETS = 30;
