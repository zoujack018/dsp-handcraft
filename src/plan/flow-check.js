// 出图后试跑：逐帧跑一遍这张蓝图，量每种成品一分钟真能出多少。分拣器来回要时间，料来得不巧会漏拿，纸面上够的图不一定够
// （docs/game-rules.md 第 3 条，用户 12/23 实测 7 张，灯都和试跑一样）。跑在 Rust（rust/crates/flow），没有 Rust 就不量。
import { PILE_SORTER_TECH, RECIPES } from '../gamedata.js';
import { flowNet } from '../emit/flow-net.js';
import { fromStr } from '../vendor/codec/parser.js';

import {
  FLOW_ENOUGH as ENOUGH, FLOW_SEEDS as SEEDS, FLOW_NEED_OK as NEED_OK, FLOW_FROM as FROM,
  FLOW_FROM_SLOW as FROM_SLOW, FLOW_FEW as FEW, FLOW_MINUTES_MIN, FLOW_MINUTES_MAX as LONGEST,
  FLOW_SAMPLE, FLOW_TOLERANCE_BELOW, FLOW_WARM, FLOW_LONG, FLOW_TIE, FLOW_FINALISTS,
} from './tuning.js';

export const FLOW_RUNS = SEEDS.length;
// 先按最慢的成品估观察窗口。达到窗口上限时额外给慢线预热，防止料仓还没攒满就判欠产。
const minutesFor = (rates) => Math.max(FLOW_MINUTES_MIN, Math.min(LONGEST, Math.ceil(FLOW_SAMPLE / Math.min(...rates))));

/**
 * 试跑一张蓝图（字符串，或者还没编码的建筑表）要派的活。goals：[{ item, rate }]，stack：物流站出货叠几层（站自己设了的照站的），tech：「集装分拣器改良」等级。
 * goals 里带 strict 的量得更严，看几种一起出时哪种会一直饿着（worker/judge.js 的 balanced、tools/testset/yield.mjs）：只看第 45 分钟那回，慢线也是（早了靠存货撑着，看不出后来会掉），各种成品都有多少收多少（不然一种超了，抢别家的料也看不出来）。
 * 返回 { tasks }，量不了的返回 { skip: 原因 }
 */
export function flowTasks(bp, { goals, stack = 1, tech = 0 }) {
  const g = flowNet(bp);
  if (g.unsupported) return { skip: g.unsupported.join('、') };
  if (!goals.length || goals.some((t) => !(t.rate > 0) || !g.made.has(t.item))) return { skip: '成品不是图里的工厂做的' };
  if (goals.some((t) => g.mixed.has(t.item))) return { skip: '成品带上混着站里发来的' };
  const minutes = minutesFor(goals.map((t) => t.rate));
  if (goals.some((t) => t.rate * minutes < FEW)) return { skip: '产量太低，量不准' };
  // 副产物有多少拿多少：只按要的量拿会堵死做它的工厂
  const side = new Set(g.net.facs.filter((f) => f.gives.length > 1).flatMap((f) => f.gives.map((x) => x[0])));
  const lv = PILE_SORTER_TECH[tech] ?? PILE_SORTER_TECH[0];
  const strict = goals.some((t) => t.strict);
  const order = {
    stack, sorter: [lv.in, lv.out, lv.both ? 1 : 0], from: strict ? FROM.slice(1, 2) : minutes === LONGEST ? FROM_SLOW : FROM, minutes, enough: ENOUGH,
    goals: goals.map((t) => [t.item, t.rate, goals.length > 1 && !strict && !side.has(t.item) ? 1 : 0, t.rate * minutes < FLOW_TOLERANCE_BELOW ? 1 : 0]),
  };
  return { tasks: SEEDS.map((seed) => ({ kind: 'flow', net: g.net, order: { ...order, seed } })) };
}

/**
 * 大图的一块（或拼好的整张）试跑该量哪几种成品：goals 里图里真有工厂做的都量；一起量不了的（站里发来的和自己做的混在一条带上、
 * 产量太低……）一种一种试，量不了的剔出来，剩下的照量。bp、opt 同 flowTasks，no 是剔出来的 [[物品, 为什么]]。
 * 返回 { goals, no, tasks }；一种都量不了的返回 { goals, no, skip: 原因 }
 */
export function goalsFor(bp, goals, opt) {
  const B = typeof bp === 'string' ? fromStr(bp.trim()).buildings : bp;
  const made = new Set(B.filter((b) => b.recipeId > 0).flatMap((b) => RECIPES.get(b.recipeId).outputs.map((q) => q.id)));
  const no = goals.filter((t) => !made.has(t.item)).map((t) => [t.item, '图里没工厂做']);
  const ask = (list) => (list.length ? flowTasks(B, { ...opt, goals: list }) : { skip: '没有能量的' });
  // 产量太低的抬到量得准的下限一起问：剔掉的话试跑里它有多少收多少，满速跑起来抢别的成品的料，别的反倒不够
  let list = goals.filter((t) => made.has(t.item)).map((t) => (t.rate > 0 && t.rate * LONGEST < FEW ? { ...t, rate: FEW / LONGEST } : t));
  let r = ask(list);
  if (r.skip && list.length > 1) {
    const why = list.map((t) => ask([t]).skip);
    list.forEach((t, i) => why[i] && no.push([t.item, why[i]]));
    list = list.filter((_, i) => !why[i]);
    r = ask(list);
  }
  return { ...r, goals: list, no };
}

/** 这一次试跑够不够 */
export const shareOk = (r) => r.share >= ENOUGH;

