// 网页后台（web/src/worker.js）的一段：出图后试跑产量。
import { emitBlueprint } from '../../../src/emit/blueprint.js';
import { ITEMS } from '../../../src/gamedata.js';
import { firstOnly, flowTasks, flowVerdict, fullSure, shareOk, shortGoals, steadyRun } from '../../../src/plan/flow-check.js';
import { planRough } from '../../../src/plan/index.js';
import { engineMode } from '../../../src/plan/rust-engine.js';
import { runTask } from '../../../src/plan/tasks.js';
import { FLOW_ENGINE_WAIT_MS, RETRY_FACTOR, RETRY_MAX_MS, RETRY_MIN_MS } from '../../../src/plan/tuning-live.js';
import { lineParts } from './describe.js';
import { flowGoals } from './goals.js';
import { pilerTechOf } from './params.js';
import { hub } from './state.js';
import { engineApply, poolReady } from './threads.js';

export const retryMs = (first) => Math.min(RETRY_MAX_MS, Math.max(RETRY_MIN_MS, first * RETRY_FACTOR));
/** 试跑这张图要派的活；量不了（有不认得的建筑，或者这张本来就没过检查）返回 null */
function flowJobs(d, p) {
  if (d.error || !d.feasible || !d.check.ok || d.validate?.ok === false || !d.blueprint) return null; // 跨线图没有 validate
  const goals = flowGoals(p);
  const x = flowTasks(d.blueprint, { goals, stack: Number(p.pile || 1), tech: pilerTechOf(p) });
  if (x.skip) console.info(`[dsp-handcraft] 没试跑产量：${x.skip}`);
  return x.tasks ?? null;
}
/** 几次试跑合起来 { ok, share 出到几成, full 从空图开工到满产要几分钟（够产、量得准的才有）, goals: [{ name, rate 要多少, got 实际出多少, short 没产够 }]（每分钟）} */
function flowResult(runs, p) {
  if (!runs?.every(Boolean)) return null;
  const verdict = flowVerdict(runs);
  if (!verdict) return null;
  const { ok, share, rates, full } = verdict;
  const goals = flowGoals(p);
  const short = shortGoals(goals, rates);
  return { ok, share, ...(full != null && fullSure(goals) ? { full } : null), goals: goals.map((g, i) => ({ name: ITEMS.get(g.item).name, rate: g.want ?? g.rate, got: rates[i], short: !ok && short[i] })) };
}
/** 打开页面后的第一张常常赶在 wasm 编好之前就排完（照 JS 排的）：编好了就换上来试跑，还没编好等 1 秒，只等这一回（网慢的不能每张都等） */
let flowWaited = false;
async function engineForFlow() {
  if (hub.engineWant !== 'rust' || engineMode() === 'rust' || !hub.engineReady) return;
  if (!hub.engineGot && !flowWaited) {
    flowWaited = true;
    await Promise.race([hub.engineReady, new Promise((r) => setTimeout(r, FLOW_ENGINE_WAIT_MS))]);
  }
  if (hub.engineGot?.module) engineApply();
}
/**
 * 图一出好就先派试跑（planOne，跨线图是 crossRun），出蓝图码、独立检查、整理结果和它叠着做。只是猜：flowOf 照交出去的那张重新列一遍活，一样才用这里的结果。
 * 只留最近的一份 { key 活的内容, runs: [Promise], dead 有没有出错的 }
 */
