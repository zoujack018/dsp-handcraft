// 页面逻辑：物品面板选目标 → 外部供应弹窗 → 交给后台线程规划 → 画图纸、填标题栏、给出蓝图字符串。
/* global PRE_CATALOG */
import { SPRITE, glyphSvg, glyphOf } from './glyphs.js';
import { sliceRoutes, drawingSvg, routeColor, linkedRuns, footprint, LINE, FINE } from './drawing.js';
import { createViewer } from './viewer.js';
import { readHandoff, readDefs, mergeRates, OPTION_KEYS, shareAllowed } from './handoff.js';
import { fileNameOf, imageAllowed, wireLinkShare, wireImageMenu, pageLink } from './share-image.js';
import { needsGroundLoop } from '../../src/fractionate/tech.js';
import { drawMonitorIP } from './monitor-ip.js';
import { economyOf } from './line-tech.js';
import { encodeShare, decodeShare } from './share-code.js';
import { beltlessSvg } from './beltless.js';
import { bigSheet, mountSheet } from './big-sheet.js';
import { cutPlan, mosaicNotes, stationRows } from './big-note.js';
import { createExtGraph, renderSide, CAT_COLOR } from './ext-graph.js';
import { placeZone, nearestPlace, turn, partsFit } from '../../src/beltless/perimeter.js';
import { initHead } from './head.js';
import { initGenPhone } from './gen-phone.js';
import { suggest, endSuggest } from './suggest.js';
import { ROLE_NAMES, SPRAY_IDS, stationPanel, fillSliders, wireStationPanel } from './station-panel.js';
import { initBarScroll, TUNE_ICON } from './bar-scroll.js';
import { blueprintLabel, relabelBlueprint } from '../../src/codec/relabel.js';
import { version as APP_VERSION } from '../../package.json';
import { BELT_TIME_LIMIT_MS, ROUTE_MACHINES, BELT_TIME_REF_BENCH_MS, BELT_TIME_FACTOR } from './limits.js';
import { tracker, reportBase, SESSION, catchErrors, trackOpen, OLD_UI } from './telemetry.js';
import { coarseMs, sentMs, withSpeedBand } from './estimate-speed.js';
import { planResult, flatResult, prevOf, improveResult } from './gen-events.js';
import { forecastProblem } from './forecast.js';
import { falls, passes, thin, untested } from './checks.js';
import { extraNote, extraAhead, lackNotes, shortNotes, smallRate } from './extra-note.js';
import { classify } from '../../src/report-codes.js';
import { engineSiteAllowed } from '../../src/plan/engine.js';

const $ = (id) => document.getElementById(id);
const STORE = 'dsp-handcraft:settings';
// rust：左栏「Rust 加速」（'1' 开、'0' 关，默认开：用户 12/21「默认开 rust」）；不进 OPTION_NAMES、buildParams，见下面「搜索引擎」
const DEFAULTS = { layout: 'line', targetId: 6005, rate: 60, ext: [], recipes: {}, assembler: '2303', smelter: '2302', chemical: '2309', lab: '2901', labstack: 15, belt: '3', sorter: '2014', power: 'substation', station: 'ils', pile: '4', pilertech: '0', spray: '0', sprayway: 'last', warper: '0', full: '0', aspect: '', orient: 'h', effort: 'normal', page: 1, lat: ['equator'], defs: null, stationPrefs: null, fracengine: 'template', beacon: '1', rare: true, rareOff: [], barOff: false, lumino: 1, wind: 100, rust: '1' };
const OPTION_NAMES = ['layout', 'assembler', 'smelter', 'chemical', 'lab', 'belt', 'sorter', 'station', 'pile', 'pilertech', 'power', 'spray', 'sprayway', 'warper', 'full', 'aspect', 'effort', 'fracengine', 'beacon']; // 没有排布方向（统一横排），网页也不切块
const STATUS_TEXT = {
  ok: '只用熔炉、制造台和化工厂就能做',
  partial: '产线里有原油精炼厂等，选中后会请你把相关中间产物设为外部供应',
  self: '本身需要原油精炼厂等暂不支持的工厂，不能作为目标',
  none: '没有常规的单产物配方，不能作为目标',
  raw: '原矿，不能作为目标',
};

document.body.insertAdjacentHTML('afterbegin', SPRITE);

let catalog = [];
let byId = new Map();
const state = { ...DEFAULTS, ext: new Set() };
let floors = [];
/** 第 z 层：楼层按 z 从小到大排、有半层（drawing.js 的 sliceRoutes），下标不是 z */
const floorAt = (z) => floors.find((f) => f.z === z);
const view = { level: 'all', focus: '', selected: '', factory: '', station: null, machine: null, buildings: true, sorters: true, power: false }; // level：'all' 是总览，数字是那层的 z（0 = L1 地面，0.5 是半层）；selected 是单击的线段，factory 是单击的工厂的介绍，最多有一个；station 是单击的物流站（第几座）
let last = null;
let busy = false;
let improving = false; // 忙的是继续优化（不是生成）
let lastParams = null; // 最近一次排有带的用的设置（失败报告带上）
// 计算器每行选的喷法（handoff.js 的 sprayOf）：{ spray 带来时的增产剂, of }，只管这次打开、不存；页面上的增产剂改了就不再照它（buildParams）
let handoffSpray = null;
// 发给我们服务器的事件（telemetry.js，格式见 server/report/README.md）。seq：这次打开里第几次生成（点「生成蓝图」「强制继续」各算一次，超时转无带还是那一次）
const events = tracker('gen', APP_VERSION, OLD_UI);
catchErrors('gen', APP_VERSION, OLD_UI); // 页面脚本出错也报（jserror）
trackOpen('gen', APP_VERSION, { ui: OLD_UI, sheet: () => $('drawing') }); // 打开了记一条（open）：要在下面拿掉地址里的 ?s=、#plan=、存设置之前
let seq = 0;
let planSeq = 0; // 后台正在排的那一份有带的是第几次
let flatSeq = 0; // 最近一次让后台出的无带蓝图是第几次
let flatT0 = 0; // 它什么时候开始出的
let shownSeq = 0; // 图上这张是第几次出的（复制、点赞、分享记它）
let copiedSeq = 0; // 复制过的那一次（每次生成只记第一次复制）
let savedSeq = 0; // 存过文件的那一次（同上，每次生成只记第一次）
let lastFailed = null; // 这次打开里最近一次失败 { seq, kind, code, params }：下一次生成带上 prev（改了什么），排出来了就清掉
let reqId = 0;
const IMPROVE_SECONDS = 10; // 后台报来本次预算之前的进度条用时
let improveKey = null; // 图上这张能继续优化时，是用哪份设置排的（paramsKey）；不能时为 null
const presses = new Map(); // 每套输入点过几次「生成蓝图」：第几次就用第几个种子（规划器的 AGAIN_SEED）
let catId = 0;
let chainId = 0;
let chainData = null;
let forecastData = null; // 后台的预告（forecast）：建筑数、预计用时、用电、当前产线用到的物品；key 是问它时的设置
const SNAP_KEY = 'dsphc-spec-snap'; // 左栏照上次存的先画（showSpecSnap）
let snapKey = null; // 照存的画着时是那份的设置
const snapOk = () => snapKey != null && snapKey === JSON.stringify(buildParams());
let forecastId = 0;
let forecastKey = ''; // 最近一次问预告用的设置（JSON）
let forecastWait = null; // 点「生成蓝图」时在等的那份预告，所有排法共用
// 满载模式一座站每分钟出多少（后台 fullRate）：key 是问它时的设置（目标 + 左栏、顶上的选项，不含座数），值是 { rate } 或 { error }；
// 改座数只乘一下。fullAsked 是问了还没回话的
const fullRates = new Map();
const fullAsked = new Set();
let pausedPlan = null; // 超时暂停着的那一份有带的 { id, params }（后台 makePool 的 pause）：说明框左下角「强制继续」接着排
let pauseWait = null; // 发了暂停、等后台回话（paused）：{ id, params, why, timer, elapsed, rescue }
let cutFor = null; // 整条排到时限、改成切块排的那一次 { params, why, elapsed }：块也没排成就照超时弹窗问；elapsed 整条排用掉的毫秒，算进用时
let planIP; // 只随新图换号，超时重试、继续优化沿用。编号只发给生成线程，不写入分享设置或统计。
let forced = false; // 现在这一份是点了「强制继续」的：排到底，到点不再问
let planAt = 0; // 这一份几点开始排的
let forcedParams = null; // 暂停不了、整个换掉后台线程的那一份的设置（带种子）：「强制继续」只能同一个种子从头排到底
let planBenchMs = null, flatBenchMs = null; // 只记开排时已有的测速，不能用排到一半才回来的值
let benchMs = null; // 开页测速的中位毫秒（worker/bench.js 的 runBench），没测成为 null
let beltTimer = null; // 排有带的计时（beltTimeout），出结果、取消、出错（setBusy(false)）时清掉
const BELT_LIMIT_TEST = 'dsp-handcraft:belt-limit'; // 试超时用：localStorage 里写秒数就按它（两个档位都是），不换算
let forecastTimer = null;
let autoSuggest = false;
let firstVisit = false; // 第一次打开（没存过设置）：默认目标也先按建议补外部供应，和选目标时一样
let iconMode = false; // 页面旁边有 icons/ 目录时改用其中的图片
const ICONS = `${window.dsphcRoot || ''}icons/`; // 网站的英文入口在 en/ 里，icons/ 在上一层
// 网站根目录的完整地址：后台线程按需下载的几块代码在它下面的 engine/（web/src/parts-lazy.js；后台线程是 blob: 地址，相对路径算不出来）
const PARTS_BASE = new URL(window.dsphcRoot || '', location.href).href;
let pickMode = { add: true }; // 物品面板这次是添加目标还是更换第 i 个目标
let inspectId = 0;
let flat = null; // 正在看的无带蓝图（量产计算器带过来的输入出的，handoff.js 的 beltless）：{ text, zone 蓝图里带子区放在哪, place / moves 图上拖到哪, dom, targets, svg, items, ends, stats, far, issues }；排了自己的一张就清掉

const viewer = createViewer({ box: $('drawing'), enabled: () => true, onSelect: selectRoute, onFactory: selectFactory, onStation: selectStation, onMachine: selectMachine, onClear: clearRoute, onZoom: (n) => $('zoom-label').textContent = `${n}%`, zoomable: () => $('sheet').classList.contains('is-expanded'), topInset: () => document.querySelector('.sheet-over')?.offsetHeight || 0, drag: { grab: (el) => grabZone(el), move: (dx, dy) => moveZone(dx, dy), end: (ok) => dropZone(ok) } });

// ---------- 后台线程（打不开时退回到主线程运行） ----------
// 有的浏览器不允许本地文件启动后台线程，而且是异步报错；在第一条回复到达之前出错就整体切到主线程。
// 后台线程的代码在页面最后一段脚本里（模板里排在这段后面：这段先下完先跑，慢网下页面早几秒能用），到了调 dsphcWorker 才开线程；
// 之前发的消息先排在 pending 里，开了一起补发。还没到时点「生成蓝图」状态栏写「正在下载计算代码…」，排有带的时限从代码到了才算
let WORKER_SRC = '';
const patchWaiters = new Map();
const codeWaits = []; // 代码到了要做的事（开排的时限、测速）
window.dsphcWorker = (src) => {
  if (WORKER_SRC || typeof src !== 'string' || !src) return;
  WORKER_SRC = src;
  startWorker();
  for (const m of pending) post(m);
  for (const f of codeWaits.splice(0)) f();
};
/** 代码到了再做（已经到了马上做） */
const whenCode = (f) => (WORKER_SRC ? f() : codeWaits.push(f));
function inlineRunner() {
  const api = { onmessage: null, postMessage: null, inline: true };
  const inner = { onmessage: null, postMessage: (data) => setTimeout(() => api.onmessage && api.onmessage({ data })) };
  new Function('self', WORKER_SRC)(inner);
  api.postMessage = (data) => setTimeout(() => inner.onmessage({ data }));
  return api;
}
let runner = null;
let ready = false;
const pending = [];
// 搜索引擎：左栏「Rust 加速」开着时搜索交给 Rust 引擎（wasm，在网站根的 dsp-engine.wasm，tools/build-web.js 有就抄过去），关着用 JS。
// 开关不进 buildParams（出的图一样：改了照样能继续优化，预告也不变），init 时和每次改了单独告诉后台线程（useEngine），下一次生成、继续优化起换。
// wasm 只在 rust/LICENSE 许的几个网址跑（engine.js 的 engineSiteAllowed，同 wasm 里判的）：别处不显示这一项、照 JS。
// 地址带 ?engine=rust / ?engine=js（量 Rust 版用）时开页按它；名单外的网址也照它发（wasm 拒了按「host」记退回，dspEngineStats 看得到）。
// 关着时谁都不下载 wasm；开着的（存的或地址带的）页面空下来时先下，刚打开的那一下就下。下载、编译时这一项下面写「加载中…」
// （后台回 engineState loading / ready），生成、继续优化不等它：编好以前照 JS 排，编好以后的下一次交给 Rust（worker/threads.js 的 engineApply）。
// wasm 取不到、编不成（后台回 engineFail，比如本地文件打开的页面）或 60 秒还没编好：这一项关掉、灰掉，下面写一行原因；这次打开不再试，存的选择不改
const ENGINE_PARAM = new URLSearchParams(location.search).get('engine');
const RUST_SITE = engineSiteAllowed(location.href);
let rustBroken = false;
const engineWanted = () => (rustBroken ? 'js' : (RUST_SITE ? state.rust === '1' : ENGINE_PARAM === 'rust') ? 'rust' : 'js');
const engineInit = () => ({ engine: engineWanted(), engineWasm: new URL(`${window.dsphcRoot || ''}dsp-engine.wasm`, location.href).href });
// 超时后换线程也要带上当前语言的全息信标词包。
const workerInit = () => ({ type: 'init', benchMs, threads: navigator.hardwareConcurrency || 4, parts: PARTS_BASE, tablet: navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent), beacon: window.dsphcPacks?.[window.dsphcLang]?.beacon ?? null, ...engineInit() });
/** init 里带上后台线程的代码（它拿去开帮手线程）：代码到之前发的 init 排着，补发时才填 */
function post(msg) {
  if (msg.type === 'init') msg.src = WORKER_SRC;
  runner.postMessage(msg);
}
function send(msg) {
  pending.push(msg);
  if (runner) post(msg);
}
function attach(r) {
  runner = r;
  runner.onmessage = (ev) => {
    ready = true;
    pending.length = 0;
    handle(ev.data);
  };
}
function fallBack() {
  if (ready) return;
  attach(inlineRunner());
  for (const m of pending.splice(0)) send(m);
}
function startWorker() {
  if (!WORKER_SRC) return;
  let url;
  try {
    url = URL.createObjectURL(new Blob([WORKER_SRC], { type: 'text/javascript' }));
    const w = new Worker(url);
    attach(w);
    w.onerror = (e) => {
      if (!ready) {
        e.preventDefault?.();
        fallBack();
      } else {
        setStatus(`后台计算出错：${e.message || '未知错误'}`, true);
        if (busy) reportFail('crash', e.message || '未知错误', null, lastParams, null, planSeq);
        setBusy(false);
      }
    };
  } catch {
    attach(inlineRunner());
  } finally {
    if (url) URL.revokeObjectURL(url);
  }
}
/**
 * 停掉后台线程（连同它开的帮手线程）换一个新的：排有带的超时时用，正在跑的退火、卡在一大段同步计算里的都能停下。
 * 新的照开页时那样给 init（带上页面记的测速 benchMs）、defs（物品目录页面已经有了，不再要）。
 * 整个跑在主线程上的（inlineRunner）停不了，只能发取消（有帮手线程时停得下，没有时等它跑完、结果不认）
 */
function restartWorker() {
  if (!runner) return; // 代码还没到、线程还没开：没什么可换的
  if (runner?.inline) {
    send({ type: 'cancel', id: reqId });
    return;
  }
  try {
    runner.terminate();
  } catch {
    /* 已经停了 */
  }
  startWorker();
  // 换掉的后台线程不会再回话：还在等它回「一塔一物排不排得了」的（askBig）当没问成，「生成蓝图」不会一直灰着
  for (const done of towerChecks.values()) done({ restarted: true });
  towerChecks.clear();
  // 改站也在同一条线程上。旧线程不能再回话，不能让复制和后续改站一直等着。
  for (const done of patchWaiters.values()) done({ error: '后台线程已重启' });
  patchWaiters.clear();
  // 点了「生成蓝图」在等的预告也不会回了：放开按钮
  if (forecastWait) {
    forecastId++;
    forecastWait({ restarted: true });
    forecastWait = null;
  }
  rustReady = false; // 新的后台线程要重新取 wasm（开着「Rust 加速」时）
  send(workerInit());
  if (document.readyState === 'complete') send({ type: 'prefetch' });
  if (state.defs) send({ type: 'defs', defs: state.defs });
  fullAsked.clear(); // 旧线程没回话的满载产量不会回了：重问
  syncTowerRates();
}
// 后台用到还没下好的那块代码时同步下载（parts-lazy.js），报 parts：下着写「加载中…」（生成中写在状态栏，平时写在「生成蓝图」下面那行），
// 60 秒还没好或下载失败写「请重试」；超时的把后台线程换掉（卡着的下载停不下来），再点会重下
const PARTS_TIMEOUT = 60000;
let partsLoading = false;
let partsRetry = false;
let partsTimer = null;
function onParts(m) {
  clearTimeout(partsTimer);
  partsLoading = m.state === 'loading';
  partsRetry = m.state === 'failed';
  if (m.state === 'loading') {
    showParts('加载中…');
    partsTimer = setTimeout(() => {
      partsLoading = false;
      partsRetry = true;
      restartWorker();
      if (busy) {
        reqId++; // 换掉的后台线程迟到的结果不认
        setBusy(false);
      }
      showParts('请重试', true);
    }, PARTS_TIMEOUT);
  } else if (m.state === 'failed') showParts('请重试', true);
  else if (!busy) renderForecast(); // 下好了：「生成蓝图」下面那行换回预告（是预告要的话它马上会再画一遍）
}
function showParts(text, isErr = false) {
  if (busy) setStatus(text, isErr);
  else $('forecast').textContent = text;
}
// 测速（worker/bench.js 的 runBench）：页面好了、闲下来时让后台测一次这台机器多快，开搜前的预计按它折算；每次打开页面只测一次，页面上不显示。
// 后台线程打不开、整个跑在主线程上时不测（会让页面卡一下），预计按参照机算
let benchAsked = false;
function scheduleBench() {
  if (!WORKER_SRC) return whenCode(scheduleBench); // 后台线程还没开：开了再定（整个跑在主线程上的不测）
  if (benchAsked || runner?.inline) return;
  benchAsked = true;
  setTimeout(() => {
    if (!busy && !runner?.inline) send({ type: 'bench' }); // 这 1.5 秒里后台线程开不了、退回主线程的不测（会让页面卡一下）
  }, 1500);
}
function handle(m) {
  if (m.type === 'catalog' && m.id === catId) {
    catalog = m.list;
    byId = new Map(catalog.map((x) => [x.id, x]));
    migrateTarget();
    takeHandoffExt();
    renderCatalog();
    renderSpec();
    syncPills();
    if (firstVisit && !handoff) {
      // 第一次打开：默认的引力矩阵要把精炼油设为外部供应才排得了，照选目标时那样先按建议设好，不然第一次点「生成蓝图」就报错
      firstVisit = false;
      autoSuggest = true;
      requestChain();
    }
    requestForecast();
    scheduleBench();
  } else if (m.type === 'parts') {
    onParts(m);
  } else if (m.type === 'bench') {
    benchMs = m.ms;
    console.info(`[dsp-handcraft] 测速 ${Math.round(m.ms)} 毫秒（${m.threads} 个线程），排有带的时限标准档 ${Math.round(beltTimeLimit('normal') / 1000)} 秒、美观档 ${Math.round(beltTimeLimit('fine') / 1000)} 秒；工厂 ${ROUTE_MACHINES} 台以上的按钮变灰、点了建议一塔一物`);
    requestForecast(); // 测完速，预告的用时按这台机器重算一次
  } else if (m.type === 'progress' && m.id === reqId) {
    // est0 是开搜前报的第一个预计，之后不改；换到下一步时（reest：高纬度太高，压到 50 行或跨线，worker/line.js 的 tallHigh）照那一步的预计重算
    if (m.drawn) clearTimeout(beltTimer); // 已经有一张能用的了，只是产量差一点、在再排（worker/judge.js 的 yieldGuard，自己有时限）
    if (m.clock && !forced) startClock(reqId, { ...lastParams, big: '0' }, false, performance.now() - planAt); // 切块没排成、回头整条排（worker/run.js 的 run）：从这里计时，「强制继续」也别再切
    progress = { ...progress, ...m, est0: m.reest ? m.est : progress?.est0 ?? m.est ?? null };
  } else if (m.type === 'preview' && m.id === reqId) {
    onPreview(m); // 搜索中目前最好的那张
  } else if (m.type === 'chain' && m.id === chainId) {
    onChain(m.data);
  } else if (m.type === 'forecast' && m.id === forecastId) {
    // 250 毫秒内可能已经换了目标。旧回复不覆盖新设置，也不能放行先前的提交。
    if (forecastKey !== JSON.stringify(buildParams())) {
      forecastWait?.({ changed: true });
      forecastWait = null;
      return;
    }
    forecastData = { ...m.data, key: forecastKey };
    forecastWait?.(forecastData);
    forecastWait = null;
    renderForecast();
    syncGrid();
    renderExtChips(); // 只重画外部供应那一栏：renderSpec 会重建目标的产量输入框，正在输入时会丢焦点
    if (!forecastData.error && !forecastData.sorterHint && !forecastData.sorterFit) saveSpecSnap();
  } else if (m.type === 'fullrate') {
    fullAsked.delete(m.key);
    if (fullRates.size >= 32) fullRates.delete(fullRates.keys().next().value);
    fullRates.set(m.key, m.data);
    syncTowerRates();
  } else if (m.type === 'result' && m.id === reqId) {
    finish(m.data);
  } else if (m.type === 'improved' && m.id === reqId) {
    onImproved(m.data);
  } else if (m.type === 'paused') {
    onPaused(m.id);
  } else if (m.type === 'inspected' && m.id === inspectId) {
    const wait = flatWait;
    const keep = flatKeep;
    flatWait = null;
    flatKeep = false;
    if (!wait && !m.data.error) resetLike(); // 点「生成蓝图」出的新一张：一次生成点一次赞（复制时照拖到的位置重出的不算）
    const edits = wait ? flat?.edits : null; // 照拖到的位置重出的：面板里改过的格子接着记
    showFlat(m.data, keep);
    syncImprove(); // 无带的图：没有继续优化
    if (edits && flat) flat.edits = edits;
    if (!wait && !m.data.error && flat) {
      shownSeq = flatSeq;
      reportOk(flatSeq, flatReq?.params, performance.now() - flatT0, { ...flatResult(flat), engine: 'js', fallbacks: {} }); // 无带蓝图不搜索，不用 Rust
      flatHowto();
    }
    wait?.(m.data);
  } else if (m.type === 'towercheck') {
    towerChecks.get(m.id)?.(m.data);
    towerChecks.delete(m.id);
  } else if (m.type === 'patched') {
    patchWaiters.get(m.id)?.(m.data);
    patchWaiters.delete(m.id);
  } else if (m.type === 'engineStats') {
    engineStatsWait?.(m);
  } else if (m.type === 'engineFail') {
    rustFailed();
  } else if (m.type === 'engineState') {
    rustState(m.state);
  }
}
let engineStatsWait = null; // window.dspEngineStats 等后台线程回话

// ---------- 设置的保存与读取 ----------
function loadSettings() {
  let s = {};
  try {
    const stored = localStorage.getItem(STORE);
    firstVisit = !stored;
    s = JSON.parse(stored || '{}');
  } catch {
    /* 无痕模式等情况下读不到，使用默认值 */
  }
  Object.assign(state, DEFAULTS, s);
  if (typeof state.autoSorter !== 'boolean') delete state.autoSorter;
  // 排布方向：旧设置里没自己选过的「自动」当作没选，用默认横排（自己选的才记，见 orientPicked）
  if (state.orient === 'auto' && !s.orientPicked) state.orient = 'h';
  // 网页只有标准、美观两档：旧设置里的「快速」改成标准
  if (state.effort === 'quick') state.effort = 'normal';
  // 「建设纬度」用新键 lat（连着的几档，默认赤道）：旧的化工厂间距开关 chemwide、chemtight 不认了；宽度、长度上限拿掉了（跟着纬度走）
  delete state.chemtight;
  delete state.chemwide;
  delete state.maxwidth;
  delete state.maxheight;
  state.lat = latOf(s.lat);
  // 箱子供货删了：旧设置里选着箱子的（station 是空的）就是不接物流站的普通物流，箱子那几项不认、存设置时不再带
  for (const k of ['supply', 'dist', 'boxPick']) delete state[k];
  // 物流站一律放进空地、网页不切块：旧设置里的「靠左侧站列」改回放进空地，
  // 切分的几项和记的「上次选的站位」删掉，存设置时不再带
  if (state.station === 'ils-side') state.station = 'ils';
  for (const k of ['split', 'stitch', 'splitPicked']) delete state[k];
  state.stationPick = ['ils', 'pls'].includes(s.stationPick) ? s.stationPick : (state.station === 'pls' ? 'pls' : 'ils');
  // 旧版本存的是物品名和逗号分隔的外部供应
  // 新配方：{ 物品 ID: 配方 ID }，只记开了新配方的物品
  state.recipes = s.recipes && typeof s.recipes === 'object' ? Object.fromEntries(Object.entries(s.recipes).filter(([, v]) => Number(v) > 0)) : {};
  // 珍奇默认用上（rare，defaults.js 的 withRare）：新来的默认开；以前存过设置的没这一项，照旧不用（排惯了的线不变），弹窗里自己开。
  // rareOff 是关掉的物品（照默认配方；有机晶体、氢、重氢照常在产线里做），换目标也记着
  state.rare = Object.keys(s).length ? s.rare === true : true;
  state.rareOff = Array.isArray(s.rareOff) ? [...new Set(s.rareOff.map(Number).filter((n) => n > 0))] : [];
  // 「Rust 加速」默认开：以前默认关，存着的 '0' 分不出是不是自己关的，只认改成默认开以后自己点过的（rustPicked）
  if (s.rustPicked !== true) state.rust = DEFAULTS.rust;
  delete state.burn; // 「就地烧掉」已经删了，旧设置里的不认
  delete state.proslot; // 没有「增产剂格」选项了，喷增产剂就留一格
  delete state.sorterstack; // 「集装分拣器往带上叠几层」换成了按科技等级选（pilertech），旧键不认
  state.defs = readDefs(s.defs); // 上次从计算器带过来的新物品、新配方（地址里的方案只用一次，刷新后靠这份）
  state.ext = new Set(Array.isArray(s.ext) ? s.ext : typeof s.raw === 'string' ? s.raw.split(/[,，、\s]+/).filter(Boolean) : []);
  // 很早的版本存的是目标的名字（target）：只在没有新写法的 targets 时才认，读完就丢掉；
  // 不丢的话每次存设置都原样存回去，每次打开都把第一个目标换回那样东西（从计算器带过来的目标也会被换掉）
  state.legacyTarget = !(Array.isArray(s.targets) && s.targets.length) && typeof s.target === 'string' ? s.target : null;
  delete state.target;
  // 多个目标：旧版本只有 targetId/rate
  state.targets = Array.isArray(s.targets) && s.targets.length ? s.targets.map((t) => ({ id: Number(t.id), rate: Number(t.rate) || 60, belts: Number(t.belts) > 0 ? Number(t.belts) : 1, stations: stationsOf(t.stations), ...gridOf(t) })) : [{ id: Number(s.targetId ?? DEFAULTS.targetId), rate: Number(s.rate ?? DEFAULTS.rate), belts: 1, stations: 1 }];
  // 增产剂：以前的设置把喷法写在等级后面（1|speed 之类，光写等级的是增产），现在分成 spray（等级）、sprayway（喷法）两项。
  // 喷法默认只喷最后一道（用户 12/21「把这个设为默认方案，就是如果什么都不点直接选的话」）：只有自己在「怎么喷」里点过的（wayPicked）照存的，
  // 别的（新来的、以前的版本存的、分享链接和计算器带来过别的喷法的）打开都是只喷最后一道
  // 4.5.9 以前的 1|speed 之类是在老下拉里自己点的「加速」（默认从来不是加速）：照全加速、算点过
  const [sprayLevel, sprayWay] = splitSpray(state.spray, s.sprayway);
  state.spray = sprayLevel ?? DEFAULTS.spray;
  state.wayPicked = (s.wayPicked === true || (s.sprayway == null && /\|speed$/.test(String(s.spray)))) && !!sprayWay;
  state.sprayway = state.wayPicked ? sprayWay : DEFAULTS.sprayway;
  takeTech(readTech()); // 科技选项照全站那份（别的页面改过的）
  for (const name of OPTION_NAMES) {
    const el = document.querySelector(`input[name="${name}"][value="${state[name]}"]`) || document.querySelector(`input[name="${name}"][value="${DEFAULTS[name]}"]`);
    el.checked = true;
  }
  for (const name of LIMITS) setLimit(name, state[name]);
  showLat();
  state.labstack = labStackOf(state.labstack);
  setRadio('labstack', state.labstack);
  state.lumino = luminoOf(state.lumino);
  $('lumino').value = Math.round(state.lumino * 100); // 页面上按百分比填（同游戏里行星信息），存的还是倍数
  state.wind = windOf(state.wind);
  $('wind').value = state.wind;
  // 全站那份里还没有的几项（第一次打开、以前的版本没存过）：照这边的记上
  const had = readTech();
  const miss = TECH_NAMES.filter((name) => !(name in had));
  if (miss.length) writeTech(Object.fromEntries(miss.map((name) => [name, techValue(name)])));
}

// ---------- 科技选项全站同步：localStorage 的 dsphc-tech，量产计算器（web/calc/calc.js）也读写这一份 ----------
// 顶上那排下拉里除了「物流方式」的几项（物流方式跟着排列方案变，一塔一物、无带生成会自己换）：哪个页面改了（计算器、这一页、
// 别的标签页、英文入口），别的页面马上跟着换，下次打开也照它。只在用户自己选的时候写，
// 读设置、从计算器带过来的方案（每类设备取用得最多的那种）不写。写法：设备、传送带、分拣器、等级照这边单选的值（字符串）；
// 增产剂是 { level: 0~3, mode }，mode 是计算器的四种喷法 extra / speed / machines（设备最少）/ power（用电最少）。这边只同步等级（spray）：
// 喷法（sprayway）各页面管各的——这边多一种只喷最后一道（默认），计算器改顶栏任何一项都会把它自己的喷法写进来，跟着换就把默认冲掉了；
// 这边写的时候 mode 照全站那份原来的（计算器的不动）
const TECH = 'dsphc-tech';
const TECH_NAMES = ['power', 'belt', 'sorter', 'pilertech', 'smelter', 'assembler', 'chemical', 'lab', 'labstack', 'spray'];
const SPRAY_MODES = ['extra', 'speed', 'machines', 'power', 'last']; // 这边的喷法；last 只喷最后一道（计算器没有）
const CALC_SPRAY_MODES = ['extra', 'speed', 'machines', 'power']; // 全站那份里认的（计算器的四种）
function readTech() {
  try {
    const t = JSON.parse(localStorage.getItem(TECH));
    return t && typeof t === 'object' && !Array.isArray(t) ? t : {};
  } catch {
    return {};
  }
}
function writeTech(patch) {
  try {
    localStorage.setItem(TECH, JSON.stringify({ ...readTech(), ...patch }));
  } catch {
    /* 存不了就只管这一页 */
  }
}
/** 全站那份里的一项 → 这边单选的值；认不出的给 null */
function techRadio(name, v) {
  if (name !== 'spray') return v == null ? null : String(v);
  const level = Number(v?.level);
  return [0, 1, 2, 3].includes(level) ? String(level) : null;
}
/** 这边的一项 → 全站那份的写法。增产剂：{ level, mode }，只写等级，mode 照全站那份原来的（计算器的喷法，这边不改它） */
function techValue(name) {
  if (name !== 'spray') return String(state[name]);
  const mode = readTech().spray?.mode;
  return { level: Number(state.spray) || 0, mode: CALC_SPRAY_MODES.includes(mode) ? mode : 'extra' };
}
/**
 * 增产剂的老写法（'0' 不喷，'1'~'3' 增产，'1|speed'~'3|speed' 加速；分享链接、计算器带来的方案、以前存的设置都这么写）加上另给的喷法 → [等级, 喷法]。
 * 另给的喷法（计算器的四种）认得就照它；认不出等级给 [null, null]，不喷又没另给喷法的，喷法给 null（照旧）
 */
