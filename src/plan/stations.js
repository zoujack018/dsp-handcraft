// 物流站接入层：在生产区边缘的空位放站，不为所有生产行预留一整条站列。
// 四面各三个口；接线只使用地面、水平高架和逐层原地升降。
import { chainTiles } from '../model/layout.js';
import { translateLayout } from './coordinates.js';
import { sprayGuards } from './layout/elevation.js';
import { STATION_CLEAR, STATION_EW, STATION_GAP, STATION_GAP_PLS, STATION_HALF, powerCells, diskReach, stationSpan, realItem, stationEwX, stationEwRatio, GAME_BOXES, latZone, narrowestEW } from '../gamedata.js';
import { solidOf, solidsMeet } from '../emit/latitude.js';
import { WARPER, STATION_SLOTS, gapEnd, keepFreeSlot, stationItemCap, zoneEw } from './layout/shared.js';
import { STATION_PORTS, GUESSED_PORTS } from '../rules/station.js';
import { inDiskBand } from '../rules/power.js';
import { WORK } from './work.js';
import { avoidClash } from './avoid.js';

export const stationSlots = (type) => (type === 'pls' ? 4 : STATION_SLOTS);
export const stationGap = (type) => (type === 'pls' ? STATION_GAP_PLS : STATION_GAP);

/** 压到要贴的那一片最窄的格时，布局的 x、y 两个方向各是几倍 [ex, ey]（竖排时布局的 y 是东西向）；不按纬度排的是 null */
export function stationSquash(L, opt) {
  const zone = opt?.zone;
  const ew = zone ? latZone(zone).ew : zoneEw(L);
  if (!ew) return null;
  const turned = opt?.ewAxis === 'y';
  const k = zone?.free ? Math.max(ew, narrowestEW(turned ? L.width : L.height)) : ew;
  return turned ? [1, k] : [k, 1];
}
/** 接好站以后放塔、集装机：和 latitudeClashes 一样，只补东西向压窄后才撞站的格 */
export function stationClash(L, opt) {
  const squash = L.stations?.length ? stationSquash(L, opt) : null;
  if (!squash) return null;
  const station = solidOf({ itemId: L.stationType === 'pls' ? 2103 : 2104, localOffset: [{ z: 0 }] });
  return (box, dx, dy) => solidsMeet(station, box, dx * squash[0], dy * squash[1]) && !solidsMeet(station, box, dx, dy);
}

const key = (x, y) => `${x},${y}`;
const cell = (x, y, z) => `${x},${y},${z}`;

export function obstacles(L) {
  const solid = new Set(); // 工厂/物流站，所有高度都禁止穿越
  const ground = new Set(); // 分拣器只挡地面
  const belts = new Set();
  const projection = new Set();
  for (const p of L.pos.values()) {
    const hw = (p.g.bodyWidth - 1) / 2;
    const cy = L.rowCy[p.row];
    for (const cx of p.centers) for (let x = cx - hw; x <= cx + hw; x++) for (let y = cy - p.g.bodyBelow; y <= cy + p.g.bodyAbove; y++) solid.add(key(x, y));
  }
  for (const ch of L.chains) {
    const t = chainTiles(L, ch);
    for (const [x, y, z] of [...t.main, ...t.extra.flat()]) {
      belts.add(cell(x, y, z));
      projection.add(key(x, y));
    }
  }
  for (const s of L.sorterList) {
    const p = L.pos.get(s.bid);
    const y0 = L.rowCy[p.row] + (s.side === 'top' ? p.g.edgeAbove : -p.g.edgeBelow);
    const y1 = L.segments[s.segId].y;
    for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) ground.add(key(s.col, y));
  }
  // 喷涂机空当的保护区（喷增产剂时才有）：候选格头顶两层、取料格邻格第 1 层不许别的带子经过，
  // 接站的线都绕开（addAddons 自己会把这些格再放开，增产剂带就是要横穿这里；real 是放开前真有带子的格）
  const real = new Set(belts);
  const g = sprayGuards(L.segments, L.legs);
  for (const [x, y] of g.guard2) for (const z of [1, 2]) belts.add(cell(x, y, z));
  for (const [x, y] of g.guard1) belts.add(cell(x, y, 1));
  for (const [x, y, z] of g.guardZ) belts.add(cell(x, y, z)); // 高架上的喷涂窗口：头顶两层、取料格两侧一层
  // 物流站也别贴着喷涂机的空当（站身 ±3 格内不放喷涂机、增产剂带也进不去）
  const gapNear = new Set([...g.guard2, ...g.guard1, ...g.guardZ].map(([x, y]) => key(x, y)));
  // 替增产剂带留的站口（attachStations 记的 station.proSlot）：口外三格地面别的带子不走，addAddons 自己放开（proHold 是这样挡上的格）
  const proHold = [];
  for (const st of L.stations || []) if (st.proSlot != null) for (const c of portStub(st, st.proSlot)) {
    if (belts.has(cell(...c))) continue;
    belts.add(cell(...c));
    proHold.push(c);
  }
  return { solid, ground, belts, real, projection, sprayGuard: g, gapNear, proHold };
}

/** 喷涂、集装和供电定好后的障碍。跨线接西边和中间过线、共享翘曲器都要绕开。半层的坡挡上面一整层。 */
export function fixedObstacles(L, top, releaseSpray = false) {
  const O = obstacles(L);
  // 喷涂已定，翘曲器可以用没用上的预留口和空当，下面仍挡住实铺的带和喷涂机。
  if (releaseSpray) O.belts = O.real;
  const solid = (x, y) => O.solid.add(key(x, y));
  for (const st of L.stations || []) for (let dx = -3; dx <= 3; dx++) for (let dy = -3; dy <= 3; dy++) solid(st.x + dx, st.y + dy);
  for (const pl of L.proLines || []) for (const [x, y, z] of pl.cells) O.belts.add(cell(x, y, z));
  for (const c of L.coaters || []) {
    const dx = Math.sign(c.x - c.ix);
    const dy = Math.sign(c.y - c.iy);
    const z0 = c.z ?? 0;
    for (const k of [-1, 0, 1]) for (let z = Math.floor(z0); z <= z0 + 2; z++) O.belts.add(cell(c.x + k * dx, c.y + k * dy, z));
  }
  for (const q of L.pilers || []) for (const k of [-1, 0, 1]) solid(q.x + k * q.dx, q.y + k * q.dy);
  if (L.power?.nodes?.length) {
    const id = L.power.itemId;
    const r = diskReach(zoneEw(L) ?? 1);
    for (const n of L.power.nodes) {
      for (const [x, y] of powerCells(id, n.x, n.y)) solid(x, y);
      if (id === 2212) for (let z = 1; z <= top; z++) if (inDiskBand(z)) for (let dx = -r.x; dx <= r.x; dx++) for (let dy = -r.y; dy <= r.y; dy++) O.belts.add(cell(n.x + dx, n.y + dy, z));
    }
  }
  for (const k of [...O.belts]) {
    const [x, y, z] = k.split(',').map(Number);
    if (!Number.isInteger(z)) O.belts.add(cell(x, y, Math.ceil(z)));
  }
  return O;
}

// 在有界网格上找一条接线：地面优先，升降昂贵，每拐一次弯多付 TURN 格的代价（走线成直路，不在空地里蛇行）。水平走一步高度不变，
// 升降都是原地竖直的一节，只在直行的格子里做：竖直走过之后，下一步水平方向必须和进这一格时相同（endDir 是终点之后链继续走的方向），
// 不一边转弯一边升降，也不在升降的那一格掉头（会拧成麻花，game-rules 第 11 条）。
const TURN = 2;
export const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
export const dirIndex = (dx, dy) => DIRS.findIndex(([a, b]) => a === dx && b === dy);

// 寻路的工作区：到各状态的代价和前驱按状态编号挨着存在一个定长数组里（DP[2i]、DP[2i + 1]），没到过的代价是 +∞；
// 每次寻路把到过的状态记下来（touch），下次寻路前只把这些放回 +∞，不用整块清空。堆是三列并行数组（hi 存编号，hfg 存 f、g）。
let cap = 0;
let dpA = new Float64Array(0);
let touchA = new Int32Array(1024);
let nTouch = 0;
let hi = new Int32Array(1024);
let hfg = new Float64Array(2 * 1024); // 第 k 项的 f、g 挨着放：hfg[2k] = f，hfg[2k + 1] = g
function ensure(n) {
  if (n <= cap) return;
  cap = Math.max(n, cap * 2);
  dpA = new Float64Array(2 * cap).fill(Infinity);
  nTouch = 0;
}

/**
 * 预判（不出路）：A* 会不会把步数预算 B 耗完、或者找到的路代价不小于 cut。返回 1：A* 一定返回 null；2：找到的路代价都不小于 cut（当 CUT）；
 * 0：说不准，照常跑 A*。代价是 A* 的 25 倍、全是整数，启发值一致，按 f 一层层出（桶队列）：出到第 F 层时 F 以下已经出过（不算终点那格的）
 * B 个以上状态（A* 出终点之前都要出一遍）或者队列空了，返回 1；F 对应的代价（减去终点高度 × 4）已经不小于 cut + 1e-6，返回 2；
 * 先出到合法的终点返回 0。走法、挡不挡路、终点的规矩都和 A* 一样。
 */
const RING = 512; // 一步 f 最多涨 200（往上一层），环形桶数要比它大
let pD = new Int32Array(0);
let pT = new Int32Array(1024);
let qS = new Int32Array(4096);
let qG = new Int32Array(4096);
let qN = new Int32Array(4096);
const qHead = new Int32Array(RING);
const PINF = 0x7fffffff;
function probe(start, startDir, ec, ex, ey, ez, lastDir, W, H, maxLevel, G, ig, av, blockedAt, cut, B) {
  if (pD.length < cap) pD = new Int32Array(cap).fill(PINF);
  const D = pD;
  const plane = W * H;
  const solid = G ? G.solid : null;
  const ground = G ? G.ground : null;
  const belts = G ? G.belts : null;
  let T = pT;
  let nt = 0;
  let S = qS;
  let QG = qG;
  let QN = qN;
  qHead.fill(-1);
  const from = ((start[2] * plane + start[1] * W + start[0]) * 5 + startDir) * 2;
  let F = 25 * (Math.abs(start[0] - ex) + Math.abs(start[1] - ey)) + 100 * start[2];
  D[from] = 0;
  T[nt++] = from;
  S[0] = from;
  QG[0] = 0;
  QN[0] = -1;
  qHead[F % RING] = 0;
  let ne = 1;
  let live = 1;
  let below = 0; // f 比当前层小的、出过的状态
  let at = 0; // 当前层出过的状态
  let verdict = 1; // 队列空了：走不到
  const cutF = cut === Infinity ? Infinity : 25 * (cut + 1e-6) + 100 * ez; // f 到这层，代价就不小于 cut + 1e-6
  if (F >= cutF) verdict = 2;
  else
    while (live) {
      const e = qHead[F % RING];
      if (e < 0) {
        F++;
        below += at;
        at = 0;
        if (below >= B) {
          verdict = 1;
          stepsOut = true;
          break;
        }
        if (F >= cutF) {
          verdict = 2;
          break;
        }
        continue;
      }
      qHead[F % RING] = QN[e];
      live--;
      const qi = S[e];
      const g = QG[e];
      if (g !== D[qi]) continue;
      const lifted = qi & 1;
      const jj = qi >> 1;
      const d = jj % 5;
      const c = (jj - d) / 5;
      if (c === ec) {
        if (lifted && d < 4 && lastDir >= 0 && d !== lastDir) continue;
        verdict = 0;
        break;
      }
      at++;
      const z = Math.floor(c / plane);
      const c2 = c - z * plane;
      const y = Math.floor(c2 / W);
      const x = c2 - y * W;
      const step = 25 + 3 * z;
      for (let m = 0; m < 6; m++) {
        let nx = x;
        let ny = y;
        let nz = z;
        let nd = d;
        let nl = 0;
        let nc2 = c2;
        let cost;
        if (m < 4) {
          if (d < 4 && (m ^ 1) === d) continue;
          if (lifted && d < 4 && m !== d) continue;
          if (m === 0) {
            if (++nx >= W) continue;
            nc2++;
          } else if (m === 1) {
            if (--nx < 0) continue;
            nc2--;
          } else if (m === 2) {
            if (++ny >= H) continue;
            nc2 += W;
          } else {
            if (--ny < 0) continue;
            nc2 -= W;
          }
          nd = m;
          cost = d < 4 && d !== m ? step + 50 : step;
        } else {
          if (m === 4) {
            if (++nz > maxLevel) continue;
          } else if (--nz < 0) continue;
          nl = 1;
          cost = 100;
        }
        const nc = nz * plane + nc2;
        if (nc !== ec) {
          if (G !== null) {
            if (solid[nc2] || (belts[nc] && !(ig !== null && ig.has(nc))) || (!nz && ground[nc2]) || (av !== null && av.has(nc))) continue;
          } else if (blockedAt(nx, ny, nz)) continue;
        }
        const i = (nc * 5 + nd) * 2 + nl;
        const ng = g + cost;
        const old = D[i];
        if (ng >= old) continue;
        if (old === PINF) {
          if (nt === T.length) {
            const b2 = new Int32Array(T.length * 2);
            b2.set(T);
            pT = T = b2;
          }
          T[nt++] = i;
        }
        D[i] = ng;
        if (ne === S.length) {
          const grow = (a) => {
            const b2 = new Int32Array(a.length * 2);
            b2.set(a);
            return b2;
          };
          qS = S = grow(S);
          qG = QG = grow(QG);
          qN = QN = grow(QN);
        }
        const b = (ng + 25 * (Math.abs(nx - ex) + Math.abs(ny - ey)) + 100 * nz) % RING;
        S[ne] = i;
        QG[ne] = ng;
        QN[ne] = qHead[b];
        qHead[b] = ne;
        ne++;
        live++;
      }
    }
  for (let k = 0; k < nt; k++) D[T[k]] = PINF;
  WORK.probe++;
  WORK.probePushes += ne;
  return verdict;
}

