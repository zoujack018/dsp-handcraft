// 搜索和后处理的 Rust 引擎（rust/crates/wasm 编的 wasm）在 JS 这边的桥：开关打开时，帮手线程的 search、cands、neighbors、finish、reroute 活
// （tasks.js 的 runTask）和就地执行的搜索、后处理（index.js 的 runRequest）交给 wasm 跑，结果解码成和 JS 的 searchRounds、evalCands、optimize
// 一模一样的对象（Map、组对象的引用、-0 / NaN / Infinity、undefined、键的先后），后处理的同 finishOne、rerouteTail，只是布局里键的先后可能不同。
// 驱动照旧是 JS、分不出是谁算的。
// 开关在 engine.js（默认 JS）。跑不了、出错、trap 时退回 JS，不悄悄退：每种原因数一次、第一次打一行（engineStats 看）。
// Rust 版不跑的选项（它不认识的 routeOptions 键，
// rust/crates/model 的 RouteOptions::unsupported）由 wasm 认出来、交回 2，这边按「option」退回 JS：悄悄不管一个选项会排出不一样的图。
// Rust 引擎按 rust/LICENSE 只许在作者自己的网站上用：wasm 建引擎时问这个线程在哪个网址（导入 env.where_am_i，给它 location.href），
// 不在能跑的那几个里（dspbp.com、本机、file: 页面、Cloudflare 预览、Node；rust/crates/wasm/src/site.rs）就交回 3，这边按「host」退回 JS。
//
// 线程里的状态（每个线程一份：网页的后台线程、每个帮手线程，Node 的每个 worker_threads）：
//   mode       'js' | 'rust'：这个线程开没开（Node 先看环境变量 DSP_ENGINE，再看 engine.js 的默认；网页由后台线程发 setEngine）
//   source     编好的 WebAssembly.Module（网页里后台线程编好交过来）或者 wasm 的字节；Node 里没给时自己读文件
//              （DSP_ENGINE_WASM，默认仓库的 rust/pkg/dsp-engine.wasm，npm run build:wasm 出）
//   实例       第一次要用时同步实例化（帮手线程、Node 里都行）；trap 过就扔掉，下一份活重新实例化（编好的模块留着）
//   图         按对象认：同一张图在一个线程里只送一次（句柄留在实例里），换了图就扔掉旧的
// 交换的格式是标准 JSON（tools/rust/cjson.mjs、rust/crates/golden/FORMAT.md）：打标签的 undefined、-0、NaN、±Infinity、Map、Set、
// 类型数组、组引用（{"$group": 组号}，交回来时换成这个线程的图里的组对象；跨线图里排紧的那套几何 g.tight 是 {"$tight": 组号}），真对象里以 $ 开头的键多加一个 $。
import { ITEMS, realItem } from '../gamedata.js';
import { ENGINE_DEFAULT } from './engine.js';

/**
 * wasm 的接口版本（rust/crates/wasm 的 ABI），对不上不用。2：dsp_run 多了返回 2（不跑的选项），规划器跟上了 master 的分拣器两条规则；
 * 3：多了导入 env.where_am_i、返回 3（这个网址不能用）；4：支持跨线块的行宽、空列与接缝高架
 * 5：StationSlots 增加 sharedWarper（共享一格）；6：跨线图的一块各行间距不一样（graph.rowSide、{"$tight": 组号}），
 * 全喷主干接力的标记（sprayRelay），多了导入 env.snapshot（实时预览）；7：估站位按站型隔开、不压喷涂机空当旁边（holes.js），旧的 wasm 估得不一样；
 * 8：多了后处理的活（finish、reroute）；9：后处理认 ctx.attachCoat（接站时替喷涂机留位置）；
 * 10：后处理认 ctx.sprayPlan（增产剂带先定串法再铺）；11：ctx.sprayCap（一条增产剂带最多运几个）；
 * 12：多了出图后试跑的活（flow）；13：后处理认 ctx.attachTries（小图接站多换几种先后）；
 * 14：后处理认 ctx.sprayTidy（喷涂机靠着站并排放、增产剂带少拐弯少抬高）；
 * 15：ctx.sprayFan（不接站时增产剂带用四向分流器分路，布局的 proLines 多了 fan）；
 * 16：没加新的活和选项，后处理找路、试跑换了更快的算法：升一号，浏览器才不会接着用存着的旧 wasm
 * 18：也没加新的（17 是分支 climb-more 在用），放集装机时让开工厂、物流站和别的集装机（game-rules 第 98 条）：旧 wasm 出的图贴上会红
 * 20：多了叠带的小调用（dsp_fold_*，src/plan/fold/fast.js 直接叫）。19 是它没发过的上一版
 * 21：叠带整件在 Rust 里做（dsp_fold_open、dsp_fold_next，src/plan/fold/whole.js），试跑换了更快的算法，
 *   接站换先后的几遍能只做其中一遍（ctx.attachOnly），挑定以后的换先后、挪空列（neighbors），搜索结果能分开写（lazy，见 apart）
 * 23：叠带的活多一个数（试不试换边），交回来的末尾多了换过边的段。22 是分支 ports-503 没发过的一版
 * 27：routeOptions.portSides（进口都在右边、出口都在左边），要横着的图竖了加代价（aspectTarget），叠带的口多四个数（一边的几个一起搬，
 *   src/plan/fold/parse.js 的 holdPorts）。24～26 是没发过的三版
 * 28：叠带走线的认输规矩改了，只差几处的下一回接着走（dsp_fold_start 多一个数，多了 dsp_fold_almost）
 */
