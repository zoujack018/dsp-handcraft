// 成品冲过头时压回要的数。台数往上取整，一种成品整串工序都有富余，就会一直多出百分之几。
// 只要它独用的工序里有一道正好是 100%，整串就跟着它走。三招，都只用同一档工厂：
//   0. 研究站凑整叠多出来的几座不放，占地不变；
//   1. 独用的一道少放一台，正好凑整就这么办；
//   2. 凑不出来，就把一种和别家共用的料拆成两组：给它单独一组、台数正好凑整，剩下的归别家。总台数差不多，只多一条带。
// 都不行，少一台只差不到 1% 的，就按少的那点算。
import { RECIPES, recipe } from '../gamedata.js';
import { calculateLine } from './calculate.js';
import { sorterFed } from './sorter-fed.js';
import { num } from './steady.js';
import { costNow, evenSupply, raised, trimTops } from './supply.js';

const LOW = 0.99; // 按少的算，最少出要的几成
const HIGH = 1.015; // 冲过这个数才动
const EPS = 1e-6;
/** 一串工序能跑到要的几倍：看最慢的一道 */
const pace = (list) => Math.min(...list.map((u) => num(u) / u.exact));
const fits = (n, exact) => n > 0 && n >= exact - EPS && n <= exact * HIGH + EPS;

/** calc 里谁供谁：to 每组供哪几组（'OUT' 是送出去），from 每组吃哪几组的料 */
function links(calc) {
  const by = new Map(calc.units.map((u) => [u.id, u]));
  const to = new Map(calc.units.map((u) => [u.id, []]));
  const from = new Map(calc.units.map((u) => [u.id, []]));
  for (const f of calc.flows) {
    if (!by.has(f.from) || f.byproduct) continue;
    to.get(f.from).push(f);
    if (by.has(f.to)) from.get(f.to).push(f);
  }
  return { by, to, from };
}

/** 只供 top 这一串的工序，从成品往上数，近的在前 */
function ownOf(top, { by, to, from }) {
  const own = new Set([top.id]);
  const list = [top];
  for (let i = 0; i < list.length; i++) {
    for (const f of from.get(list[i].id)) {
      if (own.has(f.from) || !to.get(f.from).every((x) => own.has(x.to))) continue;
      own.add(f.from);
      list.push(by.get(f.from));
    }
  }
  return { own, list };
}

const swap = (calc, u) => ({ ...calc, units: calc.units.map((x) => (x.id === u.id ? u : x)) });

/** 能不能拆成两组：只出一种东西的普通工厂，没拆过，也不是分拣器带不动才多放了几台的 */
const splittable = (calc, u) => u.stacks == null && !u.shared && !u.split && recipe(u.recipeId).outputs.length === 1 && !calc.sorterFit?.some((f) => f.unit === u.id);

/** 把 u 供 mine 那几家的一份拆出来单独一组（n 台），剩下的留在原来那组。返回新的 calc，新组记 copy（生产图里各走各的带，见 graph.js）。拆完分拣器带不动的返回 null */
function divide(calc, u, mine, n, sorter) {
  const all = calc.flows.filter((f) => f.from === u.id);
  const share = all.filter((f) => mine.has(f.to)).reduce((a, f) => a + f.rate, 0) / u.outputRate;
  const copy = 1 + Math.max(0, ...calc.units.filter((x) => x.itemId === u.itemId).map((x) => x.copy ?? 0));
  const id = `${u.id}x${copy}`;
  const part = (s, count) => ({ ...u, exact: u.exact * s, outputRate: u.outputRate * s, count, split: true });
  const rest = part(1 - share, Math.ceil(u.exact * (1 - share) - EPS));
  const own = { ...part(share, n), id, copy };
  const units = calc.units.flatMap((x) => (x.id === u.id ? [rest, own] : [x]));
  const flows = calc.flows.flatMap((f) => {
    if (f.from === u.id && mine.has(f.to)) return [{ ...f, from: id }];
    if (f.to === u.id) return [{ ...f, rate: f.rate * (1 - share) }, { ...f, to: id, rate: f.rate * share }];
    return [f];
  });
  const spray = calc.spray?.to?.includes(u.id) ? { spray: { ...calc.spray, to: [...calc.spray.to, id] } } : null; // 要喷的名单也算上新组
  const cut = { ...calc, units, flows, ...spray };
  return [rest, own].every((x) => sorterFed(cut, x, sorter)) ? cut : null;
}

