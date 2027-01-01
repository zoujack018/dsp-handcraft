// 定大小：一份图纸（几层图案、谁比谁大多少）放大缩小到正好合目标。先用估的数二分，再用准数修到不越线。
// 目标：watts 至少发这么多电；rockets、sails 最多用这么多；hours 最多几小时吸满帆（absorb 是太阳帆吸附几级）。给了几样就都要守
import { beads, check } from './sheet.js';
import { assemble, count, fillHours, measure, rocketsAt, sailsAt } from './build.js';
import { CP_WATTS, SP_WATTS } from '../view/sphere.js';

/** 层和层最少隔 1000 米，离最里面那颗行星的轨道最少 2200 米（DysonSphere.QueryLayerRadius） */
export const LAYER_GAP = 1000, PLANET_GAP = 2200, MAX_LAYERS = 10;

/** 图纸能放多大：最里一层不比 star.min 小、最外一层不比 star.max 大（挤的层由 radii 往外推） */
export function sizeRange(layers, star) {
  const r = layers.map((l) => l.ratio).sort((a, b) => a - b);
  return [star.min / r[0], star.max / r.at(-1)];
}
/** 离行星轨道多近不能放层。常见恒星（star.js）只知道行星大概在哪儿，让得宽一点 */
export const awayFrom = (star) => star.gap ?? PLANET_GAP;
/** 每层的半径。撞上行星轨道的往外（放不下就往里）挪，挪了挤到别层的跟着挪；放不进这颗星、或者靠轮廓认的作品（l.tight）被挪得走了样的，回 null */
export function radii(layers, size, star) {
  const order = layers.map((l, i) => ({ i, r: Math.round(l.ratio * size) })).sort((a, b) => a.r - b.r), out = [], away = awayFrom(star);
  const clear = (r) => !star.planet || Math.abs(star.planet - r) >= away;
  let last = -Infinity;
  for (const x of order) {
    let r = Math.max(x.r, last + LAYER_GAP);
    if (!clear(r)) r = r < star.planet && star.planet - away >= last + LAYER_GAP ? Math.floor(star.planet - away) : Math.ceil(star.planet + away);
    out[x.i] = last = r;
  }
  if (last > star.max + 0.5) return null;
  // tight：这几层之间最多被拉开几倍
  const off = layers.flatMap((l, i) => (l.tight ? [out[i] / l.ratio] : [])), most = Math.max(...layers.map((l) => l.tight ?? 0));
  return off.length && Math.max(...off) / Math.min(...off) > most ? null : out;
}
/** 哪几段大小放得下：[[小, 大], …]。靠轮廓认的作品跨不过行星轨道，中间会断开 */
function spans(layers, star) {
  const [lo, hi] = sizeRange(layers, star), ok = (x) => !!radii(layers, x, star), n = 48, all = [];
  if (lo > hi) return all;
  const edge = (good, bad) => { for (let i = 0; i < 14; i++) { const c = (good + bad) / 2; if (ok(c)) good = c; else bad = c; } return good; };
  let from = null, last = null;
  for (let i = 0; i <= n; i++) {
    const x = lo + ((hi - lo) * i) / n, y = ok(x);
    if (y && from === null) from = last === null ? x : edge(x, last);
    if (!y && from !== null) { all.push([from, edge(last, x)]); from = null; }
    last = x;
  }
  if (from !== null) all.push([from, hi]);
  return all;
}
/** 在放得下的几段里找用掉目标 want 成的大小：电要最小的够的，材料要最大的不超的。都不行回 null */
function sizeFor(want, spans, full, most) {
  for (let [a, b] of most ? [...spans].reverse() : spans) {
    if (most ? full(a) > want : full(b) < want) continue;
    if (most ? full(b) <= want : full(a) >= want) return most ? b : a;
    for (let i = 0; i < 36; i++) { const c = (a + b) / 2; if (full(c) < want) a = c; else b = c; }
    return most ? a : b;
  }
  return null;
}
export const wattsOf = (rockets, sails, star) => (rockets * SP_WATTS + sails * CP_WATTS) * star.luminosity;
export const capped = (goal) => !!(goal.rockets || goal.sails);
/** 用掉目标的几成，取最紧的。电是「至少」，火箭和帆是「最多」 */
function fullness(goal, { rockets, sails, watts }) {
  return capped(goal) ? Math.max(goal.rockets ? rockets / goal.rockets : 0, goal.sails ? sails / goal.sails : 0) : watts / goal.watts;
}
const meets = (goal, c) => (!goal.rockets || c.rockets <= goal.rockets) && (!goal.sails || c.sails <= goal.sails) && (capped(goal) || c.watts >= goal.watts);
/** 这份图纸放大 size 倍，用掉目标几成（估的）；放不进回 null */
export function rough(layers, size, goal, star) {
  const R = radii(layers, size, star), m = layers.map((l) => (l.sheet.measured ??= measure(l.sheet)));
  if (!R) return null;
  const rockets = m.reduce((a, x, i) => a + rocketsAt(x, R[i]), 0), sails = m.reduce((a, x, i) => a + sailsAt(x, R[i]), 0);
  return fullness(goal, { rockets, sails, watts: wattsOf(rockets, sails, star) });
}
/** 照估的数定大小，最接近目标的：电往上够，材料往下够。回 { size, full 用掉几成 }，够不着回 null */
export function settle(layers, goal, star) {
  const full = (size) => rough(layers, size, goal, star) ?? Infinity, size = sizeFor(1, spans(layers, star), full, capped(goal));
  return size === null ? null : { size, full: full(size) };
}
/** 估几小时吸满：最忙的节点占这一层的几成和大小几乎无关，在 4000 米上数一遍就够 */
function roughHours(layers, size, goal, star) {
  const R = radii(layers, size, star), share = layers.map((l, i) => {
    const m = (l.sheet.measured ??= measure(l.sheet)), one = (l.sheet.crowd ??= (() => { const c = count(assemble([{ sheet: l.sheet, radius: 4000 }])); return c.sails ? c.share / c.sails : 0; })());
    return one * sailsAt(m, R[i]);
  });
  return fillHours({ share: Math.max(...share) }, goal.absorb ?? 0);
}
/** 差这么多以内就算正好 */
const NEAR = 0.01;
/** 要的电是「至少」，可是超出这么多倍的不算数：层多的花样在大恒星上最小也很大，白造 */
export const OVER = 1.5;

