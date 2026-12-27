// DSQ 无带流生成器（blueprint.js）用的数据：物品、建筑、几种工厂的占地和分拣器位置、电力感应塔位置。
// 改自 DSQ（戴森球计划量产量化计算器，github.com/122474363/DSQ）的 Scripts/blueprint.js，GPL-3.0；数原样照抄，只是从逻辑里拆出来
import { GAME_ITEM_IDS } from './ids.js';
import { SPRAY_LEVELS } from '../../gamedata.js';

/**
 * DSQ 的物品名 → { name, remark 中文名, iconId 游戏物品 ID }。DSQ 的配方表（src/beltless/input.js 拼的输入）用这些名字。
 * 下面每项是 [DSQ 名, 中文名]，只写一个的两个一样；ID 照 ids.js（DSQ 的 data.js）按中文名查，那边多出来的物品按中文名补在后面。
 * 增产剂带增产效果（extra_rate 额外产出、accelerate 加速），同 gamedata.js 的 SPRAY_LEVELS。
 * input.js 会往里加名字（同一种东西拆成运进来的和线上产的两份、喷涂用的那份增产剂），所以是可改的
 */
export const itemMap = {};
for (const row of [
  ['water', '水'], ['ironOre', '铁矿'], ['copperOre', '铜矿'], ['siliconOre', '硅石'], ['titaniumOre', '钛石'], ['coal', '煤矿'], ['ironIngot', '铁块'],
  ['titaniumIngot', '钛块'], ['energeticGraphite', '高级石墨'], ['diamond', '金刚石'], ['proliferatorMk1', '增产剂Mk.Ⅰ'], ['proliferatorMk2', '增产剂Mk.Ⅱ'],
  ['proliferatorMk3', '增产剂Mk.Ⅲ'], ['gear', '齿轮'], ['stone', '石矿'], ['oil', '原油'], ['refinedOil', '精炼油'], ['sulfuricAcid', '硫酸'],
  ['hydrogen', '氢'], ['hydrogenOutput', '氢'], ['fireIce', '可燃冰'], ['kimberliteOre', '金伯利矿石'], ['fractalSilicon', '分形硅石'],
  ['opticalGratingCrystal', '光栅石'], ['spiniformStalagmiteCrystal', '刺笋结晶'], ['unipolarMagnet', '单极磁石'], ['copperIngot', '铜块'],
  ['highPuritySilicon', '高纯硅块'], ['stoneBrick', '石材'], ['steel', '钢材'], ['titaniumAlloy', '钛合金'], ['glass', '玻璃'], ['titaniumGlass', '钛化玻璃'],
  ['prism', '棱镜'], ['crystalSilicon', '晶格硅'], ['magnet', '磁铁'], ['magneticCoil', '磁线圈'], ['electricMotor', '电动机'],
  ['electromagneticTurbine', '电磁涡轮'], ['superMagneticRing', '超级磁场环'], ['particleContainer', '粒子容器'], ['strangeMatter', '奇异物质'],
  ['circuitBoard', '电路板'], ['processor', '处理器'], ['quantumChip', '量子芯片'], ['microcrystallineComponent', '微晶元件'], ['planeFilter', '位面过滤器'],
  ['particleBroadband', '粒子带宽'], ['plasmaExciter', '电浆激发器'], ['photonCombiner', '光子合并器'], ['solarSail', '太阳帆'], ['deuterium', '重氢'],
  ['antimatter', '反物质'], ['criticalPhoton', '临界光子'], ['hydrogenFuelRod', '液氢燃料棒'], ['deuteriumFuelRod', '氘核燃料棒'],
  ['antimatterFuelRod', '反物质燃烧棒'], ['plastic', '塑料'], ['graphene', '石墨烯'], ['carbonNanotube', '碳纳米管'], ['organicCrystal', '有机晶体'],
  ['titaniumCrystal', '钛晶石'], ['casimirCrystal', '卡西米尔晶片'], ['gravitonLens', '引力透镜'], ['spaceWarper', '空间翘曲器'],
  ['annihilationConstraintSphere', '湮灭约束球'], ['thruster', '推进器'], ['reinforcedThruster', '加力推进器'], ['logisticDrone', '物流运输机'],
  ['logisticVessel', '星际物流运输机'], ['frameMaterial', '框架材料'], ['dysonSphereComponent', '戴森球组件'], ['smallCarrierRocket', '小型运载火箭'],
  ['foundation', '地基'], ['conveyorBeltMk1', '传送带'], ['conveyorBeltMk2', '高速传送带'], ['conveyorBeltMk3', '极速传送带'], ['sorterMk1', '分拣器'],
  ['sorterMk2', '高速分拣器'], ['sorterMk3', '极速分拣器'], ['sorterMk4', '集装分拣器'], ['splitter', '四向分流器'], ['autoPiler', '自动集装机'],
  ['trafficMonitor', '流速监测器'], ['sprayCoater', '喷涂机'], ['storageMk1', '小型储物仓'], ['storageMk2', '大型储物仓'], ['storageTank', '储液灌'],
  ['assemblingMachineMk1', '制作台Mk.Ⅰ'], ['assemblingMachineMk2', '制作台Mk.Ⅱ'], ['assemblingMachineMk3', '制作台Mk.Ⅲ'], ['teslaTower', '电力感应塔'],
  ['wirelessPowerTower', '无线输电塔'], ['satelliteSubstation', '卫星配电站'], ['windTurbine', '风力涡轮机'], ['thermalPowerPlant', '火力发电机'],
  ['miniFusionPowerPlant', '微型聚变发电站'], ['geothermalPowerStation', '地热发电站'], ['miningMachine', '采矿机'], ['advancedMiningMachine', '大型采矿机'],
  ['waterPump', '抽水机'], ['arcSmelter', '电弧熔炉'], ['planeSmelter', '位面熔炉'], ['oilExtractor', '原油萃取站'], ['oilRefinery', '原油精炼厂'],
  ['chemicalPlant', '化工厂'], ['fractionator', '分馏塔'], '量子化工厂', '太阳能板', '蓄电池', '蓄电池满', '电磁轨道弹射器', '射线接收站', '垂直发射井',
  ['energyExchanger', '能量枢纽'], '微型粒子对撞机', '人造恒星', '物流配送器', '行星内物流运输站', '星际物流运输站', '轨道采集器', ['lab', '矩阵研究站'], '蓝矩阵', '红矩阵', '黄矩阵', '紫矩阵',
  '绿矩阵', '宇宙矩阵', '配送运输机', '燃烧单元', '爆破单元', '晶石爆破单元', '机枪弹箱', '钛化弹箱', '超合金弹箱', '导弹组', '超音速导弹组', '引力导弹组', '炮弹组', '高爆炮弹组', '晶石炮弹组', '原型机',
  '精准无人机', '攻击无人机', '护卫舰', '驱逐舰', '等离子胶囊', '反物质胶囊', '重组式制造台', '自演化研究站', '负熵熔炉', '高斯机枪塔', '导弹防御塔', '聚爆加农炮', '高频激光塔', '磁化电浆炮', '战场分析基站', '信号塔',
  '行星护盾发生器', '动力引擎', '奇异湮灭燃料棒', '黑雾矩阵', '硅基神经元', '物质重组器', '核心素', '负熵奇点', '能量碎片', '干扰胶囊', '压制胶囊', '近程电浆炮', '干扰塔',
]) {
  const [name, remark] = typeof row === 'string' ? [row, row] : row;
  itemMap[name] = { name, remark };
}
itemMap.templateItem = { name: 'templateItem', iconId: 0, remark: '模板' };
for (const s of SPRAY_LEVELS) if (s) Object.assign(itemMap[`proliferatorMk${s.level}`], { extra_rate: s.extra, accelerate: s.speed });
for (const k in itemMap) if (GAME_ITEM_IDS[itemMap[k].remark]) itemMap[k].iconId = GAME_ITEM_IDS[itemMap[k].remark];
for (const name in GAME_ITEM_IDS) if (!itemMap[name]) itemMap[name] = { name, iconId: GAME_ITEM_IDS[name], remark: name };

