// 厂房约占已用地面的四成。待喷的料越多、每种料摊到的工厂越少，直带越难摊薄。
// 只折算厂房这部分，最多折掉一半。研究站按落地的叠数算。
export function sprayTarget(calc, target) {
  const items = calc.spray?.items?.length;
  if (!items || target <= 0) return target;
  const machines = calc.units.reduce((n, u) => n + u.count, 0);
  return target * Math.max(0.8, 1 - 0.4 * items / (machines + items));
}
