// 蓝图里那座全息信标（src/codec/beacon.js）上写的字和标识：名称是目标和产量，标识是目标产物的图标；
// 说明一项一行、短（用户 2026/12/05）：配方只写最终产物那条，物品、建筑有图标就不写名字，要提醒的（副产物要接走、怎么贴）才写字。
// 物品前面的 \标记; 在游戏里显示成图标（src/codec/iconTags.js）。外语模式写那种语言（有词表的：英文、日文），别的写中文
import { ICON_TAG } from '../../src/codec/iconTags.js';
import { ITEMS, RECIPES, recipesProducing } from '../../src/gamedata.js';
import EN from './i18n/en/names.js';
import JA from './i18n/ja/names.js';

const POWER_ICON = '\\s503;'; // 信号 503：闪电
const WORDS = {
  zh: {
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
    idle: (x) => `待机 ${x}`,
    charge: (x) => `物流站充电另算，最多 ${x}`,
    usage: '用法:',
    beltless: ['贴下去，等全部建好', '拆掉所有传送带，原地再贴一次，分拣器才全连上', '手动接上物流站和传送带之间的空隙'],
    by: 'Power by戴森球计划蓝图生成器',
    launch: { 2311: '弹射器阵列', 2312: '发射井阵列', 2208: '射线接收站阵列', 2205: '太阳能环', 2209: '能量枢纽阵列', 2204: '火力发电厂阵列', 2211: '微型聚变发电站阵列', 2210: '人造恒星阵列', 2203: '风电阵列' },
    site: 'https://www.dspbp.com',
  },
  en: {
    perMin: '/min',
    recipe: 'Recipe:',
    inputs: 'Inputs/min:',
    byproduct: 'By-products/min (take them away):',
    spray: 'Proliferator/min:',
    extra: 'extra products',
    speed: 'speedup',
    parts: 'Buildings:',
    size: 'Size:',
    power: 'Power:',
    idle: (x) => `idle ${x}`,
    charge: (x) => `station charging extra, up to ${x}`,
    usage: 'How to paste:',
    beltless: ['Paste and wait until everything is built', 'Remove all belts and paste again in place so every sorter connects', 'Connect the gaps between stations and belts by hand'],
    by: 'Powered by DSP Blueprint Generator',
    launch: { 2311: 'Ejector array', 2312: 'Silo array', 2208: 'Ray receiver array', 2205: 'Solar ring', 2209: 'Energy exchanger array', 2204: 'Thermal power plant array', 2211: 'Mini fusion power plant array', 2210: 'Artificial star array', 2203: 'Wind turbine array' },
    site: 'https://dspbp.com/en/',
  },
  ja: {
    perMin: '/分',
    recipe: 'レシピ:',
    inputs: '原料/分:',
    byproduct: '副産物/分（搬出が必要）:',
    spray: '増産剤/分:',
    extra: '追加産出',
    speed: '生産加速',
    parts: '施設:',
    size: 'サイズ:',
    power: '消費電力:',
    idle: (x) => `待機 ${x}`,
    charge: (x) => `物流ステーションの充電は別途、最大 ${x}`,
    usage: '貼り付け方:',
    beltless: ['貼り付けて、すべて建つまで待つ', 'ベルトを全部撤去して同じ場所にもう一度貼り付けると、仕分機が全部つながる', '物流ステーションとベルトの隙間は手でつなぐ'],
    by: 'Powered by DSP 設計図ジェネレーター',
    launch: { 2311: '電磁軌道射出機アレイ', 2312: '垂直発射サイロアレイ', 2208: '放射線レシーバーアレイ', 2205: 'ソーラーリング', 2209: 'エネルギー中枢アレイ', 2204: '火力発電所アレイ', 2211: 'ミニ核融合発電所アレイ', 2210: '人造恒星アレイ', 2203: '風力タービンアレイ' },
    site: 'https://dspbp.com/ja/',
  },
};
const NAMES = { en: EN, ja: JA }; // 物品、建筑名（游戏官方译名）
// 建筑按这个顺序列：工厂、物流站、仓和集装机这些、分拣器、传送带、供电
const RANK = (id) => (id >= 2001 && id <= 2003 ? 4 : id >= 2011 && id <= 2014 ? 3 : id === 2201 || id === 2202 || id === 2212 ? 5 : id === 2103 || id === 2104 ? 1 : (id >= 2300 && id < 2400) || id === 2901 || id === 2902 ? 0 : 2);
const icon = (id) => (ICON_TAG[id] ? `\\${ICON_TAG[id]};` : '');
const num = (x) => String(Math.round(x * 10) / 10);
const pad = (n) => String(n).padStart(2, '0');

/** 这一行配方：rows 里给了 recipeId 用它，没给的找唯一一条在这种工厂里产它的 */
function recipeOf(row) {
  if (row.recipeId) return RECIPES.get(row.recipeId) ?? null;
  const list = recipesProducing(row.id).filter((r) => r.factories.includes(row.factory));
  return list.length === 1 ? list[0] : null;
}

