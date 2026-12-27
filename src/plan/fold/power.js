// 供电。走线前：把行里的配电站全撤掉、洞合上，再重新挑地方开洞（openHoles）；走完线：盖不全的在空地上补几座（fillPower）
import { slotPoint, STATION_CLEAR } from '../../gamedata.js';
import { powerScale } from '../power.js';
import { machineMask } from './boxes.js';
import { halfWidth, leftOf, machineStationX, random, rightOf } from './common.js';
import { align, noShift, shifted } from './rows.js';
import { vertical } from './vertical.js';

/** 按这张图能贴到的最宽的格算距离的平方 */
function distance2({ power, zone }, width, height) {
  const [kx, ky] = powerScale(power.type, { width, height }, { zone }, false);
  return (a, x, y) => (kx * (a.x - x)) ** 2 + (ky * (a.y - y)) ** 2;
}

// ---- 走线前

/** 去掉所有供电设施，行里为它们开的洞合上 */
export function bare(P) {
  const sh = noShift(P);
  for (const n of P.nodes) {
    if (n.row == null || P.gaps.some((g) => g.row === n.row)) continue;
    const L = P.rows[n.row].machines;
    const j = L.findIndex((m) => m.cx > n.x);
    if (j <= 0) continue;
    const a = L[j - 1];
    const b = L[j];
    // 合到多近：照这行里别处同样两种工厂挨着的距离；没有就照同种工厂的间距
    const same = L.slice(1).flatMap((m, i) => (i + 1 !== j && L[i].g === a.g && m.g === b.g ? [m.cx - L[i].cx] : []));
    const want = same.length ? Math.min(...same) : a.g === b.g ? a.g.pitch : null;
    if (want == null) continue;
    const extra = b.cx - a.cx - want;
    if (extra > 0) for (let k = j; k < L.length; k++) sh[n.row][k] -= extra;
  }
  return shifted({ ...P, nodes: [] }, sh);
}

const spotLeft = (m) => leftOf(m) - m.g.powerPad.pad.left - 2;
const spotRight = (m) => rightOf(m) + m.g.powerPad.pad.right + 2;

/**
 * 开洞要反复试，先把 Q 摊平：
 *   rows    每行 { y, gap 有没有夹带（有的只能放行首行尾）, first 头一台的编号, n 几台, limit 最右到哪, need 每台和左边那台中间放得下一座要隔几格 }
 *   machine 每台 { l 左沿, r 右沿, sl、sr 放在它左边、右边时配电站的 x }（没开洞时的）
 *   px、py  要盖到的点：工厂、分拣器（取料那头，段还没定行，先按通道底算）、站、喷涂机。x 是 cx + dx，of 跟着第几台工厂走（-1 不动）
 */
function holePrep(Q, V, limitOf) {
  const machines = Q.rows.flatMap((r) => r.machines);
  const index = new Map(machines.map((m, i) => [m.id, i]));
  let first = 0;
  const rows = Q.rows.map((r) => {
    const L = r.machines;
    const need = L.map((m, j) => (j ? 3 + L[j - 1].g.powerPad.pad.right + m.g.powerPad.pad.left : 0));
    first += L.length;
    return { y: V.cy[r.r], gap: Q.gaps.some((g) => g.row === r.r), first: first - L.length, n: L.length, limit: limitOf(r.r), need };
  });
  const points = [];
  const add = (cx, y, of = -1, dx = 0) => points.push({ cx, y, of, dx });
  for (const r of Q.rows) for (const m of r.machines) add(m.cx, V.cy[r.r], index.get(m.id));
  for (const s of Q.segs)
    for (const t of s.sorters) {
      const row = t.side === 'top' ? s.channel - 1 : s.channel;
      const pt = slotPoint(t.g, t.side, t.col - t.cx);
      add(t.cx, t.io === 'in' ? V.base[s.channel] : V.cy[row] + pt.dy, index.get(t.machine), pt.dx);
    }
  for (const g of Q.gaps) for (const t of g.taps) add(g.x, V.cy[g.row] + t.dy, rows[g.row].first, t.dx);
  Q.stations.forEach((s, k) => add(s.x, V.stationY[k]));
  for (const g of Q.groups)
    for (const c of g.members) add(g.x + c.x - g.members[0].x, g.station == null ? V.map(c.y) : V.stationY[g.station] + c.y - Q.stations0[g.station].y);
  return {
    Q, rows, stationY: V.stationY,
    machine: machines.map((m) => ({ l: leftOf(m), r: rightOf(m), sl: spotLeft(m), sr: spotRight(m) })),
    d: new Float64Array(machines.length), // 每台往右推了几格
    of: Int32Array.from(points, (t) => t.of), cx: Float64Array.from(points, (t) => t.cx), dx: Float64Array.from(points, (t) => t.dx),
    px: new Float64Array(points.length), py: Float64Array.from(points, (t) => t.y), miss: new Int32Array(points.length),
    nx: new Float64Array(40), ny: new Float64Array(40),
    scale: powerScale(Q.env.power.type, { width: Q.W, height: V.H }, { zone: Q.env.zone }, false),
  };
}

