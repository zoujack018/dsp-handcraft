// 块外的物流站（planLine 的 avoidStations）：这一块选站位时（搜索估的空地 holes.js、接站 stations.js、靠左侧的站列 layout/ports.js）
// 把它们当成已经放了的站，两站照样要隔开。跨线蓝图排线北那块时用：线南那块的站贴到线北那块的坐标里（plan/crossline.js 的 seamAvoid）。
import { STATION_GAP, STATION_GAP_PLS, stationSpan } from '../gamedata.js';

/**
 * 块外的站 avoid（[{ x, y, type: 'pls' | 'ils' }]，这块的坐标，不写 type 当星际站）挡不挡这块的一座 type 站放在 (x, y)：
 * 和每一座按 stationSpan（东西向按 ew 折算）比，两座都是行星内物流站时要 STATION_GAP_PLS，不然 STATION_GAP。返回 (x, y) => 挡了没
 */
export function avoidClash(avoid, type, ew) {
  const pls = type === 'pls';
  const pts = avoid.map((p) => ({ x: p.x, y: p.y, gap: pls && p.type === 'pls' ? STATION_GAP_PLS : STATION_GAP }));
  return (x, y) => pts.some((p) => stationSpan(p.x - x, p.y - y, ew) < p.gap);
}
