// 外语：页面搭好以后整页翻过去，之后页面每改一处字跟着翻（同旧版，web/src/i18n/page.js）。页面代码照旧只出中文。
// 这一页是哪种语言打包时写在 <html data-lang>（tools/build-next.mjs，各语言一个入口）；语言包每种一个文件，用到才下
// （nx:lang/<语言> 是打包时拼的：各语言都是新版自己那份 next、缺的由英文兜底，繁体按字形转）。

const PACKS = {
  'zh-hant': () => import('nx:lang/zh-hant'),
  en: () => import('nx:lang/en'),
  fr: () => import('nx:lang/fr'),
  de: () => import('nx:lang/de'),
  ja: () => import('nx:lang/ja'),
  ko: () => import('nx:lang/ko'),
  es: () => import('nx:lang/es'),
  ru: () => import('nx:lang/ru'),
};
/** 各语言在语言菜单上的叫法（同旧版，这一块不翻） */
export const LANG_NAMES = { zh: '简体中文', 'zh-hant': '繁體中文', en: 'English', fr: 'Français', de: 'Deutsch', ja: '日本語', ko: '한국어', es: 'Español', ru: 'Русский' };

/** 这一页的语言：'zh'（中文入口）、'en'、'zh-hant'… */
export const LANG = (typeof document !== 'undefined' && document.documentElement.dataset.lang) || 'zh';
/** 语言入口的目录名（中文空着），toolHref 用 */
export const LANG_DIR = LANG === 'zh' ? '' : LANG;

let packP = null;
/** 这一页的语言包（中文是 null）：{ names, dicts, scoped, style, fallback?, beacon } */
export const langPack = () => (packP ??= LANG === 'zh' || !PACKS[LANG] ? Promise.resolve(null) : PACKS[LANG]().then((m) => m.default, () => null));

let extra = null;
/** 一页自己另有一份词典的（球体蓝图生成器），翻之前登记：返回 { dicts, scoped, back }，叠在网站的语言包上面，back 是英文那份（封存的语言缺的拿它补） */
export const moreWords = (load) => { extra = load; };
const over = (pack, m) => (!m || pack.convert ? pack : { ...pack, dicts: [...pack.dicts, ...m.dicts], scoped: [...(m.scoped ?? []), ...(pack.scoped ?? [])], fallback: pack.fallback && { ...pack.fallback, dicts: [...pack.fallback.dicts, ...(m.back ?? [])] } });

let started = null;
/** 翻这一页（只翻一次；之后的改动 page.js 自己跟着翻）；翻好了把先藏着的页面露出来 */
export const startLang = () => (started ??= translate());
async function translate() {
  const [pack, more] = await Promise.all([langPack(), extra?.().catch(() => null)]);
  if (pack) (await import('../../src/i18n/page.js')).translatePage(over(pack, more)); // 翻法也用到才下：中文页不带
  document.documentElement.classList.remove('i18n-wait');
}

/** 一段字翻成这一页的语言（搜物品时拿译名对；中文页原样） */
export const tr = (s) => globalThis.window?.dsphcTr?.(s) ?? s; // 测试里没有 window，照原样
