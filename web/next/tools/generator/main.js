// 蓝图生成器：挑目标、改每分钟多少和左栏的设置，后台线程（引擎，web/src/worker.js，新旧两版同一份）算出预告：这条线多大、
// 几条线、每组工厂几台；生成前中间是工序图、右边一栏珍奇和换配方（ext.js，外部供应在图上点）；点「生成蓝图」交给引擎排，进度、目前最好的一张写在页面上，
// 排好了中间换成布局图（draw.js，用到才下解码），右上角「复制蓝图」；排不了的写清哪里不行。
// 换旧版时带 ?s= 短码（share.js，同旧版），打开时读计算器带过来的 #plan=；设置标签的小注、太大时改用一塔一物、
// 第一次出无带蓝图的怎么用（dialogs.js）。画好的图能拖、能缩放、看楼层、看供电范围（board.js），右栏看用电分布；有带的图能「继续优化」。
// 通知照样图 16 占一会儿底栏。点物流站、工厂、带子，右栏换成详情（样图 12，detail.js 算、parts.js 画）；物流站的设置改了交给后台写进蓝图。
// 还没接的：往下翻、消耗类目标、分馏塔、一塔一物的满载
import { CATALOG } from 'nx:gen';
import { wireTopbar } from '../../ui/topbar.js';
import { html, inner, raw } from '../../ui/html.js';
import { wireBigNumber } from '../../ui/bignum.js';
import { tr, LANG } from '../../ui/lang.js';
/** 搜物品：中文名、外语页上的译名都认（同旧版） */
const hit = (name, q) => name.toLowerCase().includes(q) || tr(name).toLowerCase().includes(q);
import { openMenu } from '../../ui/menu.js';
import { openPicker } from '../../ui/picker.js';
import { targetBlock } from '../../ui/panel.js';
import { gridOf } from '../../ui/picker-grid.js';
import { showTip, hideTip } from '../../ui/dialog.js';
import { phoneBar, blueprintScreen, phone } from '../../ui/phone.js';
import { revealDetail } from '../../ui/canvas.js';
import { xmasOn } from '../../ui/season.js';
import { readHandoff } from '../../../src/handoff.js';
import { entryNow, notrack } from '../../../src/entry.js';
import { engineSiteAllowed } from '../../../../src/plan/engine.js';
import { needsGroundLoop } from '../../../../src/fractionate/tech.js';
import { FRAC_RECIPE, consumeMode, launchMode, fracMode, pilesOf, foldsOf, CONSUME, CONSUME_TIP, CONSUME_NO, FRAC_TILE, LAUNCH_RECIPE, FUEL_RECIPES, COUNT_DEFAULT, useTarget, fuelOf, gridTarget, energyPer, energyCount, energyStep, LAUNCH_UNIT } from './consume.js';
import { drawMonitorIP } from '../../../src/monitor-ip.js';
import { createEngine } from './engine.js';
import { DSQ } from '../../lib/links.js';
import { scheme } from '../../ui/scheme.js';
import { aimMenus } from '../../ui/menu-aim.js';
import * as X from './ext.js';
import { graphCam } from './graph-cam.js';
import { graphHover } from './graph-hover.js';
import { load, save as store, paramsOf, reportParams, writeTech, watchTech, sprayParts, sprayValue, autoSorterOn, canAutoSort, lastUses, saveUses, oldAspect, rareAllOn, FRESH } from './state.js';
import { forecastProblem } from '../../../src/forecast.js';
import * as G from './globe.js';
import { plotOf } from '../../../../src/planet/plots.js';
import { createGlobe } from './globe-run.js';
import { slowPaste } from './globe-view.js';
import { wirePlotDrag } from './globe-drag.js';
import { coarseMs } from '../../../src/estimate-speed.js';
import { ACID, calcPlan, takeLink, applyLink, shareCode, beltsOf, towerRate, pruneRecipes } from './share.js';
import { HELP, bigDialog, howtoDialog, lateDialog } from './dialogs.js';
import { picsReady } from '../../ui/icon.js';
import * as P from './parts.js';
import { num, rate3, readAmount } from '../../lib/format.js';
import { extraTip } from '../../../src/extra-note.js';
import { cutPlan } from '../../../src/big-note.js';

const byId = new Map(CATALOG.map((x) => [x.id, x]));
const idOfName = new Map(CATALOG.map((x) => [x.name, x.id]));
/** 物品面板的那份：打包时算好的（nx:gen）；计算器带来了新物品（defs）的，后台回来新的一份再换（同旧版） */
let CAT = CATALOG;
/** 计算器带来的新物品先认下名字（目标是它们的不丢）；它们在物品面板的哪一格等后台回 catalog */
const addDefs = (defs) => {
  for (const x of defs?.items ?? []) {
    if (byId.has(x.ID)) continue;
    byId.set(x.ID, { id: x.ID, name: x.Name, page: 1, row: 0, col: 0, status: 'ok' });
    idOfName.set(x.Name, x.ID);
  }
};
const nameOf = (id) => byId.get(id)?.name ?? `物品 ${id}`;
const came = entryNow(); // 怎么进来的：地址里的方案拿掉之前读，上报那块下来了再发（begin）
const link = takeLink(); // 地址里带来的方案（先拿出来，读完设置再放进去）
if (link?.defs) addDefs(link.defs);
const st = load((id) => byId.has(id) && byId.get(id).status !== 'raw', !!link);
/** 换了目标、计算器带过来的：按引擎的建议把要原油精炼厂这类的中间产物先设成外部供应（同旧版 autoSuggest） */
let suggest = false;
const save = () => store(st);
if (st.defs) addDefs(st.defs);
let linkNote = !link && location.hash.startsWith('#plan=') ? '带来的目标无效，未换方案' : '';
/** 带过来的方案每样东西的配方都带了：第一次回来的产线里，和默认一样的、只有一种的去掉，只留真正换过的（同旧版 pruned） */
let prune = false;
/** 带过来时说了到了就排（auto，DSQ 这样带；计算器带 auto: false）：外部供应补好、预告回来后自动排一次（同旧版 handoff.auto） */
let autoRun = false;
if (link) {
  if (G.globeOn(st)) { G.leave(st); st.lat = 'equator'; st.layout = 'line'; } // 带来的是一份普通的目标
  const missing = applyLink(st, link, byId);
  suggest = prune = true;
  autoRun = !!link.auto && !missing;
  // 没带珍奇设置的（计算器带来的）：这次打开照那边的配方，只把氢、重氢默认改成外部供应（同旧版 rareParams 的 'gas'）；不存，刷新后照自己的
  if (link.rare == null) st.gas = true;
  save();
  linkNote = missing ? `带过来的目标里有 ${missing} 样这里不认识，请在左上角重新选` : '';
}
/** 这条线的硫酸现在是不是默认从外面送来（去旧版时写明） */
const acidOn = () => (ui.chain?.autoExt ? ui.chain.autoExt.includes('硫酸') : !!st.rare && !st.rareOff.includes(ACID)); // 刚换目标、这条线还没算回来：没关过就照开的写
const restoreRate = wireBigNumber();
wireTopbar(undefined, {
  tool: 'gen',
  oldSearch: () => { const c = shareCode(st, idOfName, oldAspect(), acidOn()); return c ? `?s=${c}` : ''; },
});
// 同一个标签页里又带来一份方案（计算器再点了一次「生成蓝图」）：重新打开，照新方案来（同旧版）
addEventListener('hashchange', () => { if (readHandoff(location.hash)) location.reload(); });

const $ = (s) => document.querySelector(s);
/** 往格子里填：和上次一样的不重画（指着的标签、按钮不被换掉）；正在里面打字的（大数字）也先不重画，免得光标和打了一半的数没了。
 *  键盘停在里面某个按钮上的，重画后停回同一个（同样的 data-act 和 ext / uses / v），按空格换开关不会跳回页顶 */
const drawn = new Map();
const focusKey = (b) => ['act', 'ext', 'uses', 'v', 'name'].map((k) => b.dataset?.[k] ?? '').join('|');
const put = (k, h) => {
  const el = $(`[data-slot="${k}"]`), v = inner(h), a = document.activeElement;
  if (!el || drawn.get(k) === v) return;
  // 整颗星可能正拖着；行列提交时要更新说明，也要留着两个输入框让 Tab 接着走。
  // 图下面那格：后台补来对比线时，蓝图字符串框里选中的字、焦点都留着。
  if ((k === 'res' && el.firstElementChild) || (k === 'view' && v.includes('class="gn-gm"') && el.querySelector('.gn-gm')) ||
      (k === 'opts' && v.includes('class="gn-num"') && el.firstElementChild)) {
    into(el, h);
    drawn.set(k, v);
    return;
  }
  const typing = a && el.contains(a) && (a.isContentEditable || a.matches('input, textarea:not([readonly]), select'));
  if (typing && !(k === 'strip' && el.firstElementChild)) return; // 那排十格一处一处改，正在填的数不动
  if ((k === 'strip' || k === 'xside') && el.firstElementChild) { // 那排十格、右栏只改变了的几处：开着的菜单淡出去、开关换颜色有过渡，不是整块一下子换掉
    const t = document.createElement('template'), was = [...el.querySelectorAll('.gn-rv')].map((e) => e.textContent);
    t.innerHTML = v;
    morph(el.firstElementChild, t.content.firstElementChild);
    drawn.set(k, v);
    el.querySelectorAll('.gn-rv').forEach((e, i) => { if (was[i] != null && was[i] !== e.textContent) fx(e, SOFT, 200); });
    return stripAria();
  }
  const back = a && a !== el && el.contains(a) && a.dataset?.act ? focusKey(a) : null;
  el.innerHTML = v;
  drawn.set(k, v);
  if (back) [...el.querySelectorAll('[data-act]')].find((b) => focusKey(b) === back)?.focus({ preventScroll: true });
};
// ---------- 动画（照旧版：淡入带一点位移 0.12–0.22 秒、换位置 0.3 秒；缓动同全站 --ease、--ease-move；系统设了减少动态就不动） ----------
const still = matchMedia('(prefers-reduced-motion: reduce)');
const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)', EASE_MOVE = 'cubic-bezier(0.77, 0, 0.175, 1)';
const fx = (el, frames, ms = 200, o = {}) => (el?.animate && !still.matches ? el.animate(frames, { duration: ms, easing: EASE, ...o }) : null);
const FADE = [{ opacity: 0 }, { opacity: 1 }], SOFT = [{ opacity: 0.3 }, { opacity: 1 }], RISE = [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }];
/** 工序图 ↔ 画好的图换过来时（同旧版换页的 ph-in）：画布里新的那层淡入，右栏从右边滑进来，左下角、复制那格淡入，换配方那行往上浮出来 */
function swapIn() {
  if (still.matches) return;
  const p = pre();
  fx(p ? $('.gn-xcv') : $('.gn-board'), FADE, 200);
  if (p) fx($('.gn-xside'), [{ opacity: 0.4, transform: 'translateX(28px)' }, { opacity: 1, transform: 'none' }], 220);
  for (const e of document.querySelectorAll('.nx-left > [data-slot="go"] > :not(.gn-tb, .gn-back), .gn-copy > *, [data-slot="bar"] > .nx-cbar')) fx(e, SOFT, 200);
  fx($('.gn-tb, .gn-back'), RISE, 220);
}
/** 工序图换了样子（改了外供、换了配方）：同一样东西的卡片从原来的地方挪过去，新出来的淡入，连线跟着淡入 */
function flipStart() {
  const g = $('.gn-xg');
  return g?.animate && !still.matches ? { g, at: new Map([...g.querySelectorAll('.gn-xc')].map((c) => [c.querySelector('.gn-xt')?.textContent, c.getBoundingClientRect()])) } : null;
}
function flipEnd(b) {
  const g = $('.gn-xg');
  if (!b || !g || g === b.g) return;
  const z = g.getBoundingClientRect().width / parseFloat(g.style.width) || 1; // 屏幕上一像素是图里几像素（全图的缩放乘上滚轮放大的）
  let moved = false;
  for (const c of g.querySelectorAll('.gn-xc')) {
    const r0 = b.at.get(c.querySelector('.gn-xt')?.textContent), r = c.getBoundingClientRect();
    if (!r0) { fx(c, FADE, 200); continue; }
    const dx = (r0.left - r.left) / z, dy = (r0.top - r.top) / z;
    if (Math.abs(dx) + Math.abs(dy) < 1) continue;
    moved = true;
    fx(c, [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], 300, { easing: EASE_MOVE });
  }
  if (moved) fx(g.querySelector('.gn-xl'), FADE, 300);
}
/** 把 a 改成 b 的样子：同一种标签、同样多的子节点就只改属性和字，不然整个换掉。格子上开着、收着的记号（open、shut）留着 */
function morph(a, b) {
  if (!b) return;
  if (a.nodeType !== b.nodeType || a.nodeName !== b.nodeName) return a.replaceWith(b);
  if (a.nodeType === 3) { if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue; return; }
  if (a.nodeType !== 1) return;
  const keep = ['open', 'shut'].filter((c) => a.classList.contains(c));
  for (const { name } of [...a.attributes]) if (!b.hasAttribute(name) && !(name === 'style' && a.nodeName === 'TEXTAREA')) a.removeAttribute(name); // 玩家拉高的框照留
  for (const { name, value } of [...b.attributes]) if (a.getAttribute(name) !== value) a.setAttribute(name, value);
  if (a.nodeName === 'INPUT' && a !== document.activeElement && a.value !== b.value) a.value = b.value; // 编辑过以后只改属性清不掉行列
  for (const c of keep) a.classList.add(c);
  const ka = [...a.childNodes], kb = [...b.childNodes];
  if (ka.length !== kb.length) return a.replaceChildren(...kb);
  ka.forEach((n, i) => morph(n, kb[i]));
}
/** 往一格里填，和上次差在哪只改哪 */
function into(el, markup) {
  const box = el.cloneNode(false);
  box.innerHTML = inner(markup);
  morph(el, box);
}
const show = (k, on) => { const el = $(`[data-slot="${k}"]`); if (el) el.hidden = !on; };
/** 生成前（开场、生成中）：画布里是工序图，右边一栏珍奇和换配方（用户 12/19 晚：外部供应不再单开一块） */
const pre = () => ui.look === 'open' || ui.look === 'run';
const root = $('.gn'), canvas = $('.gn-canvas');
const narrow = blueprintScreen();
/** 页面现在的样子和数：fc 预告、sc 原理图怎么摆、res 排好的结果、drawn 画好的图、run 生成中 */
const ui = { look: 'open', peek: 'plan', fc: null, sc: null, res: null, drawn: null, str: '', run: null, copied: false, err: null, chain: null,
  floor: 'all', rail: 'yield', pwMode: 'work', cover: false, side: null, note: null, rustOff: false, uses: lastUses(st) };
/** 画好的图放在画布里看（board.js，和解码那块 draw.js、右栏详情 detail.js 一起用到才下） */
let board = null, D = null, PN = null, B = null, FL = null;
/** 圣诞装饰（festive.js）：过了季节不下。每次重画以后补一遍灯 */
let paintXmas = () => {};
if (xmasOn()) import('./festive.js').then((m) => { paintXmas = m.festive({ root, canvas }); paintXmas(); });
/** 第几次生成（上报串起来用，同旧版）：planSeq 正在排的、shownSeq 图上这张、copiedSeq 复制过的、likedSeq 点过赞的；sent 上报带的设置（state.js 的 reportParams） */
let planSeq = 0, shownSeq = 0, copiedSeq = 0, likedSeq = 0, sent = null, seqTop = 0;
/** 下一张的编号：全球回头看排好的图时 planSeq 会变回那一张的，新的一张从最大的往后数 */
const nextSeq = () => { planSeq = seqTop = Math.max(seqTop, planSeq) + 1; };
/** broken：Rust 引擎的 wasm 取不到（页面已经改回 JS），上报时记一次，免得看着像本来就照 JS 排的（同旧版 engineOf） */
const reportCtx = (seq = planSeq) => ({ seq, benchMs: runBenchMs, params: sent, machines: ui.fc?.machines ?? null, broken: st.rust === '1' && ranOff });
const forReport = (params) => reportParams(params, { rust: st.rust === '1' && !ui.rustOff && RUST_SITE, xmas: xmasOn() });
/** 上报那块（report.js）：与后台代码一起取（不挡首屏），之后上报都等它；取的时候顺便接上「页面脚本出错也报」 */
let RP = null;
const rep = () => (RP ??= import('./report.js'));
/** 记下正在做哪一步：整页崩了下次打开补报（web/src/alive.js）。页面自己没在排、没在画的时候，写后台在做的（doing：测速、热身、再排一张、拼整颗星） */
let atStep = 'open', doing = null;
function mark(step = atStep) {
  atStep = step;
  const now = step === 'plan' || step === 'draw' ? step : doing ?? step, targets = now === 'plan' || now === 'draw' ? sent?.targets : null;
  rep().then((r) => r.live(now, targets));
}
/** 后台说它开始做什么、做完了（null） */
function setDoing(what) {
  doing = what;
  mark(!what && atStep === 'open' ? 'idle' : atStep);
}
/** 这张图能继续优化时，是用哪份设置排的（同旧版 improveKey；设置改了就对不上）；planKey 是正在排的那份 */
let improveKey = null, planKey = null;
const keyOf = (p) => { const { again, monitorIP, big, calcCount, ...same } = p; return JSON.stringify(same); }; // big：整条排太慢改切块排时带的（同旧版 paramsKey）；calcCount：关了「冗余设计」的
const nameToId = (name) => idOfName.get(name);
/** 控制台里 await dspEngineStats() 看后台线程和各帮手线程用的哪份搜索引擎、退回 JS 几次和原因（同旧版） */
const statsWaits = new Map();
let statsSeq = 0;
window.dspEngineStats = () => new Promise((ok) => {
  if (!engine.ready) return ok(null);
  statsWaits.set(++statsSeq, ok);
  engine.send({ type: 'engineStats', id: statsSeq });
});
/** 控制台里看页面现在的数（排查用） */
globalThis.dsphcGen = ui;

