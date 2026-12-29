// 种子查找器各块的 HTML（纯函数，打包时在 Node 里画架子，页面里换内容也用它）。位置照样图 out/redesign-1217/seed.mjs（5-种子查找器、20-找到种子），
// 右栏、块标题、行照全站统一后的规矩（右栏 264、块标题 12 号灰字、一行 36、图标 24 名字在后 32、数靠右 24）。样式 page.css
import { html, raw } from '../../ui/html.js';
import { blockHead, pasteArea, hotButton } from '../../ui/panel.js';
import { chev } from '../../ui/glyphs.js';
import { icon } from '../../ui/icon.js';
import { num } from '../../lib/format.js';
import { groupsOf, countOn } from './conds.js';
import { markSvg, diagramOf } from './look.js';
import { starName, orbitsOf, itemsOf, captionOf } from './facts.js';
import { pad8, DEFAULTS } from '../../../src/seed-input.js';
import { themeName } from '../../../../src/seed/index.js';
import { tn } from './names.js';

export const resText = (r) => (r <= 0.1 ? '极少' : r >= 100 ? '无限' : `${r} 倍`);
/** 尺寸线上那行：几颗星、资源几倍（点了换，同旧版藏在齿轮后面的两格） */
export const sizeText = (st) => `${st.starCount} 颗星，${st.resource >= 100 ? '资源无限' : st.resource <= 0.1 ? '资源极少' : `${st.resource} 倍资源`}`;

/** 尺寸线（同 ui/panel.js 的 dim，线在字两边断开、不靠字的底色盖住：特效开着时底色是透明的） */
const dimLine = (label, cls) => html`<div class="sd-dimx ${cls}"><i class="nx-arr l"></i><i class="nx-arr r"></i><i class="sd-seg"></i>${label}<i class="sd-seg"></i></div>`;

/** 左上角的种子（样图 5）：「种子」「随机」，8 位大数字（能直接改，下面一道点线），尺寸线上写几颗星、几倍资源，再下面一行提示（填错时） */
export const seedBlock = (st, hint = '') => html`<section class="sd-top sd-seed">
<h2 class="sd-k bl">种子</h2><button class="sd-tr" type="button" data-act="random"><span class="bl">随机</span></button>
<div class="sd-num num bl" contenteditable="plaintext-only" inputmode="numeric" spellcheck="false" role="textbox" aria-label="种子：8 位以内的数字，也能贴游戏里的星区地址" data-act="seed">${pad8(st.seed)}</div>
${dimLine(html`<button class="sd-dimt sd-size" type="button" data-act="size" aria-haspopup="menu"><span class="bl">${sizeText(st)}</span>${chev()}</button>`, 'sd-dim')}
<p class="sd-hint bl" role="status" aria-live="polite">${hint}</p>
</section>`;

/** 找到的种子那一屏的上半（样图 20）：「找到」「改条件」，大数字，尺寸线「个种子都符合」，下面一行写条件 */
export const foundBlock = ({ n, text }) => html`<section class="sd-top sd-found">
<h2 class="sd-k bl">找到</h2><button class="sd-tr" type="button" data-act="conds"><span class="bl">改条件</span></button>
<div class="sd-n num bl">${n}</div>
${dimLine(html`<span class="sd-dimt bl">个种子都符合</span>`, 'sd-dim2')}
<p class="sd-sum">${text}</p>
</section>`;

/** 一格条件：图标 20、字；选中的粗、下面一道粗线；下拉的后面一个小箭头 */
const cell = (c) => html`<button class="sd-cell${c.on ? ' on' : ''}${c.sel ? ' sel' : ''}" type="button" data-act="${c.sel ? 'csel' : 'ctog'}" data-k="${c.k}"${c.sel ? html` aria-haspopup="menu"` : html` aria-pressed="${c.on ? 'true' : 'false'}"`}${c.off ? html` disabled` : ''}>${c.icon ? icon(c.icon) : ''}<span class="bl">${c.label}</span>${c.sel ? chev() : ''}</button>`;

/**
 * 找种子（样图 5 左栏）：块标题「找种子」，右边写选了几条（找过了写找到几个，点了回到那一屏）；三组格子；
 * 下面一行概率、一行提醒（太难找时）
 */
