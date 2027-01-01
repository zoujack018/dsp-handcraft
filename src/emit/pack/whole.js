// 全球里一块地方的大图：整条纬度带都用上，每一行在哪个纬度是定的（bands.js 的 LANES）。赤道一侧一条带 80 行，高纬度三条带 50、25、25 行，一条带一个区。
//
// 和平常的大图（index.js、cross.js）不同的几处：
//   一块的一种形状能放在哪几行是查出来的（limitsOf）：块里面照 23.4° 的格宽排，研究站、对撞机挨着的到带边上会撞；
//   几块地方拼成一张时不互相看，所以自己离分界留够（rowsOf）：站的中心让出 back − 1 行，别的建筑不伸过分界；
//   问的是「一圈放不放得下」：每份要的产能给定（need），能挑的形状是产能够的那些，worker/whole.js 换着产量问，挑放得下的最大的。
import { fromStr, reread, toStr } from '../../vendor/codec/parser.js';
import { ROW_PAD_M } from '../../gamedata.js';
import { checkWhole } from '../check.js';
import { bandProbe } from '../latitude.js';
import { LANES } from './bands.js';
import { outlineOf, turnOutline } from './outline.js';
import { countClashes, packSlots, randomFrom } from './pack.js';
import { dryStations, joinBlocks } from './join.js';
import { seamOf } from './seam.js';

/** 感应塔离分界至少几行（挨着分界那行算第 1 行）：两边各一座要隔 3.5 m，就是 3 行 */
const TOWER_BACK = 2;
const TOWER = 2201;

/**
 * 一种形状自己不撞的那几行：{ [第几条带]: [没转的, 转 180° 的] }，各写 [最南, 最北]，最下面一行从赤道数第几行；哪儿都撞的是 null。
 * 排好一块的时候算一次（worker/block.js），拼图几百回都用它。中间撞、两头不撞的只留最长的一段
 */
export function limitsOf(str, bands) {
  const bp = fromStr(str.trim()), h = bp.dragBoxSize.y;
  return Object.fromEntries(bands.map((i) => {
    const { lo, H, zone } = LANES[i];
    const hits = bandProbe(bp.buildings, { cells: zone.cells, ew: zone.ew - 0.01 }, ROW_PAD_M, true);
    const seen = new Map(), at = (row) => seen.get(row) ?? seen.set(row, hits(row)).get(row);
    const run = (rowOf) => {
      let best = null;
      for (let y = 0, from = 0; y <= H - h + 1; y++) {
        if (y <= H - h && !at(rowOf(lo + y))) continue;
        if (y > from && (!best || y - from > best[1] - best[0] + 1)) best = [lo + from, lo + y - 1];
        from = y + 1;
      }
      return best;
    };
    return [i, [run((row) => row), run((row) => -(row + h - 1))]];
  }));
}

/** 轮廓 s 放进一条带里，最下面一行能在带的第几行 [最南, 最北]（从 0 数）；一行都不行是 null。limits：limitsOf 的那一条 */
export function rowsOf(s, lane, limits) {
  const own = limits?.[s.turned ? 1 : 0];
  if (limits && !own) return null;
  let [lo, hi] = [0, lane.H - s.h];
  if (own) [lo, hi] = [Math.max(lo, own[0] - lane.lo), Math.min(hi, own[1] - lane.lo)];
  const towers = s.power.filter((p) => p.id === TOWER);
  if (lane.south) lo = Math.max(lo, Math.ceil(-0.5 - s.reach[0] - 1e-6), ...s.stations.map((p) => lane.back - 1 - p.y), ...towers.map((p) => TOWER_BACK - 1 - p.y));
  if (lane.north) hi = Math.min(hi, Math.floor(lane.H - 0.5 - s.reach[1] + 1e-6), ...s.stations.map((p) => lane.H - lane.back - p.y), ...towers.map((p) => lane.H - TOWER_BACK - p.y));
  return lo <= hi ? [lo, hi] : null;
}

/**
 * 一种形状在三条高纬带里各要占多少格：{ [第几条]: 格 }，放不进的没有。上下叠得了几份按站能站的行算（两座站隔 24 行），叠不满的行空着也算它的。
 * 站隔不到 24 行的要左右错开，多算一点
 */
export function landOf({ str, limits }, bands) {
  const bp = fromStr(str.trim()), out = {};
  for (const i of bands) {
    const lane = LANES[i], one = outlineOf(bp, lane);
    const wide = Math.min(...[one, turnOutline(one)].map((v) => wideOf(v, rowsOf(v, lane, limits?.[i]))));
    if (wide < Infinity) out[i] = wide * lane.H;
  }
  return out;
}
const STATION_ROWS = 24, ASKEW = 1.12;
/** 一份约占一条带几列：上下叠得了 n 份的，一份摊到 1/n。rows 是它最下面一行能在的 [最南, 最北] */
function wideOf(v, rows) {
  if (!rows) return Infinity;
  const span = rows[1] - rows[0], n = 1 + Math.floor(span / v.h);
  return (v.w / n) * (n > 1 && v.stations.length && span < STATION_ROWS * (n - 1) ? ASKEW : 1);
}