const ABI = 28;
/** 这个线程在哪个网址：location.href（帮手线程是 blob:https://…），Node 里没有 location 是空的 */
function hereHref() {
  try {
    return typeof location !== 'undefined' && location ? String(location.href ?? '') : '';
  } catch {
    return '';
  }
}

const isNode = typeof process !== 'undefined' && !!process?.versions?.node;
const envOf = () => (isNode ? process.env : null);

/** 这个线程开没开：Node 的环境变量 DSP_ENGINE（'rust' | 'js'）优先，再是 engine.js 的默认 */
function initialMode() {
  const v = envOf()?.DSP_ENGINE;
  const m = v === 'rust' || v === 'js' ? v : ENGINE_DEFAULT;
  return m === 'rust' ? 'rust' : 'js';
}

let mode = initialMode();
let source = null; // WebAssembly.Module | ArrayBuffer | 字节数组 | null（Node 里自己读文件）
let compiled = null; // 编好的模块
let loadError = null; // 读不成、编不成、实例化不成的原因：有了就一直退回 JS
let inst = null; // { ex 导出, inPtr, inCap 输入缓冲 }
let graphOn = null; // { graph, handle, groups: Map<组号, 组对象> }
let onSnap = null; // 正在跑的这份活的实时预览钩子（options.onSnapshot）
let lastPanic = null; // wasm panic 时 env.report_panic 交来的消息

// ---------- 账 ----------
const tid = Math.random().toString(36).slice(2, 8); // 认线程用（汇总各帮手线程的账时去重）
const stats = {
  tasks: 0, // 在 Rust 里跑完的活
  search: 0,
  cands: 0,
  neighbors: 0,
  optimize: 0,
  finish: 0,
  reroute: 0,
  flow: 0, // 出图后试跑的
  fallbacks: 0, // 本该给 Rust、退回 JS 的
  reasons: {}, // 原因 → 次数
  traps: 0, // wasm trap（panic、越界、栈溢出……）
  instances: 0, // 实例化了几次
  graphs: 0, // 送了几张图
  grows: 0, // 线性内存 grow 了几次（应该是 0：grow 一次这个线程的类型数组以后都慢）
  graphMs: 0, // 编码、送图用时
  encodeMs: 0, // 活编码成标准 JSON
  wasmMs: 0, // 在 wasm 里（Rust 读活、搜索、写结果）
  decodeMs: 0, // 结果解码成 JS 对象
  inBytes: 0,
  outBytes: 0,
};
const warned = new Set();

/** 退回 JS：数一次，这个原因第一次时打一行。返回 undefined（调用方照 JS 跑） */
function fallback(reason, detail) {
  stats.fallbacks++;
  stats.reasons[reason] = (stats.reasons[reason] ?? 0) + 1;
  if (!warned.has(reason)) {
    warned.add(reason);
    console.warn(`[dsp-handcraft] Rust 引擎这份活退回 JS（${reason}）：${detail}`);
  }
  return undefined;
}

// ---------- 开关 ----------

/** 这个线程现在用哪份引擎 */
export const engineMode = () => mode;

