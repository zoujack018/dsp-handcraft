// 网页后台（web/src/worker.js）的一段：全球里一块地方的产线，整条纬度带都用上（p.whole）：赤道一侧 80 行，高纬度三条带。
// 切块、排形状和平常的大图一样（big.js 的 drawBlocks），拼图换成 src/emit/pack/whole.js。
//
// 拉满的（p.grow）要正好铺满一圈，可是一块排出来占多大、几十块拼得多紧，不排不知道：先照估的量排一遍、拼一回，
// 看占了一圈的几成，照着改产量，块重排（一份的量变了，形状也变），再拼。几回里挑装得下的产量最大的那回。
// 赤道一侧第一轮每种块只排三种，探个底；后面几轮每种多排几张（WHOLE_MORE），上下两份才挑得出凑满 80 行的。写死产量的第一轮放得下就用它，放不下才多排。
import { powerDemand } from '../../../src/metrics/energy.js';
import { calculateLine } from '../../../src/plan/calculate.js';
import { ITEMS } from '../../../src/gamedata.js';
import { startIn } from '../../../src/emit/lat-bands.js';
import { roundDown } from '../../../src/planet/fill.js';
import { makesOf } from '../../../src/planet/ledger.js';
import { CUT_INFLOW, WHOLE_AIM, WHOLE_CLOSE, WHOLE_ENOUGH, WHOLE_MORE_GAIN, WHOLE_PACKS, WHOLE_ROUNDS, WHOLE_STEPS, WHOLE_STEPS_HIGH } from '../../../src/plan/tuning-live.js';
import { fromStr } from '../../../src/vendor/codec/parser.js';
import { lineOfCalc } from '../beacon.js';
import { markBig } from '../checks.js';
import { part } from '../parts.js';
import { provePicked } from './block.js';
import { inspectBlueprint, madeOf } from './describe.js';
import { zoneInfo } from './params.js';
import { fullText, wholeLimits } from './planet.js';
import { CANCELLED, cancelled } from './progress.js';
import { growHigh } from './whole-high.js';
import { flatEnergy, isStation, stationCfg, withPrefs } from './station.js';

const SPRAY_ITEMS = [0, 1141, 1142, 1143];

/** 高纬度拉满、平均每种不到这么多份的，照赤道那样一轮轮改产量：一份就是三四成，几种大小怎么混都凑不准 */
const SPARSE = 3.5;
/** 拉满的头几轮都没放下时最多再试几轮；连着两轮没放下，下一轮只瞄准一圈的几成 */
const EXTRA_ROUNDS = 2;
const CAREFUL = 0.95;
/** 东西少的先试少用几条带：估着占不到几成就够 */
const ROOMY = 0.8;
function bandSets(cut, grow) {
  if (!cut.high) return [[0]];
  const all = [1, 2, 3];
  if (grow) return [all];
  const cells = part('big').LANES.map((l) => l.H * l.cells), sum = (list) => list.reduce((a, i) => a + cells[i], 0);
  return [[1], [1, 2], all].filter((list) => list.length === 3 || (cut.full * sum(all)) / sum(list) < ROOMY);
}

/** 照一个产量（原来的 k 倍）排好的块，装箱要的样子：每份要的产能、每种形状的产能，都按原来的总量算几成。试跑不够的（bad）产能写 0，挑不中 */
const kindsOf = (bins, k) => bins.map(({ n, forms, share = 1 }) => ({ need: Array(n).fill((k * share) / n), forms: forms.map((f) => ({ str: f.str, limits: f.limits, cap: f.bad ? 0 : (k * share) / n })) }));

/**
 * 两轮排好的形状混着用，做 k 倍（在两轮的产量中间）：每种块挑几份小的、几份大的，合起来够、占的地最少。
 * 返回同 drawBlocks 的 { cutBlocks, bins, short }，外加装箱要的 kinds
 */