/**
 * 在没有配电站的 Q 里一座座开洞：每次先看最左边还没盖到的那个点，在够得着它的洞里挑一个「多盖几个点、少占几列」最划算的。
 * 洞的编号 j：-1 行首，j 在第 j 台左边，n 行尾。weight：多占一列抵几个点；noise：给分数加的随机。
 * 成了返回 { holes 每行 [{ j, push 把右边的推开几格 }], nodes [{ x, row }], ends 每行最右那台推了几格 }
 */
function repower({ Q, rows, machine, d, of, cx, dx, px, py, miss, nx, ny, scale: [kx, ky], stationY }, { weight, noise, left, rnd }) {
  const MARGIN = 0.6; // 行还会挪、段还没定行，覆盖留 0.6 格
  const { cover: COVER, link: LINK, stationX } = Q.env.power;
  const cover = COVER - MARGIN;
  const cover2 = cover * cover;
  const link2 = (LINK - 2) ** 2;
  const near2 = (ax, ay, x, y) => {
    const a = kx * (ax - x);
    const b = ky * (ay - y);
    return a * a + b * b;
  };
  const holes = rows.map(() => []);
  const has = (row, j) => holes[row].some((o) => o.j === j);
  const spotOf = ({ first }, j) => (j === -1 ? machine[first].sl + d[first] : machine[first + j - 1].sr + d[first + j - 1]);
  d.fill(0);
  for (let step = 0; step < 40; step++) {
    Q.meter.seats += 30;
    let k = 0; // 开了几座，在 nx、ny
    for (const [row, r] of rows.entries())
      for (const { j } of holes[row]) {
        nx[k] = spotOf(r, j);
        ny[k++] = r.y;
      }
    let n = 0;
    let first = -1;
    for (let i = 0; i < px.length; i++) {
      const x = (px[i] = of[i] < 0 ? cx[i] : cx[i] + d[of[i]] + dx[i]);
      const y = py[i];
      let q = 0;
      while (q < k && near2(nx[q], ny[q], x, y) > cover2) q++;
      if (q < k) continue;
      miss[n++] = i;
      if (first < 0 || x < px[first] - 1e-9) first = i;
    }
    if (!n) return { holes, nodes: rows.flatMap((r, row) => holes[row].map(({ j }) => ({ x: spotOf(r, j), row }))), ends: rows.map((r) => d[r.first + r.n - 1]) };
    const fx = px[first];
    const fy = py[first];
    let best = null;
    for (const [row, r] of rows.entries()) {
      const { y, limit } = r;
      const lastOne = r.first + r.n - 1;
      const end = machine[lastOne].r + d[lastOne];
      const tail = has(row, r.n);
      for (let j = -1; j <= r.n; j++) {
        if (j === 0) continue;
        const x = spotOf(r, j);
        if (Math.abs(x - fx) > COVER || near2(x, y, fx, fy) > cover2) continue;
        if (has(row, j) || has(row, j - 1) || has(row, j + 1)) continue;
        let push = 0;
        if (j === -1) {
          if (x - 1 < left) continue;
        } else if (j === r.n) {
          if (x + 1 > limit) continue;
        } else {
          if (r.gap) continue;
          const b = r.first + j;
          push = Math.max(0, Math.ceil(r.need[j] - (machine[b].l + d[b] - (machine[b - 1].r + d[b - 1]) - 1)));
          if (end + push + (tail ? 5 : 0) > limit) continue;
        }
        let linked = !k;
        let close = false;
        for (let q = 0; q < k; q++) {
          linked ||= near2(nx[q], ny[q], x, y) <= link2;
          close ||= Math.abs(nx[q] - x) < 7 && Math.abs(ny[q] - y) < 7;
        }
        if (!linked || close) continue;
        if (Q.stations.some((s, k) => Math.abs(s.x - x) <= stationX && Math.abs(stationY[k] - y) <= STATION_CLEAR + 2)) continue;
        let gain = 0;
        for (let i = 0; i < n; i++) if (near2(x, y, px[miss[i]], py[miss[i]]) <= cover2) gain++;
        const score = (gain - weight * push) * (1 + noise * (rnd() - 0.5));
        if (!best || score > best.score) best = { score, row, j, push };
      }
    }
    if (!best) return null;
    holes[best.row].push(best);
    if (best.j > 0) for (let i = best.j; i < rows[best.row].n; i++) d[rows[best.row].first + i] += best.push;
  }
  return null;
}

