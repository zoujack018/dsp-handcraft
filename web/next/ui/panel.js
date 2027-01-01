// 栏里的块（样式 panel.css）：块标题、一项一行、名字和值一行、两列小块、左上角的目标（或产出）、尺寸线、
// 橙色「下一步」、顶上一排读数、三选一、蓝图字符串框、放蓝图进来的那一块、检查。
// 都是纯函数：给数据，出 HTML。点了做什么由页面用 data-act 接（一个块一个监听，不给每行挂）
import { numEm } from './digit.js';
import { html } from './html.js';
import { again, chev, cross, plus, minus, go, copy, find, check } from './glyphs.js';
import { icon, labelOf } from './icon.js';
import { num, rateText } from '../lib/format.js';

/** 块标题：12 号灰字；note 是右边的小字（act 给了就是按钮），chev 带小箭头，cls 加在 header 上（open：小箭头朝上） */
export const blockHead = ({ title, note = '', act = '', chev: arrow = false, cls = '' }) => html`<header class="nx-head${cls ? ` ${cls}` : ''}"><h2 class="bl">${title}</h2>${note
  ? (act ? html`<button class="nx-note" type="button" data-act="${act}"><span class="bl">${note}</span>${arrow ? chev() : ''}</button>` : html`<span class="nx-note"><span class="bl">${note}</span></span>`)
  : ''}</header>`;

/** 块和块之间多空的那一点（8） */
export const gap = () => html`<div class="nx-gap"></div>`;

/** 一项一行：[名字, 数]；pick(名字) 为真的那行能点开换（带小箭头） */
export const rowList = (items, { pick = () => false, act = 'row' } = {}) => html`<ul class="nx-rows">${items.map(([name, value]) => {
  const p = pick(name);
  const label = labelOf(name), key = typeof name === 'object' ? name.key ?? label : name;
  return html`<li class="nx-row${p ? ' pick' : ''}"${p ? html` data-act="${act}" data-name="${key}" tabindex="0" role="button" aria-haspopup="menu"` : ''}>${icon(name)}<span class="bl">${label}</span>${p ? chev() : ''}${value === '' || value == null ? '' : html`<span class="nx-val num bl">${typeof value === 'number' ? num(value) : value}</span>`}</li>`;
})}</ul>`;

/** 名字和值一行（没有图标）：[名字, 值]，值靠右、灰一点 */
export const kvList = (items) => html`<ul class="nx-rows">${items.map(([k, v]) => html`<li class="nx-row nx-kv"><span class="bl">${k}</span><span class="nx-kv-v bl"${typeof v === 'string' && v.length > 14 ? html` title="${v}"` : ''}>${v}</span></li>`)}</ul>`;

/** 两列的小块（外部供应）：每块一个 ×，点了去掉这一样 */
export const chips = (names, { act = 'unchip' } = {}) => {
  const rows = [];
  for (let i = 0; i < names.length; i += 2) rows.push(names.slice(i, i + 2));
  return html`<div class="nx-chips">${rows.map((pair) => html`<div class="nx-chiprow">${pair.map((name) => html`<div class="nx-chip">${icon(name)}<span class="bl">${name}</span><button class="nx-chip-x" type="button" data-act="${act}" data-name="${name}" aria-label="不当外部供应：${name}">${cross()}</button></div>`)}</div>`)}</div>`;
};

/** 尺寸线：两头短竖线和箭头，中间是字（单位） */
export const dim = (label) => html`<div class="nx-dim"><i class="nx-arr l"></i><i class="nx-arr r"></i><span class="nx-dim-t bl">${label}</span></div>`;

/** 大数字多大：两位 128，再长就缩，总宽不超过 172，和右边的加减按钮空开 8（原来 188，四位数时末位压在按钮底下，用户 12/25）。数字多宽见 digit.js */
export const bigSize = (text) => +Math.min(128, 172 / Math.max(0.1, numEm(text))).toFixed(2);
/** 加号的顶：和数字的顶齐，数字长了字变小、加号跟着往下，最低到 120（和减号空 8）；dy 是好几样目标时整体往下挪的 */
export const plusTop = (z, dy = 0) => Math.min(204 - Math.round(z * 0.72), 120) + dy;

