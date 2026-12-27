// 网页后台（web/src/worker.js）的一段：开搜前的预计用时。
import { buildGraph } from '../../../src/plan/graph.js';
import { pileCapOf } from '../../../src/plan/piling.js';
import { DEFAULTS as ROUTE_DEFAULTS } from '../../../src/plan/route.js';
import { engineMode } from '../../../src/plan/rust-engine.js';
import { EFFORT } from '../../../src/plan/tuning-live.js';
import { SORTER_SPEED } from '../../../src/rules/sorter.js';
import { ESTIMATE_BENCH_MS } from '../estimate-speed.js';
import { sprayOf } from '../line-tech.js';
import { beltZoneOf, noPile, sorterStackOf } from './params.js';
import { hub } from './state.js';

// 开搜前估整次（搜索和后处理）的 log 秒数。tools/time-survey 在 M6 上分引擎拟合，
// 只用开搜前能算的量。纬度与档位一起计，赤道标准档的减步数也在系数里。
export const TIME_MODEL = {
  ref: { benchMs: ESTIMATE_BENCH_MS, threads: 8 }, // 两套都用网页的 JS 测速换算
  js: {
    intercept: -4.783407307412269,
    logMachines: 0.24185087595940993,
    logItems: 1.0457150955631065,
    logSplit: 1.363655170713153,
    fine: 1.7865804688948754,
    normalHigh: 0.41011904252398884,
    crossSize: 1.6240025071265756,
    spray: 0.37087484457551334,
    hint: 0.8223478859620279,
    over100: 0.38797817366015286,
    laneBand: 0.9750910269166326,
    normalHard: 0.7652026352390511,
    normalSmall: 0.46029513188616744,
    targetCount: 0.1468869255986022,
    noPower: -0.2012448042328329,
  },
  rust: {
    intercept: -4.847832332535066,
    logMachines: 0.20713185277317267,
    logItems: 0.7967992309878292,
    logSplit: 0.9968490117293274,
    fine: 1.0610169307715753,
    normalHigh: 0.2324293014522405,
    crossSize: 1.5146435659876443,
    spray: 0.5880288400965697,
    hint: 1.2636326681101546,
    over100: 0.49387201933157293,
    laneBand: 1.871572531185268,
    normalHard: 0.43050109659953817,
    normalSmall: 0.5976322371235347,
  },
  segs: { normal: { ok: 1, flag: 6 }, fine: { ok: 8, flag: 9 } }, // 只用来把整次摊到各段，快档按标准档
};

// 和 tools/time-survey/features.mjs 同口径。按拆带方案或运力估带数，无须先排一遍。
function TIME_TERMS(calc, graph, p, name, flag) {
  const groups = graph?.groups ?? calc.units;
  const machines = Math.max(1, groups.reduce((n, g) => n + g.count, 0)); // 研究站一叠算一台
  const items = Math.max(1, graph ? graph.items.size : new Set(calc.flows.map((f) => f.itemId + ':' + !!f.byproduct)).size);
  const area = graph ? groups.reduce((n, g) => n + g.count * g.pitch * g.bodyHeight, 0) : 0;
  const cap = BELT_CAP[Number(p.belt)] ?? BELT_CAP[3];
  const rawCap = p.station ? cap * Number(p.pile || 1) : cap;
  const stack = sorterStackOf(p);
  const productCap = stack > 1 ? cap * stack : noPile(p) ? cap : Math.max(cap, pileCapOf(cap, ROUTE_DEFAULTS.pileModel));
  let lanes = 0;
  if (graph) for (const it of graph.items.values()) {
    const capacity = it.producer === 'RAW' ? rawCap : productCap;
    lanes += it.lanePlan?.length ?? Math.max(1, Math.ceil(it.rate / capacity - 1e-9));
  }
  if (!lanes) lanes = items;
  const fine = +(name === 'fine');
  const high = +(beltZoneOf(p) === 'high');
  const hinge = (x, cut) => Math.max(0, Math.log(Math.max(x, 1e-9) / cut));
  return {
    logMachines: Math.log(machines), logItems: Math.log(items), logSplit: Math.log(lanes / items),
    fine, normalHigh: (1 - fine) * high,
    crossSize: high && p.station ? Math.min(1, hinge(area, 400) / Math.log(6)) : 0,
    spray: +(sprayOf(p).level > 0), hint: +!!calc.sorterHint,
    over100: hinge(machines, 100), laneBand: Math.min(1, hinge(lanes, 22)),
    normalHard: (1 - fine) * flag * +(Number(p.sorter) !== 2014),
    normalSmall: (1 - fine) * Math.max(0, Math.log(10 / lanes)),
    targetCount: calc.targets.length, noPower: +!p.power,
  };
}
const BELT_CAP = { 1: 360, 2: 720, 3: 1800 }; // 每条带每分钟运多少（不叠）
const RAMP_TIME = 0.7; // 档位（EFFORT）写了 iterRamp 时预计用时乘这个数（见 estimateSeconds）；现在三档都不开、哪一档都不乘
const FINISH_SHARE = 0.02; // 每段里算给后处理的份额（previewer 的 liveEst 要加上它）

