// 游戏数据访问层：物品、配方、工厂。全部以 ID 为主键，名称只用于显示和输入。
import buildings from '../data/BuildingBoxes.json' with { type: 'json' };
import tiers from '../data/ProductionTiers.json' with { type: 'json' };
import vanilla from '../data/Vanilla.json' with { type: 'json' };

/** 蓝图头里写的游戏版本（出的蓝图都写这个；游戏数据照的是这一版） */
export const GAME_VERSION = '0.10.32.25552';
export const WARPER = 1210; // 空间翘曲器

/** 游戏数据里制造台名称带不间断空格（ ），统一成普通空格 */
export const normName = (s) => String(s).replace(/ /g, ' ').trim();

export const ITEMS = new Map();
const ITEM_BY_NAME = new Map();
function addItem(it) {
  // power：建筑工作时的功率（瓦），游戏数据里是每 tick 的焦耳数（一秒 60 tick）
  const item = { id: it.ID, name: normName(it.Name), type: it.Type, speed: it.Speed, power: (it.WorkEnergyPerTick ?? 0) * 60 };
  ITEMS.set(item.id, item);
  return item;
}
for (const it of vanilla.items) {
  const item = addItem(it);
  ITEM_BY_NAME.set(item.name, item);
}

export const RECIPES = new Map();
const PRODUCERS = new Map(); // itemId -> recipe[]
function addRecipe(r) {
  const recipe = {
    id: r.ID,
    name: normName(r.Name),
    type: r.Type, // 1 冶炼 2 化工 3 精炼 4 制造 15 研究站 -1 黑雾掉落 ...
    factories: r.Factories,
    inputs: r.Items.map((id, i) => ({ id, count: r.ItemCounts[i] })),
    outputs: r.Results.map((id, i) => ({ id, count: r.ResultCounts[i] })),
    time: r.TimeSpend / 60, // 秒
    proliferator: r.Proliferator ?? 0, // 能不能喷增产剂：1 只能加速，3 加速或增产，0 都不行
  };
  // 同一个 ID 再登记一次（计算器带来的配方换掉自带的，见 addGameData）：「谁能产这个物品」里原地换成新的，新配方不再产的物品拿掉
  const old = RECIPES.get(recipe.id);
  RECIPES.set(recipe.id, recipe);
  if (old) for (const o of old.outputs) {
    const list = PRODUCERS.get(o.id);
    const k = list.indexOf(old);
    if (recipe.outputs.some((y) => y.id === o.id)) list[k] = recipe;
    else list.splice(k, 1);
  }
  for (const o of recipe.outputs) {
    if (!PRODUCERS.has(o.id)) PRODUCERS.set(o.id, []);
    if (!PRODUCERS.get(o.id).includes(recipe)) PRODUCERS.get(o.id).push(recipe);
  }
}
for (const r of vanilla.recipes) addRecipe(r);

/** 游戏里的原矿（物品 Type 1），默认由物流站供应 */
export const RAW_ITEM_IDS = new Set(vanilla.items.filter((i) => i.Type === 1).map((i) => i.ID));

RECIPES.edits = 0; // 配方表改过几次：照配方算好又记着的，改了就得重算（plan/exact.js）

/**
 * 补进别的网页带来的物品和配方（写法同 data/Vanilla.json，见 web/src/handoff.js 的 defs）：嵌在「量产量化计算器」里时配方以那边为准，
 * 这边没有的加进来（比如黑雾引力透镜），原料、产物、数量、时间、工厂、能不能增产有一样不同的换成那边的，全都一样的不动（原料顺序不算）。
 * 物品只加这边没有的，名字用这边的。配方的原料、产物得是认识的物品，工厂得是这边有几何的，不然不用。
 * 返回加进来的物品 ID、配方 ID，和换掉的配方 ID（replaced）。
 */
export function addGameData({ items = [], recipes = [] } = {}) {
  const added = { items: [], recipes: [], replaced: [] };
  for (const it of items) {
    if (ITEMS.has(it.ID)) continue;
    const item = addItem(it);
    if (!ITEM_BY_NAME.has(item.name)) ITEM_BY_NAME.set(item.name, item);
    added.items.push(item.id);
  }
  // 一边的原料或产物：物品 → 数量，排好序比（顺序不算）
  const side = (ids, counts) => JSON.stringify(ids.map((id, i) => [id, counts[i]]).sort((a, b) => a[0] - b[0]));
  const same = (old, r) =>
    side(old.inputs.map((x) => x.id), old.inputs.map((x) => x.count)) === side(r.Items, r.ItemCounts) &&
    side(old.outputs.map((x) => x.id), old.outputs.map((x) => x.count)) === side(r.Results, r.ResultCounts) &&
    old.time * 60 === r.TimeSpend && old.type === r.Type && old.proliferator === (r.Proliferator ?? 0) &&
    [...old.factories].sort().join() === [...r.Factories].sort().join();
  for (const r of recipes) {
    if (![...r.Items, ...r.Results].every((id) => ITEMS.has(id)) || !r.Factories.every((f) => f in FACTORY_KIND)) continue;
    const old = RECIPES.get(r.ID);
    if (old && same(old, r)) continue;
    addRecipe({ ...r, Name: r.Name || old?.name || ITEMS.get(r.Results[0]).name });
    (old ? added.replaced : added.recipes).push(r.ID);
  }
  if (added.recipes.length + added.replaced.length) RECIPES.edits++;
  return added;
}

export function item(idOrName) {
  if (typeof idOrName === 'number') {
    const it = ITEMS.get(idOrName);
    if (!it) throw new Error(`未知物品 ID ${idOrName}`);
    return it;
  }
  const it = ITEM_BY_NAME.get(normName(idOrName));
  if (!it) throw new Error(`未知物品「${idOrName}」`);
  return it;
}

export function recipe(idOrName) {
  if (typeof idOrName === 'number') {
    const r = RECIPES.get(idOrName);
    if (!r) throw new Error(`未知配方 ID ${idOrName}`);
    return r;
  }
  for (const r of RECIPES.values()) if (r.name === normName(idOrName)) return r;
  throw new Error(`未知配方「${idOrName}」`);
}

export const recipesProducing = (itemId) => PRODUCERS.get(itemId) || [];

/**
 * 增产剂（喷涂机喷在原料上）：等级 1~3 = Mk.I~Mk.III。
 *   extra  增产：每次多出这么多产物（原料不变）       speed  加速：工厂快这么多（原料、产物同比例）
 *   sprays 一个增产剂能喷多少个原料
 * 配方能增产（Proliferator 含 2）就按增产算，只能加速（Proliferator 1）就按加速算。数值是游戏里的标准值。
 */
export const SPRAY_LEVELS = tiers.SPRAY_LEVELS;

/**
 * 科技「集装分拣器改良」各级（下标 = 等级，0 是没研究）给集装分拣器（2014）的：
 *   out   往带上放货叠几层（GameHistoryData.inserterStackOutput，默认 1）：1、3、5 级提到 2、3、4
 *   in    一趟最多取几份（inserterStackInput，默认 2）：2、4 级提到 3、4
 *   both  双向运送（inserterBidirectional，默认 false）：6 级
 * 来源：BWIKI「集装分拣器改良」、游戏 0.10.35 的 GameHistoryData（game-rules 第 45 条）。
 */
export const PILE_SORTER_TECH = tiers.PILE_SORTER_TECH;

/**
 * 工厂几何（单位：格；坐标以工厂中心所在格为原点，y 向上）。
 *   pitch        同一块里相邻两台的中心距
 *   center       块左端到第一台中心的距离
 *   trailing     块宽比 台数 × pitch 多的列数（对撞机 1：补左边空的那 1 列）
 *   bodyWidth    本体占的列数（化工厂 7、对撞机 9）
 *   bodyBelow/bodyAbove  本体在中心下方/上方占几行
 *   edgeBelow/edgeAbove  分拣器在工厂一端的落点离中心几行（下侧 / 上侧）
 *   edgeShiftBelow       下侧落点再往上挪的小数（化工厂 0.284，照抄 antian 已验证的写法）
 *   slots        分拣器落在各列（相对工厂中心的偏移）时对应的槽位号；没列出的列不能接分拣器
 *   slotPos      槽位的精确位置 [dx, dy]（相对工厂中心）：研究站、对撞机的槽位不在整格上，分拣器两端都对齐到槽位的 x，
 *                接到最近那格带子（参考蓝图，game-rules 第 16 条）。没有 slotPos 的工厂按「列, ±edge」落点
 *   tap          分拣器那三列的中间一列相对工厂中心的偏移（一般是 0，对撞机是 −2：接口偏在左边）
 *   collider     独立检查用的碰撞体 [宽, 高]
 *   colliderShift  碰撞体中心相对工厂中心的偏移 [dx, dy]（化工厂往上 0.5：本体下 1 上 2；对撞机往左 0.3）
 * 熔炉 3 格、制造台 4 格的间距和化工厂的槽位都沿用 antian369 已在游戏里验证过的写法
 * （制造台实际碰撞体约 3.2×3.2，3 格间距会重叠，所以取 4）。化工厂 7、对撞机 9 是实测（game-rules 第 19 条）。
 * 同一块里相邻两台本体紧挨着。和别的块挨着（实测，game-rules 第 20、21 条）：化工厂两边紧挨熔炉、制造台都能放，块的两头不留空列；
 * 对撞机左右不对称（左边紧挨制造台不行），块左边空 1 列（center 5，块宽 9n + 1）、右边直接挨下一块。
 */
