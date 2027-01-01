// 网页后台（web/src/worker.js）的一段：一张图的限制跟着图走。
// 高纬度贴不下（tall，页面写「只能贴在赤道附近」）、压扁过（squash，长宽比有上限）、几座站缺翘曲器，都是排的时候定下的，
// 换上的图要照样守、照样写。换图的（runner.js、recheck.js）都问 heir。
// 守不守得住照 src/plan/pick.js 的 whyNotHeir。「贴得下的不换成贴不下的」另有两处自己先筛（runner.js 挑备选、judge.js 再排一张），问的是同一个 whyNotHigh。
import { whyNotHeir } from '../../../src/plan/pick.js';
import { CROSS_ROWS, SQUASH_KEEP } from '../../../src/plan/tuning-live.js';
import { FROM } from './describe.js';
import { aspectCap, beltZoneOf } from './params.js';
import { hub } from './state.js';

/** 「共享翘曲器」时有几座站接不上翘曲器带、也没有空格自己存（stations.js 记的） */
export const dryStations = (plan) => plan?.layout.missingWarpers?.length ?? 0;

/** 手上的 d 贴不下时，换成 rows 行的还写不写：矮到贴得下了就不写，不然行数照新的 */
export const tallAs = (d, rows) => (d.tall && rows > CROSS_ROWS ? { ...d.tall, rows } : undefined);

/** 头一张定下了限制（more：tall 或 squash）：交给页面的和存给「继续优化」的那份一起写上 */
export function withLimits(d, more) {
  const line = hub.lastLine;
  if (line && line.d.blueprint === d.blueprint) line.d = { ...line.d, ...more };
  return { ...d, ...more };
}

/** x 顶替手上的 d，守不住 d 的哪条限制；都守得住是 null。first：点「生成」时换的 */
export function whyNoHeir(x, d, p, { first = false } = {}) {
  const { width, height } = x.metrics, dry = (y) => dryStations(y[FROM]?.plan);
  return whyNotHeir({ width, height, dry: dry(x) }, { tall: d.tall, squash: d.squash, dry: dry(d) }, { high: beltZoneOf(p) === 'high', most: aspectCap(p) ?? SQUASH_KEEP, first });
}
/** x 顶替手上的 d：守得住 d 的限制就返回带上限制的 x，守不住返回 null */
export function heir(x, d, p, how) {
  if (whyNoHeir(x, d, p, how)) return null;
  const { tall, squash, ...rest } = x, high = tallAs(d, x.metrics.height);
  return { ...rest, ...(d.squash ? { squash: d.squash } : null), ...(high ? { tall: high } : null) };
}
