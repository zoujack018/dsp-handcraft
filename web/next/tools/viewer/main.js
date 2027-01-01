// 蓝图预览器：贴蓝图（或打开文件、拖进来）→ 画出来、两栏填上数。点建筑看进出料（放大镜和小卡片），点 L1–L3 看那一层（别的层淡下去）；
// 科技选项的小箭头、「调整」换设备等级，复制的是换好的；指到线号上说这条线运什么。
// 用户 12/25：看单层时图下面的楼层叠图、「用电分布」那张卡和底栏那一项都删了（没用、做得不好）
// 解开、算、画的代码（engine.js）贴了蓝图才下；页面没贴蓝图时的样子打包时已经画好（view.js）
import { wireTopbar } from '../../ui/topbar.js';
import { picsReady } from '../../ui/icon.js';
import { html, inner } from '../../ui/html.js';
import { xmasOn } from '../../ui/season.js';
import { blueprintScreen, phone } from '../../ui/phone.js';
import { createViewer } from '../../../src/viewer.js';
import { frameSvg, framePad, PHONE_VIEW_PAD, revealDetail, detailCard, cardHeight, dimFloors, gridVars } from '../../ui/canvas.js';
import { openMenu, closeMenu } from '../../ui/menu.js';
import { wheelArea } from '../../ui/wheel.js';
import { outBlock, infoList, statsOf, barOf, hotOf, rawList, techList, techHead, checkHead, checksOf, msg, EMPTY, linesList } from './parts.js';
import { FAMILY, FAMILY_OF, TUNES, tunePick, tidy, sprayText, SPRAY_NOTE, sprayOf, pileOf } from './tiers.js';
import { buildingButtons, directions, nearest, corners } from './keyboard.js';
import { placeOf } from './place.js';
import { errorOf } from './errors.js';
import { num } from '../../lib/format.js';
import { DSQ } from '../../lib/links.js';
import { catchErrors, trackOpen } from '../../../src/telemetry.js';
import { version } from '../../../../package.json';

catchErrors('view', version); // 页面脚本出错也报（jserror，同旧版）
trackOpen('view', version, { sheet: () => document.querySelector('.vw-canvas') }); // 打开了记一条
const TOO_BIG = 'too-big'; // 带不过来的蓝图只留这个记号（旧版 app.js、viewer-app.js 同一个）

wireTopbar(undefined, {
  tool: 'viewer',
  // 换旧版：带上贴着的蓝图（同生成器带过来的那份，旧版预览器打开时取走）；存不下只留个记号，旧版说「蓝图太大，带不过来」
  onOld: () => {
    try {
      if (state.text && !state.ball) sessionStorage.setItem('dsphc-view-bp', state.text);
      else sessionStorage.removeItem('dsphc-view-bp');
    } catch {
      try { sessionStorage.setItem('dsphc-view-bp', TOO_BIG); } catch { /* 浏览器不让存：不带 */ }
    }
  },
});

const $ = (s, r = document) => r.querySelector(s);
const put = (k, h) => { $(`[data-slot="${k}"]`).innerHTML = inner(h); };
/** 底栏整条换掉时，大图那个键照现在写 */
const bigWord = () => { const b = $('[data-act="big"] .bl'); if (b) b.textContent = state.big ? '退出大图' : '大图'; };
const putBar = (h) => { put('bar', h); bigWord(); };
const F = (n) => +Number(n).toFixed(2);
const canvas = $('.vw-canvas'), cam = $('.vw-cam'), over = $('.vw-over'), lensbox = $('.vw-lensbox'), lay = $('.vw-lay'), tip = $('.vw-tip'), ta = $('.nx-bp'), file = $('.vw-file');
const side = $('.vw-side'), rmain = $('.vw-rmain'), rball = $('.vw-rball');

let E = null; // engine.js，第一次要用时下
let B = null, ball = null; // 戴森球蓝图那一套（ball.js、ball-parts.js），第一次贴到时下；ball 是画布上那个球
const state = { text: '', pick: {}, tune: null, orig: null, data: null, ball: null, mode: 'empty', card: null, floor: null, checked: undefined, big: false };

