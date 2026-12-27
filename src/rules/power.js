// 供电设施：规划器、独立检查和各生成器共用。
import { POWER_OVER_Z, SUBSTATION_DISK, CELL_M } from '../gamedata.js';
import { turnYaw } from './geometry.js';

/** 电力感应塔、卫星配电站：cover 覆盖半径、link 连接距离是游戏里的米数（官方数据；按中心点判覆盖是实测，game-rules 第 9 条） */
export const POWER = {
  tesla: { name: '电力感应塔', itemId: 2201, model: 44, size: 1, cover: 10, link: 22 },
  substation: { name: '卫星配电站', itemId: 2212, model: 68, size: 3, cover: 26, link: 53 },
};
export const COVER_MARGIN = 0; // 覆盖：已实测，按中心点判，不扣余量
export const LINK_MARGIN = 0; // 连接：实测 17 格通、18 格不通，和 22 m ÷ 1.2566 = 17.5 一致，不扣（东西向的格宽见 plan/power.js 的 powerScale）
/** 覆盖半径与连接距离（格）：米数按赤道一格 CELL_M 折 */
export function powerReach(type, { cellM = CELL_M, coverMargin = COVER_MARGIN, linkMargin = LINK_MARGIN } = {}) {
  const s = POWER[type];
  return { cover: s.cover / cellM - coverMargin, link: s.link / cellM - linkMargin };
}

/**
 * 第 z 层的带子从供电设施 itemId 占的格头顶过会不会撞：电力感应塔 4.5 层、卫星配电站 5.5 层起能过
 * （实测，docs/game-rules.md 第 38 条，数在 gamedata.js 的 POWER_OVER_Z）；别的供电设施多高都撞
 */
export const beltHitsPower = (itemId, z) => z < (POWER_OVER_Z[itemId] ?? Infinity) - 1e-6;

/**
 * 第 z 层落在卫星配电站顶盘那一截高度里（4.18~5.27 层；顶盘 5.49 格见方、离地 6~7 m，实测 + 碰撞盒，第 38、41 条）：
 * 这一层的带子不能进顶盘够得着的范围（底座外那圈，赤道上离中心 2 格，按纬度区东西向更远，gamedata.js 的 diskReach）
 */
export const inDiskBand = (z) => z > SUBSTATION_DISK.lo && z < SUBSTATION_DISK.hi;

/**
 * 卫星配电站离工厂要再隔开的距离（实测，gamedata.js 的 substationPad 的 margin，工厂自己坐标里的左、右、下、上）
 * 按工厂朝向 yaw 转到蓝图里，加到工厂的框 b（{ x, y, w, h }）四边上：返回 { x0, x1, y0, y1 }。配电站 3×3 不能伸进这个框
 */
export function padByYaw(b, yaw, m) {
  const r = { x0: b.x - b.w / 2, x1: b.x + b.w / 2, y0: b.y - b.h / 2, y1: b.y + b.h / 2 };
  for (const [d, v] of [[[-1, 0], m.left], [[1, 0], m.right], [[0, -1], m.below], [[0, 1], m.above]]) {
    const [wx, wy] = turnYaw(yaw, d);
    if (wx < 0) r.x0 -= v;
    else if (wx > 0) r.x1 += v;
    else if (wy < 0) r.y0 -= v;
    else r.y1 += v;
  }
  return r;
}
