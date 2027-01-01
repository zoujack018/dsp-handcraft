// 公开网站（发布副本放在 GitHub Pages 上）：每种语言一个入口，中文在根目录，外语在各自的子目录（下面的 LANGS）：
// 蓝图生成器 /、/en/、/ja/ …，量产计算器 /calc/、/en/calc/ …，蓝图预览器 /viewer/、/en/viewer/ …，种子查找器 /seed/、/en/seed/ …，戴森球生成器 /sphere/、/en/sphere/ …（只有新版有），游戏机制页 /tips/、/en/tips/、/ja/tips/。
// 打包时（tools/build-web.js、发布副本的 web/build.js）给页面头上加搜索引擎和分享卡片看的标签（canonical、互相指的 hreflang、description、Open Graph），
// 标题换成带游戏名的，默认语言写死成这个入口的（中文入口不跟浏览器语言走：搜索引擎的抓取器自称英文浏览器，跟着走的话 / 和 /en/ 抓到的是同一份英文；
// 外语浏览器在中文入口看到的是页面开头那段脚本给的一条提示）。页面底下再放一段这个入口语言的简介和常见问题（内容在 web/faq.js，中英以外的在 web/faq-<语言>.js），
// 带 FAQPage 结构化数据。本地计算器复用同一份简介和问答（localCalcAbout）。嵌进 DSQ 的那份不经过这里。
import fs from 'node:fs';
import { stationGuide, GUIDE_CSS } from './tip-guides.js';
import { itemById, picHtml, itemsHtml, collectorHtml, wireCollector, EXTRA_CSS } from './tip-extras.js';
import { ABOUT, TIPS, SITE_TEXT } from './faq.js';
import VANILLA from '../data/Vanilla.json' with { type: 'json' };
import EN_NAMES from './src/i18n/en/names.js';
import { createTranslator } from './src/i18n/core.js';
import { prerender, packFor } from './src/i18n/prerender.js';
import { toHant } from './src/i18n/zh-hant/index.js';
import { SEARCH_CSS, SEARCH_SCRIPT } from './src/tip-search.js';
import { convertDeep } from './src/i18n/convert.js';

export const SITE = 'https://dspbp.com/';
const IMG = { w: 2880, h: 1800 }; // 发布副本 img/ 里的截图
// 网站上的语言：html 写进 <html lang>，dir 是入口所在的子目录（中文在根目录），name 是语言自己的叫法（游戏机制页上互相链），
// sep 是常见问题的几段话在结构化数据里接起来用的。页面开头定语言那段脚本的 LANGS 要和这里一致（test/site.test.js 查）
export const LANGS = {
  zh: { html: 'zh-CN', hreflang: 'zh-CN', locale: 'zh_CN', dir: '', name: '简体中文', sep: '' },
  // 繁体中文：页面上的字照简体按字形转（web/src/i18n/zh-hant），不分台湾、香港的用词，所以 hreflang 写文字 zh-Hant、不写地区；og:locale 只认「语言_地区」，写 zh_TW
  'zh-hant': { html: 'zh-Hant', hreflang: 'zh-Hant', locale: 'zh_TW', dir: 'zh-hant/', name: '繁體中文', sep: '' },
  en: { html: 'en', hreflang: 'en', locale: 'en_US', dir: 'en/', name: 'English', sep: ' ' },
  fr: { html: 'fr', hreflang: 'fr', locale: 'fr_FR', dir: 'fr/', name: 'Français', sep: ' ' },
  de: { html: 'de', hreflang: 'de', locale: 'de_DE', dir: 'de/', name: 'Deutsch', sep: ' ' },
  ja: { html: 'ja', hreflang: 'ja', locale: 'ja_JP', dir: 'ja/', name: '日本語', sep: '' },
  ko: { html: 'ko', hreflang: 'ko', locale: 'ko_KR', dir: 'ko/', name: '한국어', sep: ' ' },
  es: { html: 'es', hreflang: 'es', locale: 'es_ES', dir: 'es/', name: 'Español', sep: ' ' },
  ru: { html: 'ru', hreflang: 'ru', locale: 'ru_RU', dir: 'ru/', name: 'Русский', sep: ' ' },
};
/** 简体转繁体：一段字或一个对象里的全部字串（网站的标题、简介、游戏机制页、配方表的繁体都照简体的转） */
const hant = (v) => convertDeep(v, toHant);
/** 一种语言的一页（sub 是入口下的子目录）的地址、hreflang、og:locale */
const where = (l, sub) => ({ path: LANGS[l].dir + sub, hreflang: LANGS[l].hreflang, locale: LANGS[l].locale });
const toRoot = (lang, depth = 0) => (LANGS[lang].dir ? '../' : '') + '../'.repeat(depth); // 入口到网站根目录（depth：入口再往下几层，计算器、游戏机制页是 1）

/**
 * 一页的各语言：text 是中文、英文的名字、标题、简介（和分享卡片的截图、图说，没写的用 card 的，即生成器的），sub 是入口下的子目录，kind 是 SITE_TEXT 里的那份。
 * 地址、hreflang、og:locale 照 LANGS（where）；繁体照简体转，用简体页的截图（界面一样，只是字形）；中英以外的标题、简介、图说在 web/faq-<语言>.js 的 SITE_<语言>，
 * 还没有这些语言的截图，用英文的（没写图说的连图说也用英文的）。语言照 LANGS 的顺序排（hreflang、sitemap 里一样的顺序）
 */
function toolPages(text, sub, kind, card = text) {
  const own = (l) => ({ image: card[l].image, imageAlt: card[l].imageAlt, ...text[l], ...where(l, sub) });
  const en = own('en');
  const page = (l) => (l === 'zh' || l === 'en' ? own(l) : l === 'zh-hant' ? { ...hant(own('zh')), ...where(l, sub) } : { ...en, ...where(l, sub), ...SITE_TEXT[l][kind], image: en.image });
  return Object.fromEntries(Object.keys(LANGS).map((l) => [l, page(l)]));
}
const GEN = toolPages({
  zh: {
    name: '戴森球计划蓝图生成器',
    title: '戴森球计划蓝图生成器 · 产线自动排布',
    description: '戴森球计划产线蓝图生成器：选好目标产物和每分钟产量，自动排出手搓风格的产线蓝图（每种物品走自己的带，工厂分行、行间夹传送带通道），复制后贴进游戏。在浏览器里运行，不用安装。',
    image: 'img/screenshot-zh.webp',
    imageAlt: '蓝图生成器：引力矩阵 60/分',
  },
  en: {
    name: 'DSP Blueprint Generator',
    title: 'DSP Blueprint Generator · Dyson Sphere Program',
    description: 'Pick a product and a rate per minute and get a Dyson Sphere Program production-line blueprint, laid out the way players build by hand. Free, in your browser.',
    image: 'img/screenshot-en.webp',
    imageAlt: 'The generator with a Gravity Matrix 60/min line',
  },
}, '', 'gen');
const CALC = toolPages({
  zh: {
    name: '戴森球计划量产计算器',
    title: '戴森球计划量化计算器 · 量产配比、设备数量和用电', // 玩家搜的多是「量化工具」「量化计算器」，页面里的名字仍是量产计算器
    description: '戴森球计划量化工具，在线计算量产配比。选好物品，填入每分钟需要的数量，就能看到各步的原料用量、设备台数和预计用电，还能直接生成产线蓝图或无带流蓝图。',
    image: 'img/calc-zh.webp',
    imageAlt: '量产计算器：绿矩阵（引力矩阵）60/分的生产清单',
  },
  en: {
    name: 'DSP Production Calculator',
    title: 'DSP Production Calculator · Dyson Sphere Program',
    description: 'Calculate production ratios, machine counts and power use in Dyson Sphere Program. Set a target rate per minute, check the inputs for each step and generate a blueprint for your factory.',
    image: 'img/calc-en.webp',
    imageAlt: 'The calculator with a Gravity Matrix 60/min production list',
  },
}, 'calc/', 'calc');
// 兼容计算器仍能生成无带蓝图。新版页面和根目录的 llms.txt 用一塔一物。
const NEXT_CALC = {
  ...CALC,
  zh: { ...CALC.zh, description: CALC.zh.description.replace('无带流蓝图', '一塔一物蓝图') },
  ja: { ...CALC.ja, description: CALC.ja.description.replace('「設計図を生成」で設計図やベルトレス設計図', '通常の設計図やステーション設計図') },
  ko: { ...CALC.ko, description: CALC.ko.description.replace('무벨트 청사진', '정거장 청사진') },
};
NEXT_CALC['zh-hant'] = { ...CALC['zh-hant'], description: toHant(NEXT_CALC.zh.description) };
// 蓝图预览器（web/viewer.template.html）、种子查找器（web/seed.template.html）：还没有自己的截图，分享卡片先用生成器的
const VIEW = toolPages({
  zh: {
    name: '戴森球计划蓝图预览器',
    title: '戴森球计划蓝图预览器 · 贴蓝图看平面图',
    description: '戴森球计划蓝图预览器：贴一段从游戏里复制的蓝图字符串，画出平面图，看产出、要送进来的原料、要备的建筑和用电；熔炉、制造台、传送带能整张换等级，复制后贴回游戏。在浏览器里运行，不用安装。',
  },
  en: {
    name: 'DSP Blueprint Viewer',
    title: 'DSP Blueprint Viewer · Dyson Sphere Program',
    description: 'Paste a Dyson Sphere Program blueprint string to see it drawn as a floor plan, with its output, inputs, building list and power use. Swap smelter, assembler and belt tiers across the whole blueprint and copy it back. Free, in your browser.',
  },
}, 'viewer/', 'view', GEN);
const SEED = toolPages({
  zh: {
    name: '戴森球计划种子查找器',
    title: '戴森球计划种子查找器 · 看星区、找种子',
    description: '戴森球计划种子查找器：填一个种子，看整个星区的星图、母星系、最近的 O 星和黑洞、八种珍奇在哪；勾几个条件，往后找符合的种子。在浏览器里运行，不用安装。',
  },
  en: {
    name: 'DSP Seed Finder',
    title: 'DSP Seed Finder · Dyson Sphere Program',
    description: 'Enter a Dyson Sphere Program seed to see its star map, the starting system, the nearest O star and black hole, and where the rare resources are. Tick a few conditions to search for seeds that match. Free, in your browser.',
  },
}, 'seed/', 'seed', GEN);
// 戴森球生成器：只有新版有（web/next/tools/sphere），没有截图，分享卡片先用生成器的
const SPHERE = toolPages({
  zh: {
    name: '戴森球计划戴森球生成器',
    title: '戴森球计划戴森球生成器 · 戴森球蓝图',
    description: '戴森球计划的戴森球蓝图生成器：随机出一批戴森壳和太阳帆的图案，换颜色、写字、放图片，看要多少火箭和太阳帆、能发多少电，复制后贴进游戏。在浏览器里运行，不用安装。',
  },
  en: {
    name: 'DSP Dyson Sphere Generator',
    title: 'DSP Dyson Sphere Generator · Dyson Sphere Program',
    description: 'Generate Dyson sphere blueprints for Dyson Sphere Program. Browse shell and solar sail designs, change the colors, add text or a picture, check rockets, sails and power, then paste the blueprint into the game. Free, in your browser.',
  },
}, 'sphere/', 'sphere', GEN);
// 游戏机制实测：单独一页（各语言入口下的 tips/，内容在 web/faq.js 的 TIPS，tipsPage 出整页）。只有中文、繁体中文（照中文转）、英文、日文有（用户 2026/12/06：后加的语言不翻这一页）
export const TIPS_LANGS = Object.keys(LANGS).filter((l) => TIPS[l]);
/** 游戏机制页、配方速度表的各语言（langs）：sub 是入口下的子目录，text 是各语言的名字、标题、简介；分享卡片用生成器的 */
const sidePages = (langs, sub, text) =>
  Object.fromEntries(langs.map((l) => [l, { ...where(l, sub), name: text[l].name, title: text[l].title, description: text[l].description, image: GEN[l].image, imageAlt: GEN[l].imageAlt }]));
const TIPS_PAGES = sidePages(TIPS_LANGS, 'tips/', TIPS);
// 游戏机制页拆成每组一页（/tips/<组>/）：每组都带 pageTitle、pageDescription 的语言（中文、繁体、英文）；日文是封存的，还是一整页。
// /tips/ 是目录页。数据里答案的相对链接都是相对 /tips/ 写的（../calc/ 、spray/），出分组页时多补一层 ../
export const SPLIT_LANGS = TIPS_LANGS.filter((l) => TIPS[l].groups.every((g) => g.pageTitle && g.pageDescription));
export const TIPS_GROUPS = TIPS.zh.groups.map((g) => g.id);
/** 每组一页的各语言：{ 组 id: { 语言: 地址、标题、简介 } } */
export const TIPS_GROUP_PAGES = Object.fromEntries(
  TIPS_GROUPS.map((id, i) => [id, Object.fromEntries(SPLIT_LANGS.map((l) => {
    const g = TIPS[l].groups[i];
    return [l, { ...where(l, `tips/${g.id}/`), name: g.title, title: g.pageTitle, description: g.pageDescription, image: GEN[l].image, imageAlt: GEN[l].imageAlt }];
  }))]),
);
/** 旧链接 /tips/#<id> 跳到新的地方用：问题 id → 组、组 id → 组。撤掉的组跳去并进的那组（12/11：无带流并进建筑；种子并进开新档；分拣器、集装并进传送带；防御黑雾、科技和黑雾并成黑雾） */
const MERGED_GROUPS = { 'belt-merge-slots': 'belts', 'sorter-angle': 'belts', 'upgrades-where': 'upgrades', beltless: 'buildings', seeds: 'new-game', sorters: 'belts', piling: 'belts', defense: 'dark-fog', 'tech-darkfog': 'dark-fog' };
export const tipsRedirects = () => ({
  items: Object.fromEntries(TIPS.zh.groups.flatMap((g) => g.items.map((x) => [x.id, g.id]))),
  groups: { ...Object.fromEntries(TIPS_GROUPS.map((id) => [id, id])), ...MERGED_GROUPS },
});
const SPLIT_TEXT = { zh: { prev: '上一组', next: '下一组', top: '回到顶部', all: '问题目录', more: '全部 {n} 条' }, en: { prev: 'Previous topic', next: 'Next topic', top: 'Back to top', all: 'All questions', more: 'All {n}' } };
/** 目录页每组格子上的游戏图标（web/dist/icons 里的文件名，用户 12/11 选的格子样式，参考 GitHub Docs 的 All docs、Factorio 官方 wiki） */
export const GROUP_ICONS = {
  basics: 'wind-turbine', 'new-game': 'mono-mag-ore', recipes: 'assembler-1', belts: 'belt-1', power: 'tesla-coil', buildings: 'terrain-tool',
  'scale-up': 'gear-wheel', 'why-stopped': 'monitor', upgrades: 'lab', spray: 'accelerator-3', stations: 'interstellar-logistic-station',
  'dark-fog': 'turret-gauss', 'stars-planets': 'orbital-collector', dyson: 'dyson-sphere-component', achievements: 'u-matrix', 'blueprint-code': 'processor',
};
SPLIT_TEXT['zh-hant'] = hant(SPLIT_TEXT.zh);
const SEARCH_TEXT = {
  zh: {
    label: '搜索游戏资料', clear: '清空搜索', cancel: '取消', count: '{n} 条结果',
    empty: '没有找到相关问题，试试更短的关键词。', select: '选择', open: '打开',
  },
  en: {
    label: 'Search game guides', clear: 'Clear search', cancel: 'Cancel', count: 'Results · {n}',
    empty: 'No matches. Try a shorter keyword.', select: 'Select', open: 'Open',
  },
};
SEARCH_TEXT['zh-hant'] = hant(SEARCH_TEXT.zh);
const SEARCH_ICON = '<svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="10.5" cy="10.5" r="7.25"/><path d="m16 16 5 5"/></svg>';

