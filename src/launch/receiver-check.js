// 射线接收站阵列、能量枢纽阵列的独立检查：只读蓝图字符串，不用生成器的任何中间结果。两种阵列结构一样（checkFedArray，按 FED 里各自那一份查）：
//   物流站一个口送料（射线接收站：引力透镜；能量枢纽：蓄电器（满）），站里设成需求；一个口收产物（临界光子；空的蓄电器），站里设成供应。
//   从送料的口顺着带子走，经过四向分流器分叉，每一支要么插进一台机器，要么断在分流器口外；每台机器正好一个口进料、另一个口出产物，
//   插口那节带子的位置照原图（射线接收站朝向 0：北口 0 号、南口 1 号，离中心 1.1209 格，「修复版全球锅盖6w」；能量枢纽：北 0、东 1、南 2、西 3，
//   离中心 2 格，「360 MW 枢纽启动阵列」）。产物从机器顺着带子走（只经过带子，不经过分流器），最后进站收产物的那个口。
//   送料网、产物网、增产剂带不共用一节带子，所有带子都在这三张网里。相邻两节带子水平相距 0.8~1.0047 格（贴着建筑那几节照原图不是整格，
//   锅盖里接收站出光子那截有一步 1.9953 → 3 是 1.0047）、高差不超过半层。机器要设对（接收站出临界光子，能量枢纽放电）、朝向 0。
// 碰撞：同 check.js（建造盒两两相交、东西向在赤道和这张图能贴到的最窄格宽各查一次、带子按 0.23 m 的球；盒子见 check.js 的 BOXES）。
//   带子接着的建筑（物流站、机器、分流器）前后 3 节以内的带子不算撞它（游戏里接口那几节不判，同 check.js 的站口）。
// 并带：并进同一节带子的几条要各占一个进口（1~3 号），同号的贴图时只连得上一条（游戏 PlanetFactory.WriteObjectConn 先清口；
//   用户贴过同号的射线接收站阵列，光子带断开）。
// 运量：产物不能叠（机器一个一个往外放），进站那条带每分钟要运 台数 × 每台每分钟几个，不能超过带速（射线接收站 12 × 透镜喷的增产剂加速，能量枢纽 6）。
// 喷涂机、供电同 check.js：喷涂机骑在送料带的地面直段上、背后那格上方第 1 层有增产剂带；物流站、喷涂机、全息信标在供电范围内，
// 供电设施连得上、相距 ≥ 3.5 m。全息信标（生成器加的）可以在外框外面，碰撞照 check.js 的盒子查。
import { fromStr } from '../vendor/codec/parser.js';
import { powerReach } from '../rules/power.js';
import { checkMonitors, monitorScale } from '../emit/monitor.js';
import { narrowestEW } from '../gamedata.js';
import { demands, powerDistance, BOXES, boxesOf, beltZ, BELT_R, NODE_GAP, HEAD, isBelt, isStation } from './check.js';

const SPLITTER = 2020;
const COATER = 2313;
const SUB = 2212;
const TESLA = 2201;
const BEACON = 2401;
const PRO = { 1141: 1.25, 1142: 1.5, 1143: 2 }; // 料喷了增产剂：射线接收站产量乘几
const BELT_RATE = { 2001: 360, 2002: 720, 2003: 1800 };
const SPLIT_D = 0.1987;
const STEP_MAX = 1.0047 + 1e-4;