/** near：上一回（同一份图纸、节点疏密不同）的结果，从它那儿接着找，少数几遍准数 */
function sized(layers, goal, star, near = null) {
  const [low, high] = sizeRange(layers, star), room = spans(layers, star), most = capped(goal);
  if (low > high) return { miss: 'big' };
  if (!room.length) return { miss: 'small', at: 0 };
  const full = (size) => rough(layers, size, goal, star) ?? Infinity, lo = room[0][0], top = room.at(-1)[1];
  const exact = (size) => {
    const R = radii(layers, size, star);
    if (!R) return null;
    const sphere = assemble(layers.map((l, k) => ({ ...l, radius: R[k] }))), c = count(sphere), watts = wattsOf(c.rockets, c.sails, star), now = { ...c, watts, layers: c.layers.map((l) => ({ ...l, watts: wattsOf(l.rockets, l.sails, star) })) };
    return { sphere, size, ...now, full: fullness(goal, now), ok: meets(goal, now) };
  };
  if (most && full(lo) > 1.03) return { miss: 'big', at: full(lo) };
  if (!most && full(top) < 0.97) return { miss: 'small', at: full(top) };
  const solve = (want) => sizeFor(want, room, full, most) ?? (most ? lo : top);
  // 线的两边各记最近的一个，往中间夹。合不上（最小的也超、最大的也不够）就是放不进
  let best = null, want = near?.want ?? 1;
  for (let i = 0; i < 7; i++) {
    const c = exact(solve(want));
    if (!c) break;
    c.want = want;
    if (c.ok && (!best || Math.abs(c.full - 1) < Math.abs(best.full - 1))) best = c;
    if (best && Math.abs(best.full - 1) < NEAR / 2) break;
    want *= (most ? 1 - 0.0012 * (i + 1) : 1 + 0.0012 * (i + 1)) / c.full;
    want = Math.max(0.5, Math.min(1.5, want));
  }
  if (!best) { const end = exact(most ? lo : top); if (end?.ok) best = end; }
  if (best && !most && best.full > OVER) return { miss: 'big', at: best.full };
  return best ?? { miss: most ? 'big' : 'small', at: full(most ? lo : top) };
}

