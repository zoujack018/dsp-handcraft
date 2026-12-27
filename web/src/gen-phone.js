// 蓝图生成器的手机版（640 宽以下；用户 12/11 照样子稿 out/gen-mobile-mock 认可的，同量产计算器手机版的改法）：
// 两页（设置 / 蓝图）、底部栏三格（设置、蓝图、生成蓝图）、左右滑换页、接口和检查点标题展开、目标每分钟的框跟着字数变宽。
// 样式在 web/index.template.html「手机」那段；页写在 html 的 data-gp（set / bp）。宽屏上这些都不出，这里的事也不碍事。

const phone = matchMedia('(max-width: 640px)');

/** 底部栏的小字照页面现在的样子写；app.js 里改这些东西的地方很多，盯着几个元素变了就重写，不一处处调 */
export function initGenPhone() {
  const $ = (id) => document.getElementById(id);
  const root = document.documentElement;
  const nav = $('ph-nav');
  if (!nav) return;
  let page = 'set';

  function setPage(p) {
    if (p === page) return;
    page = p;
    root.dataset.gp = p;
    for (const b of nav.querySelectorAll('[data-ph]')) b.setAttribute('aria-current', String(b.dataset.ph === p));
    // 蓝图页：滚到图纸顶上，图纸连同楼层一排正好一屏；设置页回到顶
    if (p === 'bp') requestAnimationFrame(() => scrollTo(0, Math.max(0, $('sheet').getBoundingClientRect().top + scrollY - 8)));
    else scrollTo(0, 0);
    // 内容从那一边滑进来一点（蓝图在右边）；减少动画时样式表不动
    const app = document.querySelector('.gen-app');
    app.classList.remove('ph-in-l', 'ph-in-r');
    void app.offsetWidth;
    app.classList.add(p === 'bp' ? 'ph-in-l' : 'ph-in-r');
  }

  nav.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-ph]');
    if (b) return setPage(b.dataset.ph);
    if (!e.target.closest('#ph-go')) return;
    // 预告可能拦下提交，等实际开始生成或继续优化再翻到蓝图页。
    const cancel = $('cancel');
    if (cancel && !cancel.hidden) return cancel.click();
    $('go').click();
  });

  // 接口、检查：点标题展开（只在手机上收着；宽屏 .ph-fold 不起作用）
  for (const p of document.querySelectorAll('.ph-fold')) p.querySelector('h2').addEventListener('click', () => phone.matches && p.classList.toggle('open'));

  // 左右滑换页：往左到蓝图，往右回设置；图纸、楼层、下拉那排自己要拖，输入框、弹窗里不算
  let swipe = null;
  document.addEventListener('touchstart', (e) => {
    swipe = null;
    if (!phone.matches || e.touches.length !== 1 || e.target.closest('.drawing, .layer-rail, .tech-line, input, textarea, dialog, .pill-menu, .ph-nav')) return;
    swipe = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  }, { passive: true });
  document.addEventListener('touchend', (e) => {
    if (!swipe) return;
    const dx = e.changedTouches[0].clientX - swipe.x;
    const dy = e.changedTouches[0].clientY - swipe.y;
    swipe = null;
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    if (dx < 0 && page === 'set') setPage('bp');
    else if (dx > 0 && page === 'bp') setPage('set');
  });
  // 底部升起的下拉：点后面压暗的地方收起
  document.addEventListener('click', (e) => {
    if (!phone.matches || e.target.closest('.pill-wrap')) return;
    for (const w of document.querySelectorAll('.gen-app .pill-wrap.open')) w.classList.remove('open');
  });

  // ---------- 小字 ----------
  const rateW = () => {
    for (const i of document.querySelectorAll('#goals .rate input')) i.style.setProperty('--w', `${Math.min(Math.max(String(i.value).length, 2), 8)}ch`);
  };
  let queued = 0;
  function render() {
    queued = 0;
    rateW();
    // 设置：第一个目标和每分钟（几个目标写「等 N 个」）
    const goals = [...document.querySelectorAll('#goals .goal')].map((li) => {
      const name = li.querySelector('.pick-name')?.textContent.trim() || '';
      const v = li.querySelector('.rate input')?.value || '';
      const unit = li.querySelector('.rate > span')?.textContent.trim() || '';
      return `${name} ${v}${unit}`;
    });
    $('ph-set').textContent = goals.length > 1 ? `${goals[0]} 等 ${goals.length} 个` : goals[0] || '还没有目标';
    // 蓝图：生成中 / 尺寸和检查 / 等待生成
    const cancel = $('cancel');
    const busy = !!cancel && !cancel.hidden;
    const stats = $('sheet-stats');
    let cap = '等待生成';
    if (busy) cap = '生成中';
    else if (stats && !stats.hidden && stats.textContent.trim()) {
      const parts = [...stats.querySelectorAll(':scope > span')].map((s) => [...s.childNodes].map((x) => x.textContent.trim()).filter(Boolean).join(' ')); // 数和单位之间空一格（外语页面上是 49×70 cells）
      const check = stats.querySelector(':scope > .ok, :scope > .warn'); // 检查通过 / 需注意几处（按 class 认，外语页面上字已经翻过了）
      cap = [parts[0], check?.textContent.replace(/\s+/g, ' ').trim()].filter(Boolean).join(' · ');
    }
    $('ph-bp').textContent = cap;
    const go = $('ph-go');
    go.textContent = busy ? cancel.dataset.short || '取消' : $('go').textContent.trim() || '生成蓝图';
    go.classList.toggle('busy', busy);
    go.classList.toggle('too-big', $('go').classList.contains('too-big')); // 太大、一个星球放不下的跟着变灰
    // 接口写几项，检查写第一句（生成前空着）
    for (const [list, sub, count] of [['ports', 'ports-sub', true], ['notes', 'notes-sub', false]]) {
      const items = [...$(list).querySelectorAll('li')];
      const first = items[0]?.textContent.trim() || '';
      const empty = !items.length || items[0].classList.contains('ph-wait'); // 生成前是模板里那条「生成后列在这里」（按 class 认，不认字）
      $(sub).textContent = empty ? '' : count ? `${items.length} 项` : first;
    }
  }
  const later = () => { if (!queued) queued = requestAnimationFrame(render); };
  const watch = (id, opts) => $(id) && new MutationObserver(later).observe($(id), opts);
  watch('goals', { childList: true, subtree: true, characterData: true });
  watch('sheet-stats', { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['hidden'] });
  watch('cancel', { attributes: true, attributeFilter: ['hidden'] });
  watch('go', { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class'] });
  watch('ports', { childList: true, subtree: true });
  watch('notes', { childList: true, subtree: true });
  document.addEventListener('input', (e) => e.target.closest?.('#goals') && later());
  root.dataset.gp = page;
  render();
  return p => { if (phone.matches) setPage(p); };
}
