// 网页后台（web/src/worker.js）的一段：一塔一物（左栏「排法」选一塔一物，src/tower/onetower.js）。一座物流站只供目标这一道配方，原料全从站里来，产量按「带」。
// 物流方式选「传送带」（station ''）：同一张图切掉站，带子留口自己接。
import { checkBlueprint } from '../../../src/emit/check.js';
import { MOST_ROWS } from '../../../src/emit/tall.js';
import { ITEMS, factory, freeZone, recipe as recipeOf, recipesProducing } from '../../../src/gamedata.js';
import { arrayZone } from '../../../src/launch/latitude.js';
import { placed, placedCells } from '../../../src/metrics/blueprint.js';
import { COATER_IDLE_W, COATER_W, IDLE_W, PILER_IDLE_W, PILER_W, SORTER_IDLE_W, SORTER_W, SPRAY_POWER, STATION_CHARGE_W, STATION_CHARGE_W_PLS, STATION_IDLE_W } from '../../../src/metrics/energy.js';
import { recipeSprays, sprayOf } from '../line-tech.js';
import { goalsOf } from './goals.js';
import { fullStations, oneTower } from './lazy.js';
import { warpersOn, zoneFor, zoneInfo, zoneOf } from './params.js';
import { energyTexts, stationCfg, withBeacon, withMonitors, withPrefs } from './station.js';

export const TOWER_ONLY = '一塔一物一张图只做一种东西：目标只能留一个。别的目标另外生成。';
/** 一塔一物那道配方的喷法：计算器带来的逐道喷法里有它就照它（'none' 不喷），没有照顶上的增产剂 */
function towerSpray(p, rid, target) {
  const sp = sprayOf(p);
  const of = recipeSprays(p);
  if (!of) return sp;
  // 没指定配方时 oneTower 用的那道（onetower.js 的 pickRecipe）
  const id = rid ?? recipesProducing(Number(target)).filter((x) => x.id < 10000)[0]?.id;
  const want = of[id];
  return want === 'none' ? { level: 0, mode: sp.mode } : want ? { level: sp.level, mode: want } : sp;
}
/** 页面参数 → oneTower 的选项：工厂、带、分拣器、集装科技、喷涂、站、供电、翘曲器格照左栏和顶上；目标的配方照页面选的（含珍奇默认） */
export function towerOptions(p, recipes, target) {
  const rid = Number(recipes?.[target]);
  const sp = towerSpray(p, rid > 0 ? rid : null, target);
  const zone = zoneOf(p);
  return {
    assembler: Number(p.assembler),
    smelter: Number(p.smelter),
    chemical: Number(p.chemical || 2309),
    lab: Number(p.lab) || 2901,
    labstack: Number(p.labstack) || 15, // 顶上「研究站」二级菜单的「垂直建造」层数：研究站每个位置叠这么高
    // 单份照旧排，几份拼成一张时才试高纬度的 50 行，免得满载一座能出的量跟着变。
    zone,
    stackZone: zone === 'high' ? arrayZone(zone) : null,
    zoneCap: MOST_ROWS,
    belt: Number(p.belt) || 3,
    sorter: Number(p.sorter) || 2014,
    pile: Number(p.pile) || 1,
    pilertech: Number(p.pilertech) || 0,
    ...(p.piler === '0' ? { piler: false } : {}), // 勾了「禁用自动集装机」：收产物的带不叠
    ...(p.fold === '0' ? { fold: false } : {}), // 勾了「禁用叠带」：分拣器不从高半层的带上取放
    spray: sp.level,
    sprayMode: sp.mode,
    station: ['pls', ''].includes(p.station) ? p.station : 'ils', // '' 传送带：切掉站，留口
    power: p.power === 'tesla' || p.power === 'substation' ? p.power : '',
    warper: warpersOn(p),
    recipe: rid > 0 ? rid : null,
    full: p.full === '1', // 左栏「满载模式」：不看几带，每座站排到最多几带，目标框里填几座
  };
}
// 满载模式找一座站最多几带要试好几次（大图几秒）：目标框下面的产量、预估、生成用同一份一座的（只留最近几份，排不下的原因也留）；
// 几座是把这一份叠起来（fullStations），改座数不用重找
const towerCache = new Map();
function fullOne(target, opts) {
  const key = JSON.stringify([target, opts]);
  if (!towerCache.has(key)) {
    if (towerCache.size >= 4) towerCache.delete(towerCache.keys().next().value);
    let got;
    try {
      got = { r: oneTower(target, 1, opts) };
    } catch (e) {
      if (e.partsFailed) throw e; // 代码没下下来：不记，下次再试
      got = { e };
    }
    towerCache.set(key, got);
  }
  const got = towerCache.get(key);
  if (got.e) throw got.e;
  return got.r;
}
/**
 * 一塔一物排一张。赤道那档的间距是照 23.4°（131 行）的格宽留的，排出来更高的先过一遍检查，两头会撞的封在 131 行重排
 * （先不一律封 131：奇异物质 139 行贴得下，封了就从 324×139 变成 650×69，太长）。查过的记最近一次，预估完接着生成不用再查
 */