function tipSearchBox(lang, depth) {
  const s = SEARCH_TEXT[lang];
  const groups = TIPS[lang].groups.map((g) => [g.id, g.title, g.items.map((x) => [x.id, x.q]), toRoot(lang, depth) + 'icons/' + GROUP_ICONS[g.id] + '.png']);
  const labels = { count: s.count, empty: s.empty };
  return `<script id="tip-index" type="application/json">${JSON.stringify({ groups, labels }).replace(/</g, '\\u003c')}</script>
<button type="button" id="tip-open" hidden aria-haspopup="dialog" aria-controls="tip-find" aria-label="${esc(s.label)}" aria-keyshortcuts="Meta+k Control+k">${SEARCH_ICON}</button>
<dialog id="tip-find" aria-label="${esc(s.label)}">
  <div class="tip-input">${SEARCH_ICON}
    <input type="search" id="tip-search" role="combobox" aria-label="${esc(s.label)}" placeholder="${esc(s.label)}" aria-autocomplete="list" aria-controls="tip-list" aria-expanded="false" enterkeyhint="search" autocomplete="off" spellcheck="false" maxlength="120" autofocus>
    <button id="tip-clear" type="button" aria-label="${esc(s.clear)}" hidden><svg aria-hidden="true" width="19" height="19" viewBox="0 0 20 20"><circle cx="10" cy="10" r="9" fill="currentColor"/><path d="m7 7 6 6m-6 0 6-6" fill="none" stroke="var(--surface)" stroke-width="1.7" stroke-linecap="round"/></svg></button>
    <button id="tip-close" type="button" aria-label="${esc(s.cancel)}"><span>esc</span><span>${esc(s.cancel)}</span></button>
  </div>
  <div id="tip-list" role="listbox" aria-label="${esc(s.label)}" hidden></div>
  <div class="tip-meta"><span id="tip-count" role="status"></span><span aria-hidden="true">↑ ↓ &nbsp;${esc(s.select)}　 ↵ &nbsp;${esc(s.open)}</span></div>
</dialog>`;
}
/**
 * 右上角「游戏机制」按钮指到同语言的游戏机制页，没有这一页的语言去英文那页。
 * depth：入口再往下几层（计算器、预览器、种子查找器是 1）；site 为 false 是本地 web/dist（文件都在 web/dist/<语言>/ 一层，目录要写 index.html）
 */
const tipsLink = (s, lang, depth, site = true) => {
  const to = LANGS[TIPS_LANGS.includes(lang) ? lang : 'en'].dir;
  return must(s, 'id="tips-link" href="tips/index.html"', `id="tips-link" href="${site ? `${toRoot(lang, depth)}${to}tips/` : `${toRoot(lang)}${to}tips/index.html`}"`);
};
/** 页头语言按钮上写死的名字（模板里是「简体中文」）换成这个入口的语言，脚本跑之前、不跑脚本的抓取器看到的也对 */
const langBtn = (s, lang) => s.replace(/(<i class="(?:ti ti-lang|ico i-lang)" aria-hidden="true"><\/i><span>)简体中文(<\/span>)/, (_, a, b) => a + LANGS[lang].name + b);
const others = (lang) => Object.keys(LANGS).filter((l) => l !== lang);

const attr = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const must = (s, a, b) => {
  if (!s.includes(a)) throw new Error(`没找到要换的「${a}」`);
  return s.replace(a, () => b);
};
const url = (pages, lang) => SITE + pages[lang].path;
const alternates = (pages, tag) =>
  [
    ...Object.keys(pages).map((l) => `<${tag} rel="alternate" hreflang="${pages[l].hreflang}" href="${url(pages, l)}"/>`),
    `<${tag} rel="alternate" hreflang="x-default" href="${url(pages, 'en')}"/>`, // 网站没有的语言的用户：给英文
  ];
/** <html> 标签：这个入口的 lang，别的语言的标题带在 data-title-语言 上（照记过的选择出别的语言时，页面开头那段脚本换上） */
const htmlTag = (pages, lang, rest) => `<html lang="${LANGS[lang].html}"${rest}${others(lang).map((l) => ` data-title-${l}="${attr(pages[l].title)}"`).join('')}>`;
/** 语言菜单跳去别的语言入口的相对地址：{ 语言: 地址 }（depth 同 toRoot） */
const alts = (pages, lang, depth = 0) => Object.fromEntries(others(lang).map((l) => [l, toRoot(lang, depth) + pages[l].path]));
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const LINK = /\[([^\]]+)\]\(([^)\s]+)\)/g; // 文字里唯一认的标记：[文字](网址)
/** hrefs：要换的链接地址 { 原地址: 换成 }（本地 web/dist 那份的预览器、种子查找器在生成器旁边，「../」要换成 generator.html） */
const rich = (s, hrefs = {}) => esc(s).replace(LINK, (_, text, href) => `<a href="${hrefs[href] ?? href}"${/^https?:/.test(href) ? ' target="_blank" rel="noopener"' : ''}>${text}</a>`);
const plain = (s, lang) => (isTable(s) ? tableText(s, lang) : s.replace(LINK, '$1'));
// 游戏机制页的一段答案可以是一张表：{ head: [列名…], rows: [[行名, 数…]…], show? }，格子里是字（可带链接）。
// 网页按 tableKind 画成表格、条形图或清单（规则和出处见 docs/tables.md），Markdown 副本和结构化数据一行写一项。
// rows 里的分组：一格的行 ['熔炉'] 是一组的开头、带组名；空行 [] 只空开不写名字（照三线表的做法，组和组之间留空，不加线）
const isTable = (p) => typeof p === 'object' && p !== null && Array.isArray(p.rows);
const isMark = (r) => r.length < 2;
const bodyRows = (t) => t.rows.filter((r) => !isMark(r));
const unlink = (c) => String(c).replace(LINK, '$1');
// 表头「耗电（MW）」「Power (MW)」拆成名字和单位：一行写成一句、清单里，单位跟着数走
const splitHead = (h) => {
  const m = unlink(h).match(/^(.*?)\s*[（(]([^（）()]+)[）)]$/);
  return m ? { label: m[1], unit: m[2] } : { label: unlink(h), unit: '' };
};
const withUnit = (v, unit) => (!unit || v === '—' ? v : ['x', '°', '%', '×'].includes(unit) ? `${v}${unit}` : `${v} ${unit}`); // 倍数、度、百分号紧跟着数
const cjk = (lang) => !LANGS[lang].sep;
// 一行写成一句：「电弧熔炉：速度 1 倍，耗电 0.36 MW」，列名和单位跟着每个数走，读的人（和模型）只看这一行也不会认错
// cell：格子里的字怎么写（结构化数据去掉链接，Markdown 副本写全链接）
const rowText = (t, r, lang, cell = unlink) => {
  const heads = t.head.map(splitHead);
  const vals = r.slice(1).map((c, i) => (c === '—' ? '' : `${t.quiet ? '' : `${heads[i + 1].label} `}${withUnit(cell(c), heads[i + 1].unit)}`)).filter(Boolean);
  return `${cell(r[0])}${cjk(lang) ? '：' : ': '}${vals.join(cjk(lang) ? '，' : ', ')}`;
};
// 表摊成一行字（结构化数据用）
const tableText = (t, lang) => bodyRows(t).map((r) => rowText(t, r, lang)).join(cjk(lang) ? '；' : '; ');
// 右对齐、等宽的格：一个数或一段范围，前面可带约 / about / ~，后面可带单位
const NUM_CELL = /^(约|約|about|~)?\s*[\d,.]+(\s*[~–-]\s*[\d,.]+)?\s*(左右|%|[kMG]?[JW]|个|個|次|发|發)?$/; // 約、個、發：繁体页（faq.js 整份按字形转过）
// 能比大小的数那列（同单位、最大最小差不到 1000 倍）：格子带一段比例（--a 起、--b 止，0~1；有范围的列，单个数是一个点），
// 表格里画成尺寸线，代替名字和数之间那排引导点；只是装饰，读屏和抓取的看不到。比不了的表照样画引导点
const UNIT = { '': 1, k: 1e3, M: 1e6, G: 1e9 };
const cellNum = (c) => {
  const m = unlink(c).match(/^(?:约|約|about|~)?\s*([\d.,]+)(?:\s*[~–-]\s*([\d.,]+))?\s*(?:左右)?\s*([kMG]?)(?:[JW]|%|个|個|次|发|發)?$/);
  if (!m) return null;
  const n = (x) => Number(x.replace(/,/g, '')) * UNIT[m[3]];
  return [n(m[1]), n(m[2] ?? m[1])];
};
// 只画第一列能比的（用户 12/11：一行两条线太挤），别的数照常写
const barCols = (t) => {
  const cols = [];
  for (let i = 1; i < t.head.length; i++) {
    const v = bodyRows(t).map((r) => cellNum(r[i]));
    if (v.some((x) => !x)) continue;
    const max = Math.max(...v.map((x) => x[1]));
    const min = Math.min(...v.map((x) => x[0]).filter((x) => x > 0));
    if (!(max > 0) || max / min > 1000) continue;
    const ranged = v.some((x) => x[0] !== x[1]);
    cols.push({ i, ranged, v: v.map(([a, b]) => [ranged ? a / max : 0, b / max].map((x) => Math.round(x * 1000) / 1000)) });
  }
  return cols.slice(0, 1);
};
// 三种呈现怎么挑（docs/tables.md）：格子里有字或超过三列 → 清单；只有一列数、能比、不是范围 → 条形图；别的 → 表格
export const TABLE_KINDS = ['table', 'bars', 'list'];
export const tableKind = (t) => {
  if (t.show) return t.show;
  if (t.head.length > 3 || bodyRows(t).some((r) => r.slice(1).some((c) => c !== '—' && !NUM_CELL.test(unlink(c))))) return 'list';
  const b = barCols(t)[0];
  return t.head.length === 2 && b && !b.ranged ? 'bars' : 'table';
};
// 一列全是数时按小数点对齐（照 booktabs 的做法）：小数位少的格在数后面补空，等宽字一位一个 ch（1.5 后补一位，和 0.75 的点对齐）
const lastFrac = (c) => [...unlink(c).matchAll(/\d(\.\d+)?/g)].pop()?.[1]?.length ?? 0;
const fracPads = (t) =>
  t.head.map((_, i) => {
    const rows = bodyRows(t);
    if (!i || !rows.every((r) => NUM_CELL.test(r[i]))) return null;
    const f = rows.map((r) => lastFrac(r[i]));
    const most = Math.max(...f);
    return f.map((x) => most - x);
  });
