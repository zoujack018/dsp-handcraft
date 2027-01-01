// 网页后台（web/src/worker.js）的一段：出好的一张够不够：叠带、试跑，不够换一张、再排。
import { MOST_ROWS } from '../../../src/emit/tall.js';
import { RECIPES } from '../../../src/gamedata.js';
import { calmPick, lasting, otherSeeds, plus, unrestOf } from '../../../src/plan/calm.js';
import { planSpares } from '../../../src/plan/index.js';
import { chosen, fairBest, finalists, shortOf, tooBigForEven, weigh, whyKeepEven, whyNotCalm, whyNotCalmSize, whyNotEnough, whyNotFair, whyNotHigh } from '../../../src/plan/pick.js';
import { CALM_AGAIN, CALM_DARK, CALM_DRAW_MS, CALM_DRAWS, CALM_PICK_MS, CALM_ROUGH, CALM_SEEDS, CALM_START, CALM_UPTO, CALM_WORTH_MS, FLOW_TIE, FRESH_STEP, RETRY_HARD, RETRY_SPARE } from '../../../src/plan/tuning-live.js';
import { mark } from '../checks.js';
import { judgeDense, tighten } from './cross-fold.js';
import { feeds } from './describe.js';
import { flowLook, flowOf, flowSteady, lampOf, longer, noRun, retryMs, shakyOf } from './flow.js';
import { foldRun, foldedResult, shortPlies, workMs } from './fold.js';
import { tallAs } from './heir.js';
import { lineRun } from './line.js';
import { goalsOf } from './goals.js';
import { layoutCost, lineInput, plannedCalc, withExtras } from './params.js';
import { CANCELLED, cancelRun, cancelled, skipped, stageMsg, waited } from './progress.js';
import { runnerUp, shorter } from './runner.js';
import { hub } from './state.js';
import { CALM_TIME, SHAKY } from './station.js';

// 用户 12/23：「两招都用」。先换一张，还不够就按多 5% 的量再排（图上写的还是要的数）；都不够就把手上的几张公平地量一遍，交出得多的，页面写实际能产多少。
// 用户 12/28：「两张图采用相同预热时间、模拟时长和随机种子，以累计产量计算平均值」；差得很少的「视为持平，优先保留布局质量更好的图」
// 换的那张从同一次搜索里没挑中的候选里找（runnerUp），不从头重排：49 条产不够的线，从头换种子重排救回 14 条，这样救回 21 条，用时四分之一（docs/decisions.md）
const OTHER_STAGE = '产量不够，换一张再排';
const RETRY_STAGE = '产量不够，多留点余量再排';
const CALM_STAGE = '产量不稳，加几台再排', DARK_STAGE = '流速监测器没放下，换个排法';

