// 页头：右上角深浅色按钮、左上角的语言菜单、四个工具那一排放不放得下、外语时整页翻过去。蓝图生成器（app.js）和蓝图预览器（viewer-app.js）共用，
// 页头的 HTML 在各自的模板里（id 一样：tool-nav、lang-btn、lang-menu、theme-btn）。
import { startTranslation } from './i18n/index.js';

const $ = (id) => document.getElementById(id);

export function initHead() {
  // 右上角深浅色：点了换成另一种（换色在页面开头那段 window.dsphcTheme，同计算器顶栏的按钮，记在 dsphc-theme）
  {
    const b = $('theme-btn');
    const dark = () => document.documentElement.getAttribute('data-theme') === 'dark';
    const render = () => {
      b.querySelector('.ti').className = `ti ${dark() ? 'ti-sun' : 'ti-moon'}`;
      b.querySelector('span').textContent = dark() ? '浅色模式' : '深色模式';
    };
    addEventListener('themechange', render);
    render();
    b.addEventListener('click', () => window.dsphcTheme?.(dark() ? 'light' : 'dark'));
  }
  // 页头左上角的语言下拉。点按钮开关；点外面、按 Escape 关（Escape 把焦点还给按钮）。
  // 四个工具是左块右边那一排链接（#tool-nav），「量产计算器」的地址和点了做什么由 bridge.js 填（跳到计算器，自动带上现在的目标）
  const headMenus = [{ btn: $('lang-btn'), menu: $('lang-menu') }];
  const setHeadMenu = (m, open) => {
    m.menu.hidden = !open;
    m.btn.setAttribute('aria-expanded', String(open));
  };
  for (const m of headMenus) {
    m.btn.addEventListener('click', () => {
      const open = m.menu.hidden;
      for (const o of headMenus) setHeadMenu(o, o === m && open);
    });
  }
  document.addEventListener('click', (e) => {
    for (const m of headMenus) if (!m.menu.hidden && !m.btn.parentElement.contains(e.target)) setHeadMenu(m, false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    for (const m of headMenus) {
      if (m.menu.hidden) continue;
      setHeadMenu(m, false);
      m.btn.focus();
    }
  });
  // 语言：外语时把搭好的页面整页翻过去、之后跟着翻。页头的语言按钮写这一页的语言，点开列出页面有的几种（写各自的叫法），选了记下、重新打开。
  // 网站上各语言一个入口（/、/en/ …，web/site.js），每个入口只带自己那种语言的语言包：选的语言跳去它的入口；嵌在别的网站里的（DSQ，语言包都带着）原地重开
  {
    const NAMES = { zh: '简体中文', 'zh-hant': '繁體中文', en: 'English', fr: 'Français', de: 'Deutsch', ja: '日本語', ko: '한국어', es: 'Español', ru: 'Русский' };
    const langs = window.dsphcLangs ?? { zh: 'zh-CN', en: 'en' };
    const cur = window.dsphcLang;
    const btn = $('lang-btn');
    const menu = $('lang-menu');
    btn.querySelector('span').textContent = NAMES[cur] ?? cur;
    btn.title = NAMES[cur] ?? cur; // 外语宽屏时按钮只有图标：悬停和读屏靠它
    btn.setAttribute('aria-label', btn.title);
    btn.lang = langs[cur] ?? cur;
    menu.innerHTML = Object.keys(langs)
      .map((l) => `<button type="button" role="menuitemradio" aria-checked="${l === cur}" data-lang="${l}" lang="${langs[l]}">${NAMES[l] ?? l}</button>`)
      .join('');
    const setOpen = (open) => setHeadMenu(headMenus[0], open);
    window.dsphcSetLang = (to) => {
      const href = window.dsphcAlt?.[to]; // 网站上那种语言的入口（相对这一页），同名的文件
      const url = new URL(href != null ? href + location.pathname.split('/').pop() : location.href, location.href);
      if (href != null) {
        url.search = location.search;
        url.hash = location.hash;
        if (url.protocol !== 'file:') url.pathname = url.pathname.replace(/\/index\.html$/, '/'); // 网站上走目录（/、/en/ 这样），本地文件照文件名
      }
      try {
        localStorage.setItem('dsphc-lang', to);
        url.searchParams.delete('lang');
      } catch (e) {
        url.searchParams.set('lang', to); // 浏览器不让存：带在地址上
      }
      if (url.href === location.href) location.reload();
      else location.replace(url);
    };
    menu.addEventListener('click', (e) => {
      const to = e.target.closest('[data-lang]')?.dataset.lang;
      if (!to) return;
      setOpen(false);
      if (to !== cur) window.dsphcSetLang(to);
    });
    if (cur !== 'zh') {
      try {
        startTranslation(cur);
      } finally {
        fitNav(); // 翻好了再量（页面翻好之前不显示，量完再露出来，不闪）
        document.documentElement.classList.remove('i18n-wait');
      }
    }
  }
  fitNav();
  addEventListener('resize', fitNav);
}

/** 页头四个工具放不放得下：量法在模板里页头后面那段脚本（window.dsphcFitNav），这里窗口变宽变窄、外语翻好以后再量 */
function fitNav() {
  window.dsphcFitNav?.();
}