// ---------- 后台线程 ----------
const engine = createEngine(onMessage, { engine: () => (st.rust === '1' && !ui.rustOff ? 'rust' : 'js'), benchMs: () => benchMs });
let catId = 0;
let fcId = 0, fcTimer = 0, reqId = 0, raf = 0;
let fcWait = false, chainReady = false, queued = false, sized = false; // sized：排着队的这一次，太大的线要先问（玩家自己点的「生成蓝图」；弹窗、报错页上替他换好重排的不问）
/** 预告和产线共用编号。后台刚启动时立即问，连续改数时等 200 毫秒，期间不接旧的外供建议。 */
function forecast({ immediate = false } = {}) {
  clearTimeout(fcTimer);
  const id = ++fcId;
  fcWait = true;
  chainReady = false;
  globe.touch();
  if (suggest) ui.chain = null; // 换了目标，旧卡片和右栏不能再点
  if (!engine.ready) return; // 下载好后 begin 会拿最新的设置问一次
  const send = () => (globe.on() ? engine.send({ type: 'globe', id, params: globe.askPlan() }) : askBoth(id)); // 全球：先问勾上的几块各做多少，再问选中那块
  if (immediate) send();
  else fcTimer = setTimeout(send, 200);
}
function askBoth(id) {
  const p = globe.on() ? globe.viewParams() : null;
  if (globe.on() && globe.error) onMessage({ type: 'forecast', id, data: { error: globe.error } });
  else engine.send({ type: 'forecast', id, params: p ?? paramsOf(st) });
  if (pre() || suggest || prune || autoRun) engine.send({ type: 'chain', id, params: p ?? chainParams() });
}
/** 产线（生成前的工序图、按建议补）：参数同预告，目标照每分钟（一塔一物框里是几带） */
const chainParams = () => ({ ...paramsOf(st), targets: st.targets.map((t) => ({ target: t.id, rate: t.rate > 0 ? t.rate : 60 })) });
/** 一问一答的（一塔一物排不排得了）：id 另起一段，回来时交给等着的 */
const asks = new Map();
let askId = 1e6;
const ask = (type, params) => new Promise((ok) => { const id = ++askId; asks.set(id, ok); engine.send({ type, id, params }); });
function onMessage(m) {
  if (patchWaits.has(m.id) && (m.type === 'patched' || m.type === 'result')) { // 改物流站：后台出错时回的是 result
    patchWaits.get(m.id)(m.data ?? { error: '后台没回话' });
    patchWaits.delete(m.id);
    return;
  }
  if (asks.has(m.id) && ['forecast', 'chain', 'globe', 'globeJoin', 'result'].includes(m.type)) { // result：后台出错时回的
    asks.get(m.id)(m.data);
    asks.delete(m.id);
    return;
  }
  if (m.type === 'chain' && m.id === fcId) return onChain(m.data);
  if (m.type === 'globe' && m.id === fcId) {
    globe.takePlan(m.data);
    if (!pre()) render(); // 正看着排好的一块：产量、能不能复制照新的写
    return askBoth(m.id);
  }
  if (m.type === 'forecast' && m.id === fcId) {
    ui.fc = m.data;
    fcWait = false;
    // 能源阵列在填写行列时已同步座数，不能再用预告的功率覆盖。
    const g = gridTarget(st), f = m.data;
    if (g && !energyPer(st, st, g) && f && !f.error) {
      const v = f.output ? +f.output.total.toFixed(1) : f.machines;
      if (v > 0 && v !== g.rate) { g.rate = v; save(); }
    }
    try {
      ui.sc = m.data?.graph ? scheme(m.data.graph) : null;
    } catch {
      ui.sc = null;
    }
    if (ui.look === 'open') render();
    else renderStrip();
    autoGo();
  } else if (m.type === 'progress' && m.id === reqId && ui.run) {
    if (m.drawn) clearTimeout(beltTimer); // 已经有一张能用的了，只是产量差一点、在再排（worker/judge.js 的 yieldGuard，自己有时限）
    // 切块没排成、回头整条排（worker/run.js 的 run）：从这里计时，「接着排」也别再切；前面用掉的算进说的用时。接着排的排到底，不再计时（同旧版）
    if (m.clock && direct() && !forced) startClock(reqId, { ...lastParams, big: '0' }, false, performance.now() - ui.run.t0 + ui.run.base);
    // 后台可能在两帧之间延长估时。先按上一次估时判一次，已经超时就不跳回百分比。
    const r = ui.run;
    runPct();
    if (m.over) r.over = true;
    if (m.reest) { // 换了一种排法（改切块、产量不够再排、压行、跨线）：照这一步的新预计重算，超过了旧预计的也算（同旧版 est0）
      r.over = false;
      if (!(m.est > 0)) r.est = 0;
    }
    if (!r.over && Number.isFinite(m.est) && m.est > 0) {
      const first = !r.est;
      r.est = m.est * 1000;
      if (first && !planet()) { put('stats', P.statsRow(P.statsRun(runStats()))); renderBar(); }
    }
    // 做完几成（大图排第几张、拼图、最后检查，worker/big.js 的 bigMake）：没带的照上一次（同旧版把每条进度并进去）
    if ('search' in m) r.search = m.search;
    if ('finish' in m) r.finish = m.finish;
    // 现在在做哪一步（产量不够再排、压到 50 行、跨线第几轮、大图排第几张……）：写在底栏右边，读屏念一次；空串是这一步做完了
    if ('stage' in m && (m.stage || '') !== r.stage) {
      r.stage = m.stage || '';
      if (r.stage) put('live', r.stage);
      if (ui.peek === 'layout' && !r.model) render();
      else renderBar();
    }
    syncProgress();
    if (m.best != null && m.feasible) setRunStat('space', Math.round(m.best * 100)); // 还有带子接不上的不写（同旧版「目前最好」）
  } else if (m.type === 'preview' && m.id === reqId && ui.run && m.model) {
    setRunStat('best', `${m.model.width}×${m.model.height}`);
    ui.run.model = m.model; // 目前最好的那张（底栏「布局图」看它）
    if (ui.peek === 'layout') peekLater();
  } else if ((m.type === 'result' || m.type === 'inspected') && m.id === reqId) {
    onResult(m.data).then(() => globe.took());
  } else if (m.type === 'improved' && m.id === reqId) {
    onImproved(m.data);
  } else if (m.type === 'bare') {
    // 后台照计算器的台数另排了一张，给产量那页比；这张图已经不在的不要（继续优化没换时还是原来那张）
    if ((m.id !== reqId && m.id !== ui.res?.at) || !ui.res?.more) return;
    if (!m.data) return; // 照计算器的台数排不成
    ui.res.other = shown.other = m.data;
    if (ui.look === 'done' && ui.drawn) { renderRail(); renderRes(); } // 图还没画完就到了的：画完一起画，先画会把右栏收掉一下
  } else if (m.type === 'engineState') {
    rustState(m.state);
  } else if (m.type === 'engineFail') {
    rustFailed();
  } else if (m.type === 'catalog' && m.id === catId && Array.isArray(m.list)) {
    CAT = m.list;
    for (const x of m.list) { byId.set(x.id, x); idOfName.set(x.name, x.id); }
    render();
  } else if (m.type === 'paused') {
    onPaused(m.id, { up: m.upgrade, need: m.need, ext: m.ext });
  } else if (m.type === 'doing') {
    setDoing(m.step);
  } else if (m.type === 'bench') {
    benchMs = m.ms;
    reforecast(); // 测完速（开页时发的 bench），预计用时按这台电脑的快慢重算（同旧版）
  } else if (m.type === 'engineStats') {
    statsWaits.get(m.id)?.(m.data);
    statsWaits.delete(m.id);
  } else if (m.type === 'crash') {
    if (ui.run) { const c = reportCtx(); rep().then((r) => r.reportFail('crash', m.message || '后台线程崩了', null, c)); }
    clearTimeout(fcTimer);
    clearTimeout(rustTimer);
    queued = autoRun = false; // 重试只重算预告，要生成得再点一次
    rustReady = chainReady = false;
    ui.fc = ui.sc = ui.chain = null;
    ui.err = { title: m.message };
    // 旧线程不会再回话。解除正在等它的操作，进度和迟到的结果照「停下」处理。
    for (const done of asks.values()) done(null);
    for (const done of statsWaits.values()) done(null);
    for (const done of patchWaits.values()) done({ error: m.message });
    asks.clear();
    statsWaits.clear();
    patchWaits.clear();
    stale();
  }
}

/** 产线回来了：要按建议补的，把引擎建议的中间产物（要原油精炼厂这类）设成外部供应，再问一遍预告（同旧版 onChain 的 autoSuggest） */
function onChain(d) {
  ui.chain = d ?? { error: P.LOAD_ERROR };
  if (globe.on()) Object.assign(planetSide, { at: st.globe.at, chain: ui.chain });
  if (!d || d.error) {
    suggest = prune = autoRun = false;
    if (pre()) render();
    autoGo();
    return;
  }
  if (suggest) {
    suggest = false;
    const add = (d.suggested ?? []).filter((n) => !st.ext.includes(n));
    if (add.length) {
      st.ext.push(...add);
      ui.chain = null; // 工序图对不上了（刚补的还没画成虚线框）：等下面再问的那份
      save();
      toast(`${add.join('、')}改成从外面送了`);
      forecast(); // 补好后重问，之前的预告可能还报错
      if (ui.look === 'open') render();
      return;
    }
  }
  if (prune) {
    prune = false;
    if (pruneRecipes(st, d)) save();
  }
  chainReady = true;
  if (pre()) render();
  autoGo();
}
/** 只用来画图的产线不用等；要补外供或清配方时，等产线一起回来。 */
const waiting = () => fcWait || suggest || prune || (autoRun && !chainReady);
const pending = () => engine.ready && waiting() && (!!ui.fc || queued);
function autoGo() {
  if ((!queued && !autoRun) || waiting() || !ui.fc) return;
  const checkSize = autoRun || sized;
  queued = autoRun = sized = false;
  if (!ui.fc.error) generate({ checkSize });
}
/** 现在是不是直接生成（太大要先问只管这种，用户 12/19：一塔一物了还问要不要用一塔一物） */
const direct = () => st.layout === 'line' && !consumeMode(st);

/** 太大的线点了「生成蓝图」：先算一塔一物排不排得了（科技换成高科技（黑雾）、每分钟折成几带，同旧版 routeParams），再弹窗问 */
let checking = null;
async function askBig() {
  const id = fcId;
  if (checking === id) return;
  checking = id;
  const { many, check, go } = await towerRoute();
  if (checking === id) checking = null;
  if (engine.failed || id !== fcId) return;
  bigDialog({
    machines: ui.fc?.machines ?? 0, check, many,
    cut: cutOn() ? cutPlan(ui.fc?.big) : '', // 为什么不能切成块排（同旧版 askBig）；用不了 Rust 引擎的，换什么都切不了，不写
    onForce: () => generate(),
    onTower: go,
  });
}
/** 改用一塔一物会排的那份（同旧版 routeParams）：科技换成高科技（黑雾）、每分钟折成几带；check 一塔一物排不排得了（多个目标的不算），go 换过去出图 */
async function towerRoute() {
  const many = st.targets.length > 1, t = st.targets[st.sel] ?? st.targets[0];
  const route = { ...st, layout: 'tower', full: '0' }; // 满载是另一种算法，产量不照要的来（同旧版 routeParams）
  const names = P.useTune(route, 3);
  const belts = beltsOf(t.rate, route);
  route.targets = [{ ...t, belts }];
  const check = many ? null : await ask('forecast', paramsOf(route));
  const go = () => {
    P.useTune(st, 3);
    st.layout = 'tower';
    st.full = '0';
    st.targets = [{ ...t, belts }];
    st.sel = 0;
    writeTech(st, names.filter((k) => SYNCED.has(k)));
    save();
    ui.fc = check; // 刚才算过的那份就是一塔一物的预告
    ui.sc = null;
    generate();
    forecast();
  };
  return { many, check, go };
}

