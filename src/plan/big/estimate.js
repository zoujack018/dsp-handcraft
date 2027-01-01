// 大图：只看计算结果，估一份大约占几格地。定行宽、决定先排哪块用它。
// 系数是拿原型排过的 70 块拟合的（留一验证：误差中位 5.5%，九成在 15% 以内，最大 32%），改排图的规则以后要重新拟合。
import { factory } from '../../gamedata.js';

const REFINERY = 2308; // 原油精炼厂，比别的化工厂小

/** 每台工厂连带子占几格 */
const PER_MACHINE = { smelter: 12.81, assembler: 19.23, chemical: 49.45, refinery: 40.99, other: 90.92 };
/** 研究站：每 15 叠（不满也算 15 叠）占几格 */
const PER_LAB_GROUP = 531.29;
const LAB_GROUP = 15;
/** 每道配方、每种进出站的物品、每分钟 1000 件流量，各多占几格 */
const PER_RECIPE = 26.06;
const PER_EXT = 106.39;
const PER_KILO_FLOW = 11.25;
/** 喷增产剂的工厂，按工厂本身的格数多占这么多（喷涂机和多出来的带子） */
const BODY = { assembler: 9, smelter: 6, chemical: 20, refinery: 20 };
const SPRAY_SHARE = 0.27;

const kindOf = (id) => {
  if (id === REFINERY) return 'refinery';
  const { kind } = factory(id);
  return PER_MACHINE[kind] ? kind : 'other';
};

/** 熔炉连带子大约占几格（估整张多宽时用：熔炉多的线叠完省得少） */
export const smelterArea = (calc, n) => calc.units.reduce((sum, u) => sum + (kindOf(u.factoryId) === 'smelter' ? PER_MACHINE.smelter * Math.ceil(u.count / n - 1e-6) : 0), 0);

/** 一份进出站的物品有几种、每分钟一共走多少件（calc 是没分份的，n 分几份） */
export const extOf = (calc) => new Set(calc.flows.filter((f) => f.from === 'RAW' || f.to === 'OUT').map((f) => f.itemId)).size;
/** 只做一道、那道一样样料全从外面进，进出满六样的块（宇宙矩阵）：每台都要够着六七条带，一份得放两座站，比照台数估的宽得多 */
export const crowded = (calc) => calc.units.length === 1 && factory(calc.units[0].factoryId).kind === 'lab' && extOf(calc) >= 6;
export const flowOf = (calc, n) => calc.flows.reduce((sum, f) => sum + f.rate, 0) / n;

/** 一份大约占几格。calc 是没分份的计算结果，n 分几份，spray 增产剂等级（0 不喷；只喷了一部分配方的，只有喷的那几道多占地） */
export function estimateArea(calc, n, spray = 0) {
  let area = 0;
  let sprayed = 0;
  for (const u of calc.units) {
    const count = Math.ceil(u.count / n - 1e-6);
    if (factory(u.factoryId).kind === 'lab') {
      area += PER_LAB_GROUP * Math.ceil(count / LAB_GROUP);
      continue;
    }
    const kind = kindOf(u.factoryId);
    area += PER_MACHINE[kind] * count;
    if (u.spray) sprayed += (BODY[kind] ?? 0) * count;
  }
  return area + PER_RECIPE * calc.units.length + PER_EXT * extOf(calc) + (PER_KILO_FLOW * flowOf(calc, n)) / 1000 + (spray ? SPRAY_SHARE * sprayed : 0);
}
