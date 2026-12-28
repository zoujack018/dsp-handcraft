// 高纬度跨 46.8° 线的图（线南、线北两区）怎么叠：沿线剪成上下两张单区的图，过线的带子在线边断开，断口的列和高度定死、行跟着图高走
// （parse.js 的 door），两张各叠各的，再照原位接回去。两区的列对列本来就按各自的格对好了，断口不挪，接回去还是对着的。
import { openBlueprint } from '../../vendor/codec/parser.js';
import { STATION_M, STATION_PLS_M, lineZone } from '../../gamedata.js';
import { isBelt, isStation } from './common.js';
import { apart } from './side.js';

/** 线南、线北那两条带，只留图占的那几行：线南的顶边挨着线，线北的底边挨着线 */
export function sideZone(side, rows) {
  const z = lineZone(side ? 'north' : 'south');
  const [b] = z.bands;
  return { ...z, bands: [side ? { ...b, hi: b.lo + rows - 1 } : { ...b, lo: b.hi - rows + 1 }] };
}

const spot = (b) => [Math.round(b.localOffset[0].x), Math.round(b.localOffset[0].y), Math.round(b.localOffset[0].z * 2)];

/**
 * 剪开。str 是两区的蓝图（蓝图码、解开的都行）。返回 { bp, sides: [线南, 线北], links, moved 有没有哪根过线的换了高度 }，不合样子的返回 { why }。
 *   sides 每项 { bp 单区的图, doors { top, belts } 交给 fold 的断口 }
 *   links 过线的每根带 { x: [线南第几列, 线北第几列], k 叠完两头的高度（半层数）, up 往北走, out, into 接上的那节的口号 }
 */
export function cutSeam(str) {
  const bp = str.areas ? str : openBlueprint(str);
  if (bp.areas.length !== 2) return { why: '不是两区图' };
  const rows = bp.areas[0].size.y;
  const at = new Map(); // 原图编号 → 在自己那半的编号
  const parts = [[], []];
  for (const b of bp.buildings) at.set(b.index, parts[b.areaIndex].push(b) - 1);
  const links = [];
  let moved = false;
  const belts = [new Map(), new Map()]; // 断口那节带 → 过线的高度
  const sides = parts.map((list, a) => ({
    doors: { top: !a, belts: belts[a] },
    bp: {
      ...bp, areas: [{ ...bp.areas[a], index: 0, parentIndex: -1, anchorLocalOffset: { x: 0, y: 0 } }], dragBoxSize: { ...bp.areas[a].size }, primaryAreaIdx: 0, cursorTargetArea: 0,
      buildings: list.map((b, index) => {
        const c = structuredClone({ ...b, index, areaIndex: 0 });
        for (const k of ['inputObjIdx', 'outputObjIdx']) if (c[k] >= 0) c[k] = bp.buildings[c[k]].areaIndex === a ? at.get(c[k]) : -1;
        return c;
      }),
    },
  }));
  for (const b of bp.buildings) {
    if (b.inputObjIdx >= 0 && bp.buildings[b.inputObjIdx].areaIndex !== b.areaIndex) return { why: '过线的不是带子接带子' };
    const next = bp.buildings[b.outputObjIdx];
    if (!next || next.areaIndex === b.areaIndex) continue;
    if (!isBelt(b.itemId) || !isBelt(next.itemId)) return { why: '过线的不是带子接带子' };
    const up = !b.areaIndex;
    const [s, n] = up ? [b, next] : [next, b];
    const [xs, ys, ks] = spot(s);
    const [xn, yn, kn] = spot(n);
    if (ys !== rows - 1 || yn !== 0) return { why: '过线的带子不在线边' };
    if (ks !== kn) return { why: '过线那一步不平' };
    // 叠好的图最高走到 2 层多，架得更高的过线降到一层；同一列上下几根各走一层
    const taken = links.filter((l) => l.x[0] === xs || l.x[1] === xn).map((l) => l.k);
    const k = [Math.min(ks, 2), 2, 4, 0].find((v) => taken.every((t) => Math.abs(t - v) >= 2));
    if (k == null) return { why: '一列上过线的带子太多' };
    moved ||= k !== ks;
    links.push({ x: [xs, xn], k, up, out: b.outputToSlot, into: next.inputFromSlot });
    belts[0].set(at.get(s.index), k);
    belts[1].set(at.get(n.index), k);
  }
  foesOf(parts, at, rows).forEach((m, a) => (sides[a].doors.foes = m));
  return { bp, sides, links, moved };
}

