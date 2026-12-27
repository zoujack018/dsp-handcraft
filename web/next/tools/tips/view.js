// 游戏资料（/tips/ 目录、/tips/<章>/ 每章一页、/recipes/ 配方速度表）：打包时在 Node 里把整页画好，
// 搜索引擎、读屏、不开脚本都看得到全文；页面里的 main.js 只接搜索、目录跟着读到哪、手机底栏和「提个问题」。
// 内容和旧版同一份：问答在 web/faq.js 的 TIPS，地址、头上的标签、结构化数据、Markdown 副本、表怎么读、配方的数都照 web/site.js（两版共用）。
// 样子照样图 out/redesign-1217/tips.mjs（6 目录、7 正文；坐标在那里），规矩见 docs/redesign.md「游戏资料」
import { html, raw, esc } from '../../ui/html.js';
import { icon, iconAt, ALIAS } from '../../ui/icon.js';
import { dim } from '../../ui/panel.js';
import { phoneBar } from '../../ui/phone.js';
import { TIPS } from '../../../faq.js';
import * as site from '../../../site.js';
import { stationGuide } from '../../../tip-guides.js';
import { itemById, picHtml, itemsHtml, collectorHtml } from '../../../tip-extras.js';
import { topRow, keyLine, widthEm, arrow } from './parts.js';
import { newUrl } from '../../lib/links.js';

// 出哪种语言：资料有中文、繁体、英文三份（site.TIPS_LANGS），tipsPages 一种一种地出，出之前 setLang 换掉下面这几个。
// 界面上的字照中文写，外语页打包时预先翻好、页面里再整页翻（同另外几个工具）；问答本身用那种语言自己的那份
let LANG = 'zh', DIR = '', T = TIPS.zh, GROUPS = T.groups, TOTAL = 0, RT = site.RT.zh;
function setLang(l) {
  LANG = l;
  DIR = site.LANGS[l].dir; // 'en/' 这样，中文空着
  T = TIPS[l];
  GROUPS = T.groups;
  TOTAL = GROUPS.reduce((n, g) => n + g.items.length, 0);
  RT = site.RT[l];
}
setLang('zh');
const two = (n) => String(n).padStart(2, '0');

/** 每章格子右上角的图标（样图 6 选的，名字照游戏里的叫法） */
export const CHAPTER_ICONS = {
  'new-game': '采矿机', basics: '风力涡轮机', 'why-stopped': '卡西米尔晶体', upgrades: '矩阵研究站', power: '电力感应塔', belts: '极速传送带',
  recipes: '制造台 Mk.I', 'scale-up': '齿轮', buildings: '地基', spray: '增产剂Mk.III', stations: '星际物流站', 'stars-planets': '射线接收站',
  'dark-fog': '高频激光塔', dyson: '戴森球组件', achievements: '宇宙矩阵', 'blueprint-code': '四向分流器',
};
/** 目录页「配方速度表」那格列的 12 种（样图 6），数是第一种机器每台每分钟 */
const RECIPE_PEEK = ['铁块', '铜块', '磁铁', '高纯硅块', '钛块', '电路板', '磁线圈', '齿轮', '微晶元件', '处理器', '电动机', '塑料'];

// ---------- 字和链接 ----------
/** 数据里的链接是相对 /tips/ 写的（spray/、../calc/）：新版每页都用从网站根算起的地址（在 /new/ 下面） */
const absolute = (href) => {
  if (/^[a-z]+:/i.test(href)) return href;
  const u = new URL(href, `https://dspbp.com/${DIR}tips/`);
  return newUrl(u.pathname) + u.hash;
};
const rich = (s) => raw(site.rich(String(s).replace(site.LINK, (_, text, href) => `[${text}](${absolute(href)})`)));
const plainLen = (s) => widthEm(site.unlink(s));
export const tocName = (x) => x.nav ?? x.q.replace(/[？?]$/, '');
const groupHref = (g) => newUrl(`/${DIR}tips/${g.id}/`);
const itemHref = (g, x) => `${groupHref(g)}#${x.id}`;