/** 叠带，叠好的更小、产量也够就用叠好的；不然试跑平铺的，不够就从没挑中的里找一张够的，找不到还交这张。返回 { d, flow, line, rest }，line 是「继续优化」接着的那张，rest 是别的不够的几张 */
export async function judged(d, p, id, onStart) {
  const line = hub.lastLine?.d.blueprint === d.blueprint ? hub.lastLine : null; // 跨线图没有：后台记着的是另一张
  const big = await judgeDense(d, p, id, onStart); // 跨线的大图试跑、叠带、换备选另有一套
  if (big) return { ...big, line };
  const cross = await tighten(d, p, id); // 跨线图的叠带另有一套
  if (cancelled.has(id)) return { d, flow: null, line };
  if (cross) return { d: cross, flow: cross.flow, line };
  const spares = planSpares(line?.plan); // 够了就用不着，在这里放掉
  let going = null;
  const flat = (run) => (going ??= flowOf(d, p, undefined, run));
  const plies = await foldRun(d, p, id, line && spares, flat, true);
  if (cancelled.has(id)) return { d, flow: null, line };
  const swap = (one) => {
    const x = foldedResult(d, p, one);
    // 备选重走、裁剪完的样子只有「继续优化」用得着（ready），点了再做：现在做要堵住这个线程十来毫秒，叠带、试跑的回话都得等
    return x && { d: x, flow: x.flow, line: line && { ...line, plan: one.from.plan, ready: one.from.ready, d: x } };
  };
  /** 叠成了不够产的几张都不要了（but 除外）。有够产的一张时 foldRun 说过了 */
  const told = (but) => plies.best || shortPlies(plies.poors, but);
  const folded = swap(plies.best);
  if (folded) return balanced(folded, d, p, id, line, spares);
  if (!d.cross && d.metrics?.height > MOST_ROWS) {
    const next = line && await shorter(d, p, id, line, spares);
    if (next && !cancelled.has(id)) {
      told();
      hub.lastLine = next;
      return judged(next.d, p, id, onStart);
    }
    // 只有叠好的贴得下：产量差一点也留下，照常试着多排几台。
    const near = swap(plies.near);
    told(near && plies.near);
    return near ?? { d, flow: null, line };
  }
  const flow = await (plies.best ? flowOf(d, p) : flat()); // 叠好的图用不上：先派的那几份已经扔了，重新试跑
  const mine = { d, flow, line };
  if (flow?.ok) {
    told();
    return balanced(mine, d, p, id, line, spares);
  }
  if (!flow || cancelled.has(id)) return mine;
  let other = null;
  try {
    other = await runnerUp(d, p, id, line, spares, { onStart });
  } catch (e) {
    if (!cancelled.has(id)) console.warn('[dsp-handcraft] 换一张出错：', e); // 手上这张还在，不能跟着丢
  }
  console.info(`[dsp-handcraft] 试跑只出到 ${Math.round(mine.flow.share * 1000) / 10}%，${OTHER_STAGE}：${other ? '够了' : '没有够的'}`);
  if (other) {
    told();
    skipped('原来那张', d, shortOf(flow.share));
    return other;
  }
  // 怎么换都不够：叠好的几张也留着比
  const poors = (plies.poors ?? (plies.near ? [plies.near] : [])).map((one) => {
    const { w: width, h: height, stats, share } = one.r;
    return { one, share, cost: layoutCost({ metrics: { width, height, belts: stats.belts }, tall: tallAs(d, height) }, p) };
  });
  const some = finalists(poors);
  for (const x of poors) if (!some.includes(x)) skipped('叠带', x.one.r, '不够产的太多，没轮到长时间量');
  return { ...mine, rest: some.map((x) => swap(x.one)).filter(Boolean) };
}

/**
 * 要多少出多少、几种一起出：平时的试跑每种只收要的那么多，看不出有多少拿多少时哪种会一直饿着。交的这张（x）再这样量一次，
 * 饿得厉害就从没挑中的里换一张哪种都不饿的，没有就换明显好一截的，照样叠一遍；都没有还交这张。大线不量：量一次要一两秒
 */
async function balanced(x, d, p, id, line, spares) {
  if (!feeds(p) || !line || cancelled.has(id)) return x;
  if (tooBigForEven(line.calc.units.reduce((n, u) => n + (u.labs ?? u.count), 0))) return x;
  const q = { ...p, strict: 1 }, now = await flowOf(x.d, q);
  if (!now) return x;
  x.line.least = Math.min(1, now.share); // 继续优化换上的不能比它饿（recheck.js）
  if (whyKeepEven(now) || cancelled.has(id)) return x;
  let one = null, least;
  try {
    one = await runnerUp(d, q, id, line, spares, { over: now.share });
    least = Math.min(1, one?.flow.share);
    // 叠的时候不能比平铺的少：没全够的按它出到的几成量
    const fold = one && !cancelled.has(id) && (await foldRun(one.d, { ...p, strict: least * (1 - FLOW_TIE) }, id, null, () => {})).best;
    if (fold) one = { ...one, d: foldedResult(one.d, p, fold) ?? one.d };
    const flow = one && !cancelled.has(id) && await flowOf(one.d, p); // 页面写的照平时那样量
    const no = one && whyNotEnough(flow);
    if (no && !cancelled.has(id)) skipped('换一张不饿的', one.d, `平时那样量${no}`);
    one = one && !no ? { ...one, flow, line: { ...one.line, d: one.d, least } } : null;
  } catch (e) {
    if (!cancelled.has(id)) console.warn('[dsp-handcraft] 换一张不饿的出错：', e);
    one = null;
  }
  console.info(`[dsp-handcraft] 有多少拿多少时最差的一种只有 ${Math.round(now.share * 1000) / 10}%：${one ? '换了一张' : '没有更好的'}`);
  if (one) skipped('原来那张', x.d, `最差的一种${shortOf(now.share)}`);
  return one ?? x;
}

