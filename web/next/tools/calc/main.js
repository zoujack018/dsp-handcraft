// 量产计算器：挑目标、改每分钟多少，下面清单算出每种物品要几座设备；设备型号、增产剂、配方、珍奇矿、外部供应都能换；
// 点清单里的一行选进蓝图（它要用的一起做），「生成蓝图」带去蓝图生成器（一样没选就是整条线），「生成一塔一物蓝图」按一塔一物带过去；
// 「分享」出一个短码链接（和旧版同一种，旧链接照样开）。摆法照 12/25 定稿的画稿 out/layout-1224/v4/（?p=calc）。
// 怎么算在 engine.js（旧版原样搬来），存设置在 store.js（新旧两版同一份），重画不整块换掉在 morph.js（能接着动）
import { DATA, GAME_IDS, ICONS } from 'nx:dsq';
import { wireTopbar } from '../../ui/topbar.js';
import { html, inner } from '../../ui/html.js';
import { xmasOn } from '../../ui/season.js';
import { tr, LANG, LANG_DIR, startLang } from '../../ui/lang.js';
import { openPicker } from '../../ui/picker.js';
import { gridOf } from '../../ui/picker-grid.js';
import { rate3, readAmount } from '../../lib/format.js';
import { toolHref } from '../../lib/links.js';
import { pileOf, pileNow } from '../../lib/pile.js';
import { genTech } from '../../lib/gen-tech.js';
import { encodeShare, decodeShare } from '../../../src/share-code.js';
import { tracker, catchErrors, trackOpen, SESSION } from '../../../src/telemetry.js';
import { version } from '../../../../package.json';
import { createCalc } from './engine.js';
import { parts, bigFont, TABS, MAX_GOALS } from './parts.js';
import { morph, frame } from './morph.js';
import { restore, save, readTech, writeTech, watch } from './store.js';

catchErrors('calc', version); // 页面脚本出错也报（jserror，同旧版）
const events = tracker('calc', version);
trackOpen('calc', version); // 打开了记一条：要在下面存设置、拿掉地址里的方案之前
const c = createCalc({ data: DATA, gameIds: GAME_IDS, icons: ICONS });
const P = parts(c);
const $ = (s) => document.querySelector(s);
const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)', EASE_MOVE = 'cubic-bezier(0.77, 0, 0.175, 1)';
const still = () => typeof matchMedia !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches;
let F = null; // 这一次重画的动画（morph.js 的 frame）
const put = (k, h) => { const el = $(`[data-slot="${k}"]`); if (el) morph(el, inner(h), F); };
let last = null;
/** 页面上自己记的：读数开着哪一格、大数字改的是第几样目标、物流站叠几层（一塔一物那行小字用） */
const ui = { tab: 'raw', gi: 0, pile: 4 };

// ---------- 打开：读存着的设置，认不出的物品和配方去掉；科技选项照全站那份 ----------
function load() {
  const got = restore(c);
  c.state = got ? got.state : structuredClone(c.BASE);
  // 第一次来的人：绿糖每分钟 60（用户 12/27）、高科技那一档（用户 12/25），同生成器的 FRESH；用过生成器的，设备照他那边的。全站科技那份存过的下面照它改
  if (!got) {
    c.state.goals = [{ name: '绿矩阵', rate: 60 }];
    const gen = genTech();
    if (gen) c.putTech(c.state, gen);
    else c.applyTune(c.TUNES.find((t) => t.label === '高科技'));
  }
  const s = c.state;
  s.goals = s.goals.filter((g) => c.PRODUCERS.has(g.name) || c.ICON_AT.has(g.name));
  for (const [k, v] of Object.entries(s.recipe)) if (!c.PRODUCERS.has(k) || (v !== 'raw' && v !== 'ext' && !c.BY_KEY.has(v))) delete s.recipe[k];
  s.pick = s.pick.filter((n) => c.PRODUCERS.has(n));
  const t = readTech();
  c.syncEnergy(s);
  if (!s.gear) c.putTech(s, t); // gear：设备、增产剂是打开分享带来的，跟着这份方案走，不照全站那份
  c.syncEnergy(s);
  const tiny = s.goals.some((g) => g.n == null && !rate3(g.rate));
  for (const g of s.goals) if (g.n == null) g.rate = rate3(g.rate) || 0.001;
  ui.pile = Number(pileNow().pile ?? ui.pile);
  return { merged: got?.merged ?? 0, tiny };
}
const { merged, tiny } = load();
const localTech = c.techOf(c.state);
// 只看分享时不写存档，也不跟着其他标签页换方案。第一次真改了，连同这份方案的科技一起存。
let hold = false;
function edited(tech = false) {
  if (hold || tech) shareTech(hold || tech !== 'equipment');
  else save(c.state);
  hold = false;
}
/** 科技选项改了：写进全站那份（别的页面、蓝图生成器跟着换）；物流站叠几层也记在那份里 */
let drawn = null; // 上次画出来时的科技选项
function shareTech(withSpray) {
  const t = c.techOf(c.state);
  c.putTech(c.state, t);
  save(c.state);
  if (!withSpray) delete t.spray; // 只改设备时，来件的喷涂仍只管这一份。
  if (c.state.gear && drawn) for (const k of Object.keys(t)) if (JSON.stringify(t[k]) === JSON.stringify(drawn[k])) delete t[k]; // 分享带来的设备：只把自己动过的那项记成默认
  writeTech({ ...t, pile: String(ui.pile) });
}

