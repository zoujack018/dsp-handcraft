// 点了图上的工厂、带子，右栏写什么（样图 12 的「点工厂」「点带子」；用到才下，和 draw.js 一起）。数都从画好的那张蓝图里来：
// 建筑表（lookOf）、配方分组（summary.js 的 recipeGroups：这组几台、做一次几秒、满速每分钟几个）、图纸模型（ui/sheet.js：哪节带运什么、第几号线）。
// 工厂：这组几台、一台每分钟进出多少，每样从哪一边、臂多长的分拣器进出；带子：从哪来、到哪去、一路上每经过一台工厂运的量怎么变
import { ITEMS } from '../../../../src/gamedata.js';
import { BEACON_ID } from '../../../../src/codec/beacon.js';
import { sheetDefs, bulletSvg, machineSvg, sorterSvg } from '../../ui/sheet.js';
import { pic } from '../../ui/icon.js';
import { beltVar } from '../../ui/lines.js';

const SORTERS = new Set([2011, 2012, 2013, 2014]), STATIONS = new Set([2103, 2104]);
/** 一条带每分钟能运多少（一层，不叠）：普通、高速、极速传送带 */
const BELT_PER_MIN = { 2001: 360, 2002: 720, 2003: 1800 };
export const nameOf = (id) => ITEMS.get(Number(id))?.name ?? (Number(id) === BEACON_ID ? '全息信标' : `物品 ${id}`);
const isPro = (id) => id >= 1141 && id <= 1143; // 增产剂 Mk.I～III
const ICON = 0.84; // 放大图里货物图标多大（格）：正好压在那条带上，盖不到旁边的带（用户 12/26「正好压在那条传送带上就好了，不用搞这么大」）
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
 * 每样东西的 ats 是抓它的几台分拣器落在带上的那头。不是工厂（储物仓这些）、配方这边没有的返回 null。box 是放大那张图的取景（图纸坐标）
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
    const r = rows.get(key) ?? { item, name: nameOf(item), n: model.items.indexOf(item) + 1, into, sides: new Set(), arms: new Set(), rate: perMachine(g, item, into) * mm.levels, ats: [] };
    r.sides.add(side);
    r.arms.add(arm);
    r.ats.push([px, py]);
    rows.set(key, r);
  }
  const arms = new Set(look.filter((s) => SORTERS.has(s.itemId) && (s.out === index || s.in === index)).map((s) => s.index));
  // 和放大图里一样从上到下，一样高的从左到右（用户 12/26「从上到下依次来，不要乱序的」）；放了几只分拣器的按最靠上的那只
  const byPlace = (p, q) => Math.round(p[1] * 4) - Math.round(q[1] * 4) || p[0] - q[0];
  for (const r of rows.values()) r.ats.sort(byPlace);
  const list = [...rows.values()].sort((x, y) => byPlace(x.ats[0], y.ats[0]));
  const main = g.outputs.reduce((x, y) => (y.rate > x.rate ? y : x), g.outputs[0]);
  // 放大那张：工厂居中，四边留到货物图标的外边；宽高比照右栏那块（216 : 170）
  const half = { w: mm.w / 2 + reach + 0.9, h: mm.h / 2 + reach + 0.9 };
  const k = 216 / 170;
  const fit = () => { if (half.w / half.h < k) half.w = half.h * k; else half.h = half.w / k; };
  fit();
  let mid = [mm.cx, mm.cy];
  if (half.w > 5.8 && list.length) {
    // 分拣器伸得长：工厂不居中了，刚好取到整台和图标，省下没东西的那一边
    const xs = list.flatMap((r) => r.ats.map((p) => p[0])), ys = list.flatMap((r) => r.ats.map((p) => p[1]));
    const take = (x0, x1, y0, y1, least = 0) => { mid = [(x0 + x1) / 2, (y0 + y1) / 2]; Object.assign(half, { w: Math.max(least, (x1 - x0) / 2 + 0.9), h: (y1 - y0) / 2 + 0.9 }); fit(); };
    take(Math.min(mm.cx - mm.w / 2, ...xs), Math.max(mm.cx + mm.w / 2, ...xs), Math.min(mm.cy - mm.h / 2, ...ys), Math.max(mm.cy + mm.h / 2, ...ys));
    // 对撞机太宽：整台放进来图标只有十来像素，只取分拣器那一段
    if (mm.w > 8) take(Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys), 4.4);
  }
  return {
    index, arms, tag: mm.tag, name: nameOf(main.id), factory: g.factory, count: g.n, levels: mm.levels,
    rows: list.map((r) => ({ ...r, sides: [...r.sides].join('、'), arm: [...r.arms].join('、') })),
    time: g.time / g.speed, total: main.rate, mainId: main.id,
    sorters: [...sorterTypes].map(nameOf), belts: [...beltTypes].map(nameOf),
    box: { x: mid[0] - half.w, y: mid[1] - half.h, w: half.w * 2, h: half.h * 2 },
  };
}

