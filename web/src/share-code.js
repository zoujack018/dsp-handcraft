// 量产计算器的分享短码：地址 ?s=<短码>（蓝图和配置都不存服务器，方案就写在地址里）。写法见 handoff.js 开头「分享短码」那段。
// 纯函数、不碰页面：calc-ext.js 打包进计算器旁边的 calc-ext.js，挂在 window.dsphcShareCode 上给 calc.js 用；测试直接引。
// 分享链接是长期契约：发出去的每一版短码永远读得出来、意思不变。每版的写法和表一旦上线就冻结，要改就加一版新的。

/** 各版的表，按版本冻结：以后页面默认值、游戏数据变了，老链接照它读，意思不变。新版本加一张新表，老表不改 */
export const SHARE_TABLES = {
  1: {
    // 设备：四类各一位数字，是在这张表里的第几个（游戏建筑 ID），第 0 个是默认
    machines: [
      ['smelter', [2302, 2315, 2319]], // 电弧熔炉、位面熔炉、负熵熔炉
      ['assembler', [2303, 2304, 2305, 2318]], // 制作台 Mk.Ⅰ、Mk.Ⅱ、Mk.Ⅲ、重组式制造台
      ['chemical', [2309, 2317]], // 化工厂、量子化工厂
      ['lab', [2901, 2902]], // 矩阵研究站、自演化研究站
    ],
    belt: '3', // 传送带默认极速
    sprayLevel: 0, // 增产剂默认不喷
    sprayModes: ['extra', 'speed', 'machines', 'power'], // 喷法一位数字，第 0 个（全增产）是默认
  },
  2: {
    // 设备、默认值同第 1 版（2026/12/09 计算器新页面的默认）；每类第 0 个是默认，短码里写第几档（从 1 数），默认的不写
    machines: [
      ['smelter', [2302, 2315, 2319]],
      ['assembler', [2303, 2304, 2305, 2318]],
      ['chemical', [2309, 2317]],
      ['lab', [2901, 2902]],
    ],
    machineWords: ['smelt', 'asm', 'chem', 'lab'], // 设备四段打头的词，同上面的顺序
    // 科技档：生成器顶栏「科技」那四档（web/src/app.js 的 TUNES，2026/12/09），短码里写 tech-low 等，表示整套：设备、传送带，
    // 加上生成器的供电、物流、分拣器、集装、集装科技、研究站叠层（计算器只用设备和带）。低科技不管集装（照默认）
    tiers: [
      ['low', { smelter: 2302, assembler: 2303, chemical: 2309, lab: 2901, belt: '1', power: 'tesla', station: '', sorter: '2012', pilertech: '0', labstack: 3 }],
      ['mid', { smelter: 2302, assembler: 2304, chemical: 2309, lab: 2901, belt: '2', power: 'tesla', station: 'pls', sorter: '2013', pile: '1', pilertech: '0', labstack: 5 }],
      ['high', { smelter: 2315, assembler: 2305, chemical: 2317, lab: 2901, belt: '3', power: 'substation', station: 'ils', sorter: '2014', pile: '4', pilertech: '6', labstack: 9 }],
      ['darkfog', { smelter: 2319, assembler: 2318, chemical: 2317, lab: 2902, belt: '3', power: 'substation', station: 'ils', sorter: '2014', pile: '4', pilertech: '6', labstack: 15 }],
    ],
    // 生成器设置的默认值（web/src/app.js 的 DEFAULTS，2026/12/09）：和它一样的不写；读出来没写的照它（科技档管的几项照那一档）
    gen: { power: 'substation', station: 'ils', sorter: '2014', pile: '4', pilertech: '0', labstack: 15, effort: 'normal', lat: 'equator', full: false, warper: '0', beacon: '1', aspect: '', fracengine: 'template', lumino: 1, wind: 100, rare: true },
    belts: ['3', '2', '1'], // 极速（默认）、高速、普通；短码里写 belt1~3
    sprayLevels: [0, 1, 2, 3], // 不喷（默认）、Mk.Ⅰ~Mk.Ⅲ
    sprayModes: ['extra', 'speed', 'machines', 'power'], // 全增产（默认）、全加速、设备最少、用电最少
    sprayWords: ['', 'speed', 'fewer', 'lowpower'], // 喷法的词（spray-speed3），默认的全增产不写（spray3）
    // 物品的短名（小写字母打头、只含小写字母和数字，互不相同；item + 数字留给兜底）：tools/share-table.mjs 生成一次后写死
    names: {
      1000: 'water', 1001: 'ironore', 1002: 'copperore', 1003: 'siliconore', 1004: 'titaniumore', 1005: 'stone', 1006: 'coal', 1007: 'crudeoil',
      1011: 'fireice', 1012: 'kimberlite', 1013: 'fractal', 1014: 'grating', 1015: 'stalagmite', 1016: 'unipolar', 1030: 'log', 1031: 'plantfuel',
      1101: 'iron', 1102: 'magnet', 1103: 'steel', 1104: 'copper', 1105: 'silicon', 1106: 'titanium', 1107: 'alloy', 1108: 'brick',
      1109: 'graphite', 1110: 'glass', 1111: 'prism', 1112: 'diamond', 1113: 'crystalsilicon', 1114: 'refinedoil', 1115: 'plastic', 1116: 'acid',
      1117: 'organic', 1118: 'titaniumcrystal', 1119: 'titaniumglass', 1120: 'hydrogen', 1121: 'deuterium', 1122: 'antimatter', 1123: 'graphene', 1124: 'nanotube',
      1125: 'frame', 1126: 'casimir', 1127: 'strangematter', 1128: 'combustible', 1129: 'explosive', 1130: 'crystalblast', 1131: 'foundation', 1141: 'proliferator1',
      1142: 'proliferator2', 1143: 'proliferator3', 1201: 'gear', 1202: 'coil', 1203: 'motor', 1204: 'turbine', 1205: 'ring', 1206: 'container',
      1208: 'photon', 1209: 'lens', 1210: 'warper', 1211: 'foglens', 1301: 'circuit', 1302: 'microcrystal', 1303: 'cpu', 1304: 'filter',
      1305: 'quantumchip', 1401: 'exciter', 1402: 'broadband', 1403: 'annihilation', 1404: 'combiner', 1405: 'thruster', 1406: 'reinforced', 1407: 'engine',
      1501: 'sail', 1502: 'dyson', 1503: 'rocket', 1601: 'ammo1', 1602: 'ammo2', 1603: 'ammo3', 1604: 'shell1', 1605: 'shell2',
      1606: 'shell3', 1607: 'plasmacapsule', 1608: 'anticapsule', 1609: 'missile1', 1610: 'missile2', 1611: 'missile3', 1612: 'jamcapsule', 1613: 'suppresscapsule',
      1801: 'hydrogenrod', 1802: 'deuteronrod', 1803: 'antimatterrod', 1804: 'strangerod', 2001: 'belt1', 2002: 'belt2', 2003: 'belt3', 2011: 'sorter1',
      2012: 'sorter2', 2013: 'sorter3', 2014: 'pilesorter', 2020: 'splitter', 2030: 'monitor', 2040: 'piler', 2101: 'depot1', 2102: 'depot2',
      2103: 'pls', 2104: 'ils', 2105: 'collector', 2106: 'tank', 2107: 'distributor', 2201: 'tesla', 2202: 'wireless', 2203: 'wind',
      2204: 'thermal', 2205: 'solar', 2206: 'battery', 2207: 'fullbattery', 2208: 'receiver', 2209: 'exchanger', 2210: 'star', 2211: 'fusion',
      2212: 'substation', 2213: 'geothermal', 2301: 'miner1', 2302: 'arcsmelter', 2303: 'assembler1', 2304: 'assembler2', 2305: 'assembler3', 2306: 'pump',
      2307: 'extractor', 2308: 'refinery', 2309: 'chemplant', 2310: 'collider', 2311: 'ejector', 2312: 'silo', 2313: 'coater', 2314: 'fractionator',
      2315: 'planesmelter', 2316: 'miner2', 2317: 'quantumchem', 2318: 'recomposer', 2319: 'negsmelter', 2901: 'matrixlab', 2902: 'evolab', 3001: 'gauss',
      3002: 'laser', 3003: 'implosion', 3004: 'plasmaturret', 3005: 'missileturret', 3006: 'jammer', 3007: 'signal', 3008: 'shield', 3009: 'battlebase',
      3010: 'srplasma', 5001: 'drone', 5002: 'vessel', 5003: 'bot', 5101: 'prototype', 5102: 'precisiondrone', 5103: 'attackdrone', 5111: 'corvette',
      5112: 'destroyer', 5201: 'fogmatrix', 5202: 'neuron', 5203: 'recombiner', 5204: 'singularity', 5205: 'core', 5206: 'shard', 6001: 'blue',
      6002: 'red', 6003: 'yellow', 6004: 'purple', 6005: 'green', 6006: 'white',
    },
    // 每种物品能产它的配方（游戏配方 ID，从小到大）：换过的配方写短名 + 在这一列里的第几个（从 1 数）
    recipes: {
      1000: [11000], 1001: [11001], 1002: [11002], 1003: [34, 11003], 1004: [11004], 1005: [11005], 1006: [11006], 1007: [11007],
      1011: [11011], 1012: [11012], 1013: [11013], 1014: [11014], 1015: [11015], 1016: [11016], 1030: [11030], 1031: [11031],
      1101: [1, 11101], 1102: [2, 11102], 1103: [63, 11103], 1104: [3, 11104], 1105: [59, 11105], 1106: [65, 11106], 1107: [66, 11107], 1108: [4, 11108],
      1109: [17, 58, 11109], 1110: [57, 11110], 1111: [11, 11111], 1112: [60, 61, 11112], 1113: [37, 62, 11113], 1114: [16, 121], 1115: [23, 11115], 1116: [24, 11116],
      1117: [25, 54, 11117], 1118: [26, 11118], 1119: [30, 11119], 1120: [16, 32, 58, 74, 11120], 1121: [40, 115, 11121], 1122: [74, 11122], 1123: [31, 32, 11123], 1124: [33, 35, 11124],
      1125: [80], 1126: [28, 29, 11126], 1127: [104, 11127], 1128: [133, 11128], 1129: [134, 11129], 1130: [135, 11130], 1131: [112, 11131], 1141: [106],
      1142: [107], 1143: [108], 1201: [5, 11201], 1202: [6, 11202], 1203: [97, 11203], 1204: [98, 11204], 1205: [103, 11205], 1206: [99, 100, 11206],
      1208: [11208, 21208], 1209: [101, 11209], 1210: [78, 79, 11210], 1211: [162], 1301: [50, 11301], 1302: [53, 11302], 1303: [51, 11303], 1304: [38, 11304],
      1305: [52, 11305], 1401: [12, 11401], 1402: [36, 11402], 1403: [42, 11403], 1404: [68, 69, 11404], 1405: [20, 11405], 1406: [21, 11406], 1407: [105, 11407],
      1501: [70], 1502: [81], 1503: [83], 1601: [136], 1602: [137], 1603: [138], 1604: [139], 1605: [140],
      1606: [141], 1607: [142], 1608: [143], 1609: [144], 1610: [145], 1611: [146], 1612: [158], 1613: [159],
      1801: [19, 11801], 1802: [41, 11802], 1803: [44, 11803], 1804: [156], 2001: [84], 2002: [89], 2003: [92], 2011: [85],
      2012: [88], 2013: [90], 2014: [160], 2020: [87], 2030: [117], 2040: [120], 2101: [86], 2102: [91],
      2103: [93], 2104: [95], 2105: [111, 9327], 2106: [114], 2107: [122], 2201: [8], 2202: [13, 9326], 2203: [7, 9324],
      2204: [64, 9316, 9317, 9318, 9319, 9320], 2205: [67, 9314], 2206: [76, 9325], 2207: [12207, 12208], 2208: [72, 9313], 2209: [77, 9315], 2210: [43, 9322, 9323], 2211: [113, 9321],
      2212: [73], 2213: [118], 2301: [48], 2302: [56], 2303: [45], 2304: [46], 2305: [47], 2306: [49],
      2307: [14], 2308: [15], 2309: [22], 2310: [39], 2311: [71, 9311], 2312: [82, 9312], 2313: [109], 2314: [110],
      2315: [116], 2316: [119], 2317: [124], 2318: [154], 2319: [155], 2901: [10, 9328], 2902: [153], 3001: [125, 9330, 9331, 9332],
      3002: [126, 9329], 3003: [127, 9333, 9334, 9335], 3004: [128, 9336, 9337], 3005: [129, 9338, 9339, 9340], 3006: [130], 3007: [131], 3008: [132], 3009: [152],
      3010: [157], 5001: [94], 5002: [96], 5003: [123], 5101: [147], 5102: [148], 5103: [149], 5111: [150],
      5112: [151], 5201: [15201], 5202: [15202], 5203: [15203], 5204: [15204], 5205: [15205], 5206: [15206], 6001: [9],
      6002: [18], 6003: [27], 6004: [55], 6005: [102], 6006: [75],
    },
  },
};
// 第 3 版只给三位小数写不下的带数用：tower3_ 后最多六位小数，其余沿用第 2 版。旧页面不认这个开头，整份不读。
SHARE_TABLES[3] = SHARE_TABLES[2];
export const SHARE_VERSION = 3;
/**
 * 第 2 版上线以后加的喷法（2026/12/21，生成器的「只喷最后一道」）。冻结的表一个字不动，新喷法接在表的后面另列：
 * 只加以前读不出来的新词，发出去的老链接一个都不变意思。只在喷的时候写（不喷时照默认，不多一段）。
 * 还没更新的页面（浏览器缓存里的旧版）读到这个词：跳过这一段、别的照读，增产剂当不喷
 */