/** 表里一行的游戏图标：按中文行名找图集（去掉空格、旧版的别名也试），找不到空着 */
const rowIcon = (name) => {
  const n = site.unlink(name);
  for (const c of [n, n.replace(/\s/g, ''), site.ICON_ALIAS[n], ALIAS[n.replace(/\s/g, '')]]) if (c && iconAt(c) >= 0) return c;
  return null;
};
const tableIcons = (t) => {
  if (t.noIcons) return null;
  const icons = t.rows.map((r, k) => (site.isMark(r) ? null : rowIcon(t.rowItems ? itemById(t.rowItems[k]).Name.replace(/\s/g, ' ') : r[0])));
  return icons.some(Boolean) ? icons : null;
};

// ---------- 左栏 ----------
/** 左上角：小字、大号的数（128，样图 x=20、基线 190）、尺寸线（y=218） */
const lead = (label, big, under) => html`<div class="tp-lead"><span class="tp-lead-k bl">${label}</span><div class="tp-big num bl">${big}</div>${under}</div>`;
const dimH1 = (name, rest) => html`<div class="nx-dim tp-dim"><i class="nx-arr l"></i><i class="nx-arr r"></i><div class="nx-dim-t tp-dimt"><h1 class="bl">${name}</h1><span class="bl">${rest}</span></div></div>`;

/** 一章一行（样图 6 左栏：38 一行，章号、章名、条数） */
const chapterList = (list, label) => html`<nav class="tp-chaps" aria-label="${label}">${list.map(([n, name, count, href]) => html`<a class="tp-chap" href="${href}"><span class="tp-chap-n num bl">${two(n)}</span><span class="tp-chap-t bl" title="${name}">${name}</span><span class="tp-chap-c num bl">${count}</span></a>`)}</nav>`;

/** 首页的三个快捷入口（旧版目录页导语里的那行，独立评审：放在 235 下面，一项一行） */
const quick = () => {
  const links = [...T.lead.join(' ').matchAll(site.LINK)].map((m) => [m[1], absolute(m[2])]);
  return html`<nav class="tp-quick" aria-label="常用"><p class="tp-part"><span class="bl">常用</span></p>${links.map(([t, h]) => html`<a class="tp-ti" href="${h}"><span class="bl">${t}</span></a>`)}</nav>`;
};

/** 一章的目录：几条一小组（数据里的 part / subhead 写在小组第一条上），一条一行短名（用户 12/13 定的样子）。读到的那条加粗、下面一道线 */
const toc = (g) => html`<nav class="tp-toc" aria-label="${g.title}：这一章的问题">${g.items.map((x, i) => html`${x.part || x.subhead ? html`<p class="tp-part"><span class="bl">${x.part || x.subhead}</span></p>` : ''}<a class="tp-ti${i === 0 ? ' on' : ''}" href="#${x.id}"${i === 0 ? html` aria-current="true"` : ''}><span class="bl">${tocName(x)}</span></a>`)}</nav>`;

/** 左栏最下面：上一章、下一章 */
const near = (i) => {
  const a = GROUPS[i - 1], b = GROUPS[i + 1];
  const one = (g, k, rel) => (g ? html`<a class="tp-near-a" rel="${rel}" href="${groupHref(g)}"><span class="num bl">${two(k + 1)}</span><span class="bl">${g.title}</span></a>` : html`<span class="tp-near-a"></span>`);
  return html`<nav class="tp-near" aria-label="上一章、下一章">${one(a, i - 1, 'prev')}${one(b, i + 1, 'next')}</nav>`;
};

