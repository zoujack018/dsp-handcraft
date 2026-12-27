// 一条通道怎么排：每段带子放哪一行、地面还是半层高，再给每根分拣器落列。
//
// 叠带的本钱就在这里：同一行可以放两条带，一条在地面、一条在半层。分拣器从工厂边伸到带子，半层带不能盖在别的手臂中段头顶
// （手臂那几格离地不到一层，会碰）。先按「分拣器加起来多长」从便宜到贵一种种给出每段的 [行, 层]（laneSearch），
// 再对每种回溯着落列（seat）：同一台同一侧各用各的槽，上下两边伸到同一行的要错开。
import { FOLD_SEAT_LIMIT } from '../tuning.js';
import { FACE_EW, SIDE_SLOT, SORTER_FACE_GAP } from '../../gamedata.js';
import { plansFast } from './fast.js';

const LAYERS = 2; // 一行最多两条带：地面、半层
const HALF_COST = 0.3; // 放半层比放地面贵一点，能放地面就放地面
const SORTER_MAX = 3; // 分拣器最长 3 格

export const leftFirst = (x, y) => x.a - y.a || x.b - y.b;
export const segsIn = (P, c) => P.segs.filter((s) => s.channel === c).sort(leftFirst);

/** 带子在通道 c 的第 y 行时，分拣器 t 有几格长 */
const sorterLength = (P, c, h, y, t) => (t.side === 'top' ? y + 1 + P.rows[c - 1].above - t.g.edgeAbove : h - y + P.rows[c].below - t.g.edgeBelow);

/** 每段放在每一行的价：分拣器一共多出几格；放不下是 null */
function rowPrices(P, c, h, s, { blocks, longer, slow }) {
  const kinds = new Map(); // 同一侧、同样长、同一种工厂的算一种，数一下几根
  for (const t of s.sorters) {
    const k = `${t.side}${t.length0}${t.most}${t.g.key}`;
    if (kinds.has(k)) kinds.get(k).n++;
    else kinds.set(k, { t, n: 1 });
  }
  const priceOf = (y) => {
    if (blocks.some((b) => s.a <= b.x1 && s.b >= b.x0 && y >= b.y0 && y <= b.y1)) return null;
    let sum = 0;
    for (const { t, n } of kinds.values()) {
      const l = sorterLength(P, c, h, y, t);
      if (l < 1 || l > SORTER_MAX || l > Math.max(t.length0, slow ? t.length0 + longer : Math.min(t.length0 + longer, t.most))) return null;
      sum += n * (l - 1);
    }
    return sum;
  };
  return Array.from({ length: h }, (_, y) => priceOf(y));
}

/**
 * 段放哪行哪层，便宜的先给（最好优先搜索）。返回 { next() 给下一种 { sum, at: [[行, 层]…] }、没了给 null，ban(core, at) 这几段照 at 这样放落不了列，带着它们的都别再给 }。
 * blocks：供电占着的 { x0, x1, y0, y1 }（行从通道底数）；gap：同一行同一层的两段至少隔几格；longer：分拣器最多比原来长几格；slow：不够快的也能加长（arms.js）
 */