/** 生产建筑的大类：决定占地、分拣器槽位、电力感应塔放哪 */
export const CATEGORY = { smelter: 0, assembling: 1, plant: 2, refinery: 3, collider: 4, lab: 5 };
const C = CATEGORY;

/**
 * DSQ 的建筑名 → 建筑。生产建筑：productionSpeed 速度倍数、category 大类、slotMaxIndex 分拣器从第几号槽往下接；
 * 分拣器带 sortingSpeed（每秒几个），带子带 transportSpeed（每秒几个；三级带的这个数生成时可能改成 28，见 blueprint.js 的 init）。
 * remark 是 DSQ 原来的写法（页面的外语词典照这些字翻）
 */
export const buildingMap = {};
for (const [name, remark, itemId, modelIndex, productionSpeed, category, slotMaxIndex] of [
  ['arcSmelter', '电弧熔炉', 2302, 62, 1, C.smelter, 7],
  ['planeSmelter', '位面熔炉', 2315, 194, 2, C.smelter, 7],
  ['负熵熔炉', '负熵熔炉', 2319, 457, 3, C.smelter, 7],
  ['assemblingMachineMk1', '制造台Mk.I', 2303, 65, 0.75, C.assembling, 8],
  ['assemblingMachineMk2', '制造台MkⅡ', 2304, 66, 1, C.assembling, 8],
  ['assemblingMachineMk3', '制造台Mk.III', 2305, 67, 1.5, C.assembling, 8],
  ['重组式制造台', '重组式制造台', 2318, 456, 3, C.assembling, 8],
  ['chemicalPlant', '化工厂', 2309, 64, 1, C.plant, 6],
  ['量子化工厂', '量子化工厂', 2317, 376, 2, C.plant, 6],
  ['oilRefinery', '原油精炼厂', 2308, 63, 1, C.refinery, 5],
  ['微型粒子对撞机', '粒子对撞机', 2310, 69, 1, C.collider, 8],
  ['lab', '矩阵研究站', 2901, 70, 1, C.lab, 11],
  ['自演化研究站', '自演化研究站', 2902, 455, 3, C.lab, 11],
])
  buildingMap[name] = { remark, name, itemId, modelIndex, productionSpeed, category, slotMaxIndex };
