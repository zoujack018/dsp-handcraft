// 消耗页阵列按「建设纬度」封多高多宽、一张图能贴到几度。网页后台一开就要，所以不和排阵列的代码放一起（src/launch/specs.js 同理）
import { LAT_BANDS, freeZone, latZone } from '../gamedata.js';
import { MOST_ROWS, equatorEW } from '../emit/tall.js';

/**
 * 消耗页阵列照哪档排：同 freeZone，放不下的多贴几张。高纬度封在 46.8° 线以南那条带里（50 行、一圈 800 格）；赤道封在南北纬 23.4° 以内
 * （131 行、一圈 1000 格）：间距是照 23.4° 的格宽留的，再高的两头会撞，高过 161 行哪里都贴不下（用户 2026/12/26 实测，风电 159 行的头两排、末两排红）
 */
export function arrayZone(key) {
  const z = freeZone(key);
  const { rows, cells } = latZone(z.key === 'high' ? 'mid' : 'equator');
  return { ...z, rows, cells };
}
/**
 * 自己填几排 × 几列的，赤道那档高过 131 行时照真伸到的纬度重排：make(zone) 出一张，东西向的格宽跟着图高收。
 * 高过 161 行的原样回（外面拆成几张）
 */
export function tallGrid(make, zone) {
  let r = make(zone);
  if (zone.key !== 'equator') return r;
  let ew = zone.ew;
  for (let i = 0; i < 4 && r.height <= MOST_ROWS && equatorEW(r.height) < ew - 1e-9; i++) {
    ew = equatorEW(r.height);
    r = make({ ...zone, ew, to: +(((MOST_ROWS - 1) / 2) * 0.36).toFixed(1) });
  }
  return r;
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
