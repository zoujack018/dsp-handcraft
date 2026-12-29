// 网页后台（web/src/worker.js）的一段：页面的设置翻成计算器、规划器要的写法。
import { BELT_SPEED, LAT_ZONE_KEYS, PILE_SORTER_TECH, freeZone } from '../../../src/gamedata.js';
import { calculate } from '../../../src/calc/calculator.js';
import { arrayZone, bandZone, reachDeg } from '../../../src/launch/latitude.js';
import { tallness } from '../../../src/metrics/shape.js';
import { calculateLine } from '../../../src/plan/calculate.js';
import { exactLine, refit } from '../../../src/plan/exact.js';
import { productCapOf } from '../../../src/plan/route.js';
import { feedShare } from '../../../src/plan/sorter-fed.js';
import { fitSplits } from '../../../src/plan/splitfit.js';
import { trimTops } from '../../../src/plan/supply.js';
import { CROSS_ROWS, EFFORT, FOLD_BELT, NORMAL_EQUATOR, ROUND_LANES } from '../../../src/plan/tuning-live.js';
import { recipeSprays, sprayOf, starterMachines } from '../line-tech.js';
import { crossArea } from '../sheet-area.js';

// 三档和接力参数见 src/plan/tuning.js。高纬保留标准档完整步数，其他地区用缩短版。
export const effortOf = (p) => (EFFORT[p.effort || 'normal'] === EFFORT.normal && beltZoneOf(p) !== 'high' ? NORMAL_EQUATOR : EFFORT[p.effort || 'normal']);

/** 各轮退火分给各线程：轮数补成线程数的整数倍，搜得更广（4 线程时细档 6 轮补成 8 轮）。
 *  线程多过 ROUND_LANES 时只按 ROUND_LANES 补，多的线程留给初始解和后处理：多出来的轮落在能效核上慢好几倍，整段要等最慢的那轮 */
export function roundsOf(effort, pool) {
  const lanes = pool ? Math.min(pool.size, ROUND_LANES) : 1;
  return Math.ceil(effort.restarts / lanes) * lanes;
}

/** 4.2.0 起档位上加的搜索开关：测速那份活不带（同 FEASIBLE_FIRST） */
export const SEARCH_420 = ['handoffLeft', 'skeletons', 'bigIters', 'attachHeur', 'relay'];
/** 页面「集装分拣器改良」科技等级（pilertech，0~6，没选过是 0）：只在选了集装分拣器时算，别的分拣器是 0 */
export const pilerTechOf = (p) => (Number(p.sorter) === 2014 ? Math.max(0, Math.min(6, Math.floor(Number(p.pilertech)) || 0)) : 0);
/** 集装分拣器往带上叠几层：按科技等级查 PILE_SORTER_TECH，别的分拣器是 1 */
export const sorterStackOf = (p) => (Number(p.sorter) === 2014 ? PILE_SORTER_TECH[pilerTechOf(p)].out : 1);

/**
 * 全部选最低配置：不放供电或电力感应塔、只用传送带（不接物流站）、普通传送带、电弧熔炉、制造台 Mk.I、不喷增产剂。
 * 当作还没解锁「超级磁场发生器」：高架不用原地竖直升降（route.js 的 noLift），检查按没解锁的存档查（check.js 的 noTech）；
 * 自动集装机多半也没解锁：带上不叠（route.js 的 pilers）
 */
export const earlyGame = (p) => String(p.belt) === '1' && starterMachines(p);
/** 不放自动集装机：传送带菜单勾了「禁用自动集装机」（piler '0'），或者最低配置。产物超过一条带就拆带 */
export const noPile = (p) => p.piler === '0' || earlyGame(p);
/**
 * 规划器 routeOptions 里决定产物带运力的几项（route.js 的 productCapOf）：planOne 展开它，规划前凑整台数（fitSplits）也用它，两处一样
 */
const capOptions = (p) => ({
  belt: Number(p.belt),
  ...(noPile(p) ? { pilers: false } : {}),
  ...(sorterStackOf(p) > 1 ? { sorterStack: sorterStackOf(p) } : {}), // 集装分拣器往带上叠几层（route.js 的 sorterStack），1 层时不写
});
/** 普通物流（不接物流站）：独立检查查出入口通到图外、多出一格（emit/check.js 的 edgePorts） */
export const edgePortsOf = (p) => !p.station;
/**
 * 左栏「建设纬度」两档（用户 12/05 晚：「改为赤道和高纬度吧,跟以前一样」，图高不封顶）：赤道（equator）、高纬度（high，到 64.8°，
 * gamedata.js 的 freeZone）。以前存的中纬、高纬、极地（连着选几档的也是）都按高纬度。'none' 是开页测速那条线用的，
 * 照改纬度区以前的赤道紧凑间距排（测速和 TIME_MODEL 拟合时一样）
 */