/**
 * line：
 *   targets [{ id, rate }]；byproducts、inputs [{ id, rate }]；rows [{ id, rate, factory, count, spray: 'extra' | 'speed' | null, recipeId? }] 每组配方；
 *   spray { id, rate } | null；energy（worker 的 energyTexts：maxText、idleText、stations、stationChargeText）；
 *   parts [{ id, count }] 蓝图里数的建筑；size { w, h }；beltless 无带蓝图（多写怎么贴）；
 *   launch { id, rate, by, mw } 发射阵列（src/launch；by 是电磁轨道弹射器或垂直发射井）：名称写「弹射器阵列 · 太阳帆 每分钟几个」，不写配方
 * lang 'zh' | 'en' | 'ja'（别的照中文）。返回 { name, comment, icon }：icon 是信标标识的物品编号
 */
export function beaconWords(line, lang = 'zh', now = new Date()) {
  const w = WORDS[lang] ?? WORDS.zh;
  const names = WORDS[lang] ? NAMES[lang] : null;
  const name = (id) => {
    const zh = ITEMS.get(id)?.name ?? String(id);
    return names?.[zh] ?? zh;
  };
  const rate = (x) => `${icon(x.id)}${name(x.id)} ${num(x.rate)}${w.perMin}`;
  const short = (x) => `${icon(x.id) || `${name(x.id)} `}${num(x.rate ?? x.count)}`; // 有图标只写数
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
  if (line.spray) row(w.spray, [short(line.spray)]);
  row(w.parts, (line.parts ?? []).map(short));
  if (line.size) out.push(`${w.size} ${line.size.w}×${line.size.h}`);
  const e = line.energy;
  if (e) out.push(`${w.power} ${POWER_ICON}${e.maxText} · ${w.idle(e.idleText)}`, ...(e.stations ? [w.charge(e.stationChargeText)] : []));
  if (line.beltless) out.push(w.usage, ...w.beltless.map((s, i) => `${i + 1}. ${s}`));
  out.push(`${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`);
  out.push('', w.by, w.site, 'https://github.com/zoujack018/dsp-handcraft');
  const title = line.launch ? `${icon(line.launch.by)}${w.launch[line.launch.by]} · ${line.launch.mw ? `${num(line.launch.rate)} MW` : rate(line.launch)}` : line.targets.map(rate).join(' + ');
  const mark = line.launch ? (line.launch.mw ? line.launch.by : line.launch.id) : line.targets[0]?.id ?? 0;
  return { name: title, comment: out.join('\n'), icon: mark };
}

/** 产线计算结果（src/calc/calculator.js）→ beaconWords 要的 line（不含 parts、size：那两样照蓝图数，见 partsOf） */
export function lineOfCalc(calc, energy) {
  const made = (u) => calc.flows.reduce((a, f) => (f.from === u.id && f.itemId === u.itemId && !f.byproduct ? a + f.rate : a), 0);
  const units = calc.units.filter((u) => u.recipeId && !u.store);
  const inputs = new Map();
  for (const r of calc.raw) inputs.set(r.itemId, (inputs.get(r.itemId) ?? 0) + r.rate);
  for (const u of calc.units) if (u.store?.kind === 'in') inputs.set(u.itemId, (inputs.get(u.itemId) ?? 0) + u.store.rate);
  return {
    targets: calc.targets.map((t) => ({ id: t.itemId, rate: t.rate })),
    byproducts: calc.byproducts.map((b) => ({ id: b.itemId, rate: b.rate })),
    inputs: [...inputs].map(([id, rate]) => ({ id, rate })),
    rows: units.map((u) => ({ id: u.itemId, rate: made(u), factory: u.factoryId, count: u.labs ?? u.count, spray: u.spray?.mode ?? null, recipeId: u.recipeId })),
    spray: calc.spray ? { id: calc.spray.item, rate: calc.spray.rate } : null,
    energy,
  };
}

/** 蓝图里数的建筑（按种类、台数多的在前）和外框尺寸；信标自己不算 */
export function partsOf(bp) {
  const count = new Map();
  for (const b of bp.buildings) if (b.itemId !== 2401) count.set(b.itemId, (count.get(b.itemId) ?? 0) + 1);
  const xs = bp.buildings.map((b) => b.localOffset[0].x);
  const ys = bp.buildings.map((b) => b.localOffset[0].y);
  const area = bp.areas?.[0]?.size; // 有带的蓝图头里写着整张的尺寸；无带的（DSQ）写 1×1，按建筑中心的外框算
  return {
    parts: [...count].map(([id, n]) => ({ id, count: n })).sort((a, b) => RANK(a.id) - RANK(b.id) || b.count - a.count || a.id - b.id),
    size: area && area.x * area.y > 1 ? { w: area.x, h: area.y } : { w: Math.round(Math.max(...xs) - Math.min(...xs)) + 1, h: Math.round(Math.max(...ys) - Math.min(...ys)) + 1 },
  };
}