/**
 * 设这个线程的开关。src：编好的 WebAssembly.Module 或 wasm 字节（换掉旧的）；Error（取不到 wasm，这个线程开着也只能退回 JS）；
 * 不给时只改开关（Node 里没给过 src 的，第一次要用时自己读文件）
 */
export function setEngine(m, src) {
  mode = m === 'rust' ? 'rust' : 'js';
  if (src === undefined) return;
  source = src instanceof Error ? null : src;
  compiled = null;
  inst = null;
  graphOn = null;
  loadError = src instanceof Error ? src : null;
}

/**
 * 网页：取 wasm、编好（后台线程做一次，编好的模块交给帮手线程）。地址带接口号：文件名每版都一样，
 * 刚发版时浏览器还存着旧的（能用十分钟），新页面拿到旧 wasm 整页退回 JS。
 * 边下边编的，浏览器会把跑热以后编得更快的那份存下来，下次打开网页直接用（头一张图快一成多）；服务器没写类型的编不了，照旧下完再编
 */
export async function compileEngine(url) {
  const r = await fetch(`${url}?v=${ABI}`);
  if (!r.ok) throw new Error(`取不到 ${url}（HTTP ${r.status}）`);
  const streams = WebAssembly.compileStreaming && r.headers.get('content-type') === 'application/wasm';
  return streams ? WebAssembly.compileStreaming(r) : WebAssembly.compile(await r.arrayBuffer());
}

/** Node：读 wasm 文件（DSP_ENGINE_WASM，默认 rust/pkg/dsp-engine.wasm）。网页里没有，返回 null */
function nodeBytes() {
  if (!isNode) return null;
  const fs = process.getBuiltinModule?.('node:fs');
  if (!fs) throw new Error(`这个 Node（${process.version}）没有 process.getBuiltinModule，读不了 wasm 文件（要 20.16、22.3 以上）`);
  const file = envOf().DSP_ENGINE_WASM || new URL('../../rust/pkg/dsp-engine.wasm', import.meta.url);
  try {
    return fs.readFileSync(file);
  } catch (e) {
    throw new Error(`读不了 ${file}（先 npm run build:wasm，或者设 DSP_ENGINE_WASM）：${e.message}`);
  }
}

const MATH = { pow: Math.pow, exp: Math.exp, log: Math.log, sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan, atan2: Math.atan2 };
const te = new TextEncoder();
const td = new TextDecoder();

/** 实例（没有就建）；建不成记下原因、返回 null */
function instance() {
  if (inst) return inst;
  if (loadError) return null;
  try {
    if (!compiled) {
      const src = source ?? nodeBytes();
      if (src == null) throw new Error('这个线程没拿到 wasm（网页里后台线程没交过来）');
      compiled = src instanceof WebAssembly.Module ? src : new WebAssembly.Module(src);
    }
    let ex = null;
    const imports = {
      env: {
        now_ms: Date.now, // JS 搜索看时间上限用的钟
        perf_ms: () => performance.now(),
        // 网址写进 wasm 给的那块内存 [p, p + cap)，返回整串的字节数（长过 cap 时 wasm 再要一次）
        where_am_i: (p, cap) => {
          const b = te.encode(hereHref());
          if (b.length <= cap) new Uint8Array(ex.memory.buffer, p, b.length).set(b);
          return b.length;
        },
        // 实时预览（options.snapshotMs）：搜索中途交来步数和目前最好那张。钩子出错只丢这一次预览，不影响搜索
        snapshot: (p, n) => {
          try {
            onSnap?.(td.decode(new Uint8Array(ex.memory.buffer, p, n)));
          } catch {
            /* 预览丢一次就算了 */
          }
        },
        report_panic: (p, n) => {
          lastPanic = ex ? td.decode(new Uint8Array(ex.memory.buffer, p, n)) : '(实例还没建好)';
        },
      },
      jsmath: MATH, // 超越函数用这个线程的 Math：和同一个线程里的 JS 逐位一样
    };
    ex = new WebAssembly.Instance(compiled, imports).exports;
    if (ex.dsp_abi?.() !== ABI) throw new Error(`wasm 的接口版本 ${ex.dsp_abi?.()}，这边要 ${ABI}（重新 npm run build:wasm）`);
    inst = { ex, inPtr: 0, inCap: 0 };
    stats.instances++;
    return inst;
  } catch (e) {
    loadError = e;
    return null;
  }
}

