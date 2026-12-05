// 蓝图里那座全息信标（src/codec/beacon.js）上写的字：名称是目标和产量；说明写产出、原料、配方、增产剂、建筑、尺寸、用电，
// 无带蓝图再写怎么贴，最后是日期和本站链接。照用户在游戏里摆的那座（2026/12/05）的格式，用户让多写一点。
// 物品前面的 \标记; 在游戏里显示成图标（src/codec/iconTags.js）。英文模式写英文
import { ICON_TAG } from '../../src/codec/iconTags.js';
import { ITEMS } from '../../src/gamedata.js';
import EN from './i18n/en-names.js';

const POWER_ICON = '\\s503;'; // 信号 503：闪电
const WORDS = {
  zh: {
    perMin: '/分',
    out: '产出:',
    byproduct: '副产物（要接走）:',
    inputs: '原料（从外面接进来）:',
    recipes: '配方（产量 · 工厂台数）:',
    extra: '增产',
    speed: '加速',
    spray: '增产剂:',
    parts: '建筑:',
    size: '尺寸:',
    cells: (w, h) => `${w} × ${h} 格`,
    power: '用电:',
    full: (x) => `满负荷 ${x}`,
    idle: (x) => `待机 ${x}`,
    charge: (n, x) => `物流站 ${n} 座充电另算，最多 ${x}`,
    usage: '用法:',
    beltless: ['贴下去，等全部建好', '拆掉所有传送带，在原地再贴一次，分拣器才会全部连上', '接了物流站的：手动接上站和传送带之间的空隙'],
    date: '生成于:',
    by: 'Power by戴森球计划蓝图生成器',
    launch: '弹射器阵列',
    links: '快速链接：',
    site: 'https://www.dspbp.com',
  },
  en: {
    perMin: '/min',
    out: 'Output:',
    byproduct: 'By-products (take them away):',
    inputs: 'Inputs (bring in from outside):',
    recipes: 'Recipes (rate · buildings):',
    extra: 'extra products',
    speed: 'speedup',
    spray: 'Proliferator:',
    parts: 'Buildings:',
    size: 'Size:',
    cells: (w, h) => `${w} × ${h} cells`,
    power: 'Power:',
    full: (x) => `full load ${x}`,
    idle: (x) => `idle ${x}`,
    charge: (n, x) => `${n} station(s) charging extra, up to ${x}`,
    usage: 'How to paste:',
    beltless: ['Paste it and wait until everything is built', 'Remove all belts and paste again in the same place so every sorter connects', 'With stations: connect the gaps between stations and belts by hand'],
    date: 'Generated:',
    by: 'Powered by DSP Blueprint Generator',
    launch: 'Ejector array',
    links: 'Links:',
    site: 'https://dspbp.com/en/',
  },
};
// 建筑按这个顺序列：工厂、物流站、仓和集装机这些、分拣器、传送带、供电
const RANK = (id) => (id >= 2001 && id <= 2003 ? 4 : id >= 2011 && id <= 2014 ? 3 : id === 2201 || id === 2202 || id === 2212 ? 5 : id === 2103 || id === 2104 ? 1 : (id >= 2300 && id < 2400) || id === 2901 || id === 2902 ? 0 : 2);
const ZH_UNIT = ['台', '座', '个', '个', '节', '座'];
const zhUnit = (id) => (id === 2040 ? '台' : ZH_UNIT[RANK(id)]); // 自动集装机论台
const icon = (id) => (ICON_TAG[id] ? `\\${ICON_TAG[id]};` : '');
const num = (x) => String(Math.round(x * 10) / 10);
const pad = (n) => String(n).padStart(2, '0');

/**
 * line：
 *   targets [{ id, rate }]；byproducts、inputs [{ id, rate }]；rows [{ id, rate, factory, count, spray: 'extra' | 'speed' | null }] 每组配方；
 *   spray { id, rate } | null；energy（worker 的 energyTexts：maxText、idleText、stations、stationChargeText）；
 *   parts [{ id, count }] 蓝图里数的建筑；size { w, h }；beltless 无带蓝图（多写怎么贴）；
 *   launch { id, rate } 弹射器阵列（src/launch）：名称写「弹射器阵列 · 太阳帆 每分钟几个」，不写产出
 * lang 'zh' | 'en'。返回 { name, comment }
 */
export function beaconWords(line, lang = 'zh', now = new Date()) {
  const w = WORDS[lang] ?? WORDS.zh;
  const en = lang === 'en';
  const name = (id) => {
    const zh = ITEMS.get(id)?.name ?? String(id);
    return en ? EN[zh] ?? zh : zh;
  };
  const rate = (x) => `${icon(x.id)}${name(x.id)} ${num(x.rate)}${w.perMin}`;
  const out = [];
  const block = (head, lines) => lines.length && out.push(head, ...lines);
  block(w.out, line.targets.map(rate));
  block(w.byproduct, (line.byproducts ?? []).map(rate));
  block(w.inputs, (line.inputs ?? []).map(rate));
  block(
    w.recipes,
    (line.rows ?? []).map((r) => `${rate(r)} · ${icon(r.factory)}${en ? `×${r.count}` : `${r.count}台`}${r.spray ? ` · ${w[r.spray]}` : ''}`),
  );
  if (line.spray) block(w.spray, [rate(line.spray)]);
  block(
    w.parts,
    (line.parts ?? []).map((p) => `${icon(p.id)}${name(p.id)} ${en ? `×${p.count}` : `${p.count}${zhUnit(p.id)}`}`),
  );
  if (line.size) block(w.size, [w.cells(line.size.w, line.size.h)]);
  const e = line.energy;
  if (e) block(w.power, [`${POWER_ICON}${w.full(e.maxText)}`, w.idle(e.idleText), ...(e.stations ? [w.charge(e.stations, e.stationChargeText)] : [])]);
  if (line.beltless) block(w.usage, w.beltless.map((s, i) => `${i + 1}. ${s}`));
  out.push(w.date, `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`);
  out.push('', w.by, w.links, w.site, 'https://github.com/zoujack018/dsp-handcraft');
  const title = line.launch ? `${icon(2311)}${w.launch} · ${rate(line.launch)}` : line.targets.map(rate).join(' + ');
  return { name: title, comment: out.join('\n') };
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
    rows: units.map((u) => ({ id: u.itemId, rate: made(u), factory: u.factoryId, count: u.labs ?? u.count, spray: u.spray?.mode ?? null })),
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
