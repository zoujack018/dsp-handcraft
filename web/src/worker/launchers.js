// 网页后台（web/src/worker.js）的一段：消耗页的阵列和重氢分馏阵列：有哪些、每种怎么出。
import { ITEMS, LAT_BANDS, freeZone } from '../../../src/gamedata.js';
import { arrayZone, tallGrid } from '../../../src/launch/latitude.js';
import { EJECTOR_IDLE_MW as EJ_IDLE_MW, EJECTOR_WORK_MW as EJ_WORK_MW, EXCHANGER_MW_PER as EXCHANGER_MW, EXCHANGER_PER_MIN, FUELS, GENS as FUEL_GENS, POLE_IDLE_MW,
  POLE_WORK_MW, RECEIVER_IDLE_MW, RECEIVER_WORK_MW, SILO_IDLE_MW, SILO_WORK_MW, SPRAY as LAUNCH_SPRAY, TURRETS as TURRET_DATA, WIND_MW } from '../../../src/launch/specs.js';
import { sprayOf } from '../line-tech.js';
import { checkCollectorRing, checkExchangerArray, checkFuelArray, checkGridArray, checkLaunchArray, checkReceiverArray, checkSolarRing, checkTurretArray, checkWindArray,
  collectorModel, collectorRing, dishArray, dishBest, ejectorArray, ejectorModel, exchangerArray, exchangerModel, fuelArray, fuelModel, gridArray, gridModel, receiverArray, receiverModel,
  ringArray, ringBest, ringFrom, siloArray, siloModel, solarModel, solarRing, turretArray, turretModel, windArray, windModel } from './lazy.js';
import { arrayLimits, bandOf, warpersOn, zoneOf } from './params.js';

