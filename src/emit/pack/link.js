// 大图用电力感应塔的：块和块之间隔远了，电网会断成几张。在空地上补几座塔连成一张；卫星配电站够得远，用不着。
import { freeZone, powerApart, widestEW } from '../../gamedata.js';
import { powerReach } from '../../rules/power.js';
import { scan } from './outline.js';

const TESLA = 2201, SUBSTATION = 2212;
/** 最多补几座；塔离别的建筑的盒子至少几格 */
const MOST = 40, CLEAR = 0.6;

/** 图里的供电设施连成几张网：[[{ x, y, id }]]。ew 东西向一格算赤道的几格，照独立检查用的那个数 */
function netsOf(nodes, link, ew) {
  const left = new Set(nodes), nets = [];
  for (const first of nodes) {
    if (!left.delete(first)) continue;
    const net = [first];
    for (const a of net) for (const b of left) if (far(a, b, ew) <= Math.max(link[a.id], link[b.id])) left.delete(b), net.push(b);
    nets.push(net);
  }
  return nets;
}
const far = (a, b, ew) => Math.hypot(ew * (a.x - b.x), a.y - b.y);

/** 单区的图（band 是 bands.js 的一条带）：电网断开的补塔，加在 bp.buildings 后面。返回 { added 补了几座, nets 最后几张网 } */
export function linkTowers(bp, band, zone = freeZone('equator')) {
  const nodes = bp.buildings.filter((b) => b.itemId === TESLA || b.itemId === SUBSTATION).map((b) => ({ id: b.itemId, x: b.localOffset[0].x, y: b.localOffset[0].y }));
  const model = bp.buildings.find((b) => b.itemId === TESLA);
  const { x: W, y: H } = bp.dragBoxSize, ew = widestEW(zone, H), link = { [TESLA]: powerReach('tesla').link, [SUBSTATION]: powerReach('substation').link };
  let nets = netsOf(nodes, link, ew), added = 0;
  if (!model || nets.length < 2) return { added, nets: nets.length };
  const { points, boxes } = scan(bp, band.ew), full = new Set(points.map(([x, y]) => y * W + x));
  for (const o of boxes) for (let y = Math.max(0, Math.ceil(o.y0 - CLEAR)); y <= o.y1 + CLEAR; y++) for (let x = Math.max(0, Math.ceil(o.x0 - CLEAR)); x <= o.x1 + CLEAR; x++) full.add(y * W + x);
  while (nets.length > 1 && added < MOST) {
    // 最小的那张，往离它最近的别的网那边放一座：两头都够得着的最好，够不着就放到能走得最近的地方
    const mine = nets.reduce((a, b) => (b.length < a.length ? b : a)), others = nets.filter((n) => n !== mine).flat();
    const gap = (p) => Math.min(...others.map((b) => far(p, b, ew) - link[b.id])), now = Math.min(...mine.map(gap));
    const spots = new Map(), R = Math.floor(link[TESLA]);
    for (const a of mine) if (gap(a) < now + 2 * R) for (let y = Math.max(0, Math.ceil(a.y - R)); y <= Math.min(H - 1, a.y + R); y++) for (let x = Math.max(0, Math.ceil(a.x - R)); x <= Math.min(W - 1, a.x + R); x++) {
      const k = y * W + x;
      if (!full.has(k) && !spots.has(k) && far({ x, y }, a, ew) <= link[a.id]) spots.set(k, { id: TESLA, x, y });
    }
    const near = [...spots.values()].map((p) => ({ p, d: Math.max(0, gap(p)) })).sort((a, b) => a.d - b.d || a.p.y - b.p.y || a.p.x - b.p.x);
    const got = near.find(({ p, d }) => d < now - 1e-6 && nodes.every((q) => powerApart(TESLA, q.id, p.x - q.x, p.y - q.y, [band.ew, 1])));
    if (!got) break;
    nodes.push(got.p);
    full.add(got.p.y * W + got.p.x);
    bp.buildings.push({ ...structuredClone(model), index: bp.buildings.length, localOffset: [{ x: got.p.x, y: got.p.y, z: 0 }, { x: got.p.x, y: got.p.y, z: 0 }] });
    added++;
    nets = netsOf(nodes, link, ew);
  }
  return { added, nets: nets.length };
}
