// 规划入口：计算结果 -> 生产图 -> 摆放搜索 -> 候选布局逐个做后处理（接物流站、高架落地、供电）-> 按最终指标挑一个
//
// 搜索（place.js + route.js）只管紧凑的生产区；后处理是一层层独立的步骤，作用在搜索留下的几个候选上，
// 最后按「面积 + 传送带」和空间利用率挑：利用率达标（默认 80%）的候选里挑代价最小的。
//
// 流程写成一个生成器 planSteps：要搜索、要做后处理时 yield 一个请求，由驱动去执行。
//   planLine       单线程驱动：请求就地执行（测试、命令行 --threads 1、网页没有帮手线程时）。
//   planLineAsync  多线程驱动：搜索的各轮退火、各个候选的后处理分给线程池并行（网页、命令行默认、考卷）。
// 没有时间上限时，两种驱动的结果一致；只剩候选存档满了以后、代价并列的候选留哪个可能不同（见 handoff「已知问题」）。
import { explainSorters } from './sorter-advice.js';
import { buildGraph } from './graph.js';
import { sprayTarget } from './spray-target.js';
import { refineLanes, verifiedLanes } from './lane-cuts.js';
import { LOOSE, gatherLayout } from './gather.js';
import { carvedDelivery, carveCandidates, carvePick, carveWinner, carveGroup, verifyOriginal } from './carve.js';
import { optimize, mergeRounds, precompute, cachedRank, rankCands, adoptCands, relayStarts, openKept } from './place.js';
import { SPRAY_RELAY, spraysUpstream } from './spray-tune.js';
import { addPower, placePower, fitPlacement, STUB_KEEP } from './power.js';
import { spaceStats } from '../metrics/space.js';
import { deliveredStats } from '../metrics/delivered.js';
import { attachStations, storeWarpers, linkWarpers, cropToContent, stationSlots, clearStubs } from './stations.js';
import { translateLayout } from './coordinates.js';
import { groundRoutes, groundOptions } from './ground.js';
import { rerouteBelts, rerouteOptions, beltStats, rerouteWorse } from './reroute.js';
import { addAddons, needsStacking } from './addons.js';
import { route, stackCapOf, productCapOf, sorterStackOf, looseRows, DEFAULTS as ROUTE_DEFAULTS } from './route.js';
import { isLanky } from './layout/shared.js';
import { SPRAY_FLIP } from './layout/belts.js';
import { crossedSprayInputs, softKind } from './layout/score.js';
import { BELT_SPEED, powerCells, item, realItem, latZone, lineZone, freeZone, FREE_ZONES, SPRAY_LEVELS } from '../gamedata.js';
import { chainTiles } from '../model/layout.js';
import { slopesCross } from '../rules/belts.js';
import { zeroWork, snapWork, workSince, addCounts } from './work.js';
import { rustOptimize, rustFinish, rustTask, openFinish, openLayout, engineMode } from './rust-engine.js';

export const TARGET_SPACE = 0.8;
/** 为了利用率达标，传送带最多比代价最小的候选多这么多 */
export const BELT_SLACK = 0.1;
/** 内核 'auto'：排版内核搜完这么多段、最好那张还不可行，就换主干内核、从那张热启动（planCore） */
export const AUTO_SEGMENTS = 2;
/**
 * 按骨架上还剩几条硬罚交接（routeOptions.handoffLeft === true，默认关，实验用；planFrame 的 handNow）：
 * 剩 now 条以内马上交；剩 hold 条以上接着搜，最多搜到 max 段（不少于 giveUpAfter），这一段硬罚合计没降到上一段的 1 − gain 以下就交；
 * 中间的照旧搜满 giveUpAfter 段交。剩得越少主干内核越修得成，剩得多时排版内核换接力再搜一段降得多
 */
export const HANDOFF = { now: 3, hold: 7, max: 4, gain: 0.1 };
/** 搜索那张带着这几种罚分，接站、供电这些后处理就救不回来，一定还是不可行（planFrame 的 peekNext 只拿它猜，猜错只费时间） */
const DEAD = new Set(['tracks', 'slow', 'level']);
/** 见 planFrame 的 pushUp */
const PUSH_MAX = 16;
// 没指望就早停（relay.quit）只看这么多台以上的线：几十台的搜着搜着还能排成，也花不了几秒
const QUIT_FROM = 100;
/** 原油精炼厂：有它的大线，自动集装机没地方放时先等几段再拆带（relay.pile） */
const REFINERY = 2308;
/** 短段搜不动会改回整段，常常这时才一下排开：整段也搜过这么多段还不降，才算没指望 */
const QUIT_FULL = 2;
const isDead = (L) => !L.feasible && L.penalties.some((x) => DEAD.has(x.kind) && x.amount > 0);
/** 步数逐段翻倍（options.iterRamp）时每轮最少走几步 */
const ITER_RAMP_MIN = 20;
/** 集装机放不下、只因为这个不可行时，后面各段放不下的那几种产物一条带依次按几台集装机够得着的排（route.js 的 pileItems；planFrame 的 relaxPile）；
 * 0 是产物带不放集装机，一条带不超过单条带运力 */
export const PILE_LADDER = [3, 1, 0];
/** 集装机放不下的那几种物品：真号 → 流量最大的那条带每分钟运多少 */
function shortItems(L) {
  const out = new Map();
  for (const ch of L.chains) {
    const id = realItem(ch.itemId);
    if (!L.stackShort.includes(`${item(id).name}（有一段`)) continue;
    for (const q of ch.parts) if (q.seg != null) out.set(id, Math.max(out.get(id) ?? 0, L.segments[q.seg].rate));
  }
  return out;
}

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

/**
 * 段两头超出首尾分拣器、又没有任何东西接着的格子裁掉（段按候选口位 tmin/tmax 留，分拣器实际落位可能在里面一格）。
 * 有腿（高架、口、仓的接线）接在这头、这一格是出入口、段留了喷涂空当或劈开过的都不动。
 * 裁到图框边上的那一格时整张重新裁边（stations.js 的 cropToContent）
 */
function trimSegmentEnds(L) {
  if (!L.sorterList?.length) return 0;
  const cols = new Map();
  for (const s of L.sorterList) {
    const c = cols.get(s.segId);
    if (!c) cols.set(s.segId, { lo: s.col, hi: s.col });
    else { c.lo = Math.min(c.lo, s.col); c.hi = Math.max(c.hi, s.col); }
  }
  const endUsed = new Set(); // 腿接着的段端、出入口所在格
  for (const l of L.legs) {
    if (l.to != null && l.to >= 0 && L.segments[l.to]) endUsed.add(`${l.to}:${L.segments[l.to].entryX}`);
    if (l.from != null && l.from >= 0 && L.segments[l.from]) endUsed.add(`${l.from}:${L.segments[l.from].exitX}`);
  }
  const portAt = new Set((L.ports || []).map((p) => `${p.x},${p.y}`));
  let cut = 0;
  let edge = false;
  for (const s of L.segments) {
    const c = cols.get(s.id);
    if (!c || s.sprayGap || s.split != null) continue;
    for (;;) {
      let moved = false;
      if (s.a < c.lo && !endUsed.has(`${s.id}:${s.a}`) && !portAt.has(`${s.a},${s.y}`)) {
        if (s.a === 0) edge = true;
        if (s.entryX === s.a) s.entryX = s.a + 1;
        if (s.exitX === s.a) s.exitX = s.a + 1;
        s.a += 1;
        cut++;
        moved = true;
      }
      if (s.b > c.hi && !endUsed.has(`${s.id}:${s.b}`) && !portAt.has(`${s.b},${s.y}`)) {
        if (s.b === L.width - 1) edge = true;
        if (s.entryX === s.b) s.entryX = s.b - 1;
        if (s.exitX === s.b) s.exitX = s.b - 1;
        s.b -= 1;
        cut++;
        moved = true;
      }
      if (!moved) break;
    }
  }
  if (cut) {
    if (edge) cropToContent(L);
    else L.belts -= cut;
  }
  return cut;
}

/** 整张图的带子里有几处原地竖直升降（同一格前后两节高度不同）：各条物品带（含劈开的死胡同那半）、增产剂带 */
function liftsLeft(L) {
  let n = 0;
  const scan = (tiles) => {
    for (let i = 1; i < tiles.length; i++) if (tiles[i][0] === tiles[i - 1][0] && tiles[i][1] === tiles[i - 1][1] && tiles[i][2] !== tiles[i - 1][2]) n++;
  };
  for (const chain of L.chains) {
    const { main, extra } = chainTiles(L, chain);
    scan(main);
    for (const t of extra) scan(t);
  }
  for (const p of L.proLines || []) scan(p.cells);
  return n;
}

/** 接不上站再接的那一次，替每个口留着段头头顶的第 1 ~ 几层（attachStations 的 keep） */
const ATTACH_KEEP = 3;

/**
 * 一个搜索候选走完全部后处理；接不上物流站时返回 null。只用到布局本身，可以放到后台线程里做。
 * ctx：{ station, power, powerOptions, maxWidth, maxHeight, noGrounding, ground（高架落地的选项，ground.js 的 groundOptions，变层税没开时 null）, aw, spray, sprayItems, sprayTo, pile, sprayRate,
 *        stackCap（产物带上放集装机，route.js 的 stackCapOf，0 是关着）, sorterStack（集装分拣器往带上叠几层，1 时不写）,
 *        attachKeep（接不上站再接的那一次留几层，写 0 是不再接；route 选项同名，不写是 ATTACH_KEEP）,
 *        attachCoat（接边缘站又喷增产剂时 true：接过来的线上替喷涂机留位置，见 rust/crates/plan/src/finish/seats.rs。只有 Rust 版做，JS 照旧不管；
 *        route 选项同名，写 false 不留；跨线的块不留）,
 *        sprayPlan（接站又喷增产剂时：增产剂带先定串法再铺，最多铺几回取最短，SPRAY_PLAN。也只有 Rust 版做；route 选项同名，写 0 照旧就近接；跨线的块不做）,
 *        sprayTidy（接站又喷增产剂时 true：几条原料出站就并排喷，接站、放喷涂机、铺增产剂带、最终代价都算上整不整齐，见 rust/crates/plan/src/finish/path.rs 的 Tidy。只有 Rust 版做；
 *        route 选项同名，写 false 照旧；跨线的块不做）,
 *        sprayCap（同 sprayPlan、sprayFan 一起给：一条增产剂带每分钟最多运几个，超了另开一条。接站是带子运力 × 站出货叠几层，不接站照不叠层算）,
 *        attachTries（接边缘站时：不到 2300 格的图，接站另换几种先后各做一遍、留最终代价最小的，ATTACH_TRIES。也只有 Rust 版做；route 选项同名，写 0 只接一遍；跨线的块不做）,
 *        sprayFan（不接站又喷增产剂时：增产剂带只开一个口，别的从已铺的带上用四向分流器分出去，分不出去的才另开口。也只有 Rust 版做；
 *        routeOptions.sprayFan 写 false 照旧每条另开口）,
 *        attachHeur（true 时接站的寻路换成看得见障碍的启发值，attachStations 的 heur；route 选项同名，默认关）,
 *        pilerRoom（写 false 时集装机放不下不挪头顶的高架，plan/addons.js 的 pilerRoom；route 选项同名，不写是挪） }
 */
export function finishOne(cand, ctx) {
  const { station, power, powerOptions, maxWidth, maxHeight, noGrounding, ground = null, aw = 1, spray = 0, sprayItems = null, sprayTo = null, pile = false, sprayRate = 0, stackCap = 0, sorterStack = 1 } = ctx;
  // 后处理改的是自己的一份。接物流站（edge）时 attachStations 自己先复制一份再改，供电预选只读布局，这里不用先复制；
  // 只有段两头直接裁在交来的布局上，所以交来的得是调用的一方不再用的一份（线程池里是结构化克隆，就地执行的驱动先复制，见 runRequest）
  let L = station?.place !== 'edge' ? structuredClone(cand.layout) : cand.layout;
  if (station && station.place !== 'edge') L.stationType = station.type;
  // 搜索代价里除了面积和带数以外的部分（惩罚、分拣器长度、叠层……），后处理不改变它们
  const other = searchOther(L, aw);
  // 段两头没用上的那一格裁掉（见 trimSegmentEnds），裁在搜索之后，不进代价
  trimSegmentEnds(L);
  if (station?.place === 'edge') {
    const opts = { type: station.type, stack: station.stack, maxWidth, maxHeight, maxLevel: L.noLift ? 0 : 6, siteLimit: 6, slots: station.slots, ...(ctx.attachHeur === true ? { heur: true } : {}) };
    if (spray && sprayTo?.length) opts.slots = { ...station.slots, proItem: SPRAY_LEVELS[spray].item };
    if (ctx.avoidStations) opts.avoid = ctx.avoidStations; // 块外的站（planLine 的 avoidStations）
    if (ctx.westItems) opts.west = ctx.westItems; // 不接站的物品（routeOptions.westItems）
    // ctx.attachTry：多线程驱动把下面一先一后的两次接站拆成两份活（planLineAsync 的 finishSplit）。'bare' 不选塔位、直接不预留接；
    // 'reserve' 只带预留接，接不上而预留不空时返回 { attachRetry: true }，由驱动用 'bare' 那份。没写时照下面一先一后做完。
    // 不预留的那次带着拆站（attachStations 的 split：哪一组所有站位都接不上就拆成两座站再接；一座站要接十来条带时站口周围挤不下）。
    // 拆站只在有一组接不上时才起作用，在那之前和不拆的一步不差：不拆能接上的，带着拆也是那个结果；不拆接不上的，
    // 不用先不拆跑一遍、失败了再带着拆从头跑
    const bare = { ...opts, split: true };
    // 要供电时先在紧凑布局上选好塔位，接站时绕开它们，免得站的接线把塔唯一能放的空地占掉
    // holdHoles 1 以上：搜索估的站位（L.holes.sites）当成已有的站，供电让开这几块空地、也给它们供电（route.js 的 holdHoles）
    const hold = (ctx.holdHoles ?? ROUTE_DEFAULTS.holdHoles) >= 1;
    const powerSites = (from) => {
      if (!power) return { reserve: [], reserveItem: null };
      const sites = hold && from.holes?.sites?.length ? from.holes.sites : null;
      const pre = placePower(sites ? { ...from, stations: sites.map(({ x, y }) => ({ x, y })) } : from, power, { ...powerOptions, maxWidth, maxHeight });
      return { reserve: pre.nodes.flatMap((n) => powerCells(pre.itemId, n.x, n.y)), reserveItem: pre.itemId };
    };
    // 这样都接不上的再接一次：先替每个口把段头头顶留出来（attachStations 的 keep），别的口的接线不从那儿穿，带着拆站，
    // 有预留塔位的带着塔位（供电的位置留得住）。只在不预留那次卡住的那一组有口的头顶被先接的站线占着时才接（stuck.wired，
    // attachStations 的 fail）：留头顶只治这一种，别的卡法（头顶压着段间高架、口贴着版面边上够不着站位）再接也是白接；
    // 前面接得上的和以前一步不差。sites 是已经选好的塔位（'bare' 那份活没选过，到这儿现选，和带预留那份选的一样）
    const keep = ctx.attachKeep ?? ATTACH_KEEP;
    const stuck = { levels: keep };
    const lastTry = { ...bare, fail: stuck };
    const keepTry = (from, sites) => {
      if (!keep || from.noLift || !stuck.wired) return null;
      const { reserve, reserveItem } = sites ?? powerSites(from);
      const got = attachStations(from, { ...bare, reserve, reserveItem, keep });
      if (got) got.attachKept = keep;
      return got;
    };
    if (ctx.attachTry === 'bare') L = attachStations(L, lastTry) ?? keepTry(L, null);
    else {
      const sites = powerSites(L);
      const { reserve, reserveItem } = sites;
      // 没有要预留的塔位时这一次就是不预留的那次
      const got = attachStations(L, reserve.length ? { ...opts, reserve, reserveItem } : lastTry);
      if (!got && reserve.length && ctx.attachTry === 'reserve') return { attachRetry: true };
      // 预留的塔位挡住了所有站位或接线时，不预留再试一次（塔位之后另找）
      L = got ?? (reserve.length ? attachStations(L, lastTry) : null) ?? keepTry(L, sites);
    }
    if (!L) return null;
    if (power && L.feasible) L = powerRoom(L, power, { ...powerOptions, maxWidth, maxHeight }, L.noLift ? 0 : 6);
  }
  // 高架落地（plan/ground.js）的升降是原地竖直的：不用原地升降（route.js 的 noLift）时不做
  if (!noGrounding && L.feasible && !L.noLift) groundRoutes(L, ground);
  // 翘曲器每站一格（增产剂之前：增产剂挑有空格的站存）
  const shared = station?.type === 'ils' && station.slots?.sharedWarper;
  if (L.stations?.length && (station?.slots?.warper || (shared && L.stations.length === 1))) storeWarpers(L);
  // 增产剂（吃到增产的那几组的原料进工厂前喷）和自动集装机（产物出线前叠层；运的超过一条带的产物带上集装）：在供电之前加，供电要给喷涂机、集装机通电
  const stack = needsStacking(L, stackCap, sorterStack);
  if (spray || pile || stack) {
    // 喷增产剂又要供电：增产剂带最后才连，先替供电选好一组设施位（L.powerReserve，同后处理重走），增产剂带绕开这些格；
    // 放供电时现选的要往外加地或覆盖不全、而这一组原样还能用，就用这一组（finishTail）。不然增产剂带常把配电站唯一能放的空地占掉。
    // 要往外加地的一组也记：外面那几座增产剂带本来就到不了，记下来是让里面那几座的位置留着（这样的一组放供电时不能原样用，
    // 位置留着现选还选得回来）；已经有一组（powerRoom 腾出来的）时，只换成不用加地的
    const reserve = () => {
      const pp = placePower(L, power, { ...powerOptions, maxWidth, maxHeight });
      const e = pp.extend;
      const inside = !e.left && !e.right && !e.bottom && !e.top;
      if (!pp.uncovered && (inside || !L.powerReserve)) L.powerReserve = { type: power, itemId: pp.itemId, nodes: pp.nodes.map(({ x, y }) => ({ x, y })) };
    };
    if (spray && power && L.feasible) reserve();
    // 不喷增产剂时，给集装机让位（addAddons 里挪头顶的高架）之前才记预留位
    const addOpts = { keepWarper: shared && L.stations?.length > 1, spray, sprayItems, sprayTo, coaterEw: ctx.coaterEw, pile, sprayRate, stackCap: stack ? stackCap : 0, sorterStack, powerOptions, roomReserve: power && !spray ? reserve : null, room: ctx.pilerRoom !== false };
    // 接了站的喷涂图：增产剂带先不许绕到图外面，全喷上了就用它；有喷不上的再放开四周两格从头放（跨线的块照旧，见 planFrame 的 gapTurns）
    const within = spray && L.stations?.length && !ctx.westItems?.length ? addAddons(structuredClone(L), { ...addOpts, inside: true }) : null;
    if (within && !within.sprayMissed && !within.stackShort) L = within;
    else addAddons(L, addOpts);
    // 集装机放不下（有一段带上单个物品占的格位超过一条带的运力）：那条带运不过来，按不可行处理
    if (L.stackShort) {
      L.feasible = false;
      L.penalties = [...L.penalties, { kind: 'belt', amount: 0, msg: L.stackShort }];
    }
    // 有带子没喷上（没地方骑喷涂机或接不上增产剂带）：没喷到的料进工厂就没有增产效果，按不可行处理
    if (L.sprayMissed) {
      L.feasible = false;
      L.penalties = [...L.penalties, { kind: 'spray', amount: 0, msg: `${L.sprayMissed} 条进工厂的带没喷上增产剂（${L.addonNotes.join('；')}）` }];
    }
  }
  // 后处理重走只做挑中的那张时（planFrame 的 mode 'pick'）：记一份供电之前的布局，挑完拿它接着做后半段（finishTail），不用从头再接一遍站
  const pre = ctx.keepPre ? { layout: structuredClone(L), other } : null;
  L = finishTail(L, ctx, other);
  return pre ? { ...cand, layout: L, pre } : { ...cand, layout: L };
}

/**
 * 给供电让位（接完站就做）：站的接线常把配电站、塔唯一能放的空地占掉（带着预留位接不上、不预留再接的那次尤其多），放供电时就有够不着的。
 * 现在够不着、而当站的接线不存在就都够得着时，照那一组设施位把压着它们的接线拆了绕开重接（plan/stations.js 的 clearStubs），
 * 设施位记进 L.powerReserve：后面的翘曲器带、增产剂带让开它，放供电时现选的不行就用它（finishTail）。
 * 有一条接线绕不开（设施位正好堵在它进段头的路上之类）：把它当挪不了的，再选一组设施位重来，最多 ROOM_TRIES 次。
 * 本来就都够得着的、挪开接线也不够的、试完还接不上的，原样返回。po：供电选项连同宽长上限
 */
const ROOM_TRIES = 8;
function powerRoom(L, power, po, maxLevel) {
  if (!placePower(L, power, po).uncovered) return L;
  const keepStubs = new Set();
  for (let k = 0; k < ROOM_TRIES; k++) {
    const want = placePower(L, power, { ...po, skipStubs: true, keepStubs });
    if (want.uncovered) return L;
    const got = clearStubs(L, want.nodes, { type: power, itemId: want.itemId, keep: STUB_KEEP, maxLevel, maxWidth: po.maxWidth, maxHeight: po.maxHeight });
    if (!got) return L;
    if (got.failed != null) {
      keepStubs.add(got.failed);
      continue;
    }
    const moved = got.layout;
    // 挪完要真的够得着：现选的一组，或者照着挪的那一组原样能用
    if (placePower(moved, power, po).uncovered && !fitPlacement(moved, power, moved.powerReserve.nodes, po)) return L;
    return moved;
  }
  return L;
}

/** 接站的增产剂带先定串法再铺，一张最多铺几回（ctx.sprayPlan，rust/crates/plan/src/finish/coaters/plan.rs；routeOptions.sprayPlan 能改，0 是照旧就近接） */
const SPRAY_PLAN = 12;
/** 小图接站另换几种先后（ctx.attachTries，rust/crates/plan/src/finish/mod.rs 的 finish_one；routeOptions.attachTries 能改，0 是只接一遍） */
const ATTACH_TRIES = 4;

/** 搜索代价里除了面积和带数以外的部分（finishOne 的 other）：L 是后处理之前的候选布局，aw 是这一段的面积权重 */
function searchOther(L, aw) {
  return L.cost - (L.area + (L.powerPlan?.extraArea ?? 0)) * aw - L.belts;
}

/**
 * 后处理记录命中：照 finishOne 的样子拼这个候选的结果。布局、供电之前那份都是记录里那份的浅拷贝
 * （挑完会往挑中的布局上写 rerouteGuard、往 addonNotes 里加，addonNotes 另拷一份）；代价换成这个候选的（cost），
 * other 是按这个候选算的（searchOther），最终代价同 finishTail 的式子。记录里供电之前那份已经扔掉（planFrame 的 dropPre）时不带 pre
 */
