// 蓝图生成器的外语模式：页面搭好以后整页翻过去、之后跟着翻（page.js），词典是 langs.js 登记的那种语言的。
// 语言在模板开头那段脚本里定（window.dsphcLang）；切换语言是记下选择、重新打开页面。
import { translatePage } from './page.js';
import { generatorDicts } from './langs.js';

/** 照 lang 翻这一页；中文或没登记的语言什么都不做 */
export function startTranslation(lang) {
  const dicts = generatorDicts(lang);
  if (dicts) translatePage(dicts);
}