// ---------- 目录页的格子 ----------
/** 格子里的四条：有关键数的先挑（目录里直接看得到答案，样图 6），不够四条用前面没关键数的补，照原来的顺序排 */
export const peekItems = (g) => {
  const keyed = g.items.filter((x) => x.key).slice(0, 4);
  const rest = g.items.filter((x) => !x.key).slice(0, 4 - keyed.length);
  return g.items.filter((x) => keyed.includes(x) || rest.includes(x));
};
/** 格子里一条问题写什么：整句放得下就整句，放不下用目录里的短名加问号（格子 384 宽，字 14 号，右边留给关键数） */
const peekText = (x) => {
  const room = 336 - (x.key ? widthEm(x.key) * 14 + 28 : 0);
  return widthEm(x.q) * 14 <= room ? x.q : `${tocName(x)}？`;
};
const cell = (g, i) => html`<section class="tp-cc" aria-labelledby="cc-${g.id}">
<a class="tp-cc-h" href="${groupHref(g)}" id="cc-${g.id}"><span class="tp-cc-n num bl">${two(i + 1)}</span><span class="tp-cc-t bl" title="${g.title}">${g.title}</span>${arrow()}</a>
<span class="tp-cc-ic">${icon(CHAPTER_ICONS[g.id])}</span>
<ul class="tp-qs">${peekItems(g).map((x) => html`<li><a class="tp-qa" href="${itemHref(g, x)}"><span class="tp-qt bl">${peekText(x)}</span>${x.key ? html`<span class="tp-qk num bl">${x.key}</span>` : ''}</a></li>`)}</ul>
</section>`;

/** 「配方速度表」那格（两格宽）：12 种常用的，图标、名字、第一种机器每台每分钟 */
const recipeCell = () => {
  const list = RECIPE_PEEK.map((n) => site.RECIPES.find((r) => r.Name === n)).filter(Boolean);
  return html`<a class="tp-cc tp-rc" href="${newUrl(`/${DIR}recipes/`)}"><span class="tp-rc-t bl">配方速度表</span><span class="tp-rc-k bl">每台每分钟出多少</span><span class="tp-rc-g">${list.map((r) => html`<span class="tp-rc-i">${icon(r.Name)}<span class="tp-rc-n bl">${r.Name}</span><span class="tp-rc-v num bl">${site.perMin(r, r.Factories[0])}</span></span>`)}</span></a>`;
};

// ---------- 正文：表 ----------
/** 表头「耗电（MW）」拆成名字和单位 */
const headOf = (t) => t.head.map((h) => site.splitHead(h));
/** 读屏和搜索引擎读的表头（条形图上看不见表头，表题和单位写在上面一行） */
const thead = (t, cls = '') => html`<thead${cls ? html` class="${cls}"` : ''}><tr>${t.head.map((h, i) => html`<th scope="col"${i ? html` class="n"` : ''}><span class="bl">${rich(h)}</span></th>`)}</tr></thead>`;
const groupRow = (r, cols) => html`<tr class="tp-gr"><th colspan="${cols}" scope="rowgroup"><span class="tp-gl"><span class="bl">${rich(r[0])}</span></span></th></tr>`;

/**
 * 尺寸线：一段从 a 到 b（0~1，占这一格的比例），两头短竖线；够长的两头带箭头，太短的只画两道竖线（样图 7「各种发电建筑发多少电」）。
 * 只是装饰，读屏看不到（数照样写在后面）
 */
const dimBar = (a, b, full = 478) => {
  const len = (b - a) * full;
  const kind = len < 3 ? 'tiny' : len <= 24 ? 'short' : 'long';
  return html`<span class="tp-bar ${kind}" style="--a:${a};--b:${b}" aria-hidden="true"><i></i></span>`;
};

