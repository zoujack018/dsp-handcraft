// 大图（1000 台以上的线切成块，拼成一张）里网页后台用到的函数：见 web/src/parts.js。
// 切块、菜单、站格在 src/plan/big，叠带和它的核对在 src/plan/fold，装箱在 src/emit/pack；怎么串起来在 worker/block.js 的 blockTask、worker/big.js 的 bigRun。
import { BLOCK_TIMEOUT_S, BLOCK_TIMEOUT_FACTOR, PACK_LIMIT, WHOLE_MENU, WHOLE_MENU_HIGH, WHOLE_MENU_SIZES, WHOLE_MORE, WHOLE_SIZES_HIGH } from '../../../src/plan/tuning.js';
import { relabelBlueprint } from '../../../src/codec/relabel.js';
import { H, MENU, MENU_HIGH } from '../../../src/plan/big/menu.js';
import { LANES, NORTH, SOUTH } from '../../../src/emit/pack/bands.js';
import { crowded, extOf, flowOf, smelterArea } from '../../../src/plan/big/estimate.js';

export { cutLine, halve, scaleBlocks, spillOf } from '../../../src/plan/big/cut.js';
export { crowded, estimateArea } from '../../../src/plan/big/estimate.js';
export { WHOLE_MENU, WHOLE_MENU_HIGH, WHOLE_MENU_SIZES, WHOLE_MORE } from '../../../src/plan/tuning-live.js';
export { MENU, EXTRA, MENU_HIGH, EXTRA_HIGH, HIGH_MAX, STRIP, shapeOptions } from '../../../src/plan/big/menu.js';
export { slotCaps } from '../../../src/plan/big/station-slots.js';
export { HIGH, HIGH3, LANES } from '../../../src/emit/pack/bands.js';
export { landOf, limitsOf, packWhole, buildWhole, wholeErrors } from '../../../src/emit/pack/whole.js';
export { layCross, buildCross, crossErrors, CROSS_STEPS, CROSS_CIRCLE, CROSS_ZONES, SOUTH_ROWS } from '../../../src/emit/pack/cross.js';
export { layBlocks, buildBlocks, placesOf, landsSomewhere, fitsCircle, CIRCLE, packSteps } from '../../../src/emit/pack/index.js';
export { packWith } from '../../../src/emit/pack/pack.js';
export { goalsFor } from '../../../src/plan/flow-check.js';

// ---------- 估多宽、要多久 ----------
/**
 * 估的面积铺成 131 行，叠好、拼好以后实际大约是它的几成：喷增产剂的带子多，叠起来省得多。
 * 2026/12/24 拿 84 题的实宽凑的，当晚又真排 128 题（63 种产物，赤道、高纬度各一张）加了 FIX
 */
const FOLDED = 0.87;
const FOLDED_SPRAY = 0.12;
/** 勾了「禁用叠带」的宽多少：26 张大图（赤道 14、高纬度 12）开、关各排一遍，宽度的几何平均是 1.16 倍、1.19 倍（2026/12/27） */
const FLAT = 1.16;
/** 高纬度跨线的：线南 50 行，线北 25 行、一圈少四分之一的格，折成线南的格一共多少行 */
const HIGH_ROWS = SOUTH.H + (NORTH.H * NORTH.cells) / SOUTH.cells;
const sprayedShare = ({ units }) => units.reduce((n, u) => n + (u.spray ? u.count : 0), 0) / units.reduce((n, u) => n + u.count, 0);
/**
 * 熔炉占的地越多、一份越大，实际越宽（高纬度行少，大块不好拼，差得更多）：再乘 e 的（底 + 熔炉占几成 × 熔炉 + 平均一份几千格 ÷ 3 × 大小）次方。
 * 205 题拟合，留一验证：赤道误差 5%、最大 17%，高纬度 7%、最大 29%；不乘的话高纬度最多少估四成（反物质）。一份的大小只在量过的范围里算
 */
