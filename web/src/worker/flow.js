// 网页后台（web/src/worker.js）的一段：出图后试跑产量。
import { monitorPeriod, monitorSlack } from '../../../src/codec/monitor.js';
import { emitBlueprint } from '../../../src/emit/blueprint.js';
import { ITEMS, SPRAY_LEVELS } from '../../../src/gamedata.js';
import { lookTasks, unrestOf } from '../../../src/plan/calm.js';
import { lampFor } from '../../../src/plan/lamp.js';
import { firstOnly, flowTasks, flowVerdict, fullSure, shareOk, shortGoals, steadyRun } from '../../../src/plan/flow-check.js';
import { planRough } from '../../../src/plan/index.js';
import { engineMode } from '../../../src/plan/rust-engine.js';
import { runTask } from '../../../src/plan/tasks.js';
import { FLOW_ENGINE_WAIT_MS, RETRY_FACTOR, RETRY_MAX_MS, RETRY_MIN_MS } from '../../../src/plan/tuning-live.js';
import { CALM_UPTO, FLOW_NEED_OK, LOOK_KEPT } from '../../../src/plan/tuning.js';
import { fromStr } from '../../../src/vendor/codec/parser.js';
import { lineParts } from './describe.js';
import { flowGoals } from './goals.js';
import { pilerTechOf } from './params.js';
import { UNLIT, withLamp } from './station.js';
import { hub } from './state.js';
import { falls } from '../checks.js';
import { yieldCurve } from '../yield-curve.js';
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
/** 从开工到满产那一段：{ full 几分钟满产, curve 产量曲线（yield-curve.js）}。没有曲线的（旧引擎）只写引擎给的 full，慢的成品那个数不准，不写 */
export function rampOf({ ok, full, curve }, goals) {
  const c = yieldCurve(goals.map((g) => ({ name: ITEMS.get(g.item).name, rate: g.want ?? g.rate })), curve, ok);
  if (!c) return full != null && fullSure(goals) ? { full } : null;
  return { ...(ok ? { full: c.full } : null), curve: c };
}
/** 几次试跑合起来 { ok, share 出到几成, full 从空图开工到满产要几分钟（够产的才有）, curve 产量曲线, goals: [{ name, rate 要多少, got 实际出多少, short 没产够 }]（每分钟）} */
function flowResult(runs, p) {
  if (!runs?.every(Boolean)) return null;
  const verdict = flowVerdict(runs);
  if (!verdict) return null;
  const { ok, share, rates } = verdict;
  const goals = flowGoals(p);
  const short = shortGoals(goals, rates);
  return { ok, share, ...rampOf(verdict, goals), goals: goals.map((g, i) => ({ name: ITEMS.get(g.item).name, rate: g.want ?? g.rate, got: rates[i], short: !ok && short[i] })) };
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
 * 图一出好就先派试跑（planOne，跨线图是 crossRun），出蓝图码、独立检查、整理结果和它叠着做。只是猜：flowOf 照交出去的那张重新列一遍活，一样才用这里的结果。返回派了哪些活。
 * 只留最近的一份 { key 活的内容, runs: [Promise], dead 有没有出错的 }
 */
let flowAhead = null;
const flowKey = (jobs) => JSON.stringify(jobs[0]); // 几份只有 seed 不同，seed 是定的
export function startFlow(blueprint, p, helpers, cut = (x) => x, run = (t) => helpers.run(t)) {
  if (!helpers || engineMode() !== 'rust') return;
  try {
    const { tasks: all } = flowTasks(blueprint.buildings, { goals: flowGoals(p), stack: Number(p.pile || 1), tech: pilerTechOf(p) });
    const tasks = all && cut(all);
    if (!tasks || (flowAhead && !flowAhead.dead && flowAhead.key === flowKey(tasks))) return; // 量不了，或者这张刚派过
    const ahead = flowAhead = { key: '', runs: tasks.map(run), dead: false };
    for (const r of ahead.runs) r.catch(() => (ahead.dead = true)); // 没用上的、取消生成时停掉的没人等；帮手线程出过错的到 flowOf 重派
    ahead.key = flowKey(tasks);
    return tasks;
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
/** 没试跑出数的，为什么（checks.js 的 why）：引擎没载上、关着引擎、这张量不了、没跑完 */
export function noRun(d, p) {
  if (engineMode() !== 'rust') return hub.engineWant === 'rust' ? 'engine' : 'off';
  try {
    return flowJobs(d, p) ? 'cut' : 'kind';
  } catch {
    return 'kind'; // 蓝图读不成料怎么流的，也是量不了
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
/** 几份一起派，照编号收：前几份够了就定，后面没派出去的收回。用上的和 runUntilEnough 是同一批，不看谁先回来 */
export async function enoughOf(jobs, pool) {
  const tag = `flow-${++flowTag}`;
  const going = jobs.map((t, i) => pool.run(i < FLOW_NEED_OK ? t : { ...t, spare: `${tag}-${i}` }));
  for (const x of going) x.catch(() => {}); // 收回的没人等
  const runs = [];
  for (const [i, x] of going.entries()) {
    if (i >= FLOW_NEED_OK) pool.promote(`${tag}-${i}`);
    runs.push(await x);
    if (!enoughRuns(runs)) continue;
    for (let k = i + 1; k < jobs.length; k++) pool.drop(`${tag}-${k}`);
    break;
  }
  return runs;
}
let flowTag = 0;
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
      const curve = list[i].flow?.curve; // 曲线还是平时那次的：从开工画起
      return { ok: false, share: r.share, steady: r.share, ...(curve ? { curve } : null), goals: goals.map((g, k) => ({ name: ITEMS.get(g.item).name, rate: g.want ?? g.rate, got: r.rates[k], short: !shareOk({ share: r.rates[k] / g.rate }) })) };
    }));
    return got.every(Boolean) ? got : null;
  } catch (e) {
    console.info(`[dsp-handcraft] 没量长时间的产量：${e.message}`);
    return null;
  }
}

