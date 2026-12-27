// 只沿解码后的连接查单列循环。成品和氢都要追到各自的终点，不能让两个断开的半环蒙混过去。
import { STATION_PORT_AT } from '../rules/station.js';

const MODEL = { 2001: 35, 2002: 36, 2003: 37, 2020: 38, 2030: 208, 2103: 49, 2104: 50, 2201: 44, 2212: 68, 2313: 120, 2314: 119, 2401: 664 };
const H = 1120, D = 1121;
const pro = (id) => id >= 1141 && id <= 1143;
const isBelt = (b) => b?.itemId >= 2001 && b.itemId <= 2003;
const pos = (b) => b.localOffset[0];

export function checkGroundLoop(B, station, fedBy, err) {
  const belts = B.filter(isBelt);
  const towers = B.filter((b) => b.itemId === 2314);
  const splitters = B.filter((b) => b.itemId === 2020);
  const [split] = splitters;
  if (splitters.length !== 1 || !towers.length) return err('分馏塔缺少回流口');
  if (split.yaw[0] !== 0 || !split.parameters?.priority?.[3] || split.parameters.priority.slice(0, 3).some(Boolean)) err('回流的氢要优先');
  // 槽号和贴图时带头的位置都要对；转向 90° 的分馏塔侧口向东。
  const ports = { 2020: [[0, 0.1987], null, [0, -0.1987], [-0.1987, 0]], 2314: [[1.113, 0], [0, -1.113], [0, 1.113]] };
  const port = (b, obj, slot) => {
    if (!obj || isBelt(obj)) return;
    const xy = (obj === station ? STATION_PORT_AT : ports[obj.itemId])?.[slot];
    if (!xy || Math.abs(pos(b).x - pos(obj).x - xy[0]) > 0.01 || Math.abs(pos(b).y - pos(obj).y - xy[1]) > 0.01 || Math.abs(pos(b).z) > 0.01) err('传送带没有接好');
  };
  if (B.some((b) => MODEL[b.itemId] !== b.modelIndex)) err('建筑型号不对');
  for (const b of belts) {
    port(b, B[b.inputObjIdx], b.inputFromSlot);
    port(b, B[b.outputObjIdx], b.outputToSlot);
  }
  const input = (b) => {
    if (b.inputObjIdx !== (station?.index ?? -1)) return null;
    if (!station) return b.parameters?.iconId;
    const slot = station.parameters.slots[b.inputFromSlot];
    const s = station.parameters.storage[slot?.storageIdx - 1];
    return slot?.dir === 1 && (s?.localRole === 2 || (station.itemId === 2104 && s?.remoteRole === 2)) ? s.itemId : null;
  };
  if (station && station.parameters.pilerCount !== 1) err('分馏塔回路请用单层带');
  const feeds = belts.filter((b) => input(b) === H);
  const outlets = belts.filter((b) => {
    if (b.outputObjIdx !== (station?.index ?? -1)) return false;
    if (!station) return b.parameters?.iconId === D;
    const slot = station.parameters.slots[b.outputToSlot];
    const s = station.parameters.storage[slot?.storageIdx - 1];
    return slot?.dir === 2 && s?.localRole === 1 && s.itemId === D;
  });
  if (feeds.length !== 1 || outlets.length !== 1) err('检查氢入口和重氢出口');
  const used = new Map();
  const slots = new Set();
  function follow(head, kind) {
    let b = head;
    const path = [];
    while (isBelt(b)) {
      if (used.has(b.index)) {
        if (kind === D && path.length && !path.includes(b) && used.get(b.index) === D) break;
        err('分馏塔接带有误');
        break;
      }
      used.set(b.index, kind);
      path.push(b);
      const next = B[b.outputObjIdx];
      if (isBelt(next)) {
        const slot = `${next.index},${b.outputToSlot}`;
        if (slots.has(slot) || b.outputToSlot < 1 || b.outputToSlot > 3) err('并带口重复');
        slots.add(slot);
        const a = pos(b), c = pos(next);
        if (Math.hypot(a.x - c.x, a.y - c.y) > 1.1 || Math.abs(a.z - c.z) > 0.51) err('传送带没有接好');
      }
      b = next;
    }
    return { end: b, tail: path.at(-1), path };
  }
  const fresh = follow(feeds[0], H);
  if (fresh.end !== split || fresh.tail?.outputToSlot !== 2) err('氢没有接到分流器');
  const outlet = (b, slot) => (fedBy.get(b.index) ?? []).find((t) => t.inputFromSlot === slot);
  const loop = new Set();
  let h = follow(outlet(split, 0), H);
  while (h.end?.itemId === 2314 && !loop.has(h.end.index)) {
    if (h.tail.outputToSlot !== 1 || h.end.yaw[0] !== 90) err('分馏塔入口接错');
    loop.add(h.end.index);
    h = follow(outlet(h.end, 2), H);
  }
  if (loop.size !== towers.length || h.end !== split || h.tail?.outputToSlot !== 3) err('氢没有回到优先口');
  for (const f of towers) {
    const { end, tail } = follow(outlet(f, 0), D);
    if (!isBelt(end) && tail !== outlets[0]) err('重氢没有接到出口');
  }
  const coaters = B.filter((b) => b.itemId === 2313);
  const sprays = belts.filter((b) => pro(input(b)));
  if (sprays.length !== coaters.length || sprays.length > 1) err('增产剂带数量不对');
  if (sprays.length && coaters.length) {
    const { tail } = follow(sprays[0], input(sprays[0]));
    const c = pos(coaters[0]);
    if (tail.outputObjIdx !== -1 || coaters[0].yaw[0] !== 90 || !fresh.path.some((b) => pos(b).x === c.x && pos(b).y === c.y) ||
      pos(tail).x !== c.x - 1 || pos(tail).y !== c.y || pos(tail).z !== 1) err('喷涂机没有接好');
  }
  if (used.size !== belts.length) err('有传送带没有接上');
  // 回氢优先时，补充量等于分出的量。出口固定单层，按整条收集带中最慢的一节验。
  const speed = (b) => [0, 360, 720, 1800][b.itemId - 2000];
  const p = sprays.length ? [0.0125, 0.015, 0.02][input(sprays[0]) - 1141] : 0.01;
  if (belts.some((b) => used.get(b.index) === H && b.itemId !== feeds[0]?.itemId)) err('传送带运力不足');
  const rate = (feeds.length ? speed(feeds[0]) : 0) * (1 - (1 - p) ** towers.length);
  if (belts.some((b) => used.get(b.index) === D && speed(b) < rate - 1e-6)) err('传送带运力不足');
}
