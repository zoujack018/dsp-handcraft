// 跨 46.8° 线的图叠带：沿线剪开（seam.js），两半各派给帮手线程叠（line.js 的 foldLine），挑一对接回去。
// 只叠、只挑，查和试跑归调用方（accept）：网页后台 web/src/worker/cross-fold.js
import { FOLD_CROSS_PAIRS as PAIRS, FOLD_CROSS_SEEDS as SEEDS, FOLD_CROSS_SEEN as SEEN, FOLD_SEED } from '../tuning-live.js';
import { blueprintStats } from '../../metrics/blueprint.js';
import { fromStr, openBlueprint, pack } from '../../vendor/codec/parser.js';
import { cutSeam, facing, joinSeam, stationsFit } from './seam.js';

/**
 * 头一步：剪开、两半都派出去叠着。选项同 foldCross，cut 是已经剪开的（cutSeam 给的）。
 * 多半就交的那张可以先派，等它的时候接着检查、出码，挑定了再把返回的交给 foldCross（going）往下做。
 * 返回 { cut（剪不开的只有它，带 why）, plain 两半平铺的, both 两半各叠成了哪几张（Promise）, lay、seeds、late 再叠一回用的 }
 */
export function layCross(str, { run, sprayed, size = 1, ms = Infinity, most = ms, check = [], watch = null, costOf, cut = cutSeam(str) }) {
  if (cut.why) return { cut };
  // 第一回叠和头一对不看，后面的重叠、再查一对都要还有时间（没有帮手时两半是一张接一张叠的）
  const late = ((end) => () => performance.now() > end)(performance.now() + most * (size > 1 ? 1 : 2));
  const plain = cut.sides.map(({ bp }) => bp);
  const packed = plain.map(pack);
  const lay = async (a, doors, seeds) => {
    const jobs = seeds.map((seed) => run({
      kind: 'fold', str: packed[a], sprayed: sprayed?.[a], high: true, side: { north: !!a, rows: plain[a].areas[0].size.y, doors }, seed, ms, most,
      lanky: true, maxRows: plain[a].areas[0].size.y, check: check[a], watch, trial: false, goals: [],
    }));
    const got = await Promise.all(jobs);
    const all = got.flatMap((r) => (r.ok ? r.all : [])).map((x) => ({ ...x, cost: costOf(x.stats) })).sort((p, q) => p.cost - q.cost);
    return { all, why: got.find((r) => !r.ok)?.why };
  };
  const seeds = Array.from({ length: Math.max(1, Math.min(SEEDS, size >> 1)) }, (_, i) => FOLD_SEED + i);
  const both = Promise.all([0, 1].map((a) => lay(a, cut.sides[a].doors, seeds)));
  both.catch(() => {}); // 没挑中的、取消了的没人等
  return { cut, plain, both, lay, seeds, late };
}

/**
 * str 两区的蓝图（还没放信标、监测器的；蓝图码、解开的都行）。
 *   run(task) 派一份活（tasks.js），size 几个帮手, ms 每半最多叠多久, most 一张都没走通时最多多久
 *   check [线南, 线北] 独立检查的选项, watch 成品是哪样（进站那条带给流速监测器留一格）, costOf({ area, belts… }) 挑小的
 *   clear([线南, 线北] 叠好的两半) 接回去隔着线的建筑碰不碰：碰的跳过去，不算试过一对
 *   accept(接好的蓝图, { area, usedCells, belts, saved }) 查、试跑，不行就回一句原因，接着看下一对
 *   going 先派好的（layCross 给的），不给就现派
 * 返回 { bp, stats, halves: [[宽, 高], [宽, 高]] }；不成的返回 { why }
 */
export async function foldCross(str, { clear = () => true, accept, going = null, ...opts }) {
  const { cut, plain, lay, seeds, late, both: laid } = going ?? layCross(str, opts);
  if (cut.why) return cut;
  const { costOf } = opts;
  const both = await laid;
  if (both.every((x) => !x.all.length)) return { why: `线南${both[0].why}，线北${both[1].why}` };
  // 过线的高度都没换，叠不成的那半照原样接
  const flat = plain.map((one) => {
    const stats = blueprintStats(one);
    return cut.moved ? [] : [{ bp: one, w: one.areas[0].size.x, h: one.areas[0].size.y, stats, cost: costOf(stats), saved: 0, untried: [] }];
  });
  both.forEach((x, a) => x.all.length || x.all.push(...flat[a]));
  const bad = both.findIndex((x) => !x.all.length);
  if (bad >= 0) return { why: `${bad ? '线北' : '线南'}${both[bad].why}` };
  const open = (x) => (x.bp ??= fromStr(x.str));
  const sumOf = ([s, n]) => s.cost + n.cost;
  const pairs = ([S, N]) => S.flatMap((s) => N.map((n) => [s, n])).sort((p, q) => sumOf(p) - sumOf(q));
  const fits = (list) => list.filter((pair) => stationsFit(pair.map(open)));
  let list = fits(pairs(both.map((x) => x.all)));
  if (!list.length) {
    // 站横着挪了，隔着线挨得太近：线南照旧，线北照线南的站在哪再叠一次
    const [south] = both[0].all;
    if (!late()) list = fits(pairs([[south], (await lay(1, facing(cut.sides[1].doors, plain[1], open(south)), seeds)).all]));
  }
  // 两半都叠的配不上，再看只叠一半的
  const half = fits([...pairs([both[0].all, flat[1]]), ...pairs([flat[0], both[1].all])].filter((x) => x.some((one, a) => one !== flat[a][0]))).sort((p, q) => sumOf(p) - sumOf(q));
  if (!list.length && !half.length) return { why: '隔着线的站太近' };
  let why;
  let tried = 0;
  for (const pair of [...list.slice(0, SEEN), ...half.slice(0, SEEN)]) {
    if (tried === PAIRS || (why && late())) break;
    const sum = (k) => pair[0].stats[k] + pair[1].stats[k];
    const stats = { area: sum('area'), usedCells: sum('usedCells'), belts: sum('belts'), beltCells: sum('beltCells'), saved: pair[0].saved + pair[1].saved };
    if (!clear(pair.map(open))) {
      why ??= '隔着线的建筑碰上了';
      continue;
    }
    const bp = joinSeam(cut, pair.map(open));
    tried++;
    why = await accept(bp, stats);
    if (!why) return { bp, stats, halves: pair.map((x) => [x.w, x.h]), untried: [...new Set(pair.flatMap((x) => x.untried))].sort((a, b) => a - b) };
  }
  return { why };
}
/** 两区加起来的占地、占着的格、带子几节，同 foldCross 的 stats。cut 同 layCross */
export function crossStats(str, cut = cutSeam(str.areas ? str : openBlueprint(str))) {
  if (cut.why) return null;
  const [s, n] = cut.sides.map(({ bp }) => blueprintStats(bp));
  return { area: s.area + n.area, usedCells: s.usedCells + n.usedCells, belts: s.belts + n.belts, beltCells: s.beltCells + n.beltCells };
}