buildingMap.lab.height = 3; // 研究站一层多高（叠起来时往上摞）
buildingMap.自演化研究站.height = 3;
Object.assign(buildingMap, {
  sorterMk1: { name: 'sorterMk1', itemId: 2011, modelIndex: 41, sortingSpeed: 1.5, remark: '分拣器MK.I' },
  sorterMk3: { name: 'sorterMk3', itemId: 2013, modelIndex: 43, sortingSpeed: 6, remark: '分拣器MK.Ⅲ' },
  sorterMk4: { name: 'sorterMk4', itemId: 2014, modelIndex: 483, sortingSpeed: 120, remark: '分拣器MK.Ⅳ' },
  conveyorBeltMk1: { name: 'conveyorBeltMk1', itemId: 2001, modelIndex: 35, transportSpeed: 6, remark: '传送带MK.I' },
  conveyorBeltMK3: { name: 'conveyorBeltMK3', itemId: 2003, modelIndex: 37, transportSpeed: 30, remark: '传送带MK.Ⅲ' },
  sprayCoater: { remark: '喷涂机', name: 'sprayCoater', itemId: 2313, modelIndex: 120 },
  teslaTower: { remark: '电力感应塔', name: 'teslaTower', itemId: 2201, modelIndex: 44 },
  satelliteSubstation: { remark: '卫星配电站', name: 'satelliteSubstation', itemId: 2212, modelIndex: 68 },
  templateBuilding: { name: 'templateBuilding', itemId: 0, modelIndex: 0, remark: '模板' },
});

