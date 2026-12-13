// 换设备等级（蓝图预览器）：蓝图里某一类设备整类换成另一档，另外能改物流站出货叠几层、每座站的存储格和整站设置、喷的增产剂等级和增产 / 加速。
// 只改要改的那几个字节（物品编号和模型号、参数里那一个数、分拣器筛的物品），位置、朝向、连线、配方、别的参数、
// 蓝图头（名字、说明、作者）都原样不动，所以玩家从游戏里复制的蓝图换完照样是那张图。
// 同一类各档碰撞体、分拣器口位一样，每个配方各档都能做（src/gamedata.js 的 FACTORY_GEOMETRY、data/Vanilla.json 的 Factories 核过，
// test/bp-viewer.test.js 查）。化工厂和量子化工厂、两种研究站、两种物流站的建造碰撞体照游戏数据也一样（docs/game-rules.md 第 35 条，
// 物流站的站口位置也一样，推断，没实测换着贴）。供电设施（电力感应塔、卫星配电站）大小、覆盖范围都不一样，换不了。
import { fromStr, withData } from '../vendor/codec/parser.js';
import { STATION_GAP } from '../gamedata.js';
import { stationSettings } from '../rules/station.js';

/** 能换等级的几类：从低到高各档的物品编号 */
export const TIERS = {
  station: [2103, 2104], // 行星内、星际物流运输站
  belt: [2001, 2002, 2003], // 传送带、高速、极速
  sorter: [2011, 2012, 2013, 2014], // 分拣器、高速、极速、集装
  smelter: [2302, 2315, 2319], // 电弧熔炉、位面熔炉、负熵熔炉
  assembler: [2303, 2304, 2305, 2318], // 制造台 Mk.I、Mk.II、Mk.III、重组式制造台
  chemical: [2309, 2317], // 化工厂、量子化工厂
  lab: [2901, 2902], // 矩阵研究站、自演化研究站
};
/** 模型号（data/Buildings.json、游戏 0.10.35 的 ModelProto；集装分拣器、研究站、物流站照 out/colliders 的游戏数据） */
export const MODEL = {
  2103: 49, 2104: 50,
  2001: 35, 2002: 36, 2003: 37,
  2011: 41, 2012: 42, 2013: 43, 2014: 483,
  2302: 62, 2315: 194, 2319: 457,
  2303: 65, 2304: 66, 2305: 67, 2318: 456,
  2309: 64, 2317: 376,
  2901: 70, 2902: 455,
};
const FAMILY = new Map(Object.entries(TIERS).flatMap(([k, ids]) => ids.map((id) => [id, k])));
/** 这个物品编号属于哪一类，不能换等级的是 null */
export const tierFamily = (itemId) => FAMILY.get(itemId) ?? null;

const STATIONS = new Set(TIERS.station);
const SPRAYS = [1141, 1142, 1143]; // 增产剂 Mk.I~Mk.III
const isBelt = (id) => id >= 2001 && id <= 2003;
const isSorter = (id) => id >= 2011 && id <= 2014;
// 要选配方的工厂（参数里第 0 个数是增产 0 / 加速 1）；研究站是第 1 个（同 src/vendor/codec/params.js 的 assembler、lab）
const ACCEL_AT = new Map([2303, 2304, 2305, 2318, 2302, 2315, 2319, 2308, 2309, 2317, 2310].map((id) => [id, 0]).concat([[2901, 1], [2902, 1]]));
// 物流站参数：物品格从第 0 个数起每格 6 个（物品编号在第 0 个），充能功率第 320 个，出货叠几层第 328 个（params.js 的 stationParams）
const ST_POWER = 320;
const ST_PILE = 328;
// 整站设置在第几个数、怎么写成数（同 params.js 的 stationParams）
const ST_SET = {
  workEnergyPerTick: [ST_POWER, (mw) => Math.round((mw * 50000) / 3)],
  tripRangeOfDrones: [321, (deg) => Math.round(Math.sin(((90 - deg) * Math.PI) / 180) * 100000000)],
  tripRangeOfShips: [322, (ly) => Math.round(ly * 24000)],
  includeOrbitCollector: [323, (on) => (on ? 1 : -1)],
  warpEnableDistance: [324, (au) => Math.round(au * 40000)],
  warperNecessary: [325, (on) => (on ? 1 : -1)],
  deliveryAmountOfDrones: [326, Number],
  deliveryAmountOfShips: [327, Number],
};
// 充能功率能调到多少（游戏里的原始数，MW × 50000 / 3）：行星内 6~60 MW、星际 30~300 MW（游戏预制体，reference-dsp-station-data）
const POWER_RAW = { 2103: [100000, 1000000], 2104: [500000, 5000000] };

