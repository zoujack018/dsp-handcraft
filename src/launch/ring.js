// 绕着纬线一圈圈排的阵列：一张图跨好几条纬度带，把一块地方（极冠、高纬度、赤道）铺满。全球（docs/globe.md）用，消耗页平常的阵列不走这里。
//
// 样子：机器排成一圈一圈（每圈台数照那一行真实的周长算，ring-geo.js 的 ringPlans），两圈夹一条横着的带子，一座物流站出来的一条带从外往里蛇形走完，
//   每台机器一个南北向的分拣器从带上取料。一圈切成 k 份一样的（k 要整除每条带的格数），一份一座站、一张图，绕圈贴 k 次；极冠一条带运得过来就 k = 1，一张图是整个极冠。
// 区：一条纬度带一个区，从南到北；带子落在自己那条带的整数格上，过线照格数比取最近的列（game-rules 第 52 条，5:4、4:3 实测过，别的比例推断）；
//   机器、配电站的经度是小数格。分拣器算取料那头的区（第 67 条，玩家的整星弹射器图也这样）。
// 接缝：每份的西边是经度 0，份和份之间留着圈上两台机器中间的空，带子从那里换行；下一份的机器照周期算进来一起避让。
// 只要一部分台数时，从带子末端往回少放：少的是最靠北的几圈（极冠就是极点那边）。
import { toStr } from '../vendor/codec/parser.js';
import { CELL_M, GAME_VERSION } from '../gamedata.js';
import { HALVES as BANDS, STATION_BACK } from '../emit/lat-bands.js'; // 赤道只排北边一侧
import { powerReach } from '../rules/power.js';
import { SORTER_SPEED } from '../rules/sorter.js';
import { STATION_PORTS } from '../rules/station.js';
import { BOXES } from './check.js';
import { BELTS, COATER, PRO, SORTER_MODEL, SPRAY, SPRAYS, STATION_ID, SUB, TESLA, feedSorter, optionsOf, records } from './common.js';
import { perUnit } from './fuel.js';
import { EJECTOR_WORK_MW, FUELS, GENS, SILO_WORK_MW } from './specs.js';
import { BASE_R, EJECTOR_M, PAD_M, bandAt, cellsAt, far, frameAt, inFrame, leastLon, outside, pointAt, reachOf, ringPlans, solidAt, solidGap } from './ring-geo.js';

const TAU = 2 * Math.PI;
const BELT_R = 0.23;
const BELT_M = BELT_R + 0.03; // 带子那颗球的半径，多留 3 厘米
const BELT_TOP = 1.8; // 带子（连喷涂机背后那段第 1 层的增产剂带）最高到几米；悬得比它高的盒（人造恒星的十字、接收站的盘）底下能走带
const ARM = [0.92, 3.45]; // 分拣器两头隔几格（游戏放得下的是 0.88~3.499）
const FACE_M = 0.56; // 从两边伸到同一行带子上的两个分拣器，中线至少隔这么多米（盒半宽 0.26 m 两个，game-rules 第 62 条）
const TRIES = 80; // 配电站位拆了重补几次
const SUB_GAP = 12.42; // 同一圈两台弹射器中间夹一座卫星配电站时隔几米（顶盘 6.9 m 宽、弹射器 5.45 m 宽）
const SUB_EDGE = 2.7455 + 0.05; // 卫星配电站的顶盘不伸过分界：中心离它几行
const PASS_M = 1.9; // 发射井那种圈：接缝上留给带子往北穿过去的宽（带子 0.52 m，再加落不到正中间的一格）
const LEAN = 0.22; // 分拣器最多斜多少（东西差 ÷ 长）：游戏认口要 14° 以内

/** 供电设施的覆盖、连接半径（米；rules/power.js 写的是赤道的格） */
const reachM = (power) => { const { cover, link } = powerReach(power); return { cover: cover * CELL_M, link: link * CELL_M }; };

const one = (yaw, slot, at) => ({ members: [{ dy: 0, yaw }], feeds: [{ to: 0, slot, at, off: 0, from: 'belt', fromSlot: -1 }] });
/** 聚变的链：n 台首尾相接、隔 4 行，每台一个分拣器从带上（或前一台的 3 号口）取，一个搬不动再加一个（4 号口），口的位置见 fuel.js 的 SLOT_POSE。up 朝西、down 朝东 */
const chain = (n, up, two) => ({
  members: Array.from({ length: n }, (_, i) => ({ dy: i * 4, yaw: up ? 270 : 90 })),
  feeds: Array.from({ length: n }, (_, i) => [
    { to: i, slot: 1, at: 1.685, off: 0, from: i ? i - 1 : 'belt', fromSlot: i ? 3 : -1, out: 0.692 },
    ...(two ? [{ to: i, slot: 0, at: 1.685, off: (up ? -0.8 : 0.8) * CELL_M, from: i ? i - 1 : 'belt', fromSlot: i ? 4 : -1, out: 0.692 }] : []),
  ]).flat(),
});
/**
 * 能这样排的机器。up 在带北、down 在带南：members 一串几台（dy 离带最近那台往外几行），
 * feeds 每个分拣器：送进第几台的几号口、那个口离它中心往带子那边几行（at）、往东几米（off），从带子还是前一台的几号口（离前一台中心往外 out 行）取。
 * apart 同图中心最少隔几米（没有的照建造盒）；beltGap 带南、带北两圈中心至少隔几行；pole 自己就是电线杆；
 * loose 左右错开也嵌不进去的（发射井，正面两角比身子宽）：一圈里不必均匀，富余的挤成几条缝给带子和配电站；near~most 是它离带子几行，pad 离带子几米
 */
function kindOf(id, o) {
  if (id === 2311) return { id, model: 72, apart: EJECTOR_M, beltGap: 5.6, needsPower: true, up: one(270, 1, 1.7887), down: one(270, 0, 1.7887) };
  // 发射井正面朝带子：两只前角伸到 5.97 格，口在 3.896 格（silo.js）
  if (id === 2312) return { id, model: 74, beltGap: 12.4, needsPower: true, loose: { near: 6.18, most: 3.896 + ARM[1], pad: BELT_M }, up: one(180, 0, 3.896), down: one(0, 0, 3.896) };
  const G = GENS[id];
  if (id === 2210) return { id, model: G.model, beltGap: 5.6, pole: { cover: G.cover, link: G.link }, up: one(0, 2, 1.789), down: one(180, 2, 1.789) };
  if (id === 2211) {
    const n = Math.min(o.chain ?? 1, chainMost(o)), two = n * o.per > SORTER_SPEED[o.sorter][3];
    // 口离中心 1.685 格、分拣器至少 0.92 格，两边加起来再留一行，中间才一定有一条整数行走带子
    return { id, model: G.model, beltGap: 6.22, top: 240, skew: true, pole: { cover: G.cover, link: G.link }, up: chain(n, true, two), down: chain(n, false, two) };
  }
  return null;
}
/** 能这样排的机器，从哪条纬度带起用：聚变在高纬度、赤道还是一条带一张的老排法多。接收站在极地也绕圈排，另有一套（dish.js） */
const RING_KINDS = { 2311: 0, 2210: 0, 2211: 4, 2312: 0 };
/** 聚变一条链最多几台：链头那两个分拣器搬得动整条链烧的，再长一圈就占太多行 */
const chainMost = (o) => Math.max(1, Math.min(8, Math.floor((2 * SORTER_SPEED[o.sorter][1]) / o.per + 1e-9)));

/** 一圈切成几份：要整除这块地方每条纬度带的格数 */
export function splitsOf(bands) {
  const g = bands.map((b) => BANDS[b].cells).reduce((a, b) => { while (b) [a, b] = [b, a % b]; return a; });
  return Array.from({ length: g }, (_, i) => i + 1).filter((k) => g % k === 0 && BANDS[bands[0]].cells / k >= 40);
}

/** 过一条分割线，列号怎么对：往北照格数比四舍五入；往南取落到这一列上、错开最小的 */
function colStep(x, from, to) {
  const a = cellsAt(from), b = cellsAt(to);
  if (a === b) return x;
  if (to > from === b <= a) return Math.round((x * b) / a);
  const y = Math.round((x * b) / a);
  for (const c of [y, y - 1, y + 1]) if (Math.round((c * a) / b) === x) return c;
  return y;
}