// ---------- 画 ----------
// 喷的时候科技条「喷法」菜单里四种喷法各算一遍（同旧版 fillWays），设置不变就不重算
const waysCache = new Map();
function waysOf(level) {
  const s = c.state;
  const sig = JSON.stringify([level, s.spray.mode === 'last', s.goals, s.recipe, s.kind, s.machineOf, s.sprayOf, s.rare, s.belt]);
  if (!waysCache.has(sig)) {
    waysCache.set(sig, Object.fromEntries(c.WAYS.map((w) => [w, c.totalsOf(c.trial(c.setWay({ ...structuredClone(s), spray: { level, mode: s.spray.mode } }, w)))])));
    if (waysCache.size > 12) waysCache.delete(waysCache.keys().next().value);
  }
  return waysCache.get(sig);
}
let painted = false, ext = null;
/** 外语：左栏目标名放不下的（Annihilation Constraint Sphere），单那一个小一号；译名有多长要翻完才知道，所以画完再量 */
function fitGoals() {
  if (/^zh/.test(LANG)) return;
  window.dsphcFlush?.();
  for (const n of document.querySelectorAll('.cl-left .goal .tg .nm')) {
    n.classList.remove('sm');
    n.classList.toggle('sm', n.scrollHeight > n.clientHeight + 1 || n.scrollWidth > n.clientWidth + 1);
  }
}
/** 重画全部；tab 是刚换了读数格（明细从那边滑进来） */
function draw({ tab = null } = {}) {
  const s = c.state;
  ui.gi = Math.min(ui.gi, Math.max(0, s.goals.length - 1));
  const pan = $('#cl-pan');
  const h0 = pan?.offsetHeight;
  F = painted ? frame([$('.cl-left'), $('.cl-scr')]) : null;
  put('goal', P.goalBlock(s, ui.gi));
  fitGoals();
  put('ext', P.extBlock(last, s));
  put('strip', P.strip(s, s.spray.level && last?.goals.length ? waysOf(s.spray.level) : null));
  put('stats', P.stats(last, ui.tab));
  put('pan', P.panel(last, ui.tab));
  put('table', P.table(last, s));
  put('hot', P.hot(last, s, ui.pile));
  F?.play();
  F = null;
  if (painted && pan && !still()) {
    // 明细块变高变矮：高度滑过去，下面的表跟着走；换了读数格：内容从那边滑进来（同旧版 ph-in）
    const h1 = pan.offsetHeight;
    if (Number.isFinite(h0) && Math.abs(h1 - h0) > 1) {
      pan.style.overflow = 'hidden';
      pan.animate([{ height: `${h0}px` }, { height: `${h1}px` }], { duration: 200, easing: EASE_MOVE }).onfinish = () => { pan.style.overflow = ''; };
    }
    if (tab) pan.firstElementChild?.animate([{ opacity: 0.4, transform: `translateX(${tab * 28}px)` }, { opacity: 1, transform: 'none' }], { duration: 220, easing: EASE });
  }
  painted = true;
  ext?.draw(last);
}
function update() {
  last = c.compute();
  drawn = c.techOf(c.state);
  draw();
}
/** 改设置：改完算不出来就撤回、说一句 */
function commit(change, { tech = false, quiet = false, draft = false } = {}) {
  const before = JSON.stringify(c.state);
  const ok = c.commit(change);
  if (!ok) { if (!quiet) toast('配方互相依赖，已改回。换个配方再试'); }
  else if (draft && hold) { /* 看着别人的分享打字：先只算，离开这格再存，自己的方案别被冲掉 */ } else if (!hold || before !== JSON.stringify(c.state)) edited(tech);
  update();
  return ok;
}
let toastTimer = 0;
/** undo 给了就带「撤销」，多留几秒（同旧版） */
let undoGoals = null;
function toast(text, undo = null) {
  const t = $('.cl-toast');
  undoGoals = undo;
  if (undo) t.innerHTML = inner(html`<span>${text}</span><button type="button" data-act="undo-goals">撤销</button>`);
  else t.textContent = text;
  t.classList.add('show');
  t.classList.toggle('can', !!undo);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.classList.remove('show', 'can'); undoGoals = null; }, undo ? 8000 : 3200);
}
function switchTab(k) {
  if (k === ui.tab || !TABS.some(([x]) => x === k)) return;
  const at = (x) => TABS.findIndex(([y]) => y === x);
  const dir = Math.sign(at(k) - at(ui.tab));
  ui.tab = k;
  draw({ tab: dir });
}