const MINUTE = 3600; // 帧
/** 图上没有监测器时按多久数一次产量：出成品的那道一批一批出，不照整批数，稳的图也像少了一截（引力矩阵 60 秒不是整批）。照网络里的工厂算，和放监测器用同一条规矩（beacon.js 的 monitorGoal） */
export function batchSpan({ facs }, item, p) {
  const f = facs.find((x) => x.gives.some(([id]) => id === item)), spray = SPRAY_LEVELS[Number(p.spray || 0)];
  return f ? monitorPeriod(f.spend / (MINUTE / 60) / 10000, f.speed / 10000, spray ? (f.extra ? 'extra' : 'speed') : null, spray) : MINUTE;
}
/** 流速监测器数多久：头一种是图上现在的（没有监测器的照 batchSpan），再加一分钟的 */
const spansOf = (net, item, p, mark) => [...new Set([mark ?? batchSpan(net, item, p), MINUTE])];
/**
 * 够产的图还要从开工起看它稳不稳（flowLook），同一种开工先后的前二十几分钟和试跑一帧不差：试跑的活带上 look，够不够一定下来就回话，
 * 够的那个帮手不停手，接着跑到第 40 分钟；不够的就停。看的结果先记在这里 [{ net, order, end: Promise, sure 够不够定了没有 }]，flowLook 照交出去的那张重新列一遍活，一样才用
 */
let lookAhead = [];
export function flowOn(t, p, helpers) {
  const { net, order } = t;
  if (order.goals.length !== 1 || net.facs.length > CALM_UPTO) return helpers.run(t);
  const [look] = lookTasks([t], spansOf(net, order.goals[0][0], p));
  return new Promise((ok, bad) => {
    const x = { net, order: JSON.stringify(look.order), end: null, sure: false };
    const told = (r) => (x.sure = true, ok(r));
    x.end = helpers.run({ ...t, look: look.order }, 0, told).then((r) => (told(r), r?.look));
    x.end.catch(bad);
    lookAhead = [...lookAhead, x].slice(-LOOK_KEPT);
  });
}
/**
 * 试跑时顺带看过的拿来用，没看过的、出过错的现跑。那趟够不够还没定的（别的几种先后已经够了，它头一段没够，在量后面几段，要一两秒），
 * 不干等：有闲着的帮手就另跑一份，谁先回来用谁，一个数不差。用不着的那份还没派出去就收回
 */
