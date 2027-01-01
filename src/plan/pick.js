// 挑图的规矩：手上有一张、又来了一张，换不换。
// 只看数：给几张图的大小、产量，whyNot 开头的回不换的原因（进控制台和测试集的结果，不上页面），该换回 null。排图、试跑、线程、计时、取消都在 web/src/worker/ 里。
// 点「生成」和点「继续优化」的取舍故意不同，各写一段，别合成一份：生成时不够产也总要交一张，为了救产量许大一点；继续优化手上已经有一张，是为了变小，一格都不许大。
import { MOST_ROWS } from '../emit/tall.js';
import { LAT_BANDS } from '../gamedata.js';
import { CALM_BIGGER, CALM_GAIN, CALM_LASTING, CALM_START, CROSS_ROWS, EVEN_SWAP_BELOW, EVEN_SWAP_GAIN, EVEN_SWAP_UPTO, FLOW_FINALISTS, FLOW_TIE, FOLD_LOOSER, RUNNER_MAX } from './tuning-live.js';

const pct = (share) => `${Math.round(share * 1000) / 10}%`;
/** 试跑不够的那句。没给几成的、粗跑没跑成的（算 0），写没量出来 */
export const shortOf = (share) => (share > 0 ? `试跑只出到 ${pct(share)}` : '没量出产量');

// ---- 两边都用：都不够产时比谁出得多 ----

/** 不够的几张（{ share 平时那次出到几成, cost 占地加带子 }）太多时挑几张去公平地量：平时出得最多的一张，再加 cost 最小的，先后不变 */
export function finalists(list) {
  if (list.length <= FLOW_FINALISTS) return list;
  const top = list.reduce((a, b) => (b.share > a.share ? b : a));
  const small = list.filter((x) => x !== top).sort((a, b) => a.cost - b.cost).slice(0, FLOW_FINALISTS - 1);
  return list.filter((x) => x === top || small.includes(x));
}

/** 一张的长时间产量（steadyOf 的 share）比手上最高的低不到 FLOW_TIE 的，算产得一样多 */
export const asMuch = (share, top) => share >= top - FLOW_TIE;

/** 几张都判不够、都公平量过的图（steady 是长时间产量，cost 是占地加带子）交哪张：产得最多的；算一样多的里面留 cost 小的，还一样留前面的 */
export function fairPick(list) {
  const top = Math.max(...list.map((x) => x.steady));
  return list.filter((x) => asMuch(x.steady, top)).reduce((a, b) => (b.cost < a.cost ? b : a));
}

// ---- 两边都用：换上的图守不守得住手上那张的限制（heir.js） ----

/** 高纬度贴得下的不换成贴不下的（tall 是贴不下）。从头再排的、别处先筛备选的也守这条 */
export const whyNotHigh = (tall, was) => (tall && !was ? '高纬度贴不下' : null);
/** 缺翘曲器的站（dry）不能更多：图小一点，换来一座站没有翘曲器，不划算 */
export const whyNotDry = (dry, was) => (dry > was ? '多一座缺翘曲器的站' : null);
/**
 * x 是换上的 { width, height, dry }，was 是手上的 { tall 贴不下, squash 压扁过, dry }。high 选了高纬度；most 压扁过的长宽比上限；
 * first 点「生成」时换的，不比缺翘曲器的站，头一张出什么图照旧
 */
export function whyNotHeir({ width, height, dry }, was, { high, most, first }) {
  if (height > MOST_ROWS) return '哪里都贴不下';
  if (was.squash && Math.max(width / height, height / width) > most) return '比长宽比的上限还细长';
  return whyNotHigh(high && height > CROSS_ROWS, was.tall) ?? (first ? null : whyNotDry(dry, was.dry));
}

// ---- 点「生成」 ----

// 1. 带子上下叠完留哪张（fold/many.js）。cost 都是占地加带子

/** 叠好的一张比平铺的（roof）省才要，一样大也不要 */
export const whyNotFold = (cost, roof) => (cost < roof ? null : '不比平铺的省');
/** 叠成的几张先试跑哪张，头一张够产的就交：小的先（cost 里弯也加价）；一样大的要先排出来的（at），谁先叠完跟电脑快慢走，不能拿来定 */
export const foldFirst = (a, b) => a.cost - b.cost || a.at - b.at;
/** 换着走法再走出来的顶不顶替原来那张 */
export const whyNotRoll = (cost, was) => (cost < was ? null : '换着走法没更省');
/** 都不够产再叠一遍，每张当场试跑：够的里面留最省的，least 是手上那张的，一张都没有时是平铺的 */
export const whyNotAgain = (cost, least) => (cost < least ? null : '不比手上的省');
/** 都不够产时留出得多的，一样多留先来的。was 没有就是头一张 */
export const outdoes = (share, was) => !(was >= share);
// 备选还要过 whyNotDry 才叠