/** 一种成品（goal）压回要的数；不用压、压不了的原样返回。做了哪几步记进 log，再排时照着做（again） */
function tame(calc, goal, sorter, log) {
  let cur = calc;
  const did = [], done = (c) => (log.push(...did), c);
  let top = cur.units.find((u) => u.itemId === goal.itemId && !u.copy);
  if (!top) return calc;
  let net = links(cur);
  const outs = net.to.get(top.id);
  // 成品自己也被别的工序用：多出来的全算在送出去的那份上。先把送出去的单独拆成一组
  if (outs.some((f) => f.to !== 'OUT')) {
    const out = outs.filter((f) => f.to === 'OUT').reduce((a, f) => a + f.rate, 0) / top.outputRate;
    if ((pace(ownOf(top, net).list) - 1) / out + 1 <= HIGH || !splittable(cur, top)) return calc;
    cur = divide(cur, top, new Set(['OUT']), Math.ceil(top.exact * out - EPS), sorter);
    if (!cur) return calc;
    did.push({ cut: top.id, mine: ['OUT'] });
    net = links(cur);
    top = cur.units.find((u) => u.itemId === goal.itemId && u.copy);
  }
  let { own, list } = ownOf(top, net);
  if (pace(list) <= HIGH) {
    // 别的工序已经正好，成品那道凑整叠多出来的研究站也不放：它一放开就把带上存的吃光，再等料，产量一阵多一阵少（12/29 引力矩阵 150）
    // 少放以后最高那几叠得开满，分拣器喂不过来的不减（审查 12/29：能量矩阵 300 配低速分拣器，减了只出 98.1%）
    const v = !several(cur) && top.stacks != null && trimTops(top);
    if (!v || !sorterFed(cur, v, sorter, v.levels / v.exact)) return done(cur);
    did.push({ trim: top.id });
    return done(swap(cur, v));
  }
  for (const u of list) {
    const v = u.stacks != null && trimTops(u);
    if (!v) continue;
    cur = swap(cur, v);
    did.push({ trim: u.id });
  }
  net = links(cur);
  list = list.map((u) => net.by.get(u.id));
  if (pace(list) <= HIGH) return done(cur);
  const slow = new Set(calc.sorterFit?.map((f) => f.unit)); // 分拣器喂不过来才多放的，减了就不够
  const less = list.find((u) => u.stacks == null && !slow.has(u.id) && fits(u.count - 1, u.exact));
  if (less) {
    did.push({ less: less.id });
    return done(swap(cur, { ...less, count: less.count - 1 }));
  }
  const tried = new Set();
  for (const u of list) {
    for (const f of net.from.get(u.id)) {
      const s = net.by.get(f.from);
      if (own.has(s.id) || tried.has(s.id) || !splittable(cur, s)) continue;
      tried.add(s.id);
      const exact = (s.exact * net.to.get(s.id).filter((x) => own.has(x.to)).reduce((a, x) => a + x.rate, 0)) / s.outputRate;
      const n = [Math.round(exact), Math.ceil(exact)].find((x) => x > 0 && fits(x, exact));
      const cut = n && divide(cur, s, own, n, sorter);
      if (!cut) continue;
      did.push({ cut: s.id, mine: [...own] });
      return done(cut);
    }
  }
  return calc.units.length === cur.units.length ? done(cur) : calc; // 前面只拆出送出去的那份、没压成的不算
}

/**
 * 再排：在加了量的台数（calc）上照头一张做过的几步（log）再做一遍，哪组都不比头一张（was）少。
 * 不能重新压：头一张正好凑整才拆开的两组，加了量凑不成整，会又合回去，缺的更缺。有一步做不了的返回 null
 */
