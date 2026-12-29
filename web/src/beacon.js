// 蓝图里那座全息信标（src/codec/beacon.js）上写的字和标识：名称是目标和产量，标识是目标产物的图标；
// 说明一项一行、短（用户 2026/12/05）：配方只写最终产物那条，物品、建筑有图标就不写名字，要提醒的（副产物要接走、怎么贴）才写字。
// 物品前面的 \标记; 在游戏里显示成图标（src/codec/iconTags.js）。外语模式写那种语言：字和物品名是页面那种语言的语言包带来的（web/src/i18n/<语言>/index.js 的 beacon）
import { smallRate, sprayText } from './extra-note.js';
import { KIND, factoryFoot } from './beltless.js';
import { BIG_SHEET } from './big-sheet.js';
import { ICON_TAG } from '../../src/codec/iconTags.js';
import { monitorPeriod } from '../../src/codec/monitor.js';
import { ITEMS, RECIPES, SPRAY_LEVELS, recipesProducing } from '../../src/gamedata.js';
import { PLOTS } from '../../src/planet/plots.js';
import { makeConverter, convertDeep } from './i18n/convert.js';

const POWER_ICON = '\\s503;'; // 信号 503：闪电
// 中文的字；外语的在各语言的语言包里（web/src/i18n/<语言>/beacon.js），{0} 换成数
const WORDS = {
  perMin: '/分',
  recipe: '配方:',
  inputs: '原料/分:',
  byproduct: '副产物/分（要接走）:',
  spray: '增产剂/分:',
  extra: '增产',
  speed: '加速',
  parts: '建筑:',
  size: '尺寸:',
  power: '用电:',
  idle: '待机 {0}',
  charge: '物流站充电另算，最多 {0}',
  usage: '用法:',
  beltless: ['贴下去，等全部建好', '拆掉所有传送带，原地再贴一次，分拣器才全连上', '手动接上物流站和传送带之间的空隙'],
  by: 'Power by戴森球计划蓝图生成器',
  launch: { 2311: '弹射器阵列', 2312: '发射井阵列', 2208: '射线接收站阵列', 2205: '太阳能环', 2209: '能量枢纽阵列', 2204: '火力发电厂阵列', 2211: '微型聚变发电站阵列', 2210: '人造恒星阵列', 2203: '风电阵列', 3001: '炮阵', 3003: '炮阵', 3004: '炮阵', 3005: '炮阵' },
  align: '对着这里贴', // 全球分几次贴时照着对齐的那座（src/planet/join.js 的 markSpot）
  plots: Object.fromEntries(PLOTS.map((p) => [p.key, p.name])),
  site: 'https://www.dspbp.com',
};
// 建筑按这个顺序列：工厂、物流站、仓和集装机这些、分拣器、传送带、供电
const RANK = (id) => (id >= 2001 && id <= 2003 ? 4 : id >= 2011 && id <= 2014 ? 3 : id === 2201 || id === 2202 || id === 2212 ? 5 : id === 2103 || id === 2104 ? 1 : (id >= 2300 && id < 2400) || id === 2901 || id === 2902 ? 0 : 2);
const icon = (id) => (ICON_TAG[id] ? `\\${ICON_TAG[id]};` : '');
const num = (x) => smallRate(x, (v) => String(Math.round(v * 10) / 10));
const pad = (n) => String(n).padStart(2, '0');

/** 这一行配方：rows 里给了 recipeId 用它，没给的找唯一一条在这种工厂里产它的 */
function recipeOf(row) {
  if (row.recipeId) return RECIPES.get(row.recipeId) ?? null;
  const list = recipesProducing(row.id).filter((r) => r.factories.includes(row.factory));
  return list.length === 1 ? list[0] : null;
}

/** 只看目标产物最后一道配方，用这道实际生效的喷涂模式。多路进站用相同周期、各自的产量。 */
export function monitorGoal(line, target) {
  if (!target || target.any) return target;
  const rows = (line.rows ?? []).filter((r) => r.id === target.id);
  const row = rows[0];
  if (row?.factory === 2314) return { ...target, random: true }; // 分馏按概率出，仍统计一分钟
  if (rows.length !== 1) return target;
  const recipe = recipeOf(row);
  if (!recipe?.factories.includes(row.factory) || !recipe.outputs.some((x) => x.id === target.id)) return target;
  const spray = SPRAY_LEVELS.find((s) => s && s.item === line.spray?.id);
  return { ...target, periodTicksCount: monitorPeriod(recipe.time, ITEMS.get(row.factory)?.speed, row.spray, spray) };
}

