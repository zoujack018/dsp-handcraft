// 种子查找器（新版）：填种子（或贴游戏里的星区地址）看整个星区，勾想要的条件往后找。功能同旧版 web/src/seed-app.js（冻结，不引它），样子照样图 5、20、8：
// - 左栏：种子（大数字直接改、随机、几颗星几倍资源），找种子三组条件（选了几条、概率、太难找的提醒），左下角「往后找」；
//   找的时候左栏换成找到的种子（样图 20），点一个星图换成它，「改条件」回去；
// - 中间：顶上一排母星、光度、12 ly 内几颗星、珍奇最远多远；星图（map.js）；底栏看多远、图例、特效、珍奇、连线（样子不变）；
// - 右栏：复制种子（只复制 8 位号码，开新游戏时填）、选中那颗星的行星（进去看）、珍奇离母星多远（只写数）；
// - 手机（样图 8）：两页「找种子」「星图」，底栏最右「复制种子」。
// 地址 # 后面是种子、恒星数、资源倍率（同旧版，分享链接、旧版都认）；点「分享」「复制种子」记一条 share（同旧版上报）
import { WORKER } from 'nx:seed';
import { wireTopbar } from '../../ui/topbar.js';
import { inner } from '../../ui/html.js';
import { openMenu } from '../../ui/menu.js';
import { phoneBar, phone } from '../../ui/phone.js';
import { num } from '../../lib/format.js';
import { tracker, catchErrors, trackOpen } from '../../../src/telemetry.js';
import { createGalaxy, nearestStar } from '../../../../src/seed/index.js';
import { raresOf, wishActive } from '../../../src/seed-scan.js';
import { parseSeedInput, parseHash, formatHash, pad8, RESOURCE_OPTIONS, STAR_MIN, STAR_MAX, DEFAULTS } from '../../../src/seed-input.js';
import { version } from '../../../../package.json';
import { newWish, toggle, menuOf, pick, countOn, wishText, wishNow } from './conds.js';
import { statsOf, nearRows, starName, SPECIAL } from './facts.js';
import { seedBlock, foundBlock, condBlock, resultList, goBlock, statsRow, copyHot, starBlock, nearBlock, mapBar, phoneSeed, resText, sizeText } from './parts.js';
import { createStarMap } from './map.js';
import { createSearch, CAP } from './search.js';
import { digitW } from '../../ui/digit.js';

catchErrors('seed', version); // 页面脚本出错也报（jserror，同旧版）
const events = tracker('seed', version);
trackOpen('seed', version); // 打开了记一条

const $ = (s) => document.querySelector(s);
document.documentElement.style?.setProperty('--dg', digitW().toFixed(4)); // 左上角的种子照数字宽多少定大小（page.css）
const state = { seed: 0, starCount: DEFAULTS.starCount, resource: DEFAULTS.resource, g: null, sel: 0 };
const wish = newWish();
/** view：左栏是条件（conds）还是找到的种子（found）；fx 特效、rare 珍奇图标、focus 点了哪种珍奇、cons 连线、tab 看多远、inside 在星系里 */
const ui = { view: 'conds', hint: '', copied: false, fx: false, fxBusy: false, fxNone: false, rare: true, focus: null, cons: true, tab: '12', inside: false, ph: 'find', fxTip: '' };

/** 记在这个浏览器里的开关（存不了就只管这一页） */
const loadFlag = (key, dflt) => {
  try {
    const v = localStorage.getItem(key);
    return v == null ? dflt : v === '1' || v === 'on';
  } catch {
    return dflt;
  }
};
/** 特效自己选过没有（on / off / 没有） */
const localPick = () => {
  try {
    return localStorage.getItem(FX_KEY);
  } catch {
    return null;
  }
};
const saveFlag = (key, v) => {
  try {
    localStorage.setItem(key, v);
  } catch {
    /* 只管这一页 */
  }
};
const MAP_CONS = 'dsphc-seed-map-cons';
const FX_KEY = 'dsphc-fx'; // 特效开没开，新旧两版共用（on / off）；没选过就开着（用户 12/23「种子查找器自动开启特效」），太慢的电脑自动关、不记
ui.fx = loadFlag(FX_KEY, true);
ui.cons = loadFlag(MAP_CONS, true);

