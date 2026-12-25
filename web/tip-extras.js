// 游戏资料里表格的配图和采集器小计算器，旧版（web/site.js）和新版（web/next/tools/tips）共用。
// 表上可以多写这几样。前三样和 rows 一行对一行（分组行写 null），中英两边写一样的：
//   pics      每行一张图，web/dist/img/<名>.webp（游戏里的图标，80×80 或 160×160）
//   rowItems  行名不是物品名时，名字前放哪个物品的图标（物品编号）
//   cellItems 这一行第二格里「、」（英文逗号）隔开的每样东西各放哪个物品的图标（物品编号）
//   noIcons   写 true：行名碰巧是物品名（面板上的开关「轨道采集器」），整张表都不放图标，免得只有一行有
import VANILLA from '../data/Vanilla.json' with { type: 'json' };

const BY_ID = new Map(VANILLA.items.map((x) => [x.ID, x]));
/** 物品编号 → 数据表里的物品（Name 中文名、IconName 图标文件名）；编号写错直接报错 */
export const itemById = (id) => {
  const x = BY_ID.get(id);
  if (!x) throw new Error(`没有编号 ${id} 的物品`);
  return x;
};
export const PIC_SIZE = 72;
export const picHtml = (name, root) => `<img class="pic" src="${root}img/${name}.webp" alt="" width="${PIC_SIZE}" height="${PIC_SIZE}" loading="lazy" decoding="async">`;
/** 把「钢材、钛合金」拆成一样一样的，分隔号留着（页面上看不见，复制、读屏还在） */
export const splitItems = (cell) => cell.split(/(、|, )/);
/** 格子里每样东西前面放图标：iconFor(物品编号) 出图标，word 写字 */
export const itemsHtml = (cell, ids, iconFor, word) => {
  const parts = splitItems(cell);
  if ((parts.length + 1) / 2 !== ids.length) throw new Error(`「${cell}」有 ${(parts.length + 1) / 2} 样东西，图标写了 ${ids.length} 个`);
  return `<span class="its">${parts.map((s, i) => (i % 2 ? `<span class="sep">${s}</span>` : `<span class="it">${iconFor(ids[i / 2])}${word(s)}</span>`)).join('')}</span>`;
};

export { COLLECTOR, collectorRate, collectorHtml, wireCollector } from './tip-collector.js';

/** 旧版页面的样式（新版的在 web/next/tools/tips/page.css） */
export const EXTRA_CSS = `
article .pic { display: block; width: ${PIC_SIZE}px; height: ${PIC_SIZE}px; object-fit: contain; }
.kvl.tx.pics { grid-template-columns: ${PIC_SIZE}px max-content 1fr; column-gap: 14px; }
.kvl.pics li { align-items: start; padding: 8px 0; }
.kvl.pics .pic { grid-column: 1; grid-row: 1 / span 4; align-self: center; }
.kvl.tx.pics .nm { grid-column: 2 / -1; }
.kvl.tx.pics small { margin-left: 0; line-height: 22px; }
.kvl.tx.quiet.pics, :lang(en) .kvl.tx.quiet.pics { grid-template-columns: ${PIC_SIZE}px minmax(0, 1fr); column-gap: 14px; }
.kvl.tx.quiet.pics :is(.nm, b) { grid-column: 2; }
.its { display: flex; flex-wrap: wrap; gap: 2px 16px; }
.its .it { white-space: nowrap; }
.its .sep { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
.kvl.tx.its-t { grid-template-columns: 1fr; }
.kvl.its-t small { display: none; }
.kvl.its-t b { margin-left: 24px; }
.kvl.tx.quiet.its-t { grid-template-columns: fit-content(42%) minmax(0, 1fr); }
.kvl.tx.quiet.its-t b { margin-left: 0; }
@media (max-width: 480px) { .kvl.tx.quiet.its-t { grid-template-columns: fit-content(36%) minmax(0, 1fr); column-gap: 12px; } .kvl.tx.quiet.its-t .nm { min-width: 0; } .its .it { white-space: normal; } }
.ccalc { max-width: 560px; margin: 4px 0 18px; padding: 14px 16px 16px; background: var(--surface); border: 1px solid var(--line-2); font-size: 14px; }
article .ccalc .cc-t { margin: 0 0 10px; color: var(--text); font-weight: 500; }
.cc-k { display: inline-flex; border: 1px solid var(--line-3); }
.cc-k button { height: 32px; padding: 0 14px; border: 0; background: none; color: var(--text-2); font: inherit; cursor: pointer; }
.cc-k button + button { border-left: 1px solid var(--line-3); }
.cc-k button[aria-pressed="true"] { background: var(--text); color: var(--bg); }
.cc-k button:focus-visible, .ccalc input:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.cc-h { margin-top: 6px; color: var(--text-3); font-size: 12px; line-height: 20px; text-align: right; }
.cc-row, .cc-l { display: grid; grid-template-columns: 5em minmax(60px, 1fr) auto 5em; align-items: center; gap: 12px; min-height: 40px; }
.cc-row[hidden] { display: none; }
.cc-n { color: var(--text); }
.cc-row input[type="range"] { width: 100%; margin: 0; accent-color: var(--text-2); }
.cc-v { color: var(--text-3); white-space: nowrap; }
.ccalc input[type="number"] { width: 88px; height: 32px; padding: 0 8px; border: 1px solid var(--line-3); border-radius: 0; background: var(--bg); color: var(--text); font: 14px var(--mono); }
.cc-row output { text-align: right; color: var(--text); font: 500 20px/28px var(--mono); font-variant-numeric: tabular-nums; }
.cc-l { grid-template-columns: max-content 88px; margin-top: 4px; }
@media (max-width: 480px) { .ccalc { padding: 12px; } .cc-row { grid-template-columns: 1fr auto 4em; gap: 0 10px; padding: 4px 0; } .cc-row input[type="range"] { grid-column: 1 / -1; grid-row: 2; height: 32px; } }
`;
