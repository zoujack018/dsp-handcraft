// 「消耗」页的阵列：选物品第 3 页，格子照建筑页摆，能点的是电磁轨道弹射器、垂直发射井、
// 射线接收站、太阳能环、能量枢纽、发电站、蓄电器、无线输电塔、研究站、炮阵（各自的阵列配方 LAUNCH_RECIPE）和分馏塔（目标是重氢）。
// 消耗页一次只出一张阵列：不搜索，「排列方案」「搜索力度」灰掉、照直接生成标准档出；目标框的单位跟着换（座、帆/分、台……）
import { ratePerBuilding, countForRate } from '../../lib/energy.js';
import { PANELS_PER_RING, MAX_SOLAR_ROWS } from '../../../../src/launch/specs.js';
import { sprayOf } from '../../../src/line-tech.js';
import { LAUNCH_RECIPE, FUEL_RECIPES, launchMode, fracMode, consumeMode } from '../../lib/consume.js';

export { LAUNCH_RECIPE, FUEL_RECIPES, FRAC_RECIPE, launchMode, fracMode, consumeMode } from '../../lib/consume.js';

/** 阵列的配方只在「消耗」页挑：右栏「换配方」不列（以前做火电厂时列出五行一样的「火力发电厂阵列」，用户 12/26） */
export const ARRAY_RECIPES = new Set([...Object.values(LAUNCH_RECIPE), ...Object.values(FUEL_RECIPES).flatMap((o) => Object.keys(o).map(Number))]);
export const TURRETS = new Set([3001, 3002, 3003, 3004, 3005]);
/** 目标框的单位 */
export const LAUNCH_UNIT = { 2311: '帆 / 分钟', 2312: '枚 / 分钟', 2208: '座', 2205: '座', 2209: '座', 2204: '座', 2211: '座', 2210: '座', 2203: '座', 2206: '台', 2202: '台', 2105: '台', 2901: '台', 3001: '座', 3002: '座', 3003: '座', 3004: '座', 3005: '座' };
/** 填台数的阵列换上来时目标框的默认台数 */
export const COUNT_DEFAULT = { 2206: 100, 2202: 9, 2105: 40, 2901: 100, 3001: 20, 3002: 20, 3003: 20, 3004: 20, 3005: 20 };
/** 能填「几排 × 几列」的（填了就照这个排，目标框跟着变成这么多台） */
export const GRID_OK = new Set([2311, 2312, 2208, 2209, 2204, 2211, 2210, 2203, 2205, 2206, 2202, 2901, 3001, 3002, 3003, 3004, 3005]);
const USE_IDS = new Set([...GRID_OK, 2105]);
/** 消耗页能点的格子（2314 分馏塔那格：目标是重氢） */
export const CONSUME = [2311, 2312, 2208, 2205, 2209, 2314, 2204, 2211, 2210, 2203, 2206, 2202, 2901, 3001, 3002, 3003, 3004, 3005];
export const FRAC_TILE = 2314;
/** 消耗页灰掉、另写原因的格子（轨道采集器：气态巨星上游戏不能用蓝图，game-rules 第 64 条） */
export const CONSUME_NO = { 2105: '气态巨星上游戏不能用蓝图' };
/** 指到能点的格子上写的话 */
export const CONSUME_TIP = {
  2311: '弹射器阵列，每分钟弹射多少太阳帆', 2312: '发射井阵列，每分钟发射多少小型运载火箭', 2208: '射线接收站阵列，收临界光子',
  2205: '太阳能环，每圈 333 座', 2209: '能量枢纽阵列，放电', 2314: '分馏塔阵列，每分钟出多少重氢',
  2204: '火力发电厂阵列，左栏选燃料', 2211: '微型聚变发电站阵列，烧氘核燃料棒', 2210: '人造恒星阵列，左栏选燃料',
  2203: '风电阵列', 2206: '蓄电器阵列，用来储电', 2202: '无线输电塔阵列，给机甲充电', 2901: '研究站密排一层，拆了重贴出沙土',
  3001: '炮阵，左栏选弹药', 3002: '炮阵，只吃电', 3003: '炮阵，左栏选弹药', 3004: '炮阵，左栏选弹药', 3005: '炮阵，左栏选弹药',
};

