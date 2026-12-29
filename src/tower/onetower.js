// 一塔一物：一座物流站只供一种配方的工厂，工厂按排往东铺开，站的口一条带一个、互不交叉地接到各排，喷增产剂的喷涂机全骑在
// 出站那几条原料带上，增产剂带在第 1 层从上沿到下沿南北贯穿（上下贴几份就连成一条，增产剂从外面接）。不走排产线的搜索。
//
// 照用户给的「黑雾版本一物一塔增产」那一套（处理器-7200、硫酸-7200 等，作者见蓝图说明）学来的规矩：
//   站在西边，站口 12 个，原料带从站出来往东到最后一台断头，产物带从东头往西回站；
//   每排的工厂从同一组带子取料，排和排之间的带子整整齐齐平行；喷涂机都在站口出来不远那一竖列上。
// 两种排法（都是一排一排往东）：
//   单排：每排上下两侧各有自己的带（一侧最多 3 条），排和排之间不共用带子。原图处理器-7200 就是这种（4 排 × 24 台，每排 3 条带，12 个口）。
//   双排：两排夹一条共用的通道（原料，最多 2 条），两排外侧的带在东头绕过来连成一圈（U 形），一条带供两排。原图硫酸-7200 是这种。
//   站口不够时（蛇形也不够）：一排一条运不过来的原料在双排外侧每排分几段供，几条直带叠在同一侧，近的那条供西段、到半排断头，
//   远的供东段（东段的分拣器长一格，跨过断头以后的空地）；一排能多放几台、少分几组，用得少的原料就少占口（分段供，pairSides 的 seg）。
// 配方要的物品比一座站的格数多（宇宙矩阵 6 进 1 出）时左右各放一座站，工厂在中间，两边的料对着往里送（splitStations、draftTwo）。
// 物流方式选「传送带」（station ''，用户 12/27）：排法照有站的定，最后把站切掉（withoutStations），每条带从左边同一列笔直进来、留着口自己接；
// 两座站的左右两边都留口。几份只往北叠，往东并排会把后一列的口堵在里面。
// 产量按「带」算：1 带 = 一条带的带速 × 站出货叠几层（极速带、叠 4 层时 7200/分），一张图一座站。
//
// 坐标：站中心 (0, 0)，x 向东、y 向北；出图时整体平移到从 0 开始。
// 站口位置（checker 的 STATION_SLOT，口那节带子在站中心 ±2 格）：北 0/1/2 在 x = +1/0/−1，西 3/4/5 在 y = +1/0/−1，
// 南 6/7/8 在 x = −1/0/+1，东 9/10/11 在 y = −1/0/+1。用户的两张原图都用了南北两侧的口，位置和这张表一样。
import { beltCount } from '../emit/belt-label.js';
import { toStr } from '../vendor/codec/parser.js';
import { recipe as recipeOf, recipesProducing, item, factory, SPRAY_LEVELS, PILE_SORTER_TECH, slotPoint, powerApart, powerCells, substationPad, powerHugs, STATION_CLEAR, STATION_EW, SUBSTATION_GAP, SUBSTATION_EW, latZone, freeZone, widestEW, LAT_ZONE_KEYS, GAME_BOXES, LEVEL_M, BELT_BALL, CELL_M, STATION_GAP, STATION_GAP_PLS, labSide, SIDE_SLOT, faceTooClose, EXTRA_MODELS, GAME_VERSION } from '../gamedata.js';
import { SORTER_PORTS, SORTER_SPEED } from '../rules/sorter.js';
import { addMonitorsTo } from '../codec/monitor.js';
import { pileOnce, slotsOf } from '../plan/piling.js';
import buildingsData from '../../data/Buildings.json' with { type: 'json' };
import { latitudeClashes } from '../emit/latitude.js';
import { turnYaw, inBox } from '../rules/geometry.js';
import { STATION_PORTS, stationSettings } from '../rules/station.js';
import { beltHitsPower, powerReach } from '../rules/power.js';
import { RESTACK_TECH, RESTACK_FULL_TECH, restackSorter } from '../rules/restack.js';

const TEMPLATE = new Map(Object.values(buildingsData.buildings).map((b) => [b.itemId, b]));
const BELT_ID = { 1: 2001, 2: 2002, 3: 2003 };
const BELT_PER_MIN = { 1: 360, 2: 720, 3: 1800 };
const BELT_NAME = { 1: '传送带', 2: '高速传送带', 3: '极速传送带' };
const STATION_ID = { ils: 2104, pls: 2103 };
const STATION_STORE = { ils: 5, pls: 4 }; // 能放几种物品（12 是站口数，不是格数）；配方要的比这多就左右各放一座站（splitStations）
const COATER = 2313;
const PILER = 2040;
const PILE_SHIFT = 0.199;
const TESLA = 2201;
const SUB = 2212;
const WARPER = 1210;
const SUPPORTED = new Set(['smelter', 'assembler', 'chemical', 'lab', 'refinery', 'collider']);

/** 站口：口那节带子相对站中心的格；第三个是这个口往外走的方向（rules/station.js） */
const PORT = Object.fromEntries(STATION_PORTS.map((q) => [q.slot, [q.dx, q.dy, q.nx > 0 ? 'E' : q.nx < 0 ? 'W' : q.ny > 0 ? 'N' : 'S']]));
const ARM_AT_HALF = 0.4; // 分拣器接半层高的带，那头的高度写 0.4（实测能贴，game-rules 第 97 条）
const PRO_X = 5; // 增产剂带那一竖列（第 1 层）
const COATER_X = 6; // 喷涂机骑在出站原料带的 x = 6 上（背后那格 x = 5 正上方第 1 层是增产剂带，game-rules 第 14、24 条）
const JOG_X = COATER_X + 2; // 喷涂机前后第 2 格起才能拐（第 24 条）
const MOUTH_X = PRO_X - 1; // 不接站时每条带的口在这一列：比增产剂带再往外一格，不喷也照留喷涂机那一格
const NEAR = 3; // 南北两侧的口接的带离站中心至少隔几行（站身外那一圈 ±3 能走地面带，checker 3b）
const W_TURN = { 3: -4, 5: -4, 4: -5 }; // 西边的口往西走到这一列再拐；极地的格窄，再往西让一列（westOf）
const westOf = (o) => (o.geoZone === 'polar' ? 1 : 0);

/**
 * 纬度（网页左栏「建设纬度」，gamedata 的 LAT_ZONES / latZone）：zone 是按哪一档排（equator / mid / high / polar）。
 * 东西向的格子离赤道越远越窄，建筑大小不变（game-rules 第 26、35 条）：工厂间距用 factory(id, …, zone) 那一档的几何
 * （照游戏建造盒在那档最窄的格宽 ew 上不撞），供电设施照建造盒让开（latBlocked），图高不超过那档最矮的纬度带（rows）、
 * 图宽不超过一圈的格数（cells），一座站放不下就多分几份。命令行的 latitude 'high'（以前的「兼容」）按极地那档的几何排、不限图高
 */
const zoneOfOpts = (o) => o.zone ?? (o.latitude === 'high' ? 'polar' : null);

/** 命令行的默认（同网页生成器左栏的默认） */
const DEFAULTS = { assembler: 2303, smelter: 2302, chemical: 2309, lab: 2901, labstack: 15, latitude: 'equator', belt: 3, sorter: 2014, pile: 4, pilertech: 0, spray: 0, sprayMode: 'extra', station: 'ils', power: 'substation', warper: false, recipe: null, full: false, stations: 1, piler: true, fold: true };

/**
 * 这个排法收产物的带用不用反着放的集装分拣器。每排分两段收、两排又并成一条的，一个口要 2～4 层，6 级才叠得满，不到 6 级照旧用集装机；
 * 别的一个口最多 2 层，3 级就够（照游戏代码模拟过，不堵）
 */
const restackOf = (plan, o) => o.restack && (!(plan.collect?.merge && plan.collect.k) || o.pilertech >= RESTACK_FULL_TECH);

function optionsOf(o) {
  const x = { ...DEFAULTS, ...Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null)) };
  if (x.power === 'none') x.power = '';
  for (const k of ['assembler', 'smelter', 'chemical', 'lab', 'sorter']) x[k] = Number(x[k]);
  x.labstack = Math.max(1, Math.min(15, Math.floor(Number(x.labstack)) || 15));
  if (x.recipe != null && /^\d+$/.test(String(x.recipe))) x.recipe = Number(x.recipe); // 命令行带来的是字符串
  x.belt = BELT_ID[x.belt] ? Number(x.belt) : 3;
  if (!SORTER_SPEED[x.sorter]) x.sorter = 2014;
  x.pile = Math.max(1, Math.min(4, Math.floor(Number(x.pile)) || 1));
  x.pilertech = Math.max(0, Math.min(6, Math.floor(Number(x.pilertech)) || 0));
  x.piler = x.piler !== false && x.piler !== '0'; // 关掉：收产物的带不叠，集装机、反着放的集装分拣器都不放
  x.fold = x.fold !== false && x.fold !== '0'; // 关掉（禁用叠带）：不走 foldRows，分拣器只碰地面的带。收产物的带照样分两段：东段从西段头顶飞过，那一段没有取放
  x.restack = x.piler && x.sorter === 2014 && x.pilertech >= RESTACK_TECH; // 收产物的带用反着放的集装分拣器叠层，不用集装机
  x.spray = Math.max(0, Math.min(3, Math.floor(Number(x.spray)) || 0));
  x.noStation = x.station === ''; // 物流方式选「传送带」：几种东西、几个口还照星际站算，最后切掉
  x.station = x.station === 'pls' ? 'pls' : 'ils';
  x.power = ['substation', 'tesla'].includes(x.power) ? x.power : '';
  x.warper = !!x.warper && x.station === 'ils' && !x.noStation;
  x.full = !!x.full && x.full !== '0' && x.full !== 'false'; // 满载：一座站排到最多几带（fullTower）
  x.stations = Math.max(1, Math.floor(Number(x.stations)) || 1); // 满载几座：一座满载那份叠几份（fullStations）
  x.latitude = x.latitude === 'high' ? 'high' : 'equator';
  x.zone = LAT_ZONE_KEYS.includes(x.zone) ? x.zone : null;
  const zk = zoneOfOpts(x);
  x.geoZone = zk; // 工厂几何按哪档
  x.ew = zk ? latZone(zk).ew : 1; // 东西向最窄的格宽（赤道的几分之几）
  // 供电东西向按那档最宽的格（几份叠成一张时图高不定，按哪条带都够），覆盖、连接按椭圆（plan/power.js 的 powerScale）；
  // 只给了 latitude 'high'（贴到哪都行，几何按极地）按到极地为止所有带里最宽的
  x.powerEw = x.zone ? widestEW(x.zone, 1) : zk ? Math.max(...LAT_ZONE_KEYS.map((k) => widestEW(k, 1))) : 1;
  // 图高、图宽的上限：给了 zone 就照那一档；zoneCap: false 不封；zoneCap 是数时封在那么多行、赤道一圈 1000 格里（网页两档都这么封，worker/tower.js 的 towerOf）
  x.limits = x.zone && x.zoneCap !== false ? (typeof x.zoneCap === 'number' ? { ...latZone('equator'), rows: x.zoneCap } : latZone(x.zone)) : null;
  // 满载找上限时图宽不超过那档纬度一圈的格数（fullTower），慢的工厂排成比星球一圈还长的就不算排得下
  if (Number(x.fullCells) > 0) x.limits = { ...(x.limits ?? { name: latZone(x.zone ?? 'equator').name, rows: Infinity }), cells: Math.min(x.limits?.cells ?? Infinity, Number(x.fullCells)) };
  return x;
}

/** 目标物品的配方（给了 recipe 就用它），和用哪种工厂 */
function pickRecipe(itemId, o) {
  const r = o.recipe != null ? recipeOf(o.recipe) : recipesProducing(itemId).filter((x) => x.id < 10000)[0];
  if (!r) throw new Error(`一塔一物：${item(itemId)?.name ?? itemId} 没有配方`);
  const byKind = { smelter: o.smelter, assembler: o.assembler, chemical: o.chemical, lab: o.lab };
  const fid = r.factories.find((f) => byKind[factoryKind(f)] === f) ?? r.factories.find((f) => SUPPORTED.has(factoryKind(f)));
  const kind = fid != null ? factoryKind(fid) : null;
  if (!kind || !SUPPORTED.has(kind)) throw new Error(`一塔一物：${r.name} 要在${item(r.factories[0])?.name ?? '别的建筑'}里做，一塔一物排不了`);
  // 左栏选的那一级不在这个配方的工厂里（比如黑雾的工厂），按左栏那一级
  const id = r.factories.includes(byKind[kind]) ? byKind[kind] : byKind[kind] ?? fid;
  // 研究站每个位置竖着叠满「垂直建造」的层数，分拣器只接最底下那台（gamedata 的 lab）：一叠当一台算
  return { r, g: { ...factory(id, 'equator', o.geoZone), recipeId: r.id, levels: kind === 'lab' ? o.labstack : 1 } };
}
const factoryKind = (id) => {
  try {
    return factory(id).kind;
  } catch {
    return null;
  }
};

/** 每台每分钟吃多少、出多少（喷增产剂：配方能增产就按左栏选的模式，只能加速的按加速） */
function machineRates(r, g, o) {
  const sp = o.spray ? SPRAY_LEVELS[o.spray] : null;
  let mode = null;
  if (sp && (r.proliferator & 3)) mode = o.sprayMode === 'speed' || !(r.proliferator & 2) ? (r.proliferator & 1 ? 'speed' : 'extra') : 'extra';
  const speedMul = mode === 'speed' ? 1 + sp.speed : 1;
  const outMul = mode === 'extra' ? 1 + sp.extra : 1;
  const crafts = (60 / r.time) * g.speed * speedMul * g.levels; // 研究站一叠几层一起算
  return {
    mode,
    crafts,
    inputs: r.inputs.map((x) => ({ id: x.id, rate: x.count * crafts, role: 'in' })),
    outputs: r.outputs.map((x) => ({ id: x.id, rate: x.count * crafts * outMul, role: 'out' })),
  };
}

const bodyHalf = (g) => [Math.floor((g.bodyWidth - 1) / 2), Math.ceil((g.bodyWidth - 1) / 2)]; // 本体在中心左右各占几列

/**
 * 分拣器每分钟搬多少：BWIKI 的速度（一趟一份）。原料从站出来的带上取，带上一叠是站出货叠的层数，分拣器一趟拿走整叠
 * （游戏代码 PlanetFactory.PickFrom → CargoTraffic.TryPickItem 带回那一叠的 stack，InserterComponent 按 stack 加 itemCount），
 * 所以原料乘层数；产物从工厂取，一次一个，不乘
 */
const speedOf = (o, d, it) => SORTER_SPEED[o.sorter][d] * (it?.role === 'in' ? o.pile : 1);
/** 槽位那一端相对工厂中心的位置：面对面双排的工厂两排朝向不同，同一个槽位号在两侧位置不同（slotPosSide），别的照 gamedata 的 slotPoint */
function slotAt(g, side, off) {
  const slot = g.slots?.[side]?.[off];
  const exact = slot != null && g.slotPosSide?.[side]?.[slot];
  return exact ? { slot, dx: exact[0], dy: exact[1] } : slotPoint(g, side, off);
}
/** 建筑自己坐标的 (dx, dy) 朝 yaw 放（0 北、90 东，同 checker 的 turn） */
/**
 * 面对面双排（照用户原图「精炼油-7200 氢-3600」「反物质-19200 氢-19200」「重氢对撞-23040」）：只有一头有口的工厂，下排转到口朝北、上排口朝南，
 * 两排夹一条通道，原料、产物都走通道里的带（最多 3 条），每台三个口三列各接一条。原油精炼厂下排转 180°、隔 4 列；
 * 微型粒子对撞机下排转 90°、上排转 270°（口在长的那头），东西向只有 4.71 格宽（建造盒），隔 5 列，按纬度区排时隔 ⌈4.71 ÷ 最窄格宽⌉。
 * 返回改过的几何（slots / slotPosSide 按上下两侧，yaw 两排的朝向），别的工厂返回 null。
 * 碰撞体按两排朝向都盖住取对称的，edge 是口到中心的格数（分拣器长 1 接 edge + 1 那行），本体上下按建造盒伸出的格数取整
 */
function faceGeometry(g, o) {
  const side = (slots, yaw) => Object.fromEntries(Object.values(slots).map((k) => [k, turnYaw(yaw, g.slotPos[k])]));
  const xy = ([dx, dy]) => ({ dx, dy });
  if (g.kind === 'refinery') {
    const top = { 1: 6, 0: 7, [-1]: 8 }; // 转 180°：6 号到了东边
    const bottom = { [-1]: 6, 0: 7, 1: 8 };
    return { ...g, face: true, yaw: { top: 180, bottom: 0 }, pitch: Math.max(4, g.pitch), slots: { top, bottom }, slotPosSide: { top: side(top, 180), bottom: side(bottom, 0) },
      edgeAbove: 3, edgeBelow: 3, bodyAbove: 3, bodyBelow: 3, collider: [2.8, 6.4], colliderShift: [0, 0], padMargin: { left: 1.5, right: 1.5, below: 1.5, above: 1.5 } };
  }
  if (g.kind === 'collider') {
    const top = { [-1]: 5, 0: 4, 1: 3 }; // 转 90°：口在北头，3 号在东
    const bottom = { [-1]: 3, 0: 4, 1: 5 }; // 转 270°：口在南头
    // 第 4 种物品走侧口竖带：下排 0 号、上排 8 号口都转到东边（离中心 1.83 格），竖带在 stubK 那列，两边建造盒伸出 2.4 格、带子碰撞球 0.18 格都要让开
    const stubSlot = { top: { slot: 0, ...xy(turnYaw(90, g.slotPos[0])) }, bottom: { slot: 8, ...xy(turnYaw(270, g.slotPos[8])) } };
    const stubK = Math.ceil((2.4 + BELT_BALL.r / CELL_M) / o.ew - 1e-9);
    return { ...g, face: true, yaw: { top: 90, bottom: 270 }, pitch: Math.max(5, Math.ceil(4.711 / o.ew - 1e-9)), bodyWidth: 5, slots: { top, bottom }, slotPosSide: { top: side(top, 90), bottom: side(bottom, 270) },
      edgeAbove: 4, edgeBelow: 4, bodyAbove: 4, bodyBelow: 4, collider: [5, 9.6], colliderShift: [0, 0], padMargin: { left: 1.5, right: 1.5, below: 1.5, above: 1.5 }, stubSlot, stubK };
  }
  return null;
}
/**
 * 面对面双排的通道：所有物品都在通道里（最多 3 条），离下排近的是 ch0。通道 3 条时上排往西错开一列（offB −1），
 * 两排都是 ch_k 接 k − 1 那列（下排长 k + 1，上排长 3 − k）：同一列一上一下时下排接的带总比上排低（game-rules 第 1 条），隔 4 列以上不和隔壁那台撞。
 * 用量最大的放中间那条（两排都长 2），每条带两排里远的那根分拣器要搬得过来。返回 { channel, outer: [], ch, offB } 或 null
 */
function faceSides(items, g, o, main = null) {
  // 4 种物品（对撞机的奇异物质：3 进 1 出）：3 种原料走通道，产物走侧口竖带（g.stubK）
  const stub = items.length === 4 && g.stubK ? items.filter((x) => x.role === 'out') : [];
  if (items.length === 4 && stub.length !== 1) return null;
  const inCh = items.filter((x) => !stub.includes(x));
  const c = inCh.length;
  if (c > 3 || !c) return null;
  const sorted = [...inCh].sort((a, b) => b.rate - a.rate);
  const ch = c === 3 ? { A: [-1, 0, 1], B: [1, 0, -1] } : CHANNEL_COLS[c];
  // 主产物先试放在通道最下面那条（旁边那行空着，能分两段收、两组并一条，collectZone），分拣器搬不过来再照旧（用量最大的放中间）
  const rest = sorted.filter((x) => x !== main);
  const orders = [...(main && inCh.includes(main) && c > 1 ? [[main, ...rest]] : []), c === 3 ? [sorted[1], sorted[0], sorted[2]] : sorted];
  const channel = orders.find((ord) => !ord.some((it, k) => it.rate > speedOf(o, Math.max(k + 1, c - k), it) + 1e-9));
  if (!channel) return null;
  if (stub.length && stub[0].rate > speedOf(o, Math.max(1, Math.round(g.stubK - g.stubSlot.top.dx)), stub[0]) + 1e-9) return null;
  return { channel, outer: stub.map((it) => ({ it, cols: [], stub: true })), ch, offB: c === 3 ? -1 : 0 };
}

const COLS = [0, -1, 1, -2, 2]; // 同一侧依次占哪几列（先中间）
/**
 * 工厂这一侧能接分拣器的列（相对中心，gamedata 的 slots）：熔炉、制造台、化工厂、研究站上下各 3 列；原油精炼厂只有下侧 3 列；
 * 对撞机上下各 2 列，都在中心左边（−1、−2）
 */
const colsOf = (g, side) => COLS.filter((c) => g.slots?.[side]?.[c] != null);
/** 一侧的物品（由近到远，近的给用量大的）：每种一条带，一根分拣器不够快就在同一侧多占几列（几根接同一条带）；列数就是带数上限 */
function sideCols(list, o, cols) {
  let used = 0;
  const out = [];
  for (const [i, it] of list.entries()) {
    const sp = speedOf(o, i + 1, it);
    if (!(sp > 0)) return null; // 隔 4 条以上分拣器够不着（SORTER_SPEED 只到长 3）
    const n = Math.ceil(it.rate / sp - 1e-9);
    if (used + n > cols.length) return null;
    out.push({ it, cols: cols.slice(used, used + n) });
    used += n;
  }
  return out;
}
/**
 * 同 sideCols，但同一种物品可以有好几条带（分段供，seg: [第几段, 共几段]）：几段用同一套列（每台只接自己那段的带），
 * 列数按几段里最远那条的分拣器算
 */
function segCols(list, o, cols) {
  const need = new Map();
  for (const [i, e] of list.entries()) {
    const sp = speedOf(o, i + 1, e.it);
    if (!(sp > 0)) return null;
    need.set(e.it, Math.max(need.get(e.it) ?? 0, Math.ceil(e.it.rate / sp - 1e-9)));
  }
  let used = 0;
  const at = new Map();
  for (const [it, n] of need) {
    if (used + n > cols.length) return null;
    at.set(it, cols.slice(used, used + n));
    used += n;
  }
  return list.map((e) => (e.seg ? { it: e.it, cols: at.get(e.it), seg: e.seg } : { it: e.it, cols: at.get(e.it) }));
}
/** 分段供的那条带接这一排的哪几台：第 j 段（共 s 段，从西往东）是第 ⌈j·m/s⌉ 到 ⌈(j+1)·m/s⌉ − 1 台 */
const segRange = (m, seg) => (seg ? [Math.ceil((seg[0] * m) / seg[1]), Math.ceil(((seg[0] + 1) * m) / seg[1])] : [0, m]);

/**
 * 单排：每种物品放下侧或上侧（各最多 3 条带、3 列），按每台用量从大到小、近的给大的；试遍分法，挑两侧带数最匀、分拣器最少的。
 * 返回 { below: [{it, cols}]（由近到远）, above: [...] } 或 null（分拣器太慢）
 */
function singleSides(items, g, o, main = null) {
  // main：主产物放在它那一侧最近的那条（分两段收的时候高架带要往工厂那侧拐一行，那一行要空着）
  const sorted = [...items].sort((a, b) => (b === main) - (a === main) || b.rate - a.rate);
  const [bc, tc] = [colsOf(g, 'bottom'), colsOf(g, 'top')];
  let best = null;
  for (let mask = 0; mask < 1 << sorted.length; mask++) {
    const below = sideCols(sorted.filter((_, i) => !(mask >> i & 1)), o, bc);
    const above = sideCols(sorted.filter((_, i) => mask >> i & 1), o, tc);
    if (!below || !above) continue;
    const cols = [...below, ...above].reduce((a, x) => a + x.cols.length, 0);
    const score = Math.max(below.length, above.length) * 100 + Math.abs(below.length - above.length) * 10 + cols;
    if (!best || score < best.score) best = { below, above, score };
  }
  return best && { below: best.below, above: best.above };
}

const SIDE = { left: { slot: 10 }, right: { slot: 5 } }; // 夹带：左边那叠用右侧 10 号口（接 cy 那格），右边那叠用左侧 5 号口（接 cy − 1 那格），两根接相邻两格
const SIDE_DOWN = { left: { slot: 11 }, right: { slot: 4 } }; // 往南流的夹带（梳子的上面那排）：上下翻过来，左边那叠接 cy + 1 那格，右边那叠接 cy 那格
/**
 * 配方要的物品一座站放不下（宇宙矩阵 6 进 1 出要 7 格，星际站 5 格、行星内站 4 格）：左右各放一座站，工厂在中间，只排单排（每排自己一套带）。
 * 产物那一侧的几条带接左边的站，另一侧的接右边的站，两边的带都断头在最远那台，互不过界。
 * 研究站上下两侧只有 6 个分拣器位，第 7 种（产物）从侧面出，走夹带（game-rules 第 40 条，排产线用的同一种）：两叠中间空一列，夹一条往北流的带，
 * 过了研究站升到第 1 层，并进压在上侧第一条原料带正上方的那条收产物的带；那条原料带是右边站的，到最西那台就断头，收产物的带过了它再落地回左边的站。
 * 返回 { sides（同 singleSides，多 side: 走夹带的物品、off 夹带离研究站中心几格、reach 分拣器带子那头离中心几格）, of: 物品 → 0 左 / 1 右, most 一座站每排最多几个口 } 或 null
 */
