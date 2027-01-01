// 网页后台（web/src/worker.js）的一段：全球。每块地方各最多做多少、要贴哪几张图、合起来的总账。
// 只算不排：排的时候页面把每张图当一份普通的活（plan）交过来。分块、铺满、总账的算法在 src/planet/，这里把它们接到切块估宽和阵列上
import { powerDemand } from '../../../src/metrics/energy.js';
import { WHOLE_SURE, WHOLE_SURE_HIGH } from '../../../src/plan/tuning-live.js';
import { capOf, evenRates, fillFactor, rateAt, ringSteps, roundDown, spreadArray } from '../../../src/planet/fill.js';
import { ledgerOf, makesOf } from '../../../src/planet/ledger.js';
import { BANDS, PLOT_LINES, startIn } from '../../../src/emit/lat-bands.js';
import { arrayFits, plotOf } from '../../../src/planet/plots.js';
import { bandZone } from '../../../src/launch/latitude.js';
import { sprayOf } from '../line-tech.js';
import { bigForecast, cutWorth } from './big.js';
import { goalsOf, withSprayWays } from './goals.js';
import { launchEnergy } from './launch.js';
import { ringKey } from './lazy.js';
import { PHOTON, fuelPick, launchFeed, launchOptions, makeArray, makeRing } from './launchers.js';
import { lineInput, plannedCalc, zoneOf } from './params.js';
import { needSay } from '../big-note.js';
import { NO_ENGINE, bigCut, bigReason, machinesIn } from './planet.js';
import { hub } from './state.js';

const PRO = [0, 1141, 1142, 1143];
/** 还没排，分拣器按每台工厂几个估，总账的用电才对得上（12/27 赤道、高纬度各一张白糖都是 2.16） */
const SORTERS_EACH = 2.16;

/** 算过的几块记着：改一块时别的几块不用重算 */
const memo = new Map();
function once(key, make) {
  if (!memo.has(key)) {
    memo.set(key, make());
    if (memo.size > 24) memo.delete(memo.keys().next().value);
  }
  return memo.get(key);
}

/**
 * plots：勾上的几块 [{ key 哪一块, params 这一块的参数（同预告）, fill 填到上限的几成，0 是照玩家写的数, mix 几样的比例照 params 里写的, most 照这份设置真排过、各样最多做到多少（没排过的不给，照估的） }]。
 * 返回 { plots: { [key]: plotPlan 的结果 }, ledger }
 */
export function globe(plots) {
  const out = {}, asks = {};
  for (const { key, params, fill, mix = false, most = null } of plots) {
    const { lat, bands } = plotOf(key);
    asks[key] = JSON.stringify([lat, bands, fill, mix, most, params, hub.bench?.ms ?? 0, hub.engineWant]); // 测完这台电脑多快，预计几秒要重算；引擎没下下来，产线就排不了
    out[key] = once(asks[key], () => {
      try {
        return plotPlan(key, withSprayWays(params), fill, mix, most);
      } catch (e) {
        if (e.partsFailed) throw e; // 那块代码没下下来：整份重问
        return { error: e.message };
      }
    });
  }
  const swap = asks.nequator && asks.sequator && once(`两侧${asks.nequator}${asks.sequator}`, () => sidesApart(out, plots));
  if (swap) out[swap.key] = swap.plan;
  return { plots: out, ledger: ledgerOf(Object.values(out).filter((x) => !x.error)) };
}

/**
 * 赤道两侧都放阵列：接收站、炮塔这些的站挨着赤道，两边的站要隔 29 米，张数不凑巧（6 张对 7 张）时怎么转都有两座挨着。
 * 给一侧换个张数，从少得最少的试起。返回 { key, plan }；本来就错得开的、换不了的是 null
 */
