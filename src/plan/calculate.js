// 有带规划的计算入口。夹带是否可用要看成品的全部去向，等 calculate 回填 flows.from 后和 buildGraph 用同一个判断。
import { calculate } from '../calc/calculator.js';
import { factory, recipe, labSide } from '../gamedata.js';
import { canFeed, SORTER_SPEED } from '../rules/sorter.js';
import { sideItemOf } from './graph.js';
import { DEFAULTS } from './route.js';
import { num } from './steady.js';
import { evenSupply, raised, trimTops, widened } from './supply.js';

const EPS = 1e-9;

// 上下各三槽的工厂。先试最有利的轨距和并排根数，仍不够才分摊给更多机器。
// 只改台数，保留配方、产量、用料和分拣器档位。四档都这样做（用户 12/23），不是最高档的另记一句建议换哪档（sorterHint）。
function fitSorters(calc, u, f, r, speed) {
  if (Object.keys(f.slots?.top ?? {}).length !== 3 || Object.keys(f.slots?.bottom ?? {}).length !== 3) return;
  if (r.inputs.length + r.outputs.length > 6 || !Number.isSafeInteger(u.count) || u.count < 1) return;
  const outMul = u.spray?.outMul ?? 1;
  const crafts = u.outputRate / ((r.outputs.find(o => o.id === u.itemId) ?? r.outputs[0]).count * outMul);
  const totals = [...r.inputs.map(i => crafts * i.count), ...r.outputs.map(o => crafts * o.count * outMul)];
  const loads = n => totals.map(t => t / n);
  if (canFeed(loads(u.count), speed)) return;
  if (speed !== SORTER_SPEED[2014]) {
    const tier = Object.keys(SORTER_SPEED).find(id => canFeed(loads(u.count), SORTER_SPEED[id])) ?? '2014'; // 单台哪档都喂不过来的也建议最高档：换过去会自动多放几台
    if (Number(tier) > Number(calc.sorterHint?.tier ?? 0)) calc.sorterHint = { item: u.item, tier };
  }
  // 每种物品单根伸三格也够时一定可行，作为二分的上界。
  let lo = u.count;
  let hi = Math.ceil(Math.max(...totals) * DEFAULTS.headroom / speed[3]);
  if (!Number.isSafeInteger(hi) || hi <= lo || !canFeed(loads(hi), speed)) return;
  while (hi - lo > 1) {
    const mid = lo + Math.floor((hi - lo) / 2);
    if (canFeed(loads(mid), speed)) hi = mid;
    else lo = mid;
  }
  (calc.sorterFit ??= []).push({ unit: u.id, item: u.item, from: u.count, to: hi });
  // spare 只累计分带补机。分拣器要求的台数是分带的起点，实际轨距不够时的重排也一样。
  u.count = hi;
}

/** 再排只给没产够的几种多留（only，worker/judge.js 的 moreFor）：别的抵掉 spare，照要的数 */
const onlyShort = (input) => (input.only && input.spare > 1 && input.targets ? { ...input, targets: input.targets.map((t) => (input.only.includes(Number(t.target)) ? t : { ...t, scale: (t.scale ?? 1) / input.spare })) } : input);

/**
 * input.even：研究站凑整叠多出来的几座不放，几道工序抢的料补够（supply.js）。跨线图走这里，别的走 exact.js。
 * 跨线图的两块带着 counts（整条线定好的台数，物品编号 → 几台）：抢料的几家常常分在线的两边，一块自己看不出来要补，照整条线的放（Astra 08），
 * 放多了的一块里带子运不下就多分几条
 */
export function calculateLine(input) {
  const line = sorterLine(onlyShort(input));
  if (!input.even) return line;
  const calc = { ...line, units: line.units.map((u) => trimTops(u) ?? u) };
  if (!input.counts) return evenSupply(calc, input);
  return widened({ ...calc, units: calc.units.map((u) => raised(calc, u, input, Math.max(num(u), input.counts[u.itemId] ?? 0)) ?? u) }, input.caps, input.crossing);
}

function sorterLine(input) {
  const calc = calculate(input);
  const speed = SORTER_SPEED[input.labSorter];
  if (!speed) return calc;
  for (const u of calc.units) {
    const f = factory(u.factoryId, calc.latitude, calc.zone);
    const r = recipe(u.recipeId);
    if (u.stacks == null) {
      fitSorters(calc, u, f, r, speed);
      continue;
    }
    if (sideItemOf(f, r, u, calc.flows) == null) continue;

    // 夹带只移走产物。上下各三槽都占满，不能并排加根，需求大的先给近轨（同 sorterLimited）。
    const rates = calc.flows.filter((fl) => fl.to === u.id).map((fl) => fl.rate).sort((a, b) => b - a);
    if (rates.length !== 6) continue;
    const headroom = DEFAULTS.headroom;
    const machines = Math.ceil(u.exact - EPS);
    let stacks = u.stacks;
    for (const [i, rate] of rates.entries()) {
      const capacity = speed[1 + Math.floor(i / 2)];
      stacks = Math.max(stacks, Math.ceil((rate * headroom) / (capacity + EPS)));
    }
    // 侧面每叠只装一根。layout/score.js 按整叠满产算，不能用平均需求替代；极地夹带要伸两格。
    const perLevel = u.outputRate / u.exact;
    const maxLevels = Math.floor((speed[labSide(calc.zone).off - 2] + EPS) / (perLevel * headroom));
    stacks = Math.max(stacks, Math.ceil(machines / maxLevels));
    if (stacks <= u.stacks || stacks > machines) continue; // 一台一叠也不够时照旧交给规划器报错
    u.count = u.stacks = stacks;
    u.levels = Math.ceil(machines / stacks);
    u.labs = stacks * u.levels;
    calc.sideLabSplit = true; // 新分叠的图才用夹带组的高纬度排法，原来喂得过来的图不变
  }
  return calc;
}

/** 实际轨距比预估远时，给运力不足的组加一台。已分摊的组和相邻工厂会争近轨，连同直接相接、单根伸两格不够的组一起试。tier 是现在用的那档 */
export function spreadSorterLoad(calc, slow, tier = '2014') {
  const failed = new Set(slow);
  const fitted = new Set(calc.sorterFit?.map(f => f.unit));
  const adjacent = new Set();
  for (const { from, to } of calc.flows) {
    if (!fitted.has(from) && !fitted.has(to)) continue;
    if (failed.has(from)) adjacent.add(to);
    if (failed.has(to)) adjacent.add(from);
  }
  const sorterFit = [...(calc.sorterFit ?? [])];
  const units = calc.units.map(u => {
    if (u.stacks != null) return u;
    if (!failed.has(u.id) && !(adjacent.has(u.id) && calc.flows.some(f =>
      (f.from === u.id || f.to === u.id) && f.rate * DEFAULTS.headroom > u.count * SORTER_SPEED[tier][2]))) return u;
    sorterFit.push({ unit: u.id, item: u.item, from: u.count, to: u.count + 1 });
    return { ...u, count: u.count + 1 };
  });
  if (sorterFit.length === (calc.sorterFit?.length ?? 0)) return null;
  return { ...calc, units, sorterFit, lanePlans: undefined };
}