// ---------- 菜单：移上去弹（科技条停一下才弹）、点一下开关；表里和左栏的菜单钉在框外（滚动框会裁掉） ----------
// 窗口窄（中间那块要横着滚，或者手机整页滚）时科技条的菜单也钉：靠右、靠底的不会弹到屏幕外面
const tight = matchMedia('(width < 1264px)'); // 左栏 264 + 中间至少 1000（page.css 的 .cl-wide）
const pinnable = (h) => tight.matches || !!h.closest('.tbl, .cl-left');
function pin(h) {
  const m = h.querySelector(':scope > .mm');
  if (!m) return;
  if (!pinnable(h)) return m.removeAttribute('style'); // 窗口拉宽了：回到格子下面
  const r0 = h.getBoundingClientRect(), row = (h.closest('.tr') || h).getBoundingClientRect();
  Object.assign(m.style, { position: 'fixed', right: 'auto', minWidth: `${Math.round(r0.width)}px`, display: 'block', visibility: 'hidden' });
  const w = m.offsetWidth, hh = m.offsetHeight;
  // 表里的往左让 17（框 1 + 每项左边空 16）：菜单的图标、字正对着那格的图标
  let x = r0.left - (h.closest('.td') ? 17 : 0), y = h.closest('.tr') ? row.bottom : r0.bottom;
  if (y + hh > innerHeight - 8) y = Math.max(8, (h.closest('.tr') ? row.top : r0.top) - hh);
  Object.assign(m.style, { left: `${Math.max(8, Math.min(innerWidth - 8 - w, x))}px`, top: `${y}px`, display: '', visibility: '' });
}
function setOpen(h, on) {
  h.classList.toggle('open', on);
  h.querySelector(':scope > .hv-b')?.setAttribute('aria-expanded', String(on));
}
function closeOpen(except) {
  for (const h of document.querySelectorAll('.hv.open')) if (h !== except) setOpen(h, false);
}
function toggle(h, { keyboard = false } = {}) {
  const was = h.classList.contains('open');
  closeOpen(h);
  h.classList.remove('shut');
  if (!was) pin(h);
  setOpen(h, !was);
  if (!was && keyboard) (h.querySelector('.mm .on') || h.querySelector('.mm button:not([disabled])'))?.focus();
}
/** 选完收起：鼠标移开再移回来才弹 */
function shut(h) {
  setOpen(h, false);
  h.classList.add('shut');
}
document.addEventListener('mouseover', (e) => {
  const h = e.target.closest?.('.hv');
  if (h && !h.contains(e.relatedTarget)) pin(h);
  for (const x of document.querySelectorAll('.hv.shut')) if (!x.contains(e.target)) x.classList.remove('shut');
});
document.addEventListener('focusout', (e) => {
  const h = e.target.closest?.('.hv.open');
  if (h && !h.contains(e.relatedTarget)) setOpen(h, false);
});
// 点到别处就收。不等 click：手机浏览器点空白处不一定有 click
document.addEventListener('pointerdown', (e) => closeOpen(e.target?.closest?.('.hv.open')));
// 滚起来（表、横着滚的中间、手机的整页）：里面开着的菜单收起，不留在原地；悬停着的跟着格子挪
document.addEventListener('scroll', (e) => {
  for (const h of document.querySelectorAll('.hv.open')) if (e.target.contains(h)) setOpen(h, false);
  const h = [...document.querySelectorAll('.hv:hover')].pop();
  if (h && e.target.contains(h)) pin(h);
}, { capture: true, passive: true });

// ---------- 挑目标（全部物品的面板） ----------
const isRaw = (name) => !(c.PRODUCERS.get(name) || []).some((r) => !r.source);
// 外语页也认译名（同旧版：搜「iron」找得到铁矿）
const findIn = (name, q) => [name, P.shown(name), tr(P.shown(name))].some((n) => n.toLowerCase().includes(q));
/** 弹窗里按住 Shift 连着选（ui/picker.js 的 multi，同生成器）：从那一格点进来的，第一下换掉那一样，后面的接着加；从「添加目标」进来的都是加。
 *  再点一下选上的去掉它。关掉以后停在这次选的头一样，一样一样改数量 */
