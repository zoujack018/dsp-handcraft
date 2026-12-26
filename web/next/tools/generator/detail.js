// 点了图上的工厂、带子，右栏写什么（样图 12 的「点工厂」「点带子」；用到才下，和 draw.js 一起）。数都从画好的那张蓝图里来：
// 建筑表（lookOf）、配方分组（summary.js 的 recipeGroups：这组几台、做一次几秒、满速每分钟几个）、图纸模型（ui/sheet.js：哪节带运什么、第几号线）。
// 工厂：这组几台、一台每分钟进出多少，每样从哪一边、臂多长的分拣器进出；带子：从哪来、到哪去、一路上每经过一台工厂运的量怎么变
import { ITEMS } from '../../../../src/gamedata.js';
import { BEACON_ID } from '../../../../src/codec/beacon.js';
import { sheetDefs, bulletSvg } from '../../ui/sheet.js';

const SORTERS = new Set([2011, 2012, 2013, 2014]), STATIONS = new Set([2103, 2104]);
/** 一条带每分钟能运多少（一层，不叠）：普通、高速、极速传送带 */
const BELT_PER_MIN = { 2001: 360, 2002: 720, 2003: 1800 };
export const nameOf = (id) => ITEMS.get(Number(id))?.name ?? (Number(id) === BEACON_ID ? '全息信标' : `物品 ${id}`);
const isPro = (id) => id >= 1141 && id <= 1143; // 增产剂 Mk.I～III
const yUp = (p) => [p[0], -p[1]]; // 建筑表的 y 朝北，图纸朝下

/** 这台工厂是哪组配方（同一种工厂做同一个配方、喷不喷一样的算一组，同预览器） */
function groupOf(d, b) {
  const sprayed = !!d.sum.spray?.sprayed.has(b.index);
  return d.sum.groups.find((x) => x.recipeId === b.recipeId && x.factoryId === b.itemId && (x.spray != null) === sprayed) ?? null;
}
/** 一台工厂每分钟进 / 出多少这样东西（满速） */
const perMachine = (g, id, into) => {
  const x = (into ? g.inputs : g.outputs).find((v) => v.id === id);
  return x ? x.rate / g.n : 0;
};

/**
 * 点了第 index 号建筑（工厂）：{ tag, name, factory, count, rows: [{ item, n 线号, into, sides, arm, rate }], time, total, sorters, belts, box }；
 * 不是工厂（储物仓这些）、配方这边没有的返回 null。box 是放大那张图的取景（图纸坐标）
 */
export function machineInfo(d, index) {
  const { look, model } = d;
  const byIdx = d.byIdx ??= new Map(look.map((b) => [b.index, b]));
  const b = byIdx.get(index), mm = model.machines.find((m) => m.index === index);
  if (!b || !mm || !(b.recipeId > 0)) return null;
  const g = groupOf(d, b);
  if (!g) return null;
  const rows = new Map(), sorterTypes = new Set(), beltTypes = new Set();
  let reach = 0;
  for (const s of look) {
    if (!SORTERS.has(s.itemId) || (s.out !== index && s.in !== index)) continue;
    const into = s.out === index, beltIdx = into ? s.in : s.out;
    const belt = byIdx.get(beltIdx);
    const item = s.filter || model.beltItem.get(beltIdx) || 0;
    if (!item) continue;
    sorterTypes.add(s.itemId);
    if (belt) beltTypes.add(belt.itemId);
    const a = yUp(s.at[0]), e = yUp(s.at[1] ?? s.at[0]);
    const [px, py] = into ? a : e; // 落在带上的那头：取的是起点，放的是终点
    const dx = px - mm.cx, dy = py - mm.cy;
    const side = Math.abs(dy) * mm.w >= Math.abs(dx) * mm.h ? (dy > 0 ? '下边' : '上边') : dx > 0 ? '右边' : '左边';
    const arm = Math.max(1, Math.round(Math.hypot(e[0] - a[0], e[1] - a[1])));
    reach = Math.max(reach, Math.abs(dx) - mm.w / 2, Math.abs(dy) - mm.h / 2);
    const key = `${into}:${item}`;
    // 研究站叠了几层：只有最下面一台接分拣器，送的是整叠的量
    const r = rows.get(key) ?? { item, name: nameOf(item), n: model.items.indexOf(item) + 1, into, sides: new Set(), arms: new Set(), rate: perMachine(g, item, into) * mm.levels, at: [px, py] };
    r.sides.add(side);
    r.arms.add(arm);
    rows.set(key, r);
  }
  const list = [...rows.values()].sort((x, y) => Number(y.into) - Number(x.into) || x.n - y.n);
  const main = g.outputs.reduce((x, y) => (y.rate > x.rate ? y : x), g.outputs[0]);
  // 放大那张：工厂居中，四边留到分拣器落在带上的那头再多一格多；宽高比照右栏那块（216 : 150）
  const half = { w: mm.w / 2 + reach + 1.2, h: mm.h / 2 + reach + 1.2 };
  const k = 216 / 150;
  if (half.w / half.h < k) half.w = half.h * k; else half.h = half.w / k;
  return {
    tag: mm.tag, name: nameOf(main.id), factory: g.factory, count: g.n, levels: mm.levels,
    rows: list.map((r) => ({ ...r, sides: [...r.sides].join('、'), arm: [...r.arms].join('、') })),
    time: g.time / g.speed, total: main.rate, mainId: main.id,
    sorters: [...sorterTypes].map(nameOf), belts: [...beltTypes].map(nameOf),
    box: { x: mm.cx - half.w, y: mm.cy - half.h, w: half.w * 2, h: half.h * 2 },
  };
}