/** 左上角的大数字块：生成器、计算器是「目标产物」（能换、能加减、能添加目标），预览器是「产出」（只看）。
 *  pick 名字能点开换，pm 带加减，add 是最下面那行（null 不要，块矮 30） */
export const targetBlock = ({ label = '目标产物', name, rate, unit = '个 / 分钟', pick = true, pm = true, add = '＋ 添加目标', empty = '', editable = false, rateLabel = '每分钟要多少', goals = null, remove = '', full = false }) => {
  // 还没有东西（预览器没贴蓝图、这张图不出东西）：只写标签和一行淡字
  if (name == null) return html`<section class="nx-target${add ? '' : ' short'}"><div class="nx-tin"><h2 class="nx-label bl">${label}</h2><p class="nx-tempty bl">${empty}</p></div></section>`;
  // 能改的那个一般写到 4 位小数，舍到零的再多写几位；只看的照全站一位
  const text = typeof rate === 'number' ? (editable ? rateText(rate, 4) : num(rate)) : String(rate), z = bigSize(text);
  // 两样起：名字那行换成一排两个的格子（田字格的顺序），每多一排，下面整体往下 52（格子 44 高、中间空 8）；大数字只有一个，改的是选中的那样。
  // 加号和数字的顶齐；数字长了字变小，加号最高到 120（和减号空 8，同样图 core.mjs 的 146、192），不压到减号
  const rows = goals && goals.length > 1 ? Math.ceil(goals.length / 2) : 0, dy = rows ? (rows - 1) * 52 : 0;
  const head = html`${icon(name, 36)}<span class="nx-tname bl">${labelOf(name)}</span>`;
  return html`<section class="nx-target${add ? '' : ' short'}" style="--z:${z}px${dy ? `;--dy:${dy}px` : ''}"><div class="nx-tin">
<h2 class="nx-label bl">${label}</h2>
${rows ? goalGrid(goals) : pick ? html`<button class="nx-pick" type="button" data-act="pick">${head}${chev()}</button>` : html`<div class="nx-pick">${head}</div>`}
${editable ? html`<div class="nx-big num bl" contenteditable="plaintext-only" inputmode="decimal" spellcheck="false" role="textbox" aria-label="${rateLabel}" data-act="rate" data-shown="${text}">${text}</div>` : html`<div class="nx-big num bl">${text}</div>`}
${pm ? html`<button class="nx-pm" type="button" data-act="more" style="top:${plusTop(z, dy)}px" aria-label="多一点">${plus()}</button>
<button class="nx-pm" type="button" data-act="less" style="top:${166 + dy}px" aria-label="少一点">${minus()}</button>` : ''}
${dim(unit)}
${add && !full ? html`<button class="nx-add" type="button" data-act="add"><span class="bl">${add}</span></button>` : ''}
${remove && rows ? html`<button class="nx-add nx-rm" type="button" data-act="rm-goal"><span class="bl">${remove}</span></button>` : ''}
</div></section>`;
};

