// 换工具的动画（样式在 top.css 的 .nx-ink、.going），照旧版 web/index.template.html 页头那段。打包时内联进每页 <head>（tools/build-next.mjs），
// 新页面要等顶栏那排工具读进来再画第一帧（<link rel="expect" href="#nx-tabs" blocking="render">），不然找不到这一格，就只剩整页淡。
(function () {
  var root = document.documentElement, ink = null;
  var clean = function () {
    root.classList.remove('vt-nav');
    if (ink) ink.remove();
    ink = null;
    var going = document.querySelectorAll('.nx-tab.going');
    for (var i = 0; i < going.length; i++) going[i].classList.remove('going');
  };
  // 跨页换工具：离开的这一页（pageswap）和新来的那页（pagereveal）各在这一格插一根真的下划线给浏览器抓，两根之间浏览器自己补动画
  var swap = function (e) {
    var vt = e.viewTransition;
    if (!vt) return;
    vt.ready.catch(function () {}); // 页面在后台时浏览器放弃动画，这个承诺会报错，接住
    clean();
    var cur = document.querySelector('#nx-tabs .nx-tab.on');
    if (!cur) return;
    root.classList.add('vt-nav');
    ink = document.createElement('i');
    ink.className = 'nx-ink';
    ink.setAttribute('aria-hidden', 'true');
    cur.appendChild(ink);
    vt.finished.then(clean, clean);
  };
  addEventListener('pageswap', swap);
  addEventListener('pagereveal', swap);
  addEventListener('pageshow', function (e) { if (e.persisted) clean(); }); // 点后退回到这一页（浏览器存着的那份）：载入线、临时下划线都拿掉
  // 点了另一个工具：那一格下面的载入线开始长，新页面出来前一直在；万一没换成页，15 秒后拿掉
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('#nx-tabs .nx-tab[href]');
    if (!a || a.target || e.defaultPrevented || a.classList.contains('on') || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    a.classList.add('going');
    setTimeout(function () { a.classList.remove('going'); }, 15000);
  });
})();
