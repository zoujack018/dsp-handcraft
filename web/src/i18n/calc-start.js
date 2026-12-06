// 量产计算器（web/calc）的外语模式：照一种语言的词典把计算器整页翻过去、之后跟着翻（page.js）。
// tools/build-web.js（和发布副本的 web/build.js）给每种语言打一份 calc-语言.js（calcLangEntry：只带那种语言的词典），放在计算器旁边，选了外语时 calc.js 搭好页面后才载入；中文时不载入。
import { translatePage } from './page.js';

/** dicts：那种语言 calc 那份词典（带 style）；没有（中文、没登记的语言）就只把「翻好之前先不显示」撤掉 */
export function startCalc(dicts) {
  if (typeof document === 'undefined') return;
  try {
    if (dicts) {
      translatePage(dicts);
      dispatchEvent(new Event('resize')); // 页面是按中文量的宽度（清单要不要改成一块一块、下拉往哪边展开），按译文重量一次
    }
  } finally {
    document.documentElement.classList.remove('i18n-wait');
  }
}