function again(calc, log, was, sorter) {
  let cur = calc;
  for (const x of log) {
    const u = cur.units.find((v) => v.id === (x.cut ?? x.trim ?? x.less));
    if (!u) return null;
    if (x.cut) {
      const mine = new Set(x.mine), part = cur.flows.filter((f) => f.from === u.id && mine.has(f.to)).reduce((a, f) => a + f.rate, 0) / u.outputRate;
      if (!(part > 0 && part < 1) || !(cur = divide(cur, u, mine, Math.ceil(u.exact * part - EPS), sorter))) return null;
    } else if (x.trim) cur = swap(cur, trimTops(u) ?? u);
    else if (u.count - 1 >= u.exact - EPS) cur = swap(cur, { ...u, count: u.count - 1 });
  }
  const had = new Map(was.units.map((u) => [u.id, u]));
  return { ...cur, units: cur.units.map((u) => (had.has(u.id) && num(had.get(u.id)) > num(u) ? raised(cur, u, { labSorter: sorter }, num(had.get(u.id))) ?? u : u)) };
}

/** 压过一遍还冲过头的成品，少一台只差一点时按几成算；没有返回 1 */
function lighter(calc, goal) {
  const top = calc.units.find((u) => u.itemId === goal.itemId && !u.copy);
  const net = top && links(calc);
  if (!top || net.to.get(top.id).some((f) => f.to !== 'OUT')) return 1;
  const { list } = ownOf(top, net);
  if (pace(list) <= HIGH) return 1;
  const short = list.map((u) => (Math.ceil(u.exact - EPS) - 1) / u.exact).filter((k) => k >= LOW);
  return short.length ? Math.max(...short) : 1;
}

/** 要的成品不止一种 */
const several = (calc) => new Set(calc.targets.map((t) => t.itemId)).size > 1;

/** 按物品编号一种一种压，目标填的先后不影响结果。back：从大的压起（先压谁，后面能拆的就不一样） */
const line = (input, targets, back, log = []) => {
  const calc = calculateLine({ ...input, even: false, ...(targets ? { targets } : null) });
  return [...calc.targets].sort((a, b) => (back ? b.itemId - a.itemId : a.itemId - b.itemId)).reduce((c, t) => tame(c, t, input.labSorter, log), calc);
};

/** 研究站已经叠到顶、或者再高就喂不过来的：多开一叠 */
const wider = (calc, u, labs) => (calc.sideLabSplit ? null : { ...u, count: u.count + 1, stacks: u.stacks + 1, labs, levels: Math.ceil(labs / (u.stacks + 1)) });

/** 压回要的数：calc 是压过的台数，scales 是各种成品按几成算（按 input.targets 的先后），多半都是 1 */
function tamed(input, back = false) {
  const scales = ((calc) => calc.targets.map((t) => lighter(calc, t)))(line(input, null, back));
  const log = [], calc = line(input, input.targets.map((t, i) => (scales[i] < 1 ? { ...t, scale: scales[i] } : t)), back, log);
  return { scales, calc, log };
}

/**
 * 只出一种的：压回要的 100% 上下。出好几种的：压过的、没压的都把抢的料补一补（supply.js），用估算里最不容易缺、多出来最少的那种，一样时不压（少拆一组料，少一条带）
 */
function choose(input) {
  // 产量一阵多一阵少、再排时多放的几台（calm.js）：别的台数都不动，只在这几道上加
  if (input.calm) {
    const { calm, ...asked } = input, first = choose(asked);
    return { ...first, calc: calm.reduce((c, [recipeId, more]) => {
      const u = c.units.find((x) => x.recipeId === recipeId && !x.copy), v = u && (raised(c, u, asked, num(u) + more) ?? wider(c, u, num(u) + more));
      return v ? swap(c, v) : c;
    }, first.calc) };
  }
  // 试跑不够、多留余量再排的（spare，worker/judge.js）：只出一种的不压，刚才就是压到正好、排出来差一点，再压又回到一样的台数。
  // 出好几种的沿用头一张挑中的做法，只加量：头一张多半靠拆出一组料才够分，不拆反而更缺（审查 12/28）；重新挑一遍又会改拆法，缺的更缺（Astra 20）
  // only 是没产够的几种，别的还照要的数；别的里头一张差一点凑整、少放了一台的，照旧少放
  if (input.spare > 1) {
    const { spare, only, ...asked } = input, first = choose(asked), { way } = first;
    const scales = only ? first.scales.map((k, i) => (only.includes(Number(input.targets[i].target)) ? 1 : k)) : input.targets.map(() => 1);
    const more = { ...input, targets: input.targets.map((t, i) => (scales[i] < 1 ? { ...t, scale: scales[i] } : t)) }, calc = calculateLine(more);
    if (!several(calc)) return { scales, calc };
    const plain = calculateLine({ ...more, even: false });
    return fittest(input, plain, [{ scales, way, log: first.log, calc: again(plain, first.log, first.calc, input.labSorter) ?? (way ? line(more, null, way === 2) : plain) }]);
  }
  const less = tamed(input);
  if (!several(less.calc)) return less;
  const plain = calculateLine({ ...input, even: false });
  return fittest(input, plain, [{ scales: input.targets.map(() => 1), calc: plain, log: [] }, less, tamed(input, true)].map((w, way) => ({ ...w, way })));
}

