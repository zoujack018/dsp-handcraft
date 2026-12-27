// 顶栏：站名和紧跟着的语言（左块和左栏一样宽）、五个工具、右边几个小字按钮，头一个（深浅色左边）换旧版：写现在这一版的版本号，点了去旧版（旧版页面上同一个写 4.6.4，tools/old-switch.mjs），圣诞季前面多个礼物。五个工具同一份（样式 top.css，照 12/24 画稿）。
// 换工具时下划线滑到新那一格、整页淡过去：ui/nav-boot.js（内联在 <head>）
// topbarHtml 打包时在 Node 里画进页面（首屏就有、不等脚本），wireTopbar 在页面里接上点击
import { html, raw } from './html.js';
import { chev } from './glyphs.js';
import { DSQ, toolHref, oldHref } from '../lib/links.js';
import { VERSION, OLD_VERSION } from '../lib/version.js';
import { LANG_NAMES, LANG_DIR, startLang } from './lang.js';
import { logoHat, giftIcon } from './hat.js';

export const TOOLS = [['calc', '量产计算器'], ['gen', '蓝图生成器'], ['viewer', '蓝图预览器'], ['seed', '种子查找器'], ['tips', '游戏资料']];
const SOURCE = DSQ ? 'https://github.com/122474363/DSQ' : 'https://github.com/zoujack018/dsp-handcraft';
/** DSQ 首页的「生成蓝图」把这一页开在弹层里：回计算器、换原版都是关掉弹层（那边 Scripts/handcraft-link.js 收 dsphc-close） */
const closeBox = () => DSQ && window.parent !== window && (window.parent.postMessage('dsphc-close', '*'), true);

export function topbarHtml({ tool, lang = '' } = {}) {
  const tab = ([id, name]) => (id === tool
    ? html`<a class="nx-tab on bl" href="${toolHref(id, lang)}" aria-current="page">${name}</a>`
    : DSQ && /^https:/.test(toolHref(id)) ? html`<a class="nx-tab bl" href="${toolHref(id)}" target="_blank" rel="noopener" title="在 dspbp.com 打开">${name}</a>`
      : html`<a class="nx-tab bl" href="${toolHref(id, lang)}">${name}</a>`);
  if (DSQ) return html`<header class="nx-top"><div class="nx-top-in">
<div class="nx-top-l"><a class="nx-brand bl" href="${toolHref('calc')}"><img class="nx-logo" src="../favicon.ico" width="22" height="22" alt="">${logoHat()}戴森球计划量产量化计算器</a></div>
<nav class="nx-tabs" id="nx-tabs" aria-label="工具">${TOOLS.map(tab)}</nav>
<div class="nx-top-r"><a class="nx-old" href="../" data-act="old" title="切换原版">${giftIcon()}<span class="bl">切换原版</span></a><a href="${SOURCE}" target="_blank" rel="noopener"><span class="bl">源代码</span></a><button type="button" data-act="share"><span class="bl">分享</span></button><button class="nx-more" type="button" data-act="top-more" aria-haspopup="menu"><span class="bl">更多</span></button></div>
</div></header>`;
  return html`<header class="nx-top"><div class="nx-top-in">
<div class="nx-top-l"><a class="nx-brand bl" href="${toolHref('gen', lang)}"><img class="nx-logo" src="/favicon.ico" width="22" height="22" alt="">${logoHat()}戴森球计划工具箱</a><button class="nx-lang" type="button" data-act="lang" aria-haspopup="menu" data-i18n="off"><span class="bl">${LANG_NAMES[lang || 'zh']}</span>${chev()}</button></div>
<nav class="nx-tabs" id="nx-tabs" aria-label="工具">${TOOLS.map(tab)}</nav>
<div class="nx-top-r"><a class="nx-old" href="${oldHref(tool, { lang })}" data-act="old" title="点了换到 ${OLD_VERSION}">${giftIcon()}<span class="bl">${VERSION}</span></a><button type="button" data-act="theme"><span class="bl">深色模式</span></button><a href="${SOURCE}" target="_blank" rel="noopener"><span class="bl">源代码</span></a><button type="button" data-act="share"><span class="bl">分享</span></button><button class="nx-more" type="button" data-act="top-more" aria-haspopup="menu"><span class="bl">更多</span></button></div>
</div></header>`;
}