export const zoneOf = (p) => (p.lat === 'none' ? null : String(p.lat ?? '').split(',').some((k) => k !== 'equator' && LAT_ZONE_KEYS.includes(k)) ? 'high' : 'equator');
/** 全球给阵列指定的纬度带（LAT_BANDS 的第几条，src/planet/plots.js），没指定是 null */
export const bandOf = (p) => (Number.isInteger(p.band) ? bandZone(p.band) : null);
/** 那一档不封顶的样子（gamedata.js 的 freeZone：间距照最窄的格，rows、cells 是 Infinity），没选（测速那条线）为 null */
export const zoneFor = (p) => bandOf(p) ?? (zoneOf(p) ? freeZone(zoneOf(p)) : null);
/** 消耗页阵列封在哪（arrayZone：赤道 131 行、1000 格，高纬度 50 行、800 格） */
export const arrayZoneFor = (p) => bandOf(p) ?? (zoneOf(p) ? arrayZone(zoneOf(p)) : null);
/** 高纬度的阵列能贴到几度；自己填的排法高过 50 行时同产线，写高纬度贴不下（tall） */
export const arrayReach = (p, { width, height }) => (zoneOf(p) !== 'high' || bandOf(p) ? {} : { reach: reachDeg(width, height, freeZone('high')), ...(height > CROSS_ROWS ? { tall: { rows: height } } : {}) });
/** 结果里给页面写「按哪档排」的那几项 */
export const zoneInfo = (z) => (z ? (({ name, from, to }) => ({ name, from, to }))(freeZone(typeof z === 'object' ? z.key : z)) : null);
/** 有带产线按哪档排：只有高纬度按区排；选赤道时不按区（同 lat 'none'：化工厂、精炼厂照赤道压缩间距） */
export const beltZoneOf = (p) => (zoneOf(p) === 'high' ? 'high' : null);
/** 一条带每分钟运几个：made 自己做的（出工厂、集装以后），raw 从外面送来的（站里出来叠好的） */
const capsOf = (p) => ({ made: productCapOf(capOptions(p)), raw: BELT_SPEED[Number(p.belt)] * 60 * (p.station ? Number(p.pile || 1) : 1), sorter: Number(p.sorter) || null });
/** 产线的输入：zone 是按哪档纬度排，有带默认 beltZoneOf；无带蓝图传 zoneOf(p)，赤道、高纬度都按区。逐道的喷法（计算器带来的 sprayOf）照给 */
export function lineInput(p, targets, frac, zone = beltZoneOf(p)) {
  const sp = sprayOf(p);
  return { targets, assembler: Number(p.assembler), smelter: Number(p.smelter), chemical: Number(p.chemical || 2309), lab: Number(p.lab || 2901), labStack: Number(p.labstack || 15), labSorter: Number(p.sorter) || null, raw: frac.raw, recipes: frac.recipes, spray: sp.level, sprayMode: sp.mode, ...(recipeSprays(p) ? { sprayOf: recipeSprays(p) } : null), ...(p.spare > 1 ? { spare: p.spare, ...(p.only ? { only: p.only } : null) } : null), ...(p.even ? { even: true, caps: capsOf(p), ...(p.calm ? { calm: p.calm } : null) } : null), latitude: 'equator', ...(zone ? { zone, zoneCap: false } : null) };
}

/** 关了「冗余设计」（calcCount）、图又太高要分成南北两块的：两块各自凑整，台数减不掉，照开着的排 */
export const withExtras = ({ calcCount, kept, ...p }) => (calcCount ? { ...p, ...kept } : p);

export function plannedCalc(input, p) {
  const plain = p.calcCount ? asCounted(input) : input.even ? null : calculateLine(input);
  if (plain) return fitLine(plain, p, p.calcCount ? { maxExtra: 0 } : null);
  const line = exactLine(input);
  return refit(input, line, fitLine(line, p), (c) => fitLine(c, p));
}

/**
 * 关了「冗余设计」：每道工序照量产计算器的台数，往上取整，别的都不加。研究站凑整叠多出来的几座也不放。
 * 哪一道的分拣器这么多台送不过来：靠它的成品照送得动的量走带子、摆分拣器，台数不减，产量少多少由试跑量
 */