/**
 * 一台生产建筑连同它的分拣器占的地：area 面积、x 宽、y 高，centerPoint 中心到下、右、上、左边的格数，yaw 朝向。
 * 熔炉只进出两样东西时窄一格；精炼厂、对撞机有紧凑排法（赤道带用，高纬度可能撞）。每次返回新的一份（yaw 数组会挂到建筑上）
 */
const box = (area, x, y, centerPoint, yaw = [0, 0]) => () => ({ area, x, y, centerPoint: [...centerPoint], yaw: [...yaw] });
const FOOTPRINT = {
  [C.smelter]: { narrow: box(12, 3, 4, [2, 1, 1, 1]), wide: box(16, 4, 4, [2, 2, 1, 1]) },
  [C.assembling]: { wide: box(16, 4, 4, [2, 2, 1, 1]) },
  [C.plant]: { wide: box(48, 8, 6, [2, 4, 3, 3]) },
  [C.refinery]: { compact: box(30, 7, 5, [2, 3, 2, 3], [90, 90]), wide: box(40, 8, 5, [2, 3, 2, 4], [90, 90]) },
  [C.collider]: { compact: box(66, 11, 6, [3, 5, 2, 5]), wide: box(77, 11, 7, [3, 5, 3, 5]) },
  [C.lab]: { wide: box(42, 7, 6, [3, 3, 2, 3]) },
};
/** category 大类、ioCount 进出几样东西、compact 紧凑排法 */
export function footprint(category, ioCount, compact) {
  const f = FOOTPRINT[category];
  if (!f) throw new Error(`不认识的生产建筑大类：${category}`);
  if (f.narrow && ioCount <= 2) return f.narrow();
  if (f.compact && compact) return f.compact();
  return f.wide();
}

/**
 * 分拣器放在哪：大类 → 槽号 → [第一头 dx, dy, 第二头 dx, dy, 朝向的算法, 底朝向]（相对建筑中心，格）。
 * 朝向（rotate 0 出货、1 进货）：'a' 是 (底 + rotate×180) % 360，'b' 是 底 + (rotate×180) % 360（进货时可以到 360），
 * 'c' 是对撞机西边那三个槽，两头的朝向 DSQ 写得不一样（第二头乘的是 270），照抄。研究站的分拣器跟着那一层的高度，别的在地面
 */
