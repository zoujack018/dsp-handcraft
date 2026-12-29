// 蓝图预览器左栏的数：一张解开的蓝图（fromStr 的 buildings）要备哪些建筑、产出和要送进来的原料、用电。
// 只看蓝图本身，不管带子、分拣器运不运得过来：产量是最终产物那几组工厂满速干活、原料管够时的（groupLoads）。
// 喷了增产剂的工厂（原料全过了喷涂机，规则同独立检查 src/emit/check.js 的 5b）按它设的增产 / 加速算。
import { ITEMS, SPRAY_LEVELS, recipe as recipeOf } from '../gamedata.js';
import { isRestack } from '../rules/restack.js';
import { EJECTOR_WORK_MW, SILO_WORK_MW, EXCHANGER_PER_MIN, GENS, perUnit, SPRAY } from '../launch/specs.js';
import { BEACON_ID } from '../codec/beacon.js';
import { fracWatts, MONITOR_W, beaconWatts, SORTER_W, COATER_W, PILER_W, STATION_IDLE_W, stationChargeW, SPRAY_POWER, IDLE_W, SORTER_IDLE_W, COATER_IDLE_W, PILER_IDLE_W } from '../metrics/energy.js';

const STATIONS = new Set([2103, 2104]);
const isBelt = (id) => id >= 2001 && id <= 2003;
const isSorter = (id) => id >= 2011 && id <= 2014;
const PILER = 2040;
const COATER = 2313;
const cell = (b) => {
  const { x, y, z } = b.localOffset[0];
  return `${Math.round(x)},${Math.round(y)},${Math.round(z)}`;
};
const areaCell = (b) => `${b.areaIndex ?? 0}:${cell(b)}`;
const SPRAYS = [1141, 1142, 1143]; // 增产剂 Mk.I~Mk.III
// 不算用电的：轨道采集器（游戏数据里的 30 MW 是它在气态巨星上采集的，不吃电网）
// 发射阵列的机器没有生产配方，物品表也没写功率。与生成器共用额定功率。
const LAUNCH_W = { 2311: EJECTOR_WORK_MW * 1e6, 2312: SILO_WORK_MW * 1e6 };
const NO_POWER = new Set([2105]);

/** 带头接物流站时，出货口绑定的货格比图标可靠。 */
export function stationFeed(B, b) {
  const st = B[b.inputObjIdx];
  if (!STATIONS.has(st?.itemId)) return;
  const slot = st.parameters?.slots?.[b.inputFromSlot];
  if (slot?.dir === 1) return st.parameters.storage?.[slot.storageIdx - 1]?.itemId;
}

/** 要备的建筑：[{ id, name, n }]，按数量从多到少（一样多按物品编号） */
export function buildingList(buildings) {
  const n = new Map();
  for (const b of buildings) n.set(b.itemId, (n.get(b.itemId) ?? 0) + 1);
  return [...n].map(([id, count]) => ({ id, name: ITEMS.get(id)?.name ?? (id === BEACON_ID ? '全息信标' : `未知建筑 ${id}`), n: count })).sort((a, b) => b.n - a.n || a.id - b.id);
}

/**
 * 喷增产剂：蓝图里有喷涂机才看。level 是图里能看出的增产剂等级（带子的标签、分拣器筛的、物流站存的，取最高的；看不出时按 Mk.III，guessed 为 true）；
 * sprayed 是原料全过了喷涂机的工厂（建筑编号）。没有喷涂机返回 null
 */
