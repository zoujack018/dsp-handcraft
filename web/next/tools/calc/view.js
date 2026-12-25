// 量产计算器的页面：打包时画出架子（左栏、科技条、读数、表头、介绍），页面里 main.js 一打开就照存着的设置算好往里填。
// 摆法照 12/25 定稿的画稿 out/layout-1224/v4/（?p=calc）：左栏目标产物、外部供应、两个生成按钮；中间科技条、读数四格、明细、表格，表格完了是介绍和常见问题
import { readFileSync } from 'node:fs';
import { html, raw } from '../../ui/html.js';
import { about } from '../../../site.js';
import { DSQ } from '../../lib/links.js';
import { TABS, CHEV } from './parts.js';

/** DSQ 那份底下写站长原来左栏底部的几行（web/dsq/foot.html） */
const DSQ_FOOT = DSQ ? readFileSync(new URL('../../../dsq/foot.html', import.meta.url), 'utf8') : '';

// 介绍照 4.6 原样，只换一句：「生成无带蓝图」那句换成一塔一物（画稿 about()）
const SWAP = {
  zh: ['点「生成无带蓝图」出的是无带流蓝图。', '点「生成一塔一物蓝图」出的是一塔一物蓝图：一座物流站只管一种产物，贴一次就能用。'],
  en: ['Generate beltless blueprint makes a beltless layout instead.', 'Generate one station, one item blueprint makes a layout where each Logistics Station handles one product; paste it once and it works.'],
};
const aboutCalc = (lang) => {
  const text = about('calc', lang);
  const [from, to] = SWAP[lang] ?? [];
  return from && text.includes(from) ? text.replace(from, to) : text;
};

const X_ICON = raw('<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>');
/** 弹窗的架子（打包时写进页面） */
const extDialog = () => html`<dialog id="ext-dialog" aria-labelledby="ext-title"><div class="dlg">
<div class="dlg-head"><h2 id="ext-title">外部供应</h2><button class="close" type="button" data-act="extclose" aria-label="关闭">${X_ICON}</button>
<p>点中间产物设为外部供应（不在这条产线里做，由外部供给），再点一下取消。上面是原料、下面是用它的产物，最终产物在最下面；画布可以按住拖动。</p></div>
<div class="ext-body"><div class="tiers" id="tiers"></div><div class="recipes" id="ext-recipes" hidden></div></div>
<div class="dlg-foot"><span class="grow" id="ext-foot"></span><button class="go" type="button" data-act="extclose">完成</button></div>
</div></dialog>`;

export const calcMain = ({ lang = 'zh' } = {}) => html`<main class="nx-shell cl-shell">
<aside class="nx-side nx-left cl-left">
<div class="cl-lscroll"><div class="cl-slot" data-slot="goal"><div class="head"><span>目标产物</span></div></div><div class="cl-slot" data-slot="ext"></div></div>
<div class="cl-hot" data-slot="hot"><button type="button" class="hot tw" disabled><b>生成一塔一物蓝图</b><small>正在准备计算器…</small></button><button type="button" class="hot" disabled><b>生成蓝图</b><small>正在准备计算器…</small></button></div>
</aside>
<section class="nx-mid cl-mid"><div class="cl-wide">
<div class="st" data-slot="strip" role="toolbar" aria-label="科技"></div>
<div class="stats" data-slot="stats" role="tablist" aria-label="读数">${TABS.map(([k, label]) => html`<button type="button" class="stat" role="tab" data-tab="${k}" data-key="${k}"><small>${label}${CHEV}</small><span class="v"><span class="n" data-n>—</span></span></button>`)}</div>
<div class="cl-scr">
<div class="pan" id="cl-pan" role="tabpanel" data-slot="pan"></div>
<div class="tbl" data-slot="table"><p class="one" role="status">正在准备计算器…</p></div>
<div class="endline"></div>
<div class="cl-about">${DSQ ? raw(DSQ_FOOT) : raw(aboutCalc(lang))}</div>
</div>
</div></section>
</main>
${extDialog()}
<p class="cl-toast" role="status"></p>`;

/** 外部供应弹窗卡片左边的类别色：游戏物品 ID → 物品类型（同 4.6 的 calc-ext.js） */
export const modules = () => {
  const vanilla = JSON.parse(readFileSync(new URL('../../../../data/Vanilla.json', import.meta.url), 'utf8'));
  return { 'nx:calc-types': `export const ITEM_TYPES = ${JSON.stringify(Object.fromEntries(vanilla.items.map((i) => [i.ID, i.Type])))};` };
};
