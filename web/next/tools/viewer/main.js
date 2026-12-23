// 蓝图预览器：贴蓝图（或打开文件、拖进来）→ 画出来、两栏填上数。点建筑看进出料（放大镜和小卡片），点 L1–L3 看楼层，
// 「用电分布」看哪些在用电；科技选项的小箭头、「调整」换设备等级，复制的是换好的；指到线号上说这条线运什么。
// 解开、算、画的代码（engine.js）贴了蓝图才下；页面没贴蓝图时的样子打包时已经画好（view.js）
import { wireTopbar } from '../../ui/topbar.js';
import { html, inner } from '../../ui/html.js';
import { xmasOn } from '../../ui/season.js';
import { blueprintScreen, phone } from '../../ui/phone.js';
import { createViewer } from '../../../src/viewer.js';
import { starfield, frameSvg, framePad, PHONE_VIEW_PAD, revealDetail, detailCard, cardHeight, floorStack, dimFloors, gridVars } from '../../ui/canvas.js';
import { openMenu, closeMenu } from '../../ui/menu.js';
import { outBlock, infoList, statsOf, barOf, hotOf, rawList, techList, techHead, checkHead, checksOf, msg, EMPTY, linesList } from './parts.js';
import { FAMILY, FAMILY_OF, TUNES, tunePick, tidy, sprayText, SPRAY_NOTE, sprayOf, pileOf } from './tiers.js';
import { buildingButtons, directions, nearest, corners } from './keyboard.js';
import { num } from '../../lib/format.js';
import { tracker, catchErrors } from '../../../src/telemetry.js';
import { version } from '../../../../package.json';

catchErrors('view', version); // 页面脚本出错也报（jserror，同旧版）
const events = tracker('view', version);

wireTopbar(undefined, {
  tool: 'viewer',
  // 换旧版：带上贴着的蓝图（同生成器带过来的那份，旧版预览器打开时取走）
  onOld: () => {
    try {
      if (state.text) sessionStorage.setItem('dsphc-view-bp', state.text);
      else sessionStorage.removeItem('dsphc-view-bp');
    } catch { /* 存不下：不带 */ }
  },
  onShare: (r) => { if (r === 'copied' || r === 'shared') events.send('share', { detail: 'link' }); },
});

const $ = (s, r = document) => r.querySelector(s);
const put = (k, h) => { $(`[data-slot="${k}"]`).innerHTML = inner(h); };
const F = (n) => +Number(n).toFixed(2);
const mod = (v) => ((v % 24) + 24) % 24;
const canvas = $('.vw-canvas'), cam = $('.vw-cam'), over = $('.vw-over'), lensbox = $('.vw-lensbox'), lay = $('.vw-lay'), tip = $('.vw-tip'), ta = $('.nx-bp'), file = $('.vw-file');
const side = $('.vw-side'), rmain = $('.vw-rmain');

let E = null; // engine.js，第一次要用时下
const state = { text: '', pick: {}, tune: null, orig: null, data: null, mode: 'empty', card: null, floor: 0, checked: undefined, big: false };

// ---------- 看图：拖动平移、滚轮缩放（web/src/viewer.js），四边留出尺寸线和坐标的地方；点开细节时下面再留给放大镜和小卡片 ----------
const PH = blueprintScreen();
const PAD_PHONE = { view: PHONE_VIEW_PAD, open: { ...PHONE_VIEW_PAD, b: 250 } };
let sheet = null, mobile = phone();
let buttons = new Map(), cursor = null, returnView = null, zoom = 100;
const viewer = createViewer({
  box: cam,
  enabled: () => !!state.data,
  onSelect: () => {}, onFactory: () => {},
  onStation: (k) => pick({ station: k }),
  onMachine: (i) => pick({ machine: Number(i) }),
  onClear: () => { if (state.mode === 'pick') show('view'); },
  onZoom: (n) => overlay(n),
  zoomable: () => true,
  scrollAtFit: true,
  pad: () => phone() ? PAD_PHONE[state.mode === 'view' ? 'view' : 'open'] : framePad(cam, state.data.model.bounds, state.mode, PH.matches),
});
new ResizeObserver(() => {
  if (!state.data) return;
  stars();
  const wasMobile = mobile;
  mobile = phone();
  if (wasMobile !== mobile) returnView = null;
  if (wasMobile !== mobile || (!mobile && zoom === 100)) viewer.fit();
  else viewer.refresh();
  if (state.mode !== 'view') renderLayer();
}).observe(cam);
PH.addEventListener('change', () => {
  if (PH.matches && state.big) big(false);
  // Esc 不能再恢复换栏前的取景。保留选中的建筑、楼层和设备，只按新画布重取留白。
  returnView = null;
  requestAnimationFrame(() => {
    if (!state.data) return;
    viewer.fit();
    if (state.mode !== 'view') renderLayer();
  });
});