const FIX = { base: -0.122, smelter: 0.23, size: 0.041, most: 4.7 };
const FIX_HIGH = { base: -0.279, smelter: 0.285, size: 0.321, most: 2.7 };
/** 高纬度宇宙矩阵那种块（crowded）一叠研究站真要几格：七条带、两座站，照研究站台数估的不准。拿全球 12 道题量的，每份 15～29 叠都差不多；平常大图一份 60～77 叠的也对得上 */
const CROWDED_CELLS = 140;
/** 整张大约多宽（格；高纬度是线南几格）。blocks：cutLine 的，带着 area（一份估几格）；fold 叠不叠带 */
export function guessWidth(blocks, high = false, fold = true) {
  const total = (f) => blocks.reduce((sum, b) => sum + b.n * f(b), 0);
  const area = total((b) => b.area);
  const fix = high ? FIX_HIGH : FIX;
  const size = Math.min(fix.most, area / total(() => 1) / 3000);
  const folded = total((b) => b.area * (FOLDED - FOLDED_SPRAY * sprayedShare(b.calc)));
  const more = high ? total((b) => (crowded(b.calc) ? CROWDED_CELLS * (b.calc.units[0].count / b.n) - b.area : 0)) / area : 0;
  return (1 + more) * (fold ? 1 : FLAT) * (folded / (high ? HIGH_ROWS : H)) * Math.exp(fix.base + (fix.smelter * total((b) => smelterArea(b.calc, b.n))) / area + fix.size * size);
}
/** 全球里整条带都用上的：这些块大约占一圈的几成。同 guessWidth 的估法，地换成赤道 161 行、高纬度三条带 */
const WHOLE_CELLS = LANES.map((l) => l.H * l.cells);
/**
 * 整条带要上下凑满、一圈拼满，和平常一张图差的不一样：喷增产剂的块，进出站的东西越多越费地（每样都要接站、过喷涂机），地上走的货多的反而省一点。
 * 再乘 e 的（底 + 喷的那几份平均几样进出 × 喷 + 每格地每分钟走几件 × 流量）次方。12/28 真排的 49 题（赤道一侧 33、高纬度一侧 16）各拟合一套，差多少见 docs/globe.md
 */
const WHOLE_FIX = { base: 0.133, spray: 0.0401, flow: -0.0231, full: 0 };
/**
 * 高纬度一侧 2026/12/31 换了排法，拿 124 题重新凑的，多一项 full：一座站五个格子都占满了的块（进出的东西加上要喷的那剂，满五样）占几成地。
 * 高纬度行少，这种块站边上那几列特别宽，地多用五成。留一验证平均差 14% → 8%。
 */
const WHOLE_FIX_HIGH = { base: -0.007, spray: 0.0287, flow: -0.0104, full: 0.42 };
const fullStation = (b) => extOf(b.calc) + (sprayedShare(b.calc) > 0 ? 1 : 0) >= 5;
export function guessFull(blocks, high, fold = true) {
  const full = guessWidth(blocks, high, fold) * (high ? HIGH_ROWS / (WHOLE_CELLS[1] + WHOLE_CELLS[2] + WHOLE_CELLS[3]) : H / WHOLE_CELLS[0]);
  const fix = high ? WHOLE_FIX_HIGH : WHOLE_FIX, total = (f) => blocks.reduce((sum, b) => sum + b.n * f(b), 0);
  const spray = total((b) => sprayedShare(b.calc) * extOf(b.calc)) / total(() => 1), flow = total((b) => flowOf(b.calc, b.n)) / total((b) => b.area);
  const crammed = total((b) => (fullStation(b) ? b.area : 0)) / total((b) => b.area);
  return full * Math.exp(fix.base + fix.spray * spray + fix.flow * flow + fix.full * crammed);
}

/**
 * 一块一种形状从头做到尾大约几秒，照参照机（worker/estimate.js 的 TIME_MODEL.ref）单线程算。
 * 2026/12/24 拿考试 28 题的用时（Windows，8 个帮手一起做，测速比参照机慢 15%）凑的，整张估的是实际的 0.75～1.5 倍，中位 1.02。改了 menu.js 的档位或叠带要重新凑
 */
