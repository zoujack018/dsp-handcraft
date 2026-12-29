// 叠带：一块的蓝图串进，叠好的蓝图串出。
//
// 平铺的图里一格只走一条带。叠带让两条带走同一格：一条在地面，一条在半层高（用户 2026/12/24 在游戏里贴过，game-rules 第 97 条），
// 通道就能窄下来，图跟着变矮、变窄。工厂、配方、站、每条带连着谁都不变，只改位置和带子怎么走。
//
// 两步：先攒几十份「底子」（配电站和工厂横着怎么放），按估出来的最小面积排队；再从最有希望的开始一份份走线（search.js），
// 走通一份就拿它当新的上限，后面估得不够小的跳过。每份成品都过独立检查和 sameLine。
import {
  FOLD_REFUSALS as REFUSALS, FOLD_GATHER_TIME as GATHER_TIME, FOLD_GATHER_LEAST as GATHER_LEAST,
  FOLD_AFTER as AFTER, FOLD_SMALL as SMALL, FOLD_FULL as FULL, FOLD_QUICK as QUICK, FOLD_AGAIN_SEED as AGAIN_SEED,
  FOLD_SPARE as SPARE, FOLD_HOLE_SPARE as HOLE_SPARE, FOLD_SEED, FOLD_WORK, FOLD_ROUNDS, FOLD_WORK_MIN,
  FOLD_WORK_MAX, FOLD_WORK_AREA,
} from '../tuning-live.js';
import { checkBlueprint } from '../../emit/check.js';
import { freeZone } from '../../gamedata.js';
import { fromStr, openBlueprint } from '../../vendor/codec/parser.js';
import { gatherFolded } from '../gather.js';
import { engineMode } from '../rust-engine.js';
import { Meter, WORK_UNIT, isBelt, random } from './common.js';
import { endFold, startFold, wasmTrapped } from './fast.js';
import { foldFaults, sameLine, untriedMachines } from './guard.js';
import { parse } from './parse.js';
import { bare, openHoles } from './power.js';
import { align, shifted } from './rows.js';
import { SLIM, Trial, aside, leastHeight, unstick, widthOf } from './search.js';
import { floatRange, floaters } from './vertical.js';
import { foldWhole } from './whole.js';
import { write } from './write.js';

export { foldFaults, overArm, sameLine, untriedMachines, UNTRIED } from './guard.js';

/**
 * str 一块的蓝图（没叠过的；蓝图码，或者 parser.js 的 pack 给的）。work 是走线用的活的上限（1 够大多数块用；做底子另算），seed 换一套随机。同样的输入，什么时候叠、在哪叠，结果都一样。
 * zone 按哪一档纬度排的；band：只贴在这一条带里（gamedata.js 的 crossBands）。maxAspect：长边最多是短边的几倍；until：到这时（performance.now）就停，交手上最好的；last：一张都没走通的拖到这时才停（大图走得慢，多等一会儿多半就通了），不给就是 until；cap：面积比这小才要；check：独立检查另加的选项。
 * quick：几张备选一起叠时用，一张上少下点功夫（QUICK）。
 * turns：再试试把带子段换到工厂的另一侧（只有 Rust 有，rust/crates/fold/src/flip.rs）：图能更小一点，多花三四成时间。
 * trim：走通了再把带子打磨短（只有 Rust 有，trial.rs 的 trim），摆法不动。
 * still：不叠小，占地照原图、只把带子打磨短，最多一张（自动开 trim）。
 * ground：带子只走地面，配 still 用（没解锁抬升的存档）。
 * roll：true 时穿过喷涂机这些的图多给一个 again（换着走法的起点，roll.js）；{ from 那个 again, seed, work 几份活 } 就是不重新叠，从它起换着走法再走，最多一张，没更省的算没成。bend：挑哪张省时一个弯抵几格（都只有 Rust 有，trial.rs 的 roll）。
 * sprayed：照原图里的顺序，每台喷涂机一分钟喷几件（sprayedItems）。
 * accept(蓝图串, 宽, 高, 解开的蓝图, { saved 打磨让带子、分拣器少盖了几格地面, same 占地照原图的 }) 是调用方自己的关（试跑……）：不行就回一句原因，那张不要，接着走别的底子。
 * 回 { ok: true, str, w, h, work 用了几份活, all 一路走通的几张（越来越小，最后一张就是 str；bp 是解开的蓝图） } 或 { ok: false, why, work }
 */