/**
 * 中间过线同一对出口要试许多列。由出口 e 一次估到一排目标（y=row），只算价，不出路。
 * 与 probe 同样用 25 倍整数。目标的 other 是另一侧的代价下界。只保证两侧合计不超过
 * limit 的走法都算在内，超过的不必求准。D 是调用方复用的工作区，状态编号同 pathfind0。
 * along 是从块内向线外走的方向。往外送时顺着走，往里收时从终点倒着走。
 */
export function midCosts(G, e, row, along, forward, targets, limit, D) {
  const { W, H, maxLevel, solid, ground, belts } = G;
  const plane = W * H;
  const size = W * (maxLevel + 1);
  // h(x,y,z) = 25 |y-row| + min(25 |x-t.x| + 100 |z-t.z| + t.other)。
  // 先在目标行沿 x、z 各来回扫一次。走一步 h 最多变这一步的基本代价。
  const h = new Int32Array(size).fill(limit + 1);
  for (const t of targets) h[t.z * W + t.x] = Math.min(h[t.z * W + t.x], t.other);
  for (let a = 0; a < size; a += W) {
    for (let i = a + 1; i < a + W; i++) h[i] = Math.min(h[i], h[i - 1] + 25);
    for (let i = a + W - 2; i >= a; i--) h[i] = Math.min(h[i], h[i + 1] + 25);
  }
  for (let i = W; i < size; i++) h[i] = Math.min(h[i], h[i - W] + 100);
  for (let i = size - W - 1; i >= 0; i--) h[i] = Math.min(h[i], h[i + W] + 100);

  const prices = new Int32Array(size).fill(limit + 1);
  D.fill(limit + 1, 0, 10 * H * size);
  // 0..6 层时 f = g + h 一步涨 0..200。只在估价里用桶，不改变出路的堆和出堆预算。
  const buckets = Array.from({ length: 256 }, () => []);
  const start = ((e.z * plane + e.y * W + e.x) * 5 + (forward ? e.dir : 4)) * 2;
  let f = h[e.z * W + e.x] + 25 * Math.abs(e.y - row);
  D[start] = 0;
  buckets[f & 255].push(start);
  let live = 1;
  for (; live && f <= limit; f++) {
    const q = buckets[f & 255];
    while (q.length) {
      const state = q.pop();
      live--;
      const g = D[state];
      const lifted = state & 1;
      const d = (state >> 1) % 5;
      const c = ((state >> 1) - d) / 5;
      const z = Math.floor(c / plane);
      const xy = c - z * plane;
      const y = Math.floor(xy / W);
      const x = xy - y * W;
      if (g + h[z * W + x] + 25 * Math.abs(y - row) !== f) continue;
      if (y === row) {
        // 正走最后升降必须顺着 along 出去。倒走回到原起点，接上原 startDir
        // 的反方向 along，不能掉头，刚升降过不能转弯，别的转弯补上起点转弯费。
        if (d === 4 || (lifted ? d === along : forward || d !== (along ^ 1))) {
          const price = g + (!forward && d < 4 && d !== along ? 25 * TURN : 0);
          const i = z * W + x;
          if (price < prices[i]) prices[i] = price;
        }
      }
      for (let m = 0; m < 6; m++) {
        let nx = x, ny = y, nz = z;
        let ng = g + 100;
        if (m < 4) {
          if (d < 4 && (m === (d ^ 1) || (lifted && d !== m))) continue;
          // 倒走的第一段水平路没有终点转弯费。若先升降过，则原 endDir 限制它的方向。
          if (!forward && d === 4 && lifted && e.dir < 4 && m !== (e.dir ^ 1)) continue;
          nx += DIRS[m][0];
          ny += DIRS[m][1];
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          ng = g + 25 + 3 * z + (d < 4 && d !== m ? 25 * TURN : 0);
        } else {
          nz += m === 4 ? 1 : -1;
          if (nz < 0 || nz > maxLevel) continue;
        }
        const nxy = ny * W + nx;
        const nc = nz * plane + nxy;
        if (solid[nxy] || belts[nc] || (!nz && ground[nxy])) continue;
        const ns = nc * 10 + (m < 4 ? 2 * m : 2 * d + 1);
        if (ng >= D[ns]) continue;
        const nf = ng + h[nz * W + nx] + 25 * Math.abs(ny - row);
        if (nf > limit) continue;
        D[ns] = ng;
        buckets[nf & 255].push(ns);
        live++;
      }
    }
  }
  return targets.map((t) => prices[t.z * W + t.x]);
}

/** 哪些终点（连同走进去的方向、网格大小）A* 已经耗完过预算：再找它们时先预判（只影响速度） */
const spent = new Set();
/** 上一次 pathfind 没找到，是搜到步数上限停的、或者找到的路压到自己（也许有路），不是搜遍了真的没有 */
let stepsOut = false;
export const ranOutOfSteps = () => stepsOut;
const spentKey = (end, endDir, W, H, maxLevel) => `${end[0]},${end[1]},${end[2]},${endDir},${W},${H},${maxLevel}`;

const POCKET = 64;

/**
 * 障碍集合（obstacles）的格子版：寻路判格子时直接查数组，不每格拼字符串查集合；调用方增删集合时要同步改它。
 * 集合里不在网格内或不是整数的坐标寻路本来就问不到，不进数组。
 */
export function obstacleGrid(O, W, H, maxLevel) {
  const plane = W * H;
  const G = { W, H, maxLevel, solid: new Uint8Array(plane), ground: new Uint8Array(plane), belts: new Uint8Array(plane * (maxLevel + 1)) };
  for (const k of O.solid) gridSet(G, G.solid, k, 1);
  for (const k of O.ground) gridSet(G, G.ground, k, 1);
  for (const k of O.belts) gridSet(G, G.belts, k, 1);
  return G;
}
/** 坐标字符串（"x,y" 或 "x,y,z"）在网格里的下标，不在网格内返回 −1 */
function gridIndex(G, k) {
  // 常见的 "x,y" / "x,y,z"：按逗号切开直接转数（和下面的通用写法结果一样）
  const a = k.indexOf(',');
  const b = a < 0 ? -1 : k.indexOf(',', a + 1);
  if (a >= 0 && (b < 0 || k.indexOf(',', b + 1) < 0)) {
    const x = Number(k.slice(0, a));
    const y = Number(b < 0 ? k.slice(a + 1) : k.slice(a + 1, b));
    const z = b < 0 ? 0 : Number(k.slice(b + 1));
    if (!Number.isInteger(x) || !Number.isInteger(y) || !Number.isInteger(z) || x < 0 || y < 0 || z < 0 || x >= G.W || y >= G.H || z > G.maxLevel) return -1;
    return (z * G.H + y) * G.W + x;
  }
  const v = k.split(',').map(Number);
  const [x, y, z = 0] = v;
  if (!v.every(Number.isInteger) || x < 0 || y < 0 || z < 0 || x >= G.W || y >= G.H || z > G.maxLevel) return -1;
  return (z * G.H + y) * G.W + x;
}
function gridSet(G, A, k, b) {
  const i = gridIndex(G, k);
  if (i >= 0) A[i] = b;
}
/** 坐标字符串集合 → 网格下标集合（空的返回 null） */
function gridIndices(G, set) {
  if (!set?.size) return null;
  const out = new Set();
  for (const k of set) {
    const i = gridIndex(G, k);
    if (i >= 0) out.add(i);
  }
  return out;
}

/**
 * 调用方给了 cut（只有代价 < cut 的路才有用）时，堆顶的 f 到了 cut + 终点高度 × 4 + 1e-6 就返回 CUT：启发值一致、出堆的 f 不减，
 * 以后找到的路代价都不小于 cut。所以返回 CUT 时不设 cut 的结果是 null 或一条代价不小于 cut 的路；没返回 CUT 时和不设 cut 一样
 */
export const CUT = Object.freeze({ cut: true });

/**
 * 从某格朝 d 走（4：还没走过）到相对位置 (dx, dy) 至少要拐几次弯：正前方 0 次，前方或两侧 1 次，身后 2 次，正后方 3 次
 * （不许原地掉头，竖直升降不改朝向）。每拐一次多付 TURN，所以路的代价不比「曼哈顿距离 + 拐弯次数 × TURN」少
 */
function minTurns(d, dx, dy) {
  if (!dx && !dy) return 0;
  if (d === 4) return dx && dy ? 1 : 0;
  if (!(d >= 0 && d < 4)) return 0;
  const hx = DIRS[d][0];
  const hy = DIRS[d][1];
  const along = dx * hx + dy * hy;
  const side = hx ? dy : dx;
  if (along > 0) return side ? 1 : 0;
  if (along === 0) return 1;
  return side ? 2 : 3;
}

/**
 * A* 每次最多出堆多少次（还受格数 × 层数 × 5 封顶）：接物流站时 24 万（6 万时常把预算耗完、接不上，再加大收益很小），
 * 增产剂带不设上限（plan/addons.js：一张图只有几台喷涂机，6 万时大图上长一点的路找到一半就放弃，接不上的反而反复白找），
 * 别的（接仓）6 万。attachStations 进出时切换（同步执行，不会串到别的活）
 */
const PATH_BUDGET = 60000;
const ATTACH_BUDGET = 240000;
let budgetCap = PATH_BUDGET;
/** 换一个出堆次数的上限跑 fn，跑完换回来（Infinity：只受格数 × 层数 × 5 封顶，走得到的一定找得到） */
export function withBudget(cap, fn) {
  const old = budgetCap;
  budgetCap = cap;
  try {
    return fn();
  } finally {
    budgetCap = old;
  }
}

