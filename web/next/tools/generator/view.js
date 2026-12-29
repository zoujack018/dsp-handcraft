// 蓝图生成器的页面：打包时画出架子（顶栏、各块标题、左栏设置、底栏），页面里 main.js 读了设置、等后台线程算好预告往里填。
// 五种样子（开场、几样一起做、生成中、画好、报错）由 main.js 换着填进同一套格子（data-slot），整页 data-look 写着现在是哪种。
// 布局：左栏目标、设置、左下角「生成蓝图」，画好后是继续优化；中间顶上一排科技和设备（十格）加右上角「复制蓝图」，下面画布、底栏（读数在底栏）。
// 窄屏没有那排十格：顶上照旧四格读数，科技选项收在左栏。
// 生成前画布里是工序图，右边一栏珍奇和换配方（data-slot=xside，用户 12/19 晚：外部供应不再单开一块）；画好以后这栏去掉，画布铺宽。
// 点了图上的东西、看用电分布时，细节从画布右边盖出来（data-slot=panel）
import fs from 'node:fs';
import { html, raw } from '../../ui/html.js';
import { about } from '../../../site.js';
import { starfield } from '../../ui/canvas.js';
import { DSQ, DSQ_NOTE } from '../../lib/links.js';
import { DEFAULTS, FRESH } from './state.js';
import { PREPARE, optionRows, statsOpen, statsRow, goOpen, barPlan, resultBlocks, techFold, copyOff, techStrip } from './parts.js';

/**
 * 往下翻（保持旧版的样子，用户 12/17 定的）：要注意的、图上的字母、蓝图字符串（画好后 main.js 填），简介和常见问题（同旧版，web/site.js 的 about），
 * 反馈问题和问题修复记录（字同旧版 web/index.template.html；修复记录直接从那里取，只写一份）
 */
const FIXES = (() => {
  const t = fs.readFileSync(new URL('../../../index.template.html', import.meta.url), 'utf8');
  return t.match(/<section id="fixes"[\s\S]*?<\/section>/)?.[0] ?? '';
})();
const feedback = () => html`<section class="gn-fb" id="feedback" aria-labelledby="fb-title">
<h2 id="fb-title">反馈问题</h2>
<p>排不出来、贴进游戏不对、页面出错，或者有想要的功能，写在这里发给作者。</p>
<textarea id="fb-text" rows="4" maxlength="4000" placeholder="遇到了什么问题？怎么操作时出现的？"></textarea>
<div class="gn-fb-opts"><label><input type="checkbox" id="fb-device" checked> 附带设备信息（浏览器、系统、处理器核数、内存、屏幕大小）</label><label><input type="checkbox" id="fb-goal" checked> 附带任务目标（目标产物、产量和左栏的设置）</label></div>
<div class="gn-fb-foot"><button type="button" class="gn-fb-send" data-act="fb-send">发送反馈</button><span class="gn-fb-st" id="fb-status" role="status" aria-live="polite"></span></div>
${raw(FIXES)}
</section>`;
const below = (lang) => html`<div class="nx-below gn-below">
<section class="gn-res" data-slot="res" aria-label="图上的字母和蓝图字符串">${resultBlocks(null)}</section>
${DSQ ? html`<p>${DSQ_NOTE}</p>` : html`${raw(about('gen', lang))}
${feedback()}`}
</div>`;

/** DSQ 那份的星点：一小块平铺，不逐个写 */
const starTile = () => raw(`<svg class="nx-stars" width="1152" height="732"><pattern id="gn-star" width="288" height="192" patternUnits="userSpaceOnUse">${String(starfield(288, 192, 12, 12)).replace(/<\/?svg[^>]*>/g, '')}</pattern><rect width="100%" height="100%" fill="url(#gn-star)"/></svg>`);

export const generatorMain = ({ lang = 'zh' } = {}) => html`<main class="nx-shell gn" data-look="open">
<span class="gn-live" data-slot="live" role="status" aria-atomic="true"></span>
<aside class="nx-side nx-left">
<div class="nx-scroll">
<div class="gn-slot" data-slot="goal"><section class="nx-target"></section></div>
<p class="gn-reason" data-slot="reason" role="alert"></p>
<div class="gn-slot" data-slot="opts">${optionRows(DEFAULTS, { tech: techFold({}) })}</div>
</div>
<div class="gn-slot" data-slot="go">${goOpen(null)}</div>
</aside>
<section class="nx-mid">
<div class="gn-slot" data-slot="strip">${techStrip(FRESH)}</div>
<div class="gn-slot" data-slot="stats">${statsRow(statsOpen(null))}</div>
<div class="gn-copy" data-slot="copy">${copyOff('生成后能复制')}</div>
<div class="nx-canvas gn-canvas" data-look="open" style="--px:12px;--py:12px">
<div class="gn-stars" aria-hidden="true">${DSQ ? starTile() : starfield(1152, 732, 12, 12)}</div>
<div class="gn-view" data-slot="view"></div>
<div class="gn-nearbar" data-slot="near" hidden></div>
<div class="gn-board"><div class="gn-bstars nx-grid" aria-hidden="true"></div><div class="gn-cam" tabindex="0" aria-label="布局图：拖动平移，点一下后滚轮缩放"><div class="nx-pan"></div></div><svg class="gn-over" aria-hidden="true"></svg><div class="gn-lay"></div></div>
<p class="gn-msg bl" data-slot="msg">${PREPARE}</p>
<div class="gn-slot" data-slot="note"></div>
</div>
<div class="nx-scroll gn-panel" data-slot="panel" hidden></div>
<div class="gn-slot" data-slot="bar">${barPlan('plan', { layout: false, canPick: false, reads: statsOpen(null) })}</div>
<aside class="gn-xside" data-slot="xside" aria-label="珍奇和换配方"><div class="nx-scroll"></div></aside>
<aside class="gn-rail" data-slot="rail" aria-label="楼层与用电" hidden></aside>
</section>
</main>
${below(lang)}
<div class="gn-slot" data-slot="phbar"></div>`;