/** 一块地方的格子：lo~hi 行，每行一份 W 格。格子的状态 own：0 空、-1 占死、n 是第 n 台机器（从 1 数）的地盘 */
export class Field {
  constructor(bands, k) {
    this.bands = bands;
    this.k = k;
    this.lo = BANDS[bands[0]].lo;
    this.hi = BANDS[bands.at(-1)].hi;
    this.span = TAU / k;
    this.rows = this.hi - this.lo + 1;
    this.W = Array.from({ length: this.rows }, (_, i) => cellsAt(this.lo + i) / k);
    this.stride = Math.max(...this.W);
    this.own = new Int32Array(this.rows * this.stride);
  }
  w(row) { return this.W[row - this.lo]; }
  at(row, x) { return (row - this.lo) * this.stride + x; }
  lon(row, x) { return (x * TAU) / cellsAt(row); }
  /** 经度落在那一行的第几列（最近的，不出这一份） */
  col(row, lon) { return Math.max(0, Math.min(this.w(row) - 1, Math.round((lon * cellsAt(row)) / TAU))); }
  has(row, x) { return row >= this.lo && row <= this.hi && x >= 0 && x < this.w(row); }
  /** 某一点周围 reach 米以内的格子（周期地绕圈）：see(行, 列, 往东几米, 往北几米) */
  around(row, lon, reach, see) {
    const f = frameAt(row, lon), rr = Math.ceil(reach / CELL_M) + 1;
    for (let r = Math.max(this.lo, Math.ceil(row - rr)); r <= Math.min(this.hi, row + rr); r++) {
      const cells = cellsAt(r), W = this.w(r), cell = TAU / cells;
      const wide = Math.min(cells / 2 - 1, Math.ceil(reach / (BASE_R * Math.cos((r * TAU) / 1000) * cell)) + 1);
      const mid = Math.round(lon / cell);
      for (let c = mid - Math.max(0, wide); c <= mid + wide; c++) {
        const [e, n] = inFrame(f, pointAt(r, c * cell));
        if (Math.abs(e) <= reach && Math.abs(n) <= reach) see(r, ((c % W) + W) % W, e, n);
      }
    }
  }
}

/** 建筑占地往外放 pad 米以后盖住的格子。top：比它高的盒不算 */
function stamp(F, itemId, yaw, row, lon, pad, top, put) {
  const boxes = BOXES[itemId].filter((b) => b.z0 * CELL_M < top).map((b) => turned(b, yaw));
  if (!boxes.length) return;
  const reach = Math.max(...boxes.map((b) => Math.max(Math.abs(b.x) + b.hx, Math.abs(b.y) + b.hy))) * CELL_M + pad;
  F.around(row, lon, reach, (r, c, e, n) => {
    if (boxes.some((b) => Math.abs(e - b.x * CELL_M) < b.hx * CELL_M + pad && Math.abs(n - b.y * CELL_M) < b.hy * CELL_M + pad)) put(r, c, e, n);
  });
}
function turned(b, yaw) {
  const t = ((Math.round(yaw) % 360) + 360) % 360;
  const [x, y] = t === 0 ? [b.x, b.y] : t === 90 ? [b.y, -b.x] : t === 180 ? [-b.x, -b.y] : [-b.y, b.x];
  return { ...b, x, y, hx: t % 180 ? b.hy : b.hx, hy: t % 180 ? b.hx : b.hy };
}

const turnedBox = (id, yaw) => BOXES[id].map((b) => turned(b, yaw));

/** 从一格走到另一格最省的路（带子只走相邻的格，过线照 colStep）：hard 走不了，机器的地盘能走但很贵（那台就不放了） */
function route(F, from, to, blocked) {
  const N = F.rows * F.stride * 5;
  if (!F.cost) [F.cost, F.prev, F.used] = [new Float32Array(N).fill(Infinity), new Int32Array(N), []];
  const { cost, prev, used } = F;
  for (const k of used) cost[k] = Infinity;
  used.length = 0;
  const heap = [], keys = []; // 二叉堆：heap 是估的总价，keys 是哪一格
  const swap = (a, b) => { [heap[a], heap[b]] = [heap[b], heap[a]]; [keys[a], keys[b]] = [keys[b], keys[a]]; };
  const push = (d, k) => {
    let i = heap.push(d) - 1;
    keys.push(k);
    while (i > 0) { const p = (i - 1) >> 1; if (heap[p] <= heap[i]) break; swap(p, i); i = p; }
  };
  const pop = () => {
    const d = heap[0], k = keys[0], last = heap.pop(), lk = keys.pop();
    if (heap.length) {
      heap[0] = last;
      keys[0] = lk;
      for (let i = 0; ;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l] < heap[m]) m = l; if (r < heap.length && heap[r] < heap[m]) m = r; if (m === i) break; swap(m, i); i = m; }
    }
    return [d, k];
  };
  const set = (k, v, p) => { if (cost[k] === Infinity) used.push(k); cost[k] = v; prev[k] = p; };
  const goal = F.at(...to), guess = (r, x) => Math.abs(r - to[0]) + Math.abs(x / F.w(r) - to[1] / F.w(to[0])) * F.w(r) * 0.6;
  const start = F.at(...from) * 5 + 4;
  set(start, 0, -1);
  push(guess(...from), start);
  while (heap.length) {
    const [d, k] = pop();
    const cell = Math.floor(k / 5), dir = k % 5, r = F.lo + Math.floor(cell / F.stride), x = cell % F.stride;
    if (cell === goal) {
      const path = [];
      for (let q = k; q >= 0; q = prev[q]) { const c = Math.floor(q / 5); path.push([F.lo + Math.floor(c / F.stride), c % F.stride]); }
      return path.reverse();
    }
    if (d > cost[k] + guess(r, x) + 1e-3) continue;
    const next = [[r, x + 1], [r, x - 1]];
    for (const [rr, dd] of [[r + 1, 2], [r - 1, 3]]) {
      if (rr < F.lo || rr > F.hi) continue;
      if (F.w(rr) === F.w(r)) { next[dd] = [rr, x]; continue; }
      // 过线：往北一对一；往南可能有两列落到同一列上，取错开最小的
      const y = colStep(x, r, rr);
      if (rr > r || colStep(y, rr, r) === x) next[dd] = [rr, y];
    }
    for (let dd = 0; dd < 4; dd++) {
      const q = next[dd];
      if (!q || !F.has(...q)) continue;
      const c = F.at(...q);
      if (c !== goal && blocked[c] === -1) continue;
      const skew = F.w(q[0]) === F.w(r) ? 0 : Math.abs(x / F.w(r) - q[1] / F.w(q[0])) * F.w(q[0]);
      const v = cost[k] + 1 + (dir !== 4 && dir !== dd ? 0.4 : 0) + skew + (blocked[c] > 0 ? 80 : 0);
      const kk = c * 5 + dd;
      if (v < cost[kk] - 1e-6) { set(kk, v, k); push(v + guess(...q), kk); }
    }
  }
  return null;
}

const DIRS = { E: 1, W: -1 };
const slotAt = (dx, dy) => STATION_PORTS.find((p) => p.dx === dx && p.dy === dy).slot;

/** 站口那一套：站心 (row, x)、往哪边出料（d）、增产剂从哪边绕（v）。返回各节带子的格子，出界或过线对不上返回 null */
export function mouth(F, row, x, d, v, spray) {
  const feed = Array.from({ length: spray ? 8 : 2 }, (_, i) => [row, x + d * (i + 2), 0]);
  const pro = [];
  if (spray) {
    const col = (dx, dy) => { let c = x + dx, r = row; for (; r !== row + dy; r += v) { if (!F.has(r + v, 0)) return -1; c = colStep(c, r, r + v); } return c; };
    const a = [2, 3, 4].map((i) => [row + v * i, col(d, v * i), 0]), b = [4, 3, 2].map((i) => [row + v * i, col(5 * d, v * i), 0]);
    const from = a[2][1], to = b[0][1];
    pro.push(...a);
    for (let c = from + d; d > 0 ? c < to : c > to; c += d) pro.push([row + 4 * v, c, 0]);
    pro.push(...b, [row + v, col(5 * d, v), 0.5], [row, x + 5 * d, 1]);
  }
  for (const [r, c] of [...feed, ...pro]) if (!F.has(r, c)) return null;
  return { feed, pro, slot: slotAt(2 * d, 0), proSlot: spray ? slotAt(d, 2 * v) : null, coater: spray ? { row, x: x + 6 * d, yaw: d > 0 ? 90 : 270 } : null };
}