function pathfind0(start, end, O, W, H, maxLevel, startDir = 4, ignore = null, endDir = 4, avoid = null, cut = Infinity, pre = false) {
  WORK.astar0++;
  // 代价的下限（水平曼哈顿距离 + 至少要拐的弯 × TURN + 高度差 × 4）已经不小于 cut：找到的路也用不上，直接返回 CUT（见上）
  if (cut !== Infinity) {
    const dx = end[0] - start[0];
    const dy = end[1] - start[1];
    if (Math.abs(dx) + Math.abs(dy) + TURN * minTurns(startDir, dx, dy) + 4 * Math.abs(end[2] - start[2]) >= cut + 1e-6) return CUT;
  }
  const plane = W * H;
  // 状态：格子 × 上一步水平方向（4 = 还没走过）× 刚竖直走过没有，编号 ((格子 × 5) + 方向) × 2 + 刚升降过
  const encode = (x, y, z, d, lifted = 0) => ((z * plane + y * W + x) * 5 + d) * 2 + lifted;
  ensure(plane * (maxLevel + 1) * 10);
  // 上一次寻路到过的状态，代价放回 +∞
  const DP = dpA;
  {
    const T = touchA;
    for (let k = 0; k < nTouch; k++) DP[2 * T[k]] = Infinity;
    nTouch = 0;
  }
  const G = O.grid && O.grid.W === W && O.grid.H === H && O.grid.maxLevel === maxLevel ? O.grid : null;
  const ig = G ? gridIndices(G, ignore) : null;
  const av = G ? gridIndices(G, avoid) : null;
  let blockedAt;
  if (G) {
    const { solid, ground, belts } = G;
    blockedAt = (x, y, z) => {
      const c2 = y * W + x;
      if (solid[c2]) return true;
      const c = z * plane + c2;
      if (belts[c] && !(ig !== null && ig.has(c))) return true;
      if (!z && ground[c2]) return true;
      return av !== null && av.has(c);
    };
  } else {
    // 格子挡不挡路：第一次问到时才查障碍集合，记下来（0 没查过、1 能走、2 挡住）
    const block = new Uint8Array(plane * (maxLevel + 1));
    blockedAt = (x, y, z) => {
      const c = z * plane + y * W + x;
      let b = block[c];
      if (!b) {
        const k2 = key(x, y);
        const k3 = cell(x, y, z);
        b = O.solid.has(k2) || (O.belts.has(k3) && !ignore?.has(k3)) || (!z && O.ground.has(k2)) || avoid?.has(k3) ? 2 : 1;
        block[c] = b;
      }
      return b === 2;
    };
  }
  const [ex, ey, ez] = end;
  // 起点或终点被围在一小块里：先各做一次最多 POCKET 格的广度搜索，那一小块走完了还没碰到另一头，就一定走不到
  // （A* 的走法只比它更受限），直接返回，不白耗预算
  const enclosed = (sx, sy, sz, tx, ty, tz) => {
    const seen = new Set([sz * plane + sy * W + sx]);
    const st = [sx, sy, sz];
    while (st.length) {
      const cz = st.pop();
      const cy = st.pop();
      const cx = st.pop();
      for (let k = 0; k < 6; k++) {
        const nx = cx + (k === 0 ? 1 : k === 1 ? -1 : 0);
        const ny = cy + (k === 2 ? 1 : k === 3 ? -1 : 0);
        const nz = cz + (k === 4 ? 1 : k === 5 ? -1 : 0);
        if (nx < 0 || ny < 0 || nx >= W || ny >= H || nz < 0 || nz > maxLevel) continue;
        if (nx === tx && ny === ty && nz === tz) return false;
        const c = nz * plane + ny * W + nx;
        if (seen.has(c) || blockedAt(nx, ny, nz)) continue;
        if (seen.size >= POCKET) return false;
        seen.add(c);
        st.push(nx, ny, nz);
      }
    }
    return true;
  };
  if (enclosed(ex, ey, ez, start[0], start[1], start[2]) || enclosed(start[0], start[1], start[2], ex, ey, ez)) return null;
  // 终点的进路：从同一层的相邻格水平走进，或者从这一列竖直落进（endDir 是 0~3 时要先在这一列某一层从 endDir 反方向那一格走进来）。
  // 这些格子全都走不进去时一定到不了，直接返回 null（接站时走不到的多半是这种）。起点不查挡不挡；起点就在这一列上时不判断
  {
    const [sx, sy, sz] = start;
    const open = (x, y, z) => x >= 0 && y >= 0 && x < W && y < H && z >= 0 && z <= maxLevel && ((x === sx && y === sy && z === sz) || !blockedAt(x, y, z));
    let reach = sx === ex && sy === ey;
    for (let m = 0; !reach && m < 4; m++) reach = open(ex - DIRS[m][0], ey - DIRS[m][1], ez);
    const ed = endDir >= 0 && endDir < 4 ? endDir : -1;
    for (const dz of [1, -1]) {
      for (let z = ez + dz; !reach && open(ex, ey, z); z += dz) reach = ed < 0 || open(ex - DIRS[ed][0], ey - DIRS[ed][1], z);
    }
    if (!reach) return null;
  }
  let budget = Math.min(budgetCap, plane * (maxLevel + 1) * 5);
  const budget0 = budget; // 工作量的账：出堆次数 = 预算用掉多少（不在循环里另数）
  // 终点的格子编号；终点不在网格里时永远走不到，记成 −1
  const ec = Number.isInteger(ex) && Number.isInteger(ey) && Number.isInteger(ez) && ex >= 0 && ey >= 0 && ez >= 0 && ex < W && ey < H && ez <= maxLevel ? ez * plane + ey * W + ex : -1;
  const lastDir = endDir >= 0 && endDir < 4 ? endDir : -1; // 竖直落进终点时要求的方向（-1：不要求）
  // 这个终点之前耗完过预算（换个站口、站位再找多半还是找不到），或者调用方估计多半用不上（pre）：先用桶队列预判（只影响速度）。
  // 只在起点、终点都是网格里的整数格时做（桶号按坐标算，不是整数时队列会空转不停）
  const sk = spentKey(end, endDir, W, H, maxLevel);
  const [sx0, sy0, sz0] = start;
  const startIn = Number.isInteger(sx0) && Number.isInteger(sy0) && Number.isInteger(sz0) && sx0 >= 0 && sy0 >= 0 && sz0 >= 0 && sx0 < W && sy0 < H && sz0 <= maxLevel;
  if (ec >= 0 && startIn && startDir >= 0 && startDir <= 4 && ((pre && cut !== Infinity) || spent.has(sk))) {
    if (!(pre && cut !== Infinity)) WORK.probeSpent++;
    const v = probe(start, startDir, ec, ex, ey, ez, lastDir, W, H, maxLevel, G, ig, av, blockedAt, cut, budget);
    if (v === 1) return null;
    if (v === 2) return CUT;
  }
  // 主循环把堆的进出、走一步都写在一个函数里，工作区数组放进局部变量，不经过闭包和模块变量（为了快）；
  // 有障碍网格时，挡不挡路直接查网格（和 blockedAt 一样的判断）
  let T = touchA;
  let nt = 0;
  let HI = hi;
  let FG = hfg;
  let hcap = HI.length;
  let n = 0; // 堆里有几个
  // 堆里和前驱里存的是按位拼的编号：平面格 c2 << (zb + 4) | z << 4 | 方向 << 1 | 刚升降（出堆时移位就拆开，不用除 5、除 plane）；
  // DP 的下标是 ((格子 × 5) + 方向) × 2 + 刚升降。编号是 32 位整数，平面格数 < 2^24 都放得下（DP 早在这之前就放不下了）
  let zb = 0;
  while (1 << zb <= maxLevel) zb++;
  const zs = zb + 4;
  const zm = (1 << zb) - 1;
  const from = encode(start[0], start[1], start[2], startDir);
  const fromH = (((start[1] * W + start[0]) << zb) | start[2]) << 4 | (startDir << 1);
  DP[2 * from] = 0;
  DP[2 * from + 1] = -1;
  T[nt++] = from;
  HI[0] = fromH;
  FG[0] = Math.abs(start[0] - ex) + Math.abs(start[1] - ey) + start[2] * 4;
  FG[1] = 0;
  n = 1;
  FG[2] = Infinity; // 哨兵：堆尾后面那一格的 f 总是 +∞，下沉时不用再判断右孩子出没出界
  const stop = cut + ez * 4 + 1e-6; // 堆顶的 f 到这里就停（见 CUT）；cut 是 +∞ 时永远不停
  const solid = G ? G.solid : null;
  const ground = G ? G.ground : null;
  const belts = G ? G.belts : null;
  let result = null;
  while (n && budget-- > 0) {
    if (FG[0] >= stop) {
      result = CUT;
      break;
    }
    // 出堆：取堆顶，最后一个往下沉
    const qh = HI[0];
    const qg = FG[1];
    n--;
    if (n) {
      const li = HI[n];
      const lf = FG[2 * n];
      const lg = FG[2 * n + 1];
      FG[2 * n] = Infinity; // 哨兵：堆尾后面那一格的 f 是 +∞
      let k = 0;
      while (k * 2 + 1 < n) {
        let j = k * 2 + 1;
        j += (FG[2 * j + 2] < FG[2 * j]) | 0; // 右孩子严格更小才挑右边；右孩子出界时那一格是哨兵 +∞，挑不上
        const fj = FG[2 * j];
        if (fj >= lf) break;
        HI[k] = HI[j];
        FG[2 * k] = fj;
        FG[2 * k + 1] = FG[2 * j + 1];
        k = j;
      }
      HI[k] = li;
      FG[2 * k] = lf;
      FG[2 * k + 1] = lg;
    }
    const lifted = qh & 1;
    const d = (qh >> 1) & 7;
    const z = (qh >> 4) & zm;
    const c2 = qh >> zs; // 这一格在平面上的编号
    const c = z * plane + c2;
    const qi = (c * 5 + d) * 2 + lifted;
    if (qg !== DP[2 * qi]) continue; // 过期的（之后又找到了更近的走法）
    const y = Math.floor(c2 / W);
    const x = c2 - y * W;
    if (c === ec) {
      // 竖直落进终点、但落下的方向和链接下去的方向不同（会在终点那一格拧着掉头）：这条路不算，也不从终点再往外走
      if (lifted && d < 4 && lastDir >= 0 && d !== lastDir) continue;
      const path = [];
      for (let h = qh; h !== -1; ) {
        const pz = (h >> 4) & zm;
        const pc2 = h >> zs;
        const py = Math.floor(pc2 / W);
        path.push([pc2 - py * W, py, pz]);
        h = DP[2 * ((((pz * plane + pc2) * 5 + ((h >> 1) & 7)) * 2) + (h & 1)) + 1];
      }
      result = { cells: path.reverse(), cost: qg };
      break;
    }
    // 走一步：先四个水平方向（0~3：+x、−x、+y、−y），再往上、往下（4、5）
    const step = 1 + z * 0.12; // 水平走一步的代价（拐弯再加 TURN）；先算这一项，浮点运算次序改了结果可能变
    for (let m = 0; m < 6; m++) {
      let nx = x;
      let ny = y;
      let nz = z;
      let nd = d;
      let nl = 0;
      let nc2 = c2;
      let cost;
      if (m < 4) {
        if (d < 4 && (m ^ 1) === d) continue; // 不掉头（DIRS 里 0、1 和 2、3 两两相反）
        if (lifted && d < 4 && m !== d) continue; // 升降的那一格不拐弯
        if (m === 0) {
          if (++nx >= W) continue;
          nc2++;
        } else if (m === 1) {
          if (--nx < 0) continue;
          nc2--;
        } else if (m === 2) {
          if (++ny >= H) continue;
          nc2 += W;
        } else {
          if (--ny < 0) continue;
          nc2 -= W;
        }
        nd = m;
        cost = d < 4 && d !== m ? step + TURN : step + 0;
      } else {
        if (m === 4) {
          if (++nz > maxLevel) continue;
        } else if (--nz < 0) continue;
        nl = 1;
        cost = 4;
      }
      const nc = nz * plane + nc2;
      if (nc !== ec) {
        if (G !== null) {
          if (solid[nc2] || (belts[nc] && !(ig !== null && ig.has(nc))) || (!nz && ground[nc2]) || (av !== null && av.has(nc))) continue;
        } else if (blockedAt(nx, ny, nz)) continue;
      }
      const i = (nc * 5 + nd) * 2 + nl;
      const g = qg + cost;
      const old = DP[2 * i];
      if (g >= old) continue;
      if (old === Infinity) {
        if (nt === T.length) {
          const b2 = new Int32Array(T.length * 2);
          b2.set(T);
          touchA = T = b2;
        }
        T[nt++] = i;
      }
      DP[2 * i] = g;
      DP[2 * i + 1] = qh;
      const f = g + (Math.abs(nx - ex) + Math.abs(ny - ey) + nz * 4);
      // 进堆：放到末尾往上浮
      if (n + 1 === hcap) {
        const grow = (a, A) => {
          const b2 = new A(a.length * 2);
          b2.set(a);
          return b2;
        };
        hi = HI = grow(HI, Int32Array);
        hfg = FG = grow(FG, Float64Array);
        hcap = HI.length;
      }
      let k = n++;
      while (k) {
        const p = (k - 1) >> 1;
        const fp = FG[2 * p];
        if (fp <= f) break;
        HI[k] = HI[p];
        FG[2 * k] = fp;
        FG[2 * k + 1] = FG[2 * p + 1];
        k = p;
      }
      HI[k] = ((nc2 << zb) | nz) << 4 | (nd << 1) | nl;
      FG[2 * k] = f;
      FG[2 * k + 1] = g;
      FG[2 * n] = Infinity; // 哨兵
    }
  }
  nTouch = nt;
  WORK.astar0Pops += budget0 - budget - (budget < 0 ? 1 : 0);
  if (result === null && n) {
    // 预算耗完了：记下这个终点
    if (spent.size >= 4096) spent.clear();
    spent.add(sk);
    stepsOut = true;
  }
  return result;
}

/**
 * 接站寻路的另一种启发值（attachStations 的 heur，默认关）。pathfind0 的启发值是曼哈顿距离 + 4 × 层，看不见障碍，
 * 站线要绕开工厂时 A* 会把整片空地翻一遍。这里每一组（一座站）开始接线前拿这一组的网格 base 做一张放宽的网格：
 * 这一组各口自己能走的格子（own）当空的，别的照 base。对每个终点在放宽网格上反向做一次最短路（格子 × 层，不看朝向和拐弯），
 * 得到每格到终点的代价下限当启发值。
 * 为什么仍是一致的下界：这一组接线时网格只会多挡（站身、已接的线、avoid），让出来的只有 own，所以真实能走的格子
 * 都在放宽网格里；真实每一步的代价不小于放宽的那一步（拐弯另加 TURN）。所以 h 一致、出堆的 f 不减，cut 的停法照旧成立。
 * 表按终点格存在这一组里，各站位、各站口共用，换一组重做。
 */
let heurCtx = null; // { grid（这一组的 base）, W, H, maxLevel, plane, free（放宽后能走的格）, tables（终点格 → 代价下限 × 25） }
function heurContext(G, own) {
  const { W, H, maxLevel, solid, ground, belts } = G;
  const plane = W * H;
  const free = new Uint8Array(plane * (maxLevel + 1));
  for (let z = 0; z <= maxLevel; z++)
    for (let c2 = 0; c2 < plane; c2++) {
      const c = z * plane + c2;
      free[c] = solid[c2] || belts[c] || (!z && ground[c2]) ? 0 : 1;
    }
  for (const k of own) {
    const i = gridIndex(G, k);
    if (i < 0) continue;
    const c2 = i % plane;
    if (!solid[c2] && !(i < plane && ground[c2])) free[i] = 1;
  }
  return { grid: G, W, H, maxLevel, plane, free, tables: new Map() };
}

// 反向最短路：代价按 25 倍取整数（水平一步 25 + 3 × 层，升降一层 100），桶队列。挡住的格子只记代价、不从它往外走（只可能是起点）
const HRING = 128; // 一步最多 100，环形桶数要比它大
const HINF = 0x7fffffff;
const HK = (1 - 1e-9) / 25; // 换回寻路的代价，乘 (1 − 1e-9) 盖住浮点舍入
// 每个终点留一份反向搜索的进度。只求到 A* 刚问的格，不把整张网格都算完。
// 桶内是单链表，出队的槽立即回收，内存随队列峰值增长。
function heurTable(ec) {
  const got = heurCtx.tables.get(ec);
  if (got) return got;
  const { free } = heurCtx;
  const D = new Int32Array(free.length).fill(HINF);
  D[ec] = 0;
  const head = new Int32Array(HRING);
  head[0] = 1;
  const q = new Int32Array(3 * 512); // 每槽：格、距离、下一槽。0 号槽表示空
  q[3] = ec;
  const t = { D, head, q, cur: 0, live: 1, spare: 0, size: 2 };
  heurCtx.tables.set(ec, t);
  WORK.heurTable++;
  return t;
}

// 停在 cur 桶时，距离更小的格已全部展开，边权严格为正，所以 D <= cur 的值已是
// 完整反向最短路的最终值（包括只记距离、不入队的被挡格）。没到的格接着算。
function extendHeur(t, want) {
  const { W, H, maxLevel, plane, free } = heurCtx;
  const { D, head } = t;
  let { q, cur, live, spare, size } = t;
  let pops = 0;
  // 一步代价必须小于环长，才可用 cur 判定。超出时按原法跑完整张。
  const partial = 25 + 3 * maxLevel < HRING;
  while (live && (!partial || D[want] > cur)) {
    const b = cur & (HRING - 1);
    const e = head[b];
    if (!e) {
      cur++;
      continue;
    }
    head[b] = q[3 * e + 2];
    q[3 * e + 2] = spare;
    spare = e;
    live--;
    pops++;
    const c = q[3 * e];
    const d = q[3 * e + 1];
    if (d !== D[c]) continue;
    const z = (c / plane) | 0;
    const c2 = c - z * plane;
    const y = (c2 / W) | 0;
    const x = c2 - y * W;
    const sh = 25 + 3 * z;
    for (let m = 0; m < 6; m++) {
      let u;
      let nd;
      if (m === 0) {
        if (x + 1 >= W) continue;
        u = c + 1;
        nd = d + sh;
      } else if (m === 1) {
        if (x === 0) continue;
        u = c - 1;
        nd = d + sh;
      } else if (m === 2) {
        if (y + 1 >= H) continue;
        u = c + W;
        nd = d + sh;
      } else if (m === 3) {
        if (y === 0) continue;
        u = c - W;
        nd = d + sh;
      } else if (m === 4) {
        if (z + 1 > maxLevel) continue;
        u = c + plane;
        nd = d + 100;
      } else {
        if (z === 0) continue;
        u = c - plane;
        nd = d + 100;
      }
      if (nd >= D[u]) continue;
      D[u] = nd;
      if (!free[u]) continue;
      let i = spare;
      if (i) spare = q[3 * i + 2];
      else {
        i = size++;
        if (3 * i === q.length) {
          const big = new Int32Array(q.length * 2);
          big.set(q);
          q = big;
        }
      }
      const bb = nd & (HRING - 1);
      q[3 * i] = u;
      q[3 * i + 1] = nd;
      q[3 * i + 2] = head[bb];
      head[bb] = i;
      live++;
    }
  }
  WORK.heurPops += pops;
  t.cur = live ? cur : HINF;
  t.live = live;
  t.spare = spare;
  t.size = size;
  t.q = q;
  return D[want];
}

