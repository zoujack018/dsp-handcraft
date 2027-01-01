// 球体图纸。平时左栏选整球，改一层时原来的图鉴保留在后面，选完回到原位。
import { html, raw } from '../../ui/html.js';
import { hotButton } from '../../ui/panel.js';
import { about } from '../../../site.js';
import { statsBlock } from './parts.js';

export const sphereMain = ({ lang } = {}) => html`<main class="nx-shell sp-page">
<aside class="nx-side nx-left">
 <div class="sp-catalog">
  <div class="sp-library" data-slot="library"></div>
  <div class="sp-kinds" data-slot="kinds"></div><div data-slot="art"></div><div data-slot="band"></div>
  <div class="nx-scroll sp-strip" data-slot="strip"></div>
 </div>
 <section class="sp-pick-layer" data-slot="editor" hidden></section>
</aside>
<section class="nx-mid">
 <div class="sp-headline"><div data-slot="title"></div><div data-slot="stats">${statsBlock(null)}</div></div>
 <div class="sp-stage">
  <div class="sp-crop" data-slot="crop" hidden></div>
  <div class="nx-canvas sp-canvas">
   <canvas class="sp-globe" tabindex="0" aria-label="戴森球：拖动转着看，点一下后滚轮缩放"></canvas>
   <div class="sp-ruler" aria-hidden="true" hidden></div><div class="sp-cross" aria-hidden="true"></div><p class="sp-msg" hidden></p>
   <svg class="sp-mark" aria-hidden="true"><path/></svg><p class="sp-hint" role="status" hidden></p>
   <div class="sp-controls" data-slot="controls"></div>
  </div>
 </div>
 <div class="sp-bar" data-slot="color"></div>
</section>
<aside class="nx-side nx-right">
 ${hotButton({ title: '复制蓝图', sub: '所有层级', act: 'copy', glyph: 'copy', disabled: true })}
 <div class="nx-scroll sp-info"><div data-slot="top"></div><div data-slot="side"></div></div>
</aside><p class="sp-toast" role="status"></p></main>
${lang ? html`<div class="nx-below">${raw(about('sphere', lang))}</div>` : ''}`;