/** 往格子里填：和上次一样的不重画；正在里面打字的先不重画（同生成器） */
const drawn = new Map();
const put = (k, h) => {
  const el = $(`[data-slot="${k}"]`), v = inner(h), a = document.activeElement;
  if (!el || drawn.get(k) === v) return;
  if (a && el.contains(a) && (a.isContentEditable || a.matches('input, textarea, select'))) return;
  el.innerHTML = v;
  drawn.set(k, v);
};
const nightLook = () => ui.fx || document.documentElement.getAttribute('data-theme') === 'dark';

// ---------- 星图 ----------
const map = createStarMap({
  host: $('.sd-canvas'),
  onSelect: (i) => select(i, false),
  onRange: (near) => {
    if (near === ui.rare) return;
    ui.rare = near;
    syncRares();
  },
  onTab: (t) => {
    ui.tab = t;
    renderBar();
  },
  onSys: (on) => {
    ui.inside = on;
    renderBar();
    renderStar();
    renderPhone();
  },
  onFx: (on, why) => {
    ui.fx = on;
    ui.fxBusy = false;
    if (why === 'none') ui.fxNone = true;
    ui.fxTip = why === 'auto' ? '这台电脑画星云太慢，自动关了；点一下打开' : '';
    if (why === 'lost') ui.fxNone = true;
    renderBar();
    renderStar();
    renderNear();
  },
});

// ---------- 找种子 ----------
const S = createSearch({
  ctx: () => ({ seed: state.seed, starCount: state.starCount, wish }),
  worker: WORKER,
  onChange: () => {
    renderLeft();
    renderPhone();
  },
});
const found = () => S.search.results;

// ---------- 算一个星区、写各块 ----------
function compute(keepSel = false) {
  if (state.seed !== state.g?.seed) ui.copied = false;
  state.g = createGalaxy({ seed: state.seed, starCount: state.starCount, resourceMultiplier: state.resource });
  for (const s of state.g.stars) s.rares = raresOf(s);
  if (!keepSel || !state.g.stars[state.sel]) state.sel = 0;
  if (!keepSel) ui.focus = null;
  map.setRares(ui.rare, ui.focus);
  map.setGalaxy(state.g, state.sel, keepSel);
  renderAll();
  history.replaceState(null, '', `#${formatHash(state)}`);
}
function renderAll() {
  renderLeft();
  put('stats', statsRow(statsOf(state.g)));
  put('phs', phoneSeed(state));
  renderStar();
  renderNear();
  renderBar();
  renderHot();
  renderPhone();
}
/** 左栏：上半（种子 / 找到几个）、下半（条件 / 找到的种子）、左下角那块 */
function renderLeft() {
  const res = found(), run = S.search.run;
  if (!S.search.wish) ui.view = 'conds';
  document.querySelector('.sd').dataset.view = ui.view;
  const go = goSpec();
  if (ui.view === 'found') {
    put('top', foundBlock({ n: res.length, text: wishText(S.search.wish) }));
    const foot = run ? go.sub : res.length ? '点一个，星图就换成它' : '没找到，放宽一条条件再试';
    put('body', resultList(res, { current: state, foot }));
    sumLines();
  } else {
    put('top', seedBlock(state, ui.hint));
    const p = S.prob();
    put('body', condBlock(wish, { found: res.length, prob: p.text, probTip: p.tip, warn: p.warn, go }));
  }
  put('go', goBlock(go));
}
/** 条件那一行写不下一行时，下面的种子往下挪一行 */
function sumLines() {
  const p = $('.sd-sum'), top = $('.sd-found');
  if (p && top) top.classList.toggle('two', p.scrollHeight > 26);
}
/** 下次从哪接着找：条件没变、还在上次找过的那段里接着上次，不然从现在这个种子的下一个（同 search.js 的 start） */
function nextFrom() {
  const s = S.search, key = JSON.stringify([wishNow(wish), state.starCount]);
  const offset = (n) => (n - s.start + 100000000) % 100000000;
  return s.key === key && s.results.length < 400 && offset(state.seed + 1) <= offset(s.end) ? s.end : (state.seed + 1) % 100000000;
}
function goSpec() {
  if (S.search.run) return { title: '停下', sub: `正在找种子…已看 ${num(S.checked())} 个`, act: 'stop' };
  if (!wishActive(wish)) return { title: '往后找', sub: '先勾一条条件', act: 'find', off: true };
  const again = ui.view === 'found' && found().length && S.search.done;
  return { title: again ? `再找 ${CAP} 个` : '往后找', sub: `从 ${pad8(nextFrom())} 接着找`, act: 'find' };
}
function renderStar() {
  if (!state.g) return;
  const w = ($('.nx-right')?.clientWidth || 264); // 右栏多宽小图画多宽（手机上整屏宽）
  put('star', starBlock(state.g.stars[state.sel], { night: nightLook(), inside: ui.inside, w }));
}
function renderNear() {
  if (!state.g) return;
  put('near', nearBlock(nearRows(state.g), { focus: ui.focus, night: nightLook() }));
}
function renderBar() {
  put('bar', mapBar({ tab: ui.tab, fx: ui.fx, rare: ui.rare, con: ui.cons, conOff: ui.inside, fxOff: ui.fxNone, fxTip: ui.fxTip }));
  $('.sd-bar [data-v="fx"]')?.toggleAttribute('aria-busy', ui.fxBusy);
}
function renderHot() {
  put('hot', copyHot(state.seed, ui.copied));
}

