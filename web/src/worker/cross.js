// 网页后台（web/src/worker.js）的一段：跨线图。
import { crossBands } from '../../../src/gamedata.js';
import { placedCells } from '../../../src/metrics/blueprint.js';
import { calculateLine } from '../../../src/plan/calculate.js';
import { AGAIN_SEED, planLine, planLineAsync } from '../../../src/plan/index.js';
import { CROSS_RELAY } from '../../../src/plan/tuning-live.js';
import { fromStr, toStr } from '../../../src/vendor/codec/parser.js';
import { lineOfCalc } from '../beacon.js';
import { part } from '../parts.js';
import { askedLabels, crossWide, lineParts, madeOf, stretched } from './describe.js';
import { flatToo, keepForFold } from './cross-fold.js';
import { startFlow } from './flow.js';
import { extraOf } from './goals.js';
import { lineInput, routeOf, shareWarpers, stationOf, zoneInfo } from './params.js';
import { CANCELLED, cancelled } from './progress.js';
import { flatEnergy, sharedWarperInfo, stationCfg, withBeacon } from './station.js';

/**
 * 跨线图（src/plan/crossplan.js 的 planCross，同命令行 tools/cross-line.mjs --seam-legs）：每块交给帮手线程排（planLineAsync，没有帮手线程时单线程），
 * 每块的选项照页面的设置（routeOf、stationOf，长宽比不封：两块一样长由 planCross 管）。planCross 的 ok 才用：挑中那轮自己成了（两块都可行、两区不超过带的行数）、最后那串检查都过。
 * 结果同无带蓝图那样带建筑表（页面照无带的画法画，线北的列按实际宽度拉宽 800 / 600 倍），多一个 cross：{ south、north 两区的宽高, mid、west 中间过线、走西边的物品种数, rounds 排的各轮 }。
 * 叠带要用的一起带着（cross-fold.js 的 keepForFold），judge.js 试跑之前叠。
 * 没出图时返回 { failed（为什么）, rounds }。rounds：[{ pass（mid 中间过线 / west 都走西边 / null 只排了一遍）, k, shape 给没给宽度, ok, ratio 两区宽比, bbox、sum 外框、两区面积（线南的格）, chosen, ms 这轮用时, blocks 含重试的实际排块次数, reused 复用次数 }]
 */
export async function crossRun(ctx) {
  const { p, targets, frac, pool: helpers, effort, restarts, id } = ctx;
  const whole = lineInput(p, targets, frac);
  const calc = calculateLine(whole);
  const { planCross } = part('cross');
  const c0 = performance.now();
  const starts = []; // 每轮开始的时刻（毫秒，从跨线开始算）和取块次数
  const r = await planCross(whole, {
    fitFirst: p.fitFirst === true,
    stopConnected: p.stopConnected !== false, // 调整过段头后已接通、排齐就不再补排高架（12/15 实验 A，默认开；传 false 关）
    aim: p.aim !== false, // 先估宽再排（plan/crossaim.js）；传 false 照原来的轮次排
    rowTight: p.rowTight !== false, // 格子够宽的行把工厂排紧（gamedata.js 的 rowTight）
    partsOf: (layout) => lineParts(layout, p),
    stationPrefs: p.stationPrefs,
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
    planBlock: (c, o) => (helpers ? planLineAsync(c, o, helpers) : planLine(c, o)),
    blockOptions: (more, { split }) => ({
      ...effort, ...(effort.relay ? { relay: CROSS_RELAY } : null), restarts, routeOptions: routeOf(p, { maxAspect: null, ...more }), station: stationOf(p), power: p.power || null, orient: 'h',
      // 两区已有可拼的方案时，只对指定宽度的补排块提前结束重试（frameStop: false 关掉）。没定宽的块仍可按原参数命中缓存
      ...(p.frameStop !== false && (split.shape || split.again) && more.rowWidth ? { frameStop: true } : null),
    }),
    log: (line) => {
      const m = /^第 (\d+) 轮/.exec(line);
      if (!m) return;
      starts.push({ start: performance.now() - c0, blocks: 0, reused: 0 });
      self.postMessage({ type: 'progress', id, stage: `分成两块跨 46.8° 线：第 ${m[1]} 轮` });
    },
    name: calc.targets.map((t) => t.name).join('、'),
    onBlueprint: (bp) => flatToo(p, helpers, bp) && startFlow(bp, p, helpers),
    belt: Number(p.belt),
    sorter: Number(p.sorter),
    seed: p.again > 0 ? 1 + AGAIN_SEED * p.again : 1,
    seamLegs: true,
    // 夹带增叠后只有两组时，唯一切法可能被面积占比筛掉。两组间只送一种料，直接走西边主干。
    ...(calc.sideLabSplit && calc.units.length === 2 ? { k: 1, mid: false } : null),
  });
  // 排了哪几轮、各用多久、挑了哪轮（控制台一行，结果里也带着；排查慢和挑法用）
  const end = performance.now() - c0;
  const rounds = r.passes.flatMap((x) => x.balance.rounds.map((q) => ({ pass: x.name === '都走西边' ? 'west' : x.name ? 'mid' : null, k: q.k, shape: !!q.shape, ok: q.ok, ratio: Number.isFinite(q.ratio) ? Math.round(q.ratio * 100) / 100 : null, bbox: Number.isFinite(q.bbox) ? q.bbox : null, sum: Number.isFinite(q.sum) ? q.sum : null, chosen: q.chosen })));
  rounds.forEach((q, i) => {
    const { start, blocks, reused } = starts[i];
    q.ms = Math.round((starts[i + 1]?.start ?? end) - start);
    q.blocks = blocks;
    q.reused = reused;
  });
  const pick = rounds.findIndex((q) => q.chosen);
  console.info(`[dsp-handcraft] 跨线图：排了 ${rounds.length} 轮 ${(end / 1000).toFixed(1)} 秒（${rounds.map((q) => `${(q.ms / 1000).toFixed(1)}${q.ok ? '' : '✗'}`).join(' ')}），${pick >= 0 ? `用第 ${pick + 1} 轮` : '没有能用的'}${r.ok ? '' : `，不出（${r.why ?? '检查没过'}）`}`);
  if (!r.ok) return { failed: r.why ?? '检查没过', rounds };
  const dress = (tight) => crossResult(r, ctx, calc, rounds, tight);
  return keepForFold(dress(null), { r, calc, spent: end, dress });
}

