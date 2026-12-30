// 整体压紧。顶点的整数位移 d ≥ 0，边 a→b（权 c）要求 d(a) ≤ d(b)+c。
// 固定距离的物件相互约束，空格和可删直带提供余量。最短路给出一次投影的最大缩量。
import { chainTiles } from '../model/layout.js';
import { faceTooClose, SIDE_SLOT, GAME_BOXES, stationEwRatio, stationSpan, narrowestEW, OVERPASS_IDS, OVERPASS_Z, OVERPASS_ZMAX } from '../gamedata.js';
import { colliderBox, boxesOverlap } from '../rules/geometry.js';
import { solidsMeet } from '../emit/latitude.js';
import { fitPlacement, placePower, powerBands } from './power.js';
import { stationGap } from './stations.js';
import { route } from './route.js';
import { sideZone } from './fold/seam.js';
import { zoneEw } from './layout/shared.js';
import { deliveredStats } from '../metrics/delivered.js';
import { validate } from './validate.js';
import { emitBlueprint } from '../emit/blueprint.js';
import { checkBlueprint } from '../emit/check.js';
import { holds, reread, toStr } from '../vendor/codec/parser.js';

// 只在 0…limit 内求最短路。权为零的同一桶边走边加，不依赖排序。
function distances(links, size, reverse, start, limit) {
  const head = new Int32Array(size).fill(-1), next = new Int32Array(links.length / 3);
  for (let i = 0; i < links.length; i += 3) {
    const a = links[i + reverse];
    next[i / 3] = head[a];
    head[a] = i;
  }
  const d = new Uint8Array(size).fill(limit);
  const buckets = Array.from({ length: limit }, () => []);
  d[start] = 0;
  buckets[0].push(start);
  for (let k = 0; k < limit; k++) {
    for (const a of buckets[k]) {
      if (d[a] < k) continue;
      if (!reverse && a === size - 1 && k === 0) return d;
      for (let j = head[a]; j >= 0; j = next[j / 3]) {
        const b = links[j + 1 - reverse], t = k + links[j + 2];
        if (t >= d[b]) continue;
        d[b] = t;
        buckets[t].push(b);
      }
    }
  }
  return d;
}

