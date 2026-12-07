// 物流站（行星内 2103、星际 2104 同一套口位）：规划器和独立检查共用。

/**
 * 十二个站口（站朝向 0）：口那节带子相对站中心的格 (dx, dy)，口往外走的方向 (nx, ny)。左右两侧（3/4/5、9/10/11 号）antian 验证过，
 * 上下两侧（0/1/2、6/7/8 号）照逆时针编号推的（docs/game-rules.md 待确认第 1 条）
 */
export const STATION_PORTS = [
  { slot: 0, dx: 1, dy: 2, nx: 0, ny: 1 },
  { slot: 1, dx: 0, dy: 2, nx: 0, ny: 1 },
  { slot: 2, dx: -1, dy: 2, nx: 0, ny: 1 },
  { slot: 3, dx: -2, dy: 1, nx: -1, ny: 0 },
  { slot: 4, dx: -2, dy: 0, nx: -1, ny: 0 },
  { slot: 5, dx: -2, dy: -1, nx: -1, ny: 0 },
  { slot: 6, dx: -1, dy: -2, nx: 0, ny: -1 },
  { slot: 7, dx: 0, dy: -2, nx: 0, ny: -1 },
  { slot: 8, dx: 1, dy: -2, nx: 0, ny: -1 },
  { slot: 9, dx: 2, dy: -1, nx: 1, ny: 0 },
  { slot: 10, dx: 2, dy: 0, nx: 1, ny: 0 },
  { slot: 11, dx: 2, dy: 1, nx: 1, ny: 0 },
];
/** 口号 → [dx, dy]（站朝向 0） */
export const STATION_PORT_AT = Object.fromEntries(STATION_PORTS.map((p) => [p.slot, [p.dx, p.dy]]));
/** 口位是推断的那几个口（上下两侧） */
export const GUESSED_PORTS = new Set([0, 1, 2, 6, 7, 8]);
