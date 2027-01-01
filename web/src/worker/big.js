// 网页后台（web/src/worker.js）的一段：大图：该不该切块、切块排、拼成一张。
import { ITEMS, freeZone } from '../../../src/gamedata.js';
import { placedCells } from '../../../src/metrics/blueprint.js';
import { RESCUE_FROM, beltsOf, bigWorth } from '../../../src/plan/big/worth.js';
import { calculateLine } from '../../../src/plan/calculate.js';
import { shareOk, steadyRun } from '../../../src/plan/flow-check.js';
import { fairPick, finalists } from '../../../src/plan/pick.js';
import { engineMode } from '../../../src/plan/rust-engine.js';
import { BESIDE_LANES, BIG_LANES, BIG_PACKS, BIG_SPOTS, BIG_TRIES, BLOCK_SHAPES_MIN, CROSS_PACKS, HALVES, HALVE_FROM, HIGH_CELLS, HIGH_HOPELESS, RING_HOPELESS, ROUND_LANES } from '../../../src/plan/tuning-live.js';
import { fromStr } from '../../../src/vendor/codec/parser.js';
import { lineOfCalc, netOf } from '../beacon.js';
import { markBig } from '../checks.js';
import { ROUTE_MACHINES } from '../limits.js';
import { sprayOf } from '../line-tech.js';
import { part } from '../parts.js';
import { provePicked } from './block.js';
import { crossWide, inspectBlueprint, madeOf, stretched, surplusOf } from './describe.js';
import { TIME_MODEL, estimateSeconds, flatTime } from './estimate.js';
import { flowGoals, goalsOf, withSprayWays } from './goals.js';
import { aspectCap, effortOf, lineInput, pilerTechOf, plannedCalc, withBelts, zoneInfo, zoneOf } from './params.js';
import { bigCut, bigNeeds, bigReason, lineMachines, machinesIn, wideText } from './planet.js';
import { CANCELLED, cancelled } from './progress.js';
import { hub } from './state.js';
import { flatEnergy, isStation, stationCfg, withBeacon } from './station.js';
import { currentPool, engineApply, engineLoad, helperCount, poolReady } from './threads.js';
import { drawnOk } from './upgrade.js';
import { wholeMake } from './whole.js';

/** 整条排不出来（或者太慢）时，切得成块吗：台数再少的切开也没用 */
export function canRescue(p, targets, frac, loose = false) {
  if (p.big === '0' || !targets.every((t) => t.rate > 0) || bigReason(p, loose)) return false;
  try {
    return lineMachines(p, targets, frac) >= RESCUE_FROM;
  } catch {
    return false;
  }
}

/** 整条排不成、又因为设置切不了块的：写上差哪样设置（cutWhy），页面照它说怎么改 */
export function cutHint(d, p, targets, frac) {
  if (drawnOk(d) || d.error || p.big === '0') return d;
  const why = bigReason(p);
  try {
    return why && lineMachines(p, targets, frac) >= RESCUE_FROM ? { ...d, cutWhy: why } : d;
  } catch {
    return d;
  }
}
/** 整条到时限还没排完：换哪几样设置就能切块排（planet.js 的 bigNeeds）；台数少的切开也没用，是 null */
export function cutNeed(p) {
  try {
    const need = p.layout === 'line' && !p.calcCount ? bigNeeds(p) : null, { targets, frac } = goalsOf(p);
    return need && lineMachines(p, targets, frac) >= RESCUE_FROM ? need : null;
  } catch {
    return null;
  }
}
/**
 * 整条到时限还没排完：哪样中间产物改成外部供应剩的工厂最少 { name, left 还剩几台 }。少不到四分之一、还剩 300 台以上的不说（12/30 拿真超时的题试：剩 300 台以下的 14 道全排成，以上的 13 道成 7 道）；
 * 目标多的（3 样起）也不给：要少做几样。
 * asked 是页面给的原样：喷法选了设备最少、用电最少的，少了一样以后要重新挑（和页面改完重问的预告同一个数）。
 * 页面等暂停的回话只等 3 秒，算到 EXT_MS 为止，没算完的照算过的里面挑
 */
