// 网页后台（web/src/worker.js）的一段：叠带。
import { relabelBlueprint } from '../../../src/codec/relabel.js';
import { emitBlueprint } from '../../../src/emit/blueprint.js';
import { MOST_ROWS, tooTall } from '../../../src/emit/tall.js';
import { ITEMS } from '../../../src/gamedata.js';
import { blueprintStats } from '../../../src/metrics/blueprint.js';
import { isLanky } from '../../../src/metrics/shape.js';
import { blueprintText } from '../../../src/metrics/space.js';
import { sprayedItems } from '../../../src/model/layout.js';
import { shortGoals } from '../../../src/plan/flow-check.js';
import { mark } from '../checks.js';
import { flowOn, rampOf } from './flow.js';
import { foldByWork } from '../../../src/plan/fold/budget.js';
import { foldAgain, foldLate, foldSoon } from '../../../src/plan/fold/clock.js';
import { foldMany } from '../../../src/plan/fold/many.js';
import { planReadyAsync, planRough } from '../../../src/plan/index.js';
import { shortOf, whyNotDry } from '../../../src/plan/pick.js';
import { beltStats, runStats } from '../../../src/plan/reroute.js';
import { engineMode } from '../../../src/plan/rust-engine.js';
import { runTask } from '../../../src/plan/tasks.js';
import { CROSS_ROWS, FOLD_GRACE, FOLD_LOOSER, FOLD_OTHERS, FOLD_ROLL_RUNS, SQUASH_KEEP, trackFoldRanks } from '../../../src/plan/tuning-live.js';
import { openBlueprint, pack, toStr } from '../../../src/vendor/codec/parser.js';
import { foldedLook } from '../folded.js';
import { FROM, askedLabels, checkPlanBlueprint, describePlan, factoriesIn, lineParts, planBeacon, surplusOf } from './describe.js';
import { flowGoals } from './goals.js';
import { dryStations, tallAs } from './heir.js';
import { aspectCap, beltZoneOf, earlyGame, edgePortsOf, pilerTechOf, shareWarpers, sizeOf, withBelts } from './params.js';
import { cancelled, skipped } from './progress.js';
import { hub } from './state.js';
import { stationCfg, unlit, watchOf, withBeacon, withMonitors } from './station.js';
import { poolReady } from './threads.js';

// 一格地面走两层带，通道窄下来，图就小了（game-rules 第 97 条）。挑中的那张和没挑中的几张（spares）各派一份给帮手线程，
// 每份从叠到检查、试跑一次做完（fold/line.js 的 foldLine），留最小的。一张都没叠成就照旧交平铺的。
// 平铺的那张先不试跑：叠好的产量够就用不着它，空出帮手线程来叠；多半叠不成了才派。
const FOLDING = '叠带'; // 控制台里的「没选上」写在哪一步
const usedShare = (str) => {
  const { usedCells, area } = blueprintStats(openBlueprint(str));
  return { share: usedCells / area, free: area - usedCells };
};
/** 传送带菜单勾了「禁用叠带」（fold '0'）不叠；要 Rust 才能试跑，没有也不叠 */
export const foldable = (p) => p.fold !== '0' && engineMode() === 'rust' && (p.orient || 'h') === 'h';
/**
 * 平铺的 L 叠不叠。最低配置（没解锁超级磁场）的，平铺图里本来就有半层坡才叠：叠带的坡和它是同一种，不多担风险。
 * 半层坡在没解锁的存档里没验过（docs/game-rules.md 第 38 条），验过能贴就去掉这一条。不叠的照样把带子打磨短，只走地面（foldTask 的 ground）
 */
export const folds = (p, L) => foldable(p) && (!earlyGame(p) || beltStats(L).top > 0); // 当场数：重走把带子放回地面时，L.airBelts 还是重走前的