/** 名字在格子里多大（计算器的田字格也用）：最大 14，长了缩，字宽不超过 60（格子 104 宽减去图标和两边）。汉字一个字宽，别的算半个多一点 */
export const goalFont = (text) => {
  let w = 0;
  for (const ch of String(text)) w += ch.charCodeAt(0) > 0x2e80 ? 1 : 0.58;
  return +Math.min(14, 60 / Math.max(0.1, w)).toFixed(2);
};
/** 几样目标的格子：一个 104×44，一排两个，格子之间空 8、不画线（用户 12/19 晚）；选中的浅底、下面一道粗线，点别的换成改它，右键去掉 */
const goalGrid = (goals) => html`<div class="nx-goals" role="tablist" aria-label="几样目标">${goals.map((g, i) => html`<button class="nx-goal${g.on ? ' on' : ''}" type="button" role="tab" aria-selected="${g.on ? 'true' : 'false'}" data-act="goal" data-i="${i}" title="右键去掉" style="--fz:${goalFont(labelOf(g.name))}px">${icon(g.name, 28)}<span class="bl">${labelOf(g.name)}</span>${g.rate != null ? html`<span class="nx-goal-r num">${rateText(g.rate)}</span>` : ''}</button>`)}</div>`;

/** 左栏的一项设置（一行 48）：左边小字标签，右边几个选项，选中的粗、下面一道线。
 *  help 给了的标签下面一道点线、能点（指上去出说明）：三个选项那行放不下小问号，所以不另加图标 */
export const optRow = ({ label, options, value, name, help = '', note = '', off = false, disabled = [] }) => html`<div class="nx-opt${off ? ' off' : ''}">${help ? html`<button class="nx-opt-k nx-hk" type="button" data-act="help" data-v="${help}" aria-label="${label}：看说明"><span class="bl">${label}</span></button>` : html`<span class="nx-opt-k bl">${label}</span>`}${seg(options, value, { name, disabled: off ? options.map(([v]) => v) : disabled })}</div>${note ? html`<p class="nx-opt-n bl">${note}</p>` : ''}`;

/** 左栏一行：标签和现在选的，点了出菜单或弹窗（外部供应：无 ⌄） */
export const pickRow = ({ label, value, act }) => html`<button class="nx-opt nx-optpick" type="button" data-act="${act}"><span class="nx-opt-k bl">${label}</span><span class="nx-opt-v bl">${value}</span>${chev()}</button>`;

/** 生成中的左下角：从左往右填满，压在填了的那截上的字反过来；右边「停下」（stop 给空的不要）。pct 0–1，不给的只写字 */
export const progressBlock = ({ pct, stop = '停下', label = '生成蓝图', hint = '', eta = '' }) => {
  const word = html`<i class="nx-prog-sq"></i><span class="bl">${stop}</span>`; // 两层各写一份：底下是按钮，上面是涨过来那层反色的字
  const button = html`<button class="nx-stop" type="button" data-act="stop">${word}</button>`;
  if (pct == null) return html`<div class="nx-prog over"><b>${label}</b><small>${hint}</small>${stop ? button : ''}</div>`;
  const v = html`<span class="nx-prog-v num bl">${Math.round(pct * 100)}<span class="nx-unit">%</span></span>${eta ? html`<span class="nx-prog-e bl">${eta}</span>` : ''}`;
  return html`<div class="nx-prog" style="--p:${+pct.toFixed(4)}"><div class="nx-prog-a" role="progressbar" aria-label="${label}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(pct * 100)}">${v}</div><div class="nx-prog-b" aria-hidden="true">${v}<span class="nx-stop">${word}</span></div>${button}</div>`;
};

/** 画好后的左下角：大字一行、小字一行（点了接着排），右边一个小字按钮（换个排法） */
export const doneBlock = ({ title, sub = '', act = 'more-search', side = '', sideAct = 'regen' }) => html`<div class="nx-done">${pasteArea({ title, sub, act })}${side ? html`<button class="nx-done-r" type="button" data-act="${sideAct}"><span class="bl">${side}</span></button>` : ''}</div>`;

/** 还没东西可复制时右上角那块：一行小字，右边一截斜线 */
export const copySlot = (text = '画好后在这里复制') => html`<div class="nx-wait"><span class="nx-wait-t bl">${text}</span></div>`;

