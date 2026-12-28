// 射线接收站绕着极点一圈圈排：一张图跨好几条纬度带，从 64.8° 一直排到极点。全球（docs/globe.md）的两极用，消耗页平常的接收站阵列（receiver.js）不走这里。
//
// 样子：接收站和它两边的带子照 receiver.js 那张原图（带子、分流器、插口的尺寸都一样），只是排成圈：
//   每 8 行一圈接收站，两圈之间走一条绕圈的带子，透镜带和光子带交替；每台接收站一边是透镜带、一边是光子带。
//   所有带子在一条经线上断开（接缝），接缝两边各一条南北向的竖带：西边那份的东头走透镜，往北每到一条透镜带骑一台分流器往西分；
//   东边走光子，每条光子带往西流、并进去，往南进站。两条竖带从接收站的盘面底下过，不占位。
//   物流站在第二圈的西头：西面中间的口出透镜，拐下去接最南那条透镜带；光子分两路进站，西面靠北的口收北边那几圈，南口收最南那条光子带（两圈）。
//   光子不能叠，一个口一条带，所以一张最多 2 × 带速 ÷ 每台每分钟几个；放得下的比这多就一圈切成 k 份一样的，一份一座站。
// 坐标：接收站对齐透镜带的整数列（分流器骑在整格上），往光子带那边最后一节斜过去接最近的一列，最多错半格（同带子过分割线，game-rules 第 52 条）。
import { toStr } from '../vendor/codec/parser.js';
import { CELL_M, GAME_VERSION } from '../gamedata.js';
import { HALVES as BANDS } from '../emit/lat-bands.js';
import { STATION_PORTS } from '../rules/station.js';
import { BELTS, COATER, HEAD, NEAR_SPLIT, PRO, SLOT, SPLITTER, SPLITTER_MODEL, SPRAY, SPRAYS, STATION_ID, SUB, TESLA, network, optionsOf, records } from './common.js';
import { LENS_PER_MIN, LENS_STUB, PHOTON_STUB, perReceiver } from './receiver.js';
import { PAD_M, bandAt, cellsAt, far, leastLon, outside, pointAt, reachOf, solidAt, solidGap } from './ring-geo.js';
import { Field, mouth, placePower, splitsOf } from './ring.js';

const TAU = 2 * Math.PI;
const RECEIVER = 2208, RECEIVER_MODEL = 73, PHOTON = 1208, LENS = 1209;
const UNIT = [{ dy: 0, yaw: 0 }], KIND = { id: RECEIVER, up: { members: UNIT }, down: { members: UNIT } };
const BELT_M = 0.26; // 带子那颗球 0.23 m，多留 3 厘米
const ROW = 8; // 两圈隔几行（原图）
const FIRST = 182; // 最南那条透镜带在第几行：分流器南北伸 0.95 格，不能伸过 64.8° 那条分界
const STATION_ROW = FIRST + 12; // 站在第二圈那一行：离分界第 13 行以外（lat-bands.js 的 STATION_BACK）
const LAST = 238; // 再往北一圈只剩 40 格，竖带过不去
const PHOTON_X = 1; // 光子竖带在第几列；透镜竖带在最东一列，和隔壁那份的光子竖带隔两格，分流器不碰它
const APART = 3; // 同一条透镜带上两台分流器最少隔几列

const DEFAULTS = { spray: 3, belt: 3, station: 'ils', pile: 4, power: 'substation', warper: false };
const slotAt = (dx, dy) => STATION_PORTS.find((p) => p.dx === dx && p.dy === dy).slot;
/** 从南往北每一圈：接收站在第几行，透镜带、光子带各在第几行，光子从站的哪个口进 */
const RINGS = Array.from({ length: (LAST - FIRST) / ROW }, (_, i) => {
  const south = FIRST + ROW * i, lensSouth = i % 2 === 0;
  return { row: south + 4, lens: lensSouth ? south : south + ROW, photon: lensSouth ? south + ROW : south, port: i < 2 ? 'S' : 'N' };
});