// ---------- 看图：拖动平移、滚轮缩放（web/src/viewer.js），四边留出尺寸线和坐标的地方；点开细节时下面再留给放大镜和小卡片 ----------
const PH = blueprintScreen();
const PAD_PHONE = { view: PHONE_VIEW_PAD, open: { ...PHONE_VIEW_PAD, b: 250 } };
let sheet = null, mounted = null, mobile = phone(); // 中图复用整张，大图放大后逐块补
let buttons = new Map(), cursor = null, returnView = null, zoom = 100;
// 滚轮平常滚页面，点过一次画布才缩放（同生成器的 board.js）；大图铺满时直接缩放
const surface = cam.querySelector?.('.nx-pan'), paper = surface ?? cam;
const zooming = wheelArea(cam, () => state.big);
const viewer = createViewer({
  box: cam,
  enabled: () => !!state.data,
  onSelect: () => {}, onFactory: () => {},
  onStation: (k) => pick({ station: k }),
  onMachine: (i) => pick({ machine: Number(i) }),
  onClear: () => { if (state.mode === 'pick') show(rest()); },
  onZoom: overlay,
  zoomable: zooming,
  scrollAtFit: true,
  externalGrid: true,
  surface,
  pad: () => phone() ? PAD_PHONE[state.mode === 'pick' ? 'open' : 'view'] : framePad(cam, state.data.model.bounds, state.mode === 'pick' ? 'pick' : 'view', PH.matches),
});
new ResizeObserver(() => {
  if (!state.data) return;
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

/** 蓝图在画布上的位置：一格多少像素（s），外沿左上角在哪（x、y）。视口给出画面位置，键盘选中建筑时才按当前变换算回来 */
function where(v = placeOf(sheet, cam.clientWidth, surface ?? sheet)) {
  const s = v.s, b = state.data.model.bounds;
  return { s, x: (b.x0 - v.x) * s, y: (b.y0 - v.y) * s, at: ([cx, cy]) => [(cx - v.x) * s, (cy - v.y) * s] };
}

/** 每次挪、缩放以后：缩放比例、外面一圈尺寸线和坐标、底下格子的位置、放大镜 */
function overlay(n, view) {
  zoom = n;
  const z = $('.nx-zoom-v');
  if (z && z.textContent !== `${n}%`) z.textContent = `${n}%`;
  if (!sheet || !state.data) return;
  const { s, x, y, at } = where(view), m = state.data.model;
  let step = 1;
  while (step * s < 6) step *= 5;
  let out = `<g transform="translate(${F(x)} ${F(y)})">${frameSvg(m.bounds.w, m.bounds.h, s, { label: state.data.size, step, gaps: state.data.gaps })}</g>`;
  gridVars($('.vw-grid'), { x, y, U: s, H: m.bounds.h });
  if (cursor && cursor.node === document.activeElement) out += corners(cursor, at([cursor.x, cursor.y]), s);
  over.innerHTML = out;
  if (!PH.matches && state.mode === 'pick' && state.card) lens(at(state.card.at), s);
}

/** 放大镜：原地一个圈（半径 55），左下一个大一倍的圈（2 : 1），两圈之间两条切线。大圈里是整张图的一份拷贝
 *  （<use> 引过去的那份认不出颜色变量，画成黑的），每张图放一次，之后点别的建筑、挪、缩放只改位置。大图只拷整张看那一档 */
let lensOf = null;
function lensBuild() {
  if (lensOf === state.data) return;
  lensOf = state.data;
  lensbox.innerHTML = `<path class="vw-tan"/><circle class="vw-lens src" r="55"/><clipPath id="vw-lclip"><circle class="clip" r="110"/></clipPath><circle class="vw-lens-fill big" r="110"/>`
    + `<g clip-path="url(#vw-lclip)"><g class="mag">${state.data.lens ?? state.data.svg}</g></g><circle class="vw-lens big" r="110"/>`;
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

// 圣诞装饰（ui/xmas.js，过了季节不下）：左栏「这张蓝图」和「蓝图字符串」中间、右栏底下的空处站几样摆件，每次打开随机挑。图纸上不挂灯
if (xmasOn()) import('../../ui/xmas.js').then(({ columnSet, buttonSnow, snowfall }) => {
  snowfall(canvas); // 飘雪（用户 12/25：四页都有），同生成器：垫在画布最底下，图和字都在上面
  columnSet($('.nx-left'), 0, () => $('.vw-left'), () => $('.vw-left > .nx-fill').nextElementSibling);
  columnSet($('.nx-right'), 1, () => (state.ball ? rball : rmain.hidden ? side : rmain));
  buttonSnow($('.nx-left'), 72, '.nx-hot, .nx-paste, [data-act="paste"]');
});

// ---------- 三种看法：平时、点了建筑（pick）、看楼层（floors，取景和平时一样） ----------
/** 关了卡片回到哪：看着某一层的还看那一层 */
const rest = () => (state.floor == null ? 'view' : 'floors');
/** 放大过的图不自己动（用户 12/29「切换楼层时，图就会被缩回去」）。只有点开建筑先退到全图，给卡片腾地方；关掉、换楼层时回到点开前放大的地方，
 *  开着卡片又放大过的就留在现在看的地方 */
function show(mode) {
  const near = zoom !== 100, back = mode !== 'pick' && !near && returnView;
  if (mode === 'pick' && near) returnView ??= { sheet, restore: viewer.save() };
  if (mode !== 'pick') returnView = null;
  state.mode = mode;
  canvas.dataset.state = mode;
  if (mode !== 'pick') state.card = null;
  renderLayer();
  dimFloors(cam, state.floor); // 看某一层：主图上别的层淡下去（独立评审）
  putBar(barOf(state.data, state.floor == null ? 'all' : String(state.floor + 1)));
  sideFill();
  if (near && mode !== 'pick') viewer.refresh(); else viewer.fit();
  if (back) {
    back.restore();
    // 换型号重画后，save 恢复的是旧 SVG。接回新图时保留原来的取景和比例。
    if (back.sheet !== sheet) {
      sheet.setAttribute('viewBox', fullBox());
      viewer.attach(sheet, false, true, mounted);
    }
    if (back.keys) cursor?.node.focus({ preventScroll: true });
  }
}

/** 分屏把同一张卡片接到工具栏后面，手机和宽屏的卡片留在画布里。 */
function renderLayer() {
  const below = PH.matches && !phone() && state.mode === 'pick';
  const host = below ? $('.nx-mid') : canvas;
  if (lay.parentElement !== host) host.append(lay);
  lay.innerHTML = layer(below);
}
function layer(below) {
  const h = cam.clientHeight;
  const cardY = (rows) => below ? 0 : h - 52 - cardHeight(rows.length);
  if (state.mode === 'pick' && state.card) {
    const x = PH.matches ? (phone() ? 12 : 24) : 270;
    const sub = PH.matches ? state.card.sub : state.card.lensSub ?? state.card.sub;
    return String(detailCard({ ...state.card, sub, x, y: cardY(state.card.rows) }));
  }
  return '';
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
    ST.stationSliders(side, (i, v) => stationEdit({ dataset: { act: 'st-cap', i: String(i), v: String(v) } })); // 上限滑条：松手才改（同旧版）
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
  if (act === 'st-cap') { // 上限滑条松手（同旧版）
    const i = Number(t.dataset.i), v = Number(t.dataset.v);
    return v === cfg.storage[i]?.max ? undefined : slot(i, { max: v });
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
/** 两种蓝图换着贴：各用各的画布和右栏（page.css 的 vw-sphere） */
function sphere(on) {
  document.body.classList.toggle('vw-sphere', on);
  rball.hidden = !on;
  if (!on) { state.ball = null; ball?.clear(); rball.innerHTML = ''; }
}
function empty(m = EMPTY, retry = '') {
  state.text = '';
  state.data = null;
  sphere(false);
  cursor = returnView = null;
  buttons.clear();
  cam.tabIndex = 0;
  canvas.toggleAttribute('data-keys', false);
  sheet = mounted = lensOf = null;
  viewer.reset();
  paper.innerHTML = '';
  over.innerHTML = '';
  canvas.dataset.state = state.mode = 'empty';
  renderLayer();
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
  if (!DSQ && text.startsWith('DYBP:')) return loadBall(text, id); // DSQ 那份先不带，要加先问用户
  if (!E) empty(['正在打开蓝图…']);
  let orig, data;
  try {
    [E] = await Promise.all([E ?? import('./engine.js'), picsReady()]);
    if (id !== inputId) return;
    orig = E.originals(text);
    data = E.analyze(text, {});
  } catch (e) {
    if (id !== inputId) return;
    console.error(e);
    if (!E) return empty(['预览代码下载失败', ''], 'retry');
    return empty(errorOf(e));
  }
  sphere(false);
  Object.assign(state, { text, pick: {}, tune: null, orig, data, floor: null, card: null });
  zoom = 100; // 新的一张：从全图看起
  document.body.classList.remove('vw-empty');
  put('msg', '');
  draw(false);
  fill();
  show('view');
  checkLater();
}

/** 戴森球蓝图：中间一个能转的球，右栏一层一行 */
async function loadBall(text, id) {
  if (!B) empty(['正在打开蓝图…']);
  let b;
  try {
    [B] = await Promise.all([B ?? Promise.all([import('./ball.js'), import('./ball-parts.js')]).then(([x, y]) => ({ ...x, ...y })), picsReady()]);
    if (id !== inputId) return;
    b = B.readBall(text);
  } catch (e) {
    if (id !== inputId) return;
    console.error(e);
    return B ? empty(errorOf(e)) : empty(['预览代码下载失败', ''], 'retry');
  }
  if (!b.far) return empty(['这张蓝图是空的', '只有轨道，还没画节点']);
  empty(); // 先收掉上一张
  Object.assign(state, { text, ball: b, floor: null, mode: 'ball' });
  const count = B.counter(b), done = count(80); // 一般一下就数完，和图一起出来
  canvas.dataset.state = 'ball';
  document.body.classList.remove('vw-empty');
  put('msg', '');
  sphere(true);
  put('out', B.ballOut(b));
  put('info', B.ballInfo(b));
  put('stats', B.ballStats(b));
  put('hot', B.ballHot());
  put('ball', B.ballSide(b));
  putBar(B.ballBar(b));
  $('.vw-turn').textContent = b.layers.length > 1 ? '拖动转着看，点层号单看一层' : '拖动转着看';
  ball ??= B.createBall({
    cv: $('.vw-ball'), ruler: $('.vw-ruler'), free: () => state.big,
    onZoom: (n) => { canvas.toggleAttribute('data-near', n > 100); const z = $('.nx-zoom-v'); if (z && z.textContent !== `${n}%`) z.textContent = `${n}%`; },
  });
  ball.set(b, rball);
  // 没数完的先出图，数一小会儿、让一下，数完填上
  if (!done) setTimeout(function more() {
    if (state.ball !== b) return;
    if (!count(14)) return void setTimeout(more);
    put('out', B.ballOut(b));
    put('cost', B.ballCost(b));
    for (const el of rball.querySelectorAll('.vw-ly')) {
      const l = b.layers[Number(el.dataset.v) - 1];
      $('.vw-ly-g > b', el).textContent = B.layerPower(l);
      el.setAttribute('aria-label', B.layerSay(l));
    }
  });
}
/** 单看第几层；右栏那行再点一下回到全部 */
function ballFloor(i) {
  state.floor = i;
  putBar(B.ballBar(state.ball, i == null ? 'all' : String(i + 1)));
  for (const el of rball.querySelectorAll('.vw-ly')) el.setAttribute('aria-pressed', String(Number(el.dataset.v) - 1 === i));
  ball.floor(i);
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
  const refocus = keep && cursor && (cursor.node === document.activeElement || returnView?.keys);
  if (!keep) returnView = null;
  paper.innerHTML = `<svg class="nx-sheet" xmlns="http://www.w3.org/2000/svg" viewBox="${fullBox()}"><defs>${d.defs}</defs><g id="vw-body">${d.svg}</g></svg>`;
  sheet = paper.firstElementChild;
  // 中等蓝图保留全部可点的 SVG 元素和原来的缩放上限。拖动时仅移动外层。
  mounted = d.tiled ? E.mountSheet(sheet, d.tiled)
    : d.look?.length >= E.MID_SHEET ? { near: Infinity, maxScale: 0, onView() {} } : null;
  // 大图整张看时工厂并成了几笔，键盘只走得到物流站（放大逐块画出来的工厂照样点得开）
  buttons = buildingButtons(cam, d.model, E.nameOf);
  cursor = [...buttons.values()].find((b) => b.index === index) ?? buttons.values().next().value;
  cam.tabIndex = cursor ? -1 : 0;
  cursor?.node.setAttribute('tabindex', '0');
  canvas.toggleAttribute('data-keys', false);
  viewer.attach(sheet, !keep, keep, mounted);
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
  if (state.mode !== 'pick') reveal(b);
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
  if (close) return show(rest());
  if (dir) {
    if (state.mode === 'pick') show(rest());
    const next = nearest(buttons, cursor, dir);
    (next ?? cursor).node.focus({ preventScroll: true });
  } else if (!e.repeat) {
    if (state.mode !== 'pick') returnView = { sheet, restore: viewer.save(), keys: true };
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
  if (!d) putBar(barOf(null));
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
  if (!(DSQ ? /^BLUEPRINT:/ : /^(BLUEPRINT|DYBP):/).test(text)) return empty(['这不是蓝图文件', DSQ ? '游戏存的蓝图是 .txt，一行 BLUEPRINT: 开头' : '游戏存的蓝图是 .txt，BLUEPRINT: 或 DYBP: 开头']);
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
  else if (act === 'close') show(rest());
  else if (act === 'floor' && state.ball) {
    const i = a.dataset.v === 'all' ? null : Number(a.dataset.v) - 1;
    const row = a.classList.contains('vw-ly'), off = row && i === state.floor;
    ballFloor(off ? null : i);
    // 窄屏右栏在画布下面：点了一行、画布整个在屏幕外时翻回去看
    const r = canvas.getBoundingClientRect();
    if (row && !off && (r.bottom <= 0 || r.top >= innerHeight)) canvas.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  else if (act === 'floor') {
    state.floor = a.dataset.v === 'all' ? null : Number(a.dataset.v) - 1;
    show(rest());
  }
  else if (act === 'fit') (state.ball ? ball : viewer).fit();
  else if (act === 'zoom-in') (state.ball ? ball : viewer).zoomBy(1.25);
  else if (act === 'zoom-out') (state.ball ? ball : viewer).zoomBy(0.8);
  else if (act === 'big') big(!state.big);
  else if (act === 'copy') copy(a);
  else if (act === 'copy-image') copyImage(a);
  else if (act === 'tier') (a.dataset.name === 'spray' ? sprayMenu(a) : tierMenu(a));
  else if (act === 'side-close') show(rest());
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
  else if (state.ball) { if (state.floor != null) ballFloor(null); }
  else if (state.mode === 'pick') show(rest());
  else if (state.mode === 'floors') { state.floor = null; show('view'); }
});

/** 大图：两栏收起来，画布铺满 */
function big(on) {
  state.big = on;
  document.body.classList.toggle('vw-big', on);
  bigWord();
}

/** 复制图片（独立评审）：照现在的颜色把整张平面图画成 PNG 放进剪贴板，不让写的存成文件；按钮上的字说一下。
 *  大图照整张看那一档画（放大时页面上只有取景框附近的细节）：svgPng 一开头就照页面上算好的颜色拷完，拷完马上还原 */
async function copyImage(btn) {
  if (!state.ball && (!sheet || !state.data)) return;
  const { svgPng, copyPng } = await import('../../ui/snapshot.js');
  if (state.ball) return copied(btn, await copyPng(ball.png(), '戴森球.png'));
  const back = mounted?.whole?.();
  let png;
  try { png = svgPng(sheet, { box: viewer.fullBox() }); } finally { back?.(); }
  const r = await copyPng(png, `${(state.data.info[0]?.[1] ?? 'blueprint').replace(/[\\/:*?"<>|]/g, '')}.png`);
  copied(btn, r);
}
function copied(btn, r) {
  const t = btn.querySelector('.bl'), was = '复制图片';
  t.textContent = r === 'copied' ? '已复制' : r === 'saved' ? '存成文件了' : '复制不了';
  setTimeout(() => { t.textContent = was; }, 1800);
}
async function copy(btn) {
  const t = state.ball ? state.text : state.data?.cur;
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

// 从生成器顶栏「蓝图预览器」过来的：带着那边那张蓝图（生成器放在 sessionStorage 的 dsphc-view-bp，取了就删；同旧版，旧版生成器带来的也认）。
// 浏览器存不下那么长的蓝图，生成器只留了个记号（同旧版 4.6）
let tooBig = false;
try {
  const carried = sessionStorage.getItem('dsphc-view-bp');
  if (carried) {
    sessionStorage.removeItem('dsphc-view-bp');
    if (carried === TOO_BIG) {
      tooBig = true;
      empty(['蓝图太大，带不过来', '回生成器复制，再贴到这里']);
    } else ta.value = carried;
  }
} catch { /* 浏览器不让读：照常 */ }
// 浏览器记着上次框里的字（返回、刷新）：照样画出来
if (!tooBig && ta.value.trim()) load(ta.value);
