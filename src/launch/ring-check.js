// 绕着纬线排的阵列（ring.js）的独立检查：只读蓝图字符串，不用排的时候的任何中间结果。
//
// 多区的图贴下去每座建筑在哪是定的（game-rules 第 52 条），所以不像别的阵列按「最窄的格」粗查，而是照游戏贴图的规矩算出每个区的起点，
// 把每座建筑放到球面上真实的位置，再查：
//   区：每个区正好是一条纬度带、从南到北接着、起点对得上自己的格子、不超过一圈；整张不伸过块的分界，物流站离分界够远；
//   碰撞：建造盒两两做三维盒相交（game-rules 第 35 条），带子按 0.23 m 的球；一圈贴几张一样的，连着旁边那张一起查；
//   带子：一节接一节不超过 2.3 m（游戏的上限 √5.3），站口那节离站心不超过 4 m，每节都从站口（或带头图标）走得到，不重叠；
//   分拣器：一头在送料带上、一头对准机器的口，跨 0.88~3.499 格，和两头的朝向差不到 14°，快慢够用，互相不撞（第 1、62、64 条）；
//   弹射器两两中心至少 10.6 m（发射井没有这一条，照建造盒）；供电设施中心至少 3.5 m，机器、分拣器取料那头、物流站、喷涂机都照得到，连成一张网（球面直线距离，第 9 条）；
//   喷涂机骑在直段上、背后第 1 层有增产剂（第 14、24 条）；一条带运得过来。
import { fromStr } from '../vendor/codec/parser.js';
import { CELL_M, LEVEL_M, boxGap } from '../gamedata.js';
import { HALVES as BANDS, PLOT_LINES, ROW_RAD, STATION_BACK } from '../emit/lat-bands.js'; // 赤道只排北边一侧
import { SORTER_SPEED } from '../rules/sorter.js';
import { BOXES, boxesOf, demands } from './check.js';
import { PRO } from './common.js';
import { perUnit } from './fuel.js';
import { GENS, SPRAY } from './specs.js';

const R = 200.2;
const TAU = 2 * Math.PI;
const EJ = 2311, SILO = 2312;
const isBelt = (b) => !!b && b.itemId >= 2001 && b.itemId <= 2003;
const isSorter = (b) => !!b && b.itemId >= 2011 && b.itemId <= 2014;
const isStation = (b) => !!b && (b.itemId === 2103 || b.itemId === 2104);
/** 覆盖、连接半径（米，玩家看到的数） */
const POLES = { 2212: [26, 53], 2201: [10, 22], 2210: [GENS[2210].cover, GENS[2210].link], 2211: [GENS[2211].cover, GENS[2211].link], 2204: [GENS[2204].cover, GENS[2204].link] };
/** 朝向 0 时各口离中心（东、北，格）。弹射器朝向 270 量的，转回来 */
const CHAIN = { 0: [-1.685, 0.8], 1: [-1.685, 0], 2: [-1.685, -0.8], 3: [0.692, 0], 4: [0.692, 0.8] };
const SLOTS = { [EJ]: { 0: [1.7887, 0], 1: [-1.7887, 0] }, [SILO]: { 0: [0, 3.896] }, 2210: { 2: [0, -1.789] }, 2211: CHAIN, 2204: CHAIN };

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);

/** 照贴图的规矩算每个区的起点：{ row0 最南一行, lon0 最西一列的经度, cells, band } */
function areasOnPlanet(bp, err) {
  const A = bp.areas ?? [];
  const segs = A.map((a) => a.areaSegments * 5);
  // 头一个区在哪条带：格数一路对得上的那处。只有一个区时按格数、行数找
  let start = BANDS.findIndex((_, i) => segs.every((c, j) => BANDS[i + j]?.cells === c));
  if (start < 0) { err(`各区一圈 ${segs.join('、')} 格，和纬度带对不上`); return null; }
  const out = [];
  for (const [i, a] of A.entries()) {
    const b = BANDS[start + i], cell = TAU / segs[i];
    if (a.index !== i || a.parentIndex !== i - 1) err(`区 ${i} 的上级写的是 ${a.parentIndex}，应该接着前一个区`);
    const p = out[i - 1];
    const at = p ? { lon0: p.lon0 + a.tropicAnchor * p.cell - a.anchorLocalOffset.x * cell, row0: p.row0 + a.anchorLocalOffset.y } : { lon0: 0, row0: b.lo };
    if (at.row0 !== b.lo || a.size.y !== b.hi - b.lo + 1) err(`区 ${i} 从第 ${at.row0} 行起 ${a.size.y} 行，这条纬度带是第 ${b.lo}~${b.hi} 行`);
    const grid = at.lon0 / cell;
    if (Math.abs(grid - Math.round(grid)) > 0.01) err(`区 ${i} 的起点没落在自己的格子上（差 ${(grid - Math.round(grid)).toFixed(3)} 格）`);
    if (a.size.x > segs[i]) err(`区 ${i} 宽 ${a.size.x} 格，一圈只有 ${segs[i]} 格`);
    if (p && Math.abs(a.size.x / segs[i] - A[0].size.x / segs[0]) > 1e-9) err(`区 ${i} 和区 0 占的经度不一样宽`);
    out.push({ ...at, cell, cells: segs[i], size: a.size, band: start + i });
  }
  return out;
}

