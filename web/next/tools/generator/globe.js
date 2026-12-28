// 全球（左栏「建设纬度」第三项）：六块地方，勾哪块排哪块、各选各的，这里管存和换（不碰页面；画在 globe-view.js，排图的队伍在 globe-run.js）。
// 做法：选中的那块就放在 st 里，页面别处照改一份普通目标那样改它；换一块时先收回 st.globe.plots，再把那一块放上来。
// 每块自己的：目标、外部供应、配方、珍奇；科技、搜索力度这些几块共用。没勾的也留着自己那份，再勾上还是原来的样子（st.globe.on 是勾上的几块）。离开全球，进来之前的那份目标放回来。设计见 docs/globe.md
import { rateAt } from '../../../../src/planet/fill.js';
import { PLOTS, PLOT_ARRAYS, PLOT_KEYS, arrayFits, plotOf } from '../../../../src/planet/plots.js';
import { consumeMode, launchMode } from './consume.js';

const OWN = ['targets', 'sel', 'ext', 'recipes', 'rare', 'rareOff'];
const own = (s) => structuredClone(Object.fromEntries(OWN.map((k) => [k, s[k]])));
/** 极地默认放人造恒星（反物质燃料棒）：那里放不下产线 */
const STAR = { id: 2210, recipe: 9322 };

/**
 * 全球里人造恒星写几座，不写 MW（用户 12/27）。目标里存的还是 MW，和消耗页一样：starMW 是一座满负荷多少 MW（不是人造恒星阵列的回 0），
 * 奇异湮灭燃料棒、增产剂会让它变大（同 src/launch/fuel.js 的 perUnit，测试里对着算）。d 是那块地方自己的一份，燃料在它的 recipes 里
 */
export const starMW = (st, d, t) => (t.id === STAR.id && launchMode({ recipes: d.recipes }, t)
  ? 72 * (Number(d.recipes[t.id]) === 9323 ? 2 : 1) * [1, 1.25, 1.5, 2][Number(String(st.spray ?? 0).split('|')[0]) || 0] : 0);
export const starCount = (st, d, t) => Math.max(1, Math.round(t.rate / starMW(st, d, t)));
/** 自己填了几座：记在 n 里，换燃料、换增产剂时还是这么多座 */
export function setStars(st, t, n) {
  t.n = Math.max(1, Math.round(n));
  t.rate = t.n * starMW(st, st, t);
}
/** 改了设置以后，填过几座的照新的一座多少 MW 重算 */
export function keepStars(st) {
  if (!globeOn(st)) return;
  for (const d of [st, ...Object.values(st.globe.plots)]) for (const t of d?.targets ?? []) if (t.n && starMW(st, d, t)) t.rate = t.n * starMW(st, d, t);
}

export const globeOn = (st) => st.lat === 'globe' && !!st.globe;

/** 只有全球有的两样：fill 填到最多的几成（null 拉满，0 是自己填的数）、mix 几样的比例（自己填过数再拖着调时记下） */
const FRESH_FILL = { fill: null, mix: null };
const fills = ({ fill, mix }) => ({ fill, mix });
/** 头一次进来先勾这一块：铺满一整颗星，玩家的电脑带不动（用户 12/27 实测 CPU 一直在 91%） */
const FIRST = 'nequator';
/** 拖到最左头：最多的 1%。产线停在后台说的最少几成（再少就用不着切块，不接）。不要哪块就把它的勾去掉 */
const LEAST = 0.01;
/** 现在选中的那块（在 st 里） */
const live = (st) => ({ ...own(st), ...structuredClone(fills(st.globe)) });
/** 填几成，默认拉满；0 是自己填的数 */
export const fillOf = (d) => d.fill ?? 1;
/** 两块是不是选得一样：自动填的数不比，选中哪一样也不比 */
const gist = ({ sel, targets, ...d }) => JSON.stringify({ ...d, targets: targets.map((t) => (d.fill === 0 ? [t.id, t.rate] : t.id)) });

/** 收回去。南边和北边选得一样的记成 null（跟北边，北边改了它跟着改） */
function stash(st) {
  const g = st.globe, now = live(st), { twin } = plotOf(g.at);
  g.plots[g.at] = twin && gist(now) === gist(g.plots[twin]) ? null : now;
}
function put(st, d) {
  Object.assign(st, own(d));
  st.sel = Math.min(st.sel, st.targets.length - 1);
}
/** 一块现在的样子（跟北边的给北边那份） */
export function plotData(st, key) {
  const g = st.globe, { twin } = plotOf(key);
  if (key === g.at) return live(st);
  return g.plots[key] ?? plotData(st, twin);
}
/** 六块，从北到南：{ key, name, data, on 勾没勾, same 是不是跟着北边 } */
export const plotList = (st) => PLOTS.map((p) => {
  const data = plotData(st, p.key);
  return { ...p, data, on: st.globe.on.includes(p.key), same: !!p.twin && gist(data) === gist(plotData(st, p.twin)) };
});
/** 勾上的几块 */
export const picked = (st) => plotList(st).filter((p) => p.on);

