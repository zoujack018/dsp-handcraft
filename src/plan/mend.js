// 跨线的块：收尾只差零星几处（几台没电、一条带没地方放喷涂机、集装机放不下）的图，不整张扔掉重搜，
// 就在差的那几处把每一行切开、往右拉开几列，重走一遍带子再收尾。只宽百分之一左右，别处的摆法都不变。
// 差在哪几处由引擎记在布局的 hurt 里（rust/crates/plan/src/finish/hurt.rs）。
import { route } from './route.js';
import { softKind } from './layout/score.js';
import { CROSS_MEND } from './tuning.js';

/** 拉开几列就可能补上的毛病 */
const LOCAL = new Set(['power', 'spray', 'belt', 'clash']);
/** 依次试的几种拉法：gap 拉开几列，reach 离差的那处几行以内的才拉 */
const WAYS = [{ gap: 3, reach: 99 }, { gap: 3, reach: 7 }, { gap: 5, reach: 99 }, { gap: 2, reach: 7 }, { gap: 6, reach: 7 }, { gap: 4, reach: 14 }];

/** 差几处；不是零星几处能补的返回 Infinity */
export function faultsOf(L) {
  if (!L.hurt?.length || L.unattached) return Infinity;
  const hard = L.penalties.filter((x) => !softKind(x.kind) || (x.kind === 'spray' && L.sprayMissed));
  return hard.every((x) => LOCAL.has(x.kind)) ? L.hurt.length : Infinity;
}

/** hurt 的一处「种类|几格|列|行|第几行,块,第几台前,离多远;…」→ 离它最近的切口 [{ bid, at 从第几台前面切开, far 离多少行 }] */
const cutsOf = (spot) => spot.split('|')[4].split(';').filter(Boolean).map((c) => {
  const [, bid, at, far] = c.split(',');
  return { bid, at: Number(at), far: Math.abs(Number(far)) };
});

/** 在差的那几处把排法拉开：切口落在块中间的拆成两块，后一块左边空 gap 列。没有切口返回 null */
export function widened({ rows, blocks, pads = {} }, hurt, { gap, reach }) {
  const cuts = new Map(); // 块号 → 从第几台前面切开
  for (const { bid, at, far } of hurt.flatMap(cutsOf)) {
    if (blocks[bid] && far <= reach) cuts.set(bid, (cuts.get(bid) ?? new Set()).add(at));
  }
  if (!cuts.size) return null;
  const B = { ...blocks }, P = { ...pads };
  let serial = 0;
  const name = (gid) => {
    let id;
    do id = `${gid}~m${serial++}`; while (id in B);
    return id;
  };
  const R = rows.map((row) => row.flatMap((bid) => {
    const at = cuts.get(bid);
    if (!at) return [bid];
    const { gid, n } = B[bid];
    if (at.has(0)) P[bid] = (P[bid] ?? 0) + gap;
    const inner = [...at].filter((i) => i > 0 && i < n).sort((a, b) => a - b);
    if (!inner.length) return [bid];
    B[bid] = { ...B[bid], n: inner[0] };
    return [bid, ...inner.map((i, j) => {
      const id = name(gid);
      B[id] = { gid, n: (inner[j + 1] ?? n) - i };
      P[id] = gap;
      return id;
    })];
  }));
  return { rows: R, blocks: B, pads: P };
}

/** 一批收尾过的图里只差零星几处的，差得少的先，各拉开几种；走得通的交回去再收尾。ro 是 route() 的选项 */
export function mendBatch(graph, list, ro) {
  const { many, faults } = CROSS_MEND;
  const queue = list.map((x) => ({ x, n: faultsOf(x.layout) })).filter((q) => q.n <= faults).sort((a, b) => a.n - b.n);
  const out = [];
  let tried = 0;
  for (const how of WAYS) {
    for (const { x } of queue) {
      if (out.length >= many || tried >= 2 * many) return out;
      const st = widened(x, x.layout.hurt, how);
      if (!st) continue;
      tried++;
      const layout = route(graph, st.rows, ro, st.pads, st.blocks, x.streets);
      if (layout.feasible) out.push({ layout, ...st, streets: x.streets });
    }
  }
  return out;
}
