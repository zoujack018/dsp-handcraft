// 从蓝图读出「料怎么流」的网络，交给 Rust 的 flow（rust/crates/flow）逐帧跑一遍，量每种成品一分钟真能出多少。
// 只读蓝图本身，不看规划器的数据：检查的是玩家贴下去的那张。有不认得的东西就整张不量（unsupported），不硬算。
// 现在不认：设了优先口或过滤的四向分流器、分馏塔、一条带里混两级、环带、集装机拆货。
import { fromStr } from '../vendor/codec/parser.js';
import { RECIPES, factory, ITEMS } from '../gamedata.js';

const TRIP = { 2011: 20, 2012: 10, 2013: 5, 2014: 3 }; // 分拣器伸 1 格，去一趟几帧
const BELT = { 2001: 1, 2002: 2, 2003: 5 }; // 每帧走几小段
const STATION = new Set([2103, 2104]);
const SPLITTER = 2020;
const PILER = 2040;
const COATER = 2313;
const WARPER = 1210;
const CELL = 21; // 一格带子分几小段
const MID = 10; // 格子中心是第几小段

const name = (id) => ITEMS.get(id)?.name ?? String(id);
/** 认不得的（分馏塔、别的模组的）返回 null */
const factoryOf = (id) => {
  try {
    return factory(id);
  } catch {
    return null;
  }
};

/**
 * 蓝图字符串（或者还没编码的建筑表）→ { net, made, mixed }，或者 { unsupported: [原因…] }。made：图里工厂做得出来的物品；
 * mixed：出口上又有工厂做的、又有站里发来的，分不清产了多少的物品
 */