const EXT_MS = 800, EXT_MOST = 300;
export function extFor(asked) {
  try {
    const p = withSprayWays(asked), { targets, frac } = goalsOf(p), t0 = performance.now();
    if (p.layout !== 'line' || targets.length > 2) return null;
    const calc = plannedCalc(lineInput(p, targets, frac), p), all = machinesIn(calc), goals = new Set(calc.targets.map((t) => t.itemId));
    let best = null;
    for (const name of new Set(calc.units.filter((u) => !goals.has(u.itemId)).map((u) => u.item))) {
      if (performance.now() - t0 > EXT_MS) break;
      const q = withSprayWays({ ...asked, raw: [...(asked.raw ?? []), name] }), g = goalsOf(q), left = lineMachines(q, g.targets, g.frac);
      if (left <= 0.75 * all && (!best || left < best.left)) best = { name, left };
    }
    return all >= RESCUE_FROM && best?.left <= EXT_MOST ? best : null;
  } catch {
    return null;
  }
}
/** 玩家自己定了长宽比、要竖着排的，整条排得动就照他的：大图定死横着、131 行高 */
export const ownShape = (p, machines) => machines < ROUTE_MACHINES && Boolean(aspectCap(p) || (p.orient && p.orient !== 'h'));
/** 这条线切成块排吗：程序自己定，标准在 src/plan/big/worth.js。p.big 是量数用的，'1' 一定切、'0' 一定不切，页面不给 */
export function wantsBig(p, targets, frac) {
  if (p.big === '0' || !targets.every((t) => t.rate > 0) || bigReason(p)) return false;
  if (p.big === '1' || p.whole) return true; // whole：全球里一块地方整条带的。太小的在 worker/globe.js 就拒了
  return cutWorth(p, targets, frac);
}
/** 关了「冗余设计」（calcCount）的线要是该切块，照开着的算：切开各块自己凑整，台数减不掉。页面这时也不带 calcCount（main.js 的 keptExtra） */
export const asCut = (p, targets, frac) => (p.calcCount && wantsBig({ ...p, calcCount: false }, targets, frac) ? { ...p, calcCount: false } : p);
/** 这么大的线值不值得切块。全球里的一块地方也照它：不到的不接，那是平常一张图的事 */
export function cutWorth(p, targets, frac) {
  try {
    const calc = plannedCalc(lineInput(p, targets, frac), p);
    const machines = machinesIn(calc);
    if (ownShape(p, machines)) return false;
    return bigWorth(machines, () => {
      const est = estimateSeconds(calc, effortOf(p), p, BIG_LANES, 'rust', 1); // 照参照机、线程够用估：切不切不能看这台电脑快慢
      return (est.search + est.finish) * est.segs;
    }, zoneOf(p) !== 'high' && pilerTechOf(p) === 0 ? beltsOf(calc.flows) : 0);
  } catch {
    return false; // 算不出来的照整条排，出错照原来那样报
  }
}
/** 预告里的大图那一项：{ ok, why 不能走的原因, blocks 几种块, copies 几份, width 大约多宽, seconds 大约几秒 } */
export function bigForecast(p) {
  const why = bigReason(p);
  if (why) return { ok: false, why };
  try {
    const cut = bigCut(p);
    return { ok: true, why: '', blocks: cut.blocks.length, copies: cut.copies, width: Math.round(cut.width), seconds: p.whole ? wholeSeconds(cut, p) : bigSeconds(cut, p) };
  } catch (e) {
    if (e.partsFailed) throw e; // 那块代码没下下来：整份预告标成要重问（forecast）
    return { ok: false, why: e.message };
  }
}
const slowness = () => (hub.bench ? hub.bench.ms / TIME_MODEL.ref.benchMs : 1);
function bigSeconds(cut, p) {
  return flatTime(p) * part('big').guessSeconds(cut.blocks, Math.min(helperCount(), BIG_LANES), slowness(), cut.high);
}
const wholeSeconds = (cut, p) => flatTime(p) * part('big').guessWholeSeconds(cut.blocks, Math.min(helperCount(), BIG_LANES), slowness(), cut.high, p.grow === '1');