function sidesApart(out, plots) {
  const sides = ['nequator', 'sequator'].map((key) => ({ key, plan: out[key], q: plots.find((q) => q.key === key) }));
  if (!sides.every(({ plan }) => plan.dock) || docksClear(sides[0].plan.dock, sides[1].plan.dock)) return null;
  const tries = sides.flatMap(({ key, plan, q }, i) => plan.others.map((cap) => ({ key, q, cap, other: sides[1 - i].plan.dock, less: (cap.n * cap.times * cap.per) / plan.most[0] })));
  for (const { key, q, cap, other } of tries.sort((a, b) => b.less - a.less)) {
    const p = withSprayWays(q.params), { targets, frac } = goalsOf(p), plan = arrayPlot(key, p, frac.ej.goal, targets, q.fill, cap);
    if (!plan.error && docksClear(plan.dock, other)) return { key, plan };
  }
  return null;
}
/** 两侧的站错不错得开：dock 是 { row 站在离赤道第几行, n 一圈几张, around 最多几张, w 一张几格宽 }。照 src/planet/join.js 转圈、换间隔的办法只看站 */
function docksClear(a, b) {
  const far = 23.3 ** 2 - (a.row + b.row) ** 2, need = Math.sqrt(far); // 29 米是 23.05 格
  if (!(far > 0)) return true;
  const ways = ({ n, around, w }) => {
    const gap = Math.floor(1000 / around), most = Math.floor((1000 - w) / Math.max(1, n - 1)), least = Math.min(w, gap), out = [n < around && n > 1 ? Math.floor(1000 / n) : gap];
    if (n > 2) for (let g = most; g >= least; g -= Math.max(1, Math.floor((most - least) / 12))) if (1000 - (n - 1) * g >= w) out.push(g);
    return out;
  };
  const apart = (d) => Math.min(d, 1000 - d) >= need;
  for (const g of ways(a).slice(0, 2)) for (const h of ways(b)) for (let turn = 0; turn < 1000; turn++) {
    let ok = true;
    for (let i = 0; ok && i < a.n; i++) for (let j = 0; ok && j < b.n; j++) ok = apart((((turn + j * h - i * g) % 1000) + 1000) % 1000);
    if (ok) return true;
  }
  return false;
}

/**
 * 产线用上整条带（赤道一侧 80 行，高纬度三条），见 worker/whole.js。拉满的（grow）排到正好铺满一圈，真做到的产量在排完的结果里：
 * filled、ledger、place 照它换掉这里估的
 *
 * 一块地方：rates 各样每分钟多少（阵列照它的单位），most 各样最多多少（几样一起时照现在的比例放大），least 产线最少拉到几成（再少就用不着切块，不接），per 阵列一台多少，
 * sheets 要贴的图 [{ targets 这张的目标, band 贴在哪条纬度带（阵列才有）, n 几台, times 贴几次, place 摆在哪, more 另外交给引擎的参数（docs/globe.md「拼成一张」）}]，
 * makes、needs、use、gen 见 src/planet/ledger.js；seconds 大约排几秒；rings 极地才有：几台填几圈（src/planet/fill.js 的 ringSteps）
 */
function plotPlan(key, p, fill, mix, known) {
  const { targets, frac } = goalsOf(p);
  if (frac.ej.goal) return arrayPlot(key, p, frac.ej.goal, targets, fill);
  if (!plotOf(key).lat) return { error: '极地放不下产线，只能放阵列。' };
  if (frac.on && frac.isGoal) return { error: '全球里还不能放分馏塔阵列。' };
  return linePlot(p, targets, frac, fill, mix, known);
}

/**
 * 产线太小、整条排得动的不接（用户 12/27：「如果线太小了，不用分成区块排，那就拒绝这种请求」）。标准和平常的大图是同一个（big.js 的 cutWorth）。
 * 回最少要拉到几成，照整百分数，和画布上拖的一样；铺满了也用不着切的不拦，回最小那一档
 */
const STEPS = 100;
function leastOf(p, targets, frac, most) {
  const plain = { ...p, whole: undefined, orient: undefined, aspect: undefined };
  const enough = (n) => {
    const some = targets.map((t, i) => ({ target: t.target, rate: rateAt(most[i], n / STEPS) }));
    return cutWorth({ ...plain, targets: some }, some, frac);
  };
  if (!enough(STEPS)) return 1 / STEPS;
  let lo = 0, hi = STEPS;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (enough(mid)) hi = mid;
    else lo = mid;
  }
  return hi / STEPS;
}

/** 占满这几条带的一张图摆在哪（docs/globe.md「拼成一张」） */
const placeOf = (bands, around = 1) => ({ bands, rows: [startIn(bands[0])], around });