function splitSpray(v, mode) {
  const m = /^([0-3])(?:\|(\w+))?$/.exec(String(v ?? ''));
  if (!m) return [null, null];
  const way = SPRAY_MODES.includes(mode) ? mode : SPRAY_MODES.includes(m[2]) ? m[2] : m[1] === '0' ? null : 'extra';
  return [m[1], way];
}
/** 等级、喷法 → 分享链接和计算器认的老写法（设备最少、用电最少另写在 sprayMode 里） */
const sprayOld = (level, way) => (!(Number(level) > 0) ? '0' : way === 'speed' ? `${level}|speed` : String(level));
/** 把全站那份里的几项放进这一页（state 和单选）；有改动返回 true */
function takeTech(t) {
  let changed = false;
  for (const name of TECH_NAMES) {
    if (!(name in t)) continue;
    const v = techRadio(name, t[name]);
    if (v == null || !document.querySelector(`input[name="${name}"][value="${v}"]`)) continue;
    if (String(state[name]) === v) continue;
    state[name] = name === 'labstack' ? Number(v) : v;
    setRadio(name, v);
    changed = true;
  }
  return changed;
}
// 别的页面改了：只换它改的那几项（从计算器带过来的方案里别的设备照旧），不再写回去
addEventListener('storage', (e) => {
  if (e.key !== TECH) return;
  let was = {};
  try {
    was = JSON.parse(e.oldValue) || {};
  } catch {
    /* 以前没有 */
  }
  const now = readTech();
  const diff = Object.fromEntries(TECH_NAMES.filter((name) => name in now && JSON.stringify(now[name]) !== JSON.stringify(was[name])).map((name) => [name, now[name]]));
  if (!takeTech(diff)) return;
  readOptions();
  syncOptionSelects();
  saveSettings();
});
/** 光能利用率（行星信息里的百分比，只管太阳能环），存成倍数：0.1~5，两位小数 */
const luminoOf = (v) => (Number(v) > 0 ? Math.min(5, Math.max(0.1, Math.round(Number(v) * 100) / 100)) : DEFAULTS.lumino);
/** 风能利用率（%）：1~1000，取整 */
const windOf = (v) => (Number(v) > 0 ? Math.min(1000, Math.max(1, Math.round(Number(v)))) : DEFAULTS.wind);
/** 研究站最多叠几层：「垂直建造」的一档（未研究 3 层，1～6 级 5～15 层）；以前能填任意 1～15 层，往下取到最近的一档，不到 3 层的按 3 层 */
const labStackOf = (v) => {
  const n = Math.max(3, Math.min(15, Math.round(Number(v)) || DEFAULTS.labstack));
  return n % 2 ? n : n - 1;
};
function migrateTarget() {
  if (!state.legacyTarget) return;
  const hit = catalog.find((x) => x.name === state.legacyTarget);
  if (hit) state.targets[0].id = hit.id;
  state.legacyTarget = null;
}
function readOptions() {
  for (const name of OPTION_NAMES) state[name] = document.querySelector(`input[name="${name}"]:checked`)?.value ?? DEFAULTS[name];
  state.labstack = labStackOf(document.querySelector('input[name="labstack"]:checked')?.value);
  state.lumino = luminoOf($('lumino').value / 100);
  state.wind = windOf($('wind').value);
  // 一塔一物时输入框里是要几带（belts），满载模式时是几座（stations，取成 1 以上的整数），手搓产线时是每分钟产量（rate），各记各的
  document.querySelectorAll('#goals input[data-i]').forEach((el) => {
    const t = state.targets[Number(el.dataset.i)];
    if (!el.dataset.stations) return (t[el.dataset.belts ? 'belts' : 'rate'] = Number(el.value));
    t.stations = stationsOf(el.value);
    if (el.value !== String(t.stations)) el.value = t.stations;
  });
}
/** 满载模式几座：1 以上的整数（填的不是就取整，空的、不到 1 的当 1） */
const stationsOf = (v) => Math.max(1, Math.round(Number(v)) || 1);
/** 目标里有消耗页的阵列（发射、发电、分馏塔阵列）：不搜索、只有一种排法，「排列方案」「搜索力度」灰掉不管，按直接生成、标准档出 */
const consumeMode = () => !!state.targets?.some((t) => launchMode(t) || fracMode(t));
/** 左栏「排列方案」：直接生成（line，排有带的）/ 无带生成（flat）/ 一塔一物（tower） */
const towerMode = () => state.layout === 'tower' && !consumeMode();
const flatMode = () => state.layout === 'flat' && !consumeMode();
/** 一塔一物开着「满载模式」：目标填几座，每座排到满载 */
const fullMode = () => towerMode() && document.querySelector('input[name="full"]:checked')?.value === '1';
/** 目标这一项要的数：一塔一物是几带（满载模式是几座），别的是每分钟产量 */
const goalAmount = (t) => (towerMode() ? (fullMode() ? t.stations ?? 1 : t.belts ?? 1) : t.rate);
/**
 * 换排法：一塔一物页面加 tower-mode（藏掉用不上的选项，「物流方式」只留两种站），目标的输入框换单位；
 * 无带生成加 flat-mode（不搜索，藏搜索力度）。
 * 进一塔一物时还没接物流站的（传送带）换成上次选的站
 */
function applyLayout() {
  const consume = consumeMode();
  syncAutoSorter();
  for (const name of ['layout', 'effort']) document.querySelector(`.seg[data-name="${name}"]`).disabled = consume; // 选着的那档留着，换回别的目标时照旧
  document.body.classList.toggle('tower-mode', towerMode());
  document.body.classList.toggle('flat-mode', flatMode());
  document.querySelector('input[name="warper"][value="shared"]').disabled = flatMode() || consume; // 记着原来的选择，无带和阵列按每站一格出
  const station = document.querySelector('input[name="station"]:checked')?.value;
  if (towerMode() && !station) {
    setRadio('station', state.stationPick || 'ils');
    readOptions();
    syncLogistics();
    togglePile();
  }
}
document.querySelectorAll('input[name="layout"]').forEach((el) => el.addEventListener('change', () => {
  readOptions();
  applyLayout();
  saveSettings();
  renderSpec();
}));
/**
 * 分享链接带来的方案只填在页面上，点了「生成蓝图」才照平常存（用户 2026/12/09：「点了生成才存」）：读进来到点生成之间 holdSettings 为真，
 * saveSettings 照常跟着改页面，只是不写 localStorage（之间自己改的设置也一起等到点生成；不点就关掉，下次打开还是原来存着的）。
 * 全站科技（dsphc-tech）读链接时本来就不写，用户自己在顶栏改的照常写
 */
let holdSettings = false;
function saveSettings() {
  if (!holdSettings) {
    try {
      const rest = { ...state };
      delete rest.legacyTarget;
      localStorage.setItem(STORE, JSON.stringify({ ...rest, ext: [...state.ext], orientPicked: state.orient === 'auto' }));
    } catch {
      /* 忽略 */
    }
  }
  applyLayout(); // 目标换成、换掉消耗页的阵列时跟着灰掉、放开「排列方案」「搜索力度」
  requestForecast(); // 每一处改设置都经过这里
  syncTowerRates();
  toggleFracEngine();
  syncGrid();
}
/** 「分馏阵列排法」只在目标是重氢、选了分馏塔阵列时有（方案 1 照原图裁剪，默认；方案 2 是退火排的）；「光能利用率」只在目标是太阳能环时有 */
function toggleFracEngine() {
  const field = document.getElementById('fracengine-field');
  if (field) field.hidden = needsGroundLoop(state) || !(Number(state.recipes?.[1121]) === 115 && state.targets?.some((t) => t.id === 1121));
  const lum = document.getElementById('lumino-field');
  if (lum) lum.hidden = !(Number(state.recipes?.[2205]) === 9314 && state.targets?.some((t) => t.id === 2205));
  const wnd = document.getElementById('wind-field');
  if (wnd) wnd.hidden = !(Number(state.recipes?.[2203]) === 9324 && state.targets?.some((t) => t.id === 2203));
  // 「燃料」：目标是烧燃料的发电阵列、那种建筑能烧不止一种时有（火力发电厂、人造恒星）
  const fuel = document.getElementById('fuel-field');
  if (fuel) {
    const t = state.targets?.find((x) => FUEL_RECIPES[x.id] && launchMode(x));
    const list = t ? Object.entries(FUEL_RECIPES[t.id]) : [];
    fuel.hidden = list.length < 2;
    const legend = fuel.querySelector('legend');
    const word = t && TURRETS.has(t.id) ? '弹药' : '燃料';
    if (legend.textContent !== word) legend.textContent = word;
    if (list.length >= 2) {
      const box = document.getElementById('fuel-opts');
      if (box.dataset.for !== String(t.id)) {
        box.innerHTML = list.map(([rid, name]) => `<label><input type="radio" name="fuel" value="${rid}"><span>${esc(name)}</span></label>`).join('');
        box.dataset.for = String(t.id);
      }
      for (const el of box.querySelectorAll('input[name="fuel"]')) el.checked = Number(el.value) === Number(state.recipes[t.id]);
    }
  }
}

// 图纸上方一排下拉按钮：供电、物流方式、传送带、分拣器、熔炉、制造台、化工厂、研究站、喷增产剂。
// 按钮上只写当前选的（模板里各项 span 的 data-pill），悬停、键盘聚焦或点一下展开；选了就勾上左栏里藏起来的那个单选、发 change，设置还是那一份
const PILL_NAMES = ['power', 'logistics', 'belt', 'sorter', 'smelter', 'assembler', 'chemical', 'lab', 'spray'];
// 按钮上字前面的小图标（16 格画、14 像素显示，线条用字色）：一组选项一个，同组的几档共用
const PILL_ICONS = {
  power: '<path d="M9.5 1.5L3.5 9h4l-1 5.5 6-7.5h-4z"/>', // 闪电
  logistics: '<path d="M8 1.5l5.5 3v7L8 14.5l-5.5-3v-7zM2.5 4.5L8 7.5l5.5-3M8 7.5v7"/>', // 箱子
  belt: '<path d="M1.5 8h13M11 4.5L14.5 8 11 11.5"/>', // 带箭头的横线
  sorter: '<path d="M2.5 13.5l3-9 4.9 3.8"/><circle cx="12" cy="9.5" r="2"/>', // 折一下的臂，头上一个小圆
  smelter: '<path d="M8 1.5c.5 2.7 4.5 4.4 4.5 8.5a4.5 4.5 0 0 1-9 0c0-1.8.7-3.2 1.8-4.2.3 1.4.9 2.3 1.9 2.8-.4-2.7-.1-5 .8-7.1z"/>', // 火苗
  assembler: '<circle cx="8" cy="8" r="3.8"/><path d="M8 4.2V1.6M8 11.8v2.6M11.3 6.1l2.25-1.3M11.3 9.9l2.25 1.3M4.7 6.1L2.45 4.8M4.7 9.9l-2.25 1.3"/>', // 齿轮
  chemical: '<path d="M5.5 1.5h5M6.5 1.5V6L2.7 12.6a1.2 1.2 0 0 0 1 1.9h8.6a1.2 1.2 0 0 0 1-1.9L9.5 6V1.5M4.2 10h7.6"/>', // 烧瓶
  lab: '<circle cx="8" cy="8" r="1.6" fill="currentColor" stroke="none"/><ellipse cx="8" cy="8" rx="6.5" ry="2.7" transform="rotate(-30 8 8)"/>', // 原子
  spray: '<g transform="rotate(-45 8 8)"><rect x="1.75" y="5.5" width="12.5" height="5" rx="2.5"/><path d="M8 5.5v5"/></g>', // 胶囊（增产剂）
};
const pillIcon = (name) => `<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round">${PILL_ICONS[name] ?? ''}</svg>`;
// 按钮上的图标同计算器那排下拉：选中的那种设备、物流设施的游戏图标；不配电、不增产用那样东西的图标去色调淡（同计算器的「不喷增产剂」）；
// 普通物流（不接物流站，传送带连）用四向分流器（传送带物流最有代表性的建筑，传送带、分拣器那两个下拉已经用了它们自己的图标；12/10 用户要一个游戏图标）；
// 还没有游戏图标（没有 icons/ 目录）时用线条图标
const PILL_ITEM = { power: { tesla: 2201, substation: 2212 }, logistics: { '': 2020, station: 2104, ils: 2104, pls: 2103 }, belt: { 1: 2001, 2: 2002, 3: 2003 }, spray: { 1: 1141, 2: 1142, 3: 1143 } };
const PILL_OFF = { power: 2201, spray: 1141 }; // 不配电：电力感应塔；不增产：增产剂 Mk.I
function pillIconOf(name, value) {
  const off = PILL_ITEM[name] && !(value in PILL_ITEM[name]) ? PILL_OFF[name] : undefined;
  const id = off ?? (PILL_ITEM[name] ? PILL_ITEM[name][value] : Number(value));
  const it = id && byId.get(id);
  if (!it || !(iconMode || window.DSPHC?.icon?.(it))) return pillIcon(name);
  return off ? `<span class="pill-off">${pic(it)}</span>` : pic(it);
}
const legendOf = (field) => field.querySelector('legend').firstChild.textContent.trim(); // 图例后面可能跟着 beta 标
const pillText = (radio) => radio.nextElementSibling.dataset.pill || radio.nextElementSibling.textContent;
// 带二级菜单的项：「分拣器」的集装分拣器挂「集装分拣器改良」等级（pilertech），「物流方式」的物流站挂「运输站集装物流」等级（pile），
// 「研究站」两种都挂「垂直建造」最多叠几层（labstack），「喷增产剂」三个等级都挂「怎么喷」（sprayway，按钮上的字跟着写喷法，见 syncPills）。
// 等级也是左栏里藏着的一组单选，二级菜单照它生成（藏着的「不用」不列），最上面一行是那组的图例；选一级 = 勾上那一项 + 记下这一级，按钮上的字不变
const PILL_SUBS = {
  sorter: [{ values: ['2014'], option: 'pilertech' }],
  logistics: [{ values: ['ils', 'pls'], option: 'pile' }],
  lab: [{ values: ['2901', '2902'], option: 'labstack' }],
  spray: [{ values: ['1', '2', '3'], option: 'sprayway' }], // 「喷增产剂」三个等级都挂「怎么喷」（用户 12/21，同计算器）
};
const subOf = (name, value) => PILL_SUBS[name]?.find((sub) => sub.values.includes(value));
const subLevels = (option) => [...document.querySelectorAll(`input[name="${option}"][type="radio"]`)].filter((r) => !r.closest('label')?.hidden);
const PILL_ADDS = { logistics: { field: 'station', values: ['ils', 'pls'] } };
/**
 * 这排左边固定的「科技」：一档把供电、物流、传送带、分拣器、熔炉、制造台、化工厂、研究站、增产剂一起换掉（用户 2026/12/09 定的四档），
 * 连三项科技等级（用户：「照建议改」）：集装分拣器改良 pilertech（只管集装分拣器，各级只要蓝红黄三种矩阵，高两档给满 6 级）、
 * 运输站集装物流 pile（站出货叠几层，3 级、要宇宙矩阵：中科技未研究 = 1 层，高两档 3 级 = 4 层；低科技不用站，不动）、
 * 垂直建造 labstack（研究站叠几层：未研究 3、1 级 5、3 级 9、6 级 15）。
 * 物流写的是「物流方式」下拉的值（'' 普通物流，pls / ils 物流站）
 */