/** 把整张图照贴图的规矩放到球面上：每座在哪、盒子在哪、隔壁那几份转多少。放不了的返回 null */
export function onPlanet(bp, err) {
  const B = bp.buildings, areas = areasOnPlanet(bp, err);
  if (!areas) return null;
  if (bp.dragBoxSize.y !== areas.reduce((v, a) => v + a.size.y, 0) || bp.primaryAreaIdx !== 0 || bp.cursorTargetArea !== 0) err('图的大小、主区写得不对');
  const around = Math.round(areas[0].cells / areas[0].size.x), shift = TAU / around;

  // ---------- 每座建筑放到球面上 ----------
  /** 第 row 行、经度 lon 的坐标系 */
  const frame = (row, lon) => {
    const a = row * ROW_RAD, [ca, sa, cl, sl] = [Math.cos(a), Math.sin(a), Math.cos(lon), Math.sin(lon)];
    return { up: [ca * cl, ca * sl, sa], east: [-sl, cl, 0], north: [-sa * cl, -sa * sl, ca] };
  };
  const spot = (b, end = 0) => {
    const a = areas[b.areaIndex], q = b.localOffset[end];
    const row = a.row0 + q.y, lon = a.lon0 + q.x * a.cell, f = frame(row, lon), z = q.z * LEVEL_M;
    return { row, lon, z, ...f, p: f.up.map((v) => v * (R + z)) };
  };
  const at = [];
  for (const [i, b] of B.entries()) {
    if (b.index !== i) err(`建筑 ${i} 的 index 为 ${b.index}`);
    for (const k of ['outputObjIdx', 'inputObjIdx']) if (b[k] < -1 || b[k] >= B.length) err(`建筑 ${i} 的 ${k}=${b[k]} 越界`);
    const a = areas[b.areaIndex];
    if (!a) { err(`建筑 ${i} 的区号 ${b.areaIndex} 不存在`); return null; }
    const q = b.localOffset[0];
    if (!isSorter(b) && (q.x < -0.5001 || q.x >= a.size.x - 0.4999 || q.y < -0.5001 || q.y > a.size.y - 0.4999)) err(`建筑 ${i}（${b.itemId}）在区 ${b.areaIndex} 的 (${q.x.toFixed(2)},${q.y.toFixed(2)})，出了这个区`);
    at.push([spot(b, 0), spot(b, 1)]);
  }
  /** 建造盒：照朝向转好，摆到球面上 */
  const solid = (b, turn = 0) => {
    const { row, lon, z } = at[b.index][0], f = frame(row, lon + turn);
    return boxesOf(b).map((q) => {
      const c = [q.x * CELL_M, q.y * CELL_M, R + z + ((q.z0 + q.z1) / 2) * CELL_M];
      return { o: [0, 1, 2].map((i) => f.east[i] * c[0] + f.north[i] * c[1] + f.up[i] * c[2]), axes: [f.east, f.north, f.up], half: [q.hx * CELL_M, q.hy * CELL_M, ((q.z1 - q.z0) / 2) * CELL_M] };
    });
  };
  const turned = (p, t) => [p[0] * Math.cos(t) - p[1] * Math.sin(t), p[0] * Math.sin(t) + p[1] * Math.cos(t), p[2]];
  const turns = around > 1 ? [0, shift, -shift] : [0];
  return { areas, around, at, solid, turned, turns };
}

