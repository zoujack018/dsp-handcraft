// 全球：一块地方最多做多少、阵列怎么分到几条纬度带上。宽多少由外面给的函数算（切块估宽在网页后台，不属于这一层）。

/** 往小取两位（digits 位）有效数字 */
export function roundDown(x, digits = 2) {
  if (!(x > 0)) return 0;
  const unit = 10 ** (Math.floor(Math.log10(x)) - digits + 1);
  return Number((Math.floor(x / unit + 1e-9) * unit).toPrecision(digits));
}
/**
 * 填到上限的几成是多少。页面拖拉杆时自己先算、后台照同一个算，松手以后数不跳。
 * 整成（一成、两成……拉满）取两位有效数字，拉到中间的取三位；per 是阵列一台多少（MW、每分钟几个），取整台
 */
export function rateAt(most, fill, per = 0) {
  if (per > 0) return Math.max(1, Math.round((most / per) * fill)) * per;
  return roundDown(most * fill, Number.isInteger(+(fill * 10).toFixed(6)) ? 2 : 3);
}

/**
 * 产量乘几倍正好铺满。widthOf(k) 是乘 k 倍以后估出来多宽，宽大致跟着 k 走、但每种块至少一份，所以边算边改：
 * 先按比例跳过去，再在放得下的和放不下的中间找。一份都放不下的是 0
 */
export function fillFactor(widthOf, limit, { steps = 14, near = 0.985 } = {}) {
  let lo = 0, hi = Infinity, k = 1;
  for (let i = 0; i < steps; i++) {
    const w = widthOf(k);
    if (w <= limit) {
      lo = Math.max(lo, k);
      if (w >= limit * near) break;
    } else hi = Math.min(hi, k);
    if (hi < 1e-6) return 0;
    const jump = k * (limit / Math.max(w, 1e-9)) * 0.995;
    k = jump > lo && jump < hi ? jump : hi === Infinity ? lo * 1.5 : lo ? (lo + hi) / 2 : hi / 4;
    if (lo && hi - lo < lo * 0.004) break;
  }
  return lo;
}

/**
 * 几样东西一起铺：每样分一样大的地。most 是各样单独铺满能做多少，照 1/n 定比例，再整体放大到正好铺满（合在一起常常比单独省地）
 */
export const evenRates = (most) => most.map((x) => x / most.length);

/**
 * 阵列要 want 台，分到几条纬度带上。caps：[{ band, n 一张图几台, times 一圈能摆几张 }]，宽的带在前、先铺满。
 * 一条带里只有一种图，一样大的贴几次（最多多几台）：零头另出一张小的，会被摆到北边另起一排，行数不够就整颗拼不成（12/27 查出来的）
 */
export function spreadArray(want, caps) {
  const out = [];
  let left = Math.max(0, Math.round(want));
  for (const { band, n, times } of caps) {
    if (!left) break;
    if (!(n > 0 && times > 0)) continue;
    const some = Math.min(times, Math.ceil(left / n)), each = Math.min(n, Math.ceil(left / some));
    out.push({ band, n: each, times: some });
    left = Math.max(0, left - some * each);
  }
  return { sheets: out, left };
}
export const capOf = (caps) => caps.reduce((sum, c) => sum + c.n * c.times, 0);
