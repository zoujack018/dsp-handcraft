// 画好的那张放在画布里看（用到才下，和 draw.js 一起）：拖动平移、滚轮和底栏缩放（web/src/viewer.js，同预览器），四边尺寸线、坐标、
// 底下格子、夜里星点跟着图走；点右栏的楼层看那一层（别的层淡下去）；「供电范围」显示每座供电设施管到哪；
// 点物流站、工厂交给页面（onPick）。几万个建筑的大图（draw.js 的 drawBig）交给 big-sheet.js 的 mountSheet：拖动只挪画好的那张、
// 放大才逐个画（viewer.js 的 glide），看层换它的 setLevel，不出楼层图
import { createViewer } from '../../../src/viewer.js';
import { frameSvg, oldFrameReach, framePad, PHONE_VIEW_PAD, starfield, dimFloors, gridVars } from '../../ui/canvas.js';
import { cellMost } from '../../ui/sheet.js';
import { badgeStyle } from '../../ui/lines.js';
import { wheelArea } from '../../ui/wheel.js';
import { blueprintScreen, phone } from '../../ui/phone.js';

const F = (n) => +Number(n).toFixed(2);
const mod = (v) => ((v % 24) + 24) % 24;
const PAD_PHONE = { view: PHONE_VIEW_PAD, floors: { ...PHONE_VIEW_PAD, t: 50, b: 250 } };
/** 宽屏整张看时的留白（样图 v4 的 centerSheet）：图连外圈尺寸线四边再空 14，尽量占满（用户 12/25「尽量非常非常满」；以前 60），上下放在正中。
 *  尺寸线照旧版按格画、跟着缩放（canvas.js 的 oldFrame），伸出多远也按格：先估出全图时一格多大，再折成像素。
 *  foot：底下牌子占多高，平常的空处放得下就不动图，放不下图才往上让、缩一点。
 *  小图不撑满（同日「小的线……搞一个上限」）：一格最多是画布高的 1/22，多出来的地方四边匀开 */
const M = 14;
export const padWide = ({ clientWidth: W, clientHeight: H }, { w, h }, foot = 0) => {
  const e = oldFrameReach(w, h), nw = w + e.l + e.r, nh = h + e.t + e.b;
  const most = cellMost(H), size = (tall) => Math.max(0, Math.min((W - 2 * M) / nw, (tall - 2 * M) / nh, most));
  const free = (H - nh * size(H)) / 2 < foot; // 下面的空处不够放牌子
  const tall = free ? H - foot + M : H, U = size(tall);
  const x = Math.max(M, (W - nw * U) / 2), y = Math.max(M, (tall - nh * U) / 2);
  return { l: x + e.l * U, r: x + e.r * U, t: y + e.t * U, b: H - y - nh * U + e.b * U };
};

/** 窄屏、手机的留白 p 照旧；底下有牌子、空处又放不下时，图往上让、缩一点（图下面那排刻度数也不压） */
export const padFoot = (p, { clientWidth: W, clientHeight: H }, { w, h }, foot = 0) => {
  const across = (W - p.l - p.r) / w, tick = oldFrameReach(w, h).b;
  const U = Math.min(across, (H - p.t - p.b) / h), free = p.b + (H - p.t - p.b - h * U) / 2;
  if (!foot || free >= foot + tick * U) return p;
  return { ...p, b: foot + tick * Math.min(across, (H - p.t - foot) / (h + tick)) };
};

