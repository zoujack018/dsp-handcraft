// 网页后台（web/src/worker.js）的一段：切不切得成块、几台、一个星球放不放得下。
import { HIGH_FIT, HIGH_FIT_LABS, HIGH_SURE, PLANET_FROM, PLANET_FROM_HIGH, PLANET_MOST, RING_FIT, RING_SURE, WHOLE_AREA, WHOLE_FIT, WHOLE_TIGHT } from '../../../src/plan/tuning-live.js';
import { sprayOf } from '../line-tech.js';
import { part } from '../parts.js';
import { goalsOf } from './goals.js';
import { lineInput, plannedCalc, zoneOf } from './params.js';
import { hub } from './state.js';
import { currentPool } from './threads.js';

/** 全球里的产线全靠 Rust 引擎排，没下下来、编不成时写这句（新版没有「Rust 加速」开关了，别叫人去开） */
export const NO_ENGINE = '排图程序没下载下来，刷新页面再试。';
/** 不能切块排的原因（一句话，玩家看得懂的），能切是空串。loose：整条排不成、拿切块兜底的，感应塔、2013 分拣器也行，平常照旧不切。前面接上「这么大的产线」「全球的产线」再写（big-note.js 的 needSay） */
export function bigReason(p, loose = false) {
  const { targets, frac } = goalsOf(p);
  if (p.layout === 'tower' || p.layout === 'flat' || frac.ej.goal) return '要用「整条产线」。';
  if (frac.on && frac.isGoal) return '重氢别选分馏塔阵列。';
  if (!targets.every((t) => t.rate > 0)) return '每分钟产量需要是正数。';
  if (!p.station) return '要接星际站。';
  if (p.station !== 'ils') return '要用星际站。';
  if (String(p.belt) !== '3') return '要用极速传送带。';
  if (!(loose ? [2013, 2014] : [2014]).includes(Number(p.sorter))) return '要用集装分拣器。';
  if (!(loose ? ['tesla', 'substation'] : ['substation']).includes(p.power)) return '要用卫星配电站。';
  if (hub.engineWant !== 'rust') return '要打开「Rust 加速」。';
  if (hub.tablet || /Android|iPhone|iPad|Mobile/.test(self.navigator?.userAgent ?? '')) return '手机、平板上排不了。';
  const pool = currentPool();
  if (pool === false || (pool ? pool.tried && !pool.ok : hub.threads < 2 || !hub.helperUrl)) return '这个浏览器排不了。';
  return '';
}
/** 换哪几样设置就能切块排 { station, belt, sorter, power }，只列要换的；换了也切不了的、本来就切得了的是 null */
export function bigNeeds(p) {
  const need = Object.fromEntries(Object.entries({ station: 'ils', belt: '3', sorter: '2014', power: 'substation' }).filter(([k, v]) => String(p[k] ?? '') !== v));
  return Object.keys(need).length && !bigReason({ ...p, ...need }) ? need : null;
}
/** 整条线几台工厂，和预告写的是同一个数 */
export const machinesIn = (calc) => calc.units.reduce((n, u) => n + (u.labs ?? u.count), 0);
export const lineMachines = (p, targets, frac) => machinesIn(plannedCalc(lineInput(p, targets, frac), p));
/** 要多少出多少改过台数、分带的，给关着的那份参数；没改过的（关着排也一样）、没开的返回 null */
export function plainOf(p, targets, frac) {
  if (!p.even) return null;
  const { even, ...q } = p;
  // 研究站顶上少放几座（labs）不影响排法
  const of = (x) => { const c = plannedCalc(lineInput(x, targets, frac), x); return JSON.stringify([c.units.map(({ labs, ...u }) => u), c.flows]); };
  try {
    return of(p) === of(q) ? null : q;
  } catch {
    return null; // 算不出产线的，照原来那句报
  }
}
/** 整条线怎么切：预告和生成要的是同一份，记着最近那次（百来种物品的线切一次要一两秒）。全球里整条带的（p.whole）多一项 full：大约占一圈的几成 */
let bigCutMemo = null;
export function bigCut(p) {
  const { targets, frac } = goalsOf(p);
  const input = lineInput(p, targets, frac, null);
  const high = zoneOf(p) === 'high';
  const fold = p.fold !== '0'; // 勾了「禁用叠带」的更宽
  const whole = !!p.whole;
  const key = JSON.stringify([input, high, fold, whole]);
  if (bigCutMemo?.key === key) return bigCutMemo;
  const big = part('big');
  const cut = big.cutLine(input, high ? { max: big.HIGH_MAX } : {}), { between } = cut;
  const blocks = whole ? big.scaleBlocks(input, cut.blocks, 1, wholeLimits(p, high)) : cut.blocks;
  const spray = sprayOf(p).level;
  for (const b of blocks) b.area = big.estimateArea(b.calc, b.n, spray);
  return (bigCutMemo = { key, input, frac, blocks, between, copies: blocks.reduce((n, b) => n + b.n, 0), width: big.guessWidth(blocks, high, fold), high, labs: high && blocks.some((b) => big.crowded(b.calc)), ...(whole ? { full: big.guessFull(blocks, high, fold) } : null) });
}
/** 整条带的一份多大：同平常的大图，估出来占地太大的再多分几份 */
export const wholeLimits = (p, high) => ({ ...(high ? { max: part('big').HIGH_MAX, tight: WHOLE_TIGHT } : null), area: WHOLE_AREA, spray: sprayOf(p).level });
/** 一个星球最多做这次的 k 成：写成一句话。只做一样的写每分钟多少，往小取两位数 */
export function fullText(p, k) {
  const { targets } = goalsOf(p);
  const most = targets.length === 1 ? `最多约 ${roundDown(targets[0].rate * k)}/分` : `最多约这次的 ${k < 0.1 ? roundDown(k * 100) : Math.floor(k * 100)}%`;
  if (p.whole) return `这里放不下，${most}。`; // 全球里的一块地方
  return zoneOf(p) === 'high' ? `高纬度放不下，${most}。选赤道能放更多。` : `一个星球放不下，${most}。`;
}
/** 往小取两位有效数字 */
const roundDown = (x) => {
  const unit = 10 ** (Math.floor(Math.log10(x)) - 1);
  return Number((Math.floor(x / unit + 1e-9) * unit).toPrecision(2));
};
/**
 * 这条线一个星球放不放得下：放得下是空串，放不下是给玩家看的一句话，预告标红、点了也不排。
 * 按切成块、叠好、拼起来估的宽算；切不了块的（没用星际站、没开 Rust……）整条排只会更宽，也照这个算
 */