/** 每台工厂、每样东西、进还是出：几只分拣器（一只供不上时会放两三只，可能抓的还不是同一条带） */
function countArms({ look, model, machineOf }) {
  const item = new Map(model.routes.flatMap((r) => (r.side ? r.belts.slice(0, -1) : r.belts).map((idx) => [idx, r.itemId])));
  const n = new Map(), add = (m, into, it) => { const k = `${m} ${into} ${it}`; n.set(k, (n.get(k) ?? 0) + 1); };
  for (const s of look) {
    if (!SORTERS.has(s.itemId)) continue;
    if (machineOf.has(s.in) && item.has(s.out)) add(s.in, false, item.get(s.out));
    else if (machineOf.has(s.out) && item.has(s.in)) add(s.out, true, item.get(s.in));
  }
  return n;
}

/**
 * 第 k 条带一路上谁放谁取、每节运多少：{ puts, takes, flow, pilers, top 运得最多的那段, end 带尾 }。旁边并进来的带先算它自己的，
 * 在汇合那节加进来（它的工厂也算进 puts）；done 防绕圈
 */
function carried(d, k, done = new Set()) {
  const { look, model, byIdx } = d, r = model.routes[k];
  done.add(k);
  const pos = new Map(r.belts.map((idx, i) => [idx, i]));
  if (r.side) pos.delete(r.belts.at(-1)); // 汇合那节是别人的
  const machineOf = d.machineOf ??= new Map(model.machines.map((m) => [m.index, m]));
  // 一只分拣器运多少：整台（叠起来的研究站算整叠）的量，平分给这台抓同一样东西的几只
  const arms = d.armsOf ??= countArms(d);
  const rate = (m, into) => {
    const g = groupOf(d, m.b);
    return g ? (perMachine(g, r.itemId, into) * m.levels) / (arms.get(`${m.index} ${into} ${r.itemId}`) ?? 1) : 0;
  };
  const puts = [], takes = [];
  for (const s of look) {
    if (!SORTERS.has(s.itemId)) continue;
    if (pos.has(s.out) && machineOf.has(s.in)) puts.push({ at: pos.get(s.out), m: machineOf.get(s.in), v: rate(machineOf.get(s.in), false), stack: s.itemId === 2014 ? d.lift ?? 1 : 1 });
    else if (pos.has(s.in) && machineOf.has(s.out)) takes.push({ at: pos.get(s.in), m: machineOf.get(s.out), v: -rate(machineOf.get(s.out), true) });
  }
  const joins = [];
  model.routes.forEach((o, j) => {
    if (!o.side || done.has(j) || !pos.has(o.belts.at(-1))) return;
    const c = carried(d, j, done);
    joins.push({ at: pos.get(o.belts.at(-1)), v: c.end.v, stack: c.end.stack, puts: c.puts });
  });
  // 研究站没有跑满时，把这一路的标数按各叠取放的份额分回去。
  if (r.rate != null && !joins.length) {
    const list = puts.length ? puts : takes;
    const total = list.reduce((n, e) => n + e.v, 0);
    const want = puts.length ? r.rate - takes.reduce((n, e) => n + e.v, 0) : -r.rate;
    if (total) for (const e of list) e.v = e.v / total * want;
  }
  const events = new Map();
  for (const e of [...puts, ...takes, ...joins]) (events.get(e.at) ?? events.set(e.at, []).get(e.at)).push(e);
  // 从站里出来的、图外面进来（路上没人放）的，开头是后面取走的减去放上来的
  const head = byIdx.get(r.belts[0]), st = STATIONS.has(byIdx.get(head?.in)?.itemId) ? byIdx.get(head.in) : null;
  const sum = [...puts, ...takes, ...joins].reduce((a, e) => a + e.v, 0);
  let v = st || (!puts.length && !joins.length && !byIdx.has(head?.in)) ? Math.max(0, -sum) : 0;
  // 这一段一格叠几层：物流站出来的、集装分拣器放的照升级，过一台集装机翻一倍，最多 4 层（docs/game-rules.md 第 45、80 条）
  let stack = Math.max(1, st?.parameters?.pilerCount || 1), top = { v, stack };
  const flow = [{ at: 0, v }], pilers = [];
  r.belts.forEach((idx, i) => {
    const here = events.get(i);
    if (here) {
      stack = Math.max(stack, ...here.map((e) => e.stack ?? 1));
      const dv = here.reduce((a, e) => a + e.v, 0);
      if (dv) {
        v = Math.max(0, v + dv);
        flow.push({ at: i, v });
        if (v > top.v) top = { v, stack };
      }
    }
    if (i < r.belts.length - 1 && byIdx.get(byIdx.get(idx)?.out)?.itemId === 2040) {
      pilers.push(i + 0.5);
      stack = Math.min(4, stack * 2);
    }
  });
  flow.push({ at: r.belts.length - 1, v });
  return { puts: [...puts, ...joins.flatMap((j) => j.puts)], takes, flow, pilers, top, end: { v, stack } };
}

