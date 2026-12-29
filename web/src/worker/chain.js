// 网页后台（web/src/worker.js）的一段：选完目标马上要的：产线用到的物品、能换的配方。
import { calculate } from '../../../src/calc/calculator.js';
import { ITEMS, RAW_ITEM_IDS, factory, plannable, recipeChoices } from '../../../src/gamedata.js';
import { calculateLine } from '../../../src/plan/calculate.js';
import { joined } from '../../../src/plan/exact.js';
import { RARE_ORES, mainOutput, minimalExternal } from '../defaults.js';
import { asCut } from './big.js';
import { fractionEstimate } from './fraction.js';
import { goalsOf } from './goals.js';
import { DEUTERIUM, FRAC_CHOICE, FRAC_RECIPE, LAUNCHERS, LAUNCH_BY_RECIPE, launchChoices, launchFeed, makeArray } from './launchers.js';
import { beltlessPlan } from './lazy.js';
import { lineInput, plannedCalc, zoneOf } from './params.js';

// 原矿的默认「配方」是开采（从外面来）；有配方能做的（硅石用石矿炼）才在弹窗底部列出来开关
const MINED = { id: null, name: '开采', line: '开采', inputs: [] };

/** 无带的预告和工序卡照出图分带，研究站不按有带的分拣器封顶。 */
export function flatCalc(p, targets, frac) {
  const calc = calculate({ ...lineInput(p, targets, frac, zoneOf(p)), labSorter: null });
  if (p.belt < 3 || p.sorter < 2013) beltlessPlan(calc, p);
  return calc;
}

/** 配方写成一行：可燃冰×2 → 石墨烯×2 + 氢×1 */
const recipeLine = (r) => `${r.inputs.map((x) => `${ITEMS.get(x.id).name}×${x.count}`).join(' + ')} → ${r.outputs.map((x) => `${ITEMS.get(x.id).name}×${x.count}`).join(' + ')}`;

/**
 * 计算结果的配方组，外加「和主产物同一组工厂出、也供产线的」那几种（calculator.js 的 unit.shared：石墨烯、氢都选了石墨烯（高效）时只开一组）
 * 各当一种物品：编号、名字换成它的，outputRate 是这组出它多少，coOf 是主产物。弹窗里它们照常画卡、连到用它的物品
 */
export const withShared = (calc) =>
  calc.units.flatMap((u) => [
    u,
    ...(u.shared ?? []).map((id) => ({ ...u, itemId: id, item: ITEMS.get(id).name, outputRate: calc.flows.filter((f) => f.itemId === id && f.from === u.id).reduce((a, f) => a + f.rate, 0), coOf: u.itemId })),
  ]);

/**
 * 目标产物的中间产物清单与依赖关系，供「外部供应」弹窗使用。
 *   goals：最终目标（第 0 层）。
 *   units：完整产线（不设外部供应）里除目标外的每种中间产物，带层级（离最近的目标最远几步）、所需工厂、
 *          当前是否仍在产线里（上游被设为外部供应后，它可能已经不需要了）、是否被设为外部供应。
 *          设成外部供应、可现在产线里已经没人用它（比如只有硫酸用精炼油，硫酸也设成了外部供应）的算 dropped：不画、不算进外部供应。
 *   edges：谁被谁消耗：from 物品 → to 物品（消费者），rate 为当前流量（不在产线里时为完整产线的流量），
 *          state = line（还在产线里）/ external（来源改为外部供应）/ dropped（消费者已不需要）/ raw（原料：原矿、黑雾掉落这类没有配方的）。
 *   raws：当前产线从外面进的原料（不含设成外部供应的中间产物），带物品编号、类别。
 *   byproducts：当前产线的副产物，ofId 是出它的那组工厂的产物。
 *   recipes：有新配方的物品，每个新配方带 ore（原料里的珍奇矿物，没有为 null）和 key（弹窗里给它配图标的物品）。
 *   suggested：让整条线可排的最少外部供应（基于当前选择补齐）。
 */