function manyGoals(i) {
  let swap = i < c.state.goals.length;
  const picked = [];
  return {
    max: MAX_GOALS,
    pick(v) {
      const launch = v.startsWith('L:'), name = launch ? v.slice(2) : v;
      const at = c.state.goals.findIndex((g) => g.name === name), same = at >= 0 && !!c.isLaunch(c.state.goals[at]) === launch;
      if (same && !(swap && at === i)) {
        const n = c.state.goals.length;
        removeGoal(at);
        if (at < i && c.state.goals.length < n) i--;
      } else if (!swap && at < 0 && c.state.goals.length >= MAX_GOALS) return 'full';
      else {
        setGoal(at >= 0 ? at : swap ? i : c.state.goals.length, name, { launch });
        if (at < 0 || at === i) swap = false;
        picked.push(name);
      }
      return c.state.goals.length;
    },
    done() {
      const first = c.state.goals.findIndex((g) => picked.includes(g.name));
      if (first >= 0) ui.gi = first;
      draw();
    },
  };
}
function pickGoal(i) {
  const cur = c.state.goals[i]?.name;
  const launch = cur && c.isLaunch(c.state.goals[i]);
  const has = (name, array) => c.state.goals.some((g) => g.name === name && !!c.isLaunch(g) === array);
  openPicker({
    title: i < c.state.goals.length ? '更换目标产物' : '添加目标产物',
    // 几样目标时，大弹窗头上给「去掉这一样」（原来在小弹窗里）
    remove: i < c.state.goals.length && c.state.goals.length > 1 ? { label: '去掉这一样', run: () => removeGoal(i) } : null,
    tabs: [['1', '物品'], ['2', '建筑'], ['3', '消耗']],
    tab: launch ? '3' : cur && c.ICONS[c.ICON_AT.get(cur)]?.[1] === 2 ? '2' : '1',
    cells: (tab, q, mobile) => {
      // 搜到的也照游戏格位排，桌面留原顺序。
      const hits = (list) => mobile ? list.sort((a, b) => a[1] - b[1] || a[2] - b[2] || a[3] - b[3]) : list;
      const page = Number(tab);
      const builds = c.ICONS.filter((x) => x[1] === 2 && x[2] > 0);
      if (page === 3) {
        // 消耗：照建筑页摆，只有弹射器、发射井、射线接收站、太阳能板、能量枢纽、分馏塔、发电的能点（目标是它的阵列）
        const cell = ([name]) => {
          const L = c.TILE_LAUNCH.get(name);
          return L ? { value: `L:${L.item}`, name: P.ref(name), on: has(L.item, true) } : { value: '', name: P.ref(name), off: true };
        };
        if (q) return hits(builds.filter(([n]) => findIn(n, q))).map(cell);
        return grid(builds, cell);
      }
      const list = c.ICONS.filter((x) => x[1] === page && x[2] > 0);
      const cell = ([name]) => ({ value: name, name: P.ref(name), on: has(name, false), faint: isRaw(name) });
      if (q) return hits(c.ICONS.filter(([n]) => c.PRODUCERS.has(n) && findIn(n, q))).map(cell);
      return grid(list, cell);
    },
    multi: manyGoals(i),
    onPick: (v) => {
      const launchPick = v.startsWith('L:');
      setGoal(i, launchPick ? v.slice(2) : v, { launch: launchPick });
    },
  });
}
/** 去掉第 i 样目标（大弹窗头上「去掉这一样」、几样目标时右键那格）：大数字还改原来选中的那样 */
function removeGoal(i) {
  if (c.state.goals.length < 2 || !c.state.goals[i]) return;
  const gi = ui.gi;
  if (ui.gi > i) ui.gi--;
  if (!commit((s) => { s.goals.splice(i, 1); })) { ui.gi = gi; draw(); }
}
// 几样目标时鼠标右键一格就去掉那样（同生成器）；手机长按也会出右键菜单，不算
let lastPointer = '';
document.addEventListener('pointerdown', (e) => { lastPointer = e.pointerType; }, true);
document.addEventListener('contextmenu', (e) => {
  if (lastPointer === 'touch' || lastPointer === 'pen') return;
  const i = Number(e.target.closest?.('.cl-left .tg')?.querySelector('[data-i]')?.dataset.i);
  if (!Number.isInteger(i) || c.state.goals.length < 2) return;
  e.preventDefault();
  closeOpen();
  removeGoal(i);
});
/** 第 i 样目标换成 name（i 等于目标数是再加一样）；已经在目标里的，选中那一样、不重复加 */
function setGoal(i, name, { launch = false } = {}) {
  const same = c.state.goals.findIndex((g) => g.name === name);
  if (same >= 0 && same !== i) {
    ui.gi = same;
    draw();
    const box = $('[data-rate]');
    box?.focus();
    box?.select?.();
    return toast('已在目标里');
  }
  const adding = i >= c.state.goals.length;
  const ok = commit((s) => {
    const value = adding ? 60 : c.amount(s, s.goals[i]);
    if (!adding) s.pick = [];
    // 消耗页选的走阵列配方，原料默认外部供应；别处选的改回做这样东西（同旧版 pickGoal）
    if (launch) {
      if (!c.isLaunch({ name })) s.recipe[name] = c.LAUNCH_OF.get(name).key;
      const L = c.LAUNCH_BY_KEY.get(s.recipe[name]);
      if (L.feed && !s.recipe[L.feed]) s.recipe[L.feed] = 'ext';
    } else if (c.isLaunch({ name })) delete s.recipe[name];
    s.goals[i] = c.goalAt(s, name, value);
  });
  if (ok) { ui.gi = Math.min(i, c.state.goals.length - 1); draw(); }
}
const grid = (list, cell) => gridOf(list, { at: (x) => [x[2], x[3]], cell });

