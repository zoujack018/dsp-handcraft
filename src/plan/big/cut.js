// 大图第一步：把一条上千台的线切成块，每块再分成几份一样的，一份不超过 max 台。
//
// 和分模块（plan/modules.js 的 splitLine）不同的一处：每块自带熔炉。只吃矿的熔炉产物（铁块、铜块、石墨……）不单独成块，
// 谁用谁自己炼，块和块之间只运做好的零件。切的时候先把这些锭当外面送来的，切完再让每块自己做。
// 自带熔炉以后一块会变大，事先不知道该按多紧的上限去切，所以几档上限都切一遍，挑份数最少的。
import { calculateLine } from '../calculate.js';
import { splitLine } from '../modules.js';
import { factory, item } from '../../gamedata.js';
import { crowded, estimateArea } from './estimate.js';
import { SPILL } from './station-slots.js';
import {
  CUT_MAX, CUT_ITEMS, CUT_INFLOW, CUT_MAX_EXT as MAX_EXT, CUT_ITEMS_SLACK as ITEMS_SLACK,
  CUT_ITEMS_STEPS as ITEMS_STEPS, CUT_MACHINE_STEPS as MACHINE_STEPS, CUT_MIN_ITEMS as MIN_ITEMS,
} from '../tuning.js';

/** 按占地分份最多分几份：每道配方只剩一台了还嫌大的，再分也小不了 */
const MOST_COPIES = 200;
/** 一共几台（研究站按叠数算，一叠算一台） */
const machinesOf = (calc) => calc.units.reduce((n, u) => n + u.count, 0);

/** 每种物品的流量合计 { 物品号: 每分钟 } */
function sumByItem(flows) {
  const sum = new Map();
  for (const f of flows) sum.set(f.itemId, (sum.get(f.itemId) ?? 0) + f.rate);
  return sum;
}

/** 最大的那种外来料每分钟多少 */
const topInflow = (calc) => Math.max(0, ...sumByItem(calc.flows.filter((f) => f.from === 'RAW')).values());

/** 只吃外来料的熔炉产物：每块自己炼的就是这些。目标自己不算，它要照样做出来送走 */
function ownSmelts(calc) {
  const wanted = new Set(calc.targets.map((t) => t.itemId));
  const fromOutside = (u) => calc.flows.filter((f) => f.to === u.id).every((f) => f.from === 'RAW');
  return calc.units.filter((u) => factory(u.factoryId).kind === 'smelter' && fromOutside(u) && !wanted.has(u.itemId)).map((u) => u.itemId);
}

/** 按一档上限切一遍，回每块 { name, raw, targets, calc, machines, items, ext }，都是没分份之前的 */
function splitOnce(input, line, smelts, forBlock, limits) {
  const modules = splitLine(input, { force: true, maxExt: MAX_EXT, ...limits }, line);
  return modules.map((m) => {
    // 锭从外来料里拿掉，这一块就会自己炼
    const own = {
      name: m.name,
      raw: m.input.raw.filter((id) => !smelts.includes(id)),
      targets: m.targets.map((t) => ({ target: t.itemId, rate: t.rate })),
    };
    const calc = forBlock(own);
    const outside = calc.flows.filter((f) => f.from === 'RAW' || f.to === 'OUT');
    return { ...own, calc, machines: machinesOf(calc), items: sumByItem(calc.flows).size, ext: sumByItem(outside).size };
  });
}

/** 分成 n 份，一份要做多少：四位小数；不到 1 的多留几位，不然取整就差出百分之几。误差都不超过万分之一 */
function shareOf(rate, n) {
  const x = rate / n;
  return x >= 1 ? Number(x.toFixed(4)) : Number(x.toPrecision(5));
}

