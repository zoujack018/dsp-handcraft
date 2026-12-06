// 建筑素材终稿：按用户逐个点选的版本拼成。接口照 web/src/drawing.js。
// 第一版线稿：能量枢纽、微型聚变发电站、小型储物仓
// 第二版线稿：射线接收站、火力发电厂、人造恒星、大型储物仓、太阳能板、风力涡轮机
// 第三版及之后：熔炉、制造台（两种样式）、化工厂、物流站（四角停机坪 + 中心塔）、研究站（四柱 + 圆）、粒子对撞机（三圆咬合）、喷涂机（长机身）、原油精炼厂、分馏塔、储液罐、电磁轨道弹射器、垂直发射井、卫星配电站
import * as V1 from './parts/line-v1.mjs';
import * as V2 from './parts/line-v2.mjs';
import * as V3 from './parts/line-v3.mjs';
export { PAPER, LINE, FINE, FAINT, POWER } from './parts/line-v3.mjs';
const PICK = { smelter: V3, assembler: V3, exchanger: V1, fusion: V1, lab: V3, collider: V3, chemical: V3, receiver: V2, thermal: V2, star: V2, solar: V2, wind: V2, refinery: V3, fractionator: V3, ejector: V3, silo: V3, tank: V3 };
export function factoryShape(kind0, cx, cy, w, h, o) {
  const kind = kind0 === 'generator' ? (o.sub ?? (w < 3 ? 'wind' : Math.abs(w - h) < 0.5 ? 'star' : 'thermal')) : kind0 === 'smelter' && o.letter === '罐' ? 'tank' : kind0;
  const M = kind === 'store' ? (w > h * 1.5 ? V2 : V1) : PICK[kind] ?? V2;
  return M.factoryShape(kind0, cx, cy, w, h, o);
}
export const stationShape = V3.stationShape;
export const powerShape = V3.powerShape;
export const deviceShape = V3.deviceShape;