/** 一份在一条带里约占一圈的几成 */
const shareOf = (list, lane) => Math.min(...list.map((s) => wideOf(s, s.rows))) / lane.cells;

/**
 * 每份的候选形状。kinds：[{ need [每份要的产能], forms [{ str, cap 这种形状的产能, limits limitsOf 的, dry }] }]。
 * 产能够的都能用，先挑轮廓面积省的（同 pickOutlines 的宽严），每种带上转 180° 的。返回每份 { b 第几种块, lists 每条带里的候选 }
 */
function slotsOf(kinds, bands, { tol = 1.06, least = 4, spare = 1.15 } = {}) {
  return kinds.flatMap((k, b) => {
    const all = bands.map((i) => k.forms.map((f, s) => {
      const lane = LANES[i], one = Object.assign(outlineOf(fromStr(f.str.trim()), lane), { b, s, cap: f.cap });
      return [one, turnOutline(one)].map((v) => Object.assign(v, { rows: rowsOf(v, lane, f.limits?.[i]) })).filter((v) => v.rows);
    }).filter((l) => l.length));
    const memo = new Map();
    return k.need.map((need) => {
      if (!memo.has(need)) {
        memo.set(need, all.map((forms) => {
          const fit = forms.filter(([v]) => v.cap >= need * (1 - 1e-6)).sort((x, y) => x[0].area - y[0].area), best = fit[0]?.[0].area;
          return fit.filter(([v], n) => v.area <= best * tol || (n < least && v.area <= best * spare)).flat();
        }));
      }
      return { b, lists: memo.get(need) };
    });
  });
}

/** 每份放哪条带：占的几成乘上 gain（上一回真装出来比估的宽几倍），让最满的那条最不满。cost[份][带]，返回每份在第几条 */
function deal(cost, gain, rnd) {
  const L = gain.length, at = new Int32Array(cost.length), load = new Float64Array(L);
  const w = cost.map((c) => c.map((x, l) => x * gain[l] * (0.97 + 0.06 * rnd()))); // 稍微打乱：几个种子各试一种分法
  const order = w.map((_, i) => i).sort((i, j) => Math.min(...w[j]) - Math.min(...w[i]));
  for (const i of order) {
    let to = 0;
    for (let l = 1; l < L; l++) if (load[l] + w[i][l] < load[to] + w[i][to]) to = l;
    at[i] = to;
    load[to] += w[i][to];
  }
  const worst = (a, b, x, y) => Math.max(...load.map((v, l) => (l === a ? x : l === b ? y : v)));
  const none = (l, but) => !at.some((x, i) => x === l && i !== but); // 一条带至少留一份
  for (let turn = 0; turn < 200; turn++) {
    const now = Math.max(...load), top = load.indexOf(now);
    let best = null;
    for (const i of order) {
      if (at[i] !== top) continue;
      for (let l = 0; l < L; l++) {
        if (l === top) continue;
        const v = worst(top, l, load[top] - w[i][top], load[l] + w[i][l]);
        if (v < (best?.v ?? now) - 1e-9 && !none(top, i)) best = { v, i, l, j: -1 };
        for (const j of order) {
          if (at[j] !== l) continue;
          const u = worst(top, l, load[top] - w[i][top] + w[j][top], load[l] - w[j][l] + w[i][l]);
          if (u < (best?.v ?? now) - 1e-9) best = { v: u, i, l, j };
        }
      }
    }
    if (!best) break;
    const { i, l, j } = best;
    load[top] -= w[i][top];
    load[l] += w[i][l];
    at[i] = l;
    if (j >= 0) {
      load[l] -= w[j][l];
      load[top] += w[j][top];
      at[j] = top;
    }
  }
  return at;
}

/** 几条带时分法不好就换，最多几回 */
const ROUNDS = 6;

/**
 * 装一回。kinds 见 slotsOf；bands 用哪几条带（从南到北，挨着的）；fill：只问一圈放不放得下，放得下就停；steps 一条带做多少活。
 * 返回 { full 最满的那条带用了一圈的几成（首尾也不碰，≤ 1 才贴得下；装不了是 Infinity）, lanes [{ W 几格宽, ring 最少一圈几格 }], at [{ b, s 第几种形状, turned, lane 第几条, x, y }] 按份的先后, steps }
 */