// ---------- 画 ----------
function look(name) {
  const swap = (ui.look === 'open' || ui.look === 'run') !== (name === 'open' || name === 'run');
  if (name !== 'run') ui.peek = 'plan'; // 「布局图」只在生成中看目前最好的那张
  if ((name === 'open' || name === 'run') && ui.look !== name) {
    clearCopy();
    resetFloor();
    ui.cover = false;
    board?.cover(false); // 画布上的供电圈跟着收（Astra 12/19：底栏关了，圈还在）
    ui.side = null;
    big(false);
  }
  mark(name === 'run' ? 'plan' : 'idle');
  ui.look = name;
  render();
  if (swap && !planet()) swapIn();
}
/** 全球、画布上看的是整颗星（没有放大看着哪一块）：不管排没排，页面都是同一个样子 */
const planet = () => globe.on() && globe.planet;
/** 目标框改的是哪个数：一塔一物几带（满载几座），别的每分钟（发电阵列另记座数） */
const goalKey = () => (st.layout === 'tower' && !consumeMode(st) ? (st.full === '1' ? 'stations' : 'belts') : 'rate');
const amountNow = () => {
  const t = (globe.on() ? globe.goal.st : st).targets[st.sel];
  return energyPer(st, st, t) ? energyCount(st, st, t) : t[goalKey()] ?? 1;
};
function setAmount(v) {
  const g = st.targets[st.sel];
  if (energyPer(st, st, g)) g.n = Math.max(1, Math.round(v));
  else if (launchMode(st, g) && COUNT_DEFAULT[g.id]) g.rate = Math.max(1, Math.round(v)); // 按座、按台填的阵列只有整数
  else g[goalKey()] = v;
  dropGrid(g);
  globe.ownRate();
  changed();
}
/** 目标数自己改了：几排 × 几列清掉，不然后台又按排法把数写回来 */
const dropGrid = (g) => { delete g.rows; delete g.cols; };
// 左栏的几排 × 几列、「研究站」菜单里的层数：改完（回车、点别处）才算
document.addEventListener('change', (e) => {
  const el = e.target.closest?.('.gn-num[data-k]');
  if (!el) return;
  if (el.dataset.k === 'labstack') {
    const v = Math.min(P.LAB_MOST, Math.max(1, Math.round(Number(el.value)))), same = !el.value || v === Number(st.labstack);
    el.value = same ? st.labstack : v; // 清空了、填过头的也写回来
    if (same) return;
    st.labstack = v;
    return changed({ tech: ['labstack'] });
  }
  const t = useTarget(st);
  if (!t) return;
  const key = el.dataset.k === 'grid-rows' ? 'rows' : 'cols';
  drawn.delete('opts'); // 取整后可能和上次一样，也要把框里的值改回来
  const v = Math.round(Number(el.value));
  if (v >= 1) t[key] = v; else delete t[key];
  changed();
});
/** 「分馏阵列排法」这一项有没有：目标里有重氢、重氢选了分馏塔（配方 115）、不用地面回路（同旧版 toggleFracEngine） */
const fracOn = () => st.targets.some((t) => t.id === 1121) && Number(st.recipes[1121]) === 115 && !needsGroundLoop(st);
/** 现在正好是一键换整套里的哪一套（左栏科技选项那行写它），都不是给空 */
const presetName = () => P.TUNES[P.tuneOf(st)]?.[0] ?? '';
// 设置不合适仍给具体原因。阵列和一塔一物本来就不画整条工序图。
const graphFailed = () => engine.failed || (ui.look === 'open' && !!ui.chain?.error && !fcWait && !ui.fc?.error && !ui.fc?.frac && st.layout !== 'tower' && !consumeMode(st));
/** 读数（宽屏在底栏，窄屏在顶上一排）：生成中用时和现在最好的；生成前这条线多大（一塔一物、阵列各写各的）；画好后这张图的样子 */
function readCells() {
  const L = ui.look, tower = st.layout === 'tower' && !consumeMode(st);
  if (ui.run && (L === 'run' || ui.run.improve)) return P.statsRun(runStats());
  if (L === 'open' || L === 'run' || !ui.res || !ui.drawn) { // 没排成、没有图的，照写预告
    const fc = tower && fcWait ? null : ui.fc;
    const fracT = st.targets.some((t) => fracMode(st, t)), arrayName = fc?.byFactory?.[0]?.name ?? '阵列', unitOf = arrayUnit();
    return tower ? P.statsTower(fc, st) : fc?.frac && !fc.error ? (fracT ? P.statsFrac(fc) : P.statsConsume(fc, arrayName, unitOf)) : P.statsOpen(fc, ui.sc, { flat: st.layout === 'flat' });
  }
  return P.statsDone(ui.res, ui.drawn.size);
}
/** 顶上那排：用不到的机器不列。换了目标、预告还没回来时照上一次的，不会先摆满再缩 */
function renderStrip() {
  if (ui.fc && !fcWait && !globe.on()) saveUses(st, ui.uses = P.usedKinds(ui.fc));
  put('strip', P.techStrip(st, { canAuto: canAutoSort(st), auto: autoSorterOn(st), uses: globe.on() ? null : ui.uses, frac: !globe.on() && fracOn() })); // 全球：几块共用，全列上
}
/** 左上角的目标。全球：改的是画布上选中的那块，样子一样；勾了好几块的写上是哪块，正在排的时候先不给改 */
function renderGoal() {
  const g = globe.on() ? globe.goal : null;
  if (g?.none) put('goal', targetBlock({ name: null, empty: '先勾一个位置' }));
  else if (g) put('goal', P.goalBlock(g.st, nameOf, { label: g.name ? `目标产物 · ${g.name}` : undefined, lock: g.lock }));
  else put('goal', P.goalBlock(st, nameOf, { solarMW: ui.fc?.chainItems?.[0] === 2205 ? ui.fc.output?.total : null, pair: ui.fc?.tower?.per === 2, perMin: st.targets.length ? towerRate(st, st.targets[st.sel] ?? st.targets[0], ui.fc) : 0 }));
}
/** 全球生成前的右栏：左上角那块的珍奇和换配方，和直接生成一样。at 是哪块的产线，还没问过这块（点了别的块复制）就问一次 */
const planetSide = { at: null, chain: null, asked: null };
function putPlanetSide() {
  const { key, st: own, lock, none } = globe.goal, known = planetSide.at === key;
  put('xside', X.extSide(known && !none ? planetSide.chain : null, own, nameOf, { launch: consumeMode(own), lock }));
  if (known || none || lock || !engine.ready || !chainReady || planetSide.asked === key) return;
  planetSide.asked = key;
  ask('chain', globe.viewParams() ?? chainParams()).then((chain) => {
    planetSide.asked = null;
    if (!planet() || globe.goal.key !== key) return;
    Object.assign(planetSide, { at: key, chain });
    render();
  });
}
/** 看整颗星时的画布、右栏、左下角 */
function renderPlanet() {
  const { stage } = globe, broken = engine.failed;
  put('stats', P.statsRow(globe.reads));
  put('go', globe.running ? P.goRun(runPct()) : stage === 'join' ? P.goGlobe(stage) : globe.whole ? P.goPlanet(globe.secs)
    : P.goOpen(ui.fc, { sub: globe.sub, failure: broken, queued, pending: pending() }));
  put('msg', broken ? P.graphRetry() : '');
  show('msg', broken);
  put('view', broken ? '' : globe.map());
  hover.refresh();
  const made = stage === 'whole' || stage === 'apart'; // 用电、运什么排完才写（用户 12/27）
  if (made) put('xside', html`<div class="nx-scroll">${globe.parts()}${globe.mod()}${globe.ledger()}</div>`);
  else putPlanetSide();
  $('[data-slot="xside"]').setAttribute('aria-label', made ? '总账' : '珍奇和换配方');
  show('xside', true);
}
const arrayUnit = () => (st.targets.some((t) => LAUNCH_UNIT[t.id] === '座') ? '座' : '台');
function render() {
  const L = ui.look, tower = st.layout === 'tower' && !consumeMode(st);
  const fc = fcWait && (tower || ui.fc?.error) ? null : ui.fc, whole = planet();
  root.dataset.look = canvas.dataset.look = whole ? 'open' : L;
  root.classList.toggle('gn-planet', whole);
  renderGoal();
  const counts = L === 'done' || L === 'error' ? ui.drawn?.counts ?? null : null;
  const tech = P.techFold({ open: ui.techOpen, preset: presetName(), list: P.techList(st, fc, counts), note: L === 'open' || L === 'run' });
  put('opts', P.optionRows(st, { frac: fracOn(), fc: ui.fc, tech, plots: globe.on() ? G.picked(st).map((p) => p.data) : null, own: !globe.on() ? st : globe.goal.none ? null : globe.goal.st, kept: extraOff() }));
  renderStrip();
  const near = globe.on() && !whole;
  root.classList.toggle('gn-in', near && pre()); // 工序图往下让一行，不压住「返回」
  put('near', near ? P.nearHead() : '');
  show('near', near);
  if (whole) renderPlanet();
  else if (L === 'open' || L === 'run') {
    const fracT = st.targets.some((t) => fracMode(st, t)), arrayName = fc?.byFactory?.[0]?.name ?? '阵列', unitOf = arrayUnit();
    put('stats', P.statsRow(readCells()));
    const empty = !st.targets.length;
    const back = L === 'open' && ui.back && hasResult() ? P.goBack(ui.back.size)
      : L === 'open' && direct() && !pending() && !graphFailed() && P.upgradesOf(fc?.upgrade).length ? P.goAhead(fc.upgrade) : '';
    put('go', L === 'run' ? P.goRun(runPct(), false, runEta()) : html`${back}${P.goOpen(fc, { sub: globe.on() ? globe.sub : '', direct: direct(), empty, failure: graphFailed(), queued, pending: pending() })}`);
    const kind = fc?.byFactory?.[0]?.name ?? '工厂';
    const towers = (fc?.tower?.stack ?? 1) * (fc?.tower?.sheets ?? 1) * (fc?.tower?.per ?? 1); // 一塔一物一共几座物流站
    const split = tower && st.full === '1' && P.towerSplit(fc?.tower, st.station);
    const msg = empty ? P.EMPTY : engine.failed ? P.graphRetry() : fc?.error ? fcError() : !fc ? P.PREPARE
      : split ? `一塔一物满载：${split.text}，${num(fc.machines)} 台${kind}`
      : tower ? (!st.station ? `一塔一物${st.full === '1' ? '满载' : ''}：${num(fc.machines)} 台${kind}，${fc.tower?.per === 2 ? '左右两边' : '左边'}接传送带，点「生成蓝图」出图` : st.full === '1' ? `一塔一物满载：${num(towers)} 座物流站，每座塞满，${num(fc.machines)} 台${kind}，点「生成蓝图」出图` : fc.tower?.per === 2 && towers === 2 ? `一塔一物：左右两座物流站、${num(fc.machines)} 台${kind}，点「生成蓝图」出图` : towers > 1 ? `一塔一物：${num(towers)} 座物流站、${num(fc.machines)} 台${kind}，点「生成蓝图」出图` : `一塔一物：一座物流站、${num(fc.machines)} 台${kind}，点「生成蓝图」出图`)
      : fc?.frac ? (fracT ? `分馏塔阵列：${num(fc.machines)} 座分馏塔，点「生成蓝图」出图` : `${arrayName}阵列：${num(fc.machines)} ${unitOf}，点「生成蓝图」出图`) : '';
    const peek = L === 'run' && ui.peek === 'layout';
    const pmsg = peek && !ui.run?.model ? ui.run?.stage || '还在找第一张能看的图…' : ''; // 跨线那几轮没有实时预览：写在做哪一步
    put('msg', pmsg || (peek ? '' : msg));
    show('msg', !!(pmsg || (!peek && msg)));
    // 预告报错（一个星球放不下这类）：画布中间那句红字（用户 12/24：「直接显示红色」；同旧版 #forecast.err、手机设置页的红字）。
    // 下载没成、后台重开过的不算（同旧版 forecastProblem：那种重试就好）
    $('[data-slot="msg"]')?.classList.toggle('err', L === 'open' && !empty && !engine.failed && !!fc?.error && !fc.partsFailed && !fc.restarted);
    saveExt();
    if (peek) put('view', ui.run?.model && PV ? raw(PV.previewSvg(ui.run.model, { order: ui.sc?.order ?? [], high: narrow.matches ? 0 : $('.gn-view').clientHeight }).svg) : '');
    else {
      const flip = flipStart();
      put('view', msg ? '' : graphNow()); // 工序图：宽屏横着竖着哪种铺得满用哪种，点一样改成从外面送来；生成中从左往右上墨
      fitExt();
      hover.refresh();
      flipEnd(flip);
    }
  } else {
    const d = ui.drawn;
    renderNote(); // 先摆牌子：图照它让出来的地方放
    put('stats', P.statsRow(readCells())); // 出了错也照写读数，哪里不行写在图下面的牌子上
    put('go', goAfter());
    put('msg', '');
    show('msg', false);
    if (d && board) {
      put('view', '');
      board.show(d, { keep: true });
    } else {
      board?.clear();
      put('view', '');
    }
  }
  hover.refresh(); // 画布换成蓝图了：指着的卡片没了，鼠标旁那句一起收
  if (whole || pre()) renderNote();
  put('copy', copyCell());
  if (!whole) {
    put('xside', pre() ? X.extSide(ui.chain, st, nameOf, { tower, fc, launch: consumeMode(st) }) : '');
    if (pre()) $('[data-slot="xside"]').setAttribute('aria-label', tower ? '物流站送来和换配方' : '珍奇和换配方');
    show('xside', pre());
  }
  renderBar();
  renderRail();
  renderSide();
  renderPhone();
  renderRes();
  paintXmas();
}
/** 产量那页列的建筑、和另一头比的（yield.js 的 vs）。跨 46.8° 线的、全球里一张张排的没有另一头可比 */
function vsNow() {
  const d = ui.look === 'done' ? ui.res : null;
  if (!d?.more) return null;
  return { more: d.more, other: globe.on() || d.kept ? null : d.other ?? null, lean: !!d.lean };
}
/** 产量那页点了看哪种成品 */
const yieldLook = () => ({ pick: ui.pick ?? null });
/** 图的下面：画好了（或者出了一张不能用的）写要注意的、图上的字母、蓝图字符串，不然只有空的字符串框 */
function renderRes() {
  const whole = planet();
  const R = whole ? globe.whole && { str: globe.whole.str, canCopy: true, unlock: '', letters: [] } : !pre() && ui.str && B && ui.res && !ui.res.error ? {
    str: soloNow()?.str ?? ui.str, canCopy: globe.on() ? globeCan() : canCopy(), debug: canDebug(), unlock: ui.unlock,
    letters: P.letterRows(ui.drawn?.groups, nameOf), flow: ui.look === 'done' ? ui.res.flow : null, vs: vsNow(), look: yieldLook(),
  } : null;
  put('res', P.resultBlocks(R));
}
/** 画好、报错后的左下角：继续优化 / 换个排法（复制蓝图回到右上角，用户 12/19 晚）；报错时升级带子、分拣器，或者再排一次 */
function goAfter() {
  if (globeHold()) return P.goGlobe(globe.stage, globe.sub);
  if (ui.look === 'error') return P.goFail(ui.err?.up);
  if (ui.run?.improve) return P.goRun(runPct(), true, runEta());
  return P.goDone(((ui.res?.ms ?? 0) / 1000).toFixed(1), { improve: canImprove() });
}
// 画图失败、改了设置、正在优化时都不能沿用上一张的串。无带图仍按 onResult 的判定。
/** 预告报的错，后面接着写怎么改（同旧版 forecast.js：改用「整条产线」、换星际站……）；认不出的照原句 */
const fcError = () => forecastProblem(ui.fc, paramsOf(st)) || P.errorSay(ui.fc.error, '程序出错了，刷新页面再试');
const hasResult = () => !ui.run && shownSeq === planSeq && !!ui.drawn && !!ui.str && !!ui.res && !ui.res.error;
const canCopy = () => ui.look === 'done' && hasResult();
const canDebug = () => ui.look === 'error' && hasResult() && !ui.flat && (ui.res.feasible === false || ui.res.check?.ok === false);
/** 全球画着一张、可整个星球那一张还没好（接着排、正在拼、有的要重排）：先不给复制 */
const globeWait = () => globe.on() && !['whole', 'apart'].includes(globe.stage);
/** 这时「下一步」写它走到哪了；报错的那张只在还要接着排时才算 */
const globeHold = () => globeWait() && (ui.look === 'done' || (ui.look === 'error' && globe.stage === 'run'));
/** 全球放大看着一块时，它单独的那张：右上角复制的就是它（用户 12/29）。看整颗星、这块还没拼好的是 null */
const soloNow = () => (globe.on() && !planet() ? globe.solo(st.globe.at) : null);
/** 全球里右上角那个大按钮能不能点。没拼成、连单独的也没有时，复制画布上这一张；这块有好几张的，复制完自己换到下一张（globe-run.js 的 copied） */
const globeCan = () => (planet() ? !!globe.whole : !!soloNow() || (!globeWait() && canCopy()));
/** 全球的复制按钮上写什么（平常是 undefined）；要解锁什么才建得了的照旧写在副行 */
function globeCopy() {
  if (!globe.on()) return undefined;
  const one = soloNow(), few = st.globe.on.length < 2, { stage } = globe;
  const g = stage !== 'apart' && few ? P.GLOBE_COPY.one : planet() || stage === 'apart' ? P.GLOBE_COPY[stage] : { title: P.GLOBE_COPY.apart.title, sub: plotOf(st.globe.at).name };
  const s = !one && !planet() && canCopy() ? globe.sheet : null, paste = s?.times > 1 ? `这张图要贴 ${s.times} 次` : '';
  return { ...g, ...(s?.all > 1 ? { sub: `第 ${s.i}/${s.all} 张${paste && `，${paste}`}` } : paste ? { sub: paste } : {}), ...(slowPaste((one ?? globe.whole)?.buildings) ? P.GLOBE_COPY.slow : {}), ...(ui.unlock ? { sub: ui.unlock } : {}) };
}
/** 顶上一排最右那格：画好后橙色「复制蓝图」，别的时候灰着写什么时候能复制 */
function copyCell() {
  if (globe.on() && globeCan()) return P.hotCopy(ui.str.length, ui.copied, ui.unlock, globeCopy());
  if (planet() || (globe.on() && ui.look !== 'error')) return P.copyOff(globeWait() ? P.GLOBE_COPY[globe.stage].sub : planet() && globe.any ? '没拼成一张，点一块进去复制' : '没拼成一张');
  if (canCopy()) return P.hotCopy(ui.str.length, ui.copied, ui.unlock);
  return P.copyOff(ui.look === 'error' ? '这张图不能用' : ui.run?.improve ? '优化完能复制' : '生成后能复制');
}
/** 生成前预告里分拣器那句（同旧版预告下面那行小字，用户 12/23「预告和出图各写一句」）：会多放几台工厂、换哪档可以少放，或者建议换哪档。
 *  写在底栏右边，后面跟着点了就换的词；预告报错、太大的线不写 */
function aheadNote() {
  const fc = st.layout === 'tower' && !consumeMode(st) && fcWait ? null : ui.fc;
  if (!fc || fc.error || P.tooBig(fc, direct())) return null;
  const { text, tier } = extraTip(fc.extra, fc.sorterHint);
  return text ? { text, ...(P.SORTER[tier] ? { act: 'sorter-to', v: String(tier), word: `换${P.SORTER[tier]}` } : {}) } : null;
}
/** 图下面那条牌子（parts.js 的 noteCard）：没排成的，画好了但有事要玩家知道的。一直留着，重排、改了设置（stale 回到开场）才走 */
function noteNow() {
  if (planet() || ui.run) return null;
  if (ui.look === 'error') {
    // extra 关了「冗余设计」排不成的：换设备也治得了、又没见过开着的排成，就给换设备。wait 全球还要接着排的，左下角给的是下一张，这里不给按钮
    const up = P.upgradesOf(ui.err?.up).length, extra = !globe.on() && !!lastParams?.calcCount && !ui.err?.retry && (!up || !!versus), wait = globeHold();
    return { bad: true, live: true, title: ui.err?.title ?? '这张图不能用', text: (extra ? ui.err?.why : null) ?? ui.err?.text ?? '', ...(wait ? {} : extra ? { act: 'extra-on', word: '打开冗余设计' } : up ? { act: 'upgrade', word: P.upgradeWord(ui.err.up) } : { act: 'regen', word: '再排一次' }) };
  }
  const n = ui.look === 'done' && B && ui.res ? B.warnOf(ui.res, { flat: ui.flat }) : null;
  return n?.act === 'regen' && ui.res.lean ? { ...n, act: 'extra-on', word: '打开冗余设计' } : n; // 关了「冗余设计」才不够的
}
function renderNote() {
  const n = noteNow(), was = !!$('.gn-notice');
  put('note', n ? P.noteCard(n) : '');
  if (n && !was) fx($('.gn-notice'), RISE, 240);
}
/** 底栏：有通知时右边说一句（窄屏整条换成通知，样图 16），左边照现在的样子：生成前工序图（生成中多一个布局图），画好后看哪层、缩放；后面跟着读数（样图 v4） */
function renderBar() {
  // 手机设置页看不到图纸底栏。重算时留住原来那行的高度，按钮不跳。
  const reason = $('[data-slot="reason"]');
  reason.textContent = ui.note?.settings ? ui.note.text : phoneReason();
  reason.style.visibility = fcWait && !ui.note?.settings ? 'hidden' : '';
  if (planet()) {
    const was = $(NOTE_ON);
    put('bar', ui.note && narrow.matches ? P.noticeBar(ui.note) : P.barPlanet({ reads: globe.reads, hint: globe.hint(ui.run?.stage), graph: globe.graph, note: ui.note }));
    if (!!was !== !!ui.note) fx($(NOTE_ON) ?? $('[data-slot="bar"] .nx-cbar > :last-child'), ui.note ? RISE : FADE, 220);
    return fitBar();
  }
  const L = ui.look, levels = board && ui.drawn ? board.levels() : undefined;
  const bar0 = still.matches ? null : $('[data-slot="bar"]'), on0 = bar0?.animate && bar0.querySelector('.nx-ctabs > .on');
  const was = bar0?.animate && { note: !!$(NOTE_ON), on: on0 && { r: on0.getBoundingClientRect(), act: on0.dataset.act, v: on0.dataset.v }, reads: new Map([...(bar0?.querySelectorAll('.nx-cread') ?? [])].map((e) => [e.dataset.k, e.textContent])) };
  const canPick = !(st.layout === 'tower' && !consumeMode(st)) && ui.fc && !ui.fc.error && !ui.fc.frac && ui.chain?.units?.some((u) => u.state === 'line' || u.state === 'external');
  const tower = st.layout === 'tower' && !consumeMode(st);
  const need = P.barNeed({ look: L, tower, fc: tower && fcWait ? null : ui.fc, res: ui.res, running: !!ui.run });
  const reads = P.barCells(readCells(), { full: L === 'done' ? ui.res?.flow?.full : null, curve: !!ui.res?.flow?.curve }), note = ui.note;
  put('bar', note && (narrow.matches || (note.guide && need?.cell)) ? P.noticeBar(note)
    : pre() ? P.barPlan(ui.peek, { layout: L === 'run', canPick: !!canPick, zoom: graph.zoom, moved: gcam.moved(), reads, need, hint: L === 'run' ? ui.run?.stage ?? '' : '', tip: L === 'open' ? aheadNote() : null, graph: globe.on() ? globe.graph : null, note })
      : L === 'error' ? P.barError({ levels, floor: ui.floor, reads: ui.drawn ? [['尺寸', `${ui.drawn.size[0]}×${ui.drawn.size[1]}`, '格']] : [], need, note })
        : P.barDone({ levels, floor: ui.floor, reads, need, note }));
  barMotion(was);
  board?.refresh(); // 缩放比例写回底栏
  fitBar();
}
/** 底栏里正说着的通知 */
const NOTE_ON = '[data-slot="bar"] :is(.gn-nbar, .gn-say:not(.tip))';
/** 底栏放不下就一档一档收（page.css 的 data-fit）：先收右边那句，功耗留到最后。
 *  哪一格变宽变窄都重量一遍：换窗口宽、外语翻好、字体下好、生成中的数变长。生成中只收不放，免得数一跳就来回变 */
let watched = '', fitW = 0, fitRun = null;
const GRAPH_TAB = '[data-act="g-whole"] + [role="tab"]'; // 全球多了一个页签的底栏：窄屏也量，那句放不下就收，不横着滚
const barSizes = new ResizeObserver(() => {
  const b = $('[data-slot="bar"] .nx-cbar'), note = b?.querySelector('.nx-cnote');
  if (!b || (narrow.matches && !b.querySelector(GRAPH_TAB))) return;
  const box = b.getBoundingClientRect(), end = box.right - parseFloat(getComputedStyle(b).paddingRight) + 1;
  const say1 = () => (note?.classList.contains('keep') && b.dataset.fit ? 150 : Infinity); // 「在做哪一步」：放不下就省略号，至少留这么宽
  const ok = () => {
    const last = [...b.children].filter((e) => e.offsetWidth && e !== note).at(-1);
    return (!last || last.getBoundingClientRect().right <= end) && !(note?.offsetWidth && (note.scrollWidth > note.clientWidth + 1 && note.clientWidth < say1() || note.getBoundingClientRect().right > end));
  };
  const keep = ui.run && ui.run === fitRun && box.width === fitW ? (b.dataset.fit ?? '').split(' ').filter(Boolean).length : 0;
  [fitW, fitRun] = [box.width, ui.run];
  if (!keep) delete b.dataset.fit;
  for (let i = keep + 1; i <= 9 && !ok(); i++) b.dataset.fit = `${b.dataset.fit ?? ''} ${i}`.trim();
});
function fitBar() {
  const b = $('[data-slot="bar"] .nx-cbar'), now = drawn.get('bar');
  if (!b?.children || now === watched) return;
  watched = now;
  barSizes.disconnect();
  for (const e of [b, ...b.children]) barSizes.observe(e);
}
/** 底栏换了以后：通知进来往上浮（同旧版 line-hint-in）、走了淡回去；换标签时下面那道粗线滑过去（同旧版标签的墨线）；变了的读数淡入 */
function barMotion(was) {
  if (!was) return;
  const bar = $('[data-slot="bar"]'), note = $(NOTE_ON);
  if (!bar) return;
  if (!!note !== was.note) return fx(note ?? bar.querySelector('.nx-cbar > :last-child'), note ? RISE : FADE, 220);
  const on = bar.querySelector('.nx-ctabs > .on');
  if (was.on && on && on.dataset.act === was.on.act && on.dataset.v !== was.on.v && 'pseudoElement' in KeyframeEffect.prototype) {
    const r = on.getBoundingClientRect();
    if (r.width) fx(on, [{ transform: `translateX(${was.on.r.left + was.on.r.width / 2 - r.left - r.width / 2}px) scaleX(${was.on.r.width / r.width})` }, { transform: 'none' }], 300, { pseudoElement: '::after', easing: EASE_MOVE });
  }
  for (const e of bar.querySelectorAll('.nx-cread')) {
    const t = was.reads.get(e.dataset.k);
    if (t != null && t !== e.textContent) fx(e.querySelector('.nx-crv') ?? e, SOFT, 200);
  }
}
/** 右栏换成一块细节（用电分布、点了的物流站、工厂、带子，样图 12）时：线路、科技选项先收起来 */
function renderSide() {
  const s = ui.look === 'done' && ui.res && !planet() ? ui.side : null;
  let h = '', focus = null;
  if (s?.kind === 'guide') h = PN.importGuide();
  else if (s?.kind === 'power') h = P.powerPanel(ui.res.energy, ui.drawn?.power?.byType ?? [], { mode: ui.pwMode }); // 窄屏没有右栏，用电照旧从下面展开
  else if (s?.kind === 'station') {
    const cfg = ui.res.stationCfg?.[s.k];
    if (cfg && PN) h = PN.stationDetail(cfg, s.k, nameOf);
  } else if (s?.kind === 'machine' && D && PN && ui.drawn) {
    const info = D.machineInfo(ui.drawn, s.i);
    if (info) h = PN.machineDetail(info, { zoom: D.zoomSvg(ui.drawn, info), need: P.needOf(ui.sc?.lines, info.mainId) });
  } else if (s?.kind === 'route' && D && PN && ui.drawn) {
    const info = D.routeInfo(ui.drawn, s.run);
    if (info) { h = PN.routeDetail(info, { all: !!ui.drawn.whole }); focus = info; }
  }
  show('panel', !!h);
  put('panel', h);
  board?.focus(focus?.item ?? null, focus ? s.run : null, focus?.n);
}
/** 画好后的右栏：楼层和用电（同旧版 4.6 的「楼层与用电」，用户 12/25）。楼层小图每张图只画一次 */
const railPics = new WeakMap();
function railCards(d) {
  if (railPics.has(d)) return railPics.get(d);
  const m = d.model;
  if (!m?.floors || !m.bounds) return [];
  const list = m.floors.filter((f) => f.cells.size), W = m.bounds.w, H = m.bounds.h;
  const pic = (z) => (d.big || !FL ? '' : `<svg class="nx-sheet gn-rsheet" viewBox="0 0 ${W} ${H}" aria-hidden="true">${FL(m, z, { boxes: true })}</svg>`);
  const cards = [{ v: 'all', name: '总览', count: list.reduce((n, f) => n + f.cells.size, 0), thumb: pic('all') },
    ...list.map((f) => ({ v: String(f.z + 1), name: `L${f.z + 1}`, count: f.cells.size, thumb: pic(f.z) }))];
  railPics.set(d, cards);
  return cards;
}
function renderRail() {
  const on = !pre() && !!ui.drawn && !!board && !planet();
  show('rail', on);
  $('.gn')?.classList.toggle('gn-railed', on);
  const y = $('.gn-rail [role=tabpanel]')?.scrollTop ?? 0, tab = $('.gn-rtab.on')?.dataset.v; // 点下面的楼层卡片不跳回顶上
  const byproducts = ui.look === 'done' ? ui.res?.mosaic?.spill ?? ui.res?.byproducts : null;
  put('rail', on ? P.rail({ byproducts, tab: ui.rail, cards: railCards(ui.drawn), floor: ui.floor, energy: ui.look === 'done' ? ui.res?.energy ?? null : null, byType: ui.drawn?.power?.byType ?? [], mode: ui.pwMode, flow: ui.look === 'done' ? ui.res?.flow : null, vs: vsNow(), look: yieldLook() }) : '');
  const body = $('.gn-rail [role=tabpanel]');
  if (body && tab === $('.gn-rtab.on')?.dataset.v) body.scrollTop = y;
}
function revealPanel() {
  if (ui.side) revealDetail(canvas, $('.gn-panel .gn-pw-t'));
}
/** 点了图上的东西（board.js）：物流站、工厂、一段带子；同一条带再点一下放开 */
function pickDetail(sel) {
  if (ui.side?.kind === 'guide') return;
  if (ui.drawn?.big && sel.station == null) return; // 大图只点得开物流站（工厂、带子是并成一笔画的）
  if (sel.station != null) ui.side = { kind: 'station', k: sel.station };
  else if (sel.machine != null) ui.side = { kind: 'machine', i: sel.machine };
  else if (sel.route != null) {
    const same = ui.side?.kind === 'route' && ui.side.run.split(':')[0] === String(sel.route).split(':')[0];
    ui.side = same ? null : { kind: 'route', run: String(sel.route) };
  }
  renderSide();
  revealPanel();
}
function closeSide() {
  const guide = ui.side?.kind === 'guide';
  ui.side = null;
  renderSide();
  if (guide) {
    if (ui.note?.guide) { ui.note = null; renderBar(); }
    $('.gn-cam')?.focus({ preventScroll: narrow.matches && !phone() });
  }
}