function splitStations(items, g, o) {
  const cols = colsOf(g, 'bottom').length + colsOf(g, 'top').length;
  let side = null;
  if (items.length > cols) {
    const outs = items.filter((x) => x.role === 'out');
    if (g.kind !== 'lab' || outs.length !== 1 || items.length > cols + 1) return null;
    side = outs[0];
  }
  const s = singleSides(items.filter((x) => x !== side), g, o);
  if (!s) return null;
  const isOut = (e) => e.it.role === 'out';
  const [left, right] = side || s.below.some(isOut) ? [s.below, s.above] : [s.above, s.below];
  if (right.some(isOut)) return null; // 两种产物分在上下两侧的不排
  const of = new Map([...left.map((e) => [e.it.id, 0]), ...right.map((e) => [e.it.id, 1])]);
  let gap = null;
  if (side) {
    of.set(side.id, 0);
    const z = labSide(o.geoZone);
    if (side.rate > SORTER_SPEED[o.sorter][z.off - 2] + 1e-9) return null; // 侧面那根长 1（极地长 2）
    gap = { side, off: z.off, reach: z.reach };
  }
  const n = [0, 1].map((k) => [...of.values()].filter((v) => v === k).length);
  if (Math.max(...n) > STATION_STORE[o.station]) return null;
  return { sides: { ...s, ...gap }, of, most: Math.max(...n), comb: combSides(items, g, o, side, gap) };
}

/**
 * 两座站的另一种排法（梳子）：物品分两组，一组归左边的站、一组归右边的站。排和排之间只留一条通道，一条放左边那组、下一条放右边那组，
 * 上下两排共用，像两把梳子对着插：每排不用自己一套带，站口省一半，一张图能放下的排数多一倍。带子都在地面，
 * 走夹带的产物照旧在第 1 层回左边的站，压在右边那组中间那条带的正上方，上下两排合用一条。
 * 一条通道上下两排的分拣器伸到同一片地方，单数排整排往右错 slide 列才各有各的列（combSeats 把错法和分拣器落哪列一起试）。
 * 返回能排的几种 { lanes: [左, 右] 每组 [{ it, top: 下面那排上侧的列, bottom: 上面那排下侧的列 }]（从下往上）, slide, of, side…（同 splitStations） }
 */
function combSides(items, g, o, side, gap) {
  if (g.face || !colsOf(g, 'bottom').length || !colsOf(g, 'top').length) return [];
  const list = items.filter((x) => x !== side);
  const store = STATION_STORE[o.station];
  const period = side ? 2 * gap.off + g.pitch : g.pitch;
  const at = side ? [0, 2 * gap.off] : [0]; // 一轮里几台的中心
  const out = [];
  for (let mask = 1; mask < (1 << list.length) - 1; mask++) {
    const sets = [list.filter((_, i) => mask >> i & 1), list.filter((_, i) => !(mask >> i & 1))];
    const isOut = (x) => x.role === 'out';
    if (sets[1].some(isOut) || (!side && !sets[0].some(isOut))) continue; // 产物回左边的站
    if (sets.some((s) => s.length > 3) || sets[0].length + (side ? 1 : 0) > store || sets[1].length > store) continue;
    for (let slide = 0; slide < period; slide++) {
      // 通道上面那排是单数排时往右错 slide，是双数排时往左错
      const lanes = sets.map((s, k) => combSeats(s, g, o, { period, at, slide: k ? slide : -slide }));
      if (lanes.some((l) => !l)) continue;
      const of = new Map([...sets[0].map((x) => [x.id, 0]), ...sets[1].map((x) => [x.id, 1]), ...(side ? [[side.id, 0]] : [])]);
      out.push({ sides: { lanes: lanes.map((l) => l.lane), slide, ...(side ? { side, ...gap } : null) }, of, cost: lanes[0].cost + lanes[1].cost });
      break;
    }
  }
  return out.sort((a, b) => a.sides.slide - b.sides.slide || a.cost - b.cost).slice(0, 2);
}
/** 一条通道放 set 这几种：带子从下往上怎么排、上下两排各占哪几列，分拣器加起来最短的一种。排不下返回 null */
function combSeats(set, g, o, { period, at, slide }) {
  const k = set.length;
  const side = (name) => colsOf(g, name).map((c) => ({ c, s: g.slotPos?.[g.slots[name][c]]?.[0] ?? c * SIDE_SLOT })); // 第几列、槽位实际离中心多远
  const [low, high] = [side('top'), side('bottom')]; // 下面那排用上侧、上面那排用下侧
  // 每列接第几条带（−1 空着）：第 j 条要占 need[j] 列
  const fills = (cols, need) => {
    const res = [];
    const go = (i, left, got) => {
      if (i === cols.length) return left.every((v) => !v) && res.push(got);
      for (let j = -1; j < k; j++) if (j < 0 || left[j]) go(i + 1, left.map((v, q) => (q === j ? v - 1 : v)), [...got, j]);
    };
    go(0, need, []);
    return res;
  };
  const clash = (a, b) => at.some((p) => at.some((q) => [-2, -1, 0, 1, 2].some((w) => low.some((l, i) => a[i] >= 0 && high.some((h, j) => {
    if (b[j] < 0 || a[i] < b[j]) return false; // 下面伸上来的比上面伸下来的低，碰不上
    const [cl, ch] = [p, q + slide + w * period];
    const d = ch + h.c - cl - l.c;
    if (Math.abs(d) > 1) return false;
    return d === 0 || (cl <= ch ? faceTooClose(cl, l.s, ch, h.s) : faceTooClose(ch, h.s, cl, l.s));
  })))));
  let best = null;
  const orders = (list) => (list.length ? list.flatMap((x, i) => orders([...list.slice(0, i), ...list.slice(i + 1)]).map((r) => [x, ...r])) : [[]]);
  for (const ord of orders(set)) {
    const need = (len) => ord.map((it, j) => Math.ceil(it.rate / (speedOf(o, len(j), it) || 1e-9) - 1e-9));
    const [up, down] = [need((j) => j + 1), need((j) => k - j)];
    const cost = ord.reduce((a, _, j) => a + up[j] * (j + 1) + down[j] * (k - j), 0);
    if (best && cost >= best.cost) continue;
    if (up.reduce((a, b) => a + b, 0) > low.length || down.reduce((a, b) => a + b, 0) > high.length) continue;
    const tops = fills(low, up);
    const bottoms = fills(high, down);
    for (const a of tops) {
      const b = bottoms.find((q) => !clash(a, q));
      if (!b) continue;
      const pick = (cols, f, j) => cols.filter((_, i) => f[i] === j).map((q) => q.c);
      best = { cost, lane: ord.map((it, j) => ({ it, top: pick(low, a, j), bottom: pick(high, b, j) })) };
      break;
    }
  }
  return best;
}

/**
 * 双排：通道里放原料（最多 2 条，一根分拣器），其余物品走外侧绕一圈的带（下排下侧、上排上侧同一列，一侧最多 3 条）。
 * 通道里两排的分拣器错开列（同一列一上一下时，下排接的带要比上排接的低，game-rules 第 1 条）：
 *   通道 2 条时：下排 ch0 在 -1 列（长 1）、ch1 在 0 列（长 2）；上排 ch0 在 +1 列（长 2）、ch1 在 -1 列（长 1）。通道 1 条：下排 0 列、上排 +1 列，都长 1。
 *   对撞机上下只有 −1、−2 两列：通道只放 1 条，下排 −1 列、上排 −2 列；原油精炼厂上侧没有口，不排双排。
 * 通道能放的原料尽量多放（外侧绕圈的带长一倍）。返回 { channel: [物品], outer: [{it, cols}], ch: { A, B } 两排接通道的列 } 或 null
 */
function pairSides(items, g, o, m = 0, cap = null, f = 1, main = null, all = false, seg = false) {
  // all：返回每种能放的通道组合（蛇形挑哪几种原料放通道用），不只第一个
  // 每排 m 台时每种物品：两排合起来一条带运得过来就两排共用一条（通道里的直带或外侧绕一圈的带）；运不过来、一排一条运得过来就
  // 两排各用一条（split：下排下侧、上排上侧各一条直带，各接一个站口）；一排一条都运不过来这个 m 不行
  // f：要的量占这些工厂满产能的几成（台数往上取整多出来的那点，带子不用运）
  // main：主产物两排各一条时放在最里侧（挨着工厂），一条带能分两段收、运两条带速（collectZone）
  // seg：一排一条运不过来的原料（不是产物）每排分几段供，每段一条直带（几条叠在同一侧，近的供西段），一排就能多放几台、少分几组
  const shared = (it) => !cap || 2 * m * it.rate * f <= cap(it) + 1e-9;
  const capOne = (it) => (it === main ? 2 : 1) * cap(it);
  const segsOf = (it) => {
    if (!seg || !cap || it.role !== 'in' || shared(it) || m * it.rate * f <= cap(it) + 1e-9) return 1;
    for (let s = 2; s <= 3; s++) if (Math.ceil(m / s) * it.rate * f <= cap(it) + 1e-9) return s;
    return 0;
  };
  if (cap && items.some((it) => !shared(it) && m * it.rate * f > capOne(it) + 1e-9 && segsOf(it) < 2)) return all ? [] : null;
  const ins = items.filter((x) => x.role === 'in' && shared(x)).sort((a, b) => b.rate - a.rate);
  const both = colsOf(g, 'bottom').filter((c) => colsOf(g, 'top').includes(c)); // 外侧绕圈：下排下侧、上排上侧用同一列
  const inner = (it) => it === main && !shared(it);
  const found = [];
  for (let c = Math.min(2, ins.length); c >= 0; c--) {
    const ch = channelCols(g, c);
    if (!ch) continue;
    for (const channel of combos(ins, c)) {
      if (channel.some((it) => it.rate > speedOf(o, c === 2 ? 2 : 1, it) + 1e-9)) continue;
      const rest = items.filter((x) => !channel.includes(x)).sort((a, b) => inner(b) - inner(a) || b.rate - a.rate);
      const outer = seg ? segCols(rest.flatMap((it) => (segsOf(it) > 1 ? Array.from({ length: segsOf(it) }, (_, j) => ({ it, seg: [j, segsOf(it)] })) : [{ it }])), o, both) : sideCols(rest, o, both);
      if (outer) {
        for (const e of outer) e.split = !shared(e.it);
        const res = { channel, outer, ch, ports: channel.length + outer.reduce((a, e) => a + (e.split ? 2 : 1), 0) };
        if (!all) return res;
        found.push(res);
      }
    }
  }
  return all ? found : null;
}
function combos(list, k) {
  if (!k) return [[]];
  const out = [];
  list.forEach((x, i) => { for (const c of combos(list.slice(i + 1), k - 1)) out.push([x, ...c]); });
  return out;
}
const CHANNEL_COLS = { 0: { A: [], B: [] }, 1: { A: [0], B: [1] }, 2: { A: [-1, 0], B: [-1, 1] } }; // A 下排、B 上排；B 的第 j 个是接 ch(c-1-j)
/** 通道 c 条时两排接通道的列：上下各 3 列的照 CHANNEL_COLS；列不够的（对撞机）通道 1 条时两排各挑一列、不同列；接不了返回 null */
function channelCols(g, c) {
  const top = colsOf(g, 'top');
  const bot = colsOf(g, 'bottom');
  const std = CHANNEL_COLS[c];
  if (std.A.every((x) => top.includes(x)) && std.B.every((x) => bot.includes(x))) return std;
  if (c === 1) for (const a of top) for (const b of bot) if (a !== b) return { A: [a], B: [b] };
  return null;
}

/** 从工厂西头 J 往西数，西段叠层、两段并带、合起来再叠各在哪列（collectZone）。选排、留供电空位时沿用原宽度。 */
function collectOffsets(col, compact = false, restack = false) {
  const [first, join, second] = compact && restack ? [0, 2, 4] : [1, 4, 7];
  const last = col.k ? second : first;
  // 最后一次叠层后留一格直带。两排并带要隔 3 格，收紧时并带点就能接在站口那一段的东头。
  const width = last + (col.merge ? (compact ? 3 : 4) : 1);
  return { first, join, last, width };
}

/**
 * 摆一组：kind 'single' | 'pair'，rows 排数（双排是对数），m 每排几台，cuts 在第几台前面留空位（从西往东，放供电、集装机），gapW 空几列，
 * collect 收主产物要分两段、两排并一条时的设置（collectZone）。
 * 返回各排、各条带（流向的格子）、分拣器，坐标里站中心在 (0, 0)、工厂从 x0 起；没定站高（cS）前站口那段不画
 */
function layoutBlock(plan, g, o, x0, compact) {
  const { kind, rows, m, gapW } = plan;
  const cuts = plan.cuts ?? [];
  const [hl, hr] = bodyHalf(g);
  const eB = g.edgeBelow;
  const eA = g.edgeAbove;
  // 一排里第 i 台的中心 x（cuts 里每个不大于 i 的都空 gapW 列）；碰撞体往西偏的（对撞机，gamedata 的 colliderShift）西头空一列
  const offB = plan.sides.offB ?? 0; // 面对面双排通道 3 条时上排往西错开一列：整块再往东挪一列，上排第一台不压到站口那边的带
  let lead = ((g.colliderShift?.[0] ?? 0) < 0 ? 1 : 0) + (offB < 0 ? 1 : 0);
  // 收主产物分两段、两排并一条（collectZone）：工厂西头到站之间留一段放集装机、并带、过桥。J 是工厂西头第一列空着的（带子碰撞球不碰工厂碰撞体）
  const zone = plan.collect && collectOffsets(plan.collect, compact, restackOf(plan, o));
  const zoneW = zone?.width ?? (plan.fold ? 0 : -1); // 不用收带时只要让开站口最后一竖（x0 − 1）；叠带的再留一列，两条在那里叠起来（foldRows）
  // 按纬度区排时照游戏建造盒在那档最窄的格上往西伸多远（同 latBlocked：位置乘格宽，盒子不缩）
  const leftOf = (cx) => {
    const c = colliderOf(g, cx, 0);
    let x = c.x - c.w / 2;
    if (o.ew < 1) for (const yaw of new Set([g.yaw?.top ?? 0, g.yaw?.bottom ?? 0])) for (const bx of GAME_BOXES.get(g.id) ?? []) x = Math.min(x, cx + Math.min(turnYaw(yaw, [bx.x0, bx.y0])[0], turnYaw(yaw, [bx.x1, bx.y1])[0]) / o.ew);
    return x;
  };
  const jOf = (cx0) => Math.ceil(Math.min(...[0, offB].map((d) => leftOf(cx0 + d))) - BELT_BALL.r / CELL_M / Math.min(1, o.ew) - 1e-9) - 1;
  if (kind === 'comb' && plan.sides.side) lead++; // 收产物的带过了最西那根分拣器还要两列才落地
  if (zone || compact || plan.fold) while (jOf(x0 + lead + hl) < x0 + zoneW) lead++;
  const J = jOf(x0 + lead + hl);
  const { side = null, off: sideOff = 0, reach: sideReach = 0 } = plan.sides; // 走夹带的物品（splitStations）：两叠一对，中间空一列
  const pitchTo = (i) => (side ? (i >> 1) * (2 * sideOff + g.pitch) + (i & 1) * 2 * sideOff : g.pitch * i);
  const cxOf = (i) => x0 + lead + hl + pitchTo(i) + cuts.filter((j) => j <= i).length * gapW;
  const cxs = Array.from({ length: m }, (_, i) => cxOf(i));
  // 排里留了空位（放供电）时东头也留一个：长的一排最东那段也有地方放配电站，能排成网格（放完供电没用上就不留再排一次，noTrail）
  const trailOn = cuts.length > 0 && !plan.noTrail;
  const slide = plan.sides.slide ?? 0; // 梳子：单数排往右错几列
  const lastRight = cxs[m - 1] + slide + Math.max(0, offB) + (side && m % 2 ? sideOff + 1 : hr) + (trailOn ? gapW : 0); // 落单的那叠右边也有一条夹带，收产物的带再多一格
  const rowsOut = []; // { cy, cxs }
  const belts = []; // { item, role, y（接站那头的 y）, cells（按「从站往外」的顺序，不含站口那段）, sorterYs }
  const sorters = []; // { cx, cy, side, off, beltY, d, item, role, row }
  const stubs = []; // 侧口竖带（面对面双排的第 4 种物品）：{ item, cells, merge 并进哪格, row, i, cx, cy, slot, pick, put, len }
  const gaps = []; // 夹带（splitStations）：{ item, cells, merge, taps: [{ row, i, cx, cy, slot, pick, put, len }] }
  let y = 0; // 下一组从这一行起（往北堆）
  // i0：cxs 是这一排从第几台起的（分段供的带只接一段）
  const take = (cy, cxs, side, off, beltY, d, it, row, i0 = 0) => sorters.push(i0 ? { cx: 0, cy, side, off, beltY, d, item: it.id, role: it.role, row, cxs, i0 } : { cx: 0, cy, side, off, beltY, d, item: it.id, role: it.role, row, cxs });
  if (kind === 'single') {
    const { below, above } = plan.sides;
    for (let r = 0; r < rows; r++) {
      const cy = y + (below.length ? eB + below.length : g.bodyBelow);
      rowsOut.push({ cy, cxs });
      below.forEach(({ it, cols }, i) => {
        const by = cy - eB - (i + 1);
        belts.push({ item: it.id, role: it.role, y: by, straight: true, row: r });
        for (const off of cols) take(cy, cxs, 'bottom', off, by, i + 1, it, r);
      });
      above.forEach(({ it, cols }, i) => {
        const by = cy + eA + (i + 1);
        belts.push({ item: it.id, role: it.role, y: by, straight: true, row: r });
        for (const off of cols) take(cy, cxs, 'top', off, by, i + 1, it, r);
      });
      if (side) {
        const yT = cy + eA + 1; // 收产物的带在第 1 层，压在上侧第一条原料带正上方
        for (let i = 0; i < m; i += 2) {
          const x = cxs[i] + sideOff;
          const taps = [[i, SIDE.left.slot, 1]];
          if (i + 1 < m) taps.push([i + 1, SIDE.right.slot, -1]);
          gaps.push({
            item: side.id, cells: [[x, cy - 1, 0], [x, cy, 0], [x, cy + 1, 0.5], [x, cy + 2, 1]], merge: [x, yT, 1],
            taps: taps.map(([j, slot, d]) => {
              const [dx, dy] = g.slotPos[slot];
              return { row: r, i: j, cx: cxs[j], cy, slot, col: x, pick: [cxs[j] + dx, cy + dy], put: [cxs[j] + d * sideReach, cy + dy], len: Math.max(1, Math.min(3, Math.round(sideReach - Math.abs(dx)))) };
            }),
          });
        }
        belts.push({ item: side.id, role: side.role, y: yT, air: true, row: r });
      }
      y = cy + (above.length ? eA + above.length : g.bodyAbove) + 1;
    }
  } else if (kind === 'comb') {
    const { lanes } = plan.sides;
    const xsOf = (r) => (r % 2 && slide ? cxs.map((x) => x + slide) : cxs);
    for (let c = 0; c <= rows; c++) {
      const lane = lanes[c % 2];
      const k = lane.length;
      const up = y + k + eB; // 上面那排的中心
      const down = y - 1 - eA; // 下面那排的中心
      if (c < rows) rowsOut.push({ cy: up, cxs: xsOf(c) });
      lane.forEach(({ it, top, bottom }, j) => {
        belts.push({ item: it.id, role: it.role, y: y + j, straight: true, row: c });
        if (c) for (const off of top) take(down, xsOf(c - 1), 'top', off, y + j, j + 1, it, c - 1);
        if (c < rows) for (const off of bottom) take(up, xsOf(c), 'bottom', off, y + j, k - j, it, c);
      });
      if (side && c % 2) {
        // 上下两排的夹带都升到第 1 层，过了原料带，从两边并进压在中间那条正上方的收产物的带
        const yT = y + (k >> 1);
        for (const [r, cy, dir] of [[c - 1, down, 1], [c, up, -1]]) {
          if (r >= rows) continue;
          const xs = xsOf(r);
          const slots = dir > 0 ? SIDE : SIDE_DOWN;
          for (let i = 0; i < m; i += 2) {
            const x = xs[i] + sideOff;
            const cells = [[x, cy - dir, 0], [x, cy, 0], [x, cy + dir, 0.5]];
            for (let yy = cy + 2 * dir; yy !== yT; yy += dir) cells.push([x, yy, 1]);
            const taps = [[i, slots.left.slot, 1], ...(i + 1 < m ? [[i + 1, slots.right.slot, -1]] : [])];
            gaps.push({
              item: side.id, cells, merge: [x, yT, 1],
              taps: taps.map(([j, slot, d]) => {
                const [dx, dy] = g.slotPos[slot];
                return { row: r, i: j, cx: xs[j], cy, slot, col: x, pick: [xs[j] + dx, cy + dy], put: [xs[j] + d * sideReach, cy + dy], len: Math.max(1, Math.min(3, Math.round(sideReach - Math.abs(dx)))) };
              }),
            });
          }
        }
        belts.push({ item: side.id, role: side.role, y: yT, air: true, row: c });
      }
      y = up + eA + 1;
    }
    y = rowsOut.at(-1).cy + eA + lanes[rows % 2].length + 1;
  } else {
    const { channel, outer } = plan.sides;
    const c = channel.length;
    const o2 = outer.length;
    const sn = plan.sides.snake ?? [];
    for (let p = 0; p < rows; p++) {
      const yA = y + (o2 ? eB + o2 : g.bodyBelow);
      const yB = yA + eA + c + 1 + eB;
      // 上排和下排本体不能叠（通道 0 条时）：格子不重、碰撞体也不碰（制造台 3.2 格高，中心隔 4）
      const yB2 = Math.max(yB, yA + g.bodyAbove + g.bodyBelow + 1, yA + Math.ceil(g.collider[1] - 1e-9));
      const cxsB = offB ? cxs.map((x) => x + offB) : cxs;
      rowsOut.push({ cy: yA, cxs, yaw: g.yaw?.top ?? 0 }, { cy: yB2, cxs: cxsB, yaw: g.yaw?.bottom ?? 0 });
      // 蛇形两条都在通道里时，后一组两条对调：东头两个 U 一个套一个（跨的行少的在里圈），不交叉
      const chHere = sn.length === 2 && p % 2 === 1 ? [channel[1], channel[0]] : channel;
      chHere.forEach((it, i) => {
        const by = yA + eA + 1 + i;
        belts.push({ item: it.id, role: it.role, y: by, straight: true, row: 2 * p, ch: true });
        take(yA, cxs, 'top', plan.sides.ch.A[i], by, i + 1, it, 2 * p);
        // 上排：接 ch(i) 的长度 c - i
        const j = c - 1 - i; // 上排第 j 近的就是 ch(i)
        take(yB2, cxsB, 'bottom', plan.sides.ch.B[j], by, yB2 - eB - by, it, 2 * p + 1);
      });
      // 外侧绕一圈：第 d 条在下排下面第 d 行、上排上面第 d 行，东头在 lastRight + d 那一列竖着连起来（里圈在里）
      outer.forEach(({ it, cols, stub, seg }, i) => {
        const d = i + 1;
        const ya = yA - eB - d;
        const yb = yB2 + eA + d;
        belts.push({ item: it.id, role: it.role, y: ya, other: yb, d, row: 2 * p });
        // 面对面双排的产物（照用户原图「奇异物质-1350」）：从东边侧口放到两台之间那列的竖带上，竖带流到背后绕一圈回站的带，从流向右边并进去
        if (stub) {
          for (const [cy, xs, sd, yT, rowI] of [[yA, cxs, 'top', ya, 2 * p], [yB2, cxsB, 'bottom', yb, 2 * p + 1]]) {
            const sp = g.stubSlot[sd];
            xs.forEach((cx, idx) => {
              const sx = cx + g.stubK;
              const sy = cy + Math.round(sp.dy);
              const cells = [];
              for (let yy = sy, step = yT > sy ? 1 : -1; yy !== yT; yy += step) cells.push([sx, yy, 0]);
              stubs.push({ item: it.id, cells, merge: [sx, yT], row: rowI, i: idx, cx, cy, slot: sp.slot, pick: [cx + sp.dx, cy + sp.dy], put: [sx, cy + sp.dy], len: Math.round(g.stubK - sp.dx) });
            });
          }
        } else if (seg) {
          const [i0, i1] = segRange(m, seg);
          for (const off of cols) {
            take(yA, cxs.slice(i0, i1), 'bottom', off, ya, d, it, 2 * p, i0);
            take(yB2, cxsB.slice(i0, i1), 'top', off, yb, d, it, 2 * p + 1, i0);
          }
        } else for (const off of cols) {
          take(yA, cxs, 'bottom', off, ya, d, it, 2 * p);
          take(yB2, cxsB, 'top', off, yb, d, it, 2 * p + 1);
        }
        // 两排各用一条（split）：不绕圈，换成下排下侧、上排上侧各一条直带
        if (outer[i].split) {
          belts.pop();
          belts.push({ item: it.id, role: it.role, y: ya, straight: true, row: 2 * p }, { item: it.id, role: it.role, y: yb, straight: true, row: 2 * p + 1 });
        }
      });
      y = yB2 + (o2 ? eA + o2 : g.bodyAbove) + 1;
    }
    // 蛇形：第 2j、2j+1 组通道里同一种原料并成一条：从站出来走第 2j 组的通道，东头竖着上到第 2j+1 组的通道往西走到头，后一组不另接站口
    for (let p = 0; p + 1 < rows; p += 2) for (const it of sn) {
      const a = belts.find((b) => b.ch && b.item === it.id && b.row === 2 * p);
      const b2 = belts.find((b) => b.ch && b.item === it.id && b.row === 2 * p + 2);
      belts.splice(belts.indexOf(b2), 1);
      Object.assign(a, { straight: false, snake: true, other: b2.y });
    }
  }
  if (plan.fold) y = foldRows(plan, g, rowsOut, belts, sorters) + 1;
  // 每条带在工厂区里到哪一列为止：直带到最东那根分拣器；绕圈的到东头那一竖
  const maxCol = Math.max(...sorters.map((s) => Math.max(...s.cxs) + s.off), ...stubs.map((t) => t.merge[0]));
  const xEnd = Math.max(lastRight, maxCol);
  const minCol = Math.min(...sorters.map((s) => Math.min(...s.cxs) + s.off));
  const nS = kind === 'pair' ? plan.sides.snake?.length ?? 0 : 0; // 蛇形占东头几列（在工厂和绕圈的带之间）
  // 左右两座站（splitStations）：右边站的带从图东头往西走到最西那根分拣器。xR 是工厂区东边界（右边站那半张图左右翻过来的 x0 就在这一列）
  let xR = null;
  if (plan.of) {
    const rightOf = (cx) => { const c = colliderOf(g, cx, 0); return c.x + c.w / 2; };
    xR = Math.max(lastRight, Math.floor(rightOf(cxs[m - 1] + slide) + BELT_BALL.r / CELL_M / Math.min(1, o.ew) + 1e-9));
    for (const b of belts) b.st = plan.of.get(b.item);
  }
  for (const b of belts) {
    if (b.snake) continue;
    if (b.air) {
      // 过了右边站那条原料带的头（xh）再往下降：xh − 1 还在第 1 层，xh − 2 半层，再往西落地
      const xh = Math.min(...sorters.filter((s) => s.beltY === b.y).map((s) => Math.min(...s.cxs) + s.off));
      if (xh - 2 < x0) throw new Error('一塔一物：收产物的带落不了地');
      const xe = Math.max(...gaps.filter((q) => q.merge[1] === b.y).map((q) => q.merge[0])) + 1; // 最东那条夹带再往东多一节：夹带都从侧面并
      b.cells = [];
      for (let x = x0; x <= xe; x++) b.cells.push([x, b.y, x >= xh - 1 ? 1 : x === xh - 2 ? 0.5 : 0]);
    } else if (b.st === 1) {
      const xe = Math.min(...sorters.filter((s) => s.beltY === b.y).map((s) => Math.min(...s.cxs) + s.off));
      b.cells = [];
      for (let x = xR; x >= xe; x--) b.cells.push([x, b.y, 0]);
    } else {
      const { lane = b.y, z = 0, oz = 0, ring = b.d } = b; // 叠带的（foldRows）：在哪一行、多高，绕圈的那头多高，东头第几圈
      const xl = b.straight ? Math.max(...sorters.filter((s) => s.beltY === lane && s.z === b.z).map((s) => Math.max(...s.cxs) + s.off)) : xEnd + nS + ring;
      b.cells = [];
      if (lane === b.y) for (let x = x0; x <= xl; x++) b.cells.push([x, lane, z]);
      else {
        // 站口那段自己走一行，到工厂西头 J 那一列升半层，叠到另一条头顶
        for (let x = x0; x <= J; x++) b.cells.push([x, b.y, 0]);
        for (let yy = b.y; yy !== lane;) b.cells.push([J, (yy += Math.sign(lane - yy)), z]);
        for (let x = J + 1; x <= xl; x++) b.cells.push([x, lane, z]);
      }
      if (b.straight) continue;
      const step = b.other > lane ? 1 : -1;
      for (let yy = lane + step; yy !== b.other; yy += step) b.cells.push([xl, yy, z]);
      for (let x = xl; x >= minCol; x--) b.cells.push([x, b.other, oz]);
    }
  }
  // 蛇形：东头那一竖在最东一台和绕圈的带之间（同一组两条时跨的行少的在西、里圈），路过地面上的带子（绕圈带的横段）那格抬半层
  if (nS) {
    const ground = new Set(belts.filter((b) => !b.snake).flatMap((b) => b.cells.filter((q) => q[2] === 0).map(([x, yy]) => `${x},${yy}`)));
    const groups = new Map();
    for (const b of belts) if (b.snake) groups.set(b.row, [...(groups.get(b.row) ?? []), b]);
    for (const list of groups.values()) {
      list.sort((a, b) => a.other - a.y - (b.other - b.y)).forEach((b, i) => {
        const xs = xEnd + 1 + i;
        b.cells = [];
        for (let x = x0; x <= xs; x++) b.cells.push([x, b.y, 0]);
        for (let yy = b.y + 1; yy < b.other; yy++) b.cells.push([xs, yy, ground.has(`${xs},${yy}`) ? 0.5 : 0]);
        for (let x = xs; x >= minCol; x--) b.cells.push([x, b.other, 0]);
      });
    }
  }
  const { feeds, pilers } = zone ? collectZone(belts, sorters, plan, J, zone) : { feeds: [], pilers: [] };
  // 反着放的集装分拣器从下游一格取。两段之间那格有够外侧带的分拣器跨过去时，整根往上游挪一格
  if (restackOf(plan, o)) for (const pl of pilers) {
    const over = (x) => sorters.some((s) => s.cxs.some((cx) => cx + s.off === x) && (pl.y - s.cy) * (pl.y - s.beltY) <= 0);
    pl.up = over(pl.x + pl.dx) && !over(pl.x - pl.dx) ? 1 : 0;
  }
  return { rows: rowsOut, belts, sorters, stubs, gaps, xR, feeds, pilers, top: y - 1, xEnd: xEnd + (kind === 'pair' ? plan.sides.outer.length + nS : 0), trail: trailOn ? lastRight : null };
}

