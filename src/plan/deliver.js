// 挑中的那张做成交出去的样子：口伸到外沿、共享翘曲器的带子接上。
import { powerCells } from '../gamedata.js';
import { deliveredStats } from '../metrics/delivered.js';
import { spaceStats } from '../metrics/space.js';
import { chainTiles } from '../model/layout.js';
import { slopesCross } from '../rules/belts.js';
import { carvedDelivery } from './carve.js';
import { translateLayout } from './coordinates.js';
import { gatherLayout, LOOSE } from './gather.js';
import { isLanky } from './layout/shared.js';
import { linkWarpers } from './stations.js';

/**
 * 普通物流（不接物流站）的图边出入口一律通到图外，并且比图上别的东西都往外多出一格
 * （用户 12/09：「入口往外多伸一格」「必须这个可以延伸到外面,额外出来一格」）。
 * 图上别的东西（工厂、分拣器、供电设施、集装机、喷涂机、别的带子的每一节，不管多高；只不算各个口自己那条带在口那一格的几节）
 * 在某个方向上最远到第 O 格，口在第 O + 1 格或更外就算伸出去了；除了自己那条带离开口的那一边，三个方向有一个做到就不动（同独立检查）。
 * 都没做到的往外接一节一节的带子，接到第 O + 1 格：自己那条带横着离开口的顺着往外接，竖着离开的（左右边上的口在那一列拐弯）
 * 往口在的那一边横着接（入口加在 leg.pre 最外头，出口加在 leg.post 后头，增产剂带加在 cells 前头）。
 * 接的那几格：没东西或只有高架（第 1 层及以上）的走地面；地面有别的带子时那一格抬半层（z 0.5）跨过去（同游戏里手拉横穿，
 * game-rules 第 38 条），一格最多升降半层，最外那格在地面。那一格有工厂、分拣器、供电设施、集装机、喷涂机，或半层的位置也有带子、
 * 有原地升降穿过，或者和同一条边上别的坡上下对调，就接不出去：这个口不动（独立检查会报，emit/check.js 的 shortPorts）。
 * 分两步用：finishTail 里每个候选先试一遍（apply: false，不改布局），接不出去、伸出去以后超尺寸上限的按不可行处理；
 * 挑定的那张最后才真的接上（planSteps）。前期线额外比较出入口接完的面积、带数。开启成图裁剪时先用副本计伸口后的实际利用率，其他情况仍用伸口前的利用率。
 * apply 时 L 原地改（legs、ports、proLines 换成新数组，改到的那几个换成复制的一份，宽、长、面积、带数、origin、portsOut 跟着改；
 * 利用率 L.space 不重算，照伸出去之前的）。返回 { added 接了几节, failed 几个口接不出去, width, height 伸出去以后的宽长 }
 */
