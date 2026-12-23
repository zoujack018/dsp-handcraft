// 量产计算器的页面：打包时画出架子（顶栏、各块标题、表头），页面里 main.js 一打开就照存着的设置算好往里填。
// 摆法照样图 out/redesign-1217/calc.mjs（组件样张就是照它拼的）：左栏目标、外部供应、科技选项；中间读数和清单；右栏生成蓝图、原料、供电
import { html, raw } from '../../ui/html.js';
import { about } from '../../../site.js';
import { blockHead, gap, hotButton, stats } from '../../ui/panel.js';
import { table } from '../../ui/table.js';
import { COLS } from './parts.js';

export const calcMain = ({ lang = 'zh' } = {}) => html`<main class="nx-shell">
<aside class="nx-side nx-left"><div class="nx-scroll">
<div class="cl-slot" data-slot="goal"><section class="nx-target"></section></div>
<div class="cl-slot" data-slot="more"></div>
${blockHead({ title: '外部供应', note: '调整', act: 'rare-menu', chev: true })}
<div class="cl-slot" data-slot="ext"></div>
${gap()}
${blockHead({ title: '科技选项', note: '调整', act: 'tune', chev: true })}
<div class="cl-slot" data-slot="tech"></div>
</div></aside>
<section class="nx-mid nx-cal">
<div class="cl-slot" data-slot="stats">${stats([['用电约', '—'], ['设备', '—'], ['原料', '—'], ['增产剂', '—']])}</div>
<div class="cl-slot" data-slot="table">${table({ cols: COLS, rows: [], after: html`<p class="cl-none bl" role="status">正在准备计算器…</p>` })}</div>
</section>
<aside class="nx-side nx-right">
<div class="cl-slot" data-slot="hot"><div class="cl-hot">${hotButton({ title: '生成蓝图', act: 'blueprint', disabled: true })}</div></div>
<div class="nx-scroll">
${blockHead({ title: '原料', note: '个 / 分钟' })}
<div class="cl-slot" data-slot="raw"></div>
${gap()}
${blockHead({ title: '供电', note: '选一种就够' })}
<div class="cl-slot" data-slot="power"></div>
${gap()}
${blockHead({ title: '各设备用电', note: 'MW' })}
<div class="cl-slot" data-slot="powerby"></div>
<div class="cl-slot" data-slot="spray"></div>
<div class="cl-slot" data-slot="surplus"></div>
</div>
</aside>
</main>
<div class="nx-below">${raw(about('calc', lang))}</div>
<p class="cl-toast" role="status" hidden></p>`;