export function laneSearch(P, c, h, segs, { blocks, gap, longer, slow }) {
  const n = segs.length;
  const price = segs.map((s) => rowPrices(P, c, h, s, { blocks, longer, slow }));
  if (price.some((p) => p.every((v) => v == null))) return { next: () => null, ban() {} };
  const rest = new Array(n + 1).fill(0); // 后面几段最少还要多少
  for (let i = n - 1; i >= 0; i--) rest[i] = rest[i + 1] + Math.min(...price[i].filter((v) => v != null));
  const near = segs.map((s, i) => segs.slice(0, i).flatMap((q, j) => (q.b + gap >= s.a ? [j] : []))); // 横着碰得上的，不能同行同层

  // 堆：估价小的在前，一样时排得多的在前，再一样先来的在前
  const less = (a, b) => a.f < b.f - 1e-9 || (a.f < b.f + 1e-9 && (a.i > b.i || (a.i === b.i && a.order < b.order)));
  const heap = [{ f: rest[0], i: 0, sum: 0, at: [], order: 0 }]; // at：前几段各放在行 × 2 + 层
  const push = (v) => {
    let i = heap.push(v) - 1;
    while (i) {
      const p = (i - 1) >> 1;
      if (!less(v, heap[p])) break;
      heap[i] = heap[p];
      i = p;
    }
    heap[i] = v;
  };
  const pop = () => {
    const top = heap[0];
    const e = heap.pop();
    const m = heap.length;
    if (!m) return top;
    let i = 0;
    for (;;) {
      let k = 2 * i + 1;
      if (k >= m) break;
      if (k + 1 < m && less(heap[k + 1], heap[k])) k++;
      if (!less(heap[k], e)) break;
      heap[i] = heap[k];
      i = k;
    }
    heap[i] = e;
    return top;
  };

  let order = 0;
  let pops = 0;
  const used = new Uint8Array(h * LAYERS); // 碰得上的那几段占了哪几处
  const bans = [];
  const banned = ({ i, at }) => bans.some(({ core, put }) => core.at(-1) < i && core.every((j, k) => at[j] === put[k]));
  const ban = (core, at) => bans.push({ core, put: core.map((j) => at[j][0] * LAYERS + at[j][1]) });
  const next = () => {
    while (heap.length && ++pops < 6000) {
      const s = pop();
      P.meter.seats += 8;
      if (banned(s)) continue;
      if (s.i === n) return { sum: s.sum, at: s.at.map((k) => [Math.floor(k / LAYERS), k % LAYERS]) };
      const { i } = s;
      used.fill(0);
      for (const j of near[i]) used[s.at[j]] = 1;
      for (let y = 0; y < h; y++) {
        if (price[i][y] == null) continue;
        for (let z = 0; z < LAYERS; z++) {
          const k = y * LAYERS + z;
          if (used[k]) continue;
          const sum = s.sum + price[i][y] + (z ? HALF_COST : 0);
          push({ f: sum + rest[i + 1], i: i + 1, sum, at: [...s.at, k], order: ++order });
        }
      }
    }
    return null;
  };
  return { next, ban };
}

/** 一条通道排成 h 行，最多给 most 种，便宜的在前：{ cost, at 段 → [行, 层], ext 段 → [最左列, 最右列], cols 分拣器 → 列 } */
export function channelPlans(P, c, h, { blocks, gap, longer, slow, most = 6, tries = 400, segs = segsIn(P, c) }) {
  P.meter.plans++;
  const inner = c > 0 && c < P.rows.length;
  if (!segs.length) return h >= (inner ? 1 : 0) ? [{ cost: 0, at: new Map(), cols: new Map(), ext: new Map() }] : [];
  if (h < 1) return [];
  let S = null;
  const prep = () => (S ??= seatPrep(P, segs));
  const fast = plansFast(P, c, h, segs, prep, { blocks, gap, longer, slow, most, tries });
  if (fast) return fast;
  const { next, ban } = laneSearch(P, c, h, segs, { blocks, gap, longer, slow });
  const out = [];
  const add = (at, gap, cost) => {
    const r = seat(prep(), h, at, blocks, gap);
    if (r.ok) out.push({ cost: cost + r.moved * 0.05, at: r.at, ext: r.ext, cols: r.cols });
    return r;
  };
  // 和原图一样高时，原来的排法（全在地面）总归算一种，价定得高，别的都不行才轮到它
  if (P.heights0[c] === h) {
    const bottom = c ? P.rows[c - 1].cy + P.rows[c - 1].above + 1 : 0;
    const at = segs.map((s) => [s.y - bottom, 0]);
    if (at.every(([y]) => y >= 0 && y < h)) add(at, Math.min(gap, 1), 50);
    if (out.length >= most) return out;
  }
  for (let i = 0; i < tries && out.length < most && !P.meter.late; i++) {
    const m = next();
    if (!m) break;
    const { core } = add(m.at, gap, m.sum);
    if (core) ban(core, m.at);
  }
  return out;
}

const slotOffsets = (g, side) => Object.keys(g.slots[side]).map(Number).map((k) => ({ k, off: g.slotPos?.[g.slots[side][k]]?.[0] ?? k * SIDE_SLOT }));