/**
 * 叠带（plan.fold）：工厂和工厂之间那几条平行的带两条叠成一行，一条在地面、一条高半层，都是直的，上面的工厂跟着往下挪。
 * 分拣器不能从半层带底下穿过去，所以叠着的那行挨着要接它的工厂。一处空档里：
 * - 两排共用的两条（双排通道）：叠成一行，上下四根分拣器各占一列（foldSides 错开好了）；
 * - 下面那排一条、上面那排一条：叠成一行，两边的分拣器错开列；错不开就照旧两行；
 * - 一排自己的两条叠成一行；三条的近的那条单独一行，远的两条叠一行。
 * 接站的那段照旧各走一行、都在地面（喷涂机、站口都不变）：高半层的那条在站前走旁边工厂那一行的空地，到工厂西头再叠上去。
 * 主产物要分两段收的那条（collectZone）旁边不叠。改 rowsOut、belts（y 接站那段的行，lane 工厂区的行，z、oz 高度，ring 东头第几圈）、sorters；返回最上面那行
 */
function foldRows(plan, g, rowsOut, belts, sorters) {
  const [eA, eB] = [g.edgeAbove, g.edgeBelow];
  const old = rowsOut.map((r) => r.cy);
  const lanes = belts.flatMap((b) => [{ b, y: b.y, port: true }, ...(b.other != null ? [{ b, y: b.other, port: false }] : [])]);
  for (const l of lanes) {
    l.arms = sorters.filter((s) => s.beltY === l.y);
    l.z = 0;
    l.ring = l.b.d;
    l.gap = l.arms[0].row + (l.arms[0].side === 'top' ? 1 : 0);
  }
  let top = 0;
  for (let i = 0; i <= old.length; i++) {
    const list = lanes.filter((l) => l.gap === i).sort((p, q) => p.y - q.y);
    const low = list.filter((l) => l.arms.every((s) => s.side === 'top')); // 只接下面那排的，近的在前
    const high = list.filter((l) => l.arms.every((s) => s.side === 'bottom')).reverse(); // 只接上面那排的，近的在前
    const both = list.length - low.length - high.length;
    const at = new Map(list.map((l, k) => [l, k])); // 从下往上数第几行
    let h = list.length;
    const lift = (l, port) => Object.assign(l, { z: 0.5 }, l.port ? { portAt: port } : null); // port：接站那段走下面（−1）还是上面（1）那排工厂的那一行
    if (plan.collect && list.some((l) => l.b.item === plan.collect.item)) h = list.length; // 收主产物的那条要用旁边的空行
    else if (both === 2 && list.length === 2) {
      if (plan.sides.stack) (h = 1), at.set(list[1], 0), lift(list[1], 1);
    } else if (!both && low.length === 1 && high.length === 1) {
      const cols = apartCols(g, low[0].arms, high[0].arms, rowsOut);
      if (cols) {
        [low[0], high[0]].forEach((l, k) => l.arms.forEach((s, j) => (s.off = cols[k][j])));
        h = 1;
        at.set(high[0], 0);
        if (high[0].port) lift(low[0], -1);
        else lift(high[0], 1);
      }
    } else if (!both && list.length) {
      const rows = (n) => (n > 2 ? n - 1 : Math.min(n, 1));
      h = rows(low.length) + rows(high.length);
      for (const [side, dir] of [[low, -1], [high, 1]]) side.forEach((l, k) => {
        const far = side.length < 3 ? 0 : Math.min(k, side.length - 2); // 离自己那排第几行
        at.set(l, dir < 0 ? far : h - 1 - far);
        l.ring = far + 1;
        if (side.length > 1 && k === (side.length < 3 ? 0 : side.length - 1)) lift(l, dir);
      });
    }
    // 这一处空档收掉几行，上面的跟着往下挪；两排的本体、碰撞体不能叠
    const below = i ? rowsOut[i - 1].cy : null;
    if (i < old.length) {
      const cy = !i ? (h ? h + eB : g.bodyBelow)
        : h === list.length ? below + old[i] - old[i - 1]
          : below + Math.max(eA + h + 1 + eB, g.bodyAbove + g.bodyBelow + 1, Math.ceil(g.collider[1] - 1e-9));
      rowsOut[i] = { ...rowsOut[i], cy };
    } else top = below + (h ? eA + h : g.bodyAbove);
    for (const l of list) {
      const y = i ? below + eA + 1 + at.get(l) : at.get(l);
      l.now = high.includes(l) && !(low.length && h === 1) ? rowsOut[i].cy - eB - h + at.get(l) : y;
      l.portY = l.portAt ? (l.portAt < 0 ? below + eA : rowsOut[i].cy - eB) : l.now;
    }
  }
  for (const l of lanes) {
    if (l.port) Object.assign(l.b, { y: l.portY, lane: l.now, z: l.z, ring: Math.max(l.ring ?? 0, l.b.ring ?? 0) });
    else Object.assign(l.b, { other: l.now, oz: l.z, ring: Math.max(l.ring ?? 0, l.b.ring ?? 0) });
    for (const s of l.arms) {
      const { cy } = rowsOut[s.row];
      Object.assign(s, { cy, beltY: l.now, z: l.z, d: Math.abs(l.now - cy) - (s.side === 'top' ? eA : eB) });
    }
  }
  return top;
}

/** 上下两排工厂的分拣器伸到同一行：两边各要几列（offs 一边一组，相对工厂中心，近中心的先）、上排比下排往右错 off 列时会不会顶上 */
function facing(g, lows, highs, off) {
  const real = (side, c) => (g.slotPosSide?.[side] ?? g.slotPos)?.[g.slots[side][c]]?.[0] ?? c * SIDE_SLOT;
  return lows.some((a) => highs.some((b) => [-1, 0, 1].some((k) => {
    const [cl, ch] = [0, off + k * g.pitch];
    if (Math.round(cl + a) === Math.round(ch + b)) return true;
    const [sl, sh] = [real('top', a), real('bottom', b)];
    return cl <= ch ? faceTooClose(cl, sl, ch, sh) : faceTooClose(ch, sh, cl, sl);
  })));
}

/** 下排、上排各一条带叠成一行时两边的分拣器用哪几列：返回 [下排的, 上排的] 或 null（错不开） */
function apartCols(g, low, high, rowsOut) {
  const off = rowsOut[high[0].row].cxs[0] - rowsOut[low[0].row].cxs[0];
  let best = null;
  for (const a of combos(colsOf(g, 'top'), low.length)) for (const b of combos(colsOf(g, 'bottom'), high.length)) {
    if (facing(g, a, b, off)) continue;
    const cost = [...a, ...b].reduce((s, c) => s + Math.abs(c), 0);
    if (!best || cost < best.cost) best = { cost, cols: [a, b] };
  }
  return best?.cols ?? null;
}

/** 双排通道里两条带要叠成一行：四根分拣器各占一列，上排往右错开 offB 列。错不开的（熔炉两台只隔 3 列）照旧两行 */
function foldSides(sides, g, o) {
  if (sides.channel?.length !== 2 || sides.offB || sides.channel.some((it) => it.rate > speedOf(o, 1, it) + 1e-9)) return sides;
  for (const offB of [0, 1, 2]) for (const A of combos(colsOf(g, 'top'), 2)) for (const B of combos(colsOf(g, 'bottom'), 2)) {
    if (!facing(g, A, B, offB)) return { ...sides, ch: { A, B }, offB, stack: true };
  }
  return sides;
}

/**
 * 收主产物照用户原图「铁块-21600」（黑雾版本一物一塔增产）：产物带往站流，一条带要运的超过带速时分两段（collect.k：从西数第 k 台起是东段）：
 * 东段收满一条带，在两段之间的空位过一台集装机（单层 → 2 层），升到第 1 层从西段头顶飞过去；西段在地面另起一条收满，到工厂西头过一台；
 * 高架那条在那里往工厂那侧拐一行、落回地面，从侧面并进西段，再过一台（→ 4 层）：一条带运两条带速。
 * 两条并一条（collect.merge）：收产物的带按上下顺序两两一对，上面那条叠完往南拐，竖着下来，路过地面上的带子那一格抬半层（第 0.5 层，照原图
 * 「铁块-21600」站前那几竖），从侧面并进下面那条（它上面那行空着就从上面并，不然绕到下面那行往西一格再并），一对一个口；不分两段时各过一台再并。
 * 集装机放在地面直带上，前后各一节同一条带（第 36 条），并带点离集装机至少 3 格（第 43 条），高架带不从集装机和它下游那格头顶第 1 层过（第 54 条）。
 * 自动集装机：西段 J−1、并带点 J−4、再一台 J−7。反向分拣器：J 放、J−1 取，东段在 J−2 落地并入，
 * 中间空一格再从 J−5 取回 J−4，保证两段的料都过第二根。两排再并时，竖带从最后一根的取料格下游拐。
 * 改 belts（西段留着接站，并进去的挪到 feeds），返回 { feeds, pilers }
 */
function collectZone(belts, sorters, plan, J, zone) {
  const { item, k, merge } = plan.collect;
  const feeds = [];
  const pilers = [];
  const pile = (x, y) => pilers.push({ x, y, dx: -1, dy: 0 });
  const rowsY = new Set(belts.flatMap((b) => [b.y, b.other].filter((v) => v != null))); // 工厂西头这一段每条带都直着过
  const xsOf = (b, pred) => sorters.filter((s) => s.beltY === b.y).flatMap((s) => s.cxs.flatMap((cx, i) => (pred(i) ? [cx + s.off] : [])));
  const prods = belts.filter((b) => b.item === item && b.role === 'out' && b.straight);
  for (const b of prods) {
    if (k) {
      // 往工厂那侧（分拣器从那边来）拐一行，那一行在这一段是空的
      const cy = sorters.find((s) => s.beltY === b.y).cy;
      const s = [Math.sign(cy - b.y), -Math.sign(cy - b.y)].find((d) => !rowsY.has(b.y + d));
      if (!s) throw new Error('一塔一物：收产物的带两边都有带子，分不了两段');
      const xW = Math.max(...xsOf(b, (i) => i < k));
      const xE = Math.min(...xsOf(b, (i) => i >= k));
      const xEnd = Math.max(...xsOf(b, (i) => i >= k));
      const px = Math.min(Math.max(Math.round((xW + xE) / 2), xW + 3), xE - 2);
      const cells = [];
      for (let x = xEnd; x >= px - 2; x--) cells.push([x, b.y, x === px - 2 ? 0.5 : 0]);
      for (let x = px - 3; x >= J; x--) cells.push([x, b.y, 1]);
      const join = J - zone.join;
      cells.push([J, b.y + s, 1], [J - 1, b.y + s, 0.5]);
      for (let x = J - 2; x >= join; x--) cells.push([x, b.y + s, 0]);
      feeds.push({ item, cells, merge: [join, b.y] });
      pile(px, b.y);
      pile(J - zone.first, b.y);
      b.cells = b.cells.filter(([x]) => x <= xW);
      b.collect = 2;
    }
    pile(J - zone.last, b.y);
  }
  if (merge) {
    const sorted = [...prods].sort((a, b) => a.y - b.y);
    for (let i = 0; i + 1 < sorted.length; i += 2) {
      const [A, B] = sorted.slice(i, i + 2);
      const M = J - zone.last - 3;
      const above = !rowsY.has(A.y + 1);
      if (!above && rowsY.has(A.y - 1)) throw new Error('一塔一物：收产物的带上下都有带子，并不进去');
      const V = above ? M : M + 1; // 竖着下来那列
      const cells = [];
      for (let x = Math.max(...B.cells.map(([cx]) => cx)); x >= V; x--) cells.push([x, B.y, 0]);
      for (let yy = B.y - 1; yy > (above ? A.y : A.y - 1); yy--) cells.push([V, yy, rowsY.has(yy) ? 0.5 : 0]);
      if (!above) cells.push([V, A.y - 1, 0], [M, A.y - 1, 0]);
      feeds.push({ item, cells, merge: [M, A.y] });
      belts.splice(belts.indexOf(B), 1);
      A.collect = (A.collect ?? 1) + (B.collect ?? 1);
    }
  }
  return { feeds, pilers };
}


/**
 * 几份照 grid 排成几行几列（隔 Dx、Dy，一份 W × H，nodes 从 0 数），份和份的供电设施连不连得成一张网（每份自己是连着的）。
 * 够不着的在两份之间的空档里补电线杆（最多 LINK_POLES 根）：返回要补的 [{ x, y, across }]（across 往东那一对，否则往北那一对；
 * 坐标从前一份的西南角数），补了也连不上返回 null。配电站够得远，不补
 */
const LINK_POLES = 3;
function linkPoles(nodes, grid, W, H, Dx, Dy, o) {
  if (!nodes.length) return [];
  const { link } = powerReach(o.power);
  const near = (a, b) => (o.powerEw * (b.x - a.x)) ** 2 + (b.y - a.y) ** 2 <= link * link;
  const pk = o.ew < 1 ? [o.ew, 1] : null;
  const poles = [];
  for (const across of [false, true]) {
    if ((across ? grid.cols : grid.rowsPer) < 2) continue;
    const next = nodes.map((n) => (across ? { x: n.x + Dx, y: n.y } : { x: n.x, y: n.y + Dy }));
    if (nodes.some((a) => next.some((b) => near(a, b)))) continue;
    if (o.power !== 'tesla') return null;
    // 从前一份这边一根根往后一份够：每根都挑离后一份最近的
    const [g0, g1, len] = across ? [W, Dx - 1, H] : [H, Dy - 1, W];
    const chain = [];
    const dist = (a) => Math.min(...next.map((b) => (o.powerEw * (b.x - a.x)) ** 2 + (b.y - a.y) ** 2));
    while (!chain.some((c) => next.some((b) => near(c, b)))) {
      if (chain.length === LINK_POLES) return null;
      const from = chain.length ? [chain.at(-1)] : nodes;
      const all = [...nodes, ...next, ...poles, ...chain];
      let best = null;
      for (let s = g0; s <= g1; s++) for (let q = 0; q < len; q++) {
        const at = across ? { x: s, y: q } : { x: q, y: s };
        if (!across && [PRO_X, W - 1 - PRO_X].some((c) => Math.abs(at.x - c) < 6)) continue; // 站和喷涂机那几列，增产剂带从这里往上接
        if (!from.some((a) => near(a, at)) || !all.every((a) => powerApart(TESLA, TESLA, a.x - at.x, a.y - at.y, pk))) continue;
        const far = dist(at);
        if (!best || far < best.far) best = { ...at, far };
      }
      if (!best || (chain.length && best.far >= chain.at(-1).far)) return null;
      chain.push({ ...best, across });
    }
    poles.push(...chain);
  }
  return poles;
}

/** 按哪档纬度贴（独立检查、监测器用的范围）：赤道、高纬可以贴到那档的所有带 */
const pasteZone = (o) => (o.geoZone === 'equator' || o.geoZone === 'high' ? freeZone(o.geoZone) : latZone(o.geoZone));

/** 一份 W × H（nodes 是里头的供电设施）几份照 grid 叠起来，电连不连得成一张网：和独立检查一样，照叠好的行数算能贴到的最宽的格 */
const joinsUp = (nodes, grid, W, H, Dx, Dy, o) => !o.power || !!linkPoles(nodes, grid, W, H, Dx, Dy, { ...o, powerEw: o.geoZone ? widestEW(pasteZone(o), grid.height) : o.powerEw });

/** 满载只贴同一张，选装得下且能整除总数的最大份数。 */
export function fullStack(copies, capacity) {
  let n = Math.min(copies, capacity);
  while (copies % n) n--;
  return n;
}

/** 叠好的一份（emit 的返回）几份叠成一张排几行几列（stackCopies）、隔多远。叠带的先挑电连得上的 */
function sheetOf(one, { copies, o, lim, stackZone, full = false }) {
  const { width, height, trim = 0 } = one;
  const { Dx, Dy, subs } = pitchOf(one, o);
  const nodes = subs.map((b) => b.localOffset[0]);
  const linked = (grid) => joinsUp(nodes, grid, width, height, Dx, Dy, o);
  // 几行几列照站前收紧之前的宽度挑：单份窄了几列就改成左右排，整张反而更大
  const fit = (n) => {
    const grid = o.noStation ? columnOf(n, width, height, Dy, lim) : gridOf(n, width + trim, height, Dx + trim, Dy, lim, one.folded ? linked : null);
    // 高纬度叠得太高，试着往东排。不能少放一份，也不能把后一列的带口堵住。
    if (stackZone && !o.noStation && grid.height > stackZone.rows && height <= stackZone.rows) {
      const wide = gridOf(n, width, height, Dx, Dy, stackZone, linked);
      if (wide.width <= stackZone.cells && wide.rowsPer * wide.cols >= n && linked(wide)) return wide;
    }
    return grid;
  };
  let grid = fit(copies);
  const capacity = Math.min(copies, grid.rowsPer * grid.cols);
  const count = full ? fullStack(copies, capacity) : capacity;
  if (count < capacity) grid = fit(count);
  return { Dx, Dy, subs, grid, count, linked: copies < 2 || linked(grid) };
}

/** 收主产物的带分两段时西段收几台（从西数第 k 台起是东段）：一条带运不过来才分，两段各不超过带速、尽量一样长；分不了返回 null */
function splitAt(m, u, cap) {
  if (m * u <= cap + 1e-9) return 0;
  const lo = m - Math.floor(cap / u + 1e-9);
  const hi = Math.floor(cap / u + 1e-9);
  if (lo > hi || lo < 1) return null;
  return Math.min(hi, Math.max(lo, Math.round(m / 2)));
}

/** 一条收产物的带到站前叠完剩几个格位（plan/piling.js 的模型，推断）：分两段时两段各过一台、并起来再过一台；不分时过一台 */
function rowSlots(m, u, cap, k) {
  if (!k) return slotsOf(pileOnce([0, m * u, 0, 0, 0], cap, m * u));
  const E = pileOnce([0, (m - k) * u, 0, 0, 0], cap, (m - k) * u);
  const W = pileOnce([0, k * u, 0, 0, 0], cap, k * u);
  const c = E.map((v, i) => v + W[i]);
  if (slotsOf(c) > cap + 1e-6) return Infinity;
  return slotsOf(pileOnce(c, cap, slotsOf(E)));
}

/**
 * 排里的空位：分两段那处（pile），再给供电每 k 台至少留一个（比 k 台长的一段从西头起每 k 台切一刀；没有分段时就是每 k 台一个）。
 * lead：西头另有一段空地（collectZone）时第一刀提前几台，配电站在那段空地和第一个空位之间够得着（排得成网格）
 */
function cutsOf(m, k, pile = [], lead = 0) {
  const out = new Set(pile);
  if (k > 0) {
    const ends = [0, ...pile, m];
    for (let s = 0; s + 1 < ends.length; s++) {
      if (ends[s + 1] - ends[s] <= k) continue; // 这一段本来就不长于 k 台，不用另留
      for (let j = ends[s] + (s ? k : Math.max(2, k - lead)); j < ends[s + 1]; j += k) out.add(j);
    }
  }
  return [...out].sort((a, b) => a - b);
}

/**
 * 站口接到各条带：targets 按 y 从小到大（接站那头的 y）。站口按逆时针（从西边略偏南起）的顺序 5,6,7,8,9,10,11,0,1,2,3 对应 y 从小到大，
 * 4 号放最下或最上，这样各条带在地面上不交叉。东边 3 个口对着中间 3 条带，口的 y 和带的 y 不一样时在 jogX 起那几列拐过去。
 * 返回 { cS, routes: [{ slot, cells（从口往外，到 x0 - 1 为止） }] } 或 null。west：西边的口再往西几列才拐；at：站高定死在这一行（左右两座站要一样高）
 */