export const condBlock = (w, { found = 0, prob = '', probTip = '', warn = '', go } = {}) => {
  const n = countOn(w);
  const note = found ? `找到 ${found} 个` : n ? `选了 ${n} 条` : '先选条件';
  const { act, title, off } = go ?? { act: 'find', title: '开始找', off: !n };
  return html`<header class="nx-head sd-condhead"><h2 class="bl">找种子</h2>
${found ? html`<button class="nx-note" type="button" data-act="results"><span class="bl">${note}</span></button>` : html`<span class="nx-note bl">${note}</span>`}
<button class="sd-find" type="button" data-act="${act}"${off ? html` disabled` : ''}><span class="bl">${title}</span>${act === 'find' ? arrow() : ''}</button></header>
<div class="sd-groups">${groupsOf(w).map((g) => html`<div class="sd-grp"><h3 class="sd-gt"><span class="bl">${g.title}</span></h3><div class="sd-cells">${g.cells.map(cell)}</div></div>`)}</div>
<div class="sd-line"><span class="sd-prob bl" title="${probTip}">${prob}</span></div>
<p class="sd-warn" role="status"${warn ? '' : html` hidden`}>${warn}</p>`;
};

const arrow = () => raw('<svg class="nx-g sd-arr" width="15" height="12" viewBox="-1 -1 15 12" aria-hidden="true"><path d="M0 5h13m-5-5l5 5l-5 5"/></svg>');
/** 找到的种子（样图 20）：一行一个，种子号 18 号，现在看的那个粗、浅底、左边一道深色条；最后一行小字 */
export const resultList = (list, { current, foot }) => html`<ul class="sd-res">${list.map((r) => html`<li><button class="sd-ri${r.seed === current.seed && r.starCount === current.starCount ? ' on' : ''}" type="button" data-act="result" data-seed="${r.seed}" data-stars="${r.starCount}" title="${r.line}"${r.seed === current.seed && r.starCount === current.starCount ? html` aria-current="true"` : ''}><span class="sd-rn num bl">${pad8(r.seed)}</span>${arrow()}</button></li>`)}</ul>
<div class="sd-line"><span class="sd-rf bl">${foot}</span></div>`;

/** 左下角那块：开始找 / 再找 10 个 / 停下（同生成器左下角，72 高、上面一道外框线） */
export const goBlock = ({ title, sub, act, off = false }) => html`<div class="sd-go${off ? ' off' : ''}">${pasteArea({ title, sub, act })}</div>`;

/** 顶上一排四格（同全站读数：小字 72、数 104；格子之间一小段竖线）。值不是数的用粗字，后面跟一个灰的单位 */
export const statsRow = (cells) => html`<div class="nx-stats short sd-stats">${cells.map(([k, v, u]) => html`<div class="nx-stat"><span class="nx-stat-k bl">${k}</span>${/^[\d.,]+$/.test(v)
  ? html`<div class="nx-stat-v num bl">${v}${u ? html`<span class="nx-unit">${u}</span>` : ''}</div>`
  : html`<div class="nx-stat-t bl">${v}${u ? html`<span class="nx-unit sd-u">${u}</span>` : ''}</div>`}</div>`)}</div>`;

/** 右上角「复制种子」（每页唯一的橙色） */
export const copyHot = (seed, copied = false) => hotButton({ title: copied ? '已复制' : '复制种子', sub: pad8(seed), act: 'copy', glyph: 'copy' });

const right7 = () => raw('<svg class="nx-g sd-chr" width="6" height="9" viewBox="-1 -1 6 9" aria-hidden="true"><path d="M0 0l4 3.5l-4 3.5"/></svg>');

/**
 * 右栏上面：选中那颗星（样图 5 右上）。块标题是星名，右边「进去看」（进它的星系，已经在里面时不出）；
 * 中间一张小图（行星按轨道排，名字下面挂珍奇和气体的图标），下面一两行说明
 */
export function starBlock(s, { night = false, inside = false, w = 264 } = {}) {
  const orbits = orbitsOf(s), d = diagramOf(s, orbits, { night, x1: w - 24 });
  const cap = captionOf(s);
  const moons = []; // 已经摆好的卫星名：两颗挨得近、字会叠时，后一个往上挪一行
  const lab = (l) => {
    const name = tn(l.p.theme), half = [...name].reduce((w, c) => w + (/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(c) ? 12 : 6.6), 0) / 2; // 拉丁、俄文按字母宽算
    const x = l.moon ? Math.min(Math.max(l.x, 24 + half), w - 12 - half) : l.x; // 卫星的名字写在小圈外面，别出了栏
    let y = l.y;
    if (l.moon) {
      for (const m of moons) if (Math.abs(m.y - y) < 12 && Math.abs(m.x - x) < m.half + half + 4) y = m.y - 12;
      moons.push({ x, y, half });
    }
    return html`<span class="sd-dl${l.bold ? ' b' : ''}${l.moon ? ' m' : ''} bl" title="${name}" style="left:${+x.toFixed(2)}px;top:${+y.toFixed(2)}px;--w:${Math.max(24, Math.round(l.w))}px">${name}</span>`;
  };
  const its = (it) => {
    const list = itemsOf(it.p), fit = Math.max(1, Math.floor(it.w / 17));
    return list.length ? html`<span class="sd-di" style="left:${+it.x.toFixed(2)}px;top:${it.y}px">${list.slice(0, fit).map((n) => html`<span title="${n}">${icon(n, 16)}</span>`)}</span>` : '';
  };
  return html`<section class="sd-star${cap.length > 1 ? ' two' : ''}" aria-label="选中的星">
<header class="nx-head"><h2 class="bl">${starName(s)}</h2>${inside ? '' : html`<button class="nx-note" type="button" data-act="enter"><span class="bl">进去看</span>${right7()}</button>`}</header>
<svg class="sd-dg" width="${w}" height="168" viewBox="0 48 ${w} 168" aria-hidden="true">${raw(d.svg)}</svg>
<div class="sd-dls">${d.labels.map(lab)}${d.items.map(its)}</div>
${cap.map((t, i) => html`<p class="sd-cap bl" title="${t}" style="--j:${cap.length - 1 - i}">${t}</p>`)}
</section>`;
}

