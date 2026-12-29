// 网页后台（web/src/worker.js）的一段：跨线图。
import { crossBands, item, recipe } from '../../../src/gamedata.js';
import { SORTER_HEADROOM, SORTER_SPEED } from '../../../src/rules/sorter.js';
import { productCapOf } from '../../../src/plan/route.js';
import { CROSS_DENSE } from '../../../src/plan/tuning.js';
import { placedCells } from '../../../src/metrics/blueprint.js';
import { calculateLine } from '../../../src/plan/calculate.js';
import { AGAIN_SEED, planLine, planLineAsync, planReadyAsync, planSpares } from '../../../src/plan/index.js';
import { CROSS_RELAY } from '../../../src/plan/tuning-live.js';
import { fromStr, toStr } from '../../../src/vendor/codec/parser.js';
import { lineOfCalc } from '../beacon.js';
import { part } from '../parts.js';
import { askedLabels, crossWide, lineParts, madeOf, stretched, surplusOf } from './describe.js';
import { flatToo, flowDense, keepForFold } from './cross-fold.js';
import { startFlow } from './flow.js';
import { extraOf } from './goals.js';
import { fitLine, lineInput, routeOf, shareWarpers, stationOf, withExtras, zoneInfo } from './params.js';
import { CANCELLED, cancelled } from './progress.js';
import { flatEnergy, sharedWarperInfo, stationCfg, watchOf, withBeacon } from './station.js';

/**
 * 跨线图（src/plan/crossplan.js 的 planCross，同命令行 tools/cross-line.mjs --seam-legs）：每块交给帮手线程排（planLineAsync，没有帮手线程时单线程），
 * 每块的选项照页面的设置（routeOf、stationOf，长宽比不封：两块一样长由 planCross 管）。planCross 的 ok 才用：挑中那轮自己成了（两块都可行、两区不超过带的行数）、最后那串检查都过。
 * 结果同无带蓝图那样带建筑表（页面照无带的画法画，线北的列按实际宽度拉宽 800 / 600 倍），多一个 cross：{ south、north 两区的宽高, mid、west 中间过线、走西边的物品种数, rounds 排的各轮, lack 过线带送得不够的几样（没有就不带） }。
 * 叠带要用的一起带着（cross-fold.js 的 keepForFold），judge.js 试跑之前叠。
 * 没出图时返回 { failed（为什么）, rounds }。rounds：[{ pass（mid 中间过线 / west 都走西边 / null 只排了一遍）, k, shape 给没给宽度, ok, ratio 两区宽比, bbox、sum 外框、两区面积（线南的格）, chosen, ms 这轮用时, blocks 含重试的实际排块次数, reused 复用次数 }]
 */
/**
 * 一台要三种以上的料、伸两格就不够快的组：这几种都得挨着工厂走，可挨着的带子只有上下两条，怎么排都差一样。
 * 加几台把每台的量降下来，两格也够快；要多一倍以上的不加
 */
function nearFit(calc, p) {
  const far = SORTER_SPEED[p.sorter]?.[2];
  if (!far) return calc;
  const units = calc.units.map((u) => {
    if (u.stacks != null || !u.recipeId) return u;
    const r = recipe(u.recipeId);
    const m = u.spray?.outMul ?? 1;
    const crafts = u.outputRate / ((r.outputs.find((o) => o.id === u.itemId) ?? r.outputs[0]).count * m);
    const third = [...r.inputs.map((i) => crafts * i.count), ...r.outputs.map((o) => crafts * o.count * m)].sort((a, b) => b - a)[2];
    const need = third ? Math.ceil((third * SORTER_HEADROOM) / far - 1e-9) : 0;
    return need > u.count && need - u.count <= Math.max(2, u.count) ? { ...u, count: need } : u;
  });
  return units.some((u, i) => u !== calc.units[i]) ? { ...calc, units } : calc;
}

/** 大图的一块真正照着排的产线：出料超一条带的凑整成几条，工厂不够快的多放几台 */
const laidCalc = (calc, p) => fitLine(nearFit(calc, p), p);

