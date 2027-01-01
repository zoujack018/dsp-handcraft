// 球体蓝图生成器页面上的一块块（纯函数：数据 → HTML），main.js 往格子里填。左栏挑分类、拖滑杆、一排排候选的小图，中间一颗能转的球，下面配颜色，右栏复制和每一层；整页的架子在 view.js
import { html, raw } from '../../ui/html.js';
import { dim, kvList, stats } from '../../ui/panel.js';
import { redo } from '../../ui/glyphs.js';
import { num } from '../../lib/format.js';
import { slideOf } from './crop.js';
import { span } from './words.js';
import { GAP, NOTCH, opposed, SIZE, STEP } from '../../../../src/sphere/reach.js';
import { beltHalf } from '../../../../src/sphere/lens.js';
import { chain } from '../../../../src/sphere/vec.js';

export const gw = (w) => num(w / 1e9, w < 1e8 ? 3 : w < 1e10 ? 2 : 1);
export const pickOne = (name, options, value, cls = '') => html`<div class="sp-seg${cls ? ` ${cls}` : ''}" role="radiogroup">${options.map(([v, t]) => html`<button type="button" role="radio" aria-checked="${String(v) === String(value)}" class="${String(v) === String(value) ? 'on' : ''}" data-act="set" data-k="${name}" data-v="${v}"><span class="bl">${t}</span></button>`)}</div>`;
/** 分类：推荐是多层和单层混着来。单层是一层盖住整颗球，窄带是只围一圈的 */
export const KINDS = [['mix', '推荐'], ['sail', '太阳帆'], ['band', '窄带'], ['one', '单层'], ['many', '多层'], ['own', '定制']];
export const kindBlock = (s) => pickOne('kind', KINDS, s.kind, 'kinds');

