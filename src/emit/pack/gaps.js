// 间距表：右边那块比左边那块高 dy 行时，它最少要往东让几列。装箱时摆放只查这张表，不再看建筑。
import { STATION_GAP, STATION_CLEAR, STATION_EW, STATION_M, powerApart, stationWorstM } from '../../gamedata.js';
import { NEAR_PAD, hasAny } from './outline.js';

/** 表里的「没有牵连」：两块南北错得够开，东西随便放 */
export const FREE = -32768;
const SUBSTATION = 2212;

/** 南北错开 d 行（下标）时东西最少隔几列，按 ok(东西, 南北) 一列一列试出来；末尾的 0（不限）去掉 */
function steps(max, ok) {
  const t = [];
  for (let d = 0; d <= max; d++) {
    let x = 0;
    while (!ok(x, d)) x++;
    t.push(x);
  }
  while (t.length && !t.at(-1)) t.pop();
  return t;
}
/** 配电站不进物流站身外那一圈（gamedata.js 的 STATION_CLEAR、STATION_EW） */
export const RING_STEP = steps(12, (x, d) => !((x <= STATION_CLEAR + 1 && d <= STATION_CLEAR + 1) || (x <= STATION_EW.x + 1 && d <= STATION_EW.y + 1)));
/**
 * 和纬度有关的两张表，一条带算一次。
 *   station 两座物流站的中心：赤道上 ≥ STATION_GAP 格，挪到这条带最靠北的那行也要真有 29 m（独立检查用的同一个 stationWorstM；
 *     实测回归线下东西隔 25 不行、27 能放，game-rules 第 41 条）。按整条带查，比独立检查按正中间那个位置算的严
 *   power 两座供电设施（gamedata.js 的 powerApart），按最窄的格算
 */
const stepsOf = new Map();
function bandSteps(band) {
  if (stepsOf.has(band.key)) return stepsOf.get(band.key);
  const station = steps(40, (x, d) => d < band.bands[0].hi - band.bands[0].lo + 1 ? Math.hypot(x, d) >= STATION_GAP - 1e-9 && stationWorstM(x, d, band.H, band.bands).m >= STATION_M : true);
  const power = new Map();
  for (const a of [2201, SUBSTATION]) for (const b of [2201, SUBSTATION]) power.set(`${a},${b}`, steps(12, (x, d) => powerApart(a, b, x, d, [band.ew, 1])));
  stepsOf.set(band.key, { station, power });
  return stepsOf.get(band.key);
}

/** 比一行算几份活（pack.js 的 STEP_WORK） */
const PER_ROW = 0.5;
/** 层里的数放大这么多倍取成整数再比（整数数组比得快），往保守那头取 */
const FIX = 64;
const NOTHING = 1e8;
const quantize = (l) => ({
  lo: Int32Array.from(l.lo, (v) => (v > 9e5 ? NOTHING : Math.floor(v * FIX + 1e-3))),
  hi: Int32Array.from(l.hi, (v) => (v < -9e5 ? -NOTHING : Math.ceil(v * FIX - 1e-3))),
});

/**
 * 一批轮廓两两的间距表，用到哪对算哪对。get(a, b)[dy + H]：右边那块 b 比左边那块 a 高 dy 行（b.y − a.y）时，
 * b.x − a.x 最少多少（能是负的：b 整个嵌在 a 的凹处里）；没有牵连是 FREE。
 */
export class Gaps {
  constructor(outlines) {
    this.outlines = outlines;
    this.H = outlines[0].band.H;
    this.steps = bandSteps(outlines[0].band);
    this.n = outlines.length;
    this.tables = new Array(this.n * this.n);
    this.work = 0; // 算表做了多少活（pack.js 按活停）
    this.most = 0; // 算过的表里最大的一格：隔得比它远的两份不会碰（pack.js 查接缝时跳过用）
    this.layers = outlines.map((s) => ({
      h: s.h, belt: quantize(s.belt), near: quantize(s.near), body: quantize(s.body), tall: quantize(s.tall), disc: quantize(s.disc),
      hasTall: hasAny(s.tall), hasDisc: hasAny(s.disc),
    }));
  }