// ---------- 点 ----------
const ACTS = {
  tune: (t) => commit(() => {
    const i = Number(t.dataset.v);
    c.applyTune(c.TUNES[i]);
    // 物流站叠几层跟着档走（同生成器的四档）：中科技 1 层，高科技、黑雾科技 4 层，低科技不动
    if (i === 1) ui.pile = 1;
    else if (i >= 2) ui.pile = 4;
  }, { tech: true }),
  belt: (t) => commit((s) => { s.belt = Number(t.dataset.v); }, { tech: 'equipment' }),
  kind: (t) => commit((s) => {
    const k = t.dataset.kind, v = t.dataset.v;
    s.kind[k] = v;
    for (const key of Object.keys(s.machineOf)) if (s.machineOf[key] === v && c.BY_KEY.get(key)?.kind === k) delete s.machineOf[key];
  }, { tech: 'equipment' }),
  spray: (t) => commit((s) => { s.spray = { level: Number(t.dataset.v), mode: s.spray.mode || 'extra' }; }, { tech: true }),
  way: (t) => commit((s) => { c.setWay(s, t.dataset.v); }, { tech: true }),
  gdel: (t) => commit((s) => { s.goals.splice(Number(t.dataset.i), 1); }),
  add: () => pickGoal(c.state.goals.length),
  step: (t) => {
    const g = c.state.goals[ui.gi];
    if (g) commit((s) => { s.goals[ui.gi] = c.goalAt(s, g.name, Math.max(1, c.amount(s, g) + Number(t.dataset.v))); });
  },
  extopen: () => {
    if (!ext) import('./ext.js').then((m) => { ext ??= m.extView(c, { commit, ref: P.ref, toast }); ext.open(last); });
    else ext.open(last);
  },
  rare: (t) => commit(() => c.setRare(t.dataset.item, t.dataset.v === '1')),
  unext: (t) => commit((s) => { delete s.recipe[t.dataset.item]; }),
  machine: (t) => commit((s) => {
    const key = t.dataset.key, v = t.dataset.v, r = c.BY_KEY.get(key);
    if (v === s.kind[r.kind]) delete s.machineOf[key];
    else s.machineOf[key] = v;
  }),
  recipe: (t) => commit((s) => {
    const name = t.dataset.item, i = s.goals.findIndex((g) => g.name === name);
    const value = i >= 0 && c.amount(s, s.goals[i]);
    s.recipe[name] = t.dataset.v;
    if (i >= 0) s.goals[i] = c.goalAt(s, name, value);
  }),
  rowspray: (t) => rowSpray(t),
  row: (t) => togglePick(t.dataset.key),
  blueprint: () => openBlueprint(),
  tower: () => openBlueprint({ tower: true }),
};
document.addEventListener('click', (e) => {
  if (e.target.closest?.('#ext-dialog, [contenteditable], input')) return;
  const t = e.target.closest('[data-act]');
  const host = e.target.closest('.hv'), inMenu = e.target.closest('.mm');
  const keyboard = e.detail === 0;
  if (t && !t.disabled) {
    const act = t.dataset.act;
    if (act === 'gsel') {
      // 目标那格：点没选中的那样先选中（大数字改它），点选中的那样直接开挑物品的大弹窗
      const i = Number(t.dataset.i);
      closeOpen();
      if (ui.gi !== i && c.state.goals.length > 1) { ui.gi = i; draw(); } else pickGoal(i);
      return;
    }
    if (act === 'undo-goals') return undoGoals?.();
    if (!ACTS[act]) return;
    if (inMenu && host) {
      shut(host);
      if (keyboard) host.querySelector('.hv-b')?.focus();
    } else closeOpen();
    ACTS[act](t);
    return;
  }
  if (host && !inMenu && e.target.closest('.hv-b')) {
    if (host.classList.contains('sc') && !keyboard && !matchMedia('(hover: none)').matches) return; // 顶上那排科技：鼠标只靠指着弹，点了不开不关（用户 12/25「取消点击触发」）；键盘、触屏照旧
    return toggle(host, { keyboard });
  }
  if (inMenu) return;
  closeOpen();
  const tab = e.target.closest('[data-tab]');
  if (tab) return switchTab(tab.dataset.tab);
  const row = e.target.closest('[data-pick]');
  if (row) togglePick(row.dataset.pick);
});
// 菜单里上下键挪、Esc 收起回到那一格；表里的数、大数字按回车算改好
document.addEventListener('keydown', (e) => {
  const h = e.target.closest?.('.hv');
  const open = e.key === 'Escape' && document.querySelector('.hv.open');
  if (open) {
    // 开着的菜单不管焦点在哪都收起；焦点在菜单里的回到那一格
    setOpen(open, false);
    if (open.contains(e.target)) open.querySelector('.hv-b')?.focus();
    return;
  }
  if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && h?.classList.contains('open') && e.target.closest('.mm')) {
    e.preventDefault();
    const list = [...h.querySelectorAll(':scope > .mm button:not([disabled])')];
    const i = list.indexOf(e.target);
    list[(i + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length]?.focus();
    return;
  }
  if (e.key === 'Enter' && e.target.matches?.('[data-act="row-rate"], [data-act="row-count"], [data-rate]')) { e.preventDefault(); e.target.blur(); }
});
/** 一行的增产剂：点顶上给的那档、或者自己单独选过的那档改回跟顶上；别的记成这一行单独选的。不喷的时候说一句先去选（同画稿） */
function rowSpray(b) {
  const key = b.dataset.key, v = b.dataset.v;
  if (!c.state.spray.level) {
    if (v !== 'none') toast('现在不喷：先在上面「增产剂」选一种');
    return;
  }
  commit((s) => {
    if (s.sprayOf[key] === v || v === c.wayMode(c.BY_KEY.get(key))) delete s.sprayOf[key];
    else s.sprayOf[key] = v;
  });
}
/** 点清单里的一行：选进蓝图 / 取消；含在别的选上的里面的，说一句，那几行闪一下（同旧版 togglePick 和 flash） */
function togglePick(name) {
  const { rows, tops, inside } = c.pickOf(last);
  const row = rows.find((x) => x.name === name);
  if (!row) return;
  const inc = inside.get(row.u);
  if (inc) {
    for (const u of inc.from) {
      const el = document.querySelector(`.tr[data-key="${CSS.escape(u.leader)}"]`);
      if (el && !still()) el.animate([{ background: 'transparent' }, { background: 'var(--flash)', offset: 0.25 }, { background: 'transparent' }], { duration: 800, easing: EASE });
    }
    return toast(`${P.shown(name)}跟着${inc.from.map((u) => `「${P.shown(u.leader)}」`).join('')}一起做`);
  }
  const names = new Set(rows.filter((x) => tops.has(x.u)).map((x) => x.name));
  const on = !tops.has(row.u);
  for (const x of rows) if (x.u === row.u) (on ? names.add(x.name) : names.delete(x.name));
  c.state.pick = [...names];
  const after = c.pickOf(last);
  c.state.pick = rows.filter((x) => after.tops.has(x.u)).map((x) => x.name);
  edited();
  draw();
}
/**
 * 生成蓝图：选了的几样带去蓝图生成器（一样没选就是整条线；#plan=，同旧版），那边先填好、等用户点「生成蓝图」。
 * tower：「生成一塔一物蓝图」，按一塔一物排；物流站叠几层照科技选项，产量往上取到 0.01 带（同旧版 makeBeltless）
 */
