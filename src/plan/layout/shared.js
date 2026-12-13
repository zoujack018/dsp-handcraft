// route() 各步共用的常量和小工具

export const TOL = 1e-6;

/** 细长：没设宽、长、长宽比上限时，长边超过短边这么多倍的图（plan/index.js 判达标、score.js 的细长硬罚分、初始行宽共用） */
export const LANKY_RATIO = 4;
/**
 * 小图不算细长：长边不超过这么多格的图，长边超过短边 4 倍也不算（用户 2026/12/09：小图强制不能细长很难受，小图细长有时候有帮助；
 * 门槛用长边不用面积，用户：「我感觉你会指定一个长度的」——长条烦人的是多长，按面积的话越细的条能越长）。
 * 小线排成一长条时分拣器多半只伸 1~2 格，低档分拣器靠这个才够快（硫酸 360 高速分拣器：方的 33×21 不可行，长条 54×9 可行）；
 * 64 格约一排 7 台化工厂；大线排成的长条（78×10、151×10 这种）照旧算细长
 */
export const LANKY_FREE_LONG = 64;
/** 细长：长边超过短边 LANKY_RATIO 倍，又长过 LANKY_FREE_LONG（有没有设宽、长、长宽比上限由调用方看） */
export const isLanky = (w, h) => Math.max(w, h) > Math.max(LANKY_RATIO * Math.min(w, h), LANKY_FREE_LONG);
/** 细长硬罚分开没开（routeOptions.lankyHard === true，默认关、网页和考卷的三档都开）：只在没设宽、长、长宽比上限时起作用 */
export const lankyHardOn = (o) => o?.lankyHard === true && !o.maxWidth && !o.maxHeight && !o.maxAspect;
/**
 * 初始行宽注定排成横着太细长的（lankyHardOn 时排版内核、主干内核的初始解去掉它）：一行连通道约 6.5 格高，行宽 W、总宽 total 时
 * 外框约 W × 6.5·⌈total / W⌉。估得粗，留 1.25 倍余地：宽超过长 5 倍才算注定，2:1~4:1 的宽图不碰。
 * 行宽不超过 LANKY_FREE_LONG 的不算（小图不算细长；外框比行宽还宽几格，只会多留）。
 * 只看横着的：竖长那头估不准（行宽外还有边缘、出入口几列，行也比 6.5 格矮），实测最窄的几档也就 3:1~4:1，不去掉
 */
export const lankyWidth = (W, total) => {
  const rows = Math.max(1, Math.ceil(total / W));
  return W > LANKY_RATIO * 1.25 * 6.5 * rows && W > LANKY_FREE_LONG;
};

/** 物流站靠左侧：站占最左 7 列（中心 x=3），紧挨着一列主干走廊（x=7），生产区从第 8 列开始 */
export const STATION_SIZE = 7;
export const TRUNK = STATION_SIZE; // 主干走廊所在的列
export const STATION_COLS = STATION_SIZE + 1; // 站列 + 走廊共占几列
export const STATION_SLOTS = 5; // 星际物流站的存储格数
export { WARPER } from '../../gamedata.js'; // 空间翘曲器（旧路径：现在在 gamedata.js）
/**
 * 物流站的额外格子（左栏「物流站格子」）：slots = { warper, sharedWarper, keepFree }：
 *   warper：每座站存一格空间翘曲器，每座站的物品少一种；
 *   sharedWarper：整张只留一格给翘曲器，和 warper 互斥；
 *   keepFree：喷增产剂时整张至少留一个空格给增产剂（增产剂带从站里出来；站都满了的话原料就喷不上）。
 */
export const stationItemCap = (slots) => (slots && slots.cap != null ? slots.cap : STATION_SLOTS) - (slots?.warper ? 1 : 0);
/** 整张要留几个空格：增产剂和共享的翘曲器各一格。每站一格已经从 stationItemCap 里扣了 */
export const reservedSlots = (slots) => (slots?.keepFree ? 1 : 0) + (slots?.sharedWarper ? 1 : 0);
/** 分完组空格不够留（增产剂、翘曲器）时，从最后一座挪最后一种出来单开一座，直到够 */
export function keepFreeSlot(groups, slots) {
  const cap = stationItemCap(slots);
  const need = reservedSlots(slots);
  const free = () => groups.reduce((n, g) => n + cap - g.length, 0);
  while (groups.length && free() < need) groups.push([groups[groups.length - 1].pop()]);
  return groups;
}