export async function crossRun(ctx) {
  const { targets, frac, pool: helpers, effort, restarts, id } = ctx;
  const { crowded, planCross } = part('cross');
  let p = withExtras(ctx.p);
  if (p.even) p = { ...p, loose: true }; // 见 goals.js 的 flowGoals
  let whole = lineInput(p, targets, frac);
  let calc = calculateLine(whole);
  // 大图试跑常常就差百分之一二，照要的量排的要整条再排一遍：一开始就多留一点
  const cap = productCapOf(routeOf(p));
  const dense = p.dense !== false && p.aim !== false && crowded(calc, cap) ? cap : null;
  if (dense && !(p.spare > 1)) {
    p = { ...p, spare: CROSS_DENSE.spare };
    whole = lineInput(p, targets, frac);
    calc = calculateLine(whole);
  }
  const c0 = performance.now();
  const starts = []; // 每轮开始的时刻（毫秒，从跨线开始算）和取块次数
  const r = await planCross(whole, {
    dense,
    fitFirst: p.fitFirst === true,
    stopConnected: p.stopConnected !== false, // 调整过段头后已接通、排齐就不再补排高架（12/15 实验 A，默认开；传 false 关）
    aim: p.aim !== false, // 先估宽再排（plan/crossaim.js）；传 false 照原来的轮次排
    rowTight: p.rowTight !== false, // 格子够宽的行把工厂排紧（gamedata.js 的 rowTight）
    partsOf: (layout, graph) => lineParts(layout, p, graph),
    stationPrefs: p.stationPrefs,
    onRoundStart: (n) => {
      starts.push({ start: performance.now() - c0, blocks: 0, reused: 0 });
      self.postMessage({ type: 'progress', id, stage: `图太高，分成南北两块：试第 ${n} 次` });
    },
    onBlock: (reused) => {
      const work = starts.at(-1);
      if (reused) work.reused++;
      else work.blocks++;
    },
    onRepeat: () => {
      // 重复的失败轮不进 rounds。把已经花的时间和取块次数算在这一遍的末轮，后面的轮次仍对齐。
      const repeat = starts.pop();
      const last = starts.at(-1);
      last.blocks += repeat.blocks;
      last.reused += repeat.reused;
    },
    checkCancelled: () => {
      if (cancelled.has(id)) throw new Error(CANCELLED); // 命中存好的块时也查
    },
    planBlock: (c0, { halted, ...o }) => {
      const c = o.dense ? laidCalc(c0, p) : c0;
      return helpers ? planLineAsync(c, { ...o, halted }, helpers) : planLine(c, o); // halted 是函数，单线程的那条会把它带进引擎
    },
    altsOf: (plan) => {
      const list = planSpares(plan)(CROSS_DENSE.alts);
      return async () => {
        const c = list.shift();
        return c ? (await planReadyAsync(plan, c, helpers)).layout : null;
      };
    },
    blockOptions: (more, { split }) => ({
      ...effort, ...(effort.relay ? { relay: CROSS_RELAY } : null), restarts, ...(split.dense ? { dense: true, spares: true, untilTarget: { ...effort.untilTarget, maxSegments: CROSS_DENSE.segs } } : null), routeOptions: routeOf(p, { maxAspect: null, ...more }), station: stationOf(p), power: p.power || null, orient: 'h',
      // 两区已有可拼的方案时，只对指定宽度的补排块提前结束重试（frameStop: false 关掉）。没定宽的块仍可按原参数命中缓存
      ...(p.frameStop !== false && !split.dense && (split.shape || split.again) && more.rowWidth ? { frameStop: true } : null),
    }),
    name: calc.targets.map((t) => t.name).join('、'),
    onBlueprint: (bp, big) => (big ? flowDense(bp, p, helpers) : flatToo(p, helpers, bp) && startFlow(bp, p, helpers)),
    belt: Number(p.belt),
    sorter: Number(p.sorter),
    seed: p.again > 0 ? 1 + AGAIN_SEED * p.again : 1,
    seamLegs: true,
    // 夹带增叠后只有两组时，唯一切法可能被面积占比筛掉。两组间只送一种料，直接走西边主干。
    ...(calc.sideLabSplit && calc.units.length === 2 ? { k: 1, mid: false } : null),
  });
  // 排了哪几轮、各用多久、挑了哪轮（控制台一行，结果里也带着；排查慢和挑法用）
  const end = performance.now() - c0;
  const rounds = r.passes.flatMap((x) => x.balance.rounds.map((q) => ({ pass: x.way, k: q.k, shape: !!q.shape, ok: q.ok, ratio: Number.isFinite(q.ratio) ? Math.round(q.ratio * 100) / 100 : null, bbox: Number.isFinite(q.bbox) ? q.bbox : null, sum: Number.isFinite(q.sum) ? q.sum : null, chosen: q.chosen })));
  rounds.forEach((q, i) => {
    const { start, blocks, reused } = starts[i];
    q.ms = Math.round((starts[i + 1]?.start ?? end) - start);
    q.blocks = blocks;
    q.reused = reused;
  });
  const pick = rounds.findIndex((q) => q.chosen);
  console.info(`[dsp-handcraft] 跨线图：排了 ${rounds.length} 轮 ${(end / 1000).toFixed(1)} 秒（${rounds.map((q) => `${(q.ms / 1000).toFixed(1)}${q.ok ? '' : '✗'}`).join(' ')}），${pick >= 0 ? `用第 ${pick + 1} 轮` : '没有能用的'}${r.ok ? '' : `，不出（${r.why ?? '检查没过'}）`}`);
  if (!r.ok) return { failed: r.why ?? '检查没过', rounds };
  const make = (x) => {
    const dress = (tight) => crossResult(x, { ...ctx, p }, calc, rounds, tight);
    return keepForFold(dress(null), { r: x, calc, spent: end, dress, next: x.next && (async () => { const y = await x.next(); return y?.ok ? make(y) : null; }) });
  };
  return make(r);
}