/** 两种阵列各查什么：unit 机器、feed 送的料、out 产物、ports 朝向 0 时各口相对中心的位置、perMin 每台每分钟出几个产物、unitOk 机器设没设对 */
export const FED = {
  receiver: {
    unit: 2208, unitName: '射线接收站', feed: 1209, feedName: '引力透镜', feedNet: '透镜网', out: 1208, outName: '临界光子', outNet: '光子网',
    ports: { 0: [0, 1.1209], 1: [0, -1.1209] },
    perMin: (proItem) => 12 * (PRO[proItem] ?? 1),
    unitOk: (b) => (b.parameters?.productId === 1208 ? null : `射线接收站 ${b.index} 没设成出临界光子`),
  },
  exchanger: {
    unit: 2209, unitName: '能量枢纽', feed: 2207, feedName: '蓄电器（满）', feedNet: '满蓄电器带', out: 2206, outName: '蓄电器', outNet: '空蓄电器带',
    ports: { 0: [0, 2], 1: [2, 0], 2: [0, -2], 3: [-2, 0] },
    perMin: (proItem) => 6 * (PRO[proItem] ?? 1), // 放电越快，收走的空蓄电器越多
    nodeLink: 15.5 / 1.2566, // 能量枢纽自己是电线杆：连接长度 15.5 m（游戏数据），两座电线杆隔得比两者里长的那个连接长度近就连上
    unitOk: (b) => (b.parameters?.mode === -1 ? null : `能量枢纽 ${b.index} 没设成放电`),
  },
};

export const checkReceiverArray = (str, opts) => checkFedArray(str, FED.receiver, opts);
export const checkExchangerArray = (str, opts) => checkFedArray(str, FED.exchanger, opts);