function reuseFinish(cand, e, cost, other) {
  if (!e) return null;
  const layout = { ...e.layout, cost };
  if (layout.addonNotes) layout.addonNotes = [...layout.addonNotes];
  layout.finalCost = layout.area + layout.belts + other + (layout.sprayMess ?? 0);
  if (!e.pre) return { ...cand, layout };
  return { ...cand, layout, pre: { layout: { ...e.pre.layout, cost }, other } };
}

/**
 * 后处理记录的键用的序列化：Map、Set、类型化数组、undefined、NaN、±Infinity、−0、bigint、数组空位和数组上另挂的属性都分得开，
 * 同一个对象第二次出现记成 #n（共享引用、环也分得开）；键的先后照对象原样（先后不同只会算成不一样，少命中，不会错）。
 * 最外层跳过键 skip。有函数、symbol、普通对象以外的（类的实例、Date……）返回 null（不记）
 */
function canonical(root, skip) {
  const seen = new Map();
  const out = [];
  let ok = true;
  const num = (v) => (Object.is(v, -0) ? '-0' : String(v));
  const walk = (v) => {
    if (v === null) return out.push('n');
    switch (typeof v) {
      case 'undefined':
        return out.push('u');
      case 'number':
        return out.push(num(v));
      case 'string':
        return out.push(JSON.stringify(v));
      case 'boolean':
        return out.push(v ? 'T' : 'F');
      case 'bigint':
        return out.push(`${v}n`);
      case 'object':
        break;
      default:
        ok = false;
        return;
    }
    const id = seen.get(v);
    if (id !== undefined) return out.push(`#${id}`);
    seen.set(v, seen.size);
    if (Array.isArray(v)) {
      out.push('[');
      let present = 0;
      for (let k = 0; k < v.length; k++) {
        if (k in v) {
          walk(v[k]);
          present++;
        } else out.push('h');
        out.push(',');
      }
      // Object.keys 先按顺序列出有值的下标，后面才是另挂的属性
      const keys = Object.keys(v);
      for (let j = present; j < keys.length; j++) (out.push(`${JSON.stringify(keys[j])}:`), walk(v[keys[j]]), out.push(','));
      return out.push(']');
    }
    if (ArrayBuffer.isView(v)) return out.push(`~${v.constructor.name}(${Array.from(v, num).join(',')})`);
    if (v instanceof Map) {
      out.push('M{');
      for (const [k, x] of v) (walk(k), out.push('=>'), walk(x), out.push(','));
      return out.push('}');
    }
    if (v instanceof Set) {
      out.push('S{');
      for (const x of v) (walk(x), out.push(','));
      return out.push('}');
    }
    const proto = Object.getPrototypeOf(v);
    if (proto !== Object.prototype && proto !== null) {
      ok = false;
      return;
    }
    out.push('{');
    for (const k of Object.keys(v)) {
      if (v === root && k === skip) continue;
      out.push(`${JSON.stringify(k)}:`);
      walk(v[k]);
      out.push(',');
    }
    out.push('}');
  };
  walk(root);
  return ok ? out.join('') : null;
}

const fmix32 = (h) => {
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  return h ^ (h >>> 16);
};
/**
 * 字符串的 128 位摘要（MurmurHash3 x86_128 的轮函数和收尾；两个 UTF-16 码元拼一个 32 位字，最后一块补 0，长度进收尾），32 个十六进制字。
 * 不用 node:crypto：src 也在网页里跑
 */
function hash128(s) {
  const n = s.length;
  let h1 = 0x9747b28c;
  let h2 = h1;
  let h3 = h1;
  let h4 = h1;
  // 超出末尾的 charCodeAt 是 NaN，位运算里当 0
  const word = (i) => s.charCodeAt(i) | (s.charCodeAt(i + 1) << 16);
  for (let i = 0; i < n; i += 8) {
    let k1 = word(i);
    let k2 = word(i + 2);
    let k3 = word(i + 4);
    let k4 = word(i + 6);
    k1 = Math.imul(k1, 0x239b961b);
    k1 = Math.imul((k1 << 15) | (k1 >>> 17), 0xab0e9789);
    h1 ^= k1;
    h1 = (h1 << 19) | (h1 >>> 13);
    h1 = (Math.imul((h1 + h2) | 0, 5) + 0x561ccd1b) | 0;
    k2 = Math.imul(k2, 0xab0e9789);
    k2 = Math.imul((k2 << 16) | (k2 >>> 16), 0x38b34ae5);
    h2 ^= k2;
    h2 = (h2 << 17) | (h2 >>> 15);
    h2 = (Math.imul((h2 + h3) | 0, 5) + 0x0bcaa747) | 0;
    k3 = Math.imul(k3, 0x38b34ae5);
    k3 = Math.imul((k3 << 17) | (k3 >>> 15), 0xa1e38b93);
    h3 ^= k3;
    h3 = (h3 << 15) | (h3 >>> 17);
    h3 = (Math.imul((h3 + h4) | 0, 5) + 0x96cd1c35) | 0;
    k4 = Math.imul(k4, 0xa1e38b93);
    k4 = Math.imul((k4 << 18) | (k4 >>> 14), 0x239b961b);
    h4 ^= k4;
    h4 = (h4 << 13) | (h4 >>> 19);
    h4 = (Math.imul((h4 + h1) | 0, 5) + 0x32ac3b17) | 0;
  }
  h1 ^= n;
  h2 ^= n;
  h3 ^= n;
  h4 ^= n;
  h1 = (h1 + h2 + h3 + h4) | 0;
  h2 = (h2 + h1) | 0;
  h3 = (h3 + h1) | 0;
  h4 = (h4 + h1) | 0;
  h1 = fmix32(h1);
  h2 = fmix32(h2);
  h3 = fmix32(h3);
  h4 = fmix32(h4);
  h1 = (h1 + h2 + h3 + h4) | 0;
  h2 = (h2 + h1) | 0;
  h3 = (h3 + h1) | 0;
  h4 = (h4 + h1) | 0;
  return [h1, h2, h3, h4].map((h) => (h >>> 0).toString(16).padStart(8, '0')).join('');
}

/**
 * 普通物流（不接物流站）的图边出入口一律通到图外，并且比图上别的东西都往外多出一格
 * （用户 12/09：「入口往外多伸一格」「必须这个可以延伸到外面,额外出来一格」）。
 * 图上别的东西（工厂、分拣器、供电设施、集装机、喷涂机、别的带子的每一节，不管多高；只不算各个口自己那条带在口那一格的几节）
 * 在某个方向上最远到第 O 格，口在第 O + 1 格或更外就算伸出去了；除了自己那条带离开口的那一边，三个方向有一个做到就不动（同独立检查）。
 * 都没做到的往外接一节一节的带子，接到第 O + 1 格：自己那条带横着离开口的顺着往外接，竖着离开的（左右边上的口在那一列拐弯）
 * 往口在的那一边横着接（入口加在 leg.pre 最外头，出口加在 leg.post 后头，增产剂带加在 cells 前头）。
 * 接的那几格：没东西或只有高架（第 1 层及以上）的走地面；地面有别的带子时那一格抬半层（z 0.5）跨过去（同游戏里手拉横穿，
 * game-rules 第 38 条），一格最多升降半层，最外那格在地面。那一格有工厂、分拣器、供电设施、集装机、喷涂机，或半层的位置也有带子、
 * 有原地升降穿过，或者和同一条边上别的坡上下对调，就接不出去：这个口不动（独立检查会报，emit/check.js 的 shortPorts）。
 * 分两步用：finishTail 里每个候选先试一遍（apply: false，不改布局），接不出去、伸出去以后超尺寸上限的按不可行处理；
 * 挑定的那张最后才真的接上（planSteps）。前期线额外比较出入口接完的面积、带数。开启成图裁剪时先用副本计伸口后的实际利用率，其他情况仍用伸口前的利用率。
 * apply 时 L 原地改（legs、ports、proLines 换成新数组，改到的那几个换成复制的一份，宽、长、面积、带数、origin、portsOut 跟着改；
 * 利用率 L.space 不重算，照伸出去之前的）。返回 { added 接了几节, failed 几个口接不出去, width, height 伸出去以后的宽长 }
 */
export function extendPorts(L, { apply = true } = {}) {
  const none = { added: 0, failed: 0, width: L.width, height: L.height };
  if (!L.chains || !L.ports?.length || !L.legs) return none;
  // 规划坐标是整数，常用范围内用数字作键。外部传来的非整格和大坐标仍按原样处理。
  const key = (x, y) => Number.isInteger(x) && Number.isInteger(y) && Math.abs(x) < 1e6 && Math.abs(y) < 1e6
    ? x * 2000000 + y : `${x},${y}`;
  // 格 → { solid 有带子以外的东西, belts: [[z, 谁的]] }；谁的：第几条物品带 c<i>、第几条增产剂带 p<i>
  const grid = new Map();
  const at = (x, y) => {
    const k = key(x, y);
    let c = grid.get(k);
    if (!c) grid.set(k, (c = { x, y, solid: false, belts: [], lifts: [] }));
    return c;
  };
  const solid = (x, y) => (at(x, y).solid = true);
  const edges = new Map(); // 「小格|大格」→ [[小格那头的高度, 大格那头的高度]]（同一条边上的坡，rules/belts.js 的 slopesCross）
  const edgeKey = (a, b) => (a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]) ? [`${key(a[0], a[1])}|${key(b[0], b[1])}`, false] : [`${key(b[0], b[1])}|${key(a[0], a[1])}`, true]);
  const seq = (tiles, own) => {
    for (let i = 0; i < tiles.length; i++) {
      const [x, y, z] = tiles[i];
      at(x, y).belts.push([z, own]);
      const n = tiles[i + 1];
      if (!n) continue;
      if (n[0] === x && n[1] === y) at(x, y).lifts.push([Math.min(z, n[2]), Math.max(z, n[2])]);
      // 新接的每条边都在 0…0.5 层之间。两个端点都不高于 0 或都不低于
      // 0.5 时，两端高度差不可能异号，不必为这样的边建索引。
      else if ((z > 0 || n[2] > 0) && (z < 0.5 || n[2] < 0.5)) {
        const [k, flip] = edgeKey(tiles[i], n);
        (edges.get(k) ?? edges.set(k, []).get(k)).push(flip ? [n[2], z] : [z, n[2]]);
      }
    }
  };
  const chainOfLeg = new Map(), mains = [];
  L.chains.forEach((ch, i) => {
    for (const q of ch.parts) if (q.leg != null) chainOfLeg.set(q.leg, i);
    const t = chainTiles(L, ch);
    mains[i] = t.main;
    for (const cells of [t.main, ...t.extra]) seq(cells, `c${i}`);
  });
  (L.proLines || []).forEach((pl, i) => seq(pl.cells, `p${i}`));
  for (const p of L.pos.values()) {
    const cy = L.rowCy[p.row];
    const hw = (p.g.bodyWidth - 1) / 2;
    for (const cx of p.centers) for (let x = cx - hw; x <= cx + hw; x++) for (let y = cy - p.g.bodyBelow; y <= cy + p.g.bodyAbove; y++) solid(x, y);
  }
  for (const s of L.sorterList || []) {
    const seg = L.segments[s.segId];
    const sg = L.rowCy[L.pos.get(s.bid).row] > seg.y ? 1 : -1; // 从带子那格往工厂那头
    for (let k = 0; k <= s.length; k++) solid(s.col, seg.y + sg * k);
  }
  for (const g of L.labGaps || []) for (const t of g.taps) for (let x = Math.min(t.cx, g.x); x <= Math.max(t.cx, g.x); x++) solid(x, t.y);
  for (const n of L.power?.nodes ?? []) for (const [x, y] of powerCells(L.power.itemId, n.x, n.y)) solid(x, y);
  for (const p of L.pilers || []) for (const k of [-1, 0, 1]) solid(p.x + k * p.dx, p.y + k * p.dy); // 集装机的碰撞体顺着带子伸出前后各一格
  for (const c of L.coaters || []) for (const k of [-1, 0, 1]) solid(c.x + k * Math.sign(c.x - c.ix), c.y + k * Math.sign(c.y - c.iy)); // 喷涂机压着它那格和前后各一格
  // 要管的口：口那一格（地面）、往外的方向、自己那条带是谁的、怎么接
  const ports = [];
  L.ports.forEach((port, pi) => {
    if (port.station != null) return;
    let tiles = null;
    let own = null;
    let kind = null;
    let li = null;
    if (port.leg != null) {
      const leg = L.legs[port.leg];
      if (!leg || (leg.kind !== 'in' && leg.kind !== 'out') || leg.stub || !chainOfLeg.has(port.leg)) return;
      const ci = chainOfLeg.get(port.leg);
      tiles = mains[ci];
      own = `c${ci}`;
      kind = leg.kind;
    } else if (port.spray) {
      li = (L.proLines || []).findIndex((pl) => !pl.station && pl.cells[0]?.[0] === port.x && pl.cells[0]?.[1] === port.y);
      if (li < 0) return;
      tiles = L.proLines[li].cells;
      own = `p${li}`;
      kind = 'in';
    } else return;
    const order = kind === 'in' ? tiles : tiles.slice().reverse();
    const end = order[0];
    if (!end || end[0] !== port.x || end[1] !== port.y || end[2] !== 0) return;
    const next = order.find((t) => t[0] !== end[0] || t[1] !== end[1]);
    if (!next) return;
    ports.push({ pi, port, kind, li, own, bx: next[0] - end[0], by: next[1] - end[1], side: port.leg != null });
  });
  if (!ports.length) return none;
  // 别的东西在四个方向上最远到哪：口那一格里口自己那条带的几节不算
  const mine = new Map(ports.map((q) => [key(q.port.x, q.port.y), q.own]));
  let left = -Infinity, right = -Infinity, up = -Infinity, down = -Infinity;
  for (const [k, c] of grid) {
    const skip = mine.get(k);
    if (!c.solid && c.belts.every(([, o]) => o === skip)) continue;
    left = Math.max(left, -c.x);
    right = Math.max(right, c.x);
    down = Math.max(down, -c.y);
    up = Math.max(up, c.y);
  }
  const far = (dx, dy) => dx === -1 && !dy ? left : dx === 1 && !dy ? right :
    dy === -1 && !dx ? down : dy === 1 && !dx ? up : -Infinity;
  let added = 0;
  let air = 0;
  let failed = 0;
  const legs = L.legs.slice();
  const outPorts = L.ports.slice();
  const pros = L.proLines ? L.proLines.slice() : null;
  let x0 = -(L.origin?.x ?? 0);
  let y0 = -(L.origin?.y ?? 0);
  let x1 = x0 + L.width - 1;
  let y1 = y0 + L.height - 1;
  const grown = { left: 0, right: 0, bottom: 0, top: 0 };
  const before = { x0, y0, x1, y1 };
  const gap = (port, dx, dy) => far(dx, dy) + 1 - (port.x * dx + port.y * dy); // 还差几格
  for (const q of ports) {
    const { port, bx, by } = q;
    // 已经在某个方向（自己那条带的方向不算）上多出一格的不用接（同独立检查）
    if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => !(dx === bx && dy === by) && gap(port, dx, dy) <= 0)) continue;
    // 往哪伸：自己那条带横着离开口的顺着往外；竖着离开的（左右边上的口在那一列拐弯），往口在的那一边伸
    const [dx, dy] = by !== 0 && q.side ? [port.x - before.x0 <= before.x1 - port.x ? -1 : 1, 0] : [-bx, -by];
    const need = gap(port, dx, dy);
    if (need <= 0) continue;
    // 往外一格一格：挑地面，地面有别的带子就半层
    const cells = [];
    let ok = true;
    let prev = [port.x, port.y, 0];
    for (let k = 1; k <= need && ok; k++) {
      const x = port.x + k * dx;
      const y = port.y + k * dy;
      const c = grid.get(key(x, y));
      let z = null;
      if (!c) z = 0;
      else if (!c.solid) {
        const free = (h) => c.belts.every(([bz]) => Math.abs(bz - h) >= 0.26) && c.lifts.every(([lo, hi]) => !(lo < h - 1e-9 && hi > h + 1e-9));
        z = free(0) ? 0 : free(0.5) ? 0.5 : null;
      }
      if (z == null || (k === need && z !== 0)) ok = false;
      else {
        const [ek, flip] = edgeKey(prev, [x, y, z]);
        const [a0, a1] = flip ? [z, prev[2]] : [prev[2], z];
        if ((edges.get(ek) ?? []).some(([c0, c1]) => slopesCross(a0, a1, c0, c1))) ok = false;
        cells.push([x, y, z]);
        prev = [x, y, z];
      }
    }
    if (!ok) {
      failed++;
      continue;
    }
    for (let i = 0; i < cells.length; i++) seq(i ? [cells[i - 1], cells[i]] : [[port.x, port.y, 0], cells[0]], q.own);
    const tip = cells.at(-1);
    if (q.li != null) {
      const pl = pros[q.li];
      pros[q.li] = { ...pl, cells: [...cells.slice().reverse(), ...pl.cells], edge: [tip[0], tip[1]] };
    } else {
      const leg = legs[port.leg];
      legs[port.leg] = q.kind === 'in' ? { ...leg, pre: [...cells.slice().reverse(), ...(leg.pre ?? [])] } : { ...leg, post: [...(leg.post ?? []), ...cells] };
    }
    outPorts[q.pi] = { ...port, x: tip[0], y: tip[1] };
    added += cells.length;
    air += cells.filter((c) => c[2] > 0).length;
    x0 = Math.min(x0, tip[0]);
    x1 = Math.max(x1, tip[0]);
    y0 = Math.min(y0, tip[1]);
    y1 = Math.max(y1, tip[1]);
  }
  const res = { added, failed, width: x1 - x0 + 1, height: y1 - y0 + 1 };
  if (!apply || !added) return res;
  L.legs = legs;
  L.ports = outPorts;
  if (pros) L.proLines = pros;
  L.belts += added;
  L.airBelts = (L.airBelts ?? 0) + air;
  // 伸到图外的：图往那边变宽、变长（portsOut 记四边各加了几格，左边、下边的也计进 origin）
  grown.left = before.x0 - x0;
  grown.right = x1 - before.x1;
  grown.bottom = before.y0 - y0;
  grown.top = y1 - before.y1;
  if (grown.left || grown.right || grown.bottom || grown.top) {
    L.origin = { x: -x0, y: -y0 };
    L.width = res.width;
    L.height = res.height;
    L.area = L.width * L.height;
    const o = L.portsOut ?? { left: 0, right: 0, bottom: 0, top: 0 };
    L.portsOut = { left: o.left + grown.left, right: o.right + grown.right, bottom: o.bottom + grown.bottom, top: o.top + grown.top };
  }
  return res;
}

/**
 * 后处理的后半段（finishOne 接完站、落地、翘曲器、喷涂机、集装机之后）：开了重走时先重走，再放供电、查不用原地升降、尺寸上限，
 * 算利用率和最终代价。L 原地改，返回 L；other 是搜索代价里除了面积和带数以外的部分
 */
export function finishTail(L, ctx, other) {
  const { station, power, powerOptions, maxWidth, maxHeight, noGrounding } = ctx;
  // 后处理重走（routeOptions.reroute，plan/reroute.js）：放供电之前把段间高架、站的接线拆了重走，增产剂带、喷涂机、集装机当固定的让开
  if (ctx.reroute && !noGrounding && station?.place !== 'side' && L.feasible) rerouteBelts(L, { opts: ctx.reroute, power, powerOptions, maxWidth, maxHeight, slots: station?.slots ?? null });
  if (power) {
    // 后处理重走：现选的要往外加地或有覆盖不到的，而重走前选好的那一组（L.powerReserve）原样还能用，就用那一组
    let P = null;
    if (L.powerReserve) {
      const po = { ...powerOptions, maxWidth, maxHeight };
      const now = placePower(L, power, po);
      const e = now.extend;
      P = now.uncovered || e.left || e.right || e.bottom || e.top ? fitPlacement(L, power, L.powerReserve.nodes, po) ?? now : now;
      delete L.powerReserve;
    }
    addPower(L, power, { ...powerOptions, maxWidth, maxHeight }, P);
    // 有工厂或分拣器没通上电，这张图贴进游戏也开不起来，按不可行处理
    if (L.power.uncovered) {
      L.feasible = false;
      L.penalties = [...L.penalties, { kind: 'power', amount: 0, msg: `${L.power.uncovered} 个工厂/分拣器不在${L.power.name}范围内` }];
    }
  }
  // 不用原地升降（route.js 的 noLift）：高架走坡，接物流站、翘曲器的线只走地面；还剩原地竖直升降的（增产剂带之类还不会走坡）
  // 按不可行处理，免得出一张没解锁超级磁场贴不上的图
  if (L.noLift) {
    const n = liftsLeft(L);
    if (n) {
      L.feasible = false;
      L.penalties = [...L.penalties, { kind: 'route', amount: 0, msg: `选了不用原地升降，还有 ${n} 处原地竖直升降（增产剂带等的接线还不会走坡）` }];
    }
  }
  // 普通物流的图边出入口通到图外、多出一格（extendPorts）：放完供电之后先试一遍（不改布局，挑定的那张在 planSteps 里才接上），
  // 有口接不出去的按不可行处理，伸出去以后的宽长一起按下面的上限查
  // 评分时用真正要交出去的外框和地面格。只在副本上伸口，原候选仍能重走。
  const full = ctx.carve && L.feasible ? (station ? L : { ...L }) : null;
  const ext = station ? null : full ? extendPorts(full) : extendPorts(L, { apply: false });
  if (ext?.failed) {
    L.feasible = false;
    L.penalties = [...L.penalties, { kind: 'route', amount: 0, msg: `${ext.failed} 个出入口往外接不出去` }];
  }
  // 接站、供电外沿加地、出入口往外伸之后再看一次尺寸上限：超出的按不可行处理
  for (const [lim, size, word] of [[maxWidth, ext?.width ?? L.width, '宽'], [maxHeight, ext?.height ?? L.height, '长']]) {
    if (lim && size > lim) {
      L.feasible = false;
      L.penalties = [...L.penalties, { kind: word === '宽' ? 'width' : 'height', amount: 0, msg: `接站、供电之后${word} ${size} 格，超过上限 ${lim} 格` }];
    }
  }
  // 跨线图的一块：供电、接站往靠线那边加了地的，排紧的行离线远了，再查一次放不放得下
  if (ctx.rowSide && looseRows({ ...L, graph: { rowSide: ctx.rowSide } }, L.origin?.y ?? 0)) {
    L.feasible = false;
    L.penalties = [...L.penalties, { kind: 'clash', amount: 0, msg: '排紧的工厂离分割线的距离变了，格子不够宽' }];
  }
  // 同一条线在图内少走的几节，可能在图外接回去。选省带方案要用实际交付的量。
  if (ctx.economy && ext) L.delivery = { area: ext.width * ext.height, belts: L.belts + ext.added };
  L.space = full && L.feasible ? deliveredStats(full, L) : spaceStats(L);
  // 最终代价：后处理之后的真实面积（含供电外沿加地、物流站）和带数，面积按 1 倍计
  L.finalCost = L.area + L.belts + other;
  return L;
}

