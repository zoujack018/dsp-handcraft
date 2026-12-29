// 用电：这条线满负荷（每台工厂都在干活）时要多少电。
//   工厂：游戏数据（Vanilla.json 的 WorkEnergyPerTick）。研究站按实际台数（叠起来的每层都算）。
//   喷了增产剂的配方，工厂耗电多 30% / 70% / 150%（Mk.I / Mk.II / Mk.III，加速和增产一样）。
//   分拣器、喷涂机、自动集装机、物流站游戏数据里没有，按 BWIKI：
//     分拣器工作 18 kW、高速 36 kW、极速 72 kW、集装 144 kW；喷涂机 90 kW；自动集装机 144 kW；
//     星际物流运输站待机 60 kW，充电功率默认最多 30 MW（可调 30~300 MW，电存得越满充得越慢）。
// 物流站充电单列：它只在站里电不满时才吃满，算进总数会把生产用电淹掉。供电设施本身不耗电。
// 另外分成待机（都停着）、工作（不算增产剂多耗的）、喷涂另加（增产剂多耗的 + 喷涂机）三项，工作 + 喷涂另加 = 满负荷总数。
import { ITEMS } from '../gamedata.js';

export const SORTER_W = { 2011: 18e3, 2012: 36e3, 2013: 72e3, 2014: 144e3 };
export const COATER_W = 90e3;
export const PILER_W = 144e3;
// MonitorComponent.SetPCState：骑在带上就按工作功率算，即使带停了。
export const MONITOR_W = 36e3;
/** 信标按投影高度、半径算，倍率见 MarkerComponent.SetPCState，基准功率据游戏面板折算（game-rules 第 87 条）。 */
export function beaconWatts(b) {
  const p = b.parameters?._defaultParams;
  if (!p?.[3]) return 0;
  const ratio = Math.min(7.55, Math.max(0.5, p[1] * 0.0008 + (p[2] / 100) ** 2 * 0.2 - 0.45));
  return Math.trunc(2000 * ratio) * 60;
}
export const STATION_IDLE_W = 60e3;
export const STATION_CHARGE_W = 30e6;
export const STATION_CHARGE_W_PLS = 12e6;
/** 蓝图解码后的整站参数已经是 MW，乘 10⁶ 换成瓦。没有参数才用原来的估值。 */
export function stationChargeW(type, settings) {
  const mw = settings?.workEnergyPerTick;
  return Number.isFinite(mw) && mw > 0 ? Math.round(mw * 1e6) : type === 2103 ? STATION_CHARGE_W_PLS : STATION_CHARGE_W;
}
// 分馏塔进料缓冲叠满时的额定功耗（game-rules 第 81 条）。
export const fracWatts = (pile) => (ITEMS.get(2314)?.power ?? 0) * (1 + (pile - 1) * 1.5);
/** 喷了 Mk.I~Mk.III 增产剂时工厂多耗的电 */
export const SPRAY_POWER = [0, 0.3, 0.7, 1.5];
// 待机功率（瓦）：游戏数据 idleEnergyPerTick × 60（从游戏资源解析的数据核对过）
export const IDLE_W = { 2302: 12e3, 2315: 48e3, 2319: 96e3, 2303: 12e3, 2304: 18e3, 2305: 24e3, 2318: 54e3, 2309: 24e3, 2317: 36e3, 2308: 24e3, 2310: 120e3, 2901: 12e3, 2902: 48e3, 2314: 18e3 };
export const SORTER_IDLE_W = { 2011: 9e3, 2012: 9e3, 2013: 9e3, 2014: 9e3 }; // 四种分拣器待机都是 150/tick = 9 kW
export const COATER_IDLE_W = 4.5e3;
export const PILER_IDLE_W = 9e3;
/** 参考发电设施（额定功率，瓦）：火力发电厂烧什么燃料都是 2.16 MW；微型聚变发电站烧氘核燃料棒；人造恒星烧反物质燃料棒 */
export const GENERATORS = [{ id: 2204, name: '火力发电厂', watts: 2.16e6 }, { id: 2211, name: '微型聚变发电站', watts: 15e6 }, { id: 2210, name: '人造恒星', watts: 72e6 }];
export const generatorsFor = (watts) => GENERATORS.map((g) => ({ name: g.name, n: watts / g.watts }));