const EQUATOR_ROWS = arrayZone('equator').rows;
let tallLast = null;
export function towerOf(target, rate, opts) {
  const r = towerMake(target, rate, opts);
  if (opts.zone !== 'equator' || r.height <= EQUATOR_ROWS) return r;
  const body = r.str.split('"')[1]; // 只比引号里那段：前面的头里有生成时刻，每次都不一样
  if (tallLast?.body !== body) tallLast = { body, ok: checkBlueprint(r.str, { zone: freeZone('equator') }).ok };
  return tallLast.ok ? r : towerMake(target, rate, { ...opts, zoneCap: EQUATOR_ROWS });
}
/** rate 是要几带；满载模式是几座（叠好的留最近一份：预估完接着生成同一份不再叠，几座、大图叠一次要一两秒） */
let stackedLast = null;
function towerMake(target, rate, opts) {
  if (!opts.full) return oneTower(target, rate, opts);
  const one = fullOne(target, opts);
  if (stackedLast?.one !== one || stackedLast.n !== rate) stackedLast = { one, n: rate, r: fullStations(target, one, rate, opts) };
  return stackedLast.r;
}
/** 满载模式几座要是正整数 */
export const stationsOk = (n) => Number.isInteger(n) && n >= 1;
/**
 * 满载模式一座站每分钟出多少（页面目标框下面「= X/分」，乘上座数）：目标照参数里的第一个，别的设置同生成；
 * 排不下回 error（短的一句，写在那个目标下面，开头的物品名去掉）
 */
