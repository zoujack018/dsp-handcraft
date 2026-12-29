// 一张蓝图自己的产量曲线：从空图开工，每种成品每分钟出多少、第几分钟满产。后台（web/src/worker/flow.js、fold.js）照试跑的数算好，页面（右栏「产量」）只管画。
// 试跑交来的是每 15 秒送走几个（rust/crates/flow 的 curve）。一叠四个地出，有的还两分钟一圈地摆，直接画会上下跳，所以取一段的平均。
const BIN = 0.25; // 分
/** 取几分钟的平均：至少一分钟；每分钟不到 120 个的拉长到两分钟；不到 30 个的再拉长，够出 60 个 */
const spanOf = (rate) => Math.max(1, Math.min(2, 120 / rate), 60 / rate);
const LONG_RUN = 100; // 同引擎的 Ramp：往后这么多个（至少两分钟）平均够要的 99% 才算稳住，免得把开工时冲一下当成满产
/** 横轴画到第几分钟：满产后面还留一截，看得出稳住了 */
const AXIS = [10, 15, 20, 30, 45, 60, 90, 120, 180, 240, 360, 600];

/**
 * 一种成品：made 每 15 秒几个，rate 每分钟要几个 → { full 第几分钟满产（没到过的是 null）, pts 每 15 秒一点，从那时起一段平均每分钟出几个 }。
 * 满产是从那时起往后都够的头一刻，不早于第一件出来：慢的成品一段好几分钟，光看平均会早几分钟
 * （12/29 拿 429 种成品和「累计晚了几分钟的量」比：每分 34 个以上的 90% 差在 1 分以内，慢的 77%）
 */
function one(made, rate) {
  const w = Math.ceil(spanOf(rate) / BIN), sum = [0];
  for (const n of made) sum.push(sum.at(-1) + n);
  const first = made.findIndex((n) => n > 0), pts = [];
  for (let i = 0; i + w <= made.length; i++) pts.push(first < 0 || i < first ? 0 : (sum[i + w] - sum[i]) / (w * BIN));
  const span = Math.max(2, Math.ceil(LONG_RUN / rate)) / BIN, need = Math.max(1, rate * span * BIN * 0.99 - 1);
  let from = 0;
  while (from + span <= made.length && sum[from + span] - sum[from] < need) from++;
  return { full: first < 0 || from + span > made.length ? null : Math.max(from, first) * BIN, pts };
}

/**
 * goals 每种成品 { name, rate 每分钟要几个 }，curve 一种一行（先后同 goals），ok 够不够产 → { full 都满产要几分钟（有一种没到就没有）, minutes 横轴到第几分钟, goals: [{ name, rate, full, pts }] }
 * 对不上的、够产却太慢量不满一段的（说不出几分钟）返回 null。pts 量到哪留到哪，画的时候照横轴截（和不加建筑的那张一起画，横轴可能要长一些）。没够产的画到量完为止：有的开头够、二十分钟以后才掉下去
 */
export function yieldCurve(goals, curve, ok = true) {
  if (!curve?.length || curve.length !== goals.length || !goals.every((g) => g.rate > 0) || !curve.every((row) => row.length * BIN >= AXIS[0])) return null;
  const list = goals.map((g, i) => ({ name: g.name, rate: g.rate, ...one(curve[i], g.rate) }));
  const most = Math.min(...list.map((g) => g.pts.length - 1)) * BIN, last = Math.max(...list.map((g) => g.full ?? 0));
  const fits = AXIS.filter((m) => m <= most), end = fits.at(-1), all = list.every((g) => g.full != null);
  if (!end || (ok && !all)) return null;
  const minutes = ok ? fits.find((m) => m >= last * 1.5) ?? (end >= last ? end : AXIS.find((m) => m >= last) ?? end) : end; // 满产那一分钟总在图里
  const keep = (pts) => pts.map((v) => Math.round(v * 10) / 10);
  return { ...(all ? { full: last } : null), minutes, goals: list.map((g) => ({ ...g, pts: keep(g.pts) })) };
}

/** 写给人看的第几分钟：不到一分钟的也写 1 */
export const minuteOf = (full) => Math.max(1, Math.round(full));
