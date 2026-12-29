// 按台数、流量看一组工厂的分拣器带不带得动。
import { factory, recipe } from '../gamedata.js';
import { canFeed, SORTER_SPEED } from '../rules/sorter.js';

/** u 每台（研究站每叠）的进出量，分拣器最好的摆法带不带得动。times：每台跑到平均的几倍。只管上下各三个槽的，别的都算带得动（同 calculate.js 的 fitSorters） */
export function sorterFed(calc, u, sorter, times = 1 / u.count) {
  const speed = SORTER_SPEED[sorter], f = factory(u.factoryId, calc.latitude, calc.zone), r = recipe(u.recipeId);
  if (!speed || Object.keys(f.slots?.top ?? {}).length !== 3 || Object.keys(f.slots?.bottom ?? {}).length !== 3 || r.inputs.length + r.outputs.length > 6) return true;
  const loads = new Map();
  for (const x of calc.flows) for (const side of [x.to === u.id && 'in', x.from === u.id && 'out']) if (side) loads.set(side + x.itemId, (loads.get(side + x.itemId) ?? 0) + x.rate * times);
  return canFeed([...loads.values()], speed);
}

/** 一台全速开，分拣器最好的摆法也只带得动几成（0～1）。machines：给台数就照这么多台平摊着算 */
export function feedShare(calc, u, sorter, machines = u.exact) {
  const ok = (k) => u.stacks != null || sorterFed(calc, u, sorter, k / machines);
  if (!sorter || ok(1)) return 1;
  let lo = 0, hi = 1;
  for (let i = 0; i < 10; i++) {
    const mid = (lo + hi) / 2;
    if (ok(mid)) lo = mid;
    else hi = mid;
  }
  return lo;
}
