// 生成器的设置：几样目标（物品编号、每分钟）、左栏那几项、外部供应、配方、珍奇、科技选项。
// 新版自己存一份（dsphc-gen-next）；第一次打开照旧版存的（dsp-handcraft:settings）读一遍，旧版那份不写（格式不一样，免得写坏旧版，
// docs/frontend.md 第四节）。科技选项照全站那份（dsphc-tech，计算器、旧版也读写；写法同旧版 web/src/app.js 的 techValue）
import { PAGE_DEFAULTS as DEFAULTS, TUNE_HIGH, FRESH } from '../../../../src/plan/tuning.js';
import { DSQ } from '../../lib/links.js';
import { pileNow } from '../../lib/pile.js';
import { rate3 } from '../../lib/format.js';
import { mergeRates, readDefs } from '../../../src/handoff.js';
import { economyOf } from '../../../src/line-tech.js';
import { consumeMode, launchMode, gridTarget, gridOf, energyPer, energyCount, COUNT_DEFAULT } from './consume.js';
import { globeIn, globeOn, globeOut, leave, plotState, keepEnergy } from './globe.js';

const STORE = 'dsphc-gen-next';
const OLD = 'dsp-handcraft:settings';
const TECH = 'dsphc-tech';

/** 每项能取的值（同旧版页面上的单选） */
export const CHOICES = {
  layout: ['line', 'flat', 'tower'], effort: ['normal', 'fine'], lat: ['equator', 'high', 'globe'], warper: ['1', 'shared', '0'], beacon: ['1', '0'], extra: ['1', '0'], rust: ['1', '0'],
  assembler: ['2303', '2304', '2305', '2318'], smelter: ['2302', '2315', '2319'], chemical: ['2309', '2317'], lab: ['2901', '2902'],
  belt: ['1', '2', '3'], sorter: ['2011', '2012', '2013', '2014'], station: ['ils', 'pls', ''], power: ['substation', 'tesla', ''],
  pile: ['1', '2', '3', '4'], pilertech: ['0', '1', '2', '3', '4', '5', '6'], spray: ['0', ...[1, 2, 3].flatMap((l) => [String(l), `${l}|speed`, `${l}|machines`, `${l}|power`, `${l}|last`])],
  fracengine: ['template', 'anneal'], full: ['0', '1'], piler: ['1', '0'], fold: ['1', '0'],
};
/** 全站同步的那几项（同旧版 TECH_NAMES；物流站不同步：跟着排列方案变）。
 *  物流站叠几层（pile，运输站集装物流）也同步：计算器的一塔一物按它算一条带运多少，两边「约 x 带」才对得上（12/25） */
const TECH_NAMES = ['power', 'belt', 'sorter', 'pilertech', 'smelter', 'assembler', 'chemical', 'lab', 'labstack', 'spray', 'pile'];
/** 里面计算器也管的几项：它一打开就记上 */
const CALC_NAMES = ['belt', 'smelter', 'assembler', 'chemical', 'lab', 'spray'];
/** 喷法：last 只喷最后一道，只有生成器有，是默认（用户 12/21）；全站那份里只有前四种（计算器的） */
export const SPRAY_MODES = ['extra', 'speed', 'machines', 'power', 'last'];
const CALC_SPRAY_MODES = SPRAY_MODES.slice(0, 4);

export { DEFAULTS, TUNE_HIGH, FRESH };

const validStations = (n) => Number.isInteger(n) && n >= 1;
const pick = (v, key) => (CHOICES[key].includes(String(v)) ? String(v) : DEFAULTS[key]);
/** 一塔一物和阵列按带、座或行列填。全球每块单独合计，滑杆记的比例也按原来的行序合计。 */
export function mergeLine(d, layout = d.layout, plot) {
  if (layout === 'tower' || consumeMode(d)) return;
  const targets = mergeRates(d.targets);
  if (targets === d.targets) return;
  if (plot?.mix) plot.mix = mergeRates(d.targets.map((t, i) => ({ id: t.id, rate: plot.mix[i] }))).map((t) => t.rate);
  d.sel = Math.max(0, targets.findIndex((t) => t.id === d.targets[d.sel]?.id));
  d.targets = targets;
}