/** 四种颜色各叫什么：1、2、3 照面积从大到小，4 是框架和节点 */
export const COLORS = ['颜色 1', '颜色 2', '颜色 3', '框架'];
const hex = (c) => `#${c.map((x) => x.toString(16).padStart(2, '0')).join('')}`;
export const topBlock = (s, star = '母星系') => html`<label class="sp-lum">
  <span>恒星光度</span>
  <span class="sp-star"><span>${star}</span><span class="sp-factor"><i>×</i><input class="num" inputmode="decimal" data-in="lum" aria-label="恒星光度" autocomplete="off" value="${s.lum}">${glyph('M3 16l1-4 10-10 3 3L7 15l-4 1zm9-12 3 3')}</span></span>
</label>`;
const swatch = (p) => html`${[...p.tones, p.line].map((c) => html`<i style="${raw(`background:${hex(c)}`)}"></i>`)}`;
/** names 配色按这一批的次序（一行排开，横着滑看更多），shown 四种颜色现在各是什么，used 这颗球用不用得上，from 选了哪一套现成的（null 是一颗一套，再点一下选中的那套就回到这样），own 自己挑过颜色，lead 摆在最前面的一块（DIY 写正在给谁换），moves 能换颜色的地方占几成，off 没有东西可换；三种颜色都用不上才叫固定 */
export const colorBlock = (info, { names, shown, used, from, own, moves, lead = '', off = false }) => html`<div class="sp-colors"${off ? raw(' inert') : ''}>${lead}<div class="sp-wells">${COLORS.map((t, i) => html`<label class="${used[i] ? '' : 'off'}"><i style="${raw(`background:${hex(shown[i])}`)}"></i><input type="color" data-color="${i}" value="${hex(shown[i])}"${used[i] ? '' : raw(' disabled')}><span>${t}</span></label>`)}</div>
<div class="sp-pals">${names.map((k) => { const p = info.palettes[k], it = from === k && !own; return html`<button type="button" class="sp-pal${it ? ' on' : ''}" aria-pressed="${it}" data-act="palette" data-v="${k}"><b>${swatch(p)}</b><span>${p.name}</span></button>`; })}</div><div class="sp-own"><button type="button" class="sp-swap" data-act="swap">${redo()}换一组配色</button>${moves < 0.8 ? html`<small>${used.slice(0, 3).some(Boolean) ? '有些颜色固定' : '颜色固定'}</small>` : ''}</div></div>`;
export const slide = (k, label, value, unit, [min, max, step], at = String(value).replace(/,/g, '')) => html`<label class="sp-slide"><span>${label}</span><b class="num">${value}</b><small>${unit}</small><input type="range" data-slide="${k}" min="${min}" max="${max}" step="${step}" value="${at}"></label>`;
const wideNote = (half) => `度，应力系统 ${Math.ceil(half / 15)} 级`;
/** 窄带：一圈几格、多宽、半径。b 是正看着的那条 */
export const bandBlock = (s, info, b) => html`<div class="sp-slides">${slide('n', '一圈', b?.n ?? info.times[0], '格', info.spans[b?.id] ?? [...info.times, 1])}${slide('half', '上下各', s.half, wideNote(s.half), [...info.wide, 1])}${slide('radius', '半径', num(s.radius), '米', [4000, 60000, 500])}</div>`;
/** 里面最快的一层比外面最慢的一层快几倍：游戏里转多快只看半径 */
const faster = (b) => { const r = b.layers.map((l) => l.radius); return (Math.max(...r) / Math.min(...r)) ** 1.5; };
/** 整球：最外一层的半径，里面的跟着等比放大缩小；多层的还有转速差，往左隔层反转，往右同向。b 是正看着的那颗，least 是它最小能到多少；还没出来的先淡着 */
export const sizeBlock = (s, b) => { const most = b?.least ? Math.max(b.least, s.size ?? ordered(b).at(-1).radius) : null; const many = b?.layers.length > 1; return html`<div class="sp-slides${many ? ' two' : ''}${most ? '' : ' off'}"${most ? '' : raw(' inert')}>${slide('size', many ? '最大半径' : '半径', most ? num(most, 0) : '–', '米', [b?.least ?? SIZE[0], SIZE[1], STEP], most ?? SIZE[0])}${many ? slide('gap', '转速差', num(faster(b), 1), (s.gap ? s.gap < 0 : opposed(b.sphere.layers)) ? '倍，反转' : '倍，正转', [...GAP, NOTCH], s.gap) : ''}</div>`; };
/** 写在窄带上的字：多宽、半径。两根并排，小图少让一点地方 */
export const wordBlock = (s, info) => html`<div class="sp-slides two">${slide('half', '上下各', Math.max(info.wordy[0], s.half), '度', [...info.wordy, 1])}${slide('radius', '半径', num(s.radius), '米', [4000, 60000, 500])}</div>`;
/** 太阳帆：打多少张、最大那条轨道的半径。张数差得太大，一档一档跳 */
export const SAILS = [1e3, 2e3, 5e3, 1e4, 2e4, 3e4, 5e4, 8e4, 1e5, 1.5e5, 2e5, 3e5, 5e5, 8e5, 1e6];
export const sailBlock = (s) => html`<div class="sp-slides">${slide('sails', '太阳帆', num(s.sails), '张', [0, SAILS.length - 1, 1], SAILS.indexOf(s.sails))}${slide('orbit', '最大半径', num(s.orbit), '米', [6000, 60000, 500])}</div>`;
/** 提示放在文件框后面：它出现、消失的时候，正开着选择窗的文件框不能被换掉 */
export const artBlock = (s) => html`<div class="sp-art"><input class="sp-text" data-in="text" maxlength="16" value="${s.text}" placeholder="打几个字，比如 戴森球" aria-label="在球上写字">${s.pics[0] ? html`<div class="sp-two"><button type="button" class="sp-file" data-act="crop" aria-pressed="${s.crop}">${s.crop ? '收起裁剪' : '裁剪图片'}</button><button type="button" class="sp-file" data-act="nopic">去掉图片</button></div>` : html`<button type="button" class="sp-file" data-act="file" data-v="0">${s.badFile || '放图，一张两张都行'}</button>`}<input type="file" accept="image/*" multiple hidden>${s.pics[0] && s.badFile ? html`<small class="sp-bad">${s.badFile}</small>` : ''}</div>`;
/** 裁剪：前后拼、带腰带的给两个圆，绕一圈的给一个长框。背面没放图就借正面那张 */
const face = (s, way, i) => { const pic = s.pics[i], cut = s.cuts[way === 'round' ? 2 : i], t = way === 'round' ? '绕一圈' : ['正面', '背面'][i]; return html`<figure class="${way}"><figcaption><b>${t}</b>${pic ? html`<button type="button" data-act="turn" data-v="${i}">转 90°</button><button type="button" data-act="file" data-v="${i}">换图</button>${i ? html`<button type="button" data-act="nopic" data-v="1">去掉</button>` : ''}` : html`<button type="button" data-act="file" data-v="1">放第二张</button>`}</figcaption><canvas data-crop="${way === 'round' ? 2 : i}" width="480" height="${way === 'round' ? 264 : 480}"${pic ? raw(' tabindex="0"') : raw(' data-act="file" data-v="1"')} aria-label="${pic ? `${t}：拖动挪位置，滚轮缩放` : '放第二张'}"></canvas>${pic ? html`<input type="range" data-zoom="${way === 'round' ? 2 : i}" aria-label="${t}放大" min="0" max="100" value="${slideOf(pic, cut.zoom)}">` : html`<small>没放第二张，先用正面这张</small>`}</figure>`; };
export const cropBlock = (s, b) => html`${b.way === 'round' ? face(s, 'round', 0) : html`${face(s, 'two', 0)}${face(s, 'two', 1)}`}<div class="sp-seam">${slide('seam', b.belt ? '腰带宽' : '接缝过渡', b.belt ? Math.round(beltHalf(s.seam) * 2) : s.seam * 2, '度', [0, 25, 1], s.seam)}</div>`;