/** 高纬度估的「最多」再往上看几倍（从大到小试，头一个放得下的就是）。只多半成的不算：在估法的误差里，试过，有的反而少做 7% */
const FURTHER = [1.3, 1.25, 1.2, 1.15, 1.1];
/** 照玩家写的数排：超出最多几倍就不用试了 */
const LOTS = 2;
function linePlot(q, targets, frac, fill, mix, known) {
  if (hub.engineWant !== 'rust') return { error: NO_ENGINE };
  const why = bigReason(q), p = { ...q, whole: '1' }, high = zoneOf(p) === 'high';
  if (why) return { error: needSay('全球的产线', why) };
  const sure = high ? WHOLE_SURE_HIGH : WHOLE_SURE;
  const withRates = (rates) => ({ ...p, targets: targets.map((t, i) => ({ target: t.target, rate: rates[i] })) });
  /** 这组产量乘几倍正好铺满。先照原样切一次：排不了的（要原油精炼厂这类）在这里报原因 */
  const grow = (base, one = null) => {
    const at = (k) => (one == null ? withRates(base.map((r) => r * k)) : { ...p, targets: [{ target: targets[one].target, rate: base[one] * k }] });
    bigCut(at(1));
    return fillFactor((k) => bigCut(at(k)).full, sure);
  };
  /** 高纬度一份就是一圈的好几成，产量一变切法就变，占地忽多忽少：找到的第一个「正好铺满」上面常常还有放得下的，再往上看几档，取最大的。取成两位以后也得放得下：差一点切法又变了 */
  const further = (base, k) => {
    const fits = (rates) => bigCut(withRates(rates)).full <= sure;
    return (k && FURTHER.map((f) => k * f).find((x) => fits(base.map((r) => r * x)) && fits(base.map((r) => roundDown(r * x))))) || k;
  };
  const rough = targets.map((t) => (t.rate > 0 ? t.rate : 60));
  let base = rough;
  if (fill && !mix && targets.length > 1) base = evenRates(rough.map((r, i) => r * grow(rough, i))).map((r, i) => r || rough[i]); // 没定过比例：每样分一样大的地
  base = base.map((r) => (r * 60) / base[0]); // 从同一个数算起：玩家填多少都得出同一个「最多」
  const k = high ? further(base, grow(base)) : grow(base);
  if (fill && !k) return { error: '要做的东西太多，这一块放不下。少做几样。' };
  const most = known?.length === base.length && fill !== 1 ? known : base.map((r) => roundDown(r * k)); // 拉满的从估的量排起，排到铺满为止
  const rates = fill ? most.map((m) => rateAt(m, fill)) : rough, least = leastOf(p, targets, frac, most);
  // 自己填的数差不多就是最多：照拉满的排，照填的死数排常常差一点放不下。full 告诉页面改记成拉满
  if (!fill && rates.every((r, i) => r >= most[i] * 0.99 && r <= most[i] * 1.0005)) return { ...linePlot(q, targets, frac, 1, true, null), full: true };
  if (rates.some((r, i) => r > most[i] * LOTS)) return { error: '这里放不下。', rates, most, least, ids: targets.map((t) => t.target) }; // 差得太远的不往下算：填十一位数要切几十秒
  if (rates.every((r, i) => r < rateAt(most[i], least) - 1e-9)) {
    const few = targets.length > 1 ? `最少拉到 ${Math.round(least * 100)}%` : `最少 ${rateAt(most[0], least)}`;
    return { error: `产量太小，${few}。要这么少，用「${high ? '高纬度' : '赤道'}」直接生成。`, small: true, rates, most, least, ids: targets.map((t) => t.target) };
  }
  const more = { whole: '1', big: '1', ...(fill === 1 ? { grow: '1' } : null) };
  const real = { ...withRates(rates), ...more };
  const calc = plannedCalc(lineInput(real, real.targets, frac), real);
  const n = machinesIn(calc);
  const e = powerDemand(calc, { sorters: Math.round(n * SORTERS_EACH) }, { sorter: Number(p.sorter) });
  return {
    kind: 'line', rates, most, least, ids: targets.map((t) => t.target),
    sheets: [{ targets: real.targets, times: 1, n, place: placeOf(high ? [1, 2, 3] : [0]), more }],
    makes: makesOf(calc),
    needs: [...calc.raw.map((r) => ({ item: r.itemId, rate: r.rate })), ...(calc.spray ? [{ item: PRO[calc.spray.level], rate: calc.spray.rate }] : [])],
    use: e.work + e.sprayExtra, gen: 0,
    seconds: bigForecast(real).seconds ?? 0,
  };
}