/**
 * 规划流程。yield 的请求：
 *   { kind: 'neighbors', graph, source, ro, swaps, slide, station }  裁剪可选的局部换序与平移（carveGroup）
 *   { kind: 'search', graph, options }  搜索，期待 optimize 的返回值
 *   { kind: 'finish', cands, ctx, cached?, ahead? }  后处理，期待 cands.map((c) => finishOne(c, ctx))；cached（Set）里的下标结果已经有了（planFrame 的后处理记录），
 *                                       驱动可以不做、那一项给什么都行；交来的候选布局驱动不能改（搜索记下的初始解之后几段还会原样再交来）；
 *                                       ahead：提前重走的提示（见 planFrame 的 finish），驱动可以不理
 *   { kind: 'check', run }  继续优化查一批图（planMoreSteps 的 opts.accept），期待 run() 的结果，异步驱动等它
 *   { kind: 'reroute', id, layout, ctx, other }  挑中那张的一次后处理重走，期待 rerouteTail(req)；id 不是 null 时是第一次重走，
 *                                       和 ahead.want 给过的同一个编号输入一样，驱动可以用提前算好的
 * @param {*} calc calculate() 的结果
 * @param {{iterations?, restarts?, seed?, timeLimit?, routeOptions?, station?, power?, powerOptions?, targetSpace?, finishCount?, noGrounding?, adaptive?, beltSlack?, orient?, avoidStations?, iterRamp?}} options
 *
 * avoidStations：块外的物流站 [{ x, y, type: 'pls' | 'ils' }]（纯数据，传得进帮手线程），坐标是搜索排出来的那张的（生产区左下角是 0, 0；
 * 接站往西、往南多出来的地方出图时整块往东、往北挪，这块的站离它们只会更远或者东西错开，调用方按要挪的范围多放几个点）。
 * 选站位的三处（搜索估的空地 holes.js、接站 stations.js、靠左侧的站列 layout/ports.js）都当它们是已经放了的站，两站照样隔开（plan/avoid.js）。
 * 只认横排；不给时和以前一模一样
 *
 * orient：排布方向。'h' 横排（行沿 x，默认）；'v' 竖排（行沿 y：把宽、长上限对调后横着排，出蓝图时整张转 90°，
 * layout.rotated = true）；'auto' 宽、长上限不一样时两种都排、挑最终代价小的（上限一样时两种只差一个旋转，只排横的）。
 * 为什么有用：限宽时横排只能把行切短、摞很多行，每行都多一条通道；竖着排行可以很长
 */
export function* planSteps(calc, options = {}) {
  const r = yield* planOriented(calc, options);
  // 重排从最初的档位和方向出发，不能沿用内核交接、放宽限制后的参数。
  if (r?.resume) r.resume.options = options;
  // 挑定的那张：普通物流的图边出入口通到图外、多出一格（extendPorts，finishTail 里试过、接不出去和超上限的已经按不可行处理）；
  // 各种驱动（planLine、planLineAsync、测试）都经过这里。布局的 legs、ports 和别的候选共用，extendPorts 换成新数组，这里先浅复制一层
  if (!r?.layout) return r;
  const ro = options.routeOptions ?? {};
  const delivered = stationOption(options) ? r.layout : deliveryLayout(r.layout, options.carve, options.gather);
  const layout = explainSorters(r.graph, delivered, ro.sorter ?? ROUTE_DEFAULTS.sorter, ro.headroom ?? ROUTE_DEFAULTS.headroom);
  return layout === r.layout ? r : keepResume(r, { ...r, layout });
}
/** 交出去的样子：出入口伸到图外；gather 时口再收到一处（gather.js），收过的利用率照新图重算 */
function deliveryLayout(raw, carve, gather = false) {
  const full = (carve && carvedDelivery(raw)) || null;
  const layout = { ...(full ?? raw) };
  const more = !full && extendPorts(layout).added > 0;
  const loose = more ? { ...layout } : (full ?? raw);
  if (!gather || !gatherLayout(layout)) return loose;
  if (layout.space) layout.space = layout.space.exBelt != null ? deliveredStats(layout) : spaceStats(layout);
  layout[LOOSE] = loose;
  return layout;
}
function* planOriented(calc, options) {
  const ro = options.routeOptions || {};
  // 竖排：供电东西向的格宽（plan/power.js 的 powerScale）落在布局的 y 上，只在按格宽判时记
  const turnPower = calc.zone || options.powerOptions?.ew != null ? { powerOptions: { ...options.powerOptions, ewAxis: 'y' } } : null;
  const swapped = () => {
    if (options.avoidStations?.length) throw new Error('avoidStations 只认横排（orient h）');
    return { ...options, routeOptions: { ...ro, maxWidth: ro.maxHeight ?? null, maxHeight: ro.maxWidth ?? null }, ...turnPower };
  };
  const orient = options.orient ?? 'h';
  const asym = (ro.maxWidth ?? null) !== (ro.maxHeight ?? null);
  if (orient === 'v') {
    const r = yield* planCore(calc, swapped());
    r.layout.rotated = true;
    if (r.resume) r.resume.rotated = true;
    return keepResume(r, { ...r, orient: 'v', orientTried: ['v'] });
  }
  if (orient === 'auto' && asym) {
    // 两种各用一半时间
    const half = (o) => (o.timeLimit ? { ...o, timeLimit: Math.max(1000, o.timeLimit / 2) } : o);
    const h = yield* planCore(calc, half(options));
    const v = yield* planCore(calc, half(swapped()));
    v.layout.rotated = true;
    if (v.resume) v.resume.rotated = true;
    const score = (r) => (r.layout.feasible ? 0 : 1e9) + r.layout.finalCost;
    const pick = score(v) < score(h) ? v : h;
    return keepResume(pick, { ...pick, ms: h.ms + v.ms, orient: pick === v ? 'v' : 'h', orientTried: ['h', 'v'], orientAlt: { orient: pick === v ? 'h' : 'v', width: (pick === v ? h : v).layout.width, height: (pick === v ? h : v).layout.height, rotated: pick !== v, area: (pick === v ? h : v).layout.area, belts: (pick === v ? h : v).layout.belts, feasible: (pick === v ? h : v).layout.feasible, finalCost: (pick === v ? h : v).layout.finalCost } });
  }
  const r = yield* planFresh(calc, options);
  return keepResume(r, { ...r, orient: 'h', orientTried: ['h'] });
}

/** 占位候选（planFrame 的 hold，routeOptions.sideFallback === false 时）的最终代价在搜索代价上加多少：比任何接上站的候选都大 */
const UNATTACHED_COST = 1e9;

/** 换新种子从头再排时种子每次加多少：取个大质数，和规划器里各处的种子偏移（1013、7919、4099、1009、1000）、网页再点一次的 1000003 错开 */
const FRESH_SEED = 100003;

/** 网页「重新生成」的种子间隔。继续优化只用两次生成之间的种子，步长与可用个数互质。 */
export const AGAIN_SEED = 1000003;
const MORE_SEED = 300007;
const MORE_AW = 16;
const MORE_REPEATS = 16; // 连续这么多遍都没新样子，结束这一种搜法
const MORE_TAIL_MS = 2000; // 重排后留给热启动的时间
const MORE_TRIAL_MS = 4000; // 时间用完还接着搜时，热启动一段最多走这么久
const MORE_SHAPES = [0, -1, 1, -2, 2, 3, -3, 4]; // 收框时宽比手里那张差几格
const MORE_BOOK = 400;
const MORE_DRY_MS = 60000;
const MORE_GAIN = 0.005;
const MORE_CHECK_MS = 300; // 剩下的时间比这还少，就不再查新的图（opts.accept）
const BREATHE_MS = 50; // 继续优化时主线程连着算了这么久，就让出一次事件循环
/** 排法里出蓝图要用的几样（机器的位置在 sorterList 里）：全一样才是同一张图 */
const MORE_WHOLE = ['width', 'height', 'belts', 'rotated', 'rows', 'rowCy', 'sorterList', 'segments', 'legs', 'chains', 'stations', 'power', 'coaters', 'pilers', 'proLines', 'labGaps', 'warperLinks'];
const moreArea = (L) => L.width * L.height;
const moreSum = (L) => moreArea(L) + L.belts;

/**
 * 结果上挂「接着搜要的东西」（resume，只在内存里用）：不可枚举，展开、JSON、结构化克隆、deepEqual 都看不见它，
 * 所以不传继续优化时返回值和以前一样。各层包装（planCore、planFresh、planOriented、planSteps、驱动）展开结果时用 keepResume 带上
 */
function withResume(obj, st) {
  // 未折算时只加不可枚举的别名，展开后也在这里补回。不喷涂的结果序列化不变。
  if (obj.effectiveTargetSpace == null) Object.defineProperty(obj, 'effectiveTargetSpace', { value: obj.targetSpace });
  Object.defineProperty(obj, 'resume', { value: st, enumerable: false, configurable: true, writable: true });
  return obj;
}
export function keepResume(from, to) {
  return from?.resume ? withResume(to, from.resume) : to;
}

/** 结果换成同一次规划里的另一张（pick：planFrame 里做成交出去的样子的候选）：骨架、布局、继续优化接着的那张一起换 */
function withPick(cur, pick, targetMet) {
  const { resume } = cur;
  let layout = resume.ext ? deliveryLayout(pick.layout, true, resume.gather) : pick.layout;
  if (resume.rotated) layout = { ...layout, rotated: true };
  const next = { ...cur, rows: pick.rows, pads: pick.pads, blocks: pick.blocks, streets: pick.streets, layout, pileRelaxed: pick.pileModel ?? null, targetMet };
  return withResume(next, { ...resume, pick });
}
/**
 * 同一次规划里没挑中的候选（options.spares 开了才留），拿了就放掉。返回 (n, fits) => 最小的 n 张能用的：
 * 和挑中的那张排法一样的不要，几张一样的只留一张，fits(layout) 说不行的不要。planRough 拿去试跑，planReadyAsync 做完才能出图
 */
export function planSpares(prev) {
  const { resume } = prev ?? {};
  const list = resume?.spares ?? [];
  if (resume) resume.spares = null;
  return (n, fits = () => true) => {
    const bones = (c) => JSON.stringify([c.rows, c.blocks, c.pads]);
    const look = ({ layout: L }) => [L.width, L.height, L.belts, L.airBelts, L.sorters, L.longestBelt].join();
    const seen = new Set(resume && [bones(resume.pick)]);
    const fresh = (k) => !seen.has(k) && !!seen.add(k);
    const out = [];
    for (const c of list.filter(({ layout: L }) => L.feasible && !L.unattached && !resume.lanky(L) && fits(L)).sort((x, y) => moreSum(x.layout) - moreSum(y.layout))) {
      if (out.length >= n) break;
      if (fresh(look(c)) && fresh(bones(c))) out.push(c);
    }
    return out;
  };
}
/** planSpares 给的一张没重走、没裁的样子：拿去试跑、叠带（带子反正重新走） */
export const planRough = (prev, cand) => withPick(prev, prev.resume.rough(cand), false);
/** 把 planSpares 给的一张做成能出图的结果，像 planLine 的返回值，能继续优化。还要自己过检查 */
export async function planReadyAsync(prev, cand, pool0 = null) {
  const { resume } = prev;
  const pick = await driveWith(resume.ready(cand), pool0, resume.calc);
  return withPick(prev, pick, resume.met(pick.layout));
}
const driveWith = (gen, pool0, calc) => (pool0?.size > 1 ? driveAsync(gen, {}, pool0, calc) : driveSync(gen, {}));

/** 这次规划的结果能不能继续优化（planMoreSteps）：有带产线的规划器出的、在这次运行的内存里 */
export function canPlanMore(prev) {
  return !!prev?.resume;
}

/**
 * 继续优化。按段数可复现，按时间时小线（restart）换种子从头排，最后从最好的图热启动；大线只热启动。
 * 每次都按交付的样子比面积 + 带数，更小就换。没换也接着编种子。
 * opts.accept(list, now, room)：网页要出蓝图、独立检查、叠带、试跑过了才换。一遍搜完，把比手上那张（now）小的几张（list）一起交给它，
 *   返回挑中的那张，都不行返回 null；异步驱动时可以返回 Promise。room(x)：手上是 x 时，再查一张最多给几毫秒，0 是别再查了。
 * opts.until：时间到了还没进步就不停，几种搜法轮着来，直到换上更好的一张（或者试不出新样子）。
 * opts.hold：给个空对象，随时能调它的 finish() 拿到目前为止的结果（网页点「停下」）。
 */
export function* planMoreSteps(prev, opts = {}) {
  const st = prev?.resume;
  if (!st) throw new Error('这次规划的结果不能继续优化');
  const segments = opts.segments != null ? Math.max(1, Math.floor(opts.segments)) : null;
  if (segments == null && !(opts.ms >= 0)) throw new Error('继续优化要给 segments 或 ms');
  const t0 = Date.now();
  const left = () => opts.ms - (Date.now() - t0);
  const { onSnapshot, snapshotMs, onRound, onLikely, spares, hopeBy, ...base } = st.options; // hopeBy 只管头一次：这时早过点了，带着会每次重排都早停
  const user = base.routeOptions ?? {};
  const free = !user.maxWidth && !user.maxHeight && !user.maxAspect;
  const seen = new Set();
  const asked = new Set(); // 交给 opts.accept 查过的
  let best = prev, rejected = false, n = 0;
  let repeats = 0, lastMs = 0;
  // 没进步就不停（opts.until）：占地变小，或者合计少了 MORE_GAIN 以上才算进步。只省了几节带子的先记着，接着搜
  const moved = (x) => x !== prev &&
    (!prev.layout.feasible || moreArea(x.layout) < moreArea(prev.layout) || moreSum(x.layout) <= moreSum(prev.layout) * (1 - MORE_GAIN));
  const stuck = () => opts.until === true && segments == null && !moved(best);
  let found = []; // 这一遍搜出来、等着 opts.accept 查的
  const offer = (next) => {
    const L = next.layout;
    if (!L.feasible || L.unattached || next.resume.lanky(L) || (free && isLanky(L.width, L.height))) return;
    if (segments == null) {
      // 同尺寸也可能换了排法。只记骨架、接站和走线的摘要，不保留整张图。
      seen.add(hash128(JSON.stringify([L.width, L.height, L.belts, L.rows, L.stations?.map((s) => [s.x, s.y]), L.legs.map((l) => l.cells)])));
    }
    // 合计要更小，占地也不能变大：拿几十节带子换一列地，玩家看着是更松了
    if (moreSum(L) >= moreSum(best.layout) || (best.layout.feasible && moreArea(L) > moreArea(best.layout))) return;
    if (!opts.accept) best = next;
    else {
      // 这次查过的同一张不再查：那时没换上，现在也换不上。上面那份摘要不够：骨架、走线一样，机器间距、分拣器、电线杆不一样的，试跑可能一张不够一张够
      const whole = hash128(JSON.stringify(MORE_WHOLE.map((k) => L[k])));
      if (!asked.has(whole)) found.push(next);
      asked.add(whole);
    }
  };
  // 查图要的时间：手上那张还没进步的不限，反正还得接着搜；有进步了只给剩下的
  const room = (x) => {
    const ms = segments == null && moved(x) ? left() : Infinity;
    return ms < MORE_CHECK_MS ? 0 : ms;
  };
  // 这一遍搜出来的一起查，过了才换上
  function* settle() {
    const list = found;
    found = [];
    if (!list.length || !room(best)) return;
    const now = best;
    const got = yield { kind: 'check', run: () => opts.accept(list, now, room) };
    if (got) best = got;
    else rejected = true;
  }
  // 到目前为止最好的那张，带上这次搜了什么。中途叫停（opts.hold）时也从这里交
  const size = (L) => (L.rotated ? [L.height, L.width] : [L.width, L.height]);
  const wrap = () => {
    const [a, b] = [prev.layout, best.layout];
    const improve = {
      segments: n, ms: Date.now() - t0, from: a.space.space, to: b.space.space, changed: best !== prev,
      area: [moreArea(a), moreArea(b)], belts: [a.belts, b.belts], size: [size(a), size(b)],
      cost: [a.finalCost, b.finalCost], ...(rejected && best === prev ? { rejected: true } : {}),
    };
    return withResume({ ...best, improve }, { ...best.resume, options: st.options, k: st.k + n });
  };
  if (opts.hold) opts.hold.finish = wrap;
  // 只在本次热启动的各段间复用后处理记录。原规划的记录只读。
  const own = new Map();
  function* warm(cur, seed, caps = null) {
    const resume = cur.resume;
    yield* resume.more(resume.pick, seed, segments != null ? null : left() > 0 ? left() : MORE_TRIAL_MS, own, (pick, targetMet) => offer(withPick(cur, pick, targetMet)), caps);
  }
  function* fresh(seed, routeOptions = base.routeOptions) {
    const r = yield* planSteps(st.calc, { ...base, ...(routeOptions ? { routeOptions } : null), seed });
    offer(r);
    return r;
  }
  // 把框收到比手里这张小：宽挨个往两边试，长按「面积必须更小」算出来。玩家自己设的上限照守
  let shape = 0;
  const squeeze = (w, h, own = user) => {
    const d = MORE_SHAPES[shape++ % MORE_SHAPES.length];
    const W = Math.max(8, w + d);
    const H = d ? Math.floor((w * h - 1) / W) : h - 1;
    return { maxWidth: Math.min(W, own.maxWidth || W), maxHeight: Math.min(H, own.maxHeight || H) };
  };
  const moves = {
    warm: (seed) => warm(best, seed),
    fresh: (seed) => fresh(seed),
    tight: (seed) => fresh(seed, { ...user, ...squeeze(...size(best.layout)) }),
  };
  const spent = Object.fromEntries(Object.keys(moves).map((k) => [k, 0]));
  let move = opts.restart ? 'fresh' : 'warm';
  // 走一遍某种搜法。返回 false 是被取消，null 是时间到了不等这一遍
  function* trial() {
    const start = Date.now();
    const count = seen.size;
    n++;
    const seed = (base.seed ?? 7) + 1 + (MORE_SEED * (st.k + n) - 1) % (AGAIN_SEED - 1);
    const run = moves[move](seed);
    // 换种子可能多搜好几段。只在请求之间收手，没排完的不交，不改每轮的步数。
    let r = run.next();
    while (!r.done) {
      if (opts.cancelled?.()) return false;
      if (segments == null && left() <= 0 && !stuck() && (n > 1 || opts.ms >= MORE_TAIL_MS)) return null;
      r = run.next(yield r.value);
    }
    lastMs = Math.max(1, Date.now() - start); // 查图的时间不算：剩下的够不够再搜一遍，看的是搜
    yield* settle();
    repeats = count > 0 && seen.size === count ? repeats + 1 : 0;
    spent[move] += Math.max(1, Date.now() - start);
    opts.onRound?.({ round: n, space: best.layout.space.space, feasible: !!best.layout.feasible, tried: seen.size, over: segments == null && left() <= 0 });
    return true;
  }
  while (!n || (segments != null ? n < segments : left() > lastMs)) {
    if (segments == null && n) {
      // 重排连续没有新样子也试一次热启动。两种都找不到新样子，就不必等满。
      if (move === 'fresh' && (left() < MORE_TAIL_MS + lastMs || repeats >= MORE_REPEATS)) {
        move = 'warm';
        repeats = 0;
      } else if (repeats >= MORE_REPEATS) break;
    }
    const ok = yield* trial();
    if (ok === false) return null;
    if (ok === null) break;
  }
  // 时间用完还没进步：收框重排和接着搜轮着来，谁用的时间少轮到谁，换到更好的才停。
  // 15 道点过一次的题各量五种搜法（out/improve-1212/armsout）：收框重排救回 9 道、3 道只有它行，接着搜 7 道、1 道只有它行，
  // 换种子重排、重排后再磨没有一道是只有它行的，不放。平分时间，不管哪种在这条线上灵，最多慢一倍
  // 两种都白跑过、满 MORE_DRY_MS 没有一种新样子才算到头（大线上收框一遍就能过一分钟，那时接着搜还没轮到）
  let news = Date.now(), count = seen.size;
  const dull = new Set();
  while (stuck()) {
    if (own.size > MORE_BOOK) own.clear(); // 搜得久，后处理记录不能一直攒
    move = spent.tight <= spent.warm ? 'tight' : 'warm';
    if ((yield* trial()) === false) return null;
    if (seen.size > count) {
      [news, count] = [Date.now(), seen.size];
      dull.clear();
    } else if (dull.add(move).size === 2 && Date.now() - news > MORE_DRY_MS) break;
  }
  const done = wrap();
  if (stuck()) done.improve.dry = true;
  return done;
}
/** 继续优化，单线程（见 planMoreSteps） */
export function planMore(prev, opts = {}) {
  return driveSync(planMoreSteps(prev, opts), {});
}
/** 继续优化，多线程（见 planMoreSteps、planLineAsync）；pool 为空或只有 1 个线程时退回单线程 */
export async function planMoreAsync(prev, opts = {}, pool0 = null) {
  const gen = planMoreSteps(prev, opts);
  // 主线程算一会儿就让出一次事件循环，不然「停下」「取消」的消息进不来。返回要不要停
  let last = Date.now();
  const halted = async () => {
    if (!opts.cancelled) return false;
    if (Date.now() - last >= BREATHE_MS) {
      await new Promise((go) => setTimeout(go));
      last = Date.now();
    }
    return opts.cancelled();
  };
  if (pool0?.size > 1) return driveAsync(gen, { halted }, pool0, prev.resume?.calc);
  let r = gen.next();
  while (!r.done) {
    if (await halted()) return null;
    r = gen.next(await runRequest(r.value));
  }
  return r.value;
}

/**
 * 卡住时换新种子从头再排（options.fresh，默认 0 不开；网页、考卷的档位都不开）：一整次排完没达标、而且是连续几段没进步停下的（stalled），
 * 换一个种子从头再排一整次（初始解、各段都重来，不接着上一张退火），最多再排 fresh 次，达标就停。
 * 几次里交哪张：达标的先，再可行的，再不太细长的（同 planFrame 的 lanky），再利用率高的。
 * 整次规划的时间（untilTarget.maxMs）、段数上限（maxSegments）是几次合计，用完就不再排；onRound 的段号接着往下编。
 * 返回值的 fresh 记着排了几次、挑的第几次、每次的利用率、达没达标、可不可行、用时和段数
 */
