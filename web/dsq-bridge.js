// 「手搓产线蓝图」页嵌进「戴森球计划量产量化计算器」（DSQ）用的小桥：tools/build-web.js --dsq 打包时内联进 dsqnew/generator.html 的开头。
// 1. 物品图标用本站 Scripts/data.json 里的（按 Scripts/data.js 的 GAME_ITEM_IDS 换成游戏物品 ID）；
// 2. 页头工具菜单（点名字弹出）里的「量产计算器」（#tool-calc）：去同目录的 index.html（即 dsqnew 里我们的计算器）；
//    在首页或简易版计算器的弹层里打开时，点了是关掉弹层。
//    这边不带目标回去（站里首页的计算器只认 'dsphc-close' 这几个字）；
// 3. 在简易版计算器（同目录的 index.html）的弹层里时，每排好一张（页面发 dsphc-done）转告那边这一张做的是哪几样，那边记成已完成。
// 页面那边：window.DSPHC.icon(物品) 返回图片地址，图标准备好后收到 dsphc-icons 事件重画（见 web/src/handoff.js）。
(function () {
  var icons = {}; // 游戏物品 ID → data:image/png;base64,…
  window.DSPHC = {
    icon: function (it) {
      return icons[it.id];
    },
  };

  function loadIcons(ids) {
    fetch('../Scripts/data.json')
      .then(function (r) {
        return r.json();
      })
      .then(function (d) {
        var list = (d.icons1 || []).concat(d.icons2 || []);
        for (var i = 0; i < list.length; i++) {
          var name = list[i].name.split('-').slice(2).join('-') || list[i].name; // 「1-1-铁块」→「铁块」
          var id = ids[name];
          if (id && !icons[id]) icons[id] = 'data:image/png;base64,' + list[i].value;
        }
        window.dispatchEvent(new Event('dsphc-icons'));
      })
      .catch(function () {
        /* 图标加载不了就用页面自带的线条图形 */
      });
  }
  // data.js 在单独的作用域里跑一遍取 GAME_ITEM_IDS（不往这个页面放全局变量）
  fetch('../Scripts/data.js')
    .then(function (r) {
      return r.text();
    })
    .then(function (text) {
      var stub = function () {};
      loadIcons(new Function('$', 'jQuery', text + '\n;return GAME_ITEM_IDS;')(stub, stub));
    })
    .catch(function () {});

  window.addEventListener('dsphc-done', function (e) {
    var d = e.detail || {};
    if (window.parent !== window) window.parent.postMessage({ type: 'dsphc-done', targets: d.targets || [], ok: !!d.ok, kind: d.kind || null, made: d.made || null }, '*');
  });

  document.addEventListener('DOMContentLoaded', function () {
    var inFrame = window.parent !== window;
    // 在计算器页的弹层（iframe）里打开时，点了不跳转，让外面关掉弹层
    function close(e) {
      e.preventDefault();
      window.parent.postMessage('dsphc-close', '*');
    }
    var item = document.getElementById('tool-calc');
    if (item) {
      item.href = 'index.html';
      if (inFrame) item.onclick = close;
    }
  });
})();