// 重氢的「分馏塔阵列」：不是普通配方（分馏塔不接分拣器、带子从塔里穿过），选了它就单独生成一张分馏阵列蓝图
export const DEUTERIUM = 1121;
export const ORGANIC = 1117; // 有机晶体：有矿脉，左栏和珍奇矿一起列
export const FRAC_RECIPE = 115;
export const FRAC_CHOICE = { id: FRAC_RECIPE, name: '重氢分馏（分馏塔阵列）', line: '氢 → 重氢，分馏塔阵列，单独一张蓝图' };
// 发射阵列（消耗页）：目标是电磁轨道弹射器（垂直发射井、射线接收站）、选了这道「配方」时，每分钟产量当每分钟弹射的太阳帆（发射的小型运载火箭、
// 收的临界光子），单独出一张弹射器阵列（发射井阵列、射线接收站阵列，src/launch）。配方编号不是游戏里的，只在这里和页面上用。
// item 每分钟产量说的那种物品；feed 从外面来的原料、feedRate 每分钟要多少（弹射器、发射井就是 item 本身，射线接收站是引力透镜：
// 每台 10 分钟一个，透镜喷了增产剂光子更多、透镜不多用）；make 出阵列，count 数台数，sorters 数分拣器，
// check 独立检查；foot 每台在地上占几格（空间利用率）、half 占地往外几格（地面格子）。
// 太阳能环、能量枢纽阵列每分钟产量当要多少 MW（mw）：太阳能环按整排算；太阳能环没有原料、没有物流站（feed 为 null）
const SAIL = 1501;
const ROCKET = 1503;
export const PHOTON = 1208;
const LENS = 1209;
export const LAUNCHERS = {
  2311: { id: 2311, recipe: 9311, item: SAIL, feed: SAIL, feedRate: (rate) => rate, name: '电磁轨道弹射器', array: '弹射器阵列', line: '每分钟弹射的太阳帆，单独一张蓝图', make: ejectorArray, model: ejectorModel, count: (r) => r.ejectors, sorters: (r) => r.ejectors, check: checkLaunchArray, workMW: EJ_WORK_MW, idleMW: EJ_IDLE_MW, engine: 'ejector', foot: 25, half: 2 },
  2312: { id: 2312, recipe: 9312, item: ROCKET, feed: ROCKET, feedRate: (rate) => rate, name: '垂直发射井', array: '发射井阵列', line: '每分钟发射的小型运载火箭，单独一张蓝图', make: siloArray, model: siloModel, count: (r) => r.silos, sorters: (r) => r.silos, check: checkLaunchArray, workMW: SILO_WORK_MW, idleMW: SILO_IDLE_MW, engine: 'silo', foot: 108, half: 5 },
  2205: { id: 2205, recipe: 9314, item: 2205, feed: null, feedRate: () => 0, mw: true, name: '太阳能板', array: '太阳能环', line: '要多少 MW（一圈平均）', make: (rate, o) => {
      if (o.grid) return gridArray(2205, { grid: o.grid, zone: o.zone, lumino: o.lumino, early: o.early }); // 填了每排几块 × 几排：一块方的，不绕圈
      if (o.zone.key !== 'equator') throw new Error('太阳能环先只做了绕赤道一圈：「建设纬度」选赤道。');
      return solarRing(rate, { lumino: o.lumino, section: o.early });
    }, model: (r) => (r.use ? gridModel(r) : solarModel(r)), count: (r) => r.units ?? r.panels, sorters: () => 0, check: (str, opt) => (opt?.r?.use ? checkGridArray(str, { kind: 2205, narrow: opt.narrow }) : checkSolarRing(str, opt?.r)), workMW: 0, idleMW: 0, engine: 'solar', foot: 7.8, half: 1 },
  // 风电阵列（src/launch/wind.js）：没有原料，要多少 MW；按左栏「风能」（星球的风能利用率）算台数
  2203: { id: 2203, recipe: 9324, item: 2203, feed: null, feedRate: () => 0, mw: true, name: '风力涡轮机', array: '风电阵列', line: '要多少 MW，单独一张蓝图', make: (rate, o) => windArray(rate, { zone: o.zone, wind: o.wind, early: o.early, maxAspect: o.maxAspect, grid: o.grid }), model: windModel, count: (r) => r.units, sorters: () => 0, check: (str, opt) => checkWindArray(str, opt), workMW: 0, idleMW: 0, engine: 'wind', foot: 6.1, half: 1 },
  2209: { id: 2209, recipe: 9315, item: 2209, feed: 2207, feedRate: (rate) => (rate / EXCHANGER_MW) * EXCHANGER_PER_MIN, mw: true, name: '能量枢纽', array: '能量枢纽阵列', line: '要多少 MW（放电），单独一张蓝图', make: exchangerArray, model: exchangerModel, count: (r) => r.units, sorters: () => 0, check: checkExchangerArray, workMW: 0, idleMW: 0, engine: 'exchanger', foot: 38.5, half: 3 },
  2208: { id: 2208, recipe: 9313, item: PHOTON, feed: LENS, feedRate: (rate, speed) => rate / (120 * speed), name: '射线接收站', array: '射线接收站阵列', line: '每分钟收的临界光子，单独一张蓝图', make: receiverArray, model: receiverModel, count: (r) => r.receivers, sorters: () => 0, check: checkReceiverArray, workMW: RECEIVER_WORK_MW, idleMW: RECEIVER_IDLE_MW, engine: 'receiver', foot: 56, half: 3 },
};
/** 要几台的阵列：目标框是台数（unit），填了排法照排法 */
const countOf = (rate) => Math.max(1, Math.round(Number(rate) || 1));
// 密排阵列（src/launch/grid.js）：蓄电器（储电）、无线输电塔（给机甲充电）、矩阵研究站（贴下去压平地面出沙土，不喂料不用电）；没有带子、物流站
for (const [id, recipe, array, line, foot, half, workMW, idleMW] of [
  [2206, 9325, '蓄电器阵列', '要几台，单独一张蓝图，储电', 5.7, 1, 0, 0],
  [2202, 9326, '无线输电塔阵列', '要几台，单独一张蓝图，给机甲充电', 0.64, 0, POLE_WORK_MW, POLE_IDLE_MW],
  [2901, 9328, '研究站阵列', '要几台，单独一张蓝图，拆了重贴出沙土', 19.9, 2, 0, 0],
]) {
  LAUNCHERS[id] = {
    id, recipe, item: id, feed: null, feedRate: () => 0, unit: '台', name: ITEMS.get(id).name, array, line,
    make: (rate, o) => gridArray(id, { count: o.grid ? null : countOf(rate), grid: o.grid, zone: o.zone, maxAspect: o.maxAspect }),
    model: gridModel, count: (r) => r.units, sorters: () => 0,
    check: (str, opt) => checkGridArray(str, { kind: id, narrow: opt?.narrow }), workMW, idleMW, engine: 'grid', foot, half,
  };
}
// 轨道采集器（src/launch/collector.js）：气态巨星赤道一整圈，填几台（最多 40），不用电、没有带子
LAUNCHERS[2105] = {
  id: 2105, recipe: 9327, item: 2105, feed: null, feedRate: () => 0, unit: '台', name: '轨道采集器', array: '轨道采集器一圈', line: '要几台，气态巨星赤道一整圈',
  make: (rate) => collectorRing({ count: countOf(rate) }), model: collectorModel, count: (r) => r.units, sorters: () => 0,
  check: (str) => checkCollectorRing(str), workMW: 0, idleMW: 0, engine: 'collector', foot: 42, half: 3,
};
// 炮阵（src/launch/turret.js）：物流站出一条弹药带蛇形走，炮骑在带上自己取（游戏里分拣器放不进炮）；激光塔只吃电。
// 弹药同燃料发电阵列的燃料：每种一个配方 ID，第一个是默认，左栏那一格写「弹药」
const AMMO_RECIPES = { 3001: { 9330: 1601, 9331: 1602, 9332: 1603 }, 3003: { 9333: 1604, 9334: 1605, 9335: 1606 }, 3004: { 9336: 1607, 9337: 1608 }, 3005: { 9338: 1609, 9339: 1610, 9340: 1611 } };
for (const T of Object.values(TURRET_DATA)) {
  const ammo = AMMO_RECIPES[T.id];
  LAUNCHERS[T.id] = {
    id: T.id, recipe: ammo ? Number(Object.keys(ammo)[0]) : 9329, ...(ammo ? { fuels: ammo } : {}), item: T.id, feed: null, feedRate: () => 0, unit: '座', name: T.name, array: `${T.name}阵列`, line: '要几座，单独一张蓝图',
    make: (rate, o) => turretArray({ ...o, turret: T.id, ammo: o.fuel, count: o.grid ? null : countOf(rate), grid: o.grid }),
    model: turretModel, count: (r) => r.units, sorters: () => 0,
    check: (str, opt) => checkTurretArray(str, opt), workMW: T.workMW, idleMW: T.idleMW, engine: 'turret', foot: 4 * Math.max(...T.boxes.map((b) => b.hx * b.hy)), half: 2,
  };
}
/**
 * 燃料发电阵列（src/launch/fuel.js）：火力发电厂、微型聚变发电站、人造恒星，每种燃料一个配方 ID（计算器同一套，calc.js 的 LAUNCHES），
 * 第一个是默认；fuels：配方 ID → 燃料物品 ID。左栏「燃料」改的就是这个配方
 */