/** 本来就只量一段的（goals 带 strict）：没有头一回、后几回可分，哪回都量这一段 */
const single = (t) => t.order.from.length < 2;

/** 只量头一回（第 15 分钟起）的那几份活：判够的和一直量到底一样准，判不够的可能是料还没存满 */
export const firstOnly = (tasks) => tasks.map((t) => (single(t) ? t : { ...t, order: { ...t.order, from: FROM.slice(0, 1) } }));

/** 头一回不够的再量第二回（第 45 分钟起）：料多半存满了。料存得特别慢的线（FROM_SLOW）后面几回都量 */
export const nextOnly = (tasks) => tasks.map((t) => (single(t) ? t : { ...t, order: { ...t.order, from: t.order.from.slice(1, t.order.from.length > FROM.length ? undefined : 2) } }));

/**
 * 都判不够的几张图要比谁出得多、要写实际出多少时派的活：先跑一样久让料存满，再连着量一样久，种子也一样。
 * 平时那八分钟只管够不够：产量会一圈圈摆，撞上高峰低谷能差二三十个点。出得慢的料存得也慢，两段都照观察窗口拉长
 */
export const steadyTasks = (tasks) => tasks.map((t) => {
  const { minutes } = t.order;
  const from = Math.min(FROM_SLOW.at(-1), (FLOW_WARM * minutes) / FLOW_MINUTES_MIN);
  return { ...t, order: { ...t.order, from: [from], minutes: Math.max(FLOW_LONG, 5 * minutes) } };
});

/** steadyTasks 跑出来的 → { share, rates }：几颗种子的产量加在一起算平均，不挑最好的一次。只拿来比、来报，够不够还是 flowVerdict 说了算 */
export function steadyOf(runs, goals) {
  const rates = goals.map((_, i) => runs.reduce((a, r) => a + r.rates[i], 0) / runs.length);
  return { share: Math.min(1, ...goals.map((g, i) => rates[i] / g.rate)), rates };
}

/** 一张图（tasks 是 flowTasks 给的）公平地量一遍 → steadyOf 的结果，有一份没跑起来就是 null。run 跑一份活 */
export async function steadyRun(tasks, goals, run) {
  const runs = await Promise.all(steadyTasks(tasks).map(run));
  return runs.every(Boolean) ? steadyOf(runs, goals) : null;
}

/** 不够的几张（{ share 平时那次出到几成, cost 占地加带子 }）太多时挑几张去公平地量：平时出得最多的一张，再加 cost 最小的，先后不变 */
export function finalists(list) {
  if (list.length <= FLOW_FINALISTS) return list;
  const top = list.reduce((a, b) => (b.share > a.share ? b : a));
  const small = list.filter((x) => x !== top).sort((a, b) => a.cost - b.cost).slice(0, FLOW_FINALISTS - 1);
  return list.filter((x) => x === top || small.includes(x));
}

/** 一张的长时间产量（steadyOf 的 share）比手上最高的低不到 FLOW_TIE 的，算产得一样多 */
export const asMuch = (share, top) => share >= top - FLOW_TIE;

/** 几张都判不够、都公平量过的图（steady 是长时间产量，cost 是占地加带子）交哪张：产得最多的；算一样多的里面留 cost 小的，还一样留前面的 */
export function fairPick(list) {
  const top = Math.max(...list.map((x) => x.steady));
  return list.filter((x) => asMuch(x.steady, top)).reduce((a, b) => (b.cost < a.cost ? b : a));
}

/** 哪几种成品没产够：goals 同 flowTasks，rates 是 flowVerdict 给的。产量低的差一个不算，同 Rust 算 share 时（net.rs 的 answer） */
export function shortGoals(goals, rates) {
  const minutes = minutesFor(goals.map((t) => t.rate));
  return goals.map((t, i) => !(rates[i] > 0) || rates[i] + (t.rate * minutes < FLOW_TOLERANCE_BELOW ? 1 / minutes : 0) < t.rate * ENOUGH);
}

/** 引擎（rust/crates/flow 的 Ramp）往后数满 100 件才认满产，记的是这一段的开头：慢的成品一段好几分钟，会提早几分钟，不写。每分钟几个起一段不超过 3 分钟 */
const FULL_SURE = 34;
export const fullSure = (goals) => goals.every((g) => g.rate >= FULL_SURE);

const curveOf = (r) => (r.curve ? { curve: r.curve } : null);
/**
 * 各次试跑的结果 → { ok, share 出到几成, rates 每种成品每分钟出多少, full 够产的要几分钟满产, curve 那一次从开工起每 15 秒出几个 }；还差几次才定得下来时返回 null。
 * 不够的取不够的那几次里最好的一次，不把数说得太低
 */
export function flowVerdict(runs) {
  const good = runs.filter(shareOk);
  const poor = runs.filter((r) => r.share < ENOUGH);
  if (good.length >= NEED_OK) {
    const full = good.filter((r) => r.full != null).sort((a, b) => a.full - b.full); // 开工先后不同会差一两分钟，取中间那次
    const mid = full[full.length >> 1];
    return { ok: true, share: 1, rates: good[0].rates, ...(mid ? { full: mid.full } : null), ...curveOf(mid ?? good[0]) };
  }
  if (poor.length <= SEEDS.length - NEED_OK) return null;
  const best = poor.reduce((a, b) => (b.share > a.share ? b : a));
  return { ok: false, share: best.share, rates: best.rates, ...curveOf(best) };
}