const colliders = buildings.FACTORY_COLLIDERS;
const SLOTS_3x3 = { bottom: { 1: 6, 0: 7, [-1]: 8 }, top: { [-1]: 0, 0: 1, 1: 2 } };
const BOX3 = { bodyWidth: 3, bodyBelow: 1, bodyAbove: 1, edgeBelow: 1, edgeAbove: 1, edgeShiftBelow: 0, trailing: 0, slots: SLOTS_3x3 };
const FACTORY_GEOMETRY = {
  smelter: { ...BOX3, pitch: 3, center: 1, ...colliders.smelter, supported: true },
  assembler: { ...BOX3, pitch: 4, center: 2, ...colliders.assembler, supported: true },
  // 化工厂：antian 的模板 area [4,2]、inserterBorder 上 2 下 1；槽位 上排左到右 0 1 2 7，下排 6 5 4 3
  chemical: {
    pitch: 7,
    center: 3,
    trailing: 0,
    bodyWidth: 7,
    bodyBelow: 1,
    bodyAbove: 2,
    edgeBelow: 1,
    edgeAbove: 2,
    edgeShiftBelow: 0.284,
    slots: { bottom: { [-1]: 6, 0: 5, 1: 4 }, top: { [-1]: 0, 0: 1, 1: 2 } },
    // 碰撞体宽 6~6.8（实测隔 7 能放、隔 6 撞；两边紧挨制造台能放，3.4 + 1.6 ≤ 5），取 6.8；上下就是本体那 4 行（站紧贴它下沿能放）
    ...colliders.chemical,
    supported: true,
  },
  // 原油精炼厂（实测，game-rules 第 32 条）：两台中心隔 3 并排能放；北边没有口，只接下侧那条通道（长 1 的分拣器接中心下 4 格的带）。
  // 碰撞体按 2.8 × 5.6、往南偏 0.4（北到 +2.4、南到 −3.2）。卫星配电站另见 substationPad。只排等离子精炼（REFINERY_RECIPES）
  refinery: {
    pitch: 3,
    center: 1,
    trailing: 0,
    bodyWidth: 3,
    bodyBelow: 3,
    bodyAbove: 2,
    edgeBelow: 3,
    edgeAbove: 2,
    edgeShiftBelow: 0,
    slots: { bottom: { [-1]: 6, 0: 7, 1: 8 }, top: {} },
    slotPos: { 6: [-0.782, -2.866], 7: [0, -2.862], 8: [0.782, -2.866], 0: [0.88, -0.799], 1: [0.887, -0.004], 2: [0.895, 0.791], 3: [-0.895, 0.791], 4: [-0.887, -0.004], 5: [-0.88, -0.799] },
    ...colliders.refinery,
    supported: true,
  },
  // 微型粒子对撞机：Buildings.json area [5, 2.5]、inserterBorder 上 2 下 2。间距 9、碰撞体按 9×5、中心往左 0.3 格
  // （实测，game-rules 第 19~21 条；偏多少是推断）。槽位上下两侧都挤在中心左边（参考蓝图，game-rules 第 16 条），
  // 分拣器两端对齐槽位的 x、接最近那格带子，所以只有 x−2、x−1 两列能接（−1.6 和 −2.4 都落在 x−2 那格，取 −1.6 那个），
  // 每侧最多 2 根，4 根正好够奇异物质（3 进 1 出）。
  collider: {
    pitch: 9,
    center: 5,
    trailing: 1,
    bodyWidth: 9,
    bodyBelow: 2,
    bodyAbove: 2,
    edgeBelow: 2,
    edgeAbove: 2,
    edgeShiftBelow: 0,
    tap: -2,
    slots: { bottom: { [-2]: 7, [-1]: 8 }, top: { [-2]: 1, [-1]: 0 } },
    // 左侧 3/4/5 号规划器不用（排成行时左右是邻居），列出来给独立检查认手搓的蓝图
    slotPos: { 0: [-0.803, 1.828], 1: [-1.605, 1.827], 2: [-2.407, 1.826], 6: [-2.401, -1.831], 7: [-1.6, -1.83], 8: [-0.8, -1.829], 3: [-3.849, 0.789], 4: [-3.847, -0.006], 5: [-3.844, -0.801] },
    ...colliders.collider,
    supported: true,
  },
  // 研究站：Buildings.json area [3,3,3]、inserterBorder 上 2 下 2；碰撞体约 4.5×4.5（占地 20.25 开方）。
  // 间距 5（实测，game-rules 第 18 条）：本体 5 列紧挨着，相邻两台的分拣器列（中心 −1/0/+1）不重叠。
  // 槽位照参考蓝图（game-rules 第 16 条），上侧 0/1/2 号是从右到左。
  // 可以竖着叠：上面一台的 inputObjIdx 指向下面一台（inputFromSlot 15、outputToSlot 14），每层高 3（levelZ），
  // 分拣器只接最底下那台，原料往上传、产物往下传。能叠几层看「垂直建造」科技，由玩家自己填。
  lab: {
    pitch: 5,
    center: 2,
    trailing: 0,
    bodyWidth: 5,
    bodyBelow: 2,
    bodyAbove: 2,
    edgeBelow: 2,
    edgeAbove: 2,
    edgeShiftBelow: 0,
    slots: { bottom: { [-1]: 6, 0: 7, 1: 8 }, top: { 1: 0, 0: 1, [-1]: 2 } },
    slotPos: {
      ...{ 0: [0.803, 1.828], 1: [0, 1.829], 2: [-0.803, 1.828], 6: [-0.8, -1.829], 7: [0, -1.829], 8: [0.8, -1.829] },
      ...{ 3: [-1.844, 0.794], 4: [-1.843, 0], 5: [-1.842, -0.796], 9: [1.842, -0.796], 10: [1.843, 0], 11: [1.844, 0.794] }, // 左右两侧只有夹带用（LAB_GAP）
    },
    ...colliders.lab,
    levelZ: 3,
    supported: true,
  },
};
/**
 * 研究站夹带（宇宙矩阵 6 进 1 出，上下两侧各 3 个位不够；game-rules 第 40 条，plan/graph.js 的 sideItemOf、plan/layout/belts.js 的 labGaps）：
 * 两叠中心隔 6，中间那一列夹一条往北流的带，产物经长 1 的侧面分拣器（横着）放上去，带在研究站那一行最上面那格原地升起走高架。
 * 左边那叠用右侧 11 号（槽位 y +0.794，接 cy + 1 那格），右边那叠用左侧 4 号（y 0，接 cy 那格）：两台从两边接同一格会撞（推断），所以接相邻两格
 */
export const LAB_GAP = { left: 11, right: 4 };
/**
 * 研究站侧面分拣器（夹带，无带流里的侧面口也一样）在纬度区 zone 里怎么写（game-rules 第 64 条）。侧面槽离中心 1.844 格（2.32 m，米数固定），
 * 游戏把分拣器两头跨的当地格数算出来：一头接带子时不到 0.88 格报「太近」、整张贴不下；跨的格数四舍五入就是游戏给它定的长度（长 2 慢一半）。
 * 带子那头离研究站中心 reach 格时跨 reach − 1.844 / k 格（k 是那里的东西向格宽，赤道的几倍），要在这区最窄的格上 ≥ 0.9、最宽的格上 ≤ 1.48
 * （各留 0.02），长度才一直是 1。中心外 3 格在赤道区、不按区排时就够；中纬、高纬把带子那头往外多伸一点（高纬 3.08，还在那节带子的格子里）；
 * 极地两头凑不拢，夹带挪到中心外 4 格（两台隔 8，分拣器长 2）。返回 { off 夹带那一列离中心几格, reach 分拣器带子那头离中心几格 }
 */
export function labSide(zone) {
  const side = Math.abs(FACTORY_GEOMETRY.lab.slotPos[LAB_GAP.left][0]);
  const kmin = zone ? latZone(zone).ew : 1;
  const kmax = zone ? widestEW(zone, 1) : 1;
  const ok = (r) => r - side / kmin >= 0.9 && r - side / kmax <= 1.48;
  if (ok(3)) return { off: 3, reach: 3 };
  const lo = 0.9 + side / kmin;
  const hi = 1.48 + side / kmax;
  if (lo <= hi && hi < 3.45) return { off: 3, reach: Math.round(((lo + hi) / 2) * 1000) / 1000 };
  return { off: 4, reach: 4 };
}
/**
 * 同类里比基础款大的高级款（按建筑 ID 覆盖 FACTORY_GEOMETRY）。
 * 量子化工厂（实测，game-rules 第 23 条）：比化工厂宽、一样高，宽至少 7.2，取游戏数据里的占地宽 8（Buildings.json area [4,2]）。
 * 间距 8、块右边空 1 列（中心 4、块宽 8n + 1）：右边紧挨熔炉时中心隔 6（4 + 1.2 ≤ 6），左右挨制造台、化工厂、研究站、对撞机也都够；
 * 本体按 9 格占格子（碰撞体 ±4 压到两边那格的一半）。上下、槽位照化工厂。
 * 研究站、熔炉、制造台的高级款实测和基础款一样大，不用覆盖。
 */
const GEOMETRY_BY_ID = {
  2317: { pitch: 8, center: 4, trailing: 1, bodyWidth: 9, ...colliders.quantum },
};
/**
 * 高纬度版的化工厂、量子化工厂、原油精炼厂。网页默认用赤道那套，左栏「化工厂、精炼厂高纬度间距展开」打开才用这套；
 * 命令行默认这套（calculate() 的 latitude）。
 * 为什么：东西向的格子离赤道越远越窄（赤道到 28.8° 从 100% 缩到 88%，往后每段在 83%~100% 之间来回，game-rules 第 26 条），
 * 建筑大小不变：化工厂碰撞体宽按 6.8 算、隔 7 只有 3% 的余量，只在每段靠赤道的一头能放；精炼厂碰撞体宽 2.8、并排隔 3 只有 7% 余量，
 * 格宽不到 93% 就撞。高纬度版每台左右各多留 1 格，按本体加宽占格子（站、供电设施、带子也都离开这一格）：
 *   化工厂间距 8、块两头各空 1 列（中心 4、块宽 8n + 1），要格宽 ≥ 85%，85° 以内只有几条分界线南边不到 1° 的窄条不够；
 *   量子化工厂碰撞体按 8 算（实测 7.2~8 之间），间距 10、中心 5、块宽 10n + 1，要格宽 ≥ 80%，82.6° 以内都够；
 *   精炼厂间距 4、中心 2、块宽 4n + 1，左右挨制造台时要格宽 ≥ 75%，任何纬度都够。
 * 别的建筑（研究站隔 5、对撞机隔 9）余量也小，还没报过撞，没动。
 */
