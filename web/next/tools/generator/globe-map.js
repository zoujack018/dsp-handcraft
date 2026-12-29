// 全球的画布：整颗星。六块地方从北到南叠着，赤道两侧、高纬度是绕一圈展开的长条，两极是从正上方看的圆（globe-pic.js 画里面的图）。
// 要哪块、改哪块都在这里：左边打勾，写放什么、多少；点一块就放大进去、左上角改它，横着拖调它的产量（globe-drag.js）。要单独复制一块，放大进去再复制（用户 12/29）。
// 两极没排之前圆里写着填了几圈（从最外圈往里填），排好就只画图；另外四条勾上就一直写着多大，排好了也写，没勾的不写（用户 12/29）。
// 排好的画出真的图，没排的涂上用了几成；没勾的只画虚线，点一下就勾上。设计见 docs/globe.md
import { html } from '../../ui/html.js';
import { plus } from '../../ui/glyphs.js';
import { icon } from '../../ui/icon.js';
import { plotSize } from '../../../../src/planet/plots.js';
import { amountOf, pct, stateOf } from './globe-view.js';

const cls = (...list) => list.filter(Boolean).join(' ');
/** 写在图标下面的一行：两极填了几圈、长条多大 */
const line = (s) => html`<span class="gn-gm-n num bl">${s}</span>`;
const sizeOf = (key) => { const { round, lo, hi, cells } = plotSize(key); return round ? '' : line(`${cells}×${hi - lo + 1}`); };
/** at 是左上角正在改的那块；pics：哪一块 → 图片地址（globe-run.js 画好的）；busy 正在排，先不给改。拖着时元素不增不减，勾上去掉时那个勾也还是同一个 */
export const planetMap = (st, rows, nameOf, { at = null, pics = new Map(), busy = false } = {}) => html`<div class="gn-gm" role="group" aria-label="生成哪里">${rows.map((p) => {
  const { key, name, data, on, used, tone, bad, same, twin, can, ready, ring } = p, off = busy ? html` disabled` : '';
  const size = /pole/.test(key) ? 'pole' : /equator/.test(key) ? 'wide' : 'mid';
  const tick = html`<button type="button" class="gn-gm-t" role="checkbox" aria-checked="${on ? 'true' : 'false'}" data-act="g-tick" data-v="${key}"${off}><i></i><b class="bl">${name}</b></button>`;
  if (!on) return html`<div class="gn-gm-r ${size} off"><div class="gn-gm-k">${tick}<div class="gn-gm-w"></div></div><button type="button" class="gn-gm-b" data-act="g-tick" data-v="${key}" tabindex="-1" aria-hidden="true"${off}>${plus(14)}</button></div>`;
  const pic = pics.get(key), why = p.why, few = data.targets.slice(0, size === 'pole' ? 2 : 5);
  const what = data.targets.length > 1 ? `${nameOf(data.targets[0].id)}等` : nameOf(data.targets[0].id);
  const back = twin ? html`<button type="button" class="gn-gm-l${same ? ' none' : ''}" data-act="g-twin" data-v="${key}"${same ? html` disabled` : off}><span class="bl">改回同北边</span></button>` : '';
  const turn = ring ? line(`${ring} 圈`) : '', area = sizeOf(key);
  return html`<div class="${cls('gn-gm-r', size, key === at && 'at', bad && 'bad', tone, pic && 'got')}"><div class="gn-gm-k">${tick}<div class="gn-gm-w"><span class="bl">${what}</span><span><span class="num bl">${amountOf(st, data)}</span><span class="gn-gm-s bl">${stateOf(p)}</span></span>${back}</div></div><button type="button" class="${cls('gn-gm-b', can && 'can', pic && ready && 'take')}" data-act="g-plot" data-v="${key}" data-track aria-label="${ready ? `放大${name}` : name}" aria-pressed="${key === at ? 'true' : 'false'}">${pic ? html`<img src="${pic}" alt="" draggable="false">${area}` : html`<span class="gn-gm-f" style="width:${pct(used)}"></span>${why ? html`<span class="gn-gm-e"><span>${size === 'pole' ? p.brief : why}</span></span>` : html`<span class="gn-gm-i">${few.map((t) => icon(nameOf(t.id), 30))}</span>${turn}`}${area}`}</button></div>`;
})}</div>`;