function* planFresh(calc, options) {
  const extra = Math.max(0, Math.floor(options.fresh ?? 0));
  const base = { ...options };
  delete base.fresh;
  const first = yield* planCore(calc, base);
  if (!extra || !options.untilTarget) return first;
  const ro = options.routeOptions || {};
  const free = !ro.maxWidth && !ro.maxHeight && !ro.maxAspect;
  const lanky = (L) => free && isLanky(L.width, L.height);
  const rank = (r) => [r.targetMet ? 1 : 0, r.layout.feasible ? 1 : 0, lanky(r.layout) ? 0 : 1, r.layout.space?.space ?? 0];
  const better = (a, b) => {
    const x = rank(a);
    const y = rank(b);
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] > y[i];
    return false;
  };
  const ut = options.untilTarget;
  const runs = [first];
  let best = first;
  let rounds = first.searchRounds ?? 0;
  let ms = first.ms ?? 0;
  for (let k = 1; k <= extra && !best.targetMet && runs.at(-1).stalled; k++) {
    const leftMs = ut.maxMs != null ? ut.maxMs - ms : Infinity;
    const leftSeg = ut.maxSegments != null ? ut.maxSegments - rounds : Infinity;
    if (leftMs <= 2000 || leftSeg < 1) break;
    const used = rounds;
    const r = yield* planCore(calc, {
      ...base,
      seed: (options.seed ?? 7) + FRESH_SEED * k,
      untilTarget: { ...ut, ...(ut.maxMs != null ? { maxMs: leftMs } : {}), ...(ut.maxSegments != null ? { maxSegments: leftSeg } : {}) },
      ...(options.onRound ? { onRound: (x) => options.onRound({ ...x, round: x.round + used }) } : {}),
    });
    runs.push(r);
    rounds += r.searchRounds ?? 0;
    ms += r.ms ?? 0;
    if (better(r, best)) best = r;
  }
  if (runs.length === 1) return first;
  return keepResume(best, { ...best, searchRounds: rounds, ms, fresh: { runs: runs.length, picked: runs.indexOf(best), spaces: runs.map((r) => r.layout.space?.space ?? null), met: runs.map((r) => !!r.targetMet), feasible: runs.map((r) => !!r.layout.feasible), ms: runs.map((r) => r.ms ?? null), rounds: runs.map((r) => r.searchRounds ?? null) } });
}

/**
 * 用哪个内核：routeOptions.core 写明的为准，没写用 options.core（网页档位 EFFORT 给的默认，web/src/worker.js），
 * 都没写是主干内核。'master' 主干内核（等于不写）；'typeset' 排版内核（src/plan/typeset.js）；
 * 'auto'：先用排版内核排，搜完第 AUTO_SEGMENTS 段最好那张还不可行，就换主干内核、同一个种子再排一遍，从排版内核最好那张热启动
 * （行、块、空列交给 options.masterWarm，见 place.js 的 prepare、runRound；按排版内核的口径评估，见 planFrame 的 tsRules）。
 * 整次规划的时间（untilTarget.maxMs）、段数上限扣掉排版内核用掉的（至少留一半）；每段搜索的 timeLimit 照档位原样给。
 * 换过的在返回值的 coreSwitch 里记着排版内核搜了几段、热启动没有（warm），网页打到控制台的「规划细节」；searchRounds、ms 是两次合计。
 * routeOptions.handoffLeft === true（默认关，实验用）：什么时候换不看固定段数，看最好那张还剩几条硬罚（HANDOFF，planFrame 的 handNow），
 * coreSwitch.handoff 记着第几段交的、交时剩几条
 *
 * 接力（options.relay，默认没有，网页和考卷的三档都给）：排版内核只搜开头，剩下的由主干内核一段段接着最好那张退火（relayMaster），
 * 段段都短。交出去的图不会比交接时差：能用的几张连图一起带过去（carry）。各项：
 *   give、after  排版内核搜完第几段就交：还不能用时看 give，能用但没达标看 after
 *   first        主干内核头一段的步数打几折
 *   hard、long   还不能用的段打几折；连着 long 段没进步就改回整段
 *   steps        能用以后的段打几折
 *   wait         还不能用时连着几段没进步才停（没给是 4）
 *   lanes        还不能用时，除了最好那张，再从上一段别的几路的结果出发
 *   push         还不能用时每段把卡住的那几种罚分乘几倍（pushUp）
 *   quit         QUIT_FROM 台以上的线，毛病还剩这么多处以上时：连着 long 段没降两成就改回整段，再 QUIT_FULL 段还没有就不搜了（flatFor；没给是不看）
 *   pile         QUIT_FROM 台以上、有原油精炼厂的线，只差自动集装机没地方放时，每个内核头这么多段不拆带、照原样接着搜（relaxPile；没给是马上拆）
 */
function* planCore(calc, options) {
  const ro = options.routeOptions || {};
  const core = ro.core ?? options.core;
  // 没有档位给的 options.core、routeOptions 里也没写 auto / master：原样交给 planFrame
  if (!('core' in options) && core !== 'auto' && core !== 'master') return yield* planFrame(calc, options);
  // 往下传的不带 options.core（搜索的活里只看 routeOptions.core），主干内核就是不写
  const base = { ...options };
  delete base.core;
  delete base.autoSegments;
  const pin = (c) => {
    const r = { ...ro };
    delete r.autoSegments;
    if (c == null || c === 'master') delete r.core;
    else r.core = c;
    return r;
  };
  if (core !== 'auto') return yield* planFrame(calc, { ...base, routeOptions: pin(core) });
  // 排版内核搜几段还不可行才换：档位给的 options.autoSegments（美观档），routeOptions.autoSegments 写明的为准，都没写 AUTO_SEGMENTS
  const master = pin('master');
  const left = (cap, used) => Math.max(cap * 0.5, cap - used);
  const ut = options.untilTarget;
  let masterGraph = null; // 提前开的那段和真排的那次用同一份图：初始解的名次按图记（place.js 的 cachedRank）
  const masterOptions = (a) => ({
    ...base,
    // 交来的是能用的图（relay.after）时连图和候选一起带过去：主干内核没排出更好的就还交它
    graph: a.carry ? a.graph : (masterGraph ??= buildGraph(calc)),
    ...(a.carry ? { carry: a.carry } : {}),
    routeOptions: master,
    ...(a.warm ? { masterWarm: a.warm } : {}),
    ...(a.warms ? { masterWarms: a.warms } : {}),
    ...(a.sprayGapTurns === false ? { sprayGapTurns: false } : {}),
    ...(a.pileFrom ? { pileFrom: a.pileFrom } : {}),
    ...(ut ? { untilTarget: { ...ut, ...(ut.maxMs != null ? { maxMs: left(ut.maxMs, a.ms) } : {}), ...(ut.maxSegments != null ? { maxSegments: Math.ceil(left(ut.maxSegments, a.searchRounds)) } : {}) } } : {}),
    ...(options.onRound ? { onRound: (r) => options.onRound({ ...r, round: r.round + a.searchRounds }) } : {}),
  });
  // 提前开下一段（planFrame 的 peekNext）：排版内核这就要交接时，主干内核那一次的第一段搜什么
  const peekMaster = (a) => {
    const first = planFrame(calc, masterOptions(a)).next().value;
    return first?.kind === 'search' ? first : null;
  };
  const a = yield* planFrame(calc, { ...base, routeOptions: pin('typeset'), giveUpAfter: Number(ro.autoSegments ?? options.autoSegments ?? AUTO_SEGMENTS), peekMaster });
  if (!a.gaveUp) return a;
  const b = yield* planFrame(calc, masterOptions(a));
  return keepResume(b, { ...b, searchRounds: a.searchRounds + b.searchRounds, ms: a.ms + b.ms, coreSwitch: { from: 'typeset', segments: a.searchRounds, warm: !!a.warm, ...(a.handoff ? { handoff: a.handoff } : {}) }, ...(a.unattachedSegments != null ? { unattachedSegments: a.unattachedSegments + (b.unattachedSegments ?? 0) } : {}) });
}

/**
 * 供电选项：按纬度区排（calc.zone）时记上那区（plan/power.js 的 powerScale 按它取东西向最宽的格；网页左栏的两档不封顶，按 freeZone），
 * 选项里写明了格宽（ew）或纬度区的照它。不按纬度区排时原样返回
 */
function powerOptionsOf(calc, po) {
  if (!calc.zone || po?.ew != null || po?.zone) return po;
  return { ...po, zone: calc.zoneCap === false && FREE_ZONES[calc.zone] ? freeZone(calc.zone) : latZone(calc.zone) };
}

// 只对段末入选的骨架试，每个被挡入口独立换一次。重走完整的分轨、接入口、高架、分拣器和打分，
// 不占原候选的名额。只让硬伤清零的换端图进收尾，避免为仍不可行的图多接一遍站。
function sprayFlips(graph, cands, ro) {
  const trials = [];
  const warnings = L => L.penalties.filter(p => p.kind === 'spray');
  for (const [i, cand] of cands.entries()) {
    const { layout: L, rows, pads, blocks, streets } = cand;
    if (L.laneRepair) continue; // 另切过分带，单靠行、块不能还原那套切点
    for (const input of crossedSprayInputs(L)) {
      const layout = route(graph, rows, { ...ro, powerHoles: !!L.powerHoles?.length, [SPRAY_FLIP]: input }, pads, blocks, streets);
      const s = layout.segments[input.id];
      if (!layout.feasible || layout.area > L.area || s?.dir !== -input.dir || s.sprayGap !== 'in' || s.itemId !== input.itemId) continue;
      const after = warnings(layout);
      if (after.length >= warnings(L).length || after.some(p => p.item === input.itemId)) continue;
      trials.push({ i, cand: { ...cand, layout } });
    }
  }
  return trials;
}

