// 蓝图预览器的页面：打包时画出没贴蓝图的样子（首屏不等脚本），贴了蓝图以后 main.js 照同一份（parts.js）往里填。
// 布局照样图 out/redesign-1217/viewer.mjs：左栏产出、这张蓝图，最下面蓝图字符串和「贴一张新的」；中间读数、画布、底栏；
// 右栏复制蓝图、要送进来的原料、科技选项、检查
import { html, raw } from '../../ui/html.js';
import { about } from '../../../site.js';
import { DSQ, DSQ_NOTE } from '../../lib/links.js';
import { blockHead, gap, stringBox, pasteArea } from '../../ui/panel.js';
import { hint } from '../../ui/canvas.js';
import { outBlock, infoList, statsOf, barOf, hotOf, techHead, checkHead, msg, EMPTY } from './parts.js';

export const viewerMain = ({ lang = 'zh' } = {}) => html`<main class="nx-shell">
<aside class="nx-side nx-left">
<div class="nx-scroll vw-left">
<div class="vw-slot" data-slot="out">${outBlock(null)}</div>
${blockHead({ title: '这张蓝图' })}
<div class="vw-slot" data-slot="info">${infoList(null)}</div>
<div class="nx-fill"></div>
${blockHead({ title: '蓝图字符串', note: '清空', act: 'clear' })}
${stringBox('')}
</div>
${pasteArea({ title: '贴一张新的', sub: raw('点这里，再<span class="vw-dk">按 Ctrl+V</span><span class="vw-pk">粘贴</span>'), act: 'paste' })}
<input class="vw-file" type="file" accept=".txt,text/plain" hidden>
</aside>
<section class="nx-mid">
<div class="vw-slot" data-slot="stats">${statsOf(null)}</div>
<div class="nx-canvas vw-canvas" data-state="empty">
<div class="vw-grid nx-grid" aria-hidden="true"></div>
<div class="vw-cam" tabindex="0" aria-label="蓝图平面图：拖动平移，点一下后滚轮缩放"><div class="nx-pan"></div></div>
<canvas class="vw-ball" tabindex="0" aria-label="戴森球：拖动转着看，点一下后滚轮缩放"></canvas>
<div class="vw-ruler" aria-hidden="true"></div>
<svg class="vw-over" aria-hidden="true"></svg>
<svg class="vw-lensbox nx-sheet" aria-hidden="true"></svg>
<div class="vw-lay" aria-live="polite"></div>
${hint(html`<span class="vw-mouse">点建筑看进出料，点层号看单层</span><span class="vw-keys"><b class="vw-key-name"></b><span id="vw-key-help">方向键移图，Shift ＋ 方向键选建筑，回车看进出料</span></span><span class="vw-turn">拖动转着看，点层号单看一层</span>`)}
<p class="vw-back bl">Esc 返回建筑</p>
<div class="vw-slot" data-slot="msg">${msg(EMPTY, { example: true })}</div>
<p class="vw-tip" role="tooltip" hidden></p>
</div>
<div class="vw-slot" data-slot="bar">${barOf(null)}</div>
</section>
<aside class="nx-side nx-right">
<div class="vw-slot" data-slot="hot">${hotOf(null)}</div>
<div class="nx-scroll vw-side" hidden></div>
<div class="nx-scroll vw-rball" data-slot="ball" hidden></div>
<div class="nx-scroll vw-rmain">
<div class="vw-slot" data-slot="lines"></div>
${gap()}
${blockHead({ title: '要送进来的原料' })}
<div class="vw-slot" data-slot="raw"></div>
${gap()}
<div class="vw-slot" data-slot="techhead">${techHead(null)}</div>
<div class="vw-slot" data-slot="tech"></div>
${gap()}
<div class="vw-slot" data-slot="checkhead">${checkHead(null)}</div>
<div class="vw-slot" data-slot="checks"></div>
</div>
</aside>
</main>
<div class="nx-below">${DSQ ? html`<p>${DSQ_NOTE}</p>` : raw(about('view', lang))}</div>`;
