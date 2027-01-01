// 一张图查过什么，分三样记在 d.checks 上，后台写、页面和继续优化读：
//   fit 贴不贴得下去（独立检查）；carry 带子送不送得过来（排的时候算的）；run 试跑过产量够不够。
// 每样是 { is, why }，is 四种：OK 过了、BAD 没过、NONE 没测、NA 不适用；没测、不适用的 why 写为什么。
// 没测和过了是两回事。d.flow 只是试跑出来的数，没试跑就没有；够不够、测没测都问这里，别看 d.flow 是不是空的。
export const OK = 'ok', BAD = 'bad', NONE = 'none', NA = 'na';

/** why 的几种。没测：engine 试跑要的 Rust 引擎没载上，off 关着引擎（玩家关的，或者取不到、页面改回了 JS），kind 这张量不了（有试跑不认得的建筑、产量太低），cut 没跑完，held 手上那张引擎没到、没测过，换上的也没测（继续优化），
 *  lean 关着「冗余设计」排的、没按运力加台，lost 后台漏写了。不适用：unfit 图本身不能用，never 这种排法不查这一样（阵列、一塔一物、无带不试跑；DSQ 那边整个没有） */
const fitOf = (d) => ({ is: d.feasible !== false && d.check?.ok !== false ? OK : BAD });

/** 一整条产线（跨线图也是）：三样一起写上，返回 d。flow 是试跑的数，没试跑成的给 null、why 说为什么；lean：关着「冗余设计」排的 */
export function mark(d, flow, { why = 'lost', lean = false } = {}) {
  if (d.error) return d;
  const fit = fitOf(d), unfit = fit.is === BAD && { is: NA, why: 'unfit' };
  const carry = d.cross?.lack?.length ? { is: BAD } : lean ? { is: NONE, why: 'lean' } : { is: OK };
  const run = flow ? { is: flow.ok ? OK : BAD } : { is: why === 'never' ? NA : NONE, why };
  if (flow) d.flow = flow;
  d.checks = { fit, carry: unfit || carry, run: flow ? run : unfit || run };
  return d;
}

/** 切块拼的大图：试跑是一块一块做的，short 是没够的那几块 [{ name, share 出到几成，没量成的是 null }]。块之间走物流站，没有带子要算 */
export function markBig(d, short) {
  const run = !short.length ? { is: OK } : short.some((x) => x.share > 0) ? { is: BAD } : { is: NONE, why: 'kind' };
  d.checks = { fit: fitOf(d), carry: { is: NA, why: 'never' }, run };
  return d;
}

/** 交图前补齐（dispatch.js 的 deliver）：阵列、一塔一物、无带不试跑，写不适用；整条产线该在量的时候写好，漏了的写没测，不当通过 */
export function sealed(d) {
  if (!d || d.error || d.checks || (d.blueprint == null && d.text == null)) return d; // 继续优化没换图的只回 improve
  if (!d.array && d.blueprint != null) return mark(d, null);
  const never = { is: NA, why: 'never' };
  d.checks = { fit: d.array || d.blueprint != null ? fitOf(d) : never, carry: never, run: never }; // 无带的分拣器两头悬空，独立检查不认这种，它报的不算
  return d;
}

const run = (d) => d?.checks?.run.is ?? NONE;
/** 试跑过了没有（够不够另说） */
export const tested = (d) => run(d) === OK || run(d) === BAD;
/** 试跑过，产量不够 */
export const falls = (d) => run(d) === BAD;
/** 该试跑、没试跑成：够不够不知道 */
export const untested = (d) => !!d && run(d) === NONE;
/** 没试跑过、又有理由担心带子送不过来，页面出牌子：算出过线带不够的；关着「冗余设计」、引擎没到所以没试跑的（量不了的、关着引擎的不算） */
export const thin = (d) => !tested(d) && (d?.checks?.carry.is === BAD || (d?.checks?.carry.is === NONE && ['engine', 'held'].includes(d.checks.run.why)));
/** 能不能写「检查通过」：贴得下去，试跑过了，或者不用试跑、带子也没查出不够 */
export const passes = (d) => d?.checks?.fit.is === OK && !falls(d) && !untested(d) && !thin(d);