function asCounted(input) {
  const calc = calculate(input), units = calc.units.map((u) => trimTops(u) ?? u);
  const scale = new Map();
  for (const u of calc.units) {
    const k = feedShare(calc, u, input.labSorter, u.count);
    if (k >= 1) continue;
    const seen = new Set([u.id]);
    for (const id of seen) for (const f of calc.flows) {
      if (f.from !== id) continue;
      if (f.to === 'OUT') scale.set(f.itemId, Math.min(k, scale.get(f.itemId) ?? 1));
      else seen.add(f.to);
    }
  }
  if (!scale.size) return { ...calc, units };
  const had = new Map(units.map((u) => [u.id, u]));
  const less = calculate({ ...input, targets: input.targets.map((t) => (scale.has(Number(t.target)) ? { ...t, scale: scale.get(Number(t.target)) } : t)) });
  return { ...less, units: less.units.map((u) => {
    const { count, stacks, levels, labs } = had.get(u.id);
    return { ...u, count, ...(stacks == null ? null : { stacks, levels, labs }) };
  }) };
}

export function fitLine(line, p, more = null) {
  let lanePlans;
  const calc = fitSplits(line, capOptions(p), { adaptive: true, ...more, onPlans: plans => { lanePlans = plans; } });
  return lanePlans?.length ? { ...calc, lanePlans } : calc;
}

/** 几张图比大小用的：要横着的（aspectTarget ≥ 1），和搜索一样，竖的当它更大 */
export const sizeOf = (effort, p) => (w, h) => w * h * (wantsWide(effort, p) ? 1 + tallness(w, h) : 1);
/** 挑图时一张算多大：占地加上带子折的地 */
export const withBelts = (area, belts) => area + FOLD_BELT * belts;
/** 产得一样多时比布局：占地加带子，竖的照搜索那样当它更大；跨线图两区各算各的。高纬度贴不下的（tall）排在贴得下的后面 */
export function layoutCost({ cross, cells, metrics, tall }, p) {
  if (cross) return withBelts(crossArea(cross), cells.belts);
  return withBelts(sizeOf(effortOf(p), p)(metrics.width, metrics.height), metrics.belts) + (tall ? 1e9 : 0);
}
export const wantsWide = (effort, p) => effort?.aspectTarget >= 1 && (p.orient || 'h') === 'h' && !(p.aspect > 0 && p.aspect < 1); // 自己选了要竖的不算

/**
 * 有带产线排一张（整张，或跨线图的线南、线北一块）的 routeOptions：照页面的设置。more：再加、改的几项
 * （压到 50 行以内时的 maxHeight、maxAspect，跨线图每块的 maxHeight、westItems……，见 tallHigh、crossRun）
 */
export function routeOf(p, more = null) {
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
export const warpersOn = (p) => p.warper === '1' || p.warper === 'shared';
/** 物流站的设置（同 routeOf，planLine 的 station） */
export function stationOf(p) {
  if (!p.station) return null;
  const type = p.station === 'pls' ? 'pls' : 'ils';
  const slots = { warper: type === 'ils' && p.warper === '1', keepFree: Number(p.spray || 0) > 0 };
  if (shareWarpers(p)) slots.sharedWarper = true;
  return { type, place: p.station === 'ils-side' ? 'side' : 'edge', stack: Number(p.pile || 1), slots };
}

export function shareWarpers(p) {
  return p.warper === 'shared' && p.station && p.station !== 'pls';
}
/** 估几座物流站要看的选项（height-search.js 的 preferCross） */
export const crossStations = (p) => ({ ...routeOf(p), externalStack: Number(p.pile || 1), stationSlots: stationOf(p).slots });

/** 「蓝图长宽比」填 N 时长边比短边的上限：N 和 1/N 大的那个（填小于 1 是竖长的） */
export const aspectCap = (p) => (Number(p.aspect) > 0 ? Math.max(Number(p.aspect), 1 / Number(p.aspect)) : null);
/**
 * 分馏阵列也照左栏的长宽比上限和「建设纬度」（src/fractionate/array.js 按上限挑每份几个循环、每个循环几座；
 * 高纬度的图高、宽封在 50 行、800 格里，连着选几档时取最北那档，同 zoneOf）。
 * 一律照原图竖着出：横着放时塔距和循环两头最外面那条带都到了东西向，离开赤道就撞（game-rules 第 42 条）；
 * 竖着出的在任何纬度都能贴（array.js 的 checkArray 按最窄纬度查过）
 */
export const arrayLimits = (p) => ({ maxWidth: null, maxHeight: null, maxAspect: aspectCap(p), orient: 'v', zone: arrayZoneFor(p) });