/** 叠成了不够产、没交的几张，各说一句。but 是要交的那张 */
export const shortPlies = (poors, but = null) => poors?.forEach((one) => one !== but && skipped(FOLDING, one.r, shortOf(one.r.share)));
/** 排这张一共花的工夫：几回叠着排的（planOne 的 inTurn），照一回接一回算。叠带、再排的时限照它给，不因为叠着排就变短、图就变差 */
export const workMs = (d) => Math.max(d.ms, d.spent ?? 0);
/** 备选重走、裁剪完的样子，点「继续优化」才做（improve）。在 foldRun 外面造：只抓这两样，交了图以后不连带留住 foldRun 手上的备选单子和先做的结果 */
const readyOf = (plan, cand) => (helpers) => planReadyAsync(plan, cand, helpers);
// 平铺只差高度的也能试叠，交出去的是叠完重新过了独立检查的那张。
const onlyTall = (d) => d.metrics.height > MOST_ROWS && d.check.errors.length === 1 && d.check.errors[0] === tooTall(d.metrics.height);
/** 叠平铺的一张 d 要派的活；不能叠的返回 null。x 是没挑中的一张（蓝图、排法）时叠它，规矩照 d 的 */
export function foldTask(d, p, x = d[FROM]) {
  const { calc } = d[FROM] ?? {};
  if (!calc || !foldable(p) || d.error || !d.feasible || (!d.check.ok && !onlyTall(d)) || !d.validate.ok || (calc.zone && calc.zone !== 'high')) return null;
  const { width, height } = d.metrics;
  const cap = aspectCap(p) ?? (d.squash ? SQUASH_KEEP : null);
  return {
    kind: 'fold', str: x.str, sprayed: sprayedItems(x.plan), high: calc.zone === 'high', ground: !folds(p, d[FROM].plan.layout), // 照要交的那张定：它全在地面，备选也只走地面
    // 上限按 d 算，不按 x 自己的：没挑中的可能更高、更长，叠完不能比本来要交的更出格
    maxAspect: cap && Math.max(cap, width / height, height / width), maxRows: beltZoneOf(p) === 'high' ? Math.min(MOST_ROWS, Math.max(CROSS_ROWS, height)) : MOST_ROWS, lanky: isLanky(width, height),
    watch: calc.targets.length === 1 ? calc.targets[0].itemId : null,
    check: { edgePorts: edgePortsOf(p), ...(earlyGame(p) && { noTech: true }), ...(shareWarpers(p) && { requireWarpers: true, missingWarpers: x.plan.layout.missingWarpers }) },
    goals: flowGoals(p), stack: Number(p.pile || 1), tech: pilerTechOf(p),
    dense: (d[FROM].used ??= usedShare(d[FROM].str)).share - FOLD_LOOSER, free: d[FROM].used.free,
  };
}
/**
 * 叠 d 和没挑中的几张（spares，planSpares 给的），留最小的。返回 { best, near }，都是 { from 底下那张排法, r foldLine 给的, work 趁试跑先做的结果（dresser），没有就没做 }：
 * best 产量够的，near 都不够时出得最多的；叠不了、没叠成是空的。idle 见 foldMany。
 * later：都不够时调用方还要拿 poors 接着比，没选上哪几张由它说（shortPlies）
 */