const FUEL_RECIPES = { 2204: { 9316: 1006, 9317: 1109, 9318: 1114, 9319: 1120, 9320: 1801 }, 2211: { 9321: 1802 }, 2210: { 9322: 1803, 9323: 1804 } };
/** 页面选的燃料（物品 ID）：配方 ID 对不上的用那种建筑的第一种 */
export const fuelPick = (id, p) => {
  const list = FUEL_RECIPES[id] ?? AMMO_RECIPES[id]; // 炮阵的弹药同一套
  return list?.[Number(p?.recipes?.[id])] ?? (list ? Number(Object.values(list)[0]) : null);
};
for (const [id, fuels] of Object.entries(FUEL_RECIPES).map(([k, v]) => [Number(k), v])) {
  const G = FUEL_GENS[id];
  LAUNCHERS[id] = {
    id, recipe: Number(Object.keys(fuels)[0]), fuels, item: id, feed: null, feedRate: () => 0, mw: true, name: G.name, array: `${G.name}阵列`, line: '要多少 MW（满负荷），单独一张蓝图',
    make: (rate, o) => fuelArray(rate, { ...o, gen: id }), model: fuelModel, count: (r) => r.units,
    sorters: (r) => r.sorters, check: checkFuelArray, workMW: 0, idleMW: 0, engine: 'fuel', foot: G.geo === 'star' ? 46.8 : 21.5, half: 3,
  };
}
/** 这个配方 ID 是不是开着 L 这种阵列（燃料发电阵列每种燃料一个） */
export const launchOn = (L, rid) => Number(rid) === L.recipe || (!!L.fuels && L.fuels[Number(rid)] != null);
export const LAUNCH_BY_RECIPE = new Map(Object.values(LAUNCHERS).flatMap((L) => (L.fuels ? Object.keys(L.fuels).map((rid) => [Number(rid), L]) : [[L.recipe, L]])));
/** 外部供应弹窗里的新配方卡：燃料发电阵列每种燃料一张 */
export const launchChoices = (L) => (L.fuels ? Object.entries(L.fuels).map(([rid, f]) => ({ id: Number(rid), name: `${L.array}（${FUELS[f]?.name ?? ITEMS.get(f).name}）`, line: L.line })) : [{ id: L.recipe, name: L.array, line: L.line }]);
/** 几排 × 几列最多填这么多台：最小的机器铺满赤道那条带也就两万台上下 */
const GRID_MOST = 50000;
// 整套按实际落图台数算。带速低会拆成几份相同的图，向上取整后可能比目标多供几台。
// p.ring：全球里绕着纬线一圈圈排的那种（src/launch/ring.js），一张跨好几条带，写的是哪几条带、一圈贴几张（ringKey）。
export function makeArray(L, rate, p) {
  const o = optionsFor(L, p);
  const r = layoutArray(L, rate, p, o);
  // 新版填的是确定的建筑数。要贴相同的几份时，尽量让每份整除总数，但最多为此多贴一份：
  // 质数一路除下去只剩每份 1 座（射线接收站 211 座曾要贴 211 份）。除不尽就每份一样大，总数多出几座。
  // 手填行列、整圈、全球各有自己的拆法，沿用原结果。
  if (!o.energyByCount || o.grid || o.onBand || p.ring || L.id === 2205 || r.copies === 1) return r;
  const total = Math.round(rate / r.per);
  if (L.count(r) * r.copies === total) return r;
  for (let n = L.count(r) - 1; n * (r.copies + 1) >= total; n--) {
    if (total % n) continue;
    const part = L.make(n * r.per, o);
    if (part.copies === 1 && L.count(part) === n && (!o.early || part.bp.buildings.length <= EARLY_LIMIT)) return split(part, total / n);
  }
  return r;
}