/** 站、站口那几节带子、两条竖带放哪。站尽量靠西，碰着透镜竖带就往东挪 */
function frameOf(F, o) {
  const id = STATION_ID[o.station], lensX = (row) => F.w(row) - 1;
  for (let x = 4; x < 24; x++) {
    const site = { row: STATION_ROW, x, lon: F.lon(STATION_ROW, x) };
    const m = mouth(F, STATION_ROW, x, -1, -1, !!o.spray);
    if (!m) continue;
    if (!o.spray) m.feed.push([STATION_ROW, x - 4, 0]); // 拐下去的那一列要让开站身
    const down = m.feed.at(-1)[1]; // 透镜从这一列往南拐到最南那条带
    if (down < 1) continue;
    const solid = solidAt(id, 0, site.row, site.lon);
    const trunk = Array.from({ length: LAST - FIRST + 1 }, (_, i) => [FIRST + i, lensX(FIRST + i) - F.w(FIRST + i)]);
    for (let r = STATION_ROW + 2; r < STATION_ROW + 6; r++) trunk.push([r, PHOTON_X]);
    if (trunk.some(([r, c]) => outside(pointAt(r, F.lon(r, c), 0.2), solid) < BELT_M)) continue;
    // 光子竖带下到站心北边那一行，往东进站西面靠北的口：站的正北是透镜带，绕不过去
    const turn = STATION_ROW + 1;
    const north = Array.from({ length: x - 2 - PHOTON_X + 1 }, (_, i) => [turn, PHOTON_X + i]);
    const south = [[STATION_ROW - 3, x + 1], [STATION_ROW - 2, x + 1]];
    const drop = Array.from({ length: STATION_ROW - FIRST }, (_, i) => [STATION_ROW - 1 - i, down]);
    return { site, id, solid, mouth: m, down, drop, north, south, turn, southX: x + 1 };
  }
  return null;
}

/** 每一圈的接收站放在哪几列：从西往东一台挨一台，照三维真算 */
function seats(F, frame, o, cap, most, killed) {
  const placed = [], perPort = { N: 0, S: 0 };
  const fixed = [...frame.drop, ...frame.north, ...frame.mouth.feed.map(([r, c]) => [r, c]), ...frame.mouth.pro.map(([r, c]) => [r, c])];
  const near = (row) => fixed.filter(([r]) => Math.abs(r - row) < 4).map(([r, c]) => pointAt(r, F.lon(r, c), 0.2));
  const reach = 2 * reachOf(RECEIVER) + 0.1;
  const copies = F.k === 1 ? [0] : [-1, 0, 1];
  for (const ring of RINGS) {
    const cells = cellsAt(ring.lens), W = F.w(ring.lens), cell = TAU / cells, least = leastLon(KIND, 'up', ring.row);
    if (!least) break;
    const other = new Set(placed.filter((p) => p.lens === ring.lens).map((p) => p.lensX));
    const balls = near(ring.row);
    // 竖带一直通到最北，每一圈两头都让开
    for (let r = Math.ceil(ring.row - 3); r <= ring.row + 3; r++) {
      balls.push(pointAt(r, F.lon(r, F.w(r) - 1) - F.span, 0.2), pointAt(r, F.lon(r, F.w(r) - 1), 0.2), pointAt(r, F.lon(r, PHOTON_X) + F.span, 0.2));
      if (r > frame.turn) balls.push(pointAt(r, F.lon(r, PHOTON_X), 0.2));
    }
    let first = null, last = null;
    for (let x = 2; x <= W - 1 - APART; x++) {
      const lon = x * cell;
      if (last != null && lon - last < least) continue;
      if (first != null && first + F.span - lon < least && (F.k > 1 || lon !== first)) break;
      if (![...other].every((c) => c === x || Math.abs(c - x) >= APART)) continue;
      const photonX = Math.round((lon * cellsAt(ring.photon)) / TAU);
      if (photonX < (ring.port === 'S' ? frame.southX : PHOTON_X) + 1 || photonX > F.w(ring.photon) - 3) continue;
      if (ring.lens === FIRST && x < frame.down + APART) continue;
      const solid = solidAt(RECEIVER, 0, ring.row, lon), at = pointAt(ring.row, lon);
      if (balls.some((p) => outside(p, solid) < BELT_M)) continue;
      if (far(at, pointAt(frame.site.row, frame.site.lon)) < 20 && solidGap(solid, frame.solid) < PAD_M) continue;
      if (Math.abs(ring.lens - STATION_ROW) < 6 && lon < F.span / 2 && solidGap(solidAt(SPLITTER, 0, ring.lens, lon), frame.solid) < PAD_M) continue;
      const hit = placed.some((p) => Math.abs(p.row - ring.row) < 9 && copies.some((j) => far(at, pointAt(p.row, p.lon + j * F.span)) < reach && solidGap(solid, solidAt(RECEIVER, 0, p.row, p.lon + j * F.span)) < PAD_M));
      if (hit) continue;
      last = lon;
      first ??= lon;
      const seat = { ...ring, lon, lensX: x, photonX, i: placed.length, ring: RINGS.indexOf(ring) };
      if (killed.has(`${seat.ring},${x}`) || perPort[ring.port] >= cap || placed.filter((p) => !p.off).length >= most) seat.off = true;
      else perPort[ring.port]++;
      placed.push(seat);
    }
  }
  return placed.filter((p) => !p.off).map((p, i) => ({ ...p, i }));
}

