// 一个星区里要写在页面上的事（只读 src/seed 的 createGalaxy 结果，不碰页面）：顶上一排四格、右栏「珍奇离母星多远」那张表、
// 选中那颗星的行星怎么排、下面那一两行说明。判断同旧版 web/src/seed-app.js（珍奇含第八种硫酸，见 web/src/seed-scan.js）
import { starKind, starKindName, nearestStar, starsWithin, themeName } from '../../../../src/seed/index.js';
import { hasRare, isO, isBlueGiant, RARES } from '../../../src/seed-scan.js';
import { rareItem } from './conds.js';
import { starName, tn } from './names.js';

export { starName, setNameLang, tn } from './names.js';

/** 每种珍奇最近在哪：[{ vein, star }]，star 可能是母星系，没有就 null（同旧版 nearestRares） */
export function nearestRares(g) {
  const order = g.stars.slice().sort((a, b) => a.distance - b.distance);
  return RARES.map((vein) => ({ vein, star: order.find((s) => s.planets.some((p) => hasRare(p, vein))) ?? null }));
}

/** 特殊恒星那几行（同旧版 SPECIAL）：[字, 图形, 判断] */
export const SPECIAL = [
  ['O 星', 'O', isO],
  ['蓝巨星', 'blueGiant', isBlueGiant],
  ['黑洞', 'blackHole', (s) => s.type === 4],
  ['中子星', 'neutronStar', (s) => s.type === 3],
  ['白矮星', 'whiteDwarf', (s) => s.type === 2],
];

/** 恒星类型的短写：主序星「G 型」，别的写全名（黑洞、蓝巨星…） */
export const kindShort = (s) => starKindName(s, 'zh');

/**
 * 顶上一排四格（样图 5）：母星（名字 + 类型）、光度、12 ly 内几颗星、珍奇都在多远内。
 * 每格 [小字, 值, 单位]；值不是数的写成粗字
 */
export function statsOf(g) {
  const home = g.stars[0];
  const rares = nearestRares(g), got = rares.filter((r) => r.star);
  let rare;
  if (!got.length) rare = ['珍奇', '没有', ''];
  else {
    const far = got.reduce((a, r) => (r.star.distance > a.star.distance ? r : a));
    const all = got.length === rares.length;
    rare = !far.star.index ? [`${got.length} 种珍奇${all ? '都' : ''}在`, '母星系', ''] : [`${got.length} 种珍奇${all ? '都' : ''}在`, far.star.distance.toFixed(1), 'ly 内'];
  }
  return [['母星', starName(home), kindShort(home)], ['光度', String(Number(home.dysonLumino.toFixed(2))), ''], ['12 ly 内', String(starsWithin(g, 12).length), '颗星'], rare];
}

/**
 * 右栏「珍奇离母星多远」：八种珍奇按远近排，隔一道线，再是五种特殊恒星按远近排（没有的排最后）。
 * 每行 { kind: 'rare' | 'star', key（珍奇编号或恒星类）, label, icon（图集里的物品名，恒星是 null）, star（最近那颗，没有 null）, d（光年，母星系 0） }
 */
export function nearRows(g) {
  const by = (a, b) => (a.star ? a.star.distance : Infinity) - (b.star ? b.star.distance : Infinity);
  const rares = nearestRares(g).map(({ vein, star }) => ({ kind: 'rare', key: vein, label: rareItem(vein).replace(/矿石$|结晶$/, ''), icon: rareItem(vein), star, d: star ? star.distance : null })).sort(by);
  const stars = SPECIAL.map(([label, key, pred]) => {
    const star = nearestStar(g, pred);
    return { kind: 'star', key, label, icon: null, star, d: star ? star.distance : null };
  }).sort(by);
  return { rares, stars };
}

/** 行星按轨道排，卫星跟在它绕的那颗后面（同旧版 planetOrder） */
export function planetOrder(s) {
  const roots = s.planets.filter((p) => !(p.orbitAround > 0)).sort((a, b) => a.orbitIndex - b.orbitIndex);
  const out = roots.flatMap((p) => [p, ...s.planets.filter((q) => q.orbitAround > 0 && q.orbitAroundId === p.id).sort((a, b) => a.orbitIndex - b.orbitIndex)]);
  for (const p of s.planets) if (!out.includes(p)) out.push(p);
  return out;
}
/** 行星绕恒星的那几颗（按轨道）和各自的卫星 */
export function orbitsOf(s) {
  const roots = s.planets.filter((p) => !(p.orbitAround > 0)).sort((a, b) => a.orbitIndex - b.orbitIndex);
  return roots.map((p) => ({ p, moons: s.planets.filter((q) => q.orbitAround > 0 && q.orbitAroundId === p.id).sort((a, b) => a.orbitIndex - b.orbitIndex) }));
}

/** 行星的特点（同旧版 tagsOf）：潮汐锁定、几比几共振、横躺、反向自转 */
export const tagsOf = (p) => [p.tidalLock === '1:1' ? '潮汐锁定' : p.tidalLock ? `${p.tidalLock} 共振` : null, p.laySide ? '横躺' : null, p.reverseRotation ? '反向自转' : null].filter(Boolean);

/** 行星上有的东西（图集里的物品名）：珍奇（冰巨星的可燃冰算气体），再是气体（同旧版右栏的小块） */
export function itemsOf(p) {
  const out = [];
  for (const v of RARES) if (hasRare(p, v) && !(v === 8 && p.type === 5)) out.push(rareItem(v));
  for (const id of p.gasItems) out.push(rareItemName(id));
  return out;
}
const GAS = { 1011: '可燃冰', 1120: '氢', 1121: '重氢' };
const rareItemName = (id) => GAS[id] ?? String(id);

/**
 * 选中那颗星的说明（星系小图下面一两行）：母星系写出生在哪（绕着哪颗转）；别的写类型、多远、光度。
 * 第二行写有特点的行星（潮汐锁定的、横躺的…），没有就只一行
 */
export function captionOf(s) {
  const lines = [];
  const birth = s.planets.find((p) => p.birth);
  if (birth) {
    const parent = birth.orbitAround > 0 ? s.planets.find((p) => p.id === birth.orbitAroundId) : null;
    lines.push(`出生在${tn(birth.theme)}${parent ? `，绕着${tn(parent.theme)}转` : ''}`);
  } else lines.push(`${kindShort(s)} · ${s.distance.toFixed(1)} ly · 光度 ${Number(s.dysonLumino.toFixed(2))}`);
  const tagged = new Map();
  for (const p of planetOrder(s)) for (const t of tagsOf(p)) tagged.set(t, [...(tagged.get(t) ?? []), tn(p.theme)]);
  if (tagged.size) lines.push([...tagged].map(([t, ns]) => `${t}：${[...new Set(ns)].join('、')}`).join('；'));
  return lines;
}

/** 星的类（图例、星点颜色用）：主序星 O–M，巨星、白矮星、中子星、黑洞 */
export { starKind };
