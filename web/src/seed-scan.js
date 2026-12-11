// 找种子：一个种子满不满足左栏勾的条件。便宜的先查：只看母星系的（createBirthSystem）→ 只看恒星的（createStars）→ 整个星区（createGalaxy）。
// 后台线程（seed-worker.js）一段一段调它；页面上没有后台线程时也直接调。珍奇的判断（含第八种「硫酸」）页面也用这里的。
import { createBirthSystem, createStars, createGalaxy, planetHasRare, GAME_DATA } from '../../src/seed/index.js';

/** 硫酸：行星的海是硫酸（火山灰），当第八种珍奇，编号接在七种珍奇矿后面 */
export const SULFURIC = 15;
export const RARES = [8, 9, 10, 11, 12, 13, 14, SULFURIC];
/** 珍奇对应的物品（颜色、名字用） */
export const RARE_ITEM = { 8: 1011, 9: 1012, 10: 1013, 11: 1117, 12: 1014, 13: 1015, 14: 1016, [SULFURIC]: 1116 };
const SULFURIC_ACID = 1116;
const FIRE_ICE = 1011;
export const hasRare = (p, v) => (v === SULFURIC ? p.waterItemId === SULFURIC_ACID : planetHasRare(p, v));
/** 一颗星有哪几种珍奇（按 RARES 的顺序） */
export const raresOf = (s) => RARES.filter((v) => s.planets.some((p) => hasRare(p, v)));
/** 行星的特点：'tidal' 潮汐锁定（只算 1:1），数字是珍奇 */
export const hasFeat = (p, f) => (f === 'tidal' ? p.tidalLock === '1:1' : hasRare(p, f));

export const isO = (s) => s.type === 0 && s.spectr === 6;
export const isBlueGiant = (s) => s.type === 1 && s.spectr >= 5;
export const isBhNs = (s) => s.type === 3 || s.type === 4;
/** 巨星：冰巨星出可燃冰，气态巨星不出 */
export const giantKind = (p) => (p.type !== 5 ? null : p.gasItems.includes(FIRE_ICE) ? 'ice' : 'gas');
const DEUTERIUM = 1121;
/** 母星系那三项：重氢（巨星采得出重氢，同右栏巨星那行写的）；可燃冰、刺笋（同右栏「最近的」写「母星系」的判断，巨星采的可燃冰也算） */
export const HOME = { deut: (p) => p.gasItems.includes(DEUTERIUM), ice: (p) => hasRare(p, 8), spike: (p) => hasRare(p, 13) };

// 没有哪种行星主题自带单极磁石（游戏数据里的 RareVeins），它只长在中子星、黑洞的行星上：
// 要单极磁石先看范围里有没有中子星或黑洞，没有就不用算整个星区
const MAGNET_ONLY_BHNS = ![...GAME_DATA.themes.values()].some((t) => t.rareVeins.includes(14));

/**
 * 条件：
 * home 母星系里（哪颗都行）{ deut, ice, spike }；planets 母星系里（巨星、母星以外）的两颗行星，每行 { theme: 主题或 0 不限, tidal: 潮汐锁定 }，两行都选了要两颗不同的行星；
 * near6 6 光年内（含母星系）{ o: O 星, blue: 蓝巨星, lock: 勾了的 O 星、蓝巨星要有潮汐锁定的行星（两样都勾了就各要一颗这样的）, rares: [珍奇…] }；
 * near12 12 光年内 { o, blue, bh, ns, all: 全部珍奇 }
 */
export const emptyWish = () => ({ home: { deut: false, ice: false, spike: false }, planets: [], near6: { o: false, blue: false, lock: false, rares: [] }, near12: { o: false, blue: false, bh: false, ns: false, all: false } });
/** 起作用的行星行（不限主题、没勾潮汐锁定的不算） */
export const activeRows = (w) => w.planets.filter((r) => r.theme || r.tidal);
const homeKeys = (w) => Object.keys(HOME).filter((k) => w.home?.[k]);
export function wishActive(w) {
  const a = w.near6;
  const b = w.near12;
  return !!(homeKeys(w).length || activeRows(w).length || a.o || a.blue || a.rares.length || b.o || b.blue || b.bh || b.ns || b.all);
}

const rowOk = (r, p) => (!r.theme || p.theme === r.theme) && (!r.tidal || p.tidalLock === '1:1');
function rowsOk(planets, rows) {
  if (rows.length === 1) return planets.some((p) => rowOk(rows[0], p));
  return planets.some((p, i) => rowOk(rows[0], p) && planets.some((q, j) => j !== i && rowOk(rows[1], q)));
}
function nearest(stars, pred) {
  let best = null;
  for (const s of stars) if (s.index > 0 && pred(s) && (!best || s.distance < best.distance)) best = s;
  return best;
}