/** 读进来的设置理一遍：认不出的照默认 */
function clean(s, known) {
  const st = structuredClone(DEFAULTS);
  // 计算器带来过的新物品、新配方（同旧版 state.defs：地址里的方案只用一次，刷新后靠这份）：目标是这些新物品的也认
  st.defs = readDefs(s?.defs);
  const newIds = new Set((st.defs?.items ?? []).map((x) => x.ID));
  // 一塔一物的几带（belts）、满载的几座（stations）、消耗页阵列的几排 × 几列（rows、cols）跟着目标存
  const int = (v) => (Math.round(Number(v)) >= 1 ? Math.round(Number(v)) : null);
  const goals = (list) => (Array.isArray(list) ? list.filter(Boolean).map((t) => ({ id: Number(t.id), rate: Number(t.rate) > 0 ? Number(t.rate) : 60, ...(Number(t.belts) > 0 ? { belts: Number(t.belts) } : {}), ...(validStations(Number(t.stations)) ? { stations: Number(t.stations) } : {}), ...(int(t.n) ? { n: int(t.n) } : {}), ...(int(t.rows) ? { rows: int(t.rows) } : {}), ...(int(t.cols) ? { cols: int(t.cols) } : {}) })).filter((t) => newIds.has(t.id) || known(t.id)) : []);
  const targets = goals(s?.targets);
  if (targets.length) st.targets = targets;
  st.sel = Math.min(Math.max(0, Number(s?.sel) || 0), st.targets.length - 1);
  for (const key of Object.keys(CHOICES)) if (s && key in s) st[key] = pick(s[key], key);
  st.globe = globeIn(s?.globe, goals); // 全球的几块（globe.js），没用过是 null
  if (st.lat === 'globe') st.layout = 'line';
  if (st.lat === 'globe' && !st.globe) st.lat = DEFAULTS.lat;
  st.rust = DEFAULTS.rust; // Rust 引擎一直开着，没有开关（用户 12/28）：以前自己关过的也照开
  // 喷法默认只喷最后一道（同旧版）：存着的只认自己在「怎么喷」里点过的（wayPicked）；不喷时记着，选了等级接着用
  st.wayPicked = s?.wayPicked === true;
  st.sprayWay = st.wayPicked && SPRAY_MODES.includes(s.sprayWay) ? s.sprayWay : DEFAULTS.sprayWay;
  st.spray = sprayValue(sprayParts(st.spray).level, st.sprayWay);
  // 够用时换低一级分拣器：没点过是 null，早期科技默认开（autoSorterOn）
  st.autoSorter = typeof s?.autoSorter === 'boolean' ? s.autoSorter : null;
  st.labstack = Math.min(15, Math.max(1, Math.round(Number(s?.labstack) || DEFAULTS.labstack)));
  st.ext = Array.isArray(s?.ext) ? s.ext.filter((x) => typeof x === 'string') : [];
  st.recipes = s?.recipes && typeof s.recipes === 'object' ? Object.fromEntries(Object.entries(s.recipes).filter(([, v]) => Number(v) > 0)) : {};
  st.rare = s ? s.rare !== false : true;
  st.rareOff = Array.isArray(s?.rareOff) ? s.rareOff.map(Number).filter((n) => n > 0) : [];
  st.stationPrefs = prefsOf(s?.stationPrefs);
  return st;
}
/**
 * 右栏改过的物流站设置（同旧版 stationPrefs，以后生成的也照这样）：warper 翘曲器那格、spray 增产剂那格 { localRole, remoteRole, max }，
 * station 整站设置 { 键: 值 }。认不出的不要
 */
