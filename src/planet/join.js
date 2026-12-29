// 把几块地方各自排好的图拼成一张蓝图，贴一次全铺上（docs/globe.md「拼成一张」）。
//
// 区怎么写：一条纬度带一个区，从南到北，赤道那区在正中当主区，南北一样多——空着的带也写上（游戏自己导出整颗星也写空的区）。
//   区数是单数、主区在正中，游戏就不会自己转 180°；主区写满 161 行、一圈 1000 格，它的北边正好是 28.8° 线，光标离得远也会自动吸过去。
//   每个区都写满：宽是一圈的格数，高是那条带的行数，西边全在同一条经线上，所以相邻两区的格子不用另外对。只有赤道有东西也带上两边的空区，
//   不然是单区的图，游戏不吸，161 行高的要玩家自己对准那一行。
// 南半球：图当北半球排的，整张转 180°：纬度取反、东西倒过来、朝向加 180°，接谁、接几号口不变。东西倒过来以后往东挪「几条带都是整格」的角度，
//   所以每个区还是落在整格上，同一条经线也对得上，一点误差没有。
// 坐标：row 从赤道数第几行（南半球为负），col 从 0 号经线往东数第几格（那条带自己的格）。
import { GAME_VERSION } from '../gamedata.js';
import { BEACON_ID, beaconAt } from '../codec/beacon.js';
import { POWER } from '../rules/power.js';
import { fromStr, toStr } from '../vendor/codec/parser.js';
import { BANDS, PLOT_LINES, ROW_RAD, bandIndex, rowsOf } from '../emit/lat-bands.js';
import { COVER, Field, STRICT_FAR, TAG, checkPlanet, isBelt, isSorter, netsOf, pointAt } from './check.js';
import { sheetOf } from './place.js';
import { spreadWarpers } from './warpers.js';

const TURN = 2 * Math.PI;
const BASE_R = 200.2;
const mod = (x, n) => ((x % n) + n) % n;
const near = (x) => Math.round(x * 1e4) / 1e4; // 坐标留 4 位小数，同解码
/** 往外摆的先后：赤道不动，先摆挨着它的 */
const ORDER = ['nequator', 'sequator', 'north', 'south', 'npole', 'spole'];

// ---------- 摆 ----------
/**
 * 一圈一圈地摆：同一张图的同一排是一圈，整圈一起转。from 是这一圈从第几步摆起，图不跨过 0 号经线（预览里不会断成两截）。
 * 装不满一圈的照装满时的间隔 gap 挨着摆，空地连成一片；挨着就撞的（两座站不到 29 米）再匀着摆开（turnRings 的 loosen）
 */
function ringsOf(sheets) {
  const rings = [];
  for (const s of [...sheets].sort((a, b) => ORDER.indexOf(a.key) - ORDER.indexOf(b.key) || a.areas[0].band - b.areas[0].band))
    for (let k = 0; k * s.around < s.times; k++) {
      const n = Math.min(s.around, s.times - k * s.around);
      const west = Math.min(...s.areas.map((a) => a.col / a.cells)), east = Math.max(...s.areas.map((a) => (a.col + a.w - 1) / a.cells));
      const from = Math.ceil((s.south ? east : -west) * s.step - 1e-9), span = Math.ceil((east - west) * s.step + 1e-9);
      const lo = Math.min(...s.areas.map((a) => a.row)) + s.rows[k], hi = Math.max(...s.areas.map((a) => a.row + a.h - 1)) + s.rows[k];
      rings.push({ s, row: s.rows[k], n, from, span, gap: Math.floor(s.step / s.around), shift: 0, up: 0, lo: s.south ? -hi : lo, hi: s.south ? -lo : hi });
    }
  let id = 0;
  for (const r of rings) {
    r.first = id;
    id += r.n;
  }
  return rings;
}
/** 第 j 张里第 a 区的 (x, y) 在整颗星的哪行哪格（格数没折回一圈以内） */
function landing(ring, j, shift, a, x, y) {
  const { s } = ring, turn = ((ring.from + shift + j * ring.gap) * a.cells) / s.step, row = a.row + ring.row + ring.up + y, col = a.col + x;
  return s.south ? { row: -row, col: turn - col } : { row, col: turn + col };
}
/** 摆进碰撞用的 Field，返回编号。B 是它那张图的全部建筑 */
function putIn(F, b, ref, tag, a, at, at2, yaw, B) {
  const lat = at.row * ROW_RAD, lng = (at.col / a.cells) * TURN, z = b.localOffset[0].z;
  const ends = isSorter(b.itemId) ? [pointAt(lat, lng, z), pointAt(at2.row * ROW_RAD, (at2.col / a.cells) * TURN, b.localOffset[1].z), isBelt(B[b.inputObjIdx]?.itemId), isBelt(B[b.outputObjIdx]?.itemId)] : null;
  return F.put(b.itemId, ref, tag, lat, lng, z, yaw, ends);
}
const yawAt = (s, yaw) => (s.south ? mod(yaw + 180, 360) : yaw);
const isStation = (b) => b.itemId === 2104 || b.itemId === 2103;

