// 建筑的朝向和碰撞体：规划器和独立检查（src/emit/check.js）共用。数在 src/gamedata.js（FACTORY_GEOMETRY 的 collider、colliderShift）。
import { factory } from '../gamedata.js';

/** 朝向（度，0 北、90 东，顺时针），取整到 0~359（蓝图里存的是浮点） */
export const yawOf = (b) => ((Math.round(b.yaw?.[0] ?? 0) % 360) + 360) % 360;

/** 建筑自己坐标里的偏移 [dx, dy] 转到蓝图里：转 90° 后是 (dy, −dx)（docs/game-rules.md「几何速查」的 yaw 约定） */
export const turnYaw = (yaw, [dx, dy]) => (yaw === 90 ? [dy, -dx] : yaw === 180 ? [-dx, -dy] : yaw === 270 ? [-dy, dx] : [dx, dy]);

// 碰撞体正好贴着算贴着：中心带小数偏移（对撞机往左 0.3）时相减会差一点点（128.7 − 119.7 = 8.999999999999986），比较时留这么多
export const BOX_EPS = 1e-6;

const COLLIDERS = new Map();
/**
 * 工厂碰撞体（docs/game-rules.md 第 35 条，游戏数据；间距实测见 gamedata.js）：itemId 的工厂中心在 (x, y)、朝向 yaw 时碰撞体的
 * 中心和宽高 { x, y, w, h }。碰撞体中心的偏移跟着朝向转，转 90° 时宽高对调
 */
export function colliderBox(itemId, yaw, x, y) {
  let c = COLLIDERS.get(itemId);
  if (!c) {
    const f = factory(itemId);
    c = { w: f.collider[0], h: f.collider[1], shift: f.colliderShift ?? [0, 0] };
    COLLIDERS.set(itemId, c);
  }
  const [sx, sy] = turnYaw(yaw, c.shift);
  return yaw % 180 ? { x: x + sx, y: y + sy, w: c.h, h: c.w } : { x: x + sx, y: y + sy, w: c.w, h: c.h };
}

/** 两个框（{ x, y, w, h }，中心和宽高）重叠：正好贴着不算 */
export const boxesOverlap = (a, b) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 - BOX_EPS && Math.abs(a.y - b.y) < (a.h + b.h) / 2 - BOX_EPS;

/** (x, y) 在框里（压在边上不算） */
export const inBox = (b, x, y) => Math.abs(b.x - x) < b.w / 2 - BOX_EPS && Math.abs(b.y - y) < b.h / 2 - BOX_EPS;
