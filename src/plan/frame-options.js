// 同一方向的一次搜索。只构造本次独有的走线配置，保留上层指定的覆盖值。
import { FREE_ZONES, freeZone, latZone } from '../gamedata.js';
import { stationSlots } from './stations.js';
import { CROSS_STRIP } from './tuning.js';

/**
 * 供电选项：按纬度区排（calc.zone）时记上那区（plan/power.js 的 powerScale 按它取东西向最宽的格；网页左栏的两档不封顶，按 freeZone），
 * 选项里写明了格宽（ew）或纬度区的照它。不按纬度区排时原样返回
 */
function powerOptionsOf(calc, po) {
  if (!calc.zone || po?.ew != null || po?.zone) return po;
  return { ...po, zone: calc.zoneCap === false && FREE_ZONES[calc.zone] ? freeZone(calc.zone) : latZone(calc.zone) };
}

export function frameOptions(calc, options, station) {
  const routeOptions = { ...options.routeOptions };
  // 哪几种产物一条带按几台集装机排（见 relaxPile）。options.pileFrom：前面排过同一份、已经放宽过的，从它起
  const pileAuto = routeOptions.pileModel === undefined && routeOptions.pilers !== false;
  if (pileAuto && options.pileFrom) routeOptions.pileItems = options.pileFrom;
  delete routeOptions.station;
  if (station?.place === 'side') routeOptions.station = { type: station.type, stack: station.stack, slots: station.slots && { ...station.slots, cap: stationSlots(station.type) } };
  if (station?.place === 'edge') Object.assign(routeOptions, { externalStack: station.stack, stationHoles: options.stationHoles ?? true, freeEnds: options.freeEnds ?? true, stationSlots: routeOptions.westItems?.length ? station.slots : { warper: false, keepFree: false, ...station.slots, cap: stationSlots(station.type) }, stationType: station.type });
  // 块外的物流站（options.avoidStations，plan/avoid.js）：搜索估的站位、靠左侧的站列、接站都当成已经放了的站
  if (options.avoidStations?.length) routeOptions.avoidStations = options.avoidStations;
  // 不接站的物品（routeOptions.westItems：跨线蓝图块间的物品，拼的时候 plan/crossline.js 的 westPorts 从口接到块的西边）：
  // 搜索估的站位（holes.js）、排版内核估的站数（typeset.js）、接站（stations.js）都不算它们，口放在左边缘（layout/belts.js、ports.js）
  const power = options.power && options.power !== 'none' ? options.power : null;
  const powerOptions = powerOptionsOf(calc, options.powerOptions);
  if (power) Object.assign(routeOptions, { power, powerOptions });
  // 接站又喷的图要整齐（只有 Rust 版做，写 false 照旧）：几条原料出站就并排喷；接站、放喷涂机、铺增产剂带、挑图都算上
  // 离站多远、高几层、拐几个弯。跨线的块照旧
  if (calc.spray && station?.place === 'edge' && !routeOptions.westItems?.length && routeOptions.sprayTidy !== false) routeOptions.sprayTidy = true;
  else delete routeOptions.sprayTidy;
  if (options.powerHoles) routeOptions.powerHoles = true; // 卫星配电站在行里挖空位（route.js，标准档、细档开）
  if (options.holdHoles != null && routeOptions.holdHoles == null) routeOptions.holdHoles = options.holdHoles; // 估的站位让供电（route.js 的 holdHoles，细档 2；routeOptions 里写明的为准）
  if (options.groundTax && routeOptions.groundTax == null) routeOptions.groundTax = true; // 高架落地加变层税（ground.js，细档开；routeOptions 里写明的为准）
  // 每轮都从热启动那张出发（place.js 的 runRound）、接不上站不退回站列（下面的 noSide）、太细长算不可行（layout/shared.js 的 lankyHardOn）：
  // 网页和考卷的三档都开（web/src/worker.js、tools/exam/cells.js 的 EFFORT），命令行、直接调规划器默认关；routeOptions 里写明的为准。
  // 档位上的大搜小搜交接（handoffLeft）、几张骨架（skeletons）、大搜步数（bigIters）、接站寻路启发值（attachHeur）同样交给 routeOptions
  for (const k of ['warmAll', 'sideFallback', 'lankyHard', 'handoffLeft', 'skeletons', 'bigIters', 'attachHeur']) if (options[k] != null && routeOptions[k] == null) routeOptions[k] = options[k];
  // 目标长宽比（只有排版内核看，typeset.js 的 widthRange）：档位给的 options.aspectTarget（美观档 16:9）在宽、长上限都没写时才交给 routeOptions，
  // 长宽比上限比它小时按上限；竖排（orient 'v'：这一帧横着排、出蓝图整张转 90°）取倒数，转完还是横的。routeOptions 里写明的为准（竖排也不取倒数）
  if (options.aspectTarget > 0 && routeOptions.aspectTarget == null && routeOptions.maxWidth == null && routeOptions.maxHeight == null) {
    const a = routeOptions.maxAspect > 0 ? Math.min(options.aspectTarget, routeOptions.maxAspect) : options.aspectTarget;
    routeOptions.aspectTarget = options.orient === 'v' ? 1 / a : a;
  }
  // 按纬度区排（calc.zone，网页左栏「建设纬度」）：单张蓝图要整张落在那区最矮的纬度带里，图高不超过那几行、宽不超过一圈的格数（gamedata.js 的 latZone），
  // 是硬上限（超了不可行），比传进来的上限小时按它。放在长宽比目标后面：这两个上限不算用户写的上限，美观档照旧往 16:9 排。
  // 竖排（orient 'v'）这一帧的长、宽是出图后的宽、长，不管；calc.zoneCap 为 false（网页左栏的两档，gamedata.js 的 freeZone）不封
  if (calc.zone && calc.zoneCap !== false && options.orient !== 'v') {
    const { rows, cells } = latZone(calc.zone);
    if (!(routeOptions.maxHeight > 0 && routeOptions.maxHeight <= rows)) routeOptions.maxHeight = rows;
    if (!(routeOptions.maxWidth > 0 && routeOptions.maxWidth <= cells)) routeOptions.maxWidth = cells;
  }
  // 喷增产剂：喷吃到增产的那几组的原料（calc.spray.items），走线给这几种带留喷涂机的空当（layout/belts.js），
  // 喷涂机放在吃到增产的那几组（calc.spray.to）取料之前、不喷的工厂取完之后
  if (calc.spray) Object.assign(routeOptions, { sprayItems: calc.spray.items, sprayTo: calc.spray.to });
  // 喷涂时放开第 4 条轨（route.js 的 fourthTrack：每根分拣器都够得着才算数）；不喷的照旧最多 3 条
  if (calc.spray && routeOptions.fourthTrack == null) routeOptions.fourthTrack = true;
  // 下面五项是排版内核的口径，内核 auto 换主干内核、从排版内核那张热启动的那一次（options.masterWarm，见 planCore）也用：
  // 按主干内核的口径，排版内核排满的行上通道要 4~6 条轨，同一张图罚分多好几倍
  const tsRules = routeOptions.core === 'typeset' || !!options.masterWarm;
  // 排版内核也放开第 4 条轨：行都铺满，大线的通道常要 4 条轨
  if (tsRules && routeOptions.fourthTrack == null) routeOptions.fourthTrack = true;
  // 宽通道（route.js 的 wideTracks：5~6 条轨，每根分拣器都够得着才算数）也只在排版内核开
  if (tsRules && routeOptions.wideTracks == null) routeOptions.wideTracks = true;
  if (tsRules && routeOptions.sideSplit == null) routeOptions.sideSplit = true;
  // 热启动那次不限主干内核的合并、挪台超运力（place.js 的 capMoves）：从头排时限了可行的多，接着排版内核那张修时限了可行的反而少
  // 进出口各归一边时照限：两边分着走的时候，超运力的一块还能一头往左一头往右；都往一边走就拆不开了（铁块 5,400、最低配，12 个种子排成 6 → 12）
  // 跨线图的一块也照限：一行有六百到八百格，并出来的块一条带运不过来的话再也拆不开
  if (options.masterWarm && routeOptions.capMoves == null && !routeOptions.portSides) routeOptions.capMoves = !!routeOptions.maxHeight && !!calc.rowSide;
  if (tsRules && routeOptions.exactSplit == null) routeOptions.exactSplit = true;
  // 跨线图的一块：一条通道有几百格长，一段一段定轨；小搜的动作多半在一处附近做，右边没动过的留在原地
  if (calc.rowSide && routeOptions.maxHeight) {
    routeOptions.trackSteps ??= true;
    routeOptions.trackCuts ??= true;
    if (options.masterWarm) {
      routeOptions.hold ??= CROSS_STRIP.hold;
      routeOptions.nearMoves ??= CROSS_STRIP.near;
    }
  }
  // 排版内核：够不着电每个目标按 2000 罚（主干内核 300）。行都铺满，大线最后常剩十来个够不着电的目标，300 一个时搜索宁可留着它们换面积；
  // 后处理放不下塔照样不可行，和供给顺序、超轨一样当硬约束
  if (tsRules) routeOptions.penalty = { power: 2000, ...routeOptions.penalty };
  return { routeOptions, pileAuto, power, powerOptions };
}