// 名字前的游戏图标：按中文行名找物品（别的语言用中文同一行的名字，见 tipIcons）；找不到就空着。只给人认，alt 为空
const ICON_ALIAS = { 满的蓄电器: '蓄电器（满）', '氢、重氢': '氢' };
let itemByName;
const iconOf = (zhName) => {
  itemByName ??= Object.fromEntries(VANILLA.items.map((x) => [x.Name.replace(/\s/g, ''), x]));
  const x = itemByName[(ICON_ALIAS[zhName] ?? zhName).replace(/\s/g, '')];
  return x && ICON_FILES.has(`${x.IconName}.png`) ? x.IconName : null;
};
// 一张表每行的图标（分组行是 null）；没有一行有图标、或者表上写了 noIcons，就整张不留位
const tipIcons = (zhTable, t) => {
  if (!zhTable || t.noIcons || zhTable.rows.length !== t.rows.length) return null;
  const icons = zhTable.rows.map((r, k) => (isMark(r) ? null : t.rowItems ? itemById(t.rowItems[k]).IconName : iconOf(r[0])));
  return icons.some(Boolean) ? icons : null;
};
const imgIcon = (name, up) => `<img class="ic" src="${up}icons/${name}.png" alt="" width="18" height="18" loading="lazy">`;
const iconHtml = (icons, j, up) => (!icons ? '' : icons[j] ? imgIcon(icons[j], up) : '<i class="ic"></i>');
// 表格、条形图：<table>，组名一行（scope="rowgroup"），只空开的组下一行带 g。
// 表格：格子里的字包一层 span，引导点画在格子底上、span 用底色盖住字后面那段；画尺寸线的格子线和数一起放进 .bv（线占剩下的宽）。
// 条形图：数那格一条实心条（从零起，长短照最大的那个），数写在条尾
const gridHtml = (t, kind, icons, up) => {
  // 三列以上的表不画尺寸线（用户 12/11：已经有好几列数，再画线太丑），只剩两列的表画
  const bc = kind === 'table' && t.head.length === 2 ? barCols(t) : [];
  const pads = kind === 'table' ? fracPads(t) : [];
  const bars = kind === 'bars' ? barCols(t)[0] : null;
  // 文字列的表头和正文一样靠左。含「不限」的数量列仍按数字对齐表头。
  const rows = bodyRows(t);
  const numeric = t.head.map((_, i) => i > 0 && i !== bars?.i && rows.some((r) => NUM_CELL.test(unlink(r[i]))));
  const cell = (c, i, j) => {
    if (bars && i === bars.i) return `<td class="bk"><span class="fill" style="--w:${bars.v[j][1]}" aria-hidden="true"></span><span>${rich(c)}</span></td>`;
    const b = bc.find((x) => x.i === i);
    const pad = pads[i]?.[j] ? `<i class="dp" style="--dp:${pads[i][j]}"></i>` : '';
    const inner = b ? `<div class="bv"><span class="bar" style="--a:${b.v[j][0]};--b:${b.v[j][1]}" aria-hidden="true"></span><span>${rich(c)}${pad}</span></div>` : `<span>${rich(c)}${pad}</span>`;
    return `<td${NUM_CELL.test(c) ? ' class="n"' : ''}>${inner}</td>`;
  };
  let j = 0;
  let gap = false;
  const tr = (r, k) => {
    if (isMark(r)) {
      gap = !r.length;
      return r.length ? `<tr class="gh"><th colspan="${t.head.length}" scope="rowgroup">${rich(r[0])}</th></tr>` : '';
    }
    const html = `<tr${gap ? ' class="g"' : ''}><th scope="row"><span>${iconHtml(icons, k, up)}${rich(r[0])}</span></th>${r.slice(1).map((c, i) => cell(c, i + 1, j)).join('')}</tr>`;
    j++;
    gap = false;
    return html;
  };
  const cls = kind === 'bars' ? 'bars' : bc.length ? 'cmp' : '';
  return (
    `<div class="scroll"><table${cls ? ` class="${cls}"` : ''}>` +
    `<thead><tr>${t.head.map((h, i) => `<th scope="col"${numeric[i] ? ' class="n"' : ''}>${rich(h)}</th>`).join('')}</tr></thead>` +
    `<tbody>${t.rows.map(tr).join('')}</tbody>` +
    '</table></div>'
  );
};
// 清单：一项一行，每个值带列名（单位跟着数）；值是字的，列名和值上下排在名字下面。组名单独一行
const listHtml = (t, icons, up) => {
  const heads = t.head.map(splitHead);
  const words = bodyRows(t).some((r) => r.slice(1).some((c) => c !== '—' && !NUM_CELL.test(unlink(c))));
  const one = t.head.length === 2 && !words;
  const groups = [{ name: '', items: [] }];
  t.rows.forEach((r, k) => {
    if (isMark(r)) return groups.push({ name: r[0] ?? '', items: [] });
    const value = (c, i) => (t.cellItems && i === 0 ? itemsHtml(c, t.cellItems[k], (id) => imgIcon(itemById(id).IconName, up), esc) : rich(withUnit(c, heads[i + 1].unit)));
    const vals = r.slice(1).map((c, i) => (c === '—' ? '' : `<span class="kv"><small>${rich(heads[i + 1].label)}</small><b>${value(c, i)}</b></span>`)).join('');
    groups.at(-1).items.push(`<li>${t.pics ? picHtml(t.pics[k], up) : ''}<span class="nm">${t.pics ? '' : iconHtml(icons, k, up)}${rich(r[0])}</span><span class="vs">${vals}</span></li>`);
  });
  const cls = ['kvl', words ? 'tx' : '', one ? 'one' : '', t.pics ? 'pics' : '', t.cellItems ? 'its-t' : '', t.quiet ? 'quiet' : ''].filter(Boolean).join(' ');
  return groups.filter((g) => g.name || g.items.length).map((g) => `${g.name ? `<p class="gh">${rich(g.name)}</p>` : ''}<ul class="${cls}">${g.items.join('')}</ul>`).join('');
};
const tableHtml = (t, icons, up) => (tableKind(t) === 'list' ? listHtml(t, icons, up) : gridHtml(t, tableKind(t), icons, up));
// 示意图：一条可以带 fig（{ id, caption, alt, text: [...] }），画在答案第一段后面。图是装饰加说明，
// 读屏用 alt（aria-label），Markdown 副本写成一行「图：alt」；图里的字从 text 来，所以繁体、英文跟着数据走。
// latitude：同一张蓝图里东西隔 7 格的两座化工厂，赤道上放得下，到了高纬度格子变窄、建筑不变，撞上。
// text：[赤道那行, 高纬度那行, 隔几格, 放得下, 撞上]
const FIGS = {
  // 俯视图。小圆是同一堆矿点，单位米，机身在 (0, 0)，扇形朝上。样例和范围见 game-rules 第 93 条。
  'miner-fan': ([keep, outside, bury]) => {
    const veins = [
      [0, 6.67], [-0.15, 4.57], [-1.95, 5.9], [-0.38, 2.49], [2.08, 6.99], [1.58, 3.26],
      [-2.15, 3.96], [3.02, 4.78], [-1.49, 7.95], [-4.05, 5.76], [4.14, 6.63], [0.79, 8.65],
      [-3.19, 2.13], [5.11, 4.54], [-2.78, 9.6], [1.75, 1.16], [-5.15, 1.37], [6.72, 5.9],
      [-3.96, 11.34], [-2.26, 0.25], [-6.14, 5.91], [-4.86, 3.45], [7.04, 7.97],
    ];
    const scale = 16, r = 7.75 * scale, edge = 0.73, offset = 1.2;
    const dx = (r * Math.sqrt(1 - edge * edge)).toFixed(2);
    const dy = (r * edge).toFixed(2);
    const points = veins.map(([x, y]) => {
      const d = Math.hypot(x, y - offset);
      const covered = d <= 7.75 && y - offset >= d * edge;
      return `<circle cx="${(x * scale).toFixed(1)}" cy="${(-y * scale).toFixed(1)}" r="${covered ? 6 : 4.5}" fill="${covered ? 'var(--accent)' : 'var(--line-3)'}" stroke="var(--bg)" stroke-width="1.5"/>`;
    }).join('');
    return [
      '<svg viewBox="0 0 360 220" width="360" height="220">',
      '<g transform="translate(106 196)">',
      `<path d="M0 -${offset * scale}l-${dx} -${dy}a${r} ${r} 0 0 1 ${2 * dx} 0Z" fill="var(--accent)" fill-opacity=".09" stroke="var(--accent)" stroke-width="1.25"/>`,
      points,
      '<rect x="-17" y="-17" width="34" height="34" rx="5" class="bld"/>',
      '<circle r="9" fill="var(--bad)"/><path d="M-4 -4l8 8m0 -8l-8 8" stroke="white" stroke-width="2"/>',
      '</g>',
      '<path d="M151 61L187 24H229" fill="none" stroke="var(--accent)"/>',
      '<path d="M219 102H229" class="dimln"/>',
      '<path d="M117 196H229" stroke="var(--bad)"/>',
      `<text x="235" y="29">${esc(keep)}</text>`,
      `<text x="235" y="107">${esc(outside)}</text>`,
      `<text x="235" y="201" class="bad">${esc(bury)}</text>`,
      '</svg>',
    ].join('');
  },
  // 分馏塔俯视：氢从一个口进、对面的口出，重氢走侧面单独的口。text：[氢进, 氢出, 重氢, 分馏塔]
  'fractionator-ports': ([into, out, product, name]) => {
    const belt = (x, w) => `<rect class="belt" x="${x}" y="58" width="${w}" height="20"/>${Array.from({ length: Math.floor(w / 22) }, (_, i) => `<path class="dimln" d="M${x + 10 + i * 22} 63l5 5l-5 5"/>`).join('')}`;
    return [
      '<svg viewBox="0 0 360 176" width="360" height="176">',
      belt(0, 126), belt(234, 126),
      '<rect class="belt" x="170" y="122" width="20" height="54"/><path class="dimln" d="M175 134l5 5l5 -5M175 156l5 5l5 -5"/>',
      '<rect class="bld" x="126" y="14" width="108" height="108"/>',
      `<text x="180" y="73" text-anchor="middle">${esc(name)}</text>`,
      `<text x="0" y="48">${esc(into)}</text>`,
      `<text x="360" y="48" text-anchor="end">${esc(out)}</text>`,
      `<text x="200" y="154" class="key">${esc(product)}</text>`,
      '</svg>',
    ].join('');
  },
  latitude: (t) => {
    const W = 360, E = 24, B = 6.6 * E; // 图宽；赤道一格 24 像素；建筑东西宽 6.6 格（手机上也不缩太小）
    const row = (top, w, x0, label, status, bad) => {
      const c1 = x0 + 3.5 * w, c2 = x0 + 10.5 * w;
      const r1 = c1 - B / 2, r2 = c2 - B / 2;
      const ticks = Array.from({ length: 15 }, (_, i) => `M${(x0 + i * w).toFixed(1)} ${top + 92}v8`).join('');
      const over = r1 + B > r2 ? `<rect class="hit" x="${r2.toFixed(1)}" y="${top + 44}" width="${(r1 + B - r2).toFixed(1)}" height="40"/>` : '';
      return [
        `<text x="0" y="${top + 12}">${esc(label)}</text>`,
        `<text x="${W}" y="${top + 12}" text-anchor="end" class="${bad ? 'bad' : 'ok'}">${esc(status)}</text>`,
        `<text x="${((c1 + c2) / 2).toFixed(1)}" y="${top + 30}" text-anchor="middle" class="mono">${esc(t[2])}</text>`,
        `<path class="dimln" d="M${c1.toFixed(1)} ${top + 36}H${c2.toFixed(1)}M${c1.toFixed(1)} ${top + 32}v8M${c2.toFixed(1)} ${top + 32}v8"/>`,
        `<rect class="bld" x="${r1.toFixed(1)}" y="${top + 44}" width="${B.toFixed(1)}" height="40"/>`,
        `<rect class="bld" x="${r2.toFixed(1)}" y="${top + 44}" width="${B.toFixed(1)}" height="40"/>`,
        over,
        `<path class="ctr" d="M${c1.toFixed(1)} ${top + 40}V${top + 100}M${c2.toFixed(1)} ${top + 40}V${top + 100}"/>`,
        `<path class="cells" d="M${x0.toFixed(1)} ${top + 100}H${(x0 + 14 * w).toFixed(1)}${ticks}"/>`,
      ].join('');
    };
    const at = (w) => (W - 14 * w) / 2;
    return `<svg viewBox="0 0 ${W} 228" width="${W}" height="228">${row(4, E, at(E), t[0], t[3], false)}${row(122, 0.8 * E, at(0.8 * E), t[1], t[4], true)}</svg>`;
  },
};
const figHtml = (f) => `<figure class="tfig"><figcaption>${esc(f.caption)}</figcaption><div role="img" aria-label="${esc(f.alt)}">${FIGS[f.id](f.text)}</div></figure>`;
// 每页只加载一张图。简中、英文的三个局部按步骤排在同一张图里，其他语言只用无字工具栏。
const BLUEPRINT_BUTTONS = {
  zh: { file: 'blueprint-buttons.webp', paste: 192, save: 144 },
  en: { file: 'blueprint-buttons-en.webp', paste: 240, save: 156 },
};
const blueprintButton = (step, up, lang) => {
  const buttons = BLUEPRINT_BUTTONS[lang];
  if (!buttons) {
    if (step !== 2) return '';
    return `<img src="${up}img/blueprint-toolbar.webp" alt="" loading="lazy" decoding="async" width="192" height="96" style="display:block;margin:6px 0 12px;border-radius:4px">`;
  }
  const region = { 2: [192, 96, 0], 3: [buttons.paste, 48, 96], 4: [buttons.save, 64, 144] }[step];
  if (!region) return '';
  const [width, height, y] = region;
  return `<img src="${up}img/${buttons.file}" alt="" loading="lazy" decoding="async" width="${width}" height="${height}" style="display:block;margin:6px 0 12px;object-fit:none;object-position:0 -${y}px;border-radius:4px">`;
};
// 一条的答案：表和它前面那句（表题）包进 <figure>，表题是 <figcaption>，读网页的模型也知道这句是哪张表的
const answersHtml = (x, zhItem, up, lang) => {
  const zhTables = zhItem?.a.filter(isTable) ?? [];
  const out = [];
  let k = 0;
  for (let i = 0; i < x.a.length; i++) {
    const p = x.a[i];
    if (!isTable(p) && !isTable(x.a[i + 1])) {
      out.push(`<p>${rich(p)}</p>`);
      if (x.id === 'bp-library-import') out.push(blueprintButton(i + 1, up, lang));
      if (i === 0 && x.calc) out.push(collectorHtml(x.calc, esc));
      if (i === 0 && x.fig) {
        if (x.fig.steps || x.fig.shot) {
          out.push(stationGuide(x, up, esc, lang));
          i += x.fig.steps?.length ?? 0; // 各步骤与截图一同输出，每段只排一次
        } else out.push(figHtml(x.fig));
      }
      continue;
    }
    const cap = isTable(p) ? '' : `<figcaption>${rich(p)}</figcaption>`;
    const t = isTable(p) ? p : x.a[++i];
    out.push(`<figure class="t-${tableKind(t)}">${cap}${tableHtml(t, tipIcons(zhTables[k++], t), up)}</figure>`);
  }
  return out.join('');
};
/** FAQPage 结构化数据（一问一答，链接只留文字） */
const faqLd = (items, lang) => ({
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  inLanguage: LANGS[lang].hreflang,
  mainEntity: items.map((x) => ({ '@type': 'Question', name: x.q, acceptedAnswer: { '@type': 'Answer', text: x.a.map((p) => plain(p, lang) + (isTable(p) ? (LANGS[lang].sep ? '.' : '。') : '')).join(LANGS[lang].sep) } })),
});
const tipItems = (lang) => TIPS[lang].groups.flatMap((g) => g.items);
const ldScript = (ld) => `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`;
/**
 * 入口页面底下的简介和常见问题（web/faq.js 里这一页、这种语言的那份），后面跟 FAQPage 结构化数据。
 * 简介的标题是这一页唯一的 h1（四个工具的页头都不用 h1：宽屏左上角写的是站名「戴森球计划工具箱」）。
 * 这一页这种语言没写简介时（预览器、种子查找器的有些语言）不放，返回空串。hrefs 同 rich。
 */
export const about = (kind, lang, hrefs, { schema = true, swap } = {}) => { // 新版页面（web/next）打包时也用：页面底下的简介和常见问题
  const a = ABOUT[kind][lang];
  if (!a) return '';
  const faq = swap ? a.faq.map((x) => ({ ...x, a: x.a.map((p) => p.replace(...swap)) })) : a.faq;
  const h = 1;
  return [
    `<section class="about" lang="${LANGS[lang].html}" data-i18n="off" aria-labelledby="about-title">`,
    `<h${h} id="about-title">${esc(a.title)}</h${h}>`,
    ...a.lead.map((p) => `<p>${rich(p, hrefs)}</p>`),
    `<h${h + 1}>${esc(a.faqTitle)}</h${h + 1}>`,
    '<div class="faq">',
    ...faq.map((x) => `<details><summary>${esc(x.q)}</summary>${x.a.map((p) => `<p>${rich(p, hrefs)}</p>`).join('')}</details>`),
    '</div>',
    '</section>',
    ...(schema ? [ldScript(faqLd(faq, lang))] : []),
  ].join('\n');
};
/**
 * 访问统计：Cloudflare Web Analytics（不用 cookie），只在 dspbp.com 上加载——本地打开、离线下载的整份、DSQ 那份都不统计。
 * DNS 没开 Cloudflare 代理，它不能自动注入，所以写在页面里（token 是公开的，网页源代码里谁都看得见）。
 * 打开过 ?notrack 的浏览器不加载（web/src/entry.js 的 askNotrack；这一段跑得比它早，所以也看地址）
 */
const ANALYTICS =
  "<script>if (location.hostname === 'dspbp.com') { let off = null; try { off = new URLSearchParams(location.search).get('notrack') ?? localStorage.getItem('dsphc-notrack'); } catch {} " +
  "if (off == null || off === '0') { const s = document.createElement('script'); s.src = 'https://static.cloudflareinsights.com/beacon.min.js'; " +
  's.defer = true; s.dataset.cfBeacon = \'{"token": "a0dba38430c44c619e12d3b3828e0cca"}\'; document.head.append(s); } }</script>';
/** 头上加的标签（og:site_name 是整个网站的名字，用生成器的） */
const headTags = (pages, lang) => {
  const p = pages[lang];
  return [
    ANALYTICS,
    `<meta name="description" content="${attr(p.description)}">`,
    `<link rel="canonical" href="${url(pages, lang)}">`,
    ...alternates(pages, 'link').map((x) => x.replace('/>', '>')),
    '<meta property="og:type" content="website">',
    `<meta property="og:site_name" content="${attr(GEN[lang].name)}">`,
    `<meta property="og:title" content="${attr(p.title || p.name)}">`,
    `<meta property="og:description" content="${attr(p.description)}">`,
    `<meta property="og:url" content="${url(pages, lang)}">`,
    `<meta property="og:image" content="${SITE}${p.image}">`,
    '<meta property="og:image:type" content="image/webp">',
    `<meta property="og:image:width" content="${IMG.w}">`,
    `<meta property="og:image:height" content="${IMG.h}">`,
    `<meta property="og:image:alt" content="${attr(p.imageAlt)}">`,
    `<meta property="og:locale" content="${p.locale}">`,
    ...Object.keys(pages).filter((l) => l !== lang).map((l) => `<meta property="og:locale:alternate" content="${pages[l].locale}">`),
    '<meta name="twitter:card" content="summary_large_image">',
  ];
};