export function sprayInfo(buildings) {
  const B = buildings;
  const coaters = B.filter((b) => b.itemId === COATER);
  if (!coaters.length) return null;
  const kinds = new Set();
  const see = (id) => { if (SPRAYS.includes(id)) kinds.add(id); };
  for (const b of B) {
    if (isBelt(b.itemId) && b.parameters?.iconId) see(stationFeed(B, b) || b.parameters.iconId);
    if (isSorter(b.itemId)) see(b.filterId);
    if (STATIONS.has(b.itemId)) for (const x of b.parameters?.storage ?? []) see(x.itemId);
  }
  const P = (b) => b.localOffset[0];
  const level = Math.max(0, ...[...kinds].map((id) => id - 1140));
  const coaterAt = new Set(coaters.map(cell));
  const columns = new Set(coaters.map((b) => Math.round(P(b).x)));
  const fromPiler = new Map(); // 集装机 → 它送出的那节带子（集装机只叠层，物品不变）
  for (const b of B) if (isBelt(b.itemId) && B[b.inputObjIdx]?.itemId === PILER) fromPiler.set(b.inputObjIdx, b);
  const prevOf = []; // 带 → 上游的带
  for (const b of B) {
    if (!isBelt(b.itemId)) continue;
    const n = B[b.outputObjIdx];
    const to = n?.itemId === PILER ? fromPiler.get(n.index) : n && isBelt(n.itemId) ? n : null;
    if (to) (prevOf[to.index] ??= []).push(b);
  }
  const isFactory = (b) => !!b && b.recipeId > 0 && !isBelt(b.itemId) && !isSorter(b.itemId);
  const dumpsOn = new Set(); // 有工厂往上放料的带（工厂刚做出来的没喷过）
  for (const s of B) if (isSorter(s.itemId) && isFactory(B[s.inputObjIdx]) && isBelt(B[s.outputObjIdx]?.itemId)) dumpsOn.add(s.outputObjIdx);
  const memo = [];
  // 往上游找（循环加显式栈，长带子不爆栈）：同递归写法——进一节先按喷过记（环上），上游一节没喷就停、这一节没喷
  const sprayedFrom = (start) => {
    if (memo[start] != null) return memo[start];
    const stack = []; // [{ idx, ups, i }]
    const open = (idx) => {
      const b = B[idx];
      if (!b) return false;
      memo[idx] = true; // 环上先按喷过算
      const z = P(b).z;
      let ok;
      if (Math.abs(z - Math.round(z)) < 0.05 && columns.has(Math.round(P(b).x)) && coaterAt.has(cell(b))) ok = true; // 骑着喷涂机的那一节
      else if (dumpsOn.has(idx)) ok = false;
      else if (STATIONS.has(B[b.inputObjIdx]?.itemId)) ok = false; // 从物流站出来的没喷
      else {
        const ups = prevOf[idx];
        if (ups) return void stack.push({ idx, ups, i: 0 }); // 要看上游的，压栈
        ok = false; // 带头进来的没喷
      }
      memo[idx] = ok;
      return ok;
    };
    let ret = open(start);
    while (stack.length) {
      const f = stack[stack.length - 1];
      if (ret === false || f.i >= f.ups.length) {
        stack.pop();
        ret = ret !== false;
        memo[f.idx] = ret;
        continue;
      }
      const u = f.ups[f.i++].index;
      ret = memo[u] ?? open(u);
    }
    return memo[start];
  };
  const fed = new Map(); // 工厂 → [喷过的取料分拣器数, 没喷过的]
  for (const s of B) {
    if (!isSorter(s.itemId)) continue;
    const src = B[s.inputObjIdx];
    const dst = B[s.outputObjIdx];
    if (!src || !isBelt(src.itemId) || (!isFactory(dst) && !(dst?.itemId in LAUNCH_W))) continue;
    const t = fed.get(dst.index) ?? [0, 0];
    t[sprayedFrom(src.index) ? 0 : 1]++;
    fed.set(dst.index, t);
  }
  const sprayed = new Set([...fed].filter(([, [yes, no]]) => yes && !no).map(([i]) => i));
  // 叠起来的研究站：原料从下面那台传上来（不接分拣器），喷没喷跟最底下那台
  const isLab = (b) => b?.itemId === 2901 || b?.itemId === 2902;
  for (const b of B) {
    if (!isLab(b)) continue;
    let base = b;
    for (let k = 0; k < 64 && isLab(B[base.inputObjIdx]); k++) base = B[base.inputObjIdx];
    if (base !== b && sprayed.has(base.index)) sprayed.add(b.index);
  }
  return { level: level || 3, guessed: !level, sprayed, kinds, partial: [...fed.values()].some(([yes, no]) => yes && no) };
}

/** 这座工厂喷了增产剂时按哪种算：'extra' 增产、'speed' 加速、null 配方不吃增产剂（建筑参数 acceleratorMode：0 增产、1 加速；配方不支持那种就用另一种，同游戏） */
function sprayMode(b, r) {
  const canExtra = !!(r.proliferator & 2);
  const canSpeed = !!(r.proliferator & 1);
  const wantSpeed = b.parameters?.acceleratorMode === 1;
  if (wantSpeed) return canSpeed ? 'speed' : canExtra ? 'extra' : null;
  return canExtra ? 'extra' : canSpeed ? 'speed' : null;
}

