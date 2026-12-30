// 网页后台线程：计算 → 规划 → 出蓝图 → 独立检查。和命令行用的是同一套代码。这里只收页面和帮手线程的消息、分派给 worker/ 里的各段。
import { engineStats } from '../../src/plan/rust-engine.js';
import { TEAM_MAX } from '../../src/plan/tuning-live.js';
import { setPartsBase } from './parts.js';
import { catalog, takeDefs } from './worker/catalog.js';
import { chain } from './worker/chain.js';
import { forecast } from './worker/forecast.js';
import { globe } from './worker/globe.js';
import { globeJoin } from './worker/globe-join.js';
import { withSprayWays } from './worker/goals.js';
import { hub } from './worker/state.js';
import { currentPool, engineInit, engineLoad, takeEngine, wasmState } from './worker/threads.js';
import { fullRate } from './worker/tower.js';
import { dispatch, prepare } from './worker/dispatch.js';

self.onmessage = async (ev) => {
  let msg = ev.data;
  if (msg.type === 'defs') {
    takeDefs(msg.defs);
    return;
  }
  // 帮手线程：后台线程交来的搜索引擎（开关，和编好的 wasm 模块或者取不到的原因）
  if (msg.type === 'engine') {
    takeEngine(msg);
    return;
  }
  if (msg.type === 'partsBase') {
    setPartsBase(msg.base);
    return;
  }
  if (msg.type === 'init') {
    hub.tablet = !!msg.tablet;
    hub.beaconPack = msg.beacon ?? null;
    hub.partsBase = msg.parts || null;
    setPartsBase(msg.parts, (m) => self.postMessage(m)); // 网站根目录：按需下载的那几块代码在它下面的 engine/（parts-lazy.js），下载的进展报给页面
    try {
      // DSQ 的模块线程与帮手共用入口，网页版仍从源码创建独立的 Blob。
      hub.helperUrl = typeof NX_DSQ !== 'undefined' && NX_DSQ ? self.location.href : URL.createObjectURL(new Blob([msg.src], { type: 'text/javascript' }));
    } catch {
      hub.helperUrl = null;
    }
    hub.threads = Math.max(1, Math.min(TEAM_MAX, Number(msg.threads) || 1));
    if (msg.benchMs > 0) hub.bench ??= { ms: msg.benchMs, threads: hub.threads }; // 页面换过后台线程：早测过了，不再测
    if (msg.warm === false) hub.warmed = true;
    engineInit(msg);
    prepare(msg);
    return;
  }
  if (msg.type === 'useEngine') {
    // 页面左栏「Rust 加速」改了：下一份开排时换（engineApply）；打开的那一下就去取 wasm，取不到马上告诉页面。
    // 关了又开、早就编好了的：再告诉页面一次 ready（页面打开时先写「加载中…」，等这句收起）
    hub.engineWant = msg.engine === 'rust' ? 'rust' : 'js';
    if (hub.engineWant === 'js') hub.engineQuit?.();
    if (hub.engineWant === 'rust' && engineLoad() && hub.engineGot?.module) self.postMessage({ type: 'engineState', state: 'ready' });
    return;
  }
  if (msg.type === 'engineStats') {
    // 量 Rust 引擎用（控制台里 app.js 的 window.dspEngineStats）：这个线程和每个帮手线程的账（rust-engine.js 的 engineStats）
    const p = currentPool() || null;
    const helpers = p ? await Promise.all(Array.from({ length: p.size }, () => p.run({ kind: 'engineStats' }).catch((e) => ({ error: e.message })))) : [];
    self.postMessage({ type: 'engineStats', id: msg.id, data: { wasm: wasmState(), main: engineStats(), helpers } });
    return;
  }
  // 全球：勾上的几块各做多少、贴哪几张、总账（新版页面才问）
  if (msg.type === 'globe') {
    try {
      self.postMessage({ type: 'globe', id: msg.id, data: globe(msg.params.plots) });
    } catch (e) {
      self.postMessage({ type: 'globe', id: msg.id, data: { error: e.message, partsFailed: !!e.partsFailed } });
    }
    return;
  }
  // 全球：排好的几张图拼成一整颗星
  if (msg.type === 'globeJoin') {
    self.postMessage({ type: 'doing', step: 'join' }); // 页面记下后台在做什么（alive.js）
    try {
      self.postMessage({ type: 'globeJoin', id: msg.id, data: globeJoin(msg.params) });
    } catch (e) {
      self.postMessage({ type: 'globeJoin', id: msg.id, data: { error: e.message, partsFailed: !!e.partsFailed } });
    }
    self.postMessage({ type: 'doing', step: null });
    return;
  }
  if (!['catalog', 'chain', 'forecast', 'towercheck', 'fullrate'].includes(msg.type)) return dispatch(msg);
  try {
    if (msg.params) msg = { ...msg, params: withSprayWays(msg.params) }; // 设备最少、用电最少：先挑好每道配方的喷法
    if (msg.type === 'catalog') self.postMessage({ type: 'catalog', id: msg.id, list: catalog(msg.raw || []) });
    else if (msg.type === 'chain') self.postMessage({ type: 'chain', id: msg.id, data: chain(msg.params) });
    else if (msg.type === 'forecast') self.postMessage({ type: 'forecast', id: msg.id, data: forecast(msg.params) });
    else if (msg.type === 'towercheck') self.postMessage({ type: 'towercheck', id: msg.id, data: forecast(msg.params) }); // 太大的线路由到一塔一物之前：照预告排一遍，看排不排得了（app.js 的 towerCheck）
    else if (msg.type === 'fullrate') self.postMessage({ type: 'fullrate', key: msg.key, data: fullRate(msg.params) });
  } catch (e) {
    // 阵列的外部供应也按实图算。排不下时回给这次调整，不让相同编号的生成任务误收。
    if (msg.type === 'chain' || msg.type === 'forecast' || msg.type === 'towercheck') self.postMessage({ type: msg.type, id: msg.id, data: { error: e.message } });
    else self.postMessage({ type: 'result', id: msg.id, data: { error: e.message } });
  }
};
