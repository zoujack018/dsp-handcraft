// 种子查找器的页面（样图 5、20）：打包时在 Node 里把一个种子（样图那个 87396868）整页画好写进去，首屏不等脚本；
// 页面里 main.js 换成地址里的种子（没有就随机一个，同旧版），中间的星图由 map.js 画。
// 左栏种子和找种子（找过以后换成找到的种子），左下角「往后找」；中间读数、星图、底栏；右栏「复制种子」、选中那颗星、珍奇离母星多远。
// 往下翻是简介和常见问题（同旧版，web/site.js 的 about）；旧版种子页没有反馈表，这里也不加
import { html, raw } from '../../ui/html.js';
import { phoneBar } from '../../ui/phone.js';
import { about } from '../../../site.js';
import { createGalaxy } from '../../../../src/seed/index.js';
import { raresOf } from '../../../src/seed-scan.js';
import { newWish } from './conds.js';
import { statsOf, nearRows, starName, setNameLang } from './facts.js';
import { seedBlock, condBlock, goBlock, statsRow, copyHot, starBlock, nearBlock, mapBar, phoneSeed } from './parts.js';
import { pad8 } from '../../../src/seed-input.js';

export const DEMO = { seed: 87396868, starCount: 64, resource: 1 };

export function seedMain({ lang = 'zh' } = {}) {
  setNameLang(lang);
  const g = createGalaxy({ seed: DEMO.seed, starCount: DEMO.starCount, resourceMultiplier: DEMO.resource });
  for (const s of g.stars) s.rares = raresOf(s);
  return html`<main class="nx-shell sd" data-view="conds">
<aside class="nx-side nx-left" aria-label="种子和找种子">
<div class="nx-scroll sd-lscroll">
<div class="sd-slot" data-slot="top">${seedBlock(DEMO)}</div>
<div class="sd-slot" data-slot="body">${condBlock(newWish())}</div>
</div>
<div class="sd-slot" data-slot="go">${goBlock({ title: '往后找', sub: '先勾一条条件', act: 'find', off: true })}</div>
</aside>
<section class="nx-mid" aria-label="星图">
<div class="sd-slot sd-phonly" data-slot="phs">${phoneSeed(DEMO)}</div>
<div class="sd-slot" data-slot="stats">${statsRow(statsOf(g))}</div>
<div class="nx-canvas sd-canvas"></div>
<div class="sd-slot" data-slot="bar">${mapBar()}</div>
</section>
<aside class="nx-side nx-right" aria-label="选中的星和珍奇">
<div class="sd-slot" data-slot="hot">${copyHot(DEMO.seed)}</div>
<div class="nx-scroll sd-rscroll">
<div class="sd-slot" data-slot="star">${starBlock(g.stars[0])}</div>
<div class="sd-slot" data-slot="near">${nearBlock(nearRows(g))}</div>
</div>
</aside>
</main>
<div class="sd-below">${raw(about('seed', lang))}</div>
<div class="sd-slot" data-slot="phbar">${phoneBar({ pages: [['find', '找种子', '先勾一条条件'], ['map', '星图', starName(g.stars[0])]], on: 'find', hot: { title: '复制种子', act: 'copy', sub: pad8(DEMO.seed) } })}</div>`;
}