// ---------- 改物流站（右栏）：交给后台改蓝图（worker.js 的 patch，一次一处排着来），回来换掉蓝图字符串和站的设置 ----------
const patchWaits = new Map();
let patchId = 3e6, patchChain = Promise.resolve();
/** 第 k 座站：storage 第几格的新设置（别的格 null），set 整站设置（整张图的站一起改）；翘曲器、增产剂那格和整站设置记住，以后生成的也照这样 */
function patchStation(k, storage, set, warper = false) {
  const res = ui.res;
  patchChain = patchChain.then(() => new Promise((ok) => {
    if (res !== ui.res || !canCopy()) return ok(null);
    const id = ++patchId;
    patchWaits.set(id, ok);
    engine.send({ type: 'patch', id, str: ui.str, k, storage, set });
  })).then((r) => {
    if (res !== ui.res || !canCopy()) return;
    if (!r || r.error) {
      toast(`改物流站设置没成功：${r?.error ?? '后台没回话'}`, { kind: 'warn' });
      return render();
    }
    ui.str = r.blueprint;
    if (ui.res) {
      ui.res.blueprint = r.blueprint;
      ui.res.stationCfg = r.stationCfg;
      storage.forEach((x, i) => { if (x) ((cells[ui.res.lean ? 'lean' : 'plain'] ??= {})[k] ??= {})[r.stationCfg[k].storage[i].itemId] = x; });
      if (r.charge && ui.res.energy) Object.assign(ui.res.energy, r.charge);
    }
    globe.edited(warper ? k : null);
    clearCopy();
    render();
  });
}
const NEXT_ROLE = [1, 2, 0]; // 存 → 供 → 要 → 存（同旧版）
function stationEdit(t) {
  const k = ui.side?.kind === 'station' ? ui.side.k : null, cfg = k != null ? ui.res?.stationCfg?.[k] : null;
  if (!cfg || !PN) return;
  const act = t.dataset.act;
  const slot = (i, change) => {
    const x = { ...cfg.storage[i], ...change };
    const val = { localRole: x.localRole, remoteRole: cfg.type === 2103 ? x.localRole : x.remoteRole, max: x.max };
    const keep = x.itemId === 1210 ? 'warper' : [1141, 1142, 1143].includes(x.itemId) ? 'spray' : null;
    if (keep) { st.stationPrefs = { ...st.stationPrefs, [keep]: val }; save(); }
    patchStation(k, cfg.storage.map((_, j) => (j === i ? val : null)), null, keep === 'warper');
  };
  const setOne = (key, v) => {
    st.stationPrefs = { ...st.stationPrefs, station: { ...st.stationPrefs?.station, [key]: v } };
    save();
    patchStation(k, [], { [key]: v });
  };
  if (act === 'st-role') {
    const i = Number(t.dataset.i), key = t.dataset.k;
    return slot(i, { [key]: NEXT_ROLE[cfg.storage[i][key]] ?? 1 });
  }
  if (act === 'st-cap') { // 上限滑条松手（同旧版）
    const i = Number(t.dataset.i), v = Number(t.dataset.v);
    return v === cfg.storage[i]?.max ? undefined : slot(i, { max: v });
  }
  if (act === 'st-flag') return setOne(t.dataset.k, !cfg.set[t.dataset.k]);
  if (act === 'st-set') {
    const d = PN.STATION_SETS.find((x) => x.k === t.dataset.k), now = cfg.set[d.k];
    const opts = [...new Set([...(Array.isArray(d.opts) ? d.opts : d.opts[cfg.type === 2103 ? 'pls' : 'ils']), now])].sort((a, b) => a - b);
    const label = (v) => (d.show && d.show(v) === '不限' ? '不限' : `${num(v, 1)} ${d.unit}`);
    return openMenu(t, { title: d.name, items: opts.map((v) => ({ value: String(v), label: label(v), on: v === now })) }, (v) => setOne(d.k, Number(v)));
  }
}
/** 大图：两栏收起来，画布铺满（同预览器） */
function big(on) {
  if (document.body.classList.contains('gn-big') === on) return;
  document.body.classList.toggle('gn-big', on);
  const b = $('[data-act="big"] .bl');
  if (b) b.textContent = on ? '退出大图' : '大图';
  fitPage();
}

// ---------- 生成 ----------
const presses = new Map();
/** 生成中：已用几秒、预计、目前最好的那张多大、空间利用率 */
const runStats = () => {
  const r = ui.run, used = r ? (performance.now() - r.t0 + r.base) / 1000 : 0; // base：整条排到时限改切块排的，前面用掉的接着算
  return { used: used.toFixed(1), eta: r?.est ? Math.max(1, Math.ceil((r.base + r.est) / 1000)) : '—', best: r?.best ?? '', space: r?.space ?? null };
};
/** 左下角写的「约几秒」；全球排好几张，一张的秒数不作数，不写 */
const runEta = () => (globe.running || !ui.run?.est ? 0 : runStats().eta);
/** 进度。全球：要排的几张一共走到几成 */
function runPct() {
  const one = sheetPct();
  return globe.running ? globe.progress(one) : one;
}
/** 正在排的这张：用时 / 预计，和后台报的做完几成（排完 0.85，收尾 0.85~0.95，同旧版）里大的那个 */
function sheetPct() {
  const r = ui.run;
  if (!r?.est || r.over) return null;
  // 前面那一份用掉的（base）两头都算进去，和「已用」「预计」是同一段
  const elapsed = performance.now() - r.t0 + r.base, total = r.base + r.est;
  const done = r.finish?.[1] ? 0.85 + 0.1 * (r.finish[0] / r.finish[1]) : r.search?.[1] ? 0.85 * (r.search[0] / r.search[1]) : 0;
  if (elapsed < total) return Math.min(0.97, Math.max(elapsed / total, (r.base + done * r.est) / total));
  r.over = true;
  return null;
}
function startRun(improve, seconds, base = 0) {
  ranOff = ui.rustOff;
  const est = Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : 0;
  ui.run = { improve, est, base, t0: performance.now(), best: '', space: null, over: false, timed: !!est, stage: '', search: null, finish: null };
  put('live', improve ? '开始优化' : '开始生成');
}
function finishRun() {
  clearTimeout(beltTimer);
  if (ui.run) put('live', ui.run.improve ? '优化结束' : '生成结束');
  ui.run = null;
  cancelAnimationFrame(raf);
  if (rustBack()) fcLater = true;
  if (fcLater) { fcLater = false; forecast(); }
}
/** 预计用时的算法变了（测完速、Rust 引擎加载失败）：重问预告；正在排的先不问（预告会换掉这次在用的那份），排完再问 */
let fcLater = false;
function reforecast() {
  if (ui.run) fcLater = true;
  else forecast();
}
function syncProgress() {
  const r = ui.run, p = runPct(), eta = runEta();
  if (r.timed !== (p != null) || r.eta !== eta) {
    r.timed = p != null;
    r.eta = eta;
    put('go', P.goRun(p, r.improve, eta));
    if (r.over) {
      put('live', r.improve ? '还在优化，停下会保留最好的图' : '还在排，停下会取消这次生成');
    }
    renderPhone();
  }
  return p;
}
function generate({ checkSize = false } = {}) {
  if (engine.failed || queued || ui.run || (pauseWait && setAt === ranSet)) return; // 最后一样：到了时限、等后台回话，「没排出来」马上就弹（最多 3 秒）
  if (!engine.ready || !ui.fc || waiting()) {
    queued = true;
    sized = checkSize;
    return render();
  }
  if (globe.on()) {
    ui.back = null;
    save();
    return globe.go();
  }
  if (ui.fc?.error) return settingWarning(fcError());
  if (checkSize && P.tooBig(ui.fc, direct())) return askBig();
  ui.back = null;
  save();
  const params = paramsOf(st);
  if (keptExtra()) delete params.calcCount;
  const lean = !!params.calcCount, same = (p) => !!p && anyPrefs(p) === anyPrefs(params), was = same(shown?.params) ? shown.params : null; // was 上一张排完的，同一题才算
  const flip = !!was && !!was.calcCount !== lean, back = !!was && !flip && lastParams !== was && same(lastParams) && !!lastParams.calcCount !== lean; // flip 换到另一头；back 换过去没排完（点了停下）又换回来
  const swap = flip || back, key = keyOf(params);
  params.again = swap ? was.again : presses.get(key) ?? 0; // 同样的设置再点一次换一个种子（同旧版）；只动了「冗余设计」的不换，两张好比，后台多半也留着
  if (!swap) presses.set(key, params.again + 1);
  versus = (flip ? shown.flow : back || (was && lean) ? shown.other : null) ?? null;
  ui.pick = null;
  nextSeq();
  runPlan(params, { timed: !ui.fc?.big?.will, rescue: !!ui.fc?.rescue, swap });
}
/** 关了「冗余设计」也照开着的排：会切成块排的大图各块自己凑整，减不掉；分馏塔阵列没有多放的；没有 Rust 引擎就不试跑，产量差多少说不出来 */
const keptExtra = () => !!(ui.fc?.big?.will || ui.fc?.frac) || !cutOn() || st.rust !== '1';
/** 左栏那行灰不灰：图上这张（正在排的也算）真是照关着的排的就不灰；关着排、回来说照开着排的（kept），切成块拼的，灰掉。开着排成跨线图的不灰：关了少几台，有的就不用分两块了 */
const extraOff = () => (ui.look !== 'open' && lastParams?.calcCount && !ui.res?.kept ? false : keptExtra() || (ui.look === 'done' && !!(ui.res?.kept || ui.res?.mosaic)));
const anyPrefs = (p) => keyOf({ ...p, stationPrefs: null }); // 画好以后改过物流站设置的也算同一题
let versus = null; // 新的一张排好以后拿来比的：「冗余设计」另一头那张的试跑结果
let cells = {}; // 开着（plain）、关了（lean）「冗余设计」的那张各改过哪几格物流站：{ 第几座站: { 物品: { localRole, remoteRole, max } } }。来回换时交给后台改好再交图
/** 排这一份（种子 again 已经带好；同旧版 app.js 的 plan）。只有直接生成计时（一塔一物、消耗页的阵列不用搜，无带也不用）：
 *  force 接着排（种子不换，不计时）；timed 为假：这次真会切成块排的大线（预告的 big.will；ok 只是切得成，切块新标准以后 1000～1499 台多半 ok 而不 will，照整条排、要计时），不计时；rescue：到时限还没排完就改成切块排，不问；
 *  elapsed：整条排到时限改来切块排的，前面用掉的毫秒接着算进用时；swap：只动了「冗余设计」，后台多半留着那张、马上就回 */
let planIP, lastParams = null; // 交给后台的上一份
let shown = null; // 上一张排完的（排不成的也算，点了停下的不算）{ params, flow, other }：不留整张图，占内存
function runPlan(params, { force = false, timed = true, rescue = false, elapsed = 0, swap = false } = {}) {
  dropPaused(); // 暂停着的那一份不接着排了
  if (rustBack(true)) fcLater = true; // 到时限改切块的，中间没有收尾那一步
  const lean = !!params.calcCount;
  if (!swap && !force) cells = {};
  cutFor = null;
  forced = force;
  lastParams = params;
  ranSet = setAt;
  improveKey = null; // 排新的一张：上一张不能再继续优化（后台也放掉了）
  if (!elapsed) runBenchMs = benchMs; // 测速有时比开排晚，只记开排那一刻已有的值。超时改切块沿用原来那份
  sent = { ...forReport(params), ...(globe.plots ? { plots: [...globe.plots] } : {}) }; // 全球里的一张图：写上贴在哪几块
  planKey = params.layout === 'line' ? keyOf(params) : null; // 只有有带的直接生成能继续优化（同旧版）
  if (!force) planIP = params.beacon !== '0' ? drawMonitorIP() : undefined; // 联动 IP 只在生成新图时抽（同旧版）
  reqId++;
  startRun(false, params.layout === 'flat' || elapsed ? 0 : P.runSeconds(ui.fc), elapsed); // 会切成块排的照切块估（同旧版）；改来切块的等后台报预计
  ui.res = null;
  ui.drawn = null;
  ui.str = '';
  ui.err = null;
  ui.copied = false;
  engine.send({ type: params.layout === 'flat' ? 'beltless' : 'plan', id: reqId, compare: true, swap, edits: cells[lean ? 'lean' : 'plain'], params: { ...params, monitorIP: planIP } });
  if (narrow.matches) phPage('bp');
  look('run');
  tick();
  if (!force && timed && params.layout === 'line' && direct()) startClock(reqId, params, rescue && !lean); // 关了「冗余设计」的后台不切块（worker/run.js）
}

// ---------- 排有带的时限（同旧版 app.js 的 beltTimeout，decisions「引擎和默认值」那条 50 / 100 秒的规矩） ----------
let beltTimer = 0, benchMs = null, runBenchMs = null;
let pauseWait = null; // 发了暂停、等后台回话（paused）：{ id, params, sec, timer, elapsed, rescue, was }
let pausedPlan = null; // 暂停着、等「接着排」接着排的那一份：{ id, params, elapsed, was }；was 是停下时的进度（keepRun）
let forced = false; // 正在排的这一份是「接着排」的：排到底，不再计时（同旧版）
let forcedParams = null; // 暂停不成（后台换掉了）、切块也没排成的：「接着排」用这组参数、同一个种子从头排
let cutFor = null; // 整条排到时限、改成切块排的那一次 { params, why, elapsed }：块也没排成就照超时弹窗问；elapsed 算进用时
const BELT_LIMIT_TEST = 'dsp-handcraft:belt-limit'; // 试超时用（同旧版）：localStorage 里写秒数就按它（两个档位都是），不换算
/** 这台电脑比用户那台慢几倍：开页测速和用户那台的比，夹在 0.5–4 里；没测成按 1（同旧版 machineFactor） */
function machineFactor() {
  const k = benchMs > 0 ? benchMs / P.BELT_LIMIT.refBench : 1;
  return Math.min(P.BELT_LIMIT.factor[1], Math.max(P.BELT_LIMIT.factor[0], k));
}
function beltTimeLimit(effort) {
  try {
    const t = Number(localStorage.getItem(BELT_LIMIT_TEST));
    if (t > 0) return t * 1000;
  } catch {
    /* 读不到就照常算 */
  }
  return (P.BELT_LIMIT.ms[effort] ?? P.BELT_LIMIT.ms.normal) * machineFactor();
}
/** 有带的从现在起计时，到时限走 beltTimeout；before 是前面已经排了几毫秒（切块没排成的），只算进说的用时 */
function startClock(id, params, rescue = false, before = 0) {
  const t0 = performance.now() - before;
  clearTimeout(beltTimer);
  beltTimer = setTimeout(() => beltTimeout(id, params, t0, rescue), beltTimeLimit(params.effort));
}
/**
 * 排有带的到了时限还没排完：上报（记成没排出来，消息里写超时），请后台暂停这一份（帮手线程停下、排图流程原地等，「接着排」接着排），
 * 回话了就弹窗说没排出来、为什么、怎么才排得出（lateAsk）；3 秒没回话（没有帮手线程、卡在一大段同步计算里）就整个换掉后台线程，「接着排」只能同一个种子从头排。
 * rescue：这条线切得成块。暂停好了不弹窗，停掉这一份，同一个种子切成块排（worker/big.js 的 bigRun）；块也没排成，或者后台没回话，再弹窗
 */
function beltTimeout(id, params, t0, rescue = false) {
  if (!ui.run || id !== reqId) return;
  const ms = Math.round(performance.now() - t0), sec = Math.round(ms / 1000);
  const giveUp = () => {
    const about = coarseMs(ms), c = { ...reportCtx(), ms: about };
    rep().then((r) => r.reportFail('error', `排有带的超时：${about / 1000} 秒左右没排完（${params.effort}）`, [`${navigator.hardwareConcurrency || '?'} 个线程`], c));
    finishRun();
    look('open');
  };
  const was = keepRun();
  if (!rescue) giveUp();
  engine.send({ type: 'pause', id });
  const timer = setTimeout(async () => {
    if (pauseWait?.id !== id) return;
    pauseWait = null;
    if (rescue && (!ui.run || id !== reqId)) return; // 等的时候停下了
    reqId++; // 迟到的进度、结果都不认
    if (rescue) giveUp();
    forcedParams = params;
    await restartEngine();
    lateAsk(sec);
  }, 3000);
  pauseWait = { id, params, sec, timer, elapsed: ms, rescue, was };
}
/** 停下时的预计和做完几成：「接着排」接着排时沿用（同旧版） */
const keepRun = () => { const { base, est, search, finish, stage } = ui.run; return { base, est, search, finish, stage, off: ranOff }; };
/** 后台暂停好了（worker.js 的 pause）：弹窗问，「接着排」接着排这一份；切得成块的停掉它、同一个种子改切块排，用时接着算 */
function onPaused(id, how) {
  if (pauseWait?.id !== id) return;
  clearTimeout(pauseWait.timer);
  const { params, elapsed, sec, rescue, was } = pauseWait;
  pauseWait = null;
  if (rescue && (!ui.run || id !== reqId)) return;
  pausedPlan = { id, params, elapsed, was };
  forcedParams = null;
  if (rescue) {
    runPlan({ ...params, big: '1' }, { force: true, elapsed }); // 暂停着的那一份在 runPlan 里放掉
    cutFor = { params, elapsed };
    return;
  }
  lateAsk(sec, how);
}
/** 没排出来的说明框：排了几秒、为什么、怎么才排得出（P.lateSay）。能替玩家换好的给一个橙色按钮，点了丢掉暂停着的那一份、换好重排：
 *  need 换几样设置就能分块排的（worker/big.js 的 cutNeed，带子、分拣器也在里面，排第一）；up 卡在带子、分拣器上的（后台暂停时回的，没有就用预告里的）；关了「冗余设计」才分不了块的打开它；ext 哪样中间产物改成外部供应就小得多（extFor）。why：分块也没排成的原因 */