function openBlueprint({ tower = false } = {}) {
  const plan = c.picked(last, c.blueprintPlan);
  if (!plan) return toast('选的这几样，别的配方顺带产出的就够用了，蓝图里没有要做的东西');
  if (plan.targets.some((t) => !t.rate)) return toast('产量太小，至少填 0.001');
  plan.auto = false;
  // 研究站叠几层照生成器自己的，物流站叠几层照科技选项：写死 15 层、叠 4 层会让那边从高科技、中科技变成「自定义」
  delete plan.labstack;
  plan.pile = String(ui.pile);
  if (tower) {
    const amount = c.towerAmount(plan.targets, ui.pile);
    if (!amount) return;
    plan.tower = true;
    plan.targets[0].rate = amount.rate;
  }
  events.send('calc', { detail: plan.tower ? 'tower' : plan.beltless ? 'beltless' : 'belt', targets: plan.targets.map((t) => ({ target: t.id ?? t.target, rate: t.rate })) }); // 同旧版 track('calc')
  if (SESSION) plan.via = SESSION; // 那边的 open 带上它，两页接成一趟（新标签页读不到这边的 sessionStorage）
  window.open(`${toolHref('gen', LANG_DIR)}#plan=${encodeURIComponent(JSON.stringify(plan))}`, '_blank', 'noopener');
}