const GEOMETRY_HIGH_LATITUDE = {
  2309: { pitch: 8, center: 4, trailing: 1, bodyWidth: 9 },
  2317: { pitch: 10, center: 5, trailing: 1, bodyWidth: 11 },
  2308: { pitch: 4, center: 2, trailing: 1, bodyWidth: 5 },
};
const FACTORY_KIND = {
  2302: 'smelter', 2315: 'smelter', 2319: 'smelter',
  2303: 'assembler', 2304: 'assembler', 2305: 'assembler', 2318: 'assembler',
  2309: 'chemical', 2317: 'chemical',
  2308: 'refinery',
  2310: 'collider',
  2901: 'lab', 2902: 'lab',
};

/**
 * 按纬度区排（zone，LAT_ZONES 的 key）时换的几何：同一块里相邻两台按游戏的建造盒（GAME_BOXES）在那区最窄的格上也不撞。
 * 赤道那区让开了带边上 15 行（最窄 0.918），换得少，见 ZONE_GEOMETRY_EQUATOR；中纬、高纬、极地用这一套（极地最窄的 0.829 也够）。化工厂、量子化工厂隔 8（建造盒宽 6.61，要格宽 ≥ 0.826，量子化工厂和化工厂一样大，game-rules 第 35 条），
 * 两边各空 1 列（本体按 9 列占格子：东边建造盒到 +3.42，带子的碰撞球要离开 0.18 格）；原油精炼厂隔 4（宽 2.79）；
 * 对撞机隔 10（宽 8.20、往西偏 0.56），本体按 11 列占格子（西边建造盒到 −4.66，西边那列放带子会撞），块左边空 1 列；
 * 研究站隔 6（宽 4.46，隔 5 要 0.891，赤道带 27° 以北就撞），右边空的那列夹带也用。
 * 熔炉隔 3（要 0.769）、制造台隔 4（要 0.760）不用换。块和块交界照建造盒另补空列（graph.js 的 latL / latR，layout/positions.js）
 */
const ZONE_GEOMETRY = {
  2309: { pitch: 8, center: 4, trailing: 1, bodyWidth: 9 },
  2317: { pitch: 8, center: 4, trailing: 1, bodyWidth: 9 },
  2308: { pitch: 4, center: 2, trailing: 1, bodyWidth: 5 },
  2310: { pitch: 10, center: 6, trailing: 2, bodyWidth: 11 },
  2901: { pitch: 6 },
  2902: { pitch: 6 },
};
/**
 * 赤道（南北纬 23.4° 以内，最窄 0.918）：研究站隔 5（要 0.891）、对撞机隔 9（0.911）、制造台右边紧挨熔炉（0.892）、电力感应塔进制造台的缝（0.879）都还行；
 * 化工厂隔 8（隔 7 要 0.944），右边空一列（东边建造盒到 +3.42，那列的带子、塔离中心 4 格刚够）；精炼厂隔 4（隔 3 要 0.930），右边空一列；
 * 对撞机西边那列放带子要离中心 6 格（建造盒到 −4.66），本体按 11 列占格子、块左边空 1 列、右边空 3 列（中心 6，块宽 9n + 3）
 */
const ZONE_GEOMETRY_EQUATOR = {
  2309: { pitch: 8 },
  2308: { pitch: 4 },
  2310: { pitch: 9, center: 6, trailing: 3, bodyWidth: 11 },
};
/**
 * 极地（最窄 0.829）再加的：带子紧挨制造台（离中心 2 格）要格宽 ≥ 0.852，极地不够，制造台按本体 5 列占格子（两台中间那 1 格缝不走带子），
 * 块右边多空 1 列（左右两头的空列离中心 2 格，也不走带子）
 */
const POLAR_GEOMETRY = Object.fromEntries([2303, 2304, 2305, 2318].map((id) => [id, { trailing: 1, bodyWidth: 5 }]));
/**
 * latitude：'high' 时化工厂、量子化工厂、原油精炼厂用高纬度版的间距（GEOMETRY_HIGH_LATITUDE），'equator' 用赤道压缩的间距，别的工厂不变。
 * 这里默认 'equator' 是工厂本来的几何（独立检查、体积测试按碰撞体查，和间距无关）；规划默认用哪套看 calculate() 的 latitude。
 * 这三种的返回值带 latitude，说明这次按哪套间距排。
 * zone：按纬度区排（LAT_ZONES 的 key）时不看 latitude，换 ZONE_GEOMETRY，返回值带 zone
 */
export function factory(id, latitude = 'equator', zone = null) {
  const kind = FACTORY_KIND[id];
  if (!kind) throw new Error(`未知工厂 ID ${id}`);
  const it = ITEMS.get(id);
  const high = !zone && latitude === 'high' ? GEOMETRY_HIGH_LATITUDE[id] : null;
  const base = { ...FACTORY_GEOMETRY[kind], ...GEOMETRY_BY_ID[id], ...high };
  const geo = zone ? { ...base, ...(zone === 'equator' ? ZONE_GEOMETRY_EQUATOR : ZONE_GEOMETRY)[id], ...(zone === 'polar' ? POLAR_GEOMETRY[id] : null) } : base;
  return { id, name: it.name, speed: it.speed, kind, ...geo, bodyHeight: (geo.bodyBelow ?? 1) + (geo.bodyAbove ?? 1) + 1, ...(zone ? { zone } : id in GEOMETRY_HIGH_LATITUDE ? { latitude: high ? 'high' : 'equator' } : null) };
}
/** 游戏建造盒朝北时往西、往东伸出建筑位置多少格（GAME_BOXES 各框取最远的；没有数的建筑返回 null） */
export function gameReach(id) {
  const boxes = GAME_BOXES.get(id);
  if (!boxes) return null;
  return { west: Math.max(...boxes.map((b) => -b.x0)), east: Math.max(...boxes.map((b) => b.x1)) };
}
/** 按纬度区 zone 排时这台工厂往西、往东要占多少格（游戏建造盒 ÷ 那区最窄的格宽）：{ latL, latR }，没有数的返回 null */
export function latReach(id, zone) {
  const r = gameReach(id);
  if (!r) return null;
  const e = latZone(zone).ew;
  return { latL: r.west / e, latR: r.east / e };
}
/**
 * 跨 46.8° 线的图贴下去吸在线上，每一行在哪个纬度是定的，同一行里两台同种工厂挨多近按那一行的格宽算，不用按整条带最窄的那行
 * （用户 2026/12/14 贴了两张跨区图：「原油精炼工厂在中纬度可以紧一点;高纬度的制造台也可以紧一点」）。
 * 线南那块（side 'south'，800 格那条带）越往南格子越宽，线北那块（'north'，600 格）越挨着线越宽。每种工厂：
 *   排紧时换的几何；from 从线那头数第几行工厂起（线北是到第几行为止，不含）照紧的排，只是先估个样，
 *   真能不能用等通道高定了看工厂中心离线几行（rowFits），不行的那一行放回原来的间距（plan/route.js）。
 * 几行是量的：22 张跨区图里线南第 1 行工厂中心离线 8~16 格、第 2 行 12~24、第 5 行 26~35，线北第 1 行 7~13、第 2 行 14~19。
 * 量子化工厂只确认过隔 8（game-rules 第 23、35 条），不排紧
 */
const ROW_TIGHT = {
  south: {
    refinery: { from: 2, geo: { pitch: 3, center: 1, trailing: 0, bodyWidth: 3 } },
    chemical: { from: 2, geo: { pitch: 7, center: 3, trailing: 0, bodyWidth: 7 } },
    collider: { from: 1, geo: { pitch: 9, center: 6, trailing: 3, bodyWidth: 11 } },
    lab: { from: 1, geo: { pitch: 5 } },
    assembler: { from: 5, geo: { pitch: 3, center: 1 } },
  },
  north: {
    refinery: { from: 9, geo: { pitch: 3 } },
    chemical: { from: 9, geo: { pitch: 7 } },
    assembler: { from: 2, geo: { pitch: 3, center: 1 } },
  },
};
/** 排紧时两台的建造盒至少留几米：按代码算没有余量，供电设施的实测比算的早 2 厘米撞（POLE_PAD） */
export const ROW_PAD_M = 0.02;
/** 46.8° 线两边的纬度带 */
const LINE_BANDS = { south: 1, north: 2 };
/** 跨线图里离线第 k 行（挨着线那行是 0）的纬度（弧度）。游戏把建筑落在 0.36° 的整数倍上（PlanetGrid.SnapTo），第 n 行就在 n × 0.36°，线南挨线那行正好 46.8° */
function rowLat(side, k) {
  const b = LAT_BANDS[LINE_BANDS[side]];
  return (side === 'south' ? b.hi - k : b.lo + k) * ROW_RAD;
}
/** 跨线图里离线第 k 行往北再 dy 格处的东西向格宽（赤道的几倍） */
const rowEw = (side, k, dy = 0) => (Math.cos(rowLat(side, k) + dy * ROW_RAD) * 1000) / LAT_BANDS[LINE_BANDS[side]].cells;
/** 建筑底座离星球中心几米（同 emit/check.js 的 SPHERE_R） */
const BASE_R = 200.2;
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/**
 * 一座建筑的建造盒（GAME_BOXES 那样的盒，x、y 是格，z 是米）放到球面上：建筑在纬度 lat、经度 lon（弧度），底座再抬 z 米。
 * 返回每个盒的中心、三条轴（东、北、上，按这座建筑自己所在的经纬度）、各轴半长，都是米
 */