/** 两座建筑（连着旁边那一份的）三维上隔得开 2 厘米吗；隔不开是 true */
const tight = (F, idA, yawA, a, idB, yawB, b) => {
  const p = pointAt(a.row, a.lon), wide = reachOf(idA) + reachOf(idB) + 1;
  let A = null;
  return (F.k === 1 ? [0] : [-1, 0, 1]).some((j) => far(p, pointAt(b.row, b.lon + j * F.span)) < wide && solidGap((A ??= solidAt(idA, yawA, a.row, a.lon)), solidAt(idB, yawB, b.row, b.lon + j * F.span)) < PAD_M);
};
/** 两座建筑在球面上挨得近不近，按当地的米粗算（朝向都差不多） */
function nearHit(F, a, boxesA, b, boxesB, pad) {
  for (const j of F.k === 1 ? [0] : [-1, 0, 1]) {
    const [e, n] = inFrame(frameAt(a.row, a.lon), pointAt(b.row, b.lon + j * F.span));
    for (const p of boxesA) for (const q of boxesB) {
      if (p.z0 < q.z1 && q.z0 < p.z1 && Math.abs(e + (q.x - p.x) * CELL_M) < (p.hx + q.hx) * CELL_M + pad && Math.abs(n + (q.y - p.y) * CELL_M) < (p.hy + q.hy) * CELL_M + pad) return true;
    }
  }
  return false;
}

/**
 * 照一种圈的分法把一份排出来：机器、带子、站口。east 第一条带往东走还是往西；site 站放哪。
 * 返回 { machines 照带子先后, chain 带子的格子, mouth, station } 或 null
 */
function lay(kind, F, rings, o) {
  // ---------- 机器、带子走哪几行 ----------
  const seam = -0.5 * (TAU / Math.max(...F.bands.map((b) => BANDS[b].cells)));
  const machines = [];
  const gaps = []; // 圈上留给卫星配电站的宽缝（正中间）
  rings.forEach((g, ring) => {
    // 和旁边的圈错开半个间距嵌着的几圈一起往东挪四分之一个间距：没有一圈的机器正好压在接缝上（那里没有带子的直段给它取料）
    const nested = !kind.loose && (rings[ring - 1]?.m === g.m || rings[ring + 1]?.m === g.m), phase = nested ? 0.25 + g.f : 0;
    const lons = Array.from({ length: g.m }, (_, i) => ((i + 0.5 + phase) % g.m) * (F.span / g.m));
    // 台数和两边的圈都不一样的圈：哪儿对哪儿都放得下，可以不均匀。把富余的长度挤成几个宽缝，配电站放进去就不占机器的位
    if (kind.apart && o.power === 'substation' && !nested) {
      const round = 2 * BASE_R * Math.cos((g.y * TAU) / 1000), wideOf = (m) => 2 * Math.asin(Math.min(1, m / round)); // 直线 m 米是几弧度
      const step0 = wideOf(kind.apart + 0.002), extra = wideOf(SUB_GAP) - step0;
      const n = round < 60 ? 0 : Math.min(Math.floor((F.span - g.m * step0) / extra), Math.floor(g.m / 2));
      if (n > 0) {
        const wide = new Set(Array.from({ length: n }, (_, s) => Math.floor(((s + (ring % 2 ? 0.25 : 0.75)) * g.m) / n)));
        const step = (F.span - wide.size * extra) / g.m;
        let at = step / 2 + (wide.has(g.m - 1) ? extra / 2 : 0);
        for (let i = 0; i < g.m; i++) {
          lons[i] = at;
          if (wide.has(i) && i < g.m - 1) gaps.push({ ring, row: g.y, lon: seam + at + (step + extra) / 2 });
          at += step + (wide.has(i) ? extra : 0);
        }
      }
    }
    if (kind.loose) {
      const round = BASE_R * Math.cos((g.y * TAU) / 1000), step0 = leastLon(kind, g.side, g.y);
      let spare = F.span - g.m * step0;
      const pass = Math.min(spare, PASS_M / round);
      spare -= pass;
      // 缝里的配电站往前后挪一点，最省地方的那处；前面是两只角，后面是背靠背的那一圈
      const wide = o.power !== 'substation' || g.m < 3 ? null : [0.6, 0.2, -0.2, -0.6].map((dy) => { const row = g.y + (g.side === 'down' ? dy : -dy); return { row, step: leastLon(kind, g.side, g.y, { id: SUB, row }) }; }).filter((w) => w.step && w.row - F.lo + 0.5 > SUB_EDGE).sort((a, b) => a.step - b.step)[0];
      const n = wide ? Math.min(Math.floor(spare / (wide.step - step0 + 1e-9)), Math.floor(g.m / 2)) : 0;
      const at = new Set(Array.from({ length: n }, (_, s) => Math.floor(((s + (ring % 2 ? 0.25 : 0.75)) * g.m) / n) % g.m).filter((i) => i < g.m - 1));
      const step = step0 + (spare - at.size * (wide ? wide.step - step0 : 0)) / g.m;
      let lon = (pass + step) / 2;
      for (let i = 0; i < g.m; i++) {
        lons[i] = lon;
        const next = step + (at.has(i) ? wide.step - step0 : 0);
        if (at.has(i)) gaps.push({ ring, row: wide.row, lon: seam + lon + next / 2 });
        lon += next;
      }
    }
    for (const lon of lons) machines.push({ i: machines.length, ring, side: g.side, row: g.y, lon: seam + lon, lane: ring >> 1 });
  });
  const lanes = [];
  for (let j = 0; 2 * j < rings.length; j++) {
    const a = rings[2 * j], b = rings[2 * j + 1];
    const need = kind.up.feeds[0].at, near = kind.loose ? kind.loose.near - need : ARM[0];
    // 整数行，两边分拣器都够得着，尽量在正中间；最里面只有一圈时带子在它北边
    let best = null;
    for (let r = Math.ceil(a.y + need + near); r <= Math.floor(a.y + need + ARM[1]); r++) {
      if (b && (b.y - need - r < near || b.y - need - r > ARM[1])) continue;
      const off = b ? Math.abs((a.y + b.y) / 2 - r) : r - a.y;
      if (!best || off < best.off) best = { r, off };
    }
    if (!best || best.r > F.hi - 2) return null;
    lanes.push(best.r);
  }
  // ---------- 机器的地盘 ----------
  const own = F.own.fill(0);
  for (const m of machines) for (const u of kind[m.side].members) {
    stamp(F, kind.id, u.yaw, m.row + (m.side === 'up' ? u.dy : -u.dy), m.lon, BELT_M, BELT_TOP, (r, c) => { own[F.at(r, c)] = m.i + 1; });
  }
  const onLane = new Set(lanes);
  // ---------- 站放哪 ----------
  const sites = o.station ? stationSites(kind, F, machines, own, onLane, o) : [null];
  // 台数多的先；差不到一台的看带子：从站口到第一台别绕远路（绕着极点走半圈要多几百节，只要几台时全是空跑）
  let best = null;
  const score = (g) => g.machines.length - g.lead / 200;
  // 站在第二条带以北时，出料那条带要从接缝边上穿过南边的带子：哪种都走不通，就把那几条带的西头让出几格再走
  for (const pinch of [0, 5, 8, 12]) {
    if (pinch && best) break;
    for (const site of sites) for (const d of [1, -1]) {
      if (pinch && !site || best && score(best) >= machines.length - (site?.lost.size ?? 0) - 0.1) continue;
      const got = wire(kind, F, machines, own, lanes, site, d, o, pinch);
      if (got && (!best || score(got) > score(best))) best = got;
    }
  }
  return best && { ...best, gaps };
}