/**
 * 满足时返回 { seed, d }：d 是结果行要写的距离（光年，母星系是 0）——
 * o、blue、bh、ns 最近的那种星（6 光年内勾了潮汐锁定的，是最近的带潮汐锁定行星的那颗），rares { 珍奇: 最近 }，all 八种珍奇里最远那种；不满足返回 null。
 */
export function scanSeed(seed, { starCount = 64, wish }) {
  const rows = activeRows(wish);
  const home = homeKeys(wish);
  if (home.length || rows.length) {
    // 只有巨星采的可燃冰、重氢不用算矿；刺笋、行星上的可燃冰要算
    let b = createBirthSystem({ seed, names: false, veins: false });
    if (rows.length && !rowsOk(b.star.planets.filter((p) => p.type !== 5 && !p.birth), rows)) return null;
    let miss = home.filter((k) => !b.star.planets.some(HOME[k]));
    if (miss.includes('deut')) return null;
    if (miss.length) {
      b = createBirthSystem({ seed, names: false });
      miss = miss.filter((k) => !b.star.planets.some(HOME[k]));
      if (miss.length) return null;
    }
  }
  const n6 = wish.near6;
  const n12 = wish.near12;
  const d = {};
  const magnet6 = MAGNET_ONLY_BHNS && n6.rares.includes(14);
  const magnet12 = MAGNET_ONLY_BHNS && n12.all;
  const lockO = n6.o && n6.lock;
  const lockBlue = n6.blue && n6.lock;
  if (n6.o || n12.o || n6.blue || n12.blue || n12.bh || n12.ns || magnet6 || magnet12) {
    const stars = createStars({ seed, starCount, names: false }).stars;
    const need = (pred, lim, key) => {
      const s = nearest(stars, pred);
      if (!s || s.distance > lim) return false;
      if (key) d[key] = s.distance;
      return true;
    };
    if ((n6.o || n12.o) && !need(isO, n6.o ? 6 : 12, 'o')) return null;
    if ((n6.blue || n12.blue) && !need(isBlueGiant, n6.blue ? 6 : 12, 'blue')) return null;
    if (n12.bh && !need((s) => s.type === 4, 12, 'bh')) return null;
    if (n12.ns && !need((s) => s.type === 3, 12, 'ns')) return null;
    if ((magnet6 || magnet12) && !need(isBhNs, magnet6 ? 6 : 12)) return null;
  }
  if (lockO || lockBlue || n6.rares.length || n12.all) {
    const g = createGalaxy({ seed, starCount, names: false, veins: n6.rares.length > 0 || n12.all });
    const byDist = g.stars.slice().sort((a, b) => a.distance - b.distance);
    const within = (lim, pred) => {
      for (const s of byDist) {
        if (s.distance > lim) return null;
        if (pred(s)) return s;
      }
      return null;
    };
    const tidal = (s) => s.planets.some((p) => p.tidalLock === '1:1');
    const rare = (v) => (s) => s.planets.some((p) => hasRare(p, v));
    // 勾了潮汐锁定：写带潮汐锁定行星的那颗（不一定是最近的那颗 O 星、蓝巨星）
    if (lockO) {
      const s = within(6, (x) => isO(x) && tidal(x));
      if (!s) return null;
      d.o = s.distance;
    }
    if (lockBlue) {
      const s = within(6, (x) => isBlueGiant(x) && tidal(x));
      if (!s) return null;
      d.blue = s.distance;
    }
    for (const v of n6.rares) {
      const s = within(6, rare(v));
      if (!s) return null;
      (d.rares ??= {})[v] = s.distance;
    }
    if (n12.all) {
      let far = 0;
      for (const v of RARES) {
        const s = within(12, rare(v));
        if (!s) return null;
        far = Math.max(far, s.distance);
      }
      d.all = far;
    }
  }
  return { seed, d };
}

/** 从 from 起（含）往后 count 个种子（过了 99999999 接着从 0 数），满足的按种子顺序列出 */
export function scanRange(from, count, opts) {
  const found = [];
  for (let i = 0; i < count; i++) {
    const r = scanSeed((from + i) % 100000000, opts);
    if (r) found.push(r);
  }
  return found;
}

// ---------- 概率：一个种子有哪些条件，记成一个数加母星系的行星表，条件一改直接数一批种子里满足的有几个 ----------
// 左栏的条件除了行星 1、行星 2 两行，每一样都是「有没有」，一样占一位；两行行星要看母星系的行星表（不同的两颗）。
const BIT = { deut: 1 << 0, ice: 1 << 1, spike: 1 << 2, o6: 1 << 3, o6lock: 1 << 4, blue6: 1 << 5, blue6lock: 1 << 6, o12: 1 << 7, blue12: 1 << 8, bh12: 1 << 9, ns12: 1 << 10, all12: 1 << 11 };
const RARE6 = (v) => 1 << (12 + RARES.indexOf(v));