/** 照 holes 真开出来的一份模型 */
function opened(Q, { holes }) {
  const push = (r, j) => holes[r].find((o) => o.j === j)?.push ?? 0;
  const P = shifted(Q, Q.rows.map((r) => {
    let d = 0;
    return r.machines.map((_, j) => (d += push(r.r, j)));
  }));
  P.nodes = P.rows.flatMap((r) => holes[r.r].map(({ j }) => ({ x: j === -1 ? spotLeft(r.machines[0]) : spotRight(r.machines[j - 1]), y: r.cy, row: r.r, dy: 0 })));
  return P;
}

const rightEnd = (P) => Math.max(...P.rows.map((r) => rightOf(r.machines.at(-1))));
const sum = (a) => a.reduce((x, y) => x + y, 0);

/**
 * 合洞 → 估通道高 → 重新开洞（随机多试几遍，挑配电站少的）。spare：比原图最右那行最多多伸几格；stationShift：右边的站先往右让几格。
 * seen：开过的几种洞（前几回的也算），一样的不再要。返回最多 2 份 { P 模型，带估的 hmin 每条通道最矮几行, fix() 上下两排重新对齐过的 P，对不齐是 null }
 */
export function openHoles(P0, spare, { seed, stationShift, seen }) {
  const TRIES = 10;
  const x0 = Math.min(...P0.rows.map((r) => r.machines[0].cx));
  const mid = (x0 + rightEnd(P0)) / 2;
  const B = bare(shifted(P0, noShift(P0), 0, P0.stations.map((s) => (s.x > mid ? stationShift : 0)), P0.W + stationShift));
  const fit = align(B, spare);
  if (!fit) return [];
  const limit = rightEnd(P0) + spare;
  const left = Math.min(...P0.rows.map((r) => leftOf(r.machines[0])));
  // 右边有站挡着的行，不能伸进站的碰撞圈
  const limitOf = (r) => {
    const { cy, machines } = B.rows[r];
    const m = machines.at(-1);
    const stops = B.stations.filter((s) => s.x > mid && m.cx < s.x && Math.abs(s.y - cy) < 9 && s.x - m.cx < 16 + stationShift);
    return Math.min(limit, ...stops.map((s) => s.x - Math.ceil(machineStationX(m)) + halfWidth(m)));
  };
  let h = fit.hmin;
  let V = vertical(B, h);
  for (let i = 0; i < 30 && V.lack; i++) {
    h = h.slice();
    h[(V.lack[0] + V.lack[1]) >> 1]++;
    V = vertical(B, h);
  }
  if (V.lack) return [];

  const rnd = random(seed * 31 + spare);
  const WEIGHTS = [6, 2, 12, 0, 25];
  const found = [];
  let failed = 0;
  const S = holePrep(B, V, limitOf);
  for (let i = 0; i < TRIES && !P0.meter.late; i++) {
    const o = repower(S, { weight: WEIGHTS[i % 5], noise: i < 5 ? 0 : 0.6, left, rnd });
    if (o) found.push({ ...o, price: o.nodes.length * 3 + sum(o.ends) });
    else if (++failed > 5 && !found.length) break;
  }
  found.sort((a, b) => a.price - b.price);
  const fresh = found.filter(({ nodes }) => {
    const k = `${stationShift} ${nodes.map((n) => `${n.x},${n.row}`).sort().join(' ')}`;
    return !seen.has(k) && seen.add(k);
  });
  // 开了洞上下两排又对不齐了，要再挪一遍：费时，等轮到它走线再挪，先照没开洞时的通道高估
  return fresh
    .map((o) => ({ ...o, P: opened(B, o) }))
    .map(({ P, ...o }) => ({ ...o, P: roomy({ ...P, hmin: fit.hmin }), width: rightEnd(P) }))
    .sort((a, b) => a.width - b.width || a.price - b.price)
    .slice(0, 2)
    .map(({ P }) => ({
      P,
      fix() {
        const a = align(P, Math.max(3, limit - rightEnd(P)));
        return a && roomy({ ...shifted(P, a.sh), hmin: a.hmin });
      },
    }));
}
/** 最右那台、那座配电站外面要留出边来 */
const roomy = (P) => ({ ...P, W: Math.max(P.W, Math.ceil(rightEnd(P)) + 1, ...P.nodes.map((n) => n.x + 2)) });