function manifold(ys, x0, jogX, cols, west = 0, at = null) {
  const n = ys.length;
  if (n > 12 || !n) return null;
  let best = null;
  const nE = Math.min(3, n);
  for (let e = 0; e + nE <= n; e++) {
    const below = e;
    const above = n - e - nE;
    // 南边 3 个 + 西边 5 号（+ 4 号），北边 3 个 + 西边 3 号（+ 4 号）
    if (below > 5 || above > 5 || below + above > 9 || (below === 5 && above === 5)) continue;
    for (const eSlots of eSlotChoices(nE)) {
      for (let cS = at ?? ys[0] - 2; cS <= (at ?? ys[n - 1] + 2); cS++) {
        const r = tryManifold(ys, e, nE, eSlots, cS, x0, jogX, cols, west);
        if (r && (!best || r.cost < best.cost)) best = r;
      }
    }
  }
  return best;
}
function eSlotChoices(nE) {
  if (nE === 3) return [[9, 10, 11]];
  if (nE === 2) return [[9, 10], [10, 11], [9, 11]];
  return [[10], [9], [11]];
}
function tryManifold(ys, e, nE, eSlots, cS, x0, jogX, cols, west) {
  const n = ys.length;
  const assign = []; // [slot, y]
  // 南：从 E 组往下，近的给 8、7、6，再 5、4
  const belowYs = ys.slice(0, e).reverse(); // 从近到远
  const sSlots = [8, 7, 6, 5, 4];
  belowYs.forEach((y, i) => assign.push([sSlots[i], y]));
  const aboveYs = ys.slice(e + nE);
  const nSlots = [0, 1, 2, 3, 4];
  aboveYs.forEach((y, i) => assign.push([nSlots[i], y]));
  ys.slice(e, e + nE).forEach((y, i) => assign.push([eSlots[i], y]));
  if (assign.filter(([s]) => s === 4).length > 1) return null;
  // 南北两侧：带至少离站中心 NEAR 行；西边的口不受这个限（绕到外面）
  for (const [s, y] of assign) {
    const dir = PORT[s][2];
    if (dir === 'S' && y > cS - NEAR) return null;
    if (dir === 'N' && y < cS + NEAR) return null;
    if (s === 5 && y > cS - NEAR) return null;
    if (s === 3 && y < cS + NEAR) return null;
    if (s === 4 && Math.abs(y - cS) < NEAR) return null;
  }
  // 东边拐弯：往北拐的按口从高到低排，往南的反过来。南北两组错开，共用同几列
  const jogs = new Map();
  const up = assign.filter(([s, y]) => PORT[s][2] === 'E' && y > cS + PORT[s][1]).sort((a, b) => PORT[b[0]][1] - PORT[a[0]][1]);
  const down = assign.filter(([s, y]) => PORT[s][2] === 'E' && y < cS + PORT[s][1]).sort((a, b) => PORT[a[0]][1] - PORT[b[0]][1]);
  if (Math.max(up.length, down.length) > cols) return null;
  up.forEach(([s], i) => jogs.set(s, jogX + i));
  down.forEach(([s], i) => jogs.set(s, jogX + i));
  let cost = 0;
  const routes = [];
  for (const [s, y] of assign) {
    const [px, py, dir] = PORT[s];
    const cells = [];
    let x = px;
    let yy = cS + py;
    const push = () => cells.push([x, yy, 0]);
    push();
    if (dir === 'E') {
      const xj = jogs.get(s) ?? null;
      if (xj != null) {
        while (x < xj) { x++; push(); }
        const st = y > yy ? 1 : -1;
        while (yy !== y) { yy += st; push(); }
      }
    } else if (dir === 'N' || dir === 'S') {
      const st = dir === 'N' ? 1 : -1;
      while (yy !== y) { yy += st; push(); }
    } else {
      const wx = W_TURN[s] - west;
      while (x > wx) { x--; push(); }
      const st = y > yy ? 1 : -1;
      while (yy !== y) { yy += st; push(); }
    }
    while (x < x0 - 1) { x++; push(); }
    cost += cells.length;
    routes.push({ slot: s, y, cells });
  }
  return { cS, routes, cost };
}

/** 不接站：每条带就在自己那一行，从 MOUTH_X 笔直到工厂区前一列（返回同 manifold） */
function mouths(ys, x0, cS = Math.round((ys[0] + ys.at(-1)) / 2)) {
  return { cS, cost: 0, routes: ys.map((y) => ({ slot: 0, y, cells: Array.from({ length: x0 - MOUTH_X }, (_, i) => [MOUTH_X + i, y, 0]) })) };
}

/** 外框：所有建筑占的格（站按 ±3，工厂按本体） */
function bounds(pts) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) {
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  return { x0, y0, x1, y1, width: x1 - x0 + 1, height: y1 - y0 + 1 };
}

/**
 * 摆出整张（还没供电）：返回所有东西的位置。plan = { kind, rows, m, cuts, gapW, sides, collect }
 * open：不接站的，每条带从 MOUTH_X 那一列笔直进来（mouths），数是工厂再往东让几列（给供电设施腾地方）
 */
function draft(plan, g, o, spray, compact = false, open = null) {
  // 不喷也留出喷涂机那一格，站和工厂不挨着（用户 12/26）。选排时再多留一列直带，定下来以后最后一竖的下一列就能接工厂区。
  const jogX = JOG_X;
  if (plan.of) return draftTwo(plan, g, o, spray, compact, jogX, open);
  for (let cols = open ?? 0; cols <= (open ?? 3); cols++) {
    const x0 = jogX + cols + (compact ? 0 : 1);
    const blk = layoutBlock(plan, g, o, x0, compact);
    const ys = [...new Set(blk.belts.map((b) => b.y))];
    if (ys.length !== blk.belts.length) return null; // 同一行两条接站的带（不该有）
    ys.sort((a, b) => a - b);
    const mf = open == null ? manifold(ys, x0, jogX, cols, westOf(o)) : mouths(ys, x0);
    if (!mf) {
      if (ys.length > 12) return null;
      continue;
    }
    const { cS } = mf;
    // 整张往下挪，站中心在 (0, 0)
    const sh = (c) => [c[0], c[1] - cS, c[2]];
    const rows = blk.rows.map((r) => ({ cy: r.cy - cS, cxs: r.cxs, yaw: r.yaw ?? 0 }));
    const belts = blk.belts.map((b) => {
      const rt = mf.routes.find((r) => r.y === b.y);
      const cells = [...rt.cells.map(sh), ...b.cells.map(sh)];
      // 产物带反过来：从东头往西进站
      return { ...b, y: b.y - cS, slot: rt.slot, cells: b.role === 'out' ? cells.reverse() : cells, port: rt.cells.length };
    });
    const sorters = [];
    for (const s of blk.sorters) s.cxs.forEach((cx, i) => sorters.push({ ...s, cx, cy: s.cy - cS, beltY: s.beltY - cS, cxs: undefined, key: `${s.row},${(s.i0 ?? 0) + i}` }));
    const stubs = blk.stubs.map((t) => ({ ...t, cy: t.cy - cS, cells: t.cells.map(sh), merge: [t.merge[0], t.merge[1] - cS], pick: [t.pick[0], t.pick[1] - cS], put: [t.put[0], t.put[1] - cS], key: `${t.row},${t.i}` }));
    const feeds = blk.feeds.map((f) => ({ ...f, cells: f.cells.map(sh), merge: [f.merge[0], f.merge[1] - cS] }));
    const pilers = blk.pilers.map((pl) => ({ ...pl, y: pl.y - cS }));
    // 喷涂机：每条出站的原料带在 x = 6
    const coaters = spray ? belts.filter((b) => b.role === 'in').map((b) => {
      const c = b.cells.find((p) => p[0] === COATER_X && p[2] === 0);
      return c ? { x: c[0], y: c[1] } : null;
    }) : [];
    if (coaters.some((c) => !c)) return null;
    // 占的格
    const [hl, hr] = bodyHalf(g);
    const pts = open == null ? [[-3, -3], [3, 3]] : [];
    for (const r of rows) for (const cx of r.cxs) pts.push([cx - hl, r.cy - g.bodyBelow], [cx + hr, r.cy + g.bodyAbove]);
    if (blk.trail) for (const r of rows) pts.push([blk.trail, r.cy]); // 东头留的空位
    for (const b of belts) for (const c of b.cells) pts.push(c);
    for (const t of stubs) for (const c of t.cells) pts.push(c);
    for (const f of feeds) for (const c of f.cells) pts.push(c);
    const box = bounds(pts);
    // 增产剂带：第 1 层从上沿到下沿
    const proCells = spray ? Array.from({ length: box.height }, (_, i) => [PRO_X, box.y1 - i, 1]) : [];
    return { plan, x0, rows, belts, sorters, stubs, feeds, pilers, coaters, proCells, box, cS, open: open != null };
  }
  return null;
}

/** 两座同样的站中心东西向至少隔几格（按那档最窄的格） */
const stationApart = (o) => Math.ceil((o.station === 'pls' ? STATION_GAP_PLS : STATION_GAP) / o.ew);

/**
 * 左右各一座站（splitStations）的整张：左边同 draft，右边照左边的规矩左右翻过来（口位、拐弯、喷涂机、增产剂带都翻），两座站一样高、中心隔够站距。
 * 两边的增产剂带在下沿多一行连起来，只要从左上角一头接进来。返回同 draft，多 span（右边那座站的 x）
 */
function draftTwo(plan, g, o, spray, compact, jogX, open = null) {
  const flip = compact ? 0 : 1;
  const pairs = [];
  if (open != null) pairs.push([open, open]);
  else for (let a = 0; a <= 3; a++) for (let b = 0; b <= 3; b++) pairs.push([a, b]);
  pairs.sort((p, q) => p[0] + p[1] - q[0] - q[1] || p[0] - q[0]);
  const at = (cw, ce, padW, padE) => {
    const x0 = jogX + cw + flip + padW;
    const xe0 = jogX + ce + flip + padE; // 右边翻过来的 x0
    const blk = layoutBlock(plan, g, o, x0, compact);
    const ysOf = (k) => blk.belts.filter((b) => b.st === k).map((b) => b.y).sort((p, q) => p - q);
    const [yw, ye] = [ysOf(0), ysOf(1)];
    if (yw.length > 12 || ye.length > 12) return null;
    if (open != null) return { cS: 0, w: mouths(yw, x0, 0), e: mouths(ye, xe0, 0), blk, x0, span: blk.xR + xe0 };
    let best = null;
    for (let cS = Math.min(yw[0], ye[0]) - 2; cS <= Math.max(yw.at(-1), ye.at(-1)) + 2; cS++) {
      const w = manifold(yw, x0, jogX, cw, westOf(o), cS);
      const e = w && manifold(ye, xe0, jogX, ce, westOf(o), cS);
      if (e && (!best || w.cost + e.cost < best.cost)) best = { cS, w, e, cost: w.cost + e.cost };
    }
    return best && { ...best, blk, x0, span: blk.xR + xe0 };
  };
  let got = null;
  for (const [cw, ce] of pairs) {
    got = at(cw, ce, 0, 0);
    if (!got) continue;
    const less = stationApart(o) - got.span; // 工厂少、两座站离得太近：两边各垫几列，工厂留在正中
    if (less > 0 && open == null) got = at(cw, ce, less >> 1, less - (less >> 1));
    break;
  }
  if (!got) return null;
  const { cS, blk, span } = got;
  const sh = (c) => [c[0], c[1] - cS, c[2]];
  const turn = (c) => [span - c[0], c[1], c[2]]; // 右边那座站自己的坐标 → 整张的
  const FLIP = { 0: 2, 1: 1, 2: 0, 3: 11, 4: 10, 5: 9, 6: 8, 7: 7, 8: 6, 9: 5, 10: 4, 11: 3 }; // 左右翻过来以后那个口是几号
  const rows = blk.rows.map((r) => ({ cy: r.cy - cS, cxs: r.cxs, yaw: r.yaw ?? 0 }));
  const belts = blk.belts.map((b) => {
    const rt = (b.st ? got.e : got.w).routes.find((r) => r.y === b.y);
    const cells = [...(b.st ? rt.cells.map(turn) : rt.cells).map(sh), ...b.cells.map(sh)];
    return { ...b, y: b.y - cS, slot: b.st ? FLIP[rt.slot] : rt.slot, cells: b.role === 'out' ? cells.reverse() : cells, port: rt.cells.length };
  });
  const sorters = [];
  for (const s of blk.sorters) s.cxs.forEach((cx, i) => sorters.push({ ...s, cx, cy: s.cy - cS, beltY: s.beltY - cS, cxs: undefined, key: `${s.row},${i}` }));
  const gaps = blk.gaps.map((q) => ({ ...q, cells: q.cells.map(sh), merge: sh(q.merge), taps: q.taps.map((p) => ({ ...p, cy: p.cy - cS, pick: [p.pick[0], p.pick[1] - cS], put: [p.put[0], p.put[1] - cS], key: `${p.row},${p.i}` })) }));
  const coaters = spray ? belts.filter((b) => b.role === 'in').map((b) => {
    const cx = b.st ? span - COATER_X : COATER_X;
    const c = b.cells.find((p) => p[0] === cx && p[2] === 0);
    return c ? { x: c[0], y: c[1], yaw: b.st ? 270 : 90 } : null;
  }) : [];
  if (coaters.some((c) => !c)) return null;
  const [hl, hr] = bodyHalf(g);
  const pts = open == null ? [[-3, -3], [3, 3], [span - 3, -3], [span + 3, 3]] : [];
  for (const r of rows) for (const cx of r.cxs) pts.push([cx - hl, r.cy - g.bodyBelow], [cx + hr, r.cy + g.bodyAbove]);
  if (blk.trail) for (const r of rows) pts.push([blk.trail, r.cy]);
  for (const b of belts) for (const c of b.cells) pts.push(c);
  for (const q of gaps) for (const c of q.cells) pts.push(c);
  const box = bounds(pts);
  // 增产剂带（第 1 层）：左边从上沿到下沿再多一行，往东到右边，再往上到上沿
  let proCells = [];
  const pro = {};
  if (spray) {
    box.y0--;
    box.height++;
    const down = Array.from({ length: box.height }, (_, i) => [PRO_X, box.y1 - i, 1]);
    pro.cross = Array.from({ length: span - 2 * PRO_X - 1 }, (_, i) => [PRO_X + 1 + i, box.y0, 1]);
    pro.up = down.map(([, y, z]) => [span - PRO_X, y, z]).reverse();
    pro.down = down;
    proCells = [...down, ...pro.cross, ...pro.up];
  }
  return { plan, x0: got.x0, rows, belts, sorters, stubs: [], gaps, feeds: [], pilers: [], coaters, proCells, pro, box, cS, span, open: open != null };
}

/** 整张里几座站的中心（左边那座在 (0, 0)）；不接站的一座都没有 */
const stationsOf = (d) => (d.open ? [] : d.span ? [{ x: 0, y: 0 }, { x: d.span, y: 0 }] : [{ x: 0, y: 0 }]);

/** 被占的格：key "x,y" → { ground: 这格地面有东西, beltZ: [带子高度] } */
function occupancy(d, g) {
  const occ = new Map();
  const get = (x, y) => occ.get(`${x},${y}`) ?? occ.set(`${x},${y}`, { solid: false, beltZ: [] }).get(`${x},${y}`);
  for (const s of stationsOf(d)) for (let x = -3; x <= 3; x++) for (let y = -3; y <= 3; y++) get(s.x + x, s.y + y).solid = true; // 站
  for (const b of d.belts) for (const [x, y, z] of b.cells) get(x, y).beltZ.push(z);
  for (const [x, y, z] of d.proCells) get(x, y).beltZ.push(z);
  for (const s of d.sorters) {
    const x = s.cx + s.off;
    for (let y = Math.min(s.cy, s.beltY); y <= Math.max(s.cy, s.beltY); y++) get(x, y).solid = true;
  }
  for (const f of d.feeds) for (const [x, y, z] of f.cells) get(x, y).beltZ.push(z);
  for (const t of d.stubs) {
    for (const [x, y, z] of t.cells) get(x, y).beltZ.push(z);
    for (let x = Math.round(t.pick[0]); x < t.put[0]; x++) get(x, Math.round(t.pick[1])).solid = true; // 横着的分拣器
  }
  for (const q of d.gaps ?? []) {
    for (const [x, y, z] of q.cells) get(x, y).beltZ.push(z);
    for (const p of q.taps) for (let x = Math.min(p.cx, p.col); x <= Math.max(p.cx, p.col); x++) get(x, Math.round(p.pick[1])).solid = true;
  }
  for (const c of d.coaters) get(c.x, c.y).solid = true;
  return occ;
}

/**
 * 工厂占的地方（供电设施要避开的）：碰撞体（同 checker 的 box）和本体占的格取大。量子化工厂碰撞体 ±4、本体占 9 格，
 * 两台紧挨着时中间那格两边各压一半（gamedata 的 GEOMETRY_BY_ID），塔不能放在那格上
 */
const colliderOf = (g, cx, cy) => {
  const [hl, hr] = bodyHalf(g);
  // 碰撞体用 g 自己的（横着放的对撞机、研究站在 machineGeo 里另给了转好、放宽的一份，不是 rules/geometry.js 的游戏数据）
  const sx = g.colliderShift?.[0] ?? 0;
  const sy = g.colliderShift?.[1] ?? 0;
  const x0 = Math.min(cx + sx - g.collider[0] / 2, cx - hl - 0.5);
  const x1 = Math.max(cx + sx + g.collider[0] / 2, cx + hr + 0.5);
  const y0 = Math.min(cy + sy - g.collider[1] / 2, cy - g.bodyBelow - 0.5);
  const y1 = Math.max(cy + sy + g.collider[1] / 2, cy + g.bodyAbove + 0.5);
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 };
};

/**
 * 供电：返回 { nodes: [{x, y, itemId}], lost: Set(被配电站顶掉的工厂 "row,i") } 或 null（放不全）。
 * 塔放在空格里；配电站放在空的 3×3 里，制造台、熔炉的排里也可以顶掉一台（同弹射器阵列）。
 */
function placePower(d, g, o) {
  if (!o.power) return { nodes: [], lost: new Set() };
  const occ = occupancy(d, g);
  // 这一格能放供电设施 itemId：没有实心的东西，带子都够高（rules/power.js）
  const free = (x, y, itemId) => {
    const c = occ.get(`${x},${y}`);
    return !c || (!c.solid && !c.beltZ.some((z) => beltHitsPower(itemId, z)));
  };
  const facs = [];
  d.rows.forEach((r, ri) => r.cxs.forEach((cx, i) => facs.push({ key: `${ri},${i}`, cx, cy: r.cy, yaw: r.yaw ?? 0, box: colliderOf(g, cx, r.cy) })));
  const inFac = (x, y, pad = null) => facs.some((f) => {
    const b = f.box;
    const m = pad ?? { left: 0, right: 0, below: 0, above: 0 };
    return x > b.x - b.w / 2 - m.left - 1e-6 && x < b.x + b.w / 2 + m.right + 1e-6 && y > b.y - b.h / 2 - m.below - 1e-6 && y < b.y + b.h / 2 + m.above + 1e-6;
  });
  const { box } = d;
  const type = o.power;
  const itemId = type === 'tesla' ? TESLA : SUB;
  const sts = stationsOf(d);
  const atStation = (x, y, dx, dy) => sts.some((s) => Math.abs(x - s.x) <= dx && Math.abs(y - s.y) <= dy);
  const latHit = latBlocked(itemId, facs, g, o, sts);
  const { cover, link } = powerReach(type);
  const cands = [];
  if (type === 'tesla') {
    for (let x = box.x0; x <= box.x1; x++) for (let y = box.y0; y <= box.y1; y++) {
      if (x === PRO_X) continue;
      if (atStation(x, y, 3, 3)) continue;
      if (!free(x, y, TESLA)) continue;
      if (facs.some((f) => inBox(f.box, x, y))) continue;
      if (latHit(x, y)) continue;
      cands.push({ x, y, own: null });
    }
  } else {
    const pad = g.padMargin ?? substationPad(g).margin;
    for (let x = box.x0 + 1; x <= box.x1 - 1; x++) for (let y = box.y0 + 1; y <= box.y1 - 1; y++) {
      if (atStation(x, y, STATION_CLEAR + 1, STATION_CLEAR + 1)) continue;
      if (atStation(x, y, STATION_EW.x + 1, STATION_EW.y + 1)) continue;
      let ok = true;
      for (const [cx, cy] of powerCells(SUB, x, y)) if (!free(cx, cy, SUB) || cx === PRO_X) ok = false;
      if (!ok) continue;
      // 3×3 和工厂碰撞体（加上化工厂那种要隔开的距离）
      const hit = facs.some((f) => {
        const b = f.box;
        const m = pad ?? { left: 0, right: 0, below: 0, above: 0 };
        // 配电站在工厂右边时，要隔工厂右边那一截（margin.right），依此类推
        return x - 1.5 < b.x + b.w / 2 + m.right - 1e-6 && b.x - b.w / 2 - m.left < x + 1.5 - 1e-6 && y - 1.5 < b.y + b.h / 2 + m.above - 1e-6 && b.y - b.h / 2 - m.below < y + 1.5 - 1e-6;
      });
      if (hit || latHit(x, y)) continue;
      cands.push({ x, y, own: null });
    }
    // 制造台、熔炉的位上顶掉一台：那台和它的分拣器就不要了
    // 排里留了空位（d.plan.cuts）就只放空位，不再顶掉工厂；keepAll 也不许顶（withoutStations）
    if (powerHugs(SUB, g) && !d.plan.cuts?.length && !d.keepAll) for (const f of facs) {
      if (atStation(f.cx, f.cy, STATION_CLEAR + 1, STATION_CLEAR + 1)) continue;
      if ([-1, 0, 1].some((dx) => f.cx + dx === PRO_X)) continue;
      if (latHit(f.cx, f.cy, f.key)) continue;
      cands.push({ x: f.cx, y: f.cy, own: f.key });
    }
  }
  // 要供电的：工厂、分拣器取料那头、站、喷涂机
  const targets = sts.map((s) => ({ ...s, own: null }));
  for (const f of facs) targets.push({ x: f.cx, y: f.cy, own: f.key });
  for (const s of d.sorters) {
    const key = s.key;
    const x = s.cx + s.off;
    // 分拣器按取料那头（checker：localOffset[0]）：原料在带上，产物在工厂那一侧的槽位
    const pt = slotAt(g, s.side, s.off);
    targets.push(s.role === 'in' ? { x: s.cx + pt.dx, y: s.beltY, own: key } : { x: s.cx + pt.dx, y: s.cy + pt.dy, own: key });
  }
  for (const t of d.stubs) targets.push({ x: t.pick[0], y: t.pick[1], own: t.key });
  for (const q of d.gaps ?? []) for (const p of q.taps) targets.push({ x: p.pick[0], y: p.pick[1], own: p.key });
  // 自动集装机要通电；换成反着放的分拣器时按取料那头（下游一格）
  for (const pl of d.pilers) targets.push({ x: pl.x + (restackOf(d.plan, o) ? pl.dx * (1 - pl.up) : 0), y: pl.y, own: null });
  for (const c of d.coaters) targets.push({ x: c.x, y: c.y, own: null });
  // 卫星配电站先试排成整齐的几行 × 几列（同一行的 y 一样、同一列的 x 一样，大致等距）；盖不全或比贪心多出太多才照贪心挑
  const pk = o.ew < 1 ? [o.ew, 1] : null; // 两根电线杆之间 3.5 m 按那档最窄的格（gamedata.js 的 poleApart）
  const got0 = greedy(targets, cands, cover, link, (a, b) => powerApart(itemId, itemId, a.x - b.x, a.y - b.y, pk), o.powerEw);
  const tidy = type === 'substation' ? lattice(targets, cands, cover, link, o.powerEw) : null;
  const useTidy = !!tidy && (!got0 || tidy.length <= got0.length + TIDY_EXTRA);
  const got = useTidy ? tidy : got0;
  if (!got) return null;
  const nodes = got.map((i) => ({ x: cands[i].x, y: cands[i].y, itemId }));
  const lost = new Set(got.map((i) => cands[i].own).filter((k) => k != null));
  return { nodes, lost, tidy: useTidy };
}

/**
 * 按纬度区排时（ew < 1）供电设施放在 (x, y) 会不会和工厂、物流站撞：东西向按 ew 压窄后两边的游戏建造盒相交（同 emit/latitude.js，
 * 高度要有交叠；叠层研究站每层都算），返回 (x, y, 顶掉的那台 key) => boolean。赤道（ew 1）上不用查，碰撞体那套已经管了
 */
function latBlocked(itemId, facs, g, o, stations) {
  if (o.ew >= 1) return () => false;
  const dev = GAME_BOXES.get(itemId);
  const fb = GAME_BOXES.get(g.id) ?? [];
  const lifts = Array.from({ length: g.levels ?? 1 }, (_, k) => k * (g.levelZ ?? 0) * LEVEL_M);
  const solids = stations.map((s) => ({ ...s, boxes: GAME_BOXES.get(STATION_ID[o.station]).map((b) => ({ ...b })) }));
  // 工厂的建造盒按它的朝向转（面对面双排两排朝向不同），叠层研究站每层都算
  const turned = (b, yaw) => {
    const [x0, y0] = turnYaw(yaw, [b.x0, b.y0]);
    const [x1, y1] = turnYaw(yaw, [b.x1, b.y1]);
    return { ...b, x0: Math.min(x0, x1), x1: Math.max(x0, x1), y0: Math.min(y0, y1), y1: Math.max(y0, y1) };
  };
  for (const f of facs) solids.push({ x: f.cx, y: f.cy, key: f.key, boxes: lifts.flatMap((dz) => fb.map((b) => ({ ...turned(b, f.yaw ?? 0), z0: b.z0 + dz, z1: b.z1 + dz }))) });
  const e = o.ew;
  return (x, y, own = null) => solids.some((s) => {
    if (s.key != null && s.key === own) return false;
    if (Math.abs(s.x - x) > 14 || Math.abs(s.y - y) > 10) return false;
    for (const a of dev) for (const c of s.boxes) {
      if (a.z1 <= c.z0 + 1e-3 || c.z1 <= a.z0 + 1e-3) continue;
      if (y + a.y1 <= s.y + c.y0 + 1e-3 || s.y + c.y1 <= y + a.y0 + 1e-3) continue;
      if (x * e + a.x1 <= s.x * e + c.x0 + 1e-3 || s.x * e + c.x1 <= x * e + a.x0 + 1e-3) continue;
      return true;
    }
    return false;
  });
}

const TIDY_EXTRA = 2; // 排整齐最多比贪心多放几座配电站
const FACE_TAKE = 1.5;
const LONG = 4; // 一张图长宽比过这个才算太长，为形状多分几份（处理器 2 带一座站 128×40 是 3.2，不算长）
const NICE = 2.2; // 两座站的挑份数时，长宽比在这以内不算长
const SHAPE_TOL = 0.15; // 挑排法时外框（16:9）比最好的大不超过 15% 的算差不多，里头挑用口少的（铁块 3 带照原图 6 个口的比 9 个口的外框大 11%）
const FACE_PORTS = 3; // 份数一样时旧排法要比面对面双排少用几个口才换（普通双排两排并成一个口以后常少用 2 个，照原图优先就要 3 个） // 面对面双排要多分几份时，别的排法外框（16:9 外接框）大过它几倍才换

