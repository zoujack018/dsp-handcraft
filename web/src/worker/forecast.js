// 网页后台（web/src/worker.js）的一段：生成前的预告。
import { calculate } from '../../../src/calc/calculator.js';
import { beaconAt } from '../../../src/codec/beacon.js';
import { ITEMS } from '../../../src/gamedata.js';
import { beaconWatts, fmtWatts, powerDemand } from '../../../src/metrics/energy.js';
import { TRIM } from '../../../src/model/layout.js';
import { RESCUE_FROM } from '../../../src/plan/big/worth.js';
import { buildGraph } from '../../../src/plan/graph.js';
import { ROUTE_MACHINES } from '../limits.js';
import { groupItem, groupLabels } from '../model.js';
import { asCut, bigForecast, wantsBig } from './big.js';
import { altRecipes, flatCalc, withShared } from './chain.js';
import { estimateSeconds, flatTime } from './estimate.js';
import { fracEnergy, fractionEstimate } from './fraction.js';
import { extraOf, goalsOf } from './goals.js';
import { launchEnergy, launchOnly, useOf } from './launch.js';
import { DEUTERIUM, ORGANIC, fuelPick, makeArray } from './launchers.js';
import { effortOf, lineInput, plannedCalc } from './params.js';
import { bigReason, planetFull } from './planet.js';
import { hub } from './state.js';
import { helperCount } from './threads.js';
import { TOWER_ONLY, stationsOk, towerEnergy, towerOf, towerOptions } from './tower.js';
import { upgradeAhead } from './upgrade.js';

/**
 * 生成前的预告（选完目标、改了选项就看到，写在「生成蓝图」下面），参数和 run() 一样：
 *   machines、byFactory：建筑几台、按工厂分（研究站按实际台数，叠起来的每层都是一台）；
 *   seconds：预计用时，同开搜前的 estimateSeconds（帮手线程还没开时照 makePool 的条件猜几个）；分馏塔阵列不用搜，为 0；
 *   power：工厂满负荷用电（还没排，分拣器、喷涂机、物流站不算）；
 *   error、full：一个星球放不下（planetFull），页面标红、不让排；
 *   big：该切块的线（wantsBig）和 ROUTE_MACHINES 台以上的才有，切不切得成（bigForecast 的 ok）；will 为真时点「生成蓝图」就是切块排，不然整条排、太慢再切；
 *   chainItems：不设外部供应时这条线用到的物品（目标、中间产物、原料），页面左栏只列当前产线用得上的外部供应、新配方；算不出来为 null
 *   supplied：按现在的外部供应，产线从外面要的物品名（设了外部供应、可现在没人用的不在里面，左栏不列）；算不出来为 null
 *   autoRecipes、autoExt：珍奇默认换了配方的物品 ID、改成外部供应的物品名（withRare），左栏和自己选的一起列
 *   rareAlts：这条线里能用珍奇矿做的物品（同 chain 的 recipes，只留用珍奇的新配方），左栏一种珍奇矿一块，开着的实线、没开的虚线；
 *   rareMade：这条线自己在做的有机晶体（[1117]，没有、它是目标为空），左栏虚线列出来，点了改成外部供应（开采）。分馏塔、发射阵列为空，算不出来为 null
 */
