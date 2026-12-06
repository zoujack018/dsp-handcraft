// 日文：词典都是「中文原文 → 日文」，生成器、计算器各用哪几份、谁盖谁同英文那份（en/index.js）。物品、建筑、配方名照游戏的官方日文名（names.js）。
// 用词照 glossary.md。
import names from './names.js';
import template from './template.js';
import app from './app.js';
import engine1 from './engine1.js';
import engine2 from './engine2.js';
import extra, { scoped as generatorScoped } from './extra.js';
import calcDict, { scoped as calcScoped } from './calc.js';

export const meta = { name: '日本語', html: 'ja', game: 1041, style: 'ja' };
export const generator = { names, dicts: [engine2, engine1, app, template, extra], scoped: generatorScoped }; // 后面的盖前面的
export const calc = { names, dicts: [calcDict], scoped: calcScoped };
