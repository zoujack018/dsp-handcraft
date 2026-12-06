// 页面上的字都用中文写（源语言），别的语言各一个文件夹，词典按中文原文翻；没翻到的字在那种语言的页面上照旧显示中文。
// 加一种语言：照 en/ 建一个文件夹（index.js 给 meta、generator、calc），在下面三张表里各登记一行；怎么做见 README.md。
// 生成器把登记的语言都打进页面（GENERATOR）；计算器每种语言单独打一份 calc-语言.js（tools/build-web.js 的 calcLangEntry 直接引那种语言的 calc）。
// 页面开头定语言那段脚本（web/index.template.html、web/calc/index.html）和 web/site.js 的 LANGS 也要加上这种语言。
import * as en from './en/index.js';
import * as ja from './ja/index.js';

export const SOURCE = 'zh';
export const META = { en: en.meta, ja: ja.meta }; // { name 语言自己的叫法, html <html lang>, game 游戏 Locale 目录的编号, style 译文怎么收拾（core.js 的 STYLES） }
export const GENERATOR = { en: en.generator, ja: ja.generator };
export const CALC = { en: en.calc, ja: ja.calc };

const withStyle = (lang, d) => (d ? { ...d, style: META[lang].style } : null);
/** 那种语言蓝图生成器 / 量产计算器的词典（交给 translatePage、createTranslator）；中文或没登记的语言是 null */
export const generatorDicts = (lang) => withStyle(lang, GENERATOR[lang]);
export const calcDicts = (lang) => withStyle(lang, CALC[lang]);