/** 把文字写进实例的输入缓冲，返回字节数 */
function writeInput(I, text) {
  const need = text.length * 3; // UTF-16 码元最多变成 3 个字节
  if (need > I.inCap) {
    if (I.inPtr) I.ex.dsp_free(I.inPtr, I.inCap);
    I.inCap = Math.max(need, 1 << 16);
    I.inPtr = I.ex.dsp_alloc(I.inCap);
  }
  return te.encodeInto(text, new Uint8Array(I.ex.memory.buffer, I.inPtr, I.inCap)).written;
}

/** 输出缓冲的文字（outBytes 记字节数） */
function readOutput(ex) {
  const n = ex.dsp_out_len();
  stats.outBytes += n;
  return td.decode(new Uint8Array(ex.memory.buffer, ex.dsp_out_ptr(), n));
}

/** 调一个 wasm 导出，看内存 grow 没有（grow 了数下来、打一行） */
function wasmCall(I, f) {
  const before = I.ex.memory.buffer.byteLength;
  const r = f();
  const after = I.ex.memory.buffer.byteLength;
  if (after !== before) grew(before, after);
  return r;
}
function grew(before, after) {
  stats.grows++;
  if (warned.has('grow')) return;
  warned.add('grow');
  console.warn(`[dsp-handcraft] Rust 引擎的内存 grow 了（${before} → ${after} 字节）：初始内存不够（rust/crates/wasm/build.rs），这个线程的类型数组以后会慢`);
}

/** 图的句柄：同一个对象只送一次，换了图扔掉旧的 */
function graphHandle(I, graph) {
  if (graphOn?.graph === graph) return graphOn.handle;
  const t0 = performance.now();
  if (graphOn) I.ex.dsp_graph_drop(graphOn.handle);
  graphOn = null;
  const text = encode(graph, graph.groups);
  const n = writeInput(I, text);
  const h = wasmCall(I, () => I.ex.dsp_graph_load(I.inPtr, n));
  if (!h) throw Object.assign(new Error(JSON.parse(readOutput(I.ex)).error), { reason: 'graph' });
  const groups = new Map();
  for (const g of graph.groups) groups.set(g.id, g);
  graphOn = { graph, handle: h, groups };
  stats.graphs++;
  stats.inBytes += n;
  stats.graphMs += performance.now() - t0;
  return h;
}

/**
 * 叠带的几个小调用（src/plan/fold/fast.js，rust/crates/wasm 的 fold.rs）直接用的导出。开关关着、没有实例、这个网址不能用时返回 null，那次叠带照 JS 做。
 * 一次叠带问一回，别留着：trap 过的实例会换掉
 */
export function foldEngine() {
  if (mode !== 'rust') return null;
  const I = instance();
  if (!I) fallback('load', loadError?.message ?? '没有实例');
  else if (!I.ex.dsp_fold_allowed()) fallback('host', '这个网址不能用 Rust 引擎');
  else return I.ex;
  return null;
}
/** 叠带的小调用里内存变大了，记一次 */
export const foldGrew = grew;
/** 叠带的小调用出了事：同别的活，扔掉实例、记成退回 */
export const foldFailed = (e) => void failed(e, 'trap');

/**
 * 实时预览的钩子（place.js 的 onSnapshot 收的那份）：目前最好那张换了才带布局，没换接着用上一次解出来的同一个对象
 * （网页按对象认换没换）。当前那张的布局（layout）Rust 版不带
 */
function snapHook(graph, options) {
  const hook = options?.onSnapshot;
  if (typeof hook !== 'function' || !(options.snapshotMs > 0)) return null;
  let best = null;
  return (text) => {
    const x = decode(text, graphOn.groups);
    if (x.best) best = x.best;
    hook({ graph, ...x, best });
  };
}

/** 在 Rust 里跑一份活（kind 'search' | 'cands' | 'neighbors' | 'optimize'）。跑不了返回 undefined（已经记成退回） */
function run(kind, graph, task, raw = false) {
  const I = instance();
  if (!I) return fallback('load', loadError?.message ?? '没有实例');
  let h;
  try {
    h = graphHandle(I, graph);
  } catch (e) {
    return failed(e, e.reason === 'graph' ? 'graph' : 'trap');
  }
  // 钩子是函数，编不成 JSON：留在这边，wasm 经 env.snapshot 叫它；没有钩子时不用报
  const { onSnapshot, snapshotMs, ...options } = task.options ?? {};
  onSnap = snapHook(graph, task.options);
  try {
    return call(I, kind, h, () => encode({ ...task, options: onSnap ? { ...options, snapshotMs } : options }, graph.groups), graphOn.groups, raw);
  } finally {
    onSnap = null;
  }
}

