// 把拼好的那一张切成几份，一份一份贴（docs/globe.md「分开粘贴」）。最多五份：赤道三段，北半球、南半球各一份（用户 12/27 定的五份）。
//
// 为什么切：贴的时候游戏只用一个核，每座建筑（分拣器除外）都要和图里的每一座比一遍，时间跟着建筑数的平方长。切成五份，每份比的次数大约是整张的 1/25。
// 怎么对得上：每一份都写全 12 条带的区（南北共 23 个），两极空着也写：只写到用着的带，对齐的位置就密（写到 57.6° 是隔 1.8°），差几格就错开。几条纬度带的格子要同时对齐，一圈只有 20 个位置（隔 18°，赤道上 50 格），光标差几格都会吸到同一个上，纬度不管。
//   每一份都在 0 号经线边上同一处带一座全息信标，后贴的对着它贴（用户 12/28 出的主意；12/27 量过：指头一份的正中间不行，那里离对齐的线能差 41 格）。
// 哪里能切：接着的不拆；分两次贴游戏管得更严的（Field.strict）也不拆。剩下的按经度分，赤道头一段在光标左右，贴下去就在人身边。
import { areasOf } from './join.js';
import { STRICT_FAR } from './check.js';
import { toStr } from '../vendor/codec/parser.js';
import { BANDS, PLOT_LINES } from '../emit/lat-bands.js';
import { plotOf } from './plots.js';

/** 整张不到这么多座就不切；赤道也是每段大约这么多，最多三段 */
export const EACH = 35000;
const EQUATOR_MOST = 3;
const FEW = 50; // 赤道空着、只有几座连电网的配电站：不值得单贴一次，跟着北半球（没有北半球跟着南半球）

/** 不能拆开贴的绑在一起，回 [[编号]] */
function groupsOf(bp, F) {
  const B = bp.buildings, up = Int32Array.from({ length: B.length }, (_, i) => i);
  const find = (i) => {
    while (up[i] !== i) i = up[i] = up[up[i]];
    return i;
  };
  const tie = (a, b) => { up[find(b)] = find(a); };
  for (const b of B) for (const to of [b.outputObjIdx, b.inputObjIdx]) if (to >= 0) tie(b.index, to);
  for (let i = 0; i < B.length; i++) {
    const far = B[i].itemId === 2311 ? STRICT_FAR : F.look(i, false);
    for (const j of F.around(i, far)) if (find(i) !== find(j) && F.strict(i, j)) tie(i, j);
  }
  const by = new Map();
  for (let i = 0; i < B.length; i++) (by.get(find(i)) ?? by.set(find(i), []).get(find(i))).push(i);
  return [...by.values()];
}

/** 这一半（赤道、北、南）叫什么：赤道看是不是只有一侧（half：全在北 1、全在南 -1，两边都有 0），南北两边看里头有没有极地的 */
function nameOf(side, half, bands) {
  if (!side) return half ? `赤道${half > 0 ? '北' : '南'}侧` : '赤道';
  const pole = (b) => BANDS[b].lo > PLOT_LINES.at(-1), word = side > 0 ? '北' : '南';
  return word + (bands.every(pole) ? '极' : bands.some(pole) ? '半球' : '高纬');
}

const FULL = BANDS.length - 1;
/** 只留 list 里的几座，编号重排；区写全，抓法和整张一样。mark：每一份都在同一处带上的信标（join.js 的 markSpot），没有就不带 */
function cut(bp, list, shortDesc, desc, mark) {
  const to = new Map(list.map((i, k) => [i, k])), of = (i) => (i < 0 ? -1 : to.get(i)), areas = areasOf(FULL), more = FULL - bp.primaryAreaIdx;
  const buildings = list.map((i, index) => ({ ...bp.buildings[i], index, areaIndex: bp.buildings[i].areaIndex + more, outputObjIdx: of(bp.buildings[i].outputObjIdx), inputObjIdx: of(bp.buildings[i].inputObjIdx) }));
  if (mark) buildings.push({ ...mark, index: buildings.length });
  const dragBoxSize = { x: bp.dragBoxSize.x, y: areas.reduce((n, a) => n + a.size.y, 0) };
  return { ...bp, header: { ...bp.header, shortDesc, desc }, cursorTargetArea: FULL, primaryAreaIdx: FULL, dragBoxSize, areas, buildings };
}

