// 阵列在界面上填建筑数。旧存档、分享码和排图仍用功率或光子产量，按配方换算，制造建筑的普通配方不换算。
import { EXCHANGER_MW_PER, PANEL_MW, RING_AVG, SPRAY, WIND_MW, perUnit } from '../../../src/launch/specs.js';

export function ratePerBuilding(recipe, level = 0) {
  const id = Number(recipe);
  if (id === 9313) return 12 * SPRAY[level].speed; // 射线接收站，光子/分
  if (id === 9314) return PANEL_MW * RING_AVG;
  if (id === 9315) return EXCHANGER_MW_PER * SPRAY[level].speed;
  if (id >= 9316 && id <= 9320) return perUnit(2204, 1006, level).mw; // 火电各种燃料的发电量相同
  if (id === 9321) return perUnit(2211, 1802, level).mw;
  if (id === 9322 || id === 9323) return perUnit(2210, id === 9323 ? 1804 : 1803, level).mw;
  if (id === 9324) return WIND_MW;
  return 0;
}

// 分享码把功率四舍五入到小数点后三位，刚好整座时不能因此多排一座。
export const countForRate = (rate, per) => Math.max(1, Math.ceil((rate - 0.000500001) / per));
