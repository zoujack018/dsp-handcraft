// 蓝图生成器（web/dist/generator.html，tools/build-web.js 打包时在开头引入本文件）和同目录的计算器（index.html）之间的小桥：
// 1. 页头右边的「返回计算器」（#back-calc，页面里藏着）填上地址、显示出来：在计算器「生成蓝图」的弹层里打开时是关掉弹层（发 dsphc-close），单独打开时跳到计算器；
//    两种都把生成器现在的目标（app.js 的 window.dsphcGoals：[{ id: 游戏物品 ID, rate: 每分钟, recipe?: 目标自己的配方 ID }]）带回去，计算器开一个新页面放它们：
//    弹层里跟着 dsphc-close 发（{ type: 'dsphc-close', targets }），单独打开的写进计算器地址的 #plan=（写法同 web/src/handoff.js，只有 targets）；
// 2. 在计算器的弹层里时，每排好一张（页面发 dsphc-done；无带蓝图是复制了才发，kind: 'beltless'）告诉计算器，关弹层回去时那边提示一下。
// 计算器默认是本文件同目录的 index.html（英文的生成器在 en/ 里）；公开网站上生成器在 / 和 /en/、计算器在各自的 calc/ 里，
// 引入时写 data-calc="calc/index.html"（相对生成器这一页，发布副本的 web/build.js）。
// 图标用生成器自己旁边的 icons/ 目录（app.js 的 iconMode），不用这里给。嵌进 DSQ 网站的那份另有它自己的 bridge.js（还给图标）。
(function () {
  var inFrame = window.parent !== window;
  var me = document.currentScript;
  var at = me && me.getAttribute('data-calc');
  var home = at ? new URL(at, location.href) : new URL('index.html', me && me.src ? me.src : location.href);
  if (at && home.protocol !== 'file:') home.pathname = home.pathname.replace(/\/index\.html$/, '/'); // 网站上走 /calc/，本地文件照文件名
  var lang = new URLSearchParams(location.search).get('lang');
  if (lang) home.searchParams.set('lang', lang); // 只靠地址定的语言，回去也一样
  home = home.href;
  function goals() {
    try {
      return window.dsphcGoals ? window.dsphcGoals() : [];
    } catch (e) {
      return [];
    }
  }
  window.addEventListener('dsphc-done', function (e) {
    var d = e.detail || {};
    if (inFrame) window.parent.postMessage({ type: 'dsphc-done', kind: d.kind || null }, '*');
  });
  document.addEventListener('DOMContentLoaded', function () {
    var back = document.getElementById('back-calc');
    if (!back) return;
    back.href = home;
    back.hidden = false;
    if (inFrame) {
      back.onclick = function (e) {
        e.preventDefault();
        window.parent.postMessage({ type: 'dsphc-close', targets: goals() }, '*');
      };
    } else {
      // 点下去的那一刻把目标写进地址（浏览器照点完时的 href 跳）
      back.addEventListener('click', function () {
        var t = goals();
        var u = new URL(home);
        u.hash = t.length ? 'plan=' + encodeURIComponent(JSON.stringify({ targets: t })) : '';
        back.href = u.href;
      });
    }
  });
})();