/** 夜里的星点：比画布大一圈（48），跟着蓝图挪的时候只平移不重画 */
function stars() {
  $('.vw-starbox').innerHTML = state.data ? String(starfield(cam.clientWidth + 48, cam.clientHeight + 48, 0, 0)) : '';
}

/** 蓝图在画布上的位置：一格多少像素（s），外沿左上角在哪（x、y） */
function where() {
  const vb = sheet.viewBox.baseVal, s = cam.clientWidth / vb.width, b = state.data.model.bounds;
  return { s, x: (b.x0 - vb.x) * s, y: (b.y0 - vb.y) * s, at: ([cx, cy]) => [(cx - vb.x) * s, (cy - vb.y) * s] };
}

/** 每次挪、缩放以后：缩放比例、外面一圈尺寸线和坐标、底下格子和星点的位置、放大镜 */
function overlay(n) {
  zoom = n;
  const z = $('.nx-zoom-v');
  if (z) z.textContent = `${n}%`;
  if (!sheet || !state.data) return;
  const { s, x, y, at } = where(), m = state.data.model;
  let step = 1;
  while (step * s < 6) step *= 5;
  let out = `<g transform="translate(${F(x)} ${F(y)})">${frameSvg(m.bounds.w, m.bounds.h, s, { label: state.data.size, step })}</g>`;
  gridVars(canvas, { x, y, U: s, H: m.bounds.h, step });
  $('.vw-starbox').style.setProperty('--sx', `${F(mod(x) - 24)}px`);
  $('.vw-starbox').style.setProperty('--sy', `${F(mod(y) - 24)}px`);
  if (cursor && cursor.node === document.activeElement) out += corners(cursor, at([cursor.x, cursor.y]), s);
  over.innerHTML = out;
  paintXmas();
  if (!PH.matches && state.mode === 'pick' && state.card) lens(at(state.card.at), s);
}

/** 放大镜：原地一个圈（半径 55），左下一个大一倍的圈（2 : 1），两圈之间两条切线。大圈里是整张图的一份拷贝
 *  （<use> 引过去的那份认不出颜色变量，画成黑的），点开时放一次，之后挪、缩放只改位置 */
function lensBuild() {
  lensbox.innerHTML = `<path class="vw-tan"/><circle class="vw-lens src" r="55"/><clipPath id="vw-lclip"><circle class="clip" r="110"/></clipPath><circle class="vw-lens-fill big" r="110"/>`
    + `<g clip-path="url(#vw-lclip)"><g class="mag">${state.data.svg}</g></g><circle class="vw-lens big" r="110"/>`;
}
function lens([sx, sy], s) {
  const sr = 55, R = 110, bx = 136, by = cam.clientHeight - 130, K = 2 * s, [cx, cy] = state.card.at;
  const dx = bx - sx, dy = by - sy, D = Math.hypot(dx, dy);
  let t = '';
  if (D > R - sr) {
    const th = Math.atan2(dy, dx), al = Math.acos((sr - R) / D);
    for (const sg of [1, -1]) { const a = th + sg * al; t = `${t}M${F(sx + sr * Math.cos(a))} ${F(sy + sr * Math.sin(a))}L${F(bx + R * Math.cos(a))} ${F(by + R * Math.sin(a))}`; }
  }
  const set = (sel, o) => { for (const el of lensbox.querySelectorAll(sel)) for (const [k, v] of Object.entries(o)) el.setAttribute(k, v); };
  set('.vw-tan', { d: t });
  set('.src', { cx: F(sx), cy: F(sy) });
  set('.clip, .big', { cx: bx, cy: F(by) });
  set('.mag', { transform: `translate(${F(bx - cx * K)} ${F(by - cy * K)}) scale(${F(K)})` });
}