/**
 * 点了一条带子（data-route-run：第几条带:哪层:几格）：{ item, name, n, from, to, head, tail, length, floors 走过哪几层, flow: [{ at 第几节, v }],
 * max, cap 运得最多的那段能运多少, pilers: [自动集装机在第几节] }。带子中间有集装机的也是一整条（ui/sheet.js 的 joinPilers），量从头算到尾；旁边并进来的带也加进去；
 * from / to 是几句话（哪组工厂几台、物流站 T 几）。flow：顺着带走，经过的分拣器往上放加、往下取减（工厂一台满速的量），
 * 从物流站出来的、从图外面进来、路上没有工厂放货的带开头是后面要取走的总数
 */
export function routeInfo(d, run) {
  const k = Number(String(run).split(':')[0]);
  const { look, model } = d, r = model.routes[k];
  if (!r) return null;
  const byIdx = d.byIdx ??= new Map(look.map((b) => [b.index, b]));
  const stationNo = new Map(model.stations.map((s) => [s.index, s.no]));
  const { puts, takes, flow, pilers, top } = carried(d, k);
  const head = byIdx.get(r.belts[0]), tail = byIdx.get(r.belts.at(-1));
  const fromSt = stationNo.get(head?.in) ?? null, toSt = stationNo.get(tail?.out) ?? null;
  // 从哪来、到哪去：几组工厂（字母、工厂名、几台）或者物流站
  const groupsText = (list, into) => {
    const by = new Map(), seen = new Set();
    for (const { m } of list) {
      if (seen.has(m.index)) continue;
      seen.add(m.index);
      by.set(m.g, (by.get(m.g) ?? 0) + m.levels);
    }
    return [...by].map(([g, n]) => (into ? nameOf(g.product) : `${g.letter} ${nameOf(g.factoryId)}，${n} 台`));
  };
  // 增产剂带分路用的四向分流器；把几层货叠起来的自动集装机
  const split = (i) => ({ 2020: ['四向分流器'], 2040: ['自动集装机'] })[byIdx.get(i)?.itemId] ?? [];
  const from = [...(fromSt ? [`物流站 T${fromSt}`] : []), ...split(head?.in), ...groupsText(puts, false)];
  const to = [...new Set([...groupsText(takes, true), ...(toSt ? [`物流站 T${toSt}`] : []), ...split(tail?.out), ...(BELT_PER_MIN[byIdx.get(tail?.out)?.itemId] ? ['并进另一条带'] : [])])];
  if (!to.length && isPro(r.itemId)) to.push('喷涂机'); // 增产剂带的尽头是喷涂机（喷涂机自己取，没有分拣器）
  const b = model.bounds, cell = (c) => `(${Math.floor(c[0] - b.x0)}, ${Math.floor(b.y1 - c[1])})`; // 同四边尺寸线的格号：左下角是 (0, 0)
  return {
    item: r.itemId, name: r.itemId ? nameOf(r.itemId) : '没标货物', n: model.items.indexOf(r.itemId) + 1,
    from: from.length ? from.join('；') : '图外面', to: to.length ? to.join('、') : '图外面',
    head: cell(r.cells[0]), tail: cell(r.cells.at(-1)), length: r.belts.length,
    floors: [...new Set(r.cells.map((c) => Math.floor(c[2] + 0.01)))].sort((a, b) => a - b),
    flow, pilers, max: top.v, cap: BELT_PER_MIN[head?.itemId] * top.stack || null,
  };
}

