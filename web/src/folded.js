// 叠好的蓝图 → 页面要的图和数。叠带（src/plan/fold）只换位置和带子怎么走，工厂、站、每条带连着谁都不变，
// 所以从平铺那张的结果（describePlan）出发，照叠好的蓝图把坐标、带子换掉，别的照旧。
// 对得上靠两件事：工厂按从下到上、从左到右的先后没变；带子一条条的先后和平铺的蓝图一样（fold/write.js 照原图的次序写）。
// 只供增产剂的带例外：喂哪几台可以换，喂空了的不要了（rust/crates/fold/src/mend/share.rs）。
import { fromStr, openBlueprint } from '../../src/vendor/codec/parser.js';
import { RECIPES, factory } from '../../src/gamedata.js';
import { COATER_BEHIND } from '../../src/rules/coater.js';
import { rightAngle } from '../../src/plan/fold/common.js';

const isBelt = (b) => b?.itemId >= 2001 && b.itemId <= 2003;
const isSorter = (b) => b?.itemId >= 2011 && b.itemId <= 2014;
const STATIONS = new Set([2103, 2104]);
const POWER = new Set([2201, 2212]);
const RIDERS = { 2313: 'coater', 2040: 'piler', 2020: 'splitter' };
const cellOf = (b) => [Math.round(b.localOffset[0].x), Math.round(b.localOffset[0].y), Math.round(b.localOffset[0].z * 2) / 2];

/** 一张蓝图里的带子一条条串好（中间隔着自动集装机的算一条），按带头在建筑表里的先后 */
function beltLines(B) {
  const by = new Map(B.map((b) => [b.index, b]));
  const outOf = new Map(B.filter((b) => isBelt(b) && by.get(b.inputObjIdx)?.itemId === 2040).map((b) => [b.inputObjIdx, b]));
  const after = (b) => {
    const n = by.get(b.outputObjIdx);
    return n?.itemId === 2040 ? outOf.get(n.index) : isBelt(n) ? n : null;
  };
  const fed = new Set();
  for (const b of B) if (isBelt(b)) fed.add(after(b)?.index);
  const lineOf = new Map(); // 带子编号 → 第几条
  const lines = B.filter((b) => isBelt(b) && !fed.has(b.index)).map((head, k) => {
    const belts = [];
    for (let b = head; b; b = after(b)) belts.push(b), lineOf.set(b.index, k);
    // 集装机那一格是两节，画图算一格
    const cells = belts.map(cellOf).filter((c, i, all) => !i || c.some((v, j) => v !== all[i - 1][j]));
    return { belts, cells, from: by.get(head.inputObjIdx), to: by.get(belts.at(-1).outputObjIdx) };
  });
  return { lines, lineOf, by, B };
}

/** 只供增产剂的带：{ keys 第几条 → 是哪一类（来路、物品、哪级带）, eats 第几条 → 喂的喷涂机一分钟喷几个（只拿来分份额） } */
function sprayLines({ lines, lineOf, by, B }) {
  const busy = new Set(); // 有工厂取放、有喷涂机骑着、送进分流器或站的
  const onCell = new Map();
  const takers = new Map(); // 第几条 → 取料的 [在第几节, 工厂]
  lines.forEach(({ belts, to }, k) => {
    if (to) busy.add(k);
    for (const b of belts) {
      onCell.set(`${cellOf(b)}`, b);
      if (by.get(b.outputObjIdx)?.itemId === 2040) busy.add(k);
    }
  });
  for (const s of B.filter(isSorter)) {
    const [from, to] = [by.get(s.inputObjIdx), by.get(s.outputObjIdx)];
    const k = lineOf.get((isBelt(from) ? from : to).index);
    busy.add(k);
    if (isBelt(from)) (takers.get(k) ?? takers.set(k, []).get(k)).push([lines[k].belts.indexOf(from), to]);
  }
  const eats = new Map();
  for (const c of B.filter((b) => b.itemId === 2313)) {
    const [x, y, z] = cellOf(c);
    const [dx, dy] = COATER_BEHIND[rightAngle(c)];
    const [on, feed] = [onCell.get(`${[x, y, z]}`), onCell.get(`${[x + dx, y + dy, z + 1]}`)];
    if (!on || !feed) continue;
    const k = lineOf.get(on.index);
    busy.add(k);
    const i = lines[k].belts.indexOf(on);
    const made = new Set((takers.get(k) ?? []).filter((t) => t[0] > i).map((t) => t[1]));
    const eat = [...made].reduce((n, f) => {
      const r = RECIPES.get(f.recipeId);
      return r ? n + (Math.max(...r.inputs.map((q) => q.count)) / r.time) * factory(f.itemId).speed : n;
    }, 0);
    const f = lineOf.get(feed.index);
    eats.set(f, (eats.get(f) ?? 0) + eat);
  }
  const stations = B.filter((b) => STATIONS.has(b.itemId));
  const keys = new Map();
  for (const k of eats.keys()) {
    if (busy.has(k)) continue;
    const { from, belts: [head] } = lines[k];
    const slot = from?.parameters?.slots?.[head.inputFromSlot];
    const come = !from ? `口${head.parameters?.iconId}` : STATIONS.has(from.itemId) ? `站${stations.indexOf(from)}/${from.parameters?.storage?.[slot?.storageIdx - 1]?.itemId}` : `${from.itemId}`;
    keys.set(k, `${come}/${head.itemId}`);
  }
  return { keys, eats };
}

