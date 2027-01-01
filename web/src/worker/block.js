// 网页后台（web/src/worker.js）的一段：大图的一块（在帮手线程里跑）和拼图。
import { checkBlueprint } from '../../../src/emit/check.js';
import { freeZone } from '../../../src/gamedata.js';
import { sprayedItems } from '../../../src/model/layout.js';
import { spreadSorterLoad } from '../../../src/plan/calculate.js';
import { flowVerdict, shortGoals } from '../../../src/plan/flow-check.js';
import { foldChecked } from '../../../src/plan/fold/index.js';
import { engineMode, rustPack } from '../../../src/plan/rust-engine.js';
import { worthSpreading } from '../../../src/plan/sorter-advice.js';
import { BLOCK_EFFORT, BLOCK_ROUNDS, BLOCK_SPARES, BLOCK_STOP } from '../../../src/plan/tuning-live.js';
import { part } from '../parts.js';
import { FROM } from './describe.js';
import { enoughOf, runUntilEnough } from './flow.js';
import { goalsOf } from './goals.js';
import { fitLine, lineInput, pilerTechOf, plannedCalc, shareWarpers } from './params.js';
import { planOne } from './plan-one.js';

// 大的线整条排得慢、排得大，再大就排不动。多大的切由 src/plan/big/worth.js 定。切成一份不超过 250 台的块（src/plan/big/cut.js），每块按菜单排三种形状（menu.js），各自叠带（src/plan/fold），
// 再把所有份贴边装进 131 行（src/emit/pack）。这个线程只派活、收结果：一块从排到叠好是一件活，在一个帮手里从头做到尾（blockTask），
// 拼图也是（bigTask）。
// 几个线程、机器快慢都排出同一张：每块写死 6 轮、不看钟；结果按活的编号收，不按谁先回来；装箱按步数停。
// 每块轮数不随线程数补齐，切块搜索和拼图的预算见 src/plan/tuning.js。

/** 排一块的一张：照 lineRun，去掉跨线、预览、进度和看钟的那几样。q 是这一块的参数（再排时换过种子或多留了余量） */
async function blockDraw(q, shape, pool) {
  const { targets, frac } = goalsOf(q);
  const effort = { ...BLOCK_EFFORT[shape.effort], timeLimit: null, untilTarget: BLOCK_STOP };
  const more = { maxHeight: shape.maxHeight, ...(shape.rowWidth > 0 ? { rowWidth: shape.rowWidth } : null) };
  // 不经过帮手（自己就是帮手），也不记进「继续优化」
  const draw = (calc, limit = null) => planOne(calc, q, null, effort, BLOCK_ROUNDS, null, null, { ...more, ...limit }, false, pool);
  // 排成了长条的，限住宽再排一次；限住了排不成就用长条（menu.js 的 maxWidth）
  const one = async (calc) => {
    const d = await draw(calc);
    if (!(shape.maxWidth > 0) || !(d.metrics?.width > shape.maxWidth * part('big').STRIP) || blockFault(d)) return d;
    const folded = await draw(calc, { maxWidth: shape.maxWidth });
    return blockFault(folded) ? d : folded;
  };
  // 按赤道带边上的格宽排：这一份最后落在赤道两边哪几行，排的时候还不知道
  const calc = plannedCalc(lineInput(q, targets, frac, q.strip ? 'high' : 'equator'), q);
  const d = await one(calc);
  if (d.feasible !== false || !d.sorterAdvice || !worthSpreading(d.sorterAdvice, calc.units.length, d.penalties?.map((x) => x.kind))) return d;
  // 分拣器不够快：同 lineRun，多放几台工厂再排一张
  const spread = spreadSorterLoad(calc, d.sorterAdvice.units, d.sorterAdvice.current);
  const next = spread && (await one(fitLine(spread, q)));
  return next && !blockFault(next) ? next : d;
}
/** 这张不能用的原因，能用是 null */
function blockFault(d) {
  if (d.error) return d.error;
  if (!d.feasible) return d.penalties[0]?.msg ?? '没排出来';
  if (!d.check.ok) return `检查 ${d.check.errors.length} 处：${d.check.errors[0]}`;
  return d.validate.ok ? null : `自查：${d.validate.errors[0]}`;
}
/** 一份试跑：{ share 出到几成, short 没产够的几种 }；量不了的 share 是 null，写原因 skip */
async function blockFlow(str, goals, p, pool) {
  const jobs = part('big').goalsFor(str, goals, { stack: Number(p.pile || 1), tech: pilerTechOf(p) });
  if (!jobs.tasks) return { share: null, skip: jobs.skip };
  const runs = pool ? await enoughOf(jobs.tasks, pool.later) : runUntilEnough(jobs.tasks);
  const r = runs.every(Boolean) && flowVerdict(runs);
  if (!r) return { share: null, skip: '试跑没跑起来' };
  const lack = r.ok ? [] : shortGoals(jobs.goals, r.rates);
  return { share: r.share, short: jobs.goals.filter((g, i) => lack[i]).map((g) => g.item) };
}
const highZone = (p) => (p.whole ? part('big').HIGH3 : part('big').HIGH);
/** 全球里的：这张图能放在哪几行（哪条带都放不下是 null）；别的不写 */
const rowsFor = (str, p) => (p.whole ? { limits: part('big').limitsOf(str, p.strip ? [1, 2, 3] : [0]) } : null);
const pct = (share) => `${Math.round(share * 1000) / 10}%`;