// ---------- 填数：大数字、表里的每分钟和台数（改表里的，所有目标按同一个比例跟着变，比如「我只有 8 台研究站，能做多少」） ----------
// 打一个数全页马上跟着算（用户 12/25），正在打的那格自己不动（morph.js）；空着、0 先不算。回车或点别处算完，写成规整的数；Esc 全放回原来的
const FIELD = '[data-rate], [data-act="row-rate"], [data-act="row-count"]';
const isBig = (el) => el.matches('[data-rate]');
const written = (el) => (isBig(el) ? el.value : el.textContent).trim();
/** 正在改的那格：动手之前写的字、几样目标，那一行原来的数（台数是没往上取整的） */
let typing = null;
function begin(el, text = isBig(el) ? el.defaultValue ?? '' : el.dataset.v) {
  if (typing?.el === el) return typing;
  const row = isBig(el) ? null : last?.rows.find((r) => r.name === el.dataset.key);
  typing = { el, text, goals: structuredClone(c.state.goals), old: el.dataset.act === 'row-rate' && !c.energyPer(c.state, row?.name) ? row?.need : row?.u?.count };
  return typing;
}
/** 照这格现在写的，几样目标该是多少；不成数的给 null。没改的照原来的（台数写的是往上取整的，照原样离开不能当改成整数） */
function goalsFor(el, t, done = false) {
  const text = written(el), v = readAmount(text, LANG);
  if (text === t.text) return t.goals;
  if (!(v > 0) || !Number.isFinite(v)) return null;
  const index = Number(el.dataset.rate);
  if (isBig(el) ? !t.goals[index] : !(t.old > 0)) return null;
  const goals = isBig(el)
    ? t.goals.map((g, i) => i === index ? c.goalAt(c.state, g.name, v) : g)
    : t.goals.map((g) => c.goalAt(c.state, g.name, c.amount(c.state, g) * (v / t.old)));
  if (goals.every((g) => g.rate > 0)) return goals;
  if (done) toast('产量太小，至少填 0.001');
  return null;
}
const setGoals = (goals, opt) => JSON.stringify(goals) === JSON.stringify(c.state.goals) || commit((s) => { s.goals = structuredClone(goals); }, opt);
document.addEventListener('beforeinput', (e) => {
  if (!e.target.matches?.('[data-rate]') || !e.inputType.startsWith('insert')) return;
  const got = e.data ?? e.dataTransfer?.getData('text/plain') ?? '';
  if (!/^[\d.,\s]*$/.test(got)) e.preventDefault();
});
document.addEventListener('focusin', (e) => { if (e.target.matches?.(FIELD)) begin(e.target, written(e.target)); });
document.addEventListener('input', (e) => {
  const el = e.target;
  if (!el.matches?.(FIELD)) return;
  if (isBig(el)) el.style.fontSize = `${bigFont(el.value)}px`;
  const goals = goalsFor(el, begin(el));
  if (goals) setGoals(goals, { quiet: true, draft: true }); // 算不出来的先不说，离开时再说
});
/** 离开这格：不成数的、算不出来的放回原来的 */
function finish(el) {
  const t = begin(el), was = last;
  typing = null;
  if (!setGoals(goalsFor(el, t, true) ?? t.goals, { draft: true })) setGoals(t.goals, { quiet: true, draft: true });
  if (hold && JSON.stringify(t.goals) !== JSON.stringify(c.state.goals)) edited(); // 真改了才存
  if (last === was && written(el) !== t.text) draw(); // 边打边算过了：只把这格写成规整的数
}
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || !e.target.matches?.(FIELD)) return;
  const el = e.target, t = begin(el);
  if (isBig(el)) el.value = t.text; else el.textContent = t.text;
  el.blur();
});
document.addEventListener('focusout', (e) => { if (e.target.matches?.(FIELD)) finish(e.target); });

