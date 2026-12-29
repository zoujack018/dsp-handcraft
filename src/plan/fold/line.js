// 普通产线叠带的一份活（tasks.js 的 kind 'fold'，在帮手线程里做）：叠一张，走通、过门、过检查，再试跑；产不够的换一张，都不够就边叠边试跑地再找一遍。
//
// 和切块拼大图的 foldChecked 不同：不一定在赤道，不一定接站，试跑也在这里做（哪张产不够就换一张，不用整条线重排）。
import { better, countBends, rollable } from './roll.js';
import { FOLD_LINE_GRACE as GRACE, FOLD_LINE_BACK as BACK, FOLD_SEED, FOLD_WORK, FOLD_LINE_RETRY_SEED, FOLD_ROLL, FOLD_BEND } from '../tuning.js';
import { firstClear } from '../../emit/latitude.js';
import { blueprintStats } from '../../metrics/blueprint.js';
import { isLanky } from '../../metrics/shape.js';
import { fromStr, openBlueprint } from '../../vendor/codec/parser.js';
import { FLOW_RUNS, flowTasks, flowVerdict } from '../flow-check.js';
import { rustFlow } from '../rust-engine.js';
import { foldFaults, untriedMachines } from './guard.js';
import { fold, WIDER } from './index.js';
import { sideZone } from './seam.js';

/** 没按纬度区排的图：东西向压窄到几成还不撞。叠完的不能比原图早撞，免得原来贴得下的地方贴不下 */
const NARROW = [0.918, 0.93, 0.945, 0.96, 0.975, 0.99];
const LOOSE = '叠完空地多了';
/** 压到几成还不撞：NARROW 里最窄的，都撞是 1 */
const clearOf = (bp) => firstClear(bp.buildings, NARROW) ?? 1;
/** 压到 clear 那么窄、或者更窄的哪一档不撞 */
const clearAt = (bp, clear) => clear >= 1 || firstClear(bp.buildings, NARROW.filter((ew) => ew <= clear)) != null;

/**
 * task { str 平铺的蓝图（蓝图码，或者 parser.js 的 pack 给的）, high 按高纬度排的, side 跨线图剪开的一半 { north 是不是线北, rows 几行, doors 断口（seam.js） }, seed, work, ms 最多做多久, most 一张都没走通的最多做多久（不给就是 ms）, maxAspect 长宽比上限, maxRows 最多几行, lanky 没设上限时许不许叠成太细长的, cap 面积比这小才要, dense、free 空间利用率（blueprintStats 量的）低于 dense、空地又比 free 格多的不要：图小了、空地反而多了,
 *   check 独立检查的选项 { edgePorts, requireWarpers, missingWarpers }, goals [{ item, rate }], stack, tech 试跑要的（同 flowTasks），
 *   still 占地照原图、只把带子打磨短的那种：true 只做它，false 不做，不给就是叠不成才做；ground 只做它、带子只走地面（没解锁抬升的存档），
 *   watch 成品是哪样：它进站那条带上给流速监测器留一格，
 *   roll 只做它：{ from 起点, seed }，照叠好的一张换着走法再走一份（roll.js）；rolls 叠完自己再换着走法走几份，
 *   trial: false 只叠不试跑（many.js 自己挑哪张去试），again 直接从「边叠边试跑」那遍做起 }
 * 回 { ok: true, str, w, h, stats { area, usedCells, exBelt, beltCells }, share 试跑出到几成（够是 1）, rates, full 几分钟满产, curve 产量曲线（flowVerdict）, untried } 或 { ok: false, why, near }；
 * trial: false 时回 { ok: true, all: 最小的几张 { str, w, h, stats, untried, flow 试跑要派的几份活（量不了是 null） }，小的在前 }。
 * near：都产不够时出得最多的那张（同样的格式），平铺的也产不够时调用方再比
 */
