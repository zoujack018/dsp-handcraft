// 出好几种成品的线，几道工序抢同一种料时，给被抢的料多放几台，谁都不会饿着。
// 台数都是往上取整的，下游全开时要的料会比上游能出的多一点。一种成品多出来的直接送走了，永远在多拿，另一种就一直饿着。
// 先估稳定产量（steady.js）：会缺料的那几种先后，从成品往上倒推每道工序要几台，一次补齐一整串，补完再估一遍，露出新的瓶颈就接着推。
// 一台一台挑着补不行：隔两层又被抢的料（铁块 → 齿轮 → 电动机 → 送出去和电磁涡轮），上下几道要一起加才有用。
// 估出来本来就不缺的不补，补了会多出更多的也不补（12/28 真实题里关着就够的 16 道，照最坏情况有 9 道会白补，机器平均多 8%）。
// 只出一种成品的不补：多拿的存满了就停，自己会匀过来。120 道玩家真实题里补了的 19 道，不补本来就都够（12/28）。
// 最多补全线两成（往上取整，四五台的小线也能补一台）：一分钟只要一两个的成品，一台能出好几倍，跟着它全开整条线要翻倍（16 台补到 64 台）。玩家拿箱子接，满了自己会停。
// 只有一道工序用的料也不用管：多拿的也是它自己用。
import { feedShare, sorterFed } from './sorter-fed.js';
import { EVEN_MOST } from './tuning.js';
import { num, steady } from './steady.js';

const all = (calc) => calc.units.reduce((n, u) => n + num(u), 0);

/** 研究站凑整叠多出来的几座不要：叠数、层数不变（占地一样），出图时顶上少放几座（emit/blueprint.js）。没得少的返回 null */
export function trimTops(u) {
  if (!(u.levels >= 2)) return null; // 只有一层的没有顶上可少
  const labs = Math.max(Math.ceil(u.exact - 1e-6), u.stacks * (u.levels - 1));
  return labs > 0 && labs < num(u) ? { ...u, labs } : null;
}

/** 放到 count 台（座）。研究站只能补层数，叠数不变；层数到顶、底下那座喂不过来的放不了，返回 null */
export function raised(calc, u, input, count) {
  if (count === num(u)) return u;
  if (u.stacks == null) return { ...u, count };
  const levels = Math.ceil(count / u.stacks);
  if (levels > (input.labStack ?? 15) || calc.sideLabSplit) return null;
  return sorterFed(calc, u, input.labSorter, count / u.exact / u.stacks) ? { ...u, labs: count, levels } : null;
}

const LOW = 0.98; // 少于要的这么多算缺（用户 12/28：最好 ±1%，最多 ±2%）
const HIGH = 1.02;
const EVEN_UPTO = 2000; // 台：再多的线一律切块排，每块自己补；整条的台数只用来预告，不在这里补
const UNSURE = 0.5; // 补完以后，估计会缺的先后最多占这么多，再多就不补。量过的图里一半先后会缺的真缺四成，全会缺的真缺八成多（12/28）

/**
 * 这样放台数有多不好，越小越好。缺料最要紧：几种先后里有几成会缺（平方：偶尔才缺的先后，真排出来多半不缺），加上平均缺多少；
 * 其次多出来的；再其次是多放的机器，一成机器顶一成。runs 是估出来的（steady.js），n 现在几台，base 没补过几台
 */
function costOf(runs, n, base) {
  let bad = 0, short = 0, over = 0;
  for (const got of runs) {
    let low = 0;
    for (const x of got) {
      if (LOW - x > low) low = LOW - x;
      if (x > HIGH) over += Math.min(0.5, x - HIGH) / got.length;
    }
    if (low > 1e-6) bad++;
    short += low;
  }
  return (bad / runs.length) ** 2 + (short + over / 2) / runs.length + (n - base) / base;
}
/** 几种先后里有几成会缺 */
const riskOf = (runs) => runs.filter((got) => got.some((x) => x < LOW - 1e-6)).length / runs.length;
/** 现成的一份台数有多不好，同上 */
export const costNow = (calc, caps, base) => costOf(steady(calc, caps)(), all(calc), all(base));

