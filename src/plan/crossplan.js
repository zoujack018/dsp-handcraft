// 跨线蓝图从头到尾出一张的编排（原来写在 tools/cross-line.mjs，挪进来给命令行和网页后台共用）：一条产线按网页「高纬度」的设置，
// 按图高分成线南、线北两块（crossline.js 的 splitByHeight），两块各排一次（线南封 50 行、线北封 25 行，物流站放进空地；先排线南，
// 线北让开线南留下的站，seamAvoid），块间物品接到两块中间南北过线（assembleMid）或西边主干（westPorts、assembleSeam），拼成跨 46.8° 的两区蓝图。
// 两区宽得不一样时按排出来的疏密换个分法再排（balanceCross），挑两区最齐、外框最小的那轮，最后查：按区的独立检查（线南按 800 格那条带、
// 线北按 600 格那条带；「连到别的区」是过线的带子本来就有的，不算），过线的带子从一块的段通到另一块的段（crossChains），
// 供电照游戏按球面查（crossPower），两区挨着线的那几行（crossSeam）。
//
// 排一块交给调用方（planBlock）：命令行用单线程的 planLine，网页用多线程的 planLineAsync；每块的 planLine 选项也由调用方拼（blockOptions），
// 这里只往上加跨线要的 routeOptions 和种子、步数、供电的东西向格宽、让开的站。打的字都交给 log（命令行传 console.log）。
// 一次调用的状态（每种分法排成什么样、是不是整条线改回走西边）都在这次调用的闭包里，两次调用互不影响。
import { memoBlocks, memoJoins } from './crossmemo.js';
import { calculateLine } from './calculate.js';
import { balanceCross, crossChoices, crossAspect, splitHalves, splitAny, beltsAcross, fitPair, westPorts, assembleSeam, assembleMid, seamAvoid, crossFrame, lackOf, LINE_468, SHORT_OK } from './crossline.js';
import { movePower } from './power.js';
import { sprayedItems } from '../model/layout.js';
import { emitBlueprint, labelCrossSpray } from '../emit/blueprint.js';
import { holds, reread, toStr } from '../vendor/codec/parser.js';
import { checkAreas, crossChains, crossFlow, crossPower, crossSeam, seamProbe, SEAM_KINDS } from '../emit/check.js';
import { OUT_LANES } from './layout/belts.js';
import { LANKY_RATIO, STATION_SIZE } from './layout/shared.js';
import { aimCross, crowdedWidth, goodRound } from './crossaim.js';
import { connectedAfterRetry } from './connected.js';
import { stationEstimate } from './typeset.js';
import { hardOf } from './frame-control.js';
import { lineZone, item, realItem } from '../gamedata.js';
import { CROSS_AIM_ROOM as AIM_ROOM, CROSS_BALANCE_ROUNDS, CROSS_DENSE as DENSE, CROSS_TOL, CROSS_SHAPE_ROUNDS, CROSS_MID_RETRIES } from './tuning.js';

/** 大图的骨架最宽比一圈窄这么多格：留给就地拉开、物流站，一圈首尾也不能碰上 */
/** 挑中的那张 L 和它的备选（more 一张张给，给完是 null）：第 i 张（0 是 L），用到才做成交得出去的样子，做过的记着 */
function altList(L, alt) {
  const list = [L];
  let k = 0;
  return async (i) => {
    for (let x; list.length <= i && (x = await alt(k)); k++) if (x.feasible) list.push(L.deferWarpers ? { ...x, deferWarpers: L.deferWarpers } : x);
    return list[i];
  };
}
/** 大图两块都排成了却拼不上，最多单独重排几次 */
const RELAYS = 2;
/** 两块一起排、一块不成，另一块半路停下 */
const HALTED = new Error('不用接着排');
const LAP = 30;
/** 拼不上时换备选的次序：[线南第几张, 线北第几张]，0 是挑中的那张 */
const SWAPS = [[0, 1], [1, 0], [1, 1], [0, 2], [2, 0], [2, 2]];

/** 46.8° 那条线两边的两条纬度带（线南 800 格、线北 600 格） */
const BANDS = { south: lineZone('south'), north: lineZone('north') };
/** 两块各台喷涂机喷多少（线南、线北） */
const sprayOf = ({ south, north }) => [south, north].map(sprayedItems);
const names = (ids) => ids.map((i) => item(i).name).join('、');
const sideName = (part) => (part === 'south' ? '线南' : '线北');

/** 已有可用图后的定宽补排。只要仍有进出物品必须接站，贴边或侧放都至少要给站体留足七行。 */
export function stationTooTall(block, options) {
  const { station, orient, frameStop, routeOptions } = options;
  const h = routeOptions?.maxHeight;
  if (frameStop !== true || orient !== 'h' || !station || !(h > 0 && h < STATION_SIZE)) return false;
  const needsPort = (id) => !routeOptions.westItems?.includes(realItem(id));
  return block.inputs.some(needsPort) || block.targets.some((t) => t.rate > 0 && needsPort(t.itemId));
}

/** 接缝检查一行话 */
export function seamLine(seam) {
  if (seam.ok) return '没有毛病';
  return Object.entries(seam.counts).filter(([, n]) => n).map(([k, n]) => `${SEAM_KINDS[k]} ${n} 处`).join('、');
}

/** 两区按实际占的那几行查（线南顶在线上、线北底在线上）：供电东西向最宽的格、两站最坏的位置都照这几行 */
function areaCheck(cross, bp) {
  const [as, an] = cross.blueprint.areas;
  const rowsOf = (z, n, top) => ({ ...z, bands: z.bands.map((b) => (top ? { ...b, lo: b.hi - n + 1 } : { ...b, hi: b.lo + n - 1 })) });
  return checkAreas(bp, [rowsOf(BANDS.south, as.size.y, true), rowsOf(BANDS.north, an.size.y, false)], { ...cross.warperCheck, ...(cross.sharedPower ? { sharedPower: true } : null) });
}

/**
 * 拼好的跨线图最后那串检查。cross：assembleSeam / assembleMid 拼出来的那张（带 blueprint、pairs、errors；read 是解开的那份，没有就现解），crossing：块间物品，seam：拼的时候查的接缝。
 * 返回 { areas: { errors（按区检查的错，不含「连到别的区」）, links（「连到别的区」那几条，过线的带子本来就有）, warnings },
 *   chains: { items: [{ itemId, want（应有几根）, got（通到另一块的段的那几根，crossChains 的项）, ok }], broken（不通的过线带子）, bad（不通的处数） },
 *   power（crossPower 的结果）, seam, trunk（主干有口没接，cross.errors）, ok（都过） }
 * onLikely：连通、供电、接缝都过、只剩按区检查时叫一声。前几样几毫秒，按区检查上百毫秒，多半也过，等它的时候可以先做别的。
 * 前几样已经有不过的，这张反正不用：areas 等有人看才查。
 */
export function checkCross(cross, crossing, seam, onLikely = null) {
  const bp = cross.read ?? reread(cross.blueprint);
  const all = crossChains(bp);
  const items = crossing.map((it) => {
    const want = cross.pairs.filter((p) => p.itemId === it).length;
    const got = all.filter((ch) => ch.ok && ch.items.includes(it));
    return { itemId: it, want, got, ok: want > 0 && got.length === want };
  });
  const broken = all.filter((x) => !x.ok);
  const bad = items.filter((x) => !x.ok).length + broken.length;
  const power = crossPower(bp, LINE_468);
  // 线边由对面供电的（crossline.js 的 droppedPower）各区不单独查供电，整张图还要连成一张网
  const split = !!cross.sharedPower && power.nets > 1;
  const faulty = bad || power.uncovered.length || split || cross.errors.length || !seam.ok;
  const other = { chains: { items, broken, bad }, power, seam, trunk: cross.errors };
  const look = (x, read) => {
    const c = areaCheck(x, read);
    const links = c.errors.filter((e) => /连到别的区/.test(e));
    return { errors: c.errors.filter((e) => !/连到别的区/.test(e)), links, warnings: c.warnings };
  };
  if (faulty) {
    const { read, ...x } = cross; // 解开的那份不留着，要看时再解
    let areas = null;
    return { get areas() { return (areas ??= look(x, reread(x.blueprint))); }, ...other, ok: false };
  }
  onLikely?.();
  const areas = look(cross, bp);
  return { areas, ...other, ok: !areas.errors.length };
}