export async function foldRun(d, p, id, spares, idle, later = false) {
  const task = foldTask(d, p);
  if (!task) return {};
  const t = performance.now();
  const from = d[FROM];
  const helpers = await poolReady();
  const { width, height } = d.metrics;
  const areaOf = sizeOf(from.effort, p);
  // 挑图时带子也算进去：省下的地抵不过多铺的带就不叠（12/27 用户：「尽量能少用就少用」）
  const costOf = (x) => withBelts(areaOf(x.w, x.h), x.stats.belts);
  const roof = withBelts(areaOf(width, height), d.metrics.belts);
  const rest = (helpers || p.foldBudget) && spares && !task.ground ? spares(FOLD_OTHERS) : []; // 正常模式单线程只叠挑中的。实验按固定候选集做
  const count = rest.length; // 用原始位置记名次，跳过无效图时不重新编号
  /** 没挑中的下一张做成能叠的；出不了图的不要。带子反正重新走，没重走、没裁的样子就够叠；ready 做完它，挑中了「继续优化」要接着做完的那张（improve） */
  let making = 0; // 几张备选还没做好
  const make = async () => {
    while (rest.length) {
      try {
        const cand = rest.shift();
        const plan = planRough(from.plan, cand);
        const dry = whyNotDry(dryStations(plan), dryStations(from.plan));
        if (dry) {
          skipped(FOLDING, plan.layout, dry);
          continue;
        }
        const parts = lineParts(plan.layout, p, plan.graph);
        const { blueprint, issues } = emitBlueprint(plan.graph, plan.layout, { belt: Number(p.belt), sorter: Number(p.sorter), parts, stationPrefs: p.stationPrefs, targetId: from.calc.targetId, icons: from.calc.targets.map((x) => x.itemId), code: false });
        if (issues.length) continue;
        const str = pack(blueprint); // 只有帮手线程要看：不压成蓝图码，这里省下压、那边省下解。挑中了才压（dressing）
        const ready = readyOf(from.plan, cand);
        const one = { ...from, plan, str, parts, ready };
        if (trackFoldRanks) one.foldRank = count - rest.length;
        return { from: one, task: { ...foldTask(d, p, one), still: false } }; // 照原大小打磨的只做要交的那张：备选自己就大、就松
      } catch (e) {
        if (p.foldBudget) throw e; // 意外漏掉一张不能记作完整实验
        /* 看下一张 */
      }
    }
    return null;
  };
  // 做备选大半在这个线程上：一起做要全做完才有头一张，排着队做，做好一张派一张
  let queue = Promise.resolve();
  const next = () => {
    making++;
    return (queue = queue.then(make).finally(() => making--));
  };
  const pool = {
    size: helpers ? helpers.size : 1, now: () => performance.now(), sleep: (ms) => new Promise((go) => setTimeout(go, ms)),
    run: async (job) => (!helpers ? runTask(job) : job.kind === 'flow' && !p.foldBudget ? flowOn(job, p, helpers) : helpers.run(job)),
  };
  if (p.foldBudget) return foldByWork({ from, task }, next, pool, {
    sizeOf: areaOf, costOf, rolls: FOLD_ROLL_RUNS, cap: areaOf(width, height), roof, others: rest.length, budget: p.foldBudget, onPause: helpers?.onPause,
    halted: () => cancelled.has(id), abort: () => { if (hub.activeId === id) helpers?.stop(); },
  });
  // 趁试跑的工夫先把手上最小那张要交的结果做好，试跑回来只差填产量。一次做一小段，做完一段让一让，回话才进得来；换了一张、不够、取消了就停
  const made = []; // { from, str, work }
  let doing = null; // 手上在做的那份
  const prepare = (one, x, live) => {
    if (!helpers) return; // 试跑也在这个线程上，没有空等的工夫
    const work = doing = dresser(d, p, one, x);
    made.push({ from: one, str: x.str, work });
    const go = () => setTimeout(() => doing === work && live() && !cancelled.has(id) && !work.step() && go());
    go();
  };
  try {
    // 有帮手的：照原大小打磨单独派，和叠带一起做
    const apart = helpers && !task.ground;
    const { best, near, poors, said, lost } = await foldMany({ from, task: apart ? { ...task, still: false } : task }, next, pool, { plain: apart ? { from, task: { ...task, still: true } } : null, prepare, sizeOf: areaOf, costOf, rolls: helpers ? FOLD_ROLL_RUNS : 0, cap: areaOf(width, height), roof, ms: foldSoon(workMs(d)), most: foldLate(width * height), grace: FOLD_GRACE, settle: foldAgain, others: rest.length, halted: () => cancelled.has(id), idle: (run) => rest.length || making || idle(run), rival: idle });
    console.info(`[dsp-handcraft] 叠带：${width}×${height} → ${said.join('；')}，${((performance.now() - t) / 1000).toFixed(1)} 秒`);
    for (const x of lost) skipped(FOLDING, x, x.why);
    if (!best) skipped(FOLDING, '这一步', '没有能交的', performance.now() - t);
    if (best || !later) shortPlies(poors);
    for (const one of [best, ...poors]) if (one) one.work = made.find((m) => m.from === one.from && m.str === one.r.str)?.work;
    return { best, near, poors };
  } catch (e) {
    console.info(`[dsp-handcraft] 没叠带：${e.message}`);
    return {};
  } finally {
    doing = null;
  }
}
/**
 * 叠好的一张 x { str, w, h, stats, untried } → 页面要的结果，像 describePlan 的，只差试跑量的产量（flow）。from 是底下那张排法，d 是页面本来要交的那张。
 * 查不过的返回 null，对不上的抛错。分几段做，段间可以停
 */