/** 一半里的站：{ id 编号, pls 是不是行星内的, x 第几列, d 离线几行 }。rows：线南那半有几行，线北不给 */
const stationsOf = (list, rows) => list.filter((b) => isStation(b.itemId)).map((b) => ({ id: b.index, pls: b.itemId === 2103, x: spot(b)[0], d: rows == null ? spot(b)[1] : rows - 1 - spot(b)[1] }));
const needOf = (s, n) => (s.pls && n.pls ? STATION_PLS_M : STATION_M);
/** 叠好的两半接回去，隔着线的站够不够远 */
export function stationsFit([south, north]) {
  const line = lineZone('south').bands[0].hi;
  const N = stationsOf(north.buildings, null);
  return stationsOf(south.buildings, south.areas[0].size.y).every((s) => N.every((n) => apart(line, [s.x, s.d], [n.x, n.d]) >= needOf(s, n)));
}
/** 线南已经叠好，线北照它的站在哪重叠一次：线北那半的 doors */
export function facing(doors, plain, south) {
  const S = stationsOf(south.buildings, south.areas[0].size.y);
  return { ...doors, foes: new Map(stationsOf(plain.buildings, null).map((n) => [n.id, S.map((s) => ({ x: s.x, d: s.d, need: needOf(s, n) }))])) };
}

/**
 * 隔着线的两座站叠完不能太近：能挤掉的行照两边离线多远分。返回 [线南, 线北]，各是 站在自己那半的编号 → [{ x 对面那座在它那边第几列, d 离线几行, need 至少几米 }]。
 * 对面那座先当它不横着挪；真挪了、接回去太近，照挪过的再叠一次（facing）
 */
function foesOf(parts, at, rows) {
  const line = lineZone('south').bands[0].hi;
  const [S, N] = parts.map((list, a) => stationsOf(list, a ? null : rows).map((s) => ({ ...s, id: at.get(s.id) })));
  const out = [new Map(), new Map()];
  const add = (m, id, v) => m.set(id, [...(m.get(id) ?? []), v]);
  for (const s of S)
    for (const n of N) {
      const need = needOf(s, n);
      const split = (less) => {
        const a = Math.min(s.d, Math.round((less * s.d) / Math.max(1, s.d + n.d)));
        return [s.d - a, n.d - Math.min(n.d, less - a)];
      };
      let less = s.d + n.d;
      while (less > 0 && apart(line, [s.x, split(less)[0]], [n.x, split(less)[1]]) < need) less--;
      const [a, b] = split(less);
      add(out[0], s.id, { x: n.x, d: b, need });
      add(out[1], n.id, { x: s.x, d: a, need });
    }
  return out;
}
/** 接回去：halves 是叠好的两半（解开的蓝图，没叠成的给剪开时那张）。返回蓝图对象 */
export function joinSeam({ bp, links }, halves) {
  const rows = halves.map((h) => h.areas[0].size);
  const first = halves[0].buildings.length;
  const buildings = halves.flatMap((h, a) => h.buildings.map((b) => {
    const c = structuredClone(b);
    c.index += a * first;
    c.areaIndex = a;
    for (const k of ['inputObjIdx', 'outputObjIdx']) if (a && c[k] >= 0) c[k] += first;
    return c;
  }));
  const beltAt = halves.map((h, a) => new Map(h.buildings.filter((b) => isBelt(b.itemId)).map((b) => [spot(b).join(), buildings[b.index + a * first]])));
  for (const { x, k, up, out, into } of links) {
    const ends = [beltAt[0].get([x[0], rows[0].y - 1, k].join()), beltAt[1].get([x[1], 0, k].join())];
    if (!ends[0] || !ends[1]) throw new Error('线边的断口没带子');
    const [from, to] = up ? ends : [ends[1], ends[0]];
    if (from.outputObjIdx >= 0 || to.inputObjIdx >= 0) throw new Error('线边的断口接着别的');
    Object.assign(from, { outputObjIdx: to.index, outputToSlot: out });
    to.inputFromSlot = into;
  }
  const size = { x: Math.max(rows[0].x, rows[1].x), y: rows[0].y + rows[1].y };
  return {
    ...bp, buildings, dragBoxSize: size, cursorOffset: { x: size.x >> 1, y: rows[0].y >> 1 },
    areas: bp.areas.map((a, i) => ({ ...a, size: { ...rows[i] }, ...(i && { anchorLocalOffset: { ...a.anchorLocalOffset, y: rows[0].y } }) })),
  };
}

/** 两区摊在一张上（线北整个往上挪开）：只拿来核对是不是同一条线（guard.js 的 sameLine），不出图 */
export function flatSeam(bp) {
  const lift = bp.areas[0].size.y + 10;
  return { ...bp, buildings: bp.buildings.map((b) => (b.areaIndex ? { ...b, localOffset: b.localOffset.map((o) => ({ ...o, y: o.y + lift })) } : b)) };
}
