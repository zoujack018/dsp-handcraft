// 量产计算器：照 DSQ（戴森球计划量产量化计算器，github.com/122474363/DSQ，GPL-3.0）重做的。
// 配方读同目录的 dsq-data.js（DSQ 的 Scripts/data.js 原样抄来），图标读同目录的图集 calc-icons.*
// （make-icons.py 从 DSQ 的 Scripts/data.json 拼的），生成蓝图开同目录的 generator.html（本仓库的蓝图生成器，tools/build-web.js 打包）。
// 摆法照「手搓产线蓝图」页：左栏是目标和外部供应，上面一排下拉选工厂型号和增产剂，右边是生产清单。
// 采矿、抽水、原油萃取、轨道采集、黑雾掉落这些没有原料的配方一律当原料，只给每分钟要多少，不算采矿机。
// 普通脚本、不用模块和 fetch：网页直接双击打开（file://）也能用。index.html 按顺序载入 dsq-data.js、calc-icons.js、本文件；
// 整个文件包在一个函数里，免得和 dsq-data.js 留下的一堆全局变量（老页面的代码）撞名字。
(() => {
'use strict';

// 页面脚本出错也报（kind jserror，同 web/src/telemetry.js 的 errorReport / catchErrors：只报本站脚本，插件、别家脚本、浏览器杂音不报；
// 同一种错一次打开只报一次，最多 5 种；地址去掉问号、井号后面的）。track 在后面「发给我们服务器的事件」那段
{
  const NOISE = [/ResizeObserver loop/i, /^Script error\.?$/i];
  const FOREIGN = /(chrome|moz|safari-web)-extension:\/\/|webkit-masked-url:/;
  const origin = location.origin;
  const short = (u) => String(u ?? '').replace(/^blob:/, '').replace(origin, '').replace(/[?#][^\s:)]*/g, '');
  const seen = new Set();
  const errText = (err) => (err instanceof Error && err.message ? `${err.name}: ${err.message}` : '');
  const report = (e) => {
    try {
      const msg = String(e.message ?? '').trim();
      if (!msg || NOISE.some((r) => r.test(msg))) return;
      const file = String(e.filename ?? '');
      const stack = String(e.stack ?? '');
      if (FOREIGN.test(file) || FOREIGN.test(stack)) return;
      if (file && !file.replace(/^blob:/, '').startsWith(origin)) return;
      const where = file ? `${short(file)}:${e.lineno ?? '?'}:${e.colno ?? '?'}` : '';
      const lines = stack.split('\n').map((l) => short(l.trim())).filter((l) => l && l !== msg && !l.endsWith(msg)).slice(0, 4).map((l) => l.slice(0, 300));
      const key = `${msg}|${where || lines[0] || ''}`;
      if (seen.has(key) || seen.size >= 5) return;
      seen.add(key);
      const details = [where, ...lines].filter(Boolean);
      track('jserror', { msg: msg.slice(0, 300), details: details.length ? details : null });
    } catch {
      /* 报错的地方自己不能再出错 */
    }
  };
  addEventListener('error', (ev) => {
    if (ev instanceof ErrorEvent) report({ message: errText(ev.error) || String(ev.message ?? '').replace(/^Uncaught\s+/, ''), filename: ev.filename, lineno: ev.lineno, colno: ev.colno, stack: ev.error?.stack });
  });
  addEventListener('unhandledrejection', (ev) => {
    const why = ev.reason;
    report({ message: errText(why) || (typeof why === 'string' ? why : why == null ? '' : String(why)), stack: why?.stack });
  });
}

const { cols: ICON_COLS, list: ICONS } = window.CALC_ICONS;
const $ = (sel) => document.querySelector(sel);
/** 英文模式：刚画上去的字马上翻完（量宽度、定位置之前调；calc-en.js 给的，中文时没有） */
const settle = () => window.dsphcFlush?.();

// ---------- 游戏数据 ----------

/** 每类生产设备的型号和速度（同老页面 data.js 的 f_initData；分馏塔按一座每分钟出 18 个重氢，即极速带满带，同老页面的默认） */
const MACHINES = {
  冶炼设备: [['电弧熔炉', 1], ['位面熔炉', 2], ['负熵熔炉', 3]],
  原油精炼机: [['原油精炼机', 1]],
  化工设备: [['化工厂', 1], ['量子化工厂', 2]],
  分馏塔: [['分馏塔', 30]],
  分馏塔阵列: [['分馏塔', 1]],
  粒子对撞机: [['粒子对撞机', 1]],
  制作台: [['制作台Mk.Ⅰ', 0.75], ['制作台Mk.Ⅱ', 1], ['制作台Mk.Ⅲ', 1.5], ['重组式制造台', 3]],
  研究站: [['矩阵研究站', 1], ['自演化研究站', 3]],
  射线接收塔: [['射线接收塔', 1]],
  能量枢纽: [['能量枢纽', 1]],
  太阳能板: [['太阳能板', 1]],
  弹射器: [['电磁轨道弹射器', 1]],
  发射井: [['垂直发射井', 1]],
  火力发电厂: [['火力发电厂', 1]],
  微型聚变发电站: [['微型聚变发电站', 1]],
  人造恒星: [['人造恒星', 1]],
  风力涡轮机: [['风力涡轮机', 1]],
};
const KIND_ORDER = Object.keys(MACHINES); // 工厂合计按这个顺序：从冶炼到研究站
/** 顶栏能换型号的四类 */
const PICKABLE = ['冶炼设备', '制作台', '化工设备', '研究站'];
const KIND_LABEL = { 冶炼设备: '熔炉', 原油精炼机: '原油精炼厂', 化工设备: '化工厂', 分馏塔: '分馏塔', 分馏塔阵列: '分馏塔阵列', 火力发电厂: '火力发电厂', 微型聚变发电站: '微型聚变发电站', 人造恒星: '人造恒星', 风力涡轮机: '风力涡轮机', 粒子对撞机: '粒子对撞机', 制作台: '制造台', 研究站: '研究站', 射线接收塔: '射线接收站', 能量枢纽: '能量枢纽', 弹射器: '电磁轨道弹射器', 发射井: '垂直发射井', 太阳能板: '太阳能板' };
/** 工作功率，MW（游戏数据）；喷了增产剂再乘 SPRAY 的 power */
const POWER = { 电弧熔炉: 0.36, 位面熔炉: 1.44, 负熵熔炉: 2.88, 原油精炼机: 0.96, 化工厂: 0.72, 量子化工厂: 2.16, 分馏塔: 0.72, 粒子对撞机: 12, '制作台Mk.Ⅰ': 0.27, '制作台Mk.Ⅱ': 0.54, '制作台Mk.Ⅲ': 1.08, 重组式制造台: 2.7, 矩阵研究站: 0.48, 自演化研究站: 1.92, 射线接收塔: 0, 能量枢纽: 0, 电磁轨道弹射器: 1.8, 垂直发射井: 18, 太阳能板: 0 , 火力发电厂: 0, 微型聚变发电站: 0, 人造恒星: 0 , 风力涡轮机: 0 };
/**
 * 老页面数据里和游戏、蓝图生成器叫法不同的名字：页面上写生成器的叫法（data/Vanilla.json，用户 12/11：「统一改成蓝图生成器那边的名字」），
 * 状态、链接、存档里还是老名字（不动，旧链接照旧能用）；图标按图集里的名字找
 */
const SHOWN = {
  '制作台Mk.Ⅰ': '制造台 Mk.I', '制作台Mk.Ⅱ': '制造台 Mk.II', '制作台Mk.Ⅲ': '制造台 Mk.III', 原油精炼机: '原油精炼厂', 粒子对撞机: '微型粒子对撞机', 射线接收塔: '射线接收站',
  蓝矩阵: '电磁矩阵', 红矩阵: '能量矩阵', 黄矩阵: '结构矩阵', 紫矩阵: '信息矩阵', 绿矩阵: '引力矩阵',
  '增产剂Mk.Ⅰ': '增产剂 Mk.I', '增产剂Mk.Ⅱ': '增产剂 Mk.II', '增产剂Mk.Ⅲ': '增产剂 Mk.III',
  高级石墨: '高能石墨', 粒子带宽: '粒子宽带', 卡西米尔晶片: '卡西米尔晶体', 火力发电机: '火力发电厂', 蓄电池: '蓄电器', 蓄电池满: '蓄电器（满）',
  储液灌: '储液罐', 抽水机: '抽水站', 星际物流运输机: '星际物流运输船', 反物质燃烧棒: '反物质燃料棒', 近程电浆炮: '近程电浆塔',
};
/** 生成器叫法 → 老名字（调整弹窗是和生成器共用的，传进去的是页面上的叫法，点回来再换回老名字） */
const UNSHOWN = new Map(Object.entries(SHOWN).map(([a, b]) => [b, a]));
const ICON_NAME = { 原油精炼机: '原油精炼厂', 粒子对撞机: '微型粒子对撞机', 射线接收塔: '射线接收站', 火力发电厂: '火力发电机' };
/** 没有原料的配方是从哪来的（原料卡片上的小字） */
const SOURCE = { 采矿机: '采矿', 原油萃取站: '原油萃取站', 抽水机: '抽水站', 轨道采集器: '轨道采集器', 轨道采集器2: '轨道采集器', 射线接收塔: '射线接收站', 黑雾掉落: '黑雾掉落' };
/** 增产剂（下标 = 等级）：增产多出几成、加速快几成、一个能喷几次、用电倍数（同老页面） */
const SPRAY = [
  null,
  { name: '增产剂Mk.Ⅰ', short: 'Mk.I', extra: 0.125, speed: 0.25, sprays: 12, power: 1.3 },
  { name: '增产剂Mk.Ⅱ', short: 'Mk.II', extra: 0.2, speed: 0.5, sprays: 24, power: 1.7 },
  { name: '增产剂Mk.Ⅲ', short: 'Mk.III', extra: 0.25, speed: 1, sprays: 60, power: 2.5 },
];
const BELTS = [['传送带', 360, '传送带'], ['高速传送带', 720, '高速带'], ['极速传送带', 1800, '极速带']];
/** 珍奇矿：星球上有的话，能用它的配方都换过去（左栏点）；有机晶体自己也能做，有矿就直接开采 */
const RARE = ['可燃冰', '金伯利矿石', '分形硅石', '有机晶体', '光栅石', '刺笋结晶', '单极磁石'];
/** 清单空着时给的几个常用目标 */
const QUICK = ['蓝矩阵', '红矩阵', '黄矩阵', '紫矩阵', '绿矩阵', '宇宙矩阵'];
const EPS = 1e-9;
/**
 * 「消耗」页的发射阵列：电磁轨道弹射器、垂直发射井各加一道「发射」配方（老页面数据里没有）：弹射器吃 1 个太阳帆、每台每分钟 20 个（3 秒一个），
 * 发射井吃 1 枚小型运载火箭、每台每分钟 5 枚（12 秒一枚）；只能加速（喷过的快一倍，同游戏）。选上它的目标每分钟产量就是每分钟发射多少；
 * 射线接收站加一道「收光子」配方：每台每分钟 12 个临界光子（带引力透镜，5 秒一个），120 个光子用 1 个透镜（feedN），机器类型同老页面的
 * 射线接收塔（透镜喷了增产剂光子更多、透镜不多用，见 fixGzSpeed 那段）；选上它的目标每分钟产量就是每分钟收多少光子。
 * 太阳能板加一道「太阳能环」配方（每块一圈平均 0.36 MW × 0.546，没有原料），能量枢纽加一道「放电」配方（每台 54 MW，每分钟吃 6 个蓄电器（满）），
 * 这两样每分钟产量当要多少 MW（unit 'MW'），不能喷增产剂。
 * 配方的游戏 ID 9311~9315 是本仓库自己定的，生成蓝图时带过去，蓝图生成器按弹射器阵列、发射井阵列、射线接收站阵列出图（worker/launchers.js 的 LAUNCHERS）。
 * 分馏塔（tile：消耗页那格是分馏塔，目标是重氢）加一道「分馏塔阵列」配方：氢集装 4 层流过每座塔 7200/分、分出 1%，每座每分钟 72 个重氢，
 * 只能加速（Mk.I~Mk.III 概率 1.25%、1.5%、2%，同游戏），吃掉的氢等于出的重氢；游戏 ID 115 是游戏里重氢分馏的配方，蓝图生成器按分馏塔阵列出图
 * （worker/launchers.js 的 FRAC_RECIPE）。老页面那道分馏塔配方（每座 18 个/分）照旧留着。
 * 火力发电机（火力发电厂）、微型聚变发电站、人造恒星每种燃料一道「发电」配方（9316~9323，第一道是默认；蓝图生成器按燃料发电阵列出图，
 * worker/launchers.js 的 FUEL_RECIPES、src/launch/fuel.js），每分钟产量当要多少 MW（满负荷）：火电每台 2.16 MW、烧 2.7 MW 的燃料，聚变 15 MW，
 * 人造恒星 72 MW（奇异湮灭燃料棒 144 MW）；喷增产剂照游戏：能增产的燃料只能「增产」（多发 12.5%~25%、烧得一样快，onlyExtra），
 * 反物质、奇异湮灭燃料棒只能「加速」（功率、烧燃料一起翻）。风力涡轮机加一道「风电」配方（9324，每台 0.3 MW，按风能 100% 算，没有原料；
 * 生成器左栏填星球的风能利用率，src/launch/wind.js）
 */
const LAUNCHES = [
  { key: 'g9311', item: '电磁轨道弹射器', feed: '太阳帆', gameId: 9311, kind: '弹射器', t: 3, unit: '帆/分', aria: '每分钟弹射的太阳帆' },
  { key: 'g9312', item: '垂直发射井', feed: '小型运载火箭', gameId: 9312, kind: '发射井', t: 12, unit: '枚/分', aria: '每分钟发射的火箭' },
  { key: 'g9313', item: '射线接收站', feed: '引力透镜', feedN: 1 / 120, gameId: 9313, kind: '射线接收塔', t: 5, unit: '光子/分', aria: '每分钟收的临界光子' },
  { key: 'g9314', item: '太阳能板', feed: null, gameId: 9314, kind: '太阳能板', t: 60 / (0.36 * 0.546), unit: 'MW', aria: '要多少 MW（一圈平均）', noSpray: true },
  { key: 'g9315', item: '能量枢纽', feed: '蓄电器（满）', feedN: 6 / 54, gameId: 9315, kind: '能量枢纽', t: 60 / 54, unit: 'MW', aria: '要多少 MW（放电）', noSpray: true },
  { key: 'g115', item: '重氢', tile: '分馏塔', feed: '氢', gameId: 115, kind: '分馏塔阵列', t: 60 / 72, unit: '/分', aria: '每分钟产量' },
  ...[['煤矿', 2.7], ['高级石墨', 6.75], ['精炼油', 4.5], ['氢', 9], ['液氢燃料棒', 54]].map(([feed, mj], i) => ({ key: `g${9316 + i}`, item: '火力发电机', feed, feedN: 75 / mj, gameId: 9316 + i, kind: '火力发电厂', t: 60 / 2.16, unit: 'MW', aria: '要多少 MW（满负荷）', onlyExtra: true })),
  { key: 'g9321', item: '微型聚变发电站', feed: '氘核燃料棒', feedN: 0.1, gameId: 9321, kind: '微型聚变发电站', t: 60 / 15, unit: 'MW', aria: '要多少 MW（满负荷）', onlyExtra: true },
  { key: 'g9322', item: '人造恒星', feed: '反物质燃烧棒', feedN: 1 / 120, gameId: 9322, kind: '人造恒星', t: 60 / 72, unit: 'MW', aria: '要多少 MW（满负荷）' },
  { key: 'g9323', item: '人造恒星', feed: '奇异湮灭燃料棒', feedN: 1 / 1200, gameId: 9323, kind: '人造恒星', t: 60 / 144, unit: 'MW', aria: '要多少 MW（满负荷）' },
  { key: 'g9324', item: '风力涡轮机', feed: null, gameId: 9324, kind: '风力涡轮机', t: 60 / 0.3, unit: 'MW', aria: '要多少 MW（风能 100%）', noSpray: true },
];
/** 物品 → 它的第一道（默认）阵列配方；燃料发电阵列一种建筑几道，LAUNCH_KEYS 是每种物品的全部 */
const LAUNCH_OF = new Map();
const LAUNCH_KEYS = new Map();
for (const L of LAUNCHES) {
  if (!LAUNCH_OF.has(L.item)) LAUNCH_OF.set(L.item, L);
  if (!LAUNCH_KEYS.has(L.item)) LAUNCH_KEYS.set(L.item, new Set());
  LAUNCH_KEYS.get(L.item).add(L.key);
}
const LAUNCH_BY_KEY = new Map(LAUNCHES.map((L) => [L.key, L]));
/** 消耗页能选的：电磁轨道弹射器（弹射器阵列）、垂直发射井（发射井阵列）、射线接收站（射线接收站阵列）、太阳能板（太阳能环）、能量枢纽（能量枢纽阵列）、分馏塔（分馏塔阵列，目标是重氢） */
const TILE_LAUNCH = new Map();
for (const L of LAUNCHES) if (!TILE_LAUNCH.has(L.tile ?? L.item)) TILE_LAUNCH.set(L.tile ?? L.item, L);
const CONSUME = [...TILE_LAUNCH.keys()];

let RECIPES = [];
const PRODUCERS = new Map(); // 物品 → 能做它的配方（抵消后产物里还有它的，按 data.js 的顺序，第一个是默认，同老页面的 find）
const BY_KEY = new Map();
const RARE_ALT = new Map(); // 物品 → [[珍奇, 配方]]：用珍奇做它的配方（它得是配方里出得最多的产物：可燃冰做石墨烯时顺带的氢不算）
let GAME_IDS = {}; // 物品名 → 游戏物品 ID（生成蓝图用，data.js 的 GAME_ITEM_IDS）
const ICON_AT = new Map(ICONS.map((x, i) => [x[0], i]));

/** data.js 的一条配方：原料、产物里同一种物品先抵消（同老页面的 find(name, true)）；key 存设置用（配方在 data.js 里的位置会变） */
function prepare(d) {
  const s = (d.s || []).map((x) => ({ name: x.name, n: Number(x.n) || 1 }));
  const q = (d.q || []).map((x) => ({ name: x.name, n: Number(x.n) || 1 }));
  const out = s.map((x) => ({ ...x }));
  const inp = q.map((x) => ({ ...x }));
  for (const o of out) {
    for (const i of inp) {
      if (o.name !== i.name) continue;
      const c = Math.min(o.n, i.n);
      o.n -= c;
      i.n -= c;
    }
  }
  return {
    s,
    q,
    out: out.filter((x) => x.n > EPS),
    in: inp.filter((x) => x.n > EPS),
    kind: d.m,
    t: Number(d.t) || 1,
    noExtra: d.noExtra, // 没写：能加速能增产；true：只能加速；null：都不行
    onlyExtra: !!d.onlyExtra, // 只能增产（燃料发电阵列烧能增产的燃料）
    gameId: d.gameId || 0,
    source: !q.length, // 没有原料：采矿、抽水、轨道采集、黑雾掉落……当原料
    key: d.gameId ? `g${d.gameId}` : `${d.m}:${q.map((x) => x.name).join('+')}>${s.map((x) => x.name).join('+')}`,
  };
}

/** 配方和游戏 ID：data.js 先载入，留下全局的 data、GAME_ITEM_IDS（它后半老页面的 jQuery 代码只有一个 $(function…)，index.html 把 $ 换成了空函数，不跑） */
function loadData() {
  /* global data, GAME_ITEM_IDS */
  const got = { data: typeof data === 'undefined' ? null : data, GAME_ITEM_IDS: typeof GAME_ITEM_IDS === 'undefined' ? null : GAME_ITEM_IDS };
  if (!Array.isArray(got.data)) throw new Error('dsq-data.js 没载入');
  RECIPES = got.data.map(prepare);
  for (const r of RECIPES) {
    BY_KEY.set(r.key, r);
    for (const o of r.out) {
      if (!PRODUCERS.has(o.name)) PRODUCERS.set(o.name, []);
      PRODUCERS.get(o.name).push(r);
    }
  }
  GAME_IDS = got.GAME_ITEM_IDS || {};
  for (const L of LAUNCHES) {
    const launch = prepare({ m: L.kind, t: L.t, q: L.feed ? [{ name: L.feed, n: L.feedN ?? 1 }] : [], s: [{ name: L.item, n: 1 }], noExtra: L.noSpray ? null : L.onlyExtra ? undefined : true, onlyExtra: L.onlyExtra, gameId: L.gameId });
    launch.source = false; // 太阳能环没有原料，也不是开采
    RECIPES.push(launch);
    BY_KEY.set(launch.key, launch);
    if (!PRODUCERS.has(L.item)) PRODUCERS.set(L.item, []);
    PRODUCERS.get(L.item).push(launch);
  }
  for (const [name, list] of PRODUCERS) {
    for (const r of list) {
      const rare = r.q.find((x) => RARE.includes(x.name));
      if (!rare || r.s.reduce((a, b) => (b.n > a.n ? b : a)).name !== name) continue;
      if (!RARE_ALT.has(name)) RARE_ALT.set(name, []);
      RARE_ALT.get(name).push([rare.name, r]);
    }
  }
}

// ---------- 设置（存在浏览器里，下次打开还在）：一份（顶栏的科技选项全站一份，见下面的 TECH） ----------
// 以前一个计算器能开好几页（总页面、页面 2……），12/10 去掉了（顶上那排放四个工具）。存档照旧写成 { tabs: [一页] }，旧版本的页面也读得懂

const STORE = 'dsq-calc-tabs';
const OLD_STORE = 'dsq-calc-next'; // 没分页时的旧存档：第一次打开时搬进「总页面」
// recipe：{ 物品: 配方 key | 'raw' 当原料 | 'ext' 外部供应 }；machineOf、sprayOf：{ 配方 key: 型号 / 'none' | 'speed' | 'extra' }，只记和顶栏不同的
const BASE = {
  goals: [{ name: '蓝矩阵', rate: 60 }],
  recipe: {},
  kind: { 冶炼设备: '电弧熔炉', 制作台: '制作台Mk.Ⅰ', 化工设备: '化工厂', 研究站: '矩阵研究站' },
  machineOf: {},
  spray: { level: 0, mode: 'extra' },
  sprayOf: {},
  belt: 2,
  // 左栏的珍奇矿：{ 珍奇: true 这个星球有 / false 没有 }，没写的照默认配方。新页面默认都有（新手不用先懂珍奇），没有的自己点掉；
  // 以前存下的页面照存的来（没点过的还是默认配方）
  rare: Object.fromEntries(RARE.map((n) => [n, true])),
  pick: [], // 清单里点选、要做进蓝图的物品（它用到的跟着一起做）。一开始一样都没选，两个生成按钮点不了
};
let state; // 现在的设置（commit 改设置时换成新对象）
let merged = 0; // 打开时并进来的旧页面数（以前开过好几页的，第一次打开新版时并成一页），画好以后提示一句

// 科技选项全站同步：顶栏的传送带、四类设备、增产剂（等级和喷法）存在 localStorage 的 dsphc-tech，蓝图生成器（web/src/app.js）也读写这一份。
// 哪个页面改了（这一页的哪一档、别的标签页、蓝图生成器、英文入口），每一档和别的页面马上跟着换，下次打开也照它。
// 写法照生成器的单选：传送带 '1'~'3'，设备是游戏建筑 ID（字符串），增产剂 { level: 0~3, mode }；生成器才有的几项（供电、分拣器等）这边不管
const TECH = 'dsphc-tech';
const TECH_KIND = { 冶炼设备: 'smelter', 制作台: 'assembler', 化工设备: 'chemical', 研究站: 'lab' };
const MACHINE_ID = { 电弧熔炉: 2302, 位面熔炉: 2315, 负熵熔炉: 2319, '制作台Mk.Ⅰ': 2303, '制作台Mk.Ⅱ': 2304, '制作台Mk.Ⅲ': 2305, 重组式制造台: 2318, 化工厂: 2309, 量子化工厂: 2317, 矩阵研究站: 2901, 自演化研究站: 2902 };
const SPRAY_MODES = ['extra', 'speed', 'machines', 'power'];
restore();
takeTech(readTech());
seedTech();

/** 存着的一份设置补齐成现在的样子（以后加了字段，旧设置照样能用） */
function filled(s) {
  const base = structuredClone(BASE);
  const rare = s.rare && typeof s.rare === 'object' && !Array.isArray(s.rare) ? { ...s.rare } : {};
  const pick = Array.isArray(s.pick) ? s.pick.filter((n) => typeof n === 'string') : [];
  const spray = { ...base.spray, ...s.spray };
  if (spray.mode === 'auto') spray.mode = 'machines';
  if (!['extra', 'speed', 'machines', 'power'].includes(spray.mode)) spray.mode = 'extra'; // 以前的「原料最少」（raw）删了，回全增产（Mk.Ⅲ 下两种一样）
  const out = { ...base, ...s, kind: { ...base.kind, ...s.kind }, spray, rare, pick };
  delete out.built; // 旧存档里记的生成过的蓝图（以前的供给模式），不再用
  return out;
}
function restore() {
  let pages = [];
  try {
    const saved = JSON.parse(localStorage.getItem(STORE));
    const old = saved ? null : JSON.parse(localStorage.getItem(OLD_STORE));
    if (saved && Array.isArray(saved.tabs)) pages = saved.tabs.filter((t) => t && t.state && Array.isArray(t.state.goals)).map((t) => filled(t.state));
    else if (old && Array.isArray(old.goals)) pages = [filled(old)];
  } catch {
    /* 隐私窗口、存储被禁用：照默认 */
  }
  state = pages.length ? { ...pages[0], goals: [] } : structuredClone(BASE);
  // 以前开过好几页的：别的页的目标并进第一页「总页面」，同种物品量加起来（同以前的「归档」）；设备、配方这些照第一页的
  merged = Math.max(0, pages.length - 1);
  for (const page of pages) {
    for (const g of page.goals) {
      if (page !== pages[0] && (!g.name || !(g.rate > 0))) continue;
      const same = state.goals.find((x) => x.name === g.name);
      if (page === pages[0] && (!same || LAUNCH_KEYS.get(g.name)?.has(state.recipe[g.name]))) state.goals.push(g);
      else if (same) same.rate = Number((Number(same.rate) + Number(g.rate)).toFixed(3));
      else state.goals.push({ name: g.name, rate: g.rate });
    }
  }
  if (merged) save(); // 并好就存成一页，下次打开不再并
}
function save() {
  try {
    localStorage.setItem(STORE, JSON.stringify({ tabs: [{ id: 'default', name: '总页面', state }] }));
  } catch {
    /* 存不了就算了，页面照常用 */
  }
}

function readTech() {
  try {
    const t = JSON.parse(localStorage.getItem(TECH));
    return t && typeof t === 'object' && !Array.isArray(t) ? t : {};
  } catch {
    return {};
  }
}
function writeTech(patch) {
  try {
    localStorage.setItem(TECH, JSON.stringify({ ...readTech(), ...patch }));
  } catch {
    /* 存不了就只管这一页 */
  }
}
/** 一档的顶栏 → 全站那份的写法 */
function techOf(s) {
  const t = { belt: String(s.belt + 1), spray: { level: s.spray.level, mode: s.spray.mode } };
  for (const [kind, key] of Object.entries(TECH_KIND)) if (MACHINE_ID[s.kind[kind]]) t[key] = String(MACHINE_ID[s.kind[kind]]);
  return t;
}
/** 全站那份里的几项放进一档（认不出的不管）；单独选的型号和新顶栏一样了的不用再记（同顶栏自己换型号）。有改动返回 true */
function putTech(s, t) {
  const before = JSON.stringify([s.belt, s.kind, s.spray, s.machineOf]);
  if (['1', '2', '3'].includes(t.belt)) s.belt = Number(t.belt) - 1;
  for (const [kind, key] of Object.entries(TECH_KIND)) {
    const name = MACHINES[kind].find(([n]) => String(MACHINE_ID[n]) === t[key])?.[0];
    if (!name) continue;
    s.kind[kind] = name;
    for (const k of Object.keys(s.machineOf)) if (s.machineOf[k] === name && BY_KEY.get(k)?.kind === kind) delete s.machineOf[k];
  }
  const sp = t.spray;
  if (sp && [0, 1, 2, 3].includes(sp.level)) s.spray = { level: sp.level, mode: SPRAY_MODES.includes(sp.mode) ? sp.mode : s.spray.mode };
  return JSON.stringify([s.belt, s.kind, s.spray, s.machineOf]) !== before;
}
/** 放进现在的设置；有改动返回 true */
function takeTech(t) {
  return putTech(state, t);
}
/** 全站那份里还没有的几项（第一次打开、以前的版本没存过）：照现在的记上 */
function seedTech() {
  const had = readTech();
  const miss = Object.entries(techOf(state)).filter(([k]) => !(k in had));
  if (miss.length) writeTech(Object.fromEntries(miss));
}
/** 顶栏改了：写进全站那份（别的页面收到 storage 跟着换） */
function shareTech() {
  const t = techOf(state);
  takeTech(t);
  save();
  writeTech(t);
}
// 别的页面改了：只换它改的那几项，不再写回去
addEventListener('storage', (e) => {
  if (e.key !== TECH) return;
  let was = {};
  try {
    was = JSON.parse(e.oldValue) || {};
  } catch {
    /* 以前没有 */
  }
  const now = readTech();
  const diff = Object.fromEntries(Object.keys(now).filter((k) => JSON.stringify(now[k]) !== JSON.stringify(was[k])).map((k) => [k, now[k]]));
  if (takeTech(diff)) update({ toolbar: true });
});
// 别的标签页存了设置（如蓝图生成器跳过来换了目标）：这一页在后台时重新读入，免得回来一改就把那边的覆盖掉；正看着的不动（正在改的不打断）
addEventListener('storage', (e) => {
  if (e.key !== STORE || !document.hidden) return;
  restore();
  closeMenu();
  closePills();
  update({ goals: true, toolbar: true });
});

// ---------- 计算 ----------

/** 这个物品用哪个配方做；null 是原料或外部供应 */
function sourceOf(name) {
  const pick = state.recipe[name];
  if (pick === 'raw' || pick === 'ext') return null;
  const list = PRODUCERS.get(name) || [];
  const chosen = list.find((x) => x.key === pick && !x.source);
  if (chosen) return chosen;
  // 左栏的珍奇矿（这一行没单独选配方时才管）：有的，珍奇自己能开采的直接开采、能用它做的物品换成那个配方；
  // 没有的，默认配方要用它的（如石墨烯默认用可燃冰）换成不用它的第一个配方
  const has = state.rare;
  if (has[name] === true && list.some((x) => x.source)) return null;
  const alt = (RARE_ALT.get(name) || []).find(([rare]) => has[rare] === true);
  if (alt) return alt[1];
  const r = list[0];
  if (r && !r.source && r.q.some((x) => has[x.name] === false)) {
    const other = list.find((x) => !x.source && !x.q.some((q) => has[q.name] === false));
    if (other) return other;
  }
  return r && !r.source ? r : null;
}
const isRawByNature = (name) => (PRODUCERS.get(name) || []).some((r) => r.source);
/** [型号, 速度] */
function machineOf(r) {
  const list = MACHINES[r.kind];
  if (!list) return null;
  const want = state.machineOf[r.key] || state.kind[r.kind];
  return list.find((m) => m[0] === want) || list[0];
}
/** 'speed' | 'extra' | null */
function sprayOf(r) {
  if (!state.spray.level || r.noExtra === null || !r.q.length) return null;
  let m = state.sprayOf[r.key] || (PICKING.has(state.spray.mode) ? autoMode.get(r.key) || 'extra' : state.spray.mode);
  if (m === 'extra' && r.noExtra) m = 'speed'; // 只能加速的配方按加速：游戏里这种工厂「额外产出」那档点不了
  if (m === 'speed' && r.onlyExtra) m = 'extra'; // 只能增产的（发电阵列烧能增产的燃料）按增产
  return m === 'none' ? null : m;
}

/**
 * 从目标沿选中的配方往下展开，算每组工厂每分钟做几次（x）。和老页面一样：原料、产物里同一种物品先抵消，增产剂自己也喷过；
 * 不一样的是副产物：别的配方顺带产出的先抵掉这种物品的需要，剩下的才由它自己的配方做，用不完的列进「多余的副产物」
 */
function solve() {
  const goals = state.goals.filter((g) => g.name && g.rate > 0);
  const sp = SPRAY[state.spray.level];
  const add = (map, k, v) => map.set(k, (map.get(k) || 0) + v);

  // 每种物品从哪来；每个配方一组工厂（几种物品选了同一个配方就共用一组，比如精炼油和氢都用原油精炼）
  const src = new Map();
  const runs = new Map();
  const todo = goals.map((g) => g.name).reverse();
  while (todo.length) {
    const name = todo.pop();
    if (src.has(name)) continue;
    // 喷涂用的增产剂不在这条线里做：当外部供应、不列进清单，用量照算；目标里有它才做
    const sprayOnly = sp && name === sp.name && !goals.some((g) => g.name === name);
    const r = sprayOnly ? null : sourceOf(name);
    src.set(name, r);
    if (!r) continue;
    let u = runs.get(r);
    if (!u) {
      const mode = sp ? sprayOf(r) : null;
      u = { r, by: [], mode, v: mode === 'extra' ? 1 + sp.extra : 1, a: mode === 'speed' ? 1 + sp.speed : 1, x: 0 };
      runs.set(r, u);
      for (let i = r.in.length - 1; i >= 0; i--) todo.push(r.in[i].name);
      if (mode) todo.unshift(sp.name); // 喷涂用的增产剂放到最后展开
    }
    u.by.push(name);
  }

  // 层次：目标是 0，原料比用它的那组工厂深一层；喷涂用的增产剂接在最深一层后面。有环（两个配方互相要）时最多走 40 遍
  const depth = new Map(goals.map((g) => [g.name, 0]));
  const relax = () => {
    for (let pass = 0, moved = true; moved && pass < 40; pass++) {
      moved = false;
      for (const [name, r] of src) {
        if (!r || !depth.has(name)) continue;
        const d = depth.get(name) + 1;
        for (const q of r.in) {
          if (depth.get(q.name) >= d) continue;
          depth.set(q.name, d);
          moved = true;
        }
      }
    }
  };
  relax();
  if (sp && src.has(sp.name) && !depth.has(sp.name)) {
    depth.set(sp.name, Math.max(0, ...depth.values()) + 1);
    relax();
  }
  const depthOf = (name) => depth.get(name) ?? 1e6;
  const order = [...runs.values()].sort((a, b) => Math.min(...a.by.map(depthOf)) - Math.min(...b.by.map(depthOf)));

  // 要的量 = 目标 + 下游工厂的原料 + 喷涂用的增产剂；每组工厂按「要的减去别的配方顺带产出的」最缺的那种产物定 x。
  // 一层一层往下传，几遍就稳了；增产剂喷自己这种环每圈小一截，也收得住。收不住的（别的配方顺带出的抵掉需要时会来回跳）交给 fixedPoint 直接解；
  // 它也解不出的（两个配方互相当原料、越算越大，如重整精炼配 X 射线裂解）才算不出来
  const charges = sp ? sp.sprays * (1 + sp.extra) - 1 : 1;
  const flows = () => {
    const need = new Map();
    const made = new Map();
    let sprayUse = 0;
    for (const g of goals) add(need, g.name, g.rate);
    for (const u of runs.values()) {
      const k = u.r.kind === '射线接收塔' ? 1 / u.a : 1; // 射线接收站加速的是光子，透镜照样一个用 10 分钟（同老页面的 fixGzSpeed）
      let fed = 0;
      for (const q of u.r.in) {
        add(need, q.name, q.n * u.x * k);
        fed += q.n * u.x * k;
      }
      u.sprayUse = u.mode ? fed / charges : 0; // 这组工厂每分钟喷掉多少增产剂（合计「增产剂」那栏分设备列）
      sprayUse += u.sprayUse;
      for (const o of u.r.out) add(made, o.name, o.n * u.v * u.x);
    }
    if (sprayUse) add(need, sp.name, sprayUse);
    return { need, made, sprayUse };
  };
  let bad = false;
  // 认循环（Brent）：第 1、2、4、8……轮末存一份各组的 x，之后每轮和它逐位比。下一轮的 x 只由这一轮的 x 定，
  // 逐位重复了就会永远转下去，每步挪的都不小于 1e-12、x 也都有限（不然当时就停了），照旧也是跑满轮数记 bad，
  // 所以提前收手不改结果。fixedPoint 的解不看进来时的 x，当场试和跑满再试一样；试不出时它把 x 原样放回，接着跑完，留下的数也一样
  let saved = null;
  let tried = false;
  for (let it = 0; ; it++) {
    const { need, made } = flows();
    let moved = 0;
    for (const u of order) {
      let x = 0;
      for (const name of u.by) {
        const o = u.r.out.find((y) => y.name === name);
        const others = (made.get(name) || 0) - o.n * u.v * u.x;
        x = Math.max(x, ((need.get(name) || 0) - others) / (o.n * u.v));
      }
      moved = Math.max(moved, Math.abs(x - u.x) / (1 + Math.abs(x)));
      u.x = x;
    }
    if (moved < 1e-12) break;
    if (it > 400 || order.some((u) => !(u.x < 1e12))) {
      bad = true;
      break;
    }
    if (tried) continue;
    if (saved) {
      let j = order.length - 1; // 从后往前比：靠近原料的几组最后才稳，头几项先比不出不同
      while (j >= 0 && Object.is(order[j].x, saved[j])) j--;
      if (j < 0) {
        if (plainOnly) {
          bad = true;
          break;
        }
        tried = true;
        if (fixedPoint(order, goals, sp, charges, flows)) break;
      }
    }
    if (it > 0 && (it & (it - 1)) === 0) saved = order.map((u) => u.x);
  }
  if (bad && !plainOnly && !tried && fixedPoint(order, goals, sp, charges, flows)) bad = false;
  const { need, made, sprayUse } = flows();

  for (const u of runs.values()) {
    u.machine = machineOf(u.r);
    u.count = u.machine ? (u.x * u.r.t) / 60 / (u.machine[1] * u.a) : 0;
  }
  // 清单的行：自己生产的物品，按层次排，同一层按游戏物品面板的顺序；自己改成外部供应的（本来能做）也留一行，好改回来
  const rows = [];
  for (const [name, r] of src) {
    if (!r) {
      const pick = state.recipe[name];
      if ((pick === 'ext' || pick === 'raw') && (PRODUCERS.get(name) || []).some((x) => !x.source)) {
        const n = need.get(name) || 0;
        rows.push({ name, r: null, u: null, need: n, other: Math.min(n, made.get(name) || 0), goal: goals.some((g) => g.name === name), ext: true });
      }
      continue;
    }
    const u = runs.get(r);
    const own = u.r.out.find((y) => y.name === name).n * u.v * u.x;
    rows.push({ name, r, u, need: need.get(name) || 0, other: Math.max(0, (made.get(name) || 0) - own), goal: goals.some((g) => g.name === name) });
  }
  const grid = (name) => ICON_AT.get(name) ?? 1e6;
  rows.sort((a, b) => depthOf(a.name) - depthOf(b.name) || grid(a.name) - grid(b.name));
  for (const row of rows) {
    if (!row.u) continue;
    row.first = !row.u.leader;
    row.u.leader ||= row.name; // 一组工厂只在第一行写台数
  }
  // 用在哪（悬停物品名时的提示）
  const usedBy = new Map();
  for (const u of runs.values()) for (const q of u.r.in) usedBy.set(q.name, [...(usedBy.get(q.name) || []), u.leader]);
  if (sprayUse) usedBy.set(sp.name, [...(usedBy.get(sp.name) || []), '喷涂']);
  // 原料与外部供应、多余的副产物
  const raw = [];
  for (const [name, r] of src) {
    if (r) continue;
    const n = need.get(name) || 0;
    const m = made.get(name) || 0;
    raw.push({ name, need: n, other: Math.min(n, m), bring: Math.max(0, n - m), ext: state.recipe[name] === 'ext' || !isRawByNature(name) });
  }
  raw.sort((a, b) => b.bring - a.bring);
  const surplus = [];
  for (const [name, m] of made) {
    const n = need.get(name) || 0;
    if (m - n <= 1e-6 * Math.max(1, m)) continue;
    // 哪几组工厂顺带出来的：写那组工厂做的别的东西（精炼油和氢共用一组时，多出来的氢写「做精炼油时」）
    const from = [...runs.values()].filter((u) => u.x > EPS && u.r.out.some((o) => o.name === name)).flatMap((u) => u.by.filter((b) => b !== name));
    surplus.push({ name, amount: m - n, from: [...new Set(from)] });
  }
  // 工厂合计、用电（按台数向上取整、满负荷算，喷了增产剂乘用电倍数）
  const fleet = new Map();
  const powerBy = new Map(); // 每种设备用多少电（合计「用电」那栏分设备列）
  const sprayBy = new Map(); // 每种设备每分钟喷掉多少增产剂（「增产剂」那栏）
  let power = 0;
  const units = [...runs.values()].filter((u) => u.machine && u.count > 1e-6);
  units.sort((a, b) => KIND_ORDER.indexOf(a.r.kind) - KIND_ORDER.indexOf(b.r.kind) || MACHINES[a.r.kind].findIndex((m) => m === a.machine) - MACHINES[b.r.kind].findIndex((m) => m === b.machine));
  for (const u of units) {
    const n = Math.ceil(u.count - 1e-6);
    const w = n * (POWER[u.machine[0]] || 0) * (u.mode ? sp.power : 1);
    add(fleet, u.machine[0], n);
    add(powerBy, u.machine[0], w);
    if (u.sprayUse > EPS) add(sprayBy, u.machine[0], u.sprayUse);
    power += w;
  }
  // src：每种物品从哪来（配方或 null）
  return { goals, sp, rows, raw, surplus, fleet, powerBy, sprayBy, power, sprayUse, usedBy, runs, bad, src };
}

/**
 * solve() 收不住时的后备：直接解同一组方程 x = max(0, 这组管的每种物品（要的 − 别的配方顺带出的）÷ 自己每次出的量)。
 * 策略迭代：先定每组由哪一项顶着（不开工，或它管的某一种物品），照这个定法解线性方程组（那种物品正好够：出的 = 要的），
 * 再按解出的 x 用页面那条更新式重新定，定法不变就是不动点。几项并列时不换，免得在并列的几项间打转。
 * 解不唯一或无解（方程组奇异）、x 为负、定法转回见过的、轮数到顶、代回去对不上，都放弃，不挑解。
 * 解出来就把各组的 x 写进去、返回 true；放弃时各组的 x 原样留着
 */
function fixedPoint(order, goals, sp, charges, flows) {
  const n = order.length;
  const keep = order.map((u) => u.x);
  const goal = new Map();
  for (const g of goals) goal.set(g.name, (goal.get(g.name) || 0) + g.rate);
  // 每种物品的净产出（出的 − 要的，不含目标）对各组 x 的系数，同 flows()
  const coef = new Map();
  const row = (name) => coef.get(name) || coef.set(name, new Array(n).fill(0)).get(name);
  order.forEach((u, j) => {
    const k = u.r.kind === '射线接收塔' ? 1 / u.a : 1;
    let fed = 0;
    for (const q of u.r.in) {
      row(q.name)[j] -= q.n * k;
      fed += q.n * k;
    }
    if (u.mode) row(sp.name)[j] -= fed / charges;
    for (const o of u.r.out) row(o.name)[j] += o.n * u.v;
  });
  // 有得选的组：管两种以上物品，或者它管的物品别的组也出。其余的组只管一种、又只有它出，要的不会是负数，
  // max(0, ·) 不起作用，永远由那种物品顶着（它解出负数只是别的组定法不对带出来的，跟着关掉会来回转）
  const makers = new Map();
  for (const u of order) for (const o of u.r.out) makers.set(o.name, (makers.get(o.name) || 0) + 1);
  const free = order.map((u) => u.by.length > 1 || u.by.some((name) => makers.get(name) > 1));
  // 页面那条更新式走一步：每组各项的值，[0] 是不开工；mags 是每一项相减前的量级（舍入噪声跟着它走，比大小时的容差按它算）
  let mags = null;
  const step = (x) => {
    order.forEach((u, j) => (u.x = x[j]));
    const { need, made } = flows();
    const term = (u, name, f) => {
      const own = u.r.out.find((y) => y.name === name).n * u.v;
      return f(need.get(name) || 0, made.get(name) || 0, own) / own;
    };
    mags = order.map((u, j) => [0, ...u.by.map((name) => term(u, name, (a, b, own) => a + b + own * Math.abs(x[j])))]);
    return order.map((u, j) => [0, ...u.by.map((name) => term(u, name, (a, b, own) => a - (b - own * x[j])))]);
  };
  // 列主元高斯消元；奇异返回 null。不开工的组直接写 0（消元剩下的噪声会在正好抵完的物品上带偏定法）
  const linear = (pick) => {
    const m = order.map((u, j) => {
      const r = pick[j] ? [...row(u.by[pick[j] - 1])] : new Array(n).fill(0);
      if (!pick[j]) r[j] = 1;
      r.push(pick[j] ? goal.get(u.by[pick[j] - 1]) || 0 : 0);
      return r;
    });
    let scale = 0;
    for (const r of m) for (let c = 0; c < n; c++) scale = Math.max(scale, Math.abs(r[c]));
    for (let c = 0; c < n; c++) {
      let p = c;
      for (let r = c + 1; r < n; r++) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r;
      if (!(Math.abs(m[p][c]) > 1e-12 * scale)) return null;
      [m[c], m[p]] = [m[p], m[c]];
      for (let r = c + 1; r < n; r++) {
        const f = m[r][c] / m[c][c];
        if (f) for (let k = c; k <= n; k++) m[r][k] -= f * m[c][k];
      }
    }
    const x = new Array(n).fill(0);
    for (let c = n - 1; c >= 0; c--) {
      let s = m[c][n];
      for (let k = c + 1; k < n; k++) s -= m[c][k] * x[k];
      x[c] = s / m[c][c];
    }
    return x.map((v, j) => (pick[j] ? v : 0));
  };
  // 从「每组都由它管的第一种物品顶着」出发（从都不开工出发，副产物一圈圈抵来抵去时会转回原处）
  let pick = new Array(n).fill(1);
  let x = linear(pick);
  let done = false;
  const seen = new Set([pick.join()]);
  for (let round = 0; x && round < 100; round++) {
    const vals = step(x);
    const tol = (j, m) => 1e-12 * (1 + Math.abs(vals[j][m]) + mags[j][m]);
    const next = pick.map((p, j) => {
      if (!free[j]) return p;
      let best = p;
      for (let m = 0; m < vals[j].length; m++) if (vals[j][m] > vals[j][best] + tol(j, best) + tol(j, m)) best = m;
      return best;
    });
    if (next.every((p, j) => p === pick[j])) {
      done = true;
      break;
    }
    const sig = next.join();
    if (seen.has(sig)) break;
    seen.add(sig);
    pick = next;
    x = linear(pick);
  }
  if (done) {
    const top = Math.max(0, ...x.map(Math.abs));
    if (x.every((v) => Number.isFinite(v) && v > -1e-9 * (1 + top))) {
      x = x.map((v) => Math.max(0, v));
      const vals = step(x);
      if (vals.every((v, j) => Math.abs(Math.max(...v) - x[j]) / (1 + Math.abs(Math.max(...v))) <= 1e-9)) return true;
    }
  }
  order.forEach((u, j) => (u.x = keep[j]));
  return false;
}

/**
 * 顶栏增产剂的几种喷法：extra 全增产、speed 全加速（同以前），machines 设备最少、power 用电最少（这两种每组工厂自己挑）。
 * 自己挑的：从全增产出发，一组一组换到别的档，合计少了就留下，直到换哪组都不再少（比台数、用电，都不取整）。
 * 最后照整台和满负荷用电比菜单里的四种，算上自己改过的行，打平不换。
 * 规律（Mk.Ⅲ 设备最少）：上游所有工厂加起来超过这一级不喷时台数的 1.5 倍就增产（Mk.Ⅱ 1 倍、Mk.Ⅰ 0.8 倍），所以靠近原矿的多是加速。
 * 不算采矿机，原矿当白给
 */
const WAYS = ['machines', 'power', 'extra', 'speed']; // 菜单里的顺序：按目标挑的两种在上，按规则喷的两种在下，中间一条分隔
const PICKING = new Set(['machines', 'power']);
let autoMode = new Map(); // 现在这一页挑好的：配方 key → 'speed' | 'extra' | 'none'
const picksCache = new Map();
let plainOnly = false; // 挑喷法的头一遍：solve() 不走后备 fixedPoint
function picksFor(s) {
  const way = s.spray.mode;
  const goals = s.goals.filter((g) => g.name && g.rate > 0);
  if (!s.spray.level || !PICKING.has(way) || !goals.length) return new Map();
  // 只缓存按比例挑的方案。各组取整后，改产量或单行喷法都可能换赢家。
  const machines = byRatio(s, goals, 'machines'), power = byRatio(s, goals, 'power');
  const speed = new Map([...machines.keys()].map((k) => [k, 'speed']));
  let best = way === 'machines' ? machines : power, min = Infinity;
  for (const picks of [best, way === 'machines' ? power : machines, new Map(), speed]) {
    const res = solveWith(s, picks);
    if (res.bad) continue;
    const n = way === 'machines' ? totalsOf(res).units : res.power;
    if (n < min * (1 - 1e-9)) { best = picks; min = n; }
  }
  return best;
}
function byRatio(s, goals, way) {
  const sig = JSON.stringify([way, s.spray.level, goals.map((g) => [g.name, g.rate / goals[0].rate]), s.recipe, s.kind, s.machineOf, s.rare]);
  let picks = picksCache.get(sig);
  if (picks) return picks;
  const keepState = state;
  const keepMode = autoMode;
  state = { ...s, sprayOf: {} };
  try {
    const sp = SPRAY[s.spray.level];
    const score = () => {
      const res = solve();
      let n = 0;
      for (const u of res.runs.values()) if (u.machine) n += way === 'power' ? u.count * (POWER[u.machine[0]] || 0) * (u.mode ? sp.power : 1) : u.count;
      return { res, n: res.bad ? Infinity : n };
    };
    // 每组能换的档：设备最少只在增产、加速里挑；用电最少三档都试（只能增产的燃料发电阵列只在增产、不喷里挑）
    const options = (r) => ({ machines: r.noExtra || r.onlyExtra ? [] : ['extra', 'speed'], power: r.noExtra ? ['speed', 'none'] : r.onlyExtra ? ['extra', 'none'] : ['extra', 'speed', 'none'] })[way];
    // 先只认迭代收得住的组合挑一遍，挑得出就用它；一个都收不住才让后备解出来的组合也参加、重挑一遍
    for (const plain of [true, false]) {
      plainOnly = plain;
      picks = autoMode = new Map();
      let cur = score();
      const rows = [...cur.res.runs.values()].filter((u) => u.mode && options(u.r).length > 1).map((u) => [u.r.key, options(u.r)]);
      for (const [k, o] of rows) picks.set(k, o[0]);
      if (rows.length) cur = score();
      for (let pass = 0, moved = true; moved && pass < 20; pass++) {
        moved = false;
        for (const [k, o] of rows) {
          let best = picks.get(k);
          for (const m of o) {
            if (m === best) continue;
            picks.set(k, m);
            const t = score();
            if (t.n < cur.n * (1 - 1e-9)) {
              cur = t;
              best = m;
              moved = true;
            }
          }
          picks.set(k, best);
        }
      }
      if (cur.n < Infinity) break;
    }
  } finally {
    plainOnly = false;
    state = keepState;
    autoMode = keepMode;
  }
  picksCache.set(sig, picks);
  if (picksCache.size > 40) picksCache.delete(picksCache.keys().next().value);
  return picks;
}
function pickAuto() {
  autoMode = picksFor(state);
}
/** 一份结果的合计：台数（同合计，各组取整加起来）、用电 MW、原料每分钟加起来、增产剂每分钟 */
function totalsOf(res) {
  let units = 0;
  for (const n of res.fleet.values()) units += n;
  return { units, power: res.power, raw: res.raw.reduce((a, x) => a + x.bring, 0), spray: res.sprayUse };
}
/** 换一份设置算整条线（算完换回来）；keepPicks：自己挑的那几行沿用这一页现在挑的 */
function trial(s, keepPicks = false) {
  return solveWith(s, keepPicks ? autoMode : picksFor(s));
}
function solveWith(s, picks) {
  const keepState = state;
  const keepMode = autoMode;
  try {
    autoMode = picks;
    state = s;
    return solve();
  } finally {
    state = keepState;
    autoMode = keepMode;
  }
}

// ---------- 画页面 ----------

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const shown = (name) => SHOWN[name] || name;
/** 设备的量词：熔炉、制造台论「台」，别的（化工厂、研究站、精炼厂、对撞机……）论「座」 */
const unitOf = (kind) => (kind === '冶炼设备' || kind === '制作台' || kind === '弹射器' || kind === '发射井' || kind === '能量枢纽' ? '台' : kind === '太阳能板' ? '块' : '座');
/** 这个目标是不是发射阵列（消耗页选的）：每分钟产量是每分钟弹射的太阳帆（发射的火箭、收的临界光子） */
const isLaunch = (g) => !!LAUNCH_KEYS.get(g.name)?.has(state.recipe[g.name]);
/** 能改的数（每分钟、数量）：输入框按字数宽，不留一大截空，给名字让地方 */
const fitWidth = (text) => `width: calc(${String(text).length}ch + 10px)`;
/** 数字：100 以上留一位小数，1 以上两位，再小三位，末尾的 0 去掉 */
function num(v) {
  const a = Math.abs(v);
  const d = a >= 100 ? 1 : a >= 1 ? 2 : 3;
  return Number(v.toFixed(d)).toLocaleString('zh-CN', { maximumFractionDigits: d });
}
/** 图标：图集里的一格；图集里没有的写名字的头一个字 */
function ic(name, cls = '', tip = false) {
  const i = ICON_AT.get(ICON_NAME[name] || name);
  const t = tip ? ` title="${esc(shown(name))}"` : ' aria-hidden="true"';
  if (i == null) return `<i class="ic none ${cls}"${t}>${esc(shown(name).slice(0, 1))}</i>`;
  return `<i class="ic ${cls}" style="--x:${i % ICON_COLS};--y:${Math.floor(i / ICON_COLS)}"${t}></i>`;
}
/** 物品格：图标放在小方格里（sm 小一号；ext 外部供应，虚线格） */
const ibox = (name, cls = '') => `<span class="ibox${cls ? ` ${cls}` : ''}">${ic(name, cls.includes('sm') ? 's24' : 's28')}</span>`;
const X_ICON = '<i class="ico i-x" aria-hidden="true"></i>';

/** 目标每分钟框的宽：手机上框跟着字数变宽（css 的 --w），数字和「/分」并排不叠 */
const rateW = (v) => `--w: ${Math.min(Math.max(String(v).length, 2), 8)}ch`;
function renderGoals() {
  $('#goals').innerHTML = state.goals
    .map(
      (g, i) => `<li class="goal${isLaunch(g) ? ' launch' : ''}">
  <button class="target-btn" type="button" data-act="pick" data-i="${i}" title="${esc(shown(g.name))}（点击换一种）">${ibox(g.name)}<span class="pick-name">${esc(shown(g.name))}</span></button>
  <label class="rate"><input type="number" min="0" step="any" inputmode="decimal" value="${g.rate || ''}" data-i="${i}" style="${rateW(g.rate || '')}" aria-label="${isLaunch(g) ? `${esc(shown(g.name))}${LAUNCH_OF.get(g.name).aria}` : `${esc(shown(g.name))}每分钟产量`}"><span aria-hidden="true">${isLaunch(g) ? LAUNCH_OF.get(g.name).unit : '/分'}</span></label>
  <button class="rm" type="button" data-act="rm-goal" data-i="${i}" aria-label="移除${esc(shown(g.name))}">${X_ICON}</button>
</li>`,
    )
    .join('');
}

/**
 * 左栏「外部供应」（同蓝图生成器的左栏）：设成外部供应（或当原料）的物品，后面跟这条线在用的珍奇矿（「X：珍奇矿」），× 都是改回去；
 * 最后是用得上、还没开的珍奇矿，虚线，点一下用上（同「调整」弹窗右边那一列的卡）。res 没给（配方还没载入）时只列外部供应的
 */
function renderExt(res) {
  const list = Object.keys(state.recipe).filter((n) => state.recipe[n] === 'ext' || state.recipe[n] === 'raw');
  const rare = res ? rareList(res).filter((n) => !list.includes(n)) : [];
  $('#ext').innerHTML = list
    .map((n) => `<li class="chip">${ic(n, 's18')}${esc(shown(n))}<button type="button" data-act="ext-rm" data-item="${esc(n)}" title="改回自己生产" aria-label="${esc(shown(n))}改回自己生产">${X_ICON}</button></li>`)
    .concat(rare.filter((n) => rareInUse(res, n)).map((n) => `<li class="chip">${ic(n, 's18')}${esc(shown(n))}<button type="button" data-act="rare-off" data-item="${esc(n)}" title="这个星球没有：用它的配方换成别的" aria-label="${esc(shown(n))}：这个星球没有">${X_ICON}</button></li>`))
    .concat(rare.filter((n) => !rareInUse(res, n)).map((n) => `<li><button class="rare" type="button" data-act="rare" data-item="${esc(n)}" aria-pressed="false" title="${esc(shown(n))}：这个星球有的话点一下就用上">${ic(n, 's18')}${esc(shown(n))}</button></li>`))
    .join('');
}

/** 这条线现在用着这种珍奇矿（当原料运进来、开采） */
const rareInUse = (res, rare) => res.src.has(rare) && !res.src.get(rare);

/** 这条线用着的、用得上还没用的珍奇矿（外部供应弹窗右边一列各一张卡，左栏各一块：用着的实线、没用的虚线） */
function rareList(res) {
  return RARE.filter((rare) => {
    if (rareInUse(res, rare)) return true;
    for (const [name, r] of res.src) {
      if (name === rare && r) return true; // 有机晶体这条线在自己做：有矿就能直接开采
      if (r && state.recipe[name] === undefined && (RARE_ALT.get(name) || []).some(([x, alt]) => x === rare && alt !== r)) return true;
    }
    return false;
  });
}
/** 这条线里用这种珍奇矿的物品：配方要它的，和开了它就换成用它的配方的 */
function rareUsers(res, rare) {
  const out = [];
  for (const [name, r] of res.src) {
    if (!r) continue;
    if (r.in.some((q) => q.name === rare) || (state.recipe[name] === undefined && (RARE_ALT.get(name) || []).some(([x, alt]) => x === rare && alt !== r))) out.push(name);
  }
  return out;
}
/** 开 / 关一种珍奇矿（这个星球有 / 没有）；关掉时清单里自己选了用它的配方、把它设成外部供应的也改回默认（默认会挑不用它的） */
function setRare(rare, on) {
  state.rare[rare] = on;
  if (on) return;
  for (const [name, pick] of Object.entries(state.recipe)) if ((name === rare && (pick === 'ext' || pick === 'raw')) || BY_KEY.get(pick)?.in.some((q) => q.name === rare)) delete state.recipe[name];
}

const menuItem = (act, v, on, face, note = '', off = false) =>
  `<button class="menu-item" type="button" role="menuitemradio" aria-checked="${on}" data-act="${act}" data-v="${esc(v)}"${off ? ' disabled' : ''}>${face}${note ? `<span class="menu-note">${note}</span>` : ''}</button>`;
const pill = (face, items) => `<div class="pill-wrap"><button class="pill" type="button" aria-haspopup="menu">${face}</button><div class="pill-menu" role="menu">${items.join('')}</div></div>`;

/** 科技：一档一起换传送带和四类设备（同蓝图生成器 web/src/app.js 的 TUNES，计算器没有分拣器、物流站、电力；增产剂不动）。只在手机上出 */
const TUNES = [
  { label: '低科技', note: '普通传送带、Mk.I 制造台', belt: 0, kind: { 冶炼设备: '电弧熔炉', 制作台: '制作台Mk.Ⅰ', 化工设备: '化工厂', 研究站: '矩阵研究站' } },
  { label: '中科技', note: '高速传送带、Mk.II 制造台', belt: 1, kind: { 冶炼设备: '电弧熔炉', 制作台: '制作台Mk.Ⅱ', 化工设备: '化工厂', 研究站: '矩阵研究站' } },
  { label: '高科技', note: '极速传送带、Mk.III 制造台', belt: 2, kind: { 冶炼设备: '位面熔炉', 制作台: '制作台Mk.Ⅲ', 化工设备: '量子化工厂', 研究站: '矩阵研究站' } },
  { label: '高科技（黑雾）', note: '负熵熔炉、重组式制造台', belt: 2, kind: { 冶炼设备: '负熵熔炉', 制作台: '重组式制造台', 化工设备: '量子化工厂', 研究站: '自演化研究站' } },
];
const TUNE_ICON = '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M2 4.5h6.5M12.5 4.5H14M2 11.5h2.5M8.5 11.5H14"/><circle cx="10.5" cy="4.5" r="2"/><circle cx="6.5" cy="11.5" r="2"/></svg>';
const tuneNow = () => TUNES.findIndex((t) => t.belt === state.belt && Object.entries(t.kind).every(([k, n]) => state.kind[k] === n));
/** 换成一档科技：和在顶栏一个个选一样（同型号的单独设置不用再记） */
function applyTune(t) {
  state.belt = t.belt;
  for (const [kind, name] of Object.entries(t.kind)) {
    if (!MACHINES[kind]?.some(([m]) => m === name)) continue;
    state.kind[kind] = name;
    for (const k of Object.keys(state.machineOf)) if (state.machineOf[k] === name && BY_KEY.get(k)?.kind === kind) delete state.machineOf[k];
  }
}

function renderToolbar() {
  const pills = [];
  const tune = tuneNow();
  pills.push(pill(`<span class="tune-ico" aria-hidden="true">${TUNE_ICON}</span>科技`, ['<div class="menu-head">一键换设备（增产剂不动）</div>', ...TUNES.map((t, i) => menuItem('tune', i, i === tune, t.label, t.note))]).replace('class="pill-wrap"', 'class="pill-wrap tune-wrap"'));
  const b = BELTS[state.belt];
  pills.push(pill(`${ic(b[0], 's18')}${b[0]}`, BELTS.map(([n, rate], i) => menuItem('belt', i, i === state.belt, `${ic(n, 's18')}${n}`, `${rate}/分`))));
  for (const kind of PICKABLE) {
    const cur = state.kind[kind];
    pills.push(pill(`${ic(cur, 's18')}${shown(cur)}`, MACHINES[kind].map(([n, s]) => menuItem('kind', `${kind}|${n}`, n === cur, `${ic(n, 's18')}${shown(n)}`, `速度 ×${s}`))));
  }
  // 增产剂：上面一排选等级，下面「怎么喷」比几种喷法整条线的台数、用电、原料（fillWays 算好了画上去）
  const sp = SPRAY[state.spray.level];
  const items = [
    `<div class="levels" role="group" aria-label="增产剂等级">${[0, 1, 2, 3].map((l) => `<button class="lv" type="button" data-act="spray-level" data-v="${l}" aria-pressed="${state.spray.level === l}">${l ? `${ic(SPRAY[l].name, 's18')}${SPRAY[l].short}` : '不喷'}</button>`).join('')}</div>`,
    '<div class="ways" id="ways"></div>',
  ];
  const face = sp ? `${ic(sp.name, 's18')}${sp.short} ${wayFace(state.spray.mode)}` : `${ic('增产剂Mk.Ⅰ', 's18 off')}<span class="pill-key">不喷增产剂</span>`;
  pills.push(pill(face, items).replace('class="pill-wrap"', 'class="pill-wrap spray-wrap"'));
  const open = !!document.querySelector('.spray-wrap.open');
  $('#toolbar').innerHTML = pills.join('');
  if (open) $('.spray-wrap').classList.add('open');
  fitPills();
  waysDrawn = '';
  waysLevel = state.spray.level || 3;
  fillWays();
}
/** 顶栏上写的（增产、加速同以前）；「怎么喷」里写的；那一行的小字 */
const wayFace = (w) => ({ extra: '增产', speed: '加速', machines: '设备最少', power: '用电最少' })[w] || '增产';
const wayName = (w) => ({ extra: '全增产', speed: '全加速', machines: '设备最少', power: '用电最少' })[w];
// 标题说了目标，小字只说每行怎么挑（一行写得下）
const wayNote = (w) =>
  ({
    extra: '只能加速的照样加速',
    speed: '原料和不喷一样',
    machines: '靠近原矿的加速，越往后越增产', // 照挑出来的规律（见 picksFor 上面）
    power: '每行挑增产、加速或不喷',
  })[w];
/** 按目标挑的那几种，各自比的是哪一栏（菜单里那一格加粗） */
const WAY_GOAL = { machines: 'units', power: 'power' };

/**
 * 顶栏「怎么喷」：每种喷法换上去整条线算一遍（自己挑的几种要先挑，大线约 0.1 秒）。改了设置以后空下来再算，打开菜单时还没算就马上算
 */
let waysLevel = 3; // 「怎么喷」比的是哪一级：顶栏选的，不喷时按 Mk.Ⅲ 比（点一种喷法就换成 Mk.Ⅲ）
let waysDrawn = '';
let waysTimer = 0;
const waysCache = new Map();
function fillWays(now = false) {
  clearTimeout(waysTimer);
  if (!now) {
    waysTimer = setTimeout(() => fillWays(true), 300);
    return;
  }
  const box = $('#ways');
  if (!box || !RECIPES.length) return;
  const L = waysLevel;
  const goals = state.goals.filter((g) => g.name && g.rate > 0);
  const sig = JSON.stringify([L, goals, state.recipe, state.kind, state.machineOf, state.sprayOf, state.rare]);
  let vals = waysCache.get(sig);
  if (!vals && goals.length) {
    vals = Object.fromEntries(WAYS.map((w) => [w, totalsOf(trial({ ...state, spray: { level: L, mode: w } }))]));
    waysCache.set(sig, vals);
    if (waysCache.size > 12) waysCache.delete(waysCache.keys().next().value);
  }
  const drawn = `${sig}|${state.spray.level}|${state.spray.mode}`;
  if (waysDrawn === drawn) return;
  waysDrawn = drawn;
  // 上千的不要小数，几行好比；按目标挑的那几行，自己比的那一栏加粗（选上哪行看底色和勾）
  const cell = (w, k) => {
    const v = vals?.[w][k];
    const text = v == null ? '—' : k === 'units' ? String(v) : v >= 1000 ? num(Math.round(v)) : num(v);
    return `<span class="way-n${WAY_GOAL[w] === k ? ' own' : ''}">${text}</span>`;
  };
  const row = (w) => `<button class="menu-item way" type="button" role="menuitemradio" aria-checked="${state.spray.level === L && state.spray.mode === w}" data-act="spray-way" data-v="${w}" data-l="${L}"><span class="way-t">${wayName(w)}<small>${wayNote(w)}</small></span>${cell(w, 'units')}${cell(w, 'power')}${cell(w, 'raw')}</button>`;
  box.innerHTML =
    `<span class="ways-h">怎么喷（${SPRAY[L].short}）</span><span class="ways-h">设备</span><span class="ways-h">用电 MW</span><span class="ways-h">原料/分</span><span></span>` +
    WAYS.filter((w) => PICKING.has(w)).map(row).join('') +
    '<span class="ways-sep" role="separator"></span>' +
    WAYS.filter((w) => !PICKING.has(w)).map(row).join('');
  settle();
  fitPills(); // 填了数菜单变宽，重新看往哪边展开
}
/** 顶栏下拉往右展开放不下（靠右的几个、窄屏换行后）就改成往左展开；那样左边又出了屏幕（手机上的增产剂菜单）就往右挪回来 */
function fitPills() {
  settle();
  const max = document.documentElement.clientWidth - 8;
  for (const w of document.querySelectorAll('.pill-wrap')) {
    const m = w.querySelector('.pill-menu');
    w.classList.remove('flip');
    m.style.cssText = 'display: block; visibility: hidden';
    if (m.getBoundingClientRect().right > max) w.classList.add('flip');
    const over = 8 - m.getBoundingClientRect().left;
    m.style.cssText = over > 0 ? `right: ${-over}px` : '';
  }
}

/** 原料 → 产物 · 时间（照 data.js 原样，不抵消，和游戏里写的一样） */
function recipeHtml(r) {
  const io = (x) => `<span class="io">${ic(x.name, 's22', true)}<sub>${num(x.n)}</sub></span>`;
  return `${r.q.map(io).join('')}<i class="ico to" aria-hidden="true"></i>${r.s.map(io).join('')}<span class="sec">${num(r.t)} 秒</span>`;
}

function fabHtml(u) {
  if (u.count < 1e-6) return '<span class="same"><span class="long">不用建，副产的已经够了</span><span class="short">不用建</span></span>';
  const m = u.machine[0];
  const n = Math.ceil(u.count - 1e-6);
  const exact = Math.abs(u.count - Math.round(u.count)) > 1e-6 ? `<small>${num(u.count)}</small>` : '';
  const many = MACHINES[u.r.kind].length > 1;
  // 台数能改（同每分钟）：改成多少，所有目标按同一个比例跟着变，让这一组正好是这么多台
  const edit = `<input class="n n-edit" type="number" min="0" step="any" inputmode="decimal" value="${n}" style="${fitWidth(n)}" data-key="${esc(u.r.key)}" title="改台数，目标按比例跟着变（精确 ${u.count.toFixed(3)} 台）" aria-label="${esc(shown(m))}台数，改了目标按比例跟着变">`;
  // 设备和台数一栏：设备靠左、台数靠右（同物品和每分钟）
  return `<div class="fab"><button class="cell${state.machineOf[u.r.key] ? ' changed' : ''}" type="button" data-act="machine" data-key="${esc(u.r.key)}"${many ? ' title="这一行换一种型号"' : ' disabled'}>${ic(m, 's24')}<span class="lbl">${shown(m)}</span></button><span class="count">${edit}<span class="u">${unitOf(u.r.kind)}</span>${exact}</span></div>`;
}

/**
 * 每行的增产剂：等级图标（点开换整张表的等级）＋ 无 / 增产 / 加速 三个并排。亮的是这一行现在的档（不喷增产剂时都停在「无」）；
 * 和顶栏的喷法给它的不一样（单独选过）的描一圈，再点一下改回跟顶栏。指着哪个，提示换上它整条线跟着变多少
 */
function sprayHtml(u, first = true) {
  if (u.r.noExtra === null || !u.r.q.length) return '<span class="same">—</span>';
  // 右头写这一组每分钟喷掉多少增产剂（同一组设备只写在第一行；不喷的不写）
  const use = first && u.sprayUse > EPS ? `<span class="spray-n" title="这一组每分钟喷掉的增产剂">${num(u.sprayUse)}<span class="u">/分</span></span>` : '';
  const sp = SPRAY[state.spray.level];
  const cur = u.mode || 'none';
  const key = esc(u.r.key);
  const seg = (v, label, off = false, why = '这个配方不能增产') => `<button class="seg-b" type="button" role="radio" aria-checked="${cur === v}" data-act="row-spray" data-key="${key}" data-v="${v}"${off ? ` disabled title="${why}"` : ''}>${label}</button>`;
  const lv = sp
    ? `<button class="lv-pick" type="button" data-act="level" title="${esc(shown(sp.name))}，点开换等级（整张表一起换）">${ic(sp.name, 's18')}</button>`
    : `<button class="lv-pick" type="button" data-act="level" title="不喷增产剂，点开选等级（整张表一起换）">${ic(SPRAY[3].name, 's18 off')}</button>`;
  // 手机：一个下拉格（图标 + 这一行的档），点开选 无 / 增产 / 加速 和等级（openMenu 的 spray）；不喷时点开直接选等级
  const face = sp ? { none: '无', extra: '增产', speed: '加速' }[cur] : '不喷';
  const pickCell = `<button class="cell spray-pick${!sp || cur === 'none' ? ' none' : ''}" type="button" data-act="spray-menu" data-key="${key}">${ic(sp ? sp.name : SPRAY[3].name, sp ? 's18' : 's18 off')}<span>${face}</span></button>`;
  return `<div class="spray-row"><div class="spray-ctl">${pickCell}${lv}<div class="seg${sp && state.sprayOf[u.r.key] ? ' own' : ''}" role="radiogroup" aria-label="这一行的增产剂">${seg('none', '无')}${seg('extra', '增产', !!u.r.noExtra)}${seg('speed', '加速', u.r.onlyExtra, '这个配方不能加速')}</div></div>${use}</div>`;
}
/** 顶栏的喷法给这一行的档：'extra' | 'speed' | 'none'（同 sprayOf，只是不看这一行单独选的） */
function wayMode(r) {
  let m = PICKING.has(state.spray.mode) ? autoMode.get(r.key) || 'extra' : state.spray.mode;
  if (m === 'extra' && r.noExtra) m = 'speed';
  if (m === 'speed' && r.onlyExtra) m = 'extra';
  return m;
}
/** 这一行换成 v（'none' | 'speed' | 'extra'）整条线的台数、用电变多少（别的行照现在的不动，和点了以后一样） */
function sprayEffect(key, v) {
  const base = totalsOf(last);
  const sprayOf = { ...state.sprayOf, [key]: v };
  const t = totalsOf(trial({ ...state, sprayOf }, true));
  const du = t.units - base.units;
  const dp = t.power - base.power;
  if (!du && Math.abs(dp) < 0.05) return '合计不变';
  const sign = (d, f) => (d > 0 ? '+' : '−') + f(Math.abs(d));
  return [du ? `${sign(du, String)} 台` : '', Math.abs(dp) >= 0.05 ? `${sign(dp, num)} MW` : ''].filter(Boolean).join(' · ');
}
const SEG_LABEL = { none: '无', extra: '增产', speed: '加速' };
/** 指着三个按钮里的一个：亮着的说跟没跟顶栏，别的说换上它会怎样 */
function segTip(b) {
  const r = BY_KEY.get(b.dataset.key);
  const v = b.dataset.v;
  if (!state.spray.level) return '不喷增产剂：要喷先点前面的图标选等级';
  if (b.getAttribute('aria-checked') === 'true') {
    return state.sprayOf[r.key] ? `这一行单独选的，再点一下改回跟顶栏（${wayFace(state.spray.mode)}：${SEG_LABEL[wayMode(r)]}）` : `跟顶栏（${wayFace(state.spray.mode)}）`;
  }
  return `${SEG_LABEL[v]}：${sprayEffect(r.key, v)}`;
}


function rowHtml(row, res) {
  const list = PRODUCERS.get(row.name) || [];
  const alts = list.filter((r) => !r.source).length + (list.some((r) => r.source) ? 1 : 0); // 能换的来源：几种配方，能开采的再加「原料」
  const used = res.usedBy.get(row.name);
  const tipText = used ? `用在：${[...new Set(used)].map(shown).join('、')}` : '';
  const tip = tipText ? ` title="${esc(tipText)}"` : '';
  // 每分钟能改：改成多少，所有目标按同一个比例跟着变（这张表里的数都和目标成正比）
  const shownNeed = Number(row.need.toFixed(row.need >= 100 ? 1 : row.need >= 1 ? 2 : 3));
  const n = row.need > EPS ? `<input class="n n-edit" type="number" min="0" step="any" inputmode="decimal" value="${shownNeed}" style="${fitWidth(shownNeed)}" data-item="${esc(row.name)}" title="改这个数，目标按比例跟着变" aria-label="${esc(shown(row.name))}每分钟，改了目标按比例跟着变">` : `<span class="n">${num(row.need)}</span>`;
  // 物品和每分钟一栏：名字靠左、每分钟靠右（数字右边对齐成一列）
  const rate = `<span class="rate-n">${n}<span class="u">${LAUNCH_BY_KEY.get(row.r?.key)?.unit ?? '/分'}</span>${row.other > EPS ? `<small title="别的配方顺带产出的，先用上">其中副产 ${num(row.other)}</small>` : ''}</span>`;
  // 本来能做、改成外部供应（或原料）的：留一行，配方那格点了能改回来
  if (row.ext) {
    return `<tr class="is-ext">
<td class="c-item"><div class="it-row"><div class="it"${tip}>${ibox(row.name, 'ext')}<span class="nm">${esc(shown(row.name))}</span></div>${rate}</div></td>
<td class="c-fab"><span class="same">${row.need > EPS ? '从别处运来，这条线不做' : ''}</span></td>
<td class="c-spray"></td>
<td class="c-recipe"><button class="cell recipe changed" type="button" data-act="recipe" data-item="${esc(row.name)}" title="改回这条线自己做">外部供应</button></td></tr>`;
  }
  // 有别的做法、或者能改成外部供应（目标不能）才是下拉；目标又只有一种做法的就是字
  const recipe = alts > 1 || !row.goal
    ? `<button class="cell recipe${state.recipe[row.name] ? ' changed' : ''}" type="button" data-act="recipe" data-item="${esc(row.name)}" title="${row.goal ? '换配方' : '换配方，或改成外部供应'}">${recipeHtml(row.r)}${alts > 1 ? `<span class="alt">${alts} 种</span>` : ''}</button>`
    : `<span class="cell recipe static">${recipeHtml(row.r)}</span>`;
  const cls = [row.goal && 'is-goal', row.name === openRow && 'open'].filter(Boolean).join(' ');
  return `<tr data-item="${esc(row.name)}"${cls ? ` class="${cls}"` : ''}>
<td class="c-item"><div class="it-row"><button class="it" type="button" data-act="pick-row" data-item="${esc(row.name)}" aria-pressed="false" data-tip="${esc(tipText)}"${tip}>${ibox(row.name)}<span class="nm">${esc(shown(row.name))}</span>${row.goal ? '<span class="tag">目标</span>' : ''}</button>${rate}</div></td>
<td class="c-fab"><span class="c-lbl">设备</span>${row.first ? fabHtml(row.u) : `<span class="same"><span class="long">和「${esc(shown(row.u.leader))}」同一组设备</span><span class="short">同组</span></span>`}</td>
<td class="c-spray"><span class="c-lbl">增产剂</span>${sprayHtml(row.u, row.first)}</td>
<td class="c-recipe"><span class="c-lbl">配方</span>${recipe}</td>
<td class="c-pick"><button class="pick-btn" type="button" data-act="pick-row" data-item="${esc(row.name)}"><span class="off-t">选进蓝图</span><span class="on-t">已选进蓝图 · 再点取消</span></button></td></tr>`;
}

// ---------- 合计：能点的方块（喷了增产剂四个，不喷三个），下面那块跟着换 ----------

let view = 'fleet'; // 下面那块现在是哪一栏：fleet 设备数量 / power 用电 / raw 原料 / spray 增产剂（换档、重算都不变，刷新回到设备数量）
/** 参考发电设施的额定功率，MW（同蓝图页 src/metrics/energy.js：火力发电厂烧什么燃料都是 2.16） */
const GENERATORS = [['火力发电厂', 2.16, '台'], ['微型聚变发电站', 15, '台'], ['人造恒星', 72, '座']];

function renderSummary(res) {
  const units = [...res.fleet.values()].reduce((a, b) => a + b, 0);
  const bring = res.raw.filter((x) => x.bring > EPS).length;
  // 顺序同顶上细栏、同下面清单的列：用电、设备数量、增产剂、原料
  const values = [['power', '用电约', num(res.power), 'MW'], ['fleet', '设备数量', units, '台'], res.sp ? ['spray', shown(res.sp.name), num(res.sprayUse), '个/分'] : ['spray', '增产剂', '无', ''], ['raw', '原料', bring, '种']];
  const tile = ([v, k, value, unit]) =>
    `<button class="stat" type="button" role="tab" id="tab-${v}" aria-selected="${view === v}" aria-controls="tile-panel" data-act="view" data-v="${v}"><span class="k">${k}</span><span class="v"><b>${value}</b>${unit}</span></button>`;
  $('#stats').innerHTML = values.map(tile).join('');
  const panel = $('#tile-panel');
  panel.innerHTML = TILE_HTML[view](res);
  panel.setAttribute('aria-labelledby', `tab-${view}`);
  // 合计滚出视野时挂在顶上的细栏：同样几个数，几格一样宽；宽屏下清单分成一样的几段对着它（layoutCols）——用电对着物品、每分钟，
  // 设备数量对着设备，增产剂（只放图标）对着增产剂，原料对着配方、外部；点一个就在细栏下面展开那一栏，再点收起
  const at = Object.fromEntries(values.map((x) => [x[0], x]));
  const mini = ([v, k, value, unit]) =>
    `<button class="dock-item" type="button" data-act="dock" data-v="${v}" aria-expanded="${dockView === v}" aria-controls="dock-panel"${v === 'spray' ? ` aria-label="${esc(k)}"` : ''}>${v === 'spray' && res.sp ? ic(res.sp.name, 's18') : `<span class="k">${k}</span>`}<b>${value}</b>${unit}</button>`;
  $('#dock-in').innerHTML = ['power', 'fleet', 'spray', 'raw'].filter((v) => at[v]).map((v) => mini(at[v])).join('');
  dockCols();
  const dp = $('#dock-panel');
  dp.hidden = !dockView;
  dp.innerHTML = dockView ? TILE_HTML[dockView](res) : '';
}
const TILE_HTML = { fleet: (res) => fleetHtml(res), power: (res) => powerHtml(res), raw: (res) => rawHtml(res), spray: (res) => sprayUseHtml(res) };

let dockView = null; // 细栏点开的那一栏
function closeDock() {
  if (!dockView) return;
  dockView = null;
  if (last) renderSummary(last);
}

/** 合计整块滚到顶上那条后面去了：挂上细栏（.main.docked，表头跟着往下让） */
let summaryGone = false;
function syncDock() {
  const on = summaryGone && !$('#summary').hidden;
  $('.main').classList.toggle('docked', on);
  $('#dock').inert = !on;
  if (!on) closeDock();
}
function watchSummary() {
  // 合计下沿往下隔一道网格间距、清单卡片的 1 像素边就是表头：表头正好滚到细栏下沿时挂上，表头接着粘在细栏下面，不跳
  const css = (el, k) => parseFloat(getComputedStyle(el).getPropertyValue(k)) || 0;
  const main = $('.main');
  const line = Math.round(css(document.documentElement, '--strip-h') + css(main, '--dock-h') - css(main, 'row-gap') - 1);
  new IntersectionObserver(([e]) => {
    summaryGone = !e.isIntersecting && e.boundingClientRect.bottom <= line + 1;
    syncDock();
  }, { rootMargin: `-${line}px 0px 0px 0px` }).observe($('#summary'));
}

/** 设备数量：每种设备几台 */
const fleetHtml = (res) => (res.fleet.size ? `<div class="units">${[...res.fleet].map(([m, n]) => `<span class="unit">${ibox(m, 'sm')}${shown(m)}<b>${n}</b></span>`).join('')}</div>` : '<p class="cap">没有要建的设备</p>');

/** 用电：满负荷折成几座发电设施（同蓝图页「用电」那页按额定功率算），再分设备列 */
function powerHtml(res) {
  const gens = GENERATORS.map(([name, mw, unit]) => {
    const n = res.power / mw;
    return `<span class="gen">${ibox(name)}<span class="gen-t"><span class="k">${name}</span><span class="v"><b>${Math.ceil(n - 1e-9)}</b>${unit}<small>${n.toFixed(2)}</small></span></span></span>`;
  }).join('');
  const by = [...res.powerBy].map(([m, w]) => `<span class="unit">${ibox(m, 'sm')}${shown(m)}<b>${num(w)}</b><small>MW</small></span>`).join('');
  return `<div class="gens">${gens}</div><p class="cap">各种设备</p><div class="units">${by}</div>`;
}

/** 增产剂：每种设备每分钟喷掉多少 */
function sprayUseHtml(res) {
  if (!res.sp) return '<p class="cap">没有喷增产剂</p>';
  const by = [...res.sprayBy].map(([m, n]) => `<span class="unit">${ibox(m, 'sm')}${shown(m)}<b>${num(n)}</b><small>个/分</small></span>`).join('');
  return `<div class="units">${by}</div>`;
}

/** 原料：每分钟要运进来多少 */
function rawHtml(res) {
  if (!res.raw.length) return '<p class="cap">不用运原料进来</p>';
  const belt = BELTS[state.belt];
  const cards = res.raw.map((x) => {
    const from = x.ext ? '外部供应' : SOURCE[(PRODUCERS.get(x.name) || []).find((r) => r.source).kind] || '原料';
    const sub = `${from}${x.other > EPS ? `，副产抵掉 ${num(x.other)}` : ''}`;
    const belts = x.bring / belt[1];
    const can = (PRODUCERS.get(x.name) || []).some((r) => !r.source);
    const body = `${ibox(x.name, x.ext ? 'ext' : '')}<span class="nm">${esc(shown(x.name))}</span><span class="sub">${sub}</span><span class="v"><span class="n">${num(x.bring)}</span>${belts >= 0.005 ? `<small>${num(belts)} 条${belt[2]}</small>` : ''}</span>`;
    return can
      ? `<button class="row" type="button" data-act="recipe" data-item="${esc(x.name)}" title="也可以自己生产：点开换配方">${body}</button>`
      : `<div class="row">${body}</div>`;
  });
  return `<div class="rows">${cards.join('')}</div>`;
}

function surplusHtml(res) {
  if (!res.surplus.length) return '';
  const rows = res.surplus.map(
    (x) => `<div class="row">${ibox(x.name)}<span class="nm">${esc(shown(x.name))}</span><span class="sub">${x.from.length ? `做${esc(x.from.map(shown).join('、'))}时顺带的` : ''}</span><span class="v"><span class="n">${num(x.amount)}</span><small>每分钟</small></span></div>`,
  );
  return `<section class="panel block"><h3><i class="ico i-alert" aria-hidden="true"></i>多余的副产物</h3><div class="rows">${rows.join('')}</div></section>`;
}

function renderSheet(res) {
  $('#summary').hidden = !res.goals.length;
  syncDock();
  if (res.goals.length) renderSummary(res);
  if (!res.goals.length) {
    $('#body').innerHTML = `<div class="panel empty"><p>先选一个想做的东西，再填每分钟要多少个</p><div class="quick">${QUICK.map((n) => `<button type="button" data-act="quick" data-item="${n}">${ibox(n, 'sm')}${n}</button>`).join('')}</div></div>`;
    return;
  }
  // 改成外部供应在配方的下拉里
  const head = '<thead><tr><th class="c-item"><span class="th2"><span>物品</span><span>每分钟</span></span></th><th class="c-fab"><span class="th2"><span>设备</span><span>数量</span></span></th><th class="c-spray"><span class="th2"><span>增产剂</span><span>用量/分</span></span></th><th class="c-recipe">配方</th></tr></thead>';
  const colgroup = `<colgroup>${'<col>'.repeat(4)}</colgroup>`; // 宽屏分段时 layoutCols 写每列宽
  const table = res.rows.length ? `<section class="panel"><table class="list">${colgroup}${head}<tbody>${res.rows.map((row) => rowHtml(row, res)).join('')}</tbody></table></section>` : '';
  $('#body').innerHTML = table + surplusHtml(res); // 原料挪到上面合计的「原料」那栏
  fitSheet();
}
/**
 * 表格放不下就改成一块一块（cards）：清单窄了（660 像素以下，看清单的宽度，不看窗口：左栏在不在差 280 像素），
 * 或者表格比清单宽（喷了增产剂、设备名字长时，窗口 1000 像素上下会这样）。画清单、窗口变大小时量一次，画之前就定，不闪
 */
function fitSheet() {
  const list = $('.list');
  if (!list) return;
  settle();
  list.classList.remove('cards', 'quarters', 'narrow');
  for (const c of list.querySelectorAll('col')) c.style.width = '';
  // 排成表格就一律分段、和顶上细栏对齐（名字长了在段里折行）；分出来每段太窄才排成卡片——不留一种对不齐的排法
  if (!layoutCols(list)) list.classList.add('cards');
  dockCols();
}
/** 上面合计的几块、顶上细栏每格的宽度都照清单每段的宽度写，三处的缝上下一条线；清单排成卡片时几格照比例分 */
let segPx = null;
let segPad = 30;
function dockCols() {
  const box = $('#dock-in');
  const on = !!segPx && !!$('.list.quarters') && box.children.length === segPx.length;
  box.classList.toggle('segs', on);
  box.style.gridTemplateColumns = on ? segPx.map((w) => `${w}px`).join(' ') : '';
  box.style.setProperty('--seg-pad', `${segPad}px`);
  const stats = $('#stats');
  const onS = on && stats.children.length === segPx.length;
  stats.classList.toggle('segs', onS);
  stats.style.gridTemplateColumns = onS ? segPx.map((w) => `${w}px`).join(' ') : '';
  stats.style.setProperty('--seg-pad', `${segPad}px`);
}
/**
 * 清单分成和顶上细栏一样宽的四段——物品和每分钟、设备和台数、增产剂（不喷时写「无」）、配方，跟着清单变宽；
 * 名字从段首往里靠左（和细栏、表头一条线），每分钟、台数靠这一段的右边。配方长了在自己那段里折行
 */
function layoutCols(list) {
  const cols = [...list.querySelectorAll('col')];
  const unit = list.parentElement.clientWidth / cols.length; // 量清单卡片里面的宽：表格自己按内容排时可能已经撑出去了
  // 每段最窄 240（设备名、增产剂按钮＋用量放得下）；再窄就排卡片
  segPx = null;
  if ($('#body').clientWidth <= 660 || unit < 240) return false;
  segPx = cols.map(() => unit);
  for (const c of cols) c.style.width = `${unit}px`;
  list.classList.toggle('narrow', unit < 260); // 窄的时候增产剂按钮收紧一点
  // 段和段之间的空以分隔线为轴两边一样宽：60（两边各 30），窄了 40（各 20）；顶上细栏的字跟着挪（dockCols）
  segPad = unit < 300 ? 20 : 30;
  list.style.setProperty('--seg-pad', `${segPad}px`);
  list.classList.add('quarters');
  numHeads(list);
  return true;
}
/** 数字一类的表头（每分钟、数量、用量）放在那一列数字正上方：标题宽度设成那一列最宽的那个数，在里面居中 */
function numHeads(list) {
  for (const [col, sel] of [['c-item', '.rate-n'], ['c-fab', '.count'], ['c-spray', '.spray-n']]) {
    const head = list.querySelector(`th.${col} .th2 > span:last-child`);
    if (!head) continue;
    head.style.minWidth = '';
    const w = Math.max(0, ...[...list.querySelectorAll(`td.${col} ${sel}`)].map((x) => x.getBoundingClientRect().width));
    if (w) head.style.minWidth = `${Math.ceil(w)}px`;
  }
}

let last = null;
/** 重算、重画；goals：左栏的目标也重画（只改产量时不重画，免得输入框丢焦点） */
function update({ goals = false, toolbar = false } = {}) {
  if (goals) renderGoals();
  if (toolbar) renderToolbar();
  save();
  if (!RECIPES.length) return renderExt();
  pickAuto();
  last = solve();
  renderExt(last);
  renderSheet(last);
  renderPick(last);
  fillWays();
  drawExt();
}
/** 改设置：改完算不出来（两个配方互相当原料、越算越大）就撤回；返回改没改成 */
function commit(change, parts) {
  // 改在副本上：撤回时原来那份（上一次的结果 last 里的目标还指着它）一个字没动，挑好的喷法也放回去
  const keep = state;
  const keepMode = autoMode;
  state = JSON.parse(JSON.stringify(keep));
  change();
  if (RECIPES.length) pickAuto();
  if (RECIPES.length && solve().bad) {
    state = keep;
    autoMode = keepMode;
    toast('这样选，两种物品会互相当原料、越算越多，算不出来，已经改回去了');
    $('.toast').dataset.undone = '1';
    return false;
  }
  update(parts);
  return true;
}

// ---------- 表里点开的菜单 ----------

let menuFor = null; // { kind: 'recipe' | 'machine' | 'level', id, anchor }

function openMenu(kind, id, anchor) {
  const box = $('#menu');
  if (menuFor && menuFor.anchor === anchor && !box.hidden) return closeMenu();
  let html = '';
  if (kind === 'recipe') {
    const list = PRODUCERS.get(id) || [];
    const cur = sourceOf(id);
    const crafted = list.filter((r) => !r.source);
    const mined = list.find((r) => r.source);
    html = `<div class="menu-head">${esc(shown(id))}从哪来</div>`;
    html += crafted.map((r) => menuItem('pick-recipe', r.key, cur === r, `<span class="recipe-line">${recipeHtml(r)}</span>`, KIND_LABEL[r.kind] || '')).join('');
    // 能开采的多一个「原料」；不是目标的最后一个「外部供应」（从别处运来，这条线不做）
    const ext = state.recipe[id] === 'ext';
    if (mined) html += menuItem('pick-recipe', 'raw', !cur && !ext, `${ic(id, 's22')}原料`, `${SOURCE[mined.kind]}，只算每分钟要多少`);
    if (!state.goals.some((g) => g.name === id)) html += menuItem('pick-recipe', 'ext', ext, '外部供应', '从别处运来，这条线不做');
  } else if (kind === 'machine') {
    const r = BY_KEY.get(id);
    const cur = machineOf(r)[0];
    html = `<div class="menu-head">这一行用哪种${KIND_LABEL[r.kind]}</div>`;
    html += MACHINES[r.kind].map(([n, s]) => menuItem('pick-machine', n, n === cur, `${ic(n, 's22')}${shown(n)}`, `速度 ×${s}${n === state.kind[r.kind] ? '（顶栏）' : ''}`)).join('');
  } else if (kind === 'spray') {
    // 手机上清单每行的增产剂下拉：这一行喷什么，下面换整张表的等级
    const r = BY_KEY.get(id);
    const cur = last?.rows.find((row) => row.first && row.u.r.key === id)?.u.mode || 'none';
    const seg = (v, label, off = false, why = '') =>
      `<button class="menu-item" type="button" role="menuitemradio" aria-checked="${cur === v}" data-act="row-spray" data-key="${esc(id)}" data-v="${v}"${off ? ' disabled' : ''}>${label}${off ? `<span class="menu-note">${why}</span>` : ''}</button>`;
    html = `<div class="menu-head">这一行喷什么</div>${seg('none', '无')}${seg('extra', '增产', !!r.noExtra, '这个配方不能增产')}${seg('speed', '加速', !!r.onlyExtra, '这个配方不能加速')}`;
    html += '<div class="menu-head">增产剂等级（整张表一起换）</div>';
    for (let l = 1; l <= 3; l++) html += menuItem('pick-level', l, state.spray.level === l, `${ic(SPRAY[l].name, 's22')}${SPRAY[l].short}`, `快 ${SPRAY[l].speed * 100}% · 多 ${SPRAY[l].extra * 100}%`);
    html += menuItem('pick-level', 0, !state.spray.level, '不喷增产剂', '整张表都不喷');
  } else {
    // 增产剂等级：清单里每行前面的图标点开的，整张表一起换
    html = '<div class="menu-head">增产剂等级（整张表一起换）</div>';
    for (let l = 1; l <= 3; l++) html += menuItem('pick-level', l, state.spray.level === l, `${ic(SPRAY[l].name, 's22')}${SPRAY[l].short}`, `快 ${SPRAY[l].speed * 100}% · 多 ${SPRAY[l].extra * 100}%`);
    html += menuItem('pick-level', 0, !state.spray.level, '不喷增产剂', '整张表都不喷');
  }
  box.innerHTML = html;
  box.hidden = false;
  settle();
  const a = anchor.getBoundingClientRect();
  const left = Math.max(8, Math.min(a.left, innerWidth - box.offsetWidth - 8));
  let top = a.bottom + 4;
  if (top + box.offsetHeight > innerHeight - 8) top = Math.max(8, a.top - box.offsetHeight - 4);
  box.style.left = `${left}px`;
  box.style.top = `${top}px`;
  menuFor = { kind, id, anchor };
  (box.querySelector('[aria-checked="true"]') || box.querySelector('button'))?.focus({ preventScroll: true });
}
function closeMenu() {
  $('#menu').hidden = true;
  menuFor = null;
}

function pickFromMenu(act, v) {
  const { id } = menuFor;
  closeMenu();
  if (act === 'pick-recipe') {
    commit(() => {
      const first = (PRODUCERS.get(id) || [])[0];
      const isDefault = v === 'raw' ? first?.source : first && !first.source && first.key === v;
      if (isDefault) delete state.recipe[id];
      else state.recipe[id] = v;
    });
  } else if (act === 'pick-machine') {
    const r = BY_KEY.get(id);
    commit(() => {
      if (v === state.kind[r.kind]) delete state.machineOf[id];
      else state.machineOf[id] = v;
    });
  } else if (act === 'pick-level') {
    commit(() => (state.spray = { ...state.spray, level: Number(v) }), { toolbar: true });
    shareTech();
  }
}

// ---------- 外部供应弹窗：整条线画成依赖图（和蓝图生成器那个弹窗同一份代码，calc-ext.js），点中间产物设成 / 取消外部供应 ----------

const EXT_GRAPH = window.dsphcExtGraph; // 没载入 calc-ext.js（直接开 web/calc 里没打包的源文件）时没有，左栏不显示「调整」
let extView = null;
const ITEM_NO = new Map(); // 物品名 → 图上的编号（依赖图按数字认物品）；一直用同一个，重画后高亮着的、刚点的那张卡还认得出
function itemNo(name) {
  if (!ITEM_NO.has(name)) ITEM_NO.set(name, ITEM_NO.size + 1);
  return ITEM_NO.get(name);
}
const craftable = (name) => (PRODUCERS.get(name) || []).some((r) => !r.source);

/**
 * solve() 的结果拼成依赖图要的样子（同生成器后台 chain() 给的，见 web/src/ext-graph.js）：
 * 目标；产线里做的中间产物（state line，几种物品共用一组工厂时，除了打头的那种都记 co，画成同一组出的）；
 * 设成外部供应的（state external，能点回来）；原料（开采的、当原料的、外部供应但这条线做不了的）；
 * 原料 → 用它的那组工厂的边（几种物品共用一组工厂时连到打头的那种）；一组工厂顺带出、线里也要用的，从那组连一条同一组出的点线；
 * 多余的副产物：线里也要用的记进 surplus，用不上的画成副产物卡。目标本身是原料（直接开采）时只画目标卡。
 * 喷涂用的增产剂（不在线里做）只在底部说明里写，不画卡、不连线（配方本身要用它的除外）
 */
function extData(res) {
  const type = (name) => EXT_GRAPH.itemTypes[GAME_IDS[name]] ?? 0;
  const own = (u, name) => (u.r.out.find((o) => o.name === name)?.n || 0) * u.v * u.x; // 这组工厂出多少这种物品
  const fab = (u) => ({ factory: u.machine ? shown(u.machine[0]) : KIND_LABEL[u.r.kind] || u.r.kind, count: Math.ceil(u.count - 1e-6), levels: null });
  const runs = [...res.runs.values()].filter((u) => u.x > EPS);
  const goalNames = new Set(res.goals.map((g) => g.name));
  const sprayOnly = (name) => res.sp && name === res.sp.name && !goalNames.has(name);
  const isInput = (name) => runs.some((u) => u.r.in.some((q) => q.name === name));
  const goals = res.goals.map((g) => {
    const r = res.src.get(g.name);
    const u = r && res.runs.get(r);
    return { id: itemNo(g.name), name: g.name, type: type(g.name), out: g.rate, state: 'line', ...(u ? { ...fab(u), rate: own(u, g.name) } : { factory: '', count: 0, levels: null, rate: g.rate }) };
  });
  const units = [];
  for (const row of res.rows) {
    if (row.goal || state.recipe[row.name] === 'raw') continue;
    if (row.ext) {
      units.push({ id: itemNo(row.name), name: row.name, type: type(row.name), state: row.need > EPS ? 'external' : 'dropped', rate: Math.max(0, row.need - row.other) });
      continue;
    }
    const u = row.u;
    units.push({ id: itemNo(row.name), name: row.name, type: type(row.name), state: 'line', rate: own(u, row.name), co: u.leader !== row.name ? itemNo(u.leader) : null, ...fab(u) });
  }
  const raws = res.raw
    .filter((x) => x.need > EPS && !goalNames.has(x.name) && !(state.recipe[x.name] === 'ext' && craftable(x.name)))
    .map((x) => ({ id: sprayOnly(x.name) && !isInput(x.name) ? null : itemNo(x.name), name: x.name, type: type(x.name), rate: x.bring }));
  const drawn = new Set([...goals, ...units.filter((u) => u.state !== 'dropped'), ...raws].map((u) => u.id));
  const edges = [];
  for (const u of runs) {
    const to = itemNo(u.leader);
    const k = u.r.kind === '射线接收塔' ? 1 / u.a : 1; // 同 solve()：射线接收站加速的是光子，透镜照样用
    for (const q of u.r.in) edges.push({ from: itemNo(q.name), to, rate: q.n * u.x * k, state: res.src.get(q.name) ? 'line' : state.recipe[q.name] === 'ext' && craftable(q.name) ? 'external' : 'raw' });
    for (const name of u.by) if (name !== u.leader) edges.push({ from: to, to: itemNo(name), rate: own(u, name), state: 'by' });
    // 这组工厂顺带出的、线里也要用的（精炼油那组出的氢先抵掉氢的需要）：也画成同一组工厂出的点线
    for (const o of u.r.out) if (!u.by.includes(o.name) && drawn.has(itemNo(o.name)) && own(u, o.name) > EPS) edges.push({ from: to, to: itemNo(o.name), rate: own(u, o.name), state: 'by' });
  }
  const surplus = [];
  const byproducts = [];
  for (const s of res.surplus) {
    const id = itemNo(s.name);
    if (drawn.has(id)) {
      surplus.push({ id, name: s.name, rate: s.amount });
      continue;
    }
    // 用不上的副产物：按各组工厂出的多少分给它们
    const from = runs.filter((u) => own(u, s.name) > EPS);
    const total = from.reduce((a, u) => a + own(u, s.name), 0);
    for (const u of from) byproducts.push({ id, name: s.name, type: type(s.name), rate: (s.amount * own(u, s.name)) / total, of: u.leader, ofId: itemNo(u.leader) });
  }
  const unit = (g) => (isLaunch(g) ? LAUNCH_OF.get(g.name).unit : '/分');
  // 弹窗里写生成器的叫法；点回来时 onPick 换回老名字，图标照老名字找
  const name = (x) => ({ ...x, name: shown(x.name), ...(x.of ? { of: shown(x.of) } : {}) });
  return { title: res.goals.map((g) => `${shown(g.name)} ${num(g.rate)}${unit(g)}`).join(' + '), goals: goals.map(name), units: units.map(name), raws: raws.map(name), edges, surplus: surplus.map(name), byproducts: byproducts.map(name), blocking: [], suggested: [] };
}
/** 当原料的那几样（有机晶体在珍奇矿里）：氢、重氢（气态巨星的轨道采集器）、硫酸（硫酸海），在线里时弹窗右边一列各一张卡 */
const RAW_LIKE = ['氢', '重氢', '硫酸'];
/** 设成当原料、由外部供给（默认就是开采的氢、重氢回到默认），或改回在产线里做（默认是开采的换成能做它的第一个配方） */
function setRawLike(name, ext) {
  delete state.recipe[name];
  const r = sourceOf(name);
  if (ext && r) state.recipe[name] = 'ext';
  if (!ext && !r) state.recipe[name] = (PRODUCERS.get(name) || []).find((x) => !x.source)?.key;
}
/**
 * 弹窗画布右边一列（同蓝图生成器，ext-graph.js 的 renderSide）：「珍奇和原矿」一段，这条线用着的、用得上的珍奇矿各一张卡（开着 = 在用），
 * 线里有的氢、重氢、硫酸各一张（开着 = 由外部供给）。没有生成器的「新配方」一段：清单里每行有配方的下拉
 */
function drawSide(res) {
  const goals = new Set(res.goals.map((g) => g.name));
  const type = (name) => EXT_GRAPH.itemTypes[GAME_IDS[name]] ?? 0;
  const users = (name) => [...res.src].filter(([, r]) => r && r.in.some((q) => q.name === name)).map(([n]) => n);
  const card = (act, name, on, tip, uses) => ({ attrs: `data-act="${act}" data-item="${esc(name)}"`, on, tip, type: type(name), icon: ic(name, 's28 gl'), name: shown(name), uses: uses.map(shown) });
  const used = (list) => (list.length ? `，用于 ${list.map(shown).join('、')}` : '');
  const rare = rareList(res).map((n) => {
    const on = rareInUse(res, n);
    const uses = rareUsers(res, n);
    return card('rare', n, on, on ? `${shown(n)}：这个星球有${used(uses)}。点击改成没有：用它的配方换成别的` : `${shown(n)}：这个星球没有${used(uses)}。点击改成有：用得上它的配方都换过去`, uses);
  });
  const raw = RAW_LIKE.filter((n) => res.src.has(n) && craftable(n) && !goals.has(n)).map((n) => {
    const on = !res.src.get(n);
    const uses = users(n);
    return card('raw-like', n, on, on ? `${shown(n)}：当原矿，由外部供给${used(uses)}。点击改回在产线里做` : `${shown(n)}：现在在产线里做${used(uses)}。点击当原矿，由外部供给`, uses);
  });
  EXT_GRAPH.renderSide($('#ext-recipes'), [{ title: '珍奇和原矿', cards: [...rare, ...raw] }]);
}
/** 弹窗开着时照最新的结果重画（每次改设置 update() 都调） */
function drawExt() {
  if (!extView || !last || !$('#ext-dialog').open) return;
  drawSide(last);
  extView.render(extData(last));
}
function openExt() {
  if (!extView || !last) return;
  if (!last.goals.length) return toast('先选一个想做的东西，再填每分钟要多少个');
  extView.reset('');
  $('#ext-dialog').showModal();
  drawSide(last);
  extView.render(extData(last));
}
if (EXT_GRAPH) {
  extView = EXT_GRAPH.createExtGraph({
    box: $('#tiers'),
    foot: $('#ext-foot'),
    title: $('#ext-title'),
    fmt: num,
    icon: (u) => ic(UNSHOWN.get(u.name) || u.name, 's28 gl'),
    settle,
    // 点中间产物：同清单里配方的下拉选「外部供应」，再点改回默认配方；改完 update() 重画清单和这张图
    onPick: (u) =>
      commit(() => {
        const n = UNSHOWN.get(u.name) || u.name;
        if (state.recipe[n] === 'ext') delete state.recipe[n];
        else state.recipe[n] = 'ext';
      }),
  });
  $('#ext-edit').hidden = false;
}

// ---------- 挑目标物品的弹窗 ----------

let pickAt = 0; // 换第几个目标（等于目标数就是新加一个）
let pickTab = 1;

function openPicker(i) {
  pickAt = i;
  const cur = state.goals[i]?.name;
  pickTab = cur && isLaunch(state.goals[i]) ? 3 : cur && ICONS[ICON_AT.get(cur)]?.[1] === 2 ? 2 : 1;
  $('#picker-title').textContent = i < state.goals.length ? '更换目标产物' : '添加目标产物';
  $('#find').value = '';
  renderSlots();
  $('#picker').showModal();
}

/** 搜目标：老名字（蓝矩阵）、生成器的叫法（电磁矩阵）、外语模式的译名都认 */
const found = (name, q) => [name, shown(name)].some((n) => n.toLowerCase().includes(q) || !!window.dsphcTr?.(n).toLowerCase().includes(q));
function renderSlots() {
  const q = $('#find').value.trim().toLowerCase();
  const cur = state.goals[pickAt]?.name;
  for (const b of document.querySelectorAll('#tabs button')) b.setAttribute('aria-pressed', String(Number(b.dataset.tab) === pickTab));
  const tile = (name) => {
    const raw = RECIPES.length && !(PRODUCERS.get(name) || []).some((r) => !r.source);
    return `<button class="tile${name === cur ? ' is-goal' : ''}${raw ? ' is-raw' : ''}" type="button" data-pick="${esc(name)}"${raw ? ' title="原料，直接开采"' : ''}>${ic(name, 's36')}<span class="nm">${esc(shown(name))}</span></button>`;
  };
  const slots = $('#slots');
  // 消耗页：格子照建筑页摆，只有电磁轨道弹射器、垂直发射井、射线接收站、太阳能板、能量枢纽、分馏塔能点，其余灰掉（分馏塔那格的目标是重氢）
  if (pickTab === 3) {
    const off = (name) => `<span class="tile is-off" aria-hidden="true">${ic(name, 's36')}<span class="nm">${esc(shown(name))}</span></span>`;
    const on = (name) => {
      const goal = TILE_LAUNCH.get(name).item;
      return `<button class="tile${goal === cur && isLaunch(state.goals[pickAt] || {}) ? ' is-goal' : ''}" type="button" data-launch="${esc(goal)}">${ic(name, 's36')}<span class="nm">${esc(shown(name))}</span></button>`;
    };
    const builds = ICONS.filter((x) => x[1] === 2 && x[2] > 0);
    const cell = (name) => (CONSUME.includes(name) ? on(name) : off(name));
    if (q) {
      const hits = builds.filter(([name]) => found(name, q));
      slots.innerHTML = hits.length ? hits.map(([name]) => cell(name)).join('') : '<p class="pick-none">没找到</p>';
      return;
    }
    const at3 = new Map(builds.map((x) => [`${x[2]}-${x[3]}`, x[0]]));
    const rows3 = Math.max(...builds.map((x) => x[2]));
    let html3 = '';
    for (let r = 1; r <= rows3; r++) for (let c = 1; c <= 14; c++) html3 += at3.has(`${r}-${c}`) ? cell(at3.get(`${r}-${c}`)) : '<span class="slot"></span>';
    slots.innerHTML = html3;
    return;
  }
  if (q) {
    const hits = ICONS.filter(([name]) => (!RECIPES.length || PRODUCERS.has(name)) && found(name, q)); // 老名字、生成器的叫法、外语模式的译名都认
    slots.innerHTML = hits.length ? hits.map(([name]) => tile(name)).join('') : '<p class="pick-none">没找到</p>';
    return;
  }
  // 照游戏物品面板的格子摆：一行 14 格
  const at = new Map(ICONS.filter((x) => x[1] === pickTab && x[2] > 0).map((x) => [`${x[2]}-${x[3]}`, x[0]]));
  const rows = Math.max(...[...at.keys()].map((k) => Number(k.split('-')[0])));
  let html = '';
  for (let r = 1; r <= rows; r++) for (let c = 1; c <= 14; c++) html += at.has(`${r}-${c}`) ? tile(at.get(`${r}-${c}`)) : '<span class="slot"></span>';
  slots.innerHTML = html;
}

function pickGoal(name, launch = false) {
  $('#picker').close();
  commit(() => {
    if (pickAt < state.goals.length) state.goals[pickAt].name = name;
    else state.goals.push({ name, rate: 60 });
    // 消耗页选的电磁轨道弹射器（垂直发射井、射线接收站）走「发射」（收光子）配方，太阳帆（火箭、引力透镜）默认外部供应（清单里只看要多少）；建筑页选的改回做这种建筑
    if (launch) {
      // 燃料发电阵列：已经选着这种建筑的某种燃料就留着
      if (!isLaunch({ name })) state.recipe[name] = LAUNCH_OF.get(name).key;
      const L = LAUNCH_BY_KEY.get(state.recipe[name]);
      if (L.feed && !state.recipe[L.feed]) state.recipe[L.feed] = 'ext';
    } else if (isLaunch({ name })) delete state.recipe[name];
    autoPick();
  }, { goals: true });
}
/** 加了 / 换了目标、这一页一样都没选时，选上第一个目标，好直接点「生成蓝图」；已经选了的不动 */
function autoPick() {
  const first = state.goals.find((g) => PRODUCERS.has(g.name));
  if (!state.pick.length && first) state.pick = [first.name];
}

// ---------- 选要做进蓝图的物品：点清单里的一行选上（可多选），它用到的跟着一起做；一样都没选时两个生成按钮是灰的 ----------

let picks = null; // 最近画的那次选择（指着一行时找和它相关的几行）

/**
 * 选了哪几组设备（同一组设备的几行一起选），哪几组含在里面：选上的往下用到的（自己做的原料、喷涂用的增产剂），记着被哪几组带进来、离最近的隔几层。
 * 选了上游的，原来单选的下游就算含在里面（选了芯片，处理器不能再单选）
 */
function pickOf(res) {
  const rows = res ? res.rows.filter((row) => row.u) : [];
  const runOf = new Map(rows.map((row) => [row.name, row.u]));
  const below = (u) => [...u.r.in.map((q) => q.name), ...(u.mode && res.sp ? [res.sp.name] : [])].map((n) => runOf.get(n)).filter((v) => v && v !== u);
  const reach = (u) => {
    const d = new Map();
    for (let level = [u], k = 1; level.length; k++) {
      const next = [];
      for (const v of level) {
        for (const w of below(v)) {
          if (w === u || d.has(w)) continue;
          d.set(w, k);
          next.push(w);
        }
      }
      level = next;
    }
    return d;
  };
  const chosen = [...new Set(state.pick.map((n) => runOf.get(n)).filter(Boolean))];
  const reaches = new Map(chosen.map((u) => [u, reach(u)]));
  const tops = new Set(chosen.filter((u) => !chosen.some((v) => v !== u && reaches.get(v).has(u) && !reaches.get(u).has(v))));
  const inside = new Map(); // 含在里面的那组 → { from: [把它带进来的几组], d }
  for (const u of tops) {
    for (const [w, d] of reaches.get(u)) {
      if (tops.has(w)) continue;
      const x = inside.get(w);
      if (x) {
        x.from.push(u);
        x.d = Math.min(x.d, d);
      } else inside.set(w, { from: [u], d });
    }
  }
  return { rows, tops, inside };
}
const rowEl = (name) => [...document.querySelectorAll('.list tbody tr[data-item]')].find((tr) => tr.dataset.item === name);
const quoteAll = (list) => list.map((n) => `「${shown(n)}」`).join(/^zh/.test(window.dsphcLang) ? '' : '、'); // 外语模式隔开，好翻成那种语言的逗号（繁体同中文）

/** 选上的、含在里面的几行铺色，两个生成按钮和下面那句说明跟着变（选的时候不重画清单：铺色的过渡、键盘焦点都留着） */
/** 只选了一样目标以外的中间产物：第二个按钮出一塔一物（一塔一物一张图只做一种东西）；选了目标、选了两样以上都是无带蓝图 */
const towerPick = ({ rows, tops }) => {
  const sel = rows.filter((row) => tops.has(row.u));
  return sel.length === 1 && !sel[0].goal;
};
function renderPick(res) {
  picks = pickOf(res);
  const { rows, tops, inside } = picks;
  const byName = new Map(rows.map((row) => [row.name, row]));
  for (const tr of document.querySelectorAll('.list tbody tr[data-item]')) {
    const row = byName.get(tr.dataset.item);
    if (!row) continue;
    const inc = inside.get(row.u);
    tr.style.setProperty('--d', inc && !tr.classList.contains('inc') ? inc.d : 0); // 新含进来的按隔几层晚一点亮：从选上的那行往下一层层亮起来
    tr.classList.toggle('sel', tops.has(row.u));
    tr.classList.toggle('inc', !!inc);
    const b = tr.querySelector('.it');
    b.setAttribute('aria-pressed', String(tops.has(row.u)));
    b.title = [inc ? `含在${quoteAll(inc.from.map((u) => u.leader))}里，跟着一起做` : '', b.dataset.tip].filter(Boolean).join('\n');
  }
  for (const b of document.querySelectorAll('[data-act="blueprint"], [data-act="beltless"]')) b.setAttribute('aria-disabled', String(!tops.size));
  // 第二个按钮：只选了一样目标以外的东西是「生成一塔一物蓝图」，别的（有目标、两样以上）是「生成无带蓝图」
  const tower = towerPick(picks);
  $('#beltless-help').classList.toggle('tower', tower);
  $('[data-act="beltless"]').textContent = tower ? '生成一塔一物蓝图' : '生成无带蓝图';
  $('#beltless-help .help-btn').setAttribute('aria-label', tower ? '一塔一物是什么' : '无带流是什么');
  // 按钮下面只在一样都没选时说一句怎么选（选上了不再写做哪几样）
  $('#pick-hint').textContent = rows.length && !tops.size ? '点清单里的物品选进蓝图，可多选，它要用的东西一起做' : '';
  renderNav();
}

// ---------- 手机（640 宽以下）：两页（统计 / 清单）、底部栏、清单一行一项点开展开（样式在 index.html「手机」那段） ----------

const phone = matchMedia('(max-width: 640px)');
let page = 'stats'; // 统计（目标、外部供应、合计）/ list 清单；不记，打开都在统计
let openRow = null; // 清单里展开的那一行（物品名），一次一行；重画清单时 rowHtml 照它加 open
document.documentElement.dataset.page = page;
function setPage(p) {
  if (p === page) return;
  page = p;
  document.documentElement.dataset.page = p;
  for (const b of document.querySelectorAll('.ph-nav [data-act="ph-page"]')) b.setAttribute('aria-current', String(b.dataset.v === p));
  closeMenu();
  closePills();
  scrollTo(0, 0);
  // 内容从那一边滑进来一点（清单在右边）；减少动画时 css 不动
  const app = $('.app');
  app.classList.remove('ph-in-l', 'ph-in-r');
  void app.offsetWidth;
  app.classList.add(p === 'list' ? 'ph-in-l' : 'ph-in-r');
}
function toggleRow(name) {
  openRow = openRow === name ? null : name;
  for (const tr of document.querySelectorAll('.list tbody tr[data-item]')) tr.classList.toggle('open', tr.dataset.item === openRow);
}
/** 底部栏和「查看清单」的小字：统计写第一个目标和每分钟（不写用电），清单写几项、选了几项 */
function renderNav() {
  const g = state.goals;
  const first = g[0] ? `${shown(g[0].name)} ${num(g[0].rate || 0)}${isLaunch(g[0]) ? LAUNCH_OF.get(g[0].name).unit : '/分'}` : '还没有目标';
  $('#ph-stats').textContent = g.length > 1 ? `${first} 等 ${g.length} 个` : first;
  const n = last?.goals.length ? last.rows.length : 0;
  const sel = document.querySelectorAll('.list tbody tr.sel').length;
  const text = n ? `${n} 项${sel ? ` · 选了 ${sel}` : ''}` : '';
  $('#ph-list').textContent = text;
  $('#ph-golist-n').textContent = text;
}
// 左右滑换页：往左滑到清单，往右滑回统计；竖着滑、在设备型号那排（自己左右滑）、输入框、菜单里滑不算
let swipe = null;
document.addEventListener('touchstart', (e) => {
  swipe = null;
  if (!phone.matches || e.touches.length !== 1 || e.target.closest('.toolbar, input, .menu, .pill-menu, dialog, .ph-nav')) return;
  swipe = { x: e.touches[0].clientX, y: e.touches[0].clientY };
}, { passive: true });
document.addEventListener('touchend', (e) => {
  if (!swipe) return;
  const dx = e.changedTouches[0].clientX - swipe.x;
  const dy = e.changedTouches[0].clientY - swipe.y;
  swipe = null;
  if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
  if (dx < 0 && page === 'stats') setPage('list');
  else if (dx > 0 && page === 'list') setPage('stats');
});

/** 几行闪一下（点了含在里面的一行：闪把它带进来的那几行） */
function flashRows(names) {
  for (const name of names) {
    const tr = rowEl(name);
    if (!tr) continue;
    tr.classList.remove('flash');
    void tr.offsetWidth; // 连着点：动画从头再来
    tr.classList.add('flash');
  }
}

/** 点了一行：选上 / 取消（同一组设备的几行一起）；含在别的里面的不能单选，提示一下、把带它进来的那几行闪一下 */
function togglePick(name) {
  const { rows, tops, inside } = pickOf(last);
  const row = rows.find((x) => x.name === name);
  if (!row) return;
  const inc = inside.get(row.u);
  if (inc) {
    const from = inc.from.map((u) => u.leader);
    flashRows(rows.filter((x) => inc.from.includes(x.u)).map((x) => x.name));
    return toast(`${shown(name)}已经含在${quoteAll(from)}里，跟着一起做`);
  }
  const names = new Set(rows.filter((x) => tops.has(x.u)).map((x) => x.name));
  const on = !tops.has(row.u);
  for (const x of rows) if (x.u === row.u) on ? names.add(x.name) : names.delete(x.name);
  state.pick = [...names];
  // 选了上游的：原来单选的下游并进去，不再记着（取消上游时它们不会自己回来）
  const after = pickOf(last);
  state.pick = rows.filter((x) => after.tops.has(x.u)).map((x) => x.name);
  save();
  renderPick(last);
  const h = hoverRow;
  hoverRow = null;
  lightRows(h);
}

/** 指着选上的一行：含在它里面的几行亮一点；指着含在里面的一行：把它带进来的那几行亮一点 */
let hoverRow = null;
function lightRows(tr) {
  if (tr === hoverRow) return;
  hoverRow = tr;
  for (const x of document.querySelectorAll('.list tr.hl')) x.classList.remove('hl');
  const row = tr && picks?.rows.find((x) => x.name === tr.dataset.item);
  if (!row) return;
  const inc = picks.inside.get(row.u);
  const mates = picks.tops.has(row.u) ? picks.rows.filter((x) => picks.inside.get(x.u)?.from.includes(row.u)) : inc ? picks.rows.filter((x) => inc.from.includes(x.u)) : [];
  for (const x of mates) rowEl(x.name)?.classList.add('hl');
}

/** 一样都没选就点了生成：清单不在眼前就滚过去，各行的物品格闪两下，按钮下面的说明也闪一下 */
function nudgePick() {
  const list = $('.list');
  if (!last?.goals.length) return toast('先选一个目标，再生成蓝图');
  if (!list || !pickOf(last).rows.length) return toast('这一页没有要自己做的东西了');
  for (const el of [list, $('#pick-hint')]) {
    el.classList.remove('nudge');
    void el.offsetWidth;
    el.classList.add('nudge');
  }
  const r = list.getBoundingClientRect();
  if (r.top > innerHeight - 160 || r.bottom < 160) list.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

/**
 * 选上的那几样连同它们用到的，交给 fn 生成蓝图。选的正好是全部目标就是整条线（和全选时一样）；
 * 不然每样选的照还要做的量（减去没选进来的配方顺带产出的）当目标，照这一页的设置重算一遍，台数和清单上一样
 */
function picked(res, fn) {
  const { rows, tops, inside } = pickOf(res);
  const goalRows = rows.filter((row) => row.goal);
  if (goalRows.length && goalRows.every((row) => tops.has(row.u))) return fn(res);
  const own = new Set(rows.filter((row) => tops.has(row.u) || inside.has(row.u)).map((row) => row.name));
  // 还要这组工厂做多少：减去没选进来的配方顺带产出的
  const left = (name) => {
    const row = res.rows.find((x) => x.name === name && x.u);
    if (!row) return 0;
    let other = 0;
    for (const u of res.runs.values()) if (!u.by.some((n) => own.has(n))) for (const o of u.r.out) if (o.name === name) other += o.n * u.v * u.x;
    return row.need - other;
  };
  const goals = [];
  // 顺序：原来的目标在前，再按清单
  for (const name of new Set([...res.goals.map((g) => g.name), ...rows.map((row) => row.name)])) {
    const row = rows.find((x) => x.name === name);
    if (!row || !tops.has(row.u)) continue;
    const rate = left(name);
    if (rate > 1e-6) goals.push({ name, rate });
  }
  if (!goals.length) {
    toast('选的这几样，别的配方顺带产出的就够用了，蓝图里没有要做的东西');
    return null;
  }
  const keep = state;
  try {
    state = { ...keep, goals };
    return fn(solve());
  } finally {
    state = keep;
  }
}
const needIn = (res, name) => res.rows.find((row) => row.name === name)?.need ?? res.raw.find((x) => x.name === name)?.need ?? 0;

// ---------- 发给我们服务器的事件：打开页面、分享、两个生成按钮。这是普通脚本，import 不了 web/src/telemetry.js，照它抄一份：
// 格式、地址、localStorage 的两个开关、哪儿发哪儿不发都一样（server/report/README.md）。不带个人信息；session 是这次打开页面随手生成的随机串，换一页、刷新就是新的 ----------
const SITE_VERSION = /*__VERSION__*/null; // 网页版本：tools/build-web.js 抄进 web/dist 时填上
const OLD_UI = '4.6.4'; // 玩家看到的版本，同 web/src/telemetry.js 的 OLD_UI
const REPORT_BASE = 'https://report.dspbp.com';
function storedReport(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
/** 网站上发，本地文件、localhost、说过不发的（entry.js 的 askNotrack）不发（开发时 localStorage 的 dsp-handcraft:report-test 打开） */
function reportOn() {
  if (storedReport('dsp-handcraft:report-test')) return true;
  if (storedReport('dsphc-notrack')) return false;
  return location.protocol.startsWith('http') && !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) && !location.hostname.endsWith('.localhost');
}
const SESSION = (() => {
  try {
    return crypto.randomUUID().replace(/-/g, '').slice(0, 12);
  } catch {
    return Math.random().toString(36).slice(2, 14);
  }
})();
/** 发一条（发不出去就算了，不影响页面） */
function track(kind, fields = {}) {
  try {
    if (!reportOn()) return;
    const body = JSON.stringify({ kind, page: 'calc', version: SITE_VERSION, ui: OLD_UI, lang: window.dsphcLang ?? null, host: location.hostname, session: SESSION, ...fields });
    const url = `${storedReport('dsp-handcraft:report-url') || REPORT_BASE}/report`;
    if (!navigator.sendBeacon?.(url, body)) fetch(url, { method: 'POST', body, mode: 'no-cors', keepalive: true }).catch(() => {});
  } catch {
    /* 报不出去不影响页面 */
  }
}
window.dsphcTrackOpen?.('calc', SITE_VERSION, { session: SESSION, send: track }); // 打开了记一条（calc-ext.js；直接开源文件时没有它，不记）

// ---------- 生成蓝图：带到同目录的蓝图生成器 generator.html（#plan= 的写法见 web/src/handoff.js，同 DSQ 的 Scripts/handcraft-link.js） ----------

const MAKERS = {
  制作台: { type: 4, factories: [2303, 2304, 2305, 2318] },
  冶炼设备: { type: 1, factories: [2302, 2315, 2319] },
  化工设备: { type: 2, factories: [2309, 2317] },
  原油精炼机: { type: 3, factories: [2308] },
  粒子对撞机: { type: 5, factories: [2310] },
  研究站: { type: 15, factories: [2901, 2902] },
};
const BP_KIND = { 制作台: 'assembler', 冶炼设备: 'smelter', 化工设备: 'chemical', 研究站: 'lab' };

function blueprintPlan(res) {
  const ids = GAME_IDS;
  const plan = { from: '量产量化计算器', targets: [], ext: [], recipes: {} };
  for (const g of res.goals) if (ids[g.name]) plan.targets.push({ id: ids[g.name], rate: Number(g.rate.toFixed(3)) });
  // 外部供应：自己改成外部供应、原料的（同老页面的「排除」）；默认就当原料的（如轨道采集的氢）照旧由蓝图页自己定。
  // 左栏珍奇矿点成「有」、直接开采的（有机晶体这种本来能做的），蓝图页那边也得当原矿
  const minedByChoice = (name) => state.rare[name] === true && (PRODUCERS.get(name) || []).some((r) => !r.source);
  for (const x of res.raw) if (ids[x.name] && (['ext', 'raw'].includes(state.recipe[x.name]) || minedByChoice(x.name))) plan.ext.push(ids[x.name]);
  const defs = { items: [], recipes: [] };
  const named = new Set();
  const votes = {};
  for (const u of res.runs.values()) {
    const r = u.r;
    if (r.gameId) for (const name of u.by) if (ids[name]) plan.recipes[ids[name]] = r.gameId;
    const maker = MAKERS[r.kind];
    const all = [...r.q, ...r.s];
    if (maker && r.gameId && all.every((x) => ids[x.name])) {
      for (const x of all) {
        if (named.has(x.name)) continue;
        named.add(x.name);
        defs.items.push({ ID: ids[x.name], Name: x.name });
      }
      defs.recipes.push({ ID: r.gameId, Type: maker.type, Factories: maker.factories, Items: r.q.map((x) => ids[x.name]), ItemCounts: r.q.map((x) => x.n), Results: r.s.map((x) => ids[x.name]), ResultCounts: r.s.map((x) => x.n), TimeSpend: Math.round(r.t * 60), Proliferator: r.noExtra === null ? 0 : r.noExtra ? 1 : 3 });
    }
    // 设备：每类取用得最多的那种（蓝图页每类只选一种）
    const bk = BP_KIND[r.kind];
    const id = u.machine && ids[u.machine[0]];
    if (bk && id) {
      votes[bk] ||= {};
      votes[bk][id] = (votes[bk][id] || 0) + 1;
    }
  }
  if (defs.recipes.length) plan.defs = defs;
  for (const [kind, bk] of Object.entries(BP_KIND)) {
    const v = votes[bk] || {};
    const best = Object.keys(v).sort((a, b) => v[b] - v[a])[0] || ids[state.kind[kind]];
    if (best) plan[bk] = String(best);
  }
  plan.belt = String(state.belt + 1);
  // 增产剂：等级全线一个；每行实际的喷法逐道带过去（sprayOf：游戏配方 ID → 'extra' / 'speed' / 'none'），蓝图生成器照着喷
  // （2026/12/20 起生成器默认每道都喷，见 web/src/handoff.js）。spray 给没列的配方用（这边没有游戏配方 ID 的）：有一行喷就带等级，顶栏全加速时带加速
  const runs = [...res.runs.values()];
  if (state.spray.level && runs.some((u) => u.mode)) {
    plan.spray = state.spray.mode === 'speed' ? `${state.spray.level}|speed` : String(state.spray.level);
    plan.sprayMode = state.spray.mode; // 顶栏的喷法：生成器「怎么喷」照它勾上（12/21 起那边也有四种），逐道的照 sprayOf
    plan.sprayOf = {};
    for (const u of runs) if (u.r.gameId) plan.sprayOf[u.r.gameId] = u.mode ?? 'none';
  } else plan.spray = '0';
  // 研究站叠层、物流站出货叠几层：新页面不再单独设，照生成器的默认带过去（运输站集装物流 3 级，叠 4 层）
  plan.labstack = 15;
  plan.pile = '4';
  return plan;
}

function openBlueprint() {
  if (!pickOf(last).tops.size) {
    if (phone.matches && last?.goals.length && pickOf(last).rows.length) {
      setPage('list');
      toast('点清单里的一行，再点「选进蓝图」');
    }
    return nudgePick();
  }
  const plan = picked(last, blueprintPlan);
  if (!plan) return;
  plan.auto = false; // 蓝图页先只填好，等用户改好数量自己点「生成蓝图」
  track('calc', { detail: 'belt', targets: plan.targets.map((t) => ({ target: t.id ?? t.target, rate: t.rate })) });
  openGenerator(plan);
}
/**
 * 蓝图生成器的地址（不带 #）：同目录的 generator.html；公开网站上是上一层的生成器入口（index.html 的 dsphcGen），网站上走 / 和 /en/，本地文件照文件名。
 * 语言跟这一页（只靠地址定的那次也一样）。「生成蓝图」开的新标签页和页头工具菜单的「蓝图生成器」都用它
 */
function genHref() {
  const lang = window.dsphcLang !== 'zh' || new URLSearchParams(location.search).has('lang') ? `?lang=${window.dsphcLang}` : '';
  let gen = window.dsphcGen || 'generator.html';
  if (location.protocol !== 'file:') gen = gen.replace(/(^|\/)index\.html$/, '$1');
  return gen + lang;
}
/**
 * 在新标签页开蓝图生成器，带上方案（#plan=）；生成无带蓝图时方案里标上 beltless。
 * 要在点击的处理里同步调用（浏览器只放行点击当下开的新页面，隔了 await 会被当弹窗拦下）；
 * noopener：新页面单独一个进程，排布的内存不和计算器挤，那边也不用回传什么
 */
function openGenerator(plan) {
  const p = { ...plan, via: SESSION }; // via：那边的 open 带上它，两页接成一趟（新标签页读不到这边的 sessionStorage）
  window.open(`${genHref()}#plan=${encodeURIComponent(JSON.stringify(p))}`, '_blank', 'noopener');
}

// ---------- 右上角「分享」：复制这一页的地址加 ?s=<短码>（web/src/share-code.js，写法见 web/src/handoff.js 开头「分享短码」；编解码在 calc-ext.js 里，
// 挂在 window.dsphcShareCode）。方案同带给蓝图生成器的那份（blueprintPlan，整页的目标，不看选了哪几行），设备和增产剂照顶栏（sprayMode 是这边的喷法）；
// 配方、外部供应和新页面默认一样的不写，短码里设备这几样和默认值表一样的也不写。
// 别人打开时 bringBackFromHash 开一个新页面放进去。只在公开网站和本机开发时显示（同 handoff.js 的 shareAllowed）----------
const SHARE_CODE = window.dsphcShareCode; // 没载入 calc-ext.js（直接开 web/calc 里没打包的源文件）时没有，不显示「分享」
function shareOn() {
  if (!SHARE_CODE) return false;
  try {
    if (window.top !== window || !/^https?:$/.test(location.protocol)) return false;
  } catch {
    return false;
  }
  return /^(?:(?:www\.)?dspbp\.com|localhost|127\.0\.0\.1|\[::1\]|.+\.localhost)$/.test(location.hostname);
}
function sharePlanOf(res) {
  if (!res?.goals?.length) return null;
  const plan = blueprintPlan(res);
  if (!plan.targets.length) return null;
  delete plan.defs;
  delete plan.sprayOf; // 分享短码不带逐行的喷法（同顶栏以外的逐行设置）
  for (const [kind, bk] of Object.entries(BP_KIND)) if (MACHINE_ID[state.kind[kind]]) plan[bk] = String(MACHINE_ID[state.kind[kind]]);
  const level = state.spray.level;
  plan.spray = !level ? '0' : state.spray.mode === 'speed' ? `${level}|speed` : String(level);
  plan.sprayMode = state.spray.mode;
  // 和新页面默认一样的配方、外部供应不写（同 bringBack 读回来时的比法：新页面的设置下，默认就是这个配方、默认就不做）
  const names = new Map(Object.entries(GAME_IDS).map(([name, id]) => [Number(id), name]));
  const keep = state;
  state = structuredClone(BASE);
  try {
    for (const [id, rid] of Object.entries(plan.recipes)) if (sourceOf(names.get(Number(id)))?.key === `g${Number(rid)}`) delete plan.recipes[id];
    plan.ext = plan.ext.filter((id) => !names.has(id) || sourceOf(names.get(id)) !== null);
  } finally {
    state = keep;
  }
  return plan;
}
async function copyShare(b) {
  const plan = sharePlanOf(last);
  const code = plan && SHARE_CODE?.encodeShare(plan);
  const url = `${location.origin}${location.pathname}${code ? `?s=${code}` : ''}`;
  // 没有可分享的方案：分享这个网站的地址，有系统分享面板的走它（带页面标题），取消了不算分享；不让用的退回复制
  if (!code && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title: document.title, url });
      track('share', { detail: 'link' });
      return;
    } catch (e) {
      if (e?.name === 'AbortError') return;
    }
  }
  track('share', { detail: 'link' });
  try {
    await navigator.clipboard.writeText(url);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = url;
    document.body.append(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
  const label = b.querySelector('span');
  label.textContent = '已复制';
  clearTimeout(copyShare.timer);
  copyShare.timer = setTimeout(() => (label.textContent = '分享'), 2000);
}

/**
 * 带回来的方案里目标以外的几样（分享链接带的；蓝图生成器带回来的只有目标，这里都是空的），只收认得出的。
 * look.name(物品 ID) → 物品名（不认识为空），look.recipe(物品名, 配方 key) → 这个物品有没有这个配方，look.mined(物品名) → 能不能直接开采。
 * 返回 recipe：{ 物品名: 配方 key | 'ext' 外部供应 | 'raw' 当原料 }（外部供应盖过配方），tech：全站科技选项的写法（putTech 收，认不出的它不管）
 */
function planExtras(p, look) {
  const recipe = {};
  const rs = p && p.recipes && typeof p.recipes === 'object' && !Array.isArray(p.recipes) ? p.recipes : {};
  for (const [id, rid] of Object.entries(rs)) {
    const name = look.name(Number(id));
    const key = `g${Number(rid)}`;
    if (name && Number(rid) > 0 && look.recipe(name, key)) recipe[name] = key;
  }
  for (const id of Array.isArray(p?.ext) ? p.ext : []) {
    const name = look.name(Number(id));
    if (name) recipe[name] = look.mined(name) ? 'raw' : 'ext';
  }
  const tech = {};
  if (['1', '2', '3'].includes(String(p?.belt))) tech.belt = String(p.belt);
  for (const k of ['assembler', 'smelter', 'chemical', 'lab']) if (Number.isInteger(Number(p?.[k])) && Number(p[k]) > 0) tech[k] = String(Number(p[k]));
  const m = /^([0-3])(\|speed)?$/.exec(typeof p?.spray === 'string' ? p.spray : '');
  if (m) {
    const level = Number(m[1]);
    const mode = ['extra', 'speed', 'machines', 'power'].includes(p.sprayMode) ? p.sprayMode : !level ? undefined : m[2] ? 'speed' : 'extra';
    tech.spray = { level, mode };
  }
  return { recipe, tech };
}

// ---------- 蓝图生成器带回来的目标：那边页头工具菜单的「量产计算器」点了，跳过来时地址带 #plan=（写法同 web/src/handoff.js，
// 只用 targets：[{ id: 游戏物品 ID, rate: 每分钟, recipe?: 目标自己的配方 ID }]）。换掉现在的目标（设备和增产剂照全站的科技选项；
// 目标的配方照带回来的，消耗页的阵列靠它：风电 30 MW 不是每分钟做 30 台风力涡轮机，别的配方、外部供应不带），几秒内能撤销；
// 和现在的目标一模一样就不动；计算器里没有的物品不带。分享链接（?s=）也走这里 ----------
function bringBack(targets, p = {}) {
  const share = p.from === 'share'; // 分享链接：这几句说的是蓝图生成器，不说
  // 消耗页按台、座填的阵列（同 app.js），不能按每分钟制造几台算。
  const countArrays = { 2206: [9325], 2202: [9326], 2105: [9327], 2901: [9328], 3002: [9329], 3001: [9330, 9331, 9332], 3003: [9333, 9334, 9335], 3004: [9336, 9337], 3005: [9338, 9339, 9340] };
  const names = new Map(Object.entries(GAME_IDS).map(([name, id]) => [Number(id), name]));
  const goals = [];
  const recipe = {};
  for (const t of targets) {
    const name = names.get(Number(t?.id));
    const rate = Number(t?.rate);
    if (!name || !(rate > 0) || !(PRODUCERS.has(name) || ICON_AT.has(name))) continue;
    if (countArrays[t.id]?.includes(Number(t.recipe ?? p.recipes?.[t.id]))) return toast(`计算器还算不了${shown(name)}阵列`);
    const same = goals.find((g) => g.name === name);
    if (same) {
      if (!LAUNCH_KEYS.get(name)?.has(recipe[name])) same.rate = Number((same.rate + rate).toFixed(3));
      continue;
    }
    goals.push({ name, rate: Number(rate.toFixed(3)) });
    const key = `g${Number(t.recipe)}`;
    if ((PRODUCERS.get(name) || []).some((r) => r.key === key)) recipe[name] = key;
  }
  if (!goals.length) return share ? undefined : toast('蓝图生成器的目标计算器里没有，没带回来');
  // 分享链接带的配方、外部供应：和新页面默认一样的不记（目标自己的配方照上面的）
  const extra = planExtras(p, { name: (id) => names.get(id), recipe: (name, key) => (PRODUCERS.get(name) || []).some((r) => r.key === key && !r.source), mined: isRawByNature });
  const keep = state;
  state = { ...structuredClone(BASE), recipe: { ...recipe } };
  try {
    for (const [name, v] of Object.entries(extra.recipe)) {
      if (recipe[name] || (goals.some((g) => g.name === name) && (v === 'ext' || v === 'raw'))) continue;
      const now = sourceOf(name);
      if (v === 'ext' || v === 'raw' ? now !== null : now?.key !== v) recipe[name] = v;
    }
  } finally {
    state = keep;
  }
  const key = (gs, rs) => JSON.stringify(gs.filter((g) => g.name).map((g) => [g.name, Number(Number(g.rate).toFixed(3)), rs[g.name] || '']).sort());
  // 生成器只带回目标。分享链接即使目标相同，仍可能换设备、配方、外部供应和喷涂。
  if (!share && key(state.goals, state.recipe) === key(goals, recipe)) return;
  const before = state;
  const s = structuredClone(BASE);
  s.goals = goals;
  s.recipe = recipe;
  s.kind = { ...state.kind };
  s.spray = { ...state.spray };
  s.belt = state.belt;
  if (Object.keys(extra.tech).length) putTech(s, extra.tech); // 分享链接带的设备、传送带、增产剂：只放进这份，不改全站的科技选项
  state = s;
  closeMenu();
  closePills();
  update({ goals: true, toolbar: true });
  toast(share ? '换成了分享链接里的目标' : '换成了蓝图生成器的目标', {
    label: '撤销',
    run: () => {
      state = before;
      update({ goals: true, toolbar: true });
    },
  });
}
/** 地址里带回来的 #plan=、分享短码 ?s=：读完去掉（刷新不再开）。短码解不出来的当没有 */
function bringBackFromHash() {
  const params = new URLSearchParams(location.search);
  if (params.has('s')) {
    const code = params.get('s');
    params.delete('s');
    const rest = params.toString();
    history.replaceState(null, '', location.pathname + (rest ? `?${rest}` : '') + location.hash);
    const p = SHARE_CODE?.decodeShare(code);
    if (p && !p.tower) bringBack(p.targets, p); // 生成器一塔一物的链接写的是几带、几座，不是每分钟：这边不认
  }
  const m = /(?:^#|&)plan=([^&]*)/.exec(location.hash);
  if (!m) return;
  history.replaceState(null, '', location.pathname + location.search);
  let p = null;
  try {
    p = JSON.parse(decodeURIComponent(m[1]));
  } catch {
    return;
  }
  if (Array.isArray(p?.targets)) bringBack(p.targets, p);
}

// ---------- 生成无带蓝图：开蓝图生成器、标成无带的（beltless），到了那边点「生成蓝图」才照那边的设置出 ----------
// 只选了一样目标以外的东西时是生成一塔一物蓝图：标成 tower，产量往上取到 0.01 带（1 带 = 带速 × 站出货叠的层数，同蓝图页），那边照几带填
function makeBeltless() {
  const pick = pickOf(last);
  if (!pick.tops.size) return nudgePick();
  // 和「生成蓝图」一样开蓝图生成器：那边出图、看数、复制
  const plan = picked(last, blueprintPlan);
  if (!plan) return;
  plan.auto = false;
  if (towerPick(pick)) {
    plan.tower = true;
    const perBelt = { 1: 360, 2: 720, 3: 1800 }[plan.belt] * Number(plan.pile);
    for (const t of plan.targets) t.rate = Number((Math.ceil(t.rate / perBelt * 100 - 1e-9) / 100 * perBelt).toFixed(3));
  } else plan.beltless = true;
  track('calc', { detail: plan.tower ? 'tower' : 'beltless', targets: plan.targets.map((t) => ({ target: t.id ?? t.target, rate: t.rate })) });
  openGenerator(plan);
}

/** 右上角的深浅色按钮（同生成器，12/10 以前在左栏最下面）：图标和字写点了以后换成哪种；换色本身在 index.html 开头那段（window.dsphcTheme） */
function renderTheme() {
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  const b = $('#theme');
  b.querySelector('.ico').className = `ico ${dark ? 'i-sun' : 'i-moon'}`;
  b.querySelector('span').textContent = dark ? '浅色模式' : '深色模式';
  b.title = `换成${dark ? '浅色' : '深色'}；平常跟系统，系统自己换深浅色时又跟系统`;
}
addEventListener('themechange', renderTheme);

/**
 * 左上角名字右边的语言下拉（同蓝图生成器页头）：按钮写这一页的语言，点开列出页面有的几种（写那种语言自己的叫法）；选了记下（dsphc-lang，蓝图生成器也认）、重新打开。浏览器不让存时带在地址上。
 * 公开网站上各语言一个入口（/calc/、/en/calc/ …，web/site.js）：选的语言有入口就跳过去（同蓝图生成器 app.js），嵌在别的网站里的原地重开
 */
const LANG_NAMES = { zh: '简体中文', 'zh-hant': '繁體中文', en: 'English', fr: 'Français', de: 'Deutsch', ja: '日本語', ko: '한국어', es: 'Español', ru: 'Русский' };
function renderLang() {
  const langs = window.dsphcLangs ?? { zh: 'zh-CN', en: 'en' };
  const cur = window.dsphcLang;
  const b = $('#lang-btn');
  b.querySelector('span').textContent = LANG_NAMES[cur] ?? cur;
  b.title = LANG_NAMES[cur] ?? cur; // 词间有空格的语言、手机上按钮只有图标：悬停和读屏靠它
  b.setAttribute('aria-label', b.title);
  b.lang = langs[cur] ?? cur;
  $('#lang-menu').innerHTML = Object.keys(langs)
    .map((l) => `<button class="menu-item" type="button" role="menuitemradio" aria-checked="${l === cur}" data-act="lang" data-lang="${l}" lang="${langs[l]}">${LANG_NAMES[l] ?? l}</button>`)
    .join('');
}
function closeLang() {
  if ($('#lang-menu').hidden) return;
  $('#lang-menu').hidden = true;
  $('#lang-btn').setAttribute('aria-expanded', 'false');
}
function switchLang(to) {
  const href = window.dsphcAlt?.[to]; // 网站上那种语言的入口（相对这一页），同名的文件
  const url = new URL(href != null ? href + location.pathname.split('/').pop() : location.href, location.href);
  if (href != null) {
    url.search = location.search;
    url.hash = location.hash;
    if (url.protocol !== 'file:') url.pathname = url.pathname.replace(/\/index\.html$/, '/'); // 网站上走目录（/calc/、/en/calc/ 这样），本地文件照文件名
  }
  try {
    localStorage.setItem('dsphc-lang', to);
    url.searchParams.delete('lang');
  } catch {
    url.searchParams.set('lang', to);
  }
  if (url.href === location.href) location.reload();
  else location.replace(url);
}
window.dsphcSetLang = switchLang; // 页面底下「This page is in Chinese」那条提示点了也走这里

/** 底部提示；action：{ label, run } 时右边多一个按钮（如「撤销」），多留几秒；ms：话长时自己定留多久 */
function toast(msg, action, ms = 0) {
  let t = $('.toast');
  if (!t) {
    t = document.createElement('div');
    t.className = 'toast';
    t.setAttribute('role', 'status');
    document.body.append(t);
  }
  t.replaceChildren(msg);
  delete t.dataset.undone;
  if (action) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = action.label;
    b.addEventListener('click', () => {
      hideToast(t);
      action.run();
    });
    t.append(b);
  }
  t.classList.remove('out'); // 正在退场时又来一条：原地回来，不闪
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => hideToast(t), ms || (action ? 6000 : 3600));
}
/** 提示框退场：往下淡出（样式里 .toast.out，150ms），播完再藏起来 */
function hideToast(t) {
  t.classList.add('out');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => {
    t.hidden = true;
    t.classList.remove('out');
  }, 150);
}

// ---------- 事件 ----------

const closePills = (except) => {
  for (const w of document.querySelectorAll('.pill-wrap.open')) if (w !== except) w.classList.remove('open');
};

document.addEventListener('click', (e) => {
  if (e.target.closest('.n-edit')) return; // 正在改每分钟
  const menuOpen = !$('#menu').hidden || !$('#lang-menu').hidden || !!document.querySelector('.pill-wrap.open'); // 这一下要是只为关掉开着的菜单，不算点清单的行
  const pick = e.target.closest('[data-pick]');
  if (pick) return pickGoal(pick.dataset.pick);
  const launch = e.target.closest('[data-launch]');
  if (launch) return pickGoal(launch.dataset.launch, true);
  // 目标卡上没有按钮、输入框的地方也当点了目标：整张卡都能换（用户 12/11）
  const goalCard = e.target.closest('#goals .goal');
  if (goalCard && !menuOpen && !e.target.closest('button, input, label, a')) return openPicker(Number(goalCard.querySelector('.target-btn')?.dataset.i ?? 0));
  const pillBtn = e.target.closest('.pill');
  if (pillBtn) {
    const w = pillBtn.parentElement;
    closePills(w);
    w.classList.remove('shut');
    w.classList.toggle('open');
    return;
  }
  if (!e.target.closest('.pill-wrap')) closePills();
  if (!e.target.closest('#dock')) closeDock();
  if (!e.target.closest('.help-btn')) closeHelp();
  if (!e.target.closest('.lang-wrap')) closeLang();
  if (!e.target.closest('#menu') && !e.target.closest('[data-act="recipe"],[data-act="machine"],[data-act="level"],[data-act="spray-menu"]')) closeMenu();
  if (e.target === $('#picker')) return $('#picker').close(); // 点弹窗外面的暗处
  const t = e.target.closest('[data-act]');
  // 手机：点清单里的一行（物品名或空白处）是展开 / 收起这一行，选进蓝图用展开以后的按钮
  const rowTr = e.target.closest('.list tbody tr[data-item]');
  // 展开着的那一行：只有点上面物品那一栏才收起，点下面设备、增产剂、配方那几行里没有按钮的地方（小字、精确台数）不动
  if (phone.matches && rowTr && !menuOpen && (!t || t.classList.contains('it'))) return rowTr.classList.contains('open') && !e.target.closest('td.c-item') ? undefined : toggleRow(rowTr.dataset.item);
  if (!t) {
    // 清单里一行的空白处（不是按钮）：和点物品名一样，选上 / 取消；正在拖着选字的不算
    const tr = e.target.closest('.list tbody tr[data-item]');
    if (tr && !menuOpen && !String(getSelection())) togglePick(tr.dataset.item);
    return;
  }
  if (t.disabled) return;
  const v = t.dataset.v;
  const i = Number(t.dataset.i);
  switch (t.dataset.act) {
    case 'theme':
      return window.dsphcTheme?.(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
    case 'lang-menu': {
      const open = $('#lang-menu').hidden;
      $('#lang-menu').hidden = !open;
      t.setAttribute('aria-expanded', String(open));
      return;
    }
    case 'lang':
      closeLang();
      return t.dataset.lang === window.dsphcLang ? undefined : switchLang(t.dataset.lang);
    case 'pick':
      return openPicker(Number(t.dataset.i));
    case 'add-goal':
      return openPicker(state.goals.length);
    case 'rm-goal':
      return commit(() => state.goals.splice(Number(t.dataset.i), 1), { goals: true });
    case 'quick':
      return commit(() => {
        state.goals = [{ name: t.dataset.item, rate: 60 }];
        autoPick();
      }, { goals: true });
    case 'ext-rm':
      return commit(() => delete state.recipe[t.dataset.item]);
    case 'rare-off':
      return commit(() => setRare(t.dataset.item, false));
    case 'rare':
      // 弹窗右边一列的珍奇矿卡、左栏虚线的珍奇矿：开着（这条线在用）点了是「这个星球没有」，没开的点了是「有」
      return commit(() => setRare(t.dataset.item, t.getAttribute('aria-pressed') !== 'true'));
    case 'raw-like':
      return commit(() => setRawLike(t.dataset.item, t.getAttribute('aria-pressed') !== 'true'));
    case 'close-picker':
      return $('#picker').close();
    case 'ext-edit':
      return openExt();
    case 'close-ext':
      return $('#ext-dialog').close();
    case 'view': {
      // 合计的方块：换下面那块；用键盘按的，焦点留在新选中的方块上
      const kept = !!document.activeElement?.closest?.('#stats');
      view = t.dataset.v;
      renderSummary(last);
      if (kept) $(`#tab-${view}`)?.focus();
      return;
    }
    case 'dock':
      dockView = dockView === t.dataset.v ? null : t.dataset.v;
      return renderSummary(last);
    case 'pick-row':
      return menuOpen ? undefined : togglePick(t.dataset.item);
    case 'ph-page':
      return setPage(t.dataset.v);
    case 'spray-menu':
      return openMenu(state.spray.level ? 'spray' : 'level', t.dataset.key, t);
    case 'blueprint':
      return openBlueprint();
    case 'beltless':
      return makeBeltless();
    case 'share':
      return copyShare(t);
    case 'help': {
      placeTip();
      const open = $('#beltless-help').classList.toggle('open');
      t.setAttribute('aria-expanded', String(open));
      return;
    }
    case 'recipe':
    case 'machine':
    case 'level':
      return openMenu(t.dataset.act, t.dataset.item ?? t.dataset.key, t);
    case 'pick-recipe':
    case 'pick-machine':
    case 'pick-level':
      return pickFromMenu(t.dataset.act, v);
    case 'row-spray': {
      // 点自己单独选过的那档、或者正好是顶栏给的那档：改回跟顶栏；别的记成这一行单独选的
      const key = t.dataset.key;
      if (t.closest('#menu')) closeMenu(); // 手机上从增产剂下拉里点的
      if (!state.spray.level) {
        // 不喷增产剂：停在「无」，点了不变；要喷先选等级
        if (v !== 'none') toast('不喷增产剂：要喷先点前面的图标选等级');
        return;
      }
      return commit(() => {
        if (state.sprayOf[key] === v || v === wayMode(BY_KEY.get(key))) delete state.sprayOf[key];
        else state.sprayOf[key] = v;
      });
    }
  }
  // 增产剂换等级：菜单留着，好比一比几种喷法的数
  if (t.dataset.act === 'spray-level') {
    t.closest('.pill-wrap').classList.add('open');
    commit(() => (state.spray = { ...state.spray, level: Number(v) }), { toolbar: true });
    return shareTech();
  }
  // 顶栏下拉里选了一项：关掉菜单，鼠标移开之前悬停也不再弹出
  const wrap = t.closest('.pill-wrap');
  if (wrap) {
    wrap.classList.remove('open');
    wrap.classList.add('shut');
    wrap.addEventListener('mouseleave', () => wrap.classList.remove('shut'), { once: true });
  }
  if (t.dataset.act === 'belt') commit(() => (state.belt = Number(v)), { toolbar: true });
  else if (t.dataset.act === 'kind') {
    const [kind, name] = v.split('|');
    commit(() => {
      state.kind[kind] = name;
      // 和顶栏一样了的单独设置就不用记了
      for (const k of Object.keys(state.machineOf)) if (state.machineOf[k] === name && BY_KEY.get(k)?.kind === kind) delete state.machineOf[k];
    }, { toolbar: true });
  } else if (t.dataset.act === 'spray-way') commit(() => (state.spray = { level: Number(t.dataset.l), mode: v }), { toolbar: true });
  else if (t.dataset.act === 'tune') commit(() => applyTune(TUNES[Number(v)]), { toolbar: true });
  if (['belt', 'kind', 'spray-way', 'tune'].includes(t.dataset.act)) shareTech(); // 别的档、别的页面跟着换
});

// 增产剂菜单要打开了：几种喷法的数还没算就马上算
for (const ev of ['pointerover', 'focusin']) $('#toolbar').addEventListener(ev, (e) => e.target.closest?.('.spray-wrap') && fillWays(true));

// 合计的方块：用鼠标时指着停一下（HOVER_MS）再换下面那块明细，不用点；一路划过去不跟着换（手指照旧点）
const HOVER_MS = 300;
let hoverTile = null;
let hoverTimer = 0;
const dropHover = () => {
  clearTimeout(hoverTimer);
  hoverTile = null;
};
$('#stats').addEventListener('pointerover', (e) => {
  if (e.pointerType !== 'mouse' || !last) return;
  const v = e.target.closest?.('.stat')?.dataset.v ?? null;
  if (v === hoverTile) return; // 还在同一块里（指到了里面的字）：接着等
  dropHover();
  if (!v || v === view) return;
  hoverTile = v;
  hoverTimer = setTimeout(() => {
    hoverTile = null;
    if (view === v || !last) return;
    view = v;
    renderSummary(last);
  }, HOVER_MS);
});
$('#stats').addEventListener('pointerleave', dropHover);

$('#body').addEventListener('pointerover', (e) => lightRows(e.target.closest?.('.list tbody tr[data-item]') || null));
$('#body').addEventListener('pointerleave', () => lightRows(null));
// 每行增产剂三个按钮的提示：指着、键盘移上去时才算（每次重画清单都是新按钮）
for (const ev of ['pointerover', 'focusin']) {
  $('#body').addEventListener(ev, (e) => {
    const b = e.target.closest?.('.seg-b');
    if (!b || b.disabled || b.dataset.tip) return;
    b.dataset.tip = '1';
    b.title = segTip(b);
  });
}

// 改数的时候输入框跟着字数变宽
$('#body').addEventListener('input', (e) => {
  const el = e.target.closest?.('.n-edit');
  if (el) el.style.cssText = fitWidth(el.value);
});
// 清单里改某样东西的每分钟、某组设备的台数：所有目标乘同一个比例，让这一样正好是填的数（台数照不取整的算）
$('#body').addEventListener('change', (e) => {
  const el = e.target.closest?.('.n-edit');
  if (!el || !last) return;
  const cur = el.dataset.key ? [...last.runs.values()].find((u) => u.r.key === el.dataset.key)?.count || 0 : needIn(last, el.dataset.item);
  const v = parseFloat(el.value);
  if (!(v > 0) || !(cur > EPS)) return update();
  const k = v / cur;
  commit(() => state.goals.forEach((g) => g.rate > 0 && (g.rate = Math.round(g.rate * k * 1e4) / 1e4)), { goals: true });
});
$('#body').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.closest?.('.n-edit')) e.target.blur();
});