/** 现在的第几条 → 平铺时的第几条。增产剂带同一类的分不出谁是谁，照先后认 */
function matchLines(old, now) {
  const [a, b] = [sprayLines(old), sprayLines(now)];
  const rest = (l, s) => l.lines.map((_, k) => k).filter((k) => !s.keys.has(k));
  const [plain, left] = [rest(old, a), rest(now, b)];
  if (plain.length !== left.length) throw new Error('带子的条数对不上');
  const was = [];
  left.forEach((k, i) => (was[k] = plain[i]));
  const pools = new Map();
  for (const [k, key] of [...a.keys].sort((p, q) => p[0] - q[0])) (pools.get(key) ?? pools.set(key, []).get(key)).push(k);
  for (const [k, key] of [...b.keys].sort((p, q) => p[0] - q[0])) {
    was[k] = pools.get(key)?.shift();
    if (was[k] == null) throw new Error('增产剂带对不上');
  }
  /** 平铺时第 j 条边上来的增产剂带，现在是第几条、送多少（rateOf 平铺时每条的）。喂的喷涂机换过的，同一类的合起来照现在喂的重分。并没了的 k 是 -1 */
  const feed = (j, rateOf) => {
    const k = was.indexOf(j);
    if (!a.keys.has(j) || k < 0) return { k, rate: rateOf(j) };
    const alike = (s, key) => [...s.keys].filter((q) => q[1] === key).map((q) => q[0]);
    const [before, after] = [alike(a, a.keys.get(j)), alike(b, b.keys.get(k))];
    if (before.length === after.length && after.every((q) => Math.abs(b.eats.get(q) - a.eats.get(was[q])) < 1e-6)) return { k, rate: rateOf(j) };
    const all = after.reduce((n, q) => n + b.eats.get(q), 0);
    return { k, rate: before.reduce((n, q) => n + rateOf(q), 0) * (all ? b.eats.get(k) / all : 1 / after.length) };
  };
  return { was, feed };
}

/**
 * d 平铺那张的结果（describePlan 给的），plain 它的蓝图（蓝图码，或者 parser.js 的 pack 给的），str 叠好的蓝图。返回 { model, ports, stations, lines, stats }，
 * 给页面画图、列站口用；对不上时抛错，调用方照旧用平铺的
 */
