// 星名、行星类型名用哪种语言（同旧版 seed-app.js 的 starName）：中文、繁体页用中文（繁体由整页翻按字形转），别的语言用游戏的英文名
// （整页翻不碰拉丁字母）。打包时各语言的入口在 Node 里画，view.js 先 setNameLang 定这一页用哪种
import { themeName } from '../../../../src/seed/index.js';
import { LANG } from '../../ui/lang.js';

let nameLang = LANG;
export const setNameLang = (l) => { nameLang = l; };
export const starName = (s) => (/^zh/.test(nameLang) ? s.nameZh : s.nameEn) || s.nameEn || s.nameZh;
/** 行星的类型名（熔岩、冰巨星…） */
export const tn = (id) => themeName(id, /^zh/.test(nameLang) ? 'zh' : 'en');
