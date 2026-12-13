// 只在整张成图上找位置，不改带子，也不让可选的监测器参与排布。
import { isBelt, isInserter } from '../vendor/codec/items.js';
import { yawOf } from '../rules/geometry.js';
import { isRestack } from '../rules/restack.js';
import { monitorTrack, monitorScale, monitorSpace, straightBelt } from '../emit/monitor.js';

/** 汇到成品带上的出货口有几个：往带上放货的分拣器，加上直接接着机器出口的带头；分流器、集装机当作带子的一部分往上找 */
function mouthCounts(B, ends) {
  const into = new Map();
  for (const b of B) if (b.outputObjIdx >= 0 && (isBelt(b.itemId) || isInserter(b.itemId))) (into.get(b.outputObjIdx) ?? into.set(b.outputObjIdx, []).get(b.outputObjIdx)).push(b);
  const through = (b) => b?.itemId === 2020 || b?.itemId === 2040;
  return ends.map((end) => {
    const seen = new Set([end.index]);
    const todo = [end];
    let n = 0;
    const visit = (b) => { if (!seen.has(b.index)) { seen.add(b.index); todo.push(b); } };
    while (todo.length) {
      const b = todo.pop();
      const from = isBelt(b.itemId) ? B[b.inputObjIdx] : null;
      if (through(from)) visit(from);
      else if (from && !isBelt(from.itemId) && !isInserter(from.itemId)) n++;
      for (const x of into.get(b.index) ?? []) {
        if (!isInserter(x.itemId)) visit(x);
        else if (!isRestack(x, B)) n++; // 反着放的集装分拣器只叠层，不是出货口
      }
    }
    return n;
  });
}

/**
 * 正常运转时一分钟的读数也会上下差几个，门槛要留出来，不然台数正好除尽的产线会时不时闪红。
 * 配方一次出几个就几个一批送来（target.batch；集装分拣器最多等 4 帧，不会为了叠层攒着，InserterComponent），各出货口的批次对不齐，
 * 差的量约是一批 × 口数的平方根，留 1.5 倍；但不超过目标的两成（至少一批），产量低的也要看得出少了。
 * 一口一个一个出的（玩家 1800/分 的样图设 ≥ 1799）还是只少 1 个。分馏塔按概率出（target.random），留三倍标准差。
 * 射线接收站跟着昼夜和戴森球走（target.any），有出货就算正常。
 */
export function monitorSlack({ rate, batch = 1, random = false, any = false }, n) {
  if (any) return rate;
  return Math.max(1, Math.floor(random ? 3 * Math.sqrt(rate) : Math.min(1.5 * batch * Math.sqrt(n), Math.max(0.2 * rate, batch))));
}

function monitorOn(belt, target, slack, digitalSignalId) {
  // 低产量至少要有一个通过，不能停带也达标
  const targetCargoAmount = Math.max(10, Math.round((target.rate - slack) * 10));
  const p = belt.localOffset[0];
  const yaw = yawOf(belt);
  return {
    index: -1, areaIndex: belt.areaIndex, localOffset: [{ ...p }, { ...p }], yaw: [yaw, yaw],
    tilt: 0, tilt2: 0, pitch: 0, pitch2: 0, itemId: 2030, modelIndex: 208,
    outputObjIdx: -1, inputObjIdx: -1, outputToSlot: 0, inputFromSlot: 0, outputFromSlot: 0, inputToSlot: 0,
    outputOffset: 0, inputOffset: 0, recipeId: 0, filterId: target.id,
    parameters: {
      targetBeltId: 0, offset: 0, targetCargoAmount, periodTicksCount: 3600, passOperator: 2,
      passColorId: 113, failColorId: 13, cargoFilter: target.id, digitalSignalId,
      // 喇叭保留游戏里的音色设置，不开警报、全局提示和沙盒生成。
      spawnItemOperator: 0, systemWarningMode: 0, systemWarningIconId: 402, alarmMode: 0,
      tone: 20, falloffRadius: [24, 72], repeat: true, pitch: 35, volume: 80, length: 4,
    },
  };
}

/** 进站物品按站口对应的格子认，供需设置可以改。 */
function outputEnds(B, id) {
  return B.filter((b) => {
    if (!isBelt(b.itemId)) return false;
    if (b.outputObjIdx < 0) return b.parameters?.iconId === id;
    const st = B[b.outputObjIdx];
    if (st?.itemId !== 2103 && st?.itemId !== 2104) return false;
    const slot = st.parameters?.slots[b.outputToSlot];
    return slot?.dir === 2 && st.parameters.storage[slot.storageIdx - 1]?.itemId === id;
  });
}

/** 只在最后一个取放点、并带点或独立设备之后测，避免漏数。 */
function place(bp, end, goal, slack, ip, zones, { prev, taps }) {
  const B = bp.buildings;
  for (let b = end; b && !taps.has(b.index); b = prev.get(b.index)) {
    if (!straightBelt(b, prev.get(b.index), B[b.outputObjIdx], yawOf(b))) continue;
    const m = monitorOn(b, goal, slack, ip);
    const scale = monitorScale(bp, b.areaIndex, zones?.[b.areaIndex]);
    if (!monitorSpace(B, m, b, scale)) continue;
    m.index = B.length;
    B.push(m);
    return m;
  }
  return null;
}

/**
 * 一塔一物每个生产位置（研究站按一叠）同配方、同产能，各有一个主产物出货口。
 * 沿每条进站带回溯，按实际出货口数拆分整图产量。多座叠图用整图的 units。
 * 只有所有路都能测才联动，否则不能用部分绿灯代表整图。普通线仍只量一条总带。
 */
export function addMonitorsTo(bp, target, ip, zones, towerUnits = 0) {
  const B = bp.buildings;
  if (!(target?.rate > 0) || B.some((b) => b.itemId === 2030)) return [];
  const ends = outputEnds(B, target.id);
  if (!ends.length || (ends.length > 1 && !towerUnits)) return [];
  const counts = mouthCounts(B, ends);
  if (ends.length > 1 && (counts.includes(0) || counts.reduce((a, b) => a + b, 0) !== towerUnits)) return [];
  const track = monitorTrack(B);
  const start = B.length;
  for (const [i, end] of ends.entries()) {
    const n = Math.max(1, counts[i]);
    const rate = ends.length === 1 ? target.rate : target.rate * n / towerUnits;
    const goal = { ...target, rate };
    if (rate > 7200 + 1e-8 || !place(bp, end, goal, monitorSlack(goal, n), ip, zones, track)) {
      B.length = start;
      return [];
    }
  }
  return B.slice(start);
}

export function addMonitorTo(bp, target, ip, zones) {
  return addMonitorsTo(bp, target, ip, zones)[0] ?? null;
}