/** 编码、调 dsp_run、解码。h：图的句柄（后处理的活不用，给 0）；groups：组号 → 结果里要换成的组对象；raw 不解码，交回原样的字 */
function call(I, kind, h, write, groups, raw = false) {
  let text;
  const t0 = performance.now();
  try {
    text = write();
  } catch (e) {
    return fallback('encode', e.message);
  }
  const t1 = performance.now();
  let code;
  let out;
  try {
    const n = writeInput(I, text);
    code = wasmCall(I, () => I.ex.dsp_run(h, I.inPtr, n));
    out = readOutput(I.ex);
    stats.inBytes += n;
  } catch (e) {
    return failed(e, 'trap');
  }
  const t2 = performance.now();
  stats.encodeMs += t1 - t0;
  stats.wasmMs += t2 - t1;
  if (code !== 0) {
    let msg = out;
    try {
      msg = JSON.parse(out).error;
    } catch {
      /* 原样 */
    }
    // 2：Rust 版不跑的选项（没移的、不认识的 routeOptions 键）；3：这个网址不能用 Rust 引擎；别的是出错
    return fallback(code === 2 ? 'option' : code === 3 ? 'host' : 'error', msg);
  }
  let value;
  try {
    value = raw ? out : decode(out, groups);
  } catch (e) {
    return fallback('decode', e.message);
  }
  stats.decodeMs += performance.now() - t2;
  stats.tasks++;
  stats[kind]++;
  return value;
}

/**
 * 后处理的活写成标准 JSON：布局用到的组写全一份（排紧的那套几何 tight 不带，pos 的 g 用到它时它自己就是一个组），pos 的 g 写成 {"$group":"#第几个"}；
 * ctx 里没给的（null、undefined）不写；names 是说明里要用的物品名字。groups 收「#第几个」→ 原来的组对象
 */
function finishText(kind, layout, ctx, other, groups) {
  const refs = [];
  const own = [];
  const refOf = new Map();
  const pos = new Map();
  for (const [id, p] of layout.pos) {
    let ref = refOf.get(p.g);
    if (!ref) {
      ref = { id: `#${refs.length}` };
      const { tight, ...g } = p.g;
      refOf.set(p.g, ref);
      refs.push(ref);
      own.push(g);
      groups.set(ref.id, p.g);
    }
    pos.set(id, { ...p, g: ref });
  }
  const lean = {};
  for (const k of Object.keys(ctx)) if (ctx[k] != null) lean[k] = ctx[k];
  const names = {};
  for (const ch of layout.chains ?? []) {
    const id = realItem(ch.itemId);
    const name = ITEMS.get(id)?.name;
    if (name != null) names[id] = name;
  }
  const task = { kind, groups: own, layout: { ...layout, pos }, ctx: lean, names };
  if (kind === 'reroute') task.other = other;
  return encode(task, refs);
}

/**
 * 一份后处理的活（tasks.js 的 runTask、index.js 的 runRequest）：{ kind: 'finish', cand, ctx } → 同 finishOne，{ kind: 'reroute', layout, ctx, other } → 同 rerouteTail。
 * 交来的布局不改。开关关着、跑不了时返回 undefined，调用方照 JS 跑。
 * 只做换先后的其中一遍时（ctx.attachOnly，index.js 的 finishOn）返回 { class, cost, area, retry, text }：结果还是字，挑中的那遍才解开（openFinish）。
 * 别的带 lazy 时也交回字（{ text }），过了线程再由主线程解开（openFinish、openLayout）
 */
