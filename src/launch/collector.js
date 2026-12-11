// 轨道采集器（2105，模型 117）：气态巨星赤道一整圈，按台数均匀放。不用带子、物流站，不走排产线的搜索。
//
// 气态巨星的格子：PlanetGen 里气态巨星 radius 80、scale 10，realRadius 800 m；格子 PlanetAuxData.mainGrid 的 segment = (int)(80/4 + 0.1)·4 = 80，
//   赤道东西一圈 DetermineLongitudeSegmentCount(0, 80) = segmentTable[80] = 80 段 × 5 = 400 格（一格 0.9°，地面上约 12.6 m）。
//   蓝图的格子坐标贴的时候按当地星球的 segment 换成经纬度（BlueprintUtils.RefreshBuildPreview），所以同一张图在气态巨星上一格是 0.9°。
// 能不能贴：不能。气态巨星上整个蓝图功能用不了（打开粘贴工具就把蓝图模式关掉，BuildTool_BlueprintPaste.DetermineActive、PlayerController；
//   game-rules 第 64 条，2026/12/11 用户实测「气态行星无法使用蓝图」）。以前这里写的「能用」是错的。所以这一项不给蓝图（MANUAL），
//   只给台数、位置示意和采集速度，玩家照图手放；蓝图字符串照旧生成，独立检查、模型、画图都照它（下面的间距、赤道、高度照游戏代码，手放时一样管用）。
//   采集器要 planet.gasItems 不空，岩石星球上报「超出建造范围」（BuildTool_Click 的 isCollectStation 那段）。
// 赤道：同一段里 cursorTarget（鼠标所在、对齐过格子的那一点）的 y 超出 ±0.1 m 就报「采集器只能在赤道上搭建」。看的是鼠标，不是每台的位置，
//   所以图只有一行、鼠标点在这一行（cursorOffset.y = 0），贴的时候鼠标对准赤道，整圈就都在赤道上（RecalculateCursorPos 在只有一行时任何锚点都不挪行）。
// 间距：采集器是星际站（prefab isStellar），两座星际站的位置（lpos，三维直线距离）平方 < 14297 报「运输站相隔太近」，即 119.57 m；
//   贴蓝图时图里的站两两之间也查（bpPool 那一圈）。
// 高度：手放的采集器抬高 0.025 × realRadius，在半径 820 m 处（BuildTool_Click）；蓝图里高度 z 贴的时候是 |lpos| = z × 4/3 + 0.2 + realRadius
//   （BlueprintUtils.RefreshBuildPreview，复制时反过来算），所以写 z = (820 − 800.2) × 3/4 = 14.85，和游戏里复制出来的一样。
//   半径 820 处隔 10 格（9°）直线 128.6 m 够、隔 9 格 115.8 m 不够，所以一圈最多 400 / 10 = 40 台（按 800.2 算也是 40）。
// 采集速度：PlanetTransport 建站时 collectionPerTick = gasSpeed / 60 × collectSpeed × (1 − W / (collectSpeed × H / 60))，
//   每帧再乘开采速度科技的系数 (m·H − C) / (H − C)（C = W × 60 / collectSpeed）。collectSpeed 8、W 500000 J/帧（30 MW）
//   （data/Vanilla.json 的 Speed、WorkEnergyPerTick，Martin-Pitt/dsp-prod-ratios items.json 的 collectSpeed 8）；H = Σ 热值 × gasSpeed（gasTotalHeat）。
//   化简：每台每秒采第 i 种 = gasSpeed_i × (8m − 30 MW / H)。gasSpeed 就是星球信息里「可采集 xx /s」那个数（UIPlanetDetail）。
// 不接电：采集器的 prefab 没有耗电（items.json 工作功率 0 W），那 30 MW 从采到的气里扣（上式）。
import { toStr, fromStr } from '../vendor/codec/parser.js';
import { GAME_VERSION } from '../gamedata.js';

