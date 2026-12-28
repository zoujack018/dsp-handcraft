// 全球的画布：整颗星。六块地方从北到南叠着，赤道两侧、高纬度是绕一圈展开的长条，两极是从正上方看的圆（globe-pic.js 画里面的图）。
// 要哪块、改哪块都在这里：左边四排，打勾、放什么、多少、「复制」「放大」两个字，点字就行（用户 12/27）；点一块左上角就改它，横着拖调它的产量（globe-drag.js）。排好以后点哪块也是复制哪块的蓝图。
// 排好的画出真的图，没排的涂上用了几成；没勾的只画虚线，点一下就勾上。设计见 docs/globe.md
import { html } from '../../ui/html.js';
import { check, plus } from '../../ui/glyphs.js';
import { icon } from '../../ui/icon.js';
import { amountOf, pct, stateOf } from './globe-view.js';

const cls = (...list) => list.filter(Boolean).join(' ');
/** at 是左上角正在改的那块；pics：哪一块 → 图片地址（globe-run.js 画好的）；busy 正在排，先不给改。拖着时元素不增不减，勾上去掉时那个勾也还是同一个 */
export const planetMap = (st, rows, nameOf, { at = null, pics = new Map(), busy = false } = {}) => html`<div class="gn-gm" role="group" aria-label="生成哪里">${rows.map((p) => {
  const { key, name, data, on, used, tone, bad, same, twin, can, ready, copied } = p, off = busy ? html` disabled` : '';
  const size = /pole/.test(key) ? 'pole' : /equator/.test(key) ? 'wide' : 'mid';
  const tick = html`<button type="button" class="gn-gm-t" role="checkbox" aria-checked="${on ? 'true' : 'false'}" data-act="g-tick" data-v="${key}"${off}><i></i><b class="bl">${name}</b></button>`;
  if (!on) return html`<div class="gn-gm-r ${size} off"><div class="gn-gm-k">${tick}<div class="gn-gm-w"></div></div><button type="button" class="gn-gm-b" data-act="g-tick" data-v="${key}" tabindex="-1" aria-hidden="true"${off}>${plus(14)}</button></div>`;
  const pic = pics.get(key), why = p.why, few = data.targets.slice(0, size === 'pole' ? 2 : 5);
  const what = data.targets.length > 1 ? `${nameOf(data.targets[0].id)}等` : nameOf(data.targets[0].id);
  const back = twin ? html`<button type="button" class="gn-gm-l${same ? ' none' : ''}" data-act="g-twin" data-v="${key}"${same ? html` disabled` : off}><span class="bl">改回同北边</span></button>` : '';
  const acts = html`<span class="gn-gm-a"><button type="button" class="gn-gm-z" data-act="g-copy" data-v="${key}" aria-label="${`${copied ? '已复制' : '复制'}${name}`}"${ready ? '' : html` disabled`}><span class="bl">复制</span>${copied ? check() : ''}</button><button type="button" class="gn-gm-z" data-act="g-zoom" data-v="${key}" aria-label="${`放大${name}`}"${off}><span class="bl">放大</span></button>${back}</span>`;
  return html`<div class="${cls('gn-gm-r', size, key === at && 'at', bad && 'bad', tone, pic && 'got')}"><div class="gn-gm-k">${tick}<div class="gn-gm-w"><span class="bl">${what}</span><span><span class="num bl">${amountOf(st, data)}</span><span class="gn-gm-s bl">${stateOf(p)}</span></span>${acts}</div></div><button type="button" class="${cls('gn-gm-b', can && 'can', ready && 'take')}" data-act="g-plot" data-v="${key}" data-track aria-label="${ready ? `复制${name}` : name}" aria-pressed="${key === at ? 'true' : 'false'}">${pic ? html`<img src="${pic}" alt="" draggable="false">` : html`<span class="gn-gm-f" style="width:${pct(used)}"></span>${why ? html`<span class="gn-gm-e"><span>${size === 'pole' ? p.brief : why}</span></span>` : few.map((t) => icon(nameOf(t.id), 30))}`}</button></div>`;
})}</div>`;