const CLOSE = 10; // 两圈隔这么多行以内才可能碰着（最大的建造盒两座半径加起来 12 米多）
const STATION_CLOSE = 24; // 物流站中心隔 29 米
const GAPS = 12; // 匀开摆不下的，最多换这么多种间隔
/**
 * 给每一圈挑转多少：赤道不动，往两极一圈圈摆，和已经摆好的撞了就整圈转几步再试，挑头一个不撞的（先试不跨 0 号经线的位置）。
 * 转一整圈都撞的，能上下挪的（sheetOf 的 up、down）再挪一两行试，再换几种间隔试；还不行就退回去挪前一圈——南北挨着的两条带各放一排弹射器，中间要隔 10.6 米，
 * 各自居中只有 10.1 米，得一个往南一个往北。换间隔是给物流站的：北边 5 张、南边 6 张，各自匀开时怎么转都有两座站隔不到 29 米（12/28）。都不行就原样放着，如实报错
 */
function turnRings(rings, notes) {
  const F = new Field();
  const range = (r) => ({ lo: r.lo + (r.s.south ? -r.up : r.up), hi: r.hi + (r.s.south ? -r.up : r.up) });
  const rowIn = (ring, b) => landing(ring, 0, 0, ring.s.areas[b.areaIndex], 0, b.localOffset[0].y).row;
  const put = (G, ring, j, shift, b, tag) => {
    const a = ring.s.areas[b.areaIndex], [p, q] = b.localOffset;
    return putIn(G, b, -1, tag, a, landing(ring, j, shift, a, p.x, p.y), landing(ring, j, shift, a, q.x, q.y), yawAt(ring.s, b.yaw[0]), ring.s.bp.buildings);
  };
  /** 挪了行，格子宽窄跟着变：阵列自己的弹射器、电线杆之间还够不够远。带子、分拣器不受影响 */
  const seen = new Map();
  const alone = (ring) => {
    const key = `${sheetsOf.get(ring.s)} ${ring.row + ring.up}`;
    if (!seen.has(key)) {
      const G = new Field();
      for (const b of ring.s.bp.buildings) if (!isBelt(b.itemId) && !isSorter(b.itemId)) put(G, ring, 0, 0, b, b.index);
      seen.set(key, G.id.every((_, i) => G.hits(i, { from: 0 }).next().done));
    }
    return seen.get(key);
  };
  const sheetsOf = new Map([...new Set(rings.map((r) => r.s))].map((s, i) => [s, i]));
  /**
   * 对齐用的信标固定在一处（MARK）：转 shift 步以后它那格空不空、先后贴会不会变红、有没有电。离赤道远的一圈碰不着，回 null。
   * 回 (shift) => 0 不行 / 1 行，没电 / 2 行，有电
   */
  const besideMark = (ring) => {
    const items = [];
    for (const b of ring.s.bp.buildings) {
      if (Math.abs(rowIn(ring, b)) * ROW_M > MARK_SEES) continue;
      const a = ring.s.areas[b.areaIndex];
      for (let j = 0; j < ring.n; j++) items.push({ b, j, at: landing(ring, j, 0, a, b.localOffset[0].x, 0).col / a.cells, lit: COVER.has(b.itemId) });
    }
    if (!items.length) return null;
    const G = new Field(), mark = putMark(G, MARK), wide = MARK_SEES / (TURN * BASE_R), short = STRICT_FAR / (TURN * BASE_R);
    const off = (x) => Math.abs(mod(x + 0.5, 1) - 0.5);
    return (shift) => {
      let lit = false, ok = true;
      for (const { b, j, at, lit: gives } of items) {
        const d = off(at + shift / ring.s.step);
        if (d > (gives ? wide : short)) continue;
        const i = put(G, ring, j, shift, b, 0);
        if (gives && dist(G.foot[i], G.foot[mark]) <= COVER.get(b.itemId)) lit = true;
        ok = !G.strict(mark, i);
        if (!ok) break;
      }
      ok &&= G.hits(mark, { pad: 0.05 }).next().done;
      while (G.id.length > 1) G.pop();
      return ok ? (lit ? 2 : 1) : 0;
    };
  };
  /** 这一圈（行已经定了）转几步不撞，没有回 null */
  const turn = (ring, done, strict = true) => {
    const mark = besideMark(ring);
    if (!mark) return turnTo(ring, done, strict);
    // 先要信标有电的，再要它不挡着的；都没有就不管它（信标自己另找地方，markSpot）
    const got = new Map(), way = (k) => got.get(k) ?? got.set(k, mark(k)).get(k);
    return turnTo(ring, done, strict, (k) => way(k) === 2) ?? turnTo(ring, done, strict, (k) => way(k) > 0) ?? turnTo(ring, done, strict);
  };
  const turnTo = (ring, done, strict, fits = () => true) => {
    const { s } = ring, me = range(ring), by = done.map(range).filter((d) => d.lo - STATION_CLOSE <= me.hi && me.lo <= d.hi + STATION_CLOSE);
    if (strict && s.up + s.down && !alone(ring)) return null;
    const edge = [];
    for (const b of s.bp.buildings) {
      const row = rowIn(ring, b), far = isStation(b) ? STATION_CLOSE : CLOSE;
      if (by.some((d) => row >= d.lo - far && row <= d.hi + far)) for (let j = 0; j < ring.n; j++) edge.push([j, b]);
    }
    const stations = [], tries = [];
    F.id.forEach((id, i) => isStation({ itemId: id }) && stations.push(i));
    for (let k = 0; k < s.step; k++) tries.push(k);
    const spare = s.step - (ring.n - 1) * ring.gap - ring.span; // 转这么多以内不跨 0 号经线
    tries.sort((a, b) => (a > spare) - (b > spare) || a - b);
    return tries.find((shift) => fits(shift) && edge.every(([j, b]) => {
      const i = put(F, ring, j, shift, b, ring.first + j), hit = !F.hits(i).next().done || (isStation(b) && stations.some((t) => F.meets(i, t)));
      F.pop();
      return !hit;
    })) ?? null;
  };
  /** 摆好了：靠边的放进 F 给后面的比，里头的碰不着。返回放了几座 */
  const settle = (ring) => {
    const { lo, hi } = range(ring), before = F.id.length;
    for (const b of ring.s.bp.buildings) {
      const row = rowIn(ring, b);
      if (row - lo <= STATION_CLOSE || hi - row <= STATION_CLOSE) for (let j = 0; j < ring.n; j++) put(F, ring, j, ring.shift, b, ring.first + j);
    }
    return F.id.length - before;
  };
  /** 自己的两张隔这么多步撞不撞 */
  const roomy = (ring, d) => {
    const G = new Field(), B = ring.s.bp.buildings, at = [];
    for (const j of [0, 1]) for (const b of B) {
      const i = put(G, ring, 0, j * d, b, j);
      if (isStation(b)) at.push(i);
    }
    return B.every((_, i) => G.hits(i).next().done) && !at.some((i) => at.some((k) => k > i && G.tag[i] !== G.tag[k] && G.meets(i, k)));
  };
  /** 一圈摆法挨个给：先是说好的行、匀开的间隔，再上下挪，再换间隔（头尾那个空跟着变） */
  function* waysFor(ring) {
    const { s, n, gap } = ring, rows = [0];
    for (let k = 1; k <= Math.max(s.up, s.down); k++) rows.push(...(k <= s.up ? [k] : []), ...(k <= s.down ? [-k] : []));
    for (const up of rows) yield { up, gap };
    if (n < 3) return;
    const most = Math.floor((s.step - ring.span) / (n - 1)), least = Math.min(ring.span, gap), each = Math.max(1, Math.floor((most - least) / GAPS));
    for (let g = most; g >= least; g -= each) if (g !== gap && roomy(ring, g) && roomy(ring, s.step - (n - 1) * g)) yield { up: 0, gap: g };
  }
  const solve = (list, k, done, left) => {
    if (k === list.length) return true;
    const ring = list[k], { gap } = ring;
    for (const way of waysFor(ring)) {
      if (left.n-- <= 0) break;
      Object.assign(ring, way);
      ring.shift = turn(ring, done);
      if (ring.shift == null) continue;
      const n = settle(ring);
      if (solve(list, k + 1, [...done, ring], left)) return true;
      for (let i = 0; i < n; i++) F.pop();
    }
    Object.assign(ring, { up: 0, shift: 0, gap });
    return false;
  };
  /** 装不满一圈、挨着摆又撞的，匀着摆开 */
  const loosen = (ring) => {
    if (ring.n < 2 || ring.n === ring.s.around) return;
    const G = new Field(), B = ring.s.bp.buildings, at = [];
    for (const j of [0, 1]) for (const b of B) {
      const i = put(G, ring, j, 0, b, j);
      if (isStation(b)) at.push(i);
    }
    if (B.some((_, i) => !G.hits(i).next().done) || at.some((i) => at.some((k) => k > i && G.tag[i] !== G.tag[k] && G.meets(i, k)))) ring.gap = Math.floor(ring.s.step / ring.n);
  };
  rings.forEach(loosen);
  const inner = (r) => r.s.areas[0].band === 0, middle = rings.filter(inner);
  for (const list of [middle, rings.filter((r) => !inner(r) && !r.s.south), rings.filter((r) => !inner(r) && r.s.south)]) {
    const done = list === middle ? [] : [...middle];
    if (solve(list, 0, done, { n: 40 })) continue;
    for (const ring of list) { // 有一圈怎么都放不下：别的照样各找各的
      const { gap } = ring;
      let ok = false;
      for (const way of waysFor(ring)) {
        Object.assign(ring, way);
        ring.shift = turn(ring, done);
        ok = ring.shift != null;
        if (ok) break;
      }
      if (!ok) {
        Object.assign(ring, { up: 0, gap });
        ring.shift = turn(ring, done, false);
        if (ring.shift == null) notes.push(`${ring.s.name}绕着星球转了 ${ring.s.step} 个位置，都和旁边的撞`);
        ring.shift ??= 0;
      }
      settle(ring);
      done.push(ring);
    }
  }
}