/**
 * 过线带供不供得上：{ short 缺得最多的那根缺几成（差不到 1% 的算够，同 matchRates，是 0）,
 *   lack 不够的那几根，缺得多的在前：[{ itemId, need, cap（卡在一根带的运力时是它，不是的 null）, why }] }。
 * 几个口合成一根时可能超过一根带的运力。能贴、能产，只是产不够，所以不算没排成，挑的时候排在够的后面。千台的图几十毫秒
 */
function laneShort(bp) {
  const part = (l) => 1 - l.delivered / l.need;
  const lack = crossFlow(bp).lanes.filter((l) => l.why && part(l) > SHORT_OK).sort((a, b) => part(b) - part(a));
  return { short: lack.length ? part(lack[0]) : 0, lack: lack.map(({ itemId, need, delivered, limit, why }) => ({ itemId, need, can: delivered, cap: limit?.cap ?? null, why })) };
}

/** 线北的宽折成线南的格（两区挨着线那里线北一格是线南的 南 ÷ 北 格宽，crossFrame 按这个比宽） */
const southCells = (x) => +((x * LINE_468.south.cells) / LINE_468.north.cells).toFixed(1);
const size = (a) => (a ? `${a.x}×${a.y}` : '—');
const est = (a) => `${Math.round(a.x)}×${Math.round(a.y)}`;

/** balanceCross 排的各轮，一轮一行（name：哪一遍，中间过线 / 都走西边；只排了一遍时 null） */
export function reportRounds(tag, name, bal, log) {
  log(`${tag}${name ? ` ${name}` : ''} 各轮（停：${bal.why}）：`);
  for (const [i, r] of bal.rounds.entries()) {
    const res = r.result;
    const box = r.areas ? `线北折成线南的格宽 ${southCells(r.areas.north.x)}，外框 ${+r.width.toFixed(1)}×${r.areas.south.y + r.areas.north.y}（${Math.round(r.bbox)}），宽比 ${r.ratio.toFixed(2)}` : '没拼出来';
    const pre = r.predicted ? `；估的 ${est(r.predicted.south)}、${est(r.predicted.north)}，外框 ${Math.round(r.predicted.bbox)}` : '';
    log(`  第 ${i + 1} 轮 k=${r.k}${res.mid ? `（中间 ${res.mid.length} 种、西边 ${res.west.length} 种${Array.isArray(res.mode) ? `，只有 ${res.mode.length} 种口在段的端头` : ''}）` : res.mode === false ? '（中间接不上，都走西边）' : ''}${r.shape ? `（${Object.entries(r.shape).map(([p, s]) => `${p === 'south' ? '线南' : '线北'}给宽 ${s.width}${s.rows ? `、封 ${s.rows} 行` : ''}`).join('、')}）` : ''}：块间 ${r.crossing.length} 种，线南 ${size(r.areas?.south)}、线北 ${size(r.areas?.north)}（块 ${size(res.blocks.south && { x: res.blocks.south.width, y: res.blocks.south.height })}、${size(res.blocks.north && { x: res.blocks.north.width, y: res.blocks.north.height })}），${box}${res.why ? `，✗ ${res.why}` : ''}${pre}${r.chosen ? '  ← 用这轮' : ''}`);
  }
}

/** 挑中的那轮的汇报：两区、每对口、过线种数、按区检查、连通、供电、接缝（checks 是 checkCross 的结果） */
export function reportCross(cross, checks, log) {
  const [as, an] = cross.blueprint.areas;
  const wider = (a, c) => (a.size.x > c.x ? `，带子伸到块东边外面，区宽 ${a.size.x}` : '');
  log(`两区：线南 ${cross.content.south.x}×${as.size.y}（${BANDS.south.name}${wider(as, cross.content.south)}）、线北 ${cross.content.north.x}×${an.size.y}（${BANDS.north.name}，折成线南的格宽 ${southCells(cross.content.north.x)}${wider(an, cross.content.north)}），主干宽 线南 ${cross.T} 列、线北 ${cross.Tn} 列，${cross.pairs.length} 对口：`);
  for (const p of cross.pairs) {
    const how = p.mid ? `中间过线 线南第 ${p.c} 列 → 线北第 ${p.cn} 列（${p.z ? `高架第 ${p.z} 层` : '地面'}${p.direct?.[0] ? '，线南段头就在线上' : ''}${p.direct?.[1] ? '，线北段头就在线上' : ''}），新铺 ${p.belts} 节` : `西边主干：线南第 ${p.ys} 行 ↔ 线北第 ${p.yn} 行，过线 线南第 ${p.c} 列 → 线北第 ${p.cn} 列`;
    log(`  ${item(p.itemId).name} ${p.dir === 'N' ? '往北' : '往南'} ${+p.rate.toFixed(2)}/分：${how}`);
  }
  {
    const kinds = (f) => [...new Set(cross.pairs.filter(f).map((p) => p.itemId))].length;
    log(`过线：中间 ${kinds((p) => p.mid)} 种、西边 ${kinds((p) => !p.mid)} 种`);
  }
  if (as.size.y > BANDS.south.rows || an.size.y > BANDS.north.rows) log(`  ✗ 区太高：线南最多 ${BANDS.south.rows} 行、线北最多 ${BANDS.north.rows} 行`);

  const { errors, links, warnings } = checks.areas;
  log(`按区检查：${errors.length ? `${errors.length} 条错` : '没有错'}（过线的连接 ${links.length} 条：${links.join('；')}），提醒 ${warnings.length} 条`);
  for (const e of errors.slice(0, 20)) log(`  ✗ ${e}`);
  for (const w of warnings.slice(0, 8)) log(`  · ${w}`);

  for (const x of checks.chains.items) {
    log(`  ${x.ok ? '通' : '✗ 不通'}：${item(x.itemId).name} 过线的带子 ${x.got.length} 根通到另一块的段（应有 ${x.want} 根）${x.got.map((g) => `，${g.belts} 节、过线 ${g.crossings} 次`).join('')}`);
  }
  for (const ch of checks.chains.broken) log(`  ✗ 过线的带子（${names(ch.items) || '不知道是什么'}）：${ch.why}`);
  log(`连通检查：${checks.chains.bad ? `${checks.chains.bad} 处不通` : '都通'}`);

  const pw = checks.power;
  log(`供电（按球面）：设施 ${pw.nodes} 座、${pw.nets} 张网，用电 ${pw.consumers} 台，${pw.uncovered.length ? `${pw.uncovered.length} 台没覆盖` : '都覆盖'}`);
  for (const u of pw.uncovered.slice(0, 8)) log(`  ✗ ${item(u.itemId).name} ${u.index}（${u.area ? '线北' : '线南'} ${u.x},${u.y}）离最近的设施 ${u.node} ${u.m?.toFixed(2)} m，覆盖 ${u.cover} m`);

  const seam = checks.seam;
  log(`接缝（两区挨着线的那几行）：${seamLine(seam)}`);
  for (const p of seam.problems.slice(0, 8)) log(`  ✗ ${p.why}`);
}

