// 蓝图生成器的外语模式：页面搭好以后整页翻过去、之后跟着翻（page.js）。
// 词典不打进页面脚本：每种语言一个语言包（tools/build-web.js 的 genLangEntry，挂在 window.dsphcPacks 上），网站上每种语言的入口只内联自己那一种，
// 嵌进别的网站的那份内联全部。语言在模板开头那段脚本里定（window.dsphcLang）；切换语言是记下选择、去那种语言的入口（没有入口的原地重开）。
import { translatePage } from './page.js';

/** 照 lang 翻这一页；中文或页面没带这种语言的语言包时什么都不做 */
export function startTranslation(lang) {
  const pack = window.dsphcPacks?.[lang];
  if (pack) translatePage(pack);
}