/** 一串格子，splits 里的那几格骑分流器：前后两节换成原图的位置。返回点 { row, x, z } 和分流器 { at, inSlot, outSlot } 按顺序排 */
function track(cells, splits) {
  const side = (from, to) => (to[0] > from[0] ? SLOT.N : to[0] < from[0] ? SLOT.S : to[1] > from[1] ? SLOT.E : SLOT.W);
  const isSplit = (c) => !!c && splits.has(`${c[0]},${c[1]}`), out = [];
  const toward = (s, n, d, z) => ({ row: s[0] + (n[0] - s[0]) * d, x: s[1] + (n[1] - s[1]) * d, z });
  cells.forEach((c, i) => {
    const a = cells[i - 1], b = cells[i + 1];
    if (isSplit(c)) {
      if (a) for (const [d, z] of NEAR_SPLIT) out.push(toward(c, a, d, z));
      out.push({ at: c, inSlot: a ? side(c, a) : 0, outSlot: b ? side(c, b) : 0 });
      if (b) for (const [d, z] of [...NEAR_SPLIT].reverse()) out.push(toward(c, b, d, z));
    } else if (!isSplit(a) && !isSplit(b)) out.push({ row: c[0], x: c[1], z: 0 });
  });
  return out;
}
const across = (row, from, to) => Array.from({ length: Math.abs(to - from) + 1 }, (_, i) => [row, from + Math.sign(to - from) * i]);

/** 带子走哪几格：透镜从站口到最南那条、竖带、最北那条是一串，中间几条从竖带上分出去；光子一条条往西 */
function beltsOf(F, frame, seatsOn) {
  const lens = new Map(), photon = new Map();
  for (const s of seatsOn) {
    (lens.get(s.lens) ?? lens.set(s.lens, new Set()).get(s.lens)).add(s.lensX);
    photon.set(s.photon, Math.max(photon.get(s.photon) ?? 0, s.photonX));
  }
  const rows = [...lens.keys()].sort((a, b) => a - b), top = rows.at(-1), splits = new Set();
  for (const [r, cols] of lens) for (const c of cols) splits.add(`${r},${c}`);
  const main = [...frame.mouth.feed.map(([r, c]) => [r, c]), ...frame.drop], branches = [];
  const east = F.w(FIRST) - 1;
  main.pop(); // 拐角那格归最南那条带
  if (top === FIRST) main.push(...across(FIRST, frame.down, Math.max(...lens.get(FIRST))));
  else {
    main.push(...across(FIRST, frame.down, east));
    for (let r = FIRST + 1; r < top; r++) {
      const c = F.w(r) - 1;
      main.push([r, c]);
      if (lens.has(r)) {
        splits.add(`${r},${c}`);
        branches.push(across(r, c, Math.min(...lens.get(r))));
      }
    }
    main.push(...across(top, F.w(top) - 1, Math.min(...lens.get(top))));
  }
  const lines = [...photon].sort((a, b) => a[0] - b[0]);
  return { main, branches, splits, lens, lines };
}

