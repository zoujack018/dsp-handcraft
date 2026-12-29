// 高纬度的大图：各块分到 46.8° 线南、线北两条带里，各装各的，再对着线拼成一张两区的蓝图。
//
// 线南 50 行、一圈 800 格，线北 25 行、一圈 600 格；两条带一格的宽不一样，东西向用经度说话：一圈 2400 份，线南一格 3 份、线北一格 4 份。
// 先装线南，再装线北：线南摆好的块对线北来说是挡路的墙（seam.js 的 Walls）。块和块之间没有带子，货由站来送，所以线两边各摆各的。
import { fromStr, toStr } from '../../vendor/codec/parser.js';
import { crossBands } from '../../gamedata.js';
import { checkBlueprint, checkTwoAreas, crossPower } from '../check.js';
import { NORTH, SOUTH } from './bands.js';
import { outlineOf, pickOutlines, placedOutlines } from './outline.js';
import { countClashes, packSlots, ringOf } from './pack.js';
import { dryStations, joinBlocks } from './join.js';
import { seamOf } from './seam.js';

const LINE = crossBands(['mid', 'high']);
/** 线南一格、线北一格各几份经度（3、4）；线两边各一份最少错开几份；线南摆好的挡住线北哪几段 */
const { US, UN, apart, Walls } = seamOf(SOUTH, NORTH);
export { apart };

/** 绕一圈时首尾在星球背面碰头：一圈最少几份经度才不碰（≥ 整张的长）。线南、线北各自的照赤道那样算，再加上隔着线的 */
export function crossRing(qs, qn) {
  let ring = US * ringOf(qs);
  if (!qn.at.length) return ring;
  ring = Math.max(ring, UN * ringOf(qn));
  for (const a of qs.at)
    for (const b of qn.at) {
      const [right, left] = apart(a.v, a.y, b.v, b.y);
      ring = Math.max(ring, US * a.x + right - UN * b.x, UN * b.x + left - US * a.x);
    }
  return ring;
}

/** 一块在一条带里约占几份经度：高过半条带的独占一溜 */
const share = (list, band, unit) => Math.min(...list.map((s) => (s.h > band.H / 2 ? s.w : (s.w * s.h) / (band.H - 2)))) * unit;

/** 每种块几份放线北：从放线北最划算的起一份份挪，挪到两边一样长 */
function split(blocks) {
  const total = blocks.reduce((n, b) => n + b.n, 0);
  const cost = blocks.map((b, i) => ({ i, n: b.n, s: b.south.length ? share(b.south, SOUTH, US) : Infinity, t: b.north.length ? share(b.north, NORTH, UN) : Infinity }));
  const north = blocks.map(() => 0);
  let S = 0;
  let N = 0;
  for (const c of cost) {
    if (c.s === Infinity) {
      north[c.i] = c.n;
      N += c.n * c.t;
    } else S += c.n * c.s;
  }
  for (const c of cost.filter((x) => x.s < Infinity && x.t < Infinity).sort((x, y) => x.t / x.s - y.t / y.s))
    for (let k = 0; k < c.n; k++) {
      if (Math.max(S - c.s, N + c.t) >= Math.max(S, N) || north.reduce((n, x) => n + x, 1) >= total) break; // 线南至少留一份
      S -= c.s;
      N += c.t;
      north[c.i]++;
    }
  return { north, cost };
}

/** 两边长短差太多时挪一份再装，最多几回 */
const ROUNDS = 5;

/** 装一回做几步。8 个种子各走 3000 步，和 4 个各走 20000 步一样窄（2026/12/24，4 题），快几倍 */
export const CROSS_STEPS = 3000;
/** 一圈几份经度 */
export const CROSS_CIRCLE = 2400;
/** 线南那区几行、两区各按哪条带查 */
export const SOUTH_ROWS = SOUTH.H;
export const CROSS_ZONES = [SOUTH.zone, NORTH.zone];
/** 拼好的图整张查一遍，回报错 */
export function crossErrors(str, missing) {
  return (fromStr(str.trim()).areas.length > 1 ? checkTwoAreas(str, { missingWarpers: missing }) : checkBlueprint(str, { zone: SOUTH.zone, missingWarpers: missing?.[0] })).errors;
}

/**
 * 拼一张，和 index.js 的 packBlocks 一样分两步：layCross 摆，buildCross 拼成图、整张查一遍。高过 25 行的形状只进得了线南。
 * 返回 { W 线南几格宽, Wn 线北几格宽, long 一共占几份经度, ring 绕一圈时首尾不碰最少要几份（一圈 2400）, at [{ b, s 第几个串, north 在不在线北, x, y, w, h, turned }]，线南的在前, hit, steps, log }，
 * 摆不了的多一项 errors
 */