function prefsOf(p) {
  if (!p || typeof p !== 'object') return null;
  const row = (x) => (x && typeof x === 'object' && [0, 1, 2].includes(x.localRole) && Number(x.max) >= 0 ? { localRole: x.localRole, remoteRole: [0, 1, 2].includes(x.remoteRole) ? x.remoteRole : x.localRole, max: Number(x.max) } : null);
  const station = p.station && typeof p.station === 'object' ? Object.fromEntries(Object.entries(p.station).filter(([, v]) => typeof v === 'number' || typeof v === 'boolean')) : null;
  const out = { ...(row(p.warper) && { warper: row(p.warper) }), ...(row(p.spray) && { spray: row(p.spray) }), ...(station && Object.keys(station).length && { station }) };
  return Object.keys(out).length ? out : null;
}
/** 旧版存的那份 → 新版的写法（只取两版都有的几项）；喷法旧版另存一项 sprayway，4.5.9 以前接在等级后面（1|speed，算自己点过的） */
function fromOld(o) {
  if (!o || typeof o !== 'object') return null;
  const targets = Array.isArray(o.targets) && o.targets.length ? o.targets : [{ id: o.targetId ?? DEFAULTS.targets[0].id, rate: o.rate ?? 60 }];
  const [level, way] = String(o.spray ?? '0').split('|');
  const sprayWay = o.sprayway ?? way, wayPicked = SPRAY_MODES.includes(sprayWay) && (o.wayPicked === true || (o.sprayway == null && way === 'speed'));
  return { ...o, targets, spray: level, sprayWay, wayPicked, lat: Array.isArray(o.lat) ? o.lat[0] : o.lat, rare: Object.keys(o).length ? o.rare === true : true };
}

export function readTech() {
  try {
    const t = JSON.parse(localStorage.getItem(TECH));
    return t && typeof t === 'object' && !Array.isArray(t) ? t : {};
  } catch {
    return {};
  }
}
/** 增产剂：'0' 不喷，'L' 全增产，'L|speed' 全加速，'L|machines' 设备最少，'L|power' 用电最少，'L|last' 只喷最后一道（L 是 1~3） → { level, mode } */
export function sprayParts(v) {
  const [l, m] = String(v || '0').split('|');
  return { level: Number(l) || 0, mode: SPRAY_MODES.includes(m) ? m : 'extra' };
}
/** { level, mode } → 增产剂那项的值（不喷就是 '0'，全增产不写喷法） */
export const sprayValue = (level, mode) => (!level ? '0' : SPRAY_MODES.includes(mode) && mode !== 'extra' ? `${level}|${mode}` : String(level));
/** 全站那份里的一项 → 这边的值；认不出的给 null（同旧版 techRadio）。增产剂只跟等级，喷法各页面管各的：计算器没有「只喷最后一道」，跟着换就把它冲掉了 */
function techIn(name, v, st) {
  if (name === 'labstack') return Number(v) >= 1 && Number(v) <= 15 ? Math.round(Number(v)) : null;
  if (name !== 'spray') return v != null && CHOICES[name].includes(String(v)) ? String(v) : null;
  const level = Number(v?.level);
  if (![0, 1, 2, 3].includes(level)) return null;
  return sprayValue(level, st.sprayWay);
}
/** 这边的一项 → 全站那份的写法（增产剂只写等级，喷法照那份原来的，不动计算器的） */
function techOut(st, name) {
  if (name === 'labstack') return st.labstack;
  if (name !== 'spray') return String(st[name]);
  const old = readTech().spray?.mode;
  return { level: sprayParts(st.spray).level, mode: CALC_SPRAY_MODES.includes(old) ? old : 'extra' };
}
/** 全站那份里的几项放进设置；有改动返回 true */
export function putTech(st, t) {
  let changed = false;
  for (const name of TECH_NAMES) {
    if (!(name in t)) continue;
    const v = techIn(name, t[name], st);
    if (v == null || st[name] === v) continue;
    st[name] = v;
    changed = true;
  }
  return changed;
}
/** 用户在这一页改了科技选项：写进全站那份（别的页面跟着换） */
export function writeTech(st, names = TECH_NAMES) {
  try {
    localStorage.setItem(TECH, JSON.stringify({ ...readTech(), ...Object.fromEntries(names.filter((n) => TECH_NAMES.includes(n)).map((n) => [n, techOut(st, n)])) }));
  } catch {
    /* 存不了就只管这一页 */
  }
}

const read = (key) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null; // 隐私窗口：照默认
  }
};
const parse = (raw) => {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
};
/** 旧版页面点「圣诞」过来时框里的目标（tools/old-switch.mjs 放的）：那边没点生成就改的目标它不存。这边存过（save）才删，切过来没动过就刷新也还在 */
const BACK = 'dsphc-back';
function readBack() {
  try {
    const goals = parse(sessionStorage.getItem(BACK));
    return Array.isArray(goals) ? goals.filter((g) => Number(g?.id) > 0 && Number(g?.rate) > 0) : [];
  } catch {
    return [];
  }
}

