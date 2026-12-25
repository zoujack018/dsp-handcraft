// 跨线图先估后排（plan/crossplan.js 的 aim）：排之前把每种分法、每个宽度估一遍，从估得最好的排起，排完按实际的高改估计，再排不出更好的就停。
//
// 为什么：只限最高行数时，每块自己挑面积省的排法，常常只用二十来行、排成两三百格长的一条；原来的 balanceCross 再把另一块拉长去配它，
// 整张越配越扁，还要反复补排七八轮（用户 2026/12/14 看了 684×31 + 55×9 那张：「太细长了吧,不建议这样」）。
// 估高用 height-search.js 的 stripHeight（固定配方先后断行，不布线，一次不到 0.1 毫秒），比按占地面积估准。
import { calculateLine } from './calculate.js';
import { buildGraph } from './graph.js';
import { spectralOrder } from './typeset.js';
import { stripHeight, stationRows, STRIP_SLACK, EDGE } from './height-search.js';
import { LANKY_RATIO } from './layout/shared.js';
import { crossAspect, crossFrame, pickRound } from './crossline.js';

/**
 * 还没排过的块：实际高当成 stripHeight 的几倍。27 条高纬线排出来中位是 1.4（四分之一不到 1.25），行数封着时能压得更矮，取低一点；
 * 取 1.4 比过，用时反而多一成半、面积不变。排过以后照那一块实际的倍数改，最多算到 SLACK_MAX（排得特别松的多半是没排好，不是这条线本来就高）
 */
const SLACK = STRIP_SLACK;
const SLACK_MAX = 1.55;
/** 按 SLACK 哪种分法占满一圈都放不下时，再按这个倍数看一遍（排得最紧的一成才到）：还放不下就是真放不进这两条带，不排了 */
const SLACK_MIN = 1.1;
/** 估的行数不超过那条带的几成才排：估矮了要整块重排，比估高了贵得多。线北只有 25 行，三行工厂刚好，不留 */
const ROOM = { south: 0.92, north: 1 };
/** 两块照多宽排：比估的最窄宽放一点余量（倍数、格数），正好给最窄的，断行常排不出来 */
const HINT = [1.05, 3];
/** 两块宽差到这么多倍就加价（用户 2026/12/10：两块一样长优先，「偏差小可以」）：每多一倍加几成 */
const EVEN = 1.25;
/** 排成的一轮够不够好：两区够齐、不是长条，不用再排别的宽度、分法 */
export const goodRound = (r) => r.ratio <= EVEN && crossAspect(r) <= LANKY_RATIO;
const UNEVEN_COST = 0.5;
/** 试的宽度：最窄放得下的这么多倍 */
const WIDER = [1, 1.08, 1.17, 1.27, 1.4, 1.6];
/** 先按最窄的宽粗算每种分法，最好的这几种再细估（二十几种分法全细估要半秒） */
const REFINE = 6;
/** 按组分估出来最好的也比这还扁（或者放不下）时，加上两块各做一部分的分法（crossline.js 的 splitHalves）：线北做几成 */
const HALVES_AT = 3.6;
const HALVES = [0.2, 0.23, 0.26, 0.29, 0.32, 0.35, 0.38];
/** 组数多过这么多的不这样分：线北 25 行只排得下三行工厂，二十来组挤进去通道不够（五个目标 19 组的那条四轮全排不成） */
const HALVES_GROUPS = 12;
/** 各做各的排不成一次，这类分法都加几成价，让按组分的有机会 */
const HALVES_BAD = 1.25;
/** 排不成一次加一成价（多半是宽度没给对，换个宽度）；同一种分法第二次起每次加这么多：毛病多半和宽度无关（比如一直喷涂机放不下），换分法 */
const FAIL_AGAIN = 1.5;
/** 多过线一种物品当成外框大几成：带子多、接不上的机会也多 */
const CROSS_COST = 0.02;
/** 估的长宽比超过它就开始罚（排出来常比估的扁一点，LANKY_RATIO 以内才算数） */
const ASPECT_SOFT = 3;
/** 手里有能用的以后，估的要比它好这么多才再排一轮 */
const WORTH = 0.93;

