// 找种子的条件（左栏三组格子）：哪几格、点了改什么、下拉里有哪几样、选了几条、收起时那一行字、找到的种子离得多远。
// 条件的意思和查法同旧版（web/src/seed-scan.js 的 emptyWish、scanSeed，新旧两版同一份）；这里只管格子和字，不碰页面
import { emptyWish, activeRows, starRows, wishActive, RARES, RARE_ITEM } from '../../../src/seed-scan.js';
import { BIRTH_PLANETS } from '../../../src/seed-birth.js';
import { themeName, itemName } from '../../../../src/seed/index.js';
import { tn } from './names.js';

/** 珍奇的短名（玩家平时的叫法，同旧版 SHORT） */
export const SHORT = { 8: '可燃冰', 9: '金伯利', 10: '分形', 11: '有机', 12: '光栅', 13: '刺笋', 14: '单极', 15: '硫酸' };
/** 物品在图集里的名字（图标用） */
export const ITEM = (id) => itemName(id, 'zh');
export const rareItem = (v) => ITEM(RARE_ITEM[v]);

/** 一份新的条件：母星系两行行星、12 ly 两行恒星（同旧版开页时的样子） */
export function newWish() {
  const w = emptyWish();
  w.planets = [{ theme: 0, tidal: false }, { theme: 0, tidal: false }];
  w.near12.rows = [{ kind: '', lock: false }, { kind: '', lock: false }];
  return w;
}

/** 母星系里能潮汐锁定的主题（不限也算能） */
export const canTidal = (theme) => !theme || !!BIRTH_PLANETS.find((x) => x.theme === theme)?.feats.includes('tidal');

/** 母星系那四格：[键, 字, 图标的物品名] */
export const HOME_OPTS = [
  ['deut', '重氢', '重氢'],
  ['ice', '可燃冰', '可燃冰'],
  ['spike', '刺笋', '刺笋结晶'],
  ['siti', '硅钛同星', ''],
];
/** 恒星下拉里的三样：[键, 字, 带潮汐锁定时的字] */
export const STAR_OPTS = [
  ['o', 'O 星', 'O 星带潮汐锁定'],
  ['blue', '蓝巨星', '蓝巨星带潮汐锁定'],
  ['five', '单星系五珍奇', '单星系五珍奇带潮汐锁定'],
];
const starKey = (n) => STAR_OPTS.find(([k]) => n[k] || n.kind === k)?.[0] ?? '';
const starText = (n) => STAR_OPTS.find(([k]) => n[k] || n.kind === k)?.[n.lock ? 2 : 1];
const nameOfStar = (k) => STAR_OPTS.find(([x]) => x === k)?.[1] ?? '';

/**
 * 三组格子：[{ title, cells: [{ k, sel, label, icon, on, off }] }]。sel 是下拉（点了出菜单），别的点一下开关；
 * off 是点不了的（没选恒星时的潮汐锁定、不能潮汐锁定的主题）
 */
export function groupsOf(w) {
  const tidal = (k, on, off) => ({ k, label: '潮汐锁定', on: !!on && !off, off: !!off });
  const home = [];
  w.planets.forEach((r, i) => {
    home.push({ k: `p${i}`, sel: true, label: r.theme ? tn(r.theme) : `行星 ${i + 1}`, on: !!r.theme });
    home.push(tidal(`p${i}t`, r.tidal, !canTidal(r.theme)));
  });
  for (const [k, t, icon] of HOME_OPTS) home.push({ k, label: t, icon, on: !!w.home[k] });
  const n6 = w.near6, s6 = starKey(n6);
  const near6 = [{ k: 's6', sel: true, label: s6 ? nameOfStar(s6) : '恒星', on: !!s6 }, tidal('s6t', n6.lock, !s6)];
  for (const v of RARES) near6.push({ k: `r${v}`, label: SHORT[v], icon: rareItem(v), on: n6.rares.includes(v) });
  const near12 = [];
  w.near12.rows.forEach((r, i) => {
    near12.push({ k: `s12${i}`, sel: true, label: r.kind ? nameOfStar(r.kind) : `恒星 ${i + 1}`, on: !!r.kind });
    near12.push(tidal(`s12${i}t`, r.lock, !r.kind));
  });
  near12.push({ k: 'bh', label: '黑洞', on: !!w.near12.bh }, { k: 'ns', label: '中子星', on: !!w.near12.ns });
  return [{ title: '母星系', cells: home }, { title: '6 ly 内', cells: near6 }, { title: '12 ly 内', cells: near12 }];
}

/** 点一下开关格子（下拉格子不走这里）。点不了的不动，回 false */
export function toggle(w, k) {
  let m;
  if ((m = /^p(\d)t$/.exec(k))) {
    const r = w.planets[Number(m[1])];
    if (!canTidal(r.theme)) return false;
    r.tidal = !r.tidal;
  } else if (k in w.home) w.home[k] = !w.home[k];
  else if (k === 's6t') {
    if (!starKey(w.near6)) return false;
    w.near6.lock = !w.near6.lock;
  } else if ((m = /^r(\d+)$/.exec(k))) {
    const v = Number(m[1]);
    w.near6.rares = RARES.filter((x) => (x === v ? !w.near6.rares.includes(v) : w.near6.rares.includes(x)));
  } else if ((m = /^s12(\d)t$/.exec(k))) {
    const r = w.near12.rows[Number(m[1])];
    if (!r.kind) return false;
    r.lock = !r.lock;
  } else if (k === 'bh' || k === 'ns') w.near12[k] = !w.near12[k];
  else return false;
  return true;
}

