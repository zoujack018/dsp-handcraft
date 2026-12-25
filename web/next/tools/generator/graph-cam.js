// 生成前画布里的工序图：鼠标在图上时滚轮放大缩小、按住拖动（用户 12/25）。只管宽屏；窄屏照旧自己滚、双指缩放（main.js 的 fitExt）。
// 图先照整张放得下摆好（fitExt 的 zoom），这里只在外面那层 .gn-xw 上挪、放大，不重排
import { wheelArea, wheelFactor, tierArea, REACH } from '../../ui/wheel.js';

const SMALL = 0.5, KEEP = 80; // 最小缩到整张的一半；拖到边上至少留 80 像素在画布里
/** 卡片最多放到原来的几倍；整张摆好时已经很大的，也还能再放大一倍 */
const LARGE = 2.5, AGAIN = 2;

/** canvas：整块画布（工序图每次重画都换新的，事件挂在外面这层）；on()：现在归不归这里管；onMove()：动没动过变了（底栏出「全图」） */
export function graphCam(canvas, { on, onMove = () => {}, $ = (s) => document.querySelector(s) }) {
  const view = () => $('.gn-xcv'), wrap = () => $('.gn-xw');
  let cam = null; // 没动过是 null；动过是 { z, k, x, y }：整张摆好时的缩放、在那上面再放大几倍、比摆好的位置挪了多少像素
  const zoomOf = () => parseFloat($('.gn-xg')?.style.zoom) || 1;

  const whole = () => ({ z: zoomOf(), k: 1, x: 0, y: 0 });

  function apply() {
    const w = wrap();
    if (w) w.style.transform = cam ? `translate(${cam.x}px, ${cam.y}px) scale(${cam.k})` : '';
  }
  function set(next) {
    const was = !!cam, v = view(), w = wrap();
    if (next && v && w) {
      // 摆好时的位置（offsetLeft 不算 transform）
      const l = w.offsetLeft, t = w.offsetTop, W = w.offsetWidth * next.k, H = w.offsetHeight * next.k;
      next.x = Math.min(v.clientWidth - KEEP - l, Math.max(KEEP - W - l, next.x));
      next.y = Math.min(v.clientHeight - KEEP - t, Math.max(KEEP - H - t, next.y));
    }
    cam = next;
    apply();
    if (was !== !!cam) onMove();
  }
  function inside(e) {
    const g = $('.gn-xg'), w = wrap();
    if (!on() || !g || !w) return false;
    const side = g.dataset?.flow === 'x', turn = ([x, y, a, b]) => (side ? [y, x, b, a] : [x, y, a, b]); // 横着排的一列算一层：横竖对调了量
    const hit = tierArea([...g.querySelectorAll('.gn-xc')].map(({ style: s }) => turn([s.left, s.top, s.width, s.height].map(parseFloat))));
    const r = w.getBoundingClientRect(), s = r.width / parseFloat(g.style.width), x = (e.clientX - r.left) / s, y = (e.clientY - r.top) / s;
    return hit(side ? y : x, side ? x : y, REACH / s);
  }
  const zooming = wheelArea(canvas, inside);
  canvas.addEventListener('wheel', (e) => {
    const v = view(), w = wrap();
    if (!on() || !w || !zooming(e)) return;
    e.preventDefault();
    const z = zoomOf(), { k, x, y } = cam ?? whole();
    const next = Math.min(Math.max(AGAIN, LARGE / z), Math.max(SMALL, k * wheelFactor(e, v.clientHeight)));
    if (next === k) return; // 触控板横着划、已经放到头
    // 鼠标底下那一点不动
    const r = v.getBoundingClientRect(), px = e.clientX - r.left - w.offsetLeft, py = e.clientY - r.top - w.offsetTop;
    set({ z, k: next, x: px - ((px - x) * next) / k, y: py - ((py - y) * next) / k });
  }, { passive: false });

  // 按住拖动：挪过 6 像素才算（同 main.js 的 dragged，那一下不算点卡片）
  let pan = null;
  canvas.addEventListener('pointerdown', (e) => {
    if (!on() || !wrap() || e.pointerType === 'touch' || ![0, 1].includes(e.button) || !e.target.closest?.('.gn-xcv')) return;
    pan = { id: e.pointerId, x: e.clientX, y: e.clientY, at: [e.clientX, e.clientY], from: cam ?? whole(), moved: false };
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!pan || e.pointerId !== pan.id) return;
    if (e.buttons === 0) return end(e); // 出了画布才松的手，这里没收到
    pan.at = [e.clientX, e.clientY];
    const dx = e.clientX - pan.x, dy = e.clientY - pan.y;
    if (!pan.moved) {
      if (Math.hypot(dx, dy) <= 6) return;
      pan.moved = true;
      canvas.setPointerCapture(e.pointerId);
      canvas.classList.add('is-panning');
    }
    set({ ...pan.from, x: pan.from.x + dx, y: pan.from.y + dy });
  });
  const end = (e) => {
    if (pan?.id !== e.pointerId) return;
    if (pan.moved) canvas.classList.remove('is-panning');
    pan = null;
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);

  return {
    /** 图重画过、重新摆过以后把放大和位置接上：整张的缩放变了，卡片照旧那么大。anchor 是刚点的那张卡片原来在哪，回一个量它现在在哪的函数，让它留在原处 */
    apply(anchor, whereNow) {
      if (cam) {
        const z = zoomOf();
        cam.k *= cam.z / z;
        cam.z = z;
        apply();
        const now = anchor && whereNow();
        set(now ? { ...cam, x: cam.x + anchor.x - now.x, y: cam.y + anchor.y - now.y } : { ...cam }); // 图变小了也留在画布里
      } else apply();
      if (pan) Object.assign(pan, { x: pan.at[0], y: pan.at[1], from: cam ?? whole() }); // 正拖着：从现在这样接着拖
    },
    /** 回到整张 */
    reset() { if (cam) set(null); },
    moved: () => !!cam,
  };
}
