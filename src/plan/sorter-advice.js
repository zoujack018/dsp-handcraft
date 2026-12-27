import { SORTER_SPEED } from '../rules/sorter.js';

/**
 * 分拣器不够快时建议换哪一档：至少升一档；预告（calculate.js 的 fitSorters）按最有利的摆法算还要更高，就听它的。已经最高档返回 null。
 * 不拿眼前这张图的距离和根数去推高档：换了档会重新排布，根数、远近都会变，照旧图推多半会多要一级
 */
export const fasterSorter = (current, hint) => Object.keys(SORTER_SPEED).find(id => Number(id) > Math.max(Number(current), Number(hint ?? 0) - 1)) ?? null;

const SPREAD_OK = new Set(['slow', 'tracks', 'aspect']); // 轨道多跟着不够快来，长宽比是软的

/**
 * 分拣器还不够快的图值不值得给不够的组各加一台、再排一遍（calculate.js 的 spreadSorterLoad）。救不回来的不让玩家白等：
 * 加一台以后按眼前的根数、距离还差两倍以上的；不够快的组超过四分之一的（整张排不下，加了只会更挤）。小线组数少，三组以内都试
 * 图上还有接不上、缺料、撞列、缺电的，加台数救不了，只多等一倍（12/23 量的：33 次重排成了 26 次，成的都只有不够快这一种）。集装那档照 12/14 定的，不看这条
 */
export const worthSpreading = (advice, groups, kinds = []) => advice.gap <= 2 && advice.units.length <= Math.max(3, groups / 4)
  && (advice.current === '2014' || kinds.every((k) => SPREAD_OK.has(k)));

// 「不够快」写清每台要多少、现在这几根送得了多少。只在选定布局后算一次，JS 和 Rust 共用。
// 按每块第一台的实际根数和距离算，需求取未四舍五入的生产图。
export function explainSorters(graph, layout, sorter, headroom) {
  if (!layout.penalties.some(p => p.kind === 'slow')) return layout;
  const key = (bid, item) => bid + '|' + item;
  const arms = new Map();
  for (const s of layout.sorterList) {
    if (s.building !== 0) continue;
    const k = key(s.bid, s.itemId);
    if (!arms.has(k)) arms.set(k, []);
    arms.get(k).push(s.length);
  }
  const units = new Set();
  let gap = 0; // 不够的组各加一台以后，需求（含余量）还是眼前运力的几倍，取最大的
  let worst = null; // 差得最多的那一处：哪组、搬什么、每台要多少（不含余量）、现在几根几格、送得了多少（瓶颈那句话用，bottleneck.js）
  const fmt = n => +n.toFixed(2);
  const penalties = layout.penalties.map(p => {
    if (p.kind !== 'slow') return p;
    const bid = p.bids?.[0];
    const g = layout.pos.get(bid)?.g;
    const it = graph.items.get(p.item);
    const side = g && g.sideItem === p.item;
    const lengths = side ? [(g.gapOff ?? 3) - 2] : arms.get(key(bid, p.item));
    const total = it?.producer === g?.id ? it?.rate : it?.consumers.find(c => c.to === g?.id)?.rate;
    if (!g || !lengths || !(total > 0)) return { ...p, msg: p.msg.replace('，换更快的分拣器', '') };
    units.add(g.id);
    const rate = side ? g.perFactory : total / g.count;
    const capacity = lengths.reduce((sum, len) => sum + (SORTER_SPEED[sorter]?.[len] ?? 0), 0);
    if (capacity > 0) gap = Math.max(gap, rate * headroom * g.count / (g.count + 1) / capacity); // 伸 4 格够不着的（运力 0）是轨道的毛病，不算
    if (capacity > 0 && !(worst && worst.need / worst.capacity >= rate / capacity)) worst = { group: g.item, item: it.name, need: rate, capacity, arms: lengths.length, length: lengths[0] };
    const margin = Math.round((headroom - 1) * 100);
    const msg = `${g.item} 的「${it.name}」每台需 ${fmt(rate)}/分，预留 ${margin}% 后需 ${fmt(rate * headroom)}/分。${lengths.length} 根 ${lengths[0]} 格长的分拣器合计 ${capacity}/分。`;
    return { ...p, msg };
  });
  return { ...layout, penalties, sorterAdvice: { units: [...units], gap, current: String(sorter), ...(worst ? { worst } : null) } };
}