function blend(lo, hi, k, blocks) {
  const out = blocks.map((b, i) => {
    const [x, y] = [lo, hi].map(({ k: at, drawn }) => ({ ...drawn.bins[i], cap: at / drawn.bins[i].n, area: Math.min(...drawn.bins[i].forms.map((f) => f.area)) }));
    let best = null;
    for (let m = 0; m <= y.n; m++) { // m 份大的，剩下的用小的补
      const n = Math.max(0, Math.ceil((k - m * y.cap) / x.cap - 1e-6)), sum = m * y.area + n * x.area;
      if (!best || sum < best.sum - 1e-9) best = { sum, m, n };
    }
    const need = [...Array(best.m).fill(y.cap), ...Array(best.n).fill(x.cap)];
    return { need, b: { ...b, n: need.length }, forms: [...x.forms.map((f) => [f, x.cap]), ...y.forms.map((f) => [f, y.cap])] };
  });
  return {
    kinds: out.map(({ need, forms }) => ({ need, forms: forms.map(([f, cap]) => ({ str: f.str, limits: f.limits, cap: f.bad ? 0 : cap })) })),
    drawn: { cutBlocks: out.map((x) => x.b), bins: out.map(({ need, b, forms }) => ({ b, n: need.length, forms: forms.map(([f]) => f), share: 1 })), short: [] },
  };
}