// 线号画在尺寸线那层，用屏幕像素量间距。只挪号码，屏外或被详情遮住的端点不画。
export function routeMarks(model, { run, n }, { s, x, y, width, height }) {
  const cells = model.routes[Number(run.split(':')[0])]?.cells;
  if (!n || !cells?.length) return '';
  const b = model.bounds;
  const point = ([cx, cy]) => [x + (cx - b.x0) * s, y + (cy - b.y0) * s];
  const ends = [point(cells[0]), point(cells.at(-1))];
  const nearby = ends.concat(model.ends.map((e) => point(e.cell)));
  const right = Math.min(width, x + b.w * s), bottom = Math.min(height, y + b.h * s);
  const placed = [];
  let svg = '';
  for (const [ax, ay] of ends) {
    if (ax < 0 || ax >= width || ay < 0 || ay >= height) continue;
    // 先试原地，再从近到远找空处。原有小号的半径约半格，两个大号之间留一道纸色。
    const free = (u, v) => u >= Math.max(0, x) + 16 && u <= right - 16 && v >= Math.max(0, y) + 16 && v <= bottom - 16
      && placed.every(([a, b]) => Math.hypot(u - a, v - b) >= 32)
      && nearby.every(([a, b]) => (u === a && v === b && u === ax && v === ay) || Math.hypot(u - a, v - b) >= 16 + 0.47 * s);
    let pos = null;
    for (const r of [0, 24, 32, 40, 50, 60]) {
      for (let i = 0; i < (r ? 16 : 1); i++) {
        const t = i * Math.PI / 8, u = ax + r * Math.cos(t), v = ay + r * Math.sin(t);
        if (free(u, v)) { pos = [u, v]; break; }
      }
      if (pos) break;
    }
    if (!pos) continue;
    placed.push(pos);
    const [u, v] = pos.map(F);
    const line = `M${F(ax)} ${F(ay)}L${u} ${v}`;
    const leader = u === F(ax) && v === F(ay) ? ''
      : `<circle class="gn-origin" cx="${F(ax)}" cy="${F(ay)}" r="${F(0.47 * s)}"/><path d="${line}"/><path d="${line}"/><circle cx="${F(ax)}" cy="${F(ay)}" r="3"/>`;
    svg += `<g class="gn-end" style="${badgeStyle(n)}">${leader}<g transform="translate(${u} ${v})"><circle r="16"/><circle r="14"/><text class="num" y="6.4">${n}</text></g></g>`;
  }
  return svg;
}