/**
 * 卫星配电站排成网格：选几行（y）、几列（x），每个交点都是空着能放的位置，全部要供电的点都盖到。
 * 行：要供电那片的高度等分成几段，每段里能放的 x 一样的行只留离段中间最近的一行，各段挑一行组合；列先往等分点靠，再试能放的列里每隔几列取一列。
 * 同一列上下隔够 SUBSTATION_GAP、同一行左右隔够 SUBSTATION_EW，相邻的行、列都在连线距离以内（网格连通）。
 * 座数不比最少的多出 TIDY_EXTRA 座里，挑行、列间距最匀的，再挑座数少、离等分点近的。返回 cands 的下标或 null
 */
function lattice(targets, cands, cover, link, ex = 1) {
  const near = within(targets, cover, ex);
  const W = (targets.length + 31) >> 5;
  const at = new Map(); // "x,y" → cands 下标（只要空地上的，不顶掉工厂）
  const byY = new Map(); // y → 这一行能放的 x（从小到大）
  cands.forEach((c, i) => {
    if (c.own != null) return;
    at.set(`${c.x},${c.y}`, i);
    (byY.get(c.y) ?? byY.set(c.y, []).get(c.y)).push(c.x);
  });
  if (!at.size) return null;
  for (const xs of byY.values()) xs.sort((a, b) => a - b);
  const ys = [...byY.keys()].sort((a, b) => a - b);
  const bits = new Map();
  const bitsOf = (i) => {
    let b = bits.get(i);
    if (!b) {
      b = new Uint32Array(W);
      for (const j of near(cands[i])) b[j >> 5] |= 1 << (j & 31);
      bits.set(i, b);
    }
    return b;
  };
  const full = new Uint32Array(W);
  for (let j = 0; j < targets.length; j++) full[j >> 5] |= 1 << (j & 31);
  let tx0 = Infinity, tx1 = -Infinity, ty0 = Infinity, ty1 = -Infinity;
  for (const t of targets) {
    tx0 = Math.min(tx0, t.x); tx1 = Math.max(tx1, t.x); ty0 = Math.min(ty0, t.y); ty1 = Math.max(ty1, t.y);
  }
  const nearest = (list, v, n) => [...list].sort((a, b) => Math.abs(a - v) - Math.abs(b - v) || a - b).slice(0, n);
  const spread = (v) => (v.length < 3 ? 0 : Math.max(...v.slice(1).map((x, i) => x - v[i])) - Math.min(...v.slice(1).map((x, i) => x - v[i])));
  /** X、Y 这张网格行不行：间距、连线、全盖到；行的话返回下标 */
  const tryGrid = (X, Y) => {
    if (X.some((x, j) => j && (x - X[j - 1] < SUBSTATION_EW || ex * (x - X[j - 1]) > link))) return null;
    const got = new Uint32Array(W);
    const idx = [];
    for (const x of X) for (const y of Y) {
      const i = at.get(`${x},${y}`);
      idx.push(i);
      const b = bitsOf(i);
      for (let w = 0; w < W; w++) got[w] |= b[w];
    }
    for (let w = 0; w < W; w++) if (got[w] !== full[w]) return null;
    return idx;
  };
  const found = [];
  let nMin = Infinity;
  const fit = []; // 试过的行组合，第二轮试每隔几列取一列
  for (let k = 1; k <= 4 && k <= nMin + TIDY_EXTRA; k++) {
    const idealY = Array.from({ length: k }, (_, i) => ty0 + ((i + 0.5) * (ty1 - ty0)) / k);
    const band = (ty1 - ty0) / k;
    const opts = idealY.map((v) => {
      const reps = new Map(); // 这一行能放哪些 x → 离段中间最近的那一行
      for (const y of ys) {
        if (Math.abs(y - v) > band / 2 + 1) continue;
        const sig = byY.get(y).join();
        if (!reps.has(sig) || Math.abs(y - v) < Math.abs(reps.get(sig) - v)) reps.set(sig, y);
      }
      return reps.size ? [...reps.values()] : nearest(ys, v, 2);
    });
    let sets = [[]];
    for (const o of opts) sets = sets.flatMap((s) => o.map((y) => [...s, y]));
    const seen = new Set();
    for (const raw of sets) {
      const Y = [...new Set(raw)].sort((a, b) => a - b);
      if (Y.length !== k || seen.has(Y.join())) continue;
      seen.add(Y.join());
      if (Y.some((y, i) => i && (y - Y[i - 1] < SUBSTATION_GAP || y - Y[i - 1] > link))) continue;
      const offY = Y.reduce((a, y, i) => a + Math.abs(y - idealY[i]), 0);
      const xs = byY.get(Y[0]).filter((x) => Y.every((y) => at.has(`${x},${y}`)));
      if (xs.length) fit.push({ Y, xs, offY });
      for (let c = 1; c <= Math.min(xs.length, 12) && k * c <= nMin + TIDY_EXTRA; c++) {
        const idealX = Array.from({ length: c }, (_, j) => tx0 + ((j + 0.5) * (tx1 - tx0)) / c);
        const X = [...new Set(idealX.map((v) => nearest(xs, v, 1)[0]))].sort((a, b) => a - b);
        if (X.length !== c) continue;
        const idx = tryGrid(X, Y);
        if (!idx) continue;
        found.push({ n: k * c, irr: spread(X) + spread(Y), off: offY + X.reduce((a, x, j) => a + Math.abs(x - idealX[j]), 0), idx });
        nMin = Math.min(nMin, k * c);
        break;
      }
    }
  }
  // 第二轮：能放的列（挨得比 SUBSTATION_EW 近的几列并成一列，取离中间近的）里每隔 t 列取一列（从第 s 列起），东西两头的列可以补上
  for (const { Y, xs, offY } of fit) {
    const reps = [];
    for (let i = 0; i < xs.length; ) {
      let j = i;
      while (j + 1 < xs.length && xs[j + 1] - xs[i] < SUBSTATION_EW) j++;
      const mid = (xs[i] + xs[j]) / 2;
      reps.push(xs.slice(i, j + 1).reduce((a, x) => (Math.abs(x - mid) <= Math.abs(a - mid) ? x : a)));
      i = j + 1;
    }
    const seen = new Set();
    for (let t = 1; t <= reps.length; t++) for (let s0 = 0; s0 < t; s0++) {
      const base = reps.filter((_, i) => i % t === s0);
      for (const X of [base, [reps[0], ...base], [...base, reps.at(-1)], [reps[0], ...base, reps.at(-1)]].map((v) => [...new Set(v)].sort((a, b) => a - b))) {
        if (X.length * Y.length > nMin + TIDY_EXTRA || seen.has(X.join())) continue;
        seen.add(X.join());
        const idx = tryGrid(X, Y);
        if (idx) {
          found.push({ n: X.length * Y.length, irr: spread(X) + spread(Y), off: offY, idx });
          nMin = Math.min(nMin, X.length * Y.length);
        }
      }
    }
  }
  const ok = found.filter((f) => f.n <= nMin + TIDY_EXTRA).sort((a, b) => a.irr - b.irr || a.n - b.n || a.off - b.off);
  return ok[0]?.idx ?? null;
}

/** 两点距离的平方：东西向乘 ex（东西向一格是赤道的几倍，按椭圆判覆盖、连接） */
const d2 = (a, b, ex = 1) => (ex * (a.x - b.x)) ** 2 + (a.y - b.y) ** 2;
/** pts 里离 c 不超过 r 的下标（东西向乘 ex）：按 r 见方的格子分桶，只看周围 9 个桶 */
function within(pts, r, ex = 1) {
  const key = (x, y) => `${Math.floor(x / r)},${Math.floor(y / r)}`;
  const buckets = new Map();
  pts.forEach((p, j) => {
    const k = key(p.x, p.y);
    if (!buckets.has(k)) buckets.set(k, []);
    buckets.get(k).push(j);
  });
  return (c) => {
    const bx = Math.floor(c.x / r);
    const by = Math.floor(c.y / r);
    const out = [];
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const j of buckets.get(`${bx + dx},${by + dy}`) ?? []) if (d2(c, pts[j], ex) <= r * r) out.push(j);
    return out;
  };
}
/**
 * 贪心选址（同弹射器阵列，加上彼此间距）：每个目标点要在某个选上的位置 cover 以内（own：那个位放了配电站，这点就没了），
 * 选上的彼此连得上（link），最后倒序删掉去掉了也不缺的。补不全返回 null。
 * 增益只会越选越小，用惰性更新：堆顶那个重算一遍还最大就选它
 */
