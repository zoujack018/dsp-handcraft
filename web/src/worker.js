// 网页后台线程：计算 → 规划 → 出蓝图 → 独立检查。和命令行用的是同一套代码。
import { blueprintText, blueprintSize, spaceStats } from '../../src/metrics/space.js';
import { calculate } from '../../src/calc/calculator.js';
import { sprayPicks } from '../../src/calc/spray-ways.js';
import { calculateLine, spreadSorterLoad } from '../../src/plan/calculate.js';
import { fasterSorter, worthSpreading } from '../../src/plan/sorter-advice.js';
import { planLine, planLineAsync, planSteps, AGAIN_SEED, planMoreAsync, canPlanMore, keepResume } from '../../src/plan/index.js';
import { SORTER_SPEED } from '../../src/rules/sorter.js';
import { pileCapOf } from '../../src/plan/piling.js';
import { DEFAULTS as ROUTE_DEFAULTS } from '../../src/plan/route.js';
import { buildGraph } from '../../src/plan/graph.js';
import { preferCross } from '../../src/plan/height-search.js';
import { fitSplits } from '../../src/plan/splitfit.js';
import { MONITOR_W, beaconWatts, powerDemand, powerText, fmtWatts, generatorsFor, IDLE_W, SORTER_W, SORTER_IDLE_W, PILER_W, PILER_IDLE_W, COATER_W, COATER_IDLE_W, STATION_IDLE_W, STATION_CHARGE_W, STATION_CHARGE_W_PLS, stationChargeW, SPRAY_POWER } from '../../src/metrics/energy.js';
import { runTask } from '../../src/plan/tasks.js';
import { flowTasks, flowVerdict, shortGoals } from '../../src/plan/flow-check.js';
import { engineMode, setEngine, compileEngine, engineStats, countFallback, engineCounts } from '../../src/plan/rust-engine.js';
import { validate } from '../../src/plan/validate.js';
import { needsGroundLoop } from '../../src/fractionate/tech.js';
import { starterMachines, sprayOf, economyOf, recipeSprays } from './line-tech.js';
import { economyParts } from '../../src/emit/economy.js';
import { emitBlueprint } from '../../src/emit/blueprint.js';
import { takeCarveCheck } from '../../src/plan/carve.js';
import { stationSettings } from '../../src/rules/station.js';
import { RESTACK_FULL_TECH } from '../../src/rules/restack.js';
import { chainTiles } from '../../src/model/layout.js';
import { beltStats } from '../../src/plan/reroute.js';
import { checkBlueprint, checkAreas, crossPower, crossSeam } from '../../src/emit/check.js';
import { ITEMS, RAW_ITEM_IDS, BELT_IDS, PILE_SORTER_TECH, factory, recipeChoices, LAT_ZONE_KEYS, freeZone, crossBands, defaultRecipe, recipesProducing, addGameData, plannable, recipe as recipeOf, baseItem } from '../../src/gamedata.js';
import { renderModel, groupLabels } from './model.js';
import { previewBetter, previewShapeOk } from './autowatch.js';
import vanilla from '../../data/Vanilla.json' with { type: 'json' };
import { fromStr, toStr } from '../../src/vendor/codec/parser.js';
import { addBeaconTo, writeBeacon, replaceBeaconLine } from '../../src/codec/beacon.js';
import { drawMonitorIP, validIP } from './monitor-ip.js';
import { addMonitorsTo } from '../../src/codec/monitor.js';
import { monitorScale, checkMonitors } from '../../src/emit/monitor.js';
import { relabelBlueprint } from '../../src/codec/relabel.js';
import { beaconWords, lineOfCalc, partsOf, beaconCharge, monitorGoal } from './beacon.js';
import { RARE_ORES, mainOutput, withRare, minimalExternal } from './defaults.js'; // 珍奇默认、默认外部供应（考卷也用这一份）
import { WIND_MW, EJECTOR_WORK_MW as EJ_WORK_MW, EJECTOR_IDLE_MW as EJ_IDLE_MW, SILO_WORK_MW, SILO_IDLE_MW, RECEIVER_WORK_MW, RECEIVER_IDLE_MW, EXCHANGER_MW_PER as EXCHANGER_MW, EXCHANGER_PER_MIN, POLE_WORK_MW, POLE_IDLE_MW, SPRAY as LAUNCH_SPRAY, TURRETS as TURRET_DATA, GENS as FUEL_GENS, FUELS } from '../../src/launch/specs.js';
import { arrayZone, reachDeg } from '../../src/launch/latitude.js';
import { part, setPartsBase, prefetchParts } from './parts.js';
// 消耗页阵列、分馏塔阵列、一塔一物、无带这四块代码（parts.js）：下面这些同名函数第一次调用时才取那一块（网站上第一次取要下载）
const lazy = (name) => new Proxy({}, { get: (_, k) => (...a) => part(name)[k](...a) });
const { ejectorArray, ejectorModel, siloArray, siloModel, checkLaunchArray, receiverArray, receiverModel, checkReceiverArray, checkExchangerArray, solarRing, solarModel, checkSolarRing, windArray, windModel, checkWindArray, fuelArray, fuelModel, checkFuelArray, gridArray, gridModel, checkGridArray, turretArray, turretModel, checkTurretArray, collectorRing, collectorModel, checkCollectorRing, exchangerArray, exchangerModel } = lazy('launch');
const { fractionatorArray, checkArray, arrayModel, annealedFit, annealedEstimate, coverFar, dropPower, restackArray } = lazy('fractionate');
const { oneTower, fullStations } = lazy('tower');
const { beltlessBlueprint, dsqInput } = lazy('beltless');

// 重氢的「分馏塔阵列」：不是普通配方（分馏塔不接分拣器、带子从塔里穿过），选了它就单独生成一张分馏阵列蓝图
const DEUTERIUM = 1121;
const ORGANIC = 1117; // 有机晶体：有矿脉，左栏和珍奇矿一起列
const FRAC_RECIPE = 115;
const FRAC_CHOICE = { id: FRAC_RECIPE, name: '重氢分馏（分馏塔阵列）', line: '氢 → 重氢，分馏塔阵列，单独一张蓝图' };
// 发射阵列（消耗页）：目标是电磁轨道弹射器（垂直发射井、射线接收站）、选了这道「配方」时，每分钟产量当每分钟弹射的太阳帆（发射的小型运载火箭、
// 收的临界光子），单独出一张弹射器阵列（发射井阵列、射线接收站阵列，src/launch）。配方编号不是游戏里的，只在这里和页面上用。
// item 每分钟产量说的那种物品；feed 从外面来的原料、feedRate 每分钟要多少（弹射器、发射井就是 item 本身，射线接收站是引力透镜：
// 每台 10 分钟一个，透镜喷了增产剂光子更多、透镜不多用）；make 出阵列，count 数台数，sorters 数分拣器，
// check 独立检查；foot 每台在地上占几格（空间利用率）、half 占地往外几格（地面格子）。
// 太阳能环、能量枢纽阵列每分钟产量当要多少 MW（mw）：太阳能环按整排算；太阳能环没有原料、没有物流站（feed 为 null）
const SAIL = 1501;
const ROCKET = 1503;
const PHOTON = 1208;
const LENS = 1209;
const LAUNCHERS = {
  2311: { id: 2311, recipe: 9311, item: SAIL, feed: SAIL, feedRate: (rate) => rate, name: '电磁轨道弹射器', array: '弹射器阵列', line: '每分钟弹射的太阳帆，单独一张蓝图', make: ejectorArray, model: ejectorModel, count: (r) => r.ejectors, sorters: (r) => r.ejectors, check: checkLaunchArray, workMW: EJ_WORK_MW, idleMW: EJ_IDLE_MW, engine: 'ejector', foot: 25, half: 2 },
  2312: { id: 2312, recipe: 9312, item: ROCKET, feed: ROCKET, feedRate: (rate) => rate, name: '垂直发射井', array: '发射井阵列', line: '每分钟发射的小型运载火箭，单独一张蓝图', make: siloArray, model: siloModel, count: (r) => r.silos, sorters: (r) => r.silos, check: checkLaunchArray, workMW: SILO_WORK_MW, idleMW: SILO_IDLE_MW, engine: 'silo', foot: 108, half: 5 },
  2205: { id: 2205, recipe: 9314, item: 2205, feed: null, feedRate: () => 0, mw: true, name: '太阳能板', array: '太阳能环', line: '要多少 MW（一圈平均）', make: (rate, o) => {
      if (o.grid) return gridArray(2205, { grid: o.grid, zone: o.zone, lumino: o.lumino, early: o.early }); // 填了每排几块 × 几排：一块方的，不绕圈
      if (o.zone.key !== 'equator') throw new Error('太阳能环先只做了绕赤道一圈：「建设纬度」选赤道。');
      return solarRing(rate, { lumino: o.lumino, section: o.early });
    }, model: (r) => (r.use ? gridModel(r) : solarModel(r)), count: (r) => r.units ?? r.panels, sorters: () => 0, check: (str, opt) => (opt?.r?.use ? checkGridArray(str, { kind: 2205, narrow: opt.narrow }) : checkSolarRing(str, opt?.r)), workMW: 0, idleMW: 0, engine: 'solar', foot: 7.8, half: 1 },
  // 风电阵列（src/launch/wind.js）：没有原料，要多少 MW；按左栏「风能」（星球的风能利用率）算台数
  2203: { id: 2203, recipe: 9324, item: 2203, feed: null, feedRate: () => 0, mw: true, name: '风力涡轮机', array: '风电阵列', line: '要多少 MW，单独一张蓝图', make: (rate, o) => windArray(rate, { zone: o.zone, wind: o.wind, early: o.early, maxAspect: o.maxAspect, grid: o.grid }), model: windModel, count: (r) => r.units, sorters: () => 0, check: (str, opt) => checkWindArray(str, opt), workMW: 0, idleMW: 0, engine: 'wind', foot: 6.1, half: 1 },
  2209: { id: 2209, recipe: 9315, item: 2209, feed: 2207, feedRate: (rate) => (rate / EXCHANGER_MW) * EXCHANGER_PER_MIN, mw: true, name: '能量枢纽', array: '能量枢纽阵列', line: '要多少 MW（放电），单独一张蓝图', make: exchangerArray, model: exchangerModel, count: (r) => r.units, sorters: () => 0, check: checkExchangerArray, workMW: 0, idleMW: 0, engine: 'exchanger', foot: 38.5, half: 3 },
  2208: { id: 2208, recipe: 9313, item: PHOTON, feed: LENS, feedRate: (rate, speed) => rate / (120 * speed), name: '射线接收站', array: '射线接收站阵列', line: '每分钟收的临界光子，单独一张蓝图', make: receiverArray, model: receiverModel, count: (r) => r.receivers, sorters: () => 0, check: checkReceiverArray, workMW: RECEIVER_WORK_MW, idleMW: RECEIVER_IDLE_MW, engine: 'receiver', foot: 56, half: 3 },
};
/** 要几台的阵列：目标框是台数（unit），填了排法照排法 */
const countOf = (rate) => Math.max(1, Math.round(Number(rate) || 1));
// 密排阵列（src/launch/grid.js）：蓄电器（储电）、无线输电塔（给机甲充电）、矩阵研究站（贴下去压平地面出沙土，不喂料不用电）；没有带子、物流站
for (const [id, recipe, array, line, foot, half, workMW, idleMW] of [
  [2206, 9325, '蓄电器阵列', '要几台，单独一张蓝图，储电', 5.7, 1, 0, 0],
  [2202, 9326, '无线输电塔阵列', '要几台，单独一张蓝图，给机甲充电', 0.64, 0, POLE_WORK_MW, POLE_IDLE_MW],
  [2901, 9328, '研究站阵列', '要几台，单独一张蓝图，拆了重贴出沙土', 19.9, 2, 0, 0],
]) {
  LAUNCHERS[id] = {
    id, recipe, item: id, feed: null, feedRate: () => 0, unit: '台', name: ITEMS.get(id).name, array, line,
    make: (rate, o) => gridArray(id, { count: o.grid ? null : countOf(rate), grid: o.grid, zone: o.zone, maxAspect: o.maxAspect }),
    model: gridModel, count: (r) => r.units, sorters: () => 0,
    check: (str, opt) => checkGridArray(str, { kind: id, narrow: opt?.narrow }), workMW, idleMW, engine: 'grid', foot, half,
  };
}
// 轨道采集器（src/launch/collector.js）：气态巨星赤道一整圈，填几台（最多 40），不用电、没有带子
LAUNCHERS[2105] = {
  id: 2105, recipe: 9327, item: 2105, feed: null, feedRate: () => 0, unit: '台', name: '轨道采集器', array: '轨道采集器一圈', line: '要几台，气态巨星赤道一整圈',
  make: (rate) => collectorRing({ count: countOf(rate) }), model: collectorModel, count: (r) => r.units, sorters: () => 0,
  check: (str) => checkCollectorRing(str), workMW: 0, idleMW: 0, engine: 'collector', foot: 42, half: 3,
};
// 炮阵（src/launch/turret.js）：物流站出一条弹药带蛇形走，炮骑在带上自己取（游戏里分拣器放不进炮）；激光塔只吃电。
// 弹药同燃料发电阵列的燃料：每种一个配方 ID，第一个是默认，左栏那一格写「弹药」
const AMMO_RECIPES = { 3001: { 9330: 1601, 9331: 1602, 9332: 1603 }, 3003: { 9333: 1604, 9334: 1605, 9335: 1606 }, 3004: { 9336: 1607, 9337: 1608 }, 3005: { 9338: 1609, 9339: 1610, 9340: 1611 } };
for (const T of Object.values(TURRET_DATA)) {
  const ammo = AMMO_RECIPES[T.id];
  LAUNCHERS[T.id] = {
    id: T.id, recipe: ammo ? Number(Object.keys(ammo)[0]) : 9329, ...(ammo ? { fuels: ammo } : {}), item: T.id, feed: null, feedRate: () => 0, unit: '座', name: T.name, array: `${T.name}阵列`, line: '要几座，单独一张蓝图',
    make: (rate, o) => turretArray({ ...o, turret: T.id, ammo: o.fuel, count: o.grid ? null : countOf(rate), grid: o.grid }),
    model: turretModel, count: (r) => r.units, sorters: () => 0,
    check: (str, opt) => checkTurretArray(str, opt), workMW: T.workMW, idleMW: T.idleMW, engine: 'turret', foot: 4 * Math.max(...T.boxes.map((b) => b.hx * b.hy)), half: 2,
  };
}
/**
 * 燃料发电阵列（src/launch/fuel.js）：火力发电厂、微型聚变发电站、人造恒星，每种燃料一个配方 ID（计算器同一套，calc.js 的 LAUNCHES），
 * 第一个是默认；fuels：配方 ID → 燃料物品 ID。左栏「燃料」改的就是这个配方
 */
const FUEL_RECIPES = { 2204: { 9316: 1006, 9317: 1109, 9318: 1114, 9319: 1120, 9320: 1801 }, 2211: { 9321: 1802 }, 2210: { 9322: 1803, 9323: 1804 } };
/** 页面选的燃料（物品 ID）：配方 ID 对不上的用那种建筑的第一种 */
const fuelPick = (id, p) => {
  const list = FUEL_RECIPES[id] ?? AMMO_RECIPES[id]; // 炮阵的弹药同一套
  return list?.[Number(p?.recipes?.[id])] ?? (list ? Number(Object.values(list)[0]) : null);
};
for (const [id, fuels] of Object.entries(FUEL_RECIPES).map(([k, v]) => [Number(k), v])) {
  const G = FUEL_GENS[id];
  LAUNCHERS[id] = {
    id, recipe: Number(Object.keys(fuels)[0]), fuels, item: id, feed: null, feedRate: () => 0, mw: true, name: G.name, array: `${G.name}阵列`, line: '要多少 MW（满负荷），单独一张蓝图',
    make: (rate, o) => fuelArray(rate, { ...o, gen: id }), model: fuelModel, count: (r) => r.units,
    sorters: (r) => r.sorters, check: checkFuelArray, workMW: 0, idleMW: 0, engine: 'fuel', foot: G.geo === 'star' ? 46.8 : 21.5, half: 3,
  };
}
/** 这个配方 ID 是不是开着 L 这种阵列（燃料发电阵列每种燃料一个） */
const launchOn = (L, rid) => Number(rid) === L.recipe || (!!L.fuels && L.fuels[Number(rid)] != null);
const LAUNCH_BY_RECIPE = new Map(Object.values(LAUNCHERS).flatMap((L) => (L.fuels ? Object.keys(L.fuels).map((rid) => [Number(rid), L]) : [[L.recipe, L]])));
/** 外部供应弹窗里的新配方卡：燃料发电阵列每种燃料一张 */
const launchChoices = (L) => (L.fuels ? Object.entries(L.fuels).map(([rid, f]) => ({ id: Number(rid), name: `${L.array}（${FUELS[f]?.name ?? ITEMS.get(f).name}）`, line: L.line })) : [{ id: L.recipe, name: L.array, line: L.line }]);
// 整套按实际落图台数算。带速低会拆成几份相同的图，向上取整后可能比目标多供几台。
function makeArray(L, rate, p) {
  const o = { ...launchOptions(p), fuel: L.fuels ? fuelPick(L.id, p) : null };
  // 顶栏没有批量建造档位。普通带外接按最早能用的蓝图算，建筑数包括带子和分拣器（游戏规则 64）。
  o.early = !o.station && o.belt === 1;
  if (!o.early) return L.make(rate, o);
  const limit = 150;
  const fits = (r) => r.bp.buildings.length <= limit;
  const split = (r, k) => {
    r.copies *= k;
    r.notes.unshift(`要贴 ${r.copies} 张`);
    return r;
  };
  if (o.grid && ['wind', 'solar', 'grid', 'turret'].includes(L.engine)) {
    // 手填行列只取整除的子块，拼完仍是原来的总数。先试面积最大的，避免给大阵列先建一张用不了的图。
    const { cols, rows } = o.grid;
    const blocks = [];
    for (let x = 1; x <= Math.min(cols, limit); x++) if (cols % x === 0)
      for (let y = 1; y <= Math.min(rows, limit / x); y++) if (rows % y === 0) blocks.push({ cols: x, rows: y });
    blocks.sort((a, b) => b.cols * b.rows - a.cols * a.rows);
    for (const grid of blocks) {
      const r = L.make(rate, { ...o, grid });
      if (fits(r) && r.copies === 1) {
        const k = cols * rows / (grid.cols * grid.rows);
        return k > 1 ? split(r, k) : r;
      }
    }
  } else {
    // 风能很低时可能要几万台。能直接算台数的，先拆再排，避免列出所有排数和坐标。
    const per = L.engine === 'wind' ? WIND_MW * o.wind : L.unit ? 1 : null;
    const count = L.engine === 'wind' ? Math.ceil(rate / per - 1e-9) : L.unit && L.engine !== 'collector' ? countOf(rate) : 0;
    const r = count > limit ? null : L.make(rate, o);
    if (r && fits(r)) return r;
    const need = r?.need ?? count;
    // 每种机器的带长和电塔数不同。按实图缩短，台数不变的份数跳过。
    let k = Math.max((r?.copies ?? 0) + 1, Math.ceil(need / limit));
    while (k <= need) {
      const n = Math.ceil(need / k);
      const short = L.make(n * (per ?? r.per), o);
      if (fits(short) && short.copies === 1) return split(short, k);
      if (n <= 1) break;
      k = Math.ceil(need / (n - 1));
    }
  }
  throw new Error('请升级批量建造。');
}
function launchFeed(L, r) {
  if (r.feedId) return { id: r.feedId, rate: r.feedPerMin };
  return L.feed ? { id: L.feed, rate: L.feedRate(L.count(r) * r.per, LAUNCH_SPRAY[r.spray].speed) } : null;
}
// 原矿的默认「配方」是开采（从外面来）；有配方能做的（硅石用石矿炼）才在弹窗底部列出来开关
const MINED = { id: null, name: '开采', line: '开采', inputs: [] };
/**
 * 选了分馏：从配方里拿掉（计算器不认分馏塔），重氢不是目标时当外部供应。
 * 目标不当外部供应：页面记着以前的产线设过的外部供应，这一种又被选成目标时照常在产线里做（同 catalog）
 */