const TUNE_LEVELS = ['pilertech', 'pile', 'labstack'];
const TUNE_LOW = { power: 'tesla', logistics: '', belt: '1', sorter: '2012', smelter: '2302', assembler: '2303', chemical: '2309', lab: '2901', spray: '0', pilertech: '0', labstack: '3' };
const TUNE_HIGH = { power: 'substation', logistics: 'ils', belt: '3', sorter: '2014', smelter: '2315', assembler: '2305', chemical: '2317', lab: '2901', spray: '0', pilertech: '6', pile: '4', labstack: '9' };
const TUNES = [
  { key: 'low', label: '低科技', note: '普通传送带、Mk.I 制造台', set: TUNE_LOW },
  { key: 'mid', label: '中科技', note: '高速传送带、Mk.II 制造台', set: { ...TUNE_LOW, logistics: 'pls', belt: '2', sorter: '2013', assembler: '2304', pile: '1', labstack: '5' } },
  { key: 'high', label: '高科技', note: '极速传送带、Mk.III 制造台', set: TUNE_HIGH },
  { key: 'darkfog', label: '高科技（黑雾）', note: '负熵熔炉、重组式制造台', set: { ...TUNE_HIGH, smelter: '2319', assembler: '2318', lab: '2902', labstack: '15' } },
];
/** 现在的设置正好是哪一档；都不是给 undefined */
const tuneNow = () => TUNES.find((t) => Object.entries(t.set).every(([name, v]) => pillCurrent(name)?.value === v));
// 下拉里只勾最近点的那档（打开页面时照读到的设置认一档，见文件末尾）；之后自己在下拉里换过哪一项就清掉、不打勾，别的页面改了科技、对不上了也不勾
let tunePicked = null;
/** 选了一档：先把科技等级勾上，再各类照下拉里点了那项一样换（等级不再调到最高；发 change，存设置、全站科技选项跟着走） */
function applyTune(key) {
  const t = TUNES.find((x) => x.key === key);
  if (!t) return;
  for (const name of TUNE_LEVELS) {
    const radio = name in t.set && document.querySelector(`input[name="${name}"][value="${t.set[name]}"]`);
    if (radio && !radio.checked) {
      radio.checked = true;
      radio.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }
  for (const [name, v] of Object.entries(t.set)) {
    const wrap = document.querySelector(`.pill-wrap[data-option="${name}"]`);
    if (wrap && pillCurrent(name)?.value !== v) pickPill(wrap, v, true);
  }
  state.autoSorter = key === 'low';
  saveSettings();
  tunePicked = key;
  syncOptionSelects();
}
/** 写在一项右边的小字（同量产计算器顶栏：传送带每分钟运多少、工厂速度几倍、二级菜单里这级提升了什么） */
const pillNote = (el) => (el.nextElementSibling.dataset.note ? `<span class="pill-note">${esc(el.nextElementSibling.dataset.note)}</span>` : '');
/** 下拉菜单里的一项；挂着二级菜单的再加右边的 ▸（能点，触屏靠它开关）和二级菜单 */
function pillItem(name, el) {
  const item = (attrs = '') => `<button type="button" role="menuitemradio" tabindex="-1" data-value="${esc(el.value)}"${attrs}>${esc(pillText(el))}${pillNote(el)}</button>`;
  // 下拉里的分组小标题（data-pill-group）：写在藏着的单选上（不进 data-value，不影响键盘导航）
  const group = el.dataset.pillGroup ? `<div class="pill-group" role="presentation">${esc(el.dataset.pillGroup)}</div>` : '';
  const sub = subOf(name, el.value);
  const field = sub && document.querySelector(`.seg[data-name="${sub.option}"]`);
  if (!field) return group + item();
  const head = legendOf(field);
  const levels = subLevels(sub.option).map((r) => `<button type="button" role="menuitemradio" tabindex="-1" data-sub-value="${esc(r.value)}">${esc(pillText(r))}${pillNote(r)}</button>`).join('');
  return `${group}<div class="pill-sub" data-sub="${sub.option}" data-item="${esc(el.value)}">${item(' aria-haspopup="menu" aria-expanded="false"')}<button type="button" class="pill-sub-toggle" tabindex="-1" aria-hidden="true">▸</button><div class="pill-submenu" role="menu" aria-label="${esc(head)}"><div class="pill-sub-head" role="presentation">${esc(head)}</div>${levels}</div></div>`;
}
/** 下拉菜单往右最多到哪：窗口右边留 8px，也不超过这排的右边（这排横向裁掉，超出去的看不见） */
const barRight = () => Math.min(document.documentElement.clientWidth - 8, $('tech-line').getBoundingClientRect().right);
/** 开 / 关顶上那排下拉（页头右上角的「科技选项」，记在设置里，下次打开照旧） */
function showBar(on) {
  state.barOff = !on;
  $('tech-line').hidden = !on;
  $('bar-btn').setAttribute('aria-pressed', String(on));
  $('tech-line').closest('.stage').classList.toggle('bar-off', !on);
}
$('bar-btn').addEventListener('click', () => {
  showBar(state.barOff);
  saveSettings();
});
/** 鼠标、焦点进出一个下拉时的收放（这排的下拉和「科技」都挂） */
function wirePill(wrap) {
  // 鼠标、焦点从外面进来：又可以弹出了；焦点离开就收起
  wrap.addEventListener('pointerenter', () => pillReady(wrap));
  wrap.addEventListener('focusin', (e) => !wrap.contains(e.relatedTarget) && pillReady(wrap));
  wrap.addEventListener('focusout', (e) => !wrap.contains(e.relatedTarget) && closePill(wrap, false));
}
function initPills() {
  const bar = $('tech-line'); // 点、键盘都挂在整行上：左边的「科技」和能横着滑的那排（#toolbar）
  const tune = document.createElement('div');
  tune.className = 'pill-wrap tune-pill';
  tune.dataset.option = 'tune';
  tune.innerHTML = `<button type="button" class="pill" aria-haspopup="menu" aria-expanded="false" title="一键调整设备和物流" aria-label="一键调整设备和物流"><span class="pill-ico" aria-hidden="true">${TUNE_ICON}</span><span class="pill-text">科技</span></button><div class="pill-menu" role="menu" aria-label="一键调整设备和物流">${TUNES.map((t) => `<button type="button" role="menuitemradio" tabindex="-1" data-value="${t.key}">${esc(t.label)}<span class="pill-note">${esc(t.note)}</span></button>`).join('')}</div>`;
  wirePill(tune);
  $('tune').append(tune);
  for (const name of PILL_NAMES) {
    const field = document.querySelector(`.seg[data-name="${name}"]`);
    if (!field) continue;
    field.hidden = true;
    const wrap = document.createElement('div');
    wrap.className = 'pill-wrap';
    wrap.dataset.option = name;
    wrap.dataset.label = legendOf(field);
    const add = PILL_ADDS[name];
    const radios = [
      ...[...field.querySelectorAll('input[type="radio"]')].filter((el) => !el.hasAttribute('data-pill-skip')),
      ...(add ? [...document.querySelectorAll(`input[name="${add.field}"][type="radio"]`)].filter((el) => add.values.includes(el.value)) : []),
    ];
    wrap.innerHTML = `<button type="button" class="pill" aria-haspopup="menu" aria-expanded="false"><span class="pill-ico" aria-hidden="true"></span><span class="pill-text"></span></button><div class="pill-menu" role="menu" aria-label="${esc(wrap.dataset.label)}">${radios.map((el) => pillItem(name, el)).join('')}</div>`;
    if (name === 'sorter') {
      wrap.querySelector('.pill').insertAdjacentHTML('beforeend', '<span class="sorter-auto-tag" hidden>自动</span>');
      wrap.querySelector('.pill-menu').insertAdjacentHTML('beforeend',
        '<div class="sorter-rule" role="separator"></div><button type="button" role="menuitemcheckbox" tabindex="-1" data-auto-sorter>' +
        '自动使用低一级分拣器</button>');
    }
    wirePill(wrap);
    // 鼠标挪到菜单里别的项、离开整个下拉（没点开时）：点 ▸ 开着的二级菜单收起
    wrap.addEventListener('pointerover', (e) => e.pointerType === 'mouse' && e.target.closest('[data-value], [data-auto-sorter]') && wrap.querySelectorAll('.pill-sub.open').forEach((s) => !s.contains(e.target) && closeSub(s, false)));
    wrap.addEventListener('pointerleave', (e) => e.pointerType === 'mouse' && !wrap.classList.contains('open') && wrap.querySelectorAll('.pill-sub.open').forEach((s) => closeSub(s, false)));
    wrap.querySelectorAll('.pill-sub').forEach((s) => s.addEventListener('pointerenter', () => subReady(s)));
    bar.querySelector('.bar-row').append(wrap);
  }
  initBarScroll($('toolbar'));
  bar.addEventListener('click', (e) => {
    const wrap = e.target.closest('.pill-wrap');
    const level = e.target.closest('[data-sub-value]');
    const toggle = e.target.closest('.pill-sub-toggle');
    const item = e.target.closest('[data-value]');
    if (e.target.closest('[data-auto-sorter]')) {
      state.autoSorter = !autoSorterOn();
      saveSettings();
    } else if (level) pickSub(wrap, level.closest('.pill-sub'), level.dataset.subValue);
    else if (toggle) toggle.parentElement.classList.contains('open') ? closeSub(toggle.parentElement, false) : openSub(toggle.parentElement, false);
    else if (item) pickPill(wrap, item.dataset.value);
    else if (e.target.closest('.pill')) wrap.classList.contains('open') ? closePill(wrap, true) : openPill(wrap, false);
  });
  bar.addEventListener('mousedown', (e) => e.target.closest('.pill-sub-toggle') && e.preventDefault()); // 点 ▸ 不抢焦点（焦点还在原处，键盘接着用）
  // 键盘：按钮上回车、空格、上下键展开，左右键换到相邻的按钮；菜单里上下键挪、回车或空格选、Esc 收起；
  // 挂着二级菜单的项上按右键展开、焦点到当前那级，二级菜单里上下键挪、回车或空格选，左键或 Esc 回到那一项
  bar.addEventListener('keydown', (e) => {
    const wrap = e.target.closest('.pill-wrap');
    if (!wrap) return;
    if (e.target.matches('[data-sub-value]')) {
      const sub = e.target.closest('.pill-sub');
      const levels = [...sub.querySelectorAll('[data-sub-value]')];
      const j = levels.indexOf(e.target);
      const n = levels.length;
      if (e.key === 'ArrowLeft' || e.key === 'Escape') {
        e.preventDefault();
        closeSub(sub, true);
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        pickSub(wrap, sub, e.target.dataset.subValue);
      } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
        e.preventDefault();
        levels[e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : (j + (e.key === 'ArrowUp' ? n - 1 : 1)) % n].focus();
      }
      return;
    }
    const items = [...wrap.querySelectorAll('[data-value], [data-auto-sorter]:not(:disabled)')];
    const i = items.indexOf(e.target);
    if (e.key === 'Escape') {
      e.preventDefault();
      closePill(wrap, true);
    } else if (i < 0 && ['Enter', ' ', 'ArrowDown', 'ArrowUp'].includes(e.key)) {
      e.preventDefault();
      openPill(wrap, true);
    } else if (i < 0 && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      const pills = [...bar.querySelectorAll('.pill')];
      const k = pills.indexOf(e.target);
      if (k >= 0) pills[(k + (e.key === 'ArrowLeft' ? pills.length - 1 : 1)) % pills.length].focus();
    } else if (i >= 0 && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      if (e.target.matches('[data-auto-sorter]')) e.target.click();
      else pickPill(wrap, e.target.dataset.value);
    } else if (i >= 0 && e.key === 'ArrowRight' && e.target.parentElement.classList.contains('pill-sub')) {
      e.preventDefault();
      openSub(e.target.parentElement, true);
    } else if (i >= 0 && ['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
      e.preventDefault();
      const n = items.length;
      items[e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : (i + (e.key === 'ArrowUp' ? n - 1 : 1)) % n].focus();
    }
  });
  bar.addEventListener('keyup', (e) => e.key === ' ' && e.preventDefault()); // 空格按下时已经处理过，松开时别让浏览器再点一下
  // 点到别处就收起点开的菜单（触屏上靠这个）
  document.addEventListener('pointerdown', (e) => bar.querySelectorAll('.pill-wrap.open').forEach((w) => !w.contains(e.target) && closePill(w, false)));
}
/** 一个菜单里各项右边的说明（90/分、带上叠 2 层……）一样宽，左边对齐成一列（菜单要先显示出来才量得到；翻成英文后宽度会变，每次弹出前量） */
function alignNotes(menu) {
  const notes = [...menu.children].map((c) => (c.matches('.pill-sub') ? c.querySelector('[data-value]') : c).querySelector?.(':scope > .pill-note')).filter(Boolean);
  notes.forEach((n) => (n.style.minWidth = ''));
  const w = Math.max(0, ...notes.map((n) => n.getBoundingClientRect().width));
  notes.forEach((n) => (n.style.minWidth = `${Math.ceil(w)}px`));
}
/** 鼠标、焦点刚进来：去掉「先别弹出」，别的点开的收起；菜单往右放不下就靠右展开 */
function pillReady(wrap) {
  wrap.classList.remove('shut');
  document.querySelectorAll('.pill-wrap.open').forEach((w) => w !== wrap && closePill(w, false));
  const menu = wrap.querySelector('.pill-menu');
  menu.style.display = 'block'; // 量一下菜单多宽
  alignNotes(menu);
  wrap.classList.toggle('flip', wrap.getBoundingClientRect().left + menu.offsetWidth > barRight());
  menu.style.display = '';
}
/** 点开（触屏、键盘）；focusItem：焦点挪到当前选的那项 */
function openPill(wrap, focusItem) {
  pillReady(wrap);
  wrap.classList.add('open');
  wrap.querySelector('.pill').setAttribute('aria-expanded', 'true');
  if (focusItem) (wrap.querySelector('[data-value][aria-checked="true"]') || wrap.querySelector('[data-value]')).focus();
}
/** 收起；shut：选了一项、按了 Esc、再点一下按钮，鼠标和焦点再进来之前悬停、聚焦都不弹出 */
function closePill(wrap, shut) {
  wrap.querySelectorAll('.pill-sub.open').forEach((s) => closeSub(s, false));
  wrap.classList.remove('open');
  wrap.querySelector('.pill').setAttribute('aria-expanded', 'false');
  if (!shut) return;
  if (wrap.contains(document.activeElement)) wrap.querySelector('.pill').focus({ preventScroll: true }); // 焦点在菜单里（键盘）就回到按钮上
  wrap.classList.add('shut');
}
/** 选了一项：勾上藏着的单选、发 change（各处原有的处理照常跑），按钮上的字跟着换 */
function pickPill(wrap, value, keepLevel = false) {
  closePill(wrap, true);
  if (wrap.dataset.option === 'tune') return applyTune(value);
  tunePicked = null;
  const add = PILL_ADDS[wrap.dataset.option];
  const name = add?.values.includes(value) ? add.field : wrap.dataset.option;
  const radio = document.querySelector(`input[name="${name}"][value="${value}"]`);
  if (radio && !radio.checked) {
    // 新选上挂着二级菜单的那几项（集装分拣器、物流站、研究站）：等级先调到最高；从二级菜单点的照点的那级。
    // 增产剂的二级菜单是喷法、不分高低：换等级时喷法照旧
    const sub = subOf(wrap.dataset.option, value);
    if (!keepLevel && sub && sub.option !== 'sprayway') {
      const levels = subLevels(sub.option);
      const top = levels[levels.length - 1];
      if (!top.checked) {
        top.checked = true;
        top.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }
    radio.checked = true;
    radio.dispatchEvent(new Event('change', { bubbles: true }));
  }
  syncOptionSelects();
}
/** 鼠标进了挂着二级菜单的那一项、要展开时：二级菜单往右放不下就往左（量法同 pillReady）；记下二级菜单比那一行往下多出多少（斜着挪的三角，模板的 .pill-sub::after） */
function subReady(sub) {
  const menu = sub.querySelector('.pill-submenu');
  menu.style.display = 'block'; // 量一下二级菜单多宽、多高
  alignNotes(menu);
  sub.classList.toggle('flip', sub.getBoundingClientRect().right + menu.offsetWidth > barRight());
  sub.style.setProperty('--sub-drop', `${Math.max(0, menu.offsetTop + menu.offsetHeight - sub.offsetHeight)}px`);
  menu.style.display = '';
}
/** 展开二级菜单（点 ▸、键盘右键）：同一个下拉里别的收起；focusItem：焦点挪到当前那级 */
function openSub(sub, focusItem) {
  sub.parentElement.querySelectorAll('.pill-sub.open').forEach((s) => s !== sub && closeSub(s, false));
  subReady(sub);
  sub.classList.add('open');
  sub.querySelector('[data-value]').setAttribute('aria-expanded', 'true');
  if (focusItem) (sub.querySelector('[data-sub-value][aria-checked="true"]') || sub.querySelector('[data-sub-value]')).focus();
}
/** 收起二级菜单；focusItem：焦点回到挂着它的那一项（键盘左键、Esc） */
function closeSub(sub, focusItem) {
  sub.classList.remove('open');
  sub.querySelector('[data-value]').setAttribute('aria-expanded', 'false');
  if (focusItem) sub.querySelector('[data-value]').focus();
}
/** 二级菜单里选了一级：勾上藏着的等级单选、发 change，再照 pickPill 选上挂着它的那一项（集装分拣器 / 物流站 / 研究站） */
function pickSub(wrap, sub, value) {
  const radio = document.querySelector(`input[name="${sub.dataset.sub}"][value="${value}"]`);
  if (radio && !radio.checked) {
    radio.checked = true;
    radio.dispatchEvent(new Event('change', { bubbles: true }));
  }
  pickPill(wrap, sub.querySelector('[data-value]').dataset.value, true);
}
/** 物流方式：传送带 / 物流站，由「物流站」（藏着的单选，一律放进空地）推出来；选了就把它改过去 */
const logisticsOf = () => (document.querySelector('input[name="station"]:checked')?.value ? 'station' : '');
function setRadio(name, value) {
  const el = document.querySelector(`input[name="${name}"][value="${value}"]`);
  if (el) el.checked = true;
}
function syncLogistics() {
  setRadio('logistics', logisticsOf());
  syncOptionSelects();
}
document.querySelectorAll('input[name="logistics"]').forEach((el) => el.addEventListener('change', () => {
  setRadio('station', el.value === 'station' ? (state.stationPick || 'ils') : '');
  syncOptionSelects();
  readOptions();
  saveSettings();
  togglePile();
}));
document.querySelectorAll('input[name="station"]').forEach((el) => el.addEventListener('change', () => {
  if (el.value) state.stationPick = el.value;
  readOptions();
  syncLogistics();
  saveSettings();
}));

// 「建设纬度」：选一档（用户 2026/12/05：「现在只能选一个纬度地区」，跨线蓝图先不做），存成一档的数组。
// 以前存的连着几档的照最北那档（以前也是按最北那档排的）
// 「建设纬度」两档（用户 12/05 晚：「改为赤道和高纬度吧,跟以前一样」）：赤道、高纬度（值 high，南北纬 64.8° 以内）；以前存的中纬、极地也按高纬度
const OLD_LAT = ['mid', 'high', 'polar'];
function latOf(v) {
  const ks = Array.isArray(v) ? v : typeof v === 'string' ? v.split(',') : [];
  return ks.some((k) => OLD_LAT.includes(k)) ? ['high'] : ks.includes('equator') ? ['equator'] : [...DEFAULTS.lat];
}
function showLat() {
  document.querySelectorAll('input[name="lat"]').forEach((el) => (el.checked = state.lat.includes(el.value)));
}
document.querySelectorAll('input[name="lat"]').forEach((el) => el.addEventListener('change', () => {
  if (!el.checked) return;
  state.lat = [el.value];
  showLat();
  saveSettings();
}));

function initOptionSelects() {
  document.querySelectorAll('.seg[data-name]').forEach((field) => {
    const name = field.dataset.name;
    const options = [...field.querySelectorAll('input[type="radio"]')];
    if (!options.length || name === 'lat') return; // 「建设纬度」有自己的处理（latOf、showLat）
    options.forEach((radio) => radio.addEventListener('change', () => {
      if (name === 'sprayway') state.wayPicked = true; // 自己在「怎么喷」里点过：以后打开照它（loadSettings）
      readOptions();
      saveSettings();
      if (TECH_NAMES.includes(name)) writeTech({ [name]: techValue(name) }); // 科技选项：别的页面跟着换
    }));
  });
}
// 没存过开关的旧设置仍按原有的低科技判断。手选普通分拣器时保留开关偏好。
function autoSorterOn() {
  return state.autoSorter ?? economyOf(state);
}
function canAutoSort() {
  if (state.sorter === '2011') return false;
  return consumeMode() ? state.targets.some((t) => launchMode(t) && [2204, 2210, 2211, 2311, 2312].includes(t.id)) : state.layout === 'line';
}
function syncAutoSorter() {
  const wrap = document.querySelector('.pill-wrap[data-option="sorter"]');
  if (!wrap) return;
  const option = wrap.querySelector('[data-auto-sorter]');
  option.disabled = !canAutoSort();
  const on = !option.disabled && autoSorterOn();
  option.setAttribute('aria-checked', String(on));
  wrap.querySelector('.sorter-auto-tag').hidden = !on;
  const pill = wrap.querySelector('.pill');
  pill.setAttribute('aria-label', wrap.dataset.label + '：' + wrap.querySelector('.pill-text').textContent + (on ? ' · 自动' : ''));
}
function syncOptionSelects() {
  syncPills();
}
function pillCurrent(name) {
  const cur = document.querySelector(`input[name="${name}"]:checked`);
  return name === 'logistics' && cur?.value === 'station' ? document.querySelector('input[name="station"]:checked') ?? cur : cur;
}
/** 图纸上方那排按钮：写当前选的，菜单里勾上当前那项 */
function syncPills() {
  const tune = tunePicked && tuneNow()?.key === tunePicked ? tunePicked : null;
  document.querySelectorAll('.tune-pill [data-value]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.value === tune)));
  document.querySelectorAll('.pill-wrap:not(.tune-pill)').forEach((wrap) => {
    const cur = pillCurrent(wrap.dataset.option);
    const pill = wrap.querySelector('.pill');
    const text = wrap.querySelector('.pill-text');
    const way = wrap.dataset.option === 'spray' && Number(cur?.value) > 0 ? document.querySelector('input[name="sprayway"]:checked') : null;
    text.textContent = cur ? (way ? `${pillText(cur)} ${way.nextElementSibling.dataset.face || pillText(way)}` : pillText(cur)) : ''; // 增产剂写「Mk.III 设备最少」（同计算器顶栏）
    wrap.querySelector('.pill-ico').innerHTML = pillIconOf(wrap.dataset.option, cur?.value);
    pill.setAttribute('aria-label', `${wrap.dataset.label}：${text.textContent}`);
    wrap.querySelectorAll('[data-value]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.value === cur?.value)));
    wrap.querySelectorAll('.pill-sub').forEach((sub) => {
      const level = document.querySelector(`input[name="${sub.dataset.sub}"]:checked`)?.value;
      sub.querySelectorAll('[data-sub-value]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.subValue === level)));
    });
  });
  syncAutoSorter();
}

// ---------- 物品面板（弹窗） ----------
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
// 物品图示：默认是自绘线条图形；icons/ 目录里有对应 png 时用图片。lazy：看得见了才去取（物品面板那一百多格，弹窗没开时不取）
function pic(x, lazy = false) {
  const late = lazy ? ' loading="lazy"' : '';
  const c = x.icon !== undefined ? x : catalog.find((y) => y.name === x.name) || x;
  // 图片缺失时删掉 img，后面紧跟的线条图形就会显示出来
  const src = window.DSPHC?.icon?.(c); // 嵌在别的网页里时由那边给图标（见下面的 dsphc-icons）
  if (src) return `<img class="gl pic" src="${esc(src)}" alt=""${late} onerror="this.remove()">${glyphSvg(x)}`;
  if (iconMode && c.icon) return `<img class="gl pic" src="${ICONS}${esc(c.icon)}.png" alt=""${late} onerror="this.remove()">${glyphSvg(x)}`;
  return glyphSvg(x);
}
/** 图纸上进出口旁边的物品图标（drawing.js 的 icon）：图片和物品面板同一个来源，没有图片就用线条图形；以 (0, 0) 为中心、0.8 格见方 */
function drawIcon(itemId) {
  const it = byId.get(Number(itemId));
  if (!it) return null;
  const src = window.DSPHC?.icon?.(it) || (iconMode && it.icon ? `${ICONS}${it.icon}.png` : '');
  if (src) return `<image href="${esc(src)}" x="-0.4" y="-0.4" width="0.8" height="0.8"/>`;
  const { id, fill } = glyphOf(it);
  return `<svg x="-0.4" y="-0.4" width="0.8" height="0.8" viewBox="0 0 24 24"><use href="#g-${id}" style="--fill:${fill}" stroke="${FINE}" stroke-width="1.5" fill="none" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
}
// 物品面板可能在计算代码到达前打开。这时即便标了 lazy，浏览器也会下载上百张可见的图。
// 先显示名称和线条图标。只推迟本站的 PNG，嵌入页仍使用宿主提供的图片。
function tileInner(it) {
  const name = `<span class="nm">${esc(it.name)}</span>`;
  if (!iconMode || !it.icon) return pic(it, true) + name;
  const attr = WORKER_SRC ? 'src' : 'data-tile-src';
  return `<img class="gl" loading="lazy" ${attr}="${ICONS}${esc(it.icon)}.png" alt="" onload="this.classList.add('pic')" onerror="this.remove()">${glyphSvg(it)}${name}`;
}
// 只补当前页还在用的图片，不重建按钮，保留搜索、焦点和滚动位置。
whenCode(() => {
  for (const img of $('slots').querySelectorAll('img[data-tile-src]')) {
    img.src = img.dataset.tileSrc;
    delete img.dataset.tileSrc;
  }
});
// 英文模式下，蓝图自带的名字和说明也换成英文（建筑数据不动），贴进游戏的蓝图库里看得懂；中文模式原样
const outBlueprint = (str) => {
  const tr = window.dsphcTr;
  const label = tr && blueprintLabel(str);
  if (!label) return str;
  const title = tr(label.shortDesc).replace(/([A-Za-z.)])(\d)/g, '$1 $2').replace(/\s*\+\s*/g, ' + '); // 「引力矩阵60」这种名字和数连着写的，英文里隔开
  return relabelBlueprint(str, { shortDesc: title, desc: tr(label.desc) });
};
// 搜物品：英文模式下也对英文名（不分大小写）
const nameHas = (name, q) => name.includes(q) || (!!window.dsphcTr && window.dsphcTr(name).toLowerCase().includes(q.toLowerCase()));
/**
 * 「消耗」页（第 3 页）：格子照建筑页摆，能点的是电磁轨道弹射器、垂直发射井、射线接收站、太阳能板、能量枢纽（各自的阵列，LAUNCH_RECIPE）和分馏塔：
 * 分馏塔那格的目标是重氢、配方走分馏塔阵列（FRAC_RECIPE，同外部供应弹窗里重氢那张新配方卡）
 */
const CONSUME = [2311, 2312, 2208, 2205, 2209, 2314, 2204, 2211, 2210, 2203, 2206, 2202, 2901, 3001, 3002, 3003, 3004, 3005];
/** 消耗页灰掉、另写原因的几格：轨道采集器（气态巨星上游戏不能用蓝图，game-rules 第 64 条，2026/12/11 用户实测） */
const CONSUME_NO = { 2105: '气态巨星上游戏不能用蓝图' };
const FRAC_TILE = 2314;
/** 目标是重氢、走分馏塔阵列（消耗页分馏塔那格选的，或外部供应弹窗里开了重氢那张卡） */
const fracMode = (t) => t.id === 1121 && Number(state.recipes?.[1121]) === FRAC_RECIPE;
/** 消耗页能点的几格的提示 */
const CONSUME_TIP = {
  2311: (name) => `${name}：弹射器阵列，每分钟弹射多少太阳帆`,
  2312: (name) => `${name}：发射井阵列，每分钟发射多少小型运载火箭`,
  2208: (name) => `${name}：射线接收站阵列，每分钟收多少临界光子`,
  2205: (name) => `${name}：太阳能环，要多少 MW（绕赤道一整圈）`,
  2209: (name) => `${name}：能量枢纽阵列，要多少 MW（放电）`,
  2314: (name) => `${name}：分馏塔阵列，每分钟出多少重氢`,
  2204: (name) => `${name}：火力发电厂阵列，要多少 MW（满负荷），左栏选燃料`,
  2211: (name) => `${name}：微型聚变发电站阵列，要多少 MW（满负荷），烧氘核燃料棒`,
  2210: (name) => `${name}：人造恒星阵列，要多少 MW（满负荷），左栏选燃料`,
  2203: (name) => `${name}：风电阵列，要多少 MW，左栏填星球的风能利用率`,
  2206: (name) => `${name}：蓄电器阵列，用来储电`,
  2202: (name) => `${name}：无线输电塔阵列，给机甲充电`,
  2105: (name) => `${name}：气态巨星赤道一整圈`,
  2901: (name) => `${name}：研究站密排一层，拆了重贴出沙土`,
  3001: (name) => `${name}：炮阵，左栏选弹药`,
  3002: (name) => `${name}：炮阵，只吃电`,
  3003: (name) => `${name}：炮阵，左栏选弹药`,
  3004: (name) => `${name}：炮阵，左栏选弹药`,
  3005: (name) => `${name}：炮阵，左栏选弹药`,
};
const CONSUME_OFF = '消耗页只能点亮着的几格';
function renderCatalog() {
  const consume = state.page === 3;
  const items = catalog.filter((x) => !x.hidden && x.page === (consume ? 2 : state.page));
  if (!items.length) {
    $('slots').innerHTML = '<p class="hint">物品列表加载中…</p>';
    return;
  }
  const rows = Math.max(...items.map((x) => x.row));
  const at = new Map(items.map((x) => [`${x.row},${x.col}`, x]));
  const q = $('find').value.trim();
  const html = [];
  for (let r = 1; r <= rows; r++) {
    for (let c = 1; c <= 14; c++) {
      const it = at.get(`${r},${c}`);
      if (!it) {
        html.push('<div class="slot" aria-hidden="true"></div>');
        continue;
      }
      const off = consume ? !CONSUME.includes(it.id) : it.status !== 'ok' && it.status !== 'partial';
      const target = state.targets.some((t) => (consume && it.id === FRAC_TILE ? fracMode(t) : t.id === it.id && (!consume || launchMode(t))));
      const cls = ['tile', consume ? 'st-ok' : `st-${it.status}`, target ? 'is-target' : '', off ? 'is-off' : '', q ? (nameHas(it.name, q) ? 'is-hit' : 'is-dim') : ''].join(' ');
      const tip = consume ? (off ? `${it.name}：${CONSUME_NO[it.id] ?? CONSUME_OFF}` : CONSUME_TIP[it.id](it.name)) : `${it.name}：${STATUS_TEXT[it.status]}`;
      html.push(
        `<button type="button" class="${cls}" style="--cat:${CAT_COLOR[it.type] || '#9aa5b1'}" data-id="${it.id}" title="${esc(tip)}" aria-label="${esc(tip)}"${off ? ' aria-disabled="true"' : ''}>${tileInner(it)}</button>`,
      );
    }
  }
  $('slots').innerHTML = html.join('');
}
$('slots').addEventListener('click', (e) => {
  const t = e.target.closest('.tile');
  if (!t) return;
  const it = byId.get(Number(t.dataset.id));
  const consume = state.page === 3;
  if (consume && !CONSUME.includes(it.id)) {
    $('pick-msg').textContent = `${it.name}：${CONSUME_NO[it.id] ?? CONSUME_OFF}。`;
    return;
  }
  if (!consume && it.status !== 'ok' && it.status !== 'partial') {
    $('pick-msg').textContent = `${it.name}：${STATUS_TEXT[it.status]}。`;
    return;
  }
  $('pick-msg').textContent = '';
  $('suggest').hidden = true;
  readOptions();
  const id = consume && it.id === FRAC_TILE ? 1121 : it.id; // 消耗页的分馏塔：目标是重氢
  const dup = state.targets.findIndex((t) => t.id === id);
  let changed = false;
  if (pickMode.add) {
    if (dup < 0) {
      state.targets.push({ id, rate: 60 });
      changed = true;
    }
  } else if (dup < 0) {
    const t = state.targets[pickMode.index];
    t.id = id;
    t.cols = t.rows = null; // 排法是上一种建筑的
    if (consume && COUNT_DEFAULT[id]) t.rate = COUNT_DEFAULT[id]; // 填台数的阵列：上一种的 MW、每分钟数对它没意义
    changed = true;
    // 只有一个目标时换目标，外部供应从头来
    if (state.targets.length === 1) state.ext = new Set();
  }
  // 消耗页选的电磁轨道弹射器、垂直发射井走发射阵列（新配方卡同一个开关）；建筑页选的是做这种建筑，关掉
  if (LAUNCH_RECIPE[it.id]) {
    // 燃料发电阵列：已经选着这种建筑的某种燃料就留着
    if (consume) { if (!launchMode({ id: it.id })) state.recipes[it.id] = LAUNCH_RECIPE[it.id]; }
    else if (launchMode({ id: it.id })) delete state.recipes[it.id];
  }
  if (consume && it.id === FRAC_TILE) state.recipes[1121] = FRAC_RECIPE;
  if (consume || towerMode()) {
    // 消耗页的阵列只吃外面来的料（太阳帆、火箭、透镜、满的蓄电器，太阳能环什么都不吃）、一塔一物的原料全从站里来，没有中间产物要挑，不开外部供应的弹窗
    saveSettings();
    renderSpec();
    $('pick-dialog').close();
    setStatus('');
    requestChain();
    return;
  }
  if (changed) autoSuggest = true; // 新目标：先按建议把需要原油精炼厂等的中间产物设为外部供应
  saveSettings();
  renderSpec();
  $('pick-dialog').close();
  setStatus('');
  openExt();
});
document.querySelectorAll('[data-page]').forEach((b) =>
  b.addEventListener('click', () => {
    state.page = Number(b.dataset.page);
    document.querySelectorAll('[data-page]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    saveSettings();
    renderCatalog();
  }),
);
$('find').addEventListener('input', renderCatalog);
function openPicker(mode) {
  pickMode = mode;
  // 换的是发射阵列那个目标：直接翻到消耗页
  const cur = mode.add ? null : state.targets[mode.index];
  if (cur && (launchMode(cur) || fracMode(cur))) {
    state.page = 3;
    document.querySelectorAll('[data-page]').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.page === '3')));
  }
  $('pick-title').textContent = mode.add ? '添加目标产物' : '更换目标产物';
  $('pick-msg').textContent = '';
  renderCatalog();
  $('pick-dialog').showModal();
  $('find').focus();
}
$('goal-add').addEventListener('click', () => openPicker({ add: true }));
$('goals').addEventListener('click', (e) => {
  const pick = e.target.closest('.target-btn[data-i]');
  if (pick) return openPicker({ index: Number(pick.dataset.i) });
  // 目标卡上没有按钮、输入框的地方也当点了目标：整张卡都能换（用户 12/11）
  const card = e.target.closest('.goal');
  const cardBtn = card && !e.target.closest('button, input, label, a') && card.querySelector('.target-btn[data-i]');
  if (cardBtn) return openPicker({ index: Number(cardBtn.dataset.i) });
  const rm = e.target.closest('.rm[data-i]');
  if (rm && state.targets.length > 1) {
    readOptions();
    state.targets.splice(Number(rm.dataset.i), 1);
    saveSettings();
    renderSpec();
  }
});
$('goals').addEventListener('change', () => {
  readOptions();
  saveSettings();
});
$('goals').addEventListener('input', (e) => {
  if (e.target.dataset.belts || e.target.dataset.stations) return syncTowerRates();
  // 消耗页自己改了目标框：排法不再算数，清掉，按台数自动挑形状
  if (consumeMode() && e.target.dataset.i === '0') {
    state.targets[0].rate = Number(e.target.value);
    const t = useTarget();
    if (t) {
      t.cols = t.rows = null;
      syncGrid();
    }
    requestForecast();
  }
});
for (const id of ['grid-cols', 'grid-rows']) $(id).addEventListener('input', onGridInput);
const BELT_PER_MIN = { 1: 360, 2: 720, 3: 1800 };
/** 一塔一物 1 带每分钟多少个：传送带每分钟运的 × 站出货叠几层（同 src/tower/onetower.js 的 perBelt） */
const towerPerBelt = () => BELT_PER_MIN[document.querySelector('input[name="belt"]:checked')?.value] * (Number(document.querySelector('input[name="pile"]:checked')?.value) || 1);
/**
 * 一塔一物：目标输入框下面写要的几带折成每分钟多少；换传送带、站叠层时跟着变（每处改设置都经过 saveSettings）。
 * 满载模式：框里是几座，下面写一座满载的每分钟产量（后台算，fullRateOf）× 座数；还没算出来留空（占着一行，不跳），排不下写原因。
 * 输入框的单位跟排法、满载模式对不上（刚切换）就整个重画
 */
function syncTowerRates() {
  const want = towerMode() ? (fullMode() ? 'stations' : 'belts') : 'rate';
  const box = document.querySelector('#goals input[data-i]');
  if (box && (box.dataset.stations ? 'stations' : box.dataset.belts ? 'belts' : 'rate') !== want) return renderSpec();
  document.querySelectorAll('#goals .goal-rate').forEach((el) => {
    const input = document.querySelector(`#goals input[data-i="${el.dataset.i}"]`);
    const n = Number(input?.value);
    if (want !== 'stations') {
      el.classList.remove('wait');
      el.textContent = n > 0 ? `= ${fmt(n * towerPerBelt())}/分` : '';
      return;
    }
    const got = fullRateOf(state.targets[Number(el.dataset.i)]);
    el.classList.toggle('wait', !got);
    el.textContent = !got ? '' : got.error ? got.error : Number.isInteger(n) && n >= 1 ? `= ${fmt(got.rate * n)}/分` : '';
  });
}
/** 问一座满载的产量用的设置：同生成（buildParams），目标只留这一个、不带座数 */
function fullParams(t) {
  const p = buildParams();
  p.targets = [{ target: t.id, rate: 1 }];
  return p;
}
/** 这个目标一座满载每分钟出多少：算过的直接给（{ rate } 或 { error }），没算过的让后台算（回话了 syncTowerRates 再写），先给 null */
function fullRateOf(t) {
  if (!t || !catalog.length || !byId.get(t.id)) return null;
  const params = fullParams(t);
  const key = JSON.stringify(params);
  if (fullRates.has(key)) return fullRates.get(key);
  if (!fullAsked.has(key)) {
    fullAsked.add(key);
    send({ type: 'fullrate', key, params });
  }
  return null;
}
document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => b.closest('dialog').close()));

// ---------- 外部供应（弹窗） ----------
function requestChain() {
  if (!state.targets.every((t) => byId.get(t.id))) return;
  readOptions();
  // 参数同预告、生成（buildParams），只有目标的数不同：弹窗按每分钟产量算（一塔一物框里填的是几带、几座），产量还没填好时按 60 列出
  const params = { ...buildParams(), targets: state.targets.map((t) => ({ target: t.id, rate: t.rate > 0 ? t.rate : 60 })) };
  send({ type: 'chain', id: ++chainId, params });
}
function openExt() {
  extView.reset('<p class="hint">正在列出中间产物…</p>');
  if (!$('ext-dialog').open) $('ext-dialog').showModal();
  requestChain();
}
function onChain(d) {
  if (d.error) {
    autoSuggest = false;
    chainData = null;
    extView.reset(`<p class="hint">${esc(d.error)}</p>`);
    return;
  }
  if (autoSuggest) {
    autoSuggest = false;
    const add = d.suggested.filter((n) => !state.ext.has(n));
    if (add.length) {
      add.forEach((n) => state.ext.add(n));
      saveSettings();
      renderSpec();
      requestChain();
      return;
    }
  }
  // 带过来的方案把每个物品选的配方都带来了：和默认一样的、只有一种配方的去掉，只留真正换过的（不然都显示成「新配方」）
  if (handoff && !handoff.share && !handoff.pruned) { // 分享来的配方本来就只有换过的
    handoff.pruned = true;
    const choices = new Map(d.recipes.map((r) => [r.id, r]));
    for (const k of Object.keys(state.recipes)) if (!choices.has(Number(k)) || choices.get(Number(k)).def.id === state.recipes[k]) delete state.recipes[k];
    saveSettings();
    renderSpec();
  }
  chainData = d;
  renderExt();
  // 带过来的方案：外部供应按建议补齐后自动排一次
  if (handoff?.auto && !handoff.ran) {
    handoff.ran = true;
    $('spec').requestSubmit();
  }
}
// 弹窗的画布（依赖图、缩放、拖动、悬停说明）和右边一列卡的样子和量产计算器共用 ext-graph.js；那一列列哪些卡、点了怎么改，「按建议设置」是这一页自己的
const extView = createExtGraph({
  box: $('tiers'),
  foot: $('ext-foot'),
  title: $('ext-title'),
  fmt: (n) => fmt(n),
  icon: (u) => pic(u, true), // 弹窗没开时不取图标（开页就画好放着，原来一开页就下 30 多个，和后台代码抢带宽）
  // 点中间产物：设成 / 取消外部供应，后台重新列一遍（回来时 onChain 重画）
  onPick: (u) => {
    setExt(u.name, !extOn(u.name));
    $('suggest').hidden = true;
    saveSettings();
    renderSpec();
    requestChain();
  },
});
function renderExt() {
  const d = chainData;
  if (!d) return;
  $('ext-suggest').hidden = !d.suggested.some((n) => !state.ext.has(n));
  renderRecipes(d);
  extView.render(d);
}

// 画布右边一列：珍奇和原矿在前，一种一张卡，和画布里的卡一样大：左边图标、右边名字，下面一行小字「用于 物品」；只能整种开关。
//   珍奇矿物（光栅石、刺笋结晶…）：点一下，用这种矿的新配方全开（卡西米尔晶体、光子合并器都用光栅石，就一起开），全开着时全关；
//   有机晶体（有矿脉，当珍奇）、氢、重氢（气态巨星的轨道采集器）、硫酸（硫酸海）当原矿：点一下设成外部供应，再点改回在产线里做。
// 后面是不用珍奇的新配方（空间翘曲器（高级），重氢是目标时的重氢分馏），写配方名，图标是它特有的原料，下面一行配方
const RAW_LIKE = [1117, 1120, 1121, 1116]; // 有机晶体、氢、重氢、硫酸
const FRAC_RECIPE = 115; // 重氢分馏（分馏塔阵列），worker.js
// 发射阵列（消耗页），worker/launchers.js 的 LAUNCHERS：目标电磁轨道弹射器（垂直发射井）的每分钟产量当每分钟弹射的太阳帆（发射的火箭）
const LAUNCH_RECIPE = { 2311: 9311, 2312: 9312, 2208: 9313, 2205: 9314, 2209: 9315, 2204: 9316, 2211: 9321, 2210: 9322, 2203: 9324, 2206: 9325, 2202: 9326, 2105: 9327, 2901: 9328, 3002: 9329, 3001: 9330, 3003: 9333, 3004: 9336, 3005: 9338 };
/** 燃料发电阵列每种燃料一个配方（第一个是默认，同 worker/launchers.js 的 FUEL_RECIPES）：配方 ID → 燃料名，左栏「燃料」列这些 */
const FUEL_RECIPES = { 2204: { 9316: '煤矿', 9317: '高能石墨', 9318: '精炼油', 9319: '氢', 9320: '液氢燃料棒' }, 2211: { 9321: '氘核燃料棒' }, 2210: { 9322: '反物质燃料棒', 9323: '奇异湮灭燃料棒' },
  // 炮阵的弹药（左栏同一格，标题写「弹药」；同 worker/launchers.js 的 AMMO_RECIPES）
  3001: { 9330: '机枪弹箱', 9331: '钛化弹箱', 9332: '超合金弹箱' }, 3003: { 9333: '炮弹组', 9334: '高爆炮弹组', 9335: '晶石炮弹组' }, 3004: { 9336: '等离子胶囊', 9337: '反物质胶囊' }, 3005: { 9338: '导弹组', 9339: '超音速导弹组', 9340: '引力导弹组' } };
const TURRETS = new Set([3001, 3002, 3003, 3004, 3005]);
const launchMode = (t) => !!LAUNCH_RECIPE[t.id] && (Number(state.recipes?.[t.id]) === LAUNCH_RECIPE[t.id] || FUEL_RECIPES[t.id]?.[Number(state.recipes?.[t.id])] != null);
const LAUNCH_UNIT = { 2311: ['帆/分', '每分钟弹射的太阳帆'], 2312: ['枚/分', '每分钟发射的火箭'], 2208: ['光子/分', '每分钟收的临界光子'], 2205: ['MW', '要多少 MW（一圈平均）'], 2209: ['MW', '要多少 MW（放电）'], 2204: ['MW', '要多少 MW（满负荷）'], 2211: ['MW', '要多少 MW（满负荷）'], 2210: ['MW', '要多少 MW（满负荷）'], 2203: ['MW', '要多少 MW'], 2206: ['台', '要几台'], 2202: ['台', '要几台'], 2105: ['台', '要几台'], 2901: ['台', '要几台'], 3001: ['座', '要几座'], 3002: ['座', '要几座'], 3003: ['座', '要几座'], 3004: ['座', '要几座'], 3005: ['座', '要几座'] };
/**
 * 消耗页一次只出一张阵列，「添加目标」换成「几排 × 几列」：填了就照这个排，目标框跟着变成这么多台（MW 的照后台算的）；
 * 下面右边写这张阵列有多大用（= 发电 30 MW、= 储电 54 GJ），数是后台预告算的（forecast 的 use），放不下写原因
 */
/** 填台数的阵列换上来时目标框的默认台数 */
const COUNT_DEFAULT = { 2206: 100, 2202: 9, 2105: 40, 2901: 100, 3001: 20, 3002: 20, 3003: 20, 3004: 20, 3005: 20 };
const GRID_OK = new Set([2203, 2205, 2206, 2202, 2901, 3001, 3002, 3003, 3004, 3005]);
const USE_IDS = new Set([...GRID_OK, 2105]); // 轨道采集器：只填台数（赤道一整圈）
/** 存着的「每排几台 × 几排」：都是 1 以上的整数才算 */
function gridOf(t) {
  const c = Math.round(Number(t?.cols));
  const r = Math.round(Number(t?.rows));
  return c >= 1 && r >= 1 ? { cols: c, rows: r } : {};
}
/** 消耗页选着、能写用途的那一个目标（没有为 null） */
const useTarget = () => (consumeMode() && state.targets.length === 1 && launchMode(state.targets[0]) && USE_IDS.has(state.targets[0].id) ? state.targets[0] : null);
/** 填了排法的那个目标（没填为 null） */
const gridTarget = () => {
  const t = useTarget();
  return t && GRID_OK.has(t.id) && gridOf(t).cols ? t : null;
};
/** 「添加目标」和排法两个框换着显示；右下角写用途。和现在设置对得上的预告才用，还没回来时留着上一句（不闪） */
function syncGrid() {
  $('goal-add').hidden = consumeMode();
  const t = useTarget();
  $('goal-grid').hidden = !t || !GRID_OK.has(t.id);
  for (const [id, v] of [['grid-rows', t?.rows], ['grid-cols', t?.cols]]) {
    const el = $(id);
    if (document.activeElement !== el) el.value = v >= 1 ? v : ''; // 只填了一个的照样留着
  }
  if (!t) return ($('grid-use').textContent = '');
  const f = forecastData && forecastData.key === JSON.stringify(buildParams()) ? forecastData : null;
  if (!f) return;
  if (f.error) return ($('grid-use').textContent = gridTarget() ? f.error : '');
  const u = f.use;
  const same = u && !gridTarget() && u.unit === LAUNCH_UNIT[t.id][0]; // 没填排法、和目标框同一个单位：不重复写
  $('grid-use').textContent = u && !same ? `= ${u.label} ${arrayRate(u.total)} ${u.unit}` : '';
  // 填了排法、目标框是 MW 的：框里换成这么排出来的 MW
  if (u && gridTarget() && LAUNCH_UNIT[t.id][0] === 'MW' && u.unit === 'MW') {
    const mw = Math.round(u.total * 1000) / 1000;
    if (mw !== t.rate) {
      t.rate = mw;
      const box = document.querySelector('#goals input[data-i="0"]');
      if (box) box.value = mw;
      saveSettings();
    }
  }
}
/** 填排法：两个都填了，台数的目标框换成这么多台；MW 的等预告回来再换 */
function onGridInput() {
  const t = useTarget();
  if (!t) return;
  readOptions();
  t.cols = Math.round(Number($('grid-cols').value)) || null;
  t.rows = Math.round(Number($('grid-rows').value)) || null;
  const g = gridOf(t);
  if (g.cols && LAUNCH_UNIT[t.id][0] !== 'MW') {
    t.rate = g.cols * g.rows;
    const box = document.querySelector('#goals input[data-i="0"]');
    if (box) box.value = t.rate;
  }
  saveSettings();
}
// 珍奇默认用上（defaults.js 的 withRare）：后台给没自己选过的物品换上用珍奇的配方、把有机晶体、氢、重氢设成外部供应，页面不记这些；
// 玩家关掉的物品记进 state.rareOff，后台就照默认的来。量产计算器带过来的方案照那边选的配方，不再换，只把氢、重氢默认改成外部供应（'gas'）
const AUTO_RAW = [1117, 1120, 1121]; // 有机晶体、氢、重氢：默认外部供应，关掉是在产线里做
const ORGANIC = 1117; // 有机晶体：左栏和珍奇矿一起列
/** 左栏珍奇矿的先后（同量产计算器）：可燃冰、金伯利矿石、分形硅石、有机晶体、光栅石、刺笋结晶、单极磁石 */
const ORE_ORDER = (id) => (id === ORGANIC ? 1013.5 : id);
/** 默认外部供应的那几样里名字是 name 的物品 ID（不是为 undefined） */
const autoRawId = (name) => AUTO_RAW.find((id) => byId.get(id)?.name === name);
const rareParams = () => ({ rare: handoff && handoff.rare == null ? 'gas' : state.rare, rareOff: [...state.rareOff] }); // 分享链接带了珍奇矿的设置（handoff.rare）的照它（applyHandoff 放进了 state）
const rareOffAdd = (id) => {
  if (!state.rareOff.includes(Number(id))) state.rareOff.push(Number(id));
};
const rareOffDrop = (id) => (state.rareOff = state.rareOff.filter((x) => x !== Number(id)));
/** 这种物品现在是不是外部供应：自己设的，或珍奇默认设的（后台最近一次说的，关掉过的不算） */
const extOn = (name) => state.ext.has(name) || (!!autoRawId(name) && !state.rareOff.includes(autoRawId(name)) && !!(chainData?.autoExt ?? forecastData?.autoExt)?.includes(name));
/** 设成 / 取消外部供应；取消的是默认外部供应的那几样时记下关掉了，后台不再默认设 */
function setExt(name, on) {
  const id = autoRawId(name);
  if (on) {
    state.ext.add(name);
    if (id) rareOffDrop(id);
  } else {
    state.ext.delete(name);
    if (id) rareOffAdd(id);
  }
}
/**
 * 开 / 关一组新配方（弹窗右边一列的一张卡、左栏的一种珍奇矿）：uses 是「物品:配方,物品:配方」；
 * 开是这几样都换上，关是都改回默认，关掉的是珍奇（rare）时记下，后台不再默认开
 */
function setUses(uses, on, rare) {
  for (const [item, r] of uses.split(',').map((p) => p.split(':').map(Number))) {
    if (on) {
      state.recipes[item] = r;
      rareOffDrop(item);
    } else {
      delete state.recipes[item];
      if (rare) rareOffAdd(item);
    }
  }
}
const usesAttr = (g) => g.uses.map((u) => `${u.item}:${u.recipe}`).join(',');
function recipeGroups(d) {
  const goals = new Set(d.goals.map((g) => g.id));
  const groups = new Map();
  for (const x of d.recipes || [])
    for (const a of x.alts) {
      if (a.id === FRAC_RECIPE && !goals.has(x.id)) continue; // 重氢不是目标时分馏就是让重氢走外部供应，用「重氢」那张卡
      if (a.ore && !a.main) continue; // 珍奇配方顺带出的（石墨烯（高效）的氢）不跟着开：网页的计算不拿副产物抵需要，会多出几倍石墨烯
      const key = a.ore ? `ore${a.ore.id}` : `r${a.id}`;
      if (!groups.has(key)) groups.set(key, { ore: a.ore, icon: a.key, name: a.ore ? a.ore.name : a.name, line: a.line, uses: [] });
      groups.get(key).uses.push({ item: x.id, name: x.name, recipe: a.id, recipeName: a.name, line: a.line, def: x.def, on: x.chosen === a.id });
    }
  return [...groups.values()];
}
function renderRecipes(d) {
  const groups = recipeGroups(d);
  const live = (id) => d.edges.filter((e) => e.from === id && e.state !== 'dropped').map((e) => e.to);
  const raws = RAW_LIKE.map((id) => d.units.find((u) => u.id === id && u.state !== 'dropped')).filter(Boolean);
  const names = new Map([...d.goals, ...d.units].map((u) => [u.id, u.name]));
  const users = (ids) => [...new Set(ids)].map((id) => names.get(id) ?? byId.get(id)?.name ?? '');
  // 一张卡：x 是图标那样物品（{ id, name }），左边类别色照它的物品类型
  const card = (attrs, on, tip, x, name, more) => ({ attrs, on, tip, type: byId.get(x?.id)?.type, icon: x ? pic(byId.get(x.id) ?? { name: x.name }, true) : '', name, ...more }); // 同上：弹窗开了才取
  const recipeCard = (g) => {
    const on = g.uses.every((u) => u.on);
    const what = g.uses.map((u) => `${u.name}改用「${u.recipeName}」（${u.line}）`).join('；');
    return card(`data-uses="${usesAttr(g)}"${g.ore ? ' data-rare' : ''}`, on, `${g.ore ? `${g.name}：` : ''}${what}。点击${on ? '改回默认配方' : '开启'}`, g.icon, g.name, g.ore ? { uses: users(g.uses.map((u) => u.item)) } : { line: g.line });
  };
  const rawCard = (u) => {
    const on = u.state === 'external';
    const uses = live(u.id);
    const used = uses.length ? `，用于 ${uses.map((id) => names.get(id)).join('、')}` : '';
    return card(`data-ext="${esc(u.name)}"`, on, `${u.name}：${on ? '当原矿，由外部供给' : '现在在产线里做'}${used}。点击${on ? '改回在产线里做' : '当原矿，由外部供给'}`, u, u.name, { uses: users(uses) });
  };
  renderSide($('ext-recipes'), [
    { title: '珍奇和原矿', cards: [...groups.filter((g) => g.ore).map(recipeCard), ...raws.map(rawCard)] },
    { title: '新配方', cards: groups.filter((g) => !g.ore).map(recipeCard) },
  ]);
}
$('ext-recipes').addEventListener('click', (e) => {
  const b = e.target.closest('button.rc');
  if (!b) return;
  const on = b.getAttribute('aria-pressed') === 'true';
  if (b.dataset.ext != null) {
    // 原矿那几样：设成 / 取消外部供应；重氢开着分馏（不是目标时就是外部供应）的，关掉时一起关
    const name = b.dataset.ext;
    setExt(name, !on);
    if (on && name === '重氢' && Number(state.recipes[1121]) === FRAC_RECIPE) delete state.recipes[1121];
    $('suggest').hidden = true;
  } else {
    // 珍奇和新配方：这几样都开着（卡片亮着，含珍奇默认开的）就都关掉，不然都开
    setUses(b.dataset.uses, !on, b.dataset.rare != null);
  }
  saveSettings();
  renderSpec();
  requestChain();
});

$('ext-suggest').addEventListener('click', () => {
  if (!chainData) return;
  chainData.suggested.forEach((n) => state.ext.add(n));
  saveSettings();
  renderSpec();
  requestChain();
});
$('ext-done').addEventListener('click', () => $('ext-dialog').close());
$('ext-edit').addEventListener('click', () => {
  if (!state.targets.every((t) => byId.get(t.id))) {
    setStatus('先选目标产物。', true);
    return;
  }
  openExt();
});

function renderSpec() {
  const many = state.targets.length > 1;
  $('goals').innerHTML = state.targets
    .map((t, i) => {
      const it = byId.get(t.id);
      const name = it ? it.name : '还没选';
      return `<li class="goal">
        <button type="button" class="target-btn" data-i="${i}" aria-haspopup="dialog" aria-label="更换目标 ${esc(name)}" title="点一下换目标">
          <span class="ibox">${it ? pic(it) : ''}</span><span class="pick-name">${esc(name)}</span>
        </button>
        ${fullMode()
          ? `<label class="rate"><input type="number" min="1" step="1" inputmode="numeric" data-i="${i}" data-stations="1" value="${t.stations ?? 1}" aria-label="${esc(name)} 要几座" title="每座一座物流站排到满载，几座叠成一张"><span>座</span></label>`
          : towerMode()
          ? `<label class="rate"><input type="number" min="0.25" step="0.25" inputmode="decimal" data-i="${i}" data-belts="1" value="${t.belts ?? 1}" aria-label="${esc(name)} 要几带" title="1 带 = 传送带每分钟运的 × 站出货叠几层"><span>带</span></label>`
          : `<label class="rate${launchMode(t) ? ' wide' : ''}"><input type="number" min="1" step="1" inputmode="numeric" data-i="${i}" value="${t.rate}" aria-label="${launchMode(t) ? `${esc(name)} ${LAUNCH_UNIT[t.id][1]}` : `${esc(name)} 每分钟产量`}"><span>${launchMode(t) ? LAUNCH_UNIT[t.id][0] : '/分'}</span></label>`}
        <button type="button" class="rm" data-i="${i}" aria-label="移除目标 ${esc(name)}"${many ? '' : ' hidden'}>×</button>
      </li>${towerMode() ? `<li class="goal-rate" data-i="${i}" aria-live="polite"></li>` : ''}`;
    })
    .join('');
  syncTowerRates();
  syncGrid();
  renderExtChips();
}
/**
 * 左栏「外部供应」那一栏（同量产计算器的左栏）：外部供应的物品；这条线用着的珍奇矿一种一块，只写物品名（同弹窗右边一列的珍奇矿卡），
 * × 是这个星球没有、用它的配方改回默认；开了不用珍奇的新配方的物品「X：新配方」；最后是用得上、还没开的珍奇矿，虚线，点一下用上。
 * 以前的目标用过的外部供应、新配方只在当前产线用得上时显示（免得越堆越多），按后台预告的 chainItems 筛，珍奇矿照预告的 rareAlts（就是当前产线的）；
 * 看不见的照样记着，目标又用上时再出来。预告算不出产线（chainItems 为空）时全列
 */
function renderExtChips() {
  // 第一份预告回来之前（刚打开页面）先不列，免得先列出一堆、再收掉；目标还没选好（不发预告）时照旧全列
  if (!forecastData && snapOk()) return; // 照上次存的画着（物品表、图标先到时也别冲掉）
  if (!forecastData && catalog.length && state.targets.every((t) => byId.get(t.id))) return ($('ext-list').innerHTML = '');
  // 一塔一物：原料全从物流站来，只列出来看（后台预告的 supplied），不能删；目标开了新配方也列一块，要改切回直接生成
  if (towerMode()) {
    const t = state.targets[0];
    const alt = t && state.recipes[t.id] != null && byId.get(t.id);
    const chips = (forecastData?.supplied ?? []).map((n) => {
      const x = catalog.find((c) => c.name === n);
      return `<li>${x ? pic(x) : ''}${esc(n)}</li>`;
    });
    if (alt) chips.push(`<li class="rc-on">${pic(alt)}${esc(alt.name)}：新配方</li>`);
    $('ext-list').innerHTML = chips.length ? chips.join('') : '<li class="none">无</li>';
    return;
  }
  const inChain = forecastData?.chainItems ? new Set(forecastData.chainItems) : null;
  const used = forecastData?.supplied ? new Set(forecastData.supplied) : null; // 设了外部供应、可现在没人用的（只有硫酸用精炼油、硫酸也设了）不列
  // 珍奇默认的（后台说的）一起列，刚关掉、后台还没回话的不列
  const autoExt = (forecastData?.autoExt ?? []).filter((n) => !state.rareOff.includes(autoRawId(n)));
  const autoRecipes = (forecastData?.autoRecipes ?? []).filter((id) => !state.rareOff.includes(id));
  let ext = [...new Set([...state.ext, ...autoExt])].filter((n) => (!inChain || inChain.has(catalog.find((c) => c.name === n)?.id)) && (!used || used.has(n)));
  // 珍奇矿：照弹窗右边一列的分法（recipeGroups），一样换上了就算用着；后台还没回话时照页面刚改的设置算，点了马上变
  const onNow = (u) => (state.recipes[u.item] != null ? Number(state.recipes[u.item]) === u.recipe : u.on && !state.rareOff.includes(u.item));
  const ores = recipeGroups({ goals: [], recipes: forecastData?.rareAlts ?? [] })
    .filter((g) => g.ore)
    .map((g) => ({ id: g.ore.id, name: g.name, uses: g.uses, on: g.uses.some(onNow) }));
  // 有机晶体（有矿脉）也算珍奇矿：设成外部供应（开采）的是用着，× 改回在产线里做；这条线自己在做的没开，点一下设成外部供应（同弹窗右边一列它那张卡）
  const org = byId.get(ORGANIC)?.name;
  const orgShown = ext.includes(org) || ((forecastData?.rareMade?.includes(ORGANIC) || used?.has(org)) && (!inChain || inChain.has(ORGANIC)));
  if (org && orgShown) ores.push({ id: ORGANIC, name: org, uses: null, on: ext.includes(org) || extOn(org) });
  ext = ext.filter((n) => n !== org);
  ores.sort((a, b) => ORE_ORDER(a.id) - ORE_ORDER(b.id));
  // 换上了用珍奇的配方的物品归珍奇矿那一块，别的新配方（空间翘曲器（高级）、重氢分馏这类）照旧一样一块
  const byOre = new Set(ores.flatMap((o) => (o.uses ?? []).filter(onNow).map((u) => u.item)));
  const alts = [...new Set([...Object.keys(state.recipes).map(Number), ...autoRecipes])]
    .filter((id) => (!inChain || inChain.has(id)) && !byOre.has(id))
    .map((id) => byId.get(Number(id)))
    .filter(Boolean)
    .map((x) => `<li class="rc-on">${pic(x)}${esc(x.name)}：新配方<button type="button" data-recipe-off="${x.id}" aria-label="${esc(x.name)} 改回默认配方">×</button></li>`);
  const oreIcon = (o) => pic(byId.get(o.id) ?? { name: o.name });
  const oreOn = (o) =>
    `<li>${oreIcon(o)}${esc(o.name)}<button type="button" ${o.uses ? `data-ore-off="${usesAttr(o)}"` : `data-ext="${esc(o.name)}"`} title="这个星球没有：用它的配方换成别的" aria-label="${esc(o.name)}：这个星球没有">×</button></li>`;
  const oreOff = (o) =>
    `<li class="off"><button type="button" class="rare" ${o.uses ? `data-ore-on="${usesAttr(o)}"` : `data-ext-on="${esc(o.name)}"`} aria-pressed="false" title="${esc(o.name)}：这个星球有的话点一下就用上">${oreIcon(o)}${esc(o.name)}</button></li>`;
  const chips = [
    ...ext.map((n) => {
      const x = catalog.find((c) => c.name === n);
      return `<li>${x ? pic(x) : ''}${esc(n)}<button type="button" data-ext="${esc(n)}" aria-label="移除外部供应 ${esc(n)}">×</button></li>`;
    }),
    ...ores.filter((o) => o.on).map(oreOn),
    ...alts,
    ...ores.filter((o) => !o.on).map(oreOff),
  ];
  $('ext-list').innerHTML = chips.length ? chips.join('') : '<li class="none">无</li>';
}
// 宽度、长度上限：第一格是能填的数（0 是不限，别的数自己填），后面是 25、50、100。
// 填的数存在那一格单选的 value 里（0 存成空，即不限），存设置、带去后台都走单选，后台按数用（worker/params.js 的 maxWidth、maxHeight）
const LIMITS = ['aspect'];
const limitOwn = (name) => document.querySelector(`input[name="${name}"][data-own]`);
const limitNum = (name) => limitOwn(name).parentElement.querySelector('.limit-num');
/** 把上限设成 v：0、空是不限；25、50、100 勾上那一格（能填的那格回到 0），别的数写进能填的那格并勾上它。长宽比留一位小数，宽/长取整 */
function setLimit(name, v) {
  const raw = Math.max(0, Math.min(9999, Number(v) || 0));
  const n = name === 'aspect' ? Math.round(raw * 10) / 10 : Math.round(raw);
  const preset = n > 0 && document.querySelector(`input[name="${name}"]:not([data-own])[value="${n}"]`);
  const own = limitOwn(name);
  own.value = preset || !n ? '' : String(n);
  limitNum(name).value = preset ? 0 : n;
  (preset || own).checked = true;
}
function initLimits() {
  for (const name of LIMITS) {
    const own = limitOwn(name);
    const box = limitNum(name);
    const changed = () => document.querySelector(`input[name="${name}"]:checked`).dispatchEvent(new Event('change', { bubbles: true }));
    // 填好（回车、离开）：按填的数设；用鼠标、手指点进去：先选上这一格（还是 0 就是不限）。不挂在 focus 上：用 Tab 键路过不该改设置
    box.addEventListener('change', () => {
      setLimit(name, box.value);
      changed();
    });
    box.addEventListener('click', () => {
      if (own.checked) return;
      setLimit(name, box.value);
      changed();
    });
    // 点了 25、50、100：能填的那格回到 0
    document.querySelectorAll(`input[name="${name}"]:not([data-own])`).forEach((r) => r.addEventListener('change', () => {
      own.value = '';
      box.value = 0;
    }));
  }
}
// 左栏「燃料」：换的是目标那种发电建筑的配方（每种燃料一个），设置照常存
document.getElementById('fuel-opts').addEventListener('change', (e) => {
  const el = e.target.closest('input[name="fuel"]');
  const t = state.targets?.find((x) => FUEL_RECIPES[x.id] && launchMode(x));
  if (!el || !t) return;
  state.recipes[t.id] = Number(el.value);
  readOptions();
  saveSettings();
  renderSpec();
});
$('wind').addEventListener('change', () => {
  $('wind').value = windOf($('wind').value);
  readOptions();
  saveSettings();
});
$('lumino').addEventListener('change', () => {
  $('lumino').value = Math.round(luminoOf($('lumino').value / 100) * 100);
  readOptions();
  saveSettings();
});
// 「物流方式」的子选项：翘曲器格只在接物流站时有（站出货叠几层在顶栏「物流方式」的二级菜单里）
function togglePile() {
  const station = document.querySelector('input[name="station"]:checked')?.value;
  $('warper-field').hidden = station !== 'ils'; // 翘曲器格只在接星际物流站时有意义（增产剂格不用选：喷增产剂就留）
  // 全息信标只在接物流站（行星内站、星际站）时能开：不接站时停在「关」、灰掉，接回站时换回原来选的
  const beacon = $('beacon-field');
  if (!station && !beacon.disabled) {
    beacon.dataset.was = document.querySelector('input[name="beacon"]:checked')?.value ?? '1';
    document.querySelector('input[name="beacon"][value="0"]').checked = true;
  } else if (station && beacon.disabled) document.querySelector(`input[name="beacon"][value="${beacon.dataset.was ?? '1'}"]`).checked = true;
  beacon.disabled = !station;
}
document.querySelectorAll('input[name="station"]').forEach((el) => el.addEventListener('change', togglePile));
// 左栏「Rust 加速」（规则见上面「搜索引擎」那段）：开页时照存的（地址带 ?engine= 时照它），名单外的网址不显示
function initRust() {
  if (state.rust !== '1') state.rust = '0';
  if (RUST_SITE && (ENGINE_PARAM === 'rust' || ENGINE_PARAM === 'js')) state.rust = ENGINE_PARAM === 'rust' ? '1' : '0';
  $('rust-field').hidden = !RUST_SITE;
  setRadio('rust', state.rust);
}
document.querySelectorAll('input[name="rust"]').forEach((el) => el.addEventListener('change', () => {
  state.rust = el.value;
  state.rustPicked = true;
  forecastData = null; // 同 rustFailed：能不能切成块排跟着变，马上点「生成蓝图」也先重问
  saveSettings();
  send({ type: 'useEngine', engine: engineWanted() });
  rustWait(engineWanted() === 'rust' && !rustReady); // 打开时后台马上去取：编好以前写「加载中…」
}));
// wasm 下载、编译中：「加载中…」，同按需下载的那几块代码的时限（PARTS_TIMEOUT）还没编好就当取不到
let rustReady = false; // 这个后台线程编好了 wasm
let rustTimer = null;
function rustWait(on) {
  $('rust-wait').hidden = !on;
  if (!on) {
    clearTimeout(rustTimer);
    rustTimer = null;
  } else rustTimer ??= setTimeout(rustFailed, PARTS_TIMEOUT);
}
/** 后台线程报 wasm 的进展（engineState）：loading 开着这一项时写「加载中…」，ready 收起 */
function rustState(st) {
  if (rustBroken) return;
  if (st === 'ready') rustReady = true;
  rustWait(st === 'loading' && engineWanted() === 'rust');
}
/** 后台线程取不到、编不成 wasm（engineFail），或者 60 秒还没编好：关掉、灰掉、写原因，之后照 JS；存的选择不改（下次打开再试） */
function rustFailed() {
  if (rustBroken) return;
  rustWait(false);
  rustBroken = true;
  setRadio('rust', '0');
  $('rust-field').disabled = true;
  $('rust-why').hidden = false;
  send({ type: 'useEngine', engine: 'js' });
  forecastData = null; // 「切成 N 块排」要 Rust：重问，不然再点一次还当能切
  requestForecast();
}
$('ext-list').addEventListener('click', (e) => {
  // 珍奇矿：× 是这种矿的新配方都改回默认，虚线那块点了都换上（同弹窗右边一列它那张卡）；有机晶体虚线那块点了设成外部供应
  const ore = e.target.closest('button[data-ore-off], button[data-ore-on], button[data-ext-on]');
  if (ore) {
    if (ore.dataset.extOn != null) setExt(ore.dataset.extOn, true);
    else setUses(ore.dataset.oreOff ?? ore.dataset.oreOn, ore.dataset.oreOn != null, true);
    saveSettings();
    renderSpec();
    return;
  }
  const off = e.target.closest('button[data-recipe-off]');
  if (off) {
    delete state.recipes[off.dataset.recipeOff];
    rareOffAdd(off.dataset.recipeOff); // 有珍奇配方的物品不然又默认换回去；别的物品记着也不碍事
    saveSettings();
    renderSpec();
    return;
  }
  const b = e.target.closest('button[data-ext]');
  if (!b) return;
  setExt(b.dataset.ext, false);
  saveSettings();
  renderSpec();
});

// ---------- 生成 ----------
function setStatus(text, isErr = false) {
  $('status').textContent = text;
  $('status').classList.toggle('err', isErr);
}
let timer = null;
let progress = null; // 后台报来的进度：{ est: 估算秒数, search: [完成, 总数], finish: [完成, 总数] }
function setBusy(on, mode = 'plan', elapsed = 0) {
  busy = on;
  if (on) endSuggest();
  improving = on && mode === 'improve';
  if (!on) clearTimeout(beltTimer);
  $('go').disabled = on;
  syncImprove(); // 大按钮的字、「重新生成」
  clearInterval(timer);
  $('progress').hidden = !on;
  $('cancel').hidden = !on;
  $('cancel').textContent = improving ? '停下' : '取消本轮生成';
  $('cancel').dataset.short = improving ? '停下' : '取消'; // 手机底栏那个按钮写的
  $('like').disabled = on || likedThis; // 搜索中点不了赞
  $('progress').classList.remove('slow');
  $('progress-bar').style.width = '0';
  resetPreview(!on && mode !== 'done');
  if (on && mode === 'improve') {
    // 继续优化：进度条按后台给这张图的时间走；时间到了还没进步，后台接着搜，进度条改成走条纹，点「停下」才收
    progress = null;
    const t0 = performance.now();
    timer = setInterval(() => {
      const used = (performance.now() - t0) / 1000;
      const est = progress?.est0 ?? IMPROVE_SECONDS;
      const over = progress?.over === true || used > est + 3;
      $('progress').classList.toggle('slow', over);
      $('progress-bar').style.width = `${over ? 100 : Math.min(99, (used / est) * 100).toFixed(1)}%`;
      setStatus(over ? `还没有更紧的，接着搜：已用 ${used.toFixed(0)} 秒` : `正在继续优化：已用 ${used.toFixed(1)} 秒`);
    }, 100);
  } else if (on) {
    // 强制继续仍是原来那一份。跨线只在开头报预计，恢复后沿用原预计和已用时间，扣掉弹窗等待。
    if (mode !== 'resume') progress = null;
    let t0 = performance.now() - elapsed;
    timer = setInterval(() => {
      if (!WORKER_SRC) {
        t0 = performance.now(); // 已用的秒数从代码到了算起
        return setStatus('正在下载计算代码…');
      }
      if (partsLoading) return setStatus('加载中…');
      const used = (performance.now() - t0) / 1000;
      if (!progress?.est0) {
        const step = progress?.stage ? `${progress.stage}。` : ''; // 大图等 Rust 引擎下载时写「加载中」
        setStatus(step + `正在排布，已用 ${used.toFixed(1)} 秒`);
        return;
      }
      // 预计就是开搜前报的那个数，中途不改；过了预计进度条停在 99%，只提示比预计久
      const est = Math.ceil(progress.est0);
      const stage = progress.finish?.[1] ? 0.85 + 0.1 * (progress.finish[0] / progress.finish[1]) : progress.search?.[1] ? 0.85 * (progress.search[0] / progress.search[1]) : 0;
      const frac = Math.max(used / est, stage);
      $('progress-bar').style.width = `${Math.min(99, frac * 100).toFixed(1)}%`;
      const slow = used > est;
      $('progress').classList.toggle('slow', slow);
      const best = progress.round && progress.best != null && progress.feasible ? ` · 目前最好 ${Math.round(progress.best * 100)}%` : '';
      const step = progress.stage ? `${progress.stage}。` : ''; // 高纬度太高时在做哪一步（压到 50 行、跨线第几轮），写在前面
      setStatus(step + (slow ? `比预计（约 ${est} 秒）久，还在算，已用 ${used.toFixed(0)} 秒${best}` : `正在排布：预计约 ${est} 秒，已用 ${used.toFixed(1)} 秒${best}`));
    }, 100);
  }
}
// 取消本轮生成：后台停掉帮手线程，这一次的结果不再要；编号加一，迟到的进度、结果都不认
$('cancel').addEventListener('click', () => {
  if (!busy) return;
  // 继续优化：停下，后台把到这时为止最好的交回来（onImproved）
  if (improving) return send({ type: 'stop', id: reqId });
  dropPaused(); // 到了时限、正等后台暂停的（切得成块的线，beltTimeout）也算了
  send({ type: 'cancel', id: reqId });
  reqId++;
  setBusy(false);
  setStatus('已取消本轮生成。');
});

// ---------- 实时预览 ----------
// 搜索时图纸区只画目前最好的那一张（搜索阶段只有生产区，物流站、供电在后处理才放）：
// 后台在所有轮里挑，比上一张好才发，最快 12 秒换一张（worker/progress.js 的 previewer）。
// 步数、温度、代价这些数字不显示（玩家用不上）
let preview = null;
function resetPreview(restore = false) {
  if (restore) preview?.restore();
  preview = null;
}
// 预览时用户自己拖动、滚轮缩放过图纸，之后就保持他的视角（不再每张重新适配）
['pointerdown', 'wheel'].forEach((ev) => $('drawing').addEventListener(ev, () => {
  if (preview) preview.userMoved = true;
}, { passive: true }));
function onPreview(m) {
  if (!busy) return; // 结果已经出了，迟到的快照不要
  const box = $('drawing');
  if (!preview) {
    // 先留着图纸和标题的原节点。取消时接回来，保留无带图拖动的位置和分拣器计数，不重新出图或上报。
    const before = [box, $('floor-name'), $('floor-description'), $('floor-meta'), $('zoom-label')].map(el => [el, [...el.childNodes]]);
    const hadSvg = box.classList.contains('has-svg');
    const restoreViewer = viewer.save();
    preview = {
      drawn: false, userMoved: false,
      restore() {
        if (box.firstChild !== this.node) return; // 期间已有别的图纸替换了预览
        for (const [el, nodes] of before) el.replaceChildren(...nodes);
        box.classList.toggle('has-svg', hadSvg);
        restoreViewer();
      },
    };
  }
  if (!m.model) {
    // 搜索开始了还没有能看的图（后台不给长宽比离谱、超出宽长上限的排法，大产线刚开始常是一长条）：写一句，免得以为卡住了
    if (!preview.drawn) {
      viewer.reset();
      box.innerHTML = '<div class="empty"><strong>搜索中</strong></div>';
      preview.node = box.firstChild;
    }
    return;
  }
  preview.drawn = true;
  box.classList.add('has-svg');
  box.innerHTML = drawingSvg(m.model, sliceRoutes(m.model.routes), { level: 'all', id: 'preview', label: '搜索中 · 目前最好的排法' });
  // 退火时排法的宽长一直在变，沿用上一张的取景会跑到图外面去：没拖动、没缩放过就每张都重新适配全图
  preview.node = box.firstChild;
  viewer.attach(box.querySelector('svg'), !preview.userMoved);
  $('floor-name').textContent = '搜索中';
  $('floor-description').textContent = '目前最好的一张';
  $('floor-meta').textContent = `${m.model.width} × ${m.model.height} 格`;
}

/** 页面设置 → 后台的 params（生成和预告共用；生成时另加 again） */
function buildParams() {
  const params = { targets: state.targets.map((t) => ({ target: t.id, rate: goalAmount(t) })), raw: [...state.ext], recipes: { ...state.recipes }, ...rareParams() };
  for (const name of OPTION_NAMES) params[name] = state[name];
  if (consumeMode()) Object.assign(params, { layout: 'line', effort: 'normal' }); // 消耗页的阵列：两项灰掉，不按选着的出
  if (params.layout === 'line') params.carve = true; // 有带产线默认在重走后压紧。工作线程仍认显式关和旧请求。
  if (gridTarget()) params.grid = gridOf(gridTarget()); // 消耗页填了每排几台 × 几排：照这个排
  params.lat = state.lat.join(','); // 「建设纬度」选的那一档（worker/params.js 的 zoneOf）
  // 喷增产剂：等级、喷法分开给后台（设备最少、用电最少由后台线程逐道挑，worker/goals.js 的 withSprayWays）
  params.spray = Number(state.spray) || 0;
  params.sprayMode = SPRAY_MODES.includes(state.sprayway) ? state.sprayway : DEFAULTS.sprayway;
  delete params.sprayway;
  if (handoffSpray && handoffSpray.spray === state.spray && handoffSpray.way === state.sprayway) params.sprayOf = { ...handoffSpray.of }; // 计算器带来的逐道喷法，增产剂没改过才照它
  params.stationPrefs = state.stationPrefs; // 翘曲器格、增产剂格改过的设置（物流站简介里改的，出蓝图照这个设）
  params.orient = 'h';
  params.labstack = state.labstack;
  if (canAutoSort()) params.autoSorter = autoSorterOn();
  params.lumino = state.lumino;
  params.wind = state.wind;
  return params;
}
// 选完目标、改了选项就立刻算建筑数、预计用时、用电，写在「生成蓝图」下面；攒 250 毫秒再问，免得每敲一个数字问一次
function requestForecast() {
  partsRetry = false;
  syncImprove(); // 设置改了：和图上那张对不上时藏起「继续优化」
  clearTimeout(forecastTimer);
  if ($('forecast').classList.contains('err') || $('forecast').querySelector('.sorter-hint')) {
    $('forecast').classList.remove('err');
    $('forecast').textContent = '';
  }
  if (!catalog.length || !state.targets.every((t) => byId.get(t.id))) return;
  forecastTimer = setTimeout(() => sendForecast(buildParams()), 250);
}
function sendForecast(params) {
  forecastKey = JSON.stringify(params);
  send({ type: 'forecast', id: ++forecastId, params });
}
/** 和 params 对得上的预告：现成的就用，不然马上问一份（刚改完产量就点生成时，攒着的那份还没发） */
function freshForecast(params) {
  const key = JSON.stringify(params);
  if (forecastData?.key === key && !forecastData.partsFailed) return Promise.resolve(forecastData);
  clearTimeout(forecastTimer);
  return new Promise((ok) => {
    forecastWait = ok;
    sendForecast(params);
  });
}
// 换工具回来、刷新时左栏不跳：「外部供应」那几格和「生成蓝图」下面那行要等后台读完物品表、算完预告（约 0.3 秒）才画得出，
// 画完一次就照当时的设置存一份（浏览器里，只存一份），下次打开设置一样就先照它画，后台算好再画一遍（一样的话看不出）。只是画，不拿去生成
function saveSpecSnap() {
  try {
    localStorage.setItem(SNAP_KEY, JSON.stringify({ key: forecastData.key, ext: $('ext-list').innerHTML, forecast: $('forecast').textContent }));
  } catch {}
}
function showSpecSnap() {
  try {
    const s = JSON.parse(localStorage.getItem(SNAP_KEY));
    if (!s || s.key !== JSON.stringify(buildParams())) return;
    snapKey = s.key;
    $('ext-list').innerHTML = s.ext;
    $('forecast').textContent = s.forecast;
  } catch {}
}
/** 「生成蓝图」下面那一行：建筑几台（最多列 4 种工厂）、预计用时（分馏塔阵列不用搜，不写）、工厂满负荷用电；只动这一行，不碰目标的输入框 */
function renderForecast() {
  const d = forecastData;
  if (!d && snapOk()) return; // 第一份预告还没回来：照上次存的画着
  const problem = d?.key === JSON.stringify(buildParams()) && forecastProblem(d, state, '直接生成');
  $('forecast').classList.toggle('err', !!problem);
  if (partsRetry || d?.partsFailed) return ($('forecast').textContent = '请重试'); // 按需下载的代码没下下来（onParts）
  syncBig();
  if (!d || d.error || !d.machines) return ($('forecast').textContent = problem || '');
  const kinds = d.byFactory.slice(0, 4).map((f) => `${f.name} ${fmt(f.count)}`).join('、') + (d.byFactory.length > 4 ? ' 等' : '');
  const array = d.frac && !d.tower;
  const secs = d.big?.will ? d.big.seconds : d.seconds; // 会切成块排的线，时间也照那样估
  const rest = array ? (d.power.work + d.power.sprayExtra > 0 ? [`用电 ${d.power.maxText}`] : []) : [secs > 0 && !flatMode() ? `预计约 ${Math.ceil(secs)} 秒` : '', `工厂满负荷约 ${d.power.maxText}`].filter(Boolean); // 无带蓝图不退火，不写用时
  if (d.big?.will) rest.unshift(`切成 ${d.big.copies} 块排`); // 大的线后台自己切成块排，拼成一张（worker/big.js 的 wantsBig）
  // 一塔一物：几带折成每分钟多少（工厂按整台凑，比要的多一点）；满载几座的写几座、每座几带（叠成一张不另写）
  if (d.output) rest.unshift(d.output.unit === 'MW' ? `发电 ${arrayRate(d.output.total)} MW` : `产量 ${arrayRate(d.output.total)}/分`);
  if (d.copies > 1) rest.unshift(`要贴 ${d.copies} 张`);
  const tw = d.tower;
  const full = tw?.full ? (tw.stations > 1 ? `（满载 ${tw.stations} 座，每座 ${+tw.full.toFixed(2)} 带）` : `（满载 ${fmt(tw.full)} 带）`) : '';
  if (tw) rest.unshift(`产量 ${fmt(tw.rate * tw.sheets)}/分${full}${tw.stack > 1 && !tw.full ? `（${tw.stack} 份叠成一张）` : ''}${tw.sheets > 1 ? `（要贴 ${tw.sheets} 张，每张 ${fmt(tw.rate)}/分）` : ''}`);
  $('forecast').textContent = array ? [kinds, ...rest].join(' · ') : `建筑 ${fmt(d.machines)} 台（${kinds}）· ${rest.join(' · ')}`;
  const ahead = extraAhead(d.extra, d.sorterHint, sorterName);
  if (ahead) {
    // 单独翻译这条提示，避免把它插进上一行用电量的译文中间。
    const note = document.createElement('small');
    note.className = 'sorter-hint';
    note.textContent = ahead;
    $('forecast').append(note);
  }
  // 选好科技、算出台数就建议，赶在生成之前；正在排、图上就是照这份设置排的都不弹
  const params = buildParams();
  const machines = busy || paramsKey(lastParams) === paramsKey(params) ? null : forecastMachines(params);
  if (machines != null) suggest(params, machines);
}
$('spec').addEventListener('submit', (e) => {
  e.preventDefault();
  if (busy || forecastWait) return;
  // 用户点大按钮或回车（提交者是 #go）、大按钮这时是「继续优化」：接着图上这张搜；别的入口（requestSubmit）照常生成
  if (e.submitter === $('go') && $('go').dataset.mode === 'improve') return improve();
  readOptions();
  $('suggest').hidden = true;
  if (!state.targets.every((t) => byId.get(t.id))) {
    setStatus(catalog.length ? '先点左上角选一个目标产物。' : '物品列表还在加载，稍等一秒再点。', true);
    return;
  }
  const badRate = fullMode() ? -1 : state.targets.findIndex((t) => !(goalAmount(t) > 0)); // 满载的几座读的时候已经取成 1 以上的整数
  if (badRate >= 0) {
    setStatus(towerMode() ? '要几带需要是正数。' : '每分钟产量需要是正数。', true);
    document.querySelector(`#goals input[data-i="${badRate}"]`)?.focus();
    return;
  }
  holdSettings = false; // 点了生成：分享来的设置照平常存下
  saveSettings();
  const params = buildParams();
  const submittedKey = JSON.stringify(params);
  // 一塔一物、无带、消耗页的阵列不用搜索：预告还没回来就不等，直接开排（排不了的，排的时候照样会说）。满载模式的预告有的要算十几秒，干等像点了没反应
  if (!directMode() && (forecastData?.key !== submittedKey || forecastData.partsFailed)) {
    seq++;
    return flatMode() ? genFlat() : plan(params);
  }
  // 直接生成：先排有带的，排不完（beltTimeout）弹窗问改用一塔一物还是强制继续；工厂 ROUTE_MACHINES 台以上的先弹窗建议一塔一物（askBig），也能继续排
  $('go').disabled = true; // 等预告、问一塔一物排不排得了这一下别再点
  const early = !WORKER_SRC; // 慢网下后台代码还没到：预告要等它，先说一声。手机的设置页不显示这一句，翻到蓝图页
  if (early) {
    setStatus('正在下载计算代码…');
    phonePage?.('bp');
  }
  freshForecast(params).then(async (d) => {
    if (busy) return;
    if (early) setStatus(''); // 代码到了：没开排的几种情况也不能停在「正在下载」
    const changed = d.changed || (d.key && d.key !== submittedKey) || submittedKey !== JSON.stringify(buildParams());
    if (changed || d.restarted || d.partsFailed) {
      if (early) phonePage?.('set');
      if (changed) setStatus('设置改了，再点一次「生成蓝图」。'); // 说一声，不然像点了没反应。按需下载没成的，按钮下面已经写着「请重试」
      return;
    }
    if (d.error && forecastProblem(d, params, '直接生成')) {
      setStatus('');
      phonePage?.('set');
      renderForecast();
      $('forecast').focus();
      return;
    }
    seq++;
    if (flatMode()) return genFlat();
    if (tooBig(d)) await askBig(params, d.machines, d.big);
    else plan(params, { timed: !d.big?.will, rescue: !!d.rescue });
  }).finally(() => {
    $('go').disabled = busy;
  });
});
/** 直接生成（有带的规划器排、超时转无带的那种）：不是无带生成、一塔一物、消耗页的阵列 */
const directMode = () => !flatMode() && !towerMode() && !consumeMode();
/**
 * 直接生成的这份预告太大（工厂 ROUTE_MACHINES 台以上）：「生成蓝图」变灰，点了先弹窗建议一塔一物（分馏塔阵列不算）。
 * 切得成块的（worker/big.js 的 bigForecast，预告的 big.ok）不算太大：不问，点了直接排，整条太慢时后台自己改切块
 */
const tooBig = (d) => directMode() && !!d && !d.error && !d.frac && d.machines >= ROUTE_MACHINES && !d.big?.ok;
/** 这台电脑比用户那台慢几倍：开页测速和用户那台的比，夹在 BELT_TIME_FACTOR 里；没测成按 1 */
function machineFactor() {
  const k = benchMs > 0 ? benchMs / BELT_TIME_REF_BENCH_MS : 1;
  return Math.min(BELT_TIME_FACTOR[1], Math.max(BELT_TIME_FACTOR[0], k));
}

// ---------- 太大的线建议改用一塔一物 ----------
// 预估台数达到 ROUTE_MACHINES 时按钮变灰，点击后可选「改用一塔一物」或「继续」。
// 前者换成最高科技生成一塔一物，后者保留原设置直接生成。实际超时另由 beltTimeout 处理。
// 切得成块的线不到这里（tooBig）；切不了的写为什么。
/** 「科技到最高」用顶上「科技」一键的哪一档（用户 2026/12/10 选的：高科技（黑雾）） */
const ROUTE_TUNE = 'darkfog';
let towerCheckId = 0;
const towerChecks = new Map();
/**
 * 路由过去以后会排的参数：排列方案一塔一物（不开满载）、科技换成 ROUTE_TUNE 那一档、每分钟产量折成几带（同量产计算器带过来的折法）。
 * 只算参数，页面先不动：问过后台排得了再换
 */
function routeParams() {
  const set = TUNES.find((x) => x.key === ROUTE_TUNE).set;
  const p = { ...buildParams(), layout: 'tower', full: '0' };
  for (const [name, v] of Object.entries(set)) {
    if (name === 'logistics') p.station = v;
    else if (name === 'spray') p.spray = Number(splitSpray(v)[0]) || 0; // 喷法照页面上选的（buildParams 给过了）
    else p[name] = name === 'labstack' ? Number(v) : v;
  }
  const perBelt = BELT_PER_MIN[set.belt] * (Number(set.pile) || 1); // 同 towerPerBelt，按换过去的传送带、站叠层
  const t = state.targets[0];
  const belts = Math.max(0.0001, Math.round((t.rate / perBelt) * 1e4) / 1e4);
  p.targets = [{ target: t.id, rate: belts }];
  return { params: p, belts, rate: t.rate };
}
/**
 * 一塔一物排不排得了（照后台的预告排一遍，几毫秒到一百多毫秒）：回后台的预告（排不了的 error 是一句原因）；
 * 按需下载的代码没下下来是 partsFailed，后台线程等不到、被换掉（onParts 超时）是 restarted
 */
function towerCheck() {
  if (state.targets.length > 1) return Promise.resolve({ error: `一次只能做一样，现在有 ${state.targets.length} 个目标` });
  const id = ++towerCheckId;
  return new Promise((ok) => {
    towerChecks.set(id, (d) => ok(d ?? {}));
    send({ type: 'towercheck', id, params: routeParams().params });
  });
}
/** 一塔一物排不了时还能怎么办 */
const bigFix = () => (state.targets.length > 1 ? '只留一个目标就能改用一塔一物。' : '把每分钟产量调小会快很多。');
/** 太大的线点了「生成蓝图」等着「继续」的那组参数（关了说明框就不要了） */
let bigParams = null;
/** 太大：先不排，弹窗建议改用一塔一物（排不了的写原因），「继续」照常排有带的 */
async function askBig(params, machines, big = null) {
  dropPaused();
  const d = await towerCheck();
  // 后台线程等那块代码超时、被换掉了（onParts）：不弹窗，「生成蓝图」下面写着「请重试」，按钮由调用的一方放开
  if (busy || d.restarted) return;
  bigParams = params;
  // 一塔一物那块代码没下下来：照按需下载的说法写「请重试」，不说一塔一物排不了、不给「改用一塔一物」，「继续」照样能排有带的
  const problem = d.partsFailed ? null : d.error ?? null;
  const cut = RUST_SITE && !rustBroken ? cutPlan(big) : ''; // 没有「Rust 加速」这个开关、或者它灰掉了：换什么设置都切不了，不写
  const notes = d.partsFailed ? ['请重试'] : problem ? [`一塔一物排不了：${problem}。`, bigFix()] : ['建议改用一塔一物（科技调到最高），一下就出图。'];
  showRoute('这条线很大', `要 ${fmt(machines)} 台工厂，排有带的会很慢。`, cut ? [cut, ...notes] : notes, { tower: !problem && !d.partsFailed, force: '继续' });
}
/** 「生成蓝图」变灰：直接生成、这份预告太大、不在排、不是「继续优化」时（还能点，点了走 askBig）；一个星球放不下的（预告的 full）也变灰，点了不排，焦点挪到下面那行红字 */
function syncBig() {
  const go = $('go');
  const free = !busy && go.dataset.mode !== 'improve';
  const full = free && directMode() && !!forecastData?.full;
  const big = free && tooBig(forecastData);
  go.classList.toggle('too-big', big || full);
  go.title = full ? forecastData.error : big ? '这条线很大，排起来很慢，建议改用一塔一物' : '';
}
/** 换成一塔一物、科技最高一档，排一塔一物的图（用户在弹窗里点了「改用一塔一物」；换了什么在左栏、顶栏看得见、能改回去） */
function routeTower() {
  const { belts } = routeParams();
  const t = state.targets[0];
  setRadio('layout', 'tower');
  setRadio('full', '0');
  readOptions();
  applyTune(ROUTE_TUNE); // 同在顶上「科技」里点了这一档：存设置、全站科技选项跟着走
  t.belts = belts;
  saveSettings();
  renderSpec();
  plan(buildParams());
}
/** 太大、超时的说明框：标题，有的再写为什么、几行说明；tower 为真时露出「改用一塔一物」，不然是「知道了」；force 是它左边那个按钮的字（「继续」「强制继续」），空的不露 */
function showRoute(title, why = '', notes = [], { tower = false, force = '' } = {}) {
  $('big-title').textContent = title;
  $('big-why').textContent = why;
  $('big-why').hidden = !why;
  $('big-notes').innerHTML = notes.map((x) => `<li>${esc(x)}</li>`).join('');
  $('big-notes').hidden = !notes.length;
  $('big-tower').hidden = !tower;
  $('big-ok').hidden = tower;
  $('big-force').hidden = !force;
  $('big-force').textContent = force;
  $('big-force').title = force === '继续' ? '照常排有带的（可能要好几分钟，排的时候可以取消）' : '不管时限，用同一个种子把有带的蓝图排到底（可能要好几分钟，排的时候可以取消）';
  $('big-dialog').showModal();
}
/** 排有带的最多排多久（limits.js 的 BELT_TIME_LIMIT_MS，按档位）：用户的电脑上标准档 50 秒、美观档 100 秒，别的电脑乘 machineFactor */
function beltTimeLimit(effort) {
  try {
    const t = Number(localStorage.getItem(BELT_LIMIT_TEST));
    if (t > 0) return t * 1000;
  } catch {
    /* 读不到就照常算 */
  }
  return (BELT_TIME_LIMIT_MS[effort] ?? BELT_TIME_LIMIT_MS.normal) * machineFactor();
}
/**
 * 排有带的到了时限还没排完：上报（记成没排出来，消息里写超时），请后台暂停这一份（帮手线程停下、排图流程原地等，「强制继续」接着排），
 * 回话了就弹窗问改用一塔一物还是强制继续（timeoutAsk）；3 秒没回话（没有帮手线程、卡在一大段同步计算里）就整个换掉后台线程，「强制继续」只能同一个种子从头排。
 * rescue：这条线切得成块。暂停好了不弹窗，停掉这一份，同一个种子切成块排（worker/big.js 的 bigRun）；块也没排成（finish），或者后台没回话，再弹窗
 */
function beltTimeout(id, params, t0, rescue = false) {
  if (!busy || id !== reqId) return;
  const ms = Math.round(performance.now() - t0);
  const sec = Math.round(ms / 1000);
  const why = `有带的排了 ${fmt(sec)} 秒还没排完。`;
  const giveUp = () => {
    const about = coarseMs(ms);
    reportFail('error', `排有带的超时：${about / 1000} 秒左右没排完（${params.effort}），问改用一塔一物`, [`${navigator.hardwareConcurrency || '?'} 个线程`], params, about, planSeq);
    setBusy(false);
    setStatus(why);
  };
  if (!rescue) giveUp();
  send({ type: 'pause', id });
  const timer = setTimeout(() => {
    if (pauseWait?.id !== id) return;
    pauseWait = null;
    if (rescue && (!busy || id !== reqId)) return; // 等的时候取消了
    restartWorker();
    reqId++; // 迟到的进度、结果都不认
    if (rescue) giveUp();
    forcedParams = params;
    timeoutAsk(why);
  }, 3000);
  pauseWait = { id, params, why, timer, elapsed: ms, rescue };
}
/** 后台暂停好了（worker.js 的 pause）：弹窗问，左下角「强制继续」接着排这一份；切得成块的停掉它改切块 */
function onPaused(id) {
  if (pauseWait?.id !== id) return;
  clearTimeout(pauseWait.timer);
  const { params, elapsed, why, rescue } = pauseWait;
  pauseWait = null;
  if (rescue && (!busy || id !== reqId)) return;
  pausedPlan = { id, params, elapsed };
  forcedParams = null;
  if (rescue) {
    setBusy(false);
    plan({ ...params, big: '1' }, { force: true }); // 暂停着的那一份在 plan 里放掉
    cutFor = { params, why, elapsed };
    return;
  }
  timeoutAsk(why);
}
/** 超时的说明框：一塔一物排得了给「改用一塔一物」，排不了写原因；左下角「强制继续」都在 */
async function timeoutAsk(why) {
  const d = await towerCheck();
  if (busy || d.restarted) return; // 后台线程换掉了：暂停着的那一份也没了
  // 一塔一物那块代码没下下来：照按需下载的说法写「请重试」，不给「改用一塔一物」、也不说排不了，只留「强制继续」
  const problem = d.partsFailed ? null : d.error ?? null;
  const notes = d.partsFailed ? ['请重试'] : problem ? [`一塔一物也排不了：${problem}。`, bigFix()] : ['可以改用一塔一物（科技调到最高），一下就出图。'];
  showRoute('还没排完', why, notes, { tower: !problem && !d.partsFailed, force: '强制继续' });
}
/** 不要暂停着的那一份了（排别的、关了说明框没点强制继续）：让后台停掉，放掉它占的内存 */
function dropPaused() {
  if (pauseWait) {
    clearTimeout(pauseWait.timer);
    pauseWait = null;
  }
  if (pausedPlan) send({ type: 'cancel', id: pausedPlan.id });
  pausedPlan = null;
  forcedParams = null;
}
// 点「改用一塔一物」：换过去出图。太大的那种还是点「生成蓝图」那一次生成；超时的算一次新的生成（暂停着的那一份 plan 里会放掉）
$('big-tower').addEventListener('click', () => {
  if (busy) return;
  if (!bigParams) seq++;
  bigParams = null;
  routeTower();
});
// 强制继续：不管时限把有带的排到底，排的时候照常能取消。暂停着的接着排（结果和当时不停一样）；
// 暂停不了、整个换掉了后台线程的，用同一个种子从头排
$('big-force').addEventListener('click', () => {
  if (busy) return;
  if (bigParams) {
    // 太大的那种点了「继续」：照常排有带的（还是点「生成蓝图」那一次生成，照常计时，超时再问）
    const p = bigParams;
    bigParams = null;
    return plan(p);
  }
  if (pausedPlan) {
    const { id, params, elapsed } = pausedPlan;
    pausedPlan = null;
    lastParams = params;
    planSeq = ++seq;
    forced = true;
    reqId = id; // 接着认这一份的进度和结果
    setBusy(true, 'resume', elapsed);
    send({ type: 'resume', id });
    return;
  }
  const p = forcedParams;
  forcedParams = null;
  if (!p) return;
  seq++;
  plan(p, { force: true });
});
// 关了说明框（知道了、×、Esc）没点继续、强制继续：暂停着的那一份、等着继续的那组参数都不要了（点了的已经在排了，这里没东西）
$('big-dialog').addEventListener('close', () => {
  if (busy) return;
  dropPaused();
  bigParams = null;
});
/** 只在生成新图时换排布种子、抽联动 IP。拖站后复制和继续优化沿用原号。 */
function startGeneration(params) {
  phonePage?.('bp');
  const key = JSON.stringify(params);
  params.again = presses.get(key) ?? 0;
  presses.set(key, params.again + 1);
  return params.beacon !== '0' && params.station ? drawMonitorIP() : undefined;
}
/** 排有带的蓝图；force：强制继续（种子照 params.again 不换，不计时）；timed 为假：会切成块排的大线，种子照换，不计时；rescue：到时限还没排完就改成切块排，不问。只有直接生成计时（一塔一物、消耗页的阵列不用搜，转无带也没意义） */
function plan(params, { force = false, timed = true, rescue = false } = {}) {
  dropPaused(); // 暂停着的那一份不接着排了
  cutFor = null;
  forced = force;
  planAt = performance.now();
  // 同样的输入再点一次换一个种子（对这张不满意，再点就换一张）；改了输入再回来也接着换，不重复
  if (!force) planIP = startGeneration(params);
  lastParams = params;
  planSeq = seq;
  if (!force || params.big !== '1') planBenchMs = benchMs; // 超时改切块沿用原来那份
  improveKey = null; // 排新的一张：上一张不能再继续优化（后台也放掉了）
  setBusy(true);
  reqId++;
  send({ type: 'plan', id: reqId, params: { ...params, monitorIP: planIP } });
  if (force || !timed || !directMode()) return;
  const id = reqId;
  // 时限从后台代码到了算起（慢网下代码还在下时点的，下载那几秒不算）
  whenCode(() => {
    if (busy && id === reqId) startClock(id, params, rescue);
  });
}
/** 有带的从现在起计时，到时限走 beltTimeout；before 是前面已经排了几毫秒（切块没排成的），只算进说的用时 */
function startClock(id, params, rescue = false, before = 0) {
  const t0 = performance.now() - before;
  clearTimeout(beltTimer);
  beltTimer = setTimeout(() => beltTimeout(id, params, t0, rescue), beltTimeLimit(params.effort));
}

$('suggest').addEventListener('click', () => {
  state.ext.add($('suggest').dataset.item);
  saveSettings();
  renderSpec();
  $('spec').requestSubmit();
});

// ---------- 结果 ----------
function finish(d) {
  // 时限刚到，后台已交卷、页面先发了暂停。结果一到就撤掉等待，别再弹「强制继续」或换掉线程。
  if (pauseWait?.id === reqId) dropPaused();
  const cut = cutFor;
  cutFor = null;
  if (cut && d.ms > 0) Object.assign(d, { ms: d.ms + cut.elapsed, late: cut.elapsed });
  // 有带产线（直接生成）出了图才能继续优化，记下是用哪份设置排的
  improveKey = !d.error && !d.array && directMode() && d.metrics?.space ? paramsKey(lastParams) : null;
  setBusy(false, d.error ? 'error' : 'done');
  reportResult(d);
  // 消耗页的独检读最终蓝图，没通过就不把这张放进复制框。
  if (d.array && d.array.plan?.engine !== 'tower' && !d.check.ok) {
    setStatus(d.check.advice ?? d.check.errors[0], true);
    return;
  }
  if (d.error) {
    setStatus(d.error, true);
    if (cut && !d.full) {
      forcedParams = { ...cut.params, big: '0' }; // 刚切过没成：直接整条排到底，别又停下来切
      timeoutAsk(cut.why);
    }
    if (d.suggestRaw) {
      $('suggest').hidden = false;
      $('suggest').dataset.item = d.suggestRaw;
      $('suggest').textContent = `把「${d.suggestRaw}」改为外部供应，再生成一次`;
    }
    return;
  }
  resetLike(); // 一次生成点一次赞
  shownSeq = planSeq;
  if (d.cross || d.mosaic) showFlat(d); // 跨线图（高纬度太高时，worker/line.js 的 tallHigh）、切块拼成的大图（bigRun）：照无带蓝图的画法画
  else show(d);
  syncImprove(); // show 才记下图上这张（last）
  goalNote(d.goal);
  // 排好一张：嵌在别的网页里时由 bridge.js 转告那边做的是哪几样（量产计算器把它们标成已完成，见 handoff.js）
  window.dispatchEvent(new CustomEvent('dsphc-done', { detail: { targets: state.targets.map((t) => ({ id: t.id, rate: t.rate })), ok: !!(d.feasible && d.check?.ok), made: d.made ?? null } }));
}

// ---------- 继续优化：接着图上这张再搜一小会儿（后台 worker/improve.js 的 improve），规划器的合计更小才换，没找到就留着 ----------
/** 设置比较用的键：不带 again（再点一次生成换种子用的）、big（整条排太慢，改成切块排时带的） */
const paramsKey = (params) => {
  const { again, big, ...same } = params ?? {};
  return JSON.stringify(same);
};
/**
 * 大按钮（#go）是「生成蓝图」还是「继续优化」：有带产线出了图、设置没改过、不是无带 / 一塔一物 / 消耗页时是「继续优化」，
 * 下面出「重新生成」（照常生成一张）。data-mode 记大按钮这时的意思，提交时看它（页面翻成别的语言时字会变）。
 * 忙的时候：生成写「正在排布…」，继续优化写「继续优化」，「重新生成」收起来
 */
function syncImprove() {
  const go = $('go');
  let ok = !!improveKey && !!last && !flat && directMode();
  if (ok) {
    try {
      ok = paramsKey(buildParams()) === improveKey;
    } catch {
      ok = false;
    }
  }
  go.dataset.mode = ok && !busy ? 'improve' : 'plan';
  go.textContent = busy ? (improving ? '继续优化' : '正在排布…') : ok ? '继续优化' : '生成蓝图';
  $('again').hidden = busy || !ok;
  syncBig();
}
function improve() {
  phonePage?.('bp');
  planBenchMs = benchMs;
  setBusy(true, 'improve');
  reqId++;
  send({ type: 'improve', id: reqId });
}
$('again').addEventListener('click', () => $('spec').requestSubmit()); // 没有提交者：照常生成
/** 继续优化回来了：变好了整张换成新的（图、蓝图字符串、检查、用电…），没变什么都不动，状态栏写一句 */
function onImproved(d) {
  setBusy(false);
  if (d.none) {
    improveKey = null; // 后台没有可接着搜的（比如后台换过）
    syncImprove();
    setStatus('');
    return;
  }
  if (d.error) {
    setStatus(d.error, true);
    return;
  }
  const im = d.improve;
  const secs = (im.ms / 1000).toFixed(im.ms < 1e5 ? 1 : 0);
  if (im.changed) {
    // 换图看的是规划器的合计（面积 + 带数…，planMoreSteps），利用率可能因带子少了略降，不写利用率：
    // 面积（宽 × 长）变小写尺寸，面积一样或更大（带子少得多才换上的）写带子更少了
    const [w0, h0] = [last.metrics.width, last.metrics.height];
    show(d);
    // 换了一张：同刚出一张新图（finish 的 resetLike）——点赞收起来、复制了才出现；「复制蓝图」show 已经写回没复制的样子。
    // 复制、存文件的上报按生成的序号只记第一次，换了图要能再记一次（seq 不变，统计按序号去重，不会多算）
    resetLike();
    copiedSeq = 0;
    savedSeq = 0;
    const [w1, h1] = [d.metrics.width, d.metrics.height];
    setStatus(w1 * h1 < w0 * h0 ? `排得更紧了：${w0}×${h0} → ${w1}×${h1}，用时 ${secs} 秒。` : `带子更少了，用时 ${secs} 秒。`);
  } else if (im.dry) setStatus(`再也排不出新样子，这张应该到头了。用时 ${secs} 秒。`);
  else setStatus(`没找到更紧的，用时 ${secs} 秒。`);
  syncImprove();
  try {
    // 没换时后台只回 improve，别的数照图上这张
    events.send('ok', { seq: shownSeq, detail: 'improve', targets: lastParams?.targets ?? null, machines: forecastMachines(lastParams), ms: Math.round(im.ms), params: withRust(lastParams), result: withSpeedBand(planBenchMs, { ...improveResult(im.changed ? d : { ...last, improve: im }), ...engineOf(d) }) });
  } catch {
    /* 报不出去不影响页面 */
  }
}

/**
 * 没达到这一档的利用率（照常显示搜到的最好那张）：状态栏后面补一句。
 * 连续几段没进步就先停了（stalled），不然是到了时间上限。不可行、检查没过 show 已经说了
 */
function goalNote(g) {
  if (!g || g.met || g.space >= g.target) return;
  if (g.feasible) console.info(`[dsp-handcraft] 利用率 ${Math.round(g.space * 100)}%，没到这一档的 ${Math.round(g.target * 100)}%${g.stalled ? '（连续几段没进步，先停了）' : ''}`);
}

/** 把一张图的结果画出来 */
function show(d) {
  last = d;
  flat = null;
  $('rail-tabs').hidden = false;
  floors = sliceRoutes(d.model.routes);
  view.level = 'all'; // 出图先看总览（地面实线、高架虚线叠在一起），要看单层再点右边的 L1、L2…
  view.focus = '';
  view.selected = '';
  view.factory = '';
  view.station = null;
  view.machine = null;
  renderStation();
  viewer.reset();
  renderFloorNav(d);
  const secs = (d.ms / 1000).toFixed(1);
  if (d.threads > 1) console.info(`[dsp-handcraft] 用时 ${secs} 秒，${d.threads} 个线程`);
  // 高纬度太高、压不下也跨不了线（worker/line.js 的 tallHigh）：贴不进 46.8° 线以南那条带
  const tall = d.tall ? `这张高 ${d.tall.rows} 行，高纬度贴不下，只能贴在赤道附近。` : '';
  setStatus(d.feasible && d.check.ok ? `完成，用时 ${secs} 秒。${tall}` : `${d.feasible ? '已生成，有要注意的地方（见下面「检查」）' : '这张图不能用，错误和改法写在图的上方'}，用时 ${secs} 秒。${tall}`, !(d.feasible && d.check.ok));
  $('sheet-name').textContent = d.title ?? `${d.target} ${fmt(d.rate)}/分`;
  fillAlert(d);
  drawSheet(d);
  fillLegend(d);
  fillTitleBlock(d);
  fillPorts(d);
  fillNotes(d);
  fillPowerCard(d.energy);
  fillSheetStats(d);
  $('bp').value = outBlueprint(d.blueprint);
  $('copy').disabled = false;
  $('copy').textContent = '复制蓝图';
  $('copy-top').hidden = false;
  $('copy-top').textContent = '复制蓝图';
  $('bp-meta').textContent = `${$('bp').value.length.toLocaleString()} 字符`;
}

// ---------- 无带蓝图（量产计算器「生成无带蓝图」带过来的输入；点「生成蓝图」时后台出整张、重新摆放） ----------
// 图纸照布线图的画法画（beltless.js），标题栏写尺寸、工厂、分拣器、带子；右栏换成带子运什么和怎么用，没有楼层、图层开关；
// 下面蓝图字符串、接口（带头进的原料、带尾出的产物，接了站是每座站的需求、供应）、检查。独立检查照常跑：分拣器离连着的带子太远、
// 建好会断开这一类是无带流本来就这样（要原地重建一次才连上），合成一句说明，别的照常报错。
// 拖：不接站时带子区围着机器那一圈拖（perimeter.js：底边贴着机器、口朝外，拐过角就转过来）；接了站时每座站、中间产物带各自拖
// （partsFit：不压机器、不重叠、站心隔够）。拖的时候只挪图，复制时才让后台照拖到的地方重出蓝图码
const FAR_LINK = /^分拣器 (\d+) (?:起点|终点)(?:不在所连传送带上|离所连传送带 [\d.]+ m，建好时会断开)/;
let flatWait = null; // 复制时重出的那张：后台回信时交给它
let flatPending = null;
let flatKeep = false; // 下一张回信是同一张重出的：图上照原来的大小、位置画
let flatReq = null; // 最近一次让后台出的那张用的设置（复制时重出照它，不照后来改过的设置）
/** 这次打开页面第一次出无带蓝图：弹一次怎么用（用户 2026/12/10：「用户打开网页第一次提醒怎么用即可，需要强调，分拣器已经吸附到传送带上」）；之后右栏「怎么用」一直写着 */
let flatHowtoShown = false;
function flatHowto() {
  if (flatHowtoShown) return;
  flatHowtoShown = true;
  $('flat-dialog').showModal();
}
/** 让后台出无带蓝图：req = { params 页面的设置（同排有带的，buildParams）, zoneAt 带子区放在哪, partShift 各块挪的格数 } */
function requestBeltless(req) {
  flatReq = req;
  const { ip, params, ...edits } = req;
  send({ type: 'beltless', id: ++inspectId, ...edits, params: { ...params, monitorIP: ip } });
}
/** 图上现在拖到的地方：不接站是带子区放在哪，接了站是各块（照默认位置）挪的格数 */
const arrangement = () => (!flat?.zone ? {} : flat.zone.parts ? { partShift: flat.zone.parts.map((p, k) => [p.shift[0] + flat.moves[k][0], p.shift[1] + flat.moves[k][1]]) } : { zoneAt: flat.place });
/** 点「生成蓝图」：照现在的设置出（第 s 次生成）；接不接站没变的话，图上拖过的位置留着（放不下了后台照默认的放） */
function genFlat(s = seq) {
  flatSeq = s;
  flatBenchMs = benchMs;
  flatT0 = performance.now();
  const params = buildParams();
  const ip = startGeneration(params);
  const same = !!flat && flatReq?.params.station === params.station;
  flatKeep = !!flat && !flat.mosaic && !flat.cross; // 上一张是大图、跨线图的不算同一张：它们宽得多，照旧的位置画，新图会缩成一点或者在画面外
  setStatus('正在生成无带蓝图…');
  requestBeltless({ params, ip, ...(same ? arrangement() : {}) });
}
/** 复制时照图上拖到的地方重出一张，给出蓝图码（出错时 reject）；连点几下也只出一次 */
function regenFlat() {
  flatPending ||= new Promise((ok, fail) => {
    flatWait = (d) => (d.error ? fail(new Error(d.error)) : ok(d.text));
    flatKeep = true;
    requestBeltless({ ip: flatReq.ip, params: { ...flatReq.params, stationPrefs: state.stationPrefs }, stationEdits: flat.edits, ...arrangement() });
  }).finally(() => (flatPending = null));
  return flatPending;
}
/** keepView：同一张重出的，图上照原来的大小、位置画，不重新适配 */
function showFlat(data, keepView = false) {
  if (data.error) {
    setStatus(`无带蓝图没生成出来：${data.error}`, true);
    reportFail('beltless', data.error, null, flatReq?.params, null, flatSeq);
    return;
  }
  const parts = data.zone?.parts ?? null;
  const mosaic = data.mosaic ?? null; // 切块拼成的大图：三到七万个建筑，换 big-sheet.js 的画法
  const drawn = mosaic ? bigSheet(data.buildings, drawIcon, { stationTip: true, seam: data.cross?.seam ?? null }) : beltlessSvg(data.buildings, drawIcon, parts, { seam: data.cross?.seam ?? null });
  const far = new Set();
  const issues = [];
  for (const e of data.check.errors) {
    const m = !mosaic && FAR_LINK.exec(e);
    if (m) far.add(m[1]);
    else issues.push(e);
  }
  if (data.check.warnings.length) console.info('[dsp-handcraft] 无带蓝图检查提醒：\n' + data.check.warnings.map((x) => `- ${x}`).join('\n'));
  // 不接站时回信回来之前又拖过的，图上照拖到的画
  const place = keepView && flat?.place && !parts ? flat.place : data.zone && { side: data.zone.side, offset: data.zone.offset };
  flat = { text: data.text, blueprint: data.text, energy: data.energy, stationCfg: data.stationCfg ?? [], zone: data.zone, cells: data.cells, place, moves: parts?.map(() => [0, 0]) ?? null, targets: (data.mosaic || data.cross) && lastParams ? lastParams.targets.map((t) => ({ id: t.target, rate: t.rate })) : (handoff?.beltless ? handoff.targets : state.targets).map((t) => ({ id: t.id, rate: t.rate })), ...drawn, far: far.size, issues };
  flat.mosaic = mosaic;
  if (mosaic) Object.assign(flat.stats, { width: mosaic.w, height: mosaic.h }); // 全息信标放在图外面，不算进大小（同别的图）
  flat.turns = data.buildings.filter((b) => b.itemId === 2103 || b.itemId === 2104).map((b) => ((Math.round(b.yaw / 90) % 4) + 4) % 4); // 每座站转了几个 90°：站口示意照它转，拼图里有的块整块转 180°
  // 按「建设纬度」查出来的（东西向压窄了会撞）：贴的时候游戏里会撞，别的检查只进控制台，这几条写在状态栏
  const latErr = data.lat ? issues.filter((e) => /^(?:[^：]*：)?东西向按/.test(e)) : [];
  const cross = data.cross ?? null;
  flat.cross = cross;
  const size = (a) => `${a.x}×${a.y}`;
  const warn = mosaic ? issues.length + (mosaic.short?.length ?? 0) : 0;
  if (mosaic) setStatus(`${warn ? '已生成，有要注意的地方（见下面「检查」）' : '完成'}，用时 ${(data.ms / 1000).toFixed(1)} 秒。`, warn > 0);
  else if (cross) {
    setStatus(`跨线图：线南 ${size(cross.south)}、线北 ${size(cross.north)}。贴的时候吸到 46.8° 线上。用时 ${(data.ms / 1000).toFixed(1)} 秒。`);
    // 两句提示另起一行、单独一段字：外语页按一段一段翻，并进上面那句会让整句对不上词典、整条退回中文
    const notes = `${cross.northShare ? `两块各做各的，互不相连，线北做 ${cross.northShare}%。` : ''}${cross.long ? '图太长，产量调低会方正些。' : ''}`;
    if (notes) $('status').append(document.createElement('br'), notes);
  }
  else if (!flatWait)
    setStatus(
      data.zone?.shiftRejected ? '拖到的位置放不下（压到机器、和别的块重叠或两站太近），照原来的位置出了'
      : latErr.length ? `无带蓝图出了，但${latErr[0]}${latErr.length > 1 ? `；还有 ${latErr.length - 1} 处，见控制台` : ''}`
      : data.zone?.limitMiss ? '宽、长上限守不住，照最接近的出了'
      : '',
      !!data.zone?.shiftRejected || latErr.length > 0,
    );
  last = null;
  Object.assign(view, { level: 'all', focus: '', selected: '', factory: '', station: null, machine: null });
  renderStation();
  $('route-info').hidden = true;
  $('sheet-alert').hidden = true;
  drawFlat(keepView);
  const names = mosaic || cross ? data.title : flat.targets.map((t) => `${byId.get(t.id)?.name ?? t.id} ${fmt(t.rate)}/分`).join(' + ');
  $('sheet-name').textContent = mosaic && !cross ? names : `${cross ? '跨线蓝图' : '无带蓝图'} · ${names}`;
  const st = flat.stats;
  $('sheet-stats').hidden = false;
  $('sheet-stats').innerHTML =
    (cross ? `<span>线南<b>${size(cross.south)}</b></span><span>线北<b>${size(cross.north)}</b></span>` : `<span><b>${st.width}×${st.height}</b>格</span>`) +
    `<span>工厂<b>${st.factories}</b></span><span>分拣器<b>${st.sorters}</b></span><span>传送带<b>${st.belts}</b></span>` +
    (cross && !mosaic && (falls(data) || thin(data)) ? '<span class="warn" role="button" tabindex="0" title="看下面的「检查」">需注意 1 处</span>' : '') +
    (!mosaic ? '' : warn ? `<span class="warn" role="button" tabindex="0" title="看下面的「检查」">需注意 ${warn} 处</span>` : '<span class="ok">检查通过</span>');
  $('rail-tabs').hidden = false;
  if (cross || mosaic) {
    floors = flat.floors;
    renderFloorNav(flat);
    floorStatus(st);
    $('legend').innerHTML = flat.items.map((x) => `<li><span class="sw" style="--c:${x.color}"></span><span>${esc(byId.get(x.id)?.name ?? x.id)}</span></li>`).join('');
  } else {
    // 无带：第一页是带子和怎么用，同一张重出时停在原来那页
    $('layer-rail').hidden = false;
    $('tab-floors').hidden = true;
    $('tab-belts').hidden = false;
    $('result-details').hidden = true;
    railTab(keepView && !!data.energy && $('tab-power').getAttribute('aria-selected') === 'true');
    $('belt-key-list').innerHTML = flat.items.map((x) => `<li><i style="--c:${x.color}"></i>${byId.get(x.id) ? pic(byId.get(x.id)) : ''}<span>${esc(byId.get(x.id)?.name ?? x.id)}</span></li>`).join('');
    $('legend').innerHTML = '';
    $('floor-name').textContent = '无带蓝图';
    $('floor-description').textContent = parts ? '物流站、中间产物带可以各自拖' : '带子区可以围着机器拖';
    $('floor-meta').textContent = `${st.width} × ${st.height} 格`;
  }
  fillPowerCard(data.energy);
  $('sheet-foot').hidden = false;
  $('titleblock').hidden = true;
  $('factory-legend').innerHTML = flat.groups.map((g) => `<span><b>${g.letter}</b>${esc(byId.get(g.product)?.name ?? '')} <small>×${g.count}${g.levels > 1 ? ` 叠×${g.levels} 层` : ''}</small></span>`).join('');
  $('layer-controls').hidden = true;
  $('sheet-tools').querySelectorAll('button').forEach((b) => (b.disabled = false));
  // 下面：蓝图字符串、接口、检查
  $('copy').disabled = false;
  $('copy').textContent = '复制蓝图';
  $('copy-top').hidden = false;
  $('copy-top').textContent = '复制蓝图';
  zoneStale();
  // 无带蓝图不报规则警告（DSQ 的槽位写法、隔空连带子是无带流本来的样子），逐条的进控制台。跨线图只写产量够不够；大图写怎么贴、要运什么
  const said = mosaic ? [...issues.map((x) => `<li class="err">${esc(x)}</li>`), ...flowNotes(data), ...mosaicNotes(mosaic, { fmt, esc })] : cross ? flowNotes(data) : [];
  said.push(...surplusNotes(data));
  $('notes').closest('.panel').hidden = !said.length;
  $('notes').innerHTML = said.join('');
  fillFlatPorts();
  if (issues.length) console.info(`[dsp-handcraft] ${mosaic ? '大图' : cross ? '跨线' : '无带'}蓝图检查：\n` + issues.map((x) => `- ${x}`).join('\n'));
}
function warperNote(w) {
  if (!w?.of) return '';
  if (w.n === w.of) return '<li>每座物流站都存一格空间翘曲器（星际需求）。</li>';
  if (w.linked == null) return `<li>${w.n} 座物流站存一格空间翘曲器（星际需求），另外 ${w.of - w.n} 座满了放不下。</li>`;
  return `<li>${w.n} 座物流站存一格空间翘曲器，${w.linked} 座通过传送带接收。</li>` + w.notes.map((n) => `<li>${esc(n)}</li>`).join('');
}
function fillFlatPorts() {
  if (!flat) return;
  const listOf = (ids) => ids.map((id) => esc(byId.get(id)?.name ?? id)).join('、');
  const roleOf = (x) => (x.localRole === x.remoteRole ? ROLE_NAMES[x.localRole] : `本地${ROLE_NAMES[x.localRole]}、星际${ROLE_NAMES[x.remoteRole]}`);
  const storageOf = (cfg) => cfg.storage.filter((x) => x.itemId).map((x) => `${esc(byId.get(x.itemId)?.name ?? x.itemId)}（${roleOf(x)}）`).join('、');
  if (flat.mosaic) return void ($('ports').innerHTML = stationRows(flat.stationCfg, storageOf).join(''));
  if (flat.cross) {
    // 跨线图：两块各有物流站，列每座存什么（位置在图上看）
    const rows = (flat.stationCfg ?? []).map((cfg, k) => `<li>物流站 ${k + 1}：${storageOf(cfg)}</li>`).join('') || '<li>没有物流站</li>';
    $('ports').innerHTML = rows + warperNote(flat.cross.warper);
    return;
  }
  const stations = flat.zone?.stations;
  if (!stations) {
    $('ports').innerHTML =
      (flat.zone?.stationSkip ? `<li class="err">${flat.zone.stationSkip === 'spray' ? '喷了增产剂的线还接不了物流站（喷涂机和增产剂带要跟着挪）' : '物流站接不上'}，带子区的口照原样留着</li>` : '') +
      ([flat.ends.in.length ? `<li>原料从带子区这几条带的带头送进来：${listOf(flat.ends.in)}</li>` : '', flat.ends.out.length ? `<li>产物从带尾出来：${listOf(flat.ends.out)}</li>` : ''].join('') || '<li>没有标出进出口的带子</li>');
    return;
  }
  $('ports').innerHTML = stations.map((st, k) => {
    const cfg = flat.stationCfg?.[k];
    const items =
      cfg?.storage.filter((x) => x.itemId).map((x) => `${esc(byId.get(x.itemId)?.name ?? x.itemId)}（${roleOf(x)}，上限 ${x.max}）`).join('、') ??
      st.items.map((it) => `${esc(byId.get(it.itemId)?.name ?? it.itemId)}（${it.kind === 'in' ? '需求' : '供应'}）`).join('、');
    const ps = (cfg?.slots ?? [])
      .map((sl, i) => (sl.dir ? `${i + 1} 号口${sl.dir === 1 ? '出' : '进'} ${esc(byId.get(cfg.storage[sl.storageIdx - 1]?.itemId)?.name ?? '')}` : ''))
      .filter(Boolean)
      .join('，');
    return Number.isFinite(st.x) && ps
      ? `<li>物流站 ${k + 1}（中心第 <span class="num">${st.x}</span> 列、第 <span class="num">${st.y}</span> 行）：${items}。${ps}</li>`
      : `<li>物流站 ${k + 1}：${items}</li>`;
  }).join('') + (stations.length && stations.every((st) => st.warper) ? '<li>每座物流站都存一格翘曲器（星际需求）</li>' : '');
}
/** 把无带蓝图画到图纸上（出了别的图、搜索预览之后要画回来时也用；拖过还没重出的照拖到的画）。keep：照原来的大小、位置画 */
function drawFlat(keep = false) {
  if (!keep) viewer.reset();
  const box = $('drawing');
  box.classList.add('has-svg');
  box.innerHTML = flat.svg;
  const svg = box.querySelector('svg');
  flat.sheet = flat.mosaic ? mountSheet(svg, flat) : null;
  if (flat.moves) {
    flat.dom = [...svg.querySelectorAll('.bl-part')];
    flat.moves.forEach((d, k) => movePart(k, d));
  } else if (!flat.cross && !flat.mosaic) {
    flat.dom = zoneParts(svg);
    showPlace(flat.place);
  }
  viewer.attach(svg, !keep, keep, flat.sheet);
}
/** 图上的带子区：整块转的那组、跟着挪不跟着转的图标和那行字，各记下画出来时（照 flat.zone 放）的位置 */
function zoneParts(svg) {
  const g = svg.querySelector('.bl-zone');
  if (!g) return null;
  const f = g.querySelector('rect[stroke-dasharray]');
  const n = (el, k) => Number(el.getAttribute(k));
  return {
    g,
    icons: [...svg.querySelectorAll('.bl-zone-marks > g')].map((el) => {
      const [, x, y, rest] = /translate\(([-\d.]+) ([-\d.]+)\)(.*)/.exec(el.getAttribute('transform'));
      return [el, Number(x), Number(y), rest];
    }),
    label: svg.querySelector('.bl-zone-marks > text'),
    frame: [n(f, 'x'), n(f, 'y'), n(f, 'width'), n(f, 'height')],
  };
}
const F3 = (v) => Math.round(v * 1000) / 1000;
/** 图上把带子区放到 place：照 flat.zone 画的那张，带子区整块转回原来的朝向、再照 place 放（图上 y 朝下） */
function showPlace(place) {
  const p = flat.dom;
  if (!p || !flat.zone || !place) return;
  const { zone: z, machines: m } = flat.zone;
  const a = placeZone(z, m, flat.zone.side, flat.zone.offset);
  const b = placeZone(z, m, place.side, place.offset);
  const map = ([x, y]) => {
    const [u, v] = turn(b.k - a.k, [x - a.tx, -y - a.ty]);
    return [u + b.tx, -(v + b.ty)];
  };
  const [e, c1, c2] = [map([0, 0]), map([1, 0]), map([0, 1])];
  p.g.setAttribute('transform', `matrix(${c1[0] - e[0]} ${c1[1] - e[1]} ${c2[0] - e[0]} ${c2[1] - e[1]} ${F3(e[0])} ${F3(e[1])})`);
  for (const [el, x, y, rest] of p.icons) {
    const [u, v] = map([x, y]);
    el.setAttribute('transform', `translate(${F3(u)} ${F3(v)})${rest}`);
  }
  // 框上那行字：写在挪过以后的框外头、离机器远的那边（放在下边时写在框下面），靠左
  const [fx, fy, fw, fh] = p.frame;
  const corners = [[fx, fy], [fx + fw, fy], [fx, fy + fh], [fx + fw, fy + fh]].map(map);
  p.label?.setAttribute('x', F3(Math.min(...corners.map((c) => c[0]))));
  p.label?.setAttribute('y', F3(place.side === 'bottom' ? Math.max(...corners.map((c) => c[1])) + 0.85 : Math.min(...corners.map((c) => c[1])) - 0.35));
}
/** 接了站时图上第 k 块挪 d 格（游戏坐标，y 朝北） */
const movePart = (k, [dx, dy]) => flat.dom[k]?.setAttribute('transform', `translate(${dx} ${-dy})`);
/** 接了站时第 k 块挪到 d 放不放得下（同后台：partsFit） */
function partFits(k, d) {
  const ps = flat.zone.parts.map((p, i) => {
    const [dx, dy] = i === k ? d : flat.moves[i];
    return { box: { x0: p.box.x0 + dx, x1: p.box.x1 + dx, y0: p.box.y0 + dy, y1: p.box.y1 + dy }, center: p.center && [p.center[0] + dx, p.center[1] + dy] };
  });
  return partsFit(ps.map((q) => q.box), ps.map((q) => q.center), flat.zone.machines, flat.zone.span);
}
let zoneLive = null; // 正在拖：不接站时 { c: 按下时带子区的中心（游戏坐标）, place: 拖到的 }；接了站时 { part 第几块, d 拖到的格数 }
function grabZone(el) {
  if (!flat?.dom || !flat.zone) return false; // 跨线蓝图、大图不能拖（各块各有带子区、物流站）
  if (!flat.moves) return !!el.closest?.('.bl-zone, .bl-zone-marks');
  const g = el.closest?.('.bl-part');
  if (!g) return false;
  const k = Number(g.dataset.part);
  zoneLive = { part: k, d: flat.moves[k] };
  return true;
}
function moveZone(dx, dy) {
  if (flat.moves) {
    // 接了站：照格挪，放不下的地方不去（停在上一个放得下的位置）
    const { part: k } = zoneLive;
    const d = [flat.moves[k][0] + Math.round(dx), flat.moves[k][1] - Math.round(dy)];
    if ((d[0] === zoneLive.d[0] && d[1] === zoneLive.d[1]) || !partFits(k, d)) return;
    zoneLive.d = d;
    movePart(k, d);
    return;
  }
  const { zone: z, machines: m } = flat.zone;
  if (!zoneLive) {
    const { box } = placeZone(z, m, flat.place.side, flat.place.offset);
    zoneLive = { c: [(box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2], place: flat.place };
  }
  const at = nearestPlace(z, m, zoneLive.c[0] + dx, zoneLive.c[1] - dy);
  if (at.side === zoneLive.place.side && at.offset === zoneLive.place.offset) return;
  zoneLive.place = at;
  showPlace(at);
}
function dropZone(ok) {
  const live = zoneLive;
  zoneLive = null;
  if (!live || !flat) return;
  if (flat.moves) {
    if (ok) flat.moves[live.part] = live.d;
    else movePart(live.part, flat.moves[live.part]);
  } else if (ok) flat.place = live.place;
  else showPlace(flat.place);
  zoneStale();
}
const zoneMoved = () => (flat?.moves ? flat.moves.some(([dx, dy]) => dx || dy) : !!flat?.zone && !!flat.place && (flat.place.side !== flat.zone.side || flat.place.offset !== flat.zone.offset));
/** 拖过了还没重出：蓝图码先空着（复制时照拖到的地方出） */
function zoneStale() {
  const moved = zoneMoved();
  $('drawing').querySelector('.bl-free')?.toggleAttribute('hidden', moved); // 增产剂带：复制时照新位置重接
  $('bp').value = moved ? '' : outBlueprint(flat.text);
  $('bp-meta').textContent = moved ? `${flat.moves ? '物流站、中间产物带' : '带子区'}挪过了，复制时照现在的位置出蓝图码` : `${$('bp').value.length.toLocaleString()} 字符`;
}

/** 图纸上方的红条：这张图不可行时说清哪里不行、怎么办，一项一行（网站文字的规矩：短句、不写内部机制） */
const sorterName = (v) => {
  const el = document.querySelector(`input[name="sorter"][value="${v}"]`);
  return el ? pillText(el) : '';
};
/** 一条毛病（规划器的原文）换成玩家看得懂的「哪里不行」和「怎么办」；认不出的照原文 */
function explainPenalty(msg, kind, advice) {
  const RETRY = '把「搜索力度」调高一档再试。';
  if (kind === 'slow') {
    // 原文（plan/sorter-advice.js）里几根、伸几格写在下面「检查」里，这里只说要多少、现在送得了多少
    const [, group, item, rate, spare, need, have] = msg.match(/^(.+?) 的「(.+?)」.*?每台需 ([\d.]+)\/分(?:，预留 (\d+)% 后需 ([\d.]+)\/分。.*合计 ([\d.]+)\/分)?/) ?? [];
    const why = group ? `分拣器送不过来：做「${group}」的每台工厂，每分钟要 ${rate} 个「${item}」。${have ? `留 ${spare}% 余量要 ${need} 个，现在只能送 ${have} 个。` : ''}` : msg;
    return { why, fix: advice?.current === '2014' ? '已用最高档。请降低产量，或把这道工序拆到另一张蓝图。' : '换更快的分拣器。', sorter: advice?.tier };
  }
  let m;
  if ((m = msg.match(/^(.+?) 的(上|下)侧要接 \d+ 种物品/))) return { why: `「${m[1]}」要接的东西太多，一边放不下这么多分拣器。`, fix: RETRY };
  if (kind === 'tracks') return { why: '工厂之间的带子太多，分拣器够不着（图上红虚线）。', fix: RETRY };
  // 带子的毛病：原文开头是物品名（「X 的高架段…」「X 带上…」「X 找不到…」），写出是哪种物品的带子
  const belt = msg.match(/^(.+?) (?:的高架段|的夹带|带上|找不到|的带子|的喷涂空当)/)?.[1];
  const which = belt ? `「${belt}」的带子` : '有带子';
  if (kind === 'level' || kind === 'route' || kind === 'clash') return { why: `${which}绕不过去，或者撞在一起（图上红虚线）。`, fix: RETRY };
  if (kind === 'power') return { why: '有工厂接不上电（图上红框）。', fix: RETRY };
  if (kind === 'shortfall') return { why: `${belt ? `「${belt}」那条带子` : '有一条带子'}上的东西不够用（图上红虚线）。`, fix: RETRY };
  if (kind === 'spray') return { why: '喷涂机放不下。', fix: RETRY };
  return { why: msg.endsWith('。') ? msg : `${msg}。`, fix: RETRY };
}
/** 排不成、换个设置就能切成块排的（worker/big.js 的 cutHint）：写差哪样。没有「Rust 加速」这个开关、或者它灰掉了，换什么都切不了，不写 */
const cutFix = (d) => (d.cutWhy && RUST_SITE && !rustBroken ? cutPlan({ why: d.cutWhy }) : '');
function fillAlert(d) {
  const box = $('sheet-alert');
  if (d.array || d.feasible) {
    box.hidden = true;
    return;
  }
  const p = d.penalties.find((x) => x.kind !== 'power') ?? d.penalties[0];
  const msg = p?.msg ?? d.validate.errors[0] ?? '';
  const big = d.metrics.factories > 120 || d.metrics.stationFallback;
  const ex = msg ? explainPenalty(msg, p?.kind, d.sorterAdvice) : { why: '', fix: '把「搜索力度」调高一档再试。' };
  // 大线的通用建议不能覆盖分拣器的具体诊断。
  if (big && p?.kind !== 'slow') {
    ex.why ||= '产线太大，一张图排不下。';
    ex.fix = cutFix(d) || '把电路板、处理器这类中间产物设成「外部供应」，分成几张图生成。';
  }
  // 左边黄三角 + 「错误」（上下居中），右边一行错误、一行改法；右边一栏和标题栏第一条分隔线对齐（12/09 用户挑的 A1 再照标注改）
  const tri = '<svg class="al-ico" viewBox="0 0 16 15" aria-hidden="true"><path class="al-tri" d="M8 1 15 14H1Z"/><rect class="al-bang" x="7.2" y="5" width="1.6" height="5"/><rect class="al-bang" x="7.2" y="11.2" width="1.6" height="1.6"/></svg>';
  const fix = ex.sorter ? `<button type="button" class="al-btn" data-sorter="${ex.sorter}">换成${esc(sorterName(ex.sorter))}，重新生成</button>` : `<span>${esc(ex.fix)}</span>`;
  box.innerHTML = `<span class="al-head">${tri}<span>错误</span></span><span class="al-body">${ex.why ? `<span>${esc(ex.why)}</span>` : ''}${fix}</span>`;
  box.hidden = false;
  placeAlert();
}
/**
 * 不可行时图上标哪里（drawing.js 的 faults）：毛病带的位置（worker 的 penalties[].bids / item / leg / ch）换成
 * 要描红框的块（bids）、要画红的分拣器（sorters：块|物品）、要压红虚线的带格（cells：物品:x,y,z）。
 * 分拣器的毛病（太慢、够不着）标那几根分拣器和那几台工厂；带子的毛病标带子，不再把用这种物品的工厂都框上
 */
function faultsOf(d) {
  const f = { bids: new Set(), sorters: new Set(), cells: new Set() };
  const m = d.model;
  const addCells = (item, cells) => cells.forEach(([x, y, z]) => f.cells.add(`${item}:${x},${y},${z}`));
  for (const p of d.penalties ?? []) {
    if (p.leg != null) {
      const l = m.legs.find((q) => q.id === p.leg);
      if (l) addCells(l.itemId, l.cells);
    } else if (p.ch != null) {
      // 通道里带太多：这条通道里的地面带
      for (const s of m.segments) if (s.ch === p.ch) for (let x = Math.min(s.a, s.b); x <= Math.max(s.a, s.b); x++) f.cells.add(`${s.itemId}:${x},${s.y},0`);
    } else if (p.item != null && (p.kind === 'slow' || p.kind === 'tracks')) {
      for (const b of p.bids ?? []) {
        f.bids.add(b);
        f.sorters.add(`${b}|${p.item}`);
      }
    } else if (p.item != null) {
      for (const r of m.routes) if (r.itemId === p.item) addCells(r.itemId, r.cells);
    } else for (const b of p.bids ?? []) f.bids.add(b);
  }
  return f;
}
/** 红条右边一栏对齐标题栏第一条分隔线（左边那格放「错误」，上下左右居中） */
function placeAlert() {
  const box = $('sheet-alert');
  if (box.hidden) return;
  const r = box.getBoundingClientRect();
  const sep = $('sheet-stats').querySelector(':scope > span');
  const head = box.querySelector('.al-head');
  const left = r.left + box.clientLeft;
  const col = sep && !$('sheet-stats').hidden ? sep.getBoundingClientRect().left - left : 0;
  // 窄屏统计换到第二行时对不上，就照内容宽
  // 目标名很长（几个目标）分隔线跑得太靠右时也不对，照内容宽
  box.style.setProperty('--al-col', col >= head.scrollWidth && col <= 240 ? `${col}px` : 'auto');
}
new ResizeObserver(() => placeAlert()).observe($('sheet-alert'));
// 红条里「换成某分拣器，重新生成」：照点下拉框那样换（存设置、别的页面跟着），再生成
$('sheet-alert').addEventListener('click', (e) => {
  const v = e.target.closest('[data-sorter]')?.dataset.sorter;
  const radio = v && document.querySelector(`input[name="sorter"][value="${v}"]`);
  if (!radio) return;
  radio.checked = true;
  radio.dispatchEvent(new Event('change', { bubbles: true }));
  syncOptionSelects();
  $('spec').requestSubmit();
});

const fmt = (n) => (Math.abs(n - Math.round(n)) < 1e-6 ? String(Math.round(n)) : n.toFixed(1));
// 喷透镜时一张图每分钟只吃零点零几份增产剂，不能显示成零。
const arrayRate = (n) => n > 0 && n < 1 ? +n.toPrecision(3) : fmt(n);
const colorOf = (d, itemId) => routeColor(d.model, itemId);

/** 出图后试跑产不够写实际能产多少（worker/judge.js 的 yieldGuard）；多放了工厂的写几台、为什么 */
function flowNotes(d) {
  const li = shortNotes(d, fmt).map((x) => `<li class="err">${esc(x.name)}实际约产 ${x.got}/分，要的是 ${x.rate}。</li>`);
  li.push(...lackNotes(d, fmt).map((t) => `<li class="err">${esc(t)}</li>`));
  const extra = d.feasible ? extraNote(d.extra, sorterName) : '';
  if (extra) li.push(`<li>${extra}</li>`);
  return li;
}

/** 画布标题栏：尺寸、利用率、带数、检查结果，生成完一眼看到 */
function fillSheetStats(d) {
  const m = d.metrics;
  const short = falls(d); // 试跑产不够（worker/judge.js 的 yieldGuard）
  const ok = passes(d);
  const copies = d.array?.plan.engine === 'tower' ? 1 : d.array?.plan.copies;
  const issues = d.check.errors.length + (d.penalties?.length || 0) + d.validate.errors.length + (short ? 1 : 0);
  $('sheet-stats').hidden = false;
  $('sheet-stats').innerHTML =
    `<span><b>${m.width}×${m.height}</b>格</span>` +
    `<span>利用率<b>${Math.round((m.space?.space ?? 0) * 100)}%</b></span>` +
    (copies > 1 ? `<span>要贴 ${copies} 张</span>` : `<span>传送带<b>${m.belts}</b></span>`) +
    (ok ? '<span class="ok">检查通过</span>' : untested(d) ? '<span class="warn" role="button" tabindex="0" title="看下面的「检查」">产量没核对</span>' : `<span class="warn" role="button" tabindex="0" title="看下面的「检查」">需注意 ${issues || ''} 处</span>`);
}

/** 右侧栏两页：楼层（无带蓝图是带子）、用电 */
function railTab(power) {
  const beltless = !!flat && !flat.cross && !flat.mosaic;
  const pages = [['tab-floors', 'floor-list', !power && !beltless], ['tab-belts', 'belt-key', !power && beltless], ['tab-power', 'power-pane', power]];
  for (const [tab, page, on] of pages) {
    $(tab).setAttribute('aria-selected', String(on));
    $(page).hidden = !on;
  }
}
$('tab-floors').addEventListener('click', () => railTab(false));
$('tab-belts').addEventListener('click', () => railTab(false));
$('tab-power').addEventListener('click', () => railTab(true));

function renderFloorNav(d) {
  $('layer-controls').hidden = false;
  $('layer-rail').hidden = false;
  $('tab-floors').hidden = false;
  $('tab-belts').hidden = true;
  railTab(false);
  $('sheet-foot').hidden = false;
  $('result-details').hidden = false;
  $('notes').closest('.panel').hidden = false; // 无带蓝图藏起来的检查
  $('sheet-tools').querySelectorAll('button').forEach((b) => b.disabled = false);
  const cards = [{ z: 'all', name: '总览' }, ...floors.map((f) => ({ z: f.z, name: `L${f.z + 1}` }))];
  $('floor-list').innerHTML = cards.map((f) => {
    const count = f.z === 'all' ? floors.reduce((n, l) => n + l.cells.size, 0) : floorAt(f.z).cells.size;
    const thumb = d.thumbnail ? d.thumbnail(f.z) : drawingSvg(d.model, floors, { level: f.z, mini: true, id: `floor-${f.z}` });
    return `<button type="button" class="floor-card" data-floor="${f.z}" aria-pressed="${f.z === view.level}" aria-label="${f.name}，${count} 个带格"><span class="floor-info"><strong>${f.name}</strong><small>${count ? `${count} 格` : '空'}</small></span><span class="floor-thumb">${thumb}</span></button>`;
  }).join('');
}

function floorStatus({ width, height, rotated }) {
  document.querySelectorAll('[data-floor]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.floor === String(view.level))));
  const all = view.level === 'all';
  if (all && flat?.cross) {
    const { south, north } = flat.cross;
    $('floor-name').textContent = '跨线蓝图';
    $('floor-description').textContent = '下面一块在 46.8° 线南，上面一块在线北；线北格子宽，按实际宽度画';
    $('floor-meta').textContent = `线南 ${south.x}×${south.y}、线北 ${north.x}×${north.y} 格`;
    return;
  }
  const shown = all ? floors : [floorAt(view.level)];
  const count = shown.reduce((n, f) => n + f.cells.size, 0);
  const name = all ? '总览' : `L${view.level + 1}`;
  $('floor-name').textContent = name;
  // 单层图画了别层接着走的那几段淡虚线（drawing.js 的 linkedRuns）时补一句
  $('floor-description').textContent = all ? '实线地面 · 虚线高架' : `${view.level === 0 ? '地面' : '高架'} · z=${view.level}${linkedRuns(floors, view.level).length ? ' · 虚线：别的层' : ''}`;
  $('floor-meta').textContent = `${rotated ? height : width} × ${rotated ? width : height} 格 · ${count} 带格`;
  return name;
}

function drawSheet(d) {
  const box = $('drawing');
  box.classList.add('has-svg');
  const name = floorStatus(d.model);
  const all = view.level === 'all';
  if (all && d.metrics.sorterCounts) {
    for (const [id, qty] of Object.entries(d.metrics.sorterCounts)) {
      if (!qty) continue;
      const tier = document.createElement('strong');
      const label = Number(id) === 2011 ? '普通分拣器' : byId.get(Number(id))?.name;
      tier.textContent = label + ' × ' + qty;
      $('floor-meta').append('　', tier);
    }
  }
  const faults = d.feasible ? null : faultsOf(d);
  box.innerHTML = drawingSvg(d.model, floors, { ...view, label: `${d.title ?? d.target} · ${name} 布线图`, icon: drawIcon, faults });
  viewer.attach(box.querySelector('svg'));
  showRouteInfo();
}

function applyZoom() {
  viewer.refresh();
}
window.addEventListener('resize', applyZoom);
if (typeof ResizeObserver === 'function') new ResizeObserver(applyZoom).observe($('drawing'));
document.querySelectorAll('[data-zoom]').forEach((b) => b.addEventListener('click', () => viewer.fit()));
$('zoom-in').addEventListener('click', () => viewer.zoomBy(1.25));
$('zoom-out').addEventListener('click', () => viewer.zoomBy(0.8));
function expandViewer(expanded) {
  $('sheet').classList.toggle('is-expanded', expanded);
  document.body.classList.toggle('viewer-expanded', expanded);
  $('expand-view').textContent = expanded ? '退出大图' : '大图';
  $('expand-view').setAttribute('aria-pressed', String(expanded));
  viewer.refresh();
}
$('expand-view').addEventListener('click', () => expandViewer(!$('sheet').classList.contains('is-expanded')));
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || document.querySelector('dialog[open]')) return;
  if ($('sheet').classList.contains('is-expanded')) {
    e.preventDefault();
    e.stopPropagation();
    expandViewer(false);
    $('expand-view').focus();
  } else clearRoute();
}, true);
$('floor-list').addEventListener('click', (e) => {
  const b = e.target.closest('[data-floor]');
  if (!b || (!last && !flat?.cross && !flat?.mosaic) || busy) return; // 搜索预览期间楼层导航还是上一张图的
  view.level = b.dataset.floor === 'all' ? 'all' : Number(b.dataset.floor);
  view.selected = '';
  view.focus = '';
  view.factory = '';
  if (flat?.mosaic) {
    flat.sheet.setLevel(view.level);
    floorStatus(flat.stats);
  } else if (flat?.cross) {
    const box = $('drawing');
    box.querySelector('.bl-routes').innerHTML = flat.belts(view.level);
    box.querySelector('.bl-base').setAttribute('opacity', view.level > 0 ? '0.25' : '1');
    box.querySelector('.bl-marks').style.display = view.level > 0 ? 'none' : '';
    floorStatus(flat.stats);
  } else drawSheet(last);
});
$('floor-list').addEventListener('keydown', (e) => {
  if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
  const buttons = [...$('floor-list').querySelectorAll('button')];
  const index = buttons.indexOf(e.target.closest('button'));
  if (index < 0) return;
  e.preventDefault();
  const next = e.key === 'Home' ? 0 : e.key === 'End' ? buttons.length - 1 : (index + (['ArrowUp', 'ArrowLeft'].includes(e.key) ? -1 : 1) + buttons.length) % buttons.length;
  buttons[next].focus();
  buttons[next].click();
});
function selectRoute(id) {
  if (busy) return; // 搜索预览期间 floors 还是上一张图的，点线路不响应
  const [z, index] = id.split(':').map(Number);
  const run = floorAt(z)?.runs[index];
  if (!last || !run) return;
  view.selected = id;
  view.focus = String(run.itemId);
  view.factory = '';
  drawSheet(last);
  $('drawing').focus({ preventScroll: true });
}
/** 单击工厂：简介框（和线路简介同一个）里写它的介绍，就是图上悬停提示那段字；原来选着的线路取消 */
function selectFactory(hint) {
  if (busy || !last) return; // 和点线路一样：搜索预览期间、看整张拼接图时不响应
  view.factory = hint;
  if (!view.selected) return showRouteInfo();
  view.selected = '';
  view.focus = '';
  drawSheet(last); // 去掉线路的高亮，顺带写简介框
}
function clearRoute() {
  $('route-info').hidden = true;
  view.factory = '';
  if (view.station != null || view.machine != null) {
    view.station = null;
    view.machine = null;
    renderStation();
  }
  if (!view.selected) return;
  view.selected = '';
  view.focus = '';
  if (last && !busy) drawSheet(last); // 搜索预览期间别把上一张图画回来
}
// ---------- 物流站简介（照游戏里星际物流站的面板）：单击图上的站，图纸右上角上面是站口示意，下面存储的 5 格一格一行——
// 物品、上限滑条、右边「本地 / 星际」两个按钮（点一下按 供应 → 需求 → 仓储 轮换），左边一道色条是星际那头的供需；再下面「物流站设置」
// （充能功率、路程、起送量、轨道采集器、翘曲器必备）。改了就让后台改这张蓝图（worker/station.js 的 patchStation），蓝图字符串跟着换。
// 翘曲器格、增产剂格、整站设置改过的记进设置（state.stationPrefs），以后出蓝图都照这个设（blueprint.js 的 opt.stationPrefs）；整站设置整张图的站一起改。
const stationData = () => last ?? flat;
let patchId = 0;
let patchChain = Promise.resolve(); // 一次改一处，按顺序来：后一次在前一次改好的字符串上改
function selectStation(k) {
  if (busy || !stationData()?.stationCfg?.[k]) return;
  view.station = k;
  view.machine = null;
  renderStation();
}
// ---------- 工厂小窗（熔炉、制造台不塞进线路简介框，做成物流站那样的小窗）：单击图上的工厂，图纸右上角写
// 把什么做成什么（原料、产物的图标和数量，每台每分钟多少）、这组几台共多少，这台机器的分拣器示意（带子那头画物品），每根分拣器从哪条带取、
// 放到哪条带，传送带、分拣器是哪一级
function selectMachine(key) {
  if (busy || !last) return;
  view.machine = key;
  view.station = null;
  renderStation();
}
/** 第 ri 行第 gi 组第 i 台：组、中心、占地框，和接在它上面的分拣器（和 drawing.js 的 pivotY 同一个判法） */
function machineOf(key) {
  const [ri, gi, i] = key.split(':').map(Number);
  const row = last?.model.rows[ri];
  const g = row?.groups[gi];
  if (!g?.recipe) return null;
  const cx = g.centers[i];
  const fp = footprint(g);
  const cy = row.cy + fp.dy;
  const box = { x0: cx - fp.w / 2, x1: cx + fp.w / 2, y0: cy - fp.h / 2, y1: cy + fp.h / 2 };
  const sorters = last.model.sorters.filter((so) => so.factoryItem === g.item && so.x >= box.x0 - 0.01 && so.x <= box.x1 + 0.01 && so.y0 >= box.y0 - 0.5 && so.y0 <= box.y1 + 0.5);
  return { g, i, cx, cy, fp, box, sorters };
}
/** 这台机器和它的分拣器：机器框写标号，每根分拣器从框边伸到带子那格，带子那头画物品图标，箭头朝搬的方向；竖排的图跟着转 90° */
function machineDiagram(m, label) {
  const { fp, cx, cy, sorters } = m;
  const ys = sorters.map((so) => so.y1 - cy);
  const top = Math.max(fp.h / 2, ...ys) + 1.1;
  const bottom = Math.min(-fp.h / 2, ...ys) - 1.1;
  const half = Math.max(fp.w / 2, ...sorters.map((so) => Math.abs((so.x1 ?? so.x) - cx))) + 1.1;
  const parts = sorters.map((so) => {
    const name = byId.get(so.itemId)?.name ?? '';
    if (so.x1 != null) {
      // 横着的（研究站夹带的侧面分拣器）：从框的左边或右边伸到夹带那一列
      const y = -(so.y0 - cy);
      const edge = so.x1 > so.x ? fp.w / 2 : -fp.w / 2;
      const belt = so.x1 - cx;
      const mid = (edge + belt) / 2;
      const k = Math.sign(so.io === 'out' ? belt - edge : edge - belt) || 1;
      return `<g><title>${so.io === 'out' ? '出料' : '取料'} · ${esc(name)}</title><path d="M${edge} ${y}H${belt}" stroke="#dbe8f7" stroke-width="0.09"/><path d="M${mid - 0.12 * k} ${y - 0.18}L${mid + 0.1 * k} ${y}L${mid - 0.12 * k} ${y + 0.18}" fill="none" stroke="#dbe8f7" stroke-width="0.08"/><g transform="translate(${belt} ${y}) scale(1.35)">${drawIcon(so.itemId) ?? ''}</g></g>`;
    }
    const x = so.x - cx;
    const edge = so.y1 > so.y0 ? -fp.h / 2 : fp.h / 2; // 画图 y 向下：带子在上面时从框上边出去
    const belt = -(so.y1 - cy);
    const out = so.io === 'out';
    const mid = (edge + belt) / 2;
    const k = Math.sign(out ? belt - edge : edge - belt) || 1;
    return `<g><title>${out ? '出料' : '取料'} · ${esc(name)}</title><path d="M${x} ${edge}V${belt}" stroke="#dbe8f7" stroke-width="0.09"/><path d="M${x - 0.18} ${mid - 0.12 * k}L${x} ${mid + 0.1 * k}L${x + 0.18} ${mid - 0.12 * k}" fill="none" stroke="#dbe8f7" stroke-width="0.08"/><g transform="translate(${x} ${belt}) scale(1.35)">${drawIcon(so.itemId) ?? ''}</g></g>`;
  });
  const W = 2 * half;
  const H = top - bottom;
  return `<svg class="mc-map" viewBox="${-half} ${-top} ${W} ${H}" style="aspect-ratio:${W}/${H}" aria-hidden="true"><g${last.model.rotated ? ' transform="rotate(90)"' : ''}><path d="M${-fp.w / 2} ${-fp.h / 2}h${fp.w}v${fp.h}h${-fp.w}Z" fill="#112f52" stroke="#cfe0f2" stroke-width="0.09"/>${parts.join('')}</g><text y="0.3" text-anchor="middle" font-size="0.85" fill="#e6f0ff" font-weight="500">${esc(label)}</text></svg>`;
}
function renderMachine() {
  const box = $('machine-info');
  const m = view.machine != null && last ? machineOf(view.machine) : null;
  box.hidden = !m;
  if (!m) return;
  const { g, i, sorters } = m;
  const r = g.recipe;
  const no = numberOf(g, i);
  $('machine-title').innerHTML = `${pic(byId.get(g.recipe.outputs[0].id) ?? { name: g.item })}<span>${esc(g.item)}</span><small>${esc(g.letter)}${no}</small>`;
  const tile = (x, rate) => {
    const it = byId.get(x.id) ?? { name: String(x.id) };
    return `<div class="mc-tile" title="${esc(it.name)}"><span class="mc-ico">${pic(it)}<b>×${x.count}</b></span><small>${rate != null ? `${fmt(rate)}/分` : ''}</small></div>`;
  };
  const ins = r.inputs.map((x) => tile(x, x.count * r.crafts)).join('');
  const outs = r.outputs.map((x) => tile(x, x.rate)).join('');
  const main = r.outputs.find((x) => byId.get(x.id)?.name === g.item) ?? r.outputs[0];
  const levels = g.levels > 1 ? `（每叠 ${g.levels} 层）` : '';
  const side = (so) => (so.x1 != null ? (so.x1 > so.x ? '右边' : '左边') : so.y1 > so.y0 ? '上边' : '下边'); // x1：横着的侧面分拣器（研究站夹带）
  const list = sorters
    .slice()
    .sort((a, b) => (a.io === b.io ? a.x - b.x : a.io === 'in' ? -1 : 1))
    .map((so) => {
      const name = byId.get(so.itemId)?.name ?? '';
      const gear = so.sorterId ? [so.sorterId, so.beltId].map((id) => byId.get(id)?.name).filter(Boolean).join(' · ') : '';
      return `<li>${pic(byId.get(so.itemId) ?? { name })}<span>${so.io === 'out' ? `放到${side(so)}的 <b>${esc(name)}</b> 带上` : `从${side(so)}的 <b>${esc(name)}</b> 带上取`}${gear ? `<br>${esc(gear)}` : ''}</span><small>${so.len ? `长 ${so.len}` : ''}</small></li>`;
    })
    .join('');
  $('machine-body').innerHTML =
    `<p class="mc-sub">${esc(g.factory)} · 这组 ${g.groupCount} 台${levels}</p>` +
    `<div class="mc-recipe">${ins}<span class="mc-arrow">→</span>${outs}</div>` +
    `<p class="mc-sub">${esc(r.name)} · 每次 ${fmt(r.time)} 秒 · 每台出 ${esc(g.item)} <b class="num">${fmt(main.rate ?? 0)}</b>/分，这组共 <b class="num">${fmt((main.rate ?? 0) * g.groupCount)}</b>/分</p>` +
    machineDiagram(m, `${g.letter} ${no}`) +
    `<ul class="mc-list">${list || '<li>没有分拣器</li>'}</ul>` +
    (sorters.some((so) => so.sorterId) ? '' : `<p class="st-note">分拣器：${esc(last.parts?.sorter ?? '')} · 传送带：${esc(last.parts?.belt ?? '')}</p>`);
}
/** 这台是同一个标号里的第几台（和图上的编号一样：从上往下一行行、每行从左往右） */
function numberOf(g, i) {
  const all = [];
  for (const row of last.model.rows) for (const x of row.groups) if (x.letter === g.letter) x.centers.forEach((cx, j) => all.push({ x, j, cy: row.cy, cx }));
  all.sort((a, b) => (last.model.rotated ? a.cx - b.cx || a.cy - b.cy : b.cy - a.cy || a.cx - b.cx));
  return all.findIndex((q) => q.x === g && q.j === i) + 1;
}
function renderStation() {
  renderMachine(); // 两个小窗共用一个位置：开着哪个画哪个
  const box = $('station-info');
  const k = view.station;
  const cfg = k != null ? stationData()?.stationCfg?.[k] : null;
  box.hidden = !cfg;
  if (!cfg) return;
  $('station-title').textContent = `物流站 T${k + 1}`;
  $('station-body').innerHTML = stationPanel(cfg, {
    label: `T${k + 1}`,
    nameOf: (id) => byId.get(id)?.name ?? '',
    pic: (id) => pic(byId.get(id) ?? { name: String(id) }),
    drawIcon: (id) => drawIcon(id) ?? '',
    turn: flat ? flat.turns[k] : last?.model?.rotated ? 1 : 0,
    remember: true,
    setsNote: '整张图的站一起改，会记住',
  });
  fillSliders($('station-body'));
}
$('close-station').addEventListener('click', () => {
  view.station = null;
  renderStation();
});
$('close-machine').addEventListener('click', () => {
  view.machine = null;
  renderStation();
});
/** 把改动交给后台改蓝图（排队，一次一处）：storage 第 i 格的新设置，或整站设置 set */
function patchStationOf(d, k, storage, set) {
  patchChain = patchChain
    .then(
      () =>
        new Promise((resolve) => {
          const id = ++patchId;
          patchWaiters.set(id, resolve);
          send({ type: 'patch', id, str: d.blueprint, k, storage, set });
        }),
    )
    .then((r) => {
      if (r.error) {
        setStatus(`改物流站设置没成功：${r.error}`, true);
        if (last === d && view.station === k) renderStation(); // 改回蓝图里的值
        return false;
      }
      d.blueprint = r.blueprint;
      d.stationCfg = r.stationCfg;
      if (r.charge && d.energy && (d === last || d === flat)) {
        Object.assign(d.energy, r.charge);
        fillPowerCard(d.energy);
      }
      if (d === flat) {
        d.text = r.blueprint;
        zoneStale();
        fillFlatPorts();
        return;
      }
      if (last !== d) return; // 又生成了一张，这张不显示了
      // 面板不重画（滑条、按钮已经是新值，重画会丢焦点），只换蓝图字符串和「接口」那栏
      $('bp').value = outBlueprint(d.blueprint);
      $('bp-meta').textContent = `${$('bp').value.length.toLocaleString()} 字符`;
      fillPorts(d);
    });
  const pending = d.pendingStation = patchChain;
  pending.then(() => {
    if (d.pendingStation === pending) delete d.pendingStation;
  });
}
/** 存储第 i 格改了：交给后台改蓝图；翘曲器、增产剂那格记住 */
function storageChanged(i, x) {
  const k = view.station;
  const d = stationData();
  if (k == null || !d) return;
  const val = { localRole: x.localRole, remoteRole: x.remoteRole ?? x.localRole, max: x.max };
  const itemId = d.stationCfg[k].storage[i].itemId;
  const keep = itemId === 1210 ? 'warper' : SPRAY_IDS.includes(itemId) ? 'spray' : null;
  if (keep) {
    state.stationPrefs = { ...state.stationPrefs, [keep]: val };
    saveSettings();
  }
  if (d === flat) flat.edits = { ...flat.edits, [k]: { ...flat.edits?.[k], [itemId]: val } }; // 拖过以后复制会重出一张，照这个再改
  patchStationOf(d, k, d.stationCfg[k].storage.map((_, j) => (j === i ? val : null)), null);
}
wireStationPanel($('station-body'), {
  onStorage: storageChanged,
  onSet(key, v) {
    const d = stationData();
    if (!d || view.station == null) return;
    state.stationPrefs = { ...state.stationPrefs, station: { ...state.stationPrefs?.station, [key]: v } };
    saveSettings();
    patchStationOf(d, view.station, [], { [key]: v });
  },
});