/** 都判不够的几张（judged 给的，好几回的都在里面）：一起公平地量，交出得多的，差得很少的交布局好的。量不了的交头一张。备选补看后面几段又够了的先交 */
async function fairest(list, p, id) {
  const every = list.flatMap((x) => [x, ...(x.rest ?? []).map((y) => ({ ...y, q: x.q }))]).filter((x, i, a) => a.findIndex((y) => y.d.blueprint === x.d.blueprint) === i);
  const all = finalists(every.map((x) => ({ x, share: x.flow.share, cost: layoutCost(x.d, p) }))).map(({ x, cost }) => ({ ...x, cost }));
  const t = performance.now();
  const flows = await flowSteady(all, p, { off: () => cancelled.has(id) });
  if (!flows) return list[0];
  const got = all.map(({ cost, ...x }, i) => ({ x: { ...x, flow: flows[i] }, ok: flows[i].ok, share: flows[i].share, steady: flows[i].steady, cost }));
  const best = fairBest(got), top = Math.max(...got.map((x) => x.steady));
  best.x.flow.top = top; // 差得很少让掉的那点，「继续优化」也照最高的算，不会越换越少
  console.info(`[dsp-handcraft] ${every.length} 张都不够，挑 ${all.length} 张连着量（${((performance.now() - t) / 1000).toFixed(1)} 秒）：${got.map((x) => `${Math.round(x.steady * 1000) / 10}%`).join('、')}，用第 ${got.indexOf(best) + 1} 张`);
  for (const x of every) if (!all.some((y) => y.d === x.d)) skipped('都不够产', x.d, '不够产的太多，没轮到长时间量');
  for (const y of got) if (y !== best) skipped('都不够产', y.x.d, whyNotFair(y, best, top));
  return best.x;
}

/**
 * 再排时多放多少：整条按要的 1.05 倍算。要多少出多少的只加没产够的那几种（only，物品编号），缺多少补多少；
 * 补这么点、出成品的那道一台没多的，多半卡在它的分拣器上，前面的料再多也没用，还是多 5%。
 * had：大跨线图头一张整条线已经多排了几倍，接着往上加，够的几种也不退回去
 */
export function moreFor(p, flow, had = 1) {
  if (!p.even) return { spare: RETRY_SPARE };
  const { targets, frac } = goalsOf(p);
  const all = targets.map((t) => t.target), short = all.filter((_, i) => flow.goals?.[i]?.short), only = new Set(short.length ? short : all);
  const less = { spare: Math.min(RETRY_SPARE, had * (2 - flow.share)), ...(short.length && had === 1 ? { only: short } : null) };
  const count = (q) => plannedCalc(lineInput(q, targets, frac), q).units.reduce((n, u) => n + (only.has(u.itemId) ? (u.labs ?? u.count) : 0), 0);
  return count({ ...p, ...less }) > count(had > 1 ? { ...p, spare: had } : p) ? less : { ...less, spare: RETRY_SPARE };
}

/**
 * 只出一种成品、产量够的一张（best，seen 是 flowLook 看它的结果）：产量一阵多一阵少、半天才满产的，试出多放哪几台能稳（src/plan/calm.js），再排一张。
 * 真稳了、最差的那种开工先后也没少出、没大多少才换上，不然还是手上那张。
 * 再排的图走带不一样，又会轮到别的工序拖着：换上了还不稳的，照新图再追。没用上的，台数不动，换个种子排：
 * 台数一样，种子不同大小、稳不稳差很多。引力矩阵 120 八个种子里只有头一个大了 28%；150 头两个一个放不下监测器、一个到点才七成，第三个一直稳。
 * 返回 [这张, 看它的结果]
 */