/** 不伸过块和块的分界，物流站离分界够远 */
export function checkBorders({ areas, at }, solids, st, err) {
  const rows = [areas[0].row0, areas.at(-1).row0 + areas.at(-1).size.y - 1];
  const lines = PLOT_LINES.flatMap((n) => [n + 0.5, -n - 0.5]).filter((n) => n >= rows[0] - 1 && n <= rows[1] + 1);
  for (const line of lines) {
    if (line > rows[0] && line < rows[1]) err('整张跨过了块和块的分界');
    const back = STATION_BACK[rows[0] < 80 ? 'equator' : rows[0] < 180 ? 'high' : 'pole'], off = st && Math.abs(at[st.index][0].row - line) + 0.5;
    if (st && off < back - 1e-6) err(`物流站在离分界第 ${off} 行，要到第 ${back} 行`);
    for (const b of solids) {
      const south = at[b.index][0].row > line, d = Math.abs(at[b.index][0].row - line), need = Math.max(...boxesOf(b).map((q) => q.hy + (south ? -q.y : q.y))); // 朝着分界那一面伸多远
      if (d < need) err(`建筑 ${b.index}（${b.itemId}）伸过了分界`);
      if (b.itemId === EJ && d * CELL_M < 5.29) err(`弹射器 ${b.index} 离分界不到 5.3 m，会挨着隔壁那块的弹射器`);
    }
  }
}
/** 建筑两两撞不撞（连着隔壁那几份），返回每座的盒子 */
export function checkSolids({ at, solid, turned, turns }, solids, err) {
  const boxes = new Map(solids.map((b) => [b.index, turns.map((t) => solid(b, t))]));
  const bySpot = [...solids].sort((a, b) => at[a.index][0].row - at[b.index][0].row);
  bySpot.forEach((a, i) => {
    for (let j = i; j < bySpot.length; j++) {
      const b = bySpot[j];
      if (at[b.index][0].row - at[a.index][0].row > 13) break;
      turns.forEach((t, k) => {
        if (a === b && !k) return;
        const d = len(sub(at[a.index][0].p, turned(at[b.index][0].p, t)));
        if (a.itemId === EJ && b.itemId === EJ && d < 10.6) err(`弹射器 ${a.index} 和 ${b.index} 只隔 ${d.toFixed(2)} m，要 10.6 m`);
        if (POLES[a.itemId] && POLES[b.itemId] && d < 3.5) err(`供电设施 ${a.index} 和 ${b.index} 只隔 ${d.toFixed(2)} m`);
        if (d > (a.itemId === SILO || b.itemId === SILO ? 22 : 16)) return;
        for (const p of boxes.get(a.index)[0]) for (const q of boxes.get(b.index)[k]) if (boxGap(p, q) <= 0) { err(`建筑 ${a.index}（${a.itemId}）和 ${b.index}（${b.itemId}）相撞`); return; }
      });
    }
  });
  return boxes;
}

