/* 圣诞季：12 月到元旦给 <html> 写上 data-xmas="on"，过了季节没有这个属性、装饰一点都不下（地址带 ?xmas 时不看日期，平时想看也能看）。
   打包时内联进 <head>（tools/build-next.mjs），种子查找器不放（用户 12/23「不圣诞节了」）；旧版页面也放这一份（tools/old-switch.mjs），
   两边顶栏那个「圣诞」按钮照它显示：新版开着，点一下去旧版；旧版关着，点一下来新版。过了季节是「旧版」「新版」两个字 */
(function () {
  var d = new Date();
  if (d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() === 1) || /[?&]xmas\b/.test(location.search)) document.documentElement.setAttribute('data-xmas', 'on');
})();