export function boxesAt(boxes, lat, lon, z = 0) {
  const up = [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
  const east = [-Math.sin(lon), Math.cos(lon), 0];
  const north = cross3(up, east);
  return boxes.map((b) => {
    const at = [((b.x0 + b.x1) / 2) * CELL_M, ((b.y0 + b.y1) / 2) * CELL_M, BASE_R + z + (b.z0 + b.z1) / 2];
    return {
      o: [0, 1, 2].map((i) => east[i] * at[0] + north[i] * at[1] + up[i] * at[2]),
      axes: [east, north, up],
      half: [((b.x1 - b.x0) / 2) * CELL_M, ((b.y1 - b.y0) / 2) * CELL_M, (b.z1 - b.z0) / 2],
    };
  });
}
/** boxesAt 的两个盒隔开几米（分离轴：15 条轴里最大的间隔，负的是叠在一起）：游戏贴图按建造盒三维相交判（game-rules 第 35 条）。够 enough 米了就不再往下算 */
export function boxGap(A, B, enough = Infinity) {
  const d = [B.o[0] - A.o[0], B.o[1] - A.o[1], B.o[2] - A.o[2]];
  const gapOn = (x) => Math.abs(dot3(d, x)) - A.half.reduce((m, h, i) => m + h * Math.abs(dot3(A.axes[i], x)), 0) - B.half.reduce((m, h, i) => m + h * Math.abs(dot3(B.axes[i], x)), 0);
  let best = -Infinity;
  for (const { axes } of [A, B]) for (const x of axes) if ((best = Math.max(best, gapOn(x))) >= enough) return best;
  for (const a of A.axes)
    for (const b of B.axes) {
      const c = cross3(a, b);
      const l = Math.hypot(c[0], c[1], c[2]);
      if (l > 1e-6) best = Math.max(best, gapOn([c[0] / l, c[1] / l, c[2] / l]));
    }
  return best;
}
/**
 * 跨线图里中心离线第 k 行的同一行上，左边一台 a、右边一台 b 中心隔 pitch 格放不放得下：两台（朝向 0）的建造盒放到球面上，
 * 隔开至少 ROW_PAD_M 米。和独立检查（emit/latitude.js 的 placedClashes）是同一个判法
 */
export function rowFits(a, b, pitch, side, k) {
  const lat = rowLat(side, k);
  const A = boxesAt(GAME_BOXES.get(a), lat, 0);
  const B = boxesAt(GAME_BOXES.get(b), lat, (pitch * 2 * Math.PI) / LAT_BANDS[LINE_BANDS[side]].cells);
  return A.every((p) => B.every((q) => boxGap(p, q) >= ROW_PAD_M));
}
/**
 * 跨线图一块里这种工厂排紧的几何（ROW_TIGHT）：{ from, pitch, center, …, kmin, kmax }，kmin~kmax 是中心离线几行以内能用，latL / latR 是那一段最窄处
 * 往西、往东占几格（同 latReach）。没有紧的排法返回 null
 */
export function rowTight(id, side) {
  if (id === 2317) return null;
  const t = ROW_TIGHT[side]?.[FACTORY_KIND[id]];
  if (!t) return null;
  const n = LAT_BANDS[LINE_BANDS[side]].hi - LAT_BANDS[LINE_BANDS[side]].lo + 1;
  let kmin = Infinity;
  let kmax = -Infinity;
  for (let k = 0; k < n; k++)
    if (rowFits(id, id, t.geo.pitch, side, k)) {
      kmin = Math.min(kmin, k);
      kmax = k;
    }
  if (kmax < 0) return null;
  const e = rowEw(side, side === 'south' ? kmin : kmax, Math.max(...GAME_BOXES.get(id).map((b) => b.y1)));
  const r = gameReach(id);
  return { ...t.geo, from: t.from, kmin, kmax, latL: r.west / e, latR: r.east / e };
}
/** 这台工厂有没有高纬度版（化工厂、量子化工厂、原油精炼厂） */
export const hasHighLatitude = (id) => id in GEOMETRY_HIGH_LATITUDE;
/**
 * 能从头顶跨过的工厂（实测，game-rules 第 31 条）：熔炉、制造台（和储物箱）都是 3 层高，第 4~7 层的传送带能从它们头顶经过；
 * 物流站、卫星配电站更高，不能过；对撞机也更高（高多少不知道）。规划器的校验（plan/validate.js）只放行 OVERPASS_IDS，别的工厂按不能过；
 * 独立检查按每种建筑实测的最低高度放行（下面的 OVER_MIN_Z），上限都是 OVERPASS_ZMAX
 */
export const OVERPASS_Z = 4; // 带子至少在第几层才能从这些工厂头顶过（比工厂高出的层数，工厂都在地面）
export const OVERPASS_ZMAX = 7; // 只确认到第 7 层，再高的照旧当压着工厂报
export const OVERPASS_IDS = new Set([2302, 2315, 2319, 2303, 2304, 2305, 2318]);

// 传送带相邻两节水平走一格时高度最多变几层：0，不出一格斜坡（看起来是折的）。高架都在地面那一格原地竖直升到第 L 层再水平走，
// 落下时同样原地竖直落到地面，和游戏里手拉的官方垂直传送带一样（game-rules 第 6 条）。不用原地升降（noLift）时的坡见 RAMP_STEP
export const RAMP_MAX_DZ = 0;
/**
 * 半层（game-rules 第 38 条）：贴蓝图时 z 原样用（z 每 1 是一层 1.3333 m），手拉横穿别的带子时游戏自己抬半层（z 0.5）。
 * 规划器「不用原地升降」（route.js 的 noLift）的坡一格升降 RAMP_STEP 层：没解锁「超级磁场发生器」时一格最多约 0.586 层
 * （NO_TECH_MAX_DZ，游戏代码），半层在任何纬度都行。
 * 同一格里两节不同的带子上下至少隔半层（规划器自己的规矩，手拉跨线就是半层；同一张图里带子之间游戏不查碰撞）
 */
export const RAMP_STEP = 0.5;
/**
 * 解锁了「超级磁场发生器」时一格最多升降几层（陡坡，game-rules 第 6 条）。坡越缓越好看：每格半层 < 每格一层的陡坡 < 原地竖直升降
 * （不禁止，但最贵），后处理重走（plan/reroute.js）照这个顺序收代价，不用原地升降（noLift）时不出陡坡。
 * 两节相距 √(1.2566² + 1.3333²) = 1.83 m，不到游戏的 √5.3 m；没解锁时贴不上（独立检查的 noTech 照样报）
 */
export const STEEP_DZ = 1;
/** 游戏的几何（m）：赤道上一格、蓝图 z 每 1、相邻两节带子最远（√5.3，再远报「太远」）、东西向最窄的格（赤道的几分之几，85° 以内） */
export const CELL_M = 1.2566;
export const LEVEL_M = 4 / 3;
export const BELT_LINK_M = Math.sqrt(5.3);
export const NARROW_EW = 0.829;
/** 没解锁超级磁场时相邻两节连线和竖直方向夹角的余弦上限（BuildTool_BlueprintPaste，推断：来自代码）；对应一格最多升降多少层（按最窄的格） */
export const NO_TECH_SIN = 0.6;
export const NO_TECH_MAX_DZ = (NO_TECH_SIN / Math.sqrt(1 - NO_TECH_SIN ** 2)) * CELL_M * NARROW_EW / LEVEL_M;
/**
 * 带子从建筑头顶过的最低高度（层，比建筑高出的；实测，每种一高一低两组夹住，game-rules 第 38 条）。
 * 和游戏代码一致：带子拿节点往上 0.2 m、半径 0.23 m 的球查碰撞，能过的最低层 =（碰撞盒顶 + 0.03 m）÷ 1.3333。
 * 独立检查照这个放行（上限仍是 OVERPASS_ZMAX）。化工厂（量子化工厂一样）左边的塔在建筑自己坐标 x ≤ CHEM_TOWER.x 那几格
 */
export const OVER_MIN_Z = { 2302: 3, 2315: 3, 2319: 3, 2303: 3.6, 2304: 3.6, 2305: 3.6, 2318: 3.6, 2901: 3, 2902: 3, 2309: 3, 2317: 3 };
export const CHEM_TOWER = { x: -0.5, z: 5 };
/**
 * 带子从供电设施头顶过的最低高度（实测，game-rules 第 38 条）。卫星配电站的顶盘（5.49 格见方，离地 6~7 m）比底座宽：
 * 底下离中心 2 格那圈 4 能放、4.5 撞（顶盘在 4.18~5.27 层之间，推断：碰撞盒）
 */
export const POWER_OVER_Z = { 2201: 4.5, 2212: 5.5 };
export const SUBSTATION_DISK = { reach: 2, lo: 4.18, hi: 5.27 };
/** 带子从储物仓、储液罐头顶过的最低高度（层，一叠最上面那个之上）：小型仓实测 1.5 红、2 能放；大型仓、储液罐按碰撞盒推的 2.84、2.97 */
export const STORE_OVER_Z = { 2101: 2, 2102: 3, 2106: 3 };
/** 物流站口那节带子离站中心不能超过 4 m（游戏代码；实测 z 2 能接、2.5 太远） */
export const STATION_PORT_M = 4;
/** 分拣器连线和两头朝向的夹角上限（度，游戏代码）；建好时带子那头离带子节点超过 √5 m 会断开 */
export const SORTER_MAX_TILT = 24;
export const SORTER_REACH_M = Math.sqrt(5);
/**
 * 两根同向的分拣器从两边伸到带子上、接到同一行或交错过去时，两根中线在游戏里至少隔多远（赤道格，game-rules 第 62 条）：
 * 分拣器建造盒半宽 0.26 m，两根 0.52 m，加 2 cm 余量（模型有 1 cm 量级的误差，第 35 条 X5）= 0.54 m（推断）。
 * 中线在游戏里的位置不是蓝图写的列：贴图时分拣器整根跟着工厂的槽位平移（BlueprintUtils 吸槽位那段，第 38、62 条），
 * 所以按「工厂中心 × 格宽 + 槽位离中心的真实米数」算，格宽取东西向所有能碰到的（FACE_EW，竖排时那一维是南北向、1 倍，也在里面）。
 * 用户实测：12/09 跨线蓝图里错开 0.605（对撞机 −1.6 槽对制造台侧面槽，真实只差约 0.40 格）报撞；12/11 把这一对单独摘出来，赤道、40° 都能贴
 * （真实 0.48~0.50 m），12/09 那次撞的原因没查清，这条界先照旧偏严。研究站夹带 0.796、同一边并排 0.8、对撞机 −1.6 槽对制造台中间槽（写的 0.6，12/11）能用
 */
export const SORTER_FACE_GAP = 0.54 / 1.2566;
/**
 * 制造台、熔炉、化工厂（没有 slotPos 的三列工厂）侧面两个槽离中线多远（赤道格）：游戏导出的蓝图里制造台、位面熔炉、量子化工厂都是 0.795
 * （约 1.0 m，`test/fixtures/ref-volume.bp.txt`、`out/one-tower/ref/`），不是规划器写的 1 格；基础熔炉、化工厂和它们同一个模型，按同样算（推断）
 */
export const SIDE_SLOT = 0.795;
/**
 * 两根分拣器（左边那根、右边那根）中线的真实距离会不会小于 SORTER_FACE_GAP：c 是各自工厂中心的列（格），s 是槽位离工厂中心的真实偏移（赤道格），
 * 格宽在 FACE_EW 里任取。距离 = (cR − cL)·k + (sR − sL)，对 k 是一次的，看两头和中间有没有过零。
 * 只算真实距离（以前另外并上的「写的错开不到 0.75 格」，用户 12/11 实测写的错开 0.6 能贴，去掉了）
 */
export function faceTooClose(cL, sL, cR, sR) {
  const a = cR - cL;
  const b = sR - sL;
  const d0 = a * FACE_EW[0] + b;
  const d1 = a * FACE_EW[1] + b;
  if ((d0 < 0) !== (d1 < 0)) return true;
  return Math.min(Math.abs(d0), Math.abs(d1)) < SORTER_FACE_GAP;
}
/**
 * 分拣器在工厂那头贴图时吸到的槽位离中心多远（格，赤道）：制造台 0.8745（游戏写的蓝图里量的），熔炉没量过，
 * 按测试 D11 在赤道能贴（要不超过约 0.797）取和小型储物仓一样的 0.795（推断）。规划器写在工厂边上（1 格），独立检查算斜度时换成这个
 */
export const SLOT_DEPTH = { 2303: 0.8745, 2304: 0.8745, 2305: 0.8745, 2318: 0.8745, 2302: 0.795, 2315: 0.795, 2319: 0.795 };
/** 化工厂上边三个槽真正离中心多远（格，赤道；从游戏资源的 insertPoses 取的 2.1 m），规划器写 2 格 */
const CHEM_TOP_DEPTH = 1.671;
/** 分拣器写在离工厂中心 d 格（顺着分拣器量）的，贴图时吸到的槽位真正离中心几格 */
export const slotDepth = (id, d) => (SLOT_DEPTH[id] != null && Math.abs(d - 1) < 0.02 ? SLOT_DEPTH[id] : (id === 2309 || id === 2317) && Math.abs(d - 2) < 0.02 ? CHEM_TOP_DEPTH : d);
/** 带子那头不跟着横移时，工厂那头槽位比工厂底座低这么多米（跟着挪的，带子那头一起低，抵掉） */
const SLOT_DROP = 0.006;
/**
 * 分拣器连线和带子那头朝向的夹角（度；都按米：along 顺着分拣器、rise 两头高差、side 横里错开，带子那头跟着横移的写 null），超过 SORTER_MAX_TILT 游戏报「偏角太大」
 * （game-rules 第 38 条）。球面上隔 along 远，看过去多斜 along² ÷ 2R 那么高。工厂那头的夹角不用另算：游戏资源里槽位自己往下歪 0.5°～1.2°，
 * 和它离工厂中心那段弧度抵掉，量下来和带子那头差不到 0.1°。
 */
export const armSkew = (along, rise, side = null) => (along > 0.05 ? (Math.atan(Math.hypot(side ?? 0, rise + (side == null ? 0 : SLOT_DROP) + (along * along) / (2 * 200.2)) / along) * 180) / Math.PI : 90);
/**
 * 工厂那头贴图时吸到槽位上，带子那头跟不跟着横移，看「蓝图里带子写的朝向」：和分拣器大致垂直才跟。带子拐弯、到头的那一格朝向常和分拣器一顺，
 * 不跟，分拣器就横着歪过去。写在离中心 off 格的槽位（三列工厂侧面写 1 格，真实 SIDE_SLOT），格宽是赤道 ew 倍时横里错开几米
 */
export const slotSlip = (off, ew = 1) => Math.abs(Math.abs(off) * ew - (Math.abs(Math.abs(off) - 1) < 0.02 ? SIDE_SLOT : Math.abs(off))) * CELL_M;
/**
 * 两座星际物流站中心之间的最小直线距离（格）：29 m ÷ 1.2566 m/格 = 23.08 格（实测吻合，game-rules 第 10 条），斜着相对时拿不准，
 * 再加 1 格余量。只对南北向准：东西向的格数先按最窄的格宽折算再比（stationSpan，game-rules 第 41 条）。
 */
export const STATION_GAP = 24.08;
/**
 * 两座物流站（game-rules 第 41 条）：游戏量两座站底座中心（离地 0.2 m）的三维直线距离，有星际站的一对要 ≥ 29 m，
 * 两座行星内物流站 ≥ 15 m（游戏代码）。东西向格子随纬度变窄，所以东西向的格数先乘最窄的格宽：规划器统一按 STATION_EW_RATIO
 * （高于 15 行的蓝图最远贴到 64.8° 那条纬度带，格宽 0.8516；接站的图都比这高），独立检查按蓝图自己的行数算能贴到的最坏纬度（stationWorstM）
 */
export const STATION_M = 29;
export const STATION_PLS_M = 15;
export const STATION_GAP_PLS = 12.94; // 两座行星内物流站（2103）：15 m ÷ 1.2566 + 1 格余量，同 STATION_GAP 的算法
/**
 * 纬度带（game-rules 第 26、41 条，PlatformSystem.segmentTable 算出来的，半径 200 的星球）：起止格行（一行 0.36°，赤道带连南半球）、东西向一圈几格。
 * 一张蓝图要整张落在同一条带里（不然游戏报「非法跨越回归线」），所以高 H 行的蓝图只贴得进行数 ≥ H 的带；
 * 带里越往北东西向格子越窄，最北一行最窄（格宽 = cos 纬度 × 1000 ÷ 格数，赤道的几分之几）
 */
export const LAT_BANDS = [
  { lo: -80, hi: 80, cells: 1000 }, // 南北纬 28.8° 以内，161 行，最窄 0.876
  { lo: 81, hi: 130, cells: 800 }, // 到 46.8°，50 行，0.856
  { lo: 131, hi: 155, cells: 600 }, // 到 55.8°，25 行，0.937
  { lo: 156, hi: 180, cells: 500 }, // 到 64.8°，25 行，0.852
  { lo: 181, hi: 195, cells: 400 }, // 到 70.2°，15 行，0.847
  { lo: 196, hi: 210, cells: 300 }, // 到 75.6°，15 行，0.829
  { lo: 211, hi: 220, cells: 200 }, // 到 79.2°，10 行，0.937
  { lo: 221, hi: 230, cells: 160 }, // 到 82.8°，10 行，0.783
];
const ROW_RAD = (2 * Math.PI) / 1000;
const bandRatio = (b) => (Math.cos(b.hi * ROW_RAD) * 1000) / b.cells;
/** 高 rows 行的蓝图能贴到的最窄东西向格宽（赤道的几分之几） */
export function narrowestEW(rows) {
  let r = 1;
  for (const b of LAT_BANDS) if (b.hi - b.lo + 1 >= rows) r = Math.min(r, bandRatio(b));
  return r;
}
export const STATION_EW_RATIO = narrowestEW(16);
/**
 * 纬度区（网页左栏「建设纬度」，用户 2026/12/05 定：赤道 / 中纬 / 高纬 / 极地）：每区是 LAT_BANDS 里的几条带。
 * 选了哪区，蓝图就按那区最窄的格（带的北沿，ew）排东西向间距，单张的图高不超过那区最矮那条带的行数（rows）、宽不超过一圈的格数（cells），
 * 整张落在带里、不跨分割线。赤道让开带边上 edge 行（用户 12/05：「赤道最边缘的 15 格……设为禁区」，南北纬 23.4° 以内，
 * 最窄 0.918；那一条留给赤道 + 中纬的跨线蓝图）。
 * 极地只算到 75.6°（两条 15 行的带）：再往北的带只有 10 行、5 行，放不下产线。82.8° 往北还有 4 条 5 行的带（100、80、40、20 格），LAT_BANDS 不列
 */
export const LAT_ZONES = { equator: { name: '赤道', bands: [0], edge: 15 }, mid: { name: '中纬', bands: [1] }, high: { name: '高纬', bands: [2, 3] }, polar: { name: '极地', bands: [4, 5] } };
export const LAT_ZONE_KEYS = Object.keys(LAT_ZONES);
/**
 * 纬度区 key（equator / mid / high / polar）→ { key, name, bands（能用的那几条带，赤道让开了边上的行）, rows 单张最高几行, cells 单张最宽几格（一圈的格数）,
 * ew 最窄格宽, from / to 纬度（°） }
 */
export function latZone(key) {
  if (key && typeof key === 'object') return key; // 已经是 latZone() / freeZone() 的结果
  const z = LAT_ZONES[key];
  if (!z) throw new Error(`不认识的纬度区 ${key}（有：${LAT_ZONE_KEYS.join(' ')}）`);
  const bands = z.bands.map((i) => (z.edge ? { ...LAT_BANDS[i], lo: LAT_BANDS[i].lo + z.edge, hi: LAT_BANDS[i].hi - z.edge } : LAT_BANDS[i]));
  return {
    key,
    name: z.name,
    bands,
    rows: Math.min(...bands.map((b) => b.hi - b.lo + 1)),
    cells: Math.min(...bands.map((b) => b.cells)),
    ew: Math.min(...bands.map(bandRatio)),
    from: +(Math.max(0, bands[0].lo - 1) * 0.36).toFixed(1),
    to: +(bands.at(-1).hi * 0.36).toFixed(1),
  };
}
/**
 * 网页左栏「建设纬度」的两档（用户 2026/12/05 晚：「把建设纬度改为赤道和高纬度吧,跟以前一样,我感觉分成 4 项没意义」，图高「不封顶，同 3.5.2」）：
 * 赤道照 equator 那区、高纬度照 high 那区最窄的格（0.918、0.852）留东西向间距，工厂几何、检查照旧认 key。高纬度到 64.8° 为止、不含极地，
 * 同以前的「兼容」（赤道带以外、极地以内那片）：按极地 0.829 排，直接生成的站和带子、一塔一物几份并排时会撞。
 * 图高、图宽不封顶（rows、cells 是 Infinity，不分份）：比纬度带高的单区蓝图贴的时候跨不过分割线，同 3.5.2。
 * 四区的 latZone（封顶、分份）留给命令行和测试
 */
export const FREE_ZONES = { equator: { name: '赤道', from: 0, to: 23.4 }, high: { name: '高纬度', from: 0, to: 64.8 } };
export function freeZone(key) {
  if (key && typeof key === 'object') return key;
  if (!FREE_ZONES[key]) throw new Error(`「建设纬度」只有 ${Object.keys(FREE_ZONES).join(' ')}，没有 ${key}`);
  return { ...latZone(key), ...FREE_ZONES[key], rows: Infinity, cells: Infinity, free: true };
}
/**
 * 跨线蓝图（连着选相邻的两档，用户 12/05：「相邻几档=跨线蓝图」）跨的那条分割线和两边的带：南边那档最北的一条带、北边那档最南的一条带，
 * 整条用（赤道那条 161 行全用，用户 12/05：赤道 + 中纬时用上带边上那 15 行）。每条带同 latZone 的形状 { key, name, bands, rows, cells, ew, from, to }，
 * ew 是那条带最窄处（靠北的边）的格宽。返回 { line 分割线纬度（°）, south, north, southKey, northKey }；不是相邻的两档返回 null
 */
export function crossBands(keys) {
  const ks = [...new Set(keys)].sort((a, b) => LAT_ZONE_KEYS.indexOf(a) - LAT_ZONE_KEYS.indexOf(b));
  if (ks.length !== 2 || LAT_ZONE_KEYS.indexOf(ks[1]) - LAT_ZONE_KEYS.indexOf(ks[0]) !== 1) return null;
  const [s, n] = [Math.max(...LAT_ZONES[ks[0]].bands), Math.min(...LAT_ZONES[ks[1]].bands)];
  const band = (i, zone) => {
    const b = LAT_BANDS[i];
    return { key: `band${i}`, name: `${LAT_ZONES[zone].name}那条带（一圈 ${b.cells} 格）`, bands: [b], rows: b.hi - b.lo + 1, cells: b.cells, ew: bandRatio(b), from: +(Math.max(0, b.lo - 1) * 0.36).toFixed(1), to: +(b.hi * 0.36).toFixed(1) };
  };
  return { line: +(LAT_BANDS[s].hi * 0.36).toFixed(1), south: band(s, ks[0]), north: band(n, ks[1]), southKey: ks[0], northKey: ks[1] };
}
/**
 * 跨 46.8° 线的图里线南（'south'）、线北（'north'）那一块所在的带，同 crossBands 的，多一个 exact：线南的块顶边挨着线、线北的底边挨着线，
 * 每一行在哪个纬度是定的，独立检查按各行真实的位置查碰撞（emit/check.js），不按整条带最窄的格
 */
export const lineZone = (side) => ({ ...crossBands(['mid', 'high'])[side], exact: side });
/** 一条带里东西向最宽的格（赤道的几倍）：南沿（第 lo − 1 行的北沿）那里，跨赤道的那条最宽的是赤道，1 */
const bandWidest = (b) => (b.lo <= 0 && b.hi >= 0 ? 1 : (Math.cos((b.lo - 1) * ROW_RAD) * 1000) / b.cells);
/**
 * 分拣器对着伸时比距离用的东西向格宽范围（赤道的几倍，faceTooClose）：所有纬度带里最窄的（82.8° 那条北沿 0.783）到高于 10 行的带里最宽的
 * （46.8° 那条南沿 1.141）。75.6° 往北那两条 10 行的带南沿更宽（1.243、1.171），产线图都比它高、网页最远排到 64.8°，不算
 */
export const FACE_EW = [Math.min(...LAT_BANDS.map(bandRatio)), Math.max(...LAT_BANDS.filter((b) => b.hi - b.lo + 1 > 10).map(bandWidest))];
/**
 * 高 rows 行的蓝图贴在 zone 里能碰到的最宽的东西向格（赤道的几倍，不小于 1；供电按它算东西向的覆盖、连接，plan/power.js）。
 * 每条带的格数不变、越往南 cos 越大，所以第 1 条带往北每条带的南沿都比赤道宽（最多 1.14 倍，game-rules 第 9 条）。
 * zone：latZone / crossBands 的带（看它的 bands）、freeZone 的两档（看 from~to 里的每条整带），或 latZone 的 key。
 * 只看行数够 rows 的带（单区蓝图要整张落在一条带里），一条都不够时看全部
 */
export function widestEW(zone, rows) {
  const z = typeof zone === 'object' ? zone : latZone(zone);
  const cand = z.free ? LAT_BANDS.filter((b) => b.lo <= Math.round(z.to / 0.36) && b.hi > Math.round(z.from / 0.36)) : z.bands;
  const fit = cand.filter((b) => b.hi - b.lo + 1 >= rows);
  let r = 1;
  for (const b of fit.length ? fit : cand) r = Math.max(r, bandWidest(b));
  return r;
}
/**
 * 游戏的建造盒（out/colliders，模型的 buildColliders 前 5 个、不含总框；game-rules 第 35 条）：朝北（yaw 0）时相对建筑位置，
 * x 东、y 北（格，赤道上一格 1.2566 m）、z 高（m，从建筑底座算起；蓝图 z 每 1 是 LEVEL_M）。贴蓝图时每个建造盒和别的建筑的建造盒做精确的有向盒相交，
 * 没有余量；传送带按带子位置往上 0.2 m、半径 0.23 m 的球查（BELT_BALL）；分拣器只和分拣器互撞（这里不列）。
 * 纬度检查（emit/latitude.js）拿它按纬度区最窄的格把东西向压窄了查
 */
// 同一模型组共用盒数组。每行的 ID 按登记顺序展开，不能按数字键排序。出处见 data/BuildingBoxes.md。
export const GAME_BOXES = new Map();
for (const [ids, coords] of buildings.GAME_BOXES) {
  const boxes = coords.map(([x0, x1, y0, y1, z0, z1]) => ({ x0, x1, y0, y1, z0, z1 }));
  for (const id of ids) GAME_BOXES.set(id, boxes);
}
/** 传送带的碰撞球：带子位置往上 lift m、半径 r m（游戏代码，game-rules 第 35、38 条） */
export const BELT_BALL = { lift: 0.2, r: 0.23 };
/** 两座站中心偏 (dx, dy) 格（dx 东西）按最窄格宽折算后的格数，和 STATION_GAP 比（规划器、拼接用） */
export const stationSpan = (dx, dy, ew = STATION_EW_RATIO) => Math.hypot(dx * ew, dy);
/**
 * 两座站中心偏 (dx, dy) 格（dx 东西），贴在高 rows 行的蓝图能到的最坏纬度时的三维直线距离（m）和那条带的北沿纬度（°）：
 * 每条够高的带都把北边那座放在带的最北一行（东西向最窄），底座离地 0.2 m（独立检查用）；bands 给了就只看这几条带（纬度区，latZone）
 */
export function stationWorstM(dx, dy, rows, bands = LAT_BANDS) {
  const R = 200.2;
  const dir = (lon, lat) => [Math.cos(lat) * Math.sin(lon), Math.sin(lat), -Math.cos(lat) * Math.cos(lon)];
  let best = { m: Infinity, deg: 0 };
  for (const b of bands) {
    if (b.hi - b.lo + 1 < Math.max(rows, Math.abs(dy) + 1)) continue;
    const p = dir(0, b.hi * ROW_RAD);
    const q = dir((Math.abs(dx) * 2 * Math.PI) / b.cells, (b.hi - Math.abs(dy)) * ROW_RAD);
    const m = R * Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
    if (m < best.m) best = { m, deg: +(b.hi * 0.36).toFixed(1) };
  }
  return best;
}
/**
 * 物流站身（7×7）外面还有 1 格碰撞圈（实测，game-rules 第 17、19 条），按 9×9 的方形算、不抠角（斜对着的能不能放和纬度有关）。
 * 这一圈只挡卫星配电站，电力感应塔、制造台、熔炉、叠层研究站、带子都能贴着站身，所以规划和检查都只让卫星配电站不进这一圈。
 * 这里是站中心到这一圈外沿的格数（站身是 3）。
 */
export const STATION_CLEAR = 4;
/**
 * 东西向（蓝图 x）再让一截：卫星配电站的格子也不进站心左右第 STATION_EW.x 列、上下 STATION_EW.y 行以内，即配电站中心要东西隔 7 格以上
 * 或南北隔 6 格以上。离赤道远了东西向格子变窄，正好隔 6 格的在 16° 以外就压上了；实测（回归线下）(6, 5) 能放，
 * 所以禁区只到南北错开 4 行（game-rules 第 39 条）
 */
export const STATION_EW = { x: 5, y: 3 };
/**
 * 按纬度区排时（ew 东西向最窄的格宽）卫星配电站的格子离物流站中心东西向多少列以内不行：站的建造盒（东西 3.18 格）加配电站顶盘（2.75 格），
 * 按最窄的格折算；赤道上就是 STATION_EW.x（中心要隔 7），极地要隔 8
 */
export const stationEwX = (ew = 1) => Math.max(STATION_EW.x, Math.ceil((3.183 + 2.746) / ew - 1e-9) - 2);
/** 两座物流站按哪个东西向格宽折算（stationSpan）：照旧 STATION_EW_RATIO，按纬度区排、那区比它还窄时（极地）按那区的 */
export const stationEwRatio = (ew) => (ew && ew < STATION_EW_RATIO ? ew : STATION_EW_RATIO);
/**
 * 判物流站和工厂碰撞时站身的半宽（格）。站身占 7×7，但制造台本体紧贴站身（中心隔 5）实测能放，
 * 而制造台碰撞体确实大于 3 格（两台隔 3 撞，按 3.2 算），按 3.5 + 1.6 > 5 会误报，所以站这边取 3.4。
 */
export const STATION_HALF = buildings.STATION_HALF;
/**
 * 卫星配电站占 3×3，紧挨着制造台、熔炉放（中心隔 3，本体之间不留缝）实测可以（game-rules 第 17、19 条）。
 * 供电设施之间另有最小间距（实测，game-rules 第 19~21 条）：两座配电站中心隔 3~5 撞、隔 6 能放（东西向见 SUBSTATION_EW），
 * 配电站和塔、塔之间见 powerGap
 */
export const SUBSTATION_GAP = 6;
/**
 * 两座卫星配电站（game-rules 第 41 条）：顶盘 5.49 格见方、离地 6~7 m，比底座宽，两座的顶盘碰上就撞（游戏只按碰撞体判，
 * 3.5 m 的供电设施间距这么远用不上）。斜着 (4,5)、(5,4)、(5,5) 直线够 6 格也碰（实测 (4,−5) 撞），东西隔 6 在纬度带靠北那头会碰
 * （碰撞体推算），所以按最坏纬度要东西隔 SUBSTATION_EW 或南北隔 SUBSTATION_GAP（10 行以内的蓝图贴到 79.6°~82.8° 那条带时
 * 东西隔 7、南北错开 1 行以内的也碰，不管）
 */
export const SUBSTATION_EW = 7;
/** 两座供电设施中心的最小直线距离（格）：配电站和塔 2√2、塔之间 2√2（2.24 不行、2.83 能放）；两座配电站不按直线距离，见 powerApart */
export function powerGap(a, b) {
  if (a === 2212 && b === 2212) return SUBSTATION_GAP;
  return Math.SQRT2 * 2;
}
/**
 * 两根电线杆中心之间至少 3.5 m（game-rules 第 41 条：游戏代码 `BuildTool_BlueprintPaste`，2026/12/11 用户实测证实：
 * 两座电力感应塔斜着 (2,2) 在 14°~28° 贴不上、东西隔 3 在 21°~28° 贴不上，一处不够整张贴不下）。
 * 电线杆是所有接电网的东西（塔、配电站、无线输电塔、各种发电建筑、太阳能板、射线接收站、能量枢纽），只有贴蓄电器本身时游戏不查
 */
export const POLE_M = 3.5;
/**
 * 判的时候多留的余量（m）：按 3.5 m 算，东西隔 3 要到 22.0° 才不够，实测 21° 已经贴不上（斜 (2,2) 算出 14.4°、实测 14°），
 * 早了将近 1°（原因没查清，推断是纬度读数或格点位置差半行）。多留 2 cm 两条都对上，赤道上斜 (2,2) 还有 3.55 m 照样能放
 */
export const POLE_PAD = 0.02;
/** 东西隔 dx、南北隔 dy 格（kx、ky 是两维各自一格是赤道一格的几倍，东西向那维随纬度变窄）够不够 POLE_M（加 POLE_PAD） */
export const poleApart = (dx, dy, kx = 1, ky = 1) => Math.hypot(dx * kx, dy * ky) * CELL_M >= POLE_M + POLE_PAD - 1e-9;
/**
 * 两根电线杆偏 (dx, dy) 格（dx 东西）时，高 rows 行的单区蓝图从赤道往北第一次不够 POLE_M 的纬度（°）：逐条够高的纬度带、带里逐行看
 * （格宽 cos 纬度 × 1000 ÷ 那条带一圈的格数），都够返回 null。用户 12/11 实测 (2,2) 14° 起、东西隔 3 21° 起贴不上（加了 POLE_PAD 这里算出更早一点）
 */
export function poleFailDeg(dx, dy, rows, bands = LAT_BANDS) {
  for (const b of bands) {
    if (b.hi - b.lo + 1 < Math.max(rows, Math.abs(dy) + 1)) continue;
    for (let r = Math.max(0, b.lo); r <= b.hi; r++) if (!poleApart(dx, dy, (Math.cos(r * ROW_RAD) * 1000) / b.cells)) return +(r * 0.36).toFixed(1);
  }
  return null;
}
/**
 * 两座供电设施中心偏 (dx, dy) 格能不能这样放（规划器、拼接用）：两座配电站要南北隔 6 或东西隔 7；别的按直线距离 powerGap，
 * 再按 k = [kx, ky]（poleApart，东西向那维填要贴的纬度区最窄的格）够 3.5 m。不给 k 按赤道，和只按 powerGap 一样
 * （赤道上 3.5 m 是 2.79 格，2√2 和它之间没有整格的距离）
 */
export function powerApart(a, b, dx, dy, k = null) {
  if (a === 2212 && b === 2212) return Math.abs(dy) >= SUBSTATION_GAP || Math.abs(dx) >= SUBSTATION_EW;
  return dx * dx + dy * dy >= powerGap(a, b) ** 2 - 1e-9 && (!k || poleApart(dx, dy, k[0], k[1]));
}
/** 供电设施中心在 (x, y) 时占的格子：电力感应塔 1 格，卫星配电站 3×3 */
export function powerCells(itemId, x, y) {
  if (itemId !== 2212) return [[x, y]];
  const out = [];
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) out.push([x + dx, y + dy]);
  return out;
}
/**
 * 供电设施能不能紧贴工厂本体放（不隔那 1 格缝；实测，game-rules 第 19~21 条）：电力感应塔所有工厂都可以贴；
 * 卫星配电站紧挨制造台、熔炉（中心隔 3）可以，对化工厂、研究站、对撞机见 substationPad。
 */