/** 站的几个候选位，占掉机器最少的在前 */
function stationSites(kind, F, machines, own, onLane, o) {
  const box = BOXES[STATION_ID[o.station]];
  const back = STATION_BACK[F.bands[0] === 0 ? 'equator' : F.bands[0] < 4 ? 'high' : 'pole'];
  const lowRow = F.lo - 1 + back, highRow = F.hi === 250 ? 236 : F.hi + 1 - back;
  const out = [];
  for (let row = Math.max(lowRow, F.lo + 5); row <= Math.min(highRow, lowRow + 26); row++) {
    if ([...onLane].some((r) => Math.abs(r - row) < 4)) continue;
    const near = machines.flatMap((q) => kind[q.side].members.map((u) => ({ i: q.i, row: q.row + (q.side === 'up' ? u.dy : -u.dy), lon: q.lon, box: turnedBox(kind.id, u.yaw) }))).filter((q) => Math.abs(q.row - row) < 9);
    for (let x = 1; x <= Math.min(F.w(row) - 2, 34); x++) {
      const st = { row, lon: F.lon(row, x) };
      const close = near.filter((q) => nearHit(F, st, box, q, q.box, 0.05));
      for (const d of [1, -1]) for (const v of o.spray ? [1, -1] : [1]) {
        const m = mouth(F, row, x, d, v, !!o.spray);
        if (!m || [...m.feed, ...m.pro].some(([r]) => onLane.has(r))) continue;
        const gone = new Set();
        for (const [r, c] of [...m.feed, ...m.pro]) if (own[F.at(r, c)] > 0) gone.add(own[F.at(r, c)] - 1);
        // 喷涂机比带子宽一点
        if (m.coater) stampCoater(F, m.coater, (r, c) => { if (own[F.at(r, c)] > 0) gone.add(own[F.at(r, c)] - 1); });
        out.push({ ...m, row, x, d, v, lon: st.lon, lost: gone, rough: new Set([...gone, ...close.map((q) => q.i)]).size, far: Math.abs(row - lowRow) + x * 0.1 });
      }
    }
  }
  out.sort((a, b) => a.rough - b.rough || a.far - b.far);
  // 位置差不多的留一个：换几种出料方向、几个地方试。平面上粗算差一点的，这几个再照三维真算
  const keep = [], seen = new Set();
  for (const s of out) {
    const key = `${s.row >> 2},${s.x >> 2},${s.d}`;
    if (seen.has(key)) continue;
    seen.add(key);
    for (const q of machines) for (const u of kind[q.side].members) {
      const at = { row: q.row + (q.side === 'up' ? u.dy : -u.dy), lon: q.lon };
      if (Math.abs(at.row - s.row) < 10 && !s.lost.has(q.i) && tight(F, STATION_ID[o.station], 0, s, kind.id, u.yaw, at)) s.lost.add(q.i);
    }
    keep.push(s);
    if (keep.length >= 5) break;
  }
  return keep.sort((a, b) => a.lost.size - b.lost.size || a.far - b.far);
}
/** 喷涂机的建造盒（东西 3.5 米长、南北 0.7 米宽）压着的格子：它比机器矮，只看挨着它的机器 */
function stampCoater(F, c, put) {
  for (let dx = -1; dx <= 2; dx++) for (const dy of [0]) if (F.has(c.row + dy, c.x + dx * (c.yaw === 90 ? 1 : -1))) put(c.row + dy, c.x + dx * (c.yaw === 90 ? 1 : -1));
}

/** 这几节带子（格子）压着哪几台机器（连着隔壁那几份） */
function pressed(kind, F, machines, path) {
  const balls = path.flatMap(([r, c]) => (F.k > 1 ? [0, F.span, -F.span] : [0]).map((t) => ({ row: r, p: pointAt(r, F.lon(r, c) + t, 0.2) })));
  const lo = Math.min(...path.map(([r]) => r)) - 6, hi = Math.max(...path.map(([r]) => r)) + 6;
  return machines.filter((m) => kind[m.side].members.some((u) => {
    const row = m.row + (m.side === 'up' ? u.dy : -u.dy);
    if (row < lo || row > hi) return false;
    const at = pointAt(row, m.lon), close = balls.filter((b) => Math.abs(b.row - row) < 6 && far(b.p, at) < 9);
    if (!close.length) return false;
    const solid = solidAt(kind.id, u.yaw, row, m.lon);
    return close.some((b) => outside(b.p, solid) < BELT_R + 0.005);
  })).map((m) => m.i);
}

/** 站和第一条带的方向定了以后走带子；穿过机器地盘的那几台不放 */
function wire(kind, F, machines, own, lanes, site, east, o, pinch = 0) {
  const gone = new Set(site?.lost ?? []);
  const blocked = own.slice();
  if (gone.size) for (let i = 0; i < blocked.length; i++) if (blocked[i] > 0 && gone.has(blocked[i] - 1)) blocked[i] = 0;
  if (site) {
    stamp(F, STATION_ID[o.station], 0, site.row, site.lon, BELT_M, BELT_TOP, (r, c) => { blocked[F.at(r, c)] = -1; });
    for (const [r, c] of [...site.feed, ...site.pro]) blocked[F.at(r, c)] = -1;
  }
  const runs = [];
  lanes.forEach((row, j) => {
    const cols = machines.filter((m) => m.lane === j && !gone.has(m.i)).map((m) => F.col(row, m.lon));
    if (!cols.length) return;
    const lo = Math.max(0, Math.min(...cols) - 1, pinch && j && row < site.row ? Math.max(...site.feed.map(([, c]) => c)) + pinch : 0), hi = Math.min(F.w(row) - 1, Math.max(...cols) + 1);
    if (lo >= hi) return;
    const go = (runs.length % 2 === 0) === (east > 0);
    runs.push({ row, lane: j, from: go ? lo : hi, to: go ? hi : lo, d: go ? 1 : -1 });
    for (let c = lo; c <= hi; c++) blocked[F.at(row, c)] = -1;
  });
  if (!runs.length) return null;
  const chain = [];
  const put = (path, lane = -1) => { for (const [r, c] of path) { chain.push({ row: r, x: c, lane }); blocked[F.at(r, c)] = -1; } };
  let at = null;
  if (site) {
    put(site.feed);
    at = site.feed.at(-1);
  }
  for (const run of runs) {
    if (at) {
      const path = route(F, at, [run.row, run.from], blocked);
      if (!path) return null;
      for (const [r, c] of path) { const m = own[F.at(r, c)] - 1; if (m >= 0) gone.add(m); }
      // 一格只记得一台，两台的地盘叠着的地方再照三维量一遍
      for (const i of pressed(kind, F, machines.filter((m) => !gone.has(m.i)), path)) gone.add(i);
      put(path.slice(1, -1));
    }
    put(Array.from({ length: Math.abs(run.to - run.from) + 1 }, (_, i) => [run.row, run.from + run.d * i]), run.lane);
    at = [run.row, run.to];
  }
  const rest = machines.filter((m) => !gone.has(m.i)).map((m) => ({ ...m }));
  return reachBelts(kind, F, rest, chain, lanes, site);
}

/** 每台机器从哪节带子取料：同一行里两边伸过来的分拣器挨得太近时各往外斜一点。够不着的不放。机器照带子的先后排好 */
function reachBelts(kind, F, machines, chain, lanes, site) {
  const nodes = lanes.map(() => []);
  chain.forEach((c, i) => {
    if (c.lane < 0) return;
    const a = chain[i - 1], b = chain[i + 1];
    // 拐弯那一节不取：它的朝向是往外走的那边
    c.straight = (!a || a.row === c.row) && (!b || b.row === c.row);
    nodes[c.lane].push({ i, lon: F.lon(c.row, c.x), straight: c.straight });
  });
  const metre = (row) => BASE_R * Math.cos((row * TAU) / 1000);
  const out = [];
  lanes.forEach((row, j) => {
    const list = nodes[j].filter((n) => n.straight);
    if (!list.length) return;
    const half = TAU / cellsAt(row) / 2;
    const scale = metre(row);
    const nearest = (lon) => list.reduce((p, q) => (Math.abs(q.lon - lon) < Math.abs(p.lon - lon) ? q : p));
    const arms = [];
    const here = machines.filter((m) => m.lane === j).map((m) => ({ ...m, arms: kind[m.side].feeds.filter((f) => f.from === 'belt').map((f) => {
      const drop = m.lon + f.off / metre(m.row), n = nearest(drop);
      const arm = { f, side: m.side, row: m.row, drop, pick: Math.max(n.lon - half, Math.min(n.lon + half, drop)) };
      arms.push(arm);
      return arm;
    }) }));
    const downs = arms.filter((a) => a.side === 'down'), ups = arms.filter((a) => a.side === 'up');
    // 推开这一对可能又挤到旁边那对：再来几遍，还挤着的那台不放
    for (let turn = 0, near = FACE_M; turn < 5; turn++, near = FACE_M - 1e-6) for (const a of downs) for (const b of ups) {
      const d = (b.pick - a.pick) * scale;
      if (Math.abs(d) >= near) continue;
      const push = (FACE_M - Math.abs(d)) / 2 / scale, s = d >= 0 ? 1 : -1;
      a.pick -= s * push;
      b.pick += s * push;
    }
    // 斜着的照真盒子量：半宽 0.26 米，接带子那头多伸 0.315 米、接机器那头缩进 0.385 米
    const armBox = (a) => {
      const y = (a.side === 'up' ? 1 : -1) * (Math.abs(a.row - row) - a.f.at) * CELL_M, x = (a.drop - a.pick) * scale, l = Math.hypot(x, y), u = [x / l, y / l, 0];
      const mid = (l - 0.385 - 0.315) / 2;
      return { o: [a.pick * scale + u[0] * mid, u[1] * mid, 0], axes: [u, [-u[1], u[0], 0], [0, 0, 1]], half: [(l - 0.07) / 2, 0.26, 0.2] };
    };
    const tightArm = new Set(downs.filter((a) => ups.some((b) => Math.abs(b.pick - a.pick) * scale < 1 && solidGap([armBox(a)], [armBox(b)]) < 0.003)));
    for (const m of here) {
      const ok = !m.arms.some((a) => tightArm.has(a)) && m.arms.every((a) => {
        const n = nearest(a.pick);
        a.span = Math.abs(m.row - row) - a.f.at;
        a.node = n.i;
        return Math.abs(a.pick - n.lon) <= half * 1.6 && Math.abs((a.pick - a.drop) * scale) / (a.span * CELL_M) <= LEAN && a.span >= ARM[0] && a.span <= ARM[1];
      });
      if (ok) out.push({ ...m, at: Math.max(...m.arms.map((a) => a.node)), beltRow: row });
    }
  });
  out.sort((a, b) => a.at - b.at);
  return { machines: out, chain, site, lead: out[0]?.at ?? 0 };
}

