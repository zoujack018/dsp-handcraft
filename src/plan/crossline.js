// 跨线蓝图（高纬度图太高时，跨 46.8° 那条分割线排成两区）：先按图高把产线分成线南、线北两块，各排各的，块间的物品用带子在西边主干里过线。
//
// 为什么先分块：排完一整张再切，能放分割线的行很少（通道里的分拣器跨过轨道伸到两边的工厂，配电站、物流站也常在通道里），
// 过线的带子还要横着挪十几到几十格（线北格子宽，线南第 x 列对线北第 r·x 列）。分成两块各排，块和块之间天然是干净的，
// 块间的物品都走西边，过线的列挨着放在西边，过线的带子错开最多 0.25 格（游戏规则第 52 条，用户 2026/12/07 实测到半格都通）。
// 两块排出来的疏密不一样（线北 25 行窄，站、通道占得多），按估的面积分常常一块宽得多：balanceCross 按排出来的疏密换个分法再排，挑外框最小的。
// 宽按贴上去的比：线北一格比线南宽（46.8° 那条线 4/3），格数一样时线北往东伸出去（crossFrame）。
// 中间过线（用户 2026/12/10：「不要把所有的线都堆在最左边……传送带上下连接，在中间多连几条」）：排的时候块间物品的口留在段的端头、
// 引着排在靠线的那几条通道（routeOptions.westFree、seamEdge），拼的时候从段头接到靠线的那条边，线南第 a 列直接接线北第 round(0.75·a) 列（同一条经线），
// 南北过线（assembleMid、seamExits、routeMids）；两块口数对不上（要分流、合流）、中间接不上的才走西边主干。
import { beltCount } from '../emit/belt-label.js';
import buildingsData from '../../data/Buildings.json' with { type: 'json' };
import { reread, toStr } from '../vendor/codec/parser.js';
import { LANKY_FREE_LONG } from './layout/shared.js';
import { calculateLine } from './calculate.js';
import { num } from './steady.js';
import { item, factory, realItem, crossBands, latZone, BELT_IDS, BELT_SPEED, STATION_GAP, CELL_M } from '../gamedata.js';
import { translateLayout } from './coordinates.js';
import { fixedObstacles, linkWarpers, obstacleGrid, pathfind, ranOutOfSteps, withBudget, CUT, dirIndex, DIRS, midCosts } from './stations.js';
import { chainTiles } from '../model/layout.js';
import { copyOf, emitWarperLinks } from '../emit/blueprint.js';
import { ballMeets, solidOf } from '../emit/latitude.js';
import {
  CROSS_BAND, CROSS_BALANCE_ROUNDS, CROSS_TOL, CROSS_ITEM_SLACK, CROSS_MIN_GAIN, CROSS_STARVED_ROUNDS,
  CROSS_WEST_BUDGET as WEST_BUDGET, CROSS_WEST_PROBE as WEST_PROBE, CROSS_WEST_STATES as WEST_STATES,
  CROSS_WEST_TRIES, CROSS_WEST_FOUND, CROSS_MID_TRIES, CROSS_TRUNK_EXTRA, CROSS_SEAM_SHIFT,
  CROSS_DENSE as DENSE,
} from './tuning.js';

const BANDS_468 = crossBands(['mid', 'high']);
/** 46.8° 那条线（用户 2026/12/08：跨线一律跨这条）：线南 800 格那条带 50 行，线北 600 格那条带 25 行；ew 是那条带最窄（靠北的边）的格宽，赤道的几分之几 */
export const LINE_468 = { lat: 46.8, south: { rows: 50, cells: 800, ew: BANDS_468.south.ew }, north: { rows: 25, cells: 600, ew: BANDS_468.north.ew } };

/** 一台工厂大概占多少格（排进行里的宽 × 本体加上下的边，再加通道的一份），只用来按面积分块 */
function footprint(factoryId) {
  const f = factory(factoryId);
  return f.pitch * (f.bodyBelow + f.bodyAbove + 1 + 2);
}

const bases = new WeakMap();
/** 分块用的数：计算器的组（从目标往下排）、每组估的面积、整条线的流（副产物不算）。挑分法时同一条线要问几十遍，算过的记着；只读 */
function splitBase(input) {
  const key = JSON.stringify(input), was = bases.get(input);
  if (was?.key === key) return was.base;
  const calc = calculateLine(input);
  const units = calc.units;
  const area = new Map(units.map((u) => [u.id, u.count * footprint(u.factoryId)]));
  const total = units.reduce((a, u) => a + area.get(u.id), 0);
  const base = { calc, units, real: calc.flows.filter((f) => !f.byproduct), area, total };
  bases.set(input, { key, base });
  return base;
}

/** 线北是 north 那几组时块间来往的物品（原料、最终产物不算） */
function crossingOf(real, north) {
  const items = new Set();
  for (const f of real) {
    if (f.from === 'RAW' || f.to === 'OUT') continue;
    if (north.has(f.from) !== north.has(f.to)) items.add(f.itemId);
  }
  return items;
}

/**
 * 一种料过线前在自己这边就得喷，送过去的却有不用喷的：两边吃的是同一条带，那几组也喷上了，白用增产剂。
 * to 是吃它的几组 [{ here 在做它的这边, wet 要喷 }]
 */
const oversprays = (to) => to.some((x) => x.here && x.wet) && to.some((x) => !x.here && !x.wet);

/** 线北取前 k 组的每一种分法（k = 1 … 组数 − 1）：{ k, share（估的面积占比）, north, south（两块估的面积）, crossing: [物品编号], over 有没有白喷的 } */
function candidatesOf({ units, real, area, total }) {
  const out = [];
  let acc = 0;
  const north = new Set();
  const wet = new Set(units.filter((u) => u.spray).map((u) => u.id));
  for (let k = 1; k < units.length; k++) {
    north.add(units[k - 1].id);
    acc += area.get(units[k - 1].id);
    const crossing = [...crossingOf(real, north)];
    const over = crossing.some((id) => oversprays(real.filter((f) => f.itemId === id && f.to !== 'OUT').map((f) => ({ here: north.has(f.to) === north.has(f.from), wet: wet.has(f.to) }))));
    out.push({ k, share: acc / total, north: acc, south: total - acc, crossing, ...(over ? { over } : null) });
  }
  return out;
}

/** 同 candidatesOf，从 calculate() 的参数算 */
export const splitCandidates = (input) => candidatesOf(splitBase(input));

/**
 * 按图高分两块：线北一块（离最终产物近的那些组）、线南一块（其余，含冶炼）。计算器的组是从目标往下排的，
 * 线北取前 k 组；k 挑估的面积占比落在 share 附近（两块排成一样宽时线北占 北行数 ÷ 两边行数之和）、块间来往的物品最少的那个。
 * 返回 { k, south, north, crossing: [物品编号], share }，south / north 是 { groups, machines, area, targets, inputs, input }（input 是这一块自己的 calculate() 参数，同 modules.js）；
 * 只有一组、分不开时返回 null。按纬度区排的（input.zone）：哪一块那条带最窄的格（line 的 ew）也不比赤道那区窄，那块按赤道那区排
 * （东西向排得紧；那条带的格只会更宽，建筑只会离得更远）：46.8° 那条线北边 600 格那条带最窄 0.937，赤道那区按 0.918 排
 */
export function splitByHeight(input, line = LINE_468, { band = CROSS_BAND } = {}) {
  const base = splitBase(input);
  const k = defaultK(candidatesOf(base), line, band);
  return k == null ? null : splitFrom(input, base, k, line);
}

/** 线北取前 k 组的那种分法（同 splitByHeight 的返回）；k 不在 1 … 组数 − 1 里返回 null */
export function splitAt(input, k, line = LINE_468) {
  const base = splitBase(input);
  return k >= 1 && k < base.units.length ? splitFrom(input, base, k, line) : null;
}

/**
 * 一条线能怎么分两块：choices 是每种分法（candidatesOf），cands 是其中能保留全部进出口的，splitOf(k) 给出线北取前 k 组的两块，units 是组数。
 * 过线会把同种物品的所有口从站上摘掉。它也是整条线的进料或出货时，必须和消费者留在同一块，第一轮、后续重分和指定 k 都不能选这种切法。
 * 副产物也有单独的出货口，改接时 westPorts 按 realItem 匹配，会一起摘掉
 */
export function crossChoices(input, line = LINE_468) {
  const base = splitBase(input);
  const external = new Set(base.calc.flows.filter(f => (f.to === 'OUT' || f.from === 'RAW') && f.rate > 0).map(f => realItem(f.itemId)));
  const choices = candidatesOf(base);
  const can = choices.filter(c => !c.crossing.some(id => external.has(realItem(id)))), dry = can.filter(c => !c.over);
  return { units: base.units.length, choices, cands: dry.length ? dry : can, splitOf: (k) => splitFrom(input, base, k, line) };
}

/**
 * 两块各做一部分产量、互不相连（过线的物品一种都没有）：线北做全部目标的 f 份，线南做剩下的，两块都是从原料到成品的整条线。
 * 有一组工厂占了大半时（引力透镜的对撞机），整组只能放在线的一边，按组怎么分都是一块长一块短；这样分比例随便调。
 * 代价是每一组两边各取整，多几台。返回同 splitFrom，k 是「半」加线北占几成，多一个 rates: { south, north }（第一个目标两边各多少）
 */
export function splitHalves(input, f, line = LINE_468) {
  const { target, rate, ...rest } = input;
  const goals = input.targets?.length ? input.targets : [{ target, rate }];
  const eq = latZone('equator').ew;
  const block = (part, share) => {
    const own = { ...rest, ...(input.zone && line[part].ew >= eq && latZone(input.zone).ew < eq ? { zone: 'equator' } : null), targets: goals.map((t) => ({ target: t.target, rate: t.rate * share })) };
    const { calc, units, area, total } = splitBase(own);
    return { groups: units.map((u) => u.id), machines: units.reduce((a, u) => a + u.count, 0), area: total, targets: calc.targets.map((t) => ({ itemId: t.itemId, rate: t.rate })), inputs: calc.raw.map((x) => x.itemId), input: own };
  };
  const north = block('north', f);
  const south = block('south', 1 - f);
  return { k: `半${Math.round(f * 100)}`, north, south, crossing: [], share: +(north.area / (north.area + south.area)).toFixed(3), rates: { south: south.targets[0].rate, north: north.targets[0].rate } };
}

/**
 * 一块有多难排：机器身子占的格，加上带子（每种料几条带 × 做它、用它的几组各铺一段，一段折 CROSS_DENSE.foot 格）。
 * items 是 [{ rate 一分钟走多少, users 几组 }]，cap 是一条带最多运多少
 */
export const needOf = (body, items, cap) => body + DENSE.foot * items.reduce((a, it) => a + Math.ceil(it.rate / cap - 1e-6) * it.users, 0);
/** 两块各有多难排 → 两块都要排多宽（线南的格） */
export const widthOf = (south, north, line = LINE_468) => line.south.cells * Math.max(south / DENSE.south, north / DENSE.north);
/** 估的宽度、过线几种 → 分（越低越好）：超过一圈的加倍罚 */
export const denseScore = (W, belts, line = LINE_468) => W * Math.max(1, W / line.south.cells) ** 3 * (1 + DENSE.cross * belts);

/** 过线的料一共要几根带（一根最多运 cap） */
export const beltsAcross = (input, split, cap) => Object.values(crossShares(input, split)).reduce((a, x) => a + Math.ceil(x.between / cap - 1e-6), 0);

/**
 * 随便哪几组放线北的分法（splitFrom 只会从最终产物往回取前 k 组）：从每个「前 k 组」出发，一组一组换边、两组对换，换到换不动，
 * 让两块里更挤的那块尽量松、过线的带子尽量少。返回估得最好的 n 种，格式同 splitFrom
 */
export function splitAny(input, { n = DENSE.splits, cap, line = LINE_468 } = {}) {
  const base = splitBase(input);
  const { units, real, calc } = base;
  const external = new Set(calc.flows.filter((f) => (f.to === 'OUT' || f.from === 'RAW') && f.rate > 0).map((f) => realItem(f.itemId)));
  const at = new Map(units.map((u, i) => [u.id, i]));
  const body = units.map((u) => { const f = factory(u.factoryId); return u.count * f.pitch * (f.bodyBelow + f.bodyAbove + 1); });
  const items = new Map();
  for (const f of real) {
    const it = items.get(f.itemId) ?? items.set(f.itemId, { id: f.itemId, from: -1, out: 0, to: [], bad: external.has(realItem(f.itemId)) }).get(f.itemId);
    if (at.has(f.from)) it.from = at.get(f.from);
    if (at.has(f.to)) it.to.push([at.get(f.to), f.rate]);
    else it.out += f.rate;
  }
  const list = [...items.values()];
  const score = (north) => {
    const own = [0, 0];
    const lanes = [[], []];
    body.forEach((b, i) => (own[north[i]] += b));
    let cross = 0, waste = 0;
    for (const it of list) {
      const use = [0, 0], users = [0, 0];
      for (const [i, r] of it.to) { use[north[i]] += r; users[north[i]]++; }
      const home = it.from < 0 ? -1 : north[it.from];
      const over = home >= 0 && users[1 - home] > 0;
      if (over && it.bad) return Infinity;
      if (over && oversprays(it.to.map(([i]) => ({ here: north[i] === home, wet: !!units[i].spray })))) waste++;
      if (over) cross += Math.ceil(use[1 - home] / cap - 1e-6);
      for (const p of [0, 1]) {
        const made = home === p;
        const rate = made ? use[0] + use[1] + it.out : use[p];
        if (rate > 0) lanes[p].push({ rate, users: users[p] + (made ? 1 : 0) + (made && (over || it.out > 0) ? 1 : 0) });
      }
    }
    return denseScore(widthOf(needOf(own[0], lanes[0], cap), needOf(own[1], lanes[1], cap), line), cross, line) * (1 + DENSE.waste * waste);
  };
  const seen = new Map();
  const been = new Set(); // 走到过的几种分法
  const count = units.length;
  for (let k = 1; k < count; k++) {
    const x = units.map((_, i) => (i < k ? 1 : 0));
    let now = score(x);
    for (;;) {
      const key = x.join('');
      if (been.has(key)) { // 往后走的和上回一样，都记过了
        now = Infinity;
        break;
      }
      been.add(key);
      let best = null;
      const look = (...f) => {
        for (const i of f) x[i] ^= 1;
        const v = x.includes(1) && x.includes(0) ? score(x) : Infinity;
        for (const i of f) x[i] ^= 1;
        if (v < now - 1e-9 && (!best || v < best.v)) best = { v, f };
        if (v < Infinity && f.length === 1) seen.set(units.map((_, i) => (f.includes(i) ? 1 - x[i] : x[i])).join(''), v);
      };
      for (let i = 0; i < count; i++) look(i);
      for (let i = 0; i < count; i++) for (let j = 0; j < i; j++) if (x[i] !== x[j]) look(i, j);
      if (!best) break;
      for (const i of best.f) x[i] ^= 1;
      now = best.v;
    }
    if (now < Infinity) seen.set(x.join(''), now);
  }
  return [...seen].filter(([key]) => !/^1*0+$/.test(key)).sort((a, b) => a[1] - b[1]).slice(0, n).map(([key]) => splitFrom(input, base, units.filter((_, i) => key[i] === '1').map((u) => u.id), line));
}

/** splitByHeight 挑的 k：估的面积占比在 want ± band 里（一个都没有时取刚超过的那个）、块间物品最少，一样少取占比近的 */
function defaultK(cands, line, band) {
  const want = line.north.rows / (line.north.rows + line.south.rows);
  let best = null;
  for (const c of cands) {
    if (Math.abs(c.share - want) > band && !(best === null && c.share > want + band)) continue;
    const score = c.crossing.length * 1000 + Math.abs(c.share - want) * 100;
    if (!best || score < best.score) best = { k: c.k, score };
  }
  return best?.k ?? null;
}

/** 线北取前 k 组时两块各是什么（splitByHeight 的返回）。k 也可以是一组组编号（splitAny） */
function splitFrom(input, { calc, units, real, area, total }, k, line) {
  const northIds = new Set(Array.isArray(k) ? k : units.slice(0, k).map((u) => u.id));
  const acc = units.reduce((a, u) => a + (northIds.has(u.id) ? area.get(u.id) : 0), 0);
  const cross = crossingOf(real, northIds);
  const rest = { ...input };
  delete rest.target;
  delete rest.rate;
  delete rest.spare; // 下面的目标取自整条线的流量，已经多排过了
  delete rest.only;
  const counts = input.even ? { counts: Object.fromEntries(calc.units.map((u) => [u.itemId, num(u)])), crossing: [...cross] } : null; // 两块照整条线定好的台数放
  const eq = latZone('equator').ew;
  const zoneOf = (part) => (input.zone && line[part].ew >= eq && latZone(input.zone).ew < eq ? { zone: 'equator' } : null);
  const block = (inside, part) => {
    const out = new Map();
    const inputs = new Set();
    for (const f of real) {
      if (inside(f.from) && !inside(f.to)) out.set(f.itemId, (out.get(f.itemId) ?? 0) + f.rate);
      if (inside(f.to) && !inside(f.from)) inputs.add(f.itemId);
    }
    const targets = [...out.entries()].map(([itemId, rate]) => ({ itemId, rate }));
    const groups = units.filter((u) => inside(u.id));
    return {
      groups: groups.map((u) => u.id),
      machines: groups.reduce((a, u) => a + u.count, 0),
      area: groups.reduce((a, u) => a + area.get(u.id), 0),
      targets,
      inputs: [...inputs],
      // 喷增产剂：各块照整条线的设置（spray、sprayMode、逐道的 sprayOf 都在 rest 里），别的块送来的料在这一块当原料、进来就喷
      input: { ...rest, ...counts, ...zoneOf(part), targets: targets.map((t) => ({ target: t.itemId, rate: t.rate })), raw: [...new Set([...(input.raw ?? []).map((n) => item(n).id), ...inputs])] },
    };
  };
  return {
    k: Array.isArray(k) ? units.map((u, i) => (northIds.has(u.id) ? i + 1 : 0)).filter(Boolean).join('、') : k,
    north: block((id) => northIds.has(id), 'north'),
    south: block((id) => id !== 'RAW' && id !== 'OUT' && !northIds.has(id), 'south'),
    crossing: [...cross],
    share: +(acc / total).toFixed(3),
  };
}

/**
 * 块间物品的流量（只给工具报信）：每种块间物品在两块之间走多少、还有多少送去出口（OUT）、从外部（RAW）进。
 * 后两样不是 0 时，westPorts 把这种物品的口全改接到西边，送去出口、从外部进的那份也跟着过了线（还没分开接）
 */