/** 拼好的跨线图 r 出成页面要的结果。tight 是叠好的那张 { bp, checks }，没有就照平铺的 */
function crossResult(r, { p, pool: helpers }, calc, rounds, tight) {
  const band = crossBands(['mid', 'high']);
  const areas = (tight?.bp ?? r.cross.blueprint).areas;
  const str = askedLabels(tight ? toStr(tight.bp) : r.str, calc, p);
  const cfg = stationCfg(str);
  const shown = r.split.rates ? halvesCalc(calc, r.split) : calc;
  const line = lineOfCalc(shown, flatEnergy(shown, fromStr(str).buildings, cfg));
  // 两块各做各的：两块各有成品出口，监测器各按那一块做的份额设，共用信标
  const shares = r.split.rates ? [r.split.rates.south, r.split.rates.north].map((x) => x / (r.split.rates.south + r.split.rates.north)) : null;
  const { blueprint, energy } = withBeacon(str, line, p, { zones: [band.south, band.north], shares });
  // 46.8° 线在图上的位置：线北那区摞在线南上面（inspectBlueprint 照区的锚点往上抬），线在两区交界那半格
  const seam = areas[1].anchorLocalOffset.y - 0.5;
  const buildings = stretched(blueprint);
  const res = r.best.result;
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
    made: madeOf(shown, p.spare),
    ...extraOf(shown, p),
    zone: null,
    lat: zoneInfo('high'),
    cross: {
      south: { ...areas[0].size }, north: { ...areas[1].size }, seam, ...(r.long ? { long: true } : null), ...(r.split.rates ? { northShare: Math.round((100 * r.split.rates.north) / (r.split.rates.north + r.split.rates.south)) } : null), mid: res.mid?.length ?? 0, west: res.mid ? res.west.length : r.split.crossing.length, rounds,
      ...(shareWarpers(p) && { warper: sharedWarperInfo(cfg, res.warperNotes) }),
    },
  };
}

/**
 * 两块各做各的（plan/crossline.js 的 splitHalves）：每块各自取整，一组工厂比整条线算的多 0~1 台。用电、信标、产物表上的台数照两块加起来，
 * 产量、进出料还是整条线的
 */
function halvesCalc(calc, split) {
  const parts = ['south', 'north'].map((s) => calculateLine(split[s].input));
  const key = (u) => `${u.recipeId}|${u.factoryId}|${u.itemId}`;
  const sum = (u, f) => parts.reduce((a, c) => a + (c.units.find((v) => key(v) === key(u))?.[f] ?? 0), 0);
  const sorterFit = parts.flatMap((c) => c.sorterFit ?? []); // 两块各自分摊的，整条线那份不作数
  return { ...calc, sorterFit, units: calc.units.map((u) => (u.recipeId ? { ...u, count: sum(u, 'count'), ...(u.labs != null ? { labs: sum(u, 'labs') } : null) } : u)) };
}