export function fold(str, { work = FOLD_WORK, seed = FOLD_SEED, zone = 'equator', band = undefined, rounds = FOLD_ROUNDS, maxAspect = null, accept = null, until = Infinity, last = until, cap = Infinity, check = null, watch = null, quick = false, turns = false, trim = false, still = false, ground = false, workOnly = false, roll = false, bend = 0, doors = null, sprayed } = {}) {
  still ||= ground; // 只走地面的只做照原大小打磨那种，只有 Rust 有
  trim ||= still;
  const meter = new Meter();
  // Rust 整件叠带能换边，JS 后备不能。指定 Rust 的对照不能把两种工作混在同一批里。
  const strict = workOnly && engineMode() === 'rust';
  startFold(meter, strict);
  let least; // 估得最小的底子有多大：叠带最多省到这
  const end = (r) => {
    endFold(strict);
    return { ...r, work: +(meter.used / WORK_UNIT).toFixed(3), least };
  };
  let before;
  let P;
  try {
    before = openBlueprint(str);
    P = parse(before, meter, zone, band, doors);
    P.sprayed = sprayed;
  } catch (e) {
    return end({ ok: false, why: `读不懂这张蓝图（${e.message}）` });
  }
  if (P.bad) return end({ ok: false, why: P.bad });
  if (ground && before.buildings.some((b) => isBelt(b.itemId) && b.localOffset[0].z > 0)) return end({ ok: false, why: '只走地面，图里却有架着的带子' });
  if (watch) P.watch = chainInto(P, watch);
  const budget = WORK_UNIT * work * Math.min(FOLD_WORK_MAX, Math.max(FOLD_WORK_MIN, (P.W * P.H) / FOLD_WORK_AREA));
  try {
    const now = performance.now();
    const due = Math.max(until, Math.min(last, now + GATHER_LEAST));
    // 固定工作量实验里 until 只作保险，不能再切出一段时间限制做底子。
    if (due < Infinity) meter.due = workOnly ? due : now + (due - now) * GATHER_TIME;
    const how = { before, seed, budget, rounds, ratio: maxAspect ?? Infinity, accept, until, last, cap, top: Math.min(P.W * P.H, cap), check, ground, pains: quick ? QUICK : FULL };
    const rust = foldWhole(P, { ...how, gather: meter.due, walk: FULL.walk, turns, trim, still, roll: roll.from ? { ...roll, work: roll.work * WORK_UNIT } : roll, bend, refusals: REFUSALS }, (r, last) => finish(r, how, last)); // 做不了是 null：下面的照旧做
    if (!rust && doors) return end({ ok: false, why: '只有 Rust 能叠跨线的图' });
    if (!rust && strict) throw Error('Rust 拒接整件叠带，工作量实验中止');
    if (!rust && still) return end({ ok: false, why: '只有 Rust 能打磨' });
    if (!rust && roll.from) return end({ ok: false, why: '只有 Rust 能换着走法' });
    const drafts = rust ? null : gather(P, seed, budget);
    meter.due = last;
    least = rust ? rust.least : drafts[0]?.least;
    const { all, why } = rust ?? routeDrafts(P, drafts, how);
    return end(all.length ? { ok: true, ...all.at(-1), all } : { ok: false, why });
  } catch (e) {
    if (workOnly) { endFold(); throw e; } // 固定工作量实验不允许暗中换引擎。清掉异常标志，避免影响下一题
    if (wasmTrapped()) return fold(...arguments); // wasm 里崩了：从头再叠一遍，那一遍照 JS 做
    return end({ ok: false, why: `叠带出错：${e.message}` }); // 叠不成照旧用原图，别让整张大图跟着停
  }
}

/** 哪条带把 item 送进站：只有一条才算 */
function chainInto(P, item) {
  const into = P.chains.flatMap(({ parts }, i) => {
    const end = parts.at(-1);
    const { slots, storage } = (end.st != null && end.dir === 'in' && P.stationB[end.st].parameters) || {};
    return storage?.[slots?.[end.slot]?.storageIdx - 1]?.itemId === item ? [i] : [];
  });
  return into.length === 1 ? into[0] : null;
}

/**
 * 叠一块，过全部的关：门（foldFaults）不过就换个种子再叠一次，再不过算没叠成；然后独立检查、核对是同一条线。只差试跑，那要引擎，归后台。
 * key 是按哪一档纬度排的，zone 是独立检查按哪个纬度区查，missing 是哪几座站本来就没有翘曲器（checkBlueprint 的 missingWarpers）；band、turns 同 fold，band 给了就照它查。回 { ok, str, w, h, work, again 换过种子没有, untried 没贴过却接了半层带的机型 } 或 { ok: false, why, work, again }
 */
