// 页面上的字都用中文写（源语言），别的语言各一个文件夹（语言包），词典按中文原文翻；没翻到的字在那种语言的页面上照旧显示中文。
// 加一种语言：照 en/ 建一个文件夹（index.js 给 meta、generator、calc、beacon），在下面 PACKS 里登记；怎么做见 README.md。
// 这张表给 Node 这边用（工具、测试）：页面不引它。生成器每种语言打一份语言包、只内联进那种语言的入口（tools/build-web.js 的 genLangEntry），
// 计算器每种语言打一份 calc-语言.js（calcLangEntry）。页面开头定语言那段脚本（web/index.template.html、web/calc/index.html）和 web/site.js 的 LANGS 也要加上这种语言。
import * as en from './en/index.js';
import * as fr from './fr/index.js';
import * as de from './de/index.js';
import * as ja from './ja/index.js';
import * as ko from './ko/index.js';
import * as es from './es/index.js';
import * as ru from './ru/index.js';
import * as zhHant from './zh-hant/index.js';

export const PACKS = { 'zh-hant': zhHant, en, fr, de, ja, ko, es, ru }; // 顺序同语言菜单（web/site.js 的 LANGS）
const each = (k) => Object.fromEntries(Object.entries(PACKS).map(([l, p]) => [l, p[k]]));

export const SOURCE = 'zh';
// 还在跟着页面补翻译的语言（用户 2026/12/06：别的语言封存，开发时页面改了不补；封存的语言翻不全的整段显示英文，见 tools/build-web.js 的语言包）
export const MAINTAINED = ['en'];
// 按字形自动转的语言（繁体中文）：不查词典、不用补，也不拿英文兜底；status.mjs 查的是字表核对过没有（tools/i18n/zh-hant.mjs）
export const AUTO = Object.keys(PACKS).filter((l) => PACKS[l].meta.convert);
export const META = each('meta'); // { name 语言自己的叫法, html <html lang>, game 游戏 Locale 目录的编号, style 译文怎么收拾（core.js 的 STYLES）, hint 中文入口的那条提示 }
export const GENERATOR = each('generator');
export const CALC = each('calc');
export const BEACON = each('beacon'); // 蓝图里全息信标上的字（web/src/beacon.js）
// 新版前端（web/next）的词典：每种语言有自己的一份（index.js 的 next），缺的由英文兜底（tools/build-next.mjs）；没有的拿那两页的词典拼一份
// 繁体中文按字形转（generator 里是 convert，没有词典），照它的用
const nextOf = (p) => p.next ?? (!p.generator?.dicts ? p.generator ?? null : { names: p.generator.names, dicts: [...(p.calc?.dicts ?? []), ...p.generator.dicts], scoped: [...(p.calc?.scoped ?? []), ...(p.generator.scoped ?? [])] });
export const NEXT = Object.fromEntries(Object.entries(PACKS).map(([l, p]) => [l, nextOf(p)]));

export const SPHERE = each('sphere'); // 球体蓝图生成器自己的词典（<语言>/sphere.js）

const withStyle = (lang, d) => (d ? { ...d, style: META[lang].style } : null); // 中文、没登记的语言是 null
/** 那种语言蓝图生成器 / 量产计算器的词典（交给 translatePage、createTranslator）；中文或没登记的语言是 null */
export const generatorDicts = (lang) => withStyle(lang, GENERATOR[lang]);
export const calcDicts = (lang) => withStyle(lang, CALC[lang]);
export const nextDicts = (lang) => withStyle(lang, NEXT[lang]);
export const sphereDicts = (lang) => withStyle(lang, SPHERE[lang]);