function lookRuns(looks, run, pool) {
  const seen = lookAhead, text = JSON.stringify(looks[0].net), same = new Map();
  lookAhead = [];
  const size = looks[0].net.belts.length;
  const isSame = (net) => same.get(net) ?? same.set(net, net.belts.length === size && JSON.stringify(net) === text).get(net);
  return looks.map((t) => {
    const order = JSON.stringify(t.order), x = seen.findLast((y) => y.order === order && isSame(y.net));
    if (!x) return run(t);
    if (x.sure) return x.end.catch(() => null).then((r) => r ?? run(t));
    const tag = `look-${++flowTag}`, spare = run({ ...t, spare: tag });
    const end = x.end.then((r) => (r ? pool?.drop?.(tag) : pool?.promote?.(tag), r ?? Promise.reject(new Error('那趟没接着看'))));
    return Promise.any([end, spare]);
  });
}
/**
 * 从开工起连着看久一点（src/plan/calm.js），只出一种成品的才看；工厂多过 upto 台的不看。返回 { looks 派的活, runs 结果, rate 每分钟要几个,
 * need 流速监测器一个统计时长里到几个亮绿灯, spans 看了哪几种统计时长（帧，头一种是图上现在的）, run 怎么派, lamps 图上有几台监测器 }；看不了的返回 null
 */
export async function flowLook(d, p, upto, helpers) {
  try {
    const goals = flowGoals(p), jobs = goals.length === 1 && flowJobs(d, p);
    if (!jobs || jobs[0].net.facs.length > upto || engineMode() !== 'rust') return null;
    const { rate } = goals[0], marks = fromStr(d.blueprint).buildings.filter((b) => b.itemId === 2030).map((b) => b.parameters);
    const spans = spansOf(jobs[0].net, goals[0].item, p, marks[0]?.periodTicksCount), [span] = spans;
    const need = marks.length ? marks.reduce((n, q) => n + q.targetCargoAmount, 0) / 10 : Math.max(1, ((rate - monitorSlack({ rate })) * span) / MINUTE), looks = lookTasks(jobs, spans);
    helpers ??= await poolReady();
    // 没有帮手线程的，跑一次让一下，取消的消息才进得来
    const run = helpers ? (t) => helpers.run(t) : async (t) => { await new Promise((go) => setTimeout(go)); return runTask(t); };
    const runs = await Promise.all(lookRuns(looks, run, helpers));
    return runs.every((r) => r?.lows) ? { looks, runs, rate, need, spans, run, lamps: marks.length } : null;
  } catch (e) {
    console.info(`[dsp-handcraft] 没看产量稳不稳：${e.message}`);
    return null;
  }
}

/** 看过的一张多不稳，0 是稳（calm.js）。为了稳多看过几种开工先后的也只算头几种：两张都照同样的几种比。没看成的是 null */
export const shakyOf = (seen) => (seen ? unrestOf(seen.runs.slice(0, seen.looks.length), seen.rate, seen.need) : null);

/** 平时那趟够产就停，曲线只到那里；看稳不稳的那几趟（flowLook 的 runs）跑得久，把后面接上，页面和另一头那张比时横轴要长些。开工先后一样的那趟，前面一个数不差，认它 */
export function longer(flow, runs) {
  const [g] = flow?.curve?.goals ?? [];
  if (!g || flow.curve.goals.length > 1) return flow;
  for (const r of runs ?? []) {
    const pts = yieldCurve([g], r.curve, false)?.goals[0].pts;
    if (pts?.length > g.pts.length && g.pts.every((v, i) => v === pts[i])) return { ...flow, curve: { ...flow.curve, goals: [{ ...g, pts }] } };
  }
  return flow;
}

/** 只有一台流速监测器的图，检测线照它自己的试跑定（src/plan/lamp.js），怎么设都会闪的拿掉。seen 是 flowLook 看过的；返回要改的几项，不用改的是 null */
export function lampOf(d, seen) {
  if (seen?.lamps !== 1 || falls(d)) return null;
  const lamp = lampFor(seen.runs, seen.rate, seen.spans);
  if (lamp === undefined) return null; // 还没满产，说不准：照原来的
  if (lamp) {
    const got = withLamp(d.blueprint, lamp);
    return d.text === d.blueprint ? { ...got, text: got.blueprint } : got; // 跨线图带着两份一样的，旧版页面复制的是 text
  }
  const bare = d[UNLIT]?.();
  return bare ? { blueprint: bare.blueprint, energy: bare.energy, watch: null, model: { ...d.model, devices: d.model.devices.filter((x) => x.kind !== 'monitor') } } : null;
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