function* seams(L, vertical, zone, paths, rematch) {
  const ox = L.origin?.x ?? 0, oy = L.origin?.y ?? 0;
  const width = vertical ? L.width : L.height;
  const area = L.area;
  // 地面格直接用下标，高架只给实际用到的格编号。高度按半层。
  const xy = vertical ? (x, y) => (y + oy) * width + x + ox : (x, y) => (x + ox) * width + y + oy;
  const air = new Map(), keys = [];
  const key = (x, y, z) => xy(x, y) + z * 2 * area;
  for (const path of paths) for (const [x, y, z] of path) if (z) {
    const k = key(x, y, z);
    air.set(k, area + keys.length);
    keys.push(k);
  }
  const id = (x, y, z) => z ? air.get(key(x, y, z)) : xy(x, y);
  const size = area + keys.length;
  const fixed = new Uint8Array(area); // 工厂、站身挡住相邻各层
  const cell = new Uint8Array(size); // 0 空，1 可删的平直带，2 禁删
  const links = [];
  const limit = Math.min(6, width - 1);
  if (limit < 1) return;
  const force = (a, b, slack = 0) => { if (a !== b && slack < limit) links.push(a, b, Math.max(0, slack)); };
  const tie = (a, b) => { force(a, b); force(b, a); };
  const box = (x, y, half, below, above, clearance = 1) => {
    for (let j = y - below; j <= y + above; j++) for (let i = x - half; i <= x + half; i++) {
      if (i + ox < 0 || i + ox >= L.width || j + oy < 0 || j + oy >= L.height) continue;
      const k = xy(i, j);
      fixed[k] = clearance;
      cell[k] = 2;
      tie(k, xy(x, y));
    }
  };
  const ew = zone ? Math.max(zone.ew, narrowestEW(L.height - (vertical ? 0 : 1))) : 1;
  for (let r = 0; r < L.rows.length; r++) {
    const y = L.rowCy[r];
    let last;
    for (const bid of L.rows[r]) {
      const { g, centers } = L.pos.get(bid);
      for (const x of centers) {
        box(x, y, (g.bodyWidth - 1) / 2, g.bodyBelow, g.bodyAbove, OVERPASS_IDS.has(g.factoryId) ? 2 : 1);
        if (last) {
          // 同排共用 rowCy。横向看似空的一列也可能是相邻建造盒要求的间距。
          if (!vertical) tie(xy(last.x, y), xy(x, y));
          else {
            const a = colliderBox(last.id, 0, 0, 0);
            for (let gap = 0; gap < limit; gap++) {
              const d = x - last.x - 1 - gap;
              if (d <= 0 || boxesOverlap(a, colliderBox(g.factoryId, 0, d, 0)) ||
                  solidsMeet({ z: 0, boxes: GAME_BOXES.get(last.id) }, { z: 0, boxes: GAME_BOXES.get(g.factoryId) }, d * ew, 0)) {
                force(xy(x, y), xy(last.x, y), gap);
                break;
              }
            }
          }
        }
        last = { x, id: g.factoryId };
      }
    }
  }
  for (const { x, y } of L.stations || []) box(x, y, 3, 3, 3);
  // 同一轴上的相对位移也受物流站最小间距限制。把必然过不了的距离提前排除，
  // 其它方向有余地时仍可从站的同一侧裁。投影完再按实际距离重查。
  if (L.stations?.length > 1) {
    const ew = stationEwRatio(zoneEw(L)), min = stationGap(L.stationType);
    for (let i = 1; i < L.stations.length; i++) for (let j = 0; j < i; j++) {
      const a = L.stations[i], b = L.stations[j];
      const dx = Math.abs(a.x - b.x), dy = Math.abs(a.y - b.y);
      for (let k = 1; k <= Math.min(limit, vertical ? dx : dy); k++) {
        if (stationSpan(vertical ? dx - k : dx, vertical ? dy : dy - k, ew) >= min) continue;
        const x = xy(a.x, a.y), y = xy(b.x, b.y);
        if (vertical ? a.x > b.x : a.y > b.y) force(x, y, k - 1);
        else force(y, x, k - 1);
        break;
      }
    }
  }
  // 带子只能缩短。跨方向、升降、坡两端必须同移，拐弯和带头带尾都不能删。
  const axis = vertical ? 0 : 1;
  for (const path of paths) {
    let prev;
    for (let i = 0; i < path.length; i++) {
      const [x, y, z] = path[i], p = path[i - 1], q = path[i + 1];
      const a = id(x, y, z);
      if (!p || !q || p[2] !== z || q[2] !== z || Math.abs(p[axis] - q[axis]) !== 2) cell[a] = 2;
      else if (!cell[a]) cell[a] = 1;
      if (p) {
        const delta = path[i][axis] - p[axis];
        if (!delta || p[2] !== z) tie(a, prev);
        else if (delta > 0) force(prev, a);
        else force(a, prev);
      }
      prev = a;
    }
  }
  // 取放段的两头及分流点、独立出入口、站口直段、喷涂和集装窗口。
  for (const s of L.segments) {
    const a = xy(s.a, s.y), b = xy(s.b, s.y);
    cell[a] = cell[b] = 2;
    if (!vertical) tie(a, b);
    if (s.split != null) {
      cell[xy(s.split, s.y)] = 2;
      if (s.split > s.a) {
        cell[xy(s.split - 1, s.y)] = 2;
        tie(xy(s.split - 1, s.y), xy(s.split, s.y)); // 两半分属两条路径，仍要相邻
      }
    }
  }
  if (rematch) {
    // 没有高架、出入口、喷涂窗和分流点的自由段端，原来往往只因分拣器而保留。
    const ends = new Set();
    for (const l of L.legs) {
      if (L.segments[l.to]) ends.add(l.to + ':' + L.segments[l.to].entryX);
      if (L.segments[l.from]) ends.add(l.from + ':' + L.segments[l.from].exitX);
    }
    for (const s of L.segments) if (s.a < s.b && s.split == null && !s.sprayGap) {
      for (const x of [s.a, s.b]) {
        if (!ends.has(s.id + ':' + x) && !L.ports.some((p) => p.x === x && p.y === s.y)) cell[xy(x, s.y)] = 1;
      }
    }
  }
  for (const l of L.legs) {
    if (!l.direct && l.edge != null && l.py != null) cell[xy(l.edge, l.py)] = 2;
    for (const [x, y] of l.stub?.slice(0, 3) || []) cell[xy(x, y)] = 2;
  }
  for (const p of L.pilers || []) for (let k = -1; k <= 1; k++) cell[xy(p.x + k * p.dx, p.y + k * p.dy)] = 2;
  for (const c of L.coaters || []) {
    const center = id(c.x, c.y, c.z), tap = id(c.ix, c.iy, (c.z ?? 0) + 1);
    if (center == null || tap == null) return;
    cell[tap] = 2;
    tie(center, tap);
    const path = paths[c.chain];
    const at = path.findIndex(([x, y, z]) => x === c.x && y === c.y && z === (c.z ?? 0));
    if (at < 0) return;
    // 开放入口允许中心在第二节，窗口可能只有四节。
    for (const t of path.slice(Math.max(0, at - 2), at + 3)) {
      const b = id(...t);
      cell[b] = 2;
      tie(center, b);
    }
  }
  for (const g of L.labGaps || []) {
    box(g.x, g.y0, 0, 0, g.y1 - g.y0);
    for (const t of g.taps) tie(xy(t.cx, L.rowCy[L.pos.get(t.bid).row]), xy(g.x, t.y));
  }
  const taps = rematch ? [] : null;
  const spans = vertical && !rematch ? new Int32Array(area).fill(-1) : null;
  for (const s of L.sorterList) {
    const p = L.pos.get(s.bid), y = L.segments[s.segId].y;
    const machine = xy(s.cx, L.rowCy[p.row]), tap = xy(s.col, y);
    if (rematch) {
      // 允许重选落点，但同台同侧的槽至少要够到原取放段的原半边。
      const seg = L.segments[s.segId];
      const left = seg.split != null && s.col < seg.split;
      const half = seg.id * 2 + (left ? 1 : 0);
      const slots = Object.keys(p.g.slots[s.side]).map(Number);
      (taps[half] ??= []).push({ col: s.col, machine, lo: s.cx + Math.min(...slots), hi: s.cx + Math.max(...slots) });
      continue;
    }
    cell[tap] = 2;
    if (vertical) {
      // 机器和落点可以分开动，最多挪到同侧连续可用的最远槽位。
      const off = s.col - s.cx, slots = p.g.slots[s.side];
      for (const sign of [1, -1]) {
        let room = 0;
        while (slots[off + sign * (room + 1)] != null) room++;
        if (sign === 1) force(machine, tap, room);
        else force(tap, machine, room);
      }
      // 扫过同一条轨的两根分拣器不能收进同一列。
      const step = s.side === 'bottom' ? 1 : -1;
      for (let k = 0; k < s.length; k++) {
        const i = xy(s.col, y + k * step);
        for (let j = 1; j <= limit; j++) {
          if (i % width >= j && spans[i - j] >= 0) force(tap, spans[i - j], j - 1);
          if (i % width < width - j && spans[i + j] >= 0) force(spans[i + j], tap, j - 1);
        }
        spans[i] = tap;
      }
    } else {
      // 横裁的分拣器可以缩到一格，不能变长。
      const [top, bottom] = s.side === 'bottom' ? [machine, tap] : [tap, machine];
      force(bottom, top);
      force(top, bottom, s.length - 1);
    }
  }

  // 同一半段的 n 个取放点必须保持次序。第 i 根和第 j 根至少相隔 j-i 格。
  // 用最宽的可达范围给出必要条件，提前排除再怎么换槽也不够长的投影。
  if (rematch) taps.forEach((list, half) => {
    const seg = L.segments[Math.floor(half / 2)];
    const a = seg.split == null || half % 2 ? seg.a : seg.split;
    const b = half % 2 ? seg.split - 1 : seg.b;
    const l = xy(a, seg.y), r = xy(b, seg.y);
    const n = list.length;
    force(r, l, b - a - n + 1);
    list.sort((a, b) => a.col - b.col);
    for (let i = 0; i < n; i++) {
      const t = list[i];
      force(t.machine, l, t.hi - a - i);
      force(r, t.machine, b - t.lo - (n - 1 - i));
      for (let j = 0; j < i; j++) force(t.machine, list[j].machine, t.hi - list[j].lo - (i - j));
    }
  });

  const start = size, stop = size + 1;
  // 最后一格是否能伸到图外，交给 extendPorts 判。伸完后比较真实面积。
  const lo = 0, hi = width - 1;
  // 同层扫描线相邻的两个占用物之间，只能收掉空格；同一条平直带还可与下一节合并。
  // 高架也需和会挡住它的地面建筑保持距离。超过试探上限的边无需建立。
  const prev = new Int32Array(size).fill(-1);
  let last = -1;
  for (let a = 0; a < size; a++) {
    if (!cell[a]) continue;
    const i = a < area ? a : keys[a - area] % area, x = i % width;
    force(start, a, Math.max(0, hi - x));
    force(a, stop, Math.max(0, x - lo));
    let b = -1;
    if (a < area) {
      if (last >= i - x && last >= 0) b = last;
      last = i;
    } else {
      const z = Math.floor(keys[a - area] / area) / 2;
      const blocked = (j) => fixed[j] === 1 || (fixed[j] === 2 && (z < OVERPASS_Z || z > OVERPASS_ZMAX));
      if (blocked(i)) tie(a, i);
      for (let j = 1; j <= limit; j++) {
        if (x >= j) {
          if (blocked(i - j)) force(a, i - j, j - 1);
          if (b < 0) b = air.get(keys[a - area] - j) ?? -1;
        }
        if (x + j < width && blocked(i + j)) force(i + j, a, j - 1);
      }
    }
    if (b < 0) continue;
    const gap = i - (b < area ? b : keys[b - area] % area);
    const removable = gap === 1 && cell[b] === 1;
    if (removable) prev[a] = b;
    force(a, b, gap - (removable ? 0 : 1));
  }

  const left = distances(links, size + 2, 0, start, limit);
  const max = left[stop];
  if (!max) return;
  // 从两端各取一组整数解，失败时先少收一格。每个解一次投影，没通过双检的不作下一步起点。
  let right;
  for (let amount = max; amount > 0; amount = amount === max ? amount - 1 : Math.floor(amount / 2)) {
    for (const rev of [false, true]) {
      if (rev && !right) right = distances(links, size + 2, 1, stop, max);
      const delta = rev ? (i) => Math.min(amount, right[i]) : (i) => Math.max(0, amount - left[i]);
      const deleted = new Uint8Array(size);
      for (let a = 0; a < size; a++) {
        const b = prev[a];
        if (b >= 0 && delta(a) > delta(b)) deleted[b] = 1;
      }
      yield {
        amount,
        shift: (x, y, z) => delta(id(x, y, z)),
        drop: (x, y, z) => deleted[id(x, y, z)],
      };
    }
  }
}

