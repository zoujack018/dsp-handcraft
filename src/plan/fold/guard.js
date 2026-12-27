// 叠完的图过两道关，都只看蓝图，不用叠带自己的模型：
//   sameLine    叠前叠后是不是同一条线。独立检查（emit/check.js）看不出叠带把线接错了：剪断一条、分拣器改接到同一格的另一条带，它都是 0 错
//   foldFaults  有没有没进游戏贴过、或者会接错的写法
import { COATER_BEHIND } from '../../rules/coater.js';
import { COATER, PILER, SPLITTER, SUBSTATION, TOWER, isBelt, isSorter, isStation, rightAngle } from './common.js';

const belt = (b) => !!b && isBelt(b.itemId);
const station = (b) => !!b && isStation(b.itemId);
const pos = (b) => b.localOffset[0];
const cell = (x, y, z) => `${Math.round(x)},${Math.round(y)},${Math.round(z * 2)}`;
/** 是哪种建筑：物品号和模型号都算，游戏里摆出来看的是模型号 */
const kindOf = (b) => `${b.itemId}/${b.modelIndex}`;
const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** 读成「每条带连着谁」。读不成一条条带的（并带、成环、分拣器没接上）抛错 */
function readLine(bp) {
  const B = bp.buildings;
  const at = new Map(B.map((b) => [b.index, b]));

  // 建筑按位置编号（下到上、左到右、低到高）：叠带不换它们的先后。站按写出来的先后
  const others = B.filter((b) => !isBelt(b.itemId) && !isSorter(b.itemId) && b.itemId !== SUBSTATION && b.itemId !== TOWER && b.itemId !== COATER && b.itemId !== PILER && b.itemId !== SPLITTER);
  const stations = others.filter(station);
  const machines = others.filter((b) => !station(b)).sort((a, b) => pos(a).y - pos(b).y || pos(a).x - pos(b).x || pos(a).z - pos(b).z);
  const name = new Map([...machines.map((b, i) => [b.index, `F${i}`]), ...stations.map((b, i) => [b.index, `S${i}`])]);

  // 带子串成一条条
  const outOf = new Map(); // 集装机 → 从它出来的那节带
  for (const b of B) if (belt(b) && at.get(b.inputObjIdx)?.itemId === PILER) outOf.set(b.inputObjIdx, b);
  const after = (b) => {
    const next = at.get(b.outputObjIdx);
    return next?.itemId === PILER ? outOf.get(next.index) : belt(next) ? next : null;
  };
  const fed = new Set();
  for (const b of B) {
    const next = belt(b) ? after(b) : null;
    if (!next) continue;
    if (fed.has(next.index)) throw new Error('两条带并进一条');
    fed.add(next.index);
  }
  const chains = [];
  const where = new Map(); // 带子编号 → [第几条, 第几节]
  const onCell = new Map();
  for (const head of B) {
    if (!belt(head) || fed.has(head.index)) continue;
    const list = [];
    const piles = [];
    for (let b = head; b; b = after(b)) {
      if (at.get(b.outputObjIdx)?.itemId === PILER) piles.push(list.length);
      where.set(b.index, [chains.length, list.length]);
      onCell.set(cell(pos(b).x, pos(b).y, pos(b).z), [chains.length, list.length]);
      list.push(b);
    }
    chains.push(Object.assign(list, { piles }));
  }
  if (where.size !== B.filter(belt).length) throw new Error('带子成环');

  const usedPorts = [];
  const port = (index, slot) => {
    const b = at.get(index);
    if (!b) return '-';
    if (b.itemId === SPLITTER) return '分流器';
    if (station(b)) usedPorts.push(`${index}:${slot}`);
    // 站口可以换位置，只要还是同一格货、同一个方向：按口的设置认，不按口号认
    return `${name.get(index)}#${JSON.stringify(b.parameters?.slots?.[slot] ?? null)}`;
  };
  const icon = (b) => JSON.stringify(b.parameters?.iconId ?? null);
  const lines = chains.map((list) => {
    const head = list[0];
    const tail = list.at(-1);
    const tiers = [...new Set(list.map(kindOf))].sort(); // 哪怕只有一节换成慢的，整条都慢
    const from = at.get(head.inputObjIdx);
    const item = station(from) ? from.parameters?.storage?.[(from.parameters?.slots?.[head.inputFromSlot]?.storageIdx ?? 0) - 1]?.itemId : head.parameters?.iconId;
    return { item: item ?? 0, fan: at.get(tail.outputObjIdx)?.itemId === SPLITTER, ends: `${port(head.inputObjIdx, head.inputFromSlot)}>${port(tail.outputObjIdx, tail.outputToSlot)}|${icon(head)}|${icon(tail)}|${tiers}`, sorters: [], coats: [], piles: list.piles, feeds: 0, by: [] };
  });

  // 喷涂机：骑在哪条带上、哪条带喂它
  let loose = 0;
  const into = new Map(chains.flatMap((list, i) => (at.get(list.at(-1).outputObjIdx)?.itemId === SPLITTER ? [[list.at(-1).outputObjIdx, i]] : [])));
  const itemOf = (i, depth = 0) => {
    const up = into.get(chains[i][0].inputObjIdx);
    return up == null || depth > 50 ? lines[i].item : itemOf(up, depth + 1);
  };
  const coaters = B.filter((b) => b.itemId === COATER);
  for (const c of coaters) {
    const { x, y, z } = pos(c);
    const [bx, by] = COATER_BEHIND[rightAngle(c)];
    const on = onCell.get(cell(x, y, z));
    const feed = onCell.get(cell(x + bx, y + by, z + 1));
    if (!on || !feed) loose++;
    if (on) lines[on[0]].coats.push(on[1]);
    if (feed) lines[feed[0]].feeds++;
    if (on && feed) lines[on[0]].by.push(itemOf(feed[0]));
  }
  // 分拣器：接哪台、放还是取、哪一档、过滤什么，它上游有几台喷涂机
  const sorters = B.filter((b) => isSorter(b.itemId));
  for (const s of sorters) {
    const from = at.get(s.inputObjIdx);
    const to = at.get(s.outputObjIdx);
    const put = belt(to);
    const [on, other] = put ? [to, from] : [from, to];
    if (!belt(on) || !other) throw new Error('分拣器没接上带子');
    const [chain, i] = where.get(on.index);
    lines[chain].sorters.push({ i, text: `${put ? '+' : '-'}${name.get(other.index)}:${kindOf(s)}:${s.filterId}` });
  }
  // 分流器分出来的带，按它上游那条是什么认（一路认到进口）
  const from = (i, depth = 0) => {
    const up = into.get(chains[i][0].inputObjIdx);
    return up == null || depth > 50 ? '' : `分自（${text(lines[up], up, depth + 1)}）`;
  };
  // 只喂喷涂机的增产剂带另算：哪条喂哪几台可以换，喂空了的可以不要（rust/crates/fold/src/mend/share.rs）
  const spray = (l) => l.feeds > 0 && !l.sorters.length && !l.coats.length && !l.piles.length && !l.fan;
  const text = (l, i, depth = 0) => `${from(i, depth)}${l.ends}|喷${l.by.sort().join()}|供${spray(l) ? '' : l.feeds}|集${l.piles.length}|${l.sorters.map((s) => `${s.text}:${l.coats.filter((k) => k < s.i).length}:${l.piles.filter((k) => k < s.i).length}`).sort().join()}`;
  return {
    machines: machines.map((b) => `${kindOf(b)}:${b.recipeId}:${JSON.stringify(b.parameters)}`),
    stations: stations.map((b) => `${kindOf(b)}:${JSON.stringify({ ...b.parameters, slots: null })}`),
    ports: stations.flatMap((b, i) => (b.parameters?.slots ?? []).filter((s) => s.dir).map((s) => `${i}:${JSON.stringify(s)}`)).sort(byText),
    coaters: coaters.map((b) => `${kindOf(b)}:${JSON.stringify(b.parameters)}`).sort(byText),
    sorters: sorters.length,
    pilers: B.filter((b) => b.itemId === PILER).length,
    fans: B.filter((b) => b.itemId === SPLITTER).length,
    lines: lines.flatMap((l, i) => (spray(l) ? [] : [text(l, i)])).sort(byText),
    sprays: lines.flatMap((l, i) => (spray(l) ? [text(l, i)] : [])).sort(byText),
    loose,
    portTwice: new Set(usedPorts).size !== usedPorts.length,
  };
}

