// 顶上那排下拉放不下时整排平移着看（渐隐、两头的箭头、触控板横划、触屏横拖）：蓝图生成器（app.js）和蓝图预览器（viewer-app.js）共用。
// 要的 HTML：.toolbar 里一个 .bar-row（一个个 .pill-wrap）和 .bar-prev、.bar-next 两个按钮；样式在生成器模板里（.toolbar、.bar-row、.bar-nav）

/** 这排左边固定的「科技」按钮上的小图标（两条滑杆），两个页面共用 */
export const TUNE_ICON = '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M2 4.5h6.5M12.5 4.5H14M2 11.5h2.5M8.5 11.5H14"/><circle cx="10.5" cy="4.5" r="2"/><circle cx="6.5" cy="11.5" r="2"/></svg>';

/**
 * 顶上那排下拉放不下时不换行：整排往左平移着看。哪边还有就在哪边渐隐、放箭头按钮；点箭头翻一屏，翻到头那边的箭头就藏起来。
 * 翻页时让被切掉的那个下拉整个露出来（左边让出箭头和渐隐那么宽）；键盘挪到看不见的下拉时自己挪过去；触控板横着划、触屏拖也能挪
 */
export function initBarScroll(bar) {
  const row = bar.querySelector('.bar-row');
  const prev = bar.querySelector('.bar-prev');
  const next = bar.querySelector('.bar-next');
  const PAD = 40; // 箭头按钮加一点渐隐
  let x = 0;
  const max = () => Math.max(0, row.scrollWidth - bar.clientWidth);
  const set = (v) => {
    x = Math.round(Math.max(0, Math.min(max(), v)));
    row.style.transform = x ? `translateX(${-x}px)` : '';
    const atEnd = x >= max() - 1;
    prev.hidden = x <= 0;
    next.hidden = atEnd;
    bar.classList.toggle('fade-l', x > 0);
    bar.classList.toggle('fade-r', !atEnd);
  };
  const pills = () => [...row.children];
  // 翻页后鼠标还停在原处，底下换成了别的下拉：鼠标真挪动之前不靠悬停弹出（换版面时浏览器补发的 pointermove 不算，movement 是 0）
  const hold = () => bar.classList.add('paging');
  bar.addEventListener('pointermove', (e) => (e.movementX || e.movementY) && bar.classList.remove('paging'));
  bar.addEventListener('pointerleave', () => bar.classList.remove('paging'));
  next.addEventListener('click', () => {
    hold();
    const edge = x + bar.clientWidth - PAD;
    const cut = pills().find((w) => w.offsetLeft + w.offsetWidth > edge);
    set(cut ? cut.offsetLeft - PAD : max());
    if (next.hidden) prev.focus(); // 焦点别丢在藏起来的按钮上
  });
  prev.addEventListener('click', () => {
    hold();
    const edge = x + PAD;
    const cut = pills().reverse().find((w) => w.offsetLeft < edge);
    set(cut ? cut.offsetLeft + cut.offsetWidth - bar.clientWidth + PAD : 0);
    if (prev.hidden) next.focus();
  });
  bar.addEventListener('focusin', (e) => {
    const w = e.target.closest('.pill-wrap');
    if (!w) return;
    if (w.offsetLeft < x + (x > 0 ? PAD : 0)) set(w.offsetLeft - PAD);
    else if (w.offsetLeft + w.offsetWidth > x + bar.clientWidth - PAD) set(w.offsetLeft + w.offsetWidth - bar.clientWidth + PAD);
  });
  // 触控板横着划（或按住 Shift 滚轮）：跟着手走，不要动画
  let still = 0;
  bar.addEventListener('wheel', (e) => {
    const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.shiftKey ? e.deltaY : 0;
    if (!d || !max()) return;
    e.preventDefault();
    bar.classList.add('dragging');
    set(x + d);
    clearTimeout(still);
    still = setTimeout(() => bar.classList.remove('dragging'), 120);
  }, { passive: false });
  // 触屏横着拖：拖过 8px 就算拖，松手后那一下不当点击
  let from = null;
  let moved = false;
  bar.addEventListener('touchstart', (e) => {
    from = { x: e.touches[0].clientX, y: e.touches[0].clientY, at: x };
    moved = false;
  }, { passive: true });
  bar.addEventListener('touchmove', (e) => {
    if (!from || !max()) return;
    const dx = e.touches[0].clientX - from.x;
    if (!moved && Math.abs(dx) < 8) return;
    if (!moved && Math.abs(e.touches[0].clientY - from.y) > Math.abs(dx)) return (from = null); // 竖着划是在滚页面
    moved = true;
    bar.classList.add('dragging');
    set(from.at - dx);
  }, { passive: true });
  bar.addEventListener('touchend', () => {
    from = null;
    bar.classList.remove('dragging');
  });
  bar.addEventListener('click', (e) => moved && !e.target.closest('.bar-nav') && (e.stopPropagation(), e.preventDefault(), (moved = false)), true);
  // 这排和里面那行变宽变窄（窗口、左栏、换了选项按钮上的字）都重算；观察者挂在元素上，免得被当垃圾收掉
  bar.ro = new ResizeObserver(() => set(x));
  bar.ro.observe(bar);
  bar.ro.observe(row);
  addEventListener('load', () => set(x), { once: true });
}
