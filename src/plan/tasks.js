// 线程池里的一份活（网页的后台线程和命令行的 worker_threads 共用）：输入输出都能结构化克隆。
//   { kind: 'search', calc, options, rounds }  跑搜索里指定的几轮退火 → searchRounds 的结果
//   { kind: 'cands', calc, options, part, parts } 评估初始解的第 part 片（共 parts 片）→ evalCands 的结果（routeOptions.splitCands）
//   { kind: 'finish', cand, ctx }              一个候选的后处理 → finishOne 的结果（ctx.attachTry 拆开接站时可能是 { attachRetry: true }，见 finishOne）
//   { kind: 'reroute', layout, ctx, other }    提前算的挑中时的第一次重走（planLineAsync 的 finishBatch）→ rerouteTail 的结果
//   { kind: 'plan', calc, options }            整条产线单线程规划（基准、压力测试并行跑多条产线用）→ 去掉 graph 的 planLine 结果
// 带 work: true 的（多线程驱动记工作量的账时，index.js 的 countedPool）回 { r: 上面的结果, w: 这份活干的（work.js 的 workSince） }
import { buildGraph } from './graph.js';
import { searchRounds, evalCands, exactKey } from './place.js';
import { finishOne, rerouteTail, planLine } from './index.js';
import { snapWork, workSince } from './work.js';

// 同一条产线的几份搜索活（同一段里分到这个线程的几轮、没达标接着搜的下一段）共用一张生产图（只读）：
// place.js 记下的初始解评估（candsMemo）按图认，同一张图才能接着用
let graphMemo = null;
function graphOf(calc) {
  const key = exactKey(calc);
  if (key === null) return buildGraph(calc);
  if (graphMemo?.key !== key) graphMemo = { key, graph: buildGraph(calc) };
  return graphMemo.graph;
}

export function runTask(task) {
  if (task.work === true) {
    const a = snapWork();
    const r = runTask({ ...task, work: false });
    return { r, w: workSince(a) };
  }
  if (task.kind === 'search') return searchRounds(graphOf(task.calc), task.options, task.rounds);
  if (task.kind === 'cands') return evalCands(graphOf(task.calc), task.options, task.part, task.parts);
  if (task.kind === 'finish') return finishOne(task.cand, task.ctx);
  if (task.kind === 'reroute') return rerouteTail(task);
  if (task.kind === 'plan') {
    const p = planLine(task.calc, task.options);
    const out = { ...p };
    delete out.graph;
    return out;
  }
  throw new Error(`未知任务 ${task.kind}`);
}