export function flowNet(bp) {
  const B = typeof bp === 'string' ? fromStr(bp.trim()).buildings : bp;
  const byIndex = new Map(B.map((b) => [b.index, b]));
  const bad = new Set();
  const belts = B.filter((b) => BELT[b.itemId]);
  const isBelt = (b) => !!b && !!BELT[b.itemId];

  // 带子一节节连成条。并进来的支带另算一条，带尾接到主带上
  const into = new Map(); // 这一节 → 接到它的带子
  for (const b of belts) {
    const n = byIndex.get(b.outputObjIdx);
    if (!isBelt(n)) continue;
    if (!into.has(n.index)) into.set(n.index, []);
    into.get(n.index).push(b);
  }
  const straight = (b) => (into.get(b.index) ?? []).find((x) => x.outputToSlot === 1) ?? null;
  const at = new Map(); // 这一节 → [第几条, 第几格]
  const lines = [];
  const trace = (head) => {
    const v = [];
    for (let b = head; b && !at.has(b.index);) {
      at.set(b.index, [lines.length, v.length]);
      v.push(b);
      const n = byIndex.get(b.outputObjIdx);
      b = isBelt(n) && straight(n) === b ? n : null;
    }
    lines.push(v);
  };
  for (const b of belts) if (!straight(b)) trace(b);
  for (const b of belts) {
    if (at.has(b.index)) continue;
    bad.add('环带');
    trace(b);
  }
  for (const v of lines) if (v.some((b) => b.itemId !== v[0].itemId)) bad.add('一条带里混了两级');
  const spot = (b) => {
    const [k, c] = at.get(b.index);
    return [k, c * CELL + MID];
  };

  // 工厂
  const facs = [];
  const facAt = new Map();
  for (const b of B) {
    if (isBelt(b) || TRIP[b.itemId] || STATION.has(b.itemId) || b.itemId === PILER || b.itemId === COATER || b.itemId === SPLITTER) continue;
    if (!b.recipeId) continue;
    const r = RECIPES.get(b.recipeId);
    const f = factoryOf(b.itemId);
    if (!r || !f) {
      bad.add(r ? name(b.itemId) : `配方 ${b.recipeId}`);
      continue;
    }
    facAt.set(b.index, facs.length);
    facs.push({
      lab: f.kind === 'lab', kind: r.type, spend: Math.round(r.time * 60) * 10000, speed: Math.round(f.speed * 10000),
      extra: (r.proliferator & 2) > 0 && !(b.parameters?.acceleratorMode > 0), up: -1,
      takes: r.inputs.map((x) => [x.id, x.count]), gives: r.outputs.map((x) => [x.id, x.count]),
    });
  }
  for (const b of B) {
    const me = facAt.get(b.index);
    const below = facAt.get(b.inputObjIdx);
    if (me != null && below != null && facs[me].lab && facs[below].lab) facs[below].up = me;
  }

  // 分拣器
  const end = (i) => {
    const x = byIndex.get(i);
    if (isBelt(x)) return spot(x);
    if (x && facAt.has(x.index)) return [facAt.get(x.index)];
    bad.add(`分拣器接到${x ? name(x.itemId) : '空处'}`);
    return [];
  };
  const arms = B.filter((b) => TRIP[b.itemId]).map((b) => ({
    from: end(b.inputObjIdx), to: end(b.outputObjIdx),
    trip: TRIP[b.itemId] * Math.max(1, Math.min(3, b.parameters?.length ?? 1)) * 10000,
    big: b.itemId === 2014, filter: b.filterId || 0,
  }));

  // 喷涂机：骑着的那节带，和背后那格上方一层的增产剂带
  const key = (b, x, y, z) => `${b.areaIndex ?? 0}:${x},${y},${z}`;
  const cellAt = new Map(belts.map((b) => {
    const p = b.localOffset[0];
    return [key(b, Math.round(p.x), Math.round(p.y), Math.round(p.z * 2) / 2), b];
  }));
  const coats = [];
  for (const b of B) {
    if (b.itemId !== COATER) continue;
    const p = b.localOffset[0];
    const [x, y, z] = [Math.round(p.x), Math.round(p.y), Math.round(p.z)];
    const turn = ((Math.round((Array.isArray(b.yaw) ? b.yaw[0] : b.yaw) / 90) % 4) + 4) % 4;
    const [dx, dy] = [[0, 1], [1, 0], [0, -1], [-1, 0]][turn];
    const on = cellAt.get(key(b, x, y, z));
    const feed = cellAt.get(key(b, x - dx, y - dy, z + 1));
    if (feed) coats.push({ on: on ? spot(on) : [], feed: spot(feed) });
    else bad.add('喷涂机没有增产剂带');
  }

  // 带头带尾
  const heads = [];
  const tails = [];
  const pilers = new Map();
  const pilerOf = (i) => {
    if (!pilers.has(i)) pilers.set(i, { from: -1, to: -1 });
    return pilers.get(i);
  };
  const sprayLine = new Set(coats.map((c) => c.feed[0]));
  const lastTake = new Map();
  for (const a of arms) if (a.from.length === 2) lastTake.set(a.from[0], Math.max(lastTake.get(a.from[0]) ?? 0, a.from[1]));
  // 四向分流器：送进它的、从它出来的各是哪几条带，照口号排
  const fans = new Map();
  for (const b of B) {
    if (b.itemId !== SPLITTER) continue;
    if (b.filterId || b.parameters?.priority?.some(Boolean)) bad.add('四向分流器设了优先口或过滤');
    fans.set(b.index, { from: [], to: [] });
  }
  lines.forEach((v, k) => {
    const [h, t] = [v[0], v.at(-1)];
    fans.get(t.outputObjIdx)?.from.push([t.outputToSlot, k]);
    fans.get(h.inputObjIdx)?.to.push([h.inputFromSlot, k]);
  });
  for (const f of fans.values()) {
    if (!f.from.length || !f.to.length) bad.add('四向分流器没接全');
    for (const side of ['from', 'to']) f[side] = f[side].sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  }
  // 一条带的料还会流到哪几条：并进别的带、过自动集装机、过四向分流器
  const next = lines.map((v) => {
    const n = byIndex.get(v.at(-1).outputObjIdx);
    if (isBelt(n)) return [at.get(n.index)[0]];
    if (n?.itemId === SPLITTER) return fans.get(n.index).to;
    return n?.itemId === PILER ? lines.flatMap((w, j) => (w[0].inputObjIdx === n.index ? [j] : [])) : [];
  });
  const flowsTo = (k) => {
    const s = new Set([k]);
    for (const j of s) for (const i of next[j]) s.add(i); // 边走边加：Set 会接着走到新加的
    return s;
  };
  const fed = new Set(arms.filter((a) => a.to.length === 2).map((a) => a.to[0]));
  const loaded = new Set([...fed].flatMap((k) => [...flowsTo(k)])); // 上面有工厂做的货的带子
  /** 这座站收得下哪几种：设了格子、上限不是 0 的；星际站另有翘曲器那格。收不下的堵在站口 */
  const keeps = (s) => [...s.parameters.storage.filter((x) => x?.itemId && x.max > 0).map((x) => x.itemId), ...(s.itemId === 2104 ? [WARPER] : [])];
  lines.forEach((v, k) => {
    const [h, t] = [v[0], v.at(-1)];
    const [s, n] = [byIndex.get(h.inputObjIdx), byIndex.get(t.outputObjIdx)];
    if (s && STATION.has(s.itemId)) {
      const at = s.parameters.slots[h.inputFromSlot]?.storageIdx;
      const box = s.parameters.storage[at - 1];
      const item = at === 6 ? WARPER : box?.itemId;
      if (!item) bad.add('站口没设物品');
      else if (at !== 6 && !(box.max > 0)) bad.add('站里有一格上限是 0'); // 不会自动补货，玩家自己放多少不知道
      else heads.push({ k, item, station: true, stack: s.parameters.pilerCount ?? 0, need: 0 });
    } else if (s?.itemId === PILER) pilerOf(s.index).to = k;
    else if (s && !isBelt(s)) {
      if (s.itemId !== SPLITTER) bad.add(`带子从${name(s.itemId)}出来`); // 从分流器分出来的，料看送进它的那几条
    }
    else if (!fed.has(k) && !v.some((b) => into.get(b.index)?.some((x) => at.get(x.index)[0] !== k))) {
      // 不接站的来料：谁也不往上放。物品看标签，没有标签就看取料的工厂用什么
      const tag = v.find((b) => b.parameters?.iconId)?.parameters;
      const item = tag?.iconId ?? commonNeed(arms, facs, k);
      if (item) heads.push({ k, item, station: false, stack: 0, need: tag?.count ?? 0 });
      else if (item === null) bad.add('来料的带子没标是什么');
    }
    if (isBelt(n)) tails.push({ k, to: spot(n), shared: false });
    else if (n && STATION.has(n.itemId)) tails.push({ k, to: [], shared: false, only: keeps(n) });
    else if (n?.itemId === PILER) {
      if (t.outputToSlot !== 1) bad.add('自动集装机拆货');
      pilerOf(n.index).from = k;
    } else if (n && n.itemId !== SPLITTER) bad.add(`带子接到${name(n.itemId)}`);
    else if (!n && !sprayLine.has(k) && loaded.has(k) && (lastTake.get(k) ?? -1) < (v.length - 1) * CELL) {
      // 不接站的出货口：最后一个取料口后面还有带子，料从带尾走。中间料的带子有人取、带尾又没贴标签的，是死胡同
      tails.push({ k, to: [], shared: lastTake.has(k) && !t.parameters?.iconId });
    }
  });
  for (const p of pilers.values()) if (p.from < 0 || p.to < 0) bad.add('自动集装机没接全');
  if (bad.size) return { unsupported: [...bad] };
  // 站和站之间递料的带子（共享一格翘曲器）：没有工厂往上放，出去的不算产量
  const mixed = new Set();
  for (const t of tails) {
    if (t.to.length) continue;
    t.pass = !loaded.has(t.k);
    if (!t.pass) for (const h of heads) if (flowsTo(h.k).has(t.k)) mixed.add(h.item);
  }
  return {
    net: { belts: lines.map((v) => [v.length * CELL, BELT[v[0].itemId]]), facs, arms, coats, pilers: [...pilers.values()], fans: [...fans.values()], heads, tails },
    made: new Set(facs.flatMap((f) => f.gives.map((x) => x[0]))), mixed,
  };
}

/** 这条带上取料的都用得上的那种原料（分拣器设了过滤的照过滤）；没人取返回 undefined，定不下是哪种返回 null */
function commonNeed(arms, facs, k) {
  const sets = arms.filter((a) => a.from.length === 2 && a.from[0] === k && a.to.length === 1)
    .map((a) => (a.filter ? [a.filter] : facs[a.to[0]].takes.map(([id]) => id)));
  if (!sets.length) return undefined;
  const all = sets.reduce((x, y) => x.filter((id) => y.includes(id)));
  return all.length === 1 ? all[0] : null;
}
