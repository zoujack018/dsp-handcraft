// 分享和带过来的方案：这一页的目标和设置编成 ?s= 短码（web/src/share-code.js，新旧两版同一种，老链接照样开）；
// 打开时读地址里的 ?s=（分享来的：只填好，点了「生成蓝图」才存）和 #plan=（量产计算器「生成蓝图」带过来的，web/src/handoff.js），读完从地址里去掉。
// 写法照旧版 web/src/app.js 的 sharePlan、shareHandoff、applyHandoff
import { encodeShare, decodeShare } from '../../../src/share-code.js';
import { rate3 } from '../../lib/format.js';
import { readHandoff } from '../../../src/handoff.js';
import { CHOICES, SPRAY_MODES, mergeLine, paramsOf, sprayParts, sprayValue } from './state.js';
import { consumeMode, energyCount, energyPer, launchMode, syncEnergy } from './consume.js';

export const ACID = 1116; // 硫酸
/** 一条带每分钟运几个（同旧版 BELT_PER_MIN）：一塔一物把每分钟折成几带时用 */
export const BELT_PER_MIN = { 1: 360, 2: 720, 3: 1800 };
/** 每分钟 → 几带（照传送带和物流站叠几层，同旧版 towerPerBelt；四位小数） */
export const beltsOf = (rate, st) => Math.max(0.0001, Math.round((rate / (BELT_PER_MIN[st.belt] * (Number(st.pile) || 1))) * 1e4) / 1e4);

/**
 * 一塔一物：这一样目标每分钟出多少（左栏大数字下面写在「条带子」「座物流站」旁边，用户 12/25）；别的排法给 0。
 * 几带：几带 × 一条带每分钟运的 × 站叠几层，不用等预告；满载几座：一座出多少照预告（fc，叠成几张时 rate 是一张的），还没有给 0
 */
export function towerRate(st, t, fc = null) {
  if (st.layout !== 'tower' || consumeMode(st)) return 0;
  if (st.full !== '1') return (t.belts ?? 1) * BELT_PER_MIN[st.belt] * (Number(st.pile) || 1);
  const n = t.stations ?? 1, w = fc?.tower;
  // stations 只有满载的预告才有：刚从几带切过来，手上还是上一份
  return w?.stations > 0 && w.rate > 0 && (!fc.chainItems || fc.chainItems.includes(t.id)) ? (w.rate / (w.stack || n)) * n : 0;
}

/** 点顶栏「量产计算器」带过去的目标（同旧版 goalsOut，用户 12/06）：都是每分钟产量，自己选了配方的带上配方（消耗页的阵列靠它）。fc 是现在这份预告，满载几座的产量照它，没有就照几带折 */
export function goalsOut(st, fc = null) {
  const tower = st.layout === 'tower' && !consumeMode(st);
  return st.targets.map((t) => {
    const rate = towerRate(st, t, fc) || (tower ? (t.belts ?? 1) * BELT_PER_MIN[st.belt] * (Number(st.pile) || 1) : t.rate), recipe = Number(st.recipes[t.id]);
    return { id: t.id, rate: rate3(Number(rate)), ...(energyPer(st, st, t) ? { n: energyCount(st, st, t) } : {}), ...(recipe > 0 ? { recipe } : {}) };
  }).filter((g) => g.id > 0 && g.rate > 0);
}

/** 只带这份方案的设置，设备仍用计算器自己的。gear：打开别人的分享、还没存，全站那份科技不是这一份，设备跟着方案带过去；是计算器带来的分享方案要回去时，给它带来时的设备，另写明动过哪几项。自动外供和逐道喷法只认当前工序图。 */
export function calcPlan(st, idOfName, fc, chain, gear = false) {
  const targets = goalsOut(st, fc);
  if (!targets.length) return null;
  const { ext, grid, spray, sprayMode } = sharePlan(st, idOfName);
  const recipes = { ...chain?.usedRecipes, ...st.recipes };
  for (const name of chain?.autoExt ?? fc?.autoExt ?? []) {
    const id = idOfName.get(name);
    if (id && !ext.includes(id)) ext.push(id);
  }
  const rows = st.sprayOf?.at === st.spray ? st.sprayOf : null;
  const sprayOf = chain?.sprayOf ?? rows?.of ?? {};
  const fuel = consumeMode(st) && rows?.of[recipes[targets[0].id]] === 'none' && rows.fuel;
  return { targets, ext, recipes, rare: st.rare && !st.gas, rareOff: st.rareOff, spray, sprayMode, sprayOf, grid, ...fuel, ...(gear ? { shared: 1, belt: st.belt, assembler: st.assembler, smelter: st.smelter, chemical: st.chemical, lab: st.lab } : null), ...(gear && gear !== true ? { back: GEAR.filter((k) => gear[k] != null && String(gear[k]) !== String(st[k])) } : null) };
}
const GEAR = ['belt', 'assembler', 'smelter', 'chemical', 'lab'];