export function planetFull(p, machines) {
  if (p.whole) { // 拉满的排到装得下为止，不拦；照写的产量排的，差得远才拦
    const { full } = p.grow === '1' ? { full: 0 } : bigCut(p);
    return full > WHOLE_FIT ? fullText(p, 0.97 / full) : '';
  }
  if (p.layout === 'flat' || !(machines >= (zoneOf(p) === 'high' ? PLANET_FROM_HIGH : PLANET_FROM))) return '';
  const k = Math.min(1, PLANET_MOST / machines);
  let cut;
  try {
    cut = cutPart(p, k);
  } catch (e) {
    if (e.partsFailed) throw e; // 那块代码没下下来：照「请重试」处理
    return ''; // 切不出来就估不了，照旧排
  }
  const fit = !cut.high ? RING_FIT : cut.labs ? HIGH_FIT_LABS : HIGH_FIT;
  return cut.width <= fit ? '' : lessText(p, cut, k);
}
/** 只做这次的 k 成怎么切。只做一样的照写出来的那个整数算 */
function cutPart(p, k) {
  const { targets } = goalsOf(p), one = targets.length === 1;
  return bigCut({ ...p, targets: targets.map((t) => ({ target: t.target, rate: one && k < 1 ? roundDown(t.rate * k) : t.rate * k })) });
}
/** 放不下的，照估的宽说最多做多少。cut 是做 k 成的切法 */
function lessText(p, cut, k) {
  // 少做一点能不能放下：每种块至少要一份，宽不照着产量降，算出来的再估一遍
  const sure = cut.high ? HIGH_SURE : RING_SURE;
  let { width } = cut;
  for (let i = 0; i < 5; i++) {
    k *= i ? Math.min(0.95, sure / width) : sure / width;
    ({ width } = cutPart(p, k));
    if (width <= sure) return fullText(p, k);
  }
  return `要做的东西太多，${cut.high ? '高纬度放不下。选赤道能放更多。' : '一个星球放不下。少做几样。'}`;
}
/**
 * 排完才知道比一圈宽，说最多做多少。ring 是照拼出来的宽算还能做几成。
 * 有宇宙矩阵那种块的不照它：每回拼出来的宽差很多，同一条线填 45,000 说的比填 50,000 的还多（用户 12/31）；照估的宽说，估宽过 HIGH_SURE 的填多少都对得上。没过的估着放得下，说不出更小的数，还照拼出来的宽
 */
export function wideText(p, cut, ring) {
  return cut.labs && cut.width > HIGH_SURE ? lessText(p, cut, 1) : fullText(p, ring);
}
