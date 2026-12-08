// 公开网站（发布副本放在 GitHub Pages 上）：每种语言一个入口，中文在根目录，外语在各自的子目录（下面的 LANGS）：
// 蓝图生成器 /、/en/、/ja/ …，量产计算器 /calc/、/en/calc/ …，蓝图预览器 /viewer/、/en/viewer/ …，种子查找器 /seed/、/en/seed/ …。
// 打包时（tools/build-web.js、发布副本的 web/build.js）给页面头上加搜索引擎和分享卡片看的标签（canonical、互相指的 hreflang、description、Open Graph），
// 标题换成带游戏名的，默认语言写死成这个入口的（中文入口不跟浏览器语言走：搜索引擎的抓取器自称英文浏览器，跟着走的话 / 和 /en/ 抓到的是同一份英文；
// 外语浏览器在中文入口看到的是页面开头那段脚本给的一条提示）。页面底下再放一段这个入口语言的简介和常见问题（内容在 web/faq.js，中英以外的在 web/faq-<语言>.js），
// 带 FAQPage 结构化数据。计算器的入口只有发布副本打包（calcPage）。嵌进 DSQ 的那份不经过这里。
import { ABOUT, SITE_TEXT } from './faq.js';

export const SITE = 'https://dspbp.com/';
const IMG = { w: 2880, h: 1800 }; // 发布副本 img/ 里的截图
// 网站上的语言：html 写进 <html lang>，dir 是入口所在的子目录（中文在根目录），name 是语言自己的叫法（游戏机制页上互相链），
// sep 是常见问题的几段话在结构化数据里接起来用的。页面开头定语言那段脚本的 LANGS 要和这里一致（test/site.test.js 查）
export const LANGS = {
  zh: { html: 'zh-CN', hreflang: 'zh-CN', locale: 'zh_CN', dir: '', name: '中文', sep: '' },
  en: { html: 'en', hreflang: 'en', locale: 'en_US', dir: 'en/', name: 'English', sep: ' ' },
  fr: { html: 'fr', hreflang: 'fr', locale: 'fr_FR', dir: 'fr/', name: 'Français', sep: ' ' },
  de: { html: 'de', hreflang: 'de', locale: 'de_DE', dir: 'de/', name: 'Deutsch', sep: ' ' },
  ja: { html: 'ja', hreflang: 'ja', locale: 'ja_JP', dir: 'ja/', name: '日本語', sep: '' },
  ko: { html: 'ko', hreflang: 'ko', locale: 'ko_KR', dir: 'ko/', name: '한국어', sep: ' ' },
  es: { html: 'es', hreflang: 'es', locale: 'es_ES', dir: 'es/', name: 'Español', sep: ' ' },
  ru: { html: 'ru', hreflang: 'ru', locale: 'ru_RU', dir: 'ru/', name: 'Русский', sep: ' ' },
};
const toRoot = (lang, depth = 0) => (LANGS[lang].dir ? '../' : '') + '../'.repeat(depth); // 入口到网站根目录（depth：入口再往下几层，计算器、游戏机制页是 1）