export function createBoard(canvas, { onPick = () => {}, onClear = () => {} } = {}) {
  const narrow = blueprintScreen();
  const box = canvas.querySelector('.gn-board'), cam = box.querySelector('.gn-cam'), over = box.querySelector('.gn-over'), lay = box.querySelector('.gn-lay'), sky = box.querySelector('.gn-bstars');
  /** 底下那条牌子（parts.js 的 noteCard）从画布底往上占多高；没有是 0 */
  const foot = () => { const n = canvas.querySelector('.gn-notice'); return n?.offsetHeight ? n.offsetHeight + 28 : 0; };
  let selected = null;
  let d = null, sheet = null, mount = null, mode = 'view', floor = 0, lastW = 0;
  let mobile = phone(), zoom = 100;
  // 滚轮平常滚页面，点过画布才缩放；大图铺满时没有页面可滚，直接缩放。
  // 触屏：全图单指滚页面，放大后单指拖图。点选和双指缩放一直能用
  const surface = cam.querySelector?.('.nx-pan'), paper = surface ?? cam;
  const zooming = wheelArea(cam, () => document.body.classList.contains('gn-big'));
  const viewer = createViewer({
    box: cam,
    enabled: () => !!d,
    onSelect: (run) => onPick({ route: run }), onFactory: () => {},
    onStation: (k) => onPick({ station: k }),
    onMachine: (i) => onPick({ machine: Number(i) }),
    onClear: () => onClear(),
    onZoom: overlay,
    scrollAtFit: true,
    externalGrid: true,
    surface,
    zoomable: zooming,
    pad: () => mode === 'view' && !narrow.matches ? padWide(cam, d.model.bounds, foot()) : padFoot(phone() ? PAD_PHONE[mode] : framePad(cam, d.model.bounds, mode, narrow.matches), cam, d.model.bounds, foot()),
  });
  new ResizeObserver(() => {
    const w = cam.clientWidth, was = lastW;
    lastW = w;
    if (!d || !w) return;
    stars();
    const wasMobile = mobile;
    mobile = phone();
    if (!was || wasMobile !== mobile || (!mobile && zoom === 100)) viewer.fit(); // 换到手机或全图换高宽后重新算留白
    else viewer.refresh();
  }).observe(cam);

  /** 夜里的星点：比画布大一圈（48），跟着图挪的时候只平移不重画（同预览器） */
  const stars = () => { sky.innerHTML = String(starfield(cam.clientWidth + 48, cam.clientHeight + 48, 0, 0)); };
  /** 每次挪、缩放以后：缩放比例、四边尺寸线和坐标、底下格子和星点的位置 */
  function overlay(n, view) {
    zoom = n;
    const z = canvas.closest('.nx-mid')?.querySelector('.nx-zoom-v');
    if (z && z.textContent !== `${n}%`) z.textContent = `${n}%`;
    if (!sheet || !d) return;
    const { s } = view, b = d.model.bounds;
    const x = (b.x0 - view.x) * s, y = (b.y0 - view.y) * s;
    let step = 1;
    while (step * s < 6) step *= 5;
    let marks = '';
    if (selected) {
      const panel = canvas.closest('.nx-mid')?.querySelector('.gn-panel');
      const covered = panel && !panel.hidden && !narrow.matches && !canvas.closest('.gn-railed') ? panel.offsetWidth : 0; // 有右栏时细节盖在右栏上，不挡图
      marks = routeMarks(d.model, selected, { s, x, y, width: cam.clientWidth - covered, height: cam.clientHeight });
    }
    over.innerHTML = `<g transform="translate(${F(x)} ${F(y)})">${frameSvg(b.w, b.h, s, { label: d.size, step, old: true, gaps: d.gaps })}</g>${marks}`;
    gridVars(sky, { x, y, U: s, H: b.h });
    sky.style.setProperty('--sx', `${F(mod(x) - 24)}px`);
    sky.style.setProperty('--sy', `${F(mod(y) - 24)}px`);
  }

  return {
    /** 换上一张新画的（drawResult 的结果）：照整张放进画布；keep：同一张换了样子（报错 ↔ 画好）时照原来的取景 */
    show(drawn, { keep = false } = {}) {
      const same = keep && d && d.svg === drawn.svg;
      d = drawn;
      if (!same) {
        selected = null;
        mode = 'view';
        lay.innerHTML = '';
        paper.innerHTML = drawn.svg;
        sheet = paper.firstElementChild;
        mount = drawn.big ? drawn.big.mount(sheet) : drawn.whole?.(sheet) ?? null;
        stars();
        viewer.attach(sheet, true, false, mount); // 藏着时（画布还没换样子）放不准，看得见时 ResizeObserver 再放一次
      } else viewer.refresh();
    },
    clear() {
      selected = null;
      d = null;
      sheet = null;
      mount = null;
      paper.innerHTML = '';
      over.innerHTML = '';
      lay.innerHTML = '';
      viewer.reset();
    },
    /** 看哪层：'all' 总览（地面实线、高架叠在一起），别的是层高 + 1，看那一层（下面出楼层图） */
    floor(v, fit = true) {
      if (!d) return;
      if (mount?.setLevel) { // 大图：只换带子那层（看高架时机器变淡），不出楼层图
        mount.setLevel(v === 'all' ? 'all' : Number(v) - 1);
        return viewer.refresh();
      }
      floor = v === 'all' ? 0 : Number(v) - 1;
      dimFloors(cam, v === 'all' ? null : floor); // 看某一层：主图上别的层淡下去（楼层小图在右栏，画布底下不再出楼层图，用户 12/25）
      if (fit) viewer.fit();
    },
    /** 供电范围开 / 关 */
    cover(on) { box.classList.toggle('cover', on); },
    /** 点了带子：只亮这一条和它的线号，别的淡下去；null 放开。大图里同一种物品的带子并成一笔画，分不出哪条，亮这种物品的 */
    focus(item, run, n) {
      const prev = selected;
      selected = run && n ? { run, n } : null;
      if (prev || selected) viewer.refresh();
      let st = box.querySelector('style.gn-focus');
      if (item == null) return st?.remove();
      if (!st) box.append(st = Object.assign(document.createElement('style'), { className: 'gn-focus' }));
      const id = Number(item), k = Number(String(run).split(':')[0]);
      const one = mount || !Number.isInteger(k) ? '' : `,.gn-board .gn-body .rn:not([data-route-run^='${k}:']),.gn-board .gn-body .bul:not([data-route='${k}'])`;
      st.textContent = `.gn-board .gn-body .rn:not([data-item='${id}']),.gn-board .gn-body .bul:not([data-item='${id}']),.gn-board .gn-body .port:not([data-item='${id}']),.gn-board .gn-body .via${one}{opacity:.16}`;
    },
    /** 有带子的那几层的层高，低到高（底栏出哪几个按钮） */
    levels: () => (d ? d.model.floors.filter((f) => f.cells.size).map((f) => f.z) : []),
    fit: () => viewer.fit(),
    zoomBy: (k) => viewer.zoomBy(k),
    refresh: () => viewer.refresh(),
    /** 复制图片用：图纸的 SVG 和整张图的范围（缩放、平移不算） */
    sheet: () => sheet,
    /** 大图复制图片前：临时只显示整张看的那一档（带字），回一个还原的函数；平常的图什么都不做 */
    whole() {
      if (mount?.whole) return mount.whole();
      const far = mount && sheet.querySelector('.bs-far'), near = far && sheet.querySelector('.bs-near');
      if (!near) return () => {};
      const was = [far.style.display, near.style.display, far.classList.contains('bs-tiny')];
      far.style.display = '';
      near.style.display = 'none';
      far.classList.remove('bs-tiny');
      return () => {
        far.style.display = was[0];
        near.style.display = was[1];
        far.classList.toggle('bs-tiny', was[2]);
      };
    },
    fullBox: () => viewer.fullBox(),
  };
}
