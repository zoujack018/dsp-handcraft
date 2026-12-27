// 生成器给新目标的默认原料和配方：珍奇配方、默认外部供应、让整条线可排的最少外部供应。
// 网页后台（worker.js）和考卷（tools/exam/cells.js 的「网页默认」线）用的是这同一份。
import { calculate } from '../../src/calc/calculator.js';
import { ITEMS, recipeChoices, plannable } from '../../src/gamedata.js';

/** 珍奇矿物（游戏里的稀有资源）：可燃冰、金伯利矿石、分形硅石、光栅石、刺笋结晶、单极磁石 */
export const RARE_ORES = new Set([1011, 1012, 1013, 1014, 1015, 1016]);
/** 默认外部供应的：有机晶体（有矿脉，当珍奇开采）、氢和重氢（气态巨星的轨道采集器）；也能在产线里做，玩家关掉的照常做 */
const AUTO_RAW = new Set([1117, 1120, 1121]); // 有机晶体、氢、重氢
const WITH_ACID = new Set([...AUTO_RAW, 1116]); // 加上硫酸（海里抽）：新版页面的默认（用户 12/25「珍奇包括氢重氢硫酸有机晶体可燃冰什么的都默认开」）
const GAS_RAW = new Set([1120, 1121]); // 氢、重氢：量产计算器带过来的方案也默认外部供应（gasOnly）
/** 配方出得最多的是不是这种物品（可燃冰做石墨烯：石墨烯是，顺带出的氢不是） */
export const mainOutput = (r, id) => r.outputs.reduce((a, b) => (b.count > a.count ? b : a)).id === id;
/** 这种物品用珍奇做、它又是主产物的配方（没有为 null） */
function rareAlt(id) {
  const r = recipeChoices(id).slice(1).find((c) => c.inputs.some((x) => RARE_ORES.has(x.id)) && mainOutput(c, id));
  return r ? r.id : null;
}
/**
 * 珍奇默认用上（同量产计算器左栏的珍奇矿默认都有）：现在这条线里（设了外部供应的不算）没自己选过配方的物品，
 * 有用珍奇做、它又是主产物的配方就换过去；有机晶体、氢、重氢在产线里做的改成外部供应（AUTO_RAW）。
 * 氢不跟着可燃冰换：网页的计算不拿副产物抵需要，氢也用石墨烯（高效）做会多出几倍石墨烯（卡西米尔晶体要的氢是石墨烯的 6 倍）。
 * off 里的物品（玩家关掉的）照默认配方、照常在产线里做。换了配方线会变（卡西米尔晶体换了就不要钛块），反复推到不再变。
 * gasOnly：只把氢、重氢改成外部供应，配方一律不换（量产计算器带过来的方案：配方照那边选的）。
 * acid：硫酸也默认外部供应（新版页面带 rareAcid；旧版、考卷不带，照旧在产线里做）。
 * 返回换好的 raw、recipes，auto 是换了配方的物品 ID，autoExt 是改成外部供应的物品名（页面左栏照样列出来、能关）
 */
export function withRare(targets, raw0, recipes0, off, gasOnly = false, acid = false) {
  let raw = [...raw0];
  const recipes = { ...recipes0 };
  const autoRaw = gasOnly ? GAS_RAW : acid ? WITH_ACID : AUTO_RAW;
  let auto = [];
  let autoExt = [];
  const skip = new Set(off.map(Number));
  const goals = new Set(targets.map((t) => Number(t.target)));
  const input = targets.map((t) => ({ target: Number(t.target), rate: t.rate > 0 ? Number(t.rate) : 60 })); // 线上有哪些物品和产量无关
  for (let round = 0; round < 10; round++) {
    let c;
    try {
      c = calculate({ targets: input, raw, recipes });
    } catch {
      break; // 目标不认识这类：照原样，报错留给后面
    }
    let changed = false;
    for (const id of new Set([...c.targets.map((t) => t.itemId), ...c.units.map((u) => u.itemId)])) {
      if (skip.has(id) || recipes[id] != null) continue;
      if (autoRaw.has(id) && !goals.has(id)) {
        const name = ITEMS.get(id).name;
        raw.push(name);
        autoExt.push(name);
        changed = true;
        continue;
      }
      const alt = gasOnly ? null : rareAlt(id);
      if (alt == null) continue;
      recipes[id] = alt;
      auto.push(id);
      changed = true;
    }
    if (changed) continue;
    // 推定了：前几轮换上、后来线上又用不着的（卡西米尔晶体换了配方就不要钛晶石，有机晶体也就不用接）不算
    const inLine = new Set([...c.targets.map((t) => t.itemId), ...c.units.map((u) => u.itemId)]);
    const used = new Set(c.raw.map((r) => r.item));
    raw = raw.filter((n) => !autoExt.includes(n) || used.has(n));
    autoExt = autoExt.filter((n) => used.has(n));
    auto = auto.filter((id) => inLine.has(id));
    break;
  }
  return { raw, recipes, auto, autoExt };
}

/** 依次把最靠近目标的「不支持的工厂」所产物品设为外部供应，直到整条线都能排；返回需要的外部供应列表 */
export function minimalExternal(targets, base, recipes = {}) {
  const ext = [...base];
  const goalIds = new Set();
  for (let i = 0; i < 60; i++) {
    const c = calculate({ targets, raw: ext, recipes });
    c.targets.forEach((t) => goalIds.add(t.itemId));
    const bad = c.units.find((u) => !goalIds.has(u.itemId) && !plannable(u.recipeId, u.factoryId));
    if (!bad) return ext;
    ext.push(bad.item);
  }
  return ext;
}

/**
 * 新来的玩家选了目标、别的都不改就点「生成蓝图」时的原料和配方：选目标时页面按依赖图的建议补上外部供应
 * （app.js 的 autoSuggest；珍奇默认改成外部供应的那几种不算建议），生成时再照珍奇默认换配方、设外部供应（worker/run.js 的 run）。
 * targets 同 calculate（{ target: 物品 ID, rate }）
 */
export function pageDefaults(targets) {
  const first = withRare(targets, [], {}, []);
  const suggested = minimalExternal(targets, first.raw, first.recipes).filter((n) => !first.autoExt.includes(n));
  const { raw, recipes } = withRare(targets, suggested, {}, []);
  return { raw, recipes };
}
