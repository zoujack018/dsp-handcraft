// 物流站（行星内 2103、星际 2104 同一套口位）：口位规划器和独立检查共用；整站设置的范围出蓝图的都用。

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

/**
 * 物流站整站的设置（游戏里「物流站设置」那几项，蓝图里都有）：只留认识的、在游戏范围里的。单位同 codec 解出来的：
 * 最大充能功率 MW（星际站 30~300）、运输机最远路程 °（20~180）、运输船最远路程 光年（1~60，10000 是无限）、曲速启用路程 AU（0.5~60）、
 * 运输机 / 运输船起送量 %（1~100）、轨道采集器、翘曲器必备
 */
const STATION_RANGES = {
  ils: { workEnergyPerTick: [30, 300], tripRangeOfDrones: [20, 180], tripRangeOfShips: [1, 60], warpEnableDistance: [0.5, 60], deliveryAmountOfDrones: [1, 100], deliveryAmountOfShips: [1, 100] },
  pls: { workEnergyPerTick: [6, 60], tripRangeOfDrones: [20, 180], deliveryAmountOfDrones: [1, 100] },
};
export function stationSettings(x, type = 'ils') {
  const pls = type === 'pls' || type === 2103;
  const out = {};
  for (const [k, [lo, hi]] of Object.entries(STATION_RANGES[pls ? 'pls' : 'ils'])) {
    const v = Number(x?.[k]);
    if (k === 'tripRangeOfShips' && v === 10000) out[k] = v;
    else if (Number.isFinite(v) && v >= lo && v <= hi) out[k] = v;
  }
  if (!pls) for (const k of ['includeOrbitCollector', 'warperNecessary']) if (typeof x?.[k] === 'boolean') out[k] = x[k];
  return out;
}