/** 一条通道的分拣器摊平，给 seat 反复用。每根能用的槽按离原来那列的远近排 */
export function seatPrep(P, segs) {
  const { meter } = P;
  const kinds = (meter.kinds ??= new Map()); // 工厂和哪一侧 → { id, 槽 }
  const ways = (meter.ways ??= new Map()); // 同一种、原来在第几槽 → 排好先后的槽
  const list = segs.flatMap((s, seg) => s.sorters.map((t) => ({ t, seg })));
  const n = list.length;
  const S = {
    segs, meter, n, raw: list.map(({ t }) => t.raw), machine: list.map(({ t }) => t.machine), way: [],
    top: new Uint8Array(n), out: new Uint8Array(n), seg: new Int32Array(n), cx: new Float64Array(n), col: new Float64Array(n), kind: new Int32Array(n),
    left: new Float64Array(segs.length), right: new Float64Array(segs.length),
  };
  list.forEach(({ t, seg }, i) => {
    const name = t.g.key + t.side;
    if (!kinds.has(name)) kinds.set(name, { id: kinds.size, slots: slotOffsets(t.g, t.side) });
    const { id, slots } = kinds.get(name);
    const want = t.col - t.cx;
    const w = `${id},${want}`;
    if (!ways.has(w)) {
      const L = slots.slice().sort((a, b) => Math.abs(a.k - want) - Math.abs(b.k - want) || a.k - b.k);
      ways.set(w, { id: ways.size, k: Float64Array.from(L, (q) => q.k), off: Float64Array.from(L, (q) => q.off) });
    }
    S.way.push(ways.get(w));
    S.top[i] = t.side === 'top' ? 1 : 0;
    S.out[i] = t.io === 'out' ? 1 : 0;
    S.seg[i] = seg;
    S.cx[i] = t.cx;
    S.col[i] = t.col;
    S.kind[i] = ways.get(w).id;
  });
  return S;
}

// 落列用的格子纸，反复用
const MOST = 4096;
const vCx = new Float64Array(MOST);
const vWant = new Float64Array(MOST);
const vCol = new Float64Array(MOST);
const vOff = new Float64Array(MOST);
const vY = new Int32Array(MOST);
const vTop = new Uint8Array(MOST);
const vBefore = new Int32Array(MOST);
const vTried = new Int32Array(MOST);
const vFirst = new Int32Array(MOST); // 第 i 根的槽在 can 里从哪起
let can = new Int16Array(1 << 15); // 每根每个槽：0 没看过，1 供电、半层带都不碍事，2 供电挡着，3 + j 第 j 段（半层）挡着
let hit = new Int32Array(1 << 12); // 第 i 根试过的槽是被前面哪几根挡住的，一位一根
let held = new Int32Array(1 << 12); // 第 i 根走不通牵涉到哪几段，一位一段
const wantOf = new Float64Array(MOST);
const cxOf = new Float64Array(MOST);
const [EW0, EW1] = FACE_EW;

/**
 * 分拣器落哪列，从左到右一根根试，走不通就退到真碍事的那根（中间的怎么挪都没用）。规矩：
 *   同一台同一侧各用各的槽；上下两边伸到同一行、或者伸过头交错的要错开；同一段上的先后不变；
 *   手臂中间那几格头顶不许有半层带；不碰供电占着的地方。
 * at 是每段的 [行, 层]；shift 给通道上面那行（分拣器朝下伸的）每根再挪几格；退 limit 次还不成就算了。
 * 成了返回 { ok, at, ext, cols, moved 一共挪了几格 }；不成返回 { ok: false, stuckCol 最远卡在哪根（它原来的列），core 光这几段照这样放就排不下（说不准是 null）}
 */
export function seat(S, h, at, blocks, gap, how) {
  const r = seatBy(S, h, at, blocks, gap, how);
  if (r.ok || !r.tied) return r;
  const q = seatBy(S, h, at, blocks, gap, { ...how, upstream: false });
  return q.ok || !q.core ? q : { ...q, core: r.core && [...new Set([...r.core, ...q.core])].sort((a, b) => a - b) };
}