export function chain(p) {
  const { targets, frac } = goalsOf(p);
  const raw = frac.raw;
  const recipes = frac.recipes;
  // 弹窗也显示叠数和层数。有带产线和预告共用设备、喷涂、分拣器和拆带凑整，其他模式沿用原来的依赖图。
  const line = p.layout === 'line';
  const input = line ? lineInput(p, targets, frac) : { targets, raw, recipes, lab: Number(p.lab || 2901), labStack: Number(p.labstack || 15) };
  const full = calculateLine({ ...input, raw: [] });
  const cur = line ? joined(plannedCalc(input, asCut(p, targets, frac))) : calculate(input);
  // 只取实际设备和台数，依赖图的用量照旧。分不了带时预告报错，仍能点卡片改外供。
  let placed;
  if (p.layout === 'flat' && !frac.isGoal && !frac.ej.goal) {
    try {
      placed = new Map(flatCalc(p, targets, frac).units.map(u => [u.recipeId, u]));
    } catch { /* 保留原来的工序图 */ }
  }
  const goalIds = new Set(full.targets.map((t) => t.itemId));
  const curUnits = new Map(withShared(cur).map((u) => [u.itemId, u]));
  const curRaw = new Map(cur.raw.map((r) => [r.itemId, r.rate]));
  const unitByItem = new Map(withShared(full).map((u) => [u.itemId, u]));
  const itemOfUnit = (calc) => new Map(calc.units.map((u) => [u.id, u.itemId]));
  const fullOwner = itemOfUnit(full);
  const curOwner = itemOfUnit(cur);
  // 层级：目标为 0，它的输入为 1，以此类推，取最深（同一物品被不同层消耗时放在最下面那层）
  // 多个目标时单遍扫描不一定按拓扑序，反复松弛到不再变化（生产图无环，最多 units 轮）
  const depth = new Map([...goalIds].map((id) => [id, 0]));
  for (let round = 0, changed = true; changed && round <= full.units.length; round++) {
    changed = false;
    for (const fl of full.flows) {
      if (fl.to === 'OUT' || !unitByItem.has(fl.itemId) || goalIds.has(fl.itemId)) continue;
      const owner = fullOwner.get(fl.to);
      if (owner === fl.itemId) continue; // 自环：比如重整精炼用精炼油做精炼油
      const d = depth.get(owner);
      if (d == null) continue;
      if ((depth.get(fl.itemId) ?? -1) < d + 1) {
        depth.set(fl.itemId, d + 1);
        changed = true;
      }
    }
  }
  const describe = (u) => {
    const now = curUnits.get(u.itemId);
    const actual = placed?.get(now?.recipeId);
    const f = factory(actual?.factoryId ?? u.factoryId);
    const machines = actual ?? now ?? u;
    const external = raw.includes(u.item) && curRaw.has(u.itemId); // 设成外部供应、现在还有人用
    return {
      id: u.itemId,
      name: u.item,
      type: ITEMS.get(u.itemId).type,
      depth: goalIds.has(u.itemId) ? 0 : depth.get(u.itemId) ?? 1,
      factory: f.name,
      supported: plannable(u.recipeId, f.id),
      count: machines.count,
      levels: machines.levels ?? null, // 研究站：count 是叠数，每叠几层
      labs: machines.labs ?? null, // 研究站：一共几台
      rate: now ? now.outputRate : curRaw.get(u.itemId) ?? u.outputRate,
      state: external ? 'external' : now ? 'line' : 'dropped',
      co: (now ?? u).coOf ?? null, // 和哪种物品同一组工厂出（withShared）
    };
  };
  // 目标重氢选了分馏阵列：单独一张分馏阵列蓝图，只吃外面来的氢（1 个氢出 1 个重氢），完整产线里做氢的那些都不画
  const fracGoal = frac.on && frac.isGoal && targets.length === 1;
  // 目标电磁轨道弹射器（垂直发射井）选了发射阵列：单独一张阵列，只吃外面来的太阳帆（火箭），做弹射器的那些都不画
  const LG = targets.length === 1 ? frac.ej.goal : null;
  const special = fracGoal || !!LG;
  const goals = full.targets.map((t) => ({ ...describe(unitByItem.get(t.itemId)), out: t.rate }));
  // 目标重氢选了分馏阵列：工厂、台数按分馏塔阵列算
  const fracPlan = fracGoal ? fractionEstimate(targets[0].rate, p).plan : null;
  if (fracPlan) for (const g of goals) if (g.id === DEUTERIUM) Object.assign(g, { factory: '分馏塔', count: fracPlan.towers });
  const array = LG ? makeArray(LG, targets[0].rate, p) : null;
  const feed = array && launchFeed(LG, array);
  if (feed) feed.rate *= array.copies;
  if (array) for (const g of goals) if (g.id === LG.id) Object.assign(g, { factory: LG.name, count: LG.count(array) * array.copies });
  const units = special ? [] : withShared(full).filter((u) => !goalIds.has(u.itemId)).map(describe);
  // 依赖边：只连中间产物和目标之间（原矿不在弹窗里）
  const curRate = new Map();
  for (const fl of cur.flows) if (fl.to !== 'OUT') curRate.set(`${fl.itemId}>${curOwner.get(fl.to)}`, fl.rate);
  const edges = [];
  for (const fl of full.flows) {
    if (fl.to === 'OUT' || !unitByItem.has(fl.itemId)) continue;
    const to = fullOwner.get(fl.to);
    if (to === fl.itemId) continue;
    const key = `${fl.itemId}>${to}`;
    const live = curRate.get(key);
    const state = live != null ? (raw.includes(unitByItem.get(fl.itemId).item) ? 'external' : 'line') : 'dropped';
    if (!special) edges.push({ from: fl.itemId, to, rate: live ?? fl.rate, state });
  }
  // 原料（原矿、黑雾掉落、临界光子这类没有配方的）→ 当前产线里用它的产物，同一对合成一条
  const raws = fracGoal
    ? [{ itemId: 1120, item: ITEMS.get(1120).name, rate: fracPlan.rate }]
    : LG
      ? (feed ? [{ itemId: feed.id, item: ITEMS.get(feed.id).name, rate: feed.rate }] : [])
      : cur.raw.filter((r) => !raw.includes(r.item));
  const rawIds = new Set(raws.map((r) => r.itemId));
  const rawEdges = new Map();
  if (fracGoal) rawEdges.set('1120>1121', { from: 1120, to: DEUTERIUM, rate: fracPlan.rate, state: 'raw' });
  else if (feed) {
    rawEdges.set(`${feed.id}>${LG.id}`, { from: feed.id, to: LG.id, rate: feed.rate, state: 'raw' });
  }
  else
    for (const fl of cur.flows) {
      if (fl.to === 'OUT' || fl.byproduct || !rawIds.has(fl.itemId)) continue;
      const to = curOwner.get(fl.to);
      const key = `${fl.itemId}>${to}`;
      if (rawEdges.has(key)) rawEdges.get(key).rate += fl.rate;
      else rawEdges.set(key, { from: fl.itemId, to, rate: fl.rate, state: 'raw' });
    }
  edges.push(...rawEdges.values());
  // 同一组工厂一起出的：主产物 → 这种物品，画成副产物那样的点线
  for (const u of withShared(cur)) if (u.coOf != null && !special) edges.push({ from: u.coOf, to: u.itemId, rate: u.outputRate, state: 'by' });
  return {
    title: full.targets.map((t) => `${t.name} ${t.rate}/分`).join(' + '),
    goals,
    units,
    edges,
    raws: raws.map((r) => ({ id: r.itemId, name: r.item, rate: r.rate, type: ITEMS.get(r.itemId).type })),
    blocking: special ? [] : cur.units.filter((u) => !goalIds.has(u.itemId) && !plannable(u.recipeId, u.factoryId)).map((u) => u.item),
    // minimalExternal 也带回旧配方指定的原料，只建议当前工序用到、珍奇没有自动外供的中间产物。
    suggested: special ? [] : minimalExternal(targets, raw, recipes).filter((n) => !frac.autoExt.includes(n) && units.some((u) => u.name === n && u.state !== 'dropped')),
    autoExt: frac.autoExt, // 珍奇默认改成外部供应的（有机晶体），弹窗里它的卡照样能点
    // 交接照实际工序。能开采的目标也要传生产配方，不能按原矿读。
    ...(!special ? { usedRecipes: Object.fromEntries([...curUnits].map(([id, u]) => [id, u.recipeId])) } : {}),
    ...(!special && line && input.spray ? { sprayOf: Object.fromEntries(cur.units.map((u) => [u.recipeId, u.spray?.mode ?? 'none'])) } : {}),
    // 有新配方的物品（目标、还在产线里的中间产物和开采的原矿）：弹窗右边一列开关
    recipes: altRecipes({ full, cur, raw, recipes, frac, LG, special }),
    // 几种物品选了同一道配方、合成一组时，用不完的那部分（calculator.js 的 flow.extra，跟着那条带送出）
    surplus: special ? [] : cur.flows.filter((f) => f.extra).map((f) => ({ id: f.itemId, name: ITEMS.get(f.itemId).name, rate: f.rate })),
    // 副产物：弹窗里画在出它的那组工厂下面，底部也说一句（单独一条带送出）
    byproducts: special ? [] : cur.byproducts.map((b) => ({ id: b.itemId, name: b.item, type: ITEMS.get(b.itemId).type, rate: b.rate, of: ITEMS.get(b.of).name, ofId: b.of })),
  };
}