export function rustFinish(task) {
  if (mode !== 'rust') return undefined;
  const I = instance();
  if (!I) return fallback('load', loadError?.message ?? '没有实例');
  const groups = new Map();
  const layout = task.kind === 'finish' ? task.cand.layout : task.layout;
  const one = task.kind === 'finish' && task.ctx.attachOnly != null;
  const r = call(I, task.kind, 0, () => finishText(task.kind, layout, task.ctx, task.other, groups), groups, one || task.lazy === true);
  if (one && r !== undefined) {
    const cut = r.indexOf('\n');
    return { ...decode(r.slice(0, cut)), text: r.slice(cut + 1) };
  }
  if (task.lazy && r !== undefined) return r === 'null' || r.startsWith('{"attachRetry"') ? decode(r) : { text: r };
  if (task.kind !== 'finish' || !r || r.attachRetry) return r;
  return { ...task.cand, ...r };
}
/** 挑中的那一遍（rustFinish 的 text）解成结果。cand 是当初交出去的候选 */
export function openFinish(text, cand) {
  const r = openLayout(text, cand.layout);
  return r && { ...cand, ...r };
}
/** 后处理交回来的字解开。from 是当初交出去的布局：组照它里面头一次碰到的先后编号，同 finishText */
export function openLayout(text, from) {
  const groups = new Map();
  const seen = new Set();
  for (const p of from.pos.values()) {
    if (seen.has(p.g)) continue;
    groups.set(`#${seen.size}`, p.g);
    seen.add(p.g);
  }
  return decode(text, groups);
}

/** wasm 里出了事（trap、送图失败）：扔掉实例（下次重建），记成退回 */
function failed(e, reason) {
  if (reason === 'trap') {
    stats.traps++;
    inst = null;
    graphOn = null;
  }
  const msg = `${e?.message ?? e}${lastPanic ? `（panic：${lastPanic}）` : ''}`;
  lastPanic = null;
  return fallback(reason, msg);
}

/**
 * 出图后跑一遍看产量（rust/crates/flow）：net 是 src/emit/flow-net.js 从蓝图读的网络，order 是怎么跑（flow-check.js）。
 * 只有 Rust 这一份：开关没开、跑不了时返回 undefined，这张图就不量
 */
export function rustFlow(task) {
  if (mode !== 'rust') return undefined;
  const I = instance();
  if (!I) return fallback('load', loadError?.message ?? '没有实例');
  return call(I, 'flow', 0, () => JSON.stringify(task), null);
}

/**
 * 帮手线程的一份活（tasks.js 的 runTask，kind 'search' | 'cands' | 'neighbors'）。开关关着、或者这份活 Rust 跑不了（出错）时
 * 返回 undefined，调用方照 JS 跑。graph 是这个线程里这份活的图（tasks.js 的 graphOf）
 */
export function rustTask(task, graph) {
  if (mode !== 'rust') return undefined;
  if (task.kind === 'search') {
    const { options, rounds, lazy } = task;
    if (!lazy) return run('search', graph, { kind: 'search', options, rounds });
    const out = run('search', graph, { kind: 'search', options, rounds, lazy }, true);
    return out === undefined ? undefined : apart(out);
  }
  if (task.kind === 'cands') return run('cands', graph, { kind: 'cands', options: task.options, part: task.part, parts: task.parts });
  if (task.kind === 'neighbors') {
    const { kind, source, ro, swaps, slide, station } = task;
    return run(kind, graph, { kind, source, ro, swaps, slide, station });
  }
  return undefined;
}

/**
 * 搜索结果分开写的那种（rust/crates/plan/src/place/io.rs 的 rounds_apart）：各轮只解开合并要看的几样，整张的原样带着字（text）过线程，
 * 主线程用得上的才解开（place.js 的 openKept）
 */
function apart(out) {
  const lines = out.split('\n');
  let k = 0;
  return decode(lines[0]).map(({ at, best, archive, ...round }) => {
    for (const e of archive) e.text = lines[++k];
    if (at === null) best.text = lines[++k];
    else best.same = archive[at];
    return { ...round, best, archive };
  });
}
const groupsOf = new WeakMap();
/** 一张的字 → 排法和布局，组换成这张图里的 */
export function openText(text, graph) {
  let groups = groupsOf.get(graph);
  if (!groups) groupsOf.set(graph, (groups = new Map(graph.groups.map((g) => [g.id, g]))));
  return decode(text, groups);
}

/** 单线程驱动的搜索（index.js 的 runRequest，place.js 的 optimize）；同 rustTask，跑不了返回 undefined */
export function rustOptimize(graph, options) {
  if (mode !== 'rust') return undefined;
  // 工作量的账（routeOptions.workStats）：单线程驱动在搜索前后读这个线程 JS 的计数器（work.js），Rust 跑的不进账
  if (options?.routeOptions?.workStats === true) return fallback('work', '记工作量的账（routeOptions.workStats）的搜索照 JS 跑');
  return run('optimize', graph, { kind: 'optimize', options });
}