export const SPRAY_MODES_MORE = [['last', 'last']]; // [喷法, 短码里的词]：spray-last3
const sprayModesOf = (T) => (T === SHARE_TABLES[2] ? [...T.sprayModes, ...SPRAY_MODES_MORE.map(([m]) => m)] : T.sprayModes);
const sprayWordsOf = (T) => (T === SHARE_TABLES[2] ? [...T.sprayWords, ...SPRAY_MODES_MORE.map(([, w]) => w)] : T.sprayWords);
/** 短码最长多少个字：第 2 版编出来超过就不给短码（页面分享不带方案的地址），读的时候超过的当没有 */
export const MAX_LEN = 4000;
/** 第 1 版读的上限：它的编码不看长度，按 LIMIT 写到头（六位数 ID、九位整数三位小数的产量）约 7400 字，都得读得出来（以前这里卡 4000） */
const MAX_LEN_V1 = 8000;
const LIMIT = { t: 50, e: 300, r: 300 };

const isId = (x) => Number.isInteger(x) && x > 0 && x < 1e6;

/** 方案里合法的几样：目标按写出去的精度取整、去掉不合法和重复的，外部供应去重，配方只留 ID 合法的；设备、传送带、增产剂按表认，不认识的当默认 */
function cleanPlan(plan, T, digits) {
  const targets = [];
  for (const t of Array.isArray(plan?.targets) ? plan.targets : []) {
    const id = Number(t?.id);
    const rate = Number(Number(t?.rate).toFixed(digits));
    if (!isId(id) || !(rate > 0 && rate < 1e9) || targets.some((x) => x.id === id)) continue;
    targets.push({ id, rate });
  }
  if (!targets.length) return null;
  const ext = [...new Set((Array.isArray(plan.ext) ? plan.ext : []).map(Number).filter(isId))].slice(0, LIMIT.e);
  const recipes = Object.entries(plan.recipes && typeof plan.recipes === 'object' && !Array.isArray(plan.recipes) ? plan.recipes : {})
    .map(([k, v]) => [Number(k), Number(v)])
    .filter(([k, v]) => isId(k) && isId(v))
    .slice(0, LIMIT.r);
  const ms = T.machines.map(([k, list]) => Math.max(0, list.indexOf(Number(plan[k]))));
  const belt = ['1', '2', '3'].includes(String(plan.belt)) ? String(plan.belt) : (T.belt ?? T.belts[0]);
  const m = /^([0-3])(\|speed)?$/.exec(typeof plan.spray === 'string' ? plan.spray : '');
  const level = m ? Number(m[1]) : (T.sprayLevel ?? T.sprayLevels[0]);
  let mode = sprayModesOf(T).includes(plan.sprayMode) ? plan.sprayMode : m?.[2] ? 'speed' : T.sprayModes[0];
  if (!level && !T.sprayModes.includes(mode)) mode = T.sprayModes[0]; // 后加的喷法只在喷的时候写
  return { targets: targets.slice(0, LIMIT.t), ext, recipes, ms, belt, level, mode };
}