/** 简介框：选着线路写线路简介，选着工厂写工厂的介绍 */
function showRouteInfo() {
  const [z, index] = view.selected.split(':').map(Number);
  const run = view.selected && floorAt(z)?.runs[index];
  const info = $('route-info');
  info.hidden = !run && !view.factory;
  if (view.factory) {
    // 悬停提示按「 · 」分段：第一段（物品或建筑名）当标题，后面一段一行；色条用工厂轮廓的白线色
    const [name, ...rest] = view.factory.split(' · ');
    $('route-title').textContent = name;
    info.style.setProperty('--route-color', LINE);
    $('route-body').innerHTML = rest.map((s) => `<p>${esc(s)}</p>`).join('');
    return;
  }
  if (!run) return;
  const model = last.model;
  const item = model.items[run.itemId];
  const point = ([x, y]) => `(${x + (model.origin?.x ?? 0)}, ${y + (model.origin?.y ?? 0)})`;
  const sources = [...new Set(model.sorters.filter((s) => s.itemId === run.itemId && s.io === 'out').map((s) => s.factoryItem).filter(Boolean))];
  const consumers = [...new Set(model.sorters.filter((s) => s.itemId === run.itemId && s.io === 'in').map((s) => s.factoryItem).filter(Boolean))];
  const line = (label, value) => `<dt>${label}</dt><dd>${esc(value)}</dd>`;
  const vias = floorAt(z).vias.filter((v) => v.itemId === run.itemId && run.cells.some(([x, y]) => x === v.x && y === v.y));
  // 坡不记升降点（drawing.js 的 sliceRoutes）：前一段、后一段是坡接过来的也写上（往上走的段记 from，往下走的段记 to）
  const after = floors.flatMap((f) => f.runs).find((r) => r.prev === run);
  const slopes = [run.from || run.prev?.to ? run.prev : null, run.to || after?.from ? after : null].filter(Boolean).map((r) => r.z);
  const nextLevels = [...new Set([...vias.map((v) => v.to), ...slopes].map((l) => `L${l + 1}`))];
  $('route-title').textContent = item.name;
  info.style.setProperty('--route-color', routeColor(model, run.itemId));
  $('route-body').innerHTML = '<dl>' + line('当前线段', `L${z + 1} · ${run.cells.length} 格${nextLevels.length ? ` · 接 ${nextLevels.join('、')}` : ''}`)
    + line('输送方向', `${point(run.cells[0])} → ${point(run.cells.at(-1))}`)
    + (run.beltId ? line('传送带', `${byId.get(run.beltId)?.name ?? ''} · ${BELT_PER_MIN[run.beltId - 2000]}/分`) : '')
    + (item.rate === null ? '' : line('产线总量', `${fmt(item.rate)}/分`))
    + line('物料来源', sources.length ? sources.map((name) => `${name}产线`).join('、') : model.stations.length ? '物流站输入' : '外部输入')
    + (item.rate === null ? '' : line('用于生产', consumers.length ? consumers.join('、') : '成品送出')) + '</dl>';
}
$('close-route').addEventListener('click', clearRoute);
$('layer-controls').addEventListener('change', (e) => {
  if (!e.target.dataset.overlay || !last || busy) return;
  view[e.target.dataset.overlay] = e.target.checked;
  if (!view.buildings) view.factory = ''; // 建筑不画了，工厂的介绍也收起
  drawSheet(last);
});