const COLLECTOR = 2105;
const COLLECTOR_MODEL = 117;
export const GAS_RADIUS = 800; // 气态巨星 realRadius（m）
export const GAS_SEGMENT = 80; // 气态巨星的格子 segment
/** 气态巨星上游戏不能用蓝图（第 64 条，12/11 实测）：网页这一项不给蓝图，照图手放 */
export const MANUAL = '气态巨星上游戏不能用蓝图，照图手放。';
export const GAS_RING = GAS_SEGMENT * 5; // 赤道一圈几格（400）
const CELL_RAD = (2 * Math.PI) / GAS_RING;
const LIFT_R = GAS_RADIUS * 1.025; // 采集器所在半径（m）
/** 蓝图里采集器的高度 z：贴的时候 |lpos| = z × 4/3 + 0.2 + realRadius */
export const COLLECTOR_Z = (LIFT_R - GAS_RADIUS - 0.2) * 0.75;
/** 两座星际站中心直线距离下限（m） */
export const COLLECTOR_GAP_M = Math.sqrt(14297);
/** 半径 r 处东西隔 g 格的直线距离（m） */
const chord = (g, r = LIFT_R) => 2 * r * Math.sin((g * CELL_RAD) / 2);
/** 相邻两台至少隔几格（10） */
export const COLLECTOR_PITCH = (() => {
  let g = 1;
  while (chord(g) < COLLECTOR_GAP_M) g++;
  return g;
})();
/** 一圈最多几台（40） */
export const MAX_COLLECTORS = Math.floor(GAS_RING / COLLECTOR_PITCH);
export const COLLECT_SPEED = 8; // 采集倍数
export const COLLECTOR_FUEL_MW = 30; // 自己烧掉的
/** 气的热值（MJ）：Martin-Pitt/dsp-prod-ratios items.json heatValue */
export const GAS_HEAT_MJ = { 1120: 9, 1121: 9, 1011: 4.8 };

/**
 * 一台轨道采集器每秒采多少。gas：[{ item, speed }]（speed 是星球信息里「可采集」那个 /s 数，item 是物品 ID，热值按 GAS_HEAT_MJ，
 * 也可直接给 heat（MJ））；mining 开采速度科技的倍数（100% = 1）。返回 [{ item, perSec }]；气太稀、烧的比采的多时都是 0（游戏报「采集器能量不足」）。
 */
export function collectorRate(gas, { mining = 1 } = {}) {
  const H = gas.reduce((s, g) => s + (g.heat ?? GAS_HEAT_MJ[g.item] ?? 0) * g.speed, 0); // MW
  const k = H > COLLECTOR_FUEL_MW / COLLECT_SPEED ? COLLECT_SPEED * mining - COLLECTOR_FUEL_MW / H : 0;
  return gas.map((g) => ({ item: g.item, perSec: Math.max(0, g.speed * k) }));
}

/** n 台在一圈 400 格上的 x（第 k 台 ⌊400k/n⌋，相邻隔 ⌊400/n⌋ 或多 1 格，首尾绕回来也一样） */
const ringXs = (n) => Array.from({ length: n }, (_, k) => Math.floor((k * GAS_RING) / n));

/**
 * 轨道采集器整圈。count 台数（不给按一圈最多）；超过上限、不是正整数抛错。返回一张一行、绕气态巨星赤道一整圈的图。
 */
