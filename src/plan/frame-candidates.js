// 一次 planFrame 的候选集。搜索结束先按形状去重，再将入围的布局交给收尾，最后按交付指标挑选。
// 历史排名、分带方案与硬罚倍率只属于本次排图。pushUp 会同步改动下一段搜索用的 routeOptions.penalty。
import { refineLanes } from './lane-cuts.js';
import { openKept } from './place.js';
import { spaceStats } from '../metrics/space.js';
import { DEFAULTS as ROUTE_DEFAULTS } from './route.js';
import { isLanky } from './layout/shared.js';
import { softKind } from './layout/score.js';
import { BELT_SLACK, FINISH_COUNT, PUSH_MAX } from './tuning-live.js';

/** 一段搜索收尾几个候选：合并以后的前几名 */
export const finishCountOf = (options) => options.finishCount ?? FINISH_COUNT;

export function frameCandidates(graph, options, routeOptions, target, pileAuto) {
  const allocations = new Map();
  const pool = (res, ro = routeOptions, refine = true, count = finishCountOf(options)) => {
    // 最好的那个（收尾合并过块）和存档里同一形状的那个往往是同一个布局，按尺寸和代价去重
    const seen = new Set();
    const list = [res, ...(res.candidates || [])].filter((c) => {
      const k = `${c.layout.width}x${c.layout.height}:${Math.round(c.layout.cost)}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    // 排版内核的候选带着队、行宽、站位、供电缝（seq…），下一段接力用（见 planFrame 的 warmOf）
    const cands = list.slice(0, count).map((c) => openKept(c, graph)).map(({ layout, rows, pads, blocks, streets, seq, W, bays, gaps, sprayRelay }) => ({ layout, rows, pads, blocks, streets, ...(seq ? { seq, W, bays, gaps } : {}), ...(sprayRelay ? { sprayRelay } : {}) }));
    // 退火产生的排法照常收尾。只把核过供需的备选一并交给同一套接站和末检。
    return refine ? cands.concat(refineLanes(graph, cands, ro, allocations)) : cands;
  };
  // 利用率只看地面占得满不满：一长条单行利用率也能不低，面积却大得多。
  // 所以没设宽 / 长 / 长宽比上限时，比 4:1 还瘦长的（lanky；长边不超过 64 格的小图不算，layout/shared.js 的 isLanky）不算达标，
  // 搜出来是这样的也加重面积再搜一轮（见 planFrame）
  const free = !routeOptions.maxWidth && !routeOptions.maxHeight && !routeOptions.maxAspect;
  const lanky = (L) => free && isLanky(L.width, L.height);
  // 只为找到未启用裁剪时同一批会交出的保底图，按原口径复原其排名。
  // 一旦确定原候选就只看交付实测，不把保底图的旧分数拿来判达标。
  const before = new WeakMap();
  const originalSpace = (L) => {
    if (!before.has(L)) before.set(L, spaceStats(L));
    return before.get(L);
  };
  /**
   * 卡在不能用时把卡住的那几种硬罚分加倍（relay.push，每段乘一次，封顶 PUSH_MAX 倍）：罚得比修它要多占的地还轻时，搜索会一直停在不能用的那张上。
   * 每张候选记着自己是按几倍搜出来的，比代价、看进步时换算到同一个倍数。排得出来了就改回原来的
   */
  let push = null;
  const plainPenalty = routeOptions.penalty;
  const repriced = (L, q, now = push) => {
    if (!options.relay?.push) return 0;
    let sum = 0;
    for (const x of L.penalties) {
      if (softKind(x.kind) && x.amount !== 0) continue;
      const n = now?.[x.kind] ?? 1;
      // 后处理才发现的（集装机放不下、没喷上、供不到电）罚分写的是 0，照这一种平时的罚分算
      sum += x.amount > 0 ? x.amount * (n / (q?.[x.kind] ?? 1) - 1) : (ROUTE_DEFAULTS.penalty[x.kind] ?? 0) * n;
    }
    return sum;
  };
  const pushUp = (L) => {
    if (!options.relay?.push || routeOptions.core === 'typeset' || (L.feasible && !push)) return;
    push = L.feasible ? null : { ...push };
    const kinds = new Set(L.feasible ? [] : L.penalties.filter((x) => !softKind(x.kind) || x.amount === 0).map((x) => x.kind));
    for (const k of kinds) push[k] = Math.min(PUSH_MAX, (push[k] ?? 1) * options.relay.push);
    if (push) routeOptions.penalty = { ...plainPenalty, ...Object.fromEntries(Object.entries(push).map(([k, n]) => [k, (plainPenalty?.[k] ?? ROUTE_DEFAULTS.penalty[k]) * n])) };
    else if (plainPenalty) routeOptions.penalty = plainPenalty;
    else delete routeOptions.penalty;
  };
  /**
   * 挑候选：先找代价最小的那个；传送带不超过它 (1 + BELT_SLACK) 倍的候选里，利用率达标的挑代价最小的，
   * 都不达标时挑「代价 + 8 × 差额」最小的（差额 = 达标还缺几格被占用的地）。
   */
  const choose = (list, reference = false) => {
    const ok = list.filter((c) => c.layout.feasible);
    const use = ok.length ? ok : list;
    const cost = ({ layout: L, push: q }) => L.finalCost + (reference ? 0 : L.space.edgeCost ?? 0) + (ok.length ? 0 : repriced(L, q));
    const base = use.reduce((a, b) => (cost(b) < cost(a) ? b : a));
    const slack = options.beltSlack ?? BELT_SLACK;
    const kept = use.filter((c) => c.layout.belts <= base.layout.belts * (1 + slack) + 1e-9);
    const short = (L) => {
      const s = reference ? originalSpace(L) : L.space;
      return Math.max(0, target * (s.exBelt != null ? s.area : L.area) - s.usedCells);
    };
    if (reference && short(base.layout) <= 0) return base;
    const met = kept.filter((c) => short(c.layout) <= 0);
    if (met.length) return met.reduce((a, b) => (cost(b) < cost(a) ? b : a));
    return kept.reduce((a, b) => (cost(b) + 8 * short(b.layout) < cost(a) + 8 * short(a.layout) ? b : a));
  };

  // 放宽以后搜出来的候选记着按几台集装机排的（挑中这样一张时在规划细节里说一句）
  const markPile = (list, items) => {
    if (pileAuto && items) for (const x of list) x.pileModel = Math.min(...items.map((q) => q[1]));
    if (push) for (const x of list) x.push = push;
    return list;
  };

  return { pool, lanky, choose, originalSpace, pushUp, repriced, markPile };
}