function splitFraction(targets, raw0, recipes0, rare = null) {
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

/** 页面参数里的珍奇默认：rare 开着时 { off: 玩家关掉的物品 ID }；'gas'（量产计算器带过来的方案）只把氢、重氢改成外部供应；关着（以前存过设置的）为 null */
const rareOf = (p) => (p.rare ? { off: Array.isArray(p.rareOff) ? p.rareOff : [], gasOnly: p.rare === 'gas' } : null);
/**
 * 页面参数（app.js 的 buildParams）→ 目标（编号、产量都转成数；老的单目标写法 target、rate 也认）和 splitFraction 的结果。
 * chain、forecast、run、fullRate、无带蓝图共用；targets 给了就用给的（fullRate 只按第一个目标、产量 1 算）
 */
function goalsOf(p, targets = (p.targets || [{ target: p.target, rate: p.rate }]).map((t) => ({ target: Number(t.target), rate: Number(t.rate) }))) {
  return { targets, frac: splitFraction(targets, (p.raw || []).filter(Boolean), p.recipes || {}, rareOf(p)) };
}
const rareDefaults = (targets, raw, recipes, rare) => (rare ? withRare(targets, raw, recipes, rare.off, rare.gasOnly) : { raw, recipes, auto: [], autoExt: [] });

// 搜索力度分档（quick 快、normal 标准、fine 细，细档也叫美观档）：空间利用率达到 targetSpace 就停，没达到就把面积的权重加倍再搜，最多 retries 轮。
// 没达标（不可行或利用率不到这一档）就换种子接着搜，直到达标或到 untilTarget.maxMs；这个上限只防极端的长尾，按大约 95% 的人碰不到来定，
// 到点还没达标就交出搜到的最好那张，页面照常显示，状态栏说明没到这一档。细档不设时间上限，一百多台工厂的产线要几分钟。
// 快档每轮 3000 步（每轮步数是最管用的旋钮）；每轮上限 20 秒，不然引力矩阵 30 这样的线一轮会被截掉
// 细档的 groundTax：高架落地加变层税，一段高架少在层之间来回变（src/plan/ground.js）
// core：用哪个内核（src/plan/index.js 的 planCore；routeOptions.core 写明的为准），不写是主干内核。三档都 'auto'（快档 4.2.0 起）：先排版内核，
// 搜完几段换主干内核、从排版内核最好那张热启动，由下面的 RELAY 定（没开接力的按 autoSegments）。
// 细档 autoSegments 4：排版内核搜满 4 段还不可行才换（大线常在第 3、4 段才排出）
// 三档都不开 fresh（整次没达标、卡住停的换种子从头再排，src/plan/index.js 的 planFresh）：没达标的线排一整次就交；
// holdHoles 2：估的站位让供电（src/plan/route.js 的 holdHoles，只在细档开）
// 细档 aspectTarget 1.78：排版内核的行宽瞄着横的 16:9（src/plan/index.js 的 planFrame；设了宽、长上限时不瞄，长宽比上限比它小时按上限）；
// 不瞄时大线上排版内核会挑 3 行、400 来格宽的长条，到后处理又排不成
// FEASIBLE_FIRST（三档都开）：换主干内核后每轮都从排版内核那张接着排（warmAll）、接不上站时不马上退回站列（sideFallback）、
// 没设尺寸上限时比 4:1 还细长算不可行（lankyHard；长边不超过 64 格的小图不算），见 src/plan/index.js 的 planFrame、docs/layout-model.md
const FEASIBLE_FIRST = { warmAll: true, sideFallback: false, lankyHard: true };
// 4.2.0 起：接站寻路换启发值（attachHeur，三档）；大搜按骨架上还剩几条硬罚交给小搜（handoffLeft）、交 3 张骨架（skeletons），
// 标准档、快档大搜每轮 2000 步，美观档 3000 步（bigIters）；快档也先大搜再小搜（core 'auto'）。见 src/plan/index.js 的 planFrame、planCore
// 接力（relay，各项见 src/plan/index.js 的 planCore）：大搜搜一段就交（不能用的 give、能用但没达标的 after），小搜每段从最好那张接着退火，段段都短
const RELAY = { push: 2, after: 1, give: 1, first: 0.5, hard: 0.5, long: 4, steps: 0.25, wait: 8, lanes: 2 };
// 跨线的块要排得下另一块留的宽度，小搜一上来就缩步数会把两块都排大：第一段照整段搜，后面的段搜一半（单区只搜四分之一）
const CROSS_RELAY = { push: 2, after: 1, give: 1, hard: 0.5, long: 4, steps: 0.5, lanes: 2 };
const HANDOFF = { handoffLeft: true, skeletons: 3, relay: RELAY };
// 步数逐段翻倍（iterRamp，src/plan/index.js 的 searchOpts）：三档都不开；开关在规划器里、默认关。哪一档在这里写上 iterRamp，预计用时跟着乘 RAMP_TIME（estimateSeconds）
const EFFORT = {
  quick: { iterations: 3000, restarts: 2, timeLimit: 20000, targetSpace: 0.5, retries: 1, untilTarget: { maxMs: 15 * 60000 }, core: 'auto', ...FEASIBLE_FIRST, ...HANDOFF, bigIters: 2000, attachHeur: true },
  normal: { iterations: 3000, restarts: 4, timeLimit: 30000, targetSpace: 0.66, retries: 2, untilTarget: { maxMs: 60 * 60000 }, powerHoles: true, core: 'auto', ...FEASIBLE_FIRST, ...HANDOFF, bigIters: 2000, attachHeur: true },
  fine: { iterations: 8000, restarts: 6, timeLimit: null, targetSpace: 0.8, retries: 4, untilTarget: { maxMs: 200 * 60000 }, powerHoles: true, groundTax: true, core: 'auto', autoSegments: 4, aspectTarget: 1.78, holdHoles: 2, ...FEASIBLE_FIRST, ...HANDOFF, bigIters: 3000, attachHeur: true },
};
/** 赤道的标准档：大搜每轮 1000 步，用时少约两成、除带利用率差不多。高纬度不减：图会变大，跨线还容易多重排几轮 */
const NORMAL_EQUATOR = { ...EFFORT.normal, bigIters: 1000 };
const effortOf = (p) => (EFFORT[p.effort || 'normal'] === EFFORT.normal && beltZoneOf(p) !== 'high' ? NORMAL_EQUATOR : EFFORT[p.effort || 'normal']);

/** 4.2.0 起档位上加的搜索开关：测速那份活不带（同 FEASIBLE_FIRST） */
const SEARCH_420 = ['handoffLeft', 'skeletons', 'bigIters', 'attachHeur', 'relay'];

// 别的网页带来的物品和配方（嵌在量产量化计算器里时，那边新出的物品随方案带过来，见 web/src/handoff.js 的 defs）。
// 帮手线程各有一份游戏数据，开的时候也发一份过去（makePool）
let defs = null;
const extraItems = []; // 加进来的物品，物品陈列里接在「物品」页最后一行后面
function takeDefs(d) {
  defs = d;
  extraItems.push(...addGameData(d).items);
}
/** 木材、植物燃料：只能手采，物品陈列里不放，也没有图标（配方里用到时照常认名字，画线条图形） */
const HAND_GATHERED = new Set([1030, 1031]);
const LAST_ROW = Math.max(...vanilla.items.filter((x) => Math.floor(x.GridIndex / 1000) === 1).map((x) => Math.floor((x.GridIndex % 1000) / 100)));

/**
 * 物品陈列：按游戏里的格位（GridIndex = 页×1000 + 行×100 + 列）列出全部物品，并标出状态：
 *   raw        原矿，始终从边缘供应
 *   ok         只用熔炉/制造台就能做（考虑已选的外部供应）
 *   partial    产线里有原油精炼厂等暂不支持的工厂，选中后会建议把它们设为外部供应
 *   self       它本身就要用原油精炼厂等暂不支持的工厂，不能作为目标
 *   none       没有单产物的常规配方（比如只能由精炼副产得到），只能当外部供应
 */
function catalog(raw = []) {
  const out = [];
  for (const it of ITEMS.values()) {
    const k = extraItems.indexOf(it.id);
    const gi = k >= 0 ? 1000 : vanilla.items.find((x) => x.ID === it.id)?.GridIndex ?? -1;
    if (gi < 1000) continue;
    let status;
    if (RAW_ITEM_IDS.has(it.id)) status = 'raw';
    else {
      if (!defaultRecipe(it.id)) status = 'none';
      else {
        try {
          const calc = calculate({ target: it.id, rate: 60, raw: raw.filter((n) => n !== it.name) });
          const self = calc.units.find((u) => u.itemId === it.id);
          status = self && !plannable(self.recipeId, self.factoryId) ? 'self' : calc.units.every((u) => plannable(u.recipeId, u.factoryId)) ? 'ok' : 'partial';
        } catch {
          status = 'partial';
        }
      }
    }
    out.push({
      id: it.id,
      name: it.name,
      page: Math.floor(gi / 1000),
      row: k >= 0 ? LAST_ROW + 1 + Math.floor(k / 14) : Math.floor((gi % 1000) / 100),
      col: k >= 0 ? 1 + (k % 14) : gi % 100,
      type: it.type,
      icon: HAND_GATHERED.has(it.id) ? '' : vanilla.items.find((x) => x.ID === it.id)?.IconName ?? '',
      status,
      ...(HAND_GATHERED.has(it.id) && { hidden: true }),
    });
  }
  return out;
}


/** 配方写成一行：可燃冰×2 → 石墨烯×2 + 氢×1 */
const recipeLine = (r) => `${r.inputs.map((x) => `${ITEMS.get(x.id).name}×${x.count}`).join(' + ')} → ${r.outputs.map((x) => `${ITEMS.get(x.id).name}×${x.count}`).join(' + ')}`;

/**
 * 计算结果的配方组，外加「和主产物同一组工厂出、也供产线的」那几种（calculator.js 的 unit.shared：石墨烯、氢都选了石墨烯（高效）时只开一组）
 * 各当一种物品：编号、名字换成它的，outputRate 是这组出它多少，coOf 是主产物。弹窗里它们照常画卡、连到用它的物品
 */
const withShared = (calc) =>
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
function chain(p) {
  const { targets, frac } = goalsOf(p);
  const raw = frac.raw;
  const recipes = frac.recipes;
  // 弹窗也显示叠数和层数。有带产线和预告共用设备、喷涂、分拣器和拆带凑整，其他模式沿用原来的依赖图。
  const line = p.layout === 'line';
  const input = line ? lineInput(p, targets, frac) : { targets, raw, recipes, lab: Number(p.lab || 2901), labStack: Number(p.labstack || 15) };
  const full = calculateLine({ ...input, raw: [] });
  const cur = line ? plannedCalc(input, p) : calculate(input);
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
    const f = factory(u.factoryId);
    const now = curUnits.get(u.itemId);
    const external = raw.includes(u.item) && curRaw.has(u.itemId); // 设成外部供应、现在还有人用
    return {
      id: u.itemId,
      name: u.item,
      type: ITEMS.get(u.itemId).type,
      depth: goalIds.has(u.itemId) ? 0 : depth.get(u.itemId) ?? 1,
      factory: f.name,
      supported: plannable(u.recipeId, u.factoryId),
      count: now ? now.count : u.count,
      levels: (now ?? u).levels ?? null, // 研究站：count 是叠数，每叠几层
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
    suggested: minimalExternal(targets, raw, recipes).filter((n) => !frac.autoExt.includes(n)), // 珍奇默认改成外部供应的不算建议（页面不用再加）
    autoExt: frac.autoExt, // 珍奇默认改成外部供应的（有机晶体），弹窗里它的卡照样能点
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
function altRecipes({ full, cur, raw, recipes, frac, LG, special }) {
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


/** 按多排的量（p.spare，见 yieldGuard）出的蓝图：成品带尾的标签改回玩家要的数，原料的照备料写 */
function askedLabels(str, calc, p) {
  if (!(p.spare > 1)) return str;
  const bp = fromStr(str);
  const isBelt = (b) => b?.itemId >= 2001 && b.itemId <= 2003;
  const byIndex = new Map(bp.buildings.map((b) => [b.index, b]));
  const goals = new Set(calc.targets.map((t) => t.itemId));
  for (const b of bp.buildings) if (isBelt(b) && goals.has(b.parameters?.iconId) && !isBelt(byIndex.get(b.outputObjIdx))) b.parameters.count = Math.round(b.parameters.count / p.spare);
  return toStr(bp);
}

/** 原料入口与成品出口，告诉玩家从哪接。spare：这张按要的量的几倍排的（成品写要的数，副产物照实际出的写，同带尾的标签） */
function ports(graph, L, calc, spare = 1) {
  const goals = new Set(calc.targets.map((t) => t.itemId));
  return L.ports.map((p) => {
    const left = p.x < L.width / 2;
    const at = p.y + (L.origin?.y ?? 0); // 「第几行」按蓝图里的坐标说，外沿加地后要平移
    return {
      kind: p.kind,
      item: graph.items.get(p.itemId)?.name ?? ITEMS.get(p.itemId)?.name ?? String(p.itemId),
      rate: p.kind === 'out' && goals.has(p.itemId) ? p.rate / spare : p.rate,
      // 竖排的蓝图整张顺时针转了 90°：原来的左边成了上边、右边成了下边，第几行成了第几列
      side: L.rotated ? (left ? '上' : '下') : left ? '左' : '右',
      unit: L.rotated ? '列' : '行',
      x: p.x,
      y: at,
    };
  });
}
/** 布局坐标（含外沿平移）→ 蓝图坐标：竖排时整张顺时针转了 90° */
const toBlueprint = (L, x, y) => (L.rotated ? { x: y, y: L.width - 1 - x } : { x, y });

// ---------- 多线程 ----------
// 这个线程是总调度；页面把打包好的脚本源码发过来（init），这里再开 threads 个帮手线程（同一份脚本），
// 搜索的各轮退火、各个候选的后处理分给它们并行。浏览器不让后台线程再开线程时，退回单线程。
let helperUrl = null;
let threads = 1;
let beaconPack = null; // 全息信标上外语的字和物品名：页面 init 时给（那种语言的语言包的 beacon），中文是 null
let pool = null; // null 未建，false 不可用
// 搜索的 Rust 引擎（src/plan/engine.js 的开关）：页面左栏「Rust 加速」（app.js），init 带开页时要哪份和 wasm 的地址，之后每次改了发 useEngine。
// 要 Rust 时这个线程取 wasm、编好一次（engineLoad：打开的那一下就取；开页时已经开着的等页面空下来（prefetch）或第一次生成时取），
// 取不到、编不成回页面 engineFail（左栏关掉、灰掉、写一行原因）。
// 换引擎只在开排一份之前（run、improve 里的 engineApply）：正在排的那份照旧用原来的。换时这个线程自己换，再发给每个开着的帮手线程
// （WebAssembly.Module 能结构化克隆）；帮手线程按收到的先后处理消息，所以下一份活之前就换好了，后开的帮手线程开线程时交过去（makePool 的 spawn）。
// 开排时 wasm 还没下载、编好的不等它：这一份照 JS 排（记成退回「loading」），编好以后的下一份才交给 Rust。
// 用的人很多在网慢的地方，wasm 压缩后也有约 600 KB，刚打开就点「生成蓝图」不能比关着 Rust 慢。
// Node 里（命令行、考卷；在 Node 里加载这个文件跑的测时间、网页口径考卷，init 不给 wasm 的地址）只换开关、不发模块：
// 各线程照旧看环境变量 DSP_ENGINE（没有就是 engine.js 的默认），自己读 wasm 文件（rust-engine.js 的 nodeBytes）
let engineWant = engineMode(); // 页面要哪份：'js' | 'rust'
let engineWasm = null; // wasm 的地址（init 给；Node 里没有）
let engineReady = null; // 取、编 wasm 的 Promise（只做一次）：resolve 成 { module } 或 { error }
let engineGot = null; // engineReady 落定以后的 { module } 或 { error }；还在下载、编译时是 null
let engineMsg = null; // 帮手线程该用的 { type: 'engine', mode, module | error }：engineApply 定，开新的帮手线程时交过去
function engineInit(msg) {
  engineWasm = msg.engineWasm || null;
  if (msg.engine === 'rust' || msg.engine === 'js') engineWant = msg.engine;
}
/**
 * 取 wasm、编好（只做一次）；进展告诉页面：开始取时 engineState loading、编好了 engineState ready（左栏那项下面写「加载中…」、写完收起），
 * 取不到、编不成 engineFail。没给地址（Node）时是 null
 */
function engineLoad() {
  if (!engineWasm) return null;
  if (!engineReady) {
    engineReady = compileEngine(engineWasm).then(
      (module) => {
        engineGot = { module };
        self.postMessage({ type: 'engineState', state: 'ready' });
        return engineGot;
      },
      (e) => {
        console.warn(`[dsp-handcraft] Rust 引擎的 wasm 取不到或编不成，搜索照旧用 JS：${e.message}`);
        self.postMessage({ type: 'engineFail', error: e.message });
        return (engineGot = { error: e.message });
      },
    );
    self.postMessage({ type: 'engineState', state: 'loading' });
  }
  return engineReady;
}
/** wasm 到哪一步了（engineStats 带给页面看）：null 没给地址（Node），'idle' 还没去取，'loading'、'ready'、'failed' */
const wasmState = () => (!engineWasm ? null : engineGot ? (engineGot.module ? 'ready' : 'failed') : engineReady ? 'loading' : 'idle');
/**
 * 开排之前（run、improve）：照页面要的换这个线程和帮手线程的引擎。不等 wasm：要 Rust 时 wasm 还在下载、编译（没去取的这时去取），
 * 这一份照 JS 排、记一次退回「loading」，编好以后的下一份再换成 Rust。
 * wasm 取不到时开关照样开着、模块换成那个错：每份活都记成退回 JS（engineStats 看得到，不悄悄退），页面收到 engineFail 后改回 JS
 */
function engineApply() {
  const loads = engineWant === 'rust' && !!engineLoad(); // 网页里要 Rust（Node 里没有 wasm 地址，只换开关）
  const got = loads ? engineGot : null;
  if (loads && !got) countFallback('loading', 'wasm 还在下载、编译：这一次照 JS 排，编好以后的下一次交给 Rust');
  const msg = loads && !got ? { type: 'engine', mode: 'js' } : !got ? { type: 'engine', mode: engineWant } : got.module ? { type: 'engine', mode: 'rust', module: got.module } : { type: 'engine', mode: 'rust', error: got.error };
  if (engineMsg && engineMsg.mode === msg.mode && !engineMsg.error === !msg.error) return;
  engineMsg = msg;
  takeEngine(msg); // 这个线程自己（单线程回退时的搜索）
  if (pool) pool.post(msg); // 开着的帮手线程
}
let engineHave = false; // 这个线程拿到过编好的模块：之后只换开关（再换模块会扔掉实例，下一份活要重新实例化）
/** 这个线程照 { mode, module | error } 换引擎（后台线程的 engineApply、帮手线程收到 engine 时） */
function takeEngine(msg) {
  if (engineHave || (!msg.module && !msg.error)) return setEngine(msg.mode);
  engineHave = !!msg.module;
  setEngine(msg.mode, msg.module ?? new Error(msg.error));
}
/** 两次 engineCounts 之间：在 Rust 里跑完的活数、各原因退回的次数（都是 0 时回 null） */
function countsDelta(a, b) {
  const rust = b.tasks - a.tasks;
  const fb = {};
  for (const [k, v] of Object.entries(b.reasons)) if (v > (a.reasons[k] ?? 0)) fb[k] = v - (a.reasons[k] ?? 0);
  return rust > 0 || Object.keys(fb).length ? { rust, fb } : null;
}
// 这一次排图（生成、继续优化）用的是哪份引擎（报给我们自己服务器的 ok 事件带上，app.js 的 reportOk）：开排时记下这个线程的账，
// 派给帮手线程的活记着是哪一次的（makePool 的 run），帮手线程回话时带上那份活前后的差（onmessage 的 task 分支）。交了图以后才回的不算
let planAcc = null;
function engineAccStart() {
  const a = { main: engineCounts(), rust: 0, fb: {} };
  a.add = (e) => {
    if (!e) return;
    a.rust += e.rust;
    for (const [k, v] of Object.entries(e.fb)) a.fb[k] = (a.fb[k] ?? 0) + v;
  };
  planAcc = a;
  return a;
}
/** { engine: 'rust' 都在 Rust 里 / 'js' 没有一份在 Rust 里（关着、没编好、全退回、这一次没有搜索） / 'mixed', fallbacks: { 原因: 次数 } } */
function engineAccEnd(a) {
  a.add(countsDelta(a.main, engineCounts()));
  if (planAcc === a) planAcc = null;
  const back = Object.values(a.fb).reduce((x, y) => x + y, 0);
  return { engine: a.rust === 0 ? 'js' : back === 0 ? 'rust' : 'mixed', fallbacks: a.fb };
}
/**
 * 搜索一段最多按几个线程补轮数（run() 里的 restarts）：线程更多的电脑也只排这么多轮，和 8 线程的电脑排出同一张图。
 * 常见的 12 线程电脑只有 6~8 个性能核，轮数补到 12 时多出的轮落在能效核上，退火慢好几倍，整段等它
 */
const ROUND_LANES = 8;
function makePool() {
  if (pool !== null) return pool;
  pool = false;
  if (!helperUrl || threads < 2 || typeof Worker === 'undefined') return pool;
  try {
    const idle = [];
    const queue = [];
    let spares = []; // 不一定用得上的活（提前开的下一段搜索，task.spare 是编号）：别的都派完了才派
    const waiting = new Map();
    let seq = 0;
    let paused = false;
    let closed = null; // 关了的原因：关了以后再派的活当场按出错退回，不能排着等（没有线程去做，排图流程会一直等下去）
    const pump = () => {
      while (!paused && idle.length && (queue.length || spares.length)) {
        const w = idle.pop();
        const job = queue.shift() ?? spares.shift();
        waiting.set(job.id, job);
        w.postMessage({ type: 'task', id: job.id, task: job.task });
      }
    };
    let workers = [];
    const spawn = () => {
      const w = new Worker(helperUrl);
      if (defs) w.postMessage({ type: 'defs', defs });
      if (engineMsg) w.postMessage(engineMsg);
      w.onmessage = (ev) => {
        if (!workers.includes(w)) return; // 暂停时关掉的线程迟到的回话：那份活已经放回队列了
        const { id, result, error, progress, eng } = ev.data;
        const job = waiting.get(id);
        if (!job) return;
        if (eng) job.acc?.add(eng); // 这份活前后的引擎账（帮手线程算好的差）
        if (progress) {
          // 搜索中途的快照（实时预览），不是任务完成：交给上层转发，活接着等
          pool.onProgress?.(job.task, progress);
          return;
        }
        waiting.delete(id);
        idle.push(w);
        pump();
        if (error) job.reject(new Error(error));
        else job.resolve(result);
      };
      w.onerror = (e) => {
        e.preventDefault?.();
        if (!workers.includes(w)) return;
        close(new Error(e.message || '帮手线程出错'), mine.ok); // 这一次由 once 单线程重来；试都没试通的（poolReady）不再新开
      };
      idle.push(w);
      return w;
    };
    /** 关掉这个池子：停掉帮手线程，在跑的、排着的、之后再派的活都按 why 退回 */
    const close = (why, renew) => {
      if (closed) return;
      closed = why;
      for (const w of workers) w.terminate();
      workers = [];
      idle.length = 0;
      for (const job of [...waiting.values(), ...queue.splice(0), ...spares.splice(0)]) job.reject(why);
      waiting.clear();
      if (pool === mine && renew) pool = null; // 下次生成再新开
    };
    const size = threads;
    workers = Array.from({ length: size }, spawn);
    const mine = pool = {
      size,
      run: (task) => new Promise((resolve, reject) => {
        if (closed) return reject(closed);
        (task.spare ? spares : queue).push({ id: ++seq, task, resolve, reject, acc: planAcc });
        pump();
      }),
      // 提前开的那段用上了：没派出去的转成正经的活
      promote: (id) => {
        queue.push(...spares.filter((job) => job.task.spare === id));
        spares = spares.filter((job) => job.task.spare !== id);
      },
      // 不要了：没派出去的收回（已经在跑的让它跑完，没人等）
      drop: (id) => {
        const got = spares.filter((job) => job.task.spare === id);
        spares = spares.filter((job) => job.task.spare !== id);
        for (const job of got) job.reject(new Error('不要了'));
      },
      // 发给每个开着的帮手线程（换引擎，engineApply）：排在它们后面的活之前处理
      post: (m) => {
        for (const w of workers) w.postMessage(m);
      },
      // 取消本轮生成：停掉所有帮手线程（正在跑的退火没法中途叫停，只能整个关掉），没做完的活都按出错退回；下次生成再新开
      stop: () => close(new Error('已停止'), true),
      // 暂停（排有带的超时，页面的 beltTimeout）：停掉帮手线程，手上没做完的活按派出的先后放回队列最前面，排图流程原地等着、算完的都留着；
      // 继续（resume，页面的「强制继续」）时重开同样多的帮手线程接着派。每份活的输入是定的，重做出来的一样，所以结果和不停一样
      pause: () => {
        if (paused || closed) return;
        paused = true;
        for (const w of workers) w.terminate();
        workers = [];
        idle.length = 0;
        queue.unshift(...[...waiting.values()].sort((a, b) => a.id - b.id));
        waiting.clear();
      },
      resume: () => {
        if (!paused || closed) return;
        paused = false;
        workers = Array.from({ length: size }, spawn);
        pump();
      },
      paused: () => paused,
    };
  } catch {
    pool = false;
  }
  return pool;
}
/** 帮手线程能不能用：发一个空活，3 秒内没回音就当不能用 */
async function poolReady() {
  const p = makePool();
  if (!p) return null;
  if (p.checked) return p.ok ? p : null;
  p.checked = true;
  p.ok = await Promise.race([p.run({ kind: 'ping' }).then(() => true, () => false), new Promise((r) => setTimeout(() => r(false), 3000))]);
  return p.ok ? p : null;
}

// ---------- 测速 ----------
// 页面打开、闲下来后测一次这台机器多快（页面发 { type: 'bench' }，每次打开页面一次，页面上不显示）：
// 每个帮手线程同时跑同一段固定的搜索（makeBenchTask：粒子容器 60/分、一组固定的设置、快档第一段的第 0 轮，只跑 BENCH_STEPS 步、不设时间上限），
// 在帮手线程里计时、取中位数；开搜前的预计（estimateSeconds）按它和参照机同一段测速的比折算。只计时，不碰任何规划结果
const BENCH_STEPS = 1000;
const BENCH_TARGET = 1206; // 粒子容器
let bench = null; // { ms, threads }：测速的中位毫秒、几个线程同时跑；没测或测失败为 null（按参照机估）
let benchTask = null; // 那份固定的搜索活，只建一次
let benchRunning = false;
let planning = 0; // 正在跑的规划份数：有就不测速

function makeBenchTask() {
  if (benchTask) return benchTask;
  const p = { assembler: '2303', smelter: '2302', chemical: '2309', lat: 'none', lab: '2901', labstack: 15, belt: '3', sorter: '2013', power: 'tesla', station: '', spray: '0', aspect: '3', effort: 'quick', orient: 'h' };
  const targets = [{ target: BENCH_TARGET, rate: 60 }];
  const calc = calculate(lineInput(p, targets, splitFraction(targets, ['精炼油'], {})));
  // 和 planOne 给第一段搜索的设置一样（快档，每段 2 轮）
  const options = {
    ...EFFORT.quick,
    restarts: 2,
    routeOptions: { belt: 3, sorter: 2013, maxAspect: 3, maxWidth: null, maxHeight: null },
    station: null,
    power: 'tesla',
    orient: 'h',
  };
  delete options.untilTarget;
  delete options.core; // 测速一直量主干内核（TIME_MODEL.ref 按它定的），档位的内核改了也不跟着变
  for (const k of [...Object.keys(FEASIBLE_FIRST), ...SEARCH_420]) delete options[k]; // 测速只量机器快慢：搜索的这几项开关不带，和 TIME_MODEL 拟合时那份活一样
  const req = planSteps(calc, options).next().value;
  benchTask = { kind: 'bench', calc, options: { ...req.options, iterations: BENCH_STEPS, timeLimit: null } };
  return benchTask;
}

/**
 * 跑一遍测速的搜索（帮手线程里，或单线程回退时就地），返回毫秒。
 * 搜索引擎开成 Rust 时测速也照 JS 跑（engine: 'js'）：测速只管预计用时（TIME_MODEL 按 JS 拟合）和页面排有带的超时（beltTimeout），
 * 用 Rust 测会快 2.5~4.7 倍，两样都跟着缩、和 JS 那份对不齐。Rust 版要不要按它自己的快慢估时，等定 Rust 版怎么上线时再改
 */
function timeBench(task) {
  const t0 = performance.now();
  runTask({ kind: 'search', calc: task.calc, options: task.options, rounds: [0], engine: 'js' });
  return performance.now() - t0;
}

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

async function runBench() {
  if (bench || benchRunning || planning) return; // 有规划在跑就不测
  benchRunning = true;
  try {
    const task = makeBenchTask();
    const helpers = await poolReady();
    if (planning) return; // 等帮手线程回话的工夫开始了规划：不往它前面插活，这次不测
    let ms;
    let n;
    if (helpers) {
      n = helpers.size;
      ms = median(await Promise.all(Array.from({ length: n }, () => helpers.run(task))));
    } else {
      n = 1;
      ms = timeBench(task);
    }
    if (!(ms > 0)) return;
    bench = { ms, threads: n };
    self.postMessage({ type: 'bench', ms, threads: n });
  } catch {
    bench = null; // 测速出错：照旧按参照机估
  } finally {
    benchRunning = false;
  }
}

// 开搜前估整次（搜索和后处理）的 log 秒数。tools/time-survey 在 M6 上分引擎拟合，
// 只用开搜前能算的量。纬度与档位一起计，赤道标准档的减步数也在系数里。
const TIME_MODEL = {
  ref: { benchMs: 335.291052, threads: 8 }, // 两套都用网页的 JS 测速换算
  js: {
    intercept: -4.783407307412269,
    logMachines: 0.24185087595940993,
    logItems: 1.0457150955631065,
    logSplit: 1.363655170713153,
    fine: 1.7865804688948754,
    normalHigh: 0.41011904252398884,
    crossSize: 1.6240025071265756,
    spray: 0.37087484457551334,
    hint: 0.8223478859620279,
    over100: 0.38797817366015286,
    laneBand: 0.9750910269166326,
    normalHard: 0.7652026352390511,
    normalSmall: 0.46029513188616744,
    targetCount: 0.1468869255986022,
    noPower: -0.2012448042328329,
  },
  rust: {
    intercept: -4.847832332535066,
    logMachines: 0.20713185277317267,
    logItems: 0.7967992309878292,
    logSplit: 0.9968490117293274,
    fine: 1.0610169307715753,
    normalHigh: 0.2324293014522405,
    crossSize: 1.5146435659876443,
    spray: 0.5880288400965697,
    hint: 1.2636326681101546,
    over100: 0.49387201933157293,
    laneBand: 1.871572531185268,
    normalHard: 0.43050109659953817,
    normalSmall: 0.5976322371235347,
  },
  segs: { normal: { ok: 1, flag: 6 }, fine: { ok: 8, flag: 9 } }, // 只用来把整次摊到各段，快档按标准档
};

// 和 tools/time-survey/features.mjs 同口径。按拆带方案或运力估带数，无须先排一遍。
function TIME_TERMS(calc, graph, p, name, flag) {
  const groups = graph?.groups ?? calc.units;
  const machines = Math.max(1, groups.reduce((n, g) => n + g.count, 0)); // 研究站一叠算一台
  const items = Math.max(1, graph ? graph.items.size : new Set(calc.flows.map((f) => f.itemId + ':' + !!f.byproduct)).size);
  const area = graph ? groups.reduce((n, g) => n + g.count * g.pitch * g.bodyHeight, 0) : 0;
  const cap = BELT_CAP[Number(p.belt)] ?? BELT_CAP[3];
  const rawCap = p.station ? cap * Number(p.pile || 1) : cap;
  const stack = sorterStackOf(p);
  const productCap = stack > 1 ? cap * stack : earlyGame(p) ? cap : Math.max(cap, pileCapOf(cap, ROUTE_DEFAULTS.pileModel));
  let lanes = 0;
  if (graph) for (const it of graph.items.values()) {
    const capacity = it.producer === 'RAW' ? rawCap : productCap;
    lanes += it.lanePlan?.length ?? Math.max(1, Math.ceil(it.rate / capacity - 1e-9));
  }
  if (!lanes) lanes = items;
  const fine = +(name === 'fine');
  const high = +(beltZoneOf(p) === 'high');
  const hinge = (x, cut) => Math.max(0, Math.log(Math.max(x, 1e-9) / cut));
  return {
    logMachines: Math.log(machines), logItems: Math.log(items), logSplit: Math.log(lanes / items),
    fine, normalHigh: (1 - fine) * high,
    crossSize: high && p.station ? Math.min(1, hinge(area, 400) / Math.log(6)) : 0,
    spray: +(sprayOf(p).level > 0), hint: +!!calc.sorterHint,
    over100: hinge(machines, 100), laneBand: Math.min(1, hinge(lanes, 22)),
    normalHard: (1 - fine) * flag * +(Number(p.sorter) !== 2014),
    normalSmall: (1 - fine) * Math.max(0, Math.log(10 / lanes)),
    targetCount: calc.targets.length, noPower: +!p.power,
  };
}
const BELT_CAP = { 1: 360, 2: 720, 3: 1800 }; // 每条带每分钟运多少（不叠）
/** 页面「集装分拣器改良」科技等级（pilertech，0~6，没选过是 0）：只在选了集装分拣器时算，别的分拣器是 0 */
const pilerTechOf = (p) => (Number(p.sorter) === 2014 ? Math.max(0, Math.min(6, Math.floor(Number(p.pilertech)) || 0)) : 0);
/** 集装分拣器往带上叠几层：按科技等级查 PILE_SORTER_TECH，别的分拣器是 1 */
const sorterStackOf = (p) => (Number(p.sorter) === 2014 ? PILE_SORTER_TECH[pilerTechOf(p)].out : 1);
const RAMP_TIME = 0.7; // 档位（EFFORT）写了 iterRamp 时预计用时乘这个数（见 estimateSeconds）；现在三档都不开、哪一档都不乘
const FINISH_SHARE = 0.02; // 每段里算给后处理的份额（previewer 的 liveEst 要加上它）

/**
 * 开搜前的瓶颈：某组每台的进料或出料超过一根 1 格分拣器速度的八成（按 1 倍判会漏）、某条带的流量超过运力 1.5 倍、或者组数很多。
 * 有瓶颈的线往往一段搜不达标，要多搜好几段
 */
function bottleneck(graph, p) {
  const speed = (SORTER_SPEED[Number(p.sorter)] ?? SORTER_SPEED[2013])[1];
  const cap0 = BELT_CAP[Number(p.belt)] ?? BELT_CAP[3];
  let sorterLoad = 0;
  let beltLoad = 0;
  for (const it of graph.items.values()) {
    // 运力和规划器排的一样：物流站出的原料能叠；产物带默认过自动集装机（route.js 的 pilers、plan/piling.js 的 pileCapOf，最低配置 earlyGame 不放）；
    // 集装分拣器叠层时按 cap0 × 层数、不算集装机（sorterStackOf，同 layout/belts.js 的 pileCap）
    const cap = it.producer === 'RAW' ? (p.station ? cap0 * Number(p.pile || 1) : cap0) : sorterStackOf(p) > 1 ? cap0 * sorterStackOf(p) : Math.max(earlyGame(p) ? cap0 : Math.max(cap0, pileCapOf(cap0, ROUTE_DEFAULTS.pileModel)), cap0);
    const toGroup = new Map();
    for (const c of it.consumers) {
      beltLoad = Math.max(beltLoad, c.rate / cap);
      if (graph.byId.has(c.to)) toGroup.set(c.to, (toGroup.get(c.to) ?? 0) + c.rate);
    }
    for (const [to, rate] of toGroup) sorterLoad = Math.max(sorterLoad, rate / graph.byId.get(to).count / speed);
  }
  for (const g of graph.groups) {
    for (const o of g.outputs) {
      sorterLoad = Math.max(sorterLoad, o.perFactory / speed);
      beltLoad = Math.max(beltLoad, (o.perFactory * g.count) / cap0);
    }
  }
  return sorterLoad > 0.8 || beltLoad > 1.5 || graph.groups.length >= 36;
}

// 开排时 engineApply 已定下这一份的模式。编译失败时开关仍是 rust，搜索会退回 JS。
// 预告则看下一份现在开排能用的引擎，不能沿用上一份的开关。
function estimateSeconds(calc, effort, p, threads, engine = engineMode() === 'rust' && !engineMsg?.error ? 'rust' : 'js') {
  const name = Object.keys(EFFORT).find((k) => EFFORT[k] === effort) ?? 'normal';
  let graph = null;
  try {
    graph = buildGraph(calc);
  } catch {
    graph = null; // 有还不支持的工厂：让规划那边照常报错、建议外部供应，这里不抢着抛
  }
  const flag = graph ? bottleneck(graph, p) : calc.units.length >= 36;
  const terms = TIME_TERMS(calc, graph, p, name, flag);
  const weights = TIME_MODEL[engine];
  let logSec = weights.intercept;
  for (const key in weights) if (key !== 'intercept') logSec += weights[key] * terms[key];
  const devFactor = bench ? bench.ms / TIME_MODEL.ref.benchMs : 1;
  const waves = Math.ceil(effort.restarts / Math.max(1, threads)); // 单线程时各轮一轮接一轮跑
  const unscaled = Math.exp(logSec) * devFactor * waves;
  const maxSec = effort.untilTarget?.maxMs ? effort.untilTarget.maxMs / 1000 : Infinity;
  const total = Math.min(maxSec, unscaled * (effort.iterRamp > 1 ? RAMP_TIME : 1));
  const segs = (TIME_MODEL.segs[name] ?? TIME_MODEL.segs.normal)[flag ? 'flag' : 'ok'];
  const search = (total * (1 - FINISH_SHARE)) / segs;
  const finish = (total * FINISH_SHARE) / segs;
  // 预告还要一份不乘 RAMP_TIME 的总数，复用同一份图和特征。
  return { search, finish, segs, skipSeconds: effort.iterRamp > 1 ? Math.min(maxSec, unscaled) : (search + finish) * segs };
}
/**
 * 给帮手线程池包一层，数搜索的轮数和后处理的候选数，报给页面（type: 'progress'）。
 * 利用率不到目标、加重面积再搜时搜索的总轮数会变多，估算跟着加一段
 */
function tracked(helpers, id, est, restarts, preview = null) {
  const n = { search: [0, 0], finish: [0, 0] };
  const guessed = new Map(); // 猜着先收尾的：编号 → 领走没有、做完没有
  // 搜到第几段：搜索的活带着 planLineAsync 编的段号（seg，整个线程连着数，换种子重排也不重复），段号一变就是新的一段
  let gen = 0;
  let lastSeg = null;
  const post = () => {
    const phases = Math.max(1, gen || Math.ceil(n.search[1] / Math.max(1, restarts)));
    // 实测估时（previewer 跑约一秒后算出）比开搜前的公式准，有就用它；公式按期望段数估，实际搜的段数多了就按实际的
    const live = preview?.liveEst;
    self.postMessage({ type: 'progress', id, est: live ?? (est.search + est.finish) * Math.max(est.segs ?? 1, phases), live: live != null, maxMs: preview?.maxMs ?? null, search: n.search, finish: n.finish });
  };
  post();
  if (!helpers) return null;
  return {
    size: helpers.size,
    run: (task) => {
      const k = n[task.kind];
      // 接站拆成两份时不预留的那份（planLineAsync 的 finishSplit）不另算一个候选；别的活（初始解分片、提前重走）不进进度
      if (!k || task.twin) return helpers.run(task);
      // 退火完就收尾的（planLineAsync 的 finishEarly）是猜的，领走了（promote）才算一个候选
      if (task.kind === 'finish' && task.spare) {
        const g = { used: false, done: false };
        guessed.set(task.spare, g);
        const end = () => {
          g.done = true;
          if (!g.used) return;
          k[0]++;
          post();
        };
        return helpers.run(task).then((r) => {
          end();
          return r;
        }, (e) => {
          guessed.delete(task.spare);
          throw e;
        });
      }
      k[1]++;
      // 给搜索任务标上第几段（没达标接着搜时一段一段来），快照带着它回来，预览好不认上一段的旧账。
      // 按 seg 变没变数（每段少开几轮时，routeOptions.lanes，一段的活数不等于 restarts）；没带 seg 的照活数推
      if (task.kind === 'search') {
        if (task.seg == null) task.gen = Math.max(1, Math.ceil(k[1] / Math.max(1, restarts)));
        else {
          if (task.seg !== lastSeg) {
            lastSeg = task.seg;
            gen++;
          }
          task.gen = gen;
        }
      }
      post();
      return helpers.run(task).then((r) => {
        k[0]++;
        post();
        return r;
      }, (e) => {
        if (task.spare) k[1]--; // 提前开的那段没派出去就不要了
        throw e;
      });
    },
    ...(helpers.drop ? { drop: helpers.drop, promote: (spare) => {
      helpers.promote(spare);
      const g = guessed.get(spare);
      if (!g) return;
      guessed.delete(spare);
      g.used = true;
      n.finish[1]++;
      if (g.done) n.finish[0]++;
      post();
    } } : null),
  };
}

/**
 * 实时预览（只画目前最好的那一张）+ 实测估时，同一条快照通道两用。
 * 帮手线程每半秒把「这一轮搜到第几步」连同这一轮目前最好那张的代价、利用率报上来，最好那张换了还带它的绘图模型（见 snapshotPayload），这里：
 *   1）记下每轮最好那张的图；第一张能看的马上给页面，之后每 PREVIEW_EVERY 看一次，所有轮里有比页面上那张更好的就换上
 *      （好坏见 autowatch.js 的 previewBetter；长宽比离谱、超出宽长上限的不给看，见 previewShapeOk）；
 *   2）跑满约一秒后用实测速度估剩余时间（剩余步数 ÷ 速度，几轮并行取最慢的那轮）；第一秒之前页面沿用 estimateSeconds 的公式。
 * 没达标接着搜（untilTarget）时每段搜索是新一段（gen），上一段的快照不再理会；页面上那张留着，新一段搜出更好的才换。
 */
function previewer(id, est, restarts, threads, maxMs) {
  const t0 = Date.now();
  const rounds = new Map(); // 这一段里每轮的进度：{ first, i0, t, i, iterations, best, timeLimit, pic }；pic 是这一轮最好那张的图 { model, space, cost, gen }
  let gen = 1;
  let shown = null; // 页面上那张：{ space, cost, gen }
  let lastSent = 0;
  let started = false;
  const ctl = { id, liveEst: null, maxMs };
  const estimate = (now) => {
    let slowest = 0;
    let n = 0;
    let avg = 0;
    for (const r of rounds.values()) {
      if (now - r.t > 2500) continue; // 已经搜完的轮不算
      if (r.t - r.first < 900 || r.i <= r.i0) continue; // 跑满约一秒才有实测速度
      const v = ((r.i - r.i0) * 1000) / (r.t - r.first); // 步/秒
      let left = (r.iterations - r.i) / v;
      if (r.timeLimit) left = Math.min(left, Math.max(0, r.timeLimit - (now - r.first)) / 1000); // 有时间上限的轮到点收手
      slowest = Math.max(slowest, left);
      n++;
      avg += r.iterations / v;
    }
    if (!n) return;
    // 轮数多于线程时还有没开跑的轮，按实测的平均每轮时长补上
    const waves = Math.ceil(Math.max(0, restarts - rounds.size) / Math.max(1, threads));
    ctl.liveEst = (now - t0) / 1000 + slowest + waves * (avg / n) + est.finish;
    self.postMessage({ type: 'progress', id, est: ctl.liveEst, live: true, maxMs });
  };
  /** 到点了就挑所有轮里最好的那张，比页面上那张好才发 */
  const show = (now) => {
    if (shown && now - lastSent < PREVIEW_EVERY) return;
    let top = null;
    for (const r of rounds.values()) if (r.pic && previewBetter(r.pic, top)) top = r.pic;
    if (!top || !previewBetter(top, shown)) return;
    shown = { space: top.space, cost: top.cost, gen: top.gen };
    lastSent = now;
    self.postMessage({ type: 'preview', id, model: top.model });
  };
  /** 收一份快照。task 是线程池里那份活（带 gen、options）；单线程回退时传 { gen: 1, options } */
  ctl.take = (task, p) => {
    if (task.kind && task.kind !== 'search') return;
    const g = task.gen ?? 1;
    if (g > gen) {
      gen = g;
      rounds.clear();
      ctl.liveEst = null;
    } else if (g < gen) return;
    const now = Date.now();
    if (!started) {
      started = true;
      self.postMessage({ type: 'preview', id, model: null }); // 搜索开始了：页面先写「搜索中」，等第一张图
    }
    let r = rounds.get(p.s);
    if (!r) rounds.set(p.s, (r = { first: now, i0: p.i, timeLimit: task.options?.timeLimit ?? null, pic: null }));
    Object.assign(r, { t: now, i: p.i, iterations: p.iterations, best: p.best });
    if (p.model && previewShapeOk(p.model, task.options?.routeOptions)) r.pic = { model: p.model, space: p.space, cost: p.best, gen: g };
    show(now);
    estimate(now);
  };
  return ctl;
}
let activeId = 0;
let pausedId = null; // 排有带的超时暂停着的那一份（页面的 beltTimeout）：页面「强制继续」时接着排，开别的排图、取消时停掉
const stopped = new Set(); // 继续优化点了「停下」的：不再搜，把手里最好的交回去
const cancelled = new Set(); // 页面取消了的请求（取消本轮生成）：搜索那边后来再出结果就不发了
/** 停掉编号 id 的这一份：正在排、或者暂停着的，帮手线程也停 */
function cancelRun(id) {
  cancelled.add(id);
  if (activeId !== id && pausedId !== id) return;
  pool?.stop?.();
  if (pausedId === id) pausedId = null;
}
const PREVIEW_EVERY = 12000; // 预览的图最快多久换一张（用户 12/11 定的）

/**
 * 全部选最低配置：不放供电或电力感应塔、只用传送带（不接物流站）、普通传送带、电弧熔炉、制造台 Mk.I、不喷增产剂。
 * 当作还没解锁「超级磁场发生器」：高架不用原地竖直升降（route.js 的 noLift），检查按没解锁的存档查（check.js 的 noTech）；
 * 自动集装机多半也没解锁：带上不叠（route.js 的 pilers）
 */
const earlyGame = (p) => String(p.belt) === '1' && starterMachines(p);
/**
 * 规划器 routeOptions 里决定产物带运力的几项（route.js 的 productCapOf）：planOne 展开它，规划前凑整台数（fitSplits）也用它，两处一样
 */
const capOptions = (p) => ({
  belt: Number(p.belt),
  ...(earlyGame(p) ? { pilers: false } : {}), // 全部选最低配置：当作没解锁自动集装机
  ...(sorterStackOf(p) > 1 ? { sorterStack: sorterStackOf(p) } : {}), // 集装分拣器往带上叠几层（route.js 的 sorterStack），1 层时不写
});
/** 普通物流（不接物流站）：独立检查查出入口通到图外、多出一格（emit/check.js 的 edgePorts） */
const edgePortsOf = (p) => !p.station;
/**
 * 左栏「建设纬度」两档（用户 12/05 晚：「改为赤道和高纬度吧,跟以前一样」，图高不封顶）：赤道（equator）、高纬度（high，到 64.8°，
 * gamedata.js 的 freeZone）。以前存的中纬、高纬、极地（连着选几档的也是）都按高纬度。'none' 是开页测速那条线用的，
 * 照改纬度区以前的赤道紧凑间距排（测速和 TIME_MODEL 拟合时一样）
 */
const zoneOf = (p) => (p.lat === 'none' ? null : String(p.lat ?? '').split(',').some((k) => k !== 'equator' && LAT_ZONE_KEYS.includes(k)) ? 'high' : 'equator');
/** 那一档不封顶的样子（gamedata.js 的 freeZone：间距照最窄的格，rows、cells 是 Infinity），没选（测速那条线）为 null */
const zoneFor = (p) => (zoneOf(p) ? freeZone(zoneOf(p)) : null);
/** 消耗页阵列封在哪（arrayZone：高纬度 50 行、800 格） */
const arrayZoneFor = (p) => (zoneOf(p) ? arrayZone(zoneOf(p)) : null);
/** 高纬度的阵列能贴到几度；自己填的排法高过 50 行时同产线，写高纬度贴不下（tall） */
const arrayReach = (p, { width, height }) => (zoneOf(p) !== 'high' ? {} : { reach: reachDeg(width, height, freeZone('high')), ...(height > CROSS_ROWS ? { tall: { rows: height } } : {}) });
/** 结果里给页面写「按哪档排」的那几项 */
const zoneInfo = (z) => (z ? (({ name, from, to }) => ({ name, from, to }))(freeZone(typeof z === 'object' ? z.key : z)) : null);
/** 有带产线按哪档排：只有高纬度按区排；选赤道时不按区（同 lat 'none'：化工厂、精炼厂照赤道压缩间距） */
const beltZoneOf = (p) => (zoneOf(p) === 'high' ? 'high' : null);
/** 产线的输入：zone 是按哪档纬度排，有带默认 beltZoneOf；无带蓝图传 zoneOf(p)，赤道、高纬度都按区。逐道的喷法（计算器带来的 sprayOf）照给 */
function lineInput(p, targets, frac, zone = beltZoneOf(p)) {
  const sp = sprayOf(p);
  return { targets, assembler: Number(p.assembler), smelter: Number(p.smelter), chemical: Number(p.chemical || 2309), lab: Number(p.lab || 2901), labStack: Number(p.labstack || 15), labSorter: Number(p.sorter) || null, raw: frac.raw, recipes: frac.recipes, spray: sp.level, sprayMode: sp.mode, ...(recipeSprays(p) ? { sprayOf: recipeSprays(p) } : null), ...(p.spare > 1 ? { spare: p.spare } : null), latitude: 'equator', ...(zone ? { zone, zoneCap: false } : null) };
}

/**
 * 喷法选了设备最少、用电最少、只喷最后一道（sprayMode 'machines' | 'power' | 'last'，页面不载游戏数据，在这里挑）：照这条线每道配方挑好增产、加速或不喷，
 * 换成全增产加逐道的 sprayOf（src/calc/spray-ways.js）；带来的逐道喷法盖在上面。算不出来的照原样交下去（后面照全增产排，出错照常报）
 */
const waysCache = new Map();
function withSprayWays(p) {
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
function extraOf(calc, p) {
  const sorter = calc.sorterFit?.length > 0;
  if (!sorter && !(p.spare > 1)) return {};
  const { spare, ...asked } = p; // 多留的 5% 不算进该有的台数
  const { targets, frac } = goalsOf(asked);
  const count = (c) => c.units.reduce((n, u) => n + (u.labs ?? u.count), 0);
  const n = count(calc) - count(calculate(lineInput(asked, targets, frac)));
  return n > 0 ? { extra: { n, ...(sorter ? { sorter, tier: fasterSorter(p.sorter, calc.sorterHint?.tier) } : null) } } : {};
}

function plannedCalc(input, p) {
  return fitLine(calculateLine(input), p);
}

function fitLine(line, p) {
  let lanePlans;
  const calc = fitSplits(line, capOptions(p), { adaptive: true, onPlans: plans => { lanePlans = plans; } });
  return lanePlans?.length ? { ...calc, lanePlans } : calc;
}

async function run(p, id = 0) {
  const { targets, frac } = goalsOf(p);
  if (p.layout === 'tower') return towerRun(targets, frac, p);
  if (frac.on && frac.isGoal) {
    if (targets.length > 1) return { error: '重氢选了分馏塔阵列时，目标只能是重氢一种（分馏阵列单独一张蓝图）。可以把别的目标另外生成，重氢设为外部供应。' };
    return fractionRun(targets[0].rate, sprayOf(p).level, fractionOptions(p), p.stationPrefs, !needsGroundLoop(p) && p.fracengine === 'anneal' ? EFFORT_ARRAY[p.effort === 'fine' ? 'fine' : 'normal'] : null, p);
  }
  if (frac.ej.goal) {
    if (targets.length > 1) return { error: launchOnly(frac.ej.goal) };
    return launchRun(frac.ej.goal, targets[0].rate, p);
  }
  return yieldGuard(await lineRun(p, id, targets, frac), p, id, targets, frac);
}

/** 有带产线排一张（goalsOf 的 targets、frac）。maxMs：最多排多久，不给照档位的 */
async function lineRun(p, id, targets, frac, maxMs = null) {
  const input = lineInput(p, targets, frac);
  engineApply(); // 左栏「Rust 加速」改过：这一份起照新的（要 Rust 时 wasm 还没编好的不等，这一份照 JS）
  const pool = await poolReady();
  if (cancelled.has(id)) return { error: '已取消本轮生成。' }; // 等帮手线程回话的工夫页面已经取消了：不开搜（不然白占着帮手线程，下一次生成要排在它后面）
  const effort = maxMs == null ? effortOf(p) : { ...effortOf(p), timeLimit: Math.min(effortOf(p).timeLimit ?? Infinity, maxMs), untilTarget: { maxMs } };
  // 各轮退火分给各线程：轮数补成线程数的整数倍，搜得更广（4 线程时细档 6 轮补成 8 轮）。
  // 线程多过 ROUND_LANES 时只按 ROUND_LANES 补，多的线程留给初始解和后处理：多出来的轮落在能效核上慢好几倍，整段要等最慢的那轮
  const lanes = pool ? Math.min(pool.size, ROUND_LANES) : 1;
  const restarts = Math.ceil(effort.restarts / lanes) * lanes;
  // 网页不切块：大产线切块只在命令行和 tools/exam 里（src/plan/modules.js）
  // 要拆带的中间产物整台凑不齐时给它的生产组多放一两台（src/plan/splitfit.js），估时和规划用同一份
  const calc = plannedCalc(input, p);
  const est = estimateSeconds(calc, effort, p, pool ? pool.size : 1);
  activeId = id;
  const preview = previewer(id, est, restarts, pool ? pool.size : 1, effort.untilTarget?.maxMs ?? null);
  if (pool && preview) pool.onProgress = (task, snap) => preview.take(task, snap);
  const helpers = tracked(pool, id, est, restarts, preview);
  // 每搜完一轮（含没达标接着搜的）报一次
  const onRound = (r) => self.postMessage({ type: 'progress', id, round: r.round, best: r.space, feasible: r.feasible, target: r.target });
  const t0 = performance.now();
  const ctx = { p, targets, frac, calc, helpers, pool, effort, restarts, id, t0, est };
  // 估出来高过 50 行、也压不下来的，不先排整张，直接跨线（heightSearch: false 关掉）。玩家自己设了长宽比的照旧先排整张：跨线图管不到长宽比，
  // 估高又会估多，1:1 的电磁矩阵 1320 整张刚好 48×48，直接跨线成了 65×45。两区仍走原来的拼接和独立检查，失败再排整张，不重复排两区
  if (p.heightSearch !== false && beltZoneOf(p) === 'high' && (p.station === 'ils' || p.station === 'pls')
      && !aspectCap(p) && (!p.orient || p.orient === 'h') && preferCross(calc, CROSS_ROWS, SQUASH_ASPECT, crossStations(p))) {
    ctx.prior = await tryCross(ctx);
    if (cancelled.has(id)) return { error: CANCELLED };
    if (ctx.prior && !ctx.prior.failed) return { ...ctx.prior, ms: performance.now() - t0 };
    stageMsg(id, '', (performance.now() - t0) / 1000 + (est.search + est.finish) * est.segs);
  }
  let d = await planOne(calc, p, helpers, ctx.effort, restarts, onRound, preview);
  // 实际轨距下仍不够快时（四档都算），只在剩余时限内试一次局部分摊。保留原图直到新图通过全部检查。
  if (d.feasible === false && d.sorterAdvice && worthSpreading(d.sorterAdvice, calc.units.length, d.penalties?.map((x) => x.kind)) && !cancelled.has(id)) {
    const left = effort.untilTarget.maxMs - (performance.now() - t0);
    const retry = left > 5000 && spreadSorterLoad(calc, d.sorterAdvice.units, d.sorterAdvice.current);
    if (retry) {
      const next = fitLine(retry, p);
      const first = lastLine;
      stageMsg(id, '分拣器不够快，多放几台工厂再排一张', (performance.now() - t0) / 1000 + (est.search + est.finish) * est.segs);
      const trial = await planOne(next, p, helpers, { ...effort, untilTarget: { maxMs: left } }, restarts);
      if (cancelled.has(id)) return { error: CANCELLED };
      if (trial.feasible && trial.check.ok && trial.validate.ok) {
        d = trial;
        ctx.calc = next;
      } else lastLine = first;
      d.ms = performance.now() - t0;
    }
  }
  if ('prior' in ctx && !d.error) d.ms = performance.now() - t0;
  // 高纬度：高于 50 行的贴不进 46.8° 线以南那条带，压一压或出跨线图（tallHigh）
  if (beltZoneOf(p) !== 'high' || d.error || !(d.metrics.height > CROSS_ROWS) || cancelled.has(id)) return d;
  return tallHigh(d, ctx);
}

// ---------- 出图后试跑：产不够就再排（src/plan/flow-check.js） ----------
// 用户 12/23：「两招都用」。先换个种子，还不够就按多 5% 的量再排（图上写的还是要的数）；哪张都不够就出产得最多的那张，页面写实际能产多少。
// 283 道没碰过的真实题里 38 道不够，两招合起来救了 36 道（docs/decisions.md）
/** 每次重排搜多久：第一张用时的一倍半，最少 3 秒、最多 10 秒。收尾、分块另有零头，连它们一共最多 RETRY_HARD 倍，到点就停、用手上最好的那张；排好了的不停，试跑完再说 */
const retryMs = (first) => Math.min(10000, Math.max(3000, first * 1.5));
const RETRY_HARD = 1.5;
/** 换种子用的号，离玩家「再点一次」数上去的远一点，免得他再点一次出来的还是这张 */
const RETRY_AGAIN = 1000;
const RETRIES = [
  { stage: '产量不够，换一张再排', of: (p) => ({ ...p, again: (p.again || 0) + RETRY_AGAIN }), cross: false }, // 跨线图一张要排十来秒，换种子又少有救得回的，直接多留余量
  { stage: '产量不够，多留点余量再排', of: (p) => ({ ...p, spare: 1.05 }) },
];
let retry = null; // 正在再排的那一次 { id 页面的编号, rid 它自己的编号 }：它的进度、预览页面不认，免得盖掉「产量不够…」那句

const flowGoals = (p) => goalsOf(p).targets.map((t) => ({ item: Number(t.target), rate: Number(t.rate) }));
/** 试跑这张图要派的活；量不了（有不认得的建筑，或者这张本来就没过检查）返回 null */
function flowJobs(d, p) {
  if (d.error || !d.feasible || !d.check.ok || d.validate?.ok === false || !d.blueprint) return null; // 跨线图没有 validate
  const goals = flowGoals(p);
  const x = flowTasks(d.blueprint, { goals, stack: Number(p.pile || 1), tech: pilerTechOf(p) });
  if (x.skip) console.info(`[dsp-handcraft] 没试跑产量：${x.skip}`);
  return x.tasks ?? null;
}
/** 几次试跑合起来 { ok, share 出到几成, goals: [{ name, rate 要多少, got 实际出多少, short 没产够 }]（每分钟）} */
function flowResult(runs, p) {
  if (!runs?.every(Boolean)) return null;
  const { ok, share, rates } = flowVerdict(runs);
  const goals = flowGoals(p);
  const short = shortGoals(goals, rates);
  return { ok, share, goals: goals.map((g, i) => ({ name: ITEMS.get(g.item).name, rate: g.rate, got: rates[i], short: !ok && short[i] })) };
}
/** 打开页面后的第一张常常赶在 wasm 编好之前就排完（照 JS 排的）：编好了就换上来试跑，还没编好等 1 秒，只等这一回（网慢的不能每张都等） */
let flowWaited = false;
async function engineForFlow() {
  if (engineWant !== 'rust' || engineMode() === 'rust' || !engineReady) return;
  if (!engineGot && !flowWaited) {
    flowWaited = true;
    await Promise.race([engineReady, new Promise((r) => setTimeout(r, 1000))]);
  }
  if (engineGot?.module) engineApply();
}
/** 试跑的结果（flowResult）；量不了、没有 Rust、半路取消都返回 null */
async function flowOf(d, p) {
  try {
    const jobs = flowJobs(d, p);
    if (!jobs) return null;
    await engineForFlow();
    if (engineMode() !== 'rust') return null;
    const helpers = await poolReady();
    if (!helpers) return flowResult(runUntilEnough(jobs), p);
    // 三次够了就定，不等最慢的那次；不够的等齐，写出来的数才不看谁先回来
    const runs = [];
    await new Promise((ok, bad) => {
      for (const t of jobs) {
        helpers.run(t).then((r) => {
          runs.push(r);
          if (runs.length === jobs.length || enoughRuns(runs)) ok();
        }, bad);
      }
    });
    return flowResult(runs, p);
  } catch (e) {
    console.info(`[dsp-handcraft] 没试跑产量：${e.message}`);
    return null;
  }
}
const enoughRuns = (runs) => runs.every(Boolean) && flowVerdict(runs)?.ok === true;
/** 在这个线程里一次接一次跑，够了就停 */
function runUntilEnough(jobs) {
  const runs = [];
  for (const t of jobs) {
    runs.push(runTask(t));
    if (enoughRuns(runs)) break;
  }
  return runs;
}
/** 同 flowOf，就在这个线程里跑（继续优化换图时要当场定） */
function flowHere(d, p) {
  const jobs = flowJobs(d, p);
  return jobs && flowResult(runUntilEnough(jobs), p);
}

/** 出好的一张（d，lineRun 的结果）试跑，产不够就再排（RETRIES）。结果多一个 flow */
async function yieldGuard(d, p, id, targets, frac) {
  const t0 = performance.now() - (d.ms ?? 0);
  // 已经有一张能用的了：页面别再计时弹「还没排完」（app.js 见到 drawn 停表）
  if (!d.error && d.feasible && d.check?.ok && !cancelled.has(id)) self.postMessage({ type: 'progress', id, drawn: true });
  const flow = cancelled.has(id) ? null : await flowOf(d, p);
  if (cancelled.has(id)) return { error: CANCELLED };
  if (!flow) return d;
  const ms = retryMs(d.ms);
  let best = { d, flow, line: lastLine };
  for (const r of RETRIES) {
    if (best.flow.ok || engineWant !== 'rust') break; // 半路关了「Rust 加速」：再排也量不出好坏
    if (d.cross && r.cross === false) continue;
    await new Promise((go) => setTimeout(go)); // 没有帮手线程时让取消的消息进得来
    if (cancelled.has(id)) return { error: CANCELLED };
    const q = r.of(p);
    const rid = `${id}：${r.stage}`;
    retry = { id, rid };
    const timer = setTimeout(() => cancelRun(rid), ms * RETRY_HARD);
    stageMsg(id, r.stage, (performance.now() - t0 + Math.min(d.ms, ms * RETRY_HARD)) / 1000, true);
    let got = null;
    let next = null;
    try {
      next = await lineRun(q, rid, targets, frac, ms);
      clearTimeout(timer);
      if (!cancelled.has(rid) && !(next.tall && !d.tall)) got = await flowOf(next, q);
    } catch (e) {
      if (!cancelled.has(rid)) console.warn('[dsp-handcraft] 再排出错：', e); // 第一张还在，不能跟着丢
    }
    clearTimeout(timer);
    retry = null;
    activeId = id;
    if (cancelled.has(id)) return { error: CANCELLED };
    console.info(`[dsp-handcraft] 试跑只出到 ${Math.round(best.flow.share * 1000) / 10}%，${r.stage}：${got ? `${Math.round(got.share * 1000) / 10}%` : '不能用'}`);
    if (got && got.share > best.flow.share) {
      best = { d: next, flow: got, line: lastLine };
    }
    if (best.flow.ok) break;
  }
  lastLine = best.line; // 「继续优化」接着页面上这张
  if (lastLine) lastLine.d.flow = best.flow;
  return { ...best.d, ms: performance.now() - t0, flow: best.flow };
}

/**
 * 生成前的预告（选完目标、改了选项就看到，写在「生成蓝图」下面），参数和 run() 一样：
 *   machines、byFactory：建筑几台、按工厂分（研究站按实际台数，叠起来的每层都是一台）；
 *   seconds：预计用时，同开搜前的 estimateSeconds（帮手线程还没开时照 makePool 的条件猜几个）；分馏塔阵列不用搜，为 0；
 *   power：工厂满负荷用电（还没排，分拣器、喷涂机、物流站不算）；
 *   chainItems：不设外部供应时这条线用到的物品（目标、中间产物、原料），页面左栏只列当前产线用得上的外部供应、新配方；算不出来为 null
 *   supplied：按现在的外部供应，产线从外面要的物品名（设了外部供应、可现在没人用的不在里面，左栏不列）；算不出来为 null
 *   autoRecipes、autoExt：珍奇默认换了配方的物品 ID、改成外部供应的物品名（withRare），左栏和自己选的一起列
 *   rareAlts：这条线里能用珍奇矿做的物品（同 chain 的 recipes，只留用珍奇的新配方），左栏一种珍奇矿一块，开着的实线、没开的虚线；
 *   rareMade：这条线自己在做的有机晶体（[1117]，没有、它是目标为空），左栏虚线列出来，点了改成外部供应（开采）。分馏塔、发射阵列为空，算不出来为 null
 */
function forecast(p) {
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
      return { machines: r.machines * k, byFactory: [{ name: r.factoryName, count: r.machines * k }], frac: true, seconds: 0, power: forecastPower(e.idle * k, e.work * k, e.sprayExtra * k), chainItems: [targets[0].target], supplied: r.inputs.map((x) => ITEMS.get(x.id)?.name), tower: { belts: r.belts, rate: r.outRate, stack: r.stack, sheets: k, full: r.full?.belts ?? null, stations: r.full ? r.copies : null }, ...rare };
    }
    if (!targets.every((t) => t.rate > 0)) return { error: '每分钟产量需要是正数。', chainItems, supplied, ...rare };
    if (frac.on && frac.isGoal) {
      if (targets.length > 1) return { error: '重氢选了分馏塔阵列时，目标只能是重氢一种。', chainItems, supplied, ...rare };
      // 分馏塔阵列：照 fractionRun 生成一遍数塔（几毫秒）；一座站带不动时这张图要贴几份，塔数、用电都乘上
      // 退火排法：不在预告里退火，按稳态够数要几座塔、几台集装机和喷涂机估（annealedEstimate）
      const r = fractionEstimate(targets[0].rate, p);
      const k = r.plan.copies;
      const e = fracEnergy(r);
      return { machines: r.fracs * k, byFactory: [{ name: '分馏塔', count: r.fracs * k }], frac: true, seconds: 0, power: forecastPower(e.idle * k, e.work * k, e.sprayExtra * k), chainItems: [DEUTERIUM], supplied, copies: k, output: { total: r.plan.rate, unit: '/分' }, ...rare };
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
      const use = useOf(r);
      if (use && LG.id !== 2202) use.total *= k; // 无线输电塔只算站在一处能充到的

      return { machines: n * k, byFactory: [{ name: LG.name, count: n * k }], frac: true, seconds: 0, power: forecastPower(e.idle * k, e.work * k, e.sprayExtra * k), chainItems: [LG.id], supplied, use, output, copies: k, ...rare };
    }
    // 无带蓝图不按分拣器给研究站多分叠（同 beltlessRun 的 labSorter: null），预告的研究站台数、用电照它算
    const calc = p.layout === 'flat' ? calculate({ ...lineInput(p, targets, frac, zoneOf(p)), labSorter: null }) : plannedCalc(lineInput(p, targets, frac), p);
    const by = new Map();
    for (const u of calc.units) by.set(u.factory, (by.get(u.factory) ?? 0) + (u.labs ?? u.count));
    const engine = engineWant === 'rust' && (!engineWasm || engineGot?.module) ? 'rust' : 'js';
    const est = estimateSeconds(calc, effortOf(p), p, helperCount(), engine);
    const e = powerDemand(calc, { sorters: 0 }, { sorter: Number(p.sorter) });
    return {
      machines: [...by.values()].reduce((n, x) => n + x, 0),
      ...(calc.sorterHint ? { sorterHint: calc.sorterHint } : {}),
      ...(calc.sorterFit ? { sorterFit: calc.sorterFit } : {}),
      ...(p.layout === 'flat' ? null : extraOf(calc, p)),
      byFactory: [...by].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
      seconds: (est.search + est.finish) * est.segs, // 页面显示的「预计约 N 秒」
      skipSeconds: est.skipSeconds, // 不乘 RAMP_TIME 的预计（以前页面判「预计太久」用；12/10 起页面按台数判，只有测试看它）
      power: forecastPower(e.idle, e.work, e.sprayExtra),
      chainItems,
      supplied,
      graph: forecastGraph(calc),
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
    const g = buildGraph(calc);
    const labels = groupLabels(g.groups);
    return {
      groups: g.groups.map((x) => ({ id: x.id, letter: labels.get(x.id) ?? x.letter, itemId: x.itemId, item: x.item, kind: x.kind, factory: x.factory, factoryId: x.factoryId, count: x.count, levels: x.levels ?? 1 })),
      items: [...g.items.values()].map((f) => ({ itemId: f.itemId, real: f.real, name: f.name, byproduct: f.byproduct, from: f.producer, to: f.consumers.map((c) => ({ to: c.to, rate: c.rate })), rate: f.rate })),
    };
  } catch {
    return null;
  }
}
const forecastPower = (idle, work, sprayExtra) => ({ idle, work, sprayExtra, idleText: fmtWatts(idle), workText: fmtWatts(work), maxText: fmtWatts(work + sprayExtra) });
/** 生成时会有几个帮手线程（预告估时用）：线程池还没开时照 makePool 的条件猜，开不了、没回音就是单线程 */
const helperCount = () => (pool ? (pool.checked && !pool.ok ? 1 : pool.size) : pool === false || !helperUrl || threads < 2 || typeof Worker === 'undefined' ? 1 : threads);

/**
 * 有带产线排一张（整张，或跨线图的线南、线北一块）的 routeOptions：照页面的设置。more：再加、改的几项
 * （压到 50 行以内时的 maxHeight、maxAspect，跨线图每块的 maxHeight、westItems……，见 tallHigh、crossRun）
 */
function routeOf(p, more = null) {
  const { belt, ...capMore } = capOptions(p);
  return {
    belt,
    sorter: Number(p.sorter),
    maxAspect: aspectCap(p),
    maxWidth: null, // 宽、长跟着「建设纬度」走（规划器按纬度区封顶，plan/index.js）
    maxHeight: null,
    ...(p.core ? { core: p.core } : {}), // 内核 master / typeset / auto（src/plan/index.js 的 planCore），页面上没有开关；不写按档位（EFFORT 的 core）
    // 传送带重走（src/plan/reroute.js）：各档都开，只重走挑中的那张、哪一项都不比原来差才换上
    reroute: true,
    ...(earlyGame(p) ? { noLift: true } : {}), // 全部选最低配置：当作没解锁超级磁场（自动集装机在 capOptions 里）
    ...capMore, // pilers、sorterStack，见 capOptions
    ...(pilerTechOf(p) > 0 ? { pileTech: pilerTechOf(p) } : {}), // 「集装分拣器改良」等级（以后按它算分拣器速度，现在规划器还不读），没研究时不写
    ...more,
  };
}
// 无带、一塔一物、消耗页阵列的「共享一格」都照「每站一格」出。
const warpersOn = (p) => p.warper === '1' || p.warper === 'shared';
/** 物流站的设置（同 routeOf，planLine 的 station） */
function stationOf(p) {
  if (!p.station) return null;
  const type = p.station === 'pls' ? 'pls' : 'ils';
  const slots = { warper: type === 'ils' && p.warper === '1', keepFree: Number(p.spray || 0) > 0 };
  if (shareWarpers(p)) slots.sharedWarper = true;
  return { type, place: p.station === 'ils-side' ? 'side' : 'edge', stack: Number(p.pile || 1), slots };
}

/** 预检通过且没有自定义站设置时，建筑数据原样保留，只补最终蓝图头和校验码。 */
function planBlueprint(plan, calc, p, checked) {
  const text = blueprintText(plan.layout, calc.label);
  const icons = calc.targets.map((t) => t.itemId);
  if (checked) {
    const end = checked.str.indexOf('"');
    const head = checked.str.slice(0, end).split(',');
    // 简头第 2..6 项都是 0，照 emitBlueprint 的顺序填前五个目标。
    for (let i = 0; i < Math.min(5, icons.length); i++) head[2 + i] = icons[i];
    const str = relabelBlueprint(head.join(',') + checked.str.slice(end), { shortDesc: text.title, desc: text.desc });
    return { ...checked, str };
  }
  const parts = lineParts(plan.layout, p);
  const { str, issues } = emitBlueprint(plan.graph, plan.layout, { belt: Number(p.belt), sorter: Number(p.sorter), parts, ...text, targetId: calc.targetId, icons, stationPrefs: p.stationPrefs });
  return { str, issues, parts, check: checkPlanBlueprint(str, calc, p, plan.layout) };
}

// 传送带和布局仍按原有低科技条件省料。开关只影响出图时的分拣器，旧方案没有这个字段。
function lineParts(layout, p) {
  const economy = economyOf(p);
  if (!economy && !p.autoSorter) return null;
  return economyParts(layout, Number(p.belt), Number(p.sorter), ROUTE_DEFAULTS.headroom, { economy, autoSorter: p.autoSorter });
}

function carvedCheck(plan, calc, p) {
  // 出图要逐根选档的（前期线、自动使用低一级分拣器），裁剪时验过的那份没选档，不能直接用
  if (p.carve !== true || p.autoSorter || economyOf(p)) return;
  return takeCarveCheck(plan.graph, plan.layout, {
    belt: Number(p.belt), sorter: Number(p.sorter), stationPrefs: p.stationPrefs,
    noTech: earlyGame(p), zone: calc.zone ? freeZone(calc.zone) : null, edgePorts: edgePortsOf(p),
  });
}

function shareWarpers(p) {
  return p.warper === 'shared' && p.station && p.station !== 'pls';
}
function checkPlanBlueprint(str, calc, p, L) {
  // 最低配置按没解锁超级磁场的存档查；按选的那档查（不查图高）
  const shared = shareWarpers(p) ? { requireWarpers: true, missingWarpers: L.missingWarpers } : null;
  return checkBlueprint(str, { noTech: earlyGame(p), zone: calc.zone ? freeZone(calc.zone) : null, edgePorts: edgePortsOf(p), ...shared });
}

/** 排一张：搜索、出蓝图、检查，整理成页面要的结果（more：routeOptions 再加、改的几项，同 routeOf） */
async function planOne(calc, p, helpers, effort, restarts, onRound = null, preview = null, more = null) {
  const myId = activeId; // 这一份的编号（排的时候 activeId 可能换成后来的一份：暂停着的被新的一份停掉时）
  let plan;
  let options;
  let once;
  try {
    options = {
      ...effort,
      restarts,
      // 「蓝图长宽比」N：排版内核往宽 : 长 = N : 1 排（aspectTarget，覆盖档位默认的 16:9），长边比短边的上限 aspectCap 所有内核都守
      ...(p.aspect ? { aspectTarget: Number(p.aspect) } : {}),
      routeOptions: routeOf(p, more),
      ...(economyOf(p) ? { economy: true } : {}), // 只在收尾和出图选档时用，不改变搜索参数
      ...(p.carve === true ? { carve: true, carveStationPrefs: p.stationPrefs } : {}),
      station: stationOf(p),
      power: p.power || null,
      orient: p.orient || 'h',
      onRound,
      // 同样的输入再点一次「生成蓝图」换一个种子（app.js 记这是第几次）；第一次用规划器默认的种子，和命令行一样
      ...(p.again > 0 ? { seed: 7 + AGAIN_SEED * p.again } : {}),
    };
    if (preview) {
      options.snapshotMs = 500; // 实时预览：每半秒报一次步数（实测估时用），这一轮最好那张换了才带图、最多一秒一份
      if (!helpers) {
        // 单线程回退：就地装快照钩子（多线程时帮手线程自己装，见 onmessage 的 task 分支）
        const st = { last: 0, bestRef: null, space: null };
        options.onSnapshot = (snap) => preview.take({ gen: 1, options }, snapshotPayload(snap, st));
      }
    }
    once = async (o) => {
      try {
        return helpers ? await planLineAsync(calc, o, helpers) : planLine(calc, o);
      } catch (e) {
        if (!helpers || e.item || cancelled.has(myId)) throw e; // 取消本轮生成停掉的：不再重来
        return planLine(calc, o); // 帮手线程中途出错：单线程重来
      }
    };
    plan = await once(options);
  } catch (e) {
    return { error: e.message, suggestRaw: e.item ?? null };
  }
  // 规划器觉得达标了、出蓝图后检查却没过，总时限内换种子重排（最多 3 次），留过了的那张
  let checked;
  if (effort.untilTarget) {
    const blueprintOk = (pl) => {
      checked = carvedCheck(pl, calc, p);
      if (checked) return true;
      // 换种子前只出原来的简头。提前算标题和说明可能耗掉重排所剩的时间。
      const parts = lineParts(pl.layout, p);
      const { str, issues } = emitBlueprint(pl.graph, pl.layout, { belt: Number(p.belt), sorter: Number(p.sorter), parts });
      if (issues.length) return false;
      const check = checkPlanBlueprint(str, calc, p, pl.layout);
      if (!check.ok) return false;
      if (p.stationPrefs == null) checked = { str, issues, check, parts };
      return true;
    };
    const stopAt = Date.now() + effort.untilTarget.maxMs - (plan.ms ?? 0);
    for (let k = 1; k <= 3 && plan.targetMet && !blueprintOk(plan) && stopAt - Date.now() > 5000; k++) {
      try {
        // 重排只能用总时限剩下的时间（不然每次重排又领一份完整的时限）
        const again = await once({ ...options, seed: (options.seed ?? 7) + 4099 * k, untilTarget: { maxMs: Math.max(0, stopAt - Date.now()) } });
        if (again.targetMet) plan = keepResume(again, { ...again, ms: (plan.ms ?? 0) + (again.ms ?? 0) });
      } catch {
        break;
      }
    }
  }
  const d = describePlan(plan, calc, p, effort, helpers ? helpers.size : 1, checked);
  // 记住这一张，页面点「继续优化」时接着它搜（improve）；被取消、后来又开了别的一份的不记
  if (!cancelled.has(myId) && activeId === myId && canPlanMore(plan)) {
    plan.resume.options = options; // 预检不通过换过种子，也从这次生成原定的种子和时限出发
    lastLine = { id: myId, plan, calc, p, effort, d, n: 0 };
  }
  return d;
}

// ---------- 高纬度的大图：压到 50 行以内，或跨 46.8° 线出两区图（src/plan/crossplan.js） ----------
// 用户 12/10：「现在高纬度就直接改成你做的这个方案」（方案写在 docs/decisions.md）。选高纬度时先照常排一张（图高不封顶）：
// 不高于 50 行的照旧。高于 50 行的贴不进 46.8° 线以南那条带（28.8°~46.8°），只能贴在赤道附近，这时估一下压到 50 行以内会拉多长：
// 不太长就封 50 行再排一张，排得下、长宽比守得住就用它；不然出跨线图（线南最多 50 行、线北最多 25 行，两块一样长）。
// 跨线也不成的照旧出那张高的，写清只能贴在赤道附近
/** 高于这么多行的图贴不进 46.8° 线以南那条带 */
const CROSS_ROWS = 50;
/** 页面没设长宽比上限时，照这个长宽比估压不压得进 50 行、要不要直接跨线，压的时候也尽量不超过它 */
const SQUASH_ASPECT = 2;
/** 压出来的那张长宽比不超过这个就用，不再另排跨线图（用户 2026/12/22 从 2 放宽：70×30 排成了却换成大六成的跨线图）。页面设了上限的照页面的 */
const SQUASH_KEEP = 3;
/** 估压到 50 行以后的长宽比：这张的面积铺成 50 行、再乘这个（14 条测试线实际是估的 1.1~1.5 倍）；估的超过上限不试压，直接跨线 */
const SQUASH_SPREAD = 1.3;
/**
 * 跨线那步的用时大约是排一张的预计（est）的几倍，进度条照它估。12/15 先估后排以后，62 条高纬线（35 条没调过的 × 2 个种子加 27 条调参的，4 线程）
 * 中位 1.5 倍、四分之三 2.2~2.5 倍（12/11 原来的排法中位 1.9、四分之三 5.0，那时取 3）
 */
const CROSS_TIME = 2;
const CANCELLED = '已取消本轮生成。';
/** 估几座物流站要看的选项（height-search.js 的 preferCross） */
const crossStations = (p) => ({ ...routeOf(p), externalStack: Number(p.pile || 1), stationSlots: stationOf(p).slots });
/** 换到下一步（压 50 行、跨线）：进度条照这一步重新估，状态栏写在做什么（页面 setBusy 的计时器） */
const stageMsg = (id, stage, est, drawn = false) => self.postMessage({ type: 'progress', id, stage, est, reest: true, search: null, finish: null, round: 0, ...(drawn ? { drawn } : null) });

/** 高纬度排出来高于 50 行的（d：describePlan 的结果）：压到 50 行或跨线，都不成出 d、写上只能贴在赤道附近（tall） */
async function tallHigh(d, ctx) {
  const { p, calc, helpers, effort, restarts, id, t0, est } = ctx;
  const ms = () => performance.now() - t0;
  // 「继续优化」接着的那张（planOne 记的）：压 50 行那张没用上、照旧出高的这张时退回这张
  const first = lastLine?.id === id ? lastLine : null;
  const tall = { width: d.metrics.width, height: d.metrics.height };
  const cap = aspectCap(p) ?? SQUASH_ASPECT;
  const keep = aspectCap(p) ?? SQUASH_KEEP;
  const used = () => ms() / 1000;
  const one = (est.search + est.finish) * est.segs;
  if (((tall.width * tall.height) / CROSS_ROWS ** 2) * SQUASH_SPREAD <= cap) {
    stageMsg(id, '图太高，压到 50 行以内再排一张', used() + one);
    const s = await planOne(calc, p, helpers, effort, restarts, null, null, { maxHeight: CROSS_ROWS, maxAspect: cap });
    if (cancelled.has(id)) return { error: CANCELLED };
    const m = s.metrics;
    const why = s.error ? s.error : !s.feasible ? '不可行' : !s.check.ok ? `检查没过：${s.check.errors[0] ?? ''}` : m.height > CROSS_ROWS ? `还有 ${m.height} 行` : Math.max(m.width / m.height, m.height / m.width) > keep ? `长宽比超过 ${keep}` : null;
    console.info(`[dsp-handcraft] 高纬度：图 ${tall.width}×${tall.height} 太高，压到 50 行以内${s.error ? '' : ` 排成 ${m.width}×${m.height}`}，${why ? `不用（${why}）` : '用这张'}`);
    if (!why) return { ...s, ms: ms(), squash: { from: tall } };
    if (first) lastLine = first;
  }
  // 跨线图的两块要接物流站（块间物品之外的原料、产物进出站）；不接站的线不跨
  let c = null;
  if (p.station) {
    c = 'prior' in ctx ? ctx.prior : await tryCross(ctx);
    if (cancelled.has(id)) return { error: CANCELLED };
    if (c && !c.failed) {
      // 出了跨线图：「继续优化」接不上（它接着整张那份搜），后台记着的那张清掉
      if (lastLine?.id === id) lastLine = null;
      return { ...c, ms: ms(), cross: { ...c.cross, from: tall } };
    }
  }
  return { ...d, ms: ms(), tall: { rows: tall.height, ...(c?.failed ? { cross: c } : null) } };
}

async function tryCross(ctx) {
  const { id, t0, est } = ctx;
  const one = (est.search + est.finish) * est.segs;
  stageMsg(id, '图太高，分成两块跨 46.8° 线', (performance.now() - t0) / 1000 + one * CROSS_TIME);
  try {
    return await crossRun(ctx);
  } catch (e) {
    if (!cancelled.has(id)) console.warn('[dsp-handcraft] 跨线图出错：', e);
    return null;
  }
}

/**
 * 跨线图（src/plan/crossplan.js 的 planCross，同命令行 tools/cross-line.mjs --seam-legs）：每块交给帮手线程排（planLineAsync，没有帮手线程时单线程），
 * 每块的选项照页面的设置（routeOf、stationOf，长宽比不封：两块一样长由 planCross 管）。planCross 的 ok 才用：挑中那轮自己成了（两块都可行、两区不超过带的行数）、最后那串检查都过。
 * 结果同无带蓝图那样带建筑表（页面照无带的画法画，线北的列按实际宽度拉宽 800 / 600 倍），多一个 cross：{ south、north 两区的宽高, mid、west 中间过线、走西边的物品种数, rounds 排的各轮 }。
 * 没出图时返回 { failed（为什么）, rounds }。rounds：[{ pass（mid 中间过线 / west 都走西边 / null 只排了一遍）, k, shape 给没给宽度, ok, ratio 两区宽比, bbox、sum 外框、两区面积（线南的格）, chosen, ms 这轮用时, blocks 含重试的实际排块次数, reused 复用次数 }]
 */
async function crossRun(ctx) {
  const { p, targets, frac, pool: helpers, effort, restarts, id } = ctx;
  const whole = lineInput(p, targets, frac);
  const calc = calculateLine(whole);
  const { planCross } = part('cross');
  const c0 = performance.now();
  const starts = []; // 每轮开始的时刻（毫秒，从跨线开始算）和取块次数
  const r = await planCross(whole, {
    fitFirst: p.fitFirst === true,
    stopConnected: p.stopConnected !== false, // 调整过段头后已接通、排齐就不再补排高架（12/15 实验 A，默认开；传 false 关）
    aim: p.aim !== false, // 先估宽再排（plan/crossaim.js）；传 false 照原来的轮次排
    rowTight: p.rowTight !== false, // 格子够宽的行把工厂排紧（gamedata.js 的 rowTight）
    partsOf: (layout) => lineParts(layout, p),
    stationPrefs: p.stationPrefs,
    onBlock: (reused) => {
      const work = starts.at(-1);
      if (reused) work.reused++;
      else work.blocks++;
    },
    onRepeat: () => {
      // 重复的失败轮不进 rounds。把已经花的时间和取块次数算在这一遍的末轮，后面的轮次仍对齐。
      const repeat = starts.pop();
      const last = starts.at(-1);
      last.blocks += repeat.blocks;
      last.reused += repeat.reused;
    },
    checkCancelled: () => {
      if (cancelled.has(id)) throw new Error(CANCELLED); // 命中存好的块时也查
    },
    planBlock: (c, o) => (helpers ? planLineAsync(c, o, helpers) : planLine(c, o)),
    blockOptions: (more, { split }) => ({
      ...effort, ...(effort.relay ? { relay: CROSS_RELAY } : null), restarts, routeOptions: routeOf(p, { maxAspect: null, ...more }), station: stationOf(p), power: p.power || null, orient: 'h',
      // 两区已有可拼的方案时，只对指定宽度的补排块提前结束重试（frameStop: false 关掉）。没定宽的块仍可按原参数命中缓存
      ...(p.frameStop !== false && (split.shape || split.again) && more.rowWidth ? { frameStop: true } : null),
    }),
    log: (line) => {
      const m = /^第 (\d+) 轮/.exec(line);
      if (!m) return;
      starts.push({ start: performance.now() - c0, blocks: 0, reused: 0 });
      self.postMessage({ type: 'progress', id, stage: `分成两块跨 46.8° 线：第 ${m[1]} 轮` });
    },
    name: calc.targets.map((t) => t.name).join('、'),
    belt: Number(p.belt),
    sorter: Number(p.sorter),
    seed: p.again > 0 ? 1 + AGAIN_SEED * p.again : 1,
    seamLegs: true,
    // 夹带增叠后只有两组时，唯一切法可能被面积占比筛掉。两组间只送一种料，直接走西边主干。
    ...(calc.sideLabSplit && calc.units.length === 2 ? { k: 1, mid: false } : null),
  });
  // 排了哪几轮、各用多久、挑了哪轮（控制台一行，结果里也带着；排查慢和挑法用）
  const end = performance.now() - c0;
  const rounds = r.passes.flatMap((x) => x.balance.rounds.map((q) => ({ pass: x.name === '都走西边' ? 'west' : x.name ? 'mid' : null, k: q.k, shape: !!q.shape, ok: q.ok, ratio: Number.isFinite(q.ratio) ? Math.round(q.ratio * 100) / 100 : null, bbox: Number.isFinite(q.bbox) ? q.bbox : null, sum: Number.isFinite(q.sum) ? q.sum : null, chosen: q.chosen })));
  rounds.forEach((q, i) => {
    const { start, blocks, reused } = starts[i];
    q.ms = Math.round((starts[i + 1]?.start ?? end) - start);
    q.blocks = blocks;
    q.reused = reused;
  });
  const pick = rounds.findIndex((q) => q.chosen);
  console.info(`[dsp-handcraft] 跨线图：排了 ${rounds.length} 轮 ${(end / 1000).toFixed(1)} 秒（${rounds.map((q) => `${(q.ms / 1000).toFixed(1)}${q.ok ? '' : '✗'}`).join(' ')}），${pick >= 0 ? `用第 ${pick + 1} 轮` : '没有能用的'}${r.ok ? '' : `，不出（${r.why ?? '检查没过'}）`}`);
  if (!r.ok) return { failed: r.why ?? '检查没过', rounds };
  const band = crossBands(['mid', 'high']);
  const str = askedLabels(r.str, calc, p);
  const cfg = stationCfg(str);
  const shown = r.split.rates ? halvesCalc(calc, r.split) : calc;
  const line = lineOfCalc(shown, flatEnergy(shown, fromStr(str).buildings, cfg));
  // 两块各做各的：两块各有成品出口，监测器各按那一块做的份额设，共用信标
  const shares = r.split.rates ? [r.split.rates.south, r.split.rates.north].map((x) => x / (r.split.rates.south + r.split.rates.north)) : null;
  const { blueprint, energy } = withBeacon(str, line, p, { zones: [band.south, band.north], shares });
  const look = inspectBlueprint(blueprint, false);
  // 46.8° 线在图上的位置：线北那区摞在线南上面（inspectBlueprint 照区的锚点往上抬），线在两区交界那半格
  const seam = fromStr(r.str).areas[1].anchorLocalOffset.y - 0.5;
  const stretch = [1, band.south.cells / band.north.cells];
  const buildings = look.buildings.map((b) => (b.area ? { ...b, at: b.at.map(([x, y, z]) => [x * stretch[b.area], y, z]) } : b));
  const res = r.best.result;
  return {
    target: calc.target,
    rate: calc.rate,
    title: calc.targets.map((t) => `${t.name} ${t.rate}/分`).join(' + '),
    threads: helpers ? helpers.size : 1,
    feasible: true,
    buildings,
    check: { ok: true, errors: [], warnings: r.checks.areas.warnings },
    text: blueprint,
    blueprint,
    stationCfg: cfg,
    energy,
    made: madeOf(shown, p.spare),
    ...extraOf(shown, p),
    zone: null,
    lat: zoneInfo('high'),
    cross: {
      south: r.areas.south, north: r.areas.north, seam, ...(r.long ? { long: true } : null), ...(r.split.rates ? { northShare: Math.round((100 * r.split.rates.north) / (r.split.rates.north + r.split.rates.south)) } : null), mid: res.mid?.length ?? 0, west: res.mid ? res.west.length : r.split.crossing.length, rounds,
      ...(shareWarpers(p) && { warper: sharedWarperInfo(cfg, res.warperNotes) }),
    },
  };
}

// 首图用到 2 秒时，10 秒里从头至多排 5 遍，改从手里这张接着搜。留出最后一段收尾的余量。
const IMPROVE_MS = 10000;
const MORE_LONG_MS = 28000;
let lastLine = null; // { id, plan, calc, p, effort, d 页面上那张的结果, n 继续优化过几次 }
async function improve(id, ms) {
  const m = lastLine;
  if (!m || !canPlanMore(m.plan)) return { none: true };
  m.undo = null; // 页面能再点，说明上一次的结果它收下了（取消了的话 cancel 先到、已经退回去了）
  const restart = m.d.ms < IMPROVE_MS / 5;
  const until = ms == null; // 没进步就一直搜，页面点「停下」才收；测试给了 ms 的到点就交
  ms ??= restart ? IMPROVE_MS : MORE_LONG_MS;
  self.postMessage({ type: 'progress', id, est: ms / 1000 });
  engineApply(); // 同 run()
  const pool = await poolReady();
  if (cancelled.has(id)) return { error: '已取消本轮生成。' };
  activeId = id;
  if (pool) pool.onProgress = null; // 不出实时预览
  const onRound = (r) => self.postMessage({ type: 'progress', id, round: r.round, best: r.space, feasible: r.feasible, tried: r.tried, over: r.over });
  let shown = null;
  // 换之前出蓝图、做独立检查：没过就当没找到
  const accept = (next) => {
    const d = describePlan(next, m.calc, m.p, m.effort, pool ? pool.size : 1);
    if (!d.check.ok || !d.feasible || !d.validate.ok) return false;
    // 继续优化不会重走 tallHigh 的收高、跨线流程，不能把一张能贴的图换成超高的。
    if (beltZoneOf(m.p) === 'high' && m.d.metrics.height <= CROSS_ROWS && d.metrics.height > CROSS_ROWS) return false;
    // 试跑过的：换上的那张不能产得更少
    if (m.d.flow && engineMode() === 'rust') { // 关了「Rust 加速」就不试跑，和以前一样
      const flow = flowHere(d, m.p);
      if (!flow || flow.share < m.d.flow.share) return false;
      d.flow = flow;
    }
    shown = d;
    return true;
  };
  let next;
  const hold = {};
  const halted = () => stopped.has(id);
  try {
    next = await planMoreAsync(m.plan, { ms, restart, until, hold, onRound, accept, cancelled: () => cancelled.has(id) || halted() || lastLine !== m }, pool);
  } catch (e) {
    if (cancelled.has(id)) return { error: '已取消本轮生成。' };
    if (!halted()) return { error: e.message };
  }
  // 页面点了「停下」：手上这段不等，交到这时为止最好的
  if (halted() && !cancelled.has(id) && lastLine === m) {
    next = hold.finish();
    next.improve.stopped = true;
  }
  if (cancelled.has(id) || lastLine !== m) return { error: '已取消本轮生成。' };
  // 结果和取消可能交错，迟到的 cancel 也要能连图和种子一起退回去。
  m.undo = { id, plan: m.plan, d: m.d, n: m.n };
  m.n++;
  const improve = { ...next.improve, n: m.n };
  m.plan = next; // 没换时也要记：种子接着往后编（下一次不重复这一次搜过的）
  // 没换：只回 improve，页面只改状态栏（不再把整份结果克隆一遍）
  if (!improve.changed) return { improve };
  m.d = { ...shown, ms: m.d.ms };
  return { ...m.d, improve };
}

/**
 * 蓝图里各座物流站的设置（页面点站看简介、在简介里改）：存储格（物品、本地 / 星际 0 仓储 1 供应 2 需求、上限）、
 * 12 个站口（dir 1 出站 2 进站、接第几格）、出货叠几层；顺序和图上 T1、T2… 一样（出蓝图时按 layout.stations 的顺序放）
 */
const isStation = (b) => b.itemId === 2104 || b.itemId === 2103;
function stationCfg(str) {
  try {
    return fromStr(str).buildings.filter(isStation).map((b) => ({
      type: b.itemId,
      storage: b.parameters.storage.map((x) => ({ itemId: x.itemId, localRole: x.localRole, remoteRole: x.remoteRole, max: x.max })),
      slots: b.parameters.slots.map((x) => ({ dir: x.dir, storageIdx: x.storageIdx })),
      pilerCount: b.parameters.pilerCount,
      set: stationSettings(b.parameters, b.itemId), // 整站设置：充能功率、路程、起送量…
    }));
  } catch {
    return [];
  }
}
/** 按出图的站口数共享翘曲器的站，跨线图两块一起数。接收翘曲器的入口不指向货格。 */
function sharedWarperInfo(cfg, notes = []) {
  const linked = cfg.filter((st) => st.slots.some((sl) => sl.dir === 2 && sl.storageIdx === 0)).length;
  return { n: cfg.filter((st) => st.storage.some((x) => x.itemId === 1210)).length, of: cfg.length, linked, notes };
}
/** 分馏阵列自带的站（照原图，不经 emitBlueprint）：翘曲器格、增产剂格也按存过的设置改 */
function withPrefs(str, prefs) {
  if (!prefs?.warper && !prefs?.spray && !prefs?.station) return str;
  const bp = fromStr(str);
  for (const st of bp.buildings.filter(isStation))
    for (const x of Object.assign(st.parameters, stationSettings(prefs.station, st.itemId)).storage) {
      const k = x.itemId === 1210 ? 'warper' : [1141, 1142, 1143].includes(x.itemId) && (x.localRole === 2 || x.remoteRole === 2) ? 'spray' : null;
      if (k && prefs[k]) {
        Object.assign(x, prefs[k]);
        // 只用星际需求的存档切到行星内站，增产剂改由本地送来。
        if (st.itemId === 2103 && k === 'spray' && x.remoteRole === 2) x.localRole = 2;
      }
    }
  return toStr(bp);
}
/**
 * 看一张蓝图（无带蓝图，handoff.js 的 beltless）：解开、独立检查，给页面画图要的那点东西；不排、不改蓝图。
 * buildings 每个建筑：编号、物品、两头坐标 [x, y, z]、朝向、下游 out / 上游 in（建筑编号，没有是 -1）、配方出得最多的那样产物（等离子精炼画精炼油）、
 * 分拣器筛的物品、带子上的标签物品
 */
function inspectBlueprint(str, checkWith = null) {
  const bp = fromStr(str.trim());
  // checkWith：{ text, zone } 独立检查查这一张、按这一档纬度查（无带蓝图：画图照没平移的，查照写上区域大小、平移过的）；
  // { text, zones } 跨线蓝图按区查（checkAreas，每个区按自己那条带）；false 不查（跨线图：planCross 查过了），check 为 null
  const check = checkWith === false ? null : !checkWith ? checkBlueprint(str) : checkWith.zones ? checkAreas(checkWith.text, checkWith.zones) : checkBlueprint(checkWith.text, checkWith.zone ? { zone: checkWith.zone } : {});
  // 跨线蓝图：区里的坐标从区的左下角算，画图时往北的区往上摞（加上南边各区的高）
  const lift = [];
  for (const a of bp.areas) lift[a.index] = a.parentIndex < 0 ? 0 : lift[a.parentIndex] + a.anchorLocalOffset.y;
  const productOf = (id) => {
    if (!(id > 0)) return 0;
    try {
      const outs = recipeOf(id).outputs;
      return outs.reduce((a, x) => (x.count > a.count ? x : a), outs[0]).id;
    } catch {
      return 0; // 这边没有的配方：图上不画产物图标
    }
  };
  const buildings = bp.buildings.map((b) => ({
    index: b.index,
    itemId: b.itemId,
    at: b.localOffset.map((o) => [o.x, o.y + (lift[b.areaIndex ?? 0] ?? 0), o.z]),
    yaw: b.yaw?.[0] ?? 0,
    out: b.outputObjIdx,
    in: b.inputObjIdx,
    product: productOf(b.recipeId),
    filter: b.filterId || 0,
    label: b.parameters?.iconId || 0,
    area: b.areaIndex ?? 0, // 第几区（跨线图：0 线南、1 线北）
  }));
  return { buildings, check: check && { ok: check.ok, errors: check.errors, warnings: check.warnings } };
}

/** 在简介里改了第 k 座站的存储格（storage[i] 为空的那格不动）、整站设置（set，整张图的站都改）：改这张蓝图里的参数，重出字符串 */
/** edits：{ 第几座站: { 物品 ID: { localRole, remoteRole, max } } }（无带蓝图面板里改过的格子） */
function withEdits(str, edits) {
  if (!edits || !Object.keys(edits).length) return str;
  const bp = fromStr(str);
  bp.buildings.filter(isStation).forEach((st, k) => {
    for (const x of st.parameters.storage) if (x.itemId && edits[k]?.[x.itemId]) Object.assign(x, edits[k][x.itemId]);
  });
  return toStr(bp);
}
function patchStation({ str, k, storage = [], set = null }) {
  const bp = fromStr(str);
  const all = bp.buildings.filter(isStation);
  const st = all[k];
  if (!st) throw new Error('找不到这座物流站');
  const chargeLine = () => beaconCharge(fmtWatts(all.reduce((w, b) => w + stationChargeW(b.itemId, b.parameters), 0)), beaconPack);
  const prev = set?.workEnergyPerTick != null ? chargeLine() : null;
  if (set) for (const b of all) Object.assign(b.parameters, stationSettings(set, b.itemId));
  if (prev) replaceBeaconLine(bp, prev, chargeLine());
  storage.forEach((x, i) => {
    if (!x || !st.parameters.storage[i]?.itemId) return;
    Object.assign(st.parameters.storage[i], { localRole: x.localRole, remoteRole: x.remoteRole, max: x.max });
  });
  const out = toStr(bp);
  const cfg = stationCfg(out);
  return { blueprint: out, stationCfg: cfg, ...(set?.workEnergyPerTick != null ? { charge: stationCharge(cfg) } : null) };
}

/**
 * 陡坡的步数：相邻两节不在同一格、一格升降超过半层（要超级磁场，docs/game-rules.md 第 34、38 条）。
 * 带子和 beltStats（src/plan/reroute.js）一样：每条链的主链和劈开的那半、增产剂带、翘曲器带
 */
function steepSteps(L) {
  const runs = [];
  for (const ch of L.chains) {
    const t = chainTiles(L, ch);
    runs.push(t.main, ...t.extra);
  }
  for (const pl of L.proLines || []) runs.push(pl.cells);
  for (const w of L.warperLinks || []) runs.push(w.cells);
  let n = 0;
  for (const t of runs)
    for (let k = 1; k < t.length; k++) {
      const [a, b] = [t[k - 1], t[k]];
      if ((a[0] !== b[0] || a[1] !== b[1]) && Math.abs((b[2] ?? 0) - (a[2] ?? 0)) > 0.5 + 1e-6) n++;
    }
  return n;
}

/**
 * 这张蓝图里每组工厂做了什么、从外面接了什么（游戏 ID、每分钟），量产计算器把它记成「已完成」，设备、配方照这张写（见 handoff.js）。
 * 一组做几样的（shared）台数只记在第一样，group 相同；研究站按台数（不按叠数）
 */
/**
 * 两块各做各的（plan/crossline.js 的 splitHalves）：每块各自取整，一组工厂比整条线算的多 0~1 台。用电、信标、产物表上的台数照两块加起来，
 * 产量、进出料还是整条线的
 */
function halvesCalc(calc, split) {
  const parts = ['south', 'north'].map((s) => calculateLine(split[s].input));
  const key = (u) => `${u.recipeId}|${u.factoryId}|${u.itemId}`;
  const sum = (u, f) => parts.reduce((a, c) => a + (c.units.find((v) => key(v) === key(u))?.[f] ?? 0), 0);
  const sorterFit = parts.flatMap((c) => c.sorterFit ?? []); // 两块各自分摊的，整条线那份不作数
  return { ...calc, sorterFit, units: calc.units.map((u) => (u.recipeId ? { ...u, count: sum(u, 'count'), ...(u.labs != null ? { labs: sum(u, 'labs') } : null) } : u)) };
}

function madeOf(calc, spare = 1) {
  const rate = (u, id) => calc.flows.reduce((a, f) => (f.from === u.id && f.itemId === id && !f.byproduct ? a + f.rate : a), 0) / spare;
  const parts = calc.units
    .filter((u) => u.recipeId)
    .flatMap((u, group) => [u.itemId, ...(u.shared ?? [])].map((id, k) => ({ id, rate: rate(u, id), factory: u.factoryId, count: k ? 0 : (u.labs ?? u.count), recipe: u.recipeId, spray: u.spray?.mode ?? null, group })));
  const supplied = calc.raw.map((r) => ({ id: baseItem(r.itemId), rate: r.rate / spare }));
  return { parts, supplied };
}

/** 规划结果 → 页面要的结果：出蓝图、独立检查、各种数字和说明 */
function describePlan(plan, calc, p, effort, threadCount, checked) {
  const L = plan.layout;
  checked ??= carvedCheck(plan, calc, p);
  const v = checked?.v ?? validate(plan.graph, L);
  const { str: planned, issues, check, parts } = planBlueprint(plan, calc, p, checked);
  const str = askedLabels(planned, calc, p);
  const labels = groupLabels(plan.graph.groups); // 图例的字母和图上一样（熔炉用小写字母）
  const noStation = !L.stations?.length; // 没站就没有站配置、也不加信标，省两次解码
  const bs = beltStats(L); // 带子量，和重走守门同一个口径（src/plan/reroute.js）
  const cfg = noStation ? [] : stationCfg(str);
  const line = lineOfCalc(calc, energyOf(calc, L, p, parts?.sorterCounts, cfg));
  const { blueprint, energy, monitors } = noStation ? { blueprint: str, energy: line.energy } : withBeacon(str, line, p);
  const names = (map, fallback) => map?.size ? [...new Set(map.values())].sort().map((id) => ITEMS.get(id)?.name).join('、') : ITEMS.get(fallback)?.name;
  return {
    target: calc.target,
    rate: calc.rate,
    title: calc.targets.map((t) => `${t.name} ${t.rate}/分`).join(' + '),
    ms: plan.ms,
    threads: threadCount,
    // 达没达标和页面上的「检查通过」同一个标准：可行、独立检查和出蓝图都没问题，再加利用率到这一档
    goal: { met: plan.targetMet !== false && !!L.feasible && check.ok && !issues.length, space: L.space.space, target: plan.effectiveTargetSpace ?? effort.targetSpace, feasible: !!L.feasible, rounds: plan.searchRounds, stalled: !!plan.stalled },
    metrics: {
      ...blueprintSize(L), // 竖排时出出来的蓝图转了 90°，宽长对调
      orient: plan.orientTried?.length > 1 || plan.orient === 'v' ? { used: plan.orient, alt: plan.orientAlt ? { ...plan.orientAlt, ...(plan.orientAlt.rotated ? { width: plan.orientAlt.height, height: plan.orientAlt.width } : {}) } : null } : null,
      area: L.area,
      belts: L.belts,
      sorters: L.sorters,
      sorterCounts: parts?.sorterCounts ?? { [p.sorter]: L.sorters },
      factories: L.factories,
      airBelts: L.airBelts,
      lifted: bs.lifts, // 原地竖直升降的节数（垂直传送带）
      steep: steepSteps(L), // 一格升一层的陡坡几步；这两样都要超级磁场
      noLift: !!L.noLift, // 按没解锁超级磁场出的图（earlyGame）：升降都是坡，页面不提垂直传送带
      maxLevel: bs.top,
      reroute: L.rerouteGuard ?? null, // 传送带重走的守门：试了几次、第几次换上、没换上的原因、用时（控制台的规划细节写一行）
      roads: L.roads,
      fill: L.fill,
      space: L.space,
      longestBelt: L.longestBelt,
      sorterLengths: L.sorterLengths,
      target: plan.effectiveTargetSpace ?? plan.targetSpace,
      searchRounds: plan.searchRounds,
      stationFallback: !!plan.stationFallback,
      // 出图的是哪个内核（p.core 写明的为准，不写按档位）；auto 换过的 coreSwitch 记着排版内核搜了几段、热启动没有（warm）
      core: plan.coreSwitch ? 'master' : (p.core || effort.core) === 'auto' ? 'typeset' : p.core || effort.core || 'master',
      coreSwitch: plan.coreSwitch ?? null,
      fresh: plan.fresh ?? null, // 卡住时换新种子从头再排过（src/plan/index.js 的 planFresh）：排了几次、挑的第几次、每次的利用率
      ...(L.laneRepair ? { laneRepair: L.laneRepair } : {}),
      splitFit: calc.splitFit ?? null, // 规划前给拆带凑不齐的组多放了几台（src/plan/splitfit.js），控制台的规划细节每项写一行
      power: L.power
        ? {
            name: L.power.name,
            count: L.power.nodes.length,
            ext: Object.entries(L.power.extend).filter(([, v]) => v).map(([k, v]) => `${{ left: '左', right: '右', bottom: '下', top: '上' }[k]} ${v} 格`).join('、'),
          }
        : null,
    },
    groups: plan.graph.groups.map((g) => ({ letter: labels.get(g.id) ?? g.letter, item: g.item, factory: g.factory, count: g.count, levels: g.levels ?? 1 })),
    // 按哪片纬度排的（左栏「纬度」；页面检查栏写一句：别转 90°）
    zone: zoneInfo(calc.zone),
    byproducts: calc.byproducts.map((b) => ({ name: b.item, rate: b.rate, of: ITEMS.get(b.of).name })),
    made: madeOf(calc, p.spare),
    recipes: calc.units.filter((u) => recipeChoices(u.itemId)[0]?.id !== u.recipeId).map((u) => ({ item: u.item, recipe: u.recipe })),
    addons: {
      spray: calc.spray ? { name: calc.spray.name, rate: calc.spray.rate, units: calc.units.filter((u) => u.spray).map((u) => `${u.item}（${u.spray.mode === 'extra' ? `增产 +${Math.round((u.spray.outMul - 1) * 1000) / 10}%` : `加速 +${Math.round((u.spray.speedMul - 1) * 100)}%`}）`) } : null,
      coaters: L.coaters?.length ?? 0,
      pilers: L.pilers?.length ?? 0,
      notes: [...(L.addonNotes ?? []), ...(L.warperNotes ?? [])],
      warper: shareWarpers(p) && cfg.length > 1 ? sharedWarperInfo(cfg, L.warperNotes)
        : (L.stations || []).some((st) => st.items.some((it) => it.role === 'warper'))
        ? { n: L.stations.filter((st) => st.items.some((it) => it.role === 'warper')).length, of: L.stations.length }
        : null,
      lines: (L.proLines || []).map((pl) => (pl.station ? `物流站 ${pl.station.k + 1} 的 ${pl.station.slot} 号口` : `边缘第 ${pl.edge[1] + (L.origin?.y ?? 0)} ${L.rotated ? '列' : '行'}的入口`)),
    },
    model: withMonitors(renderModel(plan.graph, L, parts), monitors),
    ports: ports(plan.graph, L, calc, p.spare),
    stations: (L.stations || []).map((st) => ({
      ...toBlueprint(L, st.x + (L.origin?.x ?? 0), st.y + (L.origin?.y ?? 0)),
      items: st.items.map((it) => ({ name: ITEMS.get(it.itemId)?.name ?? plan.graph.items.get(it.itemId)?.name ?? String(it.itemId), role: it.role })),
      ports: st.ports.map((p) => ({ slot: p.slot, dir: p.dir, item: plan.graph.items.get(p.itemId)?.name ?? ITEMS.get(p.itemId)?.name ?? String(p.itemId) })),
    })),
    ...(L.sorterAdvice ? { sorterAdvice: { ...L.sorterAdvice, tier: fasterSorter(L.sorterAdvice.current, calc.sorterHint?.tier) } } : {}),
    ...(calc.sorterFit ? { sorterFit: calc.sorterFit } : {}),
    ...extraOf(calc, p),
    penalties: L.penalties.filter((x) => x.kind !== 'fill' && x.kind !== 'long').map((x) => ({ kind: x.kind, msg: x.msg, ...(x.bids?.length ? { bids: [...new Set(x.bids)] } : null), ...(x.item != null ? { item: baseItem(x.item) } : null), ...(x.leg != null ? { leg: x.leg } : null), ...(x.ch != null ? { ch: x.ch } : null) })).concat((L.power?.warnings || []).map((msg) => ({ kind: 'power', msg }))), // 土地利用率在「检查」里单独说；带长先不考虑
    feasible: L.feasible,
    validate: { ok: v.ok, errors: v.errors.slice(0, 10) },
    check: { ok: check.ok && !issues.length, errors: [...issues, ...check.errors].slice(0, 12), warnings: check.warnings },
    blueprint,
    stationCfg: cfg,
    parts: { belt: names(parts?.belts, BELT_IDS[Number(p.belt)] ?? 2003), sorter: names(parts?.arms, Number(p.sorter)) }, // 工厂小窗写传送带、分拣器是哪一级
    energy,
  };
}

// 模型画的是平移、旋转前的坐标。一塔一物可能复用上次的模型，不能改它的设备数组。
function withMonitors(model, monitors) {
  if (!monitors?.length) return model;
  const devices = monitors.map((monitor) => {
    const { x, y, z } = monitor.localOffset[0];
    return {
      kind: 'monitor', z: Math.round(z),
      x: (model.rotated ? model.width - 1 - y : x) - (model.origin?.x ?? 0),
      y: (model.rotated ? x : y) - (model.origin?.y ?? 0),
    };
  });
  return { ...model, devices: [...(model.devices ?? []), ...devices] };
}

// 页面已抽好号。直接调用后台的旧入口也只在开新图时抽一次，继续优化沿用这个 p。
function withMonitorIP(p) {
  if (p.beacon === '0' || validIP(p.monitorIP)) return p;
  return { ...p, monitorIP: drawMonitorIP() };
}

/** 左栏的全息信标同时管两件。接站才放，不能完整监测时仍保留信标。 */
function withBeacon(str, line, p, { towerUnits, shares = null, near = 'open', zones = [zoneFor(p)], target = line.targets.length === 1 ? line.targets[0] : null } = {}) {
  const plain = { blueprint: str, energy: line.energy };
  if (p.beacon === '0') return plain;
  try {
    const bp = fromStr(str.trim());
    if (!bp.buildings.some(isStation)) return plain;
    const cross = bp.areas.length > 1;
    const inside = cross || line.rows?.[0]?.factory === 2314;
    let beacon;
    for (const area of bp.areas) {
      const scale = monitorScale(bp, area.index, zones[area.index]);
      beacon = addBeaconTo(bp, {}, { near, areaIndex: area.index, ...scale, inside });
      if (beacon) break;
    }
    if (!beacon) return plain;
    const ip = p.monitorIP;
    const goal = monitorGoal(line, target);
    const monitors = addMonitorsTo(bp, goal, ip, zones, towerUnits, shares);
    if (monitors.length) beacon.parameters._defaultParams[6] = ip;
    const extra = beaconWatts(beacon) + monitors.length * MONITOR_W;
    const e = line.energy;
    const energy = energyTexts({ ...e, total: e.total + extra, work: e.work + extra, idle: e.idle + extra, addons: e.addons + extra });
    writeBeacon(beacon, beaconWords({ ...line, energy, ...partsOf(bp), beltless: near === 'belt' }, beaconPack));
    const blueprint = toStr(bp);
    // 普通线和跨线图在挑选时已经查过主体，这里只复查最后加入的设备。
    if (monitors.length) {
      // 一塔一物的多路都在一区；跨线图两块各做各的，两区各一台，按各自那一区的格宽查
      const errors = [];
      const placed = fromStr(blueprint);
      for (const area of new Set(monitors.map((m) => m.areaIndex ?? 0))) checkMonitors(placed, (m) => errors.push(m), monitorScale(bp, area, zones[area]), area);
      if (errors.length) return withBeacon(str, line, p, { near, zones, target: null });
    }
    if (cross && (!crossSeam(blueprint).ok || crossPower(blueprint).uncovered.length)) {
      // 另一片纬度的建筑可能越过接缝。先撤监测器，再查单独放信标能否通过。
      return monitors.length ? withBeacon(str, line, p, { near, zones, target: null }) : plain;
    }
    return { blueprint, energy, monitors };
  } catch (e) {
    console.warn('[dsp-handcraft] 全息信标没加上：', e);
    return plain;
  }
}

/**
 * 无带蓝图（量产计算器「生成无带蓝图」、无带生成）：照页面的设置算产线、拼 DSQ 无带流生成器的输入（src/beltless/input.js），出整张、重新摆放
 * （带子区、物流站照画布上拖到的地方放），解出建筑表、跑独立检查。
 * 左栏「建设纬度」：东西向按那档最窄的格（gamedata.js 的 freeZone）；一张出完、图高不封顶，区域照 DSQ 写 1×1（同 3.5.2，游戏不拦跨分割线）
 */
function beltlessRun(msg, p, targets, frac) {
  const lat = zoneFor(p);
  const opts = {
    zoneAt: msg.zoneAt,
    partShift: msg.partShift,
    station: p.station === 'ils' || p.station === 'pls' ? { type: p.station, pile: Number(p.pile) || 1, warper: p.station === 'ils' && warpersOn(p), belt: Number(p.belt) } : null,
    sorter: Number(p.sorter),
    belt: Number(p.belt),
    power: p.power,
    ...(lat ? { lat } : { wide: true }), // 没选纬度（测速那条线）照老的：化工厂、精炼厂东西向多留间距
    aspect: p.aspect ? Number(p.aspect) : undefined, // 挑机器排布宽度时往这个比例靠
    limits: { maxWidth: null, maxHeight: null, maxAspect: aspectCap(p) },
  };
  // 无带蓝图自己按 maxLabLayers 叠研究站（dsqInput 读的是总台数），不按有带的分拣器封顶
  const calc = calculate({ ...lineInput(p, targets, frac, zoneOf(p)), labSorter: null });
  const plan = dsqInput(calc, { belt: p.belt, sorter: p.sorter, labStack: p.labstack });
  const out = beltlessBlueprint(plan, opts);
  // 记住的站设置照有带的一样套上；复制时照拖到的位置重出的，面板里改过的格子再改一遍
  const text = withEdits(withPrefs(out.text, p.stationPrefs), msg.stationEdits);
  const cfg = stationCfg(text);
  const line = lineOfCalc(calc, flatEnergy(calc, fromStr(text).buildings, cfg));
  const { blueprint, energy, monitors } = withBeacon(text, line, p, { near: 'belt' });
  const look = inspectBlueprint(blueprint, lat ? { text: blueprint, zone: lat } : null);
  // 拖动整座站时，监测器跟着它骑的那条带走。
  if (out.zone?.parts) for (const monitor of monitors ?? []) {
    const at = monitor.localOffset[0];
    const belt = look.buildings.find((b) => b.itemId >= 2001 && b.itemId <= 2003 && b.at[0][0] === at.x && b.at[0][1] === at.y && b.at[0][2] === at.z);
    out.zone.parts.find((part) => part.members.includes(belt?.index))?.members.push(monitor.index);
  }
  return { ...look, text: blueprint, zone: out.zone, lat: zoneInfo(lat), copies: 1, stationCfg: cfg, energy };
}

/** 用电：数值和要显示的文字都在后台算好（页面不引游戏数据） */
function energyOf(calc, L, p, sorterCounts, cfg) {
  const e = energyTexts(powerDemand(calc, L, { sorter: Number(p.sorter), sorterCounts }), cfg);
  return { ...e, detail: `${e.byFactory.map((f) => `${f.name} ${f.count} 台 ${fmtWatts(f.watts)}`).join('、')}${e.stations ? `；物流站充电另算，最多 ${e.stationChargeText}` : ''}` };
}
/** 按蓝图逐站合计，含多座、混合站型和套用过的整站设置。充电一直单列，不加进生产用电。 */
function stationCharge(cfg) {
  const stationCharge = cfg.reduce((n, st) => n + stationChargeW(st.type, st.set), 0);
  return { stationCharge, stationChargeText: fmtWatts(stationCharge) };
}
/**
 * 用电卡片、标题栏的文字：待机、工作、喷涂另加（没喷为 null）、最大（满负荷总数）、物流站充电最多多少；
 * gens：最大用电按额定功率折成几台火力发电厂 / 微型聚变发电站 / 人造恒星（两位小数）
 */
function energyTexts(e, cfg) {
  if (cfg?.length) e = { ...e, stations: cfg.length, ...stationCharge(cfg) };
  return {
    ...e,
    text: powerText(e),
    totalText: fmtWatts(e.total),
    idleText: fmtWatts(e.idle),
    workText: fmtWatts(e.work),
    sprayText: e.sprayExtra > 0 ? fmtWatts(e.sprayExtra) : null,
    maxText: fmtWatts(e.total),
    stationChargeText: e.stationChargeText ?? fmtWatts(e.stationCharge),
    gens: generatorsFor(e.total).map((g) => ({ name: g.name, n: Math.round(g.n * 100) / 100, unit: g.name === '人造恒星' ? '座' : '台' })),
  };
}

/**
 * 分馏阵列也照左栏的长宽比上限和「建设纬度」（src/fractionate/array.js 按上限挑每份几个循环、每个循环几座；
 * 高纬度的图高、宽封在 50 行、800 格里，连着选几档时取最北那档，同 zoneOf）。
 * 一律照原图竖着出：横着放时塔距和循环两头最外面那条带都到了东西向，离开赤道就撞（game-rules 第 42 条）；
 * 竖着出的在任何纬度都能贴（array.js 的 checkArray 按最窄纬度查过）
 */
/** 「蓝图长宽比」填 N 时长边比短边的上限：N 和 1/N 大的那个（填小于 1 是竖长的） */
const aspectCap = (p) => (Number(p.aspect) > 0 ? Math.max(Number(p.aspect), 1 / Number(p.aspect)) : null);
const arrayLimits = (p) => ({ maxWidth: null, maxHeight: null, maxAspect: aspectCap(p), orient: 'v', zone: arrayZoneFor(p) });
// 地面回路没有第二种排法。旧链接即使带着方案 2，也先按这套设备能放的排。
const fractionOptions = (p) => needsGroundLoop(p) ? launchOptions(p) : arrayLimits(p);
function fractionEstimate(rate, p) {
  const spray = sprayOf(p).level;
  if (!needsGroundLoop(p) && p.fracengine === 'anneal') return annealedEstimate(rate, { spray, zone: arrayZoneFor(p) });
  const r = fractionatorArray(rate, { spray, ...fractionOptions(p) });
  if (pilerTechOf(p) >= RESTACK_FULL_TECH) restackArray(r);
  return r;
}

/** 分馏阵列退火排法（src/fractionate/anneal.js）每档的步数、重启几次（每档几秒以内） */
const EFFORT_ARRAY = { quick: { steps: 200, restarts: 1 }, normal: { steps: 300, restarts: 1 }, fine: { steps: 600, restarts: 2 } };
// 参考图不能擅自改布局或挪信标。只在替代设置下确实通过独检时，才提示玩家切换。
function checkedArray(validate, blueprint, bare, opts) {
  const check = validate(blueprint, opts);
  if (!check.ok) {
    const noBeacon = bare !== blueprint;
    const low = opts.zone?.key === 'high' && { ...opts, zone: freeZone('equator') };
    if (noBeacon && validate(bare, opts).ok) check.advice = '关掉全息信标再生成。';
    else if (low && validate(blueprint, low).ok) check.advice = '建设纬度选赤道。';
    else if (low && noBeacon && validate(bare, low).ok) check.advice = '建设纬度选赤道。关掉全息信标再生成。';
  }
  return check;
}

/** 分馏塔阵列：结果的字段和普通产线一样，页面照常画图、出检查和说明 */
function fractionRun(rate, spray = 0, limits = {}, prefs = null, anneal = null, p = null) {
  const t0 = performance.now();
  // anneal：用退火排法（物流站在上、方形左右对称；不管宽、长、长宽比上限，说明里写一句；纬度带放不下就多贴几份）
  const r = anneal ? annealedFit(rate, { spray, ...anneal, zone: limits.zone }) : fractionatorArray(rate, { spray, ...limits });
  if (anneal && (limits.maxWidth != null || limits.maxHeight != null || limits.maxAspect != null)) r.notes.push('宽度、长度、长宽比上限对新排法不起作用（这一版只排成接近方形）。');
  if (r.plan.engine !== 'loop' && p?.power === '') dropPower(r);
  if (p && pilerTechOf(p) >= RESTACK_FULL_TECH) restackArray(r);
  if (r.power !== '') coverFar(r, limits.zone);
  const model = arrayModel(r);
  const B = r.buildings;
  const isBelt = (b) => b.itemId >= 2001 && b.itemId <= 2003;
  const belts = B.filter(isBelt);
  const ground = new Set();
  const K = (x, y) => `${Math.round(x)},${Math.round(y)}`;
  for (const b of B) {
    const o = b.localOffset[0];
    const h = isStation(b) ? 3 : b.itemId === 2314 || b.itemId === 2212 ? 1 : 0;
    if (isBelt(b) && o.z > 0.25) continue;
    for (let dx = -h; dx <= h; dx++) for (let dy = -h; dy <= h; dy++) ground.add(K(o.x + dx, o.y + dy));
  }
  const area = r.width * r.height;
  const st = B.find(isStation);
  const per = r.fracs * r.plan.perTower;
  const bare = withPrefs(r.str, prefs);
  const cfg = st ? stationCfg(bare) : null;
  const line = { targets: [{ id: DEUTERIUM, rate: r.plan.engine === 'loop' ? per : rate / (r.plan.copies || 1) }], inputs: [{ id: 1120, rate: per }], rows: [{ id: DEUTERIUM, rate: per, factory: 2314, count: r.fracs }], energy: fracEnergy(r, cfg) };
  const { blueprint, energy, monitors } = withBeacon(bare, line, p);
  const check = checkedArray(checkArray, blueprint, bare, { zone: limits.zone, power: p?.power });
  const role = (n) => (n === 1 ? 'supply' : 'demand');
  const names = { 1120: '氢', 1121: '重氢', 1143: '增产剂 Mk.III', 1210: '空间翘曲器' };
  const storage = st?.parameters.storage;
  return {
    target: '重氢',
    rate: per,
    title: `重氢 ${+per.toFixed(2)}/分 · 分馏塔阵列`,
    ms: Math.round(performance.now() - t0),
    threads: 1,
    metrics: {
      width: r.width,
      height: r.height,
      area,
      belts: belts.length,
      sorters: 0,
      factories: r.fracs,
      airBelts: belts.filter((b) => b.localOffset[0].z > 0.25).length,
      lifted: 0,
      steep: 0,
      maxLevel: Math.max(0, ...belts.map((b) => Math.round(b.localOffset[0].z * 2))),
      roads: null,
      fill: 1,
      space: { space: ground.size / area, factory: (r.fracs * 9) / area, rows: 1 },
      longestBelt: 0,
      sorterLengths: {},
      power: model.power ? { name: model.power.name, count: model.power.nodes.length, ext: '' } : null,
    },
    groups: [...new Set(model.rows.flatMap((row) => row.groups.map((g) => g.letter)))].sort().map((k) => ({ letter: k, item: '重氢', factory: '分馏塔', count: model.rows.reduce((n, row) => n + row.groups.filter((g) => g.letter === k).length, 0) })),
    byproducts: [],
    recipes: [{ item: '重氢', recipe: '重氢分馏（分馏塔阵列）' }],
    model: withMonitors(model, monitors),
    ports: st ? [] : arrayPorts(B, { id: 1120, rate: per }, r, { id: DEUTERIUM, rate: per }),
    stations: st ? [{
      x: Math.round(st.localOffset[0].x),
      y: Math.round(st.localOffset[0].y),
      items: storage.filter((s) => s.itemId).map((s) => ({ name: names[s.itemId] ?? ITEMS.get(s.itemId)?.name ?? String(s.itemId), role: role(s.localRole) })),
      ports: st.parameters.slots.map((sl, slot) => ({ slot, sl })).filter(({ sl }) => sl.dir).map(({ slot, sl }) => ({ slot, dir: sl.dir === 1 ? 'out' : 'in', item: ITEMS.get(storage[sl.storageIdx - 1]?.itemId)?.name ?? '' })),
    }] : [],
    penalties: [],
    feasible: true,
    validate: { ok: true, errors: [] },
    check: { ok: check.ok, errors: check.errors.slice(0, 12), warnings: check.warnings, advice: check.advice },
    blueprint,
    stationCfg: cfg,
    array: { notes: r.notes, plan: r.plan, fracs: r.fracs, legend: r.plan.engine === 'loop' ? '' : undefined },
    zone: zoneInfo(limits.zone),
    ...(p ? arrayReach(p, r) : {}),
    energy,
  };
}

const launchOnly = (L) => `${L.name}选了${L.array}时，目标只能是它一种（${L.array}单独一张蓝图）。可以把别的目标另外生成。`;

// ---------- 一塔一物（左栏「排法」选一塔一物，src/tower/onetower.js）：一座物流站只供目标这一道配方，原料全从站里来，产量按「带」 ----------
const TOWER_ONLY = '一塔一物一张图只做一种东西：目标只能留一个。别的目标另外生成。';
/** 一塔一物那道配方的喷法：计算器带来的逐道喷法里有它就照它（'none' 不喷），没有照顶上的增产剂 */
function towerSpray(p, rid, target) {
  const sp = sprayOf(p);
  const of = recipeSprays(p);
  if (!of) return sp;
  // 没指定配方时 oneTower 用的那道（onetower.js 的 pickRecipe）
  const id = rid ?? recipesProducing(Number(target)).filter((x) => x.id < 10000)[0]?.id;
  const want = of[id];
  return want === 'none' ? { level: 0, mode: sp.mode } : want ? { level: sp.level, mode: want } : sp;
}
/** 页面参数 → oneTower 的选项：工厂、带、分拣器、集装科技、喷涂、站、供电、翘曲器格照左栏和顶上；目标的配方照页面选的（含珍奇默认） */
function towerOptions(p, recipes, target) {
  const rid = Number(recipes?.[target]);
  const sp = towerSpray(p, rid > 0 ? rid : null, target);
  return {
    assembler: Number(p.assembler),
    smelter: Number(p.smelter),
    chemical: Number(p.chemical || 2309),
    lab: Number(p.lab) || 2901,
    labstack: Number(p.labstack) || 15, // 顶上「研究站」二级菜单的「垂直建造」层数：研究站每个位置叠这么高
    zone: zoneOf(p), // 左栏「建设纬度」按哪一档排：工厂间距、供电设施照那档最窄的格；图高、图宽不封顶（zoneCap）
    zoneCap: false,
    belt: Number(p.belt) || 3,
    sorter: Number(p.sorter) || 2014,
    pile: Number(p.pile) || 1,
    pilertech: Number(p.pilertech) || 0,
    spray: sp.level,
    sprayMode: sp.mode,
    station: p.station === 'pls' ? 'pls' : 'ils',
    power: p.power === 'tesla' || p.power === 'substation' ? p.power : '',
    warper: warpersOn(p),
    recipe: rid > 0 ? rid : null,
    full: p.full === '1', // 左栏「满载模式」：不看几带，每座站排到最多几带，目标框里填几座
  };
}
// 满载模式找一座站最多几带要试好几次（大图几秒）：目标框下面的产量、预估、生成用同一份一座的（只留最近几份，排不下的原因也留）；
// 几座是把这一份叠起来（fullStations），改座数不用重找
const towerCache = new Map();
function fullOne(target, opts) {
  const key = JSON.stringify([target, opts]);
  if (!towerCache.has(key)) {
    if (towerCache.size >= 4) towerCache.delete(towerCache.keys().next().value);
    let got;
    try {
      got = { r: oneTower(target, 1, opts) };
    } catch (e) {
      if (e.partsFailed) throw e; // 代码没下下来：不记，下次再试
      got = { e };
    }
    towerCache.set(key, got);
  }
  const got = towerCache.get(key);
  if (got.e) throw got.e;
  return got.r;
}
/** 一塔一物排一张：rate 是要几带；满载模式是几座（叠好的留最近一份：预估完接着生成同一份不再叠，几座、大图叠一次要一两秒） */
let stackedLast = null;
function towerOf(target, rate, opts) {
  if (!opts.full) return oneTower(target, rate, opts);
  const one = fullOne(target, opts);
  if (stackedLast?.one !== one || stackedLast.n !== rate) stackedLast = { one, n: rate, r: fullStations(target, one, rate, opts) };
  return stackedLast.r;
}
/** 满载模式几座要是正整数 */
const stationsOk = (n) => Number.isInteger(n) && n >= 1;
/**
 * 满载模式一座站每分钟出多少（页面目标框下面「= X/分」，乘上座数）：目标照参数里的第一个，别的设置同生成；
 * 排不下回 error（短的一句，写在那个目标下面，开头的物品名去掉）
 */
function fullRate(p) {
  const target = Number(p.targets[0].target);
  const { frac } = goalsOf(p, [{ target, rate: 1 }]);
  try {
    const r = fullOne(target, towerOptions({ ...p, full: '1' }, frac.recipes, target));
    return { rate: r.outRate, belts: r.belts };
  } catch (e) {
    const name = ITEMS.get(target)?.name;
    const why = String(e.message).replace(/^一塔一物：/, '');
    return { error: name && why.startsWith(`${name} `) ? why.slice(name.length + 1) : why };
  }
}
function towerRun(targets, frac, p) {
  const t0 = performance.now();
  if (targets.length > 1) return { error: TOWER_ONLY };
  const target = targets[0].target;
  if (p.full !== '1' && !(targets[0].rate > 0)) return { error: '要几带需要是正数。' };
  if (p.full === '1' && !stationsOk(targets[0].rate)) return { error: '要几座需要是正整数。' };
  let r;
  try {
    r = towerOf(target, targets[0].rate, towerOptions(p, frac.recipes, target));
  } catch (e) {
    return { error: String(e.message).replace(/^一塔一物：/, '') };
  }
  const str = withPrefs(r.str, p.stationPrefs);
  const cfg = stationCfg(str);
  // 有的配方把副产物排在前面（精炼油和氢），监测和标题都跟着玩家选的产物。
  const main = r.outputs.find((x) => x.id === target) ?? r.outputs[0];
  const by = r.outputs.filter((x) => x !== main);
  const { blueprint, energy, monitors } = withBeacon(str, { targets: [main], byproducts: by, inputs: r.inputs, rows: [{ id: main.id, rate: main.rate, factory: r.factory, count: r.machines, spray: r.spray?.mode ?? null, recipeId: r.recipe }], spray: r.spray ? { id: [0, 1141, 1142, 1143][r.spray.level], rate: r.proPerMin } : null, energy: towerEnergy(r, cfg) }, p, { towerUnits: r.units });
  const zone = zoneOf(p);
  const check = checkBlueprint(blueprint, { zone: zoneFor(p) ?? undefined });
  const B = r.bp.buildings;
  const belts = B.filter((b) => b.itemId >= 2001 && b.itemId <= 2003);
  const area = r.width * r.height;
  const g = factory(r.factory);
  const st = B.find((b) => b.itemId === 2104 || b.itemId === 2103);
  const role = (n) => (n === 1 ? 'supply' : 'demand');
  const storage = st.parameters.storage;
  const name = ITEMS.get(main.id)?.name ?? String(main.id);
  const belts1 = +r.belts.toFixed(3);
  return {
    target: name,
    rate: main.rate,
    title: `${name} ${belts1} 带（${+r.outRate.toFixed(1)}/分）${r.stack > 1 ? (r.full ? `，满载 ${r.stack} 座叠成一张` : `，${r.stack} 份叠成一张`) : ''}${r.sheets > 1 ? ` × ${r.sheets} 张` : ''} · 一塔一物`,
    ms: Math.round(performance.now() - t0),
    threads: 1,
    metrics: {
      width: r.width,
      height: r.height,
      area,
      belts: belts.length,
      sorters: r.sorterCount,
      factories: r.machines,
      airBelts: belts.filter((b) => b.localOffset[0].z > 0.25).length,
      lifted: 0,
      steep: 0,
      maxLevel: r.spray ? 1 : 0,
      roads: null,
      fill: 1,
      space: { space: (r.units * g.collider[0] * g.collider[1]) / area, factory: (r.units * g.collider[0] * g.collider[1]) / area, rows: 1 },
      longestBelt: 0,
      sorterLengths: {},
      power: r.powerType ? { name: r.powerType === 'substation' ? '卫星配电站' : '电力感应塔', count: r.power, ext: '' } : null,
    },
    groups: [{ letter: 'A', item: name, factory: r.factoryName, count: r.machines }],
    byproducts: by.map((x) => ({ item: ITEMS.get(x.id)?.name, rate: x.rate })),
    recipes: [{ item: name, recipe: recipeOf(r.recipe)?.name ?? '' }],
    model: withMonitors(r.model, monitors),
    ports: [],
    stations: [{
      x: Math.round(st.localOffset[0].x),
      y: Math.round(st.localOffset[0].y),
      items: storage.filter((s) => s.itemId).map((s) => ({ name: ITEMS.get(s.itemId)?.name ?? String(s.itemId), role: role(s.localRole) })),
      ports: st.parameters.slots.map((sl, slot) => ({ slot, sl })).filter(({ sl }) => sl.dir).map(({ slot, sl }) => ({ slot, dir: sl.dir === 1 ? 'out' : 'in', item: ITEMS.get(storage[sl.storageIdx - 1]?.itemId)?.name ?? '' })),
    }],
    penalties: [],
    feasible: true,
    validate: { ok: true, errors: [] },
    // 喷涂机那条增产剂带从外面接，检查认不出带上是增产剂；站南北两侧的口用户原图也用了。这两条提醒不上页面
    check: { ok: check.ok, errors: check.errors.slice(0, 12), warnings: check.warnings },
    blueprint,
    stationCfg: cfg,
    array: { notes: r.notes, legend: towerLegend(r), plan: { copies: r.copies, engine: 'tower' }, fracs: r.machines },
    energy,
    // 按哪片纬度排的（同直接生成：页面检查栏写一句，别转 90°）
    zone: zoneInfo(zone),
  };
}
/** 图例（说明最后一条） */
function towerLegend(r) {
  return [
    `图中 A 是${r.factoryName}，一排一组；彩色线是原料带（从物流站出来，到最后一台断头），产物带从东头往西回站`,
    r.face
      ? `两排面对面（${r.factory === 2310 ? '对撞机转了 90°，口在长的那头' : '下排转了 180°'}），中间通道里的带两排共用：原料往东，产物往西回站；三条带时上排错开一列`
      : r.kind === 'pair' ? '两排一组时中间夹着两排共用的原料带，外侧的带在东头绕一圈供两排' : '',
    r.stubs ? '产物从东边的侧口放到两台之间那列的竖带上，竖带并进背后那条带，那条带在东头绕一圈回站' : '',
    r.pilers && r.restack ? '收产物的带上的短箭头是反着放的集装分拣器，从下游抓、退一格放回去，货就叠起来：一条带分两段收，东段叠一次后走第 1 层飞过西段，到工厂西头并起来再叠；双排上下两条再过桥并成一条进站'
      : r.pilers ? '收产物的带上的小方框是自动集装机：一条带分两段收，东段叠一次后走第 1 层飞过西段，到工厂西头并起来再叠；双排上下两条再过桥并成一条进站' : '',
    r.coaters ? '站口出来那一竖列菱形是喷涂机，增产剂带在第 1 层从上到下（在 L2 查看）' : '',
    r.powerType === 'substation' ? '黄框是卫星配电站' : r.powerType === 'tesla' ? '黄圈是电力感应塔' : '',
  ].filter(Boolean).join('；') + '。';
}
/** 一塔一物的用电（字段同 powerDemand）：工厂、分拣器算工作，喷了增产剂工厂多耗的电和喷涂机算喷涂另加，物流站待机两边都算 */
function towerEnergy(r, cfg) {
  const n = r.machines;
  const w = ITEMS.get(r.factory)?.power ?? 0;
  const stationIdle = STATION_IDLE_W * (r.stack ?? 1); // 几份叠成一张时每份一座站
  const sorters = r.sorterCount * SORTER_W[r.sorter];
  const pilers = (r.pilers ?? 0) * PILER_W; // 合产物的自动集装机；换成反着放的集装分拣器时耗电一样
  const work = n * w + sorters + pilers + stationIdle;
  const sprayExtra = (r.spray ? n * w * SPRAY_POWER[r.spray.level] : 0) + r.coaters * COATER_W;
  return energyTexts({
    total: work + sprayExtra,
    factories: n * w,
    sorters,
    addons: r.coaters * COATER_W + pilers,
    stationIdle,
    stations: r.stack ?? 1,
    stationCharge: r.station === 'pls' ? STATION_CHARGE_W_PLS : STATION_CHARGE_W,
    byFactory: [{ name: r.factoryName, count: n, watts: n * w }],
    idle: n * (IDLE_W[r.factory] ?? 0) + r.sorterCount * SORTER_IDLE_W[r.sorter] + r.coaters * COATER_IDLE_W + (r.pilers ?? 0) * PILER_IDLE_W + stationIdle,
    work,
    sprayExtra,
  }, cfg);
}
/**
 * 发射阵列照左栏和顶上的选项：喷增产剂（只看等级，只能加速）、传送带、分拣器、物流站（不接站时从带头供料）、
 * 站出货叠几层、供电、翘曲器格、宽长和长宽比上限；发射井阵列的井距跟「高纬度间距展开」（赤道 / 兼容），弹射器阵列不看
 */
const launchOptions = (p) => {
  const grid = Number(p.grid?.cols) >= 1 && Number(p.grid?.rows) >= 1 ? { cols: Math.round(p.grid.cols), rows: Math.round(p.grid.rows) } : null;
  // 「建设纬度」选的那一档：间距按那里最窄的格，高纬度封在 50 行、800 格里。自己填了排法的照填的出，不封
  const zone = (grid ? freeZone : arrayZone)(zoneOf(p) ?? 'equator');
  return {
    spray: sprayOf(p).level,
    belt: Number(p.belt) || 3,
    sorter: Number(p.sorter) || 2013,
    autoSorter: !!p.autoSorter,
    station: p.station === '' ? '' : p.station === 'pls' ? 'pls' : 'ils',
    pile: Number(p.pile) || 1,
    power: p.power === 'tesla' || p.power === 'substation' ? p.power : p.power === '' ? '' : 'substation',
    warper: warpersOn(p),
    lumino: Number(p.lumino) > 0 ? Number(p.lumino) : 1, // 光能利用率（行星信息里的百分比 ÷ 100，只管太阳能环）
    wind: Number(p.wind) > 0 ? Number(p.wind) / 100 : 1, // 风能利用率（左栏填的是 %，只管风电阵列）
    grid, // 消耗页填的每排几台 × 几排
    ...arrayLimits(p),
    zone,
    maxHeight: zone.rows,
    maxWidth: zone.cells,
  };
};
// 阵列的接带位置看图标。每张分别写够这一张满负荷的供料量；几条燃料带的（火电厂，lanePerMin 按带头的先后）写各自那条的。
function arrayPorts(B, feed, r, output = null) {
  const ports = [];
  let lane = 0;
  for (const b of B) {
    const id = b.parameters?.iconId;
    if (!id || b.itemId < 2001 || b.itemId > 2003) continue;
    const out = output?.id === id;
    const rate = out ? output.rate : id === feed?.id ? r.lanePerMin?.[lane++] ?? feed.rate : r.proPerMin;
    ports.push({ kind: out ? 'out' : 'in', item: ITEMS.get(id).name, rate });
  }
  return ports;
}

/** 发射阵列：结果的字段和分馏塔阵列一样，页面照常画图、出检查和说明 */
function launchRun(L, rate, p) {
  const t0 = performance.now();
  const prefs = p.stationPrefs;
  const r = makeArray(L, rate, p);
  const n = L.count(r);
  const itemName = ITEMS.get(L.item).name;
  // 全息信标同分馏塔阵列（左栏开关，默认有物流站就放）：名称写弹射器阵列（发射井阵列）和太阳帆（火箭），说明写原料、台数、增产剂、用电；独立检查查加了信标的那张
  const str = withPrefs(r.str, prefs);
  const cfg = r.bp.buildings.some(isStation) ? stationCfg(str) : null;
  const peak = n * r.per;
  const feed = launchFeed(L, r);
  // 收光子的成品回站，有出货就亮绿（夜里、戴森球没建满时产量本来就低）。能量枢纽按用电放电，用得少空蓄电器就出得少，不是故障，不装监测器
  const target = L.id === 2208 ? { id: PHOTON, rate: peak, any: true } : null;
  const { blueprint, energy, monitors } = withBeacon(str, { targets: [], launch: L.unit && r.feedId ? { id: r.feedId, rate: r.feedPerMin, by: L.id, mw: false } : { id: L.item, rate: peak, by: L.id, mw: !!L.mw }, inputs: feed ? [feed] : [], rows: [{ id: L.item, rate: peak, factory: L.id, count: n, spray: r.spray ? r.sprayMode ?? 'speed' : null }], spray: r.spray ? { id: [0, 1141, 1142, 1143][r.spray], rate: r.proPerMin } : null, energy: launchEnergy(L, r, cfg) }, p, { target });
  const check = checkedArray(L.check, blueprint, str, { narrow: r.narrow, zone: zoneFor(p), r });
  const model = withMonitors(L.model(r), monitors);
  const B = r.bp.buildings;
  const belts = B.filter((b) => b.itemId >= 2001 && b.itemId <= 2003);
  const ground = new Set();
  const K = (x, y) => `${Math.round(x)},${Math.round(y)}`;
  for (const b of B) {
    const o = b.localOffset[0];
    if (b.itemId >= 2001 && b.itemId <= 2003 && o.z > 0.25) continue;
    const h = { 2104: 3, 2103: 3, [L.id]: L.half, 2212: 1 }[b.itemId] ?? 0;
    // 单排太阳能板的图框只有一格高。框外伸出的机身不计入框内利用率。
    for (let dx = -h; dx <= h; dx++) for (let dy = -h; dy <= h; dy++) {
      const x = Math.round(o.x + dx), y = Math.round(o.y + dy);
      if (x >= 0 && x < r.width && y >= 0 && y < r.height) ground.add(K(x, y));
    }
  }
  const area = r.width * r.height;
  const st = B.find((b) => b.itemId === 2104 || b.itemId === 2103);
  const role = (k) => (k === 1 ? 'supply' : 'demand');
  const storage = st?.parameters.storage ?? [];
  const mw = r.use?.total ?? r.avgMW ?? peak;
  const mwTitle = mw < 1 ? +mw.toPrecision(3) : +mw.toFixed(r.use ? 1 : 2);
  return {
    target: L.name,
    rate: r.avgMW ?? peak,
    title: L.unit ? `${L.array} ${n} ${L.unit}` : L.mw ? `${r.use ? L.name + '阵列' : L.array} ${mwTitle} MW` : `${itemName} ${+peak.toFixed(2)}/分 · ${L.array}`,
    ms: Math.round(performance.now() - t0),
    threads: 1,
    metrics: {
      width: r.width,
      height: r.height,
      area,
      belts: belts.length,
      sorters: L.sorters(r),
      factories: n,
      airBelts: belts.filter((b) => b.localOffset[0].z > 0.25).length,
      lifted: 0,
      steep: 0,
      maxLevel: r.spray ? 2 : 0,
      roads: null,
      fill: 1,
      space: { space: ground.size / area, factory: (n * L.foot) / area, rows: 1 },
      longestBelt: belts.length,
      sorterLengths: {},
      power: r.power ? { name: r.power === 'substation' ? '卫星配电站' : '电力感应塔', count: r.power === 'substation' ? r.subs : r.towers, ext: '' } : null,
    },
    groups: [{ letter: 'A', item: itemName, factory: L.name, count: n }],
    byproducts: [],
    recipes: [{ item: L.name, recipe: L.array }],
    model,
    ports: st ? [] : arrayPorts(B, feed, r, L.engine === 'receiver' ? { id: PHOTON, rate: peak } : L.engine === 'exchanger' ? { id: 2206, rate: r.fullPerMin } : null),
    stations: st ? [{
      x: Math.round(st.localOffset[0].x),
      y: Math.round(st.localOffset[0].y),
      items: storage.filter((x) => x.itemId).map((x) => ({ name: ITEMS.get(x.itemId)?.name ?? String(x.itemId), role: role(x.localRole) })),
      ports: st.parameters.slots.map((sl, slot) => ({ slot, sl })).filter(({ sl }) => sl.dir).map(({ slot, sl }) => ({ slot, dir: sl.dir === 1 ? 'out' : 'in', item: ITEMS.get(storage[sl.storageIdx - 1]?.itemId)?.name ?? '' })),
    }] : [],
    penalties: [],
    feasible: true,
    validate: { ok: true, errors: [] },
    check: { ok: check.ok, errors: check.errors.slice(0, 12), warnings: [], advice: check.advice },
    blueprint,
    stationCfg: cfg,
    array: { notes: r.notes, legend: r.legend, plan: { copies: r.copies, engine: L.engine }, fracs: n },
    // 「建设纬度」：检查栏写一句按哪片排（高纬度写能贴到几度）、贴的时候别转 90°（app.js 的 zoneNote）
    zone: zoneInfo(zoneOf(p) ?? 'equator'),
    ...arrayReach(p, r),
    energy,
    use: useOf(r),
  };
}
/** 阵列有多大用（页面左栏右下角写 = 储电 54 GJ）：阵列给了 use 的才有；只传页面用得上的三样 */
const useOf = (r) => (r?.use?.kind === 'ammo' ? { label: '弹药最多', unit: '个/分', total: r.use.perMin } : r?.use?.kind === 'power' ? { label: '开火用电', unit: 'MW', total: r.use.mw } : r?.use && typeof r.use.total === 'number' && r.use.label ? { label: r.use.label, unit: r.use.unit, total: r.use.total } : r?.wind && typeof r.mw === 'number' ? { label: '发电', unit: 'MW', total: r.mw } : null); // 风电阵列没带 use，照它的 MW
/** 发射阵列的用电（字段同 powerDemand）：弹射器（发射井；射线接收站出光子不耗电）、分拣器算工作，喷过的料让它多耗的电算喷涂另加，物流站待机两边都算 */
function launchEnergy(L, r, cfg) {
  const n = L.count(r);
  const ew = L.workMW * 1e6;
  const stations = r.station ? 1 : 0; // 太阳能环没有物流站
  const stationIdle = stations * STATION_IDLE_W;
  const coaters = r.bp.buildings.filter((b) => b.itemId === 2313).length;
  const arms = r.bp.buildings.filter((b) => b.itemId in SORTER_W);
  const sorters = arms.reduce((sum, b) => sum + SORTER_W[b.itemId], 0);
  const work = n * ew + sorters + stationIdle;
  // 弹药喷涂改变每件的可用次数，不增加炮本身的功率。
  const sprayExtra = (L.engine === 'turret' ? 0 : n * ew * (LAUNCH_SPRAY[r.spray].power - 1)) + coaters * COATER_W;
  return energyTexts({
    total: work + sprayExtra,
    factories: n * ew,
    sorters,
    addons: coaters * COATER_W,
    stationIdle,
    stations,
    stationCharge: !stations ? 0 : r.station === 'pls' ? STATION_CHARGE_W_PLS : STATION_CHARGE_W,
    byFactory: [{ name: L.name, count: n, watts: n * ew }],
    idle: n * L.idleMW * 1e6 + arms.reduce((sum, b) => sum + SORTER_IDLE_W[b.itemId], 0) + coaters * COATER_IDLE_W + stationIdle,
    work,
    sprayExtra,
  }, cfg);
}

/** 分馏塔阵列的用电（字段同 powerDemand）：分馏塔、自动集装机算工作，喷涂机算喷涂另加，物流站待机两边都算；电力感应塔、分流器、带子不耗电 */
function fracEnergy(r, cfg) {
  const n = (id) => r.buildings.filter((b) => b.itemId === id).length;
  const fracs = n(2314);
  const pilers = n(2040) + n(2014); // 2014：反着放的集装分拣器，耗电和集装机一样
  const coaters = n(2313);
  const stations = n(2104) + n(2103);
  // 满进料缓冲时的上限（game-rules 第 81 条），叠层增加的功率也受喷涂影响。
  const pile = r.plan.pile ?? 4;
  const fw = (ITEMS.get(2314)?.power ?? 0) * (1 + (pile - 1) * 1.5);
  const stationIdle = stations * STATION_IDLE_W;
  const work = fracs * fw + pilers * PILER_W + stationIdle;
  const sprayExtra = coaters * COATER_W + Math.round(fracs * fw * (LAUNCH_SPRAY[r.spray].power - 1));
  return energyTexts({
    total: work + sprayExtra,
    factories: fracs * fw,
    sorters: 0,
    addons: pilers * PILER_W + coaters * COATER_W,
    stationIdle,
    stations,
    stationCharge: n(2104) * STATION_CHARGE_W + n(2103) * STATION_CHARGE_W_PLS,
    byFactory: [{ name: '分馏塔', count: fracs, watts: fracs * fw }],
    idle: fracs * IDLE_W[2314] + pilers * PILER_IDLE_W + coaters * COATER_IDLE_W + stationIdle,
    work,
    sprayExtra,
  }, cfg);
}

/** 无带蓝图的用电（字段同 powerDemand）：工厂照产线算（同排有带的，台数和蓝图里的一样），分拣器、喷涂机、自动集装机、物流站照蓝图里数的 */
function flatEnergy(calc, buildings, cfg) {
  const of = (keep) => buildings.filter((b) => keep(b.itemId));
  const stations = of((id) => id === 2104 || id === 2103);
  const parts = { sorters: of((id) => id in SORTER_W).length, coaters: of((id) => id === 2313), pilers: of((id) => id === 2040), stations };
  // 跨线图可以混用分拣器。按拼好以后的实际型号算，含两区。
  const sorterCounts = {};
  for (const { itemId } of buildings) if (itemId in SORTER_W) sorterCounts[itemId] = (sorterCounts[itemId] ?? 0) + 1;
  return energyTexts(powerDemand(calc, parts, { sorterCounts }), cfg);
}

/**
 * 快照 → 发给上层的消息体：步数、这一轮目前最好那张的代价每次都带（半秒一报，给实测估时用）；
 * 最好那张换了才重算它的空间利用率（不可行时为 null）、画它的绘图模型（几十 KB，最多一秒一份，没画上的下一报再画）。
 * 转模型失败只丢这一份预览，绝不影响搜索。
 */
function snapshotPayload(snap, state) {
  if (snap.best !== state.bestRef) {
    state.bestRef = snap.best;
    state.dirty = true;
    try {
      state.space = snap.best?.feasible ? spaceStats(snap.best).space : null;
    } catch {
      state.space = null;
    }
  }
  let model = null;
  if (state.dirty && Date.now() - state.last >= 1000) {
    state.last = Date.now();
    state.dirty = false;
    try {
      model = renderModel(snap.graph, snap.best);
    } catch {
      model = null;
    }
  }
  return { s: snap.s, i: snap.i, iterations: snap.iterations, best: snap.bestCost, space: state.space, model };
}

self.onmessage = async (ev) => {
  let msg = ev.data;
  if (msg.type === 'defs') {
    takeDefs(msg.defs);
    return;
  }
  // 帮手线程：后台线程交来的搜索引擎（开关，和编好的 wasm 模块或者取不到的原因）
  if (msg.type === 'engine') {
    takeEngine(msg);
    return;
  }
  // 帮手线程：只管跑分来的活
  if (msg.type === 'task') {
    // 实时预览：搜索任务带了 snapshotMs 开关时在这里装快照钩子（回调传不过线程，只能本地装）。
    // 快照走 { id, progress } 消息发回总调度线程，别和任务完成 { id, result } 弄混
    if (msg.task.kind === 'search' && msg.task.options?.snapshotMs > 0) {
      const st = { last: 0, bestRef: null, space: null };
      msg.task.options.onSnapshot = (snap) => {
        try {
          self.postMessage({ id: msg.id, progress: snapshotPayload(snap, st) });
        } catch {
          /* 预览发不出去就算了，搜索照常 */
        }
      };
    }
    try {
      // 测速（runBench）：在这个线程里计时，只回毫秒
      const e0 = engineCounts();
      const result = msg.task.kind === 'ping' ? 'pong' : msg.task.kind === 'bench' ? timeBench(msg.task) : runTask(msg.task);
      const eng = countsDelta(e0, engineCounts()); // 这份活在 Rust 里跑了没有、退回了没有（后台线程记到那一次排图上）
      self.postMessage({ id: msg.id, result, ...(eng ? { eng } : {}) });
    } catch (e) {
      self.postMessage({ id: msg.id, error: e.message || String(e) });
    }
    return;
  }
  if (msg.type === 'init') {
    beaconPack = msg.beacon ?? null;
    setPartsBase(msg.parts, (m) => self.postMessage(m)); // 网站根目录：按需下载的那几块代码在它下面的 engine/（parts-lazy.js），下载的进展报给页面
    try {
      helperUrl = URL.createObjectURL(new Blob([msg.src], { type: 'text/javascript' }));
    } catch {
      helperUrl = null;
    }
    threads = Math.max(1, Math.min(16, Number(msg.threads) || 1));
    engineInit(msg);
    return;
  }
  if (msg.type === 'useEngine') {
    // 页面左栏「Rust 加速」改了：下一份开排时换（engineApply）；打开的那一下就去取 wasm，取不到马上告诉页面。
    // 关了又开、早就编好了的：再告诉页面一次 ready（页面打开时先写「加载中…」，等这句收起）
    engineWant = msg.engine === 'rust' ? 'rust' : 'js';
    if (engineWant === 'rust' && engineLoad() && engineGot?.module) self.postMessage({ type: 'engineState', state: 'ready' });
    return;
  }
  if (msg.type === 'engineStats') {
    // 量 Rust 引擎用（控制台里 app.js 的 window.dspEngineStats）：这个线程和每个帮手线程的账（rust-engine.js 的 engineStats）
    const p = pool || null;
    const helpers = p ? await Promise.all(Array.from({ length: p.size }, () => p.run({ kind: 'engineStats' }).catch((e) => ({ error: e.message })))) : [];
    self.postMessage({ type: 'engineStats', id: msg.id, data: { wasm: wasmState(), main: engineStats(), helpers } });
    return;
  }
  if (msg.type === 'prefetch') {
    prefetchParts(); // 页面 load 完了：把按需下载的几块先下好
    if (engineWant === 'rust') engineLoad(); // 开页时就开着「Rust 加速」：wasm 也先取好、编好
    return;
  }
  if (msg.type === 'cancel') {
    // 取消本轮生成：停掉帮手线程（makePool 的 stop），planOne 那边见 cancelled 就不再单线程重来。
    // 单线程回退（没有帮手线程）时正在跑的 planLine 停不下来，这条消息等它跑完才轮到，结果照常发出去，页面那边编号已经加了一、不认
    if (retry?.id === msg.id) cancelRun(retry.rid);
    cancelRun(msg.id);
    // 继续优化已经交了结果、页面却取消了（结果它不认）：退回上一份，两边还是同一张
    if (lastLine?.undo?.id === msg.id) {
      Object.assign(lastLine, { plan: lastLine.undo.plan, d: lastLine.undo.d, n: lastLine.undo.n });
      lastLine.undo = null;
    }
    return;
  }
  if (msg.type === 'stop') {
    stopped.add(msg.id);
    if (activeId === msg.id) pool?.stop?.();
    return;
  }
  if (msg.type === 'pause') {
    // 排有带的超时（页面的 beltTimeout）：暂停正在排的这一份（makePool 的 pause），回 paused 让页面接着出无带蓝图。
    // 没有帮手线程（单线程回退）的停不了，不回话，页面等不到就整个换掉后台线程
    if (activeId === msg.id && pool?.pause) {
      pool.pause();
      pausedId = msg.id;
      self.postMessage({ type: 'paused', id: msg.id });
    }
    return;
  }
  if (msg.type === 'resume') {
    // 页面「强制继续」：暂停着的那一份接着排
    if (pausedId === msg.id) {
      pausedId = null;
      pool?.resume?.();
    }
    return;
  }
  try {
    if (msg.params) msg = { ...msg, params: withSprayWays(msg.params) }; // 设备最少、用电最少：先挑好每道配方的喷法
    if (msg.type === 'catalog') self.postMessage({ type: 'catalog', id: msg.id, list: catalog(msg.raw || []) });
    else if (msg.type === 'chain') self.postMessage({ type: 'chain', id: msg.id, data: chain(msg.params) });
    else if (msg.type === 'forecast') self.postMessage({ type: 'forecast', id: msg.id, data: forecast(msg.params) });
    else if (msg.type === 'towercheck') self.postMessage({ type: 'towercheck', id: msg.id, data: forecast(msg.params) }); // 太大的线路由到一塔一物之前：照预告排一遍，看排不排得了（app.js 的 towerCheck）
    else if (msg.type === 'fullrate') self.postMessage({ type: 'fullrate', key: msg.key, data: fullRate(msg.params) });
    else if (msg.type === 'patch') self.postMessage({ type: 'patched', id: msg.id, data: patchStation(msg) });
    else if (msg.type === 'beltless') {
      // 无带蓝图（量产计算器「生成无带蓝图」带过来的）：照页面的设置（同排有带的，msg.params）算产线、拼 DSQ 无带流生成器的输入（src/beltless/input.js），
      // 出整张、重新摆放（带子区、物流站照画布上拖到的地方放），解出建筑表、跑独立检查。
      // 出错也回 inspected（不能走最后那个 catch：它回的 result 会被当成排布的结果）
      let data;
      try {
        const p = withMonitorIP(msg.params);
        const { targets, frac } = goalsOf(p);
        if (frac.on && frac.isGoal) throw new Error('重氢选了分馏塔阵列，无带蓝图排不了');
        if (frac.ej.goal) throw new Error(`${frac.ej.goal.name}选了${frac.ej.goal.array}，无带蓝图排不了`);
        data = beltlessRun(msg, p, targets, frac);
      } catch (e) {
        data = { error: e.message };
      }
      self.postMessage({ type: 'inspected', id: msg.id, data });
    }
    else if (msg.type === 'improve') {
      planning++;
      let data;
      const acc = engineAccStart();
      try {
        data = await improve(msg.id, msg.ms > 0 ? Number(msg.ms) : null); // ms：测试用，页面不给
      } finally {
        planning--;
      }
      // 引擎账放进 improve 里：没换时回的只有 improve 这一项（页面照它判，test/worker-improve.test.js）
      const ran = engineAccEnd(acc);
      if (data?.improve) data.improve.engineRun = ran;
      if (!cancelled.has(msg.id)) self.postMessage({ type: 'improved', id: msg.id, data });
    } else if (msg.type === 'plan') {
      lastLine = null; // 开排新的一张：上一张不能再继续优化了，放掉它占的内存
      // 还有暂停着的一份（页面没点强制继续就排别的）：先停掉，不然新的活排在暂停的队列里派不出去
      if (pausedId != null && pausedId !== msg.id) {
        cancelled.add(pausedId);
        pausedId = null;
        pool?.stop?.();
      }
      planning++;
      let data;
      const acc = engineAccStart();
      try {
        data = await run(withMonitorIP(msg.params), msg.id);
      } finally {
        planning--;
        if (activeId === msg.id) activeId = null; // 已交卷的编号不再接受暂停，避免把空闲线程池挂起
      }
      if (data && typeof data === 'object') data.engineRun = engineAccEnd(acc);
      if (!cancelled.has(msg.id)) self.postMessage({ type: 'result', id: msg.id, data });
    } else if (msg.type === 'bench') await runBench(); // 不抛错：测不成就算了
  } catch (e) {
    // 阵列的外部供应也按实图算。排不下时回给这次调整，不让相同编号的生成任务误收。
    if (msg.type === 'chain' || msg.type === 'forecast' || msg.type === 'towercheck') self.postMessage({ type: msg.type, id: msg.id, data: { error: e.message } });
    else if (!cancelled.has(msg.id)) self.postMessage({ type: 'result', id: msg.id, data: { error: e.message } });
  }
};
