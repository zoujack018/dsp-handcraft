// 只出一种成品的线稳不稳（用户 12/29：150 引力矩阵的产量在检测线上下穿）。台数往上取整以后，有的小工序正好开满，一点富余没有：
// 开工时欠下的、半路耽误的，后面补不回来，存料攒不起来，产量就一阵多一阵少，半个多小时才满产。多放一台就好，但多放哪道要看这张图：
// 每道都多放又费又不一定稳（220 道常见的题，1376 台，灯还会红 11 张）。所以照试跑里谁在等谁的料往回追：成品等量子芯片，量子芯片等位面过滤器，
// 一直追到自己不等料、开满了的那道，就是它拖着。把它的机器调快一台的份，网络不动，再跑一遍，稳了就照这么多台再排。
// 多排一次要时间，只有真不稳的才做，十张里不到一张。
import { RECIPES } from '../gamedata.js';
import { num } from './steady.js';
import { CALM_ACT, CALM_AHEAD, CALM_FROM, CALM_GAIN, CALM_LASTING, CALM_LONG, CALM_MINUTES, CALM_MOST, CALM_ONCE, CALM_PER_MACHINE, CALM_SHARE, CALM_SOON, CALM_START, CALM_STUCK, CALM_TIGHT, CALM_UPTO } from './tuning.js';

const PART = 5; // 分：引擎报 lows 的一段（rust/crates/flow/src/sim.rs 的 PART）
const BIN = 0.25; // 分：curve 的一格
const IDLE = 0.02; // 等料的工夫不到这么多，算自己不等料

/** 从开工起连着跑 CALM_MINUTES 分钟，不因为够了就停。spans 是流速监测器的统计时长（帧）：报每 5 分钟里最少过了几个 */
export const lookTasks = (tasks, spans) => tasks.map((t) => ({ ...t, order: { ...t.order, from: [0], minutes: CALM_MINUTES, enough: 9, lamps: spans } }));

/** 另外四种开工先后：换图之前两张都多看几种，免得碰巧 */
export const otherSeeds = (looks) => looks.map((t) => ({ ...t, order: { ...t.order, seed: t.order.seed + looks.length } }));

/** 各种开工先后里最差的那种，末尾一刻钟平均出到几成：有的图碰上某种先后会一直卡在九成多，平均看不出来 */
export const lasting = (runs, rate) => Math.min(...runs.map((r) => r.curve[0].slice(-15 / BIN).reduce((a, n) => a + n, 0) / 15 / rate));

/** 第几分钟满产。引擎攒够 100 个才报得准，每分钟不到 3 个的 40 分钟里攒不够：第 10 分钟起平均出够了，就当早满了。没满的是 null */
const FULL = 0.98;
const filled = (run, rate) => run.full ?? (early(run, rate) >= FULL ? 0 : null);
/** 第 10 分钟起平均出几成 */
function early(run, rate) {
  const curve = run.curve[0].slice(CALM_FROM / BIN);
  return curve.reduce((a, n) => a + n, 0) / (curve.length * BIN) / rate;
}

/** 从第几段（5 分钟一段）起算满产以后：开工那一段、满产那一段不算。看完还没满、满了剩不下一段的是 null；转起圈提早停的，最后一段就是以后的样子 */
export function settled(run, rate) {
  const full = filled(run, rate), n = run.lows[0][0].length, k = full == null ? n : Math.max(CALM_FROM / PART, Math.ceil(full / PART) + 1);
  return k < n ? k : full != null && n < CALM_MINUTES / PART ? n - 1 : null;
}

/** 一种开工先后有多不稳，0 是稳：前 40 分钟少出的、满产晚的、满产以后灯会红的。need 是灯绿要几个（照 spans 头一种） */
export function unrest(run, rate, need) {
  const lows = run.lows[0][0].slice(CALM_FROM / PART), red = lows.filter((n) => n < need).length / lows.length;
  return Math.max(0, 0.99 - early(run, rate)) * 10 + Math.max(0, (filled(run, rate) ?? 60) - CALM_SOON) / 40 + red / 2;
}
export const unrestOf = (runs, rate, need) => runs.reduce((a, r) => a + unrest(r, rate, need), 0) / runs.length;