/** 节点串得多密，从不串到最密（度） */
const STEPS = [0, 15, 10, 7.5, 6, 5, 4.3];
function strung(layers, step, latitude) {
  if (!step) return layers;
  return layers.map((l) => { const kept = (l.sheet.strung ??= new Map()), key = `${step},${latitude}`; if (!kept.has(key)) kept.set(key, beads(l.sheet, step, latitude)); return { ...l, sheet: kept.get(key) }; });
}

/**
 * 把图纸放到合目标的大小。layers: [{ ratio, rot, sheet, colors, proto, cells }]，goal: { watts | rockets、sails, hours, absorb }，
 *  star: { min, max, planet 最里面那颗行星的轨道半径（米，没有就不给）, gap 离它多远, luminosity }，latitude 应力系统到多少度。
 * 火箭和帆两样都给了，大小跟着紧的那样走，松的火箭拿去多串节点。
 * 回 { sphere 写蓝图用的对象, on 最后用的图纸（换颜色用）, rockets, sails, watts, hours, full 用掉目标几成, step 节点串得多密, layers }；
 * 做不到的回 { miss: 'small' 还不够大 | 'big' 最小也超了 | 'slow' 来不及吸满, at 到目标的几成；slow 的是最快几小时 }
 */
export function fit(layers, goal, star, latitude = 90) {
  const again = (k, near) => { const on = strung(layers, STEPS[k], latitude), c = sized(on, goal, star, near); return c.miss ? c : { ...c, on, step: STEPS[k], hours: fillHours(c, goal.absorb ?? 0) }; };
  let best = null, fast = Infinity;
  if (!goal.hours) best = again(0);
  // 要在几小时内吸满：从不串到最密，估着来得及的才算准数。都来不及就回最快的
  else for (const k of STEPS.keys()) {
    const on = strung(layers, STEPS[k], latitude), s = settle(on, goal, star);
    if (!s) { if (!k) return again(0).miss ? again(0) : { miss: capped(goal) ? 'big' : 'small', at: 1 }; continue; }
    const h = roughHours(on, s.size, goal, star), c = h <= goal.hours * 1.2 ? again(k) : null;
    if (c?.miss === 'big' && !k) return c;
    fast = Math.min(fast, c?.hours ?? h);
    if (c && !c.miss && c.hours <= goal.hours) { best = c; break; }
  }
  if (!best) return { miss: 'slow', at: fast };
  if (best.miss) return best;
  // 火箭有剩：同样大小下串到火箭正好够的最密一档（串节点不改帆数）
  if (goal.rockets && goal.sails && best.rockets < goal.rockets * 0.93) {
    const R = radii(layers, best.size, star), need = (k) => strung(layers, STEPS[k], latitude).reduce((a, l, i) => a + rocketsAt((l.sheet.measured ??= measure(l.sheet)), R[i]), 0);
    let k = STEPS.length - 1;
    while (k > STEPS.indexOf(best.step) && need(k) > goal.rockets) k--;
    if (k > STEPS.indexOf(best.step)) { const c = again(k, best); if (!c.miss && c.sails >= best.sails * 0.97 && c.watts > best.watts && !(goal.hours && c.hours > goal.hours)) best = c; }
  }
  return best;
}
/** 手画画不画得出来：每层过一遍，回第一处不合的 */
export function legal(layers, latitude) {
  if (layers.length > MAX_LAYERS) return { rule: 'layers' };
  for (const l of layers) { const bad = (l.sheet.bad ??= new Map()); if (!bad.has(latitude)) bad.set(latitude, check(l.sheet, latitude)[0] ?? null); if (bad.get(latitude)) return bad.get(latitude); }
  return null;
}