/**
 * 开搜前的瓶颈：某组每台的进料或出料超过一根 1 格分拣器速度的八成（按 1 倍判会漏）、某条带的流量超过运力 1.5 倍、或者组数很多。
 * 有瓶颈的线往往一段搜不达标，要多搜好几段
 */
export function bottleneck(graph, p) {
  const speed = (SORTER_SPEED[Number(p.sorter)] ?? SORTER_SPEED[2013])[1];
  const cap0 = BELT_CAP[Number(p.belt)] ?? BELT_CAP[3];
  let sorterLoad = 0;
  let beltLoad = 0;
  for (const it of graph.items.values()) {
    // 运力和规划器排的一样：物流站出的原料能叠；产物带默认过自动集装机（route.js 的 pilers、plan/piling.js 的 pileCapOf，noPile 时不放）；
    // 集装分拣器叠层时按 cap0 × 层数、不算集装机（sorterStackOf，同 layout/belts.js 的 pileCap）
    const cap = it.producer === 'RAW' ? (p.station ? cap0 * Number(p.pile || 1) : cap0) : sorterStackOf(p) > 1 ? cap0 * sorterStackOf(p) : Math.max(noPile(p) ? cap0 : Math.max(cap0, pileCapOf(cap0, ROUTE_DEFAULTS.pileModel)), cap0);
    const toGroup = new Map();
    for (const c of it.consumers) {
      beltLoad = Math.max(beltLoad, c.rate / cap);
      if (graph.byId.has(c.to)) toGroup.set(c.to, (toGroup.get(c.to) ?? 0) + c.rate);
    }
    for (const [to, rate] of toGroup) sorterLoad = Math.max(sorterLoad, rate / graph.byId.get(to).count / speed);
  }
  for (const g of graph.groups) {
    for (const o of g.outputs) {
      sorterLoad = Math.max(sorterLoad, o.perFactory / speed);
      beltLoad = Math.max(beltLoad, (o.perFactory * g.count) / cap0);
    }
  }
  return sorterLoad > 0.8 || beltLoad > 1.5 || graph.groups.length >= 36;
}

/**
 * 勾了「禁用叠带」：叠的那段时间省下来，页面写的预计用时乘这个。Mac mini 上开、关各排一遍，40 道真实题总用时 0.78 倍（小线省得多，中位 0.57 倍，
 * 但只差零点几秒），26 张大图 0.89 倍（2026/12/27）。切不切块照旧按不乘的估
 */
export const flatTime = (p) => (p.fold === '0' ? 0.85 : 1);

// 开排时 engineApply 已定下这一份的模式。编译失败时开关仍是 rust，搜索会退回 JS。
// 预告则看下一份现在开排能用的引擎，不能沿用上一份的开关。
export function estimateSeconds(calc, effort, p, threads, engine = engineMode() === 'rust' && !hub.engineMsg?.error ? 'rust' : 'js', devFactor = hub.bench ? hub.bench.ms / TIME_MODEL.ref.benchMs : 1) {
  const name = Object.keys(EFFORT).find((k) => EFFORT[k] === effort) ?? 'normal';
  let graph = null;
  try {
    graph = buildGraph(calc);
  } catch {
    graph = null; // 有还不支持的工厂：让规划那边照常报错、建议外部供应，这里不抢着抛
  }
  const flag = graph ? bottleneck(graph, p) : calc.units.length >= 36;
  const terms = TIME_TERMS(calc, graph, p, name, flag);
  const weights = TIME_MODEL[engine];
  let logSec = weights.intercept;
  for (const key in weights) if (key !== 'intercept') logSec += weights[key] * terms[key];
  const waves = Math.ceil(effort.restarts / Math.max(1, threads)); // 单线程时各轮一轮接一轮跑
  const unscaled = Math.exp(logSec) * devFactor * waves;
  const maxSec = effort.untilTarget?.maxMs ? effort.untilTarget.maxMs / 1000 : Infinity;
  const total = Math.min(maxSec, unscaled * (effort.iterRamp > 1 ? RAMP_TIME : 1));
  const segs = (TIME_MODEL.segs[name] ?? TIME_MODEL.segs.normal)[flag ? 'flag' : 'ok'];
  const search = (total * (1 - FINISH_SHARE)) / segs;
  const finish = (total * FINISH_SHARE) / segs;
  // 预告还要一份不乘 RAMP_TIME 的总数，复用同一份图和特征。
  return { search, finish, segs, skipSeconds: effort.iterRamp > 1 ? Math.min(maxSec, unscaled) : (search + finish) * segs };
}
