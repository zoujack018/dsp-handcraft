// 查询星区：最近的特殊恒星、珍奇矿最近在哪、多少光年内有哪些星。只读 createGalaxy 的结果。
import { GAME_DATA } from './data.js';
import { RARE_VEINS } from './veins.js';

const FIRE_ICE_ITEM = 1011;

/** 恒星归类：O 型主序星单列；巨星按光谱分红 / 黄 / 白 / 蓝（StarData.typeString） */
export function starKind(s) {
  if (s.type === 4) return 'blackHole';
  if (s.type === 3) return 'neutronStar';
  if (s.type === 2) return 'whiteDwarf';
  if (s.type === 1) return s.spectr <= 1 ? 'redGiant' : s.spectr <= 3 ? 'yellowGiant' : s.spectr === 4 ? 'whiteGiant' : 'blueGiant';
  return s.spectrName; // 'M' … 'O'
}

const KIND_ZH = { blackHole: '黑洞', neutronStar: '中子星', whiteDwarf: '白矮星', redGiant: '红巨星', yellowGiant: '黄巨星', whiteGiant: '白巨星', blueGiant: '蓝巨星' };
const KIND_EN = { blackHole: 'Black hole', neutronStar: 'Neutron star', whiteDwarf: 'White dwarf', redGiant: 'Red giant', yellowGiant: 'Yellow giant', whiteGiant: 'White giant', blueGiant: 'Blue giant' };
export function starKindName(s, lang = 'zh') {
  const k = starKind(s);
  return (lang === 'zh' ? KIND_ZH : KIND_EN)[k] ?? (lang === 'zh' ? `${k} 型` : `${k}-type`);
}

/** 离出生点最近、满足条件的恒星（不含出生恒星），没有就 null */
export function nearestStar(galaxy, pred) {
  let best = null;
  for (const s of galaxy.stars) if (s.index > 0 && pred(s) && (!best || s.distance < best.distance)) best = s;
  return best;
}

export function starsWithin(galaxy, ly) {
  return galaxy.stars.filter((s) => s.index > 0 && s.distance <= ly).sort((a, b) => a.distance - b.distance);
}

/** 一颗行星有没有某种珍奇：矿点组数 > 0；可燃冰还算冰巨星的气体 */
export function planetHasRare(p, vein) {
  if (p.veinSpots?.[vein] > 0) return true;
  return vein === 8 && p.gasItems.includes(FIRE_ICE_ITEM);
}

/**
 * 每种珍奇最近在哪：{ vein, star, planets }，star 为离出生点最近的有这种矿的恒星（可能是出生恒星），没有就 null。
 * 矿点组数是估算，放矿时可能放不下，所以「有」也是估算。
 */
export function nearestRare(galaxy, veins = RARE_VEINS) {
  const order = galaxy.stars.slice().sort((a, b) => a.distance - b.distance);
  return veins.map((vein) => {
    for (const s of order) {
      const planets = s.planets.filter((p) => planetHasRare(p, vein));
      if (planets.length) return { vein, star: s, planets };
    }
    return { vein, star: null, planets: [] };
  });
}

export function themeName(id, lang = 'zh', data = GAME_DATA) {
  const t = data.themes.get(id);
  return t ? t[lang] : String(id);
}

export function veinName(id, lang = 'zh', data = GAME_DATA) {
  const v = data.veins.get(id);
  const item = v && data.items.get(v.item);
  return item ? item[lang] : String(id);
}

export function itemName(id, lang = 'zh', data = GAME_DATA) {
  return data.items.get(id)?.[lang] ?? String(id);
}
