// 一圈圈绕着纬线排的阵列（ring.js）用的球面几何，和「每圈排几台、圈和圈隔几行」怎么挑。
//
// 平常的阵列按一条纬度带最窄的格排成一格格的，离极点越近浪费越多；这里每一圈照自己那一行真实的周长算放几台：
// 机器在圈上均匀分布，坐标不是整数格（贴图时照小数原样落地，半格用户实测过，别的小数推断）。
// 位置一律是「第几行（赤道 0，往北为正，一行 0.36°）＋ 经度几弧度」，底座在半径 200.2 m 的球面上。
import { CELL_M, boxGap } from '../gamedata.js';
import { BANDS, ROW_RAD } from '../emit/lat-bands.js';
import { BOXES, boxesOf } from './check.js';

const TAU = 2 * Math.PI;
export const BASE_R = 200.2; // 建筑底座离星球中心几米（同 gamedata.js）
export const PAD_M = 0.02; // 建造盒之间留多少（米）
/** 两座供电设施中心最少隔 3.5 m（PowerTooClose），留 2 厘米 */
const POLE_M = 3.52;
/** 弹射器同图中心最少隔 10.6 m（ejector.js），留 1.5 厘米 */
export const EJECTOR_M = 10.615;

/** 第 row 行（可以是小数）在第几条纬度带 */
export const bandAt = (row) => BANDS.findIndex((b) => row <= b.hi + 0.5);
export const cellsAt = (row) => BANDS[bandAt(row)].cells;
/** 那一行一圈多长（米） */
export const roundM = (row) => TAU * BASE_R * Math.cos(row * ROW_RAD);

/** 一个点的坐标系：o 位置，e 东、n 北、u 上 */
export function frameAt(row, lon) {
  const a = row * ROW_RAD, c = Math.cos(a), s = Math.sin(a), cl = Math.cos(lon), sl = Math.sin(lon);
  return { o: [BASE_R * c * cl, BASE_R * c * sl, BASE_R * s], e: [-sl, cl, 0], n: [-s * cl, -s * sl, c], u: [c * cl, c * sl, s] };
}
export const pointAt = (row, lon, z = 0) => {
  const a = row * ROW_RAD, r = BASE_R + z, c = r * Math.cos(a);
  return [c * Math.cos(lon), c * Math.sin(lon), r * Math.sin(a)];
};
export const far = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
/** 点在坐标系里往东、往北、往上几米 */
export const inFrame = (f, p) => {
  const d = [p[0] - f.o[0], p[1] - f.o[1], p[2] - f.o[2]];
  return [f.e, f.n, f.u].map((a) => a[0] * d[0] + a[1] * d[1] + a[2] * d[2]);
};

/** 一座建筑转好朝向的建造盒，摆到球面上（gamedata.js 的 boxGap 吃这个） */
export function solidAt(itemId, yaw, row, lon) {
  const f = frameAt(row, lon), axes = [f.e, f.n, f.u];
  return boxesOf({ itemId, yaw: [yaw] }).map((b) => {
    const at = [b.x * CELL_M, b.y * CELL_M, ((b.z0 + b.z1) / 2) * CELL_M];
    return { o: [0, 1, 2].map((i) => f.o[i] + f.e[i] * at[0] + f.n[i] * at[1] + f.u[i] * at[2]), axes, half: [b.hx * CELL_M, b.hy * CELL_M, ((b.z1 - b.z0) / 2) * CELL_M] };
  });
}
/** 两组盒最近隔几米（负的是叠在一起） */
export const solidGap = (A, B) => {
  let best = Infinity;
  for (const a of A) for (const b of B) {
    const g = boxGap(a, b);
    if (g < best) best = g;
  }
  return best;
};
/** 一种建筑的盒最远伸到离中心几米（粗筛用） */
export const reachOf = (itemId) => Math.max(...BOXES[itemId].map((b) => Math.hypot(Math.abs(b.x) + b.hx, Math.abs(b.y) + b.hy, b.z1))) * CELL_M;

/**
 * 一种机器在带北（up）、带南（down）各怎么摆，见 ring.js 的 KINDS：members 一串几台（dy 离带最近那台往外几行），yaw 朝向。
 * 返回 clear(那两圈在带的哪边, 两圈的行, 经度差)：两串放得下
 */
function clearOf(kind) {
  const D = kind.apart, P = kind.pole ? POLE_M : 0; // 自己是电线杆的，两座中心还要隔开 3.5 米
  const unit = (side, row, lon) => kind[side].members.map((m) => { const at = row + (side === 'up' ? m.dy : -m.dy); return D ? pointAt(at, lon) : solidAt(kind.id, m.yaw, at, lon); });
  return (sa, ya, sb, yb, dt) => {
    const A = unit(sa, ya, 0), B = unit(sb, yb, dt);
    if (D) return A.every((a) => B.every((b) => far(a, b) >= D));
    if (P && !kind[sa].members.every((m) => kind[sb].members.every((n) => far(pointAt(ya + (sa === 'up' ? m.dy : -m.dy), 0), pointAt(yb + (sb === 'up' ? n.dy : -n.dy), dt)) >= P))) return false;
    return A.every((a) => B.every((b) => solidGap(a, b) >= PAD_M));
  };
}

