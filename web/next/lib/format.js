// 数字的写法，全站一种：千分位用逗号（1,580），小数最多一位（30.5），整数不带 .0
export const num = (v, digits = 1) => {
  const x = Number(v);
  if (!Number.isFinite(x)) return String(v);
  return (+x.toFixed(digits)).toLocaleString('en-US', { maximumFractionDigits: digits });
};