/**
 * pathfind0 换成 heurTable 的启发值：走法、代价、终点的规矩、出堆预算、enclosed 和终点进路的检查都一样，工作区共用。
 * 不做预判（probe：它靠旧启发值的出堆次序）。起点的下限是 +∞（放宽了都走不到）直接返回 null，下限已经不小于 cut + 1e-6 直接返回 CUT。
 * 耗完预算时同样记进 spent（别处的 pathfind0 看）
 */
function pathfindH(start, end, O, W, H, maxLevel, startDir = 4, ignore = null, endDir = 4, avoid = null, cut = Infinity) {
  WORK.astarH++;
  if (cut !== Infinity) {
    const dx = end[0] - start[0];
    const dy = end[1] - start[1];
    if (Math.abs(dx) + Math.abs(dy) + TURN * minTurns(startDir, dx, dy) + 4 * Math.abs(end[2] - start[2]) >= cut + 1e-6) return CUT;
  }
  const plane = W * H;
  const G = O.grid;
  const ig = gridIndices(G, ignore);
  const av = gridIndices(G, avoid);
  const { solid, ground, belts } = G;
  const blockedAt = (x, y, z) => {
    const c2 = y * W + x;
    if (solid[c2]) return true;
    const c = z * plane + c2;
    if (belts[c] && !(ig !== null && ig.has(c))) return true;
    if (!z && ground[c2]) return true;
    return av !== null && av.has(c);
  };
  const [ex, ey, ez] = end;
  const enclosed = (sx, sy, sz, tx, ty, tz) => {
    const seen = new Set([sz * plane + sy * W + sx]);
    const st = [sx, sy, sz];
    while (st.length) {
      const cz = st.pop();
      const cy = st.pop();
      const cx = st.pop();
      for (let k = 0; k < 6; k++) {
        const nx = cx + (k === 0 ? 1 : k === 1 ? -1 : 0);
        const ny = cy + (k === 2 ? 1 : k === 3 ? -1 : 0);
        const nz = cz + (k === 4 ? 1 : k === 5 ? -1 : 0);
        if (nx < 0 || ny < 0 || nx >= W || ny >= H || nz < 0 || nz > maxLevel) continue;
        if (nx === tx && ny === ty && nz === tz) return false;
        const c = nz * plane + ny * W + nx;
        if (seen.has(c) || blockedAt(nx, ny, nz)) continue;
        if (seen.size >= POCKET) return false;
        seen.add(c);
        st.push(nx, ny, nz);
      }
    }
    return true;
  };
  if (enclosed(ex, ey, ez, start[0], start[1], start[2]) || enclosed(start[0], start[1], start[2], ex, ey, ez)) return null;
  {
    const [sx, sy, sz] = start;
    const open = (x, y, z) => x >= 0 && y >= 0 && x < W && y < H && z >= 0 && z <= maxLevel && ((x === sx && y === sy && z === sz) || !blockedAt(x, y, z));
    let reach = sx === ex && sy === ey;
    for (let m = 0; !reach && m < 4; m++) reach = open(ex - DIRS[m][0], ey - DIRS[m][1], ez);
    const ed = endDir >= 0 && endDir < 4 ? endDir : -1;
    for (const dz of [1, -1]) {
      for (let z = ez + dz; !reach && open(ex, ey, z); z += dz) reach = ed < 0 || open(ex - DIRS[ed][0], ey - DIRS[ed][1], z);
    }
    if (!reach) return null;
  }
  const ec = Number.isInteger(ex) && Number.isInteger(ey) && Number.isInteger(ez) && ex >= 0 && ey >= 0 && ez >= 0 && ex < W && ey < H && ez <= maxLevel ? ez * plane + ey * W + ex : -1;
  const lastDir = endDir >= 0 && endDir < 4 ? endDir : -1;
  const [sx0, sy0, sz0] = start;
  const startIn = Number.isInteger(sx0) && Number.isInteger(sy0) && Number.isInteger(sz0) && sx0 >= 0 && sy0 >= 0 && sz0 >= 0 && sx0 < W && sy0 < H && sz0 <= maxLevel;
  if (ec < 0 || !startIn || !(startDir >= 0 && startDir <= 4)) return null;
  const table = heurTable(ec);
  const Ht = table.D;
  const hs0 = extendHeur(table, sz0 * plane + sy0 * W + sx0);
  if (hs0 === HINF) return null;
  const f0 = hs0 * HK + TURN * minTurns(startDir, ex - sx0, ey - sy0);
  if (f0 >= cut + 1e-6) return CUT;
  ensure(plane * (maxLevel + 1) * 10);
  const DP = dpA;
  {
    const T = touchA;
    for (let k = 0; k < nTouch; k++) DP[2 * T[k]] = Infinity;
    nTouch = 0;
  }
  let budget = Math.min(budgetCap, plane * (maxLevel + 1) * 5);
  const budget0 = budget;
  let T = touchA;
  let nt = 0;
  let HI = hi;
  let FG = hfg;
  let hcap = HI.length;
  let n = 0;
  let zb = 0;
  while (1 << zb <= maxLevel) zb++;
  const zs = zb + 4;
  const zm = (1 << zb) - 1;
  const from = ((sz0 * plane + sy0 * W + sx0) * 5 + startDir) * 2;
  DP[2 * from] = 0;
  DP[2 * from + 1] = -1;
  T[nt++] = from;
  HI[0] = (((sy0 * W + sx0) << zb) | sz0) << 4 | (startDir << 1);
  FG[0] = f0;
  FG[1] = 0;
  n = 1;
  FG[2] = Infinity;
  const stop = cut + 1e-6; // h(终点) = 0
  let result = null;
  while (n && budget-- > 0) {
    if (FG[0] >= stop) {
      result = CUT;
      break;
    }
    const qh = HI[0];
    const qg = FG[1];
    n--;
    if (n) {
      const li = HI[n];
      const lf = FG[2 * n];
      const lg = FG[2 * n + 1];
      FG[2 * n] = Infinity;
      let k = 0;
      while (k * 2 + 1 < n) {
        let j = k * 2 + 1;
        j += (FG[2 * j + 2] < FG[2 * j]) | 0;
        const fj = FG[2 * j];
        if (fj >= lf) break;
        HI[k] = HI[j];
        FG[2 * k] = fj;
        FG[2 * k + 1] = FG[2 * j + 1];
        k = j;
      }
      HI[k] = li;
      FG[2 * k] = lf;
      FG[2 * k + 1] = lg;
    }
    const lifted = qh & 1;
    const d = (qh >> 1) & 7;
    const z = (qh >> 4) & zm;
    const c2 = qh >> zs;
    const c = z * plane + c2;
    const qi = (c * 5 + d) * 2 + lifted;
    if (qg !== DP[2 * qi]) continue;
    const y = Math.floor(c2 / W);
    const x = c2 - y * W;
    if (c === ec) {
      if (lifted && d < 4 && lastDir >= 0 && d !== lastDir) continue;
      const path = [];
      for (let h = qh; h !== -1; ) {
        const pz = (h >> 4) & zm;
        const pc2 = h >> zs;
        const py = Math.floor(pc2 / W);
        path.push([pc2 - py * W, py, pz]);
        h = DP[2 * ((((pz * plane + pc2) * 5 + ((h >> 1) & 7)) * 2) + (h & 1)) + 1];
      }
      result = { cells: path.reverse(), cost: qg };
      break;
    }
    const step = 1 + z * 0.12;
    for (let m = 0; m < 6; m++) {
      let nz = z;
      let nd = d;
      let nl = 0;
      let nc2 = c2;
      let cost;
      if (m < 4) {
        if (d < 4 && (m ^ 1) === d) continue;
        if (lifted && d < 4 && m !== d) continue;
        if (m === 0) {
          if (x + 1 >= W) continue;
          nc2++;
        } else if (m === 1) {
          if (x === 0) continue;
          nc2--;
        } else if (m === 2) {
          if (y + 1 >= H) continue;
          nc2 += W;
        } else {
          if (y === 0) continue;
          nc2 -= W;
        }
        nd = m;
        cost = d < 4 && d !== m ? step + TURN : step + 0;
      } else {
        if (m === 4) {
          if (++nz > maxLevel) continue;
        } else if (--nz < 0) continue;
        nl = 1;
        cost = 4;
      }
      const nc = nz * plane + nc2;
      if (nc !== ec && (solid[nc2] || (belts[nc] && !(ig !== null && ig.has(nc))) || (!nz && ground[nc2]) || (av !== null && av.has(nc)))) continue;
      const hn = Ht[nc] <= table.cur ? Ht[nc] : extendHeur(table, nc);
      if (hn === HINF) continue;
      const i = (nc * 5 + nd) * 2 + nl;
      const g = qg + cost;
      const old = DP[2 * i];
      if (g >= old) continue;
      if (old === Infinity) {
        if (nt === T.length) {
          const b2 = new Int32Array(T.length * 2);
          b2.set(T);
          touchA = T = b2;
        }
        T[nt++] = i;
      }
      DP[2 * i] = g;
      DP[2 * i + 1] = qh;
      const ny = Math.floor(nc2 / W);
      const f = g + (hn * HK + TURN * minTurns(nd, ex - (nc2 - ny * W), ey - ny));
      if (n + 1 === hcap) {
        const grow = (a, A) => {
          const b2 = new A(a.length * 2);
          b2.set(a);
          return b2;
        };
        hi = HI = grow(HI, Int32Array);
        hfg = FG = grow(FG, Float64Array);
        hcap = HI.length;
      }
      let k = n++;
      while (k) {
        const p = (k - 1) >> 1;
        const fp = FG[2 * p];
        if (fp <= f) break;
        HI[k] = HI[p];
        FG[2 * k] = fp;
        FG[2 * k + 1] = FG[2 * p + 1];
        k = p;
      }
      HI[k] = ((nc2 << zb) | nz) << 4 | (nd << 1) | nl;
      FG[2 * k] = f;
      FG[2 * k + 1] = g;
      FG[2 * n] = Infinity;
    }
  }
  nTouch = nt;
  WORK.astarHPops += budget0 - budget - (budget < 0 ? 1 : 0);
  if (result === null && n) {
    const sk = spentKey(end, endDir, W, H, maxLevel);
    if (spent.size >= 4096) spent.clear();
    spent.add(sk);
    stepsOut = true;
  }
  return result;
}

/** 接到原来的出入口格时，过了这一格链往哪走（按寻路方向）：原料顺着原来那段高架走，成品逆着它走 */
function portDir(p, leg) {
  const cells = p.kind === 'in' ? leg.cells : leg.cells.slice().reverse();
  const next = cells.find(([x, y]) => x !== p.x || y !== p.y);
  return next ? dirIndex(Math.sign(next[0] - p.x), Math.sign(next[1] - p.y)) : 4;
}

/**
 * 状态里带着方向，同一格可能以不同方向走两次（升降后必须直走时，落地的那一格有时会绕一圈再回来）：路径自己压到自己时，
 * 把重复的格子当障碍再找，最多几次。cut：只要代价 < cut 的路（见 CUT；再找时障碍只多不少，哪一次返回 CUT 都一样）。
 * pre：调用方估计多半找不到有用的路，先用桶队列预判（probe），只影响速度
 */
export function pathfind(start, end, O, W, H, maxLevel, startDir = 4, ignore = null, endDir = 4, cut = Infinity, pre = false) {
  WORK.pathfind++;
  stepsOut = false;
  const avoid = new Set();
  // 接站开了 heur（attachStations 的 heur，默认关）、寻路用的正是这一组的网格：换成看得见障碍的启发值（pathfindH）
  const find = heurCtx !== null && O.grid === heurCtx.grid ? pathfindH : pathfind0;
  for (let k = 0; k < 4; k++) {
    const r = find(start, end, O, W, H, maxLevel, startDir, ignore, endDir, avoid, cut, pre);
    if (!r && k) stepsOut = true;
    if (!r || r === CUT) return r;
    const seen = new Set();
    const dup = r.cells.map((c) => cell(...c)).filter((c) => (seen.has(c) ? true : (seen.add(c), false)));
    if (!dup.length) return r;
    for (const c of dup) avoid.add(c);
  }
  stepsOut = true;
  return null;
}

/**
 * 站位 s 上接口 p 的接线得分的下限（不管用哪个站口、找到哪条路）：站口那 2 节 + 从站口外那格到终点的曼哈顿距离
 * + 至少要拐的弯 × TURN（见 minTurns）；退回原来出入口格时再加上让不出来的那段（ownLen）。
 * 和接线时的得分（路的代价 + 2，退回时 + ownLen）一一对应
 */
function routeFloor(s, target, p, ownLen) {
  let lb = Infinity;
  for (const q of STATION_PORTS) {
    const sx = s.x + q.dx + q.nx * 2;
    const sy = s.y + q.dy + q.ny * 2;
    const dir = dirIndex(q.nx, q.ny);
    const tx = target[0] - sx;
    const ty = target[1] - sy;
    let v = Math.abs(tx) + Math.abs(ty) + TURN * minTurns(dir, tx, ty);
    if (target[0] !== p.x || target[1] !== p.y) {
      const fx = p.x - sx;
      const fy = p.y - sy;
      v = Math.min(v, Math.abs(fx) + Math.abs(fy) + TURN * minTurns(dir, fx, fy) + ownLen);
    }
    lb = Math.min(lb, v + 2);
  }
  return lb;
}