// ---------- 选星、珍奇、连线 ----------
/** 选中一颗星：星图上圈出来、右栏换成它 */
function select(i, reveal = true) {
  if (!state.g?.stars[i]) return;
  if (i === state.sel) return map.select(i, reveal);
  state.sel = i;
  map.select(i, reveal);
  renderStar();
  renderPhone();
}
function syncRares() {
  renderBar();
  renderNear();
  map.setRares(ui.rare, ui.focus);
}
function setFocus(v) {
  if (v === ui.focus) return;
  ui.focus = v;
  syncRares();
}
// 点右栏、星图以外的地方，或按 Esc：取消亮出的那种珍奇；Esc 也退出星系（在输入框里按的不管，同旧版）
document.addEventListener('click', (e) => {
  if (ui.focus != null && !e.target.closest?.('.sd-map, .sd-nears, .sd-canvas')) setFocus(null);
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || e.defaultPrevented) return;
  setFocus(null);
  if (!e.target.closest?.('input, select, textarea, [contenteditable]')) map.leave();
});

// ---------- 种子框 ----------
const HINT = { empty: '填 1 到 8 位数字', format: '种子格式不对，填 1 到 8 位数字', stars: `恒星数要在 ${STAR_MIN} 到 ${STAR_MAX} 之间`, resource: '没有这一档资源倍率' };
let typing = 0;
/** 种子框里的字：认得出来就换上（星区地址里带的恒星数、资源倍率一起换），认不出来留着上一个、写一句提示（同旧版 applyInput） */
function applyInput(text, normalize = false) {
  clearTimeout(typing);
  const p = parseSeedInput(text);
  const hintEl = $('.sd-hint');
  if (p.error) {
    ui.hint = HINT[p.error] ?? '';
    if (hintEl) hintEl.textContent = ui.hint;
    return;
  }
  ui.hint = '';
  if (hintEl) hintEl.textContent = '';
  const next = { seed: p.seed, starCount: p.starCount ?? state.starCount, resource: p.resource ?? state.resource };
  const el = $('.sd-num');
  if (normalize && el) el.textContent = pad8(p.seed);
  if (next.seed === state.seed && next.starCount === state.starCount && next.resource === state.resource) return;
  const resized = next.starCount !== state.starCount;
  Object.assign(state, next);
  compute();
  if (resized) S.resized();
  // 恒星数、资源倍率换了：尺寸线上那行跟着换（正在打字，种子那块不整个重画）
  const sz = $('.sd-size .bl');
  if (sz) sz.textContent = sizeText(state);
}
document.addEventListener('input', (e) => {
  if (!e.target.closest?.('.sd-num')) return;
  clearTimeout(typing);
  typing = setTimeout(() => applyInput(e.target.textContent), 220);
});
document.addEventListener('keydown', (e) => {
  const el = e.target.closest?.('.sd-num');
  if (!el || e.key !== 'Enter') return;
  e.preventDefault();
  applyInput(el.textContent, true);
  el.blur();
});
document.addEventListener('focusout', (e) => {
  const el = e.target.closest?.('.sd-num');
  if (!el) return;
  applyInput(el.textContent, true);
  drawn.delete('top');
  setTimeout(renderLeft, 0); // 离开以后照现在的种子重画（打错的字换回上一个）
});
function goSeed(seed) {
  ui.hint = '';
  if (seed === state.seed) return renderLeft();
  state.seed = seed;
  compute();
}