const GEN = {
  zh: {
    path: '',
    hreflang: 'zh-CN',
    locale: 'zh_CN',
    name: '戴森球计划蓝图生成器',
    title: '戴森球计划蓝图生成器 · 产线自动排布',
    description: '戴森球计划产线蓝图生成器：选好目标产物和每分钟产量，自动排出手搓风格的产线蓝图（每种物品走自己的带，工厂分行、行间夹传送带通道），复制后贴进游戏。在浏览器里运行，不用安装。',
    image: 'img/screenshot-zh.webp',
    imageAlt: '蓝图生成器：引力矩阵 60/分',
  },
  en: {
    path: 'en/',
    hreflang: 'en',
    locale: 'en_US',
    name: 'DSP Blueprint Generator',
    title: 'DSP Blueprint Generator · Dyson Sphere Program',
    description: 'Pick a product and a rate per minute and get a Dyson Sphere Program production-line blueprint, laid out the way players build by hand. Free, in your browser.',
    image: 'img/screenshot-en.webp',
    imageAlt: 'The generator with a Gravity Matrix 60/min line',
  },
};
const CALC = {
  zh: {
    path: 'calc/',
    hreflang: 'zh-CN',
    locale: 'zh_CN',
    name: '戴森球计划量产计算器',
    title: '戴森球计划量产计算器 · 产线配比',
    description: '戴森球计划量产计算器：选目标物品和每分钟产量，算出每种设备要几台、要多少原料；点「生成蓝图」接着排成手搓风格的产线蓝图，也能出无带流蓝图，复制后贴进游戏。在浏览器里运行，不用安装。',
    image: 'img/calc-zh.webp',
    imageAlt: '量产计算器：绿矩阵（引力矩阵）60/分的生产清单',
  },
  en: {
    path: 'en/calc/',
    hreflang: 'en',
    locale: 'en_US',
    name: 'DSP Production Calculator',
    title: 'DSP Production Calculator · Dyson Sphere Program',
    description: 'Dyson Sphere Program production calculator: pick target items and a rate per minute to see how many of each building and how much raw material you need, then turn the line into a blueprint you can paste into the game. Free, in your browser.',
    image: 'img/calc-en.webp',
    imageAlt: 'The calculator with a Gravity Matrix 60/min production list',
  },
};
// 蓝图预览器（web/viewer.template.html）：还没有自己的截图，分享卡片先用生成器的；中英以外的语言的标题、简介在 SITE_<语言> 的 view（没写的用英文的）
const VIEW = {
  zh: {
    path: 'viewer/',
    hreflang: 'zh-CN',
    locale: 'zh_CN',
    name: '戴森球计划蓝图预览器',
    title: '戴森球计划蓝图预览器 · 贴蓝图看平面图',
    description: '戴森球计划蓝图预览器：贴一段从游戏里复制的蓝图字符串，画出平面图，看产出、要送进来的原料、要备的建筑和用电；熔炉、制造台、传送带能整张换等级，复制后贴回游戏。在浏览器里运行，不用安装。',
    image: 'img/screenshot-zh.webp',
    imageAlt: '蓝图生成器：引力矩阵 60/分',
  },
  en: {
    path: 'en/viewer/',
    hreflang: 'en',
    locale: 'en_US',
    name: 'DSP Blueprint Viewer',
    title: 'DSP Blueprint Viewer · Dyson Sphere Program',
    description: 'Paste a Dyson Sphere Program blueprint string to see it drawn as a floor plan, with its output, inputs, building list and power use. Swap smelter, assembler and belt tiers across the whole blueprint and copy it back. Free, in your browser.',
    image: 'img/screenshot-en.webp',
    imageAlt: 'The generator with a Gravity Matrix 60/min line',
  },
};
// 种子查找器（web/seed.template.html）：同预览器，还没有自己的截图，分享卡片先用生成器的；中英以外的语言的标题、简介在 SITE_<语言> 的 seed
const SEED = {
  zh: {
    path: 'seed/',
    hreflang: 'zh-CN',
    locale: 'zh_CN',
    name: '戴森球计划种子查找器',
    title: '戴森球计划种子查找器 · 看星区、找种子',
    description: '戴森球计划种子查找器：填一个种子，看整个星区的星图、母星系、最近的 O 星和黑洞、八种珍奇在哪；勾几个条件，往后找符合的种子。在浏览器里运行，不用安装。',
    image: 'img/screenshot-zh.webp',
    imageAlt: '蓝图生成器：引力矩阵 60/分',
  },
  en: {
    path: 'en/seed/',
    hreflang: 'en',
    locale: 'en_US',
    name: 'DSP Seed Finder',
    title: 'DSP Seed Finder · Dyson Sphere Program',
    description: 'Enter a Dyson Sphere Program seed to see its star map, the starting system, the nearest O star and black hole, and where the rare resources are. Tick a few conditions to search for seeds that match. Free, in your browser.',
    image: 'img/screenshot-en.webp',
    imageAlt: 'The generator with a Gravity Matrix 60/min line',
  },
};
// 中英以外的语言：标题、简介、图说在 web/faq-<语言>.js 的 SITE_<语言>；还没有这些语言的截图，分享卡片先用英文的
for (const l of Object.keys(LANGS)) {
  if (GEN[l]) continue;
  const base = { hreflang: LANGS[l].hreflang, locale: LANGS[l].locale };
  GEN[l] = { path: LANGS[l].dir, ...base, ...SITE_TEXT[l].gen, image: 'img/screenshot-en.webp' };
  CALC[l] = { path: `${LANGS[l].dir}calc/`, ...base, ...SITE_TEXT[l].calc, image: 'img/calc-en.webp' };
  VIEW[l] = { ...VIEW.en, path: `${LANGS[l].dir}viewer/`, ...base, ...SITE_TEXT[l].view };
  SEED[l] = { ...SEED.en, path: `${LANGS[l].dir}seed/`, ...base, ...SITE_TEXT[l].seed };
}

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
const plain = (s) => s.replace(LINK, '$1');
/** FAQPage 结构化数据（一问一答，链接只留文字） */
const faqLd = (items, inLanguage, lang) => ({
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  inLanguage,
  mainEntity: items.map((x) => ({ '@type': 'Question', name: x.q, acceptedAnswer: { '@type': 'Answer', text: x.a.map(plain).join(LANGS[lang].sep) } })),
});
/**
 * 入口页面底下的简介和常见问题（web/faq.js 里这一页、这种语言的那份），后面跟 FAQPage 结构化数据。
 * 标题的级别：生成器、预览器、种子查找器页面没有别的 h1，简介的标题就是 h1；计算器顶栏已经有 h1，这里用 h2。
 * 这一页这种语言没写简介时（预览器、种子查找器的有些语言）不放，返回空串。hrefs 同 rich。
 */