const EARLY_LIMIT = 150;
function split(r, k) {
  r.copies *= k;
  r.notes.unshift(`要贴 ${r.copies} 张`);
  return r;
}

function layoutArray(L, rate, p, o) {
  if (p.ring) {
    const at = ringFrom(p.ring), r = at && (L.id === 2208 ? dishArray : ringArray.bind(null, L.id))({ ...o, ...at, rate });
    if (!r) throw new Error(`${L.array}这样排不下，换一种供电或物流站再试。`);
    return r;
  }
  if (!o.early && !o.grid) return L.make(rate, o);
  const limit = EARLY_LIMIT;
  const band = LAT_BANDS[0], most = { rows: band.hi - band.lo, cells: band.cells }; // 自己填的排法只封这两样：一张图过不了赤道那条纬度带、绕不过一圈
  const fits = (r) => (!o.early || r.bp.buildings.length <= limit) && (!o.grid || (r.height <= most.rows && r.width <= most.cells));
  if (o.grid) {
    // 手填行列只取整除的子块，拼完仍是原来的总数。先试面积最大的，避免给大阵列先建一张用不了的图。
    const { cols, rows } = o.grid;
    if (cols * rows > GRID_MOST) throw new Error('一个星球放不下这么多，少填几排几列。');
    const make = (g) => tallGrid((zone) => L.make(rate, { ...o, grid: g, zone, maxHeight: zone.rows, maxWidth: zone.cells }), o.zone);
    const whole = o.early ? null : make(o.grid);
    if (whole && fits(whole)) return whole;
    const cap = o.early ? limit : cols * rows;
    const blocks = [];
    for (let x = 1; x <= Math.min(cols, cap); x++) if (cols % x === 0)
      for (let y = 1; y <= Math.min(rows, cap / x); y++) if (rows % y === 0) blocks.push({ cols: x, rows: y });
    blocks.sort((a, b) => b.cols * b.rows - a.cols * a.rows);
    for (const grid of blocks) {
      const r = make(grid);
      if (fits(r) && r.copies === 1) {
        const k = cols * rows / (grid.cols * grid.rows);
        return k > 1 ? split(r, k) : r;
      }
    }
  } else {
    // 风能很低时可能要几万台。能直接算台数的，先拆再排，避免列出所有排数和坐标。
    const per = L.engine === 'wind' ? WIND_MW * o.wind : L.unit ? 1 : null;
    const count = L.engine === 'wind' ? Math.ceil(rate / per - 1e-9) : L.unit && L.engine !== 'collector' ? countOf(rate) : 0;
    const r = count > limit ? null : L.make(rate, o);
    if (r && fits(r)) return r;
    const need = r?.need ?? count;
    // 每种机器的带长和电塔数不同。按实图缩短，台数不变的份数跳过。
    let k = Math.max((r?.copies ?? 0) + 1, Math.ceil(need / limit));
    while (k <= need) {
      const n = Math.ceil(need / k);
      const short = L.make(n * (per ?? r.per), o);
      if (fits(short) && short.copies === 1) return split(short, k);
      if (n <= 1) break;
      k = Math.ceil(need / (n - 1));
    }
  }
  throw new Error('请升级批量建造。');
}
function optionsFor(L, p) {
  const o = { ...launchOptions(p), fuel: L.fuels ? fuelPick(L.id, p) : null };
  // 顶栏没有批量建造档位。普通带外接按最早能用的蓝图算，建筑数包括带子和分拣器（游戏规则 64）。
  o.early = !o.station && o.belt === 1;
  return o;
}
/** 全球：bands 这几条纬度带绕着纬线排，一圈切几份最多（ring.js 的 ringBest）；这种机器、这些选项排不了的是 null */
export const makeRing = (L, p, bands) => {
  const o = optionsFor(L, p);
  return o.early || o.grid ? null : L.id === 2208 ? dishBest({ ...o, bands }) : ringBest(L.id, { ...o, bands });
};
export function launchFeed(L, r) {
  if (r.feedId) return { id: r.feedId, rate: r.feedPerMin };
  return L.feed ? { id: L.feed, rate: L.feedRate(L.count(r) * r.per, LAUNCH_SPRAY[r.spray].speed) } : null;
}
/**
 * 发射阵列照左栏和顶上的选项：喷增产剂（只看等级，只能加速）、传送带、分拣器、物流站（不接站时从带头供料）、
 * 站出货叠几层、供电、翘曲器格、宽长和长宽比上限；发射井阵列的井距跟「高纬度间距展开」（赤道 / 兼容），弹射器阵列不看
 */