let flowAhead = null;
const flowKey = (jobs) => JSON.stringify(jobs[0]); // 几份只有 seed 不同，seed 是定的
export function startFlow(blueprint, p, helpers, cut = (x) => x) {
  if (!helpers || engineMode() !== 'rust') return;
  try {
    const { tasks: all } = flowTasks(blueprint.buildings, { goals: flowGoals(p), stack: Number(p.pile || 1), tech: pilerTechOf(p) });
    const tasks = all && cut(all);
    if (!tasks || (flowAhead && !flowAhead.dead && flowAhead.key === flowKey(tasks))) return; // 量不了，或者这张刚派过
    const ahead = flowAhead = { key: '', runs: tasks.map((t) => helpers.run(t)), dead: false };
    for (const r of ahead.runs) r.catch(() => (ahead.dead = true)); // 没用上的、取消生成时停掉的没人等；帮手线程出过错的到 flowOf 重派
    ahead.key = flowKey(tasks);
  } catch {
    /* 量不了的到 flowOf 再说原因 */
  }
}
/** 先派的那份拿走 / 放回：跨线图叠带时别的图要用这个位子，叠不成再接着等平铺那张的 */
export const takeFlow = () => {
  const ahead = flowAhead;
  flowAhead = null;
  return ahead;
};
export const putFlow = (ahead) => (flowAhead = ahead);
/** 试跑的结果（flowResult）；量不了、没有 Rust、半路取消都返回 null。cut：活要不要少量几段（firstOnly）；run：怎么派给帮手线程，不给就直接派 */
export async function flowOf(d, p, cut = (x) => x, run = null) {
  const ahead = flowAhead;
  flowAhead = null;
  try {
    const all = flowJobs(d, p);
    if (!all) return null;
    const jobs = cut(all);
    await engineForFlow();
    if (engineMode() !== 'rust') return null;
    const helpers = await poolReady();
    if (!helpers) return flowResult(runUntilEnough(jobs), p);
    const going = ahead && !ahead.dead && ahead.key === flowKey(jobs) ? ahead.runs : jobs.map(run ?? ((t) => helpers.run(t)));
    // 叠带实验转回平铺图时也按种子顺序取合格产量，避免最先回来的种子影响报出的数。
    return flowResult(await (p.foldBudget ? Promise.all(going) : firstEnough(going)), p);
  } catch (e) {
    console.info(`[dsp-handcraft] 没试跑产量：${e.message}`);
    return null;
  }
}
const enoughRuns = (runs) => runs.every(Boolean) && flowVerdict(runs)?.ok === true;
/** 帮手线程同时跑着的几次：三次够了就定，不等最慢的那次；不够的等齐，写出来的数才不看谁先回来 */
function firstEnough(going) {
  const runs = [];
  return new Promise((ok, bad) => {
    for (const job of going) {
      job.then((r) => {
        runs.push(r);
        if (runs.length === going.length || enoughRuns(runs)) ok(runs);
      }, bad);
    }
  });
}
/** 在这个线程里一次接一次跑，够了就停 */
export function runUntilEnough(jobs) {
  const runs = [];
  for (const t of jobs) {
    runs.push(runTask(t));
    if (enoughRuns(runs)) break;
  }
  return runs;
}
/** 继续优化换图时试跑一张。helpers 是这一次用的线程池：点了「停下」它就关了，不能像 flowOf 那样再新开一个 */
export async function flowMore(d, p, helpers) {
  const jobs = flowJobs(d, p);
  return jobs && flowResult(helpers ? await firstEnough(jobs.map((t) => helpers.run(t))) : runUntilEnough(jobs), p);
}

/**
 * 判不够的几张图（list 每张 { d, flow }）公平地量：预热、时长、种子都一样，照累计产量算（flow-check.js 的 steadyTasks）。
 * 返回每张的 flow，写的换成长时间的产量，另带 steady（比产量用的）。够不够还是平时那几段说了算：长时间够的可能只看过头一段（跨线图的备选），
 * 照平时的补判一次；补判还是不够的（料要存两三个小时）照旧算不够，写的数不换。
 * 量不了、没有 Rust、半路取消都返回 null。helpers 同 flowMore，不给就用现成的线程池；off() 不用做了：没有帮手时一份一让，取消的消息才进得来
 */
export async function flowSteady(list, p, { helpers, off = () => false } = {}) {
  try {
    const jobs = list.map(({ d }) => flowJobs(d, p));
    if (!jobs.every(Boolean) || engineMode() !== 'rust') return null;
    const pool = helpers === undefined ? await poolReady() : helpers;
    const goals = flowGoals(p);
    let turn = Promise.resolve();
    const here = (t) => (turn = turn.then(async () => {
      await new Promise((go) => setTimeout(go));
      return off() ? null : runTask(t);
    }));
    const run = pool ? (t) => pool.run(t) : here;
    const got = await Promise.all(jobs.map(async (tasks, i) => {
      const r = await steadyRun(tasks, goals, run);
      if (!r) return null;
      if (shareOk(r)) return { ...(flowResult(await Promise.all(tasks.map(run)), p) ?? list[i].flow), steady: r.share };
      return { ok: false, share: r.share, steady: r.share, goals: goals.map((g, k) => ({ name: ITEMS.get(g.item).name, rate: g.want ?? g.rate, got: r.rates[k], short: !shareOk({ share: r.rates[k] / g.rate }) })) };
    }));
    return got.every(Boolean) ? got : null;
  } catch (e) {
    console.info(`[dsp-handcraft] 没量长时间的产量：${e.message}`);
    return null;
  }
}

/** 没裁的候选先跑一次头一段：不够的多半裁好了也不够，不值得再裁、再查（367 张里 246 张头一次不够，裁好了够的只有 15 张）。返回出到几成，够了是 1，量不了是 0 */
export async function roughShare(prev, cand, p, helpers) {
  const plan = planRough(prev, cand);
  const { str, issues } = emitBlueprint(plan.graph, plan.layout, { belt: Number(p.belt), sorter: Number(p.sorter), parts: lineParts(plan.layout, p, plan.graph) });
  const { tasks } = issues.length ? {} : flowTasks(str, { goals: flowGoals(p), stack: Number(p.pile || 1), tech: pilerTechOf(p) });
  if (!tasks) return 0;
  const [t] = firstOnly(tasks);
  const r = await (helpers ? helpers.run(t) : runTask(t));
  return !r ? 0 : shareOk(r) ? 1 : r.share;
}
