// 组件样张：用设计系统的组件把量产计算器的样图（out/redesign-1217/3-量产计算器.svg）原样拼一遍，用来量对齐。
// 纯函数：打包时在 Node 里画进页面，页面里 main.js 只接点击
import { html } from '../ui/html.js';
import { blockHead, gap, rowList, chips, targetBlock, hotButton, stats, seg } from '../ui/panel.js';
import { table, pair, nameCell, recipeCell } from '../ui/table.js';
import { chev } from '../ui/glyphs.js';
import { num } from '../lib/format.js';
import { ROWS, RAWS, EXT, TECH, FIXED, POWER, IN_BLUEPRINT, ALONG } from './data.js';

export const SPRAY = [['none', '不喷'], ['more', '增产'], ['fast', '加速']];
const COLS = [['物品', '每分钟'], ['设备', '台数'], ['原料', '做一次'], ['增产剂']];

/** 表格的一行：四栏，前三栏左右各一样（物品 | 每分钟，设备 | 台数，原料 | 做一次），最后是增产剂 */
export const tableRow = ([name, rate, dev, , cnt, t, , need], i, spray = 'none') => ({
  key: name, on: IN_BLUEPRINT.has(name), along: ALONG.has(name),
  cells: [
    pair(nameCell(name, { strong: i === 0 || IN_BLUEPRINT.has(name) }), html`<span class="num bl">${num(rate)}</span>`),
    pair(nameCell(dev, { arrow: FIXED.has(dev) ? '' : chev() }), html`<span class="num l bl">${num(cnt)}</span>`),
    pair(recipeCell(need), html`<span class="nx-sub bl">${num(t)} 秒</span>`),
    seg(SPRAY, spray, { name: 'spray', disabled: name === '反物质' ? ['more'] : [] }),
  ],
});

export const galleryMain = () => html`<main class="nx-shell">
<aside class="nx-side nx-left"><div class="nx-scroll">
${targetBlock({ name: '宇宙矩阵', rate: 61 })}
${blockHead({ title: '外部供应', note: '调整', act: 'ext', chev: true })}
${chips(EXT)}
${gap()}
${blockHead({ title: '科技选项', note: '调整', act: 'tech', chev: true })}
${rowList(TECH, { pick: (n) => !FIXED.has(n), act: 'tier' })}
</div></aside>
<section class="nx-mid nx-cal">
${stats([['用电约', '180.8', 'MW'], ['设备', 261, '台'], ['原料', 18, '种'], ['增产剂', '不喷', '', 'spray-all']])}
${table({ cols: COLS, rows: ROWS.map((r, i) => tableRow(r, i)) })}
</section>
<aside class="nx-side nx-right">
${hotButton({ title: '生成蓝图', sub: '选了 1 项：电磁矩阵 61/分' })}
<div class="nx-scroll">
${blockHead({ title: '原料', note: '个 / 分钟' })}
${rowList(RAWS.map(([n, v]) => [n, num(v)]))}
${gap()}
${blockHead({ title: '供电', note: '选一种就够' })}
${rowList(POWER)}
</div>
</aside>
</main>`;
