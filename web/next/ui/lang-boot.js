/* 语言，打包时整段内联进每页的 <head>（tools/build-next.mjs 填上 LANG 和 ALT）。同旧版 web/index.template.html 开头那段的规矩：
   记过的照记的（dsphc-lang，新旧两版同一份），地址带 ?lang= 的这一次照它；都没有时照这个入口的语言（网站的中文入口是 zh，外语入口是各自的）。
   记过的、地址上给的是别的语言：去那种语言的同一页（ALT 是各语言这一页从网站根目录起的地址），这一页的脚本不再跑（window.dsphcLeaving）。
   外语是页面搭好以后整页翻过去的（ui/lang.js），翻好之前先不显示（html.i18n-wait，最多等 1.5 秒）。
   中文入口、浏览器的语言里没有中文、自己也没选过：页面照旧是中文，底下浮一条去浏览器那种语言的提示（同旧版 HINT） */
(function () {
  var LANG = '__LANG__';
  var ALT = __ALT__;
  var LANGS = { zh: 'zh-CN', 'zh-hant': 'zh-Hant', en: 'en', fr: 'fr', de: 'de', ja: 'ja', ko: 'ko', es: 'es', ru: 'ru' };
  window.dsphcAlt = ALT;
  window.dsphcLang = LANG;
  var ls = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || 'zh'];
  var zhUser = false, pref = null;
  for (var i = 0; i < ls.length; i++) {
    var full = String(ls[i]).toLowerCase();
    var c = full.split('-')[0];
    if (c === 'zh') {
      zhUser = true;
      if (/^zh-(hant|tw|hk|mo)\b/.test(full)) c = 'zh-hant';
    }
    if (!pref && LANGS[c]) pref = c;
  }
  var l = null;
  try { l = new URLSearchParams(location.search).get('lang') || localStorage.getItem('dsphc-lang'); } catch (e) {}
  var chosen = !!(l && LANGS.hasOwnProperty(l));
  var h = document.documentElement;
  if (chosen && l !== LANG && ALT[l]) {
    var to = new URL(ALT[l], location.href);
    // 记过另一种语言的，?lang= 也带过去：到了那边还照它，不然照记过的又跳回来
    var q = new URLSearchParams(location.search), saved = null;
    try { saved = localStorage.getItem('dsphc-lang'); } catch (e) {}
    if (!saved || saved === l) q.delete('lang');
    to.search = q.toString();
    to.hash = location.hash;
    try { sessionStorage.setItem('dsphc-ref', document.referrer); } catch (e) {} // 真正的来源：换过去以后看到的来源是这一页（web/src/entry.js 取走就删）
    window.dsphcLeaving = true;
    h.classList.add('i18n-wait');
    location.replace(to.href);
    return;
  }
  /** 语言菜单：记下、去那种语言的同一页（地址里的 ?s= 这类照带） */
  window.dsphcSetLang = function (to) {
    try { localStorage.setItem('dsphc-lang', to); } catch (e) {}
    if (!ALT[to] || to === LANG) return;
    var u = new URL(ALT[to], location.href);
    var q = new URLSearchParams(location.search);
    q.delete('lang'); // 自己选了就照选的，地址里给的那种不算了
    u.search = q.toString();
    u.hash = location.hash;
    location.href = u.href;
  };
  if (LANG !== 'zh') {
    h.classList.add('i18n-wait');
    // 从隐藏时就计时，图片或统计脚本没下完也能看到页面。翻译到了仍会换成所选语言。
    setTimeout(function () { h.classList.remove('i18n-wait'); }, 1500);
  }
  var hint = pref && pref !== 'zh' ? pref : 'en';
  var HINT = { 'zh-hant': ['此頁是簡體中文。', '切換到繁體中文', '關閉'], en: ['This page is in Chinese.', 'Switch to English', 'Dismiss'], fr: ['Cette page est en chinois.', 'Passer en français', 'Fermer'], de: ['Diese Seite ist auf Chinesisch.', 'Auf Deutsch umschalten', 'Schließen'], ja: ['このページは中国語です。', '日本語に切り替える', '閉じる'], ko: ['이 페이지는 중국어입니다.', '한국어로 전환', '닫기'], es: ['Esta página está en chino.', 'Cambiar a español', 'Cerrar'], ru: ['Эта страница на китайском.', 'Переключить на русский', 'Закрыть'] }[hint];
  if (!chosen && LANG === 'zh' && (!zhUser || pref === 'zh-hant') && HINT && ALT[hint] && window.parent === window) {
    addEventListener('DOMContentLoaded', function () {
      var tip = document.createElement('div');
      tip.className = 'nx-langhint';
      tip.lang = LANGS[hint];
      tip.setAttribute('data-i18n', 'off');
      tip.setAttribute('data-nosnippet', '');
      tip.setAttribute('role', 'region');
      tip.setAttribute('aria-label', 'Language');
      tip.innerHTML = '<span></span><button type="button" class="nx-langhint-go"></button><button type="button" class="nx-langhint-x">×</button>';
      var b = tip.getElementsByTagName('button');
      tip.firstChild.textContent = HINT[0];
      b[0].textContent = HINT[1];
      b[1].setAttribute('aria-label', HINT[2]);
      b[1].title = HINT[2];
      b[0].onclick = function () { window.dsphcSetLang(hint); };
      b[1].onclick = function () { try { localStorage.setItem('dsphc-lang', 'zh'); } catch (e) {} tip.remove(); };
      document.body.appendChild(tip);
    });
  }
})();
