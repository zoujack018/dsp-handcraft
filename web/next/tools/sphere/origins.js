// 出处：有些图案照真东西画的，页面上像博物馆展签那样写出来（用户 2026/12/31 要留着）。
// 一种图案一行，中文 origins-zh.json，英文 origins-en.json，键是图案编号，窄带的前面加 band:（编号会和整球撞），次序一样。繁体照中文转，别的语言看英文。
// work 作品，by 作者、年份、在哪，why 一件查到的事实，url 在哪查到的；took 学了它哪一招、moves 转起来什么样，页面上不写（用户 2026/12/31 嫌长），留着备查
import { LANG } from '../../ui/lang.js';

const zh = /^zh/.test(LANG);
let all = null;
/** 展签用到才下；下不来就不写 */
export const loadOrigins = async () => { try { all = (await (zh ? import('./origins-zh.json', { with: { type: 'json' } }) : import('./origins-en.json', { with: { type: 'json' } }))).default; } catch { all = null; } };
/** 这颗球、这条窄带的出处；没有的是 null。太阳帆、定制的编号会和图案撞，不算 */
export const originOf = (b) => { const key = b && !b.rings && !b.way && (b.band ? 'band:' : '') + b.id; return key && all && Object.hasOwn(all, key) ? all[key] : null; };