/** 顶栏的数，叫法照游戏的戴森球面板。有壳的帆全吸进壳里，发电都算戴森壳的，没有戴森云；太阳帆那类只有戴森云。用不上的不写，免得摆个 0 */
export const statsBlock = (c, cloud = !!c?.rings, solo = false) => stats([['太阳帆', c ? c.sails : '–', ''], ...(cloud ? [['戴森云发电', c ? gw(c.cloud) : '–', c ? 'GW' : '']] : [['小型运载火箭', c ? c.rockets : '–', ''], [solo ? '整球发电' : '戴森壳发电', c ? gw(c.watts) : '–', c ? 'GW' : '']])], { short: true });

// 按钮的叫法照游戏（Locale 2052：粘贴戴森壳蓝图代码）。单层的那份贴进选中的空层，半径用那一层的
const STEPS = ['打开戴森球面板，选好恒星，球里不能有节点', '在「所有层级」那里点「粘贴蓝图代码」', '只要一层的：选中一个空的层，点那一层的「粘贴蓝图代码」'];
/** 反着转的层单抄出来是翻回去的（generate.js 的 textOf），朝向也写翻回去的 */
const upright = (l) => (l.back ? { ...l, rot: chain(l.rot, [1, 0, 0, 0]) } : l);
/** 单层蓝图贴进一个空的层，大小照那一层的半径 */
const ONE = (c) => { const [tilt, node] = leanOf(c.sphere.layers[0].rot), r = num(c.layers[0].radius, 0); return ['打开戴森球面板，选好恒星', node == null ? `加一个空的层，半径调成 ${r} 米，轨道倾角 ${tilt} 度` : `加一个空的层，半径调成 ${r} 米，轨道倾角 ${tilt} 度，升交点经度 ${node} 度`, '选中这一层，点「粘贴蓝图代码」']; };
/** [轨道倾角, 升交点经度]，正着的没有后一个。单层的蓝图不带朝向，加层的窗口一打开又是随机填的，正着的也要写 0。游戏的 Euler(0, -升交点经度, -倾角) 把正上方转到这一层的轴 */
export function leanOf([x, y, z, w] = [0, 0, 0, 1]) {
  const up = [2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w)], tilt = Math.round((Math.acos(Math.max(-1, Math.min(1, up[1]))) * 180) / Math.PI);
  return tilt % 180 === 0 ? [tilt] : [tilt, (Math.round((Math.atan2(up[2], up[0]) * 180) / Math.PI) + 360) % 360];
}
/** 戴森云的轨道不在层级那边贴 */
const CLOUD = ['打开戴森球面板，选好恒星', '在「戴森云」那里点「粘贴蓝图代码」，原来的轨道会换掉', '弹射器各选一条轨道，帆就排成这样'];
/** 复制的是哪一种，写在按钮下面 */
export const COPIES = { 1: '单层', 2: '所有层级', 3: '戴森云' };
const grid = (w) => span(gw(w * 0.58), gw(w * 0.777));
const steps = (list) => html`<ol class="sp-how">${list.map((t) => html`<li>${t}</li>`)}</ol>`;
export const glyph = (d) => html`<svg viewBox="0 0 20 20" height="16" width="16" aria-hidden="true"><path d="${d}"/></svg>`;
export const loop = () => glyph('M16.5 8a7 7 0 1 0-.3 5M17 3v5h-5');
export const ordered = (ball) => [...ball.layers].sort((a, b) => a.radius - b.radius);