/** 读出来的方案的设备、传送带、增产剂几项（两版共用） */
function putTech(plan, T, ms, belt, level, mode) {
  for (const [i, [k, ids]] of T.machines.entries()) plan[k] = String(ids[ms[i]]);
  plan.belt = belt;
  plan.spray = !level ? '0' : mode === 'speed' ? `${level}|speed` : String(level);
  plan.sprayMode = mode;
  return plan;
}

// ---------- 第 1 版：1t6001-60e1114r1112-61m0200b2p31（只读；encodeShare(plan, 1) 还能写，给测试用） ----------
function encodeV1(c) {
  const T = SHARE_TABLES[1];
  let s = `1t${c.targets.map((t) => `${t.id}-${t.rate}`).join('~')}`;
  if (c.ext.length) s += `e${c.ext.join('~')}`;
  if (c.recipes.length) s += `r${c.recipes.map(([k, v]) => `${k}-${v}`).join('~')}`;
  if (c.ms.some((x) => x)) s += `m${c.ms.join('')}`;
  if (c.belt !== T.belt) s += `b${c.belt}`;
  if (c.level !== T.sprayLevel || c.mode !== T.sprayModes[0]) s += `p${c.level}${T.sprayModes.indexOf(c.mode)}`;
  return s;
}

function decodeV1(code) {
  const T = SHARE_TABLES[1];
  if (code.length < 3 || code.length > MAX_LEN_V1) return null;
  const body = code.slice(1);
  if (!/^(?:[a-z][0-9.~-]*)+$/.test(body)) return null;
  const sections = {};
  for (const [, tag, payload] of body.matchAll(/([a-z])([0-9.~-]*)/g)) {
    if (tag in sections) return null;
    sections[tag] = payload;
  }
  const num = (x) => (/^[1-9]\d{0,5}$/.test(x) ? Number(x) : null);
  const list = (p) => (p === '' ? null : p.split('~'));
  const pairs = (p, right) => {
    const out = [];
    for (const part of list(p) ?? []) {
      const m = /^([^-]+)-([^-]+)$/.exec(part);
      const a = m && num(m[1]);
      const b = m && right(m[2]);
      if (!a || !b) return null;
      out.push([a, b]);
    }
    return out.length ? out : null;
  };
  const plan = { from: 'share', auto: false, targets: [], ext: [], recipes: {} };
  for (const [tag, p] of Object.entries(sections)) {
    if (tag === 't') {
      const ts = pairs(p, (x) => (/^\d{1,9}(?:\.\d{1,3})?$/.test(x) && Number(x) > 0 ? Number(x) : null));
      if (!ts || ts.length > LIMIT.t || new Set(ts.map(([id]) => id)).size !== ts.length) return null;
      plan.targets = ts.map(([id, rate]) => ({ id, rate }));
    } else if (tag === 'e') {
      const ids = list(p)?.map(num);
      if (!ids || ids.length > LIMIT.e || ids.some((x) => !x)) return null;
      plan.ext = [...new Set(ids)];
    } else if (tag === 'r') {
      const rs = pairs(p, num);
      if (!rs || rs.length > LIMIT.r) return null;
      for (const [k, v] of rs) plan.recipes[k] = v;
    } else if (tag === 'm' || tag === 'b' || tag === 'p') {
      // 下面按默认值表统一补
    } else return null;
  }
  if (!plan.targets.length) return null;
  const ms = sections.m;
  if (ms != null && (ms.length !== T.machines.length || !/^\d+$/.test(ms))) return null;
  const msi = T.machines.map((_, i) => (ms == null ? 0 : Number(ms[i])));
  if (T.machines.some(([, ids], i) => ids[msi[i]] == null)) return null;
  if (sections.b != null && !/^[1-3]$/.test(sections.b)) return null;
  const sp = sections.p;
  if (sp != null && !/^[0-3]\d$/.test(sp)) return null;
  const level = sp == null ? T.sprayLevel : Number(sp[0]);
  const mode = sp == null ? T.sprayModes[0] : T.sprayModes[Number(sp[1])];
  if (!mode) return null;
  return putTech(plan, T, msi, sections.b ?? T.belt, level, mode);
}