/**
 * 按配方分组（同一种工厂做同一个配方、喷不喷一样的算一组）：[{ recipeId, name, factoryId, factory, n, time, speed, spray, inputs, outputs }]，
 * spray 是 'extra' / 'speed' / null，inputs / outputs 每样 { id, name, count 每次几个, rate 这组满速每分钟 }。蓝图里的配方这边没有的（模组）跳过
 */
export function recipeGroups(buildings, spray = sprayInfo(buildings)) {
  const groups = new Map();
  for (const b of buildings) {
    if (!(b.recipeId > 0)) continue;
    let r;
    try {
      r = recipeOf(b.recipeId);
    } catch {
      continue;
    }
    const mode = spray?.sprayed.has(b.index) ? sprayMode(b, r) : null;
    const k = `${b.recipeId}:${b.itemId}:${mode}`;
    const g = groups.get(k);
    if (g) g.n++;
    else groups.set(k, { r, factoryId: b.itemId, mode, n: 1 });
  }
  const eff = spray ? SPRAY_LEVELS[spray.level] : null;
  return [...groups.values()]
    .map(({ r, factoryId, mode, n }) => {
      const speed = (ITEMS.get(factoryId)?.speed ?? 1) * (mode === 'speed' ? 1 + eff.speed : 1);
      const perMin = (n * 60 * speed) / r.time; // 这组满速每分钟做几次
      const side = (list, k = 1) => list.map((x) => ({ id: x.id, name: ITEMS.get(x.id)?.name ?? String(x.id), count: x.count * k, rate: x.count * k * perMin }));
      return { recipeId: r.id, name: r.name, factoryId, factory: ITEMS.get(factoryId)?.name ?? String(factoryId), n, time: r.time, speed, spray: mode, inputs: side(r.inputs), outputs: side(r.outputs, mode === 'extra' ? 1 + eff.extra : 1) };
    })
    .sort((a, b) => b.n - a.n || a.recipeId - b.recipeId);
}

/**
 * 每组实际跑几成（0~1）：从最终产物往回推。最终产物（这组做的东西图里没人用）满速做，别的组按下游要多少做多少
 * （同一样东西几组做的按同一个比例分；一组做几样的按要得最多的那样）；有哪组满速也供不上，整条线按同一个比例降下来。
 * imported：物流站设成需求的物品（从外面送进来），图里做的不够时由站补上，不往下压整条线。
 * 台数凑整多出来的那几组不到 1；配平的图最终产物那几组是 1。图里没有最终产物（全是互相用的）时每组按满速算
 */
export const groupLoads = (groups, imported = new Set()) => solveLoads(groups, imported).loads;
/** groupLoads 的算法；另给 tight：整条线被它压下来的那组（满速也供不上的、差得最多的那组的下标），没压就是 -1 */
function solveLoads(groups, imported, exported = new Set()) {
  const used = new Set(groups.flatMap((g) => g.inputs.map((x) => x.id)));
  // 单产物工序有外送支路时也按满速起算。副产物出站不代表整组都该开满。
  const final = groups.map((g) => g.outputs.every((o) => !used.has(o.id)));
  const ship = groups.map((g, i) => !final[i] && g.outputs.length === 1 && exported.has(g.outputs[0].id) ? 1 : 0);
  if (!final.some(Boolean)) return { loads: groups.map(() => 1), tight: -1 };
  const cap = new Map(); // 每样东西图里满速一共做多少
  for (const g of groups) for (const o of g.outputs) cap.set(o.id, (cap.get(o.id) ?? 0) + o.rate);
  // need[i]：最终产物满速时这组要跑几成（可以超过 1）；own[i] 同上但不算站会补的东西（超过 1 才压整条线）
  let need = groups.map((g, i) => (final[i] ? 1 : ship[i]));
  let own = need;
  for (let k = 0; k < 1000; k++) {
    const want = new Map();
    groups.forEach((g, i) => {
      for (const c of g.inputs) want.set(c.id, (want.get(c.id) ?? 0) + c.rate * need[i]);
    });
    const ratio = (o) => (want.get(o.id) ?? 0) / cap.get(o.id);
    const next = groups.map((g, i) => (final[i] ? 1 : Math.max(ship[i], ...g.outputs.map(ratio))));
    own = groups.map((g, i) => (final[i] ? 1 : Math.max(ship[i], ...g.outputs.filter((o) => !imported.has(o.id)).map(ratio))));
    const moved = Math.max(...next.map((v, i) => Math.abs(v - need[i])));
    need = next;
    if (moved < 1e-12) break;
  }
  const peak = Math.max(1, ...own);
  // 供应站也会收凑整的余料。上游已经满负荷时，不为外送挤掉原本就供不够的成品。
  if (peak > 1 && ship.some(Boolean)) {
    const base = solveLoads(groups, imported);
    if (base.tight >= 0 && final.some((v, i) => v && base.loads[i] > 1 / peak + 1e-9)) return base;
  }
  return { loads: need.map((v) => Math.min(1, v / peak)), tight: peak > 1 + 1e-9 ? own.indexOf(peak) : -1 };
}

