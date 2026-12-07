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
 * near6 6 光年内（含母星系）{ o: O 星而且它有潮汐锁定的行星（同 oTidal）, blue, rares: [珍奇…] }（tidal、oTidal 页面上不用了，判断留着）；near12 12 光年内 { o, blue, bh, ns, all: 全部珍奇 }
 */
export const emptyWish = () => ({ home: { deut: false, ice: false, spike: false }, planets: [], near6: { o: false, blue: false, tidal: false, oTidal: false, rares: [] }, near12: { o: false, blue: false, bh: false, ns: false, all: false } });
/** 起作用的行星行（不限主题、没勾潮汐锁定的不算） */
export const activeRows = (w) => w.planets.filter((r) => r.theme || r.tidal);
const homeKeys = (w) => Object.keys(HOME).filter((k) => w.home?.[k]);
export function wishActive(w) {
  const a = w.near6;
  const b = w.near12;
  return !!(homeKeys(w).length || activeRows(w).length || a.o || a.blue || a.tidal || a.oTidal || a.rares.length || b.o || b.blue || b.bh || b.ns || b.all);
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
 * o、blue、bh、ns 最近的那种星（6 光年内的 o 是最近的带潮汐锁定的 O 星），tidal 最近的潮汐锁定，oTidal 最近的带潮汐锁定的 O 星，rares { 珍奇: 最近 }，all 八种珍奇里最远那种；不满足返回 null。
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
  if (n6.o || n6.oTidal || n12.o || n6.blue || n12.blue || n12.bh || n12.ns || magnet6 || magnet12) {
    const stars = createStars({ seed, starCount, names: false }).stars;
    const need = (pred, lim, key) => {
      const s = nearest(stars, pred);
      if (!s || s.distance > lim) return false;
      if (key) d[key] = s.distance;
      return true;
    };
    if ((n6.o || n12.o) && !need(isO, n6.o ? 6 : 12, 'o')) return null;
    if (n6.oTidal && !need(isO, 6)) return null;
    if ((n6.blue || n12.blue) && !need(isBlueGiant, n6.blue ? 6 : 12, 'blue')) return null;
    if (n12.bh && !need((s) => s.type === 4, 12, 'bh')) return null;
    if (n12.ns && !need((s) => s.type === 3, 12, 'ns')) return null;
    if ((magnet6 || magnet12) && !need(isBhNs, magnet6 ? 6 : 12)) return null;
  }
  if (n6.o || n6.tidal || n6.oTidal || n6.rares.length || n12.all) {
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
    if (n6.tidal) {
      const s = within(6, tidal);
      if (!s) return null;
      d.tidal = s.distance;
    }
    if (n6.o || n6.oTidal) {
      const s = within(6, (x) => isO(x) && tidal(x));
      if (!s) return null;
      if (n6.o) d.o = s.distance; // 6 光年内的 O 星：写带潮汐锁定的那颗
      if (n6.oTidal) d.oTidal = s.distance;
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