/** 换到全球。第一次：只勾赤道北侧；赤道和高纬度都做现在这几样，两极放人造恒星，南边跟北边 */
export function enter(st, fallback) {
  const home = own(st);
  if (!st.globe?.plots) {
    const line = consumeMode(home) ? { ...home, targets: fallback, sel: 0, recipes: {} } : home; // 正看着一张阵列的：产线那几块用默认的目标
    st.globe = { on: [FIRST], plots: {
      npole: { targets: [{ id: STAR.id, rate: 1000 }], sel: 0, ext: [], recipes: { [STAR.id]: STAR.recipe }, rare: true, rareOff: [], ...FRESH_FILL },
      north: { ...structuredClone(line), ...FRESH_FILL },
      nequator: { ...structuredClone(line), ...FRESH_FILL },
      sequator: null, south: null, spole: null,
    } };
  }
  Object.assign(st.globe, { home, from: { lat: st.lat, layout: st.layout }, at: null });
  st.lat = 'globe';
  st.layout = 'line';
  load(st, st.globe.on.includes(FIRST) ? FIRST : st.globe.on[0] ?? FIRST);
}
function load(st, key) {
  const d = plotData({ ...st, globe: { ...st.globe, at: null } }, key);
  put(st, d);
  Object.assign(st.globe, { at: key, ...fills(d) });
}
export function select(st, key) {
  if (!PLOT_KEYS.includes(key) || key === st.globe.at) return;
  stash(st);
  load(st, key);
}
/** 勾上一块，或者把勾去掉。勾上的就选中它；去掉的是正选着的，换到还勾着的第一块 */
export function tick(st, key) {
  const g = st.globe, add = !g.on.includes(key);
  g.on = PLOT_KEYS.filter((k) => (k === key ? add : g.on.includes(k)));
  if (add) select(st, key);
  else if (g.at === key && g.on.length) select(st, g.on[0]);
}
/** 离开全球：目标、纬度、排列方案都回到进来之前；几块地方留着，下次再进来还在 */
export function leave(st) {
  stash(st);
  if (st.globe.home) put(st, st.globe.home); // 存档里这一份坏了的：留着现在这块的
  Object.assign(st, st.globe.from);
  st.globe.home = null;
}
/** 选中那块放不放得下产线、哪几种阵列（物品面板照它灰掉） */
export const lineOk = (st) => !!plotOf(st.globe.at).lat;
export const arrayOk = (st, id) => arrayFits(st.globe.at, id);
/** 点不了的写为什么 */
export const arrayWhy = (id) => (PLOT_ARRAYS.includes(id) ? '这一块地方放不下' : '全球里不能放');
/** 换了东西：产量重新拉满 */
export const refill = (st) => { if (globeOn(st)) Object.assign(st.globe, FRESH_FILL); };
/** 自己填了数：不再自动填 */
export const ownRate = (st) => { if (globeOn(st)) Object.assign(st.globe, { fill: 0, mix: null }); };
/** 不照自己填的数了，改填几成：几样之间的比例留着 */
function keepMix(st) {
  if (st.globe.fill === 0 && st.targets.length > 1) st.globe.mix = st.targets.map((t) => t.rate);
}
/** 南边改回和北边一样 */
export function sameAsTwin(st) {
  const d = plotData(st, plotOf(st.globe.at).twin);
  put(st, d);
  Object.assign(st.globe, fills(d));
}
/** 拉到最多的几成。产量照后台上次说的最多先填上，松手后再问 */
export function slide(st, fill, plan) {
  const g = st.globe;
  keepMix(st);
  for (const t of st.targets) delete t.n;
  const r = plan?.plots?.[g.at];
  g.fill = fill < 1 ? Math.max(r?.least ?? LEAST, fill) : null;
  st.targets.forEach((t, i) => { if (r?.most?.[i] > 0 && r.ids[i] === t.id) t.rate = +rateAt(r.most[i], fillOf(g), r.per).toFixed(1); });
}
/** 在图示上拖之前记一份：拖回原处、手机上其实是要滚动的，照它放回去。undo() 放回去，same() 是不是没变 */
export function holdRates(st) {
  const now = () => JSON.stringify([fills(st.globe), st.targets.map((t) => [t.rate, t.n ?? null])]), was = now();
  return {
    same: () => now() === was,
    undo() {
      const [f, rates] = JSON.parse(was);
      Object.assign(st.globe, f);
      st.targets.forEach((t, i) => {
        t.rate = rates[i][0];
        if (rates[i][1]) t.n = rates[i][1]; // 填过几座人造恒星的，拖的时候去掉了
      });
    },
  };
}
/** 一块用了几成（1 是最多）：自己填的照后台说的最多比；还不知道最多是多少的照要填的几成 */
export function usedOf(d, r) {
  if (d.fill !== 0) return fillOf(d);
  const part = d.targets.map((t, i) => (r?.most?.[i] > 0 && r.ids[i] === t.id ? t.rate / r.most[i] : 0));
  return Math.max(...part);
}
/** over 过了最多（只有自己填的数会），平常是空的 */
export const toneOf = (used) => (used > 1.0005 ? 'over' : '');
/** 一块的产量改写：rateOf(第几样, 那一样) 给新的数，不给的不动；自己填的数不改。跟北边的没有自己的一份，写进北边那份（只勾了南边时，北边没人写） */
function writeRates(st, key, rateOf) {
  const g = st.globe, mine = (k) => (k === g.at ? { targets: st.targets, fill: g.fill } : g.plots[k] ?? mine(plotOf(k).twin)), d = mine(key);
  if (d.fill === 0) return;
  d.targets.forEach((t, i) => { const v = rateOf(t, i); if (v > 0) t.rate = +v.toFixed(1); });
}
/** 自己填的数就是最多：后台照拉满的排，这边也改记成拉满（几样之间的比例留着）。跟北边的写进北边那份 */
function toFull(st, key) {
  const g = st.globe, k = key === g.at || g.plots[key] ? key : plotOf(key).twin, d = k === g.at ? g : g.plots[k], targets = k === g.at ? st.targets : d.targets;
  if (d.fill === 0) Object.assign(d, { fill: null, mix: targets.length > 1 ? targets.map((t) => t.rate) : null });
}
/** 把后台算好的产量写回各块 */
export function takeRates(st, plan) {
  for (const [key, r] of Object.entries(plan?.plots ?? {})) if (r.full && !r.error) toFull(st, key);
  for (const [key, r] of Object.entries(plan?.plots ?? {})) if (!r.error) writeRates(st, key, (t, i) => (r.ids[i] === t.id ? r.rates[i] : null));
}
/** 排完了：写成真做到的产量（铺满的会比先估的多一点或少一点）。made：物品编号 → 这一块一共多少。交给引擎的参数里没有它，不会因此重排 */
export const takeMade = (st, key, made) => writeRates(st, key, (t) => made.get(t.id));