export function foldedLook(d, plain, str) {
  const A = openBlueprint(plain);
  const F = fromStr(str);
  const B = F.buildings;
  const { x: width, y: height } = F.areas[0].size;
  const old = beltLines(A.buildings);
  const now = beltLines(B);
  const { was: wasLine, feed } = matchLines(old, now);
  const m = d.model;
  const [ox, oy] = [m.origin?.x ?? 0, m.origin?.y ?? 0];

  // 平铺的每条带是图上哪一条：按格子找，物品、颜色照它
  const routeAt = new Map();
  for (const r of m.routes) for (const [x, y, z] of r.cells) routeAt.set(`${x + ox},${y + oy},${z}`, r);
  const routeOf = old.lines.map((l) => {
    for (const c of l.cells) if (routeAt.has(`${c}`)) return routeAt.get(`${c}`);
    throw new Error('有一条带对不上');
  });
  const routes = now.lines.map((l, k) => {
    const r = routeOf[wasLine[k]];
    return { ...r, cells: l.cells, inPort: !l.from && !!r.inPort, outPort: !l.to && !!r.outPort };
  });

  // 工厂：叠起来的只看最下面那层
  const machines = B.filter((b) => b.recipeId > 0 && b.localOffset[0].z < 0.1).map((b) => ({ b, x: Math.round(b.localOffset[0].x), y: Math.round(b.localOffset[0].y) })).sort((p, q) => p.y - q.y || p.x - q.x);
  const groupOf = new Map(); // 工厂的编号 → 图上那一组
  let i = 0;
  const rows = m.rows.map((row) => {
    let cy = null;
    const groups = row.groups.map((g) => ({ ...g, centers: g.centers.map(() => {
      const q = machines[i++];
      if (!q || (cy != null && q.y !== cy)) throw new Error('工厂对不上');
      cy = q.y;
      groupOf.set(q.b.index, g);
      return q.x;
    }) }));
    return { ...row, cy, groups };
  });
  if (i !== machines.length) throw new Error('工厂的台数对不上');

  const by = new Map(B.map((b) => [b.index, b]));
  const mixed = m.sorters.some((s) => s.sorterId);
  const sorters = B.filter(isSorter).map((b) => {
    const from = by.get(b.inputObjIdx);
    const out = !isBelt(from);
    const [factory, belt] = out ? [from, by.get(b.outputObjIdx)] : [by.get(b.outputObjIdx), from];
    const [f, e] = out ? b.localOffset : [...b.localOffset].reverse();
    const g = groupOf.get(factory.index);
    const across = Math.abs(f.y - e.y) < 0.1; // 研究站夹带的横着接
    return {
      x: f.x, y0: f.y, y1: across ? f.y : Math.round(e.y), ...(across && { x1: Math.round(e.x) }), io: out ? 'out' : 'in', itemId: routes[now.lineOf.get(belt.index)].itemId,
      factoryItem: g?.item, len: b.parameters?.length ?? 1, bid: g?.id, ...(mixed && { sorterId: b.itemId, beltId: belt.itemId }),
    };
  });
  const stationB = B.filter((b) => STATIONS.has(b.itemId));
  const nodes = B.filter((b) => POWER.has(b.itemId)).map((b) => ({ x: b.localOffset[0].x, y: b.localOffset[0].y }));
  const model = {
    ...m, width, height, origin: { x: 0, y: 0 }, rows, routes, sorters,
    segments: [], legs: [], stubs: [], streets: [], trunk: null, stationSites: [],
    stations: stationB.map((b) => ({ x: Math.round(b.localOffset[0].x), y: Math.round(b.localOffset[0].y) })),
    power: m.power && { ...m.power, nodes },
    devices: B.filter((b) => RIDERS[b.itemId]).map((b) => ({ x: Math.round(b.localOffset[0].x), y: Math.round(b.localOffset[0].y), kind: RIDERS[b.itemId], ...(b.itemId === 2313 && { yaw: b.yaw?.[0] ?? 0 }) })),
  };

  // 边上的进出口：还是那条带，换成它现在的头、尾在哪
  const lineOfPort = (p) => old.lines.findIndex((l) => {
    const [x, y] = p.kind === 'in' ? l.cells[0] : l.cells.at(-1);
    return x === p.x + ox && y === p.y;
  });
  const rates = new Map(d.ports.map((p) => [lineOfPort(p), p.rate]));
  const ports = d.ports.flatMap((p) => {
    const j = lineOfPort(p);
    if (j < 0) return [p]; // 接站的产线这一项页面不看
    const { k, rate } = feed(j, (q) => rates.get(q) ?? 0);
    if (k < 0) return []; // 并到别的增产剂带上去了
    const [x, y] = p.kind === 'in' ? now.lines[k].cells[0] : now.lines[k].cells.at(-1);
    return [{ ...p, rate, side: x < width / 2 ? '左' : '右', x, y }];
  });
  // 站口可能换了位置：照蓝图里现在接着的口写
  const stations = d.stations.map((st, k) => {
    const b = stationB[k];
    const used = now.lines.flatMap((l, j) => [
      ...(l.from === b ? [{ slot: l.belts[0].inputFromSlot, dir: 'out', j }] : []),
      ...(l.to === b ? [{ slot: l.belts.at(-1).outputToSlot, dir: 'in', j }] : []),
    ]);
    const was = old.lines.map((l) => ({ from: l.from && l.belts[0].inputFromSlot, to: l.to && l.belts.at(-1).outputToSlot }));
    const itemAt = (u) => st.ports.find((q) => q.slot === (u.dir === 'out' ? was[wasLine[u.j]].from : was[wasLine[u.j]].to))?.item;
    return { ...st, ...model.stations[k], ports: used.map((u) => ({ slot: u.slot, dir: st.ports.find((q) => q.slot === (u.dir === 'out' ? was[wasLine[u.j]].from : was[wasLine[u.j]].to))?.dir ?? u.dir, item: itemAt(u) ?? '' })).sort((a, c) => a.slot - c.slot) };
  });
  return { model, ports, stations, routes, power: nodes.length, belts: B.filter(isBelt).length };
}