const S = (dx0, dy0, dx1, dy1, kind, base) => ({ d: [dx0, dy0, dx1, dy1], kind, base });
const FURNACE_SLOTS = {
  8: S(-0.9, -1, -0.9, -2, 'a', 180),
  7: S(0, -1, 0, -2, 'a', 180),
  6: S(0.9, -1, 0.9, -2, 'a', 180),
  5: S(1, -0.8, 2, -0.8, 'a', 90),
  4: S(1, 0, 2, 0, 'a', 90),
  3: S(1, 0.8, 2, 0.8, 'a', 90),
};
const SLOTS = {
  [C.smelter]: FURNACE_SLOTS,
  [C.assembling]: FURNACE_SLOTS,
  [C.plant]: {
    6: S(-0.8, -1, -0.8, -2, 'a', 180),
    5: S(0, -1, 0, -2, 'a', 180),
    4: S(0.8, -1, 0.8, -2, 'a', 180),
    3: S(1.6, -1, 1.6, -2, 'a', 180),
    2: S(0.8, 2, 0.8, 3, 'a', 0),
    1: S(0, 2, 0, 3, 'a', 0),
    0: S(-0.8, 2, -0.8, 3, 'a', 0),
  },
  [C.refinery]: {
    8: S(-3, -1, -4, -1, 'a', 270),
    7: S(-3, 0, -4, 0, 'a', 270),
    6: S(-3, 1, -4, 1, 'a', 270),
    5: S(-0.8, 1, -0.8, 2, 'a', 0),
    4: S(0, 1, 0, 2, 'a', 0),
    3: S(0.8, 1, 0.8, 2, 'a', 0),
    2: S(0.8, -1, 0.8, -2, 'b', 180),
    1: S(0, -1, 0, -2, 'b', 180),
    0: S(-0.8, -1, -0.8, -2, 'b', 180),
  },
  [C.collider]: {
    8: S(-0.8, -2, -0.8, -3, 'b', 180),
    7: S(-1.6, -2, -1.6, -3, 'b', 180),
    6: S(-2.4, -2, -2.4, -3, 'b', 180),
    5: S(-4, -1, -5, -1, 'c', 270),
    4: S(-4, 0, -5, 0, 'c', 270),
    3: S(-4, 1, -5, 1, 'c', 270),
    2: S(-2.4, 2, -2.4, 3, 'a', 0),
    1: S(-1.6, 2, -1.6, 3, 'a', 0),
    0: S(-0.8, 2, -0.8, 3, 'a', 0),
  },
  [C.lab]: {
    11: S(2, 0.8, 3, 0.8, 'b', 90),
    10: S(2, 0, 3, 0, 'b', 90),
    9: S(2, -0.8, 3, -0.8, 'b', 90),
    8: S(0.8, -2, 0.8, -3, 'b', 180),
    7: S(0, -2, 0, -3, 'b', 180),
    6: S(-0.8, -2, -0.8, -3, 'b', 180),
    5: S(-2, -0.8, -3, -0.8, 'b', 270),
    4: S(-2, 0, -3, 0, 'b', 270),
    3: S(-2, 0.8, -3, 0.8, 'b', 270),
  },
};
// 偏移是 0 的那一维照原样（不加 0：-0 加 0 会变成 0）
const shift = (v, d) => (d === 0 ? v : v + d);
/**
 * 建筑中心 at 的第 slot 号槽上那根分拣器的两头和朝向：{ offset: [起点, 终点], yaw: [两头] }；rotate 1（进货）时两头对调。
 * 原来写成六大段 switch，这里查表，每个数的算法照原来的
 */
export function sorterPlace(at, category, slot, rotate = 0) {
  const s = SLOTS[category]?.[slot];
  if (!s) throw new Error(`分拣器槽位不对：大类 ${category} 第 ${slot} 号`);
  const z = category === C.lab ? at.z : 0;
  const [dx0, dy0, dx1, dy1] = s.d;
  const offset = [
    { x: shift(at.x, dx0), y: shift(at.y, dy0), z },
    { x: shift(at.x, dx1), y: shift(at.y, dy1), z },
  ];
  const turn = rotate * 180;
  const yaw =
    s.kind === 'a' ? [(s.base + turn) % 360, (s.base + turn) % 360]
    : s.kind === 'b' ? [s.base + (turn % 360), s.base + (turn % 360)]
    : [s.base + (turn % 360), s.base + ((rotate * 270) % 360)];
  if (rotate === 1) offset.reverse();
  return { offset, yaw };
}

/** 电力感应塔放在建筑中心的哪儿 [dx, dy]，distance 这种建筑在一行里占多宽（攒够间隔才放一座） */
const TESLA = {
  [C.smelter]: [-1, -2, 3],
  [C.assembling]: [2, -2, 3],
  [C.plant]: [3, -2, 7],
  [C.refinery]: [-3, -2, 7],
  [C.collider]: [1, -3, 10],
  [C.lab]: [3, -3, 6],
};
export function teslaPlace(at, category) {
  const [dx, dy, distance] = TESLA[category];
  return { offset: { x: at.x + dx, y: at.y + dy, z: 0 }, distance };
}