/**
 * calc：calculate() 的结果；layout：规划出来的布局（数分拣器、喷涂机、集装机、物流站）；sorter：分拣器物品编号。
 * 返回瓦：{ total 生产用电（工厂 + 分拣器 + 喷涂机 / 集装机 + 物流站待机）, factories, sorters, addons, stationIdle,
 *          stations 站数, stationCharge 物流站充电最多多少, byFactory: [{ name, count, watts }],
 *          idle 待机, work 工作（工厂不算增产剂多耗的 + 分拣器 + 集装机 + 物流站待机）, sprayExtra 喷涂另加（增产剂多耗的 + 喷涂机） }
 */
export function powerDemand(calc, layout, { sorter = 2013, sorterCounts } = {}) {
  const lv = calc.spray?.level ?? 0;
  const by = new Map();
  let factories = 0;
  let idle = 0;
  let work = 0;
  let sprayExtra = 0;
  for (const u of calc.units) {
    const n = u.labs ?? u.count; // 研究站：count 是叠数，labs 是实际台数
    const base = (ITEMS.get(u.factoryId)?.power ?? 0) * n; // 不算增产剂多耗的
    const w = base * (u.spray ? 1 + SPRAY_POWER[lv] : 1);
    factories += w;
    work += base;
    if (u.spray) sprayExtra += base * SPRAY_POWER[lv];
    idle += (IDLE_W[u.factoryId] ?? 0) * n;
    const e = by.get(u.factory) ?? { name: u.factory, count: 0, watts: 0 };
    e.count += n;
    e.watts += w;
    by.set(u.factory, e);
  }
  const sorterPower = (watts) => sorterCounts
    ? Object.entries(sorterCounts).reduce((w, [id, n]) => w + n * watts[id], 0)
    : (layout.sorters ?? 0) * (watts[sorter] ?? watts[2013]);
  const sorters = sorterPower(SORTER_W);
  const addons = (layout.coaters?.length ?? 0) * COATER_W + (layout.pilers?.length ?? 0) * PILER_W;
  const stations = layout.stations?.length ?? 0;
  const stationIdle = stations * STATION_IDLE_W;
  work += sorters + (layout.pilers?.length ?? 0) * PILER_W + stationIdle;
  sprayExtra += (layout.coaters?.length ?? 0) * COATER_W;
  idle += sorterPower(SORTER_IDLE_W) + (layout.coaters?.length ?? 0) * COATER_IDLE_W + (layout.pilers?.length ?? 0) * PILER_IDLE_W + stationIdle;
  return { total: factories + sorters + addons + stationIdle, factories, sorters, addons, stationIdle, stations, stationCharge: stations * STATION_CHARGE_W, byFactory: [...by.values()].sort((a, b) => b.watts - a.watts), idle, work, sprayExtra };
}

/** 瓦 → 「12.3 MW」「450 kW」 */
export function fmtWatts(w) {
  if (w >= 1e9) return `${(w / 1e9).toFixed(2)} GW`;
  if (w >= 1e6) return `${(w / 1e6).toFixed(w >= 1e8 ? 0 : 1)} MW`;
  return `${Math.round(w / 1e3)} kW`;
}

/** 一句话说清用电（网页说明、命令行都用） */
export function powerText(e) {
  // 只写总数和物流站充电（玩家配电用得上的）；分项（工厂、分拣器按一直在动算的上限、喷涂机、站待机）在 e 里，要看自己取
  const charge = e.stations ? `，物流站充电另算（${e.stations} 座最多 ${fmtWatts(e.stationCharge)}，电存满后就很少）` : '';
  return `满负荷用电约 ${fmtWatts(e.total)}${charge}`;
}

/** 几块加起来（拼接、分模块时） */
export function sumPower(list) {
  const keys = ['total', 'factories', 'sorters', 'addons', 'stationIdle', 'stations', 'stationCharge', 'idle', 'work', 'sprayExtra'];
  return Object.fromEntries(keys.map((k) => [k, list.reduce((n, e) => n + (e[k] ?? 0), 0)]));
}