export function checkRingArray(str) {
  const bp = fromStr(str.trim());
  const B = bp.buildings, errors = [];
  const err = (m) => errors.length < 100 && errors.push(m);
  const done = (stats = {}) => ({ ok: !errors.length, errors, stats });
  const globe = onPlanet(bp, err);
  if (!globe) return done();
  const { areas, around, at, turned, turns } = globe;
  const solids = B.filter((b) => BOXES[b.itemId]), belts = B.filter(isBelt), sorters = B.filter(isSorter);
  const stations = B.filter(isStation), st = stations[0], coaters = B.filter((b) => b.itemId === 2313);
  const poles = B.filter((b) => POLES[b.itemId]);
  const kinds = [...new Set(B.map((b) => b.itemId).filter((id) => SLOTS[id]))];
  if (kinds.length !== 1) { err(kinds.length ? '几种机器混着放了' : '没有机器'); return done(); }
  const kind = kinds[0], machines = B.filter((b) => b.itemId === kind);
  if (stations.length > 1) err(`物流站 ${stations.length} 座（应为 1 座）`);
  for (const b of B) if (Math.abs(at[b.index][0].row) > 249.5) err(`建筑 ${b.index} 压着极点`);

  checkBorders(globe, solids, st, err);
  const boxes = checkSolids(globe, solids, err);

  // ---------- 带子 ----------
  const heads = belts.filter((t) => (st ? t.inputObjIdx === st.index : t.inputObjIdx < 0)), chains = [], on = new Map();
  for (const h of heads) {
    const list = [];
    for (let t = h; t; t = B[t.outputObjIdx]) {
      if (!isBelt(t)) { err(`传送带 ${list.at(-1).index} 接到了非带子 ${t.index}`); break; }
      if (on.has(t.index)) { err(`传送带 ${t.index} 成环`); break; }
      const p = list.at(-1);
      if (p) {
        const d = len(sub(at[p.index][0].p, at[t.index][0].p));
        if (t.inputObjIdx !== p.index) err(`传送带 ${t.index} 的来路不是 ${p.index}`);
        if (d > 2.3) err(`传送带 ${p.index} → ${t.index} 隔 ${d.toFixed(2)} m，最长 2.3 m`);
        if (Math.abs(t.localOffset[0].z - p.localOffset[0].z) > 0.5 + 1e-6) err(`传送带 ${p.index} → ${t.index} 太陡`);
      }
      on.set(t.index, chains.length);
      list.push(t);
    }
    let item = h.parameters?.iconId;
    if (st) {
      const slot = st.parameters.slots[h.inputFromSlot], store = slot?.dir === 1 ? st.parameters.storage[slot.storageIdx - 1] : null;
      item = store?.itemId;
      if (store && !demands(st, store)) err('物流站的原料要设成需求');
      const d = len(sub(at[h.index][0].p, at[st.index][0].p));
      if (d > 4) err(`站口那节带子离站中心 ${d.toFixed(2)} m，超过 4 m`);
    }
    if (!item) err(`传送带 ${h.index} 不知道送什么`);
    chains.push({ list, item });
  }
  if (on.size !== belts.length) err(`有 ${belts.length - on.size} 节带子没有接到入口`);
  const feeds = chains.filter((c) => !PRO.includes(c.item)), feed = feeds[0], pros = chains.filter((c) => PRO.includes(c.item));
  if (feeds.length !== 1 || pros.length !== coaters.length) err('供料带数量不对');
  if (!feed) return done();
  const spray = coaters.length ? PRO.indexOf(pros[0]?.item) : 0;
  const G = GENS[kind], per = G ? (G.fuels.includes(feed.item) ? perUnit(kind, feed.item, Math.max(0, spray)).fuelPerMin : 0) : (kind === SILO ? 5 : 20) * SPRAY[Math.max(0, spray)].speed;
  if (G ? !per : feed.item !== (kind === SILO ? 1503 : 1501)) err(`送的 ${feed.item} 这种机器用不了`);
  const speed = Math.min(...feed.list.map((b) => [0, 360, 720, 1800][b.itemId - 2000])) * (st?.parameters.pilerCount || 1);
  if (machines.length * per > speed + 1e-6) err(`传送带运力不足：要 ${machines.length * per}，运得过来 ${speed}`);
  // 压没压建筑、有没有挨得太近的两节（不是前后接着的）
  const portNear = new Set(chains.flatMap((c) => c.list.slice(0, 3).map((b) => b.index)));
  const ball = 0.23, bucket = new Map(), cube = (p) => p.map((v) => Math.floor(v / 2));
  for (const t of belts) {
    const p = at[t.index][0].up.map((v) => v * (R + at[t.index][0].z + 0.2));
    for (const s of solids) {
      if (isStation(s) && portNear.has(t.index)) continue;
      if (Math.abs(at[s.index][0].row - at[t.index][0].row) > 9 || POLES[s.itemId]?.[0] > 1e9) continue;
      turns.forEach((_, k) => {
        for (const q of boxes.get(s.index)[k]) {
          const v = sub(p, q.o), out = q.axes.map((x, i) => Math.max(0, Math.abs(dot(v, x)) - q.half[i]));
          if (len(out) < ball) { err(`传送带 ${t.index} 压在建筑 ${s.index}（${s.itemId}）上`); return; }
        }
      });
    }
    const key = cube(p);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) for (const [o, q] of bucket.get(`${key[0] + i},${key[1] + j},${key[2] + k}`) ?? []) {
      if (len(sub(p, q)) < 0.7 && t.inputObjIdx !== o.index && t.outputObjIdx !== o.index) err(`传送带 ${t.index} 和 ${o.index} 挨在一起`);
    }
    const k = key.join();
    (bucket.get(k) ?? bucket.set(k, []).get(k)).push([t, p]);
  }

  // ---------- 分拣器 ----------
  const yawAxis = (f, yaw) => { const a = (yaw * Math.PI) / 180; return [0, 1, 2].map((i) => f.north[i] * Math.cos(a) + f.east[i] * Math.sin(a)); };
  /** 机器 e 的几号口在球面上哪里 */
  const slotSpot = (e, slot) => {
    const s = SLOTS[kind][slot];
    if (!s) return null;
    const a = (e.yaw[0] * Math.PI) / 180, f = at[e.index][0];
    const x = (s[0] * Math.cos(a) + s[1] * Math.sin(a)) * CELL_M, y = (-s[0] * Math.sin(a) + s[1] * Math.cos(a)) * CELL_M;
    const q = [0, 1, 2].map((i) => f.p[i] + f.east[i] * x + f.north[i] * y), k = len(f.p) / len(q);
    return q.map((v) => v * k); // 贴着地面量：发射井的口离中心 4.9 米，平着伸出去比球面高 6 厘米
  };
  const fedBy = new Map(machines.map((m) => [m.index, []])), arms = [];
  for (const s of sorters) {
    const [a, b] = at[s.index], src = B[s.inputObjIdx], dst = B[s.outputObjIdx];
    if (dst?.itemId !== kind) { err(`分拣器 ${s.index} 没送进机器`); continue; }
    const slot = slotSpot(dst, s.outputToSlot);
    if (!slot || len(sub(slot, b.p)) > 0.03) err(`分拣器 ${s.index} 没对准机器 ${dst.index} 的 ${s.outputToSlot} 号口${slot ? `，差 ${len(sub(slot, b.p)).toFixed(2)} m` : ''}`);
    if (isBelt(src)) {
      if (on.get(src.index) !== chains.indexOf(feed)) err(`分拣器 ${s.index} 不是从送料带上取料`);
      const v = sub(a.p, at[src.index][0].p), dir = yawAxis(at[src.index][0], src.yaw[0]);
      const along = Math.abs(dot(v, dir)), aside = Math.sqrt(Math.max(0, dot(v, v) - along * along));
      if (aside > 0.1 || along > 1.05) err(`分拣器 ${s.index} 取料那头离带子 ${src.index} ${len(v).toFixed(2)} m`);
      const flow = Math.abs(dot(dir, yawAxis(a, s.yaw[0])));
      if (flow > 0.3) err(`分拣器 ${s.index} 顺着带子取料`);
    } else if (src?.itemId === kind) {
      const from = slotSpot(src, s.inputFromSlot);
      if (!from || len(sub(from, a.p)) > 0.03) err(`分拣器 ${s.index} 没对准上一台 ${src.index} 的 ${s.inputFromSlot} 号口`);
    } else err(`分拣器 ${s.index} 没有取料的地方`);
    const v = sub(b.p, a.p), d = len(v), dir = v.map((x) => x / d);
    for (const [f, yaw] of [[a, s.yaw[0]], [b, s.yaw[1]]]) {
      const c = dot(dir, yawAxis(f, yaw));
      if (c < Math.cos((14 * Math.PI) / 180)) err(`分拣器 ${s.index} 斜了 ${((Math.acos(Math.min(1, c)) * 180) / Math.PI).toFixed(0)}°，最多 14°`);
    }
    // 跨几格：南北按行，东西按当地的格
    const cells = BANDS.find((q) => Math.abs((a.row + b.row) / 2) <= q.hi + 0.5).cells;
    const n = Math.hypot(b.row - a.row, ((b.lon - a.lon) / TAU) * cells), step = Math.max(1, Math.min(3, Math.round(n)));
    if (n < 0.88 || n > 3.499) err(`分拣器 ${s.index} 跨 ${n.toFixed(2)} 格，要 0.88~3.499`);
    if (s.parameters?.length !== step && !(s.parameters?.length === 1 && n < 1.7)) err(`分拣器 ${s.index} 长度写 ${s.parameters?.length}，两头隔 ${n.toFixed(2)} 格`);
    fedBy.get(dst.index).push({ s, src, speed: SORTER_SPEED[s.itemId][step] });
    // 碰撞盒：接带子那头往外伸 0.315 m，接机器那头缩进 0.385 m，半宽 0.26 m
    const [e0, e1] = [isBelt(src) ? 0.315 : -0.385, -0.385], up = a.up, side = [dir[1] * up[2] - dir[2] * up[1], dir[2] * up[0] - dir[0] * up[2], dir[0] * up[1] - dir[1] * up[0]];
    const mid = [0, 1, 2].map((i) => (a.p[i] + b.p[i]) / 2 + (dir[i] * (e1 - e0)) / 2);
    arms.push({ s, row: a.row, box: { o: mid, axes: [dir, side, up], half: [(d + e0 + e1) / 2, 0.26, 0.2] } });
  }
  arms.sort((a, b) => a.row - b.row);
  arms.forEach((a, i) => {
    for (let j = i + 1; j < arms.length && arms[j].row - a.row < 8; j++) for (const t of turns) {
      const b = arms[j].box, q = t ? { ...b, o: turned(b.o, t), axes: b.axes.map((x) => turned(x, t)) } : b;
      if (len(sub(a.box.o, q.o)) < 8 && boxGap(a.box, q) <= 0) err(`分拣器 ${a.s.index} 和 ${arms[j].s.index} 相撞`);
    }
  });
  // 每台都有料：顺着链往下，每个分拣器搬它后面那几台烧的
  const next = new Map();
  for (const [m, list] of fedBy) {
    if (!list.length) { err(`机器 ${m} 没有分拣器喂`); continue; }
    if (feed.item && list.every(({ s }) => s.filterId && s.filterId !== feed.item)) err(`机器 ${m} 的分拣器过滤掉了原料`);
    const src = new Set(list.map((x) => (isBelt(x.src) ? 'belt' : x.src?.index)));
    if (src.size !== 1) err(`机器 ${m} 的几个分拣器不是从同一处取料`);
    const [from] = src;
    if (from !== 'belt') next.set(from, m);
  }
  const load = (m, seen = 0) => (m == null || seen > 20 ? 0 : per + load(next.get(m), seen + 1));
  for (const [m, list] of fedBy) if (list.length && list.reduce((v, x) => v + x.speed, 0) < load(m) - 1e-6) err(`机器 ${m} 的分拣器太慢`);

  // ---------- 喷涂机 ----------
  for (const c of coaters) {
    const near = feed.list.findIndex((b) => b.areaIndex === c.areaIndex && Math.hypot(b.localOffset[0].x - c.localOffset[0].x, b.localOffset[0].y - c.localOffset[0].y) < 0.01);
    const run = near < 2 ? [] : feed.list.slice(near - 2, near + 3);
    if (run.length !== 5 || run.some((b) => b.yaw[0] !== c.yaw[0] || b.localOffset[0].z)) { err(`喷涂机 ${c.index} 前后两格不是顺着它的地面直带`); continue; }
    if (sorters.some((s) => run.slice(1).some((b) => b.index === s.inputObjIdx))) err(`喷涂机 ${c.index} 压着的地方有分拣器取料`);
    const back = run[1].localOffset[0], pro = pros[0]?.list.at(-1);
    if (!pro || Math.hypot(pro.localOffset[0].x - back.x, pro.localOffset[0].y - back.y) > 0.01 || pro.areaIndex !== c.areaIndex || Math.abs(pro.localOffset[0].z - 1) > 0.01) err(`喷涂机 ${c.index} 背后第 1 层没有增产剂带`);
  }

  // ---------- 供电 ----------
  if (poles.length) {
    const lit = (p) => poles.some((q) => len(sub(at[q.index][0].p, p)) <= POLES[q.itemId][0]);
    if (!G) for (const m of machines) if (!lit(at[m.index][0].p)) err(`机器 ${m.index} 不在供电范围内`);
    for (const s of sorters) if (!lit(at[s.index][0].p)) err(`分拣器 ${s.index} 不在供电范围内`);
    if (!G || poles.some((q) => q.itemId === 2212 || q.itemId === 2201)) for (const s of [...stations, ...coaters]) if (!lit(at[s.index][0].p)) err(`${isStation(s) ? '物流站' : '喷涂机'}不在供电范围内`);
    const left = new Set(poles.slice(1)), todo = [poles[0]];
    while (todo.length) { const a = todo.pop(); for (const b of left) if (len(sub(at[a.index][0].p, at[b.index][0].p)) <= Math.max(POLES[a.itemId][1], POLES[b.itemId][1])) { left.delete(b); todo.push(b); } }
    if (left.size) err(`供电设施没连成一张网，有 ${left.size} 座够不着`);
  }
  return done({ machines: machines.length, belts: belts.length, poles: poles.length, around, ejectors: machines.length, bands: areas.map((a) => a.band), top: Math.max(...machines.map((m) => at[m.index][0].row)) });
}