function pathsOf(L) {
  const paths = new Array(L.chains.length);
  L.chains.forEach((ch, i) => {
    const { main, extra } = chainTiles(L, ch);
    paths[i] = main;
    paths.push(...extra);
  });
  for (const pl of L.proLines || []) paths.push(pl.cells);
  return paths;
}

// 竖裁时只给原来的分拣器换同侧的槽。机器、段、长度、根数和流向不动。
// 每个通道按原列从左到右解，每根最多三个槽。严守同段所有取放、喷涂和
// 集装的相对次序，避免只看几何碰撞把取料挪到供料上游。
function reassign(L, N) {
  const windows = [];
  const mark = (items, next) => items?.forEach((p, i) => {
    if (p.z) return;
    const seg = L.segments.find((s) => s.y === p.y && s.a <= p.x && s.b >= p.x);
    if (seg) (windows[seg.id] ??= []).push([p.x, next[i].x]);
  });
  mark(L.pilers, N.pilers);
  mark(L.coaters, N.coaters);
  const channels = N.channels.map(() => []);
  for (const s of L.sorterList) {
    const { g, centers } = N.pos.get(s.bid), cx = centers[s.building];
    const seg = N.segments[s.segId], prev = L.segments[s.segId];
    const left = prev.split != null && s.col < prev.split;
    if (seg.split != null && (cx + (g.tap ?? 0) < seg.split) !== left) return false;
    const slots = g.slots[s.side], options = [];
    for (const k of Object.keys(slots)) {
      const col = cx + Number(k);
      if (col < seg.a || col > seg.b || (seg.split != null && (col < seg.split) !== left)) continue;
      if (windows[s.segId]?.some(([a, b]) => (s.col - a) * (col - b) <= 0)) continue;
      const offset = g.slotPos?.[slots[k]]?.[0] ?? k * SIDE_SLOT;
      options.push({ col, offset, change: Math.abs(col - cx - (s.col - s.cx)) });
    }
    if (!options.length) return false;
    options.sort((a, b) => a.change - b.change || a.col - b.col);
    const moved = { ...s, cx };
    N.sorterList.push(moved);
    channels[seg.ch].push({ original: s.col, moved, seg, options, index: 0 });
  }
  for (const list of channels) {
    list.sort((a, b) => a.original - b.original);
    let backtracks = 0;
    for (let i = 0; i < list.length;) {
      const a = list[i], s = a.moved;
      if (a.index === a.options.length) {
        if (!i || ++backtracks > 128) return false;
        a.index = 0;
        i--;
        continue;
      }
      const { col, offset } = a.options[a.index++];
      let ok = true;
      for (let j = i - 1; j >= 0; j--) {
        const b = list[j], t = b.moved;
        if (a.seg === b.seg && col <= t.col) { ok = false; break; }
        if (Math.abs(col - t.col) > 1) continue;
        if (s.side === t.side) {
          if (col === t.col) { ok = false; break; }
        } else {
          const crosses = s.side === 'top' ? a.seg.y >= b.seg.y : b.seg.y >= a.seg.y;
          if (crosses && (col === t.col || faceTooClose(s.cx, offset, t.cx, b.offset))) { ok = false; break; }
        }
      }
      if (!ok) continue;
      a.offset = offset;
      s.col = col;
      i++;
    }
  }
  return true;
}