/** 会放自动集装机的（传送带菜单里「不用自动集装机」能勾）：带子连好的产线、一塔一物、分馏塔阵列；无带生成和别的阵列本来就没有集装机 */
export const pilesOf = (st) => (consumeMode(st) ? st.targets.some((t) => fracMode(st, t)) : st.layout !== 'flat');
/** 会叠带的（同一个菜单里「带子不上下叠」能勾）：带子连好的产线（要用 Rust 引擎，后台 fold.js 的 foldable）、一塔一物；无带生成和消耗页的阵列本来就不叠 */
export const foldsOf = (st) => !consumeMode(st) && (st.layout === 'tower' || (st.layout === 'line' && st.rust !== '0'));
/** 消耗页选着、能写用途的那一个目标（没有为 null） */
export const useTarget = (st) => (consumeMode(st) && st.targets.length === 1 && launchMode(st, st.targets[0]) && USE_IDS.has(st.targets[0].id) ? st.targets[0] : null);
/** 「每排几台 × 几排」：都是 1 以上的整数才算 */
export function gridOf(t) {
  const c = Math.round(Number(t?.cols)), r = Math.round(Number(t?.rows));
  return c >= 1 && r >= 1 ? { cols: c, rows: r } : {};
}
/** 填了排法的那个目标（没填为 null） */
export const gridTarget = (st) => {
  const t = useTarget(st);
  return t && GRID_OK.has(t.id) && gridOf(t).cols ? t : null;
};
/** 燃料 / 弹药那一项：目标是烧燃料的发电阵列、炮阵，能选不止一种时有。返回 { t, label, options: [[配方, 名字]] } 或 null */
export function fuelOf(st) {
  const t = st.targets?.find((x) => FUEL_RECIPES[x.id] && launchMode(st, x));
  const list = t ? Object.entries(FUEL_RECIPES[t.id]) : [];
  return list.length >= 2 ? { t, label: TURRETS.has(t.id) ? '弹药' : '燃料', options: list } : null;
}
/** 全球时配方按地块取，增产剂整颗星共用。 */
export const energyPer = (st, d, t) => launchMode(d, t) ? ratePerBuilding(d.recipes[t.id], sprayOf(st).level) : 0;
export const energyStep = (t) => t.id === 2205 ? PANELS_PER_RING : 1;
export const MAX_RING_PANELS = MAX_SOLAR_ROWS * PANELS_PER_RING;

export function energyCount(st, d, t, legacy) {
  const { cols, rows } = gridOf(t);
  if (cols) return cols * rows;
  // 旧档和旧链接曾按行星倍率填功率。仅首次折算座数时读取，以后只存座数。
  const ratio = t.id === 2205 ? legacy?.lumino : t.id === 2203 ? legacy?.wind / 100 : 1;
  const per = energyPer(st, d, t) * (ratio > 0 ? ratio : 1);
  // 存档保留原值，照旧版按座（太阳能按圈）向上取整。分享码只有三位小数。
  const step = energyStep(t);
  const n = t.n ?? (legacy?.saved ? Math.max(1, Math.ceil(t.rate / (per * step) - 1e-9)) * step : countForRate(t.rate, per));
  // 能排下才补齐整圈。超限时保留原目标，排图时由 solarRing 限制排数。
  return t.id === 2205 && n <= MAX_RING_PANELS ? Math.ceil(n / PANELS_PER_RING) * PANELS_PER_RING : n;
}

/** 手填行列时数量由行列决定，不能拿日均出力反推太阳能板数。 */
export function syncEnergy(st, d = st, auto = false, legacy) {
  for (const t of d?.targets ?? []) {
    const per = energyPer(st, d, t);
    if (!per || auto) {
      delete t.n;
      continue;
    }
    t.n = energyCount(st, d, t, legacy);
    t.rate = t.n * per;
  }
}
