// 多大的线切成块排（大图），由程序自己定，页面上没有开关（用户 2026/12/24：「你应该自己设定标准，什么题目需要切块排，这个不用交给用户决定」）。
//
// 2026/12/25 重定。原来 700 台起切、块种类多的 350 台起切，只看图小多少，没管变慢：用户拿大型采矿机 30/分 一比，「原来的计算的快和好」。
// 新标准：和线上那版（4.6.3，不会切块）一题一题比，快慢、利用率都不能输，九成以上的题做得到才切。数据在 out/bigstd-1225/

import { CUT_MACHINES, CUT_SECONDS, CUT_SECONDS_FROM, CUT_BELTS, HOPE_MS, RESCUE_FROM } from '../tuning.js';
export { CUT_MACHINES, CUT_SECONDS, CUT_SECONDS_FROM, CUT_BELTS, HOPE_MS, RESCUE_FROM };

// 12/25 测的 22 条高流量线（17 种建筑，76 条满带以上），4.6.3 排成 4 条、整条排成 5 条、切块全部排成，耗时 23～54 秒。
// 64 条以下的整条排多半又快又成，二者之间当时未测。

/** 全线的货（calc.flows，原料、成品都算）要铺几条满带：一种货每 1800/分（极速带一条不叠的运力）算一条，零头也算一条 */
export function beltsOf(flows) {
  const rate = new Map();
  for (const f of flows) rate.set(f.itemId, (rate.get(f.itemId) ?? 0) + f.rate);
  return [...rate.values()].reduce((n, r) => n + Math.ceil(r / 1800 - 1e-6), 0);
}

/** 切块比整条线排合算吗。machines 几台工厂，seconds() 整条排估要几秒，belts 分拣器不叠货时要铺几条满带（会叠、高纬度给 0） */
export const bigWorth = (machines, seconds, belts = 0) =>
  machines >= CUT_MACHINES || (machines >= CUT_SECONDS_FROM && (belts >= CUT_BELTS || seconds() >= CUT_SECONDS));
