// 「消耗」页的阵列（同旧版 web/src/app.js 的那几张表，数和字原样）：选物品第 3 页，格子照建筑页摆，能点的是电磁轨道弹射器、垂直发射井、
// 射线接收站、太阳能环、能量枢纽、发电站、蓄电器、无线输电塔、研究站、炮阵（各自的阵列配方 LAUNCH_RECIPE）和分馏塔（目标是重氢）。
// 消耗页一次只出一张阵列：不搜索，「排列方案」「搜索力度」灰掉、照直接生成标准档出；目标框的单位跟着换（MW、帆/分、台……）

/** 阵列配方（同 worker/launchers.js 的 LAUNCHERS） */
export const LAUNCH_RECIPE = { 2311: 9311, 2312: 9312, 2208: 9313, 2205: 9314, 2209: 9315, 2204: 9316, 2211: 9321, 2210: 9322, 2203: 9324, 2206: 9325, 2202: 9326, 2105: 9327, 2901: 9328, 3002: 9329, 3001: 9330, 3003: 9333, 3004: 9336, 3005: 9338 };
/** 燃料发电阵列每种燃料一个配方、炮阵每种弹药一个配方（第一个是默认）：配方 ID → 名字 */
export const FUEL_RECIPES = {
  2204: { 9316: '煤矿', 9317: '高能石墨', 9318: '精炼油', 9319: '氢', 9320: '液氢燃料棒' }, 2211: { 9321: '氘核燃料棒' }, 2210: { 9322: '反物质燃料棒', 9323: '奇异湮灭燃料棒' },
  3001: { 9330: '机枪弹箱', 9331: '钛化弹箱', 9332: '超合金弹箱' }, 3003: { 9333: '炮弹组', 9334: '高爆炮弹组', 9335: '晶石炮弹组' }, 3004: { 9336: '等离子胶囊', 9337: '反物质胶囊' }, 3005: { 9338: '导弹组', 9339: '超音速导弹组', 9340: '引力导弹组' },
};
/** 阵列的配方只在「消耗」页挑：右栏「换配方」不列（以前做火电厂时列出五行一样的「火力发电厂阵列」，用户 12/26） */
export const ARRAY_RECIPES = new Set([...Object.values(LAUNCH_RECIPE), ...Object.values(FUEL_RECIPES).flatMap((o) => Object.keys(o).map(Number))]);
export const TURRETS = new Set([3001, 3002, 3003, 3004, 3005]);
/** 目标框的单位 */
export const LAUNCH_UNIT = { 2311: '帆 / 分钟', 2312: '枚 / 分钟', 2208: '光子 / 分钟', 2205: 'MW', 2209: 'MW', 2204: 'MW', 2211: 'MW', 2210: 'MW', 2203: 'MW', 2206: '台', 2202: '台', 2105: '台', 2901: '台', 3001: '座', 3002: '座', 3003: '座', 3004: '座', 3005: '座' };
/** 填台数的阵列换上来时目标框的默认台数 */
export const COUNT_DEFAULT = { 2206: 100, 2202: 9, 2105: 40, 2901: 100, 3001: 20, 3002: 20, 3003: 20, 3004: 20, 3005: 20 };
/** 能填「几排 × 几列」的（填了就照这个排，目标框跟着变成这么多台） */
export const GRID_OK = new Set([2311, 2312, 2208, 2209, 2204, 2211, 2210, 2203, 2205, 2206, 2202, 2901, 3001, 3002, 3003, 3004, 3005]);
const USE_IDS = new Set([...GRID_OK, 2105]);
/** 消耗页能点的格子（2314 分馏塔那格：目标是重氢） */
export const CONSUME = [2311, 2312, 2208, 2205, 2209, 2314, 2204, 2211, 2210, 2203, 2206, 2202, 2901, 3001, 3002, 3003, 3004, 3005];
export const FRAC_TILE = 2314;
export const FRAC_RECIPE = 115;
/** 消耗页灰掉、另写原因的格子（轨道采集器：气态巨星上游戏不能用蓝图，game-rules 第 64 条） */
export const CONSUME_NO = { 2105: '气态巨星上游戏不能用蓝图' };
/** 指到能点的格子上写的话 */
export const CONSUME_TIP = {
  2311: '弹射器阵列，每分钟弹射多少太阳帆', 2312: '发射井阵列，每分钟发射多少小型运载火箭', 2208: '射线接收站阵列，每分钟收多少临界光子',
  2205: '太阳能环，要多少 MW（绕赤道一整圈）', 2209: '能量枢纽阵列，要多少 MW（放电）', 2314: '分馏塔阵列，每分钟出多少重氢',
  2204: '火力发电厂阵列，要多少 MW（满负荷），左栏选燃料', 2211: '微型聚变发电站阵列，要多少 MW（满负荷），烧氘核燃料棒', 2210: '人造恒星阵列，要多少 MW（满负荷），左栏选燃料',
  2203: '风电阵列，要多少 MW，左栏填星球的风能利用率', 2206: '蓄电器阵列，用来储电', 2202: '无线输电塔阵列，给机甲充电', 2901: '研究站密排一层，拆了重贴出沙土',
  3001: '炮阵，左栏选弹药', 3002: '炮阵，只吃电', 3003: '炮阵，左栏选弹药', 3004: '炮阵，左栏选弹药', 3005: '炮阵，左栏选弹药',
};

/** 这个目标走消耗页的阵列（选了阵列配方，或者燃料、弹药配方） */
export const launchMode = (st, t) => !!LAUNCH_RECIPE[t.id] && (Number(st.recipes?.[t.id]) === LAUNCH_RECIPE[t.id] || FUEL_RECIPES[t.id]?.[Number(st.recipes?.[t.id])] != null);
/** 目标是重氢、走分馏塔阵列 */
export const fracMode = (st, t) => t.id === 1121 && Number(st.recipes?.[1121]) === FRAC_RECIPE;
/** 目标里有消耗页的阵列（发射、发电、分馏塔阵列）：不搜索、只有一种排法 */
export const consumeMode = (st) => !!st.targets?.some((t) => launchMode(st, t) || fracMode(st, t));
/** 会放自动集装机的（传送带菜单里「禁用自动集装机」能勾）：带子连好的产线、一塔一物、分馏塔阵列；无带生成和别的阵列本来就没有集装机 */
export const pilesOf = (st) => (consumeMode(st) ? st.targets.some((t) => fracMode(st, t)) : st.layout !== 'flat');
/** 会叠带的（同一个菜单里「禁用叠带」能勾）：带子连好的产线（要开着 Rust 加速，后台 fold.js 的 foldable）、一塔一物；无带生成和消耗页的阵列本来就不叠 */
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
/** 光能利用率（太阳能环）、风能利用率（风电）那一项有没有 */
export const luminoOn = (st) => Number(st.recipes?.[2205]) === 9314 && st.targets?.some((t) => t.id === 2205);
export const windOn = (st) => Number(st.recipes?.[2203]) === 9324 && st.targets?.some((t) => t.id === 2203);
/** 页面上按百分比填（同游戏里行星信息），存的光能是倍数、风能是百分数（同旧版 luminoOf、windOf） */
export const luminoOf = (v) => (Number(v) > 0 ? Math.min(5, Math.max(0.1, Math.round(Number(v) * 100) / 100)) : 1);
export const windOf = (v) => (Number(v) > 0 ? Math.min(1000, Math.max(1, Math.round(Number(v)))) : 100);
