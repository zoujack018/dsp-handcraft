// 全球：在画布的整颗星上横着拖，调那一块的产量（用户 12/27）。每块一个长条按钮（data-track），
// 右头是拉满。点一下是选中它、看工序图，排好了就复制；竖着划的照常滚动（page.css 给了 touch-action: pan-y，浏览器一开始滚就发 pointercancel）。

const SLOP = 4; // 挪动不到这么多像素的算点一下

/** 指着 x 是拉到几成：照整百分数走，和拉杆一样 */
export const fillAt = ({ left, width }, x) => Math.round(Math.min(1, Math.max(0, (x - left) / width)) * 100) / 100;

/**
 * grab(哪一块) 要拖它了，给不给拖；move(几成)；drop(照不照新的算)：手松开了是 true，中途成了滚动、来了电话这类是 false。
 * 按下时不碰页面，真的横着挪了才算拖；元素由页面保证不换掉（main.js 的 into 只改属性和字）
 */
export function wirePlotDrag(doc, { grab, move, drop }) {
  let held = null, skip = false; // held：按着的那一下 { id, x, y, key, el, on 已经在拖, no 横着挪了、可是不给拖 }；skip：拖完浏览器还会发一次点击，不算
  const over = (keep) => {
    const h = held;
    held = null;
    if (!h?.on && !h?.no) return;
    skip = keep;
    setTimeout(() => { skip = false; });
    if (h.on) drop(keep);
  };
  doc.addEventListener('pointerdown', (e) => {
    if (held?.on) return; // 第二根手指不管
    const el = e.button === 0 && e.isPrimary !== false ? e.target.closest?.('[data-track]') : null;
    held = el ? { id: e.pointerId, x: e.clientX, y: e.clientY, key: el.dataset.v, el, on: false, no: false } : null;
  });
  doc.addEventListener('pointermove', (e) => {
    if (held?.id !== e.pointerId || held.no) return;
    if (!held.on) {
      const dx = Math.abs(e.clientX - held.x), dy = Math.abs(e.clientY - held.y);
      if (dx <= SLOP || dx <= dy) return;
      if (!grab(held.key)) { held.no = true; return; } // 不给拖的横着划一下也不是点：点了会换到工序图
      held.on = true;
      held.el.setPointerCapture?.(e.pointerId); // 拖出去也跟着，光标也不变
    }
    if (!held.el.isConnected) return over(false); // 拖着时换了样子
    move(fillAt(held.el.getBoundingClientRect(), e.clientX));
  });
  doc.addEventListener('pointerup', (e) => { if (held?.id === e.pointerId) over(true); });
  doc.addEventListener('pointercancel', (e) => { if (held?.id === e.pointerId) over(false); });
  doc.addEventListener('click', (e) => {
    if (!skip) return;
    skip = false;
    e.stopPropagation();
    e.preventDefault();
  }, true);
}
