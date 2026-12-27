// 上下定位：给定每条通道几行，算出每行工厂、每座站的 y；漂在通道里的配电站能放在哪
import { FOLD_VERTICAL_STEPS } from '../tuning.js';
import { stationEwRatio, stationSpan, STATION_GAP, STATION_GAP_PLS } from '../../gamedata.js';
import { halfWidth, machineStationX } from './common.js';

const STATION_HALF = 3; // 站身 7×7
const MIN_HEIGHT = 7; // 有站时最矮几行

/**
 * heights：每条通道几行。成了返回 { H, base 每条通道的底, cy 每行工厂的中心, stationY, map 原图的 y → 新的 y }；
 * 站放不下返回 { lack: [从第几条, 到第几条] 该加高的通道, need 还差几行, H }。
 * fits(k, y, base)：站 k 的中心放第 y 行时，它压着的那几条通道还排不排得下；不给就只看至少留得出一行（估高度用）。
 * rough：只问放不放得下，站随便放哪（stationY 不能用）
 */
export function vertical(P, heights, fits = null, rough = false) {
  const { rows } = P;
  const base = [];
  const cy = [];
  let y = 0;
  for (const [c, h] of heights.entries()) {
    base.push(y);
    y += h;
    if (c === rows.length) break;
    cy.push(y + rows[c].below);
    y += rows[c].below + rows[c].above + 1;
  }
  const H = P.stations.length ? Math.max(y, MIN_HEIGHT) : y;
  const map = stretch(P, cy, H);

  const windows = [];
  for (const k of P.stations.keys()) {
    const w = stationWindow(P, k, { heights, base, cy, H });
    if (w.lo > w.hi) return { lack: [Math.min(w.from, w.to), Math.max(w.from, w.to)], need: w.lo - w.hi, H };
    windows.push({ ...w, want: Math.min(w.hi, Math.max(w.lo, map(P.stations[k].y))) });
  }
  // 试到哪行才问哪行排不排得下，问过的记着
  const asked = new Map();
  const can = (k, v) => {
    if (!fits) return true;
    const key = k * 10000 + v;
    if (!asked.has(key)) asked.set(key, fits(k, v, base));
    return asked.get(key);
  };
  // 几座站离得太近的，不管通道都放不下，就不用一行行问了
  if (fits && windows.length > 1 && !placeStations(P, windows, () => true, true)) return { lack: [0, rows.length], need: 1, H };
  const stationY = placeStations(P, windows, can, rough);
  if (stationY) return { H, base, cy, map, stationY };
  // 放不下：有一座哪行都不行的，该加高的就是顶住它的那几条
  for (const [k, w] of windows.entries()) {
    let some = false;
    for (let v = Math.ceil(w.lo); v <= w.hi && !some; v++) some = can(k, v);
    if (!some) return { lack: [Math.min(w.from, w.to), Math.max(w.from, w.to)], need: 1, H };
  }
  return { lack: [0, rows.length], need: 1, H };
}

/** 原图的 y → 新图的 y：各行工厂的上下沿对上，中间按比例 */
function stretch(P, cy, H) {
  const edges = (at, height) => [-0.5, ...P.rows.flatMap((r) => [at(r) - r.below - 0.5, at(r) + r.above + 0.5]), height - 0.5];
  const from = edges((r) => r.cy, P.H);
  const to = edges((r) => cy[r.r], H);
  return (v) => {
    let i = 0;
    while (i + 2 < from.length && from[i + 1] < v) i++;
    const d = from[i + 1] - from[i];
    return d ? to[i] + ((v - from[i]) / d) * (to[i + 1] - to[i]) : to[i];
  };
}

