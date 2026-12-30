// 圣诞：盖在按钮、卡片顶上的雪（用户 12/25「雪覆盖在按键上的设计还挺有意思的」）。和布景里的积雪一个画法：白的一块，深蓝细线。
// 页面开着就慢慢变厚（一分半钟积满）；点按钮时抖下来，再重新积。盖着的不接点击
const F = (v) => Math.round(v * 100) / 100;
/** 固定种子的随机数：同一张卡片每次重画，雪的样子不变 */
const rng = (seed) => { let q = (seed * 48271 + 11) % 2147483647 || 7; for (let i = 0; i < 3; i++) q = (q * 16807) % 2147483647; return () => (q = (q * 16807) % 2147483647) / 2147483647; };

/** 一串点连成顺滑的线（Catmull-Rom 转三次贝塞尔）：从第一个点往后的路径，前面自己写 M */
function smooth(p) {
  let d = '';
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[i - 1] ?? p[i], b = p[i], c = p[i + 1], e = p[i + 2] ?? c;
    d += `C${F(b[0] + (c[0] - a[0]) / 6)} ${F(b[1] + (c[1] - a[1]) / 6)} ${F(c[0] - (e[0] - b[0]) / 6)} ${F(c[1] - (e[1] - b[1]) / 6)} ${F(c[0])} ${F(c[1])}`;
  }
  return d;
}
/**
 * 一条雪的样子：w 宽，顶边是 y = 0。上沿鼓起几个包（最高 up）；下沿隔一段圆圆地垂下来一截（最长 drop），宽窄长短不一。
 * 回两条路径：[整块, 盖在上面短一截的白]，露出来的那圈是影子
 */
export function capPath(w, seed, { up = 5, drop = 8, over = 2 } = {}) {
  const r = rng(seed), a = -over, b = w + over, W = b - a, top = [[a, 0.5], [a + 1.6, -up * 0.6]], n = Math.max(2, Math.round(W / 24));
  for (let i = 1; i < n; i++) top.push([a + (W * (i + (r() - 0.5) * 0.5)) / n, -up * (i % 2 ? 0.8 + r() * 0.2 : 0.5 + r() * 0.2)]);
  top.push([b - 1.6, -up * 0.6], [b, 0.5]);
  const low = [];
  for (let x = b - 3 - r() * 5; x > a + 9;) {
    const v = Math.min(8 + r() * 9, x - a - 3), d = drop * (r() < 0.3 ? 0.85 + r() * 0.15 : 0.42 + r() * 0.3); // 十来像素一截，三截里有一截长的
    low.push([x, 2.2], [x - v * 0.24, d * 0.8], [x - v * 0.5, d], [x - v * 0.76, d * 0.8], [x - v, 2.2]);
    x -= v + 1.5 + r() * 7;
  }
  const ring = (k) => `M${F(a)} .5${smooth([...top, [b - 0.6, 2.4 * k], ...low.map(([x, y]) => [x, y * k]), [a + 0.6, 2.4 * k], [a, 0.5]])}Z`;
  return [ring(1), ring(0.62)];
}
/** 从 since（毫秒，同 performance.now()）起积到现在有多厚：0.45 到 1 */
const thick = (since) => F(0.45 + 0.55 * Math.min(1, (performance.now() - since) / 90000));
let timer = 0;
/** 五秒加厚一次，都积满了就停。不用动画：动画跑着的时候浏览器每一帧都要重算，一分半里多用一倍的时间 */
function grow() {
  timer ||= setInterval(() => {
    const caps = [...document.querySelectorAll('.xm-cap')];
    for (const c of caps) c.style.setProperty('--k', thick(Number(c.dataset.t)));
    if (caps.every((c) => thick(Number(c.dataset.t)) >= 1)) timer = clearInterval(timer) ?? 0;
  }, 5000);
}
/** 盖在一个盒子顶上的雪（盒子的 position 不能是 static）。页面开了多久就积了多厚，重画出来的不从头积 */
export function capSvg(w, seed = 1, size) {
  const [all, lite] = capPath(w, seed, size);
  return `<svg class="xm xm-cap" data-t="0" style="--k:${thick(0)}" width="${F(w)}" height="1" aria-hidden="true"><path class="s" d="${all}"/><path class="w" d="${lite}"/><path class="o" d="${all}"/></svg>`;
}

/**
 * 左下角大按钮顶上的雪。col 是那一栏，foot 是按钮这块多高（贴着栏底），或者就是那一块：里面换成几行，雪都盖在最顶上
 * （用户 12/30：夹在两行中间「不和谐」）。sel 是点了会抖雪的按钮
 */
export function buttonSnow(col, foot, sel) {
  if (!col) return;
  col.insertAdjacentHTML('beforeend', `<div class="xm xm-go" aria-hidden="true">${capSvg(col.clientWidth || 264, 21, { up: 6, drop: 11, over: 6 })}</div>`);
  const el = col.lastElementChild, cap = el.firstElementChild, many = foot.children,
    put = () => { el.style.bottom = `${many ? [...many].reduce((h, e) => h + e.offsetHeight, 0) : foot}px`; }; // 那一块是 display: contents，自己没有高
  put();
  if (many) { new MutationObserver(put).observe(foot, { childList: true }); new ResizeObserver(put).observe(col); }
  grow();
  col.addEventListener('click', (e) => {
    if (!e.target.closest(sel) || !el.offsetParent || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    cap.dataset.t = performance.now();
    cap.style.setProperty('--k', 0.3);
    grow();
    for (let i = 0; i < 9; i++) {
      el.insertAdjacentHTML('beforeend', `<i style="left:${F(6 + i * 11 + Math.random() * 5)}%;width:${F(4 + Math.random() * 5)}px"></i>`);
      const p = el.lastElementChild, x = (Math.random() - 0.5) * 16;
      p.animate([{ transform: 'none', opacity: 1 }, { transform: `translate(${x * 0.6}px, 34px)`, opacity: 1, offset: 0.6 }, { transform: `translate(${x}px, 66px)`, opacity: 0 }], { duration: 620 + Math.random() * 380, delay: Math.random() * 90, easing: 'cubic-bezier(.5, 0, .9, .6)', fill: 'both' }).finished.then(() => p.remove(), () => p.remove());
    }
  });
}
/** 工序图：有框的卡片顶上一层雪，成品那张角上再绑一个蝴蝶结 */
export function cardSnow(cards) {
  cards.forEach((c, i) => {
    c.insertAdjacentHTML('beforeend', capSvg(parseFloat(c.style.width) - 2, i + 2));
    if (c.matches('.goal')) c.insertAdjacentHTML('beforeend', '<i class="xm xm-bow" aria-hidden="true"></i>');
  });
}