/** 一块大约排几行工厂（线南 50 行、线北 25 行放得下的）：估高不分行，格子够宽的行排紧的（graph.js 的 tight）按这几行摊成平均间距 */
const TYPICAL_ROWS = { south: 7, north: 3 };
function evenPitch(g, side) {
  if (!g.tight) return g;
  const R = TYPICAL_ROWS[side];
  const f = Math.max(0, Math.min(1, (side === 'south' ? R - g.tightFrom : g.tightFrom) / R)); // 有几成的行排紧
  return { ...g, pitch: 1 / (f / g.tight.pitch + (1 - f) / g.pitch), trailing: f * g.tight.trailing + (1 - f) * g.trailing };
}

/** 一块的估高：at(w) 是工厂行排 w 列宽时的 { h: stripHeight, w: 一样矮的最窄宽度 } */
export function heights(input) {
  const graph = buildGraph(calculateLine(input));
  const groups = new Map(graph.groups.map((g) => [g.id, evenPitch(g, graph.rowSide)]));
  const queues = [graph.groups.map((g) => g.id), spectralOrder(graph)].map((ids) => ids.map((id) => groups.get(id)));
  const widest = Math.ceil(Math.max(...graph.groups.map((g) => g.pitch + g.trailing)));
  const memo = new Map();
  const strip = (w) => {
    if (!memo.has(w)) memo.set(w, w < widest ? Infinity : Math.min(...queues.map((q) => stripHeight(q, w))));
    return memo.get(w);
  };
  return {
    graph,
    strip,
    at(width) {
      const w = Math.max(1, Math.floor(width));
      const h = strip(w);
      if (!Number.isFinite(h)) return { h, w };
      let lo = widest - 1;
      let hi = w;
      while (hi - lo > 1) {
        const m = (lo + hi) >> 1;
        if (strip(m) <= h) hi = m;
        else lo = m;
      }
      return { h, w: hi };
    },
  };
}

/** 一块里这么多座物流站以内估高不另外算 */
const FREE_STATIONS = 3;

/** 竖长的也加一点价（用户要横的，16:9）：宽高比到这么多就不加 */
const ASPECT_WIDE = 1.2;

/** 外框算多少分，越小越好：外框的面积，过线的物品多、太扁、竖长、两块宽差得多的加价 */
const scoreOf = (frame, rows, ratio, crossing) => {
  const a = frame / rows;
  return frame * rows * (1 + CROSS_COST * crossing) * Math.max(1, a / ASPECT_SOFT, (ASPECT_WIDE / a) ** 0.3) * (1 + UNEVEN_COST * Math.max(0, ratio - EVEN));
};
/** 排出来的一轮算多少分（没拼成的是无穷大） */
const scoreOfRound = (r) => (r.ok ? scoreOf(r.width, r.areas.south.y + r.areas.north.y, r.ratio, r.crossing.length) : Infinity);

/**
 * 先估后排。choices：能选的分法（crossline.js 的 candidatesOf 的项），splitOf(k) 给那种分法的两块，inputOf(split, part) 给一块的计算器输入。
 * stationsOf(split, part, graph)：这块大概要几座物流站，不给按一座。
 * halves(f)：两块各做一部分、互不相连的分法（splitHalves），按组分排不方正时才用；不给就不用。
 * planOne(split, i) 排一轮，同 balanceCross；split.aim 是两块工厂行各排多宽 { south, north }（各自的格），i 大于 0 时带 split.again。
 * 最多排 rounds 轮；怎么分都放不进两条带时一轮都不排（rounds 是空的）。返回同 balanceCross：{ rounds, best, why, starved }，rounds 的 shape 是 null、aim 是那轮的宽、predicted 是排之前估的
 */