/**
 * 旧版那份（now）和存的时候（then，原文）比，算不算在旧版里改过。开着的旧标签页自己会重存一遍，下面几样不算：
 * 新版没有的长宽比、全站同步的科技（别的页面改了它跟着换；叠几层另外比，lib/pile.js）、物品面板翻到第几页这种只管界面的、以前没有这一项它补上的默认
 */
const NOT_OWN = new Set([...TECH_NAMES, 'page', 'barOff', 'orient', 'orientPicked', 'targetId', 'rate', 'legacyTarget', 'sprayway', 'aspect']);
const NEW_ONLY = ['piler', 'fold', 'extra', 'globe']; // 旧版没有的几项：照旧版那份读的时候，新版自己存的留着
function editedInOld(then, now) {
  const a = fromOld(parse(then)), b = fromOld(parse(now));
  if (!b) return false;
  if (!a) return true;
  return Object.keys(b).some((k) => {
    if (NOT_OWN.has(k) || b[k] === undefined || (k === 'autoSorter' && a[k] === undefined)) return false; // 自动分拣器以前没有这项，补上的开关照科技来，不是点的
    const was = a[k] === undefined ? DEFAULTS[k] : a[k];
    return was !== undefined && JSON.stringify(was) !== JSON.stringify(b[k]);
  });
}
/** 旧版自己存着的长宽比（新版没有这一项）：切回旧版时原样带回去，不然照新版的链接变成不限 */
export const oldAspect = () => String(parse(read(OLD))?.aspect ?? '');
/**
 * 打开页面：新版存的；没有、或者上次存过以后在旧版里又改过设置（editedInOld），照旧版现在的；都没有用默认。
 * 这样两版来回切，看到的一直是最后改的那份。known(物品编号) 认不认得这样东西（物品表里有）；linked 这次带着方案（链接）来
 */
