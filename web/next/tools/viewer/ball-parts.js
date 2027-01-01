// 贴的是戴森球蓝图时，预览器两栏和顶上一排写什么（纯函数）。b 是 ball.js 的 readBall 结果
import { html } from '../../ui/html.js';
import { targetBlock, blockHead, kvList, rowList, stats, hotButton, gap } from '../../ui/panel.js';
import { canvasBar } from '../../ui/canvas.js';
import { lineBadge } from '../../ui/lines.js';
import { num } from '../../lib/format.js';
import { TABS_ALL } from './parts.js';

// 同游戏里的叫法：「所有层级」是把层全复制下来，哪怕只有一层
const KINDS = { 1: '单层', 2: '所有层级', 3: '戴森云', 4: '整球' };
const gw = (w) => (w == null ? '…' : num(w / 1e9, w < 1e8 ? 3 : 1));

/** 建满能发多少电。戴森云发多少看打了多少帆，蓝图里没有 */
export const ballOut = (b) => targetBlock({
  label: html`<span class="bl">建满能发多少电</span><span class="bl">恒星光度 1</span>`,
  name: b.watts ? { name: '戴森球', atlas: '小型运载火箭' } : null, rate: gw(b.watts), unit: 'GW', pick: false, pm: false, add: null,
  empty: b.layers.length ? '算着…' : '看打了多少太阳帆',
});

export const ballInfo = (b) => kvList([
  ['种类', KINDS[b.kind] ?? '看不出'],
  ['游戏版本', b.version],
  ['长度', html`${num(b.length)} 字符`],
  [b.kind === 1 ? '原来的半径' : '最大半径', html`${num(b.far, 0)} 米`],
  ...(b.rings.length && b.layers.length ? [['戴森云轨道', num(b.rings.length)]] : []),
]);

export const ballStats = (b) => html`<div>${stats(b.layers.length
  ? [['层数', b.layers.length, '层'], ['节点', b.nodes, '个'], ['框架', b.frames, '根'], ['壳', b.shells, '块']]
  : [['戴森云轨道', b.rings.length, '条']], { short: true })}</div>`;

export const ballHot = () => hotButton({ title: '复制蓝图', sub: '原样复制', act: 'copy', glyph: 'copy' });

/** 要多少火箭和帆。单层的贴到哪层照哪层的半径，数会跟着变 */
export const ballCost = (b) => (b.layers.length ? html`${blockHead({ title: '建满要多少' })}${rowList([['小型运载火箭', b.sp], ...(b.shells ? [['太阳帆', b.cp ?? '算着…']] : [])])}${b.kind === 1 && b.frames ? html`<p class="vw-none-t bl">贴到别的半径，数会变</p>` : ''}${gap()}` : '');
export const layerSay = (l) => `第 ${l.id} 层，${num(l.radius, 0)} 米，${gw(l.watts)} GW`;
export const layerPower = (l) => gw(l.watts);

/** 右栏：建满要多少、先研究什么，再是拆开的每一层（一层一行，从里到外，层号同游戏里的；点了单看那层；只有一层的不拆） */
export const ballSide = (b) => html`<div class="vw-slot" data-slot="cost">${ballCost(b)}</div>${b.level ? html`${blockHead({ title: '贴之前要研究' })}${kvList([['戴森球应力系统', `${b.level} 级`]])}${gap()}` : ''}${b.layers.length > 1
  ? html`${blockHead({ title: '每一层', note: '从里到外' })}<ul class="vw-lys${b.own ? ' own' : ''}">${b.layers.map((l, i) => html`<li><button class="vw-ly" type="button" data-act="floor" data-v="${i + 1}" aria-pressed="false" aria-label="${layerSay(l)}"><canvas class="vw-ly-pic"></canvas><span class="vw-ly-n">${lineBadge(l.id)}</span><span class="vw-ly-r"><b class="num bl">${num(l.radius, 0)}</b><span class="bl">米</span></span><span class="vw-ly-g"><b class="num bl">${layerPower(l)}</b><span class="bl">GW</span></span></button></li>`)}</ul>`
  : b.layers.length ? '' : html`${blockHead({ title: '每条轨道的半径', note: '米' })}<ul class="nx-rows">${[...b.rings].sort((x, y) => x.id - y.id).map((r) => html`<li class="nx-row"><span class="bl num">${r.id}</span><span class="nx-val num bl">${num(r.radius, 0)}</span></li>`)}</ul>`}`;

/** 底栏：总览，再照游戏里的层号从小到大。页签的值是从里数第几层（同右栏） */
export const ballBar = (b, active = 'all') => canvasBar({ tabs: [TABS_ALL, ...(b.layers.length > 1 ? b.layers.map((l, i) => [String(i + 1), String(l.id)]).sort((x, y) => x[1] - y[1]) : [])], active, copyImage: true });