/**
 * 叠前叠后是不是同一条线：工厂、配方、站和站格一样，每条带连着同样的站口、同样的工厂，带子和分拣器没换慢的，该喷的都喷到。
 * before、after 是解开的蓝图（fromStr）。一样返回 null，不一样返回哪里不一样
 */
export function sameLine(before, after) {
  let a;
  let b;
  try {
    a = readLine(before);
    b = readLine(after);
  } catch (e) {
    return e.message;
  }
  const differ = (x, y) => x.length !== y.length || x.some((v, i) => v !== y[i]);
  if (differ(a.machines, b.machines)) return '工厂或配方不一样';
  // 站口只许少在不要了的那几条增产剂带上
  if (differ(a.stations, b.stations) || !within(b.ports, a.ports) || a.ports.length - b.ports.length > a.sprays.length - b.sprays.length) return '站不一样';
  if (b.portTwice) return '一个站口接两条带';
  if (a.sorters !== b.sorters) return `分拣器 ${a.sorters} → ${b.sorters} 根`;
  if (a.pilers !== b.pilers) return `自动集装机 ${a.pilers} → ${b.pilers} 台`;
  if (a.fans !== b.fans) return `四向分流器 ${a.fans} → ${b.fans} 台`;
  if (differ(a.coaters, b.coaters)) return '喷涂机不一样';
  if (b.loose) return `${b.loose} 台喷涂机没压在带上`;
  if (a.lines.length !== b.lines.length) return `带子 ${a.lines.length} → ${b.lines.length} 条`;
  if (!within(b.sprays, a.sprays)) return '增产剂带的来路不一样';
  const changed = a.lines.filter((v, i) => v !== b.lines[i]).length;
  if (changed) return `${changed} 条带连的不一样`;
  const over = overArm(after);
  return over > overArm(before) ? `手臂头顶有 ${over} 处半层带` : null;
}