export function foldChecked(str, { seed = FOLD_SEED, work = FOLD_WORK, key = 'equator', band = undefined, zone = band ?? freeZone(key), missing = undefined, gate = {}, turns = false, trim = false, sprayed } = {}) {
  const check = missing?.length ? { missingWarpers: missing } : {};
  let r = fold(str, { work, seed, zone: key, band, check, turns, trim, sprayed });
  let used = r.work;
  let again = 0;
  const no = (why) => ({ ok: false, why, work: used, again });
  if (!r.ok) return no(r.why);
  const fault = foldFaults(fromStr(r.str), gate);
  if (fault) {
    again = 1;
    r = fold(str, { work, seed: seed + AGAIN_SEED, zone: key, band, check, turns, trim, sprayed });
    used += r.work;
    const still = r.ok ? foldFaults(fromStr(r.str), gate) : fault;
    if (still) return no(`门：${still}`);
  }
  const { errors } = checkBlueprint(r.str, { zone, ...check });
  if (errors.length) return no(`叠完检查 ${errors.length} 处 ${errors[0].slice(0, 40)}`);
  const after = fromStr(r.str);
  const differs = sameLine(fromStr(str.trim()), after);
  if (differs) return no(`叠完核对：${differs}`);
  return { ok: true, str: r.str, w: r.w, h: r.h, work: used, again, untried: untriedMachines(after) };
}

/** 带子要穿过机器的（喷涂机、集装机、分流器）：难走，多给点活 */
const coatedOf = (P) => P.groups.length + P.pilers.length + P.fans.length > 0;

/** 一份底子：P 模型，keep 哪几座配电站留着，base 怎么来的、apart 站往外让了没有（同一类连着不成就先试别的类），least 估的最小面积；还没对齐的带 real()，换成真的几份 */
function gather(P0, seed, budget) {
  const { meter } = P0;
  let drafts = [];
  const seen = new Set();
  const add = (P, base, keep, fix) => {
    const key = P.rows.map((r) => r.machines.map((m) => m.cx).join()).join('|') + P.nodes.map((n, i) => (keep[i] ? `${n.x},${n.y}` : '')).join(' ');
    if (seen.has(key)) return;
    if (!fix) seen.add(key);
    const { height, stuck } = leastHeight(P);
    const put = (Q, apart, h) => drafts.push({ P: Q, keep, base, apart, least: widthOf(Q) * h });
    const Q = stuck && P.stations.length ? unstick(P) : null; // 站往外让开的
    const away = Q && { least: widthOf(Q) * leastHeight(Q).height };
    if (fix) {
      // 还没对齐的，先按估的占个位置，轮到它了再对齐，换成真的几份
      const real = () => {
        const R = fix();
        drafts = [];
        if (R) add(R, base, keep);
        return drafts;
      };
      drafts.push({ P, keep, base, apart: '', least: Math.min(widthOf(P) * height, away?.least ?? Infinity), real });
      return;
    }
    put(P, '', height);
    if (P.groups.some((g) => g.station != null)) put(aside(P, 2), '喷', height);
    if (away?.least < widthOf(P) * height) drafts.push({ P: Q, keep, base, apart: '站', ...away });
  };

  // 原来的配电站：都留着、只留行里的（走完线再补）。都不留的（重放）只有喷涂的图用得上，别的很少走得成，成了也小不了多少
  const keeps = [
    ['原位', P0.nodes.map(() => true)],
    ['行里', P0.nodes.map((n) => n.row != null)],
    ...(coatedOf(P0) ? [['重放', P0.nodes.map(() => false)]] : []),
  ].filter(([, keep], i, all) => !all.slice(0, i).some(([, k]) => k.join() === keep.join()));
  for (const [base, keep] of keeps) {
    const blocked = blockedBy(P0, keep);
    for (const spare of SPARE) {
      if (meter.used > budget * 0.35) break;
      if (spare < 0) {
        add({ ...P0, hmin: P0.heights0 }, base, keep);
        continue;
      }
      const fit = align(P0, spare, blocked);
      if (fit) add({ ...shifted(P0, fit.sh, 0, null, P0.W + spare), hmin: fit.hmin }, base, keep);
    }
  }
  // 感应塔全撤掉，行里给它们留的缝合上（走完线再在空地上补）
  if (P0.env.power && !P0.env.power.r) {
    const B = bare(P0);
    for (const spare of SPARE) {
      if (spare < 0) continue;
      const fit = align(B, spare);
      if (fit) add({ ...shifted(B, fit.sh, 0, null, B.W + spare), hmin: fit.hmin }, '合缝', []);
    }
  }
  if (!P0.env.power?.r) return byLeast(drafts);
  // 配电站全撤掉，在行里重新开洞
  const start = meter.used;
  let tried = 0;
  const holes = new Set();
  for (const spare of HOLE_SPARE) {
    if (meter.late || spare > Math.max(6, P0.W * 0.14) || meter.used - start > budget * 0.3 || tried > 3) break;
    let got = 0;
    for (const stationShift of new Set([0, spare]))
      for (const { P, fix } of openHoles(P0, spare, { seed, stationShift, seen: holes })) {
        got++;
        add(P, '开洞', P.nodes.map(() => true), fix);
      }
    if (got || tried) tried++; // 从开成第一批起，再多试三批
  }
  return byLeast(drafts);
}
/** 同一份底子，站整条让开有段的通道；让不开、把高度撑住了的，再来一份站往外挪几列的 */
function giveWay(d) {
  const P = { ...d.P, clear: true };
  const { height, stuck } = leastHeight(P);
  const out = [{ ...d, P, least: widthOf(P) * height }];
  if (stuck && !d.apart) {
    const Q = unstick(P);
    if (Q) out.push({ ...d, P: Q, apart: '站', least: widthOf(Q) * leastHeight(Q).height });
  }
  return out;
}
/** 一样小的先试原来的配电站都留着的：不用补电，最容易走通 */
const byLeast = (drafts) => drafts.sort((a, b) => a.least - b.least || (b.base === '原位') - (a.base === '原位') || a.P.nodes.length - b.P.nodes.length);