function fillLegend(d) {
  $('legend').innerHTML = Object.entries(d.model.items).map(([id, it]) => `<li><span class="sw" style="--c:${colorOf(d, id)}"></span><span>${esc(it.name)}</span>${it.rate === null ? '' : `<span class="legend-rate">${d.array ? arrayRate(it.rate) : fmt(it.rate)}<small>/分</small></span>`}</li>`).join('');
  $('factory-legend').innerHTML = d.groups.map((g) => `<span><b>${g.letter}</b>${esc(g.item)} <small>×${g.count}${g.levels > 1 ? ` 叠×${g.levels} 层` : ''}</small></span>`).join('');
}

function fillTitleBlock(d) {
  const m = d.metrics;
  const top = floors.filter((f) => f.cells.size).at(-1)?.z ?? 0;
  $('titleblock').hidden = false;
  $('titleblock').innerHTML = `
    <caption>DRAWING DATA / 图纸参数</caption>
    <tr><th>产线</th><td class="wide" colspan="3">${esc(d.title ?? `${d.target} ${fmt(d.rate)}/分`)}</td></tr>
    <tr><th>尺寸</th><td>${m.width} × ${m.height}</td><th>面积</th><td>${m.area}</td></tr>
    <tr><th>空间利用率</th><td>${Math.round((m.space?.space ?? 0) * 100)}%</td><th>工厂</th><td>${m.factories}</td></tr>
    <tr><th>传送带</th><td>${m.belts}</td><th>分拣器</th><td>${m.sorters}</td></tr>${
      top > 0
        ? `<tr><th>高架</th><td class="wide" colspan="3">最高 L${top + 1}</td></tr>`
        : ''
    }${
      m.power ? `<tr><th>供电</th><td class="wide" colspan="3">${esc(m.power.name)} ${m.power.count} 座</td></tr>` : ''
    }${
      d.energy ? `<tr><th>用电</th><td class="wide" colspan="3">待机 ${esc(d.energy.idleText)} · 工作 ${esc(d.energy.workText)}${d.energy.sprayText ? ` · 喷涂另加 ${esc(d.energy.sprayText)}` : ''}</td></tr>` : ''
    }`;
}