/** kit：bigMake 备好的 { p, id, t0, cut, high, S 种子, say 报进度, send 派活, drawBlocks, threads } */
export async function wholeMake({ p, id, t0, cut, high, S, say, send, drawBlocks, threads }) {
  const big = part('big'), grow = p.grow === '1', sets = bandSets(cut, grow), log = [];
  const menusOf = (r) => (high ? [big.WHOLE_MENU_HIGH, big.EXTRA_HIGH, big.WHOLE_MENU_SIZES] : [r ? [...big.WHOLE_MENU, ...big.WHOLE_MORE] : big.WHOLE_MENU, big.EXTRA]);
  const rounds = grow ? WHOLE_ROUNDS : high ? 1 : 2;
  const packOne = (kinds, whole, fill, i, more = 1) => send({ kind: 'big', whole, kinds, fill, steps: more * (high ? WHOLE_STEPS_HIGH : WHOLE_STEPS), seed: 1 + S * 1000 + i * 10 }, big.PACK_LIMIT);
  /** 几个种子各装一回，取占得最少的。fill：只问一圈放不放得下，放得下就停；from 从第几个种子起，more 步数加到几倍 */
  const pack = async (kinds, whole, fill, from = 0, more = 1) => {
    const got = await Promise.all(Array.from({ length: WHOLE_PACKS }, (_, i) => packOne(kinds, whole, fill, from + i, more)));
    return got.reduce((a, q) => (q && (!a || q.full < a.full) ? q : a), null);
  };

  /** 高纬度：一种块切几种大小一起排，拼的时候挑。have 是照写的产量排、没放下的那几种 */
  const mixed = async (have = null) => {
    const { max, area, tight, spray } = wholeLimits(p, high);
    const scale = (k, f = 1) => big.scaleBlocks(cut.input, cut.blocks, k, { max: max * f, area: area * Math.min(1, f), tight: Math.min(area, tight * f), inflow: CUT_INFLOW * f, spray }).map((b) => ({ ...b, area: big.estimateArea(b.calc, b.n, spray) }));
    const draw = (blocks, tell) => drawBlocks(blocks, { p: { ...p, stationPrefs: null }, frac: cut.frac, S, send, menus: menusOf(0), tell });
    const got = await growHigh({ cut, S, say, draw, scale, send: (task) => send(task, big.PACK_LIMIT), prove: (at, bins) => provePicked(at, bins, send), off: () => cancelled.has(id), log, threads, have });
    if (!got) return { error: CANCELLED };
    if (got.error || got.full === 0) return got;
    if (got.full) return { error: fullText(p, got.full), full: true, most: cut.input.targets.map((t) => roundDown(t.rate * got.full)) };
    return finish(got, { p, id, t0, cut, high, say, send, threads, grow, log });
  };
  if (grow && high && cut.blocks.reduce((n, b) => n + b.n, 0) >= SPARSE * cut.blocks.length) return mixed();
  let good = null, last = null, k = 1;
  const missed = [];
  for (let r = 0; r < rounds || (grow && !good && r < rounds + EXTRA_ROUNDS); r++) { // 拉满的不报放不下：几轮都差一点的，多让几成再来
    const from = Math.min(1, r / rounds), t1 = performance.now(), probe = grow && !high && !r; // probe：探底的一轮
    const blocks = k !== 1 ? big.scaleBlocks(cut.input, cut.blocks, k, wholeLimits(p, high)).map((b) => ({ ...b, area: b.area * k })) : cut.blocks;
    const drawn = await drawBlocks(blocks, { p: { ...p, stationPrefs: null }, frac: cut.frac, S, send, menus: menusOf(r), tell: (done, total) => say(`${rounds > 1 ? `第 ${r + 1} 轮，` : ''}排第 ${Math.min(done + 1, total)}/${total} 张`, from + done / total / rounds) });
    if (cancelled.has(id)) return { error: CANCELLED };
    if (drawn.error) {
      if (good) break;
      return { error: drawn.error };
    }
    const t2 = performance.now();
    say('拼成一整张', from + 1 / rounds);
    let q = null, bands = null, kinds = kindsOf(drawn.bins, k);
    for (bands of sets) {
      q = await pack(kinds, bands, r > 0); // 第一轮要知道还能多做几成，压到最窄
      if (!probe && q?.full > 1 && q.full < WHOLE_CLOSE) { // 只差一点：多拼一回比整轮重排划算
        const again = await pack(kinds, bands, true, WHOLE_PACKS, 2);
        if (again?.full < q.full) q = again;
      }
      while (q?.full <= 1 && !cancelled.has(id) && !(await provePicked(q.at, drawn.bins, send))) q = await pack((kinds = kindsOf(drawn.bins, k)), bands, r > 0); // 挑中的有一种试跑不够：不要它，再拼
      if (cancelled.has(id)) return { error: CANCELLED };
      if (q?.full <= 1) break;
    }
    if (!q) return { error: '拼成一整张时出错了，请重试。' };
    last = { k, q, bands, drawn };
    log.push({ k: +k.toFixed(4), full: +q.full.toFixed(4), copies: drawn.bins.reduce((n, b) => n + b.n, 0), draws: drawn.done, shapes: Math.round(t2 - t1), pack: Math.round(performance.now() - t2) });
    console.info(`[dsp-handcraft] 整条带：产量 ${k.toFixed(3)} 倍，占一圈 ${(100 * q.full).toFixed(1)}%，${JSON.stringify(log.at(-1))}`);
    if (q.full <= 1 && (!good || k > good.k)) good = last;
    if (q.full > 1) missed.push(last);
    if (good === last && (!grow || (!probe && q.full >= WHOLE_ENOUGH))) break;
    if (high && !grow) { // 照平常切的放不下：别的大小也排上再拼
      const more = await mixed(drawn);
      if (more.full !== 0 && !(more.error && !more.full && more.error !== CANCELLED)) return more;
    }
    if (!(q.full < 1e6) && grow && high && !good) { // 平常大小的哪条带都进不去：几种大小都试，还不成的照旧说是哪样放不进去
      const more = await mixed();
      if (!more.error || more.error === CANCELLED) return more;
    }
    if (!(q.full < 1e6)) return { error: `「${drawn.bins[q.lost]?.b.name ?? '有一样'}」放不进去。把产量调小一点，或者再点一次「生成蓝图」。` };
    if (!grow) { // 写死的产量不改；差得多的，多排几张也救不回来
      if (q.full > WHOLE_MORE_GAIN) break;
      continue;
    }
    k *= ((r && !good ? CAREFUL : WHOLE_AIM) * (probe ? WHOLE_MORE_GAIN : 1)) / q.full;
    if (good && k <= good.k * 1.01) break;
  }
  if (!good) return { error: fullText(p, 0.97 / last.q.full), full: true, most: cut.input.targets.map((t) => roundDown((t.rate * 0.97) / last.q.full)) }; // most：照排出来的占地反推，页面拿它换掉估的
  // 放得下的和放不下的中间还差一截：两轮的形状混着用，一回试几个产量，取放得下的最大的
  const over = missed.filter((x) => x.k > good.k).sort((a, b) => b.k / b.q.full - a.k / a.q.full)[0]; // 最有希望的那轮
  if (over && ![good, over].some((x) => x.drawn.short.length || x.drawn.bins.length !== cut.blocks.length)) {
    const t = performance.now(), low = good, gap = over.k - low.k;
    const mix = () => Promise.all(Array.from({ length: WHOLE_PACKS * (high ? 2 : 1) }, async (_, i) => { // 高纬度的拼得快、种子之间差得多，一个产量试两个种子
      const at = low.k + (gap * ((i % WHOLE_PACKS) + 1)) / (WHOLE_PACKS + 1);
      const { kinds, drawn } = blend(low, over, at, big.scaleBlocks(cut.input, cut.blocks, at, wholeLimits(p, high)));
      const q = await packOne(kinds, low.bands, true, i);
      return q?.full <= 1 ? { k: at, q, bands: low.bands, drawn } : null;
    }));
    const best = async () => (await mix()).reduce((a, x) => (x && x.k > (a ?? good).k ? x : a), null);
    let x = await best();
    while (x && !cancelled.has(id) && !(await provePicked(x.q.at, x.drawn.bins, send))) x = await best(); // 挑中的有一种试跑不够：不要它，几个产量重拼
    if (cancelled.has(id)) return { error: CANCELLED };
    if (x) good = x;
    log.push({ k: +good.k.toFixed(4), full: +good.q.full.toFixed(4), copies: good.q.at.length, draws: 0, shapes: 0, pack: Math.round(performance.now() - t) });
    console.info(`[dsp-handcraft] 整条带：两轮的形状混着用，产量 ${good.k.toFixed(3)} 倍，占一圈 ${(100 * good.q.full).toFixed(1)}%`);
  }
  return finish(good, { p, id, t0, cut, high, say, send, threads, grow, log });
}

