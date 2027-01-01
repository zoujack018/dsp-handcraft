// 图案的分：照出现次数算，平均该有几次收藏，它实际有几次。100 是平平常常，200 是比平常受欢迎一倍。
// 网页照它决定谁多出一点，看板照它排名、列「建议下架」，同一份算法，所以不引别的文件。为什么这么算、怎么试的见 docs/sphere.md「排名和出图」

/** 出现得少的先当平常的看：每一种垫 4 次收藏。新图案从 100 分起，出现多了才拉开 */
const PAD = 4;
/** 出现机会按分的平方拉开，最多是平常的 4 倍，最少四分之一：好的多出，别的也都轮得到 */
const MOST = 4;
/** 建议下架：九成把握不到平常的一半 */
const POOR = 0.5, SURE = 0.9;

/** 照 of(x) 分组，次序照头一次碰到的。Map.groupBy 要 Chrome 117、Safari 17.4 才有，Win7 上最后一版 Chrome 是 109 */
export function grouped(list, of) { const by = new Map(); for (const x of list) { const k = of(x); if (by.has(k)) by.get(k).push(x); else by.set(k, [x]); } return by; }
const groupOf = (key) => key.slice(0, key.indexOf(':'));
/** 平常的一种，出现一次有几成被收藏。出现得特别多的按中间那种的次数算，不然好的出得多，「平常」会越抬越高 */
function usual(list) {
  const mid = list.map(([, n]) => n).sort((a, b) => a - b)[list.length >> 1];
  let likes = 0, shown = 0;
  for (const [k, n] of list) { likes += k * Math.min(1, mid / n); shown += Math.min(n, mid); }
  return shown ? likes / shown : 0;
}
/** 真实水平不到平常的 POOR 倍，有几成把握（照收藏次数是泊松分布算） */
function doubt(likes, due) {
  const x = POOR * (due + PAD);
  let term = Math.exp(-x), sum = 0;
  for (let j = 0; j < likes + PAD; j++) { sum += term; term *= x / (j + 1); }
  return 1 - sum;
}

/**
 * counts、shown 是 { 'ball:gogh': 收藏几次, … }、{ 'ball:gogh': 出现几次, … }，keys 是要算哪些。整球、窄带、太阳帆各和自己那一类比。
 * 回 Map：{ likes 收藏几次, shown 出现几次, due 照出现次数平均该有几次收藏, score 分, poor 建议下架 }
 */
export function scoresOf({ counts = {}, shown = {} }, keys) {
  const rate = {}, all = new Map(), row = (key) => [counts[key] ?? 0, shown[key] ?? 0];
  for (const [group, list] of grouped(keys, groupOf)) rate[group] = usual(list.map(row).filter(([, n]) => n > 0));
  for (const key of keys) {
    const [likes, n] = row(key), due = n * rate[groupOf(key)];
    all.set(key, { likes, shown: n, due, score: Math.round((100 * (likes + PAD)) / (due + PAD)), poor: doubt(likes, due) >= SURE });
  }
  return all;
}

/** 分 → 出现机会是平常的几倍 */
export const weightOf = (score) => Math.min(MOST, Math.max(1 / MOST, (score / 100) ** 2));
