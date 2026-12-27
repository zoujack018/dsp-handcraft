/* 深浅色，打包时整段内联进每页的 <head>（在样式之前跑，免得先白一下）。
   默认跟系统；顶栏点一下换成另一种，记在浏览器里（dsphc-theme，{"t":"dark"}），新旧两版、几个工具都认这一份；
   点回和系统一样的那种、或者系统自己换了深浅色，就不记了、又跟系统。同旧版 web/index.template.html 里那段，只是不再切 style.dark-css */
(function () {
  var KEY = 'dsphc-theme';
  // 系统是深是浅尽量从最外层页面读：放在别的页面的弹层（iframe）里时，这一页的 prefers-color-scheme 跟的是外面那页
  var top = window;
  try { if (window.top.matchMedia) top = window.top; } catch (e) {}
  var mq = top.matchMedia('(prefers-color-scheme: dark)');
  var mem = null; // 浏览器不让存时只管这一页
  var sys = function () { return mq.matches ? 'dark' : 'light'; };
  var picked = function () {
    var o = mem;
    try { o = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
    return o && (o.t === 'dark' || o.t === 'light') ? o.t : null;
  };
  var apply = function () {
    document.documentElement.setAttribute('data-theme', picked() || sys());
    dispatchEvent(new Event('themechange'));
  };
  window.dsphcTheme = function (t) {
    mem = t === sys() ? null : { t: t };
    try {
      if (mem) localStorage.setItem(KEY, JSON.stringify(mem));
      else localStorage.removeItem(KEY);
    } catch (e) {}
    if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(apply);
    else apply();
  };
  if (top === window.top) mq.addEventListener('change', function () { window.dsphcTheme(sys()); });
  addEventListener('storage', function (e) { if (e.key === KEY) apply(); });
  apply();
})();
