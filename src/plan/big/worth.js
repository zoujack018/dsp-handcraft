// 多大的线切成块排（大图），由程序自己定，页面上没有开关（用户 2026/12/24：「你应该自己设定标准，什么题目需要切块排，这个不用交给用户决定」）。
//
// 2026/12/25 重定。原来 700 台起切、块种类多的 350 台起切，只看图小多少，没管变慢：用户拿大型采矿机 30/分 一比，「原来的计算的快和好」。
// 新标准：和线上那版（4.6.3，不会切块）一题一题比，快慢、利用率都不能输，九成以上的题做得到才切。数据在 out/bigstd-1225/

/** 这么多台起切 */
export const CUT_MACHINES = 1500;
/** 台数不到，可整条排估要这么多秒的也切（参照机上，8 个线程）。太小的不算：几百台的跨线图估得偏长，切开反而慢 */
export const CUT_SECONDS = 20;
export const CUT_SECONDS_FROM = 500;
/**
 * 「集装分拣器改良」没研究时，全线的货要铺这么多条满带的也切（CUT_SECONDS_FROM 台以上，赤道）：分拣器不叠货，超过一条带的全靠自动集装机叠，整条排多半没地方放。
 * 2026/12/25 量的 22 条（17 种建筑，76 条满带以上，多半不开珍奇）：4.6.3 排成 4 条、整条排 5 条，切块全成，23～54 秒（整条排得成的，切开多半更慢或更空：图的是排得出来）。64 条以下的整条排多半又快又成，中间没量过
 */
export const CUT_BELTS = 70;
/** 整条排这么久还没有一张能用的，就改切块（CUT_SECONDS_FROM 台以上；用户的电脑上标准档的数，美观档加倍，别的电脑按测速换算；要等手上那段搜完才停，考试里 20～57 秒）：排得成的多半早有图了 */
export const HOPE_MS = 16000;

/** 整条线排不出来、排太慢时，这么多台以上的切成块再试：119 台的混合商店（18 种块）整条排不成，切开就成 */
export const RESCUE_FROM = 100;

/** 全线的货（calc.flows，原料、成品都算）要铺几条满带：一种货每 1800/分（极速带一条不叠的运力）算一条，零头也算一条 */
export function beltsOf(flows) {
  const rate = new Map();
  for (const f of flows) rate.set(f.itemId, (rate.get(f.itemId) ?? 0) + f.rate);
  return [...rate.values()].reduce((n, r) => n + Math.ceil(r / 1800 - 1e-6), 0);
}

/** 切块比整条线排合算吗。machines 几台工厂，seconds() 整条排估要几秒，belts 分拣器不叠货时要铺几条满带（会叠、高纬度给 0） */
export const bigWorth = (machines, seconds, belts = 0) =>
  machines >= CUT_MACHINES || (machines >= CUT_SECONDS_FROM && (belts >= CUT_BELTS || seconds() >= CUT_SECONDS));