async function calmer(best, seen, p, id, how) {
  // 等得越久，要越不稳才值得再排一张，等了 CALM_DRAW_MS 就不再开排下一张。头一回只看手上这张自己排了多久；后面的、头一张就多放过的（剩的不稳已经不多，再排只早一两分钟满产），从点「生成」算起
  const worth = (left, ms) => ms <= CALM_DRAW_MS && left >= CALM_START * Math.max(1, ms / CALM_WORTH_MS);
  const { rate } = seen, few = (x) => x.runs.slice(0, x.looks.length); // few：头四种开工先后
  const expect = seen.lamps > 0 || (p.calm?.length > 0 && p.beacon !== '0'); // 该有流速监测器：头一张就有；或者头一张就多放了几台（calm.js 的 ahead），带子挤，换个种子多半放得下
  const dark = (s) => expect && !s.lamps; // 该有却放不下
  let now = { best, seen, adds: p.calm ?? [], k: 0, left: unrestOf(few(seen), rate, seen.need), dark: dark(seen) }; // 手上这张：多放了哪几台，是第几个种子排的
  let lit = now.dark ? null : now, bare = lit ? null : now; // 放得下、放不下监测器的，各留最稳的一张
  const all = [now]; // 比过的几张
  const settled = () => now.dark && now.left < CALM_START; // 已经稳了，只差监测器
  const rough = () => Math.max(now.left, now.dark ? CALM_DARK : 0);
  let pick, adds, k, tried;
  // 加哪道都没用的，多放过几台（ahead、再排过的）、又放不下监测器或者很不稳，才换下一个种子；一般的不稳换种子也救不回，白等
  const hopeless = () => !pick && (!now.adds.length || (!now.dark && now.left < CALM_ROUGH));
  /** 这张该多放哪几台。已经稳了、只是放不下监测器的，台数不动 */
  const aim = async () => {
    how.tell(settled());
    const { looks, need, run } = now.seen, runs = few(now.seen), t = performance.now();
    pick = now.left < CALM_START ? null : await calmPick(looks, how.calc(now.adds), { item: looks[0].order.goals[0][0], rate, need, runs, was: unrestOf(runs, rate, need), run, off: () => cancelled.has(id), late: (n) => (performance.now() - t) * (1 + 1 / n) > CALM_PICK_MS });
    tried = Math.round(performance.now() - t);
    [adds, k] = pick ? [plus(now.adds, pick.adds), 0] : [now.adds, now.k + 1];
  };
  const say = (got) => console.info(`[dsp-handcraft] ${settled() ? '放不下流速监测器' : '产量不稳'}（${now.left.toFixed(2)}），试了 ${tried} 毫秒：${pick ? `多放 ${pick.adds.map(([r, n]) => `${RECIPES.get(r).name} ${n}`).join('、')}` : settled() ? '台数不动' : '加哪道都没用'}${got ? `，再排的${got}` : ''}`);
  try {
    for (let n = 0, aimed = null; n < CALM_DRAWS && worth(rough(), n || p.calm?.length ? how.used() : best.d.ms ?? 0) && !cancelled.has(id); n++, k++) {
      if (aimed !== now) (aimed = now, await aim());
      if (cancelled.has(id)) break;
      if (hopeless() || k >= CALM_SEEDS) {
        if (!pick) say();
        break;
      }
      const x = await redrawn(adds, k);
      if (cancelled.has(id)) break;
      const w = x && weigh({ now, lit, bare }, x);
      if (x) all.push(x);
      say(w ? `${w.how}（${x.left.toFixed(2)}）` : '没用上（不能用）');
      if (w) ({ now, lit, bare } = w);
    }
  } catch (e) {
    console.warn('[dsp-handcraft] 没压成产量的波动，用手上这张：', e); // 帮手线程中途坏了也不能把排好的丢了
  }
  const end = chosen(lit, bare);
  for (const x of all) if (x !== end) skipped('求稳再排', x.best.d, whyNotCalm(x, end));
  return [end.best, end.seen];
  /** 照这么多台、第 k 个种子排一张。手上那张和它都再看四种开工先后，免得碰巧。不能用的返回 null */
  async function redrawn(adds, k) {
    const got = await how.again(adds, k, settled());
    if (cancelled.has(id) || !got) return null;
    const no = whyNotEnough(got.flow) ?? whyNotCalmSize(layoutCost(got.d, p), layoutCost(best.d, p));
    if (no) return void skipped('求稳再排', got.d, no);
    const look = await flowLook(got.d, p, CALM_UPTO);
    if (!look) return void (cancelled.has(id) || skipped('求稳再排', got.d, '没看成稳不稳'));
    // 都派给看新图时的那批帮手：看手上这张时的那批，再排的半路可能坏过、换掉了。这回又坏了，只当这个种子没用上
    const both = async (x) => (x.runs.length > x.looks.length ? x.runs : [...x.runs, ...await Promise.all(otherSeeds(x.looks).map(look.run))]);
    const [old, mine] = await Promise.all([now.seen, look].map(both)).catch((e) => (console.warn('[dsp-handcraft] 再排的没看成：', e), []));
    if (!old?.every(Boolean) || !mine.every(Boolean)) return null;
    Object.assign(now, { seen: { ...now.seen, runs: old }, left: unrestOf(old, rate, now.seen.need), low: lasting(old, rate) }); // 多看了四种，都照八种的算
    return { best: got, seen: { ...look, runs: mine }, adds, k, left: unrestOf(mine, rate, look.need), low: lasting(mine, rate), dark: dark(look) };
  }
}

