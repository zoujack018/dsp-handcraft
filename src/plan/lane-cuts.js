// 两个引擎交回的排法都在这里复用。只重走候选，不把按台分配的枚举放进每一步退火。
import { splitPlan } from './split-plan.js';
import { DEFAULTS, route, productCapOf } from './route.js';
import { BELT_SPEED, realItem } from '../gamedata.js';
import { itemPileCap, canShareBelt } from './piling.js';
import { TOL } from './layout/shared.js';
import { auditFlow } from './flow-audit.js';
import { validate } from './validate.js';

const quota = (f, graph) => f.consumers.filter(c => c.to !== 'OUT').map(c => {
  const n = graph.byId.get(c.to).count;
  return { gid: c.to, n, d: c.rate / n };
});

// 从原来的链读每一块挂在哪条带。消费者不动时，只需把邻带的富余生产台数切给缺料的带。
function originalLanes(L, id) {
  const at = new Map();
  let k = 0;
  for (const ch of L.chains) {
    if (ch.itemId !== id) continue;
    for (const piece of ch.parts) if (piece.seg != null) {
      for (const t of L.segments[piece.seg].taps) at.set(t.bid, k);
    }
    k++;
  }
  return { k, at };
}

function keepConsumers(L, source, types, per, cap, { k, at }) {
  const lanes = Array.from({ length: k }, () => ({ p: 0, c: types.map(() => 0) }));
  const index = new Map(types.map((t, i) => [t.gid, i]));
  for (const [bid, j] of at) {
    const b = L.pos.get(bid);
    if (b.gid === source.id) lanes[j].p += b.n;
    else lanes[j].c[index.get(b.gid)] += b.n;
  }
  const max = Math.floor((cap + TOL) / per);
  const min = lanes.map(x => Math.ceil((x.c.reduce((s, n, i) => s + n * types[i].d, 0) - TOL) / per));
  if (min.some(n => n > max || n < 1) || min.reduce((a, n) => a + n, 0) > source.count) return null;
  for (let j = 0; j < k; j++) {
    let missing = min[j] - lanes[j].p;
    while (missing > 0) {
      let best = -1;
      for (let i = 0; i < k; i++) if (lanes[i].p > min[i] && (best < 0 || Math.abs(i - j) < Math.abs(best - j))) best = i;
      if (best < 0) return null;
      const give = Math.min(missing, lanes[best].p - min[best]);
      lanes[best].p -= give;
      lanes[j].p += give;
      missing -= give;
    }
  }
  return lanes.some(x => x.p > max) ? null : lanes;
}

// 每种物料各自给出工厂块内的 [起点, 终点) 与带号。先保留能原地使用的整块，剩下的按行分配。
// 同组的两种物料可以在不同台号切开。取切点并集只为了给分拣器定位，不要求其他物料在这里断带。
export function cutLanes(cand, requests, reverse = false) {
  const { layout: L } = cand;
  const pieces = new Map();
  const lanes = new Map();
  for (const { id, byGroup, at } of requests) {
    const map = new Map();
    lanes.set(id, map);
    for (const [gid, counts] of byGroup) {
      const left = counts.slice();
      const blocks = [...L.pos.values()].filter(b => b.gid === gid);
      if (reverse) blocks.reverse();
      const put = (b, i, start, n) => {
        if (!pieces.has(b.bid)) pieces.set(b.bid, []);
        pieces.get(b.bid).push({ map, i, start, end: start + n });
        left[i] -= n;
      };
      const rest = [];
      for (const b of blocks) {
        const preferred = at?.get(b.bid);
        if (left[preferred] >= b.n) put(b, preferred, 0, b.n);
        else rest.push(b);
      }
      for (const b of rest) {
        let start = 0;
        while (start < b.n) {
          let j = at?.get(b.bid);
          if (!(left[j] > 0)) {
            j = left.indexOf(b.n - start);
            if (j < 0) j = left.findIndex(n => n > 0);
          }
          if (j < 0) return null;
          const n = Math.min(b.n - start, left[j]);
          put(b, j, start, n);
          start += n;
        }
      }
      if (left.some(n => n !== 0)) return null;
    }
  }
  const blocks = { ...cand.blocks };
  const rows = cand.rows.map(row => row.flatMap(bid => {
    const piecesHere = pieces.get(bid);
    if (!piecesHere) return [bid];
    const ends = [...new Set(piecesHere.map(x => x.end))].sort((a, b) => a - b);
    let start = 0;
    return ends.map(end => {
      let name = bid;
      if (start) {
        name += '~cut' + start;
        while (Object.hasOwn(blocks, name)) name += '_';
      }
      blocks[name] = { gid: L.pos.get(bid).gid, n: end - start };
      for (const x of piecesHere) if (x.start <= start && x.end >= end) x.map.set(name, x.i);
      start = end;
      return name;
    });
  }));
  return { rows, blocks, lanes };
}

