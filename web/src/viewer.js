// SVG 视口：坐标保持原样，仅改变观察范围；触控与鼠标共用相机。
// 平时（预览）滚轮和触屏都交给页面滚动（不然往下滑页面时图会跟着放大），
// 只有「大图」铺满时滚轮、双指才缩放；按钮、键盘缩放和鼠标拖动平移任何时候都能用。
// drag：图上能整块拖的东西（无带蓝图的带子区）。grab(按下的元素) 说按在上面了没有，按住拖时 move(dx, dy) 给离按下时挪了多少（图上的单位），
// 松开 end(true)，两指、取消时 end(false)
export function zoomAround(camera, factor, anchor, width, height, fitScale) {
  const next = Math.min(24, Math.max(0.35, camera.zoom * factor));
  const before = fitScale * camera.zoom, after = fitScale * next;
  return {
    x: camera.x + (anchor.x - width / 2) * (1 / before - 1 / after),
    y: camera.y + (anchor.y - height / 2) * (1 / before - 1 / after),
    zoom: next,
  };
}

// topInset()：图纸上沿浮着的条有多高（像素），「全图」时让出来，在下面那块里居中；按适配那一刻的高度记住，之后拖动、缩放照它算
export function createViewer({ box, enabled, onSelect, onFactory, onStation = () => {}, onMachine = () => {}, onClear, onZoom, zoomable = () => true, drag = null, topInset = () => 0 }) {
  let svg = null, base = null, camera = null, inset = 0;
  const pointers = new Map();
  const fitScale = () => Math.max(0.01, Math.min((box.clientWidth - 36) / base.width, (box.clientHeight - 36 - inset) / base.height));
  const local = (event) => { const rect = box.getBoundingClientRect(); return { x: event.clientX - rect.left, y: event.clientY - rect.top }; };
  function refresh() {
    if (!enabled() || !svg || !camera || !box.clientWidth || !box.clientHeight) return;
    const scale = fitScale() * camera.zoom;
    const width = box.clientWidth / scale, height = box.clientHeight / scale;
    svg.setAttribute('viewBox', `${camera.x - width / 2} ${camera.y - height / 2} ${width} ${height}`);
    svg.style.width = `${box.clientWidth}px`;
    svg.style.height = `${box.clientHeight}px`;
    // 图纸外面的淡格子跟着图走（样式在模板的 .drawing）：一条线落在图上 5 格的整数倍上，格子小于 10 像素时改成 25 格
    let step = 5;
    while (step * scale < 10) step *= 5;
    box.style.setProperty('--gs', `${step * scale}px`);
    box.style.setProperty('--gx', `${-(camera.x - width / 2) * scale}px`);
    box.style.setProperty('--gy', `${-(camera.y - height / 2) * scale}px`);
    onZoom(Math.round(camera.zoom * 100));
  }
  function fit() {
    if (!base) return;
    inset = Math.max(0, Math.min(topInset() || 0, box.clientHeight / 2));
    camera = { x: base.x + base.width / 2, y: base.y + base.height / 2 - inset / 2 / fitScale(), zoom: 1 };
    refresh();
  }
  function zoomBy(factor, anchor = { x: box.clientWidth / 2, y: box.clientHeight / 2 }) {
    if (!camera || !enabled()) return;
    camera = zoomAround(camera, factor, anchor, box.clientWidth, box.clientHeight, fitScale());
    refresh();
  }
  function pan(dx, dy) {
    const scale = fitScale() * camera.zoom;
    camera.x -= dx / scale;
    camera.y -= dy / scale;
    refresh();
  }
  box.addEventListener('wheel', (e) => {
    if (!enabled() || !svg || !zoomable()) return; // 预览时不拦滚轮，页面照常滚动
    e.preventDefault();
    const delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? box.clientHeight : 1);
    zoomBy(Math.exp(-Math.max(-150, Math.min(150, delta)) * 0.003), local(e));
  }, { passive: false });
  box.addEventListener('pointerdown', (e) => {
    if (!enabled() || !svg || ![0, 1].includes(e.button)) return;
    if (e.pointerType === 'touch' && !zoomable()) return; // 预览时手指滑动是滚页面
    e.preventDefault();
    box.focus({ preventScroll: true });
    const point = local(e);
    // 按在工厂上（储物仓、储液罐也画成 factory）记下它的介绍，就是悬停提示 <title> 那段字
    const factory = e.target.closest('.factory')?.querySelector('title')?.textContent;
    const station = e.target.closest('[data-station]')?.dataset.station; // 按在物流站上：页面开站的简介
    const machine = e.target.closest('[data-machine]')?.dataset.machine; // 按在工厂上：页面开工厂的小窗
    const grab = !pointers.size && e.button === 0 && !!drag?.grab(e.target);
    pointers.set(e.pointerId, { ...point, start: point, moved: false, run: e.target.closest('[data-route-run]')?.dataset.routeRun, factory, station, machine, button: e.button, grab });
    if (pointers.size > 1) for (const p of pointers.values()) {
      p.moved = true;
      if (p.grab) {
        p.grab = false;
        drag.end(false);
      }
    }
    box.setPointerCapture(e.pointerId);
    box.classList.add(grab ? 'is-dragging' : 'is-panning');
  });
  box.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId);
    if (!p || !enabled() || !camera) return;
    const before = [...pointers.values()].map((q) => ({ x: q.x, y: q.y }));
    const point = local(e), dx = point.x - p.x, dy = point.y - p.y;
    Object.assign(p, point);
    if (Math.hypot(p.x - p.start.x, p.y - p.start.y) > 4) p.moved = true;
    if (pointers.size === 1) {
      if (p.moved && p.grab) {
        const scale = fitScale() * camera.zoom;
        drag.move((p.x - p.start.x) / scale, (p.y - p.start.y) / scale);
      } else if (p.moved) pan(dx, dy);
    }
    else if (pointers.size === 2) {
      const after = [...pointers.values()];
      const center = (v) => ({ x: (v[0].x + v[1].x) / 2, y: (v[0].y + v[1].y) / 2 });
      const distance = (v) => Math.hypot(v[0].x - v[1].x, v[0].y - v[1].y);
      const a = center(before), b = center(after);
      if (distance(before) > 1) zoomBy(distance(after) / distance(before), a);
      pan(b.x - a.x, b.y - a.y);
    }
  });
  function release(e, cancelled = false) {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    pointers.delete(e.pointerId);
    if (box.hasPointerCapture(e.pointerId)) box.releasePointerCapture(e.pointerId);
    if (!pointers.size) box.classList.remove('is-panning', 'is-dragging');
    if (p.grab) drag.end(!cancelled);
    if (!cancelled && !p.moved && p.button === 0) p.run ? onSelect(p.run) : p.station != null ? onStation(Number(p.station)) : p.machine ? onMachine(p.machine) : p.factory ? onFactory(p.factory) : onClear();
  }
  box.addEventListener('pointerup', (e) => release(e));
  box.addEventListener('pointercancel', (e) => release(e, true));
  box.addEventListener('keydown', (e) => {
    if (!enabled() || !svg) return;
    const run = e.target.closest('[data-route-run]')?.dataset.routeRun;
    if (run && ['Enter', ' '].includes(e.key)) { e.preventDefault(); onSelect(run); return; }
    if (['+', '=', '-', '0', 'Home', 'Escape', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) e.preventDefault();
    if (['+', '='].includes(e.key)) zoomBy(1.25);
    else if (e.key === '-') zoomBy(0.8);
    else if (['0', 'Home'].includes(e.key)) fit();
    else if (e.key === 'Escape') onClear();
    else if (e.key === 'ArrowLeft') pan(50, 0);
    else if (e.key === 'ArrowRight') pan(-50, 0);
    else if (e.key === 'ArrowUp') pan(0, 50);
    else if (e.key === 'ArrowDown') pan(0, -50);
  });
  return {
    /** keepScale：图的范围变了也照原来的比例画（换上同一张图更新过的样子时用） */
    attach(element, reset = false, keepScale = false) {
      const scale = keepScale && camera && base ? fitScale() * camera.zoom : 0;
      svg = element;
      const b = svg.viewBox.baseVal;
      base = { x: b.x, y: b.y, width: b.width, height: b.height };
      if (!camera || reset) fit();
      else {
        if (scale) camera.zoom = scale / fitScale();
        refresh();
      }
    },
    fit, zoomBy, refresh,
    /** 搜索预览临时换走图纸。取消时把原来的 SVG 接回来，沿用原取景，不能把缩放过的 viewBox 当成全图。 */
    save() {
      const old = { svg, base, camera, inset };
      return () => {
        ({ svg, base, camera, inset } = old);
        if (svg) refresh();
        else this.reset();
      };
    },
    reset() {
      camera = null;
      svg = null;
      for (const k of ['--gs', '--gx', '--gy']) box.style.removeProperty(k); // 没有图了：外面的格子回到 24 像素
    },
    /** 整张图的取景（attach 时 SVG 原来的 viewBox，缩放、平移改的不算）；没有图时 null。下载图片用 */
    fullBox: () => (svg && base ? { ...base } : null),
  };
}