// ---------- 恒星数、资源倍率（尺寸线上那行，点了出菜单，同旧版齿轮后面那两格） ----------
function sizeMenu(anchor) {
  openMenu(anchor, { title: '星区', items: [{ value: 'stars', label: '恒星数', note: `${state.starCount} 颗` }, { value: 'res', label: '资源倍率', note: resText(state.resource) }] }, (v) => {
    if (v === 'stars') {
      openMenu(anchor, { title: '恒星数', items: Array.from({ length: STAR_MAX - STAR_MIN + 1 }, (_, i) => STAR_MAX - i).map((n) => ({ value: String(n), label: `${n} 颗`, on: n === state.starCount, note: n === DEFAULTS.starCount ? '默认' : '' })) }, (n) => {
        state.starCount = Number(n);
        compute();
        S.resized();
      });
    } else {
      openMenu(anchor, { title: '资源倍率', items: RESOURCE_OPTIONS.map((r) => ({ value: String(r), label: resText(r), on: r === state.resource, note: r === DEFAULTS.resource ? '默认' : '' })) }, (r) => {
        state.resource = Number(r);
        compute(true);
      });
    }
  });
}

// ---------- 复制种子、分享 ----------
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.append(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
}
let copiedT = 0;
async function copySeed() {
  events.send('share', { detail: 'seed' }); // 同旧版：复制种子也记一条 share（不带种子号）
  const seed = state.seed;
  await copyText(pad8(seed));
  if (state.seed !== seed) return; // 等剪贴板时可能已经点了另一行
  ui.copied = true;
  renderHot();
  renderPhone();
  clearTimeout(copiedT);
  copiedT = setTimeout(() => {
    ui.copied = false;
    renderHot();
    renderPhone();
  }, 2000);
}
wireTopbar(undefined, {
  tool: 'seed',
  shareUrl: () => `${location.origin}${location.pathname}#${formatHash(state)}`,
  oldSearch: () => `#${formatHash(state)}`,
  onShare: () => events.send('share', { detail: 'link' }),
});
addEventListener('hashchange', () => {
  const h = parseHash(location.hash);
  if (!h || formatHash(h) === formatHash(state)) return;
  Object.assign(state, h);
  ui.hint = '';
  drawn.delete('top');
  compute();
});

// ---------- 点击（一个监听，按 data-act 分） ----------
async function setFx(on) {
  if (ui.fxBusy) return;
  ui.fxBusy = true;
  renderBar();
  saveFlag(FX_KEY, on ? 'on' : 'off');
  await map.setFx(on);
}
function startFind() {
  if (S.start()) {
    ui.view = 'found';
    renderLeft();
  }
}
document.addEventListener('click', (e) => {
  const b = e.target.closest?.('[data-act]');
  if (!b || b.disabled) return;
  const act = b.dataset.act;
  if (act === 'random') goSeed(Math.floor(Math.random() * 100000000));
  else if (act === 'size') sizeMenu(b);
  else if (act === 'csel') openMenu(b, menuOf(wish, b.dataset.k), (v) => { pick(wish, b.dataset.k, v); onWish(); });
  else if (act === 'ctog') { if (toggle(wish, b.dataset.k)) onWish(); }
  else if (act === 'find') startFind();
  else if (act === 'stop') S.stop();
  else if (act === 'results') { ui.view = 'found'; renderLeft(); }
  else if (act === 'conds') { ui.view = 'conds'; drawn.delete('top'); renderLeft(); }
  else if (act === 'result') {
    const seed = Number(b.dataset.seed), stars = Number(b.dataset.stars);
    ui.hint = '';
    if (stars !== state.starCount) {
      state.starCount = stars;
      state.seed = -1; // 让 goSeed 重新算
      S.resized();
    }
    goSeed(seed);
    if (phone()) phPage('map'); // 手机：翻到星图看它
  } else if (act === 'copy') copySeed();
  else if (act === 'enter') map.setMode('1');
  else if (act === 'near') {
    if (b.dataset.kind === 'rare') setFocus(ui.focus === Number(b.dataset.key) ? null : Number(b.dataset.key));
    else select(Number(b.dataset.star));
  } else if (act === 'range') map.setMode(b.dataset.v);
  else if (act === 'tog') {
    const k = b.dataset.v;
    if (k === 'fx') setFx(!ui.fx);
    else if (k === 'rare') {
      ui.rare = !ui.rare;
      ui.focus = null;
      syncRares();
    } else if (k === 'con') {
      ui.cons = !ui.cons;
      saveFlag(MAP_CONS, ui.cons ? '1' : '0');
      map.setCons(ui.cons);
      renderBar();
    }
  } else if (act === 'ph') phPage(b.dataset.v);
  else if (act === 'ph-find') {
    if (S.search.run) return S.stop();
    phPage('find');
    if (wishActive(wish)) startFind();
  }
});
/** 条件改了：正在找的停下，重写格子、概率 */
function onWish() {
  S.changed();
  renderLeft();
  renderPhone();
}
// 头一回碰找种子那块才开始算概率（同旧版）
for (const ev of ['pointerenter', 'focusin', 'touchstart']) $('[data-slot="body"]').addEventListener(ev, () => S.startProb(), { once: true, passive: true });
// 鼠标停在底栏「6 ly」「12 ly」上：特效开着时那两个圈一直显示（同旧版）
document.addEventListener('pointerover', (e) => {
  const b = e.target.closest?.('.sd-tabs [data-v="6"], .sd-tabs [data-v="12"]');
  map.holdRings(!!b);
});
addEventListener('themechange', () => {
  renderStar();
  renderNear();
});
addEventListener('resize', () => phone() && renderStar());

