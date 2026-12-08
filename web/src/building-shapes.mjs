// 建筑素材终稿：按用户逐个点选、放进真实蓝图看过的版本拼成。接口照 web/src/drawing.js。
// 第一版线稿：能量枢纽、微型聚变发电站、小型储物仓
// 第二版线稿：射线接收站、火力发电厂、人造恒星、大型储物仓、太阳能板、风力涡轮机
// 第四版（消耗页新建筑，line-v4.mjs，12/08 用户挑的）：蓄电器、无线输电塔（电力感应塔换蓝）、五种炮、轨道采集器
// 第三版及之后：熔炉、制造台（两种样式）、化工厂（4.0.1 换成球罐厂房）、物流配送器（4.0.1）、物流站、喷涂机（4.0.1 换成短箭）、研究站、粒子对撞机、原油精炼厂、分馏塔、储液罐、电磁轨道弹射器、垂直发射井、卫星配电站
// 这个文件另外给每个长方外框的建筑加上右下两边的阴影带（矩阵研究站除外）
import * as V1 from './line-v1.mjs';
import * as V2 from './line-v2.mjs';
import * as V3 from './line-v3.mjs';
import * as V4 from './line-v4.mjs';
export { PAPER, LINE, FINE, FAINT, POWER } from './line-v3.mjs';
const PICK = { smelter: V3, assembler: V3, exchanger: V1, fusion: V1, lab: V3, collider: V3, chemical: V3, receiver: V2, thermal: V2, star: V2, solar: V2, wind: V2, refinery: V3, fractionator: V3, ejector: V3, silo: V3, tank: V3 };
const F3 = (n) => +n.toFixed(3);
/** 右下两边的阴影带（最初那套画法里每个建筑都有的那一条）：只做装饰，不表示光照。矩阵研究站不画 */
export const SHADE = true;
// 带宽：熔炉、储液罐 0.24；其余 0.3 起，外框越大（空白越多）带越宽，短边每多一格加 0.12，到 0.6 封顶
const bandT = (kind, w, h) => (kind === 'smelter' || kind === 'tank' ? 0.24 : Math.min(0.6, 0.3 + Math.max(0, Math.min(w, h) - 3.6) * 0.12));
function withBand(html, kind, cx, cy, w, h, o) {
  if (!SHADE || o.mini || o.hidden || o.shade === false || kind === 'lab') return html; // 矩阵研究站不要阴影带
  const x0 = cx - w / 2, y0 = cy - h / 2, x1 = cx + w / 2, y1 = cy + h / 2, t = bandT(kind, w, h);
  const d = `M${F3(x0)} ${F3(y0)}H${F3(x1)}V${F3(y1)}H${F3(x0)}Z`, head = `<path d="${d}" fill="#112f52"`;
  if (!html.startsWith(head)) return html; // 外框不是长方的（精炼厂）自己画阴影
  const band = `<path d="M${F3(x1)} ${F3(y0)}V${F3(y1)}H${F3(x0)}L${F3(x0 + t)} ${F3(y1 - t)}H${F3(x1 - t)}V${F3(y0 + t)}Z" fill="url(#${o.hatch}-l)"/>`;
  const end = html.indexOf('/>') + 2, first = html.slice(0, end);
  return first.includes('stroke=') ? `<path d="${d}" fill="#112f52"/>` + band + first.replace('fill="#112f52"', 'fill="none"') + html.slice(end) : first + band + html.slice(end);
}
/** 五种炮（炮阵 turret.js 的 turretModel 给 sub = 物品 ID） */
const TURRET_SHAPE = { 3001: V4.gauss6, 3002: V4.laser5, 3003: V4.cannon6, 3004: V4.plasma6, 3005: V4.missile6 };
export const WIRELESS = '#5ab0ff'; // 无线输电塔：电力感应塔换成这种蓝
export function factoryShape(kind0, cx, cy, w, h, o) {
  // 消耗页新建筑：画法自己带外框和阴影带
  if (kind0 === 'accumulator') return V4.accumulator3(cx, cy, w, h, o);
  if (kind0 === 'wireless') return V4.wirelessShape(cx, cy, WIRELESS);
  if (kind0 === 'collector') return V4.collectorStation6(cx, cy, w, h, o);
  if (kind0 === 'turret' && TURRET_SHAPE[o.sub]) return TURRET_SHAPE[o.sub](cx, cy, w, h, o);
  if (kind0 === 'store' && o.dist && !o.mini && !o.hidden) {
    // 顶上放了物流配送器的储物仓：仓的外框照旧，配送器盖住仓顶（小型仓的包角让给配送器；大型仓两头照旧，配送器在正中），不写字
    const big = w > h * 1.5, d = `M${F3(cx - w / 2)} ${F3(cy - h / 2)}H${F3(cx + w / 2)}V${F3(cy + h / 2)}H${F3(cx - w / 2)}Z`;
    const base = big ? V2.factoryShape(kind0, cx, cy, w, h, { ...o, letter: '' }) : `<path d="${d}" fill="#112f52" stroke="${V3.LINE}" stroke-width="0.085" stroke-linejoin="miter"/>`;
    return withBand(base + V3.distShape(cx, cy, Math.min(w, h) - 0.1), 'store', cx, cy, w, h, o);
  }
  const kind = kind0 === 'generator' ? (o.sub ?? (w < 3 ? 'wind' : Math.abs(w - h) < 0.5 ? 'star' : 'thermal')) : kind0 === 'smelter' && o.letter === '罐' ? 'tank' : kind0;
  const M = kind === 'store' ? (w > h * 1.5 ? V2 : V1) : PICK[kind] ?? V2;
  return withBand(M.factoryShape(kind0, cx, cy, w, h, o), kind, cx, cy, w, h, o);
}
export const stationShape = V3.stationShape;
export const powerShape = V3.powerShape;
export const deviceShape = V3.deviceShape;