export function crossShares(input, split) {
  const flows = splitBase(input).real;
  const north = new Set(split.north.groups);
  const south = new Set(split.south.groups);
  const inside = (id) => north.has(id) || south.has(id);
  const out = {};
  for (const it of split.crossing) {
    const r = { between: 0, out: 0, raw: 0 };
    for (const f of flows) {
      if (f.itemId !== it) continue;
      if ((north.has(f.from) && south.has(f.to)) || (south.has(f.from) && north.has(f.to))) r.between += f.rate;
      else if (f.to === 'OUT' && inside(f.from)) r.out += f.rate;
      else if (f.from === 'RAW' && inside(f.to)) r.raw += f.rate;
    }
    out[it] = r;
  }
  return out;
}

const k2 = (x, y) => `${x},${y}`;
const k3 = (x, y, z) => `${x},${y},${z}`;
const sameXY = (a, b) => a[0] === b[0] && a[1] === b[1];
/** 从 a 水平走到相邻的 b 是哪个方向（DIRS 的下标）；同一格（竖直升降）或不相邻返回 4（不要求） */
const stepDir = (a, b) => {
  const d = dirIndex(Math.sign(b[0] - a[0]), Math.sign(b[1] - a[1]));
  return d >= 0 && Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1]) === 1 ? d : 4;
};

// WEST_STATES 限制反向搜索。12/24 高纬样本中筛掉行的最多 211 步，一个都没筛掉的都在 1 万步以上。
/**
 * 改接到西边时挡路的东西：obstacles（工厂、分拣器、各条带、喷涂保护区）之外，还有物流站的站身、增产剂带、喷涂机和集装机那几格
 * （同 plan/reroute.js 的挡法）、供电设施（所有高度都不走，卫星配电站顶盘那一圈那几层也不走）。
 * 半层的带子（z 0.5、1.5…，接站之后落地、重走出来的坡）寻路的格子里没有：把它上面那一整层挡住，新带子能从下面的地面过
 * （半层以上的带子不挡地面带，game-rules 第 38 条），不会在它那一格原地升降、从它半中腰穿过去。
 * 西边出口那一列（第 0 列）整列挡住：那一列只放出口那一节，接线不沿着它走，主干从西边接进来时不和别的东西挤。
 * freed：拆掉的站线在地面的格子（k2，已经按西边让出的列挪过）：分拣器从那儿头顶跨过去也不挡地面（拆之前那儿就是一节地面带，
 * 分拣器只和分拣器撞，game-rules 第 35 条），新接线可以照旧走。edge 是 false 时第 0 列不挡（中间过线：没有走西边的口时第 0 列是块里普通的一列）
 */
function westBlockers(L, top, freed = null, edge = true) {
  const O = fixedObstacles(L, top);
  if (freed) for (const c of freed) O.ground.delete(c);
  if (edge) for (let y = 0; y < L.height; y++) O.solid.add(k2(0, y));
  return O;
}

/** 重数带子（同 cropToContent 的数法，不裁边：裁边不看供电设施，会把往外加的地裁掉） */
function recountBelts(L) {
  L.belts = 0;
  L.airBelts = 0;
  for (const ch of L.chains) {
    const t = chainTiles(L, ch);
    for (const path of [t.main, ...t.extra]) {
      L.belts += path.length;
      L.airBelts += path.filter((p) => p[2] > 0).length;
    }
  }
  for (const pl of L.proLines || []) {
    L.belts += pl.cells.length;
    L.airBelts += pl.cells.filter((c) => c[2] > 0).length;
  }
  L.belts += (L.pilers || []).length;
}

/**
 * 从 c 接的那一格往外漫：一次走一格，上下左右前后都行，只看挡不挡路，不管坡和拐弯（比寻路松）。漫到西边让出来的 m 列里返回 true；
 * 漫不到，寻路一定也找不到。给了 doors 就漫到底，记下哪几行的门（从西边那一节往东的头一格）漫得到：漫不到的，从那一行进来一定没有路
 */