/** 每页唯一的橙色「下一步」；glyph 是右边的小图：go 往前、copy 复制、find 搜索（游戏资料）、again 换一批。low 放在左栏最下面（线在上面）；big 太大的线灰掉（还能点，点了先问） */
export const hotButton = ({ title, sub = '', act = 'go', glyph = 'go', disabled = false, low = false, big = false, note = '' }) => html`<button class="nx-hot${low ? ' low' : ''}${big ? ' big' : ''}" type="button" data-act="${act}"${disabled ? html` disabled` : ''}${note ? html` data-note="${note}"` : ''}><span class="nx-hot-t bl">${title}</span>${sub ? html`<span class="nx-hot-s bl">${sub}</span>` : ''}${glyph === 'copy' ? copy() : glyph === 'find' ? find() : glyph === 'again' ? again() : go()}</button>`;

/** 顶上一排读数：[[小字, 值, 单位, act]]。值是数就用大号数字；不是数的（通过）用粗字；给了 act 的带小箭头、能点开换。
 *  short：格子之间画一小段竖线（预览器）；不给就由页面画整条竖线（计算器的表） */
const longStat = (v) => (String(v).length > 4 ? ' nx-stat-long' : ''); // 五个字（产量没核对）手机上一格放不下，缩小一点（panel.css）。这里的字都还是中文，外语是画完再翻的
export const stats = (cells, { short = false } = {}) => html`<div class="nx-stats${short ? ' short' : ''}">${cells.map(([k, v, u, act]) => html`<div class="nx-stat"><span class="nx-stat-k bl">${k}</span>${act
  ? html`<button class="nx-stat-sel${u ? '' : longStat(v)}" type="button" data-act="${act}"><span class="bl">${v}${u ? html`<span class="nx-unit">${u}</span>` : ''}</span>${chev()}</button>`
  : typeof v === 'number' || /^[\d.,×]+$/.test(v)
    ? html`<div class="nx-stat-v num bl">${typeof v === 'number' ? num(v) : v}${u ? html`<span class="nx-unit"${String(v) === '1' ? html` data-one` : ''}>${u}</span>` : ''}</div>`
    : html`<div class="nx-stat-t bl${longStat(v)}">${v}</div>`}</div>`)}</div>`;

/** 三选一：options [[值, 字]]，value 选中的值；disabled 里的值灰掉、点不了 */
export const seg = (options, value, { name = 'seg', disabled = [], key = '' } = {}) => html`<div class="nx-seg" role="radiogroup">${options.map(([v, t]) => html`<button type="button" role="radio" class="${v === value ? 'on' : ''}" aria-checked="${v === value ? 'true' : 'false'}" data-act="${name}" data-v="${v}"${key ? html` data-key="${key}"` : ''}${disabled.includes(v) ? html` disabled` : ''}><span class="bl">${t}</span></button>`)}</div>`;

/** 蓝图字符串框：贴进来、看得见前几行。label 给读屏用 */
export const stringBox = (text, { label = '蓝图字符串' } = {}) => html`<div class="nx-bpbox"><div class="nx-bpframe"><textarea class="nx-bp" spellcheck="false" autocomplete="off" aria-label="${label}" placeholder="把蓝图字符串贴在这里">${text}</textarea></div></div>`;

/** 放蓝图进来的那一块（左栏最下面，和蓝图字符串一起）：一行大字，一行小字 */
export const pasteArea = ({ title, sub = '', act = 'paste' }) => html`<button class="nx-paste" type="button" data-act="${act}"><span class="nx-paste-t bl">${title}</span>${sub ? html`<span class="nx-paste-s bl">${sub}</span>` : ''}</button>`;

/** 检查：两项一行，过了的打勾（没过的怎么显示还没设计） */
export const checks = (items) => {
  const rows = [];
  for (let i = 0; i < items.length; i += 2) rows.push(items.slice(i, i + 2));
  return html`<div class="nx-checks">${rows.map((pair) => html`<div class="nx-chiprow">${pair.map((name) => html`<div class="nx-check">${check()}<span class="bl">${name}</span></div>`)}</div>`)}</div>`;
};