// ---------- 接电 ----------
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** 离球面上一点 to 最近的空地（整格）：ok(点) 说这里连不连得上。返回 { row, cells, col } 或 null；放下去就留在 F 里 */
function findSpot(F, id, to, radius, ok, top, tag) {
  const lat = Math.asin(to[2] / BASE_R), lng = Math.atan2(to[1], to[0]), n = Math.ceil(radius / 1.25), list = [];
  for (let row = Math.max(-top, Math.round(lat / ROW_RAD) - n); row <= Math.min(top, Math.round(lat / ROW_RAD) + n); row++) {
    const { cells } = BANDS[bandIndex(row)], wide = (TURN * BASE_R * Math.cos(row * ROW_RAD)) / cells;
    const m = Math.min(Math.floor((cells - 1) / 2), Math.ceil(radius / Math.max(wide, 0.05))), mid = Math.round((lng / TURN) * cells);
    for (let col = mid - m; col <= mid + m; col++) {
      const p = pointAt(row * ROW_RAD, (col / cells) * TURN), d = dist(p, to);
      if (d <= radius && ok(p)) list.push({ d, row, cells, col: mod(col, cells) });
    }
  }
  list.sort((a, b) => a.d - b.d);
  for (const q of list) {
    const i = F.put(id, -1, tag, q.row * ROW_RAD, (q.col / q.cells) * TURN);
    if (F.hits(i, { pad: 0.05 }).next().done) return { ...q, i };
    F.pop();
  }
  return null;
}
/** 从 a 沿球面往 b 走 d 米到哪 */
function toward(a, b, d) {
  const k = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / BASE_R ** 2, t = b.map((v, i) => v - a[i] * k), l = Math.hypot(...t) || 1, w = d / BASE_R;
  return a.map((v, i) => v * Math.cos(w) + (t[i] / l) * BASE_R * Math.sin(w));
}
const PAIRS = 80, APART = 15;
/** mine 这张网和别的网挨得最近的一对；那里没有空地的，再给别处挨得近的，每处隔开 APART 米：两排蓄电器挨着铺满一圈，只有每圈收尾那里空着几格 */
function* nearest(nets, key, mine) {
  const near = mine.map((a) => ({ a, d: Infinity }));
  for (const [k, list] of nets) if (k !== key) for (const b of list) for (const p of near) {
    const d = dist(p.a.foot, b.foot);
    if (d < p.d) Object.assign(p, { d, b });
  }
  const tried = [];
  near.sort((x, y) => x.d - y.d);
  for (const p of near) {
    if (tried.length === PAIRS) return;
    if (tried.some((q) => dist(q, p.a.foot) < APART)) continue;
    tried.push(p.a.foot);
    yield p;
  }
}
/**
 * 几张电网之间补电线杆连成一张：每次拿最小的一张，找离它最近的别的网，两头都够得着的空地上放一座；隔得远就先往那边走一座。
 * 先试卫星配电站（连接 53 m），放不下试电力感应塔（占地小；挨着配电站时照样按 53 m 连）。top：最北、最南放到第几行；only：只连这几座（别的照样让开）
 */