export function collectorRing({ count = null, title } = {}) {
  const n = count == null ? MAX_COLLECTORS : Number(count);
  if (!Number.isInteger(n) || n < 1) throw new Error(`轨道采集器台数要是 1 到 ${MAX_COLLECTORS} 的整数。`);
  if (n > MAX_COLLECTORS) throw new Error(`轨道采集器一圈最多 ${MAX_COLLECTORS} 台。`);
  const xs = ringXs(n);
  const B = xs.map((x, i) => ({
    index: i, areaIndex: 0,
    localOffset: [{ x, y: 0, z: COLLECTOR_Z }, { x, y: 0, z: COLLECTOR_Z }],
    yaw: [0, 0], tilt: 0, pitch: 0, tilt2: 0, pitch2: 0,
    itemId: COLLECTOR, modelIndex: COLLECTOR_MODEL,
    outputObjIdx: -1, inputObjIdx: -1, outputToSlot: 0, inputFromSlot: 0, outputFromSlot: 0, inputToSlot: 0, outputOffset: 0, inputOffset: 0,
    recipeId: 0, filterId: 0, parameters: null, // 游戏复制采集器也不带设置（BuildingParameters：isCollectStation 时 parameters = null）
  }));
  const width = xs[n - 1] + 1;
  const height = 1;
  const gap = n > 1 ? Math.floor(GAS_RING / n) : GAS_RING;
  const bp = {
    header: {
      layout: 10,
      icons: [COLLECTOR, 0, 0, 0, 0],
      time: new Date(),
      gameVersion: GAME_VERSION,
      shortDesc: title ?? `轨道采集器 ${n} 台`,
      desc: `轨道采集器 ${n} 台，绕气态巨星赤道一整圈。dsp-handcraft 生成`,
    },
    version: 2,
    cursorOffset: { x: Math.floor(width / 2), y: 0 },
    cursorTargetArea: 0,
    dragBoxSize: { x: width, y: height },
    primaryAreaIdx: 0,
    // areaSegments 写气态巨星赤道的段数（游戏在气态巨星上复制时写的就是它）；只有一块区域时贴的时候不看
    areas: [{ index: 0, parentIndex: -1, tropicAnchor: 0, areaSegments: GAS_SEGMENT, anchorLocalOffset: { x: 0, y: 0 }, size: { x: width, y: height } }],
    buildings: B,
  };
  const notes = [
    MANUAL,
    `共 ${n} 台，绕赤道一整圈；一圈最多 ${MAX_COLLECTORS} 台。`,
    '只能放在赤道上。',
    `相邻两台隔 ${COLLECTOR_PITCH} 格，再近游戏不让放。`,
    '不用接电。',
  ];
  const use = {
    text: [
      '每台采多少看这颗星。',
      '星球信息里「可采集」那个数，乘 8 再扣一点，就是一台每秒采的。',
      '扣的那点是采集器自己烧掉的气。',
      '开采速度科技越高，采得越多。',
    ],
    formula: '每台每秒采第 i 种 = 可采集速度_i ×（8 × 开采速度倍数 − 30 MW ÷ Σ 热值_j × 可采集速度_j）；热值 氢、重氢 9 MJ，可燃冰 4.8 MJ',
    source: '游戏代码 PlanetTransport（collectionPerTick、collectSpeedRate）、UIPlanetDetail（「可采集」显示 gasSpeeds）；数据 data/Vanilla.json（Speed 8、WorkEnergyPerTick 500000）、Martin-Pitt/dsp-prod-ratios items.json（collectSpeed 8、热值）',
  };
  const legend = `图中是轨道采集器（画成方块），一行 ${n} 台绕赤道一整圈，没有带子、物流站。`;
  return { str: toStr(bp), manual: MANUAL, bp, width, height, units: n, count: n, max: MAX_COLLECTORS, gap, copies: 1, notes, use, legend, spray: 0, proPerMin: 0, power: '', station: null, sorter: 2013 };
}

/**
 * 轨道采集器整圈的独立检查：只读蓝图字符串。只有轨道采集器（全息信标不算）；只有一块区域；图宽不超过一圈 400 格；
 * 都在同一行、就是鼠标那一行（贴的时候鼠标对准赤道，这一行就在赤道上）；高度和手放的一样（半径 820 m）；
 * 按一圈 400 格绕回来，相邻两台（含首尾）在它们实际的半径上直线距离不小于 119.57 m；台数不超过 40。
 */