/**
 * 整张图每分钟净产出多少、要从外面送进来多少（按 groupLoads 每组实际跑几成算）：做出来的减用掉的，余下的里送给供应站或图里没人用的是产出（outputs），
 * 有人用、不外送的（副产物、台数凑整多的）另列（extra）；不够的是原料（图里没人做的，和站补进来的）。差不到 0.01 个的当正好用完。
 * { outputs, extra, inputs: [{ id, name, rate }], tight }，各按每分钟从多到少；tight 是卡住整条线的那组（groups 里的一项，没卡住是 null）
 */
export function netFlow(groups, imported = new Set(), exported = new Set(), spray = null) {
  const { loads, tight } = solveLoads(groups, imported, exported);
  const net = new Map();
  const add = (x, k) => {
    const e = net.get(x.id) ?? { id: x.id, name: x.name, rate: 0 };
    e.rate += k * x.rate;
    net.set(x.id, e);
  };
  let count = 0;
  groups.forEach((g, i) => {
    for (const x of g.outputs) add(x, loads[i]);
    for (const x of g.inputs) {
      add(x, -loads[i]);
      if (g.spray) count += x.rate * loads[i];
    }
  });
  // 普通增产剂每瓶喷 12 / 24 / 60 件。自制、混级或只喷一部分时无法从配方反推。
  const unknown = [];
  if (spray) {
    const tier = SPRAY_LEVELS[spray.level];
    if (count && !spray.partial && spray.kinds.size === 1 && spray.kinds.has(tier.item) && !net.has(tier.item)) {
      add({ id: tier.item, name: tier.name, rate: count / tier.sprays }, -1);
    } else {
      for (const id of spray.kinds) if (!net.has(id) || (spray.external && net.get(id).rate >= 0)) unknown.push({ id, name: ITEMS.get(id).name });
      if (spray.guessed) unknown.push({ id: 0, name: '增产剂' });
    }
  }
  const all = [...net.values()];
  const used = new Set(groups.flatMap((g) => g.inputs.map((x) => x.id)).filter((id) => !exported.has(id)));
  const more = all.filter((x) => x.rate > 0.01).sort((a, b) => b.rate - a.rate);
  return {
    outputs: more.filter((x) => !used.has(x.id)),
    extra: more.filter((x) => used.has(x.id)),
    inputs: all.filter((x) => x.rate < -0.01 || (x.rate < 0 && SPRAYS.includes(x.id))).map((x) => ({ ...x, rate: -x.rate })).sort((a, b) => b.rate - a.rate).concat(unknown),
    tight: tight >= 0 ? groups[tight] : null,
  };
}

/** 物流站设成需求（本地或星际）的物品：从外面送进来的 */
export function stationImports(buildings) {
  const out = new Set();
  for (const b of buildings) {
    if (!STATIONS.has(b.itemId)) continue;
    for (const x of b.parameters?.storage ?? []) if (x.itemId > 0 && (x.localRole === 2 || x.remoteRole === 2)) out.add(x.itemId);
  }
  return out;
}