// 收藏的单层保留来源层号。名字太长时只缩短前面的图案名。
const patternName = (name) => {
  const parts = /^(.*) · (\d+)$/.exec(name);
  return parts ? html`<span class="sp-source"><b>${parts[1]}</b><i>${`· ${parts[2]}`}</i></span>` : html`<span>${name}</span>`;
};
export function titleBlock(c, single, palette, shown) {
  if (!c) return '';
  const label = single ? `第 ${single.id} 层` : c.rings ? '戴森云' : c.layers.length === 1 ? '单层' : `${c.layers.length} 层`;
  return html`<div class="sp-tone">
    ${palette ? html`<span>${palette}</span>` : ''}
    ${single ? html`<button type="button" data-act="all" aria-label="返回整球">${label}<i>×</i></button>` : html`<span>${label}</span>`}
  </div>
  <div class="sp-ident"><h2>${patternName(c.name)}</h2>${palette ? html`<b class="sp-chips" aria-hidden="true">${shown.filter(Boolean).map((rgb) => html`<i style="${raw(`background:${hex(rgb)}`)}"></i>`)}</b>` : ''}</div>`;
}
export const tabs = (diy, amount = 0) => html`
  <div class="sp-tabs">
    <button type="button" data-act="browse" aria-pressed="${String(!diy)}">浏览</button>
    <button type="button" data-act="diy" aria-pressed="${String(diy)}">DIY${diy && amount ? html`<span class="num">${amount}</span>` : ''}</button>
  </div>`;
export const library = () => html`${tabs(false)}
  <button type="button" data-act="more">${loop()}<span>换一批</span></button>`;
const noFavorites = () => html`<div class="sp-empty" role="status"><b>还没有收藏单层图案</b><span>在浏览里点按书签</span><button type="button" data-act="browse">浏览图案</button></div>`;
const pad = (i) => String(i).padStart(2, '0');
export const controls = (index, n, spin, editing, only) => html`
  ${editing ? html`<button type="button" data-act="compare">${only == null ? `第 ${editing.layer} 层` : '查看整球'}</button>` : index < 0 ? html`<span></span>` : html`<div>
    <button type="button" aria-label="前一款" data-act="step" data-v="-1">${glyph('M12 4l-6 6 6 6')}</button>
    <span class="num">${pad(index + 1)} / ${pad(n)}</span>
    <button type="button" aria-label="后一款" data-act="step" data-v="1">${glyph('M8 4l6 6-6 6')}</button>
  </div>`}
  <button type="button" data-act="spin">${glyph(spin ? 'M7 4v12m6-12v12' : 'M6 4l9 6-9 6Z')}<span>${spin ? '暂停' : '自转'}</span></button>`;

