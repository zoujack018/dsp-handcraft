// 消耗页阵列按「建设纬度」封多高多宽、一张图能贴到几度。网页后台一开就要，所以不和排阵列的代码放一起（src/launch/specs.js 同理）
import { LAT_BANDS, freeZone, latZone } from '../gamedata.js';

/** 消耗页阵列照哪档排：同 freeZone，高纬度封在 46.8° 线以南那条带里（50 行、一圈 800 格），放不下的多贴几张 */
export function arrayZone(key) {
  const z = freeZone(key);
  if (z.key !== 'high') return z;
  const { rows, cells } = latZone('mid');
  return { ...z, rows, cells };
}
/** 宽 width 格、高 height 行的单区图在 zone 那一片里从赤道往北最远能贴到几度（一路上每条带都放得下）；赤道那条带都放不下是 0 */
export function reachDeg(width, height, zone) {
  let deg = 0;
  for (const b of LAT_BANDS) {
    if (deg >= zone.to || b.hi - b.lo + 1 < height || b.cells < width) break;
    deg = Math.min(zone.to, +(b.hi * 0.36).toFixed(1));
  }
  return deg;
}