function connect(F, top, notes, only = undefined) {
  const { nodes } = netsOf(F, only), added = [], stuck = new Set();
  const nets = new Map();
  for (const n of nodes) (nets.get(n.net) ?? nets.set(n.net, []).get(n.net)).push(n);
  while (nets.size > 1 && added.length < 400) {
    const [key, mine] = [...nets].filter(([k]) => !stuck.has(k)).sort((a, b) => a[1].length - b[1].length)[0] ?? [];
    if (!mine) break;
    const tag = -1 - F.id.length;
    let got = null, far = null;
    for (const { a, b, d } of nearest(nets, key, mine)) {
      far ??= d;
      for (const s of [POWER.substation, POWER.tesla]) {
        const la = Math.max(s.link, a.link), lb = Math.max(s.link, b.link);
        if (d < la + lb) got = findSpot(F, s.itemId, toward(a.foot, b.foot, (d * la) / (la + lb)), Math.min(la, lb), (p) => dist(p, a.foot) <= la && dist(p, b.foot) <= lb, top, tag);
        got ??= findSpot(F, s.itemId, toward(a.foot, b.foot, Math.min(la - 2, d)), la, (p) => dist(p, a.foot) <= la && dist(p, b.foot) < d - 5, top, tag);
        if (got) {
          got.spec = s;
          break;
        }
      }
      if (got) break;
    }
    if (!got) {
      stuck.add(key);
      notes.push(`电网没连上：离得最近的两座电线杆隔 ${far.toFixed(0)} 米，中间没有空地再放一座`);
      continue;
    }
    const node = { i: got.i, link: got.spec.link, foot: F.foot[got.i] }, joined = [node];
    for (const [k, list] of nets) if (list.some((n) => dist(n.foot, node.foot) <= Math.max(n.link, node.link))) {
      joined.push(...list);
      nets.delete(k);
      stuck.delete(k);
    }
    nets.set(`+${added.length}`, joined);
    added.push(got);
  }
  return { added, nets: nets.size };
}