/** 这一块分几份。n0 按台数和外来料算；分开以后每道配方各自凑整，一份可能又多出几台，超了就再多分一份 */
function copiesOf(m, settings, { max, inflow, least = 1 }) {
  const n0 = Math.max(least, Math.ceil(m.machines / max), Math.ceil(topInflow(m.calc) / inflow));
  for (let n = n0; ; n++) {
    const targets = m.targets.map((t) => ({ target: t.target, rate: shareOf(t.rate, n) }));
    const machines = machinesOf(calculateLine({ ...settings, targets, raw: m.raw }));
    // 每道配方都只剩一台了，再分也少不下去。写成「不大于」：产量填得不对、台数算不出来时也停得下来
    if (!(machines > max) || machines <= m.calc.units.length) return { n, n0, targets, machines };
  }
}

/** 块和块之间要运的货：有的块要从外面进、有的块又往外送的那几种，全图合计每分钟要多少、出多少。喷涂用掉的增产剂也算（图里有配方要它时：用低一级的喷着做高一级的） */
function tradeOf(modules) {
  const flows = modules.flatMap((m) => m.calc.flows);
  const need = sumByItem(flows.filter((f) => f.from === 'RAW'));
  const supply = sumByItem(flows.filter((f) => f.to === 'OUT'));
  for (const { calc: { spray } } of modules) if (spray && need.has(spray.item)) need.set(spray.item, need.get(spray.item) + spray.rate);
  return [...need].filter(([id]) => supply.has(id)).map(([id, rate]) => ({ item: id, need: rate, supply: supply.get(id) }));
}

/**
 * 切一条线。input 是后台 lineInput 的那一份（calculate 的参数，外部供应、自选配方、逐道喷法、珍奇都已经定好），原样照用。
 * max 一份最多几台，items 一块最多几种物品，inflow 一份的一种外来料每分钟最多几件（带子、站叠层低时调用方给小的）。
 * 返回：
 *   blocks [{ id, name, n 几份, n0 只按台数和外来料算的份数, targets [{ target 物品号, rate 一份每分钟 }], raw 外来料的物品号,
 *     machines 一份几台（研究站按叠算）, calc 这一块没分份的计算结果 }]
 *   between [{ item, need, supply }] 块和块之间要运的货，全图合计每分钟
 *   over 几块的物品种数或进出种数超了上限（照样给出来，排不排得成看后面）
 * 一道配方自己就超过 max 台，或者外来料太多，靠多分几份解决，不算 over。
 *
 * 多留的余量（input.spare）不进 targets：每块的计算结果照多的算，targets 写要的数，排每块时照样带上 spare，不会乘两遍。
 */
export function cutLine(input, { max = CUT_MAX, items = CUT_ITEMS, inflow = CUT_INFLOW } = {}) {
  // 要多少出多少只管一块里怎么放（worker/block.js），怎么切照配方算，开不开一样
  const { target, rate, targets: asked, raw: outside = [], even, ...settings } = input;
  const targets = (asked?.length ? asked : [{ target, rate }]).map((t) => ({ target: item(t.target).id, rate: Number(t.rate) }));
  const raw = [...new Set(outside.map((x) => item(x).id))];
  const smelts = ownSmelts(calculateLine({ ...settings, targets, raw }));

  // 各档上限只改变怎么分，不改变用料。切的时候不带余量，算每块时再乘一次。
  const splitInput = { ...settings, spare: 1, targets, raw: [...raw, ...smelts] };
  const line = calculateLine(splitInput);
  // 只在这一次切块内复用。各档重复出现的块，目标和外供顺序也一致才算同一块。
  const memo = new Map();
  const forBlock = ({ targets, raw }) => {
    const key = JSON.stringify([targets, raw]);
    if (!memo.has(key)) memo.set(key, calculateLine({ ...settings, targets, raw }));
    return memo.get(key);
  };
  let best = null;
  for (const less of ITEMS_STEPS) {
    if (less && items - less < MIN_ITEMS) continue;
    for (const part of MACHINE_STEPS) {
      const modules = splitOnce(splitInput, line, smelts, forBlock, { maxItems: items - less, maxMachines: max * part });
      const over = modules.filter((m) => m.items > items + ITEMS_SLACK || m.ext > MAX_EXT).length;
      // 先看超没超限，再看份数。一样的留先试的（上限宽的）
      const score = over * 1e6 + modules.reduce((n, m) => n + Math.ceil(m.machines / max), 0);
      if (!best || score < best.score) best = { score, over, modules };
    }
  }

  const blocks = best.modules.map((m, id) => {
    const { n, n0, targets: one, machines } = copiesOf(m, settings, { max, inflow });
    return { id, name: m.name, n, n0, targets: one, raw: m.raw, machines, calc: m.calc };
  });
  const between = tradeOf(best.modules);
  // shared：做的东西别的块也要。这种块照配方放满：先进站存着，满了自己停，多做一点不浪费；压到正好的话，几块一凑连要交的货都不够
  if (input.even) for (const b of blocks) if (b.targets.some((t) => between.some((x) => x.item === t.target))) b.shared = true;
  return { blocks, between, over: best.over };
}