const converters = new WeakMap();
const convertOf = (pack) => converters.get(pack) ?? converters.set(pack, makeConverter(pack.convert)).get(pack);

/** 点站改充能功率时，按出图时的语言找回这一行。 */
export function beaconCharge(text, pack) {
  const pattern = pack?.convert ? convertOf(pack)(WORDS.charge) : (pack?.charge ?? WORDS.charge);
  return pattern.replace('{0}', text);
}

/**
 * 全球对齐用的那座信标：名称「对着这里贴」，说明一块地方一行、做什么做多少（用户 12/28 问「全息信标没有写东西」）。
 * goals：[{ key 哪一块, list: [{ id, rate } 产线一样 | { by, count } 阵列哪种、几台] }]
 */
export function alignWords(goals = [], pack = null) {
  const cv = pack?.convert ? convertOf(pack) : null, w = cv ? convertDeep(WORDS, cv) : (pack ?? WORDS);
  const name = (id) => { const zh = ITEMS.get(id)?.name ?? String(id); return cv ? cv(zh) : (pack?.names?.[zh] ?? zh); };
  const one = (x) => (x.by ? `${icon(x.by)}${w.launch[x.by] || name(x.by)} ×${x.count}` : `${icon(x.id)}${name(x.id)} ${num(x.rate)}${w.perMin}`);
  return { name: w.align, comment: goals.filter((g) => g.list.length).map((g) => `${w.plots[g.key]}: ${g.list.map(one).join(' + ')}`).join('\n') };
}

/**
 * line：
 *   targets [{ id, rate }]；byproducts、inputs [{ id, rate }]；rows [{ id, rate, factory, count, spray: 'extra' | 'speed' | null, recipeId? }] 每组配方；
 *   spray { id, rate } | null；energy（worker 的 energyTexts：maxText、idleText、stations、stationChargeText）；
 *   parts [{ id, count }] 蓝图里数的建筑；size { w, h }；beltless 无带蓝图（多写怎么贴）；
 *   launch { id, rate, by, mw } 发射阵列（src/launch；by 是电磁轨道弹射器或垂直发射井）：名称写「弹射器阵列 · 太阳帆 每分钟几个」，不写配方
 * pack：外语时是那种语言的语言包的 beacon（{ 同 WORDS 的字, names: 中文名 → 译名 }；繁体是 { convert, site }，照中文转），不给写中文。返回 { name, comment, icon }：icon 是信标标识的物品编号
 */
export function beaconWords(line, pack = null, now = new Date()) {
  const cv = pack?.convert ? convertOf(pack) : null; // 繁体：中文那份按字形转
  const w = cv ? { ...convertDeep(WORDS, cv), site: pack.site ?? WORDS.site } : (pack ?? WORDS);
  const names = pack?.names ?? null;
  const name = (id) => {
    const zh = ITEMS.get(id)?.name ?? String(id);
    return cv ? cv(zh) : (names?.[zh] ?? zh);
  };
  // 分馏标题和耗氢都按这张图的估产写，监测器仍用目标。
  const rate = (x) => {
    const r = line.rows?.[0];
    const n = r?.factory === 2314 && r.id === x.id && num(r.rate) !== num(x.rate) ? `≈${num(r.rate)}` : num(x.rate);
    return `${icon(x.id)}${name(x.id)} ${n}${w.perMin}`;
  };
  const markOf = (id) => icon(id) || `${name(id)} `; // 有图标只写数
  const short = (x) => `${markOf(x.id)}${num(x.rate ?? x.count)}`;
  const out = [];
  const row = (head, items) => items.length && out.push(`${head} ${items.join(' ')}`);
  if (!line.launch)
    for (const t of line.targets) {
      const rows = (line.rows ?? []).filter((r) => r.id === t.id);
      if (!rows.length) continue;
      const r = recipeOf(rows[0]);
      const count = rows.reduce((n, x) => n + x.count, 0);
      // 分馏塔的「配方」是每过一个按概率变，写个数会误会：只写图标
      const side = (list) => list.map((x) => (rows[0].factory === 2314 ? icon(x.id) || name(x.id) : short(x))).join(' ');
      const formula = r ? `${side(r.inputs)} → ${side(r.outputs)}` : short(t);
      out.push(`${w.recipe} ${formula} · ${short({ id: rows[0].factory, count })}${rows[0].spray ? ` · ${w[rows[0].spray]}` : ''}`);
    }
  row(w.inputs, (line.inputs ?? []).map(short));
  row(w.byproduct, (line.byproducts ?? []).map(short));
  if (line.spray) row(w.spray, [markOf(line.spray.id) + sprayText(line.spray.rate, num)]);
  row(w.parts, (line.parts ?? []).map(short));
  if (line.size) out.push(`${w.size} ${line.size.w}×${line.size.h}`);
  const e = line.energy;
  if (e) out.push(`${w.power} ${POWER_ICON}${e.maxText} · ${w.idle.replace('{0}', e.idleText)}`, ...(e.stations ? [w.charge.replace('{0}', e.stationChargeText)] : []));
  if (line.beltless) out.push(w.usage, ...w.beltless.map((s, i) => `${i + 1}. ${s}`));
  out.push(`${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`);
  out.push('', w.by, w.site, 'https://github.com/zoujack018/dsp-handcraft');
  // 阵列：按台数要的写几台（没有专门叫法的用建筑名），发电的写 MW，别的写每分钟多少
  const array = ({ by, count, mw, plain, ...x }) => `${icon(by)}${(!plain && w.launch[by]) || name(by)}${count ? ` ×${count}` : ` · ${mw ? `${num(x.rate)} MW` : rate(x)}`}`;
  const title = line.launch ? array(line.launch) : line.targets.map(rate).join(' + ');
  const mark = line.launch ? (line.launch.mw || !line.launch.id ? line.launch.by : line.launch.id) : line.targets[0]?.id ?? 0;
  return { name: title, comment: out.join('\n'), icon: mark };
}