// ---------- 第 2 版：看得懂的写法 60blue-30red_tech-high_belt2_spray-speed3_supply-refinedoil-hydrogen_alt-graphene2，见 handoff.js ----------
const T2 = SHARE_TABLES[2];
const NAME_OF = new Map(Object.entries(T2.names).map(([k, v]) => [Number(k), v]));
const ID_OF = new Map(Object.entries(T2.names).map(([k, v]) => [v, Number(k)]));
const RECIPES2 = new Map(Object.entries(T2.recipes).map(([k, v]) => [Number(k), v]));
const G = T2.gen;
/**
 * 读的时候的上限，超了整条当读不出来（编的时候超了不给短码）。一塔一物照份数把整张图复制一遍、满载照座数复制，
 * 2026/12/09 在这台 Mac 上量 src/tower/onetower.js：氘核燃料棒 20 带 2.6 秒（25 份、41 万个建筑），引力透镜 20 带 3.2 秒；
 * 满载 10 座引力透镜约 3 秒、20 座 6 秒（堆 1.6 GB），200 座 8 秒、2000 座把内存撑爆。只挡链接：页面上自己填的照旧不设上限
 */
export const SHARE_LIMITS = { towerBelts: 20, fullStations: 10, gridSide: 999 };
/** 排列方案写在最前面（和目标在同一个开头里：截掉它就读不出来，不会把几带读成每分钟）；直接生成不写，以产量的数字打头 */
const LAYOUTS = ['beltless', 'tower', 'fulltower', 'tower3'];
/** 科技档管的生成器设置：[键, 认的值, 写成哪一段] */
const TIER_FIELDS = [
  ['power', ['', 'tesla', 'substation'], (v) => `power-${v || 'none'}`],
  ['station', ['', 'pls', 'ils'], (v) => `station-${v || 'none'}`],
  ['sorter', ['2011', '2012', '2013', '2014'], (v, i) => `sorter${i + 1}`],
  ['pile', ['1', '2', '3', '4'], (v) => `pile${v}`],
  ['pilertech', ['0', '1', '2', '3', '4', '5', '6'], (v) => `pilertech${v}`],
  ['labstack', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], (v) => `labstack${v === 1 ? '01' : v}`], // 1 层写 01：两位数截掉个位剩下的 1 不能当成 1 层
];
/** 不带值的设置词 */
const BARE = ['cellspray', 'fine', 'highlat', 'withwarper', 'sharedwarper', 'nobeacon', 'anneal', 'nopiler', 'nofold', 'noextra', 'norare', 'rust', 'autosorter', 'fixedsorter'];
/**
 * 目标以后的各段，按要紧程度排（链接从尾巴断，先丢不要紧的），每段最多一次。
 * 读的时候不认识的段跳过、接着读后面的（以后加了新设置，老页面读新链接只是少这一项）；先后不对、重复的也跳过
 */