export function load(known, linked = false) {
  const old = read(OLD), { pile, late } = pileNow();
  let s = parse(read(STORE));
  if (typeof s !== 'object') s = null; // 坏数据当没有
  if (old && editedInOld(s?.old, old)) {
    const o = fromOld(parse(old));
    if (o) s = { ...o, ...Object.fromEntries(NEW_ONLY.filter((k) => s?.[k] !== undefined).map((k) => [k, s[k]])) };
  }
  const tech = readTech(), none = !s && !Object.keys(tech).length, calcUsed = !!(read('dsq-calc-tabs') ?? read('dsq-calc-next'));
  let st = clean(s ?? FRESH, known);
  // 没存过设置、可在计算器或旧版里用过、全站科技里有不是高科技的：科技照原来的默认，不拼成半套高科技（增产剂不算哪一档的，不比）。
  // 全站科技是空的、计算器却存过（12/05 以前用的人），什么都没存过、点着别人的链接来的（链接里没写的几项，发的人看到的是原来的默认）：也是
  const { spray: _, ...gear } = tech;
  if (!s && (putTech(st, gear) || (none && (linked || calcUsed)))) st = clean({ ...DEFAULTS, targets: FRESH.targets }, known);
  keepEnergy(st, { saved: true, wind: s?.wind, lumino: s?.lumino }); // 旧存档按原来的增产剂和行星倍率折成座数
  putTech(st, { ...tech, ...(pile && { pile }) });
  if (late && readTech().pile !== pile) writeTech(st, ['pile']); // 旧版改它不写全站那份：替它记上，不然存过再开又变回去
  // 全站那份里还没有的几项：照这边的记上（同旧版、计算器），去旧版、计算器看到的一样，旧版也不会拿它的默认填上。
  // 两种不记：第一次来就点着别人的链接；计算器存过、它管的几项却还没记进来的（等它自己记，不然它存着的设备被这边盖掉）
  if (!(none && linked)) {
    const had = readTech(), miss = TECH_NAMES.filter((n) => !(n in had) && !(calcUsed && CALC_NAMES.includes(n)));
    if (miss.length) writeTech(st, miss);
  }
  const goals = readBack().filter((g) => known(g.id)), key = (list) => list.map((t) => `${t.id}:${t.rate}`).join();
  if (goals.length && st.layout !== 'tower' && key(goals) !== key(st.targets)) {
    if (globeOn(st)) { leave(st); Object.assign(st, { lat: 'equator', layout: 'line' }); } // 带来的是一份普通的目标，不顶掉全球里选着的那块
    st.targets = goals.map(({ id, rate }) => ({ id, rate }));
    st.sel = 0;
    for (const g of goals) if (g.recipe > 0) st.recipes[g.id] = g.recipe;
  }
  keepEnergy(st);
  // 旧版切回来的目标也按每分钟三位小数读。自动铺满的量和按座数换算的出力保留原值。
  const roundRates = (d, layout, plot) => {
    if (!d || (layout === 'tower' && !consumeMode(d))) return;
    mergeLine(d, layout, plot);
    if (plot && plot.fill !== 0) return;
    for (const t of d.targets) {
      if (energyPer(st, d, t)) continue;
      if (launchMode(d, t) && COUNT_DEFAULT[t.id]) { t.rate = Math.max(1, Math.round(Number(t.rate) || 1)); continue; }
      const rate = rate3(Number(t.rate));
      if (!rate) st.tiny = true;
      t.rate = rate || 0.001;
    }
  };
  roundRates(st, st.layout, globeOn(st) ? st.globe : null);
  if (st.globe) {
    roundRates(st.globe.home, st.globe.from.layout);
    for (const d of Object.values(st.globe.plots)) roundRates(d, 'line', d);
  }
  return st;
}
/** 上次这几样目标用到哪几种机器（parts.js 的 usedKinds）：再打开时引擎还没算好，顶上那排先照它摆，不会先摆满再缩 */
const USES = 'dsphc-gen-uses';
const usesKey = (st) => st.targets.map((t) => t.id).join();
export function lastUses(st) {
  try {
    const u = JSON.parse(localStorage.getItem(USES));
    return u?.key === usesKey(st) && Array.isArray(u.uses) ? u.uses : null;
  } catch {
    return null;
  }
}
export function saveUses(st, uses) {
  try {
    if (uses) localStorage.setItem(USES, JSON.stringify({ key: usesKey(st), uses }));
  } catch {
    /* 存不了就算了 */
  }
}
/** old 是存的时候旧版那份的原文，下次打开比一比就知道在旧版里改过没有（load） */
export function save(st) {
  try {
    const { sel, ext, recipes, rare, rareOff, stationPrefs, defs, sprayWay, wayPicked, autoSorter } = st;
    // 小数座数留在页面上报错，存档沿用该目标上次有效的座数。
    const targets = st.targets.map((t) => {
      if (t.stations == null || validStations(t.stations)) return t;
      const last = parse(read(STORE))?.targets?.find((g) => g.id === t.id);
      return { ...t, stations: last?.stations };
    });
    localStorage.setItem(STORE, JSON.stringify({ old: read(OLD), globe: globeOut(st), targets, sel, ext, recipes, rare, rareOff, stationPrefs, defs, sprayWay, wayPicked, autoSorter, ...Object.fromEntries(Object.keys(CHOICES).map((k) => [k, st[k]])), labstack: st.labstack }));
  } catch {
    /* 存不了就算了 */
  }
  try {
    sessionStorage.removeItem(BACK); // 存下了，带过来的那份用完了
  } catch {
    /* 存不了就算了 */
  }
}

/** 「够用时换低一级分拣器」现在开没开（没点过的照早期科技默认开）、这样设置用不用得上（同旧版 autoSorterOn、canAutoSort） */
export const autoSorterOn = (st) => st.autoSorter ?? economyOf(st);
export function canAutoSort(st) {
  if (st.sorter === '2011') return false;
  return consumeMode(st) ? st.targets.some((t) => launchMode(st, t) && [2204, 2210, 2211, 2311, 2312].includes(t.id)) : st.layout === 'line';
}