/** 条形图（只有一列能比的数）：一行 44，图标 24、名字、尺寸线从零画起、数 18 号靠右；表题在左上、单位在右上（样图 7） */
const barsTable = (t, cap) => {
  const b = site.barCols(t)[0], icons = tableIcons(t), heads = headOf(t);
  const rows = site.bodyRows(t);
  // 图标缩进从 42 收到 32，余下 10 留在名字后面，尺子起点不挪。
  const nameW = Math.min(300, Math.max(108, Math.ceil(Math.max(...rows.map((r) => plainLen(r[0]))) * 14 + 16))) + (icons ? 32 + 10 : 0);
  let j = 0;
  return html`<figure class="tp-t tp-bars" style="--nw:${nameW}px"><figcaption class="tp-cap"><span class="tp-cap-t">${cap ? rich(cap) : ''}</span><span class="tp-cap-u bl">${heads[1].unit || heads[1].label}</span></figcaption>
<table>${thead(t, 'tp-vh')}<tbody>${t.rows.map((r, k) => {
    if (site.isMark(r)) return r.length ? groupRow(r, 2) : html`<tr class="tp-gap"><td colspan="2"></td></tr>`;
    const v = b.v[j++];
    return html`<tr><th scope="row"><span class="tp-c">${icons ? (icons[k] ? icon(icons[k]) : html`<i class="nx-ic miss"></i>`) : ''}<span class="tp-rn">${rich(r[0])}</span></span></th><td><span class="tp-c">${dimBar(0, v[1])}<span class="tp-bv num bl">${rich(r[1])}</span></span></td></tr>`;
  })}</tbody></table></figure>`;
};

/** 表格（两三列数、有范围、差太多倍）：一行 44，名字在左、数靠右按小数点对齐；只有两列的表能比的画尺寸线，不能比的画引导点 */
const gridTable = (t, cap) => {
  const icons = tableIcons(t), rows = site.bodyRows(t);
  const bc = t.head.length === 2 ? site.barCols(t)[0] : null;
  const pads = site.fracPads(t);
  const numeric = t.head.map((_, i) => i > 0 && rows.some((r) => site.NUM_CELL.test(site.unlink(r[i]))));
  const nameW = Math.min(320, Math.ceil(Math.max(...rows.map((r) => plainLen(r[0]))) * 14 + 24)) + (icons ? 32 : 0);
  let j = 0;
  return html`<figure class="tp-t tp-grid2${bc ? ' cmp' : ''}${t.head.length === 2 ? ' two' : ''}" style="--nw:${nameW}px">${cap ? html`<figcaption class="tp-cap"><span class="tp-cap-t">${rich(cap)}</span></figcaption>` : ''}
<div class="tp-scroll"><table>${thead(t)}<tbody>${t.rows.map((r, k) => {
    if (site.isMark(r)) return r.length ? groupRow(r, t.head.length) : html`<tr class="tp-gap"><td colspan="${t.head.length}"></td></tr>`;
    const row = j++;
    const cellOf = (c, i) => {
      // 按小数点对齐：小数位少的在后面补上看不见的「.0」（同一种字体，宽窄正好；旧版用等宽字补 ch，DIN 的小数点比数字窄）
      const n = pads[i]?.[row], frac = [...site.unlink(c).matchAll(/\d(\.\d+)?/g)].pop()?.[1]?.length ?? 0;
      const pad = n ? html`<i class="tp-dp" aria-hidden="true">${frac ? '' : '.'}${'0'.repeat(n)}</i>` : '';
      return html`<td${numeric[i] ? html` class="n"` : ''}><span class="tp-c"><span class="tp-cv${numeric[i] ? ' num' : ''} bl">${rich(c)}${pad}</span></span></td>`;
    };
    const name = html`<th scope="row"><span class="tp-c">${icons ? (icons[k] ? icon(icons[k]) : html`<i class="nx-ic miss"></i>`) : ''}<span class="tp-rn">${rich(r[0])}</span>${t.head.length === 2 ? (bc ? html`<span class="tp-barbox">${dimBar(bc.v[row][0], bc.v[row][1], 240)}</span>` : html`<i class="tp-lead-dots" aria-hidden="true"></i>`) : ''}</span></th>`;
    return html`<tr>${name}${r.slice(1).map((c, i) => cellOf(c, i + 1))}</tr>`;
  })}</tbody></table></div></figure>`;
};

