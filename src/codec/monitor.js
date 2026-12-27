// 只在整张成图上找位置，不改带子，也不让可选的监测器参与排布。
import { isBelt, isInserter } from '../vendor/codec/items.js';
import { yawOf } from '../rules/geometry.js';
import { isRestack } from '../rules/restack.js';
import { monitorTrack, monitorScale, monitorSpace, straightBelt } from '../emit/monitor.js';

const MINUTE = 3600;

function gcd(a, b) {
  while (b) [a, b] = [b, a % b];
  return a;
}

/**
 * 满电连续生产时，选一分钟内最长的整周期窗口（game-rules 第 44 条）。
 * 游戏每帧累加进度，出一批扣一次所需进度，余数保留。不能先把一批的耗时四舍五入到整帧。
 * 普通进度放大 10 倍，和额外产出的进度用同一满格值。两条进度都回到原位才算完整重复。
 */
export function monitorPeriod(time, speed, mode, spray) {
  if (!(time > 0 && speed > 0) || (mode && !spray)) return MINUTE;
  const work = Math.round(time * 60) * 100000;
  const step = Math.round(speed * 10000 * (mode === 'speed' ? 1 + spray.speed : 1)) * 10;
  if (!Number.isSafeInteger(work) || !Number.isSafeInteger(step) || !work || !step) return MINUTE;
  const base = gcd(work, step);
  const extra = mode === 'extra' ? Math.round(speed * 100000 * spray.extra) : 0;
  const both = work / gcd(base, extra);
  // 额外产出的完整循环超过上限时，至少对齐普通批次。普通循环也放不下就保留一分钟。
  const cycle = both <= MINUTE ? both : work / base;
  return Math.floor(MINUTE / cycle) * cycle || MINUTE;
}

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
 * 每路按分钟留出批次和合流造成的波动，折成实际窗口时再取整（game-rules 第 44 条）。
 * 分馏按概率出，留三倍标准差。射线接收站受昼夜和戴森球影响，有出货就算正常。
 */
export function monitorSlack({ rate, random, any }) {
  if (any) return rate;
  if (random) return Math.max(1, Math.floor(3 * Math.sqrt(rate)));
  return Math.max(5, rate / 100);
}

function monitorOn(belt, target, digitalSignalId) {
  // 面板显示每分钟流量，绿灯比较一个周期的物品数（精度 0.1 个）。余量也按分钟换算，停带不能达标。
  const periodTicksCount = target.periodTicksCount ?? MINUTE;
  const targetCargoAmount = Math.max(10, Math.round((target.rate - monitorSlack(target)) * 10 * periodTicksCount / MINUTE));
  const p = belt.localOffset[0];
  const yaw = yawOf(belt);
  return {
    index: -1, areaIndex: belt.areaIndex, localOffset: [{ ...p }, { ...p }], yaw: [yaw, yaw],
    tilt: 0, tilt2: 0, pitch: 0, pitch2: 0, itemId: 2030, modelIndex: 208,
    outputObjIdx: -1, inputObjIdx: -1, outputToSlot: 0, inputFromSlot: 0, outputFromSlot: 0, inputToSlot: 0,
    outputOffset: 0, inputOffset: 0, recipeId: 0, filterId: target.id,
    parameters: {
      targetBeltId: 0, offset: 0, targetCargoAmount, periodTicksCount, passOperator: 2,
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

/** 离地是整层加 half 层（0 或 0.5） */
const onLevel = (b, half) => Math.abs(b.localOffset[0].z - half - Math.round(b.localOffset[0].z - half)) < 0.2;

/**
 * 只在最后一个取放点、并带点或独立设备之后测，避免漏数。整层的带上放不下才骑半层带（叠带）：
 * 底下多半还有一条地面带，低 0.67 m，游戏只认 0.3 m 以内的带子，不会挂错（game-rules 第 44、97 条）
 */
function place(bp, end, goal, ip, zones, { prev, taps }) {
  const B = bp.buildings;
  const spots = [];
  for (let b = end; b && !taps.has(b.index); b = prev.get(b.index)) if (straightBelt(b, prev.get(b.index), B[b.outputObjIdx], yawOf(b))) spots.push(b);
  for (const b of [0, 0.5].flatMap((half) => spots.filter((x) => onLevel(x, half)))) {
    const m = monitorOn(b, goal, ip);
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
 * shares：跨线图两块各做各的（plan/crossline.js 的 splitHalves）时每一区做整图产量的几成（按区号），每区一个出货口，
 * 照那一区的份额设；哪一区的出货口不是正好一个就都不放
 * mouths：两座站的一塔一物每个进站口各出多少（onetower.js 的 combFlow，一份的；几份叠一张时照着重复），各口的门槛照它分
 */
export function addMonitorsTo(bp, target, ip, zones, towerUnits = 0, shares = null, mouths = null) {
  const B = bp.buildings;
  if (!(target?.rate > 0) || B.some((b) => b.itemId === 2030)) return [];
  const ends = outputEnds(B, target.id);
  if (shares && !(ends.length === shares.length && shares.every((_, a) => ends.filter((e) => (e.areaIndex ?? 0) === a).length === 1))) return [];
  if (!ends.length || (ends.length > 1 && !towerUnits && !shares)) return [];
  const counts = ends.length > 1 && !shares ? mouthCounts(B, ends) : null;
  if (counts && (counts.includes(0) || counts.reduce((a, b) => a + b, 0) !== towerUnits)) return [];
  const track = monitorTrack(B);
  const start = B.length;
  const per = counts && mouths?.length && ends.length % mouths.length === 0 ? mouths : null;
  const whole = per ? (per.reduce((a, b) => a + b, 0) * ends.length) / per.length : 0;
  for (const [i, end] of ends.entries()) {
    const rate = shares ? target.rate * shares[end.areaIndex ?? 0] : per ? (target.rate * per[i % per.length]) / whole : counts ? target.rate * counts[i] / towerUnits : target.rate;
    const goal = { ...target, rate };
    if (rate > 7200 + 1e-8 || !place(bp, end, goal, ip, zones, track)) {
      B.length = start;
      return [];
    }
  }
  return B.slice(start);
}

export function addMonitorTo(bp, target, ip, zones) {
  return addMonitorsTo(bp, target, ip, zones)[0] ?? null;
}