/**
 * 出一张跨线蓝图。whole：整条线的计算器输入（targets、配方、外部供应……，按 latitude 'equator'、zone 'high'、zoneCap false 给，
 * 线南、线北两块各自按它们那条带排）。选项：
 * - planBlock(calc, options)：排一块，async，返回 planLine（plan/index.js）那样的结果，至少要 layout、graph、stationFallback。
 *   同一次调用中相同参数只排一次（宿主、线程池固定）。checkCancelled()：每次取块前检查取消，取消时抛错。
 *   onBlock(reused)：每次取块后报告实际排块（false）或命中缓存（true），包括重试。
 *   onRoundStart(n)：开始排第几轮（从 1 数，改回都走西边再排的那一遍重新数）。日志只给人看，别从字里认轮次。
 *   onRepeat()：定宽补排遇到重复的失败轮，最后一次取块的工作量仍要算，但不另列一轮。
 * - blockOptions(routeOptions, { part, split })：这块的 planLine 选项（routeOptions 是这里要加的那几项：maxHeight、rowWidth / maxWidth、pileRaw、westItems、
 *   westFree、seamEdge、seamCost、seamLegs、midStreets、streets，调用方并进自己的 routeOptions）；这里再加 seed、iterations（给了 iterations 时）、
 *   powerOptions.ew、avoidStations。
 * - log(line)：打一行（默认不打）。tag：日志里这条线叫什么（默认 name），name：蓝图标题的前缀，icons：蓝图图标（默认最终产物，同计算器认 targets 或 target）。
 * - belt、sorter：出图的传送带、分拣器（默认 3、2013）；seed（默认 1）；iterations：每块的搜索步数（0 照 blockOptions 给的，非 0 时只跑一遍 restarts 1）。
 * - mid（默认 true）：中间过线，false 都走西边主干；westItems（默认 true）：块间物品排的时候就不接站，false 照旧先接站、拼的时候再拆（对照用）；
 *   pileRaw（默认 true）：另一块送来的物品按产物带的运力排；seamEdge（默认 true）：中间过线的口引着排在靠线的通道；seamCost：引着排的那份代价（null 照排版内核的默认）。
 * - seamLegs：中间过线还有走西边的那轮留通到线边的高架再排一遍、两遍挑好的；seamStreets：留高架那遍开辅路；
 *   midStreets（默认 1，0 不留）：留高架那遍在块宽的 1/(N+1)… 处固定留 N 列空地；crossTop（默认 6）：中间过线最高过在第几层。
 * - rounds、tol、k（第一轮线北取前几组，null 照 splitByHeight）、shape：同 balanceCross。
 * - fitFirst（默认关）：每种分法第一次排就按先排的块给另一块定宽。没有能用的图时从头照原法排。
 * - aim（默认关，网页开）：先估每种分法、每个宽度排出来多大，从最好的排起（plan/crossaim.js），rounds、shape、fitFirst 不用；没有能用的图时从头照原法排。
 * - dense（默认不给）：大图（crossaim.js 的 crowded 判），值是一条产物带最多运多少。随便挑几组放线北、一块先探一段再定、有能用的就停；没排出来的，估着不宽（CROSS_DENSE.small）的不带 dense 再来一遍，宽的停。
 * - altsOf(plan)（默认不给）：大图两块都排成了却拼不上时，要这块的下一张备选（同一次排版里没挑中、也能用的）：返回 async () => layout，没有了给 null。
 * - stopConnected（默认开）：开着 aim 和 seamLegs 时，调整过段头以后已全从中间过线、检查都过、两块宽比在 tol 以内且不太细长，就不再留高架补排（connected.js）；false 照旧补排。
 * - onBlueprint(blueprint, big, { cross 拼好的, sprayed 两块各台喷涂机喷多少 })：big 是照大图做法排的。多半就交这张时先把建筑数据交出去（网页拿它先派试跑、叠带），比按区检查、出码早；没赶上的挑定以后交。只是猜，后面可能换一张再交。
 * - rowTight（默认关，网页开）：每行的纬度是定的，格子够宽的行把工厂排紧（gamedata.js 的 rowTight）。
 * - loadBlock({ k, part, mid, legs })：有存好的块就返回 { block: { layout, graph, stationFallback, avoid }, from（日志里写的来处）}，这块不重排；
 *   saveBlock({ k, part, mid, legs }, block)：排好一块（westPorts 之前）交出去存。都可以是 async，不给就不读不存。
 * 返回 { next（给了 altsOf 的大图才有：产量不够时调一次，换下一对拼得成的备选，返回同样的一份，没有了给 null）, long（挑中那轮太细长，同单区的 LANKY_RATIO）, ok（拼出来了、挑中那轮自己成了（两块都可行、两区不超过带的行数……，balanceCross 那轮的 ok）、最后那串检查都过）, code（命令行的退出码：0 都过、4 挑中那轮没成或有检查没过；没拼出来时第一轮的 code，2 有口接不到西边、3 西边主干排不开；只有一组分不开时 0）,
 *   why（没出图、挑中那轮没成时为什么，planOne 给的；只是最后那串检查没过时 null）, str（两区蓝图，没出图时 null；挑中那轮没成、检查没过时照样给，ok 是 false）, areas: { south, north: { x, y } }（两区的大小）, content（两块连主干的宽，assemble 的 content）,
 *   split（挑中的那种分法）, best（挑中的那轮，balanceCross 的 rounds 里那项）, cross（拼出来的那张）, checks（checkCross 的结果）,
 *   passes: [{ name（日志里的叫法）, way（'mid' 中间过线 / 'west' 都走西边，只排了一遍时 null）, balance（balanceCross 的结果）}] }
 */
export async function planCross(whole, opts) {
  // 回退时只共用排块、拼接的结果。分法、过线方式和挑轮各从头来。
  const { log = () => {} } = opts;
  const shared = { log, getBlock: memoBlocks(opts.planBlock, opts.dense ? opts.altsOf : null), join: memoJoins(log) };
  const trial = await planPasses(whole, opts, shared);
  if (!(opts.fitFirst || opts.aim) || trial.ok || trial.hopeless || !trial.passes.length) return trial;
  if (opts.dense) {
    // 真正的大图照原法不限宽，排出来一千多格，一圈放不下。小的还能照普通跨线图的做法再来一遍
    if (crowdedWidth(calculateLine(whole), opts.dense) >= DENSE.small) return trial;
    log('大图的做法没有出成图，照普通跨线图的做法从头排');
    for (const pass of trial.passes) if (pass.balance.best) pass.balance.best.chosen = false;
    const plain = await planCross(whole, { ...opts, dense: null, altsOf: null });
    return { ...plain, passes: [...trial.passes, ...plain.passes] };
  }
  // 连最后的独立检查没过也要退回。保留试排的工作量，只认原法挑中的那轮。
  log('先定宽没有出成图，照原法从头排');
  for (const pass of trial.passes) if (pass.balance.best) pass.balance.best.chosen = false;
  const original = await planPasses(whole, { ...opts, fitFirst: false, aim: false }, shared);
  return { ...original, passes: [...trial.passes, ...original.passes] };
}