// ---------- 对齐用的信标 ----------
/**
 * 分几次贴的时候照着对齐的全息信标：每一张都带，都在这一处（赤道正中、0 号经线，光标就吸到这条线），游戏当成同一座。不能换地方：
 * 先贴的和后来加一块重新拼的，靠它对上；换了地方，旧的那座还会让旁边的弹射器变红（12/28）。各圈转几步时让开它（turnRings）
 */
const MARK = { row: 0, col: 0, cells: BANDS[0].cells };
const ROW_M = ROW_RAD * BASE_R, MARK_SEES = 27; // 离它这么多米以内的配电站才可能给它电
const putMark = (F, { row, col, cells }) => F.put(BEACON_ID, -1, -1 - F.id.length, row * ROW_RAD, (col / cells) * TURN);
/** 让不开的才换：往两边找最近的空格，最多偏这么多格（光标离 0 号经线 24 格以内都吸到同一处，留 14 格给手抖） */
const MARK_OFF = 10;
/** 信标放哪：放进 F，后面补的电线杆会让开。返回 { row, col }，哪都放不下是 null */
function markSpot(F) {
  for (let k = 0; k <= 2 * PLOT_LINES.at(-1); k++) {
    const row = MARK.row + (k % 2 ? (k + 1) / 2 : -k / 2 || 0), { cells } = BANDS[bandIndex(row)];
    for (let n = 0; n <= 2 * Math.floor((MARK_OFF * cells) / 1000); n++) {
      const spot = { row, col: mod(MARK.col + (n % 2 ? (n + 1) / 2 : -n / 2), cells), cells }, i = putMark(F, spot);
      if (F.hits(i, { pad: 0.05 }).next().done && ![...F.around(i, STRICT_FAR)].some((j) => j !== i && F.strict(i, j))) return spot;
      F.pop();
    }
  }
  return null;
}