// ---- 走完线

/**
 * 还没走线时先看供电（site 上段、喷涂机都放好了）：现有的盖得全、连得成一张网就是 { full: true }；
 * 不全时返回 { miss 没盖到的点, want 要是不管带子、想在哪几处补（补不齐是 null）, … 走完线补的时候接着用的 }
 */
export function powerGap(P, site) {
  if (!P.env.power) return { full: true };
  const { W, H, V, nodes: old } = site;
  const { r: R, cover, link, stationX, stationY, apart } = P.env.power;
  const near2 = distance2(P.env, W, H);
  const cover2 = cover * cover - 1e-6;
  const link2 = link * link - 1e-6;
  const miss = siteTargets(P, site).filter(([x, y]) => !old.some((n) => near2(n, x, y) <= cover2));
  if (!miss.length && netsOf(old, near2, link2).length === 1) return { full: true };
  const solid = occupied(P, site);
  const tight = machineMask(P, V, W, H);
  const spots = [];
  for (let y = R; y + R < H; y++)
    for (let x = R; x + R < W; x++)
      if (!tight[y * W + x] && open(solid, W, x, y, R) && !site.stations.some((s) => Math.abs(s.x - x) <= stationX && Math.abs(s.y - y) <= stationY) && old.every((n) => apart(n.x - x, n.y - y))) spots.push({ x, y });
  const how = { near2, cover2, link2, apart };
  const want = coverAll(spots, old, miss, how)?.slice(old.length) ?? null;
  // 补不齐的，先看有没有哪处都盖不到的点：毛病就在它们旁边
  const lost = want ? [] : miss.filter(([x, y]) => !spots.some((s) => near2(s, x, y) <= cover2));
  return { miss: lost.length ? lost : miss, solid, spots, how, want };
}

/** (x, y) 四周 R 格都空着 */
function open(taken, W, x, y, R) {
  for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) if (taken[(y + b) * W + x + a]) return false;
  return true;
}

/** 走完线补供电：gap 是走线前看过的（powerGap），在带子占剩的空地上补，每次挑盖得最多的。返回全部供电设施，补不齐是 null */
export function fillPower(P, { W, nodes: old }, cells, gap) {
  if (gap.full) return old;
  const { r: R } = P.env.power;
  const busy = Uint8Array.from(gap.solid);
  for (const chain of cells) for (const [x, y] of chain) busy[y * W + x] = 1;
  return coverAll(gap.spots.filter(({ x, y }) => open(busy, W, x, y, R)), old, gap.miss, gap.how);
}

/** 这些设施连成几张网，一张一组 */
function netsOf(N, near2, link2) {
  const left = new Set(N);
  const out = [];
  while (left.size) {
    const [first] = left;
    left.delete(first);
    const seen = [first];
    for (const a of seen)
      for (const b of left)
        if (near2(a, b.x, b.y) <= link2) {
          left.delete(b);
          seen.push(b);
        }
    out.push(seen);
  }
  return out;
}

/**
 * 在 spots 里挑几处，把 miss 全盖到、连同 old 连成一张网：每次挑新盖得最多的，一样多挑连得上的；盖全了还分成几片的，在两片之间补中继。
 * 返回 old 加新挑的，挑不齐返回 null
 */