/** 设置 → 后台线程的参数（同旧版 buildParams 的直接生成、一塔一物、无带那几种；消耗页的阵列、分馏塔、一塔一物的满载先不接） */
export function paramsOf(st) {
  if (globeOn(st)) return paramsOf(plotState(st, st.globe.at)); // 全球：选中的那块当一份普通的
  const sp = sprayParts(st.spray);
  const consume = consumeMode(st), tower = st.layout === 'tower' && !consume, full = tower && st.full === '1';
  const grid = gridTarget(st);
  const targetRate = (t) => {
    if (tower) return full ? t.stations ?? 1 : t.belts ?? 1;
    const per = energyPer(st, st, t);
    return per ? energyCount(st, st, t) * per : t.rate;
  };
  return {
    // 一塔一物写几带，满载写几座（同旧版 goalAmount）；能源阵列按座数换算后交给后台
    targets: st.targets.map((t) => ({ target: t.id, rate: targetRate(t) })),
    raw: [...st.ext], recipes: { ...st.recipes }, rare: st.gas ? 'gas' : st.rare, rareAcid: true, rareOff: [...st.rareOff], // gas：计算器带来的这次打开（main.js，不存）；rareAcid：硫酸也默认从外面送来
    layout: st.layout, assembler: st.assembler, smelter: st.smelter, chemical: st.chemical, lab: st.lab, belt: st.belt, sorter: st.sorter,
    station: st.station, pile: st.pile, pilertech: st.pilertech, power: st.power, spray: sp.level, sprayMode: sp.mode,
    ...(st.sprayOf && st.sprayOf.at === st.spray ? { sprayOf: { ...st.sprayOf.of } } : {}), // 计算器带来的逐行喷法（share.js），增产剂改过就不照它了
    ...(canAutoSort(st) ? { autoSorter: autoSorterOn(st) } : {}),
    warper: tower ? '0' : st.warper, full: full ? '1' : '0', aspect: '', effort: st.effort, fracengine: st.fracengine, beacon: st.beacon,
    ...(st.piler === '0' ? { piler: '0' } : {}), // 勾了「不用自动集装机」才带，不勾的和以前一样
    ...(st.fold === '0' ? { fold: '0' } : {}), // 勾了「带子不上下叠」才带
    ...(st.layout === 'line' && !consume && !st.onGlobe && !DSQ ? { even: true } : {}), // 要多少出多少（src/plan/exact.js）：全球的一块地方、DSQ 没量过，先不开
    ...(st.extra === '0' && st.layout === 'line' && !consume && !st.onGlobe && !DSQ ? { calcCount: true } : {}), // 关了「冗余设计」（DSQ 没有这一行）：台数照量产计算器的（worker/params.js 的 asCounted）
    ...(st.layout === 'line' || consume ? { carve: true } : {}), lat: st.lat, stationPrefs: st.stationPrefs ?? null, orient: 'h', labstack: st.labstack, lumino: 1, wind: 100,
    // 不带 big：大的线切不切成块排由后台定（worker/big.js 的 wantsBig，标准在 src/plan/big/worth.js；用户 12/24「这个不用交给用户决定」），
    // 切成块拼的大图照 draw.js 的 drawBig 画、below.js 的 mosaicLines 写说明
    // 消耗页的阵列：「排列方案」「搜索力度」灰掉不管，按直接生成、标准档出；填了每排几台 × 几排的照这个排（同旧版 buildParams）
    ...(consume ? { layout: 'line', effort: 'normal' } : {}),
    ...(grid ? { grid: gridOf(grid) } : {}),
    ...(st.targets.some((t) => energyPer(st, st, t)) ? { energyByCount: true } : {}),
  };
}

/** 上报带的设置：交给后台的那份，加两样只给统计看的，都写 '1' / '0'：这一次要没要 Rust（同旧版 withRust）、是不是用圣诞模式生成的（ui/season.js） */
export const reportParams = (params, { rust, xmas }) => ({ ...params, rust: rust ? '1' : '0', xmas: xmas ? '1' : '0' });

/** 选了新目标：珍奇和氢、重氢、硫酸、有机晶体又全部默认开，上一样东西里关过的不带过来（用户 12/25「都默认开，在选了目标之后」）。再加一样目标的不动 */
export function rareAllOn(st) {
  st.rare = true;
  st.rareOff = [];
  st.gas = false;
}

/** 别的页面改了全站科技选项：onTech()（设置已经换好）；同旧版只换别人改的那几项。held() 为真时不跟：看着的是别人分享的方案 */
export function watchTech(st, onTech, held = () => false) {
  addEventListener('storage', (e) => {
    if (e.key !== TECH || held()) return;
    let was = {};
    try {
      was = JSON.parse(e.oldValue) || {};
    } catch {
      /* 以前没有 */
    }
    const now = readTech();
    const diff = Object.fromEntries(TECH_NAMES.filter((n) => n in now && JSON.stringify(now[n]) !== JSON.stringify(was[n])).map((n) => [n, now[n]]));
    if (putTech(st, diff)) onTech();
  });
}