export function checkCollectorRing(str) {
  const bp = fromStr(str.trim());
  const errors = [];
  const err = (m) => errors.length < 100 && errors.push(m);
  const B = bp.buildings.filter((b) => b.itemId !== 2401);
  const other = B.filter((b) => b.itemId !== COLLECTOR);
  if (other.length) err(`有 ${other.length} 座不是轨道采集器的建筑`);
  const C = B.filter((b) => b.itemId === COLLECTOR);
  if (!C.length) err('没有轨道采集器');
  if (C.length > MAX_COLLECTORS) err(`轨道采集器 ${C.length} 台，一圈最多 ${MAX_COLLECTORS} 台`);
  if (bp.areas.length !== 1) err(`有 ${bp.areas.length} 块区域，只该有 1 块`);
  if (bp.dragBoxSize.x > GAS_RING) err(`图宽 ${bp.dragBoxSize.x} 格，气态巨星赤道一圈只有 ${GAS_RING} 格`);
  const row = bp.cursorOffset.y;
  const R = (b) => b.localOffset[0].z * (4 / 3) + 0.2 + GAS_RADIUS;
  for (const b of C) {
    const p = b.localOffset[0];
    if (p.x < 0 || p.y < 0 || p.x >= bp.dragBoxSize.x || p.y >= bp.dragBoxSize.y) err(`轨道采集器 ${b.index} 在 (${p.x},${p.y})，超出 ${bp.dragBoxSize.x}×${bp.dragBoxSize.y}`);
    if (p.y !== row) err(`轨道采集器 ${b.index} 在第 ${p.y} 行，鼠标在第 ${row} 行：鼠标对准赤道时它不在赤道上`);
    if (!Number.isInteger(p.x)) err(`轨道采集器 ${b.index} 的 x = ${p.x} 不在格点上`);
    if (Math.abs(R(b) - LIFT_R) > 0.05) err(`轨道采集器 ${b.index} 贴下去在半径 ${R(b).toFixed(2)} m，手放的在 ${LIFT_R} m`);
  }
  const S = [...C].sort((a, b) => a.localOffset[0].x - b.localOffset[0].x);
  if (S.length > 1) {
    for (let i = 0; i < S.length; i++) {
      const a = S[i];
      const b = S[(i + 1) % S.length];
      const g = i + 1 < S.length ? b.localOffset[0].x - a.localOffset[0].x : b.localOffset[0].x + GAS_RING - a.localOffset[0].x;
      // 两台不同高时三维直线距离：两点在各自半径上、夹角 g 格
      const ra = R(a), rb = R(b), t = g * CELL_RAD;
      const d = Math.sqrt(ra * ra + rb * rb - 2 * ra * rb * Math.cos(t));
      if (d < COLLECTOR_GAP_M - 1e-6) err(`轨道采集器 ${a.index} 和 ${b.index} 东西隔 ${g} 格，相距 ${d.toFixed(1)} m，不到 ${COLLECTOR_GAP_M.toFixed(2)} m（运输站相隔太近）`);
    }
  }
  return { ok: errors.length === 0, errors, stats: { units: C.length } };
}

/**
 * 蓝图生成器画图用的模型（字段同 windModel）：一行采集器、字母 A。图只有一行，采集器本身约 6.5 格见方，
 * 所以画图时把模型的高算成 7 行、采集器中心放在第 3 行（只影响画图，不影响蓝图）。
 */
export function collectorModel(r) {
  const xs = r.bp.buildings.filter((b) => b.itemId === COLLECTOR).map((b) => Math.round(b.localOffset[0].x)).sort((a, b) => a - b);
  const rows = [{ cy: 3, groups: [{ id: 'c0', letter: 'A', item: '轨道采集器', factory: '轨道采集器', kind: 'collector', w: 6.5, h: 6.5, dy: 0, count: xs.length, centers: xs, below: 1, above: 1 }] }];
  return { width: r.width, height: 7, rotated: false, origin: { x: 0, y: 0 }, rows, items: {}, segments: [], legs: [], sorters: [], power: null, stations: [], stubs: [], routes: [], devices: [], streets: [], trunk: null };
}