// 被搜索记录和未裁候选引用的原图不能改。归一到新框左下角，一步做完平移、删直带、换槽及重计。
function project(L, vertical, cut, opt, rematch) {
  const ox = L.origin?.x ?? 0, oy = L.origin?.y ?? 0;
  const X = (x, y, z) => x + ox - (vertical ? cut.shift(x, y, z) : 0);
  const Y = (x, y, z) => y + oy - (vertical ? 0 : cut.shift(x, y, z));
  const point = ([x, y, z]) => z == null ? [X(x, y), Y(x, y)] : [X(x, y, z), Y(x, y, z), z];
  const points = (a) => a.filter(([x, y, z]) => !cut.drop(x, y, z)).map(point);
  const move = (p) => ({ ...p, x: X(p.x, p.y, p.z), y: Y(p.x, p.y, p.z) });
  const N = { ...L, origin: { x: 0, y: 0 }, width: L.width - (vertical ? cut.amount : 0), height: L.height - (vertical ? 0 : cut.amount) };
  if (L.addonNotes) N.addonNotes = L.addonNotes.slice();
  N.area = N.width * N.height;
  N.rowCy = L.rowCy.map((y, r) => Y(L.pos.get(L.rows[r][0]).centers[0], y));
  N.pos = new Map();
  for (const [bid, p] of L.pos) {
    const y = L.rowCy[p.row];
    const q = { ...p, centers: p.centers.map((x) => X(x, y)) };
    for (const k of ['x0', 'tmin']) q[k] += q.centers[0] - p.centers[0];
    for (const k of ['x1', 'tmax']) q[k] += q.centers.at(-1) - p.centers.at(-1);
    N.pos.set(bid, q);
  }
  N.channels = L.channels.map((c, i) => {
    const base = i ? N.rowCy[i - 1] + L.rowAbove[i - 1] + 1 : 0;
    const top = i < N.rowCy.length ? N.rowCy[i] - L.rowBelow[i] : N.height;
    return { ...c, base, h: top - base, tracks: [], n: 0 };
  });
  N.segments = L.segments.map((s) => {
    const t = { ...s, y: Y(s.a, s.y) };
    for (const k of ['a', 'b', 'entryX', 'exitX', 'split', 'gapX']) if (s[k] != null) t[k] = X(s[k], s.y);
    if (rematch && cut.drop(s.b, s.y)) {
      let x = s.b;
      while (x > s.a && cut.drop(x, s.y)) x--;
      for (const k of ['b', 'entryX', 'exitX']) if (s[k] === s.b) t[k] = X(x, s.y);
    }
    const c = N.channels[t.ch];
    c.base = Math.min(c.base, t.y);
    return t;
  });
  for (const s of N.segments) {
    const c = N.channels[s.ch];
    s.track = s.y - c.base;
    c.tracks[s.track] = Math.max(c.tracks[s.track] ?? 0, s.b);
    c.n = c.tracks.length;
    c.h = Math.max(c.h, c.n);
  }
  N.legs = L.legs.map((l) => {
    const t = { ...l };
    const y = l.py ?? L.segments[l.from ?? l.to]?.y;
    for (const k of ['edge', 'xv', 'bus']) if (l[k] != null) t[k] = X(l[k], y);
    if (l.py != null) t.py = Y(l.edge, l.py);
    for (const k of ['cells', 'stub', 'pre', 'post']) if (l[k]?.length) t[k] = points(l[k]);
    // 原地升降占的中间层没有实带，按地面端点平移。
    if (l.shadow?.length) t.shadow = l.shadow.map(([x, y, z]) => [X(x, y), Y(x, y), z]);
    return t;
  });
  N.ports = L.ports.map(move);
  N.sorterLengths = { ...L.sorterLengths };
  N.sorterList = [];
  let shorter = 0;
  if (!rematch) for (const s of L.sorterList) {
    const p = N.pos.get(s.bid), cx = p.centers[s.building];
    const col = X(s.col, L.segments[s.segId].y);
    const length = Math.abs(N.rowCy[p.row] - N.segments[s.segId].y) - (s.side === 'bottom' ? p.g.edgeBelow : p.g.edgeAbove);
    if (length < 1 || length > s.length || p.g.slots[s.side][col - cx] == null) return null;
    shorter += s.length - length;
    N.sorterLengths[s.length]--;
    N.sorterLengths[length]++;
    N.sorterList.push({ ...s, cx, col, length });
  }
  if (L.labGaps) N.labGaps = L.labGaps.map((g) => ({
    ...g, x: X(g.x, g.y0), y0: Y(g.x, g.y0), y1: Y(g.x, g.y1),
    taps: g.taps.map((t) => ({ ...t, cx: N.pos.get(t.bid).centers[t.building], y: Y(g.x, t.y) })),
  }));
  if (L.stations) {
    N.stations = L.stations.map(move);
    const ew = stationEwRatio(zoneEw(L));
    for (let i = 0; i < N.stations.length; i++) for (let j = 0; j < i; j++) {
      const a = N.stations[i], b = N.stations[j];
      if (stationSpan(a.x - b.x, a.y - b.y, ew) < stationGap(L.stationType)) return null;
    }
  }
  if (L.powerHoles) N.powerHoles = L.powerHoles.map((h) => ({ ...h, x: X(h.x, L.rowCy[h.row]) }));
  if (L.streets) N.streets = L.streets.map((x) => X(x, 0));
  if (L.pilers) N.pilers = L.pilers.map(move);
  if (L.coaters) N.coaters = L.coaters.map((c) => ({ ...move(c), ix: X(c.ix, c.iy, (c.z ?? 0) + 1), iy: Y(c.ix, c.iy, (c.z ?? 0) + 1) }));
  if (L.proLines) N.proLines = L.proLines.map((pl) => ({ ...pl, cells: points(pl.cells), edge: pl.edge && point(pl.edge), ...(pl.fan ? { fan: point(pl.fan) } : null) }));
  if (rematch && !reassign(L, N)) return null;
  // 机身前后各一格也不准把半层斜带挤进来。正常的增产剂带在上一整层。
  let forbidden;
  for (const c of N.coaters || []) {
    forbidden ??= new Set();
    const step = Math.sign(c.x - c.ix) + N.width * Math.sign(c.y - c.iy);
    const center = (2 * (c.z ?? 0) + 1) * N.area + c.y * N.width + c.x;
    forbidden.add(center - step);
    forbidden.add(center + step);
  }
  let half, blockedSlope = false;
  // 集装机、分出去的增产剂带（四向分流器）那几格在蓝图里各多几节
  N.belts = (N.pilers?.length ?? 0) + 2 * (N.proLines ?? []).filter((pl) => pl.fan).length;
  N.airBelts = N.longestBelt = 0;
  const count = (path) => {
    N.belts += path.length;
    for (const [x, y, z] of path) if (z > 0) {
      N.airBelts++;
      if (forbidden?.has(2 * z * N.area + y * N.width + x)) blockedSlope = true;
      if (z === 0.5) (half ??= new Uint8Array(N.area))[y * N.width + x] = 1;
    }
  };
  for (const ch of N.chains) {
    const { main, extra } = chainTiles(N, ch);
    for (const path of [main, ...extra]) {
      count(path);
      if (path.length > N.longestBelt) { N.longestBelt = path.length; N.longestBeltItem = ch.itemId; }
    }
  }
  for (const pl of N.proLines || []) count(pl.cells);
  if (blockedSlope) return null;
  // 半层带不能压在分拣器手臂或取放点上（同 reroute.js）。
  if (half) {
    for (const s of N.sorterList) {
      const y = N.segments[s.segId].y;
      for (let k = 0; k < s.length; k++) if (half[(y + (s.side === 'bottom' ? k : -k)) * N.width + s.col]) return null;
    }
    for (const g of N.labGaps || []) for (const t of g.taps) if (half[t.y * N.width + g.x]) return null;
  }
  // 喷涂机在地面压的三格、集装机所在格都不能被分拣器横穿（同 addons.js）。
  if (N.coaters?.length || N.pilers?.length) {
    const blocked = new Uint8Array(N.area);
    for (const c of N.coaters || []) if (!c.z) {
      const step = Math.sign(c.x - c.ix) + N.width * Math.sign(c.y - c.iy);
      for (let k = -1; k <= 1; k++) blocked[c.y * N.width + c.x + k * step] = 1;
    }
    for (const p of N.pilers || []) blocked[p.y * N.width + p.x] = 1;
    for (const s of N.sorterList) {
      const y = N.segments[s.segId].y;
      for (let k = 0; k <= s.length; k++) if (blocked[(y + (s.side === 'bottom' ? k : -k)) * N.width + s.col]) return null;
    }
  }
  if (L.power) {
    const po = { ...opt.powerOptions, maxWidth: N.width, maxHeight: N.height };
    let P = fitPlacement(N, L.power.type, L.power.nodes.map(move), po);
    if (!P) {
      // 搜索用的覆盖下界不考虑部分障碍，放宽后仍有够不着的目标，限框内就不必重排。
      if (powerBands(N, L.power.type, po).unreachable) return null;
      const alt = placePower(N, L.power.type, po);
      if (alt.uncovered || Object.values(alt.extend).some(Boolean)) return null;
      P = fitPlacement(N, L.power.type, alt.nodes, po);
      if (!P) return null;
    }
    N.power = P;
  }
  N.finalCost = L.finalCost + N.area - L.area + N.belts - L.belts - shorter * opt.sorterLenWeight;
  return N;
}

