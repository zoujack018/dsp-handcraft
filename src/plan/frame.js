// 一次规划的主流程（planFrame）：搜一段、收尾、定稿，不够好接着搜，最后交图。
// 共用的东西都放在 frame 这一个对象里：不变的（graph、options……）各文件开头取出来用，会变的（frame.pick、frame.finished……）一直写成 frame.名字。
import { BELT_SPEED, latZone } from '../gamedata.js';
import { spaceStats } from '../metrics/space.js';
import { rerouteCtx, sorterStackCtx } from './finish-one.js';
import { frameCandidates } from './frame-candidates.js';
import { frameControl, leftOf } from './frame-control.js';
import { frameFinish } from './frame-finish.js';
import { frameLast } from './frame-last.js';
import { frameNext } from './frame-next.js';
import { frameOptions } from './frame-options.js';
import { frameRounds } from './frame-rounds.js';
import { frameSearch } from './frame-search.js';
import { frameSettle } from './frame-settle.js';
import { buildGraph } from './graph.js';
import { groundOptions } from './ground.js';
import { softKind } from './layout/score.js';
import { DEFAULTS as ROUTE_DEFAULTS, stackCapOf } from './route.js';
import { sprayTarget } from './spray-target.js';
import { SPRAY_RELAY, spraysUpstream } from './spray-tune.js';
import { stationSlots } from './stations.js';
import { CROSS_AFTER, CROSS_STRIP, CROSS_WAY_OUT } from './tuning.js';
import { ATTACH_TRIES, PLAN_RETRIES, SPRAY_PLAN, TARGET_SPACE } from './tuning-live.js';

/**
 * 物流站选项统一成 { place, stack }：
 *   place 'edge'（默认）：搜索时就估算站放进哪块空地，排完紧凑布局再把站放进去，用 A* 直接接到各段端头（stations.js）
 *   place 'side'：站排在最左侧的站列，生产区让出站列和主干走廊（layout/ports.js）
 * 兼容旧写法 routeOptions.station = { stack }。
 */
export function stationOption(options = {}) {
  const s = options.station ?? options.routeOptions?.station ?? null;
  if (!s) return null;
  return { type: s.type === 'pls' ? 'pls' : 'ils', place: s.place === 'side' ? 'side' : 'edge', stack: Math.max(1, Number(s.stack) || 1), slots: s.slots ?? null };
}

/** 占位候选（planFrame 的 hold，routeOptions.sideFallback === false 时）的最终代价在搜索代价上加多少：比任何接上站的候选都大 */
const UNATTACHED_COST = 1e9;

/**
 * 结果上挂「接着搜要的东西」（resume，只在内存里用）：不可枚举，展开、JSON、结构化克隆、deepEqual 都看不见它，
 * 所以不传继续优化时返回值和以前一样。各层包装（planCore、planFresh、planOriented、planSteps、驱动）展开结果时用 keepResume 带上
 */
export function withResume(obj, st) {
  // 未折算时只加不可枚举的别名，展开后也在这里补回。不喷涂的结果序列化不变。
  if (obj.effectiveTargetSpace == null) Object.defineProperty(obj, 'effectiveTargetSpace', { value: obj.targetSpace });
  Object.defineProperty(obj, 'resume', { value: st, enumerable: false, configurable: true, writable: true });
  return obj;
}