/**
 * 点了一段带子（data-route-run：第几条带:哪层:几格）：{ item, name, n, z, cells, from, to, head, tail, flow: [{ at 第几节, v }], max, cap }；
 * from / to 是几句话（哪组工厂几台、物流站 T 几）。flow：顺着带走，经过的分拣器往上放加、往下取减（工厂一台满速的量），
 * 从物流站出来的带开头是后面要取走的总数
 */
export function routeInfo(d, run) {
  const [k, z, cells] = String(run).split(':').map(Number);
  const { look, model } = d;
  const r = model.routes[k];
  if (!r) return null;
  const byIdx = d.byIdx ??= new Map(look.map((b) => [b.index, b]));
  const pos = new Map(r.belts.map((idx, i) => [idx, i]));
  const machineOf = new Map(model.machines.map((m) => [m.index, m]));
  const stationNo = new Map(model.stations.map((s) => [s.index, s.no]));
  const puts = [], takes = [];
  for (const s of look) {
    if (!SORTERS.has(s.itemId)) continue;
    if (pos.has(s.out) && machineOf.has(s.in)) puts.push({ at: pos.get(s.out), m: machineOf.get(s.in) });
    else if (pos.has(s.in) && machineOf.has(s.out)) takes.push({ at: pos.get(s.in), m: machineOf.get(s.out) });
  }
  const rate = (m, into) => {
    const g = groupOf(d, m.b);
    return g ? perMachine(g, r.itemId, into) * m.levels : 0; // 叠起来的研究站：整叠的量
  };
  const head = byIdx.get(r.belts[0]), tail = byIdx.get(r.belts.at(-1));
  const fromSt = stationNo.get(head?.in) ?? null, toSt = stationNo.get(tail?.out) ?? null;
  // 从哪来、到哪去：几组工厂（字母、工厂名、几台）或者物流站
  const groupsText = (list, into) => {
    const by = new Map();
    for (const { m } of list) {
      const key = m.g;
      by.set(key, (by.get(key) ?? 0) + 1);
    }
    return [...by].map(([g, n]) => (into ? nameOf(g.product) : `${g.letter} ${nameOf(g.factoryId)}，${n} 台`));
  };
  // 增产剂带分路用的四向分流器；把几层货叠起来的自动集装机
  const split = (i) => ({ 2020: ['四向分流器'], 2040: ['自动集装机'] })[byIdx.get(i)?.itemId] ?? [];
  const from = [...(fromSt ? [`物流站 T${fromSt}`] : []), ...split(head?.in), ...groupsText(puts, false)];
  const to = [...new Set([...groupsText(takes, true), ...(toSt ? [`物流站 T${toSt}`] : []), ...split(tail?.out), ...(BELT_PER_MIN[byIdx.get(tail?.out)?.itemId] ? ['并进另一条带'] : [])])];
  if (!to.length && isPro(r.itemId)) to.push('喷涂机'); // 增产剂带的尽头是喷涂机（喷涂机自己取，没有分拣器）
  // 一路运多少：每节带上的量（经过放、取的那节之后）；从站里出来的开头是后面取走的减去放上来的
  const delta = new Array(r.belts.length).fill(0);
  for (const p of puts) delta[p.at] += rate(p.m, false);
  for (const t of takes) delta[t.at] -= rate(t.m, true);
  const sum = delta.reduce((a, v) => a + v, 0);
  let v = fromSt ? Math.max(0, -sum) : 0;
  const flow = [{ at: 0, v }];
  delta.forEach((dv, i) => {
    if (!dv) return;
    v = Math.max(0, v + dv);
    flow.push({ at: i, v });
  });
  flow.push({ at: r.belts.length - 1, v });
  const b = model.bounds, cell = (c) => `(${Math.floor(c[0] - b.x0)}, ${Math.floor(b.y1 - c[1])})`; // 同四边尺寸线的格号：左下角是 (0, 0)
  return {
    item: r.itemId, name: nameOf(r.itemId), n: model.items.indexOf(r.itemId) + 1, z, cells,
    from: from.length ? from.join('；') : '图外面', to: to.length ? to.join('、') : '图外面',
    head: cell(r.cells[0]), tail: cell(r.cells.at(-1)), length: r.belts.length,
    flow, max: Math.max(...flow.map((f) => f.v)), cap: BELT_PER_MIN[head?.itemId] ?? null,
  };
}

/** 点工厂时右栏那张放大的图：整张图纸照 info.box 取景（工厂居中），每样进出料在分拣器落在带上的那头写线号 */
export function zoomSvg(d, info) {
  const F = (v) => +Number(v).toFixed(3), { x, y, w, h } = info.box;
  const marks = info.rows.filter((r) => r.n).map((r) => bulletSvg(d.model, { cell: r.at.map(F), item: r.item })).join('');
  return `<svg class="gn-mz nx-sheet" xmlns="http://www.w3.org/2000/svg" viewBox="${F(x)} ${F(y)} ${F(w)} ${F(h)}" aria-label="${info.name} ${info.tag} 放大"><defs>${sheetDefs()}</defs><g>${d.bodyIn?.(info.box) ?? d.body}</g>${marks}</svg>`;
}