export async function aimCross(choices, splitOf, planOne, { line, inputOf = (split, part) => split[part].input, stationsOf = () => 1, halves = null, rounds = 4, log = () => {} }) {
  const r = line.south.cells / line.north.cells;
  const caps = { south: line.south.rows * ROOM.south, north: line.north.rows * ROOM.north };
  const armOf = (split) => {
    const est = { south: heights(inputOf(split, 'south')), north: heights(inputOf(split, 'north')) };
    const stations = { south: stationsOf(split, 'south', est.south.graph), north: stationsOf(split, 'north', est.north.graph) };
    return { split, est, stations, slack: { south: SLACK, north: SLACK }, tried: [], bad: 1, fails: 0 };
  };
  const arms = choices.map((c) => armOf(splitOf(c.k)));
  /** 一块排 w 格宽时物流站占几行。三座以内多半贴着块边就放下了，不算（算的话站少的线排得偏宽，除带利用率平均低一点） */
  const siteRows = (arm, part, w) => (arm.stations[part] > FREE_STATIONS ? stationRows(arm.stations[part], w) : 0);
  /** 一块排 w 格宽、工厂行 h 行时估的高，连物流站占的 */
  const tall = (arm, part, h, w) => h * arm.slack[part] + siteRows(arm, part, w);
  /** 一块总共 w 格宽时估的高 */
  const rowsAt = (arm, part, w) => tall(arm, part, arm.est[part].strip(Math.floor(w - EDGE)), w);
  /** 两块都排 W 格宽（线南的格）时行数够不够 */
  const roomy = (arm, W) => rowsAt(arm, 'south', W) <= caps.south && rowsAt(arm, 'north', W / r) <= caps.north;
  /** 这种分法两块都排 W 格宽时估的两区 */
  const guess = (arm, W) => {
    const s = arm.est.south.at(W - EDGE);
    const n = arm.est.north.at(W / r - EDGE);
    const hs = tall(arm, 'south', s.h, s.w + EDGE);
    const hn = tall(arm, 'north', n.h, n.w + EDGE);
    const f = crossFrame({ x: s.w + EDGE, y: hs }, { x: n.w + EDGE, y: hn }, line);
    return { W, key: `${s.h} ${n.h}`, south: { x: s.w + EDGE, y: Math.round(hs) }, north: { x: n.w + EDGE, y: Math.round(hn) }, ...f, score: scoreOf(f.width, hs + hn, f.ratio, arm.split.crossing.length) * arm.bad };
  };
  /** 这个宽度排过没有：估的行数一样的算排过，除非那次没排成、这次宽出一成以上 */
  const tried = (arm, g) => arm.tried.some((t) => (t.ok ? t.key === g.key : g.W < t.W * 1.1 && (t.key === g.key || g.W > t.W * 0.95)));
  /** 这种分法最窄要多宽，和照这个宽粗算的分（不找一样矮的最窄宽度，便宜）；多宽都放不下返回 null */
  const narrowest = (arm) => {
    let lo = 8;
    let hi = line.south.cells;
    if (!roomy(arm, hi)) return null;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (roomy(arm, m)) hi = m;
      else lo = m;
    }
    const rows = rowsAt(arm, 'south', hi) + rowsAt(arm, 'north', hi / r);
    return { arm, W: hi, score: scoreOf(hi, rows, 1, arm.split.crossing.length) * arm.bad };
  };
  /** 这种分法估得最好的、还没排过的宽度 */
  const bestOf = ({ arm, W }) => {
    let best = null;
    for (const f of WIDER) {
      const g = guess(arm, Math.min(line.south.cells, Math.round(W * f)));
      if (tried(arm, g)) continue;
      if (!best || g.score < best.score) best = g;
    }
    return best && { arm, ...best };
  };
  /** 粗算最好的几种分法里细估最好的 */
  const pickNext = () => {
    const byScore = (a, b) => a.score - b.score;
    return arms.map(narrowest).filter(Boolean).sort(byScore).slice(0, REFINE).map(bestOf).filter(Boolean).sort(byScore)[0];
  };
  const flat = (g) => !g || g.width / (g.south.y + g.north.y) > HALVES_AT;
  if (halves && flat(pickNext())) for (const f of HALVES) {
    const split = halves(f);
    if (split.north.groups.length <= HALVES_GROUPS) arms.push(armOf(split));
  }
  if (!pickNext()) for (const arm of arms) arm.slack = { south: SLACK_MIN, north: SLACK_MIN };
  const done = [];
  /** 分最低的那轮；一轮都没拼成时照 pickRound 挑拼出来了的 */
  const bestRound = () => {
    const ok = done.filter((x) => x.ok).sort((a, b) => scoreOfRound(a) - scoreOfRound(b))[0];
    return ok ?? done[pickRound(done)] ?? null;
  };
  let why = null;
  /** 排出来的分比估的高几倍（排成了的几轮取几何平均，不到 1 算 1）：估的总是偏好，比手里那张好不好要先乘上它 */
  const bias = () => {
    const rs = done.filter((x) => x.ok);
    return rs.length ? Math.max(1, Math.exp(rs.reduce((a, x) => a + Math.log(scoreOfRound(x) / x.predicted.score), 0) / rs.length)) : 1;
  };
  const starved = () => done.filter((x) => x.result?.cross?.starved).length >= 2 && done.some((x) => x.ok);
  for (let i = 0; i < rounds; i++) {
    const next = pickNext();
    const b = bestRound();
    if (b?.ok && goodRound(b)) why = `两区宽比 ${b.ratio.toFixed(2)}，不超过 ${EVEN}`;
    else if (!next) why = '没有别的宽度、分法可试';
    else if (b?.ok && next.score * bias() > WORTH * scoreOfRound(b)) why = '估的没有比手里那张好多少的';
    else if (starved()) why = '已有能用的，另外两轮都有带子供不够，不再换';
    if (why) break;
    const { arm, W } = next;
    const wide = W * HINT[0] + HINT[1];
    const aim = { south: Math.round(wide) - EDGE, north: Math.max(4, Math.round(wide / r) - EDGE) };
    log(`先估：${arm.split.rates ? `两块各做各的，线南 ${+arm.split.rates.south.toFixed(1)}/分、线北 ${+arm.split.rates.north.toFixed(1)}/分` : `线北取前 ${arm.split.k} 组`}，两块都排 ${W} 格宽（线南的格），估 ${next.south.x}×${next.south.y}、${next.north.x}×${next.north.y}，${(next.width / (next.south.y + next.north.y)).toFixed(1)}:1`);
    const split = { ...arm.split, aim, ...(i ? { again: true } : null) };
    const result = await planOne(split, i);
    const areas = result?.areas?.south && result?.areas?.north ? result.areas : null;
    const f = areas ? crossFrame(areas.south, areas.north, line) : { width: Infinity, bbox: Infinity, sum: Infinity, ratio: Infinity };
    const ok = !!(result?.ok && areas && result.seam?.ok !== false);
    arm.tried.push({ W, key: next.key, ok });
    done.push({ k: split.k, share: split.share, crossing: split.crossing, split, result, predicted: next, ok, areas, ...f, chosen: false, aim });
    // 按排出来的高改这种分法两块的倍数。没排成的当成估矮了
    for (const part of ['south', 'north']) {
      const block = result?.blocks?.[part];
      if (!block) continue;
      const got = (block.height - siteRows(arm, part, block.width)) / arm.est[part].strip(Math.max(1, Math.round(block.width - EDGE)));
      if (Number.isFinite(got)) arm.slack[part] = block.feasible === false ? Math.max(arm.slack[part] * 1.1, Math.min(got, SLACK_MAX)) : Math.min(SLACK_MAX, Math.max(1, got));
      else if (block.feasible === false) arm.slack[part] *= 1.1;
    }
    if (!ok) arm.bad *= ++arm.fails > 1 ? FAIL_AGAIN : 1.1;
    if (!ok && arm.split.rates) for (const x of arms) if (x.split.rates) x.bad *= HALVES_BAD;
  }
  why ??= `排了 ${rounds} 轮`;
  const best = bestRound();
  if (best) best.chosen = true;
  return { rounds: done, best, why, starved: starved() };
}
