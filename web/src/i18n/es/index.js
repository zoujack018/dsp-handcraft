// 西班牙文：词典都是「中文原文 → 西班牙文」，生成器、计算器各用哪几份、谁盖谁同英文那份（en/index.js）。物品、建筑、配方名照游戏的官方西班牙文名（names.js）。
// 用词照 glossary.md。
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

// hint：浏览器没有中文时页面开头那条提示的三句（这页是中文、换成西班牙文的按钮、关掉）
export const meta = { name: 'Español', html: 'es', game: 3082, style: 'latin', hint: ['Esta página está en chino.', 'Cambiar a español', 'Cerrar'] };
export const generator = { names, dicts: [engine2, engine1, app, template, extra], scoped: generatorScoped }; // 后面的盖前面的
export const calc = { names, dicts: [calcDict], scoped: calcScoped };
export const beacon = { ...beaconWords, names }; // 蓝图里全息信标上的字（web/src/beacon.js）
// 新版前端（web/next）：接法同英文那份（en/index.js 的 next）
export const next = /* @__PURE__ */ (() => ({ names, dicts: [calcDict, engine2, engine1, app, template, extra, nextDict], scoped: [...nextScoped, ...calcScoped, ...generatorScoped] }))();
// 球体蓝图生成器自己的一份（web/next/tools/sphere/words.js 叠在 next 上面）：单独一份就翻得全整页
export const sphere = /* @__PURE__ */ (() => ({ names: {}, dicts: [sphereDict], scoped: sphereScoped }))();