/** 坐标字符串集合里的整数格（"x,y"）追加进坐标表 out = [x0, y0, x1, y1, …]；不是整数的格子按整数格查永远查不到，不进表 */
function intCells(set, out) {
  for (const k of set) {
    const v = k.split(',');
    if (v.length !== 2) continue;
    const x = Number(v[0]);
    const y = Number(v[1]);
    if (Number.isInteger(x) && Number.isInteger(y)) out.push(x, y);
  }
  return out;
}

/**
 * 站位 (x, y) 能不能放站（3 ≤ x ≤ W − 4，3 ≤ y ≤ H − 4）：7×7 站身不压 cells（solid、ground、projection、gapNear 里的整数格坐标表，
 * 用二维前缀和数），也不碰工厂的碰撞体（按 colliderShift 偏移后的中心，在每台工厂附近逐格标出站心）。站身按半宽 3.4（STATION_HALF）：
 * 制造台本体紧贴站身（中心隔 5）实测能放（体积测试 D6），按 3.5 + 1.6（制造台碰撞体半宽，C3、C4）> 5 是误报；站身外那 1 格碰撞圈只挡卫星配电站（D4~D10）
 */
/** 物流站的建造盒东西向半宽（格，游戏数据，gamedata.js 的 GAME_BOXES） */
const STATION_BOX_X = Math.max(...GAME_BOXES.get(2104).map((b) => b.x1));
function stationFits(L, cells, W, H) {
  const W1 = W + 1;
  const mark = new Uint8Array(W * H);
  for (let k = 0; k < cells.length; k += 2) {
    const x = cells[k];
    const y = cells[k + 1];
    if (x >= 0 && y >= 0 && x < W && y < H) mark[y * W + x] = 1;
  }
  const S = new Int32Array(W1 * (H + 1)); // S[(y + 1)(W + 1) + x + 1]：[0, x] × [0, y] 里挡住的格数
  for (let y = 0; y < H; y++) {
    let row = 0;
    for (let x = 0; x < W; x++) {
      row += mark[y * W + x];
      S[(y + 1) * W1 + x + 1] = S[y * W1 + x + 1] + row;
    }
  }
  const clash = new Uint8Array(W * H);
  // 按纬度区排时（组带 latL / latR，graph.js）东西向还要按游戏的建造盒在那区最窄的格上不碰：站身东西 3.18 格，工厂往西 / 往东伸 latL / latR 格（都已折算）
  const stEw = STATION_BOX_X / (zoneEw(L) ?? 1);
  for (const p of L.pos.values()) for (const cx of p.centers) {
    const [sx, sy] = p.g.colliderShift ?? [0, 0];
    const ax = STATION_HALF + p.g.collider[0] / 2;
    const ay = STATION_HALF + p.g.collider[1] / 2;
    const fx = cx + sx;
    const fy = L.rowCy[p.row] + sy;
    const zl = p.g.latL != null;
    const aw = zl ? stEw + p.g.latL : 0; // 站在工厂西边时站心离工厂中心至少这么远
    const ae = zl ? stEw + p.g.latR : 0;
    for (let x = Math.max(0, Math.floor(fx - (zl ? Math.max(ax, aw) + 1 : ax))); x <= Math.min(W - 1, Math.ceil(fx + (zl ? Math.max(ax, ae) + 1 : ax))); x++) {
      if (!(Math.abs(cx + sx - x) < ax) && !(zl && (x < cx ? cx - x < aw : x - cx < ae))) continue;
      for (let y = Math.max(0, Math.floor(fy - ay)); y <= Math.min(H - 1, Math.ceil(fy + ay)); y++) if (Math.abs(L.rowCy[p.row] + sy - y) < ay) clash[y * W + x] = 1;
    }
  }
  return (x, y) => {
    const x0 = x - 3;
    const y0 = y - 3;
    const x1 = x + 4;
    const y1 = y + 4;
    return S[y1 * W1 + x1] - S[y0 * W1 + x1] - S[y1 * W1 + x0] + S[y0 * W1 + x0] === 0 && !clash[y * W + x];
  };
}

function stationGroups(L, slots, west, axis) {
  const cap = stationItemCap(slots); // 每座最多 5 种；增产剂、翘曲器的空格整张留够（keepFreeSlot）
  // 按真实物品和进出分：送出去的（成品、副产物）设为供应，产线要用的设为需求。副产物和产线自己要用的同种物品（比如氢）
  // 各占一格、放在两座站（下面装站时同种物品不进同一座，game-rules 第 37 条）
  const byItem = new Map();
  for (const p of L.ports) {
    if (west?.includes(realItem(p.itemId))) continue; // 不接站的物品（routeOptions.westItems）
    const k = `${realItem(p.itemId)}${p.kind === 'in' ? '<' : '>'}`;
    if (!byItem.has(k)) byItem.set(k, { itemId: realItem(p.itemId), ports: [] });
    byItem.get(k).ports.push(p);
  }
  const items = [...byItem.values()].flatMap(({ itemId, ports }) => {
    const role = ports[0].kind === 'in' ? 'demand' : 'supply';
    const out = [];
    for (let i = 0; i < ports.length; i += 12) out.push({ itemId, role, ports: ports.slice(i, i + 12) });
    return out;
  }).sort((a, b) => {
    const mean = (it) => it.ports.reduce((n, p) => n + p[axis], 0) / it.ports.length;
    return mean(a) - mean(b) || b.ports.length - a.ports.length;
  });
  const groups = [];
  for (const it of items) {
    let g = groups.find((g) => g.length < cap && g.reduce((n, q) => n + q.ports.length, 0) + it.ports.length <= 12 && !g.some((q) => q.itemId === it.itemId));
    if (!g) groups.push(g = []);
    g.push(it);
  }
  keepFreeSlot(groups, slots); // 喷增产剂时至少留一个空格给增产剂
  return groups.sort((a, b) => b.reduce((n, q) => n + q.ports.length, 0) - a.reduce((n, q) => n + q.ports.length, 0));
}

/**
 * 一组接不上站时拆成两组、各接一座站（attachStations 的 split）：有几种物品的按物品对半分（组里的物品已按位置排好），
 * 只有一种物品的按口的位置对半分（沿口散得开的那个方向排）。拆不开（一种物品、不到 4 个口）返回 null
 */
function splitGroup(group) {
  if (group.length > 1) {
    const h = Math.ceil(group.length / 2);
    return [group.slice(0, h), group.slice(h)];
  }
  const [it] = group;
  if (it.ports.length < 4) return null;
  const span = (k) => Math.max(...it.ports.map((p) => p[k])) - Math.min(...it.ports.map((p) => p[k]));
  const [a, b] = span('x') >= span('y') ? ['x', 'y'] : ['y', 'x'];
  const ports = it.ports.slice().sort((p, q) => p[a] - q[a] || p[b] - q[b]);
  const h = Math.ceil(ports.length / 2);
  return [[{ ...it, ports: ports.slice(0, h) }], [{ ...it, ports: ports.slice(h) }]];
}

/**
 * 返回新布局，接不上时返回 null；绝不把没有接站的入口当成功。接线的 A* 用接站的预算（ATTACH_BUDGET）。
 * split：哪一组在所有站位都接不上时拆成两组（splitGroup）各接一座站，拆到拆不开为止（不写时那一组接不上就返回 null）
 * keep：先替每个口把段头头顶那一列和进这一列的那一格（第 1 ~ keep 层）留着，别的口的接线不占，接这个口时才放开，
 * 它那一组的站定下来以后放掉。段头在通道中间、四周地面都是别的带子的口只能从正上方落下来（寻路要先从段头上游那格
 * 水平走进这一列再原地落下），先接的站线从这一列穿过去，轮到它就接不上了。不写是不留。
 * fail：给一个对象，接不上（拆不开的那一组所有站位都不行）时往里记 wired——那一组有没有哪个口的头顶
 * （同上那几格，第 1 ~ fail.levels 层）被先接的站线占着。占着的才值得留着头顶再接一次（finishOne）
 * heur：=== true 时接线的 A* 换成看得见障碍的启发值（pathfindH，为了快），默认关。找到的路代价一样，
 * 但代价相等的路可能挑另一条，原来耗完出堆预算没找到的路可能找到，所以结果偶尔和关着不同
 * avoid：块外的物流站（plan/avoid.js，[{ x, y, type }]，source 的坐标），选站位时当成已经放了的站
 * west：不接站的物品（真实编号的数组，routeOptions.westItems：跨线蓝图块间的物品，拼的时候 plan/crossline.js 的 westPorts 接到块的西边），这些口原样留着
 * 布局带着搜索估的站位（holes.sites）时先照它接（est）：接前面的站时替后面的站留着估的那块地方，站线不从那儿穿；估在左边、下边外面的也放得下。
 * 照估的接不上，再不看估的位置接一次（和没有估的站位时一步不差）。要诊断信息时、跨线的块（west 不空）不照估的接
 */