/** 0..n-1 的全部排列（n ≤ 4；4 条轨道只在 opt.fourthTrack 时用到，见 layout/tracks.js） */
export const TRACK_PERMS = { 0: [[]], 1: [[0]], 2: [[0, 1], [1, 0]], 3: [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]], 4: permutations([0, 1, 2, 3]) };

export function permutations(arr) {
  if (arr.length <= 1) return [arr.slice()];
  const out = [];
  arr.forEach((v, i) => {
    for (const p of permutations([...arr.slice(0, i), ...arr.slice(i + 1)])) out.push([v, ...p]);
  });
  return out;
}

/** 轨道定下来之前，估算竖直方向每跨一个通道大约多少格（通道 + 工厂行） */
export const CH_PITCH = 6;

/**
 * 口放在左边缘的块间物品（routeOptions.westItems：跨线蓝图块间的物品，不接站，layout/belts.js、ports.js）：真实编号的 Set，没有时 null。
 * routeOptions.westFree（true 或真实编号的数组）里的那几种（true 是全部）不往左边缘拉，口留在段的端头（跨线蓝图中间过线，plan/crossline.js 的 assembleMid）
 */
export function westEdgeItems(opt) {
  if (!opt.westItems?.length || opt.westFree === true) return null;
  const free = Array.isArray(opt.westFree) ? new Set(opt.westFree) : null;
  const s = new Set(free ? opt.westItems.filter((it) => !free.has(it)) : opt.westItems);
  return s.size ? s : null;
}

/** 口留在段的端头的块间物品（routeOptions.westItems 里 westFree 的那几种，见 westEdgeItems）：真实编号的 Set，没有时 null */
export function westFreeItems(opt) {
  if (!opt.westItems?.length || !opt.westFree) return null;
  const s = opt.westFree === true ? new Set(opt.westItems) : new Set(opt.westItems.filter((it) => opt.westFree.includes(it)));
  return s.size ? s : null;
}

/** 格子的数字键：比字符串键快得多（退火要调用几万次） */
export const gk = (x, y) => (x + 16) * 4096 + y + 16;

/** from 到 to（含两端）的整数序列，方向随 to 的大小 */
export function line(from, to) {
  const out = [];
  const step = to >= from ? 1 : -1;
  for (let v = from; v !== to + step; v += step) out.push(v);
  return out;
}

/**
 * 研究站夹带（layout/belts.js 的 labGaps）的 'out' 高架接着的那一头：带尾那格（原地升起那格）和链在那里往哪流（往北）。
 * 接站、接仓时寻路的终点就是它（普通段尾是 (exitX, y)、沿 dout 流）。返回 { x, y, dx, dy }
 */
export function gapEnd(L, leg) {
  const g = L.labGaps[leg.gap];
  return { x: g.x, y: g.y1, dx: 0, dy: 1 };
}


/**
 * 边缘出入口往外的那一行（入口外面还有一层带子、上面再有高架就接不出去）：每个还从边缘进出的口（不接站），
 * 所在那一行从口外一格往外 RAY_OUT 格。这些格子的地面留空：高架落地（plan/ground.js）、
 * 供电设施（plan/power.js）、增产剂带（plan/addons.js）都不占，
 * 外面的线能沿地面直接接进来（emit/check.js 的 3d 查）。返回 [[x, y]]
 */
export function portRays(L) {
  const out = [];
  for (const p of L.ports || []) {
    if (p.station != null || p.seam) continue; // 通到线边的口（layout/ports.js）停在高处、往线那边接，不留横着往外那一行
    const d = p.x <= (L.width - 1) / 2 ? -1 : 1;
    for (let x = p.x + d; d < 0 ? x >= -RAY_OUT : x < L.width + RAY_OUT; x += d) out.push([x, p.y]);
  }
  return out;
}
/** portRays 往布局外延伸几格 */
const RAY_OUT = 64;

/** 按纬度区排时东西向最窄的格宽（graph.js 给每组记的 latEw，gamedata.js 的 latZone），不按区排时 null */
export function zoneEw(L) {
  for (const p of L.pos.values()) return p.g.latEw ?? null;
  return null;
}
