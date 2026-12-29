// 只在同一张跨线图里用。排块的宿主、游戏资料、线程池固定，参数以实际交给 planBlock 的两项为准。
import { ASKED, TRIM } from '../model/layout.js';
import { CROSS_MAX_BLOCKS as MAX_BLOCKS, CROSS_MAX_JOINS } from './tuning.js';

// 所有容器都带类型，引用按第一次遇到的顺序编号。保留键序、数组空位、Map/Set 顺序。
// 只认纯数据，函数（如带状态的回调）、访问器、特殊原型等不记。不能直接 stringify 原对象：
// 它会丢 undefined、-0 等，也不能用某个特殊字符串代替它们（可能和输入的字符串撞上）。
function dataKey(...values) {
  const refs = new Map();
  function pack(x) {
    if (x === null || typeof x === 'string' || typeof x === 'boolean') return x;
    if (x === undefined) return ['undefined'];
    if (typeof x === 'number') return Object.is(x, -0) ? ['-0'] : Number.isFinite(x) ? x : [String(x)];
    if (typeof x !== 'object') throw new TypeError();
    if (refs.has(x)) return ['ref', refs.get(x)];
    refs.set(x, refs.size);
    const proto = Object.getPrototypeOf(x);
    const keys = Reflect.ownKeys(x);
    if (proto === Map.prototype && !keys.length) return ['map', Array.from(x, ([k, v]) => [pack(k), pack(v)])];
    if (proto === Set.prototype && !keys.length) return ['set', Array.from(x, pack)];
    const array = Array.isArray(x);
    if (proto !== (array ? Array.prototype : Object.prototype)) throw new TypeError();
    const out = array ? ['array', x.length] : ['object'];
    for (const k of keys) {
      if (array && k === 'length') continue;
      const d = Object.getOwnPropertyDescriptor(x, k);
      if (k === TRIM || k === ASKED) { out.push([k.description, d.value]); continue; } // 别的键都是字符串，撞不上
      if (typeof k !== 'string' || !d.enumerable || !('value' in d)) throw new TypeError();
      out.push(k, pack(d.value));
    }
    return out;
  }
  try {
    // 每份输入各自编号。两个块可能共用游戏资料的 slots，命中一块后它是副本；
    // westPorts 分别克隆两块，拼接只看各自的内容，不按跨块的对象身份认设备。
    return JSON.stringify(values.map((v) => {
      refs.clear();
      return pack(v);
    }));
  } catch {
    return null;
  }
}

/** 一份独立的副本。顶上少放几座（TRIM）、照配方要几成（ASKED）的标记是 Symbol，structuredClone 会丢，照原件补上 */
function copyOf(x) {
  const y = structuredClone(x);
  x.graph?.groups?.forEach((g, i) => { if (g[TRIM]) y.graph.groups[i][TRIM] = g[TRIM]; });
  x.graph?.items?.forEach((f, k) => { if (f[ASKED]) y.graph.items.get(k)[ASKED] = f[ASKED]; });
  return y;
}

/** 一张张往前拿的（more）改成按第几张取，拿过的留着 */
function nth(more) {
  const list = [];
  let ended = false;
  return async (i) => {
    while (list.length <= i && !ended) {
      const x = await more();
      if (x) list.push(x);
      else ended = true;
    }
    return list[i] ?? null;
  };
}

/**
 * 只存跨线要的几项（不留继续优化的闭包、候选等）。第一次交原件，命中交副本，缓存本身不交出去。
 * 撞了每段时限的块也记：那种图本来就跟机器快慢走、重排一遍也不保证一样，用先排好的那张；慢的机器最需要少排。
 * altsOf（大图）：这块手里还有几张能用的。只能往前拿、拿过就没了，所以拿到的跟着块一起留着：返回的 alt(i) 是第 i 张，没有了给 null
 */
export function memoBlocks(planBlock, altsOf = null) {
  const cache = new Map();
  return async (calc, options) => {
    // 先探一段（scout）的没被打回来，就是照常排完的：探不探都是那张
    const { scout, halted, ...rest } = options; // halted：半路叫停，停了的（null）不记
    const key = dataKey([calc, rest]);
    const hit = cache.get(key);
    if (hit && !(hit.scouted && scout == null)) {
      cache.delete(key);
      cache.set(key, hit);
      const { alt, ...kept } = hit;
      return { plan: copyOf(kept), alt, reused: true, cacheable: true };
    }
    const plan = await planBlock(calc, options);
    if (!plan) return { plan, reused: false, cacheable: false };
    const cacheable = key !== null;
    const alt = altsOf && plan.layout.feasible ? nth(altsOf(plan)) : null;
    if (cacheable) {
      const { layout, graph, stationFallback, scouted, pileFrom } = plan;
      if (cache.size >= MAX_BLOCKS) cache.delete(cache.keys().next().value);
      cache.set(key, { ...copyOf({ layout, graph, stationFallback, ...(scouted ? { scouted } : null), ...(pileFrom ? { pileFrom } : null) }), ...(alt ? { alt } : null) });
    }
    return { plan, alt, reused: false, cacheable };
  };
}

// 给的宽度不同，仍须重排。排完才看交给拼接的实际宽高和整份排法。只略去重走的计时，
// westPorts、assembleMid、出图、检查都不读这些计数。浅复制后删，原块保留自己的账。
function joinInput({ graph, layout }) {
  const L = { ...layout };
  if (L.reroute) {
    L.reroute = { ...L.reroute };
    for (const k of ['ms', 'mapMs', 'powMs', 'setupMs', 'passMs', 'repairMs']) delete L.reroute[k];
  }
  if (L.rerouteGuard) {
    L.rerouteGuard = { ...L.rerouteGuard };
    delete L.rerouteGuard.ms;
    delete L.rerouteGuard.tryMs;
  }
  return { graph, layout: L };
}

/** 缓存最近的拼接（不留高架、留高架）。原结果到 planCross 返回前只读，命中时给新一轮独立副本。 */
export function memoJoins(log) {
  const cache = new Map();
  return (opts, parts, finish, inputs) => {
    const key = dataKey(opts, joinInput(parts.south), joinInput(parts.north));
    // fitFirst 还要比较整轮（包括换过线方式、留高架等重试），复用同一把键，不再序列化一次。
    inputs?.push(key);
    if (key === null) return finish();
    const hit = cache.get(key);
    if (hit) {
      log('  两块排法相同，复用拼接和本轮检查');
      return structuredClone(hit);
    }
    const result = finish();
    if (cache.size >= CROSS_MAX_JOINS) cache.delete(cache.keys().next().value);
    cache.set(key, result);
    return result;
  };
}