/** few 里的每一样 all 里都有，不多出来（两个都排好序了） */
function within(few, all) {
  let i = 0;
  return few.every((v) => {
    while (i < all.length && all[i] !== v) i++;
    return i++ < all.length;
  });
}

/** 接在带子上的分拣器：{ s, belt 接的那节带, machine 另一头, put 往带上放 } */
function sortersOnBelt(bp) {
  const at = new Map(bp.buildings.map((b) => [b.index, b]));
  return bp.buildings.flatMap((s) => {
    if (!isSorter(s.itemId)) return [];
    const from = at.get(s.inputObjIdx);
    const to = at.get(s.outputObjIdx);
    if (belt(to)) return [{ s, belt: to, machine: from, put: true }];
    return belt(from) ? [{ s, belt: from, machine: to, put: false }] : [];
  });
}

/** 分拣器手臂中间那几格（不算接带子的那格）头顶有几处半层带：半层带离地不到一层，会碰手臂 */
export function overArm(bp) {
  const half = new Set();
  for (const b of bp.buildings) if (belt(b) && pos(b).z > 0.05 && pos(b).z < 0.95) half.add(cell(pos(b).x, pos(b).y, 0));
  let n = 0;
  for (const { s, belt: on } of sortersOnBelt(bp)) {
    const p = pos(on);
    const [a, b] = s.localOffset;
    const far = Math.hypot(a.x - p.x, a.y - p.y) < Math.hypot(b.x - p.x, b.y - p.y) ? b : a; // 工厂那一头
    const [x, y, u, v] = [p.x, p.y, far.x, far.y].map(Math.round);
    const steps = Math.max(Math.abs(u - x), Math.abs(v - y));
    for (let k = 1; k <= steps; k++) if (half.has(cell(x + ((u - x) * k) / steps, y + ((v - y) * k) / steps, 0))) n++;
  }
  return n;
}