/** 清单（格子里有字、或超过三列）：一项一行，名字在左，每个值带着列名（单位跟着数）；值是字的上下排 */
const listTable = (t, cap) => {
  const heads = headOf(t), icons = tableIcons(t);
  const words = site.bodyRows(t).some((r) => r.slice(1).some((c) => c !== '—' && !site.NUM_CELL.test(site.unlink(c))));
  const one = t.head.length === 2;
  const out = [];
  let items = [];
  const flush = () => { if (items.length) out.push(html`<ul class="tp-list${words ? ' tx' : ''}${one ? ' one' : ''}${t.pics ? ' pics' : ''}">${items}</ul>`); items = []; };
  const value = (c, i, k) => (t.cellItems && i === 0 ? raw(itemsHtml(c, t.cellItems[k], (id) => String(icon(rowIcon(itemById(id).Name) ?? '')), esc)) : rich(site.withUnit(c, heads[i + 1].unit)));
  t.rows.forEach((r, k) => {
    if (site.isMark(r)) { flush(); if (r.length) out.push(html`<p class="tp-gl"><span class="bl">${rich(r[0])}</span></p>`); return; }
    const vals = r.slice(1).map((c, i) => (c === '—' ? '' : html`<span class="tp-lkv"><small${one ? html` class="tp-vh"` : ''}>${rich(heads[i + 1].label)}</small><span>${value(c, i, k)}</span></span>`));
    items.push(html`<li>${t.pics ? raw(picHtml(t.pics[k], '/')) : ''}<span class="tp-ln">${icons && !t.pics ? (icons[k] ? icon(icons[k]) : html`<i class="nx-ic miss"></i>`) : ''}<span>${rich(r[0])}</span></span><span class="tp-lv">${vals}</span></li>`);
  });
  flush();
  return html`<figure class="tp-t tp-lst">${cap ? html`<figcaption class="tp-cap"><span class="tp-cap-t">${rich(cap)}</span></figcaption>` : ''}${out}</figure>`;
};

export const tableHtml = (t, cap) => {
  const kind = site.tableKind(t);
  return kind === 'bars' ? barsTable(t, cap) : kind === 'list' ? listTable(t, cap) : gridTable(t, cap);
};

// ---------- 正文：一条 ----------
/**
 * 一条答案拆成两半：字（左边一栏，样图 7 左字右图）和图（右边两栏宽：表、示意图、游戏截图）。
 * 表前一句是表题，跟着表走；有示意图、截图的照旧版画在第一段后面（截图的几步说明跟着截图）
 */
/**
 * 表题常带着答案（「能，它们自己连进电网。连多远、给多大范围供电：」）：最后一句跟着表当表题，前面的句子留在左边的字里，
 * 不然左边读不到答案。字一个不少、次序不变
 */
export const splitCaption = (p) => {
  const parts = String(p).match(/[^。？！]*[。？！]?/g).filter(Boolean);
  return parts.length > 1 ? { lead: parts.slice(0, -1).join(''), cap: parts.at(-1) } : { lead: '', cap: String(p) };
};
export function answerParts(x) {
  const text = [], figs = [];
  for (let i = 0; i < x.a.length; i++) {
    const p = x.a[i];
    if (site.isTable(p)) { figs.push(tableHtml(p, '')); continue; }
    if (site.isTable(x.a[i + 1])) {
      const { lead, cap } = splitCaption(p);
      if (lead) text.push(html`<p>${rich(lead)}</p>`);
      figs.push(tableHtml(x.a[i + 1], cap));
      i++;
      continue;
    }
    text.push(html`<p>${rich(p)}</p>`);
    if (i === 0 && x.calc) figs.push(raw(collectorHtml(x.calc, esc)));
    if (x.id === 'bp-library-import') text.push(raw(site.blueprintButton(i + 1, '/', LANG)));
    if (i === 0 && x.fig) {
      if (x.fig.steps || x.fig.shot) {
        figs.push(raw(`<div class="tp-guide">${stationGuide(x, '/', esc, LANG)}</div>`));
        i += x.fig.steps?.length ?? 0;
      } else figs.push(raw(site.figHtml(x.fig)));
    }
  }
  return { text, figs };
}