function lateAsk(sec, { up = ui.fc?.upgrade, need = null, ext = null, why = '' } = {}) {
  if (ui.run || engine.failed) return;
  if (queued || setAt !== ranSet) return dropPaused(); // 等后台回话时又改了设置：那一份不要了，和排到一半改设置一样
  const say = P.lateSay({ sec, why, up, need: cutOn() ? need : null, ext, lean: !!lastParams?.calcCount && !!ui.fc?.rescue, machines: ui.fc?.machines ?? 0, goals: st.targets.length });
  const go = () => {
    dropPaused();
    if (say.again) return generate(); // 换一个种子（again 在 generate 里加一）
    if (say.ext) X.setExt(st, say.ext, true, nameToId);
    else Object.assign(st, say.set);
    changed({ tech: Object.keys(say.set ?? {}).filter((k) => SYNCED.has(k)) });
    generate();
  };
  lateDialog({ says: say.says, fix: say.label ? { label: say.label, go } : null, onForce: forceOn, onDrop: dropPaused });
}
/** 接着排：不管时限把有带的排到底，排的时候照常能停下。暂停着的接着排（结果和当时不停一样）；暂停不了、整个换掉了后台线程的，用同一个种子从头排 */
function forceOn() {
  if (ui.run) return;
  if (engine.failed) return dropPaused(); // 弹窗开着时后台没了：页面上有「重试」
  if (setAt !== ranSet) { // 弹窗开着时在别的标签页改了科技：照现在的设置排
    dropPaused();
    return generate();
  }
  if (pausedPlan) {
    const { id, params, elapsed, was } = pausedPlan;
    pausedPlan = null;
    forced = true;
    lastParams = params;
    nextSeq();
    reqId = id; // 接着认这一份的进度和结果
    startRun(false, 0, was.base);
    ranOff = was.off; // 弹窗开着时引擎可能换回来了，这一份还是先前那样排的
    Object.assign(ui.run, was, { t0: ui.run.t0 - (elapsed - was.base) }); // 还是那一份：后台报的预计从它开头算起，已用也从那时算，只扣掉弹窗等的
    engine.send({ type: 'resume', id });
    look('run');
    tick();
    return;
  }
  const p = forcedParams;
  forcedParams = null;
  if (!p) return;
  nextSeq();
  runPlan(p, { force: true });
}
/** 不要暂停着的那一份了（排别的、关了说明框没点接着排）：让后台停掉，放掉它占的内存 */
function dropPaused() {
  if (pauseWait) {
    clearTimeout(pauseWait.timer);
    pauseWait = null;
  }
  if (pausedPlan) engine.send({ type: 'cancel', id: pausedPlan.id });
  pausedPlan = null;
  forcedParams = null;
}
/** 整个换掉后台线程（同旧版 restartWorker）：还在等旧线程回话的都当没问成，新线程照第一次开那样交代一遍 */
async function restartEngine() {
  engine.stop();
  for (const done of asks.values()) done(null);
  for (const done of statsWaits.values()) done(null);
  for (const done of patchWaits.values()) done({ error: '请重试' });
  asks.clear();
  statsWaits.clear();
  patchWaits.clear();
  rustReady = false;
  await begin();
}
// 尺寸和利用率各自第一次回来时，把占位的「—」换成带单位的数字。之后由 tick 只更新数值。
function setRunStat(key, value) {
  const first = ui.run[key] == null || ui.run[key] === '';
  ui.run[key] = value;
  if (first) { put('stats', P.statsRow(P.statsRun(runStats()))); renderBar(); }
}
let phPct = -1;
/** 生成中每帧：进度条、原理图上墨、已用几秒（只改这几处，不整页重画） */
function tick() {
  cancelAnimationFrame(raf);
  const step = () => {
    if (!ui.run) return;
    const p = syncProgress(), s = runStats();
    const bar = $('.nx-prog'), pct = p == null ? null : Math.round(p * 100);
    if (p != null && bar) {
      bar.style.setProperty('--p', p.toFixed(4));
      if (phPct !== pct) {
        bar.querySelector('[role=progressbar]').setAttribute('aria-valuenow', String(pct));
        for (const v of bar.querySelectorAll('.nx-prog-v')) v.firstChild.textContent = String(pct);
      }
    }
    $('.gn-xg.ink')?.style.setProperty('--inked', (p ?? 1).toFixed(4)); // 工序图上墨到哪（同原来的原理图，用户 12/19：「之前是有的」）
    if (pct !== phPct) { phPct = pct; renderPhone(); } // 手机底栏的百分比
    if (!planet()) {
      const vals = document.querySelectorAll('[data-slot="stats"] .nx-stat-v, [data-slot="stats"] .nx-stat-t'), cell = (k) => $(`[data-slot="bar"] [data-k="${k}"] .nx-crv`);
      const say = (el, v) => { if (el && el.firstChild.textContent !== v) el.firstChild.textContent = v; };
      say(vals[0], s.used);
      say(vals[1], String(s.eta));
      for (const [i, k, v] of [[2, '现在最好', s.best], [3, '空间利用率', s.space]]) if (v || v === 0) for (const el of [vals[i], cell(k)]) say(el, String(v));
    }
    raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
}
async function onResult(d, { improved = false } = {}) {
  mark('draw');
  const id = reqId;
  // 时限刚到，后台已交卷、页面先发了暂停：结果一到就撤掉等待，别再弹「接着排」或换掉线程（同旧版 finish）
  if (pauseWait?.id === reqId) dropPaused();
  const cutRun = cutFor;
  cutFor = null;
  if (cutRun && d?.ms > 0) Object.assign(d, { ms: d.ms + cutRun.elapsed, late: cutRun.elapsed }); // 整条排到时限改来切块的：整条排用掉的算进用时
  else if (d && !(d.ms > 0) && ui.run) d.ms = performance.now() - ui.run.t0 + ui.run.base; // 无带、阵列的回信不带用时（或写 0）：照页面自己记的
  finishRun();
  const lean = !!lastParams?.calcCount, kept = !!(d?.kept || (lean && d?.cross) || (improved && ui.res?.kept)); // kept 关着点的、后台照开着的排的（worker/judge.js）
  if (improved) cells[lean ? 'lean' : 'plain'] = null; // 换过图了，改过的格子不跟着
  if (d && !d.error) Object.assign(d, { at: id, kept, lean: lean && !kept, other: (improved ? ui.res?.other : null) ?? versus }); // 产量那页比的；继续优化换了图，比的还是原来那张。跨线图开关一样
  ui.res = d;
  shown = { params: lastParams, flow: d?.flow, other: d?.other ?? versus };
  ui.str = '';
  if (!d || d.error) {
    if (!improved) { const c = reportCtx(), fl = sent?.layout === 'flat' ? {} : null; rep().then((r) => r.reportResult(d, c, { flat: fl })); }
    ui.err = d?.upgrade ? { ...P.upgradeSay(d.upgrade), up: d.upgrade } : { title: '排不了', text: P.failSay(d?.error), retry: !d?.error || d.error === '请重试' }; // retry：和设置没关系，再排一次就行。改来切块排的也照后台说的原因
    look('error');
    if (cutRun && d && !d.full) { // 块也没排成（一个星球放不下的除外）：照超时弹窗说，「接着排」同一个种子整条排到底（同旧版 finish）
      forcedParams = { ...cutRun.params, big: '0' }; // 刚切过没成：直接整条排到底，别又停下来切（同旧版）
      lateAsk(Math.round(d.ms / 1000), d.upgrade ? { up: d.upgrade } : { up: null, why: ui.err.text });
    }
    return;
  }
  const str = d.blueprint ?? d.str ?? d.text ?? '';
  // 工厂字母、线号照引擎的（和原理图、线路表同一套）
  const letters = new Map((d.groups ?? []).map((g) => [idOfName.get(g.item), g.letter]).filter(([id]) => id));
  for (const g of ui.fc?.graph?.groups ?? []) if (!letters.has(g.itemId)) letters.set(g.itemId, g.letter);
  const flat = d.text != null && d.blueprint == null; // 无带蓝图（后台回的是 text）
  let fail = null; // 不能用的：为什么、怎么办、图上标哪里（below.js 的 failOf）
  let named = str; // 外语页：蓝图里的名字、说明换成这种语言的（draw.js 的 outBlueprint）
  try {
    const [{ drawResult, drawBig, BIG_SHEET, floorSvg, outBlueprint }, { createBoard }, detail, panels, below] = await Promise.all([import('./draw.js'), import('./board.js'), import('./detail.js'), import('./panels.js'), import('./below.js'), picsReady()]);
    if (id !== reqId || ui.look === 'open') return; // 下绘图代码时可能已停下或改了外供
    D = detail;
    FL = floorSvg;
    if (!PN) panels.stationSliders(document, (i, v) => stationEdit({ dataset: { act: 'st-cap', i: String(i), v: String(v) } })); // 物流站上限滑条：松手才改（同旧版）
    PN = panels;
    B = below;
    board ??= createBoard(canvas, { onPick: pickDetail, onClear: () => {
      if (ui.side?.kind === 'guide') return;
      if (ui.side && ui.side.kind !== 'power') closeSide(); // 选好的楼层留着：点一下画布是为了用滚轮（用户 12/29）
    } });
    if (ui.side && ui.side.kind !== 'power') ui.side = null; // 新的一张：上一张点开的建筑、带子不认了
    if (!flat && (d.feasible === false || d.check?.ok === false)) fail = B.failOf(d, { cut: cutOn() });
    // 大图的尺寸照拼图报的（全息信标放在图外，不算进去，同旧版）
    const size = d.mosaic ? [d.mosaic.w, d.mosaic.h] : d.metrics?.width > 0 ? [d.metrics.width, d.metrics.height] : null;
    const order = ui.sc?.order ?? [], seam = d.cross?.seam ?? null;
    // 切块拼成的大图、几万个建筑的：换大图的画法，用后台已经解好的建筑表（同旧版 showFlat）
    const huge = !!d.mosaic || (!!BIG_SHEET && d.buildings?.length >= BIG_SHEET);
    const drawn = huge ? await drawBig(d.buildings, { order, seam, size, str }) : drawResult(str, { order, letters, fault: fail?.mark && { d, mark: fail.mark }, size, seam, spray: sprayParts(st.spray).level ? 1140 + Number(sprayParts(st.spray).level) : 0 });
    if (id !== reqId || ui.look === 'open') return; // 下大图画法那块代码时可能已停下或改了设置
    named = outBlueprint(str);
    drawn.lift = 1 + Math.ceil((Number(st.pilertech) || 0) / 2); // 集装分拣器往带上叠几层（1、3、5 级各加一层）：点带子写那一段能运多少
    ui.drawn = drawn;
    resetFloor();
  } catch (e) {
    if (id !== reqId || ui.look === 'open') return;
    ui.drawn = null;
    // 画图的代码是用到才下的：页面开了几天、网站换过版的下不到。别的毛病玩家也只能刷新，原话打到控制台
    console.error(e);
    ui.err = { title: '画不出这张图', retry: true, text: '刷新页面再试一次' };
    return look('error');
  }
  ui.str = named;
  ui.copied = false;
  // 无带蓝图：独立检查的那几条是无带流本来就有的（建好要原地重建一次才连上），同旧版只写进控制台、照样能用
  if (flat && d.check?.errors?.length) console.info('[dsp-handcraft] 无带蓝图检查：\n' + d.check.errors.map((x) => `- ${x}`).join('\n'));
  ui.flat = flat;
  const { li, dev, unlock } = B.notesOf(d, { flat }); // 规划器自己的过程和来由打到控制台（同旧版），页面上只写玩家要知道的
  ui.unlock = unlock;
  const quiet = [...(li ?? []).filter((n) => !n.err && !n.must && !n.ok).map((n) => n.t), ...dev];
  if (quiet.length) console.info('[dsp-handcraft] 规划细节：\n' + quiet.map((x) => `- ${x}`).join('\n'));
  if (!improved) {
    const c = reportCtx(), fl = flat ? { width: d.metrics?.width ?? ui.drawn.size[0], height: d.metrics?.height ?? ui.drawn.size[1], belts: ui.drawn.counts.belt } : null;
    rep().then((r) => r.reportResult(d, c, { flat: fl }));
  }
  shownSeq = planSeq;
  if (fail) {
    ui.err = { ...fail, text: [fail.why, ui.drawn?.marked ? '图上已标红。' : '', fail.fix].join('') };
    return look('error');
  }
  // 只有有带的直接生成能继续优化（阵列、一塔一物、切块拼成的大图不行）：大图的后台记着的是没排成的那张整条图。DSQ 没有 Rust，南北两块的图重排太慢
  if (!flat && !d.array && !d.mosaic && !(DSQ && d.cross) && planKey) improveKey = planKey;
  look('done');
  // 这次打开页面第一次出无带蓝图：弹一次怎么用（同旧版 flatHowto）
  if (flat && !howtoShown) {
    howtoShown = true;
    howtoDialog();
  }
}
let howtoShown = false;

// ---------- 改设置 ----------
/** 不要这一轮了：后台停掉、编号加一（迟到的进度、结果都不认），回到开场（同旧版 app.js 的取消）。
 *  普通生成时点「停下」、生成中改了设置都走这里（Astra 12/19：以前生成中改产量，画出来的是改之前的那张，左边却写新数） */
function cancelRun() {
  globe.stop();
  dropPaused();
  engine.send({ type: 'cancel', id: reqId });
  reqId++;
  finishRun();
  look('open');
}
/** 设置变了，图上那张就对不上了：生成中停下这一轮；画好的、报错的回到开场（复制按钮跟着收起来，要再排一次） */
function stale() {
  if (ui.run || globe.running) cancelRun(); // 全球：两张图之间、正在画图时没有 ui.run，后面排着的也得停
  else if (ui.look !== 'open') look('open');
  else render();
}
// ---------- 全球（左栏「建设纬度」第三项，globe.js、globe-run.js）：几张图排成一队，一张一张走上面平常那条路 ----------
const globe = createGlobe({
  st, ui, ask, nameOf, toast: (...a) => toast(...a), save: () => save(),
  label: async (s) => (await import('./draw.js')).outBlueprint(s),
  picture: async (...a) => (await import('./globe-pic.js')).plotPic(...a),
  start(params, { fc, chain }) {
    fcId++; // 之前问的预告、产线不认了
    clearTimeout(fcTimer);
    fcWait = false;
    chainReady = true;
    ui.fc = fc;
    ui.chain = chain;
    ui.sc = fc.graph ? scheme(fc.graph) : null;
    nextSeq();
    versus = ui.pick = null;
    runPlan(params, { timed: !fc.big?.will, rescue: !!fc.rescue });
    planKey = null; // 后面还有几张要排：这一张不能再继续优化
  },
  snap: () => ({ look: ui.look, seq: planSeq, res: ui.res, drawn: ui.drawn, str: ui.str, err: ui.err, flat: ui.flat, unlock: ui.unlock, fc: ui.fc, sc: ui.sc, chain: ui.chain }),
  back({ look: name, seq = seqTop, ...shot }) {
    resetFloor();
    Object.assign(ui, { res: null, drawn: null, str: '', err: null, sc: null, side: null, copied: false }, shot);
    planSeq = shownSeq = seq;
    improveKey = null;
    look(name);
  },
  clear() {
    ui.back = null;
    if (ui.look !== 'open') look('open');
  },
  show: () => render(),
  joined({ params, ...run }) { // 一次全球报一条，不是一张图一条
    const seq = seqTop = Math.max(seqTop, planSeq) + 1;
    rep().then((r) => r.reportGlobe({ ...run, seq, benchMs: runBenchMs, params: forReport(params) }));
    return seq;
  },
});
let setAt = 0, ranSet = 0; // 设置改过几次；开排那一份时是第几次。对不上的那份不接着排（画出来的和左栏对不上）
function changed({ tech = [] } = {}) {
  setAt++;
  if (queued) sized = true; // 替玩家换好、排着队时他又改了设置：太大的照问
  if (ui.note?.settings) ui.note = null;
  ui.back = null; // 改了设置，刚才那张就对不上了
  G.keepEnergy(st);
  save(st);
  if (tech.length) writeTech(st, tech);
  forecast();
  stale();
}
/** 换到后台说的那一级（科技选项跟着变）；带子、分拣器都不够快的两样一起换 */
function upgrade(up) {
  const tech = P.upgradesOf(up);
  for (const k of tech) st[k] = up[k];
  if (tech.length) changed({ tech });
}
const isRaw = (x) => x.status === 'raw';
const grid = (list, cell) => gridOf(list, { at: (x) => [x.row, x.col], cell });
/** 第 i 样目标换成 id（i 等于目标数是再加一样）；已经有这一样的选中它，不重复加 */
function setGoal(i, id) {
  G.refill(st);
  const prev = st.targets[i];
  if (prev && energyPer(st, st, prev)) {
    prev.rate = energyCount(st, st, prev);
    delete prev.n;
    dropGrid(prev);
  }
  if (LAUNCH_RECIPE[id] && launchMode(st, { id })) delete st.recipes[id]; // 建筑页选的是做这种建筑，不是它的阵列（同旧版）
  const at = st.targets.findIndex((t) => t.id === id);
  if (at >= 0 && at !== i) st.sel = at;
  else if (i < st.targets.length) {
    if (st.targets[i].id !== id) rareAllOn(st);
    st.targets[i].id = id;
  } else {
    st.targets.push({ id, rate: 60 });
    st.sel = st.targets.length - 1;
    if (Number(st.recipes[1121]) === FRAC_RECIPE) delete st.recipes[1121]; // 分馏塔阵列一次只排一样：再加一样就换回一般的做法
  }
  suggest = true;
  changed();
}
/** 弹窗里按住 Shift 连着选（ui/picker.js 的 multi）：从名字点进来的，第一下换掉那一样，后面的接着加；从「添加目标」进来的都是加。
 *  再点一下选上的去掉它。关掉以后停在这次选的头一样，一样一样改数量 */
function manyGoals(i) {
  let swap = i < st.targets.length;
  const picked = [];
  return {
    max: P.MAX_GOALS,
    pick(v, tab) {
      const id = Number(v), at = st.targets.findIndex((t) => t.id === id);
      if (!id || tab === '3') return null; // 消耗页的阵列一次只排一样
      if (at >= 0 && !(swap && at === i)) {
        removeGoal(at);
        if (at < i) i--;
      } else if (!swap && st.targets.length >= P.MAX_GOALS) return 'full';
      else {
        setGoal(swap ? i : st.targets.length, id);
        swap = false;
        picked.push(id);
      }
      return st.targets.length;
    },
    done() {
      const first = st.targets.findIndex((t) => picked.includes(t.id));
      if (first >= 0) st.sel = first;
      save(st);
      render();
    },
  };
}
/** 弹窗里的格子：物品、建筑、消耗三页，搜字时只列搜到的 */
function goalCells(tab, q, mobile) {
  const has = (id) => st.targets.some((t) => t.id === id);
  // 搜到的也照游戏格位排，桌面留原顺序。
  const hits = (list) => mobile ? list.sort((a, b) => a.page - b.page || a.row - b.row || a.col - b.col) : list;
  if (tab === '3') {
    const on = (x) => (x.id === FRAC_TILE ? fracMode(st, { id: 1121 }) && has(1121) : has(x.id) && launchMode(st, { id: x.id }));
    const c3 = (x) => (globe.on() && CONSUME.includes(x.id) && !G.arrayOk(st, x.id) ? { value: '', name: x.name, off: true, tip: G.arrayWhy(x.id) } : CONSUME.includes(x.id) ? { value: String(x.id), name: x.name, on: on(x), tip: `${x.name}：${CONSUME_TIP[x.id]}` } : { value: '', name: x.name, off: true, tip: CONSUME_NO[x.id] ? `${x.name}：${CONSUME_NO[x.id]}` : '消耗页只能点亮着的几格' });
    if (q) return hits(CAT.filter((x) => CONSUME.includes(x.id) && hit(x.name, q))).map(c3);
    return grid(CAT.filter((x) => x.page === 2), c3);
  }
  const cell = (x) => (isRaw(x) ? { value: '', name: x.name, off: true } : { value: String(x.id), name: x.name, on: has(x.id) });
  if (q) return hits(CAT.filter((x) => !isRaw(x) && hit(x.name, q))).map(cell);
  return grid(CAT.filter((x) => x.page === Number(tab)), cell);
}
/** 消耗页一次只出一张阵列：目标换成这一个，配方换成它的阵列（燃料、弹药原来选过的留着）。cur 是换掉的那一样 */
function setArray(id, cur) {
  if (cur === id && st.targets.length === 1 && consumeMode(st)) return;
  const prev = st.targets.find((t) => t.id === id);
  const wasEnergy = prev && energyPer(st, st, prev);
  G.refill(st);
  const keep = FUEL_RECIPES[id]?.[Number(st.recipes[id])] != null;
  if (!keep) st.recipes[id] = id === 1121 ? 115 : LAUNCH_RECIPE[id];
  if (cur !== id) rareAllOn(st);
  const t = { id, rate: prev?.rate ?? COUNT_DEFAULT[id] ?? 60 };
  if (energyPer(st, st, t)) t.n = wasEnergy ? energyCount(st, st, prev) : Math.max(1, Math.round(t.rate));
  st.targets = [t];
  st.sel = 0;
  suggest = true;
  changed();
}
/** 目标现在在哪一页：物品、建筑、消耗 */
const pageOf = (t) => (t && (launchMode(st, t) || fracMode(st, t)) ? '3' : String(byId.get(t?.id)?.page ?? 1));
/** 点了画布上的一块（底栏的「工序图」也是）：放大进去，左上角就改它（用户 12/29）。有排好的图就看图，没有的问这一块的预告、画工序图；还没排的阵列没有工序图，只选中 */
function plotTo(key) {
  const had = document.activeElement !== document.body;
  if (globe.running) return; // 正在排：看着整颗星一块一块画出来
  const known = chainReady && !fcWait && planetSide.at === key && planetSide.chain === ui.chain; // 这一块的预告和工序图都在手上：不用再问，马上换
  globe.look(globe.opens(key));
  flipped = !planet();
  if (ui.copied) markCopied(false); // 「已复制」说的是换画面以前的那张
  if (globe.pick(key)) return refocus(had, '[data-act="g-whole"]');
  if (!known) ui.fc = ui.chain = null; // 后台回话前先换过去，别留着上一块的工序图
  render();
  if (!planet()) refocus(had, '[data-act="g-whole"]');
  if (!known) forecast({ immediate: true });
}
/** 换了画面，原来有焦点的那个钮不在了：放到新画面上接得上的那个，键盘接着用 */
function refocus(had, pick) {
  if (had && document.activeElement === document.body) [...document.querySelectorAll(pick)].find((e) => e.offsetParent)?.focus({ preventScroll: true });
}
let flipped = false; // 刚点的这一下换了画面：连着点的第二下不算，不然正好点在新画面的卡片、勾上
/** 回到整颗星 */
function planetBack() {
  const had = document.activeElement !== document.body;
  globe.look(false);
  flipped = true;
  if (ui.copied) markCopied(false);
  ui.back = null;
  ui.side = null;
  big(false);
  render();
  refocus(had, `.gn-gm-b[data-v="${st.globe.at}"]`);
}
function planetOn() {
  G.enter(st, FRESH.targets);
  globe.look(false);
  suggest = true;
  changed();
  if (narrow.matches) phPage('bp'); // 窄屏分两页，位置在「图纸」那页勾
}
/** 离开全球：进来之前的那份放回来。lat 点的是哪一档 */
function planetOff(lat) {
  globe.stop(); // 先停：正在排的那块不是开排前选着的，离开以后再停会把别处的方案收进全球
  G.leave(st);
  if (lat) st.lat = lat;
  changed();
}
function pickGoal(i) {
  const cur = st.targets[i]?.id, add = i >= st.targets.length, title = add ? '添加目标产物' : '更换目标产物'; // 同 4.6 的大弹窗（用户 12/25）
  const line = !globe.on() || G.lineOk(st); // 全球：两极放不下产线，物品、建筑两页灰掉
  openPicker({
    title: globe.on() ? `${plotOf(st.globe.at).name}：${title}` : title,
    // 两样起标题旁边有「去掉这一样」（同计算器；宽屏不再在右上角放「去掉这样」，和「添加目标」叠字，用户 12/25）
    remove: !add && st.targets.length > 1 ? { label: '去掉这一样', run: () => removeGoal(i) } : null,
    // 第 3 页「消耗」：格子照建筑页摆，亮着的几格出它们的阵列（发电、发射、炮阵……），分馏塔那格目标是重氢（同旧版）
    // 「添加目标」不给消耗页：阵列一次只排一样，选了会把已有的几样全换掉（Astra 12/19）
    tabs: [['1', '物品', !line], ['2', '建筑', !line], ...(add ? [] : [['3', '消耗']])],
    tab: pageOf(st.targets[i]),
    cells: goalCells,
    multi: line ? manyGoals(i) : null,
    onPick: (v, tab) => {
      const id = Number(v);
      if (!id) return;
      if (tab === '3') return setArray(id === FRAC_TILE ? 1121 : id, cur); // 消耗页一次只出一张阵列
      setGoal(i, id);
    },
  });
}
const nice = (v) => { const p = 10 ** Math.floor(Math.log10(Math.max(1, v))); return p >= 10 ? p / 2 : 1; };
const TECH_MENU = {
  'kind:assembler': ['assembler', ['2303', '2304', '2305', '2318'].map((v) => [v, P.MACHINE[v]]), '制造台'],
  'kind:smelter': ['smelter', ['2302', '2315', '2319'].map((v) => [v, P.MACHINE[v]]), '熔炉'],
  'kind:chemical': ['chemical', ['2309', '2317'].map((v) => [v, P.MACHINE[v]]), '化工厂'],
  'kind:lab': ['lab', ['2901', '2902'].map((v) => [v, P.MACHINE[v]]), '研究站'],
  station: ['station', Object.entries(P.STATION), '物流'],
  power: ['power', Object.entries(P.POWER), '供电'],
  sorter: ['sorter', Object.entries(P.SORTER), '分拣器'],
  belt: ['belt', Object.entries(P.BELT), '传送带'],
};
const SYNCED = new Set(['assembler', 'smelter', 'chemical', 'lab', 'power', 'sorter', 'belt', 'spray', 'pilertech', 'labstack', 'pile']);

// 改数后点生成：到 click 再让数字失焦，免得按下时重画手机底栏把按钮换掉。
const numberField = '[data-act="rate"], .gn-num';
const editing = () => document.activeElement?.matches?.(numberField);
// 从报错的数改起时，手机按钮要能接到让输入框失焦的那一次点击。
document.addEventListener('input', (e) => {
  if (ui.fc?.error && e.target.matches?.(numberField)) renderPhone();
});
document.addEventListener('mousedown', (e) => {
  if (editing() && e.target.closest?.('[data-act="generate"], [data-act="too-big"]')) e.preventDefault();
});
document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-act]');
  if (!t || t.disabled || (flipped && e.detail > 1)) return;
  flipped = false;
  const act = t.dataset.act;
  if (act === 'retry-engine' && graphFailed()) {
    ui.err = ui.chain = null;
    queued = autoRun = false;
    if (engine.failed) begin();
    else forecast();
    return render();
  }
  if (act === 'tk-open') return e.detail === 0 || noHover.matches ? stripToggle(t.closest('.gn-rc')) : undefined; // 鼠标只靠指着弹，点了不开不关（用户 12/25「取消点击触发」）；键盘回车、没有悬停的触屏照旧点开
  if (act === 'tk') return stripPick(t, e.detail === 0);
  if (act === 'ph') return phPage(t.dataset.v);
  if (act === 'generate' || act === 'too-big') {
    if (editing()) {
      const el = document.activeElement;
      // 失焦会恢复原值，先记住这次点生成时填的数。
      const text = el.matches('[data-act="rate"]') ? el.textContent : '';
      const v = readAmount(text, LANG);
      el.blur();
      if (tooSmall(v, text)) return;
      if (v === 0 && /0/.test(text)) return settingWarning('产量要大于 0');
    }
    return generate({ checkSize: true });
  }
  if (act === 'regen') return generate();
  if (act === 'extra-on') { st.extra = '1'; changed(); return generate(); }
  // 换配方（样图 v4）：画好的图先留着，回到工序图换珍奇、换配方；什么都没改的话「回到刚才的蓝图」还能回去
  if (act === 'fix' && ui.look === 'done' && hasResult()) {
    ui.back = { size: ui.drawn.size };
    if (!ui.chain) forecast();
    return look('open');
  }
  if (act === 'back') {
    const ok = !!ui.back && hasResult();
    ui.back = null;
    return ok ? look('done') : render();
  }
  if (act === 'fuel') {
    if (globe.on() && globe.goal.lock) return;
    const f = fuelOf(st);
    if (!f) return;
    const now = Number(st.recipes[f.t.id]);
    return openMenu(t, { title: `烧什么${f.label === '弹药' ? '弹药' : ''}`.replace('烧什么弹药', '用哪种弹药'), items: f.options.map(([r, name]) => ({ value: r, label: name, on: Number(r) === now })) }, (v) => {
      if (Number(v) === now) return;
      st.recipes[f.t.id] = Number(v);
      changed();
    });
  }
  if (act === 'view') return peekTo(t.dataset.v);
  if (act === 'import-guide' && ui.note?.guide && canCopy()) {
    if (narrow.matches) phPage('bp');
    ui.side = { kind: 'guide' };
    renderSide();
    $('[data-slot="panel"]').scrollTop = 0;
    $('.gn-guide .gn-pw-x')?.focus({ preventScroll: true });
    if (phone()) $('.gn-guide')?.scrollIntoView?.({ block: 'start' });
    else revealPanel();
    return;
  }
  if (act === 'like') return like();
  if (act === 'to-check') return $('.gn-notice')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  if (act === 'howto') return howtoDialog();
  if (act === 'fb-send') return feedback(t);
  if (act === 'improve') return improve();
  if (act === 'floor') return floorTo(t.dataset.v);
  if (act === 'power' && ui.side?.kind === 'guide') return $('.gn-guide .gn-pw-x')?.focus();
  if (act === 'power' && narrow.matches) { // 窄屏没有右栏：照旧展开用电那块
    ui.side = ui.side?.kind === 'power' ? null : { kind: 'power' };
    render();
    return revealPanel();
  }
  if (act === 'power') { // 宽屏底栏「工作用电」：右栏换到用电那页（盖在上面的细节先收起）
    ui.side = null;
    ui.rail = 'power';
    render();
    return fx($('.gn-rail [role=tabpanel]'), SOFT, 200);
  }
  if (act === 'yield') { // 宽屏底栏「满产」：右栏换到产量那页
    ui.side = null;
    ui.rail = 'yield';
    render();
    return fx($('.gn-rail [role=tabpanel]'), SOFT, 200);
  }
  if (act === 'pw-mode') { // 用电：额定功耗 ↔ 待机功耗（用户 12/25）
    ui.pwMode = t.dataset.v === 'idle' ? 'idle' : 'work';
    renderRail();
    renderSide();
    return fx($('.gn-rail .gn-pw') ?? $('.gn-panel .gn-pw'), SOFT, 200);
  }
  if (act === 'yield-pick') { // 点哪种成品就看哪种
    ui.pick = t.dataset.v;
    renderRail();
    renderRes();
    return document.querySelectorAll('.gn-yl-big, .gn-yl').forEach((e) => fx(e, SOFT, 200));
  }
  if (act === 'rail') {
    if (ui.rail === t.dataset.v) return;
    ui.rail = t.dataset.v;
    renderRail();
    return fx($('.gn-rail [role=tabpanel]'), SOFT, 200);
  }
  if (act === 'side-close') return closeSide();
  if (act === 'st-role' || act === 'st-set' || act === 'st-flag') return stationEdit(t);
  if (act === 'cover') { ui.cover = !ui.cover; board?.cover(ui.cover); return renderBar(); }
  if (act === 'fit') return board?.fit();
  if (act === 'zoom-in') return board?.zoomBy(1.25);
  if (act === 'zoom-out') return board?.zoomBy(0.8);
  if (act === 'big') return big(!document.body.classList.contains('gn-big'));
  if (act === 'copy-image') return copyImage(t);
  if (act === 'up-ahead') return upgrade(ui.fc?.upgrade);
  if (act === 'sorter-to') return upgrade({ main: 'sorter', sorter: t.dataset.v });
  if (act === 'upgrade') { upgrade(ui.err?.up); return generate(); }
  // 继续优化时「停下」是交回到这时最好的那张（后台 stop）；普通生成时是不要这一轮了（后台 cancel，同旧版）
  if (act === 'stop') return ui.run?.improve ? engine.send({ type: 'stop', id: reqId }) : cancelRun();
  if (act === 'copy') return copy();
  if (act === 'copy-part') return copy('part', Number(t.dataset.v));
  if (act === 'copy-debug') return copy('debug');
  if (act === 'pick') return pickGoal(st.sel);
  if (act === 'add') return pickGoal(st.targets.length);
  if (act === 'goal') {
    if (globe.on() && globe.goal.lock) return;
    const i = Number(t.dataset.i);
    if (i === st.sel) return pickGoal(i);
    st.sel = i;
    return render();
  }
  if (act === 'rm-goal') return removeGoal(st.sel);
  if (act === 'more' || act === 'less') {
    const t = st.targets[st.sel], v = amountNow(), step = energyPer(st, st, t) ? energyStep(t) : nice(v);
    return setAmount(Math.max(step, Math.round((v + (act === 'more' ? step : -step)) / step) * step));
  }
  if (P.OPTIONS.some((o) => o.name === act) && t.dataset.v != null) {
    if (st[act] === t.dataset.v) return;
    if (act === 'lat' && t.dataset.v === 'globe') return planetOn();
    if (act === 'lat' && globe.on()) return planetOff(t.dataset.v);
    st[act] = t.dataset.v;
    return changed();
  }
  if (act === 'g-plot') return plotTo(t.dataset.v);
  if (act === 'g-graph') return plotTo(st.globe.at);
  if (act === 'g-whole') return planetBack();
  if (act === 'g-tick') {
    globe.tick(t.dataset.v);
    globe.look(false);
    return changed();
  }
  if (act === 'g-twin') { // 画布上那一块自己的：改回和北边一样
    if (!globe.take(t.dataset.v)) return;
    globe.twin();
    return changed();
  }
  if (act === 'g-more') return globe.more();
  if (act === 'tech') return techMenu(t);
  if (act === 'techfold') { ui.techOpen = !ui.techOpen; return render(); }
  if (act === 'tune') {
    return openMenu(t, { title: '一键换整套', items: P.TUNES.map(([label, note], i) => ({ value: String(i), label, note })) }, (v) => {
      changed({ tech: P.useTune(st, Number(v)).filter((k) => SYNCED.has(k)) });
    });
  }
  if (act === 'help') return showTip(t, raw(HELP[t.dataset.v] ?? ''));
  if (act === 'ext-fit' && gcam.moved()) return gcam.reset();
  if ((act === 'ext-fit' || act === 'ext-read') && graph.zoom) {
    graph.choice = act === 'ext-fit' ? 'fit' : 'read';
    graph.scroll = graph.anchor = null;
    fitExt();
    return renderBar();
  }
  if (act === 'ext-pick') {
    if (dragged && e.detail !== 0) return;
    const name = t.dataset.name;
    if (graph.zoom === 'read' || gcam.moved()) graph.anchor = anchorOf(name);
    X.setExt(st, name, !X.extOn(st, ui.chain, name, nameToId), nameToId);
    return changed();
  }
  // 右栏一行就是一个开关：点哪里都换成另一边
  if (act === 'ext-flip') {
    const on = t.dataset.on !== '1';
    if (t.dataset.ext) X.setExt(st, t.dataset.ext, on, nameToId);
    else X.setUses(st, t.dataset.uses, on, !!t.dataset.rare);
    return changed();
  }
});
// ---------- 画布上面那排十格（parts.js 的 techStrip）：指着停一下出菜单（样式里等 0.15 秒）；鼠标点了不开（用户 12/25），触屏点一下开 / 关；
// 选好了这格先收起来（shut），鼠标移出这格才又能指开（同样图 v4）。键盘：回车开，Tab 进菜单，Esc 收 ----------
const noHover = matchMedia('(hover: none)');
function stripAria() {
  for (const c of document.querySelectorAll('.gn-rc')) c.querySelector('.gn-rch')?.setAttribute('aria-expanded', c.classList.contains('open') ? 'true' : 'false');
}
function stripClose(shut = null) {
  for (const c of document.querySelectorAll('.gn-rc.open')) c.classList.remove('open');
  shut?.classList.add('shut');
  stripAria();
}
function stripToggle(cell) {
  if (!cell) return;
  const menu = cell.querySelector(':scope > .gn-mm'); // 指着已经弹出来的也算开着（还在等那 0.15 秒的不算）
  const was = cell.classList.contains('open') || (!!menu && getComputedStyle(menu).visibility === 'visible' && !cell.classList.contains('shut'));
  stripClose(was ? cell : null);
  if (!was) { cell.classList.remove('shut'); cell.classList.add('open'); placeSubs(cell); }
  stripAria();
}
/** 二级菜单（叠几层、改良级别）往右开；右边放不下就往左开（外语的字长，开的时候才量得准）。「怎么喷」一直往左（lf） */
function placeSubs(cell) {
  for (const m of cell.querySelectorAll('.gn-mi > .gn-mm:not(.lf)')) {
    const r = m.parentElement.getBoundingClientRect(), w = m.offsetWidth, right = innerWidth - 8 - r.right, left = r.left - 8;
    m.classList.toggle('flip', w > right && left > right);
  }
}
/** 键盘在那排的菜单里：上下在一列里挪，右边进二级菜单，左边退回来（同计算器） */
function stripArrow(e) {
  if (e.target.matches?.('.gn-num')) return false; // 填数时上下键是加减一
  const b = e.target.closest?.('.gn-rc .gn-mb'), step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
  if (!b) {
    const cell = step && e.target.closest?.('.gn-rc.open');
    const list = cell ? [...cell.querySelectorAll(':scope > .gn-mm > .gn-mi > .gn-mb:not([disabled])')] : [];
    (list.find((x) => x.getAttribute('aria-checked') === 'true') ?? list[0])?.focus();
    return list.length > 0;
  }
  const list = [...b.closest('.gn-mm').querySelectorAll(':scope > .gn-mi > .gn-mb:not([disabled])')];
  const to = step ? list[(list.indexOf(b) + step + list.length) % list.length]
    : e.key === 'ArrowRight' ? b.parentElement.querySelector(':scope > .gn-mm .gn-mb:not([disabled])')
    : e.key === 'ArrowLeft' ? b.closest('.gn-mm').parentElement.closest('.gn-mi')?.querySelector(':scope > .gn-mb') : null;
  to?.focus();
  return !!to;
}
function stripPick(t, keyboard) {
  const { k, v } = t.dataset, cell = t.closest('.gn-rc');
  stripClose(cell);
  if (keyboard) cell?.querySelector('.gn-rch')?.focus();
  else t.blur(); // 移到下一栏时，旧的二级菜单不能靠焦点继续接收点击
  if (k === 'tune') {
    return changed({ tech: P.useTune(st, Number(v)).filter((x) => SYNCED.has(x)) });
  }
  if (k === 'auto') {
    if (!canAutoSort(st)) return;
    st.autoSorter = !autoSorterOn(st);
    return changed();
  }
  if (k === 'piler' || k === 'fold') {
    if (!(k === 'piler' ? pilesOf : foldsOf)(st)) return;
    st[k] = st[k] === '0' ? '1' : '0';
    return changed();
  }
  if (k === 'spray') {
    if (t.dataset.w) { st.sprayWay = t.dataset.w; st.wayPicked = true; }
    const next = sprayValue(Number(v), st.sprayWay);
    if (next === st.spray) return;
    st.spray = next;
    return changed({ tech: ['spray'] });
  }
  const val = k === 'labstack' ? Number(v) : v;
  if (String(st[k]) === String(val)) return;
  st[k] = val;
  changed({ tech: SYNCED.has(k) ? [k] : [] });
}
document.addEventListener('pointerdown', (e) => {
  if (!e.target?.closest?.('.gn-rc.open')) stripClose();
});
document.addEventListener('pointerover', (e) => {
  const at = e.target.closest?.('.gn-rc');
  if (at) placeSubs(at);
  for (const c of document.querySelectorAll('.gn-rc.shut')) if (!c.contains(e.target)) c.classList.remove('shut');
});
aimMenus({ rows: '.gn-mi.has', any: '.gn-mi', sub: ':scope > .gn-mm' });
document.addEventListener('focusout', (e) => {
  const c = e.target.closest?.('.gn-rc');
  if (c && e.relatedTarget && !c.contains(e.relatedTarget)) { c.classList.remove('open', 'shut'); stripAria(); } // 菜单收起时按钮藏起来也会失焦（relatedTarget 空），那不算走开
});
function stripEscape() {
  const open = [...document.querySelectorAll('.gn-rc.open, .gn-rc:hover:not(.shut)')];
  if (!open.length) return false;
  const back = open.find((c) => c.contains(document.activeElement));
  for (const c of open) { c.classList.remove('open'); c.classList.add('shut'); }
  stripAria();
  back?.querySelector('.gn-rch')?.focus();
  return true;
}
function techMenu(row) {
  if (row.dataset.name === 'spray') return sprayMenu(row);
  const spec = TECH_MENU[row.dataset.name];
  if (!spec) return;
  const [key, items, title] = spec;
  // 分拣器多一项开关（同旧版）：按负荷和距离逐根挑，最多低一级；传送带多两项「不用自动集装机」「带子不上下叠」
  const auto = key === 'sorter' ? [{ group: '' }, { value: 'auto', label: '够用时换低一级分拣器', role: 'menuitemcheckbox', on: canAutoSort(st) && autoSorterOn(st), disabled: !canAutoSort(st) }]
    : key === 'belt' ? [{ group: '' }, { value: 'piler', label: '不用自动集装机', role: 'menuitemcheckbox', on: pilesOf(st) && st.piler === '0', disabled: !pilesOf(st) }, { value: 'fold', label: '带子不上下叠', role: 'menuitemcheckbox', on: foldsOf(st) && st.fold === '0', disabled: !foldsOf(st) }] : [];
  openMenu(row, { title, items: [...items.map(([v, label]) => ({ value: v, label, on: String(st[key]) === v })), ...auto] }, (v) => {
    if (v === 'auto') {
      st.autoSorter = !autoSorterOn(st);
      return changed();
    }
    if (v === 'piler' || v === 'fold') {
      st[v] = st[v] === '0' ? '1' : '0';
      return changed();
    }
    if (String(st[key]) === v) return;
    st[key] = v;
    changed({ tech: SYNCED.has(key) ? [key] : [] });
  });
}
/** 增产剂三档：快几成、多几成（同计算器的 SPRAY） */
const SPRAY_LEVELS = [null, { short: 'Mk.I', speed: 25, extra: 12.5 }, { short: 'Mk.II', speed: 50, extra: 20 }, { short: 'Mk.III', speed: 100, extra: 25 }];
const WAY_NAME = { last: '只喷最后一道', machines: '设备最少', power: '用电最少', extra: '全增产', speed: '全加速' };
const WAY_NOTE = { last: '只有最后一道喷，前面的都不喷', ...Object.fromEntries(P.WAYS.slice(1).map(([w, , note]) => [w, note])) };
/**
 * 科技选项的增产剂（同计算器顶栏那个菜单，不列设备、用电那几栏）：上面不喷和三档，下面「怎么喷」五种（只喷最后一道是默认，计算器没有）。
 * 换档接着用记着的喷法；不喷时点喷法按 Mk.III，自己点过的喷法以后打开还是它（wayPicked）
 */