const about = (kind, pages, lang, hrefs) => {
  const a = ABOUT[kind][lang];
  if (!a) return '';
  const h = kind === 'calc' ? 2 : 1;
  const ld = faqLd(a.faq, pages[lang].hreflang, lang);
  return [
    `<section class="about" lang="${LANGS[lang].html}" data-i18n="off" aria-labelledby="about-title">`,
    `<h${h} id="about-title">${esc(a.title)}</h${h}>`,
    ...a.lead.map((p) => `<p>${rich(p, hrefs)}</p>`),
    `<h${h + 1}>${esc(a.faqTitle)}</h${h + 1}>`,
    '<div class="faq">',
    ...a.faq.map((x) => `<details><summary>${esc(x.q)}</summary>${x.a.map((p) => `<p>${rich(p, hrefs)}</p>`).join('')}</details>`),
    '</div>',
    '</section>',
    `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`,
  ].join('\n');
};
/**
 * 访问统计：Cloudflare Web Analytics（不用 cookie），只在 dspbp.com 上加载——本地打开、离线下载的整份、DSQ 那份都不统计。
 * DNS 没开 Cloudflare 代理，它不能自动注入，所以写在页面里（token 是公开的，网页源代码里谁都看得见）
 */
const ANALYTICS =
  "<script>if (location.hostname === 'dspbp.com') { const s = document.createElement('script'); s.src = 'https://static.cloudflareinsights.com/beacon.min.js'; " +
  's.defer = true; s.dataset.cfBeacon = \'{"token": "a0dba38430c44c619e12d3b3828e0cca"}\'; document.head.append(s); }</script>';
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
 * 网站上蓝图生成器的一个入口：page 是打包好的页面（模板填好脚本），lang 是 LANGS 里的一种。外语那份放在各自的子目录里（文件名同中文那份）：网站图标、icons/ 往上一层找。
 */