/** 在一个方向上规划（宽、长上限按给定的算） */
function* planFrame(calc, options) {
  const graph = options.graph ?? buildGraph(calc); // options.graph：planCore 建好的那份
  const flipInputs = spraysUpstream(calc);
  // 排紧的行要给电力感应塔留缝（typeset.js 的 gapOn）：记在计算器的结果里（calc.rowTower），帮手线程照 calc 重建的图才一样
  if (graph.rowSide && options.power === 'tesla' && !graph.rowTower) throw new Error('跨线图排紧的块用电力感应塔时，计算器输入要带 rowTower（plan/crossplan.js 的 place）');
  const t = Date.now();
  const station = stationOption(options); // 回退时会改成 side
  const target = options.targetSpace ?? TARGET_SPACE;
  const effectiveTargetSpace = sprayTarget(calc, target); // 只管达标和收手，段内挑图、裁剪仍按原目标
  const upstream = SPRAY_RELAY && spraysUpstream(calc);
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
  if (options.masterWarm && routeOptions.capMoves == null && !routeOptions.portSides) routeOptions.capMoves = false;
  if (tsRules && routeOptions.exactSplit == null) routeOptions.exactSplit = true;
  // 排版内核：够不着电每个目标按 2000 罚（主干内核 300）。行都铺满，大线最后常剩十来个够不着电的目标，300 一个时搜索宁可留着它们换面积；
  // 后处理放不下塔照样不可行，和供给顺序、超轨一样当硬约束
  if (tsRules) routeOptions.penalty = { power: 2000, ...routeOptions.penalty };
  const deadline = options.timeLimit ? t + options.timeLimit : null;
  const maxRetries = options.adaptive === false ? 0 : options.retries ?? 1;
  let rampSeg = 0; // 这一次 planFrame 里已经搜了几段（iterRamp 用）：每次 planFrame 各数各的，内核交接、竖排横排各排一次、检查没过重排都从 0 数起
  // 接边缘站又喷增产剂的图，原料进来那头留不留喷涂机的直带，一段一换：不留时（layout/belts.js 的 sprayGapOff 'in'）喷涂机骑在站接过来的带子上
  // （addons.js 沿整条链找地方），图小得多，偶尔没地方骑、喷不上；留着的稳。单数段不留、双数段留，候选放在一起挑。
  // 头一段不留就喷不上的，当这一段没搜过，从留着的重新开始、以后都留（见 finished 那里），换主干内核也带过去（options.sprayGapTurns）。
  // 继续优化（more）那几段照挑中那张的走法。一共只搜一段的（没有第二次机会）不轮，routeOptions 写明了 sprayGapOff 的照写明的
  // 跨线的块（routeOptions.westItems 不空）不轮，接站、估站位、放增产剂带也都照以前的：站和喷涂机挤紧了，块间的带子走不到接缝，要整块重搜
  let gapSeg = 0;
  let gapTurns = !!calc.spray && options.sprayGapTurns !== false && routeOptions.sprayGapOff == null && !routeOptions.westItems?.length && (maxRetries > 0 || !!options.untilTarget);
  const searchOpts = (ro, timeLimit, ramp = true) => {
    if (ramp && gapTurns && station?.place === 'edge' && gapSeg++ % 2 === 0) ro = { ...ro, sprayGapOff: 'in' };
    const o = { ...options, routeOptions: ro, timeLimit };
    // 排版内核每轮走几步（routeOptions.bigIters，正整数；默认不写，照档位的步数；实验用）：排版内核降下来的硬罚大半在头一成步数里，
    // 后面磨不动，短一点省下的给接力、给主干内核。只改排版内核的搜索，主干内核照档位
    if (ro.core === 'typeset' && Number.isInteger(ro.bigIters) && ro.bigIters > 0) o.iterations = ro.bigIters;
    // 步数逐段翻倍（options.iterRamp = N，大于 1 的数；默认不写，每段照档位的步数）：第 k 段（从 0 数）走 步数 × min(1, 2^k ÷ N) 步，不少于 ITER_RAMP_MIN。
    // 多数线第一段就达标，用不着走满；没达标的两三段以后就回到满步数。继续优化（more）那几段不算在内、照满步数走
    if (ramp && options.iterRamp > 1) {
      o.iterations = Math.max(ITER_RAMP_MIN, Math.round((o.iterations ?? 3000) * Math.min(1, Math.pow(2, rampSeg) / options.iterRamp)));
      rampSeg++;
    }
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
    delete o.carry;
    delete o.graph;
    // 每段少开几轮（routeOptions.lanes，默认不限）：1 以上是最多几轮，0~1 是档位轮数的几成（往上取整）。轮少了同时跑的线程少，
    // 都落在快的核上、互相抢得少，一轮走完同样的步数快得多；轮数多少对结果影响小
    const lanes = Number(ro.lanes);
    if (lanes > 0) o.restarts = Math.max(1, Math.min(o.restarts ?? 4, lanes < 1 ? Math.ceil((o.restarts ?? 4) * lanes - 1e-9) : Math.floor(lanes)));
    // onSnapshot（实时预览的快照钩子）留着：单线程驱动就地执行用得上；多线程驱动发活前自己删（见 planLineAsync），
    // 帮手线程按 snapshotMs 开关自己装钩子（web/src/worker.js 的 task 分支）
    return o;
  };
  // 即使没有额外增叠，高纬的工厂和站旁也要按实际格宽给喷涂机留位置。
  const coaterEw = calc.zone && (calc.sideLabSplit || (calc.zone === 'high' && calc.spray)) ? latZone(calc.zone).ew : null;
  const carving = () => options.carve === true && (options.orient ?? 'h') === 'h' && station?.place !== 'side' && !routeOptions.avoidStations?.length && !routeOptions.westItems?.length;
  const ctx = (aw = routeOptions.areaWeight ?? 1) => ({ ...(options.economy ? { economy: true } : null), ...(graph.rowSide ? { rowSide: graph.rowSide } : null), ...(carving() ? { carve: true } : null), ...(coaterEw ? { coaterEw } : null), station: station && { ...station }, power, powerOptions, maxWidth: routeOptions.maxWidth, maxHeight: routeOptions.maxHeight, noGrounding: !!options.noGrounding, ground: groundOptions(routeOptions), aw, spray: calc.spray ? calc.spray.level : 0, sprayItems: calc.spray?.items ?? null, sprayTo: calc.spray?.to ?? null, pile: !!options.pile, sprayRate: calc.spray?.rate ?? 0, stackCap: stackCapOf(routeOptions), ...sorterStackCtx(routeOptions), ...rerouteCtx(routeOptions), ...(routeOptions.attachKeep != null ? { attachKeep: routeOptions.attachKeep } : {}), ...(routeOptions.attachHeur === true ? { attachHeur: true } : {}), ...(calc.spray && station?.place === 'edge' && routeOptions.attachCoat !== false && !routeOptions.westItems?.length ? { attachCoat: true } : {}), ...(calc.spray && station && !routeOptions.westItems?.length && (routeOptions.sprayPlan ?? SPRAY_PLAN) > 0 ? { sprayPlan: routeOptions.sprayPlan ?? SPRAY_PLAN, sprayCap: BELT_SPEED[routeOptions.belt ?? ROUTE_DEFAULTS.belt] * 60 * Math.max(1, station.stack) } : {}), ...(station?.place === 'edge' && !routeOptions.westItems?.length && (routeOptions.attachTries ?? ATTACH_TRIES) > 0 ? { attachTries: routeOptions.attachTries ?? ATTACH_TRIES } : {}), ...(routeOptions.sprayTidy === true ? { sprayTidy: true } : {}), ...(calc.spray && !station && !routeOptions.westItems?.length && routeOptions.sprayFan !== false ? { sprayFan: true, sprayCap: BELT_SPEED[routeOptions.belt ?? ROUTE_DEFAULTS.belt] * 60 } : {}), ...(routeOptions.holdHoles != null ? { holdHoles: routeOptions.holdHoles } : {}), ...(routeOptions.pilerRoom === false ? { pilerRoom: false } : {}), ...(routeOptions.avoidStations ? { avoidStations: routeOptions.avoidStations } : {}), ...(routeOptions.westItems?.length ? { westItems: routeOptions.westItems } : {}) });

  const allocations = new Map();
  const pool = (res, ro = routeOptions, refine = true) => {
    // 最好的那个（收尾合并过块）和存档里同一形状的那个往往是同一个布局，按尺寸和代价去重
    const seen = new Set();
    const list = [res, ...(res.candidates || [])].filter((c) => {
      const k = `${c.layout.width}x${c.layout.height}:${Math.round(c.layout.cost)}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    // 排版内核的候选带着队、行宽、站位、供电缝（seq…），下一段接力用（见下面 warmOf）
    const cands = list.slice(0, options.finishCount ?? 6).map((c) => openKept(c, graph)).map(({ layout, rows, pads, blocks, streets, seq, W, bays, gaps, sprayRelay }) => ({ layout, rows, pads, blocks, streets, ...(seq ? { seq, W, bays, gaps } : {}), ...(sprayRelay ? { sprayRelay } : {}) }));
    // 退火产生的排法照常收尾。只把核过供需的备选一并交给同一套接站和末检。
    return refine ? cands.concat(refineLanes(graph, cands, ro, allocations)) : cands;
  };
  // 利用率只看地面占得满不满：一长条单行利用率也能不低，面积却大得多。
  // 所以没设宽 / 长 / 长宽比上限时，比 4:1 还瘦长的（lanky；长边不超过 64 格的小图不算，layout/shared.js 的 isLanky）不算达标，
  // 搜出来是这样的也加重面积再搜一轮（见下面）
  const free = !routeOptions.maxWidth && !routeOptions.maxHeight && !routeOptions.maxAspect;
  const lanky = (L) => free && isLanky(L.width, L.height);
  /**
   * 挑候选：先找代价最小的那个；传送带不超过它 (1 + BELT_SLACK) 倍的候选里，利用率达标的挑代价最小的，
   * 都不达标时挑「代价 + 8 × 差额」最小的（差额 = 达标还缺几格被占用的地）。
   */
  // 只为找到未启用裁剪时同一批会交出的保底图，按原口径复原其排名。
  // 一旦确定原候选就只看交付实测，不把保底图的旧分数拿来判达标。
  const before = new WeakMap();
  const originalSpace = (L) => {
    if (!before.has(L)) before.set(L, spaceStats(L));
    return before.get(L);
  };
  /**
   * 卡在不能用时把卡住的那几种硬罚分加倍（relay.push，每段乘一次，封顶 PUSH_MAX 倍）：罚得比修它要多占的地还轻时，搜索会一直停在不能用的那张上。
   * 每张候选记着自己是按几倍搜出来的，比代价、看进步时换算到同一个倍数。排得出来了就改回原来的
   */
  let push = null;
  const plainPenalty = routeOptions.penalty;
  const repriced = (L, q, now = push) => {
    if (!options.relay?.push) return 0;
    let sum = 0;
    for (const x of L.penalties) {
      if (softKind(x.kind) && x.amount !== 0) continue;
      const n = now?.[x.kind] ?? 1;
      // 后处理才发现的（集装机放不下、没喷上、供不到电）罚分写的是 0，照这一种平时的罚分算
      sum += x.amount > 0 ? x.amount * (n / (q?.[x.kind] ?? 1) - 1) : (ROUTE_DEFAULTS.penalty[x.kind] ?? 0) * n;
    }
    return sum;
  };
  const pushUp = (L) => {
    if (!options.relay?.push || routeOptions.core === 'typeset' || (L.feasible && !push)) return;
    push = L.feasible ? null : { ...push };
    const kinds = new Set(L.feasible ? [] : L.penalties.filter((x) => !softKind(x.kind) || x.amount === 0).map((x) => x.kind));
    for (const k of kinds) push[k] = Math.min(PUSH_MAX, (push[k] ?? 1) * options.relay.push);
    if (push) routeOptions.penalty = { ...plainPenalty, ...Object.fromEntries(Object.entries(push).map(([k, n]) => [k, (plainPenalty?.[k] ?? ROUTE_DEFAULTS.penalty[k]) * n])) };
    else if (plainPenalty) routeOptions.penalty = plainPenalty;
    else delete routeOptions.penalty;
  };
  const choose = (list, reference = false) => {
    const ok = list.filter((c) => c.layout.feasible);
    const use = ok.length ? ok : list;
    const cost = ({ layout: L, push: q }) => L.finalCost + (reference ? 0 : L.space.edgeCost ?? 0) + (ok.length ? 0 : repriced(L, q));
    const base = use.reduce((a, b) => (cost(b) < cost(a) ? b : a));
    const slack = options.beltSlack ?? BELT_SLACK;
    const kept = use.filter((c) => c.layout.belts <= base.layout.belts * (1 + slack) + 1e-9);
    const short = (L) => {
      const s = reference ? originalSpace(L) : L.space;
      return Math.max(0, target * (s.exBelt != null ? s.area : L.area) - s.usedCells);
    };
    if (reference && short(base.layout) <= 0) return base;
    const met = kept.filter((c) => short(c.layout) <= 0);
    if (met.length) return met.reduce((a, b) => (cost(b) < cost(a) ? b : a));
    return kept.reduce((a, b) => (cost(b) + 8 * short(b.layout) < cost(a) + 8 * short(a.layout) ? b : a));
  };

  // 后处理重走只做挑中的那张时（routeOptions.reroute 的 mode 'pick'，默认，见最后）：每个候选的后处理多记一份供电之前的布局（finishOne 的 keepPre）
  // 和用的哪份 ctx，挑完拿它接着做后半段
  const rrPick = (() => {
    const r = rerouteOptions(routeOptions);
    return r && r.mode !== 'all' && !options.noGrounding ? r : null;
  })();
  // 挑完重走最多试四次（见最后）：差了就把相遇、叠格的代价加重再试一次（重走完相遇还多时先做相遇修补），再差就照第二次、但原料接线不换站口、段不掉头再试一次，
  // 还差就照第一次的代价、每截当场验收再试一次。
  // 第三次原料接线不换站口、段不掉头（resource、flip 关）：每截两头都不动，相遇修补哪截都能退。修补跳过换了站口、掉了头的截，
  // 而被相遇拦住的多半是从站里出来的原料接线换了口
  const tries = (() => {
    if (!rrPick) return null;
    const plain = { ...rrPick, gate: false };
    const heavy = { ...plain, meet: rrPick.meet * 3, over: rrPick.over * 1.5 };
    const t = [plain, heavy, { ...heavy, resource: false, flip: false }];
    // 相遇修补（plan/reroute.js 的 rerouteBelts 里，把引起相遇的几截退回原来的路）第一次不做、第二次第三次都做：
    // 每次都修补的话第一次修补完就换上，本来第二次就换得上、原地升降更少的不再试
    if (rrPick.repair) t[0] = { ...t[0], repair: false };
    // 第四次每截当场验收（rerouteBelts 的 gate）：前三次被拦多半只因相遇（每截各自最省，合起来交叠多了，加重代价、修补也有压不住的），
    // 这一次哪截的新路会让全图相遇超过原图就不收那一截，相遇这一项不会再差。放在最后：前三次换得上的图照旧
    t.push({ ...plain, gate: true });
    return t.slice(0, Math.max(1, rrPick.tries || 0));
  })();
  // 挑中的那张第一次重走的请求：从它供电之前那份布局、照它那份 ctx 接着做后半段（id 是候选的编号，见 finish）
  const firstTry = (x) => ({ kind: 'reroute', id: x.rrId, layout: x.pre.layout, ctx: { ...x.srcCtx, reroute: tries[0] }, other: x.pre.other });
  // 提前重走（多线程驱动用，planLineAsync）：一批后处理还没做完时，就把「现在挑会挑中的那张」的第一次重走派给空着的线程，
  // 最后挑中它时直接用算好的。输入和最后当场算的一样（同一份供电之前的布局、同一个 ctx、同一个 other），结果也就一样。
  // options.rerouteAhead === false 关掉（测试、核对用）
  const aheadOn = !!rrPick && options.rerouteAhead !== false;
  // 后处理记录：后面几段搜出来的候选和之前后处理过的某个一模一样（布局除了代价、ctx 除了面积权重都一样）时不再做一遍，
  // 用那次的结果，代价、other、最终代价按这个候选重算（reuseFinish）。后处理只读布局和 ctx、不改代价，面积权重只进 other
  // （route() 的结果里只有代价跟面积权重有关），所以这两样不进键。键是布局的序列化（canonical）的 128 位摘要和长度，加上 ctx 的序列化；
  // 接不上站（null）的也记。options.finishCache === false 关掉（测试、核对用）
  const finishMemo = options.finishCache === false ? null : new Map();
  const memo = finishMemo;
  // 后处理记录的键里布局那一半。搜索的候选只读，同一个对象只算一次
  const layoutKeys = new WeakMap();
  const layoutKey = (L) => {
    let k = layoutKeys.get(L);
    if (k === undefined) {
      const t = canonical(L, 'cost');
      layoutKeys.set(L, (k = t === null ? null : `${hash128(t)}:${t.length}`));
    }
    return k;
  };
  // 记进后处理记录的布局的外形。整份键要把整张布局写成字符串，一张几毫秒；外形都没见过就一定没有命中，先把活派出去、
  // 趁帮手线程在做再写键（finish 的 posted）。继续优化另有一份记录（more 的 book），外形记在一起：多认只是早写键，不会漏
  const finishedShapes = new Set();
  const shapeOf = (L) => `${L.width}:${L.height}:${L.belts}:${L.sorterList?.length}`;
  // 退火完就收尾（多线程驱动用，见 finishEarly）：一段搜索的几轮有快有慢，先退完的线程不等最慢的那轮，
  // 拿已经回来的几轮照 pool 的规矩排出眼下的前几名先收尾。这里给驱动每张的键（后处理记录那个键）、代价和面积权重，
  // 都回来以后真挑中的三样都对得上才用（finish 的 keys），猜错的不要；后处理只看布局和 ctx，先做后做一样，所以结果和不提前一样。
  // options.finishAhead === true 才开，默认关：后处理在 Rust 里已经很短，提前做省下的和猜错白做的差不多抵消；退回 JS 时短题更慢（猜着先做的抢了核）
  const beginOf = (ro, c, memo = finishMemo) => {
    if (options.finishAhead !== true || !memo) return {};
    const fc = rrPick ? { ...c, keepPre: true } : c;
    const ck = canonical(fc, 'aw');
    if (ck === null) return {};
    return { begin: (res) => pool(res, ro, false).flatMap((cand) => {
      const s = layoutKey(cand.layout);
      return s === null || memo.has(`${s}|${ck}`) ? [] : [{ key: `${s}|${ck}`, cost: cand.layout.cost, aw: fc.aw, cand, ctx: fc }];
    }) };
  };
  const settled = new WeakMap();
  // 后处理命中会产生一个新候选。沿用同一条后处理记录做几何身份，复用范围限于本次搜索。
  // 跨面积权重时 cost 会变，重走守门看的是 finalCost，后者和 other 必须完全相同。
  const sourceOf = new WeakMap();
  let bySource = new WeakMap();
  const cachedCrop = (raw) => {
    const src = sourceOf.get(raw.layout);
    if (!src || !bySource) return null;
    const entry = bySource.get(src);
    if (!entry || entry.raw.pileModel !== raw.pileModel || entry.raw.layout.finalCost !== raw.layout.finalCost ||
        entry.raw.pre?.other !== raw.pre?.other) return null;
    return entry;
  };
  const lankyOnly = (L) => L.penalties.some((x) => x.kind === 'lanky') && L.penalties.every((x) => x.kind === 'lanky' || softKind(x.kind)) && !L.sprayMissed;
  const polish = (p) => polishPick(p, { rrPick, tries, firstTry, station, lankyOnly });
  // 换端、主干接力的复核和裁剪共用出图检查。
  const opt = carving() || flipInputs || upstream ? {
    graph, station, powerOptions, extendPorts, lanky,
    zone: calc.rowSide ? lineZone(calc.rowSide) : calc.zone ? (calc.zoneCap === false && FREE_ZONES[calc.zone] ? freeZone(calc.zone) : latZone(calc.zone)) : null,
    belt: routeOptions.belt, sorter: routeOptions.sorter, headroom: routeOptions.headroom, stationPrefs: options.carveStationPrefs,
    sorterLenWeight: routeOptions.sorterLenWeight ?? ROUTE_DEFAULTS.sorterLenWeight,
    maxWidth: routeOptions.maxWidth, maxHeight: routeOptions.maxHeight, maxAspect: routeOptions.maxAspect,
  } : null;
  // 两头都按原规则接站、供剂、供电。预警少了不代表真喷齐，重走也可能让原图更省带。
  // 在副本上比完再替换，不能改缓存里的原图。原图接不上站时只收能通过两检的可行图。
  const compareFlips = function* (results, n, flips) {
    const kept = results.slice(0, n);
    const noWorse = (a, b) => a.area <= b.area && a.belts <= b.belts &&
      (a.power?.nodes.length ?? 0) <= (b.power?.nodes.length ?? 0);
    const ready = x => polish({ ...x, layout: { ...x.layout } });
    const full = L => station ? L : deliveryLayout(L, false);
    for (const [j, { i }] of flips.entries()) {
      const alt = results[n + j], old = results[i];
      if (!alt?.layout.feasible || alt.layout.sprayMissed || (old && !noWorse(alt.layout, old.layout))) continue;
      const next = yield* ready(alt);
      const layout = deliver(next).layout;
      if (old) {
        const a = full(layout), b = full(deliver(yield* ready(old)).layout);
        if (!noWorse(a, b) || deliveredStats(a).exBelt < deliveredStats(b).exBelt) continue;
      }
      if (!verifyOriginal(layout, opt)) continue;
      const accepted = { ...next, pre: null }; // 已按挑中图的规则重走过
      kept[i] = kept[i] === old ? accepted : choose([kept[i], accepted]);
    }
    return kept;
  };
  // 一批后处理（prev：这一批之前的候选，提前重走的提示要用；memo：用哪份后处理记录，继续优化 more 给自己的一份）
  const finish = function* (cands, c, prev = [], memo = finishMemo, next = null) {
    const n = cands.length;
    const flips = flipInputs && station?.place !== 'side' && sprayFlips(graph, cands, {
      ...routeOptions, areaWeight: c.aw, maxWidth: c.maxWidth, maxHeight: c.maxHeight,
    });
    if (flips?.length) cands = cands.concat(flips.map(x => x.cand));
    const fc = rrPick ? { ...c, keepPre: true } : c;
    // 交回去的候选带着用的哪份 ctx（挑完重走用）和编号（提前重走按它认，整个线程连着数）
    const ids = cands.map(() => ++rrSerial);
    const tag = (r, i) => (r ? { ...r, srcCtx: c, rrId: ids[i] } : null);
    // 提前重走的提示：ahead.want(got) 给「这一批就做到这里、现在就挑」会挑中的那张的第一次重走请求。
    // got[i] 是驱动拿到的第 i 个候选的后处理结果（接不上站是 null），还没做完的 undefined；done(i, got) 补上后处理记录里已有的。
    // 挑法就是 choose：这一批都做完时挑的就是这一批之后的 pick（dropPre 只扔不可行的，有可行的时 choose 不挑不可行的）。
    // 挑中的还不可行时给 null：还不可行多半还要接着搜，这时派了多半白算（最后真挑中不可行的那张就当场算）
    const hint = (done) => {
      if (!aheadOn || station?.place === 'side') return {};
      const want = (got) => {
        const list = [...prev, ...cands.map((_, i) => tag(done(i, got), i)).filter(Boolean)];
        if (!list.length) return null;
        const p = choose(list);
        return p.pre && p.layout.feasible && !settled.has(p) && !cachedCrop(p) ? firstTry(p) : null;
      };
      return { ahead: { want } };
    };
    let res;
    const peek = next && options.searchAhead !== false ? { next } : null;
    if (!memo) res = yield { kind: 'finish', cands, ctx: fc, ...hint((i, got) => got[i]), ...peek };
    else {
      const { aw = 1 } = fc;
      let keys = null;
      const keysNow = () => {
        if (keys) return keys;
        const ck = canonical(fc, 'aw');
        return (keys = cands.map((x) => {
          const s = ck === null ? null : layoutKey(x.layout);
          return s === null ? null : `${s}|${ck}`;
        }));
      };
      const cost = cands.map((x) => x.layout.cost);
      const seen = cands.some((x) => finishedShapes.has(shapeOf(x.layout)));
      const hit = cands.map((_, i) => {
        const k = seen ? keysNow()[i] : null;
        return k !== null && memo.has(k) ? memo.get(k) : undefined;
      });
      const other = cands.map((x, i) => (hit[i] !== undefined ? searchOther(x.layout, aw) : null));
      // cached：结果已经有了、驱动可以不做的候选（下标）。不认这一项的驱动照样全做，这几个的结果不用
      const cached = new Set();
      hit.forEach((e, i) => e !== undefined && cached.add(i));
      // 命中的结果交出去之前就拼好（只看记录、这个候选的代价和 other，交出去的这段时间里都不变），提前重走的提示要用
      const reused = cands.map((x, i) => (hit[i] !== undefined ? reuseFinish(x, hit[i], cost[i], other[i]) : undefined));
      if (c.carve && bySource) reused.forEach((entry, i) => {
        if (entry) sourceOf.set(entry.layout, hit[i].layout);
      });
      const got = yield { kind: 'finish', cands, ctx: fc, keys: () => keysNow().map((key, i) => ({ key, cost: cost[i], aw: fc.aw })), posted: keysNow, ...(cached.size ? { cached } : {}), ...hint((i, g) => (cached.has(i) ? reused[i] : g[i])), ...(cached.size < cands.length ? peek : null) };
      keysNow();
      res = cands.map((x, i) => {
        if (hit[i] !== undefined) return reused[i];
        const r = got[i];
        // 代价原样带到结果里才记（键里不看代价，命中时换成那个候选的）
        if (keys[i] !== null && (!r || (Object.is(r.layout.cost, cost[i]) && (!r.pre || Object.is(r.pre.layout.cost, cost[i]))))) {
          memo.set(keys[i], r ? { layout: r.layout, pre: r.pre ?? null } : null);
          finishedShapes.add(shapeOf(x.layout));
        }
        return r;
      });
    }
    let results = rrPick ? res.map(tag) : res;
    if (flips?.length) results = yield* compareFlips(results, n, flips);
    return results.filter(x => x && verifiedLanes(graph, x.layout));
  };
  // 已经有可行的了，不可行的以后不会再挑中（choose 只在可行的里挑），它们记着的那份布局扔掉，少占内存。
  // 后处理记录里不可行的那几份也扔：之后命中它们拼出来的一样不可行，也会在这里扔掉
  const dropPre = (list) => {
    if (rrPick && list.some((x) => x.layout.feasible)) {
      for (const x of list) if (!x.layout.feasible) delete x.pre;
      if (memo) for (const e of memo.values()) if (e && !e.layout.feasible) e.pre = null;
    }
    return list;
  };
  const tuned = (x) => x.sprayRelay;
  const fits = (a, b) => a.area <= b.area && a.belts <= b.belts;
  const verified = (L) => !L.sprayMissed && (carvedDelivery(L) || verifyOriginal(L, opt));
  // 接力时整批都救不回来（DEAD）的先不接站、不供电：反正要接着搜，只要行、块当起点。搜到最后还是它才补做（raw 是没动过的候选）
  const asIs = (c) => ({ ...c, raw: c, layout: { ...c.layout, space: spaceStats(c.layout), finalCost: c.layout.cost } });
  // at：这是哪一段（peekNext 用）
  const finishSearch = function* (res, ro, c, prev = [], at = null) {
    const cands = pool(res, ro);
    if (options.relay && cands.length && cands.every((x) => isDead(x.layout))) return cands.map(asIs);
    const list = yield* finish(cands, c, prev, finishMemo, at && (() => peekNext(cands, at)));
    if (ro.sprayGapOff) for (const x of list) x.sprayGapOff = ro.sprayGapOff; // 从它换序、接着优化时照同样的走法
    if (!upstream) return list;
    if (!list.some(tuned)) return list;
    const base = [...prev, ...list.filter((x) => !tuned(x))].filter((x) => x.layout.feasible);
    const ref = base.length ? choose(base).layout : null;
    return list.filter((x) => !tuned(x) || !x.layout.feasible || ((!ref || fits(x.layout, ref)) && verified(x.layout)));
  };
  // 下面这些是一段段搜的规矩。提前开下一段（peekNext）在头一批后处理时就要用，所以放在这里
  let finished = [];
  let pick = null; // 目前挑中的那张
  let fallback = false; // 退回过站列没有
  const noSide = routeOptions.sideFallback === false && station?.place === 'edge'; // 不退回站列，见下面的 hold
  let unattached = 0; // 几段是靠占位（hold）撑着的
  let aw = routeOptions.areaWeight ?? 1;
  let rounds = 1;
  // 接力退火（排版内核）：后面每一段从目前最好那张接着退一半的轮（place.js 的 warm），不是都从头再来：
  // 大线一段段从头搜，常常每段都卡在同一个地方
  const warmOf = (c) => (routeOptions.core === 'typeset' && c?.seq ? { seq: c.seq, W: c.W, bays: c.bays ?? null, gaps: c.gaps ?? null } : null);
  // 已有能拼的轮次后，为了两区等宽才补排的那块，接力小搜第一段仍不可行就交回上层试别的宽度。
  // 这里只跳过两段重试循环，接站回退、候选收尾、两区挑图和独立检查不变。
  const stopAfter = (L) => options.frameStop === true && !!options.masterWarm && routeOptions.rowWidth > 0 && routeOptions.maxWidth > 0 && !L.feasible;
  // 仍要搜下一段时，起点跟随原批骨架，免得裁图改变未搜各段的种子路径。
  // 用户点继续优化则接着实际交图的 pick（见 more）。
  const nextWarm = (p) => warmOf(carving() && p.layout.feasible ? choose(finished, true) : p);
  let tried = null, lastPick = null;
  /**
   * 主干内核接着搜的段也从最好那张出发：排版内核交来的骨架每段都从头降温，搜出来的最好那张不接着用的话，后面各段只是换种子重来。
   * 能用了各轮都从最好那张出发；还不能用时偶数轮从它出发，奇数轮照旧从骨架出发。接不上站、集装机放不下、漏喷、供电差几台这些后处理才看得出，
   * 退火看不见，从那张出发只会又排出一堆同样救不回来的，不接
   */
  const finishFault = (L) => L.unattached || L.stackShort || L.sprayMissed || L.penalties.some((x) => x.kind === 'power');
  const relayMaster = (o, p) => {
    if (!options.relay || routeOptions.core === 'typeset' || !options.masterWarm || fallback) return false;
    const c = carving() && p.layout.feasible ? choose(finished, true) : p;
    const L = c.layout;
    if (!c.rows?.length || L.laneRepair || (!L.feasible && (upstream || finishFault(L)))) return false;
    const st = { rows: c.rows, blocks: c.blocks, pads: c.pads };
    const old = options.masterWarms ?? [options.masterWarm];
    // 还不能用时：最好那张、上一段别的轮各自排到的（毛病少的先，形状不同）、原来的骨架轮着来
    const own = options.relay.lanes && !L.feasible ? (lastSk ?? []).filter((x) => `${x.width}x${x.height}` !== `${L.width}x${L.height}`).slice(0, options.relay.lanes).map((x) => ({ rows: x.rows, blocks: x.blocks, pads: x.pads })) : [];
    const from = L.feasible ? [st] : own.length ? [st, ...own] : null;
    o.masterWarms = Array.from({ length: Math.max(2, o.restarts ?? 4) }, (_, s) => (from ? from[s % from.length] : s % 2 === 0 ? st : old[s % old.length]));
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
    const cut = options.relay && routeOptions.core !== 'typeset' && (p.layout.feasible ? relay && options.relay.steps : still < (options.relay.long ?? Infinity) && !flatFor(LONG) && options.relay.hard);
    if (cut) o.iterations = Math.round(o.iterations * cut);
    if (SPRAY_RELAY && upstream && !fallback && options.masterWarms?.length > 1 && p !== lastPick) {
      tried = relayStarts(graph, o, p, tried, HANDOFF.gain);
      lastPick = p;
    }
    return relay;
  };
  // planCore 的内核 'auto' 用：搜完第 giveUpAfter 段最好那张还不可行就不往下搜了，交回去换主干内核，带上这张的行、块、空列给主干内核热启动
  const giveUp = (L, n) => n >= (options.giveUpAfter ?? Infinity) && !L.feasible;
  // 按还剩几条交接（routeOptions.handoffLeft，见 HANDOFF）：只在 auto 的排版内核那次（带 giveUpAfter）起作用。
  // 剩几条不数软罚，也不数「分拣器不够快」（slow，跟着超轨来的）；硬罚合计不含软罚、含 slow。
  // 挑中那张太细长（带 lanky 罚分）照旧搜满 giveUpAfter 段：形状是排版内核的事，交出去主干内核也改不了
  const handoffOn = routeOptions.handoffLeft === true && options.giveUpAfter != null;
  const hardOf = (L) => L.penalties.filter((x) => !softKind(x.kind));
  const leftOf = (L) => hardOf(L).filter((x) => x.kind !== 'slow').length;
  const hardSum = (L) => hardOf(L).reduce((a, x) => a + (x.amount ?? 0), 0);
  // 剩的毛病还一大堆、又降不动，再搜也排不出来（relay.quit）：fewest 记主干内核搜完各段时，到那时剩得最少的有几处毛病
  const big = graph.groups.reduce((a, g) => a + g.count, 0) >= QUIT_FROM;
  const quitAt = routeOptions.core !== 'typeset' && big ? options.relay?.quit ?? Infinity : Infinity;
  const fewest = [];
  const LONG = options.relay?.long ?? 4;
  /** 最近 n 段搜下来，毛病还剩一大堆、又没降下两成 */
  const flatFor = (n) => fewest.at(-1) > quitAt && fewest.at(-1) > 0.8 * (fewest.at(-1 - n) ?? Infinity);
  /** 到点（options.hopeBy）还没有一张能用的，不搜了、也不换主干内核；没给 hopeBy 是不看。只差太细长的算能用（同 polishPick） */
  const hopeLost = (L) => options.hopeBy < Date.now() && !L.feasible && (!!L.unattached || !lankyOnly(L));
  /** 又搜完一段、挑中 L：记下来，返回是不是没指望了 */
  const hopeless = (L) => {
    fewest.push(Math.min(fewest.at(-1) ?? Infinity, hardOf(L).length));
    return hopeLost(L) || flatFor(LONG + QUIT_FULL);
  };
  let lastHard = null; // 上一段挑中那张的硬罚合计（第一段没有，算有进步）
  // 搜完第 n 段、挑中 L 时交不交；prev 是上一段挑中那张的硬罚合计
  const handOver = (L, n, prev) => {
    if (!handoffOn) return giveUp(L, n);
    // 排版内核排出能用的了、还没达标：搜满 relay.after 段也交给主干内核，从这张接着挪块
    if (L.feasible) return n >= (options.relay?.after ?? Infinity) && !met(L);
    const G = options.giveUpAfter;
    if (L.penalties.some((x) => x.kind === 'lanky')) return n >= G;
    if (options.relay?.give && n >= options.relay.give) return true; // 小搜会接着各路自己的结果走时，排版内核多排几段不如早交
    const k = leftOf(L);
    if (k <= HANDOFF.now) return true;
    if (n >= Math.max(G, HANDOFF.max)) return true;
    if (k >= HANDOFF.hold) return prev != null && !(hardSum(L) < prev * (1 - HANDOFF.gain));
    return n >= G;
  };
  const handNow = () => {
    const prev = lastHard;
    if (handoffOn) lastHard = hardSum(pick.layout);
    return handOver(pick.layout, rounds, prev);
  };
  // 带几张骨架（routeOptions.skeletons 是 2 以上的整数，默认关，实验用）：warm 之外再交 warms，第 0 张就是 warm（挑中的那张），
  // 后面接最近一段搜索各轮挑出来的、和它形状（宽 × 高）不同又不是同一张的，凑到 K 张（不够就少几张）；planCore 交给主干内核的 masterWarms
  const skK = Number.isInteger(routeOptions.skeletons) && routeOptions.skeletons > 1 ? routeOptions.skeletons : 0;
  const warmsOf = (warm, pick) => {
    const same = JSON.stringify(warm);
    const shape = `${pick.layout.width}x${pick.layout.height}`;
    const more = lastSk.filter((x) => `${x.width}x${x.height}` !== shape && JSON.stringify({ rows: x.rows, blocks: x.blocks, pads: x.pads }) !== same);
    return [warm, ...more.slice(0, skK - 1).map((x) => ({ rows: x.rows, blocks: x.blocks, pads: x.pads }))];
  };
  const handBack = (p = pick, n = rounds) => {
    if (p.layout.feasible) p = choose(finished, true); // 同 nextWarm：从没裁过的那张接着搜
    const warm = p.rows?.length ? { rows: p.rows, blocks: p.blocks, pads: p.pads } : null;
    return { gaveUp: true, ...(p.layout.feasible ? { graph, carry: finished.filter((x) => x.layout.feasible) } : {}), ...(pileAuto && routeOptions.pileItems ? { pileFrom: routeOptions.pileItems } : {}), ...(gapTurns ? {} : { sprayGapTurns: false }), searchRounds: n, ms: Date.now() - t, warm, ...(skK && warm && lastSk ? { warms: warmsOf(warm, p) } : {}), ...(noSide ? { unattachedSegments: unattached } : {}), ...(handoffOn ? { handoff: { after: n, left: leftOf(p.layout) } } : {}) };
  };
  // 可行优先：最好那张还不可行时，加重面积只会把图挤得更密、更难可行，这时面积权重不加，换个种子再搜；可行了才加重面积去压利用率
  const ff = options.feasibleFirst !== false;
  // 不可行时仍按原条件重试，别因喷涂折算跳过降罚的段。
  const needsRetry = (L) => L.space.space < (L.feasible ? effectiveTargetSpace : target) || lanky(L);
  const met = (L) => !!L.feasible && L.space.space >= effectiveTargetSpace && !lanky(L);
  const stopAt = options.untilTarget ? t + options.untilTarget.maxMs : null;
  const segCap = options.untilTarget?.maxSegments ?? Infinity;
  // 挑中 p 以后的下一段：重试的第 k 段、接着搜的第 k 段各用什么参数。w 是这一段之前的面积权重
  const retrySearch = (k, w, p) => {
    const stuck = ff && !p.layout.feasible;
    const areaWeight = stuck ? w : w * 2;
    const o = searchOpts({ ...routeOptions, areaWeight }, deadline ? deadline - Date.now() : options.timeLimit ?? null);
    if (setWarm(o, p) || stuck) o.seed = (options.seed ?? 7) + 7919 * (k + 1); // 都从最好那张出发时同一个种子会走同样的路
    return { aw: areaWeight, o };
  };
  const untilSearch = (k, w, p, still = 0) => {
    const areaWeight = ff && !p.layout.feasible ? routeOptions.areaWeight ?? 1 : Math.min(w * 2, 16); // 还不可行：面积权重回到原值，只换种子
    const o = searchOpts({ ...routeOptions, areaWeight }, Math.min(options.timeLimit ?? Infinity, stopAt - Date.now()));
    o.seed = (options.seed ?? 7) + 1009 * k;
    setWarm(o, p, still);
    return { aw: areaWeight, o };
  };
  /**
   * 提前开下一段（多线程驱动用，driveAsync）：一批后处理多半只占一两个线程，搜出来的又常常是后处理救不回来的（DEAD：超轨、分拣器不够快……），
   * 这时下一段搜什么已经能算出来，不等后处理做完就开。只是猜：真要搜下一段时参数对得上才用，对不上照旧另搜，所以结果和不提前一样。
   * cands 是正在后处理的这一批，at 是这是哪一段（loop：null 头一段、'retry' 重试、'until' 接着搜）。猜不准的返回 null
   */
  function peekNext(cands, at) {
    if (!cands.length || !cands.every((c) => isDead(c.layout))) return null;
    // 有可行的就还是它；都不可行时按后处理之前的代价猜
    let p = at.loop ? pick : null;
    if (!p?.layout.feasible) {
      const c = cands.reduce((a, b) => (b.layout.cost < a.layout.cost ? b : a));
      if (!p || c.layout.cost < p.layout.cost) p = { ...c, layout: { ...c.layout, space: spaceStats(c.layout) } };
    }
    return guessNext(p, at, p === pick);
  }
  /** 挑中 p 时下一段搜什么；不搜了返回 null。只猜，不留下改动 */
  function guessNext(p, at, same) {
    const L = p.layout;
    const kept = [rampSeg, tried, lastPick, routeOptions.maxLevel, gapSeg];
    const seen = fewest.length;
    try {
      if (!at.loop && station?.place === 'edge' && routeOptions.maxLevel == null && !lankyOnly(L)) routeOptions.maxLevel = 6; // 同 levelRelaxed
      if (stopAfter(L)) return null;
      const n = at.loop ? rounds + 1 : 1;
      if (hopeLost(L)) return null;
      if ((at.loop || handoffOn) && handOver(L, n, lastHard)) return options.peekMaster?.(handBack(p, n)) ?? null;
      if (hopeless(L)) return null;
      const k = at.loop === 'retry' ? at.k + 1 : 0;
      if (at.loop !== 'until' && k < maxRetries && needsRetry(L) && (!deadline || deadline - Date.now() > 2000)) return { graph, options: retrySearch(k, aw, p).o };
      if (!options.untilTarget || met(L) || !(stopAt - Date.now() > 2000) || n >= segCap) return null;
      if (at.loop === 'until' && same && at.still + 1 >= at.patience(L)) return null;
      return { graph, options: untilSearch(at.loop === 'until' ? at.k + 1 : 1, aw, p, at.loop === 'until' ? at.still + same : 0).o };
    } finally {
      [rampSeg, tried, lastPick, , gapSeg] = kept;
      fewest.length = seen;
      if (kept[3] === undefined) delete routeOptions.maxLevel;
    }
  }
  /**
   * 接力时排得出来以后，下一段从哪张出发不看挑图、裁空缝的结果（relayMaster 用的是没裁过的那张），而挑图、裁空缝都在主线程上，帮手闲着：
   * 先把下一段交给驱动开着（driveAsync 的 early）。同 peekNext 只是猜，单线程驱动不理它
   */
  const startNext = function* (at) {
    if (!options.relay || options.searchAhead === false || !carving()) return;
    const p = choose(finished, true);
    const next = p.layout.feasible ? guessNext(p, at, false) : null;
    if (next) yield { kind: 'early', graph: next.graph, options: next.options };
  };
  const firstSearch = searchOpts(routeOptions, options.timeLimit ?? null);
  if (options.relay?.first && options.masterWarm && routeOptions.core !== 'typeset') firstSearch.iterations = Math.round(firstSearch.iterations * options.relay.first);
  let result = yield { kind: 'search', graph, options: firstSearch, ...beginOf(firstSearch.routeOptions, ctx()) };
  // 带几张骨架（routeOptions.skeletons，见 handBack）：最近一段搜索结果里各轮挑出来的那几张（place.js 的 skeletonsOf），关着时没有
  let lastSk = result.skeletons ?? null;
  finished = dropPre(yield* finishSearch(result, firstSearch.routeOptions, ctx(), [], { loop: null, k: 0 }));
  if (firstSearch.routeOptions.sprayGapOff && gapTurns && !finished.some((x) => x.layout.feasible) && (!finished.length || finished.some((x) => x.layout.sprayMissed))) {
    gapTurns = false;
    rampSeg = 0;
    result = yield { kind: 'search', graph, options: searchOpts(routeOptions, deadline ? Math.max(options.timeLimit * 0.5, deadline - Date.now()) : options.timeLimit ?? null), ...beginOf(routeOptions, ctx()) };
    lastSk = result.skeletons ?? null;
    finished = dropPre(yield* finishSearch(result, routeOptions, ctx(), [], { loop: null, k: 0 }));
  }
  // 退回站列：改用靠左侧的站列重新搜索（不是悄悄丢掉物流站），之后这一次 planFrame 一直是站列
  const sideSearch = function* () {
    fallback = true;
    station.place = 'side';
    delete routeOptions.sprayTidy;
    routeOptions.station = { type: station.type, stack: station.stack, slots: station.slots && { ...station.slots, cap: stationSlots(station.type) } };
    delete routeOptions.externalStack;
    delete routeOptions.stationHoles;
    delete routeOptions.freeEnds;
    delete routeOptions.stationSlots;
    // 退回站列要重搜一遍：大产线第一遍搜索常常把时间上限用光，这里至少再给原预算的一半，不然只剩 1 秒搜出来的是废图
    result = yield { kind: 'search', graph, options: searchOpts(routeOptions, deadline ? Math.max(options.timeLimit * 0.5, deadline - Date.now()) : options.timeLimit ?? null), ...beginOf(routeOptions, ctx()) };
    lastSk = result.skeletons ?? null;
    finished = dropPre(yield* finishSearch(result, routeOptions, ctx()));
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
  const holdIf = (res, more) => (noSide && station.place === 'edge' && !more.length && finished.every((x) => x.layout.unattached) ? [hold(res)] : []);
  if (!finished.length && station?.place === 'edge') {
    if (noSide) finished = [hold(result)];
    else yield* sideSearch();
  }
  // 用原始候选决定重走哪一张。重走会腾出新的空列，也可能改变达标与否。
  // 同一张跨段再度胜出，直接沿用上次重走、裁剪完的结果。原候选和后处理记录不改。
  const crop = function* (raw) {
    if (settled.has(raw)) return settled.get(raw);
    const reuse = cachedCrop(raw);
    if (reuse) {
      // 保留这一次候选自己的骨架、编号和预处理坐标。只改原搜索的 cost。
      const copy = (p) => ({ ...raw, pre: p.pre ? raw.pre : null, layout: p.layout.cost === raw.layout.cost
        ? p.layout : { ...p.layout, cost: raw.layout.cost } });
      const ready = copy(reuse.ready);
      const done = { ready, best: reuse.best === reuse.ready ? ready : copy(reuse.best) };
      settled.set(raw, done);
      return done;
    }
    const layout = { ...raw.layout };
    if (layout.addonNotes) layout.addonNotes = [...layout.addonNotes];
    const ready = yield* polish({ ...raw, layout });
    let best = carvePick(ready, opt, (list) => carveWinner(ready, list, choose, lanky, target));
    // 重走本身也会减少地面带。若原图已过线、重走再裁仍不达标，验证原图后才允许回退。
    // 重走有时修好了原本碰撞的几格，所以这里也要做独立检查。
    if (best.layout.space.space < target && ready.layout.rerouteGuard?.used && layout.space.space >= target &&
        layout.space.exBelt >= ready.layout.space.exBelt && !lanky(layout)) {
      layout.rerouteGuard = { ...ready.layout.rerouteGuard, used: 0 };
      const original = yield* polish({ ...raw, layout, pre: null });
      if (verifyOriginal(original.layout, opt)) best = original;
    }
    const done = { ready, best };
    if (bySource) bySource.set(sourceOf.get(raw.layout) ?? raw.layout, { raw, ready, best });
    settled.set(raw, done);
    return done;
  };
  // 直接裁后仍未达标才试换序。另看一次块前空列。新骨架不进原候选池，不触发全局搜索。
  const swapped = new WeakMap();
  const trySwap = function* (base) {
    const swaps = base.layout.space.space < target;
    // 带站且已经达标的图再试横移要重接站。只有高利用率目标值得加这项。
    const slide = !station || target >= TARGET_SPACE;
    if ((!swaps && !slide) || lanky(base.layout)) return base;
    if (swapped.has(base)) return swapped.get(base);
    const c = base.srcCtx ?? ctx();
    const ro = { ...routeOptions, areaWeight: c.aw, ...(base.sprayGapOff ? { sprayGapOff: base.sprayGapOff } : {}) };
    const { rows, pads, blocks, streets, seq, W, bays, gaps, layout: { width, height, cost } } = base;
    const source = { rows, pads, blocks, streets, seq, W, bays, gaps, layout: { width, height, cost } };
    // 已经达标、只剩试一试平移：多半就交这张，先把交付的样子给调用方（网页叠着试跑它的产量）
    if (!swaps && options.onLikely) options.onLikely(graph, station ? base.layout : deliveryLayout(base.layout, true));
    const group = yield { kind: 'neighbors', graph, source, ro, swaps, slide, station: !!station };
    let winner = base;
    if (group.length) {
      for (const item of yield* finish(group, c)) {
        if (!item.layout.feasible) continue;
        if (base.sprayRelay) item.sprayRelay = true;
        if (base.sprayGapOff) item.sprayGapOff = base.sprayGapOff;
        if (base.pileModel != null) item.pileModel = base.pileModel;
        const { ready, best } = yield* crop(item);
        if (best.layout.space.area >= base.layout.space.area) continue;
        if (carveWinner(winner, [best], choose, lanky, target) !== best) continue;
        // 直接以新骨架胜出的还未经过裁图的两检。
        if (best !== ready || verifyOriginal(best.layout, opt)) winner = best;
        if (winner.layout.space.space >= target) break;
      }
    }
    swapped.set(base, winner);
    return winner;
  };
  const settle = function* (list, previous = null, swap = true) {
    const raw = choose(list);
    if (!carving() || !raw.layout.feasible) return raw;
    const reference = choose(list, true);
    const { ready, best } = yield* crop(reference);
    const rivals = best === ready ? [] : [best];
    if (previous?.layout.feasible && previous !== best) rivals.push(previous);
    if (raw !== reference) rivals.push((yield* crop(raw)).best);
    let winner = carveWinner(ready, rivals, choose, lanky, target);
    // 换冠军而没有经过裁剪的图也要过两检。它失败时仍有原批冠军。
    while (winner !== ready && winner !== best && !carvedDelivery(winner.layout) && !verifyOriginal(winner.layout, opt)) {
      rivals.splice(rivals.indexOf(winner), 1);
      winner = carveWinner(ready, rivals, choose, lanky, target);
    }
    // 最低成本图的带数上限有时会挡掉更小、甚至已达标的候选。
    // 还没到美观档的覆盖率时，额外收尾一份。已达当前目标的按面积找，
    // 无站伸口可能多占一排，允许差一排；还没达标的优先找含带最高的。
    const floor = winner.layout.space;
    const short = floor.space < target;
    if (short || floor.space < TARGET_SPACE) {
      const smaller = list.filter((x) => {
        const L = x.layout;
        if (x === raw || x === reference || !L.feasible || lanky(L)) return false;
        if (short) return L.space.area < floor.area && L.space.exBelt >= floor.exBelt;
        return station ? L.space.area < floor.area : L.space.area <= floor.area + Math.min(L.width, L.height);
      });
      if (smaller.length) {
        const score = (x) => short ? -x.layout.space.space : x.layout.space.area;
        const next = smaller.reduce((a, b) => score(b) < score(a) ||
          (score(b) === score(a) && b.layout.finalCost < a.layout.finalCost) ? b : a);
        const other = (yield* crop(next)).best;
        if (carveWinner(winner, [other], choose, lanky, target) === other &&
            (carvedDelivery(other.layout) || verifyOriginal(other.layout, opt))) winner = other;
      }
    }
    return swap ? yield* trySwap(winner) : winner;
  };
  // 放宽以后搜出来的候选记着按几台集装机排的（挑中这样一张时在规划细节里说一句）
  const markPile = (list, items) => {
    if (pileAuto && items) for (const x of list) x.pileModel = Math.min(...items.map((q) => q[1]));
    if (push) for (const x of list) x.push = push;
    return list;
  };
  markPile(finished, routeOptions.pileItems);
  if (options.carry) finished = dropPre([...options.carry, ...finished]);
  yield* startNext({ loop: null, k: 0 });
  pick = yield* settle(finished);
  unattached = pick.layout.unattached ? 1 : 0;
  // 物流站放进空地时搜索里的高架最多 4 层（route.js 的 DEFAULTS.maxLevel；站列模式、接站的线、增产剂带都是 6 层）：第一段搜完（接上站以后）
  // 最好那张还不可行时，后面各段搜索放到 6 层（有的线卡在高架层数上）。routeOptions 里写明了 maxLevel 的照写明的
  // 细长硬罚分（route.js 的 lankyHard）：只因为它不可行的（别的硬罚分都没有、喷涂也不缺）不算卡在高架层数、集装机上，这两样的放宽不因它触发
  const levelRelaxed = station?.place === 'edge' && routeOptions.maxLevel == null && !pick.layout.feasible && !lankyOnly(pick.layout);
  if (levelRelaxed) routeOptions.maxLevel = 6;
  // 集装机放不下（一条带要的集装机太多，比如集装分拣器没研究改良时）：最好那张只因为这个不可行（L.stackShort，别的硬罚项都没有）时，
  // 后面各段放不下的那几种产物一条带按 PILE_LADDER[i] 台集装机够得着的排（route.js 的 pileItems，超了拆带），还是放不下再往下一级。
  // 只在这时才改、只改放不下的那几种：中途有工厂取料的长带过集装机排得下，拆了带通道轨道常不够。routeOptions 写明了 pileModel、关了集装机的照写明的。
  // 一条都不拆的那一档跳过（只比单条带的运力多一点时，前两档都这样）
  // 有精炼厂的大线，每个内核头几段（relay.pile）先不拆，照原样接着搜：集装机贴着精炼厂会红（game-rules 第 98 条），放不下多半只是这张恰好没留出地方，拆了更挤、更排不成。
  // 别的线马上拆：带子上全是出料的，再搜也没地方（108 台的铁块、120 台的磁线圈等着只会慢一倍）
  let pileHold = big && graph.groups.some((g) => g.factoryId === REFINERY) ? options.relay?.pile ?? 0 : 0;
  const relaxPile = () => {
    const L = pick.layout;
    if (!pileAuto || L.feasible || !L.stackShort || L.sprayMissed) return;
    if (pileHold-- > 0) return;
    // 细长（lanky）和长宽比一样不挡：它不是集装机的事，也不因它放宽（上面先看 stackShort）。差几台供电也不挡：换个排法多半就有了
    if (!L.penalties.every((x) => (x.kind === 'belt' && x.msg === L.stackShort) || softKind(x.kind) || x.kind === 'lanky' || x.kind === 'power')) return;
    const now = new Map(routeOptions.pileItems);
    for (const [id, rate] of shortItems(L)) {
      let k = PILE_LADDER.indexOf(now.get(id)) + 1;
      while (k < PILE_LADDER.length - 1 && productCapOf({ ...routeOptions, pileModel: PILE_LADDER[k] }) >= rate) k++;
      if (k < PILE_LADDER.length) now.set(id, PILE_LADDER[k]);
    }
    if (now.size) routeOptions.pileItems = [...now];
  };
  relaxPile();
  pushUp(pick.layout);
  // 空间利用率没到目标：把面积的权重加倍再搜（用剩下的时间），最多 retries 轮，达标就停；各轮的候选放在一起挑。
  // 网页的搜索力度按利用率目标分档（web/src/worker.js 的 EFFORT）
  const stop = stopAfter(pick.layout);
  const retries = stop ? 0 : maxRetries;
  aw = routeOptions.areaWeight ?? 1;
  // 每段搜完报给 onRound（网页的进度条、考卷的逐段记录）：罚分合计、还剩几处毛病、是否太细长只给考卷分析「什么时候该认输」用
  const roundInfo = () => ({ round: rounds, space: pick.layout.space.space, feasible: !!pick.layout.feasible, target: effectiveTargetSpace, pen: pick.layout.penalties.reduce((a, x) => a + (x.amount ?? 0), 0), faults: hardOf(pick.layout).length, lanky: lanky(pick.layout) });
  hopeless(pick.layout); // 只记数：第一段看不出降没降
  let stalled = hopeLost(pick.layout); // 没进展、没指望，停下的
  // 按还剩几条交接时第一段搜完也看（剩得少的不用再搜一段）
  if (handoffOn && !stalled && handNow()) return handBack();
  // 头一段因提前重走或裁剪过线且占地里地面带比其余建筑还多，仍按原预算多看一段。
  // 是否多搜看有效目标。未裁的冠军本来就达标的不额外搜。始终保留已经达标的图。
  const beltHeavy = () => {
    if (!carving() || !pick.layout.feasible || lanky(pick.layout)) return false;
    const { space, exBelt } = pick.layout.space;
    if (space < effectiveTargetSpace || 2 * exBelt >= space) return false;
    const ref = choose(finished, true);
    return originalSpace(ref.layout).space < effectiveTargetSpace;
  };
  const keep = retries && beltHeavy() ? pick : null;
  for (let k = 0; !stalled && k < retries && ((k === 0 && keep) || needsRetry(pick.layout)) && (!deadline || deadline - Date.now() > 2000); k++) {
    const next = retrySearch(k, aw, pick);
    aw = next.aw;
    const ro = next.o.routeOptions;
    const again = yield { kind: 'search', graph, options: next.o, ...beginOf(ro, ctx(aw)) };
    lastSk = again.skeletons ?? null;
    const more = markPile(yield* finishSearch(again, ro, ctx(aw), finished, { loop: 'retry', k }), ro.pileItems);
    finished = dropPre([...finished, ...more, ...holdIf(again, more)]);
    yield* startNext({ loop: 'retry', k });
    pick = yield* settle(finished, pick);
    if (keep && (!pick.layout.feasible || lanky(pick.layout) || pick.layout.space.space < effectiveTargetSpace)) pick = keep;
    if (pick.layout.unattached) unattached++;
    relaxPile();
    pushUp(pick.layout);
    rounds++;
    options.onRound?.(roundInfo());
    if (!hopeLost(pick.layout) && handNow()) return handBack();
    if (hopeless(pick.layout)) {
      stalled = true;
      break;
    }
  }
  // 没达标接着搜（网页的三档用）：照上面搜完还没达标（不可行或利用率不到目标），换种子、面积权重继续加倍（封顶 16）再搜，
  // 直到达标或到 untilTarget.maxMs，达没达标写在 targetMet 里。没进展就停（利用率卡住时不然会一直搜到时间上限）：
  // 每多搜一段看最好那张有没有进步（变可行，或利用率涨了至少 1 个百分点）。连续没进步就交出最好那张（stalled）
  if (options.untilTarget && !stop && !stalled) {
    // 还不可行时「进步」看罚分合计降没降（降 2% 以上），不看利用率——不可行的图越排越密没用；耐心 4 段
    const penOf = (L, q) => L.penalties.reduce((a, x) => a + (x.amount ?? 0), 0) + repriced(L, q, null);
    const spaceGain = 0.01;
    const patience = (L) => {
      if (!L.feasible) return options.untilTarget.patienceInfeasible ?? options.relay?.wait ?? 4;
      // 喷涂要留直带，重试后还差一个百分点以上时只多等一段。接近目标或还太细长的照旧。
      const far = calc.spray?.items?.length && !lanky(L) && L.space.space + spaceGain < effectiveTargetSpace;
      return options.untilTarget.patience ?? (far ? 1 : 3);
    };
    const state = (L, space = L.space, q = null) => ({ feasible: !!L.feasible, space: space.space, pen: penOf(L, q) });
    const better = (now, old) => (!now.feasible && !old.feasible ? now.pen <= old.pen * 0.98 - 1e-9 : (now.feasible && !old.feasible) || (now.feasible === old.feasible && now.space >= old.space + spaceGain));
    // 裁过的图起点高，原图还在一段段变好时它可能看着没动。裁的时候两张都看，哪张有进步都接着搜，不比不裁时早收手
    const uncut = () => (carving() ? ((L) => state(L, L.feasible ? originalSpace(L) : L.space))(choose(finished, true).layout) : null);
    let best = state(pick.layout, undefined, pick.push);
    let bestUncut = uncut();
    let still = 0;
    // maxSegments：整次规划最多搜几段（含第一段），按段数收手、和机器快慢无关（tools/exam 用；网页不传，按时间）
    for (let k = 1; !met(pick.layout) && stopAt - Date.now() > 2000 && rounds < segCap; k++) {
      if (still >= patience(pick.layout)) {
        stalled = true;
        break;
      }
      const next = untilSearch(k, aw, pick, still);
      aw = next.aw;
      const o = next.o;
      const pm = routeOptions.pileItems;
      const again = yield { kind: 'search', graph, options: o, ...beginOf(o.routeOptions, ctx(aw)) };
      lastSk = again.skeletons ?? null;
      const more = markPile(yield* finishSearch(again, o.routeOptions, ctx(aw), finished, { loop: 'until', k, still, patience }), pm);
      finished = dropPre([...finished, ...more, ...holdIf(again, more)]);
      yield* startNext({ loop: 'until', k, still, patience });
      pick = yield* settle(finished, pick);
      if (pick.layout.unattached) unattached++;
      relaxPile();
      pushUp(pick.layout);
      rounds++;
      options.onRound?.(roundInfo());
      if (!hopeLost(pick.layout) && handNow()) return handBack();
      if (hopeless(pick.layout)) {
        stalled = true;
        break;
      }
      const now = state(pick.layout, undefined, pick.push);
      const nowUncut = uncut();
      const up = better(now, best);
      const upUncut = nowUncut && better(nowUncut, bestUncut);
      if (up) best = now;
      if (upUncut) bestUncut = nowUncut;
      still = up || upUncut ? 0 : still + 1;
    }
  }
  // 按还剩几条交接时，接着搜的段用完（retries 用完、没进展停下、到时间或段数上限）最好那张还不可行，也交给主干内核：
  // 不把不可行的骨架当结果交出去。只因太细长不可行的不交（下面改回可行交图）
  if (handoffOn && !pick.layout.feasible && !(!pick.layout.unattached && lankyOnly(pick.layout)) && !hopeLost(pick.layout)) return handBack();
  if (pick.raw) {
    const done = yield* finish([pick.raw], ctx(aw));
    finished = [...finished.filter((x) => !x.raw), ...(done.length ? done : [holdOf(pick.raw)])];
    pick = yield* settle(finished);
  }
  // 不退回站列时搜到最后挑中的还是占位的：这时才退回站列，总得交出一张图
  if (noSide && pick.layout.unattached) {
    yield* sideSearch();
    pick = yield* settle(finished, pick);
  }
  // 前期线优先省材料。普通的空间利用率把地面传送带算作占用，少放带子反而可能吃亏。
  // 先保留原有选法，再从已收尾的可行方案中择优。只比交付总节数，避免先绕远再裁掉也得奖励。
  const savesBelts = (L, ref) => L.delivery && ref.delivery && L.feasible && !L.unattached && !lanky(L)
    && L.delivery.area <= ref.delivery.area && L.delivery.belts < ref.delivery.belts;
  // 喷涂、重走、供电、裁剪都定下来才接，跨线则等两块之间的带子也定下来（assembleCross）。
  // 另给一份布局，避免裁剪时存下的检查结果套到加了带的新图上。
  function deliver(p) {
    const L = p.layout;
    if (options.deferWarpers || !station?.slots?.sharedWarper || station.type !== 'ils' || !(L.stations?.length > 1)) return p;
    const out = finishWarpers(L, routeOptions, calc.zone);
    out.finalCost += out.area - L.area + out.belts - L.belts;
    out.space = L.space?.exBelt != null ? deliveredStats(out) : spaceStats(out);
    return { ...p, layout: out };
  }
  // 热启动一段。收尾后逐张交给 planMoreSteps，按交付合计选，不让首图的利用率目标挡掉更省的图。
  const more = function* (from, seed, ms, own, offer, caps = null) {
    const book = memo && { has: (k) => own.has(k) || memo.has(k), get: (k) => (own.has(k) ? own.get(k) : memo.get(k)), set: (k, v) => own.set(k, v) };
    const aw = ff && !from.layout.feasible ? routeOptions.areaWeight ?? 1 : MORE_AW;
    const ro = { ...routeOptions, areaWeight: aw, ...(from.sprayGapOff ? { sprayGapOff: from.sprayGapOff } : {}), ...caps };
    const limit = ms == null ? options.timeLimit ?? null : Math.min(options.timeLimit ?? Infinity, Math.max(2000, ms));
    const o = searchOpts(ro, limit, false);
    delete o.onSnapshot;
    delete o.snapshotMs;
    o.seed = seed;
    if (warmOf(from)) o.warm = warmOf(from);
    else if (carving() && routeOptions.core !== 'typeset' && from.blocks && from.rows?.length) {
      o.masterWarm = { rows: from.rows, blocks: from.blocks, pads: from.pads };
      delete o.masterWarms;
    }
    const again = yield { kind: 'search', graph, options: o, ...beginOf(ro, { ...ctx(aw), ...caps }, book) };
    const list = markPile(yield* finish(pool(again, ro), { ...ctx(aw), ...caps }, [], book), ro.pileItems);
    for (const c of list) {
      if (!c.layout.feasible || c.layout.unattached || lanky(c.layout)) continue;
      const layout = { ...c.layout };
      if (layout.addonNotes) layout.addonNotes = [...layout.addonNotes];
      const ready = yield* polish({ ...c, layout });
      // 共享翘曲器的带子接好再比，比的是交出去的样子
      for (const p of [ready, ...(carving() ? carveCandidates(ready, opt) : [])]) {
        const out = deliver(p);
        offer(out, met(out.layout));
      }
    }
  };
  const beforePolish = pick;
  if (!carving() || !pick.layout.feasible) {
    pick = yield* polish(pick);
    if (carving() && pick.layout.feasible) { // 只有细长扣分，收尾改回了可行
      const full = { ...pick.layout };
      if (!station) extendPorts(full);
      pick.layout.space = deliveredStats(full, pick.layout);
    }
  }
  if (pick.layout.delivery && pick.layout.feasible) {
    const ref = pick.layout;
    const cheaper = finished.filter(({ layout: L }) => savesBelts(L, ref) && (!met(ref) || met(L)));
    if (cheaper.length) {
      const best = cheaper.reduce((a, b) => b.layout.delivery.belts < a.layout.delivery.belts ? b : a);
      const alt = carving() ? (yield* crop(best)).best : yield* polish(best);
      if (savesBelts(alt.layout, ref) && (!met(ref) || met(alt.layout))) pick = alt;
    }
  }
  pick = deliver(pick);
  // 重走、裁剪和共享翘曲器可能改变交付图。再核一次，并与未换起点、未换列的可行图按相同收尾口径比较。
  if (upstream && tuned(pick) && pick.layout.feasible) {
    const originals = finished.filter((x) => !tuned(x) && x.layout.feasible);
    const ok = verified(pick.layout);
    if (originals.length) {
      const raw = yield* settle(originals);
      const base = deliver(carving() ? raw : yield* polish(raw));
      const full = (p) => station ? p.layout : deliveryLayout(p.layout, carving());
      if (!ok || !fits(full(pick), full(base))) pick = base;
    } else if (!ok) {
      // 重走前已经过两检。裁过时退回同一批中经过两检的原始候选；照样交付（共享翘曲器那条带要补上）。
      const safe = finished.filter((x) => x.layout.feasible && tuned(x));
      pick = deliver(safe.length ? choose(safe) : beforePolish);
    }
  }
  const rest = { ...result };
  delete rest.candidates; // 候选只在这里用，不往外带
  delete rest.skeletons;
  const out = { graph, ...rest, rows: pick.rows, pads: pick.pads, blocks: pick.blocks, streets: pick.streets, layout: pick.layout, station, stationFallback: fallback, levelRelaxed, pileRelaxed: pick.pileModel ?? null, ...(pileAuto && routeOptions.pileItems ? { pileFrom: routeOptions.pileItems } : {}), targetSpace: target, ...(effectiveTargetSpace !== target ? { effectiveTargetSpace } : {}), targetMet: met(pick.layout), stalled, searchRounds: rounds, ms: Date.now() - t, ...(noSide ? { unattachedSegments: unattached } : {}) };
  const spares = options.spares && pick.layout.feasible ? finished : null; // 没挑中的留着（planSpares）：产量不够时先从这里换
  // 接着搜（more）用不着的放掉：候选不再从这些里挑，最后一段搜索的结果（带着全部候选、骨架）也不要了
  finished = null;
  bySource = null;
  result = null;
  lastSk = null;
  // 没挑中的一张（spares）：rough 没重走、没裁的样子；ready 做成交出去的样子。候选只读，都在副本上做
  const copyOf = (c) => ({ ...c, layout: { ...c.layout, ...(c.layout.addonNotes ? { addonNotes: [...c.layout.addonNotes] } : null) } });
  const rough = (c) => deliver(polish({ ...copyOf(c), pre: null }).next().value); // 没有 pre 的不重走，只补说明
  const ready = function* (c) {
    return deliver(carving() ? (yield* crop(c)).best : yield* polish(copyOf(c)));
  };
  return withResume(out, { more, rough, ready, met, spares, lanky, k: 0, pick, rotated: false, ext: !station, gather: options.gather === true, calc });
}

/** 贴图边的站常只剩朝外的口。原框接不全才试多一行或一列（面积至多多 5%），守住宽长和高纬度 50 行分界。 */
function finishWarpers(L, { maxWidth, maxHeight, maxAspect }, zone) {
  const route = (dw, dh, left, bottom) => {
    const x = (L.origin?.x ?? 0) + left, y = (L.origin?.y ?? 0) + bottom;
    // 供电在左、下边加过地时也能在那一圈走。寻路网格从 0 起，交图仍用原来的坐标。
    const base = x || y ? translateLayout(structuredClone(L), x, y) : L;
    const width = L.width + dw, height = L.height + dh;
    const out = linkWarpers({ ...base, width, height, area: width * height, origin: { x: 0, y: 0 } });
    if (x || y) translateLayout(out, -x, -y);
    out.origin = { x, y };
    return out;
  };
  let best = route(0, 0, 0, 0);
  if (best.warperLinks.length === L.stations.length - 1 || !L.feasible) return best;
  const sides = [[1, 0], [0, 1]].sort(([a], [b]) => (a - b) * (L.height - L.width));
  for (const [dw, dh] of sides) {
    const w = L.width + dw, h = L.height + dh;
    if (w * h > L.area * 1.05 || (maxWidth && w > maxWidth) || (maxHeight && h > maxHeight)) continue;
    if (zone === 'high' && L.height <= 50 && h > 50) continue;
    if (maxAspect ? Math.max(w / h, h / w) > maxAspect : isLanky(w, h)) continue;
    for (const shift of [0, 1]) {
      const q = route(dw, dh, dw * shift, dh * shift);
      if (q.warperNotes.length < best.warperNotes.length ||
          (q.warperNotes.length === best.warperNotes.length && q.warperLinks.length > best.warperLinks.length)) best = q;
      if (best.warperLinks.length === L.stations.length - 1) return best;
    }
  }
  return best;
}

/**
 * 挑定的那张收尾（planFrame 最后、继续优化 more 挑出更好的那张时都走这里）：
 * 后处理重走只做挑中的那张（mode 'pick'）：挑完拿这张供电之前的那份布局、照它那份 ctx 接着做后半段（finishTail，中间加重走），
 * 哪一项都不比原来差才换上（plan/reroute.js 的 rerouteWorse）；差了就把相遇、叠格的代价加重再试一次（重走完相遇还多时先做相遇修补），
 * 再差就照第二次、但原料接线不换站口、段不掉头再试一次，再差就每截当场验收再试一次，还差就留原来那张（各次的参数见 tries）。
 * 每次是一个 reroute 请求：就地执行的驱动在这里当场算（只有一张，排在别的活后面等线程反而慢）；多线程驱动第一次有提前算好的就用（见 aheadOn）。
 * 用时记在 layout.rerouteGuard（ms 合计、tryMs 每次）。再记上集装机放宽的说明，只因太细长不可行的改回可行（见下面）
 */
function* polishPick(pick, { rrPick, tries, firstTry, station, lankyOnly }) {
  if (rrPick && pick?.pre && station?.place !== 'side') {
    const t0 = Date.now();
    const base = beltStats(pick.layout);
    const guard = { tried: 0, used: 0, why: [], ms: 0, tryMs: [] };
    for (const o of tries) {
      guard.tried++;
      const t1 = Date.now();
      const alt = yield guard.tried === 1 ? firstTry(pick) : { kind: 'reroute', id: null, layout: pick.pre.layout, ctx: { ...pick.srcCtx, reroute: o }, other: pick.pre.other };
      guard.tryMs.push(Date.now() - t1);
      if (!alt.reroute) {
        guard.why.push('没重走');
        break;
      }
      const why = rerouteWorse(pick.layout, base, alt, beltStats(alt));
      // 利用率不比：重走省下地面带子，利用率（地面带子也算占用）跟着降一点，刚到这一档的会掉下去。达没达标照换上的那张报
      if (!why.length) {
        guard.used = guard.tried;
        pick = { ...pick, layout: alt };
        break;
      }
      guard.why.push(why.join('，'));
    }
    guard.ms = Date.now() - t0;
    pick.layout.rerouteGuard = guard;
  }
  if (pick.pileModel != null) (pick.layout.addonNotes ||= []).push(pick.pileModel ? `产物带要的自动集装机放不下，改成一条带最多按 ${pick.pileModel} 台集装机排（超了拆带）` : '产物带要的自动集装机放不下，改成产物带不放集装机、一条带不超过单条带运力（超了拆带）');
  // 细长硬罚分只是搜索里的口味，图本身能造：交出去的那张只因它不可行时（占位的除外），改回可行、那条改成长宽比提示（aspect，不计代价），
  // 达标照旧按 met（细长的不达标）。只改交出去的这一份，finished 里的候选、后处理记录不动
  if (!pick.layout.feasible && !pick.layout.unattached && lankyOnly(pick.layout)) {
    const L = pick.layout;
    const off = L.penalties.reduce((a, x) => a + (x.kind === 'lanky' ? x.amount ?? 0 : 0), 0);
    pick = { ...pick, layout: { ...L, feasible: true, cost: L.cost - off, penalties: L.penalties.map((x) => (x.kind === 'lanky' ? { ...x, kind: 'aspect', amount: 0 } : x)) } };
  }
  return pick;
}

/** 集装分拣器叠层（route.js 的 sorterStackOf）进 ctx：1 层时不加这一项 */
function sorterStackCtx(ro) {
  const k = sorterStackOf(ro);
  return k > 1 ? { sorterStack: k } : {};
}
/**
 * 后处理重走（plan/reroute.js）的参数进 ctx：没开时、只做挑中的那张时（mode 'pick'，planFrame 最后自己做）不加这一项；
 * mode 'all' 时每个候选的后处理都重走（重走以后的代价参与挑选）
 */
function rerouteCtx(ro) {
  const r = rerouteOptions(ro);
  return r && r.mode === 'all' ? { reroute: r } : {};
}

/**
 * 就地执行一个请求。后处理记录里已有结果的候选（req.cached）不做。
 * 接物流站（edge）时 finishOne 把段两头直接裁在交来的布局上，这里先复制一份再交：搜索记下的初始解之后几段还会原样再交来，
 * 多线程驱动交给线程的本来就是结构化克隆，这样两种驱动交给后处理的候选才一样
 */
export function runRequest(req, counted = false) {
  // 引擎开成 Rust 时（engine.js）整段搜索、后处理交给 wasm（rust-engine.js），跑不了的照 JS。counted：在记工作量的账（计数器只有 JS 那份在数），后处理照 JS
  if (req.kind === 'search') return rustOptimize(req.graph, req.options) ?? optimize(req.graph, req.options);
  if (req.kind === 'early') return null; // 提前开下一段（startNext）只对多线程驱动有用
  if (req.kind === 'check') return req.run();
  if (req.kind === 'neighbors') return (counted ? undefined : rustTask(req, req.graph)) ?? carveGroup(req.graph, req);
  const inRust = (task) => (counted ? undefined : rustFinish(task));
  if (req.kind === 'reroute') return inRust(req) ?? rerouteTail(req);
  const own = (c) => (req.ctx.station?.place === 'edge' ? { ...c, layout: structuredClone(c.layout) } : c);
  req.posted?.(); // 后处理记录的键照交来的布局写，在动它们之前
  const one = (cand) => {
    const r = inRust({ kind: 'finish', cand, ctx: req.ctx });
    return r === undefined ? finishOne(own(cand), req.ctx) : r;
  };
  return req.cands.map((c, i) => (req.cached?.has(i) ? null : one(c)));
}

/**
 * 挑中那张的一次后处理重走（planFrame 最后的 reroute 请求，线程池里提前算的 reroute 活也是它）：从供电之前那份布局的复制接着做后半段。
 * 先复制：那份布局之后还要再试（之后几次），交来的活也可能没过结构化克隆
 */
export function rerouteTail({ layout, ctx, other }) {
  return finishTail(structuredClone(layout), ctx, other);
}

/**
 * 整次规划的工作量的账（routeOptions.workStats === true，默认关、调参用；计数器见 work.js，搜索每轮的见 place.js 的 newRoundWork）：驱动边执行请求边记。
 * 每段（一个搜索请求，连同它后面那几批后处理、挑完的重走）一份：
 *   core 'typeset'（大搜，排版内核）/ 'master'（小搜，主干内核）；rounds 各轮的账（按轮号）；search 各轮加起来；
 *   init 评估初始解那一步（逻辑上的：states 初始解几个、unique 去掉一模一样的、fresh 是 0 时上一段刚评估过同一份、warm 热启动评估几张、conclude 收尾评估几次）；
 *   finish 后处理：cands 交来几个候选、cached 其中几个用的后处理记录（不用做）、reroutes 挑完重走了几次；
 *   threads 各阶段（search 搜索连同评估初始解、finish 后处理、reroute 挑完重走）各线程计数器的差（work.js 的 WORK）合计。
 * total：大搜、小搜各轮的合计（typeset、master），init、finish、threads 合计。
 * 两种驱动的差别（只在 threads 里）：threads.search 的 route 是实际调用数，多线程驱动各线程各评估一遍初始解的一部分、各自评估热启动那张；
 * 多线程驱动接物流站又要供电时把接站拆成两份活（finishSplit），不预留那份接不上要再接时会重选一次塔位（power 多几次）；
 * 先派出去、最后没用上的活（提前重走、同时派的不预留那份）记在 wasted，到规划结束还没回来的数在 inflight。
 * 寻路的 astar0Pops、probe 跟线程以前做过什么有关（work.js 的 probeSpent），两种驱动、线程数不同时会不同
 */
function newLedger() {
  return { segments: [], cur: null, recs: [], wasted: zeroWork(), inflight: 0 };
}
const workOn = (options) => options.routeOptions?.workStats === true;
const PHASES = ['search', 'finish', 'reroute'];
/** 记一个请求（执行之前）：搜索请求开新的一段 */
function bookReq(book, req) {
  if (req.kind === 'search') {
    book.cur = { seg: book.segments.length + 1, core: req.options.routeOptions?.core === 'typeset' ? 'typeset' : 'master', search: null, rounds: [], init: null, finish: { cands: 0, cached: 0, reroutes: 0 }, threads: Object.fromEntries(PHASES.map((k) => [k, zeroWork()])) };
    book.segments.push(book.cur);
  } else if (req.kind === 'finish') {
    book.cur.finish.cands += req.cands.length;
    book.cur.finish.cached += req.cached?.size ?? 0;
  } else if (req.kind === 'reroute') book.cur.finish.reroutes++;
}
/** 请求的结果回来以后：搜索的把各轮的账收进来；main 是主线程在这个请求上干的活（workSince） */
function bookRes(book, req, res, main) {
  const g = book.cur;
  addCounts(g.threads[req.kind === 'search' ? 'search' : req.kind === 'reroute' ? 'reroute' : 'finish'], main);
  if (req.kind === 'search' && res?.workStats) {
    g.rounds = res.workStats.rounds;
    g.init = res.workStats.init;
    g.search = sumRounds(g.rounds);
  }
}
function sumRounds(rounds) {
  const t = {};
  for (const w of rounds) for (const k in w) if (k !== 's') t[k] = (t[k] ?? 0) + w[k];
  return t;
}
/** 收账：线程池里各份活的差按用没用上归到段里或 wasted，再合计 */
function closeLedger(book) {
  for (const rec of book.recs) {
    if (!rec.w) book.inflight++;
    else addCounts(rec.used ? rec.seg.threads[rec.phase] : book.wasted, rec.w);
  }
  const total = { typeset: {}, master: {}, init: {}, finish: {}, threads: Object.fromEntries(PHASES.map((k) => [k, zeroWork()])) };
  for (const g of book.segments) {
    addCounts(total[g.core], g.search ?? {});
    addCounts(total.init, g.init ?? {});
    addCounts(total.finish, g.finish);
    for (const k of PHASES) addCounts(total.threads[k], g.threads[k]);
  }
  return { segments: book.segments, total, wasted: book.wasted, inflight: book.inflight };
}
/**
 * 多线程驱动记账用的线程池：每份活带上 work（tasks.js 的 runTask 回 { r, w }），回来时把 w 记下。
 * 先派出去、不一定用的（提前重走的 reroute、带 twin 的不预留那份接站、带 spare 的提前开的搜索）先记成没用上，用上时驱动调 use；alias 给 .catch 包过的那份认同一个记录
 */
function countedPool(pool, book) {
  const recOf = new WeakMap();
  return {
    size: pool.size,
    run(task) {
      const rec = { seg: book.cur, phase: task.kind === 'finish' || task.kind === 'neighbors' ? 'finish' : task.kind === 'reroute' ? 'reroute' : 'search', used: !(task.kind === 'reroute' || task.twin || task.spare), spare: task.spare, w: null };
      book.recs.push(rec);
      const p = pool.run({ ...task, work: true }).then((x) => {
        rec.w = x.w;
        return x.r;
      });
      recOf.set(p, rec);
      return p;
    },
    ...(pool.drop ? {
      drop: (id) => pool.drop(id),
      promote(id) {
        for (const rec of book.recs) if (id === rec.spare) Object.assign(rec, { used: true, seg: book.cur });
        pool.promote(id);
      },
    } : null),
    alias(q, p) {
      const rec = recOf.get(p);
      if (rec) recOf.set(q, rec);
    },
    use(p) {
      const rec = recOf.get(p);
      if (rec) {
        rec.used = true;
        rec.seg = book.cur;
      }
    },
  };
}

/** 单线程规划 */
export function planLine(calc, options = {}) {
  return driveSync(planSteps(calc, options), options);
}
/** 单线程驱动：就地执行 gen 交来的请求（planSteps、planMoreSteps） */
function driveSync(gen, options) {
  const book = workOn(options) ? newLedger() : null;
  let r = gen.next();
  if (!book) {
    while (!r.done) r = gen.next(runRequest(r.value));
    return r.value;
  }
  while (!r.done) {
    const req = r.value;
    bookReq(book, req);
    const a = snapWork();
    const res = runRequest(req, true);
    bookRes(book, req, res, workSince(a));
    r = gen.next(res);
  }
  return keepResume(r.value, { ...r.value, workStats: closeLedger(book) });
}


// 搜索段的编号（planLineAsync 每段加一，整个线程连着数）：同一次生成里检查没过、换种子重排时再调一次 planLineAsync，编号也不重复，预览照样认出是新的一段
let segSerial = 0;
// 后处理候选的编号（planFrame 的 finish 每个候选加一，整个线程连着数）：提前重走按它认
let rrSerial = 0;

/**
 * 退火完就收尾（planFrame 的 beginOf）：一段搜索里每回来一轮，就把已经回来的几轮合并、排出眼下的前几名，没收尾过的先派出去。
 * 都带 spare（各有各的编号）：线程池先派退火，线程空了才轮到它们；名次掉出去、还没派的收回。
 * 接站要拆成两份的（twin，同 finishSplit）先派带预留的，接不上再派不预留的；领走时还没做完、照 finishSplit 又该两份同时派的，这时补派不预留的。
 * take 按键领走一份（代价、面积权重也要一样），end 把没人领的收回（已经在跑的让它跑完，没人等）
 */
function finishEarly(pool, twin, seen) {
  const runs = new Map(); // 键 → { cand, ctx, id, cost, aw, used, res }
  const bare = (x) => {
    if (!x.bare) {
      x.bare = pool.run({ kind: 'finish', cand: x.cand, ctx: { ...x.ctx, attachTry: 'bare' }, twin: true, ...(x.used ? null : { spare: x.id }) });
      x.bare.catch(() => {});
    }
    return x.bare;
  };
  const run = async (x) => {
    if (!twin(x.ctx)) return pool.run({ kind: 'finish', cand: x.cand, ctx: x.ctx, spare: x.id });
    const r = await pool.run({ kind: 'finish', cand: x.cand, ctx: { ...x.ctx, attachTry: 'reserve' }, spare: x.id });
    x.tried = true;
    seen.done++;
    if (!r?.attachRetry) return r;
    seen.retried++;
    const q = bare(x);
    if (x.used) pool.use?.(q); // 工作量的账（countedPool）：这份不预留的用上了
    return q;
  };
  return {
    look(top) {
      const keys = new Set(top.map((x) => x.key));
      for (const [key, x] of runs) if (!keys.has(key)) pool.drop(x.id); // 还没派的这时被拒，下面的 catch 把它划掉
      for (const { key, ...x } of top) {
        if (runs.has(key)) continue;
        x.id = ++earlySerial;
        runs.set(key, x);
        x.res = run(x);
        x.res.catch(() => runs.get(key) === x && runs.delete(key)); // 收回的、取消生成时停掉的没人等
      }
    },
    /** both：这一批照 finishSplit 是不是两份同时派 */
    take({ key, cost, aw }, both) {
      const x = runs.get(key);
      if (!x || !Object.is(x.cost, cost) || !Object.is(x.aw, aw)) return null;
      runs.delete(key); // 两个候选不共用一份结果
      x.used = true;
      pool.promote(x.id);
      if (both && !x.tried) bare(x);
      return x.res;
    },
    /** 有没有还没领走的 */
    any: () => runs.size > 0,
    end() {
      for (const x of runs.values()) pool.drop(x.id);
      runs.clear();
    },
  };
}

/**
 * 多线程驱动的一批后处理：每个候选一个小流程，拿到后处理结果后看要不要派提前重走（req.ahead，见 planFrame 的 finish、aheadOn）。
 * ahead：编号 → 提前算的第一次重走（Promise，出错的给 null，到时候当场算）。seen 不是 null 时接站拆成两份活（finishSplit，seen 是它的账）。
 * 只在这一批还有候选没做完时派（有空着的线程可以叠着算；最后一个做完时主线程马上就挑、接着搜或者重走，派了只会和下一段搜索抢线程），
 * 派的是「现在就挑」会挑中的那张、还没派过的。开批时只留开批时会挑中的那张的（别的被比下去了；以后又挑回来的到时候再派或当场算）
 */
async function finishBatch(req, pool, ahead, seen = null, begun = null) {
  const want = req.ahead?.want ?? null;
  const got = new Array(req.cands.length);
  let left = req.cands.length - (req.cached?.size ?? 0);
  const launch = (w) => {
    if (!w || left <= 0 || ahead.has(w.id)) return;
    const p = pool.run({ kind: 'reroute', layout: w.layout, ctx: w.ctx, other: w.other, lazy: true });
    const q = p.catch(() => null);
    pool.alias?.(q, p); // 工作量的账（countedPool）：用上时认得出是哪份活
    ahead.set(w.id, q);
  };
  // 每个候选拿到后处理结果的那份 Promise：接物流站又要供电时接站拆成两份活（finishSplit），别的一份。
  // 后处理记录里已有结果的候选（req.cached）不派。交给线程的是结构化克隆，主线程的候选布局不会被改
  // 搜索时就开始收尾的（finishEarly）领过来，候选的其余几项换成这一批里的那个；没领走的收回。
  // 领要对键；一份都没有就不用对，键留到活派出去以后再写（下面的 posted）
  const keys = begun?.any() ? req.keys?.() : null;
  const early = req.cands.map((cand, i) => {
    const res = keys && !req.cached?.has(i) ? begun.take(keys[i], !!seen && twinNow(seen, pool, req.cands.length)) : null;
    return res && res.then((r) => r && { ...cand, layout: r.layout, ...(r.pre ? { pre: r.pre } : {}) });
  });
  begun?.end();
  const todo = req.cands.map((_, i) => !req.cached?.has(i) && !early[i]);
  const rest = seen ? finishSplit(req, pool, seen, todo) : req.cands.map((cand, i) => (todo[i] ? finishOn(pool, { kind: 'finish', cand, ctx: req.ctx }) : null));
  const results = req.cands.map((_, i) => early[i] ?? rest[i]);
  // 开批时先问一次（排在这批后处理的活后面派）
  if (want) {
    const w = want(got);
    for (const id of [...ahead.keys()]) if (id !== w?.id) ahead.delete(id);
    launch(w);
  } else ahead.clear();
  req.posted?.(); // 都派出去了：后处理记录的键趁这时候写
  const one = async (i) => {
    if (req.cached?.has(i)) return null;
    const r = await results[i];
    got[i] = r;
    left--;
    if (want) launch(want(got));
    return r;
  };
  return Promise.all(req.cands.map((_, i) => one(i)));
}

/**
 * 多线程规划。pool：{ size, run(task) => Promise }，task 见 tasks.js（search / cands / finish / reroute）。
 * 搜索的 restarts 轮退火每轮一份活交给线程池（各轮互不相干，种子由轮号决定），合并时和单线程一样按轮号取 best；
 * 后处理每个候选一份，一批还没做完时把现在会挑中的那张的第一次重走也派出去（finishBatch），最后挑中它时直接用。
 * pool 为空或只有 1 个线程时退回单线程。
 */
export async function planLineAsync(calc, options = {}, pool0 = null) {
  if (!pool0 || pool0.size <= 1) return planLine(calc, options);
  return driveAsync(planSteps(calc, options), options, pool0, calc);
}
/** 多线程驱动（planLineAsync、planMoreAsync）：gen 交来的请求分给线程池，calc 给线程里的搜索活。options.halted：办每个请求之前问一次要不要停，停了返回 null */
async function driveAsync(gen, options, pool0, calc) {
  const book = workOn(options) ? newLedger() : null; // 工作量的账（见 newLedger）
  const pool = book ? countedPool(pool0, book) : pool0;
  let r = gen.next();
  let early = null; // 提前开的下一段搜索（startEarly）
  // 接站拆成两份活（finishSplit）；options.finishTwin === false 关掉（测试、核对用）。seen：这次规划里做完了几份带预留的、其中几份要重接（只影响快慢）
  const split = options.finishTwin !== false;
  const seen = { done: 0, retried: 0 };
  const ahead = new Map(); // 提前重走：候选编号 → Promise（见 finishBatch）
  const twin = (c) => split && c.station?.place === 'edge' && !!c.power; // 接站拆不拆成两份活
  const begun = pool.drop ? finishEarly(pool, twin, seen) : null; // 退火完就收尾的那几份
  while (!r.done) {
    if (options.halted && (await options.halted())) {
      r = { value: null };
      break;
    }
    const req = r.value;
    let res;
    let a = null;
    if (book) {
      bookReq(book, req);
      a = snapWork();
    }
    if (req.kind === 'search') {
      const e = early;
      early = null;
      begun?.end();
      const onPart = begun && req.begin ? (res) => begun.look(req.begin(res)) : null;
      if (e?.fits(req)) res = await e.use(onPart);
      else {
        e?.drop();
        res = await runSearch(req.graph, req.options, calc, pool, { onPart });
      }
    } else if (req.kind === 'early') {
      if (pool.drop) {
        if (!early?.fits(req)) {
          early?.drop();
          early = startEarly(req, calc, pool);
        }
        await early.sent; // 等各轮都派出去再回去：挑图、裁空缝时主线程收不了消息
      }
      res = null;
    } else if (req.kind === 'check') {
      // 一遍搜完了：提前开的都用不上，线程腾给查图
      early?.drop();
      early = null;
      begun?.end();
      res = await req.run();
    } else if (req.kind === 'neighbors') {
      // 只发骨架和后处理前的费用
      const { graph, ...task } = req;
      res = req.swaps && req.slide
        ? (await Promise.all([pool.run({ ...task, calc, slide: false }), pool.run({ ...task, calc, swaps: false })])).flat()
        : await pool.run({ ...task, calc });
    } else if (req.kind === 'reroute') {
      // 第一次重走（id）提前算过就等它，别的当场在主线程算；挑完就这一张，之前派的都用不上了
      const pre = req.id != null ? ahead.get(req.id) : undefined;
      if (req.ctx.carve) ahead.delete(req.id); // 保底图、实际评分冠军可能都要重走
      else ahead.clear();
      const got = pre && (await pre);
      if (got) pool.use?.(pre);
      res = got ? (got.text == null ? got : openLayout(got.text, req.layout)) : runRequest(req, !!book);
    } else {
      const batch = finishBatch(req, pool, ahead, twin(req.ctx) ? seen : null, begun);
      // 这批后处理的活派出去了，线程还有空：下一段搜什么算得出来就先开（planFrame 的 peekNext），排在正经的活后面
      if (req.next && pool.drop) {
        early?.drop();
        const guess = req.next();
        early = guess && startEarly(guess, calc, pool);
      }
      res = await batch;
    }
    if (book) bookRes(book, req, res, workSince(a));
    r = gen.next(res);
  }
  early?.drop();
  begun?.end();
  return book ? keepResume(r.value, { ...r.value, workStats: closeLedger(book) }) : r.value;
}

/** 两段搜索的参数一不一样看这个：都是普通对象和数；时间上限、回调不算（时间上限只管到点停，提前开的到的是同一个点） */
const searchKey = ({ timeLimit, ...o }) => JSON.stringify(o);
let earlySerial = 0;
/** 提前开一段搜索：活都带 spare（这一段的编号，线程池先派别的，没派出去的能按它收回）。use 等结果，drop 不要了 */
function startEarly({ graph, options }, calc, pool) {
  const key = searchKey(options);
  const spare = ++earlySerial;
  let state = 'early'; // 用上了（used）以后再派的就是正经的活；不要了（gone）就不再派
  const run = (task) => (state === 'gone' ? Promise.reject(new Error('不要了')) : pool.run(state === 'used' ? task : { ...task, spare }));
  const watch = { onPart: null };
  const sent = new Promise((done) => (watch.sent = done));
  const res = runSearch(graph, options, calc, { size: pool.size, run }, watch);
  res.catch(() => watch.sent()); // 收回的、取消生成时停掉的没人等
  return {
    sent,
    fits: (req) => req.graph === graph && searchKey(req.options) === key,
    use: (onPart) => {
      state = 'used';
      pool.promote(spare);
      watch.onPart = onPart;
      watch.look?.();
      return res;
    },
    drop: () => {
      state = 'gone';
      pool.drop(spare);
    },
  };
}

/** 一段搜索收尾几个候选（planFrame 的 pool）：合并以后的前几名 */
const finishCountOf = (options) => options.finishCount ?? 6;

let adopted = null; // 最近一份 adoptTop 的结果：同样的参数再搜一段时接着用（名次是 cachedRank 记着的同一个对象）
const canonOf = new WeakMap(); // 名次 → 单子里每个初始解头一个一模一样的是第几个（evalCands 第 0 片的 canon）
const ARCHIVE = 12; // 存档最多几种外形（place.js 的 candidateLimit 的默认值）
/**
 * 主线程按名次补上合并各轮要的初始解布局。place.js 的 adoptCands 把可行的全算一遍（几十上百个），这里只算收尾用得上的：
 * 从便宜的算起，凑够 top 种外形、下一个又更贵就停。存档一种外形只留最便宜的，合并进各轮的只会更便宜，后面那些排不进前 top 名。
 * 和前面某个一模一样的也不算：外形、代价都一样，进不了存档（除非头一个被挤出去了，那要外形比存档装得下的还多，这时照整份算）。
 * 单子和起始那张照旧由 place.js 出（precompute），它照名次建单子时顺手留下来（order.map），合并时原样交回去
 */
function adoptTop(graph, options, rank, top) {
  if (adopted?.rank === rank && adopted.graph === graph && adopted.top === top) return adopted;
  let cands = null;
  precompute(graph, { ...options, candRank: { ...rank, order: { map: (f) => (cands = rank.order.map(f)) } } });
  if (!cands) return null; // place.js 记着整份算好的
  const canon = canonOf.get(rank);
  const shapes = new Set();
  let last = Infinity;
  let skipped = false;
  for (const [j, c] of cands.entries()) {
    if (!c.feasible || (canon && canon[rank.order[j]] !== rank.order[j])) continue;
    if (shapes.size >= top && c.cost > last) {
      skipped = true;
      break;
    }
    c.L ??= layoutOf(graph, options, c.st);
    shapes.add(`${c.L.width}:${c.L.height}`);
    if (shapes.size === top) last = c.cost;
  }
  adopted = { graph, rank, top, cands, skipped };
  if (shapes.size > ARCHIVE) adoptRest(adopted, options);
  return adopted;
}
const layoutOf = (graph, { routeOptions = {} }, st) => route(graph, st.rows, routeOptions, st.pads, st.blocks, st.streets || []);
/**
 * 没算的可行初始解都补上，和 adoptCands 一样。和前面某个一模一样的（canonOf）用那个的布局：route() 只看行、块、空列、辅路，再算一遍也是同一张，
 * 布局只读，几个排法指着同一份没事；排法（st）照旧各用各的，队、行宽可能不一样
 */
function adoptRest(got, options) {
  const { cands, rank } = got;
  const canon = canonOf.get(rank);
  const done = new Map(); // 单子里头一个一模一样的是第几个 → 布局
  for (const [j, c] of cands.entries()) {
    if (!c.feasible) continue;
    const i = canon ? canon[rank.order[j]] : j;
    c.L ??= done.get(i) ?? layoutOf(got.graph, options, c.st);
    if (!done.has(i)) done.set(i, c.L);
  }
  got.skipped = false;
}
/** 合并各轮（mergeRounds），初始解用 adoptTop 备好的 */
function mergeAdopted(graph, options, parts, got) {
  if (!got) return mergeRounds(graph, options, parts);
  const opts = { ...options, candRank: { order: { map: () => got.cands } } };
  const res = mergeRounds(graph, opts, parts);
  // 代价并列时先进存档的排前面：没算的那些也占着位置，前几名里有并列的就补齐了再合并一遍
  const cost = res.candidates.slice(0, got.top + 1).map((c) => c.layout.cost);
  if (!got.skipped || cost.every((c, i) => i === 0 || c > cost[i - 1])) return res;
  adoptRest(got, options);
  return mergeRounds(graph, opts, parts);
}

/** 搜一段：各轮分给线程池，合并。watch.onPart：每回来一轮（最后一轮不算），把已经回来的几轮合并的结果交给它（finishEarly） */
async function runSearch(graph, options, calc, pool, watch = {}) {
  const seg = ++segSerial; // 这一段的编号：各份搜索的活带上，网页的实时预览按它变没变认段（web/src/worker.js 的 tracked）
  // 每轮一份活，线程池按先来先做分派：各轮用时差得不少（同样步数，布局大小不同），这样比按轮号预先分组更均匀。
  // 有时间上限而轮数多于线程时，每轮只给自己那份时间，排在后面的轮次也有时间跑。
  const n = options.restarts ?? 4;
  let opts = { ...options };
  delete opts.onSnapshot; // 函数不能结构化克隆；帮手线程按 opts.snapshotMs 自己装快照钩子
  if (opts.timeLimit && n > pool.size) opts.timeLimit = Math.max(500, (opts.timeLimit * pool.size) / n);
  // 分开评估初始解（routeOptions.splitCands，默认开，写 false / 0 关）：不然每个线程开轮前都把全部初始解评估一遍（排版内核两百来个，和一轮退火差不多久）。
  // 先切成线程数那么多片、各线程评估一片（place.js 的 evalCands），排好名次（rankCands）交给各轮，各轮只评估名次第一的那个；
  // 同样的参数再搜一段时直接用记下的名次（cachedRank）。结果和不分开一样
  let rank = null;
  if ((options.routeOptions?.splitCands ?? true) && !options.initial) {
    rank = cachedRank(graph, options);
    if (!rank) {
      const co = { routeOptions: opts.routeOptions };
      const parts = await Promise.all(Array.from({ length: pool.size }, (_, k) => pool.run({ kind: 'cands', calc, options: co, part: k, parts: pool.size, seg })));
      rank = rankCands(graph, options, parts);
      canonOf.set(rank, parts[0].canon);
    }
    // 名次只发前 n 名：第 s 轮只看第 0 名和第 s 名（place.js 的 runRound，s < n），几百名整份发过去，每份活都要照着抄一遍初始解。
    // 不到 n 名的原样发，轮数多过初始解时照旧认得出「用完了」。工作量的账（work.js）照旧发整份
    const lean = rank.order.length > n && n > 0 && !workOn(options);
    opts = { ...opts, candRank: lean ? { order: rank.order.slice(0, n), cost: rank.cost.slice(0, n), ok: rank.ok.slice(0, n) } : rank };
  }
  // pool.run 是同步往线程 postMessage 的，先把各轮的 Promise 建出来（工作线程随即开跑）、不 await，
  // 主线程趁各轮在跑把初始解算好（place.js 的 precompute；分开评估时按名次补上主线程要的布局，adoptTop；工作量的账要照整份记，adoptCands）
  const back = [];
  const top = finishCountOf(options);
  let got = null; // adoptTop 备好的初始解
  watch.look = () => {
    if (watch.onPart && back.length && back.length < n) watch.onPart(mergeAdopted(graph, options, back, got));
  };
  const pending = Promise.all(Array.from({ length: n }, (_, s) => pool.run({ kind: 'search', calc, options: opts, rounds: [s], seg, lazy: true }).then((part) => {
    back.push(...part);
    watch.look();
    return part;
  })));
  pending.catch(() => {}); // precompute 若抛错，pending 还在飞——先挂个 catch 免得变成 unhandledRejection（下面的 await 仍会把真正的错抛出来）
  if (rank && options.routeOptions?.workStats !== true && (options.candidateLimit ?? ARCHIVE) === ARCHIVE && top <= ARCHIVE) got = adoptTop(graph, options, rank, top);
  else if (rank) adoptCands(graph, options, rank);
  else precompute(graph, options); // 和 mergeRounds 用同一个 options：键一样，命中 memo
  watch.sent?.();
  const parts = (await pending).flat();
  return mergeAdopted(graph, options, parts, got);
}

/** 2300 格以上的图接站不换先后（rust/crates/plan/src/finish/mod.rs 的 TRY_AREA） */
const TRY_AREA = 2300;
/** 候选这么大就不拆：接上站多半超过 TRY_AREA（量过的八成五），后面几遍派出去是白做 */
const SPLIT_AREA = 2000;
/**
 * 派一个候选的后处理（task：{ kind: 'finish', cand, ctx, twin? }）。接站要换几种先后各做一遍的（ctx.attachTries），几遍互不相干，拆开派：
 * 头一遍照旧，后面几遍排在别的活后面、线程闲着才做。合起来和一个线程挨个做一字不差（finish_one）：头一遍要重接的、做出来太大的只要头一遍，
 * 别的照先后留最好的。候选比线程少，不拆时大家等最长的那个。
 * 返回结果的 Promise，drop() 是不要了、没派出去的收回
 */
function finishOn(pool, task) {
  const { cand, ctx } = task;
  if (!pool.drop || pool.size < 4 || !(ctx.attachTries > 0) || ctx.station?.place !== 'edge' || cand.layout.area >= SPLIT_AREA || engineMode() !== 'rust') {
    const p = pool.run({ ...task, lazy: true });
    const q = p.then((r) => (r?.text == null ? r : openFinish(r.text, cand)));
    pool.alias?.(q, p); // 工作量的账（countedPool）：用上时认得出是哪份活
    return Object.assign(q, { drop() {} });
  }
  const { attachTries, ...rest } = ctx;
  const spare = ++earlySerial;
  const drop = () => pool.drop(spare);
  const first = pool.run({ ...task, ctx: { ...rest, attachOnly: 0 } });
  const more = Array.from({ length: attachTries }, (_, i) => pool.run({ ...task, ctx: { ...rest, attachOnly: i + 1 }, twin: true, spare }));
  for (const p of more) p.catch(() => {}); // 收回的没人等
  const all = async () => {
    let best = await first;
    if (best?.text == null) return drop(), best; // 退回 JS 做的：只有这一遍
    if (best.retry) return drop(), { attachRetry: true };
    if ((best.area ?? cand.layout.area) >= TRY_AREA) drop();
    else {
      pool.promote(spare);
      for (const p of more) {
        const r = await p;
        if (r && (r.class < best.class || (r.class === best.class && r.cost < best.cost))) best = r;
      }
    }
    return openFinish(best.text, cand);
  };
  return Object.assign(all(), { drop });
}

/** 要重接的占做完的带预留那份的这么多以上才两份同时派（finishSplit）：重接少时同时派的不预留那份多半白算，还占着线程 */
const TWIN_SHARE = 1 / 3;
const twinNow = (seen, pool, n) => seen.retried > 0 && seen.retried >= seen.done * TWIN_SHARE && pool.size >= 2 * n;
/**
 * 接物流站（edge）又要供电的后处理，多线程时把 finishOne 里一先一后的两次接站拆成两份活（ctx.attachTry）：
 * 带预留那份接上了就用它；接不上（返回 { attachRetry: true }）就用不预留那份。两份从同一个候选（各自一份结构化克隆）出发，
 * 供电预选只读布局、attachStations 先复制再改，所以不预留那份和 finishOne 接不上以后再接的那次一字不差。
 * 这次规划里做完的带预留那份要重接的已经有 TWIN_SHARE 那么多（seen）、线程又够每个候选两份时，两份同时派（带预留的先派、先占线程），
 * 用不上的那份白算完扔掉、不等它；否则只派带预留的，要重接的再补派不预留的。补派、同时派的不预留那份带 twin（网页的进度不数它，web/src/worker.js 的 tracked）。
 * todo：哪几个要做。返回每个候选一个 Promise（finishBatch 等）
 */
function finishSplit(req, pool, seen, todo) {
  const n = todo.filter(Boolean).length;
  const reserveCtx = { ...req.ctx, attachTry: 'reserve' };
  const bareCtx = { ...req.ctx, attachTry: 'bare' };
  const bare = (cand) => finishOn(pool, { kind: 'finish', cand, ctx: bareCtx, twin: true });
  const first = req.cands.map((cand, i) => (todo[i] ? finishOn(pool, { kind: 'finish', cand, ctx: reserveCtx }) : null));
  const both = twinNow(seen, pool, n) ? req.cands.map((cand, i) => (todo[i] ? bare(cand) : null)) : null;
  // 用不上的那份没人等：先挂个 catch，免得线程池停掉（取消生成）时变成 unhandledRejection
  if (both) for (const p of both) p?.catch(() => {});
  return first.map(async (p, i) => {
    if (!p) return null;
    const r = await p;
    seen.done++;
    if (!r?.attachRetry) {
      both?.[i].drop();
      return r;
    }
    seen.retried++;
    const q = both ? both[i] : bare(req.cands[i]);
    pool.use?.(q); // 工作量的账（countedPool）：这份不预留的用上了
    return q;
  });
}