/** 接上顶栏的点击。share 给了就用它出要分享的地址（带上这一页现在的设置），没给就分享当前地址 */
export function wireTopbar(root = document.querySelector('.nx-top'), { tool, lang = LANG_DIR, shareUrl, oldSearch, onOld, onShare } = {}) {
  startLang(); // 外语入口：整页翻过去（中文入口什么都不做）
  if (!root) return;
  const $ = (act) => root.querySelector(`[data-act="${act}"]`);
  // 语言：一种一行（各语言自己的叫法），点了记下、去那种语言的同一页（页面开头那段 lang-boot.js 的 dsphcSetLang）；手机上这个按钮藏着，从「更多」那里往下弹
  const langBtn = $('lang');
  langBtn?.addEventListener('click', async () => {
    const { openMenu } = await import('./menu.js');
    const now = lang || 'zh';
    openMenu(langBtn.getClientRects?.().length === 0 ? $('top-more') : langBtn, { title: 'Language', items: Object.entries(LANG_NAMES).map(([v, label]) => ({ value: v, label, on: v === now })) }, (v) => window.dsphcSetLang?.(v));
    document.querySelector('.nx-menu')?.setAttribute('data-i18n', 'off');
  });
  // 深浅色：换色和记住都在页面开头那段（theme-boot.js 的 window.dsphcTheme），这里只换按钮上的字
  const theme = $('theme');
  const dark = () => document.documentElement.getAttribute('data-theme') === 'dark';
  const label = () => { theme.firstElementChild.textContent = dark() ? '浅色模式' : '深色模式'; };
  if (theme) { // DSQ 那份没有这个按钮，自动跟着走（web/dsq/theme-boot.js）
    addEventListener('themechange', label);
    label();
    theme.addEventListener('click', () => window.dsphcTheme?.(dark() ? 'light' : 'dark'));
  }
  // 分享：点了才下分享那一块
  const share = $('share');
  share.addEventListener('click', async () => {
    const { shareLink } = await import('../lib/share.js');
    const r = await shareLink(shareUrl?.() ?? location.href, document.title);
    onShare?.(r); // 页面要上报的（生成器：share 事件，同旧版）
    if (r === 'copied') flash(share, '已复制');
    else if (r === 'failed') flash(share, '复制不了');
  });
  // 换旧版：去同一个工具的旧版，把现在填的带过去（页面给了 oldSearch 用它，比如生成器的 ?s= 短码；没给就是地址里原有的；onOld 另放东西，如预览器的蓝图）。
  const old = $('old');
  const oldUrl = () => oldHref(tool, { lang, search: oldSearch?.() ?? location.search, ...(tool === 'tips' ? { path: location.pathname } : {}) });
  if (DSQ) {
    root.addEventListener('click', (e) => { if (e.target.closest(`a[href="${toolHref('calc')}"]`) && closeBox()) e.preventDefault(); });
    old.addEventListener('click', (e) => {
      if (closeBox()) return e.preventDefault();
      try { localStorage.setItem('dsq-ver', 'old'); } catch { /* 浏览器不让存 */ }
    });
  } else old.addEventListener('click', () => {
    onOld?.();
    old.href = oldUrl();
  });
  // 手机（样图 8）：顶栏两行，语言、深浅色、源代码、旧版收进「更多」的菜单（宽屏上这个按钮藏着；换旧版那个在顶栏上看得见时，菜单里不再列它）
  // 顶栏放不下、五个工具能横着滑时，先滑到当前那个
  const on = document.querySelector('.nx-tab.on'), tabs = on?.parentElement;
  if (tabs?.scrollWidth > tabs?.clientWidth) tabs.scrollLeft = on.offsetLeft - tabs.offsetLeft - 24;
  const more = $('top-more'); // 不能叫 more：页面上「多一点」的加号就是 more，点「更多」会冒泡上去把产量加一档（Astra 12/19）
  more?.addEventListener('click', async () => {
    const { openMenu } = await import('./menu.js');
    openMenu(more, { title: '更多', items: [...(DSQ ? [] : [{ value: 'theme', label: dark() ? '浅色模式' : '深色模式' }, { value: 'lang', label: `语言：${LANG_NAMES[lang || 'zh']}` }]), { value: 'source', label: '源代码' }, ...(old?.getClientRects?.().length ? [] : [{ value: 'old', label: DSQ ? '切换原版' : `换到 ${OLD_VERSION}` }])], focusFirst: true }, (v) => {
      if (v === 'theme') theme.click();
      else if (v === 'lang') $('lang')?.click();
      else if (v === 'source') window.open(SOURCE, '_blank', 'noopener');
      else if (v === 'old') old.click();
    });
  });
}

/** 按钮上的字换一下，一秒半后换回来 */
function flash(btn, text) {
  const span = btn.firstElementChild, was = span.textContent;
  span.textContent = text;
  clearTimeout(btn._t);
  btn._t = setTimeout(() => { span.textContent = was; }, 1500);
}