export function forecast(p) {
  const { targets, frac } = goalsOf(p);
  const rare = { autoRecipes: frac.auto, autoExt: frac.autoExt, rareAlts: [], rareMade: [] };
  let chainItems = null;
  let supplied = null;
  try {
    // 产线里有哪些物品和产量无关：产量还没填好时按 60 算
    const input = { targets: targets.map((t) => ({ ...t, rate: t.rate > 0 ? t.rate : 60 })), recipes: frac.recipes, lab: Number(p.lab || 2901), labStack: Number(p.labstack || 15) };
    const c = calculate({ ...input, raw: [] });
    chainItems = [...new Set([...c.targets.map((t) => t.itemId), ...withShared(c).map((u) => u.itemId), ...c.raw.map((r) => r.itemId)])];
    if (frac.on && frac.isGoal) supplied = ['氢'];
    else if (frac.ej.goal) {
      const L = frac.ej.goal;
      const feed = L.fuels ? fuelPick(L.id, p) : L.feed;
      supplied = feed ? [ITEMS.get(feed).name] : [];
    }
    else {
      const cur = calculate({ ...input, raw: frac.raw });
      supplied = cur.raw.map((r) => r.item);
      // 左栏的珍奇矿：用珍奇的新配方（同弹窗右边一列，只留用珍奇的），这条线自己在做的有机晶体
      rare.rareAlts = altRecipes({ full: c, cur, raw: frac.raw, recipes: frac.recipes, frac, LG: null, special: false })
        .map((x) => ({ ...x, alts: x.alts.filter((a) => a.ore) }))
        .filter((x) => x.alts.length);
      rare.rareMade = !targets.some((t) => t.target === ORGANIC) && withShared(cur).some((u) => u.itemId === ORGANIC) ? [ORGANIC] : [];
    }
  } catch {
    chainItems = null;
    rare.rareAlts = null;
    rare.rareMade = null;
  }
  try {
    if (p.layout === 'tower') {
      // 一塔一物：照 towerRun 出一遍（几毫秒到一百多毫秒，不用搜）；几份叠成一张（这张的台数、用电已经是整张的），叠不下要贴几张再乘上
      if (p.full !== '1' && !targets.every((t) => t.rate > 0)) return { error: '要几带需要是正数。', chainItems, supplied, ...rare };
      if (p.full === '1' && !targets.every((t) => stationsOk(t.rate))) return { error: '要几座需要是正整数。', chainItems, supplied, ...rare };
      if (targets.length > 1) return { error: TOWER_ONLY, chainItems, supplied, ...rare };
      const r = towerOf(targets[0].target, targets[0].rate, towerOptions(p, frac.recipes, targets[0].target));
      const k = r.sheets;
      const e = towerEnergy(r);
      return { machines: r.machines * k, byFactory: [{ name: r.factoryName, count: r.machines * k }], frac: true, seconds: 0, power: forecastPower(e.idle * k, e.work * k, e.sprayExtra * k), chainItems: [targets[0].target], supplied: r.inputs.map((x) => ITEMS.get(x.id)?.name), tower: { belts: r.belts, rate: r.outRate, stack: r.stack, sheets: k, full: r.full?.belts ?? null, stations: r.full ? r.copies : null, per: r.span ? 2 : 1 }, ...rare };
    }
    if (!targets.every((t) => t.rate > 0)) return { error: '每分钟产量需要是正数。', chainItems, supplied, ...rare };
    if (frac.on && frac.isGoal) {
      if (targets.length > 1) return { error: '重氢选了分馏塔阵列时，目标只能是重氢一种。', chainItems, supplied, ...rare };
      // 分馏塔阵列：照 fractionRun 生成一遍数塔（几毫秒）；一座站带不动时这张图要贴几份，塔数、用电都乘上
      // 退火排法：不在预告里退火，按稳态够数要几座塔、几台集装机和喷涂机估（annealedEstimate）
      const r = fractionEstimate(targets[0].rate, p);
      const k = r.plan.copies;
      const e = fracEnergy(r);
      const beacon = r.beaconHeight && p.beacon !== '0' ? beaconWatts(beaconAt({ x: 0, y: 0, height: r.beaconHeight }, {})) : 0;
      return { machines: r.fracs * k, byFactory: [{ name: '分馏塔', count: r.fracs * k }], frac: true, seconds: 0, power: forecastPower((e.idle + beacon) * k, (e.work + beacon) * k, e.sprayExtra * k), chainItems: [DEUTERIUM], supplied, copies: k, output: { total: r.plan.rate, unit: '/分' }, ...rare };
    }
    const LG = frac.ej.goal;
    if (LG) {
      // 发射阵列：照 launchRun 出一遍（不用搜）；一条带供不上时这张图要贴几份，台数、用电都乘上
      if (targets.length > 1) return { error: launchOnly(LG), chainItems, supplied, ...rare };
      const r = makeArray(LG, targets[0].rate, p);
      const k = r.copies;
      const n = LG.count(r);
      const e = launchEnergy(LG, r);
      const output = LG.unit ? null : { total: (r.avgMW ?? n * r.per) * k, unit: LG.mw ? 'MW' : '/分' };
      const use = useOf(r, LG);
      if (use && LG.id !== 2202) use.total *= k; // 无线输电塔只算站在一处能充到的

      return { machines: n * k, byFactory: [{ name: LG.name, count: n * k }], frac: true, seconds: 0, power: forecastPower(e.idle * k, e.work * k, e.sprayExtra * k), chainItems: [LG.id], supplied, use, output, copies: k, ...rare };
    }
    p = asCut(p, targets, frac);
    // 无带图按自己的槽位分机器和研究站，台数、用电和出图一致。
    const calc = p.layout === 'flat' ? flatCalc(p, targets, frac) : plannedCalc(lineInput(p, targets, frac), p);
    const by = new Map();
    for (const u of calc.units) by.set(u.factory, (by.get(u.factory) ?? 0) + (u.labs ?? u.count));
    const engine = hub.engineWant === 'rust' && (!hub.engineWasm || hub.engineGot?.module) ? 'rust' : 'js';
    const est = estimateSeconds(calc, effortOf(p), p, helperCount(), engine);
    const e = powerDemand(calc, { sorters: 0 }, { sorter: Number(p.sorter) });
    const machines = [...by.values()].reduce((n, x) => n + x, 0);
    const full = planetFull(p, machines);
    if (full) return { error: full, full: true, chainItems, supplied, ...rare };
    const will = wantsBig(p, targets, frac);
    const big = p.layout !== 'flat' && (will || machines >= ROUTE_MACHINES) ? bigForecast(p) : null;
    const upgrade = p.layout === 'flat' ? null : upgradeAhead(calc, p);
    return {
      machines,
      ...(calc.sorterHint ? { sorterHint: calc.sorterHint } : {}),
      ...(calc.sorterFit ? { sorterFit: calc.sorterFit } : {}),
      ...(upgrade ? { upgrade } : null),
      ...(p.layout === 'flat' ? null : extraOf(calc, p)),
      byFactory: [...by].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
      seconds: (est.search + est.finish) * est.segs * (engine === 'rust' ? flatTime(p) : 1), // 页面显示的「预计约 N 秒」
      skipSeconds: est.skipSeconds, // 不乘 RAMP_TIME 的预计（以前页面判「预计太久」用；12/10 起页面按台数判，只有测试看它）
      power: forecastPower(e.idle, e.work, e.sprayExtra),
      chainItems,
      supplied,
      graph: forecastGraph(calc),
      ...(big ? { big: { ...big, will: will && big.ok } } : null),
      ...(p.layout !== 'flat' && machines >= RESCUE_FROM && !bigReason(p) ? { rescue: true } : null), // 整条排太慢时能改成切块排（app.js 的 beltTimeout）
      ...rare,
    };
  } catch (e) {
    // partsFailed：按需下载的那块代码没下下来（parts-lazy.js），不是排不了；页面照「请重试」处理
    return { error: String(e.message).replace(/^一塔一物：/, ''), ...(e.partsFailed ? { partsFailed: true } : {}), chainItems, supplied, ...rare };
  }
}
/**
 * 预告带上的生产图（新版生成器开场的原理图、线路表用；旧页面不看）：每组工厂的字母（同出图，熔炉小写，groupLabels）、做什么、几台；
 * 每种物品从哪组来（'RAW' 是原料）、到哪几组去（'OUT' 是成品）、每分钟多少。有还不支持的工厂时给 null（规划那边照常报错）
 */
function forecastGraph(calc) {
  try {
    const g = buildGraph({ ...calc, flows: calc.flows.map(({ boost, ...f }) => f) }); // 写照配方要多少，不算为抢料多分的带宽（plan/supply.js 的 widen）
    const labels = groupLabels(g.groups);
    return {
      groups: g.groups.map((x) => ({ id: x.id, letter: labels.get(x.id) ?? x.letter, ...groupItem(x), kind: x.kind, factory: x.factory, factoryId: x.factoryId, count: x.count, levels: x.levels ?? 1, n: x.count * (x.levels ?? 1) - (x[TRIM] ?? 0) })),
      items: [...g.items.values()].map((f) => ({ itemId: f.itemId, real: f.real, name: f.name, byproduct: f.byproduct, from: f.producer, to: f.consumers.map((c) => ({ to: c.to, rate: c.rate })), rate: f.rate })),
    };
  } catch {
    return null;
  }
}
const forecastPower = (idle, work, sprayExtra) => ({ idle, work, sprayExtra, idleText: fmtWatts(idle), workText: fmtWatts(work), maxText: fmtWatts(work + sprayExtra) });
