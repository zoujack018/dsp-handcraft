// 当前整组条件的直接采样：保留条件之间的相关性，不用各项概率相乘外推稀有组合。
import { activeRows, featureRowsOk, HOME_BITS, wishActive, wishBits } from './seed-scan.js';
import { HOMES, MASKS, NEAR } from './seed-samples.js';

/** 相同的有效条件共用统计（行星两行的先后不影响结果）。 */
export function probabilityKey(starCount, wish) {
  const rows = activeRows(wish).map((r) => [r.theme || 0, !!r.tidal]).sort((a, b) => a[0] - b[0] || Number(a[1]) - Number(b[1]));
  return JSON.stringify([starCount, wishBits(wish), rows]);
}

/** 只看母星系就加频数。还勾了附近条件时，只数同一批星区里同时满足所有条件的种子。 */
export function estimateProbability(starCount, wish) {
  if (!wishActive(wish)) return null;
  const bits = wishBits(wish), rows = activeRows(wish);
  const home = bits & HOME_BITS, near = bits & ~HOME_BITS;
  const groups = near ? NEAR[starCount] : null;
  if (near && !groups) throw new RangeError('Unsupported star count: ' + starCount);
  let hits = 0, tested = 0;
  for (let i = 0; i < HOMES.length; i++) {
    const [rec, count] = HOMES[i];
    const ids = groups?.[i];
    tested += ids ? ids.length : count;
    if ((rec[0] & home) !== home || !featureRowsOk(rec, rows)) continue;
    if (!ids) hits += count;
    else for (const id of ids) if ((MASKS[id] & near) === near) hits++;
  }
  return probabilityStats(hits, tested);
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

/** 粗略的数：1、1.5、2、3……9 再乘 10 的几次方 */
const rough = (v) => {
  const mag = 10 ** Math.floor(Math.log10(v)), m = v / mag;
  return Number(((m < 1.25 ? 1 : m < 1.75 ? 1.5 : Math.round(m)) * mag).toPrecision(2));
};

/** 概率写成「概率约 20‱」；一个没碰到写「概率不到 4‱」；悬停看抽样多少、区间 */
export function probText(stats, legacy = false) {
  if (!stats) return { text: '', tip: '随便一个种子满足这些条件的概率' };
  // 样本大时区间可能很窄，避免两个端点都舍入成同一个数。
  const permyriad = (p, digits) => Number((10000 * p).toPrecision(digits));
  const digits = permyriad(stats.lower, 2) === permyriad(stats.upper, 2) ? 4 : 2;
  let text;
  if (!stats.hits) {
    const up = 10000 * stats.upper;
    const mag = 10 ** Math.floor(Math.log10(up));
    text = `概率不到 ${Number((Math.ceil(up / mag - 1e-9) * mag).toPrecision(1))}‱`;
  } else {
    const v = 10000 * stats.estimate;
    text = `概率约 ${legacy ? Number(v.toPrecision(stats.hits < 10 ? 1 : 2)) : rough(v)}‱`;
  }
  return { text, tip: `抽样 ${stats.tested} 个，符合 ${stats.hits} 个；约 95% 采样区间 ${permyriad(stats.lower, digits)}–${permyriad(stats.upper, digits)}‱` };
}

/** 只缓存最近的显示结果，切换条件、切换星数都在当前事件内完成。 */
export function createProbabilities({ legacy = false } = {}) {
  const cache = new Map();
  function read(starCount, wish) {
    if (!wishActive(wish)) return { ...probText(null), warn: '' };
    const key = probabilityKey(starCount, wish);
    if (!cache.has(key)) {
      if (cache.size >= 24) cache.delete(cache.keys().next().value);
      const stats = estimateProbability(starCount, wish);
      cache.set(key, { stats, starCount, label: { ...probText(stats, legacy), warn: '' } });
    }
    return cache.get(key).label;
  }

  // 查表的耗时不能代表搜索速度。难度提醒只用同一组条件实际搜完的批次来判断。
  function searched(run, chunk, budget) {
    const entry = cache.get(probabilityKey(run.starCount, run.wish));
    const elapsed = performance.now() - run.t0;
    if (!entry || !run.flushed || elapsed <= 0) return;
    const capacity = run.flushed * chunk * budget / elapsed;
    entry.label.warn = !run.found && chanceWithin(entry.stats.upper, capacity) < 0.5
      ? '很难找：点一次「往后找」多半找不到，放宽一两样试试' : '';
  }
  const history = () => [...cache].map(([key, { starCount, stats }]) => ({ key, starCount, seeds: stats.tested, ...stats }));
  return { read, searched, history };
}