function sprayMenu(row) {
  const sp = sprayParts(st.spray), L = sp.level || 3;
  const way = (w) => ({ value: `W${w}`, label: WAY_NAME[w], note: WAY_NOTE[w], on: !!sp.level && sp.mode === w });
  openMenu(row, { title: '增产剂', items: [
    { value: 'L0', label: '不喷增产剂', note: '整张图都不喷', on: !sp.level },
    ...[1, 2, 3].map((l) => ({ value: `L${l}`, label: SPRAY_LEVELS[l].short, note: `快 ${SPRAY_LEVELS[l].speed}% · 多 ${SPRAY_LEVELS[l].extra}%`, on: sp.level === l })),
    { group: `怎么喷（${SPRAY_LEVELS[L].short}）` },
    way('last'),
    { group: '' },
    way('machines'), way('power'),
    { group: '' },
    way('extra'), way('speed'),
  ] }, (v) => {
    if (v[0] === 'W') {
      st.sprayWay = v.slice(1);
      st.wayPicked = true;
    }
    const next = v[0] === 'L' ? sprayValue(Number(v.slice(1)), st.sprayWay) : sprayValue(L, st.sprayWay);
    if (next === st.spray) return;
    st.spray = next;
    changed({ tech: ['spray'] });
  });
}
// ---------- 外部供应（ext.js）：生成前画布里的工序图、右边那栏；改了一样，预告和产线都重算 ----------
// 同一组目标记住读图方式。换页、生成时换上墨层都可能重建滚动层，先记住取景。
let graph = {};
const gcam = graphCam(canvas, { on: () => pre() && !narrow.matches && ui.peek === 'plan', onMove: () => renderBar() });
const hover = graphHover(canvas);
function saveExt() {
  const cv = $('.gn-xcv');
  if (graph.zoom === 'read' && cv?.clientWidth) graph.scroll = [cv.scrollLeft, cv.scrollTop];
}
function anchorOf(name) {
  const cv = $('.gn-xcv'), btn = $(`.gn-xc[data-name="${CSS.escape(name)}"]`);
  if (!cv?.clientWidth || !btn) return null;
  const box = cv.getBoundingClientRect(), r = btn.getBoundingClientRect();
  return { name, x: r.left - box.left, y: r.top - box.top };
}
const goalIds = () => st.targets.map((t) => t.id).join(',');
/** 照画布现在多大排的工序图（窄屏不看画布多大，照旧竖着排）；同几样目标记着上次横着还是竖着 */
function graphNow() {
  const v = $('.gn-view'), room = { w: v.clientWidth, h: v.clientHeight }, size = `${room.w}×${room.h}`;
  const was = graph.key === goalIds() && graph.size === size ? $('.gn-xg')?.dataset.flow : ''; // 画布换了大小就重新挑
  graph.size = size;
  return X.extCanvas(ui.chain, { ink: ui.look === 'run', room: narrow.matches ? null : room, was });
}
/** 画布换了大小：照新的大小重新排（换大图、拉窗口） */
function redrawExt() {
  const g = $('.gn-xg');
  if (g) {
    const ink = g.style.getPropertyValue('--inked'); // 生成中上到哪了：重画出来的是 0，接着写回去
    put('view', graphNow());
    if (ink) $('.gn-xg')?.style.setProperty('--inked', ink);
    paintXmas();
  }
  fitExt();
  hover.refresh();
}
function fitExt() {
  const cv = $('.gn-xcv'), g = $('.gn-xg');
  const key = goalIds();
  if (graph.key !== key) { graph = { key, size: graph.size }; gcam.reset(); }
  graph.zoom = '';
  if (!cv?.clientWidth || !cv.clientHeight || !g?.offsetWidth) return;
  // CSS zoom 会影响布局，优先取工序图写在行内的原始尺寸。
  const w = parseFloat(g.style.width) || g.offsetWidth, h = parseFloat(g.style.height) || g.offsetHeight;
  if (!narrow.matches) { // 宽屏：整张摆好、占满画布，看细处用滚轮放大（graph-cam.js）
    g.style.zoom = String(X.fullZoom({ w: cv.clientWidth, h: cv.clientHeight }, w, h));
    gcam.apply(graph.anchor, () => anchorOf(graph.anchor.name));
    if (chainReady) graph.anchor = null;
    return;
  }
  gcam.reset();
  const fit = Math.min(1, (cv.clientWidth - 48) / w, (cv.clientHeight - 48) / h);
  if (fit < 1) graph.zoom = graph.choice ?? (11 * fit < 10 ? 'read' : 'fit');
  if (graph.zoom !== 'read') {
    g.style.zoom = String(fit);
    cv.scrollLeft = cv.scrollTop = 0;
    return;
  }
  g.style.zoom = '1.2';
  // 优先留住刚点的物品。点开外供后上游会增减，照旧滚动量会跳到别的物品。
  const old = graph.anchor, now = old && anchorOf(old.name);
  if (now) {
    cv.scrollLeft += now.x - old.x;
    cv.scrollTop += now.y - old.y;
  } else if (graph.scroll) {
    [cv.scrollLeft, cv.scrollTop] = graph.scroll;
  } else {
    const goal = $('.gn-xc.goal')?.getBoundingClientRect();
    if (!goal) return;
    const box = cv.getBoundingClientRect();
    cv.scrollLeft += goal.left + goal.width / 2 - box.left - cv.clientWidth / 2;
    cv.scrollTop += goal.bottom - box.top + 24 - cv.clientHeight;
  }
  if (chainReady) graph.anchor = null;
}
addEventListener('resize', () => { if (pre()) { saveExt(); fitPage(); } });