/** 一条纬度带里一张图最多几台（每台 per 这么多）、那条带里能摆几张；一台都放不下是 null */
function bandCap(L, p, band) {
  // 能量枢纽最北那排是分流器，南北多伸半格：挨着分界的那条带空一行，不伸到隔壁块去
  const q = { ...p, band }, zone = bandZone(band), tall = zone.rows - (L.id === 2209 && PLOT_LINES.includes(BANDS[band].hi) ? 1 : 0);
  const sheet = (rate, wide = zone.cells) => {
    try {
      const r = makeArray(L, rate, wide < zone.cells ? { ...q, wide } : q);
      return r.copies === 1 && r.width <= wide && r.height <= tall ? r : null;
    } catch (e) {
      if (e.partsFailed) throw e; // 那块代码没下下来：整份重问
      return null; // 这条带放不下
    }
  };
  let best = sheet(1e-3);
  if (!best) return null;
  const per = totalOf(L, best) / L.count(best);
  /** 试 n 台：摆得下是 true，比现在多就换上 */
  const holds = (n) => {
    const r = sheet(askFor(L, n, per));
    if (r && L.count(r) > L.count(best)) best = r;
    return !!r;
  };
  let lo = L.count(best), hi = lo * 2;
  while (holds(hi) && hi < MOST_UNITS) [lo, hi] = [hi, hi * 2];
  while (hi - lo > Math.max(1, lo * 0.01)) {
    const mid = Math.ceil((lo + hi) / 2);
    if (holds(mid)) lo = mid;
    else hi = mid;
  }
  // 并排贴的中间空一格；矮的上下能叠几排
  const capped = (r, wide = null) => {
    const around = Math.floor((zone.cells + 1) / (r.width + 1)), stack = Math.floor((zone.rows + 1) / (r.height + 1));
    return { band, per, best: r, n: L.count(r), around, times: around * stack, ...(wide ? { more: { wide } } : null) };
  };
  // 单张最大的那种常常摆不满一圈（剩的宽度放不下又一张）：一圈多摆一张、每张窄一点，挑加起来最多的。多一张就多一座站，多不到 1% 的不换
  let top = capped(best);
  const tried = [top];
  for (let k = top.around + 1, worse = 0; worse < 4 && zone.cells / k >= NARROWEST; k++) {
    const wide = Math.floor((zone.cells + 1) / k) - 1;
    let r = null, a = 0, b = L.count(best) + 1;
    while (b - a > Math.max(1, a * 0.005)) {
      const mid = Math.ceil((a + b) / 2), got = sheet(askFor(L, mid, per), wide);
      if (got && L.count(got) >= mid) [r, a] = [got, L.count(got)];
      else b = mid;
    }
    const cap = r && capped(r, wide);
    if (cap) tried.push(cap);
    if (cap && cap.n * cap.times > top.n * top.times * 1.01) [top, worse] = [cap, 0];
    else worse++;
  }
  // 别的切法留着张数和宽度，赤道两侧的站错不开时换着用（sidesApart）；图不留，用到再排
  return { ...top, others: tried.filter((c) => c !== top).map(({ best: _, ...c }) => c) };
}
const WIND = 2203;
const NARROWEST = 40; // 一张图最窄几格：再窄全是站和站口
const LESS = 0.9999; // 照台数反推的量少要一点点，免得算出来多一台
/** 要 n 台该填多少：照台数要的直接填台数（上万台时少要一点点就少一台） */
const askFor = (L, n, per) => (L.unit ? n : n * per * LESS);
const MOST_UNITS = 20000;
/** 绕着纬线排的要 want 台：先少贴几张，一张一样多；一张里少放的是最靠北的几圈 */
function ringSheets(L, p, want, cap) {
  const times = Math.ceil(want / cap.n), n = Math.ceil(want / times), more = { ring: cap.ring };
  const r = n === cap.n ? cap.best : makeArray(L, askFor(L, n, cap.per), { ...p, ...more });
  return [{ band: cap.band, times, rows: 1, r, more, place: placeOf(r.ring.bands, cap.around) }];
}
/** 一张阵列一共多少：MW、每分钟几个；蓄电器、炮塔这些照台数要的就是台数 */
const totalOf = (L, r) => (L.unit ? L.count(r) : r.avgMW ?? L.count(r) * r.per);

/** 绕着纬线一圈圈排的（src/launch/ring.js）能用哪几条纬度带：极冠一直排到极点，别的两块就是自己那几条 */
const ringBands = (key) => (plotOf(key).lat ? plotOf(key).bands : BANDS.flatMap((b, i) => (b.lo > PLOT_LINES.at(-1) ? [i] : [])));
/**
 * 一块地方铺满是哪几张图、各多少台：先试绕着纬线排的，一张跨好几条带；这种机器排不了的、没有老排法多的，照旧一条带一张。
 * 宽的带在前，每样同 bandCap；绕着纬线排的另有 place、more（docs/globe.md 的约定）
 */