/**
 * 供电：给要电的点放卫星配电站或电力感应塔，彼此连成一张网。have 是自己就能供电的（人造恒星）。
 * 位置在整数格上，避开机器、带子、站（连着下一份的一起算）。返回 { nodes, dark 照不到的点 }
 */
export function placePower(F, o, solids, chain, targets, have, gaps, slots) {
  const sub = o.power === 'substation', id = sub ? SUB : TESLA;
  const { cover, link } = reachM(o.power);
  const free = new Uint8Array(F.rows * F.stride).fill(1);
  const near = sub ? 1.2 * CELL_M + BELT_M : 0.24 * CELL_M + BELT_M;
  for (const c of chain) F.around(c.row, F.lon(c.row, c.x), near, (r, x) => { free[F.at(r, x)] = 0; });
  const disc = BOXES[id];
  // 顶盘（6~7 m）和 6 m 高的弹射器上下只差一条缝，球面一斜就碰上：平面上叠着的都不放
  for (const s of solids) {
    const boxes = BOXES[s.id].map((b) => turned(b, s.yaw)).filter((p) => disc.some((q) => p.z0 < q.z1 + 0.05 && q.z0 < p.z1 + 0.05));
    if (!boxes.length) continue;
    const reach = Math.max(...boxes.map((b) => Math.max(Math.abs(b.x) + b.hx, Math.abs(b.y) + b.hy))) + Math.max(...disc.map((b) => b.hx));
    F.around(s.row, s.lon, reach * CELL_M + PAD_M, (r, x, e, n) => {
      const k = F.at(r, x);
      if (free[k] && boxes.some((p) => disc.some((q) => p.z0 < q.z1 + 0.05 && q.z0 < p.z1 + 0.05
        && Math.abs(e + (q.x - p.x) * CELL_M) < (p.hx + q.hx) * CELL_M + PAD_M && Math.abs(n + (q.y - p.y) * CELL_M) < (p.hy + q.hy) * CELL_M + PAD_M))) free[k] = 0;
    });
  }
  const cands = [];
  const wide = Math.max(...disc.map((b) => b.hy)) - 0.5; // 顶盘不伸出这块地方
  const last = Math.max(...targets.map((t) => t.row)) + 12;
  for (let r = Math.ceil(F.lo + wide); r <= Math.min(F.hi === 250 ? 247 : F.hi - wide, last); r++) for (let x = 0; x < F.w(r); x++) {
    if (!free[F.at(r, x)]) continue;
    const lon = F.lon(r, x);
    cands.push({ row: r, lon, p: pointAt(r, lon) });
  }
  // 圈上的宽缝，和顶掉一台机器的位（带子从旁边过的不算）
  const pass = (row, lon) => { const f = frameAt(row, lon); return !chain.some((c) => Math.abs(c.row - row) < 3 && inFrame(f, pointAt(c.row, F.lon(c.row, c.x))).slice(0, 2).every((v) => Math.abs(v) < near + 0.05)); };
  const clear = (g) => solids.every((q) => q.m === g.m && g.m != null || Math.abs(q.row - g.row) > 9 || far(pointAt(q.row, q.lon), pointAt(g.row, g.lon)) > 14 || !tight(F, id, 0, g, q.id, q.yaw, q));
  const edge = F.lo - 0.5 + SUB_EDGE; // 顶掉机器的那几个位也一样
  for (const g of gaps) if (g.row <= last && g.row >= edge && pass(g.row, g.lon) && clear(g)) cands.push({ ring: g.ring, row: g.row, lon: g.lon, p: pointAt(g.row, g.lon) });
  for (const s of slots) if (s.row >= edge && pass(s.row, s.lon) && clear(s)) cands.push({ ring: s.ring, row: s.row, lon: s.lon, p: pointAt(s.row, s.lon), kill: s.m });
  // 上面的空格是平面上算的：高纬度旁边那座朝向差几度，方盒的角会探过来，选中之前再照三维真算一遍
  const sure = new Map(), fits = (i) => {
    if (!sure.has(i)) sure.set(i, cands[i].ring != null || clear(cands[i]));
    return sure.get(i);
  };
  return { id, model: sub ? 68 : 44, ...cover3(targets, cands, have, cover, link, F, fits) };
}

/**
 * 按三维距离选供电设施的位：先照亮所有点，再把断开的几片连起来，最后去掉多余的。
 * targets：{ p 位置, m 是第几台机器的（站、喷涂机没有）}；候选的 kill 是要顶掉的那台，能不顶就不顶。
 * 要顶机器的（卫星配电站）另外照三角格子铺几种起手，再补漏、去多余，挑顶掉最少的：光靠贪心会多一倍。
 * fits(第几个候选)：三维上真放得下。返回 { nodes 选上的, kills 顶掉的机器, dark 照不到的点, nets 几张网 }
 */
