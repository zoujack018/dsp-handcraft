// SVG 视口：坐标保持原样，仅改变观察范围；触控与鼠标共用相机。
// 平时（预览）滚轮和触屏都交给页面滚动（不然往下滑页面时图会跟着放大），
// 只有「大图」铺满时滚轮、双指才缩放；按钮、键盘缩放和鼠标拖动平移任何时候都能用。
// drag：图上能整块拖的东西（无带蓝图的带子区）。grab(按下的元素) 说按在上面了没有，按住拖时 move(dx, dy) 给离按下时挪了多少（图上的单位），
// 松开 end(true)，两指、取消时 end(false)
export function zoomAround(camera, factor, anchor, width, height, fitScale, most = 24) {
  const next = Math.min(most, Math.max(0.35, camera.zoom * factor));
  const before = fitScale * camera.zoom, after = fitScale * next;
  return {
    x: camera.x + (anchor.x - width / 2) * (1 / before - 1 / after),
    y: camera.y + (anchor.y - height / 2) * (1 / before - 1 / after),
    zoom: next,
  };
}

/** 大图停下多少毫秒以后按新的大小重铺 */
const SETTLE = 160;
const SHARPEN = 80; // 新版只在连续缩放时沿用上次画好的图
const MAX_STRETCH = 1.55;
const VECTOR_UNIT = 4; // 整张矢量图的排版基准，每格 4 个 CSS 像素，实际倍率由外层变换决定