function capsOf(key, p, L) {
  // 风力涡轮机要隔开 10.5 米：极地最北那两条带再放一排，会和隔壁带的挨得太近（拼的时候各张不看彼此）
  const bands = plotOf(key).bands.filter((b) => L.id !== WIND || b < 6), rings = ringBands(key);
  // 只看这几样，拖产量、改别的设置不用重算；南北两边一样的也只算一遍
  return once(JSON.stringify(['caps', L.id, bands, launchOptions(p), L.fuels ? fuelPick(L.id, p) : 0, p.recipes?.[L.id] ?? 0]), () => {
    const g = makeRing(L, p, rings), ring = g && { band: g.r.ring.bands[0], per: g.r.per, best: g.r, n: L.count(g.r), around: g.k, times: g.k, ring: ringKey(rings, g.k, g.chain) };
    if (ring && g.total >= g.room * 0.8) return [ring]; // 和圈上的位差不多：一条带一张的老排法多不过它
    const caps = bands.map((band) => bandCap(L, p, band)).filter(Boolean);
    return ring && capOf([ring]) >= capOf(caps) ? [ring] : caps;
  });
}

/** 一张阵列里每台机器在哪一圈，照带子走过的先后 */
const rowsIn = (L, r) => r.bp.buildings.filter((b) => b.itemId === L.id).map((b) => `${b.areaIndex} ${Math.round(b.localOffset[0].y * 10)}`);

function arrayPlot(key, p, L, targets, fill, cut = null) {
  if (targets.length > 1) return { error: `${L.array}单独铺一块地方，这里只能选它一样。` };
  if (!arrayFits(key, L.id)) return { error: `${L.name}这里放不下。` };
  const caps = cut ? [cut] : capsOf(key, p, L);
  if (!caps.length) return { error: `${L.name}这里放不下。` };
  const per = caps[0].per, all = capOf(caps);
  const want = fill ? Math.max(1, Math.round(all * fill)) : Math.max(1, Math.ceil(targets[0].rate / per - 1e-6));
  if (want > all) return { error: `这里最多 ${Math.floor(all * per)}。`, rates: [want * per], most: [all * per], per, ids: [L.id] };
  const made = caps[0].ring ? ringSheets(L, p, want, caps[0]) : spreadArray(want, caps).sheets.map((s) => {
    const cap = caps.find((c) => c.band === s.band);
    return { ...s, rows: Math.ceil(s.times / cap.around), more: cap.more, r: s.n === cap.n && cap.best ? cap.best : makeArray(L, askFor(L, s.n, per), { ...p, band: s.band, ...cap.more }) };
  });
  const sum = (f) => made.reduce((x, s) => x + f(s.r) * s.times, 0);
  const total = sum((r) => totalOf(L, r));
  // 赤道一侧只有一条带、一种图：站在离赤道第几行、一圈几张
  const s0 = made[0], st = caps[0].band === 0 && s0.r.bp.buildings.find((b) => b.itemId === 2103 || b.itemId === 2104);
  const dock = st ? { row: 1 + (s0.place ? 0 : Math.floor((80 - s0.r.height) / 2)) + st.localOffset[0].y, n: s0.times, around: caps[0].around, w: s0.r.width } : null;
  const feed = launchFeed(L, made[0].r);
  const rings = plotOf(key).lat ? null : ringSteps(caps.map((c) => ({ ...c, rows: rowsIn(L, c.best) })));
  return {
    kind: 'array', rates: [fill ? want * per : targets[0].rate], most: [all * per], per, ids: [L.id],
    sheets: made.map(({ r, band, times, rows, place = null, more = {} }) => ({ targets: [{ target: L.id, rate: totalOf(L, r) * (L.unit ? 1 : LESS) }], band, times, rows, n: L.count(r), place, more })),
    makes: L.id === 2208 ? [{ item: PHOTON, rate: total }] : L.id === 2209 ? [{ item: 2206, rate: sum((r) => launchFeed(L, r).rate) }] : [], // 能量枢纽放完电出空的蓄电器
    needs: [...(feed ? [{ item: feed.id, rate: sum((r) => launchFeed(L, r).rate) }] : []), ...(sprayOf(p).level && made[0].r.proPerMin > 0 ? [{ item: PRO[made[0].r.spray], rate: sum((r) => r.proPerMin) }] : [])],
    use: sum((r) => { const e = launchEnergy(L, r); return e.work + e.sprayExtra; }), gen: L.mw ? total * 1e6 : 0,
    seconds: made.length, dock, others: caps[0].others ?? [], ...(rings && { rings }),
  };
}