function fillPorts(d) {
  if (d.stations?.length) {
    // 物流站居中：按站列出存储与站口
    const roleTxt = (r) => (r === 'supply' ? '供应' : r === 'warper' ? '星际需求' : '需求');
    // 蓝图里实际的设置（物流站简介里可能改过）：本地、星际一样就写一个，不一样分开写
    const cfgTxt = (x) => (x.localRole === x.remoteRole ? ROLE_NAMES[x.localRole] : `本地${ROLE_NAMES[x.localRole]}、星际${ROLE_NAMES[x.remoteRole]}`);
    $('ports').innerHTML = d.stations
      .map((st, k) => {
        const cfg = d.stationCfg?.[k]?.storage.filter((x) => x.itemId);
        const items = cfg?.length ? cfg.map((x) => `${esc(byId.get(x.itemId)?.name ?? x.itemId)}（${cfgTxt(x)}，上限 ${x.max}）`).join('、') : st.items.map((it) => `${esc(it.name)}（${roleTxt(it.role)}）`).join('、');
        const ps = st.ports
          .slice()
          .sort((a, b) => a.slot - b.slot)
          .map((p) => `${p.slot} 号口${p.dir === 'out' ? '出' : '进'} ${esc(p.item)}`)
          .join('，');
        return `<li>物流站 ${k + 1}（中心第 <span class="num">${st.x}</span> 列、第 <span class="num">${st.y}</span> 行）：${items}。${ps}</li>`;
      })
      .join('');
    return;
  }
  if (d.array && d.ports.length) {
    $('ports').innerHTML = d.ports.map((p) => `<li>${p.kind === 'in' ? '原料入口' : '成品出口'} · ${esc(p.item)} ${arrayRate(p.rate)}/分</li>`).join('');
    return;
  }
  const lines = d.ports
    .sort((a, b) => (a.kind === b.kind ? b.y - a.y : a.kind === 'in' ? -1 : 1))
    .map((p) =>
      p.kind === 'in'
        ? `<li>${esc(p.item)} <span class="num">${fmt(p.rate)}</span>/分，从${p.side}边第 <span class="num">${p.y}</span> ${p.unit ?? '行'}送入</li>`
        : `<li>成品 ${esc(p.item)} <span class="num">${fmt(p.rate)}</span>/分，从${p.side}边第 <span class="num">${p.y}</span> ${p.unit ?? '行'}出来</li>`,
    );
  $('ports').innerHTML = lines.join('') || '<li>没有外部接口。</li>';
}

