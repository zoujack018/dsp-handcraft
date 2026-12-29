// 线程池里的一份活（网页的后台线程和命令行的 worker_threads 共用）：输入输出都能结构化克隆。
//   { kind: 'search', calc, options, rounds }  跑搜索里指定的几轮退火 → searchRounds 的结果。
//     带 lazy: true 的（多线程驱动派的），Rust 跑的整张布局留着字过线程，主线程用得上的才解开（rust-engine.js 的 apart、place.js 的 openKept）；finish、reroute 也认
//   { kind: 'cands', calc, options, part, parts } 评估初始解的第 part 片（共 parts 片）→ evalCands 的结果（routeOptions.splitCands）
//   { kind: 'neighbors', calc, source, ro, swaps, slide, station }  终盘骨架的局部换序或行内平移
//   { kind: 'finish', cand, ctx }              一个候选的后处理 → finishOne 的结果（ctx.attachTry 拆开接站时可能是 { attachRetry: true }，见 finishOne）
//   { kind: 'reroute', layout, ctx, other }    提前算的挑中时的第一次重走（planLineAsync 的 finishBatch）→ rerouteTail 的结果
//   { kind: 'plan', calc, options }            整条产线单线程规划（基准、压力测试并行跑多条产线用）→ 去掉 graph 的 planLine 结果
//   { kind: 'fold', str, … }                   一张平铺的图叠带、过全部的关（fold/line.js 的 foldLine）
// 带 work: true 的（多线程驱动记工作量的账时，index.js 的 countedPool）回 { r: 上面的结果, w: 这份活干的（work.js 的 workSince） }
//   { kind: 'engineStats' }                    这个线程搜索引擎的账（rust-engine.js 的 engineStats，量 Rust 版用）
// 引擎开成 Rust 时（engine.js），search、cands、neighbors、finish、reroute 交给 wasm（rust-engine.js），结果和 JS 的一样；跑不了的退回 JS
import { carveGroup } from './carve.js';
import { buildGraph } from './graph.js';
import { searchRounds, evalCands, exactKey } from './place.js';
import { foldLine } from './fold/line.js';
import { finishOne, rerouteTail, planLine } from './index.js';
import { snapWork, workSince } from './work.js';
import { rustTask, rustFinish, rustFlow, skipRust, engineStats, engineMode } from './rust-engine.js';

const RUST_KINDS = ['search', 'cands', 'neighbors', 'finish', 'reroute'];

// 同一条产线的几份搜索活（同一段里分到这个线程的几轮、没达标接着搜的下一段）共用一张生产图（只读）：
// place.js 记下的初始解评估（candsMemo）按图认，同一张图才能接着用
// 留最近两张：跨线图的两块一起排，活是换着来的
let graphMemo = [];
function graphOf(calc) {
  const key = exactKey(calc);
  if (key === null) return buildGraph(calc);
  const hit = graphMemo.find((x) => x.key === key) ?? { key, graph: buildGraph(calc) };
  if (graphMemo[0] !== hit) graphMemo = [hit, ...graphMemo.filter((x) => x !== hit)].slice(0, 2);
  return hit.graph;
}

export function runTask(task) {
  if (task.work === true) {
    // 工作量的账数的是这个线程 JS 的计数器（work.js），Rust 跑的不进账：这种活照 JS 跑
    if (RUST_KINDS.includes(task.kind)) skipRust('work', '记工作量的账（work: true）的活照 JS 跑');
    const a = snapWork();
    const r = jsTask({ ...task, work: false });
    return { r, w: workSince(a) };
  }
  // task.engine === 'js'：这份活钉住用 JS（网页的测速，worker/bench.js 的 timeBench）
  if ((task.kind === 'search' || task.kind === 'cands' || task.kind === 'neighbors') && engineMode() === 'rust' && task.engine !== 'js') {
    const graph = graphOf(task.calc);
    const r = rustTask(task, graph); // Rust 跑不了时是 undefined（已经记成退回），照 JS 跑
    if (r !== undefined) return r;
    if (task.kind === 'neighbors') return carveGroup(graph, task);
    return task.kind === 'search' ? searchRounds(graph, task.options, task.rounds) : evalCands(graph, task.options, task.part, task.parts);
  }
  // 后处理：Rust 跑不了时是 undefined（已经记成退回），照 JS 跑；接不上物流站的结果是 null
  if ((task.kind === 'finish' || task.kind === 'reroute') && engineMode() === 'rust' && task.engine !== 'js') {
    const r = rustFinish(task);
    if (r !== undefined) return r;
    if (task.ctx.attachOnly) return null; // 换先后的几遍只有 Rust 做：JS 只做头一遍
  }
  return jsTask(task);
}

function jsTask(task) {
  if (task.kind === 'search') return searchRounds(graphOf(task.calc), task.options, task.rounds);
  if (task.kind === 'cands') return evalCands(graphOf(task.calc), task.options, task.part, task.parts);
  if (task.kind === 'neighbors') return carveGroup(graphOf(task.calc), task);
  if (task.kind === 'finish') return finishOne(task.cand, task.ctx);
  if (task.kind === 'reroute') return rerouteTail(task);
  if (task.kind === 'plan') {
    const p = planLine(task.calc, task.options);
    const out = { ...p };
    delete out.graph;
    return out;
  }
  if (task.kind === 'flow') return rustFlow(task) ?? null; // 只有 Rust 一份：跑不了就不量
  if (task.kind === 'fold') return foldLine(task);
  if (task.kind === 'engineStats') return engineStats();
  throw new Error(`未知任务 ${task.kind}`);
}