// 留下这一份通过两检的原对象。仅本次交图、同一布局和完全相同的选项可以消费一次。
// 不给布局加字段，避免继续优化或跨区合并时把检查结果复制到改过的图上。
const certified = new WeakMap();
export function carvedDelivery(layout) {
  return certified.get(layout)?.full;
}
// onBlueprint：对得上时，编码之前先把建筑数据交出去（网页拿它先派试跑）
export function takeCarveCheck(graph, layout, { belt, sorter, stationPrefs, zone, noTech, edgePorts, onBlueprint }) {
  const c = certified.get(layout);
  if (!c || c.graph !== graph || c.full !== layout || layout.rotated || stationPrefs != null) return;
  if (c.belt !== belt || c.sorter !== sorter || c.noTech !== noTech || c.edgePorts !== edgePorts ||
      c.zone !== JSON.stringify(zone)) return;
  onBlueprint?.(c.blueprint);
  const str = toStr(c.blueprint);
  if (!holds(str, c.blueprint)) return; // 裁的时候只查了建筑数据，交出去的字符串解开来要和查过的一样
  certified.delete(c.source);
  certified.delete(layout);
  return { str, ...c.checked };
}

// 出入口要用最后伸到框外那份验，可供挑选的仍是伸之前那份。
function safe(L, N, opt, check) {
  const full = opt.full.get(N);
  return full.area < (L.space?.area ?? L.area) && (!check || verify(N, full, opt));
}