export function powerHugs(powerItemId, g) {
  if (powerItemId === 2212) return g.kind === 'smelter' || g.kind === 'assembler' || (g.kind === 'lab' && (g.levels ?? 1) <= 1);
  return true;
}
/**
 * 卫星配电站离各种工厂要留多远（实测：体积测试第六张、验证合集 S 组、体积测试第九张，game-rules 第 25、28、32 条）。
 * 返回两样：pad 规划器在工厂本体外多算占用的格数 { left, right, below, above }（上下的那几行只占本体那几列），
 * margin 独立检查里配电站 3×3 和工厂碰撞体之间至少要隔的距离 { left, right, below, above }（按工厂自己的朝向，紧贴能放的为 0）。
 * 熔炉、制造台、单层研究站可以贴（pad 都是 0，margin 为 null）。
 */
export function substationPad(g) {
  const r = substationPad0(g);
  const z = zonePowerPad(2212, g);
  if (!z || !['left', 'right', 'below', 'above'].some((k) => z[k] > r.pad[k])) return r;
  return { ...r, pad: Object.fromEntries(['left', 'right', 'below', 'above'].map((k) => [k, Math.max(r.pad[k], z[k] ?? 0)])) };
}
function substationPad0(g) {
  // 化工厂左边、下沿紧贴撞，别的方向能贴；叠层研究站右边、上面紧贴和斜角都撞（单层能贴），四周都留；
  // 对撞机右边、上面隔 1 格能放，左边、下面隔 1 格还撞（按隔 2 留，隔 2 没量，推断）
  if (g.kind === 'chemical') return { pad: { left: 1, right: 0, below: 1, above: 0 }, margin: { left: 0.5, right: 0, below: 0.5, above: 0 } };
  if (g.kind === 'lab' && (g.levels ?? 1) > 1) return { pad: { left: 1, right: 1, below: 1, above: 1 }, margin: { left: 1, right: 1, below: 1, above: 1 } };
  if (g.kind === 'collider') return { pad: { left: 2, right: 1, below: 2, above: 1 }, margin: { left: 1.5, right: 0.5, below: 1.5, above: 0.5 } };
  // 原油精炼厂左右、北边隔 1 格还撞、隔 2 格能放，南边（有口那头）紧贴撞、隔 1 行能放，四个角跟着留
  if (g.kind === 'refinery') return { pad: { left: 2, right: 2, below: 1, above: 2 }, margin: { left: 1.5, right: 1.5, below: 1, above: 1.5 } };
  if (g.kind === 'smelter' || g.kind === 'assembler' || g.kind === 'lab') return { pad: { left: 0, right: 0, below: 0, above: 0 }, margin: null };
  return { pad: { left: 1, right: 1, below: 0, above: 0 }, margin: null };
}
/**
 * 按纬度区排时（组带 latEw，graph.js）供电设施（2201 电力感应塔、2212 卫星配电站）离这组工厂东西向还要在本体外多让几格：{ left, right }。
 * 照游戏的建造盒（GAME_BOXES，高度有交叠的才算：配电站的顶盘 6~7 m 只碰叠层研究站、化工厂左边的塔、精炼厂、对撞机这种高的，
 * 叠层研究站按叠的层数算高）在那区最窄的格上不碰；只管本体那几行，上下照 substationPad。不按纬度区排时返回 null
 */