/** 图里的工厂归到哪道工序：[{ recipeId, n 几台, use 要开到几成, ids 是网络里第几台, last 是出成品的 }] */
export function steps(net, calc, item) {
  const key = (takes, gives) => JSON.stringify([takes, gives]), by = new Map();
  for (const u of calc.units) {
    const r = RECIPES.get(u.recipeId), k = key(r.inputs.map((x) => [x.id, x.count]), r.outputs.map((x) => [x.id, x.count])), x = by.get(k);
    if (x) Object.assign(x, { exact: x.exact + u.exact, need: x.need + num(u) });
    else by.set(k, { recipeId: u.recipeId, exact: u.exact, need: num(u), ids: [], takes: r.inputs.map((x) => x.id), gives: r.outputs.map((x) => x.id), last: r.outputs.some((q) => q.id === item) });
  }
  for (const [i, f] of net.facs.entries()) by.get(key(f.takes, f.gives))?.ids.push(i);
  return [...by.values()].filter((x) => x.ids.length).map((x) => ({ ...x, n: x.ids.length, use: x.exact / x.ids.length }));
}

/** 这几道（adds：[配方, 多几台]）多放以后的网络：不重排，把那道的机器调快 */
export function faster(net, list, adds) {
  const facs = [...net.facs];
  for (const [recipeId, more] of adds) {
    const s = list.find((x) => x.recipeId === recipeId);
    for (const i of s.ids) facs[i] = { ...facs[i], speed: Math.round((facs[i].speed * (s.n + more)) / s.n) };
  }
  return { ...net, facs };
}
/** 两份「多几台」合起来 */
export const plus = (adds, more) => more.reduce((all, [id, n]) => (all.some((x) => x[0] === id) ? all.map((x) => (x[0] === id ? [id, x[1] + n] : x)) : [...all, [id, n]]), adds);
const many = (adds) => adds.reduce((a, x) => a + x[1], 0);

/** 谁拖着：从成品起照「等哪种料」往回追，返回 [[配方, 占几成]]，多的在前。等的是外面送来的料、绕回来的不算。前面的都有富余、成品那道自己开满的，就是它 */
export function culprits(runs, list) {
  const lack = new Map(list.map((s) => {
    const n = s.takes.map((_, i) => runs.reduce((a, r) => a + s.ids.reduce((b, k) => b + r.idle[k][2 + i], 0), 0));
    const all = runs.reduce((a, r) => a + s.ids.reduce((b, k) => b + r.idle[k].reduce((c, x) => c + x, 0), 0), 0) || 1;
    return [s, n.map((x) => x / all)];
  }));
  const root = new Map();
  const follow = (s, part, path) => {
    const want = lack.get(s), from = s.takes.map((id, i) => ({ part: want[i], by: list.find((x) => x !== s && x.gives.includes(id)) })).filter((x) => x.by && x.part > 0 && !path.includes(x.by));
    const sum = from.reduce((a, x) => a + x.part, 0);
    if (part < 0.02) return;
    if (!s.last && sum < IDLE) return void root.set(s, (root.get(s) ?? 0) + part);
    for (const x of from) follow(x.by, (part * x.part) / sum, [...path, s]);
  };
  for (const s of list) if (s.last) follow(s, 1, []);
  const found = [...root].filter(([s]) => s.use >= CALM_TIGHT).sort((a, b) => b[1] - a[1]);
  return (found.length ? found : list.filter((s) => s.last && s.use >= CALM_TIGHT).map((s) => [s, 1])).map(([s, part]) => [s.recipeId, part]);
}

/**
 * 不稳的一张（looks 是 lookTasks，runs 是它们的结果，was 是现在多不稳）该多放哪几道。run 跑一份活。返回 { adds: [[配方, 多几台]], left 还剩多不稳 }，没有明显有用的返回 null。
 * 一回把拖得最多的几道各加一台再跑一遍，稳了就停；加了好几台的，再看哪几台去掉也一样稳。
 * 连着两回没少掉多少（剩的多过 CALM_STUCK）的，多半是一长串都正好开满，加了前一道就轮到下一道，一道一道追不到头（引力矩阵 360 有十几道）：
 * 开满的几道一起各加一台，出成品的那道除外（加了会多出）；一起加也治不住的就算了。这十几台都用得上，分份去掉都会变差，不用再减。
 * off 是取消了；late(k) 是追过 k 回、再追一回就超时了，照手上最好的
 */
