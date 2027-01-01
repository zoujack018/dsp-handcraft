/* 圣诞、跨年、新年愿望：12 月到 1 月底给 <html> 写上 data-xmas="on"，过了季节没有这个属性、装饰一点都不下（地址带 ?xmas 时不看日期，平时想看也能看）。
   一月另写一个 data-wish：站标摘掉圣诞帽（xmas.css）。哪一段摆什么在 xmas-set.js 的 season。
   打包时内联进 <head>（tools/build-next.mjs），种子查找器不放（用户 12/23「不圣诞节了」）；旧版页面也放这一份（tools/old-switch.mjs），
   两边顶栏那个「圣诞」按钮照它显示：新版开着，点一下去旧版；旧版关着，点一下来新版。过了季节是「旧版」「新版」两个字 */
(function () {
  var m = new Date().getMonth(), q = location.search, e = document.documentElement;
  if (m === 11 || m === 0 || /[?&]xmas\b/.test(q)) e.setAttribute('data-xmas', 'on');
  if (/[?&]xmas=wish\b/.test(q) || (m === 0 && !/[?&]xmas=newyear\b/.test(q))) e.setAttribute('data-wish', '');
})();
