// 网页后台（web/src/worker.js）的一段：帮手线程、搜索引擎（Rust）的取用和记账。
import { countFallback, engineCounts, setEngine } from '../../../src/plan/rust-engine.js';
import { helperPool } from '../helper-pool.js';
import { engineFile } from './engine-file.js';
import { hub } from './state.js';

export const { poolReady, now: currentPool } = helperPool(
  () => ({ Worker: globalThis.Worker, helperUrl: hub.helperUrl, moduleWorker: typeof NX_DSQ !== 'undefined' && NX_DSQ, threads: hub.threads, partsBase: hub.partsBase, defs: hub.defs, engineMsg: hub.engineMsg }),
  () => planAcc,
);
export function engineInit(msg) {
  hub.engineWasm = msg.engineWasm || null;
  if (msg.engine === 'rust' || msg.engine === 'js') hub.engineWant = msg.engine;
}
/**
 * 取 wasm、编好（只做一次）；进展告诉页面：开始取时 engineState loading、编好了 engineState ready（左栏那项下面写「加载中…」、写完收起），
 * 取不到、编不成 engineFail。没给地址（Node）时是 null
 */
export function engineLoad() {
  if (!hub.engineWasm) return null;
  if (!hub.engineReady) {
    hub.engineReady = engineFile(hub.engineWasm).then(
      (module) => {
        hub.engineGot = { module };
        self.postMessage({ type: 'engineState', state: 'ready' });
        return hub.engineGot;
      },
      (e) => {
        console.warn(`[dsp-handcraft] Rust 引擎的 wasm 取不到或编不成，搜索照旧用 JS：${e.message}`);
        self.postMessage({ type: 'engineFail', error: e.message });
        return (hub.engineGot = { error: e.message });
      },
    );
    self.postMessage({ type: 'engineState', state: 'loading' });
  }
  return hub.engineReady;
}
/** wasm 到哪一步了（engineStats 带给页面看）：null 没给地址（Node），'idle' 还没去取，'loading'、'ready'、'failed' */
export const wasmState = () => (!hub.engineWasm ? null : hub.engineGot ? (hub.engineGot.module ? 'ready' : 'failed') : hub.engineReady ? 'loading' : 'idle');
/** 现在开排的话用不用 Rust：要了、wasm 也编好了（Node 里没有 wasm 地址，要了就是） */
export const rustNow = () => hub.engineWant === 'rust' && (!hub.engineWasm || !!hub.engineGot?.module);
/**
 * 开排之前（run、improve）：照页面要的换这个线程和帮手线程的引擎。不等 wasm：要 Rust 时 wasm 还在下载、编译（没去取的这时去取），
 * 这一份照 JS 排、记一次退回「loading」，编好以后的下一份再换成 Rust。
 * wasm 取不到时开关照样开着、模块换成那个错：每份活都记成退回 JS（engineStats 看得到，不悄悄退），页面收到 engineFail 后改回 JS
 */
export function engineApply() {
  const loads = hub.engineWant === 'rust' && !!engineLoad(); // 网页里要 Rust（Node 里没有 wasm 地址，只换开关）
  const got = loads ? hub.engineGot : null;
  if (loads && !got) countFallback('loading', 'wasm 还在下载、编译：这一次照 JS 排，编好以后的下一次交给 Rust');
  const msg = loads && !got ? { type: 'engine', mode: 'js' } : !got ? { type: 'engine', mode: hub.engineWant } : got.module ? { type: 'engine', mode: 'rust', module: got.module } : { type: 'engine', mode: 'rust', error: got.error };
  if (hub.engineMsg && hub.engineMsg.mode === msg.mode && !hub.engineMsg.error === !msg.error) return;
  hub.engineMsg = msg;
  takeEngine(msg); // 这个线程自己（单线程回退时的搜索）
  currentPool()?.post?.(msg); // 开着的帮手线程
}
let engineHave = false; // 这个线程拿到过编好的模块：之后只换开关（再换模块会扔掉实例，下一份活要重新实例化）
/** 这个线程照 { mode, module | error } 换引擎（后台线程的 engineApply、帮手线程收到 engine 时） */
export function takeEngine(msg) {
  if (engineHave || (!msg.module && !msg.error)) return setEngine(msg.mode);
  engineHave = !!msg.module;
  setEngine(msg.mode, msg.module ?? new Error(msg.error));
}
/** 两次 engineCounts 之间：在 Rust 里跑完的活数、各原因退回的次数（都是 0 时回 null） */
export function countsDelta(a, b) {
  const rust = b.tasks - a.tasks;
  const fb = {};
  for (const [k, v] of Object.entries(b.reasons)) if (v > (a.reasons[k] ?? 0)) fb[k] = v - (a.reasons[k] ?? 0);
  return rust > 0 || Object.keys(fb).length ? { rust, fb } : null;
}
// 这一次排图（生成、继续优化）用的是哪份引擎（报给我们自己服务器的 ok 事件带上，app.js 的 reportOk）：开排时记下这个线程的账，
// 派给帮手线程的活记着是哪一次的（makePool 的 run），帮手线程回话时带上那份活前后的差（onmessage 的 task 分支）。交了图以后才回的不算
let planAcc = null;
export function engineAccStart() {
  const a = { main: engineCounts(), rust: 0, fb: {} };
  a.add = (e) => {
    if (!e) return;
    a.rust += e.rust;
    for (const [k, v] of Object.entries(e.fb)) a.fb[k] = (a.fb[k] ?? 0) + v;
  };
  planAcc = a;
  return a;
}
/** { engine: 'rust' 都在 Rust 里 / 'js' 没有一份在 Rust 里（关着、没编好、全退回、这一次没有搜索） / 'mixed', fallbacks: { 原因: 次数 } } */
export function engineAccEnd(a) {
  a.add(countsDelta(a.main, engineCounts()));
  if (planAcc === a) planAcc = null;
  const back = Object.values(a.fb).reduce((x, y) => x + y, 0);
  return { engine: a.rust === 0 ? 'js' : back === 0 ? 'rust' : 'mixed', fallbacks: a.fb };
}
/** 生成时会有几个帮手线程（预告估时用）：线程池还没开时照 makePool 的条件猜，开不了、没回音就是单线程 */
export const helperCount = (pool = currentPool()) => (pool ? (pool.tried && !pool.ok ? 1 : pool.size) : pool === false || !hub.helperUrl || hub.threads < 2 || typeof Worker === 'undefined' ? 1 : hub.threads);