/**
 * 新版页面（web/next，tools/build-next.mjs）的一个入口的头：<html> 标签、标题、搜索引擎和分享卡片的标签（同旧版 headTags），
 * 各语言同一页的地址（从网站根目录起，语言菜单和页面开头那段脚本用）。kind：'gen' | 'calc' | 'view' | 'seed' | 'sphere'
 */
export function nextHead(kind, lang) {
  const pages = { gen: GEN, calc: NEXT_CALC, view: VIEW, seed: SEED, sphere: SPHERE }[kind];
  return { html: htmlTag(pages, lang, ` data-lang="${lang}"`), title: pages[lang].title, tags: headTags(pages, lang), alt: Object.fromEntries(Object.keys(pages).map((l) => [l, `/${pages[l].path}`])) };
}

/** 四个工具入口共有的头几步：<html> 标签（rest 是模板里 lang 后面的属性）、语言按钮、标题、默认语言写死成这个入口的 */
const entry = (page, pages, lang, rest = '') => {
  let s = must(page, `<html lang="zh-CN"${rest}>`, htmlTag(pages, lang, rest));
  s = langBtn(s, lang);
  s = must(s, /<title>[^<]*<\/title>/.exec(s)[0], `<title>${attr(pages[lang].title)}</title>`);
  return must(s, "/*__LANG__*/'auto'", `'${lang}'`);
};
/** 网站图标、页头的 logo、window.dsphcRoot 指到网站根目录（up） */
const rooted = (s, up) => {
  s = must(s, '<link rel="icon" href="favicon.ico">', `<link rel="icon" href="${up}favicon.ico">`);
  s = must(s, '<img class="logo" src="favicon.ico"', `<img class="logo" src="${up}favicon.ico"`);
  return must(s, "/*__ROOT__*/''", JSON.stringify(up));
};
/** 网站上的入口收尾：网站图标那行（from 是它现在的路径）指到根目录 up，后面接上 headTags；再照这种语言预渲染（计算器用计算器的语言包，别的用生成器的） */
const finish = (s, pages, lang, up, from = up) =>
  prerender(must(s, `<link rel="icon" href="${from}favicon.ico">`, `<link rel="icon" href="${up}favicon.ico">\n${headTags(pages, lang).join('\n')}`), packFor(lang, pages === CALC ? 'calc' : 'generator'));

/**
 * 网站上蓝图生成器的一个入口：page 是打包好的页面（模板填好脚本），lang 是 LANGS 里的一种。外语那份放在各自的子目录里（文件名同中文那份）：网站图标、icons/ 往上一层找。
 */
export function sitePage(page, lang) {
  const up = toRoot(lang);
  let s = rooted(entry(page, GEN, lang), up);
  s = must(s, '/*__ALT__*/null', JSON.stringify(alts(GEN, lang)));
  s = tipsLink(s, lang, 0);
  s = must(s, '<!--__ABOUT__-->', about('gen', lang));
  return finish(s, GEN, lang, up);
}

/**
 * 网站上量产计算器的一个入口：html 是 web/calc/index.html。中文的在 calc/（计算器的脚本、图集、各语言的 calc-语言.js 都放这里），外语的在 en/calc/、ja/calc/，
 * 脚本和图集回 calc/ 找；网站图标在根目录。「生成蓝图」开同语言的生成器（上一层的 index.html），语言按钮在各语言入口之间跳。
 */
export function calcPage(html, lang) {
  const up = toRoot(lang, 1); // 到网站根目录
  const lib = LANGS[lang].dir ? `${up}calc/` : ''; // 到 calc/
  let s = entry(html, CALC, lang, ' class="boot"');
  if (lib) {
    for (const f of ['dsq-data.js', 'calc-icons.js', 'calc-ext.js', 'calc.js']) s = must(s, `<script defer src="${f}"></script>`, `<script defer src="${lib}${f}"></script>`);
    s = must(s, '<link rel="preload" href="calc-icons.avif"', `<link rel="preload" href="${lib}calc-icons.avif"`);
    s = must(s, 'url(calc-icons.webp);', `url(${lib}calc-icons.webp);`);
    s = must(s, 'image-set(url(calc-icons.avif) type("image/avif"), url(calc-icons.webp) type("image/webp"))', `image-set(url(${lib}calc-icons.avif) type("image/avif"), url(${lib}calc-icons.webp) type("image/webp"))`);
  }
  s = must(s, '<img class="logo" src="favicon.ico"', `<img class="logo" src="${up}favicon.ico"`);
  s = must(s, '/*__ALT__*/null', JSON.stringify(alts(CALC, lang, 1)));
  s = must(s, "/*__GEN__*/'generator.html'", JSON.stringify('../index.html'));
  s = must(s, "/*__VIEW__*/'viewer.html'", JSON.stringify('../viewer/index.html'));
  s = must(s, 'id="tool-seed" href="seed.html"', 'id="tool-seed" href="../seed/"'); // 同语言的种子查找器在上一层的 seed/
  // 页头的生成器、预览器两格：calc.js 跑起来照上面的 dsphcGen、dsphcView 再写一遍（带 ?lang=），这里先写对，脚本还没跑完就点、不跑脚本的抓取器也去得了
  s = must(s, 'id="tool-gen" href="generator.html"', 'id="tool-gen" href="../"');
  s = must(s, 'id="tool-view" href="viewer.html"', 'id="tool-view" href="../viewer/"');
  s = tipsLink(s, lang, 1);
  s = must(s, '<!--__ABOUT__-->', about('calc', lang));
  const desc = /<meta name="description" content="[^"]*">\n/.exec(s);
  if (!desc) throw new Error('没找到计算器原来的 description');
  s = s.replace(desc[0], ''); // 换成下面网站的那句
  return finish(s, CALC, lang, up, '');
}

// 新版计算器只换问答中介绍无带按钮的那一句。先换再出正文和 FAQPage，兼容界面仍用原文。
const BELTLESS = {
  zh: '点「生成无带蓝图」出的是无带流蓝图。',
  en: 'Generate beltless blueprint makes a beltless layout instead.',
  fr: '«\u00a0Générer le plan sans convoyeur\u00a0» donne à la place un plan sans convoyeur.',
  de: '„Bandlosen Bauplan erstellen“ liefert stattdessen einen bandlosen Bauplan.',
  ja: '「ベルトレス設計図を生成」を押すと、ベルトレスの設計図ができます。',
  ko: '"무벨트 청사진 생성"을 누르면 무벨트 청사진이 나옵니다.',
  es: 'Con "Generar plano sin cintas" obtienes en cambio un plano sin cintas.',
  ru: 'А кнопка «Создать чертёж без конвейеров» расставит ту же линию в бесконвейерный чертёж.',
};
BELTLESS['zh-hant'] = toHant(BELTLESS.zh);
export function nextCalcAbout(lang) {
  const tower = '点「生成一塔一物蓝图」出的是一塔一物蓝图：一座物流站只管一种产物，贴一次就能用。';
  const pack = packFor(lang, 'next');
  const t = pack && createTranslator(pack);
  // 左下角按钮用短译名，整句译文有的用的是长名。
  const button = pack?.scoped?.find(([s]) => s === '.cl-page .hot.tw')?.[1].生成一塔一物蓝图;
  const text = t ? t.translate(tower) : tower;
  const to = button ? text.replace(t.translate('生成一塔一物蓝图'), button) : text;
  return about('calc', lang, undefined, { swap: [BELTLESS[lang], to] });
}

/** 本地计算器各语言共用一个 index.html，生成器在各自的语言目录里。结构化数据只用于网站。 */
export const localCalcAbout = (lang) => about('calc', lang, { '../': LANGS[lang].dir + 'generator.html' }, { schema: false });

/** 本地 web/dist 那份的预览器、种子查找器：简介里的链接换成同目录的文件（网站上的「../」是同语言的生成器） */
const LOCAL_HREFS = { '../': 'generator.html' };
/** 预览器、种子查找器页头四个工具里的别的工具：[模板里的地址（本地，计算器另加上到 web/dist 根目录的路径）, 网站上的地址] */
const TOOL_HREFS = { calc: ['index.html', '../calc/'], gen: ['generator.html', '../'], view: ['viewer.html', '../viewer/'], seed: ['seed.html', '../seed/'] };
/**
 * 蓝图预览器（kind 是 'view'）、种子查找器（'seed'）的一个入口：page 是打包好的页面（web/viewer.template.html、web/seed.template.html 套上生成器模板的头）。
 * site：网站上的那份（发布副本打包），放在 viewer/、en/viewer/ …（同计算器，入口下面一层），头上加搜索引擎和分享卡片的标签，
 * 四个工具去同语言的 ../calc/、../ …；不是网站的（tools/build-web.js 出 web/dist 的）放在生成器旁边（viewer.html、en/viewer.html），
 * 菜单去同目录的 generator.html 和根目录的 index.html（计算器）。种子查找器的物品图标用量产计算器的图集（网站上在 calc/，本地在 web/dist 根目录）
 */
function toolPage(kind, page, lang, site) {
  const pages = kind === 'view' ? VIEW : SEED;
  const up = toRoot(lang, site ? 1 : 0); // 到网站根目录（本地是 web/dist）
  let s = rooted(entry(page, pages, lang), up);
  // 语言菜单跳去别的语言的同一个工具：网站上走各语言的 viewer/、seed/，本地是各语言目录（页面开头那段脚本接上这一页的文件名）
  s = must(s, '/*__ALT__*/null', JSON.stringify(site ? alts(pages, lang, 1) : Object.fromEntries(others(lang).map((l) => [l, up + LANGS[l].dir]))));
  for (const tool of ['calc', 'gen', kind === 'view' ? 'seed' : 'view']) {
    const [file, dir] = TOOL_HREFS[tool];
    s = must(s, `id="tool-${tool}" href="${file}"`, `id="tool-${tool}" href="${site ? dir : tool === 'calc' ? up + file : file}"`);
  }
  s = tipsLink(s, lang, 1, site);
  s = must(s, '<!--__ABOUT__-->', about(kind, lang, site ? {} : LOCAL_HREFS));
  return site ? finish(s, pages, lang, up) : prerender(s, packFor(lang, 'generator'));
}
export function viewerPage(page, lang, { site = true } = {}) {
  return toolPage('view', page, lang, site);
}
export function seedPage(page, lang, { site = true } = {}) {
  return toolPage('seed', page, lang, site);
}
// 游戏资料页（游戏机制实测）、配方速度表的页头：样子同 12/10 以前（高 56，左边站名，右边一排链接和语言下拉，在图纸色的那条里；用户 12/10「上面没以前好看」），
// 链接是四个工具、「游戏资料」（12/10 起各工具页的第 5 格）、配方速度表；这一页那条加亮、下面一道线，换页时线滑过去（TOOL_NAV_JS）。
// 字同各页的词典（site 同 '戴森球计划工具箱'，tips 同 '游戏资料'；日文没有站名，同工具页退回英文）；语言是一个下拉（<details>，点别处收起）
const SITE_NAV = {
  zh: { site: '戴森球计划工具箱', gen: '蓝图生成器', calc: '量产计算器', view: '蓝图预览器', seed: '种子查找器', tips: '游戏资料', recipes: '配方速度表', lang: '语言' },
  en: { site: 'DSP Toolkit', gen: 'Blueprint Generator', calc: 'Production Calculator', view: 'Blueprint Viewer', seed: 'Seed Finder', tips: 'Game doc', recipes: 'Recipe speeds', lang: 'Language' },
  ja: { site: 'DSP Toolkit', gen: '設計図ジェネレーター', calc: '生産計算機', view: '設計図ビューアー', seed: 'シードファインダー', tips: 'ゲームの仕組み', lang: '言語' },
};
SITE_NAV['zh-hant'] = hant(SITE_NAV.zh);
/** page：'tips' 或 'recipes'；pages：这一页各语言的地址；depth：这一页在入口下几层（游戏机制页、配方速度表 1，游戏机制的分组页 2）；
 * sub：分组页（页头「游戏资料」仍是选中的，带链接回目录页） */
const pageNav = (lang, page, pages, depth = 1, sub = false) => {
  const n = SITE_NAV[lang];
  const d = '../'.repeat(depth);
  const item = (href, text, cur) => (cur ? `<a class="tool-tab" aria-current="${sub ? 'true' : 'page'}"${sub ? ` href="${href}"` : ''}>${esc(text)}</a>` : `<a class="tool-tab" href="${href}">${esc(text)}</a>`);
  const docs = [['tips', `${d}tips/`, n.tips], ...(RECIPE_LANGS.includes(lang) ? [['recipes', `${d}recipes/`, n.recipes]] : [])];
  const tabs = item(`${d}calc/`, n.calc) + item(d, n.gen) + item(`${d}viewer/`, n.view) + item(`${d}seed/`, n.seed) + docs.map(([p, href, text]) => item(href, text, p === page)).join('');
  const tools = `<a href="${d}calc/">${esc(n.calc)}</a><a href="${d}">${esc(n.gen)}</a><a href="${d}viewer/">${esc(n.view)}</a><a href="${d}seed/">${esc(n.seed)}</a>` +
    docs.filter(([p]) => p !== page).map(([, href, text]) => `<a href="${href}">${esc(text)}</a>`).join('');
  const up = toRoot(lang, depth);
  const langLinks = Object.keys(pages).filter((l) => l !== lang).map((l) => `<a href="${up}${pages[l].path}" hreflang="${LANGS[l].hreflang}" lang="${LANGS[l].html}">${esc(LANGS[l].name)}</a>`).join('');
  const brand = `<a class="brand" href="${d}"><img src="${up}favicon.ico" alt="" width="20" height="20"><span>${esc(n.site)}</span></a>`;
  return {
    header: `<header class="top shell">${brand}<div class="top-r"><nav class="links" id="tool-nav">${tabs}</nav><details class="lang"><summary aria-label="${esc(n.lang)}">${esc(LANGS[lang].name)}</summary><div class="lang-menu">${langLinks}</div></details></div></header>`,
    footer: `<footer class="shell"><nav class="links">${tools}${langLinks}</nav></footer>`,
  };
};
// 换工具的动画：同 web/index.template.html <head> 里那段（那边改了这里跟着改）。样式在 TIPS_CSS 的 .tab-ink、.is-going
const TOOL_NAV_JS = `(function () {
  var root = document.documentElement, ink = null;
  var clean = function () {
    root.classList.remove('vt-nav');
    if (ink) ink.remove();
    ink = null;
    var going = document.querySelectorAll('.tool-tab.is-going');
    for (var i = 0; i < going.length; i++) going[i].classList.remove('is-going');
  };
  var swap = function (e) {
    var vt = e.viewTransition;
    if (!vt) return;
    vt.ready.catch(function () {});
    clean();
    var cur = document.querySelector('#tool-nav [aria-current]');
    if (!cur) return;
    root.classList.add('vt-nav');
    ink = document.createElement('i');
    ink.className = 'tab-ink';
    ink.setAttribute('aria-hidden', 'true');
    cur.appendChild(ink);
    vt.finished.then(clean, clean);
  };
  addEventListener('pageswap', swap);
  addEventListener('pagereveal', swap);
  addEventListener('pageshow', function (e) { if (e.persisted) clean(); });
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('#tool-nav .tool-tab[href]');
    if (!a || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target === '_blank') return;
    a.classList.add('is-going');
    setTimeout(function () { a.classList.remove('is-going'); }, 15000);
  });
})();`;
// 手机上一排链接放不下、左右滑：页面画出来之前把这一页那条滚进来（不然「游戏资料」「配方速度表」一开始在屏幕外）
const NAV_SCROLL = "(function(){var n=document.getElementById('tool-nav'),c=n&&n.querySelector('[aria-current]');if(c&&n.scrollWidth>n.clientWidth){var d=c.getBoundingClientRect().right-n.getBoundingClientRect().right;if(d>0)n.scrollLeft+=d;}})();";
const LANG_MENU = "document.addEventListener('click',function(e){[].forEach.call(document.querySelectorAll('details.lang[open]'),function(d){if(!d.contains(e.target))d.removeAttribute('open');});});";
/**
 * 游戏机制页（page 是 'tips'）、配方速度表（'recipes'）的整页：头上同生成器的标签，页头是蓝图色的一条（右上角的链接、标题、导语、分组），下面接 body。
 * t：这一页这种语言的字（title、name、lead、topicsTitle）；css 是接在游戏机制页样式后面的；ld：结构化数据；chips：分组 [链接, 名字, 条数, 是不是这一页]
 */