/**
 * 有新配方的物品（目标、还在产线里的中间产物和开采的原矿）和它们的新配方，弹窗右边一列、左栏的珍奇矿都照它（chain、forecast 共用）：
 *   full、cur：不设外部供应、按现在的外部供应各算一遍（calculate）；raw、recipes：现在的外部供应、配方（含珍奇默认）；special：单独一张阵列（分馏塔、发射阵列）
 */
export function altRecipes({ full, cur, raw, recipes, frac, LG, special }) {
  const curUnits = new Set(withShared(cur).map((u) => u.itemId));
  const mined = special ? [] : cur.raw.map((r) => r.itemId).filter((id) => RAW_ITEM_IDS.has(id));
  return [...full.targets.map((t) => t.itemId), ...withShared(full).map((u) => u.itemId), ...mined]
    .filter((id, i, a) => a.indexOf(id) === i && ((id === DEUTERIUM && frac.on) || (id === LG?.id) || (!special && !raw.includes(ITEMS.get(id).name) && (curUnits.has(id) || mined.includes(id) || full.targets.some((t) => t.itemId === id)))))
    .map((id) => ({ id, name: ITEMS.get(id).name, choices: (id === DEUTERIUM ? [...recipeChoices(id), FRAC_CHOICE] : LAUNCHERS[id] && (id !== 2105 || frac.ej.on[id]) && full.targets.some((t) => t.itemId === id) ? [...recipeChoices(id), ...launchChoices(LAUNCHERS[id])] : RAW_ITEM_IDS.has(id) ? [MINED, ...recipeChoices(id)] : recipeChoices(id)).filter((r) => !UNLISTED_ALTS.has(r.id)) }))
    .filter((x) => x.choices.length > 1)
    .map((x) => ({
      id: x.id,
      name: x.name,
      def: { id: x.choices[0].id, name: x.choices[0].name, line: x.choices[0].line ?? recipeLine(x.choices[0]) },
      alts: x.choices.slice(1).map((r) => ({ id: r.id, name: r.name, line: r.line ?? recipeLine(r), ...altKey(r, x.choices[0], x.id) })),
      chosen: x.id === DEUTERIUM && frac.on ? FRAC_RECIPE : frac.ej.on[x.id] ?? (Number(recipes[x.id]) || null),
    }));
}