export function verifyOriginal(L, opt) {
  const full = opt.station ? L : { ...L };
  if (!opt.station && opt.extendPorts(full).failed) return false;
  return verify(L, full, opt);
}

function verify(N, full, opt) {
  const { width, height } = full;
  if ((opt.maxWidth && width > opt.maxWidth) || (opt.maxHeight && height > opt.maxHeight)) return false;
  if (opt.maxAspect && Math.max(width, height) > opt.maxAspect * Math.min(width, height)) return false;
  const v = validate(opt.graph, full);
  if (!v.ok) return false;
  const { blueprint, issues } = emitBlueprint(opt.graph, full, { belt: opt.belt, sorter: opt.sorter, stationPrefs: opt.stationPrefs, code: false });
  if (issues.length) return false;
  const noTech = !!N.noLift, edgePorts = !opt.station;
  // 跨线的一块挨着线放：只看它占的那几行，不按整条纬度带里最宽的格算供电够不够得着
  const zone = opt.rowSide ? sideZone(opt.rowSide === 'north' ? 1 : 0, height) : opt.zone;
  const check = checkBlueprint(reread(blueprint), { zone, noTech, edgePorts, joined: opt.joined });
  if (!check.ok) return false;
  if (opt.stationPrefs == null) {
    full.space = N.space;
    const entry = { source: N, full, graph: opt.graph, belt: opt.belt, sorter: opt.sorter, noTech, edgePorts,
      zone: JSON.stringify(zone), blueprint, checked: { issues, check, v } };
    certified.set(N, entry);
    certified.set(full, entry);
  }
  return true;
}

