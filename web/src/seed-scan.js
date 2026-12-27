// 找种子：一个种子满不满足左栏勾的条件。便宜的先查：只看母星系的（createBirthSystem）→ 只看恒星的（createStars）→ 按需查行星（createSystemReader）。
// 后台线程（seed-worker.js）一段一段调它；页面上没有后台线程时也直接调。珍奇的判断（含第八种「硫酸」）页面也用这里的。
import { createBirthSystem, createStars, createSystemReader, planetHasRare, GAME_DATA } from '../../src/seed/index.js';
import { veinSpots } from '../../src/seed/veins.js';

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
/** 母星系里任一颗行星满足即可；巨星采的可燃冰也算。 */
export const HOME = {
  deut: (p) => p.gasItems.includes(DEUTERIUM),
  ice: (p) => hasRare(p, 8),
  spike: (p) => hasRare(p, 13),
  // tables-29659.json 的 VeinProtoSet 和 game-data.json 的 veins：硅、钛矿脉 ID 为 3、4。
  // src/seed/veins.js 按这个 ID 记矿点组数（地形放置前估算），两项要在同一颗行星上。
  siti: (p) => p.veinSpots?.[3] > 0 && p.veinSpots[4] > 0,
};
const hasTidal = (s) => s.planets.some((p) => p.tidalLock === '1:1');

// 没有哪种行星主题自带单极磁石（游戏数据里的 RareVeins），它只长在中子星、黑洞的行星上：
// 要单极磁石先看范围里有没有中子星或黑洞，没有就不用算整个星区
const MAGNET_ONLY_BHNS = ![...GAME_DATA.themes.values()].some((t) => t.rareVeins.includes(14));

/**
 * 条件：
 * home 母星系里（哪颗都行）{ deut, ice, spike, siti }；planets 母星系里（巨星、母星以外）的两颗行星，每行 { theme: 主题或 0 不限, tidal: 潮汐锁定 }，两行都选了要两颗不同的行星；
 * near6 6 光年内（含母星系）恒星三选一（O 星、蓝巨星、单星系五珍奇），另可选珍奇；
 * near12 12 光年内（含母星系）rows 两行，每行 { kind: 'o'、'blue'、'five' 或 '' 不限, lock }，两行选了同一种要两个不同的恒星系；另可选黑洞、中子星。
 * lock 潮汐锁定只约束本行选中的星系。
 */