/** 漂着的配电站在通道里占着哪：最上面那条通道贴着顶，别的贴着底 */
function blockedBy(P, keep) {
  const floating = floaters(P, keep);
  return (c, h) => {
    const out = [];
    for (const i of floating.get(c) ?? []) {
      const range = floatRange(P, c, h, i);
      if (!range) return [{ x0: -1e9, x1: 1e9, y0: 0, y1: 1e9 }];
      const { x } = P.nodes[i];
      const { r } = P.env.power;
      const y = c === P.rows.length ? range.hi : range.lo;
      out.push({ x0: x - r, x1: x + r, y0: y - r, y1: y + r });
    }
    return out;
  };
}

/**
 * 走线：哪份底子现在至少的面积最小就先走哪份，走一回不通，把它加高一点、放回去排队。走通一份就拿它当新的上限。
 * 返回 { all: 走通的几张 { str, w, h }，越来越小, why 一张都没有时为什么 }
 */
function routeDrafts(P0, every, how) {
  const { seed, budget, rounds, ratio, accept, until, top, pains } = how;
  const { meter } = P0; // 几时停在 meter.due 上：走通一张以前是 last，以后是 until
  const coated = coatedOf(P0);
  const share = budget * (coated ? 0.22 : 0.12); // 一份底子最多用多少活
  const failed = new Map(); // 哪一类不成过几次
  const kinds = (d) => [d.base, `让${d.apart}`];
  const rank = (d) => d.size * (1 + 0.03 * kinds(d).reduce((x, k) => x + (failed.get(k) ?? 0), 0));
  const queued = (list) => list.map((d) => ({ ...d, size: d.least }));
  const found = [];
  let area = top; // 比这小才要
  const worth = (d) => (d.trial ? d.size : d.least * (1 - SLIM / d.P.W)) < area * pains.near; // 没细看过的往窄了估
  const none = every.length ? '叠完不会更小' : '分拣器错不开';
  let why = '';
  let broken = null; // 走通了却没过检查的，头一个的毛病
  let drafts = queued(every);
  const late = () => meter.late;
  let round = 0;
  let n = 0; // 走过几份
  let turned = 0;
  let cleared = false;
  const small = Math.min(4, Math.max(1, SMALL / (P0.W * P0.H))); // 小图走一回便宜，多给几倍
  const most = meter.used + budget * Math.min(FULL.walk, pains.walk * small * (coated ? 2 : 1)); // 做底子用掉的不算：做得省了，走线别跟着多磨
  let since = 0; // 上一张走通时用了多少活
  while (meter.used <= most && !late()) {
    if (found.length && meter.used - since > budget * AFTER) break;
    if (!drafts.length && !found.length && !cleared && P0.stations.length) {
      // 一张都没走通：站不伸进有段的通道，再走一遍（长长的单排常是这样才行）
      cleared = true;
      drafts = queued(byLeast(every.filter((d) => !d.real).flatMap(giveWay).filter(worth)));
      failed.clear();
    }
    if (!drafts.length) {
      // 走完一遍活还没用完：估得比现在小的那几份换一套随机再走
      if (++round >= rounds) break;
      drafts = queued(every.filter((d) => !d.real && worth(d)));
      failed.clear();
      if (!drafts.length) break;
    }
    let first = 0;
    for (let j = 1; j < drafts.length; j++) if (rank(drafts[j]) < rank(drafts[first]) - 1e-9) first = j;
    const [d] = drafts.splice(first, 1);
    if (!worth(d)) continue;
    if (d.real) {
      const real = d.real();
      drafts.push(...queued(real));
      every.push(...real);
      continue;
    }
    const start = meter.used;
    const spent = () => (d.used ?? 0) + meter.used - start; // 这份底子花了多少活
    const later = (size) => (size < area * pains.near ? drafts.push({ ...d, size, used: spent() }) : (why = d.trial.notSmaller()));
    const fresh = !d.trial;
    d.trial ??= new Trial(d.P, { keep: d.keep, levels: coated ? 6 : 5, ratio, rnd: random(seed * 7 + n++), pains });
    d.trial.stop = () => spent() > share || late();
    if (fresh) {
      const size = d.trial.open(area);
      if (size == null) why = d.trial.lastWhy;
      else if (size > d.size) later(size); // 比估的大：放回去重新排
      if (size == null || size > d.size) continue;
    }
    const r0 = d.trial.step(area);
    if (!r0?.best) {
      if (r0) later(r0.size);
      else {
        why = d.trial.lastWhy;
        for (const k of kinds(d)) failed.set(k, (failed.get(k) ?? 0) + 1);
      }
      continue;
    }
    d.trial.stop = () => spent() > share * 1.6 || meter.used > most * 1.1 || late(); // 走通了，再多给一点收窄
    const r = d.trial.narrow(r0.best, area * 0.995);
    if (r.W * r.H >= area || Math.max(r.W / r.H, r.H / r.W) > ratio + 1e-9) continue;
    const made = finish(r, how, found.at(-1));
    const refused = made.fault ? null : accept?.(made.str, made.w, made.h, made.bp, made);
    if (made.fault || refused) {
      broken ??= made.fault ?? refused;
      if (refused && ++turned >= REFUSALS) break;
      continue;
    }
    found.push(made);
    meter.due = until;
    area = r.W * r.H;
    since = meter.used;
  }
  return { all: found, why: broken ?? (why || (drafts.length ? '活干够了，还没走通' : none)) };
}

