// 消耗页各阵列的规格（用电、每台多少 MW、五种炮、三种发电建筑和燃料）：网页后台线程一开就要（左栏列选项、预告用电），
// 而排阵列的代码（同目录别的文件）网站上用到才下载（web/src/parts.js），所以这些数单独放在这里。
// 各文件照旧从自己那儿导出同名的（ejector.js 的 WORK_MW、turret.js 的 TURRETS……），命令行和测试不用改。

// 电磁轨道弹射器（ejector.js）
export const EJECTOR_WORK_MW = 1.8; // 工作功率（30000 J/帧）
export const EJECTOR_IDLE_MW = 0.06;
// 垂直发射井（silo.js）
export const SILO_WORK_MW = 18; // 工作功率（300000 J/帧）
export const SILO_IDLE_MW = 0.06;
// 射线接收站（receiver.js）
export const RECEIVER_WORK_MW = 0; // 接收站出光子时不发电也不耗电
export const RECEIVER_IDLE_MW = 0;
// 太阳能环（solar.js）：每圈 333 块，按整圈平均出力折算目标
export const PANELS_PER_RING = Math.floor(1000 / 3);
export const MAX_SOLAR_ROWS = 39;
export const PANEL_MW = 0.36;
export const RING_AVG = 0.546;

// 风力涡轮机（wind.js）
export const WIND_MW = 0.3;
// 能量枢纽（exchanger.js）
export const EXCHANGER_MW_PER = 54; // 每台放电
export const EXCHANGER_PER_MIN = 6; // 每台每分钟进 6 个满的、出 6 个空的
export const EXCHANGER_WORK_MW = 0; // 能量枢纽放电不耗电（它在往电网送电）
export const EXCHANGER_IDLE_MW = 0;
// 无线输电塔（grid.js）
export const POLE_WORK_MW = 4.8;
export const POLE_IDLE_MW = 0.09;

// 喷增产剂（common.js，各阵列共用）
/** 喷增产剂：速度、工作功率的倍数（Mk.I/II/III 加速 25/50/100%，耗电 +30/70/150%） */
export const SPRAY = [
  { name: '不喷', speed: 1, power: 1 },
  { name: '增产剂 Mk.I', speed: 1.25, power: 1.3 },
  { name: '增产剂 Mk.II', speed: 1.5, power: 1.7 },
  { name: '增产剂 Mk.III', speed: 2, power: 2.5 },
];

// 炮阵（turret.js）
/**
 * 五种炮（TurretDesc、PowerDesc、SlotConfig、建造盒）：model 模型号（物品表 ModelIndex），ammo 吃的弹药（第一种最低档，默认），
 * fire 每秒发数，workMW / idleMW 开火 / 待机用电，vs 手放时的攻击设置（BuildTool_Click：vsCaps，带轨道和太空的 &= 207，加农炮 &= 11），
 * caps 能打哪几层（vsCaps），line 骑带线沿线半长（m，3 × addonAreaSize.z），boxes 建造盒（朝向 0，格；y 北，z 高）
 */