// 滚动交给浏览器，边缘可以继续滚页面。只挡本次拖动或多指操作尾随的 click，键盘照常点。
let finger = null, dragged = false;
document.addEventListener('pointerdown', (e) => {
  if (finger || e.isPrimary === false) { dragged = true; return; }
  dragged = false;
  if (e.target?.closest?.('.gn-xcv')) finger = { id: e.pointerId, x: e.clientX, y: e.clientY };
}, true);
function trackFinger(e) {
  if (!finger || finger.id !== e.pointerId) return;
  if (Math.hypot(e.clientX - finger.x, e.clientY - finger.y) > 6 || e.type === 'pointercancel') dragged = true;
  if (e.type !== 'pointermove') finger = null;
}
for (const type of ['pointermove', 'pointerup', 'pointercancel']) document.addEventListener(type, trackFinger, true);

/** 去掉第 i 样目标（「去掉这样」、右键格子，用户 12/19 晚）：选中的跟着挪，不跳到别的格子 */
function removeGoal(i) {
  if (st.targets.length < 2 || !st.targets[i]) return;
  G.refill(st);
  st.targets.splice(i, 1);
  if (st.sel > i || st.sel >= st.targets.length) st.sel = Math.max(0, st.sel - 1);
  suggest = true;
  changed();
}
// 顶栏点「蓝图预览器」：带上现在这张蓝图过去（同旧版：放在这个标签页的 sessionStorage dsphc-view-bp，预览器打开时取走；还没生成就不带）
const VIEW_BP = 'dsphc-view-bp';
document.addEventListener('click', (e) => {
  const a = e.target.closest?.('a.nx-tab[href]'), path = a ? new URL(a.href, location.href).pathname : '';
  // 「量产计算器」：现在的目标带回去（用户 12/06「把当前的目标产物带回到计算器」，那边能撤销）；点下去这一刻写进地址，浏览器照点完时的 href 跳
  if (/\/(calc\/?|index\.html)$/.test(path)) { // 网站上是 /calc/，DSQ 那份是同目录的 index.html
    const plan = calcPlan(st, idOfName, pending() ? null : ui.fc, chainReady ? ui.chain : null);
    a.href = path + (plan ? `#plan=${encodeURIComponent(JSON.stringify(plan))}` : '');
    return;
  }
  if (!/\/viewer(\/|\.html)?$/.test(path)) return;
  try {
    sessionStorage.removeItem(VIEW_BP);
  } catch {
    return; // 浏览器不让存：不带
  }
  const str = (planet() ? globe.whole : soloNow())?.str ?? ui.str; // 全球：看整颗星时是拼好的整张，放大看一块时是它单独的那张
  if (!(canCopy() || globe.whole) || !str.startsWith('BLUEPRINT:')) return;
  try {
    sessionStorage.setItem(VIEW_BP, str);
  } catch {
    // 太大存不下（大图几万个建筑）：只带一个记号过去，那边说一句（同旧版）
    try {
      sessionStorage.setItem(VIEW_BP, 'too-big');
    } catch { /* 浏览器不让存：不带 */ }
  }
}, true);
let lastPointer = '';
document.addEventListener('pointerdown', (e) => { lastPointer = e.pointerType; }, true);
document.addEventListener('contextmenu', (e) => {
  if (lastPointer === 'touch' || lastPointer === 'pen') return;
  const g = e.target.closest?.('.nx-goal[data-i]');
  if (!g || st.targets.length < 2 || (globe.on() && globe.goal.lock)) return;
  e.preventDefault();
  removeGoal(Number(g.dataset.i));
});

// 极小的小数转成数字时就可能变成 0，靠原文区分真的零。
const tooSmall = (v, text) => roundAmount(v) === 0 && /[1-9]/.test(text);
/** 每分钟几个和短码一样留三位小数，几带、几座留六位 */
const roundAmount = (v) => (goalKey() === 'rate' && st.targets[st.sel] && !energyPer(st, st, st.targets[st.sel]) ? rate3(v) : +v.toFixed(6));
// 大数字直接改：按回车或者点别处才算（同计算器）
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.matches?.('[data-act="rate"]')) { e.preventDefault(); e.target.blur(); return; }
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('[role="button"][data-act]:not(button)')) { e.preventDefault(); e.target.click(); }
});
document.addEventListener('focusout', (e) => {
  if (!e.target.matches?.('[data-act="rate"]')) return;
  if (e.target.textContent === e.target.dataset.shown) return; // 点进去没改：不写回（写的可能是舍过的数）
  const text = e.target.textContent, v = roundAmount(readAmount(text, LANG));
  if (tooSmall(v, text)) {
    restoreRate(e.target);
    return settingWarning('产量太小，至少填 0.001');
  }
  if (!(v > 0) || !Number.isFinite(v)) return restoreRate(e.target);
  drawn.delete('goal'); // 取整、补齐整圈后，显示规范化的值
  if (!st.targets[st.sel]) return render();
  if (Math.abs(v - amountNow()) < 1e-9) return renderGoal();
  setAmount(v);
});
// 全球：在画布的整颗星上拖，拖哪块先选中哪块。拖着的时候左上角的数和那条跟着走，松手才问后台。拖回原处的、其实是要滚动的，不算改过
let slideRaf = 0;
const slideTo = (fill) => {
  globe.slide(fill);
  slideRaf ||= requestAnimationFrame(() => { slideRaf = 0; renderGoal(); if (planet()) put('view', globe.map()); });
};
let plotHeld = null;
wirePlotDrag(document, {
  grab(key) {
    if (!planet() || !globe.grab(key)) return false;
    plotHeld = G.holdRates(st);
    return true;
  },
  move: slideTo,
  drop(keep) {
    if (!keep) plotHeld.undo();
    if (!plotHeld.same()) return changed();
    globe.release();
    render();
  },
});
document.addEventListener('focusout', (e) => {
  if (ui.fc?.error && e.target.matches?.(numberField)) renderPhone();
});

