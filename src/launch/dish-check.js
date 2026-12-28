// 射线接收站绕着极点排的图（dish.js）的独立检查：只读蓝图，不用排的时候的任何中间结果。放到球面上、分界、建筑相撞和 ring-check.js 同一套，另查：
//   透镜：从站里设成需求的那个口出来，顺着带子、四向分流器走，每台接收站正好一处进；分流器的四个口、接收站的两个口位置照原图（receiver-check.js 的 FED）；
//   光子：每台从另一个口出，只走带子，进站里设成供应的口；每个口那条带的运力够并进来的那几台；并进同一节的几条各占一个进口（game-rules 第 49 条）；
//   带子一节接一节不超过 2.3 m，都在这几张网里，不压建筑（自己接着的前后 3 节除外）、不叠在一起；
//   喷涂机骑在透镜带的直段上、背后第 1 层有增产剂；物流站、喷涂机照得到电，供电设施连成一张网。
import { fromStr } from '../vendor/codec/parser.js';
import { CELL_M } from '../gamedata.js';
import { boxesOf, BOXES, demands } from './check.js';
import { PRO, SPRAY } from './common.js';
import { FED } from './receiver-check.js';
import { checkBorders, checkSolids, onPlanet } from './ring-check.js';

const { unit: RECEIVER, feed: LENS, out: PHOTON, ports: PORTS, unitOk } = FED.receiver;
const SPLITTER = 2020, COATER = 2313, R = 200.2, BALL = 0.23, LINK = 2.3;
const POLES = { 2212: [26, 53], 2201: [10, 22] };
const SPLIT_PORTS = [[0, 0.1987], [0.1987, 0], [0, -0.1987], [-0.1987, 0]];
const RATE = { 2001: 360, 2002: 720, 2003: 1800 };
const isBelt = (b) => !!b && b.itemId >= 2001 && b.itemId <= 2003;
const isStation = (b) => !!b && (b.itemId === 2103 || b.itemId === 2104);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);