/** 「分享」链接带的方案（同旧版 sharePlan）；一样目标都没有给 null。aspect：去旧版时带上旧版自己存着的长宽比（新版没有这一项），分享的不带。
 *  acid：这条线的硫酸是默认从外面送来的，写进外部供应。旧版和 5.0.1 以前的链接硫酸默认在产线里做，链接里写着才算外部供应（applyLink） */
export function sharePlan(st, idOfName, aspect = '', acid = false) {
  // 照交给后台的排法和数量。消耗页可能还记着上次的一塔一物，这次用不上。
  const p = paramsOf(st), tower = p.layout === 'tower', full = p.full === '1';
  const targets = st.targets.map((t, i) => ({ id: t.id, rate: tower ? t.rate : p.targets[i].rate, ...(tower ? { [full ? 'stations' : 'belts']: p.targets[i].rate } : {}) }));
  if (!targets.length) return null;
  // 增产剂：spray 照老写法（等级，全加速带 |speed；share-code.js 只认这两种），喷法写在 sprayMode
  const sp = sprayParts(st.spray);
  return {
    targets, ext: [...new Set([...st.ext.map((n) => idOfName.get(n)).filter(Boolean), ...(acid ? [ACID] : [])])], recipes: { ...st.recipes },
    smelter: st.smelter, assembler: st.assembler, chemical: st.chemical, lab: st.lab, belt: st.belt, sorter: st.sorter, pile: st.pile, pilertech: st.pilertech,
    labstack: st.labstack, power: st.power, station: st.station, spray: sp.mode === 'speed' && sp.level ? `${sp.level}|speed` : String(sp.level), sprayMode: sp.mode,
    beltless: p.layout === 'flat', tower, full, effort: st.effort, lat: p.lat, grid: p.grid ?? null, aspect, warper: st.warper, beacon: st.beacon,
    fracengine: st.fracengine, piler: st.piler, fold: st.fold, extra: st.extra, rare: st.rare, rareOff: st.rareOff.filter((id) => id !== ACID), autoSorter: st.autoSorter,
  };
}
/** 短码（编不出、太长给 null，分享这一页的干净地址） */
export function shareCode(st, idOfName, aspect, acid) {
  const p = sharePlan(st, idOfName, aspect, acid);
  return p ? encodeShare(p) : null;
}

/** 地址里带来的方案：#plan= 为准（同时有 ?s= 也拿掉）；读不出来的当没有。读完从地址里去掉，刷新不再填 */
export function takeLink(loc = location) {
  const params = new URLSearchParams(loc.search);
  let h = null;
  if (params.has('s')) {
    const p = decodeShare(params.get('s'));
    h = p ? readHandoff(`#plan=${encodeURIComponent(JSON.stringify(p))}`) : null;
    if (h) h.more = { pilertech: p.pilertech, warper: p.warper, beacon: p.beacon, fracengine: p.fracengine, piler: p.piler, fold: p.fold, extra: p.extra, grid: p.grid, lumino: p.lumino, wind: p.wind };
    params.delete('s');
  }
  const plan = readHandoff(loc.hash);
  if (plan) h = plan;
  if (h || loc.search.includes('s=') || plan) history.replaceState(null, '', loc.pathname + (params.toString() ? `?${params}` : ''));
  return h;
}