export function foldLine(task) {
  if (!task.workOnly) return runLine(task);
  // 一张底图可能因为换边而叠两遍。计入实际走线工作量和重试时在本线程做的试跑。
  const counts = { routeWork: 0, innerFlows: 0 };
  const counted = (str, opts) => {
    const r = fold(str, opts);
    counts.routeWork += r.work;
    return r;
  };
  return { ...runLine(task, counted, counts), ...counts };
}

function runLine({ str, sprayed, high = false, side = null, seed = FOLD_SEED, work = FOLD_WORK, ms = Infinity, most = ms, maxAspect = null, maxRows = Infinity, cap = Infinity, dense = 0, free = 0, ground = false, still: alone = null, check = null, lanky = false, goals, stack = 1, tech = 0, watch = null, trial: tries = true, again: direct = false, roll = null, rolls = 0, workOnly = false }, route = fold, counts = null) {
  const now = performance.now();
  const until = now + ms;
  const last = now + Math.max(ms, most);
  const before = openBlueprint(str);
  const clear = high ? 0 : clearOf(before);
  let near = null;
  const gate = (s, w, h, bp) => {
    if (h > maxRows) return '太高';
    if (!maxAspect && !lanky && isLanky(w, h)) return '太细长';
    const fault = foldFaults(bp);
    if (fault) return `门：${fault}`;
    return !high && !clearAt(bp, clear) ? '纬度高一点就撞' : null;
  };
  // 打磨省下的带子（saved 格）照占着算：带子短了空出来的地，不是叠松了。占地照原图的（same，只做要交的那张）只会是带子少了，不用看
  const loose = ({ usedCells, area }, { saved = 0, same = false }) => !same && (usedCells + saved) / area < dense && area - usedCells - saved > free;
  const seen = new Map(); // 蓝图 → 试跑过的那份结果，空地多了不要的是 null
  const tried = ({ str: s, w, h, ...made }) => {
    if (seen.has(s)) return seen.get(s);
    const bp = fromStr(s);
    const stats = blueprintStats(bp);
    if (loose(stats, made)) {
      seen.set(s, null);
      return null;
    }
    const got = trial(bp.buildings, { goals, stack, tech }, workOnly ? until : until + GRACE, counts);
    const one = { str: s, w, h, stats, saved: made.saved, share: got && (got.ok ? 1 : got.share), rates: got?.rates ?? null, full: got?.full, curve: got?.curve, untried: untriedMachines(bp) };
    seen.set(s, one);
    if (got && !got.ok && !got.late && (!near || one.share > near.share)) near = one;
    return one;
  };
  /** 量不了的也不要：分拣器可能伸长了，够不够全看试跑 */
  const short = (one) => (!one ? LOOSE : one.share === 1 ? null : one.share == null ? '产量量不了' : `试跑 ${Math.round(one.share * 1000) / 10}%`);
  const how = { seed, work, workOnly, sprayed, zone: high ? 'high' : null, ...(side && { band: sideZone(side.north, side.rows), doors: side.doors }), maxAspect, until, last, cap, check, watch, quick: true, turns: true, trim: true, roll: FOLD_ROLL > 0, bend: FOLD_BEND };
  // 没解锁抬升的存档，平铺图又全在地面：不叠，只把带子打磨短。变不短的不要
  if ((ground || alone) && direct) return { ok: false, why: '占地照原图的没有第二张' };
  const recent = (l = []) => l.slice(-BACK).reverse();
  if (roll) {
    const [one] = recent(route(str, { ...how, roll: { ...roll, work: FOLD_ROLL }, accept: gate }).all);
    const x = one && untested(one, { goals, stack, tech });
    return x && !loose(x.stats, one) ? { ok: true, all: [x] } : { ok: false, why: x ? LOOSE : '换着走法没有更省的' };
  }
  if (!direct) {
    /** 叠一遍。打磨过的带子挡了口，收口往外加列，出了格：不打磨的再叠一遍 */
    const lay = (more) => {
      const made = route(str, { ...how, ...more, accept: gate });
      return !made.ok && made.why?.startsWith(WIDER) && performance.now() < until ? route(str, { ...how, ...more, trim: false, accept: gate }) : made;
    };
    const r = ground || alone ? { ok: false, why: ground ? '只走地面' : '占地照原图' } : lay();
    const few = recent(r.all);
    // 换着走法最多用掉剩下时间的一半，留着试跑、补叠
    let top = rolls && few.length ? sized(few[0]) : null;
    for (let i = 1, t = performance.now(), end = t + (until - t) / 2; i <= rolls && rollable(top) && performance.now() < end; i++) {
      const [one] = recent(route(str, { ...how, roll: { from: top.again, seed: i, work: FOLD_ROLL }, accept: gate }).all);
      const x = one && sized(one);
      if (x && better(x, top)) few.unshift(top = x);
    }
    // 叠不小、小了却松：占地照原图的也行，带子打磨短就好
    const { x: W, y: H } = before.areas[0].size;
    const still = () => (alone === false || W * H > cap || performance.now() > until ? [] : recent(route(str, { ...how, still: true, ground, accept: gate }).all));
    if (!tries) {
      const keep = (l) => l.flatMap((one) => {
        const x = untested(one, { goals, stack, tech });
        return loose(x.stats, one) ? [] : [x];
      });
      let all = keep(few);
      // 换了边，带子短了、空格子却比平铺多出几格，关不让过：不换边的再叠一遍
      if (!all.length && few.some((one) => one.turned) && performance.now() < until) all = keep(recent(lay({ turns: false }).all));
      if (!all.length) all = keep(still());
      return all.length ? { ok: true, all } : { ok: false, why: r.ok ? LOOSE : r.why };
    }
    // 多半最小的那张就够，只试跑它；不够才往回看大一点的
    for (const one of few) {
      const x = tried(one);
      if (!short(x)) return { ok: true, ...x };
      if (performance.now() > until) break;
    }
    if (few.every((one) => seen.get(one.str) === null)) {
      for (const one of still()) {
        const x = tried(one);
        if (!short(x)) return { ok: true, ...x };
      }
    }
    if (!r.ok) return { ok: false, why: r.why, near };
  }
  // 几张都不够：再叠一遍，每张当场试跑，不够就换别的底子
  if (performance.now() < until) {
    const again = route(str, { ...how, seed: seed + FOLD_LINE_RETRY_SEED, accept: (s, w, h, bp, made) => gate(s, w, h, bp) ?? short(tried({ ...made, str: s, w, h })) });
    if (again.ok) return { ok: true, ...tried(again) };
  }
  return { ok: false, why: near ? short(near) : '没试跑完', near };
}

/** 给叠好的一张数上带子和弯，好比哪张省 */
const sized = (one) => ({ ...one, stats: blueprintStats(one.bp), bends: countBends(one.bp) });
/** 叠好还没试跑的一张 */
function untested({ str, w, h, bp, saved, again }, how) {
  return { ...(again && { again, bends: countBends(bp) }), str, w, h, stats: blueprintStats(bp), saved, untried: untriedMachines(bp), flow: flowTasks(bp.buildings, how).tasks ?? null };
}

/** 试跑一张：够不够定下来就停。量不了（有不认得的建筑、没有 Rust）返回 null；过了 until 还没定下来的当不够（late） */
function trial(buildings, how, until, counts) {
  const { tasks } = flowTasks(buildings, how);
  if (!tasks) return null;
  const runs = [];
  for (const t of tasks) {
    if (counts) counts.innerFlows++;
    const r = rustFlow(t);
    if (!r && counts) throw Error('叠带补试已派发但试跑没有返回结果');
    if (!r) return null;
    runs.push(r);
    const v = flowVerdict(runs);
    if (v?.ok || (v && runs.length === FLOW_RUNS)) return v;
    if (performance.now() > until) return { ok: false, share: 0, late: true };
  }
  return flowVerdict(runs);
}