/** 收口往外加了列、出了格的，毛病都这么开头（line.js 照它认） */
export const WIDER = '收口以后';
/** 写成蓝图，过独立检查和「同一条线」。last 是上一张走通的，没有就和 top（原图、cap 里小的那个）比大小。返回 { str, w, h, bp 从 str 解开的 } 或 { fault } */
function finish(r, { before, check, ratio, top, ground }, last) {
  let made;
  try {
    const g = r.Q.neat ? gatherFolded(r, ground) : null; // 原图的口一条挨一条，叠完也得是：走线时只要求大致在一处，这里收拢
    if (g && !g.done) return { fault: '口收不到一处' };
    const wide = g ? g.x[1] - g.x[0] + 1 : r.W;
    // 收口往外加了列：还得比现有的小；宽变了，长宽比也重看
    if (wide > r.W && (r.same || wide * r.H >= (last ? last.w * last.h : top))) return { fault: `${WIDER}不更小` };
    if (wide !== r.W && Math.max(wide / r.H, r.H / wide) > ratio + 1e-9) return { fault: `${WIDER}太长` };
    made = write(r.Q, r.site, g ? { ...r.chains, cells: g.cells } : r.chains, r.nodes, g?.x);
  } catch (e) {
    return { fault: `写图 ${e.message}` };
  }
  made.bp = fromStr(made.str); // 从写好的串解开，几道关共用
  const { errors } = checkBlueprint(made.bp, { zone: r.Q.env.zone, edgePorts: !!r.Q.edge, ...check });
  if (errors.length) return { fault: `${made.w}×${made.h} ${errors.length} ${errors[0]}` };
  const differs = sameLine(before, made.bp);
  return differs ? { fault: `核对 ${differs}` } : made;
}
