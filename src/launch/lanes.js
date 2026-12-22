// 一座物流站从几个口各出一条带，接到几条横着的带子上（火力发电厂阵列，一条带运不过来时）。
//
// 口从南到北排：南面 6、7、8 号，东面 9、10、11 号，北面 0、1、2 号；带子也从南到北排，一一对上就不会交叉。西面三个口不用。
//   东面的口平着出去；北面的先往上走到自己那条带的高度再往东（最里面的 0 号离站中心至少 4 格，1、2 号依次再高一格），南面的倒过来。
//   高度对不上的在站东边那几列里竖着挪过去：往上挪的从最北那条起、往下挪的从最南那条起，依次用离站近的列，也不会交叉。
import { STATION_PORT_AT } from '../rules/station.js';

const SOUTH = [6, 7, 8];
const EAST = [9, 10, 11];
const NORTH = [0, 1, 2];
/** 一座站最多出几条 */
export const MAX_LANES = SOUTH.length + EAST.length + NORTH.length;
const CLEAR = 4; // 北面、南面出来的带子横着走时离站中心至少几格（站身半边 3.18，带子 0.18）
const BODY = 3.1832 + 0.183; // 站身半边加带子半径：竖着挪的那几列东西向按格宽让开

/** 从 a 走到 b（同一行或同一列）经过的格，不含 a */
const walk = (a, b) => {
  const n = Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1]);
  const d = [Math.sign(b[0] - a[0]), Math.sign(b[1] - a[1])];
  return Array.from({ length: n }, (_, i) => [a[0] + d[0] * (i + 1), a[1] + d[1] * (i + 1), 0]);
};

/** nE 个东面的口的所有挑法（从南到北） */
const eastSets = [0, 1, 2, 3].map((n) => [0, 1, 2, 3, 4, 5, 6, 7].map((mask) => EAST.filter((_, i) => mask & (1 << i))).filter((l) => l.length === n));

/**
 * ys：几条带的行（从南到北，整数，互不相同，不超过 MAX_LANES 条），low 是图上别的东西最低到哪一行，ew 这一片最窄的格宽。
 * 返回 { sy 站中心放在哪一行, right 竖着挪用到的最东一列（没挪为 null）, lanes: [{ slot, y, bend 折点 }] }，横坐标以站中心为 0；
 * 挑挪的列最少、站不把图撑高、带子最短的
 */
export function stationLanes(ys, low, ew) {
  const K = ys.length;
  if (!K || K > MAX_LANES) return null;
  const x0 = Math.ceil(BODY / ew + 0.01);
  let best = null;
  for (let sy = ys[0] - 6; sy <= ys[K - 1] + 6; sy++) for (let nS = 0; nS <= Math.min(3, K); nS++) for (let nN = 0; nN <= Math.min(3, K - nS); nN++) {
    for (const east of eastSets[K - nS - nN] ?? []) {
      const slots = [...SOUTH.slice(3 - nS), ...east, ...NORTH.slice(0, nN)];
      // 每条：t 要到的行（离站中心），s 出站以后横着走的行
      const list = slots.map((slot, i) => {
        const t = ys[i] - sy;
        const [dx, dy] = STATION_PORT_AT[slot];
        const s = dy === 2 ? Math.max(CLEAR + (1 - dx), t) : dy === -2 ? Math.min(-CLEAR - (1 - dx), t) : dy;
        return { slot, y: ys[i], dx, dy, s, t, x: null };
      });
      let ups = 0;
      let downs = 0;
      for (let i = K - 1; i >= 0; i--) if (list[i].s < list[i].t) list[i].x = x0 + ups++;
      for (const l of list) if (l.s > l.t) l.x = x0 + downs++;
      const cols = Math.max(ups, downs);
      const tall = Math.max(0, sy + 3 - ys[K - 1]) + Math.max(0, low - (sy - 3));
      const len = list.reduce((v, l) => v + Math.abs(l.s - l.dy) + Math.abs(l.t - l.s) - l.dx, 0);
      const cost = cols * 1000 + tall * 50 + len;
      if (!best || cost < best.cost) best = { cost, sy, right: cols ? x0 + cols - 1 : null, list };
    }
  }
  return best && { sy: best.sy, right: best.right, lanes: best.list };
}

/** 一条带从站口（stationLanes 的 lane）走到 x = to：经过的格 [x, y, 0]，纵坐标以站中心为 0 */
export function lanePath(l, to) {
  const pts = [[l.dx, l.dy, 0], [l.dx, l.s, 0], ...(l.x == null ? [] : [[l.x, l.s, 0], [l.x, l.t, 0]]), [to, l.t, 0]];
  const out = [pts[0]];
  for (const p of pts.slice(1)) out.push(...walk(out.at(-1), p));
  return out;
}