/**
 * 只加台数，配方、流量、用料都不变。不用补时原样返回 calc。
 * input 同 calculateLine（用到 caps：一条带每分钟运几个，made 自己做的，raw 从外面送来的）；base 是没拆过、没压过的台数，最多比它多两成
 */
export function evenSupply(calc, input = {}, base = calc) {
  const n0 = all(calc), n1 = all(base);
  const budget = Math.ceil(EVEN_MOST * n1) - (n0 - n1);
  if (new Set(calc.targets.map((t) => t.itemId)).size < 2 || !(n1 <= EVEN_UPTO)) return calc;
  const { caps = null } = input, first = calc.units.map(num);
  const guess = steady(calc, caps);
  const start = { low: LOW, plans: [] }, runs = guess(first, start);
  if (!start.plans.length) return calc;
  let best = { calc, counts: first, cost: costOf(runs, n0, n1) };
  // 先看只多分带能不能解决，再和多放台数一起比。多一条带也要占地。
  const checkWide = (fed, counts, n) => {
    if (!caps) return;
    const wide = widen(fed, caps);
    if (wide === fed) return;
    const more = steady(wide, caps)(), cost = costOf(more, n, n1) + 0.05;
    if (riskOf(more) <= UNSURE && cost < best.cost - 1e-6) best = { calc: wide, counts, cost };
  };
  checkWide(calc, first, n0);
  if (budget < 1) return best.calc;
  const seen = new Set([first.join()]);
  /** 照这份台数估一遍，比现在的好就用它；返回还会缺的那几种先后各自要几台，超了预算、研究站加不了的返回 null */
  const tryCounts = (counts, extend = true) => {
    const n = counts.reduce((a, b) => a + b, 0), key = counts.join();
    if (n - n0 > budget || seen.has(key)) return null;
    seen.add(key);
    const units = calc.units.map((u, i) => raised(calc, u, input, counts[i]));
    if (units.includes(null)) return null;
    const fed = { ...calc, units, fed: n - n0 };
    const plan = extend ? { low: LOW, plans: [] } : null;
    const got = guess(counts, plan);
    const cost = costOf(got, n, n1), risk = riskOf(got);
    if (risk <= UNSURE && cost < best.cost - 1e-6) best = { calc: fed, counts, cost };
    // 台数和分带一起试：台数够了、原来的带还卡着的，单独改哪样都没用
    if (risk > 0) checkWide(fed, counts, n);
    return plan?.plans;
  };

  // 每道工序先照要得最多的那种先后补；再试一遍不管最极端的几种先后的，免得它们把整份挤出预算
  for (const skip of new Set([0, Math.floor(UNSURE * start.plans.length)])) {
    let counts = first, plans = start.plans;
    for (let round = 0; round < 5 && plans?.length; round++) {
      const next = counts.map((v, i) => {
        const demand = plans.map((a) => a[i]).sort((a, b) => b - a);
        return Math.max(v, demand[Math.min(skip, demand.length - 1)]);
      });
      if (next.every((v, i) => counts[i] === v)) break;
      plans = tryCounts(next);
      counts = next;
    }
  }
  // 补的里面有没用的就撤掉，补得多的先试。最多试 8 组，大线也不慢
  const added = calc.units.map((u, i) => ({ u, i, add: best.counts[i] - first[i] })).filter((x) => x.add > 0);
  added.sort((a, b) => b.add - a.add || a.u.itemId - b.u.itemId || (a.u.copy ?? 0) - (b.u.copy ?? 0));
  const checks = Math.min(8, Math.ceil(120 / calc.units.length));
  for (const { i } of added.slice(0, checks)) tryCounts(best.counts.map((v, j) => (j === i ? first[i] : v)), false);
  return best.calc;
}

/** 台数已经定好的（跨线图的两块），只看要不要多分几条带。crossing 是过线的几种：对面照配方的量送，多要也没有 */
export function widened(calc, caps, crossing = []) {
  const wide = caps ? widen(calc, caps, crossing) : calc;
  if (wide === calc) return calc;
  const more = steady(wide, caps)(), n = all(calc);
  return riskOf(more) <= UNSURE && costOf(more, n, n) + 0.05 < costNow(calc, caps, calc) - 1e-6 ? wide : calc;
}