/** 蓝图里各类设备每档几座：{ smelter: { 2302: 21 }, belt: { 2002: 1245 } … }（没有的类不列） */
export function tierCounts(buildings) {
  const out = {};
  for (const b of buildings) {
    const k = tierFamily(b.itemId);
    if (!k) continue;
    out[k] ??= {};
    out[k][b.itemId] = (out[k][b.itemId] ?? 0) + 1;
  }
  return out;
}

/** 物流站出货叠几层各几座：{ 4: 2 }（0 是照科技上限）；没有站是 {} */
export function pileCounts(buildings) {
  const out = {};
  for (const b of buildings) if (STATIONS.has(b.itemId)) out[b.parameters?.pilerCount ?? 0] = (out[b.parameters?.pilerCount ?? 0] ?? 0) + 1;
  return out;
}

/**
 * 喷增产剂的现状（有喷涂机才算喷）：levels 图里出现的增产剂等级各几处（带子标签、分拣器筛的、物流站存的），
 * modes 工厂设的增产 / 加速各几台（{ extra, speed }）；没有喷涂机返回 null
 */
export function sprayCounts(buildings) {
  if (!buildings.some((b) => b.itemId === 2313)) return null;
  const levels = {};
  const see = (id) => {
    const l = SPRAYS.indexOf(id) + 1;
    if (l) levels[l] = (levels[l] ?? 0) + 1;
  };
  const modes = { extra: 0, speed: 0 };
  for (const b of buildings) {
    if (isBelt(b.itemId)) see(b.parameters?.iconId);
    if (isSorter(b.itemId)) see(b.filterId);
    if (STATIONS.has(b.itemId)) for (const x of b.parameters?.storage ?? []) see(x.itemId);
    if (ACCEL_AT.has(b.itemId) && b.recipeId > 0 && b.parameters) modes[b.parameters.acceleratorMode === 1 ? 'speed' : 'extra']++;
  }
  return { levels, modes };
}

/**
 * 物流站换不了的原因：{ 2103: 换成行星内站不行的话为什么, 2104: 换成星际站不行的话为什么 }（行得通是 null）。
 * 星际站第 5 格放了东西的换成行星内站就少一格；两座站离得不到星际站要的间距（29 m，同独立检查按 STATION_GAP 格算）的换不成星际站
 */
export function stationBlocks(buildings) {
  const st = buildings.filter((b) => STATIONS.has(b.itemId));
  const fifth = st.some((b) => b.itemId === 2104 && (b.parameters?.storage?.[4]?.itemId ?? 0) > 0);
  let near = false;
  for (let i = 0; i < st.length && !near; i++)
    for (let j = i + 1; j < st.length && !near; j++) {
      const [a, c] = [st[i].localOffset[0], st[j].localOffset[0]];
      if (Math.hypot(a.x - c.x, a.y - c.y) < STATION_GAP - 1e-9) near = true;
    }
  return {
    2103: fifth ? '第 5 格有东西，行星内站只有 4 格' : null,
    2104: near ? '两座站不到 29 米，星际站要隔这么远' : null,
  };
}

/**
 * 换等级、改参数：pick 是 { 类: 换成的物品编号, pile: 出货叠几层 1~4, spray: { level: 1~3, mode: 'extra' | 'speed' },
 * stations: { 第几座站（从 0 起）: { storage: { 第几格: { localRole, remoteRole, max } }, set: 整站设置 } } }（不给、给 null 的不动），
 * 返回新的蓝图字符串；一处都没改时原样返回。物品编号不在那一类里、物流站换不了（stationBlocks）的报错。
 * 物流站换类时充能功率夹进新的那种能调的范围（游戏贴的时候不夹）
 */