function coverAll(spots, old, miss, { near2, cover2, link2, apart }) {
  const nodes = old.slice();
  const n = spots.length;
  const reach = Array.from({ length: n }, () => []); // 每一处盖得到哪几个点
  const of = miss.map(([x, y]) => {
    const l = []; // 每个点能被哪几处盖到
    for (let s = 0; s < n; s++) if (near2(spots[s], x, y) <= cover2) l.push(s);
    return l;
  });
  if (of.some((l) => !l.length)) return null;
  of.forEach((l, t) => l.forEach((s) => reach[s].push(t)));
  const gain = Int32Array.from(reach, (l) => l.length);
  const free = new Uint8Array(n).fill(1);
  const linked = new Uint8Array(n); // 连不连得上已经有的
  const link = (node) => {
    for (let s = 0; s < n; s++) if (!linked[s] && near2(node, spots[s].x, spots[s].y) <= link2) linked[s] = 1;
  };
  for (const node of nodes) link(node);
  const done = miss.map(() => false);
  let left = miss.length;
  const put = (s) => {
    const { x, y } = spots[s];
    nodes.push(spots[s]);
    link(spots[s]);
    for (const t of reach[s]) {
      if (done[t]) continue;
      done[t] = true;
      left--;
      for (const q of of[t]) gain[q]--;
    }
    for (let q = 0; q < n; q++) if (free[q] && !apart(spots[q].x - x, spots[q].y - y)) free[q] = 0;
  };
  while (left) {
    let best = -1;
    let score = 0;
    for (let s = 0; s < n; s++) {
      if (!free[s] || gain[s] < 1) continue;
      const v = gain[s] + linked[s] * 0.5;
      if (v > score) {
        score = v;
        best = s;
      }
    }
    if (best < 0) return null;
    put(best);
  }
  if (!nodes.length) return null;
  // 分成几片的，挑一处能把最多片连起来的
  for (;;) {
    const groups = netsOf(nodes, near2, link2);
    if (groups.length < 2) return nodes;
    let best = -1;
    let most = 1;
    for (let s = 0; s < n; s++) {
      if (!free[s] || !linked[s]) continue;
      const { x, y } = spots[s];
      const joins = groups.filter((g) => g.some((a) => near2(a, x, y) <= link2)).length;
      if (joins > most) {
        most = joins;
        best = s;
      }
    }
    if (best < 0) return null;
    put(best);
  }
}

/** 要接上电的点：工厂、站、喷涂机、集装机、分拣器（取料那头） */
function siteTargets(P, { V, stations, coatAt, pileAt, segAt, gapAt, plans }) {
  const T = [];
  for (const r of P.rows) for (const m of r.machines) T.push([m.cx, V.cy[r.r]]);
  for (const s of stations) T.push([s.x, s.y]);
  for (const c of coatAt.values()) T.push([c.x, c.y]);
  for (const c of pileAt) T.push([c.x, c.y]);
  for (const s of P.segs) {
    const { y } = segAt.get(s.id);
    for (const t of s.sorters) {
      const row = t.side === 'top' ? s.channel - 1 : s.channel;
      const pt = slotPoint(t.g, t.side, plans[s.channel].cols.get(t.raw) - t.cx);
      T.push([t.cx + pt.dx, t.io === 'in' ? y : V.cy[row] + pt.dy]);
    }
  }
  for (const [i, g] of P.gaps.entries()) for (const t of g.taps) T.push([gapAt[i].x + t.dx, V.cy[g.row] + t.dy]);
  return T;
}

/** 哪些格占着，不算连接用的带子 */
function occupied(P, { W, H, body, segAt, gapAt, coatAt, pileAt, fanAt, plans, V }) {
  const solid = Uint8Array.from(body);
  for (const q of segAt.values()) for (let x = q.a; x <= q.b; x++) solid[q.y * W + x] = 1;
  for (const q of gapAt) for (let y = q.y0; y <= q.y1; y++) solid[y * W + q.x] = 1;
  for (const c of coatAt.values())
    for (let j = -2; j <= 2; j++) {
      const x = c.x + j * c.back[0];
      const y = c.y + j * c.back[1];
      if (x >= 0 && y >= 0 && x < W && y < H) solid[y * W + x] = 1;
    }
  for (const { x, y } of fanAt) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (x + dx >= 0 && y + dy >= 0 && x + dx < W && y + dy < H) solid[(y + dy) * W + x + dx] = 1;
  for (const { x, y, d: [dx, dy] } of pileAt) for (const j of [-1, 0, 1]) solid[(y + j * dy) * W + x + j * dx] = 1;
  for (const s of P.segs) {
    const { y } = segAt.get(s.id);
    for (const t of s.sorters) {
      const col = plans[s.channel].cols.get(t.raw);
      const cy = V.cy[t.side === 'top' ? s.channel - 1 : s.channel];
      for (let v = Math.min(y, cy); v <= Math.max(y, cy); v++) solid[v * W + col] = 1;
    }
  }
  return solid;
}