/** 过线带送得不够的几样：一样一条，写差得最多的那条带（laneShort 按差多少排过） */
const lackOf = (lack = []) => lack.filter((x, i) => lack.findIndex((y) => y.itemId === x.itemId) === i).map((x) => ({ name: item(x.itemId).name, need: x.need, can: x.can }));

/** 拼好的跨线图 r 出成页面要的结果。tight 是叠好的那张 { bp, checks }，没有就照平铺的 */
function crossResult(r, { p, pool: helpers }, calc, rounds, tight) {
  const band = crossBands(['mid', 'high']);
  const areas = (tight?.bp ?? r.cross.blueprint).areas;
  const str = askedLabels(tight ? toStr(tight.bp) : r.str, calc, p);
  const cfg = stationCfg(str);
  const shown = r.split.rates || r.split.dense ? laidUnits(calc, r.split, p) : calc;
  const placed = fromStr(str).buildings;
  const line = lineOfCalc(shown, flatEnergy(shown, placed, cfg), { buildings: placed, cross: true, sprayed: r.best.result.sprayed });
  // 两块各做各的：两块各有成品出口，监测器各按那一块做的份额设，共用信标
  const shares = r.split.rates ? [r.split.rates.south, r.split.rates.north].map((x) => x / (r.split.rates.south + r.split.rates.north)) : null;
  const { blueprint, energy, monitors } = withBeacon(str, line, p, { zones: [band.south, band.north], shares });
  // 46.8° 线在图上的位置：线北那区摞在线南上面（inspectBlueprint 照区的锚点往上抬），线在两区交界那半格
  const seam = areas[1].anchorLocalOffset.y - 0.5;
  const buildings = stretched(blueprint);
  const res = r.best.result, lack = lackOf(res.lack);
  return {
    target: calc.target,
    rate: calc.rate,
    title: calc.targets.map((t) => `${t.name} ${t.rate}/分`).join(' + '),
    threads: helpers ? helpers.size : 1,
    feasible: true,
    buildings,
    cells: placedCells(buildings, crossWide()),
    check: { ok: true, errors: [], warnings: (tight?.checks ?? r.checks).areas.warnings },
    text: blueprint,
    blueprint,
    stationCfg: cfg,
    energy,
    watch: watchOf(monitors),
    made: madeOf(shown, p),
    byproducts: surplusOf(line),
    ...extraOf(shown, p),
    zone: null,
    lat: zoneInfo('high'),
    cross: {
      south: { ...areas[0].size }, north: { ...areas[1].size }, seam, ...(r.long ? { long: true } : null), ...(p.even && p.spare > 1 ? { spare: p.spare } : null), ...(r.split.rates ? { northShare: Math.round((100 * r.split.rates.north) / (r.split.rates.north + r.split.rates.south)) } : null), mid: res.mid?.length ?? 0, west: res.mid ? res.west.length : r.split.crossing.length, rounds, ...(lack.length ? { lack } : null),
      ...(shareWarpers(p) && { warper: sharedWarperInfo(cfg, res.warperNotes) }),
    },
  };
}

/**
 * 两块里实际摆的台数和整条线算的不一样时：用电、信标、产物表上的台数照两块加起来，产量、进出料还是整条线的。
 * 两块各做各的（plan/crossline.js 的 splitHalves）每块各自取整，一组工厂多 0~1 台；大图的块另外多放几台（laidCalc）
 */
function laidUnits(calc, split, p) {
  const parts = ['south', 'north'].map((s) => calculateLine(split[s].input)).map((c) => (split.dense ? laidCalc(c, p) : c));
  const key = (u) => `${u.recipeId}|${u.factoryId}|${u.itemId}`;
  const sum = (u, f) => parts.reduce((a, c) => a + (c.units.find((v) => key(v) === key(u))?.[f] ?? 0), 0);
  const sorterFit = parts.flatMap((c) => c.sorterFit ?? []); // 两块各自分摊的，整条线那份不作数
  return { ...calc, sorterFit, units: calc.units.map((u) => (u.recipeId ? { ...u, count: sum(u, 'count'), ...(u.labs != null ? { labs: sum(u, 'labs') } : null) } : u)) };
}