function cover3(targets, cands, have, cover, link, F, fits) {
  // 旁边两份在同样位置也有一座
  const spin = (p, t) => [p[0] * Math.cos(t) - p[1] * Math.sin(t), p[0] * Math.sin(t) + p[1] * Math.cos(t), p[2]];
  const sides = (p) => (F.k === 1 ? [p] : [p, spin(p, F.span), spin(p, -F.span)]);
  const R = cover - 0.05, key = (p, s) => `${Math.floor(p[0] / s)},${Math.floor(p[1] / s)},${Math.floor(p[2] / s)}`;
  const tg = new Map();
  targets.forEach((q, i) => { const k = key(q.p, R); (tg.get(k) ?? tg.set(k, []).get(k)).push(i); });
  const seen = cands.map(() => null);
  const see = (i) => {
    if (seen[i]) return seen[i];
    const p = cands[i].p, [a, b, c] = p.map((v) => Math.floor(v / R)), out = [];
    for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) for (const t of tg.get(`${a + x},${b + y},${c + z}`) ?? []) if (far(p, targets[t].p) <= R) out.push(t);
    return (seen[i] = out);
  };
  const own = targets.map((t) => have.filter((h) => far(h.p, t.p) <= h.cover - 0.02).length);
  const SPACE = cover > 20 ? 9.8 : 3.55; // 两座配电站的顶盘（6.9 m 见方）斜着也不能碰上（第 41 条）
  // 自己就是电线杆的机器先连成几片（一般就一片），后面只看新放的够得着哪几片
  const clumps = [];
  {
    const left = new Set(have.map((_, i) => i));
    while (left.size) {
      const todo = [left.values().next().value], part = [];
      left.delete(todo[0]);
      while (todo.length) {
        const a = have[todo.pop()];
        part.push(a);
        for (const b of left) if (far(a.p, have[b].p) <= Math.max(a.link, have[b].link) - 0.05) { left.delete(b); todo.push(b); }
      }
      clumps.push(part);
    }
  }
  const joins = new Map(); // 候选 → 够得着哪几片（负的编号）
  const clumpsOf = (i) => {
    if (!joins.has(i)) joins.set(i, clumps.flatMap((c, k) => (c.some((h) => h.m !== (cands[i].kill ?? -1) && far(h.p, cands[i].p) <= Math.max(link, h.link) - 0.05) ? [-k - 1] : [])));
    return joins.get(i);
  };
  const linked = (a, b) => (a >= 0 && b >= 0 ? far(cands[a].p, cands[b].p) <= link - 0.05 : a < 0 ? b >= 0 && clumpsOf(b).includes(a) : clumpsOf(a).includes(b));

  /** 从 start 这几个位起，补到全亮、连成一张网，再去掉多余的。KILL：要顶掉一台机器的位，照亮的点得是不用顶的几倍才选它 */
  const finish = (start, KILL = 2.2) => {
    const lit = Int32Array.from(own), killed = new Set(), pick = [];
    const dead = (t) => targets[t].m != null && killed.has(targets[t].m);
    const gain = (i) => {
      const c = cands[i];
      let g = 0;
      for (const t of see(i)) if (!lit[t] && !dead(t) && (c.kill == null || targets[t].m !== c.kill)) g++;
      return c.kill == null ? g : g / KILL;
    };
    const apart = (i) => pick.every((j) => sides(cands[j].p).every((q) => far(cands[i].p, q) >= SPACE)) && sides(cands[i].p).every((q, j) => !j || far(cands[i].p, q) >= SPACE) && have.every((h) => (h.m === cands[i].kill && h.m != null) || far(cands[i].p, h.p) >= 3.55) && fits(i);
    const take = (i) => { pick.push(i); if (cands[i].kill != null) killed.add(cands[i].kill); for (const t of see(i)) lit[t]++; };
    for (const i of start) if (apart(i)) take(i);
    // 收益只会变小：顶上那个重算完还是最大就选它
    let heap = cands.map((_, i) => [gain(i), i]).filter((x) => x[0]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
    let head = 0;
    while (head < heap.length) {
      const [g, i] = heap[head++];
      const now = gain(i);
      if (!now || !apart(i)) continue;
      if (now < g) {
        let lo = head, hi = heap.length;
        while (lo < hi) { const m = (lo + hi) >> 1; if (heap[m][0] > now || (heap[m][0] === now && heap[m][1] < i)) lo = m + 1; else hi = m; }
        heap.splice(lo, 0, [now, i]);
        if (head > 512) { heap = heap.slice(head); head = 0; }
        continue;
      }
      take(i);
    }
    const parts = () => {
      const left = new Set([...pick, ...clumps.map((_, k) => -k - 1)]), out = [];
      while (left.size) {
        const todo = [left.values().next().value], part = [];
        left.delete(todo[0]);
        while (todo.length) {
          const a = todo.pop();
          part.push(a);
          for (const b of left) if (linked(a, b)) { left.delete(b); todo.push(b); }
        }
        out.push(part);
      }
      return out;
    };
    const gapTo = (i, list) => Math.min(...list.map((j) => (j >= 0 ? far(cands[i].p, cands[j].p) : clumpsOf(i).includes(j) ? 0 : Math.min(...clumps[-j - 1].map((h) => far(h.p, cands[i].p))))));
    for (let guard = 0; guard < 40; guard++) {
      const list = parts();
      if (list.length < 2) break;
      const [a, ...rest] = list.sort((x, y) => y.length - x.length), others = rest.flat();
      let best = null;
      for (let i = 0; i < cands.length; i++) {
        if (cands[i].kill != null) continue;
        const da = gapTo(i, a);
        if (da > link - 0.05) continue;
        const v = Math.max(da, gapTo(i, others));
        if ((!best || v < best.v) && apart(i)) best = { i, v };
      }
      if (!best) break;
      take(best.i);
    }
    // 去掉多余的：点还亮着、网还连着。顶掉机器的先试
    if (parts().length === 1) for (const i of [...pick].sort((a, b) => (cands[b].kill != null) - (cands[a].kill != null))) {
      const k = cands[i].kill;
      if (!see(i).every((t) => lit[t] > 1 || (dead(t) && targets[t].m !== k))) continue;
      const at = pick.indexOf(i);
      pick.splice(at, 1);
      if (parts().length <= 1) { for (const t of see(i)) lit[t]--; if (k != null) killed.delete(k); } else pick.splice(at, 0, i);
    }
    return { pick, killed, dark: targets.filter((_, t) => !lit[t] && !dead(t)), nets: parts().length };
  };

  let best = finish([]);
  const bad = (x) => x.dark.length * 100 + (x.nets > 1 ? 1000 : 0) + x.killed.size + x.pick.length * 0.01;
  const better = (x) => { if (bad(x) <= bad(best)) best = x; };
  const slots = cands.map((c, i) => i).filter((i) => cands[i].ring != null);
  if (slots.length && best.killed.size > 1) {
    const rings = Math.max(...slots.map((i) => cands[i].ring)) + 1;
    const byRing = Array.from({ length: rings }, (_, r) => slots.filter((i) => cands[i].ring === r));
    const lon0 = Math.min(...slots.map((i) => cands[i].lon)), span = Math.max(...slots.map((i) => cands[i].lon)) - lon0;
    // 起手：从第 a 圈起每隔 h 圈放一行，一行里隔 wide 米，行和行错开半个
    for (const h of [2, 3, 4]) for (let a = 0; a < h; a++) for (const wide of [40, 45, 49]) for (const f of [0.25, 0.5, 0.75]) {
      const start = [];
      for (let r = a, j = 0; r < rings; r += h, j++) {
        const list = byRing[r];
        if (!list.length) continue;
        const metre = BASE_R * Math.cos((cands[list[0]].row * TAU) / 1000), n = Math.max(1, Math.ceil((span * metre) / wide));
        for (let q = 0; q < n; q++) {
          const lon = lon0 + ((q + (j % 2 ? 1 - f : f)) * span) / n;
          let pickOne = -1, near = Infinity;
          for (const i of list) { const d = Math.abs(cands[i].lon - lon) * metre + (cands[i].kill != null ? 7 : 0); if (d < near) [pickOne, near] = [i, d]; }
          if (!start.includes(pickOne)) start.push(pickOne);
        }
      }
      better(finish(start));
    }
    // 再拆几座挨着的重补，少顶一台就留下。随机数是固定的，同样的图每次一样
    let seed = 7;
    const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    for (let t = 0; t < TRIES && best.pick.length; t++) {
      const c = cands[best.pick[Math.floor(rnd() * best.pick.length)]].p, wide = cover * (0.9 + rnd() * 1.2);
      better(finish(best.pick.filter((i) => far(cands[i].p, c) > wide), 1 + rnd() * 3));
    }
  }
  return { nodes: best.pick.map((i) => cands[i]), kills: [...best.killed], dark: best.dark, nets: best.nets };
}

/**
 * 一块地方排一张（或绕圈 k 张一样的）。id 哪种机器；o：bands 哪几条纬度带（从南到北连着的）、k 一圈几份、n 最多几台（没给就排满）、
 * per 每台每分钟要几个料、item 送什么料，和 common.js optionsOf 整理过的那几样（spray、belt、pile、station、power、sorter……）。
 * 返回 { machines, chain, site, power, F, plan } 或 null（放不下）
 */
function ringLayout(id, o) {
  const kind = kindOf(id, o);
  if (!kind) return null;
  const F = new Field(o.bands, o.k);
  const plans = plansOf(kind, F, o.k);
  const each = kind.up.members.length; // 一串几台
  const cap = Math.floor((BELTS[o.belt].perMin * o.pile) / (o.per * each) + 1e-9);
  if (cap < 1) return null;
  let best = null;
  for (const plan of plans) {
    if (best && best.machines.length >= Math.min(plan.n - (o.station ? 1 : 0), cap)) break;
    const got = lay(kind, F, plan.rings, o);
    if (got && (!best || got.machines.length > best.machines.length)) best = { ...got, plan };
  }
  if (!best) return null;
  // 供电会顶掉几台：先多留几台，排完供电再从带子末端减到要的台数。不够就再多留
  const most = Math.min(cap, Math.ceil((o.n ?? Infinity) / each)), all = best.machines;
  const out = new Set();
  for (let take = Math.min(all.length, most), guard = 0; guard < 8; guard++) {
    const list = all.filter((m) => !out.has(m.i)).slice(0, take);
    const got = { ...best, F, kind, cap, machines: list, chain: cutChain(best.chain, list) };
    got.power = powerFor(got, o);
    const dark = got.power?.dark ?? [];
    if (dark.length) {
      if (dark.some((t) => t.m == null)) return null;
      for (const t of dark) out.add(t.m);
      continue;
    }
    const kills = new Set(got.power?.kills ?? []);
    got.machines = list.filter((m) => !kills.has(m.i));
    if (got.machines.length >= most || list.length < take || take >= all.length) {
      if (got.machines.length > most) got.machines = got.machines.slice(0, most);
      got.chain = cutChain(best.chain, got.machines);
      return got;
    }
    take = Math.min(all.length, take + most - got.machines.length);
  }
  return null;
}
/** 这块地方每圈排几台的几种分法 */
function plansOf(kind, F, k) {
  const key = [kind.id, kind.up.members.length, F.lo, F.hi, k].join();
  if (!planMemo.has(key)) {
    // 圈的中心离这块地方的边至少几米：弹射器和隔壁块的也要隔开 10.6 m，各让一半；别的照建造盒不伸过线
    const reach = Math.max(...['up', 'down'].flatMap((s) => kind[s].members.flatMap((u) => BOXES[kind.id].map((b) => turned(b, u.yaw)).map((b) => b.hy + Math.abs(b.y)))));
    // 发射井正面、背面不一样长：最南一圈背朝南，只算背后那截（分界线是弯的，多让 0.2 米）
    const back = kind.loose && Math.max(...BOXES[kind.id].map((b) => turned(b, kind.down.members[0].yaw)).map((b) => b.hy - b.y)) + 0.2 / CELL_M;
    const edge = (kind.apart ? kind.apart / 2 : reach * CELL_M + PAD_M) / CELL_M;
    planMemo.set(key, ringPlans(kind, F.lo - 0.5 + (back || edge), F.hi === 250 ? kind.top ?? 246 : F.hi + 0.5 - edge, k));
    if (planMemo.size > 60) planMemo.delete(planMemo.keys().next().value);
  }
  return planMemo.get(key);
}
const planMemo = new Map();
const MOST_UNITS = 700; // 一张图最多几台：再多就一圈多切几份，出图、看图都快

