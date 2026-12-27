// 一张候选的后处理：接站、落带、加喷涂和集装、供电，再加挑完重走的后半段。
import { powerCells, SPRAY_LEVELS } from '../gamedata.js';
import { deliveredStats } from '../metrics/delivered.js';
import { spaceStats } from '../metrics/space.js';
import { chainTiles } from '../model/layout.js';
import { addAddons, needsStacking } from './addons.js';
import { extendPorts } from './deliver.js';
import { groundRoutes } from './ground.js';
import { addPower, fitPlacement, placePower, STUB_KEEP } from './power.js';
import { rerouteBelts, rerouteOptions } from './reroute.js';
import { DEFAULTS as ROUTE_DEFAULTS, looseRows, sorterStackOf } from './route.js';
import { attachStations, clearStubs, cropToContent, storeWarpers } from './stations.js';
import { ATTACH_KEEP, ROOM_TRIES } from './tuning-live.js';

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
 *        attachTries（接边缘站时：面积小于 TRY_AREA 的图，接站另换几种先后各做一遍、留最终代价最小的，ATTACH_TRIES。也只有 Rust 版做；route 选项同名，写 0 只接一遍；跨线的块不做）,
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

/** 搜索代价里除了面积和带数以外的部分（finishOne 的 other）：L 是后处理之前的候选布局，aw 是这一段的面积权重 */
export function searchOther(L, aw) {
  return L.cost - (L.area + (L.powerPlan?.extraArea ?? 0)) * aw - L.belts;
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
 * 挑中那张的一次后处理重走（planFrame 最后的 reroute 请求，线程池里提前算的 reroute 活也是它）：从供电之前那份布局的复制接着做后半段。
 * 先复制：那份布局之后还要再试（之后几次），交来的活也可能没过结构化克隆
 */
export function rerouteTail({ layout, ctx, other }) {
  return finishTail(structuredClone(layout), ctx, other);
}

/** 集装分拣器叠层（route.js 的 sorterStackOf）进 ctx：1 层时不加这一项 */
export function sorterStackCtx(ro) {
  const k = sorterStackOf(ro);
  return k > 1 ? { sorterStack: k } : {};
}

/**
 * 后处理重走（plan/reroute.js）的参数进 ctx：没开时、只做挑中的那张时（mode 'pick'，planFrame 最后自己做）不加这一项；
 * mode 'all' 时每个候选的后处理都重走（重走以后的代价参与挑选）
 */
export function rerouteCtx(ro) {
  const r = rerouteOptions(ro);
  return r && r.mode === 'all' ? { reroute: r } : {};
}