export const SHARE_KEYS = [
  'grid', 'tech', ...T2.machineWords, 'belt', ...TIER_FIELDS.map(([k]) => k),
  'spray', 'cellspray', 'fine', 'highlat', 'aspect', 'withwarper', 'sharedwarper', 'nobeacon', 'anneal', 'nopiler', 'nofold', 'noextra', 'pctsun', 'pctwind', 'norare', 'rust', 'autosorter', 'fixedsorter', 'rareoff',
  'supply', 'alt',
];
const RANK = new Map(SHARE_KEYS.map((k, i) => [k, i]));
const ID = '([1-9]\\d{0,5})';
const ITEM = `(?:item${ID}x|([a-z][a-z0-9]*))`; // 短名（字母打头，可以带数字），或者表里没有的 item + 游戏 ID + x
// 目标：数 + 目标自己的配方（r + 第几个；表里没有的 r + 游戏配方 ID + x）+ 名字。名字在最后：截在哪里这一截都不合法
const targetPattern = (digits) => new RegExp(`^(0|[1-9]\\d{0,8})(?:\\.(\\d{0,${digits - 1}}[1-9]))?(?:r([1-9])(?![0-9x])|r${ID}x)?${ITEM}$`);
const RE_TARGET = targetPattern(3), RE_BELTS = targetPattern(6);
const RE_ITEM = new RegExp(`^${ITEM}$`);
const RE_ALT_AT = /^([a-z][a-z0-9]*)([1-9])$/; // 短名 + 第几个配方（最后一个数字是序号，前面都是名字）
const RE_ALT_ID = new RegExp(`^${ID}${ITEM}$`); // 表里没有的配方：游戏配方 ID + 物品
const RE_NUM_FIRST = /^(0|[1-9]\d{0,3})(?:\.(\d))?([a-z]+)$/; // 数字在前的设置（2.5aspect、80pctsun、150pctwind）：截在数字里的后面没有词
const RE_GRID = /^([1-9]\d{0,2})x([1-9]\d{0,2})grid$/; // 消耗页的「每排几台 × 几排」：5x4grid
/** 设备、传送带和科技档管的生成器设置的几个底子：页面默认（不写科技档）和四个科技档 */
const BASES = [
  { word: '', ms: T2.machines.map(() => 0), belt: T2.belts[0], gen: Object.fromEntries(TIER_FIELDS.map(([k]) => [k, G[k]])) },
  ...T2.tiers.map(([word, set]) => ({
    word,
    ms: T2.machines.map(([k, ids]) => ids.indexOf(set[k])),
    belt: set.belt,
    gen: Object.fromEntries(TIER_FIELDS.map(([k]) => [k, set[k] ?? G[k]])),
  })),
];

/** 物品：表里的写短名，表里没有的写 item + 游戏 ID + x（x 收尾，截掉就不合法） */
const itemWord = (id) => NAME_OF.get(id) ?? `item${id}x`;
const ids = (a) => [...new Set((Array.isArray(a) ? a : []).map(Number).filter(isId))].sort((x, y) => x - y);
/** 物品的配方写成「第几个」（从 1 数），表里没有的回 -1 */
const recipeAt = (item, rid) => (NAME_OF.has(item) ? (RECIPES2.get(item) || []).indexOf(rid) : -1);
/** 一塔一物的几带、满载的几座在不在上限里 */
const towerOk = (layout, n) => (layout === 'fulltower' ? Number.isInteger(n) && n >= 1 && n <= SHARE_LIMITS.fullStations : layout !== 'tower' || (n > 0 && n <= SHARE_LIMITS.towerBelts));

/** 方案里生成器的那几项（计算器的方案没有，就不写也不比）：只收认得的值 */
function cleanGen(plan) {
  const g = {};
  for (const [k, vals] of TIER_FIELDS) {
    const v = k === 'labstack' ? Number(plan[k]) : plan[k] == null ? null : String(plan[k]);
    if (vals.includes(v)) g[k] = v;
  }
  if (plan.beltless === true) g.layout = 'beltless';
  else if (plan.tower === true) g.layout = plan.full === true || plan.full === '1' ? 'fulltower' : 'tower';
  if (['normal', 'fine'].includes(plan.effort)) g.effort = plan.effort;
  if (['equator', 'high'].includes(plan.lat)) g.lat = plan.lat;
  if (['0', '1', 'shared'].includes(String(plan.warper))) g.warper = String(plan.warper);
  if (['0', '1'].includes(String(plan.beacon))) g.beacon = String(plan.beacon);
  if (['template', 'anneal'].includes(plan.fracengine)) g.fracengine = plan.fracengine;
  if (['0', '1'].includes(String(plan.piler))) g.piler = String(plan.piler);
  if (['0', '1'].includes(String(plan.fold))) g.fold = String(plan.fold);
  if (['0', '1'].includes(String(plan.extra))) g.extra = String(plan.extra);
  if (plan.aspect != null) {
    const a = Math.round(Math.min(9999, Math.max(0, Number(plan.aspect) || 0)) * 10) / 10;
    g.aspect = a > 0 ? String(a) : '';
  }
  if (Number(plan.lumino) > 0) g.lumino = Math.min(500, Math.max(10, Math.round(Number(plan.lumino) * 100))) / 100;
  if (Number(plan.wind) > 0) g.wind = Math.min(1000, Math.max(1, Math.round(Number(plan.wind))));
  const c = Math.round(Number(plan.grid?.cols));
  const r = Math.round(Number(plan.grid?.rows));
  if (c >= 1 && r >= 1 && c <= SHARE_LIMITS.gridSide && r <= SHARE_LIMITS.gridSide) g.grid = { cols: c, rows: r };
  if (typeof plan.rare === 'boolean') {
    g.rare = plan.rare;
    g.rareOff = ids(plan.rareOff);
  }
  // 「Rust 加速」（4.4.0 起，不在冻结的默认值表里）：只写开着的；关着、没写的读出来都不带这一项，打开的人照自己的设置
  if (String(plan.rust) === '1') g.rust = '1';
  if (typeof plan.autoSorter === 'boolean') g.autoSorter = plan.autoSorter;
  if (plan.cellSpray === true) g.cellSpray = true;
  return g;
}

