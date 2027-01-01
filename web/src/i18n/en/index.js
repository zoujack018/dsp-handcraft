// 英文：词典都是「中文原文 → 英文」，生成器、计算器各用哪几份、谁盖谁在这里定。物品、建筑、配方名两页共用。
import names from './names.js';
import template from './template.js';
import app from './app.js';
import engine1 from './engine1.js';
import engine2 from './engine2.js';
import extra, { scoped as generatorScoped } from './extra.js';
import calcDict, { scoped as calcScoped } from './calc.js';
import beaconWords from './beacon.js';
import nextDict, { scoped as nextScoped } from './next.js';
import sphereDict, { scoped as sphereScoped } from './sphere.js';

export const meta = { name: 'English', html: 'en', game: 1033, style: 'latin', hint: ['This page is in Chinese.', 'Switch to English', 'Dismiss'] }; // game：游戏 Locale 目录的语言编号；hint：中文入口给浏览器是这种语言的人看的那条提示（页面开头那段脚本的 HINT 抄一份，test/site.test.js 查）
export const generator = { names, dicts: [engine2, engine1, app, template, extra], scoped: generatorScoped }; // 后面的盖前面的
export const calc = { names, dicts: [calcDict], scoped: calcScoped };
export const beacon = { ...beaconWords, names }; // 蓝图里全息信标上的字（web/src/beacon.js）
// 新版前端（web/next）：五个工具一份，生成器、计算器的词典都带上，next.js 盖在最上面。
// 标成 pure：旧版的计算器、生成器语言包也引这个文件，用不到 next 时打包就整份丢掉（不标的话展开 [...] 算副作用，新版词典和生成器那几份词典会被一起打进旧计算器的语言包，17 KB → 101 KB）
export const next = /* @__PURE__ */ (() => ({ names, dicts: [calcDict, engine2, engine1, app, template, extra, nextDict], scoped: [...nextScoped, ...calcScoped, ...generatorScoped] }))();
// 球体蓝图生成器自己的一份（web/next/tools/sphere/words.js 叠在 next 上面）：单独一份就翻得全整页
export const sphere = /* @__PURE__ */ (() => ({ names: {}, dicts: [sphereDict], scoped: sphereScoped }))();