export function fullRate(p) {
  const target = Number(p.targets[0].target);
  const { frac } = goalsOf(p, [{ target, rate: 1 }]);
  try {
    const r = fullOne(target, towerOptions({ ...p, full: '1' }, frac.recipes, target));
    return { rate: r.outRate, belts: r.belts };
  } catch (e) {
    const name = ITEMS.get(target)?.name;
    const why = String(e.message).replace(/^一塔一物：/, '');
    return { error: name && why.startsWith(`${name} `) ? why.slice(name.length + 1) : why };
  }
}
export function towerRun(targets, frac, p) {
  const t0 = performance.now();
  if (targets.length > 1) return { error: TOWER_ONLY };
  const target = targets[0].target;
  if (p.full !== '1' && !(targets[0].rate > 0)) return { error: '要几带需要是正数。' };
  if (p.full === '1' && !stationsOk(targets[0].rate)) return { error: '要几座需要是正整数。' };
  let r;
  try {
    r = towerOf(target, targets[0].rate, towerOptions(p, frac.recipes, target));
  } catch (e) {
    return { error: String(e.message).replace(/^一塔一物：/, '') };
  }
  const str = withPrefs(r.str, p.stationPrefs);
  const cfg = stationCfg(str);
  // 有的配方把副产物排在前面（精炼油和氢），监测和标题都跟着玩家选的产物。
  const main = r.outputs.find((x) => x.id === target) ?? r.outputs[0];
  const by = r.outputs.filter((x) => x !== main);
  const { blueprint, energy, monitors } = withBeacon(str, { targets: [main], byproducts: by, inputs: r.inputs, rows: [{ id: main.id, rate: main.rate, factory: r.factory, count: r.machines, spray: r.spray?.mode ?? null, recipeId: r.recipe }], spray: r.spray ? { id: [0, 1141, 1142, 1143][r.spray.level], rate: r.proPerMin } : null, energy: towerEnergy(r, cfg) }, p, { towerUnits: r.units, mouths: r.mouths });
  const zone = zoneOf(p);
  const check = checkBlueprint(blueprint, { zone: zoneFor(p) ?? undefined });
  const B = r.bp.buildings;
  const belts = B.filter((b) => b.itemId >= 2001 && b.itemId <= 2003);
  const area = r.width * r.height;
  const g = factory(r.factory);
  const cells = placedCells(placed(B)); // 机器、带、分拣器、站、供电都数上；下面 space 那个数只算机器
  const sts = B.filter((b) => b.itemId === 2104 || b.itemId === 2103).slice(0, r.span ? 2 : 1); // 几份叠成一张时每份一样，只列第一份的
  const role = (n) => (n === 1 ? 'supply' : 'demand');
  const name = ITEMS.get(main.id)?.name ?? String(main.id);
  const belts1 = +r.belts.toFixed(3);
  return {
    target: name,
    rate: main.rate,
    title: `${name} ${belts1} 带（${+r.outRate.toFixed(1)}/分）${r.stack > 1 ? (r.full && !r.span && !r.noStation ? `，满载 ${r.stack} 座叠成一张` : `，${r.stack} 份叠成一张`) : ''}${r.sheets > 1 ? ` × ${r.sheets} 张` : ''} · 一塔一物`,
    ms: Math.round(performance.now() - t0),
    threads: 1,
    cells,
    metrics: {
      width: r.width,
      height: r.height,
      area,
      belts: belts.length,
      sorters: r.sorterCount,
      factories: r.machines,
      airBelts: belts.filter((b) => b.localOffset[0].z > 0.25).length,
      lifted: 0,
      steep: 0,
      maxLevel: r.spray ? 1 : 0,
      roads: null,
      fill: 1,
      space: { space: (r.units * g.collider[0] * g.collider[1]) / area, factory: (r.units * g.collider[0] * g.collider[1]) / area, rows: 1 },
      longestBelt: 0,
      sorterLengths: {},
      power: r.powerType ? { name: r.powerType === 'substation' ? '卫星配电站' : '电力感应塔', count: r.power, ext: '' } : null,
    },
    groups: [{ letter: 'A', item: name, factory: r.factoryName, count: r.machines }],
    byproducts: by.map((x) => ({ item: ITEMS.get(x.id)?.name, rate: x.rate })),
    recipes: [{ item: name, recipe: recipeOf(r.recipe)?.name ?? '' }],
    model: withMonitors(r.model, monitors),
    ports: [],
    stations: sts.map((st) => ({
      x: Math.round(st.localOffset[0].x),
      y: Math.round(st.localOffset[0].y),
      items: st.parameters.storage.filter((s) => s.itemId).map((s) => ({ name: ITEMS.get(s.itemId)?.name ?? String(s.itemId), role: role(s.localRole) })),
      ports: st.parameters.slots.map((sl, slot) => ({ slot, sl })).filter(({ sl }) => sl.dir).map(({ slot, sl }) => ({ slot, dir: sl.dir === 1 ? 'out' : 'in', item: ITEMS.get(st.parameters.storage[sl.storageIdx - 1]?.itemId)?.name ?? '' })),
    })),
    penalties: [],
    feasible: true,
    validate: { ok: true, errors: [] },
    // 喷涂机那条增产剂带从外面接，检查认不出带上是增产剂；站南北两侧的口用户原图也用了。这两条提醒不上页面
    check: { ok: check.ok, errors: check.errors.slice(0, 12), warnings: check.warnings },
    blueprint,
    stationCfg: cfg,
    array: { notes: r.notes, legend: towerLegend(r), plan: { copies: r.copies, stack: r.stack, engine: 'tower', ...(r.full && r.sheets > 1 ? { sheets: r.sheets, per: r.noStation ? 0 : r.span ? 2 : 1 } : {}) }, fracs: r.machines },
    energy,
    // 按哪片纬度排的（同直接生成：页面检查栏写一句，别转 90°）
    zone: zoneInfo(zone),
    ...(zone === 'high' && r.height > arrayZone(zone).rows ? { tall: { rows: r.height } } : null),
  };
}
/** 图例（说明最后一条） */
function towerLegend(r) {
  const bare = r.noStation;
  const onward = bare ? '' : '进站';
  return [
    `图中 A 是${r.factoryName}，一排一组；彩色线是原料带（${bare ? '从左边接进来' : '从物流站出来'}，到最后一台断头），产物带从东头往西${bare ? '，到左边接出去' : '回站'}`,
    r.face
      ? `两排面对面（${r.factory === 2310 ? '对撞机转了 90°，口在长的那头' : '下排转了 180°'}），中间通道里的带两排共用：原料往东，产物往西${bare ? '' : '回站'}；三条带时上排错开一列`
      : r.kind === 'pair' ? '两排一组时中间夹着两排共用的原料带，外侧的带在东头绕一圈供两排'
        : r.kind === 'comb' ? (bare ? '排和排之间的原料带上下两排共用，一条从左边接、下一条从右边接' : '排和排之间的原料带上下两排共用，一条接左边的站、下一条接右边的站') : '',
    r.stubs ? `产物从东边的侧口放到两台之间那列的竖带上，竖带并进背后那条带，那条带在东头绕一圈${bare ? '往西出去' : '回站'}` : '',
    r.pilers && r.restack ? `收产物的带上的短箭头是反着放的集装分拣器，从下游抓、退一格放回去，货就叠起来：一条带分两段收，东段叠一次后走第 1 层飞过西段，到工厂西头并起来再叠；双排上下两条再过桥并成一条${onward}`
      : r.pilers ? `收产物的带上的小方框是自动集装机：一条带分两段收，东段叠一次后走第 1 层飞过西段，到工厂西头并起来再叠；双排上下两条再过桥并成一条${onward}` : '',
    r.folded ? '有些带两条叠在一格里走，一条在地面，一条高半层（在 L1.5 查看）' : '',
    r.coaters ? `${bare ? '口进来' : '站口出来'}那一竖列菱形是喷涂机，增产剂带在第 1 层从上到下（在 L2 查看）` : '',
    r.powerType === 'substation' ? '黄框是卫星配电站' : r.powerType === 'tesla' ? '黄圈是电力感应塔' : '',
  ].filter(Boolean).join('；') + '。';
}
/** 一塔一物的用电（字段同 powerDemand）：工厂、分拣器算工作，喷了增产剂工厂多耗的电和喷涂机算喷涂另加，物流站待机两边都算 */
export function towerEnergy(r, cfg) {
  const n = r.machines;
  const w = ITEMS.get(r.factory)?.power ?? 0;
  const stations = r.noStation ? 0 : (r.stack ?? 1) * (r.span ? 2 : 1); // 几份叠成一张时每份一座站（一座放不下那么多种物品的两座）；不接站的没有
  const stationIdle = STATION_IDLE_W * stations;
  const sorters = r.sorterCount * SORTER_W[r.sorter];
  const pilers = (r.pilers ?? 0) * PILER_W; // 合产物的自动集装机；换成反着放的集装分拣器时耗电一样
  const work = n * w + sorters + pilers + stationIdle;
  const sprayExtra = (r.spray ? n * w * SPRAY_POWER[r.spray.level] : 0) + r.coaters * COATER_W;
  return energyTexts({
    total: work + sprayExtra,
    factories: n * w,
    sorters,
    addons: r.coaters * COATER_W + pilers,
    stationIdle,
    stations,
    stationCharge: !stations ? 0 : r.station === 'pls' ? STATION_CHARGE_W_PLS : STATION_CHARGE_W,
    byFactory: [{ name: r.factoryName, count: n, watts: n * w }],
    idle: n * (IDLE_W[r.factory] ?? 0) + r.sorterCount * SORTER_IDLE_W[r.sorter] + r.coaters * COATER_IDLE_W + (r.pilers ?? 0) * PILER_IDLE_W + stationIdle,
    work,
    sprayExtra,
  }, cfg);
}