// 产量框：边打边算；改成这个数算不出来就撤回（框里的字先不动，还在打字），失焦或回车时框里的数对不上就写回现在的产量
const rateBox = (e) => (e.target.matches?.('input[data-i]') && state.goals[Number(e.target.dataset.i)] ? Number(e.target.dataset.i) : -1);
// 拿到焦点（或回车、失焦）时记下这个目标的产量：打到半路算不出来时回到它，不停在半路上碰巧算得出的数
let rateFrom = null;
$('#goals').addEventListener('focusin', (e) => {
  const i = rateBox(e);
  if (i >= 0) rateFrom = { i, rate: state.goals[i].rate };
});
$('#goals').addEventListener('input', (e) => {
  const i = rateBox(e);
  if (i < 0) return;
  e.target.setAttribute('style', rateW(e.target.value));
  const v = parseFloat(e.target.value);
  if (commit(() => (state.goals[i].rate = Number.isFinite(v) && v > 0 ? v : 0))) {
    const t = $('.toast'); // 接着打、算得出了：刚才那句「改回去了」还挂着就收起来
    if (t?.dataset.undone && !t.hidden) hideToast(t);
    return;
  }
  if (rateFrom?.i === i && state.goals[i].rate !== rateFrom.rate) commit(() => (state.goals[i].rate = rateFrom.rate));
});
$('#goals').addEventListener('change', (e) => {
  const i = rateBox(e);
  if (i < 0) return;
  const v = parseFloat(e.target.value);
  if ((Number.isFinite(v) && v > 0 ? v : 0) !== state.goals[i].rate) e.target.value = state.goals[i].rate || '';
  rateFrom = { i, rate: state.goals[i].rate };
});