  get(a, b) {
    const k = a * this.n + b;
    return this.tables[k] ?? (this.tables[k] = this.make(a, b));
  }

  make(a, b) {
    const t = new Int16Array(2 * this.H + 1).fill(FREE);
    this.byLayers(t, this.layers[a], this.layers[b]);
    this.bySpacing(t, this.outlines[a], this.outlines[b]);
    for (const v of t) if (v > this.most) this.most = v;
    return t;
  }

  /** 层和层比：左边那块每行最右占到哪、右边那块每行最左占到哪，差得最多的那一行说了算 */
  byLayers(t, A, B) {
    const { H } = this;
    // 两块都在 H 行里，错不了更多；上下只会因为盒子伸出外框再牵连 3 行
    const from = Math.max(-H, -(H - A.h), -B.h - 3);
    const to = Math.min(H, H - B.h, A.h + 3);
    const layers = 3 + 2 * (1 + (A.hasDisc && B.hasTall) + (A.hasTall && B.hasDisc) + (A.hasDisc && B.hasDisc)); // 半行的层长一倍
    for (let d = from; d <= to; d++) {
      this.work += Math.ceil(Math.max(0, Math.min(A.h, B.h + d) - Math.max(0, d)) * layers * PER_ROW);
      let m = -1e7;
      m = widest(A.belt.hi, B.belt.lo, d, FIX, m); // 格子中心对格子中心，要隔 1 格
      m = widest(A.belt.hi, B.near.lo, d - NEAR_PAD, 0, m); // near 层的第 0 行在下标 NEAR_PAD
      m = widest(A.near.hi, B.belt.lo, d + NEAR_PAD, 0, m);
      m = widest(A.body.hi, B.body.lo, 2 * d, 0, m);
      if (A.hasDisc && B.hasTall) m = widest(A.disc.hi, B.tall.lo, 2 * d, 0, m);
      if (A.hasTall && B.hasDisc) m = widest(A.tall.hi, B.disc.lo, 2 * d, 0, m);
      if (A.hasDisc && B.hasDisc) m = widest(A.disc.hi, B.disc.lo, 2 * d, 0, m);
      if (m > -1e6) t[d + H] = Math.ceil(m / FIX - 0.02);
    }
  }

  /** 物流站之间、供电设施之间、配电站和物流站之间的距离：一座对一座比 */
  bySpacing(t, V, W) {
    const { H, steps } = this;
    const pair = (p, q, step) => {
      const dx = p.x - q.x;
      const dy = p.y - q.y;
      for (let u = 1 - step.length; u < step.length; u++) {
        const gap = step[Math.abs(u)];
        const d = u + dy;
        if (gap && d >= -H && d <= H && dx + gap > t[d + H]) t[d + H] = dx + gap;
      }
    };
    for (const s of V.stations) {
      for (const z of W.stations) pair(s, z, steps.station);
      for (const q of W.power) if (q.id === SUBSTATION) pair(s, q, RING_STEP);
    }
    for (const p of V.power) {
      for (const q of W.power) pair(p, q, steps.power.get(`${p.id},${q.id}`));
      if (p.id === SUBSTATION) for (const z of W.stations) pair(p, z, RING_STEP);
    }
  }
}

/** 右边那块高 d 行时，各行里（左边那块的右沿 − 右边那块的左沿 + add）最大的，和 m 取大 */
function widest(right, left, d, add, m) {
  const to = Math.min(right.length, left.length + d);
  for (let r = d > 0 ? d : 0; r < to; r++) {
    const v = (right[r] - left[r - d] + add) | 0;
    if (v > m) m = v;
  }
  return m;
}
