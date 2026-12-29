// 量产计算器怎么算：从旧版 web/calc/calc.js 原样搬来（游戏数据、设置补齐、展开配方解每组工厂、挑喷法、合计、珍奇矿、
// 一键换科技、选进蓝图、带给蓝图生成器的方案、分享短码的方案），只把页面上的全局变量收进 createCalc 里面。
// 旧版是 DSQ（github.com/122474363/DSQ，GPL-3.0）重做的，配方数据是同一份 dsq-data.js（打包时读成 nx:dsq，见 tools/build-next.mjs）。
// 算的结果要和旧版一字不差（test/next-calc.test.js 照线上那页抄的数对）。存设置、读全站科技选项这些碰浏览器的事在页面里（store.js）

import { rate3 } from '../../lib/format.js';
import { countForRate, ratePerBuilding } from '../../lib/energy.js';
import { consumeMode, launchMode } from '../../lib/consume.js';
import { handoffGrid, mergeRates } from '../../../src/handoff.js';
import { cleanSprayOf } from '../../../src/line-tech.js';

/** 旧档里同一样可能有好几行。照计算时的量相加，免得短码只留下第一行。 */
export function mergeGoals(goals) {
  if (goals.length === 1 && handoffGrid(goals[0].grid, goals)) return [{ ...goals[0] }];
  return mergeRates(goals.filter((g) => g.name && g.rate > 0).map(({ name, rate }) => ({ name, rate: Number(rate) })), 'name');
}

/**
 * data、gameIds：dsq-data.js 的 data、GAME_ITEM_IDS；icons：图集里的格子 [名字, 第几页, 行, 列]（同 web/calc/calc-icons.js，清单同一层照它的顺序排）
 */