/** 右栏下面：珍奇离母星多远（只写数），隔一道线再是五种特殊恒星。点珍奇那行在星图上亮出它，点恒星那行选中最近那颗 */
export function nearBlock({ rares, stars }, { focus = null, night = false } = {}) {
  const row = (r) => {
    const on = r.kind === 'rare' && r.key === focus;
    const who = !r.star ? '' : r.star.index ? starName(r.star) : '母星系';
    const v = !r.star ? html`<span class="sd-none bl">没有</span>` : html`<span class="nx-val num bl">${r.star.index ? num(r.d, 1).replace(/^(\d+)$/, '$1.0') : '0'}</span>`;
    return html`<li><button class="nx-row sd-near${on ? ' on' : ''}" type="button" data-act="near" data-kind="${r.kind}" data-key="${r.key}"${r.star ? html` data-star="${r.star.index}"` : html` disabled`}${r.kind === 'rare' ? html` aria-pressed="${on ? 'true' : 'false'}"` : ''}>${r.icon ? icon(r.icon) : raw(markSvg(r.key, night))}<span class="sd-nn bl">${r.label}</span><span class="sd-nw bl">${who}</span>${v}</button></li>`;
  };
  return html`${blockHead({ title: '珍奇离母星多远', note: '光年' })}<ul class="sd-nears">${rares.map(row)}</ul><ul class="sd-nears sd-nears2">${stars.map(row)}</ul>`;
}

/** 底栏（样图 5，样子不变）：看多远四档、图例、特效珍奇连线三个勾 */
export const RANGES = [['1', '星系'], ['6', '6 光年'], ['12', '12 光年'], ['all', '全部']];
const LEGEND = [['O、B', 'B'], ['A、F', 'F'], ['G', 'G'], ['K', 'K'], ['M', 'M']];
export const mapBar = ({ tab = '12', fx = false, rare = true, con = true, conOff = false, fxOff = false, fxTip = '' } = {}) => html`<div class="nx-cbar sd-bar">
<span class="sd-bk bl">看多远</span>
<div class="sd-tabs" role="group" aria-label="看多远">${RANGES.map(([v, t]) => html`<button type="button" class="${v === tab ? 'on' : ''}" aria-pressed="${v === tab ? 'true' : 'false'}" data-act="range" data-v="${v}"><span class="bl">${t}</span></button>`)}</div>
<div class="sd-lg" aria-label="图例"><span class="sd-lgk"><span class="bl">恒星类型</span></span>${LEGEND.map(([t, k]) => html`<span class="sd-lgi"><svg width="12" height="12" viewBox="-6 -6 12 12" aria-hidden="true"><circle class="sk-${k} pp-lg" r="5"/></svg><span class="bl">${t}</span></span>`)}</div>
<div class="sd-tg">${[['fx', '特效', fx, fxOff], ['rare', '珍奇', rare, false], ['con', '连线', con, conOff]].map(([k, t, on, off]) => html`<button type="button" class="sd-tgb${on ? ' on' : ''}" data-act="tog" data-v="${k}" aria-pressed="${on ? 'true' : 'false'}"${off ? html` disabled` : ''}${k === 'fx' && fxTip ? html` title="${fxTip}"` : ''}${k === 'fx' ? html` title="${fxOff ? '这个浏览器画不了星云' : '原来网站的星空：星云、写实的星球、星星闪烁'}"` : ''}><i class="sd-box" aria-hidden="true"></i><span class="bl">${t}</span></button>`)}</div>
</div>`;

/** 手机上星图那页顶上（样图 8）：种子号 48 号，右边「随机」「开始找」 */
export const phoneSeed = (st) => html`<div class="sd-phs"><span class="sd-phn num bl">${pad8(st.seed)}</span><button class="sd-pha" type="button" data-act="random"><span class="bl">随机</span></button><button class="sd-phb" type="button" data-act="ph-find"><span class="bl">开始找</span></button></div>`;

export { DEFAULTS };
