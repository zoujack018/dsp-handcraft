// 蓝图预览器左栏的数：一张解开的蓝图（fromStr 的 buildings）要备哪些建筑、产出和要送进来的原料、用电。
// 只看蓝图本身，不管带子、分拣器运不运得过来：产量是最终产物那几组工厂满速干活、原料管够时的（groupLoads）。
// 喷了增产剂的工厂（原料全过了喷涂机，规则同独立检查 src/emit/check.js 的 5b）按它设的增产 / 加速算。
import { ITEMS, SPRAY_LEVELS, recipe as recipeOf } from '../gamedata.js';
import { EJECTOR_WORK_MW, SILO_WORK_MW } from '../launch/specs.js';
import { BEACON_ID } from '../codec/beacon.js';
import { MONITOR_W, beaconWatts, SORTER_W, COATER_W, PILER_W, STATION_IDLE_W, stationChargeW, SPRAY_POWER, IDLE_W, SORTER_IDLE_W, COATER_IDLE_W, PILER_IDLE_W } from '../metrics/energy.js';

const STATIONS = new Set([2103, 2104]);
const isBelt = (id) => id >= 2001 && id <= 2003;
const isSorter = (id) => id >= 2011 && id <= 2014;
const PILER = 2040;
const COATER = 2313;
const SPRAYS = [1141, 1142, 1143]; // 增产剂 Mk.I~Mk.III
// 不算用电的：轨道采集器（游戏数据里的 30 MW 是它在气态巨星上采集的，不吃电网）
// 发射阵列的机器没有生产配方，物品表也没写功率。与生成器共用额定功率。
const LAUNCH_W = { 2311: EJECTOR_WORK_MW * 1e6, 2312: SILO_WORK_MW * 1e6 };
const NO_POWER = new Set([2105]);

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
  let level = 0;
  const see = (id) => (level = Math.max(level, SPRAYS.indexOf(id) + 1));
  for (const b of B) {
    if (isBelt(b.itemId)) see(b.parameters?.iconId);
    if (isSorter(b.itemId)) see(b.filterId);
    if (STATIONS.has(b.itemId)) for (const x of b.parameters?.storage ?? []) see(x.itemId);
  }
  const P = (b) => b.localOffset[0];
  const cell = (b) => `${Math.round(P(b).x)},${Math.round(P(b).y)},${Math.round(P(b).z)}`;
  const coaterAt = new Set(coaters.map(cell));
  const fromPiler = new Map(); // 集装机 → 它送出的那节带子（集装机只叠层，物品不变）
  for (const b of B) if (isBelt(b.itemId) && B[b.inputObjIdx]?.itemId === PILER) fromPiler.set(b.inputObjIdx, b);
  const prevOf = new Map(); // 带 → 上游的带
  for (const b of B) {
    if (!isBelt(b.itemId)) continue;
    const n = B[b.outputObjIdx];
    const to = n?.itemId === PILER ? fromPiler.get(n.index) : n && isBelt(n.itemId) ? n : null;
    if (to) (prevOf.get(to.index) ?? prevOf.set(to.index, []).get(to.index)).push(b);
  }
  const isFactory = (b) => !!b && b.recipeId > 0 && !isBelt(b.itemId) && !isSorter(b.itemId);
  const dumpsOn = new Set(); // 有工厂往上放料的带（工厂刚做出来的没喷过）
  for (const s of B) if (isSorter(s.itemId) && isFactory(B[s.inputObjIdx]) && isBelt(B[s.outputObjIdx]?.itemId)) dumpsOn.add(s.outputObjIdx);
  const memo = new Map();
  // 往上游找（循环加显式栈，长带子不爆栈）：同递归写法——进一节先按喷过记（环上），上游一节没喷就停、这一节没喷
  const sprayedFrom = (start) => {
    if (memo.has(start)) return memo.get(start);
    const stack = []; // [{ idx, ups, i }]
    const open = (idx) => {
      memo.set(idx, true); // 环上先按喷过算
      const b = B[idx];
      const z = P(b).z;
      let ok;
      if (Math.abs(z - Math.round(z)) < 0.05 && coaterAt.has(cell(b))) ok = true; // 骑着喷涂机的那一节
      else if (dumpsOn.has(idx)) ok = false;
      else if (STATIONS.has(B[b.inputObjIdx]?.itemId)) ok = false; // 从物流站出来的没喷
      else {
        const ups = prevOf.get(idx);
        if (ups) return void stack.push({ idx, ups, i: 0 }); // 要看上游的，压栈
        ok = false; // 带头进来的没喷
      }
      memo.set(idx, ok);
      return ok;
    };
    let ret = open(start);
    while (stack.length) {
      const f = stack[stack.length - 1];
      if (ret === false || f.i >= f.ups.length) {
        stack.pop();
        ret = ret !== false;
        memo.set(f.idx, ret);
        continue;
      }
      const u = f.ups[f.i++].index;
      ret = memo.has(u) ? memo.get(u) : open(u);
    }
    return memo.get(start);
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
  return { level: level || 3, guessed: !level, sprayed };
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
function solveLoads(groups, imported) {
  const used = new Set(groups.flatMap((g) => g.inputs.map((x) => x.id)));
  const final = groups.map((g) => g.outputs.every((o) => !used.has(o.id)));
  if (!final.some(Boolean)) return { loads: groups.map(() => 1), tight: -1 };
  const cap = new Map(); // 每样东西图里满速一共做多少
  for (const g of groups) for (const o of g.outputs) cap.set(o.id, (cap.get(o.id) ?? 0) + o.rate);
  // need[i]：最终产物满速时这组要跑几成（可以超过 1）；own[i] 同上但不算站会补的东西（超过 1 才压整条线）
  let need = groups.map((g, i) => (final[i] ? 1 : 0));
  let own = need;
  for (let k = 0; k < 1000; k++) {
    const want = new Map();
    groups.forEach((g, i) => {
      for (const c of g.inputs) want.set(c.id, (want.get(c.id) ?? 0) + c.rate * need[i]);
    });
    const ratio = (o) => (want.get(o.id) ?? 0) / cap.get(o.id);
    const next = groups.map((g, i) => (final[i] ? 1 : Math.max(0, ...g.outputs.map(ratio))));
    own = groups.map((g, i) => (final[i] ? 1 : Math.max(0, ...g.outputs.filter((o) => !imported.has(o.id)).map(ratio))));
    const moved = Math.max(...next.map((v, i) => Math.abs(v - need[i])));
    need = next;
    if (moved < 1e-12) break;
  }
  const peak = Math.max(1, ...own);
  return { loads: need.map((v) => Math.min(1, v / peak)), tight: peak > 1 + 1e-9 ? own.indexOf(peak) : -1 };
}

/**
 * 整张图每分钟净产出多少、要从外面送进来多少（按 groupLoads 每组实际跑几成算）：做出来的减用掉的，多出来的里图里没人用的是产出（outputs），
 * 有人用、只是做多了的（副产物、台数凑整多的）另列（extra）；不够的是原料（图里没人做的，和站补进来的）。差不到 0.01 个的当正好用完。
 * { outputs, extra, inputs: [{ id, name, rate }], tight }，各按每分钟从多到少；tight 是卡住整条线的那组（groups 里的一项，没卡住是 null）
 */
export function netFlow(groups, imported = new Set()) {
  const { loads, tight } = solveLoads(groups, imported);
  const net = new Map();
  const add = (x, k) => {
    const e = net.get(x.id) ?? { id: x.id, name: x.name, rate: 0 };
    e.rate += k * x.rate;
    net.set(x.id, e);
  };
  groups.forEach((g, i) => {
    for (const x of g.outputs) add(x, loads[i]);
    for (const x of g.inputs) add(x, -loads[i]);
  });
  const all = [...net.values()];
  const used = new Set(groups.flatMap((g) => g.inputs.map((x) => x.id)));
  const more = all.filter((x) => x.rate > 0.01).sort((a, b) => b.rate - a.rate);
  return {
    outputs: more.filter((x) => !used.has(x.id)),
    extra: more.filter((x) => used.has(x.id)),
    inputs: all.filter((x) => x.rate < -0.01).map((x) => ({ ...x, rate: -x.rate })).sort((a, b) => b.rate - a.rate),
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

/**
 * 用电（瓦）：工厂、采矿机这些按游戏数据的工作功率（喷了增产剂的多耗 30% / 70% / 150%），分拣器、喷涂机、自动集装机、物流站待机按
 * src/metrics/energy.js（BWIKI），都按一直在干活算；物流站充电按蓝图里每座站的设置单列。
 * { work, byType: [{ id, name, n, watts, idle（待机功耗，同引擎 powerDemand 的算法） }]（从多到少）, stations, stationCharge }
 */
export function powerUse(buildings, spray = sprayInfo(buildings)) {
  const by = new Map();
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

/** 左栏要的全部：建筑清单、增产剂、配方分组、产出和原料、用电 */
export function summarize(buildings) {
  const spray = sprayInfo(buildings);
  const groups = recipeGroups(buildings, spray);
  return { list: buildingList(buildings), spray, groups, flow: netFlow(groups, stationImports(buildings)), power: powerUse(buildings, spray) };
}