/** 跨区接头也有标签。只加出口带，接站的还要核对站口连的货格。 */
function sentOf(buildings, id) {
  const stations = buildings.some((b) => b.itemId === 2103 || b.itemId === 2104);
  let sent = 0;
  for (const b of buildings) {
    if (b.itemId < 2001 || b.itemId > 2003 || b.parameters?.iconId !== id) continue;
    if (stations) {
      const st = buildings[b.outputObjIdx]?.parameters, slot = st?.slots?.[b.outputToSlot];
      if (slot?.dir !== 2 || st.storage?.[slot.storageIdx - 1]?.itemId !== id) continue;
    } else if (b.outputObjIdx !== -1) continue;
    sent += b.parameters.count;
  }
  return sent;
}

/** 同一配方里几种产物都要用，剩下的和目标共用出口。同种货另有独立副产的，合起来提醒一次。 */
function byproductsOf(calc, { buildings, cross, blocks, spare }) {
  const by = calc.byproducts.map((b) => ({ id: b.itemId, rate: b.rate }));
  const extra = new Map();
  for (const f of calc.flows) if (f.extra && f.to === 'OUT' && f.rate > 0) extra.set(f.itemId, (extra.get(f.itemId) ?? 0) + f.rate);
  if (!extra.size) return by;
  const out = by.filter((b) => !extra.has(b.id));
  for (const [id, left] of extra) {
    let rate = by.reduce((n, b) => n + (b.id === id ? b.rate : 0), left);
    if (buildings) {
      const sent = sentOf(buildings, id);
      if (!sent) continue;
      // 补排后目标带尾已折回要的量。切块还要扣掉别的块取走的量。
      const goal = calc.targets.reduce((n, t) => n + (t.itemId === id ? t.rate : 0), 0);
      if (cross || blocks || (spare > 1 && goal)) {
        rate = sent - goal;
        for (const part of blocks ?? []) for (const r of part.raw) if (r.itemId === id) rate -= r.rate;
      }
    }
    if (rate > 1e-6) out.push({ id, rate, extra: true });
  }
  return out;
}

