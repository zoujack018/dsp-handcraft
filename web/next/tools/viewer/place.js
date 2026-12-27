// 图纸现在落在画布哪儿（尺寸线、格子、星点、放大镜、键盘角标都照它画）。
// 平时 viewBox 就是取景框，svg 和画布一样宽。大图拖动时 web/src/viewer.js 把铺好的一张当图片挪（glide）：
// viewBox 是铺开的那一片，宽是铺的时候的大小，transform 是之后挪了多少、又缩放了多少，照这三样算回取景框
const MOVED = /translate\(([^,)]+)px(?:,\s*([^)]+)px)?\)\s*scale\(([^)]+)\)/;

/** svg：画布里那张；width：画布宽；surface：平移缩放的那一层。回 { s 每格几像素, x, y 画布左上角对着图上哪一点 } */
export function placeOf(svg, width, surface = svg) {
  const vb = svg.viewBox.baseVal;
  const t = MOVED.exec(surface.style?.transform || '');
  if (!t) return { s: width / vb.width, x: vb.x, y: vb.y };
  const s = (parseFloat(svg.style.width) / vb.width) * Number(t[3]);
  return { s, x: vb.x - Number(t[1]) / s, y: vb.y - Number(t[2] ?? 0) / s };
}