function* proposals(L, opt) {
  if (!L.feasible || L.rotated || L.rows.some((r) => !r.length)) return;
  const paths = pathsOf(L);
  // 先试两轴普通缝，卡住了才放松落点、重算分拣器。
  for (const axis of L.width > L.height ? ['y', 'x', 'slots'] : ['x', 'y', 'slots']) {
    const vertical = axis !== 'y', rematch = axis === 'slots';
    if (rematch && !L.sorterList.length) continue;
    for (const cut of seams(L, vertical, opt.zone, paths, rematch)) {
      const N = project(L, vertical, cut, opt, rematch);
      if (!N || opt.lanky(N)) continue;
      const full = opt.station ? N : { ...N };
      if (!opt.station && opt.extendPorts(full).failed) continue;
      N.space = deliveredStats(full, N);
      if (L.delivery) full.delivery = N.delivery = { area: full.width * full.height, belts: full.belts }; // 前期线比省带看交付的量（frame-last.js 的 savesBelts）
      opt.full.set(N, full);
      yield N;
    }
  }
}

// 保留原批冠军作为下限。先过滤再比成本，否则更便宜的裁图会收紧传送带上限，
// 把原本达标的冠军挤出去。两项均以伸口、重走后的实际交付值为准。
export function carveWinner(original, candidates, choose, lanky, target) {
  const ref = original.layout.space;
  const allowed = candidates.filter(({ layout: L }) => L.feasible && !lanky(L)
    && L.space.space >= ref.space && L.space.exBelt >= ref.exBelt);
  if (!allowed.length) return original;
  const pool = [original, ...allowed];
  const met = pool.filter(({ layout: L }) => L.space.space >= target && !lanky(L));
  return choose(met.length ? met : pool);
}

// 每个候选先重走，再从上一张验证过的图提一刀。过了两检才可以从它继续剪。
export function carveCandidates(start, opt) {
  return drain(chain(start, { ...opt, full: new WeakMap() }, true));
}

/**
 * 裁完用 pick 挑一张，每刀都过两检时结果同 pick(carveCandidates(start, opt))。两检几乎都过，所以先一口气剪到底，只查最后一张和挑中的那张。
 * 这两张有一张没过就退回去一刀一查，交出去的一定查过
 */
export function carvePick(start, opt, pick) {
  return drain(carveSteps(start, opt, pick));
}