export function zonePowerPad(power, g) {
  const fb = g.latEw && GAME_BOXES.get(g.factoryId);
  const pb = GAME_BOXES.get(power);
  if (!fb || !pb) return null;
  const lift = g.kind === 'lab' ? LEVEL_M * (g.levelZ || 3) * ((g.levels ?? 1) - 1) : 0;
  let east = 0;
  let west = 0;
  let north = 0;
  let south = 0;
  for (const b of fb)
    for (const f of pb) {
      if (!(b.z0 < f.z1 && f.z0 < b.z1 + lift)) continue;
      east = Math.max(east, (b.x1 - f.x0) / g.latEw);
      west = Math.max(west, (f.x1 - b.x0) / g.latEw);
      north = Math.max(north, b.y1 - f.y0);
      south = Math.max(south, f.y1 - b.y0);
    }
  const hw = ((g.bodyWidth ?? 3) - 1) / 2;
  const near = power === 2212 ? 1 : 0; // 设施中心离它占的最近那格几格（配电站 3×3）
  const pad = (k) => Math.max(0, Math.ceil(k - 1e-9) - 1 - near - hw);
  // 南北向不随纬度变，但东西向让多了以后斜角上会碰：配电站在本体外几行的斜角（比如对撞机西北角，顶盘南北还压进 0.06 格）也要让开。
  // 上下多让的行只占本体那几列加左右让的列（power.js 的 mark），所以照南北够不着的行数补
  const rows = (k, body) => Math.max(0, Math.ceil(k - 1e-9) - 1 - near - body);
  return power === 2212 ? { left: pad(west), right: pad(east), below: rows(south, g.bodyBelow ?? 1), above: rows(north, g.bodyAbove ?? 1) } : { left: pad(west), right: pad(east) };
}
/**
 * 卫星配电站顶盘（5.49 格见方、离地 6~7 m）那一截高度的带子离配电站中心要多远：{ x 东西向这么多格以内不行, y 南北 }。
 * 赤道上两个方向都是 SUBSTATION_DISK.reach；ew 是东西向最窄的格宽（按纬度区排时），顶盘半宽 2.746 加带子碰撞球 0.23 m
 */