export function extendPorts(L, { apply = true } = {}) {
  const none = { added: 0, failed: 0, width: L.width, height: L.height };
  if (!L.chains || !L.ports?.length || !L.legs) return none;
  // 规划坐标是整数，常用范围内用数字作键。外部传来的非整格和大坐标仍按原样处理。
  const key = (x, y) => Number.isInteger(x) && Number.isInteger(y) && Math.abs(x) < 1e6 && Math.abs(y) < 1e6
    ? x * 2000000 + y : `${x},${y}`;
  // 格 → { solid 有带子以外的东西, belts: [[z, 谁的]] }；谁的：第几条物品带 c<i>、第几条增产剂带 p<i>
  const grid = new Map();
  const at = (x, y) => {
    const k = key(x, y);
    let c = grid.get(k);
    if (!c) grid.set(k, (c = { x, y, solid: false, belts: [], lifts: [] }));
    return c;
  };
  const solid = (x, y) => (at(x, y).solid = true);
  const edges = new Map(); // 「小格|大格」→ [[小格那头的高度, 大格那头的高度]]（同一条边上的坡，rules/belts.js 的 slopesCross）
  const edgeKey = (a, b) => (a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]) ? [`${key(a[0], a[1])}|${key(b[0], b[1])}`, false] : [`${key(b[0], b[1])}|${key(a[0], a[1])}`, true]);
  const seq = (tiles, own) => {
    for (let i = 0; i < tiles.length; i++) {
      const [x, y, z] = tiles[i];
      at(x, y).belts.push([z, own]);
      const n = tiles[i + 1];
      if (!n) continue;
      if (n[0] === x && n[1] === y) at(x, y).lifts.push([Math.min(z, n[2]), Math.max(z, n[2])]);
      // 新接的每条边都在 0…0.5 层之间。两个端点都不高于 0 或都不低于
      // 0.5 时，两端高度差不可能异号，不必为这样的边建索引。
      else if ((z > 0 || n[2] > 0) && (z < 0.5 || n[2] < 0.5)) {
        const [k, flip] = edgeKey(tiles[i], n);
        (edges.get(k) ?? edges.set(k, []).get(k)).push(flip ? [n[2], z] : [z, n[2]]);
      }
    }
  };
  const chainOfLeg = new Map(), mains = [];
  L.chains.forEach((ch, i) => {
    for (const q of ch.parts) if (q.leg != null) chainOfLeg.set(q.leg, i);
    const t = chainTiles(L, ch);
    mains[i] = t.main;
    for (const cells of [t.main, ...t.extra]) seq(cells, `c${i}`);
  });
  (L.proLines || []).forEach((pl, i) => seq(pl.cells, `p${i}`));
  for (const p of L.pos.values()) {
    const cy = L.rowCy[p.row];
    const hw = (p.g.bodyWidth - 1) / 2;
    for (const cx of p.centers) for (let x = cx - hw; x <= cx + hw; x++) for (let y = cy - p.g.bodyBelow; y <= cy + p.g.bodyAbove; y++) solid(x, y);
  }
  for (const s of L.sorterList || []) {
    const seg = L.segments[s.segId];
    const sg = L.rowCy[L.pos.get(s.bid).row] > seg.y ? 1 : -1; // 从带子那格往工厂那头
    for (let k = 0; k <= s.length; k++) solid(s.col, seg.y + sg * k);
  }
  for (const g of L.labGaps || []) for (const t of g.taps) for (let x = Math.min(t.cx, g.x); x <= Math.max(t.cx, g.x); x++) solid(x, t.y);
  for (const n of L.power?.nodes ?? []) for (const [x, y] of powerCells(L.power.itemId, n.x, n.y)) solid(x, y);
  for (const p of L.pilers || []) for (const k of [-1, 0, 1]) solid(p.x + k * p.dx, p.y + k * p.dy); // 集装机的碰撞体顺着带子伸出前后各一格
  for (const c of L.coaters || []) for (const k of [-1, 0, 1]) solid(c.x + k * Math.sign(c.x - c.ix), c.y + k * Math.sign(c.y - c.iy)); // 喷涂机压着它那格和前后各一格
  // 要管的口：口那一格（地面）、往外的方向、自己那条带是谁的、怎么接
  const ports = [];
  L.ports.forEach((port, pi) => {
    if (port.station != null) return;
    let tiles = null;
    let own = null;
    let kind = null;
    let li = null;
    if (port.leg != null) {
      const leg = L.legs[port.leg];
      if (!leg || (leg.kind !== 'in' && leg.kind !== 'out') || leg.stub || !chainOfLeg.has(port.leg)) return;
      const ci = chainOfLeg.get(port.leg);
      tiles = mains[ci];
      own = `c${ci}`;
      kind = leg.kind;
    } else if (port.spray) {
      li = (L.proLines || []).findIndex((pl) => !pl.station && pl.cells[0]?.[0] === port.x && pl.cells[0]?.[1] === port.y);
      if (li < 0) return;
      tiles = L.proLines[li].cells;
      own = `p${li}`;
      kind = 'in';
    } else return;
    const order = kind === 'in' ? tiles : tiles.slice().reverse();
    const end = order[0];
    if (!end || end[0] !== port.x || end[1] !== port.y || end[2] !== 0) return;
    const next = order.find((t) => t[0] !== end[0] || t[1] !== end[1]);
    if (!next) return;
    ports.push({ pi, port, kind, li, own, bx: next[0] - end[0], by: next[1] - end[1], side: port.leg != null });
  });
  if (!ports.length) return none;
  // 别的东西在四个方向上最远到哪：口那一格里口自己那条带的几节不算
  const mine = new Map(ports.map((q) => [key(q.port.x, q.port.y), q.own]));
  let left = -Infinity, right = -Infinity, up = -Infinity, down = -Infinity;
  for (const [k, c] of grid) {
    const skip = mine.get(k);
    if (!c.solid && c.belts.every(([, o]) => o === skip)) continue;
    left = Math.max(left, -c.x);
    right = Math.max(right, c.x);
    down = Math.max(down, -c.y);
    up = Math.max(up, c.y);
  }
  const far = (dx, dy) => dx === -1 && !dy ? left : dx === 1 && !dy ? right :
    dy === -1 && !dx ? down : dy === 1 && !dx ? up : -Infinity;
  let added = 0;
  let air = 0;
  let failed = 0;
  const legs = L.legs.slice();
  const outPorts = L.ports.slice();
  const pros = L.proLines ? L.proLines.slice() : null;
  let x0 = -(L.origin?.x ?? 0);
  let y0 = -(L.origin?.y ?? 0);
  let x1 = x0 + L.width - 1;
  let y1 = y0 + L.height - 1;
  const grown = { left: 0, right: 0, bottom: 0, top: 0 };
  const before = { x0, y0, x1, y1 };
  const gap = (port, dx, dy) => far(dx, dy) + 1 - (port.x * dx + port.y * dy); // 还差几格
  for (const q of ports) {
    const { port, bx, by } = q;
    // 已经在某个方向（自己那条带的方向不算）上多出一格的不用接（同独立检查）
    if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => !(dx === bx && dy === by) && gap(port, dx, dy) <= 0)) continue;
    // 往哪伸：自己那条带横着离开口的顺着往外；竖着离开的（左右边上的口在那一列拐弯），往口在的那一边伸
    const [dx, dy] = by !== 0 && q.side ? [port.x - before.x0 <= before.x1 - port.x ? -1 : 1, 0] : [-bx, -by];
    const need = gap(port, dx, dy);
    if (need <= 0) continue;
    // 往外一格一格：挑地面，地面有别的带子就半层
    const cells = [];
    let ok = true;
    let prev = [port.x, port.y, 0];
    for (let k = 1; k <= need && ok; k++) {
      const x = port.x + k * dx;
      const y = port.y + k * dy;
      const c = grid.get(key(x, y));
      let z = null;
      if (!c) z = 0;
      else if (!c.solid) {
        const free = (h) => c.belts.every(([bz]) => Math.abs(bz - h) >= 0.26) && c.lifts.every(([lo, hi]) => !(lo < h - 1e-9 && hi > h + 1e-9));
        z = free(0) ? 0 : free(0.5) ? 0.5 : null;
      }
      if (z == null || (k === need && z !== 0)) ok = false;
      else {
        const [ek, flip] = edgeKey(prev, [x, y, z]);
        const [a0, a1] = flip ? [z, prev[2]] : [prev[2], z];
        if ((edges.get(ek) ?? []).some(([c0, c1]) => slopesCross(a0, a1, c0, c1))) ok = false;
        cells.push([x, y, z]);
        prev = [x, y, z];
      }
    }
    if (!ok) {
      failed++;
      continue;
    }
    for (let i = 0; i < cells.length; i++) seq(i ? [cells[i - 1], cells[i]] : [[port.x, port.y, 0], cells[0]], q.own);
    const tip = cells.at(-1);
    if (q.li != null) {
      const pl = pros[q.li];
      pros[q.li] = { ...pl, cells: [...cells.slice().reverse(), ...pl.cells], edge: [tip[0], tip[1]] };
    } else {
      const leg = legs[port.leg];
      legs[port.leg] = q.kind === 'in' ? { ...leg, pre: [...cells.slice().reverse(), ...(leg.pre ?? [])] } : { ...leg, post: [...(leg.post ?? []), ...cells] };
    }
    outPorts[q.pi] = { ...port, x: tip[0], y: tip[1] };
    added += cells.length;
    air += cells.filter((c) => c[2] > 0).length;
    x0 = Math.min(x0, tip[0]);
    x1 = Math.max(x1, tip[0]);
    y0 = Math.min(y0, tip[1]);
    y1 = Math.max(y1, tip[1]);
  }
  const res = { added, failed, width: x1 - x0 + 1, height: y1 - y0 + 1 };
  if (!apply || !added) return res;
  L.legs = legs;
  L.ports = outPorts;
  if (pros) L.proLines = pros;
  L.belts += added;
  L.airBelts = (L.airBelts ?? 0) + air;
  // 伸到图外的：图往那边变宽、变长（portsOut 记四边各加了几格，左边、下边的也计进 origin）
  grown.left = before.x0 - x0;
  grown.right = x1 - before.x1;
  grown.bottom = before.y0 - y0;
  grown.top = y1 - before.y1;
  if (grown.left || grown.right || grown.bottom || grown.top) {
    L.origin = { x: -x0, y: -y0 };
    L.width = res.width;
    L.height = res.height;
    L.area = L.width * L.height;
    const o = L.portsOut ?? { left: 0, right: 0, bottom: 0, top: 0 };
    L.portsOut = { left: o.left + grown.left, right: o.right + grown.right, bottom: o.bottom + grown.bottom, top: o.top + grown.top };
  }
  return res;
}