// ---------- 手机（样图 8）：两页「找种子」「星图」，底栏写每页现在的样子，最右「复制种子」；左右滑换页（同旧版） ----------
function phPage(p) {
  if (p === ui.ph) return;
  ui.ph = p;
  document.body.dataset.ph = p;
  scrollTo(0, 0);
  if (p === 'find' && ui.view === 'found' && !found().length && !S.search.run) ui.view = 'conds';
  renderLeft();
  renderPhone();
  requestAnimationFrame(() => {
    map.refit();
    renderStar();
  });
}
function renderPhone() {
  if (!state.g) return;
  const n = found().length, run = !!S.search.run, c = countOn(wish);
  const sub1 = run ? (n ? `找到 ${n} 个 · 还在找` : '正在找种子…') : n ? `找到 ${n} 个` : c ? `选了 ${c} 条` : '先勾一条条件';
  const sub2 = starName(state.g.stars[state.sel]);
  put('phbar', phoneBar({ pages: [['find', '找种子', sub1], ['map', '星图', sub2]], on: ui.ph, hot: { title: ui.copied ? '已复制' : '复制种子', act: 'copy', sub: pad8(state.seed) } }));
}
{
  let swipe = null;
  document.addEventListener('touchstart', (e) => {
    swipe = null;
    if (!phone() || e.touches.length !== 1 || e.target.closest('.sd-map, .sd-canvas, .sd-num, .nx-phbar, .sd-bar')) return;
    swipe = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  }, { passive: true });
  document.addEventListener('touchend', (e) => {
    if (!swipe) return;
    const dx = e.changedTouches[0].clientX - swipe.x;
    const dy = e.changedTouches[0].clientY - swipe.y;
    swipe = null;
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    if (dx < 0 && ui.ph === 'find') phPage('map');
    else if (dx > 0 && ui.ph === 'map') phPage('find');
  });
}

// ---------- 开页 ----------
{
  const h = parseHash(location.hash);
  Object.assign(state, h ?? { ...DEFAULTS, seed: Math.floor(Math.random() * 100000000) });
  drawn.clear();
  map.setCons(ui.cons);
  compute();
  document.fonts?.ready?.then(() => map.refresh());
  if (ui.fx) {
    ui.fxBusy = true;
    renderBar();
    map.setFx(true, '', { auto: localPick() == null });
  }
}
// 调试：控制台里看现在的种子、条件（量对齐、截图用）
window.dsphcSeed = { state, wish, ui, map, S, nearest: (k) => nearestStar(state.g, SPECIAL.find((x) => x[1] === k)?.[2] ?? (() => false)) };
