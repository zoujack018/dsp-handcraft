// 一张单区蓝图最高几行，高过 131 行时最边上那行的格子有多窄。独立检查、消耗页阵列、网页后台都用
import { LAT_BANDS, narrowestEW } from '../gamedata.js';

/** 一张图最高几行：赤道那条带的行数。再高的放哪里都报「非法跨越回归线」（用户 2026/12/26 实测：161 行能贴，162 行不能） */
export const MOST_ROWS = LAT_BANDS[0].hi - LAT_BANDS[0].lo + 1;
/** 高过 MOST_ROWS 的图报这句 */
export const tooTall = (rows) => `图高 ${rows} 行，哪里都贴不下。一张最高 ${MOST_ROWS} 行`;
/** 高 rows 行的图正中对准赤道贴，最上最下那行的东西向格宽（赤道的几分之几）。高过 131 行就伸出 23.4° 了，比「赤道」那档的 0.918 还窄 */
export const equatorEW = (rows) => Math.cos(Math.ceil((Math.min(rows, MOST_ROWS) - 1) / 2) * ((2 * Math.PI) / 1000));
/** 高 rows 行的单区图在网页那两档（freeZone）里按多窄的格查，独立检查和放监测器用同一个：赤道高过 131 行的照正中对准赤道算，高纬度照能贴到的最窄的带 */
export const zoneEW = (zone, rows) => (!zone.free ? zone.ew : zone.key === 'equator' ? Math.min(zone.ew, equatorEW(rows)) : Math.max(zone.ew, narrowestEW(Math.min(rows, MOST_ROWS))));