export const launchOptions = (p) => {
  const grid = Number(p.grid?.cols) >= 1 && Number(p.grid?.rows) >= 1 ? { cols: Math.round(p.grid.cols), rows: Math.round(p.grid.rows) } : null;
  // 「建设纬度」选的那一档：间距按那里最窄的格，高纬度封在 50 行、800 格里。自己填了排法的照填的出，不封
  const zone = bandOf(p) ?? (grid ? freeZone : arrayZone)(zoneOf(p) ?? 'equator');
  return {
    spray: sprayOf(p).level,
    belt: Number(p.belt) || 3,
    sorter: Number(p.sorter) || 2013,
    autoSorter: !!p.autoSorter,
    station: p.station === '' ? '' : p.station === 'pls' ? 'pls' : 'ils',
    pile: Number(p.pile) || 1,
    power: p.power === 'tesla' || p.power === 'substation' ? p.power : p.power === '' ? '' : 'substation',
    warper: warpersOn(p),
    lumino: Number(p.lumino) > 0 ? Number(p.lumino) : 1, // 光能利用率（行星信息里的百分比 ÷ 100，只管太阳能环）
    wind: Number(p.wind) > 0 ? Number(p.wind) / 100 : 1, // 风能利用率（左栏填的是 %，只管风电阵列）
    grid, // 消耗页填的每排几台 × 几排
    energyByCount: !!p.energyByCount, // 火电按座数填时，最后一列可以不满
    ...arrayLimits(p),
    onBand: !!bandOf(p), // 全球里照一条纬度带排的
    zone,
    maxHeight: zone.rows,
    maxWidth: Math.min(zone.cells, Number(p.wide) || Infinity), // p.wide：全球里一条带并排贴几张，一张最宽几格
  };
};