/** 按哪片纬度排的（结果的 zone）：检查栏写一句，贴的时候别转 90°；直接生成、阵列、一塔一物都用 */
function zoneNote(d) {
  // 继续优化、复制等操作会覆盖状态栏；高图的粘贴限制要一直留在检查栏。
  if (d.tall) return `<li class="err">这张高 ${esc(d.tall.rows)} 行，高纬度贴不下，只能贴在赤道附近。</li>`;
  if (d.reach) return `<li>能贴到南北纬 ${d.reach}°。粘贴时别转向。</li>`;
  if (d.zone && d.array && d.ports.length) return '<li>粘贴时别转向。</li>';
  if (d.zone) return `<li>按${esc(d.zone.name)}（${d.zone.from}°~${d.zone.to}°）最窄的格子排的：贴的时候别转 90°，东西向的间距是照这个方向留的。</li>`;
  return '';
}
function surplusNotes(d) {
  return (d.byproducts ?? []).filter((b) => b.extra).map((b) => `<li>多出${esc(b.name)} ${smallRate(b.rate, fmt)}/分，要运走，不然会堵。</li>`);
}

function fillNotes(d) {
  const li = [];
  if (d.array) {
    // 分馏塔阵列：说明换成它自己的
    for (const e of d.check.errors) li.push(`<li class="err">${esc(e)}</li>`);
    if (d.check.warnings.length) console.info('[dsp-handcraft] 检查提醒：\n' + d.check.warnings.map((x) => `- ${x}`).join('\n'));
    for (const n of d.array.notes) li.push(`<li>${esc(n)}</li>`);
    li.push(zoneNote(d));
    if (d.array.legend != null) {
      if (d.array.legend) li.push(`<li>${esc(d.array.legend)}</li>`);
    }
    else if (d.array.plan?.engine === 'anneal') li.push('<li>图中字母是各个氢循环（每个接物流站一个出站口、一个进站口）；三角指向分馏塔的产物口。半层的是重氢跨过回程带的那一节，1 层的是增产剂带，分在 L2、L3 查看。</li>');
    else li.push('<li>图中 A~D 是四个氢循环（各接物流站一个出站口）；三角指向分馏塔的产物口。原图的高架有两种高度（0.5 和 1 层），分在 L2、L3 查看。</li>');
    $('notes').innerHTML = li.join('');
    return;
  }
  // 只写玩家要知道、要动手的；规划器自己的过程和来由打到控制台（开发者工具里看），不占页面
  const dev = [];
  if (passes(d)) li.push('<li class="ok">检查通过。</li>');
  else if (untested(d) && !thin(d)) li.push('<li>产量没核对。</li>');
  li.push(...flowNotes(d));
  dev.push(...d.check.warnings);
  // 排不出可行的图时：图纸上方的红条已经说了怎么办，这里按问题种类合并成几行（几处、举一个例子），明细进控制台。
  // 图本身可行、出蓝图检查却报错（那是 bug）时照常逐条列出来
  const PEN = { tracks: '通道里带子太多，分拣器够不着', slots: '工厂一侧要接的物品超过分拣器位', shortfall: '有工厂取不到料', clash: '上下两行的分拣器撞在同一列', slow: '分拣器不够快', belt: '带子流量超过单条带运力', level: '高架叠不下', route: '有带子接不上', spray: '有带子留不出喷涂机的位置', power: '有工厂不在供电范围内', width: '超过宽度上限', height: '超过长度上限', aspect: '长宽比超过上限', long: '有带子超过长度上限', fill: '工厂行没排满' };
  const kinds = new Map();
  for (const p of d.penalties) {
    const k = kinds.get(p.kind) ?? { n: 0, msg: p.msg };
    k.n++;
    kinds.set(p.kind, k);
  }
  const hard = [...kinds].filter(([k]) => !['aspect', 'long', 'fill'].includes(k)).sort((a, b) => b[1].n - a[1].n);
  for (const [k, v] of hard.slice(0, 4)) li.push(`<li class="err">${PEN[k] ?? k}${v.n > 1 ? `（${v.n} 处）` : ''}，比如：${k === 'slow' ? `<span>${esc(v.msg)}</span>` : esc(v.msg)}</li>`);
  if (hard.length > 4) li.push(`<li class="err">还有 ${hard.slice(4).map(([k]) => PEN[k] ?? k).join('、')}。</li>`);
  for (const k of ['aspect', 'long']) if (kinds.has(k)) li.push(`<li>${esc(kinds.get(k).msg)}</li>`);
  dev.push(...d.penalties.map((p) => p.msg));
  if (d.feasible) {
    for (const e of d.check.errors) li.push(`<li class="err">${esc(e)}</li>`);
    for (const e of d.validate.errors) li.push(`<li class="err">${esc(e)}</li>`);
  } else {
    if (d.check.errors.length) li.push(`<li class="err">贴进游戏会有 ${d.check.errors.length} 处断带、分拣器够不着这类问题。</li>`);
    dev.push(...d.check.errors, ...d.validate.errors);
  }
  if (d.metrics.stationFallback) li.push('<li class="err">物流站没放进空地，改成了靠左侧站列。可以在「外部供应」里拆出一部分再试。</li>');
  if (d.metrics.coreSwitch) dev.push(`内核：排版内核搜了 ${d.metrics.coreSwitch.segments} 段还不可行，换主干内核${d.metrics.coreSwitch.warm ? '从排版内核最好那张接着排（热启动）' : '从头排了一遍'}`);
  else if (d.metrics.core === 'typeset') dev.push('内核：排版内核');
  // 规划前给拆带凑不齐的组多放的台数（src/plan/splitfit.js）
  for (const s of d.metrics.splitFit ?? []) dev.push(`拆带凑整：${s.item} 多放 ${s.to - s.from} 台${s.factory}（${s.from} → ${s.to}），分 ${s.belts} 条带才凑得齐`);
  if (!d.feasible && cutFix(d)) li.push(`<li class="err">产线太大，一张图排不下。</li><li class="err">${esc(cutFix(d))}</li>`);
  else if (!d.feasible && d.metrics.factories > 120) li.push(`<li class="err">产线太大，排不下。可以在「外部供应」里把电路板、处理器这类中间产物设为外部供应，分开生成。</li>`);
  // 要超级磁场的：原地竖直升降（垂直传送带）、一格升一层的陡坡（worker/describe.js 的 steep）
  const tech = [d.metrics.lifted && '直上直下的垂直传送带', d.metrics.steep && '一格升一层的陡坡'].filter(Boolean);
  if (tech.length && !d.metrics.noLift) li.push(`<li>用到${tech.join('和')}，前期没解锁「超级磁场发生器」时建不了。</li>`);
  if (d.metrics.noLift) dev.push('按没解锁「超级磁场发生器」出图（全部选了最低配置）：不用垂直传送带，高架升降走每格半层的坡；带上不放自动集装机');
  // 传送带重走（src/plan/reroute.js 的守门）：第几次换上，或者每次差在哪几项（why 每项一次尝试，键换成中文）
  const rr = d.metrics.reroute;
  if (rr?.tried) {
    const RR = { nodes: '带节', air: '离地', lifts: '原地升降', top: '最高层', stacked: '叠格', meet: '相遇', turns: '拐弯', area: '面积', finalCost: '最终代价' };
    const why = rr.why.map((w) => w.split('，').map((s) => s.replace(/^[a-zA-Z]+/, (k) => RR[k] ?? k)).join('，')).join('；');
    dev.push(rr.used ? `重走传送带：第 ${rr.used} 次换上（${rr.ms} 毫秒）` : `重走传送带：留了原图，${why}（${rr.ms} 毫秒）`);
  }
  if (!d.metrics.power) li.push('<li>没放供电，贴好后自己补。</li>');
  li.push(zoneNote(d));
  const ad = d.addons;
  if (ad?.spray) {
    // 增产剂从哪进：只说哪几座物流站（站口编号进控制台），没有站时从边缘入口
    const st = [...new Set((ad.lines ?? []).map((x) => x.match(/^物流站 (\d+)/)?.[1]).filter(Boolean))];
    const where = st.length ? `物流站 ${st.join('、')} 里放增产剂` : '增产剂从边缘的入口送进来';
    li.push(`<li>${where}，约 ${fmt(ad.spray.rate)}/分。</li>`);
    dev.push(`增产剂带 ${ad.lines?.length ?? 0} 条：${(ad.lines ?? []).join('、')}；吃到增产的配方：${ad.spray.units.join('、')}`);
  }
  if (ad?.warper) li.push(warperNote(ad.warper));
  dev.push(...(ad?.notes ?? []));
  li.push(...surplusNotes(d));
  const by = (d.byproducts ?? []).filter((b) => !b.extra);
  if (by.length)
    li.push(`<li>副产物 ${by.map((b) => `${esc(b.name)} ${fmt(b.rate)}/分`).join('、')} 单独一条带送出${d.stations?.length ? '进物流站' : '，要接走，不然会堵'}。</li>`);
  if (dev.length) console.info('[dsp-handcraft] 规划细节：\n' + dev.map((x) => `- ${x}`).join('\n'));
  $('notes').innerHTML = li.join('');
}
/**
 * 右侧栏「用电」一页：待机、工作、喷涂另加、最大；最大用电按额定功率折成几台发电设施；有物流站时说一句充电另算。
 * e：结果的 energy（拼接成一张时是各块加起来的），没有就藏起这一页
 */