export function retierBlueprint(str, pick) {
  const to = {};
  for (const [k, id] of Object.entries(pick ?? {})) {
    if (id == null || !TIERS[k]) continue;
    if (!TIERS[k].includes(Number(id))) throw new Error(`${k} 不能换成 ${id}`);
    to[k] = Number(id);
  }
  const pile = pick?.pile == null ? null : Number(pick.pile);
  if (pile != null && ![1, 2, 3, 4].includes(pile)) throw new Error(`出货叠层不能是 ${pick.pile}`);
  const spray = pick?.spray ?? null;
  if (spray && (![1, 2, 3].includes(spray.level) || !['extra', 'speed'].includes(spray.mode))) throw new Error('增产剂只能换成 Mk.I~Mk.III 的增产或加速');
  const stations = pick?.stations ?? null;
  if (!Object.keys(to).length && pile == null && !spray && !stations) return str;
  const text = str.trim();
  const bp = fromStr(text, { raw: true });
  if (to.station) {
    const why = stationBlocks(bp.buildings)[to.station];
    if (why && bp.buildings.some((b) => STATIONS.has(b.itemId) && b.itemId !== to.station)) throw new Error(why);
  }
  const bytes = bp.raw.slice();
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let n = 0;
  const set16 = (at, v) => {
    if (view.getInt16(at, true) !== v) (view.setInt16(at, v, true), n++);
  };
  const set32 = (at, v) => {
    if (view.getInt32(at, true) !== v) (view.setInt32(at, v, true), n++);
  };
  const param = (i, k) => bp.at.params[i] + 4 * k; // 第 i 座的第 k 个参数
  const plen = (b, i) => (b.parameters ? view.getInt16(bp.at.params[i] - 2, true) : 0); // at 的下标同 buildings，不是 b.index
  const sprayId = spray ? SPRAYS[spray.level - 1] : 0;
  let nStation = 0;
  bp.buildings.forEach((b, i) => {
    const id = to[tierFamily(b.itemId)];
    if (id && id !== b.itemId) {
      set16(bp.at.item[i], id);
      set16(bp.at.item[i] + 2, MODEL[id]);
      if (STATIONS.has(id) && plen(b, i) > ST_POWER) {
        const [lo, hi] = POWER_RAW[id];
        const w = view.getInt32(param(i, ST_POWER), true);
        set32(param(i, ST_POWER), Math.min(hi, Math.max(lo, w)));
      }
    }
    if (pile != null && STATIONS.has(b.itemId) && plen(b, i) > ST_PILE) set32(param(i, ST_PILE), pile);
    if (STATIONS.has(b.itemId)) {
      // 这座站自己改过的：存储格的供需、上限，整站设置（超出这种站能调的范围的不写）
      const edit = stations?.[nStation++];
      const len = plen(b, i);
      for (const [k, x] of Object.entries(edit?.storage ?? {})) {
        if (!b.parameters?.storage?.[k]?.itemId || len <= k * 6 + 3) continue;
        if ([0, 1, 2].includes(x.localRole)) set32(param(i, k * 6 + 1), x.localRole);
        if ([0, 1, 2].includes(x.remoteRole)) set32(param(i, k * 6 + 2), x.remoteRole);
        if (Number.isInteger(x.max) && x.max >= 0) set32(param(i, k * 6 + 3), x.max);
      }
      for (const [k, v] of Object.entries(stationSettings(edit?.set, id || b.itemId))) {
        const [at, raw] = ST_SET[k];
        if (len > at) set32(param(i, at), raw(v));
      }
    }
    if (spray) {
      // 增产剂等级：带子标签、分拣器筛的、物流站存的增产剂换成这一级；增产 / 加速：要选配方的工厂、研究站都设上
      if (isBelt(b.itemId) && SPRAYS.includes(b.parameters?.iconId)) set32(param(i, 0), sprayId);
      if (isSorter(b.itemId) && SPRAYS.includes(b.filterId)) set16(bp.at.links[i] + 16, sprayId);
      if (STATIONS.has(b.itemId)) (b.parameters?.storage ?? []).forEach((x, k) => SPRAYS.includes(x.itemId) && set32(param(i, k * 6), sprayId));
      if (ACCEL_AT.has(b.itemId) && plen(b, i) > ACCEL_AT.get(b.itemId)) set32(param(i, ACCEL_AT.get(b.itemId)), spray.mode === 'speed' ? 1 : 0);
    }
  });
  return n ? withData(text, bytes) : str;
}