// topInset()：图纸上沿浮着的条有多高（像素），「全图」时让出来，在下面那块里居中；按适配那一刻的高度记住，之后拖动、缩放照它算
// pad()：适配时四边各留多少像素 { l, r, t, b }（新版预览器：左右放尺寸线和坐标，点开建筑时下面留给小卡片）；不给就四边 18，同原来
// externalGrid：调用方画格子。surface：新版画布里只包住 SVG 的一层，平移和缩放放在这一层。
// onZoom 的第二个参数是实际画出的取景左上角和每格的像素数，已算上平移时的像素对齐。
// scrollAtFit：新版生成器的触屏一直能点、能捏，只有放大后单指才拖图；旧版仍跟着 zoomable。
export function createViewer({ box, enabled, onSelect, onFactory, onStation = () => {}, onMachine = () => {}, onClear, onZoom, zoomable = () => true, scrollAtFit = false, drag = null, topInset = () => 0, pad = null, externalGrid = false, surface = null }) {
  let svg = null, base = null, camera = null, inset = 0, gap = { l: 18, r: 18, t: 18, b: 18 };
  let big = null; // 上万个建筑的大图（big-sheet.js 的 mountSheet）：每次挪动告诉它取景框，挪动攒到下一帧一起画
  // 新版用独立的 HTML 层平移。直接变换 SVG 会让浏览器反复排版文字和组合图层。
  const stage = () => surface ?? svg;
  let frame = 0;
  // 旧版只缓存远景，新版连近景也复用。拖动只挪这一张，必要时按新的取景重铺。
  let laid = null; // 铺着的那张：图上哪一片 { x, y, width, height }，scale 铺的时候每格几像素
  let settling = 0;
  let moved = 0; // 超大图上一帧每格几像素：没变就是在拖
  const pointers = new Map();
  const scrollPage = () => scrollAtFit && camera.zoom <= 1;
  const fitScale = () => Math.max(0.01, Math.min((box.clientWidth - gap.l - gap.r) / base.width, (box.clientHeight - gap.t - gap.b - inset) / base.height));
  const local = (event) => { const rect = box.getBoundingClientRect(); return { x: event.clientX - rect.left, y: event.clientY - rect.top }; };
  function refresh() {
    if (!big) return paint();
    // 一帧里滚轮、拖动会来好几下，大图每下都重画就跟不上手：只在下一帧画一次最后的样子
    frame ||= requestAnimationFrame(() => {
      frame = 0;
      paint();
    });
  }
  function lift() {
    clearTimeout(settling);
    settling = 0;
    laid = null;
  }
  /** 在取景框外面多铺一圈，拖一点不缺边。图外面没有东西的不铺。 */
  function lay(view, scale) {
    lift();
    const detail = scale >= big.near;
    const margin = detail ? 0.25 : 0.5; // 细节要逐块补，额外铺四分之一屏，控制节点数
    const span = (from, size, low, most) => {
      const a = Math.max(low, from - size * margin), b = Math.min(low + most, from + size * (1 + margin));
      return b > a ? [a, b - a] : [from, size]; // 图整个拖到框外面了
    };
    const [x, width] = span(view.x, view.width, base.x, base.width);
    const [y, height] = span(view.y, view.height, base.y, base.height);
    laid = { x, y, width, height, scale };
    svg.setAttribute('viewBox', `${x} ${y} ${width} ${height}`);
    Object.assign(svg.style, { width: `${width * scale}px`, height: `${height * scale}px` });
    if (!surface) Object.assign(svg.style, { transformOrigin: '0 0', willChange: 'transform' });
    big.onView(detail ? laid : view, scale);
  }
  // 新版超大图始终显示同一份矢量线稿。按固定大小排版，避免反复修改 viewBox 触发全图文字重排。
  // 图纸的坐标仍用格，只有外层做缩放。每一帧都按实际取景更新点击区域。
  function vectorView(view, scale) {
    if (!laid) {
      laid = { ...base, scale: VECTOR_UNIT };
      Object.assign(svg.style, { width: `${base.width * laid.scale}px`, height: `${base.height * laid.scale}px` });
    }
    big.onView(view, scale);
    return moveSheet(view, scale);
  }
  function glide(view, scale) {
    if (!laid) lay(view, scale);
    const short = (from, size, a, len, low, most) => Math.max(from, low) < a - 1e-6 || Math.min(from + size, low + most) > a + len + 1e-6;
    const bare = short(view.x, view.width, laid.x, laid.width, base.x, base.width) || short(view.y, view.height, laid.y, laid.height, base.y, base.height);
    // 新版：跨过细节门槛、拖出缓冲区或放大过多，不能继续拉伸旧图等手停。
    if (surface && (bare || (scale >= big.near) !== (laid.scale >= big.near)
      || scale >= laid.scale * MAX_STRETCH || laid.scale >= scale * MAX_STRETCH)) {
      lay(view, scale);
    } else if (bare || scale !== laid.scale) {
      if (!bare) { // 边上没缺：等手停了再铺。缺了边就不等，手不停也到点补上
        clearTimeout(settling);
        settling = 0;
      }
      settling ||= setTimeout(() => {
        lift();
        paint();
      }, surface ? SHARPEN : SETTLE);
    }
    return moveSheet(view, scale);
  }
  function moveSheet(view, scale) {
    // 没在缩放时挪到物理像素上，避免整张图因为亚像素平移而模糊。
    const dpr = surface ? globalThis.devicePixelRatio || 1 : 1;
    const at = (v) => (!big.vector && scale === laid.scale ? Math.round(v * dpr) / dpr : v);
    const tx = at((laid.x - view.x) * scale), ty = at((laid.y - view.y) * scale);
    // 只拖不缩放时挪画好的那一张。不这样，集成显卡放大两万多个建筑的图，每拖一下都要重画整张（Windows 实测约 100 毫秒）。
    // 缩放时放开：单放一张的图不会按新的倍率重画，一直占着会糊。
    if (big.vector) {
      const hold = scale === moved ? 'transform' : '';
      if (stage().style.willChange !== hold) stage().style.willChange = hold;
      moved = scale;
    }
    stage().style.transform = `translate(${tx}px, ${ty}px) scale(${scale / laid.scale})`;
    return { s: scale, x: laid.x - tx / scale, y: laid.y - ty / scale };
  }
  function paint() {
    if (!enabled() || !svg || !camera || !box.clientWidth || !box.clientHeight) return;
    const scale = fitScale() * camera.zoom;
    const width = box.clientWidth / scale, height = box.clientHeight / scale;
    const view = { x: camera.x - width / 2, y: camera.y - height / 2, width, height };
    let position;
    if (surface && big?.vector) position = vectorView(view, scale);
    else if (big && (surface || scale < big.near)) position = glide(view, scale);
    else {
      svg.setAttribute('viewBox', `${view.x} ${view.y} ${width} ${height}`);
      svg.style.width = `${box.clientWidth}px`;
      svg.style.height = `${box.clientHeight}px`;
      lift();
      if (stage().style.transform) stage().style.transform = stage().style.willChange = '';
      big?.onView(view, scale);
    }
    // 新版有独立的背景层。这里的变量只有旧版在用，写在图纸的祖先上会让整棵 SVG 重算样式。
    if (!externalGrid) {
      // 图纸外面的淡格子跟着图走（样式在模板的 .drawing）：一条线落在图上 5 格的整数倍上，格子小于 10 像素时改成 25 格
      let step = 5;
      while (step * scale < 10) step *= 5;
      box.style.setProperty('--gs', `${step * scale}px`);
      box.style.setProperty('--gx', `${-(camera.x - width / 2) * scale}px`);
      box.style.setProperty('--gy', `${-(camera.y - height / 2) * scale}px`);
    }
    // 浏览器在落指时就决定能不能滚页面，不能等到拖动时再改。
    // 无触屏的桌面不用切换手势。第一次越过全图比例时切换会触发整棵 SVG 重算样式。
    if (scrollAtFit && (!surface || globalThis.navigator?.maxTouchPoints !== 0)) box.style.touchAction = scrollPage() ? 'pan-y' : 'none';
    onZoom(Math.round(camera.zoom * 100), position ?? { s: scale, x: view.x, y: view.y });
  }
  function fit() {
    if (!base) return;
    lift(); // 整张要现铺，不然只有放大时铺的那一片
    inset = Math.max(0, Math.min(topInset() || 0, box.clientHeight / 2));
    gap = { l: 18, r: 18, t: 18, b: 18, ...(pad?.() ?? {}) }; // 按适配那一刻记住，之后拖动、缩放照它算
    const s = fitScale();
    camera = { x: base.x + base.width / 2 - (gap.l - gap.r) / 2 / s, y: base.y + base.height / 2 - (inset + gap.t - gap.b) / 2 / s, zoom: 1 };
    refresh();
  }
  function zoomBy(factor, anchor = { x: box.clientWidth / 2, y: box.clientHeight / 2 }) {
    if (!camera || !enabled()) return;
    camera = zoomAround(camera, factor, anchor, box.clientWidth, box.clientHeight, fitScale(), big ? Math.max(24, big.maxScale / fitScale()) : 24);
    refresh();
  }
  function pan(dx, dy) {
    const scale = fitScale() * camera.zoom;
    camera.x -= dx / scale;
    camera.y -= dy / scale;
    refresh();
  }
  box.addEventListener('wheel', (e) => {
    if (!enabled() || !svg || !zoomable(e)) return; // 预览时不拦滚轮，页面照常滚动
    e.preventDefault();
    const delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? box.clientHeight : 1);
    zoomBy(Math.exp(-Math.max(-150, Math.min(150, delta)) * 0.003), local(e));
  }, { passive: false });
  if (scrollAtFit) box.addEventListener('touchstart', (e) => {
    // 第二指落下后让图纸接管，免得竖着捏被当成滚页面。
    if (enabled() && svg && e.touches.length > 1 && e.cancelable) e.preventDefault();
  }, { passive: false });
  box.addEventListener('pointerdown', (e) => {
    if (!enabled() || !svg || ![0, 1].includes(e.button)) return;
    const touch = e.pointerType === 'touch';
    if (touch && !scrollAtFit && !zoomable()) return;
    if (!touch || !scrollPage()) e.preventDefault();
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
      if (e.pointerType === 'touch' && scrollPage()) return;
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
    /** keepScale：图的范围变了也照原来的比例画（换上同一张图更新过的样子时用）；sheet：大图才给，big-sheet.js 的 mountSheet */
    attach(element, reset = false, keepScale = false, sheet = null) {
      const scale = keepScale && camera && base ? fitScale() * camera.zoom : 0;
      lift();
      svg = element;
      big = sheet;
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
      const old = { svg, base, camera, inset, big };
      return () => {
        lift();
        ({ svg, base, camera, inset, big } = old);
        if (svg) refresh();
        else this.reset();
      };
    },
    reset() {
      lift();
      if (surface) surface.style.transform = surface.style.willChange = '';
      camera = null;
      svg = null;
      big = null;
      if (scrollAtFit) box.style.removeProperty('touch-action');
      for (const k of ['--gs', '--gx', '--gy']) box.style.removeProperty(k); // 没有图了：外面的格子回到 24 像素
    },
    /** 整张图的取景（attach 时 SVG 原来的 viewBox，缩放、平移改的不算）；没有图时 null。下载图片用 */
    fullBox: () => (svg && base ? { ...base } : null),
  };
}