// 相同图、相同运力只求一次台数。带数不够时也试多开一路。未知标记不能当成无解。
function forItem(graph, L, id, cap, cache, local) {
  const f = graph.items.get(id);
  const source = graph.byId.get(f.producer);
  const types = quota(f, graph);
  const old = originalLanes(L, id);
  let plan = local ? keepConsumers(L, source, types, f.perFactory, cap, old) : null;
  if (!plan && f.laneCap === cap) plan = f.lanePlan.map(([p, ...c]) => ({ p, c }));
  if (!plan) {
    const key = id + '/' + cap;
    if (!cache.has(key)) {
      const k = Math.ceil((source.count * f.perFactory - TOL) / cap);
      let answer;
      for (const count of [k, k + 1]) {
        answer = splitPlan(source.count, f.perFactory, types, count, cap, { adaptive: true });
        if (answer) break;
      }
      cache.set(key, answer);
    }
    plan = cache.get(key);
  }
  if (!plan || plan.some(b => !b.p || !b.c.some(Boolean))) return null;
  const byGroup = new Map([[source.id, plan.map(x => x.p)]]);
  types.forEach((type, i) => byGroup.set(type.gid, plan.map(x => x.c[i])));
  return { id, byGroup, at: local && plan.length === old.k ? old.at : null };
}

function supported(f, cap) {
  return f && f.producer !== 'RAW' && f.rate > cap + TOL && !f.byproduct &&
    f.consumers.every(c => c.to !== 'OUT' && c.to !== f.producer) &&
    new Set(f.consumers.map(c => c.to)).size === f.consumers.length;
}

/** 原候选始终保留。只把能通过逐带核算和常规布局检查的新方案交给接站、供电、喷涂和出图检查。 */
export function refineLanes(graph, candidates, ro, cache = new Map()) {
  if (!candidates.length || ro.exactSplit === false) return [];
  const cap = productCapOf(ro);
  const alternatives = [];
  // 放不下集装机时只会给个别物品降档。按走线实际采用的运力分带，并带到接站后的复核。
  const caps = new Map();
  if (ro.pileItems?.length) {
    const opt = { ...DEFAULTS, ...ro };
    for (const id of graph.items.keys()) {
      const own = itemPileCap(opt, BELT_SPEED[opt.belt] * 60, realItem(id), cap);
      // 只收紧上限。即使外部传入与总开关冲突的集装机台数，也不能多算运力。
      if (own < cap) caps.set(id, own);
    }
  }
  const capOf = id => caps.get(id) ?? cap;
  const flows = [...graph.items.values()].filter(f => supported(f, capOf(f.itemId)));
  if (!flows.length) return alternatives;
  const placed = candidates.some(c => c.layout.feasible);
  for (const cand of candidates) {
    const L = cand.layout;
    if (placed && !L.feasible) continue;
    const ids = [...new Set(L.penalties.filter(x => x.kind === 'shortfall' && supported(graph.items.get(x.item), capOf(x.item))).map(x => x.item))];
    const tryRoute = (rows, blocks, lanes, through) => {
      const options = { ...ro, laneCuts: lanes, throughItem: through };
      const layout = route(graph, rows, options, cand.pads, blocks, cand.streets);
      if (!layout.feasible || (L.feasible && (layout.cost >= L.cost || layout.belts >= L.belts))) return false;
      const itemIds = through != null ? [through] : [...lanes.keys()];
      // 切点并集会影响同一台机器的其它输入，不能只核算原先缺料的那一项。
      layout.laneRepair = { items: itemIds, through: through ?? null, cap, ...(caps.size ? { caps: [...caps] } : {}) };
      if (!verifiedLanes(graph, layout)) return false;
      alternatives.push({ ...cand, layout, rows, blocks });
      return true;
    };
    if (ids.length) {
      // 同时有几路缺料时，按各自物料的分配切同一排工厂，避免修好一路又弄坏另一路。
      for (const mode of [0, 1, 2]) {
        const items = ids.map(id => forItem(graph, L, id, capOf(id), cache, mode === 0));
        if (items.some(x => !x)) break;
        const cut = cutLanes(cand, items, mode === 2);
        if (cut && tryRoute(cut.rows, cut.blocks, cut.lanes)) break;
      }
    }
    // 中途取走的物品能给下游留出运力。只在能直接按格位核算的内部带上试，自动集装机需另算。
    // 整块恰好挂在一条带上时，名义总产量超限只报 belt，不报 shortfall。
    // 仅为降档后失败的带补试这一种情形，不改变原本已可用的图。
    if (!ro.sprayItems && ids.length <= 1) {
      const worth = ({ itemId, rate }) => {
        if (!canShareBelt(ro, realItem(itemId)) || rate > 2 * capOf(itemId) + TOL) return false;
        if (ids.length) return itemId === ids[0];
        if (L.feasible) return !caps.has(itemId);
        if (!caps.has(itemId) || !L.penalties.some(x => x.kind === 'belt')) return false;
        // belt 罚分不带物品号，沿实物链找到超限段，避免拿别的物品试凑。
        return L.chains.some(ch => ch.itemId === itemId && ch.parts.some(p =>
          p.seg != null && L.segments[p.seg].rate > capOf(itemId) + TOL));
      };
      for (const f of flows.filter(worth).slice(0, 3)) {
        if (tryRoute(cand.rows, cand.blocks, null, f.itemId)) break;
      }
    }
    if (alternatives.length >= 2) break;
  }
  return alternatives.slice(0, 2);
}

/** 原图沿用原检查，新候选在接站前后复核全线可识别的中间品。 */
export function verifiedLanes(graph, L) {
  if (!L.laneRepair) return true;
  if (!L.feasible || !validate(graph, L).ok) return false;
  const itemIds = [...graph.items.values()].filter(f => supported(f, 0)).map(f => f.itemId);
  const { cap, caps } = L.laneRepair;
  return auditFlow(graph, L, { cap, itemIds, caps: caps && new Map(caps) }).ok === true;
}
