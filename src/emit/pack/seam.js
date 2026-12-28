// 隔着一条分界线的两份块：南边那条带里的 a、北边那条带里的 b，最少要错开多少经度。
//
// 两条带一格的宽不一样，东西向用经度说话：一圈分成两边格数的最小公倍数份，南边一格 US 份、北边一格 UN 份（800 | 600 是 3 和 4，一圈 2400 份）。
import { powerApart, STATION_CLEAR, STATION_EW, STATION_M } from '../../gamedata.js';
import { HALF_PAD, NEAR_PAD } from './outline.js';

const SUBSTATION = 2212;
const R = 200.2;
const ROW_RAD = (2 * Math.PI) / 1000;
const EMPTY = 9e5;
const gcd = (a, b) => (b ? gcd(b, a % b) : a);

/** S、N 是南、北两条带（bands.js）。返回 { US, UN, circle 一圈几份, apart, Walls } */
export function seamOf(S, N) {
  const circle = (S.cells * N.cells) / gcd(S.cells, N.cells);
  const [US, UN] = [circle / S.cells, circle / N.cells];
  const unitRad = (2 * Math.PI) / circle;
  const [top, base] = [S.bands[0].hi, N.bands[0].lo]; // 挨着线的两行是从赤道数第几行

  /** 两座站：南边离线 s 行（挨线那行是 0）、北边第 n 行，经度最少差几份才有 29 m */
  const stationStep = Array.from({ length: S.H }, (_, s) => Array.from({ length: N.H }, (_, n) => {
    const [a, b] = [(top - s) * ROW_RAD, (base + n) * ROW_RAD];
    // 弦长² = R²·(2 − 2(sin a sin b + cos a cos b cos Δ))
    const cos = (1 - (STATION_M + 0.02) ** 2 / (2 * R * R) - Math.sin(a) * Math.sin(b)) / (Math.cos(a) * Math.cos(b));
    return cos >= 1 ? 0 : Math.ceil(Math.acos(cos) / unitRad);
  }));
  /** 别的两座（供电设施之间、配电站和站）南北隔 d 行时东西最少几格，折成经度份数：按两条带里窄的那种格，往多里取 */
  const inUnits = (cells) => Math.ceil((cells * US * S.ew) / Math.min(S.ew, N.ew));
  const stepOf = (ok) => Array.from({ length: 12 }, (_, d) => {
    let x = 0;
    while (!ok(x, d)) x++;
    return x ? inUnits(x) + 1 : 0;
  });
  const powerStep = new Map();
  for (const a of [2201, SUBSTATION]) for (const b of [2201, SUBSTATION]) powerStep.set(`${a},${b}`, stepOf((x, d) => powerApart(a, b, x, d, [S.ew, 1])));
  const ringStep = stepOf((x, d) => !((x <= STATION_CLEAR + 1 && d <= STATION_CLEAR + 1) || (x <= STATION_EW.x + 1 && d <= STATION_EW.y + 1)));

  /** 南边的 a（第 ya 行）和北边的 b（第 yb 行）：[b 在右边时、b 在左边时] 左下角的经度最少差几份，没有牵连是 −Infinity */
  function apart(a, ya, b, yb) {
    let right = -Infinity;
    let left = -Infinity;
    const d = S.H - ya + yb; // b 的第 0 行比 a 的第 0 行高几行
    const layers = (A, B, shift, add) => {
      for (let r = Math.max(0, shift); r < Math.min(A.lo.length, B.lo.length + shift); r++) {
        const q = r - shift;
        if (A.lo[r] > EMPTY || B.lo[q] > EMPTY) continue;
        right = Math.max(right, US * A.hi[r] - UN * B.lo[q] + add);
        left = Math.max(left, UN * B.hi[q] - US * A.lo[r] + add);
      }
    };
    layers(a.belt, b.belt, d, UN);
    layers(a.belt, b.near, d - NEAR_PAD, 0);
    layers(a.near, b.belt, d + NEAR_PAD, 0);
    layers(a.body, b.body, 2 * d, 0);
    layers(a.disc, b.tall, 2 * d, 0);
    layers(a.tall, b.disc, 2 * d, 0);
    layers(a.disc, b.disc, 2 * d, 0);
    const pair = (p, q, gap) => {
      if (!gap) return;
      right = Math.max(right, US * p.x - UN * q.x + gap);
      left = Math.max(left, UN * q.x - US * p.x + gap);
    };
    const rowsUnder = (p) => S.H - 1 - ya - p.y;
    for (const s of a.stations) {
      for (const z of b.stations) pair(s, z, stationStep[rowsUnder(s)][yb + z.y]);
      for (const q of b.power) if (q.id === SUBSTATION) pair(s, q, ringStep[rowsUnder(s) + 1 + yb + q.y]);
    }
    for (const p of a.power) {
      for (const q of b.power) pair(p, q, powerStep.get(`${p.id},${q.id}`)[rowsUnder(p) + 1 + yb + q.y]);
      if (p.id === SUBSTATION) for (const z of b.stations) pair(p, z, ringStep[rowsUnder(p) + 1 + yb + z.y]);
    }
    return [right, left];
  }

  /** 南边摆好的块挡住北边的哪几段。at(北边的轮廓, 第几行) → { from, to }：左边放在 (from, to) 里的都撞。round：绕一圈首尾碰头的也算上 */
  class Walls {
    constructor(placed, round = false) {
      this.placed = placed;
      this.turns = round ? [-circle, 0, circle] : [0];
      this.most = placed.length * this.turns.length;
      this.memo = new Map();
    }

    at(v, y) {
      if (!this.memo.has(v)) this.memo.set(v, []);
      const rows = this.memo.get(v);
      return rows[y] ?? (rows[y] = this.make(v, y));
    }

    make(v, y) {
      const from = [];
      const to = [];
      for (const a of this.placed) {
        const [right, left] = apart(a.v, a.y, v, y);
        if (right === -Infinity || left === -Infinity) continue;
        for (const turn of this.turns) {
          // 北边那块在右边：UN·x ≥ US·a.x + right；在左边：US·a.x ≥ UN·x + left
          const lo = Math.floor((US * a.x + turn - left) / UN);
          const hi = Math.ceil((US * a.x + turn + right) / UN);
          if (hi > lo) {
            from.push(lo);
            to.push(hi);
          }
        }
      }
      return { from, to };
    }
  }
  return { US, UN, circle, apart, Walls };
}