// 从分馏塔沿氢带分回路，跳过 0 号重氢出口。每节只走一次，断链和环都能停。
function fractionPower(B, spray) {
  const links = new Map(), stacked = new Set(), watts = new Map();
  const link = (i, j) => (links.get(i) ?? links.set(i, []).get(i)).push(j);
  const coats = new Set(spray?.kinds?.size === 1 && spray.kinds.has(1140 + spray.level) ? B.filter((b) => b.itemId === COATER).map(areaCell) : []);
  for (const b of B) {
    if (b.itemId === 2014 && isRestack(b, B)) stacked.add(b.inputObjIdx);
    if (!isBelt(b.itemId)) continue;
    for (const i of [b.inputObjIdx, b.outputObjIdx]) {
      const id = B[i]?.itemId;
      if (id === 2314 && i === b.inputObjIdx && b.inputFromSlot === 0) continue;
      if (id !== 2314 && id !== PILER && id !== 2020 && !isBelt(id)) continue;
      link(i, b.index);
      link(b.index, i);
    }
  }
  const seen = new Set();
  for (const t of B) {
    if (t.itemId !== 2314 || seen.has(t.index)) continue;
    const todo = [t.index], towers = [];
    let pile = 1, level = 0;
    while (todo.length) {
      const i = todo.pop(), b = B[i];
      if (!b || seen.has(i)) continue;
      seen.add(i);
      if (b.itemId === 2314) towers.push(i);
      if (b.itemId === PILER || stacked.has(i)) pile = 4;
      if (isBelt(b.itemId)) {
        const st = B[b.inputObjIdx];
        const n = st?.parameters?.pilerCount;
        if (STATIONS.has(st?.itemId) && n > pile && n <= 4) pile = n;
        if (coats.size && coats.has(areaCell(b))) level = spray.level;
      }
      for (const j of links.get(i) ?? []) todo.push(j);
    }
    for (const i of towers) watts.set(i, fracWatts(pile) * (1 + SPRAY_POWER[level]));
  }
  return watts;
}

/**
 * 用电（瓦）：工厂、采矿机这些按游戏数据的工作功率（喷了增产剂的多耗 30% / 70% / 150%），分拣器、喷涂机、自动集装机、物流站待机按
 * src/metrics/energy.js（BWIKI），都按一直在干活算；物流站充电按蓝图里每座站的设置单列。
 * { work, byType: [{ id, name, n, watts, idle（待机功耗，同引擎 powerDemand 的算法） }]（从多到少）, stations, stationCharge }
 */
export function powerUse(buildings, spray = sprayInfo(buildings)) {
  const by = new Map();
  let fractions;
  let stations = 0;
  let stationCharge = 0;
  for (const b of buildings) {
    const id = b.itemId;
    let w = 0, idle = IDLE_W[id] ?? 0;
    if (STATIONS.has(id)) {
      stations++;
      stationCharge += stationChargeW(id, b.parameters);
      w = idle = STATION_IDLE_W;
    } else if (id in SORTER_W) { w = SORTER_W[id]; idle = SORTER_IDLE_W[id]; }
    else if (id === 2314) w = (fractions ??= fractionPower(buildings, spray)).get(b.index) ?? fracWatts(1);
    else if (id === COATER) { w = COATER_W; idle = COATER_IDLE_W; }
    else if (id === PILER) { w = PILER_W; idle = PILER_IDLE_W; }
    else if (id === 2030) w = MONITOR_W;
    else if (id === BEACON_ID) w = beaconWatts(b);
    else if (!NO_POWER.has(id)) w = (LAUNCH_W[id] ?? ITEMS.get(id)?.power ?? 0) * (spray?.sprayed.has(b.index) ? 1 + SPRAY_POWER[spray.level] : 1);
    if (!w) continue;
    const e = by.get(id) ?? { id, name: ITEMS.get(id)?.name ?? (id === BEACON_ID ? '全息信标' : String(id)), n: 0, watts: 0, idle: 0 };
    e.n++;
    e.watts += w;
    e.idle += idle;
    by.set(id, e);
  }
  const byType = [...by.values()].sort((a, b) => b.watts - a.watts || a.id - b.id);
  return { work: byType.reduce((s, e) => s + e.watts, 0), byType, stations, stationCharge };
}