/**
 * 帮手线程里排好一块的一种形状，从头做到尾：排 → 检查 → 叠带、过门、检查、核对是同一条线（src/plan/fold 的 foldChecked）→ 试跑叠好的。
 * 叠不成、叠完不够量，才试跑没叠的（不够就多排一点再来）。
 * 不经过 run、lineRun：那两个会改引擎开关，还往页面发带编号的消息，编号撞上活的编号就被池子当成交卷。
 *   task { kind: 'block', p 这一块的参数, shape { effort, maxHeight, rowWidth, seed }, goals [{ item, rate }] 一份要出多少, fold 要不要叠, foldSeed,
 *     retry false 时试跑不够也不再排（头一批：别的形状多半够，不等它）, 'spare' 是知道这一种不够、直接从多排一点排起, only 那次没产够的几种（要多少出多少的只多放它们）, flow false 时不试跑也不再排（量用时、对拍用） }
 *   prove 给一张没试跑过的图（guess）：只试跑它，返回 { share }
 *   pool 是 shareWork 给的（task.share）：闲着的帮手来分这一块的活。没有就自己从头做完，出来的图一样
 *   返回 { plain { str, w, h, belts, share 产量出到几成, guess 自己没试跑、是叠好的那张够量, dry 哪几座站没有翘曲器 } | null, poor 不够的几张（同 plain，一种够的形状都没有时在 big.js 里公平地量）, fold { str, w, h, untried 没在游戏里贴过却接了半层带的机型 } | null, why [哪一步没过], ms, machines, rounds 搜了几段, draws 排了几张 }
 */