/** 站 k 的中心能在哪几行（lo～hi），顶住它下沿、上沿的是哪条通道（from、to）：横着挨得近的工厂、段、配电站原来在它哪边，还在哪边 */
function stationWindow(P, k, { heights, base, cy, H }) {
  const s = P.stations[k];
  const lanes = P.portCount[k] > 9 ? 2 : 0; // 站口用得多，上下各多留两行走带
  const w = { lo: STATION_HALF + lanes, hi: H - 1 - STATION_HALF - lanes, from: 0, to: P.rows.length };
  const above = (v, c) => {
    if (v > w.lo) Object.assign(w, { lo: v, from: c });
  };
  const below = (v, c) => {
    if (v < w.hi) Object.assign(w, { hi: v, to: c });
  };
  for (const r of P.rows) {
    if (!r.machines.some((m) => Math.abs(m.cx - s.x) < machineStationX(m))) continue;
    if (r.cy < s.y) above(cy[r.r] + r.above + 1 + STATION_HALF + lanes, r.r + 1);
    else below(cy[r.r] - r.below - 1 - STATION_HALF - lanes, r.r);
  }
  for (const g of P.segs) {
    if (g.a > s.x + 4 || g.b < s.x - 4) continue;
    const c = g.channel;
    // 站可以伸进这条通道，段在它底下（头上）至少有一行；P.clear 时整条让开
    if (g.y < s.y) above(P.clear ? base[c] + heights[c] + STATION_HALF : base[c] + 1 + STATION_HALF, P.clear ? c + 1 : c);
    else below(P.clear ? base[c] - 1 - STATION_HALF : base[c] + heights[c] - 2 - STATION_HALF, P.clear ? c - 1 : c);
  }
  for (const n of P.nodes) {
    const { stationX, stationY } = P.env.power;
    if (n.row == null || Math.abs(n.x - s.x) > stationX) continue;
    const y = cy[n.row] + n.dy;
    if (n.y < s.y) above(y + stationY + 1, n.row + 1);
    else below(y - stationY - 1, n.row);
  }
  return w;
}

/** 几座站一起挑行：两两离得够远，和原来的位置差得最少。最多试 2 万步。can(k, y)：站 k 能不能放第 y 行；rough：找到一种放法就停 */
function placeStations(P, windows, can, rough = false) {
  const ew = stationEwRatio(P.env.ew);
  const gap = (i, j) => (P.pls[i] && P.pls[j] ? STATION_GAP_PLS : STATION_GAP); // 两座都是行星内物流站时可以近些
  // 站 i 和 j 上下至少差几行
  const apart = P.stations.map((a, i) =>
    P.stations.slice(0, i).map((b, j) => {
      let dy = 0;
      while (stationSpan(a.x - b.x, dy, ew) < gap(i, j)) dy++;
      return dy;
    }),
  );
  let best = null;
  let steps = 0;
  const cur = [];
  const go = (i, sum) => {
    if ((best && (rough || sum >= best.sum)) || ++steps > FOLD_VERTICAL_STEPS) return;
    if (i === windows.length) {
      best = { sum, ys: cur.slice() };
      return;
    }
    const { lo, hi, want } = windows[i];
    const ys = [];
    for (let v = Math.ceil(lo); v <= hi; v++) ys.push(v);
    ys.sort((a, b) => Math.abs(a - want) - Math.abs(b - want));
    for (const v of ys) {
      if (best && sum + Math.abs(v - want) >= best.sum) break; // 后面的更远
      if (cur.some((y, j) => Math.abs(v - y) < apart[i][j]) || !can(i, v)) continue;
      cur.push(v);
      go(i + 1, sum + Math.abs(v - want));
      cur.pop();
    }
  };
  go(0, 0);
  return best?.ys ?? null;
}

/** 漂着的配电站在哪条通道：通道 → [配电站编号]。keep[i] 是假的那座不管 */
export function floaters(P, keep) {
  const m = new Map();
  P.nodes.forEach((n, i) => {
    if (n.row != null || !keep[i]) return;
    let c = 0;
    while (c < P.rows.length && P.rows[c].cy < n.y) c++;
    if (!m.has(c)) m.set(c, []);
    m.get(c).push(i);
  });
  return m;
}

/** 漂着的供电设施 i 在 h 行高的通道 c 里，中心最低、最高能在第几行（从通道底数）；放不下返回 null。感应塔只占 1 格，哪行都行 */
export function floatRange(P, c, h, i) {
  if (!P.env.power.r) return h > 0 ? { lo: 0, hi: h - 1 } : null;
  const { x } = P.nodes[i];
  // 配电站 3×3 上下正对着的工厂（连它要多隔开的那几列）
  const facing = (r) => P.rows[r].machines.filter((m) => m.cx - halfWidth(m) - m.g.powerPad.pad.left <= x + 1 && m.cx + halfWidth(m) + m.g.powerPad.pad.right >= x - 1);
  let lo = 1;
  let hi = h - 2;
  if (c > 0) {
    const near = facing(c - 1);
    if (near.length) lo = Math.max(...near.map((m) => m.g.bodyAbove + m.g.powerPad.pad.above + 2 - P.rows[c - 1].above - 1));
  }
  if (c < P.rows.length) {
    const near = facing(c);
    if (near.length) hi = Math.min(...near.map((m) => h + P.rows[c].below - m.g.bodyBelow - m.g.powerPad.pad.below - 2));
  }
  lo = Math.ceil(lo);
  hi = Math.floor(hi);
  return lo <= hi ? { lo, hi } : null;
}