/** 每一块交给排图的参数：整条线的设置不变，目标和外来料换成这一块的，配方、珍奇、喷法都照整条线挑好的；信标等拼好了整张放一座 */
function blockParams(p, block, frac) {
  return {
    ...p, layout: 'line', targets: block.targets, raw: block.raw.map((id) => ITEMS.get(id).name), recipes: frac.recipes, rare: false, rareOff: [],
    spray: block.calc.units.some((u) => u.spray) ? p.spray : 0, // 一道都不喷的块别给增产剂留格子
    ...(zoneOf(p) === 'high' ? { lat: 'high', strip: true } : { lat: 'equator' }), aspect: '', orient: 'h', beacon: '0', autoSorter: false, big: '0',
    ...(p.even && block.shared ? { even: false } : null), // 见 cut.js 的 shared
  };
}
/** 同时最多 n 件；排在前面的先做。more(n)：改成最多 n 件 */
function lanesOf(n) {
  let free = n;
  const waiting = [];
  const lane = async (job) => {
    if (free > 0) free--;
    else await new Promise((go) => waiting.push(go));
    try {
      return await job();
    } finally {
      if (waiting.length) waiting.shift()();
      else free++;
    }
  };
  lane.more = (to) => {
    for (free += to - n, n = to; free > 0 && waiting.length; free--) waiting.shift()();
  };
  return lane;
}
async function bigEngine(id) {
  const loading = engineLoad(); // Node 里没有地址，是 null
  if (loading && !hub.engineGot) self.postMessage({ type: 'progress', id, stage: '加载中', search: null, finish: null, round: 0 });
  const got = await Promise.race([loading, new Promise((quit) => { hub.engineQuit = quit; })]);
  engineApply();
  return !got?.error && engineMode() === 'rust';
}

/** 蓝图头里写着几点出的，一样的图整串也不一样：只比引号里的建筑 */
const body = (str) => str.split('"')[1] ?? str;

/**
 * 一块的几种形状都不够（got 是 blockTask 给的几份）：挑几张公平地量，交出得多的，差得很少的交占地加带子小的（同 judge.js 的 fairest）。
 * 返回挑中的那张，share 换成长时间的产量；量不了的交平时出得最多的，一张都没有是 null。run 派一份活
 */
export async function fairBlock(got, goals, p, run) {
  // 一样的图只算一张；有站没有翘曲器的排在都有的后面
  const all = got.flatMap((g) => (g.poor?.length ? g.poor : g.plain ? [g.plain] : [])).filter((x, i, a) => a.findIndex((y) => body(y.str) === body(x.str)) === i)
    .map((x) => ({ ...x, cost: withBelts(x.w * x.h, x.belts ?? 0) + (x.dry?.length ? 1e9 : 0) }));
  if (!all.length) return null;
  const top = all.reduce((a, b) => ((b.share ?? 0) > (a.share ?? 0) ? b : a));
  const list = finalists(all.filter((x) => x.share > 0));
  const long = await Promise.all(list.map(async (x) => {
    const { tasks, goals: asked } = part('big').goalsFor(x.str, goals, { stack: Number(p.pile || 1), tech: pilerTechOf(p) });
    const r = tasks && (await steadyRun(tasks, asked, run));
    return r && { ...x, steady: r.share };
  }));
  if (!list.length || !long.every(Boolean)) return top;
  const best = fairPick(long);
  return { ...best, share: shareOk({ share: best.steady }) || !best.steady ? best.share : best.steady }; // 够不够还是平时那几段说了算；页面把 0 当成没量
}

/**
 * 每块排几种形状，留下能用的。menus [每种都排的, 不够时补的, 另切的几种大小（b.trial）排的]，tell(做完几张, 一共几张)。
 * 返回 { cutBlocks 排不出来的换成了对半切小的, bins [{ b, n, forms [{ str, fold 叠好的那份或 null, dry, limits, area 外框几格 }], share 产量出到几成, short 没量到或者一个都没出的才有 }], short 产量不够的块, done 排了几张 }，有一块怎么都排不出来是 { error }
 */
