// 搜索的 Rust 引擎（rust/crates/wasm 编的 wasm）在 JS 这边的桥：开关打开时，帮手线程的 search、cands 活（tasks.js 的 runTask）
// 和单线程驱动的搜索（index.js 的 runRequest 里的 optimize）交给 wasm 跑，结果解码成和 JS 的 searchRounds、evalCands、optimize
// 一模一样的对象（Map、组对象的引用、-0 / NaN / Infinity、undefined、键的先后），驱动和后处理照旧是 JS、分不出是谁算的。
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
// 类型数组、组引用（{"$group": 组号}，交回来时换成这个线程的图里的组对象），真对象里以 $ 开头的键多加一个 $。
import { ENGINE_DEFAULT } from './engine.js';

/**
 * wasm 的接口版本（rust/crates/wasm 的 ABI），对不上不用。2：dsp_run 多了返回 2（不跑的选项），规划器跟上了 master 的分拣器两条规则；
 * 3：多了导入 env.where_am_i、返回 3（这个网址不能用）；4：支持跨线块的行宽、空列与接缝高架
 * 5：StationSlots 增加 sharedWarper（共享一格）
 */
const ABI = 5;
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
let lastPanic = null; // wasm panic 时 env.report_panic 交来的消息

// ---------- 账 ----------
const tid = Math.random().toString(36).slice(2, 8); // 认线程用（汇总各帮手线程的账时去重）
const stats = {
  tasks: 0, // 在 Rust 里跑完的活
  search: 0,
  cands: 0,
  optimize: 0,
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

/** 网页：取 wasm、编好（后台线程做一次，编好的模块交给帮手线程） */
export async function compileEngine(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`取不到 ${url}（HTTP ${r.status}）`);
  return WebAssembly.compile(await r.arrayBuffer());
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
  if (after !== before) {
    stats.grows++;
    if (!warned.has('grow')) {
      warned.add('grow');
      console.warn(`[dsp-handcraft] Rust 引擎的内存 grow 了（${before} → ${after} 字节）：初始内存不够（rust/crates/wasm/build.rs），这个线程的类型数组以后会慢`);
    }
  }
  return r;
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

/** 在 Rust 里跑一份活（kind 'search' | 'cands' | 'optimize'）。跑不了返回 undefined（已经记成退回） */
function run(kind, graph, task) {
  if (graph.rowSide) return fallback('rows', '跨线图的一块各行间距不一样（graph.rowSide），Rust 版没移');
  const I = instance();
  if (!I) return fallback('load', loadError?.message ?? '没有实例');
  let h;
  try {
    h = graphHandle(I, graph);
  } catch (e) {
    return failed(e, e.reason === 'graph' ? 'graph' : 'trap');
  }
  let text;
  const t0 = performance.now();
  try {
    text = encode(task, graph.groups);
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
    value = decode(out, graphOn.groups);
  } catch (e) {
    return fallback('decode', e.message);
  }
  stats.decodeMs += performance.now() - t2;
  stats.tasks++;
  stats[kind]++;
  return value;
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

// 全喷主干接力（place.js 的 relayStarts）：接力起排的候选要在 JS 里打 sprayRelay 标记，收尾前按它复核（index.js 的 finishSearch）；
// Rust 版读热启动只取行、块、站位，不打标记，交回的图就漏了复核、和 JS 出的不一样。所以带接力起点的这段搜索照 JS 跑
const relayed = (o) => Array.isArray(o?.masterWarms) && o.masterWarms.some((w) => w?.sprayRelay);
const RELAY_NOTE = '全喷主干接力的候选要在 JS 里打标记、收尾前复核，这段搜索照 JS 跑';

/**
 * 帮手线程的一份活（tasks.js 的 runTask，kind 'search' | 'cands'）。开关关着、或者这份活 Rust 跑不了（要实时预览的快照、出错）时
 * 返回 undefined，调用方照 JS 跑。graph 是这个线程里这份活的图（tasks.js 的 graphOf）
 */
export function rustTask(task, graph) {
  if (mode !== 'rust') return undefined;
  if (task.kind === 'search') {
    if (task.options?.snapshotMs > 0) return fallback('snapshot', '实时预览要每隔一会儿的快照，Rust 版出不了');
    if (relayed(task.options)) return fallback('relay', RELAY_NOTE);
    return run('search', graph, { kind: 'search', options: task.options, rounds: task.rounds });
  }
  if (task.kind === 'cands') return run('cands', graph, { kind: 'cands', options: task.options, part: task.part, parts: task.parts });
  return undefined;
}

/** 单线程驱动的搜索（index.js 的 runRequest，place.js 的 optimize）；同 rustTask，跑不了返回 undefined */
export function rustOptimize(graph, options) {
  if (mode !== 'rust') return undefined;
  if (options?.snapshotMs > 0) return fallback('snapshot', '实时预览要每隔一会儿的快照，Rust 版出不了');
  if (relayed(options)) return fallback('relay', RELAY_NOTE);
  // 工作量的账（routeOptions.workStats）：单线程驱动在搜索前后读这个线程 JS 的计数器（work.js），Rust 跑的不进账
  if (options?.routeOptions?.workStats === true) return fallback('work', '记工作量的账（routeOptions.workStats）的搜索照 JS 跑');
  return run('optimize', graph, { kind: 'optimize', options });
}

/**
 * 不看开关和上面那几条（快照、工作量的账），直接在 Rust 里跑一份活（{ kind: 'search' | 'cands' | 'optimize', … }）：对拍工具用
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
 * 别处写 {"$group": 组号}。函数、类的实例、数组空洞照样报错（调用方退回 JS）
 */
export function encode(value, groups = null) {
  const gid = new Map();
  if (groups) for (const g of groups) gid.set(g, g.id);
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