/**
 * 切好的块整体做原来的 k 倍（全球里铺满一块地方时反复调）：怎么分块不变，份数和一份的量重算。k 是 1、又不给 area 时和 cutLine 回的一样。
 * area：一份估出来最多占几格（estimateArea，spray 增产剂等级）。研究站、对撞机、精炼厂台数不多、占地大，光看台数切出来的又慢又费地。
 * tight：六七样料全从外面进的那种块（crowded）另用这个上限，不给就和别的一样
 */
export function scaleBlocks(input, blocks, k, { max = CUT_MAX, inflow = CUT_INFLOW, area = Infinity, tight = area, spray = 0 } = {}) {
  const { target, rate, targets, raw, even, ...settings } = input;
  return blocks.map((b) => {
    const all = b.targets.map((t) => ({ target: t.target, rate: t.rate * b.n * k }));
    const calc = calculateLine({ ...settings, targets: all, raw: b.raw });
    const small = crowded(calc), most = small ? tight : area, machines0 = machinesOf(calc);
    let least = 1; // 一份只剩一叠研究站还嫌大的，再分也小不了
    while (least < MOST_COPIES && estimateArea(calc, least, spray) > most && !(small && least >= machines0)) least++;
    const { n, n0, targets: one, machines } = copiesOf({ targets: all, raw: b.raw, calc, machines: machines0 }, settings, { max, inflow, least });
    return { ...b, n, n0, targets: one, machines, calc };
  });
}

/** 一块怎么排都排不出来时，对半切小：份数翻倍，一份的量和台数减半（台数是折的，每道配方各自凑整会多出一点） */
export function halve(block) {
  const { n, machines, targets, area } = block;
  return { ...block, n: n * 2, machines: machines / 2, targets: targets.map((t) => ({ ...t, rate: t.rate / 2 })), ...(area ? { area: area / 2 } : null) };
}

/**
 * 整张图里做得比用得多、会一直堆的货，每分钟多出多少：[{ item, rate }]，多的在前。没有就是空的。
 * 多半是副产的氢；目标是氢时是精炼油。站里堆满以后，出它的那几台会停，连主产物一起停，所以要告诉玩家运走。
 * targets、spare 是 cutLine 收的那份：成品本来就要运走，按余量多做的那点也不算多。
 */
export function spillOf(blocks, targets = [], spare = 1) {
  const left = new Map();
  const add = (id, rate) => left.set(id, (left.get(id) ?? 0) + rate);
  const made = new Map();
  for (const { calc } of blocks) {
    for (const f of calc.flows) {
      if (f.to === 'OUT') {
        add(f.itemId, f.rate);
        made.set(f.itemId, (made.get(f.itemId) ?? 0) + f.rate);
      }
      if (f.from === 'RAW') add(f.itemId, -f.rate);
    }
  }
  for (const t of targets) add(item(t.target).id, -Number(t.rate) * spare);
  // 不到千分之一的是取整的零头
  return [...left].filter(([id, rate]) => rate > SPILL * (made.get(id) ?? Infinity)).map(([id, rate]) => ({ item: id, rate })).sort((a, b) => b.rate - a.rate);
}