export async function blockTask({ p: base, shape, goals, fold = true, foldSeed = 1, retry = true, only = null, flow = true, prove = null }, pool = null) {
  const t0 = performance.now();
  const out = { plain: null, poor: [], fold: null, why: [], ms: 0, machines: 0, rounds: 0, draws: 0 };
  const end = () => ({ ...out, ms: Math.round(performance.now() - t0) });
  if (engineMode() !== 'rust') return out.why.push('Rust 引擎没开'), end();
  try {
    if (prove) return { share: (await blockFlow(prove, goals, base, pool)).share };
    const p = { ...base, again: shape.seed };
    return await blockSteps(out, p, { shape, goals, fold, foldSeed, retry, only, flow, pool }), end();
  } catch (e) {
    if (e.partsFailed) throw e; // 那块代码没下下来：不是排不出来，整份报「请重试」
    return out.why.push(e.message), end(); // 这一种形状不成，别的照排
  } finally {
    pool?.end();
  }
}
/** 拼图挑中的（at 每份 { b 哪种块, s 哪种形状 }）里没自己试跑过的，现在试跑。不够量的记上 bad，以后不给拼图挑。返回是不是都够（早先试过、不够的也算不够） */
export async function provePicked(at, bins, send) {
  const used = [...new Set(at.map(({ b, s }) => bins[b].forms[s]))], asked = used.filter((f) => f.guess);
  await Promise.all(asked.map(async (f) => {
    const r = await send({ kind: 'block', share: true, prove: f.str, ...f.guess }, part('big').PACK_LIMIT);
    f.guess = null;
    f.bad = r?.share !== 1;
  }));
  return !used.some((f) => f.bad);
}
/** 「共享翘曲器」时排好的一张里，哪几座站接不上翘曲器带、也没有空格自己存（从 0 数） */
const dryOf = (d, p) => (shareWarpers(p) && d[FROM]?.plan.layout.missingWarpers) || [];
/** 这张贴不进它要去的那一带的原因，贴得进是 null。全球里整条带铺满的（p.whole）三条高纬带都要放得下，赤道的按能放哪几行挑（limitsOf） */
function misfit(str, p, missingWarpers) {
  if (p.whole && !p.strip) return null;
  if (!p.strip) return part('big').landsSomewhere(str) ? null : '赤道附近哪里都贴不下';
  const { errors } = checkBlueprint(str, { zone: highZone(p), missingWarpers });
  return errors.length ? `按高纬度检查 ${errors.length} 处：${errors[0]}` : null;
}
async function blockSteps(out, p, { shape, goals, fold, foldSeed, retry, only, flow, pool }) {
  const more = flow && retry ? BLOCK_SPARES.map((spare) => ({ ...p, spare })) : [];
  const tries = retry === 'spare' && more.length ? more : [p, ...more];
  const lack = new Set(only); // 没产够的几种
  /** 叠一张：叠成了、试跑够量就写进 out.fold，返回真；没成写原因 */
  const folded = async (str, dry, d) => {
    const f = foldChecked(str, { seed: foldSeed, missing: dry, sprayed: d[FROM] && sprayedItems(d[FROM].plan), turns: true, trim: true, ...(p.strip ? { key: 'high', band: highZone(p) } : null) });
    if (!f.ok) return void out.why.push(`叠带：${f.why}`);
    const off = misfit(f.str, p, dry);
    if (off) return void out.why.push(`叠完${off}`);
    const after = flow ? await blockFlow(f.str, goals, p, pool) : { share: 1 };
    if (after.share === 1) return !!(out.fold = { str: f.str, w: f.w, h: f.h, untried: f.untried, ...rowsFor(f.str, p) });
    out.why.push(after.share === null ? `叠完试跑没量：${after.skip}` : `叠完试跑只有 ${pct(after.share)}`);
  };
  for (const t of tries) {
    const q = p.even && lack.size && t !== p ? { ...t, only: [...lack] } : t;
    const d = await blockDraw(q, shape, pool);
    out.draws++;
    out.rounds += d.goal?.rounds ?? 0;
    const dry = dryOf(d, p);
    const fault = blockFault(d) ?? misfit(d.blueprint, p, dry);
    if (fault) out.why.push(fault);
    // 照原来的量就排不成：多排一点更不成，换别的形状是补排的事（bigRun）
    if (fault && q === p) break;
    if (fault) continue;
    const str = d.blueprint.trim();
    const calc = d[FROM]?.calc;
    const supply = calc && { raw: calc.raw, spray: d.addons.spray, changed: q.spare > 1 || d.addons.spray?.rate > calc.spray?.rate };
    const pic = { str, supply, w: d.metrics.width, h: d.metrics.height, belts: d.metrics.belts, dry, ...rowsFor(str, p) };
    // 先叠，叠好的那张试跑够量就收工。没叠的大一截，拼图几乎不挑（四张全球图 108 份全用的叠好的），真挑中了再试跑（big.js 的 provePicked）
    if (fold && (await folded(str, dry, d))) {
      out.plain = { ...pic, share: flow ? 1 : null, guess: true };
      out.machines = d.metrics.factories;
      return;
    }
    const { share, skip, short = [] } = flow ? await blockFlow(str, goals, p, pool) : { share: null };
    for (const id of short) lack.add(id);
    Object.assign(pic, { share }, p.even && short.length ? { short } : null);
    if (share !== 1) out.poor.push(pic);
    if (!out.plain || share > out.plain.share) {
      out.plain = pic;
      out.machines = d.metrics.factories;
    }
    if (skip) out.why.push(`试跑没量：${skip}`);
    if (share === 1 || share === null) break; // 够了，或者量不出来（再排也不知道好坏）
    out.why.push(`试跑只有 ${pct(share)}`);
  }
}
/**
 * 帮手线程里拼图的一件活：摆一回（{ kind: 'big', blocks, steps, seed }），给 place 的把摆好的那种拼成一张、查一遍（{ blocks, place, local, caps, title, icons }）；带 check 的只把那张整个查一遍（missing：拼图回的那份），回 { errors, apart 电网没连成一张, free, band }。
 * 带 whole 的是全球里整条带铺满的（emit/pack/whole.js）：给 place 的把摆好的拼成一张，不给的装一回
 */
export function bigTask({ kind, check, missing, high, whole, ...task }) {
  part('big').packWith(rustPack);
  if (whole) {
    const { wholeErrors, buildWhole, packWhole } = part('big');
    return check ? { errors: wholeErrors(check, whole, missing) } : task.place ? buildWhole(task.forms, task.place, { bands: whole, ...task.look }) : packWhole(task.kinds, { bands: whole, ...task });
  }
  if (check && high) return { errors: part('big').crossErrors(check, missing) };
  if (check) {
    const { errors, warnings } = checkBlueprint(check, { zone: freeZone('equator'), missingWarpers: missing });
    return { errors, apart: warnings.some((w) => /没有连成一张网/.test(w)), ...part('big').placesOf(check) };
  }
  const { blocks, place, ...opts } = task;
  const { layBlocks, buildBlocks, layCross, buildCross } = part('big');
  if (place) return (high ? buildCross : buildBlocks)(blocks, place, opts);
  return (high ? layCross : layBlocks)(blocks, opts);
}