/** 交出去的样子：出入口伸到图外；gather 时口再收到一处（gather.js），收过的利用率照新图重算 */
export function deliveryLayout(raw, carve, gather = false) {
  const full = (carve && carvedDelivery(raw)) || null;
  const layout = { ...(full ?? raw) };
  const more = !full && extendPorts(layout).added > 0;
  const loose = more ? { ...layout } : (full ?? raw);
  if (!gather || !gatherLayout(layout)) return loose;
  if (layout.space) layout.space = layout.space.exBelt != null ? deliveredStats(layout) : spaceStats(layout);
  layout[LOOSE] = loose;
  return layout;
}

/** 贴图边的站常只剩朝外的口。原框接不全才试多一行或一列（面积至多多 5%），守住宽长和高纬度 50 行分界。 */
export function finishWarpers(L, { maxWidth, maxHeight, maxAspect }, zone) {
  const route = (dw, dh, left, bottom) => {
    const x = (L.origin?.x ?? 0) + left, y = (L.origin?.y ?? 0) + bottom;
    // 供电在左、下边加过地时也能在那一圈走。寻路网格从 0 起，交图仍用原来的坐标。
    const base = x || y ? translateLayout(structuredClone(L), x, y) : L;
    const width = L.width + dw, height = L.height + dh;
    const out = linkWarpers({ ...base, width, height, area: width * height, origin: { x: 0, y: 0 } });
    if (x || y) translateLayout(out, -x, -y);
    out.origin = { x, y };
    return out;
  };
  let best = route(0, 0, 0, 0);
  if (best.warperLinks.length === L.stations.length - 1 || !L.feasible) return best;
  const sides = [[1, 0], [0, 1]].sort(([a], [b]) => (a - b) * (L.height - L.width));
  for (const [dw, dh] of sides) {
    const w = L.width + dw, h = L.height + dh;
    if (w * h > L.area * 1.05 || (maxWidth && w > maxWidth) || (maxHeight && h > maxHeight)) continue;
    if (zone === 'high' && L.height <= 50 && h > 50) continue;
    if (maxAspect ? Math.max(w / h, h / w) > maxAspect : isLanky(w, h)) continue;
    for (const shift of [0, 1]) {
      const q = route(dw, dh, dw * shift, dh * shift);
      if (q.warperNotes.length < best.warperNotes.length ||
          (q.warperNotes.length === best.warperNotes.length && q.warperLinks.length > best.warperLinks.length)) best = q;
      if (best.warperLinks.length === L.stations.length - 1) return best;
    }
  }
  return best;
}
