// 增产剂的两种「自己挑」的喷法（同量产计算器顶栏的「怎么喷」，web/next/tools/calc/engine.js 的 picksFor）：
//   machines 设备最少：每道能增产也能加速的配方在两种里挑，整条线的工厂台数最少；
//   power 用电最少：每道配方在增产、加速、不喷里挑（只能加速的在加速、不喷里挑，只能增产的在增产、不喷里挑），整条线工厂用电最少。
//   last 只喷最后一道（2026/12/20 以前生成器的做法，用户 12/21「把原来的方案…作为一个新的选项」）：做目标的那几道增产（只能加速的照样加速），
//   别的都不喷。计算器没有这一种。
// 先按不取整的台数逐道挑，再按整台和满负荷用电比菜单里的四种，打平不换。
// 挑出来的写成 calculate 认的 sprayOf { 游戏配方 ID: 'extra' | 'speed' | 'none' }，喷法照 extra 算（没列的配方照默认）
import { calculate } from './calculator.js';
import { ITEMS, recipe as recipeOf } from '../gamedata.js';
import { powerDemand, SPRAY_POWER } from '../metrics/energy.js';

const WAYS = ['machines', 'power', 'last'];

/** 这道配方能换的几种（第一种是起点）；没得挑给空 */
function optionsOf(r, way) {
  const canExtra = !!(r.proliferator & 2), canSpeed = !!(r.proliferator & 1);
  if (way === 'machines') return canExtra && canSpeed ? ['extra', 'speed'] : [];
  return canExtra && canSpeed ? ['extra', 'speed', 'none'] : canExtra ? ['extra', 'none'] : ['speed', 'none'];
}

/**
 * input：calculate 的输入（要喷增产剂，input.spray 1~3）；way：'machines' | 'power' | 'last'。
 * 返回 { 游戏配方 ID: 'extra' | 'speed' | 'none' }，别的喷法、不喷时给 null。input 里原有的 sprayOf 不看（调用的一方盖在上面）
 */
export function sprayPicks(input, way, count = calculate) {
  if (!WAYS.includes(way) || !(Number(input?.spray) > 0)) return null;
  if (way === 'last') return lastPicks(input);
  const first = byRatio(input, way);
  if (!count) return first;
  const other = byRatio(input, way === 'machines' ? 'power' : 'machines');
  const speed = Object.fromEntries(Object.keys(way === 'machines' ? first : other).map((id) => [id, 'speed']));
  let best = first, min = Infinity;
  for (const picks of [first, other, {}, speed]) {
    const calc = count({ ...input, sprayMode: 'extra', sprayOf: picks });
    const n = way === 'machines' ? calc.units.reduce((t, u) => t + (u.labs ?? u.count), 0) : powerDemand(calc, {}).factories;
    if (n < min * (1 - 1e-9)) { best = picks; min = n; }
  }
  return best;
}

function byRatio(input, way) {
  const mul = 1 + (SPRAY_POWER[input.spray] ?? 0);
  const total = (picks) => {
    let n = 0;
    for (const u of calculate({ ...input, sprayMode: 'extra', sprayOf: picks }).units) {
      n += way === 'machines' ? u.exact : u.exact * (ITEMS.get(u.factoryId)?.power ?? 0) * (u.spray ? mul : 1);
    }
    return n;
  };
  // 喷了的几道配方（一道配方可能出现在几组里，按配方挑）
  const rows = [];
  for (const u of calculate({ ...input, sprayMode: 'extra', sprayOf: null }).units) {
    if (!u.spray || rows.some(([id]) => id === u.recipeId)) continue;
    const o = optionsOf(recipeOf(u.recipeId), way);
    if (o.length > 1) rows.push([u.recipeId, o]);
  }
  const picks = Object.fromEntries(rows.map(([id, o]) => [id, o[0]]));
  let cur = total(picks);
  for (let pass = 0, moved = true; moved && pass < 20; pass++) {
    moved = false;
    for (const [id, o] of rows) {
      let best = picks[id];
      for (const m of o) {
        if (m === best) continue;
        picks[id] = m;
        const t = total(picks);
        if (t < cur * (1 - 1e-9)) {
          cur = t;
          best = m;
          moved = true;
        }
      }
      picks[id] = best;
    }
  }
  return picks;
}

/** 只喷最后一道：做目标的配方增产（送出产线的副产不算），别的喷得了的配方都不喷；一道配方几组里有一组做目标就算 */
function lastPicks(input) {
  const res = calculate({ ...input, sprayMode: 'extra', sprayOf: null });
  const goals = new Set(res.targets.map((t) => t.itemId));
  const picks = {};
  for (const u of res.units) if (u.spray && picks[u.recipeId] !== 'extra') picks[u.recipeId] = goals.has(u.itemId) ? 'extra' : 'none';
  return picks;
}