export async function calmPick(looks, calc, { item, rate, need, runs, was, run, off = () => false, late = () => false }) {
  const { net } = looks[0], list = steps(net, calc, item), costOf = (x) => x.left + CALM_PER_MACHINE * many(x.adds);
  const go = async (adds, part = looks) => {
    const mine = faster(net, list, adds), got = await Promise.all(part.map((t) => run({ ...t, net: mine })));
    return got.every(Boolean) ? { adds, runs: got, left: unrestOf(got, rate, need) } : null;
  };
  let now = { adds: [], runs, left: was }, best = now, k = 0, stuck = 0; // stuck：连着几回没起色。只一回的，常常是同一道还差一台
  for (; stuck < 2 && now.left > CALM_ACT && !(k && late(k)); k++) {
    const found = culprits(now.runs, list), more = found.filter(([, part]) => part >= found[0][1] * CALM_SHARE).slice(0, CALM_ONCE).map((x) => [x[0], 1]);
    if (!more.length) break;
    const before = now.left;
    now = await go(plus(now.adds, more));
    if (off() || !now) return null;
    if (costOf(now) < costOf(best)) best = now;
    stuck = now.left > before * CALM_STUCK ? stuck + 1 : 0;
  }
  if (stuck > 1 && best.left > CALM_ACT && !late(k)) {
    const all = list.filter((s) => !s.last && s.use >= CALM_TIGHT).map((s) => [s.recipeId, 1]), got = all.length ? await go(all) : null;
    if (off()) return null;
    if (got && costOf(got) < costOf(best)) return enough(got, was);
  }
  if (best.adds.length > 1 && !late(k)) {
    const some = looks.slice(0, 2), tries = await Promise.all(best.adds.map((x) => go(best.adds.filter((y) => y !== x), some)));
    const base = unrestOf(best.runs.slice(0, 2), rate, need), needed = best.adds.filter((_, i) => !tries[i] || tries[i].left > base + CALM_PER_MACHINE);
    const less = !off() && needed.length < best.adds.length && needed.length ? await go(needed) : null;
    if (less && costOf(less) <= costOf(best)) best = less;
    if (off()) return null;
  }
  return enough(best, was);
}
/**
 * 排之前就看得出多半不稳的（引力矩阵，中间工序十几道都开满），头一张就给开满的几道各多放一台，省得白排。
 * 返回 [[配方, 1]]，别的成品、开满的不是 CALM_LONG 这么多道、多放的过了 CALM_MOST（小线上一道才两三台，多一台就多一截）、台数太多的是 null
 */
export function ahead(calc, item) {
  if (!CALM_AHEAD.includes(item)) return null;
  const by = new Map();
  for (const u of calc.units) {
    const x = by.get(u.recipeId) ?? { exact: 0, n: 0, last: RECIPES.get(u.recipeId).outputs.some((q) => q.id === item) };
    by.set(u.recipeId, { ...x, exact: x.exact + u.exact, n: x.n + num(u) });
  }
  const full = [...by].filter(([, x]) => !x.last && x.exact / x.n >= CALM_TIGHT), all = [...by.values()].reduce((a, x) => a + x.n, 0);
  return full.length >= CALM_LONG[0] && full.length <= CALM_LONG[1] && full.length <= all * CALM_MOST && all <= CALM_UPTO ? full.map(([id]) => [id, 1]) : null;
}

/**
 * 新排的一张 x 怎么用。now 是正照着追的，lit、bare 是放得下、放不下流速监测器的里最稳的（可以没有）。每张 { left 多不稳, low 最差的开工先后末尾出几成（lasting）, dark 该有监测器却放不下 }。
 * 有监测器的只和有监测器的比，别因为有张放不下的更稳就不要它。放不下的：还不稳就照它接着追，稳了还照原来那张换种子，看放不放得下。返回新的 { now, lit, bare } 和 how（怎么样，写进控制台）
 */
export function weigh({ now, lit, bare }, x) {
  const lasts = (y) => x.low >= Math.min(CALM_LASTING, y.low), better = (y) => x.left <= y.left - CALM_GAIN && lasts(y);
  if (!x.dark && (lit ? better(lit) : better(now) || (x.left < CALM_START && lasts(now)))) return { now: x, lit: x, bare, how: '能用' };
  if (x.dark && better(now)) return { now: x.left >= CALM_START ? x : now, lit, bare: bare?.left <= x.left ? bare : x, how: '放不下监测器' };
  return { now, lit, bare, how: '没用上' };
}

/** 再排了几回，最后用哪张：lit 是放得下流速监测器里最稳的（可以没有），bare 是放不下的里最稳的。lit 还不稳、bare 的不稳少一半以上，才舍得丢监测器 */
export const chosen = (lit, bare) => (!lit || (bare && lit.left >= CALM_START && bare.left <= lit.left / 2) ? bare : lit);

/** 稳得够多才值得再排一张 */
const enough = ({ adds, left }, was) => (adds.length && left <= was - Math.max(CALM_GAIN, was / 4) ? { adds, left } : null);
