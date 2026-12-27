// 高纬度的图会贴到纬度带南沿，那里东西向的格子比赤道宽一成多，照赤道排的电塔会漏掉边上一两座。
// 参考图和退火排法都不动，只在空格里补电力感应塔；赤道的图全盖得住，原样返回。补不上的留给 checkArray 报。
import { toStr } from '../vendor/codec/parser.js';
import { powerReach } from '../rules/power.js';
import { powerDistance } from '../launch/check.js';
import { narrowestEW } from '../gamedata.js';
import { collisions } from './compact.js';
import { swapPilers } from '../rules/restack.js';

const TESLA = 2201;
const NEED = new Set([2103, 2104, 2314, 2040, 2313, 2020, 2014]); // 2014：反着放的，按取料那头
const at = (b) => ({ x: Math.round(b.localOffset[0].x), y: Math.round(b.localOffset[0].y) });

/** r：fractionatorArray、annealedFit 的结果（原地补 r.bp、r.buildings、r.str）；zone 建设纬度（freeZone）。返回补了几座 */
export function coverFar(r, zone) {
  const bp = r.bp;
  const B = r.buildings;
  if (!zone?.free || !bp || bp.buildings !== B) return 0;
  const towers = B.filter((b) => b.itemId === TESLA);
  if (!towers.length) return 0;
  const { cover, link } = powerReach('tesla');
  const dist = powerDistance(bp, zone);
  const ew = Math.max(zone.ew, narrowestEW(r.height));
  const hits = (list, i) => [1, ew].some((k) => collisions(list, k).some((pair) => pair.includes(i)));
  let added = 0;
  for (;;) {
    const open = B.filter((b) => NEED.has(b.itemId) && !towers.some((t) => dist(at(t), at(b)) <= cover)).map(at);
    if (!open.length) break;
    const spots = [];
    for (let x = 0; x < r.width; x++) for (let y = 0; y < r.height; y++) {
      const p = { x, y };
      const n = open.filter((q) => dist(p, q) <= cover).length;
      if (n && towers.some((t) => dist(at(t), p) <= link)) spots.push({ ...p, n });
    }
    spots.sort((a, b) => b.n - a.n || a.y - b.y || a.x - b.x);
    let put = null;
    for (const { x, y } of spots) {
      const b = { ...towers[0], index: B.length, localOffset: [{ x, y, z: 0 }, { x, y, z: 0 }] };
      B.push(b);
      if (!hits(B, b.index)) { put = b; break; }
      B.pop();
    }
    if (!put) break;
    towers.push(put);
    r.tags?.set(put.index, 'T');
    added++;
  }
  if (added) r.str = toStr(bp);
  return added;
}

/**
 * 「集装分拣器改良」6 级：集装机换成反着放的集装分拣器（rules/restack.js），原地改 r。回路里的氢要叠满 4 层，6 级才叠得满。
 * 换完照样过 checkArray、flowCheck。返回换了几根
 */
export function restackArray(r) {
  if (r.plan.engine === 'loop') return 0;
  const got = swapPilers(r.bp);
  if (!got.added && !got.dropped) return 0;
  r.buildings = r.bp.buildings;
  r.tags = new Map([...r.tags].flatMap(([k, v]) => (got.map.has(k) ? [[got.map.get(k), v]] : [])));
  r.str = toStr(r.bp);
  r.notes = r.notes.map((s) => {
    if (!/自动集装机叠到 4 层/.test(s)) return s;
    const [, pro, port] = s.match(/供氢和(.+?)(（5 号口送去喷涂机）)?，收重氢/) ?? [];
    if (!pro) return '氢从物流站出来过一根反着放的集装分拣器叠到 4 层；物流站要供氢，收重氢。';
    return port
      ? `氢从物流站出来先过喷涂机、再过一根反着放的集装分拣器叠到 4 层；物流站要供氢和${pro}（5 号口送去喷涂机），收重氢。`
      : `氢从物流站出来先过喷涂机、再过一根反着放的集装分拣器叠到 4 层；物流站要供氢和${pro}，收重氢。`;
  });
  return got.added;
}

/** 左栏「供电」选不放：参考图里的电塔拿掉，由玩家自己接电（原地改 r，重新编号） */
export function dropPower(r) {
  const bp = r.bp;
  const kept = bp.buildings.filter((b) => b.itemId !== TESLA);
  const map = new Map(kept.map((b, i) => [b.index, i]));
  const tags = new Map(kept.map((b) => [map.get(b.index), r.tags.get(b.index)]));
  for (const b of kept) {
    b.index = map.get(b.index);
    if (b.outputObjIdx >= 0) b.outputObjIdx = map.get(b.outputObjIdx) ?? -1;
    if (b.inputObjIdx >= 0) b.inputObjIdx = map.get(b.inputObjIdx) ?? -1;
  }
  bp.buildings = r.buildings = kept;
  Object.assign(r, { tags, power: '', str: toStr(bp) });
}