/**
 * 每块地方单独一张：画布上点哪块就复制哪块。whole 是 joinPlanet 的结果，回 { [哪一块]: { str, buildings, near } }。
 * 位置和整张里一模一样，区也写全，所以几块先后单独贴也对得上；电网自己连成一张。只有一块的就是整张。
 * near 是挨得太近、不能和它分两次贴的几块（弹射器旁边），没有就不写。
 * 只有一块时也带着信标：以后再加一块，新的对着它贴
 */
export function plotSheets(whole) {
  const { bp, str, plots, mark } = whole;
  if (plots.length === 1) return { [plots[0]]: { str, buildings: whole.buildings } };
  const out = Object.fromEntries(plots.map((key) => {
    const { list, more, icons } = whole.solo(key), name = plotOf(key)?.name ?? key, n = list.length + more.length + (mark ? 1 : 0);
    const all = { ...bp, header: { ...bp.header, icons: [...new Set(icons), 0, 0, 0, 0, 0].slice(0, 5) }, buildings: [...bp.buildings, ...more] };
    const what = `${name}这一块，${n} 座建筑。先贴过别的块，光标就对着全息信标贴。dspbp.com 生成`;
    return [key, { str: toStr(cut(all, [...list, ...more.map((b) => b.index)], name, what, mark)), buildings: n }];
  }));
  for (const [key, near] of Object.entries(whole.apart())) out[key].near = near;
  return out;
}

/**
 * whole 是 joinPlanet 的结果。回 [{ name 哪一片, i 第几段, of 一共几段, buildings 几座, str }]，照贴的先后；不用切的回空的。
 * 几份合起来就是整张：每座正好在一份里，写法不变，只有编号重排；每份另带一座对齐用的信标，都在同一处，后贴的对着它贴
 */
export function splitPlanet({ bp, mark, check: { field: F, paste } }, { each = EACH, title = '全球' } = {}) {
  const B = bp.buildings, mid = bp.primaryAreaIdx, turn = 2 * Math.PI;
  if (B.length <= each || !paste) return [];
  const sides = new Map([[0, []], [1, []], [-1, []]]);
  for (const list of groupsOf(bp, F)) {
    let x = 0, y = 0;
    for (const i of list) {
      x += Math.cos(F.lng[i]);
      y += Math.sin(F.lng[i]);
    }
    sides.get(Math.sign(B[list[0]].areaIndex - mid)).push({ list, lng: Math.atan2(y, x) });
  }
  const middle = sides.get(0), host = sides.get(1).length ? 1 : -1;
  if (middle.reduce((s, g) => s + g.list.length, 0) < Math.min(FEW, each) && sides.get(host).length) sides.get(host).push(...middle.splice(0));
  const west = paste.frames[mid].x, parts = [];
  for (const [side, groups] of sides) {
    const n = groups.reduce((s, g) => s + g.list.length, 0), of = side ? 1 : Math.min(EQUATOR_MOST, Math.ceil(n / each));
    if (!n) continue;
    // 头一段在 0 号经线（光标吸到的那条）左右
    const from = (g) => (((g.lng - west) / turn + 1 / (2 * of)) % 1 + 1) % 1;
    const rows = Array.from({ length: of }, () => []);
    let done = 0;
    for (const g of groups.sort((a, b) => from(a) - from(b))) {
      rows[Math.min(of - 1, Math.floor(((done + g.list.length / 2) / n) * of))].push(...g.list);
      done += g.list.length;
    }
    const lats = groups.flatMap((g) => g.list.filter((i) => B[i].itemId !== 2212).map((i) => F.lat[i])); // 接电网补的配电站会伸到另一侧
    const half = lats.every((x) => x > 0) ? 1 : lats.every((x) => x < 0) ? -1 : 0;
    const name = nameOf(side, half, [...new Set(groups.flatMap((g) => g.list.map((i) => Math.abs(B[i].areaIndex - mid))))].filter((b) => b || !side));
    const some = rows.filter((r) => r.length); // 赤道全是弹射器时拆不开，几段会空着
    some.forEach((list, i) => parts.push({ name, i: i + 1, of: some.length, list: list.sort((a, b) => a - b) }));
  }
  if (parts.length < 2) return [];
  return parts.map(({ list, ...p }, k) => {
    const what = `分 ${parts.length} 份贴，这是第 ${k + 1} 份。${k ? '光标对着第 1 份的全息信标贴。' : '先贴这份。'}dspbp.com 生成`;
    return { ...p, buildings: list.length + (mark ? 1 : 0), str: toStr(cut(bp, list, `${title} ${k + 1}/${parts.length}`, what, mark)) };
  });
}