const PRO_OPEN = 200; // 留给增产剂带的站口：从口外走得到这么多格才算走得出去
let proKept = false; // 这一次接站有没有替增产剂带留过口（attachStations 看）
export function attachStations(source, opts = {}) {
  WORK.attach++;
  budgetCap = ATTACH_BUDGET;
  try {
    proKept = false;
    if (source.holes?.sites?.length && !opts.diagnostics && !opts.west?.length) {
      const est = attachStations0(source, { ...opts, est: source.holes.sites, split: false, fail: null });
      if (est) return est;
      proKept = false;
    }
    const got = attachStations0(source, opts);
    // 替增产剂带留了口、后面有一组接不上：不留口从头再接（和没有留口这回事时一步不差）
    return got || !proKept ? got : attachStations0(source, { ...opts, noPro: true });
  } finally {
    budgetCap = PATH_BUDGET;
    heurCtx = null;
  }
}
function attachStations0(source, { type = 'ils', stack = 1, maxWidth = null, maxHeight = null, maxLevel = 6, siteLimit = 10, diagnostics = null, reserve = [], reserveItem = null, slots = null, split = false, keep = 0, fail = null, noPro = false, heur = false, avoid = null, west = null, est = null } = {}) {
  // 要诊断信息时每个站位都接到底（哪个口接不上都记下来）；不要时，注定比已有最好站位贵的站位中途就放弃（见下）
  const prune = !diagnostics;
  const L = structuredClone(source);
  // 四周各留 1 格。喷涂机的直带空当会把原料的段头伸到第 0 列左边好几格（layout/belts.js 的 gIn，搜索的宽度不算这几格）：
  // 照最左的段头往右挪，段头最左落在第 0 列，不然它在寻路的网格外面，哪条站线也接不到
  let shiftX = 1;
  for (const sg of L.segments) shiftX = Math.max(shiftX, -sg.a, -sg.b);
  for (const p of L.ports) shiftX = Math.max(shiftX, -p.x);
  // 估的站位（est）有伸到左边、下边外面的：那边多空出 padX 列、padY 行放得下它。没用上的不算面积，最后裁掉
  let padX = 0;
  let padY = 0;
  for (const q of est ?? []) {
    padX = Math.max(padX, 4 - q.x - shiftX);
    padY = Math.max(padY, 3 - q.y);
  }
  shiftX += padX;
  const shiftY = 1 + padY;
  translateLayout(L, shiftX, shiftY);
  L.width += 1 + shiftX;
  L.height += 1 + shiftY;
  L.area = (L.width - padX) * (L.height - padY);
  const O = obstacles(L);
  // 预留的格子（比如先按紧凑布局选好的电力塔位置）：站和接线都不占
  for (const [x, y] of reserve) O.solid.add(key(x + shiftX, y + shiftY));
  // 块外的站（plan/avoid.js）：跟着平移，选站位时当成已经放了的站
  const outside = avoid?.length ? avoidClash(avoid.map((p) => ({ ...p, x: p.x + shiftX, y: p.y + shiftY })), type, stationEwRatio(zoneEw(L))) : null;
  // 挡站身的整数格（solid、ground、projection、gapNear）：之后每放一座站，站身和接线的格子也接着记进来（和那几个集合同步）
  const fitCells = [];
  for (const set of [O.solid, O.ground, O.projection, O.gapNear]) if (set) intCells(set, fitCells);
  L.stations = [];
  L.stationType = type;
  const gap = stationGap(type);
  const capSlots = { ...(slots ?? {}), cap: slots?.cap ?? stationSlots(type) };
  const long = est ? source : L; // 照估的接时分组要和估的一样（holes.js 按没留边的布局分）
  const groups = stationGroups(L, capSlots, west, long.width >= long.height ? 'x' : 'y');
  const itemCap = stationItemCap(capSlots);
  // 同级成品进站的格不能再出料（第 37 条）。别的站也没有空格时，照 keepFreeSlot 挪一种另开一座。
  const selfSpray = slots?.proItem && groups.some((g) => g.some((it) => it.itemId === slots.proItem && it.role === 'supply'));
  const canFeedPro = (g) => {
    const pro = selfSpray && g.find((it) => it.itemId === slots.proItem);
    return pro ? pro.role === 'demand' : g.length < itemCap;
  };
  const splitPro = selfSpray && !groups.some(canFeedPro);
  if (splitPro) {
    const g = groups.find((g) => g.length > 1);
    if (g) groups.push([g.pop()]);
  }
  // 喷增产剂时增产剂带要从一座站的空口出来（plan/addons.js 最后才接）：有空物品格的站里挑一座，接完线留一个空口给它——
  // 口外三格地面空着、从最外那格走得出去。先照这个要求接（会把最后一个能用的空口堵死的接法不要），所有站位都不行再照没有这个要求的接。
  // 留下的口记在 station.proSlot，口外三格后面的站线不走（obstacles 的 proHold）。留了口以后别的组接不上时，attachStations 不留口从头再接一遍
  let needPro = !!slots?.keepFree && !noPro;
  /** 一个口头顶的格子：段头那一列和段头上游那一格（寻路进这一列之前那格）的第 1 ~ levels 层；研究站夹带没有段头，没有 */
  const headCells = (p, levels) => {
    const leg = L.legs[p.leg];
    if (leg.gap != null) return [];
    const seg = L.segments[p.kind === 'in' ? leg.to : leg.from];
    const tx = p.kind === 'in' ? seg.entryX : seg.exitX;
    const back = p.kind === 'in' ? -seg.dir : seg.dout;
    const out = [];
    for (let z = 1; z <= Math.min(levels, maxLevel); z++) for (const x of [tx, tx + back]) out.push([x, seg.y, z]);
    return out;
  };
  // 留着的格子（keep）：口的 leg → 格子。一格只归先留的那个口，本来就有带子或设施的格子不留
  const keepOf = new Map();
  if (keep && maxLevel) for (const p of groups.flat().flatMap((it) => it.ports)) {
    const list = [];
    for (const [x, y, z] of headCells(p, keep)) {
      const c = cell(x, y, z);
      if (O.belts.has(c) || O.solid.has(key(x, y))) continue;
      O.belts.add(c);
      list.push(c);
    }
    if (list.length) keepOf.set(p.leg, list);
  }
  const wired = fail ? new Set() : null; // 已经定下来的站线占的格子（fail 要看）
  // 只有一段的原料带（不串通道、不喷涂、段上全是取料口）流向无所谓：接站时哪头离站位近就从哪头进料，用了另一头就把这一段翻过来
  // （不翻的话站在另一边时，接线要沿着段绕回段头，成一个「小 C」白费一截带子）。段间高架、产物的段一律不动；搜索不管这个
  const single = new Set();
  for (const ch of L.chains) if (ch.parts.length === 2 && ch.parts[1].seg != null) single.add(ch.parts[1].seg);
  /** 这个原料口能翻时，段的另一头（段尾）在第几列；不能翻是 null */
  const tailOf = (p) => {
    if (p.kind !== 'in' || !p.direct) return null;
    const seg = L.segments[L.legs[p.leg].to];
    if (!single.has(seg.id) || seg.sprayGap || seg.split != null || seg.taps.some((t) => t.io !== 'in')) return null;
    return seg.dir > 0 ? seg.b : seg.a;
  };
  /** 接这个口用哪一列当段头：能翻、段尾离站位 x 横向更近就用段尾（原料口的两头在同一行，只比横向） */
  const headX = (p, x) => {
    const t = tailOf(p);
    return t !== null && Math.abs(t - x) < Math.abs(p.x - x) ? t : p.x;
  };
  // 注定接不上的口：从它能接的终点出发，只看接站前就有、接站时不会让出来的障碍（设施、分拣器、段间的带子、喷涂保护区；
  // 各个口自己那截到边缘的高架接上以后可能作废，当空的；预留的塔位、替口留的格子这一次有下一次没有，也当空的），
  // 六个方向漫出去不到 POCKET 格就走完了——哪条站线也进不来。寻路只比这样漫更受限，站身和站线只会多挡，
  // 所以有这样的口这一次、下一次都接不上，不用把别的组接完、把站位都试过才知道
  {
    const Wd = maxWidth ? Math.max(L.width, Math.min(maxWidth + 2 + padX, L.width + 10)) : L.width + 10;
    const Hd = maxHeight ? Math.max(L.height, Math.min(maxHeight + 2 + padY, L.height + 10)) : L.height + 10;
    const open = new Set([...keepOf.values()].flat()); // 当空的带子格
    for (const p of L.ports) {
      const leg = L.legs[p.leg];
      for (const q of leg.cells ?? []) open.add(cell(...q));
      if (!leg.direct && leg.gap == null) open.add(cell(leg.edge, leg.py, 0));
    }
    const reserved = new Set(reserve.map(([x, y]) => key(x + shiftX, y + shiftY)));
    const blocked = (x, y, z) => {
      const k2 = key(x, y);
      if (O.solid.has(k2) && !reserved.has(k2)) return true;
      if (!z && O.ground.has(k2)) return true;
      const c = cell(x, y, z);
      return O.belts.has(c) && !open.has(c);
    };
    const pocket = (sx, sy) => {
      const seen = new Set([cell(sx, sy, 0)]);
      const st = [sx, sy, 0];
      while (st.length) {
        const cz = st.pop();
        const cy = st.pop();
        const cx = st.pop();
        for (let k = 0; k < 6; k++) {
          const nx = cx + (k === 0 ? 1 : k === 1 ? -1 : 0);
          const ny = cy + (k === 2 ? 1 : k === 3 ? -1 : 0);
          const nz = cz + (k === 4 ? 1 : k === 5 ? -1 : 0);
          if (nx < 0 || ny < 0 || nx >= Wd || ny >= Hd || nz < 0 || nz > maxLevel) continue;
          const c = cell(nx, ny, nz);
          if (seen.has(c) || blocked(nx, ny, nz)) continue;
          if (seen.size >= POCKET) return false;
          seen.add(c);
          st.push(nx, ny, nz);
        }
      }
      return true;
    };
    for (const p of groups.flat().flatMap((it) => it.ports)) {
      const leg = L.legs[p.leg];
      if (leg.gap != null) continue; // 研究站夹带：终点是带尾那格，不查
      const seg = L.segments[p.kind === 'in' ? leg.to : leg.from];
      // 能接的终点：段头、原来的出入口格、能翻的原料段的段尾；都被围死才算
      const ends = [[p.kind === 'in' ? seg.entryX : seg.exitX, seg.y], [p.x, p.y]];
      const t = tailOf(p);
      if (t !== null) ends.push([t, seg.y]);
      if (ends.every(([x, y]) => pocket(x, y))) return null;
    }
  }
  /** 站心放在 (x, y) 以后的外框面积（左边、下边空着没用上的 padX 列、padY 行不算） */
  const areaWith = (x, y) => (Math.max(L.width, x + 4) - Math.min(padX, x - 3)) * (Math.max(L.height, y + 4) - Math.min(padY, y - 3));
  for (let gi = 0; gi < groups.length; gi++) {
    const group = groups[gi];
    const ports = group.flatMap((it) => it.ports);
    // 搜索范围：布局四周各多 1 格（最后会裁掉没用到的），再往外留几格给站；限宽 / 限长时站本身不许把外框撑过上限
    // 增产剂小线可能只有一台工厂，第二座站得找出两站间距那么远。
    const ewSt = stationEwRatio(zoneEw(L)); // 两站东西向按哪个格宽折算
    const extra = splitPro && gi === 1 ? Math.ceil(gap / ewSt) : 10;
    let W, H;
    const room = (n) => {
      W = maxWidth ? Math.max(L.width, Math.min(maxWidth + 2 + padX, L.width + n)) : L.width + n;
      H = maxHeight ? Math.max(L.height, Math.min(maxHeight + 2 + padY, L.height + n)) : L.height + n;
    };
    const ewX = stationEwX(zoneEw(L) ?? 1); // 配电站离站东西向（按纬度区排时那区更窄就多让，gamedata.js 的 stationEwX）
    // 照估的站位接：估的个数对得上时，这一组估的那个（mine）也试，later 是还没接的几组的（离它们太近的站位不要，站身那 7×7 站线不走）
    const at = est?.length === groups.length ? est.map((q) => ({ x: q.x + shiftX, y: q.y + shiftY })) : null;
    const later = at ? at.slice(gi + 1) : [];
    const sites = [];
    const scan = () => {
      const fits = stationFits(L, fitCells, W, H);
      for (let x = 3; x + 3 < W; x++) for (let y = 3; y + 3 < H; y++) {
        if (maxWidth && Math.max(L.width - 2, x + 3) - Math.min(padX + 1, x - 3) + 1 > maxWidth) continue;
        if (maxHeight && Math.max(L.height - 2, y + 3) - Math.min(padY + 1, y - 3) + 1 > maxHeight) continue;
        if (!fits(x, y)) continue;
        // 预留的是卫星配电站时，它的格子不进站身外那 1 格碰撞圈（电力感应塔可以贴着站身）
        if (reserveItem === 2212 && reserve.some(([rx, ry]) => (Math.abs(rx + shiftX - x) <= STATION_CLEAR && Math.abs(ry + shiftY - y) <= STATION_CLEAR) || (Math.abs(rx + shiftX - x) <= ewX && Math.abs(ry + shiftY - y) <= STATION_EW.y))) continue;
        if (L.stations.some((st) => stationSpan(st.x - x, st.y - y, ewSt) < gap)) continue; // 游戏要求两站隔开（东西向按最窄格宽折算，gamedata.js）
        if (outside !== null && outside(x, y)) continue;
        if (later.some((q) => stationSpan(q.x - x, q.y - y, ewSt) < gap)) continue;
        const area = areaWith(x, y);
        // 候选站位按到原来段头的距离排（按近的那头排的话，离边远、撑大外框的站位会挤进前几名）
        const distance = ports.reduce((n, p) => n + Math.abs(p.x - x) + Math.abs(p.y - y), 0);
        sites.push({ x, y, score: (area - L.area) * 2 + distance });
      }
    };
    room(extra);
    scan();
    // 一处都放不下：产线比两站要隔开的距离小得多，得往外看到那么远
    const far = Math.ceil(gap / ewSt);
    if (!sites.length && far > extra) {
      room(far);
      scan();
    }
    sites.sort((a, b) => a.score - b.score);
    // 邻近坐标的失败通常同源；保留分散的候选站位。
    const candidates = [];
    for (const s of sites) {
      if (candidates.every((p) => Math.abs(p.x - s.x) + Math.abs(p.y - s.y) >= 3)) candidates.push(s);
      if (candidates.length >= siteLimit) break;
    }
    const mine = at && sites.find((s) => s.x === at[gi].x && s.y === at[gi].y);
    if (mine && !candidates.includes(mine)) candidates.unshift(mine);
    let best = null;
    const base = candidates.length ? obstacleGrid(O, W, H, maxLevel) : null;
    if (base) for (const q of later) for (let y = Math.max(0, q.y - 3); y <= Math.min(H - 1, q.y + 3); y++) for (let x = Math.max(0, q.x - 3); x <= Math.min(W - 1, q.x + 3); x++) base.solid[y * W + x] = 1;
    // heur：这一组的寻路用反向最短路的启发值（heurContext）。这一组各口自己那截高架、出入口格和替它留着的格子（寻路的 ignore）当空的
    heurCtx = heur === true && base ? heurContext(base, ports.flatMap((p) => {
      const lg = L.legs[p.leg];
      return [...lg.cells.map((c) => cell(...c)), ...(lg.direct ? [] : [cell(lg.edge, lg.py, 0)]), ...(keepOf.get(p.leg) ?? [])];
    })) : null;
    // 每个站位直接在 base 上加站身、加接线（寻路只看 trial.grid），接完这个站位再原样改回去（undo 记着改前的值），
    // 不用每个站位复制一份。选上的站位对带子集合的增删记在 ops 里，这一组定下来以后照着改 O
    const trial = { ...O, grid: base };
    const undo = []; // 数组, 下标, 改前的值, …
    const put = (A, i, b) => {
      undo.push(A, i, A[i]);
      A[i] = b;
    };
    // 判死用：每个口带子也能走的格子（自己那截高架和出入口格、替它留着的头顶，同寻路的 ignore），网格下标
    const passOf = new Map();
    if (prune && base) for (const p of ports) {
      const leg = L.legs[p.leg];
      const pass = leg.cells.map((q) => gridIndex(base, cell(...q)));
      if (!leg.direct) pass.push(gridIndex(base, cell(leg.edge, leg.py, 0)));
      for (const k of keepOf.get(p.leg) ?? []) pass.push(gridIndex(base, k));
      passOf.set(p, pass.filter((i) => i >= 0));
    }
    /**
     * 站位 s 上还没接的口（order 第 pk 个起）一定接不上时返回 true：还能用的站口比这些口少。每个口要占一个站口；
     * 站口能用要它那 3 格（地面）在网格里、没有别的带子（这几个口自己能走的格子不算），站口外那格不是设施、分拣器。
     * 接好的线只会多挡，所以这时寻路也一定接不上（只是必要条件，结果不变）。不够的多半是站贴着工厂、几面站口被堵。
     * pass 是这几个口能走的格子，先不算：不算也够就不用算
     */
    const doomed = (s, order, pk, freeSlots) => {
      const need = order.length - pk;
      const count = (pass) => {
        let n = 0;
        for (const q of STATION_PORTS) {
          if (!freeSlots.has(q.slot)) continue;
          let ok = true;
          for (let d = 0; d <= 2 && ok; d++) {
            const x = s.x + q.dx + q.nx * d;
            const y = s.y + q.dy + q.ny * d;
            ok = x >= 0 && y >= 0 && x < W && y < H && !(base.belts[y * W + x] && !pass?.has(y * W + x));
          }
          const i = (s.y + q.dy + q.ny * 2) * W + s.x + q.dx + q.nx * 2;
          if (ok && !base.solid[i] && !base.ground[i]) n++;
        }
        return n;
      };
      if (count(null) >= need) return false;
      const pass = new Set();
      for (let k = pk; k < order.length; k++) for (const i of passOf.get(order[k])) pass.add(i);
      return count(pass) < need;
    };
    const wantPro = needPro && !!base && canFeedPro(group);
    // 站位 s 上还空着、能用的站口：口外三格地面没有带子（pass 里的格子不算）、最外那格不是设施和分拣器
    const usableFree = (s, freeSlots, pass) => {
      const out = [];
      for (const q of STATION_PORTS) {
        if (!freeSlots.has(q.slot)) continue;
        let ok = true;
        for (let d = 0; d <= 2 && ok; d++) {
          const x = s.x + q.dx + q.nx * d;
          const y = s.y + q.dy + q.ny * d;
          ok = x >= 0 && y >= 0 && x < W && y < H && !(base.belts[y * W + x] && !pass?.has(y * W + x));
        }
        const i = (s.y + q.dy + q.ny * 2) * W + s.x + q.dx + q.nx * 2;
        if (ok && !base.solid[i] && !base.ground[i]) out.push(q.slot);
      }
      return out;
    };
    // 从站口最外那格六个方向漫出去走得到 PRO_OPEN 格：不到的是死胡同，增产剂带出不去
    const openFrom = (s, slot) => {
      const q = STATION_PORTS.find((x) => x.slot === slot);
      const plane = W * H;
      const start = (s.y + q.dy + q.ny * 2) * W + s.x + q.dx + q.nx * 2;
      const seen = new Set([start]);
      const st = [start];
      while (st.length && seen.size < PRO_OPEN) {
        const c = st.pop();
        const z = Math.floor(c / plane);
        const c2 = c - z * plane;
        const y = Math.floor(c2 / W);
        const x = c2 - y * W;
        for (let m = 0; m < 6; m++) {
          const nx = x + (m === 0 ? 1 : m === 1 ? -1 : 0);
          const ny = y + (m === 2 ? 1 : m === 3 ? -1 : 0);
          const nz = z + (m === 4 ? 1 : m === 5 ? -1 : 0);
          if (nx < 0 || ny < 0 || nz < 0 || nx >= W || ny >= H || nz > maxLevel) continue;
          const n2 = ny * W + nx;
          const n = nz * plane + n2;
          if (seen.has(n) || base.solid[n2] || base.belts[n] || (!nz && base.ground[n2])) continue;
          seen.add(n);
          st.push(n);
        }
      }
      return seen.size >= PRO_OPEN;
    };
    // 要留口时每个站位先照留口的要求接一遍（proMode），都不行再照原来的接
    const tries = wantPro ? [...candidates.map((s) => ({ s, proMode: true })), ...candidates.map((s) => ({ s, proMode: false }))] : candidates.map((s) => ({ s, proMode: false }));
    for (const { s, proMode } of tries) {
      if (!proMode && best?.pro) break; // 留着空口的接法有了
      let proFree = null;
      // 这个站位得分的下限（站本身已经把外框撑到这么大，接线只会撑得更大，接线代价都不是负的）：下限加上已接的代价
      // 不比最好站位的得分低，这个站位就不可能被选上（要严格更低才换），后面的口不用再接
      const floor = (areaWith(s.x, s.y) - L.area) * 2;
      if (prune && best && floor >= best.score) continue;
      const order = ports.slice().sort((a, b) => (Math.abs(headX(a, s.x) - s.x) + Math.abs(a.y - s.y)) - (Math.abs(headX(b, s.x) - s.x) + Math.abs(b.y - s.y)));
      // rest[k]：第 k 个口及以后还没接的口的得分下限之和（routeFloor）；floor + 已接的代价 + rest 不比最好站位的得分低就注定选不上
      // （多加 1e-6 盖住浮点舍入）
      const rest = new Float64Array(order.length + 1);
      if (prune && best) {
        for (let k = order.length - 1; k >= 0; k--) {
          const p = order[k];
          const leg = L.legs[p.leg];
          const own = leg.cells.length + (leg.direct ? 0 : 1);
          if (leg.gap != null) {
            // 研究站夹带：终点是带尾那格（layout/shared.js 的 gapEnd）
            const e = gapEnd(L, leg);
            rest[k] = rest[k + 1] + routeFloor(s, [e.x, e.y], p, own);
            continue;
          }
          const seg = L.segments[p.kind === 'in' ? leg.to : leg.from];
          const t = tailOf(p);
          // 能翻的口两头都可能接（近的那头接不上时退回原来的段头），下限取两头小的
          const lb = routeFloor(s, [p.kind === 'in' ? seg.entryX : seg.exitX, seg.y], p, own);
          rest[k] = rest[k + 1] + (t === null ? lb : Math.min(lb, routeFloor(s, [t, seg.y], p, own)));
        }
        if (floor + rest[0] >= best.score + 1e-6) continue;
      }
      // 站身 7×7（站位离网格边至少 3 格，都在网格里）
      for (let dx = -3; dx <= 3; dx++) for (let dy = -3; dy <= 3; dy++) put(base.solid, (s.y + dy) * W + s.x + dx, 1);
      const ops = []; // 这个站位对带子集合的增删：是不是删, 格子, …
      const freeSlots = new Set(STATION_PORTS.map((p) => p.slot));
      const routes = [];
      let cost = 0;
      for (let pk = 0; pk < order.length; pk++) {
        const p = order[pk];
        if (prune && best && floor + cost >= best.score) break; // 注定选不上：少接几个口，下面按没接全跳过
        if (prune && best && floor + cost + rest[pk] >= best.score + 1e-6) break; // 加上还没接的下限也注定选不上（见 rest）
        if (prune && doomed(s, order, pk, freeSlots)) break; // 还没接的口一定接不上（见 doomed）：不再寻路，下面按没接全跳过
        // 这个口的接线代价不比 need 低时，接上之后（加上后面几个口的下限）注定选不上，这个站位直接放弃（多加 1e-6 盖住浮点舍入）
        const need = prune && best ? best.score - floor - cost - rest[pk + 1] + 1e-6 : Infinity;
        // chosen 只记代价低于 need 的接法（都不低于 need 时 chosen 是空的，同样放弃）
        let chosen = null;
        // 直接接到段的端头（不经过边缘的出入口和原来那段高架），原来那段高架和出入口格让出来
        const leg = L.legs[p.leg];
        // 研究站夹带（leg.gap）：终点是带尾那格，链在那里往北流（layout/shared.js 的 gapEnd），没有段
        const gend = leg.gap != null ? gapEnd(L, leg) : null;
        const seg = gend ? null : L.segments[p.kind === 'in' ? leg.to : leg.from];
        const own = [...leg.cells.map((c) => cell(...c)), ...(leg.direct ? [] : [cell(leg.edge, leg.py, 0)])];
        const kept = keepOf.get(p.leg) ?? null; // 替这个口留着的格子：接它的时候放开
        const ignore = new Set(kept ? [...own, ...kept] : own);
        const keptOnly = kept && new Set(kept);
        // 能翻的原料口：段尾离这个站位近就先接段尾（接上了这一段翻过来），接不上再接原来的段头；别的口照旧只接段头
        const tail = tailOf(p);
        const ends = tail !== null && headX(p, s.x) === tail ? [true, false] : [false];
        for (const flip of ends) {
          if (chosen) break;
          const px = flip ? tail : p.x; // 这一次当段头（出入口）的那一列
          // 只试离目标最近的 4 个空闲站口：更远的口几乎不会更好，A* 失败时却要把预算耗完
          const slots = STATION_PORTS.filter((q) => freeSlots.has(q.slot)).sort((a, b) =>
            Math.abs(s.x + a.dx + a.nx * 2 - px) + Math.abs(s.y + a.dy + a.ny * 2 - p.y) - Math.abs(s.x + b.dx + b.nx * 2 - px) - Math.abs(s.y + b.dy + b.ny * 2 - p.y)).slice(0, 4);
          const target = gend ? [gend.x, gend.y, 0] : [flip ? tail : p.kind === 'in' ? seg.entryX : seg.exitX, seg.y, 0];
          // 终点之后链往哪走（按寻路的方向说）：原料从段首顺着段流下去（翻过来就是反着）；成品是从站往段尾反着找，过了段尾就是逆着段回去
          const targetDir = gend ? dirIndex(-gend.dx, -gend.dy) : p.kind === 'in' ? dirIndex(flip ? -seg.dir : seg.dir, 0) : dirIndex(-seg.dout, 0);
          for (const q of slots) {
            const stub = [0, 1, 2].map((d) => [s.x + q.dx + q.nx * d, s.y + q.dy + q.ny * d, 0]);
            // 站口那 3 格（地面）：出界，或者有带子（自己那段让出来的除外）就不行。网格和带子集合逐格一致，直接查网格
            if (stub.some(([x, y, z]) => x < 0 || y < 0 || x >= W || y >= H || (base.belts[(z * H + y) * W + x] && !ignore.has(cell(x, y, z))))) continue;
            const start = stub[2];
            if (base.solid[start[1] * W + start[0]] || base.ground[start[1] * W + start[0]]) continue;
            const dir = DIRS.findIndex(([dx, dy]) => dx === q.nx && dy === q.ny);
            // 这个口的接法要有用：得分低于 lim（换掉已选的，或者让站位不至于注定选不上），或者是一条地面直路（下面就不再试别的口）。
            // 所以寻路只找这样的路（cutD、cutB：pathfind 的 cut，直路是代价比曼哈顿距离多不到 0.01 的），两次寻路都返回 CUT 时这个口跳过
            const lim = chosen ? chosen.cost : need;
            const back = !flip && (target[0] !== p.x || target[1] !== p.y); // 直接接不上时还能退回原来的出入口格（翻过来接段尾时不退，外面那一圈接原来的段头）
            const cutD = Math.max(lim - 2, Math.abs(start[0] - target[0]) + Math.abs(start[1] - target[1]) + 0.02);
            const cutB = Math.max(lim - 2 - own.length, Math.abs(start[0] - p.x) + Math.abs(start[1] - p.y) + 0.02);
            // 已经选了一个口时，后面的口多半比不过它：寻路先用桶队列预判（pre）
            const pre = !!chosen;
            // 喷涂机骑在这截高架上的（leg.spray，layout/belts.js 的 legIn）不直接接段头：那截高架要留着，只接原来的出入口
            let path = leg.spray ? null : pathfind(start, target, trial, W, H, maxLevel, dir, ignore, targetDir, cutD, pre);
            let direct = !!path;
            if (path === CUT) {
              // 直接接的路没找完：不设 cut 时要么找到一条用不上的路（不再退回），要么找不到（退回原来的出入口）。
              // 退回的那次也用不上，这个口就跳过；有用时直接接的那次不设 cut 再找一遍，才知道走的是哪一支
              if (!back) continue;
              const alt = pathfind(start, [p.x, p.y, 0], trial, W, H, maxLevel, dir, keptOnly, portDir(p, leg), cutB, pre);
              if (!alt || alt === CUT) continue;
              path = pathfind(start, target, trial, W, H, maxLevel, dir, ignore, targetDir);
              direct = !!path;
              if (!path) path = alt;
            } else if (!path && back) {
              path = pathfind(start, [p.x, p.y, 0], trial, W, H, maxLevel, dir, keptOnly, portDir(p, leg), cutB, pre);
              if (path === CUT) continue;
            }
            if (!path) continue;
            const cells = [...stub.slice(0, 2), ...path.cells.slice(0, -1)];
            if (proMode) {
              // 这条线接上以后，剩下能用的空口要比还没接的口多一个（还没接的口自己能走的格子不算挡）
              const mark0 = undo.length;
              for (const [x, y, z] of cells) put(base.belts, (z * H + y) * W + x, 1);
              const left = new Set(freeSlots);
              left.delete(q.slot);
              const pass = new Set(own.map((k) => gridIndex(base, k)));
              for (let k = pk + 1; k < order.length; k++) for (const i of passOf.get(order[k]) ?? []) pass.add(i);
              const enough = usableFree(s, left, pass).length > order.length - pk - 1;
              for (let u = undo.length - 3; u >= mark0; u -= 3) undo[u][undo[u + 1]] = undo[u + 2];
              undo.length = mark0;
              if (!enough) continue;
            }
            const score = path.cost + 2 + (direct ? 0 : own.length);
            if (score < lim) chosen = { port: p, slot: q.slot, cells, cost: score, direct, target, own, flip };
            // 已找到地面最短路，无需再尝试朝向更远的口。
            const goal = direct ? target : [p.x, p.y];
            if (path.cost <= Math.abs(start[0] - goal[0]) + Math.abs(start[1] - goal[1]) + 0.01) break;
          }
        }
        if (!chosen) { diagnostics?.push({ station: L.stations.length, site: [s.x, s.y], port: [p.x, p.y], itemId: p.itemId, connected: routes.length }); break; }
        freeSlots.delete(chosen.slot);
        if (chosen.direct) for (const k of chosen.own) {
          ops.push(true, k);
          const i = gridIndex(base, k);
          if (i >= 0) put(base.belts, i, 0);
        }
        // 接线的格子：站口那 2 节和寻路出来的格子，都是网格里的整数格
        for (const [x, y, z] of chosen.cells) {
          ops.push(false, cell(x, y, z));
          put(base.belts, (z * H + y) * W + x, 1);
        }
        routes.push(chosen);
        cost += chosen.cost;
      }
      // 留给增产剂带的口：能用、走得出去的里面先用左右两侧的（上下两侧的口位是推断的）
      if (proMode && routes.length === ports.length) proFree = usableFree(s, freeSlots, null).filter((n) => openFrom(s, n)).sort((a, b) => (GUESSED_PORTS.has(a) ? 1 : 0) - (GUESSED_PORTS.has(b) ? 1 : 0));
      // 网格改回接这个站位之前
      for (let u = undo.length - 3; u >= 0; u -= 3) undo[u][undo[u + 1]] = undo[u + 2];
      undo.length = 0;
      if (routes.length !== ports.length) continue;
      if (proMode && !proFree.length) continue;
      let width = Math.max(L.width, s.x + 4), height = Math.max(L.height, s.y + 4), left = Math.min(padX, s.x - 3), low = Math.min(padY, s.y - 3);
      for (const r of routes) for (const [x, y] of r.cells) {
        width = Math.max(width, x + 1);
        height = Math.max(height, y + 1);
        left = Math.min(left, x);
        low = Math.min(low, y);
      }
      const score = ((width - left) * (height - low) - L.area) * 2 + cost;
      if (!best || score < best.score) best = { ...s, routes, width, height, left, low, score, ops, pro: proMode, proSlot: proMode ? proFree[0] : null };
    }
    if (!best) {
      const parts = split ? splitGroup(group) : null;
      if (!parts) {
        if (fail) fail.wired = ports.some((p) => headCells(p, fail.levels ?? 3).some((q) => wired.has(cell(...q))));
        return null;
      }
      groups.splice(gi + 1, 0, ...parts);
      continue;
    }
    const k = L.stations.length;
    L.stations.push({ x: best.x, y: best.y, stack, items: [...group.map(({ itemId, role }) => ({ itemId, role })), ], ports: [] });
    if (best.pro) {
      L.stations[k].proSlot = best.proSlot;
      needPro = false;
      proKept = true;
      for (const c of portStub(best, best.proSlot)) O.belts.add(cell(...c));
    }
    for (const r of best.routes) {
      const p = r.port;
      const leg = L.legs[p.leg];
      if (r.flip) {
        // 接的是段尾：这一段翻过来，段尾变段头（只有取料口的原料段，分拣器不用动）
        const seg = L.segments[leg.to];
        seg.dir = -seg.dir;
        seg.dout = -seg.dout;
        [seg.entryX, seg.exitX] = [seg.exitX, seg.entryX];
      }
      leg.stub = r.cells;
      leg.station = { k, slot: r.slot };
      // chainTiles 对成品的 stub 会自行反转；两种方向均保存从站到产线的路径。
      const outPort = L.ports.find((q) => q.leg === p.leg);
      outPort.station = k;
      outPort.slot = r.slot;
      if (r.direct) {
        // 站的接线直接接到段的端头：原来的出入口格和高架段作废
        leg.cells = [];
        leg.shadow = [];
        leg.level = 0;
        leg.direct = true;
        [leg.edge, leg.py] = r.target;
        [outPort.x, outPort.y] = r.target;
        outPort.direct = true;
      }
      L.stations[k].ports.push({ slot: r.slot, leg: p.leg, itemId: p.itemId, dir: p.kind === 'in' ? 'out' : 'in' });
      for (const [x, y] of r.cells) {
        O.projection.add(key(x, y));
        fitCells.push(x, y);
      }
    }
    // 障碍集合加上这座站的站身、照选上的站位的增删改带子
    for (let dx = -3; dx <= 3; dx++) for (let dy = -3; dy <= 3; dy++) {
      O.solid.add(key(best.x + dx, best.y + dy));
      fitCells.push(best.x + dx, best.y + dy);
    }
    // 替这一组的口留着的格子放掉（接线真走了的，下面照增删再记回去）
    for (const r of best.routes) for (const c of keepOf.get(r.port.leg) ?? []) O.belts.delete(c);
    for (let u = 0; u < best.ops.length; u += 2) {
      if (best.ops[u]) O.belts.delete(best.ops[u + 1]);
      else {
        O.belts.add(best.ops[u + 1]);
        wired?.add(best.ops[u + 1]);
      }
    }
    L.width = best.width;
    L.height = best.height;
    padX = best.left;
    padY = best.low;
    L.area = (L.width - padX) * (L.height - padY);
  }
  L.stationMode = 'edge';
  cropToContent(L);
  return L;
}