document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (!$('#menu').hidden) {
    const a = menuFor?.anchor;
    closeMenu();
    a?.focus();
  }
  if (!$('#lang-menu').hidden) {
    closeLang();
    $('#lang-btn').focus();
  }
  closePills();
  closeHelp();
  closeDock();
});
function closeHelp() {
  const h = $('#beltless-help');
  if (!h.classList.contains('open')) return;
  h.classList.remove('open');
  h.querySelector('.help-btn').setAttribute('aria-expanded', 'false');
}
/** 问号的说明默认往下弹；下面（窗口或左栏）放不下、上面放得下时改往上 */
function placeTip() {
  const row = $('#beltless-help');
  const tip = $('#beltless-tip');
  settle();
  row.classList.remove('up');
  tip.style.cssText = 'display: block; visibility: hidden';
  const t = tip.getBoundingClientRect();
  const sideEl = row.closest('.side');
  // 宽屏左栏自己滚动、会把超出的部分裁掉，按左栏算；手机上左栏不裁，按窗口算
  const box = getComputedStyle(sideEl).overflowY === 'visible' ? { top: 0, bottom: innerHeight } : sideEl.getBoundingClientRect();
  const top = Math.max(0, box.top);
  const bottom = Math.min(innerHeight, box.bottom);
  const r = row.getBoundingClientRect();
  if (t.bottom > bottom - 8 && r.top - t.height - 8 >= top + 8) row.classList.add('up');
  tip.style.cssText = '';
}
document.addEventListener('pointerover', (e) => {
  if (e.target.closest?.('.help-btn') && !e.target.closest('.help-btn').contains(e.relatedTarget)) placeTip();
});
document.addEventListener('focusin', (e) => {
  if (e.target.closest?.('.help-btn')) placeTip();
});

