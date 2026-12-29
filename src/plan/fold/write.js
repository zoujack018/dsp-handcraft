// 写回蓝图：别的建筑照抄原图、换位置，带子按新走的格子重写
import { labelSpray } from '../../emit/blueprint.js';
import { armSkew, CELL_M, LEVEL_M, slotDepth, slotPoint, slotSlip, widestEW } from '../../gamedata.js';
import { coaterYaw } from '../../rules/coater.js';
import { toStr } from '../../vendor/codec/parser.js';

const PILE_SHIFT = 0.199;
const FAN_SNAP = 0.2; // 接四向分流器的那节离它中心几格
const ARM_AT_HALF = 0.4; // 分拣器接 0.5 层的带，那头的高度写 0.4（实测能贴，第 97 条）
const ARM_LOWER = 0.3; // 写 0.4 会歪过头的写这么高
const ARM_SKEW = 23.5; // 最多歪几度（游戏的上限是 24）
const yawOf = (dx, dy) => (dx > 0 ? 90 : dx < 0 ? 270 : dy > 0 ? 0 : 180);
const at = (x, y, z) => [{ x, y, z }, { x, y, z }];

/** site 是走通了的工地（build.js），cells、slots 见 chainCells，nodes 是配电站的中心，x 图从哪列到哪列（收口以后左右可能多几列）。返回 { str, w, h } */
export function write(P, site, { cells, slots }, nodes, x = [0, P.W - 1]) {
  const { B, bp } = P;
  const { V } = site;
  const out = [];
  const newIndex = new Map(); // 原图编号 → 新编号
  const add = (b, old = null) => {
    b.index = out.length;
    out.push(b);
    if (old != null) newIndex.set(old, b.index);
    return b;
  };
  const copy = (b, x, y, z) => Object.assign(structuredClone(b), { localOffset: at(x, y, z) });
  const heightOf = (b) => b.localOffset[0].z;

  const centerOf = new Map(); // 工厂 → 新的中心
  for (const r of P.rows)
    for (const m of r.machines) {
      const cy = V.cy[r.r];
      centerOf.set(m.id, [m.cx, cy]);
      for (const i of m.stack) add(copy(B[i], m.cx, cy, heightOf(B[i])), i);
    }
  P.stationB.forEach((b, k) => add(copy(b, site.stations[k].x, site.stations[k].y, heightOf(b)), b.index));
  const [power] = P.powerB;
  for (const n of nodes) add(Object.assign(copy(power, n.x, n.y, heightOf(power)), { inputObjIdx: -1, outputObjIdx: -1 }));

  // 带子。端头的标签照抄；站口换了位置的，站里那个口的设置跟着换过去
  const beltAt = new Map(); // `链:x,y,高度` → 那节带
  const movedPorts = P.stationB.map(() => new Map()); // 每座站：原来的口 → 现在的口
  const useStation = (p, now) => {
    movedPorts[p.st].set(p.slot, now);
    return newIndex.get(P.stationB[p.st].index);
  };
  P.chains.forEach((ch, chain) => {
    const head = B[ch.head];
    const tail = B[ch.tail];
    const path = cells[chain];
    if (!path.length) {
      // 喂的喷涂机全并到别的增产剂带上去了，这条不要了，站上那个口也关掉
      if (ch.parts[0].st != null) movedPorts[ch.parts[0].st].set(ch.parts[0].slot, null);
      return;
    }
    const belts = path.map(([x, y, z]) => add(Object.assign(copy(head, x, y, z), { parameters: null, outputObjIdx: -1, inputObjIdx: -1, outputToSlot: 1, inputFromSlot: 0 })));
    belts.forEach((b, i) => {
      const [from, to] = i + 1 < path.length ? [path[i], path[i + 1]] : [path[i - 1], path[i]];
      const yaw = path.length > 1 ? yawOf(to[0] - from[0], to[1] - from[1]) : 90;
      b.yaw = [yaw, yaw];
      if (i + 1 < path.length) b.outputObjIdx = belts[i + 1].index;
      else b.outputToSlot = 0;
      beltAt.set(`${chain}:${path[i]}`, b);
    });
    const first = belts[0];
    const last = belts.at(-1);
    const [start] = ch.parts;
    const end = ch.parts.at(-1);
    if (start.st != null) {
      first.inputFromSlot = slots[chain].out;
      first.inputObjIdx = useStation(start, first.inputFromSlot);
    }
    if (end.st != null) {
      last.outputToSlot = slots[chain].in;
      last.outputObjIdx = useStation(end, last.outputToSlot);
    }
    // 过线的断口：到头那节朝着线，只有一节的照来的方向
    const north = !!P.doors?.top;
    if (end.door) last.yaw = north ? [0, 0] : [180, 180];
    else if (start.door && belts.length === 1) first.yaw = north ? [180, 180] : [0, 0];
    if (head.parameters) first.parameters = structuredClone(head.parameters);
    if (tail.parameters && tail !== head) last.parameters = structuredClone(tail.parameters);
  });
  // 四向分流器：接它的几节都在它那一格里，各往自己的口偏一点（同 emit/blueprint.js）
  const fans = P.fans.map((f) => add(Object.assign(copy(f.b, site.fanAt[f.id].x, site.fanAt[f.id].y, 0), { inputObjIdx: -1, outputObjIdx: -1 })));
  P.chains.forEach(({ parts }, chain) => {
    const path = cells[chain];
    if (!path.length) return;
    const snap = (cell, [x, y]) => Object.assign(beltAt.get(`${chain}:${cell}`), { localOffset: at(cell[0] + FAN_SNAP * Math.sign(x - cell[0]), cell[1] + FAN_SNAP * Math.sign(y - cell[1]), 0) });
    if (parts[0].fan != null) Object.assign(snap(path[0], path[1]), { inputObjIdx: fans[parts[0].fan].index, inputFromSlot: slots[chain].out, inputToSlot: 1 });
    if (parts.at(-1).fan != null) Object.assign(snap(path.at(-1), path.at(-2)), { outputObjIdx: fans[parts.at(-1).fan].index, outputToSlot: slots[chain].in });
  });
  // 集装机那一格拆成两节带：进的一节往来路偏一点接 1 号口，出的一节往去路偏一点从 0 号口出（同 emit/blueprint.js）
  for (const p of P.pilers) {
    const { x, y, d: [dx, dy] } = site.pileAt[p.id];
    const into = beltAt.get(`${p.chain}:${[x, y, 0]}`);
    const box = add(Object.assign(copy(p.b, x, y, 0), { yaw: [yawOf(dx, dy), yawOf(dx, dy)], inputObjIdx: -1, outputObjIdx: -1 }));
    const from = add(Object.assign(structuredClone(into), { localOffset: at(x + PILE_SHIFT * dx, y + PILE_SHIFT * dy, 0), parameters: null, inputObjIdx: box.index, inputFromSlot: 0 }));
    Object.assign(into, { localOffset: at(x - PILE_SHIFT * dx, y - PILE_SHIFT * dy, 0), outputObjIdx: box.index, outputToSlot: 1 });
  }
  P.stationB.forEach((b, k) => {
    const old = b.parameters?.slots;
    if (old) out[newIndex.get(b.index)].parameters.slots = movePorts(old, movedPorts[k]);
  });

  for (const c of P.coaters) {
    const q = site.coatAt.get(c.id);
    const b = add(copy(c.b, q.x, q.y, q.k / 2));
    const yaw = coaterYaw(...q.back);
    if (yaw !== coaterYaw(...c.back)) b.yaw = [yaw, yaw]; // 放回去时换过朝向（rust/crates/fold/src/mend.rs）
  }
  labelSpray(out, P.sprayed);
  /** 分拣器两头接上：io 'in' 是从带子到工厂 */
  const connect = (b, s, belt) => {
    const factory = newIndex.get(s.factory);
    [b.inputObjIdx, b.outputObjIdx] = s.io === 'in' ? [belt.index, factory] : [factory, belt.index];
    add(b);
  };
  // 接半层带的那头写多高。带子拐弯、到头那格朝着工厂的，贴图时这头不跟着槽位横移（gamedata.js 的 slotSlip），格子越宽歪得越多，
  // 高纬度写 0.4 会超过 24°（用户 2026/12/24 贴的跨线大图红了两根）。按能贴到的最宽的格算，超了写低一点
  const ew = P.env.zone ? widestEW(P.env.zone, site.H) : 1;
  const armZ = (belt, id, pt, along) => {
    if (belt.yaw[0] % 180 !== 0) return ARM_AT_HALF; // 跟着挪
    const skew = armSkew((along - slotDepth(id, Math.abs(pt.dy))) * CELL_M, ARM_AT_HALF * LEVEL_M, slotSlip(pt.dx, ew));
    return skew > ARM_SKEW ? ARM_LOWER : ARM_AT_HALF;
  };
  for (const seg of P.segs) {
    const { y, k } = site.segAt.get(seg.id);
    for (const t of seg.sorters) {
      const s = t.raw;
      const col = site.plans[seg.channel].cols.get(s);
      const [fx, fy] = centerOf.get(t.machine);
      const pt = slotPoint(t.g, t.side, col - fx);
      const belt = beltAt.get(`${seg.chain}:${[col, y, k / 2]}`);
      if (!belt) throw new Error('分拣器没带子');
      const b = structuredClone(s.b);
      const beltEnd = { x: fx + pt.dx, y, z: k ? armZ(belt, B[s.factory].itemId, pt, Math.abs(fy - y)) : 0 };
      const factoryEnd = { x: fx + pt.dx, y: fy + pt.dy, z: s.factoryEnd.z };
      b.localOffset = s.io === 'in' ? [beltEnd, factoryEnd] : [factoryEnd, beltEnd];
      // 换过边的走向反了，朝向照两头重写。工厂那头贴图时吸到槽位上，带子那头照这里写的转：不改就两头差 180°，游戏报「偏角太大」（game-rules 第 64 条）
      const dy = b.localOffset[1].y - b.localOffset[0].y;
      b.yaw = dy > 0 ? [0, 0] : [180, 180];
      b[s.io === 'in' ? 'outputToSlot' : 'inputFromSlot'] = pt.slot;
      b.parameters = { ...b.parameters, length: Math.abs(fy - y) - (t.side === 'bottom' ? t.g.edgeBelow : t.g.edgeAbove) };
      connect(b, s, belt);
    }
  }
  // 夹带的分拣器横着接，整根跟着工厂平移
  for (const [i, g] of P.gaps.entries())
    for (const { s, y } of g.taps) {
      const [fx, fy] = centerOf.get(s.m.id);
      const dx = fx - s.m.cx;
      const dy = fy - s.m.cy;
      const belt = beltAt.get(`${g.chain}:${[site.gapAt[i].x, y + dy, 0]}`);
      if (!belt) throw new Error('侧面分拣器没带子');
      const b = structuredClone(s.b);
      b.localOffset = b.localOffset.map((p) => ({ x: p.x + dx, y: p.y + dy, z: p.z }));
      connect(b, s, belt);
    }
  // 叠起来的研究站，上层指着下层
  for (const r of P.rows)
    for (const m of r.machines)
      for (const i of m.stack) {
        const b = out[newIndex.get(i)];
        for (const end of ['inputObjIdx', 'outputObjIdx']) if (b[end] >= 0) b[end] = newIndex.get(b[end]) ?? -1;
      }

  if (x[0]) for (const b of out) b.localOffset = b.localOffset.map((o) => ({ ...o, x: o.x - x[0] }));
  const size = { x: x[1] - x[0] + 1, y: site.H };
  const made = structuredClone({ ...bp, buildings: [] });
  Object.assign(made, { buildings: out, dragBoxSize: { ...size }, cursorOffset: { x: size.x >> 1, y: size.y >> 1 } });
  made.areas[0].size = { ...size };
  return { str: toStr(made), w: size.x, h: size.y };
}

/** 站口设置跟着带子换口，换到 null 是不要了；没接带子的口照旧，除非被占了 */
function movePorts(old, moved) {
  const now = old.map(() => ({ dir: 0, storageIdx: 0 }));
  const taken = new Set(moved.values());
  for (const [from, to] of moved) if (to != null) now[to] = structuredClone(old[from]);
  old.forEach((s, i) => {
    if (s.dir && !moved.has(i) && !taken.has(i)) now[i] = structuredClone(s);
  });
  return now;
}
