// 英文：词典都是「中文原文 → 英文」，生成器、计算器各用哪几份、谁盖谁在这里定。物品、建筑、配方名两页共用。
import names from './names.js';
import template from './template.js';
import app from './app.js';
import engine1 from './engine1.js';
import engine2 from './engine2.js';
import extra, { scoped as generatorScoped } from './extra.js';
import calcDict, { scoped as calcScoped } from './calc.js';
import beaconWords from './beacon.js';

export const meta = { name: 'English', html: 'en', game: 1033, style: 'latin', hint: ['This page is in Chinese.', 'Switch to English', 'Dismiss'] }; // game：游戏 Locale 目录的语言编号；hint：中文入口给浏览器是这种语言的人看的那条提示（页面开头那段脚本的 HINT 抄一份，test/site.test.js 查）
export const generator = { names, dicts: [engine2, engine1, app, template, extra], scoped: generatorScoped }; // 后面的盖前面的
export const calc = { names, dicts: [calcDict], scoped: calcScoped };
export const beacon = { ...beaconWords, names }; // 蓝图里全息信标上的字（web/src/beacon.js）