function sidePage(lang, page, { t, css = '', ld = [], chips, body, script, pages = page === 'tips' ? TIPS_PAGES : RECIPE_PAGES, depth = 1, sub = false, head = '', search = '' }) {
  const nav = pageNav(lang, page, pages, depth, sub);
  return [
    '<!doctype html>',
    `<html lang="${LANGS[lang].html}">`,
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${esc(t.title)}</title>`,
    `<link rel="icon" href="${toRoot(lang, depth)}favicon.ico">`,
    ...headTags(pages, lang),
    ...(head ? [`<script>${head}</script>`] : []),
    `<style>${TIPS_CSS}${css}</style>`,
    `<style class="dark-css" media="(prefers-color-scheme: dark)">${TIPS_DARK}</style>`,
    `<script>${TIPS_THEME}</script>`,
    '<link rel="expect" href="#tool-nav" blocking="render">',
    `<script>${TOOL_NAV_JS}</script>`,
    ...ld,
    ...mdLink(lang),
    '</head>',
    '<body>',
    '<div class="band">',
    nav.header,
    `<script>${NAV_SCROLL}</script>`,
    '<div class="head shell">',
    `<h1>${esc(t.name)}</h1>`,
    ...t.lead.map((p) => `<p class="lead">${rich(p)}</p>`),
    `<nav class="chips" aria-label="${esc(t.topicsTitle)}">${chips.map(([href, title, n, cur]) => `<a href="${href}"${cur ? ' aria-current="page"' : ''}>${esc(title)}<small>${n}</small></a>`).join('')}</nav>`,
    '</div>',
    '</div>',
    ...body,
    nav.footer,
    ...(search ? [search] : []),
    `<script>${script}</script>`,
    '</body>',
    '</html>',
    '',
  ].join('\n');
}
/**
 * 网站上「已知游戏机制」的一页（各语言入口下的 tips/index.html），整页在这里出，静态文字：
 * 页头是蓝图色的一条（标题、去生成器的按钮、分组），下面左边目录、右边一栏正文；每个问题一个 h3 带锚点（#id，生成器页面底下链过来），
 * 关键数（key）画成图纸上标注尺寸的样子。强调色只用在去生成器的按钮、目录里正读到的那条和正文里的链接。
 * 头上同生成器的标签，FAQPage 结构化数据；颜色同生成器（系统深色时深色；计算器顶栏手动选过的照 dsphc-theme）。
 */
function tipsWholePage(lang) {
  const t = TIPS[lang];
  const zhTip = Object.fromEntries(tipItems('zh').map((x) => [x.id, x]));
  const up = toRoot(lang, 1);
  const dim = (x) => (x.key ? `<span class="dim">${esc(x.key)}</span>` : '');
  return sidePage(lang, 'tips', {
    t,
    ld: [ldScript(faqLd(tipItems(lang), lang))],
    chips: t.groups.map((g) => [`#${g.id}`, g.title, g.items.length]),
    body: [
      '<div class="shell body">',
      `<nav class="toc" aria-labelledby="toc-title"><h2 id="toc-title">${esc(t.tocTitle)}</h2>`,
      ...t.groups.map((g) => `<div class="toc-g"><a class="toc-h" href="#${g.id}">${esc(g.title)}</a><ul>${g.items.map((x) => `<li><a href="#${x.id}">${esc(x.q)}</a></li>`).join('')}</ul></div>`),
      '</nav>',
      '<main>',
      ...t.groups.flatMap((g) => [
        `<section id="${g.id}"><h2>${esc(g.title)}</h2>`,
        ...g.items.map((x) => `<article><div class="q"><h3 id="${x.id}">${esc(x.q)}</h3>${dim(x)}</div>${answersHtml(x, zhTip[x.id], up, lang)}</article>`),
        '</section>',
      ]),
      askBlock(lang),
      '</main>',
      '</div>',
    ],
    script: `${TIPS_SPY}${LANG_MENU}${TIPS_ASK}`,
  });
}

