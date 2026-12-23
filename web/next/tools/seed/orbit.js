// 星图里和画法无关的算法（特效开着、关着两种画法共用），照旧版 web/src/seed-app.js 原样搬来：
// 星在图上的位置、星座线、星系里面行星怎么排（轨道半径、星球多大）、转一圈多久、星点闪的快慢。纯函数，不碰页面
import { starKind } from '../../../../src/seed/index.js';

/** 星在星图上的位置（光年）：朝着从上往下看的方向，离母星的远近照真实距离 */
export function planeXY(s) {
  const [x, , z] = s.position;
  const rho = Math.hypot(x, z);
  return rho > 1e-9 ? [(x / rho) * s.distance, (z / rho) * s.distance] : [0, 0];
}
/** 两条线段在中间相交（共用一头不算） */
function segCross(a, b, c, d) {
  const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return o(c, d, a) * o(c, d, b) < 0 && o(a, b, c) * o(a, b, d) < 0;
}
/**
 * 星座线：按真实三维距离从近到远试每一对星，够近（不超过最近邻距离中位数的 1.8 倍）才连；
 * 一颗星最多三条线且两头不能都已经有两条，不连成圈，一组最多 7 颗，在星图上和已有的线交叉就不连。
 * 同一个种子永远一样（距离相同按编号排）。返回 [i, j, 光年]
 */
export function constellations(stars) {
  const n = stars.length;
  if (n < 2) return [];
  const P = stars.map((s) => s.position);
  const xy = stars.map(planeXY);
  const dist = (i, j) => Math.hypot(P[i][0] - P[j][0], P[i][1] - P[j][1], P[i][2] - P[j][2]);
  const pairs = [];
  const nn = new Array(n).fill(Infinity);
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      const d = dist(i, j);
      pairs.push([i, j, d]);
      nn[i] = Math.min(nn[i], d);
      nn[j] = Math.min(nn[j], d);
    }
  const cut = nn.sort((a, b) => a - b)[n >> 1] * 1.8;
  pairs.sort((a, b) => a[2] - b[2] || a[0] - b[0] || a[1] - b[1]);
  const root = stars.map((_, i) => i);
  const size = new Array(n).fill(1);
  const deg = new Array(n).fill(0);
  const find = (i) => (root[i] === i ? i : (root[i] = find(root[i])));
  const edges = [];
  for (const e of pairs) {
    const [i, j, d] = e;
    if (d > cut) break;
    if (deg[i] >= 3 || deg[j] >= 3 || (deg[i] >= 2 && deg[j] >= 2)) continue;
    const a = find(i);
    const b = find(j);
    if (a === b || size[a] + size[b] > 7) continue;
    if (edges.some(([p, q]) => p !== i && p !== j && q !== i && q !== j && segCross(xy[i], xy[j], xy[p], xy[q]))) continue;
    root[a] = b;
    size[b] += size[a];
    deg[i]++;
    deg[j]++;
    edges.push(e);
  }
  return edges;
}

/** 星系里中间那颗多大（连光圈的半径）：主序星从 O 到 M 变小，巨星最大，白矮星最小；画的时候放大 SUN_K 倍（至少比最大的星球大一点）再乘星球的大小系数 */
export const SUN_R = { O: 20, B: 19, A: 18, F: 18, G: 17, K: 16, M: 15, redGiant: 23, yellowGiant: 23, whiteGiant: 23, blueGiant: 23, whiteDwarf: 14, neutronStar: 17, blackHole: 20 };
export const SUN_K = 1.2;
/** 星系里转一圈多少秒：最里面的行星 75 秒，外面的照游戏里的周期比例变慢，超过 4 分钟以后慢慢压住、最慢不到 7.5 分钟（快慢顺序不变） */
export const planetLap = (ratio) => {
  const x = 75 * ratio;
  return x <= 240 ? x : 450 - 210 * Math.exp(-(x - 240) / 210);
};
/** 卫星一圈 20 到 60 秒：游戏里周期长的慢 */
export const moonLap = (period) => Math.min(60, Math.max(20, 20 * (period / 900) ** 0.66));
/** 星球画大（不按真实比例，气态巨星、冰巨星是行星的两倍大）：气态巨星、行星、卫星的基准半径（缩放前的像素） */
export const bodyR = (p) => (p.type === 5 ? 30 : p.orbitAround > 0 ? 12 : 15);
const U_MAX = 1.7;