// 圣诞装饰（ui/xmas.js，过了季节不下）：图纸上的灯和雪在 engine.js 里跟图一起画，这里管画布底下的树和老人——没贴蓝图、整张摆着时才放
let paintXmas = () => {};
if (xmasOn()) import('../../ui/xmas.js').then(({ createScene, rectsIn, startLights }) => {
  const scene = createScene($('.nx-mid'), canvas);
  let frame = 0;
  startLights();
  paintXmas = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const show = state.mode === 'empty' || (state.mode === 'view' && zoom === 100);
      // 底下那句提示一整行宽，只避开字
      const line = document.createRange(), els = [...canvas.querySelectorAll(state.mode === 'empty' ? '[data-slot="msg"] *' : '.nx-frame'), line];
      line.selectNodeContents(canvas.querySelector('.nx-hint'));
      scene.place(rectsIn(canvas, els), show);
    });
  };
  new ResizeObserver(() => paintXmas()).observe(canvas);
  paintXmas();
});

// ---------- 三种看法：平时、点了建筑（pick）、看楼层（floors）、用电分布（power） ----------
function show(mode) {
  const back = mode === 'view' && returnView;
  if (mode !== 'pick') returnView = null;
  state.mode = mode;
  canvas.dataset.state = mode;
  paintXmas();
  if (mode !== 'pick') state.card = null;
  renderLayer();
  dimFloors(cam, mode === 'floors' ? state.floor : null); // 看某一层：主图上别的层淡下去（独立评审）
  put('bar', barOf(state.data, mode === 'floors' ? String(state.floor + 1) : 'all', mode === 'power'));
  sideFill();
  viewer.fit();
  if (back) {
    back.restore();
    // 换型号重画后，save 恢复的是旧 SVG。接回新图时保留原来的取景和比例。
    if (back.sheet !== sheet) {
      sheet.setAttribute('viewBox', fullBox());
      viewer.attach(sheet, false, true);
    }
    cursor?.node.focus({ preventScroll: true });
  }
}

/** 分屏把同一张卡片接到工具栏后面。楼层图始终贴着画布底，手机和宽屏的卡片也留在画布里。 */
function renderLayer() {
  const below = PH.matches && !phone() && (state.mode === 'pick' || state.mode === 'power');
  const host = below ? $('.nx-mid') : canvas;
  if (lay.parentElement !== host) host.append(lay);
  lay.innerHTML = layer(below);
}
function layer(below) {
  const h = cam.clientHeight, d = state.data;
  const cardY = (rows) => below ? 0 : h - 52 - cardHeight(rows.length);
  if (state.mode === 'pick' && state.card) {
    const x = PH.matches ? (phone() ? 12 : 24) : 270;
    const sub = PH.matches ? state.card.sub : state.card.lensSub ?? state.card.sub;
    return String(detailCard({ ...state.card, sub, x, y: cardY(state.card.rows) }));
  }
  if (state.mode === 'power') {
    const p = d.power;
    const rows = p.rows.slice(0, 5).map(([n, it, w]) => ['', { ...it, name: `${it.name} ×${n}` }, w]);
    return String(detailCard({ title: '用电分布', sub: '按一直在干活算', rows, foot: p.charge ? `物流站充电另算，最多 ${p.charge}` : p.rows.length > 5 ? `另有 ${p.rows.length - 5} 种` : '', x: 24, y: cardY(rows) }));
  }
  if (state.mode === 'floors') return floors(h);
  return '';
}

/** 楼层图（ui/canvas.js 的 floorStack，生成器也用）和「收起」 */
function floors(h) {
  return `${floorStack(state.data.model, { w: cam.clientWidth, h, floor: state.floor, floorSvg: E.floorSvg })}<button class="vw-close" type="button" data-act="close" style="bottom:246px"><span class="bl">收起</span></button>`;
}

async function pick(sel) {
  if (!state.data) return;
  const card = E.describe(state.data, sel);
  if (!card) return;
  state.card = { ...card, sel };
  lensBuild();
  if (state.mode === 'pick') { renderLayer(); viewer.refresh(); sideFill(); } else show('pick');
  revealDetail(canvas, lay.querySelector('.nx-card-t'));
}

