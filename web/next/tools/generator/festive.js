// 生成器的圣诞装饰（用到才下）：工序图的卡片积雪、连线挂灯，左下角按钮顶上积雪，画布上沿挂松枝，画布底下一溜平的雪，天上下雪、隔一阵飘过一对驯鹿；
// 圣诞树和姜饼屋站在左栏底下（样图 v4：不要老人，画布底下的雪拉成直线，用户 12/25）。画好的图纸上的灯、雪和帽子在 draw.js 里跟图一起画
import { capSvg, hangLights, createGarland, corners, goalBow, snowfall, startDeer, rectsIn, startLights, treeArt } from '../../ui/xmas.js';
import { houseArt } from '../../ui/xmas-art.js';

const F = (n) => +n.toFixed(2);
/** 画布底边一溜雪（拉成直线）：图贴着底边时不铺，免得盖住刻度（同 ui/xmas.js 的 createScene） */
function flatGround(host, area) {
  const el = document.createElement('div');
  el.className = 'xm xm-scene';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = '<div class="xm-ground"></div>';
  host.append(el);
  const ground = el.firstChild;
  let gw = 0;
  return (rects, show) => {
    const W = area.offsetWidth, H = area.offsetHeight;
    el.hidden = !show || !W;
    if (el.hidden) return;
    el.style.left = `${area.offsetLeft}px`;
    el.style.top = `${area.offsetTop + H}px`;
    el.style.width = `${W}px`;
    if (gw !== W) { gw = W; ground.innerHTML = `<svg class="xm-drift" width="${W}" height="16" viewBox="0 0 ${W} 16"><path class="w" d="M0 16V8H${W}V16Z"/><path class="wl" d="M0 8H${W}"/></svg>`; }
    ground.hidden = rects.some(([, t, , b]) => b > H - 14 && t < H);
  };
}
/** 左栏底下：一溜雪上站着树和姜饼屋，地面贴着左下角那块的顶（生成蓝图、改配方那行、回到刚才那行）。
 *  量一下左栏最后一样东西到地面还空多少，放得下才画（同样图 v4 的 scene：最大 0.8 倍，小于 0.5 倍不画）；窄屏、左栏要滚着看时不画 */
function leftScene(left) {
  const el = document.createElement('div');
  el.className = 'xm xm-left';
  el.setAttribute('aria-hidden', 'true');
  el.hidden = true;
  left.append(el);
  const wide = matchMedia('(width >= 1152px)');
  let key = '';
  return () => {
    const go = left.querySelector('[data-slot="go"] > *'), sc = left.querySelector('.nx-scroll'), box = left.getBoundingClientRect();
    if (!go || !sc || !box.width || !wide.matches || sc.scrollHeight > sc.clientHeight + 1) { el.hidden = true; return; }
    const ground = go.getBoundingClientRect().top - box.top;
    let low = 0;
    for (const e of sc.querySelectorAll('*')) {
      if (e.children.length) continue;
      const r = e.getBoundingClientRect(), b = r.bottom - box.top;
      if (r.height && b <= ground - 1) low = Math.max(low, b);
    }
    const s = Math.min(0.8, (ground - low - 22) / 118);
    el.hidden = s < 0.5;
    if (el.hidden) return;
    const w = box.width, tw = 120 * s, th = tw * 240 / 244, hw = 92 * s, hh = hw * 152 / 172, k = [w, ground, s].map(F).join();
    if (k === key) return;
    key = k;
    const p = `M0 14V7C${F(w * .12)} 1 ${F(w * .26)} 10 ${F(w * .42)} 6S${F(w * .7)} 1 ${F(w * .84)} 6S${F(w * .95)} 9 ${F(w)} 5V14Z`;
    el.innerHTML = `<svg class="xm-drift" style="left:0;top:${F(ground - 14)}px" width="${F(w)}" height="14" viewBox="0 0 ${F(w)} 14"><path class="w" d="${p}"/><path class="wl" style="stroke-width:1.2" d="${p.replace(/^M0 14V/, 'M0 ').replace(/V14Z$/, '')}"/></svg>`
      + `<svg class="xm-tree" style="left:24px;top:${F(ground - th + 6)}px" width="${F(tw)}" height="${F(th)}" viewBox="0 0 244 240">${treeArt()}</svg>`
      + `<svg class="xm-extra" style="left:${F(24 + tw + 18)}px;top:${F(ground - hh + 4)}px" width="${F(hw)}" height="${F(hh)}" viewBox="0 0 172 152">${houseArt()}</svg>`;
  };
}