export const emptyWish = () => ({
  home: { deut: false, ice: false, spike: false, siti: false },
  planets: [],
  near6: { o: false, blue: false, five: false, lock: false, rares: [] },
  near12: { rows: [], bh: false, ns: false },
});
/** 起作用的行星行（不限主题、没勾潮汐锁定的不算） */
export const activeRows = (w) => w.planets.filter((r) => r.theme || r.tidal);
/** 12 光年起作用的恒星行（没选恒星的不算，单勾潮汐锁定也不算） */
export const starRows = (w) => (w.near12.rows ?? []).filter((r) => r.kind);
const homeKeys = (w) => Object.keys(HOME).filter((k) => w.home?.[k]);
export function wishActive(w) {
  const a = w.near6;
  const b = w.near12;
  return !!(homeKeys(w).length || activeRows(w).length || a.o || a.blue || a.five || a.rares.length || starRows(w).length || b.bh || b.ns);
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
 * o、blue、five 6 光年内、bh、ns 12 光年内最近的符合条件的恒星系，rares { 珍奇: 最近 }，near12 [12 光年每个起作用的恒星行]；不满足返回 null。
 */
export function scanSeed(seed, { starCount = 64, wish }) {
  const rows = activeRows(wish);
  const home = homeKeys(wish);
  if (home.length || rows.length) {
    // 只有巨星采的可燃冰、重氢不用算矿；刺笋、硅钛、行星上的可燃冰要算
    const b = createBirthSystem({ seed, names: false, veins: false });
    if (rows.length && !rowsOk(b.star.planets.filter((p) => p.type !== 5 && !p.birth), rows)) return null;
    let miss = home.filter((k) => !b.star.planets.some(HOME[k]));
    if (miss.includes('deut')) return null;
    if (miss.length) {
      for (const p of b.star.planets) p.veinSpots = veinSpots(p, b.star, GAME_DATA);
      miss = miss.filter((k) => !b.star.planets.some(HOME[k]));
      if (miss.length) return null;
    }
  }
  const n6 = wish.near6;
  const n12 = wish.near12;
  const rows12 = starRows(wish);
  const of12 = (k) => rows12.filter((r) => r.kind === k).length;
  const [o12, blue12, five12] = ['o', 'blue', 'five'].map(of12);
  const d = {};
  const magnet6 = MAGNET_ONLY_BHNS && n6.rares.includes(14);
  let g;
  // 只看恒星的先查：有没有、够不够数
  if (n6.o || o12 || n6.blue || blue12 || n12.bh || n12.ns || magnet6) {
    g = createStars({ seed, starCount, names: false });
    const stars = g.stars;
    const need = (pred, lim, key) => {
      const s = nearest(stars, pred);
      if (!s || s.distance > lim) return false;
      if (key) d[key] = s.distance;
      return true;
    };
    const enough = (pred, n) => {
      for (const s of stars) if (n > 0 && s.index > 0 && s.distance <= 12 && pred(s)) n--;
      return n <= 0;
    };
    if (n6.o && !need(isO, 6, 'o')) return null;
    if (n6.blue && !need(isBlueGiant, 6, 'blue')) return null;
    if (!enough(isO, o12) || !enough(isBlueGiant, blue12)) return null;
    if (n12.bh && !need((s) => s.type === 4, 12, 'bh')) return null;
    if (n12.ns && !need((s) => s.type === 3, 12, 'ns')) return null;
    if (magnet6 && !need(isBhNs, 6)) return null;
  }
  const veins6 = n6.five || n6.rares.length > 0;
  if (rows12.length || veins6 || ((n6.o || n6.blue) && n6.lock)) {
    g ??= createStars({ seed, starCount, names: false });
    const limit = rows12.length ? 12 : 6;
    const read = createSystemReader(g, { veins: (s) => five12 > 0 || (veins6 && s.distance <= 6) });
    const byDist = g.stars.filter((s) => s.distance <= limit).sort((a, b) => a.distance - b.distance);
    const within = (lim, pred) => {
      for (const s of byDist) {
        if (s.distance > lim) return null;
        if (pred(s)) return s;
      }
      return null;
    };
    const tidal = (s) => hasTidal(read(s.index));
    const five = (s) => raresOf(read(s.index)).length >= 5;
    const rare = (v) => (s) => read(s.index).planets.some((p) => hasRare(p, v));
    if (n6.lock && (n6.o || n6.blue)) {
      const s = within(6, (x) => (n6.o ? isO(x) : isBlueGiant(x)) && tidal(x));
      if (!s) return null;
      d[n6.o ? 'o' : 'blue'] = s.distance;
    }
    // 12 光年两行。同一种选了两行要两个不同的恒星系：先给勾了潮汐锁定的那行挑，剩下的给另一行；O 星、蓝巨星便宜，排在五珍奇前面
    const is = { o: isO, blue: isBlueGiant, five };
    const picked = new Map();
    for (const r of rows12.slice().sort((a, b) => (a.kind === 'five') - (b.kind === 'five') || !!b.lock - !!a.lock)) {
      const taken = [...picked].find(([x]) => x.kind === r.kind)?.[1];
      const s = within(12, (x) => x !== taken && (r.kind === 'five' ? (!r.lock || tidal(x)) && five(x) : is[r.kind](x) && (!r.lock || tidal(x))));
      if (!s) return null;
      picked.set(r, s);
    }
    if (rows12.length) d.near12 = rows12.map((r) => picked.get(r).distance);
    if (n6.five) {
      const s = within(6, (x) => (!n6.lock || tidal(x)) && five(x));
      if (!s) return null;
      d.five = s.distance;
    }
    for (const v of n6.rares) {
      const s = within(6, rare(v));
      if (!s) return null;
      (d.rares ??= {})[v] = s.distance;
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

// ---------- 预计算概率表：每个条件记一位，另记母星系两行 ----------
const BIT = {
  deut: 1 << 0, ice: 1 << 1, spike: 1 << 2, siti: 1 << 11,
  o6: 1 << 3, o6lock: 1 << 4, blue6: 1 << 5, blue6lock: 1 << 6, five6: 1 << 20, five6lock: 1 << 21,
  o12: 1 << 7, blue12: 1 << 8, bh12: 1 << 9, ns12: 1 << 10, o12lock: 1 << 22, blue12lock: 1 << 23,
  five12: 1 << 24, five12lock: 1 << 25,
  // 两个不同的恒星系：two 有两个，twolock 两个都有潮汐锁定
  o12two: 1 << 26, o12twolock: 1 << 27, blue12two: 1 << 28, blue12twolock: 1 << 29, five12two: 1 << 30, five12twolock: 1 << 31,
};
export const HOME_BITS = Object.keys(HOME).reduce((m, k) => m | BIT[k], 0);
const RARE6 = (v) => 1 << (12 + RARES.indexOf(v));

/** 一个种子的条件：[位, 母星系行星（巨星、母星以外）主题 × 2 + 潮汐锁定 …]；判断同 scanSeed，有测试对着它查 */
export function seedFeatures(seed, starCount = 64) {
  const g = createStars({ seed, starCount, names: false });
  const read = createSystemReader(g, { veins: (s) => s.distance <= 12 });
  let bits = 0;
  const see12 = (k, lock) => {
    bits |= bits & BIT[`${k}12`] ? BIT[`${k}12two`] : BIT[`${k}12`];
    if (lock) bits |= bits & BIT[`${k}12lock`] ? BIT[`${k}12twolock`] : BIT[`${k}12lock`];
  };
  for (const s of g.stars) {
    if (s.distance > 12) continue;
    const near = s.distance <= 6;
    const rares = raresOf(read(s.index));
    const lock = hasTidal(s);
    if (near) for (const v of rares) bits |= RARE6(v);
    if (rares.length >= 5) {
      see12('five', lock);
      if (near) bits |= BIT.five6 | (lock ? BIT.five6lock : 0);
    }
    if (!s.index) continue;
    if (s.type === 4) bits |= BIT.bh12;
    if (s.type === 3) bits |= BIT.ns12;
    if (isO(s) || isBlueGiant(s)) {
      const k = isO(s) ? 'o' : 'blue';
      see12(k, lock);
      if (near) bits |= BIT[`${k}6`] | (lock ? BIT[`${k}6lock`] : 0);
    }
  }
  return homeFeatures(g.stars[0], bits);
}

/** 只勾母星系时，离线可用 createBirthSystem 多数一些种子。 */
export function homeFeatures(home, bits = 0) {
  for (const k of Object.keys(HOME)) if (home.planets.some(HOME[k])) bits |= BIT[k];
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
  if (a.five) m |= a.lock ? BIT.five6lock : BIT.five6;
  for (const v of a.rares) m |= RARE6(v);
  for (const k of ['o', 'blue', 'five']) {
    const rs = starRows(w).filter((r) => r.kind === k);
    const locks = rs.filter((r) => r.lock).length;
    if (rs.length) m |= BIT[`${k}12`];
    if (rs.length > 1) m |= BIT[`${k}12two`];
    if (locks) m |= BIT[`${k}12lock`];
    if (locks > 1) m |= BIT[`${k}12twolock`];
  }
  if (b.bh) m |= BIT.bh12;
  if (b.ns) m |= BIT.ns12;
  return m;
}

/** 两行即使选了同一主题，也要有两颗不同行星。沿用逐个搜索的配对规则。 */
export function featureRowsOk(rec, rows) {
  return !rows.length || rowsOk(rec.slice(1).map((c) => ({ theme: c >> 1, tidalLock: c & 1 ? '1:1' : null })), rows);
}

/** 一批 seedFeatures 里满足条件的有几个 */
export function countMatches(recs, w) {
  const m = wishBits(w);
  const rows = activeRows(w);
  let n = 0;
  for (const r of recs) {
    if ((r[0] & m) !== m) continue;
    if (featureRowsOk(r, rows)) n++;
  }
  return n;
}

/** 算概率用的那串种子：固定的一串，每次打开页面数出来的一样；乘的数和 1 亿互质，前 1 亿个不重复 */
export const sampleSeed = (i) => (i * 61803399 + 20261210) % 100000000;