const SPRAYED = 1.6; // 喷增产剂的多几条带子、好多喷涂机，叠起来费时
export const blockSeconds = (b) => (0.9 + 1.15 * (b.area / 1000) ** 0.7) * (b.calc.units.some((u) => u.spray) ? SPRAYED : 1);
/** 几个种子一起装一回大约几秒：一张大图的、全球里整条带的（步数另算，见 whole.js） */
const PACK_SECONDS = 5;
const WHOLE_PACK_SECONDS = 8;
/** 高纬度的：拼图步数少，一两回就成；块小、三种都是省时那档，排一块只要赤道的四成（考试 31 张，实际是估的 0.74～2.43 倍，中位 1.02） */
const CROSS_PACK_SECONDS = 3;
const CROSS_SHARE = 0.4;
/** 活的时限（毫秒，慢机器再乘倍数）：只防卡死和帮手悄悄没了，正常的碰不到 */
export const blockLimit = (b) => Math.max(BLOCK_TIMEOUT_S, BLOCK_TIMEOUT_FACTOR * blockSeconds(b)) * 1000;
export { PACK_LIMIT };
/** 整张大约几秒。lanes 几个帮手一起做，slow 这台机器比参照机慢几倍 */
export function guessSeconds(blocks, lanes, slow = 1, high = false) {
  const each = blocks.flatMap((b) => (high ? MENU_HIGH : MENU).map(() => blockSeconds(b) * (high ? CROSS_SHARE : 1)));
  const sum = each.reduce((a, x) => a + x, 0);
  return slow * (Math.max(sum / lanes, ...each) + (high ? CROSS_PACK_SECONDS : PACK_SECONDS));
}
/** 全球里整条带的大约几秒。grow：拉满的要按拼出来的宽改产量，块多半排两遍（六题 14 张里 1 遍 5 张、2 遍 6 张、3 遍 3 张，2026/12/27），赤道一侧第二遍每种多排几张；高纬度一侧只排一轮，一种块切几种大小 */
export function guessWholeSeconds(blocks, lanes, slow = 1, high = false, grow = false) {
  const secs = (menu, f = 1) => blocks.flatMap((b) => menu.map(() => blockSeconds({ ...b, area: b.area * f }) * (high ? CROSS_SHARE : 1)));
  const once = (menu, more = []) => {
    const each = [...secs(menu), ...more];
    return Math.max(each.reduce((a, x) => a + x, 0) / lanes, ...each) + (high ? CROSS_PACK_SECONDS : WHOLE_PACK_SECONDS);
  };
  if (high && grow) return slow * once(WHOLE_MENU_HIGH, WHOLE_SIZES_HIGH.filter((f) => f > 1).flatMap((f) => secs(WHOLE_MENU_SIZES, f))); // 只排一轮，几种大小一起
  const first = high ? WHOLE_MENU_HIGH : WHOLE_MENU;
  return slow * (once(first) + (grow ? once([...first, ...WHOLE_MORE]) : 0));
}

// ---------- 拼好以后 ----------
/** 整条线的计算结果，台数换成图里数出来的（每块各自凑整，比整条线算的多几台）：用电、信标、「已完成」照它写 */
export function countedCalc(calc, buildings) {
  const placed = new Map();
  for (const b of buildings) if (b.recipeId > 0) placed.set(b.recipeId, (placed.get(b.recipeId) ?? 0) + 1);
  const sizeOf = (u) => u.labs ?? u.count;
  const left = new Map(); // 同一道配方分成几组的：还剩几台、还剩几组的算出来的台数没分
  for (const u of calc.units) if (u.recipeId) left.set(u.recipeId, { n: placed.get(u.recipeId) ?? 0, of: (left.get(u.recipeId)?.of ?? 0) + sizeOf(u) });
  const units = calc.units.map((u) => {
    if (!u.recipeId) return u;
    const x = left.get(u.recipeId);
    const n = Math.round((x.n * sizeOf(u)) / x.of);
    x.n -= n;
    x.of -= sizeOf(u);
    return { ...u, ...(u.labs != null ? { labs: n } : { count: n }) };
  });
  return { ...calc, units };
}

const isBelt = (id) => id >= 2001 && id <= 2003;
const isSorter = (id) => id >= 2011 && id <= 2014;
/** 蓝图的说明：尺寸、怎么拼的、有多少建筑（名字、图标 buildBlocks 写好了）。size：尺寸那句自己写（全球里整条带的） */
export function described(str, { w, h, north = 0, high = false, kinds, copies, buildings, size: own = null }) {
  const count = (keep) => buildings.filter(keep).length;
  const size = own ?? (!high ? `${w}×${h} 格，只能贴在赤道附近` : north ? `线南 ${w}×${SOUTH.H}、线北 ${north}×${h - SOUTH.H} 格，贴在 46.8° 线上` : `${w}×${h} 格，贴在 28.8°～46.8° 之间`);
  const desc = `${size}；${kinds} 种块、${copies} 份拼成；传送带 ${count((b) => isBelt(b.itemId))}，分拣器 ${count((b) => isSorter(b.itemId))}，工厂 ${count((b) => b.recipeId > 0)}，物流站 ${count((b) => b.itemId === 2104)}。dspbp.com 生成`;
  return relabelBlueprint(str, { desc });
}