// ---------- 点物流站：右栏换成这座站的设置（同生成器，样图 12 左），能改的点一下；改了重出蓝图，复制的是改好的 ----------
/** 右栏：点着一座站时是站的设置，不然是平常那几块 */
let ST = null; // ui/station.js：第一次点站才下
async function sideFill() {
  const k = state.mode === 'pick' ? state.card?.sel?.station : null, cfg = k != null ? state.data?.stationCfg?.[k] : null;
  if (cfg && !ST) {
    ST = await import('../../ui/station.js');
    if (state.mode !== 'pick' || state.card?.sel?.station !== k || state.data.stationCfg[k] !== cfg) return;
  }
  side.hidden = !cfg;
  rmain.hidden = !!cfg;
  if (!cfg) return (side.innerHTML = '');
  const { stationDetail } = ST;
  const many = state.data.stationCfg.length > 1;
  side.innerHTML = String(stationDetail(cfg, k, E.nameOf, {
    setsNote: many ? '只改这一座' : '',
    foot: '改了就写进蓝图，复制的是改好的',
    more: many ? html`<button class="vw-setall bl" type="button" data-act="st-all">所有站都这样设</button>` : '',
  }));
}
/** 第 k 座站改了几样：记进 pick.stations（同旧版 editStation），改回原样的不记 */
function editStation(k, { storage, set }) {
  const was = state.pick.stations?.[k] ?? {};
  const next = { storage: { ...was.storage }, set: { ...was.set, ...set } };
  for (const [i, x] of Object.entries(storage ?? {})) next.storage[i] = { ...next.storage[i], ...x };
  return { ...state.pick.stations, [k]: next };
}
function applyStations(stations) {
  state.tune = null;
  state.pick = tidy({ ...state.pick, stations }, state.orig);
  recompute();
}
const NEXT_ROLE = [1, 2, 0]; // 存 → 供 → 要 → 存（同旧版、生成器）
function stationEdit(t) {
  const k = state.card?.sel?.station, cfg = k != null ? state.data?.stationCfg?.[k] : null;
  if (!cfg || !ST) return;
  const act = t.dataset.act;
  const slot = (i, change) => {
    const x = { ...cfg.storage[i], ...change };
    applyStations(editStation(k, { storage: { [i]: { localRole: x.localRole, remoteRole: cfg.type === 2103 ? x.localRole : x.remoteRole, max: x.max } } }));
  };
  const setOne = (key, v) => applyStations(editStation(k, { set: { [key]: v } }));
  if (act === 'st-role') return slot(Number(t.dataset.i), { [t.dataset.k]: NEXT_ROLE[cfg.storage[t.dataset.i][t.dataset.k]] ?? 1 });
  if (act === 'st-max') {
    const i = Number(t.dataset.i), now = cfg.storage[i].max;
    return openMenu(t, { title: '这一格最多存多少', items: ST.capOptions(cfg.type, now).map((v) => ({ value: String(v), label: num(v), on: v === now })) }, (v) => slot(i, { max: Number(v) }));
  }
  if (act === 'st-flag') return setOne(t.dataset.k, !cfg.set[t.dataset.k]);
  if (act === 'st-set') {
    const d = ST.STATION_SETS.find((x) => x.k === t.dataset.k), now = cfg.set[d.k];
    const opts = [...new Set([...(Array.isArray(d.opts) ? d.opts : d.opts[cfg.type === 2103 ? 'pls' : 'ils']), now])].sort((a, b) => a - b);
    const label = (v) => (d.show && d.show(v) === '不限' ? '不限' : `${num(v, 1)} ${d.unit}`);
    return openMenu(t, { title: d.name, items: opts.map((v) => ({ value: String(v), label: label(v), on: v === now })) }, (v) => setOne(d.k, Number(v)));
  }
  if (act === 'st-all') {
    // 这座的整站设置照抄给所有站（范围不一样的项那种站不动，retier 照站的种类截）
    const set = cfg.set;
    applyStations(Object.fromEntries(state.data.stationCfg.map((_, j) => [j, editStation(j, { set })[j]])));
  }
}

// ---------- 贴蓝图、打开文件、拖进来 ----------
let typing = 0, inputId = 0;
// 输入一变就作废上一次，连等着读文件、下示例和等停笔的也算。
function nextInput() {
  clearTimeout(typing);
  return ++inputId;
}
function empty(m = EMPTY, retry = '') {
  state.text = '';
  state.data = null;
  cursor = returnView = null;
  buttons.clear();
  cam.tabIndex = 0;
  canvas.toggleAttribute('data-keys', false);
  sheet = null;
  viewer.reset();
  cam.innerHTML = '';
  over.innerHTML = '';
  canvas.dataset.state = state.mode = 'empty';
  paintXmas();
  renderLayer();
  stars();
  document.body.classList.add('vw-empty');
  sideFill();
  put('msg', msg(m, { example: m === EMPTY, retry }));
  fill();
}