/** 同 carvePick，每剪一刀停一下（裁一张要上百毫秒，叠着排的几回靠它给正在等的那回让路，见 planInTurn） */
export function* carveSteps(start, opt, pick) {
  opt = { ...opt, full: new WeakMap() };
  const all = yield* chain(start, opt, false);
  if (!all.length) return pick(all);
  const passed = (c) => certified.has(c.layout) || verify(c.layout, opt.full.get(c.layout), opt);
  if (passed(all.at(-1))) {
    const best = pick(all);
    if (!all.includes(best) || passed(best)) return best;
  }
  return pick(yield* chain(start, opt, true));
}

const drain = (steps) => {
  let s;
  do s = steps.next(); while (!s.done);
  return s.value;
};

function* chain(start, opt, check) {
  const out = [];
  let current = start.layout;
  for (;;) {
    let found = null;
    for (const next of proposals(current, opt)) {
      if (!safe(current, next, opt, check)) continue;
      found = next;
      break;
    }
    if (!found) return out;
    current = found;
    out.push({ ...start, layout: current, pre: null });
    yield;
  }
}

// 换同一行相邻的两块，不动组别、台数和物料。route 先筛掉走不通的，
// 只让面积最小的两张接站、供电、重走。步数只跟骨架有关。
function swapNeighbors(graph, source, ro) {
  const { rows, pads, blocks, streets, seq, W, bays, gaps } = source;
  if (!blocks || !rows) return [];
  const out = [];
  let tried = 0;
  for (let r = 0; r < rows.length && tried < 10; r++) {
    const row = rows[r];
    for (let i = 1; i < row.length && tried < 10; i++) {
      const a = row[i - 1], b = row[i];
      if (blocks[a].gid === blocks[b].gid) continue;
      const next = rows.slice();
      next[r] = row.slice();
      next[r][i - 1] = b;
      next[r][i] = a;
      tried++;
      const layout = route(graph, next, ro, pads, blocks, streets);
      if (!layout.feasible) continue;
      const item = { layout, rows: next, blocks, pads, streets };
      if (seq) {
        // 排版内核按蛇形展开单元，一单元可被切成多个 ~t 块。继续优化接新的单元次序。
        const units = new Set();
        next.forEach((line, j) => {
          for (const id of j % 2 ? [...line].reverse() : line) units.add(id.replace(/~t\d+$/, ''));
        });
        if (units.size !== seq.length || !seq.every((id) => units.has(id))) continue;
        Object.assign(item, { seq: [...units], W, bays, gaps });
      }
      out.push(item);
    }
  }
  return out.sort((a, b) => a.layout.area - b.layout.area || a.layout.cost - b.layout.cost).slice(0, 2);
}

// 改一处块前空列，平移该块到行尾的整段。只在原生产区宽度内移。
// 同一组台数、顺序、行数不变，重新走带并挑最便宜的一个交给原后处理。
function slideNeighbor(graph, source, ro, station) {
  const { rows, pads = {}, blocks, streets, seq, W, bays, gaps } = source;
  if (!blocks || !rows?.length) return;
  const widths = rows.map((row) => row.reduce((w, id) => {
    const b = blocks[id], g = graph.byId.get(b.gid);
    return w + (pads[id] ?? 0) + b.n * g.pitch + g.trailing;
  }, 0));
  const width = Math.max(...widths);
  const moves = [];
  rows.forEach((row, r) => {
    for (const id of row) {
      const prior = pads[id] ?? 0;
      for (const dx of [-1, 1, -2, 2, -3, 3]) {
        if (prior + dx < 0 || prior + dx > 3 || widths[r] + dx > width) continue;
        const after = widths.slice();
        after[r] += dx;
        const w = Math.max(...after);
        moves.push({ id, gap: prior + dx, w, spread: w - Math.min(...after) });
      }
    }
  });
  moves.sort((a, b) => a.w - b.w || a.spread - b.spread);
  let best;
  // 有站时收尾重，初排至少省一排的代价才追加。
  const ceiling = source.layout.cost - (station ? Math.min(source.layout.height, source.layout.width) : 0);
  for (const { id, gap } of moves.slice(0, 10)) {
    const shifted = { ...pads, [id]: gap };
    const layout = route(graph, rows, ro, shifted, blocks, streets);
    if (!layout.feasible || layout.cost > ceiling || (best && layout.cost >= best.layout.cost)) continue;
    best = { layout, rows, blocks, pads: shifted, streets, ...(seq ? { seq, W, bays, gaps } : {}) };
  }
  return best;
}

// 只传骨架。换序与平移相互独立，结果始终按同一顺序合并。
export function carveGroup(graph, { source, ro, swaps, slide, station }) {
  const group = swaps ? swapNeighbors(graph, source, ro) : [];
  const item = slide && slideNeighbor(graph, source, ro, station);
  if (item) group.push(item);
  return group;
}
