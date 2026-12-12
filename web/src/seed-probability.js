// 当前整组条件的直接采样：保留条件之间的相关性，不用各项概率相乘外推稀有组合。
import { scanSeed, sampleSeed, wishBits, activeRows } from './seed-scan.js';

/** 相同的有效条件共用统计（行星两行的先后不影响结果）。 */
export function probabilityKey(starCount, wish) {
  const rows = activeRows(wish).map((r) => [r.theme || 0, !!r.tidal]).sort((a, b) => a[0] - b[0] || Number(a[1]) - Number(b[1]));
  return JSON.stringify([starCount, wishBits(wish), rows]);
}

export function sampleMatches(from, count, opts) {
  let hits = 0;
  for (let i = from; i < from + count; i++) if (scanSeed(sampleSeed(i), opts)) hits++;
  return hits;
}

/**
 * 近似 95% 采样区间。非零命中用 Wilson；零命中只给单侧上限 1-0.05^(1/n)，
 * 不把「没采到」当成不可能。固定分散样本不是全种子穷举，区间也不是游戏规则的证明。
 */
export function probabilityStats(hits, tested) {
  if (!Number.isInteger(tested) || !Number.isInteger(hits) || tested < 0 || hits < 0 || hits > tested) throw new RangeError('Invalid sample counts');
  if (!tested) return { hits, tested, estimate: null, lower: 0, upper: 1 };
  const estimate = hits / tested;
  if (!hits) return { hits, tested, estimate, lower: 0, upper: -Math.expm1(Math.log(0.05) / tested) };
  if (hits === tested) return { hits, tested, estimate, lower: Math.exp(Math.log(0.05) / tested), upper: 1 };
  const z2 = 1.959963984540054 ** 2;
  const den = 1 + z2 / tested;
  const center = (estimate + z2 / (2 * tested)) / den;
  const half = Math.sqrt(z2 * (estimate * (1 - estimate) / tested + z2 / (4 * tested * tested))) / den;
  return { hits, tested, estimate, lower: Math.max(0, center - half), upper: Math.min(1, center + half) };
}

/** 独立抽样近似下，检查 count 个种子至少命中一次的概率，稀有事件用 log1p 保精度。 */
export function chanceWithin(probability, count) {
  if (count <= 0 || probability <= 0) return 0;
  if (probability >= 1) return 1;
  return -Math.expm1(count * Math.log1p(-probability));
}

/** 按派发顺序收齐，避免算得快的批次先回来造成临时统计偏差；重复回复不重复计数。 */
export function addProbabilityBatch(p, batch) {
  if (batch.from < p.tested || p.pending.has(batch.from)) return false;
  p.pending.set(batch.from, batch);
  let changed = false;
  while (p.pending.has(p.tested)) {
    const b = p.pending.get(p.tested);
    p.pending.delete(p.tested);
    p.tested += b.count;
    p.hits += b.hits;
    p.cpuMs += b.ms;
    changed = true;
  }
  return changed;
}