export function checkFedArray(str, cfg, { narrow = null, zone = null } = {}) {
  const bp = fromStr(str.trim());
  narrow ??= narrowestEW(bp.dragBoxSize.y);
  const B = bp.buildings;
  const errors = [];
  const err = (m) => errors.length < 100 && errors.push(m);
  checkMonitors(bp, err, { ...monitorScale(bp, 0, zone), ew: narrow });
  const P = (b) => b.localOffset[0];
  const U = cfg.unitName;
  B.forEach((b, i) => {
    if (b.index !== i) err(`建筑 ${i} 的 index 为 ${b.index}`);
    for (const k of ['outputObjIdx', 'inputObjIdx']) if (b[k] < -1 || b[k] >= B.length) err(`建筑 ${i} 的 ${k}=${b[k]} 越界`);
    const p = P(b);
    if (b.itemId !== BEACON && (p.x < 0 || p.y < 0 || p.x >= bp.dragBoxSize.x || p.y >= bp.dragBoxSize.y)) err(`建筑 ${i} 在 (${p.x},${p.y})，超出 ${bp.dragBoxSize.x}×${bp.dragBoxSize.y}`);
  });
  const of = (f) => B.filter(f);
  const belts = of(isBelt);
  const units = of((b) => b.itemId === cfg.unit);
  const splitters = of((b) => b.itemId === SPLITTER);
  const stations = of(isStation);
  if (stations.length > 1) err(`物流站 ${stations.length} 座（应为 1 座）`);
  const st = stations[0];
  const storage = st?.parameters?.storage ?? [];
  const slotItem = (slot, dir) => {
    const s = st?.parameters?.slots?.[slot];
    return s?.dir === dir ? storage[s.storageIdx - 1]?.itemId ?? null : null;
  };
  const feedSt = storage.find((s) => s.itemId === cfg.feed);
  const outSt = storage.find((s) => s.itemId === cfg.out);
  if (st && (!feedSt || feedSt.localRole !== 2)) err(`物流站里的${cfg.feedName}要设成需求`);
  if (st && (!outSt || outSt.localRole !== 1)) err(`物流站里的${cfg.outName}要设成供应`);
  for (const r of units) {
    const bad = cfg.unitOk(r);
    if (bad) err(bad);
    if (Math.round(r.yaw[0]) % 360 !== 0) err(`${U} ${r.index} 朝向 ${r.yaw[0]}（应为 0）`);
  }

  // ---------- 带子网 ----------
  const NAME = { feed: cfg.feedNet, out: cfg.outNet, pro: '增产剂带' };
  const net = new Map(); // 带子 → 'feed' | 'out' | 'pro'
  const mark = (t, kind) => {
    const was = net.get(t.index);
    if (was && was !== kind) err(`传送带 ${t.index} 既在${NAME[was]}上又在${NAME[kind]}上`);
    net.set(t.index, kind);
  };
  const outsOf = new Map(); // 建筑 → 从它出来的带子
  for (const t of belts) if (t.inputObjIdx >= 0 && !isBelt(B[t.inputObjIdx])) {
    if (!outsOf.has(t.inputObjIdx)) outsOf.set(t.inputObjIdx, []);
    outsOf.get(t.inputObjIdx).push(t);
  }
  const step = (t, n) => {
    const flat = Math.hypot(P(n).x - P(t).x, P(n).y - P(t).y);
    const dz = Math.abs(P(n).z - P(t).z);
    if (flat < 0.8 - 1e-6 || flat > STEP_MAX || dz > 0.5 + 1e-6) err(`传送带 ${t.index} → ${n.index} 水平相距 ${flat.toFixed(3)} 格、高差 ${dz.toFixed(2)} 层`);
  };
  /** 带子接进（接出）建筑 e 的 slot 口：插口位置对不对 */
  const portOk = (t, e, slot) => {
    const dx = P(t).x - P(e).x;
    const dy = P(t).y - P(e).y;
    if (e.itemId === cfg.unit) {
      const want = cfg.ports[slot];
      if (!want || Math.abs(dx - want[0]) > 0.01 || Math.abs(dy - want[1]) > 0.01) err(`传送带 ${t.index} 接${U} ${e.index} 的 ${slot} 号口，位置 (${dx.toFixed(3)}, ${dy.toFixed(3)}) 不对`);
    } else if (e.itemId === SPLITTER) {
      const want = [[0, SPLIT_D], [SPLIT_D, 0], [0, -SPLIT_D], [-SPLIT_D, 0]][slot];
      if (!want || Math.abs(dx - want[0]) > 0.01 || Math.abs(dy - want[1]) > 0.01) err(`传送带 ${t.index} 接分流器 ${e.index} 的 ${slot} 号口，位置 (${dx.toFixed(3)}, ${dy.toFixed(3)}) 不对`);
    }
  };
  const feedIn = new Map(); // 机器 → 进料的口
  const outFrom = new Map();
  const input = (t) => t.inputObjIdx === (st?.index ?? -1) ? (st ? slotItem(t.inputFromSlot, 1) : t.parameters?.iconId) : null;
  const feedPorts = belts.filter((t) => input(t) === cfg.feed);
  if (feedPorts.length !== 1) err(`物流站送${cfg.feedName}的口 ${feedPorts.length} 个（应为 1 个）`);
  const outPorts = belts.filter((t) => st ? t.outputObjIdx === st.index : t.outputObjIdx < 0 && t.parameters?.iconId === cfg.out);
  // 送料网：从站口走，遇分流器分叉
  const todo = [...feedPorts];
  const seenSplit = new Set();
  while (todo.length) {
    let t = todo.pop();
    for (let guard = 0; t && guard < 100000; guard++) {
      if (net.get(t.index) === 'feed') { err(`${cfg.feedNet}在传送带 ${t.index} 成环或汇合`); break; }
      mark(t, 'feed');
      if (t.outputObjIdx < 0) break;
      const n = B[t.outputObjIdx];
      if (isBelt(n)) {
        step(t, n);
        t = n;
        continue;
      }
      if (n.itemId === SPLITTER) {
        portOk(t, n, t.outputToSlot);
        if (!seenSplit.has(n.index)) {
          seenSplit.add(n.index);
          for (const o of outsOf.get(n.index) ?? []) {
            portOk(o, n, o.inputFromSlot);
            todo.push(o);
          }
        }
      } else if (n.itemId === cfg.unit) {
        portOk(t, n, t.outputToSlot);
        if (feedIn.has(n.index)) err(`${U} ${n.index} 有两处进${cfg.feedName}`);
        feedIn.set(n.index, t.outputToSlot);
      } else err(`${cfg.feedNet}的传送带 ${t.index} 接到了 ${n.itemName ?? n.itemId}`);
      break;
    }
  }
  for (const s of splitters) if (!seenSplit.has(s.index)) err(`分流器 ${s.index} 不在${cfg.feedNet}上`);
  // 产物网：每台机器出产物的口顺着带子走进站
  for (const r of units) {
    const outs = outsOf.get(r.index) ?? [];
    if (outs.length !== 1) { err(`${U} ${r.index} 有 ${outs.length} 处出${cfg.outName}的带子（应为 1 处）`); continue; }
    const head = outs[0];
    portOk(head, r, head.inputFromSlot);
    outFrom.set(r.index, head.inputFromSlot);
    const path = new Set();
    for (let t = head, guard = 0; t && guard < 100000; guard++) {
      if (path.has(t.index)) { err('产物带成环'); break; }
      path.add(t.index);
      if (net.get(t.index) === 'out') break; // 并进别人已经走通的产物带
      mark(t, 'out');
      if (!st && outPorts.includes(t)) break;
      if (t.outputObjIdx < 0) { err(`${U} ${r.index} 的${cfg.outName}带在 ${t.index} 断头`); break; }
      const n = B[t.outputObjIdx];
      if (isBelt(n)) {
        step(t, n);
        t = n;
        continue;
      }
      if (!(n === st && slotItem(t.outputToSlot, 2) === cfg.out)) err(`${U} ${r.index} 的${cfg.outName}带接到了 ${n.itemName ?? n.itemId}（${t.outputToSlot} 号口），没进站收${cfg.outName}的口`);
      break;
    }
  }
  for (const r of units) {
    const a = feedIn.get(r.index);
    const b = outFrom.get(r.index);
    if (a == null) err(`${U} ${r.index} 没有${cfg.feedName}进来`);
    if (a != null && a === b) err(`${U} ${r.index} 进${cfg.feedName}、出${cfg.outName}用了同一个口`);
  }
  // 增产剂带
  const proPorts = belts.filter((t) => PRO[input(t)]);
  for (const head of proPorts) {
    for (let t = head, guard = 0; t && guard < 1000; guard++) {
      mark(t, 'pro');
      if (t.outputObjIdx < 0) break;
      const n = B[t.outputObjIdx];
      if (!isBelt(n)) { err(`增产剂带 ${t.index} 接到了非带子`); break; }
      step(t, n);
      t = n;
    }
  }
  // 并带：并进同一节带子的几条，各占一个进口（1~3 号）
  const feedSlots = new Map();
  for (const t of belts) if (t.outputObjIdx >= 0 && isBelt(B[t.outputObjIdx])) {
    const k = t.outputObjIdx;
    if (!feedSlots.has(k)) feedSlots.set(k, new Map());
    const m = feedSlots.get(k);
    if (t.outputToSlot < 1 || t.outputToSlot > 3) err(`传送带 ${t.index} 接进传送带 ${k} 的 ${t.outputToSlot} 号口（带子的进口是 1~3 号）`);
    if (m.has(t.outputToSlot)) err(`传送带 ${m.get(t.outputToSlot)} 和 ${t.index} 都接进传送带 ${k} 的 ${t.outputToSlot} 号口，贴的时候只连得上一条`);
    m.set(t.outputToSlot, t.index);
  }
  const stray = belts.filter((t) => !net.has(t.index));
  if (stray.length) err(`有 ${stray.length} 节带子不在${cfg.feedNet}、${cfg.outNet}、增产剂带上（比如 ${stray[0].index}）`);
  const at = new Map();
  for (const t of belts) {
    const k = `${P(t).x.toFixed(3)},${P(t).y.toFixed(3)},${Math.round(P(t).z * 2)}`;
    if (at.has(k)) err(`传送带 ${at.get(k)} 和 ${t.index} 重叠于 ${k}`);
    at.set(k, t.index);
  }

  // ---------- 运量 ----------
  const coaters = of((b) => b.itemId === COATER);
  if (proPorts.length !== coaters.length) err('增产剂带数量不对');
  const proItem = proPorts.length ? input(proPorts[0]) : null;
  if (!st && outPorts.some((t) => net.get(t.index) !== 'out')) err('产物带没有接到出口');
  const per = cfg.perMin(proItem);
  // 汇流后每一节都要送走全部产物，不能只看进站那一节。这两种图的收集带全程同档。
  if (belts.some((t) => net.get(t.index) === 'out' && BELT_RATE[t.itemId] < units.length * per - 1e-9)) err('传送带运力不足');
  for (const t of outPorts) {
    const rate = BELT_RATE[t.itemId] ?? 0;
    if (units.length * per > rate + 1e-9) err(`${cfg.outName}每分钟 ${units.length * per} 个，进站那条带只运得了 ${rate} 个`);
  }
  if (outPorts.length !== 1) err(`进物流站的${cfg.outName}带 ${outPorts.length} 条（应为 1 条）`);

  // ---------- 碰撞 ----------
  // 带子接着的建筑前后 3 节不算撞它
  const prevOf = new Map();
  for (const t of belts) if (t.outputObjIdx >= 0 && isBelt(B[t.outputObjIdx])) {
    const n = t.outputObjIdx;
    if (!prevOf.has(n)) prevOf.set(n, []);
    prevOf.get(n).push(t);
  }
  const exempt = new Set();
  for (const t of belts) {
    if (t.outputObjIdx >= 0 && !isBelt(B[t.outputObjIdx])) {
      const walk = [t];
      for (let d = 0; d < 2; d++) walk.push(...walk.splice(0).flatMap((x) => [x, ...(prevOf.get(x.index) ?? [])]));
      for (const x of walk) exempt.add(`${t.outputObjIdx}:${x.index}`);
    }
    if (t.inputObjIdx >= 0 && !isBelt(B[t.inputObjIdx])) {
      let x = t;
      for (let d = 0; d < 3 && x; d++) {
        exempt.add(`${t.inputObjIdx}:${x.index}`);
        x = x.outputObjIdx >= 0 && isBelt(B[x.outputObjIdx]) ? B[x.outputObjIdx] : null;
      }
    }
  }
  const solids = of((b) => BOXES[b.itemId]);
  for (const ratio of [1, narrow]) {
    const tag = ratio === 1 ? '赤道' : `格宽 ${+ratio.toFixed(3)}`;
    for (let i = 0; i < solids.length; i++) {
      const a = solids[i];
      for (let j = i + 1; j < solids.length; j++) {
        const b = solids[j];
        if (Math.abs(P(a).x - P(b).x) * ratio > 14 || Math.abs(P(a).y - P(b).y) > 14) continue;
        const hit = boxesOf(a).some((p) => boxesOf(b).some((q) =>
          Math.abs((P(a).x - P(b).x) * ratio + p.x - q.x) < p.hx + q.hx && Math.abs(P(a).y + p.y - P(b).y - q.y) < p.hy + q.hy && p.z0 < q.z1 && q.z0 < p.z1));
        if (hit) err(`${tag}：建筑 ${a.index}（${a.itemId}）和 ${b.index}（${b.itemId}）相撞`);
      }
      for (const t of belts) {
        if (exempt.has(`${a.index}:${t.index}`)) continue;
        if (Math.abs(P(a).x - P(t).x) * ratio > 8 || Math.abs(P(a).y - P(t).y) > 8) continue;
        const z = beltZ(t);
        const hit = boxesOf(a).some((p) =>
          Math.abs((P(a).x - P(t).x) * ratio + p.x) < p.hx + BELT_R && Math.abs(P(a).y + p.y - P(t).y) < p.hy + BELT_R && p.z0 < z + BELT_R && z - BELT_R < p.z1);
        if (hit) err(`${tag}：传送带 ${t.index} (${P(t).x},${P(t).y}) 压在建筑 ${a.index}（${a.itemId}）上`);
      }
    }
  }

  // ---------- 喷涂机 ----------
  const feedAt = new Map(belts.filter((t) => net.get(t.index) === 'feed').map((b) => [`${Math.round(P(b).x)},${Math.round(P(b).y)}`, b]));
  for (const c of coaters) {
    const cx = Math.round(P(c).x);
    const cy = Math.round(P(c).y);
    const dir = HEAD[Math.round(((c.yaw[0] % 360) + 360) % 360)];
    if (!dir) { err(`喷涂机 ${c.index} 朝向 ${c.yaw[0]} 不是正东南西北`); continue; }
    for (let k = -2; k <= 2; k++) {
      const b = feedAt.get(`${cx + dir[0] * k},${cy + dir[1] * k}`);
      if (!b || Math.abs(P(b).z) > 0.01 || Math.round(b.yaw[0]) % 360 !== Math.round(c.yaw[0]) % 360) {
        err(`喷涂机 ${c.index} 前后两格内的${cfg.feedName}带不是顺着它的地面直带（第 ${k} 格）`);
        break;
      }
    }
    const ix = cx - dir[0];
    const iy = cy - dir[1];
    const pro = belts.find((b) => Math.round(P(b).x) === ix && Math.round(P(b).y) === iy && Math.abs(P(b).z - 1) < 0.01);
    if (!pro || pro.outputObjIdx !== -1 || net.get(pro.index) !== 'pro') err(`喷涂机 ${c.index} 背后那格 (${ix},${iy}) 上方第 1 层没有增产剂带`);
    const proSlot = storage.find((x) => PRO[x.itemId]);
    if (st && !demands(st, proSlot)) err('物流站里的增产剂要设成需求');
  }

  // ---------- 供电 ----------
  // 机器自己是电线杆的（能量枢纽）：机器和电力感应塔（卫星配电站）连成一张网，两座隔得比两者里长的那个连接长度近就连上（PowerSystem）
  const subs = of((b) => b.itemId === SUB);
  const towers = of((b) => b.itemId === TESLA);
  if (subs.length && towers.length) err('卫星配电站和电力感应塔混着放了');
  const nodes = subs.length ? subs : towers;
  const dist = powerDistance(bp, zone);
  if (nodes.length) {
    const { cover, link } = powerReach(subs.length ? 'substation' : 'tesla');
    const near = (p) => nodes.some((q) => dist(P(q), p) <= cover);
    for (const c of coaters) if (!near(P(c))) err(`喷涂机 ${c.index} 不在供电范围内`);
    for (const c of of((b) => b.itemId === BEACON)) if (!near(P(c))) err(`全息信标 ${c.index} 不在供电范围内`);
    if (st && !near(P(st))) err('物流站不在供电范围内');
    const reached = new Set([nodes[0].index]);
    for (let grew = true; grew; ) {
      grew = false;
      for (const q of nodes) {
        if (reached.has(q.index)) continue;
        if (nodes.some((r) => reached.has(r.index) && dist(P(q), P(r)) <= link)) {
          reached.add(q.index);
          grew = true;
        }
      }
    }
    if (reached.size !== nodes.length && !cfg.nodeLink) err(`供电设施有 ${nodes.length - reached.size} 座和其余的连不上`);
    for (const ratio of [1, narrow]) for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
      const a = P(nodes[i]), b = P(nodes[j]);
      if (Math.hypot((a.x - b.x) * ratio, a.y - b.y) < NODE_GAP) err(`${ratio === 1 ? '赤道' : `格宽 ${+ratio.toFixed(3)}`}：供电设施 ${nodes[i].index} 和 ${nodes[j].index} 离得不到 3.5 m`);
    }
  }

  if (cfg.nodeLink) {
    const tl = nodes.length ? powerReach(subs.length ? 'substation' : 'tesla').link : 0;
    const all = [...units.map((b) => ({ b, link: cfg.nodeLink })), ...nodes.map((b) => ({ b, link: tl }))];
    const reached = new Set(all.length ? [0] : []);
    for (let grew = true; grew; ) {
      grew = false;
      all.forEach((q, i) => {
        if (reached.has(i)) return;
        if ([...reached].some((j) => dist(P(q.b), P(all[j].b)) <= Math.max(q.link, all[j].link))) {
          reached.add(i);
          grew = true;
        }
      });
    }
    if (reached.size !== all.length) err(`${U}和供电设施有 ${all.length - reached.size} 座和其余的连不上（${U}自己就是电线杆）`);
  }

  return { ok: errors.length === 0, errors, stats: { buildings: B.length, monitors: B.filter((b) => b.itemId === 2030).length, units: units.length, receivers: units.length, splitters: splitters.length, belts: belts.length, outPerMin: units.length * per, photonPerMin: units.length * per, substations: subs.length, towers: towers.length, coaters: coaters.length } };
}