/** upstream：挪过以后想落同一列的两根，同一条带的，放的排在上游、取的排在下游（反过来取的可能够不着）；排不下再不管这条，够不够由检查和试跑定 */
function seatBy(S, h, at, blocks, gap, { shift = null, limit = FOLD_SEAT_LIMIT, upstream = true } = {}) {
  const { segs, left, right, n, top, out, seg, kind, meter } = S;
  if (n > MOST) return { ok: false, stuckCol: null, tied: false, core: null };
  left.fill(1e9);
  right.fill(-1e9);
  let x0 = 1e9;
  for (let i = 0; i < n; i++) {
    const d = shift && !top[i] ? shift[i] : 0;
    cxOf[i] = S.cx[i] + d;
    const w = (wantOf[i] = S.col[i] + d);
    const g = seg[i];
    if (w < left[g]) left[g] = w;
    if (w > right[g]) right[g] = w;
    if (w < x0) x0 = w;
  }
  // 排不下的记着：同样的一摊事（整片横着挪过也算）不再试第二遍，活照样记账
  let h1 = 0x2f0b4c47;
  let h2 = 0x1b873593;
  const mix = (v) => {
    h1 = Math.imul(h1 ^ v, 0x01000193);
    h1 ^= h1 >>> 15;
    h2 = Math.imul(h2 + v, 0x5bd1e995);
    h2 ^= h2 >>> 13;
  };
  mix(h);
  mix(gap);
  mix(limit);
  mix(upstream ? 1 : 2);
  for (let j = 0; j < segs.length; j++) {
    mix(at[j][0] * 4 + at[j][1]);
    mix(segs[j].dir);
  }
  for (const b of blocks) {
    mix(b.x0 - x0);
    mix(b.x1 - x0);
    mix(b.y0);
    mix(b.y1);
  }
  mix(n);
  for (let i = 0; i < n; i++) {
    mix(wantOf[i] - x0);
    mix(seg[i] * 2 + out[i]);
    mix(kind[i]);
  }
  const key = (h1 >>> 0) * 0x200000 + (h2 & 0x1fffff);
  const memo = (meter.memo ??= new Map());
  const old = memo.get(key);
  if (old) {
    meter.seats += old.steps;
    return { ok: false, stuckCol: old.stuck == null ? null : old.stuck + x0, tied: old.tied, core: old.core };
  }
  let tied = false;
  const fail = (steps, stuck, core = null) => {
    memo.set(key, { steps, stuck: stuck == null ? null : stuck - x0, tied, core });
    return { ok: false, stuckCol: stuck, tied, core };
  };

  const V = Array.from({ length: n }, (_, i) => i).sort((a, b) => wantOf[a] - wantOf[b]);
  // 想落同一列的：上面那行伸下来的（不是 top）在前；同一段上一放一取的看带子的流向（同 seat.rs 的 Line::set）
  for (let i = 0, j; i < n; i = j) {
    for (j = i + 1; j < n && wantOf[V[j]] === wantOf[V[i]]; ) j++;
    if (j - i < 2) continue;
    const l = V.slice(i, j);
    let topFirst = 0;
    for (const a of l) {
      if (!upstream || !top[a] || !l.some((b) => !top[b] && seg[b] === seg[a] && out[b] !== out[a])) continue;
      tied = true;
      topFirst = (out[a] ? -1 : 1) * segs[seg[a]].dir < 0 ? 1 : 0;
    }
    const later = (a) => (top[a] === topFirst ? 0 : 1);
    l.sort((a, b) => later(a) - later(b)).forEach((v, k) => (V[i + k] = v));
  }
  const last = new Int32Array(segs.length).fill(-1);
  let slots = 0;
  for (let i = 0; i < n; i++) {
    const v = V[i];
    const g = seg[v];
    vCx[i] = cxOf[v];
    vWant[i] = wantOf[v];
    vY[i] = at[g][0];
    vTop[i] = top[v];
    vBefore[i] = last[g]; // 同一段上左边那根
    last[g] = i;
    vTried[i] = 0;
    vFirst[i] = slots;
    slots += S.way[v].k.length;
  }
  if (slots > can.length) can = new Int16Array(slots * 2);
  can.fill(0, 0, slots);
  const HW = (n + 31) >> 5;
  const GW = (segs.length + 31) >> 5;
  if (n * HW > hit.length) hit = new Int32Array(n * HW * 2);
  if (n * GW > held.length) held = new Int32Array(n * GW * 2);
  hit.fill(0, 0, n * HW);
  held.fill(0, 0, n * GW);
  const half = at.flatMap(([, z], j) => (z === 1 ? [j] : []));

  /** 第 i 根落在 col：不碰供电、头顶没有半层带（和别的分拣器落哪无关），回 can 里的数 */
  const clear = (i, col) => {
    const y = vY[i];
    const y0 = vTop[i] ? 0 : y;
    const y1 = vTop[i] ? y : h - 1;
    for (const b of blocks) if (col >= b.x0 && col <= b.x1 && y0 <= b.y1 && y1 >= b.y0) return 2;
    for (const j of half) if ((vTop[i] ? at[j][0] < y : at[j][0] > y) && col >= left[j] - 1 && col <= right[j] + 1) return 3 + j;
    return 1;
  };

  let back = 0;
  let deep = 0;
  let steps = 0;
  for (let i = 0; i < n; ) {
    steps++;
    if (i > deep) deep = i;
    const way = S.way[V[i]];
    const q = vTried[i];
    if (q >= way.k.length) {
      held[i * GW + (seg[V[i]] >> 5)] |= 1 << (seg[V[i]] & 31);
      let w = HW - 1;
      while (w >= 0 && !hit[i * HW + w]) w--;
      if (w < 0 || ++back > limit) {
        meter.seats += steps * 3;
        return fail(steps * 3, vWant[deep], w < 0 ? segs.flatMap((_, j) => (held[i * GW + (j >> 5)] & (1 << (j & 31)) ? [j] : [])) : null);
      }
      const bit = 31 - Math.clz32(hit[i * HW + w]);
      const j = w * 32 + bit; // 碍事的里头最靠后的那根：退到它，连它也走不通时该怪谁一起带过去
      hit[i * HW + w] &= ~(1 << bit);
      for (w = 0; w < HW; w++) hit[j * HW + w] |= hit[i * HW + w];
      for (w = 0; w < GW; w++) held[j * GW + w] |= held[i * GW + w];
      hit.fill(0, (j + 1) * HW, (i + 1) * HW);
      held.fill(0, (j + 1) * GW, (i + 1) * GW);
      vTried.fill(0, j + 1, i + 1);
      i = j;
      continue;
    }
    vTried[i] = q + 1;
    const cx = vCx[i];
    const col = cx + way.k[q];
    const w = vBefore[i];
    if (w >= 0 && col <= vCol[w]) {
      hit[i * HW + (w >> 5)] |= 1 << (w & 31);
      continue;
    }
    const c = vFirst[i] + q;
    if (!can[c]) can[c] = clear(i, col);
    if (can[c] > 1) {
      const j = can[c] - 3;
      if (j >= 0) held[i * GW + (j >> 5)] |= 1 << (j & 31);
      continue;
    }
    const off = way.off[q];
    const isTop = vTop[i];
    const y = vY[i];
    const from = vWant[i] - 7;
    let foe = -1; // 和前面哪根碰上了
    for (let j = i - 1; j >= 0; j--) {
      if (vWant[j] < from) break; // 再往左的离得太远，碰不上
      const dc = col - vCol[j];
      if (dc > 1 || dc < -1) continue;
      if (isTop === vTop[j]) {
        if (dc) continue;
      } else {
        if (isTop ? y < vY[j] : vY[j] < y) continue; // 一个从下面、一个从上面，中间隔着行，伸不到一起
        if (dc) {
          const a = cx <= vCx[j] ? vCx[j] - cx : cx - vCx[j];
          const b = cx <= vCx[j] ? vOff[j] - off : off - vOff[j];
          const d0 = a * EW0 + b;
          const d1 = a * EW1 + b;
          if (d0 < 0 === d1 < 0 && Math.min(Math.abs(d0), Math.abs(d1)) >= SORTER_FACE_GAP) continue;
        }
      }
      foe = j;
      break;
    }
    if (foe >= 0) {
      hit[i * HW + (foe >> 5)] |= 1 << (foe & 31);
      continue;
    }
    vCol[i] = col;
    vOff[i] = off;
    i++;
  }
  meter.seats += steps * 3;

  const ext = segs.map(() => [1e9, -1e9]);
  let moved = 0;
  for (let i = 0; i < n; i++) {
    const e = ext[seg[V[i]]];
    if (vCol[i] < e[0]) e[0] = vCol[i];
    if (vCol[i] > e[1]) e[1] = vCol[i];
    moved += Math.abs(vCol[i] - vWant[i]);
  }
  // 槽位挪过以后段会变长：再查一遍碰不碰供电、同行同层的两段隔得够不够、半层带有没有盖到手臂
  if (ext.some(([a, b], i) => blocks.some((q) => a <= q.x1 && b >= q.x0 && at[i][0] >= q.y0 && at[i][0] <= q.y1))) return fail(steps * 3, null);
  for (let i = 0; i < segs.length; i++)
    for (let j = 0; j < i; j++) if (at[i][0] === at[j][0] && at[i][1] === at[j][1] && ext[i][0] <= ext[j][1] + gap && ext[j][0] <= ext[i][1] + gap) return fail(steps * 3, null);
  for (let i = 0; i < n; i++) for (const j of half) if ((vTop[i] ? at[j][0] < vY[i] : at[j][0] > vY[i]) && vCol[i] >= ext[j][0] && vCol[i] <= ext[j][1]) return fail(steps * 3, null);
  return {
    ok: true, moved, cols: new Map(V.map((v, i) => [S.raw[v], vCol[i]])),
    at: new Map(segs.map((s, i) => [s.id, at[i]])), ext: new Map(segs.map((s, i) => [s.id, ext[i]])),
  };
}