export function layCross(blocks, { steps = CROSS_STEPS, seed = 1, rounds = ROUNDS } = {}) {
  const read = (strs, band, b) => pickOutlines(strs.map((str, s) => Object.assign(outlineOf(fromStr(str.trim()), band), { b, s })));
  const lists = blocks.map((k, b) => ({ n: k.n, south: read(k.strs, SOUTH, b), north: read(k.strs, NORTH, b) }));
  const none = lists.findIndex((l) => l.n > 0 && !l.south.length && !l.north.length);
  if (none >= 0) return { W: 0, Wn: 0, long: 0, ring: 0, at: [], errors: [`第 ${none + 1} 块线南线北都放不下`], hit: 0, steps: 0 };
  const { north, cost } = split(lists);
  const seen = new Set();
  let best = null;
  let used = 0;
  const log = [];
  for (let k = 0; k < rounds && !seen.has(north.join()); k++) {
    seen.add(north.join());
    const slots = (side) => lists.flatMap((l, b) => Array.from({ length: side ? north[b] : l.n - north[b] }, () => (side ? l.north : l.south)));
    const [ss, ns] = [slots(0), slots(1)];
    if (!ss.length) break;
    const qs = packSlots(ss, { steps, seed: seed + k });
    const walls = new Walls(qs.at);
    const qn = ns.length ? packSlots(ns, { steps, seed: seed + k, walls, enough: Math.floor((US * qs.W) / UN) }) : { W: 0, at: [], steps: 0, gaps: null };
    used += qs.steps + qn.steps;
    const long = Math.max(US * qs.W, UN * qn.W);
    log.push([north.reduce((a, x) => a + x, 0), qs.W, qn.W]);
    if (!best || long < best.long) best = { long, qs, qn };
    // 长的那边挪一份给短的：挑挪过去以后两边最齐的
    const [S, N] = [US * qs.W, UN * qn.W];
    const toNorth = S > N;
    const move = cost.filter((c) => (toNorth ? c.t < Infinity && north[c.i] < c.n : c.s < Infinity && north[c.i] > 0))
      .map((c) => ({ c, long: toNorth ? Math.max(S - c.s, N + c.t) : Math.max(S + c.s, N - c.t) })).sort((x, y) => x.long - y.long)[0];
    if (!move || move.long >= long) break;
    north[move.c.i] += toNorth ? 1 : -1;
  }
  if (!best) return { W: 0, Wn: 0, long: 0, ring: 0, at: [], errors: ['都只能放线北'], hit: 0, steps: used };
  const { qs, qn } = best;
  return {
    W: qs.W, Wn: qn.W, long: best.long, ring: crossRing(qs, qn),
    at: [...qs.at.map((a) => [a, false]), ...qn.at.map((a) => [a, true])].map(([{ v, x, y }, up]) => ({ b: v.b, s: v.s, north: up, x, y, w: v.w, h: v.h, turned: v.turned })),
    hit: (qs.gaps ? countClashes(qs) : 0) + (qn.gaps ? countClashes(qn) : 0), steps: used, log,
  };
}

/** 照 layCross 摆好的拼成一张，在摆法上再加 { str, h: 75, missing, errors, seam, nets 供电连成几张网 }。slot 起的几项同 buildBlocks */
export function buildCross(blocks, lay, { slot = 20000, local = [], caps = [], title, icons, desc } = {}) {
  const side = (north, W, band) => ({ W, at: placedOutlines(blocks, lay.at.filter((a) => a.north === north), band) });
  const [qs, qn] = [side(false, lay.W, SOUTH), side(true, lay.Wn, NORTH)];
  const two = qn.at.length > 0;
  const bp = (two ? joinCross : joinSouth)(qs, qn, { title, icons, desc, slot, local: new Set(local), caps: new Map(caps) });
  const str = toStr(bp);
  const dry = blocks.map((k) => k.dry);
  const missing = [dryStations(qs.at, dry), dryStations(qn.at, dry)]; // 线南、线北各数各的
  const check = two ? checkTwoAreas(str, { missingWarpers: missing }) : checkBlueprint(str, { zone: SOUTH.zone, missingWarpers: missing[0] });
  return {
    ...lay, str, h: bp.dragBoxSize.y, missing, errors: check.errors, seam: check.seam?.counts,
    nets: two ? crossPower(str).nets : check.warnings.some((w) => /没有连成一张网/.test(w)) ? 2 : 1,
  };
}

/** 摆好就拼。摆不了的 str 是 null，errors 写原因 */
export function packCross(blocks, { steps, seed, rounds, ...look } = {}) {
  const lay = layCross(blocks, { steps, seed, rounds });
  return lay.errors ? { ...lay, str: null, h: 0, nets: 0 } : buildCross(blocks, lay, look);
}

/** 东西少，一条带就够：单区的图 */
function joinSouth(qs, qn, opts) {
  const bp = joinBlocks(qs, opts);
  return { ...bp, areas: [{ ...bp.areas[0], areaSegments: LINE.south.cells / 5 }] };
}

/** 两边摆好的拼成一张两区的蓝图：线南那区占满 50 行，顶边挨着线 */
function joinCross(qs, qn, opts) {
  const south = joinBlocks(qs, opts);
  const north = joinBlocks(qn, opts);
  const base = south.buildings.length;
  for (const b of north.buildings) {
    b.areaIndex = 1;
    b.index += base;
    if (b.outputObjIdx >= 0) b.outputObjIdx += base;
    if (b.inputObjIdx >= 0) b.inputObjIdx += base;
  }
  const [x0, x1] = [{ x: qs.W, y: SOUTH.H }, { x: qn.W, y: north.dragBoxSize.y }];
  return {
    ...south,
    cursorOffset: { x: x0.x >> 1, y: x0.y >> 1 },
    cursorTargetArea: 0,
    dragBoxSize: { x: x0.x, y: x0.y + x1.y },
    primaryAreaIdx: 0,
    areas: [
      { index: 0, parentIndex: -1, tropicAnchor: 0, areaSegments: LINE.south.cells / 5, anchorLocalOffset: { x: 0, y: 0 }, size: x0 },
      { index: 1, parentIndex: 0, tropicAnchor: 0, areaSegments: LINE.north.cells / 5, anchorLocalOffset: { x: 0, y: x0.y }, size: x1 },
    ],
    buildings: [...south.buildings, ...north.buildings],
  };
}
