// 矿脉：只算 PlanetAlgorithm.GenerateVeins 在查地形之前的那一段，也就是每种矿有几个矿点组（spot 数）。
// 这是估算：游戏随后按地形放置，组数大于 1 的先随机 ±1，放不下的组会丢，出生星球另加铁、铜各一组。
// 不算地形、放置和矿量。
import { DotNet35Random } from './random.js';
import { f, pow } from './mathf.js';
import { GIANT, WHITE_DWARF, NEUTRON, BLACK_HOLE, MAIN } from './stars.js';

export const VEIN_NAMES = ['None', 'Iron', 'Copper', 'Silicium', 'Titanium', 'Stone', 'Coal', 'Oil', 'Fireice', 'Diamond', 'Fractal', 'Crysrub', 'Grat', 'Bamboo', 'Mag'];
/** 七种珍奇矿：可燃冰、金伯利、分形硅、有机晶体、光栅石、刺笋结晶、单极磁石 */
export const RARE_VEINS = [8, 9, 10, 11, 12, 13, 14];

// 星型系数：稀有矿出现概率 p 变成 1-(1-p)^系数
const SPECTR_COEF = [2.5, 1, 0.7, 0.6, 1, 0.4, 1.6];

/** 返回长度 veinArrayLength 的数组，下标是矿脉 ID（1 铁 … 14 单极磁石）。地形算法 0（气态巨星）没有矿。 */
export function veinSpots(planet, star, data) {
  const n = data.veinArrayLength;
  const spots = new Array(n).fill(0);
  if (planet.algoId === 0) return spots;
  const t = data.themes.get(planet.theme);
  const r = new DotNet35Random(planet.seed);
  for (let k = 0; k < 6; k++) r.next(); // 空跳 4 次、出生点种子、放置用的随机数种子
  for (let i = 0; i < t.veinSpot.length && i + 1 < n; i++) spots[i + 1] = t.veinSpot[i];
  let coef = 1;
  if (star.type === MAIN) coef = SPECTR_COEF[star.spectr] ?? 1;
  else if (star.type === GIANT) coef = 2.5;
  else if (star.type === WHITE_DWARF) {
    coef = 3.5;
    spots[9] += 2;
    for (let j = 1; j < 12 && r.nextDouble() < 0.44999998807907104; j++) spots[9]++;
    spots[10] += 2;
    for (let j = 1; j < 12 && r.nextDouble() < 0.44999998807907104; j++) spots[10]++;
    spots[12]++;
    for (let j = 1; j < 12 && r.nextDouble() < 0.5; j++) spots[12]++;
  } else if (star.type === NEUTRON || star.type === BLACK_HOLE) {
    coef = star.type === NEUTRON ? 4.5 : 5;
    spots[14]++;
    for (let j = 1; j < 12 && r.nextDouble() < 0.6499999761581421; j++) spots[14]++;
  }
  coef = f(coef);
  const rs = t.rareSettings;
  for (let k = 0; k < t.rareVeins.length; k++) {
    const v = t.rareVeins[k];
    let p = star.index === 0 ? rs[k * 4] : rs[k * 4 + 1];
    const more = rs[k * 4 + 2];
    p = f(1 - pow(f(1 - p), coef));
    if (!(r.nextDouble() < p)) continue;
    spots[v]++;
    for (let j = 1; j < 12 && r.nextDouble() < more; j++) spots[v]++;
  }
  return spots;
}