// 2. 不够产，从没挑中的备选里换一张（runner.js 的 runnerUp）

/**
 * 备选能不能看：size 占地加带子，was 手上那张的，最多大一成；high 是高纬度、手上贴得下的，不换成贴不下的（rows 图高）。
 * 挑的时候只看得到没收尾的大小，做好了照交出去的样子再比一次，那回不给 rows（贴不贴得下由 heir.js 看）
 */
export function whyNotRunner({ size, was, rows = 0, high = false }) {
  if (!(size <= was * RUNNER_MAX)) return '比手上的大太多';
  return whyNotHigh(high && rows > CROSS_ROWS, false);
}
/** 粗跑、跑满四次都照它看：够产才换。量不了的 flow 是空的 */
export const whyNotEnough = (flow) => (flow?.ok ? null : shortOf(flow?.share));
/** 第 4 处按有多少拿多少量，看最差的一种：不用出满，比手上那张的（over）好一截就行 */
export const whyNotEven = (share, over) => (share >= Math.min(1, over + EVEN_SWAP_GAIN) ? null : `最差的一种${shortOf(share)}`);
/** 第 4 处各张都量完再排先后：出得多的先，差得很少算一样多，照原来的先后（小的在前） */
export const evenFirst = (a, b) => Math.round(b / FLOW_TIE) - Math.round(a / FLOW_TIE);

// 3. 太高，哪里都贴不下，换头一张贴得下、检查过了的备选（runner.js 的 shorter）。不限大小和产量

/** 宽 w、高 h 的图哪里都贴不下的原因，贴得下是 null */
export const whyNoPlace = (w, h) => (!(h <= MOST_ROWS) ? '还是太高' : !(w <= LAT_BANDS[0].cells) ? '比赤道一圈还宽' : null);

// 4. 几种成品一起出、要多少出多少：有多少拿多少时有一种老是饿着，换张不饿的（judge.js 的 balanced）。挑哪张备选是第 2 处的 whyNotEven、evenFirst

/** 要不要量哪种饿着：大线不量，量一次要一两秒。machines 台数，一座研究站算一台 */
export const tooBigForEven = (machines) => machines > EVEN_SWAP_UPTO;
/** 量完了，不找别的图的原因。flow 是有多少拿多少那次 */
export const whyKeepEven = (flow) => (flow.ok ? '都不饿' : flow.share >= EVEN_SWAP_BELOW ? `最差的一种也有 ${pct(flow.share)}` : null);

// 5. 还不够产，多排 5% 再来一张（judge.js 的 yieldGuard）：够产（whyNotEnough）就换，不管大小，只要不是换成贴不下的（whyNotHigh）；不够的交给第 6 处一起比

// 6. 怎么都不够产，几张公平地量过（judge.js 的 fairest），交哪张。每张 { ok 后面几段又够了的, share 平时出到几成, steady 长时间出到几成, cost 占地加带子 }

/** 又够了的先交；都不够照 fairPick */
export const fairBest = (list) => {
  const good = list.filter((x) => x.ok);
  return fairPick(good.length ? good : list);
};
const lessOf = (steady) => `长时间${shortOf(steady)}，有出得更多的`;
/** x 没交、交了 best 的原因。top 是量到最高的一张 */
export function whyNotFair(x, best, top) {
  if (best.ok && !x.ok) return shortOf(x.share);
  return x.ok || asMuch(x.steady, top) ? '出得一样多，不比交的那张省' : lessOf(x.steady);
}

// 7. 只出一种成品，产量一阵多一阵少，多放几台再排，稳得多才换（judge.js 的 calmer）。先要够产（whyNotEnough）、贴得下（whyNotHigh）

/** 占地加带子最多大两成 */
export const whyNotCalmSize = (cost, was) => (cost <= was * CALM_BIGGER ? null : '比手上的大太多');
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
/** x 没交、交了 end 的原因 */
export function whyNotCalm(x, end) {
  if (x.dark && !end.dark) return '放不下流速监测器';
  if (x.low < Math.min(CALM_LASTING, end.low)) return '最差的开工先后出得更少';
  return x.left > end.left ? '没有交的那张稳' : '没稳多少';
}

// 8. 南北两块的大图不够产，换手里的备选（cross-fold.js 的 judgeDense）：头一张够产的（whyNotEnough）就用，都不够的连手上这张交给第 6 处比

/** 都不够时多看一段的那张：头一段出得最多的，一样多留先来的。没有是 null */
export const mostOf = (list, shareOf) => (list.length ? list.reduce((a, b) => (shareOf(b) > shareOf(a) ? b : a)) : null);

// 9. 南北两块的图，两半各叠各的再接回去（cross-fold.js 的 tighten）。叠完够产（whyNotEnough）才用