// ---------- 分享：这一页的地址加 ?s=<短码>（同旧版 copyShare 的写法）；换旧版也带这个短码，旧版照样读（目标、设备、配方、外部供应、喷涂） ----------
const shareSearch = () => {
  const plan = c.sharePlanOf(last);
  const code = plan && encodeShare(plan);
  return code ? `?s=${code}` : '';
};
wireTopbar(undefined, {
  tool: 'calc',
  shareUrl: () => `${location.origin}${location.pathname}${shareSearch()}`,
  oldSearch: shareSearch,
  onShare: (r) => {
    if (r !== 'copied' && r !== 'shared') return;
    if (c.manualSpray(last)) toast('链接不含单行喷法');
    events.send('share', { detail: 'link' });
  },
});

// ---------- 别的页面改了科技选项、别的标签页存了设置 ----------
watch({
  onTech: (diff) => {
    if (hold) return;
    const p = pileOf(diff);
    if (p) ui.pile = Number(p);
    const changed = !c.state.gear && c.putTech(c.state, diff);
    if (changed) c.syncEnergy(c.state);
    if (p || Object.keys(diff).length) update();
    if (changed) save(c.state);
  },
  onState: () => { if (!hold) { load(); typing = null; closeOpen(); update(); } }, // 别的标签页换了方案：正在打的这格照新的算起
});
// 圣诞装饰（ui/xmas.js，过了季节不下）：左栏底下「生成一塔一物蓝图」上面的空处站几样摆件，每次打开随机挑。
// 飘雪（用户 12/25：四页都有）垫在右边整块（科技条、读数、表）最底下，表滚动时雪不跟着走
if (xmasOn()) import('../../ui/xmas.js').then(({ columnSet, buttonSnow, snowfall }) => {
  snowfall($('.cl-wide')); // 不加 xm-host：那一层会把表里的菜单关住（page.css 的 .cl-wide）
  columnSet($('.cl-left'), 0, () => $('.cl-lscroll'), () => $('.cl-hot'));
  buttonSnow($('.cl-left'), 144, '.cl-hot .hot');
});

// ---------- 地址里带来的：分享短码 ?s=、蓝图生成器带回来的 #plan=（读完去掉，刷新不再开） ----------
function bringBack(targets, p) {
  const tech = readTech();
  const r = c.bringBack(targets, p, tech);
  if (!r) return;
  if (r.unsupportedArray) return toast(`计算器还算不了${P.shown(r.unsupportedArray)}阵列`);
  if (r.none) { if (!r.share) toast('蓝图生成器的目标计算器里没有，没带回来'); return; }
  const before = c.state;
  c.state = r.state;
  hold = r.share;
  toast(r.share ? '换成了分享链接里的目标' : '换成了蓝图生成器的目标', () => {
    // 看分享时改过一下的（edited），那份方案的科技已经写进全站那份：一起换回去
    if (r.share && !hold) writeTech({ ...c.techOf(before), ...tech });
    c.state = before;
    ui.gi = 0;
    hold = false;
    save(before);
    closeOpen();
    update();
    undoGoals = null;
    $('.cl-toast').classList.remove('show', 'can');
  });
}
{
  const params = new URLSearchParams(location.search);
  if (params.has('s')) {
    const code = params.get('s');
    params.delete('s');
    const rest = params.toString();
    history.replaceState(null, '', location.pathname + (rest ? `?${rest}` : '') + location.hash);
    const p = decodeShare(code);
    if (p && !p.tower) bringBack(p.targets, p);
  }
  const m = /(?:^#|&)plan=([^&]*)/.exec(location.hash);
  if (m) {
    history.replaceState(null, '', location.pathname + location.search);
    try {
      const p = JSON.parse(decodeURIComponent(m[1]));
      if (Array.isArray(p?.targets)) bringBack(p.targets, p);
    } catch { /* 坏的方案当没有 */ }
  }
}
update();
if (!hold) {
  // 全站那份里还没有的几项（第一次打开）：照现在的记上
  const had = readTech();
  const miss = Object.entries(localTech).filter(([k]) => !(k in had));
  if (miss.length) writeTech(Object.fromEntries(miss));
  save(c.state);
  if (tiny && toastTimer === 0) toast('原产量太小，已调至 0.001');
  else if (merged && toastTimer === 0) toast('以前的几个页面并成了一页'); // 别盖住带入方案的提示
}
if (!/^zh/.test(LANG)) startLang().then(fitGoals);