async function load(raw, id = nextInput()) {
  if (id !== inputId) return;
  const text = raw.trim();
  if (!text) return empty();
  if (text === state.text) return;
  if (!E) empty(['正在打开蓝图…']);
  let orig, data;
  try {
    E ??= await import('./engine.js');
    if (id !== inputId) return;
    orig = E.originals(text);
    data = E.analyze(text, {});
  } catch (e) {
    if (id !== inputId) return;
    console.error(e);
    if (!E) return empty(['预览代码下载失败', ''], 'retry');
    return empty(E.errorOf(e));
  }
  Object.assign(state, { text, pick: {}, tune: null, orig, data, floor: 0, card: null });
  document.body.classList.remove('vw-empty');
  put('msg', '');
  draw(false);
  fill();
  show('view');
  checkLater();
}

/** 照现在选的等级重算、重画（图上照原来的大小、位置） */
function recompute() {
  try {
    state.data = E.analyze(state.text, state.pick);
  } catch (e) {
    console.error(e);
    return;
  }
  draw(true);
  fill();
  if (state.card) { state.card = { ...(E.describe(state.data, state.card.sel) ?? state.card), sel: state.card.sel }; lensBuild(); }
  renderLayer();
  sideFill();
  checkLater();
}

function fullBox() {
  const b = state.data.model.bounds;
  return `${F(b.x0)} ${F(b.y0)} ${F(b.w)} ${F(b.h)}`;
}
function draw(keep) {
  const d = state.data, index = keep ? cursor?.index : null;
  const refocus = keep && cursor && (cursor.node === document.activeElement || returnView);
  if (!keep) returnView = null;
  cam.innerHTML = `<svg class="nx-sheet" xmlns="http://www.w3.org/2000/svg" viewBox="${fullBox()}"><defs>${d.defs}</defs><g id="vw-body">${d.svg}</g>${d.xmas}</svg>`;
  sheet = cam.firstElementChild;
  buttons = buildingButtons(cam, d.model, E.nameOf);
  cursor = [...buttons.values()].find((b) => b.index === index) ?? buttons.values().next().value;
  cam.tabIndex = cursor ? -1 : 0;
  cursor?.node.setAttribute('tabindex', '0');
  canvas.toggleAttribute('data-keys', false);
  stars();
  viewer.attach(sheet, !keep, keep);
  if (refocus) cursor?.node.focus({ preventScroll: true });
}

// 视口只公开了缩放。围绕不同锚点做两次互逆缩放，合起来只平移，将离屏建筑移到中心。
// 已经放大时反过来做，避开缩放上下限。
function reveal(b) {
  const { s, at } = where(), [x, y] = at([b.x, b.y]);
  const w = cam.clientWidth, h = cam.clientHeight, dx = x - w / 2, dy = y - h / 2;
  if (Math.abs(dx) + b.w * s / 2 + 6 <= w / 2 && Math.abs(dy) + b.h * s / 2 + 6 <= h / 2) return;
  const factor = zoom > 100 ? 0.5 : 2;
  viewer.zoomBy(factor, { x: w / 2 + dx / (1 - 1 / factor), y: h / 2 + dy / (1 - 1 / factor) });
  viewer.zoomBy(1 / factor);
}
cam.addEventListener('focusin', (e) => {
  const b = buttons.get(e.target);
  if (!b) return;
  cursor?.node.setAttribute('tabindex', '-1');
  cursor = b;
  cursor.node.setAttribute('tabindex', '0');
  $('.vw-key-name').textContent = b.label;
  canvas.toggleAttribute('data-keys', true);
  if (state.mode === 'view') reveal(b);
  viewer.refresh();
});
cam.addEventListener('focusout', () => canvas.toggleAttribute('data-keys', false));

