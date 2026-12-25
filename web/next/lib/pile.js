// 「物流站叠几层」（运输站集装物流）现在是几：全站那份（dsphc-tech）4.6.4 才开始记它，旧版页面改了只存自己那份，
// 所以要比一比谁改在后头。生成器（state.js）和计算器用同一个，不然一边改一下科技就把它写回去，图按叠 4 层出、游戏里供料不够
const OK = ['1', '2', '3', '4'];
/** 认得出的给 '1'～'4'，别的 null */
export const pileOf = (o) => (OK.includes(String(o?.pile)) ? String(o.pile) : null);

const read = (key) => {
  try {
    const o = JSON.parse(localStorage.getItem(key));
    return o && typeof o === 'object' ? o : null;
  } catch {
    return null;
  }
};
const parse = (raw) => {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
};
/**
 * → { pile, late }；都没记过 pile 是 null。late：旧版改在后头（新版还没存过，或者存过以后旧版那份的叠几层变了），全站那份要跟着改。
 * 新版存的那份里 old 是存时旧版的原文；那时旧版还没有这项的，旧版自己补上的默认 4 不算改过
 */
export function pileNow() {
  const gen = read('dsphc-gen-next'), old = pileOf(read('dsp-handcraft:settings'));
  const late = old != null && (!gen || old !== (pileOf(parse(gen.old)) ?? '4'));
  return { pile: late ? old : pileOf(read('dsphc-tech')) ?? pileOf(gen) ?? old, late };
}
