// 出图后试跑：逐帧跑一遍这张蓝图，量每种成品一分钟真能出多少。分拣器来回要时间，料来得不巧会漏拿，纸面上够的图不一定够
// （docs/game-rules.md 第 3 条，用户 12/23 实测 7 张，灯都和试跑一样）。跑在 Rust（rust/crates/flow），没有 Rust 就不量。
import { PILE_SORTER_TECH } from '../gamedata.js';
import { flowNet } from '../emit/flow-net.js';

/** 出到要的 99.5% 算够 */
const ENOUGH = 0.995;
/** 工厂和分拣器先后开工的四种先后，三种够就算够，两种不够就算不够 */
const SEEDS = [1, 2, 3, 4];
const NEED_OK = 3;
/** 从第几分钟开始量：不够的接着跑，往后再量，直到最后一次。火箭、几种建筑一起做的线，半路的料要一两个小时才存满 */
const FROM = [15, 45, 135];
/** 量完还不到这么多个的不量：差一个就差好几成 */
const FEW = 10;

/** 量几分钟：产量低的量久一点，凑够 200 个，最少 8 分钟、最多 40 分钟 */
const minutesFor = (rates) => Math.max(8, Math.min(40, Math.ceil(200 / Math.min(...rates))));

/**
 * 试跑一张蓝图要派的活。goals：[{ item, rate }]，stack：物流站出货叠几层（站自己设了的照站的），tech：「集装分拣器改良」等级。
 * 返回 { tasks }，量不了的返回 { skip: 原因 }
 */
export function flowTasks(str, { goals, stack = 1, tech = 0 }) {
  const g = flowNet(str);
  if (g.unsupported) return { skip: g.unsupported.join('、') };
  if (!goals.length || goals.some((t) => !(t.rate > 0) || !g.made.has(t.item))) return { skip: '成品不是图里的工厂做的' };
  if (goals.some((t) => g.mixed.has(t.item))) return { skip: '成品带上混着站里发来的' };
  const minutes = minutesFor(goals.map((t) => t.rate));
  if (goals.some((t) => t.rate * minutes < FEW)) return { skip: '产量太低，量不准' };
  // 副产物有多少拿多少：只按要的量拿会堵死做它的工厂
  const side = new Set(g.net.facs.filter((f) => f.gives.length > 1).flatMap((f) => f.gives.map((x) => x[0])));
  const lv = PILE_SORTER_TECH[tech] ?? PILE_SORTER_TECH[0];
  const order = {
    stack, sorter: [lv.in, lv.out, lv.both ? 1 : 0], from: FROM, minutes, enough: ENOUGH,
    goals: goals.map((t) => [t.item, t.rate, goals.length > 1 && !side.has(t.item) ? 1 : 0, t.rate * minutes < 1000 ? 1 : 0]),
  };
  return { tasks: SEEDS.map((seed) => ({ kind: 'flow', net: g.net, order: { ...order, seed } })) };
}

/** 哪几种成品没产够：goals 同 flowTasks，rates 是 flowVerdict 给的。产量低的差一个不算，同 Rust 算 share 时（net.rs 的 answer） */
export function shortGoals(goals, rates) {
  const minutes = minutesFor(goals.map((t) => t.rate));
  return goals.map((t, i) => !(rates[i] > 0) || rates[i] + (t.rate * minutes < 1000 ? 1 / minutes : 0) < t.rate * ENOUGH);
}

/**
 * 各次试跑的结果 → { ok, share 出到几成, rates 每种成品每分钟出多少 }；还差几次才定得下来时返回 null。
 * 不够的取不够的那几次里最好的一次，不把数说得太低
 */
export function flowVerdict(runs) {
  const good = runs.filter((r) => r.share >= ENOUGH);
  const poor = runs.filter((r) => r.share < ENOUGH);
  if (good.length >= NEED_OK) return { ok: true, share: 1, rates: good[0].rates };
  if (poor.length <= SEEDS.length - NEED_OK) return null;
  const best = poor.reduce((a, b) => (b.share > a.share ? b : a));
  return { ok: false, share: best.share, rates: best.rates };
}