/** 挑好的那回拼成一张，写说明、总账 */
async function finish({ k, q, bands, drawn }, { p, id, t0, cut, high, say, send, threads, grow, log }) {
  const big = part('big'), { bins, cutBlocks, short } = drawn;
  say('最后检查', 1, 'finish');
  const targets = cut.input.targets.map((t) => ({ ...t, rate: grow ? roundDown(t.rate * k, 3) : t.rate }));
  const calc = calculateLine({ ...cut.input, targets });
  const { local, caps } = big.slotCaps(cutBlocks, cut.between.map((x) => ({ ...x, need: x.need * k, supply: x.supply * k })), targets);
  const forms = bins.map((b) => b.forms.map(({ str, dry }) => ({ str, dry })));
  const best = await send({ kind: 'big', whole: bands, forms, place: q, look: { title: calc.label, icons: calc.targets.map((t) => t.itemId), local, caps } }, big.PACK_LIMIT);
  if (cancelled.has(id)) return { error: CANCELLED };
  if (!best) return { error: '拼成一整张时出错了，请重试。' };
  if (best.errors.length || q.hit) {
    console.info(`[dsp-handcraft] 整条带：报错 ${best.errors.length}，${best.errors.slice(0, 3).join('；')}`);
    return { error: '没拼成一整张，再点一次「生成蓝图」换一种拼法。', errors: best.errors };
  }
  const str = withPrefs(best.str, p.stationPrefs); // 物流站的设置不影响怎么排，拼好了一起写
  const cfg = stationCfg(str), placed = fromStr(str).buildings, shown = big.countedCalc(calc, placed), copies = q.at.length;
  const lanes = best.lanes.map((l, i) => ({ band: bands[i], w: l.W, h: big.LANES[bands[i]].H, cells: big.LANES[bands[i]].cells, ring: l.ring }));
  const size = `${lanes.map((l) => `${l.w}×${l.h}`).join('、')} 格，${high ? `从 28.8° 贴到 ${big.LANES[bands.at(-1)].zone.to}°` : '贴满赤道一侧 80 行'}`;
  const blueprint = big.described(str, { size, kinds: bins.length, copies, buildings: placed });
  const name = (item) => ITEMS.get(item).name;
  const stationsBefore = (a) => placed.filter((b) => isStation(b) && b.areaIndex < a).length;
  const dry = best.missing.flatMap((list, a) => list.map((x) => x + stationsBefore(a) + 1));
  const untried = [...new Set(q.at.flatMap(({ b, s }) => bins[b].forms[s].fold?.untried ?? []))].map(name);
  const spill = big.spillOf(cutBlocks, targets).map((x) => ({ name: name(x.item), rate: x.rate }));
  const e = powerDemand(shown, { sorters: placed.filter((b) => b.itemId >= 2011 && b.itemId <= 2014).length }, { sorter: Number(p.sorter) });
  return markBig({
    target: calc.target,
    rate: calc.rate,
    title: calc.targets.map((t) => `${t.name} ${t.rate}/分`).join(' + '),
    ms: performance.now() - t0,
    threads,
    feasible: true,
    buildings: inspectBlueprint(blueprint, false).buildings,
    check: { ok: true, errors: [], warnings: [] },
    text: blueprint,
    blueprint,
    stationCfg: cfg,
    energy: lineOfCalc(shown, flatEnergy(shown, placed, cfg)).energy,
    made: madeOf(shown),
    // 真做到的产量，和总账要的：页面照它换掉没排之前估的
    filled: targets.map((t, i) => ({ item: calc.targets[i].itemId, rate: t.rate })),
    ledger: {
      makes: makesOf(calc),
      needs: [...calc.raw.map((r) => ({ item: r.itemId, rate: r.rate })), ...(calc.spray ? [{ item: SPRAY_ITEMS[calc.spray.level], rate: calc.spray.rate }] : [])],
      use: e.work + e.sprayExtra, gen: 0,
    },
    place: { bands, rows: [startIn(bands[0])], around: 1 },
    zone: null,
    lat: zoneInfo(high ? 'high' : 'equator'),
    mosaic: {
      ...(high ? { high: true } : null),
      kinds: bins.length,
      copies,
      parts: q.at.map(({ b, s, x, y, w, h, turned, lane }) => ({ name: bins[b].b.name, x, y, w, h, turned, folded: !!bins[b].forms[s].fold, ...(high ? { lane } : null) })),
      w: lanes[0].w,
      h: best.h,
      lanes, // 每条带用了几格宽（一圈 cells 格），ring 是绕一圈首尾不碰最少要几格
      full: q.full,
      nets: best.nets, // 供电连成几张网，拼整颗星时补电线杆
      between: cut.between.map(({ item, need, supply }) => ({ name: name(item), need: need * k, supply: supply * k })),
      ...(spill.length ? { spill } : null),
      ...(short.length ? { short } : null),
      ...(untried.length ? { untried } : null),
      ...(dry.length ? { dry } : null),
      log,
      times: { shapes: log.reduce((n, x) => n + x.shapes, 0), pack: log.reduce((n, x) => n + x.pack, 0) },
    },
  }, short);
}