export function createCalc({ data, gameIds, icons }) {
  const ICONS = icons;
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
   * 射线接收塔（透镜喷了增产剂光子更多、透镜不多用，见 fixGzSpeed 那段）；界面按座数输入。
   * 太阳能板加一道「太阳能环」配方（每块一圈平均 0.36 MW × 0.546，没有原料），能量枢纽加一道「放电」配方（每台 54 MW，每分钟吃 6 个蓄电器（满）），
   * 界面按座数输入，求解器和旧存档仍按 MW 计算。
   * 配方的游戏 ID 9311~9315 是本仓库自己定的，生成蓝图时带过去，蓝图生成器按弹射器阵列、发射井阵列、射线接收站阵列出图（worker/launchers.js 的 LAUNCHERS）。
   * 分馏塔（tile：消耗页那格是分馏塔，目标是重氢）加一道「分馏塔阵列」配方：氢集装 4 层流过每座塔 7200/分、分出 1%，每座每分钟 72 个重氢，
   * 只能加速（Mk.I~Mk.III 概率 1.25%、1.5%、2%，同游戏），吃掉的氢等于出的重氢；游戏 ID 115 是游戏里重氢分馏的配方，蓝图生成器按分馏塔阵列出图
   * （worker/launchers.js 的 FRAC_RECIPE）。老页面那道分馏塔配方（每座 18 个/分）照旧留着。
   * 火力发电机（火力发电厂）、微型聚变发电站、人造恒星每种燃料一道「发电」配方（9316~9323，第一道是默认；蓝图生成器按燃料发电阵列出图，
   * worker/launchers.js 的 FUEL_RECIPES、src/launch/fuel.js），每座满负荷的发电量：火电每台 2.16 MW、烧 2.7 MW 的燃料，聚变 15 MW，
   * 人造恒星 72 MW（奇异湮灭燃料棒 144 MW）；喷增产剂照游戏：能增产的燃料只能「增产」（多发 12.5%~25%、烧得一样快，onlyExtra），
   * 反物质、奇异湮灭燃料棒只能「加速」（功率、烧燃料一起翻）。风力涡轮机加一道「风电」配方（9324，每台 0.3 MW，按风能 100% 算，没有原料）。
   */
  const LAUNCHES = [
    { key: 'g9311', item: '电磁轨道弹射器', feed: '太阳帆', gameId: 9311, kind: '弹射器', t: 3, unit: '帆/分', aria: '每分钟弹射的太阳帆' },
    { key: 'g9312', item: '垂直发射井', feed: '小型运载火箭', gameId: 9312, kind: '发射井', t: 12, unit: '枚/分', aria: '每分钟发射的火箭' },
    { key: 'g9313', item: '射线接收站', feed: '引力透镜', feedN: 1 / 120, gameId: 9313, kind: '射线接收塔', t: 5, unit: '座', aria: '建筑数量' },
    { key: 'g9314', item: '太阳能板', feed: null, gameId: 9314, kind: '太阳能板', t: 60 / (0.36 * 0.546), unit: '座', aria: '建筑数量', noSpray: true },
    { key: 'g9315', item: '能量枢纽', feed: '蓄电器（满）', feedN: 6 / 54, gameId: 9315, kind: '能量枢纽', t: 60 / 54, unit: '座', aria: '建筑数量' },
    { key: 'g115', item: '重氢', tile: '分馏塔', feed: '氢', gameId: 115, kind: '分馏塔阵列', t: 60 / 72, unit: '/分', aria: '每分钟产量' },
    ...[['煤矿', 2.7], ['高级石墨', 6.75], ['精炼油', 4.5], ['氢', 9], ['液氢燃料棒', 54]].map(([feed, mj], i) => ({ key: `g${9316 + i}`, item: '火力发电机', feed, feedN: 75 / mj, gameId: 9316 + i, kind: '火力发电厂', t: 60 / 2.16, unit: '座', aria: '建筑数量', onlyExtra: true })),
    { key: 'g9321', item: '微型聚变发电站', feed: '氘核燃料棒', feedN: 0.1, gameId: 9321, kind: '微型聚变发电站', t: 60 / 15, unit: '座', aria: '建筑数量', onlyExtra: true },
    { key: 'g9322', item: '人造恒星', feed: '反物质燃烧棒', feedN: 1 / 120, gameId: 9322, kind: '人造恒星', t: 60 / 72, unit: '座', aria: '建筑数量' },
    { key: 'g9323', item: '人造恒星', feed: '奇异湮灭燃料棒', feedN: 1 / 1200, gameId: 9323, kind: '人造恒星', t: 60 / 144, unit: '座', aria: '建筑数量' },
    { key: 'g9324', item: '风力涡轮机', feed: null, gameId: 9324, kind: '风力涡轮机', t: 60 / 0.3, unit: '座', aria: '建筑数量', noSpray: true },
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
  // 能源阵列的 rate 是供求解和旧版读取的功率或光子产量，n 是玩家选定的座数。改变燃料和喷涂只重算 rate。
  function energyPer(s, name) {
    const L = LAUNCH_BY_KEY.get(s.recipe[name]);
    if (L?.unit !== '座') return 0;
    const level = L.noSpray || s.sprayOf?.[L.key] === 'none' ? 0 : s.spray.level;
    return ratePerBuilding(L.gameId, level);
  }
  function amount(s, g) {
    const per = energyPer(s, g.name);
    return per ? g.n ?? countForRate(g.rate, per) : g.rate;
  }
  function goalAt(s, name, value) {
    const per = energyPer(s, name);
    if (!per) return { name, rate: rate3(value) };
    const n = Math.max(1, Math.round(value));
    return { name, rate: n * per, n };
  }
  function syncEnergy(s) {
    for (const g of s.goals) {
      const per = energyPer(s, g.name);
      if (per) {
        g.n = g.n ?? countForRate(g.rate, per);
        g.rate = g.n * per;
      } else if (g.n != null) {
        g.rate = g.n;
        delete g.n;
      }
    }
  }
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
    const got = { data, GAME_ITEM_IDS: gameIds };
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

  /** 现在的设置（commit 改设置时换成新对象） */
  let state = structuredClone(BASE);

  // 科技选项全站同步：顶栏的传送带、四类设备、增产剂（等级和喷法）存在 localStorage 的 dsphc-tech，蓝图生成器（web/src/app.js）也读写这一份。
  // 哪个页面改了（这一页的哪一档、别的标签页、蓝图生成器、英文入口），每一档和别的页面马上跟着换，下次打开也照它。
  // 写法照生成器的单选：传送带 '1'~'3'，设备是游戏建筑 ID（字符串），增产剂 { level: 0~3, mode }；生成器才有的几项（供电、分拣器等）这边不管
  const TECH = 'dsphc-tech';
  const TECH_KIND = { 冶炼设备: 'smelter', 制作台: 'assembler', 化工设备: 'chemical', 研究站: 'lab' };
  const MACHINE_ID = { 电弧熔炉: 2302, 位面熔炉: 2315, 负熵熔炉: 2319, '制作台Mk.Ⅰ': 2303, '制作台Mk.Ⅱ': 2304, '制作台Mk.Ⅲ': 2305, 重组式制造台: 2318, 化工厂: 2309, 量子化工厂: 2317, 矩阵研究站: 2901, 自演化研究站: 2902 };
  const SPRAY_MODES = ['extra', 'speed', 'machines', 'power'];

  // 旧计算器放电固定不喷。存档在合并同名目标前还能认出有没有座数，短码只有功率。
  function keepDischarge(s) {
    if (s.recipe.能量枢纽 === 'g9315' && s.goals.some((g) => g.name === '能量枢纽' && g.n == null)) s.sprayOf.g9315 = 'none';
  }

  /** 存着的一份设置补齐成现在的样子（以后加了字段，旧设置照样能用） */
  function filled(s) {
    const base = structuredClone(BASE);
    const rare = s.rare && typeof s.rare === 'object' && !Array.isArray(s.rare) ? { ...s.rare } : {};
    const pick = Array.isArray(s.pick) ? s.pick.filter((n) => typeof n === 'string') : [];
    const spray = { ...base.spray, ...s.spray };
    if (spray.mode === 'auto') spray.mode = 'machines';
    if (spray.mode !== 'last' && !SPRAY_MODES.includes(spray.mode)) spray.mode = 'extra'; // 以前的「原料最少」（raw）删了，回全增产（Mk.Ⅲ 下两种一样）
    const out = { ...base, ...s, kind: { ...base.kind, ...s.kind }, spray, rare, pick };
    keepDischarge(out);
    delete out.built; // 旧存档里记的生成过的蓝图（以前的供给模式），不再用
    return out;
  }

  /** 一档的顶栏 → 全站那份的写法 */
  function techOf(s) {
    const t = { belt: String(s.belt + 1), spray: { level: s.spray.level, mode: s.spray.mode } };
    if (s.spray.mode === 'last') delete t.spray; // 只喷最后一道只跟方案走，不写到全站。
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
    if (s.spray.mode !== 'last' && sp && [0, 1, 2, 3].includes(sp.level)) s.spray = { level: sp.level, mode: SPRAY_MODES.includes(sp.mode) ? sp.mode : s.spray.mode };
    return JSON.stringify([s.belt, s.kind, s.spray, s.machineOf]) !== before;
  }

  // ---------- 计算 ----------

  /** 这个物品用哪个配方做；null 是原料或外部供应 */
  function sourceOf(name, s = state) {
    const pick = s.recipe[name];
    if (pick === 'raw' || pick === 'ext') return null;
    const list = PRODUCERS.get(name) || [];
    const chosen = list.find((x) => x.key === pick && !x.source);
    if (chosen) return chosen;
    // 左栏的珍奇矿（这一行没单独选配方时才管）：有的，珍奇自己能开采的直接开采、能用它做的物品换成那个配方；
    // 没有的，默认配方要用它的（如石墨烯默认用可燃冰）换成不用它的第一个配方
    const has = s.rare;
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
    let m = state.sprayOf[r.key] || wayMode(r);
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
        // 运输机和运输船在 Vanilla 里能增产，旧计算器只给加速。仅来件明确增产时让这行和回传的配方一起照做。
        const row = (r.gameId === 94 || r.gameId === 96) && state.sprayOf[r.key] === 'extra' ? { ...r, noExtra: false } : r;
        const mode = sp ? sprayOf(row) : null;
        u = { r: row, by: [], mode, v: mode === 'extra' ? 1 + sp.extra : 1, a: mode === 'speed' ? 1 + sp.speed : 1, x: 0 };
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
  /** 整条线换一种喷法。「只喷最后一道」时单独拿中间品出图，那几行记着不喷：换成别的就照新的来 */
  function setWay(s, mode) {
    if (s.spray.mode === 'last' && mode !== 'last') for (const g of s.goals) { const key = sourceOf(g.name, s)?.key; if (s.sprayOf[key] === 'none') delete s.sprayOf[key]; }
    s.spray = { ...s.spray, mode };
    return s;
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

  /** 设备的量词：熔炉、制造台论「台」，别的（化工厂、研究站、精炼厂、对撞机……）论「座」 */
  const unitOf = (kind) => (kind === '冶炼设备' || kind === '制作台' || kind === '弹射器' || kind === '发射井' || kind === '能量枢纽' ? '台' : kind === '太阳能板' ? '块' : '座');
  /** 这个目标是不是发射阵列（消耗页选的）：每分钟产量是每分钟弹射的太阳帆（发射的火箭、收的临界光子） */
  const isLaunch = (g) => !!LAUNCH_KEYS.get(g.name)?.has(state.recipe[g.name]);
  /** 数字：100 以上留一位小数，1 以上两位，再小三位，末尾的 0 去掉 */
  function num(v) {
    const a = Math.abs(v);
    const d = a >= 100 ? 1 : a >= 1 ? 2 : 3;
    return Number(v.toFixed(d)).toLocaleString('zh-CN', { maximumFractionDigits: d });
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

  /** 科技：一档一起换传送带和四类设备（同蓝图生成器 web/src/app.js 的 TUNES，计算器没有分拣器、物流站、电力；增产剂不动）。只在手机上出 */
  const TUNES = [
    { label: '低科技', note: '普通传送带、Mk.I 制造台', belt: 0, kind: { 冶炼设备: '电弧熔炉', 制作台: '制作台Mk.Ⅰ', 化工设备: '化工厂', 研究站: '矩阵研究站' } },
    { label: '中科技', note: '高速传送带、Mk.II 制造台', belt: 1, kind: { 冶炼设备: '电弧熔炉', 制作台: '制作台Mk.Ⅱ', 化工设备: '化工厂', 研究站: '矩阵研究站' } },
    { label: '高科技', note: '极速传送带、Mk.III 制造台', belt: 2, kind: { 冶炼设备: '位面熔炉', 制作台: '制作台Mk.Ⅲ', 化工设备: '量子化工厂', 研究站: '矩阵研究站' } },
    { label: '高科技（黑雾）', note: '负熵熔炉、重组式制造台', belt: 2, kind: { 冶炼设备: '负熵熔炉', 制作台: '重组式制造台', 化工设备: '量子化工厂', 研究站: '自演化研究站' } },
  ];
  const TUNE_ICON = '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M2 4.5h6.5M12.5 4.5H14M2 11.5h2.5M8.5 11.5H14"/><circle cx="10.5" cy="4.5" r="2"/><circle cx="6.5" cy="11.5" r="2"/></svg>';
  const tuneNow = () => TUNES.findIndex((t) => t.belt === state.belt && Object.entries(t.kind).every(([k, n]) => state.kind[k] === n));
  /** 传送带和四类设备还是站点默认那套（极速带加 Mk.I 设备，四档都不是）：科技格写「默认」，不写「自定义」（12/25 用户交给主会话定：默认不改，名字改） */
  const isDefaultTech = () => state.belt === BASE.belt && Object.entries(BASE.kind).every(([k, n]) => state.kind[k] === n);
  /** 换成一档科技：和在顶栏一个个选一样（同型号的单独设置不用再记） */
  function applyTune(t) {
    state.belt = t.belt;
    for (const [kind, name] of Object.entries(t.kind)) {
      if (!MACHINES[kind]?.some(([m]) => m === name)) continue;
      state.kind[kind] = name;
      for (const k of Object.keys(state.machineOf)) if (state.machineOf[k] === name && BY_KEY.get(k)?.kind === kind) delete state.machineOf[k];
    }
  }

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

  function pickedGoals(res, { rows, tops, inside }) {
    const goalRows = rows.filter((row) => row.goal);
    if (!tops.size || (goalRows.length && goalRows.every((row) => tops.has(row.u)))) return res.goals;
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
    return goals;
  }

  function picked(res, fn) {
    const goals = pickedGoals(res, pickOf(res));
    if (goals === res.goals) return fn(res);
    if (!goals.length) return null; // 选的这几样，别的配方顺带产出的就够用了
    const keep = state;
    try {
      state = { ...keep, goals };
      // 「只喷最后一道」照整条线认哪几道喷：单独选中间品出图，不能把它当成最后一道，台数和用料要和清单一样
      if (keep.spray.mode === 'last') state.sprayOf = { ...Object.fromEntries([...res.runs.values()].map((u) => [u.r.key, u.mode ?? 'none'])), ...keep.sprayOf };
      return fn(solve());
    } finally {
      state = keep;
    }
  }

  const MAKERS = {
    制作台: { type: 4, factories: [2303, 2304, 2305, 2318] },
    冶炼设备: { type: 1, factories: [2302, 2315, 2319] },
    化工设备: { type: 2, factories: [2309, 2317] },
    原油精炼机: { type: 3, factories: [2308] },
    粒子对撞机: { type: 5, factories: [2310] },
    研究站: { type: 15, factories: [2901, 2902] },
  };
  const BP_KIND = { 制作台: 'assembler', 冶炼设备: 'smelter', 化工设备: 'chemical', 研究站: 'lab' };

  // sprayOf 也会列出自动挑的喷法，只有玩家单独改过的行才需要提醒。
  const manualSpray = (res) => state.spray.level && [...res.runs.values()].some(({ r, mode }) => state.sprayOf[r.key] && (mode ?? 'none') !== wayMode(r));

  function blueprintTargets(goals) {
    const targets = [];
    for (const g of mergeGoals(goals)) if (GAME_IDS[g.name]) {
      const count = energyPer(state, g.name) ? { n: amount(state, g) } : {};
      targets.push({ id: GAME_IDS[g.name], rate: rate3(g.rate), ...count });
    }
    return targets;
  }

  /** 一塔一物的按钮和跳转都按 0.01 带向上取整。 */
  function towerAmount(targets, pile) {
    if (targets.length !== 1 || targets[0].n) return null;
    const id = targets[0].id, name = Object.keys(state.recipe).find((k) => GAME_IDS[k] === id);
    if (name && consumeMode({ targets, recipes: { [id]: sourceOf(name)?.gameId } })) return null;
    const per = BELTS[state.belt][1] * pile;
    // 极小的正产量在写目标时可能舍入成 0，生成器会丢掉这样的目标。
    const belts = Math.max(1, Math.ceil(targets[0].rate / per * 100 - 1e-9)) / 100;
    return { belts, rate: Number((belts * per).toFixed(3)) };
  }

  function blueprintPlan(res) {
    const ids = GAME_IDS;
    const plan = { from: '量产量化计算器', targets: blueprintTargets(res.goals), ext: [], recipes: {} };
    const grid = handoffGrid(res.goals[0]?.grid, plan.targets);
    if (grid && isLaunch(res.goals[0])) plan.grid = grid;
    if (state.gear) plan.shared = 1; // 设备是分享带来的：生成器再送回来时也带着
    // 计算器按矿开关，生成器按用这种矿的产物开关。
    plan.rare = true;
    plan.rareOff = [...RARE_ALT].filter(([, alts]) => alts.some(([ore]) => state.rare[ore] === false)).map(([name]) => ids[name]);
    if (state.rare.有机晶体 === false) plan.rareOff.push(ids.有机晶体);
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
    // 增产剂（同旧版）：等级全线一个；每行实际的喷法逐道带过去（sprayOf：游戏配方 ID → 'extra' / 'speed' / 'none'），蓝图生成器照着喷。
    // 普通产线即使逐行都关了也保留等级，单独的阵列照阵列那一行。
    const level = state.spray.level, runs = [...res.runs.values()];
    if (level && runs.length && (runs.some((u) => u.mode) || !res.goals.some(isLaunch))) {
      plan.spray = state.spray.mode === 'speed' ? `${level}|speed` : String(level);
      plan.sprayMode = state.spray.mode;
      if (manualSpray(res)) plan.manualSpray = true;
      plan.sprayOf = Object.fromEntries(runs.filter((u) => u.r.gameId).map((u) => [u.r.gameId, u.mode ?? 'none']));
    } else plan.spray = '0';
    // 研究站叠层、物流站出货叠几层：新页面不再单独设，照生成器的默认带过去（运输站集装物流 3 级，叠 4 层）
    plan.labstack = 15;
    plan.pile = '4';
    return plan;
  }

  function sharePlanOf(res) {
    if (!res?.goals?.length) return null;
    const plan = blueprintPlan(res);
    if (!plan.targets.length) return null;
    delete plan.defs;
    delete plan.rare;
    delete plan.rareOff;
    delete plan.manualSpray;
    delete plan.sprayOf; // 分享短码不带逐行的喷法（同旧版）
    // 逐行关了喷涂时也按收件人读到的全局设置编码，保证分享前后座数一样。
    for (const t of plan.targets) if (t.n) {
      const recipe = plan.recipes[t.id];
      if (recipe === 9315) {
        plan.cellSpray = state.sprayOf.g9315 !== 'none';
        continue;
      }
      t.rate = t.n * ratePerBuilding(recipe, LAUNCH_BY_KEY.get(`g${recipe}`).noSpray ? 0 : state.spray.level);
    }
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

  /**
   * 分享链接和生成器带回来的配方、外供和科技，只收认得出的。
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

  /**
   * 「蓝图生成器带回来的目标」「分享链接」：换成一份新设置（同旧版 bringBack，只是不弹提示、不改页面，交回给页面）。
   * 返回 { state: 新设置, share }；目标计算器里一样都没有返回 { none: true }；和现在的目标一模一样（生成器带回来的）返回 null
   */
  function bringBack(targets, p = {}, site = {}) {
    const share = p.from === 'share';
    const names = new Map(Object.entries(GAME_IDS).map(([name, id]) => [Number(id), name]));
    const rows = [];
    const recipe = {};
    for (const t of targets) {
      const name = names.get(Number(t?.id));
      const rate = rate3(Number(t?.rate));
      if (!name || !(rate > 0) || !(PRODUCERS.has(name) || ICON_AT.has(name))) continue;
      // 阵列的座数不能当成制造同名建筑的产量。旧链接把配方写在目标里，短码写在配方表里。
      const rid = Number(t.recipe ?? p.recipes?.[t.id]);
      if (launchMode({ recipes: { [t.id]: rid } }, t) && !LAUNCH_KEYS.get(name)?.has(`g${rid}`)) return { unsupportedArray: name };
      const key = `g${Number(t.recipe)}`;
      const same = rows.find((g) => g.name === name);
      if (same && (same.n || t.n || LAUNCH_KEYS.get(name)?.has(recipe[name] ?? key))) continue;
      rows.push({ name, rate, ...(Number.isSafeInteger(t.n) && t.n > 0 ? { n: t.n } : {}) });
      if (!same && (PRODUCERS.get(name) || []).some((r) => r.key === key)) recipe[name] = key;
    }
    const goals = mergeRates(rows, 'name');
    if (!goals.length) return { none: true, share };
    const extra = planExtras(p, { name: (id) => names.get(id), recipe: (name, key) => (PRODUCERS.get(name) || []).some((r) => r.key === key && !r.source), mined: isRawByNature });
    // 别人分享的方案（在生成器里打开、直接带过来）：自己旧清单里的勾选、单独换过的型号都不沿用。同一份来回跳的不算，按产量没变认
    const back = Array.isArray(p.back) && !!state.gear; // 这份分享方案去了趟生成器又回来：back 是在那边动过的几项设备
    if (back) for (const k of ['belt', ...Object.values(TECH_KIND)]) if (!p.back.includes(k)) delete extra.tech[k]; // 生成器每类设备只选一种，没动过的照这边原来的，单独换过型号的行才留得住
    const foreign = share || (!!p.shared && !back && !(state.gear && goals.every((g) => state.goals.some((x) => x.name === g.name && x.rate === g.rate))));
    const same = !foreign && goals.length === state.goals.length && goals.every((g) => state.goals.some((x) => x.name === g.name));
    const s = structuredClone(same ? state : BASE);
    s.goals = goals;
    s.recipe = recipe;
    s.kind = { ...state.kind };
    s.machineOf = foreign ? {} : { ...state.machineOf };
    s.spray = { ...state.spray };
    s.belt = state.belt;
    if (!share && typeof p.rare === 'boolean') {
      const off = new Set(Array.isArray(p.rareOff) ? p.rareOff.map(Number) : []);
      s.rare = Object.fromEntries(RARE.map((ore) => [ore, p.rare && !off.has(GAME_IDS[ore])]));
      for (const [name, alts] of RARE_ALT) if (off.has(GAME_IDS[name])) for (const [ore] of alts) s.rare[ore] = false;
    }
    // 同量旧链接没写的中间配方、外供仍可沿用。写了空列表就是全部撤回。
    if (same && goals.every((g) => state.goals.some((x) => x.name === g.name && x.rate === g.rate))) {
      for (const [name, v] of Object.entries(state.recipe)) {
        if (extra.recipe[name] || goals.some((g) => g.name === name)) continue;
        if (v === 'ext' || v === 'raw' ? !Array.isArray(p.ext) : !p.recipes) recipe[name] = v;
      }
    }
    for (const [name, v] of Object.entries(extra.recipe)) {
      const raw = v === 'ext' || v === 'raw';
      if (recipe[name] || (goals.some((g) => g.name === name) && raw)) continue;
      const now = sourceOf(name, s);
      if (raw ? now !== null : now?.key !== v) recipe[name] = v;
    }
    // 旧链接可能没写喷法，不能沿用上一份方案的「最后一道」。
    if (s.spray.mode === 'last') {
      s.spray = { ...BASE.spray };
      putTech(s, { spray: site.spray });
    }
    // 上一份方案的设备是分享带来的：这份没带设备就换回自己的
    if (state.gear && !back) putTech(s, { ...site, spray: null });
    delete s.gear;
    if (p.shared) s.gear = 1;
    if (Object.keys(extra.tech).length) putTech(s, extra.tech);
    if (extra.tech.spray?.level && p.sprayMode === 'last') s.spray.mode = 'last';
    if (!share && p.sprayOf && typeof p.sprayOf === 'object' && !Array.isArray(p.sprayOf)) {
      s.sprayOf = {};
      for (const [id, mode] of Object.entries(cleanSprayOf(p.sprayOf) ?? {})) {
        const r = BY_KEY.get(`g${id}`);
        if (r && (PICKING.has(s.spray.mode) || mode !== wayMode(r, s))) s.sprayOf[r.key] = mode;
      }
    }
    if (share && !p.cellSpray) keepDischarge(s);
    syncEnergy(s);
    const grid = handoffGrid(p.grid, goals);
    if (grid && LAUNCH_BY_KEY.has(recipe[goals[0].name])) goals[0].grid = grid;
    if (!share && JSON.stringify(s) === JSON.stringify(state)) return null;
    return { state: s, share };
  }

  /** 顶栏的喷法给这一行的档：'extra' | 'speed' | 'none'（同 sprayOf，只是不看这一行单独选的；旧版 wayMode） */
  function wayMode(r, s = state) {
    let m = PICKING.has(s.spray.mode) ? autoMode.get(r.key) || 'extra' : s.spray.mode;
    if (m === 'last') m = s.goals.some((g) => sourceOf(g.name, s)?.key === r.key) ? 'extra' : 'none';
    if (m === 'extra' && r.noExtra) m = 'speed';
    if (m === 'speed' && r.onlyExtra) m = 'extra';
    return m;
  }

  /** 照现在的设置挑喷法、算整条线（同旧版 update 里那两步） */
  function compute() {
    pickAuto();
    const res = solve();
    // 发射井和弹射器按速率填，生成器照行列的满速反过来改速率：要的量正好是这几排几列的满速才留着行列。
    // 台数用没取整的比：喷了增产剂只要半台的，取整还是 1 台，带着 1×1 回去速率就翻倍。
    for (const g of res.goals) if (g.grid && ['g9311', 'g9312'].includes(state.recipe[g.name])) {
      const need = (res.rows ?? []).reduce((n, row) => n + (row.u?.machine?.[0] === g.name ? row.u.count : 0), 0);
      if (Math.abs(g.grid.rows * g.grid.cols - need) > 1e-3) delete g.grid;
    }
    return res;
  }
  /** 改设置：在副本上改，改完算不出来（两个配方互相当原料、越算越大）就撤回、返回 false（同旧版 commit） */
  function commit(change) {
    const keep = state;
    const keepMode = autoMode;
    state = JSON.parse(JSON.stringify(keep));
    change(state);
    syncEnergy(state);
    if (compute().bad) {
      state = keep;
      autoMode = keepMode;
      return false;
    }
    return true;
  }

  loadData();
  return {
    MACHINES, KIND_ORDER, PICKABLE, KIND_LABEL, POWER, SHOWN, UNSHOWN, ICON_NAME, SOURCE, SPRAY, BELTS, RARE, QUICK, EPS,
    LAUNCHES, LAUNCH_OF, LAUNCH_KEYS, LAUNCH_BY_KEY, TILE_LAUNCH, CONSUME, PRODUCERS, BY_KEY, RARE_ALT, ICON_AT, ICONS,
    BASE, TECH, TECH_KIND, MACHINE_ID, SPRAY_MODES, TUNES, WAYS, PICKING, MAKERS, BP_KIND,
    get state() { return state; },
    set state(s) { state = s; },
    get gameIds() { return GAME_IDS; },
    get recipes() { return RECIPES; },
    filled, techOf, putTech, sourceOf, isRawByNature, machineOf, sprayOf, solve, picksFor, pickAuto, totalsOf, setWay, trial,
    unitOf, isLaunch, energyPer, amount, goalAt, syncEnergy, num, rareInUse, rareList, rareUsers, setRare, tuneNow, isDefaultTech, applyTune, pickOf, picked,
    pickedGoals, blueprintTargets, towerAmount, blueprintPlan, sharePlanOf, manualSpray, planExtras, bringBack, compute, commit, wayMode,
  };

}