/** 点 p 离这几个盒的外面几米（盒里是 0） */
export const outside = (p, solid) => Math.min(...solid.map((s) => {
  const v = [p[0] - s.o[0], p[1] - s.o[1], p[2] - s.o[2]];
  return Math.hypot(...s.axes.map((a, i) => Math.max(0, Math.abs(a[0] * v[0] + a[1] * v[1] + a[2] * v[2]) - s.half[i])));
}));
/** 第 y 行的机器和绕着第 row 行走的带子隔得开：纬线在高纬度是弯的，带北那台的两只前角会探过来，所以沿着纬线一段一段量 */
export function laneClear(kind, side, y, row, pad) {
  const solid = solidAt(kind.id, kind[side].members[0].yaw, y, 0), round = BASE_R * Math.cos(row * ROW_RAD), wide = reachOf(kind.id) + 1;
  for (let m = -wide; m <= wide; m += 0.2) if (Math.abs(m / round) < Math.PI && outside(pointAt(row, m / round, 0.2), solid) < pad) return false;
  return true;
}
/** 同一圈两台最少隔几弧度；隔着半圈都放不下是 0。between 给了就是两台正中间还要塞下的那座 { id, row } */
export function leastLon(kind, side, y, between = null) {
  const clear = clearOf(kind), yaw = kind[side].members[0].yaw;
  const ok = (t) => clear(side, y, side, y, t) && (!between || solidGap(solidAt(between.id, 0, between.row, t / 2), solidAt(kind.id, yaw, y, 0)) >= PAD_M);
  let lo = 0, hi = Math.PI;
  if (!ok(hi)) return 0;
  for (let i = 0; i < 22; i++) { const mid = (lo + hi) / 2; if (ok(mid)) hi = mid; else lo = mid; }
  return hi;
}

/**
 * 挑每一圈在哪一行、一份放几台：y0、y1 最南、最北一圈中心的行（带北那一串按离带最近的那台算），k 一圈分成几份一样的。
 * 从南往北一圈一圈加，留着「同样的台数里最靠南的」继续往下试（动态规划）。
 *   相邻两圈台数一样时错开半个间距，能嵌进去靠近些；台数不一样时哪儿都可能对上，按最挤的隔。
 *   圈是成对的：偶数圈在一条带的南边、奇数圈在带的北边，一对中间夹一条带
 *   kind.loose 的（发射井）左右错开也嵌不进去：一圈里爱怎么隔怎么隔，每圈的 lane 是它取料的那条带在第几行
 * 返回 [{ y, m 一份几台, f 错开几个间距（0 或 0.5）, side }]，按总台数从多到少排好的几种
 */