/** 一条：问题（18 号粗）、关键数（当前答案最大 30 号）、说明；有图的说明在左、图在右，没图的说明挪到右边两栏（不留半页空白） */
const item = (x) => {
  const { text, figs } = answerParts(x);
  const alias = x.id === 'dedicated-route' ? 'pairing-modes' : x.id === 'energy-exchanger' ? 'accumulator' : ''; // 旧链接 #pairing-modes、#accumulator（同旧版）
  return html`${x.subhead ? html`<h2 class="tp-sub"><span class="bl">${x.subhead}</span></h2>` : ''}<article class="tp-item${figs.length ? ' fig' : ''}${x.key ? ' keyed' : ''}" id="${x.id}">${alias ? html`<span class="tp-alias" id="${alias}"></span>` : ''}
<header class="tp-head"><h2 class="tp-q">${x.q}</h2>${x.key ? keyLine(x.key) : ''}</header>
<div class="tp-text">${text}</div>${figs.length ? html`<div class="tp-fig">${figs}</div>` : ''}
</article>`;
};

/** 「提个问题」（同旧版：发到生成器底下反馈用的同一个服务器，只发写的字） */
const ask = () => {
  const a = T.ask;
  const l = { empty: a.empty, sending: a.sending, sent: a.sent, failed: a.failed, lang: LANG };
  return html`<section class="tp-ask" id="ask" aria-labelledby="ask-h"><h2 class="tp-ask-h" id="ask-h">${a.title}</h2><p>${a.lead}</p>
<details><summary>${a.open}</summary><form class="tp-ask-f" data-l="${JSON.stringify(l)}"><textarea name="q" rows="4" maxlength="2000" placeholder="${a.placeholder}" aria-label="${a.open}"></textarea>
<div class="tp-ask-row"><button type="submit">${a.send}</button><span class="tp-ask-st" role="status"></span></div><p class="tp-ask-n">${a.note}</p></form></details></section>`;
};

/** 页底：别的语言的同一页（旧版的地址，hreflang 同一套） */
const langFoot = (pages) => html`<footer class="tp-foot"><span>其他语言：</span>${Object.keys(pages).filter((l) => l !== LANG).map((l) => html`<a href="${newUrl(`/${pages[l].path}`)}" hreflang="${site.LANGS[l].hreflang}" lang="${site.LANGS[l].html}">${site.LANGS[l].name}</a>`)}</footer>`;

/** 搜索：从右上角那格长出来（样图 17），盖住中间和右边；打包时画好架子，结果由 search.js 填 */
const findPanel = () => html`<dialog class="tp-find" aria-label="搜索游戏资料">
<div class="tp-fbox"><div class="tp-frow"><svg class="nx-g tp-fglass" width="22" height="22" viewBox="-1 -1 22 22" aria-hidden="true"><path d="M17 8.5a8.5 8.5 0 1 1 -17 0a8.5 8.5 0 1 1 17 0M14.5 14.5l6 6"/></svg>
<input class="tp-fin" type="search" role="combobox" aria-label="搜索游戏资料" aria-autocomplete="list" aria-controls="tp-hits" aria-expanded="false" placeholder="输入关键词，比如几层" enterkeyhint="search" autocomplete="off" spellcheck="false" maxlength="120">
<button class="tp-fclr" type="button" data-act="clear"><span class="bl">清空</span></button><button class="tp-fesc" type="button" data-act="close" aria-label="关上搜索"><span class="tp-esc">esc</span><span class="tp-cancel bl">取消</span></button></div>
<div class="tp-hits" id="tp-hits" role="listbox" aria-label="搜到的问题"></div>
<div class="tp-ffoot" hidden><span class="tp-fcount bl" role="status"></span><button class="tp-fretry bl" type="button" hidden>重试</button><span class="tp-fhint bl">上下键选，回车打开</span></div></div>
<div class="tp-fveil" data-act="close"></div>
</dialog>`;

