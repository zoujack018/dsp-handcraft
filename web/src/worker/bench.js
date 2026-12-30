// 网页后台（web/src/worker.js）的一段：测速。
import { calculate } from '../../../src/calc/calculator.js';
import { planSteps } from '../../../src/plan/index.js';
import { runTask } from '../../../src/plan/tasks.js';
import { BENCH_STEPS, EFFORT, FEASIBLE_FIRST } from '../../../src/plan/tuning-live.js';
import { splitFraction } from './goals.js';
import { SEARCH_420, lineInput } from './params.js';
import { hub } from './state.js';
import { poolReady } from './threads.js';

// 页面打开、闲下来后测一次这台机器多快（页面发 { type: 'bench' }，每次打开页面一次，页面上不显示）：
// 每个帮手线程同时跑同一段固定的搜索（makeBenchTask：粒子容器 60/分、一组固定的设置、快档第一段的第 0 轮，只跑 BENCH_STEPS 步、不设时间上限），
// 在帮手线程里计时、取中位数；开搜前的预计（estimateSeconds）按它和参照机同一段测速的比折算。只计时，不碰任何规划结果
const BENCH_TARGET = 1206; // 粒子容器
let benchTask = null; // 那份固定的搜索活，只建一次
let benchRunning = false;

export function makeBenchTask() {
  if (benchTask) return benchTask;
  const p = { assembler: '2303', smelter: '2302', chemical: '2309', lat: 'none', lab: '2901', labstack: 15, belt: '3', sorter: '2013', power: 'tesla', station: '', spray: '0', aspect: '3', effort: 'quick', orient: 'h' };
  const targets = [{ target: BENCH_TARGET, rate: 60 }];
  const calc = calculate(lineInput(p, targets, splitFraction(targets, ['精炼油'], {})));
  // 和 planOne 给第一段搜索的设置一样（快档，每段 2 轮）
  const options = {
    ...EFFORT.quick,
    restarts: 2,
    routeOptions: { belt: 3, sorter: 2013, maxAspect: 3, maxWidth: null, maxHeight: null },
    station: null,
    power: 'tesla',
    orient: 'h',
  };
  delete options.untilTarget;
  delete options.core; // 测速一直量主干内核（TIME_MODEL.ref 按它定的），档位的内核改了也不跟着变
  for (const k of [...Object.keys(FEASIBLE_FIRST), ...SEARCH_420]) delete options[k]; // 测速只量机器快慢：搜索的这几项开关不带，和 TIME_MODEL 拟合时那份活一样
  const req = planSteps(calc, options).next().value;
  benchTask = { kind: 'bench', calc, options: { ...req.options, iterations: BENCH_STEPS, timeLimit: null } };
  return benchTask;
}

/**
 * 跑一遍测速的搜索（帮手线程里，或单线程回退时就地），返回毫秒。
 * 搜索引擎开成 Rust 时测速也照 JS 跑（engine: 'js'）：测速只管预计用时（TIME_MODEL 按 JS 拟合）和页面排有带的超时（beltTimeout），
 * 用 Rust 测会快 2.5~4.7 倍，两样都跟着缩、和 JS 那份对不齐。Rust 版要不要按它自己的快慢估时，等定 Rust 版怎么上线时再改
 */
export function timeBench(task) {
  const t0 = performance.now();
  runTask({ kind: 'search', calc: task.calc, options: task.options, rounds: [0], engine: 'js' });
  return performance.now() - t0;
}

export const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export async function runBench() {
  if (hub.bench || benchRunning || hub.planning) return; // 有规划在跑就不测
  benchRunning = true;
  self.postMessage({ type: 'doing', step: 'bench' }); // 页面记下后台在做什么（web/src/alive.js）
  try {
    const task = makeBenchTask();
    const helpers = await poolReady();
    if (hub.planning) return; // 等帮手线程回话的工夫开始了规划：不往它前面插活，这次不测
    let ms;
    let n;
    if (helpers) {
      n = helpers.size;
      ms = median(await Promise.all(Array.from({ length: n }, () => helpers.run(task))));
    } else {
      n = 1;
      ms = timeBench(task);
    }
    if (!(ms > 0)) return;
    hub.bench = { ms, threads: n };
    self.postMessage({ type: 'bench', ms, threads: n });
  } catch {
    hub.bench = null; // 测速出错：照旧按参照机估
  } finally {
    benchRunning = false;
    self.postMessage({ type: 'doing', step: null });
  }
}
