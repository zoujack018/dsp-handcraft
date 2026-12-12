// 有带规划的计算入口。夹带是否可用要看成品的全部去向，等 calculate 回填 flows.from 后和 buildGraph 用同一个判断。
import { calculate } from '../calc/calculator.js';
import { factory, recipe, labSide } from '../gamedata.js';
import { SORTER_SPEED } from '../rules/sorter.js';
import { sideItemOf } from './graph.js';
import { DEFAULTS } from './route.js';

const EPS = 1e-9;

export function calculateLine(input) {
  const calc = calculate(input);
  const speed = SORTER_SPEED[input.labSorter];
  if (!speed) return calc;
  for (const u of calc.units) {
    if (u.stacks == null) continue;
    const f = factory(u.factoryId, calc.latitude, calc.zone);
    const r = recipe(u.recipeId);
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