async function planPasses(whole, opts, { log, getBlock, join }) {
  const {
    blockOptions, checkCancelled, onRoundStart, onBlock, name = '', tag = name, icons = (whole.targets?.length ? whole.targets : [{ target: whole.target }]).map((t) => item(t.target).id),
    belt = 3, sorter = 2013, seed = 1, iterations = 0,
    mid: midMode = true, westItems: westOn = true, pileRaw: pileOn = true, seamEdge: edgeOn = true, seamCost = null,
    seamLegs = false, seamStreets = false, midStreets = 1, crossTop = 6,
    rounds = CROSS_BALANCE_ROUNDS, tol = CROSS_TOL, k = null, shape = CROSS_SHAPE_ROUNDS, fitFirst = false, aim = false, dense = null, stopConnected = true, rowTight = false, loadBlock = null, saveBlock = null, onBlueprint = null,
  } = opts;
  let handed = null;
  /** 先交出去一张（onBlueprint），刚交过的不再交。增产剂的用量先写好，交出去的就是要出的那张 */
  const handOver = (split, cross, sprayed) => {
    if (split.crossing.length) labelCrossSpray(cross.blueprint.buildings, sprayed);
    if (cross.blueprint !== handed) onBlueprint?.(handed = cross.blueprint, !!dense, { cross, sprayed });
  };
  /** 一块的计算器输入：格子够宽的行排紧时（rowTight）带上它在线的哪一侧 */
  const inputOf = (split, part) => (rowTight ? { ...split[part].input, rowSide: part } : split[part].input);

  /** 线北取几组 → 那种分法没给宽度那轮最后用的排法（planBlocks 的 mid）：窄的那块给宽度再排时照它排，两次排出来的才比得上 */
  const modeOf = new Map();
  /** 线北取几组 → 那种分法没给宽度那轮留没留通到线边的高架（seamLegs 挑出来的），给宽度再排时照它 */
  const legsOf = new Map();
  /** 哪种分法的哪一块 → 集装机放不下时产物带退到了第几档（plan/tuning.js 的 PILE_LADDER）：同一块后面几轮从那一档起，不再从头撞一遍 */
  const pileOf = new Map();
  /** 中间过线排不齐时整条线改回都走西边再排一遍（两块一样长是第一优先），这时为 true */
  let forceWest = false;

  /**
   * 排一轮：中间过线（默认）先排两块再一起接（finishMid）。有口哪边都接不上（段头被围死了）时，中间接不上的那几种改回口放西沿、
   * 别的照旧口在段的端头，重排两块；还不行这一轮改回都走西边再排一次。给了宽度的（split.shape）从同一种分法没给宽度那轮的排法起。
   * 都走西边（mid false）：先排线南那块、块间物品改接到西边，线北那块让开线南留下的站（seamAvoid）再排、改接，拼两区，查接缝
   */
  async function planOne(split, round, inputs) {
    onRoundStart?.(round + 1);
    log(`第 ${round + 1} 轮 ${tag}（${name}）：${split.rates ? '两块各做各的，线北' : `线北取前 ${split.k} 组，`}占面积 ${split.share}，块间物品 ${split.crossing.length} 种：${names(split.crossing)}`);
    // 两块各做各的（splitHalves）：没有过线的物品，不用挑怎么过线
    if (!split.crossing.length) return { ...(await planBlocks(split, true, false, inputs)), mode: true, legs: false };
    if (!midMode || forceWest) return planBlocks(split, false, false, inputs);
    // 给了宽度的从同一种分法没给宽度那轮的排法起
    const memo = !!(split.shape || split.again) && modeOf.has(split.k);
    const mode0 = memo ? modeOf.get(split.k) : true;
    const legs0 = memo && (legsOf.get(split.k) ?? false);
    if (memo && (mode0 !== true || legs0)) log(`  照没给宽度那轮的排法：${mode0 === true ? '口都在段的端头' : mode0 ? `只有${names(mode0)}口在段的端头` : '都走西边'}${legs0 ? '，留通到线边的高架' : ''}`);
    const a = await tryMid(split, mode0, legs0, inputs);
    let pick = a;
    // 中间过线还有走西边的（或者整轮改回都走西边）：留通到线边的高架再排一遍，两遍挑好的（给了宽度的那几轮也这样）
    // 是否需要留高架只看中间的口有没有接好。接缝碰撞仍淘汰本轮，不能借此改成另一种走法，干扰后续的宽度二分。
    const c = a.checks;
    const connected = a.mode === true && !a.west?.length && c && !c.areas.errors.length && !c.chains.bad && !c.power.uncovered.length;
    // 调整过段头（mode 是数组）以后实际全从中间过线、检查都过、两块已排齐：不再留高架补排（connected.js，12/15 实验 A，默认开，stopConnected: false 关）
    const ready = stopConnected && aim && seamLegs && !legs0 && connectedAfterRetry(a, split.crossing, tol);
    if (ready) log('跨区物料已全部接通，两块已排齐，省去补排高架');
    if (seamLegs && !legs0 && !connected && !ready && !a.skipped && !(split.dense && a.ok)) {
      log('  中间过线还有走西边的：段头留通到线边的高架，再排一遍');
      const b = await tryMid(split, true, true, inputs);
      pick = betterMid(a, b, split) ? a : b;
      log(`  两遍挑${pick === a ? '第一遍（不留高架）' : '第二遍（留通到线边的高架）'}`);
    }
    if (!split.shape) {
      modeOf.set(split.k, pick.mode);
      legsOf.set(split.k, pick.legs);
    }
    return pick;
  }

  /** 一轮里两遍挑哪遍：a 比 b 好（或一样好）返回 true。拼成了的先、两块宽比在 tol 以内的先、走西边的种数少的先（外框大一成以上的不算），再挑外框小的 */
  function betterMid(a, b, split) {
    const poor = (r) => (r.ok ? lackOf(r) : Infinity); // 过线带供不够的排在够的后面
    if (poor(a) !== poor(b)) return poor(a) < poor(b);
    const frame = (r) => (r.areas?.south && r.areas?.north ? crossFrame(r.areas.south, r.areas.north, LINE_468) : null);
    const fa = frame(a);
    const fb = frame(b);
    if (!fa || !fb) return !!fa || !fb;
    const ia = fa.ratio <= tol;
    const ib = fb.ratio <= tol;
    if (ia !== ib) return ia;
    const west = (r) => (r.mode === false ? split.crossing.length : r.west?.length ?? split.crossing.length);
    if (west(a) !== west(b) && fb.bbox <= fa.bbox * 1.1 && fa.bbox <= fb.bbox * 1.1) return west(a) < west(b);
    return fa.bbox <= fb.bbox;
  }

  /** 中间过线排一轮（mode 同 planBlocks 的 mid，legs：留通到线边的高架）：中间接不上的几种攒起来改回口放西沿（最多再排 CROSS_MID_RETRIES 次），还不行都走西边 */
  async function tryMid(split, mode, legs, inputs) {
    const hard = new Set();
    for (let tries = 0; ; tries++) {
      const r = await planBlocks(split, mode, legs, inputs);
      if (r.code !== 2 || mode === false || split.dense) return { ...r, mode, legs }; // 大图只重排出毛病的那块（planBlocks）
      for (const it of r.west ?? []) hard.add(it);
      const free = split.crossing.filter((it) => !hard.has(it));
      if (tries < CROSS_MID_RETRIES && free.length && free.length < split.crossing.length && (mode === true || free.length < mode.length)) {
        log(`  中间过线有口哪边都接不上：${names([...hard])}改回口放西沿，别的照旧，重排两块`);
        mode = free;
        continue;
      }
      log('  中间过线有口哪边都接不上：这一轮改回块间物品都走西边，重排两块');
      mode = false;
    }
  }

  /** 排两块、接起来（mid：中间过线，true 是块间物品的口都留在段的端头，数组是只有这几种；false 都走西边主干。legs：留通到线边的高架） */
  async function planBlocks(split, mid, legs, inputs) {
    const blocks = {};
    const sources = {};
    const parts = mid ? sources : {};
    const alts = {}; // 同一次排版里没挑中、也能用的几张（altsOf）
    const feasible = () => sources.south.layout.feasible && sources.north.layout.feasible;
    let canJoin = !loadBlock && !saveBlock;
    const fit = fitFirst && !split.shape;
    /** 过线带供不够、正在多开口重排的那几种（laneShort）：接的那块原来当一根带能叠满、口开少了，这回按不叠的运力排 */
    const flat = new Set();
    let bar = 0; // 多开口以后口对不齐也照接：备选里比手里那张还缺的（short 高过它）不要
    function optionsFor(part, target, grow = 1) {
      const cap = Math.min(LINE_468[part].rows, target?.rows ?? Infinity);
      // 两块排成一样长：窄的那块给定宽度（balanceCross 的 shape）：排版内核的行宽收在它附近，宽不超过它的 1.1 倍
      const want = target?.width;
      const full = LINE_468[part].cells;
      const aimed = split.aim ? Math.round(split.aim[part] * grow) : undefined;
      const shaped = want > 0 ? { rowWidth: Math.max(4, want - 2), maxWidth: Math.ceil(want * 1.1) } : aimed > 0 ? { rowWidth: split.dense ? Math.min(aimed, full - LAP) : aimed, maxWidth: Math.min(split.dense ? full - 14 : Infinity, Math.ceil(aimed * AIM_ROOM) + 4) } : null;
      // 另一块用带子送来的物品按产物带的运力排、几个通道串成一条（routeOptions.pileRaw），两块的口数对得上
      const pileRaw = split[part].inputs.filter((it) => split.crossing.includes(it));
      const single = pileRaw.filter((it) => flat.has(it));
      // 块间物品排的时候就不接站（routeOptions.westItems），拼的时候 westPorts 从段头接到西边：不用替它们放站、再拆掉
      const westItems = westOn ? split.crossing : null;
      // 中间过线：口不往西沿拉，留在段的端头（routeOptions.westFree），排的时候引着放在靠线的那几条通道（routeOptions.seamEdge，seamEdge false 关）
      return blockOptions({ maxHeight: cap, ...shaped, ...(pileRaw.length && pileOn ? { pileRaw } : null), ...(single.length && pileOn ? { pileItems: single.map((it) => [it, 0]) } : null), ...(westItems ? { westItems } : null), ...(mid ? { westFree: mid, ...(!edgeOn ? null : { seamEdge: part === 'south' ? 'top' : 'bottom', ...(seamCost != null ? { seamCost } : null), ...(legs ? { seamLegs: true, ...(seamStreets ? { streets: true } : null), ...(midStreets > 0 ? { midStreets } : null) } : null) }) } : null) }, { part, split });
    }
    // 先看受限的那块，免得另一块白排。保留失败轮和给过的宽度，下一轮还能在它和可行宽度之间取中点。
    const prepared = {};
    if (split.shape && !loadBlock && !saveBlock) {
      for (const [part, target] of Object.entries(split.shape)) {
        if (!(target.rows < STATION_SIZE)) continue;
        const o = optionsFor(part, target);
        prepared[part] = o;
        if (stationTooTall(split[part], o)) {
          checkCancelled?.();
          const why = `${sideName(part)}限 ${o.routeOptions.maxHeight} 行，物流站至少需要 ${STATION_SIZE} 行`;
          log(`  跳过补排：${why}`);
          return { ok: false, blocks, tooShort: part, why };
        }
      }
    }
    /** 排这一块。duo：两块一起排的（placeBoth），问要不要停、探完了告诉一声；停了抛 HALTED */
    async function place(part, target, duo = null) {
      let scouted = 0; // 先探一段（split.scout）就不行的，那一段剩几处毛病
      const o = (flat.size ? null : prepared[part]) ?? optionsFor(part, target);
      const cap = o.routeOptions?.maxHeight ?? LINE_468[part].rows;
      // 站位和空货格照常排。站间翘曲器带要等跨区带都定下来，免得堵住过线的口。
      const deferWarpers = o.station?.type !== 'pls' && o.station?.slots?.sharedWarper;
      // 排紧又用电力感应塔的，排紧的行给塔留缝（calc.rowTower）
      const calc = calculateLine({ ...inputOf(split, part), ...(rowTight && o.power === 'tesla' ? { rowTower: true } : null) });
      const ew = { line: Math.round(LINE_468.lat / 0.36), side: part, cells: LINE_468[part].cells };
      const label = sideName(part);
      const pileKey = `${split.k}|${split.rates?.north ?? ''}|${part}`;
      let pileFrom = pileOf.get(pileKey);
      // 记住的退档会整份顶掉 pileItems（frame-options.js），多开口的那几种（flat）要并进去
      if (pileFrom && o.routeOptions?.pileItems) pileFrom = [...new Map([...pileFrom, ...o.routeOptions.pileItems])];
      let alt = null; // 这一块的第几张备选（memoBlocks）
      /** 排这一块（av：让开的站），打一行 */
      const run = async (av, note, scout = split.deep === part ? null : split.scout) => { // deep：上次就差在这一块，不先探了
        checkCancelled?.();
        const t = Date.now();
        const { plan: p, alt: more, reused, cacheable } = await getBlock(calc, { ...o, ...(pileFrom ? { pileFrom } : null), ...(deferWarpers ? { deferWarpers } : null), seed: seed + 100 * (split.seeds?.[part] ?? 0), powerOptions: { ...o.powerOptions, ew, ...(split.aim ? { seamClear: true } : null) }, ...(scout != null ? { scout } : null), ...(duo ? { halted: duo.halted(part) } : null), ...(iterations ? { iterations, restarts: 1 } : null), ...(av?.length ? { avoidStations: av } : null) });
        if (!p) throw HALTED;
        onBlock?.(reused);
        if (p.pileFrom) pileFrom = p.pileFrom;
        alt = more;
        if (!cacheable) canJoin = false; // 参数里有认不出的东西、记不了的块，拼接也不记
        const L = p.layout;
        scouted = p.scouted ?? 0;
        if (scouted) {
          log(`  ${label}：${split[part].machines} 台，${L.width}×${L.height}，头一段剩 ${scouted} 处，不接着排，${Date.now() - t} ms`);
          return p;
        }
        const pen = L.penalties.filter((x) => !['aspect', 'long', 'fill', 'seam'].includes(x.kind)).map((x) => x.kind);
        log(`  ${label}：${split[part].machines} 台，${L.width}×${L.height}（封 ${cap} 行），${L.feasible ? '可行' : `不可行（${[...new Set(pen)].join('、')}）`}，站 ${L.stations?.length ?? 0} 座${p.stationFallback ? '（空地放不下站，退回侧边放站）' : ''}${L.ports.some((q) => q.seam) ? `，通到线边的口 ${L.ports.filter((q) => q.seam).length} 个` : ''}${note(L)}${reused ? '，复用' : ''}，${Date.now() - t} ms`);
        return p;
      };
      // 线南先排时照旧让站。线北先排时还不知道线南有多高，两区站距由 assembleSeam 挪开、查接缝。
      const south = part === 'north' && parts.south;
      const avoid = south ? seamAvoid(mid ? { layout: westPorts(south.layout, []).layout, exits: [], margin: 0 } : south, LINE_468) : null;
      const key = { k: split.k, part, mid, legs, ...(split.aim ? { aim: split.aim[part] } : null), ...(rowTight ? { tight: true } : null), ...(flat.size ? { flat: [...flat] } : null) };
      const saved = loadBlock ? await loadBlock(key) : null;
      let p;
      if (saved) {
        p = saved.block;
        const same = JSON.stringify(p.avoid ?? null) === JSON.stringify(avoid?.length ? avoid : null);
        log(`  ${label}：读存好的块${saved.from ? ` ${saved.from}` : ''}，${p.layout.width}×${p.layout.height}，${p.layout.feasible ? '可行' : '不可行'}${same ? '' : '（存的时候让开的线南的站和这次的不一样）'}`);
      } else {
        p = await run(avoid, () => (avoid?.length ? `，让开线南的站（${avoid.length} 个点）` : ''));
        p.avoid = avoid?.length ? avoid : null;
        // 让开线南的站以后不可行、站退回侧边：不让再排一次，排成了用这次的，站离得太近靠拼的时候挪开（assembleSeam）
        // 大图：自己放不下的，只把这一块加宽再排，另一块留着（探了一段就不行的，加宽也一样不行）
        if (split.dense && !p.layout.feasible && !scouted && split.aim[part] <= LINE_468[part].cells * 0.9) {
          const wide = Math.min(DENSE.grow, (LINE_468[part].cells - 12) / split.aim[part]);
          Object.assign(o, optionsFor(part, target, wide));
          duo?.widened.add(part);
          log(`  ${label}放不下，只加宽这一块：${split.aim[part]} → ${Math.round(split.aim[part] * wide)}`);
          p = await run(avoid, () => '');
          p.avoid = avoid?.length ? avoid : null;
        }
        // 大图骨架自己都排不出来的，还没轮到放站，不让站也一样排不出来
        if (avoid?.length && (p.stationFallback || (!p.layout.feasible && (!split.dense || p.layout.unattached)) ) && !scouted) {
          const had = alt;
          const q = await run(null, (L) => `，不让线南的站再排一次，${L.feasible ? '用这次的' : '还用让开的那次'}`);
          if (q.layout.feasible) p = { ...q, avoid: p.avoid };
          else alt = had;
        }
        if (saveBlock) await saveBlock(key, { layout: p.layout, graph: p.graph, stationFallback: !!p.stationFallback, avoid: p.avoid });
      }
      const L = deferWarpers ? { ...p.layout, deferWarpers } : p.layout;
      // 定宽放不下或拼不成，松开后仍把失败的宽度交给 shapeOf。反向定宽时两块可能都试过。
      const previous = blocks[part]?.fit;
      blocks[part] = { width: L.width, height: L.height, ...(split.aim ? { feasible: !!L.feasible } : null), ...(scouted ? { scouted } : null) };
      if (fit && target) blocks[part].fit = target;
      else if (previous) blocks[part].fit = { ...previous, failed: true };
      sources[part] = { layout: L, graph: p.graph, powerOptions: { ...o.powerOptions, ew } };
      alts[part] = split.dense && alt && L.feasible ? altList(L, alt) : null;
      const keep = () => pileFrom && !flat.size && pileOf.set(pileKey, pileFrom);
      if (duo) duo.keep[part] = keep;
      else keep();
      if (mid) return L;
      const w = westPorts(L, split.crossing);
      for (const f of w.failed) log(`  ✗ ${label}改接到西边：${item(f.itemId).name}（${f.kind === 'in' ? '原料' : f.kind === 'out' ? '产物' : f.kind}，leg ${f.leg}）：${f.why}`);
      if (!w.layout) {
        delete parts[part];
        return L;
      }
      const W = w.layout;
      log(`  ${label}改接到西边：${w.exits.length} 个口（${w.exits.map((e) => `${item(e.itemId).name}${e.kind === 'in' ? '进' : '出'}@${e.y}${e.kept ? `（多留 ${e.kept} 节原来的站线）` : ''}`).join(' ')}），西边让出 ${w.margin} 列，去掉 ${w.removed} 座站，改后 ${W.width}×${W.height}`);
      const { blueprint, issues } = emitBlueprint(p.graph, W, { belt, sorter, stationPrefs: opts.stationPrefs, parts: opts.partsOf?.(W, p.graph), title: `${name}·${label}`, code: false });
      for (const m of issues) log(`  ! 出图：${m}`);
      parts[part] = { blueprint, exits: w.exits, layout: W, margin: w.margin };
      return L;
    }
    /**
     * 大图的两块互不相干（线北不让线南的站），一起排：一块排的时候总有闲着的线程。返回放不下的那块，都成了是 undefined。
     * 一块不成另一块就停。报哪块、后面几轮记得什么都不许看谁先排完：线南头一回探一段就不行的报线南，然后线北不成的报线北，再是线南；
     * 不成的那一轮只记报的那块，另一块排没排完碰运气，不记
     */
    async function placeBoth() {
      const state = { south: {}, north: {} };
      let broken = false; // 一块出错或者取消了，另一块也别跑了
      const over = () => broken || state.south.scouted || (state.south.passed && state.north.bad);
      const duo = {
        widened: new Set(), // 加宽再排过的
        keep: {}, // 块 → 记下集装机退到了第几档
        halted: (part) => {
          let asked = 0;
          return async () => {
            if (++asked > 1 || split.scout == null || split.deep === part) state[part].passed = true; // 头一段搜完又来问，就是探过了
            return !!over();
          };
        },
      };
      const run = async (part) => {
        try {
          const L = await place(part, undefined, duo);
          Object.assign(state[part], { passed: true, scouted: !!blocks[part].scouted && !duo.widened.has(part), [L.feasible ? 'good' : 'bad']: true });
        } catch (e) {
          if (e === HALTED) return;
          broken = true;
          throw e;
        }
      };
      const ends = await Promise.allSettled([run('north'), run('south')]); // 一块抛了错，等另一块也停下来再往外抛
      const thrown = ends.find((x) => x.status === 'rejected');
      if (thrown) throw thrown.reason;
      const { south, north } = state;
      const failed = south.scouted ? 'south' : north.bad ? 'north' : south.bad ? 'south' : undefined;
      for (const part of ['south', 'north']) if (!failed || part === failed) duo.keep[part]();
      return failed;
    }
    if (fit) await fitPair(split, mid, place, { tol });
    else if (split.dense) {
      const failed = await placeBoth();
      if (failed) return { ok: false, blocks: { [failed]: blocks[failed] }, code: 9, skipped: true, failed, left: hardOf(sources[failed].layout).length, ...(blocks[failed].scouted ? { scouted: blocks[failed].scouted } : null), why: `${sideName(failed)}自己就放不下` };
    } else for (const part of ['south', 'north']) await place(part, split.shape?.[part]);
    function combine() {
      const ok = feasible();
      const lean = flat.size ? { lean: true } : null; // 多开的几个口和送的对不齐也照接，比原来缺得少就行
      const power = { ...(split.aim ? { repower: repowerOf(sources), powerOf: (bp) => crossPower(bp, LINE_468) } : null), ...lean };
      const finish = () => mid ? finishMid(split, sources, ok, power, mid) : finishWest(split, parts, ok, power);
      if (!canJoin) inputs?.push(null);
      const result = canJoin ? join({ k: split.k, crossing: split.crossing, mid, legs, ok, belt, ...lean, sorter, name, icons, crossTop }, sources, finish, inputs) : finish();
      // 两块的排法可以相同，给过的宽度却不同。每轮的定宽记录不进拼接缓存。
      const sprayed = result.ok && sprayOf(sources);
      return { ...result, blocks, sprayed, ...(result.cross?.warperNotes?.length ? { warperNotes: result.cross.warperNotes } : null) };
    }
    /** 两边的口数差着、有一边多过三个的接不起来（crossline.js 的 assembleCross），不用拼：返回口多的那块和怎么回事 */
    function portsOff() {
      const count = (part, it, kind) => sources[part].layout.ports.filter((p) => realItem(p.itemId) === realItem(it) && p.kind === kind).length;
      for (const it of split.crossing) for (const [s, n] of [['out', 'in'], ['in', 'out']]) {
        const [a, b] = [count('south', it, s), count('north', it, n)];
        if (a !== b && Math.max(a, b) > OUT_LANES) return { ok: false, at: a > b ? 'south' : 'north', why: `${item(it).name}线南 ${a} 个口、线北 ${b} 个口，接不起来` };
      }
      return null;
    }
    /**
     * 每块手里还有几张能用的（altsOf）：两块都排成了却拼不上（口接不上、站贴得太近、过线带不通）的，换着拼，比整块重排快得多。
     * 看得出毛病在哪一块的（at）只换那一块，都不行时返回的那个也带着 at
     * 结果带着 next：接着往下换，下一对拼得成的（拼成了、试跑产量却不够的时候用），没有了给 null
     */
    async function combineAny() {
      const joined = () => {
        const off = mid && feasible() && portsOff();
        if (off) log(`  不用拼：${off.why}`);
        return off ? { ...off, blocks } : combine();
      };
      const first = joined();
      if (!mid || !feasible() || !(alts.south || alts.north)) return first;
      const own = { south: sources.south, north: sources.north };
      const use = (pair) => {
        for (const part of ['south', 'north']) {
          sources[part] = { ...own[part], layout: pair[part] };
          blocks[part] = { ...blocks[part], width: pair[part].width, height: pair[part].height };
        }
      };
      const left = [...SWAPS];
      const stuck = { south: new Set(), north: new Set() }; // 自己就有毛病的那几张
      const note = (r, at) => r.at && stuck[r.at].add(at[r.at]);
      note(first, { south: 0, north: 0 });
      const next = async () => {
        while (left.length) {
          checkCancelled?.();
          const [s, n] = left.shift();
          if (stuck.south.has(s) || stuck.north.has(n)) continue;
          const pair = { south: s ? await alts.south?.(s) : own.south.layout, north: n ? await alts.north?.(n) : own.north.layout };
          if (!pair.south || !pair.north) continue;
          use(pair);
          const r = joined();
          const less = r.ok && flat.size > 0 && r.short > bar;
          log(`  换备选拼（线南第 ${s + 1} 张 ${pair.south.width}×${pair.south.height}、线北第 ${n + 1} 张 ${pair.north.width}×${pair.north.height}）：${less ? '过线带缺得更多' : r.ok ? '成了' : r.why}`);
          if (less) continue;
          if (r.ok) return { ...r, blocks: { ...blocks }, next };
          note(r, { south: s, north: n });
        }
        return null;
      };
      if (first.ok) return { ...first, blocks: { ...blocks }, next };
      const other = await next();
      if (!other) use({ south: own.south.layout, north: own.north.layout });
      return other ?? first;
    }
    let result = await combineAny();
    // 大图拼不上的，换个种子只重排出毛病的那一块，另一块留着；看不出是哪块的重排线北：它小、排得快，这回也知道线南的站在哪、让得开
    for (let again = 0; split.dense && mid && !result.ok && feasible() && again < RELAYS; again++) {
      const bad = result.at ?? 'north';
      split.seeds = { south: 0, north: 0, ...split.seeds };
      split.seeds[bad] += 10;
      log(`  拼不上（${result.why}），只重排${sideName(bad)}`);
      const was = { source: sources[bad], block: blocks[bad], alts: alts[bad] };
      if ((await place(bad)).feasible) result = await combineAny();
      else [sources[bad], blocks[bad], alts[bad]] = [was.source, was.block, was.alts];
    }
    // 两块各自放得下，拼起来却没过（例如接缝相撞）。保留第一块，只松开定宽的那块，
    // 避免 nextSplit 把本来能用的分法丢掉。已经松开过的那块不再动。
    if (fit && result.areas && feasible() && (!result.ok || !result.seam.ok)) {
      const part = ['south', 'north'].find(p => blocks[p].fit && !blocks[p].fit.failed);
      if (part) {
        await place(part);
        result = combine();
      }
    }
    // 拼成了、过线带却供不够的：接货的那块多开口（flat）重排一次，另一块留着。没少缺一个百分点以上就还用原来那张
    const bad = result.ok && result.lack?.[0];
    const part = bad?.cap && bad.need <= OUT_LANES * bad.cap && ['south', 'north'].find((p) => split[p].inputs.includes(bad.itemId));
    if (part) {
      const was = [sources, blocks, alts].map((x) => [x, { ...x }]);
      for (const { itemId } of result.lack) if (split[part].inputs.includes(itemId)) flat.add(itemId);
      log(`  过线带供不够，${sideName(part)}多开口重排`);
      bar = result.short;
      const set = blocks[part].fit;
      const other = (await place(part, split.shape?.[part] ?? (set && !set.failed ? set : undefined))).feasible ? await combineAny() : null;
      if (other?.ok && other.short < result.short - SHORT_OK) {
        bar = other.short;
        return other;
      }
      flat.clear();
      for (const [x, old] of was) Object.assign(x, old);
    }
    return result;
  }

  /** 一块照布局 L 出图 */
  function emitPart(part, graph, L) {
    const { blueprint, issues } = emitBlueprint(graph, L, { belt, sorter, stationPrefs: opts.stationPrefs, parts: opts.partsOf?.(L, graph), title: `${name}·${sideName(part)}`, code: false });
    for (const m of issues) log(`  ! 出图（${sideName(part)}）：${m}`);
    return blueprint;
  }
  /** 拼起来以后两块的配电站撞上了：换一块的重放、重新出图（assembleSeam 的 repower） */
  const repowerOf = (sources) => (part, L, bad) => {
    const moved = movePower(L, sources[part].powerOptions, bad);
    return moved && { layout: moved, blueprint: emitPart(part, sources[part].graph, moved) };
  };

  function finishWest(split, parts, ok, power) {
    if (!parts.south || !parts.north) return { ok: false, why: '有口接不到西边', code: 2 };
    const cross = assembleSeam(parts.south, parts.north, (bp) => crossSeam(bp, LINE_468), { ...power, code: false, probe: seamProbe, belt, stationPrefs: opts.stationPrefs, line: LINE_468, title: `${name}·跨线`, desc: `跨 ${LINE_468.lat}° 分割线：线南、线北两块，块间物品走西边主干过线`, icons });
    return assess(split, cross, ok);
  }

  /** 两种走法在挑轮、比较留不留高架之前过同一套检查。比宽用内容，查能不能贴用含外伸带子的实际区宽。parts：全从中间过线的才给，两块的排法 */
  function assess(split, { read, ...cross }, feasible, parts = null) {
    for (const w of cross.warnings) log(`  ! ${w}`);
    for (const e of cross.errors) log(`  ✗ ${e}`);
    if (!cross.blueprint) return { ok: false, why: '西边主干排不开', code: 3 };
    const [as, an] = cross.blueprint.areas;
    const seam = cross.seam;
    const moved = cross.shift.map((d, i) => (d ? `${i ? '线北' : '线南'}多往东挪 ${d} 列` : '')).filter(Boolean).join('、');
    log(`  接缝：${moved ? `不挪时有毛病，${moved}后` : cross.repowered ? `配电站相碰，${sideName(cross.repowered)}的换了位置后` : cross.sharedPower ? `配电站相碰，撤掉 ${cross.sharedPower} 座由对面供电后` : ''}${seamLine(seam)}`);
    const result = { areas: cross.content, cross, seam };
    const tall = as.size.y > BANDS.south.rows || an.size.y > BANDS.north.rows;
    const wide = as.size.x > BANDS.south.cells || an.size.x > BANDS.north.cells;
    const why = !feasible ? '有一块不可行' : tall ? '区太高' : wide ? '区太宽' : cross.errors.length ? '主干有口没接' : null;
    if (why) return { ...result, ok: false, why };
    // 全从中间过线、两区够齐的，查过多半就交它（第一轮查过就停；后面几轮还要分数最低）：剩最后那项检查时先交出去
    const last = parts && aim && goodRound({ areas: cross.content, ...crossFrame(cross.content.south, cross.content.north, LINE_468) });
    const checks = checkCross({ ...cross, read }, split.crossing, seam, last ? () => handOver(split, cross, sprayOf(parts)) : null); // read 查完就不留了：各轮的结果要留到最后挑，复用拼接时还要整份复制
    if (seam.ok) for (const e of checks.areas.errors.slice(0, 3)) log(`  ✗ 按区检查：${e}`);
    const lanes = checks.ok ? laneShort(read ?? reread(cross.blueprint)) : { short: 0, lack: [] };
    for (const x of lanes.lack) log(`  ! ${x.why}`);
    const at = seam.ok && ['south', 'north'].find((part) => checks.areas.errors.length && checks.areas.errors.every((e) => e.startsWith(BANDS[part].name))); // 全是一块自己的毛病
    return { ...result, checks, ...(at ? { at } : null), short: lanes.short, lack: lanes.lack, ok: checks.ok, why: checks.ok ? null : !seam.ok ? '接缝有毛病' : checks.areas.errors.length ? '按区检查有错' : checks.chains.bad ? '过线带不通' : '供电不足' };
  }

  /** 中间过线：两块排好以后一起接（assembleMid），同 planOne 的返回，多带 mid、west（中间过线、走西边的物品） */
  function finishMid(split, parts, ok, power, mid) {
    const emit = (part, L) => emitPart(part, parts[part].graph, L);
    const r = assembleMid({ south: parts.south.layout, north: parts.north.layout }, split.crossing, (bp) => crossSeam(bp, LINE_468), { emit, ...power, code: false, probe: seamProbe, belt, stationPrefs: opts.stationPrefs, line: LINE_468, crossTop, title: `${name}·跨线`, desc: split.rates ? `跨 ${LINE_468.lat}° 分割线：线南、线北两块各做一部分产量，互不相连` : `跨 ${LINE_468.lat}° 分割线：线南、线北两块，块间物品在两块中间南北过线`, icons });
    for (const f of r.failed) log(`  ✗ ${r.part ? `${sideName(r.part)}改接到西边：` : ''}${f.itemId ? `${item(f.itemId).name}（${f.kind === 'in' ? '原料' : f.kind === 'out' ? '产物' : f.kind}，leg ${f.leg}）：` : ''}${f.why}`);
    log(`  中间过线 ${r.mid.length} 种${r.mid.length ? `（${names(r.mid)}）` : ''}、西边主干 ${r.west.length} 种${r.west.length ? `（${names(r.west)}）` : ''}，拼了 ${r.loops} 次`);
    if (!r.cross) return { ok: false, why: '有口接不到西边', code: 2, ...(r.at ? { at: r.at } : null), mid: r.mid, west: [...new Set([...r.west, ...r.boxed])] };
    for (const part of ['south', 'north']) {
      const P = r.parts[part];
      if (P.exits.length) log(`  ${sideName(part)}改接到西边：${P.exits.length} 个口（${P.exits.map((e) => `${item(e.itemId).name}${e.kind === 'in' ? '进' : '出'}@${e.y}${e.kept ? `（多留 ${e.kept} 节原来的站线）` : ''}`).join(' ')}），西边让出 ${P.margin} 列，去掉 ${P.removed} 座站，改后 ${P.layout.width}×${P.layout.height}`);
    }
    return { ...assess(split, r.cross, ok, mid === true && !r.west.length ? parts : null), mid: r.mid, west: r.west };
  }

  /** 先估后排用：这块大概要几座物流站（块间物品不接站） */
  const stationsOf = (split, part, graph) => {
    const { station, routeOptions } = blockOptions({ westItems: westOn ? split.crossing : null }, { part, split });
    return station ? stationEstimate(graph, { ...routeOptions, externalStack: station.stack, stationSlots: station.slots }) : 0;
  };

  const balOpts = { line: LINE_468, rounds, tol, k, shape, fitFirst, onRepeat: opts.onRepeat };
  /** 排几轮、挑一轮：先估后排（aim），或者原来的 balanceCross */
  const balance = async () => {
    if (!aim) return balanceCross(whole, planOne, balOpts);
    const { cands, splitOf } = crossChoices(whole, LINE_468);
    const pick = k == null ? cands : cands.filter((c) => c.k === k);
    // 指定了分法的、产线只有一种分法都留不住进出口的，不换成两块各做各的
    return pick.length ? aimCross(pick, splitOf, planOne, { line: LINE_468, inputOf, stationsOf, dense: dense ? { cap: dense, across: (split) => beltsAcross(whole, split, dense), more: k == null ? () => splitAny(whole, { cap: dense }) : null } : null, halves: k == null ? (f) => splitHalves(whole, f, LINE_468) : null, log }) : null;
  };
  let bal = await balance();
  if (bal && !bal.rounds.length) {
    log(`${tag}：估下来怎么分两块都放不进 46.8° 线两边的纬度带，不排`);
    return { ok: false, hopeless: true, code: 0, why: '产线太大，两块都放不进纬度带', str: null, passes: [] };
  }
  if (!bal) {
    log(`${tag}：没有能保留全部进出口的分法`);
    return { ok: false, code: 0, why: '没有能保留全部进出口的分法', str: null, passes: [] };
  }
  // 中间过线排不齐（宽比超过 tol）或没拼成：两块一样长是第一优先，整条线改回都走西边再排一遍（同 mid false），
  // 两遍挑：拼成了的先、齐的先（tol 以内算一样齐），一样齐时中间过线的先，再比外框。宽比按报出来的两位小数比（1.103 和 1.097 都是 1.10，一样齐）
  const balMid = bal;
  let balWest = null;
  const ratio2 = (x) => Math.round(x * 100) / 100;
  // 先估后排的（aim）排之前就挑了最齐的分法和宽度，只在没拼成时才走这一遍
  if (midMode && !dense && !bal.starved && bal.rounds.some((r) => r.crossing.length) && !(bal.best?.ok && (aim || ratio2(bal.best.ratio) <= tol))) {
    log(`${tag}：中间过线${bal.best ? `最齐的宽比 ${bal.best.ratio.toFixed(2)}` : '没拼成'}，整条线改回都走西边再排一遍，两遍挑齐的`);
    forceWest = true;
    balWest = await balance();
    const rank = (b) => (!b ? [3, 0, 0, 0] : [b.ok ? lackOf(b.result) / 1000 : b.areas ? 1 : 2, Math.max(ratio2(b.ratio), tol), b.result.mid?.length ? 0 : 1, b.bbox]);
    const less = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i]; return false; };
    if (less(rank(balWest.best), rank(bal.best))) {
      if (bal.best) bal.best.chosen = false;
      bal = balWest;
    } else if (balWest.best) balWest.best.chosen = false;
  }
  const passes = balWest ? [{ name: '中间过线', way: 'mid', balance: balMid }, { name: '都走西边', way: 'west', balance: balWest }] : [{ name: null, way: null, balance: bal }];
  for (const x of passes) reportRounds(tag, x.name, x.balance, log);
  if (!bal.best) {
    log('没有一轮拼出来，停');
    return { ok: false, code: bal.rounds[0].result.code ?? 2, why: '没有一轮拼出来', str: null, passes };
  }
  /** 一轮的结果做成交出去的样子：再查一遍、出码 */
  const deliver = (best) => {
    const { split, result: { cross } } = best;
    const checks = best.result.checks ?? checkCross(cross, split.crossing, best.result.seam);
    reportCross(cross, checks, log);
    // 没有一轮成了时 pickRound 照样挑一轮没成的（拼出来了但有一块不可行、区太高……）：这些 checkCross 不查，按这轮自己的 ok 算没出
    if (!best.ok) log(`✗ 挑中的这轮没成（${best.result.why ?? '有毛病'}），不出`);
    if (best.ok && checks.ok) handOver(split, cross, best.result.sprayed); // 前面没先交的，挑定了再交
    // 拼的时候查的是没压缩的那份（reread），只给交出去的这张出码。压完再解开，要和压之前逐字节一样
    const str = toStr(cross.blueprint);
    const intact = holds(str, cross.blueprint);
    if (!intact) log('✗ 蓝图码解开来和拼好的图不一样，不出');
    const ok = best.ok && checks.ok && intact;
    const { next } = best.result; // 产量不够时换下一对备选
    const [as, an] = cross.blueprint.areas;
    return { ok, long: crossAspect(best) > LANKY_RATIO, code: ok ? 0 : 4, why: best.ok ? null : best.result.why ?? null, str, areas: { south: { ...as.size }, north: { ...an.size } }, content: cross.content, split, best, cross, checks, passes, ...(next ? { next: async () => { const r = await next(); return r && deliver({ ...best, areas: r.areas, ...crossFrame(r.areas.south, r.areas.north, LINE_468), result: { ...best.result, warperNotes: undefined, ...r } }); } } : null) };
  };
  return deliver(bal.best);
}