// ---------- 整页 ----------
const shell = ({ on, side, body, ph }) => html`<div class="tp-shell" data-tp="${on}">
<aside class="tp-side">${side}</aside>
<main class="tp-main">${topRow({ on, total: TOTAL, dir: DIR })}<div class="tp-body">${body}</div></main>
</div>
${findPanel()}
${phoneBar(ph)}`;

const phCat = () => ['cat', '目录', `${GROUPS.length} 章`];
const phHot = () => ({ title: '搜索', act: 'find', sub: `${TOTAL} 条问题` });

/** 头上的标签：标题、简介、canonical、互相指的 hreflang、分享卡片（同旧版 site.js 的 headTags），Markdown 副本，结构化数据 */
const head = (pages, { ld = [], extra = '' } = {}) => [`<title>${esc(pages[LANG].title)}</title>`, ...site.headTags(pages, LANG), ...site.mdLink(LANG), ...ld, extra].filter(Boolean).join('\n');

function catalogPage() {
  const side = html`${lead('一共', TOTAL, dim(`条问题，${GROUPS.length} 章`))}${chapterList(GROUPS.map((g, i) => [i + 1, g.title, g.items.length, groupHref(g)]), '章节')}${quick()}`;
  const body = html`<div class="tp-cat">${GROUPS.map(cell)}${recipeCell()}</div>${langFoot(site.TIPS_PAGES)}`;
  return {
    out: 'tips/index.html',
    fill: { head: head(site.TIPS_PAGES, { extra: `<script>${site.redirectScript()}</script>` }), kind: 'cat', main: shell({ on: 'cat', side, body, ph: { pages: [phCat(), ['recipes', '配方速度表', `${site.RECIPES.length} 个配方`]], on: 'cat', hot: phHot() } }) },
    files: site.MD_LANGS.includes(LANG) ? [{ out: 'tips/index.md', text: site.tipsMarkdown(LANG) }] : [],
  };
}

function groupPage(g, i) {
  const pages = site.TIPS_GROUP_PAGES[g.id];
  const side = html`${lead(`第 ${i + 1} 章`, two(i + 1), dimH1(g.title, `，${g.items.length} 条`))}${toc(g)}${near(i)}`;
  const body = html`<div class="tp-items">${g.items.map(item)}</div>${ask()}${langFoot(pages)}`;
  return {
    out: `tips/${g.id}/index.html`,
    fill: { head: head(pages, { ld: [site.ldScript(site.faqLd(g.items, LANG))] }), kind: 'group', main: shell({ on: 'group', side, body, ph: { pages: [phCat(), ['toc', g.title, `${g.items.length} 条问题`]], on: 'toc', hot: phHot() } }) },
    files: site.MD_LANGS.includes(LANG) ? [{ out: `tips/${g.id}/index.md`, text: site.tipsGroupMarkdown(LANG, g.id) }] : [],
  };
}