/** 一个种子的条件：[位, 母星系行星（巨星、母星以外）主题 × 2 + 潮汐锁定 …]；判断同 scanSeed，有测试对着它查 */
export function seedFeatures(seed, starCount = 64) {
  const g = createGalaxy({ seed, starCount, names: false, veins: true });
  const home = g.stars[0];
  let bits = 0;
  for (const k of Object.keys(HOME)) if (home.planets.some(HOME[k])) bits |= BIT[k];
  const tidal = (s) => s.planets.some((p) => p.tidalLock === '1:1');
  const near = (lim, pred) => g.stars.some((s) => s.distance <= lim && pred(s));
  const other = (pred) => (s) => s.index > 0 && pred(s); // O 星、蓝巨星这些不算母星（同 scanSeed 的 nearest）
  if (near(6, other(isO))) bits |= BIT.o6;
  if (near(6, other((s) => isO(s) && tidal(s)))) bits |= BIT.o6lock;
  if (near(6, other(isBlueGiant))) bits |= BIT.blue6;
  if (near(6, other((s) => isBlueGiant(s) && tidal(s)))) bits |= BIT.blue6lock;
  if (near(12, other(isO))) bits |= BIT.o12;
  if (near(12, other(isBlueGiant))) bits |= BIT.blue12;
  if (near(12, other((s) => s.type === 4))) bits |= BIT.bh12;
  if (near(12, other((s) => s.type === 3))) bits |= BIT.ns12;
  let all = true;
  for (const v of RARES) {
    const has = (s) => s.planets.some((p) => hasRare(p, v));
    if (near(6, has)) bits |= RARE6(v);
    if (all && !near(12, has)) all = false;
  }
  if (all) bits |= BIT.all12;
  const rec = [bits];
  for (const p of home.planets) if (p.type !== 5 && !p.birth) rec.push(p.theme * 2 + (p.tidalLock === '1:1' ? 1 : 0));
  return rec;
}

/** 条件要的那几位（行星两行另看） */
export function wishBits(w) {
  const a = w.near6;
  const b = w.near12;
  let m = 0;
  for (const k of homeKeys(w)) m |= BIT[k];
  if (a.o) m |= a.lock ? BIT.o6lock : BIT.o6;
  if (a.blue) m |= a.lock ? BIT.blue6lock : BIT.blue6;
  for (const v of a.rares) m |= RARE6(v);
  if (b.o) m |= BIT.o12;
  if (b.blue) m |= BIT.blue12;
  if (b.bh) m |= BIT.bh12;
  if (b.ns) m |= BIT.ns12;
  if (b.all) m |= BIT.all12;
  return m;
}

/** 一批 seedFeatures 里满足条件的有几个 */
export function countMatches(recs, w) {
  const m = wishBits(w);
  const rows = activeRows(w);
  let n = 0;
  for (const r of recs) {
    if ((r[0] & m) !== m) continue;
    if (rows.length && !rowsOk(r.slice(1).map((c) => ({ theme: c >> 1, tidalLock: c & 1 ? '1:1' : null })), rows)) continue;
    n++;
  }
  return n;
}

/**
 * 满足条件的占几成的粗估（样本里一个都碰不到、条件太难时提醒用，seed-app.js 的 renderWarn）：条件一样一样乘，常见的先乘、
 * 在满足前面几样的那些种子里数（相关的条件，比如 6 ly 内有 O 星和 12 ly 内有 O 星，照实算）；剩下的样本少于 30 个以后，
 * 后面的按各自在全部样本里的占比乘（当成不相关）。一个也碰不到的那样按半个算。返回 0~1；条件一样都没有返回 1
 */
export function estimateMatch(recs, w) {
  const n = recs.length;
  if (!n) return null;
  const m = wishBits(w);
  const rows = activeRows(w);
  const conds = [];
  for (let b = 0; b < 31; b++) if (m & (1 << b)) conds.push((r) => (r[0] & (1 << b)) !== 0);
  if (rows.length) conds.push((r) => rowsOk(r.slice(1).map((c) => ({ theme: c >> 1, tidalLock: c & 1 ? '1:1' : null })), rows));
  const hits = (f, set) => set.reduce((k, r) => k + (f(r) ? 1 : 0), 0);
  const all = new Map(conds.map((f) => [f, hits(f, recs)]));
  conds.sort((a, b) => all.get(b) - all.get(a)); // 常见的在前
  let set = recs;
  let est = 1;
  for (const f of conds) {
    if (set.length >= 30) {
      const next = set.filter(f);
      est *= Math.max(next.length, 0.5) / set.length;
      set = next;
    } else est *= Math.max(all.get(f), 0.5) / n;
  }
  return est;
}

/** 算概率用的那串种子：固定的一串，每次打开页面数出来的一样；乘的数和 1 亿互质，前 1 亿个不重复 */
export const sampleSeed = (i) => (i * 61803399 + 20261210) % 100000000;
