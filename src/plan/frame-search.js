// 一次 planFrame 的搜索参数：每一段搜什么、走几步、从哪张出发。
import { relayStarts } from './place.js';
import { SPRAY_RELAY } from './spray-tune.js';
import { CROSS_STRIP } from './tuning.js';
import { ITER_RAMP_BASE, ITER_RAMP_MIN, PLAN_HANDOFF as HANDOFF, RETRY_SEED, SEARCH_ITERATIONS, SEARCH_RESTARTS, SEARCH_SEED, UNTIL_SEED } from './tuning-live.js';

/** 每一段的搜索参数。frame：planFrame 共用的东西 */
export function frameSearch(frame) {
  const { calc, options, graph, strip, station, routeOptions, maxRetries, carving, choose, upstream, flatFor, ff, deadline, stopAt } = frame;

  frame.rampSeg = 0; // 这一次 planFrame 里已经搜了几段（iterRamp 用）：每次 planFrame 各数各的，内核交接、竖排横排各排一次、检查没过重排都从 0 数起
  // 接边缘站又喷增产剂的图，原料进来那头留不留喷涂机的直带，一段一换：不留时（layout/belts.js 的 sprayGapOff 'in'）喷涂机骑在站接过来的带子上
  // （addons.js 沿整条链找地方），图小得多，偶尔没地方骑、喷不上；留着的稳。单数段不留、双数段留，候选放在一起挑。
  // 头一段不留就喷不上的，当这一段没搜过，从留着的重新开始、以后都留（见 frame.js 里 frame.gapTurns = false 那句），换主干内核也带过去（options.sprayGapTurns）。
  // 继续优化（more）那几段照挑中那张的走法。一共只搜一段的（没有第二次机会）不轮，routeOptions 写明了 sprayGapOff 的照写明的
  // 跨线的块（routeOptions.westItems 不空）不轮，接站、估站位、放增产剂带也都照以前的：站和喷涂机挤紧了，块间的带子走不到接缝，要整块重搜
  frame.gapSeg = 0;
  frame.gapTurns = !!calc.spray && options.sprayGapTurns !== false && routeOptions.sprayGapOff == null && !routeOptions.westItems?.length && (maxRetries > 0 || !!options.untilTarget);
  const searchOpts = (ro, timeLimit, ramp = true) => {
    if (ramp && frame.gapTurns && station?.place === 'edge' && frame.gapSeg++ % 2 === 0) ro = { ...ro, sprayGapOff: 'in' };
    // 跨线图的一块：骨架少占几行，留给接站、增产剂带
    if (strip) ro = { ...ro, maxHeight: ro.maxHeight - CROSS_STRIP[graph.rowSide] };
    const o = { ...options, routeOptions: ro, timeLimit };
    // 排版内核每轮走几步（routeOptions.bigIters，正整数；默认不写，照档位的步数；实验用）：排版内核降下来的硬罚大半在头一成步数里，
    // 后面磨不动，短一点省下的给接力、给主干内核。只改排版内核的搜索，主干内核照档位
    if (ro.core === 'typeset' && Number.isInteger(ro.bigIters) && ro.bigIters > 0) o.iterations = ro.bigIters;
    // 步数逐段翻倍（options.iterRamp = N，大于 1 的数；默认不写，每段照档位的步数）：第 k 段（从 0 数）走 步数 × min(1, 2^k ÷ N) 步，不少于 ITER_RAMP_MIN。
    // 多数线第一段就达标，用不着走满；没达标的两三段以后就回到满步数。继续优化（more）那几段不算在内、照满步数走
    if (ramp && options.iterRamp > 1) {
      o.iterations = Math.max(ITER_RAMP_MIN, Math.round((o.iterations ?? ITER_RAMP_BASE) * Math.min(1, Math.pow(2, frame.rampSeg) / options.iterRamp)));
      frame.rampSeg++;
    }
    // 步数打折（options.stepScale）：换起点再搜的几回用。不写进 routeOptions，初始解的名次按 routeOptions 记，写了就认不出是同一份。继续优化照满步数走
    if (ramp && options.stepScale) o.iterations = Math.max(1, Math.round((o.iterations ?? SEARCH_ITERATIONS) * options.stepScale));
    delete o.stepScale;
    delete o.iterRamp; // 只在这里用
    delete o.frameStop; // 定宽补排只在这里用，两个引擎共用
    delete o.carve; // 只在后处理完、挑候选之前用
    delete o.carveStationPrefs;
    delete o.deferWarpers;
    delete o.station; // 物流站已经折进 routeOptions
    delete o.avoidStations; // 同上
    delete o.untilTarget; // 下面几个只在这里用；回调也传不进帮手线程
    delete o.onRound;
    delete o.onLikely;
    delete o.giveUpAfter;
    delete o.finishCache;
    delete o.finishTwin; // planLineAsync 自己看
    delete o.rerouteAhead; // 提前重走的开关，只在这里看（aheadOn）
    delete o.searchAhead; // 提前开下一段的开关和主干内核那一次的第一段（peekNext）
    delete o.finishAhead; // 退火完就收尾的开关（beginOf）
    delete o.peekMaster;
    delete o.sprayGapTurns;
    delete o.pileFrom;
    delete o.relay;
    delete o.spares;
    delete o.dense;
    delete o.carry;
    delete o.graph;
    // 每段少开几轮（routeOptions.lanes，默认不限）：1 以上是最多几轮，0~1 是档位轮数的几成（往上取整）。轮少了同时跑的线程少，
    // 都落在快的核上、互相抢得少，一轮走完同样的步数快得多；轮数多少对结果影响小
    const lanes = Number(ro.lanes);
    if (lanes > 0) o.restarts = Math.max(1, Math.min(o.restarts ?? SEARCH_RESTARTS, lanes < 1 ? Math.ceil((o.restarts ?? SEARCH_RESTARTS) * lanes - 1e-9) : Math.floor(lanes)));
    // onSnapshot（实时预览的快照钩子）留着：单线程驱动就地执行用得上；多线程驱动发活前自己删（见 planLineAsync），
    // 帮手线程按 snapshotMs 开关自己装钩子（web/src/worker.js 的 task 分支）
    return o;
  };
  // 接力退火（排版内核）：后面每一段从目前最好那张接着退一半的轮（place.js 的 warm），不是都从头再来：
  // 大线一段段从头搜，常常每段都卡在同一个地方
  const warmOf = (c) => (routeOptions.core === 'typeset' && c?.seq ? { seq: c.seq, W: c.W, bays: c.bays ?? null, gaps: c.gaps ?? null } : null);
  // 已有能拼的轮次后，为了两区等宽才补排的那块，接力小搜第一段仍不可行就交回上层试别的宽度。
  // 这里只跳过两段重试循环，接站回退、候选收尾、两区挑图和独立检查不变。
  const stopAfter = (L) => options.frameStop === true && !!options.masterWarm && routeOptions.rowWidth > 0 && routeOptions.maxWidth > 0 && !L.feasible;
  // 仍要搜下一段时，起点跟随原批骨架，免得裁图改变未搜各段的种子路径。
  // 用户点继续优化则接着实际交图的 pick（见 frame-last.js 的 more）。
  const nextWarm = (p) => warmOf(carving() && p.layout.feasible ? choose(frame.finished, true) : p);
  frame.tried = null;
  frame.lastPick = null;
  /**
   * 主干内核接着搜的段也从最好那张出发：排版内核交来的骨架每段都从头降温，搜出来的最好那张不接着用的话，后面各段只是换种子重来。
   * 能用了各轮都从最好那张出发；还不能用时偶数轮从它出发，奇数轮照旧从骨架出发。接不上站、集装机放不下、漏喷、供电差几台这些后处理才看得出，
   * 退火看不见，从那张出发只会又排出一堆同样救不回来的，不接
   */
  const finishFault = (L) => L.unattached || L.stackShort || L.sprayMissed || L.penalties.some((x) => x.kind === 'power');
  const relayMaster = (o, p) => {
    if (!options.relay || routeOptions.core === 'typeset' || !options.masterWarm || frame.fallback) return false;
    const c = carving() && p.layout.feasible ? choose(frame.finished, true) : p;
    const L = c.layout;
    if (!c.rows?.length || L.laneRepair || (!L.feasible && (upstream || finishFault(L)))) return false;
    const st = { rows: c.rows, blocks: c.blocks, pads: c.pads };
    const old = options.masterWarms ?? [options.masterWarm];
    // 还不能用时：最好那张、上一段别的轮各自排到的（毛病少的先，形状不同）、原来的骨架轮着来
    const own = options.relay.lanes && !L.feasible ? (frame.lastSk ?? []).filter((x) => `${x.width}x${x.height}` !== `${L.width}x${L.height}`).slice(0, options.relay.lanes).map((x) => ({ rows: x.rows, blocks: x.blocks, pads: x.pads })) : [];
    const from = L.feasible ? [st] : own.length ? [st, ...own] : null;
    o.masterWarms = Array.from({ length: Math.max(2, o.restarts ?? SEARCH_RESTARTS) }, (_, s) => (from ? from[s % from.length] : s % 2 === 0 ? st : old[s % old.length]));
    return true;
  };
  /**
   * 接着搜的一段从哪张出发、走几步：主干内核接力时，还不能用的段步数打 relay.hard 折，能用以后打 relay.steps 折。
   * still：连着几段没进步了。短段走 relay.long 段还没进步就改回整段；罚分每段降一点、毛病却一处没少的也算没进步（flatFor，只看大线）
   */
  const setWarm = (o, p, still = 0) => {
    const warm = nextWarm(p);
    if (warm) o.warm = warm;
    const relay = relayMaster(o, p);
    const cut = options.relay && routeOptions.core !== 'typeset' && (p.layout.feasible ? relay && options.relay.steps : still < (options.relay.long ?? Infinity) && !flatFor() && options.relay.hard);
    if (cut) o.iterations = Math.round(o.iterations * cut);
    if (strip && routeOptions.core !== 'typeset') o.iterations = CROSS_STRIP.next;
    if (SPRAY_RELAY && upstream && !frame.fallback && options.masterWarms?.length > 1 && p !== frame.lastPick) {
      frame.tried = relayStarts(graph, o, p, frame.tried, HANDOFF.gain);
      frame.lastPick = p;
    }
    return relay;
  };
  // 挑中 p 以后的下一段：重试的第 k 段、接着搜的第 k 段各用什么参数。w 是这一段之前的面积权重
  const retrySearch = (k, w, p) => {
    const stuck = ff && !p.layout.feasible;
    const areaWeight = stuck ? w : w * 2;
    const o = searchOpts({ ...routeOptions, areaWeight }, deadline ? deadline - Date.now() : options.timeLimit ?? null);
    if (setWarm(o, p) || stuck) o.seed = (options.seed ?? SEARCH_SEED) + RETRY_SEED * (k + 1); // 都从最好那张出发时同一个种子会走同样的路
    return { aw: areaWeight, o };
  };
  const untilSearch = (k, w, p, still = 0) => {
    const areaWeight = ff && !p.layout.feasible ? routeOptions.areaWeight ?? 1 : Math.min(w * 2, 16); // 还不可行：面积权重回到原值，只换种子
    const o = searchOpts({ ...routeOptions, areaWeight }, Math.min(options.timeLimit ?? Infinity, stopAt - Date.now()));
    o.seed = (options.seed ?? SEARCH_SEED) + UNTIL_SEED * k;
    setWarm(o, p, still);
    return { aw: areaWeight, o };
  };

  return { searchOpts, warmOf, stopAfter, retrySearch, untilSearch };
}