// ---------- 拼 ----------
/** 南北对称地写到第 most 条带：赤道居中当主区 */
function areasOf(most) {
  const list = [];
  for (let i = -most; i <= most; i++) {
    const b = BANDS[Math.abs(i)], start = i < 0 ? -b.hi : b.lo, inner = BANDS[Math.abs(i) - 1];
    const parent = i < 0 ? (i === -1 ? BANDS[0].lo : -inner.hi) : i > 0 ? inner.lo : start;
    list.push({
      index: i + most, parentIndex: i < 0 ? i + most + 1 : i > 0 ? i + most - 1 : i + most, tropicAnchor: 0, areaSegments: b.cells / 5,
      anchorLocalOffset: { x: 0, y: start - parent }, size: { x: b.cells, y: rowsOf(Math.abs(i)) },
    });
  }
  return list;
}
const startRow = (row) => (row < BANDS[0].lo ? -BANDS[bandIndex(row)].hi : BANDS[bandIndex(row)].lo);

/**
 * 几块的图拼成一张。pieces：[{ key 哪一块, str 蓝图码, place { bands, rows, around }, times, band 旧图在第几条带 }]（docs/globe.md 的约定）。
 * title、desc、icons 写进蓝图头。返回 { str, bp, buildings 几座, areas 几个区, nets 连完几张电网, added 补了几座, errors, check, spots 每圈转了几步（step 步一整圈）、往极点挪了几行，
 *   mark 对齐用的信标（每一张都带；bp 里没有，str 里最后一座就是它），写的字是传进来的 mark { name, comment }；plots 哪几块、warpers 几座站当翘曲器的中转、几座跟它要，solo(哪一块) 只要这一块：{ list 是整张里的哪几座, more 另补的电线杆, icons }、apart() 哪几块不能分两次贴 }；
 * 图本身对不上说好的摆法（行数出了带、一圈放不下）直接报错
 */
