// 戴森球蓝图的几何和数（预览器用）：框架走哪条弧、每层要多少结构点和细胞点、建满发多少电、要研究到几级。
// 都照游戏 0.10.35 的代码：DysonFrame（segCount、GetSegments）、DysonShell.GenerateGeometry（数壳上的格点）、DysonSphere（每点发多少电）
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = len(a); return l > 1e-9 ? mul(a, 1 / l) : [0, 0, 0]; };
const turn = (q, v) => { const u = [q[0], q[1], q[2]], t = mul(cross(u, v), 2); return add(add(v, mul(t, q[3])), cross(u, t)); };
const angle = (a, b) => Math.acos(Math.max(-1, Math.min(1, dot(norm(a), norm(b)))));

/** 光度 1 的恒星旁边，一个结构点、一个细胞点发多少瓦（游戏里每刻 1600、250 焦，一秒 60 刻） */
export const SP_WATTS = 96e3, CP_WATTS = 15e3;
/** 应力系统一级抬 15 度 */
const DEGREES = 15;

/** 经纬度各走各的那种框架（Maths.Elerp）；两头半径一样。回「走到几成在哪」 */
function euler(a, b) {
  const r = len(a), A = norm(a), B = norm(b), pole = (v) => Math.abs(v[0]) < 1e-6 && Math.abs(v[2]) < 1e-6;
  const la = Math.asin(A[1]), lb = Math.asin(B[1]);
  let oa = Math.atan2(A[2], A[0]), ob = Math.atan2(B[2], B[0]);
  if (pole(A)) oa = ob;
  if (pole(B)) ob = oa;
  let d = (ob - oa) % (2 * Math.PI);
  if (d < 0) d += 2 * Math.PI;
  if (d > Math.PI) d -= 2 * Math.PI;
  return (t) => { const l = la + (lb - la) * t, o = oa + d * t; return [r * Math.cos(o) * Math.cos(l), r * Math.sin(l), r * Math.sin(o) * Math.cos(l)]; };
}
const elerp = (a, b, t) => euler(a, b)(t);
function slerp(a, b, t) {
  const w = angle(a, b);
  if (w < 1e-6) return a;
  return add(mul(a, Math.sin((1 - t) * w) / Math.sin(w)), mul(b, Math.sin(t * w) / Math.sin(w)));
}
const along = (f, P, t) => (f.euler ? elerp : slerp)(P.get(f.a), P.get(f.b), t);

/** 框架的结构点：600 米一段，两段一份，最少两段 */
const frameSp = (f, P, R) => (Math.trunc((angle(P.get(f.a), P.get(f.b)) * R) / 600 + 0.5) * 2 || 2) * 10;

/** 壳的边在游戏里折成几段（GetSegments）：直的不折；沿经纬线走的偏出去 15 米就折一下，再均分 */
function segments(f, A, B) {
  if (!f.euler) return [A, B];
  const at = euler(A, B), points = [];
  let from = A, k = 0, n = 1;
  for (let i = 1; i < 40; i++) {
    const p = points[i] = at(i / 40), face = norm(cross(from, p));
    for (let j = k + 1; j < i; j++) {
      if (Math.abs(dot(face, points[j])) > 15) { from = p; k = i; n++; break; }
    }
  }
  return Array.from({ length: n + 1 }, (_, i) => at(i / n));
}