export function checkDishArray(str) {
  const bp = fromStr(str.trim()), errors = [], err = (m) => errors.length < 100 && errors.push(m);
  const done = (stats = {}) => ({ ok: !errors.length, errors, stats });
  const B = bp.buildings, globe = onPlanet(bp, err);
  if (!globe) return done();
  const { at, turned, turns, around, areas } = globe, of = (f) => B.filter(f);
  const belts = of(isBelt), units = of((b) => b.itemId === RECEIVER), splitters = of((b) => b.itemId === SPLITTER), coaters = of((b) => b.itemId === COATER);
  const stations = of(isStation), st = stations[0], solids = of((b) => BOXES[b.itemId]);
  if (stations.length !== 1) { err(`物流站 ${stations.length} 座（应为 1 座）`); return done(); }
  for (const r of units) {
    const bad = unitOk(r);
    if (bad) err(bad);
    if (Math.round(r.yaw[0]) % 360 !== 0) err(`射线接收站 ${r.index} 朝向 ${r.yaw[0]}（应为 0）`);
  }
  checkBorders(globe, solids, st, err);
  const boxes = checkSolids(globe, solids, err);

  // ---------- 口、每一步 ----------
  /** 带子 t 在建筑 e 的往东、往北几格 */
  const from = (t, e) => { const v = sub(at[t.index][0].p, at[e.index][0].p), f = at[e.index][0]; return [dot(v, f.east) / CELL_M, dot(v, f.north) / CELL_M]; };
  const portOk = (t, e, slot) => {
    if (isStation(e)) {
      const [x, y] = from(t, e);
      if (Math.hypot(x, y) * CELL_M > 4) err(`站口那节带子 ${t.index} 离站中心 ${(Math.hypot(x, y) * CELL_M).toFixed(2)} m，超过 4 m`);
      return;
    }
    // 分流器东西两个口按格写（格宽跟纬度变），量的时候换成当地的格
    const cell = (R * Math.cos((at[e.index][0].row * 2 * Math.PI) / 1000) * areas[e.areaIndex].cell) / CELL_M;
    const want = e.itemId === RECEIVER ? PORTS[slot] : SPLIT_PORTS[slot] && [SPLIT_PORTS[slot][0] * cell, SPLIT_PORTS[slot][1]], [x, y] = from(t, e);
    if (!want || Math.hypot(x - want[0], y - want[1]) > 0.02) err(`传送带 ${t.index} 接 ${e.index}（${e.itemId}）的 ${slot} 号口，位置 (${x.toFixed(2)}, ${y.toFixed(2)}) 不对`);
  };
  const step = (t, n) => {
    const d = len(sub(at[t.index][0].p, at[n.index][0].p));
    if (d > LINK) err(`传送带 ${t.index} → ${n.index} 隔 ${d.toFixed(2)} m，最长 ${LINK} m`);
    if (Math.abs(t.localOffset[0].z - n.localOffset[0].z) > 0.5 + 1e-6) err(`传送带 ${t.index} → ${n.index} 太陡`);
  };
  const outs = new Map(); // 建筑 → 从它出来的带子
  for (const t of belts) if (B[t.inputObjIdx] && !isBelt(B[t.inputObjIdx])) (outs.get(t.inputObjIdx) ?? outs.set(t.inputObjIdx, []).get(t.inputObjIdx)).push(t);
  const { storage, slots } = st.parameters, stored = (slot, dir) => (slots[slot]?.dir === dir ? storage[slots[slot].storageIdx - 1] : null);
  const net = new Map(), mark = (t, kind) => {
    if (net.has(t.index) && net.get(t.index) !== kind) err(`传送带 ${t.index} 同时在两张网上`);
    net.set(t.index, kind);
  };
  /** 从一节带子走到头，返回接的建筑和最后一节；seen 里有的（已经走过）就停 */
  const follow = (t, kind) => {
    for (;;) {
      if (net.get(t.index) === kind) return { last: t, joined: true };
      mark(t, kind);
      const n = B[t.outputObjIdx];
      if (!n) return { last: t, end: null };
      if (!isBelt(n)) return { last: t, end: n };
      step(t, n);
      t = n;
    }
  };

  // ---------- 透镜 ----------
  const heads = outs.get(st.index) ?? [], lensHeads = heads.filter((t) => stored(t.inputFromSlot, 1)?.itemId === LENS), proHeads = heads.filter((t) => PRO.includes(stored(t.inputFromSlot, 1)?.itemId));
  if (lensHeads.length !== 1 || proHeads.length !== coaters.length || heads.length !== lensHeads.length + proHeads.length) err('物流站出料的口不对');
  for (const t of heads) { portOk(t, st); if (!demands(st, stored(t.inputFromSlot, 1) ?? {})) err('物流站的原料要设成需求'); }
  const fed = new Map(), split = new Set(), todo = [...lensHeads];
  while (todo.length) {
    const { last, end, joined } = follow(todo.pop(), 'lens');
    if (joined) { err('透镜带汇合了'); continue; }
    if (!end) { err(`透镜带在 ${last.index} 断头`); continue; }
    portOk(last, end, last.outputToSlot);
    if (end.itemId === SPLITTER) {
      if (split.has(end.index)) err(`分流器 ${end.index} 有两处进料`);
      split.add(end.index);
      for (const t of outs.get(end.index) ?? []) { portOk(t, end, t.inputFromSlot); todo.push(t); }
    } else if (end.itemId === RECEIVER) {
      if (fed.has(end.index)) err(`射线接收站 ${end.index} 有两处进透镜`);
      fed.set(end.index, last.outputToSlot);
    } else err(`透镜带 ${last.index} 接到了 ${end.itemId}`);
  }
  for (const s of splitters) if (!split.has(s.index)) err(`分流器 ${s.index} 不在透镜网上`);

  // ---------- 光子 ----------
  const spray = coaters.length ? PRO.indexOf(stored(proHeads[0]?.inputFromSlot, 1)?.itemId) : 0, per = 12 * SPRAY[Math.max(0, spray)].speed;
  const load = new Map(); // 带子 → 从这节过的光子
  for (const r of units) {
    const list = outs.get(r.index) ?? [];
    if (!fed.has(r.index)) err(`射线接收站 ${r.index} 没有透镜`);
    if (list.length !== 1) { err(`射线接收站 ${r.index} 有 ${list.length} 处出光子`); continue; }
    portOk(list[0], r, list[0].inputFromSlot);
    if (list[0].inputFromSlot === fed.get(r.index)) err(`射线接收站 ${r.index} 进透镜、出光子用了同一个口`);
    let t = list[0];
    for (let guard = 0; guard <= belts.length; guard++) {
      if (guard === belts.length) { err('光子带成环'); break; }
      if (!load.has(t.index)) mark(t, 'photon');
      load.set(t.index, (load.get(t.index) ?? 0) + per);
      const n = B[t.outputObjIdx];
      if (isBelt(n)) { if (load.get(t.index) === per) step(t, n); t = n; continue; }
      if (n !== st || stored(t.outputToSlot, 2)?.itemId !== PHOTON || stored(t.outputToSlot, 2).localRole !== 1) err(`射线接收站 ${r.index} 的光子没进站里供应光子的口`);
      else if (load.get(t.index) === per) portOk(t, st);
      break;
    }
  }
  for (const [i, v] of load) if (v > RATE[B[i].itemId] + 1e-6) { err(`传送带 ${i} 要运 ${v}，只运得了 ${RATE[B[i].itemId]}`); break; }
  for (const t of proHeads) { const { end } = follow(t, 'pro'); if (end) err('增产剂带接到了建筑上'); }
  const taken = new Set();
  for (const t of belts) if (isBelt(B[t.outputObjIdx])) {
    const key = `${t.outputObjIdx}:${t.outputToSlot}`;
    if (t.outputToSlot < 1 || t.outputToSlot > 3 || taken.has(key)) err(`传送带 ${t.index} 接进 ${t.outputObjIdx} 的 ${t.outputToSlot} 号口，和别的重了或没有这个口`);
    taken.add(key);
  }
  if (net.size !== belts.length) err(`有 ${belts.length - net.size} 节带子不在透镜、光子、增产剂带上`);

  // ---------- 带子压没压建筑、叠没叠 ----------
  const own = new Set(), after = new Map(); // 接着的建筑前后 3 节不查
  for (const t of belts) if (isBelt(B[t.outputObjIdx])) (after.get(t.outputObjIdx) ?? after.set(t.outputObjIdx, []).get(t.outputObjIdx)).push(t);
  for (const t of belts) {
    for (const [e, next] of [[B[t.inputObjIdx], (x) => (isBelt(B[x.outputObjIdx]) ? [B[x.outputObjIdx]] : [])], [B[t.outputObjIdx], (x) => after.get(x.index) ?? []]]) {
      if (!e || isBelt(e)) continue;
      for (let list = [t], d = 0; d < 3; d++) { for (const x of list) own.add(`${e.index}:${x.index}`); list = list.flatMap(next); }
    }
  }
  const joinedTo = (t) => [t.inputObjIdx, t.outputObjIdx], bucket = new Map(), cube = (p) => p.map((v) => Math.floor(v / 2));
  for (const t of belts) {
    const p = at[t.index][0].up.map((v) => v * (R + at[t.index][0].z + 0.2));
    for (const s of solids) {
      if (Math.abs(at[s.index][0].row - at[t.index][0].row) > 6 || own.has(`${s.index}:${t.index}`) || (s.itemId === COATER && net.get(t.index) !== 'photon')) continue;
      turns.forEach((_, k) => { for (const q of boxes.get(s.index)[k]) if (len(q.axes.map((x, i) => Math.max(0, Math.abs(dot(sub(p, q.o), x)) - q.half[i]))) < BALL) { err(`传送带 ${t.index} 压在建筑 ${s.index}（${s.itemId}）上`); return; } });
    }
    for (const turn of turns) {
      const key = cube(turned(p, turn));
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) for (const [o, q] of bucket.get(`${key[0] + i},${key[1] + j},${key[2] + k}`) ?? []) {
        if (o === t || (!turn && (joinedTo(t).includes(o.index) || joinedTo(o).includes(t.index) || joinedTo(t).some((n) => n >= 0 && B[n].itemId === SPLITTER && joinedTo(o).includes(n))))) continue;
        if (len(sub(turned(p, turn), q)) < 0.45) err(`传送带 ${t.index} 和 ${o.index} 叠在一起`);
      }
    }
    const k = cube(p).join();
    (bucket.get(k) ?? bucket.set(k, []).get(k)).push([t, p]);
  }

  // ---------- 喷涂机、供电 ----------
  for (const c of coaters) {
    const here = (t, x, z) => t.areaIndex === c.areaIndex && Math.hypot(t.localOffset[0].x - x, t.localOffset[0].y - c.localOffset[0].y) < 0.01 && Math.abs(t.localOffset[0].z - z) < 0.01;
    const dir = Math.round(c.yaw[0]) === 90 ? 1 : -1, x = c.localOffset[0].x;
    for (let k = -2; k <= 2; k++) if (!belts.some((t) => here(t, x + k * dir, 0) && net.get(t.index) === 'lens' && t.yaw[0] === c.yaw[0])) { err(`喷涂机 ${c.index} 前后两格不是顺着它的地面直带`); break; }
    if (!belts.some((t) => here(t, x - dir, 1) && net.get(t.index) === 'pro' && t.outputObjIdx < 0)) err(`喷涂机 ${c.index} 背后第 1 层没有增产剂带`);
  }
  const poles = of((b) => POLES[b.itemId]);
  if (poles.length) {
    for (const s of [st, ...coaters]) if (!poles.some((q) => len(sub(at[q.index][0].p, at[s.index][0].p)) <= POLES[q.itemId][0])) err(`${isStation(s) ? '物流站' : '喷涂机'}不在供电范围内`);
    const left = new Set(poles.slice(1)), next = [poles[0]];
    while (next.length) { const a = next.pop(); for (const b of left) if (len(sub(at[a.index][0].p, at[b.index][0].p)) <= Math.max(POLES[a.itemId][1], POLES[b.itemId][1])) { left.delete(b); next.push(b); } }
    if (left.size) err(`供电设施没连成一张网，有 ${left.size} 座够不着`);
  }
  return done({ machines: units.length, receivers: units.length, splitters: splitters.length, belts: belts.length, poles: poles.length, around, bands: areas.map((a) => a.band), top: Math.max(...units.map((m) => at[m.index][0].row)), widest: Math.max(...units.map((u) => boxesOf(u)[0].hx)) });
}