export function dishLayout(o) {
  const F = new Field(o.bands, o.k), frame = frameOf(F, o);
  if (!frame) return null;
  const cap = Math.max(1, Math.floor(BELTS[o.belt].perMin / perReceiver(o.spray) + 1e-9));
  const killed = new Set();
  for (let turn = 0; turn < 6; turn++) {
    const list = seats(F, frame, o, cap, o.n ?? Infinity, killed);
    if (!list.length) return null;
    const net = beltsOf(F, frame, list);
    if (!o.power) return { F, frame, list, net, cap, power: null };
    // 供电只管物流站和喷涂机；没有空位就顶掉旁边一台接收站
    const at = (row, x) => ({ row, x });
    const chain = [...net.main, ...net.branches.flat(), ...net.lines.flatMap(([r, x]) => across(r, x, PHOTON_X)), ...frame.north, ...frame.south, ...frame.mouth.pro].map(([r, c]) => at(r, c));
    for (let r = frame.turn; r <= Math.max(...net.lines.map((l) => l[0])); r++) chain.push(at(r, PHOTON_X));
    for (const s of list) for (let r = Math.min(s.lens, s.photon); r <= Math.max(s.lens, s.photon); r++) if (Math.abs(r - s.row) > 1) chain.push(at(r, F.col(r, s.lon)));
    const solids = [...list.map((s) => ({ id: RECEIVER, yaw: 0, row: s.row, lon: s.lon, m: s.i })), { id: frame.id, yaw: 0, row: frame.site.row, lon: frame.site.lon }];
    const targets = [{ row: frame.site.row, p: pointAt(frame.site.row, frame.site.lon) }], c = frame.mouth.coater;
    if (c) targets.push({ row: c.row, p: pointAt(c.row, F.lon(c.row, c.x)) });
    const slots = o.power === 'substation' ? list.filter((s) => Math.abs(s.row - STATION_ROW) < 10 && s.lon < F.span / 2).map((s) => ({ ring: s.ring, row: s.row, lon: s.lon, m: s.i })) : [];
    const power = placePower(F, o, solids, chain, targets, [], [], slots);
    if (power.dark.length) return null;
    if (!power.kills.length) return { F, frame, list, net, cap, power };
    for (const i of power.kills) killed.add(`${list[i].ring},${list[i].lensX}`);
  }
  return null;
}

/** 一圈切几份放得最多：{ k, chain, r 排满的那张, total, room }；排不了是 null（没有物流站的照老排法） */
export function dishBest(opts) {
  const o = optionsOf(DEFAULTS, opts);
  if (!o.station || opts.bands[0] !== 4 || opts.bands.at(-1) < bandAt(LAST)) return null;
  let best = null;
  for (const k of splitsOf(opts.bands)) {
    const L = dishLayout({ ...o, bands: opts.bands, k });
    if (L && L.list.length * k > (best?.total ?? 0)) best = { k, total: L.list.length * k };
    if (L && L.list.length < L.cap) break; // 再切细只会多几座站
  }
  return best && { ...best, chain: 1, room: best.total, r: dishArray({ ...opts, k: best.k }) };
}

