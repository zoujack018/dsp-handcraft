// 流速监测器不占用带子的输入输出口，按同一位置找它骑的那节带（game-rules 第 44 条）。
import { narrowestEW, widestEW } from '../gamedata.js';
import { isBelt, isInserter } from '../vendor/codec/items.js';
import { yawOf } from '../rules/geometry.js';
import { POWER, powerReach } from '../rules/power.js';
import { solidOf, solidsMeet, ballMeets } from './latitude.js';

const P = (b) => b.localOffset[0];
const cover = new Map(Object.entries(POWER).map(([type, s]) => [s.itemId, powerReach(type).cover]));

// 有带和无带不都写 inputObjIdx，而且一节可能有多路来料。只认所有带子的出端。
export function monitorTrack(B) {
  const prev = new Map();
  const taps = new Set();
  for (const b of B) {
    if (isBelt(b.itemId) && b.outputObjIdx >= 0) prev.set(b.outputObjIdx, prev.has(b.outputObjIdx) ? null : b);
    if (isInserter(b.itemId)) {
      taps.add(b.inputObjIdx);
      taps.add(b.outputObjIdx);
    }
  }
  return { prev, taps };
}

// 只选平直段。游戏导出的分馏模板在平地也会有几百分之一格的误差。
export function straightBelt(b, before, after, yaw) {
  if (!before || !isBelt(after?.itemId) || before.areaIndex !== b.areaIndex || after.areaIndex !== b.areaIndex) return false;
  const rad = yaw * Math.PI / 180;
  const step = (a, c) => {
    const dx = P(c).x - P(a).x, dy = P(c).y - P(a).y;
    return Math.abs(P(c).z - P(a).z) < 0.05 && Math.abs(dx * Math.cos(rad) - dy * Math.sin(rad)) < 0.06 && dx * Math.sin(rad) + dy * Math.cos(rad) > 0.5;
  };
  return step(before, b) && step(b, after);
}

export function monitorScale(bp, area, zone) {
  if (!zone) return { ew: 1, powerEw: 1 };
  const rows = bp.areas[area].size.y;
  return { ew: zone.free ? Math.max(zone.ew, narrowestEW(rows)) : zone.ew, powerEw: widestEW(zone, rows) };
}

// 站口前三节带对站身的碰撞豁免不适用于监测器。跨线图两区各自从零起算。
export function monitorSpace(B, m, belt, { ew, powerEw }) {
  const solid = solidOf(m);
  let powered = false;
  for (const b of B) {
    if (b.areaIndex !== m.areaIndex || b === m || b === belt) continue;
    const dx = P(b).x - P(m).x, dy = P(b).y - P(m).y;
    if (cover.has(b.itemId) && Math.hypot(dx * powerEw, dy) <= cover.get(b.itemId)) powered = true;
    if (Math.abs(dx) > 8 || Math.abs(dy) > 8) continue;
    if (isBelt(b.itemId)) {
      if (ballMeets(solid, dx * ew, dy, P(b).z)) return false;
    } else {
      const other = solidOf(b);
      if (other && solidsMeet(solid, other, dx * ew, dy)) return false;
    }
  }
  return powered;
}

/** 只读成图，普通、分馏和消耗页的独立检查共用。别人的蓝图可单独装监测器、设别的颜色和比较方式。 */
export function checkMonitors(bp, err, scale, area = null) {
  const B = bp.buildings;
  // area：只查这一区的（跨线图两区的格宽不一样，一区一区按各自的 scale 查）
  const monitors = B.filter((b) => b.itemId === 2030 && (area == null || (b.areaIndex ?? 0) === area));
  if (!monitors.length) return;
  const { prev, taps } = monitorTrack(B);
  for (const m of monitors) {
    const p = m.parameters;
    if (m.modelIndex !== 208 || !p || p.periodTicksCount < 60 || p.periodTicksCount > 3600 || p.targetCargoAmount < 0 || p.targetCargoAmount > 72000 ||
        p.passOperator < 0 || p.passOperator > 5 || p.digitalSignalId < 0 || p.digitalSignalId > 999 ||
        [p.passColorId, p.failColorId].some((x) => x < 0 || x > 255)) err(`流速监测器 ${m.index} 设置有误`);
    const belt = B.find((b) => isBelt(b.itemId) && b.areaIndex === m.areaIndex && Math.hypot(P(b).x - P(m).x, P(b).y - P(m).y, P(b).z - P(m).z) < 0.05);
    if (!belt || taps.has(belt.index) || !straightBelt(belt, prev.get(belt.index), B[belt.outputObjIdx], yawOf(m))) {
      err(`流速监测器 ${m.index} 需要一段没有分拣器取放货的直带`);
    } else if (!monitorSpace(B, m, belt, scale)) err(`流速监测器 ${m.index} 碰撞或不在供电范围内`);
  }
}