function flooded(grid, c, m, doors = null) {
  const { W, H, maxLevel, solid, ground, belts } = grid;
  const plane = W * H;
  const seen = new Uint8Array(plane * (maxLevel + 1));
  for (const [x, y, z] of c.extra) for (const l of [z, Math.ceil(z)]) if (Number.isInteger(l) && l <= maxLevel) seen[l * plane + y * W + x + m] = 1; // 多留的那几节不让穿过去
  const todo = [c.target[2] * plane + c.target[1] * W + c.target[0] + m];
  seen[todo[0]] = 1;
  while (todo.length) {
    const at = todo.pop();
    const z = Math.floor(at / plane);
    const y = Math.floor((at - z * plane) / W);
    const x = at - z * plane - y * W;
    if (doors) doors[y] |= x === 1 && z === 0;
    else if (x < m) return true;
    for (const [dx, dy, dz] of [[-1, 0, 0], [0, -1, 0], [0, 1, 0], [1, 0, 0], [0, 0, 1], [0, 0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      const nz = z + dz;
      if (nx < 0 || ny < 0 || nz < 0 || nx >= W || ny >= H || nz > maxLevel) continue;
      const flat = ny * W + nx;
      const to = nz * plane + flat;
      if (seen[to] || solid[flat] || belts[to] || (!nz && ground[flat])) continue;
      seen[to] = 1;
      todo.push(to);
    }
  }
  return false;
}

/** 块里接到边上的带子一次最多找几步（西边出口、中间过线共用）：几百格宽的大图格子多，步数跟着给够，不然路明明有、找到一半就停 */
const stepsFor = (width) => WEST_BUDGET * (width > DENSE.from ? DENSE.steps : 1);

/**
 * 块间物品改接到块的西边（跨线蓝图，西边主干接它们）：source 是排好的一块（接了物流站，station.place 'edge'），itemIds 是块间物品（真实编号）。
 * 这些物品的每个口：拆掉站线、站里那一格（站里不剩口的整座站去掉，别的站、口的编号跟着改），再从段头（原料是段首、产物是段尾，
 * 研究站夹带是带尾）用接站那套寻路（plan/stations.js 的 pathfind：地面、水平高架、原地升降）接到块的西边：西边整张往东让出 m 列，
 * 第 0 列只放出口那一节（地面），原料从西边那节往东流进来，产物往西流出去。站线上骑着喷涂机、集装机的，那一截连同前后两格留着，
 * 只把站那头换成接到西边。段头（或留下那截的头）只接它一个、西边让出最多的列也接不到时（四邻都被占、头顶也压着带子，
 * 原来的站线是用半层的坡接进去的，或者沿着头顶压着别的带子的通道走了一长段），往站那头多留原来的站线（最多 keep 节），
 * 接到留下那截的头上：留到头一个只接它一个就接得到的那格为止。
 * 挑出口那一行：离段头近的 tries 行都试，取接线最短的（这几行都接不上时再往远的行一行行试，接上一行就停）；
 * 一个口接不上先让它先接，还不行西边再多让一列，最多 m 到 maxMargin；只接它一个、西边让出最多的列也接不到的，马上认输，不再换先后、多让列。
 * 别的口（原料、成品）、别的东西都不动。
 * 返回 { layout（改好的一份，source 不动；坐标原点归到 0）, exits: [{ itemId, kind, y, z, leg, rate, kept（多留了几节原来的站线）}]（出口在新布局第 0 列第 y 行第 z 层）,
 *        failed: [{ itemId, kind, leg, why }]（有接不上的时 layout 是 null）, margin, removed（去掉了几座站） }
 */
export function westPorts(source, itemIds, { maxLevel = null, maxMargin = null, tries = CROSS_WEST_TRIES, keep = Infinity } = {}) {
  const want = new Set(itemIds.map(realItem));
  const base = structuredClone(source);
  if (base.rotated) throw new Error('westPorts：竖排（整张转 90°）的布局还不支持');
  // 供电往左、往下加过地的，设施坐标是负的（出图时整体平移 origin）：先把原点归到 0，后面的坐标都从 0 起
  const ox = base.origin?.x ?? 0;
  const oy = base.origin?.y ?? 0;
  if (ox || oy) translateLayout(base, ox, oy);
  base.origin = { x: 0, y: 0 };
  const top = maxLevel ?? (base.noLift ? 0 : 6);
  const failed = [];
  for (const pl of base.proLines || []) if (pl.station && want.has(realItem(pl.itemId))) failed.push({ itemId: realItem(pl.itemId), kind: 'spray', leg: null, why: '增产剂带从物流站取这种物品，还不会改接到西边' });
  // 骑在带子上的喷涂机、集装机
  const rider = new Set();
  for (const c of base.coaters || []) rider.add(k3(c.x, c.y, c.z ?? 0));
  for (const q of base.pilers || []) rider.add(k3(q.x, q.y, 0));
  const jobs = [];
  const freed = []; // 拆掉的站线在地面的格子
  for (const p of base.ports) {
    if (!want.has(realItem(p.itemId))) continue;
    const leg = base.legs[p.leg];
    const chain = base.chains.find((ch) => ch.parts.some((q) => q.leg === p.leg));
    // 原料的口在链头、产物的口在链尾（出图的 chainTiles 按这个顺序排站线）；不是这样的链不认识
    const at = chain ? chain.parts.findIndex((q) => q.leg === p.leg) : -1;
    if (at !== (p.kind === 'in' ? 0 : chain?.parts.length - 1)) {
      failed.push({ itemId: realItem(p.itemId), kind: p.kind, leg: p.leg, why: '这个口不在它那条带的头（原料）或尾（产物），还不会改接' });
      continue;
    }
    const old = leg.stub ?? [];
    if (leg.station) {
      const st = base.stations[leg.station.k];
      st.ports = st.ports.filter((q) => q.leg !== p.leg);
    }
    delete leg.station;
    delete p.station;
    delete p.slot;
    delete leg.stub;
    // 没有站线时整条链：段头在原料链的头、产物链的尾；过了段头（按寻路的方向，从西边往段头找）链往哪边走
    const bare = chainTiles(base, chain).main;
    const head = p.kind === 'in' ? bare[0] : bare[bare.length - 1];
    const past = p.kind === 'in' ? bare[1] : bare[bare.length - 2];
    // 站线（存的是从站到段头）上第一个骑着东西的格往站那头退两格（j0），从这里留到段头
    let j0 = old.length;
    for (let i = 0; i < old.length; i++) if (rider.has(k3(...old[i]))) {
      j0 = Math.max(0, i - 2);
      break;
    }
    const seq = [...old, head];
    const ok = (i) => Number.isInteger(seq[i][2]) && !sameXY(seq[i], seq[i + 1]);
    for (const [x, y, z] of old.slice(0, j0)) if (z === 0) freed.push([x, y]);
    const tail = old.slice(j0);
    if (tail.length) leg.stub = tail;
    // 接到哪（cands，按先后试）：从 j0 往站那头一节节多留原来的站线，最多多留 keep 节；接的那格（留下那截的头）要在整层、下一步是水平走
    // （段头那格只要在整层）。extra 是比 j0 多留的那几节
    const cands = [];
    for (let j = j0; j >= 0 && j0 - j <= keep; j--) {
      if (j === old.length ? !Number.isInteger(head[2]) : !ok(j)) continue;
      const target = j < old.length ? old[j] : head;
      const next = j < old.length ? seq[j + 1] : past;
      cands.push({ j, target, endDir: next ? stepDir(target, next) : 4, extra: old.slice(j, j0) });
    }
    const job = { p, leg, cands, target: cands[0]?.target ?? (j0 < old.length ? old[j0] : head), tail, itemId: realItem(p.itemId), kind: p.kind, rate: p.rate };
    if (!cands.length) failed.push({ itemId: job.itemId, kind: p.kind, leg: p.leg, why: tail.length ? '站线上骑着喷涂机 / 集装机，留下的那截头上不在整层，接不过去' : `段头在第 ${head[2]} 层（不是整层），寻路接不过去` });
    else jobs.push(job);
  }
  // 站里不再有口的物品去掉；一个口都不剩的站整座去掉，别处记的站号跟着改
  const stations = base.stations || [];
  for (const st of stations) st.items = st.items.filter((it) => !want.has(realItem(it.itemId)) || st.ports.some((q) => realItem(q.itemId) === realItem(it.itemId)));
  const renum = new Map();
  const kept = [];
  stations.forEach((st, k) => {
    if (!st.ports.length) return;
    renum.set(k, kept.length);
    kept.push(st);
  });
  const removed = stations.length - kept.length;
  if (base.stations) base.stations = kept;
  for (const l of base.legs) if (l.station) l.station = { ...l.station, k: renum.get(l.station.k) };
  for (const p of base.ports) if (p.station != null) p.station = renum.get(p.station);
  for (const pl of base.proLines || []) if (pl.station) pl.station = { ...pl.station, k: renum.get(pl.station.k) };
  if (failed.length) return { layout: null, exits: [], failed, margin: 0, removed };
  if (!jobs.length) {
    recountBelts(base);
    return { layout: base, exits: [], failed, margin: 0, removed };
  }

  const H = base.height;
  /** westBlockers 加上网格版的障碍（寻路直接查数组，只为快，接出来的线不变） */
  const blockersOf = (L, m) => {
    const O = westBlockers(L, top, freedAt(m));
    return { ...O, grid: obstacleGrid(O, L.width, H, top) };
  };
  /** 在 L（西边已经让出 m 列）上按 order 一个个接；返回 { routes: job → { y, path, c（接到哪，cands 的一项）} } 或 { stuck: 接不上的那个, cut（有没有哪一行是搜到步数上限停的）} */
  const attempt = (L, O0, m, order, probe = 0) => {
    const belts = new Set(O0.belts);
    const grid = { ...O0.grid, belts: O0.grid.belts.slice() };
    const O = { ...O0, belts, grid };
    /** belts 里加、去一格（"x,y,z"），网格跟着改 */
    const put = (q, on) => {
      if (on) belts.add(q);
      else belts.delete(q);
      const [x, y, z] = q.split(',').map(Number);
      if (Number.isInteger(z) && x >= 0 && y >= 0 && z >= 0 && x < L.width && y < H && z <= top) grid.belts[(z * H + y) * L.width + x] = on ? 1 : 0;
    };
    const used = new Set();
    const taken = new Set(); // 这一遍新接的线占的格
    const routes = new Map();
    let cut = false;
    for (const job of order) {
      let got = null;
      for (const c of job.cands) {
        // 多留的那几节：被前面新接的线占了就不行；先挡上（半层的连上面那层，同 westBlockers），新线不从中间穿过去
        const keys = [];
        for (const [x, y, z] of c.extra) keys.push(k3(x + m, y, z), ...(Number.isInteger(z) ? [] : [k3(x + m, y, Math.ceil(z))]));
        if (keys.some((q) => taken.has(q))) continue;
        const added = keys.filter((q) => !belts.has(q));
        for (const q of added) put(q, true);
        const end = [c.target[0] + m, c.target[1], c.target[2]];
        const rows = [];
        for (let y = 0; y < H; y++) if (!used.has(y)) rows.push(y);
        rows.sort((a, b) => Math.abs(a - end[1]) - Math.abs(b - end[1]) || a - b);
        let best = null;
        let found = 0;
        let doors = null; // 有一行没有路才漫。不漫的话，围死的口要把每一行都搜遍整块，一次白等 7～11 秒
        for (let i = 0; i < rows.length; i++) {
          if (probe ? i >= probe || best : i >= tries && best) break;
          const y = rows[i];
          if (doors && !doors[y]) continue;
          const path = withBudget(stepsFor(L.width), () => pathfind([0, y, 0], end, O, L.width, H, top, 0, null, c.endDir));
          if (!path && !doors) {
            flooded(grid, c, m, (doors = new Uint8Array(H)));
            // flooded 不看拐弯和升降，漫得到的行有时全都走不到，一行行搜满步数要十几毫秒一行。再照寻路的走法从终点倒着漫一遍，走不到的行也不搜。
            // probe 时不筛：那时没找到路还要分是没有路还是步数用完（cut）
            const open = probe ? null : westRows(grid, end, c.endDir);
            if (open) for (let q = 0; q < H; q++) if (!open[q]) doors[q] = 0;
          }
          if (!path && doors[y]) cut ||= ranOutOfSteps();
          if (!path || path === CUT) continue;
          if (!best || path.cost < best.path.cost) best = { y, path, c };
          if (++found >= CROSS_WEST_FOUND) break;
        }
        if (best) {
          for (const q of keys) taken.add(q);
          got = best;
          break;
        }
        for (const q of added) put(q, false);
      }
      if (!got) return { stuck: job, cut };
      used.add(got.y);
      for (const c of got.path.cells.slice(0, -1)) {
        put(k3(...c), true);
        taken.add(k3(...c));
      }
      routes.set(job, got);
    }
    return { routes };
  };
  /** 拆掉的站线在地面的格子，西边让出 m 列以后的坐标 */
  const freedAt = (m) => new Set(freed.map(([x, y]) => k2(x + m, y)));
  const mMax = maxMargin ?? 2 + jobs.length;
  /**
   * 西边让出最多的列、只接它一个时接不接得到 c 这一格：0 一定接不到，2 接得到，1 说不准。先从这一格往外一格格漫开（flooded）：
   * 漫不到让出来的那几列，就是四周被围死了，整块一行行搜也接不到。漫得到的再试离它最近的 WEST_PROBE 行：让出来的那几列是空的，
   * 从哪一行进来都能先沿着它们走到别的行，近的都搜遍了没有路，远的也没有；只是搜到步数上限就停的说不准
   */
  let wide = null;
  const reach = (c) => {
    if (!wide) {
      const L = structuredClone(base);
      translateLayout(L, mMax, 0);
      L.width += mMax;
      wide = { L, O0: blockersOf(L, mMax) };
    }
    if (!flooded(wide.O0.grid, c, mMax)) return 0;
    const r = attempt(wide.L, wide.O0, mMax, [{ cands: [c] }], WEST_PROBE);
    return r.routes ? 2 : r.cut ? 1 : 0;
  };
  // 接到哪：只接它一个、西边让出 mMax 列时头一个接得到的那格（段头接得到就是段头，原来的站线一节都不多留）；
  // 一个都没试出路就用头一个说不准的，都一定接不到的照旧接段头（下面报接不上）。
  // 定下来以后各口一起接时不再换，和别的口抢路靠换先后、往西多让列
  for (const job of jobs) {
    job.kept = job.cands.length > 1 ? job.cands.at(-1).extra.length : 0;
    if (job.cands.length < 2) continue;
    let pick = null;
    for (const c of job.cands) {
      const sure = reach(c);
      if (sure === 2 || (sure && !pick)) pick = c;
      if (sure === 2) break;
    }
    job.cands = [pick ?? job.cands[0]];
    job.target = job.cands[0].target;
  }
  const order0 = jobs.slice().sort((a, b) => a.target[0] - b.target[0] || a.target[1] - b.target[1]);
  let stuck = null;
  for (let m = 1; m <= mMax; m++) {
    const L = structuredClone(base);
    translateLayout(L, m, 0);
    L.width += m;
    L.area = L.width * L.height;
    const O0 = blockersOf(L, m);
    let order = order0;
    const tried = new Set();
    for (;;) {
      const r = attempt(L, O0, m, order);
      if (r.routes) {
        const exits = [];
        for (const job of jobs) {
          const { y, path, c } = r.routes.get(job);
          const leg = L.legs[job.p.leg];
          leg.stub = [...path.cells.slice(0, -1), ...c.extra.map(([x, yy, z]) => [x + m, yy, z]), ...(leg.stub ?? [])];
          exits.push({ itemId: job.itemId, kind: job.kind, y, z: 0, leg: job.p.leg, rate: job.rate, kept: c.extra.length });
        }
        recountBelts(L);
        return { layout: L, exits, failed, margin: m, removed };
      }
      stuck = r.stuck;
      // 只接它一个、西边让出最多的列也接不到：再换先后、多让列都没用
      stuck.alone ??= reach(stuck.cands[0]) > 0;
      if (!stuck.alone) break;
      // 接不上的那个先接；它已经是第一个、或者轮过一遍了，西边再多让一列
      if (order[0] === stuck || tried.has(stuck)) break;
      tried.add(stuck);
      order = [stuck, ...order.filter((x) => x !== stuck)];
    }
    if (!stuck.alone) break;
  }
  // 说清楚为什么：只接它一个（别的块间物品的带子都不在）也接不上，是段头四周被挡死了；不然是和别的块间物品抢路
  const [tx, ty] = stuck.target;
  const byStation = (base.stations || []).some((st) => Math.abs(st.x - tx) <= 4 && Math.abs(st.y - ty) <= 4);
  failed.push({
    itemId: stuck.itemId,
    kind: stuck.kind,
    leg: stuck.p.leg,
    why: stuck.alone
      ? `和别的块间物品的带子抢路，西边让出 ${mMax} 列也排不开`
      : `从西边接不到它的${stuck.tail.length ? '留下的那截站线' : '段头'}（${stuck.target.join(',')}，西边让出 ${mMax} 列、最近的 ${WEST_PROBE} 行都试了${stuck.kept ? `，往站那头多留 1 ~ ${stuck.kept} 节原来的站线也接不到` : ''}）${byStation ? '：紧挨着一座还管着别的物品的物流站，站身不挪，只有站那一面进得去' : ''}`,
  });
  return { layout: null, exits: [], failed, margin: mMax, removed };
}

/**
 * 中间过线（跨线蓝图）：块间物品排的时候口留在段的端头（routeOptions.westItems 加 westFree，不接站、不往西沿拉），
 * 拼的时候从这一节直接接到靠线的那条边、南北过线（assembleCross 的 mids）。L 是排好的一块（westPorts 改过的，坐标原点在 0）。
 * itemIds 里每种物品的每个口：原料是链头那一节、产物是链尾那一节（出口，拼的时候主干从这里接出去、接进来）。
 * 出口那一节要在整层、和链上紧挨着的那一节不在同一格（不是原地升降的一叠），前后两节以内不骑着喷涂机、集装机（出图时那几格另有讲究）。
 * 返回 { exits: [{ itemId, kind, leg, rate, x, y, z, dir }]（dir：产物是走进出口那一步的方向，原料是从出口往下走的方向，DIRS 的下标）,
 *        failed: [{ itemId, kind, leg, why }]（这几种只能走西边主干）}
 */
export function seamExits(L, itemIds) {
  const want = new Set(itemIds.map(realItem));
  const exits = [];
  const failed = [];
  const rider = new Set();
  const coated = new Set((L.coaters || []).map((c) => k3(c.x, c.y, c.z ?? 0)));
  for (const c of coated) rider.add(c);
  for (const q of L.pilers || []) rider.add(k3(q.x, q.y, 0));
  for (const p of L.ports) {
    const itemId = realItem(p.itemId);
    if (!want.has(itemId)) continue;
    const bad = (why) => failed.push({ itemId, kind: p.kind, leg: p.leg, why });
    const leg = L.legs[p.leg];
    const chain = L.chains.find((ch) => ch.parts.some((q) => q.leg === p.leg));
    const at = chain ? chain.parts.findIndex((q) => q.leg === p.leg) : -1;
    if (at !== (p.kind === 'in' ? 0 : chain?.parts.length - 1)) {
      bad('这个口不在它那条带的头（原料）或尾（产物）');
      continue;
    }
    if (leg.station || leg.stub) {
      bad('这个口接着物流站');
      continue;
    }
    const t = chainTiles(L, chain).main;
    const seq = p.kind === 'in' ? t : t.slice().reverse(); // 从出口往链里走
    if (seq.length < 2 || !Number.isInteger(seq[0][2]) || sameXY(seq[0], seq[1])) {
      bad('出口那一节不在整层，或者紧接着原地升降');
      continue;
    }
    // 喷涂机隔着两格的，出口那一节照样能拐能抬
    if (seq.slice(0, 3).some((c, i) => rider.has(k3(...c)) && !(i === 2 && coated.has(k3(...c))))) {
      bad('出口那一节旁边骑着喷涂机或集装机');
      continue;
    }
    const [e, n] = seq;
    exits.push({ itemId, kind: p.kind, leg: p.leg, rate: p.rate, x: e[0], y: e[1], z: e[2], dir: p.kind === 'in' ? stepDir(e, n) : stepDir(n, e) });
  }
  return { exits, failed };
}

/** 中间过线默认最多过在第几层（0 地面，1 高架一层：用户 12/07 实测过高架一层过线）。用户 12/10 晚实测第 2~6 层、同一列叠着七根一起过都行
 * （game-rules 第 52 条），routeMids / boxedExits / assembleCross 的 crossTop 给 6 时一列按层分开占，叠着过 */
const MID_LEVEL = 1;
/**
 * 中间过线可以走到块东边外面几列（那里是空地）：工厂行常常整行占满，段头和靠线那条边之间只有块的两头过得去，
 * 西头是主干，东头让它走出块外绕过去（区跟着宽这几列）。窄的那块还可以一直走到宽的那块的东头（按贴上去的经度），
 * 宽的那块东头的口才对得上列；外框的宽是宽的那块，不变
 */
const MID_EAST = 2;
const BIG = 1e9;

/**
 * 一块里中间过线挡路的东西（块里的坐标）：同 westBlockers（物流站站身、供电设施、喷涂机集装机那几格、半层带子上面那层……，第 0 列不挡），
 * 再加西边让出的 m 列整列（西边主干走那里）。格子往东多带 east 列（块外的空地，MID_EAST）。出口那一格可以原地升降（出口那节是一叠的头一节或最后一节，assembleCross 的 lay 照出图的写法错开）。
 * 带一份格子（stations.js 的 obstacleGrid）给估距离用
 */
function midBlockers(L, top, m, east = 0) {
  const O = westBlockers(L, top, null, false);
  for (let x = 0; x < m; x++) for (let y = 0; y < L.height; y++) O.solid.add(k2(x, y));
  return { solid: O.solid, ground: O.ground, belts: O.belts, grid: obstacleGrid(O, L.width + east, L.height, top) };
}

/**
 * 从 s（[x, y, z]，自己那一格不查）出发走到每一格至少要多少（水平一步 1、升降一层 4，不算拐弯：寻路的代价不会比它少），走不到的是 BIG。
 * G 是 obstacleGrid 的格子，下标 (z·H + y)·W + x
 */
function reachField(G, s) {
  const { W, H, maxLevel, solid, ground, belts } = G;
  const plane = W * H;
  const D = new Float64Array(plane * (maxLevel + 1)).fill(BIG);
  const start = (s[2] * H + s[1]) * W + s[0];
  D[start] = 0;
  const buckets = [[start]];
  for (let d = 0; d < buckets.length; d++) {
    const q = buckets[d];
    if (!q) continue;
    for (let k = 0; k < q.length; k++) {
      const i = q[k];
      if (D[i] !== d) continue;
      const z = Math.floor(i / plane);
      const c2 = i - z * plane;
      const y = Math.floor(c2 / W);
      const x = c2 - y * W;
      for (let m = 0; m < 6; m++) {
        let nx = x;
        let ny = y;
        let nz = z;
        if (m === 0) nx++;
        else if (m === 1) nx--;
        else if (m === 2) ny++;
        else if (m === 3) ny--;
        else if (m === 4) nz++;
        else nz--;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H || nz < 0 || nz > maxLevel) continue;
        const n2 = ny * W + nx;
        const n = nz * plane + n2;
        if (solid[n2] || belts[n] || (!nz && ground[n2])) continue;
        const nd = d + (m < 4 ? 1 : 4);
        if (nd >= D[n]) continue;
        D[n] = nd;
        (buckets[nd] ??= []).push(n);
      }
    }
  }
  return D;
}

/**
 * 带方向的漫：照 stations.js 的 pathfind0 的走法（不掉头，升降的那一格不拐弯，竖直落进终点时方向要对），看出口 e 和各格之间走不走得通。
 * out 为 true 时从出口往外走（朝 e.dir 起步），返回各格能以哪些样子走到；false 时反过来，返回从各格以哪些样子出发走得进出口。
 * 每格一个数，第 方向 × 2 + 刚升降过 位（方向 4：还没走过）。openExit：出口那一格当空格（也能再走回来）。
 * most：走出这么多步还没漫完就停，返回 null（说不准）
 */
export function reachStates(G, e, out, openExit, most = Infinity) {
  const { W, H, maxLevel, solid, ground, belts } = G;
  const plane = W * H;
  const seen = new Uint16Array(plane * (maxLevel + 1));
  const end = (e.z * H + e.y) * W + e.x;
  const st = [];
  const push = (c, d, l) => {
    const bit = 1 << (d * 2 + l);
    if (seen[c] & bit) return;
    seen[c] |= bit;
    st.push(c * 10 + d * 2 + l);
  };
  if (out) push(end, e.dir, 0);
  else for (let d = 0; d < 5; d++) for (let l = 0; l < 2; l++) if (!l || d === 4 || e.dir === 4 || d === e.dir) push(end, d, l);
  const open = (x, y, z) => {
    if (x < 0 || y < 0 || x >= W || y >= H || z < 0 || z > maxLevel) return -1;
    const c2 = y * W + x;
    const c = z * plane + c2;
    return (solid[c2] || belts[c] || (!z && ground[c2])) && !(openExit && c === end) ? -1 : c;
  };
  while (st.length) {
    if (--most < 0) return null;
    const s = st.pop();
    const l = s & 1;
    const c = Math.floor(s / 10);
    const d = (s - c * 10) >> 1;
    const z = Math.floor(c / plane);
    const y = Math.floor((c - z * plane) / W);
    const x = c - z * plane - y * W;
    if (out) {
      for (let m = 0; m < 4; m++) {
        if (d < 4 && ((m ^ 1) === d || (l && m !== d))) continue;
        const n = open(x + DIRS[m][0], y + DIRS[m][1], z);
        if (n >= 0) push(n, m, 0);
      }
      for (const dz of [1, -1]) {
        const n = open(x, y, z + dz);
        if (n >= 0) push(n, d, 1);
      }
    } else if (l) {
      for (const dz of [1, -1]) {
        const n = open(x, y, z - dz);
        if (n >= 0) for (const k of [0, 1]) push(n, d, k);
      }
    } else if (d < 4) {
      const n = open(x - DIRS[d][0], y - DIRS[d][1], z);
      if (n >= 0) for (let q = 0; q < 5; q++) if (q === 4 || (q ^ 1) !== d) for (const k of [0, 1]) if (!k || q === 4 || q === d) push(n, q, k);
    }
  }
  return seen;
}

/** 从终点倒着漫，看哪几行从西边那一节（[0, 行, 0]，朝东起步，头一步只能进第 1 列那格）走得到：一行一个 0 / 1；漫不完返回 null（说不准） */
export function westRows(G, end, endDir) {
  const states = reachStates(G, { x: end[0], y: end[1], z: end[2], dir: endDir }, false, false, WEST_STATES);
  return states && Uint8Array.from({ length: G.H }, (_, y) => states[y * G.W + 1] & 1);
}

/**
 * 中间过线：每一对口（mp[i] = { dir: 'N' | 'S', es（线南那块的出口，seamExits 的一项）, en（线北的）}）从出口走到靠线的那条边，
 * 在线南第 a 列最北那行 ↔ 线北第 b 列第 0 行直着过线（两边各两节直着走，在地面或高架一层：同主干，game-rules 第 52 条），再走到另一块的出口。
 * 列对得上：两块拼的时候各往东挪 T、Tn 列，线南（区里）第 a + T 列接线北第 crossColumn(a + T) − Tn 列（只用 crossColumns 挑的那些列，错开不到半格、一列只对一列）。
 * S、N：{ L（块，westPorts 改好的）, m（西边让出的列，主干走那里，不走）}。路和过线的列可以到块东边外面 east 列（MID_EAST），
 * 窄的那块再往东到宽的那块东头对上的列。
 * 每对挑过线的列：先按估的距离（reachField，不算拐弯）从近到远，用寻路（plan/stations.js 的 pathfind）两边都接上的里挑代价最小的
 * （估的距离已经不比挑中的小就停，最多试 tries 个）。一列只过一根（地面、高架一层不叠着过）。一对一对接，接上的占住；接不上的那对挪到最前再接，轮过一遍还不行的算接不上。
 * 返回 { routes: [{ i, a, b, z, south: [[x, y, z]…], north: […]（各块自己的坐标，按流向，不含两头的出口）, cost }], failed: [下标] }
 */
export function routeMids(mp, { S, N, line = LINE_468, top = 6, T = 0, Tn = 0, tries = CROSS_MID_TRIES, east = MID_EAST, crossTop = MID_LEVEL } = {}) {
  const Hs = S.L.height;
  const Hn = N.L.height;
  // 两块各往东多带几列：至少 east，窄的那块到宽的那块东头（区里的列按格数比折）
  const r = line.north.cells / line.south.cells;
  const eastS = Math.max(east, Math.ceil((Tn + N.L.width + east) / r) - T - S.L.width);
  const eastN = Math.max(east, Math.ceil((T + S.L.width + east) * r) - Tn - N.L.width);
  const Ws = S.L.width + eastS;
  const Wn = N.L.width + eastN;
  const OS = midBlockers(S.L, top, S.m ?? 0, eastS);
  const ON = midBlockers(N.L, top, N.m ?? 0, eastN);
  const zTop = Math.min(crossTop, top);
  // 过到第 2 层以上时一列能叠着过好几根，按（列，层）占；只到第 1 层时照旧一列只过一根
  const colKey = (a, z) => (zTop > MID_LEVEL ? `${a},${z}` : a);
  const cols = crossColumns(Tn + Wn + 1, line)
    .map((cs) => [cs - T, crossColumn(cs, line) - Tn])
    .filter(([a, b]) => a >= 0 && a < Ws && b >= 0 && b < Wn);
  const fs = mp.map((p) => reachField(OS.grid, [p.es.x, p.es.y, p.es.z]));
  const fn = mp.map((p) => reachField(ON.grid, [p.en.x, p.en.y, p.en.z]));
  const at = (G, x, y, z) => (z * G.H + y) * G.W + x;
  const isExit = (e, x, y, z) => e.x === x && e.y === y && e.z === z;
  const inGrid = ({ x, y, z }, G) => Number.isInteger(x) && Number.isInteger(y) && Number.isInteger(z) && x >= 0 && x < G.W && y >= 0 && y < G.H && z >= 0 && z <= G.maxLevel;
  // free 查的是坐标集合。前面若有越界格折到网格内，位图未必和集合一致。
  // 要求临时边格确实没占带（撤掉不会多开一格），内格确实可走或就是出口。
  const clear = (G, e, x, y, z, edge) => {
    if (G.belts[at(G, x, edge, z)]) return false;
    const i = y * G.W + x;
    return isExit(e, x, y, z) || !(G.solid[i] || G.belts[at(G, x, y, z)] || (!z && G.ground[i]));
  };
  let work;
  // 有了第一条解，只对这一对出口余下的候选一起估价。已接的路保留，先不挡各列临时占的
  // 边格，也不挡寻路避重复时加的格子，所以任何能出的路都在估价的走法里。
  const price = (p, gs, gn, cand, k, cost) => {
    const validDir = (d) => Number.isInteger(d) && d >= 0 && d <= 4;
    if (!validDir(p.es.dir) || !validDir(p.en.dir) || Hs < 2 || Hn < 2 || top > 6 || ![Ws, Wn, Hs, Hn, top].every(Number.isInteger)) return;
    if (Ws * Hs >= 2 ** 24 || Wn * Hn >= 2 ** 24) return; // pathfind0 的打包格号范围
    const rest = [];
    for (; k < cand.length && k < tries && cand[k].lb < cost; k++) {
      const c = cand[k];
      // 出口本身过线，撤临时格时可能放开原有带格。这一批仍按原法找。
      if (c.ds || c.dn || !Number.isInteger(c.a) || !Number.isInteger(c.b)) return;
      if (!clear(gs, p.es, c.a, Hs - 2, c.z, Hs - 1) || !clear(gn, p.en, c.b, 1, c.z, 0)) return;
      rest.push(c);
    }
    if (rest.length < 2) return;
    work ??= new Int32Array(10 * Math.max(gs.belts.length, gn.belts.length));
    // 两侧都从出口向线边估。先给南侧留曼哈顿下界，再用北侧的估价给南侧限域。
    const limit = Math.ceil(25 * cost + 0.25);
    const north = rest.map(({ a, b, z }) => ({ x: b, z, other: 25 * (Math.abs(a - p.es.x) + Math.abs(Hs - 2 - p.es.y) + 4 * Math.abs(z - p.es.z)) }));
    const pn = midCosts(gn, p.en, 1, 3, p.dir !== 'N', north, limit, work);
    const south = rest.map(({ a, z }, j) => ({ x: a, z, other: pn[j] }));
    const ps = midCosts(gs, p.es, Hs - 2, 2, p.dir === 'N', south, limit, work);
    for (let j = 0; j < rest.length; j++) rest[j].price = ps[j] + pn[j];
  };
  /** 按 order 一对对接：都接上了返回每对的路，接不上返回卡住的那对（下标） */
  const run = (order) => {
    const bs = new Set(OS.belts);
    const bn = new Set(ON.belts);
    // 同一轮寻路复用障碍位图；固定障碍只读，带子随临时边格和接好的路同步增删。
    // 换接线顺序时从原来的带子重来，不能沿用上一轮加过的格子。
    const gs = { ...OS.grid, belts: OS.grid.belts.slice() };
    const gn = { ...ON.grid, belts: ON.grid.belts.slice() };
    const os = { solid: OS.solid, ground: OS.ground, belts: bs, grid: gs };
    const on = { solid: ON.solid, ground: ON.ground, belts: bn, grid: gn };
    const free = (O, B, x, y, z) => !O.solid.has(k2(x, y)) && !B.has(k3(x, y, z)) && !(z === 0 && O.ground.has(k2(x, y)));
    const out = new Array(mp.length);
    const usedCol = new Set(); // 过过线的列（线南）：一列只过一根，不在地面、高架一层叠着过两根（crossTop 给到第 2 层以上时按列和层记，colKey）
    let northOpened = false;
    for (const i of order) {
      const p = mp[i];
      // 越界出口按一维格号可能折到别的格，按原坐标估的距离不再是下界。两侧照旧不限价寻路。
      const canCut = inGrid(p.es, gs) && inGrid(p.en, gn);
      const cand = [];
      for (const [a, b] of cols)
        for (let z = 0; z <= zTop && !usedCol.has(colKey(a, z)); z++) {
          // 过线那两节（区边上那一节、往里一节）两边都空着；往里那一节可以就是自己的出口。
          // 出口就在区边上那一行（段排在靠线的那条通道）时直接从它过线（ds、dn：这一边不用寻路，过线那节是出口自己，推断）
          const ds = isExit(p.es, a, Hs - 1, z);
          const dn = isExit(p.en, b, 0, z);
          if (!ds && (!free(OS, bs, a, Hs - 1, z) || !(isExit(p.es, a, Hs - 2, z) || free(OS, bs, a, Hs - 2, z)))) continue;
          if (!dn && (!free(ON, bn, b, 0, z) || !(isExit(p.en, b, 1, z) || free(ON, bn, b, 1, z)))) continue;
          const lbN = dn ? 0 : fn[i][at(ON.grid, b, 1, z)];
          const lb = (ds ? 0 : fs[i][at(OS.grid, a, Hs - 2, z)]) + lbN;
          if (lb < BIG) cand.push({ a, b, z, lb, lbN, ds, dn });
        }
      cand.sort((u, v) => u.lb - v.lb || u.z - v.z || u.a - v.a);
      let best = null;
      // 有一列走不到以后，从这边的出口照现在的带子漫一遍（reachStates）：余下的列走不到的不再寻路，免得每列都搜遍整块才认输。
      // 出口就在边上的列（ds、dn）撤临时格时会放开出口自己那一格，有这种列时漫的时候把它当空的（只会多说走得到）
      const openExit = cand.some((c) => c.ds || c.dn);
      let seenS = null;
      let seenN = null;
      // out：路是从出口往线边走的。线边那格（inner）：往外走的看走不走得到（竖直落进去的方向要是过线的方向 d），往里走的看朝 d 出发进不进得了出口
      const seen = (G, e, out, d) => {
        if (!canCut || !(e.dir >= 0 && e.dir <= 4)) return () => true;
        const D = reachStates(G, e, out, openExit);
        let mask = 0;
        for (let q = 0; q < 5; q++) for (const l of [0, 1]) if (out ? !l || q === 4 || q === d : q === d && !l) mask |= 1 << (q * 2 + l);
        return (x, y, z) => (D[at(G, x, y, z)] & mask) !== 0;
      };
      for (let k = 0; k < cand.length && k < tries; k++) {
        const c = cand[k];
        if (best && c.lb >= best.cost) break;
        if ((seenS && !c.ds && !seenS(c.a, Hs - 2, c.z)) || (seenN && !c.dn && !seenN(c.b, 1, c.z))) continue;
        // 过线那一节（区边上的）先占上，寻路不从它中间穿过去
        const edgeS = k3(c.a, Hs - 1, c.z);
        const edgeN = k3(c.b, 0, c.z);
        bs.add(edgeS);
        bn.add(edgeN);
        gs.belts[at(gs, c.a, Hs - 1, c.z)] = 1;
        gn.belts[at(gn, c.b, 0, c.z)] = 1;
        const innerS = [c.a, Hs - 2, c.z];
        const innerN = [c.b, 1, c.z];
        const es = [p.es.x, p.es.y, p.es.z];
        const en = [p.en.x, p.en.y, p.en.z];
        const find = (args) => withBudget(stepsFor(Math.max(Ws, Wn)), () => pathfind(...args));
        const none = { cells: [], cost: 0 }; // 出口就是过线那节，这一边不用寻路
        // 只收严格更低的总价，同价留先到的。南边给北边留出下界，北边扣掉南边实价。
        // pathfind 的 CUT 自带 1e-6 余量，贴着界的仍按原顺序找完、相加比较。
        const cutS = canCut && best ? best.cost - (northOpened ? 0 : c.lbN) : Infinity;
        // 25 倍整数价多留 0.25（原价 0.01，覆盖 24 万步的浮点累加误差）。贴界、
        // 同价仍由原 A* 按原预算和 cut 出路，按原浮点数相加比较。未估价时照旧。
        const over = c.price !== undefined && c.price > 25 * best.cost + 0.25;
        const ps = over ? CUT : c.ds ? none : p.dir === 'N' ? find([es, innerS, os, Ws, Hs, top, p.es.dir, null, 2, cutS]) : find([innerS, es, os, Ws, Hs, top, 3, null, p.es.dir, cutS]);
        const cutN = canCut && best && ps && ps !== CUT ? best.cost - ps.cost : Infinity;
        const pn = !ps || ps === CUT ? null : c.dn ? none : p.dir === 'N' ? find([innerN, en, on, Wn, Hn, top, 2, null, p.en.dir, cutN]) : find([en, innerN, on, Wn, Hn, top, p.en.dir, null, 3, cutN]);
        bs.delete(edgeS);
        bn.delete(edgeN);
        gs.belts[at(gs, c.a, Hs - 1, c.z)] = 0;
        // 出口就在边上时，撤临时占位可能也清掉原有带格。之后不能再拿原网格的
        // 距离给南边设限（原有候选排序、截断仍照旧）。重试换顺序时网格重置。
        if (c.dn && ON.grid.belts[at(gn, c.b, 0, c.z)]) northOpened = true;
        gn.belts[at(gn, c.b, 0, c.z)] = 0;
        if (!ps) seenS ??= seen(gs, p.es, p.dir === 'N', p.dir === 'N' ? 2 : 3);
        else if (ps !== CUT && !pn) seenN ??= seen(gn, p.en, p.dir !== 'N', p.dir === 'N' ? 2 : 3);
        if (!ps || ps === CUT || !pn || pn === CUT) continue;
        const cost = ps.cost + pn.cost;
        if (!best && canCut) price(p, gs, gn, cand, k + 1, cost);
        if (!best || cost < best.cost) best = { ...c, ps, pn, cost };
      }
      if (!best) return i;
      // 出口就在边上时，上面撤临时占位把出口自己那一格也放开了：接好这一对就占回去，不然后面接的那几对会从它中间穿过去
      for (const [O, B, G, e] of [[OS, bs, gs, p.es], [ON, bn, gn, p.en]]) {
        if (!O.belts.has(k3(e.x, e.y, e.z))) continue;
        B.add(k3(e.x, e.y, e.z));
        G.belts[at(G, e.x, e.y, e.z)] = 1;
      }
      // 按流向、不含两头的出口：往北送的，线南从出口走到过线那节、线北从过线那节走到出口；往南送的反过来（出口就是过线那节的那一边没有）
      const { a, b, z, ps, pn } = best;
      const south = best.ds ? [] : p.dir === 'N' ? [...ps.cells.slice(1), [a, Hs - 1, z]] : [[a, Hs - 1, z], ...ps.cells.slice(0, -1)];
      const north = best.dn ? [] : p.dir === 'N' ? [[b, 0, z], ...pn.cells.slice(0, -1)] : [...pn.cells.slice(1), [b, 0, z]];
      for (const c of south) {
        bs.add(k3(...c));
        gs.belts[at(gs, ...c)] = 1;
      }
      for (const c of north) {
        bn.add(k3(...c));
        gn.belts[at(gn, ...c)] = 1;
      }
      usedCol.add(colKey(a, z));
      out[i] = { i, a, b, z, south, north, cost: best.cost, direct: [best.ds, best.dn] };
    }
    return out;
  };
  let o = mp.map((_, i) => i);
  const tried = new Set();
  const failed = [];
  for (;;) {
    const r = run(o);
    if (Array.isArray(r)) return { routes: r.filter(Boolean), failed };
    if (o[0] === r || tried.has(r)) {
      // 卡住的这对接不上：不接它，别的照接（它走西边主干）
      failed.push(r);
      o = o.filter((x) => x !== r);
      continue;
    }
    tried.add(r);
    o = [r, ...o.filter((x) => x !== r)];
  }
}

/** 线南第 c 列在线北对上第几列（两区都从区的西沿算，取最近的整列，game-rules 第 52 条） */
export const crossColumn = (c, line = LINE_468) => Math.round((c * line.north.cells) / line.south.cells);
/**
 * 过线用的前 n 个线南列：线北每一列挑一个线南列（对上它的那几个里错开最少的，一样少取西边的），从西往东排。
 * 46.8° 那条线（800:600）是 0、1、3、4、5、7、8……，在线北对上 0、1、2、3、4、5、6……，错开 0 或 0.25 格
 * （线南第 2 列对线北 1.5，正好错开半格，和第 3 列抢线北第 2 列，不用）
 */
export function crossColumns(n, line = LINE_468) {
  const r = line.north.cells / line.south.cells;
  const off = (c) => Math.abs(c * r - crossColumn(c, line));
  const pick = new Map();
  // 线北多凑一列再停：到那时前 n 列都不会再有对上它们的线南列
  for (let c = 0; pick.size <= n; c++) {
    const cn = crossColumn(c, line);
    if (!pick.has(cn) || off(c) < off(pick.get(cn)) - 1e-9) pick.set(cn, c);
  }
  return [...pick.keys()].sort((a, b) => a - b).slice(0, n).map((cn) => pick.get(cn));
}

/**
 * 一个区里主干的几条带：jobs[i] 从 start 寻路到 end（startDir、endDir 同 pathfind），前后再接上 pre、post 那几格（过线那一节，直着过）；
 * drop 是 'start' / 'end' 时那一头是块的出口那节（块里已经有），不算进格子。各条的起点、终点、pre、post 先都占着，轮到自己才放开；
 * base 是区里本来就有的带子（k3），都绕开。按 order 一条条接（接不上的那条挪到最前再接，轮过一遍还不行就算排不开），排不开返回 null；接上了返回每条的格子（按流向）
 */
function trunkArea(W, H, jobs, order, maxLevel, base) {
  // 起点和终点可以是同一格（那条带在主干里只有一节），别的端头格各条之间、一条自己的端头之间都不能重
  const terms = jobs.map((j) => [...new Set([k3(...j.start), k3(...j.end)]), ...[...j.pre, ...j.post].map((c) => k3(...c))]);
  const all = new Set();
  for (const t of terms) for (const c of t) {
    if (all.has(c) || base.has(c)) return null;
    all.add(c);
  }
  for (const j of jobs) for (const [x, y] of [j.start, j.end, ...j.pre, ...j.post]) if (x < 0 || y < 0 || x >= W || y >= H) return null;
  /** 按 o 一条条接：都接上了返回每条的格子，接不上返回卡住的那条（下标） */
  const run = (o) => {
    const used = new Set(base);
    const out = new Array(jobs.length);
    for (const i of o) {
      const j = jobs[i];
      const belts = new Set(used);
      terms.forEach((t, k) => k !== i && t.forEach((c) => belts.add(c)));
      for (const c of [...j.pre, ...j.post]) belts.add(k3(...c)); // 自己过线的那一节也不从中间穿过去（最后接在头上、尾上）
      if (terms[i].some((c) => used.has(c))) return i;
      const path = withBudget(Infinity, () => pathfind(j.start, j.end, { solid: new Set(), ground: new Set(), belts }, W, H, maxLevel, j.startDir, null, j.endDir));
      if (!path || path === CUT) return i;
      const cells = path.cells.slice(j.drop === 'start' ? 1 : 0, j.drop === 'end' ? -1 : undefined);
      const tiles = [...j.pre, ...cells, ...j.post];
      for (const c of tiles) used.add(k3(...c));
      out[i] = tiles;
    }
    return out;
  };
  // 接不上的那条先接；它已经在最前、或者轮过一遍了，就是排不开
  let o = order;
  const tried = new Set();
  for (;;) {
    const r = run(o);
    if (Array.isArray(r)) return r;
    if (o[0] === r || tried.has(r)) return null;
    tried.add(r);
    o = [r, ...o.filter((x) => x !== r)];
  }
}

/** 分流器（四向分流器）哪一面接主干：西面（DIRS 的下标） */
const FAN_MAIN = 1;
const SPLITTER_ID = 2020;
/** 过了自动集装机的带一格叠几层（同 DEFAULTS.stack） */
const TRUNK_STACK = 4;
/** 从这个口送出来的货在带上叠几层：带上放了自动集装机的算叠满，没放的（不够一条带、关了集装机）1 层 */
const layersOf = (L, leg) => (leg != null && L?.pilers?.some((q) => L.chains[q.chain]?.parts.some((x) => x.leg === leg)) ? TRUNK_STACK : 1);
/** 四向分流器朝向 0 时各面的口号（game-rules 第 48 条：北 0、东 1、南 2、西 3），按 DIRS 的下标（东、西、北、南） */
const FAN_SLOT = [1, 3, 0, 2];
/**
 * 接分流器的那一节吸在口上，离分流器中心 0.2 格（照用户分馏阵列原图，src/fractionate/template.js 的两座分流器；原图前一节离中心
 * 1.07~1.08 格，是游戏里拖带子拖出来的，这里放在整格上）
 */
const FAN_SNAP = 0.2;
/** 分流器十字的臂伸过分割线时，另一区挨线那一行东西差多少米以内的带子会撞（game-rules 第 66 条：0.845 m，规划时留 5 cm 余量） */
const FAN_REACH = 0.9;
/**
 * 分流、合流的那一区几个口（rows，行号）各接分流器的哪一面：分流器放在 yJ 那一行（fanRow），那一行的口接东面，
 * 北边的接北面、南边的接南面（最多三个口）。返回 [{ y, arm（DIRS 的下标）}]
 */
function fanArms(rows, yJ) {
  return rows.map((y) => ({ y, arm: y === yJ ? 0 : y > yJ ? 2 : 3 }));
}
/**
 * 分流器放在哪一行：两个口时放在离过线那头近的口那一行（线北那区过线在第 0 行，线南那区在最北那行），另一个口接北面或南面；
 * 三个口时放在中间那个口那一行。一边一个口、另一边 2 ~ 3 个口才这样接，别的返回 null。
 * seamY（挨线那一行：线北 0、线南区高 − 1）：两个口时离过线近的那个口就在这一行，分流器放到另一个口那一行——
 * 放在挨线那一行，十字朝线那一臂伸过分割线，压着另一区挨线那一行的带子就撞（game-rules 第 66 条）
 */
export function fanRow(rows, side, seamY = null) {
  const r = rows.slice().sort((a, b) => a - b);
  if (r.length === 3) return r[1];
  if (r.length === 2) {
    const [near, far] = side === 'N' ? [r[0], r[1]] : [r[1], r[0]];
    return near === seamY && far !== seamY ? far : near;
  }
  return null;
}

/**
 * 西边主干：每一对口（线南一个、线北一个，同一种物品）一条带。pairs[i] = { dir: 'N'（线南的块出、往北送）| 'S'（线北的块出、往南送）, ys, yn }：
 * 线南的口是线南那块第 0 列第 ys 行那节（westPorts 的出口）、线北的是线北那块第 0 列第 yn 行。线南那块往东让出 T 列、线北那块让出 Tn 列，
 * 主干走让出的这几列，再加上块西边 westPorts 让出的那几列（south.margin、north.margin，出口那一列也算；不给是 1）：那几列里已经有的带子
 * （south.belts、north.belts，块里的坐标 [x, y, z]，出口那几节也在里面）绕开，出口那节头顶不走（出口那节不叠升降）。
 * 主干的带子从出口那节直接接出去、接进来（出口那节可以拐弯）。每对占一个过线的列（crossColumns：线南第 c 列最北那行 ↔ 线北第 crossColumn(c) 列第 0 行），
 * 过线那一节两边都直着走、在地面；主干里各条带用 pathfind 接（地面为主，要交叉时水平高架、原地升降）。
 * 列怎么分：按线南口的行从低到高分 crossColumns 的列（线南那边一层套一层、不用交叉），或者按线北口的行从高到低分（线北那边不交叉）。
 * 两区各自从刚好放得下过线列起试（minT 给了时线南 T、线北 Tn 至少 minT[0]、minT[1] 列，assembleSeam 挪块用），接不上就加宽，最多多加 extra 列；
 * 两种分法挑两区加起来窄的（按一圈的几分之几算），一样窄挑高架少、带子短的。
 * 分流、合流（pairs[i].fans = { S?, N? }，各是 { rows, yJ }：同一种物品这一区有几个口；两区都有几个口的先合成一根过线、再分开）：这一区的口都在 rows 那几行，
 * 主干在第 T − 2 列第 yJ 行放一座四向分流器（FAN_ARMS：西面接主干，东、北、南三面接口，fanArms 定哪个口接哪面），
 * 分流器那格各层、它四周没用上的那格低两层别的带子不走，用上的那几面那格不叠升降（这几格都是分流器的口，碰撞体十字伸过去）。
 * 这一区要 T ≥ 3。这一对在这一区的 tiles 是 { J, main（主干那条：分流时到西面那格为止、合流时从它起）, branches: [{ y（口在第几行）, arm, tiles }] }。
 * 返回 { T, Tn, routes: [{ c, cn, south: [[x, y, z]…], north: […] }]（格子按流向，各区自己的坐标，不含出口那节）}，排不开返回 null
 */
export function routeTrunk(pairs, { Hs, Hn, line = LINE_468, maxLevel = 6, extra = CROSS_TRUNK_EXTRA, south = {}, north = {}, minT = [0, 0] } = {}) {
  const n = pairs.length;
  if (!n) return { T: 0, Tn: 0, routes: [] };
  if (Hs < 2 || Hn < 2) return null;
  const idx = pairs.map((_, i) => i);
  const orders = [
    idx.slice().sort((a, b) => pairs[a].ys - pairs[b].ys || pairs[b].yn - pairs[a].yn),
    idx.slice().sort((a, b) => pairs[b].yn - pairs[a].yn || pairs[a].ys - pairs[b].ys),
  ];
  if (orders[0].join() === orders[1].join()) orders.pop();
  const cols = crossColumns(n, line);
  /**
   * 一个区（side 'S' / 'N'）：rows[i] 是第 i 对的出口在第几行，cs[i] 是过线的列，job(p, c, T) 给出这一对在主干里的寻路（出口在第 T 列）；
   * fan(p, c, T) 给出在这一区分流、合流的那一对的主干那条（到、从分流器西面那格）。T 从刚好放得下过线列起（不少于 min 列），返回 { T, tiles } 或 null
   */
  const area = (H, blk, side, rows, cs, inner, job, fan, min, accept = null) => {
    const m = Math.max(1, blk.margin ?? 1);
    const fans = pairs.map((p) => p.fans?.[side] ?? null);
    const lo = Math.max(min, Math.max(...cs) - (m - 1), fans.some(Boolean) ? 3 : 0);
    const exits = new Set(rows.flatMap((y, i) => (fans[i] ? fans[i].rows : [y])));
    for (let T = lo; T <= lo + extra; T++) {
      const base = new Set();
      for (const [x, y, z] of blk.belts ?? []) if (x < m && !(x === 0 && z === 0 && exits.has(y))) base.add(k3(x + T, y, z));
      for (const y of exits) for (let z = 1; z <= maxLevel; z++) base.add(k3(T, y, z));
      // 各对的寻路排成一列：普通的一对一条；分流、合流的那对先接各个口那几条，再接主干那条
      const jobs = [];
      const own = pairs.map(() => null);
      for (const i of inner) {
        if (!fans[i]) {
          own[i] = jobs.length;
          jobs.push(job(pairs[i], cs[i], T));
          continue;
        }
        const f = fans[i];
        const split = (side === 'N') === (pairs[i].dir === 'N'); // 送进这一区的口：分流；从这一区送出去：合流
        const J = [T - 2, f.yJ, 0];
        const arms = fanArms(f.rows, f.yJ);
        const at = (a) => [J[0] + DIRS[a][0], J[1] + DIRS[a][1], 0];
        for (let z = 0; z <= maxLevel; z++) base.add(k3(J[0], J[1], z));
        for (let a = 0; a < 4; a++) {
          const used = a === FAN_MAIN || arms.some((r) => r.arm === a);
          for (let z = used ? 1 : 0; z <= (used ? maxLevel : 1); z++) base.add(k3(...at(a).slice(0, 2), z));
        }
        const branches = arms.map((r) => {
          const k = jobs.length;
          const away = r.arm; // 从分流器往这一面走的方向（DIRS 的下标）
          const back = away ^ 1;
          jobs.push(split ? { pre: [], start: at(r.arm), startDir: away, end: [T, r.y, 0], endDir: 0, drop: 'end', post: [] } : { pre: [], start: [T, r.y, 0], startDir: 1, drop: 'start', end: at(r.arm), endDir: back, post: [] });
          return { k, y: r.y, arm: r.arm };
        });
        const k = jobs.length;
        jobs.push(fan(pairs[i], cs[i], at(FAN_MAIN), split));
        own[i] = { J, k, branches };
      }
      const tiles = trunkArea(T + m, H, jobs, jobs.map((_, k) => k), maxLevel, base);
      if (tiles && accept && !accept(own, tiles, T)) continue; // 分流器的臂压着线那边的带子：再往东挪一列试
      if (tiles) return { T, tiles: own.map((o) => (typeof o === 'number' ? tiles[o] : { J: o.J, main: tiles[o.k], branches: o.branches.map((b) => ({ y: b.y, arm: b.arm, tiles: tiles[b.k] })) })) };
    }
    return null;
  };
  // 分流器的臂伸过分割线（game-rules 第 66 条）：分流器在挨线那一行时，十字朝线那一臂伸到另一区挨线那一行，那一行里东西差不到
  // 0.845 m（臂半宽 0.625 m 加带子的球）的带子（地面、第 1 层；第 2 层起从头顶过）就撞。线南先排好，排线北时（fanClear(s)）
  // 线北的分流器压着线南最北一行的带子、线南的分流器压着线北第 0 行的带子，这个 Tn 不要，再往东挪（规划时按 FAN_REACH 留点余量；
  // 接着分流器那条链上的也一样让开，保守）。线南那块、线北那块自己挨线那一行的带子也算（south / north 的 seamBelts）
  const ws = line.south.ew * CELL_M; // 线南一格在分割线那里多少米
  const wn = (ws * line.south.cells) / line.north.cells;
  const flat = (tiles) => tiles.flatMap((t) => (t == null ? [] : Array.isArray(t) ? t : [...t.main, ...t.branches.flatMap((b) => b.tiles)]));
  const fanClear = (s) => {
    const sSeam = [];
    for (const t of flat(s.tiles)) if (t[1] === Hs - 1 && t[2] <= 1) sSeam.push(t[0]);
    for (const [x, z] of south.seamBelts ?? []) if (z <= 1) sSeam.push(x + s.T);
    const sFans = s.tiles.filter((t) => t && !Array.isArray(t) && t.J[1] === Hs - 1).map((t) => t.J[0]);
    const near = (b, a) => Math.abs(b * ws - a * wn) < FAN_REACH;
    return (own, tiles, Tn) => {
      for (const o of own) if (o && typeof o === 'object' && o.J[1] === 0 && sSeam.some((b) => near(b, o.J[0]))) return false;
      if (!sFans.length) return true;
      const nSeam = [];
      for (const k of own) {
        const ts = typeof k === 'number' ? tiles[k] : k ? [...tiles[k.k], ...k.branches.flatMap((b) => tiles[b.k])] : [];
        for (const t of ts) if (t[1] === 0 && t[2] <= 1) nSeam.push(t[0]);
      }
      for (const [x, z] of north.seamBelts ?? []) if (z <= 1) nSeam.push(x + Tn);
      return !sFans.some((b) => nSeam.some((a) => near(b, a)));
    };
  };
  let best = null;
  for (const order of orders) {
    const cs = new Array(n);
    order.forEach((pi, k) => (cs[pi] = cols[k]));
    const cn = cs.map((c) => crossColumn(c, line));
    // 先接最里面那条（过线的列最靠东的）：外面的绕着它走，一层套一层
    const inner = idx.slice().sort((a, b) => cs[b] - cs[a]);
    const s = area(Hs, south, 'S', pairs.map((p) => p.ys), cs, inner, (p, c, T) =>
      p.dir === 'N'
        ? { start: [T, p.ys, 0], startDir: 1, drop: 'start', end: [c, Hs - 2, 0], endDir: 2, pre: [], post: [[c, Hs - 1, 0]] }
        : { pre: [[c, Hs - 1, 0]], start: [c, Hs - 2, 0], startDir: 3, end: [T, p.ys, 0], endDir: 0, drop: 'end', post: [] },
      // 分流器西面那格（w）：分流时主干从过线那格接到它（往东进分流器），合流时从它（往西出分流器）接到过线那格
      (p, c, w, split) =>
        split
          ? { pre: [[c, Hs - 1, 0]], start: [c, Hs - 2, 0], startDir: 3, end: w, endDir: 0, post: [] }
          : { pre: [], start: w, startDir: 1, end: [c, Hs - 2, 0], endDir: 2, post: [[c, Hs - 1, 0]] },
      minT[0],
    );
    if (!s) continue;
    const nn = area(Hn, north, 'N', pairs.map((p) => p.yn), cn, inner, (p, c, T) =>
      p.dir === 'N'
        ? { pre: [[c, 0, 0]], start: [c, 1, 0], startDir: 2, end: [T, p.yn, 0], endDir: 0, drop: 'end', post: [] }
        : { pre: [], start: [T, p.yn, 0], startDir: 1, drop: 'start', end: [c, 1, 0], endDir: 3, post: [[c, 0, 0]] },
      (p, c, w, split) =>
        split
          ? { pre: [[c, 0, 0]], start: [c, 1, 0], startDir: 2, end: w, endDir: 0, post: [] }
          : { pre: [], start: w, startDir: 1, end: [c, 1, 0], endDir: 3, post: [[c, 0, 0]] },
      minT[1],
      fanClear(s),
    );
    if (!nn) continue;
    // 先挑窄的（两区让出的列各占一圈的几分之几，加起来），一样窄挑整齐的：高架的格子少（交叉少），再看带子短
    const width = s.T * line.north.cells + nn.T * line.south.cells;
    const tiles = [...s.tiles, ...nn.tiles].flatMap((t) => (Array.isArray(t) ? t : [...t.main, ...t.branches.flatMap((b) => b.tiles)]));
    const score = tiles.filter((t) => t[2] > 0).length * 10 + tiles.length;
    if (!best || width < best.width || (width === best.width && score < best.score))
      best = { width, score, T: s.T, Tn: nn.T, routes: pairs.map((_, i) => ({ c: cs[i], cn: cn[i], south: s.tiles[i], north: nn.tiles[i] })) };
  }
  return best && { T: best.T, Tn: best.Tn, routes: best.routes };
}

/**
 * 同一种物品过线的几根带，两边口数一样时谁接谁：先照位置（sort 排好的顺序）一一配，不交叉、好走线；有哪根供不够就改按流量从大到小配
 * （两边总量一样，各根带怎么分看机器怎么分组：南 6030 + 3570 照位置可能接到北 3556 + 6044）。
 * 缺不到 1% 的算够（整台机器凑不准，6030 对 6044），记一条提醒；再多就是真供不够，返回的 short 写清缺多少。供的比要的多没关系，带子堵着等。
 * from、to：送出的口、接的口；返回 { to: 照 from 的顺序配好的接口, short, note }
 */
export const SHORT_OK = 0.01;
/** 拼成了的一轮，过线带缺几个百分点（crossplan.js 的 laneShort）：够的是 0。挑轮时缺得少的先，不到一个点的差别不算 */
export const lackOf = (result) => Math.round((result?.short ?? 0) * 100);
export function matchRates(from, to) {
  const lack = (list) => Math.max(...from.map((e, i) => (list[i].rate - e.rate) / Math.max(1, list[i].rate)));
  let list = to;
  if (lack(list) > 1e-6) {
    const rank = (es) => es.map((_, i) => i).sort((a, b) => es[b].rate - es[a].rate || a - b);
    const [f, t] = [rank(from), rank(to)];
    const sorted = [];
    f.forEach((i, k) => { sorted[i] = to[t[k]]; });
    if (lack(sorted) < lack(list) - 1e-9) list = sorted;
  }
  const worst = lack(list);
  const text = () => from.map((e, i) => `${+e.rate.toFixed(2)} → ${+list[i].rate.toFixed(2)}`).join('、');
  return { to: list, short: worst > SHORT_OK ? `各根带送的供不上要的（${text()}，每分）` : null, note: worst > 1e-6 && worst <= SHORT_OK ? `有一根带差 ${(worst * 100).toFixed(1)}%（${text()}，每分）` : null };
}

/** 两区蓝图的写法照 tools/cross-area-flow.mjs（用户 12/07 实测贴得上、带子过得去的那两张） */
const CROSS_GAME_VERSION = '0.10.35.29104';
const LIFT_SHIFT = 0.0016; // 原地升降那一叠的错开（同 emit/blueprint.js：进的那一节往来路错开最多，出口那一节在格子中心）
const HEADING = [90, 270, 0, 180]; // DIRS 的四个方向（东、西、北、南）的 yaw
const TEMPLATE = new Map(Object.values(buildingsData.buildings).map((b) => [b.itemId, b]));
const isBelt = (b) => b.itemId >= 2001 && b.itemId <= 2003;

/** 对面伸过线的建造盒（配电站的顶盘、分流器的臂等）：按两座中间的纬度折算格宽，只挡翘曲器带会撞上的格和层。 */
function seamBlockers(buildings, area, line, Hs, shift, L) {
  const cells = area ? line.north.cells : line.south.cells;
  const other = area ? line.south.cells : line.north.cells;
  const row = Math.round(line.lat / 0.36);
  const top = L.noLift ? 0 : 6;
  const pad = top * LIFT_SHIFT * Math.max(1, 1000 / cells); // lay 会把原地升降的带子往来路错开一点
  const extra = [];
  for (const b of buildings) {
    if (b.areaIndex === area || isBelt(b)) continue;
    const p = b.localOffset[0];
    const by = area ? p.y - Hs : p.y; // 分割线两侧的行号从 −1、0 起
    if (Math.abs(by) > 5) continue; // 建造盒加带子的碰撞球最远不到 5 格
    const s = solidOf(b);
    if (!s) continue;
    for (const box of s.boxes) {
      box.x0 -= pad;
      box.x1 += pad;
      box.y0 -= pad;
      box.y1 += pad;
    }
    const bx = p.x * cells / other - shift;
    for (let i = 0; i < Math.min(5, L.height); i++) {
      const y = area ? i : -1 - i;
      const dy = y - by;
      if (Math.abs(dy) > 5) break;
      const ew = Math.cos((row + (by + y + 1) / 2) * 2 * Math.PI / 1000) * 1000 / cells;
      for (let x = Math.max(0, Math.ceil(bx - 5 / ew)); x <= bx + 5 / ew && x < L.width; x++) {
        const dx = (x - bx) * ew;
        for (let z = 0; z <= top; z++) if (ballMeets(s, dx, dy, z)) extra.push([x, area ? y : y + Hs, z]);
      }
    }
  }
  return extra;
}

/**
 * 拼跨线蓝图：线南那块放第 0 区、线北那块放第 1 区，线南那块往东让出 T 列、线北那块让出 Tn 列，西边主干（routeTrunk）接上块间物品的每一对口。
 * south / north：{ blueprint（emitBlueprint 出的单区蓝图对象，块已经过 westPorts）, exits（westPorts 的出口）, margin（westPorts 西边让出了几列，不给按 1）,
 * layout（westPorts 改好的布局，可以不给：不用原地升降（noLift）时主干只走地面） }。
 * 同一种物品同一个方向两边的口一一配对（线南的按行从低到高、线北的从高到低，主干不用交叉）；两边口数不一样的分流、合流（一边最多三个口）。
 * 两边都有几个口又对不上的（3 对 2）合成一根过线再分开，按各口的货叠几层（layersOf）合起来不超过一根带的格位（trunkCap，每分钟）；接不了的记一条错，那种物品不接。
 * 出口那节和主干首尾用 outputObjIdx 连（outputToSlot 1，同出图），送出的出口那节在主干里拐弯时朝向跟着改；过线的那节连到另一区，
 * 那一区接进来的头一节贴物品标签（按区查时它是这一区的入口）。maxLevel 不给时按 layout 的 noLift：0 或 6。minT 同 routeTrunk（两块至少往东挪几列）。
 * 中间过线（south、north 带 mids：seamExits 的出口，这时 layout 要给，margin 照实给、没让列是 0）：这几种物品不进西边主干，
 * 同一种物品同一个方向两边的口按列从西到东一一配对，主干排好（T、Tn 定了，没有走西边的口时就是 minT）以后 routeMids 从出口接到靠线的那条边、直接南北过线，
 * 接法同主干（出口那节朝向改成去路，过线那节连到另一区，接进来的头一节贴标签）。接不上的记在 midFailed（物品编号），那几种这张图里没接。
 * 两边口数一样、有一根送的供不上要的（matchRates）算接错；lean 开着时照接，只记提醒（缺几成由 crossplan.js 的 laneShort 量）。
 * fits(T, Tn)（assembleSeam 挪块用）：两块往东挪几列定了以后先问一句，返回 false 就不往下拼（blueprint 是 null）。
 * 返回 { str（code: false 时 null：一条线要拼好几张，交出去的只有一张，压缩一张要十几毫秒）, blueprint, read（blueprint 编成蓝图码再解开的样子，几处检查共用这一份、都只读）, T, Tn, pairs: [{ itemId, dir, ys, yn, c, cn, rate, mid?（中间过线的：z 过线在第几层、belts 新铺几节、direct [线南, 线北] 出口就是过线那节）}], errors, warnings,
 *        content: { south, north: { x, y } }（两块连主干占多宽，不算中间过线走到块东边外面的列；没有中间过线时就是两区的大小）, midFailed? }；主干排不开时 str、blueprint、read 是 null
 */
export function assembleCross(south, north, { belt = 3, stationPrefs, line = LINE_468, title = '跨线产线', desc = '', icons = null, maxLevel = null, minT = [0, 0], crossTop = MID_LEVEL, fits = null, code = true, trunkCap = BELT_SPEED[belt] * 60, lean = false } = {}) {
  const errors = [];
  // 各根带上的供需分别算。即使总量一样，没用分流器接通的两根带也不能互补（matchRates）
  const warnings = [];
  let starved = false; // 有一根带供不够（matchRates）：balanceCross 看它决定还试不试
  const sizeS = south.blueprint.areas[0].size;
  const sizeN = north.blueprint.areas[0].size;
  const Hs = sizeS.y;
  const Hn = sizeN.y;
  const pairs = [];
  const items = [...new Set([...south.exits, ...north.exits].map((e) => e.itemId))].sort((a, b) => a - b);
  for (const it of items)
    for (const [sk, nk, dir] of [['out', 'in', 'N'], ['in', 'out', 'S']]) {
      const s = south.exits.filter((e) => e.itemId === it && e.kind === sk).sort((a, b) => a.y - b.y);
      const nn = north.exits.filter((e) => e.itemId === it && e.kind === nk).sort((a, b) => b.y - a.y);
      if (!s.length && !nn.length) continue;
      if (s.length !== nn.length) {
        // 有 2 ~ 3 个口的那一区在主干里放一座四向分流器分流、合流（routeTrunk 的 fans）；两区都有几个口的，合成一根过线再分开，一根带要运得下
        const sum = (es) => es.reduce((a, e) => a + e.rate, 0);
        const [from, to] = dir === 'N' ? [s, nn] : [nn, s];
        const rowOf = (es, side) => (es.length === 1 ? es[0].y : fanRow(es.map((e) => e.y), side, side === 'N' ? 0 : Hs - 1));
        const [ys, yn] = [rowOf(s, 'S'), rowOf(nn, 'N')];
        const slots = from.reduce((a, e) => a + e.rate / layersOf((dir === 'N' ? south : north).layout, e.leg), 0);
        const both = s.length > 1 && nn.length > 1;
        if (ys == null || yn == null || !s.length || !nn.length || (both && slots > trunkCap)) {
          errors.push(`${item(it).name}（${dir === 'N' ? '往北' : '往南'}）：线南 ${s.length} 个口、线北 ${nn.length} 个口，对不上（一边最多三个口，合起来一根带要运得下），没接`);
          continue;
        }
        if (Math.abs(sum(from) - sum(to)) > 1e-6 * Math.max(1, sum(from))) errors.push(`${item(it).name}：送出的口一共 ${+sum(from).toFixed(2)}/分、接的口一共要 ${+sum(to).toFixed(2)}/分（流量对不齐）`);
        const fan = (es, yJ) => (es.length > 1 ? { rows: es.map((e) => e.y), yJ } : null);
        pairs.push({ itemId: it, dir, ys, yn, rate: sum(from), fans: { S: fan(s, ys), N: fan(nn, yn) } });
        continue;
      }
      const m = dir === 'N' ? matchRates(s, nn) : matchRates(nn, s);
      if (m.short && lean) warnings.push(`${item(it).name}：${m.short}`);
      else if (m.short) starved = !!errors.push(`${item(it).name}：${m.short}`);
      if (m.note) warnings.push(`${item(it).name}：${m.note}`);
      (dir === 'N' ? s : nn).forEach((e, i) => {
        const [a, b] = dir === 'N' ? [e, m.to[i]] : [m.to[i], e];
        pairs.push({ itemId: it, dir, ys: a.y, yn: b.y, rate: e.rate });
      });
    }
  const top = maxLevel ?? (south.layout?.noLift || north.layout?.noLift ? 0 : 6);
  // 中间过线的口：同一种物品同一个方向两边按列从西到东一一配对
  const mid = !!(south.mids || north.mids);
  const mpairs = [];
  const midFailed = [];
  if (mid) {
    const ms = south.mids ?? [];
    const mn = north.mids ?? [];
    const order = (a, b) => a.x - b.x || a.y - b.y;
    for (const it of [...new Set([...ms, ...mn].map((e) => e.itemId))].sort((a, b) => a - b))
      for (const [sk, nk, dir] of [['out', 'in', 'N'], ['in', 'out', 'S']]) {
        const s = ms.filter((e) => e.itemId === it && e.kind === sk).sort(order);
        const nn = mn.filter((e) => e.itemId === it && e.kind === nk).sort(order);
        if (!s.length && !nn.length) continue;
        if (s.length !== nn.length) {
          errors.push(`${item(it).name}（${dir === 'N' ? '往北' : '往南'}）：中间过线线南 ${s.length} 个口、线北 ${nn.length} 个口，对不上，没接`);
          midFailed.push(it);
          continue;
        }
        const m = dir === 'N' ? matchRates(s, nn) : matchRates(nn, s);
        if (m.short && lean) warnings.push(`${item(it).name}：${m.short}`);
        else if (m.short) starved = !!errors.push(`${item(it).name}：${m.short}`);
        if (m.note) warnings.push(`${item(it).name}：${m.note}`);
        (dir === 'N' ? s : nn).forEach((e, i) => {
          const [es, en] = dir === 'N' ? [e, m.to[i]] : [m.to[i], e];
          mpairs.push({ itemId: it, dir, es, en, rate: e.rate });
        });
      }
  }
  // 块西边让出的那几列（westPorts）里已经有的东西：带子占它那一格那一层，别的建筑（不该有）占那一格所有层
  // 还有挨线那一行（seamY）的带子 [x, z]：主干放分流器时让开（routeTrunk 的 fanClear）
  const margin = (blk, seamY) => {
    const m = Math.max(1, blk.margin ?? 1);
    const belts = [];
    const seamBelts = [];
    for (const b of blk.blueprint.buildings) {
      const [x, y, z] = ['x', 'y', 'z'].map((k) => Math.round(b.localOffset[0][k]));
      if (isBelt(b) && y === seamY) seamBelts.push([x, z]);
      if (x >= m) continue;
      if (isBelt(b)) belts.push([x, y, z]);
      else for (let q = 0; q <= top; q++) belts.push([x, y, q]);
    }
    return { margin: m, belts, seamBelts };
  };
  const trunk = routeTrunk(pairs, { Hs, Hn, line, maxLevel: top, south: margin(south, Hs - 1), north: margin(north, 0), minT });
  if (!trunk) {
    errors.push(`西边主干排不开（${pairs.length} 对口，线南 ${Hs} 行、线北 ${Hn} 行）`);
    return { str: null, blueprint: null, read: null, T: null, Tn: null, pairs, errors, warnings, starved };
  }
  // 中间过线、没有走西边的口时主干是空的：两块照 minT 往东挪（assembleSeam 挪块用）
  const { T, Tn } = mid && !pairs.length ? { T: minT[0], Tn: minT[1] } : trunk;
  if (fits && !fits(T, Tn)) return { str: null, blueprint: null, read: null, T, Tn, pairs, errors, warnings, starved };
  const shift = [T, Tn];
  // 线南那块往东挪 T 列、线北那块挪 Tn 列，线北那块编号接着排、放进第 1 区
  const buildings = [];
  for (const [bp, area] of [[south.blueprint, 0], [north.blueprint, 1]]) {
    const off = buildings.length;
    for (const b of bp.buildings) {
      const c = copyOf(b); // 整座抄：后面会就地改坐标、站的货格和带口，两块自己的蓝图还要留着再拼
      c.index = b.index + off;
      c.areaIndex = area;
      for (const k of ['inputObjIdx', 'outputObjIdx']) if (c[k] >= 0) c[k] += off;
      c.localOffset = c.localOffset.map((p) => ({ ...p, x: p.x + shift[area] }));
      buildings.push(c);
    }
  }
  const exitBelt = (area, y) => {
    const got = buildings.filter((b) => b.areaIndex === area && isBelt(b) && Math.round(b.localOffset[0].x) === shift[area] && Math.round(b.localOffset[0].y) === y && Math.abs(b.localOffset[0].z) < 0.05);
    return got.length === 1 ? got[0] : null;
  };
  const beltId = BELT_IDS[belt];
  const fresh = () => {
    const b = structuredClone(TEMPLATE.get(beltId));
    delete b.itemName;
    delete b.attributes;
    b.parameters = null;
    b.inputObjIdx = -1;
    b.outputObjIdx = -1;
    return b;
  };
  const at = (b) => ({ area: b.areaIndex, x: Math.round(b.localOffset[0].x), y: Math.round(b.localOffset[0].y), z: b.localOffset[0].z, b });
  const sameCell = (a, b) => a.area === b.area && a.x === b.x && a.y === b.y;
  /**
   * 按流向排好的节点铺成一条带：b 是 null 的新建一节（pos 给了按 pos 放，不然放在格子中心），朝向（yaw 给了照它）往后找第一个换了格的
   * （跨区那一步按往北、往南），前后用 outputObjIdx 连（outputToSlot 1，同出图）。into / outOf：{ splitter, slot }，最后一节送进、头一节从分流器那个口出来。
   * 头一节是送出那头的出口时，主干从它拐出去，朝向改成去路
   */
  const lay = (nodes, { into = null, outOf = null } = {}) => {
    for (let k = 0; k < nodes.length; k++) {
      const nd = nodes[k];
      if (nd.b) continue;
      const b = fresh();
      b.index = buildings.length;
      b.areaIndex = nd.area;
      const [x, y] = nd.pos ?? [nd.x, nd.y];
      b.localOffset = [{ x, y, z: nd.z }, { x, y, z: nd.z }];
      let h = nd.yaw ?? null;
      for (let q = k + 1; q < nodes.length && h == null; q++) {
        const o = nodes[q];
        if (sameCell(o, nd)) continue;
        h = o.area !== nd.area ? (o.area > nd.area ? 0 : 180) : HEADING[stepDir([nd.x, nd.y], [o.x, o.y])];
      }
      // 后面的都在这一格（中间过线落进接收那头的出口：原地降下来，接着照出口那节的朝向走）
      if (h == null && nodes.at(-1).b) h = nodes.at(-1).b.yaw[0];
      b.yaw = [h ?? 0, h ?? 0];
      buildings.push(b);
      nd.b = b;
    }
    for (let k = 0; k + 1 < nodes.length; k++) {
      nodes[k].b.outputObjIdx = nodes[k + 1].b.index;
      nodes[k].b.outputToSlot = 1;
    }
    if (into) {
      const last = nodes.at(-1).b;
      last.outputObjIdx = into.splitter.index;
      last.outputToSlot = into.slot;
    }
    if (outOf) {
      const head = nodes[0].b;
      head.inputObjIdx = outOf.splitter.index;
      head.inputFromSlot = outOf.slot;
      head.inputToSlot = 1;
    }
    if (nodes[0].exit && nodes.length > 1) {
      // 朝下一个换了格的那节（中间过线可以在出口那一格原地升降：叠在上面的几节和出口那节同一格）
      const nx = nodes.find((o) => !sameCell(o, nodes[0])) ?? nodes[1];
      // 出口就是过线那节（中间过线）：朝另一区
      const out = nx.area !== nodes[0].area ? (nx.area > nodes[0].area ? 0 : 180) : HEADING[stepDir([nodes[0].x, nodes[0].y], [nx.x, nx.y])];
      nodes[0].b.yaw = [out, out];
    }
    // 原地升降的一叠：同出图的写法，进的那一节往来路错开最多，逐节往前挪，出口那一节在格子中心（西边主干的出口那节头顶不走；
    // 中间过线可以在两头出口那一格升降：头一节是出口时来路按 back（出口往块里链上前一节的方向），最后一节是出口时它就是这一叠的出口）
    for (let k = 0; k < nodes.length; ) {
      let e = k;
      while (e + 1 < nodes.length && sameCell(nodes[e + 1], nodes[k])) e++;
      if (e > k) {
        const prev = nodes[k - 1];
        const u = !prev ? (nodes[k].back ?? [0, 0]) : prev.area !== nodes[k].area ? [0, prev.area < nodes[k].area ? -1 : 1] : [Math.sign(prev.x - nodes[k].x), Math.sign(prev.y - nodes[k].y)];
        for (let q = k; q < e; q++) {
          const s = e - q;
          const o = nodes[q].b.localOffset[0];
          o.x = Math.round((o.x + u[0] * s * LIFT_SHIFT) * 1e4) / 1e4;
          o.y = Math.round((o.y + u[1] * s * LIFT_SHIFT) * 1e4) / 1e4;
          nodes[q].b.localOffset[1] = { ...o };
        }
      }
      k = e + 1;
    }
  };
  /** 出口那节带子（块里已经有的）：送出那头的后面、接收那头的前面不能已经接着东西 */
  const exitNode = (area, y, p, sending) => {
    const b = exitBelt(area, y);
    if (!b) {
      errors.push(`${item(p.itemId).name}：找不到${area ? '线北' : '线南'}第 ${y} 行的出口那节带子`);
      return null;
    }
    if (sending && b.outputObjIdx >= 0) errors.push(`${item(p.itemId).name}：送出那头的出口带子 ${b.index} 后面已经接着东西`);
    if (!sending && buildings.some((q) => q.outputObjIdx === b.index)) errors.push(`${item(p.itemId).name}：接收那头的出口带子 ${b.index} 前面已经有东西接进来`);
    return { ...at(b), exit: sending };
  };
  const tileNodes = (area, tiles) => tiles.map(([x, y, z]) => ({ area, x, y, z, b: null }));
  /** 接收那一区接进来的头一节贴物品标签（按区查时它是这一区的入口） */
  const label = (nodes, p) => {
    const entry = nodes.find((nd, k) => k > 0 && nd.area !== nodes[0].area);
    if (entry) entry.b.parameters = { iconId: p.itemId, count: beltCount(p.rate) };
  };
  /** 主干里的一座四向分流器 */
  const putSplitter = (area, [x, y]) => {
    const sp = structuredClone(TEMPLATE.get(SPLITTER_ID));
    delete sp.itemName;
    delete sp.attributes;
    Object.assign(sp, { index: buildings.length, areaIndex: area, localOffset: [{ x, y, z: 0 }, { x, y, z: 0 }], yaw: [0, 0] });
    buildings.push(sp);
    return sp;
  };
  trunk.routes.forEach((r, i) => {
    const p = pairs[i];
    Object.assign(p, { c: r.c, cn: r.cn });
    const send = p.dir === 'N' ? 0 : 1; // 送出那头在哪一区
    // 有几个口的那一区在主干里放一座四向分流器（ends[area].J）：主干那条接它西面，各个口接东、北、南面
    const ends = [r.south, r.north].map((t, area) => (Array.isArray(t) ? { main: t } : { ...t, sp: putSplitter(area, t.J) }));
    /** 吸在分流器 a 面口上那节（离中心 FAN_SNAP 格），朝向是流向；它外面那一格就是主干、各个口那几条的头或尾 */
    const snapNode = (area, a, flow) => {
      const { J } = ends[area];
      return { area, x: J[0], y: J[1], z: 0, b: null, pos: [J[0] + DIRS[a][0] * FAN_SNAP, J[1] + DIRS[a][1] * FAN_SNAP], yaw: HEADING[flow] };
    };
    const [a, b] = [ends[send], ends[1 - send]];
    const row = [p.ys, p.yn];
    const first = a.sp ? snapNode(send, FAN_MAIN, FAN_MAIN) : exitNode(send, row[send], p, true);
    const last = b.sp ? snapNode(1 - send, FAN_MAIN, FAN_MAIN ^ 1) : exitNode(1 - send, row[1 - send], p, false);
    if (!first || !last) return;
    const nodes = [first, ...tileNodes(send, a.main), ...tileNodes(1 - send, b.main), last];
    const port = (e, arm) => e.sp && { splitter: e.sp, slot: FAN_SLOT[arm] };
    lay(nodes, { into: port(b, FAN_MAIN), outOf: port(a, FAN_MAIN) });
    label(nodes, p);
    for (const [area, e] of ends.entries())
      for (const br of e.branches ?? []) {
        const out = area === send; // 从这一区送出去：合流
        const ex = exitNode(area, br.y, p, out);
        if (!ex) continue;
        if (out) lay([ex, ...tileNodes(area, br.tiles), snapNode(area, br.arm, br.arm ^ 1)], { into: port(e, br.arm) });
        else lay([snapNode(area, br.arm, br.arm), ...tileNodes(area, br.tiles), ex], { outOf: port(e, br.arm) });
      }
  });
  // 中间过线：从出口接到靠线的那条边、南北直接过线（routeMids，各块自己的坐标，往东挪 T、Tn 列放进区里）
  const midEast = [0, 0]; // 中间过线的带子最东到区里第几列（再加 1）
  if (mpairs.length) {
    const blk = (b) => ({ L: b.layout, m: b.margin ?? 0 });
    const r = routeMids(mpairs, { S: blk(south), N: blk(north), line, top, T, Tn, crossTop });
    for (const i of r.failed) {
      const p = mpairs[i];
      errors.push(`${item(p.itemId).name}（${p.dir === 'N' ? '往北' : '往南'}）：中间过线接不上（线南出口 ${p.es.x},${p.es.y}、线北出口 ${p.en.x},${p.en.y}）`);
      if (!midFailed.includes(p.itemId)) midFailed.push(p.itemId);
    }
    /** 出口那节带子（块里已经有的，区里 (x + 挪的列, y, z)） */
    const midNode = (area, e, p, sending) => {
      const x = e.x + shift[area];
      const got = buildings.filter((b) => b.areaIndex === area && isBelt(b) && Math.round(b.localOffset[0].x) === x && Math.round(b.localOffset[0].y) === e.y && Math.abs(b.localOffset[0].z - e.z) < 0.05);
      if (got.length !== 1) {
        errors.push(`${item(p.itemId).name}：找不到${area ? '线北' : '线南'} (${e.x},${e.y},${e.z}) 的出口那节带子`);
        return null;
      }
      const b = got[0];
      if (sending && b.outputObjIdx >= 0) errors.push(`${item(p.itemId).name}：送出那头的出口带子 ${b.index} 后面已经接着东西`);
      if (!sending && buildings.some((q) => q.outputObjIdx === b.index)) errors.push(`${item(p.itemId).name}：接收那头的出口带子 ${b.index} 前面已经有东西接进来`);
      // 往块里链上前一节的方向（送出那头在出口原地升起时，出口那节往来路错开）
      return { ...at(b), exit: sending, back: sending && e.dir < 4 ? DIRS[e.dir].map((v) => -v) : null };
    };
    const moved = (area, tiles) => tileNodes(area, tiles.map(([x, y, z]) => [x + shift[area], y, z]));
    for (const rt of r.routes) {
      const p = mpairs[rt.i];
      const es = midNode(0, p.es, p, p.dir === 'N');
      const en = midNode(1, p.en, p, p.dir === 'S');
      if (!es || !en) continue;
      const nodes = p.dir === 'N' ? [es, ...moved(0, rt.south), ...moved(1, rt.north), en] : [en, ...moved(1, rt.north), ...moved(0, rt.south), es];
      lay(nodes);
      label(nodes, p);
      for (const nd of nodes) midEast[nd.area] = Math.max(midEast[nd.area], nd.x + 1);
      pairs.push({ itemId: p.itemId, dir: p.dir, ys: p.es.y, yn: p.en.y, rate: p.rate, mid: true, c: rt.a + T, cn: rt.b + Tn, z: rt.z, belts: rt.south.length + rt.north.length, direct: rt.direct });
    }
  }
  // 主干和中间过线都已铺好。每块只接自己的站，避开刚铺的过线带，不挪原来的口。
  let warpers;
  if (south.layout?.deferWarpers || north.layout?.deferWarpers) {
    const added = buildings.slice(south.blueprint.buildings.length + north.blueprint.buildings.length);
    const missingWarpers = [[], []], warperNotes = [];
    let offset = 0;
    for (const [area, { layout }] of [south, north].entries()) {
      const stations = buildings.filter((b) => b.areaIndex === area && b.itemId === 2104);
      if (!stations.length) continue;
      const extra = added.filter((b) => b.areaIndex === area && isBelt(b)).map((b) => {
        const { x, y, z } = b.localOffset[0];
        return [Math.round(x) - shift[area], Math.round(y), z];
      });
      if (stations.length > 1) extra.push(...seamBlockers(buildings, area, line, Hs, shift[area], layout));
      const L = linkWarpers(layout, extra, offset);
      emitWarperLinks(L, stations, (cells) => {
        const nodes = tileNodes(area, cells.map(([x, y, z]) => [x + shift[area], y, z]));
        nodes.at(-1).yaw = HEADING[stepDir(cells.at(-2), cells.at(-1))];
        lay(nodes);
        return nodes.map((n) => n.b);
      }, stationPrefs);
      offset += stations.length;
      missingWarpers[area] = L.missingWarpers ?? [];
      warperNotes.push(...L.warperNotes);
    }
    warpers = { warperCheck: { requireWarpers: true, missingWarpers }, warperNotes };
  }
  // 中间过线走到块东边外面的，区跟着宽
  const WS = Math.max(T + sizeS.x, midEast[0]);
  const WN = Math.max(Tn + sizeN.x, midEast[1]);
  const blueprint = {
    header: { layout: 10, icons: [...(icons ?? south.blueprint.header.icons).slice(0, 5), 0, 0, 0, 0, 0].slice(0, 5), time: new Date(), gameVersion: CROSS_GAME_VERSION, shortDesc: title, desc },
    version: 1,
    cursorOffset: { x: Math.floor(WS / 2), y: Math.floor(Hs / 2) },
    cursorTargetArea: 0,
    dragBoxSize: { x: WS, y: Hs + Hn },
    primaryAreaIdx: 0,
    areas: [
      { index: 0, parentIndex: -1, tropicAnchor: 0, areaSegments: line.south.cells / 5, anchorLocalOffset: { x: 0, y: 0 }, size: { x: WS, y: Hs } },
      { index: 1, parentIndex: 0, tropicAnchor: 0, areaSegments: line.north.cells / 5, anchorLocalOffset: { x: 0, y: Hs }, size: { x: WN, y: Hn } },
    ],
    buildings,
  };
  // 两块连主干占多宽（不算中间过线走到块东边外面的那几列：两块一样长按这个比）
  const content = { south: { x: T + sizeS.x, y: Hs }, north: { x: Tn + sizeN.x, y: Hn } };
  return { str: code ? toStr(blueprint) : null, blueprint, read: reread(blueprint), T, Tn, pairs, errors, warnings, starved, content, ...warpers, ...(mid ? { midFailed } : null) };
}

/**
 * 拼跨线蓝图（assembleCross）再查接缝（seamOf(read) → { ok, … }，read 是 assembleCross 给的那份解开的蓝图，emit/check.js 的 crossSeam）。有毛病时把一块往东多挪几列再拼
 * （主干在那一区多让几列）：线南多挪 1 … maxShift 列、线北多挪 1 … maxShift 列，按多出来的宽（线北一列按线南的 南 ÷ 北 列算）从少到多试，
 * 一样多先挪线北，取头一个接缝干净的；都不干净、主干排不开时返回不挪的那张。线北的站让开线南的站（seamAvoid）是按估的挪法让的，
 * 实际挪得不一样时在这里补；线北没让开（让了排不成、不让再排的）时站离得太近要挪十来列。
 * probe（emit/check.js 的 seamProbe）：挪完两块原有的建筑自己就撞的不拼，只省时间，挑中的一样。opts 同 assembleCross。返回 assembleCross 的返回加上 seam（返回那张的接缝）、shift: [线南多挪几列, 线北多挪几列]
 */
export function assembleSeam(south, north, seamOf, { maxShift = CROSS_SEAM_SHIFT, repower = null, powerOf = null, probe = null, ...opts } = {}) {
  const base = assembleCross(south, north, opts);
  // 中间过线有接不上的：交回去（assembleMid 把它们改走西边主干再拼），不挪块
  if (!base.blueprint || base.midFailed?.length) return { ...base, seam: null, shift: [0, 0] };
  const seam = seamOf(base.read);
  if (seam.ok) return { ...base, seam, shift: [0, 0] };
  // 接缝的毛病都是卫星配电站的：先换位置、再撤一座，比挪块便宜
  const fixed = (repower && movedPower(south, north, base, seam, seamOf, repower, opts)) || (powerOf && droppedPower(south, north, base, seam, seamOf, powerOf, opts));
  if (fixed) return fixed;
  const line = opts.line ?? LINE_468;
  const r = line.south.cells / line.north.cells;
  const tries = [];
  for (let d = 1; d <= maxShift; d++) tries.push([0, d], [d, 0]);
  tries.sort((a, b) => a[0] + a[1] * r - (b[0] + b[1] * r) || b[1] - a[1]);
  const fits = probe?.(south.blueprint, north.blueprint, line);
  for (const [ds, dn] of tries) {
    const c = assembleCross(south, north, { ...opts, minT: [base.T + ds, base.Tn + dn], fits });
    if (!c.blueprint || c.midFailed?.length) continue;
    const s2 = seamOf(c.read);
    if (s2.ok) return { ...c, seam: s2, shift: [c.T - base.T, c.Tn - base.Tn] };
  }
  return { ...base, seam, shift: [0, 0] };
}

/** 卫星配电站顶盘的边长（赤道格，GAME_BOXES[2212]），放宽一点点免得正好贴着 */
const DISC_SIZE = 5.492 + 0.05;
const SUBSTATION = 2212;
/**
 * 接缝的毛病都有卫星配电站的份时（两块各自挨着线放，顶盘撞在一起，或者顶盘碰到对面的高建筑）：换一块里的配电站重放一遍，让开对面那些、
 * 让开撞上的原位，先换线北的、不行换线南的。块里的别的东西不动，比挪块、整块重排都便宜。
 * repower(part, layout, bad) 重放并重新出图，返回 { layout, blueprint } 或 null（power.js 的 movePower）。没修好返回 null
 */
function movedPower(south, north, base, seam, seamOf, repower, opts) {
  if (!seam.problems.every((p) => p.items.includes(SUBSTATION))) return null;
  const line = opts.line ?? LINE_468;
  const blocks = { south, north };
  const shift = { south: base.T, north: base.Tn };
  const Hs = south.layout?.height;
  for (const part of ['north', 'south']) {
    const me = blocks[part];
    const other = blocks[opposite(part)];
    if (me.layout?.power?.itemId !== SUBSTATION || other.layout?.power?.itemId !== SUBSTATION) continue;
    const r = line[part].cells / line[opposite(part)].cells;
    const ew = (Math.cos((line.lat * Math.PI) / 180) * 1000) / line[part].cells; // 线边这一块的格宽
    // 对面的配电站折到这一块的格：过了线接着数行，同一条经线折列
    const bad = other.layout.power.nodes.map((n) => ({ x: (n.x + shift[opposite(part)]) * r - shift[part], y: part === 'north' ? n.y - Hs : Hs + n.y, dx: DISC_SIZE / ew, dy: DISC_SIZE }));
    for (const p of seam.problems) if (p.items[part === 'south' ? 0 : 1] === SUBSTATION) {
      const [x, y] = p.at[part === 'south' ? 0 : 1];
      bad.push({ x: x - shift[part], y, dx: 1.5, dy: 1.5 });
    }
    const got = repower(part, me.layout, bad);
    if (!got) continue;
    const c = assembleCross(part === 'south' ? { ...south, ...got } : south, part === 'north' ? { ...north, ...got } : north, { ...opts, minT: [base.T, base.Tn] });
    if (!c.blueprint || c.midFailed?.length) continue;
    const s = seamOf(c.read);
    if (s.ok) return { ...c, seam: s, shift: [0, 0], repowered: part };
  }
  return null;
}

/** 去掉几座不接带子的建筑（供电设施），别的建筑的编号、连接跟着改 */
function without(blueprint, drop) {
  const at = new Map();
  for (const b of blueprint.buildings) if (!drop.has(b.index)) at.set(b.index, at.size);
  const to = (i) => (i >= 0 ? at.get(i) ?? -1 : i);
  return { ...blueprint, buildings: blueprint.buildings.filter((b) => !drop.has(b.index)).map((b) => ({ ...b, index: at.get(b.index), inputObjIdx: to(b.inputObjIdx), outputObjIdx: to(b.outputObjIdx) })) };
}
/**
 * 换位置也让不开时（长长一排一对一对撞着）：撞上的两座撤掉一座。对面那座照样能给线这边挨着的工厂供电，所以两块各查各的不够，
 * 撤完按整张图的球面位置查（powerOf，emit/check.js 的 crossPower）：每台都有电、电网没有断成更多张才算数。先把一块里撞上的全撤了试，
 * 不行再一对一对地撤。没修好返回 null；修好了的带 sharedPower（按区查供电时不再要求每区自己够）
 */
function droppedPower(south, north, base, seam, seamOf, powerOf, opts) {
  const isPower = (p, i) => p.items[i] === SUBSTATION;
  if (!seam.problems.every((p) => isPower(p, 0) || isPower(p, 1))) return null;
  const nets = powerOf(base.read).nets;
  const off = south.blueprint.buildings.length;
  const build = (drop) => {
    const s = { ...south, blueprint: without(south.blueprint, new Set([...drop].filter((i) => i < off))) };
    const n = { ...north, blueprint: without(north.blueprint, new Set([...drop].filter((i) => i >= off).map((i) => i - off))) };
    const c = assembleCross(s, n, { ...opts, minT: [base.T, base.Tn] });
    if (!c.blueprint || c.midFailed?.length) return null;
    const p = powerOf(c.read);
    return p.uncovered.length || p.nets > nets ? null : c;
  };
  const done = (c, drop) => {
    const s = seamOf(c.read);
    return s.ok ? { ...c, seam: s, shift: [0, 0], sharedPower: drop.size } : null;
  };
  for (const side of [1, 0]) {
    if (!seam.problems.every((p) => isPower(p, side))) continue;
    const drop = new Set(seam.problems.map((p) => (side ? p.b : p.a)));
    const c = build(drop);
    const r = c && done(c, drop);
    if (r) return r;
  }
  const drop = new Set();
  for (const p of seam.problems) {
    if (drop.has(p.a) || drop.has(p.b)) continue;
    const one = [1, 0].filter((side) => isPower(p, side)).map((side) => (side ? p.b : p.a)).find((i) => build(new Set([...drop, i])));
    if (one == null) return null;
    drop.add(one);
  }
  const c = build(drop);
  return c && done(c, drop);
}

/**
 * 段头被围死的块间物品（这一块，side 'south' / 'north'）：从出口（seamExits）哪儿也走不到——靠线的那两行、块西边那一列、块东边外面
 * （MID_EAST 列）都到不了（同 routeMids 的挡法，只看第 0、1 层，不算拐弯）。这几种中间过线、西边主干都接不上，要排的时候口放西沿。
 * 挡路的只看格子、来回一样走，所以从外面往里漫一遍就够，不用每个口各漫一遍（排一块时每张能用的都要查，frame-finish.js）。
 * 返回物品编号的数组
 */
export function boxedExits(L, itemIds, { side = 'south', crossTop = MID_LEVEL } = {}) {
  const Lw = westPorts(L, []).layout;
  const top = Lw.noLift ? 0 : 6;
  const { exits } = seamExits(Lw, itemIds);
  if (!exits.length) return [];
  const { W, H, maxLevel, solid, ground, belts } = midBlockers(Lw, top, 0, MID_EAST).grid;
  const plane = W * H;
  const free = (x, y, z) => x >= 0 && y >= 0 && z >= 0 && x < W && y < H && z <= maxLevel && !solid[y * W + x] && !belts[z * plane + y * W + x] && !(z === 0 && ground[y * W + x]);
  const goal = (x, y, z) => z <= Math.min(crossTop, top) && (x === 0 || x >= Lw.width || (side === 'south' ? y >= H - 2 : y <= 1));
  const seen = new Uint8Array(plane * (maxLevel + 1));
  const todo = [];
  const visit = (x, y, z) => {
    const i = z * plane + y * W + x;
    if (seen[i] || !free(x, y, z)) return;
    seen[i] = 1;
    todo.push(i);
  };
  const row = side === 'south' ? H - 2 : 0;
  for (let z = 0; z <= Math.min(crossTop, top); z++) {
    for (let y = 0; y < H; y++) for (const x of [0, ...Array.from({ length: MID_EAST }, (_, k) => Lw.width + k)]) visit(x, y, z);
    for (let y = Math.max(0, row); y < Math.min(H, row + 2); y++) for (let x = 0; x < W; x++) visit(x, y, z);
  }
  const NEXT = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  while (todo.length) {
    const i = todo.pop();
    const z = Math.floor(i / plane);
    const y = Math.floor((i - z * plane) / W);
    const x = i - z * plane - y * W;
    for (const [dx, dy, dz] of NEXT) visit(x + dx, y + dy, z + dz);
  }
  // 出口那一格自己有带子，不查；它就在外边，或者有一个邻格漫得到，就走得出去
  const open = ({ x, y, z }) => goal(x, y, z) || NEXT.some(([dx, dy, dz]) => {
    const [a, b, c] = [x + dx, y + dy, z + dz];
    return a >= 0 && b >= 0 && c >= 0 && a < W && b < H && c <= maxLevel && seen[c * plane + b * W + a];
  });
  return [...new Set(exits.filter((e) => !open(e)).map((e) => e.itemId))];
}

/**
 * 中间过线拼两区（assembleSeam 的中间过线版）：blocks.south / north 是排好的两块（planLine 的布局，排的时候 routeOptions.westItems 加 westFree：
 * 块间物品不接站，口在段的端头），crossing 是块间物品。块间物品先都试中间过线（seamExits 找出口，assembleCross 的 mids 从出口接到靠线的那条边、南北过线）；
 * 两块口数对不上的（要分流、合流）、出口不好接的、中间接不上的改走西边主干（westPorts 从段头接到块的西边），再拼一次，直到都接上（最多 种数 + 1 轮）。
 * 有段头被围死的（boxedExits）一开始就不拼，返回 boxed。emit(part, layout) 出那一块的单区蓝图（westPorts 改好的布局）。opts 同 assembleSeam。
 * 返回 { cross（assembleSeam 的返回；有口接不到西边时 null）, parts: { south, north: { blueprint, exits, layout, margin, mids, removed } },
 *        mid: [中间过线的物品], west: [走西边的物品], boxed: [段头被围死的物品], failed: [westPorts 接不到西边的口（同 westPorts 的 failed）], part（哪一块接不到）, loops（拼了几次）}
 */
export function assembleMid(blocks, crossing, seamOf, { emit, ...opts } = {}) {
  const all = [...new Set(crossing.map(realItem))];
  const count = (L, it, kind) => L.ports.filter((p) => realItem(p.itemId) === it && p.kind === kind).length;
  // 两块口数对不上的（同一种物品一边一个口、另一边两三个：分流、合流）只有西边主干会接
  const west = new Set(all.filter((it) => count(blocks.south, it, 'out') !== count(blocks.north, it, 'in') || count(blocks.south, it, 'in') !== count(blocks.north, it, 'out')));
  const split = () => ({ mid: all.filter((it) => !west.has(it)), west: all.filter((it) => west.has(it)) });
  const box = Object.fromEntries(['south', 'north'].map((side) => [side, boxedExits(blocks[side], all, { side, crossTop: opts.crossTop })]));
  const boxed = [...new Set([...box.south, ...box.north])];
  if (boxed.length) return { cross: null, parts: {}, ...split(), at: !box.north.length ? 'south' : !box.south.length ? 'north' : null, boxed, failed: boxed.map((itemId) => ({ itemId, kind: null, leg: null, why: '段头被围死了，中间、西边都接不出去' })), part: null, loops: 0 };
  let loops = 0;
  while (loops <= all.length) {
    loops++;
    const parts = {};
    let again = false;
    for (const part of ['south', 'north']) {
      const w = westPorts(blocks[part], split().west);
      if (!w.layout) return { cross: null, parts, ...split(), boxed: [], failed: w.failed, part, at: part, loops };
      const s = seamExits(w.layout, split().mid);
      if (s.failed.length) {
        for (const f of s.failed) west.add(f.itemId);
        again = true;
        break;
      }
      parts[part] = { blueprint: null, exits: w.exits, layout: w.layout, margin: w.margin, mids: s.exits, removed: w.removed };
    }
    if (again) continue;
    for (const part of ['south', 'north']) parts[part].blueprint = emit(part, parts[part].layout);
    const cross = assembleSeam(parts.south, parts.north, seamOf, opts);
    if (cross.midFailed?.length) {
      for (const it of cross.midFailed) west.add(it);
      continue;
    }
    return { cross, parts, ...split(), boxed: [], failed: [], loops };
  }
  return { cross: null, parts: {}, ...split(), boxed: [], failed: [{ itemId: null, kind: null, leg: null, why: '中间过线、西边主干换了几轮都没拼成' }], part: null, loops };
}

/**
 * 线北那块要让开的线南的站（planLine 的 avoidStations，线北那块搜索那张的坐标，plan/avoid.js）。south 是线南那块 westPorts 改好的
 * { layout, exits, margin }：留下的每座站（区里第 x 列、第 y 行）贴在线上时在线北那块的第 −(块高 − y) 行；东西向按经度折到线北的列
 * （(x + 0.5) · 北 ÷ 南 − 0.5），再减去线北那块往东挪的列数。挪多少排完才知道：主干那几列（routeTrunk：线南 T、线北 Tn）、
 * 线北 westPorts 让出的列、接站往西多出来的地（出图时整块往东挪），一对口一个过线的列，按口数 n 只在最常见的 n + shift[0] 到 n + shift[1] 列
 * （线南主干多加 0 ~ southExtra 列）那一小段放点，每隔一列一个（两头都放）：段放长了线北 25 行里没有空地放站。挪得和估的不一样、
 * 站离得太近的，拼的时候再把一块往东挪开（assembleSeam）。只放离线不到 STATION_GAP 加 2 行的站（再远的够不着线北那块的站）。
 * 线北那块排完往南多出来的地只会让站离线更远，南北向不用多留
 */
export function seamAvoid(south, line = LINE_468, { shift = [0, 1], southExtra = 0 } = {}) {
  const L = south.layout;
  const n = south.exits.length;
  if (!L?.stations?.length) return [];
  const m = Math.max(1, south.margin ?? 1);
  const T = n ? Math.max(0, crossColumns(n, line).at(-1) - (m - 1)) : 0;
  const r = line.north.cells / line.south.cells;
  const type = L.stationType === 'pls' ? 'pls' : 'ils';
  const out = [];
  for (const st of L.stations) {
    const y = -(L.height - st.y);
    if (-y >= STATION_GAP + 2) continue;
    const lo = (st.x + T + 0.5) * r - 0.5 - (n + shift[1]);
    const hi = (st.x + T + southExtra + 0.5) * r - 0.5 - (n + shift[0]);
    for (let x = lo; ; x = Math.min(hi, x + 1)) {
      out.push({ x: +x.toFixed(4), y, type });
      if (x >= hi) break;
    }
  }
  return out;
}

/**
 * 主干大概占几列（拼好那一区比块宽出来的，不算多绕的）：线南到最东那个过线的列、线北到它对上的列，各再加块西边出口那一列；
 * 块间物品 n 种。只用来估不同分法的宽
 */
function trunkCols(n, part, line) {
  if (!n) return 0;
  const c = crossColumns(n, line).at(-1);
  return (part === 'south' ? c : crossColumn(c, line)) + 1;
}

const opposite = (part) => part === 'south' ? 'north' : 'south';
// 对面拼好的宽换成本区的格，扣掉本区拼接时才加的列。行数按占地留一成，不能超过这条带。
const matchWidth = (part, otherWidth, extra, line) => (otherWidth * line[part].cells) / line[opposite(part)].cells - extra;
const fitRows = (part, area, width, line) => Math.min(line[part].rows, Math.ceil((area / width) * 1.1));

/**
 * 每种新分法按铺满本带时各自需要的列数选先排的块。北边只因格宽才显得长时优先排南边，北边能让站。
 * 定宽时再按实际格宽比。还没拼时，西边主干按物品种数估列，
 * 中间过线不预留主干。另一块的占地先按第一块实际排出的疏密估，排过就用实数。
 * place(part, shape?) 返回排出的布局。定宽放不下就去掉限制量一次，确实是它更长时交换角色，最多反向一次。
 */
export async function fitPair(split, mid, place, { line = LINE_468, tol = CROSS_TOL } = {}) {
  const west = mid === true ? 0 : split.crossing.length - (mid ? mid.length : 0);
  const extra = (p) => trunkCols(west, p, line);
  const span = (p, width) => (width + extra(p)) / line[p].cells;
  const estimate = (p) => split[p].area / line[p].rows;
  const first = estimate('north') > estimate('south') ? 'north' : 'south';
  const second = opposite(first);
  const fit = (part, other, area) => {
    const width = Math.max(1, Math.round(matchWidth(part, other.width + extra(opposite(part)), extra(part), line)));
    return { width, rows: fitRows(part, area, width, line) };
  };
  const a = await place(first);
  const area = a.width * a.height;
  const b = await place(second, fit(second, a, area * split[second].area / split[first].area));
  if (b.feasible && b.height <= line[second].rows) return;
  const free = await place(second);
  if (free.feasible && span(second, free.width) > tol * span(first, a.width)) {
    await place(first, fit(first, free, area));
  }
}

/**
 * 两区的外框，宽都按线南的格算：两区挨着线那里线北一格是线南的 南 ÷ 北 格宽（46.8° 那条线 4/3），同样的格数线北往东伸得多，
 * 线北的宽乘上 南 ÷ 北（line 的两圈格数）再比。s、n 是两区（各自的格）{ x, y }。
 * 返回 { width: 宽的那区, bbox: width × 两区高之和, sum: 两区面积之和, ratio: 宽的那区 ÷ 窄的那区 }
 */
export function crossFrame(s, n, line = LINE_468) {
  const nx = (n.x * line.south.cells) / line.north.cells;
  const width = Math.max(s.x, nx);
  return { width, bbox: width * (s.y + n.y), sum: s.x * s.y + nx * n.y, ratio: width / Math.min(s.x, nx) };
}

/**
 * 一轮排出来的一块折成估宽用的数：est（估的面积）、density（排出来的面积 ÷ 估的面积）、height、area（块排出来的宽 × 高）、
 * extra（拼好那一区比块宽出来的列：块西边让出的、主干的；没拼成时按 trunkCols 再加一列）、cross（那轮块间物品几种）、k。
 * 这一块没排出来（round.result.blocks 里没有）返回 null
 */
export function observeBlock(round, part, line = LINE_468) {
  const b = round.result?.blocks?.[part];
  if (!(b?.width > 0 && b?.height > 0)) return null;
  const n = round.split.crossing.length;
  const a = round.result.areas?.[part];
  const area = b.width * b.height;
  const est = round.split[part].area;
  return { k: round.k, est, density: area / est, height: b.height, area, extra: a ? a.x - b.width : trunkCols(n, part, line) + 1, cross: n };
}

/** 按一轮（o）估估的面积是 F、块间物品 n 种时这一块拼好后多大 */
function predictBlock(F, n, part, o, line) {
  const A = F * o.density;
  const y = Math.min(line[part].rows, A > o.area ? o.height * Math.sqrt(A / o.area) : o.height);
  return { x: A / y + Math.max(0, o.extra - trunkCols(o.cross, part, line) + trunkCols(n, part, line)), y };
}

/**
 * 按排出来的那轮估一种分法（splitCandidates 的一项）两区多大：每块排出来的面积 = 估的面积 × 那轮的 density；
 * 高照那轮，块变大时按原来的长宽比长高，都不超过那条带的行数（line[part].rows；那轮排高了、不可行的也按行数算）；
 * 宽 = 面积 ÷ 高 + 那轮宽出来的列（主干按块间物品的种数加减）。
 * obs 是 { south, north }，各是一轮的 observeBlock，或者两轮 [a, b]（这种分法在两轮之间）：两轮各估一次，按这块估的面积在两轮之间的位置插值。
 * 返回 { south: { x, y }, north: { x, y }（各自的格）, width, bbox, sum, ratio（同 crossFrame，按线南的格）}（不取整）
 */
export function predictCross(cand, obs, line = LINE_468) {
  const out = {};
  const n = cand.crossing.length;
  for (const part of ['south', 'north']) {
    const os = [obs[part]].flat();
    const ps = os.map((o) => predictBlock(cand[part], n, part, o, line));
    if (ps.length === 1) {
      out[part] = ps[0];
      continue;
    }
    const t = (cand[part] - os[0].est) / (os[1].est - os[0].est);
    out[part] = { x: ps[0].x + (ps[1].x - ps[0].x) * t, y: ps[0].y + (ps[1].y - ps[0].y) * t };
  }
  return { south: out.south, north: out.north, ...crossFrame(out.south, out.north, line) };
}

/**
 * 排过的几轮里线北取几组时线北比线南短、几组时长（都按线南的格比；拼好了的按拼好的宽，没拼成的按两块排出来的宽加让出的列）：
 * 返回 [线北短的里组数最多的, 线北长的里组数最少的]，哪头没有就是 −Infinity / Infinity
 */
function bracketOf(rounds, line) {
  let lo = -Infinity;
  let hi = Infinity;
  for (const r of rounds) {
    const o = { south: observeBlock(r, 'south', line), north: observeBlock(r, 'north', line) };
    if (!o.south || !o.north) continue;
    const w = (part) => r.areas?.[part]?.x ?? o[part].area / o[part].height + o[part].extra;
    const f = crossFrame({ x: w('south'), y: 1 }, { x: w('north'), y: 1 }, line);
    if (f.width > w('south')) hi = Math.min(hi, r.k);
    else lo = Math.max(lo, r.k);
  }
  return [lo, hi];
}

/**
 * 排过的几轮之后下一轮线北取几组：排过的两轮一轮线北短、一轮线北长，中间还有没排过的分法时只在中间挑（见 bracketOf）；每块按排过的几轮估（predictCross：两边都排过的按两边最近的那两轮插值，不然按最近的那轮），
 * 在没排过、块间物品不比第一轮多 crossSlack 种以上的分法里，
 * 估的两区宽比不超过 tol 的挑外框最小的，一个都没有就挑宽比最小的（一样再挑外框小的、块间物品少的）。宽比、外框都按线南的格（crossFrame）。
 * 停下来返回 { stop: 为什么 }：最后一轮拼成了、两区宽比不超过 tol；没有别的分法；估的宽比不比拼成了的那几轮最齐的小 minGain 以上。
 * 不停返回 { k, predicted }
 */
export function nextSplit(cands, rounds, { line = LINE_468, tol = CROSS_TOL, crossSlack = CROSS_ITEM_SLACK, minGain = CROSS_MIN_GAIN } = {}) {
  const last = rounds.at(-1);
  if (last.ok && last.ratio <= tol) return { stop: `两区宽比 ${last.ratio.toFixed(2)}，不超过 ${tol}` };
  const seen = { south: [], north: [] };
  for (const part of ['south', 'north']) for (const r of rounds) {
    const o = observeBlock(r, part, line);
    if (o) seen[part].push(o);
  }
  const obsFor = (part, k) => {
    let lo = null;
    let hi = null;
    for (const o of seen[part]) {
      if (o.k < k && (!lo || o.k > lo.k)) lo = o;
      if (o.k > k && (!hi || o.k < hi.k)) hi = o;
    }
    return lo && hi ? [lo, hi] : lo ?? hi;
  };
  const tried = new Set(rounds.map((r) => r.k));
  const maxCross = rounds[0].split.crossing.length + crossSlack;
  // 宽比在 tol 以内的都算一样齐，比外框
  const key = (p, c) => [Math.max(p.ratio, tol), p.bbox, c.crossing.length];
  const less = (a, b) => a[0] < b[0] || (a[0] === b[0] && (a[1] < b[1] || (a[1] === b[1] && a[2] < b[2])));
  let best = null;
  for (const c of cands) {
    if (tried.has(c.k) || c.crossing.length > maxCross) continue;
    const south = obsFor('south', c.k);
    const north = obsFor('north', c.k);
    if (!south || !north) return { stop: '还没有排出来的块，估不了' };
    const p = predictCross(c, { south, north }, line);
    const kk = key(p, c);
    if (!best || less(kk, best.key)) best = { c, p, key: kk };
  }
  // 排过的两轮一轮线北长、一轮线北短，中间还有没排过的分法：不管估得怎样，挑中间估得最齐的排（估法在两轮之间常常估偏）
  const [lo, hi] = bracketOf(rounds, line);
  let inside = null;
  if (Number.isFinite(lo) && Number.isFinite(hi) && hi - lo >= 2)
    for (const c of cands) {
      if (c.k <= lo || c.k >= hi || tried.has(c.k) || c.crossing.length > maxCross) continue;
      const p = predictCross(c, { south: obsFor('south', c.k), north: obsFor('north', c.k) }, line);
      const kk = key(p, c);
      if (!inside || less(kk, inside.key)) inside = { c, p, key: kk };
    }
  if (inside) return { k: inside.c.k, predicted: inside.p };
  if (!best) return { stop: '没有别的分法' };
  const done = Math.min(...rounds.filter((r) => r.ok).map((r) => r.ratio));
  if (best.p.ratio > done - minGain) return { stop: `估的最齐的分法（线北 ${best.c.k} 组）宽比 ${best.p.ratio.toFixed(2)}，比拼成了的 ${done.toFixed(2)} 齐不了 ${minGain}` };
  return { k: best.c.k, predicted: best.p };
}

/** 一轮拼出来的外框多扁（长边 ÷ 短边，宽按线南的格）；长边不超过 LANKY_FREE_LONG 的小图算 0（同单区的 isLanky） */
export function crossAspect(r) {
  if (!r.areas) return 0;
  const h = r.areas.south.y + r.areas.north.y;
  return Math.max(r.width, h) > LANKY_FREE_LONG ? Math.max(r.width / h, h / r.width) : 0;
}

/**
 * 挑哪一轮：拼成了的（ok）先，其中过线带供不够的排在后面、缺得少的先（lackOf），再是拼出来了但有毛病的（有 areas）；再按两区齐不齐（宽比，tol 以内的算一样齐；用户要两块一样宽），
 * 再按外框、两区面积之和（crossFrame 的，按线南的格）、先排的；一轮都没拼出来返回 -1
 */
export function pickRound(rounds, { tol = CROSS_TOL } = {}) {
  const rank = (r) => (r.ok ? lackOf(r.result) / 1000 : r.areas ? 1 : 2);
  const even = (r) => Math.max(r.ratio ?? tol, tol);
  let best = -1;
  rounds.forEach((r, i) => {
    if (rank(r) === 2) return;
    const b = rounds[best];
    if (best < 0 || rank(r) < rank(b)) best = i;
    else if (rank(r) === rank(b) && (even(r) < even(b) || (even(r) === even(b) && (r.bbox < b.bbox || (r.bbox === b.bbox && r.sum < b.sum))))) best = i;
  });
  return best;
}

/**
 * 跨线的两块排成一样宽：先照 splitByHeight 分（给了 k 时第一轮线北取前 k 组，k 不在 1 … 组数 − 1 里抛错）、排一轮；按排出来的疏密（nextSplit）估别的分法，挑估的两区最齐的再排，最多再排 rounds 轮；
 * 最后挑两区最齐、一样齐时外框最小的那轮（pickRound：排不成、口接不到西边、主干排不开的不会压过拼成了的）。
 * planOne(split, i) 排第 i 轮（从 0 起）那种分法、拼成两区，可以是 async（网页里交给 worker），返回
 * { ok（两块都可行、口都接到西边、主干排得开、两区不超过那条带的行数）, blocks: { south, north: { width, height }（planLine 排出来的块，westPorts 之前；没排出来的不给） },
 *   areas: { south, north: { x, y } }（拼好的两区；没拼出来不给）, seam（拼好那张的接缝检查，emit/check.js 的 crossSeam；可以不给）, …别的照样带回来 }。
 * 接缝有毛病（seam.ok 是 false）的那轮算没成：不会压过拼成了的，也接着换分法再排。
 * fitFirst 开着时补排传给 planOne 的第三项是数组，按顺序记每次拼接的完整输入键。没法比较的记 null。
 * 返回 { rounds: [{ k, share, crossing, split, result（planOne 的返回）, predicted（这轮排之前估的，第一轮 null）, ok, areas, width, bbox, sum, ratio（crossFrame：线北的宽折成线南的格）, chosen }],
 *   best（挑中的那轮，没有时 null）, why（为什么停） }；
 * 只有一组、分不开时返回 null
 */
export async function balanceCross(input, planOne, { line = LINE_468, band = CROSS_BAND, rounds = CROSS_BALANCE_ROUNDS, tol = CROSS_TOL, crossSlack = CROSS_ITEM_SLACK, minGain = CROSS_MIN_GAIN, k = null, shape = 0, fitFirst = false, onRepeat } = {}) {
  const { units, choices, cands, splitOf } = crossChoices(input, line);
  if (k != null && choices.some(c => c.k === k) && !cands.some(c => c.k === k)) return null;
  // 剔除丢进出口的切法后，合法切法可能全在估算面积的下限以下。
  // 取其中最接近下限的一个试排，最终仍按实际高度和接缝检查决定能否用。
  const k0 = k ?? defaultK(cands, line, band) ?? (cands.length < choices.length ? cands.at(-1)?.k : null);
  if (k0 == null) return null;
  if (!cands.some((c) => c.k === k0)) throw new Error(`balanceCross：线北取前 ${k0} 组不行，只能取 1 … ${units - 1} 组`);
  const done = [];
  let split = splitOf(k0);
  let predicted = null;
  let why = null;
  // 手里有能用的了，又反复出现各根带分得供不够（assembleCross 的 starved）：每根带分到多少看机器怎么分组，再换分法、宽度多半还是不够，不白排
  const starvedOut = () => done.some((r) => r.ok) && done.filter((r) => r.result?.cross?.starved).length >= CROSS_STARVED_ROUNDS;
  const STARVED = `已有能用的，另外${CROSS_STARVED_ROUNDS === 2 ? '两' : CROSS_STARVED_ROUNDS}轮都有带子供不够，不再换`;
  for (let i = 0; ; i++) {
    const result = await planOne(split, i);
    const areas = result?.areas?.south && result?.areas?.north ? result.areas : null;
    const f = areas ? crossFrame(areas.south, areas.north, line) : { width: Infinity, bbox: Infinity, sum: Infinity, ratio: Infinity };
    done.push({ k: split.k, share: split.share, crossing: split.crossing, split, result, predicted, ok: !!(result?.ok && areas && result.seam?.ok !== false), areas, ...f, chosen: false });
    if (starvedOut()) {
      why = STARVED;
      break;
    }
    if (i >= rounds) {
      why = rounds ? `重排了 ${rounds} 轮` : '不重排';
      break;
    }
    const nx = nextSplit(cands, done, { line, tol, crossSlack, minGain });
    if (nx.stop) {
      why = nx.stop;
      break;
    }
    split = splitOf(nx.k);
    predicted = nx.predicted;
  }
  let b = pickRound(done, { tol });
  // 两块排成一样长（用户 2026/12/10 第一优先）：换分法只能整组挪过线，常常差一大截。挑中的那轮拼成了还不够齐时，
  // 窄的那块给定宽度再排（split.shape，planOne 按它给 routeOptions.rowWidth、maxWidth），让它往东伸到和宽的那块一样长：
  // 外框的宽还是宽的那块，高少了几行。最多 shape 轮，每轮从当时挑中的那轮出发；排出来的照样进 pickRound 一起挑
  const tried = new Set();
  const failed = [];
  for (let j = 0; j < shape && b >= 0 && !starvedOut(); j++) {
    const r = done[b];
    if (!r.ok || r.ratio <= tol) break;
    const sh = shapeOf(r, line, done);
    const key = sh && JSON.stringify(sh);
    if (!sh || tried.has(key)) {
      why = `${why}；窄的那块${sh ? '这个宽度排过了' : '伸不长了'}`;
      break;
    }
    tried.add(key);
    const split = { ...r.split, shape: sh };
    const inputs = fitFirst ? [] : undefined;
    const result = await planOne(split, done.length, inputs);
    const areas = result?.areas?.south && result?.areas?.north ? result.areas : null;
    const ok = !!(result?.ok && areas && result.seam?.ok !== false);
    // 换分法时 k 不重复，只有补排可能又走过完全相同的一轮。宽度不同仍要排完才知道。
    // 所有尝试（含没挑中的）都一样且两次都失败才停。只在这一遍内比较，不带去走西边或回退。
    if (!ok && inputs?.length && !inputs.includes(null)) {
      if (failed.some(prev => prev.length === inputs.length && prev.every((key, i) => key === inputs[i]))) {
        why = `${why}；整轮拼接输入与前面没成的一轮相同`;
        onRepeat?.();
        break;
      }
      failed.push(inputs);
    }
    const f = areas ? crossFrame(areas.south, areas.north, line) : { width: Infinity, bbox: Infinity, sum: Infinity, ratio: Infinity };
    done.push({ k: split.k, share: split.share, crossing: split.crossing, split, result, predicted: null, ok, areas, ...f, chosen: false, shape: sh });
    b = pickRound(done, { tol });
    if (j === shape - 1) why = `${why}；窄的那块给定宽度重排了 ${shape} 轮`;
    else if (starvedOut()) why = `${why}；${STARVED}`;
  }
  if (b >= 0) done[b].chosen = true;
  return { rounds: done, best: b >= 0 ? done[b] : null, why, starved: starvedOut() };
}

/**
 * 拼好的一轮里窄的那块该排多宽，才能伸到和宽的那块一样长（balanceCross 的 shape）：两区的宽都按线南的格比（crossFrame），
 * 窄的那块要到的宽折回它自己的格，减去拼的时候加的列（主干、西边让出的），就是这块排的时候的宽。
 * 块的宽跟着工厂行数一档一档跳：同一种分法里这块给过宽度的几轮（history）有排窄了的、也有排宽了的，就取两次给的宽度的中间；
 * 只排窄过的按差的比例放宽，只排宽过的按比例收。行数按没给宽度那次排出来的面积 ÷ 这个宽再留一成封上（rows）。
 * 返回 { south?: { width, rows }, north?: { width, rows } }（各自的格）；
 * 窄的那块已经不比要的窄、或者夹到中间已经没有没试过的宽度，返回 null
 */
export function shapeOf(r, line = LINE_468, history = []) {
  const blocks = r.result?.blocks;
  if (!r.areas || !blocks?.south || !blocks?.north) return null;
  const sx = r.areas.south.x;
  const nx = (r.areas.north.x * line.south.cells) / line.north.cells;
  const part = sx < nx ? 'south' : 'north';
  const blk = blocks[part];
  const need = matchWidth(part, r.areas[opposite(part)].x, r.areas[part].x - blk.width, line);
  if (!(need > blk.width)) return null;
  // 同一种分法、这块给过宽度的几轮：给的宽度和排出来的宽
  // 排不成的（压得太狠，两块有一块不可行、口接不到西边……）也算排宽了：下一次在它和排窄了的之间取
  // fitFirst 在换分法那轮就可能给过宽度，别再从同一个宽度起步。
  const tries = [];
  for (const x of history) {
    const block = x.result?.blocks?.[part];
    if (x.k !== r.k || (!block && x.result?.tooShort !== part)) continue;
    const target = x.shape?.[part] ?? block?.fit;
    if (target?.width > 0) tries.push({ give: target.width, got: block?.width, ok: x.ok && !target.failed });
  }
  const under = tries.filter((t) => t.ok && t.got < need).sort((a, b) => b.give - a.give)[0];
  const over = tries.filter((t) => !t.ok || t.got > need * 1.05).sort((a, b) => a.give - b.give)[0];
  let w;
  if (under && over) w = (under.give + over.give) / 2;
  else if (under) w = (under.give * need) / under.got;
  else if (over) w = over.ok ? (over.give * need) / over.got : (blk.width + over.give) / 2;
  else w = need;
  w = Math.round(w);
  if (tries.some((t) => t.give === w) || (under && over && Math.abs(over.give - under.give) <= 1)) return null;
  // 行数也压：大线常交给主干内核排，它不看行宽，只给宽度时照样排窄；按块排出来的面积 ÷ 要的宽再留一成，封这么多行，只能往宽里排
  const base = history.find((x) => x.k === r.k && !x.shape?.[part] && x.result?.blocks?.[part])?.result.blocks[part] ?? blk;
  const rows = fitRows(part, base.width * base.height, w, line);
  return { ...(r.split.shape ?? {}), [part]: { width: w, rows } };
}