export function ringPlans(kind, y0, y1, k, { drop = 3, keep = 6 } = {}) {
  const clear = clearOf(kind);
  const lonGap = new Map(); // 一圈里两台最少隔几弧度
  const spread = (side) => Math.max(...kind[side].members.map((m) => Math.abs(m.dy)));
  const perRing = (side, y) => {
    const key = `${side}${y.toFixed(1)}`;
    if (!lonGap.has(key)) {
      // 隔得越远越放得下，二分；极点附近隔半圈都放不下就是只能一台
      let lo = 0, hi = Math.PI;
      if (!clear(side, y, side, y, hi)) lonGap.set(key, 0);
      else {
        for (let i = 0; i < 22; i++) { const mid = (lo + hi) / 2; if (clear(side, y, side, y, mid)) hi = mid; else lo = mid; }
        lonGap.set(key, hi);
      }
    }
    const g = lonGap.get(key);
    return g ? Math.floor(Math.floor(TAU / g + 1e-9) / k) : k === 1 ? 1 : 0;
  };
  const rowGap = new Map();
  const least = kind.beltGap; // 带夹在中间那两圈至少隔几行：两边的分拣器都放得下
  const gapOf = (side, y, ma, fa, mb, fb) => {
    const next = side === 'down' ? 'up' : 'down';
    const same = ma === mb && !kind.loose;
    const key = `${side}${y.toFixed(1)},${same ? `${ma},${fa === fb ? 0 : 1}` : `${Math.min(ma, mb)}x`}`;
    if (!rowGap.has(key)) {
      const p = TAU / (Math.max(ma, mb) * k);
      // 台数一样：正对着（或错半个）的几台；不一样：从正对着到错开半个间距都试
      const dts = same ? (fa === fb ? [0, p] : [p / 2, 1.5 * p]) : [0, 0.12, 0.25, 0.37, 0.5].map((x) => x * p);
      if (kind.skew) dts.push(...dts.map((x) => -x)); // 左右不对称的（聚变），往东错和往西错不一样
      const fits = (g) => dts.every((dt) => clear(side, y, next, y + g + (side === 'up' ? spread('up') + spread('down') : 0), dt));
      let lo = 0, hi = 16;
      for (let i = 0; i < 16; i++) { const mid = (lo + hi) / 2; if (fits(mid)) hi = mid; else lo = mid; }
      rowGap.set(key, Math.max(hi, side === 'down' ? least : 0) + (side === 'up' ? spread('up') + spread('down') : 0));
    }
    return rowGap.get(key);
  };
  // 隔一圈的那两圈（同在带南或带北）：台数少、错得开的时候相邻两圈能挨得很近，这时要看隔一圈的撞不撞。按正对着算
  const skipGap = new Map();
  const twoOf = (side, y) => {
    const key = `${side}${y.toFixed(1)}`;
    if (!skipGap.has(key)) {
      let lo = 0, hi = 40;
      for (let i = 0; i < 16; i++) { const mid = (lo + hi) / 2; if (clear(side, y, side, y + mid, 0)) hi = mid; else lo = mid; }
      skipGap.set(key, hi + 1e-3);
    }
    return skipGap.get(key);
  };
  const top = (side) => y1 - (side === 'up' ? spread('up') : 0);
  /** 发射井：带子走在南边那圈够得着的头一行，北边那圈贴着带子排。放不下是 Infinity */
  const laneAt = new Map();
  const acrossLane = (y) => {
    const key = y.toFixed(2);
    if (!laneAt.has(key)) {
      const { near, most, pad } = kind.loose;
      let row = Math.ceil(y + near);
      while (row <= y + most && !laneClear(kind, 'down', y, row, pad)) row++;
      let lo = row + near, hi = row + most;
      if (row > y + most || !laneClear(kind, 'up', hi, row, pad)) laneAt.set(key, { row, y: Infinity });
      else {
        for (let i = 0; i < 14; i++) { const mid = (lo + hi) / 2; if (laneClear(kind, 'up', mid, row, pad)) hi = mid; else lo = mid; }
        laneAt.set(key, { row, y: hi });
      }
    }
    return laneAt.get(key);
  };
  let states = [];
  const first = y0 + spread('down');
  for (let m = perRing('down', first), low = m - drop; m > 0 && m > low; m--) for (const f of kind.loose ? [0] : [0, 0.5]) states.push({ y: first, m, f, n: m, rings: [{ y: first, m, f, side: 'down' }] });
  const done = [];
  while (states.length) {
    const side = states[0].rings.at(-1).side, next = side === 'down' ? 'up' : 'down';
    done.push(...states);
    const by = new Map();
    for (const s of states) {
      // 下一圈在 3 行（嵌着）到 9 行（正对着；发射井最远 15 行）以外：这两处放得下的台数之间都试
      const most = perRing(next, s.y + 3), few = Math.min(most - drop, perRing(next, s.y + (kind.loose ? 15 : 9)));
      for (const m of new Set([s.m, ...Array.from({ length: most - few + 1 }, (_, i) => most - i)])) {
        if (m < 1) continue;
        for (const f of kind.loose ? [0] : [0, 0.5]) {
          const two = s.rings.at(-2);
          const y = Math.max(s.y + gapOf(side, s.y, s.m, s.f, m, f) + 1e-3, two ? two.y + twoOf(next, two.y) : -Infinity, kind.loose && side === 'down' ? acrossLane(s.y).y : -Infinity);
          if (y > top(next) + 1e-9 || m > perRing(next, y)) continue;
          const key = `${m},${f}`;
          (by.get(key) ?? by.set(key, []).get(key)).push({ y, m, f, n: s.n + m, rings: [...s.rings, { y, m, f, side: next }] });
        }
      }
    }
    states = [];
    for (const list of by.values()) {
      list.sort((a, b) => b.n - a.n || a.y - b.y);
      let y = Infinity;
      for (const s of list) if (s.y < y - 1e-3) { states.push(s); y = s.y; }
    }
  }
  done.sort((a, b) => b.n - a.n || a.rings.length - b.rings.length || a.y - b.y);
  const out = [], seen = new Set();
  for (const s of done) {
    const key = s.rings.map((r) => r.m).join();
    if (seen.has(key)) continue;
    seen.add(key);
    // 最北一圈到边界还有空：匀给每一圈，中间松一点
    const slack = Math.max(0, top(s.rings.at(-1).side) - s.y);
    out.push({ n: s.n, slack, rings: s.rings });
    if (out.length >= keep) break;
  }
  return out;
}