/**
 * 补够了台数，带子运不下也是白补：按要的量分的几条带，全开时装不下的料，按全开的量分带（flows 的 boost：按要的几倍算，graph.js 照它定几条带）。
 * 只管几家抢的料，和做这种料要的料；一种成品自己独用的那串不管，带子正好拦着它不多出。
 */
function widen(calc, caps, crossing = []) {
  const by = new Map(calc.units.map((u) => [u.id, u]));
  const lots = new Map(); // 一种料：谁做的 → 给哪几家
  for (const f of calc.flows) {
    if (f.byproduct) continue;
    const key = `${f.from}:${f.itemId}`;
    (lots.get(key) ?? lots.set(key, { from: f.from, itemId: f.itemId, list: [], rate: 0 }).get(key)).list.push(f);
    lots.get(key).rate += f.rate;
  }
  const all = [...lots.values()].filter((x) => x.rate > 0);
  const canOf = (x) => { const cap = by.has(x.from) ? caps.made : caps.raw; return (Math.ceil(x.rate / cap - 1e-9) * cap) / x.rate; }; // 分好的几条带能运到要的几倍
  const users = (x) => new Set(x.list.filter((f) => by.has(f.to) || !f.extra).map((f) => f.to));
  const full = new Map(calc.units.map((u) => [u.id, (num(u) * feedShare(calc, u, caps.sorter)) / u.exact]));
  const made = new Map(calc.units.map((u) => [u.id, all.filter((x) => x.from === u.id)]));
  // 只为一种成品做的那串：料也只给这一串用
  const own = new Set(calc.units.filter((u) => made.get(u.id).every((x) => x.list.every((f) => !by.has(f.to)))).map((u) => u.id));
  for (let again = true; again;) {
    again = false;
    for (const u of calc.units) if (!own.has(u.id) && made.get(u.id).every((x) => users(x).size === 1 && own.has(x.list[0].to))) { own.add(u.id); again = true; }
  }
  // 每组最多要跑多快：料是独用的，最慢的那道说了算；独用那串还受带子限制；不送出去的，下游要多少跑多少
  const need = new Map(full);
  for (const x of all) {
    const cap = by.has(x.from) ? caps.made : caps.raw; // 一台（一叠）只从一条带上拿这种料，再快也快不过一条带
    for (const f of x.list) if (by.has(f.to)) need.set(f.to, Math.min(need.get(f.to), Math.max(1, (cap * (by.get(f.to).stacks ?? by.get(f.to).count)) / f.rate)));
  }
  for (let again = true, i = 0; again && i < 100; i++) {
    again = false;
    const less = (id, v) => { if (v < need.get(id) - 1e-9) { need.set(id, v); again = true; } };
    for (const x of all) {
      const to = [...users(x)];
      if (to.length === 1 && by.has(to[0])) less(to[0], Math.min(by.has(x.from) ? need.get(x.from) : Infinity, own.has(to[0]) ? canOf(x) : Infinity));
    }
    for (const u of calc.units) {
      const out = made.get(u.id);
      if (out.length && out.every((x) => x.list.every((f) => by.has(f.to)))) less(u.id, Math.max(1, ...out.map((x) => x.list.reduce((a, f) => a + f.rate * need.get(f.to), 0) / x.rate)));
    }
  }
  const boosts = new Map();
  for (const x of all) {
    if (users(x).size === 1 && own.has(x.list[0].to)) continue;
    if (!by.has(x.from) && crossing.includes(x.itemId)) continue;
    const pace = (f) => (by.has(f.to) ? need.get(f.to) : 1);
    const want = x.list.reduce((a, f) => a + f.rate * pace(f), 0) / x.rate;
    const most = by.has(x.from) ? Math.min(want, full.get(x.from)) : want; // 做得出多少才分得出多少
    if (most <= canOf(x) + 1e-6 || want <= 1) continue;
    for (const f of x.list) boosts.set(f, 1 + (pace(f) - 1) * Math.max(0, (most - 1) / (want - 1)));
  }
  return boosts.size ? { ...calc, flows: calc.flows.map((f) => (boosts.get(f) > 1 ? { ...f, boost: boosts.get(f) } : f)) } : calc;
}