async function drawBlocks(blocks, { p, frac, S, send, menus: [MENU, EXTRA, TRIAL = MENU], tell: told }) {
  const big = part('big');
  const cutBlocks = blocks.slice(); // 排不出来的块会换成对半切小的，cut 是记着的那份，不改它
  const menuFor = (b) => (b.trial ? TRIAL : MENU);
  let total = cutBlocks.reduce((n, b) => n + menuFor(b).length, 0);
  let done = 0;
  const tell = () => told(done, total);
  tell();
  const shapeOf = async (b, entry, retry = false, only = null) => {
    const shape = big.shapeOptions(b, entry, sprayOf(p).level);
    const q = blockParams(p, b, frac);
    const r = await send({ kind: 'block', share: true, p: q, shape: { ...shape, seed: shape.seed + S }, goals: flowGoals(q), fold: p.fold !== '0', foldSeed: 1 + S, retry, ...(only ? { only } : null) }, big.blockLimit(b));
    done++;
    tell();
    return { key: entry.key, plain: null, fold: null, ...(r ?? { why: ['超时或线程出错'] }) };
  };
  // 费时的先派：最后剩下的都是小活，几个帮手差不多一起做完
  const first = cutBlocks.flatMap((b) => menuFor(b).map((entry) => ({ b, entry, cost: big.blockSeconds(b) }))).sort((x, y) => y.cost - x.cost);
  for (const j of first) j.got = shapeOf(j.b, j.entry);
  const enough = (got) => new Set(got.filter((g) => g.plain?.share === 1).map((g) => body(g.plain.str))).size;
  const menuOf = (b) => Promise.all(MENU.map((entry) => shapeOf(b, entry)));
  const shapes = await Promise.all(cutBlocks.map(async (b, k) => {
    let got = await Promise.all(menuFor(b).map((entry) => first.find((j) => j.b === b && j.entry === entry).got));
    const add = async (list) => {
      total += list.length;
      tell();
      got.push(...(await Promise.all(list.map(([entry, retry, only]) => shapeOf(b, entry, retry, only)))));
    };
    // 三种一种都没排出来：多半是料太密，换种子没用（全喷的电磁矩阵 250 台一块，连排 11 张都不成），对半切小再排。
    // 不先试名单里不限行宽的：凑得出一种大块的，可拼起来比切小的宽一成（铁块那题 277 → 304 列）
    if (b.trial) return got; // 同一种块另一种大小的，排不出来就不要
    for (let i = 0; i < HALVES && !got.some((g) => g.plain) && b.machines > HALVE_FROM; i++) {
      b = cutBlocks[k] = big.halve(b);
      total += MENU.length;
      tell();
      got = await menuOf(b);
    }
    // 能用的不到两种就补：先是排成了、只差一点产量的那几种多排一点，再照名单；补完还是一种就用一种
    const near = MENU.filter((entry) => got.some((g) => g.key === entry.key && g.plain && g.plain.share !== null && g.plain.share < 1));
    const rest = [...near.map((entry) => [entry, 'spare', got.find((g) => g.key === entry.key).plain?.short]), ...EXTRA.map((entry) => [entry, true])];
    while (enough(got) < BLOCK_SHAPES_MIN && rest.length) await add(rest.splice(0, BLOCK_SHAPES_MIN - enough(got)));
    return got;
  }));

  // 每块留下能用的：不叠的、叠好的都算一种，一样的只留一张。没自己试跑过的那张带上 guess，拼图挑中了再试（provePicked）。一种产量够的都没有，用出得最多的那张，写明
  const fair = await Promise.all(cutBlocks.map((b, k) => {
    if (b.trial || shapes[k].some((g) => g.plain?.share === 1)) return null;
    const q = blockParams(p, b, frac);
    return fairBlock(shapes[k], flowGoals(q), q, (t) => send(t, big.blockLimit(b)));
  }));
  const short = [];
  const bins = cutBlocks.map((b, k) => {
    const q = blockParams(p, b, frac);
    let list = shapes[k].filter((g) => g.plain?.share === 1);
    if (!list.length) {
      list = fair[k] ? [{ plain: fair[k], fold: null }] : [];
      if (list.length) short.push({ name: b.name, share: list[0].plain.share });
    }
    // 站都有翘曲器的几种就够用了：不为了图小一点，换来一座站没有翘曲器
    const wet = list.filter((g) => !g.plain.dry?.length);
    if (wet.length) list = wet;
    const forms = new Map();
    for (const { plain, fold } of list) for (const f of [plain, fold]) if (f && !forms.has(body(f.str))) {
      forms.set(body(f.str), { str: f.str, fold: f === plain ? null : fold, supply: plain.supply, dry: plain.dry, limits: f.limits, w: f.w, h: f.h, area: f.w * f.h, guess: f.guess ? { p: q, goals: flowGoals(q) } : null });
    }
    const share = list.length ? list[0].plain.share : 1; // 这一种大小自己的：另切的几种大小同名，别按名字找
    return { b, n: b.n, forms: [...forms.values()], share: share || 1, ...(share ? null : { short: { name: b.name, share } }) };
  });
  const none = bins.findIndex((x) => !x.forms.length && !x.b.trial);
  if (none >= 0) {
    console.info(`[dsp-handcraft] 大图：「${cutBlocks[none].name}」没排出来：${shapes[none].map((g) => `${g.key} ${g.why.join('、')}`).join('；')}`);
    return { error: `「${cutBlocks[none].name}」排不出来。把产量调小一点，或者再点一次「生成蓝图」。` };
  }
  return { cutBlocks, bins, short, done };
}