/** 下拉格子的菜单：{ title, items: [{ value, label, on }] }，第一项是「不限」 */
export function menuOf(w, k) {
  let m;
  if ((m = /^p(\d)$/.exec(k))) {
    const r = w.planets[Number(m[1])];
    return { title: `母星系的行星 ${Number(m[1]) + 1}`, items: [{ value: '0', label: '不限', on: !r.theme }, ...BIRTH_PLANETS.map((x) => ({ value: String(x.theme), label: tn(x.theme), on: r.theme === x.theme }))] };
  }
  const now = k === 's6' ? starKey(w.near6) : w.near12.rows[Number(k.slice(3))]?.kind ?? '';
  return { title: k === 's6' ? '6 ly 内的恒星' : `12 ly 内的恒星 ${Number(k.slice(3)) + 1}`, items: [{ value: '', label: '不限', on: !now }, ...STAR_OPTS.map(([v, t]) => ({ value: v, label: t, on: now === v }))] };
}

/** 下拉选了一样（同旧版：换成不能潮汐锁定的主题、不选恒星时，潮汐锁定跟着取消） */
export function pick(w, k, value) {
  let m;
  if ((m = /^p(\d)$/.exec(k))) {
    const r = w.planets[Number(m[1])];
    r.theme = Number(value) || 0;
    if (!canTidal(r.theme)) r.tidal = false;
  } else if (k === 's6') {
    for (const [x] of STAR_OPTS) w.near6[x] = value === x;
    if (!value) w.near6.lock = false;
  } else if ((m = /^s12(\d)$/.exec(k))) {
    const r = w.near12.rows[Number(m[1])];
    r.kind = value;
    if (!value) r.lock = false;
  }
}

/** 选了几条：亮着的格子数 */
export const countOn = (w) => groupsOf(w).reduce((n, g) => n + g.cells.filter((c) => c.on).length, 0);
export { wishActive };

/** 交给后台线程的那份（只留起作用的部分，同旧版 wishNow） */
export const wishNow = (w) => ({ home: { ...w.home }, planets: activeRows(w).map((r) => ({ ...r })), near6: { ...w.near6, rares: w.near6.rares.slice() }, near12: { ...w.near12, rows: starRows(w).map((r) => ({ ...r })) } });

const rowText = (r) => (r.theme ? `${r.tidal ? '潮汐锁定的' : ''}${tn(r.theme)}` : r.tidal ? '潮汐锁定的行星' : '');

/** 收起时那一行（找到的种子上面）：选了哪些条件，按组写「母星系有…；6 ly 内有…；12 ly 内有…」 */
export function wishText(w) {
  const parts = [];
  const home = [...activeRows(w).map(rowText), ...HOME_OPTS.filter(([k]) => w.home[k]).map(([, t]) => t)].filter(Boolean);
  if (home.length) parts.push(`母星系有${home.join('、')}`);
  const n6 = [starText(w.near6), ...w.near6.rares.map((v) => SHORT[v])].filter(Boolean);
  if (n6.length) parts.push(`6 ly 内有${n6.join('、')}`);
  const n12 = [...starRows(w).map(starText), w.near12.bh && '黑洞', w.near12.ns && '中子星'].filter(Boolean);
  if (n12.length) parts.push(`12 ly 内有${n12.join('、')}`);
  return parts.join('；');
}

const dist = (d) => (d > 0 ? d.toFixed(1) : '母星系');
/** 找到的种子离得多远（指着种子号时看；同旧版 resultLine）。r 是后台回的 { seed, d }，w 是找的时候的条件（wishNow） */
export function resultLine(r, w) {
  const d = r.d, parts = [];
  for (const [k] of STAR_OPTS) if (w.near6[k]) parts.push(`${starText(w.near6)} ${dist(d[k])}`);
  for (const v of w.near6.rares) parts.push(`${SHORT[v]} ${dist(d.rares?.[v])}`);
  starRows(w).forEach((row, i) => {
    if (!w.near6[row.kind] || d.near12?.[i] !== d[row.kind]) parts.push(`${starText(row)} ${dist(d.near12?.[i])}`); // 和 6 ly 那行是同一颗的不重写
  });
  if (d.bh != null) parts.push(`黑洞 ${dist(d.bh)}`);
  if (d.ns != null) parts.push(`中子星 ${dist(d.ns)}`);
  if (!parts.length) {
    for (const row of w.planets) parts.push(rowText(row));
    const t = HOME_OPTS.filter(([k]) => w.home[k]).map(([, t]) => t);
    if (t.length) parts.push(`母星系 ${t.join('、')}`);
  }
  return parts.filter(Boolean).join(' · ');
}