export function diskReach(ew = 1) {
  return { x: Math.max(SUBSTATION_DISK.reach, Math.ceil((2.746 + BELT_BALL.r / CELL_M) / ew - 1e-9) - 1), y: SUBSTATION_DISK.reach };
}
/**
 * 分拣器在工厂一端的落点（相对工厂中心）。off = 分拣器所在列（接的那格带子的 x）− 工厂中心。
 * 有 slotPos 的工厂（研究站、对撞机）用槽位的精确位置，分拣器整根对齐到这个 x；其他工厂落在本列，y 为 ±edge。
 */
export function slotPoint(g, side, off) {
  const slot = g.slots?.[side]?.[off];
  const exact = slot == null ? null : g.slotPos?.[slot];
  if (exact) return { slot, dx: exact[0], dy: exact[1] };
  return { slot, dx: off, dy: side === 'bottom' ? -g.edgeBelow + (g.edgeShiftBelow ?? 0) : g.edgeAbove };
}
/**
 * 副产物（比如石墨烯高效配方多出来的氢）在生产图里单独走一条带、单独送出，和产线自己要用的同种物品分开。
 * 生产图里它的物品编号是「真实编号 + BYPRODUCT」，出蓝图、物流站存储时用 realItem 换回真实编号。
 */
export const BYPRODUCT = 100000;
/**
 * 同一种副产物有几组工厂在出时（plan/graph.js 的 byKey），第 k 组（k ≥ 1）在生产图里的编号是
 * 「BYPRODUCT + 真实编号 + STORE_COPY × k」，各走各的带；baseItem 换回原来的编号（页面画图、喷不喷按它）
 */