// ---------- 配方速度表 ----------
const recipeRow = (r, machines) => {
  const list = (ids, counts) => ids.map((id, k) => html`<span class="tp-it">${icon(site.ITEM[id].Name)}<span class="bl">${site.ITEM[id].Name}</span><span class="tp-x num bl">×${counts[k]}</span></span>`);
  return html`<tr><th scope="row"><span class="tp-it">${icon(site.ITEM[r.Results[0]].Name)}<span class="bl">${r.Name}</span></span></th><td>${list(r.Items, r.ItemCounts)}</td><td>${list(r.Results, r.ResultCounts)}</td><td class="n"><span class="num">${site.num(r.TimeSpend / 60)}</span></td>${machines.map((m) => html`<td class="n"><span class="num">${site.perMin(r, m)}</span></td>`)}<td>${RT.spray[r.Proliferator] ?? RT.spray[0]}</td></tr>`;
};
function recipesPage() {
  const types = site.RECIPE_TYPES;
  const side = html`${lead('一共', site.RECIPES.length, dim(`个配方，${types.length} 类`))}${chapterList(types.map((ty, i) => [i + 1, RT.groups[ty], site.ofType(ty).length, `#${site.GROUP_IDS[ty]}`]), '分类')}`;
  const sections = types.map((ty) => {
    const rs = site.ofType(ty), machines = rs[0].Factories;
    const headCols = [RT.cols.recipe, RT.cols.inputs, RT.cols.outputs, RT.cols.time, ...machines.map((m) => site.machineCol(m, (s) => s)), RT.cols.spray];
    return html`<section class="tp-rs" id="${site.GROUP_IDS[ty]}" aria-labelledby="rs-${ty}"><header class="tp-rs-h"><h2 class="bl" id="rs-${ty}">${RT.groups[ty]}</h2><span class="bl">${RT.perMin}，${rs.length} 个配方</span></header>
<div class="tp-scroll"><table class="tp-rt"><thead><tr>${headCols.map((h, k) => html`<th scope="col"${k === 3 || (k > 3 && k < headCols.length - 1) ? html` class="n"` : ''}><span class="bl">${h}</span></th>`)}</tr></thead><tbody>${rs.map((r) => recipeRow(r, machines))}</tbody></table></div></section>`;
  });
  const body = html`<div class="tp-rlead">${RT.lead.map((p) => html`<p>${rich(p)}</p>`)}</div>${sections}${langFoot(site.RECIPE_PAGES)}`;
  return {
    out: 'recipes/index.html',
    fill: { head: head(site.RECIPE_PAGES), kind: 'recipes', main: shell({ on: 'recipes', side, body, ph: { pages: [phCat(), ['toc', '配方分类', `${site.RECIPES.length} 个配方`]], on: 'toc', hot: phHot() } }) },
    files: site.MD_LANGS.includes(LANG) ? [{ out: 'recipes/index.md', text: site.recipesMarkdown(LANG) }] : [],
  };
}

let cache = null;
/** 各语言同一页的地址（从网站根目录起；页面开头定语言那段、语言菜单用） */
const altOf = (pages) => Object.fromEntries(Object.entries(pages).map(([l, p]) => [l, newUrl(`/${p.path}`)]));
/**
 * 打包用：每种语言（中文、繁体、英文）的所有页（目录、16 章、配方速度表），每页 { lang, out, fill, files, alt }；
 * 外语的放在 en/ 这样的目录里（out 里不带，打包时照 lang 加上），Markdown 副本只有中文、英文（site.MD_LANGS）
 */
export const tipsPages = () => (cache ??= site.TIPS_LANGS.flatMap((l) => {
  setLang(l);
  const pages = [
    { ...catalogPage(), alt: altOf(site.TIPS_PAGES) },
    ...GROUPS.map((g, i) => ({ ...groupPage(g, i), alt: altOf(site.TIPS_GROUP_PAGES[g.id]) })),
    { ...recipesPage(), alt: altOf(site.RECIPE_PAGES) },
  ].map((p) => ({ ...p, lang: l, files: p.files.map((f) => ({ ...f, out: DIR + f.out })) }));
  setLang('zh');
  return pages;
}));

/** 搜索要的题目表（打包成模块 nx:tips，点了搜索才下）：每种语言 { groups: [章 id, 章名], items: [第几章, 问题 id, 问题, 关键数] } */
export const searchIndex = () => Object.fromEntries(site.TIPS_LANGS.map((l) => {
  const gs = TIPS[l].groups;
  return [l, { groups: gs.map((g) => [g.id, g.title]), items: gs.flatMap((g, i) => g.items.map((x) => [i, x.id, x.q, x.key ?? ''])) }];
}));
export const modules = () => ({ 'nx:tips': `export const INDEX = ${JSON.stringify(searchIndex())};` });

/** 页面里用到的截图（游戏面板的局部，旧版的 web/dist/img 里），原样抄到 out/next/img/ */
export const assets = () => {
  const used = new Set(tipsPages().flatMap((p) => [...String(p.fill.main).matchAll(/src="\/img\/([^"]+)"/g)].map((m) => m[1])));
  return [...used].map((f) => [`web/dist/img/${f}`, `img/${f}`]);
};
