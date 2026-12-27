// 表格（样式 table.css）：表头一行 + 每行一组格子。各栏多宽由页面给 --cols。
// 一栏里常是左右两样（物品 | 每分钟），用 pair() 拼；cols 每项 [左边的字, 右边的字, 左边字后面的灰色小字]，
// rows 每项 { cells: [HTML…], on 选中, along 一起要建, key }；after 接在最后一行下面、跟着一起滚（计算器的原理图）
import { html } from './html.js';
import { icon, labelOf } from './icon.js';

/** 一格里左右两样：右边那样靠右到「栏右 − 24」 */
export const pair = (left, right) => html`${left}<span class="nx-r">${right}</span>`;

export const table = ({ cols, rows, act = 'tr', after = '' }) => html`<div class="nx-table" role="table">
<div class="nx-thead" role="row">${cols.map(([l, r, n]) => html`<div class="nx-th" role="columnheader"><span class="bl">${l}</span>${n ? html`<span class="nx-th-n bl">${n}</span>` : ''}${r ? html`<span class="nx-r"><span class="bl">${r}</span></span>` : ''}</div>`)}</div>
${rows.map((row) => html`<div class="nx-tr${row.on ? ' on' : ''}${row.along ? ' along' : ''}" role="row" data-act="${act}" data-key="${row.key ?? ''}" aria-selected="${!!row.on}">${row.cells.map((cell) => html`<div class="nx-td" role="cell">${cell}</div>`)}</div>`)}
${after}</div>`;

/** 图标 + 名字；arrow 给了就跟在名字后面（小箭头：点了换） */
export const nameCell = (name, { strong = false, arrow = '' } = {}) => html`${icon(name)}<span class="bl${strong ? ' nx-strong' : ''}">${labelOf(name)}</span>${arrow}`;

/** 原料：{ 名字: 几个 }，一个挨一个；要几个写在图标后面 */
export const recipeCell = (need) => {
  const list = Object.entries(need), roomy = list.length <= 4;
  return html`${list.map(([name, q]) => (q > 1
    ? html`<span class="nx-ing">${icon(name)}</span><span class="nx-q bl">${q}</span>`
    : html`<span class="nx-ing${roomy ? ' one' : ''}">${icon(name)}</span>`))}`;
};
