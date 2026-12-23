// 蓝图生成器：挑目标、改每分钟多少和左栏的设置，后台线程（引擎，web/src/worker.js，新旧两版同一份）算出预告：这条线多大、
// 几条线、每组工厂几台；生成前中间是工序图、右边一栏珍奇和换配方（ext.js，外部供应在图上点）；点「生成蓝图」交给引擎排，进度、目前最好的一张写在页面上，
// 排好了中间换成布局图（draw.js，用到才下解码），右上角「复制蓝图」；排不了的写清哪里不行。
// 右上角「分享」出 ?s= 短码链接（share.js，同旧版），打开时读 ?s= 和计算器带过来的 #plan=；设置标签的小注、太大时改用一塔一物、
// 第一次出无带蓝图的怎么用（dialogs.js）。画好的图能拖、能缩放、看楼层、看供电范围（board.js），右栏看用电分布；有带的图能「继续优化」。
// 通知照样图 16 占一会儿底栏。点物流站、工厂、带子，右栏换成详情（样图 12，detail.js 算、parts.js 画）；物流站的设置改了交给后台写进蓝图。
// 还没接的：往下翻、消耗类目标、分馏塔、一塔一物的满载
import { CATALOG } from 'nx:gen';
import { wireTopbar } from '../../ui/topbar.js';
import { html, inner, raw } from '../../ui/html.js';
import { wireBigNumber } from '../../ui/bignum.js';
import { tr } from '../../ui/lang.js';
/** 搜物品：中文名、外语页上的译名都认（同旧版） */
const hit = (name, q) => name.toLowerCase().includes(q) || tr(name).toLowerCase().includes(q);
import { openMenu } from '../../ui/menu.js';
import { openPicker } from '../../ui/picker.js';
import { showTip, hideTip } from '../../ui/dialog.js';
import { phoneBar, blueprintScreen, phone } from '../../ui/phone.js';
import { revealDetail } from '../../ui/canvas.js';
import { xmasOn } from '../../ui/season.js';
import { readHandoff } from '../../../src/handoff.js';
import { engineSiteAllowed } from '../../../../src/plan/engine.js';
import { needsGroundLoop } from '../../../../src/fractionate/tech.js';
import { consumeMode, launchMode, fracMode, CONSUME, CONSUME_TIP, CONSUME_NO, FRAC_TILE, LAUNCH_RECIPE, FUEL_RECIPES, COUNT_DEFAULT, luminoOf, windOf, useTarget, fuelOf, gridTarget } from './consume.js';
import { drawMonitorIP } from '../../../src/monitor-ip.js';
import { createEngine } from './engine.js';
import { scheme } from '../../ui/scheme.js';
import * as X from './ext.js';
import { load, save as store, paramsOf, reportParams, writeTech, watchTech, sprayParts, sprayValue, autoSorterOn, canAutoSort } from './state.js';
import { takeLink, applyLink, shareCode, beltsOf, pruneRecipes } from './share.js';
import { HELP, bigDialog, howtoDialog } from './dialogs.js';
import * as P from './parts.js';
import { num } from '../../lib/format.js';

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
const link = takeLink(); // 地址里带来的方案（先拿出来，读完设置再放进去）
if (link?.defs) addDefs(link.defs);
const st = load((id) => byId.has(id) && byId.get(id).status !== 'raw');
/** 分享来的方案：点了「生成蓝图」才存（同旧版 holdSettings，免得只是打开看看就把自己的设置换掉） */
let hold = false;
/** 换了目标、计算器带过来的：按引擎的建议把要原油精炼厂这类的中间产物先设成外部供应（同旧版 autoSuggest） */
let suggest = false;
const save = () => { if (!hold) store(st); };
if (st.defs) addDefs(st.defs);
let linkNote = '';
/** 带过来的方案（不是分享来的）每样东西的配方都带了：第一次回来的产线里，和默认一样的、只有一种的去掉，只留真正换过的（同旧版 pruned） */
let prune = false;
/** 带过来时说了到了就排（auto，DSQ 这样带；计算器带 auto: false）：外部供应补好、预告回来后自动排一次（同旧版 handoff.auto） */
let autoRun = false;
if (link) {
  const missing = applyLink(st, link, byId);
  hold = !!link.share;
  suggest = prune = !link.share;
  autoRun = !!link.auto && !missing;
  // 没带珍奇设置的（计算器带来的）：这次打开照那边的配方，只把氢、重氢默认改成外部供应（同旧版 rareParams 的 'gas'）；不存，刷新后照自己的
  if (link.rare == null) st.gas = true;
  save();
  linkNote = missing ? `带过来的目标里有 ${missing} 样这里不认识，请在左上角重新选` : link.share ? '分享来的方案，点「生成蓝图」' : `已按带过来的方案填好目标、配方和设备，${autoRun ? '正在排布…' : '数量可以再改，好了点「生成蓝图」'}`;
}
wireBigNumber();
wireTopbar(undefined, {
  tool: 'gen',
  onShare: () => rep().then((r) => r.events.send('share', { seq: null, detail: 'link' })),
  shareUrl: () => { const c = shareCode(st, idOfName); return `${location.origin}${location.pathname}${c ? `?s=${c}` : ''}`; },
  oldSearch: () => { const c = shareCode(st, idOfName); return c ? `?s=${c}` : ''; },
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
  if (a && el.contains(a) && (a.isContentEditable || a.matches('input, textarea:not([readonly]), select'))) return;
  const back = a && a !== el && el.contains(a) && a.dataset?.act ? focusKey(a) : null;
  el.innerHTML = v;
  drawn.set(k, v);
  if (back) [...el.querySelectorAll('[data-act]')].find((b) => focusKey(b) === back)?.focus({ preventScroll: true });
};
const show = (k, on) => { const el = $(`[data-slot="${k}"]`); if (el) el.hidden = !on; };
/** 生成前（开场、生成中）：画布里是工序图，右边一栏珍奇和换配方（用户 12/19 晚：外部供应不再单开一块） */
const pre = () => ui.look === 'open' || ui.look === 'run';
const root = $('.gn'), canvas = $('.gn-canvas');
const narrow = blueprintScreen();
/** 页面现在的样子和数：fc 预告、sc 原理图怎么摆、res 排好的结果、drawn 画好的图、run 生成中 */
const ui = { look: 'open', peek: 'plan', fc: null, sc: null, res: null, drawn: null, str: '', run: null, copied: false, err: null, chain: null,
  floor: 'all', cover: false, side: null, note: null, rustNote: '', rustOff: false };
/** 画好的图放在画布里看（board.js，和解码那块 draw.js、右栏详情 detail.js 一起用到才下） */
let board = null, D = null, PN = null, B = null;
/** 圣诞装饰（festive.js）：过了季节不下。每次重画、挪图以后补一遍 */
let paintXmas = () => {};
if (xmasOn()) import('./festive.js').then((m) => { paintXmas = m.festive({ root, canvas, plain: () => !!board?.plain() }); paintXmas(); });
/** 第几次生成（上报串起来用，同旧版）：planSeq 正在排的、shownSeq 图上这张、copiedSeq 复制过的、likedSeq 点过赞的；sent 上报带的设置（state.js 的 reportParams） */
let planSeq = 0, shownSeq = 0, copiedSeq = 0, likedSeq = 0, sent = null;
const reportCtx = () => ({ seq: planSeq, params: sent, machines: ui.fc?.machines ?? null });
/** 上报那块（report.js）：页面下完再取（不挡首屏），之后上报都等它；取的时候顺便接上「页面脚本出错也报」 */
let RP = null;
const rep = () => (RP ??= import('./report.js'));
/** 这张图能继续优化时，是用哪份设置排的（同旧版 improveKey；设置改了就对不上）；planKey 是正在排的那份 */
let improveKey = null, planKey = null;
const keyOf = (p) => { const { again, monitorIP, ...same } = p; return JSON.stringify(same); };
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
const engine = createEngine(onMessage, { engine: () => (st.rust === '1' && !ui.rustOff ? 'rust' : 'js') });
let catId = 0;
let fcId = 0, fcTimer = 0, reqId = 0, raf = 0;
let fcWait = false, chainReady = false, queued = false;
/** 预告和产线共用编号，攒 200 毫秒期间也不接旧的外供建议。 */
function forecast() {
  clearTimeout(fcTimer);
  const id = ++fcId;
  fcWait = true;
  chainReady = false;
  if (suggest) ui.chain = null; // 换了目标，旧卡片和右栏不能再点
  if (!engine.ready) return; // 下载好后 begin 会拿最新的设置问一次
  fcTimer = setTimeout(() => {
    engine.send({ type: 'forecast', id, params: paramsOf(st) });
    if (pre() || suggest || prune || autoRun) engine.send({ type: 'chain', id, params: chainParams() });
  }, 200);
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
  if (asks.has(m.id) && (m.type === 'forecast' || m.type === 'chain')) {
    asks.get(m.id)(m.data);
    asks.delete(m.id);
    return;
  }
  if (m.type === 'chain' && m.id === fcId) return onChain(m.data);
  if (m.type === 'forecast' && m.id === fcId) {
    ui.fc = m.data;
    fcWait = false;
    // 消耗页填了几排 × 几列：目标框跟着变成这么多（MW 的照后台算的产出，台数的照台数，同旧版 syncGrid）
    const g = gridTarget(st), f = m.data;
    if (g && f && !f.error) {
      const v = f.output ? +f.output.total.toFixed(1) : f.machines;
      if (v > 0 && v !== g.rate) { g.rate = v; save(); }
    }
    try {
      ui.sc = m.data?.graph ? scheme(m.data.graph) : null;
    } catch {
      ui.sc = null;
    }
    if (ui.look === 'open') render();
    autoGo();
  } else if (m.type === 'progress' && m.id === reqId && ui.run) {
    // 后台可能在两帧之间延长估时。先按上一次估时判一次，已经超时就不跳回百分比。
    const r = ui.run;
    runPct();
    if (m.over) r.over = true;
    if (!r.over && Number.isFinite(m.est) && m.est > 0) {
      const first = !r.est;
      r.est = m.est * 1000;
      if (first) put('stats', P.statsRun(runStats()));
    }
    syncProgress();
    if (m.best != null) setRunStat('space', Math.round(m.best * 100));
  } else if (m.type === 'preview' && m.id === reqId && ui.run && m.model) {
    setRunStat('best', `${m.model.width}×${m.model.height}`);
    ui.run.model = m.model; // 目前最好的那张（底栏「布局图」看它）
    if (ui.peek === 'layout') peekLater();
  } else if ((m.type === 'result' || m.type === 'inspected') && m.id === reqId) {
    onResult(m.data);
  } else if (m.type === 'improved' && m.id === reqId) {
    onImproved(m.data);
  } else if (m.type === 'engineState') {
    rustState(m.state);
  } else if (m.type === 'engineFail') {
    rustFailed();
  } else if (m.type === 'catalog' && m.id === catId && Array.isArray(m.list)) {
    CAT = m.list;
    for (const x of m.list) { byId.set(x.id, x); idOfName.set(x.name, x.id); }
    render();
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
      toast(`${add.join('、')}先设成外部供应（这里排不了），点工序图上的它能改回`);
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
  queued = autoRun = false;
  if (!ui.fc.error) generate({ checkSize: true });
}
/** 现在是不是直接生成（太大要先问只管这种，用户 12/19：一塔一物了还问要不要用一塔一物） */
const direct = () => st.layout === 'line' && !consumeMode(st);

/** 太大的线点了「生成蓝图」：先算一塔一物排不排得了（科技换成高科技（黑雾）、每分钟折成几带，同旧版 routeParams），再弹窗问 */
let checking = null;
async function askBig() {
  const id = fcId;
  if (checking === id) return;
  checking = id;
  const many = st.targets.length > 1, t = st.targets[st.sel] ?? st.targets[0];
  const tune = TUNES[3][2];
  const route = { ...st, ...tune, layout: 'tower' };
  const belts = beltsOf(t.rate, route);
  route.targets = [{ ...t, belts }];
  const check = many ? null : await ask('forecast', paramsOf(route));
  if (checking === id) checking = null;
  if (engine.failed || id !== fcId) return;
  bigDialog({
    machines: ui.fc?.machines ?? 0, check, many,
    onForce: () => generate(),
    onTower: () => {
      Object.assign(st, tune);
      st.layout = 'tower';
      st.targets = [{ ...t, belts }];
      st.sel = 0;
      writeTech(st, Object.keys(tune).filter((k) => SYNCED.has(k)));
      save();
      ui.fc = check; // 刚才算过的那份就是一塔一物的预告
      ui.sc = null;
      generate();
      forecast();
    },
  });
}

// ---------- 画 ----------
function look(name) {
  if (name !== 'run') ui.peek = 'plan'; // 「布局图」只在生成中看目前最好的那张
  if ((name === 'open' || name === 'run') && ui.look !== name) {
    clearCopy();
    ui.floor = 'all';
    ui.cover = false;
    board?.cover(false); // 画布上的供电圈跟着收（Astra 12/19：底栏关了，圈还在）
    ui.side = null;
    big(false);
  }
  ui.look = name;
  root.dataset.look = name;
  canvas.dataset.look = name;
  render();
}
/** 目标框改的是哪个数：一塔一物几带（满载几座），别的每分钟（消耗页阵列的 MW、台……也写在 rate） */
const goalKey = () => (st.layout === 'tower' && !consumeMode(st) ? (st.full === '1' ? 'stations' : 'belts') : 'rate');
// 左栏填数的几格（光能、风能利用率，几排 × 几列）：改完（回车、点别处）才算
document.addEventListener('change', (e) => {
  const el = e.target.closest?.('.gn-num[data-k]');
  if (!el) return;
  const k = el.dataset.k, v = Number(el.value);
  if (k === 'lumino') st.lumino = luminoOf(v / 100);
  else if (k === 'wind') st.wind = windOf(v);
  else {
    const t = useTarget(st);
    if (!t) return;
    const key = k === 'grid-rows' ? 'rows' : 'cols';
    if (Math.round(v) >= 1) t[key] = Math.round(v); else delete t[key];
  }
  changed();
});
/** 「分馏阵列排法」这一项有没有：目标里有重氢、重氢选了分馏塔（配方 115）、不用地面回路（同旧版 toggleFracEngine） */
const fracOn = () => st.targets.some((t) => t.id === 1121) && Number(st.recipes[1121]) === 115 && !needsGroundLoop(st);
/** 现在正好是一键换整套里的哪一套（左栏科技选项那行写它），都不是给空 */
const presetName = () => TUNES.find(([, , set]) => Object.entries(set).every(([k, v]) => String(st[k]) === String(v)))?.[0] ?? '';
// 设置不合适仍给具体原因。阵列和一塔一物本来就不画整条工序图。
const graphFailed = () => engine.failed || (ui.look === 'open' && !!ui.chain?.error && !fcWait && !ui.fc?.error && !ui.fc?.frac && st.layout !== 'tower' && !consumeMode(st));
function render() {
  const L = ui.look, tower = st.layout === 'tower' && !consumeMode(st);
  const fc = tower && fcWait ? null : ui.fc, sc = ui.sc;
  put('goal', P.goalBlock(st, nameOf));
  const counts = L === 'done' || L === 'error' ? ui.drawn?.counts ?? null : null;
  const tech = P.techFold({ open: ui.techOpen, preset: presetName(), list: P.techList(st, fc, counts), note: L === 'open' || L === 'run' });
  put('opts', P.optionRows(st, { rust: { note: ui.rustNote, off: ui.rustOff, hide: !RUST_SITE }, frac: fracOn(), fc: ui.fc, tech }));
  if (L === 'open' || L === 'run') {
    const fracT = st.targets.some((t) => fracMode(st, t)), arrayName = fc?.byFactory?.[0]?.name ?? '阵列', unitOf = st.targets.some((t) => [3001, 3002, 3003, 3004, 3005].includes(t.id)) ? '座' : '台';
    put('stats', ui.run ? P.statsRun(runStats()) : tower ? P.statsTower(fc, st) : fc?.frac && !fc.error ? (fracT ? P.statsFrac(fc) : P.statsConsume(fc, arrayName, unitOf)) : P.statsOpen(fc, sc, { flat: st.layout === 'flat' }));
    const empty = !st.targets.length;
    put('go', L === 'run' ? P.goRun(runPct()) : P.goOpen(fc, { direct: direct(), empty, failure: graphFailed(), queued, pending: pending() }));
    const kind = fc?.byFactory?.[0]?.name ?? '工厂';
    const msg = empty ? P.EMPTY : engine.failed ? P.graphRetry() : fc?.error ? fc.error : !fc ? P.PREPARE
      : tower ? (st.full === '1' ? `一塔一物满载：${num(st.targets[st.sel]?.stations ?? 1)} 座物流站，每座塞满，${num(fc.machines)} 台${kind}，点「生成蓝图」出图` : `一塔一物：一座物流站、${num(fc.machines)} 台${kind}，点「生成蓝图」出图`)
      : fc?.frac ? (fracT ? `分馏塔阵列：${num(fc.machines)} 座分馏塔，点「生成蓝图」出图` : `${arrayName}阵列：${num(fc.machines)} ${unitOf}，点「生成蓝图」出图`) : '';
    const peek = L === 'run' && ui.peek === 'layout';
    const pmsg = peek && !ui.run?.model ? '还在找第一张能看的图…' : '';
    put('msg', pmsg || (peek ? '' : msg));
    show('msg', !!(pmsg || (!peek && msg)));
    saveExt();
    if (peek) put('view', ui.run?.model && PV ? raw(PV.previewSvg(ui.run.model, { order: ui.sc?.lines.map((l) => l.itemId) ?? [] }).svg) : '');
    else {
      put('view', msg ? '' : X.extCanvas(ui.chain, { ink: L === 'run' })); // 工序图：原料在上、目标在下，点一样改成从外面送来；生成中从左往右上墨
      fitExt();
    }
  } else {
    const res = ui.res, d = ui.drawn;
    put('stats', L === 'error' ? P.errorHead(ui.err?.title ?? '这张图不能用', ui.err?.text ?? '') : ui.run?.improve ? P.statsRun(runStats()) : P.statsDone(res, d.size, ui.unlock));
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
  put('copy', copyCell());
  put('xside', pre() ? X.extSide(ui.chain, st, nameOf, { tower, fc }) : '');
  if (pre()) $('[data-slot="xside"]').setAttribute('aria-label', tower ? '物流站送来和换配方' : '珍奇和换配方');
  show('xside', pre());
  renderBar();
  renderSide();
  renderPhone();
  // 往下翻的头三块：画好了（或者出了一张不能用的）写蓝图字符串、接口、检查，不然写「生成后…」
  const R = !pre() && ui.str && B && ui.res && !ui.res.error ? {
    str: ui.str, canCopy: canCopy(), debug: canDebug(), unlock: ui.unlock,
    ports: B.portsOf(ui.res, nameOf, { flat: ui.flat }), notes: B.notesOf(ui.res, { flat: ui.flat }).li,
  } : null;
  put('res', P.resultBlocks(R));
  paintXmas();
}
/** 画好、报错后的左下角：继续优化 / 重新生成（复制蓝图回到右上角，用户 12/19 晚）；
 *  报错时橙色的是再排一次，美观那档本来就是重新生成，不再多一行 */
function goAfter() {
  if (ui.look === 'error') return html`${st.effort === 'fine' ? '' : P.goError()}${P.hotRetry(st.effort)}`;
  if (ui.run?.improve) return P.goRun(runPct(), true);
  return P.goDone(((ui.res?.ms ?? 0) / 1000).toFixed(1), { improve: canImprove() });
}
// 画图失败、改了设置、正在优化时都不能沿用上一张的串。无带图仍按 onResult 的判定。
const hasResult = () => !ui.run && shownSeq === planSeq && !!ui.drawn && !!ui.str && !!ui.res && !ui.res.error;
const canCopy = () => ui.look === 'done' && hasResult();
const canDebug = () => ui.look === 'error' && hasResult() && !ui.flat && (ui.res.feasible === false || ui.res.check?.ok === false);
/** 顶上一排最右那格：画好后橙色「复制蓝图」，别的时候灰着写什么时候能复制 */
function copyCell() {
  if (canCopy()) return P.hotCopy(ui.str.length, ui.copied, ui.unlock);
  return P.copyOff(ui.look === 'error' ? '这张图不能用' : ui.run?.improve ? '优化完能复制' : '生成后能复制');
}
/** 底栏：有通知时先说通知（样图 16），不然照现在的样子：生成前工序图（生成中多一个布局图），画好后看哪层、用电分布、供电范围、缩放 */
function renderBar() {
  const L = ui.look, levels = board && ui.drawn ? board.levels() : 3;
  const canPick = !(st.layout === 'tower' && !consumeMode(st)) && ui.fc && !ui.fc.error && !ui.fc.frac && ui.chain?.units?.some((u) => u.state === 'line' || u.state === 'external');
  put('bar', ui.note ? P.noticeBar(ui.note)
    : pre() ? P.barPlan(ui.peek, { layout: L === 'run', canPick: !!canPick, zoom: graph.zoom })
      : L === 'error' ? P.barError((ui.err?.bad ?? []).length ? '红虚线：撞在一起的带子' : '', { levels, floor: ui.floor })
        : P.barDone({ levels, floor: ui.floor, power: ui.side?.kind === 'power', cover: ui.cover }));
  board?.refresh(); // 缩放比例写回底栏
}
/** 右栏换成一块细节（用电分布、点了的物流站、工厂、带子，样图 12）时：线路、科技选项先收起来 */
function renderSide() {
  const s = ui.look === 'done' && ui.res ? ui.side : null;
  let h = '', focus = null;
  if (s?.kind === 'guide') h = PN.importGuide();
  else if (s?.kind === 'power') h = P.powerPanel(ui.res.energy, ui.drawn?.power?.byType ?? []);
  else if (s?.kind === 'station') {
    const cfg = ui.res.stationCfg?.[s.k];
    if (cfg && PN) h = PN.stationDetail(cfg, s.k, nameOf);
  } else if (s?.kind === 'machine' && D && PN && ui.drawn) {
    const info = D.machineInfo(ui.drawn, s.i);
    if (info) h = PN.machineDetail(info, { zoom: D.zoomSvg(ui.drawn, info), need: ui.sc?.lines.find((l) => l.itemId === info.mainId)?.rate ?? null });
  } else if (s?.kind === 'route' && D && PN && ui.drawn) {
    const info = D.routeInfo(ui.drawn, s.run);
    if (info) { h = PN.routeDetail(info); focus = info; }
  }
  show('panel', !!h);
  put('panel', h);
  board?.focus(focus?.item ?? null, focus ? s.run : null, focus?.n);
}
function revealPanel() {
  if (ui.side) revealDetail(canvas, $('.gn-panel .gn-pw-t'));
}
/** 点了图上的东西（board.js）：物流站、工厂、一段带子；同一条带再点一下放开 */
function pickDetail(sel) {
  if (ui.side?.kind === 'guide') return;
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
  if (guide) ($('.gn-import') ?? $('.gn-cam'))?.focus({ preventScroll: narrow.matches && !phone() });
}

// ---------- 改物流站（右栏）：交给后台改蓝图（worker.js 的 patch，一次一处排着来），回来换掉蓝图字符串和站的设置 ----------
const patchWaits = new Map();
let patchId = 3e6, patchChain = Promise.resolve();
/** 第 k 座站：storage 第几格的新设置（别的格 null），set 整站设置（整张图的站一起改）；翘曲器、增产剂那格和整站设置记住，以后生成的也照这样 */
function patchStation(k, storage, set) {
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
      if (r.charge && ui.res.energy) Object.assign(ui.res.energy, r.charge);
    }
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
    patchStation(k, cfg.storage.map((_, j) => (j === i ? val : null)), null);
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
  if (act === 'st-max') {
    const i = Number(t.dataset.i), now = cfg.storage[i].max;
    return openMenu(t, { title: '这一格最多存多少', items: PN.capOptions(cfg.type, now).map((v) => ({ value: String(v), label: num(v), on: v === now })) }, (v) => slot(i, { max: Number(v) }));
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
  const r = ui.run, used = r ? (performance.now() - r.t0) / 1000 : 0;
  return { used: used.toFixed(1), eta: r?.est ? Math.max(1, Math.ceil(r.est / 1000)) : '—', best: r?.best ?? '', space: r?.space ?? null };
};
function runPct() {
  const r = ui.run;
  if (!r?.est || r.over) return null;
  const elapsed = performance.now() - r.t0;
  if (elapsed < r.est) return Math.min(0.97, elapsed / r.est);
  r.over = true;
  return null;
}
function startRun(improve, seconds) {
  const est = Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : 0;
  ui.run = { improve, est, t0: performance.now(), best: '', space: null, over: false, timed: !!est };
  put('live', improve ? '开始优化' : '开始生成');
}
function finishRun() {
  if (ui.run) put('live', ui.run.improve ? '优化结束' : '生成结束');
  ui.run = null;
  cancelAnimationFrame(raf);
}
function syncProgress() {
  const r = ui.run, p = runPct();
  if (r.timed !== (p != null)) {
    r.timed = p != null;
    put('go', P.goRun(p, r.improve));
    if (r.over) {
      put('live', r.improve ? '还在优化，停下会保留最好的图' : '还在排，停下会取消这次生成');
    }
    renderPhone();
  }
  return p;
}
function generate({ checkSize = false } = {}) {
  if (engine.failed || queued || ui.run) return;
  if (!engine.ready || !ui.fc || waiting()) {
    queued = true;
    return render();
  }
  if (ui.fc?.error) return toast(ui.fc.error, { kind: 'warn' });
  if (checkSize && P.tooBig(ui.fc, direct())) return askBig();
  hold = false; // 分享来的方案点了「生成蓝图」才存
  save();
  const params = paramsOf(st), key = JSON.stringify(params);
  params.again = presses.get(key) ?? 0; // 同样的设置再点一次换一个种子（同旧版）
  presses.set(key, params.again + 1);
  improveKey = null; // 排新的一张：上一张不能再继续优化（后台也放掉了）
  planSeq++;
  sent = reportParams(params, { rust: st.rust === '1' && !ui.rustOff && RUST_SITE, xmas: xmasOn() });
  planKey = params.layout === 'line' ? keyOf(params) : null; // 只有有带的直接生成能继续优化（同旧版）
  const ip = params.beacon !== '0' && params.station ? drawMonitorIP() : undefined;
  reqId++;
  startRun(false, params.layout === 'flat' ? 0 : ui.fc.seconds);
  ui.res = null;
  ui.drawn = null;
  ui.str = '';
  ui.err = null;
  ui.copied = false;
  engine.send({ type: params.layout === 'flat' ? 'beltless' : 'plan', id: reqId, params: { ...params, monitorIP: ip } });
  if (narrow.matches) phPage('bp');
  look('run');
  tick();
}
// 尺寸和利用率各自第一次回来时，把占位的「—」换成带单位的数字。之后由 tick 只更新数值。
function setRunStat(key, value) {
  const first = ui.run[key] == null || ui.run[key] === '';
  ui.run[key] = value;
  if (first) put('stats', P.statsRun(runStats()));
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
    $('.gn-xg.ink')?.style.setProperty('--ink', (p ?? 1).toFixed(4)); // 工序图上墨到哪（同原来的原理图，用户 12/19：「之前是有的」）
    if (pct !== phPct) { phPct = pct; renderPhone(); } // 手机底栏的百分比
    const vals = document.querySelectorAll('[data-slot="stats"] .nx-stat-v, [data-slot="stats"] .nx-stat-t');
    if (vals[0]) vals[0].firstChild.textContent = s.used;
    if (vals[1]) vals[1].firstChild.textContent = String(s.eta);
    if (vals[2] && s.best) vals[2].firstChild.textContent = s.best;
    if (vals[3] && s.space != null) vals[3].firstChild.textContent = String(s.space);
    raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
}
async function onResult(d, { improved = false } = {}) {
  const id = reqId;
  if (d && !(d.ms > 0) && ui.run) d.ms = performance.now() - ui.run.t0; // 无带、阵列的回信不带用时（或写 0）：照页面自己记的
  finishRun();
  ui.res = d;
  ui.str = '';
  if (!d || d.error) {
    if (!improved) { const c = reportCtx(), fl = sent?.layout === 'flat' ? {} : null; rep().then((r) => r.reportResult(d, c, { flat: fl })); }
    ui.err = { title: '排不了', text: d?.error ?? '后台没回结果，再点一次「生成蓝图」' };
    return look('error');
  }
  const str = d.blueprint ?? d.str ?? d.text ?? '';
  // 工厂字母、线号照引擎的（和原理图、线路表同一套）
  const letters = new Map((d.groups ?? []).map((g) => [idOfName.get(g.item), g.letter]).filter(([id]) => id));
  for (const g of ui.fc?.graph?.groups ?? []) if (!letters.has(g.itemId)) letters.set(g.itemId, g.letter);
  const bad = [...new Set((d.penalties ?? []).map((p) => p.item).filter((x) => x != null))];
  try {
    const [{ drawResult }, { createBoard }, detail, panels, below] = await Promise.all([import('./draw.js'), import('./board.js'), import('./detail.js'), import('./panels.js'), import('./below.js')]);
    if (id !== reqId || ui.look === 'open') return; // 下绘图代码时可能已停下或改了外供
    D = detail;
    PN = panels;
    B = below;
    board ??= createBoard(canvas, { onPick: pickDetail, onClear: () => {
      if (ui.side?.kind === 'guide') return;
      if (ui.side && ui.side.kind !== 'power') closeSide();
      else if (ui.floor !== 'all') floorTo('all');
    }, onView: () => paintXmas() });
    if (ui.side && ui.side.kind !== 'power') ui.side = null; // 新的一张：上一张点开的建筑、带子不认了
    const size = d.metrics?.width > 0 ? [d.metrics.width, d.metrics.height] : null;
    ui.drawn = drawResult(str, { order: ui.sc?.lines.map((l) => l.itemId) ?? [], letters, bad, size });
    ui.floor = 'all'; // 放进画布在 render 里（换成画好的样子以后画布才有大小）
  } catch (e) {
    if (id !== reqId || ui.look === 'open') return;
    ui.drawn = null;
    ui.err = { title: '画不出这张图', text: e?.message || '蓝图解不开' };
    return look('error');
  }
  ui.str = str;
  ui.copied = false;
  // 无带蓝图（后台回的是 text）：独立检查的那几条是无带流本来就有的（建好要原地重建一次才连上），同旧版只写进控制台、照样能用
  const flat = d.text != null && d.blueprint == null;
  if (flat && d.check?.errors?.length) console.info('[dsp-handcraft] 无带蓝图检查：\n' + d.check.errors.map((x) => `- ${x}`).join('\n'));
  ui.flat = flat;
  const { dev, unlock } = B.notesOf(d, { flat }); // 规划器自己的过程和来由打到控制台（同旧版），页面上只写玩家要知道的
  ui.unlock = unlock;
  if (dev.length) console.info('[dsp-handcraft] 规划细节：\n' + dev.map((x) => `- ${x}`).join('\n'));
  if (!improved) {
    const c = reportCtx(), fl = flat ? { width: d.metrics?.width ?? ui.drawn.size[0], height: d.metrics?.height ?? ui.drawn.size[1], belts: ui.drawn.counts.belt } : null;
    rep().then((r) => r.reportResult(d, c, { flat: fl }));
  }
  shownSeq = planSeq;
  const ok = flat || (d.feasible !== false && d.check?.ok !== false);
  if (!ok) {
    const first = d.penalties?.[0]?.msg ?? d.check?.errors?.[0] ?? '有带子绕不过去，或者撞在一起';
    ui.err = { title: '这张图不能用', text: String(first), bad };
    return look('error');
  }
  if (!flat && !d.array && planKey) improveKey = planKey; // 只有有带的直接生成能继续优化（阵列、一塔一物不行，同旧版）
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
  engine.send({ type: 'cancel', id: reqId });
  reqId++;
  finishRun();
  look('open');
}
/** 设置变了，图上那张就对不上了：生成中停下这一轮；画好的、报错的回到开场（复制按钮跟着收起来，要重新生成） */
function stale() {
  if (ui.run) cancelRun();
  else if (ui.look !== 'open') look('open');
  else render();
}
function changed({ tech = [] } = {}) {
  save(st);
  if (tech.length) writeTech(st, tech);
  forecast();
  stale();
}
const isRaw = (x) => x.status === 'raw';
/** 照游戏物品面板的格子摆：一行 14 格，没东西的格子空着（同计算器） */
function grid(list, cell) {
  const at = new Map(list.map((x) => [`${x.row}-${x.col}`, x]));
  const rows = Math.max(0, ...list.map((x) => x.row));
  const out = [];
  for (let r = 1; r <= rows; r++) for (let c = 1; c <= 14; c++) out.push(at.has(`${r}-${c}`) ? cell(at.get(`${r}-${c}`)) : null);
  return out;
}
function pickGoal(i) {
  const cur = st.targets[i]?.id;
  openPicker({
    title: i < st.targets.length ? '换一样要做的' : '再加一样要做的',
    // 第 3 页「消耗」：格子照建筑页摆，亮着的几格出它们的阵列（发电、发射、炮阵……），分馏塔那格目标是重氢（同旧版）
    // 「添加目标」不给消耗页：阵列一次只排一样，选了会把已有的几样全换掉（Astra 12/19）
    tabs: i < st.targets.length ? [['1', '物品'], ['2', '建筑'], ['3', '消耗']] : [['1', '物品'], ['2', '建筑']],
    tab: st.targets[i] && (launchMode(st, st.targets[i]) || fracMode(st, st.targets[i])) ? '3' : String(byId.get(cur)?.page ?? 1),
    cells: (tab, q, mobile) => {
      // 搜到的也照游戏格位排，桌面留原顺序。
      const hits = (list) => mobile ? list.sort((a, b) => a.page - b.page || a.row - b.row || a.col - b.col) : list;
      if (tab === '3') {
        const on = (x) => (x.id === FRAC_TILE ? fracMode(st, { id: 1121 }) && cur === 1121 : x.id === cur && launchMode(st, { id: x.id }));
        const c3 = (x) => (CONSUME.includes(x.id) ? { value: String(x.id), name: x.name, on: on(x), tip: `${x.name}：${CONSUME_TIP[x.id]}` } : { value: '', name: x.name, off: true, tip: CONSUME_NO[x.id] ? `${x.name}：${CONSUME_NO[x.id]}` : '消耗页只能点亮着的几格' });
        if (q) return hits(CAT.filter((x) => CONSUME.includes(x.id) && hit(x.name, q))).map(c3);
        return grid(CAT.filter((x) => x.page === 2), c3);
      }
      const cell = (x) => (isRaw(x) ? { value: '', name: x.name, off: true } : { value: String(x.id), name: x.name, on: x.id === cur });
      if (q) return hits(CAT.filter((x) => !isRaw(x) && hit(x.name, q))).map(cell);
      return grid(CAT.filter((x) => x.page === Number(tab)), cell);
    },
    onPick: (v, tab) => {
      let id = Number(v);
      if (!id) return;
      if (tab === '3') {
        // 消耗页一次只出一张阵列：目标换成这一个，配方换成它的阵列（燃料、弹药原来选过的留着）
        if (id === FRAC_TILE) id = 1121;
        const keep = FUEL_RECIPES[id]?.[Number(st.recipes[id])] != null;
        if (!keep) st.recipes[id] = id === 1121 ? 115 : LAUNCH_RECIPE[id];
        const prev = st.targets.find((t) => t.id === id);
        st.targets = [{ id, rate: prev?.rate ?? COUNT_DEFAULT[id] ?? 60 }];
        st.sel = 0;
        suggest = true;
        return changed();
      }
      if (LAUNCH_RECIPE[id] && launchMode(st, { id })) delete st.recipes[id]; // 建筑页选的是做这种建筑，不是它的阵列（同旧版）
      const at = st.targets.findIndex((t) => t.id === id);
      if (at >= 0 && at !== i) st.sel = at; // 已经有这一样：选中它
      else if (i < st.targets.length) st.targets[i].id = id;
      else {
        st.targets.push({ id, rate: 60 });
        st.sel = st.targets.length - 1;
      }
      suggest = true;
      changed();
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
const SYNCED = new Set(['assembler', 'smelter', 'chemical', 'lab', 'power', 'sorter', 'belt', 'spray', 'pilertech', 'labstack']);
const TUNE_LOW = { power: 'tesla', station: '', belt: '1', sorter: '2012', smelter: '2302', assembler: '2303', chemical: '2309', lab: '2901', spray: '0', pilertech: '0', labstack: 3 };
const TUNE_HIGH = { power: 'substation', station: 'ils', belt: '3', sorter: '2014', smelter: '2315', assembler: '2305', chemical: '2317', lab: '2901', spray: '0', pilertech: '6', pile: '4', labstack: 9 };
/** 一键换整套（同旧版 TUNES，物流方式照旧版的 logistics） */
const TUNES = [
  ['低科技', '普通传送带、Mk.I 制造台', TUNE_LOW],
  ['中科技', '高速传送带、Mk.II 制造台', { ...TUNE_LOW, station: 'pls', belt: '2', sorter: '2013', assembler: '2304', pile: '1', labstack: 5 }],
  ['高科技', '极速传送带、Mk.III 制造台', TUNE_HIGH],
  ['高科技（黑雾）', '负熵熔炉、重组式制造台', { ...TUNE_HIGH, smelter: '2319', assembler: '2318', lab: '2902', labstack: 15 }],
];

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
  if (!t || t.disabled) return;
  const act = t.dataset.act;
  if (act === 'retry-engine' && graphFailed()) {
    ui.err = ui.chain = null;
    queued = autoRun = false;
    if (engine.failed) begin();
    else forecast();
    return render();
  }
  if (act === 'ph') return phPage(t.dataset.v);
  if (act === 'generate' || act === 'too-big') {
    if (editing()) document.activeElement.blur();
    return generate({ checkSize: true });
  }
  if (act === 'regen') return generate();
  if (act === 'fuel') {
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
  if (act === 'to-check') return document.getElementById('gn-check')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  if (act === 'howto') return howtoDialog();
  if (act === 'fb-send') return feedback(t);
  if (act === 'improve') return improve();
  if (act === 'floor') return floorTo(t.dataset.v);
  if (act === 'power' && ui.side?.kind === 'guide') return $('.gn-guide .gn-pw-x')?.focus();
  if (act === 'power') {
    ui.side = ui.side?.kind === 'power' ? null : { kind: 'power' };
    render();
    return revealPanel();
  }
  if (act === 'side-close') return closeSide();
  if (act === 'st-role' || act === 'st-max' || act === 'st-set' || act === 'st-flag') return stationEdit(t);
  if (act === 'cover') { ui.cover = !ui.cover; board?.cover(ui.cover); return renderBar(); }
  if (act === 'fit') return board?.fit();
  if (act === 'zoom-in') return board?.zoomBy(1.25);
  if (act === 'zoom-out') return board?.zoomBy(0.8);
  if (act === 'big') return big(!document.body.classList.contains('gn-big'));
  if (act === 'copy-image') return copyImage(t);
  if (act === 'retry') {
    st.effort = 'fine';
    save(st);
    return generate();
  }
  // 继续优化时「停下」是交回到这时最好的那张（后台 stop）；普通生成时是不要这一轮了（后台 cancel，同旧版）
  if (act === 'stop') return ui.run?.improve ? engine.send({ type: 'stop', id: reqId }) : cancelRun();
  if (act === 'copy') return copy();
  if (act === 'copy-debug') return copy(true);
  if (act === 'pick') return pickGoal(st.sel);
  if (act === 'add') return pickGoal(st.targets.length);
  if (act === 'goal') {
    const i = Number(t.dataset.i);
    if (i === st.sel) return pickGoal(i);
    st.sel = i;
    return render();
  }
  if (act === 'rm-goal') return removeGoal(st.sel);
  if (act === 'more' || act === 'less') {
    const g = st.targets[st.sel], key = goalKey(), v = g[key] ?? 1, step = nice(v);
    g[key] = Math.max(step, Math.round((v + (act === 'more' ? step : -step)) / step) * step);
    return changed();
  }
  if (P.OPTIONS.some((o) => o.name === act) && t.dataset.v != null) {
    if (st[act] === t.dataset.v) return;
    st[act] = t.dataset.v;
    if (act === 'rust') return rustSwitch();
    return changed();
  }
  if (act === 'tech') return techMenu(t);
  if (act === 'techfold') { ui.techOpen = !ui.techOpen; return render(); }
  if (act === 'tune') {
    return openMenu(t, { title: '一键换整套', items: TUNES.map(([label, note], i) => ({ value: String(i), label, note })) }, (v) => {
      const set = TUNES[Number(v)][2];
      Object.assign(st, set);
      changed({ tech: Object.keys(set).filter((k) => SYNCED.has(k)) });
    });
  }
  if (act === 'help') return showTip(t, raw(HELP[t.dataset.v] ?? ''));
  if ((act === 'ext-fit' || act === 'ext-read') && graph.zoom) {
    graph.choice = act === 'ext-fit' ? 'fit' : 'read';
    graph.scroll = graph.anchor = null;
    fitExt();
    return renderBar();
  }
  if (act === 'ext-pick') {
    if (dragged && e.detail !== 0) return;
    const name = t.dataset.name;
    if (graph.zoom === 'read') graph.anchor = anchorOf(name);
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
function techMenu(row) {
  if (row.dataset.name === 'spray') return sprayMenu(row);
  const spec = TECH_MENU[row.dataset.name];
  if (!spec) return;
  const [key, items, title] = spec;
  // 分拣器多一项开关（同旧版）：按负荷和距离逐根挑，最多低一级
  const auto = key === 'sorter' ? [{ group: '' }, { value: 'auto', label: '自动使用低一级分拣器', role: 'menuitemcheckbox', on: canAutoSort(st) && autoSorterOn(st), disabled: !canAutoSort(st) }] : [];
  openMenu(row, { title, items: [...items.map(([v, label]) => ({ value: v, label, on: String(st[key]) === v })), ...auto] }, (v) => {
    if (v === 'auto') {
      st.autoSorter = !autoSorterOn(st);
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
const WAY_NOTE = { last: '只有最后一道喷，前面的都不喷', machines: '靠近原矿的加速，越往后越增产', power: '每行挑增产、加速或不喷', extra: '只能加速的照样加速', speed: '原料和不喷一样' };
/**
 * 科技选项的增产剂（同计算器顶栏那个菜单，不列设备、用电那几栏）：上面不喷和三档，下面「怎么喷」五种（只喷最后一道是默认，计算器没有）。
 * 换档接着用记着的喷法；不喷时点喷法按 Mk.III，自己点过的喷法以后打开还是它（wayPicked）
 */
function sprayMenu(row) {
  const sp = sprayParts(st.spray), L = sp.level || 3;
  const way = (w) => ({ value: `W${w}`, label: WAY_NAME[w], note: WAY_NOTE[w], on: !!sp.level && sp.mode === w });
  openMenu(row, { title: '增产剂', items: [
    { value: 'L0', label: '不喷', note: '整张图都不喷', on: !sp.level },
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
function fitExt() {
  const cv = $('.gn-xcv'), g = $('.gn-xg');
  const key = st.targets.map((t) => t.id).join(',');
  if (graph.key !== key) graph = { key };
  graph.zoom = '';
  if (!cv?.clientWidth || !cv.clientHeight || !g?.offsetWidth) return;
  // CSS zoom 会影响布局，优先取工序图写在行内的原始尺寸。
  const w = parseFloat(g.style.width) || g.offsetWidth, h = parseFloat(g.style.height) || g.offsetHeight;
  const fit = Math.min(1, (cv.clientWidth - 48) / w, (cv.clientHeight - 48) / h);
  if (!narrow.matches) {
    g.style.zoom = String(Math.max(0.4, fit));
    return;
  }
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
  st.targets.splice(i, 1);
  if (st.sel > i || st.sel >= st.targets.length) st.sel = Math.max(0, st.sel - 1);
  suggest = true;
  changed();
}
// 顶栏点「蓝图预览器」：带上现在这张蓝图过去（同旧版：放在这个标签页的 sessionStorage dsphc-view-bp，预览器打开时取走；还没生成就不带）
const VIEW_BP = 'dsphc-view-bp';
document.addEventListener('click', (e) => {
  const a = e.target.closest?.('a.nx-tab[href]');
  if (!a || !/\/viewer\/?$/.test(new URL(a.href, location.href).pathname)) return;
  try {
    sessionStorage.removeItem(VIEW_BP);
    if (canCopy() && ui.str.startsWith('BLUEPRINT:')) sessionStorage.setItem(VIEW_BP, ui.str);
  } catch { /* 存不下、浏览器不让存：不带 */ }
}, true);
let lastPointer = '';
document.addEventListener('pointerdown', (e) => { lastPointer = e.pointerType; }, true);
document.addEventListener('contextmenu', (e) => {
  if (lastPointer === 'touch' || lastPointer === 'pen') return;
  const g = e.target.closest?.('.nx-goal[data-i]');
  if (!g || st.targets.length < 2) return;
  e.preventDefault();
  removeGoal(Number(g.dataset.i));
});

// 大数字直接改：按回车或者点别处才算（同计算器）
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.matches?.('[data-act="rate"]')) { e.preventDefault(); e.target.blur(); return; }
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('[role="button"][data-act]:not(button)')) { e.preventDefault(); e.target.click(); }
});
document.addEventListener('focusout', (e) => {
  if (!e.target.matches?.('[data-act="rate"]')) return;
  if (e.target.textContent === e.target.dataset.shown) return; // 点进去没改：不写回（写的可能是舍过的数）
  const v = Number(e.target.textContent.replace(/[,\s]/g, '')), g = st.targets[st.sel], key = goalKey();
  if (!(v > 0) || !g) return render();
  if (Math.abs(v - (g[key] ?? 1)) < 1e-9) return;
  g[key] = v;
  changed();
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
async function copy(debug = false) {
  const str = ui.str, seq = shownSeq, res = ui.res, id = reqId;
  const current = () => res === ui.res && seq === shownSeq && str === ui.str && id === reqId && (debug ? canDebug() && $('.gn-debug')?.open : canCopy());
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
  markCopied(true);
  if (copiedSeq !== shownSeq) { // 复制只报这一张的第一次（同旧版）
    copiedSeq = shownSeq;
    rep().then((r) => r.events.send('copy', { seq }));
  }
  // 样图 16：复制了说一句，这一张还没点过赞的右边多一个「觉得好用，点个赞」（点之前不露总数，用户 12/10 定的）
  toast(ui.flat ? '已复制，进游戏按 O，贴进蓝图库' : '已复制', {
    kind: 'ok', guide: !ui.flat, ms: 8000, act: likedSeq === seq ? '' : 'like', word: '觉得好用，点个赞',
  });
  if (narrow.matches && !ui.flat && ui.ph !== 'bp') phPage('bp');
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
    if (pre()) { fitExt(); renderBar(); }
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
function renderPhone() {
  const L = ui.look, fc = ui.fc;
  const updating = L === 'open' && pending();
  const reason = L === 'open' ? fc?.error || '' : ''; // 重算时说明照留，免得下面的东西跳一下
  $('[data-slot="reason"]').textContent = reason;
  const goal = P.phoneGoal(st, nameOf);
  const p = runPct(), pct = Math.round(p * 100), words = ui.run && p == null ? P.runWords(ui.run.improve) : null;
  const sheet = ui.run ? words?.label ?? `生成中 ${pct}%`
    : L === 'done' ? (ui.res?.flow?.ok === false ? '产量不够' : ui.flat ? '看图解' : ui.unlock ? '看条件' : '检查通过')
    : L === 'error' ? '不能用'
    : !st.targets.length ? P.EMPTY : graphFailed() ? P.LOAD_ERROR : !fc ? P.PREPARE : '还没画';
  const big = P.tooBig(fc, direct());
  const hot = !st.targets.length ? { title: P.EMPTY, act: 'pick' }
    : graphFailed() ? { title: '重试', act: 'retry-engine', sub: P.LOAD_ERROR }
    : updating ? { title: '生成蓝图', act: 'generate', sub: queued ? P.RECALC : '' }
    : !fc ? { title: '生成蓝图', act: 'generate', sub: queued ? P.WAIT : P.PREPARE }
    : reason && !editing() ? { title: '先改设置', act: 'generate', off: true }
    : L === 'run' || ui.run?.improve ? { title: '停下', act: 'stop', sub: words?.hint ?? `${pct}%` }
    : L === 'done' ? { title: ui.copied ? '再复制' : '复制蓝图', act: 'copy', off: !canCopy(), sub: ui.copied ? '进游戏按 O 贴进去' : ui.unlock || `${num(ui.str.length)} 字符` }
    : L === 'error' ? (st.effort === 'fine' ? { title: '再排一次', act: 'regen' } : { title: '再排一次', act: 'retry', sub: '调到美观' }) : { title: '生成蓝图', act: big ? 'too-big' : 'generate', sub: fc && !fc.error ? `${num(fc.machines)} 台建筑` : '' };
  put('phbar', phoneBar({ pages: [['set', '设置', goal], ['bp', '图纸', sheet]], on: ui.ph, hot }));
}
/** 底栏「工序图 / 布局图」：生成中点「布局图」看后台目前最好的那张（preview.js 画），开场时说一句 */
let PV = null, peekTimer = 0;
async function peekTo(v) {
  if (v === 'layout' && ui.look !== 'run') return toast('点「生成蓝图」，生成中就能看目前最好的那张', { kind: 'go' });
  ui.peek = v === 'layout' ? 'layout' : 'plan';
  if (ui.peek === 'layout') PV ??= await import('./preview.js');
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
  const r = await copyPng(svgPng(svg, { box: board.fullBox() }), `${t ? `${nameOf(t.id)}${t.rate}` : 'blueprint'}.png`);
  toast(r === 'copied' ? '图片已复制，能直接贴进聊天' : r === 'saved' ? '浏览器不让复制图片，存成文件了' : '画不出图片', { kind: r === 'failed' ? 'warn' : 'ok' });
}
/** 点赞：一张图点一次；点了才说全站一共多少（我们自己的服务器记，本地打开的不加，同旧版） */
function like() {
  if (!canCopy() || likedSeq === shownSeq) return;
  likedSeq = shownSeq;
  toast('已赞，谢谢', { kind: 'ok' });
  const seq = shownSeq || null;
  rep().then((r) => r.events.like({ seq })).then((v) => { if (v != null && ui.note?.text.startsWith('已赞')) toast(`已赞 (${num(v)})，谢谢`, { kind: 'ok' }); });
}
/** 页面底下的反馈（同旧版）：写的字，勾了的再带设备信息、任务目标；发没发出去写在按钮旁边 */
async function feedback(btn) {
  const text = $('#fb-text'), say = (msg, err = false) => { const el = $('#fb-status'); el.textContent = msg; el.classList.toggle('err', err); };
  const msg = text.value.trim();
  if (!msg) { say('先写一下遇到的问题', true); return text.focus(); }
  btn.disabled = true;
  say('发送中…');
  const ok = await (await rep()).sendFeedback({ msg, device: $('#fb-device').checked, params: $('#fb-goal').checked ? paramsOf(st) : null, machines: $('#fb-goal').checked ? ui.fc?.machines ?? null : null });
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
function toast(text, { kind = 'info', act = '', word = '', guide = false, ms = 4500 } = {}) {
  ui.note = { kind, text, act, word, guide, ms };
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
/** 看哪层：'all' 总览，'1'–'3' 看那一层（下面出楼层图，同预览器） */
function floorTo(v) {
  if (!board || !ui.drawn) return;
  ui.floor = v;
  board.floor(v);
  renderBar();
}
/** 现在能不能继续优化：有带的直接生成排出的图、设置没改过、不在忙（同旧版 syncImprove） */
const canImprove = () => ui.look === 'done' && !ui.run && !!improveKey && st.layout === 'line' && improveKey === keyOf(paramsOf(st));
/** 继续优化：接着图上这张再搜（后台 worker.js 的 improve），没进步就一直搜，点「停下」交回到这时最好的；更紧的才换 */
function improve() {
  if (!canImprove()) return generate();
  clearCopy();
  reqId++;
  startRun(true); // 优化时长由后台按这张图的用时决定
  engine.send({ type: 'improve', id: reqId });
  render();
  tick();
}
/** 继续优化回来了：变好了整张换成新的（图、蓝图字符串、检查、用电），没变的什么都不动；底栏说一句（同旧版 onImproved） */
async function onImproved(d) {
  const took = ui.run ? performance.now() - ui.run.t0 : 0;
  finishRun();
  if (!d || d.none) {
    improveKey = null; // 后台没有可接着搜的（比如后台换过）
    return render();
  }
  if (d.error) {
    render();
    return toast(d.error, { kind: 'warn' });
  }
  const im = d.improve ?? {}, secs = ((im.ms ?? took) / 1000).toFixed((im.ms ?? took) < 1e5 ? 1 : 0);
  { const c = { seq: shownSeq, params: sent, machines: ui.fc?.machines ?? null }; rep().then((r) => r.reportImproved(d, c)); }
  if (im.changed) {
    const [w0, h0] = ui.drawn?.size ?? [0, 0];
    const key = improveKey;
    planKey = key;
    await onResult(d, { improved: true }); // 照新出一张那样画（improveKey 跟着这张）
    if (ui.look !== 'done' || ui.res !== d) return;
    const [w1, h1] = [d.metrics?.width ?? w0, d.metrics?.height ?? h0];
    toast(w1 * h1 < w0 * h0 ? `排得更紧了：${w0}×${h0} 变成 ${w1}×${h1}，用时 ${secs} 秒` : `带子更少了，用时 ${secs} 秒`, { kind: 'ok' });
  } else {
    render();
    toast(im.dry ? `再也排不出新样子，这张应该到头了，用时 ${secs} 秒` : `没找到更紧的，用时 ${secs} 秒`, { kind: 'info' });
  }
}

// ---------- Rust 加速（左栏）：开着时后台的搜索交给 Rust 引擎（wasm），同旧版 ----------
// 打开时后台马上去取 wasm，编好以前这一项下面写「加载中…」，生成、继续优化不等它（编好以前照 JS 排）；
// 取不到、编不成（后台回 engineFail）或 60 秒还没编好：这一项关掉、灰掉，下面写一行原因，这次打开不再试，存的选择不改
let rustTimer = 0, rustReady = false;
/** 能跑 Rust 引擎的网址（rust/LICENSE：只许在作者自己的网站上用，名单在 src/plan/engine.js）：名单外的不显示这一项、照 JS 排；
 *  地址带 ?engine=rust / ?engine=js 的开页时照它（量 Rust 版用，同旧版） */
const RUST_SITE = engineSiteAllowed(location.href);
{
  const q = new URLSearchParams(location.search).get('engine');
  if (RUST_SITE && (q === 'rust' || q === 'js')) st.rust = q === 'rust' ? '1' : '0';
  if (!RUST_SITE) st.rust = '0';
}
function rustSwitch() {
  st.rustPicked = true;
  save();
  engine.send({ type: 'useEngine', engine: st.rust === '1' ? 'rust' : 'js' });
  rustWait(st.rust === '1' && !rustReady);
  render();
}
function rustWait(on) {
  ui.rustNote = on ? '加载中…' : ui.rustOff ? '加载失败，暂时用不了' : '';
  clearTimeout(rustTimer);
  if (on) rustTimer = setTimeout(rustFailed, 60000);
  render();
}
function rustState(state) {
  if (ui.rustOff) return;
  if (state === 'ready') rustReady = true;
  rustWait(state === 'loading' && st.rust === '1');
}
function rustFailed() {
  if (ui.rustOff) return;
  ui.rustOff = true;
  engine.send({ type: 'useEngine', engine: 'js' });
  rustWait(false);
}

watchTech(st, () => changed());
// 设置标签的小注：指着、用键盘到带点线的标签时出来，移开就收
document.addEventListener('pointerover', (e) => { const k = e.target.closest?.('.nx-hk'); if (k) showTip(k, raw(HELP[k.dataset.v] ?? '')); });
document.addEventListener('pointerout', (e) => { if (e.target.closest?.('.nx-hk') && !e.relatedTarget?.closest?.('.nx-hk')) hideTip(); });
document.addEventListener('focusin', (e) => { if (e.target.matches?.('.nx-hk')) showTip(e.target, raw(HELP[e.target.dataset.v] ?? '')); });
document.addEventListener('focusout', (e) => { if (e.target.matches?.('.nx-hk')) hideTip(); });
addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  hideTip();
  if (document.querySelector('dialog[open]')) return;
  if (ui.side?.kind === 'guide') return closeSide();
  if (document.body.classList.contains('gn-big')) big(false);
  else if (ui.floor !== 'all') floorTo('all');
  else if (ui.side) { ui.side = null; render(); }
});
render();
if (linkNote) toast(linkNote, { kind: linkNote.includes('不认识') ? 'warn' : 'go', ms: 6000 });
// 页面画好了再下后台代码（七百多 KB，不挡首屏）；网络空下来以后，后台把按需下载的几块先下好，之后用到不用等
// （同旧版 prefetchWhenIdle；开着「Rust 加速」的，wasm 也先取好、编好）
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
  const start = engine.start();
  rep(); // 上报那块（连同「页面脚本出错也报」）这时取
  if (!await start) return;
  // 第一次开、重试都先交给后台计算器带来的新物品、新配方，再问预告。
  if (st.defs) {
    engine.send({ type: 'defs', defs: st.defs });
    engine.send({ type: 'catalog', id: ++catId });
  }
  forecast();
  if (queued) render();
  whenNetIdle(() => engine.send({ type: 'prefetch' }));
}
// 页面脚本没到时点了「生成蓝图」（index.html 那段记下的）：照点了排
window.dsphcGenLive = true;
if (window.dsphcGenEarly) generate();
if (document.readyState === 'complete') begin();
else addEventListener('load', begin, { once: true });