export function sitePage(page, lang) {
  const p = GEN[lang];
  const up = toRoot(lang);
  let s = page;
  s = must(s, '<html lang="zh-CN">', htmlTag(GEN, lang, ''));
  s = must(s, /<title>[^<]*<\/title>/.exec(s)[0], `<title>${attr(p.title)}</title>`);
  s = must(s, "/*__LANG__*/'auto'", `'${lang}'`);
  if (up) s = must(s, '<link rel="icon" href="favicon.ico">', `<link rel="icon" href="${up}favicon.ico">`);
  if (up) s = must(s, '<img class="logo" src="favicon.ico"', `<img class="logo" src="${up}favicon.ico"`);
  s = must(s, "/*__ROOT__*/''", JSON.stringify(up));
  s = must(s, '/*__ALT__*/null', JSON.stringify(alts(GEN, lang)));
  s = must(s, '<!--__ABOUT__-->', about('gen', GEN, lang));
  const icon = `<link rel="icon" href="${up}favicon.ico">`;
  return must(s, icon, `${icon}\n${headTags(GEN, lang).join('\n')}`);
}

/**
 * 网站上量产计算器的一个入口：html 是 web/calc/index.html。中文的在 calc/（计算器的脚本、图集、各语言的 calc-语言.js 都放这里），外语的在 en/calc/、ja/calc/，
 * 脚本和图集回 calc/ 找；网站图标在根目录。「生成蓝图」开同语言的生成器（上一层的 index.html），语言按钮在各语言入口之间跳。
 */
export function calcPage(html, lang) {
  const p = CALC[lang];
  const up = toRoot(lang, 1); // 到网站根目录
  const lib = LANGS[lang].dir ? `${up}calc/` : ''; // 到 calc/
  let s = html;
  s = must(s, '<html lang="zh-CN" class="boot">', htmlTag(CALC, lang, ' class="boot"'));
  s = must(s, /<title>[^<]*<\/title>/.exec(s)[0], `<title>${attr(p.title)}</title>`);
  s = must(s, "/*__LANG__*/'auto'", `'${lang}'`);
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
  s = must(s, '<!--__ABOUT__-->', about('calc', CALC, lang));
  const desc = /<meta name="description" content="[^"]*">\n/.exec(s);
  if (!desc) throw new Error('没找到计算器原来的 description');
  s = s.replace(desc[0], ''); // 换成下面网站的那句
  const icon = '<link rel="icon" href="favicon.ico">';
  return must(s, icon, `<link rel="icon" href="${up}favicon.ico">\n${headTags(CALC, lang).join('\n')}`);
}

/** 本地 web/dist 那份的预览器、种子查找器：简介里的链接换成同目录的文件（网站上的「../」是同语言的生成器） */
const LOCAL_HREFS = { '../': 'generator.html' };

/**
 * 蓝图预览器的一个入口：page 是打包好的页面（web/viewer.template.html 套上生成器模板的头）。
 * site：网站上的那份（发布副本打包），放在 viewer/、en/viewer/ …（同计算器，入口下面一层），头上加搜索引擎和分享卡片的标签，
 * 工具菜单去同语言的 ../calc/、../；不是网站的（tools/build-web.js 出 web/dist 的）放在生成器旁边（viewer.html、en/viewer.html），
 * 菜单去同目录的 generator.html 和根目录的 index.html（计算器）
 */