function layerTable(c, list, only, editing, saved) {
  return html`<section class="sp-layers">
  <div class="sp-cap"><h2>球层</h2></div>
  <div class="sp-columns"><span>单看</span><span>半径 · 米</span><span>发电 · GW</span></div>
  <ul>${list.map((l, k) => {
    const change = c.changes?.[l.id];
    return html`<li class="${only === k ? 'watch' : ''}${editing === l.id ? ' editing' : ''}">
      <div class="sp-layer-row">
        <button type="button" class="sp-ly" data-act="only" data-v="${k}" aria-pressed="${String(only === k)}">
          <canvas data-mini="${k}" width="156" height="156"></canvas>
          <span>${`第 ${l.id} 层`}</span><b class="num">${num(l.radius, 0)}</b><b class="num">${gw(l.watts)}</b>
        </button>
      </div>
      ${change || only === k ? html`<div class="sp-actions">
        ${change ? html`<span>${change.name}</span><button type="button" data-act="restore" data-v="${l.id}">还原</button>` : ''}
        ${only === k ? html`<button type="button" class="sp-change" data-act="edit" data-v="${l.id}" aria-label="${`替换第 ${l.id} 层`}" aria-pressed="${String(editing === l.id)}">替换</button>
          <button type="button" data-act="saveLayer" data-v="${l.id}" aria-pressed="${String(saved)}">${saved ? '取消收藏' : '收藏'}</button>
          <button type="button" data-act="copy1" data-v="${l.id}">复制这层</button>` : ''}
      </div>` : ''}
    </li>`;
  })}</ul></section>`;
}

export const SHELL_NAMES = ['蜂巢', '拼花', '星芒', '青海波', '十字', '电路', '三角'];
export function shellBlock(ball, list, only) {
  if (ball.rings) return '';
  const single = list[only];
  const layers = ball.sphere.layers.filter((l) => l.shells.length && (!single || l.id === single.id));
  if (!layers.length) return '';
  // 0 留到导出时抽取，1–7 对应游戏里的 0–6。各层不同就不高亮整球的样片。
  const ids = new Set(layers.map((l) => (ball.shellStyles?.[l.id] ?? -1) + 1));
  const current = ids.size === 1 ? [...ids][0] : null;
  return html`<section class="sp-shells">
    <h2>壳纹</h2>
    <div class="sp-samples" role="group" aria-label="壳纹">
      ${['导出时随机', ...SHELL_NAMES].map((name, i) => html`<button type="button" data-act="shell" data-v="${i}" aria-pressed="${String(i === current)}" aria-label="${i ? `壳纹 ${i}` : '导出时随机'}" title="${name}">
        ${i ? html`<canvas width="132" height="132" data-motif="${i - 1}" aria-hidden="true"></canvas>` : html`<span class="sp-random">随机</span>`}
        <span class="num">${i}</span>
      </button>`)}
    </div>
  </section>`;
}

/** 展签：这颗照什么画的，只写作品、作者、一句来历。o 见 origins.js，没有出处的不写 */
export const originBlock = (o) => (o ? html`<section class="sp-origin">
    <h2><a href="${o.url}" target="_blank" rel="noopener noreferrer">${o.work}</a></h2>
    ${o.by ? html`<p class="sp-by">${o.by}</p>` : ''}
    <p>${o.why}</p>
  </section>` : '');

/** table 换掉球层那张表（DIY 的能改，见 diy-parts.js） */
export function sideBlock(c, _star, only = null, editing = null, open = false, saved = false, origin = null, table = null) {
  if (!c) return '';
  const list = ordered(c), single = list[only], many = list.length > 1;
  if (table && !list.length) return table;
  const items = c.rings ? [['轨道', `${c.rings.length} 条轨道`], ['最大半径', `${num(Math.max(...c.rings.map((o) => o.radius)), 0)} 米`], ['每分钟要补帆', span(...c.refill.map((n) => num(n, 0)))]] :
    [['应力系统', `${c.level} 级`], ['最大半径', `${num(list.at(-1).radius, 0)} 米`], ['节点', num(c.sphere.layers.reduce((a, l) => a + l.nodes.length, 0))], ['壳', num(c.sphere.layers.reduce((a, l) => a + l.shells.length, 0))]];
  const how = c.rings ? CLOUD : c.sphere.kind === 1 ? ONE(c) : STEPS.slice(0, 2);
  return html`<div class="sp-live"><span>电网收到</span><b><span class="num">${grid(c.rings ? c.cloud : c.watts)}</span> GW</b></div>
    ${table ?? ''}${!table && !c.rings && list.length ? layerTable(c, list, only, editing, saved) : ''}
    ${shellBlock(c, list, only)}
    ${originBlock(origin)}
    <section class="sp-build"><h2>${c.rings ? '戴森云' : '建造条件'}</h2>${kvList(items)}</section>
    <details class="sp-howto"${open ? raw(' open') : ''}><summary>怎么贴</summary>
    ${many && single ? html`<h3>${`第 ${single.id} 层`}</h3>${steps(ONE({ layers: [single], sphere: { layers: [upright(c.sphere.layers.find((l) => l.id === single.id))] } }))}<h3>整球</h3>` : ''}
    ${steps(how)}</details>`;
}

