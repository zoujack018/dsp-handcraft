// 给页面的精简绘图模型（不带 Map 和循环引用）。最终结果和实时预览的快照（搜索中的布局，还没接物流站、供电）
// 都用它转成同一种模型，页面同一套 drawingSvg 来画。
import { ITEMS, WARPER, slotPoint, baseItem, recipe as recipeOf } from '../../src/gamedata.js';
import { productOf } from './product.js';
import { chainTiles, factoryLetters, plainRate } from '../../src/model/layout.js';

export function groupItem(g) {
  const id = productOf(g.recipeId);
  if (!id || id === baseItem(g.itemId)) return { itemId: g.itemId, item: g.item };
  // 拆开供料的组保留各自的编号前缀。
  return { itemId: g.itemId - baseItem(g.itemId) + id, item: ITEMS.get(id).name };
}

/** 预告、图例和图用同一套工厂字母。 */
export function groupLabels(groups) {
  const next = factoryLetters();
  return new Map(groups.map((g) => [g.id, next(g.kind)]));
}
/** route() 的布局 → 页面画图用的精简模型（rows、segments、legs、sorters…） */
export function renderModel(graph, L, parts) {
  const labels = groupLabels(graph.groups);
  const rows = L.rows.map((row, r) => ({
    cy: L.rowCy[r],
    groups: row.map((bid) => {
      const p = L.pos.get(bid);
      const g = p.g;
      // recipe：页面单击工厂开的小窗用（配方的原料、产物，每台每分钟跑几次）
      const r = g.recipeId == null ? null : recipeOf(g.recipeId);
      const recipe = r ? { name: r.name, time: r.time, crafts: g.crafts, inputs: r.inputs.map((x) => ({ id: x.id, count: x.count })), outputs: r.outputs.map((x) => ({ id: x.id, count: x.count, rate: g.outputs?.find((o) => baseItem(o.itemId) === x.id)?.perFactory ?? null })) } : null;
      return { id: bid, letter: labels.get(g.id) ?? g.letter, item: groupItem(g).item, factoryId: g.factoryId, recipe, groupCount: g.count, factory: g.factory, kind: g.kind, count: p.n, levels: g.levels ?? 1, centers: p.centers, w: g.collider?.[0], h: g.collider?.[1], below: g.bodyBelow, above: g.bodyAbove, ...(g.kind === 'refinery' ? { shift: g.colliderShift } : null) };
    }),
  }));
  // 同一种副产物几组工厂在出时各走各的带（编号见 gamedata.js 的 STORE_COPY）：页面上当同一种物品画、同一个颜色
  const items = {};
  for (const f of graph.items.values()) {
    const k = baseItem(f.itemId);
    if (items[k]) items[k].rate += plainRate(f);
    else items[k] = { name: f.name, letter: f.letter, rate: plainRate(f) };
  }
  // 从四向分流器分出去的那几条，量已经算在进来那条里
  for (const pl of L.proLines || []) items[pl.itemId] = { name: ITEMS.get(pl.itemId).name, letter: 'p', rate: (items[pl.itemId]?.rate ?? 0) + (pl.fan ? 0 : pl.rate ?? 0) };
  const segments = L.segments.map((s) => ({ id: s.id, itemId: baseItem(s.itemId), a: s.a, b: s.b, y: s.y, ch: s.ch, dir: s.dir, split: s.split, rate: s.rate }));
  const legs = L.legs.map((l) => ({ id: l.id, itemId: baseItem(l.itemId), kind: l.kind, level: l.level, cells: l.cells, road: l.road }));
  const sorters = L.sorterList.map((s) => {
    const cy = L.rowCy[L.pos.get(s.bid).row];
    const seg = L.segments[s.segId];
    const g = L.pos.get(s.bid).g;
    const pt = slotPoint(g, s.side, s.col - s.cx); // 研究站、对撞机的分拣器对齐槽位（x 带小数）
    return { x: s.cx + pt.dx, y0: cy + pt.dy, y1: seg.y, io: s.io, itemId: baseItem(s.itemId), factoryItem: g.item, len: s.length, bid: s.bid, ...(parts && { sorterId: parts.arms.get(s), beltId: parts.belts.get(seg) }) };
  });
  // 研究站夹带的侧面分拣器（src/plan/layout/belts.js 的 labGaps）：横着的，x 是研究站那头（槽位），x1 是夹带那一列，y0 = y1 是槽位的 y
  for (const gp of L.labGaps || []) {
    const p = L.pos.get(gp.bid);
    const cy = L.rowCy[p.row];
    for (const t of gp.taps) {
      const [dx, dy] = p.g.slotPos[t.slot];
      sorters.push({ x: t.cx + dx, x1: gp.x, y0: cy + dy, y1: cy + dy, io: 'out', itemId: baseItem(gp.itemId), factoryItem: p.g.item, len: parts ? (p.g.gapOff ?? 3) - 2 : 1, bid: gp.bid, ...(parts && { sorterId: parts.arms.get(t), beltId: parts.belts.get(gp) }) });
    }
  }
  const power = L.power ? { name: L.power.name, size: L.power.size, cover: L.power.cover, nodes: L.power.nodes } : null;
  const stations = (L.stations || []).map((st) => ({ x: st.x, y: st.y }));
  // 搜索中还没接站：打分时估的站位（holes.js，7×7 空地的中心），实时预览画成虚线框；真正接站在搜索结束后，位置可能不同
  const stationSites = L.stations?.length ? [] : (L.holes?.sites || []).map((st) => ({ x: st.x, y: st.y }));
  const stubs = L.legs.filter((l) => l.stub).map((l) => ({ itemId: baseItem(l.itemId), cells: l.stub }));
  // 使用与蓝图导出完全相同的有向逐格路径，包含站口接线的真实高度。
  const routes = L.chains.flatMap((ch) => {
    const tiles = chainTiles(L, ch);
    return [tiles.main, ...tiles.extra].map((cells, i) => ({ itemId: baseItem(ch.itemId), ...(parts && { beltId: parts.belts.get(ch) }), cells, inPort: i === 0 && tiles.inPort && !tiles.inStation, outPort: i === 0 && tiles.outPort && !tiles.outStation })).filter((r) => r.cells.length);
  });
  // 增产剂带（可能几条：从物流站空口、边缘入口或别的增产剂带上的四向分流器出来，横穿各台喷涂机背后那格）。分出来的那条从分流器那格画起
  for (const pl of L.proLines || []) routes.push({ itemId: pl.itemId, ...(parts && { beltId: parts.belts.get(pl) }), cells: pl.fan ? [[pl.fan[0], pl.fan[1], 0], ...pl.cells] : pl.cells, inPort: !pl.station && !pl.fan, outPort: false });
  // 站间翘曲器没有固定流量。产线本身也在做翘曲器时，保留产量。
  for (const w of L.warperLinks || []) {
    items[WARPER] ??= { name: ITEMS.get(WARPER).name, letter: 'w', rate: null };
    routes.push({ itemId: WARPER, ...(parts && { beltId: parts.belts.get(w) }), cells: w.cells, inPort: false, outPort: false });
  }
  // 喷涂机、自动集装机、给增产剂带分路的四向分流器画成压在带子上的小符号（drawing.js 的 devices）
  const devices = [...(L.coaters || []).map((c) => ({ x: c.x, y: c.y, kind: 'coater', ...(c.ix != null ? { to: [c.x - c.ix, c.y - c.iy] } : {}) })), ...(L.pilers || []).map((p) => ({ x: p.x, y: p.y, kind: 'piler' })), ...(L.proLines || []).filter((pl) => pl.fan).map((pl) => ({ x: pl.fan[0], y: pl.fan[1], kind: 'splitter' }))];
  return { width: L.width, height: L.height, rotated: !!L.rotated, origin: L.origin ?? { x: 0, y: 0 }, rows, items, segments, legs, sorters, power, stations, stationSites, stubs, routes, devices, streets: L.streets || [], trunk: L.trunk ?? null };
}