/**
 * 设备、传送带和科技档管的生成器设置写成哪几段：挑段数最少的底子（科技档本身算一段），一样多时先不写科技档、再先低的档；
 * 然后写和底子不一样的几项。生成器的几项只比方案里有的（计算器的方案只比设备和带）
 */
function techSegs(ms, belt, g) {
  let best = null;
  for (const b of BASES) {
    const segs = b.word ? [`tech-${b.word}`] : [];
    ms.forEach((x, i) => x !== b.ms[i] && segs.push(`${T2.machineWords[i]}${x + 1}`));
    if (belt !== b.belt) segs.push(`belt${belt}`);
    for (const [k, vals, seg] of TIER_FIELDS) if (k in g && g[k] !== b.gen[k]) segs.push(seg(g[k], vals.indexOf(g[k])));
    if (!best || segs.length < best.length) best = segs;
  }
  return best;
}

function encodeV2(c, g) {
  const T = T2;
  const recipes = new Map(c.recipes);
  // 目标：数在前（截在数字里的后面没有名字，读不成别的数）、名字在最后；目标自己的配方写在中间（消耗页的阵列靠它定单位：MW、台、座……）
  const targetWord = (t) => {
    const rid = recipes.get(t.id);
    recipes.delete(t.id);
    const at = rid == null ? -1 : recipeAt(t.id, rid);
    const r = rid == null ? '' : at >= 0 ? `r${at + 1}` : `r${rid}x`;
    return t.rate + r + itemWord(t.id);
  };
  const segs = [...(g.layout ? [g.layout] : []), c.targets.map(targetWord).join('-')];
  if (g.grid) segs.push(`${g.grid.cols}x${g.grid.rows}grid`);
  segs.push(...techSegs(c.ms, c.belt, g));
  if (c.level !== T.sprayLevels[0] || c.mode !== T.sprayModes[0]) {
    const word = sprayWordsOf(T)[sprayModesOf(T).indexOf(c.mode)];
    segs.push(`spray${word ? `-${word}` : ''}${c.level}`); // 等级放最后：spray-speed 截掉等级就不合法
  }
  if (g.cellSpray) segs.push('cellspray'); // 计算器放电跟顶栏喷，旧码的满蓄电器不喷
  if (g.effort === 'fine') segs.push('fine');
  if (g.lat === 'high') segs.push('highlat');
  if (g.aspect) segs.push(`${g.aspect}aspect`);
  if (g.warper === '1') segs.push('withwarper');
  if (g.warper === 'shared') segs.push('sharedwarper');
  if (g.beacon === '0') segs.push('nobeacon');
  if (g.fracengine === 'anneal') segs.push('anneal');
  if (g.piler === '0') segs.push('nopiler'); // 勾了「禁用自动集装机」
  if (g.fold === '0') segs.push('nofold'); // 勾了「禁用叠带」
  if (g.extra === '0') segs.push('noextra'); // 关了「冗余设计」
  if (g.lumino != null && g.lumino !== G.lumino) segs.push(`${Math.round(g.lumino * 100)}pctsun`);
  if (g.wind != null && g.wind !== G.wind) segs.push(`${g.wind}pctwind`);
  if (g.rare === false) segs.push('norare');
  if (g.rust === '1') segs.push('rust');
  if (g.autoSorter != null) segs.push(g.autoSorter ? 'autosorter' : 'fixedsorter');
  if (g.rareOff?.length) segs.push(['rareoff', ...g.rareOff.map(itemWord)].join('-'));
  if (c.ext.length) segs.push(['supply', ...[...c.ext].sort((a, b) => a - b).map(itemWord)].join('-'));
  const rest = [...recipes].sort((a, b) => a[0] - b[0]);
  if (rest.length) {
    const words = rest.map(([k, v]) => {
      const at = recipeAt(k, v);
      return at >= 0 ? `${NAME_OF.get(k)}${at + 1}` : `${v}${itemWord(k)}`;
    });
    segs.push(['alt', ...words].join('-'));
  }
  return segs.join('_');
}

/**
 * 从头往后读。开头是排列方案的词（没有就是直接生成），接着目标那段读到第一个不合法的目标就停（后面的段都不读），
 * 一个完整的目标都没有返回 null；一塔一物的几带、满载的几座超过 SHARE_LIMITS 整条返回 null。
 * 别的段不认识、值不合法、先后不对、重复的跳过，接着读后面的（外部供应、换配方、关掉的珍奇矿那几串读到不合法的一项为止）。
 * 读出来的是同 #plan= 的写法（from: 'share'、auto: false），设备、带和生成器的设置写全：没写的照科技档或默认。
 * 编码只有一种写法；读的时候不查是不是那一种。规范写法的前缀读出来是原方案的前一部分，只有一种例外是用户接受的：
 * 最后一个名字被截成另一个合法的名字（60ironore 截成 60iron）
 */
