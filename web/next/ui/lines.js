// 线路表（生成器右栏，以后预览器也用）：一条线一行，线号、运什么、从哪到哪、每分钟多少。
// 样子照样图 out/redesign-1217/core.mjs 的右栏：白天线号是实心圆，字色随线色定，夜里空心圆、字是线的颜色；
// 从哪到哪中间一道线的颜色的箭头。颜色走 CSS 变量（--belt-1…8），换深浅色不重画
import { html } from './html.js';
import { labelOf } from './icon.js';
import { num } from '../lib/format.js';

/** 第几号线的颜色（9 号起和 1 号一样轮着用；同 sheet.js 的 lineVar） */
const beltSlot = (n) => ((n - 1) % 8) + 1;
export const beltVar = (n) => `var(--belt-${beltSlot(n)})`;
export const badgeStyle = (n) => `--c:${beltVar(n)};--badge-fg:var(--badge-${beltSlot(n)})`;

/** 线号小圆：n 第几号线，r 半径（表里 9，原理图里 9、14、17） */
export const lineBadge = (n, r = 9) => html`<svg class="nx-lb" width="${r * 2}" height="${r * 2}" viewBox="${-r} ${-r} ${r * 2} ${r * 2}" style="${badgeStyle(n)};--r:${r}" aria-hidden="true"><circle r="${r}"/><text y="${+(r * 0.53).toFixed(2)}" font-size="${+(r * 1.5).toFixed(2)}">${n}</text></svg>`;

/**
 * rows 每项 { n 线号, item 物品（名字或 { name, atlas }）, from 从哪（矿石、工厂字母）, to 到哪, rate 每分钟, last 成品那条（字粗一点）, bad 出了问题的那条（标红、箭头虚线）}。
 * 名字太长的出省略号，指上去看全名
 */
export const lineTable = (rows) => html`<ul class="nx-lines">${rows.map((r) => html`<li class="nx-line${r.bad ? ' bad' : ''}" style="--c:${beltVar(r.n)}">${lineBadge(r.n)}<span class="nx-ln-n bl${r.last ? ' nx-strong' : ''}" title="${labelOf(r.item)}">${labelOf(r.item)}</span><span class="nx-ln-f bl">${r.from}</span><i class="nx-ln-a" aria-hidden="true"></i><span class="nx-ln-t bl">${r.to}</span><span class="nx-ln-v num bl">${typeof r.rate === 'number' ? num(r.rate) : r.rate}</span></li>`)}</ul>`;


/**
 * 图上的字母（独立评审：图上有 A1、c3，得说 A 是什么）：线路表下面两列，大写一列、小写（熔炉）一列，字母深、名字灰。
 * pairs 每项 [字母, 产物名]；同一个字母只留第一个
 */
export function letterLegend(pairs) {
  const seen = new Map();
  for (const [l, name] of pairs) if (l && !seen.has(l)) seen.set(l, name);
  if (!seen.size) return '';
  const cmp = (a, b) => (a[0] === a[0].toLowerCase()) - (b[0] === b[0].toLowerCase()) || a[0].length - b[0].length || a[0].localeCompare(b[0]);
  const all = [...seen].sort(cmp);
  return html`<div class="nx-legend"><p class="nx-legend-t bl">图上的字母</p><dl style="--rows:${Math.ceil(all.length / 2)}">${all.map(([l, name]) => html`<div class="nx-lg"><dt class="bl">${l}</dt><dd class="bl" title="${name}">${name}</dd></div>`)}</dl></div>`;
}
