// DIY 页面上的一块块（纯函数：数据 → HTML），diy.js 往格子里填。左栏挑来源，右栏是球层清单，点开一层改它
import { html, raw } from '../../ui/html.js';
import { num } from '../../lib/format.js';
import { glyph, gw, loop, pickOne, slide, tabs } from './parts.js';

/** 左栏的来源 */
export const TABS = [['saved', '收藏'], ['piece', '小件'], ['band', '窄带'], ['one', '单层'], ['many', '多层'], ['sail', '太阳帆']];
export const GROUPS = [['animal', '动物'], ['plant', '花草'], ['made', '车船'], ['form', '图形']];
/** 收藏、小件就那几样，没有下一批 */
export const deskLibrary = (tab) => html`${tabs(true)}${tab === 'saved' || tab === 'piece' ? '' : html`<button type="button" data-act="more">${loop()}<span>换一批</span></button>`}`;
export const deskKinds = ({ tab, group }) => html`${pickOne('tab', TABS, tab, 'kinds')}${tab === 'piece' ? pickOne('group', GROUPS, group, 'groups') : ''}`;
/** 小图上面那一条：正在换哪一层；点开了哪一颗 */
export const deskNote = ({ swapping, opened }) => html`${swapping ? html`<div class="sp-note"><b>${`换掉第 ${swapping} 层`}</b><button type="button" data-act="unswap">取消</button></div>` : ''}${opened ? html`<div class="sp-note"><button type="button" data-act="shut">${glyph('M12 4l-6 6 6 6')}<span>${opened}</span></button>${swapping ? '' : html`<button type="button" class="sp-plain" data-act="whole">换成这颗</button>`}</div>` : ''}`;
export const nothing = (tab, busy) => html`<div class="sp-empty" role="status">${busy ? '读取中…' : tab === 'saved' ? html`<b>还没有收藏的图案</b><span>在浏览里点按书签</span>` : html`<b>没出来，点「换一批」</b>`}</div>`;

/** 画布底下的几个按钮 */
export const deskControls = ({ undo, empty, spinning }) => html`<div>
  <button type="button" data-act="undo"${undo ? '' : raw(' disabled')}>${glyph('M7 4L3 8l4 4M3 8h9a5 5 0 0 1 0 10H8')}<span>撤销</span></button>
  <button type="button" data-act="lucky">${loop()}<span>随机拼一颗</span></button>
  <button type="button" data-act="keep"${empty ? raw(' disabled') : ''}>${glyph('M4 3.5Q4 2 5.5 2h9Q16 2 16 3.5V18l-6-4.3L4 18Z')}<span>收藏</span></button>
  <button type="button" data-act="clear"${empty ? raw(' disabled') : ''}>清空</button>
</div><button type="button" data-act="spin">${glyph(spinning ? 'M7 4v12m6-12v12' : 'M6 4l9 6-9 6Z')}<span>${spinning ? '暂停' : '自转'}</span></button>`;

export const deskTitle = (b) => html`<div class="sp-tone"><span>${b?.layers.length ? `${b.layers.length} 层` : ''}</span></div><div class="sp-ident"><h2>${b?.name ?? ''}</h2></div>`;
/** 底栏最前面：正在给谁换颜色，点 × 回到整颗 */
export const target = (name) => html`<div class="sp-target"><small>换颜色</small>${name ? html`<button type="button" data-act="aimall" aria-label="${`改整颗的颜色，不只改${name}`}"><b>${name}</b><i>×</i></button>` : html`<b>整颗</b>`}</div>`;

const pct = (v) => Math.round(v * 100);
const itemBlock = (row, item, limits) => { const [small, large] = limits?.sizes ?? [item.scale, item.scale]; return html`
  <div class="sp-slides">${slide('times', '一圈几个', item.times, '', [1, Math.max(item.times, limits?.most ?? 1), 1])}${slide('turn', '转', item.turn, '度', [-180, 180, 5])}${slide('scale', '大小', pct(item.scale), '%', [pct(small), pct(large), 5])}</div>
  <div class="sp-actions"><button type="button" data-act="again">再来一个</button><button type="button" data-act="mirror">左右翻</button><button type="button" data-act="dropItem">删掉</button></div>`; };
const rowBlock = (row, only) => html`
  <div class="sp-slides">${slide('r', '半径', num(row.r, 0), '米', [4000, 60000, 100])}${slide('lean', '倾斜', row.lean, '度', [0, 90, 5])}${row.lean ? slide('to', '朝向', row.to, '度', [0, 345, 15]) : ''}</div>
  <div class="sp-actions"><button type="button" data-act="solo" aria-pressed="${String(only)}">单看</button><button type="button" data-act="flip" aria-pressed="${String(row.back)}">反着转</button><button type="button" data-act="swapRow">替换</button><button type="button" data-act="copy1" data-v="${row.id}">复制这层</button><button type="button" data-act="dropRow">删掉</button></div>`;
/** 球层清单，从外到里。sel 选中的层、小件；b.rows 见 bench.js 的 compose；order 正拖着的时候先照按下去那一刻的次序排；mini 是这一层在主图里从里数第几 */
export function deskLayers(b, sel, { limits = null, only = false, swapping = null, order = null } = {}) {
  const n = b.rows.length, list = b.rows.map((_, i) => i);
  if (order) list.sort((x, y) => order.indexOf(b.rows[x].key) - order.indexOf(b.rows[y].key));
  return html`<section class="sp-layers sp-desk">
  ${n ? html`<div class="sp-cap"><h2>球层</h2>${n > 1 ? html`<span>从外到里</span>` : ''}</div>
  <div class="sp-columns"><span></span><span>半径 · 米</span><span>发电 · GW</span></div>` : ''}
  <ul>${list.map((i) => {
    const row = b.rows[i], on = sel.row === row.key, item = on && row.items?.find((x) => x.key === sel.item), l = b.layers[i];
    return html`<li class="${on ? 'watch' : ''}${swapping === row.key ? ' editing' : ''}">
      <div class="sp-layer-row"><button type="button" class="sp-ly" data-act="row" data-v="${row.key}" aria-pressed="${String(on)}">
        <canvas data-mini="${n - 1 - i}" data-stamp="${b.sphere.layers[i].stamp}" width="156" height="156"></canvas>
        <span>${`第 ${row.id} 层`}<small>${row.name}</small></span><b class="num">${num(row.r, 0)}</b><b class="num">${gw(l.watts)}</b>
      </button></div>
      ${on ? html`${row.items ? html`<div class="sp-parts">${row.items.map((x) => html`<button type="button" data-act="item" data-v="${x.key}" aria-pressed="${String(x === item)}">${x.name}${x.times > 1 ? html`<i class="num">×${x.times}</i>` : ''}</button>`)}</div>` : ''}${item ? itemBlock(row, item, limits) : rowBlock(row, only)}` : ''}
    </li>`;
  })}</ul>
  ${b.extra ? html`<div class="sp-cloud"><span>戴森云<small>${b.extra.name}</small></span><button type="button" data-act="copy1" data-v="sail">复制戴森云</button><button type="button" data-act="dropSail">删掉</button><p>单独贴，会换掉原来的轨道</p></div>` : ''}</section>`;
}