const onHalf = (b) => Math.abs(pos(b).z - 0.5) <= 0.1;
/** 分拣器接带子那一头的高度对不对：接半层带写 0.4，高纬度有的写 0.3（write.js 的 armZ），两种用户都贴过，别的和带子一样高 */
const endFits = (z, on) => (onHalf(on) ? z > 0.299 && z < 0.401 : Math.abs(z - pos(on).z) <= 0.1);

/**
 * 门：叠带的图里有没有没把握的写法。没有返回 null，有返回说法。
 *   一格里升降超过 lift 层（默认 1）；
 *   分拣器那一头的高度和它接的带对不上：接半层带的写成 0，会接到底下那条地面带上，别的检查都看不出来；
 *   behind 为真时，喷涂机背后比它高一层半的地方有带也不许。用户 2026/12/24 在游戏里贴过这种写法，过了（game-rules 第 97 条），所以默认放行：
 *   拿考试那 647 张块量，全喷的块叠成的从 198 张变 280 张，总面积少 4.4%。
 * 「原地升一层半」也贴过、过了，还是拦着：叠带自己走不出这种带，647 张里一张没有。放宽是 { lift: 1.5 }。
 * untried 为真时，没贴过的机型接了半层带也算（见 untriedMachines）
 */
export function foldFaults(bp, { lift = 1, behind = false, untried = false } = {}) {
  const at = new Map(bp.buildings.map((b) => [b.index, b]));
  const heights = new Map(); // 每格上有哪些高度的带
  let steep = 0;
  for (const b of bp.buildings) {
    if (!belt(b)) continue;
    const { x, y, z } = pos(b);
    const k = cell(x, y, 0);
    if (!heights.has(k)) heights.set(k, []);
    heights.get(k).push(z);
    const next = at.get(b.outputObjIdx);
    if (belt(next) && Math.abs(pos(next).z - z) > lift + 0.05) steep++;
  }
  const arms = sortersOnBelt(bp).filter(({ s, belt: on, put }) => !endFits(s.localOffset[put ? 1 : 0].z, on)).length;
  let coats = 0;
  if (behind)
    for (const c of bp.buildings) {
      if (c.itemId !== COATER) continue;
      const { x, y, z } = pos(c);
      const [bx, by] = COATER_BEHIND[rightAngle(c)];
      if ((heights.get(cell(x + bx, y + by, 0)) ?? []).some((v) => Math.abs(v - z - 1.5) < 0.1)) coats++;
    }
  const strange = untried ? untriedMachines(bp) : [];
  const faults = [
    steep && `一格升降超过${lift === 1 ? '一' : ` ${lift} `}层 ${steep} 处`,
    arms && `分拣器的高度和它接的带对不上 ${arms} 根`,
    coats && `喷涂机背后有高一层半的带 ${coats} 处`,
    strange.length && `没贴过的机型接半层带：${strange.join('、')}`,
  ].filter(Boolean);
  return faults.length ? faults.join('、') : null;
}

/**
 * 没在游戏里贴过「分拣器接半层带」的机型（game-rules 第 97 条最后一行）：电弧熔炉、负熵熔炉、制造台 Mk.I、Mk.II、重组式、化工厂、
 * 分馏塔。研究站从半层带取料贴过，往半层带放成品没贴过。自演化研究站（2902）那几张图里也没有，和研究站一个外形，一起记着
 */
export const UNTRIED = new Set([2302, 2319, 2303, 2304, 2318, 2309, 2314, 2902]);
const UNTRIED_PUT = new Set([2901]);

/** 图里有哪些机型是没贴过却接了半层带的：[机型号]，从小到大 */
export function untriedMachines(bp) {
  const out = new Set();
  for (const { belt: on, machine, put } of sortersOnBelt(bp)) if (machine && onHalf(on) && (UNTRIED.has(machine.itemId) || (put && UNTRIED_PUT.has(machine.itemId)))) out.add(machine.itemId);
  return [...out].sort((a, b) => a - b);
}