// 收藏和选图各自响应，点书签不切换主图，也不替换正在编辑的球层。
/** DIY 的小图上多一个加号，看得出点了就加到球上；正在换掉一层的时候是一对来回的箭头（用户 2026/12/31：「左侧应该加一个加号一样的东西，提示一下用户，这个可以加进来」） */
const SIGNS = { add: ['加到球上', 'M10 4.5v11M4.5 10h11'], swap: ['替换', 'M4 7.5h11.5L12.5 4.5M16 12.5H4.5l3 3'] };
const sign = (k) => html`<i class="sp-add" role="img" aria-label="${SIGNS[k][0]}">${glyph(SIGNS[k][1])}</i>`;
const pattern = (key, name, active, action, does = null) => html`<button type="button" title="${name}" class="sp-th${active ? ' on' : ''}" data-act="${action}" data-v="${key}" aria-pressed="${String(active)}"><canvas width="232" height="232"></canvas>${patternName(name)}${does ? sign(does) : ''}</button>`;
const bookmark = (key, { count, liked }) => html`<button type="button" class="sp-bookmark${count >= 100 ? ' large' : ''}" data-act="bookmark" data-v="${key}" aria-label="${liked ? '取消收藏' : '收藏'}" aria-pressed="${String(liked)}">
  <span class="num">${num(count, 0)}</span>${glyph('M4 3.5Q4 2 5.5 2h9Q16 2 16 3.5V18l-6-4.3L4 18Z')}</button>`;
const waiting = () => html`<span class="sp-wait">还在出…</span>`;
const unsaved = () => ({ count: 0, liked: false });
const tile = (key, ball, active, action, read, does) => { const mark = read?.(ball, key); return html`<div class="sp-tile">${pattern(key, ball.name, active, action, does)}${mark ? bookmark(key, mark) : ''}</div>`; };
/** read 不给就都当没收藏，给 null 就不画书签。does 是点一张会怎样：add 加到球上，swap 换掉一层，不给就只是看 */
export const strip = (balls, on, busy, read = unsaved, does = null) => html`${balls.map(({ key, ball }) => tile(key, ball, key === on, 'pick', read, does))}${busy ? waiting() : ''}`;
export const editor = ({ layer, options, busy, error, saved }, change, read = unsaved) => html`
  <div class="sp-library">${tabs(saved, busy ? 0 : options.length)}<button type="button" data-act="finish">完成</button></div>
  <div class="sp-editlead">${saved ? html`<span>收藏的单层图案</span>` : html`<span>单层图案</span><button type="button" data-act="options">${loop()}<span>换一批</span></button>`}</div>
  <div class="nx-scroll sp-strip">
    ${options.map(({ choice, ball }) => tile(choice, ball, change?.choice === choice && change.seed === ball.seed, 'replace', read))}
    ${busy ? waiting() : saved && !options.length ? noFavorites() : ''}
  </div>
  <div class="sp-editfoot"><span role="status">${error || change?.name || ''}</span><button type="button" data-act="restore" data-v="${layer}"${change ? '' : raw(' disabled')}>换回原图案</button></div>`;

/** 画布上的球多大：上面留出直径那条线（下面留一样多，球还在正中）。margin 是球占短边几成（globe.js 的 frame），wide 画出来多宽，fits 放大了碰着线就不写直径 */
export function room(w, h, zoom, phone) {
  const m = Math.min(w, h), top = phone ? 44 : 64, margin = Math.max(0.1, Math.min(0.9, (h - 2 * top) / m, (w - 32) / m)), wide = margin * zoom * m;
  return { margin, wide, fits: wide <= Math.min(w - 16, h - 2 * top + 8) };
}
export const rulerOf = (radius) => dim(`直径 ${num(2 * radius, 0)} 米`);