/** 出好的一张（d，lineRun 的结果）试跑，产不够就换一张、再不够就多留余量再排。结果多一个 flow */
export async function yieldGuard(d, p, id, targets, frac) {
  const given = p, kept = d.cross && p.calcCount; // 两块各自凑整，关了「冗余设计」也减不掉：告诉页面这张是照开着的排的
  if (d.cross) p = withExtras(p);
  if (p.even && d.cross) p = { ...p, loose: true };
  const asked = p;
  if (p.calcCount) {
    // 关了「冗余设计」的本来就可能不够：先量出得到几成，叠带、挑图都照这么多比，不再多排几台
    const first = await flowOf(d, p);
    if (first && !first.ok && first.share > 0) p = { ...p, low: first.share * (1 - FLOW_TIE) };
  }
  const t0 = performance.now() - (d.ms ?? 0);
  // 已经有一张能用的了：页面别再计时弹「还没排完」（app.js 见到 drawn 停表）
  if (!d.error && d.feasible && d.check?.ok && !cancelled.has(id)) self.postMessage({ type: 'progress', id, drawn: true });
  const est = (ms) => (performance.now() - t0 + ms) / 1000;
  let best = cancelled.has(id) ? { d, flow: null } : await judged(d, p, id, () => stageMsg(id, OTHER_STAGE, est(d.ms / 3), true));
  if (cancelled.has(id)) return { error: CANCELLED };
  /** 要交的一张。跨线图记着它是怎么排的，「继续优化」换种子重排（redraw.js） */
  const handed = (out) => {
    if (out.cross && !out.error) hub.lastLine = { id, p: given, d: out, n: 0, redraw: { p: best.q ?? p, targets, frac, tries: 0 } };
    return out;
  };
  if (!best.flow) {
    const out = best.d === d ? d : { ...best.d, ms: performance.now() - t0 };
    const how = { why: noRun(out, p), lean: p.calcCount };
    if (hub.lastLine?.id === id) mark(hub.lastLine.d, null, how); // 高过 50 行的，存着的那份是另一个对象（line.js 的 tallHigh）
    return handed(mark(out, null, how));
  }
  if (p.low) best.flow = (await flowOf(best.d, asked)) ?? best.flow;
  let draws = 0;
  /** 照 q 从头再排一张，judged 一遍；到点、出错、排不出都返回 null，手上那张还在 */
  const again = async (q, stage, ms) => {
    const rid = `${id}：${stage}${++draws}`; // 每次不同：上一张到点收掉的，别把下一张也当成取消
    hub.retry = { id, rid };
    const timer = setTimeout(() => cancelRun(rid), ms * RETRY_HARD);
    stageMsg(id, stage, est(Math.min(d.ms, ms * RETRY_HARD)), true);
    let got = null, next = null;
    const t = performance.now(), took = () => performance.now() - t;
    try {
      next = await lineRun(q, rid, targets, frac, ms);
      clearTimeout(timer);
      const no = whyNotHigh(next.tall, d.tall);
      if (no && !cancelled.has(rid)) skipped('再排一张', next, no, took());
      if (!no && !cancelled.has(rid)) got = { ...await judged(next, q, rid), q };
      waited(got?.d, took());
    } catch (e) {
      if (!cancelled.has(rid)) console.warn('[dsp-handcraft] 再排出错：', e); // 第一张还在，不能跟着丢
    }
    clearTimeout(timer);
    if (cancelled.has(rid) && !cancelled.has(id)) skipped('再排一张', next ?? '', '到点没做完', took());
    // 取消以后页面可能已经开排下一张：只收自己的
    if (hub.retry?.rid === rid) hub.retry = null;
    if (hub.activeId === rid) hub.activeId = id;
    return got;
  };
  const calm = best.flow.ok && p.even && !p.calcCount && !d.cross; // 多排过一次的不再为了稳又排一次
  if (!best.flow.ok && hub.engineWant === 'rust' && !p.calcCount) { // 半路关了「Rust 加速」：再排也量不出好坏
    await new Promise((go) => setTimeout(go)); // 没有帮手线程时让取消的消息进得来
    if (cancelled.has(id)) return { error: CANCELLED };
    const more = { ...p, ...moreFor(p, best.flow, d.cross?.spare) }, ms = retryMs(workMs(d));
    let got = await again(more, RETRY_STAGE, ms);
    if (got && !got.d.error && !(got.d.feasible && got.d.check?.ok) && !cancelled.has(id)) got = await again({ ...more, again: (p.again || 0) + FRESH_STEP }, RETRY_STAGE, ms) ?? got; // 排得完、不能用的：换一组随机数再排一回
    if (cancelled.has(id)) return { error: CANCELLED };
    console.info(`[dsp-handcraft] 试跑只出到 ${Math.round(best.flow.share * 1000) / 10}%，${RETRY_STAGE}：${got?.flow ? `${Math.round(got.flow.share * 1000) / 10}%` : '不能用'}`);
    if (got?.flow && !whyNotEnough(got.flow)) {
      for (const x of [best, ...(best.rest ?? [])]) skipped('原来那张', x.d, shortOf(x.flow.share), x === best ? d.ms : 0);
      best = got;
    } else {
      if (got && !got.flow) skipped('再排一张', got.d, '不能用');
      best = await fairest(got?.flow ? [best, got] : [best], p, id);
    }
    if (cancelled.has(id)) return { error: CANCELLED };
  }
  const t1 = performance.now();
  if (best.flow.ok) {
    let seen = await flowLook(best.d, p, CALM_UPTO);
    if (cancelled.has(id)) return { error: CANCELLED };
    if (seen && calm) {
      const how = { calc: (calm) => plannedCalc(lineInput(calm.length ? { ...p, calm } : p, targets, frac), p), again: (calm, k, settled) => again({ ...p, calm, ...(k ? { again: (p.again || 0) + CALM_AGAIN * k } : null) }, settled ? DARK_STAGE : CALM_STAGE, retryMs(workMs(d))), used: () => performance.now() - t0, tell: (settled) => stageMsg(id, settled ? DARK_STAGE : CALM_STAGE, est(d.ms + CALM_PICK_MS / 2), true) };
      [best, seen] = await calmer(best, seen, p, id, how);
    }
    if (cancelled.has(id)) return { error: CANCELLED };
    best.flow = longer(best.flow, seen?.runs);
    const lamp = lampOf(best.d, seen), left = shakyOf(seen);
    if (left != null) for (const x of [best.d, best.line?.d]) if (x) x[SHAKY] = left;
    if (lamp) for (const x of new Set([best.d, best.line?.d])) if (x) Object.assign(x, lamp); // 两边的图要是同一串，「继续优化」才接得上
  }
  hub.lastLine = best.line; // 「继续优化」接着页面上这张
  if (hub.lastLine) mark(hub.lastLine.d, best.flow, { lean: p.calcCount });
  return handed(mark({ ...best.d, ...(kept ? { kept } : {}), ms: performance.now() - t0, [CALM_TIME]: performance.now() - t1 }, best.flow, { lean: p.calcCount }));
}