/** 一块壳上有几个细胞点：在球面上铺三角格，数落在壳里、或离边不到半格的格点。给了 share（节点编号 → 几张）就顺手记下每个节点要吸几张：格点归最近的那个角。bent 记着这一层算过的边，两块壳共用的只算一回 */
function shellCp(sides, P, share, bent = new Map()) {
  let poly = [], mid = [0, 0, 0], total = 0;
  for (const { f, back } of sides) {
    const A = P.get(f.a), B = P.get(f.b), d = len(sub(A, B));
    if (!bent.has(f)) bent.set(f, segments(f, A, B));
    const s = bent.get(f);
    mid = add(mid, mul(add(A, B), d / 2));
    total += d;
    for (let i = 0; i < s.length - 1; i++) poly.push(s[back ? s.length - 1 - i : i]);
  }
  if (!total) return 0;
  const R = Math.round(len(poly[0]) * 10) / 10, H = 0.8660254037844386;
  poly = poly.map((q) => mul(norm(q), R));
  const up = norm(mid), c = mul(up, R), far = Math.max(...poly.map((q) => len(sub(c, q))));
  const scale = Math.max(1, Math.trunc((R / 4000) ** 0.75 + 0.5)), g = scale * 80, N = Math.trunc(far / H / g + 2.5);
  let x = norm(cross(up, [0, 1, 0]));
  if (len(x) < 0.1) x = [0, 0, 1];
  const y = norm(cross(x, up)), ray = add(mul(x, 0.915662593339561), mul(y, 0.40194777665596015));
  const w0 = mul(x, g), w1 = sub(mul(x, g / 2), mul(y, H * g)), n = poly.length, half = g / 2;
  // 每条边的数先摊平：点数能到几万，里面这圈不开新数组
  const W = 14, e = new Float64Array(n * W), offs = new Float64Array(n);
  poly.forEach((q, i) => {
    const to = poly[(i + 1) % n], face = norm(cross(q, to)), d = sub(to, q), l = len(d);
    e.set([...q, ...face, dot(face, ray), ...mul(d, 1 / l), l, ...to], i * W);
  });
  const ends = share && sides.map(({ f, back }) => ({ id: back ? f.b : f.a, p: P.get(back ? f.b : f.a), n: 0 }));
  let count = 0;
  for (let m = -N; m <= N; m++) for (let k = -N; k <= N; k++) {
    if (Math.abs(m - k) > N) continue;
    let vx = c[0] + w0[0] * m - w1[0] * k, vy = c[1] + w0[1] * m - w1[1] * k, vz = c[2] + w0[2] * m - w1[2] * k;
    const s = R / Math.sqrt(vx * vx + vy * vy + vz * vz);
    vx *= s; vy *= s; vz *= s;
    let odd = false, near = false;
    // 离哪条边不到半格的就算，不用再看在不在里面。离这条边多远：投影落在边上的算垂距，落在外面的算到端点
    for (let i = 0, o = 0; i < n && !near; i++, o += W) {
      const off = offs[i] = e[o + 3] * vx + e[o + 4] * vy + e[o + 5] * vz;
      if (Math.abs(off) > half) continue;
      const ax = vx - e[o], ay = vy - e[o + 1], az = vz - e[o + 2];
      const u = e[o + 7] * (ax - e[o + 3] * off) + e[o + 8] * (ay - e[o + 4] * off) + e[o + 9] * (az - e[o + 5] * off);
      near = u < 0 ? Math.sqrt(ax * ax + ay * ay + az * az) <= half : u > e[o + 10] ? Math.hypot(vx - e[o + 11], vy - e[o + 12], vz - e[o + 13]) <= half : true;
    }
    if (!near) for (let i = 0, o = 0; i < n; i++, o += W) {
      const t = -offs[i] / e[o + 6];
      if (t < 0) continue;
      let qx = vx + t * ray[0], qy = vy + t * ray[1], qz = vz + t * ray[2];
      const z = R / Math.sqrt(qx * qx + qy * qy + qz * qz);
      qx *= z; qy *= z; qz *= z;
      if ((e[o] - qx) * (e[o + 11] - qx) + (e[o + 1] - qy) * (e[o + 12] - qy) + (e[o + 2] - qz) * (e[o + 13] - qz) < 0) odd = !odd;
    }
    if (!odd && !near) continue;
    count++;
    if (ends) { let best = Infinity, to = null; for (const q of ends) { const d = (vx - q.p[0]) ** 2 + (vy - q.p[1]) ** 2 + (vz - q.p[2]) ** 2; if (d < best) { best = d; to = q; } } to.n++; }
  }
  if (ends) for (const q of ends) share.set(q.id, (share.get(q.id) ?? 0) + q.n * scale * scale * 2);
  return count * scale * scale * 2;
}

