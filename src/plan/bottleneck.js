// 排不出来（不能用、报错、超时）时，看是传送带慢还是分拣器慢，建议升哪样、升到哪一级。
// 只读算好的产线和报出来的毛病，不搜索、不改排法；拿不准就不说。规则怎么来的、量出来多准在 docs/decisions.md「引擎和默认值」。
import { BELT_SPEED } from '../gamedata.js';
import { plainRate } from '../model/layout.js';
import { SORTER_SPEED } from '../rules/sorter.js';
import { fasterSorter } from './sorter-advice.js';

const TOP_BELT = 3;
const TOP_SORTER = 2014;

/** 带子慢：同一种物品得多铺的带子，合起来到这么多条才算（每种物品一条是本来就要的） */
const SPLIT_MIN = 5;
/** 换快的带以后，多铺的要少掉一半以上才值得换 */
const SPLIT_KEEP = 0.5;
/** 换到哪一级：多铺的剩这么点就够了，不必再高 */
const SPLIT_OK = 3;
/** 换到极速还要多铺这么多条以上：是产线太大，不怪带子 */
const SPLIT_HUGE = 20;
/** 带子挤不下的毛病：通道太多层、跳线叠不下、撞列。有这些时分拣器不够快多半是被带子挤远的 */
const PACKED = new Set(['tracks', 'level', 'clash']);
/** 有带子挤不下的，还要摆好以后差的（按现在的根数、距离，工厂各加一台以后）超过这么多倍、毛病里至少这么多成是分拣器，才算分拣器慢 */
const SORTER_GAP = 1;
const SORTER_SHARE = 0.75;
/** 主要是带子慢，可毛病里也有这么多成是分拣器：分拣器也一起建议 */
const SORTER_ALSO = 0.5;

const num = (n) => Math.round(n).toLocaleString('en-US');
/** 要多少往上取整、搬得动多少往下取整：差一点点的（要 90.4、只搬 90）不写成「要 90 只搬 90」 */
const need = (n) => num(Math.ceil(n - 1e-6)), able = (n) => num(Math.floor(n + 1e-6));

/** 用这一级带子时每种物品要几条：[{ it, cap, n }]。stack 是物流站出的原料叠几层；产物按不叠算（叠不叠得起来看后处理放不放得下集装机） */
export function beltLoads(graph, belt, stack = 1) {
  const slot = BELT_SPEED[belt] * 60;
  return [...graph.items.values()].map((it) => {
    const cap = it.producer === 'RAW' ? slot * Math.max(1, stack) : slot;
    return { it, cap, n: Math.max(1, Math.ceil(it.rate / cap - 1e-6)) };
  });
}
const splitsOf = (loads) => loads.reduce((n, x) => n + x.n - 1, 0);

/** 带子这头：现在要多铺几条、建议换哪一级；不用换是 null */
export function beltSide(graph, belt, stack = 1) {
  const now = beltLoads(graph, belt, stack);
  const splits = splitsOf(now);
  if (Number(belt) >= TOP_BELT || splits < SPLIT_MIN) return null;
  for (let to = Number(belt) + 1; to <= TOP_BELT; to++) {
    const left = splitsOf(beltLoads(graph, to, stack));
    if (left > splits * SPLIT_KEEP) continue;
    if (left <= SPLIT_OK || (to === TOP_BELT && left < SPLIT_HUGE)) return { splits, left, to: String(to), now };
  }
  return null;
}

/**
 * 分拣器这头：是不是它慢（slow）、毛病里有几成是它、建议换哪一档；没有不够快的、已经最高档是 null。
 * advice 是 sorter-advice.js 的 sorterAdvice
 */
export function sorterSide(sorter, penalties, advice, hint = 0) {
  const worst = advice?.worst;
  if (!worst || !penalties?.length || !fasterSorter(sorter, hint)) return null;
  // 换到补得上差的那么多倍的最低一档，都补不上的换最高档：差两倍以上的只升一档，10 道里 7 道还是不成（两倍以内 12 道里成 10 道）
  const speed = (id) => SORTER_SPEED[id]?.[worst.length] ?? 0;
  let to = Number(fasterSorter(sorter, hint));
  while (to < TOP_SORTER && speed(to) < advice.gap * speed(sorter)) to++;
  const share = penalties.filter((x) => x.kind === 'slow').length / penalties.length;
  const packed = penalties.some((x) => PACKED.has(x.kind));
  // 送不过来（不算余量）的才说得清
  return { share, slow: worst.need > worst.capacity && (!packed || (advice.gap > SORTER_GAP && share >= SORTER_SHARE)), to: String(to), worst };
}