/** plain()：画好的图整张摆着（没放大、没看单层）。返回一个函数，页面每次重画以后调：补上新画的那些、重新找地方放树 */
export function festive({ root, canvas, plain }) {
  const $ = (s) => canvas.querySelector(s);
  root.querySelector('.nx-left').insertAdjacentHTML('beforeend', `<div class="xm-go">${capSvg(288, 21, 15)}</div>`);
  corners(root);
  canvas.classList.add('xm-band'); // 松枝单独占画布顶上一条，图和工序图都从它下面开始，放大了松枝也一直挂着（用户 12/25）
  snowfall(canvas);
  const garland = createGarland(canvas), ground = flatGround(root.querySelector('.nx-mid'), canvas), left = leftScene(root.querySelector('.nx-left'));
  startLights();

  /** 工序图：有框的卡片顶上一撮雪，成品那张再加一个蝴蝶结，连线挂灯（灯不压卡片） */
  function graph() {
    const g = $('.gn-xg'), svg = $('.gn-xl');
    if (!g || svg.querySelector('.xm-lights') || g.querySelector('.xm-cap')) return;
    const H = parseFloat(g.style.height), cards = [...g.querySelectorAll('.gn-xc')];
    cards.forEach((c, i) => {
      if (!c.matches('.raw')) c.insertAdjacentHTML('beforeend', capSvg(parseFloat(c.style.width), i + 2));
      if (c.matches('.goal')) goalBow(c);
    });
    // 连线那层是上下翻过来的：框也照着翻
    hangLights(svg, '.ln', cards.map(({ style: s }) => { const [x, y, w, h] = [s.left, s.top, s.width, s.height].map(parseFloat); return [x, H - y - h, w, h]; }));
  }
  let sky = null;
  /** 画布上现在有什么不能压：工序图的卡片和连线、中间那句话、画好的图连尺寸线、右边盖出来的详情 */
  function place() {
    const look = root.dataset.look, cv = $('.gn-xcv');
    let show = true, els = [];
    if (look === 'done') {
      show = plain();
      els = [$('.gn-over .nx-frame'), root.querySelector('.gn-panel:not([hidden])')];
    } else if (look === 'error' || $('.gn-peek')) show = false;
    else {
      show = !cv || (cv.scrollHeight <= cv.clientHeight + 1 && cv.scrollWidth <= cv.clientWidth + 1); // 图要滚着看时不放
      els = [...canvas.querySelectorAll('.gn-xc, .gn-xl .ln, .gn-xmsg, .gn-msg:not([hidden])')];
    }
    const rects = show ? rectsIn(canvas, els.filter(Boolean)) : [];
    garland(true);
    ground(rects, show);
    left();
    // 松枝底下到图顶上是天空；画好以后那里是尺寸线，从它后面过
    sky = show ? { host: canvas, top: 28, bottom: look === 'done' ? 84 : Math.min(canvas.offsetHeight / 3, ...rects.map((r) => r[1])) } : null;
  }
  startDeer(() => sky);
  let frame = 0;
  const paint = () => { graph(); cancelAnimationFrame(frame); frame = requestAnimationFrame(place); };
  const ro = new ResizeObserver(paint);
  ro.observe(canvas);
  ro.observe(root.querySelector('.nx-left'));
  return paint;
}