/**
 * 不看开关和上面那条（工作量的账），直接在 Rust 里跑一份活（{ kind: 'search' | 'cands' | 'optimize', … }）：对拍工具用
 * （tools/rust/wasm-golden.mjs 的 optimize 带着 routeOptions.workStats，要比 Rust 那份每轮的账）。跑不了返回 undefined
 */
export function rustRun(graph, task) {
  return run(task.kind, graph, task);
}

/** 开关开着、可这份活不交给 Rust（比如记工作量的账的 work: true，线程计数器只有 JS 那份在数）：记成退回 */
export function skipRust(reason, detail) {
  if (mode === 'rust') fallback(reason, detail);
}

/**
 * 页面要 Rust、可这一整次排图照 JS 跑（网页后台线程的 engineApply：wasm 还在下载、编译，不等它）：不看这个线程现在的开关，记一次退回
 */
export function countFallback(reason, detail) {
  fallback(reason, detail);
}

/** 这个线程在 Rust 里跑完了几份活、各种原因退回了几次（便宜，网页后台线程每份活前后各取一次，算这一次排图用的是哪份引擎） */
export const engineCounts = () => ({ tasks: stats.tasks, reasons: { ...stats.reasons } });

/** 这个线程的账：开关、读没读成、各项计数和用时；有实例时带上 Rust 那边的账（rust）和线性内存多大 */
export function engineStats() {
  const out = { tid, mode, loaded: !!compiled, loadError: loadError ? String(loadError.message ?? loadError) : null, ...stats, reasons: { ...stats.reasons } };
  if (inst) {
    try {
      const ex = inst.ex;
      const n = ex.dsp_stats();
      out.rust = JSON.parse(td.decode(new Uint8Array(ex.memory.buffer, ex.dsp_out_ptr(), n)));
      out.memoryBytes = inst.ex.memory.buffer.byteLength;
    } catch {
      /* 读不到就不带 */
    }
  }
  return out;
}

// ---------- 标准 JSON ----------

const TYPED = { Int8Array, Uint8Array, Uint8ClampedArray, Int16Array, Uint16Array, Int32Array, Uint32Array, Float32Array, Float64Array };

/** 数：有限且不是 -0 的照 JSON（JS 的最短往返写法），别的打标签 */
const numText = (x) => (Number.isFinite(x) ? (Object.is(x, -0) ? '{"$num":"-0"}' : '' + x) : x !== x ? '{"$num":"NaN"}' : x > 0 ? '{"$num":"Infinity"}' : '{"$num":"-Infinity"}');

/**
 * 写成标准 JSON（同 tools/rust/cjson.mjs 的 cjson(v, { groups, fn: 'throw' })）：groups（图的组对象）只在这个数组里写全，
 * 别处写 {"$group": 组号}（组的 tight 也一样，别处写 {"$tight": 组号}）。函数、类的实例、数组空洞照样报错（调用方退回 JS）
 */