// 先于旧视口的冒泡监听接住选建筑和开关详情，普通方向键、缩放仍交给它。
cam.addEventListener('keydown', (e) => {
  if (!cursor || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
  const dir = e.shiftKey && directions[e.key];
  const close = e.key === 'Escape' && state.mode === 'pick';
  const open = (e.key === 'Enter' || e.key === ' ') && buttons.has(e.target);
  if (!dir && !open && !close) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  if (close) return show('view');
  if (dir) {
    if (state.mode !== 'view') show('view');
    const next = nearest(buttons, cursor, dir);
    (next ?? cursor).node.focus({ preventScroll: true });
  } else if (!e.repeat) {
    if (state.mode !== 'view' && state.mode !== 'pick') show('view');
    if (state.mode === 'view') returnView = { sheet, restore: viewer.save() };
    pick(cursor.sel);
  }
}, true);

/** 两栏和顶上一排 */
function fill() {
  const d = state.data;
  put('out', outBlock(d));
  put('info', infoList(d));
  put('stats', statsOf(d, d ? state.checked : undefined));
  put('hot', hotOf(d));
  put('raw', rawList(d));
  put('lines', linesList(d));
  put('techhead', techHead(d));
  put('tech', techList(d, (id) => FAMILY_OF.has(id) || id === 'spray', sprayRow()));
  put('checkhead', checkHead(d ? state.checked : null));
  put('checks', d ? checksOf(state.checked) : '');
  if (!d) put('bar', barOf(null));
}

/** 宽松检查：画完再查（大图要一秒多），查的是现在这张（换过等级的） */
let checkTimer = 0;
function checkLater() {
  clearTimeout(checkTimer);
  state.checked = undefined;
  put('stats', statsOf(state.data, undefined));
  put('checks', '');
  put('checkhead', checkHead(null));
  const cur = state.data.cur;
  checkTimer = setTimeout(() => {
    if (!state.data || cur !== state.data.cur) return;
    try {
      state.checked = E.check(cur);
    } catch {
      state.checked = null;
    }
    put('stats', statsOf(state.data, state.checked));
    put('checkhead', checkHead(state.checked));
    put('checks', checksOf(state.checked));
  }, 50);
}

ta.addEventListener('input', () => {
  const id = nextInput();
  typing = setTimeout(() => load(ta.value, id), 120);
});
async function example() {
  const id = nextInput();
  empty(['正在打开蓝图…']);
  try {
    const { EXAMPLE } = await import('./example.js');
    if (id !== inputId) return;
    ta.value = EXAMPLE;
    load(EXAMPLE, id);
  } catch {
    if (id === inputId) empty(['示例下载失败', ''], 'example');
  }
}
const FILE_MAX = 32 * 1024 * 1024;
async function openFile(f) {
  if (!f) return;
  const id = nextInput();
  if (f.size > FILE_MAX) return empty(['文件太大，读不了', '']);
  let text;
  try { text = (await f.text()).trim(); } catch {
    if (id === inputId) empty(['读不了这个文件'], 'open');
    return;
  }
  if (id !== inputId) return;
  if (!text.startsWith('BLUEPRINT:')) return empty(['这不是蓝图文件', '游戏存的蓝图是 .txt，一行 BLUEPRINT: 开头']);
  ta.value = text;
  load(text, id);
}
file.addEventListener('change', () => { openFile(file.files[0]); file.value = ''; });
const hasFiles = (e) => [...(e.dataTransfer?.types ?? [])].includes('Files');
document.addEventListener('dragover', (e) => { if (hasFiles(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
document.addEventListener('drop', (e) => { if (hasFiles(e)) { e.preventDefault(); openFile(e.dataTransfer.files[0]); } });

// ---------- 点击：左栏、画布、底栏、右栏 ----------
document.addEventListener('click', async (e) => {
  const a = e.target.closest('[data-act]');
  if (!a || a.disabled) return;
  const act = a.dataset.act;
  if (act === 'clear') { nextInput(); ta.value = ''; empty(); ta.focus(); }
  else if (act === 'open') file.click();
  else if (act === 'paste') { ta.focus(); ta.select(); } // 「贴一张新的」（独立评审）：框里的字全选上，按 Ctrl+V 就换成新的；文件照样能拖进来
  else if (act === 'example') example();
  else if (act === 'retry') load(ta.value);
  else if (act === 'close') show('view');
  else if (act === 'floor') { if (a.dataset.v === 'all') show('view'); else { state.floor = Number(a.dataset.v) - 1; show('floors'); } }
  else if (act === 'extra') {
    show(state.mode === 'power' ? 'view' : 'power');
    if (state.mode === 'power') revealDetail(canvas, lay.querySelector('.nx-card-t'));
  }
  else if (act === 'fit') viewer.fit();
  else if (act === 'zoom-in') viewer.zoomBy(1.25);
  else if (act === 'zoom-out') viewer.zoomBy(0.8);
  else if (act === 'big') big(!state.big);
  else if (act === 'copy') copy(a);
  else if (act === 'copy-image') copyImage(a);
  else if (act === 'tier') (a.dataset.name === 'spray' ? sprayMenu(a) : tierMenu(a));
  else if (act === 'side-close') show('view');
  else if (act.startsWith('st-')) stationEdit(a);
  else if (act === 'tune') tuneMenu(a);
});
addEventListener('keydown', (e) => {
  // 换型号的是整行，浏览器不会像原生按钮那样替它触发点击。
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('[role="button"][data-act="tier"]')) {
    e.preventDefault();
    e.target.click();
    return;
  }
  if (e.key !== 'Escape') return;
  if (state.big) big(false);
  else if (state.mode === 'pick' || state.mode === 'floors' || state.mode === 'power') show('view');
});

/** 大图：两栏收起来，画布铺满 */
function big(on) {
  state.big = on;
  document.body.classList.toggle('vw-big', on);
  const b = $('[data-act="big"] .bl');
  if (b) b.textContent = on ? '退出大图' : '大图';
}

/** 复制图片（独立评审）：照现在的颜色把整张平面图画成 PNG 放进剪贴板，不让写的存成文件；按钮上的字说一下 */
async function copyImage(btn) {
  if (!sheet || !state.data) return;
  const { svgPng, copyPng } = await import('../../ui/snapshot.js');
  const r = await copyPng(svgPng(sheet, { box: viewer.fullBox() }), `${(state.data.info[0]?.[1] ?? 'blueprint').replace(/[\\/:*?"<>|]/g, '')}.png`);
  const t = btn.querySelector('.bl'), was = '复制图片';
  t.textContent = r === 'copied' ? '已复制' : r === 'saved' ? '存成文件了' : '复制不了';
  setTimeout(() => { t.textContent = was; }, 1800);
}
async function copy(btn) {
  const t = state.data?.cur;
  if (!t) return;
  let ok = true;
  try { await navigator.clipboard.writeText(t); } catch {
    // 剪贴板不给：拿一个临时框复制换好型号的那份（左下框里是原来的，不能拿它；Astra 12/19）；复制不成就照实说
    const tmp = Object.assign(document.createElement('textarea'), { value: t });
    tmp.style.cssText = 'position:fixed;left:-9999px;top:0';
    document.body.append(tmp);
    tmp.select();
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    tmp.remove();
  }
  const title = btn.querySelector('.nx-hot-t');
  title.textContent = ok ? '已复制' : '复制不了';
  setTimeout(() => { title.textContent = '复制蓝图'; }, 2000);
}

// ---------- 换等级：科技选项那一行的小箭头换这一类；「调整」一次换成哪一档科技 ----------
/** 这一类现在是哪档：选过的照选的；没选过的照原样（混着几档时是 null） */
function current(k) {
  if (state.pick[k]) return state.pick[k];
  const ids = Object.keys(state.orig.counts[k] ?? {}).map(Number);
  return ids.length === 1 ? ids[0] : null;
}
function tierMenu(row) {
  const k = FAMILY_OF.get(Number(row.dataset.name));
  if (!k) return;
  const now = current(k), f = FAMILY[k], blocks = state.orig.blocks;
  // 混着用几档（比如分拣器普通 9、极速 1、集装 98）：最上面一项「原样」，不换型号（独立评审）
  const had = Object.entries(state.orig.counts[k] ?? {});
  const mixed = had.length > 1 ? [{ value: 'orig', label: '原样', note: had.map(([id, n]) => `${f.label[id] ?? id} ${n}`).join(' · '), on: !state.pick[k] }] : [];
  const items = [...mixed, ...Object.keys(f.label).map(Number).map((id) => ({ value: id, label: f.label[id], note: k === 'station' && blocks[id] ? '换不了' : f.note[id], on: id === now, disabled: k === 'station' && !!blocks[id] }))];
  // 物流站那个菜单另带一组：出货叠几层（同旧版，同一个菜单里，不做二级）
  if (k === 'station' && Object.keys(state.orig.piles).length) {
    const was = pileOf(state.orig.piles), shown = state.pick.pile ?? (was || null);
    items.push({ group: '出货叠几层' });
    if (was == null) items.push({ value: 'pile:', label: '原样', note: '几座站叠的不一样', on: !state.pick.pile });
    for (const n of [1, 2, 3, 4]) items.push({ value: `pile:${n}`, label: `叠 ${n} 层`, on: shown === n });
  }
  openMenu(row, { title: `换成哪种${f.name}`, items }, (v) => {
    state.tune = null;
    if (String(v).startsWith('pile:')) {
      const n = Number(String(v).slice(5));
      state.pick = tidy(n ? { ...state.pick, pile: n } : (({ pile, ...rest }) => rest)(state.pick), state.orig);
    } else if (v === 'orig') state.pick = tidy((({ [k]: _, ...rest }) => rest)(state.pick), state.orig);
    else state.pick = tidy({ ...state.pick, [k]: Number(v) }, state.orig);
    recompute();
  });
}
/** 增产剂那一行（图里有喷涂机才有）：现在是几级、增产还是加速 */
function sprayRow() {
  if (!state.data || !state.orig?.sprays) return [];
  const now = state.pick.spray ?? sprayOf(state.orig.sprays);
  return [[{ ...E.ref(now ? 1140 + now.level : 1143), name: '增产剂', key: 'spray' }, sprayText(now)]];
}
function sprayMenu(row) {
  const orig = sprayOf(state.orig.sprays), now = state.pick.spray ?? orig;
  const items = orig ? [] : [{ value: 'orig', label: '原样', note: '图里看不出几级、或几种混着', on: !state.pick.spray }];
  for (const mode of ['speed', 'extra']) {
    items.push({ group: mode === 'speed' ? '加速：设备做得更快' : '增产：同样原料多出产物' });
    for (const level of [1, 2, 3]) items.push({ value: `${level}|${mode}`, label: sprayText({ level, mode }), note: SPRAY_NOTE[mode][level], on: !!now && now.level === level && now.mode === mode });
  }
  openMenu(row, { title: '换成哪种增产剂', items }, (v) => {
    state.tune = null;
    if (v === 'orig') { const { spray, ...rest } = state.pick; state.pick = rest; }
    else { const [level, mode] = String(v).split('|'); state.pick = tidy({ ...state.pick, spray: { level: Number(level), mode } }, state.orig); }
    recompute();
  });
}
function tuneMenu(btn) {
  openMenu(btn, { title: '一次换成哪一档科技', items: [{ value: 'orig', label: '原样', note: '蓝图里的样子', on: !Object.keys(state.pick).length }, ...TUNES.map(([v, label, note]) => ({ value: v, label, note, on: state.tune === v }))] }, (v) => {
    state.tune = v === 'orig' ? null : v;
    state.pick = v === 'orig' ? {} : tunePick(v, state.pick, state.orig);
    recompute();
  });
}

// ---------- 指到线号上：说这条线运什么 ----------
cam.addEventListener('pointerover', (e) => {
  const b = e.target.closest('.bul');
  if (!b || !E) return;
  const r = b.getBoundingClientRect(), c = canvas.getBoundingClientRect();
  tip.textContent = `${b.dataset.n} 号线：${E.nameOf(b.dataset.item)}`;
  tip.style.left = `${F(r.right - c.left + 6)}px`;
  tip.style.top = `${F(r.top - c.top + r.height / 2)}px`;
  tip.hidden = false;
});
cam.addEventListener('pointerout', (e) => { if (e.target.closest('.bul')) tip.hidden = true; });
cam.addEventListener('pointerdown', () => { tip.hidden = true; closeMenu(); });

// 从生成器顶栏「蓝图预览器」过来的：带着那边那张蓝图（生成器放在 sessionStorage 的 dsphc-view-bp，取了就删；同旧版，旧版生成器带来的也认）
try {
  const carried = sessionStorage.getItem('dsphc-view-bp');
  if (carried) {
    sessionStorage.removeItem('dsphc-view-bp');
    ta.value = carried;
  }
} catch { /* 浏览器不让读：照常 */ }
// 浏览器记着上次框里的字（返回、刷新）：照样画出来
if (ta.value.trim()) load(ta.value);
