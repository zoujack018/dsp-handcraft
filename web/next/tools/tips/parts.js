// 游戏资料几页共用的小块（数据 → HTML 的纯函数，打包时在 Node 里画、页面里搜索也用）：顶上三格、关键数拆成数和单位、
// 引导点、一条搜索结果。位置照样图 out/redesign-1217/tips.mjs（目录、正文）和 small.mjs 的 17（搜索），样式在 page.css
import { html, raw } from '../../ui/html.js';
import { hotButton } from '../../ui/panel.js';
import { newUrl } from '../../lib/links.js';

/** 顶上三格里的箭头：16 宽，往回（←）或往前（→），线 1.6 */
export const arrow = (back = false) => raw(`<svg class="nx-g tp-arrow" width="18" height="14" viewBox="-1 -1 18 14" aria-hidden="true"><path d="${back ? 'M16 6H0M6 0L0 6L6 12' : 'M0 6H16M10 0L16 6L10 12'}"/></svg>`);

/**
 * 顶上三格（样图：每格 384，和下面三列同一条竖线）：游戏资料 | 配方速度表 | 搜索（橙色，每页唯一的下一步）。
 * on：'cat' 目录页（第一格就是这一页，标题是 h1）、'group' 某一章（第一格「回目录」）、'recipes' 配方速度表（第二格是这一页）
 */
export const topRow = ({ on, total, dir = '' }) => {
  const cat = on === 'cat'
    ? html`<div class="tp-cell"><span class="tp-cell-k bl">目录</span><h1 class="tp-cell-t bl">游戏资料</h1></div>`
    : html`<a class="tp-cell" href="${newUrl(`/${dir}tips/`)}"><span class="tp-cell-k bl">${on === 'group' ? '回目录' : '目录'}</span><span class="tp-cell-t bl">游戏资料</span>${arrow(true)}</a>`;
  const rec = on === 'recipes'
    ? html`<div class="tp-cell"><span class="tp-cell-k bl">每台每分钟出多少</span><h1 class="tp-cell-t bl">配方速度表</h1></div>`
    : html`<a class="tp-cell" href="${newUrl(`/${dir}recipes/`)}"><span class="tp-cell-k bl">每台每分钟出多少</span><span class="tp-cell-t bl">配方速度表</span>${arrow()}</a>`;
  return html`<nav class="tp-row" aria-label="游戏资料">${cat}${rec}${hotButton({ title: '搜索', sub: `${total} 条问题里找答案`, act: 'find', glyph: 'find' })}</nav>`;
};

/** 一个字大概多宽（单位：字号）：汉字 1，DIN 的数字 0.48（同 ui/panel.js 的 bigSize），空格、标点窄一些 */
const em = (ch) => (/\d/.test(ch) ? 0.48 : ch === ' ' ? 0.25 : /[.,:;'|!]/.test(ch) ? 0.24 : /[/\\()[\]~·]/.test(ch) ? 0.36 : ch.charCodeAt(0) > 0x2e80 ? 1 : 0.56);
export const widthEm = (s) => [...String(s)].reduce((n, ch) => n + em(ch), 0);

/**
 * 关键数拆开：前面的字（约、最高、研究速度）、数、后面的单位（格、MW、光年）。前后两段画小、灰（样图 kit.mjs 的 V：单位 18 号）。
 * 拆不开的（「按比例」「H4sI」「100 / 10 / 20」）整段当数
 */
export function splitKey(key) {
  const k = String(key).trim();
  const m = /^([⺀-鿿＀-￯ ]*?)\s*([+\-−≤≥×√~]?\s*\d.*?\d[%°]?|[+\-−≤≥×√~]?\s*\d[%°]?)\s*([^\d\s][^\d]*)?$/.exec(k);
  if (!m || /[A-Za-z]/.test(m[1])) return { pre: '', value: k, unit: '' };
  const unit = (m[3] ?? '').trim();
  // 单位里又有数的（「1 光年 = 60 AU」）照上面的正则只会把最后一段当单位；单位是单个拉丁字母且和数连着写的（12x 这种）不拆
  return { pre: m[1].trim(), value: m[2].trim(), unit };
}

/** 关键数多大：最大 30，放不下 width（左边一栏 344）就缩；单位和前缀 14 号 */
export const keySize = ({ pre, value, unit }, width = 344) => {
  const side = (pre ? widthEm(pre) * 14 + 7 : 0) + (unit ? widthEm(unit) * 14 + 5 : 0);
  return +Math.min(30, (width - side) / Math.max(0.1, widthEm(value))).toFixed(2);
};

/** 正文里的关键数：前缀、大数、单位一行，基线对齐 */
export const keyLine = (key, width = 344) => {
  const k = splitKey(key), z = keySize(k, width);
  return html`<p class="tp-key" style="--kz:${z}px">${k.pre ? html`<span class="tp-ku bl">${k.pre}</span>` : ''}<span class="tp-kv num bl">${k.value}</span>${k.unit ? html`<span class="tp-ku bl">${k.unit}</span>` : ''}</p>`;
};

/** 搜到的字加粗、下面一道线（样图 17）；terms 已经按长短排好（findTips 给的） */
export const marked = (text, terms) => {
  const low = text.toLowerCase(), out = [];
  let i = 0, from = 0;
  while (i < text.length) {
    const t = terms.find((s) => s && low.startsWith(s, i));
    if (!t) { i++; continue; }
    out.push(text.slice(from, i), html`<mark>${text.slice(i, i + t.length)}</mark>`);
    i += t.length;
    from = i;
  }
  out.push(text.slice(from));
  return out;
};

/** 一条搜索结果：章号、问题（搜到的字标出来）、章名、引导点、关键数；手机上章名挪到问题下面（样图 19） */
export const hitRow = ({ n, title, group, key, href }, terms, i, on = false) => {
  const inTitle = terms.filter((s) => title.toLowerCase().includes(s));
  const rest = terms.filter((s) => !inTitle.includes(s));
  return html`<a class="tp-hit" role="option" id="tp-hit-${i}" href="${href}" tabindex="-1" aria-selected="${on}"><span class="tp-hn num bl">${String(n).padStart(2, '0')}</span><span class="tp-hq bl">${marked(title, inTitle)}</span><span class="tp-hg bl">${marked(group, rest)}</span><i class="tp-hd" aria-hidden="true"></i>${key ? html`<span class="tp-hk num bl">${key}</span>` : ''}</a>`;
};