export const STORE_COPY = 1000000;
export const realItem = (id) => id % BYPRODUCT;
export const baseItem = (id) => (id >= STORE_COPY ? id % STORE_COPY : id);

// 储物仓、储液罐、物流配送器（实测，game-rules 第 30 条；参考图 test/fixtures/ref-box.bp.txt）。
// 分拣器口（建筑自己坐标，朝北，编号照制造台）：大型仓长边各三个、短边各一个；小型仓每边三个，南边 6、8 号和东、西两边的角口
// （5、9、11 号）是照北边对称推断的（独立检查用到时提醒）。储液罐不用分拣器，带子直接接四边的口（北 0、东 1、南 2、西 3）。
// 碰撞体（STORE_BODY）：小型仓 2.4×2.4（实测大于 2、不超过 2.8）；大型仓按同样的比例 4.4×2.4（隔 5、隔 3 没测）；
// 储液罐两个隔 3 还撞，按 3.5×3.5（隔 4 没测）。分拣器可以伸进仓的碰撞体（口就在里面）。
// 叠一层的高度（lift）、配送器比一叠最上面那个仓高多少（DISTRIBUTOR_LIFT）是实测
export const BOX_SLOT = {
  2101: { 0: [-0.797, 0.795], 1: [0, 0.795], 2: [0.797, 0.795], 3: [0.797, 0.795], 4: [0.824, 0], 5: [0.797, -0.795], 6: [0.797, -0.795], 7: [0, -0.795], 8: [-0.797, -0.795], 9: [-0.797, -0.795], 10: [-0.823, 0], 11: [-0.797, 0.795] },
  2102: { 0: [-1, 0.874], 1: [0, 0.874], 2: [1, 0.874], 4: [1.894, 0], 6: [1, -0.874], 7: [0, -0.874], 8: [-1, -0.874], 10: [-1.894, 0] },
};
export const TANK_PORT = { 0: [0, 1.11], 1: [1.15, 0], 2: [0, -1.11], 3: [-1.15, 0] };
/**
 * data/Buildings.json 里没有的建筑的模型号（从用户蓝图里读的：test/fixtures、out/one-tower/ref 共 115 张，2026/12/05）。
 * 蓝图里模型号写 0 或写错，游戏贴图生成预览时崩（BlueprintUtils.InitBuildPreviewByBPData 报 NullReferenceException，用户 12/05 实测）。
 * 四向分流器有三种样子（38、39、40），别的都是一种；出蓝图用第一个，独立检查认这几个
 */
export const EXTRA_MODELS = buildings.EXTRA_MODELS;
export const STORE_BODY = buildings.STORE_BODY;
export const DISTRIBUTOR_LIFT = { 2101: 1.875, 2102: 2.981 };
/** 液体（同一份物品表的 IsFluid） */
export const FLUIDS = new Set([1000, 1007, 1114, 1116, 1120, 1121]); // 水、原油、精炼油、硫酸、氢、重氢
/** 精炼厂只排等离子精炼：X 射线裂解、重整精炼的原料里有自己的产物，排不了 */
const REFINERY_RECIPES = new Set([16]);
const kindOk = (f, recipeId) => !!FACTORY_GEOMETRY[FACTORY_KIND[f]]?.supported && (FACTORY_KIND[f] !== 'refinery' || REFINERY_RECIPES.has(recipeId));
const isSupported = (r) => r.factories.some((f) => kindOk(f, r.id));
/** 这道配方在这种工厂里能不能排（精炼厂只认等离子精炼） */
export const plannable = (recipeId, factoryId) => kindOk(factoryId, recipeId);
/**
 * 计算器默认用哪个配方做这种物品：编号最小的单产物配方（不管工厂排不排得了）；
 * 没有单产物配方时，才用「这种物品是第一个产物、工厂排得了、原料里没有它自己」的带副产物配方（比如反物质只能用质能储存，同时出氢）。
 * 都没有就是原料（从边缘或物流站进）。单产物配方原料里有它自己的不用（只有精炼油的重整精炼：从头做不出来、精炼厂也排不了），
 * 改用可选配方的第一个（精炼油用等离子精炼，副产氢单独送出）
 */
export function defaultRecipe(itemId) {
  const all = recipesProducing(itemId).filter((r) => r.type !== -1 && r.outputs[0].id === itemId).sort((a, b) => a.id - b.id);
  const self = (r) => r.inputs.some((x) => x.id === itemId);
  const one = all.find((r) => r.outputs.length === 1);
  if (one && self(one)) return recipeChoices(itemId)[0] ?? null;
  return one ?? all.find((r) => isSupported(r) && !self(r)) ?? null;
}
/**
 * 一种物品可选的配方：类型不是「无中生有」、这种物品是第一个产物、工厂能排、原料里没有它自己。
 * 化工厂、精炼厂带副产物的配方里这种物品排在后面的也算（比如氢有两种做法，精炼厂的等离子精炼、可燃冰的石墨烯（高效）；
 * 选了它，另一个产物当副产物单独送出）。第一个是默认配方（编号最小的单产物配方），其余是「新配方」（高效、原始等）。
 */
const coProduct = (r, itemId) => r.outputs[0].id === itemId || r.factories.some((f) => FACTORY_KIND[f] === 'chemical' || FACTORY_KIND[f] === 'refinery');
export function recipeChoices(itemId) {
  const all = recipesProducing(itemId)
    .filter((r) => r.type !== -1 && coProduct(r, itemId) && !r.inputs.some((x) => x.id === itemId) && isSupported(r))
    .sort((a, b) => a.id - b.id);
  const def = all.find((r) => r.outputs.length === 1) ?? all[0] ?? null; // 没有单产物配方时（反物质），带副产物的就是默认
  return def ? [def, ...all.filter((r) => r !== def)] : [];
}
export const BELT_IDS = tiers.BELT_IDS;
/** 单层（不堆叠）传送带运力，个/秒 */
export const BELT_SPEED = tiers.BELT_SPEED;

/**
 * 建筑碰撞框（朝北、yaw 0 时）：宽、高、中心相对建筑位置的偏移。工厂取 factory() 的 collider，物流站 7×7，储物仓、储液罐取 STORE_BODY，
 * 卫星配电站 3×3；火力发电厂是验证合集 R 组实测的 6.5 × 3.5（朝东量的，game-rules 第 27、28 条；框往上挪半格是推断）。
 * 其余建筑的依据见 data/BuildingBoxes.md。
 */
export const BUILDING_BODY = new Map([
  ...buildings.BUILDING_BODY.factories.map((id) => {
    const f = factory(id);
    return [id, { w: f.collider[0], h: f.collider[1], sx: f.colliderShift?.[0] ?? 0, sy: f.colliderShift?.[1] ?? 0 }];
  }),
  ...buildings.BUILDING_BODY.stations.map((id) => [id, { w: 2 * STATION_HALF, h: 2 * STATION_HALF, sx: 0, sy: 0 }]),
  ...Object.entries(STORE_BODY).map(([id, b]) => [Number(id), { w: b.w, h: b.h, sx: 0, sy: 0 }]),
  ...buildings.BUILDING_BODY.fixed,
]);
/** 建筑 id 摆在 (x, y)、朝向 yaw 时碰撞框盖住中心的格子，逐个交给 put(gx, gy)；不认识的建筑不算 */
export function bodyCells(id, x, y, yaw, put) {
  const b = BUILDING_BODY.get(id);
  if (!b) return;
  const t = ((Math.round(yaw ?? 0) % 360) + 360) % 360;
  // yaw 0 北、90 东（顺时针）：建筑自己坐标里的 (dx, dy) 转 90° 后是 (dy, −dx)，宽高对调
  const [sx, sy] = t === 90 ? [b.sy, -b.sx] : t === 180 ? [-b.sx, -b.sy] : t === 270 ? [-b.sy, b.sx] : [b.sx, b.sy];
  const [w, h] = t % 180 ? [b.h, b.w] : [b.w, b.h];
  const cx = x + sx;
  const cy = y + sy;
  const E = 1e-3; // 蓝图里的坐标是单精度浮点
  for (let gx = Math.ceil(cx - w / 2 - E); gx <= Math.floor(cx + w / 2 + E); gx++) for (let gy = Math.ceil(cy - h / 2 - E); gy <= Math.floor(cy + h / 2 + E); gy++) put(gx, gy);
}