/** 带过来的方案放进设置（同旧版 applyHandoff）；byId 物品表（外部供应带的是物品编号，这边存名字）。返回认不出的目标几个 */
export function applyLink(st, h, byId) {
  const known = h.targets.filter((t) => byId.has(t.id));
  if (known.length) {
    st.targets = known.map((t) => ({ ...t }));
    if (h.more?.grid) Object.assign(st.targets[0], h.more.grid);
    st.sel = 0;
  }
  st.recipes = { ...h.recipes };
  if (h.grid && known.length === 1 && launchMode(st, known[0])) Object.assign(st.targets[0], h.grid);
  st.ext = h.ext.map((id) => byId.get(id)?.name).filter(Boolean);
  for (const [k, v] of Object.entries(h.options ?? {})) if (CHOICES[k]?.includes(String(v))) st[k] = String(v);
  // 增产剂：等级和喷法分开带（设备最少、用电最少、只喷最后一道只写在 sprayMode）。不喷的方案不动这边记着的喷法（同旧版）
  if (h.options?.spray != null) {
    const { level, mode } = sprayParts(h.options.spray);
    if (level) st.sprayWay = SPRAY_MODES.includes(h.sprayMode) ? h.sprayMode : mode;
    st.spray = sprayValue(level, st.sprayWay);
  }
  // 阵列只排目标这一道，不能把做燃料时用的增产剂算到阵列上。
  const off = known.length === 1 && consumeMode(st) && h.sprayOf?.[st.recipes[known[0].id]] === 'none';
  const fuel = off ? { spray: h.options?.spray, sprayMode: h.sprayMode } : null;
  if (off) st.spray = '0';
  st.sprayOf = h.sprayOf ? { at: st.spray, of: { ...h.sprayOf }, manual: h.manualSpray, fuel } : null; // 计算器带来的逐行喷法：只管这次打开、增产剂没改过（paramsOf）
  if (h.share || h.settings?.autoSorter != null) st.autoSorter = h.settings?.autoSorter ?? null;
  if (h.labstack) st.labstack = Math.min(15, Math.max(1, Math.round(h.labstack)));
  for (const k of ['power', 'station', 'effort', 'lat']) if (h.settings?.[k] != null && CHOICES[k].includes(h.settings[k])) st[k] = h.settings[k];
  st.full = h.tower && h.settings?.full === '1' ? '1' : '0';
  if (h.rare != null) {
    st.rare = h.rare;
    st.rareOff = [...new Set([...(h.rareOff ?? []), ...(h.ext.includes(ACID) ? [] : [ACID])])];
  }
  if (h.more) for (const k of ['pilertech', 'warper', 'beacon', 'fracengine', 'piler', 'fold', 'extra']) if (h.more[k] != null && CHOICES[k].includes(String(h.more[k]))) st[k] = String(h.more[k]);
  st.defs = h.defs ?? null; // 计算器带来的新物品、新配方（同旧版 applyHandoff：分享来的没有，清掉）
  st.layout = h.beltless ? 'flat' : h.tower ? 'tower' : 'line';
  mergeLine(st);
  // 计算器带过来的一塔一物是每分钟：折成几带（分享链接带了几带的照它）
  if (h.tower && st.full === '0') for (const t of st.targets) if (!(t.belts > 0)) t.belts = beltsOf(t.rate, st);
  syncEnergy(st, st, false, h.more);
  return h.targets.length - known.length;
}

/**
 * 带过来的方案每样东西的配方都带了（计算器这样带）：照产线（chain）里的配方选项，和默认一样的、只有一种配方的去掉，
 * 只留真正换过的（同旧版 onChain 的 pruned；不然外部供应弹窗里都算换过）。改 st.recipes，返回去掉了几样
 */
export function pruneRecipes(st, d) {
  const choices = new Map((d?.recipes ?? []).map((r) => [r.id, r]));
  let n = 0;
  for (const k of Object.keys(st.recipes)) {
    const c = choices.get(Number(k));
    // 计算器里选的普通配方，分享后可能被珍奇配方或直接开采替代。
    if ((st.gas || st.rare) && ([1117, 1120, 1121].includes(Number(k)) || c?.alts?.some((a) => a.ore && a.main))) continue;
    if (!c || Number(c.def?.id) === Number(st.recipes[k])) {
      delete st.recipes[k];
      n++;
    }
  }
  return n;
}