/** 带子留到最后一个取料的再往外一节 */
function cutChain(chain, machines) {
  const last = Math.max(...machines.map((m) => m.at));
  const end = chain[last + 1]?.row === chain[last].row ? last + 1 : last;
  return chain.slice(0, end + 1);
}
function powerFor(g, o) {
  if (!o.power) return null;
  const { F, kind, machines, site, chain } = g;
  const solids = machines.flatMap((m) => kind[m.side].members.map((u) => ({ id: kind.id, yaw: u.yaw, row: m.row + (m.side === 'up' ? u.dy : -u.dy), lon: m.lon, m: m.i })));
  const targets = [], want = (row, lon, m) => targets.push({ row, p: pointAt(row, lon), m });
  for (const m of machines) {
    if (kind.needsPower) want(m.row, m.lon, m.i);
    for (const a of m.arms) want(m.beltRow, a.pick, m.i);
  }
  const have = kind.pole ? solids.map((s) => ({ p: pointAt(s.row, s.lon), m: s.m, ...kind.pole })) : [];
  let belts = chain;
  if (site) {
    solids.push({ id: STATION_ID[o.station], yaw: 0, row: site.row, lon: site.lon });
    want(site.row, site.lon);
    if (site.coater) want(site.coater.row, F.lon(site.coater.row, site.coater.x));
    belts = [...chain, ...site.pro.map(([row, x]) => ({ row, x }))];
  }
  const slots = kind.up.members.length === 1 && o.power === 'substation' ? machines.map((m) => ({ ring: m.ring, row: m.row, lon: m.lon, m: m.i })) : [];
  return placePower(F, o, solids, belts, targets, have, g.gaps ?? [], slots);
}

/** 选项整理好，另算出每台每分钟要几个料（per） */
function ringOptions(id, opts) {
  const o = optionsOf(DEFAULTS, opts), G = GENS[id];
  o.orbit = opts.orbit ?? 1;
  if (G) o.fuel = G.fuels.includes(Number(opts.fuel)) ? Number(opts.fuel) : G.fuels[0];
  if (G) o.unit = perUnit(id, o.fuel, o.spray);
  o.per = G ? o.unit.fuelPerMin : SHOTS[id].each * SPRAY[o.spray].speed;
  if (G && !o.station && !o.spray) o.power = ''; // 发电建筑自己给分拣器供电
  return o;
}
/**
 * 一块地方（bands 从南到北连着的几条纬度带）怎么切最多：一圈切几份、聚变一条链几台。先照圈的分法估，再把估得最多的真排一遍。
 * 返回 { k, chain, r 排满的那张, total 一共几台, room 圈上一共几个位（没算站占的、带子运不过来的） }，放不下返回 null
 */
export function ringBest(id, opts) {
  if (!(opts.bands[0] >= RING_KINDS[id])) return null;
  const o = ringOptions(id, opts), tries = [];
  let room = 0;
  for (let chain = 1; chain <= (id === 2211 ? chainMost(o) : 1); chain++) {
    const kind = kindOf(id, { ...o, chain });
    const cap = Math.floor((BELTS[o.belt].perMin * o.pile) / (o.per * chain) + 1e-9);
    if (cap < 1) break;
    let free = 0; // 一条带运得过来的切法试了几种：再切细只是多几座站
    for (const k of splitsOf(o.bands)) {
      const n = plansOf(kind, new Field(o.bands, k), k)[0]?.n ?? 0;
      room = Math.max(room, n * k * chain);
      if (n * chain > MOST_UNITS && cap * chain > MOST_UNITS) continue;
      tries.push({ k, chain, n: Math.min(n - (o.station ? 1 : 0), cap) * k * chain });
      if (n <= cap && ++free >= 2) break;
    }
  }
  tries.sort((a, b) => b.n - a.n || a.k - b.k);
  let best = null;
  for (const t of tries.slice(0, 3)) {
    if (best && best.total >= t.n) break;
    const r = ringArray(id, { ...opts, k: t.k, chain: t.chain });
    const total = r ? (r.ejectors ?? r.silos ?? r.units) * t.k : 0;
    if (total > (best?.total ?? 0)) best = { ...t, r, total, room };
  }
  return best;
}
/** 交给引擎的参数怎么写：哪几条带、一圈几张、聚变一条链几台 */
export const ringKey = (bands, k, chain = 1) => `${bands[0]}-${bands.at(-1)}x${k}${chain > 1 ? `c${chain}` : ''}`;
export function ringFrom(key) {
  const m = /^(\d+)-(\d+)x(\d+)(?:c(\d+))?$/.exec(String(key));
  if (!m) return null;
  const [lo, hi, k, chain] = m.slice(1).map((v) => Number(v ?? 1));
  if (hi < lo || !BANDS[hi]) return null;
  const bands = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
  return splitsOf(bands).includes(k) ? { bands, k, chain } : null;
}

const DEFAULTS = { spray: 3, belt: 3, sorter: 2013, station: 'ils', pile: 4, power: 'substation', warper: false };
/** 两种发射器：送什么、不喷时每台每分钟几个、图标题写什么 */
const SHOTS = { 2311: { item: 1501, each: 20, name: '电磁轨道弹射器', what: '太阳帆', mw: EJECTOR_WORK_MW }, 2312: { item: 1503, each: 5, name: '垂直发射井', what: '小型运载火箭', mw: SILO_WORK_MW } };

/**
 * 出一张图。bands 占哪几条纬度带（从南到北连着），k 一圈贴几张，n 最多几台（没给就排满），fuel 发电建筑烧什么，orbit 弹射器几号轨道，
 * 别的选项同 ejectorArray / fuelArray。放不下、运不过来的组合返回 null（外面退回一条带一张的老排法）。
 * 返回的字段照那两个函数，另有 bands、k（全球拼图用的 place 从这两个来）
 */