/** x、was 叠完的、平铺的：{ cost 占地加带子, frame 两块合起来的外框, area 占地, used 用掉的格子（打磨省下的带子照占着算） } */
export function whyNotCrossFold(x, was) {
  if (x.cost >= was.cost || x.frame > was.frame) return '没变小';
  return x.used / x.area < was.used / was.area - FOLD_LOOSER && x.area - x.used > was.area - was.used ? '叠完空地多了' : null;
}
/** 电网比平铺的多了几张，就是哪里断开了 */
export const whyNotNets = (nets, was) => (nets > was ? '电网断开了' : null);

// ---- 点「继续优化」 ----

// 10. 接着手上这张搜出来的几张（recheck.js 的 checkMore）。还要守得住手上的限制（whyNotHeir）

/** 查过的几张换上哪张，照次序给。有够的（falls 是试跑不够；没试跑的不算不够）：cost 占地加带子最小的；都不够照 fairPick，那里的 tidy 竖着的加价。一样大都留前面的 */
export function bestMore(list) {
  const good = list.filter((x) => !x.falls);
  return good.length ? good.reduce((a, b) => (b.cost < a.cost ? b : a)) : fairPick(list.map((x) => ({ x, cost: x.tidy, steady: x.steady }))).x;
}
/** x 没换上、换上了 best 的原因。top 是都不够时量到最高的一张 */
export const whyNotBest = (x, best, top) => (x.falls && !best.falls ? shortOf(x.share) : x.falls && !asMuch(x.steady, top) ? lessOf(x.steady) : '不比换上的那张省');
/** 上下叠完的比平铺的省才用，不然就查平铺的 */
export const whyNotFolded = (cost, flat) => (cost < flat ? null : '叠完不比平铺的省');
/** 再和手上的比大小。folded 手上那张叠过带：不比它省就不换；strict 占地一格都不许大 */
export function whyNotSmaller(x, now, { folded, strict }) {
  if (folded && x.cost >= now.cost) return '不比手上的省';
  return strict && x.area > now.area ? '占地比手上的大' : null;
}
/** 然后看平时的试跑。ok：手上那张够产，或者这回已经有一张够的了。都不够的回 null，接着比长时间的产量（whyNotAsMuch） */
export const whyNotKeep = (flow, ok) => (!flow || (!flow.ok && ok) ? shortOf(flow?.share) : null);
/** 产得不能比手上的（was）少。都不够时比长时间的产量；几种一起出的另比有多少拿多少时最差的一种 */
export const whyNotAsMuch = (share, was) => (asMuch(share, was) ? null : `只出到 ${pct(share)}，手上的出到 ${pct(was)}`);

/**
 * 只出一种成品的，再看稳不稳：手上那张稳，不换成明显更晃的（用户 12/30：头一张多放机器换来的稳，点一次就没了）。left、was 是新的、手上的多不稳（calm.js 的 unrestOf，0 是稳），was 没有就是没看过，不比。
 * 晃得不到 CALM_START 的都算稳，点「生成」时也不会为它再排；手上的本来就晃，不更晃就行
 */
export const whyNotShaky = (left, was) => (was != null && left >= CALM_START && left > was + CALM_GAIN ? `产量比手上的晃（${was.toFixed(2)} → ${left.toFixed(2)}）` : null);

// 11. 整张重排一回、连备选一起叠完的（recheck.js 的 checkWhole）：占地不许大，还要更省。再往下同第 10 处（也比稳不稳），产量按严的来

export const whyNotWhole = (x, now) => whyNotSmaller(x, now, { folded: true, strict: true });

// 12. 南北两块的图，换个种子整张重排（redraw.js 的 another）

/**
 * 先看大小：占地加带子（cost）更小，别的都不许变差。area 占地, frame 两块合起来的外框, uneven 宽的那块是窄的几倍, long 太长, dry 缺翘曲器的站。
 * 用户要两块一样宽，更不齐的再小也不要（同首次出图的 crossline.js pickRound）
 */
export function whyNotRedraw(x, now) {
  if (!(x.area <= now.area)) return '占地比手上的大';
  if (!(x.frame <= now.frame)) return '外框比手上的大';
  if (!(x.uneven <= now.uneven)) return '两块更不一样宽';
  if (x.long && !now.long) return '太长';
  return whyNotDry(x.dry, now.dry) ?? (x.cost < now.cost ? null : '不比手上的省');
}
/** 再看试跑，够产的最后比稳不稳（whyNotShaky）：falls 不够产, tested 试跑过, lack 算出过线带不够的, share 出到几成。两张都不够的回 null，接着比长时间的产量（whyNotAsMuch） */
export function whyNotRun(x, now) {
  if (x.falls) return now.falls ? null : shortOf(x.share);
  if (x.tested) return null;
  return now.tested ? '没试跑成' : x.lack ? '过线的带子不够' : null;
}