/** 几种台数都补一补料，挑估出来最好的。plain 是没压过没拆过的，机器多几台照它算；way：0 没压的，1 从小的压起，2 从大的压起 */
function fittest(input, plain, ways) {
  let best = null;
  const seen = new Set(); // 没压动的和没压的一样，不用再算一遍
  for (const w of ways) {
    const key = JSON.stringify([w.calc.units, w.calc.flows]);
    if (seen.has(key)) continue;
    seen.add(key);
    const calc = evenSupply(w.calc, input, plain), cost = costNow(calc, input.caps, plain);
    if (!best || cost < best.cost - 1e-6) best = { ...w, calc, cost };
  }
  return best;
}

let last = { key: '' };
/** 同一条线页面、后台前后要算好几次，记住上一次的 */
function chosen(input) {
  const key = `${RECIPES.edits}${JSON.stringify(input)}`;
  if (last.key !== key) last = { key, ...choose(input) };
  return last;
}
/** 各种成品按几成算：试跑照这个判够不够（worker/goals.js） */
export const exactScales = (input) => chosen(input).scales;

/** 产线的台数。input 同 calculateLine，要给 targets */
export const exactLine = (input) => chosen(input).calc;

/**
 * 拆带凑整（plan/splitfit.js）又多放了几台，抢料的几家可能又不够分：fit 是拆带的那一步，再补一次、再拆一次，估出来更好才用。
 * calc 是拆好的，line 是拆之前的
 */
export function refit(input, line, calc, fit) {
  const count = (c) => c.units.reduce((n, u) => n + num(u), 0);
  if (!several(calc) || count(calc) === count(line)) return calc;
  const base = calculateLine({ ...input, even: false }), again = evenSupply(calc, input, base);
  if (again === calc) return calc;
  const next = fit({ ...again, lanePlans: undefined });
  return costNow(next, input.caps, base) < costNow(calc, input.caps, base) - 1e-6 ? next : calc;
}

/** 拆成两组的料合回一组，给页面写台数、画依赖图用（那里一种物品只认一组） */
export function joined(calc) {
  const copies = calc.units.filter((u) => u.copy);
  if (!copies.length) return calc;
  const home = new Map(copies.map((u) => [u.id, calc.units.find((x) => x.itemId === u.itemId && !x.copy).id]));
  const at = (id) => home.get(id) ?? id;
  const units = calc.units.filter((u) => !u.copy).map((u) => {
    const mine = copies.filter((x) => home.get(x.id) === u.id);
    const sum = (k) => mine.reduce((a, x) => a + x[k], u[k]);
    return mine.length ? { ...u, exact: sum('exact'), outputRate: sum('outputRate'), count: sum('count') } : u;
  });
  const flows = new Map();
  for (const f of calc.flows) {
    const g = { ...f, from: at(f.from), to: at(f.to) };
    const key = [g.itemId, g.from, g.to, !!g.byproduct, !!g.extra].join();
    if (flows.has(key)) flows.get(key).rate += g.rate;
    else flows.set(key, g);
  }
  const spray = calc.spray?.to && { spray: { ...calc.spray, to: calc.spray.to.filter((id) => !home.has(id)) } };
  return { ...calc, units, flows: [...flows.values()], ...spray };
}
