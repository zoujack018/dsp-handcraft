// 单列分馏：没有集装机时让氢沿地面折返。回氢优先，否则满带的新氢会堵住直通口。
// 塔距、三个口的位置照 anneal.js 的 pair。站口、分流器和外接带的写法与消耗页共用。
import { GAME_VERSION, latZone } from '../gamedata.js';
import { toStr } from '../vendor/codec/parser.js';
import { BELTS, COATER, PRO, SPRAYS, SUB, TESLA, SLOT, network, optionsOf, records, beltNotes } from '../launch/common.js';

const H = 1120, D = 1121, FRAC = 2314;
const defaults = { station: 'ils', power: 'tesla', pile: 1, belt: 3, spray: 0 };

export function groundLoop(rate, options, probability) {
  const o = optionsOf(defaults, options);
  // 分流器只把回氢整件送出，不会用新氢把半叠补满。没有集装机的环路按单层回流。
  o.pile = 1;
  const belt = BELTS[o.belt];
  // 每座只处理上座剩下的氢。重氢单层收集，进站带和外接出口都不计集装。
  const flow = (n) => belt.perMin * o.pile * (1 - (1 - probability) ** n);
  // 普通带外接最多六塔，给最早的 150 建筑蓝图留出接带和供电的位置。
  const width = o.station ? 20 : 16;
  const z = o.zone ? latZone(o.zone) : null;
  const heightCap = Math.min(z?.rows ?? Infinity, o.maxHeight ?? Infinity, o.maxAspect ? width * o.maxAspect : Infinity);
  const heightOf = (n) => Math.max(4 * n + (o.station ? 10 : 8), o.maxAspect ? Math.ceil(width / o.maxAspect) : 0);
  if (width > Math.min(z?.cells ?? Infinity, o.maxWidth ?? Infinity) || heightOf(1) > heightCap) throw new Error('分馏塔阵列放不下');
  let limit = !o.station && o.belt === 1 ? (o.spray ? 5 : 6) : 15;
  while (limit > 1 && (flow(limit) > belt.perMin || heightOf(limit) > heightCap)) limit--;
  const copies = Math.max(1, Math.ceil(rate / flow(limit) - 1e-9));
  let n = 1;
  while (n < limit && copies * flow(n) < rate - 1e-9) n++;
  const per = flow(n);
  const plan = { engine: 'loop', copies, towers: copies * n, per: n, perTower: per / n, rate: copies * per, pile: o.pile, loops: [{ key: 'A', towers: n }] };

  const rec = records(o);
  const { B, add, base } = rec;
  const { run, into, outOf, splitter, mergeSlots } = network(rec, belt);
  const tags = new Map();
  const st = rec.station(H, 10, 0);
  if (st) {
    const { storage, slots } = st.parameters;
    const i = storage.findIndex((s) => !s.itemId);
    storage[i] = { ...storage[0], itemId: D, localRole: 1, remoteRole: 1 };
    slots[9] = { dir: 2, storageIdx: i + 1 };
  }

  const split = splitter(13, 3);
  split.parameters.priority[SLOT.W] = true;
  const feed = Array.from({ length: 12 }, (_, i) => [2 + i, 0]);
  feed.push([13, 1], [13, 1.9268, 0.0034], [13, 2.8013, 0.0001]);
  into(rec.chain(st, feed, 10, H), split, SLOT.S);
  if (o.spray) {
    const path = [[1, 2], [1, 3], [1, 4], [2, 4], [3, 4], [4, 4], [5, 4], [6, 4], [6, 3], [6, 2], [6, 1, 0.5], [6, 0, 1]];
    for (const b of rec.chain(st, path, 0, PRO[o.spray])) tags.set(b.index, 'P');
    const c = add(base(COATER, 120, 7, 0, 90));
    Object.assign(c, { outputToSlot: 14, inputFromSlot: 15, outputFromSlot: 15, inputToSlot: 14 });
  }
  const towers = [];
  for (let i = 0; i < n; i++) {
    const y = 7 + i * 4;
    const tower = add(base(FRAC, 119, 13, y, 90));
    const straight = run(i ? [[13, y - 2.887, 0.004], [13, y - 2, 0.012], [13, y - 1.113, 0.004]]
      : [[13, 3.1987, 0.0001], [13, 4.0732, 0.0034], [13, 5, 0.012], [13, 5.887, 0.004]]);
    outOf(straight, i ? towers[i - 1] : split, i ? 2 : SLOT.N);
    into(straight, tower, 1);
    tags.set(tower.index, 'A');
    towers.push(tower);
  }
  const top = 7 + (n - 1) * 4;
  const back = [[13, top + 1.113, 0.004], [13, top + 1.988, 0.012], [13, top + 3], [12, top + 3], [11, top + 3], [10, top + 3]];
  for (let y = top + 3; y >= 3; y--) back.push([9, y]);
  back.push([10, 3], [11, 3], [11.9268, 3, 0.0034], [12.8013, 3, 0.0001]);
  const ret = run(back);
  outOf(ret, towers.at(-1), 2);
  into(ret, split, SLOT.W);

  // 最北一台的产物向南走到底，其余各台从侧面并入，进口号不能共用。
  const side = (y) => [[14.113, y, 0.004], [14.987, y, 0.012]];
  const pts = side(top);
  for (let y = top; y >= -1; y--) pts.push([16, y]);
  for (let x = 15; x >= 2; x--) pts.push([x, -1]);
  const output = run(pts);
  outOf(output, towers.at(-1), 0);
  if (st) into(output, st, 9);
  else output.at(-1).parameters = { iconId: D, count: 0 };
  for (let i = 0; i < n - 1; i++) {
    const y = 7 + 4 * i;
    const branch = run(side(y));
    outOf(branch, towers[i], 0);
    into(branch, output[2 + top - y], 2);
  }
  mergeSlots();

  if (o.power === 'tesla') {
    if (st || o.spray) add(base(TESLA, 44, 5, 2));
    for (let y = 7; y <= top; y += 8) add(base(TESLA, 44, 10, y));
  } else if (o.power === 'substation') {
    for (let y = 9; y - 8 <= top; y += 24) add(base(SUB, 68, 5, Math.min(y, top)));
  }
  const height = heightOf(n);
  for (const b of B) for (const p of b.localOffset) {
    p.x += st ? 3 : -1;
    p.y += st ? 3 : 1;
  }
  const bp = {
    header: { layout: 10, icons: [D, FRAC, 0, 0, 0], time: new Date(), gameVersion: GAME_VERSION, shortDesc: options.title ?? `重氢分馏 ${n} 塔`, desc: `重氢 ${+per.toFixed(2)}/分` },
    version: 2, cursorOffset: { x: Math.floor(width / 2), y: Math.floor(height / 2) }, cursorTargetArea: 0,
    dragBoxSize: { x: width, y: height }, primaryAreaIdx: 0,
    areas: [{ index: 0, parentIndex: -1, tropicAnchor: 0, areaSegments: 200, anchorLocalOffset: { x: 0, y: 0 }, size: { x: width, y: height } }],
    buildings: B,
  };
  const notes = st ? [] : beltNotes(copies);
  if (st && copies > 1) notes.unshift(`要贴 ${copies} 张`);
  return { str: toStr(bp), bp, plan, buildings: B, tags, width, height, fracs: n, notes, spray: o.spray, proPerMin: o.spray ? per / SPRAYS[o.spray] : 0, power: o.power, rotated: false };
}