/** 出一张图。bands 占哪几条纬度带、k 一圈贴几张、rate 每分钟几个光子（没给就排满）；别的选项同 receiverArray */
export function dishArray(opts) {
  const o = { ...optionsOf(DEFAULTS, opts), bands: opts.bands, k: opts.k }, per = perReceiver(o.spray);
  if (opts.rate != null) o.n = Math.ceil(opts.rate / per - 1e-9);
  const L = dishLayout(o);
  if (!L) return null;
  const { F, frame, list, net } = L, s = SPRAY[o.spray];
  const rec = records(o), { B, add, base, station } = rec, belt = BELTS[o.belt], first = o.bands[0];
  const lonAt = (row, x) => (x * TAU) / cellsAt(row);
  /** 建筑的一头摆到第几行、经度几弧度，写成那条带自己的格子 */
  const move = (b, end, row, lon, x = null, z = 0) => {
    const band = bandAt(row);
    b.areaIndex = band - first;
    b.localOffset[end] = { x: x ?? (lon * BANDS[band].cells) / TAU, y: row - BANDS[band].lo, z };
  };
  const put = (itemId, model, row, lon, x = null, yaw = 0) => {
    const b = add(base(itemId, model, 0, 0, yaw));
    for (const end of [0, 1]) move(b, end, row, lon, x);
    return b;
  };
  // ---------- 物流站：透镜（和增产剂）需求，临界光子供应、南北两个口收 ----------
  const m = frame.mouth, st = station(LENS, m.slot, m.proSlot), params = st.parameters;
  for (const end of [0, 1]) move(st, end, frame.site.row, frame.site.lon, frame.site.x);
  const free = params.storage.findIndex((q, i) => !q.itemId && !(o.warper && i === params.storage.length - 1));
  params.storage[free] = { itemId: PHOTON, localRole: 1, remoteRole: 1, max: o.station === 'pls' ? 5000 : 10000, lockAmount: 0 };
  const inNorth = slotAt(-2, 1), inSouth = slotAt(1, -2);

  // ---------- 带子 ----------
  const net2 = network(rec, belt), { into, outOf, mergeSlots } = net2;
  /** 一串点 { row, x 或 lon, z } 铺成带子 */
  const run = (pts, lastDir = null) => {
    const list2 = pts.map((p) => {
      const b = add(base(belt.id, belt.model, 0, 0));
      Object.assign(b, { outputToSlot: 1, inputToSlot: 1 });
      for (const end of [0, 1]) move(b, end, p.row, p.lon ?? lonAt(p.row, p.x), p.lon == null ? p.x : null, p.z ?? 0);
      return b;
    });
    const lon = (p) => p.lon ?? lonAt(p.row, p.x), metre = (p, q) => (lon(q) - lon(p)) * (cellsAt(p.row) / TAU);
    list2.forEach((b, i) => {
      const [p, q] = i + 1 < pts.length ? [pts[i], pts[i + 1]] : [pts[i - 1], pts[i]];
      const h = i + 1 < pts.length || lastDir == null ? HEAD(Math.abs(q.row - p.row) > 0.5 ? 0 : metre(p, q), q.row - p.row) : lastDir;
      b.yaw = [h, h];
      if (i + 1 < list2.length) b.outputObjIdx = list2[i + 1].index;
      if (i) b.inputObjIdx = list2[i - 1].index;
    });
    return list2;
  };
  /** track() 的一串：遇分流器断开，接进、接出 */
  const lay = (items, src) => {
    let pts = [], from = src;
    const placed = [];
    const flush = (to) => {
      if (!pts.length) return;
      const made = run(pts, to ? [0, 90, 180, 270][(to.inSlot + 2) % 4] : null);
      if (from) outOf(made, from.obj, from.slot);
      if (to) into(made, to.obj, to.inSlot);
      pts = [];
    };
    for (const it of items) {
      if (!it.at) { pts.push(it); continue; }
      const obj = put(SPLITTER, SPLITTER_MODEL, it.at[0], lonAt(...it.at), it.at[1]);
      Object.assign(obj, { outputToSlot: 14, inputFromSlot: 15, outputFromSlot: 15, inputToSlot: 14, parameters: { priority: [false, false, false, false] } });
      const mark = { ...it, obj };
      flush(mark);
      from = { obj, slot: it.outSlot };
      placed.push(mark);
    }
    flush(null);
    return placed;
  };
  for (const q of list) {
    q.rec = put(RECEIVER, RECEIVER_MODEL, q.row, q.lon);
    q.rec.parameters = { productId: PHOTON };
  }
  const splits = lay(track(net.main, net.splits), { obj: st, slot: m.slot });
  for (const cells of net.branches) {
    const [r, c] = cells[0], root = splits.find((q) => q.at[0] === r && q.at[1] === c);
    splits.push(...lay(track(cells, net.splits).slice(1), { obj: root.obj, slot: SLOT.W }));
  }
  const splitAt = new Map(splits.map((q) => [q.at.join(), q.obj]));
  // 透镜短带：从分流器直插接收站
  for (const q of list) {
    const up = q.row > q.lens ? 1 : -1, obj = splitAt.get(`${q.lens},${q.lensX}`);
    const made = run(LENS_STUB.map(([d, z]) => ({ row: q.lens + up * d, lon: q.lon, z })), up > 0 ? 0 : 180);
    outOf(made, obj, up > 0 ? SLOT.N : SLOT.S);
    into(made, q.rec, up > 0 ? 1 : 0);
  }
  // 光子：最北那条带接着竖带一路往南进站，别的并进去；最南那条自己进南口
  const cellAt = new Map(), keep = (cells, made) => made.forEach((b, i) => cellAt.set(cells[i].join(), b));
  const northern = net.lines.filter(([r]) => r > STATION_ROW), southern = net.lines.filter(([r]) => r < STATION_ROW);
  if (northern.length) {
    const [top, x] = northern.at(-1), cells = across(top, x, PHOTON_X);
    for (let r = top - 1; r > frame.turn; r--) cells.push([r, PHOTON_X]);
    cells.push(...frame.north);
    const made = run(cells.map(([row, c]) => ({ row, x: c })), 90);
    into(made, st, inNorth);
    params.slots[inNorth] = { dir: 2, storageIdx: free + 1 };
    keep(cells, made);
    for (const [r, x1] of northern.slice(0, -1)) {
      const line = across(r, x1, PHOTON_X + 1), part = run(line.map(([row, c]) => ({ row, x: c })), 270);
      keep(line, part);
      Object.assign(part.at(-1), { outputObjIdx: cellAt.get(`${r},${PHOTON_X}`).index, outputToSlot: 1 });
    }
  }
  for (const [r, x] of southern) {
    const cells = [...across(r, x, frame.southX), ...frame.south], made = run(cells.map(([row, c]) => ({ row, x: c })), 0);
    into(made, st, inSouth);
    params.slots[inSouth] = { dir: 2, storageIdx: free + 1 };
    keep(cells, made);
  }
  for (const q of list) {
    const up = q.photon > q.row ? 1 : -1;
    const made = run(PHOTON_STUB.map(([d, z]) => ({ row: q.row + up * d, lon: q.lon, z })), up > 0 ? 0 : 180);
    outOf(made, q.rec, up > 0 ? 0 : 1);
    Object.assign(made.at(-1), { outputObjIdx: cellAt.get(`${q.photon},${q.photonX}`).index, outputToSlot: 1 });
  }
  mergeSlots();
  if (m.coater) {
    const pro = run(m.pro.map(([row, x, z]) => ({ row, x, z })), 270);
    outOf(pro, st, m.proSlot);
    const c = put(COATER, 120, m.coater.row, lonAt(m.coater.row, m.coater.x), m.coater.x, m.coater.yaw);
    Object.assign(c, { outputToSlot: 14, inputFromSlot: 15, outputFromSlot: 15, inputToSlot: 14 });
  }
  for (const n of L.power?.nodes ?? []) put(L.power.id, L.power.model, n.row, n.lon);

  // ---------- 区 ----------
  const used = Math.max(...B.map((b) => b.areaIndex)) + 1, bands = o.bands.slice(0, used), rowsIn = (i) => BANDS[i].hi - BANDS[i].lo + 1;
  const areas = bands.map((band, i) => ({
    index: i, parentIndex: i - 1, tropicAnchor: 0, areaSegments: BANDS[band].cells / 5,
    anchorLocalOffset: { x: 0, y: i ? rowsIn(bands[i - 1]) : 0 }, size: { x: BANDS[band].cells / o.k, y: rowsIn(band) },
  }));
  const width = areas[0].size.x, height = areas.reduce((v, a) => v + a.size.y, 0), n = list.length, peak = n * per;
  const lensPerMin = n * LENS_PER_MIN, proPerMin = o.spray ? lensPerMin / SPRAYS[o.spray] : 0, count = L.power?.nodes.length ?? 0;
  const bp = {
    header: {
      layout: 10, icons: [RECEIVER, PHOTON, 0, 0, 0], time: new Date(), gameVersion: GAME_VERSION,
      shortDesc: opts.title ?? `射线接收站阵列 ${n} 台`,
      desc: `射线接收站 ${n} 台，带引力透镜${o.spray ? `（喷${s.name}）` : ''}，全开每分钟 ${Math.round(peak)} 个临界光子。跨 ${bands.length} 条纬度带，一圈贴 ${o.k} 张。dspbp.com 生成`,
    },
    version: 2,
    cursorOffset: { x: Math.floor(width / 2), y: Math.floor(areas[0].size.y / 2) },
    cursorTargetArea: 0, dragBoxSize: { x: width, y: height }, primaryAreaIdx: 0, areas, buildings: B,
  };
  const deg = (row) => (row * 0.36).toFixed(1), from = BANDS[first].lo - 1, to = BANDS[bands.at(-1)].hi;
  const notes = [
    `贴在 ${deg(from)}°~${deg(to)}°，绕着极点一圈圈排，南边吸在 ${deg(from)}° 线上。`,
    o.k > 1 ? `一圈贴 ${o.k} 张。` : '',
    `每台射线接收站按每分钟 ${per} 个临界光子算（带引力透镜${o.spray ? `，透镜喷了${s.name}` : ''}）；接收站要看得见恒星才出光子。`,
    `光子不能叠，一条${belt.name}每分钟运 ${belt.perMin} 个，分两路进站。`,
    `${o.station === 'pls' ? '行星内物流站' : '星际物流站'}供应临界光子、需求引力透镜${o.spray ? `和${s.name}` : ''}；全图每分钟约用 ${+lensPerMin.toFixed(1)} 个透镜。`,
    o.power ? `${o.power === 'substation' ? '卫星配电站' : '电力感应塔'}只给物流站${o.spray ? '、喷涂机' : ''}供电（接收站不用电），要接到你的电网上。` : '没放供电设施，物流站要自己接电（接收站不用电）。',
  ].filter(Boolean);
  const legend = '图中 A 是射线接收站，透镜带和光子带一圈隔一圈；每台一边进透镜、另一边出光子。';
  return {
    str: toStr(bp), bp, width, height, receivers: n, splitters: B.filter((b) => b.itemId === SPLITTER).length, copies: 1, need: n, per, peak, lensPerMin, proPerMin, cap: 2 * L.cap,
    subs: o.power === 'substation' ? count : 0, towers: o.power === 'tesla' ? count : 0, notes, legend, spray: o.spray, power: o.power, station: o.station, sorter: o.sorter, workMW: 0, zone: 'polar', narrow: 0.78,
    rows: new Set(list.map((q) => q.row)).size, ring: { bands, k: o.k, rings: [...new Set(list.map((q) => q.row))], zone: { name: '极地', from: +deg(from), to: +deg(to) } },
  };
}
