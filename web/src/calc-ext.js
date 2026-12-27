// 量产计算器的外部供应弹窗：和蓝图生成器同一份依赖图和右边那一列卡（ext-graph.js）。tools/build-web.js 把这个文件打成计算器旁边的 calc-ext.js
// （普通脚本，双击打开的网页也能载入），挂在 window.dsphcExtGraph 上给 calc.js 用。
// 打开页面记一条（telemetry.js 的 trackOpen）也搭这一份，挂在 window.dsphcTrackOpen 上，用计算器自己的 session 和发送；怎么进来的在这里就读好（calc.js 一开头就存设置）。
// 右上角「分享」的短码编解码（share-code.js）也搭这一份，挂在 window.dsphcShareCode 上。
// ITEM_TYPES：游戏物品 ID → 物品类型（卡片左边的类别色），打包时从 data/Vanilla.json 填进来
/* global ITEM_TYPES */
import { createExtGraph, renderSide } from './ext-graph.js';
import { encodeShare, decodeShare } from './share-code.js';
import { entryNow } from './entry.js';
import { trackOpen } from './telemetry.js';

window.dsphcExtGraph = { createExtGraph, renderSide, itemTypes: ITEM_TYPES };
window.dsphcShareCode = { encodeShare, decodeShare };
const came = entryNow();
window.dsphcTrackOpen = (page, version, o) => trackOpen(page, version, { came, ...o });