// 没配方的阵列：先列站里要的、带头标的。只给单一进料、喷法明确的整组算满速用量。
function arrayInputs(B, imported, spray, flow) {
  const heads = [], fed = new Set();
  for (const b of B) if (isBelt(b.itemId)) fed.add(b.outputObjIdx);
  for (const b of B) {
    if (!isBelt(b.itemId) || fed.has(b.index)) continue;
    const id = stationFeed(B, b) || (b.inputObjIdx < 0 && b.parameters?.iconId);
    if (!id || SPRAYS.includes(id)) continue;
    imported.add(id);
    heads.push(b);
  }
  const ids = [...imported].filter((id) => id !== 1210 && !spray?.kinds.has(id));
  const raw = ids.map((id) => ({ id, name: ITEMS.get(id)?.name }));
  flow.inputs.unshift(...raw);
  if (raw.length !== 1) return;
  const x = raw[0], id = x.id;
  const devices = B.filter((b) => GENS[b.itemId] || [2208, 2209, 2311, 2312, 2314].includes(b.itemId));
  const type = devices[0]?.itemId;
  if (!type || devices.some((b) => b.itemId !== type)) return;
  if (type === 2314 && id === 1120) x.to = ITEMS.get(type).name;
  if (heads.length !== 1 || type === 2314) return;
  let level = 0;
  if (spray) {
    if (spray.kinds.size !== 1 || !spray.kinds.has(1140 + spray.level)) return;
    const coaters = B.filter((b) => b.itemId === COATER);
    if (coaters.length !== 1) return;
    const at = areaCell(coaters[0]);
    const seen = new Set();
    for (let b = heads[0]; isBelt(b?.itemId) && !seen.has(b.index); b = B[b.outputObjIdx]) {
      seen.add(b.index);
      if (areaCell(b) === at) level = spray.level;
    }
    if (!level) return;
  }
  const speed = SPRAY[level].speed, n = devices.length;
  if (GENS[type]?.fuels.includes(id)) x.rate = n * perUnit(type, id, level).fuelPerMin;
  if (type === 2311 && id === 1501) x.rate = n * 20 * speed;
  if (type === 2312 && id === 1503) x.rate = n * 5 * speed;
  if (type === 2209 && id === 2207 && devices.every((b) => b.parameters?.mode === -1)) {
    x.rate = n * EXCHANGER_PER_MIN * speed;
    flow.outputs.push({ id: 2206, name: ITEMS.get(2206).name, rate: x.rate });
  }
  if (type === 2208 && id === 1209 && devices.every((b) => b.parameters?.productId === 1208)) {
    x.rate = n * 0.1;
    flow.outputs.push({ id: 1208, name: ITEMS.get(1208).name, rate: n * 12 * speed });
  }
  if (x.rate) x.to = ITEMS.get(type).name;
  if (x.rate && level) {
    const tier = SPRAY_LEVELS[level];
    const pro = flow.inputs.find((r) => r.id === tier.item);
    if (pro) pro.rate = x.rate / tier.sprays;
  }
}

/** 左栏要的全部：建筑清单、增产剂、配方分组、产出和原料、用电 */
export function summarize(buildings, model) {
  const spray = sprayInfo(buildings);
  const groups = recipeGroups(buildings, spray);
  const imported = stationImports(buildings), exported = new Set();
  // 供应格也可能只用于中转，得有这种货的带子进站。
  for (const b of buildings) {
    if (!isBelt(b.itemId) || b.outputObjIdx < 0) continue;
    const st = buildings[b.outputObjIdx];
    if (!STATIONS.has(st?.itemId)) continue;
    const id = b.parameters?.iconId || model?.beltItem.get(b.index);
    if (id && !imported.has(id) && st.parameters?.storage?.some((x) => x.itemId === id && (x.localRole === 1 || x.remoteRole === 1))) exported.add(id);
  }
  // 图里也在做增产剂时，成品和中间品的标签不能当作喷涂机的进料。
  if (spray?.kinds.size > 1) {
    const feeds = [...spray.kinds].filter((id) => imported.has(id) || (!exported.has(id) && model?.ports.some((p) => p.input && p.item === id)));
    if (feeds.length) {
      spray.kinds = new Set(feeds);
      spray.external = true;
    }
  }
  const flow = netFlow(groups, imported, exported, spray);
  if (!groups.length && (imported.size || buildings.some((b) => isBelt(b.itemId)))) arrayInputs(buildings, imported, spray, flow);
  return { list: buildingList(buildings), spray, groups, flow, power: powerUse(buildings, spray) };
}