function decodeV2(code) {
  const T = T2;
  if (code.length > MAX_LEN) return null;
  const pieces = code.split('_');
  const prefix = LAYOUTS.includes(pieces[0]) ? pieces.shift() : null;
  const layout = prefix === 'tower3' ? 'tower' : prefix;
  if (!pieces.length) return null;
  const [head, ...rest] = pieces;
  const plan = { from: 'share', auto: false, targets: [], ext: [], recipes: {} };
  const item = (id, name) => (id ? (isId(Number(id)) && !NAME_OF.has(Number(id)) ? Number(id) : null) : ID_OF.get(name) ?? null);
  const toks = head.split('-');
  const amounts = [];
  for (const tok of toks.slice(0, LIMIT.t)) {
    const m = (prefix === 'tower3' ? RE_BELTS : RE_TARGET).exec(tok);
    const id = m && item(m[5], m[6]);
    const n = m && Number(m[2] ? `${m[1]}.${m[2]}` : m[1]);
    if (!id || !(n > 0) || amounts.some(([x]) => x === id)) break;
    const rid = m[3] ? RECIPES2.get(id)?.[Number(m[3]) - 1] : m[4] ? Number(m[4]) : null;
    if ((m[3] || m[4]) && !(rid > 0)) break;
    if (!towerOk(layout, n)) return null; // 一塔一物、满载超了上限：整条不认（打开就要按份数复制整张图）
    amounts.push([id, n]);
    if (rid) plan.recipes[id] = rid;
  }
  if (!amounts.length) return null;
  let base = BASES[0];
  const over = {}; // 单写的设备、带、科技档管的几项
  const got = {}; // 别的设置
  let level = T.sprayLevels[0];
  let mode = T.sprayModes[0];
  let last = -1;
  const list = (body, max, read) => {
    const ws = body.split('-');
    if (ws.shift() !== '') return false;
    let prev = 0;
    let n = 0;
    for (const w of ws) {
      const id = n < max && read(w, prev);
      if (!id) break;
      prev = id;
      n++;
    }
    return n > 0;
  };
  for (const seg of amounts.length < toks.length ? [] : rest) { // 目标那段中途停了，后面的不读
    const grid = RE_GRID.exec(seg);
    const num = !grid && RE_NUM_FIRST.exec(seg);
    const key = grid ? 'grid' : num ? num[3] : /^[a-z]+/.exec(seg)?.[0];
    const k = RANK.get(key);
    if (k == null || k <= last) continue;
    const body = grid || num ? '' : seg.slice(key.length);
    const value = num && Number(num[2] ? `${num[1]}.${num[2]}` : num[1]);
    let ok = false;
    if (key === 'grid') {
      if ((ok = !!grid)) got.grid = { cols: Number(grid[1]), rows: Number(grid[2]) };
    } else if (key === 'tech') {
      const b = !num && BASES.find((x) => x.word && body === `-${x.word}`);
      if ((ok = !!b)) base = b;
    } else if (key === 'belt' || T.machineWords.includes(key)) {
      const i = T.machineWords.indexOf(key);
      if (/^[1-9]$/.test(body) && (i < 0 ? T.belts.includes(body) : Number(body) <= T.machines[i][1].length)) {
        ok = true;
        over[key] = i < 0 ? body : Number(body) - 1;
      }
    } else if (TIER_FIELDS.some(([f]) => f === key)) {
      const [, vals] = TIER_FIELDS.find(([f]) => f === key);
      let v = null;
      if (key === 'power' || key === 'station') v = body === '-none' ? '' : /^-[a-z]+$/.test(body) ? body.slice(1) : null;
      else if (key === 'sorter') v = /^[1-4]$/.test(body) ? vals[Number(body) - 1] : null;
      else if (key === 'labstack') v = /^(01|[2-9]|1\d)$/.test(body) ? Number(body) : null;
      else v = /^\d$/.test(body) ? body : null;
      if ((ok = v != null && vals.includes(v))) over[key] = v;
    } else if (key === 'spray') {
      const m = /^(?:-([a-z]+))?(\d)$/.exec(body);
      const md = m?.[1] ? sprayWordsOf(T).indexOf(m[1]) : 0;
      const lv = m ? T.sprayLevels.indexOf(Number(m[2])) : -1;
      if ((ok = !!m && md >= 0 && !(m[1] && !md) && lv >= 0)) {
        level = T.sprayLevels[lv];
        mode = sprayModesOf(T)[md];
      }
    } else if (BARE.includes(key)) {
      if ((ok = !body && !num)) got[key] = true;
    } else if (key === 'aspect') {
      if ((ok = !!num && value > 0)) got.aspect = String(value);
    } else if (key === 'pctsun') {
      if ((ok = !!num && !num[2] && value >= 10 && value <= 500)) got.lumino = value / 100;
    } else if (key === 'pctwind') {
      if ((ok = !!num && !num[2] && value >= 1 && value <= 1000)) got.wind = value;
    } else if (key === 'rareoff') {
      got.rareOff = [];
      ok = list(body, LIMIT.e, (w, prev) => {
        const m = RE_ITEM.exec(w);
        const id = m && item(m[1], m[2]);
        return id > prev && got.rareOff.push(id) && id;
      });
    } else if (key === 'supply') {
      ok = list(body, LIMIT.e, (w, prev) => {
        const m = RE_ITEM.exec(w);
        const id = m && item(m[1], m[2]);
        return id > prev && plan.ext.push(id) && id; // 按物品 ID 从小到大，不重复
      });
    } else if (key === 'alt') {
      ok = list(body, LIMIT.r, (w, prev) => {
        const a = RE_ALT_AT.exec(w);
        const b = !a && RE_ALT_ID.exec(w);
        let id = null;
        let rid = null;
        if (a) {
          id = ID_OF.get(a[1]) ?? null;
          rid = id && (RECIPES2.get(id)?.[Number(a[2]) - 1] ?? null);
        } else if (b) {
          id = item(b[2], b[3]);
          rid = isId(Number(b[1])) ? Number(b[1]) : null;
        }
        if (!id || !rid || id <= prev) return null;
        if (!amounts.some(([x]) => x === id)) plan.recipes[id] = rid; // 目标自己的配方写在目标里，这里的不认
        return id;
      });
    }
    if (ok) last = k;
  }
  // 设备、带、科技档管的几项：单写的为准，没写的照底子（科技档或默认）
  const ms = T.machineWords.map((w, i) => over[w] ?? base.ms[i]);
  putTech(plan, T, ms, over.belt ?? base.belt, level, mode);
  for (const [k] of TIER_FIELDS) plan[k] = over[k] ?? base.gen[k];
  plan.beltless = layout === 'beltless';
  plan.tower = layout === 'tower' || layout === 'fulltower';
  plan.full = layout === 'fulltower';
  plan.effort = got.fine ? 'fine' : G.effort;
  plan.lat = got.highlat ? 'high' : G.lat;
  plan.aspect = got.aspect ?? G.aspect;
  plan.warper = got.withwarper ? '1' : got.sharedwarper ? 'shared' : G.warper;
  plan.beacon = got.nobeacon ? '0' : G.beacon;
  plan.fracengine = got.anneal ? 'anneal' : G.fracengine;
  plan.piler = got.nopiler ? '0' : '1'; // 禁用自动集装机：后加的，默认值不进冻结表；没写就是没禁用，和发的人那张一样
  plan.fold = got.nofold ? '0' : '1'; // 禁用叠带：同上
  plan.extra = got.noextra ? '0' : '1'; // 冗余设计：同上
  plan.lumino = got.lumino ?? G.lumino;
  plan.wind = got.wind ?? G.wind;
  plan.grid = got.grid ?? null;
  plan.rare = !got.norare;
  plan.rareOff = got.rareOff ?? [];
  if (got.autosorter || got.fixedsorter) plan.autoSorter = !!got.autosorter;
  if (got.cellspray) plan.cellSpray = true;
  if (got.rust) plan.rust = '1'; // 没写的不带：打开的人照自己的设置（老链接都没有这一项）
  // 一塔一物写的是几带（满载模式是几座）
  plan.targets = amounts.map(([id, n]) => (plan.tower ? (plan.full ? { id, rate: n, stations: n } : { id, rate: n, belts: n }) : { id, rate: n }));
  return plan;
}