/** 产线计算结果（src/calc/calculator.js）→ beaconWords 要的 line（不含 parts、size：那两样照蓝图数，见 partsOf） */
export function lineOfCalc(calc, energy, options = {}) {
  const { layout, blocks, sprayed } = options;
  const made = (u) => calc.flows.reduce((a, f) => (f.from === u.id && f.itemId === u.itemId && !f.byproduct ? a + f.rate : a), 0);
  const units = calc.units.filter((u) => u.recipeId);
  const inputs = new Map();
  for (const r of calc.raw) inputs.set(r.itemId, (inputs.get(r.itemId) ?? 0) + r.rate);
  const spray = calc.spray ? { id: calc.spray.item, rate: calc.spray.rate } : null;
  // 配方只算取进工厂的料。同一条带上经过喷涂机又送出去的也要喷。
  if (spray && options.sprayedOut) spray.rate += options.sprayedOut / calc.spray.sprays;
  if (spray) for (const { chain } of layout?.coaters ?? []) for (const { leg } of layout.chains[chain].parts) {
    if (layout.legs[leg]?.kind === 'out') spray.rate += layout.legs[leg].rate / calc.spray.sprays;
  }
  // 跨线图：两块真喷了多少件（src/plan/crossplan.js 记下的），喷过又过线、又外送的都在里面
  if (spray && sprayed) spray.rate = Math.max(spray.rate, sprayed.flat().reduce((a, x) => a + (x ?? 0), 0) / calc.spray.sprays);
  if (blocks) {
    // 只合计整线从外面接的原料，块间调拨不算。
    for (const id of inputs.keys()) inputs.set(id, 0);
    for (const b of blocks) for (const r of b.raw) if (inputs.has(r.itemId)) inputs.set(r.itemId, inputs.get(r.itemId) + r.rate);
    if (spray) spray.rate = blocks.reduce((n, b) => n + (b.spray?.rate ?? 0), 0);
  }
  return {
    targets: calc.targets.map((t) => ({ id: t.itemId, rate: t.rate })),
    byproducts: byproductsOf(calc, options),
    inputs: [...inputs].map(([id, rate]) => ({ id, rate })),
    rows: units.map((u) => ({ id: u.itemId, rate: made(u), factory: u.factoryId, count: u.labs ?? u.count, spray: u.spray?.mode ?? null, recipeId: u.recipeId })),
    spray,
    energy,
  };
}

/**
 * 切块的大图照整张图的收支写，和页面的说明同一个数。line 是 lineOfCalc 给的；spill 是整张图要运走的 [{ item, rate }]（big/cut.js 的 spillOf）；
 * between 是块间供需 [{ item, need, supply }]。块之间用掉的副产物不算要接走，图里自己出一部分的料只写还要从外面送的
 */
export function netOf(line, spill, between) {
  const supply = new Map(between.map((x) => [x.item, x.supply]));
  return {
    ...line,
    inputs: line.inputs.map((x) => ({ ...x, rate: x.rate - (supply.get(x.id) ?? 0), all: x.rate })).filter((x) => x.rate > 1e-6 * x.all).map(({ all, ...x }) => x),
    byproducts: [...line.byproducts.filter((b) => b.extra), ...spill.map((x) => ({ id: x.item, rate: x.rate }))],
  };
}

/** 无带图的区域头只写 1×1。照图纸算建筑外沿，大图只算带子中心，不算分拣器和喷涂机。 */
function beltlessSize(buildings) {
  const big = buildings.length >= BIG_SHEET;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const grow = (x, y, w, h = w) => {
    x0 = Math.min(x0, x - w); x1 = Math.max(x1, x + w);
    y0 = Math.min(y0, y - h); y1 = Math.max(y1, y + h);
  };
  for (const b of buildings) {
    const id = b.itemId, { x, y } = b.localOffset[0];
    const yaw = (Math.round(b.yaw?.[0] ?? 0) % 360 + 360) % 360;
    if (KIND[id]) {
      const [w, h, sx, sy] = factoryFoot(id, yaw);
      grow(x + sx, y + sy, w / 2, h / 2);
    } else if (id >= 2001 && id <= 2003) grow(Math.round(x), Math.round(y), big ? 0 : 0.5);
    else if (id >= 2011 && id <= 2014) {
      if (!big) for (const p of b.localOffset) grow(p.x, p.y, 0.25);
    } else if (id === 2313) {
      if (!big) grow(x, y, yaw % 180 ? 1.5 : 0.5, yaw % 180 ? 0.5 : 1.5);
    } else if (id !== 2030) grow(x, y, id === 2103 || id === 2104 ? 3.5 : id === 2212 ? 1.5 : id === 2401 ? 0.2 : 0.5);
  }
  const round = (v) => Math.round(big ? Math.round(v * 1000) / 1000 : v);
  return { w: round(x1 - x0), h: round(y1 - y0) };
}

/** 蓝图里数的建筑（按种类、台数多的在前）和外框尺寸；信标自己不算 */
export function partsOf(bp) {
  const count = new Map();
  for (const b of bp.buildings) if (b.itemId !== 2401) count.set(b.itemId, (count.get(b.itemId) ?? 0) + 1);
  const area = bp.areas?.length > 1 ? bp.dragBoxSize : bp.areas?.[0]?.size;
  return {
    parts: [...count].map(([id, n]) => ({ id, count: n })).sort((a, b) => RANK(a.id) - RANK(b.id) || b.count - a.count || a.id - b.id),
    size: area && area.x * area.y > 1 ? { w: area.x, h: area.y } : beltlessSize(bp.buildings),
  };
}
