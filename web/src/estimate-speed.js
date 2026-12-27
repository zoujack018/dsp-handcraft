// 预计用时和上报共用的 JS 测速参照。排有带的超时时限另有参照和上下限。
export const ESTIMATE_BENCH_MS = 335.291052;

/** 只把预计用时的乘数档位写进结果。开排时没测过就不写，不能把估时回退用的 1 当作实测。 */
export function withSpeedBand(benchMs, result) {
  if (!Number.isFinite(benchMs) || benchMs <= 0) return result;
  const k = benchMs / ESTIMATE_BENCH_MS;
  const speedBand = k < 0.5 ? '<0.5' : k < 0.75 ? '0.5–0.75' : k < 1 ? '0.75–1' : k < 1.5 ? '1–1.5' : k < 2 ? '1.5–2' : k < 3 ? '2–3' : '≥3';
  return { ...result, speedBand };
}

/** 到了时限才停的那次，用时就是时限，时限又是照测速放宽的：原样报出去能反推出测速毫秒数。只报到 30 秒一档 */
export const coarseMs = (ms) => Math.max(1, Math.round(ms / 30000)) * 30000;
/** 报出去的用时：整条排到时限又改成切块排的（late 是前面排掉的那段，也就是时限），那段照上面取整，后面的照实 */
export const sentMs = (d) => (d?.late > 0 ? d.ms - d.late + coarseMs(d.late) : d?.ms);