// 一句话一档写一句（不把设备名填进去）：外语按整句翻（web/src/i18n/*/extra.js），改了要一起改
const BELT_WHY = {
  1: (item, need, cap) => `传送带不够快：${item}每分钟要 ${need} 个，一条普通传送带只运 ${cap} 个。`,
  2: (item, need, cap) => `传送带不够快：${item}每分钟要 ${need} 个，一条高速传送带只运 ${cap} 个。`,
};
const PILED_WHY = {
  1: (item, need, stack, cap) => `传送带不够快：${item}每分钟要 ${need} 个，一条普通传送带叠 ${stack} 层也只运 ${cap} 个。`,
  2: (item, need, stack, cap) => `传送带不够快：${item}每分钟要 ${need} 个，一条高速传送带叠 ${stack} 层也只运 ${cap} 个。`,
};
const SORTER_WHY = {
  2011: (maker, need, item, n, len, cap) => `分拣器不够快：做${maker}的工厂，每台每分钟要搬 ${need} 个${item}，${n} 根伸 ${len} 格的普通分拣器只搬 ${cap} 个。`,
  2012: (maker, need, item, n, len, cap) => `分拣器不够快：做${maker}的工厂，每台每分钟要搬 ${need} 个${item}，${n} 根伸 ${len} 格的高速分拣器只搬 ${cap} 个。`,
  2013: (maker, need, item, n, len, cap) => `分拣器不够快：做${maker}的工厂，每台每分钟要搬 ${need} 个${item}，${n} 根伸 ${len} 格的极速分拣器只搬 ${cap} 个。`,
};
const plainName = (name) => name.replace('（副产）', '');
/** 最缺带子的那种物品 */
const beltWorst = (side) => side.now.reduce((a, b) => (b.n > a.n || (b.n === a.n && b.it.rate > a.it.rate) ? b : a));
function beltWhy(side, belt, stack) {
  const { it, cap } = beltWorst(side);
  const item = plainName(it.name), rate = need(plainRate(it));
  return it.producer === 'RAW' && stack > 1 ? PILED_WHY[belt](item, rate, stack, able(cap)) : BELT_WHY[belt](item, rate, able(cap));
}
const sorterWhy = ({ worst: w }, sorter) => SORTER_WHY[sorter](w.group, need(w.need), plainName(w.item), w.arms, w.length, able(w.capacity));

/**
 * 判断（返回 null 就是拿不准，或者两样都不是）：
 *   graph 生产图；belt、sorter 现在选的档；stack 物流站出的原料叠几层；hint 计算器建议的分拣器（calculate.js 的 sorterHint）
 *   penalties、advice 排出来那张的毛病和「分拣器不够快」的明细；超时、直接报错时没有，只看带子
 * @returns {{ main: 'belt' | 'sorter', belt?: string, sorter?: string, item?: number, why: string } | null} item：传送带不够快时，最缺带子的那种物品（页面在图上标它）
 */
export function upgradeOf({ graph, belt, sorter, stack = 1, hint = 0, penalties = null, advice = null }) {
  const b = beltSide(graph, belt, stack);
  const s = sorterSide(sorter, penalties, advice, hint);
  const main = s?.slow ? 'sorter' : b ? 'belt' : null;
  if (!main) return null;
  return {
    main,
    ...(b ? { belt: b.to } : null),
    ...(main === 'sorter' || s?.share >= SORTER_ALSO ? { sorter: s.to } : null),
    ...(main === 'belt' ? { item: beltWorst(b).it.itemId } : null),
    why: main === 'belt' ? beltWhy(b, belt, stack) : sorterWhy(s, sorter),
  };
}

/** 生成前就看得出多半排不出来：多铺的带子到这么多条，而且超过一条带的物品到这么多种（只有两三种的，再多条也是一排排并着，照样排得成） */
const CROWDED_SPLITS = 25;
const CROWDED_ITEMS = 7;
export function crowded({ graph, belt, stack = 1 }) {
  const b = beltSide(graph, belt, stack);
  return !!b && b.splits >= CROWDED_SPLITS && b.now.filter((x) => x.n > 1).length >= CROWDED_ITEMS;
}