/** 在一个方向上规划（宽、长上限按给定的算） */
export function* planFrame(calc, options) {
  const graph = options.graph ?? buildGraph(calc); // options.graph：planCore 建好的那份
  const flipInputs = spraysUpstream(calc);
  // 排紧的行要给电力感应塔留缝（typeset.js 的 gapOn）：记在计算器的结果里（calc.rowTower），帮手线程照 calc 重建的图才一样
  if (graph.rowSide && options.power === 'tesla' && !graph.rowTower) throw new Error('跨线图排紧的块用电力感应塔时，计算器输入要带 rowTower（plan/crossplan.js 的 place）');
  const t = Date.now();
  const station = stationOption(options); // 回退时会改成 side
  const target = options.targetSpace ?? TARGET_SPACE;
  const effectiveTargetSpace = sprayTarget(calc, target); // 只管达标和收手，段内挑图、裁剪仍按原目标
  const upstream = SPRAY_RELAY && spraysUpstream(calc);
  const { routeOptions, pileAuto, power, powerOptions } = frameOptions(calc, options, station);
  const deadline = options.timeLimit ? t + options.timeLimit : null;
  const maxRetries = options.adaptive === false ? 0 : options.retries ?? PLAN_RETRIES;
  // 即使没有额外增叠，高纬的工厂和站旁也要按实际格宽给喷涂机留位置。
  const coaterEw = calc.zone && (calc.sideLabSplit || (calc.zone === 'high' && calc.spray)) ? latZone(calc.zone).ew : null;
  const carving = () => options.carve === true && (options.orient ?? 'h') === 'h' && station?.place !== 'side' && !routeOptions.avoidStations?.length && !routeOptions.westItems?.length;
  /** 跨线图的一块：挨着分割线、封了行数，又长又满 */
  const strip = !!graph.rowSide && !!routeOptions.maxHeight;
  const ctx = (aw = routeOptions.areaWeight ?? 1) => ({ ...(options.economy ? { economy: true } : null), ...(graph.rowSide ? { rowSide: graph.rowSide } : null), ...(carving() ? { carve: true } : null), ...(coaterEw ? { coaterEw } : null), station: station && { ...station }, power, powerOptions, maxWidth: strip && routeOptions.maxWidth ? routeOptions.maxWidth + CROSS_STRIP.wider : routeOptions.maxWidth, maxHeight: routeOptions.maxHeight, ...(strip ? { strip: true } : {}), noGrounding: !!options.noGrounding, ground: groundOptions(routeOptions), aw, spray: calc.spray ? calc.spray.level : 0, sprayItems: calc.spray?.items ?? null, sprayTo: calc.spray?.to ?? null, pile: !!options.pile, sprayRate: calc.spray?.rate ?? 0, stackCap: stackCapOf(routeOptions), ...sorterStackCtx(routeOptions), ...rerouteCtx(routeOptions), ...(routeOptions.attachKeep != null ? { attachKeep: routeOptions.attachKeep } : {}), ...(routeOptions.attachHeur === true ? { attachHeur: true } : {}), ...(calc.spray && station?.place === 'edge' && routeOptions.attachCoat !== false && !routeOptions.westItems?.length ? { attachCoat: true } : {}), ...(calc.spray && station && !routeOptions.westItems?.length && (routeOptions.sprayPlan ?? SPRAY_PLAN) > 0 ? { sprayPlan: routeOptions.sprayPlan ?? SPRAY_PLAN, sprayCap: BELT_SPEED[routeOptions.belt ?? ROUTE_DEFAULTS.belt] * 60 * Math.max(1, station.stack) } : {}), ...(station?.place === 'edge' && !routeOptions.westItems?.length && (routeOptions.attachTries ?? ATTACH_TRIES) > 0 ? { attachTries: routeOptions.attachTries ?? ATTACH_TRIES } : {}), ...(routeOptions.sprayTidy === true ? { sprayTidy: true } : {}), ...(calc.spray && !station && !routeOptions.westItems?.length && routeOptions.sprayFan !== false ? { sprayFan: true, sprayCap: BELT_SPEED[routeOptions.belt ?? ROUTE_DEFAULTS.belt] * 60 } : {}), ...(routeOptions.holdHoles != null ? { holdHoles: routeOptions.holdHoles } : {}), ...(routeOptions.pilerRoom === false ? { pilerRoom: false } : {}), ...(routeOptions.avoidStations ? { avoidStations: routeOptions.avoidStations } : {}), ...(routeOptions.westItems?.length ? { westItems: routeOptions.westItems, ...(graph.rowSide ? { wayOut: CROSS_WAY_OUT } : {}) } : {}) });

  const { pool, lanky, choose, originalSpace, pushUp, repriced, markPile } =
    frameCandidates(graph, options, routeOptions, target, pileAuto);
  const lankyOnly = (L) => L.penalties.some((x) => x.kind === 'lanky') && L.penalties.every((x) => x.kind === 'lanky' || softKind(x.kind)) && !L.sprayMissed;
  const noSide = routeOptions.sideFallback === false && station?.place === 'edge'; // 不退回站列，见下面的 holdIf
  // 可行优先：最好那张还不可行时，加重面积只会把图挤得更密、更难可行，这时面积权重不加，换个种子再搜；可行了才加重面积去压利用率
  const ff = options.feasibleFirst !== false;
  // 不可行时仍按原条件重试，别因喷涂折算跳过降罚的段。
  // 跨线图的一块（挨着分割线、封了行数）：排得成就很难得，能用的一出来再多搜 CROSS_AFTER 段就停，不追利用率
  let firstOk = null; // 第几段头一次有能用的
  // 小搜排出能用的以后最多再接几段（relay.tail，不写是搜到达标或没长进）：后几段省得很少，不如留给换起点的那一回（relay.together）
  const tail = strip ? CROSS_AFTER : options.masterWarm && routeOptions.core !== 'typeset' ? options.relay?.tail : null;
  const enough = (L) => tail != null && L.feasible && frame.rounds - (firstOk ??= frame.rounds) >= tail;
  const early = () => !!options.masterWarm && routeOptions.core !== 'typeset' && !strip && frame.rounds < (options.relay?.least ?? 0); // 小搜还没走满 relay.least 段
  const needsRetry = (L) => (strip ? !L.feasible : early() || ((L.space.space < (L.feasible ? effectiveTargetSpace : target) || lanky(L)) && !enough(L)));
  const met = (L) => !!L.feasible && !early() && (enough(L) || (L.space.space >= effectiveTargetSpace && !lanky(L)));
  const stopAt = options.untilTarget ? t + options.untilTarget.maxMs : null;
  const segCap = options.untilTarget?.maxSegments ?? Infinity;
  // 交接与早停只看本帧。预测下一段时只借用记录，退出预测一定还原。
  const { big, handoffOn, flatFor, hopeLost, hopeless, handOver, preview } =
    frameControl(graph, options, routeOptions, lankyOnly, (layout) => met(layout));

  const frame = {
    calc, options, graph, strip, station, routeOptions, powerOptions, pileAuto, t, deadline,
    stopAt, segCap, maxRetries, target, effectiveTargetSpace, upstream, flipInputs, noSide, ff,
    carving, ctx, lankyOnly, needsRetry, met, pool, lanky, choose, originalSpace, pushUp, repriced, markPile,
    big, handoffOn, flatFor, hopeLost, hopeless, handOver, preview,
  };
  // 搜的过程里会变的：下面几份和这里都读、都改，一直写成 frame.名字。还有几个在别处起头：gapTurns、gapSeg、rampSeg、tried、lastPick（frame-search.js），bySource（frame-finish.js）
  frame.finished = [];
  frame.pick = null; // 目前挑中的那张
  frame.fallback = false; // 退回过站列没有
  frame.unattached = 0; // 几段是靠占位（hold）撑着的
  frame.aw = routeOptions.areaWeight ?? 1;
  frame.rounds = 1;
  // 后面的要用前面的，次序不能换。holdIf 和 peekNext 建得晚，用的地方写 frame.holdIf、frame.peekNext
  for (const part of [frameFinish, frameSearch, frameNext, frameSettle, frameRounds, frameLast]) Object.assign(frame, part(frame));
  const { searchOpts, beginOf, dropPre, finish, finishSearch, stopAfter, startNext, handNow, handBack, settle, relaxPile, retryRounds, untilRounds, finalPick, more, rough, ready } = frame;

  const firstSearch = searchOpts(routeOptions, options.timeLimit ?? null);
  if (options.relay?.first && options.masterWarm && routeOptions.core !== 'typeset') firstSearch.iterations = Math.round(firstSearch.iterations * options.relay.first);
  if (strip && routeOptions.core !== 'typeset') firstSearch.iterations = CROSS_STRIP.first;
  // 反正要交给小搜、小搜排出来的十有八九更小：大搜能用的不收尾，直接交（relay.raw）。喷涂的要收了尾才知道漏没漏喷，照旧
  const raw = !!options.relay?.raw && options.relay.least > 0 && handoffOn && !strip && !calc.spray;
  let result = yield { kind: 'search', graph, options: firstSearch, ...beginOf(firstSearch.routeOptions, ctx()) };
  // 先探一段（options.scout，跨线图挑分法用）：大搜头一段剩的毛病比这么多还多的，多半排不成，不收尾也不接着搜，交回去换一种分法
  if (options.scout != null && routeOptions.core === 'typeset' && !result.layout.feasible && leftOf(result.layout) > options.scout) {
    const layout = { ...result.layout, feasible: false, unattached: true, space: spaceStats(result.layout) };
    return { gaveUp: true, scouted: leftOf(result.layout), graph, rows: result.rows, pads: result.pads, blocks: result.blocks, streets: result.streets, layout, station, searchRounds: 1, ms: Date.now() - t };
  }
  // 带几张骨架（routeOptions.skeletons，见 handBack）：最近一段搜索结果里各轮挑出来的那几张（place.js 的 skeletonsOf），关着时没有
  frame.lastSk = result.skeletons ?? null;
  if (raw && result.layout.feasible && result.rows?.length) return frame.handRaw(result);
  frame.finished = dropPre(yield* finishSearch(result, firstSearch.routeOptions, ctx(), [], { loop: null, k: 0 }));
  if (firstSearch.routeOptions.sprayGapOff && frame.gapTurns && !frame.finished.some((x) => x.layout.feasible) && (!frame.finished.length || frame.finished.some((x) => x.layout.sprayMissed))) {
    frame.gapTurns = false;
    frame.rampSeg = 0;
    result = yield { kind: 'search', graph, options: searchOpts(routeOptions, deadline ? Math.max(options.timeLimit * 0.5, deadline - Date.now()) : options.timeLimit ?? null), ...beginOf(routeOptions, ctx()) };
    frame.lastSk = result.skeletons ?? null;
    frame.finished = dropPre(yield* finishSearch(result, routeOptions, ctx(), [], { loop: null, k: 0 }));
  }
  // 退回站列：改用靠左侧的站列重新搜索（不是悄悄丢掉物流站），之后这一次 planFrame 一直是站列
  const sideSearch = function* () {
    frame.fallback = true;
    station.place = 'side';
    delete routeOptions.sprayTidy;
    routeOptions.station = { type: station.type, stack: station.stack, slots: station.slots && { ...station.slots, cap: stationSlots(station.type) } };
    delete routeOptions.externalStack;
    delete routeOptions.stationHoles;
    delete routeOptions.freeEnds;
    delete routeOptions.stationSlots;
    // 退回站列要重搜一遍：大产线第一遍搜索常常把时间上限用光，这里至少再给原预算的一半，不然只剩 1 秒搜出来的是废图
    result = yield { kind: 'search', graph, options: searchOpts(routeOptions, deadline ? Math.max(options.timeLimit * 0.5, deadline - Date.now()) : options.timeLimit ?? null), ...beginOf(routeOptions, ctx()) };
    frame.lastSk = result.skeletons ?? null;
    frame.finished = dropPre(yield* finishSearch(result, routeOptions, ctx()));
  };
  // 不退回站列（routeOptions.sideFallback === false，默认不写是退回，网页和考卷的三档都开）：候选都接不上站时当成「还不可行」接着搜。
  // 手里放一张占位的候选（hold）：这一段搜索最好的那张，标成不可行、没接站（unattached），最终代价加 UNATTACHED_COST，
  // 有接上站的候选时一定挑接上的；不带供电之前那份布局（pre），挑完重走、提前重走都不会用它。
  // 之后各段这一批也都接不上、手里还只有占位的时，再放这一段最好的那张（最好那张跟着搜索走）；有真接上站的以后不再放。
  // 搜到最后挑中的还是占位的，才退回站列（sideSearch），用它的结果交图。开没开是上面的 noSide
  const hold = (res) => holdOf(pool(res, routeOptions, false)[0]);
  const holdOf = (c) => {
    const L = { ...c.layout, feasible: false, unattached: true };
    L.space = spaceStats(L);
    L.finalCost = L.cost + UNATTACHED_COST;
    return { ...c, layout: L };
  };
  const holdIf = (res, more) => (noSide && station.place === 'edge' && !more.length && frame.finished.every((x) => x.layout.unattached) ? [hold(res)] : []);
  if (!frame.finished.length && station?.place === 'edge') {
    if (noSide) frame.finished = [hold(result)];
    else yield* sideSearch();
  }
  frame.holdIf = holdIf;
  markPile(frame.finished, routeOptions.pileItems);
  if (options.carry) frame.finished = dropPre([...options.carry, ...frame.finished]);
  yield* startNext({ loop: null, k: 0 });
  frame.pick = yield* settle(frame.finished);
  frame.unattached = frame.pick.layout.unattached ? 1 : 0;
  // 物流站放进空地时搜索里的高架最多 4 层（route.js 的 DEFAULTS.maxLevel；站列模式、接站的线、增产剂带都是 6 层）：第一段搜完（接上站以后）
  // 最好那张还不可行时，后面各段搜索放到 6 层（有的线卡在高架层数上）。routeOptions 里写明了 maxLevel 的照写明的
  // 细长硬罚分（route.js 的 lankyHard）：只因为它不可行的（别的硬罚分都没有、喷涂也不缺）不算卡在高架层数、集装机上，这两样的放宽不因它触发
  const levelRelaxed = station?.place === 'edge' && routeOptions.maxLevel == null && !frame.pick.layout.feasible && !lankyOnly(frame.pick.layout);
  if (levelRelaxed) routeOptions.maxLevel = 6;
  relaxPile();
  pushUp(frame.pick.layout);
  // 空间利用率没到目标：把面积的权重加倍再搜（用剩下的时间），最多 retries 轮，达标就停；各轮的候选放在一起挑。
  // 网页的搜索力度按利用率目标分档（plan/tuning-live.js 的 EFFORT）
  const stop = stopAfter(frame.pick.layout);
  const retries = stop ? 0 : maxRetries;
  frame.aw = routeOptions.areaWeight ?? 1;
  hopeless(frame.pick.layout); // 只记数：第一段看不出降没降
  frame.stalled = hopeLost(frame.pick.layout); // 没进展、没指望，停下的
  // 按还剩几条交接时第一段搜完也看（剩得少的不用再搜一段）
  if (handoffOn && !frame.stalled && handNow()) return handBack();
  const back = (yield* retryRounds(retries)) ?? (options.untilTarget && !stop && !frame.stalled ? yield* untilRounds() : null);
  if (back) return back;
  // 按还剩几条交接时，接着搜的段用完（retries 用完、没进展停下、到时间或段数上限）最好那张还不可行，也交给主干内核：
  // 不把不可行的骨架当结果交出去。只因太细长不可行的不交（下面改回可行交图）
  if (handoffOn && !frame.pick.layout.feasible && !(!frame.pick.layout.unattached && lankyOnly(frame.pick.layout)) && !hopeLost(frame.pick.layout)) return handBack();
  if (frame.pick.raw && !strip) { // 跨线的块骨架自己就不行的，接上站也用不了，一张又要十几秒
    const done = yield* finish([frame.pick.raw], ctx(frame.aw));
    frame.finished = [...frame.finished.filter((x) => !x.raw), ...(done.length ? done : [holdOf(frame.pick.raw)])];
    frame.pick = yield* settle(frame.finished);
  }
  // 不退回站列时搜到最后挑中的还是占位的：这时才退回站列，总得交出一张图
  if (noSide && frame.pick.layout.unattached && !strip) { // 靠边的站列一定超过行数上限，不白搜
    yield* sideSearch();
    frame.pick = yield* settle(frame.finished, frame.pick);
  }
  yield* finalPick();
  const rest = { ...result };
  delete rest.candidates; // 候选只在这里用，不往外带
  delete rest.skeletons;
  const out = { graph, ...rest, rows: frame.pick.rows, pads: frame.pick.pads, blocks: frame.pick.blocks, streets: frame.pick.streets, layout: frame.pick.layout, station, stationFallback: frame.fallback, levelRelaxed, pileRelaxed: frame.pick.pileModel ?? null, ...(pileAuto && routeOptions.pileItems ? { pileFrom: routeOptions.pileItems } : {}), targetSpace: target, ...(effectiveTargetSpace !== target ? { effectiveTargetSpace } : {}), targetMet: met(frame.pick.layout), ...(tail != null && !strip ? { tailed: true } : {}), stalled: frame.stalled, searchRounds: frame.rounds, ms: Date.now() - t, ...(noSide ? { unattachedSegments: frame.unattached } : {}) };
  const spares = options.spares && frame.pick.layout.feasible ? frame.finished : null; // 没挑中的留着（planSpares）：产量不够时先从这里换
  // 接着搜（more）用不着的放掉：候选不再从这些里挑，最后一段搜索的结果（带着全部候选、骨架）也不要了
  frame.finished = null;
  frame.bySource = null;
  result = null;
  frame.lastSk = null;
  return withResume(out, { more, rough, ready, met, spares, lanky, k: 0, pick: frame.pick, rotated: false, ext: !station, gather: options.gather === true, calc });
}
