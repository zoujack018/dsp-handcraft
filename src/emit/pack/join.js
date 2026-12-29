// 摆好的几份拼成一张蓝图：每份的建筑平移（或先转 180°）、编号接着往下排、连接跟着改；顺手把站里每格存多少改成大图用的。
import buildingsData from '../../../data/Buildings.json' with { type: 'json' };
import { GAME_VERSION, WARPER } from '../../gamedata.js';
import { copyOf } from '../blueprint.js';

const PLS = 2103;
const ILS = 2104;
const SPRAYS = new Set([1141, 1142, 1143]); // 增产剂 Mk.I~III
/** 单块出图时写的数（blueprint.js「物流站」那段）：货格 5000、喷涂用的增产剂格 1000，运输机起送量照模板 */
const PLAIN_MAX = 5000;
const SPRAY_MAX = 1000;
const PLAIN_START = Object.values(buildingsData.buildings).find((b) => b.itemId === ILS).parameters.deliveryAmountOfDrones;

/**
 * 接不上翘曲器带、也没有空格自己存的站（stations.js 的 missingWarpers），在拼好的整张里是第几座站，独立检查的 missingWarpers 要这个数。
 * at 摆好的几份（先后和 joinBlocks 放进去的一样），dry[第几块][第几种形状] 是那张图里的第几座站
 */
export function dryStations(at, dry) {
  const found = [];
  let base = 0;
  for (const { v } of at) {
    for (const k of dry?.[v.b]?.[v.s] ?? []) found.push(base + k);
    base += v.bp.buildings.filter((b) => b.itemId === ILS || b.itemId === PLS).length;
  }
  return found;
}

/** 转 180° 的朝向 */
const spun = (yaw) => (((yaw + 180) % 360) + 360) % 360;

/**
 * 一座建筑挪到整张图里：base 是这份的第一座在整张里的编号，v 轮廓，(x, y) 这份的左下角。
 * 转 180° 时两头的坐标和朝向一起转，接谁、接几号口都不变（和 rotate.js 转两次 90° 一样）
 */
function place(b, base, v, x, y) {
  const n = copyOf(b);
  n.index += base;
  if (n.outputObjIdx >= 0) n.outputObjIdx += base;
  if (n.inputObjIdx >= 0) n.inputObjIdx += base;
  for (const o of n.localOffset) {
    o.x = (v.turned ? v.w - 1 - (o.x - v.dx) : o.x - v.dx) + x;
    o.y = (v.turned ? v.h - 1 - (o.y - v.dy) : o.y - v.dy) + y;
  }
  if (v.turned) n.yaw = n.yaw.map(spun);
  return n;
}

/**
 * 站里第 i 格是不是照默认写的货格。玩家自己改过的格（翘曲器格、增产剂格，blueprint.js 的 stationPrefs）和它默认的样子对不上，不动；
 * 翘曲器格是给站自己的运输船用的，默认的也不动，只有真做翘曲器的线、带子把它送进站的那格才是货
 */
function isPlainCell(params, i) {
  const s = params.storage[i];
  if (!s.itemId || s.localRole !== s.remoteRole || !s.localRole) return false;
  if (s.itemId === WARPER) return s.max === PLAIN_MAX && s.localRole === 1 && params.slots.some((p) => p.dir === 2 && p.storageIdx === i + 1);
  return s.max === (SPRAYS.has(s.itemId) && s.localRole === 2 ? SPRAY_MAX : PLAIN_MAX);
}

/**
 * 站里每格存多少、要不要跨星球运，改成大图用的：货格写 slot 件（喷涂用的增产剂格还是 1000）；local 里的货不跨星球；
 * caps 里的（图里自己做、自己用）存少一点，存满得快，多出来的产能不去抢料；需求格不许跨星球运进来（带 far 的可以；带 home 的只管这一条，照样存满格）
 */
function tuneStation(params, { slot, local, caps }) {
  if (params.deliveryAmountOfDrones === PLAIN_START) params.deliveryAmountOfDrones = 100; // 装满再飞，运力才够；玩家改过的照玩家的
  params.storage.forEach((s, i) => {
    if (!isPlainCell(params, i)) return;
    if (s.max === PLAIN_MAX) s.max = slot;
    if (local.has(s.itemId)) s.remoteRole = 0;
    const c = caps.get(s.itemId);
    if (c?.s && s.localRole === 1) s.max = c.s;
    if ((c?.d || c?.home) && s.localRole === 2) {
      if (c.d) s.max = c.d;
      if (!c.far) s.remoteRole = 0;
    }
  });
}

/**
 * packSlots 摆好的 → 一张蓝图（没编码的）。title、icons（最多 5 个物品号）、desc 写进蓝图头；slot：站里每格上限改成几件（0 是站一样都不改）；
 * local：只在本星球运的货（Set）；caps：图里自己做、自己用的货每格存多少（Map：物品号 → { s 供应格, d 需求格, far 不够的要跨星球进 }）
 */
export function joinBlocks({ W, at }, { title = '手搓大图', desc = '', icons = [], slot = 0, local = new Set(), caps = new Map() } = {}) {
  const buildings = [];
  for (const { v, x, y } of at) {
    const base = buildings.length;
    for (const b of v.bp.buildings) {
      const n = place(b, base, v, x, y);
      if (slot && n.itemId === ILS) tuneStation(n.parameters, { slot, local, caps });
      buildings.push(n);
    }
  }
  const size = { x: W, y: Math.max(...at.map((a) => a.y + a.v.h)) };
  const first = at[0].v.bp;
  return {
    ...first,
    // 头照 blueprint.js 的写：第一块的图标和名字是中间产物的，不能留
    header: { layout: 10, icons: [...icons.slice(0, 5), 0, 0, 0, 0, 0].slice(0, 5), time: new Date(), gameVersion: GAME_VERSION, shortDesc: title, desc },
    cursorOffset: { x: size.x >> 1, y: size.y >> 1 },
    dragBoxSize: size,
    areas: [{ ...first.areas[0], size }],
    buildings,
  };
}