/**
 * 裁到实际占用的格子（接线时四周留的边、没用到的去掉），重数带子。算工厂、物流站、各条线路、仓；
 * 增产剂带、喷涂机、自动集装机（plan/addons.js 加的）也算进去，带数照出图的数（集装机那一格拆成两节多算一节）。
 * 只有后处理重走（plan/reroute.js）在 addAddons 之后调它，别处调的时候这几样还没建
 */
export function cropToContent(L) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const include = (x, y) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
  for (const p of L.pos.values()) {
    const hw = (p.g.bodyWidth - 1) / 2;
    for (const cx of p.centers) { include(cx - hw, L.rowCy[p.row] - p.g.bodyBelow); include(cx + hw, L.rowCy[p.row] + p.g.bodyAbove); }
  }
  for (const st of L.stations || []) { include(st.x - 3, st.y - 3); include(st.x + 3, st.y + 3); }
  for (const ch of L.chains) {
    const t = chainTiles(L, ch);
    for (const [x, y] of [...t.main, ...t.extra.flat()]) include(x, y);
  }
  for (const pl of L.proLines || []) for (const [x, y] of pl.cells) include(x, y); // 增产剂带
  for (const c of L.coaters || []) { include(c.x, c.y); include(c.ix, c.iy); } // 喷涂机和它取料的那格
  for (const p of L.pilers || []) include(p.x, p.y); // 自动集装机
  translateLayout(L, -x0, -y0);
  L.width = x1 - x0 + 1;
  L.height = y1 - y0 + 1;
  L.area = L.width * L.height;
  L.belts = 0;
  L.airBelts = 0;
  L.longestBelt = 0;
  for (const ch of L.chains) {
    const t = chainTiles(L, ch);
    const paths = [t.main, ...t.extra];
    for (const path of paths) {
      L.belts += path.length;
      L.airBelts += path.filter((p) => p[2] > 0).length;
      if (path.length > L.longestBelt) { L.longestBelt = path.length; L.longestBeltItem = ch.itemId; }
    }
  }
  for (const pl of L.proLines || []) {
    L.belts += pl.cells.length;
    L.airBelts += pl.cells.filter((c) => c[2] > 0).length;
  }
  L.belts += (L.pilers || []).length; // 集装机那一格拆成两节带子
  return L;
}