export function viewerPage(page, lang, { site = true } = {}) {
  const p = VIEW[lang];
  const up = toRoot(lang, site ? 1 : 0); // 到网站根目录（本地是 web/dist）
  let s = page;
  s = must(s, '<html lang="zh-CN">', htmlTag(VIEW, lang, ''));
  s = must(s, /<title>[^<]*<\/title>/.exec(s)[0], `<title>${attr(p.title)}</title>`);
  s = must(s, "/*__LANG__*/'auto'", `'${lang}'`);
  s = must(s, '<link rel="icon" href="favicon.ico">', `<link rel="icon" href="${up}favicon.ico">`);
  s = must(s, '<img class="logo" src="favicon.ico"', `<img class="logo" src="${up}favicon.ico"`);
  s = must(s, "/*__ROOT__*/''", JSON.stringify(up));
  // 语言菜单跳去别的语言的预览器入口：网站上走各语言的 viewer/，本地是各语言目录里的 viewer.html（页面开头那段脚本接上这一页的文件名）
  s = must(s, '/*__ALT__*/null', JSON.stringify(site ? alts(VIEW, lang, 1) : Object.fromEntries(others(lang).map((l) => [l, up + LANGS[l].dir]))));
  s = must(s, 'id="tool-calc" href="index.html"', `id="tool-calc" href="${site ? '../calc/' : `${up}index.html`}"`);
  s = must(s, 'id="tool-gen" href="generator.html"', `id="tool-gen" href="${site ? '../' : 'generator.html'}"`);
  if (site) s = must(s, 'id="tool-seed" href="seed.html"', 'id="tool-seed" href="../seed/"');
  s = must(s, '<!--__ABOUT__-->', about('view', VIEW, lang, site ? {} : LOCAL_HREFS));
  if (!site) return s;
  const icon = `<link rel="icon" href="${up}favicon.ico">`;
  return must(s, icon, `${icon}\n${headTags(VIEW, lang).join('\n')}`);
}

/**
 * 种子查找器的一个入口：page 是打包好的页面（web/seed.template.html 套上生成器模板的头）。摆法同 viewerPage：
 * 网站上的放在 seed/、en/seed/ …，工具菜单去同语言的 ../calc/、../、../viewer/；本地的放在生成器旁边（seed.html、en/seed.html）。
 * 物品图标用量产计算器的图集（网站上在 calc/，本地在 web/dist 根目录）
 */
export function seedPage(page, lang, { site = true } = {}) {
  const p = SEED[lang];
  const up = toRoot(lang, site ? 1 : 0);
  let s = page;
  s = must(s, '<html lang="zh-CN">', htmlTag(SEED, lang, ''));
  s = must(s, /<title>[^<]*<\/title>/.exec(s)[0], `<title>${attr(p.title)}</title>`);
  s = must(s, "/*__LANG__*/'auto'", `'${lang}'`);
  s = must(s, '<link rel="icon" href="favicon.ico">', `<link rel="icon" href="${up}favicon.ico">`);
  s = must(s, '<img class="logo" src="favicon.ico"', `<img class="logo" src="${up}favicon.ico"`);
  s = must(s, "/*__ROOT__*/''", JSON.stringify(up));
  s = must(s, '/*__ALT__*/null', JSON.stringify(site ? alts(SEED, lang, 1) : Object.fromEntries(others(lang).map((l) => [l, up + LANGS[l].dir]))));
  s = must(s, 'id="tool-calc" href="index.html"', `id="tool-calc" href="${site ? '../calc/' : `${up}index.html`}"`);
  s = must(s, 'id="tool-gen" href="generator.html"', `id="tool-gen" href="${site ? '../' : 'generator.html'}"`);
  s = must(s, 'id="tool-view" href="viewer.html"', `id="tool-view" href="${site ? '../viewer/' : 'viewer.html'}"`);
  s = must(s, '<!--__ABOUT__-->', about('seed', SEED, lang, site ? {} : LOCAL_HREFS));
  if (!site) return s;
  const icon = `<link rel="icon" href="${up}favicon.ico">`;
  return must(s, icon, `${icon}\n${headTags(SEED, lang).join('\n')}`);
}

/** 网站根目录的 sitemap.xml */
export const sitemap = () =>
  [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
    ...[GEN, CALC, VIEW, SEED].flatMap((pages) =>
      Object.keys(pages).flatMap((l) => ['  <url>', `    <loc>${url(pages, l)}</loc>`, ...alternates(pages, 'xhtml:link').map((x) => `    ${x}`), '  </url>']),
    ),
    '</urlset>',
    '',
  ].join('\n');

/** 网站根目录的 robots.txt */
export const robots = () => `User-agent: *\nAllow: /\n\nSitemap: ${SITE}sitemap.xml\n`;