export function packWhole(kinds, { bands, fill = false, steps, seed = 1, rounds = ROUNDS, quit = Infinity }) {
  const slots = slotsOf(kinds, bands);
  const lanes = bands.map((i) => LANES[i]);
  const cost = slots.map(({ lists }) => lists.map((l, k) => (l.length ? shareOf(l, lanes[k]) : Infinity)));
  const lost = cost.findIndex((c) => !c.some(Number.isFinite));
  if (lost >= 0 || slots.length < bands.length) return { full: Infinity, lanes: [], at: [], lost: slots[lost]?.b ?? null, steps: 0 };
  const rnd = randomFrom(seed + 7919);
  const seams = lanes.slice(1).map((lane, k) => seamOf(lanes[k], lane));
  let gain = lanes.map(() => 1), best = null, used = 0;
  const seen = new Set();
  for (let r = 0; r < (lanes.length > 1 ? rounds : 1); r++) {
    const at = lanes.length > 1 ? deal(cost, gain, rnd) : new Int32Array(slots.length);
    if (seen.has(at.join())) continue;
    seen.add(at.join());
    // 从南到北一条条装，南边装好的是北边的墙。有一条带一份都没分到的不要
    const got = [];
    for (let l = 0; l < lanes.length; l++) {
      const mine = slots.map((_, i) => i).filter((i) => at[i] === l);
      if (!mine.length) break;
      const walls = l ? new seams[l - 1].Walls(got[l - 1].at, true) : null;
      const q = packSlots(mine.map((i) => slots[i].lists[l]), { steps, seed: seed + r, walls, enough: fill ? 1 : 0, circle: lanes[l].cells });
      got.push({ ...q, mine });
      used += q.steps;
    }
    if (got.length < lanes.length) continue;
    const full = Math.max(...got.map((q, l) => q.ring / lanes[l].cells));
    if (!best || full < best.full) best = { full, got };
    if (fill && (full <= 1 || (r && best.full > quit))) break;
    const guess = got.map((q, l) => q.mine.reduce((sum, i) => sum + cost[i][l], 0));
    gain = gain.map((g, l) => {
      const real = got[l].ring / lanes[l].cells / guess[l];
      if (fill && got[l].ring <= lanes[l].cells) return Math.min(g, real); // 放得下就停的，多宽是随便摆的，只知道不会更宽
      return r ? (g + real) / 2 : real;
    });
  }
  if (!best) return { full: Infinity, lanes: [], at: [], lost: null, steps: used };
  const at = [];
  best.got.forEach((q, lane) => q.at.forEach(({ v, x, y }, k) => { at[q.mine[k]] = { b: v.b, s: v.s, turned: v.turned, lane, x, y, w: v.w, h: v.h }; }));
  return { full: best.full, lanes: best.got.map(({ W, ring }) => ({ W, ring })), at, hit: best.got.reduce((n, q) => n + countClashes(q), 0), steps: used };
}

/**
 * 摆好的拼成一张蓝图，整张查一遍。forms：每种块的形状 [{ str, dry }]；place 是 packWhole 的；站格的几项同 packBlocks。
 * 每个区写满整条带的行数，所以第一个区的最下面一行就是带的第 0 行。返回 { str, h, lanes, missing, errors, nets 供电连成几张网 }
 */
export function buildWhole(forms, place, { bands, title, icons, desc, slot = 20000, local = [], caps = [] }) {
  const read = new Map();
  const outline = ({ b, s, turned }, lane) => {
    const k = `${b} ${s} ${turned} ${lane.key}`;
    if (!read.has(k)) {
      const one = Object.assign(outlineOf(fromStr(forms[b][s].str.trim()), lane), { b, s });
      read.set(k, turned ? turnOutline(one) : one);
    }
    return read.get(k);
  };
  const buildings = [], areas = [], missing = [];
  let first = null, north = 0;
  bands.forEach((i, l) => {
    const lane = LANES[i], at = place.at.filter((a) => a.lane === l).map((a) => ({ v: outline(a, lane), x: a.x, y: a.y }));
    const bp = joinBlocks({ W: place.lanes[l].W, at }, { title, icons, desc, slot, local: new Set(local), caps: new Map(caps) });
    const base = buildings.length;
    for (const b of bp.buildings) {
      b.areaIndex = l;
      b.index += base;
      if (b.outputObjIdx >= 0) b.outputObjIdx += base;
      if (b.inputObjIdx >= 0) b.inputObjIdx += base;
      buildings.push(b);
    }
    // 子区的位置从父区的左下角算（parentIndex 是南边挨着的那个区）
    areas.push({ index: l, parentIndex: l - 1, tropicAnchor: 0, areaSegments: lane.cells / 5, anchorLocalOffset: { x: 0, y: l ? LANES[bands[l - 1]].H : 0 }, size: { x: place.lanes[l].W, y: lane.H } });
    missing.push(dryStations(at, forms.map((k) => k.map((f) => f.dry))));
    first ??= bp;
    north += lane.H;
  });
  const x = Math.max(...areas.map((a) => a.size.x));
  const bp = { ...first, cursorOffset: { x: areas[0].size.x >> 1, y: areas[0].size.y >> 1 }, cursorTargetArea: 0, dragBoxSize: { x, y: north }, primaryAreaIdx: 0, areas, buildings };
  const { errors, power } = checkWhole(reread(bp), zonesOf(bands), { missingWarpers: missing });
  return { str: toStr(bp), h: north, lanes: place.lanes, missing, errors, nets: power.nets };
}
const zonesOf = (bands) => bands.map((i) => LANES[i].zone);
/** 拼好以后又加了东西（信标）的整张再查一遍 */
export const wholeErrors = (str, bands, missing) => checkWhole(str, zonesOf(bands), { missingWarpers: missing }).errors;