/** 大图总调度，结果格式照 crossRun，多一项 mosaic */
export async function bigRun(p, id) {
  const t0 = performance.now();
  const ready = await bigEngine(id);
  const helpers = ready && (await poolReady());
  if (cancelled.has(id)) return { error: CANCELLED };
  if (!helpers) return { error: ready ? bigReason(p) || '请重试' : '请重试' };
  hub.activeId = id;
  try {
    return await bigMake(p, id, helpers, t0);
  } catch (e) {
    if (cancelled.has(id)) return { error: CANCELLED };
    throw e;
  } finally {
    helpers.stop(); // 每个帮手排过几块以后占几百 MB，页面画大图也要内存：关掉，下一张再开
  }
}
/**
 * 整条线还在排，切块在旁边先开工（beside.js）：只用整条线搜索时闲着的那几个帮手，不报进度。线程不够分的给 null。
 * 返回 { done 同 bigRun 的结果，中途出错、停掉的是 null, take() 整条线没排成，由它接手, quit() 不要了, end() 用完了 }
 */
export function bigBeside(p, id) {
  const helpers = currentPool();
  const free = (helpers?.size ?? 0) - ROUND_LANES;
  if (free < BESIDE_LANES || !helpers.ok || engineMode() !== 'rust') return null;
  const side = { tag: `切块 ${id}`, off: false, quiet: true, say: null, lane: lanesOf(Math.min(free, BIG_LANES)) };
  return {
    done: bigMake(p, id, helpers, performance.now(), side).catch(() => null),
    take() {
      side.quiet = false;
      hub.activeId = id;
      helpers.onProgress = null;
      helpers.promote(side.tag);
      side.lane.more(Math.min(helpers.size, BIG_LANES));
      side.say?.();
    },
    quit() {
      side.off = true;
      helpers.quit(side.tag);
    },
    end: () => helpers.stop(), // 同 bigRun
  };
}
async function bigMake(p, id, helpers, t0, side = null) {
  if (!side) helpers.onProgress = null; // 不出实时预览
  const off = () => side?.off || cancelled.has(id);
  const big = part('big');
  const cut = bigCut(p);
  const est = p.whole ? wholeSeconds(cut, p) : bigSeconds(cut, p);
  const slow = Math.max(1, slowness());
  const S = p.again || 0; // 再点一次「生成蓝图」换的种子

  // 进度：句首写在做什么，进度条照做完的件数走。补排、换种子重拼会让总件数变多，只许往前
  const ahead = { search: 0, finish: 0 };
  const say = (stage, share, step = 'search') => {
    ahead[step] = Math.max(ahead[step], share);
    if (side) side.say = () => say(stage, share, step);
    if (!side?.quiet) self.postMessage({ type: 'progress', id, stage, est: hub.carried + est, search: null, finish: null, round: 0, [step]: [ahead[step], 1] });
  };
  const lane = side?.lane ?? lanesOf(Math.min(helpers.size, BIG_LANES));
  const send = (task, limit) => lane(() => {
    if (off()) throw new Error(CANCELLED);
    return helpers.run(side?.quiet ? { ...task, spare: side.tag } : task, limit * slow);
  });
  const high = zoneOf(p) === 'high';
  if (p.whole) return wholeMake({ p, id, t0, cut, high, S, say, send, drawBlocks, threads: helpers.size });

  // 一、每块排几种形状
  const drawn = await drawBlocks(cut.blocks, { p, frac: cut.frac, S, send, menus: high ? [big.MENU_HIGH, big.EXTRA_HIGH] : [big.MENU, big.EXTRA], tell: (done, total) => say(`排第 ${Math.min(done + 1, total)}/${total} 张`, done / total) });
  if (off()) return { error: CANCELLED };
  if (drawn.error) return { error: drawn.error };
  const { cutBlocks, bins, short, done } = drawn;
  const tShapes = performance.now();

  // 三、拼：几个种子各摆一回，取没报错、南北好贴的里最窄的，一样窄取种子小的
  say('拼成一整张', 1);
  const { local, caps } = big.slotCaps(cutBlocks, cut.between, cut.input.targets);
  const stacks = () => bins.map(({ n, forms }) => ({ n, strs: forms.map((f) => f.str), dry: forms.map((f) => f.dry) }));
  let blocks = stacks();
  const copies = blocks.reduce((n, b) => n + b.n, 0);
  const steps = high ? big.CROSS_STEPS : big.packSteps(copies);
  const calc = calculateLine(cut.input);
  const look = { title: calc.label, icons: calc.targets.map((t) => t.itemId) };
  // ring：绕赤道一圈时首尾不碰要几列。比一圈宽的排在后面。高纬度的贴在哪一行是定的，看电网连不连得成一张
  const fits = (q) => (high ? q.ring <= big.CROSS_CIRCLE : big.fitsCircle(q.ring));
  const spotsOf = (q) => (high ? (q.nets === 1 ? BIG_SPOTS : 0) : Math.min(BIG_SPOTS, q.free));
  const rank = (q) => [q.errors.length, q.hit ? 1 : 0, fits(q) ? 0 : 1, -spotsOf(q), high ? q.long : q.W, q.seed];
  const before = (x, y) => {
    const [a, b] = [rank(x), rank(y)];
    const i = a.findIndex((v, k) => v !== b[k]);
    return i >= 0 && a[i] < b[i];
  };
  const good = (q) => !q.errors.length && !q.hit && spotsOf(q) >= BIG_SPOTS && fits(q);
  // 有没有报错、南北好不好贴、电网连没连上，要整张拼出来查才知道，图大时一张要几秒：先只拼最窄的，它有毛病再把别的一起拼。挑中的和全拼一样
  const layRank = (q) => [q.errors ? 1 : 0, q.hit ? 1 : 0, fits(q) ? 0 : 1, high ? q.long : q.W, q.seed];
  const build = async (lay, sure = false) => {
    if (lay.errors || !fits(lay)) return { errors: ['比一圈宽'], free: 0, nets: 0, ...lay }; // 摆不了、放不下的不用拼
    const q = await send({ kind: 'big', high, blocks, place: lay, local, caps, ...look, bare: !high }, big.PACK_LIMIT);
    if (!q || high) return q && { ...q, seed: lay.seed };
    // 查它的时候，信标先放上、放好的那张也查起来：多半就用这张。图大时两遍各要一秒
    const seen = send({ kind: 'big', check: q.str, missing: q.missing }, big.PACK_LIMIT);
    if (sure) dressed = dress(q);
    const r = await seen;
    return r && { ...q, ...r, seed: lay.seed };
  };
  /** 整张的说明、信标、用电。from 是哪张，again 是放好信标那张的检查（在帮手里查着），没放信标是 null */
  const dress = (q) => {
    const cfg = stationCfg(q.str), placed = fromStr(q.str).buildings, shown = big.countedCalc(calc, placed);
    const str = big.described(q.str, { w: q.W, h: q.h, north: high && q.Wn > 0 ? q.Wn : 0, high, kinds: blocks.length, copies, buildings: placed });
    const supplies = q.at.map(({ b, s }) => bins[b].forms[s].supply);
    const gross = lineOfCalc(shown, flatEnergy(shown, placed, cfg), { buildings: placed, blocks: supplies.some((x) => x?.changed) ? supplies : null });
    const shared = new Set(calc.flows.filter((f) => f.extra).map((f) => f.itemId)); // 和目标共用出口的，照出口带标算（beacon.js 的 byproductsOf）
    const loose = big.spillOf(cutBlocks, cut.input.targets).filter((x) => !shared.has(x.item));
    const line = netOf(gross, loose, cut.between);
    // within：图有 131 行高，信标放在外面会多占两行、南北能挪的余地变小，先找图里的空格。每种块好几份、好几个出口，流速监测器不放
    const { blueprint, energy } = withBeacon(str, line, p, { within: true, zones: high ? big.CROSS_ZONES : [freeZone('equator')], target: null });
    if (blueprint !== str) say('最后检查', 1, 'finish');
    // 信标是拼好以后才放的，整张再查一遍；4 万多个建筑要一两秒，这个线程不能堵着
    const again = blueprint === str ? null : send({ kind: 'big', high, check: blueprint, missing: q.missing }, big.PACK_LIMIT).catch(() => null);
    return { from: q.str, cfg, placed, shown, loose, line, str, blueprint, energy, again };
  };
  let best = null;
  let dressed = null; // dress 给最窄那张备好的
  let packs = 0;
  const each = high ? CROSS_PACKS : BIG_PACKS;
  for (let k = 0; k < BIG_TRIES; k++) { // 挑中的有一种试跑不够：去掉它从头拼
    const seeds = Array.from({ length: each }, (_, i) => 1 + S * 1000 + i * 10 + k);
    const got = await Promise.all(seeds.map(async (seed) => {
      const q = await send({ kind: 'big', high, blocks, steps, seed }, big.PACK_LIMIT);
      say('拼成一整张', ++packs / (each * (k + 1)), 'finish');
      return q && { ...q, seed };
    }));
    const [first, ...rest] = got.filter(Boolean).sort((x, y) => { const [a, b] = [layRank(x), layRank(y)]; const i = a.findIndex((v, k) => v !== b[k]); return a[i] - b[i]; });
    dressed = null;
    const built = first ? [await build(first, true)] : [];
    if (!built[0] || !good(built[0])) built.push(...(await Promise.all(rest.map((lay) => build(lay)))));
    for (const q of built) if (q && (!best || before(q, best))) best = q;
    const done = best && (good(best) || (high ? best.long / 3 > HIGH_HOPELESS * HIGH_CELLS : best.W > RING_HOPELESS));
    const usable = best?.at && !best.errors.length && !best.hit && fits(best) && spotsOf(best) > 0; // 交不出去的不用试跑
    if ((done || k === BIG_TRIES - 1) && usable && !(await provePicked(best.at, bins, send))) {
      for (const x of bins) x.forms = x.forms.filter((f) => !f.bad);
      [blocks, best, k] = [stacks(), null, -1];
    } else if (done) break;
  }
  if (off()) return { error: CANCELLED };
  if (!best) return { error: '拼成一整张时出错了，请重试。' };
  const tPack = performance.now();
  const secs = [tShapes - t0, tPack - tShapes].map((x) => (x / 1000).toFixed(1));
  console.info(`[dsp-handcraft] 大图：切成 ${blocks.length} 种块、${copies} 份，排了 ${done} 张 ${secs[0]} 秒，拼 ${packs} 回 ${secs[1]} 秒，${best.W}×${best.h}，${high ? `线北 ${best.Wn} 列，电网 ${best.nets} 张` : `南北 ${best.free} 个位置能贴`}${best.errors.length ? `，报错 ${best.errors.length}：${best.errors[0]}` : ''}${best.apart ? '，电网没连成一张' : ''}`);
  // 估着放得下、拼出来比一圈宽的。放在报错前面看：首尾碰上的，检查多半也报
  if (!fits(best)) return { error: wideText(p, cut, (0.97 * (high ? big.CROSS_CIRCLE : big.CIRCLE)) / best.ring), full: true };
  if (best.errors.length || best.hit || !spotsOf(best)) return { error: '没拼成一整张，再点一次「生成蓝图」换一种拼法。' };

  // 四、说明、信标、用电：多半在查最窄那张的时候就备好了
  const cross = high && best.Wn > 0; // 两区的图；东西少时线南一条带就够，还是单区
  const { cfg, placed, shown, loose, line, again: check, ...made } = dressed?.from === best.str ? dressed : dress(best);
  let { blueprint, energy } = made;
  let { free, band } = best;
  if (check) {
    const again = await check;
    if (off()) return { error: CANCELLED };
    if (again && !again.errors.length && (high || again.free >= Math.min(free, BIG_SPOTS))) ({ free, band } = again);
    else [blueprint, energy] = [made.str, line.energy];
  }
  const name = (item) => ITEMS.get(item).name;
  // 用上的叠带块里，哪些机器的分拣器接了半层带、游戏里又没贴过（game-rules 第 97 条）
  const untried = [...new Set(best.at.flatMap(({ b, s }) => bins[b].forms[s].fold?.untried ?? []))].map(name);
  // 没有翘曲器的站，数法和「接口」里的物流站编号一样（跨线图线南的在前）
  const missing = best.missing ?? [];
  const south = placed.filter((b) => isStation(b) && b.areaIndex !== 1).length;
  const dry = (cross ? [...missing[0] ?? [], ...(missing[1] ?? []).map((k) => k + south)] : missing.flat()).map((k) => k + 1);
  const buildings = cross ? stretched(blueprint) : inspectBlueprint(blueprint, false).buildings;
  const spill = loose.map((x) => ({ name: name(x.item), rate: x.rate })).concat(surplusOf(line));
  return markBig({
    target: calc.target,
    rate: calc.rate,
    title: calc.targets.map((t) => `${t.name} ${t.rate}/分`).join(' + '),
    ms: performance.now() - t0,
    threads: helpers.size,
    feasible: true,
    buildings,
    cells: placedCells(buildings, cross ? crossWide() : 1),
    check: { ok: true, errors: [], warnings: [] },
    text: blueprint,
    blueprint,
    stationCfg: cfg,
    energy,
    made: madeOf(shown),
    zone: null,
    lat: zoneInfo(high ? 'high' : 'equator'),
    ...(cross ? { cross: { south: { x: best.W, y: big.SOUTH_ROWS }, north: { x: best.Wn, y: best.h - big.SOUTH_ROWS }, seam: big.SOUTH_ROWS - 0.5 } } : null),
    mosaic: {
      ...(high ? { high: true, ...(cross ? { south: big.SOUTH_ROWS, north: best.Wn } : null) } : null),
      kinds: blocks.length,
      copies,
      parts: best.at.map(({ b, s, x, y, w, h, turned, north }) => ({ name: bins[b].b.name, x, y, w, h, turned, folded: !!bins[b].forms[s].fold, ...(north ? { north } : null) })),
      w: best.W,
      h: best.h,
      spots: free, // 南北 7 个位置里几个贴得下
      band, // 正中对着赤道放，往南、往北各能挪几行 { south, north }；正中就撞的是 null
      between: cut.between.map(({ item, need, supply }) => ({ name: name(item), need, supply })),
      ...(spill.length ? { spill } : null),
      ...(short.length ? { short } : null),
      ...(untried.length ? { untried } : null),
      ...(dry.length ? { dry } : null),
      times: { shapes: Math.round(tShapes - t0), pack: Math.round(tPack - tShapes) },
    },
  }, short);
}