export function joinPlanet(pieces, { title = '全球', desc = null, icons = null, power = true, mark: words = { name: '对着这里贴' } } = {}) {
  const list = pieces.filter((p) => p?.str && p.times !== 0);
  if (!list.length) throw new Error('还没有排好的图');
  const opened = new Map(), used = new Map(), errors = [];
  const open = (str) => opened.get(str) ?? opened.set(str, fromStr(str.trim())).get(str);
  const sheets = list.map((p) => ({ ...sheetOf(p, open(p.str), used), keepWarpers: p.keepWarpers && new Set(p.keepWarpers) }));
  opened.clear();
  const rings = ringsOf(sheets);
  turnRings(rings, errors);

  const most = BANDS.length - 1; // 23 个区写全：用户贴过的整颗星、分开的几份都是这样；两座站在星球对面时，电线杆要能从极点上接过去
  const buildings = [], tags = [], owner = [], keep = new Set(), F = new Field(), copies = new Map(), names = [];
  for (const ring of rings) for (let j = 0; j < ring.n; j++) {
    const { s } = ring, base = buildings.length, tag = ring.first + j;
    copies.set(s.name, (copies.get(s.name) ?? 0) + 1);
    names[tag] = [s.name, copies.get(s.name)];
    let station = 0; // keepWarpers 按这一份里的物流站顺序数，拼好以后按建筑编号认
    for (const b of s.bp.buildings) {
      if (s.keepWarpers && isStation(b) && s.keepWarpers.has(station++)) keep.add(buildings.length);
      const a = s.areas[b.areaIndex], [p, q] = b.localOffset, at = landing(ring, j, ring.shift, a, p.x, p.y), start = startRow(s.south ? -BANDS[a.band].lo : BANDS[a.band].lo);
      const back = Math.floor(near(at.col) / a.cells) * a.cells, xy = (c, z) => ({ x: near(c.col - back), y: near(c.row - start), z });
      const at2 = isSorter(b.itemId) ? landing(ring, j, ring.shift, a, q.x, q.y) : at;
      // 参数（站的货格、信标的说明……）两份共用一个对象，没人改它
      buildings.push({
        ...b, index: b.index + base, areaIndex: most + (s.south ? -a.band : a.band),
        outputObjIdx: b.outputObjIdx < 0 ? -1 : b.outputObjIdx + base, inputObjIdx: b.inputObjIdx < 0 ? -1 : b.inputObjIdx + base,
        localOffset: [xy(at, p.z), xy(at2, isSorter(b.itemId) ? q.z : p.z)], yaw: s.south ? b.yaw.map((v) => mod(v + 180, 360)) : b.yaw,
      });
      // 绕满一圈的图首尾会碰头：东西两半当成两份，碰头那里就会查到
      const t = tag * TAG + a.band * 2 + (a.w > a.cells - 30 && p.x * 2 >= a.w ? 1 : 0);
      tags.push(t);
      owner.push(s.key);
      putIn(F, b, buildings.length - 1, t, a, at, at2, yawAt(s, b.yaw[0]), s.bp.buildings);
    }
  }

  const warpers = spreadWarpers(buildings, owner, F.lng, F.lat, keep);

  const poleAt = ({ row, col, spec }, index) => {
    const offset = { x: col, y: row - startRow(row), z: 0 }, band = bandIndex(row);
    return {
      index, areaIndex: most + (row < 0 ? -band : band), itemId: spec.itemId, modelIndex: spec.model, localOffset: [offset, { ...offset }], yaw: [0, 0],
      tilt: 0, pitch: 0, tilt2: 0, pitch2: 0, outputObjIdx: -1, inputObjIdx: -1, outputToSlot: 0, inputFromSlot: 0, outputFromSlot: 0, inputToSlot: 0, outputOffset: 0, inputOffset: 0,
      recipeId: 0, filterId: 0, parameters: null,
    };
  };
  const spot = markSpot(F); // 比补电线杆早：它们让开这一格
  const { added, nets } = power ? connect(F, BANDS[most].hi, errors) : { added: [], nets: netsOf(F).nets };
  for (const pole of added) {
    buildings.push(poleAt(pole, buildings.length));
    tags.push(-TAG * buildings.length);
  }

  const band = spot && bandIndex(spot.row);
  // 投影压低：镜头斜着看时，高的投影会把人引到底座后面去
  const mark = spot && beaconAt({ x: spot.col, y: spot.row - startRow(spot.row), height: 6, radius: 3 }, { ...words, icon: BEACON_ID }, { areaIndex: most + (spot.row < 0 ? -band : band) });

  const areas = areasOf(most);
  const firstIcons = [...new Set(sheets.flatMap((s) => s.bp.header.icons.filter((i) => i > 0).slice(0, 1)))];
  const what = `${sheets.reduce((n, s) => n + s.times, 0)} 张图拼成一张，${buildings.length + (mark ? 1 : 0)} 座建筑。光标放在赤道附近，会自己吸到分割线上。dspbp.com 生成`;
  const bp = {
    // 版本统一写 1：版本 2 在末尾还要跟地基的数据，我们不写；每座建筑的写法两种都一样
    header: { layout: 10, icons: [...(icons ?? firstIcons).slice(0, 5), 0, 0, 0, 0, 0].slice(0, 5), time: new Date(), gameVersion: GAME_VERSION, shortDesc: title, desc: desc ?? what },
    version: 1, cursorOffset: { x: 500, y: 80 }, cursorTargetArea: most, dragBoxSize: { x: 1000, y: areas.reduce((n, a) => n + a.size.y, 0) }, primaryAreaIdx: most, areas, buildings,
  };
  const forKey = new Map(); // solo 补的电线杆在 F 里第几个 → 给哪块补的
  /** 单贴这一块：位置和整张里一模一样，自己连成一张电网（整张里可能是靠旁边那块接过来的）；补的那几座让开整张里的所有东西 */
  const solo = (key) => {
    const list = owner.flatMap((k, i) => (k === key ? [i] : [])), more = power ? connect(F, BANDS[most].hi, [], (i) => owner[i] === key).added : [];
    for (const p of more) forKey.set(p.i, key);
    return { list, more: more.map((p, k) => poleAt(p, buildings.length + k)), icons: sheets.filter((s) => s.key === key).flatMap((s) => s.bp.header.icons.filter((i) => i > 0).slice(0, 1)) };
  };
  /**
   * 哪几块不能分两次贴（solo 都问过以后再问）：先贴的已经在地上，游戏管得更严（Field.strict），弹射器旁边那块的高建筑会红。
   * 只看两块交界的地方。回 { [哪一块]: [和它挨得太近的几块] }
   */
  const apart = () => {
    const out = {}, who = (i) => owner[i] ?? forKey.get(i), ends = new Map(), row = (i) => F.lat[i] / ROW_RAD, near = STRICT_FAR / 1.25;
    owner.forEach((key, i) => {
      const e = ends.get(key) ?? ends.set(key, [Infinity, -Infinity]).get(key), r = row(i);
      if (r < e[0]) e[0] = r;
      if (r > e[1]) e[1] = r;
    });
    F.id.forEach((id, i) => {
      const key = who(i), r = row(i);
      if (!key || ![...ends].some(([k, [lo, hi]]) => k !== key && r >= lo - near && r <= hi + near)) return;
      for (const j of F.around(i, id === 2311 ? STRICT_FAR : F.look(i, false))) {
        const other = who(j);
        if (!other || other === key || out[key]?.includes(other) || !F.strict(i, j)) continue;
        (out[key] ??= []).push(other);
        (out[other] ??= []).push(key);
      }
    });
    return out;
  };
  const label = (i) => {
    const n = names[Math.floor(tags[i] / TAG)];
    return n ? (copies.get(n[0]) > 1 ? `${n[0]}第 ${n[1]} 张` : n[0]) : '补的电线杆';
  };
  const check = checkPlanet(bp, { tags, label });
  errors.push(...check.errors);
  if (power && check.nets !== nets && !check.errors.length) errors.push(`电网数对不上：拼的时候 ${nets} 张，照贴下去的位置数是 ${check.nets} 张`);
  const all = mark ? { ...bp, buildings: [...buildings, { ...mark, index: buildings.length }] } : bp;
  return { str: toStr(all), bp, tags, buildings: all.buildings.length, areas: areas.length, nets: check.nets, added: added.length, errors, check, warpers, mark, plots: [...new Set(sheets.map((s) => s.key))], solo, apart, spots: rings.map((r) => ({ name: r.s.name, shift: r.shift, step: r.s.step, up: r.up })) };
}
export { areasOf };
