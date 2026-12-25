// 图贴在哪条纬度带里：装箱要的几个数。赤道的大图只有一条带；高纬度的分成 46.8° 线南、线北两条，各装各的（cross.js）。
import { crossBands, LAT_BANDS, narrowestEW, widestEW } from '../../gamedata.js';

const { south, north } = crossBands(['mid', 'high']);
const bandOf = (key, i, H, ew, zone = null) => ({ key, H, ew, cells: LAT_BANDS[i].cells, bands: [LAT_BANDS[i]], ...(zone && { zone, wide: widestEW(zone, 1) }) });
/** 一条带北沿的格宽，赤道的几分之几 */
const narrow = ({ hi, cells }) => (Math.cos((hi * 2 * Math.PI) / 1000) * 1000) / cells;

/**
 * H 这条带里的图最多几行：赤道那条带 161 行，131 行高能在南北挪动 30 行；线南 50 行、线北 25 行都占满。
 * ew 盒子的宽按它折成格数（赤道的几分之几），取带里最窄的，整条带里哪儿都不撞。线南、线北再收一点：两座建筑不在同一行，
 * 靠北那座的格更窄，照同一个数折，48020 种挨法里漏 481 种；乘上 0.99、0.98 一种不漏（2026/12/24 逐对查的）。
 * zone 独立检查用的那条带；wide 带里最宽的格（南沿），供电照它算
 */
export const EQUATOR = bandOf('equator', 0, 131, narrowestEW(131));
/** 高纬度的块按这个排、按这个查：线南线北都放得下，格宽取窄的那条，供电取宽的那条（高过 25 行的只进得了线南，gamedata.js 的 widestEW 照行数挑）。
 * key 写成 band 加数：Rust 引擎只认这种（power.rs 的 zone_of），别的写法会退回 JS，慢一倍 */
export const HIGH = { key: 'band1', name: '46.8° 线两边', bands: [LAT_BANDS[1], LAT_BANDS[2]], rows: south.rows, cells: north.cells, ew: Math.min(south.ew, north.ew), from: south.from, to: north.to };
export const SOUTH = bandOf('south', 1, 50, 0.99 * narrow(LAT_BANDS[1]), south);
export const NORTH = bandOf('north', 2, 25, 0.98 * narrow(LAT_BANDS[2]), north);
