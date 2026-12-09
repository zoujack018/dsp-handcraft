// 字形转换（繁体中文用）：页面上的简体一个字一个字换成繁体，一简多繁的字按词定（词组表先配，配不上的按单字默认）。
// 数据在 zh-hant/：chars.js 单字默认（生成的），phrases.js 一简多繁的字的默认和按词的例外（手写）。标点、数字、拉丁字母原样不动。
// 转换是幂等的：转过的字再转一遍不变（页面上打包时预先转好的字，运行时还会再过一遍）。
const CJK = /[㐀-鿿]/;
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

/** { chars: '简繁简繁…', defaults: { 简: 繁 }（盖在 chars 上）, phrases: { 简体词: 繁体词 } } → 转一段字的函数 */
export function makeConverter({ chars, defaults = {}, phrases = {} }) {
  const map = new Map();
  for (let i = 0; i + 1 < chars.length; i += 2) map.set(chars[i], chars[i + 1]);
  for (const [s, t] of Object.entries(defaults)) map.set(s, t);
  const one = (s) => {
    let out = '';
    for (const c of s) out += map.get(c) ?? c;
    return out;
  };
  // 词组转出来的字再按单字转会变的（「傳舍」的舍、「上游」的游），把转出来的词也记成词组、原样留着，转第二遍才不变
  const words = { ...phrases };
  for (const t of Object.values(phrases)) if (!(t in words) && one(t) !== t) words[t] = t;
  const keys = Object.keys(words).sort((a, b) => b.length - a.length);
  const re = keys.length ? new RegExp(keys.map(escapeRe).join('|'), 'g') : null;
  return (s) => {
    if (typeof s !== 'string' || !CJK.test(s)) return s;
    if (!re) return one(s);
    let out = '';
    let last = 0;
    re.lastIndex = 0;
    for (let m; (m = re.exec(s)); ) {
      out += one(s.slice(last, m.index)) + words[m[0]];
      last = re.lastIndex;
    }
    return out + one(s.slice(last));
  };
}

/** 把一个对象里所有的字串都转一遍（数组、对象逐层，键不动） */
export function convertDeep(v, cv) {
  if (typeof v === 'string') return cv(v);
  if (Array.isArray(v)) return v.map((x) => convertDeep(x, cv));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, convertDeep(x, cv)]));
  return v;
}
