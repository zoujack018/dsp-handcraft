// 繁体中文：不放词典，页面上的简体打包时和运行时都按字形转成繁体（../convert.js），所以页面新加的字不用人管，繁体页自动跟上。
// chars.js 是单字默认（tools/i18n/zh-hant.mjs --table 生成），phrases.js 是一简多繁的字的默认和按词的例外（手写、核对过）。
// 语言包的 generator、calc、beacon 都只带这份数据（{ convert }）：core.js 的 createTranslator 见了 convert 就按字形转，不查词典，也不会「翻不全」。
// 怎么查有没有转错、页面上新出现的字核对过没有：node tools/i18n/status.mjs（README.md）。
import chars from './chars.js';
import { DEFAULTS, PHRASES } from './phrases.js';
import { makeConverter } from '../convert.js';

export const DATA = { chars, defaults: DEFAULTS, phrases: PHRASES };
/** 把一段简体转成繁体（网站的简介、常见问题、游戏机制页、配方表打包时用） */
export const toHant = /* @__PURE__ */ makeConverter(DATA);

export const meta = { name: '繁體中文', html: 'zh-Hant', game: null, style: 'cjk', convert: true, hint: ['此頁是簡體中文。', '切換到繁體中文', '關閉'] }; // game：游戏没有繁体中文；hint 同别的语言（中文入口给浏览器是繁体中文的人看的那条提示）
export const generator = { convert: DATA };
export const calc = { convert: DATA };
export const sphere = { convert: DATA };
export const beacon = { convert: DATA, site: 'https://dspbp.com/zh-hant/' }; // 蓝图里全息信标上的字：web/src/beacon.js 照中文那份转
