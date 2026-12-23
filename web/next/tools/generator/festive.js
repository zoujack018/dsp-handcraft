// 生成器的圣诞装饰（用到才下）：工序图的卡片积雪、连线挂灯，左下角按钮顶上积雪，画布上沿挂松枝，底下圣诞树、姜饼屋和老人，天上下雪、隔一阵飘过一对驯鹿。
// 画好的图纸上的灯、雪和帽子在 draw.js 里跟图一起画
import { capSvg, hangLights, createScene, createGarland, corners, goalBow, snowfall, startDeer, rectsIn, startLights } from '../../ui/xmas.js';

/** plain()：画好的图整张摆着（没放大、没看单层）。返回一个函数，页面每次重画以后调：补上新画的那些、重新找地方放树 */
export function festive({ root, canvas, plain }) {
  const $ = (s) => canvas.querySelector(s);
  root.querySelector('.nx-left').insertAdjacentHTML('beforeend', `<div class="xm-go">${capSvg(288, 21, 15)}</div>`);
  corners(root);
  snowfall(canvas);
  const garland = createGarland(canvas), scene = createScene(root.querySelector('.nx-mid'), canvas, { house: true });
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
    garland(show);
    scene.place(rects, show);
    // 松枝底下到图顶上是天空；画好以后那里是尺寸线，从它后面过
    sky = show ? { host: canvas, top: 28, bottom: look === 'done' ? 84 : Math.min(canvas.offsetHeight / 3, ...rects.map((r) => r[1])) } : null;
  }
  startDeer(() => sky);
  let frame = 0;
  const paint = () => { graph(); cancelAnimationFrame(frame); frame = requestAnimationFrame(place); };
  new ResizeObserver(paint).observe(canvas);
  return paint;
}