export const TURRETS = {
  3001: {
    id: 3001, model: 374, name: '高斯机枪塔', ammo: [1601, 1602, 1603], fire: 6, workMW: 0.21, idleMW: 0.009, caps: 15, vs: 15, line: 3.774,
    boxes: [{ x: 0, y: 0, hx: 1.5518, hy: 1.5518, z0: -0.0397, z1: 3.5413 }],
  },
  3002: {
    id: 3002, model: 373, name: '高频激光塔', ammo: [], fire: 0, workMW: 3, idleMW: 0.12, caps: 15, vs: 15, line: 0,
    boxes: [
      { x: 0, y: 0.1989, hx: 1.5916, hy: 2.1487, z0: 1.5916, z1: 5.7298 },
      { x: 0, y: 0.1989, hx: 2.1487, hy: 1.5916, z0: 1.5916, z1: 5.7298 },
      { x: 0, y: 0, hx: 1.1937, hy: 1.3131, z0: -0.4376, z1: 1.5518 },
    ],
  },
  3003: {
    id: 3003, model: 375, name: '聚爆加农炮', ammo: [1604, 1605, 1606], fire: 1, workMW: 0.75, idleMW: 0.03, caps: 15, vs: 11, line: 7.548,
    boxes: [
      { x: 0, y: -0.7958, hx: 0.7958, hy: 3.0638, z0: 2.7456, z1: 3.9392 },
      { x: 0, y: -0.7958, hx: 3.0638, hy: 0.7958, z0: 2.7456, z1: 3.9392 },
      { x: 0, y: 1.6314, hx: 2.3078, hy: 1.2335, z0: -0.3183, z1: 0.6367 },
      { x: 0, y: -1.6314, hx: 2.3078, hy: 1.2335, z0: -0.3183, z1: 0.6367 },
      { x: 0, y: -0.4775, hx: 1.9895, hy: 1.1937, z0: 0.6367, z1: 2.7057 },
    ],
  },
  3004: {
    id: 3004, model: 408, name: '磁化电浆炮', ammo: [1607, 1608], fire: 1, workMW: 1.68, idleMW: 0.084, caps: 240, vs: 192, line: 7.548,
    boxes: [
      { x: 0, y: 0, hx: 0.7958, hy: 4.7748, z0: 3.979, z1: 5.5706 },
      { x: 0, y: 0, hx: 4.7748, hy: 0.7958, z0: 3.979, z1: 5.5706 },
      { x: 0, y: 0, hx: 3.223, hy: 3.223, z0: 0.756, z1: 7.3612 },
      { x: 0, y: -1.7508, hx: 3.1832, hy: 1.3529, z0: -0.4376, z1: 0.756 },
      { x: 0, y: 1.7508, hx: 3.1832, hy: 1.3529, z0: -0.4376, z1: 0.756 },
    ],
  },
  3005: {
    id: 3005, model: 407, name: '导弹防御塔', ammo: [1609, 1610, 1611], fire: 2.5, workMW: 0.6, idleMW: 0.018, caps: 255, vs: 207, line: 7.8,
    boxes: [
      { x: 0, y: 0, hx: 0.7958, hy: 2.5863, z0: 3.7005, z1: 4.8941 },
      { x: 0, y: 0, hx: 2.5863, hy: 0.7958, z0: 3.7005, z1: 4.8941 },
      { x: 0, y: 0, hx: 2.3874, hy: 2.3874, z0: 1.0743, z1: 3.7005 },
      { x: 0, y: 1.4324, hx: 2.3874, hy: 1.0345, z0: -0.4019, z1: 1.0703 },
      { x: 0, y: -1.4324, hx: 2.3874, hy: 1.0345, z0: -0.4019, z1: 1.0703 },
    ],
  },
};

// 燃料发电阵列（fuel.js）
/** 燃料：热值（MJ）、能不能增产（反物质、奇异湮灭燃料棒只能加速）、人造恒星烧它功率翻倍（游戏数据 HeatValue、Productive，PowerGeneratorComponent） */
export const FUELS = {
  1006: { name: '煤矿', mj: 2.7, productive: true },
  1109: { name: '高能石墨', mj: 6.75, productive: true },
  1114: { name: '精炼油', mj: 4.5, productive: true },
  1120: { name: '氢', mj: 9, productive: true },
  1801: { name: '液氢燃料棒', mj: 54, productive: true },
  1802: { name: '氘核燃料棒', mj: 600, productive: true },
  1803: { name: '反物质燃料棒', mj: 7200, productive: false },
  1804: { name: '奇异湮灭燃料棒', mj: 72000, productive: false, double: true },
};

/** 三种发电建筑：发电、烧燃料的功率（MW）、能烧的燃料（第一种是默认）、电线杆连接 / 覆盖（m）、排法、建造盒东西宽（米折成赤道的格） */
export const GENS = {
  2204: { id: 2204, model: 54, name: '火力发电厂', mw: 2.16, burn: 2.7, fuels: [1006, 1109, 1114, 1120, 1801], link: 11.75, cover: 4.5, geo: 'chain', width: 6.604 },
  2211: { id: 2211, model: 118, name: '微型聚变发电站', mw: 15, burn: 15, fuels: [1802], link: 11.75, cover: 4.5, geo: 'chain', width: 6.604 },
  2210: { id: 2210, model: 56, name: '人造恒星', mw: 72, burn: 72, fuels: [1803, 1804], link: 15, cover: 5, geo: 'star', width: 6.844 },
};

/** 增产剂让能增产的燃料多发多少（incTableMilli，Mk.I~III） */
export const EXTRA = [0, 0.125, 0.2, 0.25];

/** 一台每分钟、满负荷：发多少 MW、烧几个燃料 */
export function perUnit(genId, fuelId, spray = 0) {
  const G = GENS[genId];
  const F = FUELS[fuelId];
  const boost = F.double ? 2 : 1;
  const mw = G.mw * boost * (F.productive ? 1 + EXTRA[spray] : SPRAY[spray].speed);
  const fuelPerMin = ((G.burn * boost * (F.productive ? 1 : SPRAY[spray].speed)) * 60) / F.mj;
  return { mw, fuelPerMin };
}