function* dressing(d, p, from, x) {
  const { plan, calc } = from;
  let plain = from.str;
  let base = d;
  if (from !== d[FROM]) {
    if (typeof plain !== 'string') {
      plain = toStr(openBlueprint(plain)); // 备选交给帮手的是字节（pack）：挑中了这张才压成码，只压这一次
      yield;
    }
    // 备选平铺的样子只拿来查和对图，不交出去：蓝图码叠之前出过了，不再出一遍，信标也不放（下面照叠好的蓝图放）
    const check = checkPlanBlueprint(plain, calc, p, plan.layout);
    yield;
    base = { ...d, ...describePlan(plan, calc, p, from.effort, d.threads, { str: plain, issues: [], parts: from.parts, check }, null, true), ms: d.ms };
    yield;
  }
  if (!base.check.ok && onlyTall(base)) {
    const check = checkPlanBlueprint(x.str, calc, p, plan.layout);
    base = { ...base, check, goal: { ...base.goal, met: plan.targetMet !== false && check.ok } };
  }
  if (!base.feasible || !base.check.ok || !base.validate.ok) return null;
  const look = foldedLook(base, plain, x.str);
  const M = base.metrics;
  const { area, usedCells, exBelt } = x.stats;
  const space = { ...M.space, space: usedCells / area, factory: M.space.factoryCells / area, usedCells, area, exBelt };
  const cells = look.routes.map((r) => r.cells);
  const bs = runStats(cells);
  const words = blueprintText({ ...plan.layout, factories: factoriesIn(plan), width: x.w, height: x.h, area, belts: look.belts, space, power: look.power ? { name: plan.layout.power?.name, nodes: { length: look.power } } : null }, calc.label);
  const str = askedLabels(relabelBlueprint(x.str, { shortDesc: words.title, desc: words.desc }), calc, p);
  yield;
  const cfg = look.stations.length ? stationCfg(str) : [];
  const line = planBeacon(calc, plan.layout, p, M.sorterCounts, cfg, str);
  const { blueprint, energy, monitors } = withBeacon(str, line, p);
  return {
    ...base, blueprint, energy, stationCfg: cfg, byproducts: surplusOf(line, calc),
    model: withMonitors(look.model, monitors), watch: watchOf(monitors), ...unlit(str, line, p, monitors), ports: look.ports, stations: look.stations,
    goal: { ...base.goal, space: space.space },
    metrics: {
      ...M, width: x.w, height: x.h, area, belts: look.belts, airBelts: bs.air, lifted: bs.lifts, steep: 0, maxLevel: bs.top, reroute: null, space,
      longestBelt: Math.max(0, ...cells.map((c) => c.length)), power: M.power && { ...M.power, count: look.power, ext: '' },
    },
    tall: tallAs(d, x.h),
    folded: { ...(trackFoldRanks && { sweepRank: from.foldRank ?? 0 }), from: { width: d.metrics.width, height: d.metrics.height }, untried: x.untried },
  };
}
/** 分段做 dressing：step() 做下一段，回做完没有；all() 把剩下的做完，回结果。做的时候出的错留到 all() 才抛：先做的不一定用得上 */
function dresser(d, p, from, x) {
  const work = dressing(d, p, from, x);
  let got = {};
  const step = () => {
    if (!got.done) {
      try {
        got = work.next();
      } catch (error) {
        got = { done: true, error };
      }
    }
    return got.done;
  };
  return {
    step,
    all: () => {
      while (!step());
      if (got.error) throw got.error;
      return got.value;
    },
  };
}
/** 叠好、试跑过的一份（foldRun 给的）→ 页面要的结果，像 describePlan 的。d 是页面本来要交的那张。对不上的返回 null，照旧交平铺的 */
export function foldedResult(d, p, one) {
  if (!one) return null;
  try {
    const { from, r } = one;
    const x = (one.work ?? dresser(d, p, from, r)).all();
    if (!x) return null;
    const goals = flowGoals(p);
    const short = r.share < 1 ? shortGoals(goals, r.rates) : [];
    return mark({ ...x }, { ok: r.share === 1, share: r.share, ...rampOf({ ...r, ok: r.share === 1 }, goals), goals: goals.map((g, i) => ({ name: ITEMS.get(g.item).name, rate: g.want ?? g.rate, got: r.rates[i], short: !!short[i] })) }, { lean: p.calcCount });
  } catch (e) {
    console.warn('[dsp-handcraft] 叠好的图没用上：', e);
    return null;
  }
}