export function encode(value, groups = null) {
  const gid = new Map();
  const tightOf = new Map();
  if (groups)
    for (const g of groups) {
      gid.set(g, g.id);
      if (g.tight) tightOf.set(g.tight, g.id);
    }
  let out = '';
  const walk = (v, parent) => {
    switch (typeof v) {
      case 'number':
        out += numText(v);
        return;
      case 'string':
        out += JSON.stringify(v);
        return;
      case 'boolean':
        out += v ? 'true' : 'false';
        return;
      case 'undefined':
        out += '{"$undef":1}';
        return;
      case 'object':
        break;
      default:
        throw new Error(`交给 Rust 的数据里有${typeof v === 'function' ? `函数 ${v.name}` : ` ${typeof v}`}`);
    }
    if (v === null) {
      out += 'null';
      return;
    }
    if (parent !== groups) {
      const id = gid.get(v);
      if (id !== undefined) {
        out += `{"$group":${JSON.stringify(id)}}`;
        return;
      }
      if (tightOf.size && parent?.tight !== v) {
        const t = tightOf.get(v);
        if (t !== undefined) {
          out += `{"$tight":${JSON.stringify(t)}}`;
          return;
        }
      }
    }
    if (Array.isArray(v)) {
      out += '[';
      for (let i = 0; i < v.length; i++) {
        if (i) out += ',';
        if (!(i in v)) throw new Error('交给 Rust 的数组有空洞');
        walk(v[i], v);
      }
      out += ']';
    } else if (v instanceof Map) {
      out += '{"$map":[';
      let i = 0;
      for (const [k, x] of v) {
        out += i++ ? ',[' : '[';
        walk(k, v);
        out += ',';
        walk(x, v);
        out += ']';
      }
      out += ']}';
    } else if (v instanceof Set) {
      out += '{"$set":[';
      let i = 0;
      for (const x of v) {
        if (i++) out += ',';
        walk(x, v);
      }
      out += ']}';
    } else if (ArrayBuffer.isView(v)) {
      const t = v.constructor.name;
      if (!TYPED[t]) throw new Error(`交给 Rust 的数据里有 ${t}`);
      out += `{"$typed":[${JSON.stringify(t)},[`;
      for (let i = 0; i < v.length; i++) out += (i ? ',' : '') + numText(v[i]);
      out += ']]}';
    } else {
      const proto = Object.getPrototypeOf(v);
      if (proto !== Object.prototype && proto !== null) throw new Error(`交给 Rust 的数据里有 ${v.constructor?.name} 的实例`);
      out += '{';
      let first = true;
      for (const k of Object.keys(v)) {
        if (!first) out += ',';
        first = false;
        out += JSON.stringify(k.charCodeAt(0) === 36 ? '$' + k : k);
        out += ':';
        walk(v[k], v);
      }
      out += '}';
    }
  };
  walk(value, null);
  return out;
}

/** 标签 → 值 */
function tagged(tag, x, groups) {
  switch (tag) {
    case '$undef':
      return undefined;
    case '$num':
      if (x === '-0') return -0;
      if (x === 'NaN') return NaN;
      if (x === 'Infinity') return Infinity;
      if (x === '-Infinity') return -Infinity;
      throw new Error(`不认识的 $num：${x}`);
    case '$map': {
      const m = new Map();
      for (const [k, v] of x) m.set(revive(k, groups), revive(v, groups));
      return m;
    }
    case '$set': {
      const s = new Set();
      for (const v of x) s.add(revive(v, groups));
      return s;
    }
    case '$typed': {
      const T = TYPED[x[0]];
      if (!T) throw new Error(`不认识的类型数组 ${x[0]}`);
      return T.from(x[1], (v) => revive(v, groups));
    }
    case '$group': {
      const g = groups?.get(x);
      if (!g) throw new Error(`结果里的组 ${x} 不在这张图里`);
      return g;
    }
    case '$tight': {
      const g = groups?.get(x)?.tight;
      if (!g) throw new Error(`结果里的组 ${x} 没有排紧的几何`);
      return g;
    }
    default:
      throw new Error(`结果里有不认识的标签 ${tag}`);
  }
}

/** JSON.parse 出来的值里认标签（原地改，返回换好的值） */
function revive(v, groups) {
  if (typeof v !== 'object' || v === null) return v;
  if (Array.isArray(v)) {
    for (let i = 0; i < v.length; i++) {
      const x = v[i];
      if (typeof x === 'object' && x !== null) v[i] = revive(x, groups);
    }
    return v;
  }
  let n = 0;
  let first = null;
  let dollar = false;
  for (const k in v) {
    if (n++ === 0) first = k;
    if (k.charCodeAt(0) === 36) dollar = true;
  }
  // 只有一个键、以一个 $ 开头的是标签（真对象里的 $ 键都多加了一个 $）
  if (n === 1 && dollar && first.charCodeAt(1) !== 36) return tagged(first, v[first], groups);
  if (dollar) {
    // 有 $$ 开头的键：去掉一个 $，照原来的先后重建
    const o = {};
    for (const k in v) o[k.charCodeAt(0) === 36 ? k.slice(1) : k] = revive(v[k], groups);
    return o;
  }
  for (const k in v) {
    const x = v[k];
    if (typeof x === 'object' && x !== null) v[k] = revive(x, groups);
  }
  return v;
}

/** 标准 JSON → JS 的值；groups：组号 → 这个线程的图里的组对象 */
export function decode(text, groups = null) {
  return revive(JSON.parse(text), groups);
}