addEventListener('resize', () => {
  closeMenu();
  fitPills();
  fitSheet();
  fitNav();
});

/** 页头四个工具放不放得下：量法在 index.html 页头后面那段脚本（window.dsphcFitNav），这里窗口变宽变窄、外语翻好（calc-start.js 发 resize）、分享按钮露出来以后再量 */
function fitNav() {
  window.dsphcFitNav?.();
}
addEventListener('scroll', closeMenu, { passive: true });

$('#find').addEventListener('input', renderSlots);
$('#tabs').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  pickTab = Number(b.dataset.tab);
  $('#find').value = '';
  renderSlots();
});

// ---------- 开始 ----------

document.documentElement.style.setProperty('--cols', ICON_COLS);
fitNav();
renderGoals();
renderToolbar();
renderTheme();
watchSummary();
renderLang();
$('#tool-gen').href = genHref();
// 页头工具菜单的「蓝图预览器」：同目录的 viewer.html；网站上是同语言的预览器入口（index.html 的 dsphcView），语言同生成器那样跟着这一页。
// 嵌进 DSQ 网站的那份没有这一项
if ($('#tool-view')) {
  const view = location.protocol === 'file:' ? window.dsphcView || 'viewer.html' : (window.dsphcView || 'viewer.html').replace(/(^|\/)index\.html$/, '$1');
  $('#tool-view').href = view + genHref().replace(/^[^?]*/, '');
}
renderExt();
try {
  loadData();
  // 存着的设置里有这份 data.js 不认识的物品、配方（还有旧存档的 'done' 已完成）：去掉
  state.goals = state.goals.filter((g) => PRODUCERS.has(g.name) || ICON_AT.has(g.name));
  for (const [k, v] of Object.entries(state.recipe)) if (!PRODUCERS.has(k) || (v !== 'raw' && v !== 'ext' && !BY_KEY.has(v))) delete state.recipe[k];
  if (Array.isArray(state.pick)) state.pick = state.pick.filter((n) => PRODUCERS.has(n));
  update({ goals: true });
  if (merged) toast('以前的几个页面并成了一页');
  $('#share').hidden = !shareOn();
  fitNav();
  bringBackFromHash();
} catch (err) {
  $('#body').innerHTML = `<p class="loading">配方没载入成功（${esc(err.message)}），刷新一下试试。</p>`;
}
requestAnimationFrame(() => requestAnimationFrame(() => document.documentElement.classList.remove('boot')));
// 外语：页面搭好了，载入同目录的 calc-语言.js（calc-en.js、calc-ja.js）整页翻过去、之后跟着翻（tools/build-web.js 的 calcLangEntry 按语言各打一份）；中文不载入
if (window.dsphcLang !== 'zh') {
  const s = document.createElement('script');
  s.src = new URL(`calc-${window.dsphcLang}.js`, document.currentScript?.src || location.href).href;
  s.onerror = () => document.documentElement.classList.remove('i18n-wait');
  document.head.append(s);
}
})();