export function ringArray(id, opts) {
  const o = ringOptions(id, opts);
  const G = GENS[id], T = SHOTS[id], s = SPRAY[o.spray], unit = o.unit;
  if (opts.rate != null) o.n = Math.ceil(opts.rate / (G ? unit.mw : T.each * s.speed) - 1e-9);
  const L = ringLayout(id, o);
  if (!L?.machines.length) return null;
  const item = G ? o.fuel : T.item;

  // ---------- 记录 ----------
  const { B, add, base, station } = records(o);
  const first = o.bands[0];
  /** 建筑的一头摆到第几行、经度几弧度、第几层，按第 band 条带那个区的格子写 */
  const place = (b, end, band, row, lon, z = 0) => {
    b.areaIndex = band - first;
    b.localOffset[end] = { x: (lon * BANDS[band].cells) / TAU, y: row - BANDS[band].lo, z };
  };
  const put = (itemId, model, row, lon, yaw = 0) => {
    const b = add(base(itemId, model, 0, 0, yaw));
    for (const end of [0, 1]) place(b, end, bandAt(row), row, lon);
    return b;
  };
  const { F, site } = L;
  let st = null;
  if (site) {
    st = station(item, site.slot, site.proSlot);
    for (const end of [0, 1]) place(st, end, bandAt(site.row), site.row, site.lon);
  }
  const belt = BELTS[o.belt];
  const lay = (cells, slot, what) => {
    const list = cells.map(([row, x, z]) => {
      const b = add(base(belt.id, belt.model, 0, 0));
      Object.assign(b, { outputToSlot: 1, inputToSlot: 1 });
      for (const end of [0, 1]) { place(b, end, bandAt(row), row, 0, z); b.localOffset[end].x = x; }
      return b;
    });
    list.forEach((b, i) => {
      const [p, q] = i + 1 < cells.length ? [cells[i], cells[i + 1]] : [cells[i - 1], cells[i]];
      const h = q[0] !== p[0] ? (q[0] > p[0] ? 0 : 180) : q[1] > p[1] ? 90 : 270;
      b.yaw = [h, h];
      if (i + 1 < list.length) b.outputObjIdx = list[i + 1].index;
      if (i) b.inputObjIdx = list[i - 1].index;
    });
    if (st) Object.assign(list[0], { inputObjIdx: st.index, inputFromSlot: slot });
    else list[0].parameters = { iconId: what, count: 0 };
    return list;
  };
  const nodes = lay(L.chain.map((c) => [c.row, c.x, 0]), site?.slot, item);
  if (site?.coater) {
    lay(site.pro, site.proSlot, PRO[o.spray]);
    const c = put(COATER, 120, site.coater.row, F.lon(site.coater.row, site.coater.x), site.coater.yaw);
    Object.assign(c, { outputToSlot: 14, inputFromSlot: 15, outputFromSlot: 15, inputToSlot: 14 });
  }
  const metre = (row) => BASE_R * Math.cos((row * TAU) / 1000);
  let units = 0;
  for (const m of L.machines) {
    const side = L.kind[m.side], sign = m.side === 'up' ? 1 : -1, len = side.members.length;
    const rows = side.members.map((u) => m.row + sign * u.dy);
    const list = side.members.map((u, i) => {
      const b = put(id, L.kind.model, rows[i], m.lon, u.yaw);
      if (id === 2311) b.parameters = { orbitId: o.orbit, tenfoldSpeed: false };
      return b;
    });
    units += len;
    const heads = side.feeds.filter((f) => f.to === 0).length;
    for (const f of side.feeds) {
      const arm = m.arms.find((a) => a.f === f);
      const from = f.from === 'belt' ? m.beltRow : rows[f.from] + sign * f.out, to = rows[f.to] - sign * f.at;
      // 带子在两条纬度带的缝边上时取料那头会偏一点：跨几格连东西向一起量
      const side2 = arm ? ((m.lon + f.off / metre(to) - arm.pick) / TAU) * BANDS[bandAt((from + to) / 2)].cells : 0;
      const span = Math.hypot(to - from, side2), cells = span < 1.7 ? 1 : Math.min(3, Math.round(span));
      const load = (o.per * (len - f.to)) / heads, sorter = feedSorter(o, cells, load);
      if (SORTER_SPEED[sorter][cells] < load - 1e-9) return null;
      const src = arm ? nodes[arm.node] : list[f.from];
      const b = add(base(sorter, SORTER_MODEL[sorter], 0, 0, sign > 0 ? 0 : 180));
      const band = first + src.areaIndex;
      place(b, 0, band, from, arm ? arm.pick : m.lon + f.off / metre(from));
      place(b, 1, band, to, m.lon + f.off / metre(to));
      b.parameters = { length: cells };
      Object.assign(b, { inputObjIdx: src.index, inputFromSlot: f.fromSlot, inputToSlot: 1, outputObjIdx: list[f.to].index, outputToSlot: f.slot, outputFromSlot: 0 });
    }
  }
  for (const n of L.power?.nodes ?? []) put(L.power.id, L.power.model, n.row, n.lon);

  // ---------- 区：最北几条带没用上就不写 ----------
  const used = Math.max(...B.map((b) => b.areaIndex)) + 1, bands = o.bands.slice(0, used);
  const areas = bands.map((band, i) => ({
    index: i, parentIndex: i - 1, tropicAnchor: 0, areaSegments: BANDS[band].cells / 5,
    anchorLocalOffset: { x: 0, y: i ? rowsIn(bands[i - 1]) : 0 }, size: { x: BANDS[band].cells / o.k, y: rowsIn(band) },
  }));
  const width = areas[0].size.x, height = areas.reduce((v, a) => v + a.size.y, 0);
  const count = L.power?.nodes.length ?? 0;
  const mw = G ? units * unit.mw : 0, feedPerMin = units * o.per, proPerMin = o.spray ? feedPerMin / SPRAYS[o.spray] : 0;
  const name = (G ?? T).name, what = G ? FUELS[o.fuel].name : T.what;
  const bp = {
    header: {
      layout: 10,
      icons: [id, item, 0, 0, 0],
      time: new Date(),
      gameVersion: GAME_VERSION,
      shortDesc: opts.title ?? `${name}阵列 ${G ? `${Math.round(mw)} MW` : `${units} 台`}`,
      desc: `${name} ${units} 台，${what}${o.spray ? `喷${s.name}` : '不喷'}，每分钟 ${+feedPerMin.toFixed(2)} 个。跨 ${bands.length} 条纬度带，一圈贴 ${o.k} 张。dspbp.com 生成`,
    },
    version: 2,
    cursorOffset: { x: Math.floor(width / 2), y: Math.floor(areas[0].size.y / 2) },
    cursorTargetArea: 0,
    dragBoxSize: { x: width, y: height },
    primaryAreaIdx: 0,
    areas,
    buildings: B,
  };
  const deg = (row) => Math.abs(row * 0.36).toFixed(1);
  const from = bands[0] ? BANDS[bands[0]].lo - 1 : 0, to = BANDS[bands.at(-1)].hi;
  const notes = [
    bands[0] ? `贴在 ${deg(from)}°~${deg(to)}°，绕着纬线一圈圈排，南边吸在 ${deg(from)}° 线上。` : `贴在南北纬 ${deg(to)}° 以内。`,
    o.k > 1 ? `一圈贴 ${o.k} 张。` : '',
    o.station ? `${o.station === 'pls' ? '行星内物流站' : '星际物流站'}需求${what}${o.spray ? `和${s.name}` : ''}，每分钟 ${+feedPerMin.toFixed(2)} 个${o.spray ? `，增产剂 ${+proPerMin.toFixed(2)} 个` : ''}。` : '按图标接传送带。',
    G ? `${name}自己就是电线杆，彼此连成一张网。` : o.power ? `${o.power === 'substation' ? '卫星配电站' : '电力感应塔'}只管分电，要接到你的电网上。` : '没放供电设施，要自己接电。',
  ].filter(Boolean);
  const legend = `图中 A 是${name}，一条${what}带从${o.station ? '物流站' : '带头'}出来一圈圈走完，每台${len1(L) ? '一' : '两'}个分拣器取料。`;
  return {
    str: toStr(bp), bp, width, height, copies: 1, need: units, notes, legend, spray: o.spray, power: o.power, station: o.station, sorter: o.sorter, cap: L.cap * L.kind.up.members.length,
    subs: o.power === 'substation' ? count : 0, towers: o.power === 'tesla' ? count : 0, proPerMin, narrow: 0.78, rows: L.plan.rings.length, ring: { bands, k: o.k, rings: L.plan.rings, zone: { name: ringName(bands[0]), from: +deg(from), to: bands.at(-1) === BANDS.length - 1 ? 90 : +deg(to) } },
    ...(G ? { units, gen: id, fuel: o.fuel, per: unit.mw, mw, sprayMode: FUELS[o.fuel].productive ? 'extra' : 'speed', feedId: o.fuel, feedPerMin, fuelPerUnit: unit.fuelPerMin, sorters: B.filter((b) => SORTER_MODEL[b.itemId]).length }
      : { [id === 2312 ? 'silos' : 'ejectors']: units, per: T.each * s.speed, ...(id === 2311 ? { orbit: o.orbit } : {}), workMW: units * T.mw * s.power }),
  };
}
/**
 * 页面的示意图（ejectorModel、fuelModel）认的是一张平面图：各区接着往上摞，东西照经度摊开成最南那个区的格子；
 * 增产剂那条带认 8 号口（那两个函数的规矩），换过去
 */
export function ringFlat(r) {
  const A = r.bp.areas, up = A.reduce((v, a) => [...v, v.at(-1) + a.size.y], [0]);
  const st = r.bp.buildings.find((b) => b.itemId === 2103 || b.itemId === 2104);
  const buildings = r.bp.buildings.map((b) => {
    const k = A[0].size.x / A[b.areaIndex].size.x;
    const pro = st && b.inputObjIdx === st.index && PRO.includes(st.parameters.storage[(st.parameters.slots[b.inputFromSlot]?.storageIdx ?? 0) - 1]?.itemId);
    return { ...b, ...(pro ? { inputFromSlot: 8 } : {}), localOffset: b.localOffset.map((q) => ({ ...q, x: q.x * k, y: q.y + up[b.areaIndex] })) };
  });
  return { ...r, bp: { ...r.bp, buildings } };
}
const ringName = (band) => (band === 0 ? '赤道' : band < 4 ? '高纬' : '极地');
const rowsIn = (band) => BANDS[band].hi - BANDS[band].lo + 1;
const len1 = (L) => L.kind.up.feeds.filter((f) => f.to === 0).length === 1;