/** 全球里物流站的最大充能功率默认调到最大（MW）：一块地方全靠运输船送料，平常的 60 充不过来（用户 12/27 进游戏看的）。玩家自己改过的照他的 */
const CHARGE = 300;
const prefsOf = ({ stationPrefs: p }) => ({ ...p, station: { workEnergyPerTick: CHARGE, ...p?.station } });
/** 一块地方当一份普通的设置（paramsOf 用）。极地没有产线，照高纬度给，阵列另带纬度带 */
export function plotState(st, key) {
  return { ...st, ...own(plotData(st, key)), lat: plotOf(key).lat ?? 'high', layout: 'line', stationPrefs: prefsOf(st), globe: null };
}

/** 存的时候：选中的那块也收一份。返回能存的样子 */
export function globeOut(st) {
  if (!st.globe) return null;
  if (!globeOn(st)) return st.globe;
  const g = { ...st.globe, plots: { ...st.globe.plots } };
  stash({ ...st, globe: g });
  return g;
}
/** 读回来理一遍：goals 是 state.js 理目标的那一步，认不出的整份不要 */
export function globeIn(g, goals) {
  if (!g?.plots || !PLOT_KEYS.every((k) => k in g.plots)) return null;
  const list = (x) => (Array.isArray(x) ? x : []), one = (d) => {
    const targets = goals(d?.targets), fill = Number(d?.fill) || 0;
    if (!targets.length) return null;
    const recipes = Object.fromEntries(Object.entries(d.recipes ?? {}).filter(([, v]) => Number(v) > 0));
    return { targets, sel: Math.min(Math.max(0, Number(d.sel) || 0), targets.length - 1), ext: list(d.ext).filter((x) => typeof x === 'string'), recipes, rare: d.rare !== false, rareOff: list(d.rareOff).map(Number).filter((n) => n > 0),
      fill: d.fill == null || fill >= 1 ? null : Math.max(0, fill), mix: list(d.mix).length === targets.length && d.mix.every((x) => x > 0) ? d.mix.map(Number) : null };
  };
  const plots = Object.fromEntries(PLOT_KEYS.map((k) => [k, one(g.plots[k])]));
  if (PLOTS.some((p) => !p.twin && !plots[p.key])) return null;
  const on = PLOT_KEYS.filter((k) => list(g.on).includes(k)), at = PLOT_KEYS.includes(g.at) ? g.at : on[0] ?? FIRST, now = plots[at] ?? plots[plotOf(at).twin];
  const from = { lat: g.from?.lat === 'high' ? 'high' : 'equator', layout: ['flat', 'tower'].includes(g.from?.layout) ? g.from.layout : 'line' };
  return { plots, on, at, home: one(g.home), from, ...fills(now) };
}