let copyTimer = 0;
function clearCopy() {
  clearTimeout(copyTimer);
  ui.copied = false;
  ui.note = null;
  try { sessionStorage.removeItem(VIEW_BP); } catch { /* 浏览器不让存 */ }
}
function markCopied(on) {
  ui.copied = on;
  put('copy', copyCell());
  renderPhone();
}
const AIM = '已复制，对着信标贴'; // 后贴的说这句，别的词都不带：底栏只放得下这么长（aim）
/** 全球里复制的是哪一张：part 分开贴的第 i 份；空的是右上角那个大按钮：看整颗星时一起复制，放大看着一块时只复制它（它单独的那张没有，回空的，照平常的复制画布上这张） */
function globePiece(how, i) {
  const once = (n) => (slowPaste(n) ? '已复制，贴下去要等很久' : '已复制，贴一次就行');
  const whole = globe.whole, { at } = st.globe;
  if (how === 'part') {
    const p = whole?.parts[i];
    return p && { str: p.str, run: whole.run, what: 'part', same: () => globe.whole === whole, done: () => globe.partCopied(i), aim: i > 0, say: i ? AIM : '已复制，先贴这份' };
  }
  if (planet()) return whole && { str: whole.str, run: whole.run, what: 'whole', same: () => globe.whole === whole, done: () => {}, say: once(whole.buildings) };
  const one = soloNow();
  if (!one) return null;
  const near = (one.near ?? []).filter((k) => st.globe.on.includes(k)); // 弹射器旁边不能后贴高的建筑
  const aim = st.globe.on.length > 1 && !near.length && globe.begun(at);
  return { str: one.str, run: one.run, what: at, same: () => globe.solo(at) === one, done: () => globe.soloCopied(at), aim, say: st.globe.on.length < 2 ? once(one.buildings) : near.length ? `${plotOf(at).name}已复制。要和${near.map((k) => plotOf(k).name).join('、')}一起贴，分两次会变红` : aim ? AIM : `${plotOf(at).name}已复制${slowPaste(one.buildings) ? '，要等很久' : ''}` };
}
/** how：空的是那个大按钮，part 见 globePiece，debug 不能用的图复制去排查 */
async function copy(how = '', i = 0) {
  const debug = how === 'debug', piece = globe.on() && !debug ? globePiece(how, i) : null;
  if ((!how && globe.on() && !globeCan()) || (!piece && how === 'part')) return;
  const str = piece?.str ?? ui.str, seq = piece?.run.seq ?? shownSeq, res = ui.res, id = reqId;
  const current = () => (piece ? piece.same() : res === ui.res && seq === shownSeq && str === ui.str && id === reqId && (debug ? canDebug() && $('.gn-debug')?.open : canCopy()));
  if (!current()) return;
  try {
    await navigator.clipboard.writeText(str);
  } catch {
    if (!current()) return;
    if (!debug) return toast('复制不了：浏览器没给剪贴板的权限', { kind: 'warn' });
    $('#gn-bp').focus();
    $('#gn-bp').select();
    $('#gn-debug-msg').textContent = '已选中，请手动复制，仅供排查';
    return;
  }
  if (!current()) return;
  if (debug) {
    $('#gn-debug-msg').textContent = '已复制，仅供排查';
    return;
  }
  if (!how) markCopied(!piece || piece.what === (planet() ? 'whole' : st.globe.at)); // 剪贴板还没写完就换了画面：不写在新画面上
  else if (piece && ui.copied) markCopied(false); // 剪贴板里换成这一份了
  if (piece) piece.done();
  else globe.copied();
  if (piece ? !piece.run.sent.has(piece.what) : copiedSeq !== shownSeq) { // 复制只报这一张的第一次（同旧版）；全球里一起复制、分份、每块地方各报一次
    if (piece) piece.run.sent.add(piece.what);
    else copiedSeq = shownSeq;
    rep().then((r) => r.events.send('copy', { seq, ...(piece ? { result: { globe: piece.what } } : {}) }));
  }
  // 样图 16：复制了说一句，这一张还没点过赞的右边多一个「觉得好用，点个赞」（点之前不露总数，用户 12/10 定的）
  const plan = res?.array?.plan, times = Math.ceil((plan?.copies ?? 1) / (plan?.stack ?? 1)); // 一张放不下的：一塔一物、分馏塔和消耗页的阵列（同 parts.js 的 barNeed）
  toast(piece?.say ?? (times > 1 ? `已复制，要贴 ${num(times)} 次` : '已复制'), {
    kind: 'ok', guide: !ui.flat && !piece?.aim, ms: 8000, act: DSQ || piece?.aim || likedSeq === seq ? '' : 'like', word: '觉得好用，点个赞',
  });
  if (narrow.matches && !ui.flat && ui.ph !== 'bp') phPage('bp');
  if (how) return;
  clearTimeout(copyTimer);
  copyTimer = setTimeout(() => markCopied(false), 2500);
}
// ---------- 窄屏（样图 8、19）：两页「设置」「图纸」，底栏写每页现在的样子，最右一格是下一步（生成蓝图、停下、复制蓝图、再排一次） ----------
ui.ph = 'set';
// 换栏、收大图和翻页可能同时发生。等画布可见且宽高确定后再取留白，不重画设置、不重发任务。
let fitFrame = 0;
function fitPage() {
  cancelAnimationFrame(fitFrame);
  fitFrame = requestAnimationFrame(() => {
    if (narrow.matches && ui.ph !== 'bp') return;
    if (pre()) { redrawExt(); renderBar(); }
    else board?.fit();
  });
}
narrow.addEventListener('change', () => {
  if (narrow.matches) {
    big(false);
    if (ui.look !== 'open') phPage('bp');
  }
  fitPage();
});
function phPage(p) {
  if (p === ui.ph) return;
  saveExt();
  ui.ph = p;
  document.body.dataset.ph = p;
  scrollTo(0, 0);
  renderPhone();
  fitPage();
}
const phoneReason = () => ui.look === 'open' && ui.fc?.error && !planet() ? fcError() : '';
function renderPhone() {
  const L = ui.look, fc = ui.fc;
  const updating = L === 'open' && pending(), reason = phoneReason();
  const g = globe.on() ? globe.goal : null, goal = g?.none ? '全球' : P.phoneGoal(g?.st ?? st, nameOf, { pair: ui.fc?.tower?.per === 2 });
  const p = runPct(), pct = Math.round(p * 100), words = ui.run && p == null ? P.runWords(ui.run.improve) : null;
  const sheet = globe.running ? `生成中 ${pct}%` : planet() ? { whole: '拼成一张图了', join: '正在拼成一张', apart: '没拼成一张' }[globe.stage] ?? '还没画' : ui.run ? words?.label ?? `生成中 ${pct}%`
    : L === 'done' ? (P.yieldWord(ui.res) || (ui.flat ? '看图解' : ui.unlock ? '看条件' : '检查通过'))
    : L === 'error' ? '不能用'
    : !st.targets.length ? P.EMPTY : graphFailed() ? P.LOAD_ERROR : !fc ? P.PREPARE : '还没画';
  const big = P.tooBig(fc, direct());
  const hot = !st.targets.length ? { title: P.EMPTY, act: 'pick' }
    : graphFailed() ? { title: '重试', act: 'retry-engine', sub: P.LOAD_ERROR }
    : globe.running ? { title: '停下', act: 'stop', sub: `${pct}%` }
    : planet() && globe.stage === 'join' ? P.phoneGlobe('join')
    : updating ? { title: '生成蓝图', act: 'generate', sub: queued ? P.RECALC : '' }
    : !fc ? { title: '生成蓝图', act: 'generate', sub: queued ? P.WAIT : P.PREPARE }
    : reason && !editing() ? { title: '先改设置', act: 'generate', off: true }
    : L === 'run' || ui.run?.improve ? { title: '停下', act: 'stop', sub: words?.hint ?? `${pct}%` }
    : !soloNow() && (globeHold() || (planet() && globe.stage === 'apart')) ? P.phoneGlobe(globe.stage, globe.sub)
    : L === 'done' || globe.whole ? { title: ui.copied ? '再复制' : globeCopy()?.title ?? '复制蓝图', act: 'copy', off: globe.on() ? !globeCan() : !canCopy(), sub: ui.copied ? '进游戏按 O 贴进去' : globeCopy()?.sub ?? (ui.unlock || `${num(ui.str.length)} 字符`) }
    : L === 'error' ? (P.upgradesOf(ui.err?.up).length ? { title: P.upgradeTitle(ui.err.up), act: 'upgrade' } : { title: '再排一次', act: 'regen' }) : { title: '生成蓝图', act: big ? 'too-big' : 'generate', sub: globe.on() ? globe.sub : fc && !fc.error ? `${num(fc.machines)} 台建筑` : '' };
  put('phbar', phoneBar({ pages: [['set', '设置', goal], ['bp', '图纸', sheet]], on: ui.ph, hot }));
}
/** 底栏「工序图 / 布局图」：生成中点「布局图」看后台目前最好的那张（preview.js 画） */
let PV = null, peekTimer = 0;
async function peekTo(v) {
  if (v === 'layout' && ui.look !== 'run') return;
  ui.peek = v === 'layout' ? 'layout' : 'plan';
  if (ui.peek === 'layout') { PV ??= await import('./preview.js'); await picsReady(); }
  render();
}
/** 新的一张来了：攒半秒再画（大的图画一次要几十毫秒） */
function peekLater() {
  if (peekTimer) return;
  peekTimer = setTimeout(() => { peekTimer = 0; if (ui.look === 'run' && ui.peek === 'layout') render(); }, 500);
}
/** 复制图片（同预览器）：照现在的颜色把布局图画成 PNG 放进剪贴板，不让写的存成文件；底栏说一句 */
async function copyImage() {
  const svg = board?.sheet();
  if (!svg) return;
  const { svgPng, copyPng } = await import('../../ui/snapshot.js');
  const t = st.targets[st.sel] ?? st.targets[0];
  // 大图放大时只画着取景框附近：临时换回整张那一档再取样式（svgPng 取样式在它第一次等待以前，取完就还原）
  const undo = board.whole?.() ?? (() => {});
  let png;
  try {
    png = svgPng(svg, { box: board.fullBox() });
  } finally {
    undo();
  }
  const r = await copyPng(png, `${t ? `${nameOf(t.id)}${t.n ?? t.rate}` : 'blueprint'}.png`);
  toast(r === 'copied' ? '图片已复制' : r === 'saved' ? '浏览器不让复制图片，存成文件了' : '画不出图片', { kind: r === 'failed' ? 'warn' : 'ok' });
}
/** 点赞：一张图点一次；点了才说全站一共多少（我们自己的服务器记，本地打开的不加，同旧版） */
function like() {
  if (!canCopy() || likedSeq === shownSeq) return;
  likedSeq = shownSeq;
  toast('已赞，谢谢', { kind: 'ok' });
  const seq = shownSeq || null;
  rep().then((r) => r.events.like({ seq })).then((v) => { if (v != null && ui.note?.text.startsWith('已赞')) toast(`已赞 (${num(v)})，谢谢`, { kind: 'ok' }); });
}
/** 反馈带的目标和设置：全球的写上每块各做什么 */
const goalNow = () => { if (!globe.on()) return paramsOf(st); const { params, targets } = globe.record(); return { ...params, targets }; };
/** 页面底下的反馈（同旧版）：写的字，勾了的再带设备信息、任务目标；发没发出去写在按钮旁边 */
async function feedback(btn) {
  const text = $('#fb-text'), say = (msg, err = false) => { const el = $('#fb-status'); el.textContent = msg; el.classList.toggle('err', err); };
  const msg = text.value.trim();
  if (!msg) { say('先写一下遇到的问题', true); return text.focus(); }
  btn.disabled = true;
  say('发送中…');
  const ok = await (await rep()).sendFeedback({ msg, device: $('#fb-device').checked, params: $('#fb-goal').checked ? goalNow() : null, machines: $('#fb-goal').checked ? ui.fc?.machines ?? null : null });
  btn.disabled = false;
  if (ok) { text.value = ''; say('已发送，谢谢！'); } else say('没发出去，请稍后再试', true);
}
/** 通知（样图 16）：占一会儿底栏，说完自己走；kind 见 parts.js 的 noticeBar，act、word 是要你动手的那个词 */
let noteTimer = 0;
function expireNote(note) {
  clearTimeout(noteTimer);
  noteTimer = setTimeout(() => {
    if (ui.note !== note) return;
    ui.note = null;
    renderBar();
  }, note.ms);
}
const settingWarning = (text) => toast(text, { kind: 'warn', settings: true });
function toast(text, { kind = 'info', act = '', word = '', guide = false, ms = 4500, settings = false } = {}) {
  ui.note = { kind, text, act, word, guide, ms, settings };
  renderBar();
  expireNote(ui.note);
}
// 键盘走到图解入口时，不能让整条通知在按下回车前消失。
document.addEventListener('focusin', (e) => {
  if (e.target.dataset?.act === 'import-guide') clearTimeout(noteTimer);
});
document.addEventListener('focusout', (e) => {
  if (e.target.dataset?.act === 'import-guide' && ui.note?.guide) expireNote(ui.note);
});

// ---------- 画好的图：看哪层、继续优化 ----------
function resetFloor() {
  if (ui.floor !== 'all') board.floor('all'); // 淡化样式在画布上，换图也会留下
  ui.floor = 'all';
}
/** 看哪层：'all' 总览，别的看那一层（层高 + 1，半层是 '1.5'；下面出楼层图，同预览器） */
function floorTo(v) {
  if (!board || !ui.drawn) return;
  ui.floor = v;
  board.floor(v);
  renderBar();
  renderRail();
}
/** 现在能不能继续优化：有带的直接生成排出的图、设置没改过、不在忙（同旧版 syncImprove） */
const canImprove = () => ui.look === 'done' && !ui.run && !!improveKey && st.layout === 'line' && improveKey === keyOf(paramsOf(st));
/** 继续优化：接着图上这张再搜（后台 worker/improve.js 的 improve），没进步就一直搜，点「停下」交回到这时最好的；更紧的才换 */
function improve() {
  if (!canImprove()) return generate();
  clearCopy();
  reqId++;
  runBenchMs = benchMs;
  startRun(true); // 优化时长由后台按这张图的用时决定
  mark('plan');
  engine.send({ type: 'improve', id: reqId, compare: true });
  render();
  tick();
}
/** 继续优化回来了：变好了整张换成新的（图、蓝图字符串、检查、用电），没变的什么都不动；底栏说一句（同旧版 onImproved） */
async function onImproved(d) {
  const took = ui.run ? performance.now() - ui.run.t0 : 0;
  finishRun();
  mark('idle');
  if (!d || d.none) {
    improveKey = null; // 后台没有可接着搜的（比如后台换过）
    return render();
  }
  if (d.error) {
    render();
    return toast(d.error, { kind: 'warn' });
  }
  const im = d.improve ?? {}, secs = ((im.ms ?? took) / 1000).toFixed((im.ms ?? took) < 1e5 ? 1 : 0);
  { const c = reportCtx(shownSeq); rep().then((r) => r.reportImproved(d, c)); }
  if (im.changed) {
    copiedSeq = 0; // 换成另一张了：再复制照样记一次（同旧版）
    const [w0, h0] = ui.drawn?.size ?? [0, 0];
    const key = improveKey;
    planKey = key;
    await onResult(d, { improved: true }); // 照新出一张那样画（improveKey 跟着这张）
    if (ui.look !== 'done' || ui.res !== d) return;
    const [w1, h1] = [d.metrics?.width ?? w0, d.metrics?.height ?? h0], [a0, a1] = d.cross ? im.area : [w0 * h0, w1 * h1]; // 跨线图两块不一样宽，写一共少了几格
    toast(!(a1 < a0) ? `带子更少了，用时 ${secs} 秒` : d.cross ? `占地少了 ${a0 - a1} 格，用时 ${secs} 秒` : `排得更紧了：${w0}×${h0} 变成 ${w1}×${h1}，用时 ${secs} 秒`, { kind: 'ok' });
  } else {
    render();
    toast(im.dry ? `再也排不出新样子，这张应该到头了，用时 ${secs} 秒` : `没找到更紧的，用时 ${secs} 秒`, { kind: 'info' });
  }
}

// ---------- Rust 引擎：后台的搜索交给它（wasm）。一直开着，左栏没有开关（用户 12/28） ----------
// 打开时后台马上去取 wasm，生成、继续优化不等它（编好以前照 JS 排）；取不到、编不成（后台回 engineFail）：这次打开都照 JS 排，不再试。
// 60 秒还没编好：先照 JS 排（等着引擎的大图不能一直等），网慢的后来下完了，从下一张起换回来
let rustTimer = 0, rustReady = false;
let rustLate = ''; // 等满 60 秒先关掉的：'wait' 还在下，'ready' 下完了、等手上这张排完再换
let ranOff = false; // 正在排、刚排完的这张，排的时候引擎关着（上报用：收尾时先换回来再报）
/** 能跑 Rust 引擎的网址（rust/LICENSE：只许在作者自己的网站上用，名单在 src/plan/engine.js）：名单外的照 JS 排；
 *  地址带 ?engine=rust / ?engine=js 的开页时照它（量 Rust 版用，同旧版） */
const RUST_SITE = !DSQ && engineSiteAllowed(location.href);
/** 能不能切成块排（worker/planet.js 的 bigReason 要 Rust 引擎）：名单外的网址、加载失败的，换什么设置都切不了，页面不写怎么改 */
const cutOn = () => RUST_SITE && !ui.rustOff;
{
  const q = new URLSearchParams(location.search).get('engine');
  if (RUST_SITE && (q === 'rust' || q === 'js')) st.rust = q === 'rust' ? '1' : '0';
  if (!RUST_SITE) st.rust = '0';
}
function rustWait(on) {
  clearTimeout(rustTimer);
  if (on) rustTimer = setTimeout(() => { rustOff(); rustLate = 'wait'; }, 60000);
}
function rustState(state) {
  if (ui.rustOff) {
    if (state !== 'ready' || !rustLate) return;
    rustLate = 'ready';
    if (!rustBack()) return;
    render();
    return reforecast();
  }
  if (state === 'ready') rustReady = true;
  rustWait(state === 'loading' && st.rust === '1');
}
/** 晚到的引擎换回来；在排的那张不动，排完（finishRun）、排下一张（runPlan，fresh）时再换。换了回 true */
function rustBack(fresh = false) {
  if (rustLate !== 'ready' || (ui.run && !fresh)) return false;
  rustLate = '';
  ui.rustOff = false;
  rustReady = true;
  engine.send({ type: 'useEngine', engine: 'rust' });
  return true;
}
function rustFailed() {
  rustLate = '';
  rustOff();
}
function rustOff() {
  if (ui.rustOff) return;
  ui.rustOff = ranOff = true;
  engine.send({ type: 'useEngine', engine: 'js' });
  rustWait(false);
  render();
  reforecast(); // 预计用时 JS、Rust 两套算法，切不切得成块也看它（同旧版）
}

watchTech(st, () => changed());
// 设置标签的小注：指着、用键盘到带点线的标签时出来，移开就收
document.addEventListener('pointerover', (e) => { const k = e.target.closest?.('.nx-hk'); if (k) showTip(k, raw(HELP[k.dataset.v] ?? '')); });
document.addEventListener('pointerout', (e) => { if (e.target.closest?.('.nx-hk') && !e.relatedTarget?.closest?.('.nx-hk')) hideTip(); });
document.addEventListener('focusin', (e) => { if (e.target.matches?.('.nx-hk')) showTip(e.target, raw(HELP[e.target.dataset.v] ?? '')); });
document.addEventListener('focusout', (e) => { if (e.target.matches?.('.nx-hk')) hideTip(); });
addEventListener('keydown', (e) => {
  if (/^Arrow/.test(e.key) && stripArrow(e)) return e.preventDefault();
  if (e.key !== 'Escape') return;
  hideTip();
  if (document.querySelector('dialog[open]')) return;
  if (stripEscape()) return;
  if (ui.side?.kind === 'guide') return closeSide();
  if (document.body.classList.contains('gn-big')) big(false);
  else if (ui.floor !== 'all') floorTo('all');
  else if (ui.side) { ui.side = null; render(); }
  else if (globe.on() && !planet()) planetBack();
});
render();
if (linkNote) toast(linkNote, { kind: !link || linkNote.includes('不认识') ? 'warn' : 'go', ms: 6000 });
// 网络空下来以后，后台把按需下载的几块先下好，之后用到不用等
// （同旧版 prefetchWhenIdle；wasm 也先取好、编好）
function whenNetIdle(fn) {
  const t0 = performance.now();
  let last = t0;
  const ob = typeof PerformanceObserver === 'function' ? new PerformanceObserver(() => (last = performance.now())) : null;
  try {
    ob?.observe({ type: 'resource' });
  } catch {}
  const tick = () => {
    const now = performance.now();
    if (now - last < 600 && now - t0 < 10000) return setTimeout(tick, 200);
    ob?.disconnect();
    fn();
  };
  tick();
}
async function begin() {
  if (rustLate) { rustLate = ''; ui.rustOff = false; } // 换了后台线程，没下完的跟着没了：重新等
  const start = engine.start();
  doing = null;
  mark(engineGen ? 'idle' : 'open'); // 后台线程换过的不是刚打开
  rep().then((r) => r.reportOpen(came, canvas)); // 上报那块（连同「页面脚本出错也报」）这时取；打开了记一条
  if (!await start) return;
  // 第一次开、重试都先交给后台计算器带来的新物品、新配方，再问预告。
  if (st.defs) {
    engine.send({ type: 'defs', defs: st.defs });
    engine.send({ type: 'catalog', id: ++catId });
  }
  forecast({ immediate: true });
  if (queued) render();
  whenNetIdle(() => engine.send({ type: 'prefetch' }));
  // 过 1.5 秒让后台测一次这台电脑多快（worker/bench.js 的 runBench）：测完才热身 Rust 引擎，预计用时也按它折算。
  // 每个后台线程一次（线程崩了重开的再测）；这时已经在排的不测（同旧版 scheduleBench）
  const gen = ++engineGen;
  setTimeout(() => { if (!ui.run && engine.ready && gen === engineGen) engine.send({ type: 'bench' }); }, 1500);
}
let engineGen = 0;
// 页面脚本没到时点了「生成蓝图」（index.html 那段记下的）：照点了排
window.dsphcGenLive = true;
if (window.dsphcGenEarly) generate({ checkSize: true });
// 页面主体已渲染，直接取计算代码。等 window.load 会让慢图标或统计脚本挡住工序图。
begin();
if (notrack != null) toast(notrack ? '这个浏览器以后不发使用记录' : '这个浏览器又会发使用记录了', { kind: 'ok' });