/**
 * 给供电让位：站的接线压着 nodes 这组供电设施位的，拆了绕开这些位置重接。站位、站口、接到带子的哪一头都不变，只换中间那截路；
 * 别的带子不动。压着的接线都重接上才算数：返回 { layout: 改好的一份布局 }（source 不动），供电设施位记在它的 powerReserve 里跟着平移；
 * 有一条接不上返回 { failed: 那条接线在 L.legs 的下标 }（调用方把它当挪不了的再选一组设施位）；没有压着的、站口那几格压着的、
 * 改完超了宽长上限的返回 null。
 * nodes：设施中心 [{x, y}]（L 的坐标）；itemId：设施的物品编号（占几格、卫星配电站顶盘那一圈不让带子过，见 plan/power.js）；
 * keep：每条接线从站口起挪不了的格数（plan/power.js 的 STUB_KEEP）
 */
export function clearStubs(source, nodes, { type, itemId, keep = 3, maxLevel = 6, maxWidth = null, maxHeight = null } = {}) {
  const L = structuredClone(source);
  // 四周留几格给接线绕（最后裁掉没用到的）
  const PAD = 4;
  translateLayout(L, PAD, PAD);
  L.width += 2 * PAD;
  L.height += 2 * PAD;
  const W = L.width, H = L.height;
  const sites = nodes.map((n) => ({ x: n.x + PAD, y: n.y + PAD }));
  // 设施占的格（不分高度）和卫星配电站顶盘那一圈里顶盘那几层
  const taken = new Set();
  const ring = new Set();
  for (const n of sites) {
    for (const [x, y] of powerCells(itemId, n.x, n.y)) taken.add(key(x, y));
    if (itemId !== 2212) continue;
    const r = diskReach(zoneEw(L) ?? 1); // 按纬度区排时东西向够得更远
    for (let z = 1; z <= maxLevel; z++) if (inDiskBand(z)) for (let dx = -r.x; dx <= r.x; dx++) for (let dy = -r.y; dy <= r.y; dy++) ring.add(cell(n.x + dx, n.y + dy, z));
  }
  const hits = ([x, y, z]) => taken.has(key(x, y)) || ring.has(cell(x, y, z));
  const moves = [];
  L.legs.forEach((l, li) => {
    if (l.stub && l.station && l.stub.slice(keep).some(hits)) moves.push(li);
  });
  if (!moves.length) return null;
  // 站口那几格压着设施位的挪不了
  if (moves.some((li) => L.legs[li].stub.slice(0, keep).some(hits))) return null;
  const O = obstacles(L);
  for (const st of L.stations) for (let dx = -3; dx <= 3; dx++) for (let dy = -3; dy <= 3; dy++) O.solid.add(key(st.x + dx, st.y + dy));
  for (const k of taken) O.solid.add(k);
  for (const k of ring) O.belts.add(k);
  // 要挪的接线先都拆掉（站口那几格留着：站口外那一格是它自己重接的起点，别的接线不能从上面过），再一条条重接：短的先接
  for (const li of moves) for (const c of L.legs[li].stub.slice(keep)) O.belts.delete(cell(...c));
  O.grid = obstacleGrid(O, W, H, maxLevel);
  moves.sort((a, b) => L.legs[a].stub.length - L.legs[b].stub.length || a - b);
  for (const li of moves) {
    const l = L.legs[li];
    const p = L.ports.find((q) => q.leg === li);
    const q = STATION_PORTS.find((s) => s.slot === l.station.slot);
    const start = l.stub[keep - 1];
    const dir = dirIndex(q.nx, q.ny);
    // 终点和过了终点链往哪走，同接站（attachStations0）：直接接到段头的看段的流向，研究站夹带看带尾，退回原来出入口格的看原来那段高架
    let endDir;
    if (!l.direct) endDir = portDir(p, l);
    else if (l.gap != null) {
      const e = gapEnd(L, l);
      endDir = dirIndex(-e.dx, -e.dy);
    } else {
      const seg = L.segments[p.kind === 'in' ? l.to : l.from];
      endDir = p.kind === 'in' ? dirIndex(seg.dir, 0) : dirIndex(-seg.dout, 0);
    }
    const path = withBudget(Infinity, () => pathfind(start, [p.x, p.y, 0], O, W, H, maxLevel, dir, new Set([cell(...start)]), endDir));
    if (!path || path === CUT) return { failed: li };
    l.stub = [...l.stub.slice(0, keep - 1), ...path.cells.slice(0, -1)];
    for (const c of l.stub.slice(keep)) {
      O.belts.add(cell(...c));
      gridSet(O.grid, O.grid.belts, cell(...c), 1);
    }
  }
  L.powerReserve = { type, itemId, nodes: sites };
  cropToContent(L);
  if ((maxWidth && L.width > maxWidth) || (maxHeight && L.height > maxHeight)) return null;
  return { layout: L };
}

/**
 * 翘曲器（左栏「翘曲器格：每站一格」）：每座站存一格空间翘曲器（星际需求，本地仓储）。装站时每座已经少放一种（stationItemCap），
 * 都放得下；万一哪座满了写进 L.warperNotes（那座站的运输船不用翘曲器，照样能跑，只是远路慢）。直接改 L。
 */
export function storeWarpers(L) {
  L.warperNotes = [];
  (L.stations || []).forEach((st, k) => {
    if (st.items.some((it) => it.itemId === WARPER)) return;
    if (stationSlots(L.stationType) - st.items.length > 0) st.items.push({ itemId: WARPER, role: 'warper' });
    else L.warperNotes.push(`物流站 ${k + 1} 满了，放不下翘曲器格：它的运输船不用翘曲器（照样能跑，远路慢）`);
  });
  return L;
}

/** 站口往外的三格地面（站口那节、站身里的一节、站身外的第一格） */
const portStub = (st, slot) => {
  const q = STATION_PORTS.find((x) => x.slot === slot);
  return [0, 1, 2].map((d) => [st.x + q.dx + q.nx * d, st.y + q.dy + q.ny * d, 0]);
};

/**
 * 共享一格。只改站的物品、站口，另铺带子，不动已经排好的产线，也不扩框。
 * 有翘曲器的站都能转送（StationComponent.UpdateOutputSlots 的第 6 项）；每次从已通的一侧往外接，
 * 所以不会成环。没有可走的路才再开一格。跨线在拼完以后每块各接一次，extra 是后来加的过线带。
 */
export function linkWarpers(source, extra = [], offset = 0) {
  const stations = source.stations.map((s) => ({ ...s, items: s.items.slice(), ports: s.ports.slice() }));
  const L = { ...source, stations, warperLinks: [], warperNotes: [] };
  const top = L.noLift ? 0 : 6;
  const W = L.width - (L.origin?.x ?? 0), H = L.height - (L.origin?.y ?? 0);
  const O = fixedObstacles(L, top, true);
  for (const c of extra) O.belts.add(cell(...c));
  O.grid = obstacleGrid(O, W, H, top);
  const ports = stations.map((st, k) => {
    const free = [];
    for (const q of STATION_PORTS) {
      if (st.ports.some((p) => p.slot === q.slot)) continue;
      const stub = portStub(st, q.slot);
      if (stub.some(([x, y, z]) => x < 0 || y < 0 || x >= W || y >= H || O.belts.has(cell(x, y, z)) || O.ground.has(key(x, y)))) continue;
      if (O.solid.has(key(...stub[2]))) continue;
      free.push({ k, slot: q.slot, stub, dir: dirIndex(q.nx, q.ny) });
    }
    return free;
  });
  // 原料或成品本身就是翘曲器时，从已有的专用槽出，不重复放格，也不把成品的进料格当出料格。
  const fed = new Set(stations.flatMap((st, k) => st.items.some((it) => realItem(it.itemId) === WARPER) ? [k] : []));
  const open = (p) => !O.belts.has(cell(...p.stub[2]));
  const dist = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
  while (fed.size < stations.length) {
    const from = [], to = [];
    for (const [k, ps] of ports.entries()) (fed.has(k) ? from : to).push(...ps.filter(open));
    const pairs = [];
    for (const a of from) for (const b of to) pairs.push({ a, b, d: dist(a.stub[2], b.stub[2]) });
    pairs.sort((p, q) => p.d - q.d);
    let best = null;
    for (const { a, b, d } of pairs) {
      if (best && d >= best.cost) break;
      const r = pathfind(a.stub[2], b.stub[2], O, W, H, top, a.dir, null, b.dir ^ 1, best?.cost ?? Infinity, true);
      if (r && r !== CUT && (!best || r.cost < best.cost)) best = { a, b, cost: r.cost, cells: [a.stub[0], a.stub[1], ...r.cells, b.stub[1], b.stub[0]] };
    }
    if (!best) {
      // 挑有空货格、可用口多的站。口数相同时，优先选离其余站近的。
      const homes = [];
      for (const [k, st] of stations.entries()) if (!fed.has(k) && st.items.length < STATION_SLOTS) {
        const d = stations.reduce((s, q) => s + Math.abs(st.x - q.x) + Math.abs(st.y - q.y), 0);
        homes.push({ k, n: ports[k].filter(open).length, d });
      }
      homes.sort((a, b) => b.n - a.n || a.d - b.d);
      if (!homes.length) break;
      const k = homes[0].k;
      stations[k].items.push({ itemId: WARPER, role: 'warper' });
      fed.add(k);
      continue;
    }
    const { a, b, cells } = best;
    for (const c of cells) {
      O.belts.add(cell(...c));
      gridSet(O.grid, O.grid.belts, cell(...c), 1);
    }
    stations[a.k].ports.push({ slot: a.slot, itemId: WARPER, dir: 'out', warper: true });
    stations[b.k].ports.push({ slot: b.slot, itemId: WARPER, dir: 'in', warper: true });
    L.warperLinks.push({ from: { k: a.k, slot: a.slot }, to: { k: b.k, slot: b.slot }, cells });
    L.belts += cells.length;
    L.airBelts += cells.filter((c) => c[2] > 0).length;
    fed.add(b.k);
  }
  for (const k of stations.keys()) if (!fed.has(k)) {
    (L.missingWarpers ??= []).push(k);
    L.warperNotes.push(`物流站 ${offset + k + 1} 接不上翘曲器带，也没有空格存翘曲器。`);
  }
  return L;
}
