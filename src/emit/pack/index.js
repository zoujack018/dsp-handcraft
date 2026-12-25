// 大图的最后一步：各块排好的几种形状 → 贴边拼成一张 131 行高的蓝图，查一遍。
//   outline.js 每块压成几层轮廓；gaps.js 两块最近能挨多近；pack.js 摆位置；join.js 拼成一张
import { fromStr, reread, toStr } from '../../vendor/codec/parser.js';
import { freeZone, LAT_BANDS } from '../../gamedata.js';
import { checkBlueprint } from '../check.js';
import { equatorProbe, placeBand } from '../latitude.js';
import { EQUATOR } from './bands.js';
import { outlineOf, pickOutlines } from './outline.js';
import { packSlots, countClashes, ringOf } from './pack.js';
import { dryStations, joinBlocks } from './join.js';

/** 整张赤道大图高几行 */
export const { H } = EQUATOR;

/** 赤道那条带一圈几列 */
export const CIRCLE = LAT_BANDS[0].cells;
/** 宽 W 的图一圈放不放得下。传 packBlocks 回的 ring：首尾在星球背面碰头，那里也要隔开 */
export const fitsCircle = (W) => W <= CIRCLE;

/**
 * 装一回做几步。50000 步和原型照钟装 5 秒一样窄：10 题各 3 个种子，2 万步平均宽 0.3%，5 万步一样，7.5 万步窄 0.2%，15 万步窄 0.6%；
 * 5 万步在 Mac mini 上 3.3～5.5 秒（2026/12/24）。多装几个种子取最窄比一个种子多装划算：3 个种子各 2 万步比原型 5 秒窄 0.35%
 */
export const PACK_STEPS = 50000;
/**
 * 这么多份的图走几步就够。24 题各 4 个种子比过 0.5 万～5 万步（2026/12/24）：7 份以内 0.5 万步就和 5 万步一样宽（18 题一格不差），
 * 8～11 份 2 万步平均宽 0.2%、3.5 万步一样；再多的没比过，照 5 万步
 */
export const packSteps = (copies) => (copies <= 7 ? 10000 : copies <= 11 ? 35000 : PACK_STEPS);

/** 查哪 7 个南北位置：图的第 0 行落在哪一行（赤道是 0）。131 行高的图在赤道那条带里从 -80 到 -50 都放得下，-65 是正中对着赤道 */
export const PACK_SPOTS = [-80, -75, -70, -65, -60, -55, -50];

/** 一张 131 行高的图（解开的建筑表，坐标是蓝图码里存的单精度）南北能贴哪儿：free 上面 7 个位置里几个贴得下，band 正中对着赤道放时往南、往北各能挪几行 */
function placesIn(B) {
  const hits = equatorProbe(B);
  return { free: PACK_SPOTS.filter((lo) => !hits(lo)).length, band: placeBand(B, H, hits) };
}
/** 同上，收蓝图串：拼好以后又加了东西（信标）的重查一遍 */
export const placesOf = (str) => placesIn(fromStr(str.trim()).buildings);

/** 一块的一种形状（蓝图串）拼进图里以后可能落在的那些行，有没有一处放得下。哪儿都撞的（比如两台集装机只隔 2 格）拼进哪张图，那张图就哪里都贴不下 */
export function landsSomewhere(str) {
  const bp = fromStr(str.trim());
  const hits = equatorProbe(bp.buildings);
  for (let lo = PACK_SPOTS[0]; lo <= PACK_SPOTS.at(-1) + H - bp.dragBoxSize.y; lo += 5) if (!hits(lo)) return true;
  return false;
}

/**
 * 拼一张。blocks：[{ n 几份, strs: [这块的几种形状，蓝图串], dry 每种形状里哪几座站没有翘曲器（见 join.js 的 dryStations），没有可以不给 }]；steps 做多少活（同样的步数、种子、候选，哪台机器装出来都一样）；
 * slot、local、caps 见 join.js（站里每格存多少），title、icons、desc 写进蓝图头。
 * 返回（都能 postMessage）：
 *   str 蓝图串，W、h 宽高；ring 绕赤道一圈时首尾不碰最少要几列（≥ W，拿它问 fitsCircle）
 *   at [{ b 第几块, s 用的第几个串, x, y 左下角, w, h, turned }]，按块、按份的先后
 *   missing 没有翘曲器的是整张里的第几座站（从 0 起），检查只算提醒
 *   errors 独立检查的报错，hit 间距表复核撞了几对（都应该是空的、0）
 *   free 7 个南北位置里几个贴得下；band 正中对着赤道放，往南、往北各能挪几行 { south, north }，正中就撞的是 null
 *   steps 实际做了几步
 * 拼不了的（一份都没有、有的块没有不高过 131 行的形状）str 是 null，errors 写原因
 */
export function packBlocks(blocks, { steps = PACK_STEPS, seed = 1, slot = 20000, local = [], caps = [], title, icons, desc } = {}) {
  const lists = blocks.map((block, b) => pickOutlines(block.strs.map((str, s) => Object.assign(outlineOf(fromStr(str.trim())), { b, s }))));
  const none = lists.findIndex((l, b) => blocks[b].n > 0 && !l.length);
  const slots = blocks.flatMap((block, b) => Array.from({ length: block.n }, () => lists[b]));
  if (none >= 0 || !slots.length) return { str: null, W: 0, h: 0, ring: 0, at: [], errors: [none < 0 ? '一份都没有' : `第 ${none + 1} 块没有高 ${H} 行以内的形状`], hit: 0, free: 0, band: null, steps: 0 };

  const q = packSlots(slots, { steps, seed });
  const bp = joinBlocks(q, { title, icons, desc, slot, local: new Set(local), caps: new Map(caps) });
  const real = reread(bp); // 坐标按蓝图码里存的单精度查，和解开成品串一样
  const missing = dryStations(q.at, blocks.map((k) => k.dry));
  return {
    str: toStr(bp),
    W: q.W,
    h: bp.dragBoxSize.y,
    ring: ringOf(q),
    at: q.at.map(({ v, x, y }) => ({ b: v.b, s: v.s, x, y, w: v.w, h: v.h, turned: v.turned })),
    missing,
    errors: checkBlueprint(real, { zone: freeZone('equator'), missingWarpers: missing }).errors,
    hit: countClashes(q),
    ...placesIn(real.buildings),
    steps: q.steps,
  };
}