/** 分组页里的答案：数据里的相对链接是相对 /tips/ 写的，分组页在 /tips/<组>/，深一层，补一层 ../ */
const deepen = (html) => html.replace(/href="(?!https?:|#)/g, 'href="../');
/** 游戏机制目录页（/tips/）里旧链接 #问题 id、#组 id 跳去新的分组页：地址里 # 后面不会发给服务器（GitHub Pages 也做不了跳转），只能页面里的脚本跳；本地文件（index.html 结尾的地址）跳去分组页的 index.html */
const redirectScript = () => {
  const { items, groups } = tipsRedirects();
  return `(function(){var h=location.hash.slice(1);if(!h)return;var I=${JSON.stringify(items)},G=${JSON.stringify(groups)},o=Object.prototype.hasOwnProperty,x=/index\\.html$/.test(location.pathname)?'index.html':'';` +
    "if(h==='pairing-modes')h='dedicated-route';if(h==='accumulator')h='energy-exchanger';if(o.call(I,h))location.replace(I[h]+'/'+x+'#'+h);else if(o.call(G,h))location.replace(G[h]+'/'+x);})();";
};
// 目录页每格的问题列表在同一条线截住（用户 12/11 截图画了一条线：「对齐」）：一格最多放「一行组名 + 4 个问题、其中 3 个两行」那么高
// （按页面上的行高、内边距算，字号变了跟着变），放不下的问题整条不出（「全部 N 条」照写总数）；改窗口宽、字体载完再算一遍。不开脚本时照旧全出。
// 输出进页面的脚本里别写中文注释（繁体页不能有简体专有字）
const CAT_FIT = "(function(){var m=document.querySelector('main.cat');if(!m)return;" +
  "function fit(){var S=m.querySelectorAll('section');S.forEach(function(s){s.querySelectorAll('li[hidden]').forEach(function(l){l.hidden=false;});});" +
  "var a=m.querySelector('li a'),h=m.querySelector('h2');if(!a||!h)return;var c=getComputedStyle(a),d=getComputedStyle(h),lh=parseFloat(c.lineHeight),p=parseFloat(c.paddingTop)+parseFloat(c.paddingBottom);" +
  "var B=parseFloat(d.lineHeight)+parseFloat(d.marginBottom)+4*(p+2*lh)-lh;" +
  "S.forEach(function(s){var t=s.querySelector('h2').getBoundingClientRect().top,L=s.querySelectorAll('li');for(var i=1;i<L.length;i++){if(L[i].getBoundingClientRect().bottom-t>B+1){for(var j=i;j<L.length;j++)L[j].hidden=true;break;}}});}" +
  "fit();addEventListener('resize',fit);if(document.fonts)document.fonts.ready.then(fit);})();";
/** 网站上「游戏机制」的目录页（各语言入口下的 tips/index.html，有分组页的语言）：页头同一整页（标题、导语、分组），下面每组一格（四栏细线格）：游戏图标、组名、前 4 个问题、「全部 N 条」，都链到分组页；不放答案。全部问题在各分组页和 index.md 里 */
function tipsCatalogPage(lang) {
  const t = TIPS[lang];
  return sidePage(lang, 'tips', {
    t,
    css: SPLIT_CSS + SEARCH_CSS,
    search: tipSearchBox(lang, 1),
    head: redirectScript(),
    chips: [['#', SPLIT_TEXT[lang].all, tipItems(lang).length, true], ...t.groups.map((g) => [`${g.id}/`, g.title, g.items.length])],
    body: [
      '<main class="shell cat">',
      ...t.groups.map((g) =>
        `<section id="${g.id}"><h2><a href="${g.id}/"><img src="${toRoot(lang, 1)}icons/${GROUP_ICONS[g.id]}.png" alt="" width="24" height="24">${esc(g.title)}</a></h2>` +
        `<ul>${g.items.slice(0, 4).map((x) => `<li><a href="${g.id}/#${x.id}">${esc(x.q)}</a></li>`).join('')}</ul>` +
        `<a class="all" href="${g.id}/">${esc(SPLIT_TEXT[lang].more.replace('{n}', g.items.length))}</a></section>`),
      '</main>',
    ],
    script: LANG_MENU + CAT_FIT + SEARCH_SCRIPT,
  });
}
/** 左边目录里一条叫什么：一行放不下的在数据里另写了短名（nav），别的就是原问题去掉问号；正文的标题一直是整句 */
export const tocName = (x) => x.nav ?? x.q.replace(/[？?]$/, '');
/** 一组一页（/tips/<组>/）：页头、样式同一整页，h1 是这组的 pageTitle、导语是 pageDescription，分组按钮链到各组的页（这一组选中），左边目录只列这一组的问题（标题是图标、组名和条数；短名见 tocName，数据里 part 是从这一条起的小组名，只在目录里出），正文是这一组的条目，页底上一组、下一组，再接提问框 */
function tipsGroupPage(lang, gid) {
  const t = TIPS[lang];
  const i = TIPS_GROUPS.indexOf(gid);
  const g = t.groups[i];
  const guides = g.items.some((x) => x.fig?.steps || x.fig?.shot);
  const calc = g.items.some((x) => x.calc);
  const extras = calc || g.items.some((x) => x.a.some((p) => p.pics || p.cellItems));
  const zhTip = Object.fromEntries(tipItems('zh').map((x) => [x.id, x]));
  const up = toRoot(lang, 2);
  const dim = (x) => (x.key ? `<span class="dim">${esc(x.key)}</span>` : '');
  const sx = SPLIT_TEXT[lang];
  const near = (j, label, rel) => (t.groups[j] ? `<a class="${rel}" rel="${rel}" href="../${t.groups[j].id}/"><small>${esc(label)}</small><span>${esc(t.groups[j].title)}</span></a>` : '');
  return sidePage(lang, 'tips', {
    t: { title: g.pageTitle, name: g.pageTitle, lead: [g.pageDescription], topicsTitle: t.topicsTitle },
    css: SPLIT_CSS + SEARCH_CSS + (guides ? GUIDE_CSS : '') + (extras ? EXTRA_CSS : ''),
    search: tipSearchBox(lang, 2),
    pages: TIPS_GROUP_PAGES[gid],
    depth: 2,
    sub: true,
    ld: [ldScript(faqLd(g.items, lang))],
    chips: [['../', sx.all, tipItems(lang).length, false], ...t.groups.map((x) => [`../${x.id}/`, x.title, x.items.length, x.id === gid])],
    body: [
      '<div class="shell body">',
      `<nav class="toc" aria-labelledby="toc-title"><h2 id="toc-title"><img src="${up}icons/${GROUP_ICONS[g.id]}.png" alt="" width="20" height="20">${esc(g.title)}<small>${g.items.length}</small></h2>`,
      `<ul>${g.items.map((x) => (x.part || x.subhead ? `<li class="toc-h">${esc(x.part || x.subhead)}</li>` : '') +
        `<li><a href="#${x.id}">${esc(tocName(x))}</a></li>`).join('')}</ul>`,
      '</nav>',
      '<main>',
      `<section id="${g.id}">`,
      ...g.items.flatMap((x) => [
        ...(x.subhead ? [`<h2 class="subhead">${esc(x.subhead)}</h2>`] : []),
        `<article><div class="q"${x.id === 'dedicated-route' ? ' id="pairing-modes"' : x.id === 'energy-exchanger' ? ' id="accumulator"' : ''}><h3 id="${x.id}">${esc(x.q)}</h3>${dim(x)}</div>${deepen(answersHtml(x, zhTip[x.id], up, lang))}</article>`,
      ]),
      '</section>',
      `<nav class="pager" aria-label="${esc(t.topicsTitle)}">${near(i - 1, sx.prev, 'prev')}<a class="top" href="#top">${esc(sx.top)}</a>${near(i + 1, sx.next, 'next')}</nav>`,
      askBlock(lang),
      '</main>',
      '</div>',
    ],
    script: SCROLL_TOPIC + TIPS_SPY + LANG_MENU + TIPS_ASK + SEARCH_SCRIPT + (calc ? `(${wireCollector})(document);` : ''),
  });
}
/** 游戏机制页：有分组页的语言（SPLIT_LANGS）出目录页，别的（日文）还是一整页 */
export const tipsPage = (lang) => (SPLIT_LANGS.includes(lang) ? tipsCatalogPage(lang) : tipsWholePage(lang));
export { tipsGroupPage };
// 游戏机制页末尾的「提个问题」：点开写一段字，发到生成器底下反馈用的同一个服务器（server/report，kind: feedback，detail: tips，page 不在 Worker 白名单里存成空）。
// 只发写的字和语言、这次打开的随机串，不带设备信息。没翻的语言用英文那份
function askBlock(lang) {
  const a = TIPS[lang].ask ?? TIPS.en.ask;
  const l = { empty: a.empty, sending: a.sending, sent: a.sent, failed: a.failed, lang };
  return [
    `<section id="ask" class="ask"><h2>${esc(a.title)}</h2><p>${esc(a.lead)}</p>`,
    `<details><summary>${esc(a.open)}</summary>`,
    `<form id="ask-form" data-l="${esc(JSON.stringify(l))}"><textarea name="q" rows="4" maxlength="2000" placeholder="${esc(a.placeholder)}" aria-label="${esc(a.open)}"></textarea>`,
    `<div class="ask-row"><button type="submit">${esc(a.send)}</button><span class="ask-status" role="status"></span></div><p class="ask-note">${esc(a.note)}</p></form>`,
    '</details></section>',
  ].join('');
}
const TIPS_ASK =
  "(function(){var f=document.getElementById('ask-form');if(!f)return;var t=f.querySelector('textarea'),b=f.querySelector('button'),s=f.querySelector('.ask-status'),L=JSON.parse(f.getAttribute('data-l'));" +
  "var sid=Math.random().toString(36).slice(2,14),base='https://report.dspbp.com';try{base=localStorage.getItem('dsp-handcraft:report-url')||base;}catch(e){}" +
  "function say(m,err){s.textContent=m;s.className=err?'ask-status err':'ask-status';}" +
  "f.parentNode.addEventListener('toggle',function(){if(f.parentNode.open)t.focus();});" +
  "f.addEventListener('submit',function(e){e.preventDefault();var m=t.value.trim();if(!m){say(L.empty,true);t.focus();return;}b.disabled=true;say(L.sending);" +
  "var body=JSON.stringify({kind:'feedback',page:'tips',detail:'tips',lang:L.lang,host:location.hostname,session:sid,msg:m.slice(0,4000)});" +
  "fetch(base+'/report',{method:'POST',body:body,referrerPolicy:'no-referrer'}).then(function(r){if(!r.ok)throw 0;t.value='';say(L.sent);}).catch(function(){say(L.failed,true);}).then(function(){b.disabled=false;});});})();";
// 游戏机制那一页的样式。浅色：页头同生成器图纸的深蓝（#112f52，带一层很淡的格子），正文同生成器左栏的浅底；深色同生成器的中性灰。
// 强调色（浅色蓝、深色橙）只给：页头之外的去生成器按钮、目录里正读到的那条、正文里的链接；关键数用正文色，不上强调色
// 页头（.top）样子同 12/10 以前；这一页那条链接加亮、下面一道线（.tab-ink 换页时滑过去，同工具页），点了的那条下面长载入线（.is-going）。样式字符串里不写中文注释（会印进繁体、英文页）
// 表格的行名（tbody th）放不下时换行：英文名长，不换行会把整张表撑宽、数挤出框外（4.4.2 审查查出）；中文名短，各宽度照旧一行。
// 样式里别写中文注释：会原样进繁体页（繁体页不能有简体专有字，测试查）
const TIPS_CSS = `
:root { color-scheme: light; --bg: #f6f8fb; --surface: #fff; --line: rgb(16 42 74 / 0.09); --line-2: rgb(16 42 74 / 0.16); --line-3: rgb(16 42 74 / 0.32);
  --text: #0f1d2e; --text-2: #435468; --text-3: #617388; --accent: #1f5fae; --accent-ink: #1a5299; --on-accent: #fff; --bad: #b8432f;
  --band: #112f52; --band-2: #163a63; --rule: #2f5578; --ink: #e6f0ff; --ink-2: #acc2da; --grid: rgb(230 240 255 / 0.05);
  --ui: system-ui, -apple-system, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei UI", "Microsoft YaHei", sans-serif;
  --mono: ui-monospace, "SF Mono", "Cascadia Mono", Menlo, Consolas, monospace;
  --ease: cubic-bezier(0.22, 1, 0.36, 1); --ease-move: cubic-bezier(0.77, 0, 0.175, 1); }
html[lang="zh-Hant"] { --ui: system-ui, -apple-system, "Segoe UI", "PingFang TC", "Hiragino Sans CNS", "Microsoft JhengHei UI", "Microsoft JhengHei", "Noto Sans TC", sans-serif; }
html[lang="ja"] { --ui: system-ui, -apple-system, "Segoe UI", "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Yu Gothic UI", "Meiryo", sans-serif; }
* { box-sizing: border-box; }
html { scroll-behavior: smooth; }
body { margin: 0; background: var(--bg); color: var(--text-2); font: 15px/26px var(--ui); }
a { color: inherit; text-decoration: none; }
a:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.shell { max-width: 1152px; margin: 0 auto; padding: 0 32px; }
.band { background-color: var(--band); background-image: linear-gradient(var(--grid) 1px, transparent 1px), linear-gradient(90deg, var(--grid) 1px, transparent 1px); background-size: 24px 24px; color: var(--ink); border-bottom: 1px solid var(--rule); }
.top { height: 56px; display: flex; align-items: center; justify-content: space-between; gap: 16px; }
.brand { display: flex; align-items: center; gap: 8px; font-size: 14px; font-weight: 500; color: var(--ink); }
.top-r { display: flex; align-items: center; align-self: stretch; gap: 24px; min-width: 0; }
.top .links { align-self: stretch; overflow-x: auto; scrollbar-width: none; }
.top .links::-webkit-scrollbar { display: none; }
.top .links a { position: relative; display: flex; align-items: center; }
.top .links a[aria-current] { color: var(--ink); font-weight: 500; }
.top .links a[aria-current="page"] { cursor: default; }
.top .links a[aria-current]::after, .tab-ink { content: ""; position: absolute; left: 0; right: 0; bottom: 0; height: 2px; background: currentColor; }
@media (prefers-reduced-motion: no-preference) { @view-transition { navigation: auto; } }
.tab-ink { view-transition-name: tool-ink; }
html.vt-nav .top .links a::after { content: none; }
::view-transition-group(tool-ink) { animation-duration: 0.3s; animation-timing-function: var(--ease-move); }
html.vt-nav::view-transition-old(root), html.vt-nav::view-transition-new(root) { animation-duration: 0.2s; animation-timing-function: ease; }
.band .top .links a.is-going { color: var(--ink); }
.top .links a.is-going::before { content: ""; position: absolute; left: 0; right: 0; bottom: 0; height: 2px; background: currentColor; opacity: 0.45; transform-origin: 0 0; animation: tab-going 6s var(--ease) 0.1s both; }
@keyframes tab-going { from { transform: scaleX(0); } to { transform: scaleX(0.9); } }
.links { display: flex; gap: 24px; font-size: 14px; }
.lang { position: relative; flex: none; font-size: 14px; }
.lang summary { display: flex; align-items: center; gap: 8px; height: 32px; padding: 0 12px; list-style: none; cursor: pointer; color: var(--ink); border: 1px solid var(--rule); border-radius: 4px; transition: border-color 0.15s; }
.lang summary::-webkit-details-marker { display: none; }
.lang summary::after { content: ""; width: 6px; height: 6px; margin-top: -3px; border-right: 1.5px solid currentColor; border-bottom: 1.5px solid currentColor; transform: rotate(45deg); }
.lang summary:hover, .lang[open] summary { border-color: var(--ink-2); }
.lang-menu { position: absolute; right: 0; top: calc(100% + 4px); z-index: 10; min-width: 128px; padding: 4px 0; background: var(--surface); border: 1px solid var(--line-2); box-shadow: 0 8px 24px rgb(0 0 0 / 0.16); }
.lang-menu a { display: block; padding: 6px 14px; color: var(--text); white-space: nowrap; }
.lang-menu a:hover { background: var(--bg); }
.links a { white-space: nowrap; transition: color 0.15s; }
.band .links a { color: var(--ink-2); } .band .links a:hover { color: var(--ink); }
.head { padding-top: 32px; padding-bottom: 32px; }
h1 { margin: 0 0 8px; font-size: 32px; line-height: 40px; font-weight: 500; }
.lead { margin: 0; max-width: 640px; color: var(--ink-2); }
.lead a { color: var(--ink); text-decoration: underline; text-decoration-color: var(--rule); text-underline-offset: 3px; }
.chips { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 32px; }
.chips a { height: 32px; display: inline-flex; align-items: center; gap: 8px; padding: 0 12px; border: 1px solid var(--rule); background: var(--band-2); font-size: 13px; color: var(--ink); transition: border-color 0.15s; }
.chips a:hover { border-color: var(--ink-2); }
.chips small { font: 12px var(--mono); color: var(--ink-2); font-variant-numeric: tabular-nums; }
.body { display: grid; grid-template-columns: 280px minmax(0, 720px); gap: 64px; }
.toc { position: sticky; top: 0; align-self: start; max-height: 100vh; overflow-y: auto; padding: 40px 0 32px; font-size: 14px; line-height: 20px; scrollbar-width: thin; }
.toc h2 { display: flex; align-items: baseline; gap: 8px; margin: 0 0 8px; font-size: 14px; line-height: 20px; font-weight: 500; color: var(--text); }
.toc h2 small { font: 12px/20px var(--mono); color: var(--text-3); font-variant-numeric: tabular-nums; }
.toc-g + .toc-g { margin-top: 24px; }
.toc-h { display: block; margin-bottom: 8px; font-weight: 500; color: var(--text); }
.toc ul { list-style: none; margin: 0; padding: 0; box-shadow: inset 1px 0 var(--line-2); }
.toc li + li { margin-top: 2px; }
.toc li a { display: block; padding: 6px 0 6px 14px; border-left: 2px solid transparent; color: var(--text-2); transition: color 0.15s, border-color 0.15s; }
.toc li a:hover { color: var(--text); }
.toc li a[aria-current] { color: var(--text); border-left-color: var(--accent); }
main { padding: 40px 0 64px; min-width: 0; }
section { scroll-margin-top: 24px; }
section + section { margin-top: 48px; }
section > h2 { margin: 0; padding-bottom: 12px; border-bottom: 1px solid var(--line-2); font-size: 20px; line-height: 28px; font-weight: 500; color: var(--text); }
article { padding: 24px 0; border-bottom: 1px solid var(--line); }
article:last-child { border-bottom: 0; padding-bottom: 0; }
.q { display: flex; align-items: baseline; justify-content: space-between; gap: 24px; margin-bottom: 8px; }
h3 { margin: 0; font-size: 17px; line-height: 26px; font-weight: 500; color: var(--text); scroll-margin-top: 24px; }
p { margin: 0 0 8px; } article p:last-child { margin-bottom: 0; }
article figure { margin: 0 0 14px; } article figure:last-child { margin-bottom: 0; }
article figcaption { margin: 0; }
.tfig figcaption { margin-bottom: 8px; color: var(--text-2); font-size: 13px; }
.tfig svg { display: block; width: 100%; max-width: 420px; height: auto; overflow: visible; }
.tfig text { font: 13px var(--ui); fill: var(--text-2); }
.tfig text.mono { font: 12px var(--mono); fill: var(--text); }
.tfig text.ok { fill: var(--text-3); } .tfig text.bad { fill: var(--bad); font-weight: 500; }
.tfig .bld { fill: var(--line); stroke: var(--text-3); stroke-width: 1; }
.tfig .hit { fill: var(--bad); fill-opacity: 0.28; stroke: var(--bad); stroke-width: 1; }
.tfig .dimln { fill: none; stroke: var(--text-2); stroke-width: 1; }
.tfig .ctr { fill: none; stroke: var(--text-3); stroke-width: 1; stroke-dasharray: 3 3; }
.tfig .cells { fill: none; stroke: var(--line-3); stroke-width: 1; }
.tfig .belt { fill: none; stroke: var(--line-3); stroke-width: 1; } .tfig text.key { fill: var(--text); font-weight: 500; }
article .scroll { width: fit-content; max-width: 100%; margin: 8px 0 0; padding: 6px 0 8px; overflow-x: auto; border-top: 1px solid var(--text-3); border-bottom: 1px solid var(--text-3); }
article .ic { display: inline-block; width: 18px; height: 18px; margin-right: 6px; vertical-align: -4px; }
article table { min-width: 400px; border-collapse: collapse; font-size: 13px; line-height: 22px; }
article th, article td { padding: 2px 0; text-align: left; white-space: nowrap; background: radial-gradient(circle, var(--line-3) 0.9px, transparent 1.4px) 0 calc(100% - 7px) / 6px 6px repeat-x; }
article thead th { padding: 0 0 4px; color: var(--text-3); font-size: 12px; font-weight: 500; background: none; border-bottom: 1px solid var(--line-3); }
article thead th + th, article td.n + td.n { padding-left: 24px; }
article tbody tr:first-child > * { padding-top: 8px; }
article tbody tr.g > * { padding-top: 12px; }
article tbody tr.gh > th { padding: 12px 0 0; background: none; color: var(--text-3); font-size: 12px; font-weight: 500; }
article tbody tr.gh:first-child > th { padding-top: 6px; }
article .dp { display: inline-block; width: calc(var(--dp) * 1ch); }
article tbody th { color: var(--text); font-weight: 500; }
article tbody th > span, article td > span { position: relative; background: var(--bg); }
article tbody th > span { padding-right: 8px; }
article td > span { padding: 0 8px; }
article td:last-child > span { padding-right: 0; }
article .n { text-align: right; font-family: var(--mono); font-variant-numeric: tabular-nums; }
article thead th.n { font-family: var(--ui); }
article .cmp th, article .cmp td { background: none; }
article .cmp tbody th > span { padding-right: 16px; }
article .cmp td.n + td.n { padding-left: 32px; }
article .bv { display: flex; align-items: center; gap: 12px; }
article .bv > span:last-child { flex: none; }
article .bar { position: relative; flex: 1 1 auto; width: 140px; min-width: 32px; height: 9px; }
article .bar::before { content: ""; position: absolute; left: 0; right: 0; top: 4px; height: 1px; background: var(--line-2); }
article .bar::after { content: ""; position: absolute; top: 0; bottom: 0; left: calc(var(--a) * 100%); width: max(2px, calc((var(--b) - var(--a)) * 100%)); box-sizing: border-box;
  border-left: 1px solid var(--text-2); border-right: 1px solid var(--text-2); background: linear-gradient(var(--text-2), var(--text-2)) 0 4px / 100% 1px no-repeat; }
article tbody th { white-space: normal; }
article .bars { --bar: 240px; }
article .bars th, article .bars td { background: none; }
article .bars tbody th > span { padding-right: 16px; }
article .bars thead th.n, article .bars thead th:nth-child(2) { text-align: left; }
article td.bk .fill { display: inline-block; width: calc(var(--w) * var(--bar)); min-width: 2px; height: 10px; margin-right: 8px; vertical-align: -1px; background: var(--text-3); }
article td.bk > span:last-child { position: static; background: none; padding: 0; font-family: var(--mono); font-variant-numeric: tabular-nums; }
article p.gh { margin: 12px 0 0; color: var(--text-3); font-size: 12px; line-height: 20px; font-weight: 500; }
article figcaption + p.gh { margin-top: 8px; }
article ul.kvl { list-style: none; max-width: 640px; margin: 8px 0 0; padding: 0; font-size: 14px; line-height: 22px; }
article p.gh + ul.kvl { margin-top: 2px; }
.kvl li { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 2px 20px; padding: 5px 0; border-bottom: 1px solid var(--line); }
.kvl .nm { color: var(--text); font-weight: 500; }
.kvl .vs { display: flex; gap: 20px; }
.kvl small { margin-right: 6px; color: var(--text-3); font-size: 12px; }
.kvl b { display: inline-block; min-width: 7ch; text-align: right; font-weight: 400; font-family: var(--mono); font-variant-numeric: tabular-nums; color: var(--text); }
.kvl.tx { display: grid; grid-template-columns: max-content 1fr; column-gap: 12px; }
.kvl.tx li { display: grid; grid-column: 1 / -1; grid-template-columns: subgrid; }
.kvl.tx .nm { grid-column: 1 / -1; margin-bottom: 2px; }
.kvl.tx .vs, .kvl.tx .kv { display: contents; }
.kvl.tx small { margin: 0 0 0 24px; }
.kvl.tx b { display: inline; min-width: 0; text-align: left; font-family: var(--ui); }
.kvl.tx.quiet { grid-template-columns: fit-content(42%) minmax(0, 1fr); column-gap: 20px; }
.kvl.tx.quiet .nm { grid-column: 1; min-width: 5em; margin: 0; }
.kvl.quiet small { display: none; }
:lang(en) .kvl.tx.quiet .nm { min-width: 9.6em; }
@media (max-width: 480px) { :lang(en) .kvl.tx.quiet { grid-template-columns: 6.8em minmax(0, 1fr); column-gap: 14px; } :lang(en) .kvl.tx.quiet .nm { min-width: 0; } }
.kvl.one small { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
@media (max-width: 480px) { article .bars { --bar: 28vw; } .kvl .vs { gap: 14px; } }
@media (max-width: 480px) { article .scroll { width: 100%; } article table { min-width: 0; width: 100%; } article thead th { white-space: normal; } article .cmp td.n + td.n { padding-left: 16px; } article .bv { gap: 8px; } article .bar { width: 24px; min-width: 24px; } article .cmp tbody th > span { padding-right: 12px; } }
article a { color: var(--accent-ink); text-decoration: underline; text-decoration-color: var(--line-3); text-underline-offset: 3px; }
.dim { flex: none; display: inline-flex; align-items: center; gap: 6px; height: 20px; padding: 0 2px; border-left: 1px solid var(--line-3); border-right: 1px solid var(--line-3); color: var(--text); font: 500 13px/20px var(--mono); font-variant-numeric: tabular-nums; white-space: nowrap; }
.dim::before, .dim::after { content: ""; width: 12px; height: 1px; background: var(--line-3); }
.ask { margin-top: 48px; padding: 24px; background: var(--surface); border: 1px solid var(--line-2); }
.ask h2 { margin: 0 0 4px; padding: 0; border: 0; font-size: 17px; line-height: 26px; font-weight: 500; color: var(--text); }
.ask > p { margin: 0 0 16px; }
.ask summary { display: inline-flex; align-items: center; height: 36px; padding: 0 16px; list-style: none; cursor: pointer; color: var(--text); font-size: 14px; font-weight: 500; border: 1px solid var(--line-3); border-radius: 4px; transition: border-color 0.15s; }
.ask summary::-webkit-details-marker { display: none; }
.ask summary:hover { border-color: var(--text-3); }
.ask details[open] summary { display: none; }
.ask textarea { display: block; width: 100%; min-height: 96px; padding: 8px 12px; resize: vertical; background: var(--bg); color: var(--text); font: 15px/24px var(--ui); border: 1px solid var(--line-2); border-radius: 4px; }
.ask textarea:focus { outline: 2px solid var(--accent); outline-offset: -1px; }
.ask-row { display: flex; align-items: center; gap: 16px; margin-top: 12px; }
.ask button { height: 36px; padding: 0 20px; background: var(--accent); color: var(--on-accent); font: 500 14px var(--ui); border: 0; border-radius: 4px; cursor: pointer; transition: background-color 0.15s; }
.ask button:hover { background: var(--accent-ink); }
.ask button:disabled { opacity: 0.6; cursor: default; }
.ask-status { font-size: 14px; color: var(--text); }
.ask-status.err { color: #c43c2c; }
.ask-note { margin: 8px 0 0; font-size: 13px; color: var(--text-3); }
.ask summary:focus-visible, .ask button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
footer { padding-bottom: 40px; }
footer .links { flex-wrap: wrap; padding-top: 24px; border-top: 1px solid var(--line); }
footer .links a { color: var(--text-3); font-size: 13px; } footer .links a:hover { color: var(--text); }
@media (max-width: 899px) {
  .shell { padding: 0 16px; }
  .body { display: block; }
  .toc { display: none; }
  .head { padding-top: 24px; }
  h1 { font-size: 24px; line-height: 32px; }
  .chips { margin-top: 24px; }
  main { padding-top: 24px; }
  .q { flex-direction: column; align-items: flex-start; gap: 4px; }
}
@media (max-width: 599px) { .brand span { display: none; } .links { gap: 16px; font-size: 13px; } .top-r { gap: 12px; } }
@media (prefers-reduced-motion: reduce) { html { scroll-behavior: auto; } html .top .links a.is-going::before { animation: none; } }
`;
const TIPS_DARK = `:root { color-scheme: dark; --bg: #121212; --surface: #1c1c1f; --line: rgb(255 255 255 / 0.07); --line-2: rgb(255 255 255 / 0.13); --line-3: rgb(255 255 255 / 0.26);
  --text: #ededef; --text-2: #a6a6ad; --text-3: #85858c; --accent: #f0913a; --accent-ink: #f5a052; --on-accent: #141415; --bad: #e5675a;
  --band: #191919; --band-2: #202024; --rule: rgb(255 255 255 / 0.13); --ink: #ededef; --ink-2: #a6a6ad; --grid: rgb(255 255 255 / 0.03); }`;
// 游戏机制目录页、分组页多出来的样式：选中的分组按钮；页底上一组、下一组是上下两条线夹住的一行，左右两半一样宽（同表的三线）；目录页每组一节，组名下面一项一行，行间细线。
// 左边目录（底子是 TIPS_CSS 的 .toc）一条一行，几条一小组：小组名小一号灰字，组里一条细线当尺，读到的那条字和竖条换成强调色；一屏放不下时上下边淡出（up、down 由 TIPS_SPY 加）
// 目录页格子（main.cat）：每排一样高（grid-auto-rows: 1fr，取最高那排），「全部 N 条 →」贴格子底边，几栏都对齐（用户 12/11：英文问题有长有短，格子要一样大）
// 窄屏分组栏只占一行。进入分组时，只横向移动分组栏，保留问题锚点的纵向位置。
const SCROLL_TOPIC = "(function(){var n=document.querySelector('.chips'),a=n.querySelector('[aria-current]');if(a&&n.scrollWidth>n.clientWidth)n.scrollLeft=a.getBoundingClientRect().left-n.getBoundingClientRect().left-(n.clientWidth-a.offsetWidth)/2;})();";
const SPLIT_CSS = `
footer .links { flex-wrap: wrap; }
.lead a { display: inline-block; }
@media (max-width: 599px) {
  .chips { margin-top: 20px; flex-wrap: nowrap; overflow-x: auto; scrollbar-width: thin; padding-bottom: 4px; }
  .chips a { flex: none; }
  .head.shell { padding-bottom: 20px; }
}
.chips a[aria-current] { background: var(--ink); border-color: var(--ink); color: var(--band); }
.chips a[aria-current] small { color: inherit; opacity: 0.7; }
.toc { --up: 0px; --down: 0px; mask-image: linear-gradient(transparent, #000 var(--up), #000 calc(100% - var(--down)), transparent); }
.toc.up { --up: 48px; }
.toc.down { --down: 48px; }
.toc h2 { align-items: center; margin-bottom: 12px; font-size: 15px; }
.toc h2 img { flex: none; }
.toc ul { box-shadow: none; }
.toc li + li { margin-top: 0; }
.toc li.toc-h { margin: 16px 0 2px; font-size: 12px; line-height: 20px; font-weight: 400; color: var(--text-3); }
.toc li.toc-h:first-child { margin-top: 0; }
.toc li a { padding: 3px 0 3px 14px; border-left: 0; box-shadow: inset 1px 0 var(--line-2); text-spacing-trim: trim-start; transition: color 0.15s; }
.toc li a[aria-current] { color: var(--accent-ink); box-shadow: inset 2px 0 var(--accent); }
section > h2.subhead { margin-top: 32px; }
.pager { display: grid; grid-template-columns: 1fr auto 1fr; margin-top: 48px; border-top: 1px solid var(--text-3); border-bottom: 1px solid var(--text-3); }
.pager a { display: flex; flex-direction: column; justify-content: center; gap: 4px; padding: 16px 16px 16px 0; color: var(--text); transition: color 0.15s; }
.pager a.prev { grid-column: 1; }
.pager a.top { grid-column: 2; flex-direction: row; align-items: center; gap: 6px; padding: 0 24px; border-left: 1px solid var(--line-2); border-right: 1px solid var(--line-2); font-size: 13px; line-height: 20px; color: var(--text-2); }
.pager a.top::before { content: "↑"; }
.pager a.next { grid-column: 3; align-items: flex-end; text-align: right; padding: 16px 0 16px 16px; }
.pager small { font-size: 12px; line-height: 16px; color: var(--text-3); }
.pager span { font-size: 15px; line-height: 24px; font-weight: 500; }
.pager a:hover span, .pager a.top:hover { color: var(--accent-ink); }
.pager .prev small::before { content: "← "; }
.pager .next small::after { content: " →"; }
@media (max-width: 599px) { .pager a.top { padding: 0 12px; } }
main.cat { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); grid-auto-rows: 1fr; padding-top: 40px; padding-bottom: 64px; }
.cat section { display: flex; flex-direction: column; margin: 0; padding: 24px 20px 24px 0; border-top: 1px solid var(--line-2); }
.cat section:nth-child(-n + 4) { border-top-color: var(--text-3); }
.cat section:not(:nth-child(4n + 1)) { padding-left: 20px; border-left: 1px solid var(--line-2); }
.cat h2 { margin: 0 0 12px; padding: 0; border: 0; font-size: 16px; line-height: 24px; font-weight: 500; }
.cat h2 a { display: flex; align-items: flex-start; gap: 10px; color: var(--text); transition: color 0.15s; }
.cat h2 img { flex: none; }
.cat ul { list-style: none; margin: 0 0 8px; padding: 0; }
.cat li a { display: block; padding: 4px 0; font-size: 14px; line-height: 20px; color: var(--text-2); transition: color 0.15s; }
.cat .all { display: inline-block; align-self: flex-start; margin-top: auto; font-size: 13px; line-height: 20px; color: var(--text); transition: color 0.15s; }
.cat .all::after { content: " →"; }
.cat h2 a:hover, .cat li a:hover, .cat .all:hover { color: var(--accent-ink); }
@media (max-width: 899px) { main.cat { grid-template-columns: repeat(2, minmax(0, 1fr)); } .cat section:nth-child(-n + 4) { border-top-color: var(--line-2); } .cat section:nth-child(-n + 2) { border-top-color: var(--text-3); } .cat section:not(:nth-child(4n + 1)) { padding-left: 0; border-left: 0; } .cat section:nth-child(2n) { padding-left: 20px; border-left: 1px solid var(--line-2); } }
@media (max-width: 599px) { main.cat { grid-template-columns: 1fr; } .cat section:nth-child(2) { border-top-color: var(--line-2); } .cat section:nth-child(2n) { padding-left: 0; border-left: 0; } }
`;
// 目录里标出正读到的那条（aria-current）：取最后一个越过视口顶上 60 像素的问题标题（点目录时标题停在 24，线放低了短答案会标成下一条）；翻到页底时放宽到半屏，最后一条也标得到
const TIPS_SPY =
  "(function(){var hs=[].slice.call(document.querySelectorAll('article h3[id]'));var ls={};[].forEach.call(document.querySelectorAll('.toc li a'),function(a){ls[a.getAttribute('href').slice(1)]=a;});" +
  "var T=document.querySelector('.toc');function edge(){T.classList.toggle('up',T.scrollTop>2);T.classList.toggle('down',T.scrollTop+T.clientHeight<T.scrollHeight-2);}T.addEventListener('scroll',edge,{passive:true});addEventListener('resize',edge);edge();" +
  "var cur=null;function upd(){var id=null,y=innerHeight+scrollY>=document.documentElement.scrollHeight-2?innerHeight/2:60;for(var i=0;i<hs.length;i++){if(hs[i].getBoundingClientRect().top<y)id=hs[i].id;else break;}if(id===cur)return;if(cur&&ls[cur])ls[cur].removeAttribute('aria-current');cur=id;" +
  "if(id&&ls[id]){ls[id].setAttribute('aria-current','true');var t=ls[id].closest('.toc'),r=ls[id].getBoundingClientRect(),b=t.getBoundingClientRect();if(r.top<b.top+40||r.bottom>b.bottom-40)t.scrollTop+=r.top-b.top-b.height/2;}}" +
  "addEventListener('scroll',upd,{passive:true});addEventListener('resize',upd);upd();})();";
// 顶栏手动点过深浅色的（dsphc-theme）照它，同 web/index.template.html
const TIPS_THEME =
  "(function(){try{var o=JSON.parse(localStorage.getItem('dsphc-theme'));" +
  "if(o&&(o.t==='dark'||o.t==='light')){var c=document.querySelector('style.dark-css');if(c)c.media=o.t==='dark'?'all':'not all';}}catch(e){}})();";

// ---------- 配方速度表（/recipes/、/en/recipes/）：每个配方在各级机器上每台每分钟出多少，照 data/Vanilla.json 生成（游戏数据变了重新打包就跟上）。
// 只有中文、繁体中文、英文（别的语言封存了，用户 2026/12/06；繁体照中文转）；物品、配方名的英文照游戏官方译名（web/src/i18n/en/names.js）
export const RECIPE_LANGS = ['zh', 'zh-hant', 'en'];
const RT = {
  zh: {
    title: '戴森球计划配方速度表：各级熔炉、制造台每台每分钟产量',
    name: '戴森球计划配方速度表',
    short: '配方速度表',
    description: '戴森球计划全部 160 个工厂配方：原料、产物、配方时间，以及在电弧、位面、负熵熔炉，制造台 Mk.I 到重组式，化工厂、量子化工厂，研究站、自演化研究站上每台每分钟出多少，能不能喷增产剂增产。',
    lead: ['每个配方在各级机器上，每台每分钟出多少个。', '配方时间按 1 倍速。原料喷增产剂选加速，再乘 1.25、1.5、2（Mk.I、Mk.II、Mk.III）。', '有几个产物的配方，每台每分钟按产物的顺序列出，用「/」隔开。', '算整条线要几台，用[量产计算器](../calc/)；为什么这么算，见[游戏机制](../tips/#recipes)。'],
    cols: { recipe: '配方', inputs: '原料', outputs: '产物', time: '时间（秒）', spray: '增产剂' },
    perMin: '每台每分钟',
    spray: { 3: '加速、增产', 1: '只能加速', 0: '不能喷' },
    groups: { 1: '熔炉', 4: '制造台', 2: '化工厂', 3: '原油精炼厂', 5: '微型粒子对撞机', 15: '研究站' },
    topicsTitle: '分组',
  },
  en: {
    title: 'Dyson Sphere Program Recipe Speed Table: Output per Minute for Every Smelter and Assembler Tier',
    name: 'Dyson Sphere Program recipe speed table',
    short: 'Recipe speeds',
    description: 'All 160 factory recipes in Dyson Sphere Program: inputs, outputs, recipe time, and output per minute per building for Arc, Plane and Negentropy Smelters, Assembling Machine Mk.I to Re-composing Assembler, Chemical and Quantum Chemical Plants, Matrix and Self-evolution Labs, plus whether proliferator can add extra products.',
    lead: ['How many items each recipe makes per minute, per building, at every building tier.', 'Recipe times are at 1x speed. With proliferator on Production Speedup, multiply again by 1.25, 1.5 or 2 (Mk.I, Mk.II, Mk.III).', 'Recipes with several products list each product per minute in product order, separated by "/".', 'To size a whole line, use the [Production Calculator](../calc/). For how the numbers work, see [Game mechanics](../tips/#recipes).'],
    cols: { recipe: 'Recipe', inputs: 'Inputs', outputs: 'Outputs', time: 'Time (s)', spray: 'Proliferator' },
    perMin: 'per building per minute',
    spray: { 3: 'Speedup or extra products', 1: 'Speedup only', 0: 'None' },
    groups: { 1: 'Smelters', 4: 'Assemblers', 2: 'Chemical Plants', 3: 'Oil Refinery', 5: 'Miniature Particle Collider', 15: 'Labs' },
    topicsTitle: 'Groups',
  },
};
RT['zh-hant'] = hant(RT.zh);
/** 配方速度表上物品、配方名：中文原样，繁体照中文转，英文照游戏官方译名 */
const nameIn = (lang) => (lang === 'zh' ? (s) => s : lang === 'zh-hant' ? toHant : (s) => EN_NAMES[s] ?? s);
const RECIPE_PAGES = sidePages(RECIPE_LANGS, 'recipes/', RT);
const RECIPE_TYPES = [1, 4, 2, 3, 5, 15]; // 页面上的分组顺序（配方的 Type）
const GROUP_IDS = { 1: 'smelters', 4: 'assemblers', 2: 'chemical', 3: 'refinery', 5: 'collider', 15: 'labs' };
const ITEM = Object.fromEntries(VANILLA.items.map((x) => [x.ID, x]));
const num = (x) => String(+x.toFixed(2));
const RECIPES = VANILLA.recipes.filter((r) => RECIPE_TYPES.includes(r.Type));
const ofType = (type) => RECIPES.filter((r) => r.Type === type);
/** 机器那一列的表头：名字 ×速度倍数 */
const machineCol = (m, nm) => `${nm(ITEM[m].Name)} ×${num(ITEM[m].Speed)}`;
/** 一个配方在一种机器上每台每分钟出多少（多产物用 / 隔开） */
const perMin = (r, m) => r.ResultCounts.map((c) => num((60 / (r.TimeSpend / 60)) * c * ITEM[m].Speed)).join(' / ');
// 物品图标：网站根目录的 icons/（开发仓库是 web/dist/icons/，发布副本是根目录 icons/），文件名是物品的 IconName。没有图的（木材、植物燃料）只写名字
const ICON_DIR = [new URL('./dist/icons/', import.meta.url), new URL('../icons/', import.meta.url)].find((u) => fs.existsSync(u));
const ICON_FILES = new Set(ICON_DIR ? fs.readdirSync(ICON_DIR) : []);
/** 一个配方表格的一行：原料、产物写「名字 ×数量」，每级机器一格（每台每分钟，多产物用 / 隔开） */
const recipeRow = (r, machines, nm, up) => {
  const icon = (id) => (ICON_FILES.has(`${ITEM[id].IconName}.png`) ? `<img src="${up}icons/${ITEM[id].IconName}.png" alt="" width="20" height="20" loading="lazy">` : '<i></i>');
  const list = (ids, counts) => ids.map((id, i) => `<span class="it">${icon(id)}${esc(nm(ITEM[id].Name))} ×${counts[i]}</span>`).join('');
  const sec = r.TimeSpend / 60;
  const cells = machines.map((m) => `<td class="n">${perMin(r, m)}</td>`);
  return `<tr><th scope="row">${esc(nm(r.Name))}</th><td>${list(r.Items, r.ItemCounts)}</td><td>${list(r.Results, r.ResultCounts)}</td><td class="n">${num(sec)}</td>${cells.join('')}</tr>`;
};
/** 配方速度表的整页（静态文字，样子同游戏机制页） */
export function recipesPage(lang) {
  const t = RT[lang];
  const up = toRoot(lang, 1);
  const nm = nameIn(lang);
  const sections = RECIPE_TYPES.map((type) => {
    const rs = ofType(type);
    const machines = rs[0].Factories;
    const head = [t.cols.recipe, t.cols.inputs, t.cols.outputs, t.cols.time, ...machines.map((m) => machineCol(m, nm))];
    return [
      `<section id="${GROUP_IDS[type]}"><h2>${esc(t.groups[type])}</h2>`,
      `<p class="note">${esc(t.perMin)}</p>`,
      '<div class="scroll"><table>',
      `<thead><tr>${head.map((h, i) => `<th scope="col"${i > 2 ? ' class="n"' : ''}>${esc(h)}</th>`).join('')}<th scope="col">${esc(t.cols.spray)}</th></tr></thead>`,
      '<tbody>',
      ...rs.map((r) => recipeRow(r, machines, nm, up).replace('</tr>', `<td>${esc(t.spray[r.Proliferator] ?? t.spray[0])}</td></tr>`)),
      '</tbody></table></div></section>',
    ].join('\n');
  });
  return sidePage(lang, 'recipes', {
    t,
    css: RECIPES_CSS,
    chips: RECIPE_TYPES.map((type) => [`#${GROUP_IDS[type]}`, t.groups[type], ofType(type).length]),
    body: ['<main class="shell wide">', ...sections, '</main>'],
    script: LANG_MENU,
  });
}
// 表格不折行：放不下时整张表左右滑（.scroll）
const RECIPES_CSS = `
.lead + .lead { margin-top: 4px; }
main.wide { display: block; padding-top: 32px; }
.note { margin: 8px 0 12px; font-size: 13px; color: var(--text-3); }
.scroll { overflow-x: auto; border: 1px solid var(--line-2); background: var(--surface); }
table { width: 100%; border-collapse: collapse; font-size: 13px; line-height: 20px; }
th, td { padding: 8px 12px; text-align: left; vertical-align: middle; white-space: nowrap; border-bottom: 1px solid var(--line); }
thead th { position: sticky; top: 0; background: var(--surface); color: var(--text-3); font-weight: 500; white-space: nowrap; border-bottom-color: var(--line-2); }
tbody th { color: var(--text); font-weight: 500; white-space: nowrap; }
tbody tr:last-child > * { border-bottom: 0; }
.it { display: flex; align-items: center; gap: 6px; }
.it + .it { margin-top: 4px; }
.it img, .it i { flex: none; width: 20px; height: 20px; }
.n { text-align: right; font-family: var(--mono); font-variant-numeric: tabular-nums; white-space: nowrap; }
thead th.n { font-family: var(--ui); }
`;

// ---------- 给 AI 读的纯文本：根目录 llms.txt（照 llmstxt.org：标题、一句简介、分组的链接），游戏机制页、配方速度表旁边各一份 index.md（内容同网页，链接写全）。
// 只有中文、英文（别的语言封存了）
export const MD_LANGS = ['zh', 'en'];
const MT = {
  zh: { html: '网页版', key: '关键数', fig: '图' },
  en: { html: 'Web page', key: 'Key number', fig: 'Figure' },
};
/** 网页头上指向 Markdown 副本的标签（只有 MD_LANGS） */
const mdLink = (lang) => (MD_LANGS.includes(lang) ? ['<link rel="alternate" type="text/markdown" href="index.md">'] : []);
/** 文字里的 [文字](相对地址) 换成写全的网址（相对 pagePath 这一页） */
const mdText = (s, pagePath) => s.replace(LINK, (_, text, href) => `[${text}](${new URL(href, SITE + pagePath).href})`);
const colon = (lang) => (lang === 'zh' ? '：' : ': ');
/** Markdown 副本的开头：标题、导语、网页版的网址（p 是这一页的地址） */
const mdHead = (lang, t, p) => [`# ${t.name}`, '', ...t.lead.flatMap((x) => [mdText(x, p), '']), `${MT[lang].html}${colon(lang)}${SITE}${p}`, ''];
/** 答案里的表在 Markdown 副本里一行写一项（「- 电弧熔炉：速度 1 倍，耗电 0.36 MW」），组名单独一行、前面空一行（不然会接进上一项）。
 * 不写成 Markdown 表：每行带着列名和单位，模型只摘到一行也不会认错数（docs/tables.md） */
const tableMd = (t, p, lang) => {
  const cell = (c) => mdText(String(c), p);
  const out = [];
  for (const r of t.rows) {
    if (!isMark(r)) out.push(`- ${rowText(t, r, lang, cell)}`);
    else if (r.length) out.push(...(out.length ? [''] : []), `${cell(r[0])}${colon(lang).trimEnd()}`);
  }
  return out.join('\n');
};
/** 一组的条目写成 Markdown（## 组名、### 问题）；链接写全（数据里的相对链接是相对 /tips/ 写的，p 是 tips/ 的地址） */
const groupMd = (lang, g, p) => [
  `## ${g.title}`,
  '',
  ...g.items.flatMap((x) => [
    ...(x.subhead ? [`## ${x.subhead}`, ''] : []),
    `### ${x.q}`, '',
    ...(x.key ? [`${MT[lang].key}${colon(lang)}${x.key}`, ''] : []),
    ...x.a.flatMap((a, i) => {
      const step = x.fig?.steps?.[i - 1];
      return [
        ...(step ? [`**${step[1]}**`, ''] : []),
        isTable(a) ? tableMd(a, p, lang) : mdText(a, p), '',
        ...(i === 0 && x.fig?.alt ? [`${MT[lang].fig}${colon(lang)}${x.fig.alt}`, ''] : []),
      ];
    }),
  ]),
];
/** 游戏机制目录页的 Markdown 副本（tips/index.md）：标题、导语、网页版的网址，每组一节（组名、简介、这组的 Markdown 和网页的网址、问题列表）；没有分组页的语言写全部条目 */
export function tipsMarkdown(lang) {
  const t = TIPS[lang];
  const p = TIPS_PAGES[lang].path;
  if (!SPLIT_LANGS.includes(lang)) return [...mdHead(lang, t, p), ...t.groups.flatMap((g) => groupMd(lang, g, p))].join('\n');
  return [
    ...mdHead(lang, t, p),
    ...t.groups.flatMap((g) => {
      const gp = TIPS_GROUP_PAGES[g.id][lang].path;
      return [`## ${g.title}`, '', g.pageDescription, '', `Markdown${colon(lang)}${SITE}${gp}index.md`, '', `${MT[lang].html}${colon(lang)}${SITE}${gp}`, '', ...g.items.map((x) => `- ${x.q}`), ''];
    }),
  ].join('\n');
}
/** 一组的 Markdown 副本（tips/<组>/index.md）：标题是这组的 pageTitle，下面是这组的全部条目 */
export function tipsGroupMarkdown(lang, gid) {
  const g = TIPS[lang].groups.find((x) => x.id === gid);
  const gp = TIPS_GROUP_PAGES[gid][lang].path;
  return [
    `# ${g.pageTitle}`,
    '',
    g.pageDescription,
    '',
    `${MT[lang].html}${colon(lang)}${SITE}${gp}`,
    '',
    ...groupMd(lang, g, TIPS_PAGES[lang].path),
  ].join('\n');
}
/** 配方速度表的 Markdown 副本（recipes/index.md）：每组一张表，数同网页 */
export function recipesMarkdown(lang) {
  const t = RT[lang];
  const p = RECIPE_PAGES[lang].path;
  const nm = nameIn(lang);
  const items = (ids, counts) => ids.map((id, i) => `${nm(ITEM[id].Name)} ×${counts[i]}`).join(', ');
  const row = (cells) => `| ${cells.join(' | ')} |`;
  return [
    ...mdHead(lang, t, p),
    ...RECIPE_TYPES.flatMap((type) => {
      const rs = ofType(type);
      const machines = rs[0].Factories;
      const head = [t.cols.recipe, t.cols.inputs, t.cols.outputs, t.cols.time, ...machines.map((m) => machineCol(m, nm)), t.cols.spray];
      return [
        `## ${t.groups[type]}`,
        '',
        `${t.perMin[0].toUpperCase()}${t.perMin.slice(1)}${lang === 'zh' ? '。' : '.'}`,
        '',
        row(head),
        row(head.map((_, i) => (i > 2 && i < head.length - 1 ? '---:' : '---'))),
        ...rs.map((r) => row([nm(r.Name), items(r.Items, r.ItemCounts), items(r.Results, r.ResultCounts), num(r.TimeSpend / 60), ...machines.map((m) => perMin(r, m)), t.spray[r.Proliferator] ?? t.spray[0]])),
        '',
      ];
    }),
  ].join('\n');
}
/** llms.txt 里每组一行：[组名](这组的 index.md): 简介 */
const tipsGroupLines = (lang) => TIPS_GROUPS.map((id) => `- [${TIPS_GROUP_PAGES[id][lang].name}](${SITE}${TIPS_GROUP_PAGES[id][lang].path}index.md)${colon(lang)}${TIPS_GROUP_PAGES[id][lang].description}`);
/** 网站根目录的 llms.txt：英文为主（五个工具、两份资料的 Markdown 副本），后面一节中文的 */
export function llmsTxt() {
  const n = (lang) => tipItems(lang).length;
  const recipes = RECIPES.length;
  const tool = (pages, lang) => `- [${pages[lang].name}](${url(pages, lang)})${colon(lang)}${pages[lang].description}`;
  return [
    '# DSP Blueprint Generator (dspbp.com)',
    '',
    '> Free browser tools for the game Dyson Sphere Program: a blueprint generator that lays out a whole production line from a product and a rate per minute, a production calculator, a Dyson sphere generator, a blueprint viewer and a seed finder. The site also has game mechanics notes and a recipe speed table, both as plain Markdown.',
    '',
    '- Everything runs in the browser. No install, no sign-in.',
    '- English pages are under /en/. Chinese pages are at the site root, Traditional Chinese under /zh-hant/. The five tools also come in French, German, Japanese, Korean, Spanish and Russian (/fr/, /de/, /ja/, /ko/, /es/, /ru/).',
    '- The two generators and the calculator give a blueprint string. Copy it and paste it into the game.',
    '',
    '## Tools',
    '',
    ...[GEN, NEXT_CALC, SPHERE, VIEW, SEED].map((pages) => tool(pages, 'en')),
    '',
    '## Game knowledge',
    '',
    `- [Game mechanics, all topics](${SITE}${TIPS_PAGES.en.path}index.md): ${n('en')} questions and answers in ${TIPS_GROUPS.length} topics. ${TIPS.en.description}`,
    ...tipsGroupLines('en'),
    `- [Recipe speed table](${SITE}${RECIPE_PAGES.en.path}index.md): ${recipes} factory recipes. ${RT.en.description}`,
    '',
    '## 中文',
    '',
    ...[GEN, NEXT_CALC, SPHERE, VIEW, SEED].map((pages) => tool(pages, 'zh')),
    `- [游戏机制，全部分组](${SITE}${TIPS_PAGES.zh.path}index.md)：${n('zh')} 个问答，分 ${TIPS_GROUPS.length} 组。${TIPS.zh.description}`,
    ...tipsGroupLines('zh'),
    `- [配方速度表](${SITE}${RECIPE_PAGES.zh.path}index.md)：${recipes} 个工厂配方。${RT.zh.description}`,
    '',
    '## Optional',
    '',
    '- [Source code](https://github.com/zoujack018/dsp-handcraft): GPL-3.0. The same planner runs from the command line with Node.js.',
    '- [Sitemap](https://dspbp.com/sitemap.xml)',
    '',
  ].join('\n');
}

/** 网站根目录的 sitemap.xml */
export const sitemap = () =>
  [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
    ...[GEN, CALC, VIEW, SEED, SPHERE, TIPS_PAGES, ...Object.values(TIPS_GROUP_PAGES), RECIPE_PAGES].flatMap((pages) =>
      Object.keys(pages).flatMap((l) => ['  <url>', `    <loc>${url(pages, l)}</loc>`, ...alternates(pages, 'xhtml:link').map((x) => `    ${x}`), '  </url>']),
    ),
    '</urlset>',
    '',
  ].join('\n');

/** 网站根目录的 robots.txt */
export const robots = () => `User-agent: *\nAllow: /\n\nSitemap: ${SITE}sitemap.xml\n`;

// 新版的游戏资料页（web/next/tools/tips，打包时在 Node 里用）和旧版共用的：地址和头上的标签、结构化数据、Markdown 副本、
// 答案里的链接和表怎么读（哪种呈现、能比的那列、小数对齐）、示意图和截图、配方速度表的数。只多导出，旧版的样子一点不动
export {
  TIPS_PAGES, RECIPE_PAGES, headTags, faqLd, ldScript, mdLink, redirectScript, tipItems,
  LINK, rich, isTable, isMark, bodyRows, unlink, splitHead, withUnit, NUM_CELL, barCols, fracPads, figHtml, blueprintButton, ICON_ALIAS,
  RT, RECIPE_TYPES, GROUP_IDS, ITEM, RECIPES, ofType, perMin, machineCol, nameIn, num,
};
