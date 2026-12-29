// 数字的写法，全站一种：千分位用逗号（1,580），小数最多一位（30.5），整数不带 .0
export const num = (v, digits = 1) => {
  const x = Number(v);
  if (!Number.isFinite(x)) return String(v);
  return (+x.toFixed(digits)).toLocaleString('en-US', { maximumFractionDigits: digits });
};

// 小数逗号页也要读得回本站写出的数（1,200.5、12.345）：单个点总是小数点，逗号后正好三位的是千分位。
export function readAmount(text, lang) {
  const s = text.replace(/\s/g, '');
  if (/^(fr|de|es|pt|ru|pl|tr)$/.test(lang)) {
    if (/^[1-9]\d{0,2}(?:(?:,\d{3})+|(?:\.\d{3}){2,})$/.test(s)) return Number(s.replace(/[.,]/g, ''));
    if (/^(?:\d*|\d{1,3}(?:\.\d{3})+),\d*$/.test(s)) return Number(s.replace(/\./g, '').replace(',', '.'));
  }
  return Number(s.replace(/,/g, ''));
}

// 只给会显示成零的正产量多写几位。
export function rateText(v, digits = 1) {
  const text = num(v, digits);
  if (!(v > 0) || text !== '0') return text;
  const small = num(v, 6);
  return small === '0' ? '<0.000001' : small;
}

// 每分钟的目标和分享短码用同一精度，台数也照这个数算。
export const rate3 = (v) => Number(v.toFixed(3));