/**
 * 计算器、生成器的方案（同 #plan= 的写法：targets [{ id, rate, belts?, stations? }]、ext、recipes、smelter / assembler / chemical / lab、belt、spray、sprayMode，
 * 生成器再加 beltless / tower / full、sorter、pile、pilertech、labstack、power、station、effort、lat、aspect、warper、beacon、fracengine、piler、fold、extra、lumino、wind、
 * grid { cols, rows }、rare、rareOff、rust（「Rust 加速」，'1' 才写））→ 短码。
 * 只写和默认不一样的；方案里没有的设置不写也不比（计算器的方案只有设备、带、增产剂）。没有合法目标返回 null，编出来超过 MAX_LEN、
 * 一塔一物的几带 / 满载的几座超过 SHARE_LIMITS 也返回 null（页面分享不带方案的地址）。
 * 一塔一物（tower）时目标写几带（满载 full 时写几座），不看 rate；满载只在一塔一物时有意义，别的排法不写。
 * recipes、ext 由调用的一方先去掉和页面默认一样的。version 只给测试写老版本用，页面不传
 */
export function encodeShare(plan, version = SHARE_VERSION) {
  const T = SHARE_TABLES[version];
  if (!T || !plan || typeof plan !== 'object') return null;
  const g = version === 1 ? {} : cleanGen(plan);
  const tower = g.layout === 'tower' || g.layout === 'fulltower';
  // 一塔一物：数量换成几带（满载几座）再挑合法的
  const p = tower ? { ...plan, targets: (Array.isArray(plan.targets) ? plan.targets : []).map((t) => ({ ...t, rate: g.layout === 'fulltower' ? t?.stations : t?.belts })) } : plan;
  const c = cleanPlan(p, T, version === 3 && g.layout === 'tower' ? 6 : 3);
  if (!c) return null;
  if (version === 1) return encodeV1(c);
  if (c.targets.some((t) => !towerOk(g.layout, t.rate))) return null;
  if (g.layout === 'tower' && c.targets.some((t) => t.rate !== Number(t.rate.toFixed(3)))) g.layout = 'tower3';
  const s = encodeV2(c, g);
  return s.length <= MAX_LEN ? s : null;
}

/**
 * 短码 → 方案（同 #plan= 的写法）；读不出来返回 null，不抛错。
 * 先收拾：结尾粘着的 . - _（聊天里紧跟在链接后面的句号之类，规范写法不会以它们结尾）去掉。
 * 第 1 版是 1 + 小写字母打头（1t6001-60…），先按第 1 版读，读不出来再按第 2 版。第 2 版：大小写不论，读到第一个不认识的字为止；
 * 以数字（产量）或者排列方案的词（beltless、tower、fulltower）打头。两版不会同时读得出：第 1 版的段是一个字母接数字，
 * 第 2 版的目标是数字接字母打头的名字、名字至少两个字。别的字母打头的留给以后的写法（现在 null）
 */
export function decodeShare(raw) {
  if (typeof raw !== 'string') return null;
  const v1 = raw.replace(/[-_.]+$/, '');
  if (/^1[a-z]/.test(v1)) {
    const p = decodeV1(v1);
    if (p) return p;
  }
  let code = raw.toLowerCase(); // 大小写不论（有人手打）
  const bad = /[^a-z0-9._-]/.exec(code);
  if (bad) code = code.slice(0, bad.index);
  code = code.replace(/[-_.]+$/, '');
  if (!/^\d/.test(code) && !LAYOUTS.includes(code.split('_')[0])) return null;
  return decodeV2(code);
}
