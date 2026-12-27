// 网页后台（web/src/worker.js）的一段：目标读成要排的产线、另出的阵列，挑喷法。
import { calculate } from '../../../src/calc/calculator.js';
import { sprayPicks } from '../../../src/calc/spray-ways.js';
import { ITEMS } from '../../../src/gamedata.js';
import { fasterSorter } from '../../../src/plan/sorter-advice.js';
import { withRare } from '../defaults.js';
import { recipeSprays, sprayOf } from '../line-tech.js';
import { DEUTERIUM, FRAC_RECIPE, LAUNCHERS, launchOn } from './launchers.js';
import { lineInput } from './params.js';

/**
 * 选了分馏：从配方里拿掉（计算器不认分馏塔），重氢不是目标时当外部供应。
 * 目标不当外部供应：页面记着以前的产线设过的外部供应，这一种又被选成目标时照常在产线里做（同 catalog）
 */
export function splitFraction(targets, raw0, recipes0, rare = null) {
  // 发射阵列：从配方里拿掉（计算器不认），记下哪几种开着（按建筑 ID 存原配方）、哪一种是目标（goal）
  const recipes = { ...(recipes0 || {}) };
  const launchSet = Object.values(LAUNCHERS).filter((L) => launchOn(L, recipes0?.[L.id]));
  for (const L of launchSet) delete recipes[L.id];
  const ej = { on: Object.fromEntries(launchSet.map((L) => [L.id, Number(recipes0[L.id])])), goal: launchSet.find((L) => targets.some((t) => Number(t.target) === L.id)) ?? null };
  const goals = new Set(targets.map((t) => ITEMS.get(Number(t.target))?.name));
  const raw = raw0.filter((n) => !goals.has(n));
  const on = Number(recipes?.[DEUTERIUM]) === FRAC_RECIPE;
  if (!on) return { on, ej, ...rareDefaults(targets, raw, recipes, rare) };
  const rest = { ...recipes };
  delete rest[DEUTERIUM];
  const isGoal = targets.some((t) => Number(t.target) === DEUTERIUM);
  const fracRaw = isGoal || raw.includes('重氢') ? raw : [...raw, '重氢'];
  return { on, ej, ...(isGoal ? rareDefaults(targets, fracRaw, rest, null) : rareDefaults(targets, fracRaw, rest, rare)), isGoal };
}

/** 页面参数里的珍奇默认：rare 开着时 { off: 玩家关掉的物品 ID }；'gas'（量产计算器带过来的方案）只把氢、重氢改成外部供应；关着（以前存过设置的）为 null。rareAcid：硫酸也默认外部供应（新版页面） */
const rareOf = (p) => (p.rare ? { off: Array.isArray(p.rareOff) ? p.rareOff : [], gasOnly: p.rare === 'gas', acid: p.rareAcid === true } : null);
/**
 * 页面参数（app.js 的 buildParams）→ 目标（编号、产量都转成数；老的单目标写法 target、rate 也认）和 splitFraction 的结果。
 * chain、forecast、run、fullRate、无带蓝图共用；targets 给了就用给的（fullRate 只按第一个目标、产量 1 算）
 */
export function goalsOf(p, targets = (p.targets || [{ target: p.target, rate: p.rate }]).map((t) => ({ target: Number(t.target), rate: Number(t.rate) }))) {
  return { targets, frac: splitFraction(targets, (p.raw || []).filter(Boolean), p.recipes || {}, rareOf(p)) };
}
const rareDefaults = (targets, raw, recipes, rare) => (rare ? withRare(targets, raw, recipes, rare.off, rare.gasOnly, rare.acid) : { raw, recipes, auto: [], autoExt: [] });

/**
 * 喷法选了设备最少、用电最少、只喷最后一道（sprayMode 'machines' | 'power' | 'last'，页面不载游戏数据，在这里挑）：照这条线每道配方挑好增产、加速或不喷，
 * 换成全增产加逐道的 sprayOf（src/calc/spray-ways.js）；带来的逐道喷法盖在上面。算不出来的照原样交下去（后面照全增产排，出错照常报）
 */
const waysCache = new Map();
export function withSprayWays(p) {
  if (!(sprayOf(p).level > 0) || !['machines', 'power', 'last'].includes(p.sprayMode)) return p;
  let input;
  try {
    const { targets, frac } = goalsOf(p);
    input = lineInput(p, targets, frac);
  } catch {
    return p;
  }
  const key = JSON.stringify([p.sprayMode, input]);
  if (!waysCache.has(key)) {
    let picks = null;
    try {
      picks = sprayPicks(input, p.sprayMode);
    } catch {
      /* 算不出来：照原样 */
    }
    waysCache.set(key, picks);
    if (waysCache.size > 16) waysCache.delete(waysCache.keys().next().value);
  }
  const picks = waysCache.get(key);
  return picks ? { ...p, sprayMode: 'extra', sprayOf: { ...picks, ...recipeSprays(p) } } : p;
}

/**
 * 比按配方算的多放了几台工厂，给页面写一句话（extra-note.js）：分拣器送不过来分摊的、试跑不够多留余量的、拆带凑整的合在一起数，一台只数一次。
 * sorter：因为分拣器；tier：换哪一档可以少放，已经最高档没有。只是拆带凑整、分块取整多出来的不写
 */
export function extraOf(calc, p) {
  const sorter = calc.sorterFit?.length > 0;
  if (!sorter && !(p.spare > 1)) return {};
  const { spare, ...asked } = p; // 多留的 5% 不算进该有的台数
  const { targets, frac } = goalsOf(asked);
  const count = (c) => c.units.reduce((n, u) => n + (u.labs ?? u.count), 0);
  const n = count(calc) - count(calculate(lineInput(asked, targets, frac)));
  return n > 0 ? { extra: { n, ...(sorter ? { sorter, tier: fasterSorter(p.sorter, calc.sorterHint?.tier) } : null) } } : {};
}

export const flowGoals = (p) => goalsOf(p).targets.map((t) => ({ item: Number(t.target), rate: Number(t.rate) }));