const own = (c) => (c && c[3] ? c.slice(0, 3) : null);
/** 沿经纬线走的框架，经度转过多少（弧度）。极点附近弧很短、经度却能转半圈 */
function lonTurn(a, b) {
  const pole = (v) => Math.hypot(v[0], v[2]) < 1e-6 * len(v);
  if (pole(a) || pole(b)) return 0;
  const d = Math.abs(Math.atan2(a[2], a[0]) - Math.atan2(b[2], b[0]));
  return Math.min(d, 2 * Math.PI - d);
}
/** 画一条弧要几个点：短的一段直线就够，长的 6 度一段；沿经纬线走的，经度 15 度一段（不然极点边上的小圆画成方的） */
const steps = (f, P) => {
  const a = P.get(f.a), b = P.get(f.b), n = Math.max(angle(a, b) / (Math.PI / 30), f.euler ? lonTurn(a, b) / (Math.PI / 12) : 0);
  return Math.max(1, Math.min(16, Math.ceil(n - 0.2)));
};

/**
 * 一层画出来要的线和面，半径从小到大。每层 { id 游戏里是第几层, radius, sp 结构点, nodes 几个节点,
 *  frames: [{ p: [[x, y, z], …], color }], shells: [{ p, color }], dots: [{ p: [[x, y, z]], color }] 没连框架的节点,
 *  cells(share) 一块壳一块壳地给细胞点（有的球要数几秒，页面分着数）；给一个 Map 就记下每个节点要吸几张帆 }。坐标是米，恒星在原点；color 是作者上的颜色，没上是 null
 */
export function sphereLayers(d) {
  return d.layers.filter((L) => L.nodes.length).map((L) => {
    // 单层蓝图没写半径（贴到哪层照哪层的），节点上留着原来那层的
    const R = L.radius ?? len(L.nodes[0].pos), P = new Map(L.nodes.map((n) => [n.id, mul(norm(n.pos), R)]));
    const frames = L.frames.filter((f) => P.has(f.a) && P.has(f.b)), between = new Map();
    for (const f of frames) { between.set(`${f.a},${f.b}`, { f, back: false }); between.set(`${f.b},${f.a}`, { f, back: true }); }
    const rings = L.shells.map((s) => ({ s, sides: s.nodes.map((a, i) => between.get(`${a},${s.nodes[(i + 1) % s.nodes.length]}`)) })).filter((x) => x.sides.length > 2 && x.sides.every(Boolean));
    const joined = new Set(frames.flatMap((f) => [f.a, f.b]));
    const at = (f, t) => turn(L.rot, along(f, P, t));
    return {
      id: L.id, radius: R, nodes: L.nodes.length,
      sp: L.nodes.reduce((a, n) => a + n.sp, 0) + frames.reduce((a, f) => a + frameSp(f, P, R), 0),
      * cells(share) { const bent = new Map(); for (const x of rings) yield shellCp(x.sides, P, share, bent); },
      dots: L.nodes.filter((n) => !joined.has(n.id)).map((n) => ({ p: [turn(L.rot, P.get(n.id))], color: own(n.color) })),
      frames: frames.map((f) => { const n = steps(f, P); return { p: Array.from({ length: n + 1 }, (_, i) => at(f, i / n)), color: own(f.color) }; }),
      shells: rings.map(({ s, sides }) => ({ color: own(s.color), p: sides.flatMap(({ f, back }) => { const n = steps(f, P); return Array.from({ length: n }, (_, i) => at(f, back ? 1 - i / n : i / n)); }) })),
    };
  }).sort((a, b) => a.radius - b.radius);
}

/** 戴森云的轨道，半径从小到大：每条 { id 游戏里是第几条, radius, p 一圈点, color } */
export function swarmRings(d) {
  return (d.swarm ?? []).map((o, i) => ({ o, i })).filter(({ o, i }) => o.id === i + 1 && o.on).map(({ o, i }) => ({
    id: o.id, radius: o.radius, color: hsv(d.swarmColors?.[i + 1]),
    p: Array.from({ length: 73 }, (_, k) => turn(o.rot, [o.radius * Math.cos((k / 36) * Math.PI), 0, o.radius * Math.sin((k / 36) * Math.PI)])),
  })).sort((a, b) => a.radius - b.radius);
}
function hsv(c) {
  if (!c || !c[3]) return null;
  const [h, s, v] = c, f = (n) => { const k = (n + h * 6) % 6; return Math.round(255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1)))); };
  return [f(5), f(3), f(1)];
}

export const watts = (sp, cp) => sp * SP_WATTS + cp * CP_WATTS;
/** 贴之前「戴森球应力系统」要几级（0 是不用） */
export const stressLevel = (d) => Math.ceil(d.latitude / DEGREES);