// 弹窗里不列的新配方（不常用）：有机晶体（原始）。有机晶体在弹窗右栏当珍奇（有矿脉）直接设外部供应
const UNLISTED_ALTS = new Set([54]);
/**
 * 新配方的「关键原料」：ore 是原料里的珍奇矿物；key 是弹窗里给它配图标的物品——有珍奇就是珍奇，没有就是默认配方不用的第一种原料
 * （有机晶体（原始）的木材、空间翘曲器（高级）的引力矩阵），重氢分馏是分馏塔；main：这种物品是不是它的主产物（用珍奇做的才看，见 withRare）
 */
function altKey(r, def, itemId) {
  if (r.id === FRAC_RECIPE) return { ore: null, key: { id: 2314, name: ITEMS.get(2314).name }, main: true };
  const L = LAUNCH_BY_RECIPE.get(r.id);
  if (L) return { ore: null, key: { id: L.item, name: ITEMS.get(L.item).name }, main: true };
  const ore = r.inputs.find((x) => RARE_ORES.has(x.id));
  const key = ore ?? r.inputs.find((x) => !def.inputs.some((y) => y.id === x.id)) ?? r.inputs[0];
  const it = (x) => (x ? { id: x.id, name: ITEMS.get(x.id).name } : null);
  return { ore: it(ore), key: it(key), main: !ore || mainOutput(r, itemId) };
}
