// 一次 planFrame 的收尾：一批候选做后处理（一样的只做一次）、换端、重走，做成交出去的样子。
import { FREE_ZONES, freeZone, item, latZone, lineZone } from '../gamedata.js';
import { deliveredStats } from '../metrics/delivered.js';
import { spaceStats } from '../metrics/space.js';
import { carvedDelivery, verifyOriginal } from './carve.js';
import { boxedExits } from './crossline.js';
import { deliveryLayout, extendPorts, finishWarpers } from './deliver.js';
import { canonical, hash128 } from './digest.js';
import { searchOther } from './finish-one.js';
import { verifiedLanes } from './lane-cuts.js';
import { SPRAY_FLIP } from './layout/belts.js';
import { crossedSprayInputs, softKind } from './layout/score.js';
import { westFreeItems } from './layout/shared.js';
import { mendBatch } from './mend.js';
import { beltStats, rerouteOptions, rerouteWorse } from './reroute.js';
import { DEFAULTS as ROUTE_DEFAULTS, route } from './route.js';
import { CROSS_MEND } from './tuning.js';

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

// 后处理候选的编号（planFrame 的 finish 每个候选加一，整个线程连着数）：提前重走按它认
let rrSerial = 0;

/** 搜索那张带着这几种罚分，接站、供电这些后处理就救不回来，一定还是不可行（planFrame 的 peekNext 只拿它猜，猜错只费时间） */
const DEAD = new Set(['tracks', 'slow', 'level']);
export const isDead = (L) => !L.feasible && L.penalties.some((x) => DEAD.has(x.kind) && x.amount > 0);

/** 后处理这一摊。frame：planFrame 共用的东西 */
export function frameFinish(frame) {
  const { calc, options, graph, station, routeOptions, pool, lankyOnly, carving, flipInputs, upstream, powerOptions, lanky, choose } = frame;

  // 后处理重走只做挑中的那张时（routeOptions.reroute 的 mode 'pick'，默认，见 polishPick）：每个候选的后处理多记一份供电之前的布局（finishOne 的 keepPre）
  // 和用的哪份 ctx，挑完拿它接着做后半段
  const rrPick = (() => {
    const r = rerouteOptions(routeOptions);
    return r && r.mode !== 'all' && !options.noGrounding ? r : null;
  })();
  // 挑完重走最多试四次（见 polishPick）：差了就把相遇、叠格的代价加重再试一次（重走完相遇还多时先做相遇修补），再差就照第二次、但原料接线不换站口、段不掉头再试一次，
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
  frame.bySource = new WeakMap();
  const cachedCrop = (raw) => {
    const src = sourceOf.get(raw.layout);
    if (!src || !frame.bySource) return null;
    const entry = frame.bySource.get(src);
    if (!entry || entry.raw.pileModel !== raw.pileModel || entry.raw.layout.finalCost !== raw.layout.finalCost ||
        entry.raw.pre?.other !== raw.pre?.other) return null;
    return entry;
  };
  const polish = (p) => polishPick(p, { rrPick, tries, firstTry, station, lankyOnly });
  // 换端、主干接力的复核和裁剪共用出图检查。
  const opt = carving() || flipInputs || upstream ? {
    graph, station, powerOptions, extendPorts, lanky, joined: routeOptions.westItems, rowSide: graph.rowSide,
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
      if (c.carve && frame.bySource) reused.forEach((entry, i) => {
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
  // 跨线的块：过线的段头被围死的就算不可行，不等两块都排完、拼的时候才发现（assembleMid 照旧再查一次）
  const seamItems = graph.rowSide ? [...(westFreeItems(routeOptions) ?? [])] : [];
  const openEnds = (x) => {
    const L = x.layout;
    const boxed = L.feasible ? boxedExits(L, seamItems, { side: graph.rowSide, crossTop: 6 }) : [];
    if (!boxed.length) return x;
    const more = boxed.map((id) => ({ kind: 'route', amount: ROUTE_DEFAULTS.penalty.route, msg: `${item(id).name} 的段头被围死，接不到分割线`, item: id }));
    const add = more.reduce((a, q) => a + q.amount, 0);
    return { ...x, layout: { ...L, feasible: false, cost: L.cost + add, finalCost: L.finalCost + add, penalties: [...L.penalties, ...more] } };
  };
  if (seamItems.length) frame.openEnds = openEnds;
  // at：这是哪一段（peekNext 用）
  const finishSearch = function* (res, ro, c, prev = [], at = null) {
    let list = yield* finishAll(res, ro, c, prev, at);
    if (!graph.rowSide || !routeOptions.maxHeight) return list;
    if (seamItems.length) list = list.map(openEnds);
    // 一张能用的都没有：只差零星几处的就地拉开几列再收尾，不行再照新的毛病拉
    for (let i = 0, now = list; i < CROSS_MEND.rounds && ![...prev, ...list].some((x) => x.layout.feasible); i++) {
      const next = mendBatch(graph, now, { ...ro, areaWeight: c.aw, maxWidth: c.maxWidth, maxHeight: c.maxHeight });
      if (!next.length) break;
      now = yield* finish(next, c, prev);
      if (seamItems.length) now = now.map(openEnds);
      list = [...list, ...now];
    }
    return list;
  };
  // 跨线的块搜的时候上限收得紧（CROSS_STRIP 的 south、north、wider），收尾的上限宽：只超出搜索那个上限的不算毛病，照常接站供电，收尾完再查
  const roomy = (x, { maxWidth, maxHeight }) => {
    const L = x.layout;
    const over = L.penalties.filter((q) => (q.kind === 'height' && L.height <= maxHeight) || (q.kind === 'width' && L.width <= maxWidth));
    if (!over.length) return x;
    const penalties = L.penalties.filter((q) => !over.includes(q));
    return { ...x, layout: { ...L, penalties, cost: L.cost - over.reduce((a, q) => a + q.amount, 0), feasible: !penalties.some((q) => !softKind(q.kind)) } };
  };
  const finishAll = function* (res, ro, c, prev, at) {
    const cands = graph.rowSide && routeOptions.maxHeight ? pool(res, ro).map((x) => roomy(x, c)) : pool(res, ro);
    if (options.relay && cands.length && cands.every((x) => isDead(x.layout))) return cands.map(asIs);
    const list = yield* finish(cands, c, prev, finishMemo, at && (() => frame.peekNext(cands, at)));
    if (ro.sprayGapOff) for (const x of list) x.sprayGapOff = ro.sprayGapOff; // 从它换序、接着优化时照同样的走法
    if (!upstream) return list;
    if (!list.some(tuned)) return list;
    const base = [...prev, ...list.filter((x) => !tuned(x))].filter((x) => x.layout.feasible);
    const ref = base.length ? choose(base).layout : null;
    return list.filter((x) => !tuned(x) || !x.layout.feasible || ((!ref || fits(x.layout, ref)) && verified(x.layout)));
  };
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

  return { memo, beginOf, settled, sourceOf, cachedCrop, polish, opt, finish, dropPre, tuned, fits, verified, finishSearch, deliver };
}