/**
 * 点工厂时右栏那张放大的图：整张图纸照 info.box 取景（工厂居中），每台分拣器落在带上的那头压一个货物图标，框是那条带的颜色，
 * 别的工厂和分拣器淡下去，只有点的这台和它的分拣器是实的
 * （用户 12/26「用图片的方式快速知道抓的都是什么货物」）；同一样东西挨着抓的只放一个，不同的挨得近就都缩小一点。图标没读进来的写线号
 */
export function zoomSvg(d, info) {
  const F = (v) => +Number(v).toFixed(3), { x, y, w, h } = info.box;
  const spots = [];
  for (const r of info.rows) for (const at of r.ats) if (!spots.some((s) => s.r === r && Math.hypot(s.at[0] - at[0], s.at[1] - at[1]) < 1.9)) spots.push({ r, at });
  let size = ICON;
  spots.forEach((a, i) => spots.slice(i + 1).forEach((b) => { size = Math.min(size, Math.max(Math.abs(a.at[0] - b.at[0]), Math.abs(a.at[1] - b.at[1])) - 0.06); }));
  size = Math.max(0.66, size);
  const marks = spots.map(({ r, at: [cx, cy] }) => {
    const href = pic(ITEMS.get(r.item)?.name ?? ''), s = size - 0.1;
    if (!href) return r.n ? bulletSvg(d.model, { cell: [F(cx), F(cy)], item: r.item }) : '';
    return `<g class="gn-mz-i" data-item="${r.item}" style="--c:${r.n ? beltVar(r.n) : 'var(--ink)'}"><title>${r.name}</title><rect x="${F(cx - size / 2)}" y="${F(cy - size / 2)}" width="${F(size)}" height="${F(size)}"/><image href="${href}" x="${F(cx - s / 2)}" y="${F(cy - s / 2)}" width="${F(s)}" height="${F(s)}"/></g>`;
  }).join('');
  const own = machineSvg(d.model.machines.find((m) => m.index === info.index)) + d.model.sorters.filter((s) => info.arms.has(s.index)).map(sorterSvg).join('');
  return `<svg class="gn-mz nx-sheet" xmlns="http://www.w3.org/2000/svg" viewBox="${F(x)} ${F(y)} ${F(w)} ${F(h)}" aria-label="${info.name} ${info.tag} 放大"><defs>${sheetDefs()}</defs><g class="gn-mz-bg">${d.bodyIn?.(info.box) ?? d.body}</g>${own}${marks}</svg>`;
}
