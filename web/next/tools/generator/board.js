// 画好的那张放在画布里看（用到才下，和 draw.js 一起）：拖动平移、滚轮和底栏缩放（web/src/viewer.js，同预览器），四边尺寸线、坐标、
// 底下格子、夜里星点跟着图走；点 L1–L3 看楼层（楼层图同预览器，ui/canvas.js 的 floorStack）；「供电范围」显示每座供电设施管到哪；
// 点物流站、工厂交给页面（onPick）
import { createViewer } from '../../../src/viewer.js';
import { frameSvg, framePad, PHONE_VIEW_PAD, starfield, floorStack, dimFloors, gridVars } from '../../ui/canvas.js';
import { badgeStyle } from '../../ui/lines.js';
import { blueprintScreen, phone } from '../../ui/phone.js';
import { floorSvg } from './draw.js';

const F = (n) => +Number(n).toFixed(2);
const mod = (v) => ((v % 24) + 24) % 24;
const PAD_PHONE = { view: PHONE_VIEW_PAD, floors: { ...PHONE_VIEW_PAD, t: 50, b: 250 } };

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

export function createBoard(canvas, { onPick = () => {}, onClear = () => {}, onView = () => {} } = {}) {
  const narrow = blueprintScreen();
  const box = canvas.querySelector('.gn-board'), cam = box.querySelector('.gn-cam'), over = box.querySelector('.gn-over'), lay = box.querySelector('.gn-lay'), sky = box.querySelector('.gn-bstars');
  let selected = null;
  let d = null, sheet = null, mode = 'view', floor = 0, lastW = 0, wheelZoom = false;
  let mobile = phone(), zoom = 100;
  // 页面能往下翻（往下翻那几段）：平时滚轮滚页面，双指捏、按住 ⌘ / Ctrl 滚才缩放，大图铺满时滚轮就缩放（同旧版 viewer.js 的说法）；
  // 全图单指滚页面，放大后单指拖图。点选和双指缩放一直能用
  cam.addEventListener('wheel', (e) => { wheelZoom = e.ctrlKey || e.metaKey || document.body.classList.contains('gn-big'); }, { capture: true, passive: true });
  const viewer = createViewer({
    box: cam,
    enabled: () => !!d,
    onSelect: (run) => onPick({ route: run }), onFactory: () => {},
    onStation: (k) => onPick({ station: k }),
    onMachine: (i) => onPick({ machine: Number(i) }),
    onClear: () => onClear(),
    onZoom: (n) => overlay(n),
    scrollAtFit: true,
    zoomable: () => wheelZoom || document.body.classList.contains('gn-big'),
    pad: () => phone() ? PAD_PHONE[mode] : framePad(cam, d.model.bounds, mode, narrow.matches),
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
    if (mode === 'floors') lay.innerHTML = floors();
  }).observe(cam);

  /** 夜里的星点：比画布大一圈（48），跟着图挪的时候只平移不重画（同预览器） */
  const stars = () => { sky.innerHTML = String(starfield(cam.clientWidth + 48, cam.clientHeight + 48, 0, 0)); };
  /** 图在画布上的位置：一格多少像素、外沿左上角在哪 */
  function where() {
    const vb = sheet.viewBox.baseVal, s = cam.clientWidth / vb.width, b = d.model.bounds;
    return { s, x: (b.x0 - vb.x) * s, y: (b.y0 - vb.y) * s };
  }
  /** 每次挪、缩放以后：缩放比例、四边尺寸线和坐标、底下格子和星点的位置 */
  function overlay(n) {
    zoom = n;
    const z = canvas.closest('.nx-mid')?.querySelector('.nx-zoom-v');
    if (z) z.textContent = `${n}%`;
    if (!sheet || !d) return;
    const { s, x, y } = where(), b = d.model.bounds;
    let step = 1;
    while (step * s < 6) step *= 5;
    let marks = '';
    if (selected) {
      const panel = canvas.closest('.nx-mid')?.querySelector('.gn-panel');
      const covered = panel && !panel.hidden && !narrow.matches ? panel.offsetWidth : 0;
      marks = routeMarks(d.model, selected, { s, x, y, width: cam.clientWidth - covered, height: cam.clientHeight - (mode === 'floors' ? 250 : 0) });
    }
    over.innerHTML = `<g transform="translate(${F(x)} ${F(y)})">${frameSvg(b.w, b.h, s, { label: d.size, step })}</g>${marks}`;
    gridVars(canvas, { x, y, U: s, H: b.h, step });
    sky.style.setProperty('--sx', `${F(mod(x) - 24)}px`);
    sky.style.setProperty('--sy', `${F(mod(y) - 24)}px`);
    onView();
  }
  /** 楼层图（贴着画布底）和「收起」 */
  function floors() {
    const h = cam.clientHeight;
    return `${floorStack(d.model, { w: cam.clientWidth, h, floor, floorSvg, cls: 'gn-floors' })}<button class="gn-close" type="button" data-act="floor" data-v="all" style="bottom:246px"><span class="bl">收起</span></button>`;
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
        cam.innerHTML = drawn.svg;
        sheet = cam.firstElementChild;
        stars();
        viewer.attach(sheet, true); // 藏着时（画布还没换样子）放不准，看得见时 ResizeObserver 再放一次
      } else viewer.refresh();
    },
    clear() {
      selected = null;
      d = null;
      sheet = null;
      cam.innerHTML = '';
      over.innerHTML = '';
      lay.innerHTML = '';
      viewer.reset();
    },
    /** 看哪层：'all' 总览（地面实线、高架叠在一起），1–3 看那一层（下面出楼层图） */
    floor(v) {
      if (!d) return;
      mode = v === 'all' ? 'view' : 'floors';
      floor = v === 'all' ? 0 : Number(v) - 1;
      lay.innerHTML = mode === 'floors' ? floors() : '';
      dimFloors(cam, mode === 'floors' ? floor : null); // 看某一层：主图上别的层淡下去
      viewer.fit();
    },
    /** 供电范围开 / 关 */
    cover(on) { box.classList.toggle('cover', on); },
    /** 只亮一种物品的带子和线号（点了带子；null 放开） */
    focus(item, run, n) {
      const prev = selected;
      selected = run && n ? { run, n } : null;
      if (prev || selected) viewer.refresh();
      let st = box.querySelector('style.gn-focus');
      if (item == null) return st?.remove();
      if (!st) box.append(st = Object.assign(document.createElement('style'), { className: 'gn-focus' }));
      const id = Number(item);
      st.textContent = `.gn-board .gn-body .rn:not([data-item='${id}']),.gn-board .gn-body .bul:not([data-item='${id}']),.gn-board .xm-nums .bul:not([data-item='${id}']),.gn-board .gn-body .via{opacity:.16}.gn-board .xm-run:not([data-item='${id}']){display:none}`;
    },
    /** 这张图有几层（底栏 L1–L3 哪几个能点） */
    levels: () => (d ? d.model.floors.filter((f) => f.cells.size).length : 0),
    fit: () => viewer.fit(),
    /** 整张摆着、没放大也没看单层（这时画布底下才放圣诞树） */
    plain: () => !!d && zoom === 100 && mode === 'view',
    zoomBy: (k) => viewer.zoomBy(k),
    refresh: () => viewer.refresh(),
    /** 复制图片用：图纸的 SVG 和整张图的范围（缩放、平移不算） */
    sheet: () => sheet,
    fullBox: () => viewer.fullBox(),
  };
}