function fillPowerCard(e) {
  const box = $('power-pane');
  $('tab-power').hidden = !e;
  if (!e) {
    railTab(false);
    return (box.innerHTML = '');
  }
  const row = (k, v) => `<dt>${k}</dt><dd>${esc(v)}</dd>`;
  box.innerHTML =
    `<dl>${row('待机', e.idleText)}${row('工作', e.workText)}${e.sprayText ? row('喷涂另加', e.sprayText) : ''}${row('最大约', e.maxText)}</dl>` +
    `<table><caption>按额定功率要</caption>${e.gens.map((g) => `<tr><th>${esc(g.name)}</th><td>${g.n.toFixed(2)} ${esc(g.unit)}</td></tr>`).join('')}</table>` +
    (e.stations ? `<p>物流站充电另算（${e.stations} 座最多 ${esc(e.stationChargeText)}，电存满后就很少）</p>` : '');
}

/** 写进剪贴板；text 还没出来（Promise，复制时才重出的无带蓝图）时点下去那一刻就交给剪贴板等它：过了点击那一下，有的浏览器不让写 */
async function writeClipboard(text) {
  if (typeof text !== 'string' && typeof ClipboardItem === 'function' && navigator.clipboard?.write) {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'text/plain': text.then((t) => new Blob([t], { type: 'text/plain' })) })]);
      return;
    } catch {
      // 等不了的浏览器：出来了再写
    }
  }
  const t = await text;
  try {
    await navigator.clipboard.writeText(t);
  } catch {
    $('bp').value = t;
    $('bp').select();
    document.execCommand('copy');
  }
}
// 站设置还在排队时，复制和保存都等这一张写完。复制仍在点击时就把 Promise 交给浏览器。
function pendingBlueprint() {
  const d = stationData();
  if (!d?.pendingStation) return zoneMoved() ? regenFlat() : null;
  return d.pendingStation.then(ok => {
    if (ok === false || d !== stationData()) throw new Error('物流站设置未写入当前蓝图');
    return zoneMoved() ? regenFlat() : d.blueprint;
  });
}
$('copy').addEventListener('click', async () => {
  const fresh = pendingBlueprint();
  // 无带蓝图拖过要重出一张（几秒）：按钮里走进度条、转圈，出来了再写剪贴板
  const loading = (on) => {
    for (const b of [$('copy'), $('copy-top')]) {
      b.classList.toggle('is-loading', on);
      b.setAttribute('aria-busy', String(on));
    }
  };
  if (fresh) {
    loading(true);
    for (const b of [$('copy'), $('copy-top')]) b.textContent = '复制中…';
  }
  try {
    await writeClipboard(fresh ? fresh.then(outBlueprint) : $('bp').value);
  } catch (err) {
    loading(false);
    for (const b of [$('copy'), $('copy-top')]) b.textContent = '复制蓝图';
    setStatus(flat && !flat.mosaic ? `无带蓝图没生成出来：${err.message}` : `改物流站设置没成功：${err.message}`, true);
    return;
  }
  loading(false);
  for (const b of [$('copy'), $('copy-top')]) b.textContent = '已复制';
  if (shownSeq && copiedSeq !== shownSeq) {
    copiedSeq = shownSeq;
    events.send('copy', { seq: shownSeq });
  }
  if (flat && !flat.mosaic) window.dispatchEvent(new CustomEvent('dsphc-done', { detail: { targets: flat.targets, ok: !flat.issues.length, kind: 'beltless' } }));
  showLike();
  setTimeout(() => {
    for (const b of [$('copy'), $('copy-top')]) b.textContent = '复制蓝图';
  }, 2000);
});
$('copy-top').addEventListener('click', () => $('copy').click());
// 「存为文件」（图纸上点右键那个小菜单的一项，share-image.js 的 wireImageMenu 调）：把复制出来的那一串原样存成 .txt
// （游戏的蓝图文件夹认这个，预览器「打开文件」也能读），在浏览器里生成，不经过服务器。文件名照图纸标题（产物和产量）；
// 无带蓝图拖过的同复制，照拖到的地方重出一张再存。存了返回 true；还没有蓝图字符串、重出失败（状态栏写一条）返回 false
async function saveBlueprintFile() {
  const fresh = pendingBlueprint();
  let text;
  try {
    text = fresh ? outBlueprint(await fresh) : $('bp').value;
  } catch (err) {
    setStatus(flat && !flat.mosaic ? `无带蓝图没生成出来：${err.message}` : `改物流站设置没成功：${err.message}`, true);
    return false;
  }
  if (!text) return false;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  a.download = fileNameOf($('sheet-name').textContent.replace(/\s*·\s*/g, ' '), '.txt');
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  if (shownSeq && savedSeq !== shownSeq) {
    savedSeq = shownSeq;
    events.send('copy', { seq: shownSeq, detail: 'file' });
  }
  return true;
}
// 页头四个工具里的「蓝图预览器」：在这个标签页里跳过去，自动带上现在这张蓝图（还没生成就不带）。
// 放在 sessionStorage 的 dsphc-view-bp（同一个标签页里跳过去还在），预览器打开时取走（viewer-app.js）；太大存不下的只带一个记号过去，那边说一句
$('tool-view')?.addEventListener('click', () => {
  const text = $('bp').value.trim();
  try {
    if (text.startsWith('BLUEPRINT:')) sessionStorage.setItem('dsphc-view-bp', text);
    else sessionStorage.removeItem('dsphc-view-bp');
  } catch {
    try {
      sessionStorage.setItem('dsphc-view-bp', 'too-big');
    } catch {
      /* 浏览器不让存：不带 */
    }
  }
});

// ---------- 生成的结果发到我们自己的服务器（server/report，Cloudflare Worker + D1）：哪些线、哪种设置出问题，排出来的什么样，好知道先修什么 ----------
// 只带设置、报错、结果的几个数、版本、站点名，不带个人信息；常见问题里写明了。本地文件、localhost 打开的不发（telemetry.js 的 reportOn）
const reported = new Set(); // 同一种失败、同一份设置，打开页面期间只报一次（连点「生成蓝图」不刷）
/**
 * 报给服务器的设置（params）加上「Rust 加速」这一项（rust：'1' 开着、'0' 关着；照这一次实际要的，名单外的网址、wasm 取不到的是 '0'）：
 * 开关故意不在 buildParams 里（出的图一样），只在发的时候并进去；页面上比「改了哪几项」、去重照旧用原来的 params
 */
const withRust = (params) => (params ? { ...params, rust: engineWanted() === 'rust' ? '1' : '0' } : null);
/**
 * ok 事件的 result 加上这一次实际是哪份引擎排的、退回 JS 的原因和次数（后台的 engineRun：worker/threads.js 的 engineAccEnd）。
 * 存的是开着、可 wasm 取不到（rustBroken，页面已经改回 JS）的记一次 broken：不记的话看着像自己关的
 */
const engineOf = (d) => {
  const r = d?.engineRun ?? d?.improve?.engineRun; // 继续优化的在 improve 里
  return r ? { engine: r.engine, fallbacks: rustBroken && state.rust === '1' ? { ...r.fallbacks, broken: 1 } : r.fallbacks } : {};
};
/** 预告里这份设置的建筑数（和 params 对得上才有） */
function forecastMachines(params) {
  const { again, big, ...same } = params ?? {};
  return forecastData && forecastData.key === JSON.stringify(same) ? forecastData.machines ?? null : null;
}
/** 第 s 次生成没排成。kind：error 没排出来 / infeasible 不可行 / check 独立检查没过 / beltless 无带蓝图没出来 / crash 后台线程崩了 */
function reportFail(kind, msg, details, params, ms, s) {
  try {
    msg = String(msg ?? '').slice(0, 600);
    const code = classify({ kind, msg, params }).code;
    const prev = prevOf(lastFailed, s, params);
    lastFailed = { seq: s, kind, code, params };
    const { again, big, ...same } = params ?? {};
    const key = `${kind}|${JSON.stringify(same)}`;
    if (reported.has(key)) return;
    reported.add(key);
    events.send(kind, {
      seq: s,
      msg,
      details: details?.length ? details.slice(0, 8) : null,
      code,
      targets: params?.targets ?? null,
      machines: forecastMachines(params),
      ms: Number.isFinite(ms) ? Math.round(ms) : null,
      params: withRust(params),
      result: withSpeedBand(kind === 'beltless' ? flatBenchMs : planBenchMs),
      prev,
    });
  } catch {
    /* 报不出去不影响页面 */
  }
}
/** 第 s 次生成排出来了（有带、无带、一塔一物、阵列）：result 是 gen-events.js 的 planResult / flatResult */
function reportOk(s, params, ms, result) {
  try {
    const prev = prevOf(lastFailed, s, params);
    lastFailed = null;
    events.send('ok', { seq: s, targets: params?.targets ?? null, machines: forecastMachines(params), ms: Number.isFinite(ms) ? Math.round(ms) : null, params: withRust(params), result: withSpeedBand(result.layout === 'flat' ? flatBenchMs : planBenchMs, result), prev });
  } catch {
    /* 报不出去不影响页面 */
  }
}
// ---------- 页面最下面的反馈：用户写的字，勾了的再带设备信息、任务目标（目标和左栏的设置，同 buildParams），发到同一个服务器（kind: feedback）。
// 用户自己点的，哪儿打开的都发（本地文件也发）；发没发出去写在按钮旁边 ----------
{
  const say = (msg, err = false) => {
    $('fb-status').textContent = msg;
    $('fb-status').classList.toggle('err', err);
  };
  const device = () => [
    `ua: ${navigator.userAgent}`,
    `cores: ${navigator.hardwareConcurrency ?? '?'}${navigator.deviceMemory ? `, memory: ${navigator.deviceMemory} GB` : ''}`,
    `screen: ${screen.width}×${screen.height} @${devicePixelRatio}x, window: ${innerWidth}×${innerHeight}`,
    `languages: ${(navigator.languages ?? [navigator.language]).join(', ')}`,
    `page: ${location.protocol === 'file:' ? `file ${location.pathname.split('/').pop()}` : location.pathname}${window.parent !== window ? ' (in calculator)' : ''}`, // 本地文件只写文件名（路径里有电脑上的用户名）
  ].map((s) => s.slice(0, 300));
  $('fb-send').addEventListener('click', async () => {
    const msg = $('fb-text').value.trim();
    if (!msg) {
      say('先写一下遇到的问题', true);
      $('fb-text').focus();
      return;
    }
    const params = $('fb-goal').checked ? buildParams() : null;
    const body = JSON.stringify({
      kind: 'feedback',
      page: 'gen',
      version: APP_VERSION,
      ui: OLD_UI,
      lang: window.dsphcLang,
      host: location.hostname,
      session: SESSION,
      msg: msg.slice(0, 4000),
      details: $('fb-device').checked ? device() : null,
      targets: params?.targets ?? null,
      machines: params && forecastData ? forecastData.machines ?? null : null,
      params,
    });
    $('fb-send').disabled = true;
    say('发送中…');
    try {
      const r = await fetch(`${reportBase()}/report`, { method: 'POST', body });
      if (!r.ok) throw new Error(String(r.status));
      $('fb-text').value = '';
      say('已发送，谢谢！');
    } catch {
      say('没发出去，请稍后再试', true);
    } finally {
      $('fb-send').disabled = false;
    }
  });
}
/** 排有带的回来了（第 planSeq 次）：没排出来、不可行、独立检查没过的各报一次，排出来了报 ok */
function reportResult(d) {
  const s = planSeq;
  if (d.error) return reportFail('error', d.error, d.suggestRaw ? [`建议外部供应：${d.suggestRaw}`] : null, lastParams, sentMs(d), s);
  if (!d.feasible) {
    const msgs = [...(d.penalties ?? []).map((p) => p.msg), ...(d.validate?.errors ?? [])];
    return reportFail('infeasible', msgs[0] ?? '不可行', msgs.slice(1), lastParams, sentMs(d), s);
  }
  if (!d.check?.ok) return reportFail('check', d.check.errors[0] ?? '检查没过', d.check.errors.slice(1), lastParams, sentMs(d), s);
  reportOk(s, lastParams, sentMs(d), { ...planResult(d), ...engineOf(d) });
}

// ---------- 点赞：点过了括号里才写全站的总数（我们自己的服务器记，telemetry.js 的 likes / like）；一次生成点一次 ----------
// 点之前不露总数（用户 2026/12/10：「点赞前对总数匿名」），免得看着数多数少再决定点不点
let likes = null; // 全站的总数，没取到时为空
let likedThis = false; // 这一次生成的结果点过了
function renderLike() {
  $('like-count').textContent = likedThis ? `已赞${likes == null ? '' : ` (${likes})`}` : '点赞';
}
/** 出了新的一张：重新可点，先收起来，复制了蓝图才出现 */
function resetLike() {
  likedThis = false;
  $('like').hidden = true;
  $('like').disabled = false;
  renderLike();
}
/** 复制了蓝图：点赞出现在最右（「复制蓝图」往左让一格），这一张还没点过、不在排布才能点 */
function showLike() {
  $('like').hidden = false;
  $('like').disabled = busy || likedThis;
  renderLike();
}
$('like').addEventListener('click', () => {
  if (likedThis) return;
  likedThis = true;
  $('like').disabled = true;
  if (likes != null) likes++; // 先当点上了（连不上也一样），服务器回了总数再换成它的
  renderLike();
  events.like({ seq: shownSeq || null }).then((v) => {
    if (v == null) return;
    likes = v;
    renderLike();
  });
});

// 标题栏里「需注意」点一下跳到检查
/** 跳到「检查」：手机上它在收起的那块里，先展开（gen-phone.js 的 ph-fold） */
function showNotes() {
  $('notes').closest('.ph-fold')?.classList.add('open');
  $('notes').scrollIntoView({ behavior: 'smooth', block: 'center' });
}
$('sheet-stats').addEventListener('click', (e) => {
  if (e.target.closest('.warn')) showNotes();
});
$('sheet-stats').addEventListener('keydown', (e) => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.closest('.warn')) {
    e.preventDefault();
    showNotes();
  }
});

/** 页面初始状态：图纸参数与物品表在画布下方；集装收起（摘要一行） */
function initView() {
  $('result-body').append($('sheet-foot'));
  syncLogistics();
  togglePile();
  toggleFracEngine();
}
// 页头四个工具里的「量产计算器」（bridge.js）点了：现在的目标带回计算器，换掉那边现在的目标（能撤销）。给每分钟产量（一塔一物给几带 × 一带每分钟运多少），
// 目标自己选了配方的带上配方 ID（消耗页的阵列靠它：风电 30 MW 不是每分钟做 30 台风力涡轮机）
const goalsOut = () =>
  state.targets
    .filter((t) => t.id > 0)
    .map((t) => {
      const recipe = Number(state.recipes?.[t.id]);
      // 满载模式：一座满载的产量 × 几座（还没算出来、排不下的照框里原来的几带）
      const perStation = fullMode() ? fullRates.get(JSON.stringify(fullParams(t)))?.rate : null;
      return { id: t.id, rate: Number((perStation > 0 ? perStation * (t.stations ?? 1) : towerMode() ? (t.belts ?? 1) * towerPerBelt() : t.rate).toFixed(3)), ...(recipe > 0 ? { recipe } : {}), t };
    })
    .filter((g) => g.rate > 0);
window.dsphcGoals = () => goalsOut().map(({ t, ...g }) => g);

// ---------- 右上角「分享」：分享这一页的链接，带上目标和设置的短码（share-image.js 的 wireLinkShare；蓝图、配置都不存服务器）。
// 图纸上点右键：复制图纸上现在这张图的图片，上面写目标和大小，右下角写网址；存为文件（saveBlueprintFile）（wireImageMenu）。
// 图纸右上角原来的复制图片、存为文件两个圆按钮拿掉了（用户 12/11「两边都去掉」，手机上已有「复制蓝图」）；#image-tools 留在模板里给预览器用，生成器一直藏着。
// 嵌在别的网页里（DSQ、被 iframe 包着）、别的网站上的副本没有分享、右键菜单和复制图片 ----------
function framed() {
  try {
    return window.top !== window;
  } catch {
    return true;
  }
}
$('share-btn').hidden = !imageAllowed(location, framed());
function shareImageArgs() {
  const svg = $('drawing').querySelector('svg');
  const box = viewer.fullBox();
  if (busy || !(last || flat) || !svg || !box) return null;
  const tr = (x) => window.dsphcTr?.(x) ?? x;
  const [w, h] = flat ? [flat.stats.width, flat.stats.height] : [last.metrics.width, last.metrics.height];
  const first = flat ? byId.get(flat.targets[0]?.id)?.name : last.target;
  // 大图放大时页面上只有取景框里的那几块，拿整张看的那一档去存
  return { svg: flat?.sheet?.still() ?? svg, box, title: `${$('sheet-name').textContent} · ${tr(`${w} × ${h} 格`)}`, name: first ? tr(first) : $('sheet-name').textContent };
}
/**
 * 「分享」链接带的方案：这一页的目标和设置（同 #plan= 的写法，share-code.js 编成 ?s= 短码），一个目标都没有返回 null。
 * 外部供应照这一页现在的（打开的人不再按建议补）；一塔一物写几带（满载几座），消耗页的阵列照每分钟（这时按直接生成带过去）；
 * 不接物流站时信标那项是灰的（页面记着原来选的），带原来选的
 */
function sharePlan() {
  const targets = (state.targets || []).filter((t) => byId.get(t.id)).map((t) => ({ id: t.id, rate: t.rate, belts: t.belts, stations: t.stations }));
  if (!targets.length) return null;
  const idOf = new Map(catalog.map((x) => [x.name, x.id]));
  const tower = towerMode();
  const grid = gridTarget();
  return {
    targets,
    ext: [...state.ext].map((name) => idOf.get(name)).filter(Boolean),
    recipes: { ...state.recipes },
    smelter: state.smelter, assembler: state.assembler, chemical: state.chemical, lab: state.lab, belt: state.belt,
    sorter: state.sorter, pile: state.pile, pilertech: state.pilertech, labstack: state.labstack, power: state.power, station: state.station,
    spray: sprayOld(state.spray, state.sprayway), sprayMode: Number(state.spray) > 0 ? state.sprayway : 'extra', // 不喷时不写喷法（短码里不多一段）
    beltless: flatMode(), tower, full: fullMode(), effort: state.effort, lat: state.lat.includes('high') ? 'high' : 'equator', grid: grid ? gridOf(grid) : null,
    aspect: state.aspect, warper: state.warper, beacon: $('beacon-field').disabled ? $('beacon-field').dataset.was ?? '1' : state.beacon, fracengine: state.fracengine, lumino: state.lumino, wind: state.wind,
    rare: state.rare, rareOff: [...state.rareOff],
    autoSorter: state.autoSorter,
  };
}
function shareLink() {
  if (!shareAllowed(location, framed())) return null; // 本地文件、别的网站上的副本：分享这一页自己的地址（别人打不开 file://）
  const plan = sharePlan();
  const code = plan && encodeShare(plan);
  return code ? `${pageLink(location)}?s=${code}` : null;
}
const onShare = (detail) => events.send('share', { seq: detail === 'image' ? shownSeq || null : null, detail });
wireLinkShare($('share-btn'), onShare, shareLink);
if (imageAllowed(location, framed())) wireImageMenu($('drawing'), shareImageArgs, onShare, saveBlueprintFile);

// ---------- 从别的网页带过来的方案（地址里的 #plan=，见 handoff.js） ----------
// 目标、配方、设备先填好；外部供应是物品 ID，等物品列表到了换成名字，再按建议补齐（需要原油精炼厂等的中间产物），然后自动排一次
const shared = shareHandoff(); // 地址里的 ?s= 先拿掉（同时有 #plan= 时以 #plan= 为准，?s= 也不留着，刷新不会变成另一个方案）
let handoff = readHandoff(location.hash) ?? shared;
/**
 * 分享链接 ?s=<短码>（share-code.js）：读成同 #plan= 的方案（from: 'share'，只填好、不自动生成），走下面同一条路；
 * #plan= 管不到的几项（集装科技、翘曲器、信标、分馏塔排法、长宽比、光能、风能、消耗页的排法）放在 more 里。读完把 ?s= 从地址里去掉（刷新不再填）。
 * 读不出来的当没有，照平常打开
 */
function shareHandoff() {
  const params = new URLSearchParams(location.search);
  if (!params.has('s')) return null;
  const code = params.get('s');
  params.delete('s');
  const rest = params.toString();
  history.replaceState(null, '', location.pathname + (rest ? `?${rest}` : '') + location.hash);
  const p = decodeShare(code);
  const h = p && readHandoff(`#plan=${encodeURIComponent(JSON.stringify(p))}`);
  if (h) h.more = { pilertech: p.pilertech, warper: p.warper, beacon: p.beacon, fracengine: p.fracengine, aspect: p.aspect, lumino: p.lumino, wind: p.wind, grid: p.grid };
  return h;
}
events.likes().then((v) => {
  if (v == null || likes != null) return; // 点过赞、先回了总数的，不认这个
  likes = v;
  renderLike();
});
function applyHandoff() {
  state.targets = handoff.targets.map((t) => ({ ...t }));
  if (handoff.grid) Object.assign(state.targets[0], handoff.grid); // 消耗页的「每排几台 × 几排」
  state.legacyTarget = null; // 带过来的目标为准，存着的老写法不再拿来换
  state.recipes = { ...handoff.recipes };
  state.defs = handoff.defs;
  state.ext = new Set();
  for (const [k, v] of Object.entries(handoff.options)) if (k !== 'spray' && document.querySelector(`input[name="${k}"][value="${v}"]`)) state[k] = v;
  if (handoff.options.spray != null || handoff.sprayMode) {
    // 增产剂带过来是老写法（1|speed 之类），设备最少、用电最少另写在 sprayMode
    // 不喷的方案不动这边的喷法（分享短码不喷时读出来是全增产，照它换就冲掉了默认的只喷最后一道）
    const [level, way] = splitSpray(handoff.options.spray ?? state.spray, handoff.sprayMode);
    if (level != null) state.spray = level;
    if (way && Number(state.spray) > 0) state.sprayway = way;
  }
  if (state.targets.length === 1 && consumeMode() && handoff.sprayOf?.[state.recipes[state.targets[0].id]] === 'none') state.spray = '0';
  if (handoff.labstack) state.labstack = labStackOf(handoff.labstack);
  handoffSpray = handoff.sprayOf ? { spray: state.spray, way: state.sprayway, of: { ...handoff.sprayOf } } : null;
  // 分享链接带的页面设置（handoff.js 认过值）：供电、物流站、搜索力度、满载模式、建设纬度、珍奇矿（老链接里的箱子不认，见 handoff.js）
  const set = handoff.settings;
  if (handoff.share || set.autoSorter != null) state.autoSorter = set.autoSorter;
  for (const k of ['power', 'station', 'effort', 'full']) if (set[k] != null && document.querySelector(`input[name="${k}"][value="${set[k]}"]`)) state[k] = set[k];
  if (set.station) state.stationPick = set.station;
  if (set.lat) {
    state.lat = [set.lat];
    showLat();
  }
  if (handoff.rare != null) {
    state.rare = handoff.rare;
    state.rareOff = [...handoff.rareOff];
  }
  // 「Rust 加速」：链接带了才照它（initRust 已经按存的、地址的 ?engine= 设好了；后台线程的 init 在这之后发，照 engineWanted）；没带的（老链接）不动
  if (set.rust != null) {
    state.rust = set.rust;
    setRadio('rust', state.rust);
  }
  const more = handoff.more; // 分享短码带的另外几项
  if (handoff.share) holdSettings = true; // 分享来的：点了「生成蓝图」才存
  if (more) {
    if (more.grid && state.targets[0]) Object.assign(state.targets[0], more.grid); // 消耗页的「每排几台 × 几排」
    for (const k of ['pilertech', 'warper', 'beacon', 'fracengine']) if (document.querySelector(`input[name="${k}"][value="${more[k]}"]`)) state[k] = more[k];
    state.lumino = luminoOf(more.lumino);
    $('lumino').value = Math.round(state.lumino * 100);
    state.wind = windOf(more.wind);
    $('wind').value = state.wind;
  }
  for (const name of OPTION_NAMES) {
    const el = document.querySelector(`input[name="${name}"][value="${state[name]}"]`);
    if (el) el.checked = true;
  }
  if (more) {
    setLimit('aspect', more.aspect);
    state.aspect = document.querySelector('input[name="aspect"]:checked')?.value ?? '';
  }
  setRadio('labstack', state.labstack);
  // 地址里的方案只用一次：刷新页面时保留自己后来的改动（设置已经存下了）
  history.replaceState(null, '', location.pathname + location.search);
}
function takeHandoffExt() {
  if (!handoff || handoff.took) return;
  handoff.took = true;
  const missing = state.targets.filter((t) => !byId.get(t.id));
  if (missing.length) {
    handoff.auto = false;
    setStatus(`带过来的目标里有 ${missing.length} 个这里不认识（物品 ID ${missing.map((t) => t.id).join('、')}），请在左上角重新选。`, true);
    return;
  }
  for (const id of handoff.ext) if (byId.get(id)) state.ext.add(byId.get(id).name);
  saveSettings();
  renderSpec();
  // 带过来时说了先别排（auto: false，量产计算器这样带）：等用户改好数量自己点
  setStatus(
    handoff.share
      ? '分享来的方案，点「生成蓝图」'
      : handoff.beltless
      ? `已按${handoff.from ? `「${handoff.from}」` : ''}带过来的无带蓝图填好目标，点「生成蓝图」生成无带蓝图（物流方式选物流站时接站）`
      : handoff.tower
      ? `已按${handoff.from ? `「${handoff.from}」` : ''}带过来的方案填好一塔一物的目标，几带可以再改，好了点「生成蓝图」`
      : `已按${handoff.from ? `「${handoff.from}」` : ''}带过来的方案填好目标、配方和设备，${handoff.auto ? '正在排布…' : '数量可以再改，好了点「生成蓝图」'}`,
  );
  autoSuggest = !handoff.share; // 分享来的外部供应照分享的人的，不再按建议补
  requestChain();
}
// 页面开着时又带来一份方案（同一个标签页里再点了一次「生成蓝图」）：重新加载，按新方案来
window.addEventListener('hashchange', () => {
  if (readHandoff(location.hash)) location.reload();
});
// 嵌在别的网页里时，图标可以由那边给：window.DSPHC.icon(物品) 返回图片地址，准备好后发 dsphc-icons 事件
window.addEventListener('dsphc-icons', () => {
  syncPills();
  renderSpec();
  renderCatalog();
  renderExt();
});
initOptionSelects();
initPills();
initLimits();
loadSettings();
initRust();
showBar(!state.barOff);
if (handoff) applyHandoff();
// 量产计算器带过来的是每分钟产量：「生成无带蓝图」带过来的按无带生成，「生成一塔一物蓝图」的按一塔一物（每分钟产量折成几带），别的按直接生成
if (handoff) {
  state.layout = handoff.beltless ? 'flat' : handoff.tower ? 'tower' : 'line';
  setRadio('layout', state.layout);
  if (handoff.tower) for (const t of state.targets) if (!(t.belts > 0)) t.belts = Math.round((t.rate / towerPerBelt()) * 1e4) / 1e4; // 分享链接带了几带的照它
}
if (!towerMode() && !consumeMode()) state.targets = mergeRates(state.targets);
applyLayout();
initView();
tunePicked = tuneNow()?.key ?? null; // 「科技」：打开页面时设置正好是哪一档就勾它
syncOptionSelects(); // 单选按读到的设置勾好了，图纸上方那排按钮跟着写
togglePile();
// 页面旁边有 icons/ 目录就用其中的图片（嵌在别的网页里、图标由那边给时不用找）
if (!window.DSPHC) {
  const probe = new Image();
  probe.onload = () => {
    iconMode = true;
    syncPills();
    renderSpec();
    renderCatalog();
    renderExt();
  };
  probe.src = `${ICONS}iron-ore.png`;
}
document.querySelectorAll('[data-page]').forEach((x) => x.setAttribute('aria-pressed', String(Number(x.dataset.page) === state.page)));
initHead();
const phonePage = initGenPhone(); // 手机（640 宽以下）：两页、底部栏（gen-phone.js）
showSpecSnap();
// 多线程：把打包好的脚本源码交给后台线程，由它再开帮手线程（线程数 = 逻辑核数）
send(workerInit());
// 页面（图标这些）都下完、网络空下来以后，后台把按需下载的几块依次先下好（parts-lazy.js 的 prefetchParts）：之后用到就不用等。
// 「空下来」：load 以后 0.6 秒没有新的下载完成（图标是脚本后加的，load 时还在下），最多等 10 秒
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
const prefetchWhenIdle = () => whenNetIdle(() => send({ type: 'prefetch' }));
if (document.readyState === 'complete') prefetchWhenIdle();
else window.addEventListener('load', prefetchWhenIdle, { once: true });
// 控制台里 await dspEngineStats() 看后台线程和各帮手线程的搜索引擎的账（开关、跑了几份、退回 JS 几次和原因、编解码和 wasm 各用多少）
{
  let seq = 0;
  const waits = new Map();
  engineStatsWait = (m) => {
    waits.get(m.id)?.(m.data);
    waits.delete(m.id);
  };
  window.dspEngineStats = () =>
    new Promise((resolve) => {
      waits.set(++seq, resolve);
      send({ type: 'engineStats', id: seq });
    });
}
if (state.defs) send({ type: 'defs', defs: state.defs });
// 物品表：打包时在 Node 里跑一遍后台线程代码要来的那份（PRE_CATALOG，web/engine-build.js 的 catalogOf，和后台回的一样）先用上，
// 目标、物品面板不等后台代码下完；计算器带来了新物品（defs）的照旧问后台。没有这份的构建（PRE_CATALOG 没定义）也照旧问
const PRE = typeof PRE_CATALOG !== 'undefined' && Array.isArray(PRE_CATALOG) ? PRE_CATALOG : null;
if (PRE && !state.defs) handle({ type: 'catalog', id: ++catId, list: PRE });
else send({ type: 'catalog', id: ++catId, raw: [] });
