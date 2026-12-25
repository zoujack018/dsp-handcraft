// 配电站、喷涂机和工厂碰不碰：照游戏的建造盒（GAME_BOXES）和实测的余量。最后还有独立检查把关，这里先挡掉，省得走完线才发现
import { GAME_BOXES } from '../../gamedata.js';
import { colliderBox } from '../../rules/geometry.js';
import { padByYaw } from '../../rules/power.js';
import { SUBSTATION, leftOf, rightOf } from './common.js';

const EPS = 1e-3;
const SLACK = 0.002; // 东西向最窄的一格再往小里取一点
/** 建筑 b 在建筑 a 的 (dx, dy) 处，两台的建造盒碰不碰 */
function boxesClash(a, b, dx, dy, ew) {
  const other = GAME_BOXES.get(b);
  if (!other) return false;
  return (GAME_BOXES.get(a) ?? []).some((p) =>
    other.some(
      (q) =>
        p.z1 > q.z0 + EPS && q.z1 > p.z0 + EPS && dy + q.y0 < p.y1 - EPS && dy + q.y1 > p.y0 + EPS && dx * ew + q.x0 < p.x1 - EPS && dx * ew + q.x1 > p.x0 + EPS,
    ),
  );
}

/** 3×3 的配电站中心在 (x, y)，伸没伸进框 b */
const substationIn = (b, x, y) => x - 1.5 < b.x1 - 1e-6 && b.x0 < x + 1.5 - 1e-6 && y - 1.5 < b.y1 - 1e-6 && b.y0 < y + 1.5 - 1e-6;
/** 工厂的碰撞体四边加上实测的余量：配电站不能伸进来 */
const paddedBox = (m, cy, margin) => padByYaw(colliderBox(m.g.factoryId, 0, m.cx, cy), 0, margin);

/** 原来就有的（或开洞放的）供电设施中心在 (x, y)，是不是贴着哪台工厂了 */
export function powerTooTight(P, V, x, y) {
  const { given, power } = P.env;
  return P.rows.some((r) => {
    const cy = V.cy[r.r];
    if (Math.abs(cy - y) > 9) return false;
    return r.machines.some((m) => {
      if (Math.abs(m.cx - x) > 9) return false;
      if (boxesClash(m.g.factoryId, power.id, x - m.cx, y - cy, given)) return true;
      if (!power.r) return false;
      const { margin } = m.g.powerPad;
      return !!margin && substationIn(paddedBox(m, cy, margin), x, y);
    });
  });
}

/** 走完线要补供电设施时用：每台工厂一个 blocks(x, y)。配电站比上面多一条——规划器给它让的那几列也不进 */
function machineBoxes(P, V) {
  const narrow = P.env.ew - SLACK;
  if (!P.env.power.r)
    return P.rows.flatMap((r) => r.machines.map((m) => ({ blocks: (x, y) => Math.abs(m.cx - x) < 8 && Math.abs(V.cy[r.r] - y) < 6 && boxesClash(m.g.factoryId, P.env.power.id, x - m.cx, y - V.cy[r.r], narrow) })));
  const none = { left: 0, right: 0, below: 0, above: 0 };
  return P.rows.flatMap((r) =>
    r.machines.map((m) => {
      const cy = V.cy[r.r];
      const { pad, margin } = m.g.powerPad;
      const box = paddedBox(m, cy, margin ?? none);
      const x0 = leftOf(m) - pad.left;
      const x1 = rightOf(m) + pad.right;
      const y0 = cy - m.g.bodyBelow - 1;
      const y1 = cy + m.g.bodyAbove + 1;
      return {
        blocks: (x, y) =>
          substationIn(box, x, y) ||
          (x + 1 >= x0 && x - 1 <= x1 && y + 1 > y0 && y - 1 < y1) ||
          (Math.abs(m.cx - x) < 10 && Math.abs(cy - y) < 8 && boxesClash(m.g.factoryId, SUBSTATION, x - m.cx, y - cy, narrow)),
      };
    }),
  );
}

const STAMP_X = 12; // 工厂碍着供电的那一圈不会超过这么多格
const STAMP_Y = 10;
/** 供电设施中心放哪几格会贴着工厂：W×H 的格子，1 是不行。同一种工厂碍着的那一圈样子都一样，算一次盖章用 */
export function machineMask(P, V, W, H) {
  const mask = new Uint8Array(W * H);
  const stamps = (P.meter.stamps ??= new Map());
  let boxes = null;
  let i = 0;
  for (const r of P.rows)
    for (const m of r.machines) {
      const cy = V.cy[r.r];
      const x0 = Math.floor(m.cx);
      const y0 = Math.floor(cy);
      const key = `${m.g.key},${m.cx - x0},${cy - y0}`;
      let stamp = stamps.get(key);
      if (!stamp) {
        const { blocks } = (boxes ??= machineBoxes(P, V))[i];
        stamp = [];
        for (let dy = -STAMP_Y; dy <= STAMP_Y; dy++) for (let dx = -STAMP_X; dx <= STAMP_X; dx++) if (blocks(x0 + dx, y0 + dy)) stamp.push([dx, dy]);
        stamps.set(key, stamp);
      }
      for (const [dx, dy] of stamp) {
        const x = x0 + dx;
        const y = y0 + dy;
        if (x >= 0 && y >= 0 && x < W && y < H) mask[y * W + x] = 1;
      }
      i++;
    }
  return mask;
}

const TURN = {
  0: (b) => b,
  90: (b) => ({ x0: b.y0, x1: b.y1, y0: -b.x1, y1: -b.x0 }),
  180: (b) => ({ x0: -b.x1, x1: -b.x0, y0: -b.y1, y1: -b.y0 }),
  270: (b) => ({ x0: -b.y1, x1: -b.y0, y0: b.x0, y1: b.x1 }),
};
/** 朝向 yaw 的喷涂机、集装机（item）在 (x, y)，碰不碰中心在 cy 那行的工厂 m（不管高度，偏严） */
export function hitsMachine(item, yaw, x, y, m, cy) {
  const boxes = GAME_BOXES.get(m.g.factoryId);
  if (!boxes) return false;
  const GAP = 0.02;
  const dx = (x - m.cx) * (m.g.ew - SLACK);
  const dy = y - cy;
  return GAME_BOXES.get(item).some((raw) => {
    const b = TURN[yaw](raw);
    return boxes.some((a) => dx + b.x0 < a.x1 + GAP && dx + b.x1 > a.x0 - GAP && dy + b.y0 < a.y1 + GAP && dy + b.y1 > a.y0 - GAP);
  });
}