function greedy(targets, cands, cover, link, apart, ex = 1) {
  const c2 = cover * cover;
  const pick = new Uint8Array(cands.length);
  const picked = [];
  const ownIdx = targets.map((t) => t.own);
  const near = within(targets, cover, ex);
  const nbr = cands.map((c) => near(c));
  const cnt = new Int32Array(targets.length);
  const deadOwn = new Set();
  const live = (j) => ownIdx[j] == null || !deadOwn.has(ownIdx[j]);
  const okWith = (i) => picked.every((k) => apart(cands[i], cands[k]));
  const gainOf = (i) => {
    let gn = 0;
    for (const j of nbr[i]) if (!cnt[j] && live(j) && !(cands[i].own != null && ownIdx[j] === cands[i].own)) gn++;
    return cands[i].own != null ? gn - 0.5 : gn; // 顶掉一台工厂的配电站：少算一点（宁可放在空地上）
  };
  // 大顶堆
  const heap = cands.map((_, i) => [gainOf(i), i]).filter(([gn]) => gn > 0);
  const up = (k) => { while (k > 0) { const p = (k - 1) >> 1; if (heap[p][0] >= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
  const down = (k) => { for (;;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < heap.length && heap[l][0] > heap[m][0]) m = l; if (r < heap.length && heap[r][0] > heap[m][0]) m = r; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } };
  for (let k = (heap.length >> 1) - 1; k >= 0; k--) down(k);
  const pop = () => { const t = heap[0]; const last = heap.pop(); if (heap.length) { heap[0] = last; down(0); } return t; };
  const push = (x) => { heap.push(x); up(heap.length - 1); };
  let left = targets.length;
  for (;;) {
    left = 0;
    for (let j = 0; j < targets.length; j++) if (live(j) && !cnt[j]) left++;
    if (!left) break;
    let chosen = -1;
    while (heap.length) {
      const [, i] = pop();
      if (!okWith(i)) continue; // 和已选的挨太近：以后也不行
      const gn = gainOf(i);
      if (gn <= 0) continue;
      if (!heap.length || gn >= heap[0][0]) { chosen = i; break; }
      push([gn, i]);
    }
    if (chosen < 0) return null;
    pick[chosen] = 1;
    picked.push(chosen);
    if (cands[chosen].own != null) deadOwn.add(cands[chosen].own);
    for (const j of nbr[chosen]) cnt[j]++;
  }
  const l2 = link * link;
  const chosenList = () => cands.flatMap((c, i) => (pick[i] ? [i] : []));
  const linked = (list) => {
    const reached = new Set(list.slice(0, 1));
    const todo = [...reached];
    while (todo.length) {
      const a = todo.pop();
      for (const b of list) if (!reached.has(b) && d2(cands[a], cands[b], ex) <= l2) { reached.add(b); todo.push(b); }
    }
    return reached;
  };
  for (let guard = 0; guard < 200; guard++) {
    const list = chosenList();
    if (!list.length) return null;
    const reached = linked(list);
    const rest = list.filter((i) => !reached.has(i));
    if (!rest.length) break;
    let best = -1;
    let score = Infinity;
    for (let i = 0; i < cands.length; i++) {
      if (pick[i] || cands[i].own != null) continue;
      let a = Infinity;
      for (const j of reached) a = Math.min(a, d2(cands[i], cands[j], ex));
      if (a > l2) continue;
      let b = Infinity;
      for (const j of rest) b = Math.min(b, d2(cands[i], cands[j], ex));
      if (Math.max(a, b) < score && picked.every((k) => apart(cands[i], cands[k]))) [best, score] = [i, Math.max(a, b)];
    }
    if (best < 0) return null;
    pick[best] = 1;
    picked.push(best);
  }
  // 倒序删多余的（删了以后：活着的目标都还盖得住、还连成一片）
  const coveredAll = (list) => {
    const dead = new Set(list.flatMap((i) => (cands[i].own != null ? [cands[i].own] : [])));
    return targets.every((t) => (t.own != null && dead.has(t.own)) || list.some((i) => d2(cands[i], t, ex) <= c2));
  };
  for (let i = cands.length - 1; i >= 0; i--) {
    if (!pick[i]) continue;
    pick[i] = 0;
    const list = chosenList();
    if (list.length && coveredAll(list) && linked(list).size === list.length) continue;
    pick[i] = 1;
  }
  return chosenList();
}

/**
 * 排里每几台空几列放供电：电力感应塔只要 1 列（制造台间距 4，本来就有一列空着，不用另空）；
 * 卫星配电站 3×3，每几台空出几列（按碰撞体和要隔开的距离算，gapWidth），各排对齐，配电站在空位上排成网格（lattice）。
 * 比台数还大的间隔留不出空位，不试；都不行再顶掉一台（制造台、熔炉能紧挨着放）
 */
const gapChoices = (g, o, m) => {
  if (!o.power) return [0];
  if (o.power === 'tesla') return g.kind === 'assembler' && o.ew >= 1 ? [0] : [0, 6, 4, 3, 2, 1]; // 按纬度区压窄了制造台那列缝放不下塔
  return [...[8, 6, 4, 3, 2].filter((k) => k < m), 0];
};
const gapWidth = (g, o) => {
  // 两台中间空 w 列：前一台碰撞体右沿（加它右边要隔的）到后一台左沿（减它左边要隔的）之间要放得下 3 格宽、中心在整格上的配电站（塔 1 格同理）；
  // 按纬度区排时还要照建造盒在那档最窄的格上不碰两边（latBlocked）
  const size = o.power === 'tesla' ? 1 : 3;
  const m = o.power === 'tesla' ? null : g.padMargin ?? substationPad(g).margin;
  const b = colliderOf(g, 0, 0);
  for (let w = 1; w <= 12; w++) {
    const lo = b.x + b.w / 2 + (m?.right ?? 0);
    const hi = g.pitch + w + b.x - b.w / 2 - (m?.left ?? 0);
    const yaw = g.yaw?.top ?? 0;
    const hit = latBlocked(o.power === 'tesla' ? TESLA : SUB, [{ cx: 0, cy: 0, key: 'a', yaw }, { cx: g.pitch + w, cy: 0, key: 'b', yaw }], g, o, []);
    for (let c = Math.ceil(lo + size / 2 - 1e-9); c + size / 2 <= hi + 1e-9; c++) if (!hit(c, 0)) return w;
  }
  return 12;
};

/** 16:9 外接框（同弹射器阵列） */
const box169 = (b) => Math.max(b.width / 16, b.height / 9);
/** 两座站的按占地挑：长宽比过 NICE 的，长出来的多算一点 */
const landOf = ({ width: w, height: h }) => w * h * (1 + 0.15 * Math.max(0, Math.max(w / h, h / w) - NICE));

/**
 * 满载（网页左栏「满载模式」）：不看要几带，排这个产物一座站能接的最多带数。上限照站口算：每种东西（原料、产物、副产物）
 * 每分钟的量 ÷ 一带往上取整就是要几个口，加起来不超过 12；从这个上限往下 0.25 带一档试，第一个一座站排得下的就是，
 * 再往上 0.05 带一档细找。图宽不超过那档纬度一圈的格数（工厂慢、台数多时一排排不下就少几带）。
 * 返回同 oneTower（一份），多 full: { belts 排到几带, bound 照站口算的上限 }
 */
function fullTower(itemId, opts) {
  const o = optionsOf(opts);
  const { r, g } = pickRecipe(itemId, o);
  const mr = machineRates(r, g, o);
  const main = mr.outputs.find((x) => x.id === itemId) ?? mr.outputs[0];
  const cs = [...mr.inputs, ...mr.outputs].map((it) => it.rate / main.rate);
  const cells = latZone(o.zone ?? (o.latitude === 'high' ? 'high' : 'equator')).cells; // 图宽上限：那档纬度一圈的格数（赤道 1000、高纬度 500）
  let bound = 0;
  const two = cs.length > STATION_STORE[o.station] ? splitStations([...mr.inputs, ...mr.outputs], g, o) : null;
  // 左右两座站：每排每种一条带，一座站的口能接几排
  if (two) bound = Math.floor(12 / two.most) * Math.min(...[...mr.inputs, ...mr.outputs].map((it) => ((it.role === 'in' ? o.pile : 1) / o.pile / it.rate) * main.rate));
  else for (const c of cs) for (let j = 1; j <= 12; j++) {
    const x = j / c;
    if (x > bound && cs.reduce((a, q) => a + Math.ceil(q * x - 1e-9), 0) <= 12) bound = x;
  }
  let err = null;
  const oneOpts = { ...opts, full: false, oneOnly: true, fullCells: cells };
  const one = (x) => {
    try {
      return layTower(itemId, x, oneOpts, optionsOf(oneOpts), 0);
    } catch (e) {
      err = e;
      return null;
    }
  };
  let got = null;
  let at = 0;
  const steps = [];
  for (let x = Math.floor(bound * 4 + 1e-9) / 4; x >= 0.25 - 1e-9; x -= 0.25) steps.push(x);
  steps.push(0.2, 0.15, 0.1, 0.05);
  for (const x of steps) {
    if ((got = one(x))) {
      at = x;
      break;
    }
  }
  if (!got) throw err ?? new Error(`一塔一物：${r.name} 一座站排不下`);
  // 大图（排数 × 一排几台 1000 以上）一次就要好几秒（供电摆放），不再细找。按图的大小判、不看钟：原来按「这一下用了 500 毫秒以上」，
  // 出图跟电脑快慢、忙不忙有关。网页默认设置下不细找的是位面过滤器、湮灭约束球（各 1200）、空间翘曲器（1600）；细找的里面最大的是太阳帆（960）
  const slow = got.rows * got.m >= 1000;
  if (!slow) for (let k = 4; k >= 1; k--) {
    const x = Math.round((at + 0.05 * k) * 100) / 100;
    if (x > bound + 1e-9) continue;
    const g2 = one(x);
    if (g2) {
      got = g2;
      at = x;
      break;
    }
  }
  if (!opts.flat && o.fold) got = tighter(got, () => layTower(itemId, at, oneOpts, optionsOf(oneOpts), got), o); // 定下来几带再叠带
  if (o.noStation) got = got.bare();
  const fmt = (v) => (Math.abs(v - Math.round(v)) < 1e-6 ? String(Math.round(v)) : String(+v.toFixed(2)));
  // 没排到站口的上限：图宽快到一圈了是工厂太慢（一排太长），不然是排法的限制
  const ports = o.noStation ? '按 12 个口算' : '按站口算';
  const why = at >= bound - 0.01 ? [] : got.width > 0.8 * cells ? [`再多图就比这档纬度一圈（${cells} 格）还宽，换快一点的工厂能排更多（${ports}最多 ${fmt(bound)} 带）。`] : [`${ports}最多 ${fmt(bound)} 带，排法还排不到。`];
  const notes = [`满载模式：${o.noStation ? '一份' : `${got.span ? '两' : '一'}座站`}最多排到 ${fmt(got.belts)} 带（${fmt(got.outRate)}/分）。`, ...why, ...got.notes];
  return { ...got, notes, full: { belts: got.belts, bound } };
}

/**
 * 满载几座（网页左栏「满载模式」开着时目标框填几座）：一座满载那份（fullTower 的结果 one）照原样复制 n 份，按 stackCopies 的规矩叠成一张
 * （往北叠、按纬度排几列、一张叠不下要贴几张，增产剂带上下连成一条）。n = 1 原样返回。
 * 网页后台缓存着一座那份（找上限要试好几次），改座数只叠、不重找；结果和 oneTower(itemId, 1, { ...opts, full: true, stations: n }) 一样
 */
export function fullStations(itemId, one, n, opts = {}) {
  const o = optionsOf(opts);
  const k = Math.max(1, Math.floor(Number(n)) || 1);
  if (k <= 1) return one;
  return stackCopies(one, { copies: k, o, lim: o.limits, itemId, perBelt: one.perBelt, belts: one.belts * k, full: true });
}

/**
 * 一塔一物。itemId 目标物品；belts 要几带（1 带 = 带速 × 站出货叠几层）；选项见 DEFAULTS（工厂各一级、zone 建设纬度那一档、belt、sorter、pile 站出货叠几层、
 * pilertech 集装分拣器改良等级、spray 增产剂等级、sprayMode 'extra' | 'speed'、station 'ils' | 'pls'、power 'substation' | 'tesla' | ''、warper、recipe；
 * full 满载：不看 belts，每座站排到最多几带，stations 排几座）。
 * 一座站接不下就分几份粘贴（每份一样），返回其中一份。
 * 物品种类比一座站的格数多就左右各放一座站（splitStations），返回里多 span（右边那座站在左边那座东边几格）。
 * station '' 不接站：同一张图切掉站，带子留口（withoutStations），返回里多 noStation。
 */
export function oneTower(itemId, belts = 1, opts = {}) {
  const o = optionsOf(opts);
  if (o.full) return fullStations(itemId, fullTower(itemId, opts), o.stations, opts);
  const r = towerOne(itemId, belts, opts, o);
  return o.noStation ? r.bare() : r.wide ? r.wide() : r;
}
/** 平铺和叠带各排一次，挑小的 */
function towerOne(itemId, belts, opts, o) {
  const lay = (fold) => layTower(itemId, belts, opts, o, fold);
  if (opts.flat || !o.fold) return lay(0);
  let flat;
  try {
    flat = lay(0);
  } catch (e) { // 平铺排不下的，叠带兴许排得下；都排不下就报平铺的原因
    try {
      return lay({ copies: 1, width: 0, height: 0 });
    } catch {
      throw e;
    }
  }
  return tighter(flat, () => lay(flat), o);
}

/** 叠带的太细长：长宽比过 LONG，还比平铺那张长出一成多。只是矮下去几行的不算 */
const tooSlim = (x, flat) => Math.max(x.width, x.height) > 1.12 * Math.max(flat.width, flat.height) && Math.max(x.width / x.height, x.height / x.width) > LONG;
/** 叠过带的比平铺的小就用它，排不出来照平铺的 */
function tighter(flat, lay, o) {
  if (flat.span || (flat.face && flat.copies > 1)) return flat; // 左右两座站的不叠；面对面摆的要分几份时也从来叠不出更小的，不白排一遍
  try {
    const tight = lay();
    return tight.folded && smaller(tight, flat, o) ? tight : flat;
  } catch {
    return flat;
  }
}

/** 叠带的占地至少少 5%（省得更少就不值得多一层带子），平铺做得到的一样不少（监测器、几份之间的电）才用 */
function smaller(tight, flat, o) {
  const land = (x) => x.width * x.height * x.sheets;
  if (tooSlim(tight, flat)) return false;
  if (land(tight) > 0.95 * land(flat) || tight.copies > flat.copies || tight.lost > flat.lost || (flat.linked && !tight.linked)) return false;
  const watched = (x) => {
    const { id, rate } = x.outputs[0];
    return addMonitorsTo({ ...x.bp, buildings: [...x.bp.buildings] }, { id, rate }, 1, [pasteZone(o)], x.units).length > 0;
  };
  return !o.geoZone || !watched(flat) || watched(tight);
}

/**
 * 不接站（物流方式选「传送带」）：排数、每排几台、空位都照有站的那份，只把站和绕站的弯切掉，供电重新放。
 * 供电设施不比有站的多、不多顶掉工厂的头一个就用；都做不到就挑供电设施最少的。小图原来靠站旁边的空地放塔，
 * 站没了里头一格都不剩：上下各多让几行再试（配电站占 3×3，让一行有时还放不到外面）。
 * 配电站顶掉工厂比有站的多就不能用，都这样的话最后不许顶掉工厂再试一遍
 */
function withoutStations(best, o, spray) {
  const { d: had, pw: old } = best;
  const g = had.plan.g;
  let got = null;
  for (const keepAll of [false, true]) for (const edge of [0, 1, 2, 3]) {
    for (let open = 0; open <= 4; open++) for (const compact of [true, false]) {
      const d = draft(had.plan, g, o, spray, compact, open);
      const pw = d && placePower({ ...d, keepAll, box: { ...d.box, y0: d.box.y0 - edge, y1: d.box.y1 + edge } }, g, o);
      if (!pw || pw.lost.size > old.lost.size) continue;
      const next = { ...best, d, pw, machines: best.machines + old.lost.size - pw.lost.size };
      if (pw.nodes.length <= old.nodes.length && (pw.tidy || !old.tidy)) return next;
      if (!got || pw.nodes.length < got.pw.nodes.length) got = next;
    }
    if (got) return got;
  }
  throw new Error('一塔一物：切掉物流站以后供电放不全');
}

/** 排一次。fold：0 平铺；叠带的给平铺那张（分了几份、多长） */
function layTower(itemId, belts, opts, o, fold) {
  const { r, g } = pickRecipe(itemId, o);
  const mr = machineRates(r, g, o);
  const main = mr.outputs.find((x) => x.id === itemId) ?? mr.outputs[0];
  const ioIds = [...mr.inputs.map((x) => x.id), ...mr.outputs.map((x) => x.id)];
  if (new Set(ioIds).size < ioIds.length) throw new Error(`一塔一物：${r.name} 的原料和产物有同一种东西，暂时不排`);
  const items = [...mr.inputs, ...mr.outputs];
  const storeNeed = items.length;
  const two = storeNeed > STATION_STORE[o.station] ? splitStations(items, g, o) : null; // 一座站放不下这么多种：左右各放一座
  if (storeNeed > STATION_STORE[o.station] && !two) throw new Error(`一塔一物：${r.name} 每台的用料超过一条带的运力，或分拣器太慢`);
  const beltMin = BELT_PER_MIN[o.belt];
  const perBelt = beltMin * o.pile; // 1 带每分钟多少个
  const capIn = beltMin * o.pile; // 站出货的带（叠 pile 层）
  // 分拣器往带上放的产物按一层算：集装分拣器从工厂一拿到就放，常常是一层（用户 2026/12/05 实测：「有的生产一个就直接输出了,没有堆叠」）。
  // 一条收产物的带一段最多运带速那么多；主产物的带分两段收（collectZone，照用户原图「铁块-21600」）最多两条带速
  const capOut = beltMin;
  const cap = (it) => (it.role === 'in' ? capIn : capOut);
  const want = belts * perBelt;
  const need = Math.ceil(want / main.rate - 1e-9);
  const spray = !!mr.mode;

  // 候选：单排 / 双排 × 排数 × 每排台数；每条带的流量不超运力，站口不超 12 个
  const sidesS = singleSides(items, g, o);
  const sidesSM = singleSides(items, g, o, main); // 主产物在它那一侧最近：能分两段收
  // 只有一头有口的精炼厂、对撞机另有面对面双排（照用户原图），和别的排法一起按外框挑
  const gF0 = faceGeometry(g, o);
  // 走侧口竖带时两台之间要空出竖带那列：隔 2 × stubK 列
  const gF = gF0 && (items.length === 4 && gF0.stubK ? { ...gF0, pitch: Math.max(gF0.pitch, 2 * gF0.stubK) } : { ...gF0, stubK: 0 });
  const sidesF = !two && gF && faceSides(items, gF, o, main);
  // which：'face' 只要面对面双排，'plain' 只要别的，'all' 都要（命令行的 face 'only' / 'off' 比较用）
  // 候选带 ports（一共几条带接站）：挑的时候外框接近 16:9 的先，外框差不多的里头带少的先（place）
  // 带子按要的量算运不运得过来（wantCopy 这一份要多少）：台数往上取整多出来的产能，工厂只是偶尔歇一下，带子照样满
  const fOf = (wantCopy, units) => Math.min(1, wantCopy / (units * main.rate));
  // 主产物的带（照用户原图「铁块-21600」）：一条带运不过来就分两段收（splitAt），收产物的带两两叠完并成一条（rowSlots 两条加起来不超过带速），一对一个口
  // 禁用自动集装机（o.piler 假）就不分段、不并：一条带运不过来的每排台数不要
  const segAt = (m, u) => (o.piler || m * u <= beltMin + 1e-9 ? splitAt(m, u, beltMin) : null);
  const pairMerge = (m, u) => {
    if (!o.piler) return false;
    const k = segAt(m, u);
    return k != null && 2 * rowSlots(m, u, beltMin, k) <= beltMin + 1e-6;
  };
  // snake：只出蛇形的候选（不用蛇形排不下时 solve 再叫一次）：双排通道里用量少的原料一条带在东头掉头供相邻两组，两组省一个站口
  // seg：只出分段供的候选（蛇形也排不下时 solve 再叫一次）：一排一条运不过来的原料每排几条带分段供（pairSides），站口还不够再加蛇形
  const plansFor = (n, which = 'all', wantCopy = want, snake = false, seg = false) => {
    const out = [];
    // 左右两座站：只排单排，每排自己一套带，每座站的口不超 12 个；产物一条带收一排，运不过来就多排几排
    if (two) {
      if (which !== 'face' && !snake && !seg) for (let rows = 1; rows * two.most <= 12; rows++) {
        const m = Math.ceil(n / rows);
        const f = fOf(wantCopy, rows * m);
        if (!items.some((it) => m * it.rate * f > cap(it) + 1e-9)) out.push({ kind: 'single', rows, m, sides: two.sides, of: two.of, cuts: [], gapW: 0, machines: rows * m, g, ports: rows * items.length, wantCopy, merge: false });
      }
      if (which !== 'face' && !snake && !seg) for (const q of two.comb) for (let rows = 2; rows <= 8; rows++) {
        const m = Math.ceil(n / rows);
        const [left, right] = q.sides.lanes;
        const chans = [(rows >> 1) + 1, (rows + 1) >> 1]; // 左边、右边那组各几条通道
        const ports = [chans[0] * left.length + (q.sides.side ? chans[1] : 0), chans[1] * right.length];
        if (Math.max(...ports) > 12) continue;
        const f = fOf(wantCopy, rows * m);
        if (!items.some((it) => 2 * m * it.rate * f > cap(it) + 1e-9)) out.push({ kind: 'comb', rows, m, sides: q.sides, of: q.of, cuts: [], gapW: 0, machines: rows * m, g, ports: ports[0] + ports[1], wantCopy, merge: false });
      }
      return out;
    }
    // 能两两并一条的同时留一个不并的（多几个口）：并了站口少、站挪了位置，图可能高一点（极地放不下）时用
    const push = (kind, flat, per, gp, rows, m, ports, merge = false, saved = 0) => {
      const tight = fold && !flat.snake; // 叠带（foldRows）
      const sides = tight ? foldSides(flat, gp, o) : flat;
      const one = { kind, rows, m, sides, cuts: [], gapW: 0, machines: rows * per * m, g: gp, ports, wantCopy, merge, ...(tight ? { fold: true } : null) };
      out.push(one);
      if (merge && ports + saved <= 12) out.push({ ...one, ports: ports + saved, merge: false });
    };
    // 单排：每排自己一套带；主产物一条带运不过来时它要在那一侧最近（分两段收）
    if (sidesS && which !== 'face' && !snake && !seg) for (let rows = 1; rows <= 12; rows++) {
      const m = Math.ceil(n / rows);
      const f = fOf(wantCopy, rows * m);
      const u = main.rate * f;
      // 两两并一条要主产物在它那一侧最近（并的时候竖着下来的带从工厂那侧那行并进去）
      const sd = m * u > beltMin + 1e-9 || (rows > 1 && sidesSM) ? sidesSM : sidesS;
      if (!sd || segAt(m, u) == null || (m * u > beltMin + 1e-9 && !mainNear({ kind: 'single', sides: sd }))) continue;
      const merge = rows > 1 && mainNear({ kind: 'single', sides: sd }) && pairMerge(m, u);
      const ports = rows * items.length - (merge ? Math.floor(rows / 2) : 0);
      if (ports <= 12 && !items.some((it) => it !== main && m * it.rate * f > cap(it) + 1e-9)) push('single', sd, 1, g, rows, m, ports, merge, Math.floor(rows / 2));
    }
    // 双排：每排 m 台时哪些两排共用一条、哪些两排各用一条（pairSides）；主产物两排各一条时放最里侧，能并成一条就并（少一个口）
    if (which !== 'face') for (let rows = 1; rows <= 12; rows++) {
      const m = Math.ceil(n / (rows * 2));
      const f = fOf(wantCopy, rows * 2 * m);
      // 旧放法（按用量从近到远、主产物一条带一段）也留作候选：主产物放最里侧那种图高了（极地放不下）时用
      const plain = pairSides(items, g, o, m, cap, f);
      // 蛇形：每种能放的通道组合都看（用得少的原料要在通道里才能两组共用），每个排数留站口最少的一个
      const cands = seg
        ? [...pairSides(items, g, o, m, cap, f, main, true, true), ...pairSides(items, g, o, m, cap, f, null, true, true)].filter((sd) => sd.outer.some((e) => e.seg))
        : snake ? [...pairSides(items, g, o, m, cap, f, main, true), ...pairSides(items, g, o, m, cap, f, null, true)] : [pairSides(items, g, o, m, cap, f, main), plain];
      let bestSnake = null;
      for (const sides of cands) {
        if (!sides || (!snake && !seg && sides === plain && out.some((q) => q.kind === 'pair' && q.rows === rows && q.g === g && JSON.stringify(q.sides.outer.map((e) => [e.it.id, e.split])) === JSON.stringify(plain.outer.map((e) => [e.it.id, e.split])) && q.sides.channel.every((it, i) => it === plain.channel[i])))) continue;
        const split = sides.outer.some((e) => e.it === main && e.split);
        if (split && segAt(m, main.rate * f) == null) continue;
        const merge = split && mainNear({ kind: 'pair', sides }) && pairMerge(m, main.rate * f);
        const ports = rows * sides.ports - (merge ? rows : 0);
        if (!snake && !seg) {
          if (ports <= 12) push('pair', sides, 2, g, rows, m, ports, merge, rows);
          continue;
        }
        // 分段供：站口够就直接用；不够再让通道里用得少的原料相邻两组共用（同蛇形）。每个排数留站口最少的一个
        if (seg && ports <= 12) {
          if (!bestSnake || ports < bestSnake.ports) bestSnake = { sides, ports, merge };
          continue;
        }
        // 蛇形只在站口不够时用：通道里相邻两组四排合起来一条带运得过来的原料，两组共用一条（layoutBlock）
        if (ports <= 12 || rows < 2) continue;
        const sn = sides.channel.filter((it) => 4 * m * it.rate * f <= cap(it) + 1e-9);
        const ports2 = ports - sn.length * Math.floor(rows / 2);
        if (sn.length && ports2 <= 12 && (!bestSnake || ports2 < bestSnake.ports)) bestSnake = { sides: { ...sides, snake: sn }, ports: ports2, merge };
      }
      if (bestSnake) push('pair', bestSnake.sides, 2, g, rows, m, bestSnake.ports, bestSnake.merge, rows);
    }
    // 面对面双排（精炼厂、对撞机）：都在通道里两排共用；主产物在通道最边上那条时能分两段收（产物走侧口竖带的照旧一层）
    if (sidesF && which !== 'plain' && !snake && !seg) for (let rows = 1; rows <= 12; rows++) {
      const m = Math.ceil(n / (rows * 2));
      const f = fOf(wantCopy, rows * 2 * m);
      const u = 2 * main.rate * f;
      const near = mainNear({ kind: 'pair', sides: sidesF });
      const mainOk = m * u <= beltMin + 1e-9 || (near && segAt(m, u) != null);
      const merge = rows > 1 && near && pairMerge(m, u);
      const ports = rows * items.length - (merge ? Math.floor(rows / 2) : 0);
      if (ports <= 12 && mainOk && !items.some((it) => it !== main && 2 * m * it.rate * f > cap(it) + 1e-9)) push('pair', sidesF, 2, gF, rows, m, ports, merge, Math.floor(rows / 2));
    }
    return out;
  };
  // 每个候选先不放供电摆出来、按 16:9 外接框从小到大排；依次放供电（配电站顶掉的工厂补回去：每排多一台再试；放不下就在排里留空位），
  // 放了供电的外框只会更大，所以剩下的候选不放供电都比已有的大就不用再试。按纬度区排时整张（连供电设施）的图高、图宽不超过那档的上限
  const per = (p) => (p.kind === 'pair' ? 2 : 1);
  // 主产物在哪几列放到它那条直带上（相对工厂中心，上下两排合起来）：单排那一侧的列、双排两排各一条的列、面对面通道里两排接它的列；不在直带上（绕圈、侧口竖带）返回 null
  function mainOffs(p) {
    if (p.kind === 'comb') return null;
    if (p.kind === 'single') return [...p.sides.below, ...p.sides.above].find((e) => e.it === main)?.cols ?? null;
    const i = p.sides.channel.indexOf(main);
    if (i >= 0) return [p.sides.ch.A[i], p.sides.ch.B[p.sides.channel.length - 1 - i] + (p.sides.offB ?? 0)];
    return p.sides.outer.find((e) => e.it === main && e.split && !e.stub)?.cols ?? null;
  }
  // 主产物那条带旁边（工厂那侧）有一行空着，能分两段收：单排、双排两排各一条的在那一侧最近；面对面在通道最边上
  function mainNear(p) {
    if (p.kind === 'single') return [p.sides.below, p.sides.above].some((list) => list[0]?.it === main);
    const i = p.sides.channel.indexOf(main);
    if (i >= 0) return i === 0 || i === p.sides.channel.length - 1;
    return p.sides.outer[0]?.it === main && p.sides.outer[0].split;
  }
  // 分两段那个空位至少几列：东段集装机前一格、它自己、往西升两格（第 0.5、1 层）都不能有分拣器、也不能压着西段的带
  const splitGapW = (p, offs) => Math.max(0, 5 - p.g.pitch + Math.max(...offs) - Math.min(...offs));
  // 每排 m 台时主产物的直带怎么收（collectZone）：{ collect, k } 或 null（这个 m 运不过来）；主产物不在直带上时 collect 是 null
  const collectOf = (p, m, f) => {
    const offs = mainOffs(p);
    if (!offs) return { collect: null, k: 0 };
    const u = load(p, main) * main.rate * f;
    const k = segAt(m, u);
    if (k == null || (k && !mainNear(p))) return null;
    if (p.merge && !pairMerge(m, u)) return null;
    return { collect: k || p.merge ? { item: main.id, k, merge: !!p.merge } : null, k };
  };
  // 一条带供几排：双排两排共用的 2，两排各用一条的（split）1
  const load = (p, it) => (p.kind === 'comb' ? 2 : p.kind === 'pair' && p.sides.outer?.some((e) => e.it === it && e.split) ? 1 : p.sides.snake?.includes(it) ? 4 : per(p)); // 蛇形一条供两组四排
  // 分段供的原料每排分几段（一条带供 ⌈m / 段数⌉ 台）；不分段的 0
  const segOf = (p, it) => (p.kind === 'pair' && p.sides.outer?.find((e) => e.it === it && e.seg)?.seg[1]) || 0;
  const lim = o.limits;
  const fits = (b) => !lim || (b.height <= lim.rows && b.width <= lim.cells);
  const withPower = (d, pw) => bounds([[d.box.x0, d.box.y0], [d.box.x1, d.box.y1], ...pw.nodes.flatMap((nd) => powerCells(nd.itemId, nd.x, nd.y))]);
  const byLand = (p) => p.of || p.fold; // 两座站的、叠带的挑占地小的
  const scoreOf = (p, b) => (byLand(p) ? Math.sqrt(landOf(b) / 144) : box169(b)); // 两座站的看占地（和 16:9 的打分同一个单位）
  let minH = Infinity; // 不管纬度上限时摆得出的最矮、最窄（报原因用）
  let minW = Infinity;
  // 一份选好了，几份叠起来（gridOf 排几行几列）多大、多长，电连不连得上
  const shapeOf = (r) => {
    const b = withPower(r.best.d, r.best.pw);
    const gap = o.station === 'pls' ? STATION_GAP_PLS : STATION_GAP;
    const [Dx, Dy] = [Math.max(b.width + 2, Math.ceil(gap / o.ew) + (r.best.d.span ?? 0)), Math.max(b.height + 1, Math.ceil(gap))];
    const nodes = r.best.pw.nodes.map((n) => ({ x: n.x - b.x0, y: n.y - b.y0 }));
    const joins = r.best.d.plan.fold ? (grid) => joinsUp(nodes, grid, b.width, b.height, Dx, Dy, o) : null; // 叠带的先挑电连得上的
    const g2 = r.copies > 1 ? gridOf(r.copies, b.width, b.height, Dx, Dy, lim, joins) : { width: b.width, height: b.height };
    return { score: box169(g2), ratio: Math.max(g2.width / g2.height, g2.height / g2.width), width: g2.width, height: g2.height, linked: r.copies < 2 || (joins ? joins(g2) : !!linkPoles(nodes, g2, b.width, b.height, Dx, Dy, o)) };
  };
  const search = (n, which, wantCopy, snake = false, seg = false, copies = 1) => {
    const plans = plansFor(n, which, wantCopy, snake, seg);
    const order = plans
      .map((p) => {
        // 外框照收产物那一段一起算（分两段的空位、工厂西头那段）
        const c = collectOf(p, p.m, fOf(p.wantCopy, p.rows * per(p) * p.m));
        if (!c) return null;
        const d = draft({ ...p, cuts: c.k ? [c.k] : [], gapW: c.k ? splitGapW(p, mainOffs(p)) : 0, collect: c.collect }, p.g, o, spray);
        if (d) {
          minH = Math.min(minH, d.box.height);
          minW = Math.min(minW, d.box.width);
        }
        return d && fits(d.box) && { p, score: scoreOf(p, d.box) };
      })
      .filter(Boolean)
      .sort((a, b) => a.score - b.score || a.p.ports - b.p.ports);
    return { plans, order, best: place(order, n, copies) };
  };
  // 挑排法：外框最接近 16:9 的先（用户 12/05：「能不能不用这么长,可以做成正常比例吗」）；外框差不多（不超过最好的 SHAPE_TOL）的里头挑用口少的
  // （一条带多运点）。放了供电的外框只会更大，候选的不放供电外框已经超过这一档就不用再试
  const place = (order, n, copies) => {
    const got = [];
    let top = Infinity;
    for (const { p: p0, score: s0 } of order) {
      if (s0 > top * (1 + SHAPE_TOL) + 1e-9) break;
      // 卫星配电站：先看不留空位、只用空地能不能排成网格（tidyOnly），不能再留空位，最后才随便放
      const gp = p0.g;
      // 夹带两叠一对，空位只留在对和对之间；叠带的站前没有空地放配电站，头一个空位可以往西挪（first：留在第几台前面），够得着站
      const tries = gapChoices(gp, o, p0.m).filter((gap) => !p0.sides.side || gap % 2 === 0).flatMap((gap) => [{ gap }, ...(p0.fold ? [4, 3, 2].filter((first) => first < gap).map((first) => ({ gap, first })) : [])]);
      if (o.power === 'substation') tries.unshift({ gap: 0, tidyOnly: true });
      if (p0.of) tries.unshift(...tries.filter((q) => q.gap).map((q) => ({ ...q, noTrail: true }))); // 右边那座站旁边本来就空着，先不在排的东头另留空位
      for (const { gap, tidyOnly, noTrail, first } of tries) {
        // 面对面双排上排错开一列：空位多留一列，上下两排的空位才有同一列能放配电站（排成网格）
        const offs = mainOffs(p0);
        const baseW = gapWidth(gp, o) + Math.abs(p0.sides.offB ?? 0);
        let p = { ...p0, ...(noTrail ? { noTrail } : null) };
        let done = null;
        for (let extra = 0; extra <= 6 && !done; extra++) {
          const m = p0.m + extra;
          const f = fOf(p0.wantCopy, p.rows * per(p) * m);
          if (items.some((it) => (it !== main || !offs) && (segOf(p, it) ? Math.ceil(m / segOf(p, it)) : load(p, it) * m) * it.rate * f > cap(it) + 1e-9)) break;
          // 主产物的直带：运不过来就分两段（collectZone），两两并一条照 plansFor 定的
          const c = collectOf(p0, m, f);
          if (!c) break;
          const { collect, k } = c;
          const zone = collect ? collectOffsets(collect).width : 0;
          const cuts = cutsOf(m, gap, k ? [k] : [], first ? gap - first : Math.ceil(zone / gp.pitch));
          p = { ...p, m, cuts, gapW: cuts.length ? Math.max(gap ? baseW : 0, k ? splitGapW(p0, offs) : 0) : 0, collect };
          const d = draft(p, gp, o, spray);
          if (!d) break;
          const pw = placePower(d, gp, o);
          if (!pw || (tidyOnly && (!pw.tidy || pw.lost.size)) || !fits(withPower(d, pw))) break;
          const machines = p.rows * per(p) * m - pw.lost.size;
          if (machines < n) continue;
          done = { d, pw, machines };
          // 东头留的空位供电没用上：不留再排一次（省一个空位宽）
          if (d.plan.cuts.length && !p.noTrail) {
            const edge = Math.max(...d.rows.map((r) => Math.max(...r.cxs))) + bodyHalf(gp)[1];
            if (!pw.nodes.some((nd) => nd.x > edge)) {
              const p2 = { ...p, noTrail: true };
              const d2 = draft(p2, gp, o, spray);
              const pw2 = d2 && placePower(d2, gp, o);
              if (pw2 && !(tidyOnly && (!pw2.tidy || pw2.lost.size)) && fits(withPower(d2, pw2)) && p.rows * per(p) * m - pw2.lost.size >= n) done = { d: d2, pw: pw2, machines: p.rows * per(p) * m - pw2.lost.size };
            }
          }
        }
        if (!done || (p0.fold && copies > 1 && !shapeOf({ best: done, copies }).linked)) continue; // 叠带的：几份的电连不上就换个留空位的法子
        const score = scoreOf(p0, done.d.box);
        got.push({ ...done, score, ports: byLand(p0) ? 0 : p0.ports }); // 只看外框
        top = Math.min(top, score);
        break;
      }
    }
    const near = got.filter((x) => x.score <= top * (1 + SHAPE_TOL) + 1e-9);
    return near.sort((a, b) => a.ports - b.ports || a.score - b.score || a.machines - b.machines)[0] ?? null;
  };
  // 一座站接不下（带的运力、站口）、按纬度区排图太高太宽、供电放不全，就多分几份（每份一样）。
  // 份数先一份一份加到 8 份；还不行就翻倍找到能排的，再二分回最少的份数（份数越多每份越小，越好排），直到每份一台
  let anyPlan = false;
  let anyFit = false;
  const solve = (which) => {
    const tryCopies = (c) => {
      const k = Math.ceil(need / c);
      let got = search(k, which, want / c, false, false, c);
      anyPlan ||= got.plans.length > 0;
      anyFit ||= got.order.length > 0;
      // 这么多份排不下再试蛇形（站口不够时两组共用一条原料带）：排得下的照旧，不变
      if (!got.best && which !== 'face') {
        const s = search(k, which, want / c, true, false, c);
        anyPlan ||= s.plans.length > 0;
        anyFit ||= s.order.length > 0;
        if (s.best) got = s;
        else {
          // 蛇形也排不下再试分段供（一排一条运不过来的原料每排几条带）
          const s2 = search(k, which, want / c, false, true, c);
          anyPlan ||= s2.plans.length > 0;
          anyFit ||= s2.order.length > 0;
          if (s2.best) got = s2;
        }
      }
      return { ...got, n: k, copies: c };
    };
    let res = tryCopies(1);
    if (opts.oneOnly) return res; // 满载找上限时只看一座站排不排得下（fullTower）
    while (!res.best && res.copies < 8 && res.n > 1) res = tryCopies(res.copies + 1);
    if (!res.best && res.n > 1) {
      let lo = res.copies;
      let ok = null;
      while (!ok) {
        const c = Math.min(need, lo * 2);
        const got = tryCopies(c);
        if (got.best) ok = got;
        else if (got.n <= 1) break;
        else lo = c;
      }
      while (ok && ok.copies - lo > 1) {
        const got = tryCopies((lo + ok.copies) >> 1);
        if (got.best) ok = got;
        else lo = got.copies;
      }
      if (ok) res = ok;
    }
    // 一份就太长、或者几份叠起来太长（长宽比过 LONG）：再多分几份，用叠起来（gridOf 排几行几列）不再太长的最少份数；
    // 多分 4 份还都太长，就挑最接近 16:9 的，差不多的挑份数少的。不太长的不为形状多分
    // 两座站的：再多分几份，看哪种总共占地最小（太长的按长出来的多算一点），几份的电网要连得上
    if (two && res.best) {
      const land = (x) => landOf(x) * (x.linked ? 1 : 1.5);
      let top = { res, ...shapeOf(res) };
      for (let c = res.copies + 1; c <= Math.min(need, res.copies + 3); c++) {
        const got = tryCopies(c);
        if (!got.best) continue;
        const x = { res: got, ...shapeOf(got) };
        if (land(x) < 0.97 * land(top)) top = x;
      }
      return top.res;
    }
    // 叠带的和平铺分一样多份时，矮下去的那几行不算太长（不为这个多要一座站）；想比平铺少分几份的，照旧不许太长
    const long = (x, c) => (fold && c >= fold.copies ? tooSlim(x, fold) || x.ratio > 1.25 * LONG : x.ratio > LONG);
    if (res.best && long(shapeOf(res), res.copies)) {
      const cands = [{ res, ...shapeOf(res) }];
      let short = null;
      for (let c = res.copies + 1; c <= Math.min(need, res.copies + 4) && !short; c++) {
        const got = tryCopies(c);
        if (!got.best) continue;
        const x = { res: got, ...shapeOf(got) };
        cands.push(x);
        if (!long(x, c)) short = x;
      }
      if (short) res = short.res;
      else {
        const top = Math.min(...cands.map((x) => x.score));
        res = cands.find((x) => x.score <= top * (1 + SHAPE_TOL) + 1e-9).res;
      }
    }
    return res;
  };
  // 精炼厂、对撞机：面对面双排（照原图）和别的排法各算最少几份。份数一样挑外框小的；面对面双排要多分几份时，
  // 别的排法的外框比它大一半以上（比如一份是细长一条）就宁可多分几份
  let res;
  if (sidesF && !o.face) {
    const plain = solve('plain');
    const face = solve('face');
    // 份数一样时照原图优先：旧排法要省下 FACE_PORTS 个口以上才用旧的（用户 12/05：「对撞机、精炼厂照原图排紧」）
    const same = face.copies === plain.copies;
    const better = !plain.best || (face.best && (same ? face.best.ports < plain.best.ports + FACE_PORTS : face.copies < plain.copies || plain.best.score > FACE_TAKE * face.best.score));
    res = better ? face : plain;
  } else res = solve(o.face === 'only' ? 'face' : o.face === 'off' ? 'plain' : 'all');
  if (!anyPlan) throw new Error(`一塔一物：${r.name} 每台的用料超过一条带的运力，或分拣器太慢`);
  if (!res.best && lim && !anyFit) {
    const why = minH > lim.rows ? `那一档的纬度带只有 ${lim.rows} 行，最矮也要 ${minH} 行` : minW > lim.cells ? `那一档一圈只有 ${lim.cells} 格，最窄也要 ${minW} 格` : `图高不超过 ${lim.rows} 行、图宽不超过 ${lim.cells} 格摆不下`;
    throw new Error(`一塔一物：${r.name} 在${lim.name}排不下（${why}）`);
  }
  if (!res.best) throw new Error(`一塔一物：${r.name} 排不下（${anyFit ? '供电放不全' : '站口接不过来'}）${lim && anyFit && o.power === 'substation' ? `，${lim.name}的纬度带矮，可以换电力感应塔试试` : ''}`);
  const { best, n, copies } = res;
  // 排数、分份和排里的空位定了才收站前这段。不要为省几列多放卫星配电站、拆掉原来的网格或顶掉别的工厂。
  const gp = best.d.plan.g;
  const d = draft(best.d.plan, gp, o, spray, true);
  const pw = d && d.box.width < best.d.box.width && placePower(d, gp, o);
  let trim = 0; // 收了几列
  const powerOK = pw && (!best.pw.tidy || pw.tidy) && (o.power !== 'substation' || pw.nodes.length <= best.pw.nodes.length);
  if (powerOK && pw.lost.size === best.pw.lost.size && [...pw.lost].every((key) => best.pw.lost.has(key))) {
    trim = best.d.box.width - d.box.width;
    Object.assign(best, { d, pw });
  }
  const made = (b, o, trim) => {
    const one = { ...emit(b, { r, g, o, mr, main, want, need, n, copies, perBelt, capIn, capOut, beltMin, itemId, belts }), trim };
    one.linked = sheetOf(one, { copies, o, lim }).linked;
    // 先按原来的长宽挑平铺或叠带，选定了再横排，免得变长了反而选不上。
    const args = { copies, o, lim, itemId, perBelt, belts };
    const result = stackCopies(one, args);
    if (o.stackZone && !o.noStation && result.height > o.stackZone.rows && one.height <= o.stackZone.rows) result.wide = () => stackCopies(one, { ...args, stackZone: o.stackZone });
    return result;
  };
  if (!o.noStation) return made(best, o, trim);
  // 不接站：先给有站的，几份、叠不叠带都拿它比；选定的那张再切（bare）
  return { ...made(best, { ...o, noStation: false }, trim), bare: () => made(withoutStations(best, o, spray), o, 0) };
}

/** 出蓝图 */
function emit(best, ctx) {
  const { d, pw } = best;
  const units = best.machines; // 几个位置（研究站一叠算一个）
  const { r, o, mr, main, copies, perBelt, itemId } = ctx;
  const g = d.plan.g ?? ctx.g; // 面对面双排的几何（两排朝向、槽位）
  const L = g.levels;
  const machines = units * L; // 几台建筑
  const B = [];
  const add = (b) => {
    b.index = B.length;
    B.push(b);
    return b;
  };
  // 模型号：Buildings.json 没有的（自动集装机、卫星配电站）照 EXTRA_MODELS，写 0 游戏贴图会崩
  const fresh = (id, x, y, z = 0, yaw = 0) => {
    const t = TEMPLATE.get(id);
    return {
      index: -1, areaIndex: 0, localOffset: [{ x, y, z }, { x, y, z }], yaw: [yaw, yaw], tilt: 0, pitch: 0, tilt2: 0, pitch2: 0,
      itemId: id, modelIndex: t?.modelIndex ?? EXTRA_MODELS[id]?.[0] ?? 0, outputObjIdx: -1, inputObjIdx: -1, outputToSlot: 14, inputFromSlot: 15, outputFromSlot: 15, inputToSlot: 14,
      outputOffset: 0, inputOffset: 0, recipeId: 0, filterId: 0, parameters: null,
    };
  };
  // 物流站：原料需求（本地、星际都需求），产物供应；星际站可再放一格翘曲器（本地仓储、星际需求，同排产线）
  const stId = STATION_ID[o.station];
  const items = [...mr.inputs, ...mr.outputs];
  const maxStore = o.station === 'pls' ? 5000 : 10000;
  const sts = stationsOf(d).map(({ x, y }, k) => {
    const st = add(fresh(stId, x, y));
    const params = Object.assign(structuredClone(TEMPLATE.get(stId).parameters), stationSettings(null, stId));
    params.storage = params.storage.map(() => ({ itemId: 0, localRole: 0, remoteRole: 0, max: 0, lockAmount: 0 }));
    const mine = d.plan.of ? items.filter((it) => d.plan.of.get(it.id) === k) : items; // 两座站时这座放哪几种
    mine.forEach((it, i) => {
      const role = it.role === 'in' ? 2 : 1;
      params.storage[i] = { itemId: it.id, localRole: role, remoteRole: role, max: maxStore, lockAmount: 0 }; // 同排产线（emit/blueprint.js）：行星内站也照写，游戏不看
    });
    const warper = o.warper && mine.length < params.storage.length;
    if (warper) params.storage[params.storage.length - 1] = { itemId: WARPER, localRole: 0, remoteRole: 2, max: 1000, lockAmount: 0 };
    params.slots = params.slots.map(() => ({ dir: 0, storageIdx: 0 }));
    for (const b of d.belts) if ((b.st ?? 0) === k) params.slots[b.slot] = { dir: b.role === 'in' ? 1 : 2, storageIdx: mine.findIndex((it) => it.id === b.item) + 1 };
    params.pilerCount = o.pile;
    st.parameters = params;
    return st;
  });

  // 工厂；研究站往上叠：每层 z 加 levelZ，上面一台的 inputObjIdx 指向下面一台（同 emit/blueprint.js），分拣器只接最底下那台
  const factoryAt = new Map();
  const facParams = () => (g.kind === 'lab' ? { researchMode: 1, acceleratorMode: mr.mode === 'speed' ? 1 : 0 } : { acceleratorMode: mr.mode === 'speed' ? 1 : 0 });
  d.rows.forEach((row, ri) => row.cxs.forEach((cx, i) => {
    if (pw.lost.has(`${ri},${i}`)) return;
    const f = add(fresh(g.id, cx, row.cy, 0, row.yaw ?? 0));
    f.recipeId = r.id;
    f.parameters = facParams();
    factoryAt.set(`${cx},${row.cy}`, f);
    let below = f;
    for (let lv = 1; lv < L; lv++) {
      const u = fresh(g.id, cx, row.cy, g.levelZ * lv, row.yaw ?? 0);
      u.recipeId = r.id;
      u.parameters = facParams();
      u.inputObjIdx = below.index;
      below = add(u);
    }
  }));

  // 传送带：一条一条按流向建，方向照下一节，最后一节照上一节
  const HEAD = (dx, dy) => (dx > 0 ? 90 : dx < 0 ? 270 : dy > 0 ? 0 : 180);
  const beltId = BELT_ID[o.belt];
  const beltAt = new Map();
  const labels = [], labelAt = new Map();
  const chain = (cells, label) => {
    const list = cells.map(([x, y, z]) => {
      const b = add(fresh(beltId, x, y, z));
      Object.assign(b, { outputToSlot: 1, inputToSlot: 1, inputFromSlot: 0, outputFromSlot: 0 });
      beltAt.set(`${x},${y},${z}`, b);
      if (label) labelAt.set(b, label);
      return b;
    });
    list.forEach((b, i) => {
      const p = cells[i];
      const q = cells[i + 1] ?? [2 * p[0] - cells[i - 1][0], 2 * p[1] - cells[i - 1][1]];
      const h = HEAD(q[0] - p[0], q[1] - p[1]);
      b.yaw = [h, h];
      if (i + 1 < list.length) b.outputObjIdx = list[i + 1].index;
      if (i > 0) b.inputObjIdx = list[i - 1].index;
    });
    return list;
  };
  for (const b of d.belts) {
    const label = { iconId: b.item, count: 0 };
    labels.push(label);
    const list = chain(b.cells, label);
    const st = sts[b.st ?? 0]; // 不接站的没有：口空着，自己接
    if (st && b.role === 'in') Object.assign(list[0], { inputObjIdx: st.index, inputFromSlot: b.slot });
    else if (st) Object.assign(list[list.length - 1], { outputObjIdx: st.index, outputToSlot: b.slot });
    // 接站（不接站就是开口）那头贴物品标签（同排产线）
    (b.role === 'in' ? list[0] : list[list.length - 1]).parameters = label;
  }
  // 一条带从侧面并进另一条（侧口竖带、集装机那几条合产物的）：最后一节从流向右边（2 号）或左边（3 号）并进去
  const mergeInto = (list, trunk) => {
    const last = list[list.length - 1];
    const tn = B[trunk.outputObjIdx]; // 被并进的那条往哪流
    const [fx, fy] = tn ? [tn.localOffset[0].x - trunk.localOffset[0].x, tn.localOffset[0].y - trunk.localOffset[0].y] : [-1, 0];
    const [rx, ry] = [last.localOffset[0].x - trunk.localOffset[0].x, last.localOffset[0].y - trunk.localOffset[0].y];
    Object.assign(last, { outputObjIdx: trunk.index, outputToSlot: rx === fy && ry === -fx ? 2 : 3 });
  };
  const chainInto = (cells, merge) => {
    const at = `${merge[0]},${merge[1]},${merge[2] ?? 0}`;
    const trunk = beltAt.get(at);
    if (!trunk) return null;
    const list = chain([...cells, merge], labelAt.get(trunk)).slice(0, -1); // 最后那格（被并进的带）只用来定朝向
    B.splice(B.length - 1, 1);
    beltAt.set(at, trunk);
    mergeInto(list, trunk);
    return list;
  };
  // 合产物的几条：被并进的那条先建好（并进的也可能是另一条要并的），一圈圈建到都建完
  for (let left = [...d.feeds], guard = 0; left.length && guard < 8; guard++) left = left.filter((f) => !chainInto(f.cells, f.merge));
  const proList = d.proCells.length ? chain(d.pro?.down ?? d.proCells) : []; // 从上往下流；叠几份时首尾接起来（stackCopies）
  const proUp = d.pro?.up ? chain(d.pro.up) : []; // 两座站：右边那条从下往上流，和左边的在最后连起来
  // 喷涂机
  for (const c of d.coaters) add(Object.assign(fresh(COATER, c.x, c.y, 0, c.yaw ?? 90), { outputToSlot: 14, inputFromSlot: 15, outputFromSlot: 15, inputToSlot: 14 }));
  // 并进来的短带也算到同一个口。一台工厂同一种物品有几根分拣器，各分一份。
  const taps = new Map();
  const addSorter = (key, bt) => {
    const label = labelAt.get(bt);
    const id = `${key}|${label.iconId}`;
    if (!taps.has(id)) taps.set(id, { key, ports: [] });
    taps.get(id).ports.push(label);
    return add(Object.assign(fresh(o.sorter, 0, 0), SORTER_PORTS));
  };
  for (const s of d.sorters) {
    const f = factoryAt.get(`${s.cx},${s.cy}`);
    if (!f) continue; // 被配电站顶掉的那台
    const bt = beltAt.get(`${s.cx + s.off},${s.beltY},${s.z ?? 0}`);
    if (!bt) throw new Error(`一塔一物：(${s.cx + s.off},${s.beltY}) 没有带子`);
    const pt = slotAt(g, s.side, s.off);
    const so = addSorter(s.key, bt);
    const beltPt = { x: s.cx + pt.dx, y: s.beltY, z: s.z ? ARM_AT_HALF : 0 };
    const edgePt = { x: s.cx + pt.dx, y: s.cy + pt.dy, z: 0 };
    if (s.role === 'in') {
      so.localOffset = [beltPt, edgePt];
      Object.assign(so, { inputObjIdx: bt.index, inputFromSlot: -1, outputObjIdx: f.index, outputToSlot: pt.slot, filterId: 0 });
    } else {
      so.localOffset = [edgePt, beltPt];
      Object.assign(so, { inputObjIdx: f.index, inputFromSlot: pt.slot, outputObjIdx: bt.index, outputToSlot: -1, filterId: s.item });
    }
    const up = so.localOffset[1].y > so.localOffset[0].y;
    so.yaw = up ? [0, 0] : [180, 180];
    so.parameters = { length: s.d };
    if (s.d !== Math.abs(s.beltY - (s.cy + (s.side === 'top' ? g.edgeAbove : -g.edgeBelow)))) throw new Error('一塔一物：分拣器长度算错');
  }
  // 侧口竖带：一节节往回站的带流，最后一节并进去；分拣器横着从东边侧口放上去
  for (const t of d.stubs) {
    const f = factoryAt.get(`${t.cx},${t.cy}`);
    if (!f) continue;
    const list = chainInto(t.cells, t.merge);
    if (!list) throw new Error(`一塔一物：(${t.merge[0]},${t.merge[1]}) 没有带子`);
    const bt = list.find((b) => b.localOffset[0].y === Math.round(t.put[1])) ?? list[0];
    const so = addSorter(t.key, bt);
    so.localOffset = [{ x: t.pick[0], y: t.pick[1], z: 0 }, { x: t.put[0], y: t.put[1], z: 0 }];
    Object.assign(so, { inputObjIdx: f.index, inputFromSlot: t.slot, outputObjIdx: bt.index, outputToSlot: -1, filterId: t.item, yaw: [90, 90], parameters: { length: t.len } });
  }
  // 夹带：地面两格收左右两叠的产物，升到第 1 层，从侧面并进收产物的带；分拣器横着，对齐槽位的 y（同 emit/blueprint.js 的 labGaps）
  for (const q of d.gaps ?? []) {
    const taps = q.taps.filter((p) => factoryAt.has(`${p.cx},${p.cy}`));
    if (!taps.length) continue;
    const list = chainInto(q.cells, q.merge);
    if (!list) throw new Error(`一塔一物：(${q.merge[0]},${q.merge[1]}) 没有带子`);
    for (const p of taps) {
      const bt = list.find((b) => b.localOffset[0].y === Math.round(p.put[1]));
      const so = addSorter(p.key, bt);
      so.localOffset = [{ x: p.pick[0], y: p.pick[1], z: 0 }, { x: p.put[0], y: p.put[1], z: 0 }];
      const yaw = p.put[0] > p.pick[0] ? 90 : 270;
      Object.assign(so, { inputObjIdx: factoryAt.get(`${p.cx},${p.cy}`).index, inputFromSlot: p.slot, outputObjIdx: bt.index, outputToSlot: -1, filterId: q.item, yaw: [yaw, yaw], parameters: { length: p.len } });
    }
  }
  // 自动集装机：那一格拆成两节带子，进的一节往来路偏 0.2 格接 1 号口，出的一节往去路偏 0.2 格从 0 号口出（同 emit/blueprint.js）。
  // 「集装分拣器改良」3 级起换成反着放的集装分拣器（restackOf）：带子不拆，从下游一格取、放回这一格（rules/restack.js）
  for (const pl of d.pilers) {
    const mid = beltAt.get(`${pl.x},${pl.y},0`);
    if (!mid) throw new Error(`一塔一物：自动集装机 (${pl.x},${pl.y}) 下面没有带子`);
    const next = mid.outputObjIdx;
    if (restackOf(d.plan, o)) {
      const put = pl.up ? beltAt.get(`${pl.x - pl.dx},${pl.y},0`) : mid;
      add(restackSorter(0, B[put.outputObjIdx], put));
      continue;
    }
    const nextSlot = mid.outputToSlot;
    const pm = add(fresh(PILER, pl.x, pl.y, 0, HEAD(pl.dx, pl.dy)));
    mid.localOffset = [0, 1].map(() => ({ x: pl.x - PILE_SHIFT * pl.dx, y: pl.y - PILE_SHIFT * pl.dy, z: 0 }));
    Object.assign(mid, { outputObjIdx: pm.index, outputToSlot: 1 });
    const ob = add(fresh(beltId, pl.x + PILE_SHIFT * pl.dx, pl.y + PILE_SHIFT * pl.dy));
    Object.assign(ob, { yaw: [...mid.yaw], inputObjIdx: pm.index, inputFromSlot: 0, outputObjIdx: next, outputToSlot: next >= 0 ? nextSlot : 0, inputToSlot: 1, outputFromSlot: 0 });
    if (next >= 0 && B[next].inputObjIdx === mid.index) B[next].inputObjIdx = ob.index;
  }
  for (const n of pw.nodes) add(fresh(n.itemId, n.x, n.y));
  // 两座站的增产剂带在下沿连起来的那一截放最后：几份往北叠时只有最下面那份要（stackCopies）
  const cross = d.pro?.cross ? chain(d.pro.cross) : [];
  if (cross.length) joinBelts(proList[proList.length - 1], cross[0], 90), joinBelts(cross[cross.length - 1], proUp[0], 90);

  // 平移到从 0 开始
  const pts = [[d.box.x0, d.box.y0], [d.box.x1, d.box.y1]];
  for (const n of pw.nodes) for (const c of powerCells(n.itemId, n.x, n.y)) pts.push(c);
  const bx = bounds(pts);
  for (const b of B) for (const q of b.localOffset) { q.x -= bx.x0; q.y -= bx.y0; }
  const { width, height } = bx;

  const sp = mr.mode ? SPRAY_LEVELS[o.spray] : null;
  // 实际出多少：工厂满产能和每种物品的带子运得过来的取小（台数往上取整多出来的产能运不走，产物带跑满就是满）；原料、产物都照这个比例
  const beltsOf = (id) => d.belts.filter((b) => b.item === id).reduce((a, b) => a + (b.collect ?? 1), 0); // 集装机合的那条算合了几条
  const capOf = (it) => (it.role === 'in' ? ctx.capIn : ctx.capOut);
  const most = Math.min(units * main.rate, ...[...mr.inputs, ...mr.outputs].map((it) => (beltsOf(it.id) * capOf(it) * main.rate) / it.rate));
  const flow = d.plan.kind === 'comb' ? combFlow(d, pw, items, main, capOf) : null; // 两座站共用通道的：最外侧的通道只供一排，上面那样算会多报
  const outRate = flow ? Math.min(most, flow.total) : most;
  const k = outRate / (units * main.rate); // 0~1
  for (const { key, ports } of taps.values()) {
    const share = (flow ? flow.work.get(key) : 1) / ports.length;
    for (const label of ports) label.count += share;
  }
  for (const label of labels) {
    const it = items.find((x) => x.id === label.iconId);
    label.count = beltCount(label.count * it.rate * (flow ? outRate / flow.total : k));
  }
  const sprayedPerMin = mr.inputs.reduce((a, it) => a + it.rate * units * k, 0);
  const proPerMin = sp ? sprayedPerMin / sp.sprays : 0;
  const workMW = (machines * (item(g.id).power ?? 0) * (mr.mode === 'speed' ? 1 + [0, 0.3, 0.7, 1.5][o.spray] : mr.mode === 'extra' ? 1 + [0, 0.3, 0.7, 1.5][o.spray] : 1)) / 1e6;
  const fmt = (v) => (Math.abs(v - Math.round(v)) < 1e-6 ? String(Math.round(v)) : v.toFixed(1));
  const nameOf = (id) => item(id)?.name ?? String(id);
  const bpObj = {
    header: {
      layout: 10,
      icons: [d.open ? beltId : stId, itemId, 0, 0, 0],
      time: new Date(),
      gameVersion: GAME_VERSION,
      shortDesc: `${nameOf(itemId)} ${fmt(outRate / perBelt)} 带`,
      desc: `一塔一物：${nameOf(itemId)} ${fmt(outRate)}/分（${fmt(outRate / perBelt)} 带）；${g.name} ${machines} 台；${width}×${height} 格。dspbp.com 生成`,
    },
    version: 1,
    cursorOffset: { x: Math.floor(width / 2), y: Math.floor(height / 2) },
    cursorTargetArea: 0,
    dragBoxSize: { x: width, y: height },
    primaryAreaIdx: 0,
    areas: [{ index: 0, parentIndex: -1, tropicAnchor: 0, areaSegments: 200, anchorLocalOffset: { x: 0, y: 0 }, size: { x: width, y: height } }],
    buildings: B,
  };
  const stName = o.station === 'pls' ? '行星内物流站' : '星际物流站';
  const portsOf = (k) => d.belts.filter((b) => b.st === k).length;
  const portsText = d.open ? (d.plan.of ? `左边留了 ${portsOf(0)} 个口，右边 ${portsOf(1)} 个` : `左边留了 ${d.belts.length} 个口`) : d.plan.of ? `左边的站用了 ${portsOf(0)} 个口，右边 ${portsOf(1)} 个` : `${stName}用了 ${d.belts.length} 个口`;
  const notes = [
    d.open
      ? o.pile > 1 ? `1 带 = ${BELT_NAME[o.belt]}每分钟 ${ctx.beltMin} 个 × 叠 ${o.pile} 层 = ${perBelt}/分。` : `1 带 = ${BELT_NAME[o.belt]}每分钟 ${perBelt} 个。`
      : `1 带 = ${BELT_NAME[o.belt]}每分钟 ${ctx.beltMin} 个 × 站出货叠 ${o.pile} 层 = ${perBelt}/分。`,
    L > 1
      ? `${g.name} ${machines} 台，${units} 叠、每叠 ${L} 层（「垂直建造」），${d.plan.kind === 'pair' ? `两排一组共 ${d.plan.rows} 组` : `${d.plan.rows} 排`}，每排 ${d.plan.m} 叠；${portsText}。`
      : `${g.name} ${machines} 台，${d.plan.kind === 'pair' ? `两排一组共 ${d.plan.rows} 组` : `${d.plan.rows} 排`}，每排 ${d.plan.m} 台；${portsText}。`,
    `原料：${mr.inputs.map((it) => `${nameOf(it.id)} ${fmt(it.rate * units * k)}/分`).join('，')}；产物：${mr.outputs.map((it) => `${nameOf(it.id)} ${fmt(it.rate * units * k)}/分`).join('，')}。`,
    sp ? `每条${d.open ? '' : '出站的'}原料带上一台喷涂机，喷${sp.name}（${mr.mode === 'extra' ? `增产 +${Math.round(sp.extra * 100)}%` : `加速 +${Math.round(sp.speed * 100)}%`}），增产剂每分钟约 ${fmt(proPerMin)} 个：${d.plan.of ? '增产剂带在第 1 层，从左上角接进来，绕过下沿再供右边' : '增产剂带在第 1 层从图的上沿通到下沿，上下贴几份就连成一条，从一头接进来'}。` : '不喷增产剂。',
    o.power ? `${o.power === 'substation' ? '卫星配电站' : '电力感应塔'}只管分电，要接到你的电网上。` : '没放供电设施，要自己接电。',
  ];
  const col = d.plan.collect;
  if (col) {
    const how = [
      restackOf(d.plan, o)
        ? `分拣器放到带上的${nameOf(main.id)}是一层的，收产物的带一段最多 ${ctx.beltMin}/分，过反着放的集装分拣器叠层（共 ${d.pilers.length} 根）。`
        : `分拣器放到带上的${nameOf(main.id)}是一层的，收产物的带一段最多 ${ctx.beltMin}/分，过自动集装机叠层（共 ${d.pilers.length} 台）。`,
      restackOf(d.plan, o)
        ? (col.k ? '一条带运不过来的分两段：东段在两段中间的空位叠一次，升到第 1 层从西段头顶飞过；西段在地面另收，到工厂西头两段并起来再叠一次。' : '收产物的带到工厂西头各叠一次。')
        : (col.k ? '一条带运不过来的分两段：东段在两段中间的空位过一台集装机，升到第 1 层从西段头顶飞过；西段在地面另收，到工厂西头两段并起来再过一台。' : '收产物的带到工厂西头各过一台集装机。'),
      ...(col.merge ? [d.open ? '双排上下两条叠好后过桥（第 1 层跨过通道）并成一条。' : '双排上下两条叠好后过桥（第 1 层跨过通道）并成一条进站。'] : []),
    ];
    notes.splice(2, 0, ...how);
  }
  if (d.plan.of) {
    const inSt = (k) => items.filter((it) => d.plan.of.get(it.id) === k).map((it) => nameOf(it.id)).join('、');
    notes.unshift(d.open ? `左右两边都留口：左边接${inSt(0)}，右边接${inSt(1)}。` : `一座${stName}放不下 ${items.length} 种物品，左右各放一座：左边放${inSt(0)}，右边放${inSt(1)}。`);
    if (d.plan.sides.side) notes.splice(1, 0, `${nameOf(d.plan.sides.side.id)}从${g.name}侧面放到中间那条带上，走第 1 层${d.open ? '到左边出去' : '回左边的站'}。`);
  }
  const sn = d.plan.kind === 'pair' ? d.plan.sides.snake ?? [] : [];
  if (sn.length) notes.splice(notes.findIndex((t) => t.startsWith('原料：')) + 1, 0, `${sn.map((it) => nameOf(it.id)).join('、')}用得少，相邻两组共用一条带：${d.open ? '先走' : '从站出来走'}前一组的通道，到东头竖着拐进后一组的通道（路过别的带子那格抬半层），两组省一个${d.open ? '' : '站'}口。`);
  if (d.open) {
    const need = Math.ceil(Math.max(0, ...inputFlow(d, pw, mr, k)) / ctx.beltMin - 1e-9);
    if (need > 1) notes.unshift(`接进来的原料要叠 ${need} 层，不然不够用。`); // 页面上照这句的开头认，归到「贴的时候非知道不可」（web/next/tools/generator/below.js）
  }
  if (d.open && !d.plan.of) notes.unshift(`没放物流站：原料从左边接进来，${mr.outputs.map((it) => nameOf(it.id)).join('、')}从左边接出去，每个口的带头上标着是什么。`);
  if (copies > 1) notes.unshift(d.open ? `一份排不下 ${fmt(ctx.belts)} 带（${fmt(ctx.belts * perBelt)}/分）：分 ${copies} 份粘贴，每份一样（${fmt(outRate)}/分）。` : `${d.plan.of ? '两' : '一'}座站接不下 ${fmt(ctx.belts)} 带（${fmt(ctx.belts * perBelt)}/分）：分 ${copies} 份粘贴，每份一样（${fmt(outRate)}/分）。`);
  const model = towerModel({ d, pw, g, r, mr, o, machines, units: units * k, width, height, sx: bx.x0, sy: bx.y0 });
  return { str: toStr(bpObj), bp: bpObj, model, width, height, pro: proList.length ? { top: proList[0].index, bottom: proList[proList.length - 1].index, ...(proUp.length ? { upBottom: proUp[0].index, upTop: proUp[proUp.length - 1].index, cross: cross.length } : null) } : null, ...(d.span ? { span: d.span } : null), ...(d.open ? { noStation: true } : null), machines, units, levels: L, face: !!g.face, stubs: d.stubs.length > 0, pilers: d.pilers.length, restack: restackOf(d.plan, o), folded: d.belts.some((b) => b.z || b.oz), outRate, ...(flow ? { mouths: flow.mouths } : null), perBelt, belts: outRate / perBelt, copies, kind: d.plan.kind, rows: d.plan.rows, m: d.plan.m, ports: d.belts.length, coaters: d.coaters.length, power: pw.nodes.length, powerType: o.power, lost: pw.lost.size, proPerMin, workMW, notes, recipe: r.id, factory: g.id, factoryName: g.name, inputs: mr.inputs.map((x) => ({ id: x.id, rate: x.rate * units * k })), outputs: mr.outputs.map((x) => ({ id: x.id, rate: x.rate * units * k })), spray: mr.mode ? { level: o.spray, mode: mr.mode } : null, sorter: o.sorter, sorterCount: [...d.sorters, ...d.stubs].filter((x) => !pw.lost.has(x.key)).length + (d.gaps ?? []).reduce((a, q) => a + q.taps.filter((x) => !pw.lost.has(x.key)).length, 0), station: o.station };
}

/** 每条原料带每分钟要接进来多少（照 d.belts 的顺序，只算原料）：一台同一种用了几根分拣器，各拿一份 */
function inputFlow(d, pw, mr, k) {
  const want = new Map(mr.inputs.map((it) => [it.id, it.rate * k]));
  const taps = d.sorters.filter((s) => s.role === 'in' && !pw.lost.has(s.key));
  const shares = new Map();
  for (const s of taps) shares.set(`${s.key}|${s.item}`, (shares.get(`${s.key}|${s.item}`) ?? 0) + 1);
  const at = new Map(), flow = [];
  d.belts.forEach((b, i) => { if (b.role !== 'in') return; flow[i] = 0; for (const [x, y] of b.cells) at.set(`${b.item}|${x},${y}`, i); });
  for (const s of taps) { const i = at.get(`${s.item}|${s.cx + s.off},${s.beltY}`); if (i != null) flow[i] += want.get(s.item) / shares.get(`${s.key}|${s.item}`); }
  return flow.filter((v) => v != null);
}

/**
 * 两座站、上下两排共用通道的（comb）稳下来每分钟真出多少：原料带从站口出来，沿途先到先拿，后面的可能吃不饱；产物带反过来，先放的占位、后放的等。
 * 每台按最缺的那一样开工，来回算到不变。返回 { total 合计, mouths 主产物每个进站口各多少（照 d.belts 的顺序，和蓝图里进站口的顺序一样） }
 */
function combFlow(d, pw, items, main, capOf) {
  const x = new Map(); // 哪一台 → 开工率
  d.rows.forEach((row, ri) => row.cxs.forEach((_, i) => { if (!pw.lost.has(`${ri},${i}`)) x.set(`${ri},${i}`, 1); }));
  const taps = [...d.sorters.map((s) => ({ key: s.key, item: s.item, x: s.cx + s.off, y: s.beltY, air: false })), ...d.gaps.flatMap((q) => q.taps.map((p) => ({ key: p.key, item: q.item, x: q.merge[0], y: q.merge[1], air: true })))].filter((t) => x.has(t.key));
  const shares = new Map(); // 一台同一种用了几根分拣器，各拿一份
  for (const t of taps) shares.set(`${t.key}|${t.item}`, (shares.get(`${t.key}|${t.item}`) ?? 0) + 1);
  const lines = d.belts.map((b) => {
    const it = items.find((q) => q.id === b.item);
    const on = taps.filter((t) => t.item === b.item && t.y === b.y && t.air === !!b.air);
    const dir = (b.st ?? 0) === 0 ? 1 : -1; // 离站近的先拿；产物往站里流，离站远的先放
    on.sort((p, q) => (it.role === 'in' ? 1 : -1) * dir * (p.x - q.x));
    return { it, cap: capOf(it), on: on.map((t) => ({ key: t.key, v: it.rate / shares.get(`${t.key}|${t.item}`) })) };
  });
  for (let n = 0; n < 400; n++) {
    const lim = new Map([...x.keys()].map((k) => [k, 1]));
    for (const { cap, on } of lines) {
      let left = cap;
      for (const { key, v } of on) {
        lim.set(key, Math.min(lim.get(key), Math.max(0, left) / v));
        left -= v * x.get(key);
      }
    }
    let far = 0;
    for (const [key, v] of x) {
      const next = (v + lim.get(key)) / 2;
      far = Math.max(far, Math.abs(next - v));
      x.set(key, next);
    }
    if (far < 1e-9) break;
  }
  const mouths = lines.filter((l) => l.it === main).map((l) => l.on.reduce((a, t) => a + t.v * x.get(t.key), 0));
  return { total: mouths.reduce((a, b) => a + b, 0), mouths, work: x };
}

/** 把带子 a 接到 b（a 的朝向改成 yaw） */
function joinBelts(a, b, yaw) {
  a.outputObjIdx = b.index;
  b.inputObjIdx = a.index;
  a.yaw = [yaw, yaw];
}

/** 一份一样的图往东、往北隔几格叠下一份：站距、供电之间、压窄以后的建造盒都要够。subs 是一份里的供电设施 */
function pitchOf({ bp, width, height, span = 0 }, o) {
  const B0 = bp.buildings;
  const P = (b) => b.localOffset[0];
  const gap = o.station === 'pls' ? STATION_GAP_PLS : STATION_GAP;
  // 相邻两份的配电站、电力感应塔也要隔够（电线杆之间 3.5 m 按那档最窄的格）
  const subs = B0.filter((b) => b.itemId === SUB || b.itemId === TESLA);
  const pole = o.ew < 1 ? [o.ew, 1] : null;
  const subsOk = (dx, dy) => subs.every((a) => subs.every((b) => powerApart(a.itemId, b.itemId, P(b).x + dx - P(a).x, P(b).y + dy - P(a).y, b.itemId === TESLA ? pole : null)));
  let Dy = Math.max(height + 1, o.noStation ? 0 : Math.ceil(gap));
  while (!subsOk(0, Dy)) Dy++;
  const ew = o.ew; // 排间距用的那档（不封顶时没有 lim，照样按那档最窄的格隔开）
  let Dx = Math.max(width + 2, Math.ceil(gap / ew) + span); // 两座站的：这份右边那座到下一份左边那座也要够站距
  // 往东并排时东西向按那档最窄的格压窄：前一份东头和后一份西头（站、配电站）的建造盒也不能碰，碰了就再往东挪（只拿交界那几格的建筑来查）
  const near = (keep, dx) => {
    const sub = B0.filter((b) => keep(P(b).x));
    const at = new Map(sub.map((b, i) => [b.index, i]));
    return sub.map((b, i) => ({ ...b, index: i, inputObjIdx: at.get(b.inputObjIdx) ?? -1, outputObjIdx: at.get(b.outputObjIdx) ?? -1, localOffset: b.localOffset.map((q) => ({ ...q, x: q.x + dx })) }));
  };
  const latOk = (dx) => {
    if (ew >= 1) return true;
    const left = near((x) => x >= width - 16, 0);
    const right = near((x) => x <= 16, dx).map((b) => ({ ...b, index: b.index + left.length, inputObjIdx: b.inputObjIdx < 0 ? -1 : b.inputObjIdx + left.length, outputObjIdx: b.outputObjIdx < 0 ? -1 : b.outputObjIdx + left.length }));
    return !latitudeClashes([...left, ...right], ew).some((c) => (c.a.index < left.length) !== (c.b.index < left.length));
  };
  while (!subsOk(Dx, 0) || !subsOk(Dx, Dy) || !subsOk(Dx, -Dy) || !latOk(Dx)) Dx++;
  return { Dx, Dy, subs };
}

/**
 * 一座站接不下要分几份时，把几份叠成一张（用户 12/05：「我想要叠加好的蓝图,然后还可以适应纬度」）：每份照原样，往北一份份叠，
 * 两座站中心隔够（星际站 24.08 格、行星内站 12.94 格），两份的卫星配电站南北隔够；增产剂带从最上面那份的上沿一路往下流到最下面那份的下沿
 * （两份之间空出来的几行补上）。按纬度区排时一列叠到那档的行数为止，再往东排一列（东西向按那档最窄的格隔够站距），宽也不超过；
 * 还叠不下的就要贴几张。返回的产量、台数、原料都是整张的；copies 一共几份，stack 这张叠了几份，sheets 要贴几张。
 * full：满载几座（fullStations），说明按「座」写
 */
function stackCopies(res, { copies, o, lim, itemId, perBelt, belts, full = false, stackZone = full && o.stackZone }) {
  const one = { ...res, copies, stack: 1, sheets: copies, perCopy: res.outRate };
  if (copies <= 1) return one;
  const fmt2 = (v) => String(+v.toFixed(2));
  const unit = o.noStation ? '份' : '座'; // 满载按几座数，不接站的按几份
  const each = `每${unit} ${fmt2(res.belts)} 带、${fmt2(res.outRate)}/分`; // 满载：一座的
  const B0 = res.bp.buildings;
  const len = B0.length;
  const P = (b) => b.localOffset[0];
  const { Dx, Dy, subs, count, grid: { rowsPer, cols } } = sheetOf(res, { copies, o, lim, stackZone, full });
  if (count <= 1) return full ? { ...one, notes: [`要贴 ${copies} 张。`, ...res.notes] } : one;
  const at = (j) => ({ col: Math.floor(j / rowsPer), row: j % rowsPer });
  const B = [];
  // 两座站：两边的增产剂带在下沿连起来的那一截（每份的最后几个建筑）只有每列最下面那份留着，别的份不要
  const cut = res.pro?.cross ?? 0;
  const base = []; // 第 j 份从第几个建筑起
  for (let j = 0; j < count; j++) {
    const { col, row } = at(j);
    const j0 = B.length;
    base.push(j0);
    for (const b of cut && row ? B0.slice(0, len - cut) : B0) {
      const c = structuredClone(b);
      c.index += j0;
      if (c.inputObjIdx >= 0) c.inputObjIdx += j0;
      if (c.outputObjIdx >= 0) c.outputObjIdx += j0;
      for (const q of c.localOffset) { q.x += col * Dx; q.y += row * Dy; }
      B.push(c);
    }
  }
  // 增产剂带：同一列里上面那份的最下一节 → 补的几节 → 下面那份的最上一节
  const fillers = [];
  const bridge = (from, to) => { // from 顺着往下（或往上）补到 to
    let prev = from;
    const cells = [];
    const s = P(to).y > P(from).y ? 1 : -1;
    for (let y = P(from).y + s; y !== P(to).y; y += s) {
      const f = structuredClone(from);
      Object.assign(f, { index: B.length, inputObjIdx: prev.index, outputObjIdx: -1, parameters: null });
      f.localOffset = [{ x: P(from).x, y, z: P(from).z }, { x: P(from).x, y, z: P(from).z }];
      prev.outputObjIdx = f.index;
      B.push(f);
      cells.push([P(from).x, y, P(from).z]);
      prev = f;
    }
    prev.outputObjIdx = to.index;
    Object.assign(prev, { outputToSlot: 1 });
    to.inputObjIdx = prev.index;
    fillers.push(cells);
  };
  if (res.pro) for (let j = 0; j < count; j++) {
    if (at(j).row === 0) continue;
    const up = B[res.pro.bottom + base[j]];
    up.yaw = [180, 180]; // 两座站时原来拐向东边那一截
    bridge(up, B[res.pro.top + base[j - 1]]);
    if (cut) bridge(B[res.pro.upTop + base[j - 1]], B[res.pro.upBottom + base[j]]); // 右边那条从下面那份的上沿接着往上
  }
  // 电线杆够不着旁边那份的，在两份的空档里补几根（每对相邻的只在头一行、头一列补）
  const poles = [];
  if (o.power === 'tesla') for (const { x, y, across } of linkPoles(subs.map(P), { rowsPer: Math.min(count, rowsPer), cols }, res.width, res.height, Dx, Dy, o) ?? []) {
    for (let j = 0; j < count; j++) {
      const { col, row } = at(j);
      if (across ? row || col === cols - 1 : row === rowsPer - 1 || j === count - 1) continue;
      const q = { ...P(subs[0]), x: x + col * Dx, y: y + row * Dy };
      B.push({ ...structuredClone(subs[0]), index: B.length, localOffset: [q, { ...q }] });
      poles.push({ x: q.x, y: q.y });
    }
  }
  // 叠起来的建筑可能有几十万个：逐个比（Math.max(...数组) 太长会爆调用栈）
  let xMax = -Infinity;
  let yMax = -Infinity;
  for (const b of B) {
    xMax = Math.max(xMax, P(b).x);
    yMax = Math.max(yMax, P(b).y);
  }
  const width = Math.max(res.width + (cols - 1) * Dx, Math.ceil(xMax) + 1);
  const height = Math.max(res.height + (Math.min(count, rowsPer) - 1) * Dy, Math.ceil(yMax) + 1);
  const outRate = res.outRate * count;
  const nameOf = (id) => item(id)?.name ?? String(id);
  const fmt = (v) => (Math.abs(v - Math.round(v)) < 1e-6 ? String(Math.round(v)) : v.toFixed(1));
  const sheets = Math.ceil(copies / count);
  const bp = {
    ...res.bp,
    header: { ...res.bp.header, shortDesc: `${nameOf(itemId)} ${fmt(outRate / perBelt)} 带`, desc: full ? `一塔一物：${nameOf(itemId)} ${fmt(outRate)}/分（${fmt(outRate / perBelt)} 带，${count} ${unit}叠成一张）；${res.factoryName} ${res.machines * count} 台；${width}×${height} 格。dspbp.com 生成` : `一塔一物：${nameOf(itemId)} ${fmt(outRate)}/分（${fmt(outRate / perBelt)} 带，${count} 份叠成一张）；${res.factoryName} ${res.machines * count} 台；${width}×${height} 格。dspbp.com 生成` },
    cursorOffset: { x: Math.floor(width / 2), y: Math.floor(height / 2) },
    dragBoxSize: { x: width, y: height },
    areas: [{ ...res.bp.areas[0], size: { x: width, y: height } }],
    buildings: B,
  };
  // 台数、原料产物、喷涂那几句说的是一份的，前面写明
  const notes = res.notes.filter((t) => !/^([一两]座站接不下|一份排不下)/.test(t)).map((t) => (t.startsWith(`${res.factoryName} `) || /^(原料：|每条(出站的)?原料带)/.test(t) ? (full && !res.span ? `每${unit}：${t}` : `每份：${t}`) : t));
  if (full && res.span && !o.noStation) notes.unshift(`满载 ${copies} 组：每组两座站、${fmt2(res.belts)} 带、${fmt2(res.outRate)}/分。`, ...(sheets > 1 ? [`要贴 ${sheets} 张。`] : []));
  else if (full) notes.unshift(`满载 ${copies} ${unit}${sheets > 1 ? `，一张叠 ${count} ${unit}` : '叠成这一张'}（${cols === 1 ? `往北一${unit}${unit}叠` : rowsPer === 1 ? '往东一座座并排' : `${cols} 列、每列最多 ${rowsPer} 座`}，${each}）${res.pro && rowsPer > 1 ? `，${cols > 1 ? '每列的' : ''}增产剂带上下连成一条` : ''}${sheets > 1 ? `；要贴 ${sheets} 张` : ''}。`);
  else {
    notes.unshift(
      o.noStation ? `一份排不下 ${fmt(belts)} 带（${fmt(belts * perBelt)}/分）：${count} 份叠成这一张（往北一份份叠，每份 ${fmt(res.outRate)}/分）。` : `${res.span ? '两' : '一'}座站接不下 ${fmt(belts)} 带（${fmt(belts * perBelt)}/分）：${count} 份叠成这一张（${cols === 1 ? '往北一份份叠' : rowsPer === 1 ? '往东一份份并排' : `${cols} 列、每列最多 ${rowsPer} 份`}，每份${res.span ? '两' : '一'}座站、${fmt(res.outRate)}/分）。`,
      ...(res.pro && rowsPer > 1 ? [`${cols > 1 ? '每列的' : ''}增产剂带上下连成一条。`] : []),
      ...(sheets > 1 ? [`${lim ? `${lim.name}的纬度带一张只叠得下 ${count} 份，` : ''}要贴 ${sheets} 张。`] : []),
    );
  }
  const scale = (list) => list.map((x) => ({ ...x, rate: x.rate * count }));
  return {
    ...res,
    str: toStr(bp),
    bp,
    model: stackModel(res.model, count, at, Dx, Dy, width, height, fillers, poles),
    width,
    height,
    machines: res.machines * count,
    units: res.units * count,
    outRate,
    perCopy: res.outRate,
    belts: outRate / perBelt,
    copies,
    stack: count,
    sheets,
    coaters: res.coaters * count,
    power: res.power * count + poles.length,
    lost: res.lost * count,
    proPerMin: res.proPerMin * count,
    pilers: res.pilers * count,
    workMW: res.workMW * count,
    sorterCount: res.sorterCount * count,
    inputs: scale(res.inputs),
    outputs: scale(res.outputs),
    notes,
  };
}
/** 叠成一张时画图的模型：每份照原样挪过去，增产剂带补的那几节另画 */
/**
 * 几份叠成一张时排几行几列（每列往北叠 rowsPer 份，往东 cols 列）：整张外框最接近 16:9 的（用户 12/05：「可以做成正常比例吗」），
 * 按纬度区排时图高、图宽不超过那档；一张放不下就一列叠满、往东排满，剩下的要贴几张。ok(排法)：先挑它认的，一个都不认就不管它。
 * 返回 { rowsPer, cols, width, height, score }
 */
function gridOf(copies, W, H, Dx, Dy, lim, ok = null) {
  const maxRows = lim ? Math.max(1, Math.floor((lim.rows - H) / Dy) + 1) : copies;
  const maxCols = lim ? Math.max(1, Math.floor((lim.cells - W) / Dx) + 1) : Infinity;
  let best = null;
  for (let r = 1; r <= Math.min(maxRows, copies); r++) {
    const cols = Math.ceil(copies / r);
    if (cols > maxCols) continue;
    const width = W + (cols - 1) * Dx;
    const height = H + (r - 1) * Dy;
    const grid = { rowsPer: r, cols, width, height, score: box169({ width, height }) };
    if ((!best || grid.score < best.score - 1e-9) && (!ok || ok(grid))) best = grid;
  }
  if (!best && ok) return gridOf(copies, W, H, Dx, Dy, lim);
  if (best) return best;
  const rowsPer = Math.min(maxRows, copies);
  const cols = Math.min(Math.ceil(copies / rowsPer), maxCols);
  return { rowsPer, cols, width: W + (cols - 1) * Dx, height: H + (rowsPer - 1) * Dy, score: Infinity };
}

/** 不接站的几份只往北叠成一列（往东并排，后一列的口就堵在里面了）；一列叠不下的要贴几张。返回同 gridOf */
function columnOf(copies, W, H, Dy, lim) {
  const rowsPer = Math.min(copies, lim ? Math.max(1, Math.floor((lim.rows - H) / Dy) + 1) : copies);
  const height = H + (rowsPer - 1) * Dy;
  return { rowsPer, cols: 1, width: W, height, score: box169({ width: W, height }) };
}

function stackModel(m, count, at, Dx, Dy, width, height, fillers, poles = []) {
  const offs = Array.from({ length: count }, (_, j) => at(j)).map(({ col, row }) => [col * Dx, row * Dy]);
  const pro = m.routes.find((r) => r.inPort)?.itemId;
  const rowOf = (j) => at(j).row;
  return {
    ...m,
    width,
    height,
    rows: offs.flatMap(([ox, oy], j) => m.rows.map((rw) => ({ ...rw, cy: rw.cy + oy, groups: rw.groups.map((g) => ({ ...g, id: `${g.id}-${j}`, centers: g.centers.map((x) => x + ox) })) }))),
    sorters: offs.flatMap(([ox, oy]) => m.sorters.map((s) => ({ ...s, x: s.x + ox, y0: s.y0 + oy, y1: s.y1 + oy, ...(s.x1 != null ? { x1: s.x1 + ox } : null) }))),
    routes: [...offs.flatMap(([ox, oy], j) => m.routes.filter((r) => !r.cross || !rowOf(j)).map((r) => ({ ...r, cells: r.cells.map(([x, y, z]) => [x + ox, y + oy, z]) }))), ...(pro ? fillers.filter((c) => c.length).map((cells) => ({ itemId: pro, cells, inPort: false, outPort: false })) : [])],
    power: m.power && { ...m.power, nodes: [...offs.flatMap(([ox, oy]) => m.power.nodes.map((n) => ({ x: n.x + ox, y: n.y + oy }))), ...poles] },
    stations: offs.flatMap(([ox, oy]) => m.stations.map((s) => ({ x: s.x + ox, y: s.y + oy }))),
    devices: offs.flatMap(([ox, oy]) => m.devices.map((dv) => ({ ...dv, x: dv.x + ox, y: dv.y + oy }))),
  };
}

/**
 * 蓝图生成器画图用的模型（字段同 web/src/model.js 的 renderModel）：每排一组工厂（字母 A），各条带按格子，增产剂带在第 1 层，
 * 分拣器从工厂槽位到带子，供电设施、物流站、喷涂机。坐标和出的蓝图一样（已经平移到从 0 开始）
 */
function towerModel({ d, pw, g, r, mr, o, machines, units, width, height, sx, sy }) {
  const X = (x) => x - sx;
  const Y = (y) => y - sy;
  const nameOf = (id) => item(id)?.name ?? String(id);
  const main = nameOf(r.outputs[0].id);
  const recipe = { name: r.name, time: r.time, crafts: mr.crafts, inputs: r.inputs.map((x) => ({ id: x.id, count: x.count })), outputs: mr.outputs.map((x) => ({ id: x.id, count: r.outputs.find((y) => y.id === x.id).count, rate: x.rate })) };
  const rows = d.rows.map((row, ri) => ({
    cy: Y(row.cy),
    groups: [{ id: `t${ri}`, letter: 'A', item: main, factoryId: g.id, recipe, groupCount: machines, factory: g.name, kind: g.kind, levels: g.levels, centers: row.cxs.filter((_, i) => !pw.lost.has(`${ri},${i}`)).map(X), count: row.cxs.length, w: g.collider[0], h: g.collider[1], below: g.bodyBelow, above: g.bodyAbove }],
  }));
  for (const rw of rows) rw.groups[0].count = rw.groups[0].centers.length;
  const items = {};
  const letters = 'abcdefgh';
  [...mr.inputs, ...mr.outputs].forEach((it, i) => (items[it.id] = { name: nameOf(it.id), letter: letters[i], rate: it.rate * units }));
  const pro = mr.mode ? SPRAY_LEVELS[o.spray].item : null;
  if (pro) items[pro] = { name: nameOf(pro), letter: 'p', rate: 0 };
  const routes = d.belts.map((b) => ({ itemId: b.item, cells: b.cells.map(([x, y, z]) => [X(x), Y(y), z]), inPort: false, outPort: false }));
  const cellsOf = (list) => list.map(([x, y, z]) => [X(x), Y(y), z]);
  if (pro && d.proCells.length) routes.push({ itemId: pro, cells: cellsOf(d.pro?.down ?? d.proCells), inPort: true, outPort: false });
  if (pro && d.pro?.cross) { // 两座站：下沿连过去的一截、右边往上那条（cross 几份叠一张时只有最下面那份画，stackModel）
    const { down, cross, up } = d.pro;
    routes.push({ itemId: pro, cells: cellsOf([down.at(-1), ...cross, up[0]]), inPort: false, outPort: false, cross: true }, { itemId: pro, cells: cellsOf(up), inPort: false, outPort: false });
  }
  for (const q of d.gaps ?? []) if (q.taps.some((p) => !pw.lost.has(p.key))) routes.push({ itemId: q.item, cells: cellsOf([...q.cells, q.merge]), inPort: false, outPort: false });
  for (const f of d.feeds) routes.push({ itemId: f.item, cells: [...f.cells, [...f.merge, 0]].map(([x, y, z]) => [X(x), Y(y), z ?? 0]), inPort: false, outPort: false });
  const live = d.stubs.filter((t) => !pw.lost.has(t.key));
  for (const t of live) routes.push({ itemId: t.item, cells: [...t.cells, t.merge].map(([x, y]) => [X(x), Y(y), 0]), inPort: false, outPort: false });
  const sorters = d.sorters.filter((s) => !pw.lost.has(s.key)).map((s) => {
    const pt = slotAt(g, s.side, s.off);
    return { x: X(s.cx + pt.dx), y0: Y(s.cy + pt.dy), y1: Y(s.beltY), io: s.role === 'in' ? 'in' : 'out', itemId: s.item, factoryItem: main, len: s.d };
  });
  // 侧口竖带的分拣器横着（drawing.js 认 x1）
  for (const t of live) sorters.push({ x: X(t.pick[0]), y0: Y(t.pick[1]), y1: Y(t.pick[1]), x1: X(t.put[0]), io: 'out', itemId: t.item, factoryItem: main, len: t.len });
  for (const q of d.gaps ?? []) for (const p of q.taps) if (!pw.lost.has(p.key)) sorters.push({ x: X(p.pick[0]), y0: Y(p.pick[1]), y1: Y(p.pick[1]), x1: X(p.put[0]), io: 'out', itemId: q.item, factoryItem: main, len: p.len });
  const sub = o.power === 'substation';
  const reach = o.power ? powerReach(o.power) : null;
  return {
    width,
    height,
    rotated: false,
    origin: { x: 0, y: 0 },
    rows,
    items,
    segments: [],
    legs: [],
    sorters,
    power: o.power ? { name: sub ? '卫星配电站' : '电力感应塔', size: sub ? 3 : 1, cover: reach.cover, nodes: pw.nodes.map((n) => ({ x: X(n.x), y: Y(n.y) })) } : null,
    stations: stationsOf(d).map((s) => ({ x: X(s.x), y: Y(s.y) })),
    stationSites: [],
    stubs: [],
    routes,
    devices: [...d.coaters.map((c) => ({ x: X(c.x), y: Y(c.y), kind: 'coater' })), ...d.pilers.map((pl) => ({ x: X(pl.x), y: Y(pl.y), ...(restackOf(d.plan, o) ? { x: X(pl.x - pl.dx * pl.up), kind: 'restack', px: X(pl.x + pl.dx * (1 - pl.up)), py: Y(pl.y) } : { kind: 'piler' }) }))],
    streets: [],
    trunk: null,
  };
}
