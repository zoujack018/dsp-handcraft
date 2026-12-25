// 「复制图片」（预览器、生成器的底栏，独立评审要的）：把图纸 SVG 照现在的颜色（白天、夜里）画成一张 PNG，放进剪贴板；
// 浏览器不让写图片的，存成文件。样式靠 CSS 类和颜色变量，画之前把算好的颜色、线宽一样样写到每个元素上（不然离开页面就没颜色了）
const PROPS = ['fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin', 'opacity', 'display', 'visibility', 'font-family', 'font-size', 'font-weight', 'text-anchor', 'dominant-baseline', 'paint-order'];

/**
 * svg：页面上的图纸；box：要画的范围（图纸坐标 { x, y, width, height }，不给照 SVG 的 viewBox）；px：一格画几像素（最大边不超过 4000）。
 * 回 PNG 的 Blob
 */
export async function svgPng(svg, { box = null, px = 36, pad = svg.querySelector('.port') ? 1.2 : 1 } = {}) { // 图框外面有进出口图标的多留一点
  const vb = box ?? svg.viewBox.baseVal;
  const x = vb.x - pad, y = vb.y - pad, w = vb.width + pad * 2, h = vb.height + pad * 2;
  const k = Math.min(px, 4000 / Math.max(w, h));
  const W = Math.round(w * k), H = Math.round(h * k);
  const clone = svg.cloneNode(true);
  // 每个元素照页面上算好的样式写一遍（颜色变量、夜里的颜色都已经算成具体的值）
  const src = [svg, ...svg.querySelectorAll('*')], dst = [clone, ...clone.querySelectorAll('*')];
  src.forEach((el, i) => {
    const cs = getComputedStyle(el);
    dst[i].setAttribute('style', PROPS.map((p) => `${p}:${cs.getPropertyValue(p)}`).join(';'));
  });
  clone.setAttribute('viewBox', `${x} ${y} ${w} ${h}`);
  clone.setAttribute('width', W);
  clone.setAttribute('height', H);
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  const paper = getComputedStyle(svg).getPropertyValue('--paper').trim() || getComputedStyle(document.body).backgroundColor || '#fbfcfc'; // 画布的底（夜里和页面的底不一样）
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clone)], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    await new Promise((ok, no) => { img.onload = ok; img.onerror = () => no(new Error('图画不出来')); img.src = url; });
    const cv = Object.assign(document.createElement('canvas'), { width: W, height: H });
    const g = cv.getContext('2d');
    g.fillStyle = paper;
    g.fillRect(0, 0, W, H);
    g.drawImage(img, 0, 0, W, H);
    return await new Promise((ok) => cv.toBlob(ok, 'image/png'));
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * 放进剪贴板；不行就存成文件（name）。png 是 svgPng 的 Promise：直接交给 ClipboardItem，写剪贴板还算在点按钮那一下里
 * （画图要几百毫秒，等画完再写有的浏览器不让）。回 'copied' / 'saved' / 'failed'
 */
export async function copyPng(png, name = 'blueprint.png') {
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
    return 'copied';
  } catch {
    const blob = await Promise.resolve(png).catch(() => null);
    if (!blob) return 'failed';
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    return 'saved';
  }
}