/** 星系里的星球：{ star, bodies, roots, order }，每颗 { p, r, parent, moons, a0, spd }（同旧版 buildSystem 的数据那半） */
export function systemOf(star) {
  const bodies = star.planets.map((p) => ({ p, r: bodyR(p), parent: null, moons: [], orbit: 0, ext: 0, a0: (p.orbitPhase * Math.PI) / 180, spd: 0, sx: 0, sy: 0 }));
  const byId = new Map(bodies.map((b) => [b.p.id, b]));
  for (const b of bodies) if (b.p.orbitAround > 0) b.parent = byId.get(b.p.orbitAroundId) ?? null;
  for (const b of bodies) b.parent?.moons.push(b);
  for (const b of bodies) b.moons.sort((x, y) => x.p.orbitIndex - y.p.orbitIndex);
  const roots = bodies.filter((b) => !b.parent).sort((a, b) => a.p.orbitIndex - b.p.orbitIndex);
  // 转一圈的秒数：行星照游戏里的周期和最里面那颗的比例，卫星单算；都往一个方向转
  const t0 = Math.min(...roots.map((b) => b.p.orbitalPeriod));
  for (const b of bodies) b.spd = (2 * Math.PI) / (b.parent ? moonLap(b.p.orbitalPeriod) : planetLap(b.p.orbitalPeriod / t0));
  return { star, bodies, roots, order: [...roots, ...bodies.filter((b) => b.parent)], u: 1, sunK: SUN_K };
}

/**
 * 轨道半径和星球大小（按星图大小定，缩放前的像素）：行星按轨道顺序等距，卫星的小圈让开行星的圆面、一圈一颗；
 * 相邻两颗行星（连着卫星）转到一条线上也碰不到，最里面那颗的卫星也碰不到恒星的内圈光晕，最外面的不出星图；
 * u 取放得下的最大值（不超过 1.7·ds），最外一圈至少到原来那么远（半径的 0.55 或少 70 像素）。同旧版 layoutSystem
 */
export function layoutSystem(sys, W, H, ds) {
  if (!sys) return;
  const { roots, bodies } = sys;
  const n = roots.length;
  const kind = starKind(sys.star);
  sys.sunK = Math.max(SUN_R[kind] * SUN_K, ...bodies.map((b) => b.r * 1.05)) / SUN_R[kind];
  if (!n) {
    sys.u = ds;
    return;
  }
  const half = Math.min(W, H) / 2;
  const edge = half - 3;
  for (const b of roots) {
    b.ext = b.r;
    b.moons.forEach((m, j) => {
      m.orbit = b.r + m.r + 2 + j * (2 * m.r + 2);
      b.ext = m.orbit + m.r;
    });
  }
  const first = (SUN_R[kind] + 5) * sys.sunK + roots[0].ext + 2;
  let gap = 0;
  for (let i = 1; i < n; i++) gap = Math.max(gap, roots[i - 1].ext + roots[i].ext + 3);
  const u = (sys.u = Math.max(0.2, Math.min(U_MAX * ds, edge / (first + (n - 1) * gap + roots[n - 1].ext))));
  const out = Math.max((first + (n - 1) * gap) * u, Math.min(Math.max(half * 0.55, half - 70), edge - roots[n - 1].ext * u));
  let r0 = Math.max(first * u, Math.min(out * 0.35, 90 * u));
  let step = n > 1 ? (out - r0) / (n - 1) : 0;
  if (step < gap * u) {
    r0 = Math.max(first * u, out - (n - 1) * gap * u);
    step = n > 1 ? Math.max(0, (out - r0) / (n - 1)) : 0;
  }
  roots.forEach((b, i) => (b.orbit = r0 + i * step));
  for (const b of roots) for (const m of b.moons) m.orbit *= u;
}

/**
 * 星区写实星点的闪法（特效开着）：只动光晕和光芒，±10%；每颗两条正弦叠起来（一轮 3~6 秒、1.7~3 秒，相位随机），
 * 按种子和第几颗星定，同一个种子每次一样（同旧版 twinkleOf）
 */
export function twinkleOf(seed, i) {
  let s = (seed * 2654435761 + i * 40503 + 0x5eed) | 0;
  const rnd = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return [3 + rnd() * 3, 1.7 + rnd() * 1.3, rnd() * Math.PI * 2, rnd() * Math.PI * 2];
}
export const twinkle = ([p1, p2, a, b], t) => 1 + 0.1 * (0.65 * Math.sin((2 * Math.PI * t) / p1 + a) + 0.35 * Math.sin((2 * Math.PI * t) / p2 + b));
